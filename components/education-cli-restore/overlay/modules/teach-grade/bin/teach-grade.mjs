#!/usr/bin/env node
// teach-grade — 客观题/短答批改与错题归因：知识点正确率 → 最薄弱 3 点 → 先补前置 → 下一步。
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, emit, ok, fail, readText, readJson, writeText, LIBRARY_DIR } from '../../../package/lib/modkit.mjs';

const action = process.argv[2] ?? 'selfcheck';
const { flags } = parseArgs(process.argv.slice(3));
const LIB = LIBRARY_DIR;
const ITEMS = path.join(LIB, 'items.jsonl');
const GRAPH = path.join(LIB, 'graph.json');

function loadItems() { return fs.existsSync(ITEMS) ? readText(ITEMS).split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : []; }
function norm(s) {
  return String(s ?? '').replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/\s+/g, '').toLowerCase().replace(/[。．.，,；;：:、（）()\[\]【】]/g, '');
}
function sameAnswer(expected, given) {
  const a = norm(expected); const b = norm(given);
  if (!a || !b) return null;
  if (a === b) return true;
  const na = Number(a.replace(/[%％]/g, '')); const nb = Number(b.replace(/[%％]/g, ''));
  if (Number.isFinite(na) && Number.isFinite(nb) && a.includes('%') === b.includes('%')) return Math.abs(na - nb) < 1e-9;
  return false;
}

if (action === 'selfcheck') {
  emit(ok({ itemsFile: ITEMS, ready: fs.existsSync(ITEMS), graph: fs.existsSync(GRAPH),
    accepts: 'answers.json: [{id, studentAnswer}] 或 [{id, kp, correct}]；可用 --out 指定报告路径' }));
} else if (action === 'grade') {
  const file = flags.in;
  if (!file) emit(fail('BAD_INPUT', '缺少 --in（answers.json）'));
  if (!fs.existsSync(file)) emit(fail('FILE_NOT_FOUND', `文件不存在：${file}`));
  const raw = readJson(file, null);
  if (!raw) emit(fail('BAD_INPUT', `无法读取 JSON：${file}`));
  const answers = Array.isArray(raw) ? raw : (raw.answers ?? []);
  if (!answers.length) emit(fail('BAD_INPUT', 'answers 为空'));
  const items = loadItems();
  const byId = new Map(items.map((i) => [i.id, i]));
  const graph = readJson(GRAPH, { nodes: [], edges: [] });
  const nodeName = new Map((graph.nodes ?? []).map((n) => [n.id, n.name]));
  const prereqs = new Map();
  for (const e of graph.edges ?? []) { if (!prereqs.has(e.to)) prereqs.set(e.to, []); prereqs.get(e.to).push({ id: e.from, strength: e.strength, reason: e.reason }); }
  const byKp = new Map(); let autoGraded = 0; let unresolved = 0;
  for (const a of answers) {
    const it = a.id ? byId.get(String(a.id)) : null;
    const kp = a.kp ?? a.topicId ?? it?.kp ?? 'unknown';
    const name = a.kpName ?? it?.kpName ?? nodeName.get(kp) ?? kp;
    if (!byKp.has(kp)) byKp.set(kp, { kp, name, total: 0, correct: 0, wrongIds: [] });
    const rec = byKp.get(kp); rec.total += 1;
    let correct = a.correct;
    if (typeof correct !== 'boolean') {
      const given = a.studentAnswer ?? a.response ?? a.answer ?? a.userAnswer;
      if (given === undefined || given === null || given === '') { correct = false; unresolved += 1; }
      else if (it) { const r = sameAnswer(it.answer, given); correct = r === true; if (r === null) unresolved += 1; else autoGraded += 1; }
      else { correct = false; unresolved += 1; }
    }
    if (correct) rec.correct += 1; else rec.wrongIds.push(a.id ?? null);
  }
  const rows = [...byKp.values()].map((r) => ({ ...r, accuracy: r.total ? r.correct / r.total : 0 }))
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total || a.kp.localeCompare(b.kp));
  const weakest = rows.slice(0, 3).map((r) => {
    const pre = (prereqs.get(r.kp) ?? []).slice().sort((a, b) => (a.strength === 'hard' ? -1 : 0) - (b.strength === 'hard' ? -1 : 0));
    const first = pre[0] ?? null;
    const sameKp = items.filter((it) => it.kp === r.kp);
    const next = sameKp.filter((it) => ['basic', 'standard'].includes(it.difficulty)).slice(0, 3).map((it) => ({ id: it.id, stem: it.stem, answer: it.answer }));
    const example = sameKp[0] ?? null;
    return { ...r, prerequisites: pre.slice(0, 3), recommendedPrereq: first ? { id: first.id, name: nodeName.get(first.id) ?? first.id, strength: first.strength } : null,
      example: example ? { id: example.id, stem: example.stem, answer: example.answer, explain: example.explain ?? '' } : null, nextItems: next };
  });
  const totalCorrect = answers.reduce((n, a, i) => n + 0, 0);
  const correctCount = rows.reduce((n, r) => n + r.correct, 0);
  const lines = ['# 批改报告', '', `> 作答 ${answers.length} 题｜正确 ${correctCount} 题｜正确率 ${(correctCount / answers.length * 100).toFixed(1)}%｜自动判分 ${autoGraded} 题${unresolved ? `｜未能自动判定 ${unresolved} 题` : ''}`, '',
    '## 知识点正确率', '', '| 知识点 | 正确/总数 | 正确率 |', '|---|---:|---:|'];
  for (const r of rows) lines.push(`| ${r.name}（${r.kp}） | ${r.correct}/${r.total} | ${(r.accuracy * 100).toFixed(0)}% |`);
  lines.push('', '## 最薄弱 3 个知识点', '');
  weakest.forEach((r, i) => {
    lines.push(`### ${i + 1}. ${r.name}（正确率 ${(r.accuracy * 100).toFixed(0)}%）`);
    if (r.recommendedPrereq) lines.push(`- **先补前置**：${r.recommendedPrereq.name}（${r.recommendedPrereq.id}，${r.recommendedPrereq.strength === 'hard' ? '硬先修' : '软先修'}）`);
    else lines.push('- **先补前置**：无显式前置，回看定义与例题。');
    if (r.example) lines.push(`- 例题：${r.example.stem}`, `- 答案：${r.example.answer}${r.example.explain ? `（${r.example.explain}）` : ''}`);
    if (r.nextItems.length) lines.push(`- 下一步：先做 3 道基础档（${r.nextItems.map((x) => x.id).join('、')}），再做本知识点 1 道挑战题。`);
    lines.push('');
  });
  const out = flags.out ? path.resolve(String(flags.out)) : path.join(LIB, 'reports', `report-${Date.now()}.md`);
  writeText(out, lines.join('\n'));
  emit(ok({ out, answers: answers.length, correct: correctCount, accuracy: Number((correctCount / answers.length).toFixed(4)), autoGraded, unresolved, kpCount: rows.length,
    weakest: weakest.map((r) => ({ kp: r.kp, name: r.name, accuracy: Number(r.accuracy.toFixed(2)), recommendedPrereq: r.recommendedPrereq })) },
    unresolved ? [{ code: 'UNRESOLVED_ANSWERS', message: `${unresolved} 题缺少学生答案或无法匹配题号，已按未答处理` }] : []));
} else emit(fail('UNKNOWN_ACTION', `未知动作：${action}`, 'selfcheck | grade'));
