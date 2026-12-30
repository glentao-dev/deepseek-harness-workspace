#!/usr/bin/env node
/**
 * 把能力中心装进某个 DSH profile（可直接复制到别的机器用）。
 *
 *   node tools/install.mjs [--profile desktop] [--dsh-home DIR] [--dry-run]
 *
 * 做四件事（幂等，重复执行安全）：
 *   1) 把本包复制到 <profile>/vendor/dsh-capability-pack 与 node_modules/（立即可解析）；
 *   2) 在 profile package.json 里登记依赖 + dsh.profile.bundles（bundle 的 patch 自动生效）；
 *   3) 重建能力索引；
 *   4) 跑一次 doctor 体检并打印结果。
 *
 * 为什么用 bundles 而不是手改 cordis.patch.yml：bundle 是官方机制，
 * 卸载时只要把包名从 bundles 里去掉，patch 行会跟着消失，不会留垃圾。
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DSH_HOME } from '../lib/paths.mjs';

const PKG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const getArg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const dryRun = argv.includes('--dry-run');
const dshHome = resolve(getArg('--dsh-home', DSH_HOME));
const profileName = getArg('--profile', process.env.DSH_PROFILE || 'desktop');
const profileDir = join(dshHome, 'profiles', profileName);

const EXCLUDE = new Set(['.git', 'node_modules', 'dist', '.scratch', '__pycache__']);

function log(msg) { console.log(msg); }

function copyPack(dest) {
  if (dryRun) { log(`  [dry-run] 复制 ${PKG_DIR} → ${dest}`); return; }
  mkdirSync(dirname(dest), { recursive: true });
  rmSync(dest, { recursive: true, force: true });
  cpSync(PKG_DIR, dest, {
    recursive: true,
    dereference: true,
    filter: (src) => {
      const rel = src.slice(PKG_DIR.length).replace(/^[\\/]/, '');
      if (!rel) return true;
      return !EXCLUDE.has(rel.split(/[\\/]/)[0]);
    },
  });
}

function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, value) {
  if (dryRun) return;
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

function patchProfilePackage() {
  const file = join(profileDir, 'package.json');
  if (!existsSync(file)) throw new Error(`找不到 profile：${file}`);
  const pkg = readJson(file, null);
  if (!pkg) throw new Error(`profile package.json 解析失败：${file}`);

  const backup = `${file}.bak-capability-pack-${Date.now()}`;
  if (!dryRun) cpSync(file, backup);

  pkg.dependencies = pkg.dependencies ?? {};
  pkg.dependencies['dsh-capability-pack'] = 'file:./vendor/dsh-capability-pack';

  pkg.dsh = pkg.dsh ?? {};
  pkg.dsh.profile = pkg.dsh.profile ?? {};
  const bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : [];
  if (!bundles.includes('dsh-capability-pack')) bundles.push('dsh-capability-pack');
  pkg.dsh.profile.bundles = bundles;

  writeJson(file, pkg);
  return { file, backup };
}

/**
 * 再把一行显式 Loader 入口写进 profile 的 cordis.patch.yml。
 *
 * 为什么 bundles 之外还要这一行：bundle 机制负责“包级”登记，而浏览器端
 * 模块图只扫**已启用的 Loader 行**。两边同 id，行是覆盖关系不会重复激活；
 * 万一某些版本的 bundle 解析没生效，这一行仍能保证插件起来。
 */
function patchProfileRows() {
  const file = join(profileDir, 'cordis.patch.yml');
  const marker = /^\s*-\s*id:\s*capability-pack\s*$/m;
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (marker.test(existing)) return { file, added: false };

  const block = [
    '',
    '# ---------------------------------------------------------------------------',
    '# DSH 能力中心（dsh-capability-pack）：技能 / MCP 按需加载 + 启动守卫',
    '# 删除本段或用 doctor.mjs safe-mode on 即可整体停用。',
    '- id: capability-pack',
    '  name: dsh-capability-pack',
    '  disabled: !!js "process.env.DSH_SAFE_MODE === \'1\'"',
    '  config:',
    '    mcpIdleTimeoutMs: 600000',
    '    maxIndexEntries: 4000',
    '    enableWebRoutes: true',
    '',
  ].join('\n');

  if (!dryRun) {
    if (existsSync(file)) cpSync(file, `${file}.bak-capability-pack-${Date.now()}`);
    writeFileSync(file, existing + block, 'utf8');
  }
  return { file, added: true };
}

/**
 * 把本地包登记进 profile 的 pnpm-lock.yaml。
 *
 * 这一步不能省：DSH 启动时只按 lockfile 里的依赖图建立模块映射，
 * 只在 package.json 里写 file: 依赖、却没进 lockfile 的包会被静默跳过——
 * 表现是“行组合进去了，但模块根本没被 import”，日志里看不出原因。
 */
