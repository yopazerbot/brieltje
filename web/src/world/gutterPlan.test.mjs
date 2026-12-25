// The pitched roofs' gutters and downpipes (world/gutterPlan.ts): no gutter across another roof's tiles; each pipe down a real
// wall, clear of windows and doors, on something that carries it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

// The modules import each other without extensions, as Vite has them: add .ts here.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { Houses, BlockGrid } = await import('./houseKeys.ts');
const { planEaves, planFloating, RoofGrid, roofOver, roofRect } = await import('./housePlan.ts');
const { planRoofs } = await import('./roofPlan.ts');
const { GUTTER_OUT, planGutters, PIPE_OFF } = await import('./gutterPlan.ts');
const { makeTerrain } = await import('../../shared/terrain.mjs');

const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const shell = read('../data/house_shell.json');
const terrain = makeTerrain(read('../../shared/terrain.json'));
const groundAt = (x, z) => shell.ground + terrain.height(x, z);
const sets = { village: read('../data/village.json'), ring: shell.surroundings };

/** A set's houses, its drawn roofs, their gutters and their pipes, as world/houseIndex.ts has them. */
function plan(set, ground = groundAt) {
  const { roofs, prisms = [], openings: all = [], solar = [], unfiltered } = set;
  const houses = new Houses(prisms);
  const lids = new BlockGrid();
  for (const p of prisms) if (p.m === 'nb_roof') lids.add(p);
  const standing = (x, z) => [...houses.wallsAt(x, z).map((w) => w.p), ...lids.at(x, z)];
  const { drawn } = planRoofs(roofs, prisms, all, solar, standing, unfiltered && { roofs: unfiltered.roofs, prisms: unfiltered.prisms ?? [] });
  const shown = roofs.map((r) => drawn.get(r) ?? r);
  planEaves(shown, houses);
  const floating = planFloating(all, houses, shown);
  const openings = all.filter((o) => !floating.has(o));
  const grid = new RoofGrid(shown);
  const find = planGutters(houses, lids, grid, () => openings, ground);
  const pipes = [];
  const gutters = [];
  let eaves = 0;
  for (const r of shown) {
    if (r.ceiling || r.lm) continue; // theirs go all along, their pipes at the roof's own corners
    const { c, L, W, along, across } = roofRect(r);
    const { parts, pipes: two } = find(r);
    const back = (v) => [-v[0], -v[1]];
    const sides = [[c[0], along, back(across), L], [c[3], along, across, L], [c[0], across, back(along), W], [c[1], across, along, W]];
    parts.forEach((list, k) => gutters.push({ r, k, corner: sides[k][0], d: sides[k][1], n: sides[k][2], long: sides[k][3] + 0.6, parts: list }));
    two.forEach((p, k) => {
      if (parts[k]) eaves++;
      if (p) pipes.push({ ...p, n: sides[k][2], parts: parts[k] });
    });
  }
  return { houses, lids, openings, grid, gutters, pipes, eaves };
}

