import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HAND, inHand } from './inHand.ts';

const SPEED = 14; // m/s: about as fast as one is thrown (shared/grenade.json)

test('a thrown grenade is drawn in the hand until the arm lets go, and is soon on its own way', () => {
  for (let t = 0; t < HAND.goes; t += 0.01) assert.equal(inHand(t), 1);
  assert.equal(inHand(HAND.goes + HAND.joins), 0);
  assert.equal(inHand(5), 0);
});

test('from the hand on it only goes ahead, fast at first and then as it really flies', () => {
  const ahead = HAND.goes * SPEED, at = (t) => SPEED * t - inHand(t) * ahead; // drawn, from the hand
  let was = at(HAND.goes), fast = Infinity;
  for (let t = HAND.goes + 1 / 60; t < 1.2; t += 1 / 60) {
    const v = (at(t) - was) * 60;
    assert.ok(v > SPEED - 1e-6 && v < 2 * SPEED, `${v.toFixed(1)} m/s at ${t.toFixed(2)} s`);
    assert.ok(v <= fast + 1e-6, 'never faster again');
    [was, fast] = [at(t), v];
  }
});
