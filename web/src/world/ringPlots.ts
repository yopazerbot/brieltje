import type * as THREE from 'three';
import BOUNDS from '../../shared/bounds.json';
import HOME from '../data/homestreet.json';
import BESIDE from '../data/ringBeside.json';
import type { GardenProp, GardenShed } from './backGardens';
import type { FrontPlant } from './frontGardens';
import type { HouseData, Prism, Surroundings } from './houseData';
import { houseIndex } from './houseIndex';
import { tidyPaving } from './pavingTidy';
import { besideRing, standsFor, type HomeCluster, type RingBeside } from './ringSet';
import { terrain } from './terrain';
import { villagePlots } from './villagePlots';
import { addWallWindows } from './wallWindows';

/**
 * The streets round the start as the village's streets are: a path to the front door, a drive to the garage, hedges, low
 * walls and fences along the street, beds with plants, back gardens with a terrace, a shed and a washing line, windows on
 * the walls the data left bare, yards without loose scraps and slanting cuts. The same rules as the village's
 * (world/plots.ts, world/backGardens.ts, world/wallWindows.ts, world/pavingTidy.ts), so what stands in a garden is made up
 * here too and shows nobody's own. Kept clear: the main house, the bungalow and the models beside them, the ground of a
 * game in the house, the portals, parking spots and villagers' ways, and the village where it begins (world/ringSet.ts).
 *
 * All of it goes into the ring's own data before its tiles are built, so it adds no draw calls of its own. Not on a phone
 * (main.ts doesn't fetch this module there).
 */

/** false: these streets keep what they had until 25 December 2026 (DECISIONS.md, 14 November and 25 December): houses on bare lawns. */
const AS_THE_VILLAGE = true;

export interface RingPlots {
  /** Hedges, garden walls and fences: walked against */
  solid: Prism[];
  /** All that lies or stands in the gardens: the village's own gardens keep off it (world/villagePlots.ts `beside`) */
  added: Prism[];
  trees: Surroundings['trees'];
  /** The back gardens' lawns, a tone each (world/groundShade.ts addGrass) */
  lawns: [number, number][][];
  props: GardenProp[];
  sheds: GardenShed[];
  plants: FrontPlant[];
  /** The scraps of paving that went: not walked on either */
  gone: Set<Prism>;
}

/** `kept`: the ring without the houses our models stand for; `drawn`: what its tiles draw of it, changed here; `worn`: its patches of worn ground (world/yards.ts). */
export async function ringPlots(house: HouseData, kept: Surroundings, drawn: Surroundings, onStreet: (x: number, z: number) => boolean, between: () => Promise<unknown>, worn: Prism[] = []): Promise<RingPlots | null> {
  if (!AS_THE_VILLAGE) return null;
  const groundAt = (x: number, z: number) => house.ground + terrain.height(x, z);
  const before = drawn.prisms ?? [];
  tidyPaving(drawn, onStreet, true, worn);
  const left = new Set(drawn.prisms);
  await between();
  // Lists of its own: what breaks is counted by its place in the data's (shared/smash.mjs), the same as on the server.
  const trees = [...kept.trees];
  const out: RingPlots = { solid: [], added: [], trees: [], lawns: [], props: [], sheds: [], plants: [], gone: new Set(before.filter((p) => !left.has(p))) };
  const own = { ...kept, trees, dips: house.dips ?? [], groundCuts: { cells: [], tris: [] } };
  const models = standsFor(Object.values(HOME.clusters as unknown as Record<string, HomeCluster>)) as unknown as THREE.Object3D[];
  const beside = besideRing(house.prisms, BESIDE as unknown as RingBeside, BOUNDS.party as [number, number][]);
  const added = await villagePlots(own, drawn, models, house.ground, between, { light: false, props: (props, sheds, plants, lawns) => void Object.assign(out, { props, sheds, plants, lawns }) }, beside);
  addWallWindows(drawn, houseIndex(drawn, groundAt), groundAt); // they go by the data's own openings: after the gardens
  await between();
  drawn.prisms = [...(drawn.prisms ?? []), ...added];
  drawn.trees = trees;
  out.trees = trees.slice(kept.trees.length);
  out.solid = added.filter((p) => p.y1 > 0);
  out.added = [...added, ...out.sheds.map((s) => s.solid)];
  return out;
}
