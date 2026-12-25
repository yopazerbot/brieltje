import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
registerHooks({ resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } } });
const { CROWN_FROM, FIR_H, firRadius, limbAt, seeded, windString } = await import('./firShoot.ts');
const { growCrown } = await import('./firGrow.ts');

// The square's Christmas tree, from branches like its own (firTree.ts makes them).
const rand = seeded(7), limbs = [];
for (let y = CROWN_FROM + 0.05; y < FIR_H - 0.55; y += 0.36 - (y / FIR_H) * 0.12) {
  const top = y / FIR_H, turn = rand() * 6.28;
  for (let i = 0; i < 10; i++) {
    const small = i > 5, reach = firRadius(y) * (small ? 0.7 : 0.98);
    limbs.push({ y: y + (small ? 0.17 : 0), a: turn + (i / 6) * 6.28 + (small ? 0.5 : 0), reach, rise: reach * (-0.16 + 0.75 * top ** 1.4), small });
  }
}
const at = (s, i) => [s[i * 3], s[i * 3 + 1], s[i * 3 + 2]];
const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

test('the string of lights lies on the branches, its lights as far apart all the way', () => {
  const n = 430, s = windString(limbs, n, 8.5);
  assert.equal(s.length, n * 3);
  let long = 0;
  for (let i = 1; i < n; i++) long += far(at(s, i), at(s, i - 1));
  for (let i = 0; i < n; i++) {
    const p = at(s, i);
    assert.ok(p.every(Number.isFinite));
    if (i) assert.ok(far(p, at(s, i - 1)) < (1.02 * long) / (n - 1) + 0.01, `light ${i} is too far from the one before`);
    // Never out in the air: within a hand of the outermost needles.
    assert.ok(Math.hypot(p[0], p[2]) < firRadius(Math.min(FIR_H, p[1])) + 0.16, `light ${i} hangs in the air`);
  }
  const rests = limbs.map((l) => { const [out, up] = limbAt(l, 0.88); return [Math.cos(l.a) * out, up, Math.sin(l.a) * out]; });
  const near = [...Array(n).keys()].filter((i) => rests.some((r) => far(r, at(s, i)) < 0.45)).length;
  assert.ok(near > 0.75 * n, `only ${near} of ${n} lights are near a branch's end`);
});

test('the crown from close by stays within its triangles, and has no bad numbers', () => {
  const g = growCrown({ limbs, bulbs: windString(limbs, 430, 8.5), strung: 430, baubles: new Float32Array(54 * 4).fill(1) });
  assert.ok(g.index.length / 3 < 64000, `${g.index.length / 3} triangles`);
  for (const list of [g.position, g.normal, g.uv, g.color, g.lamp]) assert.ok(list.every(Number.isFinite));
  assert.ok(Math.max(...g.index.slice(0, 1000)) < g.position.length / 3);
});
