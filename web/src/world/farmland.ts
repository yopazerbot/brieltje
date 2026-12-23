import { terrain } from './terrain';
import type { Prism, Surroundings } from './houseData';

/**
 * The farmers' plots round the village that its data left out (tools/farmland.py): ploughed land, maize stubble, winter
 * cereal, nursery rows and declared meadows, where the land behind the streets was one even lawn. They go in among the
 * village's own blocks before anything reads those, so the rows, the seasons, the edges, what grows on the grass and
 * the ground's shade treat them as the fields that were there. Not on a phone.
 */
export interface Farmland {
  fields: { m: string; c?: string; r: number[]; p: number[][][] }[];
  meadows: { k: string; p: number[][][] }[];
  /** The outline of the land all this covers: past it the painted far land goes on (world/farLand.ts) */
  land: number[][];
  /** The trees out there from the laser scan: x, z and height, one after the other. Drawn as pictures (world/farLand.ts plant) */
  trees: number[];
  /** The same for those a player can come close to: real trees, as the village's own */
  near: number[];
  /** The floors of the woods they make */
  woods: number[][][][];
}

/** How a field lies: a little under the paving, on the relief in squares of 16 m (as tools/street.py's own). */
const LIE = { y0: -0.15, y1: -0.07, d: 16 };

/** A crown's radius for a tree so tall, as the village's own have them (tools/neighbours.py): from a third of it, and a little by itself. */
const crownOf = (x: number, z: number, h: number): number => {
  const own = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  return Math.round(Math.min(4.5, Math.max(1.4, h * (0.2 + 0.09 * own))) * 10) / 10;
};

export function addFarmland(village: Pick<Surroundings, 'prisms' | 'grass' | 'trees'>, farmland: Farmland): void {
  if (!village.prisms) return;
  for (const f of farmland.fields) village.prisms.push({ ...f, ...LIE } as unknown as Prism);
  for (const p of farmland.woods) village.prisms.push({ m: 'forest', p, ...LIE } as unknown as Prism);
  for (let i = 0; i < farmland.near.length; i += 3) {
    const [x, z, h] = farmland.near.slice(i, i + 3);
    village.trees.push({ x, z, y: Math.round(terrain.height(x, z) * 100) / 100 - 0.1, h: Math.min(h, 25), r: crownOf(x, z, h) });
  }
  village.grass?.meadows.push(...(farmland.meadows as unknown as NonNullable<Surroundings['grass']>['meadows']));
}
