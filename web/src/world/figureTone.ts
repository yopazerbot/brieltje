import * as THREE from 'three';

const SHINE = { day: 1.5, night: 0.75 };

/**
 * The colour of the light that falls on the figures from all round (net/figureLook.ts; Medium and up).
 *
 * That light is read from the picture of the sky, also in a room, where the walls and the roof keep the sky out: there only
 * its strength goes down (world/indoorLight.ts). Dark hair, which has little colour of its own, shone blue in a warm café. So
 * indoors a figure takes that light in the colour of the room, its hair most of all. And by night hair takes the moon's and
 * the sky's blue partly as grey: in the dark the eye sees little colour, and grey hair looked painted light blue.
 */
export const figureTone = {
  /** The room's colour, as bright as white, and how much of the sky's own it takes the place of (0 outdoors). */
  figRoom: { value: new THREE.Vector4(1, 1, 1, 0) },
  /** How far cool light goes to grey on hair: 0 by day. */
  figNight: { value: 0 },
  /** What more the fibres of cloth and hair catch of the light from all round, outdoors by night: over the whole of it, and along the edge of a body. */
  figFill: { value: new THREE.Vector2(0, 0) },
  /** How bright the picture is made (main.ts, each frame): skin stays under white by it (world/crowd.ts CROWD_SKY). */
  figWhite: { value: 0.9 },
  /** How bright a rim, a buckle or an eye gets at most in that picture: over white by day, just where the glow starts by night (bloom.ts THRESHOLD). */
  figShine: { value: SHINE.day },
  /** Pores and the like (net/figureFine.ts), there once a figure with a real skin is (net/figureLook.ts). */
  figFine: { value: null as THREE.Texture | null },
  /** The clothes' folds (world/clothFolds.ts), and 1 once they are there. */
  figFolds: { value: null as THREE.Texture | null },
  figFolded: { value: 0 },
};

const ROOM = 0.85;
const NIGHT = 0.6;
/**
 * By night the light from all round is all there is, and dark clothes throw so little of it back that a figure was a hole in
 * the picture, black on black, most of all your own from behind now that your torch no longer lights your back (28 Dec 2026).
 * Cloth is fuzzy: its fibres stand up into the light and catch it from everywhere, along the edge of a body most of all. So it
 * gets more of that light the darker it is, most of it as grey; light clothes hardly any (net/figureLook.ts figCaught). After
 * the "fuzziness" in Ghost of Tsushima's cloth (J. Patry, Samurai Shading, SIGGRAPH 2020). In a room the lamps do it.
 */
const FILL = [8, 7];
let dark = 0;
const caught = (): unknown => figureTone.figFill.value.set(FILL[0], FILL[1]).multiplyScalar(dark * (1 - figureTone.figRoom.value.w / ROOM));

/** Each frame, by world/indoorLight.ts: how far the player is in a room (0 to 1) and that room's fill light. */
export function toneIndoors(inside: number, fill: THREE.Color): void {
  const l = Math.max(1e-4, 0.2126 * fill.r + 0.7152 * fill.g + 0.0722 * fill.b);
  figureTone.figRoom.value.set(fill.r / l, fill.g / l, fill.b / l, ROOM * inside);
  caught();
}
/** Each frame: the picture's exposure. */
export function toneExposed(exposure: number): void {
  figureTone.figWhite.value = exposure;
}
/** By the weather: how far it is night (0 to 1). */
export function toneAtNight(night: number): void {
  figureTone.figNight.value = NIGHT * night;
  dark = night;
  caught();
  figureTone.figShine.value = THREE.MathUtils.lerp(SHINE.day, SHINE.night, night);
}
