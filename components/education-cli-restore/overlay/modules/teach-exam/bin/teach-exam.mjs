#!/usr/bin/env node
// teach-exam — 本地试卷库索引 + 可配置的公开源抓取/下载（不内置来源、不登录、不猜题）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs, emit, ok, fail, readJson, writeJson, LIBRARY_DIR } from '../../../package/lib/modkit.mjs';

const action = process.argv[2] ?? 'selfcheck';
const { flags } = parseArgs(process.argv.slice(3));
const EXAMS = path.join(LIBRARY_DIR, 'exams');
const INDEX = path.join(EXAMS, 'index.json');
const SOURCES = path.join(EXAMS, 'sources.json');
const CRAWL = path.join(EXAMS, 'crawl');
const ALLOWED = new Set(['.pdf', '.docx', '.doc', '.zip', '.md', '.txt', '.json', '.jsonl']);
const SUBJECT_WORDS = { 数学: 'math', 语文: 'chinese', 英语: 'english', 物理: 'physics', 化学: 'chemistry', 生物: 'biology', 历史: 'history', 地理: 'geography', 道法: 'civics', 道德与法治: 'civics', 政治: 'politics', 科学: 'science' };
const GRADE_WORDS = { '一年级': 1, '二年级': 2, '三年级': 3, '四年级': 4, '五年级': 5, '六年级': 6, '七年级': 7, '初一': 7, '八年级': 8, '初二': 8, '九年级': 9, '初三': 9, '高一': 10, '高二': 11, '高三': 12 };

function ensure() { fs.mkdirSync(EXAMS, { recursive: true }); if (!fs.existsSync(SOURCES)) writeJson(SOURCES, { schemaVersion: 1, note: '只配置公开可访问的试卷页面；默认空，不内置任何来源。', sources: [] }); }
function loadIndex() { ensure(); return readJson(INDEX, { schemaVersion: 1, generatedAt: null, items: [] }); }
function loadSources() { ensure(); const s = readJson(SOURCES, { schemaVersion: 1, sources: [] }); if (!Array.isArray(s.sources)) s.sources = []; return s; }
function sha(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function safeName(s) { return String(s).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file'; }
function detect(text) {
  const subject = Object.keys(SUBJECT_WORDS).find((w) => text.includes(w)) ?? 'unknown';
  const gradeKey = Object.keys(GRADE_WORDS).find((w) => text.includes(w));
  const year = (text.match(/20\d{2}/) ?? [null])[0];
  const type = ['期中', '期末', '一模', '二模', '三模', '模拟', '真题', '中考', '高考', '月考', '单元', '联考'].find((w) => text.includes(w)) ?? 'other';
  return { subject: SUBJECT_WORDS[subject] ?? 'unknown', grade: gradeKey ? GRADE_WORDS[gradeKey] : null, year: year ? Number(year) : null, type };
}
function walk(dir, base = dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'crawl' || e.name === 'index.json' || e.name === 'sources.json' || e.name === 'downloads.json') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, acc); else if (ALLOWED.has(path.extname(e.name).toLowerCase())) acc.push(p);
  }
  return acc;
}
function buildIndex() {
  ensure(); const items = [];
  for (const file of walk(EXAMS)) {
    const rel = path.relative(EXAMS, file).replace(/\\/g, '/'); const parts = rel.split('/');
    const stats = fs.statSync(file); const extra = detect(rel);
    items.push({ id: crypto.createHash('sha1').update(rel).digest('hex').slice(0, 12), file: rel, title: path.basename(file, path.extname(file)),
      source: parts.length > 1 ? parts[0] : 'local', bytes: stats.size, sha256: sha(file), mtime: stats.mtime.toISOString(), ...extra });
  }
  items.sort((a, b) => a.file.localeCompare(b.file));
  writeJson(INDEX, { schemaVersion: 1, generatedAt: new Date().toISOString(), root: EXAMS, items });
  return items;
}
function summary(items) {
  const bySubject = {}; const byGrade = {}; const byYear = {}; const bySource = {}; const byType = {};
  for (const it of items) { bySubject[it.subject] = (bySubject[it.subject] ?? 0) + 1; if (it.grade) byGrade[it.grade] = (byGrade[it.grade] ?? 0) + 1; if (it.year) byYear[it.year] = (byYear[it.year] ?? 0) + 1; bySource[it.source] = (bySource[it.source] ?? 0) + 1; byType[it.type] = (byType[it.type] ?? 0) + 1; }
  return { items: items.length, bySubject, byGrade, byYear, bySource, byType };
}
function copyInto(file, destDir, name) {
  fs.mkdirSync(destDir, { recursive: true }); let target = path.join(destDir, safeName(name));
  const ext = path.extname(target); const stem = target.slice(0, target.length - ext.length); let n = 1;
  while (fs.existsSync(target)) { target = `${stem}-${n}${ext}`; n += 1; }
  fs.copyFileSync(file, target); return target;
}

