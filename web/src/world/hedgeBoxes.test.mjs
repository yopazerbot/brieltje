import test from 'node:test';
import assert from 'node:assert/strict';
import { hedgeBoxes, tuckIn } from './hedgeBoxes.ts';

/** A box as the models have it: four corners a side, so each corner three times; turned by `a` round its foot. */
function box(mesh, [x, y, z], [w, h, d], a = 0) {
  const c = (i, j, k) => [x + Math.cos(a) * w * i - Math.sin(a) * d * k, y + h * j, z + Math.sin(a) * w * i + Math.cos(a) * d * k];
  for (const f of [(u, v) => c(u, v, 0), (u, v) => c(u, v, 1), (u, v) => c(0, u, v), (u, v) => c(1, u, v), (u, v) => c(u, 0, v), (u, v) => c(u, 1, v)]) {
    const n = mesh.xyz.length / 3;
    mesh.xyz.push(...f(0, 0), ...f(1, 0), ...f(1, 1), ...f(0, 1));
    mesh.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
}
const empty = () => ({ xyz: [], index: [] });

test('a clipped hedge is found with its outline and heights, the layer on its top left out', () => {
  const m = empty();
  box(m, [10, 1, -5], [4, 1.5, 0.6], 0.7);
  box(m, [10.05, 2.5, -4.95], [3.8, 0.07, 0.48], 0.7);
  const found = hedgeBoxes(m.xyz, m.index);
  assert.equal(found.length, 1);
  const { y0, y1, p: [ring] } = found[0];
  assert.deepEqual([y0, y1], [1, 2.5]);
  const sides = ring.map((q, i) => Math.hypot(ring[(i + 1) % 4][0] - q[0], ring[(i + 1) % 4][1] - q[1])).sort((a, b) => a - b);
  for (const [i, want] of [0.6, 0.6, 4, 4].entries()) assert.ok(Math.abs(sides[i] - want) < 1e-6, `side ${i} is ${sides[i]}`);
});

test('two hedges stay two; ivy on a fence, balls and cones are not hedges', () => {
  const m = empty();
  box(m, [0, 0, 0], [3, 1.2, 0.6]);
  box(m, [5, 0, 0], [2, 0.9, 0.6]);
  box(m, [9, 0, 0], [1, 1.7, 0.25]); // ivy
  const n = m.xyz.length / 3; // a cone of six sides
  for (let i = 0; i < 6; i++) m.xyz.push(20 + Math.cos(i), 0, Math.sin(i));
  m.xyz.push(20, 4, 0);
  for (let i = 0; i < 6; i++) m.index.push(n + i, n + ((i + 1) % 6), n + 6);
  assert.deepEqual(hedgeBoxes(m.xyz, m.index).map((p) => p.y1), [1.2, 0.9]);
});

test('triangles that were taken out leave no hedge behind', () => {
  const m = empty();
  box(m, [0, 0, 0], [3, 1.2, 0.6]);
  assert.equal(hedgeBoxes(m.xyz, []).length, 0);
});

test('a box is drawn in on every side and at its top, its neighbour left alone', () => {
  const m = empty();
  box(m, [10, 1, -5], [2, 1.5, 0.6], 0.7);
  box(m, [20, 1, -5], [2, 1.5, 0.6], 0.7);
  const xyz = new Float32Array(m.xyz);
  const [first] = hedgeBoxes(m.xyz, m.index);
  const own = tuckIn(xyz, [first], 0.05);
  assert.equal(own.reduce((s, v) => s + v, 0), 24);
  const [now] = hedgeBoxes(xyz, m.index);
  const sides = now.p[0].map((q, i) => Math.hypot(q[0] - now.p[0][(i + 1) % 4][0], q[1] - now.p[0][(i + 1) % 4][1])).sort();
  assert.ok(Math.abs(sides[0] - 0.5) < 1e-4 && Math.abs(sides[3] - 1.9) < 1e-4, sides.join());
  assert.ok(Math.abs(now.y1 - 2.45) < 1e-4 && Math.abs(now.y0 - 1) < 1e-4);
  assert.deepEqual([...xyz.slice(72)], [...new Float32Array(m.xyz.slice(72))]);
});
