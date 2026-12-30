#!/usr/bin/env node
/**
 * 重建能力索引（不启动 DSH 也能跑）。
 *
 *   node tools/build-index.mjs [--workspace DIR] [--quiet]
 *
 * 产物：
 *   ~/.dsh/state/capability-pack/index.json   给插件/界面用
 *   ~/.dsh/state/capability-pack/index.tsv    给人 grep 用
 */
import { buildIndex } from '../lib/indexer.mjs';
import { INDEX_FILE, INDEX_TSV } from '../lib/paths.mjs';

const argv = process.argv.slice(2);
const getArg = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

const workspace = getArg('--workspace') ?? process.cwd();
const quiet = argv.includes('--quiet');

const started = Date.now();
const index = buildIndex({ workspace, write: true });

if (quiet) {
  process.stdout.write(`${index.counts.skills}\t${index.counts.installed}\t${index.counts.mcp}\t${Date.now() - started}ms\n`);
} else {
  console.log('能力索引已重建');
  console.log(`  技能总数      ${index.counts.skills}`);
  console.log(`  已加载        ${index.counts.installed}`);
  console.log(`  可加载        ${index.counts.available}`);
  console.log(`  智能体预设    ${index.counts.presets}`);
  console.log(`  MCP 连接器    ${index.counts.mcp}（启用 ${index.counts.mcpEnabled}）`);
  console.log(`  索引文件      ${INDEX_FILE}`);
  console.log(`  文本索引      ${INDEX_TSV}`);
  console.log(`  耗时          ${Date.now() - started}ms`);
}
