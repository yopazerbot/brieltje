import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (s, c, next) => next(/^\.\.?\//.test(s) && !/\.(m?js|ts|json)$/.test(s) ? `${s}.ts` : s, c) });
const { isRut, sides } = await import('./farmRuts.ts');

/** A strip 55 cm wide with a bend in it: 10 m along x, then 10 m along z. */
const bent = [[0, 0], [10, 0], [10, 10], [9.45, 10], [9.45, 0.55], [0, 0.55]];

test('a rut is a strip as wide as a wheel\'s track; a worn patch in a yard is not', () => {
  assert.ok(isRut(bent));
  assert.ok(!isRut([[0, 0], [6, 0], [6, 5], [0, 5]]));
  assert.ok(!isRut([[0, 0], [20, 0], [20, 2.5], [0, 2.5]]));
});

test('its two sides run the same way, end to end, their inward sides facing each other', () => {
  for (const ring of [bent, [...bent].reverse(), [...bent.slice(3), ...bent.slice(0, 3)]]) {
    const two = sides(ring);
    assert.equal(two.length, 2);
    for (const line of two) {
      for (let k = 1; k < line.length; k++) assert.ok(Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]) < 1.31, 'stations close enough for the relief');
      // Half a rut inward lies the middle, all along, the bend too.
      for (const [x, z, nx, nz] of line) {
        const [mx, mz] = [x + nx * 0.275, z + nz * 0.275];
        assert.ok(Math.min(mx <= 9.8 ? Math.abs(mz - 0.275) : 9, mz >= 0.2 ? Math.abs(mx - 9.725) : 9) < 0.02, `${x},${z} points at the middle`);
      }
    }
    const start = two.map((line) => line.reduce((a, b) => (b[4] < a[4] ? b : a)));
    assert.ok(Math.hypot(start[0][0] - start[1][0], start[0][1] - start[1][1]) < 0.6, 'both told from the same end');
  }
});

test('a strip cut slantwise, or to a point, at a tile\'s border has two sides as well', () => {
  assert.equal(sides([[0, 0], [20, 0], [20.25, 0.55], [0, 0.55]]).length, 2);
  assert.equal(sides([[0, 0], [17, 0], [20, 0.55], [0, 0.55]]).length, 2);
});
