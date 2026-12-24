import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { figureTone, toneAtNight, toneIndoors } from './figureTone.ts';

const lum = (v) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;

test('the room changes the colour of the light from all round, never its strength', () => {
  for (const c of ['#f8efe4', '#f3d9b0', '#202040']) {
    toneIndoors(1, new THREE.Color(c));
    assert.ok(Math.abs(lum(figureTone.figRoom.value) - 1) < 1e-6, c);
  }
});

test('outdoors, and by day, nothing changes', () => {
  toneIndoors(0, new THREE.Color('#f3d9b0'));
  toneAtNight(0);
  assert.equal(figureTone.figRoom.value.w, 0);
  assert.equal(figureTone.figNight.value, 0);
});

test('a dark room gives no endless numbers', () => {
  toneIndoors(1, new THREE.Color(0, 0, 0));
  for (const n of figureTone.figRoom.value.toArray()) assert.ok(Number.isFinite(n));
  toneIndoors(0, new THREE.Color('#ffffff'));
});
