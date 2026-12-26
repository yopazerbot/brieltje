import * as THREE from 'three';
import { EVENING, eveningClock } from './evening';
import { powerLeft } from './power';
import { SPILL_ACROSS, SPILL_LEAST, SPILL_OUT, spillPatch } from './windowSpill';

/**
 * The light that falls out of a lit room on the ground before its window: a warm patch on the paving or the lawn, a blue
 * one that jumps with the shots where a television is on, hardly any once the curtains are drawn. Each patch works out its
 * room's evening from the same number as the glass does (world/evening.ts), so a dark window lays none.
 *
 * Light added to what is drawn there (no real light, no shadow), as the porch lamps' (world/windows.ts porchPool): one
 * draw per tile and only for the windows near you, from dusk, on Medium and up.
 */

/** How much of the light in the room lands outside, times what `spillAt` gives: the ground gives back about a third, and the lamp itself is seen from there too. */
const SHARE = 0.55;
/** m from the eye over which it fades out (the tiles' `close` pieces end at 72). */
const FADE = [46, 66];

const night = { value: 0 };
const mat = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
mat.name = 'window_light';
mat.visible = false;
Object.assign(mat.userData, { noRay: true, noGroundShade: true, anyOrder: true }); // added light: whatever order it is drawn in (world/tiles.ts)
mat.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, { spillNight: night, spillPower: powerLeft, spillTime: eveningClock });
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec3 spill; // the room's number, its household's, the light here (under 0: something always hangs in that window)
      uniform float spillNight;
      uniform float spillPower;
      uniform float spillTime;
      varying vec3 vSpill;
      ${EVENING}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 room = eveningRoom(spill.x, spill.y, 0.0, spillNight, spillPower, spillTime);
      vec3 light = eveningLamp(room.y) * room.x + (room.z > 0.5 ? eveningScreen(spill.x, spillTime) * 0.8 : vec3(0.0));
      float far = distance((modelMatrix * vec4(transformed, 1.0)).xyz, cameraPosition);
      vSpill = light * abs(spill.z) * (1.0 - 0.85 * max(room.w, step(spill.z, -1e-5))) * eveningGlow(spillNight) * (1.0 - smoothstep(${FADE[0].toFixed(1)}, ${FADE[1].toFixed(1)}, far));`);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSpill;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vSpill;');
};

/** One for every tile. */
export const windowLightMaterial = (): THREE.Material => mat;

/** Each frame: how dark it is, and whether it is drawn at all (Medium and up). */
export function setWindowLight(amount: number, on: boolean): void {
  night.value = amount;
  mat.visible = on && amount * powerLeft.value > 0.02;
}

/**
 * The patch before one window: `foot` on the wall's line under its middle, the wall along `d`, facing `n`; the glass `w`
 * wide from `y0` to `y1`; `groundAt` the ground's height. `seed` and `home` as the glass has them (PaneLook); `hung`: it always
 * has something hanging that lets little through. Null for one that throws next to nothing.
 */
export function windowLight(foot: THREE.Vector3, d: THREE.Vector3, n: THREE.Vector3, w: number, y0: number, y1: number, groundAt: (x: number, z: number) => number, seed: number, home: number, hung: boolean): THREE.BufferGeometry | null {
  const g = groundAt(foot.x + n.x * 0.4, foot.z + n.z * 0.4);
  const list = spillPatch(w, Math.max(0.05, y0 - g), Math.max(0.6, y1 - g));
  if (home < 0.14 || list.every(({ light }) => light < SPILL_LEAST)) return null; // nobody in, or too small
  const pos = new Float32Array(list.length * 3);
  const spill = new Float32Array(list.length * 3);
  list.forEach(({ side, out, light }, i) => {
    const x = foot.x + d.x * side + n.x * out;
    const z = foot.z + d.z * side + n.z * out;
    pos.set([x, groundAt(x, z) + 0.03, z], i * 3);
    spill.set([seed, home, (hung ? -1 : 1) * light * SHARE], i * 3);
  });
  const index: number[] = [];
  const turned = d.x * n.z - d.z * n.x > 0; // so that they face up
  for (let j = 0; j + 1 < SPILL_OUT.length; j++) {
    for (let i = 0; i + 1 < SPILL_ACROSS; i++) {
      const a = j * SPILL_ACROSS + i;
      const [b, c, e] = [a + 1, a + SPILL_ACROSS, a + SPILL_ACROSS + 1];
      index.push(...(turned ? [a, c, b, b, c, e] : [a, b, c, b, e, c]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('spill', new THREE.BufferAttribute(spill, 3));
  geometry.setIndex(index);
  return geometry;
}
