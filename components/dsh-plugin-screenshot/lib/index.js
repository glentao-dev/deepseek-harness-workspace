// DSH 44.x compatibility: no dependency on private @deepseek-ai/* helper packages.
const defineTool = (def) => {
  const props = def.parameters || {};
  const required = Object.keys(props).filter((k) => props[k] && props[k].required === true);
  const properties = {};
  for (const [k, v] of Object.entries(props)) {
    const { required: _required, ...rest } = v;
    properties[k] = rest;
  }
  return { ...def, parameters: { type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false } };
};
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, statSync, openSync, closeSync } from "node:fs";
import { dirname, isAbsolute, join, resolve as resolvePath, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

/**
 * DSH 截图（QQ 风格）
 *
 * Host 半：两个模型工具 + 一个后台热键守护进程。
 *   - screenshot        框选/整屏/当前窗口截图 → 标注 → 剪贴板 + 落盘 → 回给模型看
 *   - screenshot_save   把最近一次截图复制到工作区，便于 @ 引用或 present
 *   - screenshot_stop   停掉后台热键常驻
 *
 * 浏览器半见 ./client.js（输入区「截图」按钮 + 热键 + 新截图浮层）。
 *
 * 关键实现事实（2026-10-21 本机实测，勿改）：
 *   1) Shot.exe 不能在会话工作区目录里执行：同一 exe 在
 *      Documents\deepseek-harness\default-workspace 及其子目录会报 GDI+ 一般性错误，
 *      复制到 %LOCALAPPDATA% 下运行正常（与 ACL 无关，逐级二分已确认）。
 *      所以这里统一落到 %LOCALAPPDATA%\dsh-shot\bin 再跑。
 *   2) 截图是 windowless 交互，必须串行；并发截图会互相抢全屏遮罩。
 */

const name = "dsh-plugin-screenshot";

const EXE_RELATIVE = join("bin", "Shot.exe");


const inject = ["tools", "workingDirectory"];

const SHOT_HOME = join(process.env.LOCALAPPDATA ?? join(process.env.USERPROFILE ?? ".", "AppData", "Local"), "dsh-shot");
const RUN_BIN = join(SHOT_HOME, "bin");
const RUN_EXE = join(RUN_BIN, "Shot.exe");
const SHOTS = join(SHOT_HOME, "shots");
const LAST = join(SHOT_HOME, "last.txt");
const DAEMON_LOG = join(SHOT_HOME, "daemon.log");
const LATEST_JSON = join(SHOT_HOME, "latest.json");

function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function sha12(file) {
  try {
    return createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 12);
  } catch {
    return null;
  }
}

/** 插件包根目录（lib/ 的上一级）。 */
function packageRoot() {
  return resolvePath(dirname(fileURLToPath(import.meta.url)), "..");
}

/** 把打包进来的 Shot.exe 同步到可运行目录；返回可执行路径。 */
function prepareExe(config) {
  ensureDir(RUN_BIN);
  ensureDir(SHOTS);
  let source = config.exePath && config.exePath.length > 0
    ? (isAbsolute(config.exePath) ? config.exePath : resolvePath(packageRoot(), config.exePath))
    : join(packageRoot(), EXE_RELATIVE);
  if (!existsSync(source)) {
    throw new Error(
      `找不到 Shot.exe：${source}。先在插件包目录运行：powershell -File scripts/build-native.ps1`,
    );
  }
  if (!existsSync(RUN_EXE) || sha12(RUN_EXE) !== sha12(source)) {
    copyFileSync(source, RUN_EXE);
  }
  return RUN_EXE;
}

function readLast() {
  try {
    const p = readFileSync(LAST, "utf8").trim();
    return p.length > 0 && existsSync(p) ? p : null;
  } catch {
    return null;
  }
}

function shotsPath(prefix) {
  const d = new Date();
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return join(
    SHOTS,
    `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}.png`,
  );
}

/** 串行闸门：同一时刻只允许一个交互截图。 */
let gate = Promise.resolve();
function serialize(fn) {
  const run = gate.then(fn, fn);
  gate = run.then(() => {}, () => {});
  return run;
}

