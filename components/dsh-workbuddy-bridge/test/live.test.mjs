import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createBridge } from '../lib/bridge.mjs';

const live = process.env.WORKBUDDY_LIVE_TEST === '1';
const bridge = createBridge({});
const hasTencent = Boolean(bridge.catalog().connectors.get('tencent-docs'));
const hasIma = Boolean(bridge.catalog().connectors.get('ima-mcp'));
const hasBaidu = Boolean(bridge.catalog().connectors.get('baidu-netdisk'));

test('live: local catalog sees installed experts, skills and connectors', { skip: !live }, () => {
  const c = bridge.catalog();
  assert.ok(c.stats.experts >= 1, 'expected installed experts');
  assert.ok(c.stats.skills >= 20, 'expected installed skills');
  assert.ok(c.stats.connectors >= 1, 'expected installed connectors');
});

test('live: video task routes to WorkBuddy video expert and video skill', { skip: !live }, async () => {
  const d = await bridge.routeData({ task: '帮我把这个视频创意写成30秒AI视频脚本，包含分镜和配音文案', limit: 5 });
  assert.equal(d.experts[0]?.id, 'ai-video-script');
  assert.equal(d.skills[0]?.id, 'video-generator');
});

test('live: report audit task routes to report-audit skill first', { skip: !live }, async () => {
  const d = await bridge.routeData({ task: '帮我审核资产评估报告，在Word里插入批注', limit: 3 });
  assert.equal(d.skills[0]?.id, 'report-audit');
});

test('live: Tencent Docs recent-files task routes to manage.recent_online_file', { skip: !live || !hasTencent }, async () => {
  const d = await bridge.routeData({ task: '查看我腾讯文档最近浏览的文件', limit: 5 });
  assert.equal(d.connectorTools[0]?.id, 'tencent-docs:manage.recent_online_file');
});

test('live: ima task routes to ima-mcp skill and knowledge search tools', { skip: !live || !hasIma }, async () => {
  const d = await bridge.routeData({ task: '在ima知识库搜索项目资料', limit: 3 });
  assert.equal(d.skills[0]?.id, 'ima-mcp');
  assert.equal(d.connectorTools[0]?.connectorId, 'ima-mcp');
  assert.match(d.connectorTools[0]?.toolName || '', /search_knowledge/);
});

test('live: Baidu Netdisk task surfaces quota and root listing tools', { skip: !live || !hasBaidu }, async () => {
  const d = await bridge.routeData({ task: '查看百度网盘根目录和剩余空间', limit: 5 });
  const names = d.connectorTools.filter((x) => x.connectorId === 'baidu-netdisk').map((x) => x.toolName);
  assert.ok(names.includes('get_quota'), 'get_quota should be routed');
  assert.ok(names.includes('file_list'), 'file_list should be routed');
  assert.equal(names[0], 'get_quota');
});

test('live: expert and skill content can be loaded for the current DSH model', { skip: !live }, () => {
  const expert = bridge.load({ kind: 'expert', id: 'ai-video-script', maxChars: 1200 });
  assert.match(expert, /\[WorkBuddy 专家已载入/);
  assert.match(expert, /AI视频脚本创作专家/);
  assert.match(expert, /当前 DSH 模型/);
  const skill = bridge.load({ kind: 'skill', id: 'report-audit', maxChars: 1200 });
  assert.match(skill, /\[WorkBuddy 技能已载入/);
  assert.match(skill, /report-audit/);
  assert.match(skill, /资源目录:/);
  assert.match(bridge.load({ kind: 'expert', id: 'remotion-video-generator', maxChars: 800 }), /随专家附带技能:/);
});

test('live: connector tool lists are discovered from all three connectors', { skip: !live }, async () => {
  if (hasTencent) { const r = await bridge.connector({ connector: 'tencent-docs', limit: 5 }); assert.match(r, /共 521 个工具/); }
  if (hasIma) { const r = await bridge.connector({ connector: 'ima-mcp', limit: 5 }); assert.match(r, /共 21 个工具/); }
  if (hasBaidu) { const r = await bridge.connector({ connector: 'baidu-netdisk', query: '剩余空间' }); assert.match(r, /get_quota/); }
});

test('live: read-only connector calls work for Tencent Docs, ima and Baidu Netdisk', { skip: !live }, async () => {
  if (hasTencent) { const r = await bridge.connector({ connector: 'tencent-docs', tool: 'manage.get_storage_space', arguments: {} }); assert.match(r, /"total"/); assert.match(r, /WorkBuddy 连接器工具执行完成/); }
  if (hasIma) { const r = await bridge.connector({ connector: 'ima-mcp', tool: 'get_notebook_list', arguments: { limit: 1 } }); assert.match(r, /note_folder_infos/); }
  if (hasBaidu) { const r = await bridge.connector({ connector: 'baidu-netdisk', tool: 'get_quota', arguments: {} }); assert.match(r, /"errno":0/); }
});

test('live: decrypted connector tokens never leak into outputs or tool caches', { skip: !live }, async () => {
  for (const id of ['tencent-docs', 'ima-mcp', 'baidu-netdisk']) {
    const conn = bridge.catalog().connectors.get(id); if (!conn) continue;
    const headers = bridge.hub.credentials.headersFor(id);
    const token = headers.Authorization || headers.authorization || '';
    assert.ok(token.length > 10, `expected a local WorkBuddy credential for ${id}`);
    const out = await bridge.connector({ connector: id, tool: 'no_such_tool', arguments: {}, timeoutMs: 1500 });
    assert.ok(!out.includes(token), `token leaked in error for ${id}`);
    const tools = await bridge.hub.getTools(conn); assert.ok(Array.isArray(tools.tools));
    const cf = bridge.hub._cacheFile(id);
    if (fs.existsSync(cf)) { const cache = fs.readFileSync(cf, 'utf8'); assert.ok(!cache.includes(token), `token leaked into cache for ${id}`); assert.ok(!/authorization/i.test(cache)); }
    assert.ok(!bridge.status().includes(token));
  }
});