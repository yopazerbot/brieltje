// Where things stand at the jumping course (world/jumpPlace.ts): nothing solid in a horse's way round it, a way in wide
// enough to ride through, the portal clear of all of it, the hearts near by free, and everybody who watches outside the rail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PORTALS, REACH } from '../../shared/portals.mjs';
import { ridingLine } from '../../shared/testRide.mjs';
import { COURSE, jumpLamps, jumpSolids, place, WATCHERS, worn } from './jumpPlace.ts';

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

test('the portal: its pad, and where you and a car come out, clear of the ring and the way in', () => {
  const p = PORTALS.find((q) => q.id === 'jumping');
  for (const [x, z, free] of [[p.x, p.z, REACH + 0.5], [...p.out.slice(0, 2), 2], [...p.car.slice(0, 2), 3]]) {
    assert.ok(nearest(x, z) > free, `${x} ${z}: ${nearest(x, z).toFixed(1)} m`);
    assert.ok(!COURSE.inRing(x, z, 3) && Math.abs(COURSE.toRing(x, z)[1]) > 4, 'off the way in');
  }
  assert.ok(Math.hypot(p.x - p.out[0], p.z - p.out[1]) > REACH, 'you come out off the pad');
});

test('the grass is worn where they take off and land, inside the ring', () => {
  const spots = worn();
  assert.equal(spots.length, F.length * 2 + 1);
  for (const [x, z] of spots) assert.ok(COURSE.inRing(x, z, 1));
});
