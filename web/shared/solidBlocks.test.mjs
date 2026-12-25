import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownBlocks, solidBlock, solidBlocks, solidVillage } from './solidBlocks.mjs';
import { smashPieces } from './smash.mjs';

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const village = read('../src/data/village.json');
const surroundings = read('../src/data/house_shell.json').surroundings;

test('a block is solid where its model draws the walls, and else stays the block it was', () => {
  const plain = { m: 'nb_red', p: [[[0, 0], [4, 0], [4, 4], [0, 4]]], y0: 0, y1: 5, lm: 'church' };
  assert.equal(solidBlock(plain), plain, 'the same object: nothing made for the many blocks without a second outline');
  const drawn = [[[0, 0], [3, 0], [3, 4], [0, 4]]];
  const block = solidBlock({ ...plain, solid: { p: drawn } });
  assert.deepEqual([block.p, block.y0, block.y1, block.m, block.lm], [drawn, 0, 5, 'nb_red', 'church']);
  assert.equal(solidBlock({ ...plain, solid: { p: drawn, y0: 2.4 } }).y0, 2.4, 'its foot too, where the model stands on posts');
  assert.equal(solidBlock(block), block, 'once is enough');
});

test('the solid blocks keep the order and the number of the drawn ones: what breaks is counted by place', () => {
  for (const [name, set] of [['village', village], ['ring', surroundings]]) {
    const list = solidBlocks(set.prisms, set.walls);
    assert.equal(list.length, set.prisms.length + (set.walls?.length ?? 0), name);
    set.prisms.forEach((p, i) => assert.ok(list[i] === p || (p.solid && list[i].m === p.m && list[i].n === p.n && list[i].y1 === p.y1), `${name} block ${i}`));
    const drawn = smashPieces([{ prisms: set.prisms, trees: set.trees }]), solid = smashPieces([{ prisms: list, trees: set.trees }]);
    assert.equal(solid.length, drawn.length, `${name}: the page counts the drawn blocks, the server the solid ones`);
    assert.deepEqual(solid.map((q) => q.kind), drawn.map((q) => q.kind), name);
  }
});

test('the village as solids: its walls among the blocks, the rest untouched', () => {
  const solid = solidVillage(village);
  assert.equal(solid.prisms.length, village.prisms.length + village.walls.length);
  assert.equal(solid.walls, undefined);
  assert.equal(solid.trees, village.trees);
  assert.equal(solidVillage(solid).prisms.length, solid.prisms.length, 'twice is the same');
});

test("a hedge a model brings itself and the village's walls have too is solid once, by the drawn outline", () => {
  const block = (x0, x1, y1 = 1.45) => ({ m: 'nb_hedge', p: [[[x0, 0.05], [x1, 0.05], [x1, 0.95], [x0, 0.95]]], y0: -0.1, y1 });
  const wall = { m: 'nb_hedge', p: [[[0, 0], [5, 0], [5, 1], [0, 1]]], y0: -0.4, y1: 1.5, lm: 'a' };
  const hedge = [block(0, 2.5), block(2.5, 5.05)], further = block(4, 6), higher = block(1, 2, 2.2);
  assert.deepEqual(ownBlocks([...hedge, further, higher], [wall]), [further, higher], 'what reaches further or higher stays');
  assert.deepEqual(ownBlocks(hedge, []), hedge);
});

test('every second outline is a block like the others', () => {
  const rings = [...village.prisms, ...surroundings.prisms].filter((p) => p.solid).flatMap((p) => p.solid.p).concat(village.walls.flatMap((p) => p.p));
  assert.ok(rings.length > 200, `${rings.length} rings`);
  for (const ring of rings) {
    assert.ok(ring.length >= 3 && ring.every((q) => q.length === 2 && q.every(Number.isFinite)), JSON.stringify(ring).slice(0, 80));
  }
  // The page loads a wall with the model that draws it (main.ts), the server has them all: every one is of a model that
  // stands in the village.
  const page = ['main.ts', 'world/villageHouses.ts', 'world/townCentre.ts'].map((file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')).join();
  // The others are the bus shelters', five blocks each: roads.json has where they stand.
  const shelters = read('../src/data/roads.json').stops.map((s) => s[5]).filter(Boolean);
  const loose = village.walls.filter((p) => !p.lm);
  assert.equal(loose.length, 5 * shelters.length);
  for (const p of loose) assert.ok(shelters.some(([x, z]) => p.p[0].every((q) => Math.hypot(q[0] - x, q[1] - z) < 2)), JSON.stringify(p));
  for (const p of village.walls.filter((q) => q.lm)) {
    assert.ok(page.includes(`'${p.lm}'`) || page.includes(`loadModel('/models/${p.lm}.glb')`), `${p.lm} is no model of the village`);
    assert.ok(p.y1 > p.y0 && p.d === undefined && p.n === undefined, JSON.stringify(p).slice(0, 80));
  }
});
