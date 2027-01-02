#!/usr/bin/env node
// teach-quiz — 本地题库分层出题、整卷组卷、检索与章节大纲（数据来自 cn-math-taxonomy）。
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, emit, ok, fail, readText, readJson, writeText, LIBRARY_DIR } from '../../../package/lib/modkit.mjs';

const action = process.argv[2] ?? 'selfcheck';
const { flags } = parseArgs(process.argv.slice(3));
const LIB = LIBRARY_DIR;
const ITEMS = path.join(LIB, 'items.jsonl');
const OUTLINE = path.join(LIB, 'outline.json');

const SUBJECT_NAMES = {
  math: '数学', english: '英语', chinese: '语文', physics: '物理', chemistry: '化学', biology: '生物',
  history: '历史', geography: '地理', science: '科学', civics: '道德与法治', politics: '思想政治',
  'ai-literacy': '人工智能素养', coding: '编程', parsed: '解析资料',
};
const SUBJECT_ALIASES = { '道法': 'civics', '道德与法治': 'civics', '政治': 'politics', '思想政治': 'politics', 'ai': 'ai-literacy', 'ai素养': 'ai-literacy', '信息技术': 'coding' };
function normSubject(value) {
  const s = String(value ?? '').trim().toLowerCase();
  if (!s) return 'math';
  if (s === 'all') return 'all';
  return SUBJECT_ALIASES[s] ?? (SUBJECT_NAMES[s] ? s : null);
}
function loadItems() {
  if (!fs.existsSync(ITEMS)) return [];
  return readText(ITEMS).split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
}
function tierOf(d) {
  if (['basic', 'standard', '简单', '基础'].includes(d)) return '基础';
  if (['challenge', '易错', '较难'].includes(d)) return '易错';
  return '提高';
}
function filterPool(items, opts) {
  return items.filter((i) => (!opts.grade || Number(i.grade) === Number(opts.grade))
    && (!opts.subject || opts.subject === 'all' || i.subject === opts.subject)
    && (!opts.chapter || String(i.chapter ?? '').includes(String(opts.chapter)))
    && (!opts.kp || i.kp === String(opts.kp))
    && (!opts.q || `${i.stem} ${i.kpName} ${i.chapter} ${i.explain ?? ''}`.toLowerCase().includes(String(opts.q).toLowerCase())));
}
function pick(items, count) {
  const queues = { 基础: [], 提高: [], 易错: [] };
  for (const it of items) queues[tierOf(it.difficulty)].push(it);
  for (const k of Object.keys(queues)) queues[k].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const picked = []; const stems = new Set();
  while (picked.length < count) {
    let progressed = false;
    for (const k of Object.keys(queues)) {
      while (queues[k].length) {
        const it = queues[k].shift();
        if (stems.has(it.stem)) continue;
        stems.add(it.stem); picked.push(it); progressed = true; break;
      }
      if (picked.length >= count) break;
    }
    if (!progressed) break;
  }
  return picked;
}
function subjectLabel(s) { return s === 'all' ? '全学科' : (SUBJECT_NAMES[s] ?? s); }

