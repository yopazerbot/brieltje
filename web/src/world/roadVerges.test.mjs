import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (s, c, next) => next(/^\.\.?\//.test(s) && !/\.(m?js|ts|json)$/.test(s) ? `${s}.ts` : s, c) });
const { past, vergeEdges } = await import('./roadVerges.ts');
const { edgeStrips } = await import('./edgeStrips.ts');

/** A road along x, 20 m, 2 m either side of its middle. */
const road = (more = {}) => ({ p: [0, 0, 5, 0, 10, 0, 15, 0, 20, 0], w: Array(10).fill(2), q: Array(10).fill(0), k: Array(5).fill(0), verge: 0.3, kerbs: true, loose: false, ...more });
/** The strips' corners on the road's side of their line. */
function inner(edges) {
  const out = [];
  for (const g of edgeStrips(edges, () => 0, () => true).values()) {
    const { position: p, way } = g.attributes;
    for (let i = 0; i < p.count; i++) if (way.getX(i) > 0) out.push([p.getX(i), p.getZ(i)]);
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) {
      const [q, r, s] = [a[i], a[i + 1], a[i + 2]].map((k) => [p.getX(k), p.getZ(k)]);
      assert.ok((r[1] - q[1]) * (s[0] - q[0]) - (r[0] - q[0]) * (s[1] - q[1]) > 0, 'every triangle faces up');
    }
  }
  return out;
}

test('along both sides, from past the verge to just over the road\'s edge', () => {
  const edges = vergeEdges([road()], []);
  assert.equal(edges.length, 2);
  for (const e of edges) for (const [, z] of e.line) assert.ok(Math.abs(Math.abs(z) - 2 - past(0.3)) < 1e-9);
  for (const [, z] of inner(edges)) assert.ok(Math.abs(z) > 1.3 && Math.abs(z) < 2.8, String(z));
});

test('not where a kerb stands, and past a paved apron', () => {
  const edges = vergeEdges([road({ k: [1, 1, 0, 0, 0], q: [0, 1.5, 0, 1.5, 0, 1.5, 0, 1.5, 0, 1.5] })], []);
  const plus = edges.filter((e) => e.line[0][1] > 0);
  assert.equal(plus.length, 1);
  assert.deepEqual(plus[0].line.map(([x]) => x).sort((a, b) => a - b), [10, 15, 20]);
  const minus = edges.find((e) => e.line[0][1] < 0);
  assert.ok(minus.line.every(([, z]) => Math.abs(z + 3.5 + past(0.3)) < 1e-9));
});

test('a gravel lane\'s dead end grows over, not where it meets a road', () => {
  const other = { p: [23, -10, 23, 0, 23, 10], w: Array(6).fill(2) };
  const lane = road({ loose: true });
  const ends = vergeEdges([lane], [lane, other]).slice(2);
  assert.equal(ends.length, 1);
  const at = inner(ends);
  assert.ok(at.every(([x]) => x > -0.5 && x < 6.6), 'inwards from the end at x 0');
  assert.equal(vergeEdges([lane], [lane]).length, 4);
  assert.ok(inner(vergeEdges([lane], [lane]).slice(3)).every(([x]) => x < 20.5 && x > 13.4));
});
