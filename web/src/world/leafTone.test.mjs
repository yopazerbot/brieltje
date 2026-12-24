import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { toneLeaf } from './leafTone.ts';

const hsl = (c) => c.getHSL({}, THREE.SRGBColorSpace);

test('a bright green comes down to about the hedges’ own strength, its hue most of the way to theirs', () => {
  const c = new THREE.Color('#4a8a3a');
  const { h, s } = hsl(c);
  const hedge = hsl(new THREE.Color('#7fa06a')).h;
  const after = hsl(toneLeaf(c.clone()));
  assert.ok(s > 0.4 && after.s < 0.29, `${after.s}`);
  assert.ok(Math.abs(after.h - hedge) < 0.35 * Math.abs(h - hedge));
});

test('the village’s hedge green, a beech’s brown and a grey stay as they are', () => {
  for (const hex of ['#7fa06a', '#8a5a34', '#777777']) {
    const c = new THREE.Color(hex);
    assert.equal(toneLeaf(c.clone()).getHexString(), c.getHexString());
  }
});
