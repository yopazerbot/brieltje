// The holes in the lawn under the swimming pools (world/poolGround.ts): nothing of the ground is left over a pool, all of it round it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: `export default ${readFileSync(new URL(url), 'utf8')}` };
    return next(url, context);
  },
});
const { poolCuts, poolDips, poolKerb } = await import('./poolGround.ts');
const { terrain } = await import('./terrain.ts');
const { inPool, poolCopings, poolOf } = await import('./poolShape.ts');

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const village = read('village'), house = read('house_shell');
const GROUND = -0.1;
const area = (t, k) => Math.abs((t[k + 2] - t[k]) * (t[k + 5] - t[k + 1]) - (t[k + 4] - t[k]) * (t[k + 3] - t[k + 1])) / 2;

for (const [name, prisms, taken] of [['the village', village.prisms, village.groundCuts.cells], ['round home', house.surroundings.prisms, house.groundCuts?.cells ?? []]]) {
  test(`${name}: a hole for every pool, and the lawn whole round it`, () => {
    const plates = prisms.filter((p) => p.m === 'pool_water');
    const copings = poolCopings(prisms);
    assert.equal(copings.length, plates.length, 'each has its coping');
    const { cells, tris } = poolCuts(prisms, taken);
    assert.equal(new Set(cells).size, cells.length);
    assert.ok(!cells.some((c) => taken.includes(c)), 'no square cut twice');
    // As much ground is gone as the copings with half the kerb take.
    let left = 0;
    for (let k = 0; k < tris.length; k += 6) left += area(tris, k);
    const holes = copings.reduce((s, { ring }) => {
      const [a, b, c] = ring;
      return s + (Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.09) * (Math.hypot(c[0] - b[0], c[1] - b[1]) + 0.09);
    }, 0);
    assert.ok(Math.abs(cells.length * terrain.step ** 2 - left - holes) < 0.02 * holes, `${(cells.length * terrain.step ** 2 - left).toFixed(2)} m² gone for ${holes.toFixed(2)}`);
    // And none of what is left lies in a pool.
    for (const p of plates) {
      const pool = poolOf(p.p[0], p.y1);
      for (let k = 0; k < tris.length; k += 6) {
        const x = (tris[k] + tris[k + 2] + tris[k + 4]) / 3, z = (tris[k + 1] + tris[k + 3] + tris[k + 5]) / 3;
        assert.equal(inPool(pool, x, z), null);
      }
    }
  });

  test(`${name}: you walk in it just under its water; the kerb covers the difference`, () => {
    const plates = prisms.filter((p) => p.m === 'pool_water');
    const dips = poolDips(prisms, GROUND);
    for (const { ring, top } of poolCopings(prisms)) {
      const at = (x, z) => GROUND + terrain.height(x, z);
      const y = poolKerb(ring, top, at).attributes.position;
      let [lo, hi] = [Infinity, -Infinity];
      for (let i = 0; i < y.count; i++) (lo = Math.min(lo, y.getY(i))), (hi = Math.max(hi, y.getY(i)));
      for (const [x, z] of ring) assert.ok(hi >= at(x, z) && lo <= at(x, z), `${lo.toFixed(2)} to ${hi.toFixed(2)} round ${at(x, z).toFixed(2)}`);
      assert.ok(hi < top + 0.4 && lo > top - 0.6, 'a kerb, no wall');
    }
    for (const d of dips) {
      const under = GROUND + d.low - d.depth;
      assert.ok(plates.some((p) => Math.abs(p.y1 - 0.1 - under) < 0.02), `${under}`);
    }
  });
}
