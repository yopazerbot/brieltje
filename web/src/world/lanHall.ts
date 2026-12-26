import * as THREE from 'three';
import GROUND from '../data/lan_hall_ground.json';
import HALL_DATA from '../../shared/lan_hall.json';
import { HALL, type LanHall } from '../../shared/lanHall.mjs';
import { CafeRooms, type CafeDeps, type CafeSpec } from './cafeRooms';

/**
 * The hall beside the school, to walk into (Yoshi, 26 Dec 2026: "Veerleheem is here next to the school. can we make a lanparty
 * happen there?"): a Flemish village hall with a LAN party in it. Painted brick to the shoulder, a floor of worn tiles, a bar with
 * a serving hatch, a stage with a big screen, and four rows of folding tables full of computers. Its inside is our own
 * design: nothing of the real one is published. The whole layout is one table, tools/lan_hall_plan.py.
 *
 * It is drawn, fetched and opened by the class of the cafés' rooms (world/cafeRooms.ts), with their materials. Its outside is the
 * front of the school's model (tools/school.py), whose windows and doors there are only seen from afar (`school_hall_…`).
 * What moves in it, the screens, the people and the sounds: world/lanParty.ts.
 */
export const LAN_HALL: CafeSpec = {
  id: HALL,
  name: 'Veerleheem',
  rooms: { 'Village hall': 'hall', Stage: 'stage', 'Hall entrance': 'entrance', 'Hall kitchen': 'kitchen', 'Hall store': 'store' },
  ground: GROUND,
  people: 0, // no villagers of the village's rounds: the players at the tables are the party's own (world/lanCrowd.ts)
  glow: 1.5,
  fetch: 110,
  sounds: { tables: [], talk: [] },
};

/** The hall's rooms at their place: `school`: the school's model, `ground`: how high the ground lies at (x, z). */
export function hallRooms(hall: LanHall, school: THREE.Object3D, ground: (x: number, z: number) => number, deps: Omit<CafeDeps, 'shut'>): CafeRooms {
  const [x, z] = HALL_DATA.origin;
  const at = new THREE.Object3D();
  at.position.set(x, ground(x, z), z);
  const shut: THREE.Mesh[] = [];
  school.traverse((o) => {
    const m = o as THREE.Mesh;
    const name = m.isMesh ? (m.material as THREE.Material).name : '';
    if (!name.startsWith('school_hall_')) return;
    (m.material as THREE.Material).userData.dull = !name.includes('glass'); // no lamps behind its doors' wood
    shut.push(m);
  });
  return new CafeRooms(LAN_HALL, hall, at, { ...deps, shut });
}
