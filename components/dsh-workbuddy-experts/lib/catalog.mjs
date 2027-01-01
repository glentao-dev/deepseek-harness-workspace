// Read-only discovery of installed WorkBuddy expert packs and skills.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parseFrontmatter, firstParagraph, collapse } from './text.mjs';

function safeReaddir(dir) { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } }
function statSafe(p) { try { return fs.statSync(p); } catch { return null; } }
function readText(file, maxBytes = 128 * 1024) {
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
  if (value && typeof value === 'object') return value.zh || value.zh_CN || value.en || Object.values(value).find((x) => typeof x === 'string') || '';
  return '';
}
function truthy(v) { return v === true || String(v ?? '').trim().toLowerCase() === 'true'; }
export function resolveWorkBuddyHome(config = {}) { return path.resolve(config.workbuddyHome || process.env.WORKBUDDY_HOME || path.join(os.homedir(), '.workbuddy')); }
export function nativeSkillName(id) { return 'wb-skill-' + String(id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
export function nativeExpertName(id) { return 'wb-expert-' + String(id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }

export function buildCatalog({ wbHome }) {
  const warnings = []; const skills = new Map(); const experts = new Map();
  // Higher priority wins by insertion order; cache duplicates are resolved below.
  const allSkillCandidates = [];
  for (const [dir, priority] of [[path.join(wbHome, 'skills'), 3], [path.join(wbHome, 'connectors', 'skills'), 2], [path.join(wbHome, 'plugins', 'cache'), 1]]) {
    if (!fs.existsSync(dir)) continue;
    for (const file of walkFiles(dir, (n) => n === 'SKILL.md')) {
      if (/^\d+\.\d+\.\d+/.test(path.basename(path.dirname(file)))) continue; // skip version-root pseudo skills inside plugin cache
      const st = statSafe(file); if (!st) continue; const md = readText(file, 128 * 1024); const fm = parseFrontmatter(md).data;
      const dirName = path.basename(path.dirname(file)); const rawName = collapse(fm.name) || dirName;
      const id = /^[a-z0-9][a-z0-9._-]*$/i.test(rawName) ? rawName : dirName; if (!id) continue;
      const body = md.includes('\n---') ? md.slice(md.indexOf('\n---', 3) + 4) : md;
      let description = collapse(fm.description_zh || fm.description || fm.description_en); if (!description || description === '|') description = firstParagraph(body);
      const inv = { modelInvocable: !(truthy(fm['disable-model-invocation']) || truthy(fm.disableModelInvocation) || truthy(fm.disableModelInvocations)), userInvocable: !(truthy(fm['disable-user-invocation']) || truthy(fm.disableUserInvocation)) };
      allSkillCandidates.push({ id, name: collapse(fm.display_name || fm.displayName || fm.display_name_en || id), description: description || '（无描述）', whenToUse: collapse(fm.whenToUse || fm.when_to_use || '') || undefined, file, resourceBase: path.dirname(file), invocation: inv, priority, mtimeMs: st.mtimeMs, searchText: md.slice(0, 24000) });
    }
  }
  for (const c of allSkillCandidates) { const prev = skills.get(c.id); if (!prev || c.priority > prev.priority || (c.priority === prev.priority && c.mtimeMs > prev.mtimeMs)) skills.set(c.id, c); }

  const cacheRoot = path.join(wbHome, 'plugins', 'cache');
  for (const pj of walkFiles(cacheRoot, (n) => n === 'plugin.json')) {
    let j; try { j = JSON.parse(readText(pj, 512 * 1024) || fs.readFileSync(pj, 'utf8')); } catch { continue; }
    if (!j || !j.expertType) continue;
    const pluginDir = path.resolve(path.dirname(pj), '..'); if (!fs.existsSync(pluginDir)) continue;
    let agentFiles = [];
    if (Array.isArray(j.agents)) agentFiles = j.agents.map((x) => typeof x === 'string' ? path.resolve(pluginDir, x) : '').filter((x) => x && fs.existsSync(x));
    if (!agentFiles.length) agentFiles = walkFiles(path.join(pluginDir, 'agents'), (n) => n.endsWith('.md'), [], 0, 2);
    if (!agentFiles.length) continue;
    const id = collapse(j.name) || path.basename(pluginDir);
    const name = localized(j.displayName) || id; const profession = localized(j.profession); const desc = localized(j.displayDescription) || collapse(j.description);
    const agentHead = readText(agentFiles[0], 24000); const afm = parseFrontmatter(agentHead).data; const agentDesc = collapse(afm.description || '');
    const fullDesc = [...new Set([desc, agentDesc].filter(Boolean))].join(' · ');
    const tagList = []; if (Array.isArray(j.tags)) for (const t of j.tags) { const s = localized(t); if (s) tagList.push(s); }
    const bundled = []; for (const sf of walkFiles(path.join(pluginDir, 'skills'), (n) => n === 'SKILL.md', [], 0, 3)) { const sfm = parseFrontmatter(readText(sf, 20000)).data; const n = collapse(sfm.name) || path.basename(path.dirname(sf)); if (n) bundled.push(n); }
    const st = statSafe(pluginDir);
    const rec = { id, name, profession, description: collapse([profession, fullDesc].filter(Boolean).join(' · ')) || '（无描述）', expertType: j.expertType, version: j.version || '', tags: tagList, agentFiles, bundledSkills: [...new Set(bundled)], pluginDir, mtimeMs: st?.mtimeMs || 0, searchText: [id, name, profession, fullDesc, ...tagList, agentHead.slice(0, 16000)].join('\n') };
    const prev = experts.get(id); if (!prev || rec.mtimeMs > prev.mtimeMs) experts.set(id, rec);
  }
  return { generatedAt: Date.now(), wbHome, skills, experts, warnings, stats: { skills: skills.size, experts: experts.size } };
}

export class WorkBuddyCatalog {
  constructor({ wbHome, maxAgeMs = 30000 }) { this.wbHome = wbHome; this.maxAgeMs = maxAgeMs; this.state = null; }
  get({ refresh = false } = {}) { if (!refresh && this.state && Date.now() - this.state.generatedAt < this.maxAgeMs) return this.state; this.state = buildCatalog({ wbHome: this.wbHome }); return this.state; }
}