#!/usr/bin/env node
// 本地教育工作台统一入口。作文能力与 teach-write 单进程加载；未恢复的历史模块如实列出。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pos = process.argv.slice(2);
const cmd = pos[0] || 'help';
const modules = [
  ['teach-essay', '作文语料检索、证据画像、规则与研判'],
  ['teach-write', '写作卡与通用机检（原技能复制入本地 CLI）'],
  ['teach-vocab', '英语阅读标注词汇翻译：音标、释义、一图一页 A4 PDF'],
  ['teach-review', 'SM-2 间隔复习：按知识点或逐题建卡、到期列表、评分推进'],
  ['teach-graph', '知识点先修图：统计、先修链、列表、从题卡重建'],
  ['teach-quiz', '本地题库分层出题、整卷组卷、检索、章节大纲'],
  ['teach-grade', '客观题/短答批改与错题归因：薄弱 3 点、先补前置、下一步'],
  ['teach-solve', '离线分步解答：算术、一元一次/二次、二元一次方程组、13 类公式'],
  ['teach-parse', '教材/试卷抽取为章节与题卡；导入 GitHub taxonomy 数据'],
  ['teach-exam', '本地试卷索引与可配置公开源抓取/下载（默认不内置来源）']
];
function state() {
  const research = path.join(ROOT, 'data', 'essay-research');
  const manifestFile = path.join(research, 'corpus', 'manifest.json');
  const corpus = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : null;
  const sources = fs.existsSync(path.join(research, 'sources.json')) ? JSON.parse(fs.readFileSync(path.join(research, 'sources.json'), 'utf8')).counts : null;
  const rubricFile = path.join(ROOT, 'modules', 'teach-essay', 'rules', 'rubric.json');
  const rubric = fs.existsSync(rubricFile) ? JSON.parse(fs.readFileSync(rubricFile, 'utf8')) : null;
  return { root: ROOT, ready: modules.filter(x => fs.existsSync(path.join(ROOT, 'modules', x[0]))), modules: modules.map(([id, description]) => ({ id, description, available: fs.existsSync(path.join(ROOT, 'modules', id)) })), corpus, sources, rubric: rubric ? { version: rubric.released, status: rubric.status, schemes: Object.keys(rubric.profiles) } : null };
}
if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log(['education-cli · 中学本地学习台（2027-01-02 恢复历史模块与题库）', '用法：node package/bin/edu.mjs <doctor|list|essay|write|vocab|quiz|review|graph|grade|solve|parse|exam|version>', '  doctor [--json]  检查本地能力与题库状态', '  list             列出模块', '  essay ...        转发 teach-essay（status/rules/search/list/judge/stats）', '  write check 文件 --genre 文种   转发通用机检', '  write brief --genre 文种 --grade 8 --topic 题目  生成写作卡', '  vocab build --in 规格.json --out 输出.pdf   生成一图一页 A4 竖版词汇翻译 PDF', '  vocab annotate --in 规格.json --out 输出.pdf   生成横版 A4：左原文编号标注 + 右对应翻译', '  quiz practice --subject math --grade 8 --count 6 --json   分层出题', '  quiz paper --subject physics --grade 8 --json             整卷组卷', '  quiz search --q 勾股 --json / quiz outline --subject math --grade 8 --json', '  review schedule --grade 8 --by kp --json / review due / review rate --in ratings.json', '  graph stats / graph deps --id cnm_221 --depth 2 / graph list --grade 8 --subject math', '  grade grade --in answers.json --json     批改归因', '  solve solve --text "3x+5=20" --json       分步解答', '  parse parse --in 教材.md --json / parse import-taxonomy', '  exam selfcheck/stats/reindex/sources/add/crawl/download'].join('\n'));
} else if (cmd === 'version') {
  console.log('education-cli local recovery 2.0 · 2027-01-02 · essay rubric 2026-12-19');
} else if (cmd === 'list') {
  for (const m of state().modules) console.log(`${m.available ? '●' : '○'} ${m.id} — ${m.description}`);
} else if (cmd === 'doctor') {
  const s = state();
  if (pos.includes('--json')) console.log(JSON.stringify(s, null, 2));
  else {
    console.log(`CLI 根目录：${ROOT}`);
    console.log(`已可用模块：${s.ready.map(x => x[0]).join('、')}`);
    console.log(`历史未恢复模块：${s.modules.filter(x => !x.available).map(x => x.id).join('、') || '无'}`);
    console.log(`作文语料：${s.corpus ? `${s.corpus.essays} 篇，点评 ${s.corpus.expertCommentaries} 条` : '尚未构建'}`);
    console.log(`下载台账：${s.sources ? JSON.stringify(s.sources) : '未找到'}`);
    console.log(`评判规则：${s.rubric ? `v${s.rubric.version}，方案 ${s.rubric.schemes.join('/')}` : '未找到'}`);
    const libStats = fs.existsSync(path.join(ROOT, 'data', 'library', 'stats.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'library', 'stats.json'), 'utf8')) : null;
    console.log(libStats ? `通用题库：${libStats.items} 题 / ${libStats.nodes} 知识点 / ${libStats.edges} 先修边 / ${libStats.chapters} 章节（来源 cn-math-taxonomy，CC BY-NC 4.0）` : '通用题库 stats.json：缺失（可运行 edu parse import-taxonomy 从本地 resources 重建）');
  }
} else if (cmd === 'essay') {
  const bin = path.join(ROOT, 'modules', 'teach-essay', 'bin', 'teach-essay.mjs');
  process.argv = [process.argv[0], bin, ...pos.slice(1)];
  await import(pathToFileURL(bin).href);
} else if (cmd === 'write') {
  const sub = pos[1];
  const script = sub === 'check' ? 'check.mjs' : sub === 'brief' ? 'brief.mjs' : sub === 'run' ? 'run.mjs' : null;
  if (!script) { console.error('write 子命令：check | brief | run'); process.exitCode = 2; }
  else { const file = path.join(ROOT, 'modules', 'teach-write', 'scripts', script); process.argv = [process.argv[0], file, ...pos.slice(2)]; await import(pathToFileURL(file).href); }
} else if (cmd === 'vocab') {
  const bin = path.join(ROOT, 'modules', 'teach-vocab', 'bin', 'teach-vocab.mjs');
  process.argv = [process.argv[0], bin, ...pos.slice(1)];
  await import(pathToFileURL(bin).href);
} else if (['quiz', 'review', 'graph', 'grade', 'solve', 'parse', 'exam', 'teach-quiz', 'teach-review', 'teach-graph', 'teach-grade', 'teach-solve', 'teach-parse', 'teach-exam'].includes(cmd)) {
  const mod = cmd.startsWith('teach-') ? cmd : ({ quiz: 'teach-quiz', review: 'teach-review', graph: 'teach-graph', grade: 'teach-grade', solve: 'teach-solve', parse: 'teach-parse', exam: 'teach-exam' })[cmd];
  const bin = path.join(ROOT, 'modules', mod, 'bin', `${mod}.mjs`);
  if (!fs.existsSync(bin)) { console.error(`${cmd} 未恢复：缺少 ${bin}`); process.exitCode = 1; }
  else { process.argv = [process.argv[0], bin, ...pos.slice(1)]; await import(pathToFileURL(bin).href); }
} else {
  console.error(`未知命令：${cmd}；运行 help 查看用法`);
  process.exitCode = 2;
}
