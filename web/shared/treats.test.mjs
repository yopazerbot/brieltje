// What a player takes along from the Christmas market: where it is handed over, and how it travels (treats.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { CHALETS } from './christmasMarket.mjs';
import { atStall, BEFORE, TREATS } from './marketPeople.mjs';
import { atCounter, beforeStall, counterAt, readTreat, treatCode } from './treats.mjs';

test('at a counter: before that chalet, not behind it, not at the next one', () => {
  CHALETS.forEach((c, i) => {
    const [x, z] = atStall(c, 0.3, BEFORE);
    assert.equal(counterAt(x, z), i);
    const [u, v] = beforeStall(i, x, z);
    assert.ok(Math.abs(u - 0.3) < 1e-9 && Math.abs(v - BEFORE) < 1e-9, 'the same place back');
    assert.equal(counterAt(...atStall(c, 0, -0.5)), -1, 'inside');
    assert.equal(counterAt(...atStall(c, 0, 2)), -1, 'too far off');
    for (let k = 0; k < CHALETS.length; k++) if (k !== i) assert.equal(atCounter(k, ...atStall(c, 0, BEFORE), 0.8), false);
  });
  assert.equal(atCounter(9, 0, 0), false);
  assert.equal(atCounter(0, NaN, 0), false);
});

test('what is held goes over the wire as one small number, and nothing else comes back out of it', () => {
  for (let item = 1; item < TREATS.length; item++) {
    for (let left = 0; left <= TREATS[item].n; left++) {
      const code = treatCode({ item, left });
      assert.ok(Number.isInteger(code) && code > 0 && code < 64);
      assert.deepEqual(readTreat(code), { item, left });
    }
  }
  assert.equal(treatCode(null), 0);
  for (const v of [0, -1, 1.5, 6, 7, 1 + 8 * 7, 64, 1e9, NaN, Infinity, '9', null, undefined, {}, [9]]) assert.equal(readTreat(v), null, String(v));
});
