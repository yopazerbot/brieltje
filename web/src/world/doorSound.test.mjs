// What a door sounds like and when, on every door of the game's own data.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { noise, PARTS, RATE } from '../handling.ts';
import { creaks, doorFar, doorLoud, doorParts, doorWorks, kindOf } from './doorSound.ts';

const DATA = new URL('../data/', import.meta.url);
/** Every door in the data files, by its id. */
const all = new Map();
const find = (o, deep = 0) => {
  if (!o || typeof o !== 'object' || deep > 3 || (Array.isArray(o) && o.length > 60)) return;
  if (Array.isArray(o.doors) && o.doors[0]?.panels) for (const d of o.doors) all.set(d.id, d);
  for (const v of Object.values(o)) find(v, deep + 1);
};
for (const f of readdirSync(DATA)) if (/(_shell|_rooms)\.json$/.test(f)) find(JSON.parse(readFileSync(new URL(f, DATA), 'utf8')));
/** s a door takes from shut to open (world/doors.ts). */
const speed = (name) => Number(readFileSync(new URL('./doors.ts', import.meta.url), 'utf8').match(new RegExp(`const ${name} = ([\\d.]+);`))[1]);

test('every door is one of the five kinds, by how it moves', () => {
  assert.ok(all.size > 25, `${all.size} doors`);
  const by = {};
  for (const d of all.values()) (by[kindOf(d)] ??= []).push(d.name);
  assert.deepEqual(Object.keys(by).sort(), ['flap', 'front', 'inside', 'roll', 'slide']);
  assert.ok(by.roll.every((n) => /garage/.test(n)) && by.slide.every((n) => /sliding/.test(n)) && by.flap.every((n) => /gate/.test(n)), JSON.stringify(by));
  assert.ok(by.front.some((n) => /front door/.test(n)) && by.inside.some((n) => /toilet/.test(n)));
});

test('opening one is heard at once, shutting one as it falls to; nothing half way that has no latch there', () => {
  for (const kind of ['inside', 'front', 'slide', 'roll', 'flap']) for (const dry of [false, true]) {
    const first = doorWorks(kind, 'opens', dry, 0);
    assert.ok(first.length && first[0].at === 0, kind);
    assert.ok(doorWorks(kind, 'shut', dry, 0).some((w) => w.at === 0), kind);
    for (const does of ['opens', 'shuts', 'open', 'shut', 'shoved']) for (const w of doorWorks(kind, does, dry, 0)) assert.ok(PARTS[w.part], w.part);
    assert.ok(doorParts(kind, dry).length >= 2);
  }
  assert.deepEqual(doorWorks('inside', 'opens', false, 0.5), []);
  assert.deepEqual(doorWorks('front', 'opens', false, 0.5), []);
});

test('some inside doors have a dry hinge, always the same ones, and most of them not', () => {
  const ids = Array.from({ length: 300 }, (_, i) => `room-${i}`), dry = ids.filter(creaks);
  assert.ok(dry.length > 60 && dry.length < 150, `${dry.length} of 300`);
  assert.deepEqual(ids.filter(creaks), dry);
});

test('a glass door rolls and a garage door rattles for as long as it goes; one thrown open meets the wall when its leaf does', () => {
  const takes = 1 / speed('SPEED');
  for (const p of ['glide', 'sheets']) {
    const long = Math.max(...PARTS[p].made.map((m) => m.at + (m.slide ?? 0)));
    assert.ok(Math.abs(long - takes) < 0.08, `${p}: ${long.toFixed(2)} s of ${takes.toFixed(2)}`);
  }
  const wall = PARTS.shoved.made.filter((m) => m.hit === 'leaf')[1].at;
  assert.ok(Math.abs(wall - 1 / speed('SHOVED')) < 0.02, `${wall} s against ${(1 / speed('SHOVED')).toFixed(2)}`);
});

test('one thrown open by a zombie is the loudest and is heard furthest; a lever is softer than the leaf falling to', () => {
  const top = (part, loud) => {
    const d = noise(part, 0), w = Math.round(RATE * 0.02);
    let most = 0;
    for (let i = 0; i + w < d.length; i += w >> 1) most = Math.max(most, Math.sqrt(d.subarray(i, i + w).reduce((a, v) => a + v * v, 0) / w));
    return most * loud;
  };
  const shoved = top('shoved', doorLoud('shoved')), shut = top('leafShut', doorLoud('shut')), lever = top('lever', doorLoud('opens'));
  assert.ok(doorLoud('shut', true) < doorLoud('shut') && doorLoud('opens', true) < doorLoud('opens'));
  assert.ok(shoved > 1.4 * shut && shut > 1.4 * lever, `${shoved.toFixed(3)}, ${shut.toFixed(3)}, ${lever.toFixed(3)}`);
  assert.ok(doorFar('shoved') > 2 * doorFar('shut'));
});
