// How a figure holds a long gun (src/net/grip.ts): the left hand comes to where its arm reaches, the gun stays put.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { slideBack } from './grip.ts';

const back = new THREE.Vector3(0, 0, 1);
const shoulder = new THREE.Vector3(0, 0, 0);

test('a hand too far out slides back along the gun until the arm reaches it', () => {
  const hand = new THREE.Vector3(0.2, -0.1, -0.6);
  const s = slideBack(hand, shoulder, back, 0.5, 1);
  assert.ok(s > 0);
  assert.ok(Math.abs(hand.clone().addScaledVector(back, s).length() - 0.5) < 1e-6);
});

test('a hand in reach stays, and none slides further than it may', () => {
  assert.equal(slideBack(new THREE.Vector3(0, 0, -0.4), shoulder, back, 0.5, 0.2), 0);
  assert.equal(slideBack(new THREE.Vector3(0, 0, -2), shoulder, back, 0.5, 0.2), 0.2);
});

test('a gun out of reach altogether: the hand goes to where it is nearest', () => {
  assert.equal(slideBack(new THREE.Vector3(0.9, 0, -0.1), shoulder, back, 0.5, 0.2), 0.1);
});
