#!/usr/bin/env node
// selftest-library.mjs — 验证 2027-01-02 恢复的 7 个历史模块与题库；所有写操作隔离在临时库。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const EDU = path.join(ROOT, 'package', 'bin', 'edu.mjs');
const REAL_LIB = path.join(ROOT, 'data', 'library');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-library-selftest-'));
const LIB = path.join(TMP, 'library');
fs.mkdirSync(LIB, { recursive: true });
for (const f of ['items.jsonl', 'graph.json', 'outline.json', 'stats.json']) fs.copyFileSync(path.join(REAL_LIB, f), path.join(LIB, f));
const ENV = { ...process.env, EDU_CLI_LIBRARY: LIB };
const results = [];

function run(args) {
  const r = spawnSync(process.execPath, [EDU, ...args], { encoding: 'utf8', cwd: ROOT, env: ENV, timeout: 90000, windowsHide: true });
  if (r.status !== 0) throw new Error(`edu ${args.slice(0, 3).join(' ')} 退出码 ${r.status}: ${(r.stderr || r.stdout || r.error || '').toString().slice(0, 500)}`);
  const text = (r.stdout || '').trim();
  try { return JSON.parse(text); } catch { /* 再取最后一行 JSON */ }
  const line = text.split(/\r?\n/).filter(Boolean).pop();
  try { return JSON.parse(line); } catch { return null; }
}
function test(name, fn) { try { const detail = fn(); results.push({ name, pass: true, detail: detail ?? '' }); } catch (e) { results.push({ name, pass: false, detail: e.message }); } }
function assert(cond, msg) { if (!cond) throw new Error(msg || '断言失败'); }
const LIBSTATS = JSON.parse(fs.readFileSync(path.join(REAL_LIB, 'stats.json'), 'utf8'));

