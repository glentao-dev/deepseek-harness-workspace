#!/usr/bin/env node
/**
 * 重启后自检：确认能力中心真的在运行的 DSH 里生效了。
 *
 *   node tools/verify-live.mjs [--url http://127.0.0.1:7747] [--wait 60]
 *
 * 检查四层，从外到内：
 *   1) HTTP：GET /capability-pack/index.json 是否 200（说明 Host 插件起来了、路由注册了）
 *   2) 数据：索引里的 counts / 技能数 / 连接器数是否合理
 *   3) 状态：boot.json 里最近一次启动是否"正常"（30 秒存活标记）
 *   4) 安装：profile 的三处登记（依赖 / bundles / Loader 行）是否齐全
 *
 * 为什么要这个脚本：插件是不是真的加载了，只能看运行时，不能看文件是否存在。
 * 重启后跑一次，比在界面里翻日志快。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DSH_HOME, BOOT_FILE, INDEX_FILE, STATE_DIR } from '../lib/paths.mjs';

const LOADED_FILE = join(STATE_DIR, 'loaded.json');
const ROUTES_FILE = join(STATE_DIR, 'routes.json');
const FAILED_FILE = join(STATE_DIR, 'apply-failed.json');

const argv = process.argv.slice(2);
const getArg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const url = (getArg('--url', process.env.DSH_WEB_URL || 'http://127.0.0.1:7747')).replace(/\/+$/, '');
const waitSec = Number(getArg('--wait', '0'));
const profileName = getArg('--profile', process.env.DSH_PROFILE || 'desktop');
const profileDir = join(DSH_HOME, 'profiles', profileName);

let failures = 0;
const ok = (msg) => console.log(`  ok   ${msg}`);
const bad = (msg, hint) => { failures += 1; console.log(`  FAIL ${msg}`); if (hint) console.log(`       → ${hint}`); };
const info = (msg) => console.log(`  ·    ${msg}`);

async function probe() {
  const res = await fetch(`${url}/capability-pack/index.json`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, status: res.status, data: await res.json() };
}

async function main() {
  console.log(`能力中心 · 运行时自检`);
  console.log(`  URL      ${url}`);
  console.log(`  profile  ${profileName}`);

  console.log('\n[1] HTTP 路由');
  let hit = null;
  const deadline = Date.now() + waitSec * 1000;
  for (;;) {
    try {
      hit = await probe();
      break;
    } catch (e) {
      if (Date.now() >= deadline) { hit = { ok: false, error: e.message }; break; }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  if (!hit.ok) {
    bad(`GET /capability-pack/index.json 不通（${hit.status ?? hit.error}）`,
      '插件没生效。先确认已重启 DSH；再跑 node tools/doctor.mjs check');
    if (hit.status === 404) {
      info('404 通常有三种原因：①重启前跑的检查；②Loader 行没进 profile patch；③插件 apply 抛错被跳过');
      const patch = join(profileDir, 'cordis.patch.yml');
      if (existsSync(patch)) {
        const text = readFileSync(patch, 'utf8');
        info(`profile patch 里有 Loader 行：${/^\s*-\s*id:\s*capability-pack\s*$/m.test(text) ? '是' : '否'}`);
      }
      info('日志里找：grep capability-pack ~/.dsh/logs/*.log | tail -20');
    }
  } else {
    ok(`路由可达（HTTP ${hit.status}）`);
    const d = hit.data;
    const c = d.counts ?? {};
    console.log('\n[2] 索引数据');
    info(`技能 ${c.skills ?? '?'} · 已加载 ${c.installed ?? '?'} · 可加载 ${c.available ?? '?'} · 预设 ${c.presets ?? '?'} · 连接器 ${c.mcp ?? '?'}`);
    if (Number(c.skills) > 0) ok('索引非空'); else bad('索引为空', '跑 node tools/build-index.mjs');
    if (Number(c.installed) > 0) ok('有已加载技能'); else info('没有已加载技能（首次运行可能正常）');
    if (Number(c.installed) > 200) bad(`已加载 ${c.installed} 个，明显过多`, '确认技能根里没有把整个仓库摊平到顶层');
    if (d.builtAt) info(`索引构建于 ${d.builtAt}`);
  }

  console.log('\n[3] 插件加载痕迹');
  if (existsSync(FAILED_FILE)) {
    try {
      const f = JSON.parse(readFileSync(FAILED_FILE, 'utf8'));
      bad(`上次激活失败：${f.message}`, `详见 ${FAILED_FILE}`);
      info(`时间 ${f.at} · 版本 ${f.version}`);
      if (f.stack) info(f.stack.split('\n').slice(0, 3).join(' / '));
    } catch { bad('apply-failed.json 存在但读不出内容'); }
  } else if (existsSync(LOADED_FILE)) {
    const l = JSON.parse(readFileSync(LOADED_FILE, 'utf8'));
    ok(`模块被加载过（v${l.version}，pid ${l.pid}，${l.at}）`);
    if (!hit.ok) info('导入成功但路由不通：多半是 apply 抛错（看 apply-failed.json）或路由注册被跳过');
  } else {
    bad('模块从未被加载：Loader 没有导入这个包',
      '检查 profile patch 的 name 是否等于包名、node_modules 里是否有包体');
  }

  console.log('\n[4] 启动守卫');
  if (existsSync(BOOT_FILE)) {
    const b = JSON.parse(readFileSync(BOOT_FILE, 'utf8'));
    info(`启动次数 ${b.attempts} · 连续未完成 ${b.crashCount} · 最近正常 ${b.lastCleanAt ?? '无'}`);
    if ((b.crashCount ?? 0) === 0) ok('上次启动已标记为成功'); else bad(`连续 ${b.crashCount} 次未完成启动`, '用 bin/dsh-safe.cmd 以安全模式启动，再逐个排查插件');
  } else {
    info('还没有 boot.json（插件尚未运行过）');
  }

  console.log('\n[5] 安装登记');
  const pkgFile = join(profileDir, 'package.json');
  if (existsSync(pkgFile)) {
    const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
    const dep = pkg.dependencies?.['dsh-capability-pack'];
    const bundled = pkg.dsh?.profile?.bundles?.includes('dsh-capability-pack');
    dep ? ok(`依赖：${dep}`) : bad('profile 依赖里没有 dsh-capability-pack');
    bundled ? ok('已在 dsh.profile.bundles') : bad('不在 dsh.profile.bundles');
    if (existsSync(join(profileDir, 'node_modules', 'dsh-capability-pack', 'index.js'))) ok('node_modules 里有包体');
    else bad('node_modules 缺包体', '重新跑 node tools/install.mjs');
  } else {
    bad(`找不到 ${pkgFile}`);
  }

  const patch = join(profileDir, 'cordis.patch.yml');
  if (existsSync(patch)) {
    const text = readFileSync(patch, 'utf8');
    /^\s*-\s*id:\s*capability-pack\s*$/m.test(text) ? ok('profile patch 有 Loader 行') : bad('profile patch 缺 Loader 行', 'node tools/install.mjs 会补上');
  }

  if (existsSync(INDEX_FILE)) info(`索引文件 ${INDEX_FILE}`);
  if (existsSync(join(STATE_DIR, 'safe-mode.flag'))) info('注意：安全模式标记存在，插件会被跳过 → node tools/doctor.mjs safe-mode off');

  console.log(failures === 0 ? '\n结论：能力中心已生效。' : `\n结论：${failures} 项未通过（见上面 FAIL）。`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(`自检脚本出错：${e.message}`);
  process.exit(2);
});
