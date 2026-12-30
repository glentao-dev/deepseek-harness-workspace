/**
 * DSH 能力中心（Host 半）
 *
 * 目标：把“技能 / MCP 连接器”从“启动即预载”改成“提问时检索、需要时加载”。
 *
 * 三条硬约束（改代码时不要破坏）：
 *   1) 启动不能崩：apply 里任何一步失败都只记日志、不抛；MCP 进程一律懒启动。
 *   2) 不预载正文：索引只存 name/description/path；SKILL.md 正文在 capability_load
 *      或模型用 skill 工具真正加载时才读。
 *   3) 只暴露两个工具：能力检索/加载/卸载/体检合成 capability，连接器合成 mcp。
 *      工具 schema 常驻上下文，所以“工具数量”本身就是开销。
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BOOT_FILE, DSH_HOME, SAFE_MODE_FLAG, STATE_DIR, USER_SKILLS } from './lib/paths.mjs';
import { buildIndex, readIndex, searchIndex } from './lib/indexer.mjs';
import { catalogFootprint, dematerialize, materialize } from './lib/skills.mjs';
import { LazyMcpPool, flattenResult, loadRegistry, saveRegistry } from './lib/mcp.mjs';

export const name = 'dsh-capability-pack';
export const inject = ['tools'];

const PKG_DIR = dirname(fileURLToPath(import.meta.url));
const PKG_VERSION = '1.2.0';
const WB_CATALOG_FILE = join(PKG_DIR, 'data', 'workbuddy-catalog.json');

// 证据文件：只要模块被加载过就会写。verify-live 用它判断“插件到底有没有被导入”。
try {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(join(STATE_DIR, 'loaded.json'), JSON.stringify({
    at: new Date().toISOString(), pid: process.pid, node: process.version, version: PKG_VERSION,
  }, null, 2), 'utf8');
} catch { /* 写不了也不影响 */ }

let defineTool = (x) => x;
try {
  const mod = await import('@deepseek-ai/dsh-tools');
  if (typeof mod.defineTool === 'function') defineTool = mod.defineTool;
} catch { /* 没有也能跑：注册的就是普通对象 */ }

// Cordis 的 Config 必须是 schemastery 的 schema；普通 JSON 对象会在激活阶段被拒，
// 表现就是“行组合进去了但没有 apply、日志里也看不出所以然”。这里用和 screenshot
// 插件同款写法，并且在 schemastery 缺失时干脆不导出 Config（走默认值）。
let z = null;
try {
  const mod = await import('@deepseek-ai/schemastery');
  z = mod.default ?? mod;
} catch { /* 没有就用默认配置 */ }

export const Config = z?.object?.({
  mcpIdleTimeoutMs: z.number().default(600000).description('MCP 进程空闲多久后自动回收（毫秒）'),
  maxIndexEntries: z.number().default(4000).description('索引最多保留多少条技能'),
  enableWebRoutes: z.boolean().default(true).description('是否为能力中心界面提供 /capability-pack/* 路由'),
  workspaceRoot: z.string().default('').description('资料库默认根目录；留空则用进程工作目录'),
});

/* ------------------------------------------------------------------ */
/* 启动守卫：记录“这次有没有起来”，连续崩两次就落安全模式标记            */
/* ------------------------------------------------------------------ */

function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, value) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
    return true;
  } catch { return false; }
}

function bootMark(logger) {
  const boot = readJson(BOOT_FILE, { attempts: 0, crashCount: 0, lastCleanAt: null, lastStartedAt: null });
  const prevStarted = boot.lastStartedAt ? Date.parse(boot.lastStartedAt) : 0;
  const prevClean = boot.lastCleanAt ? Date.parse(boot.lastCleanAt) : 0;
  const crashedLastTime = prevStarted > 0 && prevStarted > prevClean && Date.now() - prevStarted < 24 * 3600_000;
  boot.attempts = (boot.attempts ?? 0) + 1;
  boot.crashCount = crashedLastTime ? (boot.crashCount ?? 0) + 1 : 0;
  boot.lastStartedAt = new Date().toISOString();
  boot.safeMode = existsSync(SAFE_MODE_FLAG);
  writeJson(BOOT_FILE, boot);

  if (boot.crashCount >= 2 && !boot.safeMode) {
    writeJson(SAFE_MODE_FLAG, { at: new Date().toISOString(), reason: `连续 ${boot.crashCount} 次启动未完成` });
    boot.safeMode = true;
    logger?.warn?.(`[capability-pack] 连续 ${boot.crashCount} 次启动未完成，已写安全模式标记：${SAFE_MODE_FLAG}。下次用 bin/dsh-safe.cmd 启动即可整体跳过本插件。`);
  }
  return boot;
}

