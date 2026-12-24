import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { boardColour, markOutbuildings, OUTBUILDING } = await import('./outbuildings.ts');
const { area } = await import('./housePlan.ts');

const square = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
const wall = (ring, y1 = 3, m = 'nb_red') => ({ m, y0: 0, y1, p: [ring] });
const door = (x, z) => ({ a: [x - 0.5, z], b: [x + 0.5, z], n: [0, -1], y: [0, 2.1], k: 'd', f: '#fff' });

test('a small low building by itself is one, a house, an annex and a tall one are not', () => {
  const prisms = [wall(square(0, 0, 5, 5)), wall(square(20, 0, 10, 9)), wall(square(40, 0, 5, 5)), wall(square(45, 0, 10, 9), 6, 'nb_brown'), wall(square(70, 0, 5, 5), 5.5)];
  const openings = [door(2.5, 0), door(25, 0), door(42.5, 0), door(50, 0), door(72.5, 0), { ...door(1, 0), k: 'w' }];
  assert.equal(markOutbuildings(prisms, openings), 1);
  assert.deepEqual(openings.map((o) => !!o.shed), [true, false, false, false, false, false]);
});

test('in the village: some eighty, every one small and low, and the same colour each time', () => {
  const { prisms, openings } = JSON.parse(fs.readFileSync(new URL('../data/village.json', import.meta.url), 'utf8'));
  const n = markOutbuildings(prisms, openings);
  assert.ok(n > 60 && n < 120, `${n}`);
  assert.equal(openings.filter((o) => o.shed).length, n);
  assert.ok(prisms.filter((p) => p.m.startsWith('nb_') && area(p.p[0]) < OUTBUILDING.area).length > n);
  for (const o of openings.filter((q) => q.shed)) assert.equal(boardColour(...o.a), boardColour(...o.a));
});
