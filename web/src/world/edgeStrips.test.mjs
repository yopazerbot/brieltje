import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (s, c, next) => next(/^\.\.?\//.test(s) && !/\.(m?js|ts|json)$/.test(s) ? `${s}.ts` : s, c) });
const { edgeStrips, inCovers, pathSides } = await import('./edgeStrips.ts');

const field = [[0, 0], [20, 0], [20, 10], [0, 10]];
const flat = () => 0;
/** The strips' corners that lie on the ground the grass grows over, and whether every triangle faces up. */
function read(squares) {
  const inner = [];
  let up = true;
  for (const g of squares.values()) {
    const { position: p, way } = g.attributes;
    for (let i = 0; i < p.count; i++) if (way.getX(i) > 0) inner.push([p.getX(i), p.getZ(i), way.getY(i)]);
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) {
      const [q, r, s] = [a[i], a[i + 1], a[i + 2]].map((k) => [p.getX(k), p.getZ(k)]);
      if ((r[1] - q[1]) * (s[0] - q[0]) - (r[0] - q[0]) * (s[1] - q[1]) <= 0) up = false;
    }
  }
  return { inner, up };
}

test('the grass grows into the field from every side, whichever way its outline runs', () => {
  for (const line of [field, [...field].reverse()]) {
    const { inner, up } = read(edgeStrips([{ line, closed: true, into: 0.7, lift: 0.03, step: 2.4 }], flat, () => true));
    assert.ok(up, 'every triangle faces up');
    assert.ok(inner.length > 40);
    for (const [x, z] of inner) assert.ok(x > -0.01 && x < 20.01 && z > -0.01 && z < 10.01, `${x},${z} lies in the field`);
  }
});

test('and over both sides of a path, towards its middle', () => {
  const p = [0, 0, 10, 0, 20, 0];
  const edges = pathSides(p, () => 1).map((line) => ({ line, closed: false, into: 0.3, lift: 0.01, step: 2.4 }));
  const { inner, up } = read(edgeStrips(edges, flat, () => true));
  assert.ok(up);
  for (const [, z] of inner) assert.ok(Math.abs(Math.abs(z) - 0.7) < 1e-5);
});

test('no strip where another field or a road lies beside it', () => {
  const inNext = inCovers([[[[20, 0], [40, 0], [40, 10], [20, 10]]]]);
  const { inner } = read(edgeStrips([{ line: field, closed: true, into: 0.7, lift: 0.03, step: 2.4 }], flat, (x, z) => !inNext(x, z)));
  assert.ok(!inner.some(([x, z, there]) => there > 0.5 && x > 19 && z > 1 && z < 9), 'none along the shared side');
});

test('round a gap in a wood the grass grows out of it, whichever way its outline runs', () => {
  const inWood = inCovers([[[[-20, -20], [40, -20], [40, 30], [-20, 30]], field]]);
  assert.ok(inWood(-5, 5) && !inWood(10, 5) && !inWood(50, 5), 'the gap is no wood');
  for (const line of [field, [...field].reverse()]) {
    const { inner, up } = read(edgeStrips([{ line, closed: true, gap: true, into: 1.6, lift: 0.08, step: 2.4 }], flat, (x, z) => !inWood(x, z)));
    assert.ok(up, 'every triangle faces up');
    assert.ok(inner.length > 40 && inner.every(([, , there]) => there === 1));
    for (const [x, z] of inner) assert.ok(x < 0.01 || x > 19.99 || z < 0.01 || z > 9.99, `${x},${z} lies in the wood`);
  }
});
