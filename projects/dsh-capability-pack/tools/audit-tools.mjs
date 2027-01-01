#!/usr/bin/env node
/**
 * 工具面审计：谁在往模型的工具列表里塞东西，塞了多少，哪些功能重叠。
 *
 *   node tools/audit-tools.mjs [--profile desktop] [--asar <app.asar>] [--json]
 *
 * 数据来源：
 *   A) profile 里**声明过**的第三方依赖（不把传递依赖算进来）；
 *   B) app.asar 里 DSH 自带包里所有 defineTool 名称（直接读归档，不落盘）。
 *
 * 用途：在“装了一堆插件”的机器上判断哪些是重复能力、哪些根本没注册工具。
 * 注意：这里数的是**可能**注册的工具；实际是否加载取决于组合配置。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DSH_HOME } from '../lib/paths.mjs';

const argv = process.argv.slice(2);
const getArg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const profileName = getArg('--profile', process.env.DSH_PROFILE || 'desktop');
const profileDir = join(DSH_HOME, 'profiles', profileName);
const localAppData = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
const asarPath = getArg('--asar', join(localAppData, 'Programs', 'DeepSeek Harness', 'resources', 'app.asar'));
const asJson = argv.includes('--json');

// 两种注册风格都要覆盖：
//   ① defineTool({ name, description, parameters })
//   ② 自建注册器 ctx.tools.register({ name, description, parameters })（dsh-ops 这类）
const PATTERNS = [
  /defineTool\d*\(\s*\{[\s\S]{0,2000}?name:\s*["']([a-zA-Z0-9_]{2,48})["']/g,
  /register\(\s*\{[\s\S]{0,800}?name:\s*["']([a-z][a-z0-9_]{2,40})["'][\s\S]{0,500}?parameters\s*:/g,
];

function toolNames(text) {
  const out = new Set();
  for (const re of PATTERNS) for (const m of text.matchAll(re)) out.add(m[1]);
  return out;
}

function scanDir(dir, depth = 0, acc = new Set()) {
  if (depth > 3 || !existsSync(dir)) return acc;
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return acc; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) { scanDir(full, depth + 1, acc); continue; }
    if (!/\.(js|mjs)$/.test(e.name)) continue;
    try {
      const buf = readFileSync(full);
      if (buf.length > 6_000_000) continue;
      for (const n of toolNames(buf.toString('utf8'))) acc.add(n);
    } catch { /* ignore */ }
  }
  return acc;
}

/* ---------- A) profile 声明的第三方包 ---------- */
const pkgFile = join(profileDir, 'package.json');
const profileRows = [];
if (existsSync(pkgFile)) {
  const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
  for (const name of Object.keys(pkg.dependencies ?? {})) {
    const dir = join(profileDir, 'node_modules', name);
    if (!existsSync(dir)) { profileRows.push({ name, tools: [], missing: true }); continue; }
    profileRows.push({ name, tools: [...scanDir(dir)].sort() });
  }
}

/* ---------- B) 自带包 ---------- */
const shipped = new Map();
if (existsSync(asarPath)) {
  const buf = readFileSync(asarPath);
  const headerSize = buf.readUInt32LE(12);
  const header = JSON.parse(buf.subarray(16, 16 + headerSize).toString('utf8'));
  const dataBase = 8 + buf.readUInt32LE(4);
  const walk = (node, prefix) => {
    for (const [k, v] of Object.entries(node.files ?? {})) {
      const path = `${prefix}/${k}`;
      if (v.files) { walk(v, path); continue; }
      if (!/\.js$/.test(k)) continue;
      const m = /^\/dsh\/node_modules\/@deepseek-ai\/([^/]+)\//.exec(path);
      if (!m) continue;
      if (!/^dsh-(tool-|skill-office|office|mcp)/.test(m[1])) continue;
      const off = dataBase + Number(v.offset);
      const text = buf.subarray(off, off + Number(v.size)).toString('utf8');
      const set = shipped.get(m[1]) ?? new Set();
      for (const n of toolNames(text)) set.add(n);
      shipped.set(m[1], set);
    }
  };
  walk(header, '');
}

/* ---------- 汇总 ---------- */
const owners = new Map();
for (const r of profileRows) for (const t of r.tools) owners.set(t, [...new Set([...(owners.get(t) ?? []), r.name])]);
for (const [p, set] of shipped) for (const t of set) owners.set(t, [...new Set([...(owners.get(t) ?? []), `@deepseek-ai/${p}`])]);

const clashes = [...owners.entries()].filter(([, v]) => v.length > 1);

const result = {
  profile: profileName,
  at: new Date().toISOString(),
  profilePackages: profileRows,
  shippedPackages: [...shipped.entries()].map(([name, set]) => ({ name, tools: [...set].sort() })),
  clashes: clashes.map(([tool, from]) => ({ tool, from })),
  totals: {
    profileTools: profileRows.reduce((n, r) => n + r.tools.length, 0),
    shippedTools: [...shipped.values()].reduce((n, s) => n + s.size, 0),
  },
};

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

console.log(`工具面审计 · profile=${profileName}`);
console.log('\nA. 第三方包（profile 声明过）');
for (const r of profileRows) {
  if (r.missing) { console.log(`  !   ${r.name}（声明了但没装 → 会让启动报错，跑 doctor check --fix）`); continue; }
  if (r.tools.length === 0) { console.log(`  0   ${r.name}（没有注册模型工具）`); continue; }
  console.log(`  ${String(r.tools.length).padStart(2)}  ${r.name}: ${r.tools.join(', ')}`);
}

console.log('\nB. DSH 自带包（实际加载取决于组合）');
for (const [name, set] of [...shipped.entries()].sort()) {
  if (set.size === 0) continue;
  console.log(`  ${String(set.size).padStart(2)}  ${name}: ${[...set].sort().join(', ')}`);
}

console.log('\nC. 跨来源重名');
if (clashes.length === 0) console.log('  （无）');
for (const [tool, from] of clashes) console.log(`  ${tool}: ${from.join(' + ')}`);

console.log(`\n合计：第三方 ${result.totals.profileTools} 个工具 / 自带 ${result.totals.shippedTools} 个工具`);
console.log('提示：工具 schema 每次请求都要带。减少“重叠的整块能力”比逐个改描述更划算。');
