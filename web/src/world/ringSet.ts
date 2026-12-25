import type { Prism, Surroundings } from './houseData';
import type { PlotInput } from './plots';

/**
 * What the gardens of the streets round the start (world/ringPlots.ts) have to keep clear of beside their own houses: the
 * main house and the bungalow, the neighbours that are models of ours, the village where it begins, and the ground a game
 * in the house is played on. Plain data in, plain data out (world/ringSet.test.mjs).
 */

type Ring = [number, number][];

/** data/ringBeside.json (tools/ring_beside.mjs): what of the village stands and lies near these houses */
export interface RingBeside {
  prisms: Prism[];
  /** x, z and the crown's radius */
  trees: number[][];
  /** Front and garage doors: ax, az, bx, bz, outward nx, nz, kind ('d' or 'g') */
  doors: (number | string)[][];
}

/** The models round the two portals at home (data/homestreet.json): the outlines they stand in for, the ground they clear, their own blocks */
export interface HomeCluster {
  replace: Ring[];
  clear: Ring[];
  blocks: Prism[];
}

/** m: a block that begins higher than this over the main house's floor (a terrace upstairs, a roof) stops nothing on the ground */
const OVERHEAD = 1.5;
/** m kept free before a front door and before a garage door of the village */
const BEFORE = { d: 1.5, g: 4.5 };

/** Those neighbours as world/villagePlots.ts reads a loaded model. */
export const standsFor = (clusters: readonly HomeCluster[]) =>
  clusters.map((c) => ({ userData: { landmark: 'homestreet', replaces: c.replace, clear: c.clear, blocks: c.blocks } }));

/**
 * All else beside them: the main house's and the bungalow's own blocks (`own`) and the village's. `clear`: no hedge, fence,
 * shed or terrace within `margin` m of these rings. `party` is the ground of a game in the house: the server plays it out on
 * a grid of its own, which knows no gardens (shared/zombies.mjs), so a zombie would walk through a hedge that stops you.
 */
export function besideRing(own: readonly Prism[], made: RingBeside, party: Ring): Surroundings & { clear: NonNullable<PlotInput['clearRings']> } {
  const wayOut = (d: (number | string)[]): Ring => {
    const [ax, az, bx, bz, nx, nz] = d.slice(0, 6).map(Number);
    const out = d[6] === 'g' ? BEFORE.g : BEFORE.d;
    return [[ax, az], [bx, bz], [bx + nx * out, bz + nz * out], [ax + nx * out, az + nz * out]];
  };
  return {
    roofs: [],
    prisms: [...own.filter((p) => p.y0 < OVERHEAD), ...made.prisms],
    trees: made.trees.map(([x, z, r]) => ({ x, z, r, y: 0, h: 10 })),
    clear: [{ ring: party, margin: 1 }, ...made.doors.map((d) => ({ ring: wayOut(d), margin: 0.3 }))],
  };
}
