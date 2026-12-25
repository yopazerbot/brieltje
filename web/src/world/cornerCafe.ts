import * as THREE from 'three';
import GROUND from '../data/corner_cafe_ground.json';
import { CORNER } from '../../shared/cornerCafe.mjs';
import CORNER_DATA from '../../shared/corner_cafe.json';
import { CafeRooms, type CafeDeps, type CafeSpec } from './cafeRooms';
import type { Cafe } from '../../shared/sparrenhof.mjs';

/**
 * The café on the corner by the church, Onder den Toren (the name on its sign boards), to walk into (Yoshi, 24 Dec 2026: "Also
 * make cafe near the church we just made interior"): an old brown village café between the wars. Oak panelling under walls that
 * smoke has turned ochre, patterned cement tiles, a bar with brass and mirrors behind it, a stove with a long flat pipe, a card
 * room with a piano, a back room with a billiard. Public, as the other two cafés: no code.
 *
 * It is drawn, fetched and opened by the same class as the Sparrenhof's rooms (world/cafeRooms.ts). What differs: its outside
 * is a house of the town's model (tools/town/houses.json), so it has a place of its own here instead of a model's, and its
 * doors and panes as seen from afar are meshes of that model (`near_corner_…`, world/townCentre.ts).
 *
 * Its plan: tools/corner_cafe_plan.py. Its rooms, furniture and light: tools/corner_cafe_rooms.py, corner_cafe_things.py.
 */
export const CORNER_CAFE: CafeSpec = {
  id: CORNER,
  name: 'Café Onder den Toren',
  rooms: { Taproom: 'taproom', 'Card room': 'cards', 'Café passage': 'passage', 'Billiard room': 'billiard', Toilet: 'toilets' },
  ground: GROUND,
  people: 3,
  glow: 1.8,
  sounds: { clock: [6.12, 1.7, 9.3], stove: [3.2, 0.6, 8.2], tables: [[1.07, 0.8, 4.7], [1.07, 0.8, 6.3], [4.9, 1.1, 5.0], [8.55, 0.8, 1.62]], balls: [8.62, 0.85, 7.32], talk: ['taproom', 'cards'] },
};

/** The café's rooms at their place: `town`: the town's model, `ground`: how high the ground lies at (x, z). */
export function cornerRooms(cafe: Cafe, town: THREE.Object3D, ground: (x: number, z: number) => number, deps: Omit<CafeDeps, 'shut'>): CafeRooms {
  const [x, z] = CORNER_DATA.origin;
  const at = new THREE.Object3D();
  at.position.set(x, ground(x, z), z);
  const shut: THREE.Mesh[] = [];
  town.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && (m.material as THREE.Material).userData?.corner) shut.push(m);
  });
  for (const m of shut) (m.material as THREE.Material).userData.dull = !m.name.includes('glass'); // no lamps behind its doors' wood
  return new CafeRooms(CORNER_CAFE, cafe, at, { ...deps, shut });
}
