// Feet on stairs (net/stairs.ts): the risers found where they are, strides of whole treads, landings with the foot on its tread.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAIR, Stairs, footOver, onGround, swungOn, swungUp } from './stairs.ts';

/** A flight along -z: `n` risers of `rise` m, `going` m apart, the first at z = -from. */
const flight = (rise, going, n, from = 0.5) => (x, z) => rise * Math.min(n, Math.max(0, Math.floor((-z - from) / going) + 1));
const looked = (ground, at = 0, far = 1.5) => {
  const s = new Stairs();
  s.look(0, -at, 0, -1, ground(0, -at), far, ground);
  return s;
};

test('it finds the risers, going up and going down', () => {
  for (const [rise, going] of [[0.175, 0.28], [0.2, 0.24], [0.17, 0.3], [-0.175, 0.28], [-0.2, 0.24]]) {
    const s = looked(flight(rise, going, 14), 0);
    assert.ok(Math.abs(s.going - going) < 0.012, `${going}: ${s.going}`);
    assert.ok(Math.abs(s.rise - rise) < 1e-6);
    s.at.forEach((r, i) => assert.ok(Math.abs(r - (0.5 + going * i)) < 0.01));
  }
});

test('in the middle of a flight it knows the steps behind too', () => {
  const g = flight(0.175, 0.28, 14);
  const s = looked(g, 2);
  assert.ok(s.at[0] < 0 && s.at.length > 5);
  for (let d = -0.45; d < 1.4; d += 0.05) if (s.at.every((r) => Math.abs(r - d) > 0.012)) assert.ok(Math.abs(s.h(d) - g(0, -2 - d)) < 1e-6, `${d}`);
});

test('flat ground, a slope and a wall are no stairs', () => {
  assert.equal(looked(() => 0).at.length, 0);
  for (const steep of [0.36, 0.7, 1.2]) assert.equal(looked((x, z) => -z * steep).at.length, 0);
  assert.equal(looked((x, z) => (z < -0.6 ? 1.2 : 0)).at.length, 0);
});

test('it looks again only after some way or a turn, and straight on only at the new end', () => {
  let n = 0;
  const g = flight(0.175, 0.28, 14);
  const s = new Stairs();
  const ground = (x, z) => (n++, g(x, z));
  s.look(0, 0, 0, -1, 0, 1.2, ground);
  const first = n;
  assert.ok(first < 45, `${first} looks`);
  for (let d = 0; d < STAIR.again - 0.01; d += 0.02) s.look(0, -d, 0, -1, 0, 1.2, ground);
  assert.equal(n, first);
  for (let d = STAIR.again; d < 4; d += 0.07) s.look(0, -d, 0, -1, g(0, -d), 1.2, ground);
  assert.ok((n - first) / 15 < 16, `${(n - first) / 15} looks each time`);
  // What it knows then is what a look from there finds.
  const at = -s.s(0, 0); // where it looked last
  const fresh = looked(g, at, 1.2);
  assert.equal(s.at.length, fresh.at.length);
  s.at.forEach((r, i) => assert.ok(Math.abs(r - fresh.at[i]) < 0.02, `${r} ${fresh.at[i]}`));
  for (let d = -0.4; d < 1.2; d += 0.05) if (s.at.every((r) => Math.abs(r - d) > 0.02)) assert.ok(Math.abs(s.h(d) - g(0, -at - d)) < 1e-6, `${d}`);
  n = 0;
  s.look(0, -at, 0.3, -0.954, g(0, -at), 1.2, ground);
  assert.ok(n > 20);
});

test('a stride is a whole number of treads, one or two walking, no more than a leg can take running', () => {
  const s = looked(flight(0.175, 0.28, 14));
  for (const [step, pace, n] of [[0.54, 0.7, 1], [0.74, 1.4, 2], [0.93, 2.45, 3], [1.23, 3.5, 4]]) assert.ok(Math.abs(s.fit(step, pace) / s.going - n) < 0.01, `${pace} m/s: ${s.fit(step, pace) / s.going}`);
  assert.equal(looked(() => 0).fit(0.74, 1.4), 0.74);
});

