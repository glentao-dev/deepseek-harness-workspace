import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MCP_REGISTRY_FILE } from './paths.mjs';

/**
 * 懒加载 MCP 桥。
 *
 * 为什么不用 @deepseek-ai/dsh-mcp-client：
 *   它在插件激活时就连服务器、把每个工具注册成模型工具。一个 150 工具的服务器
 *   实测约 13 万 token 的 schema，小窗口模型首轮就 400。
 *   这里的做法相反：只在 mcp_tools / mcp_call 被调用时连一次，工具列表按需读，
 *   进程空闲回收 —— 不调用就零成本。
 */

const DEFAULT_TIMEOUT = 60_000;
const MAX_STDERR = 8_000;

function normalizeServer(raw, fallbackDir) {
  const name = String(raw?.name ?? '').trim();
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) {
    throw new Error(`MCP 服务器名必须是 [A-Za-z0-9_-]{1,32}：${JSON.stringify(name)}`);
  }
  const transport = raw.transport === 'http' || raw.transport === 'streamable-http' ? 'http' : 'stdio';
  const server = {
    name,
    title: raw.title ?? name,
    description: raw.description ?? '',
    transport,
    enabled: raw.enabled !== false,
    autoStart: raw.autoStart === true,
    timeoutMs: Number(raw.timeoutMs) || DEFAULT_TIMEOUT,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
  };
  if (transport === 'stdio') {
    if (!raw.command) throw new Error(`stdio 服务器 ${name} 缺少 command`);
    server.command = raw.command;
    server.args = Array.isArray(raw.args) ? raw.args.map(String) : [];
    server.cwd = raw.cwd ?? fallbackDir;
    server.env = raw.env ?? {};
  } else {
    if (!raw.url) throw new Error(`http 服务器 ${name} 缺少 url`);
    server.url = raw.url;
    server.headers = raw.headers ?? {};
  }
  return server;
}

export function loadRegistry({ fallbackDir } = {}) {
  let raw = null;
  try { raw = JSON.parse(readFileSync(MCP_REGISTRY_FILE, 'utf8')); } catch { /* 空表 */ }
  const list = Array.isArray(raw?.servers) ? raw.servers : Array.isArray(raw) ? raw : [];
  const servers = [];
  for (const item of list) {
    try { servers.push(normalizeServer(item, fallbackDir)); } catch { /* 跳过坏条目，绝不因配置崩启动 */ }
  }
  return servers;
}

export function saveRegistry(servers) {
  mkdirSync(dirname(MCP_REGISTRY_FILE), { recursive: true });
  writeFileSync(MCP_REGISTRY_FILE, JSON.stringify({ version: 1, servers }, null, 2), 'utf8');
  return MCP_REGISTRY_FILE;
}

class StdioConnection {
  constructor(server) {
    this.server = server;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';
    this.stderr = '';
    this.child = null;
    this.closed = true;
  }

