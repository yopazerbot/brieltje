// The spray behind the wheels (world/tyreSpray.ts): on a wet road, thinner and wider on earth, none in snow there, none when dry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';

const code = readFileSync(new URL('./tyreSpray.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const mood = { wet: 0, snow: 0 };
const PARTICLE = { puff: 0, glow: 1 };
const TyreSpray = new Function('THREE', 'mood', 'PARTICLE', 'waterLevel', stripTypeScriptTypes(code, { mode: 'transform' }) + '\nreturn TyreSpray;')(THREE, mood, PARTICLE, () => null);

/** The mist of two seconds at 12 m/s on `mat`. */
function mist(mat, sky, budget = 1) {
  Object.assign(mood, { wet: 0, snow: 0 }, sky);
  const out = [];
  const spray = new TyreSpray({ budget, spawn: (s) => out.push({ ...s, c: s.c0.getHexString() }) }, { groundAt: () => ({ y: 0, mat }) });
  for (let i = 0; i < 120; i++) spray.wheels('car', 0, -0.2 * i, 0, 0, 1, 0.6, 1 / 60);
  return out.filter((s) => s.cell === PARTICLE.puff);
}
const mean = (l, k) => l.reduce((a, s) => a + s[k], 0) / l.length;

test('the track in the woods is earth: a quarter of a road\'s mist, wider, thinner and with its colour; on Low no wider', () => {
  const road = mist('asphalt', { wet: 1 }), track = mist('track_damp', { wet: 1 }), low = mist('track_damp', { wet: 1 }, 0.5);
  assert.ok(road.length > 50 && track.length > 5 && track.length < road.length * 0.4, `${track.length} against ${road.length}`);
  assert.ok(mean(track, 'size1') > mean(road, 'size1') * 2 && mean(track, 'alpha') < mean(road, 'alpha') / 2 && track[0].c !== road[0].c);
  assert.ok(low.length < track.length && Math.abs(mean(low, 'size1') - mean(road, 'size1')) < 0.01);
});

test('none when dry, none in the snow on earth', () => {
  assert.equal(mist('asphalt', {}).length + mist('track_damp', {}).length, 0);
  assert.equal(mist('track_damp', { wet: 1, snow: 1 }).length, 0);
});
