// What a bang does to the people about: node --test src/world/fright.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FRIGHT_M, hear, held, LOOK_K, lot } from './fright.ts';

const who = (id, x, z, can = 'all') => ({ id, x, z, can, pace: 4.5 });
const crowd = (r, can) => Array.from({ length: 200 }, (_, id) => who(id, Math.cos(id) * r, Math.sin(id) * r, can));

test('near by most run off, away from it, and some duck; nobody at once or all together', () => {
  const all = crowd(15).map((h) => [h, hear(h, null, 'rifle', 0, 0, 100)]);
  const ducks = all.filter(([, f]) => f.way === 'duck').length;
  assert.ok(ducks > 40 && ducks < 100, `${ducks} of 200 duck`);
  const starts = all.map(([, f]) => f.at - 100);
  assert.ok(Math.min(...starts) > 0.15 && Math.max(...starts) < 0.75);
  assert.ok(Math.max(...starts) - Math.min(...starts) > 0.3);
  for (const [h, f] of all) {
    assert.ok(Math.abs(Math.hypot(f.dx, f.dz) - 1) < 1e-9);
    assert.ok((f.dx * h.x + f.dz * h.z) / 15 > 0.8, 'away from the bang');
  }
});

test('further off they look up, and beyond that nobody notices', () => {
  const far = FRIGHT_M.pistol + 5;
  for (const h of crowd(far)) assert.equal(hear(h, null, 'pistol', 0, 0, 0).way, 'look');
  for (const h of crowd(FRIGHT_M.pistol * LOOK_K + 1)) assert.equal(hear(h, null, 'pistol', 0, 0, 0), null);
  for (const h of crowd(FRIGHT_M.impact + 1)) assert.equal(hear(h, null, 'impact', 0, 0, 0), null);
});

test('one who may only look never runs or ducks; one with a child runs and never ducks', () => {
  for (const h of crowd(3, 'look')) assert.equal(hear(h, null, 'blast', 0, 0, 0).way, 'look');
  for (const h of crowd(3, 'run')) assert.equal(hear(h, null, 'blast', 0, 0, 0).way, 'run');
});

test('more shots keep it going; one who looked up starts running when they come close', () => {
  const h = who(7, 10, 0, 'run');
  const f = hear(h, null, 'rifle', 0, 0, 0);
  const first = f.until;
  assert.equal(hear(h, f, 'rifle', 0, 0, 5), f);
  assert.ok(f.until >= first + 4);
  const l = hear(who(7, 60, 0), null, 'rifle', 0, 0, 0);
  assert.equal(l.way, 'look');
  assert.notEqual(hear(who(7, 60, 0), l, 'rifle', 40, 0, 1).way, 'look');
});

test('a shot ahead of one who runs turns it round', () => {
  const h = who(3, 10, 0, 'run');
  const f = hear(h, null, 'rifle', 0, 0, 0);
  assert.ok(f.dx > 0);
  hear(h, f, 'rifle', 20, 0, 1);
  assert.ok(f.dx < 0);
});

test('against a wall it turns off within half a second, running free it goes straight on', () => {
  const f = hear(who(3, 10, 0, 'run'), null, 'rifle', 0, 0, 0);
  const was = [f.dx, f.dz];
  for (let i = 0; i < 30; i++) held(f, 10, 0, 0.07, 0.07, 1 / 60);
  assert.deepEqual([f.dx, f.dz], was);
  for (let i = 0; i < 20; i++) held(f, 10, 0, 0, 0.07, 1 / 60);
  assert.ok(f.dx * was[0] + f.dz * was[1] < 0.5);
  assert.ok(f.dx > 0, 'not back towards the bang');
});

test('cornered, it ducks if it may, else it stands and looks', () => {
  for (const [can, way] of [['all', 'duck'], ['run', 'look']]) {
    const h = crowd(10, can).find((c) => hear(c, null, 'rifle', 0, 0, 0).way === 'run');
    const f = hear(h, null, 'rifle', 0, 0, 0);
    for (let i = 0; i < 150; i++) if (f.way === 'run') held(f, h.x, h.z, 0, 0.07, 1 / 60);
    assert.equal(f.way, way);
  }
});

test('behind a counter they only duck, near by, and stay down as long as it goes on', () => {
  for (const h of crowd(10, 'duck')) {
    const f = hear(h, null, 'rifle', 0, 0, 0);
    assert.equal(f.way, 'duck');
    for (let t = 1; t < 30; t++) hear(h, f, 'rifle', 0, 0, t);
    assert.equal(f.way, 'duck');
    assert.ok(f.until > 33);
  }
  for (const h of crowd(60, 'duck')) assert.equal(hear(h, null, 'rifle', 0, 0, 0)?.way ?? 'look', 'look');
});

test('the lots are even', () => {
  const n = Array.from({ length: 1000 }, (_, i) => lot(i, 5));
  assert.ok(Math.abs(n.reduce((a, b) => a + b) / 1000 - 0.5) < 0.04);
});
