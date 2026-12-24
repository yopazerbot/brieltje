import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { solidBlock, solidBlocks, solidVillage } from './solidBlocks.mjs';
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

test('every second outline is a block like the others', () => {
  const rings = [...village.prisms, ...surroundings.prisms].filter((p) => p.solid).flatMap((p) => p.solid.p).concat(village.walls.flatMap((p) => p.p));
  assert.ok(rings.length > 200, `${rings.length} rings`);
  for (const ring of rings) {
    assert.ok(ring.length >= 3 && ring.every((q) => q.length === 2 && q.every(Number.isFinite)), JSON.stringify(ring).slice(0, 80));
  }
  // The page loads a wall with the model that draws it (main.ts), the server has them all: every one is of a model that
  // stands in the village.
  const page = ['main.ts', 'world/villageHouses.ts', 'world/townCentre.ts'].map((file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')).join();
  for (const p of village.walls) {
    assert.ok(page.includes(`'${p.lm}'`) || page.includes(`loadModel('/models/${p.lm}.glb')`), `${p.lm} is no model of the village`);
    assert.ok(p.y1 > p.y0 && p.d === undefined && p.n === undefined, JSON.stringify(p).slice(0, 80));
  }
});
