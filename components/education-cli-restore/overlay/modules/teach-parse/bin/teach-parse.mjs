#!/usr/bin/env node
// teach-parse — 教材/试卷解析：md/txt → 章节大纲 + 题卡；或导入 GitHub taxonomy 数据集。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs, emit, ok, fail, readText, writeText, writeJson, DATA_DIR, LIBRARY_DIR } from '../../../package/lib/modkit.mjs';

const action = process.argv[2] ?? 'selfcheck';
const { flags } = parseArgs(process.argv.slice(3));
const LIB = LIBRARY_DIR;
const BUILD = path.join(DATA_DIR, 'scripts', 'build-library.mjs');

function parseText(text, source) {
  const chapters = []; const items = [];
  let cur = { id: 'ch0', title: path.basename(source), level: 0, lineStart: 1 };
  chapters.push(cur);
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const id = `ch${chapters.length}`;
      cur = { id, title: h[2].trim(), level: h[1].length, lineStart: i + 1 };
      chapters.push(cur); return;
    }
    const q = /^\s*(?:例|题目)?\s*(\d{1,3})[.、)]\s*(.+)$/.exec(line);
    if (q && q[2].length >= 6 && !/^\d+\.\d+/.test(line.trim())) {
      items.push({ id: `p_${items.length + 1}`, kp: `parsed.${chapters[0].id}.${cur.id}`, kpName: cur.title, chapter: cur.title,
        subject: 'parsed', grade: flags.grade ? Number(flags.grade) : 0, difficulty: 'basic', type: 'short',
        stem: q[2].trim(), answer: '', explain: '', source: `${path.basename(source)}:${i + 1}` });
      return;
    }
    const ans = /^\s*(?:答案|答)\s*[:：]\s*(.+)$/.exec(line);
    if (ans && items.length) { items[items.length - 1].answer = ans[1].trim(); return; }
    const ex = /^\s*(?:解析|说明)\s*[:：]\s*(.+)$/.exec(line);
    if (ex && items.length) items[items.length - 1].explain = ex[1].trim();
  });
  return { chapters, items };
}

if (action === 'selfcheck') {
  const itemsFile = path.join(LIB, 'items.jsonl');
  let count = 0;
  if (fs.existsSync(itemsFile)) count = readText(itemsFile).split('\n').filter(Boolean).length;
  emit(ok({ library: fs.existsSync(itemsFile), items: count, inputFormats: ['md', 'txt', 'markdown'], pdf: 'PDF 请先运行 tpl ocr 转成 Markdown/文本，本模块不直接解析 PDF', buildScript: fs.existsSync(BUILD) }));
} else if (action === 'parse') {
  const file = flags.in;
  if (!file) emit(fail('BAD_INPUT', '缺少 --in（教材/试卷 .md 或 .txt）'));
  if (!fs.existsSync(file)) emit(fail('FILE_NOT_FOUND', `文件不存在：${file}`));
  const ext = path.extname(file).toLowerCase();
  if (!['.md', '.txt', '.markdown'].includes(ext)) emit(fail('UNSUPPORTED_FORMAT', `暂不支持 ${ext}；PDF 请先用 tpl ocr 转成 Markdown/文本`));
  const outDir = flags.out ? path.resolve(String(flags.out)) : path.join(LIB, 'parsed', path.basename(file, ext));
  const { chapters, items } = parseText(readText(file), file);
  writeJson(path.join(outDir, 'outline.json'), { source: file, chapters });
  writeText(path.join(outDir, 'items.jsonl'), items.map((i) => JSON.stringify(i)).join('\n') + (items.length ? '\n' : ''));
  emit(ok({ source: file, chapters: chapters.length, items: items.length, outDir },
    items.length ? [] : [{ code: 'NO_ITEMS', message: '未识别到编号题目，仅生成章节大纲' }]));
} else if (action === 'import-taxonomy') {
  if (!fs.existsSync(BUILD)) emit(fail('NO_BUILD_SCRIPT', `建库脚本不存在：${BUILD}`));
  const r = spawnSync(process.execPath, [BUILD], { encoding: 'utf8', timeout: 180000, windowsHide: true, cwd: path.dirname(path.dirname(BUILD)) });
  if (r.status !== 0) emit(fail('IMPORT_FAILED', (r.stderr || r.stdout || '').slice(0, 800)));
  emit(ok({ imported: true, stdout: (r.stdout || '').trim().slice(0, 1500) }));
} else emit(fail('UNKNOWN_ACTION', `未知动作：${action}`, 'selfcheck | parse | import-taxonomy'));
