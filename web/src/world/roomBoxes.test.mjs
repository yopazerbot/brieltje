import assert from 'node:assert/strict';
import test from 'node:test';

const { rectangles, roomBoxes } = await import('./roomBoxes.ts');
const area = (r) => r.reduce((sum, [u0, d0, u1, d1]) => sum + (u1 - u0) * (d1 - d0), 0);

test('a plain floor is one rectangle, however its outline runs', () => {
  assert.deepEqual(rectangles([0, 0, 4, 0, 4, 3, 0, 3]), [[0, 0, 4, 3]]);
  assert.deepEqual(rectangles([0, 3, 4, 3, 4, 0, 2, 0, 0, 0]), [[0, 0, 4, 3]]); // the other way round, with a point too many
});

test('a floor with a corner cut out leaves that corner free', () => {
  const r = rectangles([0, 0, 6, 0, 6, 5, 2, 5, 2, 3, 0, 3]);
  assert.equal(area(r), 6 * 5 - 2 * 2);
  assert.ok(!r.some(([u0, d0, u1, d1]) => 1 > u0 && 1 < u1 && 4 > d0 && 4 < d1));
});

test('a floor round a gap is two rectangles in one strip', () => {
  const r = rectangles([0, 0, 5, 0, 5, 1, 2, 1, 2, 3, 5, 3, 5, 4, 0, 4]);
  assert.equal(area(r), 5 * 4 - 3 * 2);
  assert.ok(!r.some(([u0, d0, u1, d1]) => 3 > u0 && 3 < u1 && 2 > d0 && 2 < d1));
});

test('beside a slanting edge a rectangle goes as far as its middle', () => {
  assert.deepEqual(rectangles([0, 0, 2, 0, 2, 2, 0, 1]), [[0, 0, 2, 1.5]]);
});

test("a room's box reaches a little past its floor and its ceiling", () => {
  const [b] = roomBoxes([[0, 0, 4, 0, 4, 3, 0, 3]], 3, 5.5);
  assert.deepEqual(b.map((v) => +v.toFixed(3)), [-0.12, 2.88, -0.12, 4.12, 5.62, 3.12]);
});