test('01 医生/列表：10 个模块全部就绪，题库统计来自真实数据', () => {
  const j = run(['doctor', '--json']); assert(j && j.ready.length === 10, `ready=${j?.ready?.length}`);
  assert(j.modules.every((m) => m.available), '仍有模块未恢复');
  assert(LIBSTATS.items > 10000 && LIBSTATS.nodes > 4000 && LIBSTATS.edges > 6000, '题库/图谱数量不足');
  return `items=${LIBSTATS.items}, nodes=${LIBSTATS.nodes}, edges=${LIBSTATS.edges}`;
});
test('02 分层出题：三档齐全并写出 md/jsonl', () => {
  const out = path.join(TMP, 'quiz.md'); const j = run(['quiz', 'practice', '--subject', 'math', '--grade', '8', '--count', '6', '--json', '--out', out]);
  assert(j.data.count === 6, `count=${j.data.count}`); assert(Object.values(j.data.tiers).reduce((a, b) => a + b, 0) === 6);
  assert(fs.existsSync(out) && fs.existsSync(out.replace(/\.md$/, '.jsonl')), 'quiz 文件未写出');
  return JSON.stringify(j.data.tiers);
});
test('03 整卷/检索/大纲：paper、search、outline 可用', () => {
  const p = run(['quiz', 'paper', '--subject', 'physics', '--grade', '8', '--count', '10', '--json', '--out', path.join(TMP, 'paper.md')]);
  assert(p.data.count === 10, `paper=${p.data.count}`);
  const s = run(['quiz', 'search', '--q', '勾股', '--limit', '3', '--json']); assert(s.data.total > 0 && s.data.results.length <= 3, 'search 无结果');
  const o = run(['quiz', 'outline', '--subject', 'math', '--grade', '8', '--limit', '3', '--json']); assert(o.data.total > 0 && o.data.chapters.length <= 3, 'outline 无章节');
  return `paper=${p.data.count}, search=${s.data.total}, chapters=${o.data.total}`;
});
test('04 图谱：stats/deps/list 可查先修链', () => {
  const s = run(['graph', 'stats', '--json']); assert(s.data.nodes === LIBSTATS.nodes && s.data.edges === LIBSTATS.edges, '图谱统计不一致');
  const d = run(['graph', 'deps', '--id', 'cnm_221', '--depth', '2', '--json']); assert(d.data.levels.length === 3 && d.data.count > 0, 'deps 层级异常');
  const l = run(['graph', 'list', '--grade', '8', '--subject', 'math', '--limit', '3', '--json']); assert(l.data.total > 0 && l.data.nodes.length <= 3, 'graph list 异常');
  return `deps of cnm_221 = ${d.data.count}`;
});
test('05 复习：SM-2 建卡、到期、评分推进', () => {
  const s = run(['review', 'schedule', '--subject', 'math', '--grade', '8', '--by', 'kp', '--limit', '10', '--today', '2027-01-01', '--json']);
  assert(s.data.added === 10, `added=${s.data.added}`);
  const d = run(['review', 'due', '--limit', '5', '--today', '2027-01-01', '--json']); assert(d.data.cards.length > 0, '无到期卡');
  const rf = path.join(TMP, 'ratings.json'); fs.writeFileSync(rf, JSON.stringify({ ratings: [{ id: d.data.cards[0].id, quality: 5 }] }));
  const r = run(['review', 'rate', '--in', rf, '--today', '2027-01-01', '--json']); assert(r.data.rated === 1, `rated=${r.data.rated}`);
  return `cards=${s.data.cards}, rated=${r.data.rated}`;
});
test('06 批改：自动判分 → 薄弱点 → 前置 → 报告', () => {
  const items = fs.readFileSync(path.join(REAL_LIB, 'items.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map(JSON.parse).filter((x) => x.subject === 'math' && x.grade === 8);
  const a = items[0]; const b = items.find((x) => x.kp !== a.kp); assert(a && b, '找不到测试题');
  const af = path.join(TMP, 'answers.json'); fs.writeFileSync(af, JSON.stringify({ answers: [{ id: a.id, studentAnswer: a.answer }, { id: b.id, studentAnswer: '__wrong__' }] }));
  const out = path.join(TMP, 'report.md'); const g = run(['grade', 'grade', '--in', af, '--out', out, '--json']);
  assert(g.data.correct === 1 && g.data.weakest.length >= 1, '批改结果异常'); assert(fs.existsSync(out), '报告不存在');
  return `weakest=${g.data.weakest[0].name}`;
});
test('07 分步解答：一元二次、公式题与 13 类公式清单', () => {
  const q = run(['solve', 'solve', '--text', 'x^2-5x+6=0', '--json']); assert(q.data.answers.includes('2') && q.data.answers.includes('3'), '二次方程根异常');
  const f = run(['solve', 'solve', '--text', '路程=120 速度=60 求时间', '--json']); assert(f.data.answer.includes('2'), '公式题结果异常');
  const list = run(['solve', 'formulas', '--json']); assert(list.data.count === 13, `formulas=${list.data.count}`);
  return 'quadratic + formula + 13 formulas';
});
test('08 解析：教材 md → 章节 + 题卡', () => {
  const f = path.join(TMP, 'textbook.md'); fs.writeFileSync(f, '# 第一章 有理数\n\n1. 计算：-3+5 的值。\n答案：2\n解析：异号相加。\n\n## 小节\n\n2. 计算：|-4|。\n答案：4\n', 'utf8');
  const r = run(['parse', 'parse', '--in', f, '--json']); assert(r.data.chapters === 3 && r.data.items === 2, `chapters=${r.data.chapters}, items=${r.data.items}`);
  return `chapters=${r.data.chapters}, items=${r.data.items}`;
});
test('09 试卷库：本地添加、索引、统计（无内置来源）', () => {
  const f = path.join(TMP, '2024-海淀-八年级-数学-期末.md'); fs.writeFileSync(f, '# 测试样例\n\n1. 1+1=?\n', 'utf8');
  const a = run(['exam', 'add', '--in', f, '--json']); assert(a.data.items === 1 && a.data.bySubject.math === 1, 'exam 索引异常');
  const s = run(['exam', 'stats', '--json']); assert(s.data.items === 1 && s.data.byGrade['8'] === 1, 'exam 统计异常');
  const self = run(['exam', 'selfcheck', '--json']); assert(self.data.sources === 0, '默认不应内置试卷来源');
  return 'local add + reindex + stats';
});

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter((r) => !r.pass);
console.log(`# education-cli 历史模块自测 · ${results.length - failed.length}/${results.length} 通过`);
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.detail ? ' — ' + r.detail : ''}`);
process.exitCode = failed.length ? 1 : 0;
