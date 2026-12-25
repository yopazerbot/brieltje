import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ARM, asTurn, fromTurn, Inertia } from './inertia.ts';

// Arms have weight (net/inertia.ts): no jump in one frame, and a steady swing left as it is.

const X = new THREE.Vector3(1, 0, 0);
/** The bone drawn at each frame, for an angle (rad) of the clips at each. */
function drawn(angle, frames, fps = 60) {
  const bone = new THREE.Object3D(), arm = new Inertia(bone), out = [];
  for (let i = 0; i < frames; i++) {
    bone.quaternion.setFromAxisAngle(X, angle(i / fps));
    arm.step(1 / fps);
    out.push(asTurn(bone.quaternion, new THREE.Vector3()).x);
  }
  return out;
}
const jerk = (v, fps = 60) => Math.max(...v.slice(2).map((x, i) => Math.abs(x - 2 * v[i + 1] + v[i]) * fps));

test('a turn there and back again is the same', () => {
  for (const v of [[0.3, -1.1, 0.4], [0, 0, 0], [2.9, 0, 0], [-0.001, 0.002, 0]].map((a) => new THREE.Vector3(...a)))
    assert.ok(asTurn(fromTurn(v, new THREE.Quaternion()), new THREE.Vector3()).distanceTo(v) < 1e-6);
});

test('a steady swing, walking to sprinting, is drawn as the clips have it', () => {
  for (const [size, rate] of [[0.4, 0.96], [0.55, 1.31], [0.6, 1.42]]) {
    const swing = (t) => size * Math.sin(2 * Math.PI * rate * t);
    drawn(swing, 180).forEach((x, i) => assert.ok(Math.abs(x - swing(i / 60)) < 1e-6, `frame ${i}`));
  }
});

test('half a radian in one frame is gone over in several, and it ends where the clips are', () => {
  // The limit is per second: at 30 frames a second half of this step is what an arm can do in one.
  for (const [fps, share] of [[30, 0.75], [60, 0.45], [144, 0.45]]) {
    const step = (t) => (t < 0.5 ? 0 : 0.5), v = drawn(step, fps * 2, fps), raw = Array.from({ length: fps * 2 }, (_, i) => step(i / fps));
    assert.ok(jerk(v, fps) < jerk(raw, fps) * share, `${fps} a second: ${jerk(v, fps).toFixed(1)} of ${jerk(raw, fps).toFixed(1)} rad/s`);
    assert.ok(Math.abs(v.at(-1) - 0.5) < 0.002);
    assert.ok(Math.max(...v) < 0.5 + 0.12 && Math.min(...v) > -0.05, 'hardly past it');
  }
});

test('anew: nothing carried over, and never something that is no number', () => {
  const bone = new THREE.Object3D(), arm = new Inertia(bone);
  arm.step(1 / 60);
  bone.quaternion.setFromAxisAngle(X, 1);
  arm.step(1 / 60);
  arm.afresh();
  for (const dt of [1 / 60, 0, 5, 1 / 60]) {
    bone.quaternion.setFromAxisAngle(X, 1);
    arm.step(dt);
    assert.ok(Math.abs(asTurn(bone.quaternion, new THREE.Vector3()).x - 1) < 1e-6);
  }
  assert.ok(ARM.most > 0);
});
