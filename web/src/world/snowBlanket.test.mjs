// The snow that lies on a car (blanketShape.ts): over what faces up and nothing else, over the gaps, thin at its edge.
// Run: node --test src/world/snowBlanket.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { blanketOver, THICK } from './blanketShape.ts';

/** Two triangles over the four corners given in turn. */
const plate = (...c) => [c[0], c[1], c[2], c[0], c[2], c[3]].flat();
const flat = (x0, z0, x1, z1, y) => plate([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]);
const over = (at, glass = false, cell) => blanketOver([{ at, index: null, glass }], cell);
/** Its corners when all of it is there: [x, y, z, how much of that is snow, how much of it is on a window]. */
const corners = (b) => Array.from({ length: b.at.length / 3 }, (_, i) => [b.at[i * 3], b.at[i * 3 + 1] + b.lie[i * 2], b.at[i * 3 + 2], b.lie[i * 2], b.lie[i * 2 + 1]]);
/** Its loose edges: those only one triangle has. */
function loose(b) {
  const seen = new Map();
  for (let t = 0; t < b.index.length; t += 3)
    for (let c = 0; c < 3; c++) {
      const [p, q] = [b.index[t + c], b.index[t + ((c + 1) % 3)]];
      const key = p < q ? `${p},${q}` : `${q},${p}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  assert.ok([...seen.values()].every((n) => n < 3));
  return [...seen].filter(([, n]) => n === 1).map(([key]) => key.split(',').map(Number));
}
/** How many rings those edges make: one when nothing is left open inside. */
function rings(b) {
  const next = new Map();
  for (const [p, q] of loose(b)) for (const [i, j] of [[p, q], [q, p]]) next.set(i, [...(next.get(i) ?? []), j]);
  const left = new Set(next.keys());
  let n = 0;
  while (left.size) {
    n++;
    const todo = [left.values().next().value];
    while (todo.length) {
      const i = todo.pop();
      if (left.delete(i)) todo.push(...next.get(i));
    }
  }
  return n;
}

test('on a roof: a hand thick in its middle, nothing at its edge, and not over it', () => {
  for (const cell of [0.045, 0.09]) {
    const b = over(flat(-0.7, -0.9, 0.7, 0.9, 1.4), false, cell);
    const all = corners(b);
    for (const [x, y, z, snow] of all) {
      assert.ok(Math.abs(x) < 0.7 + cell && Math.abs(z) < 0.9 + cell, `beside it: ${x}, ${z}`);
      if (Math.abs(x) < 0.4 && Math.abs(z) < 0.6) assert.ok(y - 1.4 > THICK * 0.7 && y - 1.4 < THICK * 1.3, `${y - 1.4} thick`);
      if (snow === 0) assert.ok(y < 1.4 && y > 1.36, 'its edge is just under what it lies on');
    }
    assert.equal(rings(b), 1);
    for (const [p, q] of loose(b)) assert.ok(all[p][3] === 0 && all[q][3] === 0, 'it ends where there is none of it');
    for (let t = 0; t < b.index.length; t += 3) {
      const [p, q, r] = [0, 1, 2].map((c) => all[b.index[t + c]]);
      assert.ok((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]) > -1e-9, 'its upper side is the outer one');
    }
    for (let i = 1; i < b.normal.length; i += 3) assert.ok(b.normal[i] > 0.2);
  }
});

test('the gap between two panels closes under it, and a wiper on the glass makes no hole', () => {
  assert.equal(rings(over([...flat(-0.7, -0.9, -0.006, 0.9, 1), ...flat(0.006, -0.9, 0.7, 0.9, 1)])), 1);
  assert.equal(rings(over([...flat(-0.7, -0.9, 0.7, 0.9, 1), ...flat(-0.4, 0.2, 0.4, 0.22, 1.03)])), 1);
  assert.equal(rings(over([...flat(-0.7, -0.9, -0.3, 0.9, 1), ...flat(0.3, -0.9, 0.7, 0.9, 1)])), 2, 'two things apart have each their own');
});

test('a roof rail lies under it from end to end', () => {
  for (const [cell, wide, up, at] of [[0.045, 0.03, 0.05, 0.4], [0.045, 0.045, 0.07, 0.42], [0.09, 0.03, 0.08, 0.4], [0.09, 0.03, 0.08, 0.44], [0.09, 0.05, 0.09, 0.42]]) {
    const b = over([...flat(-0.7, -1.2, 0.7, 1.2, 1.4), ...flat(at - wide / 2, -0.8, at + wide / 2, 0.8, 1.4 + up)], false, cell);
    const all = corners(b);
    let [spots, bare] = [0, 0];
    // Every point of the rail's top against the triangle of snow over it.
    for (let z = -0.79; z < 0.79; z += 0.021) for (const x of [at - wide / 2, at, at + wide / 2]) {
      let y = -Infinity;
      for (let t = 0; t < b.index.length; t += 3) {
        const [p, q, r] = [0, 1, 2].map((c) => all[b.index[t + c]]);
        const area = (q[0] - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (q[2] - p[2]);
        const u = ((q[0] - x) * (r[2] - z) - (r[0] - x) * (q[2] - z)) / area;
        const v = ((r[0] - x) * (p[2] - z) - (p[0] - x) * (r[2] - z)) / area;
        if (u > -1e-6 && v > -1e-6 && 1 - u - v > -1e-6) y = Math.max(y, u * p[1] + v * q[1] + (1 - u - v) * r[1]);
      }
      spots++;
      if (y < 1.4 + up) bare++;
    }
    assert.ok(bare < spots * 0.03, `${wide} wide and ${up} high on a grid of ${cell}: bare at ${bare} of ${spots} spots`);
    assert.equal(rings(b), 1);
  }
});

test('none on a small piece by itself, beside a rear wiper', () => {
  const b = over([...flat(-0.6, -1, 0.6, 1, 1.4), ...flat(0.2, 1.3, 0.45, 1.55, 1.1), ...flat(-0.45, 1.3, -0.2, 1.55, 1.1)]);
  assert.equal(rings(b), 1);
  assert.ok(corners(b).every(([, y]) => y > 1.3));
});

test('no spikes where a roof ends in a step down, a spoiler over a rear window', () => {
  for (const cell of [0.045, 0.09]) for (const turn of [0, 0.03, 0.2]) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (const drop of [0.03, 0.07, 0.11, 0.3]) {
      const at = [...flat(-0.6, -1, 0.6, 1, 1.4), ...plate([-0.6, 1.4 - drop, 1], [-0.6, 1.1 - drop, 1.5], [0.6, 1.1 - drop, 1.5], [0.6, 1.4 - drop, 1])];
      for (let i = 0; i < at.length; i += 3) [at[i], at[i + 2]] = [at[i] * c - at[i + 2] * s, at[i] * s + at[i + 2] * c];
      for (const [x, y, z] of corners(over(at, false, cell))) assert.ok(y < 1.4 + THICK * 1.25, `${(y - 1.4).toFixed(3)} over the roof at ${x}, ${z}, a drop of ${drop}`);
    }
  }
});

test('none on a side, on a side window or on a ledge a finger wide', () => {
  const steep = plate([0, 1.4, 0], [0, 1.4, 1.5], [0.25, 0.9, 1.5], [0.25, 0.9, 0]);
  assert.equal(over(steep), null);
  assert.equal(over([...flat(0, 0, 0.03, 1.5, 0.9), ...plate([0.03, 0.9, 0], [0.03, 0.9, 1.5], [0.1, 0.2, 1.5], [0.1, 0.2, 0])]), null);
  assert.equal(over(plate([0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0])), null, 'upright');
  // A windscreen, half as steep as it is long, holds it.
  assert.ok(over(plate([-0.6, 1.4, 0], [-0.6, 0.95, 0.8], [0.6, 0.95, 0.8], [0.6, 1.4, 0])));
});

test('what lies on a window is told apart, and a glass roof is no window', () => {
  const mean = (b) => corners(b).reduce((a, c) => a + c[4], 0) / (b.at.length / 3);
  const screen = plate([-0.6, 1.4, 0], [-0.6, 0.95, 0.8], [0.6, 0.95, 0.8], [0.6, 1.4, 0]);
  assert.ok(mean(over(screen, true)) > 0.9);
  assert.equal(mean(over(screen)), 0);
  assert.equal(mean(over(flat(-0.6, 0, 0.6, 1, 1.4), true)), 0);
});