  async connect() {
    if (!this.closed) return;
    const { command, args, cwd, env } = this.server;
    const useShell = process.platform === 'win32' && !/\.(exe|cmd|bat)$/i.test(command);
    this.child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      shell: useShell,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.closed = false;
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', (chunk) => this.#onData(chunk));
    this.child.stderr.on('data', (chunk) => {
      this.stderr = (this.stderr + chunk).slice(-MAX_STDERR);
    });
    const fail = (err) => {
      this.closed = true;
      for (const [, p] of this.pending) p.reject(err);
      this.pending.clear();
    };
    this.child.on('error', (err) => fail(new Error(`MCP 进程启动失败（${command}）：${err.message}`)));
    this.child.on('exit', (code) => fail(new Error(`MCP 进程已退出（code=${code}）：${this.stderr.trim() || '无 stderr'}`)));

    const init = await this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: { roots: {}, tools: {} },
      clientInfo: { name: 'dsh-capability-pack', version: '1.0.0' },
    });
    this.notify('notifications/initialized', {});
    return init;
  }

  #onData(chunk) {
    this.buffer += chunk;
    // 兼容两种帧：换行分隔 JSON，以及 Content-Length 头。
    for (;;) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (this.buffer.startsWith('Content-Length:')) {
        if (headerEnd < 0) return;
        const len = Number(/Content-Length:\s*(\d+)/i.exec(this.buffer.slice(0, headerEnd))?.[1]);
        if (!Number.isFinite(len)) { this.buffer = this.buffer.slice(headerEnd + 4); continue; }
        if (this.buffer.length < headerEnd + 4 + len) return;
        const body = this.buffer.slice(headerEnd + 4, headerEnd + 4 + len);
        this.buffer = this.buffer.slice(headerEnd + 4 + len);
        this.#handle(body);
        continue;
      }
      const nl = this.buffer.indexOf('\n');
      if (nl < 0) return;
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (line) this.#handle(line);
    }
  }

  #handle(text) {
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (msg.id !== undefined && this.pending.has(msg.id)) {
      const { resolve, reject, timer } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      clearTimeout(timer);
      if (msg.error) reject(new Error(`MCP 错误 ${msg.error.code ?? ''}: ${msg.error.message ?? '未知'}`));
      else resolve(msg.result);
    }
  }

  request(method, params, timeoutMs = this.server.timeoutMs) {
    return new Promise((resolve, reject) => {
      if (this.closed || !this.child) { reject(new Error('MCP 连接未建立')); return; }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP 请求超时（${method}，${timeoutMs}ms）`));
      }, timeoutMs);
      timer.unref?.();
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e);
      }
    });
  }

  notify(method, params) {
    try { this.child?.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n'); } catch { /* ignore */ }
  }

  async listTools() {
    const out = [];
    let cursor;
    for (let page = 0; page < 20; page += 1) {
      const res = await this.request('tools/list', cursor ? { cursor } : {});
      out.push(...(res?.tools ?? []));
      cursor = res?.nextCursor;
      if (!cursor) break;
    }
    return out;
  }

  callTool(name, args) {
    return this.request('tools/call', { name, arguments: args ?? {} });
  }

  async listResources() {
    try { return (await this.request('resources/list', {}))?.resources ?? []; } catch { return []; }
  }

  close() {
    this.closed = true;
    for (const [, p] of this.pending) { clearTimeout(p.timer); p.reject(new Error('MCP 连接已关闭')); }
    this.pending.clear();
    try { this.child?.kill(); } catch { /* ignore */ }
    this.child = null;
  }
}

class HttpConnection {
  constructor(server) {
    this.server = server;
    this.nextId = 1;
    this.sessionId = null;
  }

  async #post(payload) {
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...this.server.headers,
    };
    if (this.sessionId) headers['mcp-session-id'] = this.sessionId;
    const res = await fetch(this.server.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.server.timeoutMs),
    });
    const sid = res.headers.get('mcp-session-id');
    if (sid) this.sessionId = sid;
    if (!res.ok) throw new Error(`MCP HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const ctype = res.headers.get('content-type') ?? '';
    if (ctype.includes('text/event-stream')) {
      const text = await res.text();
      const datas = text.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim());
      for (const d of datas.reverse()) {
        try { const m = JSON.parse(d); if (m.id === payload.id) return m; } catch { /* next */ }
      }
      throw new Error('MCP SSE 响应里没有匹配的 JSON-RPC 结果');
    }
    return res.json();
  }

  async connect() {
    const res = await this.#post({
      jsonrpc: '2.0', id: this.nextId++, method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, clientInfo: { name: 'dsh-capability-pack', version: '1.0.0' } },
    });
    if (res.error) throw new Error(`MCP 初始化失败：${res.error.message}`);
    await fetch(this.server.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...this.server.headers, ...(this.sessionId ? { 'mcp-session-id': this.sessionId } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }),
    }).catch(() => {});
    return res.result;
  }

  async listTools() {
    const res = await this.#post({ jsonrpc: '2.0', id: this.nextId++, method: 'tools/list', params: {} });
    if (res.error) throw new Error(`tools/list 失败：${res.error.message}`);
    return res.result?.tools ?? [];
  }

  async callTool(name, args) {
    const res = await this.#post({
      jsonrpc: '2.0', id: this.nextId++, method: 'tools/call',
      params: { name, arguments: args ?? {} },
    });
    if (res.error) throw new Error(`tools/call 失败：${res.error.message}`);
    return res.result;
  }

  async listResources() { return []; }
  close() { /* 无长连接 */ }
}

