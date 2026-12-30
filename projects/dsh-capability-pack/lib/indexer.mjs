import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import {
  AGENTS_HOME, INDEX_FILE, INDEX_TSV, MCP_REGISTRY_FILE, PRESET_DIR, STATE_DIR,
  USER_SKILLS, MARKET_SKILLS,
} from './paths.mjs';

/**
 * 能力索引：把“磁盘上有什么”摊平成一张表，供模型/界面按需检索。
 *
 * 关键事实（决定这里为什么这么写）：
 *   - dsh-skill-filesystem 只发现技能根**顶层**的 `<name>/SKILL.md` 或 `<name>.md`，
 *     深层嵌套的 SKILL.md 故意不发现。所以市场克隆里的几千个技能默认是“仓库”而不是
 *     “已加载技能”——这正是懒加载的天然边界：索引里可见，装到顶层才进 catalog。
 *   - 一个技能只按 name 保留一条，按来源优先级取胜，避免同名技能把上下文撑爆。
 */

const PRIORITY = {
  project: 100,
  'user-installed': 200,
  'agents-installed': 150,
  workbuddy: 350,
  'vendor-nested': 300,
  market: 400,
};

/** WorkBuddy 的专家/技能目录（由 tools/import-workbuddy.mjs 生成）。 */
const WB_CATALOG = new URL('../data/workbuddy-catalog.json', import.meta.url);

const SKIP_DIRS = new Set(['node_modules', '.git', '.system', 'dist', 'build', 'coverage', '__pycache__']);

function readText(file, limit = 64 * 1024) {
  try {
    const st = statSync(file);
    if (st.size > limit) return readFileSync(file).subarray(0, limit).toString('utf8');
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** 解析 SKILL.md 的 YAML frontmatter（只取本插件需要的字段，容忍不完整）。 */
export function parseFrontmatter(text) {
  if (!text) return {};
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const block = m ? m[1] : '';
  const field = (key) => {
    const line = new RegExp(`^${key}\\s*:\\s*(.*)$`, 'm').exec(block);
    if (!line) return undefined;
    let v = line[1].trim();
    if (!v) {
      // 支持 `description: |` / `>` 折叠块
      const multi = new RegExp(`^${key}\\s*:\\s*[|>][-+]?\\s*\\r?\\n((?:[ \\t]+.*\\r?\\n?)+)`, 'm').exec(block);
      if (!multi) return undefined;
      return multi[1].split(/\r?\n/).map((s) => s.trim()).filter(Boolean).join(' ');
    }
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    return v;
  };
  return {
    name: field('name'),
    description: field('description'),
    whenToUse: field('whenToUse') ?? field('when_to_use'),
    modelInvocation: field('disable-model-invocation'),
    userInvocable: field('user-invocable'),
  };
}

function walkSkillFiles(root, maxDepth = 4) {
  const out = [];
  const visit = (dir, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory() || SKIP_DIRS.has(e.name)) continue;
      if (e.name.startsWith('.') && e.name !== '.system') continue;
      const full = join(dir, e.name);
      const skill = join(full, 'SKILL.md');
      if (existsSync(skill)) out.push(skill);
      visit(full, depth + 1);
    }
  };
  visit(root, 1);
  return out;
}

function listTopLevelSkills(root) {
  const out = [];
  let entries;
  try { entries = readdirSync(root, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name === '.system' || e.name.startsWith('.')) continue;
    if (e.isDirectory()) {
      const f = join(root, e.name, 'SKILL.md');
      if (existsSync(f)) out.push(f);
    } else if (e.isFile() && e.name.toLowerCase().endsWith('.md')) {
      out.push(join(root, e.name));
    }
  }
  return out;
}

function addSkill(map, file, source, workspace) {
  const text = readText(file);
  if (text === null) return;
  const fm = parseFrontmatter(text);
  const dir = basename(dirname(file));
  const fallback = basename(file).replace(/\.md$/i, '');
  const name = (fm.name || (fallback === 'SKILL' ? dir : fallback)).trim();
  if (!name) return;
  const key = name.toLowerCase();
  const prev = map.get(key);
  const rank = PRIORITY[source] ?? 999;
  const entry = {
    name,
    description: (fm.description || '').trim().slice(0, 600),
    whenToUse: (fm.whenToUse || '').trim().slice(0, 300),
    path: file,
    source,
    installed: source === 'project' || source === 'user-installed' || source === 'agents-installed',
    rank,
    modelInvocation: fm.modelInvocation === 'true' ? false : true,
    userInvocable: fm.userInvocable === 'false' ? false : true,
    workspace: workspace ?? null,
  };
  if (!prev || rank < prev.rank) map.set(key, entry);
  else if (prev) prev.altPaths = (prev.altPaths ?? []).concat(file);
}

function readWorkBuddySkills() {
  try {
    const data = JSON.parse(readFileSync(WB_CATALOG, 'utf8'));
    return Array.isArray(data?.skills) ? data.skills : [];
  } catch { return []; }
}

function readWorkBuddyExperts() {
  try {
    const data = JSON.parse(readFileSync(WB_CATALOG, 'utf8'));
    return {
      experts: Array.isArray(data?.experts) ? data.experts : [],
      categories: Array.isArray(data?.categories) ? data.categories : [],
      stats: data?.stats ?? null,
    };
  } catch { return { experts: [], categories: [], stats: null }; }
}

