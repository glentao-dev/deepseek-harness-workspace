#!/usr/bin/env node
/**
 * 最小 MCP stdio 服务器（零依赖）：把常用的文件操作暴露成 MCP 工具。
 *
 * 为什么自己写：DSH 自带的文件工具已经很好用，但 MCP 连接器的价值在于
 * “跨机器/跨工具复用同一套能力”。这个 200 行的服务器既是可用的连接器，
 * 也是 capability-pack 的连通性自检样本（mcp_tools 一调就知道链路通不通）。
 *
 * 协议：JSON-RPC 2.0，按行分隔（MCP stdio 传输）。支持 initialize /
 * tools/list / tools/call / resources/list，以及 ping。
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const PROTOCOL = '2024-11-05';
const SERVER = { name: 'dsh-fs-mcp', version: '1.0.0' };
const ROOT = process.env.DSH_FS_MCP_ROOT ? resolve(process.env.DSH_FS_MCP_ROOT) : process.cwd();

function inside(target) {
  const r = resolve(ROOT);
  const t = resolve(target);
  return t === r || t.startsWith(r + (process.platform === 'win32' ? '\\' : '/'));
}

const TOOLS = [
  {
    name: 'fs_list',
    description: '列出目录内容（只读）。path 省略时用服务器根目录。',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: '目录路径' } },
    },
    run: ({ path }) => {
      const dir = resolve(ROOT, path ?? '.');
      if (!inside(dir)) throw new Error(`拒绝访问根目录之外的路径：${dir}`);
      const rows = readdirSync(dir, { withFileTypes: true }).slice(0, 500).map((e) => ({
        name: e.name,
        type: e.isDirectory() ? 'dir' : 'file',
        size: e.isFile() ? safeSize(join(dir, e.name)) : undefined,
      }));
      return { root: dir, entries: rows };
    },
  },
  {
    name: 'fs_read',
    description: '读取文本文件（最多 200KB）。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '文件路径' },
        maxChars: { type: 'integer', description: '最多返回多少字符，默认 40000' },
      },
      required: ['path'],
    },
    run: ({ path, maxChars }) => {
      const file = resolve(ROOT, path);
      if (!inside(file)) throw new Error(`拒绝访问根目录之外的路径：${file}`);
      const st = statSync(file);
      if (!st.isFile()) throw new Error(`不是文件：${file}`);
      const text = readFileSync(file, 'utf8').slice(0, Math.min(Number(maxChars) || 40000, 200000));
      return {
        path: file,
        bytes: st.size,
        sha256: createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16),
        text,
      };
    },
  },
  {
    name: 'fs_write',
    description: '写入文本文件（覆盖）。父目录必须已存在。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '文件路径' },
        content: { type: 'string', description: '文件内容' },
      },
      required: ['path', 'content'],
    },
    run: ({ path, content }) => {
      const file = resolve(ROOT, path);
      if (!inside(file)) throw new Error(`拒绝访问根目录之外的路径：${file}`);
      writeFileSync(file, String(content ?? ''), 'utf8');
      return { path: file, bytes: Buffer.byteLength(String(content ?? ''), 'utf8') };
    },
  },
  {
    name: 'fs_stat',
    description: '查看路径信息：类型、大小、修改时间。',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: '路径' } },
      required: ['path'],
    },
    run: ({ path }) => {
      const p = resolve(ROOT, path);
      if (!inside(p)) throw new Error(`拒绝访问根目录之外的路径：${p}`);
      const st = statSync(p);
      return {
        path: p,
        name: basename(p),
        type: st.isDirectory() ? 'dir' : 'file',
        size: st.size,
        mtime: st.mtime.toISOString(),
      };
    },
  },
];

function safeSize(p) {
  try { return statSync(p).size; } catch { return undefined; }
}

function reply(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}

function fail(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n');
}

function handle(msg) {
  const { id, method, params } = msg;
  const isNotification = id === undefined;

  if (method === 'initialize') {
    reply(id, {
      protocolVersion: PROTOCOL,
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      serverInfo: SERVER,
      instructions: `文件操作服务器，根目录：${ROOT}。所有路径都被限制在根目录内。`,
    });
    return;
  }
  if (method === 'notifications/initialized' || isNotification) return;

  if (method === 'ping') { reply(id, {}); return; }

  if (method === 'tools/list') {
    reply(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    return;
  }

  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params?.name);
    if (!tool) { fail(id, -32602, `未知工具：${params?.name}`); return; }
    try {
      const value = tool.run(params?.arguments ?? {});
      reply(id, { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value });
    } catch (error) {
      reply(id, { isError: true, content: [{ type: 'text', text: `错误：${error.message}` }] });
    }
    return;
  }

  if (method === 'resources/list') { reply(id, { resources: [] }); return; }
  if (method === 'prompts/list') { reply(id, { prompts: [] }); return; }

  fail(id, -32601, `未实现的方法：${method}`);
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  for (;;) {
    const nl = buffer.indexOf('\n');
    if (nl < 0) break;
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    try {
      handle(JSON.parse(line));
    } catch (error) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: `解析失败：${error.message}` } }) + '\n');
    }
  }
});
process.stdin.on('end', () => process.exit(0));
