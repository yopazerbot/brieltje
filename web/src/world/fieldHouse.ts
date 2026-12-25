import * as THREE from 'three';
import garden from '../data/field_house.json';
import type { FrontPlant } from './frontGardens';
import { glassOnModel } from './glassLook';
import type { GroundShade } from './groundShade';
import type { GrassData, Surroundings } from './houseData';
import { leavesLeft } from './leafFall';
import { claimModelGround } from './modelGround';
import { noGlare } from './noGlare';
import { dayNow, leafYear } from './season';
import { snowOnModel, snowy } from './snowCover';
import type { Tiles } from './tiles';

/**
 * The house beside the main house on the field side (from the lane: on its left), a model of its own
 * (tools/field_house.py, web/public/models/field_house.glb): pale render under flat roofs with thin black edges, a canopy with
 * one round corner over the terrace, glass from the floor to the soffit, upright brown slats. Until 25 December 2026 it was
 * three plain boxes among the houses round home (world/homeStreet.ts), whose data keeps what one walks against.
 *
 * It is there from the first picture on, as it stands next to where most players start, and the ground round home is shaded
 * with it in place. The fine pieces for computers come near by (tools/field_house_fine.py, world/houseFine.ts).
 */

/** Its floor's outline, and its garden: the lawn in the mower's stripes, the small tree's trunk, the shrubs by the garden wall (the tree and the hedge themselves are in the model). `crown`: how many triangles the tree's leaves are. */
export const FIELD_GARDEN = garden as unknown as { floor: number[][]; crown: number; lawns: GrassData['lawns']; trunk: Surroundings['trees'][number]; plants: FrontPlant[] };

/** Metres: beyond this the picnic table isn't drawn. */
const SMALL = 120;

/** The meadows round home without this lawn: the data has one meadow over the whole plot, and its long grass hid the mower's stripes. */
export function aroundLawn(grass: GrassData | undefined): GrassData | undefined {
  const lawn = FIELD_GARDEN.lawns[0].p[0];
  const [x, z] = lawn.reduce(([a, b], p) => [a + p[0] / lawn.length, b + p[1] / lawn.length], [0, 0]);
  const over = (ring: [number, number][]) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [[xi, zi], [xj, zj]] = [ring[i], ring[j]];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  };
  return grass && { ...grass, meadows: grass.meadows.map((m) => (over(m.p[0]) ? { ...m, p: [...m.p, lawn] } : m)) };
}

/** The house in its place, or null where its file doesn't come: then only its garden stands there. */
export async function fieldHouse(load: (url: string) => Promise<THREE.Object3D>, tiles: Tiles, shade: GroundShade, ground: number): Promise<THREE.Object3D | null> {
  const model = await load('/models/field_house.glb').catch(() => null);
  if (!model) return null;
  model.updateMatrixWorld(true);
  claimModelGround([model], ground);
  const small: THREE.Mesh[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (!mesh.isMesh) return;
    // The terrace, the slabs along the lane and the drive are ground as the lawn round them is: its shade, the snow, the rain.
    if (mesh.name === 'vh_slabs') shade.apply(mesh.material, 1);
    else if (mesh.name === 'vh_gravel') noGlare((shade.apply(mesh.material, 1, false, false, true), mesh.material), 0);
    else mesh.castShadow = true;
    if (mesh.name === 'vh_edge') snowy(mesh.material); // the roofs' thin edges, the garden wall's top
    if (/^vh_(leaves|hedge)/.test(mesh.name)) snowy(mesh.material, { amount: 0.8, steep: true });
    if (mesh.name.startsWith('vh_glass')) mesh.material.userData.curtains = true; // every one drawn, day and night, as in its fine file (Yoshi: privacy)
    if (mesh.name === 'vh_plain_small') small.push(mesh);
    if (mesh.name === 'vh_leaves_plain_small') { // the small tree's leaves come last in it: as many as the date has left
      const { crown } = FIELD_GARDEN;
      mesh.geometry.setDrawRange(0, mesh.geometry.index!.count - 3 * (crown - leavesLeft(crown, leafYear(dayNow()).bare)));
    }
  });
  snowOnModel(model);
  glassOnModel(model);
  tiles.group.add(model); // a caster for the ground's shading, a target for shots
  tiles.track(model);
  for (const mesh of small) tiles.track(mesh, undefined, SMALL);
  return model;
}
