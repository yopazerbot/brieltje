import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { terrain, terrainTexture } from './terrain';
import { blockMaterial, surfaceMaterial } from './houseMeshes';
import type { GrassData } from './houseData';
import { bladeReach, GRASS_LOOK_GLSL, LAWN_AT_FRAGMENT, plotTone, slowTone } from './grassLook';
import { lawnClumps } from './lawnClumps';
import { mownStripes } from './mownLawn';
import { snowOn } from './snowCover';
import { EARTH, SOAKS, wetOn } from './wetGround';
import { compileDrawn, compileQuad } from './warmShaders';
import { groundNoise } from './groundNoise';
import { spruceShareGlsl } from './cardTrees';
import { DuskShade, FLAT } from './duskShade';
import { wallSun } from './wallSun';
import { skyGrid } from './skyLit';
import { wind } from './wind';
import { phone as PHONE } from '../device';

/**
 * Light on the ground of the whole neighbourhood, worked out once when the sky
 * has loaded and kept in one texture: the sun's shadow of every house, hedge
 * and tree (the real-time sun shadow only covers the house), a soft darkening
 * where walls meet the ground and under trees, and a slow variation in colour
 * that breaks up the repeating grass texture.
 *
 * It renders the static scene into depth only (from the sun, and from straight
 * above, once with everything and once with only what stands on the ground), and
 * the surfaces the grass reacts to into a cover image, combines them into the
 * ground texture in one pass, and throws the rest away. The grass and the road
 * then read that texture once per pixel: sunlight is dimmed by the shadow, sky
 * light by the darkening. Where the real-time shadow map reaches (world/sunShadow.ts:
 * round the house on Low, round the eye on Medium and up) the ground lets that map
 * decide the sun's shadow: a second image holds the contact band's share of the
 * sun's dimming alone, so the ground there takes the band from it, the shadow from
 * the map and only the core of the bake's own shadow (for what isn't in the map),
 * and the bake's soft shadow lies no halo round the map's sharp one. At dusk the low sun's long shadows are made
 * again for each bake in the background and blended in (world/duskShade.ts).
 *
 * Where walls, hedges, fences and sheds meet the ground a darker band lies round
 * their foot (contact shadow), wider the taller they are, so they stand on the
 * ground instead of on a hard line. It dims the sky light by up to four fifths and
 * the sunlight by up to half: real sunlight isn't dimmed there, but the eye reads
 * the band as weight, and on light paving in the sun a weaker band doesn't show.
 *
 * The fourth channel tells the grass what kind it is (see `apply`): 0.5 plain grass;
 * 0.6 to 1 the gardens that are mown in stripes (their stripes are drawn in, so the
 * dark stripe too is told from plain grass); under 0.5 the meadows (tools/crops.py)
 * and rough grass and weeds along the fields' edges, ditches, ponds and field
 * tracks, worked out from the cover image, with a ragged edge. Along paving the
 * grass is only a little longer (at most 0.45 of rough), not a rough strip.
 *
 * The village has a texture of its own (bakeVillage), made once its tiles are
 * in, and so has Molenhoek's far stretch. The ground materials read one of them,
 * the one round where you are (follow): one texture read per pixel, as before the
 * village came. Beyond it they read a coarse one of the whole map (bakeAll), so the
 * fields between the areas and the rest of the map seen from the air have it too.
 */

/**
 * Called with true before a bake and false after it: what casts the bake's shadows in place of something cut out
 * (the leaf-card trees: their smooth crowns, world/surroundings.ts), shown for the bake only.
 */
export const bakeStandIns = new Set<(on: boolean) => void>();

const HALF = 240; // metres from the centre to the edge of the shaded area
// Texels across the ground texture round the house: about 23 cm each, 46 cm on a phone (5 MB of graphics memory
// instead of 22; at a phone's resolution the gardens and the street look the same).
const SIZE = PHONE ? 1024 : 2048;

