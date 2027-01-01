// WorkBuddy connector access: decrypts WorkBuddy's local header overrides in memory
// and speaks MCP (streamable HTTP or SSE). Tokens are never logged or persisted here.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { collapse, truncate } from './text.mjs';

const PROTOCOL_VERSION = '2024-11-05';
const CLIENT_INFO = { name: 'dsh-workbuddy-bridge', version: '0.1.0' };
export class ConnectorError extends Error {
  constructor(message, { code = 'E_CONNECTOR', status = null, cause } = {}) { super(message, { cause }); this.name = 'ConnectorError'; this.code = code; this.status = status; }
}
function safeReaddir(dir) { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } }
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }
function checkDigest(bytes, salt) { return crypto.createHash('sha256').update(bytes).update(salt).digest().subarray(0, 16).toString('base64'); }
function readMasterKey(file) {
  try {
    const raw = fs.readFileSync(file);
    if (raw.length === 32) return raw;
    const text = raw.toString('utf8').trim(); const b = Buffer.from(text, 'base64');
    return b.length === 32 && b.toString('base64') === text ? b : null;
  } catch { return null; }
}
function deriveAesKey(masterKey, userId, salt) {
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.concat([masterKey, Buffer.from(userId, 'utf8')]), salt, Buffer.from('workbuddy-oauth-credentials-v1', 'utf8'), 32));
}
function decryptHeaderField(key, userId, connectorId, field, env) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
  d.setAAD(Buffer.from(`${userId}|connector-states:headerOverrides:${connectorId}|${field}`, 'utf8'));
  d.setAuthTag(Buffer.from(env.tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(env.ct, 'base64')), d.final()]).toString('utf8');
}
class WorkBuddyCredentialStore {
  constructor(wbHome) { this.root = path.join(wbHome, 'connectors'); }
  headersFor(connectorId) {
    let best = null;
    for (const ent of safeReaddir(this.root)) {
      if (!ent.isDirectory()) continue;
      const dir = path.join(this.root, ent.name);
      const masterKey = readMasterKey(path.join(dir, '.master.key'));
      for (const fileName of ['connector-states.json', 'connector-states.v3.json']) {
        const file = path.join(dir, fileName); const st = readJson(file);
        if (!st || !st.headerOverrides || typeof st.headerOverrides !== 'object') continue;
        const entries = st.headerOverrides[connectorId]; if (!entries || typeof entries !== 'object') continue;
        const stMtime = (() => { try { return fs.statSync(file).mtimeMs; } catch { return 0; } })();
        const plain = {}; let plainOk = 0;
        for (const [field, env] of Object.entries(entries)) { if (typeof env === 'string' && env.length > 0) { plain[field] = env; plainOk += 1; } }
        if (!st.encryption) { if (plainOk && (!best || stMtime > best.mtime)) best = { mtime: stMtime, headers: plain }; continue; }
        if (!masterKey) continue;
        const salt = Buffer.from(String(st.encryption.salt || ''), 'base64'); if (salt.length !== 16) continue;
        const uids = [...new Set([ent.name, String(st.accountIdentityKey || '').split('||')[0]].filter(Boolean))];
        let userId = null;
        for (const candidate of uids) {
          if (checkDigest(Buffer.from(candidate, 'utf8'), salt) === st.encryption.userIdCheck && checkDigest(masterKey, salt) === st.encryption.keyCheck) { userId = candidate; break; }
        }
        if (!userId) continue;
        const aesKey = deriveAesKey(masterKey, userId, salt); const headers = { ...plain };
        for (const [field, env] of Object.entries(entries)) {
          if (typeof env === 'string' || !env || typeof env !== 'object') continue;
          try { headers[field] = decryptHeaderField(aesKey, userId, connectorId, field, env); } catch { /* wrong field/identity; try other state files */ }
        }
        if (Object.keys(headers).length > 0 && (!best || stMtime > best.mtime)) best = { mtime: stMtime, headers };
      }
    }
    return best?.headers || {};
  }
}

