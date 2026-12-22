// What world/villagers.ts counts on in villagers.glb (tools/villagers.py): node --test src/world/villagerClips.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const file = readFileSync(new URL('../../public/models/villagers.glb', import.meta.url));
const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
const seconds = new Map(gltf.animations.map((a) => [a.name, Math.max(...a.samplers.map((s) => gltf.accessors[s.input].max[0]))]));
const metres = new Map();
for (const n of gltf.nodes) if (n.extras?.clips) for (const [clip, d] of Object.entries(JSON.parse(n.extras.clips))) metres.set(`${n.name.slice(4, -4)}_${clip}`, d);

test('everyone on foot can walk, stand, wave and sit', () => {
  for (const kind of ['man', 'woman', 'elder', 'teen', 'child']) {
    for (const clip of ['Walk', 'Stroll', 'Idle', 'Idle2', 'Wave', 'Sit']) assert.ok(seconds.has(`${kind}_${clip}`), `${kind}_${clip}`);
  }
});

test('all talks are as long, so two friends half a loop apart take turns', () => {
  const talks = [...seconds].filter(([n]) => /_Talk\d?$/.test(n));
  assert.ok(talks.length >= 4);
  for (const [n, s] of talks) assert.ok(Math.abs(s - 24) < 0.01, `${n} ${s}`);
});

test('a walk covers ground at a walking pace, a stand none', () => {
  for (const [n, s] of seconds) {
    if (/^(dog|cyclist)_/.test(n)) continue;
    const v = metres.get(n) / s;
    if (/_Walk|_Stroll/.test(n)) assert.ok(v > 0.6 && v < 1.6, `${n} ${v.toFixed(2)} m/s`);
    else if (/_Run/.test(n)) assert.ok(v > 3 && v < 7, `${n} ${v.toFixed(2)} m/s`);
    else if (/_Jog/.test(n)) assert.ok(v > 1.5 && v < 3.2, `${n} ${v.toFixed(2)} m/s`);
    else assert.equal(metres.get(n), 0, n);
  }
});
