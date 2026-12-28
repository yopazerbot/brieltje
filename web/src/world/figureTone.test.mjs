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

test('outdoors by night dark clothes catch more of the light from all round; not in a room, not by day', () => {
  const fill = () => figureTone.figFill.value.toArray();
  toneIndoors(0, new THREE.Color('#f3d9b0'));
  toneAtNight(1);
  assert.ok(fill().every((n) => n > 1), String(fill()));
  toneIndoors(1, new THREE.Color('#f3d9b0'));
  assert.ok(fill().every((n) => Math.abs(n) < 1e-9), String(fill()));
  toneIndoors(0, new THREE.Color('#f3d9b0'));
  toneAtNight(0);
  assert.ok(fill().every((n) => n === 0), String(fill()));
});

test('a dark room gives no endless numbers', () => {
  toneIndoors(1, new THREE.Color(0, 0, 0));
  for (const n of figureTone.figRoom.value.toArray()) assert.ok(Number.isFinite(n));
  toneIndoors(0, new THREE.Color('#ffffff'));
});
