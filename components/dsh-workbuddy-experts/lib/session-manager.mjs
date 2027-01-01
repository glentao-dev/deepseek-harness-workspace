// Per-session expert persona lifecycle: select, switch, clear, persist, restore.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { SessionExpertPlugin } from './session-plugin.mjs';
import { nativeSkillName } from './catalog.mjs';
import { truncate } from './text.mjs';

const SCHEMA_VERSION = 1;
function sha256(value) { return crypto.createHash('sha256').update(String(value)).digest('hex'); }
function nowIso() { return new Date().toISOString(); }
async function ensureDir(dir) { await fsp.mkdir(dir, { recursive: true }); }
async function writeJsonAtomic(file, value) { const tmp = file + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp'; await fsp.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8'); await fsp.rename(tmp, file); }
async function readJson(file) { try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return null; } }
function lower(v) { return String(v || '').trim().toLowerCase(); }

export class SessionManager {
  constructor({ ctx, catalog, config = {} }) {
    this.ctx = ctx; this.catalog = catalog; this.config = config;
    this.sessionsDir = path.join(config.dataDir, 'sessions'); this.maxChars = config.maxChars || 60000;
    this.states = new Map(); this.live = new Map(); this.queues = new Map(); this.warnings = new Map(); this.generation = 0;
  }
  getAgent(sessionId) { try { return this.ctx.agents?.get?.(sessionId); } catch { return undefined; } }
  listAgents() { try { const listed = this.ctx.agents?.list?.(); return Array.isArray(listed) ? listed : []; } catch { return []; } }
  defaultState(sessionId) { return { schemaVersion: SCHEMA_VERSION, sessionId, revision: 0, expert: null, updatedAt: nowIso() }; }
  stateFile(sessionId) { return path.join(this.sessionsDir, sha256(sessionId) + '.json'); }
  normalizeState(value, sessionId) {
    if (!value || typeof value !== 'object') return this.defaultState(sessionId);
    const e = value.expert && typeof value.expert === 'object' ? value.expert : null;
    return { schemaVersion: SCHEMA_VERSION, sessionId, revision: Number.isFinite(Number(value.revision)) ? Number(value.revision) : 0, expert: e ? { id: String(e.id || ''), name: String(e.name || e.id || ''), root: String(e.root || ''), profession: String(e.profession || ''), version: String(e.version || '') } : null, updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : nowIso() };
  }
  async loadState(sessionId) { if (this.states.has(sessionId)) return this.states.get(sessionId); const stored = await readJson(this.stateFile(sessionId)); const state = this.normalizeState(stored, sessionId); this.states.set(sessionId, state); return state; }
  async saveState(state) { state.revision += 1; state.updatedAt = nowIso(); await ensureDir(this.sessionsDir); await writeJsonAtomic(this.stateFile(state.sessionId), state); this.states.set(state.sessionId, state); }
  queue(sessionId, task) { const prev = this.queues.get(sessionId) ?? Promise.resolve(); const next = prev.then(task, task); this.queues.set(sessionId, next.catch(() => undefined)); return next; }

  resolveExpert(idOrName) {
    const cat = this.catalog.get(); const needle = lower(idOrName);
    for (const e of cat.experts.values()) if ([e.id, e.name, path.basename(e.pluginDir)].some((x) => lower(x) === needle)) return e;
    return null;
  }
  buildPackage(expert) {
    const cat = this.catalog.get();
    const agentFile = expert.agentFiles[0]; if (!agentFile) throw new Error(`专家 ${expert.id} 没有角色定义文件`);
    const raw = fs.readFileSync(agentFile, 'utf8');
    const bundledSkills = expert.bundledSkills.map((id) => { const s = cat.skills.get(id); return { id, name: s?.name || id, nativeName: nativeSkillName(id), description: s?.description || '' }; });
    return { expert, prompt: truncate(raw, this.maxChars), promptChars: raw.length, promptTruncated: raw.length > this.maxChars, bundledSkills, agentFile };
  }
  expertInfo(expert) { return { id: expert.id, name: expert.name, root: expert.pluginDir, profession: expert.profession || '', version: expert.version || '' }; }

