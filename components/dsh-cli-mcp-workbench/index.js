/**
 * CLI / MCP 工作台 —— Host 半。
 *
 * 接口：
 *   GET  /cli-connector/api/list          扫描 ~/.dsh/bin 与系统 PATH
 *   GET  /cli-connector/api/mcp/list      列出 DSH 配置里的 MCP 服务器
 *   GET  /cli-connector/api/skills/list   列出技能（可带 ?command=bid 过滤关联技能）
 *   POST /cli-connector/api/probe         { command } 只读检测
 *   POST /cli-connector/api/run           { command, args: string[] } 在工作台执行登记过的 CLI
 *   POST /cli-connector/api/reveal        { command } 在资源管理器中定位
 *
 * 安全边界：command 必须来自扫描结果；run 不经过 shell 拼接（.cmd 包装器逐项引用）。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { probeCli, revealCli, runCli, scanClis } from './lib/scan.js';

export const name = 'cli-connector';
export const inject = ['webServer'];

const PREFIX = '/cli-connector/api';
const MAX_BODY_BYTES = 64 * 1024;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(HERE, '..');

function writeJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('请求体过大');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (text === '') return {};
  const parsed = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('请求体必须是 JSON 对象');
  }
  return parsed;
}

function isLoopbackHostname(hostname) {
  const value = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return value === 'localhost'
    || value === '127.0.0.1'
    || value === '::1'
    || value.endsWith('.localhost');
}

/** 浏览器信任边界：只接受本机同源请求（与官方 MCP 连接器一致的最小围栏）。 */
function isTrustedRequest(request) {
  const host = request.headers.host;
  if (typeof host !== 'string' || host === '') return false;
  let hostUrl;
  try {
    hostUrl = new URL(`http://${host}`);
  } catch {
    return false;
  }
  if (!isLoopbackHostname(hostUrl.hostname)) return false;
  if (String(request.headers['sec-fetch-site'] ?? '').toLowerCase() === 'cross-site') return false;
  const origin = request.headers.origin;
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === hostUrl.host;
  } catch {
    return false;
  }
}

function profileDir() {
  return path.join(os.homedir(), '.dsh', 'profiles', 'desktop');
}

function unquote(value) {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if ((trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function splitBlocks(text) {
  const blocks = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*-\s+id:\s*(.+?)\s*$/);
    if (m) {
      if (cur !== null) blocks.push(cur);
      cur = { id: unquote(m[1]), lines: [] };
    } else if (cur !== null) {
      cur.lines.push(line);
    }
  }
  if (cur !== null) blocks.push(cur);
  return blocks;
}

/** 从 DSH 的 YAML 配置里解析 MCP 服务器（@deepseek-ai/dsh-mcp-client 条目 + 顶层 disabled 覆盖）。 */
function listMcpServers() {
  const dir = profileDir();
  const merged = new Map();
  const files = ['cordis.yml', 'cordis.patch.yml'];
  for (const fileName of files) {
    const file = path.join(dir, fileName);
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    for (const block of splitBlocks(text)) {
      const body = block.lines.join('\n');
      const isClient = /@deepseek-ai\/dsh-mcp-client/.test(body);
      const serverNameRaw = body.match(/^\s+serverName:\s*(.+?)\s*$/m);
      const disabledMatch = body.match(/^\s{2}disabled:\s*(true|false)\s*$/m);
      const existing = merged.get(block.id);
      if (isClient && serverNameRaw) {
        const get = (key) => {
          const mm = body.match(new RegExp('^\\s{' + '2,' + '}' + key + ':\\s*(.+?)\\s*$', 'm'));
          return mm ? unquote(mm[1]) : null;
        };
        merged.set(block.id, {
          id: block.id,
          name: unquote(serverNameRaw[1]),
          transport: get('transport') || 'stdio',
          command: get('command'),
          args: null,
          url: get('url'),
          disabled: disabledMatch ? disabledMatch[1] === 'true' : false,
          source: fileName,
        });
      } else if (existing && disabledMatch) {
        existing.disabled = disabledMatch[1] === 'true';
      }
    }
  }
  const servers = [...merged.values()].sort((a, b) => Number(a.disabled) - Number(b.disabled) || a.name.localeCompare(b.name));
  return { ok: true, servers };
}

function readSkillIndex() {
  const tsv = path.join(WORKSPACE, 'skill-index', 'index.tsv');
  let text;
  try { text = fs.readFileSync(tsv, 'utf8'); } catch { return []; }
  const skills = [];
  const seen = new Set();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const name = parts[0].trim();
    if (name === '' || seen.has(name)) continue;
    seen.add(name);
    skills.push({ name, description: parts[1].trim(), path: parts[2].trim() });
  }
  return skills;
}

