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
  /** What each seller is about, for what is heard of it (world/marketSounds.ts): the clock of their work (s), and how long they have been serving somebody (-1: nobody) */
  work: [0, 1, 2, 3].map(() => ({ t: 0, s: -1 })),
  /** How many guests there are to be heard, and where those at a table have a mug in their hand (x, y, z of each) */
  guests: 0,
  mugs: [] as number[],
  /** Where they light the figures from (villagers.ts vLampAt): under the eaves along the row of fronts: x, y, from z, to z */
  lamps: { value: [0, -1000, 0, 0] },
};
/** What steams this frame, for world/steam.ts: x, y, z, how much (0 to 1), how wide (m), which one. Whoever draws it says so. */
export const HOT = 6, hots = { at: new Float32Array(24 * HOT), n: 0 };
export function hotAt(id: number, x: number, y: number, z: number, much: number, wide: number): void {
  const k = HOT * hots.n, a = hots.at;
  if (k >= a.length) return;
  (a[k] = x), (a[k + 1] = y), (a[k + 2] = z), (a[k + 3] = much), (a[k + 4] = wide), (a[k + 5] = id);
  hots.n++;
}
/** Breath in the cold, a wisp at a time, for world/steam.ts: x, y, z, its way (m/s), how much, how wide (m). */
export const WISP = 8, wisps = { at: new Float32Array(32 * WISP), n: 0 };
export function wispAt(x: number, y: number, z: number, vx: number, vy: number, vz: number, much: number, wide: number): void {
  if (wisps.n < 32) wisps.at.set([x, y, z, vx, vy, vz, much, wide], WISP * wisps.n++);
}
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
/** How far the lamps are on, for the gleam below (christmas.ts sets it with `glow`). */
export const stallShine = { value: 0 };
/**
 * The row of bulbs along the eaves mirrored in enamel, copper, glass and glaze, after `lights_fragment_end`: the spot of
 * the row nearest to where the eye's ray bounces to lights as one lamp would (a line light by its representative point,
 * as in Unreal's 2013 course notes by Brian Karis). It needs the uniforms uStall (`stands.lamps`) and uShine.
 */
export const STALL_GLEAM = /* glsl */ `
if ( uShine > 0.0 && roughnessFactor < 0.45 ) {
  vec3 gR = reflect( - geometryViewDir, normal );
  vec3 g0 = ( viewMatrix * vec4( uStall.xyz, 1.0 ) ).xyz + vViewPosition;
  vec3 g1 = ( viewMatrix * vec4( uStall.xyw, 1.0 ) ).xyz + vViewPosition;
  vec3 gD = g1 - g0;
  float gK = dot( gR, gD );
  vec3 gL = g0 + gD * clamp( ( dot( gR, g0 ) * gK - dot( g0, gD ) ) / max( 0.001, dot( gD, gD ) - gK * gK ), 0.0, 1.0 );
  float gF = dot( gL, gL );
  gL /= sqrt( gF );
  reflectedLight.directSpecular += vec3( 1.0, 0.72, 0.42 ) * 2.2 * uShine * saturate( dot( normal, gL ) ) / ( 0.35 + gF ) * BRDF_GGX( gL, geometryViewDir, normal, material );
}`;
/** The same lamps' light on a thing that has no `vLamp` of its own: what you, a guest or a seller holds (world/treatModels.ts). */
export const STALL_LAMPS = /* glsl */ `
if ( uShine > 0.0 ) {
  vec3 sP = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz;
  vec3 sTo = vec3( uStall.xy, clamp( sP.z, uStall.z, uStall.w ) ) - sP;
  float sD = dot( sTo, sTo );
  float sFace = 0.22 + 0.78 * dot( ( vec4( normal, 0.0 ) * viewMatrix ).xyz, sTo / sqrt( sD ) );
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( 1.0, 0.72, 0.42 ) * uShine * max( 0.0, sFace ) / ( 0.5 + sD );
}`;
