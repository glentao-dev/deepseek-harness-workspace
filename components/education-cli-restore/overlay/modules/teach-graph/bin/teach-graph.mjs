#!/usr/bin/env node
// teach-graph — 知识点先修图：统计、先修链查询、列表、从题卡重建。
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, emit, ok, fail, readText, readJson, writeJson, LIBRARY_DIR } from '../../../package/lib/modkit.mjs';

const action = process.argv[2] ?? 'selfcheck';
const { flags } = parseArgs(process.argv.slice(3));
const LIB = LIBRARY_DIR;
const GRAPH = path.join(LIB, 'graph.json');

function loadGraph(file = GRAPH) { return readJson(file, null); }
function byIdMap(g) { return new Map(g.nodes.map((n) => [n.id, n])); }

if (action === 'selfcheck') {
  const g = loadGraph();
  emit(ok({ graph: !!g, nodes: g?.nodes?.length ?? 0, edges: g?.edges?.length ?? 0 }));
} else if (action === 'stats') {
  const file = flags.in ? path.resolve(String(flags.in)) : GRAPH;
  const g = loadGraph(file);
  if (!g) emit(fail('NO_GRAPH', `图谱不存在：${file}`, '先运行 edu parse import-taxonomy 重建'));
  const byGrade = {}; const byDomain = {}; const bySubject = {};
  for (const n of g.nodes) { byGrade[n.grade] = (byGrade[n.grade] ?? 0) + 1; byDomain[n.domain] = (byDomain[n.domain] ?? 0) + 1; bySubject[n.subject] = (bySubject[n.subject] ?? 0) + 1; }
  const targets = new Set(g.edges.map((e) => e.to));
  const roots = g.nodes.filter((n) => !targets.has(n.id)).length;
  emit(ok({ file, nodes: g.nodes.length, edges: g.edges.length, roots, byGrade, bySubject, byDomain,
    hardEdges: g.edges.filter((e) => e.strength === 'hard').length, softEdges: g.edges.filter((e) => e.strength === 'soft').length }));
} else if (action === 'deps') {
  if (!flags.id) emit(fail('BAD_INPUT', '缺少 --id（知识点 id）'));
  const g = loadGraph();
  if (!g) emit(fail('NO_GRAPH', '图谱不存在', '先重建题库'));
  const nodes = byIdMap(g);
  if (!nodes.has(String(flags.id))) emit(fail('NOT_FOUND', `知识点不存在：${flags.id}`, '用 edu graph list 或 edu graph stats 查可用 id'));
  const depth = Math.max(1, Math.min(10, Number(flags.depth ?? 2) || 2));
  const incoming = new Map();
  for (const e of g.edges) { if (!incoming.has(e.to)) incoming.set(e.to, []); incoming.get(e.to).push(e); }
  const start = nodes.get(String(flags.id));
  const levels = [{ depth: 0, nodes: [{ id: start.id, name: start.name, subject: start.subject, grade: start.grade, domain: start.domain }] }];
  const seen = new Set([start.id]); let frontier = [start.id];
  for (let d = 1; d <= depth && frontier.length; d++) {
    const nextIds = [];
    for (const id of frontier) for (const e of incoming.get(id) ?? []) if (!seen.has(e.from)) { seen.add(e.from); nextIds.push(e.from); }
    const arr = nextIds.map((id) => { const n = nodes.get(id); return { id, name: n.name, subject: n.subject, grade: n.grade, domain: n.domain }; });
    if (arr.length) levels.push({ depth: d, nodes: arr });
    frontier = nextIds;
  }
  emit(ok({ root: { id: start.id, name: start.name, subject: start.subject, grade: start.grade }, depth, count: seen.size - 1, levels,
    prerequisites: levels.slice(1).flatMap((l) => l.nodes.map((n) => ({ ...n, depth: l.depth }))) }));
} else if (action === 'list') {
  const g = loadGraph();
  if (!g) emit(fail('NO_GRAPH', '图谱不存在', '先重建题库'));
  const grade = flags.grade ? Number(flags.grade) : null;
  const subject = flags.subject ? String(flags.subject) : null;
  const limit = Math.max(1, Math.min(500, Number(flags.limit ?? 50) || 50));
  const q = flags.q ? String(flags.q).toLowerCase() : null;
  const all = g.nodes.filter((n) => (!grade || Number(n.grade) === grade) && (!subject || subject === 'all' || n.subject === subject)
    && (!q || `${n.name} ${n.id} ${n.chapter ?? ''}`.toLowerCase().includes(q)));
  emit(ok({ total: all.length, nodes: all.slice(0, limit).map((n) => ({ id: n.id, name: n.name, subject: n.subject, grade: n.grade, chapter: n.chapter, domain: n.domain })) }));
} else if (action === 'build') {
  const inFile = flags.in ? path.resolve(String(flags.in)) : path.join(LIB, 'items.jsonl');
  if (!fs.existsSync(inFile)) emit(fail('NO_ITEMS', `题卡不存在：${inFile}`, '先跑 edu parse 或 edu parse import-taxonomy'));
  const items = readText(inFile).split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  const nodes = new Map();
  for (const it of items) if (!nodes.has(it.kp)) nodes.set(it.kp, { id: it.kp, name: it.kpName, subject: it.subject ?? 'parsed', chapter: it.chapter, grade: it.grade, domain: it.domain ?? '' });
  const edges = []; const seen = new Set();
  for (const it of items) for (const pre of [].concat(it.prereq ?? [])) {
    if (!nodes.has(pre)) continue; const k = `${pre}->${it.kp}`; if (seen.has(k)) continue;
    seen.add(k); edges.push({ from: pre, to: it.kp, strength: 'hard', reason: '题卡声明的先修' });
  }
  const chapterOrder = [...new Set(items.map((i) => i.chapter))];
  for (const ch of chapterOrder) {
    const ks = [...new Set(items.filter((i) => i.chapter === ch).map((i) => i.kp))];
    for (let i = 1; i < ks.length; i++) if (!seen.has(`${ks[i - 1]}->${ks[i]}`)) {
      seen.add(`${ks[i - 1]}->${ks[i]}`); edges.push({ from: ks[i - 1], to: ks[i], strength: 'soft', reason: '同章顺序（弱边）' });
    }
  }
  const out = flags.out ? path.resolve(String(flags.out)) : path.join(LIB, 'graph.from-items.json');
  writeJson(out, { schemaVersion: 1, nodes: [...nodes.values()], edges });
  emit(ok({ out, nodes: nodes.size, edges: edges.length, chapters: chapterOrder.length },
    edges.some((e) => e.strength === 'soft') ? [{ code: 'SOFT_EDGES', message: '部分边为同章顺序推断，非课标先修' }] : []));
} else emit(fail('UNKNOWN_ACTION', `未知动作：${action}`, 'selfcheck | build | stats | deps | list'));