function parseJsonMessages(text) {
  const trimmed = String(text || '').trim(); if (!trimmed) return [];
  const tryParse = (s) => { try { const j = JSON.parse(s); return Array.isArray(j) ? j : [j]; } catch { return []; } };
  const direct = tryParse(trimmed); if (direct.length) return direct;
  const messages = [];
  for (const block of trimmed.split(/\r?\n\r?\n/)) {
    const dataLines = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim());
    if (!dataLines.length) continue;
    const joined = dataLines.join('\n'); const parsed = tryParse(joined);
    if (parsed.length) { messages.push(...parsed); continue; }
    for (const line of dataLines) messages.push(...tryParse(line));
  }
  return messages;
}
function resultFor(messages, id, method) {
  const msg = (messages || []).find((m) => m && m.id === id);
  if (!msg) throw new ConnectorError(`MCP ${method} 未返回匹配的响应（id=${id}）`, { code: 'E_MCP' });
  if (msg.error) throw new ConnectorError(`MCP ${method} 失败：${collapse(msg.error.message || JSON.stringify(msg.error))}`.slice(0, 800), { code: 'E_MCP' });
  return msg.result || {};
}
function httpError(connectorId, status, text) {
  if (status === 401 || status === 403) return new ConnectorError(`WorkBuddy 连接器「${connectorId}」授权失效或未授权（HTTP ${status}）。请打开 WorkBuddy 重新连接该连接器后再试。`, { code: 'E_AUTH', status });
  return new ConnectorError(`WorkBuddy 连接器「${connectorId}」返回 HTTP ${status}：${truncate(collapse(text), 240)}`, { code: 'E_HTTP', status });
}
function timeoutError(connectorId, timeoutMs) { return new ConnectorError(`WorkBuddy 连接器「${connectorId}」请求超时（${timeoutMs}ms）`, { code: 'E_TIMEOUT' }); }
function mergeHeaders(base, extra) {
  const out = { ...(base || {}) };
  for (const [k, v] of Object.entries(extra || {})) {
    for (const existing of Object.keys(out)) if (existing.toLowerCase() === k.toLowerCase()) delete out[existing];
    out[k] = v;
  }
  return out;
}

class HttpTransport {
  constructor(connector, headers, timeoutMs) { this.connector = connector; this.url = connector.url; this.headers = headers; this.timeoutMs = timeoutMs; this.sessionId = ''; this.nextId = 1; }
  async _post(payload) {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...this.headers };
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId;
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), this.timeoutMs);
    try {
      const res = await fetch(this.url, { method: 'POST', headers, body: JSON.stringify(payload), signal: ac.signal });
      const text = await res.text();
      if (!res.ok) throw httpError(this.connector.id, res.status, text);
      const sid = res.headers.get('mcp-session-id'); if (sid) this.sessionId = sid;
      return parseJsonMessages(text);
    } catch (e) { if (e?.name === 'AbortError') throw timeoutError(this.connector.id, this.timeoutMs); throw e; } finally { clearTimeout(timer); }
  }
  async initialize() {
    const id = this.nextId++; const messages = await this._post({ jsonrpc: '2.0', id, method: 'initialize', params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO } });
    const result = resultFor(messages, id, 'initialize');
    await this._post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return result;
  }
  async rpc(method, params) { const id = this.nextId++; const messages = await this._post({ jsonrpc: '2.0', id, method, params }); return resultFor(messages, id, method); }
  async listTools() {
    const tools = []; let cursor;
    for (let page = 0; page < 50; page += 1) { const r = await this.rpc('tools/list', cursor ? { cursor } : {}); if (Array.isArray(r.tools)) tools.push(...r.tools); cursor = r.nextCursor; if (!cursor) break; }
    return tools;
  }
  async callTool(name, args) { return this.rpc('tools/call', { name, arguments: args }); }
  close() {}
}

