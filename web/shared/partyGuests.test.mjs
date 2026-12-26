// The café's guests who come to dance (shared/partyGuests.mjs): the ways they go are free of the furniture and of each other,
// going and coming back, whenever the party starts or stops.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ALL, FLOOR, GuestClock, GUESTS, guestAt, HOLD, onFloor, UP } from './partyGuests.mjs';
import { buildVillagers, villagerPose } from './villagers.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const cafe = json('./sparrenhof.json');
const people = buildVillagers(json('../src/data/villagers.json'));
/** What stands in the way of someone walking, between their shins and their head. */
const solid = cafe.blocks.filter((b) => b.y1 > cafe.floor + 0.12 && b.y0 < cafe.floor + 1.6).flatMap((b) => b.p);
const toEdge = (x, z, [ax, az], [bx, bz]) => {
  const [dx, dz] = [bx - ax, bz - az], k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * k, z - az - dz * k);
};
const inside = (r, x, z) => r.reduce((c, [ax, az], i) => {
  const [bx, bz] = r[(i + 1) % r.length];
  return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !c : c;
}, false);
const room = (x, z) => Math.min(...solid.map((r) => (inside(r, x, z) ? 0 : Math.min(...r.map((p, i) => toEdge(x, z, p, r[(i + 1) % r.length]))))));
const now = (g, s, back = false) => guestAt(g, s * 1000, back, {});

test('they are the café\'s own people, on their own chairs', () => {
  assert.equal(GUESTS.length, 12);
  for (const g of GUESTS) {
    const d = people.list.find((v) => v.role === 'sit' && v.cafe === 2 && v.pts[0] === g.seat[0] && v.pts[1] === g.seat[1]);
    assert.ok(d, `nobody sits at ${g.seat}`);
    assert.equal(d.kind === 4, g.child);
    assert.equal(d.shootable && g.child, false);
    const p = villagerPose(people, d.id, 12345, {});
    assert.deepEqual([p.x, p.z, p.yaw], [now(g, 0).x, now(g, 0).z, now(g, 0).yaw], 'at table until the party begins');
  }
  // A child's table: nobody at it is a target.
  for (const g of GUESTS.filter((c) => c.child)) for (const v of people.list) if (v.cafe === 2 && v.role === 'sit' && Math.hypot(v.pts[0] - g.seat[0], v.pts[1] - g.seat[1]) < 1.8) assert.equal(v.shootable, false, `villager ${v.id}`);
});

test('their ways are clear of walls, tables and chairs, and end on the floor', () => {
  for (const g of GUESTS) {
    for (let s = g.start + UP; s <= g.there; s += 0.1) {
      const p = now(g, s);
      assert.ok(room(p.x, p.z) > 0.22, `guest ${g.id} at ${s.toFixed(1)} s: ${room(p.x, p.z).toFixed(2)} m from something`);
    }
    const p = now(g, g.there + 1);
    assert.ok(p.there && p.speed === 0 && Math.hypot(p.x - g.at[0], p.z - g.at[1]) < 1e-9);
    assert.ok(onFloor(g.at[0], g.at[1], 0.7), `guest ${g.id}'s place`);
    assert.ok(room(...g.at) > 0.75, `guest ${g.id} has room to dance: ${room(...g.at).toFixed(2)}`);
  }
  for (const a of GUESTS) for (const b of GUESTS) if (a.id < b.id) assert.ok(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 1.15, `${a.id} and ${b.id}`);
});

test('nobody walks through anybody, on the way there or back', () => {
  for (let s = 0; s <= ALL / 1000; s += 0.05) {
    const at = GUESTS.map((g) => now(g, s));
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      if (at[i].rise < 0 && at[i].sit && at[j].sit && at[j].rise < 0) continue; // both still at table
      const d = Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z);
      assert.ok(d > (at[i].sit || at[j].sit ? 0.58 : 0.7), `${i} and ${j} at ${s.toFixed(2)} s: ${d.toFixed(2)} m`);
    }
  }
  // Coming back everybody is where they were going there; only the way they face is turned.
  for (const g of GUESTS) for (let s = 0; s < ALL / 1000; s += 0.7) {
    const [a, b] = [now(g, s), now(g, s, true)];
    assert.deepEqual([a.x, a.z, a.speed, a.rise], [b.x, b.z, b.speed, b.rise]);
    if (a.speed) assert.ok(Math.abs(a.hx + b.hx) + Math.abs(a.hz + b.hz) < 1e-9);
  }
});

test('they move as people do: no jumps, no faster than they walk', () => {
  for (const g of GUESTS) {
    let was = now(g, 0);
    for (let s = 0.05; s < g.there + 1; s += 0.05) {
      const p = now(g, s), v = Math.hypot(p.x - was.x, p.z - was.z) / 0.05;
      assert.ok(v < g.pace * 1.05, `guest ${g.id} at ${s.toFixed(2)} s: ${v.toFixed(2)} m/s`);
      if (!p.sit && !was.sit && !p.there) assert.ok(Math.abs(v - p.speed) < 0.5, `guest ${g.id}: ${v.toFixed(2)} for ${p.speed.toFixed(2)}`);
      was = p;
    }
  }
});

test('one clock for all of them: up while it is on, applause, and down again', () => {
  const c = new GuestClock();
  assert.equal(c.at(5000), 0);
  c.turn(true, 5000);
  assert.equal(c.at(15_000), 10_000);
  assert.equal(c.at(999_000), ALL);
  c.turn(false, 15_000);
  assert.equal(c.at(15_000 + HOLD), 10_000);
  assert.equal(c.stays(15_000), HOLD);
  assert.equal(c.at(15_000 + HOLD + 4000), 6000);
  // On again before they are back at table: they turn round where they are.
  c.turn(true, 15_000 + HOLD + 4000);
  assert.equal(c.at(15_000 + HOLD + 5000), 7000);
  c.turn(false, 200_000);
  assert.equal(c.at(200_000 + HOLD + ALL + 10), 0);
  assert.ok(ALL > 20_000 && ALL < 45_000, `all there after ${ALL} ms`);
  // As another page or the server has it.
  const d = new GuestClock();
  d.set(false, 8000, 300, 70);
  assert.deepEqual([d.at(370), d.at(1370), d.stays(170)], [8000, 7000, 200]);
  assert.ok(FLOOR.r > 5 && onFloor(FLOOR.x, FLOOR.z) && !onFloor(FLOOR.x + 9, FLOOR.z));
});
