import * as THREE from 'three';

/**
 * The street lamps' warm light on what stands near them at night: house fronts, cars, hedges, people, your own
 * hands and gun (world/streetLights.ts lights the ground under them with its pools).
 *
 * No real lights: every lamp one would cost every lit pixel of the world. Instead every lit material of three.js
 * (patched once into its light chunk, before anything compiles, as world/airHaze.ts does with the haze) adds the
 * light of the few lamps nearest the eye (SLOTS), as the light that falls on it from a small lamp: the fall with the
 * distance squared, the angle it meets the surface at, none from below the lamp's head, nothing past REACH. A lamp
 * coming into the nearest few or going out of them fades (its weight is how much nearer it is than the first lamp left
 * out), so nothing switches on or off as you walk.
 *
 * The ground and what else faces up gets the light the pools have there (LAMP_FALL), and the pools leave out as much of
 * a lamp as its weight here (LAMP_SHARE), so every lamp lights the ground once. The pools lie a little nearer to the
 * eye than the ground, so they also brightened the lowest hand of every wall, fence and hedge: a glowing line along its
 * foot (until 24 Dec 2026). Far off that line is thinner than a pixel. And the ground's own relief shows in this light.
 *
 * The lamps' places and strengths are one Float32Array shared by every material: changed in place each frame, they
 * reach every material when it is next drawn. Not a list of vectors: three.js copies a material's uniforms from its
 * shader's list, vectors in a list included, so each material kept the lamps of the moment it was first drawn (until
 * 23 Dec 2026). A Float32Array it hands on as it is. By day, indoors, on Low and on phones the first slot's weight is 0 and
 * the shader skips it all in one test, the same for every pixel of a draw. Medium fills four slots, High and Ultra six.
 * Measured at night on this PC's integrated chip, on and off alternated, at the church square (19 Nov 2026, the chip
 * shared with other work): on Medium within the runs' own spread (about 40 ms a frame either way), on High about 2 ms
 * of 55 more; on the separate chip at High, 0.2 ms of 5, within the spread.
 *
 * The floodlights of the football ground stand in the same array, after the slots (setFlood): they reach four times as far
 * as a street lamp, so they are not four more of those but one even light over the pitch, on whoever and whatever stands
 * on it. The grass has it from its own pool (world/footballGround.ts), and until 25 Dec 2026 the players on it were black.
 */

/** How many lamps light things at once, at most: the nearest to the eye. */
export const SLOTS = 6;
/** Metres: past this a lamp's light on things is nothing (it fades out well before). */
export const REACH = 32;
/** Metres: a lamp fades out over this much as a nearer one takes its slot. */
const FADE = 10;

/** How long the lamps' array is in the shaders: the slots, then the floodlights' two. */
const LONG = SLOTS + 2;
/** Four numbers a slot: the lamp's head (x, y, z, in the world) and its strength (0: none); then the floodlights' eight. Shared by every lit material. */
const spots = new Float32Array(LONG * 4);

/** A lamp's light on level ground reaches this many times its head's height, fading softly all the way. */
export const POOL_REACH = 2.6;
/**
 * A lamp's light on level ground, 1 straight under the head: `q` is the distance from there over the head's height,
 * squared. Mostly the cosine cubed, with a wider share (a lamp's optics spread it along the street), to nothing at the reach.
 */
export const LAMP_FALL = /* glsl */ `
float lampFall( float q ) {
  float fade = max( 1.0 - q * q * ${(1 / POOL_REACH ** 4).toExponential(4)}, 0.0 );
  return ( 0.7 * pow( 1.0 + q, - 1.5 ) + 0.3 * pow( 1.0 + q * 0.25, - 1.5 ) ) * fade * fade;
}
`;

const PARS = /* glsl */ `
uniform vec4 lampSpots[ ${LONG} ];
#ifndef LAMP_FALL
#define LAMP_FALL
${LAMP_FALL}
#endif
`;

/**
 * For the pools (world/streetLights.ts): how much of a lamp (x, z under its head, and the head's height over the ground)
 * the materials light already, 0 to 1. `lampOn`: the strength all lamps have now, that the slots were filled with.
 */
