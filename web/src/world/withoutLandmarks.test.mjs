import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VILLAGE_HOUSES } from './villageHouses.ts';
import { withoutLandmarks } from './withoutLandmarks.ts';

// What of the village's data is still drawn where our own models stand (world/withoutLandmarks.ts), with the function the
// game calls itself: on a street made up here, and on the village as it is with every hand-made house in it.

const village = JSON.parse(fs.readFileSync(new URL('../data/village.json', import.meta.url), 'utf8'));
const square = (x, z, w = 10, d = 10) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
const block = (ring, more = {}) => ({ m: 'nb_brick', p: [ring], y0: 0, y1: 6, ...more });
const roof = (ring, more = {}) => ({ p: ring, y: 6, base: 6, ridge: 9, ...more });
/** A window at (x, z), 1 m wide, looking the way `n`. */
const window_ = (x, z, n, y = [1, 2]) => ({ a: [x, z - 0.5], b: [x, z + 0.5], n, y });
const street = (more) => ({ prisms: [], roofs: [], openings: [], trees: [], ...more });

test('nothing named: everything stays, the same things in the same order', () => {
  const kept = withoutLandmarks(village, []);
  assert.deepEqual([kept.prisms.length, kept.roofs.length, kept.openings.length], [village.prisms.length, village.roofs.length, village.openings.length]);
  assert.ok(kept.prisms.every((p, i) => p === village.prisms[i]));
});

test('a landmark by its name: its blocks, its roofs and the windows inside its outline go, the others\' stay', () => {
  const church = block(square(0, 0), { lm: 'church' }), school = block(square(40, 0), { lm: 'school' });
  const data = street({
    landmarks: [{ name: 'church', p: square(0, 0) }, { name: 'school', p: square(40, 0) }],
    prisms: [church, school],
    roofs: [roof(square(0, 0), { lm: 'church' }), roof(square(40, 0), { lm: 'school' })],
    openings: [window_(0, 5, [-1, 0]), window_(40, 5, [-1, 0])],
  });
  const kept = withoutLandmarks(data, ['church']);
  assert.deepEqual(kept.prisms, [school]);
  assert.deepEqual(kept.roofs.map((r) => r.lm), ['school']);
  assert.deepEqual(kept.openings, [data.openings[1]]);
  assert.equal(data.prisms.length, 2, 'the data itself is left as it was: what you walk into comes from it');
});

test('a house by its outline: its blocks and roof go, the street\'s surface under it and the house next to it stay', () => {
  const mine = block(square(0, 0)), chimney = block(square(4, 4, 1, 1), { y0: 6, y1: 10 }), next = block(square(10, 0)), paving = block(square(-1, -1, 12, 12), { m: 'paving', d: 0.02 });
  const data = street({ prisms: [mine, chimney, next, paving], roofs: [roof(square(0, 0)), roof(square(10, 0))] });
  const kept = withoutLandmarks(data, [], [square(0, 0)]);
  assert.deepEqual(kept.prisms, [next, paving]);
  assert.deepEqual(kept.roofs, [data.roofs[1]]);
});

test('a window just outside the outline goes with the block it was on, unless a block that is drawn stands under it', () => {
  // The data's block is 0.3 m larger than the model's outline: its window hangs half a metre outside it.
  const wide = block([[-0.3, 0], [10, 0], [10, 10], [-0.3, 10]]);
  const lost = window_(-0.5, 5, [-1, 0]);
  const alone = withoutLandmarks(street({ prisms: [wide], openings: [lost] }), [], [square(0, 0)]);
  assert.deepEqual([alone.prisms.length, alone.openings.length], [0, 0]);
  const porch = block(square(-3, 3, 2.6, 4));
  const held = withoutLandmarks(street({ prisms: [wide, porch], openings: [lost] }), [], [square(0, 0)]);
  assert.deepEqual([held.prisms, held.openings], [[porch], [lost]]);
});

test('the village with every hand-made house in it: their wall blocks are gone, and nothing far from them', () => {
  const rings = VILLAGE_HOUSES.flatMap(([name]) => {
    const buf = fs.readFileSync(new URL(`../../public/models/${name}.glb`, import.meta.url));
    const gltf = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
    return gltf.nodes.find((n) => n.extras?.landmark === name)?.extras.replaces ?? [];
  });
  assert.ok(rings.length > 20, `${rings.length} outlines`);
  const names = VILLAGE_HOUSES.map(([name]) => name);
  const kept = withoutLandmarks(village, names, rings);
  const drawn = new Set(kept.prisms);
  const same = (a, b) => a.length === b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) < 1e-3 && Math.abs(p[1] - b[i][1]) < 1e-3);
  const walls = village.prisms.filter((p) => p.d === undefined && /^nb_/.test(p.m) && rings.some((r) => same(p.p[0], r)));
  assert.ok(walls.length > 20, `${walls.length} wall blocks`);
  assert.deepEqual(walls.filter((p) => drawn.has(p)).map((p) => p.p[0][0]), [], 'a block drawn through a model');
  const gone = village.prisms.filter((p) => !drawn.has(p));
  const near = ([x, z]) => rings.some((r) => r.some((q) => Math.hypot(q[0] - x, q[1] - z) < 60));
  assert.deepEqual(gone.filter((p) => !p.lm && !near(p.p[0][0])).map((p) => p.p[0][0]), [], 'a block gone where no model stands');
  assert.ok(gone.every((p) => p.d === undefined || names.includes(p.lm)), 'no street or lawn goes');
});
