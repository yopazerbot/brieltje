/**
 * A sunny day's light by how high its noon sun stands (world/season.ts noonSunHeight). The sun follows the date since
 * 3 Dec 2026, but its strength and the sky's stayed as they were tuned for a sun of 48 degrees, where the sun gives two
 * thirds of the light on open ground. In December it stands at 16 degrees, so the same sun gave a little over a third
 * there, and a sunny day looked flat: a white wall in the shade came out nearly as bright as one in the sun.
 *
 * On a real clear winter day the sky is weaker as well (the lighting engineers' clear sky gives about 0.6 of the sky's
 * light at 16 degrees that it gives at 48), the sun still brings about two thirds of the light on open ground, and a wall
 * turned to it gets eight to nine times the light of one in the shade. Its light is warmer, the sky's in the shade bluer.
 *
 * The strength goes up rather than the eyes' exposure: the sky, the rooms, the lamps and the haze stay as they are.
 */
export interface SunnyLight {
  sun: number;
  /** The sky photo's light outdoors and the hemisphere's */
  fill: number;
  hemi: number;
  sunColor: string;
  hemiSky: string;
}

const DEG = Math.PI / 180;
/** The noon sun the mood was tuned under, and midwinter's */
const HIGH = 48 * DEG;
const LOW = 15.6 * DEG;

const TUNED: SunnyLight = { sun: 5, fill: 1, hemi: 1, sunColor: '#fff1de', hemiSky: '#dfe9f5' };
const MIDWINTER: SunnyLight = { sun: 8.6, fill: 0.74, hemi: 0.74, sunColor: '#ffe3bf', hemiSky: '#cbdcf7' };

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
function mixHex(a: string, b: string, k: number): string {
  const part = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(mix(part(a, i), part(b, i), k)).toString(16).padStart(2, '0')).join('')}`;
}

/** How far into the winter's low sun a noon sun of this height (radians) is: 0 from 48 degrees up, 1 at midwinter. */
export function winterOf(height: number): number {
  return Math.min(1, Math.max(0, (HIGH - height) / (HIGH - LOW)));
}

/** The sunny day's light under a noon sun of this height; `much` 0 to 1 takes only part of the winter's (Low, whose exposure doesn't follow the view: src/eyes.ts). */
export function sunnyLight(height: number, much = 1): SunnyLight {
  const k = winterOf(height) * much;
  return {
    sun: mix(TUNED.sun, MIDWINTER.sun, k),
    fill: mix(TUNED.fill, MIDWINTER.fill, k),
    hemi: mix(TUNED.hemi, MIDWINTER.hemi, k),
    sunColor: mixHex(TUNED.sunColor, MIDWINTER.sunColor, k),
    hemiSky: mixHex(TUNED.hemiSky, MIDWINTER.hemiSky, k),
  };
}
