import { ORDER } from '../../shared/marketPeople.mjs';
import type { Thing } from './treatPool';

/**
 * The Christmas market (world/christmas.ts) as others need to know it: whether it stands now, and where its floors and its
 * lamps are. Kept up by christmas.ts every frame; read by the people there (world/villagers.ts) and by what you take at a
 * counter (toys/treats.ts). No graphics in here.
 */
export const stands = {
  /** Built, on its days, and in no game */
  on: false,
  /** How high each chalet's floor lies, in the order of shared/christmasMarket.mjs CHALETS (m) */
  floors: [] as number[],
  /** How far its lamps are on: 0 by day, 1 at night */
  glow: 0,
  /** What you asked for at a counter, while its seller makes it (toys/treats.ts): the chalet, its number in shared/marketPeople.mjs TREATS, and how long ago (s) */
  ask: null as { stall: number; item: number; t: number } | null,
  /** Where they light the figures from (villagers.ts vLampAt): under the eaves along the row of fronts: x, y, from z, to z */
  lamps: { value: [0, -1000, 0, 0] },
};
/** What each number of TREATS (shared/marketPeople.mjs) is in the hand. */
export const THING: readonly (Thing | null)[] = [null, 'mug', 'waffle', 'cone', 'candle', 'bauble'];
/** Where things change hands over a counter's edge: along it from its middle, up from the ground, out of it (m). */
export const HAND_OVER = [0.3, 1.33, 0.12] as const;
/** s of its thirteen the seller is into serving when you ask for something yourself, and how much quicker it then goes. */
export const ASK = { from: 4.2, pace: 2.05 };
/** s until it is held out to you, and until you have it. */
export const ASK_S = { out: (ORDER.gives - ASK.from) / ASK.pace, have: (ORDER.takes - ASK.from) / ASK.pace };
/** What those lamps give a figure (`vLamp`) on its colours, in its fragment shader: as warm as the stalls' insides (world/christmasMarket.ts). */
export const STALL_LIGHT = 'reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * vLamp;';