export const LAMP_SHARE = /* glsl */ `
uniform vec4 lampSpots[ ${LONG} ];
uniform float lampOn;
float lampShare( vec3 lamp ) {
  if ( lampOn <= 0.0 || lamp.z <= 0.0 ) return 0.0;
  for ( int i = 0; i < ${SLOTS}; i ++ ) {
    vec4 spot = lampSpots[ i ];
    if ( spot.w <= 0.0 ) break;
    if ( abs( spot.x - lamp.x ) + abs( spot.z - lamp.y ) < 0.05 ) return clamp( spot.w / ( lampOn * lamp.z * lamp.z ), 0.0, 1.0 );
  }
  return 0.0;
}
`;
/**
 * GLSL: an array under `name` with no lamp in it, as long as the lamps' own, for a surface whose own light holds them already
 * (world/houseLight.ts). Made here, so that it grows along: two short, and none of those surfaces was drawn.
 */
export const noLamps = (name: string): string => `const vec4 ${name}[ ${LONG} ] = vec4[ ${LONG} ]( ${Array(LONG).fill('vec4( 0.0 )').join(', ')} );`;
/** The slots as a uniform, for LAMP_SHARE */
export const lampSpots = { value: spots };

/**
 * Added to the sky's light (`irradiance`) where three.js has worked it out: light from the lamps, in their colour.
 * `lampSpots[i].w` is the lamp's strength: the light on the ground straight under its head, times its height squared.
 */
const LIGHT = (lamp: THREE.Color) => /* glsl */ `
#if defined( RE_IndirectDiffuse )
  if ( lampSpots[ 0 ].w > 0.0 ) {
    // In the world: the view's turn undone (a vector times the matrix is the transposed matrix times it).
    vec3 lampNormal = geometryNormal * mat3( viewMatrix );
    float lampSide = 1.0 - smoothstep( 0.82, 0.97, lampNormal.y ); // the rest faces up
    {
      vec3 lampAt = cameraPosition + geometryPosition * mat3( viewMatrix );
      float lampSum = 0.0;
      for ( int i = 0; i < ${SLOTS}; i ++ ) {
        vec4 lamp = lampSpots[ i ];
        if ( lamp.w <= 0.0 ) break; // the slots are filled from the first
        vec3 toLamp = lamp.xyz - lampAt;
        float d2 = dot( toLamp, toLamp );
        if ( d2 > ${(REACH * REACH).toFixed(1)} ) continue;
        vec3 dir = toLamp * inversesqrt( d2 );
        float r = d2 * ${(1 / (REACH * REACH)).toExponential(4)};
        float fade = 1.0 - r * r;
        float face = max( dot( lampNormal, dir ), 0.0 );
        lampSum += lampSide * lamp.w * face * clamp( dir.y * 2.0 + 0.3, 0.0, 1.0 ) * fade * fade / ( d2 + 1.0 );
        if ( lampSide < 1.0 && toLamp.y > 1.0 ) {
          float h2 = toLamp.y * toLamp.y;
          lampSum += ( 1.0 - lampSide ) * lamp.w / h2 * lampFall( d2 / h2 - 1.0 ) * min( face / dir.y, 1.6 );
        }
      }
      irradiance += vec3( ${lamp.r.toFixed(3)}, ${lamp.g.toFixed(3)}, ${lamp.b.toFixed(3)} ) * lampSum;
    }
  }
  if ( lampSpots[ ${SLOTS} ].w > 0.0 ) {
    // The pitch's floodlights, a mast at each corner: from all four sides at once, a little more from the nearer ones.
    vec4 pitch = lampSpots[ ${SLOTS + 1} ];
    vec3 at = cameraPosition + geometryPosition * mat3( viewMatrix ) - lampSpots[ ${SLOTS} ].xyz, side = geometryNormal * mat3( viewMatrix );
    vec2 on = vec2( dot( at.xz, pitch.xy ), at.z * pitch.x - at.x * pitch.y ) / pitch.zw, faces = vec2( dot( side.xz, pitch.xy ), side.z * pitch.x - side.x * pitch.y );
    float over = smoothstep( 0.02, 0.1, at.y ) * ( 1.0 - smoothstep( 4.0, 9.0, at.y ) ) * ( 1.0 - smoothstep( 1.0, 1.2, max( abs( on.x ), abs( on.y ) ) ) );
    over *= 1.0 - smoothstep( 0.88, 0.97, side.y ) * ( 1.0 - smoothstep( 0.4, 0.9, at.y ) ); // the ground beside it lies a little higher, and has the pool
    irradiance += vec3( 0.92, 0.96, 1.0 ) * lampSpots[ ${SLOTS} ].w * over * ( dot( abs( faces ) + 0.5 * faces * on, vec2( 0.85, 0.65 ) ) + 0.5 * max( side.y, 0.0 ) );
  }
#endif
`;

