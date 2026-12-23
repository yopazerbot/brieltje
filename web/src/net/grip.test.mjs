// How a figure holds a long gun (src/net/grip.ts): the left hand comes to where its arm reaches, the gun stays put.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { gripPose, newBar, slideBack } from './grip.ts';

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

/** A model of two hands, their fingers straight: the left's thumb side to its right, the right's to its left, palms down. */
function hands(size) {
  const model = new THREE.Group();
  for (const [s, side] of [['L', -1], ['R', 1]]) {
    const wrist = new THREE.Object3D();
    wrist.name = `Wrist${s}`;
    wrist.position.set(side * 0.3, 1, 0);
    model.add(wrist);
    ['Index', 'Middle', 'Ring', 'Pinky'].forEach((f, i) => {
      const b = new THREE.Object3D();
      b.name = `${f}1${s}`;
      b.position.set(side * (i - 1) * 0.02, 0, -size);
      wrist.add(b);
    });
  }
  return model;
}

test('a hand on a bar: the knuckles point its way, the palm lies on it, and a smaller hand holds nearer its wrist', () => {
  const none = new THREE.AnimationClip('Grip', 1, []);
  const away = [0.11, 0.08].map((size) => {
    const grip = gripPose(hands(size), none, none);
    let gap = 0;
    for (const side of ['left', 'right']) {
      const bar = newBar();
      bar.at.set(0.4, 1, -2);
      bar.along.set(0, 0, -1);
      bar.palm.set(side === 'left' ? 1 : -1, 0, 0); // a wheel's rim at nine or three o'clock
      const at = new THREE.Vector3();
      const turn = new THREE.Quaternion();
      grip.onBar(side, bar, at, turn);
      const knuckles = new THREE.Vector3(0, 0, -1).applyQuaternion(turn);
      const palm = new THREE.Vector3(0, -1, 0).applyQuaternion(turn);
      const pinky = new THREE.Vector3(side === 'left' ? -1 : 1, 0, 0).applyQuaternion(turn);
      assert.ok(knuckles.distanceTo(bar.along) < 1e-6, `${side}: ${knuckles.toArray()}`);
      assert.ok(palm.distanceTo(bar.palm) < 1e-6, `${side}: ${palm.toArray()}`);
      assert.ok(pinky.y < -0.999, `${side}: the thumb up`);
      gap = bar.at.clone().sub(at).dot(bar.along);
      assert.ok(gap > 0.05 && gap < size, `${side}: the wrist ${gap} m behind the bar`);
      assert.ok(bar.at.clone().sub(at).dot(bar.palm) > 0.02, `${side}: the bar in front of the palm`);
    }
    return gap;
  });
  assert.ok(away[0] > away[1]);
});
