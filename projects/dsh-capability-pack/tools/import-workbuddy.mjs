#!/usr/bin/env node
/**
 * 把本机 WorkBuddy 的「专家目录 + 已装技能」导成我们的能力中心数据。
 *
 *   node tools/import-workbuddy.mjs [--out data/workbuddy-catalog.json]
 *
 * 数据来源（都是 WorkBuddy 自己缓存到本机的文件，不联网）：
 *   ~/.workbuddy/app/cache/experts/manifest.json   448 位专家 / 15 个分类
 *   ~/.workbuddy/.skill-list-cache.json            已装技能清单（含 SKILL.md 路径）
 *   ~/.workbuddy/skills/<name>/SKILL.md            技能正文（索引与装载都指向这里）
 *
 * 为什么这么做：WorkBuddy 的专家体系是它最厚的资产（448 位、带职业/标签/初始提示词），
 * 与其自己编几十个“专家”，不如把它本机的目录结构搬过来，用 DSH 的工具链跑。
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const getArg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const WB_HOME = getArg('--workbuddy-home', join(homedir(), '.workbuddy'));
const outFile = resolve(PKG_DIR, getArg('--out', join('data', 'workbuddy-catalog.json')));

const pick = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  return v.zh ?? v.en ?? Object.values(v)[0] ?? '';
};

function readJson(file, fallback = null) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

/* ------------------------------ 专家 ------------------------------ */

const manifestFile = join(WB_HOME, 'app', 'cache', 'experts', 'manifest.json');
const manifest = readJson(manifestFile);
const catName = new Map();
const categories = [];

if (manifest?.categories) {
  for (const c of manifest.categories) {
    const name = pick(c.name) || c.id;
    catName.set(c.id, name);
    categories.push({ id: c.id, name, description: pick(c.description).slice(0, 120), count: 0 });
  }
}

const experts = [];
for (const e of manifest?.experts ?? []) {
  const cat = e.categoryId ?? '';
  const entry = {
    id: e.id,
    cat,
    catName: catName.get(cat) ?? cat,
    name: pick(e.displayName) || e.id,
    profession: pick(e.profession),
    desc: pick(e.description).slice(0, 320),
    tags: Array.isArray(e.tags) ? e.tags.map(pick).filter(Boolean).slice(0, 5) : [],
    init: pick(e.defaultInitPrompt).slice(0, 600),
    agent: e.agentName ?? e.id,
    plugin: e.plugin ?? '',
  };
  if (!entry.name) continue;
  experts.push(entry);
  const c = categories.find((x) => x.id === cat);
  if (c) c.count += 1;
}

/* ------------------------------ 技能 ------------------------------ */

const skills = [];
const seen = new Set();
const cache = readJson(join(WB_HOME, '.skill-list-cache.json'));
for (const s of cache?.results ?? []) {
  const name = s.name;
  if (!name || seen.has(name)) continue;
  const file = s.filePath ?? '';
  if (!file || !existsSync(file)) continue;
  seen.add(name);
  skills.push({
    name,
    desc: String(s.description ?? '').replace(/\s+/g, ' ').slice(0, 320),
    path: file,
    dir: dirname(file),
    disabled: s.disable === true,
  });
}

// 目录里存在但缓存没列出的技能也补上
const skillsRoot = join(WB_HOME, 'skills');
if (existsSync(skillsRoot)) {
  for (const name of readdirSync(skillsRoot, { withFileTypes: true })) {
    if (!name.isDirectory() || seen.has(name.name)) continue;
    const file = join(skillsRoot, name.name, 'SKILL.md');
    if (!existsSync(file)) continue;
    seen.add(name.name);
    const head = readFileSync(file, 'utf8').slice(0, 4000);
    const desc = /description\s*:\s*(.+)/.exec(head)?.[1]?.trim() ?? '';
    skills.push({ name: name.name, desc: desc.slice(0, 320), path: file, dir: dirname(file), disabled: false });
  }
}

/* ------------------------------ 输出 ------------------------------ */

const catalog = {
  version: 1,
  importedAt: new Date().toISOString(),
  source: {
    workbuddyHome: WB_HOME,
    manifest: manifestFile,
    manifestUpdated: manifest?.lastUpdated ?? null,
    skillCache: join(WB_HOME, '.skill-list-cache.json'),
  },
  stats: {
    experts: experts.length,
    categories: categories.length,
    skills: skills.length,
    categoriesWithExperts: categories.filter((c) => c.count > 0).length,
  },
  categories: categories.filter((c) => c.count > 0).sort((a, b) => b.count - a.count),
  experts,
  skills,
};

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(catalog, null, 1), 'utf8');

console.log('WorkBuddy 目录已导入');
console.log(`  专家      ${catalog.stats.experts}（${catalog.stats.categoriesWithExperts} 个分类有内容）`);
console.log(`  技能      ${catalog.stats.skills}`);
console.log(`  输出      ${outFile}`);
console.log(`  大小      ${(readFileSync(outFile).length / 1024).toFixed(1)} KB`);
if (catalog.stats.experts === 0) {
  console.log('\n提示：没读到专家清单。确认 WorkBuddy 至少启动过一次（才会缓存 manifest.json）。');
}
