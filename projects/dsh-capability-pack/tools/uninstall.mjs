#!/usr/bin/env node
/**
 * 卸载能力中心：从 profile 的 bundles / 依赖里摘掉，并删除复制进去的包。
 *
 *   node tools/uninstall.mjs [--profile desktop] [--keep-state]
 */
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DSH_HOME, STATE_DIR } from '../lib/paths.mjs';

const argv = process.argv.slice(2);
const getArg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const profileName = getArg('--profile', process.env.DSH_PROFILE || 'desktop');
const profileDir = join(DSH_HOME, 'profiles', profileName);
const file = join(profileDir, 'package.json');

if (!existsSync(file)) {
  console.error(`找不到 profile：${file}`);
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(file, 'utf8'));
cpSync(file, `${file}.bak-capability-pack-${Date.now()}`);

if (pkg.dependencies) delete pkg.dependencies['dsh-capability-pack'];
const bundles = pkg.dsh?.profile?.bundles;
if (Array.isArray(bundles)) {
  pkg.dsh.profile.bundles = bundles.filter((b) => b !== 'dsh-capability-pack');
}
writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

for (const dir of [join(profileDir, 'vendor', 'dsh-capability-pack'), join(profileDir, 'node_modules', 'dsh-capability-pack')]) {
  if (existsSync(dir)) { rmSync(dir, { recursive: true, force: true }); console.log(`已删除 ${dir}`); }
}

// Loader 行不删掉（YAML 块删除容易出错），改为追加一条 disabled 覆盖：
// 同 id 后出现的行说了算，效果等于停用，且随时能改回来。
const patchFile = join(profileDir, 'cordis.patch.yml');
if (existsSync(patchFile)) {
  const text = readFileSync(patchFile, 'utf8');
  if (/^\s*-\s*id:\s*capability-pack\s*$/m.test(text) && !/# uninstall/.test(text)) {
    cpSync(patchFile, `${patchFile}.bak-capability-pack-${Date.now()}`);
    writeFileSync(patchFile, text + [
      '',
      '# uninstall @ ' + new Date().toISOString(),
      '- id: capability-pack',
      '  disabled: true',
      '',
    ].join('\n'), 'utf8');
    console.log(`已在 ${patchFile} 追加停用覆盖`);
  }
}

if (!argv.includes('--keep-state')) {
  if (existsSync(STATE_DIR)) { rmSync(STATE_DIR, { recursive: true, force: true }); console.log(`已删除状态目录 ${STATE_DIR}`); }
}

console.log(`\n已从 profile ${profileName} 卸载。重启 DSH 生效。`);
console.log('注意：capability_load 装进 ~/.dsh/skills 的技能不会被自动删除（可能在别的项目也在用）。');
