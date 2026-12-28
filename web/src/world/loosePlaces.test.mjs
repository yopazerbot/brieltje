import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { layOut, streetThings } from './loosePlaces.ts';
import { ARENAS } from '../../shared/arenas.mjs';
import { makeCourse } from '../../shared/jumping.mjs';
import { PORTALS } from '../../shared/portals.mjs';
import { makeRoute, onRoute } from '../../shared/streetCars.mjs';

// The small loose things (world/loosePlaces.ts) stop nobody, but none may stand where people and cars come through all day:
// in a doorway, on the traffic's lane, where the villagers walk, at a start, a portal or a timed route's gate and posts.
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const roads = read('../data/roads.json');
const routes = roads.routes.map(makeRoute);
const placed = layOut(true);
const street = streetThings(roads.boxes, () => true);
const all = [...placed, ...street];
const say = (t) => `${t.kind} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)}`;
const near = (t, x, z) => Math.hypot(t.x - x, t.z - z);

/** From (x, z) to the line a - b. */
function toLine(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const f = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ax + dx * f - x, az + dz * f - z);
}

test('a good number of each, none twice on one place', () => {
  assert.ok(placed.length > 90 && placed.length < 160, `${placed.length} placed by hand`);
  assert.ok(street.length > 40 && street.length < 120, `${street.length} along the streets`);
  for (const kind of ['crate', 'cone', 'bucket', 'can', 'pot', 'ball', 'scooter', 'bale', 'tin']) assert.ok(all.some((t) => t.kind === kind), kind);
  const seen = new Set();
  for (const t of all) {
    assert.ok([t.x, t.z, t.yaw].every(Number.isFinite), say(t));
    const key = `${t.x.toFixed(2)} ${t.z.toFixed(2)} ${(t.up ?? 0).toFixed(2)}`;
    assert.ok(!seen.has(key), `two on one place: ${say(t)}`);
    seen.add(key);
  }
});

test('no car of the traffic drives through one', () => {
  // Those along the streets are asked for in the game itself (looseThings.ts: `inLane`), these are ours to place well.
  for (const t of placed) assert.ok(!onRoute(routes, t.x, t.z, 1.6), `${say(t)} is on a lane`);
});

test('no villager walks through one', () => {
  for (const w of read('../data/villagers.json').walks) for (let i = 3; i < w.length; i += 2) for (const t of all) {
    const d = toLine(t.x, t.z, w[i - 3], w[i - 2], w[i - 1], w[i]);
    assert.ok(d > 0.6, `${say(t)} is ${d.toFixed(2)} m from where people walk`);
  }
});

test('none at a portal, a start or a timed route', () => {
  const spots = [];
  for (const p of PORTALS) for (const [x, z] of [[p.x, p.z], ...(p.out ? [[p.out[0], p.out[1]]] : []), ...(p.car ? [[p.car[0], p.car[1]]] : [])]) spots.push([p.id, x, z]);
  for (const s of read('../../shared/spawns.json')) if (s.outside) spots.push([s.name, s.x, s.z]);
  for (const a of ARENAS) if (a.home) spots.push([a.id, ...a.home]);
  for (const r of read('../../shared/routes.json').routes) spots.push([r.id, ...r.gate], ...r.checkpoints.map((c) => [r.id, ...c]));
  assert.ok(spots.length > 60);
  for (const t of all) for (const [name, x, z] of spots) assert.ok(near(t, x, z) > 1.8, `${say(t)} is ${near(t, x, z).toFixed(2)} m from ${name}`);
});

test('none in a doorway of the houses', () => {
  const { models } = read('../data/modelDoors.json');
  let n = 0;
  for (const m of Object.values(models)) for (const doors of m.doors) for (const [ax, az, bx, bz, nx, nz] of doors) {
    n++;
    for (const t of all) for (const out of [0.3, 0.9]) assert.ok(toLine(t.x, t.z, ax + nx * out, az + nz * out, bx + nx * out, bz + nz * out) > 0.45, `${say(t)} is before a door`);
  }
  assert.ok(n > 50, `${n} doors`);
});

test('none in the riding ring, nor at its way in', () => {
  const course = makeCourse(read('../../shared/jumping.json'));
  for (const t of all) {
    assert.ok(!course.inRing(t.x, t.z, 0.4), `${say(t)} is in the ring`);
    assert.ok(near(t, course.gate.x, course.gate.z) > 6, `${say(t)} is at its gate`);
  }
});

test('a pile stands on one foot, each on the one under it', () => {
  const piles = Map.groupBy(all.filter((t) => t.pile), (t) => t.pile);
  assert.ok(piles.size > 12);
  for (const pile of piles.values()) {
    assert.equal(new Set(pile.map((t) => `${t.footX} ${t.footZ}`)).size, 1);
    for (const t of pile) if (t.up) assert.ok(pile.some((u) => u !== t && (u.up ?? 0) < t.up && near(t, u.x, u.z) < 0.55), `${say(t)} hangs in the air`);
  }
  assert.deepEqual(layOut(true), placed); // the same each time: Low and High agree, and so does another page
});

test('the crates behind the market go with it', () => {
  const without = layOut(false);
  assert.ok(without.length < placed.length);
  assert.ok(!without.some((t) => near(t, 516.5, -763.2) < 6));
});