for (const [name, set] of Object.entries(sets)) {
  const { houses, lids, openings, grid, gutters, pipes, eaves } = plan(set);

  test(`${name}: no gutter runs across another roof's tiles or under them, and most run all along`, () => {
    let [all, laid] = [0, 0];
    for (const { r, k, corner, d, n, long, parts } of gutters) {
      all += long;
      for (const [s0, s1] of parts) {
        assert.ok(s0 >= -1e-9 && s1 <= long + 1e-9 && s1 - s0 >= 0.8 - 1e-9, `${name}: a part from ${s0} to ${s1} of ${long}`);
        laid += s1 - s0;
        for (let i = 1; i < 8; i++) {
          const s = s0 + ((s1 - s0) * i) / 8 - 0.3;
          const [x, z] = [corner[0] + d[0] * s + n[0] * (0.3 + GUTTER_OUT), corner[1] + d[1] * s + n[1] * (0.3 + GUTTER_OUT)];
          if (r.closed && k === 1) continue; // the far slope's own height
          const over = grid.at(x, z).filter((q) => q !== r && roofOver(q, x, z) > r.y);
          assert.equal(over.length, 0, `${name}: a gutter under another roof's tiles at (${x.toFixed(1)}, ${z.toFixed(1)})`);
        }
      }
    }
    assert.ok(laid > all * 0.9 && laid < all, `${name}: ${laid.toFixed(0)} of ${all.toFixed(0)} m of eaves have a gutter`);
  });

  test(`${name}: every downpipe stands a hand off a wall, all the way down`, () => {
    assert.ok(pipes.length > eaves * 0.75, `${name}: ${pipes.length} pipes on ${eaves} eaves`);
    for (const p of pipes) {
      const where = `${name}: the pipe at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`;
      assert.ok(p.top - p.bottom > 1.49, `${where} is ${(p.top - p.bottom).toFixed(2)} m long`);
      assert.ok(p.out > 0.09 && p.out < 1.8, `${where}: its gutter hangs ${p.out.toFixed(2)} m out`);
      assert.ok(p.parts.length > 0, `${where} has no gutter over it`);
      for (const t of [0.12, 0.5, 0.9]) {
        const y = p.bottom + (p.top - p.bottom) * t;
        const at = (k) => [p.x - p.n[0] * k, p.z - p.n[1] * k];
        assert.ok(houses.holds(...at(PIPE_OFF + 0.105), y), `${where}: no wall behind it at ${y.toFixed(2)}`);
        assert.ok(!houses.holds(...at(0), y), `${where} stands in a wall at ${y.toFixed(2)}`);
      }
    }
  });

  test(`${name}: a downpipe ends on the ground or on a roof under it, and runs through nothing`, () => {
    let low = 0;
    for (const p of pipes) {
      const ground = groundAt(p.x, p.z);
      const under = lids.at(p.x, p.z).filter((q) => q.y0 < p.top && q.y1 > ground);
      for (const q of under) assert.ok(q.y1 <= p.bottom + 1e-6, `${name}: through the flat roof at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
      if (p.bottom > ground) low++;
      else assert.ok(Math.abs(p.bottom - ground + 0.05) < 1e-6, `${name}: ${(p.bottom - ground).toFixed(2)} m off the ground at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
    }
    assert.ok(low < pipes.length / 4, `${name}: ${low} of ${pipes.length} end on a lower roof`);
  });

  test(`${name}: no downpipe before a window or a door`, () => {
    for (const p of pipes) {
      for (const o of openings) {
        if (o.y[0] > p.top || o.y[1] < p.bottom || Math.abs(o.a[0] - p.x) > 8 || Math.abs(o.a[1] - p.z) > 8) continue;
        const [dx, dz] = [o.b[0] - o.a[0], o.b[1] - o.a[1]];
        const t = Math.max(0, Math.min(1, ((p.x - o.a[0]) * dx + (p.z - o.a[1]) * dz) / (dx * dx + dz * dz || 1)));
        const far = Math.hypot(o.a[0] + dx * t - p.x, o.a[1] + dz * t - p.z);
        assert.ok(far > 0.25, `${name}: ${far.toFixed(2)} m from an opening at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
      }
    }
  });
}

/** The pipes of a house with walls 8 by 6 m, 5 m high, and a roof that reaches `wide` further on its south side; `more`: other blocks. */
const pipesOf = (wide, more = [], walls = [{ m: 'nb_red', y0: 0, y1: 5, p: [[[0, 0], [8, 0], [8, 6], [0, 6]]] }]) =>
  plan({ roofs: [{ p: [[0, 0], [8, 0], [8, 6 + wide], [0, 6 + wide]], y: 5, ridge: 8, tiles: '#444444' }], prisms: [...walls, ...more] }, () => 0).pipes;
const south = (p) => p.n[1] > 0.9;

test('under a roof that reaches out over its wall the pipe stands at the wall', () => {
  const p = pipesOf(0.8).find(south);
  assert.ok(Math.abs(p.z - (6 + PIPE_OFF)) < 1e-6, `at z ${p.z}`);
  assert.ok(Math.abs(p.out - (0.8 + 0.3 + 0.07 - PIPE_OFF)) < 1e-6, `its gutter ${p.out} m out`);
});

test('over an extension the pipe ends on its flat roof; against one as high as the eave there is none', () => {
  const lean = (y1) => ['nb_red', 'nb_roof'].map((m, k) => ({ m, y0: k * y1, y1: y1 + k * 0.2, p: [[[0, 6], [8, 6], [8, 9], [0, 9]]] }));
  const p = pipesOf(0, lean(2.6)).find(south);
  assert.ok(Math.abs(p.bottom - 2.8) < 1e-6, `it ends at ${p.bottom}`);
  assert.equal(pipesOf(0, lean(5)).filter(south).length, 0);
});

test('the upper of two roofs, a hand over the other, has no gutter on its tiles; one half on them has the free half', () => {
  const low = { p: [[0, 0], [8, 0], [8, 6], [0, 6]], y: 5, ridge: 8, tiles: '#444444' };
  const walls = [{ m: 'nb_red', y0: 0, y1: 5, p: [low.p] }];
  // Its south eave ends in the middle of the other's south slope, 10 cm over the tiles there.
  const up = (x) => ({ p: [[x, 1], [x + 6, 1], [x + 6, 4.13], [x, 4.13]], y: 6.55, ridge: 8.2, tiles: '#444444', fixed: true });
  const south = (x) => plan({ roofs: [low, up(x)], prisms: walls }, () => 0).gutters.filter((g) => g.r.y > 6 && g.k === 1)[0].parts;
  assert.deepEqual(south(1), []);
  const [[s0, s1], ...more] = south(5);
  assert.ok(more.length === 0 && s0 > 2.9 && s0 < 4 && Math.abs(s1 - 6.6) < 1e-6, `${s0} to ${s1}`);
});

test('a roof on nothing has no pipes', () => assert.deepEqual(pipesOf(0, [], []), []));
