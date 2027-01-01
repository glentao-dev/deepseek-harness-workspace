import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildCatalog, nativeSkillName, nativeExpertName } from '../lib/catalog.mjs';
import { parseFrontmatter } from '../lib/text.mjs';
import { SessionManager } from '../lib/session-manager.mjs';
import { makeSkillProvider } from '../index.js';

function write(file, text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
function fixture() {
  const wb = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-experts-fixture-'));
  write(path.join(wb, 'skills', 'user-skill', 'SKILL.md'), ['---', 'name: user-skill', 'display_name: 用户技能', 'description_zh: 用户安装版本', '---', '# user skill'].join('\n'));
  write(path.join(wb, 'plugins', 'cache', 'workbuddy-builtin', 'sample', '1.0.0', 'skills', 'user-skill', 'SKILL.md'), ['---', 'name: user-skill', 'description_zh: 内置旧版本', '---', '# old'].join('\n'));
  write(path.join(wb, 'plugins', 'cache', 'workbuddy-builtin', 'sample', '1.0.0', 'skills', 'cache-only', 'SKILL.md'), ['---', 'name: cache-only', 'description: 仅缓存技能', '---', '# cache'].join('\n'));
  const expertDir = path.join(wb, 'plugins', 'cache', 'experts', 'demo-expert', '1.0.0');
  write(path.join(expertDir, '.codebuddy-plugin', 'plugin.json'), JSON.stringify({ name: 'demo-expert', version: '1.0.0', expertType: 'agent', displayName: { zh: '演示专家' }, profession: { zh: '演示职业' }, displayDescription: { zh: '插件描述' }, agents: ['./agents/demo.md'] }));
  write(path.join(expertDir, 'agents', 'demo.md'), ['---', 'name: demo-expert', 'description: 当用户需要演示时使用', '---', '# 演示专家', '按步骤执行。'].join('\n'));
  write(path.join(expertDir, 'skills', 'expert-skill', 'SKILL.md'), ['---', 'name: expert-skill', 'description: 专家附带技能', '---', '# expert skill'].join('\n'));
  return wb;
}

test('frontmatter parser and native name helpers', () => {
  const fm = parseFrontmatter(['---', 'name: demo', 'description: |', '  line1', '  line2', '---', '# body'].join('\n'));
  assert.equal(fm.data.description, 'line1\nline2');
  assert.equal(nativeSkillName('Report_Audit'), 'wb-skill-report-audit');
  assert.equal(nativeExpertName('AI.Video Expert'), 'wb-expert-ai-video-expert');
});

test('catalog scans installed experts, skills and bundled skills', () => {
  const wb = fixture();
  try {
    const cat = buildCatalog({ wbHome: wb });
    assert.equal(cat.stats.experts, 1);
    assert.equal(cat.skills.get('user-skill').description, '用户安装版本');
    assert.ok(cat.skills.has('cache-only'));
    assert.ok(cat.skills.has('expert-skill'));
    const e = cat.experts.get('demo-expert');
    assert.equal(e.name, '演示专家');
    assert.equal(e.profession, '演示职业');
    assert.deepEqual(e.bundledSkills, ['expert-skill']);
    assert.match(e.description, /当用户需要演示时使用/);
  } finally { fs.rmSync(wb, { recursive: true, force: true }); }
});

test('native skill provider lists prefixed experts and skills and returns full content', async () => {
  const wb = fixture();
  try {
    const cat = buildCatalog({ wbHome: wb }); const provider = makeSkillProvider(() => cat);
    const listed = await provider.list(); assert.equal(listed.complete, true);
    const names = listed.candidates.map((c) => c.name);
    assert.ok(names.includes('wb-expert-demo-expert')); assert.ok(names.includes('wb-skill-user-skill')); assert.ok(names.includes('wb-skill-expert-skill'));
    const expertSkill = await provider.get(listed.candidates.find((c) => c.name === 'wb-expert-demo-expert'));
    assert.match(expertSkill.content, /# 演示专家/); assert.match(expertSkill.content, /wb-skill-expert-skill/);
    const normalSkill = await provider.get(listed.candidates.find((c) => c.name === 'wb-skill-user-skill'));
    assert.match(normalSkill.content, /# user skill/); assert.match(normalSkill.content, /资源目录:/);
    assert.equal(normalSkill.resourceBase.kind, 'directory');
  } finally { fs.rmSync(wb, { recursive: true, force: true }); }
});

test('session manager applies, switches, persists, restores and clears a persona', async () => {
  const wb = fixture(); const data = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-experts-data-'));
  try {
    const cat = buildCatalog({ wbHome: wb }); let disposed = 0; const applied = [];
    const makeAgent = (id) => ({ id, ctx: { plugin: async (_plugin, config) => { applied.push(config); return { dispose: async () => { disposed += 1; } }; } } });
    const agent = makeAgent('session-a');
    const mockCtx = { agents: { get: (id) => (id === agent.id ? agent : undefined), list: () => [agent] }, logger: { warn() {} } };
    const manager = new SessionManager({ ctx: mockCtx, catalog: { get: () => cat }, config: { dataDir: data, maxChars: 60000 } });
    const st = await manager.selectExpert(agent, 'demo-expert');
    assert.equal(st.applied, true); assert.equal(st.expert.id, 'demo-expert'); assert.equal(st.skillCount, 1);
    assert.match(applied[0].prompt, /# 演示专家/); assert.equal(applied[0].bundledSkills[0].nativeName, 'wb-skill-expert-skill');
    const restored = makeAgent('session-a'); const manager2 = new SessionManager({ ctx: { agents: { get: () => restored, list: () => [restored] }, logger: { warn() {} } }, catalog: { get: () => cat }, config: { dataDir: data, maxChars: 60000 } });
    await manager2.onAgentCreated(restored); const st2 = await manager2.getStatus('session-a');
    assert.equal(st2.applied, true); assert.equal(st2.expert.id, 'demo-expert');
    await manager.selectExpert(agent, 'demo-expert'); assert.ok(disposed >= 1, 'switching should dispose previous fiber');
    const cleared = await manager.clear('session-a'); assert.equal(cleared.expert, null); assert.equal(cleared.applied, false);
  } finally { fs.rmSync(wb, { recursive: true, force: true }); fs.rmSync(data, { recursive: true, force: true }); }
});