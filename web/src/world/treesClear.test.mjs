// No tree of the data stands in a house (tools/clear_trees.py takes them out): a crown grew out of a flat roof, a trunk
// stood in a carport. And none on a road or a track (it puts them beside it), nor in the grass between a track's two ruts:
// a whole row stood on a lane.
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

test('no tree\'s trunk stands on a road or a track', () => {
  const sets = [read('village.json'), read('house_shell.json').surroundings];
  const roads = sets.flatMap((d) => d.prisms).filter((p) => p.m === 'road' || p.m === 'track');
  assert.ok(roads.length > 150, `${roads.length} roads`);
  const bad = [];
  for (const t of sets.flatMap((d) => d.trees))
    for (const { p } of roads) if (inRing(t.x, t.z, p[0]) && !p.slice(1).some((h) => inRing(t.x, t.z, h))) bad.push([t.x, t.z]);
  assert.deepEqual(bad, []);
});

test('no tree\'s trunk stands between the two ruts of a track', () => {
  const sets = [read('village.json'), read('house_shell.json').surroundings];
  const boxes = sets.flatMap((d) => d.prisms).filter((p) => p.m === 'track').map((p) => {
    const xs = p.p[0].map((q) => q[0]), zs = p.p[0].map((q) => q[1]);
    return { p, x0: Math.min(...xs) - 2, x1: Math.max(...xs) + 2, z0: Math.min(...zs) - 2, z1: Math.max(...zs) + 2 };
  });
  const bad = [];
  for (const t of sets.flatMap((d) => d.trees)) {
    const near = boxes.filter((b) => t.x > b.x0 && t.x < b.x1 && t.z > b.z0 && t.z < b.z1);
    if (!near.length) continue;
    /** Metres to a rut that way, 9 for none within the widest strip of grass between two. */
    const rut = (a) => {
      for (let d = 0; d < 1.7; d += 0.1) {
        const [x, z] = [t.x + Math.cos(a) * d, t.z + Math.sin(a) * d];
        if (near.some(({ p }) => inRing(x, z, p.p[0]) && !p.p.slice(1).some((h) => inRing(x, z, h)))) return d;
      }
      return 9;
    };
    for (let k = 0; k < 18; k++) if (rut((k * Math.PI) / 18) + rut((k * Math.PI) / 18 + Math.PI) < 1.7) { bad.push([t.x, t.z]); break; }
  }
  assert.deepEqual(bad, []);
});