function readCliDocs() {
  const manifest = path.join(WORKSPACE, 'cli-standard', 'manifest.json');
  const docs = new Map();
  try {
    const parsed = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    for (const cmd of Array.isArray(parsed.commands) ? parsed.commands : []) {
      if (cmd && typeof cmd.name === 'string') docs.set(cmd.name, cmd.docAlias || null);
    }
  } catch { /* manifest 缺失时只用技能名启发式 */ }
  return docs;
}

function skillsRelatedTo(command) {
  const skills = readSkillIndex();
  const docs = readCliDocs();
  const cmd = String(command || '').toLowerCase();
  const alias = (docs.get(command) || '').toLowerCase();
  const related = [];
  for (const skill of skills) {
    const n = skill.name.toLowerCase();
    const d = skill.description.toLowerCase();
    let score = 0;
    if (alias && n === alias) score = 100;
    else if (n === cmd || n === `cli-${cmd}` || n === `${cmd}-cli`) score = 90;
    else if (n.startsWith(`${cmd}-`) || n.startsWith(`${cmd}_`)) score = 70;
    else if (tokenHits(d, cmd)) score = 40;
    if (score > 0) related.push({ ...skill, score });
  }
  related.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return related.map(({ score, ...rest }) => rest);
}

const MCP_SKILL_HINTS = {
  'wb-capability': ['wb-capability', 'capability', '能力自检'],
  'bailian-automcp': ['bailian', 'automcp', '百炼', '阿里云'],
  'fetch': ['fetch', '抓取'],
  'gemini-web': ['gemini-web', 'gemini', '网页版 gemini'],
  'knowlp': ['knowlp'],
  'mcp-connector': ['mcp连接器', 'mcp 连接器', 'dsh-mcp-connector'],
};

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** ASCII token 按词边界匹配，避免 rag 命中 storage 之类的误关联；中文按子串匹配。 */
function tokenHits(text, token) {
  if (/^[a-z0-9_.-]+$/.test(token)) {
    return new RegExp('(^|[^a-z0-9])' + escapeRegExp(token) + '([^a-z0-9]|$)').test(text);
  }
  return text.includes(token);
}

/** MCP 服务器 → 技能索引里的关联技能（完整服务器名或已知关键词命中技能名/描述）。 */
function skillsRelatedToMcp(name) {
  const skills = readSkillIndex();
  const raw = String(name || '').trim().toLowerCase();
  if (raw === '') return [];
  const hints = MCP_SKILL_HINTS[raw] || [];
  const tokens = [...new Set([raw, ...hints.map((h) => h.toLowerCase())])];
  const related = [];
  for (const skill of skills) {
    const n = skill.name.toLowerCase();
    const d = skill.description.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (n === token) score = Math.max(score, 100);
      else if (tokenHits(n, token)) score = Math.max(score, 80);
      else if (tokenHits(d, token)) score = Math.max(score, 50);
    }
    if (score > 0) related.push({ ...skill, score });
  }
  related.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return related.slice(0, 12).map(({ score, ...rest }) => rest);
}

