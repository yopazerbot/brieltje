// How high a street's paving lies over the lawn (world/streetHeight.ts). Run: node --test src/world/streetHeight.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { streetHeights } from './streetHeight.ts';

// A street along +x with a kerb and a pavement on its + side (the normal is -dz, dx: towards +z), a lowered kerb further on.
const street = { p: [0, 0, 20, 0, 40, 0], w: [3, 3, 3, 3, 3, 3], q: [2, 0, 2, 0, 2, 0], road: 0.02, kerb: (k, side) => (side === 0 ? (k === 0 ? 0.1 : 0.025) : 0) };
const at = streetHeights([street]);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('the carriageway, the kerb and the pavement that falls to its back', () => {
  near(at(10, 0), 0.02);
  near(at(10, -2.9), 0.02);
  near(at(10, 3.06), 0.12);
  near(at(10, 3.12 + 1), 0.1);
  near(at(10, 3.12 + 1.999), 0.08002);
});

test('beside it, past its end and where it has no kerb: the lawn', () => {
  near(at(10, 5.3), 0);
  near(at(10, -3.2), 0);
  near(at(60, 0), 0);
});

test('a lowered kerb lies low', () => near(at(30, 4), 0.045));
