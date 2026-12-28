import assert from 'node:assert/strict';
import test from 'node:test';
import { TreadField } from './treadField.ts';

const WALK = { aside: 0.5, under: 0.2, flat: 0.6, stay: 8 };
const DT = 1 / 60;
const walk = (f, from, to, speed, as = WALK, who = 'me') => {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  for (let s = 0; s <= long; s += speed * DT) {
    f.go(who, from[0] + ((to[0] - from[0]) * s) / long, from[1] + ((to[1] - from[1]) * s) / long, as, DT);
    f.step(DT);
  }
};

test('grass is held aside by the legs and lies the way you went', () => {
  const f = new TreadField(160, 0.2);
  walk(f, [0, 0], [4, 0], 1.5);
  const [ax, az] = f.at(4, 0.3), [bx, bz] = f.at(4, -0.3);
  assert.ok(az > 0.1 && bz < -0.1, `either side leans away: ${az}, ${bz}`);
  assert.ok(ax > 0 && bx > 0, 'and a little along');
  for (let i = 0; i < 90; i++) f.step(DT);
  const [x, z, flat] = f.at(2.1, 0.1);
  assert.ok(flat > 0.3 && x > 0.2 && Math.abs(z) < x + 0.3, `the trail lies: ${x}, ${z}, ${flat}`);
  assert.deepEqual(f.at(2.1, 1.5), [0, 0, 0], 'further off nothing moved');
});

test('let go, a stem swings past its place and settles, and the trail comes up', () => {
  const f = new TreadField(160, 0.2);
  walk(f, [0, 0], [4, 0], 1.5);
  let past = 0;
  for (let i = 0; i < 60; i++) {
    f.step(DT);
    past = Math.min(past, f.at(4, 0.3)[1]);
  }
  assert.ok(past < -0.05, `it went past: ${past}`);
  for (let i = 0; i < 60 * 60; i++) f.step(DT);
  assert.equal(f.count, 0, 'after a minute nothing is left');
  assert.ok(f.bytes.every((v, i) => v === (i % 4 < 2 ? 128 : 0)), 'and the picture is as new');
});

test('no gaps behind a fast car at a low frame rate, none over a jump', () => {
  const f = new TreadField(160, 0.2);
  const tyre = { aside: 0.2, under: 0.12, flat: 1, stay: 25 };
  for (let x = -8; x <= 8; x += 14 / 25) {
    f.go('wheel', x, 0.1, tyre, 1 / 25);
    f.step(1 / 25);
  }
  for (let x = -7.9; x < 7.6; x += 0.2) assert.ok(f.at(x, 0.1)[2] > 0.5, `a gap at ${x}`);
  const g = new TreadField(160, 0.2);
  g.go('me', -6, 0, WALK, DT);
  g.go('me', 6, 0, WALK, DT);
  assert.deepEqual(g.at(0, 0), [0, 0, 0]);
});

test('what lies half a side behind is forgotten, and never shows at its double', () => {
  const f = new TreadField(160, 0.2);
  walk(f, [0, 0], [2, 0], 1.5);
  f.middle(17, 0);
  f.step(DT);
  assert.deepEqual(f.at(0.1, 0.1), [0, 0, 0]);
  // A cell taken by its double's place starts anew.
  const g = new TreadField(160, 0.2);
  walk(g, [15, 0], [15.2, 0], 1.5);
  g.middle(-10, 0);
  g.go('you', -16.9, 0.1, WALK, DT);
  assert.ok(g.at(-16.9, 0.1)[2] > 0 && g.at(15.1, 0.1)[2] === 0);
});

test('a blast lays it flat outward', () => {
  const f = new TreadField(160, 0.2);
  f.blast(0, 0, 3);
  for (let i = 0; i < 60; i++) f.step(DT);
  assert.ok(f.at(1.1, 0.1)[0] > 0.3 && f.at(-1.1, 0.1)[0] < -0.3 && f.at(0.1, 1.1)[1] > 0.3);
  assert.ok(f.at(2.7, 0.1)[2] < f.at(0.9, 0.1)[2]);
});

test('nothing in it is ever not a number', () => {
  const f = new TreadField(64, 0.2);
  for (let i = 0; i < 400; i++) {
    f.go(i % 3, Math.sin(i) * 5, Math.cos(i * 1.7) * 5, { aside: 0.6, under: 0.3, flat: 1, stay: 3 }, i % 7 ? DT : 0);
    if (i % 50 === 0) f.blast(Math.sin(i) * 3, 0, 3);
    f.step(i % 11 ? DT : 0.5);
    for (const v of f.at(Math.sin(i) * 5, Math.cos(i * 1.7) * 5)) assert.ok(Number.isFinite(v) && Math.abs(v) < 6);
  }
});
