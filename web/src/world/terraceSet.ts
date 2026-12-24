import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { World } from './collision';
import type { Prism } from './houseData';

/**
 * The seats on the main house's terraces (tools/terrace_set.py): a basket seat with cushions under the covered one, an oval
 * table with chairs on the roof. Colour and the shade in their folds are painted on their points, so there is no texture;
 * everything of one material is one mesh, two in all. Not on a phone (world/homeLife.ts fetches it after the gardens' things).
 */

/** Where a thing stands: x, floor, z, turn (its front +z turned by it), and the box that blocks the way: width, depth, height. */
interface Spot { model: string; x: number; y: number; z: number; yaw: number; solid: [number, number, number] }

/** The covered terrace's floor and the roof terrace's (tools/garden.py, house_shell.json). */
const BELOW = -0.05;
const ROOF = 3.06;
const TABLE = { x: 6.85, z: -1.62 };
const chair = (dx: number, dz: number, yaw: number): Spot => ({ model: 'Chair', x: TABLE.x + dx, y: ROOF, z: TABLE.z + dz, yaw, solid: [0.5, 0.5, 0.8] });
const SPOTS: Spot[] = [
  { model: 'Lounge', x: 4.55, y: BELOW, z: -1.5, yaw: Math.PI - 0.32, solid: [1.5, 0.95, 0.5] },
  { model: 'Table', x: TABLE.x, y: ROOF, z: TABLE.z, yaw: 0.04, solid: [1.75, 0.85, 0.75] },
  // Two on either side; one pushed back and left askew, as it was got up from.
  chair(-0.44, -0.66, 0.05),
  chair(0.42, -0.64, -0.08),
  chair(0.46, 0.68, Math.PI + 0.06),
  chair(-0.62, 0.8, Math.PI - 0.5),
];

export async function terraceSet(world: World): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().loadAsync('/models/terrace.glb');
  const parts = new Map<string, THREE.BufferGeometry[]>();
  const solids: Prism[] = [];
  gltf.scene.updateMatrixWorld(true);
  for (const s of SPOTS) {
    const model = gltf.scene.getObjectByName(s.model);
    if (!model) continue;
    const m = new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.x, s.y, s.z);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const name = (o.material as THREE.Material).name;
      const list = parts.get(name) ?? [];
      list.push(o.geometry.clone().applyMatrix4(m));
      parts.set(name, list);
    });
    const [w, d, h] = s.solid;
    const [c, n] = [Math.cos(s.yaw), Math.sin(s.yaw)];
    const ring = ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as const).map(([a, b]) => [s.x + a * c + b * n, s.z - a * n + b * c] as [number, number]);
    solids.push({ m: 'yard', y0: s.y - 0.02, y1: s.y + h, p: [ring] });
  }
  const group = new THREE.Group();
  group.name = 'terrace set';
  for (const [name, list] of parts) {
    const steel = name === 'steel';
    const mesh = new THREE.Mesh(mergeGeometries(list), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: steel ? 0.42 : 0.88, metalness: steel ? 0.55 : 0 }));
    list.forEach((g) => g.dispose());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.material = steel ? 'steel' : 'oak'; // what a bullet hit looks and sounds like
    group.add(mesh);
  }
  world.addPrisms(solids);
  return group;
}
