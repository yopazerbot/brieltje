import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The land round the village (tools/farmland.py writes data/farmland.json). One of these fails after a change to
// village.json or shared/bounds.json: run that tool again.
const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const farm = read('../data/farmland.json');
const village = read('../data/village.json');
const relief = read('../../shared/terrain.json');
const threes = (list) => Array.from({ length: list.length / 3 }, (_, i) => list.slice(i * 3, i * 3 + 3));
const near = threes(farm.near);
const far = threes(farm.trees);

const inRing = (ring, x, z) => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
  }
  return odd;
};
const boxed = (rings) => {
  const xs = rings[0].map((p) => p[0]);
  const zs = rings[0].map((p) => p[1]);
  return { rings, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
};
const within = (b, x, z) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && inRing(b.rings[0], x, z) && !b.rings.slice(1).some((h) => inRing(h, x, z));
/** Further than some 5 m inside a field's edge. */
const deep = (b, x, z) => [[5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [-4, 4], [4, -4], [-4, -4]].every(([dx, dz]) => within(b, x + dx, z + dz));

test('there are fields, meadows, woods and trees, all on the relief', () => {
  assert.ok(farm.fields.length > 200 && farm.meadows.length > 300 && farm.woods.length > 10 && near.length > 1000 && far.length > 2000);
  const [x1, z1] = [relief.x0 + relief.step * (relief.nx - 1), relief.z0 + relief.step * (relief.nz - 1)];
  const on = (x, z) => x > relief.x0 && x < x1 && z > relief.z0 && z < z1;
  for (const f of [...farm.fields, ...farm.meadows]) assert.ok(f.p[0].every(([x, z]) => on(x, z)));
  for (const [x, z, h] of [...near, ...far]) assert.ok(on(x, z) && h >= 5 && h <= 38);
});

test('a field lies in one tile, as the village\'s own do', () => {
  const tile = (v, c) => Math.floor((v - c) / 200 + 0.5);
  for (const p of [...farm.fields.map((f) => f.p), ...farm.woods]) {
    const b = boxed(p);
    assert.equal(tile(b.x0 + 0.05, 4.45), tile(b.x1 - 0.05, 4.45));
    assert.equal(tile(b.z0 + 0.05, -3), tile(b.z1 - 0.05, -3));
  }
});

test('every tree a player can come close to is a real one: no picture within 38 m of the edge of the game', () => {
  const ring = read('../../shared/bounds.json').map;
  const off = (x, z) => Math.min(...ring.map(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
    return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
  }));
  for (const [x, z] of far) assert.ok(!inRing(ring, x, z) && off(x, z) > 38, `${x},${z}`);
});

test('no real tree stands in a street, a building or a field', () => {
  const blocks = village.prisms.filter((p) => p.p && (p.m === 'road' || (p.m.startsWith('nb_') && p.m !== 'nb_hedge'))).map((p) => boxed(p.p));
  const fields = farm.fields.map((f) => boxed(f.p));
  for (const [x, z] of near) {
    assert.ok(!blocks.some((b) => within(b, x, z)), `block at ${x},${z}`);
    assert.ok(!fields.some((b) => deep(b, x, z)), `field at ${x},${z}`);
  }
});

/** Points a metre and a half apart over a ring, half a metre inside its edge. */
const over = (ring) => {
  const b = boxed([ring]);
  const out = [];
  for (let x = b.x0; x <= b.x1; x += 1.5) for (let z = b.z0; z <= b.z1; z += 1.5) if ([[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([dx, dz]) => within(b, x + dx, z + dz))) out.push([x, z]);
  return out;
};

test('no field, no nursery\'s row and no orchard on the ground of one of the game\'s own houses', () => {
  // The plots of the houses one walks into, and the drives and gardens the hand-made models lay (tools/farmland.py homes).
  const plots = [];
  const data = new URL('../data/', import.meta.url);
  for (const f of fs.readdirSync(data).filter((n) => n.endsWith('_shell.json'))) {
    const { plot } = read(`../data/${f}`);
    if (plot?.length > 2) plots.push([f, plot]);
  }
  const models = new URL('../../public/models/', import.meta.url);
  for (const f of fs.readdirSync(models).filter((n) => n.endsWith('.glb'))) {
    const b = fs.readFileSync(new URL(f, models));
    const { nodes = [] } = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
    for (const n of nodes) for (const ring of n.extras?.clear ?? []) if (ring.length > 2) plots.push([f, ring]);
  }
  assert.ok(plots.length > 40 && plots.some(([f]) => f === 'friends_house_shell.json') && plots.some(([f]) => f === 'molenhoek_home_shell.json'));
  const fields = [...farm.fields.map((f) => [`${f.c ?? f.m} (farmland.json)`, boxed(f.p)]), ...farm.woods.map((p) => ['wood (farmland.json)', boxed(p)]),
    ...village.prisms.filter((p) => p.m.startsWith('field')).map((p) => [`${p.c ?? p.m} (village.json)`, boxed(p.p)])];
  const bad = new Set();
  for (const [name, ring] of plots) {
    const spots = over(ring);
    for (const [what, b] of fields) if (spots.some(([x, z]) => within(b, x, z))) bad.add(`${what} on ${name} at ${ring[0].map(Math.round)}`);
  }
  assert.deepEqual([...bad], []);
});
