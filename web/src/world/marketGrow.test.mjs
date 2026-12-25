// The Christmas market's stalls from close by (world/marketGrow.ts): whole numbers, not too many of them, and room for whoever sells there.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
registerHooks({ resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } } });
const { growStalls, KIND } = await import('./marketGrow.ts');
const { CHALETS, TABLES, BINS } = await import('../../shared/christmasMarket.mjs');
const { D, OVER_BACK, OVER_FRONT, OVER_SIDE, RIDGE, W } = await import('./marketShape.ts');

const from = [CHALETS[0].x, 0, CHALETS[0].z];
const all = growStalls({ from, floors: CHALETS.map(() => 0), tables: TABLES.map(() => 0), bins: BINS.map(() => 0) });
/** Each point of `pos` in the frame of the chalet it belongs to: along the counter, up, out of it; and which one. */
function* inStall(pos) {
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i] + from[0], pos[i + 1], pos[i + 2] + from[2]];
    for (const [k, c] of CHALETS.entries()) {
      const [dx, dz] = [x - c.x, z - c.z], u = dx * Math.cos(c.face) - dz * Math.sin(c.face), v = dx * Math.sin(c.face) + dz * Math.cos(c.face);
      if (Math.abs(u) < W / 2 + 0.1 && v < 0.75 && v > -D - 0.75) yield { k, u, y, v, i: i / 3 };
    }
  }
}

test('whole numbers, and no more triangles than a graphics card is asked for here', () => {
  const n = all.position.length / 3;
  assert.ok(all.position.every(Number.isFinite) && all.twigs.position.every(Number.isFinite) && all.cast.every(Number.isFinite));
  for (const [name, size] of [['normal', 4], ['tone', 4], ['made', 4], ['grain', 4], ['lit', 4]]) assert.equal(all[name].length, n * size, name);
  assert.ok(all.index.every((i) => i < n) && all.index.length % 3 === 0);
  const triangles = (all.index.length + all.twigs.index.length) / 3;
  assert.ok(triangles > 30000 && triangles < 63000, `${triangles} triangles`);
  assert.ok(all.cast.length / 9 < 1500, `${all.cast.length / 9} in the shadow`);
  const kinds = new Set(Object.values(KIND));
  for (let i = 3; i < all.tone.length; i += 4) assert.ok(kinds.has(all.tone[i]));
  for (let i = 0; i < n; i++) assert.ok(Math.abs(Math.hypot(...all.normal.subarray(i * 4, i * 4 + 3)) / 32767 - 1) < 0.02, `normal ${i}`);
});

test('within their outline, their shadow too', () => {
  for (const [name, pos, more] of [['shapes', all.position, 0.1], ['shadow', all.cast, 0.001], ['twigs', all.twigs.position, 0.16]]) for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i] + from[0], z = pos[i + 2] + from[2], y = pos[i + 1];
    assert.ok(y > -0.35 && y < RIDGE + 0.45, `${name}: ${y} high`);
    const by = CHALETS.some((c) => {
      const [dx, dz] = [x - c.x, z - c.z], u = dx * Math.cos(c.face) - dz * Math.sin(c.face), v = dx * Math.sin(c.face) + dz * Math.cos(c.face);
      return Math.abs(u) < W / 2 + OVER_SIDE + more + 0.02 && v < OVER_FRONT + more + 0.06 && v > -D - OVER_BACK - more - 0.06;
    }) || [...TABLES, ...BINS].some((t) => Math.hypot(x - t.x, z - t.z) < 0.5);
    assert.ok(by, `${name}: a point at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
  }
});

test('room for whoever sells there, and for their hands', () => {
  // Where they stand (shared/marketPeople.mjs, half a metre behind the counter), from the floor to over their head.
  for (const { k, u, y, v } of inStall(all.position)) assert.ok(!(Math.abs(u) < 0.5 && v > -0.82 && v < -0.3 && y > 0.2 && y < 1.95), `chalet ${k}: something at ${u.toFixed(2)}, ${y.toFixed(2)}, ${v.toFixed(2)}`);
});
