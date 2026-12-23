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
const { Houses, BlockGrid, isBrick } = await import('./houseKeys.ts');
const { planDownpipes, planReveals, planBases } = await import('./housePlan.ts');
const { planWallWindows } = await import('./wallWindows.ts');
const { makeTerrain } = await import('../../shared/terrain.mjs');

const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const terrain = makeTerrain(read('../../shared/terrain.json'));
const ground = read('../data/house_shell.json').ground;
const groundAt = (x, z) => ground + terrain.height(x, z);
const { prisms, openings, roofs } = read('../data/village.json');
const houses = new Houses(prisms);
const lids = new BlockGrid();
for (const p of prisms) if (p.m === 'nb_roof') lids.add(p);
const pipes = planDownpipes(prisms, openings, houses, lids, groundAt);
const plan = () => planWallWindows(prisms, openings, roofs, houses, pipes.values(), groundAt);
const made = plan();
const list = [...made].flatMap(([p, l]) => l.map((o) => [p, o]));

test('the bare walls get windows, and the same ones every time', () => {
  assert.ok(list.length > 700 && list.length < 3000, `${list.length}`);
  assert.deepEqual([...plan().values()], [...made.values()]);
});

test('each lies in its own wall: on its line, under its top, over the ground, with nothing in front', () => {
  for (const [p, o] of list) {
    assert.ok(isBrick(p.m) && !p.lm && !p.d);
    assert.ok(o.y[1] < p.y1 - 0.4 && o.y[0] > p.y0 + 0.45, 'height');
    const [x, z] = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
    assert.ok(o.y[0] > groundAt(x, z) + 0.45, 'over the ground');
    assert.ok(houses.wallsAt(x - o.n[0] * 0.1, z - o.n[1] * 0.1).some((w) => w.p === p), 'wall behind');
    for (const k of [0.1, 1, 1.9]) assert.ok(!houses.wallsAt(x + o.n[0] * k, z + o.n[1] * k).some((w) => w.p.y1 > o.y[0] && w.p.y0 < o.y[1]), 'free in front');
  }
});

test('nearly all sit back in a hole, and the holes the data has stay as they were', () => {
  const bases = planBases(prisms, openings, houses, groundAt);
  const { holes } = planReveals(list.map(([, o]) => o), houses, bases, groundAt);
  assert.ok(holes.size > 0.93 * list.length, `${holes.size} of ${list.length}`);
  const before = planReveals(openings, houses, bases, groundAt).holes;
  const after = planReveals([...openings, ...list.map(([, o]) => o)], houses, bases, groundAt).holes;
  for (const o of before.keys()) assert.ok(after.has(o));
  console.log(`# ${list.length} windows on ${made.size} blocks, ${holes.size} in a hole; barns' ${list.filter(([, o]) => o.shed).length}`);
});
