/**
 * The clothes on a figure that moves: what is worn under a jumper stays under it. (29 Dec 2026: people bend deep as they turn
 * round at a run, and the seat of the jeans came out through the jumper's back; tools/crowd.py `goes_along`.)
 * `SAY=1` tells how much comes through.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { THREE, you } from '../../../tools/dev/figure_lab.mjs';

const { shapeOf } = await import('./everyday.ts');
const TOP = 2, BOTTOM = 3; // tools/crowd_layout.py

test('bent deep and crouched, the jeans stay under the jumper', async () => {
  const poses = [];
  let skeleton;
  const at = (name, ...times) => (t, body) => {
    if (!times.length || t < times[0] - 1e-6) return;
    times.shift();
    body.root.traverse((o) => void (o.isSkinnedMesh && (skeleton = o.skeleton)));
    poses.push([name, skeleton.bones.map((b) => b.matrixWorld.clone())]);
  };
  you({ kind: 1, secs: 1, keys: () => ({}), sees: at('standing', 0.5) });
  you({ kind: 1, secs: 2, keys: (t) => ({ moveY: t > 1.5 ? -1 : 1, sprint: true }), sees: at('turning round', 1.66, 1.75) });
  you({ kind: 1, secs: 2, keys: (t) => ({ downHeld: true, moveY: t > 1.4 ? 1 : 0 }), sees: at('crouched', 1.3, 1.6) });

  const { near, inverses } = await shapeOf(1, skeleton);
  const { position, cWhat, skinIndex, skinWeight } = near.attributes, count = position.count;
  const faces = (slot) => {
    const out = [];
    for (let i = 0; i < near.index.count; i += 3) if (Math.round(cWhat.getX(near.index.getX(i))) % 16 === slot) out.push([0, 1, 2].map((k) => near.index.getX(i + k)));
    return out;
  };
  const jumper = faces(TOP), jeans = faces(BOTTOM);
  assert.ok(jumper.length > 1000 && jeans.length > 1000);
  /** Every point as the bones have it (none: as it was made). */
  const drawn = (bones) => {
    const by = bones?.map((b, k) => new THREE.Matrix4().multiplyMatrices(b, inverses[k])), v = new THREE.Vector3(), w = new THREE.Vector3();
    return Array.from({ length: count }, (_, i) => {
      v.fromBufferAttribute(position, i);
      if (!by) return v.clone();
      const out = new THREE.Vector3();
      for (let c = 0; c < 4; c++) out.addScaledVector(w.copy(v).applyMatrix4(by[skinIndex.getComponent(i, c)]), skinWeight.getComponent(i, c));
      return out;
    });
  };
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), edge = new THREE.Vector3();
  const look = (points, f) => {
    const [a, b, c] = f.map((i) => points[i]), n = new THREE.Vector3().subVectors(b, a).cross(edge.subVectors(c, a));
    return { at: new THREE.Vector3().add(a).add(b).add(c).divideScalar(3), area: n.length() / 2, out: n.normalize() };
  };
  const meets = (points, near, from, way, far) => {
    ray.set(from, way);
    return near.some((f) => ray.intersectTriangle(points[f[0]], points[f[1]], points[f[2]], false, hit) && hit.distanceTo(from) < far);
  };
  const close = (points, from) => jumper.filter((f) => points[f[0]].distanceToSquared(from) < 0.12 ** 2);
  const rest = drawn(null);
  const under = jeans.filter((f) => {
    const { at: p, out } = look(rest, f);
    return p.y > 0.6 && meets(rest, close(rest, p), p, out, 0.06);
  });
  assert.ok(under.length > 100, `${under.length} faces of the jeans lie under the jumper`);
  for (const [name, bones] of poses) {
    const points = drawn(bones);
    let through = 0;
    for (const f of under) {
      const { at: p, area, out } = look(points, f), round = close(points, p);
      if (!meets(points, round, p, out, 0.08) && meets(points, round, p, out.negate(), 0.05)) through += area * 1e4;
    }
    if (process.env.SAY) console.log(`${name}: ${through.toFixed(1)} cm2 through it`);
    assert.ok(through < 6, `${name}: ${through.toFixed(1)} cm2 of the jeans came through the jumper`); // (it was 46 turning round and 18 crouched)
  }
});
