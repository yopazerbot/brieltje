import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The streets in detail (tools/road_detail.py) hide the village's own road and footpath blocks they draw over, by a key
// made from each block (world/roadDetail.ts). A key that matches no block hides nothing, and the old block shows again
// under the street: the village data was made anew (or straightened, tools/straighten_pavings.py) without running
// tools/road_detail.py after it.
const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const detail = read('../data/roadDetail.json');
const village = read('../data/village.json');
const shell = read('../data/house_shell.json');

test('every block the streets in detail hide is in the village data', () => {
  const keys = new Set([...shell.surroundings.prisms, ...village.prisms].map((p) => `${p.m}|${p.p[0][0][0]}|${p.p[0][0][1]}|${p.p[0].length}`));
  const missing = detail.hide.filter((k) => !keys.has(k));
  assert.deepEqual(missing, [], 'run tools/road_detail.py again after the village data changed');
});
