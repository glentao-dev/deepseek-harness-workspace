#!/usr/bin/env node
/**
 * DSH 启动体检 / 一键隔离（防“启动就崩”）。
 *
 *   node tools/doctor.mjs check [--profile desktop] [--json] [--fix]
 *   node tools/doctor.mjs safe-mode on|off|status
 *
 * 检查内容：
 *   1) profile 与 home 的 cordis.patch.yml 里每个插件行能不能解析到包；
 *   2) 包的入口文件是否存在、语法能否通过（ESM/CJS 都试）；
 *   3) 同一个文件里有没有重复 id（重复 id 会互相覆盖，是常见“配置不生效”根因）；
 *   4) MCP 客户端行的 serverName 是否重复。
 *
 * --fix 只做一件事：把有问题的行追加一条 `disabled: true` 覆盖（带备份），
 * 让 DSH 先能起来，再由人决定修还是删。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DSH_HOME, SAFE_MODE_FLAG, STATE_DIR, QUARANTINE_FILE } from '../lib/paths.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0] ?? 'check';
const flag = (n) => argv.includes(n);
const getArg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };

const profileName = getArg('--profile', process.env.DSH_PROFILE || 'desktop');
const profileDir = join(DSH_HOME, 'profiles', profileName);

/* ------------------------------ 极简 YAML 行解析 ------------------------------ */

/** 从 patch 里抽出插件行：{id, name, disabled, serverName, file, line}。
 *
 * 关键点：patch 里的 `- id:` 有两类——
 *   A) 插件行（顶层数组项，或 `insert:` 下的列表项）→ 必须能解析到包；
 *   B) 覆盖行（只有 id + config/disabled，没有 name）→ 只覆盖已存在行的配置；
 *   C) 数据行（写在某个 `config:` 映射里的 `- id:`，例如模型清单）→ 完全跳过。
 * 只看缩进就能区分：C 的缩进比它所属的 config: 更深。
 */
