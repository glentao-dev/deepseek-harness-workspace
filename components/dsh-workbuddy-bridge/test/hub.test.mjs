import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(here, '..', 'hub', 'server.mjs');

class HubClient {
  constructor() { this.cp = spawn(process.execPath, [serverPath], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); this.buf = ''; this.err = ''; this.pending = new Map(); this.seq = 0;
    this.cp.stderr.setEncoding('utf8'); this.cp.stderr.on('data', (d) => { this.err = (this.err + d).slice(-8000); });
    this.cp.stdout.setEncoding('utf8'); this.cp.stdout.on('data', (d) => { this.buf += d; let i; while ((i = this.buf.indexOf('\n')) >= 0) { const line = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1); if (!line) continue; let m; try { m = JSON.parse(line); } catch { continue; } const p = m.id !== undefined ? this.pending.get(m.id) : null; if (p) { this.pending.delete(m.id); clearTimeout(p.timer); p.resolve(m); } } });
  }
  rpc(method, params, timeoutMs = 90000) { const id = ++this.seq; return new Promise((resolve, reject) => { const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} timeout; stderr=${this.err.slice(-500)}`)); }, timeoutMs); this.pending.set(id, { resolve, timer }); this.cp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); }); }
  async init() { const r = await this.rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'hub-test', version: '1.0.0' } }); this.cp.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n'); return r; }
  async listTools() { const r = await this.rpc('tools/list', {}); return r.result.tools; }
  async call(name, args = {}) { const r = await this.rpc('tools/call', { name, arguments: args }); const res = r.result || {}; return { res, text: (res.content || []).map((c) => c.text || '').join('\n') }; }
  async close() { try { this.cp.stdin.end(); } catch {} await new Promise((r) => setTimeout(r, 300)); try { this.cp.kill(); } catch {} }
}

let hub; let tools;
before(async () => { hub = new HubClient(); await hub.init(); tools = await hub.listTools(); });
after(async () => { await hub?.close(); });

test('hub lists one extra diagnostic tool plus all 26 unique backend tools', () => {
  assert.equal(tools.length, 27);
  const names = tools.map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.includes('hub_status'));
  for (const required of ['capability_check', 'capability_status', 'wbcap_skill_search', 'fetch', 'knowlp_search', 'knowlp_status', 'knowlp_skill_search', 'gemini_status', 'gemini_send_message', 'gemini_generate_image', 'gemini_generate_video']) assert.ok(names.includes(required), `missing ${required}`);
  for (const t of tools) assert.ok(t.inputSchema && typeof t.inputSchema === 'object', `${t.name} has no inputSchema`);
});

test('hub_status reports all four backends ready with 8/1/8/9 tools', async () => {
  const { res, text } = await hub.call('hub_status');
  assert.equal(Boolean(res.isError), false);
  const status = JSON.parse(text);
  assert.equal(status.totalBackendTools, 26);
  const byName = Object.fromEntries(status.backends.map((b) => [b.name, b]));
  assert.equal(byName.wbcap.ok, true); assert.equal(byName.wbcap.toolCount, 8);
  assert.equal(byName.fetch.ok, true); assert.equal(byName.fetch.toolCount, 1);
  assert.equal(byName.knowlp.ok, true); assert.equal(byName.knowlp.toolCount, 8);
  assert.equal(byName.gemini.ok, true); assert.equal(byName.gemini.toolCount, 9);
});

test('wb-capability tools are forwarded and functional', async () => {
  const status = await hub.call('capability_status');
  assert.equal(Boolean(status.res.isError), false);
  assert.match(status.text, /workbuddyConnectors/);
  const check = await hub.call('capability_check', { task: '测试统一连接器', workspace: 'default-workspace' });
  assert.equal(Boolean(check.res.isError), false);
  assert.match(check.text, /verdict/);
});

test('fetch tool is forwarded and retrieves page content', async () => {
  const r = await hub.call('fetch', { url: 'https://example.com', max_length: 600 });
  assert.equal(Boolean(r.res.isError), false);
  assert.match(r.text, /Example Domain/);
});

test('knowlp graph index is built and searchable through the hub', async () => {
  const status = await hub.call('knowlp_status');
  assert.equal(Boolean(status.res.isError), false);
  assert.match(status.text, /"state": "fresh"/);
  const search = await hub.call('knowlp_search', { query: 'unified connector', limit: 3 });
  assert.equal(Boolean(search.res.isError), false);
  assert.match(search.text, /unified-connector/);
});

test('gemini tools are exposed and diagnostics respond without throwing', async () => {
  const r = await hub.call('gemini_status');
  assert.equal(Boolean(r.res.isError), false);
  assert.match(r.text, /cookie_count/);
});
