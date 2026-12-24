import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FULL, divide, holds, seenFirst, wedgeOf, widen, within } from './treeReach.ts';

// 400 copies on a 10 m grid, each matrix naming its number.
const n = 400;
const source = new Float32Array(n * 16);
for (let k = 0; k < n; k++) {
  source[k * 16] = k;
  source[k * 16 + 12] = (k % 20) * 10;
  source[k * 16 + 14] = Math.floor(k / 20) * 10;
}
const names = (out, count) => Array.from({ length: count }, (_, i) => out[i * 16]);

test('every copy is drawn once: in full or as its lighter version, never both, never neither', () => {
  for (const [x, z] of [[0, 0], [95, 95], [190, 40], [-300, 0]]) {
    const near = new Float32Array(n * 16);
    const far = new Float32Array(n * 16);
    const a = divide(source, 0, n, x, z, FULL, false, near, 0);
    const b = divide(source, 0, n, x, z, FULL, true, far, 0);
    assert.equal(a + b, n);
    assert.equal(new Set([...names(near, a), ...names(far, b)]).size, n);
    for (const k of names(near, a)) assert.ok(Math.hypot(source[k * 16 + 12] - x, source[k * 16 + 14] - z) < FULL);
  }
});

test('they go after what is there already, whole', () => {
  const out = new Float32Array(n * 16);
  const a = divide(source, 0, 20, 0, 0, 25, false, out, 0);
  assert.deepEqual(names(out, a), [0, 1, 2]);
  const b = divide(source, 20, 40, 0, 0, 25, false, out, a);
  assert.deepEqual(names(out, b), [0, 1, 2, 20, 21, 22]);
  assert.deepEqual(Array.from(out.subarray(3 * 16, 4 * 16)), Array.from(source.subarray(20 * 16, 21 * 16)));
});

test('nothing is sent again until one of them comes or goes', () => {
  const at = (x, z) => within(source, 0, n, x, z, FULL);
  assert.equal(at(95, 95), at(95.05, 95));
  assert.notEqual(at(95, 95), at(115, 95));
  assert.equal(at(-300, 0), at(-320, 0));
});

test('nothing that can be in the picture is left out, whichever way you look, turn or walk within the wedge', () => {
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const camera = new THREE.PerspectiveCamera(60, 1.9, 0.05, 900);
  const frustum = new THREE.Frustum();
  let left = 0;
  let all = 0;
  for (let round = 0; round < 60; round++) {
    camera.position.set(r() * 200, 1.7, r() * 200);
    camera.rotation.set((r() - 0.5) * 2.4, r() * 6.283, 0, 'YXZ');
    camera.updateMatrixWorld();
    const had = widen(wedgeOf(camera.matrixWorld.elements, camera.projectionMatrix.elements));
    const at = source.slice();
    const count = seenFirst(at, n, had);
    assert.equal(new Set(names(at, n)).size, n); // only their order changed
    const kept = new Set(names(at, count));
    for (let step = 0; step < 6; step++) {
      camera.position.x += (r() - 0.5) * 2;
      camera.position.z += (r() - 0.5) * 2;
      camera.rotation.y += (r() - 0.5) * 0.2;
      camera.updateMatrixWorld();
      if (!holds(had, wedgeOf(camera.matrixWorld.elements, camera.projectionMatrix.elements))) break;
      frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (let k = 0; k < n; k++) {
        const y = r() * 20;
        const ball = new THREE.Sphere(new THREE.Vector3(source[k * 16 + 12] + (r() - 0.5) * 12, y, source[k * 16 + 14] + (r() - 0.5) * 12), 8);
        if (frustum.intersectsSphere(ball)) assert.ok(kept.has(k), `round ${round}, copy ${k}`);
      }
    }
    all += n;
    left += n - count;
  }
  assert.ok(left / all > 0.25, `left out ${((100 * left) / all).toFixed(0)}%`);
});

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
  assert.equal(seenFirst(source.slice(), n, widen(look(-1.4))), n);
});
