import * as THREE from 'three';
import { CafeRooms, type CafeDeps, type CafeSpec } from './cafeRooms';
import type { KeetHouse } from './keet';
import type { Cafe } from '../../shared/sparrenhof.mjs';

/**
 * The rooms of the café at the church (world/keet.ts), as they are drawn (Yoshi, 25 Dec 2026, standing in the front one:
 * "this one doesn't seem so nice?"): an old village pub nobody ever did up. Boards along the walls under brown paper, beams
 * hung with hops, a pool table under a long green lamp, a pot-bellied stove before green tiles, the savings club's box on the
 * wall, a long narrow bar room with mirrors and bottles behind the bar.
 *
 * They are modelled and lit beforehand and drawn, fetched and let go by the same class as the other two cafés' (world/cafeRooms.ts).
 * What differs: this house is a walk-in (world/walkIn.ts), whose floors, walls, doors and panes are there without them, from the data the
 * server reads too (shared/keet.mjs). So they only take the place of its plain inside, which stands in until they come.
 *
 * Its places: tools/keet.py and keet_fittings.py. Its rooms, furniture and light: tools/keet_rooms.py, keet_things.py. What its
 * floors, paper and mirrors are of: world/keetLook.ts.
 */
export const KEET: CafeSpec = {
  id: 'keet',
  name: 'In de Oude Keet',
  rooms: { 'Front room': 'front', 'front room': 'front', 'bar room': 'bar', 'behind the bar': 'bar', 'back hall': 'hall', toilets: 'toilets', 'toilet 1': 'toilets', 'toilet 2': 'toilets' },
  ground: { groundCuts: { cells: [], tris: [] }, rings: [], under: 0 }, // the walk-in's own
  people: 1,
  glow: 1.8,
  sounds: { clock: [2.33, 2.05, 7.72], stove: [3.43, 0.4, 7.2], tables: [[3.23, 1.1, 9.4], [1.83, 0.8, 16.2]], balls: [3.23, 0.8, 4.4], talk: ['bar'] },
  look: () => import('./keetLook').then((m) => m.KEET_LOOK),
};
/** Where the rooms' file counts from (tools/keet_plan.py ORIGIN) */
const ORIGIN = [540.8, -724.9];

/** The rooms in the place of the walk-in's plain inside, whose doors and floors are in once `ready`; `plain` hears which of the two is drawn. */
export function keetCafe({ walk, whole }: KeetHouse, plain: (on: boolean) => void, ready: Promise<unknown>, deps: Omit<CafeDeps, 'shut' | 'house'>): CafeRooms {
  const at = new THREE.Object3D();
  at.position.set(ORIGIN[0], whole.floor, ORIGIN[1]);
  const { outline, contains, floor, doors } = whole;
  const own = whole.prisms.map((p) => ({ ...p, lm: KEET.id, m: p.m === 'wall' || p.m === 'ceiling' ? 'nb_white' : p.m })); // its walls keep the sun out
  const cafe = { outlines: [outline], contains, floor, doors, prisms: own, rooms: own.filter((p) => p.n), fill: [] };
  return new CafeRooms(KEET, cafe as unknown as Cafe, at, {
    ...deps,
    house: {
      ready,
      plain: (on) => {
        walk.plain(on);
        plain(on);
      },
    },
  });
}