function findPnpm() {
  const candidates = [];
  if (process.env.DSH_PNPM) candidates.push(process.env.DSH_PNPM);
  const localAppData = process.env.LOCALAPPDATA ?? '';
  if (localAppData) {
    candidates.push(join(localAppData, 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'));
  }
  // DSH_HOME/dsh-runtimes/<runtime>/dependencies/pnpm/bin/pnpm.mjs
  try {
    const runtimes = join(DSH_HOME, 'dsh-runtimes');
    for (const name of readdirSync(runtimes)) {
      candidates.push(join(runtimes, name, 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'));
    }
  } catch { /* 没有就算了 */ }
  return candidates.find((c) => existsSync(c)) ?? null;
}

function lockfileHasEntry() {
  try {
    return readFileSync(join(profileDir, 'pnpm-lock.yaml'), 'utf8').includes('dsh-capability-pack');
  } catch { return false; }
}

function ensureLockfile() {
  if (dryRun) { log('   [dry-run] 跳过 pnpm install'); return true; }
  if (lockfileHasEntry()) { log('   lockfile 已包含本包'); return true; }

  const pnpm = findPnpm();
  if (!pnpm) {
    log('   ！找不到 pnpm，无法自动补 lockfile');
    log(`   请手动在 ${profileDir} 执行：pnpm install --prefer-offline --ignore-scripts`);
    return false;
  }
  log(`   运行 pnpm install（${pnpm}）…`);
  const r = spawnSync(process.execPath, [pnpm, 'install', '--prefer-offline', '--ignore-scripts'], {
    cwd: profileDir, encoding: 'utf8', timeout: 600_000,
    env: { ...process.env, CI: '1' },
  });
  const tail = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim().split('\n').slice(-6).join('\n');
  if (r.status !== 0) {
    log(`   ！pnpm install 失败（exit ${r.status}）：`);
    log(tail.split('\n').map((l) => `     ${l}`).join('\n'));
    log(`   手动修复：cd "${profileDir}" && pnpm install --prefer-offline --ignore-scripts`);
    return false;
  }
  const okLock = lockfileHasEntry();
  log(okLock ? '   lockfile 已更新，包含本包' : '   ！pnpm 完成但 lockfile 里仍没有本包，请检查 vendor 路径');
  return okLock;
}

function main() {
  log('DSH 能力中心安装');
  log(`  源包    ${PKG_DIR}`);
  log(`  profile ${profileName}`);
  log(`  目录    ${profileDir}`);
  if (!existsSync(join(profileDir, 'package.json'))) {
    console.error(`\n错误：${profileDir} 不是有效的 DSH profile（缺 package.json）。`);
    console.error('用 --profile <名字> 指定，或检查 DSH_HOME。');
    process.exit(1);
  }

  log('\n1) 复制包');
  copyPack(join(profileDir, 'vendor', 'dsh-capability-pack'));
  copyPack(join(profileDir, 'node_modules', 'dsh-capability-pack'));

  log('2) 登记到 profile');
  const r = patchProfilePackage();
  log(`   ${r.file}${dryRun ? '（dry-run 未写入）' : ''}`);
  const rows = patchProfileRows();
  log(`   ${rows.file}${rows.added ? '（已追加 Loader 行）' : '（已有 Loader 行，跳过）'}${dryRun ? '（dry-run）' : ''}`);

  log('3) 登记 lockfile（DSH 只认 lockfile 里的模块映射）');
  const lockOk = ensureLockfile();

  log('4) 重建能力索引');
  const idx = spawnSync(process.execPath, [join(PKG_DIR, 'tools', 'build-index.mjs')], {
    encoding: 'utf8', cwd: process.cwd(),
  });
  if (idx.status === 0) log(idx.stdout.trim().split('\n').map((l) => `   ${l}`).join('\n'));
  else log(`   索引重建失败：${(idx.stderr || idx.stdout).trim()}`);

  log('5) 启动体检');
  const doc = spawnSync(process.execPath, [join(PKG_DIR, 'tools', 'doctor.mjs'), 'check', '--profile', profileName], {
    encoding: 'utf8',
  });
  log((doc.stdout || '').trim().split('\n').map((l) => `   ${l}`).join('\n'));

  log('\n完成。重启 DSH 后：');
  log('  · 输入框上方出现「能力」按钮，可浏览/加载技能与连接器；');
  log('  · 模型多了两个工具：capability（检索/加载/卸载/体检）与 mcp（连接器按需调用）；');
  log('  · 任何技能或 MCP 都只在被调用时才加载。');
  log(`\n卸载：node ${join(PKG_DIR, 'tools', 'uninstall.mjs')} --profile ${profileName}`);
}

main();