function markClean() {
  const boot = readJson(BOOT_FILE, null);
  if (!boot) return;
  boot.lastCleanAt = new Date().toISOString();
  boot.crashCount = 0;
  writeJson(BOOT_FILE, boot);
}

/* ------------------------------------------------------------------ */
/* 索引缓存：优先吃磁盘索引（毫秒级响应），重建只在启动后台或 force 时    */
/* ------------------------------------------------------------------ */

function createIndexCache(cfg, logger) {
  let cached = null;
  return {
    get({ force = false } = {}) {
      if (!force) {
        if (cached) return cached;
        const existing = readIndex();
        if (existing && Array.isArray(existing.skills)) { cached = existing; return cached; }
      }
      try {
        cached = buildIndex({ write: true });
        if (Array.isArray(cached.skills) && cached.skills.length > cfg.maxIndexEntries) {
          cached.skills = cached.skills.slice(0, cfg.maxIndexEntries);
          cached.counts.skills = cached.skills.length;
        }
        return cached;
      } catch (error) {
        logger?.warn?.(`[capability-pack] 建索引失败：${error.message}`);
        return cached ?? readIndex() ?? { version: 1, counts: {}, skills: [], mcp: [], presets: [] };
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* 主插件                                                              */
/* ------------------------------------------------------------------ */

function applyInner(ctx, config = {}) {
  const logger = ctx.logger ?? console;
  const cfg = {
    mcpIdleTimeoutMs: Number(config.mcpIdleTimeoutMs) || 600000,
    maxIndexEntries: Number(config.maxIndexEntries) || 4000,
    enableWebRoutes: config.enableWebRoutes !== false,
    workspaceRoot: String(config.workspaceRoot || ''),
  };

  const boot = bootMark(logger);
  const cache = createIndexCache(cfg, logger);
  const pool = new LazyMcpPool({ idleTimeoutMs: cfg.mcpIdleTimeoutMs, fallbackDir: PKG_DIR });

  // 起来 30 秒还活着 = 这一次启动成功
  const cleanTimer = setTimeout(markClean, 30_000);
  cleanTimer.unref?.();
  ctx.effect?.(() => () => {
    clearTimeout(cleanTimer);
    markClean();
    try { pool.stopAll(); } catch { /* ignore */ }
  });

  /* ---------------------------- 工具 ---------------------------- */

  // DSH 的 schema 编译器要求每个 object 显式声明 additionalProperties（true/false），
  // 并且只允许 type/properties/additionalProperties/description 等少数字段。
  const textOutput = {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: { text: { type: 'string', required: true } },
    },
    render: (_args, value) => [{ type: 'text', text: value.text ?? '' }],
  };

  const capabilityTool = defineTool({
    name: 'capability',
    description:
      '本机能力索引：默认不加载任何技能，先 search 筛候选，再 load 只装真正需要的那个。action=search 搜技能/连接器/预设；load 装技能（之后用 skill 工具）；unload 卸掉本插件装的技能；report 看预载开销；health 看启动守卫与安全模式。用户问“有没有能做 X 的技能/插件/连接器”、任务开始前不确定用哪个技能、或怀疑启动崩过时用它。',
    parameters: {
      action: { type: 'string', required: true, enum: ['search', 'load', 'unload', 'report', 'health'], description: '要执行的动作' },
      query: { type: 'string', description: 'search 用：关键词，如「pptx 生成」「截图 OCR」' },
      name: { type: 'string', description: 'load/unload 用：技能名（search 返回的 name）' },
      kind: { type: 'string', enum: ['all', 'skill', 'mcp', 'preset'], description: 'search 用：限定类别，默认 all' },
      limit: { type: 'integer', description: 'search 用：返回条数，默认 8，最大 20' },
      force: { type: 'boolean', description: 'load 用：目标已存在且非本插件所装时是否覆盖' },
    },
    output: textOutput,
    isConcurrencySafe: (args) => args?.action === 'search' || args?.action === 'report' || args?.action === 'health',
    async execute(args) {
      const action = args.action;
      if (action === 'search') {
        const index = cache.get();
        const limit = Math.min(Math.max(Number(args.limit) || 8, 1), 20);
        const hits = searchIndex(index, args.query ?? '', { kind: args.kind ?? 'all', limit });
        if (hits.length === 0) {
          return { text: `没有命中“${args.query ?? ''}”。换个关键词，或 action=report 看索引规模。` };
        }
        const lines = hits.map((h) => {
          const next = h.kind === 'skill'
            ? (h.installed ? `已加载 → 直接用 skill 工具（name: ${h.name}）` : `→ capability action=load name=${h.name}`)
            : h.kind === 'mcp'
              ? `→ mcp action=tools server=${h.name}`
              : `→ 设置 → 智能体预设 切换到 ${h.name}`;
          return `- [${h.kind}] ${h.name}${h.installed ? '（已加载）' : ''}：${(h.description || '无描述').slice(0, 160)}\n  ${next}`;
        });
        return { text: `命中 ${hits.length} 条（索引共 ${index.counts?.skills ?? 0} 个技能，已加载 ${index.counts?.installed ?? 0}）：\n${lines.join('\n')}` };
      }

      if (action === 'load') {
        if (!args.name) throw new Error('action=load 需要 name');
        const index = cache.get();
        const key = String(args.name).toLowerCase();
        const candidates = (index.skills ?? []).filter((s) => s.name.toLowerCase() === key);
        if (candidates.length === 0) {
          const fuzzy = (index.skills ?? []).filter((s) => s.name.toLowerCase().includes(key));
          if (fuzzy.length === 0) throw new Error(`索引里没有“${args.name}”；先 action=search 查准确名字`);
          candidates.push(fuzzy[0]);
        }
        const entry = candidates.find((c) => existsSync(c.path))
          ?? candidates.flatMap((c) => (c.altPaths ?? []).map((p) => ({ ...c, path: p }))).find((c) => existsSync(c.path));
        if (!entry) throw new Error(`“${args.name}”的源路径不存在（索引过期）；先 action=search 重新查，或运行 tools/build-index.mjs`);
        const done = materialize(entry, { force: args.force === true });
        cache.get({ force: true });
        let preview = '';
        try {
          const file = join(done.path, 'SKILL.md');
          preview = readFileSync(existsSync(file) ? file : done.path, 'utf8')
            .split(/\r?\n/).slice(0, 30).join('\n').slice(0, 1800);
        } catch { /* 预览失败不影响加载 */ }
        return { text: `已加载 ${done.name} → ${done.path}${done.replaced ? '（覆盖旧副本）' : ''}\n下一步：skill 工具加载它。\n\n${preview}` };
      }

      if (action === 'unload') {
        if (!args.name) throw new Error('action=unload 需要 name');
        const done = dematerialize(args.name);
        cache.get({ force: true });
        return { text: `已卸载 ${done.name}（删除 ${done.removed}）` };
      }

      if (action === 'report') {
        const index = cache.get();
        const fp = catalogFootprint();
        const running = pool.status();
        const b = readJson(BOOT_FILE, {});
        return {
          text: [
            `已加载技能 ${fp.skills} 个（catalog 约 ${fp.approxTokens} tokens）`,
            `索引可检索 ${index.counts?.skills ?? 0} 个，其中未加载 ${index.counts?.available ?? 0} 个`,
            `MCP 连接器 ${index.counts?.mcp ?? 0} 个，运行中进程 ${running.length} 个`,
            `智能体预设 ${index.counts?.presets ?? 0} 个`,
            `启动守卫：连续未完成启动 ${b.crashCount ?? 0} 次${b.safeMode ? '（安全模式标记已存在）' : ''}`,
            `索引：${join(STATE_DIR, 'index.json')}`,
          ].join('\n'),
        };
      }

      // health
      const b = readJson(BOOT_FILE, {});
      const q = readJson(join(STATE_DIR, 'quarantine.json'), { entries: [] });
      return {
        text: [
          `最近一次启动：${b.lastStartedAt ?? '未知'}`,
          `最近一次正常：${b.lastCleanAt ?? '无记录'}`,
          `连续未完成启动：${b.crashCount ?? 0} 次`,
          `安全模式标记：${existsSync(SAFE_MODE_FLAG) ? SAFE_MODE_FLAG : '未设置'}`,
          `隔离清单：${Array.isArray(q.entries) && q.entries.length ? q.entries.map((e) => e.id ?? e.name).join(', ') : '无'}`,
          `技能根：${USER_SKILLS}`,
        ].join('\n'),
      };
    },
    timeoutMs: 120_000,
  });

  const mcpTool = defineTool({
    name: 'mcp',
    description:
      '按需使用 MCP 连接器：action=list 看有哪些（不启动进程）；tools 看某连接器的工具清单（首次调用才启动进程）；call 调工具。连接器空闲自动回收，不调用就不占内存、不进上下文。',
    parameters: {
      action: { type: 'string', required: true, enum: ['list', 'tools', 'call'], description: '要执行的动作' },
      server: { type: 'string', description: 'tools/call 用：连接器名' },
      tool: { type: 'string', description: 'call 用：工具原始名（不带 mcp__ 前缀）' },
      arguments: { type: 'object', additionalProperties: true, description: 'call 用：工具参数对象' },
      includeTools: { type: 'boolean', description: 'list 用：是否顺带探测每个连接器的工具数（会启动进程）' },
    },
    output: textOutput,
    isConcurrencySafe: (args) => args?.action === 'list' || args?.action === 'tools',
    timeoutMs: 180_000,
    async execute(args) {
      if (args.action === 'list') {
        const list = pool.servers();
        if (list.length === 0) {
          return { text: `还没有配置 MCP 连接器。注册表：${join(STATE_DIR, 'mcp-servers.json')}（格式见包内 data/mcp-servers.example.json）` };
        }
        const running = new Map(pool.status().map((s) => [s.name, s]));
        const lines = [];
        for (const s of list) {
          let count = running.get(s.name)?.tools ?? 0;
          if (args.includeTools === true && s.enabled !== false) {
            try { count = (await pool.tools(s.name)).length; } catch { count = 0; }
          }
          lines.push(`- ${s.name} [${s.transport}] ${s.enabled === false ? '停用' : '启用'}${running.has(s.name) ? ' · 运行中' : ''}${count ? ` · ${count} 个工具` : ''}${s.description ? ` — ${s.description}` : ''}`);
        }
        return { text: lines.join('\n') };
      }

      if (!args.server) throw new Error(`action=${args.action} 需要 server`);

      if (args.action === 'tools') {
        const tools = await pool.tools(args.server);
        if (tools.length === 0) return { text: `${args.server} 没有暴露工具` };
        const lines = tools.map((t) => {
          const req = Array.isArray(t.inputSchema?.required) ? t.inputSchema.required : [];
          return `- ${t.name}: ${(t.description || '').slice(0, 160)}${req.length ? `（必填：${req.slice(0, 8).join(', ')}）` : ''}`;
        });
        return { text: `${args.server} 提供 ${tools.length} 个工具：\n${lines.join('\n')}` };
      }

      if (!args.tool) throw new Error('action=call 需要 tool');
      const result = await pool.call(args.server, args.tool, args.arguments ?? {});
      const text = flattenResult(result);
      return { text: `${result?.isError === true ? '（工具报告错误）' : ''}${text || '（空结果）'}` };
    },
  });

  for (const tool of [capabilityTool, mcpTool]) {
    try {
      ctx.tools.register(tool);
    } catch (error) {
      logger?.warn?.(`[capability-pack] 工具 ${tool.name} 注册失败：${error.message}`);
    }
  }

  /* ------------------------- 资料库（只读文件浏览） ------------------------- */

  const WS_STATE = join(STATE_DIR, 'workspace.json');
  const resolveRoot = () => {
    const saved = readJson(WS_STATE, null);
    const root = saved?.root || cfg.workspaceRoot || process.cwd();
    return { root, exists: existsSync(root) };
  };
  const safeJoin = (root, rel) => {
    const target = join(root, rel || '.');
    const normRoot = root.replace(/[\\/]+$/, '');
    const sep = process.platform === 'win32' ? '\\' : '/';
    if (target !== normRoot && !target.startsWith(normRoot + sep)) return null;
    return target;
  };

  /* ------------------------- 界面用的 HTTP 路由 ------------------------- */

  // 关键事实（2026-10-24 实测）：
  //   1) 服务名是 webServer（Service 构造里 super(ctx, 'webServer')）；
  //   2) ctx.get('webServer') 在本插件里拿不到，必须用 ctx.webServer 或 ctx.inject 等待；
  //   3) register({ kind, path, handler })，kind 必填（exact / prefix）。
  // 少任何一条的表现都一样：插件起来了、工具能用，但 /capability-pack/* 全 404。
  const json = (res, code, value) => {
    const body = JSON.stringify(value);
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(body);
  };

  const ROUTES_FILE = join(STATE_DIR, 'routes.json');
  const markRoutes = (registered, reason) => writeJson(ROUTES_FILE, {
    at: new Date().toISOString(), registered, reason, version: PKG_VERSION, pid: process.pid,
  });

  const readBody = async (req) => {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 100_000) throw new Error('请求体过大');
    }
    return raw ? JSON.parse(raw) : {};
  };

  const registerRoutes = (server) => {
    server.register({
      kind: 'exact',
      path: '/capability-pack/index.json',
      handler: (req, res) => {
        if ((req.method ?? 'GET') !== 'GET') { json(res, 405, { error: 'method not allowed' }); return; }
        try { json(res, 200, cache.get()); } catch (e) { json(res, 500, { error: e.message }); }
      },
    });

    server.register({
      kind: 'exact',
      path: '/capability-pack/experts',
      handler: (req, res) => {
        try {
          const data = JSON.parse(readFileSync(WB_CATALOG_FILE, 'utf8'));
          const url = new URL(req.url ?? '/', 'http://local');
          const cat = url.searchParams.get('cat');
          if (cat) data.experts = (data.experts ?? []).filter((e) => e.cat === cat);
          const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
          if (q) {
            data.experts = (data.experts ?? []).filter((e) => `${e.name} ${e.profession} ${e.desc} ${(e.tags ?? []).join(' ')}`.toLowerCase().includes(q));
          }
          json(res, 200, data);
        } catch (e) { json(res, 500, { error: `专家目录不可用：${e.message}` }); }
      },
    });

    server.register({
      kind: 'exact',
      path: '/capability-pack/action',
      handler: async (req, res) => {
        if (req.method !== 'POST') { json(res, 405, { error: 'method not allowed' }); return; }
        try {
          const body = await readBody(req);
          const action = String(body.action ?? '');
          if (action === 'install-skill') {
            const index = cache.get();
            const key = String(body.name ?? '').toLowerCase();
            const entry = (index.skills ?? []).find((s) => s.name.toLowerCase() === key);
            if (!entry) throw new Error(`索引里没有 ${body.name}`);
            const done = materialize(entry);
            cache.get({ force: true });
            json(res, 200, { ok: true, ...done });
            return;
          }
          if (action === 'remove-skill') {
            const done = dematerialize(body.name);
            cache.get({ force: true });
            json(res, 200, { ok: true, ...done });
            return;
          }
          if (action === 'toggle-mcp') {
            const list = loadRegistry({ fallbackDir: PKG_DIR });
            const target = list.find((s) => s.name === body.name);
            if (!target) throw new Error(`没有连接器 ${body.name}`);
            target.enabled = !target.enabled;
            if (!target.enabled) pool.stop(target.name);
            saveRegistry(list);
            cache.get({ force: true });
            json(res, 200, { ok: true, name: target.name, enabled: target.enabled });
            return;
          }
          if (action === 'set-workspace') {
            const root = String(body.root ?? '').trim();
            if (!root || !existsSync(root)) throw new Error(`目录不存在：${root}`);
            writeJson(WS_STATE, { root });
            json(res, 200, { ok: true, root });
            return;
          }
          if (action === 'rebuild-index') {
            json(res, 200, { ok: true, counts: cache.get({ force: true }).counts });
            return;
          }
          json(res, 400, { error: `未知 action: ${action}` });
        } catch (e) {
          json(res, 400, { error: e.message });
        }
      },
    });

    server.register({
      kind: 'exact',
      path: '/capability-pack/files',
      handler: (req, res) => {
        try {
          const { root } = resolveRoot();
          const url = new URL(req.url ?? '/', 'http://local');
          const rel = url.searchParams.get('dir') ?? '.';
          const dir = safeJoin(root, rel);
          if (!dir) { json(res, 400, { error: '路径越界' }); return; }
          if (!existsSync(dir)) { json(res, 404, { error: `目录不存在：${dir}` }); return; }
          const entries = readdirSync(dir, { withFileTypes: true })
            .filter((e) => !e.name.startsWith('.'))
            .slice(0, 400)
            .map((e) => {
              const full = join(dir, e.name);
              let size;
              let mtime;
              try { const st = statSync(full); size = st.size; mtime = st.mtime.toISOString(); } catch { /* ignore */ }
              return { name: e.name, type: e.isDirectory() ? 'dir' : 'file', size, mtime };
            })
            .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
          json(res, 200, { root, dir: rel, entries });
        } catch (e) { json(res, 500, { error: e.message }); }
      },
    });

    server.register({
      kind: 'exact',
      path: '/capability-pack/file',
      handler: (req, res) => {
        try {
          const { root } = resolveRoot();
          const url = new URL(req.url ?? '/', 'http://local');
          const rel = url.searchParams.get('path') ?? '';
          const file = safeJoin(root, rel);
          if (!file || !existsSync(file)) { json(res, 404, { error: '文件不存在' }); return; }
          const st = statSync(file);
          if (!st.isFile()) { json(res, 400, { error: '不是文件' }); return; }
          if (st.size > 2_000_000) { json(res, 413, { error: `文件过大（${st.size} 字节），请在终端打开` }); return; }
          const buf = readFileSync(file);
          if (buf.subarray(0, 4096).includes(0)) { json(res, 415, { error: '二进制文件，无法预览' }); return; }
          json(res, 200, { path: rel, bytes: st.size, text: buf.toString('utf8').slice(0, 200_000) });
        } catch (e) { json(res, 500, { error: e.message }); }
      },
    });
  };

  let routesDone = false;
  if (cfg.enableWebRoutes) {
    const attach = (server, via) => {
      try {
        registerRoutes(server);
        routesDone = true;
        markRoutes(true, via);
        logger?.info?.(`[capability-pack] 路由已注册（via ${via}）：/capability-pack/*`);
      } catch (error) {
        markRoutes(false, `${via}: ${error.message}`);
        logger?.warn?.(`[capability-pack] 路由注册失败（via ${via}）：${error.message}`);
      }
    };

    // 优先用 ctx.inject 等 webServer：这是 cordis 唯一保证能拿到未声明服务的路径，
    // 直接读 ctx.webServer 在未声明时可能抛错（那样连 fallback 都进不去）。
    if (typeof ctx.inject === 'function') {
      try {
        ctx.inject(['webServer'], (child) => {
          try {
            if (child.webServer?.register) attach(child.webServer, 'ctx.inject');
            else markRoutes(false, 'ctx.inject 回调里没有 webServer');
          } catch (error) {
            markRoutes(false, `ctx.inject 回调异常：${error.message}`);
          }
        });
        if (!routesDone) markRoutes(false, 'waiting: 已用 ctx.inject 等 webServer');
      } catch (error) {
        markRoutes(false, `ctx.inject 失败：${error.message}`);
      }
    } else {
      try {
        if (ctx.webServer?.register) attach(ctx.webServer, 'ctx.webServer');
        else if (ctx.get?.('webServer')?.register) attach(ctx.get('webServer'), 'ctx.get');
        else markRoutes(false, 'webServer 服务不可见（没有 ctx.inject）');
      } catch (error) {
        markRoutes(false, `属性访问失败：${error.message}`);
      }
    }
  } else {
    markRoutes(false, 'enableWebRoutes=false');
  }

  // 首次进入时后台建一次索引（不阻塞启动）
  setTimeout(() => {
    try { cache.get({ force: true }); } catch { /* ignore */ }
  }, 3000).unref?.();

  try { rmSync(join(STATE_DIR, 'apply-failed.json'), { force: true }); } catch { /* 没有就算了 */ }

  logger?.info?.(`[capability-pack] 已启用（懒加载）：技能根 ${USER_SKILLS}，MCP 空闲回收 ${cfg.mcpIdleTimeoutMs}ms，启动次数 ${boot.attempts}`);
}

export function apply(ctx, config = {}) {
  try {
    applyInner(ctx, config);
  } catch (error) {
    // 激活失败不能让整个 Harness 起不来：记录原因，然后安静退出。
    try {
      mkdirSync(STATE_DIR, { recursive: true });
      writeFileSync(join(STATE_DIR, 'apply-failed.json'), JSON.stringify({
        at: new Date().toISOString(), version: PKG_VERSION,
        message: error?.message ?? String(error), stack: String(error?.stack ?? '').slice(0, 4000),
      }, null, 2), 'utf8');
      ctx.logger?.error?.(`[capability-pack] 激活失败（已记录到 apply-failed.json）：${error?.message ?? error}`);
    } catch { /* ignore */ }
  }
}

export default { name, apply, inject, Config };
