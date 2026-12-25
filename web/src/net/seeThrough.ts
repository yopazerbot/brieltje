import type * as THREE from 'three';

/**
 * Who stands between the camera and you, or right before the camera, is drawn as a thin screen (25 Dec 2026): filmed from
 * behind, a friend at your back in Zombies hid you, your gun and what you aimed at (two players at the church: the friend's
 * helmet over the middle of the picture in 14 of 80 pictures of wave 3). Players, villagers and zombies all go by `solid`.
 *
 * Within `line` m beside the line from the camera to your chest they go, all gone past the first number; `end`: m before
 * you where that begins, so one beside you is whole. Nearer to the camera than `near` too (in your own eyes `eyes`). What
 * stays of them, `faint`, is still enough to see that someone is there.
 */
export const SEE = { line: [0.32, 0.62], end: [0.25, 0.7], near: [0.6, 1.25], eyes: [0.25, 0.5], faint: 0.2, tall: 1.95, sign: [1.5, 2.5] } as const;

interface At {
  x: number;
  y: number;
  z: number;
}

/** You, filmed from behind (main.ts, each frame): where your chest is; null in your own eyes or on wheels. */
export const view: { you: At | null } = { you: null };
const chest = { x: 0, y: 0, z: 0 };
export function filmed(on: boolean, x = 0, feet = 0, z = 0): void {
  view.you = on ? Object.assign(chest, { x, y: feet + 1.3, z }) : null;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much of someone with their feet at `at` is drawn (1 whole, SEE.faint at least), for a camera at `eye`; `you`: your chest when filmed from behind, else null. */
export function solid(eye: At, you: At | null, at: At): number {
  const x = at.x - eye.x;
  const z = at.z - eye.z;
  const far = Math.hypot(x, z);
  const over = eye.y - at.y; // the camera over their feet
  const dx = you ? you.x - eye.x : 0;
  const dz = you ? you.z - eye.z : 0;
  const long = Math.hypot(dx, dz);
  if (far > Math.max(SEE.near[1], long + 0.5)) return 1;
  const near = you ? SEE.near : SEE.eyes;
  let gone = over > -0.2 && over < SEE.tall + 0.3 ? 1 - smooth(near[0], near[1], far) : 0;
  if (you && long > 0.8) {
    const on = (x * dx + z * dz) / long;
    const off = Math.abs(x * dz - z * dx) / long;
    const sight = over + (you.y - eye.y) * (on / long); // the line over their feet, where they stand
    if (on > 0 && sight > -0.1 && sight < SEE.tall) gone = Math.max(gone, (1 - smooth(SEE.line[0], SEE.line[1], off)) * smooth(SEE.end[0], SEE.end[1], long - on));
  }
  return 1 - (1 - SEE.faint) * gone;
}

/** A name over a head `m` from the camera: gone by you, whole past `sign`. Beside the camera one filled a third of the picture. */
export const signShare = (m: number): number => smooth(SEE.sign[0], SEE.sign[1], m);

const EVEN = 'fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))';
/**
 * The screen in a figure's shader: an even one (interleaved gradient noise), so no sorting is needed and it doesn't swarm.
 * Who is nearly whole is whole: a hole here and there read as dark dots on the face.
 */
export const SCREEN = (share: string) => `
if (${share} < 0.94 && ${EVEN} > ${share}) discard;`;

/**
 * The same, written into a fragment shader. Where the material has soft edges (world/softCut.ts: several samples a pixel)
 * it goes by quarters of a pixel: a haze instead of holes.
 */
export const hazed = (frag: string, share: string): string => frag
  .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
float seenOf = 1.0;
#ifdef ALPHA_TO_COVERAGE
seenOf = min(4.0, floor(${share} * 4.0 + ${EVEN} + 0.01)) * 0.25;
if (seenOf < 0.1) discard;
#else${SCREEN(share)}
#endif`)
  .replace('#include <opaque_fragment>', 'diffuseColor.a *= seenOf;\n#include <opaque_fragment>');

/** Lets a figure's own material be seen through: how much of it is drawn is the returned number's (1 whole). */
export function seeThrough(m: THREE.Material): { value: number } {
  const share = { value: 1 };
  const under = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    under(shader, renderer);
    shader.uniforms.uSolid = share;
    shader.fragmentShader = hazed(shader.fragmentShader, 'uSolid').replace('#include <common>', '#include <common>\nuniform float uSolid;');
  };
  m.customProgramCacheKey = () => `${key()}-screen`;
  return share;
}
