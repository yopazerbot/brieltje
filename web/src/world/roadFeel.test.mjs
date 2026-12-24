import test from 'node:test';
import assert from 'node:assert/strict';
import { Joints, rattle, Roads, rolling, rush, treadOf } from './roadFeel.ts';

const line = (n, step, dx, dz, x0 = 0, z0 = 0) => Array.from({ length: n }, (_, k) => [x0 + dx * step * k, z0 + dz * step * k]).flat();
const wide = (n, a, b = a) => Array.from({ length: n }, () => [a, b]).flat();
// A street of slabs along +x (a joint every 5 m), asphalt crossing it at x = 50, clinkers far off.
const roads = new Roads([
  { p: line(41, 2.5, 1, 0), w: wide(41, 3), tread: 'concrete', every: 2 },
  { p: line(17, 2.5, 0, 1, 50, -20), w: wide(17, 2.5), tread: 'asphalt' },
  { p: line(5, 2.5, 0, 1, 300, 300), w: wide(5, 2), tread: 'concrete', every: 2, core: 1.2 },
]);

test('what a wheel rolls on comes from the ground, and slabs or asphalt from the streets', () => {
  assert.equal(treadOf(undefined), 'soft');
  assert.equal(treadOf('field_soil'), 'soft');
  assert.equal(treadOf('gravel'), 'gravel');
  assert.equal(treadOf('track'), 'gravel');
  assert.equal(treadOf('pave_grey'), 'clinker');
  assert.equal(treadOf('pave_light'), 'pavers');
  assert.equal(treadOf('road'), 'asphalt');
  assert.equal(roads.at(20, 1).tread, 'concrete');
  assert.equal(roads.at(50, 12).tread, 'asphalt');
  assert.equal(roads.at(20, 4), null, 'beside the street');
  assert.equal(roads.at(-30, 0), null, 'before it begins');
  assert.equal(roads.at(301.5, 305).tread, 'asphalt', 'the widening beside the slabs');
  assert.equal(roads.at(300.5, 305).tread, 'concrete');
});

test('where two streets meet, the one whose middle is nearer', () => {
  assert.equal(roads.at(50.2, 2.5).tread, 'asphalt');
  assert.equal(roads.at(48, 0.2).tread, 'concrete');
});

/** Drives along the slabs at `v` for `s` seconds: when each axle beats. */
function drive(v, s, z = 0, base = 2.9, fps = 60) {
  const joints = new Joints();
  const beats = [[], []];
  for (let i = 0; i < s * fps; i++) {
    const x = 6 + (v * i) / fps;
    if (joints.over(0, roads.at(x, z))) beats[0].push(i / fps);
    if (joints.over(1, roads.at(x - base, z))) beats[1].push(i / fps);
  }
  return beats;
}

test('each axle beats once on every joint, the back wheels a wheelbase later', () => {
  const v = 50 / 3.6;
  const [front, rear] = drive(v, 3);
  assert.equal(front.length, Math.floor((6 + v * 3 - 0.01) / 5) - 1);
  for (let i = 1; i < front.length; i++) assert.ok(Math.abs(front[i] - front[i - 1] - 5 / v) < 0.035);
  // The rear axle starts behind the first joint too: its first beat is on the joint at 5 m.
  const late = rear.find((t) => t > front[0]) - front[0];
  assert.ok(Math.abs(late - 2.9 / v) < 0.035, `${late}`);
});

test('no beat for standing on a joint, for being set down elsewhere or for changing street', () => {
  const j = new Joints();
  assert.equal(j.over(0, roads.at(10, 0)), false, 'the first time tells nothing');
  for (let i = 0; i < 20; i++) assert.equal(j.over(0, roads.at(10, 0)), false);
  assert.equal(j.over(0, roads.at(60, 0)), false, 'ten slabs on in one frame');
  assert.equal(j.over(0, roads.at(50, 12)), false, 'onto asphalt');
  assert.equal(j.over(0, null), false);
  assert.equal(j.over(0, roads.at(20, 0)), false, 'back from the grass');
  assert.equal(j.over(0, roads.at(19.9, 0)), true, 'and backwards it counts as well');
});

test('every surface has a voice of its own, and none is loud at a walk', () => {
  const v = 14;
  const a = rolling('asphalt', v), c = rolling('concrete', v), k = rolling('clinker', v), g = rolling('gravel', v), s = rolling('soft', v);
  assert.ok(c.rush > a.rush * 1.2 && c.cut > a.cut * 1.2, 'slabs brighter and louder than asphalt');
  assert.ok(k.drone > 0.9 && Math.abs(k.hum - 133) < 3, 'clinkers hum, at 50 km/h about 133 Hz');
  assert.ok(rolling('clinker', 8).hum < k.hum * 0.6, 'lower when slower');
  assert.equal(a.drone, 0);
  assert.ok(g.grit > 0.9 && a.grit === 0 && s.grit < 0.2);
  assert.ok(s.cut < a.cut);
  for (const t of ['asphalt', 'concrete', 'pavers', 'clinker', 'gravel', 'soft']) {
    const slow = rolling(t, 1.4);
    assert.ok(slow.rush < 0.02 && slow.drone < 0.05 && slow.hiss === 0, t);
    const most = rolling(t, 60);
    assert.ok(most.rush <= 0.19 && most.hum <= 420 && most.drone <= 1 && most.grit <= 1, t);
  }
});

test('water hisses on what is hard, snow dulls it all', () => {
  assert.equal(rolling('asphalt', 14, 0).hiss, 0);
  assert.ok(rolling('asphalt', 14, 1).hiss > 0.02);
  assert.equal(rolling('soft', 14, 1).hiss, 0);
  const snow = rolling('concrete', 14, 0, 1), dry = rolling('concrete', 14);
  assert.ok(snow.cut < dry.cut * 0.6 && snow.rush < dry.rush && snow.grit > 0.2 && snow.drone === 0);
});

test('a rough road shakes harder than a smooth one, more with speed, and never more than all of it', () => {
  const at = (t, v) => rattle(t, v).hard;
  assert.ok(at('asphalt', 14) < 0.1, 'smooth asphalt at 50 km/h is all but still');
  const order = ['asphalt', 'concrete', 'pavers', 'clinker', 'gravel', 'soft'].map((t) => at(t, 14));
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1]);
  for (const t of ['asphalt', 'soft']) for (let v = 0; v < 80; v++) assert.ok(at(t, v + 1) >= at(t, v) && at(t, v) <= 1);
  assert.equal(at('soft', 0), 0);
  assert.ok(rattle('soft', 14).rate < rattle('clinker', 14).rate);
});

test('the view widens from 25 km/h, half of it by 60 and nearly all by 130', () => {
  assert.equal(rush(25 / 3.6), 0);
  assert.ok(Math.abs(rush(58 / 3.6) - 0.5) < 0.03);
  assert.ok(rush(130 / 3.6) > 0.88 && rush(200) <= 1);
});
