// Where things stand at the jumping course (world/jumpPlace.ts): nothing solid in a horse's way round it, a way in wide
// enough to ride through, its own horses free in their bays with an open way out, the portal clear of all of it, the hearts
// near by free, and everybody who watches outside the rail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bayOf, CALL, callPos, callRun, callTime } from '../../shared/horseCall.mjs';
import { PORTALS, REACH } from '../../shared/portals.mjs';
import { ridingLine } from '../../shared/testRide.mjs';
import { BAYS, COURSE, jumpLamps, jumpSolids, PADS, place, WATCHERS, worn } from './jumpPlace.ts';

const solids = jumpSolids(() => 0), F = COURSE.fences;
/** m from (x, z) to a ring of corners; 0 inside it. */
function off(ring, x, z) {
  let best = Infinity, inside = false;
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(ax + dx * k - x, az + dz * k - z));
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  });
  return inside ? 0 : best;
}
const nearest = (x, z) => Math.min(...solids.map((s) => off(s.p[0], x, z)));

test('nothing solid within a metre of the line round the course, at a canter and at a gallop', () => {
  for (const R of [7, 7.8]) {
    const line = ridingLine(COURSE, { x: COURSE.start.x - F[0].dx * 6, z: COURSE.start.z - F[0].dz * 6, a: Math.atan2(F[0].dz, F[0].dx) }, 0, R);
    const worst = line.reduce((w, [x, z]) => Math.min(w, nearest(x, z)), Infinity);
    assert.ok(worst > 1, `a turn of ${R} m: ${worst.toFixed(2)} m`);
  }
});

test('the way in is open, and leads to the first fence', () => {
  for (let u = -44; u < -30; u += 0.25) assert.ok(nearest(...place(u, 0)) > 1.5, `at ${u}`);
});

test('each fence is open between its stands, for the whole width between the flags', () => {
  for (const f of F) for (const s of [-1.3, 0, 1.3]) for (let a = -3; a < f.deep[1] + 3; a += 0.25) {
    assert.ok(nearest(f.x + f.dx * a + f.rx * s, f.z + f.dz * a + f.rz * s) > 0.4, `fence ${f.no}, ${s} m aside, ${a} m`);
  }
});

test('hearts near by stay free to walk to', () => {
  const { places } = JSON.parse(readFileSync(new URL('../../shared/hearts.json', import.meta.url), 'utf8'));
  const by = places.filter((p) => Math.hypot(p.x - COURSE.ring.x, p.z - COURSE.ring.z) < 90);
  assert.ok(by.length >= 2);
  for (const p of by) assert.ok(nearest(p.x, p.z) > 2 && !COURSE.inRing(p.x, p.z, 2), p.id);
});

test('who watches, the lamps and the solids: outside the ring, and apart', () => {
  for (const { at, sits } of WATCHERS) {
    assert.ok(Math.abs(at[1]) > COURSE.ring.half[1] + 0.5, String(at));
    if (!sits) assert.ok(nearest(...place(...at)) > 0.3, `${at} stands in something`);
    else assert.ok(nearest(...place(...at)) === 0, `${at} sits on a bale`);
  }
  for (const l of jumpLamps(() => 0)) assert.ok(!COURSE.inRing(l.x, l.z, 0.2) && nearest(l.x, l.z) > 0.2, `${l.x} ${l.z}`);
});

test('its own horses: each free in its bay, open in front, and a way from there to the way in', () => {
  const own = JSON.parse(readFileSync(new URL('../../shared/horses.json', import.meta.url), 'utf8')).herd.filter((h) => h.yaw !== undefined);
  assert.equal(own.length, BAYS.u.length - 1);
  own.forEach(({ loop: [[x, z]], yaw, pad }, i) => {
    const nose = [Math.sin(yaw), Math.cos(yaw)], side = [nose[1], -nose[0]], at = (a, b) => nearest(x + nose[0] * a + side[0] * b, z + nose[1] * a + side[1] * b);
    // (the block it is: world/horses.ts, 2.3 m long and 0.6 wide)
    for (const a of [-1, 0, 1.3]) for (const b of [-0.3, 0.3]) assert.ok(at(a, b) > 0.35, `horse ${i}: ${at(a, b).toFixed(2)} m from a pole`);
    for (let a = 1.3; a < 8; a += 0.25) assert.ok(at(a, 0) > 0.8, `horse ${i}: something ${a} m before it`);
    const [u, v] = COURSE.toRing(x, z);
    assert.ok(u > BAYS.u[i] && u < BAYS.u[i + 1] && v > BAYS.v[0] && v < BAYS.v[1] + 0.5, 'in its own bay');
    assert.equal(PADS[i], pad);
  });
  // Out of the bays and round to the way in: nothing in between.
  for (let k = 0; k <= 1; k += 0.05) assert.ok(nearest(...place(-43.6 + 2 * k, -11 * (1 - k))) > 1.2, `${k}`);
});

