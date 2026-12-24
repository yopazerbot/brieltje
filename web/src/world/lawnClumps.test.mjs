import test from 'node:test';
import assert from 'node:assert/strict';

// The lawn's clumps (world/lawnClumps.ts): one small tile for the ground and the blades.
const { clumpBytes } = await import('./lawnClumps.ts');
const bytes = clumpBytes();
const SIZE = Math.sqrt(bytes.length / 4);
const at = (x, z, c) => bytes[(((z + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)) * 4 + c];
const steps = (c, x) => {
  let sum = 0;
  for (let i = 0; i < SIZE; i++) sum += Math.abs(x < 0 ? at(i, 0, c) - at(i, -1, c) : at(0, i, c) - at(-1, i, c));
  return sum / SIZE;
};

test('the tile repeats without a seam', () => {
  for (const c of [0, 1, 2, 3]) {
    let inside = 0;
    for (let z = 0; z < SIZE; z++) for (let x = 1; x < SIZE; x++) inside += Math.abs(at(x, z, c) - at(x - 1, z, c));
    inside /= SIZE * (SIZE - 1);
    for (const way of [-1, 1]) assert.ok(steps(c, way) < inside * 1.6 + 1, `channel ${c}: ${steps(c, way)} over the edge, ${inside} inside`);
  }
});

test('it uses its range, and its slopes lie round level', () => {
  const mean = [0, 0, 0, 0];
  const least = [255, 255, 255, 255];
  const most = [0, 0, 0, 0];
  for (let i = 0; i < bytes.length; i++) {
    mean[i % 4] += bytes[i] / (SIZE * SIZE);
    least[i % 4] = Math.min(least[i % 4], bytes[i]);
    most[i % 4] = Math.max(most[i % 4], bytes[i]);
  }
  for (const c of [0, 1]) assert.ok(least[c] === 0 && most[c] === 255 && mean[c] > 90 && mean[c] < 165, `channel ${c}: ${least[c]} to ${most[c]}, mean ${mean[c]}`);
  for (const c of [2, 3]) assert.ok(Math.abs(mean[c] - 127.5) < 2, `slopes lean one way: ${mean[c]}`);
});

test('the same tile every time', () => assert.deepEqual(clumpBytes(), bytes));
