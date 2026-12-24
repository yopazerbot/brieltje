// node --test src/net/clear.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLEAR, clears } from './clear.ts';

test('a foot let go far from where it goes takes an arc: off the ground on the way, down at both ends, never too high', () => {
  assert.equal(clears(1, 0.2), 0);
  assert.equal(clears(0, 0.2), 0);
  assert.ok(clears(0.5, 0.2) > 0.04 && clears(0.5, 0.2) < 0.06);
  assert.ok(clears(0.5, 0.3) > clears(0.5, 0.1), 'higher the further it goes');
  for (let w = 0; w <= 1; w += 0.05) assert.ok(clears(w, 2) <= CLEAR.high);
});

test('one that is nearly there already stays down', () => assert.equal(clears(0.5, 0.04), 0));

test('while poses go over into each other a fast foot is lifted, a standing one is not', () => {
  assert.equal(clears(0, 0, 1, 0.2), 0);
  assert.ok(clears(0, 0, 1, 1.5) > 0.03);
  assert.equal(clears(0, 0, 1, 9), CLEAR.most);
  assert.ok(clears(0, 0, 0.5, 9) < CLEAR.most);
});

test('a steady stride is left as it was recorded', () => assert.equal(clears(0, 0, 0, 5), 0));
