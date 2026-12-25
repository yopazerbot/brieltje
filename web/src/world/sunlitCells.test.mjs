import assert from 'node:assert/strict';
import test from 'node:test';
import { sunlit, sunReaches } from './sunlitCells.ts';

// A room of 6 by 5 m, its one window in the wall at z = 5, the sun low behind it: a metre up for every two along the floor.
const WINDOW = [2, 5, 4, 5, 0.8, 2.2];
const sun = { x: 0, y: 0.5, z: 1 };
/** A cube of 40 cm that stands at (x, z), `up` over the floor */
const cube = (x, z, up = 0) => [x - 0.2, up, z - 0.2, x + 0.2, up + 0.4, z + 0.2];

test('the sun reaches what stands where it falls in', () => {
  assert.ok(sunReaches(cube(3, 2), 0, sun, [WINDOW]), 'on the lit patch: 3 m in, its ray 1.5 m up at the window');
  assert.ok(sunReaches(cube(2, 2), 0, sun, [WINDOW]), 'half in it');
  assert.ok(!sunReaches(cube(5, 2), 0, sun, [WINDOW]), 'beside it');
  assert.ok(!sunReaches(cube(3, 4.7), 0, sun, [WINDOW]), 'under the sill');
  assert.ok(sunReaches(cube(3, 4.7, 0.7), 0, sun, [WINDOW]), 'as high as the sill');
  assert.ok(!sunReaches(cube(3, 2, 2.2), 0, sun, [WINDOW]), 'by the ceiling, over the ray');
});

test('it comes from its own side only, in at an angle too', () => {
  assert.ok(!sunReaches(cube(3, 2), 0, { ...sun, z: -1 }, [WINDOW]), 'the sun behind the other wall');
  assert.ok(!sunReaches(cube(3, 2), 0, { x: 1, y: 0.5, z: 0 }, [WINDOW]), 'along the wall');
  const slant = { x: 0.7, y: 0.5, z: 1 };
  assert.ok(sunReaches(cube(1, 2), 0, slant, [WINDOW]));
  assert.ok(!sunReaches(cube(3.5, 2), 0, slant, [WINDOW]));
  assert.ok(sunReaches(cube(3, 2), 0, sun, [[4, 5, 2, 5, 0.8, 2.2]]), 'whichever end of the opening comes first');
});

test('of a mesh the lit cells stay, in their own corners', () => {
  const index = Uint16Array.of(0, 1, 2, 3, 4, 5, 6, 7, 8);
  const cells = { starts: Uint32Array.of(0, 3, 6, 9), boxes: Float32Array.from([...cube(3, 2), ...cube(5, 2), ...cube(3.4, 1.5)]) };
  const lit = sunlit(index, cells, sun, [WINDOW]);
  assert.deepEqual([...lit], [0, 1, 2, 6, 7, 8]);
  assert.ok(lit instanceof Uint16Array);
  assert.equal(sunlit(index, cells, { ...sun, z: -1 }, [WINDOW]), null);
});
