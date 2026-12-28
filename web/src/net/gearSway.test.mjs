import assert from 'node:assert/strict';
import test from 'node:test';
import { AERIAL, HEM, HOLSTER, LEG, PACK, POUCH, Sway, tailOf, tipOf } from './gearSway.ts';

const TAIL = tailOf(0.33), TIP = tipOf(0.33);

// Hair, hems and worn gear have weight (net/gearSway.ts): they follow a moment later, go a little past, and come to rest.

/** A thing on a body at `at(t)` (m: x, y, z), for `secs` s at `fps`: every frame of it. */
function ride(how, at, { secs = 4, fps = 60 } = {}) {
  const s = new Sway(how), rows = [];
  for (let i = 0; i <= secs * fps; i++) {
    const t = i / fps, [x = 0, y = 1, z = 0] = at(t);
    s.step(1 / fps, x, y, z);
    rows.push({ t, x: s.x, y: s.y, z: s.z, far: Math.hypot(s.x, s.y, s.z), shown: Math.hypot(s.x, s.y, s.z) * s.shows });
  }
  return rows;
}
const between = (rows, a, b) => rows.filter((r) => r.t >= a && r.t <= b);
const most = (rows, of) => Math.max(...rows.map(of)), least = (rows, of) => Math.min(...rows.map(of));
const ALL = { AERIAL, HEM, HOLSTER, PACK, POUCH, TAIL, TIP, LEG };
/** Off at t 0.5 to `v` m/s along x in 0.2 s, and to a stand again at t 2 in 0.25 s: how far it has come. */
const run = (v) => (t) => {
  const a = Math.min(Math.max(t - 0.5, 0), 0.2), full = Math.min(Math.max(t - 0.7, 0), 1.3), b = Math.min(Math.max(t - 2, 0), 0.25);
  return [v * ((a * a) / 0.4 + full + b - (b * b) / 0.5)];
};

test('on a body that stands still nothing moves, and next to nothing on one that breathes', () => {
  for (const [name, how] of Object.entries(ALL)) {
    assert.equal(most(ride(how, () => [3, 1, -2]), (r) => r.far), 0, name);
    assert.ok(most(ride(how, (t) => [0.004 * Math.sin(t), 1 + 0.005 * Math.sin(1.5 * t)], { secs: 12 }), (r) => r.far) < 0.0008, name);
  }
});

test('setting off it stays behind, stopping it goes on, a little past its place and back, and hangs still soon after', () => {
  for (const [name, how] of Object.entries(ALL)) {
    const rows = ride(how, run(4), { secs: 7 });
    assert.ok(least(between(rows, 0.5, 0.9), (r) => r.x) < -0.006, `${name}: behind`);
    assert.ok(most(between(rows, 2, 2.5), (r) => r.x) > 0.006, `${name}: on as it stops`);
    const on = most(between(rows, 2, 2.6), (r) => r.x), past = least(between(rows, 2.1, 3.2), (r) => r.x);
    assert.ok(past < -0.0005 && past > -0.75 * on, `${name}: past its place, by less: ${past} after ${on}`);
    assert.ok(most(between(rows, how === TAIL || how === TIP ? 5 : 3.2, 7), (r) => r.far) < 0.0025, `${name}: at rest`);
  }
});

test('at an even speed gear hangs where it belongs, and a tail of hair trails a few centimetres', () => {
  for (const how of [PACK, POUCH, HOLSTER]) assert.ok(ride(how, (t) => [6 * t], { secs: 3 }).at(-1).far < 1e-6);
  const tail = ride(TAIL, (t) => [6 * t], { secs: 6 }).at(-1);
  assert.ok(tail.x < -0.03 && tail.x > -0.1 && tail.shown < TAIL.most, String(tail.x));
});

test('a stride makes a tail swing about once a second and never makes a pack loose', () => {
  // 2.8 steps a second: 3 cm up and down with each, 2 cm to a side with every other one.
  const stride = (t) => [0.02 * Math.sin(2 * Math.PI * 1.4 * t), 1 + 0.03 * Math.cos(2 * Math.PI * 2.8 * t), -4 * t];
  const tail = between(ride(TAIL, stride, { secs: 10 }), 6, 10), pack = between(ride(PACK, stride, { secs: 10 }), 6, 10);
  assert.ok(most(tail, (r) => r.x) > 0.012 && most(tail, (r) => r.x) < 0.09, String(most(tail, (r) => r.x)));
  assert.ok(most(pack, (r) => Math.abs(r.y)) > 0.005 && most(pack, (r) => r.shown) < PACK.most, String(most(pack, (r) => Math.abs(r.y))));
});

test('it is the same at 30, 60 and 144 pictures a second', () => {
  for (const [name, how] of Object.entries(ALL)) {
    const [slow, usual, fast] = [30, 60, 144].map((fps) => most(ride(how, run(3), { fps }), (r) => r.x));
    assert.ok(Math.abs(slow - usual) < 0.12 * usual && Math.abs(fast - usual) < 0.12 * usual, `${name}: ${slow} ${usual} ${fast}`);
  }
});

test('however hard it is thrown about, it shows no further than it may', () => {
  for (const [name, how] of Object.entries(ALL)) {
    const rows = ride(how, (t) => [3 * Math.sin(9 * t), 1 + 2 * Math.sin(13 * t), 2 * Math.cos(11 * t)], { secs: 8 });
    assert.ok(most(rows, (r) => r.shown) <= how.most && rows.every((r) => Number.isFinite(r.far)), name);
  }
});

test('a tail of hair never stands out level, and half a second after a hard turn it hangs again', () => {
  for (const long of [0.2, 0.33]) {
    const tail = tailOf(long), tip = tipOf(long);
    assert.ok((Math.asin((tail.most + tip.most) / long) * 180) / Math.PI < 30, 'both halves as far as they go (degrees)');
    // Its place on a head that turns by 150 degrees in 0.4 s, 12 cm from the middle, and then stands.
    const turn = (t) => ((a) => [0.12 * Math.sin(a), 1, 0.12 * Math.cos(a)])(2.6 * Math.min(1, Math.max(0, t - 0.5) / 0.4));
    const rows = ride(tail, turn), swung = most(rows, (r) => r.shown);
    assert.ok(swung > 0.02, String(swung));
    assert.ok(most(between(rows, 1.4, 4), (r) => r.shown) < 0.2 * swung, String(most(between(rows, 1.4, 4), (r) => r.shown)));
  }
});

test('put somewhere else, or not looked at for a while, it hangs still and goes on from there without a jolt', () => {
  const s = new Sway(PACK);
  let x = 0;
  const go = (dt, by) => s.step(dt, (x += by), 1, 0);
  for (let i = 0; i < 30; i++) go(1 / 60, 0.1);
  go(1 / 60, 400);
  assert.equal(s.x, 0);
  for (let i = 0; i < 30; i++) go(1 / 60, 0.1), assert.ok(Math.abs(s.x) < 1e-9, 'at the body\'s own speed at once');
  go(1.5, 9);
  assert.equal(s.x, 0);
  s.step(0, x + 5, 1, 0);
  assert.equal(s.x, 0, 'no time, no step');
  go(1 / 60, 0.1);
  s.afresh();
  go(1 / 60, 0.1);
  assert.equal(s.x, 0);
});
