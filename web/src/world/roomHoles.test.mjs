import test from 'node:test';
import assert from 'node:assert/strict';
import { outside } from './roomHoles.ts';

const room = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const has = (strips, x, z) => strips.some((s) => x > s[0] && x < s[2] && z > s[1] && z < s[3]);

test('a square without a room stays whole', () => {
  assert.equal(outside(0, 0, 4, [room(5, 5, 9, 9)]), null);
  assert.equal(outside(0, 0, 4, []), null);
});

test('a room is left out with the ground under its walls, the rest is covered once', () => {
  const rings = [room(1, 1, 2.5, 10), room(2.7, 1, 6, 10)]; // two rooms, 20 cm of wall between them
  const strips = outside(0, 0, 4, rings);
  for (const [x, z] of [[1.5, 2], [2.6, 3], [3.9, 3.9], [1.05, 1.05]]) assert.ok(!has(strips, x, z), `${x}, ${z}`);
  for (const [x, z] of [[0.5, 0.5], [3, 0.5], [0.4, 3.9]]) assert.ok(has(strips, x, z), `${x}, ${z}`);
  assert.ok(strips.length <= 3, `${strips.length} strips`);
  // Nothing twice: a bright line would show there.
  for (let x = 0.03; x < 4; x += 0.11) for (let z = 0.03; z < 4; z += 0.11) {
    assert.ok(strips.filter((s) => x > s[0] && x < s[2] && z > s[1] && z < s[3]).length <= 1);
  }
  // No more than 30 cm of dark ground along the outside of a wall.
  assert.ok(has(strips, 0.65, 3) && has(strips, 3, 0.65));
});

test('a square wholly indoors is gone', () => {
  assert.deepEqual(outside(0, 0, 4, [room(-1, -1, 5, 5)]), []);
});
