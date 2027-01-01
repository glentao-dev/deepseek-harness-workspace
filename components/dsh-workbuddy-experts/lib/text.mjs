// Minimal text helpers for the standalone WorkBuddy experts/skills plugin.
export function collapse(value) { return String(value ?? '').replace(/\s+/g, ' ').trim(); }
export function truncate(value, maxChars) {
  const s = String(value ?? ''); const n = Number.isFinite(maxChars) && maxChars > 0 ? Math.floor(maxChars) : 60000;
  return s.length <= n ? s : s.slice(0, n) + `\n…[已截断，原文共 ${s.length} 字符，仅显示前 ${n} 字符]`;
}
function unquote(value) {
  const v = value.trim();
  if (v.length >= 2 && ((v[0] === '"' && v.at(-1) === '"') || (v[0] === "'" && v.at(-1) === "'"))) return v.slice(1, -1).replace(/\\n/g, '\n');
  return v;
}
export function parseFrontmatter(markdown) {
  const raw = String(markdown ?? '').replace(/^\uFEFF/, '');
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(raw);
  if (!m) return { data: {}, body: raw.trim() };
  const data = {}; const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]; if (!line.trim() || /^\s/.test(line)) continue;
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line); if (!kv) continue;
    const key = kv[1]; let val = kv[2].trim();
    if (val === '|' || val === '>' || val === '|-' || val === '>-') {
      const block = []; while (i + 1 < lines.length) { const nxt = lines[i + 1]; if (nxt.trim() === '' || /^\s+/.test(nxt)) { block.push(nxt.replace(/^  /, '')); i += 1; } else break; }
      val = val.startsWith('|') ? block.join('\n').trim() : block.join(' ').replace(/\s+/g, ' ').trim();
    } else val = unquote(val);
    data[key] = val;
  }
  return { data, body: raw.slice(m[0].length).trim() };
}
export function firstParagraph(body, maxChars = 240) {
  for (const block of String(body ?? '').split(/\r?\n\s*\r?\n/)) {
    const s = collapse(block.replace(/^#{1,6}\s+/, ''));
    if (s && !/^```/.test(s)) return truncate(s, maxChars).split('\n')[0];
  }
  return '';
}