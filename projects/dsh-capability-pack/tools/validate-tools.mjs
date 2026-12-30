#!/usr/bin/env node
/**
 * 工具 schema 预检：在重启之前就抓出 DSH 会拒绝的写法。
 *
 *   node tools/validate-tools.mjs
 *
 * 规则来自 @deepseek-ai/dsh-tools 的 schema 编译器（authorError 分支），实测踩过两个坑：
 *   1) 每个 { type: 'object' } 必须显式写 additionalProperties: true|false；
 *   2) 只允许固定字段（type/properties/additionalProperties/items/enum/const/oneOf
 *      + description/title/default/examples，属性值上额外允许 required）。
 * 违反任何一条，插件激活时会抛 JsonSchemaError，整块插件起不来。
 */
import { join, resolve } from 'node:path';

const PACK = resolve(process.env.PACK_DIR ?? 'dsh-capability-pack');
const ANNOTATION = ['description', 'title', 'default', 'examples'];

let failures = 0;
const fail = (path, msg) => { failures += 1; console.error(`  ✗ ${path}: ${msg}`); };

function checkValue(node, path, allowRequired) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) {
    fail(path, 'schema 必须是对象');
    return;
  }
  const allowed = [...ANNOTATION, ...(allowRequired ? ['required'] : [])];

  if (Object.hasOwn(node, 'oneOf')) {
    for (const key of Object.keys(node)) {
      if (![...allowed, 'oneOf'].includes(key)) fail(`${path}.${key}`, 'oneOf 节点不允许该字段');
    }
    if (!Array.isArray(node.oneOf) || node.oneOf.length === 0) fail(`${path}.oneOf`, '必须是非空数组');
    else node.oneOf.forEach((v, i) => checkValue(v, `${path}.oneOf[${i}]`, false));
    return;
  }

  const type = node.type;
  if (type === 'object') {
    for (const key of Object.keys(node)) {
      if (![...allowed, 'type', 'properties', 'additionalProperties'].includes(key)) fail(`${path}.${key}`, 'object 节点不允许该字段');
    }
    if (typeof node.additionalProperties !== 'boolean') {
      fail(`${path}.additionalProperties`, '必须显式写 true 或 false（这是上次激活失败的原因）');
    }
    if (node.properties) {
      for (const [k, v] of Object.entries(node.properties)) checkValue(v, `${path}.properties.${k}`, true);
    }
    return;
  }

  if (type === 'array') {
    for (const key of Object.keys(node)) {
      if (![...allowed, 'type', 'items'].includes(key)) fail(`${path}.${key}`, 'array 节点不允许该字段');
    }
    if (node.items) checkValue(node.items, `${path}.items`, false);
    return;
  }

  if (['string', 'number', 'integer', 'boolean', 'null'].includes(type)) {
    for (const key of Object.keys(node)) {
      if (![...allowed, 'type', 'enum', 'const'].includes(key)) fail(`${path}.${key}`, `${type} 节点不允许该字段`);
    }
    if (Object.hasOwn(node, 'enum') && (!Array.isArray(node.enum) || node.enum.length === 0)) {
      fail(`${path}.enum`, '必须是非空数组');
    }
    return;
  }

  fail(path, `type 非法：${String(type)}（只支持 string/number/integer/boolean/null/array/object/oneOf）`);
}

const registered = [];
const ctx = {
  logger: { info() {}, warn() {}, error() {} },
  tools: { register: (tool) => registered.push(tool) },
  effect: () => () => {},
  get: () => undefined,
};

const mod = await import(`file:///${join(PACK, 'index.js').replace(/\\/g, '/')}`);
mod.apply(ctx, { enableWebRoutes: false });

console.log(`工具 schema 预检 · ${registered.length} 个工具`);
for (const tool of registered) {
  const before = failures;
  const params = tool.parameters ?? {};
  for (const [k, v] of Object.entries(params)) checkValue(v, `${tool.name}.parameters.${k}`, true);
  if (tool.output?.schema) {
    // 输出根是 value（allowRequired=false），与编译器行为一致
    checkValue(tool.output.schema, `${tool.name}.output.schema`, false);
  }
  console.log(`  ${failures === before ? '✓' : '✗'} ${tool.name}`);
}

console.log(failures === 0 ? '\n全部通过：可以重启加载。' : `\n${failures} 处不合法，先修再重启。`);
process.exit(failures === 0 ? 0 : 1);