class SseTransport {
  constructor(connector, headers, timeoutMs) { this.connector = connector; this.url = connector.url; this.headers = headers; this.timeoutMs = timeoutMs; this.nextId = 1; this.pending = new Map(); this.endpoint = ''; this.endpointWaiter = null; this.reader = null; this.ac = null; }
  async initialize() {
    this.ac = new AbortController();
    const timer = setTimeout(() => this.ac.abort(), Math.max(this.timeoutMs, 15000));
    let res;
    try {
      res = await fetch(this.url, { method: 'GET', headers: { Accept: 'text/event-stream', 'Cache-Control': 'no-cache', ...this.headers }, signal: this.ac.signal });
    } catch (e) { clearTimeout(timer); if (e?.name === 'AbortError') throw timeoutError(this.connector.id, this.timeoutMs); throw e; }
    if (!res.ok) { clearTimeout(timer); throw httpError(this.connector.id, res.status, await res.text().catch(() => '')); }
    this.reader = res.body.getReader();
    this._readLoop();
    try { await this._waitEndpoint(this.timeoutMs); } finally { clearTimeout(timer); }
    const id = this.nextId++; const initPromise = this._waitResponse(id, 'initialize');
    await this._post({ jsonrpc: '2.0', id, method: 'initialize', params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO } });
    const init = await initPromise;
    await this._post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return init;
  }
  _waitEndpoint(timeoutMs) {
    if (this.endpoint) return Promise.resolve();
    return new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new ConnectorError(`连接器「${this.connector.id}」SSE 未返回 endpoint 事件`, { code: 'E_MCP' })), timeoutMs); this.endpointWaiter = { resolve: () => { clearTimeout(timer); resolve(); }, reject: (e) => { clearTimeout(timer); reject(e); } }; });
  }
  _deliver(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.id !== undefined && this.pending.has(msg.id)) { const p = this.pending.get(msg.id); this.pending.delete(msg.id); clearTimeout(p.timer); p.resolve(msg); }
  }
  _onBlock(block) {
    let event = 'message'; const data = [];
    for (const line of block.split(/\r?\n/)) { if (line.startsWith('event:')) event = line.slice(6).trim(); else if (line.startsWith('data:')) data.push(line.slice(5).trim()); }
    if (!data.length) return;
    if (event === 'endpoint') {
      this.endpoint = new URL(data.join(''), this.url).toString();
      if (this.endpointWaiter) { const w = this.endpointWaiter; this.endpointWaiter = null; w.resolve(); }
      return;
    }
    const joined = data.join('\n'); let parsed = parseJsonMessages(joined);
    if (!parsed.length) for (const line of data) parsed.push(...parseJsonMessages(line));
    for (const m of parsed) this._deliver(m);
  }
  async _readLoop() {
    const dec = new TextDecoder(); let buf = '';
    try {
      for (;;) { const { value, done } = await this.reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); let m; while ((m = /\r?\n\r?\n/.exec(buf))) { const block = buf.slice(0, m.index); buf = buf.slice(m.index + m[0].length); this._onBlock(block); } }
      const err = new ConnectorError(`连接器「${this.connector.id}」SSE 连接提前关闭`, { code: 'E_MCP' });
      if (this.endpointWaiter) { const w = this.endpointWaiter; this.endpointWaiter = null; w.reject(err); }
      for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); } this.pending.clear();
    } catch (e) { if (e?.name !== 'AbortError') for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(e); } this.pending.clear(); }
  }
  _waitResponse(id, method) {
    return new Promise((resolve, reject) => { const timer = setTimeout(() => { this.pending.delete(id); reject(timeoutError(this.connector.id, this.timeoutMs)); }, this.timeoutMs); this.pending.set(id, { timer, resolve: resolve, reject }); });
  }
  async _post(payload) {
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), this.timeoutMs);
    try {
      const res = await fetch(this.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...this.headers }, body: JSON.stringify(payload), signal: ac.signal });
      const text = await res.text(); if (!res.ok) throw httpError(this.connector.id, res.status, text);
      for (const m of parseJsonMessages(text)) this._deliver(m);
    } catch (e) { if (e?.name === 'AbortError') throw timeoutError(this.connector.id, this.timeoutMs); throw e; } finally { clearTimeout(timer); }
  }
  async rpc(method, params) {
    const id = this.nextId++; const p = this._waitResponse(id, method);
    try { await this._post({ jsonrpc: '2.0', id, method, params }); } catch (e) { const pending = this.pending.get(id); if (pending) { clearTimeout(pending.timer); this.pending.delete(id); } throw e; }
    const msg = await p; if (msg.error) throw new ConnectorError(`MCP ${method} 失败：${collapse(msg.error.message || JSON.stringify(msg.error))}`.slice(0, 800), { code: 'E_MCP' }); return msg.result || {};
  }
  async listTools() {
    const tools = []; let cursor;
    for (let page = 0; page < 50; page += 1) { const r = await this.rpc('tools/list', cursor ? { cursor } : {}); if (Array.isArray(r.tools)) tools.push(...r.tools); cursor = r.nextCursor; if (!cursor) break; }
    return tools;
  }
  async callTool(name, args) { return this.rpc('tools/call', { name, arguments: args }); }
  close() {
    try { this.ac?.abort(); } catch {}
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new ConnectorError(`连接器「${this.connector.id}」会话已关闭`, { code: 'E_MCP' })); } this.pending.clear();
    try { const p = this.reader?.cancel(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch {}
  }
}