  async apply(agent, state, pkg) {
    const generation = String(++this.generation);
    let fiber;
    try {
      fiber = await agent.ctx.plugin(SessionExpertPlugin, { generation, expert: { id: pkg.expert.id, displayName: pkg.expert.name, root: pkg.expert.pluginDir, profession: pkg.expert.profession || '' }, prompt: pkg.prompt, bundledSkills: pkg.bundledSkills });
    } catch (e) { throw e; }
    const previous = this.live.get(agent.id);
    this.live.set(agent.id, { fiber, state, pkg, generation });
    if (previous) { try { await previous.fiber.dispose(); } catch (e) { this.ctx.logger?.warn?.('workbuddy-experts: previous fiber dispose failed: %s', String(e)); } }
  }
  async disposeLive(sessionId) { const live = this.live.get(sessionId); if (!live) return; this.live.delete(sessionId); try { await live.fiber.dispose(); } catch {} }

  async selectExpert(agent, expertId) {
    return this.queue(agent.id, async () => {
      const expert = this.resolveExpert(expertId); if (!expert) throw new Error(`未找到已安装的 WorkBuddy 专家：${expertId}`);
      const state = await this.loadState(agent.id); const before = structuredClone(state);
      const pkg = this.buildPackage(expert); state.expert = this.expertInfo(expert);
      try { await this.apply(agent, state, pkg); } catch (e) { Object.assign(state, before); throw e; }
      await this.saveState(state); this.warnings.delete(agent.id); return this.view(agent.id);
    });
  }
  async clear(sessionId) {
    return this.queue(sessionId, async () => { const state = await this.loadState(sessionId); await this.disposeLive(sessionId); state.expert = null; await this.saveState(state); this.warnings.delete(sessionId); return this.view(sessionId); });
  }
  async getStatus(sessionId) { const state = await this.loadState(sessionId); return this.view(sessionId); }
  view(sessionId) {
    const state = this.states.get(sessionId) ?? this.defaultState(sessionId); const live = this.live.get(sessionId);
    return { sessionId, revision: state.revision, applied: Boolean(live), expert: state.expert, skillCount: live?.pkg?.bundledSkills?.length || 0, bundledSkills: (live?.pkg?.bundledSkills || []).map((s) => ({ id: s.id, name: s.name, nativeName: s.nativeName })), warning: this.warnings.get(sessionId) || null, updatedAt: state.updatedAt };
  }
  async onAgentCreated(agent) {
    return this.queue(agent.id, async () => {
      const state = await this.loadState(agent.id); if (!state.expert || !state.expert.id) return;
      try { const expert = this.resolveExpert(state.expert.id); if (!expert) throw new Error(`专家 ${state.expert.id} 已不在本机安装中`); const pkg = this.buildPackage(expert); state.expert = this.expertInfo(expert); await this.apply(agent, state, pkg); this.warnings.delete(agent.id); }
      catch (e) { const message = `WorkBuddy 专家 "${state.expert?.name || state.expert?.id}" 恢复失败：${e?.message || String(e)}`; this.warnings.set(agent.id, message); this.ctx.logger?.warn?.('workbuddy-experts: %s', message); }
    });
  }
  onAgentDisposed(sessionId) { const live = this.live.get(sessionId); if (live) { this.live.delete(sessionId); void live.fiber.dispose().catch(() => undefined); } }
  async reconcile() { for (const agent of this.listAgents()) if (!this.live.has(agent.id)) await this.onAgentCreated(agent).catch(() => undefined); }
  async disposeAll() { const entries = [...this.live.values()]; this.live.clear(); for (const entry of entries) { try { await entry.fiber.dispose(); } catch {} } }
}