import GROUND from '../data/lan_hall_ground.json';
import { HALL } from '../../shared/lanHall.mjs';
import type { CafeSpec } from './cafeRooms';

/**
 * The hall behind the school, to walk into (Yoshi, 26 Dec 2026: "Veerleheem is here next to the school. can we make a lanparty
 * happen there?"): a Flemish village hall with a LAN party in it. Painted brick to the shoulder, a floor of worn tiles, a bar with
 * a serving hatch, a stage with a big screen, and four rows of folding tables full of computers. Its inside is our own
 * design: nothing of the real one is published. The whole layout is one table, tools/lan_hall_plan.py.
 *
 * It is drawn, fetched and opened by the class of the cafés' rooms (world/cafeRooms.ts), with their materials. Its outside is a model
 * of its own (tools/lan_hall_outside.py), whose panes and leaves are only seen from afar (`shut` in their extras). It stands across
 * the court from the school's long block (Yoshi, 30 Dec 2026, on the game's own map: "Veerleheem is where it is marked in red").
 * What moves in it, the screens, the people and the sounds: world/lanParty.ts.
 */
export const LAN_HALL: CafeSpec = {
  id: HALL,
  name: 'Veerleheem',
  rooms: { 'Village hall': 'hall', Stage: 'stage', 'Hall entrance': 'entrance', 'Hall kitchen': 'kitchen', 'Hall store': 'store' },
  ground: GROUND,
  people: 0, // no villagers of the village's rounds: the players at the tables are the party's own (world/lanCrowd.ts)
  glow: 1.5,
  dusk: 0.8, // its long row of windows looks at the school's brick wall: the light indoors (world/indoorLight.ts) reached that too, as bright at night as by day
  fetch: 110,
  sounds: { tables: [], talk: [] },
};
