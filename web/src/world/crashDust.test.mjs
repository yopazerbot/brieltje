// What a car throws up as it lands (world/crash.ts land): by the ground, the wet and the snow, and from under its own wheels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';

const code = readFileSync(new URL('./crash.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
let clock = 0; // (landings right after each other count as one)
const mood = { wet: 0, snow: 0 };
const PARTICLE = { puff: 0, glow: 1, chip: 2, wisp: 3 };
const Crash = new Function('THREE', 'mood', 'PARTICLE', 'windAt', 'sound', 'performance', 'woodLight', stripTypeScriptTypes(code, { mode: 'transform' }) + '\nreturn Crash;')(THREE, mood, PARTICLE, () => ({ x: 0, z: 0 }), { context: () => null }, { now: () => (clock += 1000) }, () => 1);

/** The puffs of one landing at 3 m/s, facing -z. */
function lands(what, sky = {}, wheels) {
  Object.assign(mood, { wet: 0, snow: 0 }, sky);
  const out = [];
  const crash = new Crash({ budget: 1, spawn: (s) => out.push({ ...s, c: s.c0.getHexString() }) });
  crash.hit({ x: 0, y: 0, z: 0, nx: 0, nz: -1, speed: 3, what, land: true, wheels });
  return out.filter((s) => s.cell === PARTICLE.puff);
}

test('a landing on gravel throws dust, on the wood\'s damp floor a thin haze, on paving nothing', () => {
  assert.ok(lands('gravel').length > 5 && lands('gravel')[0].alpha > 0.4);
  for (const mat of ['forest', 'track_damp', 'mud']) {
    const haze = lands(mat);
    assert.ok(haze.length > 5 && haze.every((s) => s.alpha <= 0.13 && s.size1 > 1.8 && s.c === '6a5642'), mat);
  }
  assert.equal(lands('asphalt').length, 0);
});

test('no dust off wet ground, powder off snow, and from under the wheels of the car it is', () => {
  for (const mat of ['gravel', 'forest', '']) assert.equal(lands(mat, { wet: 1 }).length, 0, mat);
  assert.ok(lands('track_damp', { snow: 1 }).every((s) => s.c === 'e8edf2'));
  const wide = (l) => Math.max(...l.map((s) => Math.abs(s.x)));
  assert.ok(wide(lands('gravel', {}, [0.65, 0.4])) <= 0.61 && wide(lands('gravel')) > 0.69);
});
