import {
  cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { INSTALL_MARKER, STATE_DIR, USER_SKILLS } from './paths.mjs';

const LEDGER = join(STATE_DIR, 'installed.json');

function readLedger() {
  try { return JSON.parse(readFileSync(LEDGER, 'utf8')); } catch { return {}; }
}

function writeLedger(data) {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(LEDGER, JSON.stringify(data, null, 2), 'utf8');
}

/** 技能目录名安全化：去掉路径分隔符与保留字符，避免越界写入。 */
export function safeSkillName(name) {
  const cleaned = String(name || '')
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/^\.+/, '')
    .replace(/\.+$/, '')
    .slice(0, 64)
    .trim();
  if (!cleaned) throw new Error('技能名为空，无法加载');
  return cleaned;
}

function insideRoot(root, target) {
  const r = resolve(root) + sep;
  return resolve(target).startsWith(r);
}

/**
 * 把一个“仓库里”的技能装到 DSH 会扫描的顶层目录，从而进入下一次 catalog。
 * 只复制技能目录本身（SKILL.md 及其附属文件）。
 */
export function materialize(entry, { force = false } = {}) {
  if (!entry?.path) throw new Error('缺少技能路径');
  const src = resolve(entry.path);
  if (!existsSync(src)) throw new Error(`技能路径不存在：${src}`);
  const isDirSkill = basename(src).toLowerCase() === 'skill.md';
  const name = safeSkillName(entry.name || (isDirSkill ? basename(dirname(src)) : basename(src, '.md')));
  const target = isDirSkill ? join(USER_SKILLS, name) : join(USER_SKILLS, `${name}.md`);

  mkdirSync(USER_SKILLS, { recursive: true });
  const ledger = readLedger();
  const known = ledger[name];

  if (existsSync(target) && !known && !force) {
    throw new Error(`目标已存在且不是本插件装的：${target}。换个名字或先手动处理。`);
  }

  if (isDirSkill) {
    // 先清掉旧副本，避免残留文件
    try { rmSync(target, { recursive: true, force: true }); } catch { /* ignore */ }
    cpSync(dirname(src), target, { recursive: true, dereference: true });
    try {
      writeFileSync(join(target, INSTALL_MARKER), JSON.stringify({
        from: src, name, installedAt: new Date().toISOString(), pack: 'dsh-capability-pack',
      }, null, 2), 'utf8');
    } catch { /* marker 失败不影响可用性 */ }
  } else {
    cpSync(src, target);
  }

  ledger[name] = {
    target, from: src, installedAt: new Date().toISOString(), source: entry.source ?? 'index',
  };
  writeLedger(ledger);
  return { name, path: target, replaced: Boolean(known) };
}

/** 卸载本插件装过的技能；其它来源的技能一律拒绝删除。 */
export function dematerialize(name) {
  const safe = safeSkillName(name);
  const ledger = readLedger();
  const rec = ledger[safe];
  if (!rec) throw new Error(`“${safe}”不是能力中心加载的技能，拒绝删除`);
  if (!insideRoot(USER_SKILLS, rec.target)) throw new Error(`拒绝删除技能根之外的路径：${rec.target}`);
  try { rmSync(rec.target, { recursive: true, force: true }); } catch (e) {
    throw new Error(`删除失败：${e.message}`);
  }
  delete ledger[safe];
  writeLedger(ledger);
  return { name: safe, removed: rec.target };
}

export function listInstalled() {
  const ledger = readLedger();
  return Object.entries(ledger).map(([name, rec]) => ({
    name,
    path: rec.target,
    from: rec.from,
    installedAt: rec.installedAt,
    present: existsSync(rec.target),
  }));
}

/** 估算已加载技能的 catalog 体积（名字+描述），用来给“预载开销”一个可验证数字。 */
export function catalogFootprint() {
  let files = [];
  try { files = readdirSync(USER_SKILLS, { withFileTypes: true }); } catch { return { skills: 0, chars: 0 }; }
  let chars = 0;
  let skills = 0;
  for (const f of files) {
    const p = f.isDirectory() ? join(USER_SKILLS, f.name, 'SKILL.md') : join(USER_SKILLS, f.name);
    if (!p.toLowerCase().endsWith('.md') || !existsSync(p)) continue;
    try {
      const st = statSync(p);
      if (!st.isFile()) continue;
      const head = readFileSync(p, 'utf8').slice(0, 2000);
      const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(head);
      const fm = m ? m[1] : '';
      const name = /^name\s*:\s*(.+)$/m.exec(fm)?.[1] ?? f.name;
      const desc = /^description\s*:\s*(.+)$/m.exec(fm)?.[1] ?? '';
      chars += String(name).length + String(desc).length + 8;
      skills += 1;
    } catch { /* ignore */ }
  }
  return { skills, chars, approxTokens: Math.round(chars / 2.2) };
}
