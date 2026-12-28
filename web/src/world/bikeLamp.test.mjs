// The lamp of the bike you ride (bikeLamp.ts): on at night only, on your bike only, and its place among the cars' lights given back.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';

const lights = { night: 0, taken: 0, shown: [], reserve() { this.taken++; return 7; }, release(k) { assert.equal(k, 7); this.taken--; }, show(...a) { this.shown.push(a); } };
const src = readFileSync(new URL('./bikeLamp.ts', import.meta.url), 'utf8').replace(/^import[^;]*;\s*$/gm, '').replace(/^export (?=class)/gm, '');
const { BikeLamp } = new Function('THREE', 'carLights', `${stripTypeScriptTypes(src, { mode: 'transform' })}\nreturn { BikeLamp };`)(THREE, lights);

const bike = { matrix: new THREE.Matrix4().makeTranslation(3, 1, 4), x: 3, y: 1, z: 4, yaw: 0, pitch: 0 };
const ride = (lamp, on, mountain = false, n = 60) => { lights.shown.length = 0; for (let i = 0; i < n; i++) lamp.update(1 / 60, on ? bike : null, mountain); };

test('by day it takes no place and lights nothing', () => {
  const lamp = new BikeLamp(() => 0);
  lights.night = 0;
  ride(lamp, true);
  assert.deepEqual([lights.taken, lights.shown.length], [0, 0]);
});

test('at night it comes on, weaker than a car, ahead of the wheel; off the bike its place is free again', () => {
  const lamp = new BikeLamp(() => 0);
  lights.night = 1;
  ride(lamp, true);
  assert.equal(lights.taken, 1);
  const [, body, , spots, head, tail] = lights.shown.at(-1);
  assert.equal(body, bike.matrix);
  assert.ok(head > 0.3 && head < 0.6 && tail < head, `${head} ${tail}`);
  assert.ok(lights.shown[0][4] < head / 2, 'it fades in');
  assert.ok(spots.nose < -0.9 && spots.over, 'on the ground as it lies, before the front wheel');
  const low = spots.head[0].y;
  ride(lamp, true, true);
  assert.ok(lights.shown.at(-1)[3].head[0].y > low, "a mountain bike's on its bars");
  ride(lamp, false);
  assert.deepEqual([lights.taken, lights.shown.length], [0, 0]);
});
