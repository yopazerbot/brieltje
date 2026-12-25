import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (s, c, next) => next(/^\.\.?\//.test(s) && !/\.(m?js|ts|json)$/.test(s) ? `${s}.ts` : s, c) });
const { bySquare, isRut, rutGeometry, sides, takeRuts } = await import('./farmRuts.ts');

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

test('a strip cut slantwise at both ends has two sides, nearly equally long', () => {
  // Cut off at 25 degrees at one end and 35 at the other, neither end square across.
  const two = sides([[0, 0], [30, 0], [31.18, 0.55], [0.79, 0.55]]);
  assert.equal(two.length, 2);
  const [a, b] = two.map((line) => Math.max(...line.map((q) => q[4])));
  assert.ok(Math.abs(a - b) < 1, `${a.toFixed(1)} m and ${b.toFixed(1)} m`);
});

test('both data files: no long strip is left out, the tiles draw none, and the squares hold them all', () => {
  const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
  for (const [name, data] of [['round home', read('../data/house_shell.json').surroundings], ['the village', read('../data/village.json')]]) {
    const strips = data.prisms.filter((p) => p.m === 'track' && p.p.length === 1 && isRut(p.p[0]));
    const long = strips.filter((p) => p.p[0].reduce((sum, q, i, ring) => sum + Math.hypot(q[0] - ring[(i + 1) % ring.length][0], q[1] - ring[(i + 1) % ring.length][1]), 0) > 14);
    const set = { prisms: data.prisms };
    const ruts = takeRuts(set);
    assert.ok(ruts.length > 60, `${name}: ${ruts.length} ruts`);
    for (const p of long) assert.ok(ruts.includes(p.p[0]), `${name}: no rut for the strip at ${p.p[0][0]}`);
    assert.ok(!set.prisms.some((p) => strips.includes(p)) && data.prisms.length > set.prisms.length, `${name}: a strip still among the tiles' covers`);
    const squares = bySquare(ruts);
    assert.equal(squares.flat().length, ruts.length);
    assert.ok(squares.length > 5 && squares.every((s) => s.length < 40), `${name}: ${squares.map((s) => s.length)}`);
    // A square's shape: every triangle faces up, and a rut that goes on in another square's doesn't fade at the border.
    const some = rutGeometry(squares[0], () => 0, () => false, ruts);
    const whole = rutGeometry(ruts, () => 0, () => false);
    assert.ok(some.index.count > 0 && some.index.count < whole.index.count);
    assert.equal(squares.reduce((n, s) => n + rutGeometry(s, () => 0, () => false, ruts).index.count, 0), whole.index.count);
    const there = (g) => { let n = 0; for (let i = 0; i < g.attributes.rut.count; i++) n += g.attributes.rut.getZ(i); return n; };
    assert.ok(Math.abs(squares.reduce((n, s) => n + there(rutGeometry(s, () => 0, () => false, ruts)), 0) - there(whole)) < 0.01, `${name}: ruts fade at the squares' borders`);
  }
});
