// Text helpers shared by the WorkBuddy capability bridge.
const STOP = new Set([
  'the','and','for','with','from','this','that','into','please','help','want','need','use','using','about','your','you','can','how','what','when',
  '帮我','这个','一下','可以','如何','怎么','一个','需要','进行','相关','内容','使用','根据','请帮','我想','我要','以及','或者','然后','帮忙','处理','问题','功能','任务','直接','调用','里面','哪些','什么','时候','是否','没有','已经','通过','关于','我们','你们','他们','就是','不是','但是','因为','所以','如果','现在','文件','一下','一些','用来','用于','查看','看看','告诉','我的','本机',
]);
export function collapse(value) { return String(value ?? '').replace(/\s+/g, ' ').trim(); }
export function truncate(value, maxChars) {
  const s = String(value ?? '');
  const n = Number.isFinite(maxChars) && maxChars > 0 ? Math.floor(maxChars) : 2000;
  return s.length <= n ? s : s.slice(0, n) + `\n…[已截断，原文共 ${s.length} 字符，仅显示前 ${n} 字符]`;
}
function unquote(value) {
  const v = value.trim();
  if (v.length >= 2 && ((v[0] === '"' && v.at(-1) === '"') || (v[0] === "'" && v.at(-1) === "'"))) {
    return v.slice(1, -1).replace(/\\n/g, '\n').replace(/\\"/g, '"');
  }
  return v;
}
export function parseFrontmatter(markdown) {
  const raw = String(markdown ?? '').replace(/^\uFEFF/, '');
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(raw);
  if (!m) return { data: {}, body: raw.trim() };
  const data = {}; const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || /^\s/.test(line)) continue;
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = kv[1]; let val = kv[2].trim();
    if (val === '|' || val === '>' || val === '|-' || val === '>-') {
      const block = [];
      while (i + 1 < lines.length) {
        const next = lines[i + 1];
        if (next.trim() === '' || /^\s+/.test(next)) { block.push(next.replace(/^  /, '')); i += 1; } else break;
      }
      val = val.startsWith('|') ? block.join('\n').trim() : block.join(' ').replace(/\s+/g, ' ').trim();
    } else {
      val = unquote(val);
    }
    data[key] = val;
  }
  return { data, body: raw.slice(m[0].length).trim() };
}
export function firstParagraph(body, maxChars = 240) {
  for (const block of String(body ?? '').split(/\r?\n\s*\r?\n/)) {
    const text = collapse(block.replace(/^#{1,6}\s+/, ''));
    if (text && !/^```/.test(text)) return truncate(text, maxChars).replace(/\n….*$/, '');
  }
  return '';
}
const SYNONYMS = {
  '视频': ['video'], '分镜': ['storyboard', 'shot'], '配音': ['voiceover', 'voice'], '文案': ['copywriting', 'copy', 'script'], '脚本': ['script'],
  '知识库': ['knowledge'], '搜索': ['search', 'query'], '文档': ['doc', 'document'], '表格': ['sheet', 'spreadsheet'], '幻灯片': ['slide', 'presentation'],
  '报告': ['report'], '审核': ['audit', 'review'], '根目录': ['root'], '剩余空间': ['quota', 'storage', 'capacity', 'free'], '空间': ['quota', 'storage', 'space'],
  '网盘': ['netdisk', 'drive'], '腾讯文档': ['tencent', 'docs'], '百度网盘': ['baidu', 'netdisk'], '图片': ['image'], '创建': ['create'], '编辑': ['edit'],
  '读取': ['read'], '查询': ['query', 'search'], '下载': ['download'], '上传': ['upload'], '目录': ['directory', 'folder', 'list'], '文章': ['article'], '公众号': ['wechat'],
};
export function tokenize(text, { synonyms = true } = {}) {
  const raw = String(text ?? '').toLowerCase();
  const out = new Set();
  for (const m of raw.matchAll(/[a-z0-9][a-z0-9_.-]*/g)) {
    const token = m[0];
    if (token.length >= 2 && !STOP.has(token)) out.add(token);
    for (const part of token.split(/[._-]+/)) if (part.length >= 2 && !STOP.has(part)) out.add(part);
  }
  for (const m of raw.matchAll(/[\u3400-\u9fff]+/g)) {
    const chunk = m[0];
    if (chunk.length >= 2 && chunk.length <= 8 && !STOP.has(chunk)) out.add(chunk);
    for (let i = 0; i + 2 <= chunk.length; i += 1) {
      const bigram = chunk.slice(i, i + 2);
      if (!STOP.has(bigram)) out.add(bigram);
    }
    if (synonyms) for (const [cn, words] of Object.entries(SYNONYMS)) if (chunk.includes(cn)) for (const w of words) out.add(w);
  }
  return [...out];
}
function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function containsTerm(haystack, term) {
  if (/^[a-z0-9][a-z0-9_.-]*$/.test(term)) return new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}([^a-z0-9]|$)`, 'i').test(haystack);
  return haystack.includes(term);
}
export function scoreEntry(query, entry, opts = {}) {
  const q = collapse(query).toLowerCase();
  if (!q) return 0;
  const name = collapse([entry.name, entry.id, ...(entry.aliases || [])].join(' ')).toLowerCase();
  const desc = collapse([entry.description, ...(entry.tags || [])].join(' ')).toLowerCase();
  const body = String(entry.text || '').slice(0, 14000).toLowerCase();
  let score = 0;
  if (q.length >= 3) {
    if (containsTerm(name, q)) score += 28;
    else if (containsTerm(desc, q)) score += 11;
  }
  const terms = tokenize(q, opts);
  if (!terms.length) return 0;
  let matched = 0;
  for (const term of terms) {
    const weight = /[\u3400-\u9fff]/.test(term) ? 0.72 : (term.length <= 2 ? 0.22 : 1);
    let hit = 0;
    if (containsTerm(name, term)) hit += 7;
    if (containsTerm(desc, term)) hit += 2.4;
    if (containsTerm(body, term)) hit += 0.65;
    if (hit > 0) { matched += 1; score += hit * weight; }
  }
  if (terms.length >= 2) score += (matched / terms.length) * 4;
  return Number(score.toFixed(2));
}
export function formatParams(schema) {
  if (!schema || typeof schema !== 'object') return '无参数';
  const props = schema.properties && typeof schema.properties === 'object' ? Object.keys(schema.properties) : [];
  const required = new Set(Array.isArray(schema.required) ? schema.required : []);
  if (props.length === 0) return required.size ? [...required].map((x) => x + '*').join(', ') : '无参数';
  const shown = props.slice(0, 8).map((x) => required.has(x) ? x + '*' : x);
  if (props.length > shown.length) shown.push(`…共${props.length}项`);
  return shown.join(', ');
}