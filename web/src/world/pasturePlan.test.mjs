import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { areaOf, CELL, clearRound, dryness, inside, Kind, plan, STRIDE } = await import('./pasturePlan.ts');

// A smooth stand-in for the noise tile: 0 to 1, repeating at 1.
const noise = (u, v) => 0.5 + 0.25 * Math.sin(2 * Math.PI * (u * 3 + 0.2)) + 0.25 * Math.sin(2 * Math.PI * (v * 2 + 0.6));
const square = (x0, z0, x1, z1) => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]];
const all = (meadows, clear, from = -2, to = 12) => {
  const out = [];
  for (let i = from; i < to; i++) for (let j = from; j < to; j++) {
    const p = plan(i, j, meadows, clear, noise);
    for (let k = 0; k < p.length; k += STRIDE) out.push({ i, j, x: p[k], z: p[k + 1], kind: p[k + 2], size: p[k + 3], tone: p[k + 5], rank: p[k + 6] });
  }
  return out;
};

test('plants stand on the meadow only, in the square that made them, and off what is kept clear', () => {
  const meadow = areaOf(square(5, 5, 230, 200));
  const pad = areaOf(square(80, 80, 100, 100));
  const plants = all([meadow], [pad]);
  assert.ok(plants.length > 300, `${plants.length}`);
  for (const p of plants) {
    assert.ok(inside(p.x, p.z, meadow));
    assert.ok(!inside(p.x, p.z, pad, 0.65));
    assert.ok(Math.floor(p.x / CELL) === p.i && Math.floor(p.z / CELL) === p.j);
    for (const v of [p.size, p.tone, p.rank]) assert.ok(v >= 0 && v <= 1);
  }
  for (const kind of [Kind.Rush, Kind.Tussock, Kind.Dock, Kind.Mole]) assert.ok(plants.some((p) => p.kind === kind), `kind ${kind}`);
});

test('open grass grows too, but not in a building\'s garden', () => {
  const house = areaOf(square(50, 50, 60, 60), 13);
  const plants = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const p = plan(i, j, [], [house], noise, [areaOf(square(0, 0, 140, 140))]);
    for (let k = 0; k < p.length; k += STRIDE) plants.push([p[k], p[k + 1]]);
  }
  assert.ok(plants.length > 100, `${plants.length}`);
  for (const [x, z] of plants) assert.ok(!inside(x, z, house, 12.9));
});

test('the same every time, and nothing off the meadows', () => {
  const m = [areaOf(square(0, 0, 100, 100))];
  assert.deepEqual(plan(1, 1, m, [], noise), plan(1, 1, m, [], noise));
  assert.equal(plan(9, 9, m, [], noise).length, 0);
});

test('rush only where the ground is damp', () => {
  for (const p of all([areaOf(square(0, 0, 260, 260))], [])) if (p.kind === Kind.Rush) assert.ok(dryness(p.x, p.z, noise) < 0);
});

test('a hole in a meadow stays bare', () => {
  const m = areaOf([...square(0, 0, 120, 120), [[40, 40], [80, 40], [80, 80], [40, 80]]]);
  for (const p of all([m], [])) assert.ok(!(p.x > 40.01 && p.x < 79.99 && p.z > 40.01 && p.z < 79.99));
});

test('nothing of a meadow in the main house or its garden, even where everything round them is open grass', () => {
  const house = JSON.parse(readFileSync(new URL('../data/house_shell.json', import.meta.url), 'utf8'));
  const clear = [...house.prisms.map((p) => areaOf(p.p, clearRound(p))), areaOf([house.garden], 1.5)];
  const [xs, zs] = [0, 1].map((k) => house.garden.map((p) => p[k]));
  const [x0, z0, x1, z1] = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  let round = 0;
  for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) {
    const p = plan(i, j, [], clear, noise, [areaOf(square(-200, -200, 200, 200))]);
    for (let k = 0; k < p.length; k += STRIDE) {
      round++;
      assert.ok(!(p[k] > x0 && p[k] < x1 && p[k + 1] > z0 && p[k + 1] < z1), `a plant at ${p[k].toFixed(1)}, ${p[k + 1].toFixed(1)}`);
    }
  }
  assert.ok(round > 100, `${round} further on`);
});
