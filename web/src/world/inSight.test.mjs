import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (spec, ctx, next) => next(spec.startsWith('./') && !/\.\w+$/.test(spec) ? `${spec}.ts` : spec, ctx) });
const { InSight, viewOf } = await import('./inSight.ts');
const { Horizon } = await import('./behindWalls.ts');

const camera = (yaw, pitch = 0, at = [0, 1.7, 0]) => {
  const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 2000);
  cam.position.set(...at);
  cam.rotation.set(pitch, yaw, 0, 'YXZ');
  cam.updateMatrixWorld(true);
  return cam;
};
const mesh = (n, geometry) => {
  const m = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), n);
  m.setColorAt(0, new THREE.Color());
  m.count = 0;
  return m;
};
/** `n` plants round the origin, each its own size, turn and colour; the two parts of a plant. */
function garden(n) {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const parts = [mesh(n + 5, new THREE.SphereGeometry(0.5, 8, 6).translate(0, 0.5, 0)), mesh(n + 5, new THREE.BoxGeometry(0.1, 0.8, 0.1).translate(0, 0.4, 0))];
  const all = [], bed = new InSight(parts);
  for (let i = 0; i < n; i++) {
    const [a, d] = [rnd() * 7, 2 + rnd() * 90];
    const m = new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * d, rnd() - 0.5, Math.sin(a) * d), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6), new THREE.Vector3(1, 1, 1).multiplyScalar(0.4 + rnd()));
    all.push({ m, leaf: new THREE.Color(rnd(), rnd(), rnd()), wood: new THREE.Color(rnd(), rnd(), rnd()) });
    bed.add(m, all[i].leaf, all[i].wood);
  }
  bed.done();
  return { parts, all, bed };
}
const key = (m, o = 0) => Array.from(m.slice(o, o + 16), (v) => Math.fround(v).toFixed(4)).join();

test('all that shows is drawn, whichever way one looks, and little more; each with its own place and colours', () => {
  const { parts, all, bed } = garden(600);
  const [frustum, clip, ball] = [new THREE.Frustum(), new THREE.Matrix4(), new THREE.Sphere()];
  let [shown, sent] = [0, 0];
  for (let k = 0; k < 40; k++) {
    const cam = camera(k * 0.9, -0.5 + (k % 7) * 0.15);
    bed.look(viewOf(cam), null);
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    assert.equal(parts[0].count, bed.shown);
    assert.equal(parts[1].count, bed.shown);
    const at = new Map(Array.from({ length: bed.shown }, (_, i) => [key(parts[0].instanceMatrix.array, i * 16), i]));
    assert.equal(at.size, bed.shown, 'none twice');
    sent += bed.shown;
    for (const { m, leaf, wood } of all) {
      if (!frustum.intersectsSphere(ball.set(new THREE.Vector3(0, 0.5, 0), 0.5).applyMatrix4(m))) continue;
      shown++;
      const i = at.get(key(m.elements));
      assert.notEqual(i, undefined, 'one in view is missing');
      assert.equal(key(parts[1].instanceMatrix.array, i * 16), key(m.elements));
      const c = new THREE.Color();
      parts[0].getColorAt(i, c);
      assert.ok(Math.abs(c.r - leaf.r) < 1e-6 && Math.abs(c.g - leaf.g) < 1e-6);
      parts[1].getColorAt(i, c);
      assert.ok(Math.abs(c.b - wood.b) < 1e-6);
    }
  }
  assert.ok(shown > 3000 && sent < shown * 1.15, `${sent} sent for ${shown}`);
});

test('what stands behind walls is left out, and is back when they open, the eye standing still', () => {
  const { bed } = garden(600);
  const cam = camera(0);
  bed.look(viewOf(cam), null);
  const open = bed.shown;
  const walls = new Horizon();
  walls.begin(0, 1.7, 0);
  walls.wall(-40, -20, 40, -20, 9);
  bed.look(viewOf(cam), walls);
  assert.ok(bed.shown < open * 0.4, `${bed.shown} of ${open}`);
  walls.begin(0, 1.7, 0);
  bed.look(viewOf(cam), walls);
  assert.equal(bed.shown, open);
});

test('nothing goes to the chip while the same ones show; filled anew they do, and with none in sight the mesh stays', () => {
  const { parts, bed } = garden(80);
  const cam = camera(0.3);
  bed.look(viewOf(cam), null);
  const sent = parts[0].instanceMatrix.version;
  bed.look(viewOf(camera(0.3001)), null);
  assert.equal(parts[0].instanceMatrix.version, sent);
  bed.done();
  bed.look(viewOf(cam), null);
  assert.equal(parts[0].instanceMatrix.version, sent + 1);
  assert.deepEqual(parts[0].instanceMatrix.updateRanges, [{ start: 0, count: bed.shown * 16 }]);
  const walls = new Horizon();
  walls.begin(0, 1.7, 0);
  for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) walls.wall(...a, ...b, 50);
  bed.look(viewOf(cam), walls);
  assert.equal(parts[0].count, 0);
  assert.equal(parts[0].visible, true, 'its shader is made all the same');
  bed.clear();
  bed.done();
  assert.equal(parts[0].visible, false);
});
