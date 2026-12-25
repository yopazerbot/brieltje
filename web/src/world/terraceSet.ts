import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { World } from './collision';
import type { Prism } from './houseData';

/**
 * The seats on the main house's terraces (tools/terrace_set.py): a basket seat with cushions under the covered one, an oval
 * table with chairs on the roof. Colour and the shade in their folds are painted on their points, so there is no texture;
 * everything of one material on one terrace is one mesh. A terrace the players furnish themselves (world/furnishing.ts) keeps
 * only theirs. Not on a phone (world/homeLife.ts fetches it after the gardens' things).
 */

/** Where a thing stands: x, floor, z, turn (its front +z turned by it), and the box that blocks the way: width, depth, height. */
interface Spot { model: string; x: number; y: number; z: number; yaw: number; solid: [number, number, number] }

/** The covered terrace's floor and the roof terrace's (tools/garden.py, house_shell.json). */
const BELOW = -0.05;
const ROOF = 3.06;
const TABLE = { x: 6.85, z: -1.62 };
const chair = (dx: number, dz: number, yaw: number): Spot => ({ model: 'Chair', x: TABLE.x + dx, y: ROOF, z: TABLE.z + dz, yaw, solid: [0.5, 0.5, 0.8] });
const LOUNGE: Spot[] = [{ model: 'Lounge', x: 4.55, y: BELOW, z: -1.5, yaw: Math.PI - 0.32, solid: [1.5, 0.95, 0.5] }];
const DINER: Spot[] = [
  { model: 'Table', x: TABLE.x, y: ROOF, z: TABLE.z, yaw: 0.04, solid: [1.75, 0.85, 0.75] },
  // Two on either side; one pushed back and left askew, as it was got up from.
  chair(-0.44, -0.66, 0.05),
  chair(0.42, -0.64, -0.08),
  chair(0.46, 0.68, Math.PI + 0.06),
  chair(-0.62, 0.8, Math.PI - 0.5),
];

/** Whether a piece of the players' own stands within `r` metres of (x, z) on the floor at `y` */
export type Taken = (x: number, y: number, z: number, r: number) => boolean;

export class TerraceSet {
  readonly group = new THREE.Group();

  private constructor(private world: World, private sets: { group: THREE.Group; at: [number, number, number, number]; solids: number[] }[]) {
    this.group.name = 'terrace set';
    for (const s of sets) this.group.add(s.group);
  }

  static async load(world: World): Promise<TerraceSet> {
    const { scene } = await new GLTFLoader().loadAsync('/models/terrace.glb');
    scene.updateMatrixWorld(true);
    return new TerraceSet(world, [
      { ...placed(world, scene, LOUNGE), at: [4.55, 0, -1.2, 1.9] },
      { ...placed(world, scene, DINER), at: [TABLE.x, ROOF, TABLE.z, 1.8] },
    ]);
  }

  /** Now and then: a terrace with the players' own seats loses these. */
  update(taken: Taken): void {
    for (const s of this.sets) {
      const free = !taken(...s.at);
      if (free === s.group.visible) continue;
      s.group.visible = free;
      for (const i of s.solids) this.world.setSolid(i, free);
    }
  }
}

function placed(world: World, scene: THREE.Object3D, spots: Spot[]): { group: THREE.Group; solids: number[] } {
  const parts = new Map<string, THREE.BufferGeometry[]>();
  const solids: Prism[] = [];
  for (const s of spots) {
    const model = scene.getObjectByName(s.model);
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
  for (const [name, list] of parts) {
    const steel = name === 'steel';
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: steel ? 0.42 : 0.88, metalness: steel ? 0.55 : 0 });
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    if (name === 'joint') {
      // Under two millimetres wide: from a few metres they came and went along the table as dashes. So they take the wood's colour with the distance.
      const middle = new THREE.Vector3(), eye = new THREE.Vector3();
      mesh.geometry.computeBoundingBox();
      mesh.geometry.boundingBox!.getCenter(middle);
      mesh.onBeforeRender = (_r, _s, camera) => material.color.setScalar(1 + 1.2 * THREE.MathUtils.smoothstep(eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(middle), 1.3, 4));
    }
    list.forEach((g) => g.dispose());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.material = steel ? 'steel' : 'oak'; // what a bullet hit looks and sounds like
    group.add(mesh);
  }
  const first = world.addPrisms(solids);
  return { group, solids: solids.map((_, i) => first + i) };
}
