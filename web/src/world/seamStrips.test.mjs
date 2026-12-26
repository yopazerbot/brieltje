import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (s, c, next) => next(/^\.\.?\//.test(s) && !/\.(m?js|ts|json)$/.test(s) ? `${s}.ts` : s, c) });
const { seamStrips, BANK, BARE, INTO } = await import('./seamStrips.ts');

const drive = [[0, 0], [12, 0], [12, 4], [0, 4]];
const flat = () => 0;
/** Every corner of the strips, and whether every triangle faces up. */
function read(squares) {
  const all = [];
  let up = true;
  for (const g of squares.values()) {
    const { position: p, way } = g.attributes;
    for (let i = 0; i < p.count; i++) all.push({ x: p.getX(i), y: p.getY(i), z: p.getZ(i), d: way.getX(i), there: way.getY(i), bare: way.getZ(i) });
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) {
      const [q, r, s] = [a[i], a[i + 1], a[i + 2]].map((k) => [p.getX(k), p.getZ(k)]);
      if ((r[1] - q[1]) * (s[0] - q[0]) - (r[0] - q[0]) * (s[1] - q[1]) < -1e-9) up = false;
    }
  }
  return { all, up };
}
const inside = ({ x, z }, room = 0) => x > -room && x < 12 + room && z > -room && z < 4 + room;

test('the turf climbs to the paving and hangs over it, whichever way the outline runs', () => {
  for (const line of [drive, [...drive].reverse()]) {
    const { all, up } = read(seamStrips([{ line, closed: true, lift: 0.075 }], flat, () => true));
    assert.ok(up, 'every triangle faces up');
    for (const c of all) {
      if (c.d > 0.01) assert.ok(inside(c, 1e-4) && c.y > 0.075 && !inside(c, -INTO - 1e-3), 'the tufts lie on the paving, no further in than they may');
      if (c.d < -0.01) assert.ok(!inside(c, -1e-4) && c.y < 0.03, 'and start down on the lawn');
    }
    assert.ok(all.every((c) => c.bare === 0), 'a drive in the grass has no corner of lawn that anyone cuts');
  }
});

test('at a corner the strips of both sides meet on one line', () => {
  const { all } = read(seamStrips([{ line: drive, closed: true, lift: 0.075 }], flat, () => true));
  const tips = all.filter((c) => c.d > 0.01 && Math.hypot(c.x, c.z) < 0.3);
  assert.equal(tips.length, 2);
  assert.ok(Math.hypot(tips[0].x - tips[1].x, tips[0].z - tips[1].z) < 1e-6);
  assert.ok(Math.abs(tips[0].x - INTO) < 1e-3 && Math.abs(tips[0].z - INTO) < 1e-3);
});

test("some of the lawn's own corners are bare, on both their sides and nowhere else", () => {
  // Paths along two sides of a lawn: the lawn's corner pokes out at (0, 0); a hundred of them, 60 m apart.
  const list = Array.from({ length: 100 }, (_, i) => ({ line: [[60 * i, 20], [60 * i, 0], [60 * i + 20, 0]], closed: false, lift: 0.075 }));
  const sides = [list, list.map((e) => ({ ...e, line: [...e.line].reverse() }))];
  const worn = sides.map((edges) => read(seamStrips(edges, flat, () => true)).all.filter((c) => c.bare > 0));
  const some = worn.find((w) => w.length);
  assert.ok(some && worn.some((w) => !w.length), 'only where the lawn is the one that pokes out');
  const corners = new Set(some.map((c) => Math.round(c.x / 60)));
  assert.ok(corners.size > 50 && corners.size < 82, `${corners.size} of 100`);
  for (const c of some) assert.ok(Math.hypot(c.x - 60 * Math.round(c.x / 60), c.z) < BARE * 1.5);
});

test('a pavement keeps its own height at every point, and nothing lies where no grass is', () => {
  const { all } = read(seamStrips([{ line: [[0, 0], [10, 0], [20, 0]], closed: false, lift: [0.02, 0.09, 0.09] }], flat, (x) => x < 15));
  const at = (x) => all.find((c) => Math.abs(c.x - x) < 1e-6 && c.d > 0.01);
  assert.ok(Math.abs(at(0).y - 0.032) < 1e-5 && Math.abs(at(10).y - 0.102) < 1e-5);
  assert.ok(all.every((c) => c.x < 18), 'none past the grass but the piece it ends in');
  assert.ok(all.some((c) => c.there === 0));
  assert.ok(BANK < BARE);
});