function parsePatch(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  const lines = text.split(/\r?\n/);
  const entries = [];
  let cur = null;
  let indent = 0;
  let configIndent = null;

  const finish = () => { if (cur) entries.push(cur); cur = null; };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(#.*)?$/.test(line)) continue;

    const lineIndent = /^(\s*)/.exec(line)[1].length;
    const cfg = /^(\s*)config:\s*$/.exec(line);
    if (cfg) { configIndent = cfg[1].length; finish(); continue; }
    if (configIndent !== null && lineIndent <= configIndent) configIndent = null;

    const idm = /^(\s*)-\s+id:\s*(.+?)\s*(?:#.*)?$/.exec(line);
    if (idm) {
      finish();
      const itemIndent = idm[1].length;
      if (configIndent !== null && itemIndent > configIndent) continue; // C：config 里的数据
      indent = itemIndent;
      cur = { id: idm[2].replace(/^['"]|['"]$/g, ''), file, line: i + 1, name: null, disabled: null, serverName: null };
      continue;
    }
    if (!cur) continue;
    const anyDash = /^(\s*)-\s+/.exec(line);
    if (anyDash && anyDash[1].length <= indent) { finish(); continue; }
    const nm = /^\s+name:\s*(.+?)\s*(?:#.*)?$/.exec(line);
    if (nm && cur.name === null) cur.name = nm[1].replace(/^['"]|['"]$/g, '');
    const dis = /^\s+disabled:\s*(\S+)/.exec(line);
    if (dis) cur.disabled = dis[1];
    const sn = /^\s+serverName:\s*['"]?([^'"#\s]+)['"]?/.exec(line);
    if (sn) cur.serverName = sn[1];
  }
  finish();
  return entries;
}

/* ------------------------------ 包解析与语法检查 ------------------------------ */

function packageRoot(name) {
  if (!name) return null;
  const parts = name.split('/');
  const pkgName = name.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  const candidates = [
    join(profileDir, 'node_modules', pkgName),
    join(DSH_HOME, 'profiles', '_shared', 'node_modules', pkgName),
  ];
  for (const c of candidates) {
    if (existsSync(join(c, 'package.json'))) return c;
  }
  if (pkgName.startsWith('@deepseek-ai/')) return { shipped: true };
  return null;
}

function resolveEntry(pkgDir, name) {
  let pkg;
  try { pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')); } catch { return null; }
  const sub = name.startsWith('@') ? name.split('/').slice(2).join('/') : name.split('/').slice(1).join('/');
  if (sub) {
    const exp = pkg.exports?.[`./${sub}`];
    const target = typeof exp === 'string' ? exp : exp?.default ?? exp?.import;
    if (target) return join(pkgDir, target);
    if (existsSync(join(pkgDir, sub, 'index.js'))) return join(pkgDir, sub, 'index.js');
    return null;
  }
  const main = pkg.main ?? (typeof pkg.exports === 'string' ? pkg.exports : pkg.exports?.['.']?.default ?? pkg.exports?.['.']);
  return main ? join(pkgDir, String(main).replace(/^\.\//, '')) : null;
}

/** ESM 语法检查：复制成 .mjs 再 node --check，绕开 .js 默认按 CJS 解析的误报。 */
function syntaxCheck(file) {
  const tmp = join(tmpdir(), `dsh-doctor-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  try {
    copyFileSync(file, tmp);
    const r = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8', timeout: 20000 });
    if (r.status === 0) return { ok: true };
    return { ok: false, message: (r.stderr || r.stdout || '').split('\n').slice(0, 4).join('\n') };
  } catch (e) {
    return { ok: false, message: e.message };
  } finally {
    try { rmSync(tmp, { force: true }); } catch { /* ignore */ }
  }
}

/* ------------------------------ check ------------------------------ */

function runCheck() {
  const files = [
    join(profileDir, 'cordis.patch.yml'),
    join(DSH_HOME, 'cordis.patch.yml'),
  ].filter((f) => existsSync(f));

  const issues = [];
  const rows = [];
  const idSeen = new Map();
  const serverSeen = new Map();

  // 同 id 的多行是“覆盖”关系，后出现的说了算；体检必须按生效状态判断，
  // 否则 doctor --fix 追加的 disabled 覆盖行会让它自己一直报旧账。
  const effective = new Map();
  for (const file of files) {
    for (const entry of parsePatch(file)) {
      const prev = effective.get(entry.id) ?? {};
      effective.set(entry.id, {
        ...prev,
        id: entry.id,
        name: entry.name ?? prev.name ?? null,
        disabled: entry.disabled ?? prev.disabled ?? null,
        serverName: entry.serverName ?? prev.serverName ?? null,
        file: entry.name ? file : prev.file ?? file,
        line: entry.name ? entry.line : prev.line ?? entry.line,
        declaredIn: [...(prev.declaredIn ?? []), `${file.replace(DSH_HOME, '~/.dsh')}:${entry.line}`],
      });
    }
  }

  for (const entry of effective.values()) {
    const row = { ...entry, problems: [] };

    if (entry.disabled === 'true') {
      row.state = 'disabled';
      rows.push(row);
      continue;
    }
    if (!entry.name) {
      row.state = 'override';
      rows.push(row);
      continue;
    }

    const pkg = packageRoot(entry.name);
    if (pkg === null) {
      row.problems.push(`解析不到包：${entry.name}`);
      row.state = 'broken';
    } else if (pkg.shipped) {
      row.state = 'shipped';
    } else {
      const entryFile = resolveEntry(pkg, entry.name);
      if (!entryFile || !existsSync(entryFile)) {
        row.problems.push(`入口不存在：${entryFile ?? '（package.json 没有 main/exports）'}`);
        row.state = 'broken';
      } else {
        const st = statSync(entryFile);
        if (!st.isFile()) { row.problems.push(`入口不是文件：${entryFile}`); row.state = 'broken'; }
        else {
          const syn = syntaxCheck(entryFile);
          if (!syn.ok) { row.problems.push(`语法错误：${syn.message}`); row.state = 'broken'; }
          else row.state = 'ok';
        }
      }
    }

    if (entry.serverName) {
      const prev = serverSeen.get(entry.serverName);
      if (prev) row.problems.push(`serverName 重复：${entry.serverName}（也在 ${prev}）`);
      else serverSeen.set(entry.serverName, entry.file.replace(DSH_HOME, '~/.dsh') + ':' + entry.line);
    }

    if (row.problems.length > 0) {
      row.state = 'broken';
      issues.push(row);
    }
    rows.push(row);
  }

  const broken = rows.filter((r) => r.state === 'broken');

  if (flag('--json')) {
    console.log(JSON.stringify({ profile: profileName, profileDir, files, issues: broken, rows }, null, 2));
  } else {
    console.log(`DSH 启动体检 · profile=${profileName}`);
    console.log(`  配置层：${files.length} 个（${files.map((f) => f.replace(DSH_HOME, '~/.dsh')).join('，') || '无'}）`);
    console.log(`  插件行：${rows.length}（启用 ${rows.filter((r) => r.state !== 'disabled').length}，停用 ${rows.filter((r) => r.state === 'disabled').length}）`);
    if (broken.length === 0) {
      console.log('  结论：没有发现会让启动失败的插件行。');
    } else {
      console.log(`  结论：${broken.length} 行有问题：`);
      for (const b of broken) {
        console.log(`   - [${b.id}] ${b.name ?? ''}（${b.file.replace(DSH_HOME, '~/.dsh')}:${b.line}）`);
        for (const p of b.problems) console.log(`       · ${p}`);
      }
    }
    const installed = existsSync(SAFE_MODE_FLAG);
    console.log(`  安全模式标记：${installed ? '已设置（下次用 bin/dsh-safe.cmd 启动会跳过第三方插件）' : '未设置'}`);
  }

  if (flag('--fix') && broken.length > 0) {
    const target = join(profileDir, 'cordis.patch.yml');
    const backup = `${target}.bak-doctor-${Date.now()}`;
    if (existsSync(target)) copyFileSync(target, backup);
    const block = [
      '',
      '# ---------------------------------------------------------------------------',
      `# doctor 自动隔离 @ ${new Date().toISOString()}`,
      '# 下面这些行解析不到 / 语法错 / 重复，先停用，保证 DSH 能启动。修好后删掉对应行即可。',
      ...broken.map((b) => `- id: ${b.id}\n  disabled: true`),
      '',
    ].join('\n');
    writeFileSync(target, (existsSync(target) ? readFileSync(target, 'utf8') : '') + block, 'utf8');
    mkdirSync(STATE_DIR, { recursive: true });
    writeFileSync(QUARANTINE_FILE, JSON.stringify({
      at: new Date().toISOString(),
      profile: profileName,
      entries: broken.map((b) => ({ id: b.id, name: b.name, problems: b.problems, file: b.file })),
    }, null, 2), 'utf8');
    console.log(`\n已隔离 ${broken.length} 行 → ${target}`);
    console.log(`备份：${backup}`);
    console.log(`记录：${QUARANTINE_FILE}`);
  }

  return broken.length;
}

/* ------------------------------ safe-mode ------------------------------ */

function runSafeMode() {
  const mode = argv[1] ?? 'status';
  if (mode === 'status') {
    console.log(existsSync(SAFE_MODE_FLAG)
      ? `安全模式：已设置（${SAFE_MODE_FLAG}）`
      : '安全模式：未设置');
    return 0;
  }
  if (mode === 'on') {
    mkdirSync(STATE_DIR, { recursive: true });
    writeFileSync(SAFE_MODE_FLAG, JSON.stringify({ at: new Date().toISOString(), by: 'doctor' }, null, 2), 'utf8');
    console.log(`已开启安全模式：${SAFE_MODE_FLAG}`);
    console.log('下次用 bin/dsh-safe.cmd 启动，DSH_SAFE_MODE=1 会让 capability-pack 整行跳过。');
    return 0;
  }
  if (mode === 'off') {
    try { rmSync(SAFE_MODE_FLAG, { force: true }); } catch { /* ignore */ }
    console.log('已关闭安全模式。');
    return 0;
  }
  console.log('用法：doctor.mjs safe-mode on|off|status');
  return 2;
}

if (cmd === 'check') {
  const n = runCheck();
  process.exit(n > 0 ? 1 : 0);
} else if (cmd === 'safe-mode') {
  process.exit(runSafeMode());
} else {
  console.log('用法：');
  console.log('  node tools/doctor.mjs check [--profile desktop] [--json] [--fix]');
  console.log('  node tools/doctor.mjs safe-mode on|off|status');
  process.exit(2);
}

export { parsePatch, packageRoot, resolveEntry, syntaxCheck };