test('called with a whistle a horse comes out of its bay between the poles, then round to its caller before the bays', () => {
  const herd = JSON.parse(readFileSync(new URL('../../shared/horses.json', import.meta.url), 'utf8')).herd, own = herd.filter((h) => h.yaw !== undefined);
  const p = PORTALS.find((q) => q.id === 'jumping'), callers = [p.out, place(-40, 0), place(-60, -8), place(-46, 14)];
  own.forEach((h, i) => callers.forEach(([cx, cz], k) => {
    const bay = bayOf(h), c = { ...callRun(bay, cx, cz, bay), at: 0 }, end = callTime(c);
    let was = callPos(c, 0), least = Infinity;
    assert.deepEqual([was.x, was.z, was.heading], [bay.x, bay.z, bay.yaw]);
    for (let ms = 0; ms <= end + 20; ms += 1000 / 60) {
      const now = callPos(c, ms), n = [Math.sin(now.heading), Math.cos(now.heading)];
      for (const a of [-1, 0, 1]) least = Math.min(least, nearest(now.x + n[0] * a, now.z + n[1] * a));
      assert.ok(Math.hypot(now.x - was.x, now.z - was.z) <= Math.max(now.speed, was.speed) / 60 + 0.06, 'no jump on the way');
      assert.ok(Math.abs(Math.atan2(Math.sin(now.heading - was.heading), Math.cos(now.heading - was.heading))) < 0.2, 'it turns, it does not flip');
      was = now;
    }
    assert.ok(least > 0.45, `horse ${i}, caller ${k}: ${least.toFixed(2)} m from a pole`);
    assert.ok(was.done && Math.abs(Math.hypot(was.x - cx, was.z - cz) - CALL.stop) < 1e-6, 'two metres from its caller');
  }));
  // Someone right before it already stands by it; one of the meadow, or one left elsewhere, runs straight.
  const bay = bayOf(own[0]), near = callRun(bay, bay.x + 3, bay.z, bay);
  assert.deepEqual([near.x1, near.z1, near.out], [bay.x, bay.z, undefined]);
  assert.equal(bayOf(herd[0]), null);
  assert.equal(callRun({ x: bay.x + 40, z: bay.z, yaw: 1 }, bay.x + 80, bay.z, bay).out, undefined);
});

test('the portal: its pad, and where you and a car come out, clear of the horses, the ring and the way in', () => {
  const p = PORTALS.find((q) => q.id === 'jumping');
  for (const [x, z, free] of [[p.x, p.z, REACH + 0.5], [...p.out.slice(0, 2), 2], [...p.car.slice(0, 2), 3]]) {
    assert.ok(nearest(x, z) > free, `${x} ${z}: ${nearest(x, z).toFixed(1)} m`);
    assert.ok(!COURSE.inRing(x, z, 3) && Math.abs(COURSE.toRing(x, z)[1]) > 4, 'off the way in');
  }
  assert.ok(Math.hypot(p.x - p.out[0], p.z - p.out[1]) > REACH, 'you come out off the pad');
});

test('the grass is worn where they take off and land, in the way in, and before the bays', () => {
  const spots = worn(), inside = F.length * 2 + 1;
  for (const [x, z] of spots.slice(0, inside)) assert.ok(COURSE.inRing(x, z, 1));
  assert.ok(spots.length > inside + BAYS.u.length - 1);
  for (const [x, z] of spots.slice(inside)) assert.ok(!COURSE.inRing(x, z) && Math.hypot(x - COURSE.gate.x, z - COURSE.gate.z) < 22);
});