export function apply(ctx) {
  const register = () => {
    const dispose = ctx.webServer.register({
      kind: 'prefix',
      path: PREFIX,
      handler: async (req, res) => {
        if (!isTrustedRequest(req)) {
          writeJson(res, 403, { ok: false, message: 'forbidden' });
          return;
        }
        const url = new URL(req.url ?? '/', 'http://localhost');
        const pathname = url.pathname;
        const suffix = pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) : pathname;
        try {
          if (suffix === '/list' || suffix === '/list/') {
            if (req.method !== 'GET' && req.method !== 'HEAD') {
              writeJson(res, 405, { ok: false, message: 'method not allowed' });
              return;
            }
            const data = scanClis();
            if (req.method === 'HEAD') {
              res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
              res.end();
              return;
            }
            writeJson(res, 200, data);
            return;
          }

          if (suffix === '/mcp/list' || suffix === '/mcp/list/') {
            if (req.method !== 'GET' && req.method !== 'HEAD') {
              writeJson(res, 405, { ok: false, message: 'method not allowed' });
              return;
            }
            writeJson(res, 200, listMcpServers());
            return;
          }

          if (suffix === '/skills/list' || suffix === '/skills/list/') {
            if (req.method !== 'GET') {
              writeJson(res, 405, { ok: false, message: 'method not allowed' });
              return;
            }
            const command = (url.searchParams.get('command') || '').trim();
            const mcp = (url.searchParams.get('mcp') || '').trim();
            const all = readSkillIndex();
            const related = command !== '' ? skillsRelatedTo(command) : mcp !== '' ? skillsRelatedToMcp(mcp) : [];
            writeJson(res, 200, {
              ok: true,
              command,
              mcp,
              related,
              total: all.length,
              all,
            });
            return;
          }

          if (suffix === '/run' || suffix === '/run/') {
            if (req.method !== 'POST') {
              writeJson(res, 405, { ok: false, message: 'method not allowed' });
              return;
            }
            const body = await readBody(req);
            const command = typeof body.command === 'string' ? body.command.trim() : '';
            const args = Array.isArray(body.args) ? body.args.map(String) : [];
            if (command === '') {
              writeJson(res, 400, { ok: false, message: '缺少 command' });
              return;
            }
            if (args.length > 64) {
              writeJson(res, 400, { ok: false, message: '参数过多' });
              return;
            }
            try {
              const result = await runCli(command, args);
              writeJson(res, 200, { ok: true, result });
            } catch (error) {
              const message = String(error && error.message ? error.message : error);
              writeJson(res, message.startsWith('未知命令') ? 404 : 400, { ok: false, message });
            }
            return;
          }

          if (suffix === '/probe' || suffix === '/probe/') {
            if (req.method !== 'POST') {
              writeJson(res, 405, { ok: false, message: 'method not allowed' });
              return;
            }
            const body = await readBody(req);
            const command = typeof body.command === 'string' ? body.command.trim() : '';
            if (command === '') {
              writeJson(res, 400, { ok: false, message: '缺少 command' });
              return;
            }
            try {
              const result = await probeCli(command);
              writeJson(res, 200, { ok: true, result });
            } catch (error) {
              const message = String(error && error.message ? error.message : error);
              writeJson(res, message.startsWith('未知命令') ? 404 : 500, { ok: false, message });
            }
            return;
          }

          if (suffix === '/reveal' || suffix === '/reveal/') {
            if (req.method !== 'POST') {
              writeJson(res, 405, { ok: false, message: 'method not allowed' });
              return;
            }
            const body = await readBody(req);
            const command = typeof body.command === 'string' ? body.command.trim() : '';
            writeJson(res, 200, revealCli(command === '' ? null : command));
            return;
          }

          writeJson(res, 404, { ok: false, message: 'not found' });
        } catch (error) {
          writeJson(res, 500, {
            ok: false,
            message: String(error && error.message ? error.message : error),
          });
        }
      },
    });
    return typeof dispose === 'function' ? dispose : () => {};
  };

  ctx.effect(() => register(), 'cli-connector: api routes');
}
