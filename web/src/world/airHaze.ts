import * as THREE from 'three';
import { phone as PHONE } from '../device';
import { hazeWay } from './hazeWay';
import { house } from './houseData';

/**
 * The haze seen from the air. On the ground the scene's haze (FogExp2, world/weather.ts sets its density by the mood)
 * hides about 85% at the draw distance (725 m in the sun), which is what keeps the end of the drawn tiles out of
 * sight. From a parachute or a helicopter that same haze made everything past a kilometre one flat pale band, and the
 * village under you milky: you look down through the thin air above the land, not along the ground through its
 * thickest layer.
 *
 * So the haze depends on how high the eye is, by one GLSL function that replaces three.js's own fog for every
 * material (patched once into its shader chunks, before anything compiles). Up to about 8 m above the ground it is
 * the plain haze, to the bit: the street looks exactly as before. Higher up:
 * - nearer than the draw distance (`x` below 1, where the plain haze hides 85%) it is clearer close by and catches
 *   up towards that point (the power rises from 2 to 3.5), where it hides 70% from 150 m up: the end of the drawn
 *   tiles stays in the haze, and past it the far land (world/farLand.ts) carries the fields on;
 * - past it, the haze no longer closes at once but thickens slowly (an exponential tail that starts where the plain
 *   haze is, with its slope, stretched as the eye rises): the land runs on, ever paler, into the haze and the sky,
 *   instead of ending in a wall a kilometre out.
 * The ground under the eye is the model's flat ground (the relief adds a few metres at most).
 *
 * A few multiplies per pixel, no texture (the eye's height comes from `cameraPosition`).
 *
 * And it has the colour of the sky low over the horizon the way you look (`airTone`; 24 Dec 2026): warm and bright
 * towards a low sun, bluer away from it, as air is and as big games tint their fog. It had one colour all round, the
 * mean: from the air the land ended in a pale or orange edge against a darker sky. The colour round the compass is five
 * numbers a channel (a mean, once and twice round), measured in the sky's photo (world/hazeWay.ts) and shared by every
 * material. A phone keeps the one colour; its sky comes down to meet it instead (world/sky.ts).
 */

/** The model's flat ground: the height the eye's height is counted from. */
export const GROUND = house.ground;

/** The haze's colour looking along `way` (world x and z, any length), `fog` the scene's fog colour. */
export const AIR_TONE_GLSL = PHONE
  ? 'vec3 airTone(vec3 fog, vec2 way) { return fog; }'
  : /* glsl */ `
  uniform vec3 fogWay[5];
  vec3 airTone(vec3 fog, vec2 way) {
    vec2 d = way * inversesqrt(max(dot(way, way), 1e-6));
    return max(fog + fogWay[0] + fogWay[1] * d.x + fogWay[2] * d.y + fogWay[3] * (d.x * d.x - d.y * d.y) + fogWay[4] * (2.0 * d.x * d.y), fog * 0.4);
  }`;

/**
 * The haze's transmittance (1: clear, 0: all haze) at view depth `depth` for a FogExp2 `density`, as seen from the eye's
 * height. Also used by the horizon's ring (world/horizon.ts), so the haze below its tree lines matches the land.
 */
export const AIR_HAZE_GLSL = /* glsl */ `
  float airHazeWeight() {
    return smoothstep(8.0, 40.0, cameraPosition.y - (${GROUND.toFixed(3)}));
  }
  float airHaze(float depth, float density) {
    float plain = exp(-density * density * depth * depth);
    float w = airHazeWeight();
    if (w <= 0.0) return plain; // on the ground (the same for the whole draw: no cost)
    float h = cameraPosition.y - (${GROUND.toFixed(3)});
    float x = depth * density / 1.378; // 1 where the plain haze hides 85% (1.378 = sqrt(1.9))
    float c = mix(1.9, 1.2, smoothstep(8.0, 150.0, h));
    float p = 2.0 + 1.5 * smoothstep(8.0, 120.0, h);
    float k = 1.0 / (1.0 + max(h - 8.0, 0.0) / 18.0);
    float t = x <= 1.0 ? exp(-c * pow(x, p)) : exp(-c - (x - 1.0) * c * p * k);
    return mix(plain, t, w);
  }
`;

/** The same by script (`y`: the eye's height in the world), for a light laid over ground that has its haze already. */
export function airClear(depth: number, density: number, y: number): number {
  const step = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);
  const h = y - GROUND, w = step(8, 40, h);
  const plain = Math.exp(-((density * depth) ** 2));
  if (w <= 0) return plain;
  const x = (depth * density) / 1.378;
  const c = 1.9 + (1.2 - 1.9) * step(8, 150, h);
  const p = 2 + 1.5 * step(8, 120, h);
  const k = 1 / (1 + Math.max(h - 8, 0) / 18);
  const t = x <= 1 ? Math.exp(-c * x ** p) : Math.exp(-c - (x - 1) * c * p * k);
  return plain + (t - plain) * w;
}

THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace(
  'uniform float fogDensity;',
  `uniform float fogDensity;\n${AIR_HAZE_GLSL}`,
).replace('varying float vFogDepth;', `varying float vFogDepth;\n${PHONE ? '' : 'varying vec2 vFogWay;'}\n${AIR_TONE_GLSL}`);
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(
  'float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
  'float fogFactor = 1.0 - airHaze( vFogDepth, fogDensity );',
).replace('fogColor, fogFactor )', `${PHONE ? 'fogColor' : 'airTone( fogColor, vFogWay )'}, fogFactor )`);
if (!PHONE) {
  // Which way each corner lies from the eye, in the world.
  THREE.ShaderChunk.fog_pars_vertex = THREE.ShaderChunk.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec2 vFogWay;');
  THREE.ShaderChunk.fog_vertex = THREE.ShaderChunk.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvFogWay = vec2( dot( viewMatrix[ 0 ].xyz, mvPosition.xyz ), dot( viewMatrix[ 2 ].xyz, mvPosition.xyz ) );');
  // One array for them all: three.js copies a material's uniforms, a typed array by reference (world/cloudShadow.ts).
  (THREE.UniformsLib.fog as Record<string, THREE.IUniform>).fogWay = { value: hazeWay };
  for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms.fogColor) lib.uniforms.fogWay = { value: hazeWay };
}
if (!THREE.ShaderChunk.fog_fragment.includes('airHaze(') || (!PHONE && !(THREE.ShaderChunk.fog_fragment.includes('airTone(') && THREE.ShaderChunk.fog_vertex.includes('vFogWay')))) console.warn('airHaze: three.js fog chunk changed, the plain haze stays');
