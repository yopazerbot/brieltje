// The eye in a home's lit rooms (world/roomEyes.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roomEyes } from './roomEyes.ts';

test('a usual room is shown as it is', () => {
  assert.equal(roomEyes(1.8, 1), 1);
  assert.equal(roomEyes(0.9, 2), 1);
});

test('it opens in a dim room and closes a little in a bright one, within bounds', () => {
  assert.ok(roomEyes(0.9, 1.05) > 1.3 && roomEyes(0.9, 1.05) < 1.45);
  assert.ok(roomEyes(2, 1.05) < 1);
  assert.equal(roomEyes(0.001, 1), 2);
  assert.equal(roomEyes(50, 1), 0.85);
});

test('a dimmer room never looks brighter than a brighter one', () => {
  let last = 0;
  for (let e = 0.01; e < 20; e *= 1.1) {
    const shown = e * roomEyes(e, 1.05);
    assert.ok(shown > last, `at ${e}`);
    last = shown;
  }
});

test('no light at all, or none known yet: as the game has it', () => {
  assert.equal(roomEyes(0, 1.05), 1);
  assert.equal(roomEyes(Number.NaN, 1.05), 1);
});
