import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPARE, WALK, holds, wedgeOf, widen } from './treeReach.ts';

// Which trees are taken by a wedge: copySquares.test.mjs.

test('a mirror in the ground under the eye sees the same wedge; straight down is all round', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.9, 0.05, 900);
  const look = (pitch) => {
    camera.rotation.set(pitch, 0.7, 0, 'YXZ');
    camera.updateMatrixWorld();
    return wedgeOf(camera.matrixWorld.elements, camera.projectionMatrix.elements);
  };
  assert.ok(Math.abs(look(-0.4).half - look(0.4).half) < 1e-9);
  assert.ok(look(-0.4).half > look(0).half);
  assert.equal(look(-1.4).half, Math.PI);
});

test('what was picked holds for a small turn and a few steps, not for more', () => {
  const was = { x: 10, z: -20, dx: 0, dz: -1, half: 0.8 };
  const had = widen(was);
  const turned = (a) => ({ ...was, dx: Math.sin(a), dz: -Math.cos(a) });
  assert.ok(holds(had, was));
  assert.ok(holds(had, turned(SPARE * 0.95)) && holds(had, turned(-SPARE * 0.95)));
  assert.ok(!holds(had, turned(SPARE * 1.05)));
  assert.ok(holds(had, { ...was, x: was.x + WALK * 0.95 }));
  assert.ok(!holds(had, { ...was, x: was.x + WALK * 1.05 }));
  // Looking further down is wider: up to all round, and back to a wedge once there is something to leave out again.
  assert.ok(!holds(had, { ...was, half: 1.2 }));
  const round = widen({ ...was, half: 1.4 });
  assert.equal(round.half, Math.PI);
  assert.ok(holds(round, { ...was, half: 1.4 }) && !holds(round, was));
});

test('looking down at the map from a drop, on a phone held sideways, what lies behind you is still left out', () => {
  const camera = new THREE.PerspectiveCamera(72, 844 / 390, 0.05, 900);
  camera.rotation.set(-0.6, 0.7, 0, 'YXZ'); // in the free fall (world/dropView.ts)
  camera.updateMatrixWorld();
  const now = wedgeOf(camera.matrixWorld.elements, camera.projectionMatrix.elements), had = widen(now);
  assert.ok(had.half < Math.PI / 2 && had.half > now.half + 0.1, `${now.half} picked by ${had.half}`);
  assert.ok(!holds({ ...now, half: Math.PI }, now), 'after a moment of all round it goes back to a wedge');
});
