import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeSolids } from '../../shared/parking.mjs';
import { blockKind } from '../../shared/smash.mjs';
import { makeTerrain } from '../../shared/terrain.mjs';

// The fences round the pastures with a herd (tools/pasture_fences.mjs, drawn by world/pastureFence.ts).
const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const village = read('../data/village.json');
const own = village.prisms.filter((p) => p.w);
const lineOf = (p) => [0, 1].map((k) => [0, 1].map((i) => (p.p[0][k][i] + p.p[0][3 - k][i]) / 2));
const fromLine = (x, z, [[ax, az], [bx, bz]]) => {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
  return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
};

test('blocks like any low fence: hopped over, on the relief; a car breaks the wires, not the steel gate', () => {
  assert.ok(own.length > 200 && own.filter((p) => p.w === 2).length > 15);
  for (const p of own) {
    assert.equal(p.m, 'fence');
    assert.equal(p.d, 8);
    assert.ok(p.y1 - p.y0 <= 1.4, 'low enough to hop over (world/collision.ts FENCE_LOW)');
    assert.equal(blockKind(p), p.w === 2 ? null : 'fence');
  }
});

test('a post by every wire, no post on its own, one kind to a fence', () => {
  const posts = village.posts.filter((q) => q.length === 4);
  const lines = own.map(lineOf);
  for (const [x, z, h, kind] of posts) {
    assert.ok(lines.some((l) => fromLine(x, z, l) < 0.3), `a post alone at ${x}, ${z}`);
    assert.ok(h > 1 && h < 1.5 && (kind === 1 || kind === 2));
  }
  for (const l of lines) for (const [x, z] of l) assert.ok(posts.some((q) => Math.hypot(q[0] - x, q[1] - z) < 4.2), `wires without a post at ${x}, ${z}`);
});

test('the animals stay clear of their fence, and the villagers of all of them', () => {
  const solids = makeSolids(own, makeTerrain(read('../../shared/terrain.json')).height);
  const free = (x, z, r) => solids.boxFree(x, z, 0, r, r, -100, 200);
  for (const file of ['../data/countryside.json', '../data/village_herds.json']) {
    for (const herd of read(file).herds) for (const a of herd.animals) {
      a.spots.forEach(([x, z], i) => { // and on the way to the next
        const [u, w] = a.spots[(i + 1) % a.spots.length];
        for (let k = 0; k < 1; k += 0.02) assert.ok(free(x + (u - x) * k, z + (w - z) * k, 0.8), `${herd.kind} on its way from ${x}, ${z}`);
      });
    }
  }
  const { walks, bikes } = read('../data/villagers.json');
  for (const l of [...walks, ...bikes]) for (let i = 0; i < l.length; i += 2) assert.ok(free(l[i], l[i + 1], 0.6), `somebody walks into it at ${l[i]}, ${l[i + 1]}`);
});
