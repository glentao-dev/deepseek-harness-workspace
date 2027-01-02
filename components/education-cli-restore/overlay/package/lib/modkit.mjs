// modkit.mjs — 教育 CLI 模块共用小工具（无第三方依赖，路径相对 CLI 根目录）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLI_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA_DIR = process.env.EDU_CLI_DATA ? path.resolve(process.env.EDU_CLI_DATA) : path.join(CLI_ROOT, 'data');
export const LIBRARY_DIR = process.env.EDU_CLI_LIBRARY ? path.resolve(process.env.EDU_CLI_LIBRARY) : path.join(DATA_DIR, 'library');
export const nowIso = () => new Date().toISOString();
export const todayStr = () => new Date().toISOString().slice(0, 10);

export function ok(data, warnings = []) {
  return { ok: true, code: 'OK', data, warnings, metrics: {}, provenance: { tool: path.basename(process.argv[1] || 'edu'), startedAt: nowIso() } };
}

export function fail(code, message, hint) {
  return { ok: false, code, message, ...(hint ? { hint } : {}), provenance: { tool: path.basename(process.argv[1] || 'edu'), startedAt: nowIso() } };
}

export function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
  process.exitCode = obj.ok ? (obj.warnings?.length ? 3 : 0) : 1;
}

export function parseArgs(argv) {
  const pos = []; const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 2) { flags[a.slice(2, eq)] = a.slice(eq + 1); continue; }
      const k = a.slice(2); const n = argv[i + 1];
      if (n === undefined || (n.startsWith('--') && !/^-\d/.test(n))) flags[k] = true; else { flags[k] = n; i++; }
    } else pos.push(a);
  }
  return { pos, flags };
}

export function readText(file) { return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); }
export function readJson(file, fallback = null) { try { return JSON.parse(readText(file)); } catch { return fallback; } }
export function readJsonl(file) { return readText(file).split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)); }

export function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
  return file;
}
export function writeJson(file, obj) { return writeText(file, JSON.stringify(obj, null, 2) + '\n'); }
export function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); return dir; }

export function which(exe) {
  const paths = (process.env.PATH ?? '').split(path.delimiter);
  const exts = process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : [''];
  for (const p of paths) for (const e of exts) {
    const f = path.join(p, exe + e.toLowerCase());
    if (fs.existsSync(f)) return f;
    const g = path.join(p, exe + e.toUpperCase());
    if (fs.existsSync(g)) return g;
  }
  return null;
}

export function moduleDataDir(moduleId) { return ensureDir(path.join(DATA_DIR, moduleId)); }