function makeTransport(connector, headers, timeoutMs) { return connector.transport === 'sse' ? new SseTransport(connector, headers, timeoutMs) : new HttpTransport(connector, headers, timeoutMs); }
async function withTransport(connector, headers, timeoutMs, fn) { const t = makeTransport(connector, headers, timeoutMs); try { await t.initialize(); return await fn(t); } finally { t.close(); } }
function resultText(result) {
  if (!result || typeof result !== 'object') return '';
  const parts = [];
  for (const c of Array.isArray(result.content) ? result.content : []) {
    if (!c || typeof c !== 'object') continue;
    if (c.type === 'text') parts.push(String(c.text ?? ''));
    else if (c.type === 'resource' || c.type === 'resource_link') parts.push(`[resource] ${c.resource?.uri || c.uri || ''} ${c.name || ''}`.trim());
    else if (c.type === 'image') parts.push(`[image ${c.mimeType || ''}]`);
    else parts.push(JSON.stringify(c));
  }
  if (!parts.length && result.structuredContent !== undefined) parts.push(JSON.stringify(result.structuredContent, null, 2));
  if (!parts.length && result.tools !== undefined) parts.push(JSON.stringify(result.tools, null, 2));
  return parts.join('\n').trim();
}

export class ConnectorHub {
  constructor({ wbHome, dataDir, toolCacheTtlMs = 24 * 60 * 60 * 1000, timeoutMs = 60000, maxResultChars = 24000 } = {}) {
    this.wbHome = wbHome; this.dataDir = dataDir; this.toolCacheTtlMs = toolCacheTtlMs; this.timeoutMs = timeoutMs; this.maxResultChars = maxResultChars;
    this.credentials = new WorkBuddyCredentialStore(wbHome); this.toolMemory = new Map();
  }
  headersFor(connector) { return mergeHeaders(connector.headers, this.credentials.headersFor(connector.id)); }
  _cacheFile(id) { return path.join(this.dataDir, 'cache', `connector-tools-${id.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`); }
  async getTools(connector, { refresh = false, timeoutMs } = {}) {
    const now = Date.now(); const mem = this.toolMemory.get(connector.id);
    if (!refresh && mem && now - mem.time < this.toolCacheTtlMs) return { tools: mem.tools, source: 'memory', fetchedAt: mem.time };
    const cf = this._cacheFile(connector.id); const disk = readJson(cf);
    if (!refresh && disk && Array.isArray(disk.tools) && now - (disk.fetchedAt || 0) < this.toolCacheTtlMs) { this.toolMemory.set(connector.id, { time: disk.fetchedAt, tools: disk.tools }); return { tools: disk.tools, source: 'cache', fetchedAt: disk.fetchedAt }; }
    const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.min(Math.max(timeoutMs, 1000), 300000) : this.timeoutMs;
    try {
      const tools = await withTransport(connector, this.headersFor(connector), ms, (t) => t.listTools());
      this.toolMemory.set(connector.id, { time: now, tools });
      try { fs.mkdirSync(path.dirname(cf), { recursive: true }); const tmp = cf + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ connectorId: connector.id, fetchedAt: now, tools })); fs.renameSync(tmp, cf); } catch {}
      return { tools, source: 'live', fetchedAt: now };
    } catch (e) {
      if (disk && Array.isArray(disk.tools)) { this.toolMemory.set(connector.id, { time: disk.fetchedAt || 0, tools: disk.tools }); return { tools: disk.tools, source: 'stale-cache', fetchedAt: disk.fetchedAt || 0, warning: e.message || String(e) }; }
      throw e;
    }
  }
  async callTool(connector, toolName, args, { timeoutMs } = {}) {
    const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.min(Math.max(timeoutMs, 1000), 300000) : this.timeoutMs;
    const result = await withTransport(connector, this.headersFor(connector), ms, (t) => t.callTool(toolName, args));
    const text = resultText(result);
    if (result?.isError) throw new ConnectorError(`连接器「${connector.id}」工具 ${toolName} 返回错误：${truncate(text || '未知错误', 1800)}`, { code: 'E_TOOL' });
    return truncate(text || '（连接器工具执行成功，无文本返回）', this.maxResultChars);
  }
}

export function friendlyConnectorError(connectorId, error) {
  if (error instanceof ConnectorError) return error.message;
  const msg = collapse(error?.message || String(error));
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|socket/i.test(msg)) return `无法连接 WorkBuddy 连接器「${connectorId || '?'}」：${truncate(msg, 300)}`;
  return `WorkBuddy 连接器「${connectorId || '?'}」调用失败：${truncate(msg, 500)}`;
}