import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, copyFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Shot.exe 的落地与调用。
 *
 * 关键实测（2026-10-21）：同一个 exe 在 `C:\Users\taole\Documents\deepseek-harness\default-workspace`
 * 及其子目录里运行会报 GDI+ 一般性错误；复制到 %TEMP% / %LOCALAPPDATA% / Documents 根目录都正常。
 * 逐级二分确认与 ACL（Everyone deny ACE）无关，是工作区目录本身触发的 GDI+ 初始化失败。
 * 因此这里统一把 exe 落到 %LOCALAPPDATA%\dsh-shot\bin 再运行，绝不在工作区里直接执行。
 */

const HOME = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
export const SHOT_HOME = join(HOME, "dsh-shot");
export const SHOT_BIN = join(SHOT_HOME, "bin");
export const SHOT_EXE = join(SHOT_BIN, "Shot.exe");
export const SHOTS_DIR = join(SHOT_HOME, "shots");
export const LAST_FILE = join(SHOT_HOME, "last.txt");

function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function digest(path) {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 16);
  } catch {
    return null;
  }
}

/**
 * 把仓库里的 Shot.exe 同步到运行目录。只在内容变化时复制。
 * @param {string} sourceExe 仓库内编译好的 Shot.exe 绝对路径
 * @returns {string} 实际运行的 exe 路径
 */
export function ensureShotExe(sourceExe) {
  ensureDir(SHOT_BIN);
  if (!existsSync(sourceExe)) throw new Error(`找不到 Shot.exe：${sourceExe}（先运行 scripts/build-native.ps1）`);
  if (!existsSync(SHOT_EXE) || digest(SHOT_EXE) !== digest(sourceExe)) copyFileSync(sourceExe, SHOT_EXE);
  return SHOT_EXE;
}

/**
 * 跑一次截图，返回 { code, path, stdout, stderr }。
 * @param {{ exe: string, mode?: "region"|"full"|"window", out?: string, noUi?: boolean, clip?: boolean, timeoutMs?: number, signal?: AbortSignal }} opts
 */
export function runShot(opts) {
  const { exe, mode = "region", out, noUi = false, clip = false, timeoutMs = 180000, signal } = opts;
  const args = ["--shot", mode];
  if (out) args.push("--out", out);
  if (noUi) args.push("--no-ui");
  if (clip) args.push("--clip");
  return new Promise((resolve) => {
    const child = spawn(exe, args, {
      cwd: SHOT_HOME, // 不要用调用方的工作区作为 cwd
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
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
      resolve({ code: -1, path: null, stdout, stderr: stderr + String(err?.message ?? err) });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve({ code: code ?? -1, path: code === 0 ? out ?? null : null, stdout, stderr });
    });
  });
}

/** 最近一次截图路径。 */
export function readLastShot() {
  try {
    const p = readFileSync(LAST_FILE, "utf8").trim();
    return p.length > 0 && existsSync(p) ? p : null;
  } catch {
    return null;
  }
}

export function writeLastShot(p) {
  ensureDir(SHOT_HOME);
  writeFileSync(LAST_FILE, p, "utf8");
}

export function shotsDir() {
  ensureDir(SHOTS_DIR);
  return SHOTS_DIR;
}

export function fileInfo(path) {
  try {
    const st = statSync(path);
    return { path, bytes: st.size, mtime: st.mtime.toISOString(), ok: st.isFile() };
  } catch {
    return null;
  }
}

/** 生成一个带时间戳的截图路径。 */
export function shotsPath(prefix = "shot") {
  const d = new Date();
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  const name = `${prefix}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${pad(d.getMilliseconds(), 3)}.png`;
  return join(shotsDir(), name);
}
