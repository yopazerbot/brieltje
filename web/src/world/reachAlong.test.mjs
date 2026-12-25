// The stall's lamp is fitted to its canvas by reachAlong: the same answer as a ray a point.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { reachAlong } from './reachAlong.ts';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** Triangles anywhere in a cube of 3 m, indexed or not. */
function heap(n, indexed) {
  const p = new Float32Array(n * 9).map(() => rnd() * 3 - 1.5);
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3));
  if (indexed) g.setIndex(Array.from({ length: n * 3 }, () => Math.floor(rnd() * n * 3)));
  return g;
}
const AXES = ['x', 'y', 'z'];

for (const indexed of [false, true]) {
  for (const w of [0, 1, 2]) {
    for (const [from, to] of [[-0.6, 0.6], [0.5, -0.7]]) {
      test(`reachAlong: as a ray along ${AXES[w]} from ${from} to ${to}${indexed ? ', indexed' : ''}`, () => {
        const g = heap(400, indexed);
        const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
        const [u, v] = [0, 1, 2].filter((a) => a !== w);
        const points = Array.from({ length: 60 }, () => [rnd() * 3 - 1.5, rnd() * 3 - 1.5]);
        const got = reachAlong(g, points, w, from, to);
        let met = 0;
        points.forEach(([a, b], i) => {
          const o = new THREE.Vector3().setComponent(u, a).setComponent(v, b).setComponent(w, from);
          const ray = new THREE.Raycaster(o, new THREE.Vector3().setComponent(w, Math.sign(to - from)), 0, Math.abs(to - from));
          const hits = ray.intersectObject(mesh, false);
          const want = hits.length ? hits[hits.length - 1].point.getComponent(w) : null;
          if (want === null) return assert.equal(got[i], null, `point ${i}`);
          met++;
          assert.ok(got[i] !== null && Math.abs(got[i] - want) < 1e-5, `point ${i}: ${got[i]} for ${want}`);
        });
        assert.ok(met > 20 && met < 60, `${met} of 60 met something`);
      });
    }
  }
}

test('reachAlong: nothing there, nothing met', () => {
  assert.deepEqual(reachAlong(heap(50, false), [[9, 9], [-9, 0]], 1, 0, 1), [null, null]);
});
