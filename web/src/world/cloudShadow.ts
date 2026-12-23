import * as THREE from 'three';
import { phone } from '../device';
import { wind } from './wind';

/**
 * The shadows of the fair-weather clouds (world/clouds.ts) drifting over the land: a street lies in the sun, then goes
 * dull for a while, and from the parachute you see the patches move over the fields.
 *
 * As big open-world games do it: no shadow is worked out from the clouds in the sky, a large soft pattern slides over
 * the map with the wind and takes away part of the sun. Only the sun's own light, so the sky's light and the lamps stay
 * as they are, and what stands in a house's shadow doesn't change. The pattern is worked out from the place in the world
 * (a few sines bent by each other: no texture, no slot of a material), in three.js's light chunk, so every lit thing in
 * one spot gets the same: the road, the car on it and you.
 *
 * Four numbers shared by every material, in a Float32Array as the lamps' (world/lampLight.ts explains why). Where the clouds are
 * off (Low, a grey sky, night) its strength is 0 and a pixel pays one test; on a phone the code isn't there at all.
 */

/** Metres: a cloud's shadow and the gap after it take about six times this. */
const SCALE = 105;
/** How much of the sun a cloud takes at most. The clouds in the sky thin out round the sun, so never all of it. */
const DEEP = 0.8;
/** Metres a second in the sunny day's breeze, as the clouds in the sky (world/clouds.ts). */
const SPEED = 9;

/** Where the pattern is (x, z, in its own units), the strength (0: none), unused. Shared by every lit material. */
const cloud = new Float32Array(4);

const SHADE = /* glsl */ `
float cloudSunlight( vec3 at ) {
  vec2 q = at.xz * ${(1 / SCALE).toFixed(6)} - cloudShade[ 0 ].xy;
  q += 0.85 * vec2( sin( q.y * 0.83 + 1.3 ), sin( q.x * 0.71 + 4.1 ) );
  float v = sin( q.x ) * sin( q.y ) + 0.38 * sin( q.x * 2.17 + q.y * 0.6 + 0.7 ) * sin( q.y * 1.93 + 2.2 );
  return 1.0 - cloudShade[ 0 ].z * smoothstep( 0.1, 0.5, v );
}
`;

function patch(): void {
  const { lights_pars_begin: pars, lights_fragment_begin: begin } = THREE.ShaderChunk;
  const info = 'getDirectionalLightInfo( directionalLight, directLight );';
  const ambient = 'uniform vec3 ambientLightColor;';
  if (!pars.includes(ambient) || begin.split(info).length !== 2) {
    console.warn('cloudShadow: three.js light chunks changed; the clouds throw no shadow');
    return;
  }
  THREE.ShaderChunk.lights_pars_begin = pars.replace(ambient, `${ambient}\nuniform vec4 cloudShade[ 1 ];\n${SHADE}`);
  THREE.ShaderChunk.lights_fragment_begin = begin.replace(info, `${info}
		#if UNROLLED_LOOP_INDEX == 0
		if ( cloudShade[ 0 ].z > 0.0 ) directLight.color *= cloudSunlight( cameraPosition + geometryPosition * mat3( viewMatrix ) );
		#endif`);
  for (const id of ['standard', 'physical', 'lambert', 'phong', 'toon'] as const) {
    const lib = THREE.ShaderLib[id];
    if (lib) lib.uniforms.cloudShade = { value: cloud };
  }
}
if (!phone) patch();

/** Each frame (world/weather.ts): `amount` 0 to 1 how much of the fair-weather clouds there is now; the pattern goes on with the wind. */
export function cloudShadows(amount: number, dt: number): void {
  const step = (wind.speed.value * SPEED * dt) / SCALE;
  cloud[0] += wind.dir.value.x * step;
  cloud[1] += wind.dir.value.y * step;
  cloud[2] = amount > 0.01 ? amount * DEEP : 0;
}

/** For the checks: the numbers themselves, to put the pattern somewhere. */
export const cloudShade = cloud;
