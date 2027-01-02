#!/usr/bin/env node
// teach-solve — 离线分步解题：算术、一元一次/二次、二元一次方程组与 13 类常用公式。
// 参考开源思路：expr-eval / mathsteps 的表达式解析与分步展示；本文件为无依赖独立实现。
import { parseArgs, emit, ok, fail } from '../../../package/lib/modkit.mjs';

const action = process.argv[2] ?? 'selfcheck';
const { flags } = parseArgs(process.argv.slice(3));

// ---------- 有理数 ----------
const abs = (x) => x < 0n ? -x : x;
function gcd(a, b) { a = abs(a); b = abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1n; }
class Rat {
  constructor(n, d = 1n) {
    if (d === 0n) throw new Error('除数不能为 0');
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(n, d); this.n = n / g; this.d = d / g;
  }
  static parse(text) {
    const s = String(text).trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) throw new Error('不是有效数字：' + text);
    const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s);
    const sign = m[1] === '-' ? -1n : 1n; const intPart = m[2] || '0'; const fracPart = m[3] || '';
    const exp = m[4] ? Number(m[4]) : 0;
    let n = BigInt((intPart + fracPart) || '0'); let d = 10n ** BigInt(fracPart.length);
    if (exp >= 0) n *= 10n ** BigInt(exp); else d *= 10n ** BigInt(-exp);
    return new Rat(sign * n, d);
  }
  add(o) { return new Rat(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { return new Rat(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { return new Rat(this.n * o.n, this.d * o.d); }
  div(o) { return new Rat(this.n * o.d, this.d * o.n); }
  neg() { return new Rat(-this.n, this.d); }
  pow(k) { let r = new Rat(1n); for (let i = 0; i < k; i++) r = r.mul(this); return r; }
  isZero() { return this.n === 0n; }
  toNumber() { return Number(this.n) / Number(this.d); }
  toString() { return this.d === 1n ? this.n.toString() : `${this.n}/${this.d}`; }
}
const R = (n, d = 1n) => new Rat(BigInt(n), BigInt(d));
const ZERO = R(0); const ONE = R(1);
const round = (x, k = 6) => Number.isFinite(x) ? Number(x.toFixed(k)) : x;

// ---------- 多元多项式解析（变量 x / y）----------
const key = (ex, ey) => `${ex},${ey}`;
const P = () => new Map();
function pConst(r) { const p = P(); if (!r.isZero()) p.set(key(0, 0), r); return p; }
function pVar(v) { const p = P(); p.set(v === 'x' ? key(1, 0) : key(0, 1), ONE); return p; }
function pAdd(a, b, sign = 1) {
  const r = new Map(a);
  for (const [k, v] of b) { const cur = (r.get(k) ?? ZERO).add(sign === 1 ? v : v.neg()); if (cur.isZero()) r.delete(k); else r.set(k, cur); }
  return r;
}
function pMul(a, b) {
  const r = P();
  for (const [ka, va] of a) for (const [kb, vb] of b) {
    const [ax, ay] = ka.split(',').map(Number); const [bx, by] = kb.split(',').map(Number);
    const ex = ax + bx; const ey = ay + by; if (ex + ey > 8) throw new Error('表达式次数过高');
    const k = key(ex, ey); r.set(k, (r.get(k) ?? ZERO).add(va.mul(vb)));
  }
  for (const [k, v] of [...r]) if (v.isZero()) r.delete(k);
  return r;
}
function pPow(a, n) { if (!Number.isInteger(n) || n < 0 || n > 8) throw new Error('只支持 0–8 次整数幂'); let r = pConst(ONE); for (let i = 0; i < n; i++) r = pMul(r, a); return r; }
function pIsConst(a) { return [...a.keys()].every((k) => k === key(0, 0)); }
function pConstValue(a) { return a.get(key(0, 0)) ?? ZERO; }
function pOnly(a, allowX = true, allowY = true) {
  for (const k of a.keys()) { const [ex, ey] = k.split(',').map(Number); if ((!allowX && ex) || (!allowY && ey)) return false; }
  return true;
}
function pToText(a) {
  if (!a.size) return '0';
  const parts = [];
  for (const [k, v] of [...a].sort((x, y) => y[0].localeCompare(x[0]))) {
    const [ex, ey] = k.split(',').map(Number);
    let mono = ''; if (ex) mono += 'x' + (ex > 1 ? '^' + ex : ''); if (ey) mono += 'y' + (ey > 1 ? '^' + ey : '');
    const coef = v.toString();
    if (!mono) parts.push(coef); else if (coef === '1') parts.push(mono); else if (coef === '-1') parts.push('-' + mono); else parts.push(coef + mono);
  }
  return parts.join(' + ').replace(/\+ -/g, '- ');
}

function tokenize(expr) {
  const s = String(expr).replace(/[\uFF10-\uFF19]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/×|✕|·/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/\s+/g, '');
  const re = /\d+(?:\.\d*)?|\.\d+|[a-zA-Z]+|[+\-*/^()]/g;
  const raw = []; let m; while ((m = re.exec(s))) raw.push(m[0]);
  const out = [];
  for (const t of raw) {
    const prev = out[out.length - 1];
    const valueLike = (x) => x !== undefined && (/^\d/.test(x) || /\.\d/.test(x) || x === ')' || /^[a-zA-Z]$/.test(x));
    if ((/^[a-zA-Z]+$/.test(t)) && prev !== undefined && valueLike(prev)) out.push('*');
    if (t === '(' && prev !== undefined && valueLike(prev)) out.push('*');
    if (/^[a-zA-Z]+$/.test(t)) { for (let i = 0; i < t.length; i++) { if (i) out.push('*'); out.push(t[i]); } }
    else out.push(t);
  }
  return out;
}

let trace = [];
function rec(op, a, b, res) {
  if (!trace) return;
  if (a && b && pIsConst(a) && pIsConst(b) && pIsConst(res)) trace.push(`${pConstValue(a)} ${op} ${pConstValue(b)} = ${pConstValue(res)}`);
}
function parsePoly(expr) {
  const toks = tokenize(expr); let i = 0;
  const peek = () => toks[i]; const next = () => toks[i++];
  function parseExpr() {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') { const op = next(); const right = parseTerm(); const res = op === '+' ? pAdd(left, right) : pAdd(left, right, -1); rec(op, left, right, res); left = res; }
    return left;
  }
  function parseTerm() {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = next(); const right = parseFactor(); let res;
      if (op === '*') res = pMul(left, right);
      else { if (!pIsConst(right) || pConstValue(right).isZero()) throw new Error('除法只支持非零常数'); const c = pConstValue(right); res = new Map([...left].map(([k, v]) => [k, v.div(c)])); }
      rec(op === '*' ? '×' : '÷', left, right, res); left = res;
    }
    return left;
  }
  function parseFactor() {
    if (peek() === '+') { next(); return parseFactor(); }
    if (peek() === '-') { next(); return new Map([...parseFactor()].map(([k, v]) => [k, v.neg()])); }
    let base = parsePrimary();
    if (peek() === '^') { next(); const e = parsePrimary(); if (!pIsConst(e)) throw new Error('幂指数必须是常数'); const num = pConstValue(e); if (num.d !== 1n) throw new Error('幂指数必须是非负整数'); base = pPow(base, Number(num.n)); }
    return base;
  }
  function parsePrimary() {
    const t = next();
    if (t === undefined) throw new Error('表达式不完整');
    if (/^\d/.test(t) || /\.\d/.test(t)) return pConst(Rat.parse(t));
    if (/^[a-zA-Z]$/.test(t)) { if (t !== 'x' && t !== 'y') throw new Error('只支持变量 x、y'); return pVar(t); }
    if (t === '(') { const e = parseExpr(); if (next() !== ')') throw new Error('括号不匹配'); return e; }
    throw new Error('无法识别的符号：' + t);
  }
  const p = parseExpr(); if (i < toks.length) throw new Error('表达式有多余内容：' + toks.slice(i).join(''));
  return p;
}

// ---------- 方程求解 ----------
function solveOneVar(p) {
  if (!pOnly(p, true, false)) throw new Error('方程不止一个变量');
  const c2 = p.get(key(2, 0)) ?? ZERO; const c1 = p.get(key(1, 0)) ?? ZERO; const c0 = p.get(key(0, 0)) ?? ZERO;
  for (const k of p.keys()) { const [ex, ey] = k.split(',').map(Number); if (ey || ex > 2) throw new Error('暂只支持一元一次/二次方程'); }
  if (c2.isZero()) {
    if (c1.isZero()) return { kind: c0.isZero() ? 'identity' : 'no_solution', steps: [c0.isZero() ? '0 = 0，恒成立（任意解）' : `${c0} = 0 不成立，无解`], answers: [] };
    const root = c0.neg().div(c1);
    return { kind: 'linear', steps: [`标准式：${pToText(p)} = 0`, `移项：${c1}x = ${c0.neg()}`, `两边同除以 ${c1}：x = ${root}`], answers: [root.toString()], values: [root.toNumber()] };
  }
  const D = c1.mul(c1).sub(c2.mul(c0).mul(R(4))); const den = c2.mul(R(2));
  const steps = [`标准式：${pToText(p)} = 0`, `a = ${c2}，b = ${c1}，c = ${c0}`, `判别式 Δ = b² − 4ac = ${c1}² − 4×${c2}×${c0} = ${D}`];
  if (D.isZero()) { const r = c1.neg().div(den); steps.push('Δ = 0，方程有两个相等实根', `x = −b/(2a) = ${r}`); return { kind: 'quadratic', steps, answers: [r.toString()], values: [r] }; }
  const d = D.toNumber();
  if (d < 0) {
    const re = round(c1.neg().toNumber() / den.toNumber()); const im = round(Math.sqrt(-d) / Math.abs(den.toNumber()));
    steps.push('Δ < 0，方程没有实数根，有两个共轭复根', `x = ${re} ± ${im}i`);
    return { kind: 'quadratic_complex', steps, answers: [`${re} + ${im}i`, `${re} - ${im}i`], values: [] };
  }
  const b = c1.toNumber(); const a = c2.toNumber(); const s = Math.sqrt(d);
  const x1 = (-b - s) / (2 * a); const x2 = (-b + s) / (2 * a);
  steps.push(`Δ > 0，代入求根公式 x = (−b ± √Δ)/(2a)`, `x₁ = ${round(x1)}，x₂ = ${round(x2)}`);
  return { kind: 'quadratic', steps, answers: [round(x1).toString(), round(x2).toString()], values: [x1, x2] };
}

function equationPoly(text) {
  const t = String(text).trim(); const eq = t.indexOf('=');
  if (eq < 0) throw new Error('方程缺少等号');
  if (t.indexOf('=', eq + 1) >= 0) throw new Error('一个方程只能有一个等号');
  return pAdd(parsePoly(t.slice(0, eq)), parsePoly(t.slice(eq + 1)), -1);
}

function solveEquation(text, options = {}) {
  const p = equationPoly(text);
  const hasY = [...p.keys()].some((k) => k.split(',')[1] !== '0');
  if (!hasY) {
    const res = solveOneVar(p);
    const numeric = (v) => (v && typeof v.toNumber === 'function') ? v.toNumber() : Number(v);
    if (options.positiveOnly && res.values) res.values = res.values.filter((v) => numeric(v) >= 0);
    if (options.positiveOnly && res.values && res.values.length) res.answers = res.values.map((v) => String(numeric(v)));
    return res;
  }
  const degree = [...p.keys()].reduce((m, k) => { const [ex, ey] = k.split(',').map(Number); return Math.max(m, ex + ey); }, 0);
  if (degree > 1) throw new Error('二元方程暂只支持一次（二元一次方程组）');
  return { kind: 'bivariate_linear', poly: p };
}

function solveSystem(text) {
  const parts = String(text).split(/\s*[;；\n]\s*/).map((s) => s.trim()).filter(Boolean);
  if (parts.length !== 2) throw new Error('二元一次方程组请写两个方程，用分号或换行分隔');
  const ps = parts.map(equationPoly);
  const cs = ps.map((p) => {
    if (!pOnly(p, true, true)) throw new Error('只支持 x、y 的二元一次方程');
    for (const k of p.keys()) { const [ex, ey] = k.split(',').map(Number); if (ex + ey > 1) throw new Error('只支持二元一次方程'); }
    return { a: p.get(key(1, 0)) ?? ZERO, b: p.get(key(0, 1)) ?? ZERO, c: p.get(key(0, 0)) ?? ZERO };
  });
  const [e1, e2] = cs; const det = e1.a.mul(e2.b).sub(e2.a.mul(e1.b));
  if (det.isZero()) return { kind: 'system', steps: ['系数行列式为 0，方程租没有唯一解（可能无解或无穷多解）'], answers: [], values: {} };
  const c1 = e1.c.neg(); const c2 = e2.c.neg();
  const x = c1.mul(e2.b).sub(e1.b.mul(c2)).div(det);
  const y = e1.a.mul(c2).sub(c1.mul(e2.a)).div(det);
  const lines = [`原方程组：${parts[0]}；${parts[1]}`, `整理为：${e1.a}x + ${e1.b}y = ${c1}；${e2.a}x + ${e2.b}y = ${c2}`, `系数行列式 D = a₁b₂ − a₂b₁ = ${det}`, `x = (c₁b₂ − b₁c₂)/D = ${x}`, `代回求 y = ${y}`, `解：x = ${x}，y = ${y}`];
  return { kind: 'system', steps: lines, answers: [`x = ${x}`, `y = ${y}`], values: { x: x.toNumber(), y: y.toNumber() } };
}

// ---------- 13 类常用公式（由多项式方程统一求解）----------
const FORMULAS = [
  { id: 'speed', name: '路程·速度·时间', aliases: { 路程: 's', 距离: 's', 速度: 'v', 时间: 't' }, equations: ['s = v * t'] },
  { id: 'work', name: '工作总量·效率·时间', aliases: { 工作总量: 'w', 工作量: 'w', 工作效率: 'e', 效率: 'e', 时间: 't' }, equations: ['w = e * t'] },
  { id: 'price', name: '进价·售价·利润率', aliases: { 进价: 'c', 成本: 'c', 售价: 's', 利润率: 'r' }, equations: ['s = c * (1 + r / 100)'] },
  { id: 'interest', name: '本金·利率·时间·利息', aliases: { 本金: 'p', 年利率: 'r', 利率: 'r', 时间: 't', 年数: 't', 利息: 'i' }, equations: ['i = p * r * t / 100'] },
  { id: 'concentration', name: '溶质·溶液·浓度', aliases: { 溶质: 'm', 溶质质量: 'm', 溶液: 's', 溶液质量: 's', 浓度: 'c' }, equations: ['c * s = m * 100'] },
  { id: 'average', name: '平均数·总和·个数', aliases: { 平均数: 'a', 平均: 'a', 总和: 's', 总数: 's', 个数: 'n' }, equations: ['a * n = s'] },
  { id: 'rectangle', name: '长方形面积与周长', aliases: { 长: 'l', 宽: 'w', 面积: 'a', 周长: 'p' }, equations: ['a = l * w', 'p = 2 * (l + w)'] },
  { id: 'triangle', name: '三角形面积', aliases: { 底: 'b', 高: 'h', 面积: 'a' }, equations: ['a = b * h / 2'] },
  { id: 'circle', name: '圆周长与面积', aliases: { 半径: 'r', 周长: 'c', 面积: 'a' }, equations: ['c = 2 * 3.141592653589793 * r', 'a = 3.141592653589793 * r^2'] },
  { id: 'pythagorean', name: '勾股定理', aliases: { 直角边1: 'a', 直角边2: 'b', 直角边: 'a', 斜边: 'c' }, equations: ['c^2 = a^2 + b^2'] },
  { id: 'cuboid', name: '长方体体积', aliases: { 长: 'l', 宽: 'w', 高: 'h', 体积: 'v' }, equations: ['v = l * w * h'] },
  { id: 'growth', name: '增长率（单期）', aliases: { 初值: 'p', 原值: 'p', 终值: 'f', 新值: 'f', 增长率: 'r' }, equations: ['f = p * (1 + r / 100)'] },
  { id: 'sumdiff', name: '和差问题', aliases: { 和: 's', 差: 'd', 大数: 'l', 小数: 'm' }, equations: ['s = l + m', 'd = l - m'] },
];
function applyFormula(formula, text, forcedUnknown) {
  const clean = String(text).replace(/[\uFF10-\uFF19]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/，/g, ' ');
  const values = {}; const unknownCandidates = [];
  for (const [alias, symbol] of Object.entries(formula.aliases)) {
    const re = new RegExp(alias + '(?!\\d)\\s*(?:=|为|是|:|：)?\\s*(-?\\d+(?:\\.\\d+)?)', 'g'); let m;
    while ((m = re.exec(clean))) values[symbol] = Rat.parse(m[1]);
  }
  if (forcedUnknown) {
    const sym = formula.aliases[forcedUnknown] ?? forcedUnknown; if (!formula.aliases[forcedUnknown] && !Object.values(formula.aliases).includes(sym)) throw new Error('未知量不在该公式中：' + forcedUnknown);
    unknownCandidates.push(sym);
  } else {
    for (const [alias, symbol] of Object.entries(formula.aliases)) { if (values[symbol] === undefined && clean.includes(alias)) unknownCandidates.push(symbol); }
  }
  const unknownSymbols = [...new Set(unknownCandidates)];
  if (!unknownSymbols.length) throw new Error('没有识别出要求解的量；请在已知量后用“求xxx”写明');
  if (unknownSymbols.length > 1) throw new Error('公式中有多个未知量：' + unknownSymbols.join('、') + '；请补一个已知量或用 --unknown 指定');
  const unknown = unknownSymbols[0];
  if (formula.id === 'sumdiff' && values.s !== undefined && values.d !== undefined && (unknown === 'l' || unknown === 'm')) {
    const large = values.s.add(values.d).div(R(2)); const small = values.s.sub(values.d).div(R(2)); const result = unknown === 'l' ? large : small;
    const alias = unknown === 'l' ? '大数' : '小数';
    return { formula: formula.name, equations: formula.equations, substituted: [`大数=(和+差)/2=${large}，小数=(和-差)/2=${small}`], used: '', unknown: alias, result: result.toString(), answers: [result.toString()], steps: [`公式：大数=(和+差)/2，小数=(和-差)/2`, `代入：大数=(${values.s}+${values.d})/2=${large}，小数=(${values.s}-${values.d})/2=${small}`, `答：${alias} = ${result}`], answer: `${alias} = ${result}` };
  }
  const substituted = formula.equations.map((eq) => {
    let out = eq.replace(/\b([a-z])\b/g, (ch) => values[ch] !== undefined ? values[ch].toString() : (ch === unknown ? 'x' : ch));
    return out;
  });
  const tryEqs = substituted.filter((eq) => !/[a-z]/.test(eq.replace(/x/g, '')));
  if (!tryEqs.length) throw new Error('已知量不足，无法求出该未知量');
  let solved = null; let usedEq = null;
  for (const eq of tryEqs) {
    try { const r = solveEquation(eq, { positiveOnly: ['rectangle', 'triangle', 'circle', 'pythagorean', 'cuboid', 'growth', 'sumdiff'].includes(formula.id) }); if (r.answers && r.answers.length) { solved = r; usedEq = eq; break; } } catch { /* 尝试下一条公式 */ }
  }
  if (!solved) throw new Error('已知量不足或超出当前求解能力');
  const alias = Object.keys(formula.aliases).find((k) => formula.aliases[k] === unknown) ?? unknown;
  return { formula: formula.name, equations: formula.equations, substituted: tryEqs, used: usedEq, unknown: alias, result: solved.answers[0], answers: [solved.answers[0]], steps: [`公式：${formula.equations.join('；')}`, `代入：${tryEqs[0]}`, ...solved.steps], answer: `${alias} = ${solved.answers[0]}` };
}
function detectFormula(text) {
  let best = null;
  for (const f of FORMULAS) {
    let score = 0; for (const alias of Object.keys(f.aliases)) if (String(text).includes(alias)) score += alias.length;
    if (score > 0 && (!best || score > best.score)) best = { f, score };
  }
  return best?.f ?? null;
}

function solveText(text) {
  const raw = String(text ?? '').trim(); if (!raw) throw new Error('缺少 --text');
  const formula = flags.type ? FORMULAS.find((f) => f.id === flags.type) : null;
  if (formula) { const r = applyFormula(formula, raw, flags.unknown || null); return { kind: 'formula', input: raw, ...r }; }
  const guess = detectFormula(raw);
  if (guess && /求|多少|几/.test(raw)) { const r = applyFormula(guess, raw, flags.unknown || null); return { kind: 'formula', input: raw, ...r }; }
  const multiple = /[;；\n]/.test(raw);
  if (multiple) { const r = solveSystem(raw); return { kind: 'system', input: raw, ...r }; }
  if (raw.includes('=')) { const r = solveEquation(raw); return { kind: r.kind, input: raw, ...r }; }
  if (/^[\d\s+\-*/^().×÷]+$/.test(raw)) {
    trace = []; const p = parsePoly(raw); const steps = trace.length ? trace.map((s) => s.replace(/\s+/g, ' ')) : []; const value = pConstValue(p); trace = [];
    return { kind: 'arithmetic', input: raw, steps: [`原式：${raw}`, ...steps.map((s, i) => `第 ${i + 1} 步：${s}`), `结果：${value}`], answers: [value.toString()], answer: value.toString() };
  }
  const f = FORMULAS.find((x) => x.id === 'speed');
  throw new Error('无法识别题型。支持：算术表达式；含 x 的一元方程；x、y 二元一次方程组；或用“路程120 速度60 求时间”这类常用公式表达');
}

if (action === 'selfcheck') {
  const samples = [['3x+5=20', '5'], ['x^2-5x+6=0', '2'], ['x+y=5; x-y=1', 'x = 3'], ['2+3*4', '14'], ['路程=120 速度=60 求时间', '2']];
  for (const [q, expect] of samples) { const r = solveText(q); if (!r.answers.join(' ').includes(expect)) throw new Error(`自检失败：${q} -> ${r.answers.join(' ')}`); }
  emit(ok({ version: '1.0.0', formulas: FORMULAS.length, formulaIds: FORMULAS.map((f) => f.id), supported: ['算术', '一元一次', '一元二次', '二元一次方程组', '13 类公式'] }));
} else if (action === 'formulas') {
  emit(ok({ count: FORMULAS.length, formulas: FORMULAS.map((f) => ({ id: f.id, name: f.name, equations: f.equations, aliases: Object.keys(f.aliases) })) }));
} else if (action === 'solve') {
  try { const r = solveText(flags.text); emit(ok({ ...r, steps: r.steps ?? [], answers: r.answers ?? [] })); } catch (e) { emit(fail('SOLVE_FAILED', e.message)); }
} else emit(fail('UNKNOWN_ACTION', `未知动作：${action}`, 'selfcheck | solve | formulas'));
