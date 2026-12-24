import * as THREE from 'three';
import { leafTuft } from './hedgeCards';
import { cardsBuilt } from './leafCards';
import { scatter } from './leafScatter';

/**
 * Real leaves on the greenery that comes with the hand-made houses (tools/village_houses_*.py): their ivy, clipped
 * hedges, balls and shrubs were smooth green shapes with a picture of leaves on them, and the ivy a flat blotch on its
 * wall, while the village's own hedges have had leaves since 16 Dec 2026 (world/hedgeCards.ts). Small tufts of the same
 * sprigs, all over each shape and a little over its edge, in the shape's own colour. Medium and up, and only near by: the
 * sprigs thin out from 14 m and are gone at 65 m, where the shape behind them has their colour.
 */
const GREEN = /^vh_(hedge|ivy|shrub_small)$/;
/** m between two tufts */
const APART = 0.19;

/** Adds the leaves to a loaded house. Its meshes stay as they are. */
export function leafyGreens(model: THREE.Object3D): void {
  if (!cardsBuilt()) return; // a phone never shows them
  model.updateMatrixWorld(true);
  const found: THREE.Mesh[] = [];
  model.traverse((o) => { if ((o as THREE.Mesh).isMesh && GREEN.test(o.name)) found.push(o as THREE.Mesh); });
  const places: THREE.Matrix4[] = [];
  const tints: THREE.Color[] = [];
  const toModel = model.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const { geometry, material, green } = leafTuft();
  for (const mesh of found) {
    const pos = mesh.geometry.attributes.position;
    if (!mesh.geometry.index) continue;
    const at = new THREE.Matrix4().multiplyMatrices(toModel, mesh.matrixWorld);
    const xyz = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(at).toArray(xyz, i * 3);
    const spots = scatter(xyz, mesh.geometry.index.array, APART);
    const own = (mesh.material as THREE.MeshStandardMaterial).color;
    for (let i = 0; i < spots.length; i += 6) {
      const pick = Math.abs(Math.sin(spots[i] * 12.9898 + spots[i + 1] * 37.719 + spots[i + 2] * 78.233) * 43758.5453) % 1;
      z.set(spots[i + 3], spots[i + 4], spots[i + 5]);
      // Up the face; on a level top any way round.
      if (Math.abs(z.y) > 0.8) y.set(Math.cos(pick * 40), 0, Math.sin(pick * 40));
      else y.set(0, 1, 0);
      x.crossVectors(y, z).normalize();
      y.crossVectors(z, x);
      const turn = (((pick * 17.3) % 1) - 0.5) * 1.1;
      const size = 0.85 + ((pick * 7.31) % 1) * 0.4;
      const m = new THREE.Matrix4().makeBasis(x, y, z).multiply(new THREE.Matrix4().makeRotationZ(turn));
      m.scale(v.set(pick < 0.5 ? -size : size, size, size)).setPosition(spots[i], spots[i + 1], spots[i + 2]);
      places.push(m);
      tints.push(new THREE.Color(own.r / green.r, own.g / green.g, own.b / green.b).multiplyScalar(0.86 + ((pick * 29.7) % 1) * 0.3));
    }
  }
  if (!places.length) return;
  const leaves = new THREE.InstancedMesh(geometry, material, places.length);
  places.forEach((m, i) => { leaves.setMatrixAt(i, m); leaves.setColorAt(i, tints[i]); });
  leaves.name = 'vh_leaves';
  leaves.receiveShadow = true;
  leaves.userData.material = 'hedge';
  leaves.raycast = () => {}; // a shot or a step meets the shape behind them
  leaves.computeBoundingSphere();
  leaves.computeBoundingBox();
  model.add(leaves);
}
