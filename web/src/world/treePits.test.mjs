// The earth round trees in paving (world/treePits.ts). Run: node --test src/world/treePits.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { treePits } from './treePits.ts';

const yard = { m: 'pave_light', y0: -0.15, y1: -0.075, d: 8, p: [[[0, 0], [10, 0], [10, 8], [0, 8]]] };
const box = (p) => [Math.min(...p.p[0].map((q) => q[0])), Math.max(...p.p[0].map((q) => q[0])), Math.min(...p.p[0].map((q) => q[1])), Math.max(...p.p[0].map((q) => q[1]))];

test('a tree in the middle of a yard stands in a square, wider for a big one; one on the lawn in none', () => {
  const [small, big] = treePits([{ x: 5, z: 4, h: 4 }, { x: 4, z: 3, h: 16 }, { x: 14, z: 4, h: 9 }], [yard]);
  const [x0, x1, z0, z1] = box(small);
  assert.ok(Math.abs(x0 + x1 - 10) < 1e-9 && Math.abs(z0 + z1 - 8) < 1e-9);
  assert.ok(x1 - x0 > 0.85 && x1 - x0 < 1.2);
  assert.ok(box(big)[1] - box(big)[0] > 1.7);
  assert.equal(treePits([{ x: 14, z: 4, h: 9 }], [yard]).length, 0);
  assert.equal(treePits([{ x: 5, z: 4, h: 9 }], [{ ...yard, m: 'gravel' }]).length, 0);
});

test('close to the edge the earth runs on to the lawn', () => {
  const [p] = treePits([{ x: 5, z: 0.6, h: 8 }], [yard]);
  const [x0, x1, z0, z1] = box(p);
  assert.ok(z0 < 0 && z0 > -0.05, String(z0));
  assert.ok(z1 > 1 && x1 - x0 > 1);
});

test('in the village: a bed for every tree in a yard, over the paving and no higher', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
  const { trees, prisms } = read('village.json');
  const pits = treePits(trees, prisms);
  assert.ok(pits.length > 60 && pits.length < 110, `${pits.length}`);
  for (const p of pits) {
    const [x0, x1, z0, z1] = box(p);
    const [a, , c] = p.p[0];
    assert.ok(p.over && p.y1 < 0);
    assert.ok(Math.hypot(a[0] - c[0], a[1] - c[1]) < 3.2, `${a} to ${c}`);
    assert.ok(trees.some((t) => t.x > x0 && t.x < x1 && t.z > z0 && t.z < z1), `a tree in ${[x0, x1, z0, z1]}`);
    // Clockwise on the plan (x right, z down), as every cover.
    assert.ok(p.p[0].reduce((s, [x, z], i, r) => s + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * z, 0) < 0);
  }
});
