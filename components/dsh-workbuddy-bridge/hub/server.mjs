#!/usr/bin/env node
// WorkBuddy unified MCP hub: one local MCP connection that fronts the four
// former DSH MCP backends (wb-capability, fetch, knowlp, gemini-web).
// All inference and tool execution stay local; this server never calls an LLM itself.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

export const HUB_VERSION = '0.2.0';
const PROTOCOL_VERSION = '2024-11-05';
const CLIENT_INFO = { name: 'dsh-workbuddy-hub', version: HUB_VERSION };

function existingEnv(overrides = {}) {
  return { ...process.env, ...overrides };
}

export function buildBackendConfigs() {
  const home = os.homedir();
  const dshHome = process.env.DSH_HOME || path.join(home, '.dsh');
  const wsRoot = process.env.WORKBUDDY_HUB_WORKSPACE || path.join(home, 'Documents', 'deepseek-harness');
  const nodeExe = process.env.WORKBUDDY_HUB_NODE || process.execPath;
  const pythonFetch = path.join(dshHome, 'mcp-servers', 'fetch', 'Scripts', 'python.exe');
  const knowlpBase = path.join(dshHome, 'mcp-servers', 'knowlp');
  const geminiDir = path.join(wsRoot, 'default-workspace', 'Gemini-Eyes');
  const wbCapDir = path.join(wsRoot, '建筑工程工作区', 'wb-capability');
  return [
    { name: 'wbcap', label: 'wb-capability', command: nodeExe, args: [path.join(wbCapDir, 'server.mjs')], cwd: wbCapDir, timeoutMs: 60000, initTimeoutMs: 30000 },
    { name: 'fetch', label: 'fetch', command: pythonFetch, args: ['-m', 'mcp_server_fetch'], timeoutMs: 60000, initTimeoutMs: 30000 },
    {
      name: 'knowlp', label: 'knowlp', command: nodeExe,
      args: [path.join(knowlpBase, 'node_modules', '@eqman00003', 'knowlp-rag', 'bin', 'knowlp-mcp.mjs')],
      env: { KNOWLP_PYTHON: '', KNOWLP_VAULT: path.join(knowlpBase, 'vault'), KNOWLP_GRAPH_DIR: path.join(knowlpBase, 'graph'), KNOWLP_VENV: path.join(home, '.knowlp-dsh', 'venv') },
      timeoutMs: 60000, initTimeoutMs: 45000,
    },
    {
      name: 'gemini', label: 'gemini-web', command: path.join(geminiDir, '.venv', 'Scripts', 'python.exe'), args: ['-m', 'gemini_mcp'], cwd: geminiDir,
      env: { GEMINI_COOKIE_FILE: process.env.GEMINI_COOKIE_FILE || '' }, timeoutMs: 600000, initTimeoutMs: 30000,
    },
  ];
}

function killTree(child) {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 5000 });
    else child.kill('SIGTERM');
  } catch {}
}