function runExe(exe, args, { timeoutMs = 180000, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { cwd: SHOT_HOME, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
    }, timeoutMs);
    const onAbort = () => { try { child.kill(); } catch {} };
    signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (err) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** 截图 → 落盘 PNG。返回文件路径。 */
async function capture(exe, { mode = "region", timeoutMs = 180000, signal } = {}) {
  ensureDir(SHOTS);
  const out = shotsPath(mode === "full" ? "screen" : mode === "window" ? "window" : "shot");
  const args = ["--shot", mode, "--clip", "--out", out];
  if (mode === "full") args.push("--no-ui");
  const r = await runExe(exe, args, { timeoutMs, signal });
  if (r.code === 2) throw new Error("没有拿到截图：用户取消（Esc/右键），或框选遮罩没能显示（远程/隐藏桌面会话常见）");
  if (r.code === 3) throw new Error("没有可截取的窗口");
  if (r.code !== 0) throw new Error(`截图失败（退出码 ${r.code}）：${r.stderr.trim() || "未知错误"}`);
  if (!existsSync(out)) throw new Error(`截图进程正常退出但没有产物：${out}`);
  try { writeFileSync(LAST, out, "utf8"); } catch {}
  return out;
}

/** 后台热键守护进程（Shot.exe --hotkey）。 */
class Daemon {
  constructor(notify) {
    this.notify = notify;
    this.child = null;
  }

  get running() {
    return this.child !== null && this.child.exitCode === null;
  }

  start({ exe, hotkey, notify }) {
    if (this.running) return false;
    ensureDir(SHOTS);
    const args = ["--hotkey", "--out-dir", SHOTS, "--key", hotkey];
    if (notify) args.push("--notify");
    // Node >=24 validates stdio entries synchronously and rejects a lazily
    // opened WriteStream (fd null); pass a real descriptor instead.
    const logFd = openSync(DAEMON_LOG, "a");
    let child;
    try {
      child = spawn(exe, args, {
        cwd: SHOT_HOME,
        detached: true,
        windowsHide: true,
        stdio: ["ignore", logFd, logFd],
      });
    } finally {
      closeSync(logFd);
    }
    child.unref();
    this.child = child;
    return true;
  }

  stop() {
    if (!this.child) return false;
    try { this.child.kill(); } catch {}
    this.child = null;
    return true;
  }
}

const IMAGE_VALUE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    attachmentId: { type: "string" },
    mediaType: { type: "string" },
    bytes: { type: "integer" },
    width: { type: "integer" },
    height: { type: "integer" },
    name: { type: "string" },
  },
  required: ["attachmentId", "mediaType", "bytes", "width", "height"],
};

