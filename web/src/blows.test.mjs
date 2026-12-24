// node --test src/blows.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { hardness, HEARD, passing, SEEN, seen } from './blows.ts';

const head = [0, 1.6, 0];
/** A shot along +z past the head, `x` m to the side (you look to -z: +x is your right). */
const pass = (x, w = 'rifle', y = 1.6) => passing([x, y, -30], [x, y, 60], head, 0, w);

test('a shot by your right ear is on your right, whichever way it flies', () => {
  const r = pass(0.8), l = pass(-0.8);
  assert.ok(Math.abs(r.side - 1) < 1e-9 && Math.abs(l.side + 1) < 1e-9);
  assert.ok(r.at[0] > 0.7 && l.at[0] < -0.7);
  const back = passing([0.8, 1.6, 60], [0.8, 1.6, -30], head, 0, 'rifle');
  assert.ok(back.side > 0.99 && back.way[2] < 0);
  // Turned about, the same shot is on your left.
  assert.ok(passing([0.8, 1.6, -30], [0.8, 1.6, 60], head, Math.PI, 'rifle').side < -0.99);
});

test('near it darkens the view, further on you only hear it, further still nothing', () => {
  assert.ok(pass(0.4).dark > pass(1.2).dark && pass(1.2).dark > 0);
  assert.equal(pass(SEEN + 0.05).dark, 0);
  assert.ok(pass(SEEN + 0.05).loud > 0.2);
  assert.ok(pass(HEARD - 0.1).loud < 0.02);
  assert.equal(pass(HEARD), null);
  let last = 2;
  for (let x = 0.1; x < HEARD; x += 0.1) { const p = pass(x); assert.ok(p.loud < last); last = p.loud; }
});

test('only a rifle and a sniper crack', () => {
  for (const w of ['rifle', 'sniper']) assert.ok(pass(0.5, w).crack > 0.7, w);
  for (const w of ['pistol', 'shotgun', 'laser']) assert.equal(pass(0.5, w).crack, 0, w);
});

test('fired beside you, or ending before you and far off, it is not a pass', () => {
  assert.equal(passing([0.3, 1.5, -3], [0.3, 1.5, 60], head, 0, 'rifle'), null);
  assert.equal(passing([0, 1.6, -40], [0, 1.6, -10], head, 0, 'rifle'), null);
  assert.equal(passing([0, 1.6, 5], [0, 1.6, 90], head, 0, 'rifle'), null, 'fired away from you');
});

test('a shot into the wall you hide behind goes by you; one that ends in you is a hit, not a pass', () => {
  assert.ok(passing([0, 1.6, -40], [0.2, 1.7, -0.9], head, 0, 'rifle').dark > 0.4);
  for (const y of [0.3, 1.1, 1.65]) assert.equal(passing([0, 1.6, -40], [0.1, y, -0.2], head, 0, 'rifle'), null, `at ${y} m`);
  assert.ok(passing([0, 2.4, -40], [0, 2.4, 40], head, 0, 'rifle').dark > 0, 'over your head it goes by');
});

test('straight through the ear it still has a place to be heard from', () => {
  const p = pass(0);
  assert.ok(Math.hypot(...p.at) > 0.5 && p.at.every(Number.isFinite) && Number.isFinite(p.side));
});

test('a hit weighs by what it takes', () => {
  assert.ok(hardness(5) > 0.2 && hardness(5) < 0.35);
  assert.ok(hardness(20) > 0.5 && hardness(20) < 0.65);
  assert.equal(hardness(60), 1);
  assert.equal(hardness(150), 1);
  assert.equal(hardness(-3), 0);
});

test('a push as you see it: from ahead it goes back, from the left it goes right', () => {
  assert.ok(seen(0, 1, 0).ahead < -0.99); // pushed to +z while you look to -z
  assert.ok(seen(1, 0, 0).right > 0.99);
  const q = seen(1, 0, Math.PI / 2); // looking to -x, pushed to +x
  assert.ok(q.ahead < -0.99 && Math.abs(q.right) < 1e-9);
});
