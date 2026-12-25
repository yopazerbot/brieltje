import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BESIDE, SADDLE_NEAR, saddleTime, Saddling, sideOf, through } from './bikeBoard.ts';
import { STAND } from './bikeStand.ts';

// Getting on a bike and off it (world/bikeBoard.ts): a step to its side, the leg over the rack, the hips onto the saddle;
// off it the same backwards. The bike: the middle at the origin, its nose along -z, standing on its rider's left foot.

const dt = 1 / 60;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const seat = (v = 0) => ({
  x: 0, y: 1, z: 0.35, yaw: -Math.PI, roll: 0.2, pitch: 0, root: { x: -0.2, y: 0.09, z: 0.3 },
  bike: { pedals: [v3(-0.36, 0, 0.22), v3(0.13, 0.42, -0.02)], tilt: [0.5, 0], stands: v ? 0 : 1, grips: [v3(-0.29, 1, -0.08), v3(0.29, 1, -0.08)], bars: [{}, {}], at: { x: 0, y: 0, z: 0, yaw: 0, v } },
});
const copy = (s) => ({ root: v3(s.root.x, s.root.y, s.root.z), feet: s.bike.pedals.map((p) => p.clone()), hands: s.bike.grips.map((p) => p.clone()), yaw: s.yaw + Math.PI, holds: !!s.bike.bars });
/** Every frame of getting on from `from`. */
function on(from, s = seat()) {
  const way = new Saddling(s, from);
  const rows = [];
  while (!way.sits && rows.length < 200) rows.push(copy(way.on(dt, s)));
  return rows;
}
const fastest = (rows, of) => Math.max(...rows.slice(1).map((r, i) => of(r).distanceTo(of(rows[i])) / dt));
const LEFT = { x: -0.95, y: 0, z: 0.5, yaw: 0.6 };
const RIGHT = { x: 0.9, y: 0, z: 0.4, yaw: -1 };

test('a smooth line goes through its points and stands still at both ends', () => {
  const at = [0, 0.3, 0.6, 1], v = [0, 2, -1, 3];
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(through(at, v, at[i]) - v[i]) < 1e-9);
  assert.ok(Math.abs(through(at, v, 0.001)) < 1e-3 && Math.abs(through(at, v, 0.999) - 3) < 1e-3);
});

test('from the left it is the right leg that goes over, behind the saddle and clear of the rack', () => {
  assert.equal(sideOf(seat(), LEFT), -1);
  assert.deepEqual([...BESIDE.stands], [STAND.at[1], -STAND.at[0]], 'the foot they stand on is where it stands on a bike at rest');
  const rows = on(LEFT);
  const over = rows.findIndex((r) => r.feet[1].x > 0);
  assert.ok(over > 0);
  assert.ok(rows[over].feet[1].y > 0.85, `${rows[over].feet[1].y} m up as it crosses (the rack is 0.76 m high)`);
  assert.ok(rows[over].feet[1].z > 0.5, 'behind the saddle');
  assert.ok(rows.slice(over - 6).every((r) => r.feet[0].y < 0.06), 'the left foot stands meanwhile');
});

test('from the right it is the left leg, and it stands before the right foot goes up to its pedal', () => {
  assert.equal(sideOf(seat(), RIGHT), 1);
  const rows = on(RIGHT);
  const over = rows.findIndex((r) => r.feet[0].x < 0);
  assert.ok(rows[over].feet[0].y > 0.85 && rows[over].feet[0].z > 0.5);
  assert.ok(rows[over].feet[1].y < 0.06);
  assert.ok(rows.slice(20).every((r) => Math.min(r.feet[0].y, r.feet[1].y) < 0.08), 'always a foot on the ground');
});

test('it starts as they stood, feet and hands where they had them, and ends as it rides', () => {
  const from = { ...LEFT, feet: [v3(-1.2, 0.03, 0.3), v3(-0.8, 0, 0.6)], hands: [v3(-1, 1.2, 0.1), v3(-0.8, 1.2, 0.1)] };
  const rows = on(from), s = seat(), a = rows[0], b = rows.at(-1);
  for (const i of [0, 1]) {
    assert.ok(a.feet[i].distanceTo(from.feet[i]) < 0.03 && a.hands[i].distanceTo(from.hands[i]) < 0.03);
    assert.ok(b.feet[i].distanceTo(s.bike.pedals[i]) < 0.03 && b.hands[i].distanceTo(s.bike.grips[i]) < 1e-6);
  }
  assert.ok(Math.hypot(a.root.x - from.x, a.root.z - from.z) < 0.03 && Math.abs(a.yaw - from.yaw) < 0.05);
  assert.ok(b.root.distanceTo(v3(s.root.x, s.root.y, s.root.z)) < 0.02 && b.holds && !a.holds);
});

test('no foot, hand or hip leaps, on or off, from either side', () => {
  for (const from of [LEFT, RIGHT, { x: -0.75, y: 0, z: -0.1, yaw: 0 }, { x: 0.3, y: 0, z: 1.7, yaw: 0 }]) {
    const rows = on(from);
    assert.ok(rows.length * dt > 0.8 && rows.length * dt < 1.8, `${rows.length} frames`);
    const s = seat(), way = new Saddling(s, from, true), off = [copy(s)];
    while (!way.ends && off.length < 200) off.push(copy(way.off(dt, from)));
    assert.ok(Math.abs(off.length - rows.length) < 4);
    assert.ok(Math.hypot(off.at(-1).root.x - from.x, off.at(-1).root.z - from.z) < 1e-6, 'on their feet where they stand');
    for (const r of [rows, off]) {
      for (const i of [0, 1]) assert.ok(fastest(r, (q) => q.feet[i]) < 7.5 && fastest(r, (q) => q.hands[i]) < 7, `${fastest(r, (q) => q.feet[i])}, ${fastest(r, (q) => q.hands[i])}`);
      assert.ok(fastest(r, (q) => q.root) < 3.5, `${fastest(r, (q) => q.root)} ${from.x}`);
    }
  }
});