const COMBINE = /* glsl */ `
layout(location = 0) out highp vec4 gShade; // sun, sky, slow variation, the grass's kind
layout(location = 1) out highp vec4 gContact; // the contact band's dimming of the sun alone (r)
#define gl_FragColor gShade
uniform sampler2D sunDepth;
uniform sampler2D topDepth;
uniform sampler2D solidDepth; // from above too, only what stands on the ground (no crowns, trunks or posts)
uniform sampler2D cover; // r fields, g tracks and paths, b water, a gardens' stripes (0.5 to 1) and meadows (0.2, 0.35)
uniform mat4 sunMatrix;
uniform mat4 topMatrix;
uniform vec3 area; // centre x, centre z, half size
uniform float ground;
uniform float sunBias;
uniform vec2 topRange; // camera height, depth range
uniform sampler2D terrainMap; // the relief's heights (m)
uniform vec3 terrainArea; // its first point x, z, and the step
uniform vec2 terrainSize; // its number of points along x and z
uniform float sunTap; // metres between the sun's taps
uniform vec3 sunDir; // towards the sun
uniform float sunRange; // metres from the sun image's nearest depth to its furthest
uniform float crownBare; // how many leaves have fallen (world/wind.ts bare): 0.62 the end of November, 1 the winter
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec2 project(mat4 m, vec3 p, out float depth) {
  vec4 q = m * vec4(p, 1.0);
  depth = q.z * 0.5 + 0.5;
  return q.xy * 0.5 + 0.5;
}
float terrainAt(vec2 xz) {
  return texture2D(terrainMap, ((xz - terrainArea.xy) / terrainArea.z + 0.5) / terrainSize).r;
}
float heightAt(vec2 xz) {
  float d;
  vec2 uv = project(topMatrix, vec3(xz.x, 0.0, xz.y), d);
  return topRange.x - texture2D(topDepth, uv).r * topRange.y;
}
/** The cover image here (drawn from above like the heights, so it lies the other way up from vUv). */
vec4 coverAt(vec2 xz) {
  float d;
  return texture2D(cover, project(topMatrix, vec3(xz.x, 0.0, xz.y), d));
}
/** How high what stands on the ground stands above it here. */
float solidAt(vec2 xz) {
  float d;
  vec2 uv = project(topMatrix, vec3(xz.x, 0.0, xz.y), d);
  return topRange.x - texture2D(solidDepth, uv).r * topRange.y - ground - terrainAt(xz);
}
/**
 * How much sun comes through what blocks it at \`occ\`, if that is a tree's crown: high off the ground (a crown's
 * underside, not a hedge) and well above whatever stands solid there (a wall, a roof, which let nothing through).
 * At the end of November the broad-leaved crowns are half bare: about two fifths of the sun gets through them, more
 * where their branches leave gaps of a few metres and less where they close; a spruce's needles let through a tenth.
 * The Sparrenhof's wood is spruces, but for the broad-leaved trees right round the café (world/cardTrees.ts spruceShareGlsl).
 * In December the broad-leaved crowns are bare twigs: three quarters of the sun gets through (broadThrough).
 */
float broadThrough(float atEnd) {
  return crownBare <= 0.62 ? atEnd : mix(atEnd, 0.75, (crownBare - 0.62) / 0.38);
}
float crownLight(vec3 occ) {
  float high = occ.y - ground - terrainAt(occ.xz);
  if (high < 3.5 || high < solidAt(occ.xz) + 1.0) return 0.0;
  float spruce = ${spruceShareGlsl('occ.xz')};
  float gap = noise(occ.xz / 3.1) * 0.6 + noise(occ.xz / 1.3 + 7.0) * 0.4;
  return clamp(mix(broadThrough(0.42), 0.1, spruce) * (0.45 + 1.1 * gap), 0.0, 1.0);
}
/** The same for the sky: how much of it shows through what stands \`high\` metres over the ground at \`at\`, if a crown. */
float crownSky(vec2 at, float high) {
  if (high < 3.5 || high < solidAt(at) + 1.0) return 0.0;
  return mix(broadThrough(0.5), 0.22, ${spruceShareGlsl('at')});
}
void main() {
  vec2 xz = area.xy + (vUv * 2.0 - 1.0) * area.z;
  float base = ground + terrainAt(xz); // the ground here, on the relief

  // Sun: is anything between this spot and the sun? 25 taps for a soft edge (baked once, so they cost only
  // the bake), a little wider than the nine there were and a smooth fade instead of their steps. Each is a spot
  // of the ground of its own round this one (a tap beside it in the sun's image would see the ground covers,
  // the fields and the pavers, standing higher or lower on a slope, and shade them in a fine hatch).
  float d;
  float lit = 0.0;
  for (int x = -2; x <= 2; x++)
    for (int y = -2; y <= 2; y++) {
      vec2 tap = xz + vec2(x, y) * (sunTap * 0.6);
      vec3 at = vec3(tap.x, ground + terrainAt(tap) + 0.06, tap.y);
      vec2 uv = project(sunMatrix, at, d);
      float near = texture2D(sunDepth, uv).r;
      // In the shade: of a crown, some of the sun still comes through (what blocks it, up the sun's ray).
      lit += d - sunBias <= near ? 1.0 : crownLight(at + sunDir * (d - near) * sunRange);
    }
  lit /= 25.0;

  // Sky light: how much of the surroundings stands up around this spot (walls, hedges, crowns).
  float occ = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.785398;
    vec2 dir = vec2(cos(a), sin(a));
    for (int r = 1; r <= 3; r++) {
      float dist = float(r * r) * 0.5;
      vec2 q = xz + dir * dist;
      float h = heightAt(q) - ground - terrainAt(q);
      occ += clamp(h / (dist * 2.5), 0.0, 1.0) / float(r) * (1.0 - crownSky(q, h));
    }
  }
  float above = heightAt(xz) - base; // under a crown or an overhang
  float ao = 1.0 - 0.5 * clamp(occ / 14.0, 0.0, 1.0) - (above > 1.5 ? 0.25 * (1.0 - crownSky(xz, above)) : 0.0);

  // Contact: in each of 16 directions out to 2 m the nearest wall, hedge, fence or shed, weighed by how close it is
  // against a reach that grows with its height (80 cm for a low fence, 2.3 m for a house wall). Half the
  // directions blocked, as along a straight wall, is the full band; a corner is no darker than that.
  float contact = 1.0; // under the eaves (or inside, where no one sees the ground)
  if (solidAt(xz) < 0.25) {
    float sum = 0.0;
    for (int k = 0; k < 16; k++) {
      float a = float(k) * 0.392699 + 0.1;
      vec2 dir = vec2(cos(a), sin(a));
      float best = 0.0;
      for (int r = 0; r < 7; r++) {
        float dist = 0.1 + float(r) * 0.2 + float(r * r) * 0.02; // 0.1 to 2 m, close enough not to step over a hedge
        float h = solidAt(xz + dir * dist);
        float reach = 0.5 + 0.6 * clamp(h, 0.0, 3.0);
        best = max(best, clamp((h - 0.15) / 0.9, 0.0, 1.0) * max(1.0 - dist / reach, 0.0));
      }
      sum += best;
    }
    contact = clamp(sum / 16.0 * 2.4, 0.0, 1.0);
  }

  // The grass: how near the fields, field tracks and water are, in 12 directions out to 2.5 m.
  vec4 here = coverAt(xz);
  float nearField = 0.0, nearTrack = 0.0, nearWater = 0.0, nearOpen = 0.0;
  for (int k = 0; k < 12; k++) {
    float a = float(k) * 0.523599 + 0.26;
    vec2 dir = vec2(cos(a), sin(a));
    for (int r = 1; r <= 5; r++) {
      float dist = float(r) * 0.5;
      vec4 c = coverAt(xz + dir * dist);
      nearField = max(nearField, c.r * (1.0 - dist / 2.9));
      nearTrack = max(nearTrack, c.g * (1.0 - dist / 1.3));
      nearWater = max(nearWater, c.b * (1.0 - dist / 2.9));
      nearOpen = max(nearOpen, (1.0 - c.r) * (1.0 - dist / 1.6));
    }
  }
  // Where hard ground (a road, paving, a yard, a track: the cover's second channel) meets the open grass, each side
  // how near the other is, out to a metre: the grass grows rough along the edge, and the hard ground takes earth and
  // green there (HARD below). Only level ground counts as open: a wall's or a hedge's foot has the contact band.
  float hardHere = step(0.3, here.g) * (1.0 - step(0.5, here.r));
  float nearOther = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.785398 + 0.2;
    vec2 dir = vec2(cos(a), sin(a));
    for (int r = 0; r < 3; r++) {
      float dist = 0.22 + float(r) * 0.3;
      vec2 q = xz + dir * dist;
      float hardThere = step(0.3, coverAt(q).g);
      float level = step(heightAt(q) - ground - terrainAt(q), 0.08);
      nearOther = max(nearOther, (hardHere > 0.5 ? (1.0 - hardThere) * level : hardThere) * (1.0 - dist));
    }
  }
  // Rough: on a field, weeds at its edge; on the grass, the unmown margins of fields, the banks of ditches
  // and ponds, the strip down a field track. Ragged, in clumps of a metre or so.
  float ragged = noise(xz / 2.3) * 0.5 + noise(xz / 0.9) * 0.5;
  float wild = here.r > 0.5 ? nearOpen * 0.9 : max(max(nearField, nearWater), nearTrack * 0.85);
  wild = smoothstep(0.2, 0.75, wild + (ragged - 0.5) * 0.75);
  if (here.r < 0.5) wild = max(wild, 0.45 * smoothstep(0.3, 0.75, nearOther + (ragged - 0.5) * 0.45)); // the unmown fringe along paving: a little longer, never rough
  float lawn = step(0.45, here.a); // a garden mown in stripes: mown up to its edge
  float meadow = here.a > 0.05 && here.a < 0.45 ? here.a * 2.0 * (0.7 + 0.6 * noise(xz / 9.0)) * (1.0 - here.r) : 0.0;
  wild = max(wild * (1.0 - lawn), meadow);
  float grass = wild > 0.004 ? 0.5 - 0.5 * wild : 0.5 + lawn * (0.1 + 0.8 * (here.a - 0.5)); // a striped lawn 0.6 to 1
  if (hardHere > 0.5) grass = 0.5 - 0.5 * nearOther; // hard ground: how near the grass is, read as the rough grass is

  // Slow variation in colour, in patches of several metres.
  float macro = noise(xz / 23.0) * 0.6 + noise(xz / 7.0) * 0.4;
  gl_FragColor = vec4(lit * (1.0 - 0.5 * contact), ao * (1.0 - 0.36 * contact), macro, grass);
  gContact = vec4(1.0 - 0.5 * contact, 0.0, 0.0, 1.0);
}`;