export class StdioBackend {
  constructor(cfg) {
    this.cfg = cfg; this.child = null; this.ready = false; this.initPromise = null; this.tools = []; this.lastError = ''; this.stderr = ''; this.buf = ''; this.nextId = 1; this.pending = new Map();
  }
  ensure() {
    if (this.ready && this.child && !this.child.killed) return Promise.resolve();
    if (!this.child) this._spawn();
    if (!this.initPromise) {
      this.initPromise = this._initialize().catch((e) => { this.lastError = e.message || String(e); this.initPromise = null; this._dropChild(); throw e; });
    }
    return this.initPromise;
  }
  _spawn() {
    for (const dir of [this.cfg.env?.KNOWLP_VAULT, this.cfg.env?.KNOWLP_GRAPH_DIR, this.cfg.cwd || path.dirname(this.cfg.args[0] || '.')]) {
      if (dir) { try { fs.mkdirSync(dir, { recursive: true }); } catch {} }
    }
    this.buf = ''; this.stderr = ''; this.lastError = '';
    const child = spawn(this.cfg.command, this.cfg.args, { cwd: this.cfg.cwd, env: existingEnv(this.cfg.env), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.child = child;
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => this._onStdout(chunk));
    child.stderr.on('data', (chunk) => { this.stderr = (this.stderr + chunk).slice(-8000); });
    child.on('exit', (code, signal) => { this._rejectPending(new Error(`backend ${this.cfg.label} exited (${code ?? signal})${this.stderr ? ': ' + this.stderr.trim().split(/\r?\n/).slice(-1)[0].slice(0, 300) : ''}`)); this.child = null; this.ready = false; this.initPromise = null; });
    child.on('error', (e) => { this._rejectPending(e); this.child = null; this.ready = false; this.initPromise = null; });
  }
  _dropChild() { if (this.child) { killTree(this.child); this.child = null; } this.ready = false; this._rejectPending(new Error(`backend ${this.cfg.label} stopped`)); }
  _rejectPending(err) { for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); } this.pending.clear(); }
  _onStdout(chunk) {
    this.buf += chunk; let idx;
    while ((idx = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, idx).trim(); this.buf = this.buf.slice(idx + 1); if (!line) continue;
      let msg; try { msg = JSON.parse(line); } catch { continue; }
      if (msg.id !== undefined && msg.method) { this._write({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'not supported by hub' } }); continue; }
      if (msg.id !== undefined && this.pending.has(msg.id)) { const p = this.pending.get(msg.id); this.pending.delete(msg.id); clearTimeout(p.timer); if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error))); else p.resolve(msg.result || {}); }
    }
  }
  _write(msg) { if (!this.child || !this.child.stdin.writable) throw new Error(`backend ${this.cfg.label} stdin unavailable`); this.child.stdin.write(JSON.stringify(msg) + '\n'); }
  _rpc(method, params, timeoutMs = this.cfg.timeoutMs) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${this.cfg.label} ${method} timeout after ${timeoutMs}ms`)); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try { this._write({ jsonrpc: '2.0', id, method, params }); } catch (e) { this.pending.delete(id); clearTimeout(timer); reject(e); }
    });
  }
  _notify(method, params) { this._write({ jsonrpc: '2.0', method, params }); }
  async _initialize() {
    await this._rpc('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO }, this.cfg.initTimeoutMs || 30000);
    this._notify('notifications/initialized');
    const tools = []; let cursor;
    for (let page = 0; page < 50; page += 1) { const r = await this._rpc('tools/list', cursor ? { cursor } : {}, this.cfg.initTimeoutMs || 30000); if (Array.isArray(r.tools)) tools.push(...r.tools); cursor = r.nextCursor; if (!cursor) break; }
    this.tools = tools; this.ready = true; this.lastError = '';
  }
  async listTools() { await this.ensure(); return this.tools; }
  async callTool(name, args) { await this.ensure(); return this._rpc('tools/call', { name, arguments: args || {} }, this.cfg.timeoutMs); }
  dispose() { this.initPromise = null; this.tools = []; this._dropChild(); }
}

export class WorkBuddyHub {
  constructor(configs = buildBackendConfigs()) { this.backends = configs.map((c) => new StdioBackend(c)); this.backendByName = new Map(this.backends.map((b) => [b.cfg.name, b])); this.toolMap = new Map(); this.listBuilt = false; }
  async ensureAll() { await Promise.allSettled(this.backends.map((b) => b.ensure())); }
  _publicName(backendName, original) {
    if (original === 'skill_search' && backendName === 'wbcap') return 'wbcap_skill_search';
    if (original === 'skill_search' && backendName === 'knowlp') return 'knowlp_skill_search';
    return original;
  }
  async refreshTools() {
    await this.ensureAll();
    this.toolMap.clear(); const used = new Set(); const out = [];
    for (const b of this.backends) {
      if (!b.ready) continue;
      for (const tool of b.tools) {
        if (!tool || !tool.name) continue;
        let name = this._publicName(b.cfg.name, tool.name);
        if (used.has(name)) name = `${b.cfg.name}_${tool.name}`;
        let n = 2; while (used.has(name)) name = `${b.cfg.name}_${tool.name}_${n++}`;
        used.add(name); this.toolMap.set(name, { backend: b, original: tool.name, tool });
        const def = { ...tool, name };
        if (tool.annotations && typeof tool.annotations === 'object') def.annotations = tool.annotations;
        out.push(def);
      }
    }
    const statusTool = {
      name: 'hub_status', title: 'Unified connector status',
      description: '查看统一连接器（WorkBuddy Hub）的后端状态：wb-capability、fetch、knowlp、gemini-web 是否就绪、工具数量与最近错误。诊断连接问题时先调用。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    };
    out.unshift(statusTool);
    this.listBuilt = true; return out;
  }
  statusPayload() {
    const backends = this.backends.map((b) => ({ name: b.cfg.name, label: b.cfg.label, ok: Boolean(b.ready && b.child), toolCount: b.ready ? b.tools.length : 0, error: b.lastError || (b.ready ? '' : (b.stderr ? b.stderr.trim().split(/\r?\n/).slice(-1)[0].slice(0, 400) : 'not started')) }));
    return { hub: 'workbuddy-hub', version: HUB_VERSION, connection: 'single unified MCP connection', backends, totalBackendTools: backends.reduce((n, b) => n + b.toolCount, 0), exposedTools: [...this.toolMap.keys()], note: 'hub_status is an extra diagnostic tool; all other tools are forwarded unchanged from the four backends.' };
  }
  async listTools() { return this.refreshTools(); }
  async callTool(publicName, args) {
    if (publicName === 'hub_status') { await this.ensureAll(); return { content: [{ type: 'text', text: JSON.stringify(this.statusPayload(), null, 2) }], structuredContent: this.statusPayload() }; }
    if (!this.listBuilt) await this.refreshTools();
    let entry = this.toolMap.get(publicName);
    if (!entry) { await this.refreshTools(); entry = this.toolMap.get(publicName); }
    if (!entry) return { isError: true, content: [{ type: 'text', text: `未知的统一连接器工具：${publicName}。可用工具：${[...this.toolMap.keys()].join(', ')}` }] };
    try { return await entry.backend.callTool(entry.original, args || {}); }
    catch (e) { return { isError: true, content: [{ type: 'text', text: `${entry.backend.cfg.label}/${entry.original} 调用失败：${e?.message || String(e)}` }] }; }
  }
  dispose() { for (const b of this.backends) b.dispose(); }
}

export async function runStdioServer(hub = new WorkBuddyHub(), stdin = process.stdin, stdout = process.stdout) {
  let buffer = '';
  const send = (msg) => stdout.write(JSON.stringify(msg) + '\n');
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });
  let shuttingDown = false;
  function shutdown() { if (shuttingDown) return; shuttingDown = true; try { hub.dispose(); } catch {} }
  const handle = async (msg) => {
    if (!msg || typeof msg !== 'object') return;
    const { id, method, params } = msg; const isNotification = id === undefined || id === null;
    try {
      if (method === 'initialize') { reply(id, { protocolVersion: params?.protocolVersion || PROTOCOL_VERSION, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'workbuddy-hub', version: HUB_VERSION }, instructions: '统一连接器：一个 MCP 连接汇集 wb-capability、fetch、knowlp、gemini-web 的全部工具；模型推理由 DSH 当前模型完成。' }); return; }
      if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;
      if (method === 'ping') { reply(id, {}); return; }
      if (method === 'tools/list') { const tools = await hub.listTools(); reply(id, { tools }); return; }
      if (method === 'tools/call') { const result = await hub.callTool(params?.name, params?.arguments || {}); reply(id, result); return; }
      if (method === 'resources/list') { reply(id, { resources: [] }); return; }
      if (method === 'prompts/list') { reply(id, { prompts: [] }); return; }
      if (!isNotification) fail(id, -32601, `unsupported method: ${method}`);
    } catch (e) { if (!isNotification) fail(id, -32603, e?.message || String(e)); else process.stderr.write(`[workbuddy-hub] notification error: ${e?.message || e}\n`); }
  };
  stdin.setEncoding('utf8');
  stdin.on('data', (chunk) => { buffer += chunk; let idx; while ((idx = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, idx).trim(); buffer = buffer.slice(idx + 1); if (!line) continue; let msg; try { msg = JSON.parse(line); } catch { continue; } if (Array.isArray(msg)) msg.forEach((m) => void handle(m)); else void handle(msg); } });
  stdin.on('end', () => { shutdown(); });
  const stop = () => { shutdown(); setTimeout(() => process.exit(0), 50); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
  return { shutdown };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  if (process.env.WORKBUDDY_HUB_SELFTEST === '1') {
    const hub = new WorkBuddyHub(); try { const tools = await hub.listTools(); process.stdout.write(JSON.stringify({ ok: true, status: hub.statusPayload(), tools: tools.map((t) => t.name) }, null, 2) + '\n'); } finally { hub.dispose(); }
  } else {
    const hub = new WorkBuddyHub(); process.stderr.write(`[workbuddy-hub] ready ${HUB_VERSION} · 4 backends\n`); runStdioServer(hub);
  }
}