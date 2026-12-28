// node --test src/world/torch.test.mjs (in web/): where the torch on your gun starts. (28 Dec 2026: filmed from behind in a drop it
// started at the camera and burnt a bright disc into your own pack. The drop itself is in skydive.test.mjs, on the real figure.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Torch } from './torch.ts';

const eyes = () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(3, 1.65, -2);
  camera.rotation.y = 0.7;
  camera.updateMatrixWorld();
  return camera;
};
/** The light after a second of dark: how far ahead of the eyes it starts, and how far it is beside that line. */
function lit(camera, held, clear) {
  const torch = new Torch(new THREE.Scene(), held && (() => held), clear), ahead = camera.getWorldDirection(new THREE.Vector3());
  for (let i = 0; i < 60; i++) torch.update(camera, 1, 1 / 60);
  const from = torch.light.position.clone().sub(camera.position), on = from.dot(ahead);
  const way = torch.light.target.position.clone().sub(torch.light.position).normalize();
  assert.ok(way.dot(ahead) > 0.9999, 'it shines where you look');
  return { on, aside: from.addScaledVector(ahead, -on).length() };
}
const muzzle = (camera, right, up, ahead) => new THREE.Vector3(right, up, -ahead).applyMatrix4(camera.matrixWorld);

test('through your own eyes it starts by your gun, as ever', () => {
  const { on, aside } = lit(eyes());
  assert.ok(Math.abs(on - 0.25) < 0.01 && Math.abs(aside - 0.12) < 0.01, `${on} ahead, ${aside} aside`);
});

test('filmed from behind it starts at your figure\'s gun, and never nearer than past its hands', () => {
  const camera = eyes();
  assert.ok(Math.abs(lit(camera, muzzle(camera, 0.15, -0.2, 0.9)).on - 0.9) < 1e-6);
  for (const lowered of [0.4, 0.1, -0.3]) {
    const { on, aside } = lit(camera, muzzle(camera, 0.3, -0.6, lowered)); // the gun down, or swung back in a sprint
    assert.ok(on >= 0.6 - 1e-6 && aside < 0.7, `the gun ${lowered} m ahead: the light ${on.toFixed(2)}`);
  }
});

test('with a wall right before you it stays on your side of it', () => {
  const camera = eyes(), wall = (a, b) => (assert.ok(a.distanceTo(camera.position) < 1e-9), 0.5 / a.distanceTo(b));
  assert.ok(lit(camera, muzzle(camera, 0, -0.1, 0.9), wall).on < 0.5);
});

test('filmed from far behind (a drop, a horse) nothing is looked up on the way from the camera', () => {
  const camera = eyes(), you = muzzle(camera, 0, -0.4, 4.2);
  assert.ok(Math.abs(lit(camera, you, () => assert.fail('a wall between the camera and you is no business of the torch')).on - 4.2) < 1e-6);
});
