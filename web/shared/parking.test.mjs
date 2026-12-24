import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { indoorRings } from './parking.mjs';

const square = (x0, z0, x1, z1) => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]];

test('the floors indoors on the ground: no upper floor, no terrace, none of what has no floor', () => {
  const prisms = [
    { n: 'ground floor', y1: 0, p: square(0, 0, 9, 12) },
    { n: '1st floor', y1: 3.05, p: square(0, -3, 9, 14) }, // reaches over a covered terrace and a carport
    { n: 'covered terrace', y1: -0.05, p: square(3, -3, 9, 0) },
    { n: 'driveway', y1: -0.05, p: square(0, 12, 4, 17) },
    { n: 'a room', y1: 5.1, p: square(40, 0, 44, 5) }, // of a house that stands higher
    { n: 'a room', y1: 8.1, p: square(40, 0, 44, 5) }, // its floor above
    { y1: 0, p: square(20, 20, 22, 22) },
  ];
  const rings = indoorRings(prisms, ['a room'], (x) => (x > 30 ? 5 : -0.1));
  assert.deepEqual(rings, [prisms[0].p[0], prisms[4].p[0]]);
  assert.deepEqual(indoorRings(prisms, [], () => -0.1), [prisms[0].p[0]], 'an unknown name is no room');
});

test('the main house: its ground floor is indoors, the ground round it is not', () => {
  const house = JSON.parse(readFileSync(new URL('../src/data/house_shell.json', import.meta.url), 'utf8'));
  const rings = indoorRings(house.prisms, [], () => house.ground);
  const inside = (x, z) => rings.some((r) => r.reduce((odd, [x1, z1], i) => {
    const [x2, z2] = r[(i + r.length - 1) % r.length];
    return z1 > z !== z2 > z && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1 ? !odd : odd;
  }, false));
  for (const [x, z] of [[1, 1], [8, 1], [4.5, 6], [8.5, 11.5]]) assert.ok(inside(x, z), `${x}, ${z} is indoors`);
  for (const [x, z] of [[6, -1.5], [6, -5], [2, 11.8], [-1, 5], [10, 5], [4.5, 14]]) assert.ok(!inside(x, z), `${x}, ${z} is out of doors`);
});
