import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FIELDS } from './flagFields.mjs';
import { roofwayPrisms } from './roofways.mjs';

/**
 * Where the ways over the roofs stand (shared/roofways.json, from tools/roofways.py): out of the way of the cars, of the
 * places the team games use and of the houses' doors, and no rope low over the lane.
 */

const json = (url) => JSON.parse(readFileSync(new URL(url, import.meta.url)));
const data = json('./roofways.json');
const blocks = roofwayPrisms(data);
const SQUARE = { x0: 486, x1: 606, z0: -815, z1: -700 };
const near = (x, z) => x > SQUARE.x0 && x < SQUARE.x1 && z > SQUARE.z0 && z < SQUARE.z1;

/** How far a point is from a ring (0 inside it). */
function far(ring, x, z) {
  let inside = false;
  let d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    d = Math.min(d, Math.hypot(x - ax - (bx - ax) * k, z - az - (bz - az) * k));
  }
  return inside ? 0 : d;
}

const GROUND = 5.2; // the square is under this height
const low = blocks.filter((b) => b.y0 < GROUND + 1.9);

test('its blocks are made like the village’s, and small in number', () => {
  assert.ok(blocks.length > 20 && blocks.length < 140, `${blocks.length}`);
  for (const b of blocks) {
    assert.ok(b.y1 > b.y0 && b.p.length === 1 && b.p[0].length >= 3 && typeof b.m === 'string' && b.n, JSON.stringify(b));
    for (const [x, z] of b.p[0]) assert.ok(near(x, z));
  }
});

test('nothing of it stands on the cars’ lanes, and every rope is at least 5 m over them', () => {
  const { routes } = json('../src/data/roads.json');
  let seen = 0;
  for (const r of routes) {
    for (const { p } of r.legs) {
      for (let k = 0; k < p.length; k += 2) {
        if (!near(p[k], p[k + 1])) continue;
        seen++;
        for (const b of low) assert.ok(far(b.p[0], p[k], p[k + 1]) > 1.7, `${b.n} ${far(b.p[0], p[k], p[k + 1]).toFixed(2)} m from the middle of a lane at ${p[k]}, ${p[k + 1]}`);
        for (const l of data.ladders) assert.ok(Math.hypot(l.foot[0] - p[k], l.foot[2] - p[k + 1]) > 2.1, `the ladder ${l.id}`);
        for (const s of data.ropes) {
          const [dx, dz] = [s.b[0] - s.a[0], s.b[2] - s.a[2]];
          const t = ((p[k] - s.a[0]) * dx + (p[k + 1] - s.a[2]) * dz) / (dx * dx + dz * dz);
          if (t < 0 || t > 1 || Math.hypot(p[k] - s.a[0] - dx * t, p[k + 1] - s.a[2] - dz * t) > 2.5) continue;
          const y = s.a[1] + (s.b[1] - s.a[1]) * t - (s.sag * 0.55 + s.dip * 1.5) * 4 * t * (1 - t) - (s.kind === 'single' ? 2.1 : 0); // two people halfway, hanging from it where you can
          assert.ok(y - GROUND > 5, `${s.id} ${(y - GROUND).toFixed(1)} m over a lane`);
        }
      }
    }
  }
  assert.ok(seen > 60, `${seen} places on the lanes`);
});

test('the team games’ places on the square stay free', () => {
  let seen = 0;
  for (const f of Object.values(FIELDS)) {
    for (const base of Object.values(f.bases)) {
      const places = [base.stand, base.rack, ...(base.spawns ?? [])].filter(Array.isArray);
      for (const [x, z] of places) {
        if (!near(x, z)) continue;
        seen++;
        for (const b of low) assert.ok(far(b.p[0], x, z) > 0.8, `${b.n} ${far(b.p[0], x, z).toFixed(2)} m from ${x}, ${z}`);
        for (const l of data.ladders) assert.ok(Math.hypot(l.foot[0] - x, l.foot[2] - z) > 0.8);
      }
    }
  }
  assert.ok(seen > 6, `${seen} places`);
});

test('each ladder leads to a floor of its own, each rope from floor to floor', () => {
  const floorAt = (x, z, y) => blocks.some((b) => Math.abs(b.y1 - y) < 0.03 && far(b.p[0], x, z) === 0);
  for (const l of data.ladders) {
    assert.ok(l.top - l.foot[1] > 2 && l.rise > 2 && Math.abs(Math.hypot(...l.in) - 1) < 1e-3 && l.rung > 0.2 && l.rung < 0.32, l.id);
    if (l.id.startsWith('scaffold')) assert.ok(floorAt(l.exit[0], l.exit[2], l.exit[1]), `${l.id} leads to boards`);
  }
  for (const l of data.ledges) {
    assert.ok(Math.abs(Math.hypot(...l.in) - 1) < 1e-3 && Math.abs(l.a[1] - l.b[1]) < 1e-3 && l.a[1] - l.feet > 1.6 && l.a[1] - l.feet < 2.4, `${l.id}: as high as you can reach`);
    const [x, z] = [(l.a[0] + l.b[0]) / 2 - l.in[0] * 0.34, (l.a[2] + l.b[2]) / 2 - l.in[1] * 0.34];
    if (l.id === 'garage') assert.ok(floorAt(x, z, l.feet), 'from the topmost crate');
  }
  for (const r of data.ropes) {
    const len = Math.hypot(r.b[0] - r.a[0], r.b[2] - r.a[2]);
    const way = [(r.b[0] - r.a[0]) / len, (r.b[2] - r.a[2]) / len];
    for (const [end, y, s] of [[r.a, r.decks[0], -1], [r.b, r.decks[1], 1]]) {
      assert.ok(floorAt(end[0] + way[0] * s * 0.5, end[2] + way[1] * s * 0.5, y), `${r.id} starts at a staging`);
      assert.ok(Math.abs(end[1] - y) < 0.08);
    }
    assert.ok(Math.abs(r.b[1] - r.a[1]) / len < 0.25, `${r.id} is no steeper than a ramp`);
  }
});
