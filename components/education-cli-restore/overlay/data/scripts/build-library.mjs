#!/usr/bin/env node
// build-library.mjs — 把 GitHub 开源知识图谱 cn-math-taxonomy 转成教育 CLI 的标准数据格式。
// 数据许可：CC BY-NC 4.0（个人学习/教学/研究可用并署名，商业用途需另行授权）。
// 用法：node data/scripts/build-library.mjs [--max N] [--grades 7-9]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = path.join(ROOT, 'data');
const SRC = process.env.EDU_TAXONOMY_DIR ? path.resolve(process.env.EDU_TAXONOMY_DIR) : path.join(DATA, 'resources', 'cn-math-taxonomy');
const OUT = process.env.EDU_LIBRARY_DIR ? path.resolve(process.env.EDU_LIBRARY_DIR) : path.join(DATA, 'library');
fs.mkdirSync(OUT, { recursive: true });

const read = (f) => JSON.parse(fs.readFileSync(path.join(SRC, 'data', f), 'utf8').replace(/^\uFEFF/, ''));
const topics = read('topics.json');
const deps = read('dependencies.json');
const questions = read('questions.json');
const sourceFile = path.join(SRC, 'SOURCE.json');
const source = fs.existsSync(sourceFile) ? JSON.parse(fs.readFileSync(sourceFile, 'utf8').replace(/^\uFEFF/, '')) : {};

const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const max = arg('--max') ? Number(arg('--max')) : Infinity;
const gradeRange = arg('--grades');
const [minGrade, maxGrade] = gradeRange ? gradeRange.split('-').map(Number) : [0, 99];

const normSubject = (t) => {
  const raw = t.subject && t.subject !== 'undefined' ? String(t.subject) : 'math';
  return raw === 'morality' ? 'civics' : raw.replace('_', '-');
};
const withinGrades = (t) => Number(t.grade) >= minGrade && Number(t.grade) <= maxGrade;
const selectedTopics = topics.filter(withinGrades);
const byId = new Map(selectedTopics.map((t) => [t.id, t]));

// 1) 题卡：一行一题，字段与教育 CLI 统一格式对齐。
const items = [];
let seq = 0;
for (const q of questions) {
  const t = byId.get(q.topicId);
  if (!t || items.length >= max) continue;
  if (!q.prompt || q.answer === undefined || q.answer === null || q.answer === '') continue;
  seq += 1;
  items.push({
    id: q.id ?? `item_${seq}`,
    kp: q.topicId,
    kpName: t.name,
    chapter: t.chapter,
    grade: Number(t.grade),
    semester: t.semester ?? '',
    subject: normSubject(t),
    domain: t.domain ?? '',
    difficulty: q.difficulty ?? 'basic',
    type: q.type ?? 'short',
    stem: q.prompt,
    answer: String(q.answer),
    explain: q.explanation ?? '',
    verify: q.verify ?? '',
    source: `cn-math-taxonomy:${q.id ?? q.topicId}`,
  });
}
// 知识点自带的诊断题（若题库里没有同题）
const stems = new Set(items.map((i) => i.stem));
for (const t of selectedTopics) {
  if (items.length >= max) break;
  const dq = t.diagnostic_question;
  if (!dq || !dq.question || dq.answer === undefined || stems.has(dq.question)) continue;
  stems.add(dq.question);
  items.push({ id: `${t.id}_diag`, kp: t.id, kpName: t.name, chapter: t.chapter, grade: Number(t.grade),
    semester: t.semester ?? '', subject: normSubject(t), domain: t.domain ?? '', difficulty: 'basic', type: 'short',
    stem: dq.question, answer: String(dq.answer), explain: '', verify: '', source: `cn-math-taxonomy:${t.id}:diagnostic` });
}

const w = (f, text) => fs.writeFileSync(path.join(OUT, f), text, 'utf8');
w('items.jsonl', items.map((i) => JSON.stringify(i)).join('\n') + '\n');

// 2) 知识点图谱
const nodes = selectedTopics.map((t) => ({
  id: t.id, name: t.name, subject: normSubject(t), domain: t.domain ?? '', grade: Number(t.grade),
  semester: t.semester ?? '', chapter: t.chapter, type: t.type, description: t.description ?? '',
  mastery: t.mastery_criteria ?? [], standards: (t.standards ?? []).map((s) => s.id),
}));
const edges = deps.filter((d) => byId.has(d.topicId) && byId.has(d.prerequisiteId))
  .map((d) => ({ from: d.prerequisiteId, to: d.topicId, strength: d.strength ?? 'hard', reason: d.reason ?? '' }));
const order = [...nodes].sort((a, b) => a.grade - b.grade || a.id.localeCompare(b.id)).map((n) => n.id);
w('graph.json', JSON.stringify({ schemaVersion: 1, nodes, edges, topoHint: order }, null, 2) + '\n');

// 3) 章节大纲
const chapters = [];
const chMap = new Map();
for (const t of selectedTopics) {
  const subject = normSubject(t);
  const key = `${subject}|${t.grade}|${t.semester ?? ''}|${t.chapter}`;
  if (!chMap.has(key)) {
    const rec = { key, subject, grade: Number(t.grade), semester: t.semester ?? '', chapter: t.chapter, topics: [], items: 0 };
    chMap.set(key, rec); chapters.push(rec);
  }
  chMap.get(key).topics.push({ id: t.id, name: t.name, domain: t.domain ?? '' });
}
const itemCount = new Map();
for (const it of items) {
  const key = `${it.subject}|${it.grade}|${it.semester ?? ''}|${it.chapter}`;
  itemCount.set(key, (itemCount.get(key) ?? 0) + 1);
}
for (const c of chapters) c.items = itemCount.get(c.key) ?? 0;
w('outline.json', JSON.stringify({ schemaVersion: 1, chapters }, null, 2) + '\n');

// 4) 统计
const bump = (obj, key, n = 1) => { obj[key] = (obj[key] ?? 0) + n; };
const bySubject = {}; const byGrade = {}; const byDomain = {}; const byGradeItems = {};
for (const t of selectedTopics) { const s = normSubject(t); bump(bySubject, s); bump(byGrade, t.grade); bump(byDomain, t.subject && t.subject !== 'undefined' ? `${s}:${t.domain ?? ''}` : t.domain ?? ''); }
for (const it of items) bump(byGradeItems, it.grade);
const byDiff = {}; const byType = {};
for (const it of items) { bump(byDiff, it.difficulty); bump(byType, it.type); }
const stats = { nodes: nodes.length, edges: edges.length, items: items.length, chapters: chapters.length,
  bySubject, byGrade, byGradeItems, byDomain, byDifficulty: byDiff, byType,
  hardEdges: edges.filter((e) => e.strength === 'hard').length, softEdges: edges.filter((e) => e.strength === 'soft').length };
w('stats.json', JSON.stringify(stats, null, 2) + '\n');
w('meta.json', JSON.stringify({ builtAt: new Date().toISOString(),
  source: 'cn-math-taxonomy (https://github.com/xiaoyang111222/cn-math-taxonomy)',
  commit: source.commit ?? null, license: 'CC BY-NC 4.0',
  licenseNote: '个人学习、教学、研究免费使用并署名；商业使用需另行授权。题库为上游 AI 生成初稿，未经教师审核，教学前需抽样核对。',
  ...stats }, null, 2) + '\n');

console.log(JSON.stringify({ ok: true, out: OUT, ...stats }, null, 2));