if (action === 'selfcheck') {
  const idx = readJson(INDEX, null); const src = loadSources();
  emit(ok({ root: EXAMS, indexed: !!idx, items: idx?.items?.length ?? 0, sources: src.sources.length,
    note: src.sources.length ? `已配置 ${src.sources.length} 个公开来源；试卷仅限公开页面/直链与个人学习使用，不二次分发。` : '默认不内置任何试卷来源；请用 sources --add 配置公开 URL，或 add 导入本地公开/自有试卷。' }));
} else if (action === 'reindex') {
  const items = buildIndex(); emit(ok({ file: INDEX, ...summary(items) }));
} else if (action === 'stats') {
  let idx = readJson(INDEX, null); if (!idx) { buildIndex(); idx = readJson(INDEX); }
  emit(ok({ file: INDEX, generatedAt: idx.generatedAt ?? null, ...summary(idx.items ?? []) }));
} else if (action === 'sources') {
  const s = loadSources();
  if (flags.add) {
    if (!flags.url || !/^https?:\/\//i.test(String(flags.url))) emit(fail('BAD_URL', '--add 需要同时提供公开的 http(s) --url'));
    const id = safeName(flags.id ?? (flags.add !== true ? flags.add : `src-${Date.now()}`)).toLowerCase();
    if (s.sources.some((x) => x.id === id)) emit(fail('DUPLICATE_SOURCE', `来源 id 已存在：${id}`));
    s.sources.push({ id, name: String(flags.name ?? id), url: String(flags.url), subject: flags.subject ? String(flags.subject) : 'unknown', grade: flags.grade ? Number(flags.grade) : null, year: flags.year ? Number(flags.year) : null, type: flags.type ? String(flags.type) : 'other', enabled: true });
    writeJson(SOURCES, s); emit(ok({ file: SOURCES, added: id, sources: s.sources }));
  } else emit(ok({ file: SOURCES, note: s.note ?? '', sources: s.sources }));
} else if (action === 'add' || action === 'import') {
  const file = flags.in; if (!file) emit(fail('BAD_INPUT', '缺少 --in（本地试卷文件）'));
  if (!fs.existsSync(file)) emit(fail('FILE_NOT_FOUND', `文件不存在：${file}`));
  if (!ALLOWED.has(path.extname(file).toLowerCase())) emit(fail('UNSUPPORTED_FORMAT', '支持 pdf/docx/doc/zip/md/txt/json/jsonl'));
  const dest = copyInto(path.resolve(String(file)), EXAMS, flags.name ? String(flags.name) : path.basename(file));
  const items = buildIndex(); const rel = path.relative(EXAMS, dest).replace(/\\/g, '/');
  emit(ok({ added: rel, file: dest, index: INDEX, ...summary(items) }));
} else if (action === 'crawl') {
  ensure(); const s = loadSources(); const id = String(flags.source ?? '');
  const src = s.sources.find((x) => x.id === id); if (!src) emit(fail('NO_SOURCE', `未配置来源：${id || '(空)'}`, '先运行 edu exam sources --add <id> --url https://...'));
  const srcExt = path.extname(new URL(src.url).pathname).toLowerCase();
  if (ALLOWED.has(srcExt)) {
    const base = src.name || decodeURIComponent(path.basename(new URL(src.url).pathname)) || id;
    const item = { title: base, url: src.url, ext: srcExt, ...detect(`${base} ${src.id} ${src.subject ?? ''}`) };
    if (src.subject && src.subject !== 'unknown') item.subject = src.subject;
    if (src.grade) item.grade = src.grade;
    if (src.year) item.year = src.year;
    if (src.type && src.type !== 'other') item.type = src.type;
    const file = path.join(CRAWL, `${safeName(id)}.json`); writeJson(file, { sourceId: id, sourceUrl: src.url, crawledAt: new Date().toISOString(), items: [item] });
    emit(ok({ source: id, candidates: 1, file, direct: true }));
  } else {
    try {
      const res = await fetch(src.url, { headers: { 'user-agent': 'education-cli/1.0 (local study; public pages only)' }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
      if (!res.ok) emit(fail('HTTP_ERROR', `抓取失败：HTTP ${res.status}`));
      const html = await res.text(); const out = []; const seen = new Set();
      const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi; let m;
      while ((m = re.exec(html))) {
        let href = m[1].replace(/&amp;/g, '&'); const title = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (/^(javascript:|mailto:|#)/i.test(href)) continue;
        let url; try { url = new URL(href, src.url).toString(); } catch { continue; }
        if (!/^https?:\/\//i.test(url)) continue;
        const ext = path.extname(new URL(url).pathname).toLowerCase();
        if (!ALLOWED.has(ext)) continue;
        if (seen.has(url)) continue; seen.add(url);
        out.push({ title: title || decodeURIComponent(path.basename(new URL(url).pathname)) || '未命名', url, ext, ...detect(title + ' ' + url) });
      }
      const file = path.join(CRAWL, `${safeName(id)}.json`); writeJson(file, { sourceId: id, sourceUrl: src.url, crawledAt: new Date().toISOString(), items: out });
      emit(ok({ source: id, candidates: out.length, file }, out.length ? [] : [{ code: 'NO_LINKS', message: '页面没有识别到可直接下载的试卷/文档链接；页面可能需要登录、付费或由 JavaScript 动态渲染，本模块不绕过' }]));
    } catch (e) { emit(fail('FETCH_FAILED', String(e.message ?? e))); }
  }
} else if (action === 'download') {
  ensure(); const id = String(flags.source ?? ''); if (!id) emit(fail('BAD_INPUT', '缺少 --source'));
  const listFile = flags.in ? path.resolve(String(flags.in)) : path.join(CRAWL, `${safeName(id)}.json`);
  if (!fs.existsSync(listFile)) emit(fail('NO_CRAWL', `没有抓取结果：${listFile}`, '先运行 edu exam crawl --source <id>'));
  const list = readJson(listFile, { items: [] }); const limit = Math.max(1, Math.min(100, Number(flags.limit ?? 20) || 20));
  const okItems = []; const failed = []; const existing = []; let n = 0;
  for (const item of list.items ?? []) {
    if (n >= limit) break; const ext = path.extname(new URL(item.url).pathname).toLowerCase(); if (!ALLOWED.has(ext)) continue;
    try {
      const res = await fetch(item.url, { headers: { 'user-agent': 'education-cli/1.0 (local study; public pages only)' }, redirect: 'follow', signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`); const buf = Buffer.from(await res.arrayBuffer());
      const urlName = decodeURIComponent(path.basename(new URL(item.url).pathname)) || safeName(item.title);
      const baseName = item.title ? safeName(item.title) : urlName;
      const name = baseName.toLowerCase().endsWith(ext) ? baseName : `${baseName}${ext}`;
      const dir = path.join(EXAMS, safeName(id)); fs.mkdirSync(dir, { recursive: true }); let target = path.join(dir, safeName(name));
      if (fs.existsSync(target) && fs.statSync(target).size === buf.length) { existing.push(path.relative(EXAMS, target).replace(/\\/g, '/')); continue; }
      const stem = target.slice(0, target.length - ext.length); let k = 1; while (fs.existsSync(target)) { target = `${stem}-${k}${ext}`; k += 1; }
      fs.writeFileSync(target, buf); okItems.push({ title: item.title, file: path.relative(EXAMS, target).replace(/\\/g, '/'), bytes: buf.length }); n += 1;
    } catch (e) { failed.push({ url: item.url, error: String(e.message ?? e) }); }
  }
  const items = buildIndex();
  emit(ok({ source: id, downloaded: okItems.length, skippedExisting: existing, failed, files: okItems, ...summary(items) }, failed.length ? [{ code: 'DOWNLOAD_PARTIAL', message: `${failed.length} 个文件下载失败，已跳过` }] : []));
} else if (action === 'search' || action === 'list') {
  ensure(); let idx = readJson(INDEX, null); if (!idx) { buildIndex(); idx = readJson(INDEX); }
  const subject = flags.subject ? String(flags.subject).toLowerCase() : null; const grade = flags.grade ? Number(flags.grade) : null;
  const year = flags.year ? Number(flags.year) : null; const type = flags.type ? String(flags.type) : null; const q = flags.q ? String(flags.q).toLowerCase() : null;
  const limit = Math.max(1, Math.min(100, Number(flags.limit ?? 20) || 20));
  const items = (idx.items ?? []).filter((it) => (!subject || it.subject === subject) && (!grade || Number(it.grade) === grade)
    && (!year || Number(it.year) === year) && (!type || it.type === type) && (!q || `${it.title} ${it.file} ${it.subject} ${it.type}`.toLowerCase().includes(q)));
  emit(ok({ total: items.length, items: items.slice(0, limit) }));
} else emit(fail('UNKNOWN_ACTION', `未知动作：${action}`, 'selfcheck | sources | add | crawl | download | reindex | stats | search'));
