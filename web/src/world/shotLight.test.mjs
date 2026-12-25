// node --test src/world/shotLight.test.mjs (in web/): what shots do to the light round you, and the torch that is that light
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { ShotLight, TOGETHER } from './shotLight.ts';
import { Torch } from './torch.ts';

const DT = 1 / 60;
const BURNS = 0.05; // s: how long a flame lasts (weapon.ts flashTime)
const GUNS = JSON.parse(readFileSync(new URL('../../shared/weapons.json', import.meta.url)));

/** `secs` of a shot every `gap` s, as weapon.ts and main.ts drive them: how often the street lit up, and the beam's strength in each frame (null: lit by a flame). */
function fire(gap, secs, night) {
  const shots = new ShotLight(), torch = new Torch(new THREE.Scene()), camera = new THREE.PerspectiveCamera(), muzzle = new THREE.Vector3(0, 0, -1);
  for (let i = 0; i < 180; i++) torch.update(camera, night, DT); // it has long been dark
  const beam = [];
  let next = 0, left = 0, lit = 0, was = false;
  for (let f = 0; f < secs / DT; f++) {
    if (f * DT >= next - 1e-9) {
      left = BURNS;
      shots.shot();
      next += gap;
    } else left = Math.max(0, left - DT);
    shots.update(DT, left / BURNS);
    torch.update(camera, night, DT, shots.flame, shots.flame > 0 ? muzzle : undefined, night, shots.warmth);
    const wide = torch.light.angle > 1 && torch.light.intensity > 0;
    if (wide && !was) lit++;
    was = wide;
    beam.push(wide ? null : torch.light.intensity);
  }
  return { lit, beam };
}

test('a shot on its own lights the street, each time', () => {
  for (const night of [0, 1]) for (const gap of [0.6, 0.85, 1.3]) assert.equal(fire(gap, 6, night).lit, Math.ceil(6 / gap - 1e-6), `${gap} s apart, night ${night}`);
});

test('of quick shots only the first does: never more than two flashes a second, however fast you shoot', () => {
  for (const night of [0, 1]) for (const gap of [0.1, 0.16, 0.25, 0.45]) assert.equal(fire(gap, 4, night).lit, 1, `${gap} s apart, night ${night}`);
  for (let gap = 0.05; gap < 1.2; gap += 0.05) assert.ok(fire(gap, 5, 1).lit <= 10, `${gap.toFixed(2)} s apart`);
});

test('the slow guns light it with every shot, the rifle and a quick pistol do not', () => {
  for (const id of ['shotgun', 'sniper', 'bazooka', 'launcher']) assert.ok(GUNS[id].delay > TOGETHER, id);
  for (const id of ['rifle', 'pistol']) assert.ok(GUNS[id].delay < TOGETHER, id);
});

test('through a burst the beam stays on, a little warmer, and no frame differs much from the one before', () => {
  const { beam } = fire(0.1, 3, 1);
  const after = beam.slice(beam.lastIndexOf(null) + 1);
  assert.ok(after.length > 170, `${after.length} frames`);
  for (let i = 1; i < after.length; i++) assert.ok(Math.abs(after[i] / after[i - 1] - 1) < 0.04, `frame ${i}`);
  assert.ok(after.at(-1) > after[0] * 1.1, 'warmer');
  assert.ok(fire(0.1, 3, 0).beam.slice(8).every((v) => v === 0), 'by day the beam is off');
});

test('the warmth goes away after the last shot, slowly', () => {
  const shots = new ShotLight();
  for (let i = 0; i < 60; i++) {
    if (i % 6 === 0) shots.shot();
    shots.update(DT, 1);
  }
  assert.ok(shots.warmth > 0.95);
  let most = 0;
  for (let i = 0; i < 120; i++) {
    const was = shots.warmth;
    shots.update(DT, 0);
    most = Math.max(most, was - shots.warmth);
  }
  assert.ok(shots.warmth < 0.01 && most < 0.13, `${shots.warmth} ${most}`);
});