let patched = false;
/** The lamps' colour, for who works out their light on something more (world/snowPrints.ts). */
export const lampColour = new THREE.Color();

/** Put the lamps' light into every lit material of three.js; `lamp` their colour (linear). Once, before anything compiles. */
export function patchLampLight(lamp: THREE.Color): void {
  if (patched) return;
  patched = true;
  lampColour.copy(lamp);
  const end = THREE.ShaderChunk.lights_fragment_begin;
  if (!THREE.ShaderChunk.lights_pars_begin.includes('uniform vec3 ambientLightColor;') || !end.includes('vec3 irradiance =')) {
    console.warn('lampLight: three.js light chunks changed; the lamps light only the ground');
    return;
  }
  THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace('uniform vec3 ambientLightColor;', `uniform vec3 ambientLightColor;\n${PARS}`);
  THREE.ShaderChunk.lights_fragment_begin = `${end}\n${LIGHT(lamp)}`;
  for (const id of ['standard', 'physical', 'lambert', 'phong', 'toon'] as const) {
    const lib = THREE.ShaderLib[id];
    if (lib) lib.uniforms.lampSpots = { value: spots };
  }
}

/** A lamp's head and its strength (the light on the ground under it, times the head's height over it squared). */
export interface LampSpot {
  x: number;
  y: number;
  z: number;
  strength: number;
}

const near: { lamp: LampSpot; d: number }[] = [];

/** A model's own lamps (`ownLamps` in its extras: x, height, z and strength each), for StreetLights.addOwn. */
export const ownLamps = (model: THREE.Object3D): LampSpot[] =>
  ((model.userData.ownLamps as number[][] | undefined) ?? []).map(([x, y, z, strength]) => ({ x, y, z, strength }));

/**
 * Each frame: the `count` lamps nearest the eye (at most SLOTS) into the slots, faded in and out as they come and go,
 * all times `on` (0 by day, indoors, on Low and on phones: then the first slot is 0 and no pixel pays more than one test).
 */
export function setLampSpots(lamps: readonly LampSpot[], eye: THREE.Vector3, on: number, count = SLOTS): void {
  const k = Math.max(1, Math.min(SLOTS, count));
  near.length = 0;
  if (on > 0.001) {
    // The k + 1 nearest, kept in order (a few hundred lamps: a plain pass is quicker than any index).
    for (const lamp of lamps) {
      if (!lamp.strength) continue; // out: no slot for it
      const d = Math.hypot(lamp.x - eye.x, lamp.y - eye.y, lamp.z - eye.z);
      if (d > REACH + FADE) continue;
      if (near.length === k + 1 && d >= near[k].d) continue;
      let i = Math.min(near.length, k);
      if (near.length < k + 1) near.push({ lamp, d });
      while (i > 0 && near[i - 1].d > d) {
        near[i] = near[i - 1];
        i--;
      }
      near[i] = { lamp, d };
    }
  }
  const limit = near.length > k ? near[k].d : REACH + FADE;
  let n = 0;
  for (let i = 0; i < Math.min(near.length, k); i++) {
    const { lamp, d } = near[i];
    const w = Math.min(1, (limit - d) / FADE) * on * lamp.strength;
    if (w <= 0) continue;
    spots[n] = lamp.x;
    spots[n + 1] = lamp.y;
    spots[n + 2] = lamp.z;
    spots[n + 3] = w;
    n += 4;
  }
  spots.fill(0, n, SLOTS * 4);
}

/** A pitch with floodlights at its corners: its middle (y: the grass), the way it lies (a unit vector on the plan), and half its length and width (m). */
export interface Pitch {
  x: number;
  y: number;
  z: number;
  way: readonly [number, number];
  half: readonly [number, number];
}

/** Each frame: the floodlights' light on what stands on their pitch (0: out, far away, or on Low and phones). */
export function setFlood(p: Pitch, strength: number): void {
  spots.set([p.x, p.y, p.z, strength > 0.001 ? strength : 0, p.way[0], p.way[1], p.half[0], p.half[1]], SLOTS * 4);
}