function readPresets() {
  const out = [];
  let entries;
  try { entries = readdirSync(PRESET_DIR, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const file = join(PRESET_DIR, e.name, 'preset.yml');
    const text = readText(file, 16 * 1024);
    if (!text) continue;
    const get = (k) => {
      const m = new RegExp(`^${k}\\s*:\\s*(.+)$`, 'm').exec(text);
      return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
    };
    out.push({
      name: get('name') || e.name,
      id: e.name,
      description: get('description'),
      order: Number(get('order')) || 99,
      path: join(PRESET_DIR, e.name),
    });
  }
  return out.sort((a, b) => a.order - b.order);
}

function readMcpRegistry() {
  try {
    const raw = readFileSync(MCP_REGISTRY_FILE, 'utf8');
    const data = JSON.parse(raw);
    if (Array.isArray(data?.servers)) return data.servers;
    if (Array.isArray(data)) return data;
  } catch { /* 没有就空表 */ }
  return [];
}

/**
 * 建索引。纯读操作，不修改任何技能文件。
 * @param {{workspace?: string, write?: boolean}} opts
 */
export function buildIndex(opts = {}) {
  const workspace = opts.workspace ? resolve(opts.workspace) : process.cwd();
  const map = new Map();
  const workspaceRoots = [
    join(workspace, '.dsh', 'skills'),
    join(workspace, '.agents', 'skills'),
  ];

  for (const root of workspaceRoots) {
    for (const f of listTopLevelSkills(root)) addSkill(map, f, 'project', workspace);
  }
  for (const f of listTopLevelSkills(USER_SKILLS)) addSkill(map, f, 'user-installed');
  for (const f of listTopLevelSkills(join(AGENTS_HOME, 'skills'))) addSkill(map, f, 'agents-installed');
  // WorkBuddy 技能：路径直接指向它自己的 SKILL.md，装载时复制进 DSH 技能根
  for (const s of readWorkBuddySkills()) {
    if (!s?.path || !existsSync(s.path)) continue;
    addSkill(map, s.path, 'workbuddy');
  }

  for (const f of walkSkillFiles(USER_SKILLS, 4)) addSkill(map, f, 'vendor-nested');
  for (const f of walkSkillFiles(MARKET_SKILLS, 4)) addSkill(map, f, 'market');

  const skills = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  const installed = skills.filter((s) => s.installed);
  const presets = readPresets();
  const mcp = readMcpRegistry();
  const wb = readWorkBuddyExperts();

  const index = {
    version: 1,
    builtAt: new Date().toISOString(),
    workspace,
    counts: {
      skills: skills.length,
      installed: installed.length,
      available: skills.length - installed.length,
      presets: presets.length,
      experts: wb.experts.length,
      expertCategories: wb.categories.length,
      mcp: mcp.length,
      mcpEnabled: mcp.filter((s) => s.enabled !== false).length,
    },
    presets,
    skills,
    mcp,
  };

  if (opts.write !== false) {
    mkdirSync(STATE_DIR, { recursive: true });
    writeFileSync(INDEX_FILE, JSON.stringify(index, null, 2), 'utf8');
    const tsv = ['name\tdescription\tpath\tsource\tinstalled']
      .concat(skills.map((s) => [s.name, s.description.replace(/\s+/g, ' '), s.path, s.source, s.installed ? '1' : '0'].join('\t')))
      .join('\n');
    writeFileSync(INDEX_TSV, tsv + '\n', 'utf8');
  }
  return index;
}

export function readIndex() {
  try { return JSON.parse(readFileSync(INDEX_FILE, 'utf8')); } catch { return null; }
}

/** 关键词检索：name/whenToUse/description 加权，返回排序后的前 limit 条。 */
export function searchIndex(index, query, { kind = 'all', limit = 8 } = {}) {
  const terms = String(query || '').toLowerCase().split(/[\s,，;；/]+/).filter((t) => t.length > 0);
  const score = (entry, fields) => {
    if (terms.length === 0) return 1;
    let s = 0;
    const lname = (entry.name || '').toLowerCase();
    const lwhen = (fields.when || '').toLowerCase();
    const ldesc = (fields.desc || '').toLowerCase();
    for (const t of terms) {
      if (lname === t) s += 12;
      else if (lname.includes(t)) s += 8;
      if (lwhen.includes(t)) s += 4;
      if (ldesc.includes(t)) s += 2;
    }
    return s;
  };

  const out = [];
  if (kind === 'all' || kind === 'skill') {
    for (const s of index.skills ?? []) {
      const sc = score(s, { when: s.whenToUse, desc: s.description });
      if (sc > 0) out.push({ kind: 'skill', score: sc, ...s });
    }
  }
  if (kind === 'all' || kind === 'mcp') {
    for (const s of index.mcp ?? []) {
      const sc = score(s, { when: s.description, desc: (s.tools ?? []).join(' ') });
      if (sc > 0) out.push({ kind: 'mcp', score: sc, ...s });
    }
  }
  if (kind === 'all' || kind === 'preset') {
    for (const s of index.presets ?? []) {
      const sc = score(s, { when: '', desc: s.description });
      if (sc > 0) out.push({ kind: 'preset', score: sc, ...s });
    }
  }
  out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return out.slice(0, limit);
}

export function ensureStateDir() {
  mkdirSync(STATE_DIR, { recursive: true });
  return STATE_DIR;
}

export function relativeToHome(p) {
  try { return relative(STATE_DIR, p); } catch { return p; }
}
