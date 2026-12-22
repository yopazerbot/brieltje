/**
 * The sunny day's sky photos, one per height of the noon sun (Poly Haven, CC0; credited in docs/CREDITS.md). The day's
 * sun (world/season.ts noonSunHeight: 15.6 degrees at midwinter to 62.5 at midsummer) picks the photo whose own sun
 * stands nearest, so the sun you see stands within 5.5 degrees of where the light and the shadows come from (the
 * light stands at the day's exact height). Only that photo is fetched, at the start, in place of the others: 2048
 * pixels across on a computer (as sharp as the sunny sky always was), 1024 on a phone or on Low (skyUrl), each the
 * same photo, so the same gain.
 *
 * `height`: the photo's sun (its brightest pixel), degrees over the horizon. `light`: its sky's light onto open ground
 * with its sun painted out (as world/environment.ts measures it, gain 1). `gain`: its light times this, so the sky
 * lights the world about as the 48-degree photo the light was tuned with does (its `irradiance`, gain 1): the shade
 * and the sky keep their tuned brightness against the directional sun, and a season's change of photo doesn't step.
 * The clear 28-degree sky is far darker than the rest (0.15): at 2 it lights at 0.72 of the tuned photo, so its deep
 * blue doesn't turn pale. (Matched instead by each photo's own sun, 26 Nov to 3 Dec 2026, the veiled summer and
 * equinox skies came out near white with weak shadows, and the shade's light stepped threefold between seasons.)
 *
 * No graphics in here, so tests run it as is (sunnySkies.test.mjs).
 */
export interface SunnySky {
  /** web/public/env/<name>_2k.hdr and _1k.hdr */
  name: string;
  height: number;
  light: number;
  gain: number;
  /** How much of the painted fair-weather clouds goes over it (world/clouds.ts): none where the photo has its own */
  clouds: number;
}

/**
 * The photo the bakes were made under (tools/bake/bake_buildings.py: sky_2k.hdr) and its numbers as world/environment.ts
 * measures them at 2048 across; the bakes use these whatever photo the day shows.
 */
export const BAKE_SKY = {
  /** Degrees: its sun's height */
  height: 47.9,
  /** Its light onto open ground with the sun painted out, and what the sun added (environment.ts SkyLook) */
  irradiance: 0.4102,
  sun: 1.0806,
  /** The luminance of its haze (the mean colour just above the horizon, world/environment.ts), the far distance's tone */
  haze: 0.481,
};

/**
 * The factor on a sunny photo's haze (luminance `lum`, its gain in it) that keeps it within 0.8 to 1.2 of the tuned
 * photo's: the winter skies' bright, hazy horizons times their gain came to 0.87 and 0.97 (the far distance pale),
 * the summer sky's to 0.32. Its colour is kept.
 */
export function hazeScale(lum: number): number {
  if (!(lum > 0)) return 1;
  return Math.min(1.2 * BAKE_SKY.haze, Math.max(0.8 * BAKE_SKY.haze, lum)) / lum;
}

export const SUNNY_SKIES: readonly SunnySky[] = [
  { name: 'sunny19', height: 19.2, light: 0.4012, gain: 1.02, clouds: 1 }, // qwantani_late_afternoon_puresky: clear, hazy at the horizon
  { name: 'sunny28', height: 27.9, light: 0.1479, gain: 2, clouds: 1 }, // qwantani_puresky: clear
  { name: 'sunny38', height: 37.8, light: 0.3847, gain: 1.07, clouds: 0 }, // kloofendal_38d_partly_cloudy_puresky: fleecy clouds
  { name: 'sky', height: BAKE_SKY.height, light: BAKE_SKY.irradiance, gain: 1, clouds: 0 }, // kloofendal_48d_partly_cloudy_puresky
  { name: 'sunny58', height: 58.5, light: 0.5472, gain: 0.75, clouds: 0 }, // kloppenheim_03_puresky: cirrus, a veiled sun
];

/** Where a sky photo is: 2048 pixels across, or 1024 when `small` (a phone, or Low). */
export function skyUrl(s: SunnySky, small: boolean): string {
  return `/env/${s.name}_${small ? '1k' : '2k'}.hdr`;
}

/** The photo for a noon sun `noon` radians high: the one whose sun stands nearest. */
export function sunnySkyFor(noon: number): SunnySky {
  const deg = (noon * 180) / Math.PI;
  let best = SUNNY_SKIES[0];
  for (const s of SUNNY_SKIES) if (Math.abs(s.height - deg) < Math.abs(best.height - deg)) best = s;
  return best;
}
