// The clocks in the homes: Belgian time, on the server's clock. Run: node --test src/world/homeClock.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clockFigures, figuresAt, NONE, setHomeClock, tellTime } from './homeClock.ts';

test('Belgian time in summer and in winter, no nought before the hour', () => {
  assert.deepEqual(figuresAt(Date.UTC(2027, 6, 2, 12, 34)), [1, 4, 3, 4]);
  assert.deepEqual(figuresAt(Date.UTC(2027, 0, 15, 12, 34)), [1, 3, 3, 4]);
  assert.deepEqual(figuresAt(Date.UTC(2027, 0, 15, 8, 5)), [NONE, 9, 0, 5]);
  assert.deepEqual(figuresAt(Date.UTC(2027, 0, 14, 23, 0)), [NONE, 0, 0, 0]); // midnight, not 24:00
  assert.deepEqual(figuresAt(Date.UTC(2027, 0, 15, 22, 59)), [2, 3, 5, 9]);
});

test('it follows the server, and moves on with the minute', () => {
  const was = clockFigures.value;
  setHomeClock(Date.UTC(2027, 0, 15, 9, 59, 30));
  const t = performance.now();
  tellTime(t);
  assert.deepEqual(clockFigures.value, [1, 0, 5, 9]);
  tellTime(t + 29_000);
  assert.deepEqual(clockFigures.value, [1, 0, 5, 9]);
  tellTime(t + 31_000);
  assert.deepEqual(clockFigures.value, [1, 1, 0, 0]);
  assert.equal(clockFigures.value, was, 'the shaders hold on to one list');
});