test('a foot comes down on one tread: its toes clear of the riser, going down its heel', () => {
  const { front, back } = footOver(1);
  const up = looked(flight(0.175, 0.28, 14));
  const down = looked(flight(-0.175, 0.28, 14));
  for (let d = 0; d < 1.2; d += 0.03) {
    const a = up.place(d, front, back);
    assert.ok(Math.abs(a - d) <= STAIR.shift, `moved ${a - d}`);
    assert.ok(up.h(a + front) - up.h(a + (front - back) / 2) < 1e-6, 'toes no higher than the tread under the middle of the foot');
    for (const r of up.at) assert.ok(!(a + front > r + 1e-9 && a < r - 0.03), `toes in the riser at ${r}: ${a}`);
    const b = down.place(d, front, back);
    for (const r of down.at) assert.ok(!(b - back < r - 1e-9 && b > r), `heel in the riser at ${r}: ${b}`);
  }
});

test('each foot takes as many treads, and what is a little further off does not change that', () => {
  const s = looked(flight(0.175, 0.28, 30), 0, 6);
  const { front, back } = footOver(1);
  const mid = (front - back) / 2;
  const tread = (d) => s.at.filter((r) => r <= d).length;
  const step = s.fit(0.93, 2.45); // three treads
  let on = s.place(0.6, front, back);
  let lands = 0.6;
  for (let i = 0; i < 4; i++) {
    lands += step + [0.08, -0.09, 0.07, -0.08][i];
    const next = s.place(lands, front, back, on + mid);
    assert.equal(tread(next + mid) - tread(on + mid), 3, `step ${i}`);
    on = next;
  }
});

test('the way of a foot in the air: over every tread, without a jump', () => {
  for (const rise of [0.175, -0.175]) {
    const s = looked(flight(rise, 0.28, 14));
    let most = 0;
    for (let d = 0; d < 1.4; d += 0.01) {
      assert.ok(s.line(d) >= s.h(d) - 1e-9, `${d}`);
      most = Math.max(most, Math.abs(s.line(d + 0.01) - s.line(d)));
    }
    assert.ok(most < 0.01 * (0.175 / 0.28) * 1.1, `${most}`);
  }
});

test('the first riser up in front of the toes', () => {
  const up = looked(flight(0.175, 0.28, 14));
  assert.ok(Math.abs(up.wall(0.3, 1) - 0.5) < 0.01);
  assert.ok(Number.isNaN(up.wall(0.52, 0.7)));
  assert.ok(Number.isNaN(looked(flight(-0.175, 0.28, 14)).wall(0, 1.4)));
});

test('the hips go up in a line: no jump, at the flight\'s own slope', () => {
  const s = looked(flight(0.175, 0.28, 14));
  let most = 0;
  for (let d = 0; d < 1.4; d += 0.01) most = Math.max(most, s.ramp(d + 0.01) - s.ramp(d));
  assert.ok(most / 0.01 < (0.175 / 0.28) * 1.08, `${most / 0.01}`);
  assert.ok(Math.abs(s.steep(1) - 0.625) < 0.04);
});

test('a foot rises early going up and comes down late going down', () => {
  assert.ok(swungUp(0.4, true) > 0.65 && swungUp(1, true) === 1);
  assert.ok(swungUp(0.4, false) < 0.1 && swungUp(1, false) === 1);
});

test('a foot is on the ground over half its stride walking, less the faster it runs', () => {
  assert.ok(onGround(false, 1.4) > 0.5);
  assert.ok(onGround(true, 2.45) < 0.5 && onGround(true, 3.5) < onGround(true, 2.45) && onGround(true, 9) >= 0.3);
  assert.ok(swungOn(0) === 1 && Math.abs(swungOn(1)) < 1e-9 && Math.abs(swungOn(0.5) - 0.5) < 1e-9);
  for (let u = 0; u < 1; u += 0.05) assert.ok(swungOn(u + 0.05) <= swungOn(u));
});
