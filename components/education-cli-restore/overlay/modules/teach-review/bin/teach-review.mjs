#!/usr/bin/env node
// teach-review — SM-2 间隔重复：按知识点或逐题建卡、到期列表、评分推进。
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, emit, ok, fail, readText, readJson, writeJson, todayStr, LIBRARY_DIR } from '../../../package/lib/modkit.mjs';

const action = process.argv[2] ?? 'selfcheck';
const { flags } = parseArgs(process.argv.slice(3));
const LIB = LIBRARY_DIR;
const ITEMS = path.join(LIB, 'items.jsonl');
const FILE = path.join(LIB, 'review', 'schedule.json');
const today = () => (flags.today ? String(flags.today) : todayStr());

function load() {
  if (!fs.existsSync(FILE)) return { schemaVersion: 1, updatedAt: null, cards: [] };
  const s = readJson(FILE, { schemaVersion: 1, updatedAt: null, cards: [] });
  if (!Array.isArray(s.cards)) s.cards = [];
  return s;
}
function loadItems() {
  if (!fs.existsSync(ITEMS)) return [];
  return readText(ITEMS).split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
}
function applyRatings(cards, ratings) {
  const byId = new Map(cards.map((c) => [c.id, c]));
  let applied = 0; const skipped = [];
  for (const r of ratings) {
    const c = byId.get(r.id);
    if (!c) { skipped.push(r.id); continue; }
    const q = Math.max(0, Math.min(5, Number(r.quality ?? r.q ?? 3)));
    if (q < 3) { c.lapses = (c.lapses ?? 0) + 1; c.reps = 0; c.interval = 1; c.ease = Math.max(1.3, (c.ease ?? 2.5) - 0.2); }
    else {
      c.reps = (c.reps ?? 0) + 1;
      c.ease = Math.max(1.3, (c.ease ?? 2.5) + (0.1 - (5 - q) * 0.08));
      c.interval = c.reps === 1 ? 1 : (c.reps === 2 ? 6 : Math.max(1, Math.round((c.interval ?? 1) * c.ease)));
    }
    c.last = today(); c.lastQuality = q;
    const d = new Date(`${today()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + c.interval);
    c.due = d.toISOString().slice(0, 10);
    applied += 1;
  }
  return { applied, skipped };
}

if (action === 'selfcheck') {
  const s = load();
  emit(ok({ file: FILE, cards: s.cards.length, due: s.cards.filter((c) => c.due <= today()).length, updatedAt: s.updatedAt }));
} else if (action === 'schedule') {
  const s = load();
  const input = flags.in ? readJson(path.resolve(String(flags.in)), null) : (flags.grade || flags.subject ? { grade: flags.grade ? Number(flags.grade) : null, subject: flags.subject ?? null } : null);
  if (!input) emit(fail('BAD_INPUT', '缺少 --grade（按题库初始化）或 --in（评分记录 JSON）'));
  const items = loadItems();
  if (!items.length) emit(fail('NO_LIBRARY', '题库为空', '先重建题库'));
  const by = flags.by === 'item' ? 'item' : 'kp';
  const seen = new Set(s.cards.map((c) => c.id));
  const limit = Number(flags.limit ?? 0);
  const grade = input.grade ? Number(input.grade) : (flags.grade ? Number(flags.grade) : null);
  let added = 0;
  if (grade || flags.subject) {
    const subject = flags.subject ? String(flags.subject) : (input.subject ?? null);
    const pool = items.filter((i) => (!grade || Number(i.grade) === grade) && (!subject || subject === 'all' || i.subject === subject));
    if (!pool.length) emit(fail('NO_MATCH', '该条件下没有题目', '换 --grade / --subject'));
    if (by === 'item') {
      for (const it of pool) {
        if (limit && added >= limit) break;
        if (seen.has(it.id)) continue;
        seen.add(it.id); added += 1;
        s.cards.push({ id: it.id, kind: 'item', kp: it.kp, kpName: it.kpName, subject: it.subject, grade: it.grade, stem: it.stem,
          ease: 2.5, interval: 0, reps: 0, lapses: 0, due: today(), last: null, lastQuality: null });
      }
    } else {
      const kpSeen = new Set(s.cards.filter((c) => c.kind === 'kp').map((c) => c.kp));
      for (const it of pool) {
        if (limit && added >= limit) break;
        if (kpSeen.has(it.kp)) continue;
        kpSeen.add(it.kp); added += 1;
        s.cards.push({ id: `kp:${it.kp}`, kind: 'kp', kp: it.kp, kpName: it.kpName, subject: it.subject, grade: it.grade,
          ease: 2.5, interval: 0, reps: 0, lapses: 0, due: today(), last: null, lastQuality: null });
      }
    }
  }
  const ratings = Array.isArray(input) ? input : (input.ratings ?? []);
  const applied = applyRatings(s.cards, ratings);
  if (added === 0 && ratings.length === 0) emit(fail('NO_CHANGE', '没有新增卡片，也没有评分记录', '检查 --grade / --subject / --in'));
  const out = { schemaVersion: 1, updatedAt: new Date().toISOString(), cards: s.cards };
  writeJson(FILE, out);
  emit(ok({ file: FILE, by, added, cards: s.cards.length, rated: applied.applied, skipped: applied.skipped, due: s.cards.filter((c) => c.due <= today()).length },
    applied.skipped.length ? [{ code: 'UNKNOWN_CARD_IDS', message: `未匹配到卡片：${applied.skipped.slice(0, 5).join(', ')}` }] : []));
} else if (action === 'rate') {
  if (!flags.in) emit(fail('BAD_INPUT', '缺少 --in（ratings.json）'));
  const raw = readJson(path.resolve(String(flags.in)), null);
  if (!raw) emit(fail('BAD_INPUT', `无法读取评分文件：${flags.in}`));
  const ratings = Array.isArray(raw) ? raw : (raw.ratings ?? []);
  if (!ratings.length) emit(fail('BAD_INPUT', 'ratings 为空'));
  const s = load();
  const applied = applyRatings(s.cards, ratings);
  if (!applied.applied) emit(fail('NO_MATCH', '评分记录没有匹配到任何卡片', '先用 edu review schedule --grade 8 建卡'));
  s.updatedAt = new Date().toISOString();
  writeJson(FILE, s);
  emit(ok({ file: FILE, rated: applied.applied, skipped: applied.skipped, cards: s.cards.length, due: s.cards.filter((c) => c.due <= today()).length },
    applied.skipped.length ? [{ code: 'UNKNOWN_CARD_IDS', message: `未匹配到卡片：${applied.skipped.slice(0, 5).join(', ')}` }] : []));
} else if (action === 'due') {
  const s = load();
  const d = today();
  const allDue = s.cards.filter((c) => c.due <= d).sort((a, b) => String(a.due).localeCompare(String(b.due)));
  const limit = Math.max(1, Math.min(500, Number(flags.limit ?? 50) || 50));
  emit(ok({ today: d, due: allDue.length, cards: allDue.slice(0, limit) }, allDue.length ? [] : [{ code: 'NOTHING_DUE', message: '今天没有到期卡片' }]));
} else emit(fail('UNKNOWN_ACTION', `未知动作：${action}`, 'selfcheck | schedule | rate | due'));
