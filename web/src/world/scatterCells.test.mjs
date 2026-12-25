import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (spec, ctx, next) => next(spec.startsWith('./') && !/\.\w+$/.test(spec) ? `${spec}.ts` : spec, ctx) });
const { ScatterCells } = await import('./scatterCells.ts');
const { planesOf } = await import('./viewCells.ts');

const AHEAD = 0.45;
/** A view as world/grassTufts.ts makes it for the shader. */
function view(eye, yaw, pitch, more = {}) {
  const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 2000);
  cam.position.copy(eye);
  cam.rotation.set(pitch, yaw, 0, 'YXZ');
  cam.updateMatrixWorld(true);
  const reach = more.reach ?? 20;
  const e = cam.matrixWorldInverse.elements;
  const clip = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  return { clip, x: eye.x, y: eye.y, z: eye.z, midX: eye.x - e[2] * reach * AHEAD, midZ: eye.z - e[10] * reach * AHEAD, tile: 1.76 * reach, reach, inner: 0, room: 0.5, up: 0, planes: planesOf(clip.elements, new Float64Array(24)), height: () => 0, stands: () => true, ...more };
}
/** Where the shader puts a thing whose place in the square is (px, pz). */
const foot = (v, px, pz) => [px * v.tile, pz * v.tile].map((s, k) => s + v.tile * Math.floor(((k ? v.midZ : v.midX) - s) / v.tile + 0.5));
const placesOf = (cells, n = cells.count) => Array.from({ length: n }, (_, i) => [cells.place[i * 4] / 65535, cells.place[i * 4 + 1] / 65535, cells.place[i * 4 + 3]]);
const key = ([a, b, c]) => `${a.toFixed(6)} ${b.toFixed(6)} ${c}`;

test('what the shader shows in view is picked, whichever way you look, and not much else', () => {
  const cells = new ScatterCells(5000, 99);
  const all = placesOf(cells, 0);
  assert.equal(all.length, 0);
  // All of them once: a view that takes in everything.
  cells.pick({ ...view(new THREE.Vector3(3, 1.6, 7), 0, 0), reach: 1e6, planes: new Float64Array(24) });
  const every = placesOf(cells);
  assert.equal(every.length, 5000);
  let [shown, sent] = [0, 0];
  for (let k = 0; k < 40; k++) {
    const v = view(new THREE.Vector3(500 + k * 37.3, 1.6, -700 + k * 13.1), k * 0.7, -0.5 + (k % 7) * 0.12);
    cells.pick(v);
    const picked = new Set(placesOf(cells).map(key));
    assert.equal(picked.size, cells.count);
    const p = new THREE.Vector4();
    for (const one of every) {
      const [x, z] = foot(v, one[0], one[1]);
      if (Math.hypot(x - v.x, z - v.z) >= v.reach) continue;
      p.set(x, 0, z, 1).applyMatrix4(v.clip);
      if (p.w <= 0 || Math.abs(p.x) > p.w || Math.abs(p.y) > p.w) continue;
      shown++;
      assert.ok(picked.has(key(one)), `a thing in view is left out (${k})`);
    }
    sent += cells.count;
  }
  assert.ok(sent < shown * 1.7, `${sent} sent for ${shown} in view`);
  assert.ok(sent < 40 * 5000 * 0.45, `${sent} sent of ${40 * 5000}`);
});

test('nothing where nothing can stand, nothing from high up, and only the ring round the inner reach', () => {
  const cells = new ScatterCells(3000, 5);
  const eye = new THREE.Vector3(10, 1.6, 10);
  cells.pick(view(eye, 1, -0.2, { stands: () => false }));
  assert.equal(cells.count, 0);
  cells.pick(view(eye, 1, -0.2, { up: 25 }));
  assert.equal(cells.count, 0);
  // Grass on one side only (x under 10): nothing of the other side but the cells on the line.
  const v = view(eye, Math.PI / 2 + 1.2, -0.1, { stands: (x0) => x0 < 10 });
  cells.pick(v);
  assert.ok(cells.count > 0);
  for (const [a, b] of placesOf(cells)) assert.ok(foot(v, a, b)[0] < 10 + 2 * v.room + v.tile / 32 + 1e-6);
  const w = view(eye, 0.4, -0.1, { inner: 12 });
  cells.pick(w);
  assert.ok(placesOf(cells).every(([a, b]) => { const [x, z] = foot(w, a, b); return Math.hypot(x - w.x, z - w.z) > 12 - 2.5; }));
});

test('the same view again sends nothing, fewer things are a thinner lawn of the same ones', () => {
  const cells = new ScatterCells(4000, 17);
  const v = view(new THREE.Vector3(1, 2, 3), 0.3, -0.1);
  assert.equal(cells.pick(v), true);
  assert.equal(cells.pick(v), false);
  const many = new Set(placesOf(cells).map(key));
  cells.take(1000);
  assert.equal(cells.pick(v), true);
  const few = placesOf(cells).map(key);
  assert.ok(few.length > 0 && few.length < many.size * 0.4);
  assert.ok(few.every((k) => many.has(k)));
});