if (action === 'selfcheck') {
  const items = loadItems();
  emit(ok({ itemsFile: ITEMS, items: items.length, subjects: [...new Set(items.map((i) => i.subject))].sort(),
    grades: [...new Set(items.map((i) => Number(i.grade)))].sort((a, b) => a - b) }));
} else if (action === 'practice' || action === 'generate') {
  const items = loadItems();
  if (!items.length) emit(fail('NO_LIBRARY', '题库为空', '先运行 edu parse import-taxonomy 或 node data/scripts/build-library.mjs'));
  const subject = normSubject(flags.subject ?? 'math');
  if (!subject) emit(fail('BAD_SUBJECT', `未知学科：${flags.subject}`, `可用：${Object.keys(SUBJECT_NAMES).join(' / ')} / all`));
  const grade = flags.grade ? Number(flags.grade) : null;
  const chapter = flags.chapter ? String(flags.chapter) : null;
  const kp = flags.kp ? String(flags.kp) : null;
  const pool = filterPool(items, { subject, grade, chapter, kp });
  if (!pool.length) emit(fail('NO_MATCH', `该条件下没有题目（学科 ${subject}，年级 ${grade ?? '不限'}）`, '换 --subject / --grade / --chapter / --kp 后重试'));
  const count = Math.max(1, Math.min(200, Number(flags.count ?? 10) || 10));
  const final = pick(pool, count);
  const grouped = { 基础: [], 提高: [], 易错: [] };
  for (const it of final) grouped[tierOf(it.difficulty)].push(it);
  const title = flags.title ?? `分层练习（${subjectLabel(subject)}｜${grade ? grade + ' 年级 ' : ''}${chapter ?? '全部章节'}）`;
  const lines = [`# ${title}`, '', `> 题量 ${final.length}｜数据来源 cn-math-taxonomy（CC BY-NC 4.0，AI 初稿需教师核对）｜生成 ${new Date().toLocaleString('zh-CN')}`, ''];
  let n = 0;
  for (const tier of ['基础', '提高', '易错']) {
    if (!grouped[tier].length) continue;
    lines.push(`## ${tier}（${grouped[tier].length} 题）`, '');
    for (const it of grouped[tier]) { n += 1; lines.push(`${n}. 【${it.kpName}｜${it.chapter ?? ''}】${it.stem}`, ''); }
  }
  lines.push('---', '', '## 参考答案与解析', '');
  n = 0;
  for (const tier of ['基础', '提高', '易错']) {
    if (!grouped[tier].length) continue;
    lines.push(`### ${tier}`, '');
    for (const it of grouped[tier]) { n += 1; lines.push(`${n}. **答案**：${it.answer}　**解析**：${it.explain || '（原题无解析）'}　\`${it.kp}\` ${it.source}`); }
    lines.push('');
  }
  const out = flags.out ? path.resolve(String(flags.out)) : path.join(LIB, 'quiz', `quiz-${Date.now()}.md`);
  writeText(out, lines.join('\n'));
  writeText(out.replace(/\.md$/, '.jsonl'), final.map((i) => JSON.stringify(i)).join('\n') + '\n');
  emit(ok({ out, count: final.length, requested: count, subject, grade, tiers: { 基础: grouped.基础.length, 提高: grouped.提高.length, 易错: grouped.易错.length } },
    final.length < count ? [{ code: 'FEWER_THAN_REQUESTED', message: `符合条件的去重题目只够 ${final.length}/${count} 题` }] : []));
} else if (action === 'paper') {
  const items = loadItems();
  if (!items.length) emit(fail('NO_LIBRARY', '题库为空', '先重建题库'));
  const subject = normSubject(flags.subject ?? 'math');
  if (!subject) emit(fail('BAD_SUBJECT', `未知学科：${flags.subject}`, `可用：${Object.keys(SUBJECT_NAMES).join(' / ')} / all`));
  const grade = flags.grade ? Number(flags.grade) : null;
  const pool = filterPool(items, { subject, grade, chapter: flags.chapter ? String(flags.chapter) : null, kp: flags.kp ? String(flags.kp) : null });
  if (!pool.length) emit(fail('NO_MATCH', `该条件下没有题目（学科 ${subject}）`, '换 --subject / --grade'));
  const count = Math.max(1, Math.min(200, Number(flags.count ?? 20) || 20));
  const final = pick(pool, count);
  const kinds = [['choices', '一、选择题'], ['numeric', '二、填空题'], ['written', '三、解答题']];
  const groups = { choices: [], numeric: [], written: [] };
  for (const it of final) groups[it.type === 'choice' ? 'choices' : (it.type === 'numeric' ? 'numeric' : 'written')].push(it);
  const title = flags.title ?? `${grade ? grade + ' 年级 ' : ''}${subjectLabel(subject)}整卷练习`;
  const lines = [`# ${title}`, '', `> 共 ${final.length} 题｜数据来源 cn-math-taxonomy（CC BY-NC 4.0）｜生成 ${new Date().toLocaleString('zh-CN')}`, ''];
  let n = 0;
  for (const [key, label] of kinds) {
    if (!groups[key].length) continue;
    lines.push(`## ${label}（${groups[key].length} 题）`, '');
    groups[key].forEach((it) => { n += 1; lines.push(`${n}. 【${it.kpName}】${it.stem}`, ''); });
  }
  lines.push('---', '', '## 参考答案', '');
  n = 0;
  for (const [key, label] of kinds) {
    if (!groups[key].length) continue;
    lines.push(`### ${label}`, '');
    groups[key].forEach((it) => { n += 1; lines.push(`${n}. ${it.answer}　${it.explain ? '解析：' + it.explain : ''}`); });
    lines.push('');
  }
  const out = flags.out ? path.resolve(String(flags.out)) : path.join(LIB, 'quiz', `paper-${Date.now()}.md`);
  writeText(out, lines.join('\n'));
  writeText(out.replace(/\.md$/, '.jsonl'), final.map((i) => JSON.stringify(i)).join('\n') + '\n');
  emit(ok({ out, count: final.length, subject, grade, sections: { 选择题: groups.choices.length, 填空题: groups.numeric.length, 解答题: groups.written.length } },
    final.length < count ? [{ code: 'FEWER_THAN_REQUESTED', message: `只凑到 ${final.length}/${count} 题` }] : []));
} else if (action === 'search') {
  const items = loadItems();
  if (!items.length) emit(fail('NO_LIBRARY', '题库为空', '先重建题库'));
  if (!flags.q) emit(fail('BAD_INPUT', '缺少 --q 检索词'));
  const subject = flags.subject ? normSubject(flags.subject) : 'all';
  if (!subject) emit(fail('BAD_SUBJECT', `未知学科：${flags.subject}`));
  const grade = flags.grade ? Number(flags.grade) : null;
  const limit = Math.max(1, Math.min(100, Number(flags.limit ?? 10) || 10));
  const hits = filterPool(items, { subject, grade, chapter: null, kp: flags.kp ? String(flags.kp) : null, q: flags.q });
  emit(ok({ query: String(flags.q), subject, grade, total: hits.length, results: hits.slice(0, limit).map((i) => ({ id: i.id, kp: i.kp, kpName: i.kpName, subject: i.subject, grade: i.grade, chapter: i.chapter, difficulty: i.difficulty, type: i.type, stem: i.stem, answer: i.answer, source: i.source })) }));
} else if (action === 'outline') {
  const outline = readJson(OUTLINE, null);
  if (!outline) emit(fail('NO_OUTLINE', '大纲不存在', '先重建题库'));
  const subject = flags.subject ? normSubject(flags.subject) : 'all';
  if (!subject) emit(fail('BAD_SUBJECT', `未知学科：${flags.subject}`));
  const grade = flags.grade ? Number(flags.grade) : null;
  const limit = Math.max(1, Math.min(500, Number(flags.limit ?? 50) || 50));
  const chapters = outline.chapters.filter((c) => (subject === 'all' || c.subject === subject) && (!grade || Number(c.grade) === grade));
  emit(ok({ subject, grade, total: chapters.length, chapters: chapters.slice(0, limit).map((c) => ({ subject: c.subject, grade: c.grade, semester: c.semester, chapter: c.chapter, topics: c.topics, items: c.items })) }));
} else if (action === 'stats') {
  const items = loadItems();
  const bySubject = {}; const byGrade = {}; const byDifficulty = {};
  for (const it of items) { bySubject[it.subject] = (bySubject[it.subject] ?? 0) + 1; byGrade[it.grade] = (byGrade[it.grade] ?? 0) + 1; byDifficulty[it.difficulty] = (byDifficulty[it.difficulty] ?? 0) + 1; }
  emit(ok({ items: items.length, bySubject, byGrade, byDifficulty }));
} else emit(fail('UNKNOWN_ACTION', `未知动作：${action}`, 'selfcheck | practice | paper | search | outline | stats'));
