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
const { eaveOf, planEaves, roofOver, wallOver } = await import('./housePlan.ts');
const { BlockGrid, Houses } = await import('./houseKeys.ts');
const { planRoofs } = await import('./roofPlan.ts');

const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const sets = { village: read('../data/village.json'), ring: read('../data/house_shell.json').surroundings };

for (const [name, set] of Object.entries(sets)) {
  test(`no wall comes up through the tiles over it (${name})`, () => {
    const prisms = set.prisms ?? [];
    const houses = new Houses(prisms);
    const lids = new BlockGrid();
    for (const p of prisms) if (p.m === 'nb_roof') lids.add(p);
    const standing = (x, z) => [...houses.wallsAt(x, z).map((w) => w.p), ...lids.at(x, z)];
    const plan = planRoofs(set.roofs, prisms, set.openings ?? [], set.solar ?? [], standing);
    const roofs = set.roofs.map((r) => plan.drawn.get(r) ?? r);
    planEaves(roofs, houses);
    // (Up to 22 mm under the far side of a few closed slopes, whose far eaves are another wall's.)
    const through = roofs.filter((r) => !r.lm).map((r) => [wallOver(r, houses), r]).filter(([over]) => over > 0.025);
    if (process.env.SHOW) for (const [over, r] of through.sort((a, b) => b[0] - a[0])) console.log(over.toFixed(3), r.shape ?? 'gable', r.closed ? 'closed' : '', r.p[0].map(Math.round).join(','), r.y, r.ridge);
    assert.equal(through.length, 0, through.slice(0, 8).map(([over, r]) => `${over.toFixed(2)} m at ${r.p[0]}`).join('; '));
  });
}

test('a gentle roof keeps its tiles over the walls and a steep one its drop at the eaves', () => {
  const at = (ridge) => ({ p: [[0, 0], [12, 0], [12, 8], [0, 8]], y: 3, ridge });
  for (const ridge of [3.2, 3.6, 4.5, 6, 8]) {
    const r = at(ridge);
    assert.ok(roofOver(r, 6, 0) >= 3 + 0.029, `the walls' line under a ridge at ${ridge}`);
    assert.ok(eaveOf(r, 8) < 3.03 && eaveOf(r, 8) >= 2.85);
  }
  assert.equal(eaveOf(at(8), 8), 2.85);
});
