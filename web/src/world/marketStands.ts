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
  /** What you asked for at a counter, while its seller makes it (toys/treats.ts): the chalet, its number in shared/marketPeople.mjs TREATS, and when (s, performance.now) */
  ask: null as { stall: number; item: number; at: number } | null,
  /** Where they light the figures from (villagers.ts vLampAt): under the eaves along the row of fronts: x, y, from z, to z */
  lamps: { value: [0, -1000, 0, 0] },
};
/** What those lamps give a figure (`vLamp`) on its colours, in its fragment shader: as warm as the stalls' insides (world/christmasMarket.ts). */
export const STALL_LIGHT = 'reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * vLamp;';