function apply(ctx, config) {
  config = { hotkey: "ctrl+alt+a", startDaemon: true, notify: true, captureTimeoutMs: 180000, ...(config || {}) };
  const daemon = new Daemon(config.notify);
  let exe;
  const ready = () => {
    if (exe === undefined) exe = prepareExe(config);
    return exe;
  };

  // 开机即拉起热键守护（可用 config.startDaemon=false 关掉）
  ctx.effect(() => {
    try {
      if (config.startDaemon) daemon.start({ exe: ready(), hotkey: config.hotkey, notify: config.notify });
    } catch (error) {
      ctx.logger?.warn?.(`截图热键未启动：${error.message}`);
    }
    return () => daemon.stop();
  });

  ctx.tools.register(
    defineTool({
      name: "screenshot",
      description:
        "截取屏幕并直接看到画面。mode=region 时弹出全屏框选（可标注：矩形/椭圆/箭头/画笔/高亮/文字），回车确认；mode=full 整屏；mode=window 当前窗口。结果会同时复制到系统剪贴板并保存 PNG。用户提到「截图」「截屏」「看看这个界面」「读一下这个弹窗」时优先用它。",
      parameters: {
        mode: {
          type: "string",
          enum: ["region", "full", "window"],
          description: "region=框选（默认，会等用户拖框），full=整屏立即截，window=当前前台窗口立即截",
        },
        note: {
          type: "string",
          description: "可选：一句话说明为什么要截这张图，便于记录",
        },
      },
      output: {
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            path: { type: "string" },
            width: { type: "integer" },
            height: { type: "integer" },
            bytes: { type: "integer" },
            image: IMAGE_VALUE_SCHEMA,
          },
          required: ["path"],
        },
        render: (_args, value) => {
          const blocks = [
            {
              type: "text",
              text: `Screenshot saved: ${value.path}${value.width ? ` (${value.width}x${value.height})` : ""}. It is also on the clipboard.`,
            },
          ];
          if (value.image) blocks.push({ type: "image", attachment: value.image });
          return blocks;
        },
        presentationMeta: (_args, value) => ({ path: value.path }),
      },
      timeoutMs: config.captureTimeoutMs,
      isConcurrencySafe: () => false,
      async execute(args, exec) {
        const mode = args.mode ?? "region";
        const file = await serialize(() =>
          capture(ready(), { mode, timeoutMs: config.captureTimeoutMs, signal: exec.signal }),
        );
        const info = statSync(file);
        let image;
        const attachments = ctx.get("attachments");
        if (attachments !== undefined) {
          try {
            const ref = await attachments.saveImage({
              data: readFileSync(file),
              mediaType: "image/png",
              name: basename(file),
            });
            image = {
              attachmentId: ref.attachmentId,
              mediaType: ref.mediaType,
              bytes: ref.bytes,
              width: ref.width,
              height: ref.height,
              ...(ref.name === undefined ? {} : { name: ref.name }),
            };
          } catch {
            image = undefined; // 图片过大等：仍返回路径，让模型用 read_image 再读
          }
        }
        // 供浏览器半的浮层/按钮读取
        try {
          writeFileSync(LATEST_JSON, JSON.stringify({ path: file, at: Date.now(), bytes: info.size }), "utf8");
        } catch {}
        return {
          path: file,
          ...(image ? { width: image.width, height: image.height } : {}),
          bytes: info.size,
          ...(image ? { image } : {}),
        };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: "screenshot_save",
      description:
        "把最近一次截图（或指定截图）复制到工作区，返回工作区路径。想用 @ 引用、present 给用户、或交给其它工具处理时用它。",
      parameters: {
        source: { type: "string", description: "可选：截图源路径；省略则取最近一次截图" },
        name: { type: "string", description: "可选：保存文件名（默认沿用原名）" },
        overwrite: { type: "boolean", description: "目标已存在时是否覆盖（默认 false）" },
      },
      output: {
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            path: { type: "string" },
            bytes: { type: "integer" },
            copied: { type: "boolean" },
          },
          required: ["path", "bytes", "copied"],
        },
        render: (_args, value) => [
          { type: "text", text: `${value.copied ? "Copied" : "Already present"}: ${value.path} (${value.bytes} bytes)` },
        ],
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        if (exec.agent === undefined) throw new Error("screenshot_save requires an agent Session");
        const cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
        const source = args.source?.trim() ? args.source.trim() : readLast();
        if (!source) throw new Error("还没有任何截图；先调用 screenshot");
        if (!existsSync(source)) throw new Error(`截图源不存在：${source}`);
        const target = resolvePath(cwd, args.name?.trim() || basename(source));
        const bytes = statSync(source).size;
        if (existsSync(target) && !args.overwrite) {
          return { path: target, bytes, copied: false };
        }
        ensureDir(dirname(target));
        copyFileSync(source, target);
        return { path: target, bytes, copied: true };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: "screenshot_daemon",
      description:
        "管理后台全局热键截图：action=status 查看是否在跑；start 拉起；stop 停掉。热键默认 ctrl+alt+a，按下后可直接框选标注，产物在 %LOCALAPPDATA%\\dsh-shot\\shots。用户问「我的截图快捷键怎么不管用」「截图热键」时用它。",
      parameters: {
        action: {
          type: "string",
          required: true,
          enum: ["status", "start", "stop"],
          description: "status / start / stop",
        },
      },
      output: {
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            running: { type: "boolean" },
            hotkey: { type: "string" },
            shotsDir: { type: "string" },
            lastShot: { type: "string" },
            changed: { type: "boolean" },
          },
          required: ["running", "hotkey", "shotsDir", "changed"],
        },
        render: (_args, value) => [
          {
            type: "text",
            text: `Hotkey daemon ${value.running ? "running" : "stopped"} (${value.hotkey}); shots in ${value.shotsDir}${value.lastShot ? `; last: ${value.lastShot}` : ""}`,
          },
        ],
      },
      isConcurrencySafe: () => false,
      async execute(args) {
        let changed = false;
        if (args.action === "start") changed = daemon.start({ exe: ready(), hotkey: config.hotkey, notify: config.notify });
        if (args.action === "stop") changed = daemon.stop();
        return {
          running: daemon.running,
          hotkey: config.hotkey,
          shotsDir: SHOTS,
          ...(readLast() ? { lastShot: readLast() } : {}),
          changed,
        };
      },
    }),
  );

  // Web routes used by the header capture menu (dsh-ui-capture client).
  // Keeping them here reuses the same QQ-style Shot.exe overlay, serialization
  // gate and screenshot directory as the screenshot_* tools.
  let routeLast = null;
  const web = ctx.get?.("webServer");
  if (web && typeof web.register === "function") {
    const sendJson = (res, status, body) => {
      const data = JSON.stringify(body);
      res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "content-length": Buffer.byteLength(data),
      });
      res.end(data);
    };
    ctx.effect(() => web.register({
      kind: "exact",
      path: "/api/dsh-plugin-screenshot/capture",
      handler: async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "method not allowed" });
        let mode = "region";
        try {
          const url = new URL(req.url || "/", "http://localhost");
          mode = url.searchParams.get("mode") || "region";
        } catch {}
        if (!["region", "full", "window"].includes(mode)) {
          return sendJson(res, 400, { ok: false, error: "unsupported mode" });
        }
        try {
          const file = await serialize(() => capture(ready(), { mode, timeoutMs: config.captureTimeoutMs }));
          routeLast = file;
          sendJson(res, 200, { ok: true, path: file, name: basename(file), bytes: statSync(file).size });
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
        }
      },
    }));
    ctx.effect(() => web.register({
      kind: "exact",
      path: "/api/dsh-plugin-screenshot/last",
      handler: (req, res) => {
        if (req.method !== "GET") return sendJson(res, 405, { ok: false, error: "method not allowed" });
        const file = routeLast && existsSync(routeLast) ? routeLast : readLast();
        if (!file || !existsSync(file)) return sendJson(res, 404, { ok: false, error: "no screenshot yet" });
        try {
          const data = readFileSync(file);
          res.writeHead(200, {
            "content-type": "image/png",
            "content-length": data.length,
            "cache-control": "no-store",
            "content-disposition": `inline; filename="${basename(file)}"`,
          });
          res.end(data);
        } catch (error) {
          sendJson(res, 404, { ok: false, error: "screenshot unavailable" });
        }
      },
    }));
  }
}

export { apply, inject, name };
