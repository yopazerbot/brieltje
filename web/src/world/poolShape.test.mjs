// The gardens' swimming pools (world/poolShape.ts): every plate the data has makes one, you can wade out of it over any side,
// and nobody stands deeper than the server lets a pool catch a fall (server/falls.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { floorAt, inPool, poolOf, standsAt } from './poolShape.ts';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const plates = [...read('village').prisms, ...read('house_shell').surroundings.prisms].filter((p) => p.m === 'pool_water');
/** player.ts STEP_UP, and the coping over the plate */
const STEP_UP = 0.5, COPING = 0.04;

test('every plate is a pool, its water just under the plate, its axes along its sides', () => {
  assert.ok(plates.length >= 20, `${plates.length} pools`);
  for (const p of plates) {
    const pool = poolOf(p.p[0], p.y1);
    assert.ok(pool, 'a rectangle');
    assert.ok(pool.level < p.y1 && pool.level > p.y1 - 0.05);
    assert.ok(pool.hu >= pool.hv && Math.abs(Math.hypot(pool.ux, pool.uz) - 1) < 1e-9);
    for (const [x, z] of p.p[0]) {
      const u = (x - pool.x) * pool.ux + (z - pool.z) * pool.uz, v = (z - pool.z) * pool.ux - (x - pool.x) * pool.uz;
      assert.ok(Math.abs(Math.abs(u) - pool.hu) < 0.35 && Math.abs(Math.abs(v) - pool.hv) < 0.35, `a corner at ${u.toFixed(2)}, ${v.toFixed(2)}`);
    }
    assert.ok(inPool(pool, pool.x, pool.z).every((k) => Math.abs(k) < 1e-9));
    assert.equal(inPool(pool, pool.x + pool.ux * (pool.hu + 0.1), pool.z + pool.uz * (pool.hu + 0.1)), null);
  }
});

test('out over any side in steps no higher than a step, and never deeper than its floor', () => {
  for (const p of plates) {
    const pool = poolOf(p.p[0], p.y1);
    for (const u of [-pool.hu * 0.9, 0, pool.hu * 0.9]) {
      let was = standsAt(pool, u, 0);
      for (let v = 0; v < pool.hv; v += 0.05) {
        const d = standsAt(pool, u, v);
        assert.ok(d <= floorAt(pool, u) + 1e-9 && d < 1.8, `${d} deep`);
        assert.ok(was - d < 0.12, `up ${was - d} within 5 cm`);
        was = d;
      }
      assert.ok(was + (p.y1 - pool.level) + COPING < STEP_UP, `the last step up: ${was}`);
    }
  }
});

test('a long one goes from standing to swimming, a small one is as deep everywhere', () => {
  const long = poolOf([[0, 0], [10, 0], [10, 4], [0, 4]], 1), small = poolOf([[0, 0], [4, 0], [4, 4], [0, 4]], 1);
  assert.ok(floorAt(long, -long.hu) < 1.2 && floorAt(long, long.hu) > 1.6);
  assert.equal(floorAt(small, -small.hu), floorAt(small, small.hu));
  assert.equal(poolOf([[0, 0], [1, 0], [1, 1]], 1), null);
});
