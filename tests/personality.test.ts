import test from 'node:test';
import assert from 'node:assert/strict';
import { ANTIC_MS, gazeFromOffset, needsAt, pace, pickAntic, pickComment, seasonOf, urgencyFor } from '../src/shared/personality.js';

const at = (h: number, m = 0, day = 2) => new Date(2026, 11, 14 + ((day + 7 - 1) % 7), h, m);

test('necessidades variam com a hora do dia', () => {
  const noon = needsAt(at(13));
  const night = needsAt(at(3));
  assert.ok(noon.hunger > 0.8);
  assert.ok(night.sleepiness > 0.8);
  assert.ok(needsAt(at(10, 30)).energy > night.energy + 0.4);
  for (const h of [0, 6, 12, 18, 23]) {
    const n = needsAt(at(h), 999_999_999);
    for (const v of [n.energy, n.hunger, n.sleepiness]) assert.ok(v >= 0 && v <= 1);
  }
});

test('ritmo e travessuras dependem da energia', () => {
  assert.ok(pace(needsAt(at(10, 30))) > pace(needsAt(at(3))));
  const sleepy = { energy: 0.1, hunger: 0, sleepiness: 1 };
  const seq = (n: typeof sleepy) => {
    let i = 0;
    const r = () => ((i++ * 0.137) % 1);
    return Array.from({ length: 200 }, () => pickAntic(n, r));
  };
  const naps = seq(sleepy).filter((a) => a === 'suddenNap').length;
  const naps2 = seq({ energy: 1, hunger: 0, sleepiness: 0 }).filter((a) => a === 'suddenNap').length;
  assert.ok(naps > naps2);
  for (const a of Object.keys(ANTIC_MS)) assert.ok(ANTIC_MS[a as keyof typeof ANTIC_MS] > 0);
});

test('comentários', () => {
  const needs = needsAt(at(13));
  assert.match(pickComment({ now: at(13), todayPending: 1, idleMs: 0, needs }, () => 0) ?? '', /almoço|barriga/);
  const idle = pickComment({ now: at(11), todayPending: 1, idleMs: 30 * 60_000, needs: needsAt(at(11)) }, () => 0);
  assert.match(idle ?? '', /Estás aí/);
  assert.match(pickComment({ now: at(11), todayPending: 7, idleMs: 0, needs: needsAt(at(11)) }, () => 0.99) ?? '', /7 compromissos/);
  assert.equal(pickComment({ now: at(11, 0, 2), todayPending: 2, idleMs: 0, needs: { energy: 0.5, hunger: 0, sleepiness: 0 } }, () => 0.99), null);
});

test('olhar limitado a -1..1', () => {
  assert.deepEqual(gazeFromOffset(1000, -1000), { x: 1, y: -1 });
  assert.deepEqual(gazeFromOffset(0, 0), { x: 0, y: 0 });
});

test('estações do ano', () => {
  const d = (m: number, day: number) => new Date(2026, m - 1, day, 12);
  assert.equal(seasonOf(d(3, 19)), 'winter');
  assert.equal(seasonOf(d(3, 20)), 'spring');
  assert.equal(seasonOf(d(6, 20)), 'spring');
  assert.equal(seasonOf(d(6, 21)), 'summer');
  assert.equal(seasonOf(d(9, 22)), 'summer');
  assert.equal(seasonOf(d(9, 23)), 'autumn');
  assert.equal(seasonOf(d(12, 20)), 'autumn');
  assert.equal(seasonOf(d(12, 21)), 'winter');
  assert.equal(seasonOf(d(1, 15)), 'winter');
});

test('urgência perante um compromisso', () => {
  assert.equal(urgencyFor(null), 0);
  assert.equal(urgencyFor(120), 0);
  assert.equal(urgencyFor(30), 1);
  assert.equal(urgencyFor(10), 2);
  assert.equal(urgencyFor(4), 3);
  assert.equal(urgencyFor(-3), 0);
});