test('riding off at once the foot they stand on is on its pedal, and it goes quicker', () => {
  const s = seat(2.5);
  s.bike.pedals[0].set(-0.13, 0.16, 0.24);
  const rows = on(LEFT, s);
  assert.ok(rows.length < on(LEFT).length * 0.7);
  assert.ok(rows.slice(Math.ceil(rows.length * 0.4)).every((r) => r.feet[0].distanceTo(s.bike.pedals[0]) < 0.06));
});

for (const [name, there] of [['left', LEFT], ['right', RIGHT]]) {
  // (0.35 s late, a jumpy network, it was taken for walking off: the last half of getting off in 0.2 s)
  for (const late of [0.02, 0.12, 0.35, 0.5]) {
    test(`as others see it, off at the ${name}: their place comes beside the bike ${late} s later, and that is no walking off`, () => {
      const s = seat(), way = new Saddling(s, LEFT, true), rows = [copy(way.on(dt, s))];
      for (let i = 0; !way.ends && i < 200; i++) {
        const k = Math.min(1, Math.max(0, (i * dt - late) / 0.05));
        rows.push(copy(way.off(dt, { ...there, x: there.x * k, z: there.z * k }, true)));
      }
      assert.ok(Math.abs(rows.length * dt - late - 0.05 - saddleTime(s, there)) < 0.15, `${(rows.length * dt).toFixed(2)} s`);
      assert.ok(fastest(rows, (r) => r.root) < 4, `hips ${fastest(rows, (r) => r.root).toFixed(1)} m/s`);
      for (const i of [0, 1]) assert.ok(fastest(rows, (r) => r.feet[i]) < 9, `foot ${i} ${fastest(rows, (r) => r.feet[i]).toFixed(1)} m/s`);
      assert.ok(Math.hypot(rows.at(-1).root.x - there.x, rows.at(-1).root.z - there.z) < 0.02, 'and they stand where they are');
      assert.ok(rows.every((r) => r.root.x * Math.sign(there.x) > -0.21), 'on their own side of the bike all the way'); // (it leans on its rider's left foot: 0.2 m)
    });
  }
}

test('off it their feet and hands go to where they stand now, not back to where they were as they got on', () => {
  const s = seat(), there = { x: -0.75, y: 0, z: -0.1, yaw: 0 }; // others give no feet of their own as they get off
  const way = new Saddling(s, { ...LEFT, feet: [v3(-1.05, 0, 0.6), v3(-0.85, 0, 0.6)], hands: [v3(-1.2, 0.8, 0.6), v3(-0.7, 0.8, 0.6)] }, true);
  let last = null;
  for (let i = 0; !way.ends && i < 200; i++) last = copy(way.off(dt, there, true));
  for (const i of [0, 1]) {
    const foot = last.feet[i], hand = last.hands[i];
    assert.ok(Math.hypot(foot.x - there.x, foot.z - there.z) < 0.25, `foot ${i} ${Math.hypot(foot.x - there.x, foot.z - there.z).toFixed(2)} m from where they stand`);
    assert.ok(Math.hypot(hand.x - there.x, hand.z - there.z) < 0.35, `hand ${i} ${Math.hypot(hand.x - there.x, hand.z - there.z).toFixed(2)} m from them`);
  }
});

test('walking off, away from it, or the bike ridden off by someone else: on their feet at once or nearly', () => {
  const walk = new Saddling(seat(), LEFT, true);
  let n = 0;
  const went = [];
  for (let x = LEFT.x; !walk.ends && n < 200; n++) went.push(copy(walk.off(dt, { ...LEFT, x: (x -= 2.4 * dt) })));
  assert.ok(n * dt < 0.8, `${n * dt} s`);
  assert.ok(fastest(went, (r) => r.root) < 9, `the hips after them at ${fastest(went, (r) => r.root).toFixed(1)} m/s, no leap (it was 14)`);
  const far = new Saddling(seat(), LEFT, true);
  far.off(dt, { ...LEFT, x: -SADDLE_NEAR - 3 }); // a teleport
  assert.ok(far.ends);
  const stays = new Saddling(seat(), LEFT, true); // another player whose place never leaves the bike's: off it all the same
  for (n = 0; !stays.ends && n < 200; n++) stays.off(dt, { x: 0, y: 0, z: 0, yaw: 0 }, true);
  assert.ok(n * dt > 0.8 && n * dt < 2.4, `${(n * dt).toFixed(2)} s`);
  const s = seat(), gone = new Saddling(s, LEFT, true);
  gone.off(dt, LEFT);
  assert.ok(!gone.ends);
  for (const g of s.bike.grips) g.z -= 3;
  gone.off(dt, LEFT);
  assert.ok(gone.ends);
  assert.ok(saddleTime(seat(), LEFT) < 1.3);
});