/** Draws a surface into the cover image in one of its channels, added to what is there. */
function coverMaterial(rgb: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { coverRgb: { value: new THREE.Vector3(...rgb.split(',').map(Number)) } },
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 coverRgb; void main() { gl_FragColor = vec4(coverRgb, 0.0); }',
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** The gardens' stripes and the meadows into the cover image's fourth channel (a 1: a garden, its stripes worked out here). */
/** The cover image's colours, kept for every bake (a disposed material's shader is compiled anew the next time). */
/** A garden plot (m²) over which it is a paddock (rough grass, grazed), and over which it is plain grass, not a striped lawn. */
const PASTURE = 1500;
/** Whether (x, z) lies in the ring. */
function inRing(ring: [number, number][], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
const LAWN = 700;
const covers = { fields: coverMaterial('1.0, 0.0, 0.0'), tracks: coverMaterial('0.0, 1.0, 0.0'), roadEdges: coverMaterial('0.0, 0.45, 0.0'), streetEdges: coverMaterial('0.0, 0.62, 0.0'), water: coverMaterial('0.0, 0.0, 1.0') };

const grassCover = new THREE.ShaderMaterial({
  vertexShader: `attribute vec4 grass;
    varying vec4 vGrass;
    varying vec2 vXZ;
    void main() {
      vGrass = grass;
      vXZ = position.xz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `varying vec4 vGrass;
    varying vec2 vXZ;
    void main() {
      float a = vGrass.w;
      if (a > 0.9) a = 0.5 + 0.5 * smoothstep(-0.35, 0.35, sin(dot(vXZ, vec2(-vGrass.y, vGrass.x)) / vGrass.z * 3.14159));
      // A mown meadow: its swaths a little shorter and longer by turns, along the field.
      else if (vGrass.z > 0.0) a *= 0.92 + 0.16 * smoothstep(-0.5, 0.5, sin(dot(vXZ, vec2(-vGrass.y, vGrass.x)) / vGrass.z * 3.14159));
      gl_FragColor = vec4(0.0, 0.0, 0.0, a);
    }`,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneFactor,
  depthTest: false,
  depthWrite: false,
  side: THREE.DoubleSide,
});

/**
 * Each garden plot's own tone, laid over the finished shading: its third channel becomes `tone` times one and itself, so
 * the plot's tone leads and the slow variation is left faintly in it; the other channels and the second image stay as
 * they were (times one, plus nothing). No extra image, and nothing more per frame.
 */
const toneCover = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  vertexShader: `in float tone;
    out float vTone;
    void main() {
      vTone = tone;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      gl_Position.y = -gl_Position.y; // the shading's rows run south, the camera's image north
    }`,
  fragmentShader: `layout(location = 0) out highp vec4 oShade;
    layout(location = 1) out highp vec4 oContact;
    in float vTone;
    void main() {
      if (vTone < 0.0) discard;
      oShade = vec4(1.0, 1.0, vTone, 1.0);
      oContact = vec4(1.0);
    }`,
  blending: THREE.CustomBlending,
  blendSrc: THREE.ConstantColorFactor,
  blendColor: new THREE.Color(0, 0, 1),
  blendDst: THREE.SrcColorFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
  depthTest: false,
  depthWrite: false,
  side: THREE.DoubleSide,
});

/**
 * Hard ground (roads, pavements, drives, yards, squares) where it meets the grass and where the sky is hidden. A real
 * street's edge is never a clean line: earth washes onto the paving, then the grass itself creeps over it in ragged
 * tongues; along a wall's foot and under trees it stays damp and dark; and no stretch is one even colour. The bake's
 * fourth channel says how near the open grass is (under a half, as it marks rough grass), its second how much sky a
 * spot sees. One read of the small noise tile (world/groundNoise.ts) and a few sums; no geometry.
 */
const HARD = /* glsl */ `
          // A gutter (world/gutter.ts: its texture coordinate lies 2000 pictures on, three rows of stones up to the kerb): the
          // lowest line of the street, so the rain stands there first and longest, deepest against the kerb.
          float gsGutter = 0.0;
          #ifdef USE_MAP
          if (vMapUv.y > 1500.0) gsGutter = 0.75 * smoothstep(1.1, 2.7, (vMapUv.y - 2000.0) * 12.0);
          #endif
          float gsGrain = texture2D(groundGrain, vGroundXZ / 2.9).r;
          float gsCrumb = texture2D(groundGrain, vGroundXZ / 0.63 + 0.41).r; // tufts and crumbs of a hand's width
          float gsFleck = grassDetail > 1.5 ? texture2D(groundGrain, vGroundXZ.yx / 0.17 + 0.23).r : gsGrain; // and of a finger's (not on a phone)
          // Only where the fine texture is read: the whole map's coarse one smears an edge over metres.
          float gsNear = clamp(1.0 - gs.a * 2.0, 0.0, 1.0) * gsFine;
          float gsEarth = smoothstep(0.1, 0.6, gsNear + (gsGrain - 0.5) * 0.5 * step(0.02, gsNear));
          // The green comes in single tufts, more at the grass and fewer over the paving, never a sheet of one colour with an
          // outline: how near the grass is only says how much of the fine noise is under, a quarter of it at most.
          float gsReach = min((gsNear - 0.5) * 2.1, 0.24) + (gsGrain - 0.5) * 0.5;
          float gsGreen = smoothstep(0.0, 0.14, gsReach - 1.0 + 0.4 * gsCrumb + 0.76 * gsFleck);
          float gsDamp = (1.0 - smoothstep(0.35, 0.8, gs.g)) * (0.5 + 0.5 * gsGrain);
          diffuseColor.rgb *= 0.94 + 0.12 * gsGrain;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.7, 0.64, 0.54), gsEarth * 0.6);
          diffuseColor.rgb *= 1.0 - 0.3 * gsDamp;
          vec3 gsTuft = mix(vec3(0.05, 0.05, 0.024), vec3(0.075, 0.086, 0.036), gsFleck) * (0.6 + 0.8 * gsCrumb);
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          gsTuft /= max(vColor.rgb, vec3(0.12)); // the road's tint per corner comes over this: it turned the tufts black
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, gsTuft, gsGreen * 0.85);`;

/** Development only: ?nogrime leaves the hard ground clean, for comparing looks and cost. */
const NO_GRIME = import.meta.env.DEV && new URLSearchParams(location.search).has('nogrime');

const neutral = new THREE.DataTexture(new Uint8Array([255, 255, 128, 128]), 1, 1);
neutral.needsUpdate = true;

/**
 * The grass's detail: 2 all of it, 1 the stripes and the rough grass without the second read of the texture
 * (phones), 0 none (for comparing).
 */
export const grassDetail = { value: PHONE ? 1 : 2 };
/** The grass's winter, 0 to 1 (world/season.ts leafYear `dull`, set in main.ts): duller, darker and a little browner, the
 * ground's grass and the blades round the eye (world/grassTufts.ts) alike. */
export const grassWinter = { value: 0 };
/** Materials that lie in the cover image as the field tracks do, besides the gravel's (world/farmTracks.ts). */
export const alsoTracks = new Set<THREE.Material>();

/** Under this sine of its height (30 degrees) the ground's noon picture is made as the dusk ones are (render). */
const LOW_SUN = 0.5;
/** The share of the sky's light that a wall sends back to the ground at its foot, where the sky itself is hidden. */
const BOUNCE = 0.36;

/**
 * The sun's height as the weather has it (world/weather.ts), for the ground's dusk shadows (world/duskShade.ts): `low`
 * 0 at noon height to 1 at dusk's (and at night), `soon` while a dusk or a night is coming or showing, `dusk` the
 * direction the low pictures are made for: dusk's sun, or the night's moonlight while no dusk is near (world/weather.ts);
 * `duskSun` dusk's sun always (world/wallSun.ts works its pictures out once for it), `moon` 0 to 1 how far into the
 * night's moonlight (world/wallSun.ts reads its far shadows weaker then), `share` the sun's part of the light on open
 * ground (world/skyLight.ts).
 */
export const groundSun = { low: 0, soon: false, dusk: new THREE.Vector3(), duskSun: new THREE.Vector3(), moon: 0, share: 0 };

export class GroundShade {
  /**
   * For the ground materials: the texture and where it lies (centre x, centre z, half size), and the coarse
   * one of the whole map (bakeAll) for the ground beyond it.
   */
  readonly uniforms = {
    groundShade: { value: neutral as THREE.Texture },
    groundArea: { value: new THREE.Vector3() },
    groundShadeAll: { value: neutral as THREE.Texture },
    groundAreaAll: { value: new THREE.Vector3(1e7, 1e7, 1) },
    /** The contact band's share of the sun's dimming, for where the real-time shadow map takes over (r; 1: none) */
    groundContact: { value: neutral as THREE.Texture },
    groundContactAll: { value: neutral as THREE.Texture },
    /** How much of the sun's dimming at dusk to show (world/duskShade.ts: the contact image's second channel; 0: none) */
    groundDuskK: { value: 0 },
    groundDuskKAll: { value: 0 },
  };
  /** The grass's detail, to turn down or off (see grassDetail) */
  readonly grassDetail = grassDetail;
  private target: THREE.WebGLRenderTarget | null = null;
  private all: THREE.WebGLRenderTarget | null = null;
  /** The areas baked once the village is in (the village, Molenhoek's far stretch): texture, centre x, z and half size */
  private areas: { key: string; target: THREE.WebGLRenderTarget; area: THREE.Vector3 }[] = [];
  /**
   * The pass that puts a bake together, kept from one bake to the next: made and disposed each time, its large
   * shader was compiled anew for every bake, and the village's two and the whole map's stopped the game for a
   * third of a second each.
   */
  private combine: FullScreenQuad | null = null;
  private lastEye = new THREE.Vector3();
  private on = true;
  /** Which area is read: -1 the house's, else one of `areas` */
  private reading = -1;
  /** The gardens and meadows known so far, as one flat mesh for the cover image */
  private grass = { pos: [] as number[], attr: [] as number[], tone: [] as number[] };
  /** The dusk sun's shadow of each bake, made in the background when a dusk comes (world/duskShade.ts) */
  readonly dusk = new DuskShade();
  /** The village's houses' sun beyond the shadow maps, from each bake's heights (world/wallSun.ts) */
  readonly wallSun = wallSun;

  /** `live`: where the real-time shadow map lies now (world/sunShadow.ts uniforms), for the handover to it. */
  constructor(
    private center: THREE.Vector3,
    private live: { liveMatrix: { value: THREE.Matrix4 }; liveOn: { value: number } } = { liveMatrix: { value: new THREE.Matrix4() }, liveOn: { value: 0 } },
  ) {
    this.uniforms.groundArea.value.set(center.x, center.z, HALF);
  }

  /** The shadings with something laid over them (layOver) */
  private laid = new WeakSet<THREE.WebGLRenderTarget>();
  private layCamera = new THREE.OrthographicCamera();

  /**
   * `mesh` drawn over a finished shading that has not had it yet, one a call (world/snowTracks.ts: where wheels go in
   * the snow): its shader puts it where it lies by `area` (the middle x, z and half the size) and knows how wide a
   * texel is; its blending says which of the shading's channels it touches.
   */
  layOver(renderer: THREE.WebGLRenderer, mesh: THREE.Mesh): void {
    const all: [THREE.WebGLRenderTarget | null, number, number, number][] = [[this.target, this.center.x, this.center.z, HALF],
      ...this.areas.map(({ target, area }): [THREE.WebGLRenderTarget, number, number, number] => [target, area.x, area.y, area.z]), [this.all, ...this.uniforms.groundAreaAll.value.toArray()]];
    const next = all.find(([target]) => target && !this.laid.has(target));
    if (!next) return;
    const [target, x, z, half] = next;
    this.laid.add(target!);
    const { area, texel } = (mesh.material as THREE.ShaderMaterial).uniforms;
    area.value.set(x, z, half);
    texel.value = (2 * half) / target!.width;
    const [before, autoClear] = [renderer.getRenderTarget(), renderer.autoClear];
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(mesh, this.layCamera); // its smaller sizes made again after it
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }

  /** Off: plain ground again (for comparing). */
  set enabled(on: boolean) {
    this.on = on;
    this.pick();
  }

  /** Read the texture of the area whose middle is nearest the eye: the house's, the village's or the far stretch's. */
  follow(eye: THREE.Vector3): void {
    this.lastEye.copy(eye);
    this.duskStep();
    wallSun.follow(eye, groundSun.low, groundSun.duskSun, groundSun.moon);
    skyGrid?.follow(eye, groundSun.share, groundSun.low, groundSun.duskSun);
    let best = -1;
    let bestD = Math.hypot(eye.x - this.center.x, eye.z - this.center.z);
    this.areas.forEach(({ area }, i) => {
      const d = Math.hypot(eye.x - area.x, eye.z - area.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best !== this.reading) {
      this.reading = best;
      this.pick();
    }
  }

  /** The dusk pictures: one made a little further, and the ones read now blended in as far as the sun is down. */
  private duskStep(): void {
    // Thrown away long after a dusk: the bakes' own contact images back in their place.
    if (this.dusk.step(groundSun.soon || groundSun.low > 0, groundSun.dusk, [this.fineTarget(), this.all])) this.pick();
    else this.duskUniforms();
  }

  private fineTarget(): THREE.WebGLRenderTarget | null {
    return this.reading >= 0 ? this.areas[this.reading]?.target ?? null : this.target;
  }

  /**
   * A dusk picture once made takes the place of its bake's contact image (the same band in its first channel, the
   * dusk sun's dimming in its second), and how much of it shows.
   */
  private duskUniforms(): void {
    if (!this.on) return;
    const fine = this.fineTarget();
    const [t, k] = this.dusk.read(fine, groundSun.low);
    const [ta, ka] = this.dusk.read(this.all, groundSun.low);
    if (fine && t) this.uniforms.groundContact.value = t;
    if (this.all && ta) this.uniforms.groundContactAll.value = ta;
    this.uniforms.groundDuskK.value = t ? k : 0;
    this.uniforms.groundDuskKAll.value = ta ? ka : 0;
  }

  /** What the bake into `target` was made of, for its dusk picture. */
  private duskSource(target: THREE.WebGLRenderTarget, renderer: THREE.WebGLRenderer, scene: THREE.Scene, casters: THREE.Object3D[], ground: number,
    centre: THREE.Vector3, half: number, size: number): void {
    this.dusk.add(target, { renderer, scene, casters: [...casters], ground, centre: centre.clone(), half, size, contact: target.textures[1], standIns: bakeStandIns });
  }

  private pick(): void {
    const a = this.reading >= 0 ? this.areas[this.reading] : null;
    const t = a ? a.target : this.target;
    this.uniforms.groundShade.value = this.on && t ? t.texture : neutral;
    this.uniforms.groundShadeAll.value = this.on && this.all ? this.all.texture : neutral;
    this.uniforms.groundContact.value = this.on && t ? t.textures[1] : neutral;
    this.uniforms.groundContactAll.value = this.on && this.all ? this.all.textures[1] : neutral;
    if (a) this.uniforms.groundArea.value.copy(a.area);
    else this.uniforms.groundArea.value.set(this.center.x, this.center.z, HALF);
    this.uniforms.groundDuskK.value = this.uniforms.groundDuskKAll.value = 0;
    this.duskUniforms();
  }

  /**
   * Gardens and meadows for the bakes to come (the ring's at the start, the village's with it). `gardens`: the back
   * gardens made up behind the houses (world/backGardens.ts), mown lawns too where they lie in no small plot of the data.
   */
  addGrass(data?: GrassData, gardens: [number, number][][] = []): void {
    if (!data) return;
    let tone = 0.5;
    /** A plot's own tone by its first corner, the same on every visit. */
    const toneOf = (ring: [number, number][]) => 0.1 + 0.5 * (Math.abs(Math.sin(Math.round(ring[0][0]) * 12.9898 + Math.round(ring[0][1]) * 78.233) * 43758.5453) % 1);
    const small: [number, number][][] = [];
    const put = (rings: [number, number][][], g: [number, number, number, number]) => {
      const contour = rings[0].map(([x, z]) => new THREE.Vector2(x, z));
      const holes = rings.slice(1).map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
      const all = [...contour, ...holes.flat()];
      for (const face of THREE.ShapeUtils.triangulateShape(contour, holes)) {
        for (const k of face) {
          this.grass.pos.push(all[k].x, 0, all[k].y);
          this.grass.attr.push(...g);
          this.grass.tone.push(tone);
        }
      }
    };
    // A plot with a house is a garden in the data, the whole plot: a big one is mostly the paddock or pasture behind
    // the house, grazed or cut for hay, and only a small one is a lawn mown in stripes. At the start of winter even
    // those stripes have grown out to a faint trace (the shading's GRASS below).
    for (const l of data.lawns) {
      const ring = l.p[0];
      let area = 0;
      ring.forEach(([x0, z0], i) => {
        const [x1, z1] = ring[(i + 1) % ring.length];
        area += x0 * z1 - x1 * z0;
      });
      area = Math.abs(area) / 2;
      const a = (l.a * Math.PI) / 180;
      tone = toneOf(ring);
      if (area > PASTURE) {
        // The cover image adds what overlaps: in a meadow of the crop data the meadow says what grows there.
        const [mx, mz] = ring.reduce(([sx, sz], [x, z]) => [sx + x / ring.length, sz + z / ring.length], [0, 0]);
        if (!data.meadows.some((m) => inRing(m.p[0], mx, mz))) put(l.p, [0, 0, 0, 0.3]);
      }
      else if (area > LAWN) put(l.p, [0, 0, 0, 0.5]);
      else put(l.p, [Math.cos(a), Math.sin(a), l.w, 1]);
      if (area <= PASTURE) small.push(ring);
    }
    for (const ring of gardens) {
      const [mx, mz] = ring.reduce(([sx, sz], [x, z]) => [sx + x / ring.length, sz + z / ring.length], [0, 0]);
      if (small.some((r) => inRing(r, mx, mz))) continue; // its plot's lawn already
      tone = toneOf(ring);
      put([ring], [0, 0, 0, 0.5]);
    }
    // Each meadow its own length of grass (grazed short or left longer: a shade of its own from far off), by a number
    // from its middle (the same on every visit); a third still shows the swaths of the last cut, 3 m along its longest side.
    for (const m of data.meadows) {
      tone = toneOf(m.p[0]); // told apart from its neighbours from the air, as the gardens are
      if (m.k === 'fallow') {
        put(m.p, [0, 0, 0, 0.35]);
        continue;
      }
      const ring = m.p[0];
      let cx = 0;
      let cz = 0;
      let best = 0;
      let dir: [number, number] = [1, 0];
      ring.forEach(([x0, z0], i) => {
        const [x1, z1] = ring[(i + 1) % ring.length];
        const len = Math.hypot(x1 - x0, z1 - z0);
        cx += x0 / ring.length;
        cz += z0 / ring.length;
        if (len > best) [best, dir] = [len, [(x1 - x0) / len, (z1 - z0) / len]];
      });
      const h = Math.abs(Math.sin(Math.round(cx / 10) * 12.9898 + Math.round(cz / 10) * 78.233) * 43758.5453) % 1;
      const mown = (h * 7.31) % 1 < 0.35; // the swaths of the last cut still show on a third, grown out on the rest
      put(m.p, [dir[0], dir[1], mown ? 3 : 0, 0.15 + 0.1 * h]);
    }
  }

  /**
   * Make a ground material (grass, road) read the shading. `sheen` scales the sky's
   * reflection: grass seen towards the sun otherwise turns pale like sand. `grass`: the
   * lawn itself, which also draws its kind (the texture's fourth channel): mown stripes in
   * the gardens, rough grass along fields, ditches and tracks, the meadows a little rougher. `hard`: a road, paving
   * or a yard, which takes earth and green where it meets the grass and stays damp where the sky is hidden (HARD).
   * `loose`: gravel, without the sun's shine, which soaks the rain up (world/wetGround.ts SOAKS). `earth`: a field's or a bed's soil.
   */
  apply(material: THREE.MeshStandardMaterial, sheen = 1, grass = false, hard = false, loose = false, earth = false): void {
    if (NO_GRIME) hard = false;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, this.live);
      shader.uniforms.grassDetail = grassDetail;
      shader.uniforms.grassWinter = grassWinter;
      if (hard) shader.uniforms.groundGrain = { value: groundNoise() };
      shader.uniforms.gsLoose = { value: loose ? 1 : 0 };
      if (grass && !PHONE) Object.assign(shader.uniforms, { lawnClumps: { value: lawnClumps() }, bladeNear: bladeReach.near, bladeFar: bladeReach.far });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec3 groundArea;\nuniform vec3 groundAreaAll;\nuniform mat4 liveMatrix;\nvarying vec2 vGroundUv;\nvarying vec2 vGroundUvAll;\nvarying vec3 vGroundLive;' + (hard || grass ? '\nvarying vec2 vGroundXZ;' : ''))
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec3 gsWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vec2 gsXZ = gsWorld.xz;
          vGroundUv = (gsXZ - groundArea.xy) / groundArea.z * 0.5 + 0.5;
          vGroundUvAll = (gsXZ - groundAreaAll.xy) / groundAreaAll.z * 0.5 + 0.5;
          vGroundLive = (liveMatrix * vec4(gsWorld, 1.0)).xyz; // in the real-time shadow map: -1 to 1 inside
          ${hard || grass ? 'vGroundXZ = gsXZ;' : ''}`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float gsLoose;\nuniform sampler2D groundShade;\nuniform sampler2D groundShadeAll;\nuniform float groundDuskK;\nuniform float groundDuskKAll;\nuniform sampler2D groundContact;\nuniform sampler2D groundContactAll;\nuniform float liveOn;\nuniform float grassDetail;\nuniform float grassWinter;\nvarying vec2 vGroundUv;\nvarying vec2 vGroundUvAll;\nvarying vec3 vGroundLive;' + (hard ? '\nuniform sampler2D groundGrain;\nvarying vec2 vGroundXZ;' : grass ? `\nvarying vec2 vGroundXZ;\nuniform float bladeNear;\nuniform float bladeFar;\n${PHONE ? '' : LAWN_AT_FRAGMENT}\n${GRASS_LOOK_GLSL}` : ''),
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          // The fine texture round where you are, handing over to the whole map's near its edge.
          vec2 gsEdge = abs(vGroundUv - 0.5);
          float gsFine = smoothstep(0.5, 0.46, max(gsEdge.x, gsEdge.y));
          vec4 gs = vec4(1.0, 1.0, 0.5, 0.5);
          if (gsFine < 1.0) {
            vec2 gsAll = abs(vGroundUvAll - 0.5);
            if (max(gsAll.x, gsAll.y) < 0.5) {
              gs = texture2D(groundShadeAll, vGroundUvAll);
              if (groundDuskKAll > 0.0) gs.r = mix(gs.r, texture2D(groundContactAll, vGroundUvAll).g, groundDuskKAll);
            }
          }
          if (gsFine > 0.0) {
            vec4 gsHere = texture2D(groundShade, vGroundUv);
            // At dusk the low sun's long shadows, as far as the sun is down (world/duskShade.ts).
            if (groundDuskK > 0.0) gsHere.r = mix(gsHere.r, texture2D(groundContact, vGroundUv).g, groundDuskK);
            gs = mix(gs, gsHere, gsFine);
          }
          diffuseColor.rgb *= mix(0.86, 1.1, gs.b);
          ${grass ? GRASS : hard ? HARD : ''}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          grass && !PHONE
            ? `#include <normal_fragment_maps>
          // A low sun lights one side of each clump and leaves the other in its shade.
          normal = normalize(normal - mat3(viewMatrix) * vec3(gsLawn.z, 0.0, gsLawn.w) * 0.11);`
            : hard || loose ? `#include <normal_fragment_maps>\n${SMALL_STONES}${LOOSE_STONES}` : '#include <normal_fragment_maps>',
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // The sun: where the real-time shadow map reaches, its shadow (already in the light), the contact band
          // from the second image, and of the bake's own shadow only its core: the trunks, the woods' simple
          // crowns and the like aren't in the map, and the core of their shadow stays, while the bake's soft
          // edge round what the map has (its halo) goes. Handing back to the bake over the map's outer edge.
          float gsSun = gs.r;
          if (liveOn > 0.5) {
            vec3 gsLive = abs(vGroundLive);
            float gsMap = 1.0 - smoothstep(0.82, 0.96, max(max(gsLive.x, gsLive.y), gsLive.z));
            if (gsMap > 0.0) {
              float gsBand = 1.0;
              vec2 gsAllEdge = abs(vGroundUvAll - 0.5);
              if (gsFine < 1.0 && max(gsAllEdge.x, gsAllEdge.y) < 0.5) gsBand = texture2D(groundContactAll, vGroundUvAll).r;
              if (gsFine > 0.0) gsBand = mix(gsBand, texture2D(groundContact, vGroundUv).r, gsFine);
              float gsLit = clamp(gs.r / max(gsBand, 0.5), 0.0, 1.0); // the bake's shadow without the band
              gsSun = mix(gs.r, gsBand * smoothstep(0.0, 0.4, gsLit), gsMap);
            }
          }
          reflectedLight.directDiffuse *= gsSun;
          reflectedLight.directSpecular *= gsSun;
          ${grass ? `// Dry grass is no smooth sheet: its blades stand in each other's way, so a low sun leaves no milky sheen on a
          // meadow towards it. Some of its light comes through them instead, yellow-green (as the blades': grassTufts.ts).
          reflectedLight.directSpecular *= mix(0.22, 1.0, max(wetK * 0.15, wetPuddle));
          #if NUM_DIR_LIGHTS > 0
          {
            float gsBack = max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction));
            reflectedLight.directDiffuse += gsBack * gsBack * gsBack * gsSun * 0.10 * directionalLights[0].color * BRDF_Lambert(material.diffuseContribution) * vec3(1.25, 1.3, 0.55);
          }
          #endif` : ''}
          // Where little of the sky is left (along a wall, under its contact band), the wall itself throws light on the
          // ground: without it the grass at a house's foot was black, and the house seemed to hover over a gap.
          float gsDeep = 1.0 - gs.g;
          reflectedLight.indirectDiffuse *= gs.g + ${BOUNCE.toFixed(2)} * gsDeep * gsDeep * gsDeep;
          // What the sky's light hides; not what a wet street mirrors (world/wetGround.ts: the mirror has it already).
          reflectedLight.indirectSpecular *= mix(gs.g * ${(grass ? 0.6 * sheen : sheen).toFixed(2)}, 1.0, wetMirrorW);`,
        );
      // Snow (world/snowCover.ts): less where the sky is hidden (along walls, under trees), roads a little greyer.
      snowOn(shader, '0.4 + 0.6 * smoothstep(0.3, 0.7, gs.g)', grass ? 1 : 0.92, false, hard ? 'clamp(gs.a * 2.0 - 1.0, 0.0, 1.0)' : '');
      // Wet in the rain (world/wetGround.ts), most in the hollows (the slow variation's light patches stand for them).
      // Lawns darken a little, shine a little and hold only the odd puddle.
      // Rain sinks into gravel: darker, hardly a puddle, no mirror.
      wetOn(shader, { hollow: `(gs.b - 0.5) * 0.3${hard ? ' + gsGutter' : ''}`, ...(grass ? { dark: 0.8, pools: 0.35, gloss: 0.12, mirror: 0.06 } : loose ? SOAKS : earth ? EARTH : {}) });
    };
    if (grass) material.customProgramCacheKey = () => 'groundShade|grass';
    else if (hard || loose || earth) material.customProgramCacheKey = () => `groundShade${hard ? '|hard' : loose ? '|loose' : ''}${earth ? '|earth' : ''}`;
    material.needsUpdate = true;
  }

  /**
   * Work it out round the house: `casters` are the groups whose meshes throw shadows (glass and
   * cut-out fences don't); everything else in the scene is hidden meanwhile.
   */
  bake(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, casters: THREE.Object3D[], ground: number): void {
    if (this.target) this.dusk.forget(this.target);
    this.target?.dispose();
    this.target = this.render(renderer, scene, sun, casters, ground, this.center, HALF, SIZE);
    this.duskSource(this.target, renderer, scene, casters, ground, this.center, HALF, SIZE);
    this.pick();
  }

  /**
   * The same for the village, or another area (`key`; baked again, it replaces the one of that key): `half`
   * metres round `centre`, `size` texels across (2048, or 1024 on a phone: 5 MB of graphics memory instead of 22).
   */
  bakeVillage(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, casters: THREE.Object3D[], ground: number, centre: THREE.Vector3, half: number, size: number,
    key = 'village'): void {
    const old = this.areas.findIndex((a) => a.key === key);
    if (old >= 0) {
      const gone = this.areas.splice(old, 1)[0].target;
      this.dusk.forget(gone);
      gone.dispose();
    }
    const target = this.render(renderer, scene, sun, casters, ground, centre, half, size);
    this.duskSource(target, renderer, scene, casters, ground, centre, half, size);
    this.areas.push({ key, target, area: new THREE.Vector3(centre.x, centre.z, half) });
    this.reading = -2; // pick() again whichever area it was
    this.follow(this.lastEye);
  }

  /**
   * The whole map once more, coarse (a metre a texel, two on a phone), for the ground beyond the fine areas:
   * the fields between the ring round the house and the village, from the air the rest of the map.
   */
  bakeAll(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, casters: THREE.Object3D[], ground: number, size: number): void {
    const x1 = terrain.x0 + (terrain.nx - 1) * terrain.step;
    const z1 = terrain.z0 + (terrain.nz - 1) * terrain.step;
    const centre = new THREE.Vector3((terrain.x0 + x1) / 2, 0, (terrain.z0 + z1) / 2);
    centre.y = ground + terrain.height(centre.x, centre.z);
    const half = Math.max(x1 - terrain.x0, z1 - terrain.z0) / 2 + 8;
    if (this.all) this.dusk.forget(this.all);
    this.all?.dispose();
    this.all = this.render(renderer, scene, sun, casters, ground, centre, half, size);
    this.duskSource(this.all, renderer, scene, casters, ground, centre, half, size);
    this.uniforms.groundAreaAll.value.set(centre.x, centre.z, half);
    this.pick();
  }

  /**
   * Whether the whole map's bake is really there, asked of the graphics chip without waiting for it. Under a heavy load
   * a chip can drop that one very large draw call without an error (seen in the software renderer, one start in ten): the
   * image is then only cleared, and all grass beyond the fine areas pitch black. A real one never is: some sky light
   * always gets through (COMBINE). True when it can't be told.
   */
  async allThere(renderer: THREE.WebGLRenderer): Promise<boolean> {
    const all = this.all;
    if (!all) return true;
    const px = new Uint8Array(4);
    const read = renderer.readRenderTargetPixelsAsync(all, all.width >> 1, all.height >> 1, 1, 1, px).then(() => true, () => false);
    const told = await Promise.race([read, new Promise<boolean>((r) => setTimeout(() => r(false), 5000))]);
    return !told || px[0] + px[1] + px[2] > 0;
  }

  /**
   * A bake's shaders compiled ahead, in the background where the browser can (world/warmShaders.ts): the same steps
   * as a bake of these casters with nothing drawn. Made at the bake itself, they held the loading up for about half a
   * second (the depth images' shaders for each kind of mesh, the cover image's and the pass that puts it together).
   */
  warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, casters: THREE.Object3D[], ground: number): void {
    this.render(renderer, scene, sun, casters, ground, this.center, HALF, SIZE, true);
  }

  private render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, casters: THREE.Object3D[], ground: number,
    center: THREE.Vector3, half: number, size: number): THREE.WebGLRenderTarget;
  private render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, casters: THREE.Object3D[], ground: number,
    center: THREE.Vector3, half: number, size: number, dry: true): null;
  private render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, casters: THREE.Object3D[], ground: number,
    center: THREE.Vector3, half: number, size: number, dry = false): THREE.WebGLRenderTarget | null {
    // Dry: every step but the drawing, each draw's shaders compiled instead.
    const draw = dry ? (s: THREE.Object3D, c: THREE.Camera) => compileDrawn(renderer, s, c) : (s: THREE.Object3D, c: THREE.Camera) => renderer.render(s, c);
    const depth = size; // texels across the depth images
    const keep = new Map<THREE.Object3D, boolean>();
    const hide = (o: THREE.Object3D, v: boolean) => {
      if (!keep.has(o)) keep.set(o, o.visible); // remember how it was before the first change
      o.visible = v;
    };
    for (const f of bakeStandIns) f(true);
    for (const o of scene.children) hide(o, false);
    const shown: THREE.Mesh[] = [];
    for (const root of casters) {
      for (let p: THREE.Object3D | null = root; p && p !== scene; p = p.parent) hide(p, true);
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const m = o.material as THREE.Material;
        const solid = !(m.transparent || m.alphaTest > 0 || o.userData.glassIndex !== undefined || m.userData?.noGroundShade);
        hide(o, solid);
        if (solid) shown.push(o);
      });
    }
    const background = scene.background;
    const fog = scene.fog;
    scene.background = null;
    scene.fog = null;
    scene.overrideMaterial = new THREE.MeshDepthMaterial();
    const depthTarget = () => new THREE.WebGLRenderTarget(depth, depth, { depthTexture: new THREE.DepthTexture(depth, depth, THREE.FloatType) });

    // From the sun, far enough out to see the whole area at a slant.
    const dir = (sun.userData.direction as THREE.Vector3 | undefined) ?? sun.position.clone().sub(sun.target.position).normalize();
    const r = half * 1.5;
    const away = Math.max(700, half * 1.6); // the whole map is wider than the sun camera's usual reach
    // A low sun (the day's, world/environment.ts: under 30 degrees from mid-October to late February) as the dusk
    // pictures have it (world/duskShade.ts): the image only as tall as the area seen at a slant, a bias of a texel and a
    // half of slope, and the flat covers (paving, roads, fields) drawing no shadow; else they shade themselves in hatches.
    const up = Math.max(0.05, dir.y);
    const low = up < LOW_SUN;
    const v = low ? Math.min(r, r * up + 25) : r;
    const sunCam = new THREE.OrthographicCamera(-r, r, v, -v, 1, away * 2);
    sunCam.position.copy(center).addScaledVector(dir, away);
    sunCam.lookAt(center);
    sunCam.updateMatrixWorld();
    const sunTarget = dry ? null : depthTarget();
    // From straight above, for the heights (60 m over the area's own ground, a church tower too).
    const topY = center.y + 60;
    const topCam = new THREE.OrthographicCamera(-half, half, half, -half, 0.5, 80);
    topCam.position.set(center.x, topY, center.z);
    topCam.up.set(0, 0, -1);
    topCam.lookAt(center.x, center.y, center.z);
    topCam.updateMatrixWorld();
    const topTarget = dry ? null : depthTarget();
    const solidTarget = dry ? null : depthTarget();

    const before = renderer.getRenderTarget();
    const flatMats = new Set<THREE.Material>([surfaceMaterial('paving', renderer)]);
    for (const name of ['field_soil', 'gravel', 'bed_soil', 'pave_light', 'pave_walk', 'pave_grey', 'road', 'rd_concrete', 'rd_asphalt', 'rd_tiles']) flatMats.add(blockMaterial(name, renderer).material);
    const flat = low ? shown.filter((o) => flatMats.has(o.material as THREE.Material) || FLAT.test(o.name)) : [];
    for (const [cam, target] of [[sunCam, sunTarget], [topCam, topTarget]] as const) {
      if (target) {
        renderer.setRenderTarget(target);
        renderer.clear();
      }
      const hideFlat = cam === sunCam && flat.length > 0;
      if (hideFlat) for (const o of flat) o.visible = false;
      draw(scene, cam);
      if (hideFlat) for (const o of flat) o.visible = true;
    }
    // Only what stands on the ground, for the contact shadow: the repeated shapes (tree crowns and trunks,
    // fence posts, lamps) are left out, so a crown doesn't darken a ring round its edge.
    const repeated = shown.filter((o) => o instanceof THREE.InstancedMesh);
    for (const o of repeated) o.visible = false;
    if (solidTarget) {
      renderer.setRenderTarget(solidTarget);
      renderer.clear();
    }
    draw(scene, topCam);
    for (const o of repeated) o.visible = true;
    scene.overrideMaterial = null;
    for (const f of bakeStandIns) f(false);

    // The cover image: the fields, the field tracks and paths, and the water, each in a channel of its own,
    // and the gardens and meadows in the fourth.
    const cover = dry ? null : new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    const fields = blockMaterial('field_soil', renderer).material;
    const tracks = blockMaterial('gravel', renderer).material;
    const asCover = new Map<THREE.Material, THREE.ShaderMaterial>([[fields, covers.fields], [tracks, covers.tracks]]);
    for (const m of alsoTracks) asCover.set(m, covers.tracks);
    // Reuse a gentler path margin for paved edges too. Grass grows unevenly beside roads and paving;
    // the existing lawn mask still keeps deliberately mown gardens neat. This is baked once.
    for (const name of ['pave_light', 'pave_walk', 'pave_grey']) asCover.set(blockMaterial(name, renderer).material, covers.roadEdges);
    // The streets' verges a little rougher than a garden path's edge: the mower passes them less often.
    for (const name of ['road', 'rd_concrete', 'rd_asphalt', 'rd_tiles']) asCover.set(blockMaterial(name, renderer).material, covers.streetEdges);
    asCover.set(surfaceMaterial('paving', renderer), covers.roadEdges); // the main house's own drive and paths
    const waterCover = covers.water;
    // Nothing else is drawn: whatever shares a group with the casters (the furniture in the house's) is hidden too.
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    const casting = new Set(shown);
    // A thing with levels of detail shows one of them itself as it is drawn, hidden or not: the houses came into this
    // picture in their own colours, each with a shader made for it alone.
    const levels: THREE.LOD[] = [];
    scene.traverse((o) => {
      if ((o as THREE.LOD).isLOD && (o as THREE.LOD).autoUpdate) levels.push(o as THREE.LOD);
      const mesh = o as THREE.Mesh;
      if (!(mesh.isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite)) return;
      // The ponds' and ditches' water (world/surroundings.ts, waterMesh) lies in the scene itself.
      const as = mesh.isMesh && casting.has(mesh) ? asCover.get(mesh.material as THREE.Material) : mesh.isMesh && o.name.endsWith(' water') ? waterCover : undefined;
      if (!as) return hide(o, false);
      for (let p: THREE.Object3D | null = o; p && p !== scene; p = p.parent) hide(p, true);
      swapped.push([mesh, mesh.material]);
      mesh.material = as;
    });
    const clearColor = renderer.getClearColor(new THREE.Color());
    const clearAlpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    renderer.setClearColor(0x000000, 0);
    if (cover) {
      renderer.setRenderTarget(cover);
      renderer.clear();
    }
    renderer.autoClear = false;
    for (const l of levels) l.autoUpdate = false;
    draw(scene, topCam);
    for (const l of levels) l.autoUpdate = true;
    let lawns: THREE.Mesh | null = null;
    if (this.grass.pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.grass.pos, 3));
      g.setAttribute('grass', new THREE.Float32BufferAttribute(this.grass.attr, 4));
      lawns = new THREE.Mesh(g, grassCover);
      lawns.position.y = center.y;
      lawns.frustumCulled = false;
      draw(lawns, topCam);
    }
    renderer.autoClear = autoClear;
    renderer.setClearColor(clearColor, clearAlpha);
    for (const [o, m] of swapped) o.material = m;
    scene.background = background;
    scene.fog = fog;
    for (const [o, v] of keep) o.visible = v;
    if (dry) {
      lawns?.geometry.dispose();
      compileQuad(renderer, this.combiner());
      wallSun.warm(renderer);
      skyGrid?.warm(renderer);
      return null;
    }

    const vp = (c: THREE.Camera) => new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);

    // Two images in one pass: the shading, and the contact band's dimming of the sun alone (one channel).
    const out = new THREE.WebGLRenderTarget(size, size, { count: 2, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    out.textures[1].format = THREE.RedFormat;
    const relief = terrainTexture();
    const uniforms = {
      sunDepth: { value: sunTarget!.depthTexture },
      topDepth: { value: topTarget!.depthTexture },
      solidDepth: { value: solidTarget!.depthTexture },
      cover: { value: cover!.texture },
      sunMatrix: { value: vp(sunCam) },
      topMatrix: { value: vp(topCam) },
      area: { value: new THREE.Vector3(center.x, center.z, half) },
      ground: { value: ground },
      sunBias: {
        value: (low ? Math.max(0.35, (1.5 * ((2 * v) / depth) * Math.sqrt(1 - up * up)) / up) : Math.max(0.35, (2.5 * r) / depth)) / (sunCam.far - sunCam.near),
      }, // more where a texel is wide (the whole map's); a low sun's by its slope
      topRange: { value: new THREE.Vector2(topY - topCam.near, topCam.far - topCam.near) },
      terrainMap: { value: relief },
      terrainArea: { value: new THREE.Vector3(terrain.x0, terrain.z0, terrain.step) },
      terrainSize: { value: new THREE.Vector2(terrain.nx, terrain.nz) },
      sunTap: { value: (1.5 * 2 * r) / depth }, // a texel and a half of the sun's image, as before
      sunDir: { value: dir.clone() },
      sunRange: { value: sunCam.far - sunCam.near },
      crownBare: { value: wind.bare.value }, // the date's, set before the first bake (main.ts applyLeafYear)
    };
    const combine = this.combiner();
    Object.assign(combine.uniforms, uniforms);
    renderer.setRenderTarget(out);
    this.combine!.render(renderer);
    if (lawns && !PHONE) {
      lawns.geometry.setAttribute('tone', new THREE.Float32BufferAttribute(this.grass.tone, 1));
      lawns.material = toneCover;
      renderer.autoClear = false;
      renderer.render(lawns, topCam);
      renderer.autoClear = autoClear;
    }
    lawns?.geometry.dispose();
    renderer.setRenderTarget(before);
    wallSun.capture(renderer, topTarget!.depthTexture!, solidTarget!.depthTexture!, topCam, center, half, size, dir); // the heights, for the houses' sun
    skyGrid?.capture(renderer, { topDepth: topTarget!.depthTexture!, solidDepth: solidTarget!.depthTexture!, cover: cover!.texture, shade: out.textures[0] }, topCam, center, half, size, ground, dir); // and for the sky's light
    for (const t of [sunTarget!, topTarget!, solidTarget!, cover!]) t.dispose();
    relief.dispose();
    out.textures[0].anisotropy = out.textures[1].anisotropy = 4;
    return out;
  }

  /** The pass's material (made at the first bake or warm-up, kept): its uniforms are each bake's own. */
  private combiner(): THREE.ShaderMaterial {
    this.combine ??= new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: {},
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: COMBINE,
        glslVersion: THREE.GLSL3,
      }),
    );
    return this.combine.material as THREE.ShaderMaterial;
  }
}

/**
 * Pavers, setts and stones that are smaller than a pixel. Each pixel then picked one stone's slope to mirror the low sun with, so a
 * street rippled with bands and glints from some 20 m on, and they crawled as you walked. Their slopes average out to a flat but
 * rougher surface (as Toksvig's and LEAN mapping work it out; here by how much of the texture a pixel covers, the longer way across it).
 */
const SMALL_STONES = /* glsl */ `
          #ifdef USE_NORMALMAP_TANGENTSPACE
          {
            vec2 gsAlong = dFdx(vNormalMapUv), gsDown = dFdy(vNormalMapUv);
            float gsSmall = smoothstep(0.03, 0.17, sqrt(max(dot(gsAlong, gsAlong), dot(gsDown, gsDown))));
            normal = normalize(mix(normal, nonPerturbedNormal, 0.85 * gsSmall * (1.0 - wetPuddle)));
            roughnessFactor = mix(roughnessFactor, 1.0, 0.7 * gsSmall * (1.0 - max(wetK, wetPuddle))); // a wet street keeps its mirror (world/wetGround.ts)
          }
          #endif`;

/**
 * And loose ones: gravel is no smoother than this while it is dry. From some 6 m on the texture's smaller copies have its stones flat
 * already, long before they are smaller than a pixel, and the half polished sheet that left mirrored a low sun as white as snow.
 */
const LOOSE_STONES = /* glsl */ `
          if (gsLoose > 0.5) roughnessFactor = mix(max(roughnessFactor, 0.95), roughnessFactor, max(wetK, wetPuddle));`;

/**
 * The lawn's own part (after the texture and the slow variation): its kind from the shading's fourth
 * channel, 0.5 plain grass, 0.6 to 1 a garden mown in stripes (dark to light stripe), below 0.5 rough grass. The same texture once
 * more at 3.4 times the size breaks up its repeats and gives the rough grass its tussocks (not on phones).
 */
const GRASS = /* glsl */ `
vec4 gsLawn = vec4(0.5, 0.4, 0.0, 0.0); // how high and how dry the lawn stands here, and its clumps' slopes (world/grassLook.ts)
#ifdef USE_MAP
if (grassDetail > 0.0) {
  float gsWild = clamp(1.0 - gs.a * 2.0, 0.0, 1.0);
  float gsStripe = clamp((gs.a - 0.6) * 2.5, 0.0, 1.0);
  ${PHONE ? '' : `if (grassDetail > 1.5) {
    // Evener on a mown lawn, and further off, where a clump is a pixel or two: from the air a meadow is mottled, not dotted.
    float gsUneven = (1.0 - 0.62 * smoothstep(10.0, 60.0, length(vViewPosition))) * (1.0 - 0.4 * smoothstep(0.52, 0.6, gs.a));
    if (bladeNear <= 0.0) gsUneven *= 0.4; // Low has no blades standing on it: there the clumps alone read as blotches
    gsLawn = mix(vec4(0.56, 0.42, 0.0, 0.0), lawnAt(vGroundXZ), vec4(gsUneven, 0.5 + 0.5 * gsUneven, gsUneven, gsUneven));
    // The tile's wide read comes back every 22 m: from the air its dry patches stood in rows over a meadow. Further off
    // they fade, and two slow reads take over, 71 and 113 m wide and each turned its own way: whole corners of a meadow drier
    // or thicker than the next, with no edge to them.
    float gsFar = smoothstep(30.0, 90.0, length(vViewPosition));
    vec2 gsSlow = texture2D(lawnClumps, mat2(0.006828, -0.012316, 0.012316, 0.006828) * vGroundXZ + vec2(0.19, 0.83)).rg * 0.55
      + texture2D(lawnClumps, mat2(0.008126, 0.003617, -0.003617, 0.008126) * vGroundXZ + vec2(0.71, 0.27)).rg * 0.45;
    gsLawn.xy = mix(gsLawn.xy, vec2(0.56, 0.42) + (gsLawn.xy - vec2(0.56, 0.42)) * 0.3 + (gsSlow - vec2(0.53, 0.43)) * vec2(0.4, 0.9), gsFar);
    // Rough grass's tussocks run together sooner: from the air a paddock was a camouflage of light and dark blots a stride wide.
    gsLawn = mix(gsLawn, vec4(0.53, 0.42, 0.0, 0.0), 0.9 * smoothstep(0.1, 0.4, gsWild) * smoothstep(6.0, 34.0, length(vViewPosition)));
  }`}
  // Patches a little yellower or greener, with the slow variation.
  diffuseColor.rgb *= mix(vec3(1.06, 1.0, 0.78), vec3(0.95, 1.02, 1.1), ${slowTone('gs')});
  // Rough grass: drier and paler on the tussocks, dark between them.
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(0.5, 0.48, 0.36), vec3(1.3, 1.2, 0.77), smoothstep(0.25, 0.75, gsLawn.x)), gsWild);
  // A mown stripe: the blades laid the other way catch more light.
  diffuseColor.rgb *= vec3(1.0 + 0.07 * gsStripe, 1.0 + 0.06 * gsStripe, 1.0 + 0.04 * gsStripe)${PHONE ? '' : ` * ${mownStripes('vGroundXZ', 'gsStripe', 'grassWinter')}`}; // grown out since the last cut in autumn, but on one lawn (world/mownLawn.ts)
  // Its colour through the year, with its clumps and its dry patches on computers (world/grassLook.ts).
  diffuseColor.rgb = grassLook(diffuseColor.rgb, gsLawn, grassWinter, grassDetail - 1.0);
  diffuseColor.rgb *= ${plotTone('gs', 'length(vViewPosition)')};
  ${PHONE ? '' : `// Round the eye the blades stand on it (world/grassTufts.ts): between their feet it lies in their shade.
  if (bladeNear > 0.0) {
    float gsAway = length(vViewPosition);
    diffuseColor.rgb *= 1.0 - smoothstep(0.1, 0.4, gs.g) * (0.1 * (1.0 - smoothstep(bladeNear * 0.5, bladeNear, gsAway)) + 0.05 * (1.0 - smoothstep(bladeFar * 0.3, bladeFar * 0.9, gsAway)));
  }`}
}
#endif`;
