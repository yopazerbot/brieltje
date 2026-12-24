import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { places, stretches, tidyFences } from '../../../tools/tidy_fences.mjs';

// The village's fences and hedges in the data (src/data/village.json), as tools/tidy_fences.mjs leaves them: none in a
// house, before a door or a garage door, in a parked car or down a brook, and no two side by side.
const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));

test('the village data is tidy: the tool finds nothing more to do (else run tools/tidy_fences.mjs)', () => {
  const village = read('../data/village.json');
  const people = read('../data/villagers.json');
  const blocks = village.prisms.length;
  const done = tidyFences(village, places(village), [...people.walks, ...people.bikes]);
  assert.deepEqual([done.cut, done.gone, done.twice, done.joined, done.posts], [0, 0, 0, 0, 0], JSON.stringify(done));
  assert.equal(village.prisms.length, blocks);
});

// A small village: a house 10 m wide at z 0 to 8, its garage door on the south side (z 8, facing +z).
const nothing = { models: [], at: () => null };
const fence = (x0, z0, x1, z1, m = 'fence') => ({ m, y0: -0.15, y1: 1.2, d: 8, p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]] });
const spans = (v) => v.prisms.map((p) => p.p[0].map((q) => q[0])).map((xs) => [Math.min(...xs), Math.max(...xs)].map((x) => +x.toFixed(1)));

test('a fence is cut at a way, its posts with it; a stretch too short to stand goes', () => {
  const village = { prisms: [fence(0, 0, 10, 0.03)], posts: [[1, 0.015, 1.2], [5, 0.015, 1.2], [9.5, 0.015, 1.2]] };
  const done = tidyFences(village, { models: [], at: (x) => (x > 3 && x < 9.2 ? 'way' : null) });
  assert.deepEqual(spans(village), [[0, 3]]);
  assert.deepEqual(village.posts.map((p) => p[0]), [1]);
  assert.equal(done.cut, 1);
});

test('no plot line of the data\'s across the open ground one of our own models draws', () => {
  const where = places(read('../data/village.json'));
  const cafe = where.models.find((m) => m.landmark === 'sparrenhof');
  assert.ok(cafe.clear.length > 0);
  assert.equal(where.at(649, 962.5), 'open'); // the Sparrenhof's forecourt, where a fence cut off its terrace
  const village = { prisms: [fence(0, 0, 10, 0.03)], posts: [] };
  tidyFences(village, { models: [], at: (x) => (x > 6 ? 'open' : null) });
  assert.deepEqual(spans(village), [[0, 6]]);
});

test('of two side by side the hedge stays, or the longer one; a brook crossed keeps its fence', () => {
  const village = { prisms: [fence(0, 0, 10, 0.03), fence(0, 0.1, 12, 0.7, 'nb_hedge'), fence(0, 5, 10, 5.03), fence(2, 5.5, 8, 5.53)], posts: [] };
  tidyFences(village, nothing);
  assert.deepEqual(village.prisms.map((p) => p.m), ['nb_hedge', 'fence']);
  const brook = { prisms: [fence(0, 0, 10, 0.03)], posts: [] };
  tidyFences(brook, { models: [], at: (x) => (x > 4 && x < 6 ? 'water' : null) });
  assert.deepEqual(spans(brook), [[0, 10]]);
});

test('a fence a hand short of a wall runs on to it; a gap you walk through stays', () => {
  const wallAt = (at) => ({ models: [], at: (x) => (x > at ? 'house' : null) });
  const short = { prisms: [fence(0, 0, 10, 0.03)], posts: [] };
  tidyFences(short, wallAt(10.5));
  assert.deepEqual(spans(short), [[0, 10.5]]);
  const gate = { prisms: [fence(0, 0, 10, 0.03)], posts: [] };
  tidyFences(gate, wallAt(11));
  assert.deepEqual(spans(gate), [[0, 10]]);
});

test('a line with a bend comes apart into its straight stretches', () => {
  const bend = [[0, 0], [10, 0], [10, 8], [9.97, 8], [9.97, 0.03], [0, 0.03]];
  const parts = stretches(bend);
  assert.equal(parts?.length, 2);
  assert.equal(stretches([[0, 0], [1, 0], [1, 1], [0, 1]]), null);
});