export class LazyMcpPool {
  constructor({ idleTimeoutMs = 600_000, fallbackDir } = {}) {
    this.idleTimeoutMs = idleTimeoutMs;
    this.fallbackDir = fallbackDir;
    this.conns = new Map();
  }

  servers() { return loadRegistry({ fallbackDir: this.fallbackDir }); }

  find(name) {
    return this.servers().find((s) => s.name === name);
  }

  #conn(server) {
    const existing = this.conns.get(server.name);
    if (existing) {
      clearTimeout(existing.idleTimer);
      existing.idleTimer = this.#idle(server.name);
      return existing;
    }
    const conn = server.transport === 'http' ? new HttpConnection(server) : new StdioConnection(server);
    const rec = { conn, server, tools: null, idleTimer: this.#idle(server.name), connectedAt: null, calls: 0 };
    this.conns.set(server.name, rec);
    return rec;
  }

  #idle(name) {
    const timer = setTimeout(() => this.stop(name), this.idleTimeoutMs);
    timer.unref?.();
    return timer;
  }

  async #ensure(server) {
    const rec = this.#conn(server);
    if (!rec.connectedAt) {
      await rec.conn.connect();
      rec.connectedAt = new Date().toISOString();
    }
    return rec;
  }

  async tools(name) {
    const server = this.find(name);
    if (!server) throw new Error(`没有名为 ${name} 的 MCP 服务器；先 mcp_servers 查看或写入 ${MCP_REGISTRY_FILE}`);
    if (server.enabled === false) throw new Error(`MCP 服务器 ${name} 处于停用状态`);
    const rec = await this.#ensure(server);
    if (!rec.tools) rec.tools = await rec.conn.listTools();
    return rec.tools;
  }

  async call(name, tool, args) {
    const server = this.find(name);
    if (!server) throw new Error(`没有名为 ${name} 的 MCP 服务器`);
    if (server.enabled === false) throw new Error(`MCP 服务器 ${name} 处于停用状态`);
    const rec = await this.#ensure(server);
    rec.calls += 1;
    return rec.conn.callTool(tool, args);
  }

  status() {
    return [...this.conns.entries()].map(([name, rec]) => ({
      name,
      transport: rec.server.transport,
      connectedAt: rec.connectedAt,
      calls: rec.calls,
      tools: rec.tools?.length ?? 0,
    }));
  }

  stop(name) {
    const rec = this.conns.get(name);
    if (!rec) return false;
    clearTimeout(rec.idleTimer);
    try { rec.conn.close(); } catch { /* ignore */ }
    this.conns.delete(name);
    return true;
  }

  stopAll() {
    for (const name of [...this.conns.keys()]) this.stop(name);
  }
}

/** 把 MCP tools/call 结果压成模型可读文本。 */
export function flattenResult(result) {
  const blocks = Array.isArray(result?.content) ? result.content : [];
  const parts = [];
  for (const b of blocks) {
    if (b?.type === 'text' && typeof b.text === 'string') parts.push(b.text);
    else if (b?.type === 'image') parts.push(`[image ${b.mimeType ?? 'unknown'} ${b.data ? `${b.data.length} b64 chars` : ''}]`);
    else if (b?.type === 'resource') parts.push(`[resource ${b.resource?.uri ?? ''}]`);
    else if (b) parts.push(JSON.stringify(b));
  }
  if (parts.length === 0 && result?.structuredContent) parts.push(JSON.stringify(result.structuredContent));
  return parts.join('\n').slice(0, 40_000);
}

export function defaultRegistryPath() { return MCP_REGISTRY_FILE; }
export function registryExists() { return existsSync(MCP_REGISTRY_FILE); }
export function ensureRegistryDir() { mkdirSync(dirname(MCP_REGISTRY_FILE), { recursive: true }); }
