import assert from 'node:assert/strict';
import test from 'node:test';
import { hang, leadLength, sagOf } from './leadCurve.ts';

const length = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1], q[2] - p[i][2]), 0);

test('a lead hangs by its own length, whatever the distance to the dog', () => {
  for (const d of [0.3, 0.8, 1.2, 1.6]) assert.ok(Math.abs(length(hang([0, 1, 0], [d, 1, 0], -9, 24)) - leadLength(d)) < 0.01, `${d} m apart`);
});

test('it is straight once the dog is a lead away, and begins and ends where it is held', () => {
  assert.equal(sagOf(2), 0);
  const p = hang([0, 0.9, 0], [0.5, 0.66, 0.6], 0, 12);
  assert.deepEqual(p[0], [0, 0.9, 0]);
  assert.deepEqual(p[12].map((v) => +v.toFixed(9)), [0.5, 0.66, 0.6]);
});

test('walking ahead, the dog has it over its back, not between its legs', () => {
  for (const d of [1.2, 1.5]) {
    const back = hang([0, 0.98, 0], [d, 0.66, 0], 0, 24).filter((q) => q[0] > d - 0.55);
    assert.ok(Math.min(...back.map((q) => q[1])) > 0.53, `${d} m: ${Math.min(...back.map((q) => q[1]))}`);
  }
});

test('it lies on the ground rather than in it', () => {
  const p = hang([0, 0.5, 0], [0.3, 0.4, 0], 0.1, 12);
  assert.ok(Math.min(...p.map((q) => q[1])) >= 0.1);
});
