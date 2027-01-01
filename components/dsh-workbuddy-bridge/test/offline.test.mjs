import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildCatalog } from '../lib/catalog.mjs';
import { tokenize, scoreEntry, parseFrontmatter, formatParams } from '../lib/text.mjs';

function write(file, text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }

test('frontmatter parser reads block descriptions and simple values', () => {
  const md = ['---', 'name: demo-skill', 'display_name: 演示技能', 'description_zh: |', '  第一行', '  第二行', 'description_en: Demo', '---', '# Body'].join('\n');
  const fm = parseFrontmatter(md);
  assert.equal(fm.data.name, 'demo-skill');
  assert.equal(fm.data.display_name, '演示技能');
  assert.equal(fm.data.description_zh, '第一行\n第二行');
  assert.match(fm.body, /^# Body/);
});

test('short ASCII terms match whole words, not substrings of unrelated words', () => {
  const bad = scoreEntry('视频 AI', { name: 'baidu-netdisk', id: 'baidu-netdisk', description: '网盘助手' });
  assert.ok(bad < 2.5, `unexpected match score ${bad}`);
  const good = scoreEntry('视频 AI', { name: 'AI Video Generator', id: 'ai-video', description: 'AI video' });
  assert.ok(good > 10, `expected a real match, got ${good}`);
});

test('Chinese task synonyms expand to English skill terms', () => {
  const terms = tokenize('制作分镜和配音文案');
  for (const t of ['storyboard', 'voiceover', 'script']) assert.ok(terms.includes(t), `missing ${t}`);
});

test('formatParams marks required fields', () => {
  assert.equal(formatParams({ type: 'object', properties: { num: {}, count: {}, order_by: {} }, required: ['num'] }), 'num*, count, order_by');
  assert.equal(formatParams({ type: 'object', properties: {} }), '无参数');
});

test('catalog scans user skills, expert packs and connector plugins with dedupe', () => {
  const wb = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-bridge-fixture-'));
  try {
    write(path.join(wb, 'skills', 'demo-skill', 'SKILL.md'), ['---', 'name: demo-skill', 'display_name: 演示技能', 'description_zh: 用户安装版本', '---', '# demo'].join('\n'));
    write(path.join(wb, 'plugins', 'cache', 'workbuddy-builtin', 'sample', '1.0.0', 'skills', 'demo-skill', 'SKILL.md'), ['---', 'name: demo-skill', 'description_zh: 内置旧版本', '---', '# old'].join('\n'));
    write(path.join(wb, 'plugins', 'cache', 'workbuddy-builtin', 'sample', '1.0.0', 'skills', 'cache-only', 'SKILL.md'), ['---', 'name: cache-only', 'description_zh: 仅缓存技能', '---', '# cache'].join('\n'));
    const expertDir = path.join(wb, 'plugins', 'cache', 'experts', 'demo-expert', '1.0.0');
    write(path.join(expertDir, '.codebuddy-plugin', 'plugin.json'), JSON.stringify({ name: 'demo-expert', version: '1.0.0', expertType: 'agent', displayName: { zh: '演示专家' }, displayDescription: { zh: '演示专家描述' }, agents: ['./agents/demo.md'] }));
    write(path.join(expertDir, 'agents', 'demo.md'), '# 演示专家\n按步骤执行。');
    write(path.join(expertDir, 'skills', 'expert-skill', 'SKILL.md'), ['---', 'name: expert-skill', 'description: 专家附带技能', '---', '# expert skill'].join('\n'));
    const connDir = path.join(wb, 'plugins', 'cache', 'workbuddy-connector-plugins-official', 'demo-conn', '0.1');
    write(path.join(connDir, 'mcp.json'), JSON.stringify({ mcpServers: { 'demo-conn': { type: 'streamable-http', url: 'https://example.invalid/mcp' } } }));
    write(path.join(connDir, '.codebuddy-plugin', 'plugin.json'), JSON.stringify({ name: 'demo-conn', description: 'demo connector', extensions: { 'ai.workbuddy': { display: { name: { zh: '演示连接器' }, description: { zh: '演示连接器描述' } }, auth: { mode: 'server-side' } } } }));
    write(path.join(wb, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'demo-conn@official': [{ installPath: connDir, lastUpdated: '2026-12-31T00:00:00.000Z' }] } }));
    const cat = buildCatalog({ wbHome: wb });
    assert.equal(cat.stats.experts, 1);
    assert.equal(cat.stats.connectors, 1);
    assert.equal(cat.skills.get('demo-skill').description, '用户安装版本');
    assert.equal(cat.skills.get('demo-skill').priority, 3);
    assert.ok(cat.skills.has('cache-only'));
    assert.ok(cat.skills.has('expert-skill'));
    const ex = cat.experts.get('demo-expert');
    assert.equal(ex.name, '演示专家');
    assert.deepEqual(ex.bundledSkills, ['expert-skill']);
    assert.ok(fs.existsSync(ex.agentFiles[0]));
    const conn = cat.connectors.get('demo-conn');
    assert.equal(conn.name, '演示连接器');
    assert.equal(conn.transport, 'http');
    assert.equal(conn.url, 'https://example.invalid/mcp');
  } finally { fs.rmSync(wb, { recursive: true, force: true }); }
});