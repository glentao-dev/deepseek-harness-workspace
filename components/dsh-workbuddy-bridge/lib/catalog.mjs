// Read-only discovery of installed WorkBuddy experts, skills and connector definitions.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parseFrontmatter, firstParagraph, collapse } from './text.mjs';

function safeReaddir(dir, withFileTypes = true) { try { return fs.readdirSync(dir, { withFileTypes }); } catch { return []; } }
function statSafe(p) { try { return fs.statSync(p); } catch { return null; } }
function readText(file, maxBytes = 64 * 1024) {
  try { const fd = fs.openSync(file, 'r'); try { const size = Math.min(fs.fstatSync(fd).size, maxBytes); const buf = Buffer.alloc(size); const n = fs.readSync(fd, buf, 0, size, 0); return buf.subarray(0, n).toString('utf8'); } finally { fs.closeSync(fd); } } catch { return ''; }
}
function walkFiles(dir, predicate, out = [], depth = 0, maxDepth = 7) {
  if (depth > maxDepth) return out;
  for (const ent of safeReaddir(dir)) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(p, predicate, out, depth + 1, maxDepth);
    else if (ent.isFile() && predicate(ent.name, p)) out.push(p);
  }
  return out;
}
function localized(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return value.zh || value.zh_CN || value['zh-cn'] || value.en || Object.values(value).find((x) => typeof x === 'string') || '';
  return '';
}
function cleanDescription(v) { return collapse(v).replace(/^\|\s*$/, ''); }
export function resolveWorkBuddyHome(config = {}) {
  return path.resolve(config.workbuddyHome || process.env.WORKBUDDY_HOME || path.join(os.homedir(), '.workbuddy'));
}
export function buildCatalog({ wbHome }) {
  const warnings = [];
  const skills = new Map();
  const experts = new Map();
  const connectors = new Map();

  // --- Skills: user-installed first, then plugin caches (dedupe by name) ---
  const skillCandidates = [];
  const addSkillsUnder = (root, priority) => {
    if (!fs.existsSync(root)) return;
    for (const file of walkFiles(root, (n) => n === 'SKILL.md')) {
      const st = statSafe(file); if (!st) continue;
      const md = readText(file, 64 * 1024);
      const fm = parseFrontmatter(md).data;
      const dirName = path.basename(path.dirname(file));
      const rawName = collapse(fm.name) || dirName;
      const name = /^[a-z0-9][a-z0-9._-]*$/i.test(rawName) ? rawName : dirName;
      if (!name) continue;
      const body = md.slice(md.indexOf('---', 3) + 3 || 0);
      let description = cleanDescription(fm.description_zh) || cleanDescription(fm.description) || cleanDescription(fm.description_en);
      if (!description) description = firstParagraph(body);
      skillCandidates.push({
        kind: 'skill', id: name, name: collapse(fm.display_name || fm.displayName || fm.display_name_en || name),
        description: collapse(description) || '（无描述）', tags: [fm.slug, fm.name].filter(Boolean).map(String),
        file, resourceBase: path.dirname(file), priority, mtimeMs: st.mtimeMs,
        searchText: md.slice(0, 24000),
      });
    }
  };
  addSkillsUnder(path.join(wbHome, 'skills'), 3);
  addSkillsUnder(path.join(wbHome, 'connectors', 'skills'), 2);
  addSkillsUnder(path.join(wbHome, 'plugins', 'cache'), 1);
  for (const c of skillCandidates) {
    const prev = skills.get(c.id);
    if (!prev || c.priority > prev.priority || (c.priority === prev.priority && c.mtimeMs > prev.mtimeMs)) skills.set(c.id, c);
  }

  // --- Experts: installed expert packs in WorkBuddy's plugin cache ---
  const cacheRoot = path.join(wbHome, 'plugins', 'cache');
  const pluginJsons = walkFiles(cacheRoot, (n) => n === 'plugin.json');
  for (const pj of pluginJsons) {
    let j; try { j = JSON.parse(readText(pj, 256 * 1024) || fs.readFileSync(pj, 'utf8')); } catch { continue; }
    if (!j || !j.expertType) continue;
    const pluginDir = path.resolve(path.dirname(pj), '..');
    if (!fs.existsSync(pluginDir)) continue;
    let agentFiles = [];
    if (Array.isArray(j.agents)) agentFiles = j.agents.map((x) => typeof x === 'string' ? path.resolve(pluginDir, x) : '').filter((x) => x && fs.existsSync(x));
    if (!agentFiles.length) agentFiles = walkFiles(path.join(pluginDir, 'agents'), (n) => n.endsWith('.md'), [], 0, 2);
    if (!agentFiles.length) continue;
    const id = collapse(j.name) || path.basename(pluginDir);
    const name = localized(j.displayName) || id;
    const profession = localized(j.profession);
    const desc = localized(j.displayDescription) || collapse(j.description);
    const tagList = [];
    if (Array.isArray(j.tags)) for (const t of j.tags) { const s = localized(t); if (s) tagList.push(s); }
    const agentHead = readText(agentFiles[0], 12000);
    const bundled = [];
    for (const sf of walkFiles(path.join(pluginDir, 'skills'), (n) => n === 'SKILL.md', [], 0, 3)) {
      const fm = parseFrontmatter(readText(sf, 20000)).data; const n = collapse(fm.name) || path.basename(path.dirname(sf)); if (n) bundled.push(n);
    }
    const st = statSafe(pluginDir);
    const rec = { kind: 'expert', id, name, profession, description: collapse([profession, desc].filter(Boolean).join(' · ')) || '（无描述）', tags: [j.expertType, ...tagList], agentFiles, bundledSkills: [...new Set(bundled)], pluginDir, priority: 1, mtimeMs: st?.mtimeMs || 0, searchText: [name, profession, desc, ...tagList, agentHead].join('\n') };
    const prev = experts.get(id);
    if (!prev || rec.mtimeMs > prev.mtimeMs) experts.set(id, rec);
  }

  // --- Connectors: from installed_plugins.json, each root mcp.json ---
  const installedFile = path.join(wbHome, 'plugins', 'installed_plugins.json');
  let installed = null;
  try { installed = JSON.parse(fs.readFileSync(installedFile, 'utf8')); } catch { warnings.push('未读到 installed_plugins.json，连接器可能不完整'); }
  const addConnectorAt = (installPath) => {
    const mcpFile = path.join(installPath, 'mcp.json');
    if (!fs.existsSync(mcpFile)) return;
    let mj, pj = {};
    try { mj = JSON.parse(fs.readFileSync(mcpFile, 'utf8')); } catch { return; }
    try { pj = JSON.parse(fs.readFileSync(path.join(installPath, '.codebuddy-plugin', 'plugin.json'), 'utf8')); } catch {}
    const servers = mj?.mcpServers && typeof mj.mcpServers === 'object' ? mj.mcpServers : {};
    const baseId = collapse(pj.name || Object.keys(servers)[0]) || path.basename(installPath);
    const ext = pj?.extensions?.['ai.workbuddy'] || {};
    const disp = ext.display || {};
    const name = localized(disp.name) || disp.name || baseId;
    const description = localized(disp.description) || collapse(pj.description);
    for (const [serverKey, server] of Object.entries(servers)) {
      if (!server || typeof server !== 'object' || !server.url) continue;
      const id = Object.keys(servers).length === 1 ? baseId : `${baseId}:${serverKey}`;
      const type = String(server.type || '').toLowerCase();
      const transport = type === 'sse' ? 'sse' : 'http';
      const st = statSafe(installPath);
      connectors.set(id, { kind: 'connector', id, serverKey, name, description: description || '（无描述）', tags: ['workbuddy', 'connector', baseId, name], url: String(server.url), transport, headers: server.headers && typeof server.headers === 'object' ? server.headers : {}, authMode: ext.auth?.mode || 'oauth', installPath, mtimeMs: st?.mtimeMs || 0, searchText: [baseId, name, description, server.url, serverKey].join('\n') });
    }
  };
  if (installed?.plugins && typeof installed.plugins === 'object') {
    for (const entries of Object.values(installed.plugins)) {
      const arr = Array.isArray(entries) ? entries : [];
      const latest = arr.slice().sort((a, b) => String(b.lastUpdated || '').localeCompare(String(a.lastUpdated || '')))[0];
      if (latest?.installPath && fs.existsSync(latest.installPath)) addConnectorAt(latest.installPath);
    }
  }
  // Fallback for profiles without installed_plugins.json: direct scan of connector plugin cache.
  if (connectors.size === 0) {
    for (const mcp of walkFiles(cacheRoot, (n) => n === 'mcp.json')) {
      const dir = path.dirname(mcp);
      if (fs.existsSync(path.join(dir, '.codebuddy-plugin', 'plugin.json'))) addConnectorAt(dir);
    }
  }

  const generatedAt = Date.now();
  return { generatedAt, wbHome, skills, experts, connectors, warnings, stats: { skills: skills.size, experts: experts.size, connectors: connectors.size } };
}

export class WorkBuddyCatalog {
  constructor({ wbHome, maxAgeMs = 5 * 60 * 1000 }) { this.wbHome = wbHome; this.maxAgeMs = maxAgeMs; this.state = null; }
  get({ refresh = false } = {}) {
    if (!refresh && this.state && Date.now() - this.state.generatedAt < this.maxAgeMs) return this.state;
    this.state = buildCatalog({ wbHome: this.wbHome });
    return this.state;
  }
}

export function formatToolParams(schema) {
  if (!schema || typeof schema !== 'object') return '无参数';
  const props = schema.properties && typeof schema.properties === 'object' ? Object.keys(schema.properties) : [];
  const req = new Set(Array.isArray(schema.required) ? schema.required : []);
  const shown = props.slice(0, 8).map((x) => req.has(x) ? x + '*' : x);
  if (props.length > shown.length) shown.push(`…共${props.length}项`);
  return shown.length ? shown.join(', ') : '无参数';
}