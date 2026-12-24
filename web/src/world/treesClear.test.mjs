// No tree of the data stands in a house (tools/clear_trees.py takes them out): a crown grew out of a flat roof, a trunk
// stood in a carport.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));

const inRing = (x, z, ring) => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) on = !on;
  }
  return on;
};

for (const [name, data] of [['village', read('village.json')], ['ring', read('house_shell.json').surroundings]]) {
  test(`${name}: no tree's trunk stands in a house's walls or under its flat roof`, () => {
    const houses = data.prisms.filter((p) => p.m.startsWith('nb_') && p.m !== 'nb_hedge');
    assert.ok(houses.length > 500 && data.trees.length > 1000, `${houses.length} blocks, ${data.trees.length} trees`);
    const boxes = houses.map((p) => {
      const xs = p.p[0].map((q) => q[0]), zs = p.p[0].map((q) => q[1]);
      return { p, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    });
    const bad = [];
    for (const t of data.trees)
      for (const b of boxes)
        if (t.x > b.x0 && t.x < b.x1 && t.z > b.z0 && t.z < b.z1 && inRing(t.x, t.z, b.p.p[0]) && !b.p.p.slice(1).some((h) => inRing(t.x, t.z, h))) bad.push([t.x, t.z]);
    assert.deepEqual(bad, []);
  });
}
