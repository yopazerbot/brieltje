import * as THREE from 'three';
import type { SpiritModel } from './spiritModel';

/** Paint on the Brook Spirit (paintball): where a shot meets its bark. What the paint looks like: world/spiritSkin.ts. */

/** The far model's triangles by the bone their first corner hangs on most, worked out once (for the paint that hits it). */
const byBone = new WeakMap<THREE.BufferGeometry, number[][]>();
function trianglesOf(g: THREE.BufferGeometry): number[][] {
  let got = byBone.get(g);
  if (got) return got;
  byBone.set(g, (got = []));
  const index = g.getIndex()!;
  const on = g.getAttribute('skinIndex');
  const weight = g.getAttribute('skinWeight');
  for (let i = 0; i < index.count; i += 3) {
    const v = index.getX(i);
    (got[weight.getX(v) >= 0.5 ? on.getX(v) : on.getY(v)] ??= []).push(i);
  }
  return got;
}

/**
 * Where a ray first meets the body as it stands: the spot on the body as modelled (m), or null. `ray`: in the body's own
 * space; `at`, `turn` and `there`: its bones now. `body`: the far model, which lies within a few centimetres of the others.
 */
export function meetBody(model: Pick<SpiritModel, 'box' | 'bones'>, body: THREE.BufferGeometry[], ray: THREE.Ray, at: THREE.Vector3[], turn: THREE.Quaternion[], there: number[]): THREE.Vector3 | null {
  const out = model.box.clone().invert();
  const q = new THREE.Quaternion();
  const local = new THREE.Ray();
  const start = new THREE.Vector3();
  const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  let best: THREE.Vector3 | null = null;
  let near = Infinity;
  for (const g of body) {
    const index = g.getIndex()!;
    const pos = g.getAttribute('position');
    trianglesOf(g).forEach((triangles, bone) => {
      if (!there[bone]) return;
      q.copy(turn[bone]).invert();
      start.copy(ray.origin).sub(at[bone]).applyQuaternion(q).add(model.bones[bone].at);
      local.origin.copy(start);
      local.direction.copy(ray.direction).applyQuaternion(q);
      local.applyMatrix4(out);
      for (const i of triangles) {
        a.fromBufferAttribute(pos, index.getX(i));
        b.fromBufferAttribute(pos, index.getX(i + 1));
        c.fromBufferAttribute(pos, index.getX(i + 2));
        if (!local.intersectTriangle(a, b, c, true, p)) continue;
        const d = p.applyMatrix4(model.box).distanceTo(start);
        if (d < near) [near, best] = [d, p.clone()];
      }
    });
  }
  return best;
}
