import * as THREE from 'three';
import layout from '../data/slim_brick.json';
import { followBrickDetail } from './brickSurface';

/**
 * The slim whitish brick with deep, open, dark joints (tools/slim_brick.py: the friends' house), close by. Its picture has
 * the bricks and their joints, flat; here the joints are cut 12 mm into the wall, as world/brickSurface.ts does for the
 * neighbours' brick, but for a wall without a pattern: which brick lies where comes from a small table the tool writes
 * with the picture (web/src/data/slim_brick.json). A pixel in a joint follows the eye's ray in and finds the joint's back
 * or the side of the brick next to it, and the sun lays the upper brick's shadow in it: seen along the wall the joints close,
 * and with the sun low over the wall every course casts its line.
 *
 * Every brick also takes a small shade of its own that never repeats (the picture does, every 2 m), and the wall varies
 * softly over metres: a few per cent, as one delivery of brick does. No streaks and no dirt: a new house.
 *
 * Medium and up, never on phones: fetched only there (main.ts gameTextures). Further off, where a joint is thinner than a
 * pixel or two, the picture alone draws the wall.
 */

const CELLS = layout.cells;
const COURSES = layout.courses.length;
const LONG: Record<string, number> = { a: 16, b: 12, c: 8 };

let table: THREE.DataTexture | null = null;
/** Per cell of the tile (a course a row, from the foot up): how far it lies in its brick, that brick's cells, a number of its own. */
function bricks(): THREE.DataTexture {
  if (table) return table;
  const d = new Uint8Array(CELLS * COURSES * 4);
  let n = 7;
  layout.courses.forEach((row, c) => {
    for (let a = 0; a < CELLS; a++) {
      const long = LONG[row[a]];
      if (!long) continue;
      n = (n * 16807) % 2147483647;
      for (let i = 0; i < long; i++) d.set([i, long, n & 255, 255], (c * CELLS + ((a + i) % CELLS)) * 4);
    }
  });
  table = new THREE.DataTexture(d, CELLS, COURSES, THREE.RGBAFormat, THREE.UnsignedByteType);
  table.minFilter = table.magFilter = THREE.NearestFilter;
  table.generateMipmaps = false;
  table.needsUpdate = true;
  return table;
}

const f = (x: number) => x.toFixed(5);
/** A cell and a course in metres; the joint's share of each. */
const CELL = layout.tile / CELLS;
const COURSE = layout.tile / COURSES;
const HEAD = layout.joint / CELL;
const BED = layout.joint / COURSE;
/** m: how deep the joints are */
const DEEP = 0.012;

const FUNCTIONS = /* glsl */ `
uniform sampler2D slimBricks;
float sbHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float sbNoise(vec2 p) {
  vec2 i = floor(p), g = fract(p);
  g = g * g * (3.0 - 2.0 * g);
  return mix(mix(sbHash(i), sbHash(i + vec2(1.0, 0.0)), g.x), mix(sbHash(i + vec2(0.0, 1.0)), sbHash(i + 1.0), g.x), g.y);
}
// The brick at u (cells along, courses up): x from its start and its length (cells), y up its course (0 to 1), its number.
vec4 sbAt(vec2 u) {
  vec2 c = floor(u);
  vec4 t = texelFetch(slimBricks, ivec2(mod(c, vec2(${CELLS}.0, ${COURSES}.0))), 0);
  return vec4(u.x - c.x + floor(t.r * 255.0 + 0.5), floor(t.g * 255.0 + 0.5), u.y - c.y, t.b);
}
// In a joint at u: how far along the way it goes the first brick is met (0 to 1), 1 when none is.
float sbMeet(vec2 u, vec2 go) {
  for (int i = 1; i <= 7; i ++) {
    float t = (float(i) - 0.5) / 7.0;
    vec4 b = sbAt(u + go * t);
    if (b.x < b.y - ${f(HEAD)} && b.z < ${f(1 - BED)}) return t;
  }
  return 1.0;
}`;

const SURFACE = /* glsl */ `
  {
    vec2 sbU = vMapUv * vec2(${CELLS}.0, ${COURSES}.0);
    vec2 sbPx = max(fwidth(sbU), vec2(1e-4));
    vec4 sbB = sbAt(sbU);
    // How much of the pixel is brick: a pixel's width over the edges of the two joints.
    float sbUp = min(sbB.z, ${f(1 - BED)} - sbB.z) / sbPx.y;
    float sbOn = min(sbB.x, sbB.y - ${f(HEAD)} - sbB.x) / sbPx.x;
    float sbBrick = clamp(min(sbUp, sbOn) + 0.5, 0.0, 1.0);
    float sbFine = max(sbPx.y, sbPx.x * 0.25);
    float sbNear = 1.0 - smoothstep(0.35, 0.9, sbFine);
    vec2 sbM = vMapUv * ${f(layout.tile)};
    // Each brick a shade of its own, by its place on the whole wall.
    vec2 sbCell = vec2(floor(sbU.x) - floor(sbB.x), floor(sbU.y));
    float sbA = sbHash(sbCell + 3.7), sbC = sbHash(sbCell + 71.3);
    vec3 sbTone = mix(vec3(0.945, 0.945, 0.95), vec3(1.05, 1.045, 1.035), sbA);
    sbTone *= mix(vec3(1.0), sbC > 0.5 ? vec3(1.012, 1.0, 0.975) : vec3(0.99, 1.0, 1.008), step(0.2, abs(sbC - 0.5)));
    sbTone *= 1.0 - 0.11 * step(0.94, fract(sbC * 7.31));
    diffuseColor.rgb *= mix(vec3(1.0), sbTone, sbNear * sbBrick);
    diffuseColor.rgb *= mix(0.965, 1.03, 0.6 * sbNoise(sbM * vec2(0.37, 0.5) + 5.1) + 0.4 * sbNoise(sbM * 1.3 + 17.0));
    // The joints cut in, where one is some pixels wide.
    float sbDeep = 1.0 - smoothstep(0.055, 0.13, sbPx.y);
    float sbJoint = 1.0 - sbBrick;
    if (sbDeep > 0.0 && sbJoint > 0.01) {
      vec3 sbSx = dFdx(-vViewPosition), sbSy = dFdy(-vViewPosition);
      vec2 sbTx = dFdx(sbU), sbTy = dFdy(sbU);
      vec3 sbN = normalize(cross(sbSx, sbSy));
      if (abs(sbTx.x * sbTy.y - sbTx.y * sbTy.x) > 1e-12) {
        // Cells along and courses up for each metre in the view's space.
        vec3 sbGx = cross(sbSy, sbN), sbGy = cross(sbN, sbSx);
        float sbArea = dot(sbSx, sbGx);
        vec3 sbAlong = (sbGx * sbTx.x + sbGy * sbTy.x) / sbArea;
        vec3 sbRise = (sbGx * sbTx.y + sbGy * sbTy.y) / sbArea;
        vec3 sbEye = normalize(vViewPosition);
        vec3 sbIn = -sbEye * (${f(DEEP)} / max(dot(sbEye, sbN), 0.12));
        vec2 sbGo = vec2(dot(sbIn, sbAlong), dot(sbIn, sbRise));
        float sbHit = sbMeet(sbU, sbGo);
        // Only where that side is wider than a pixel: a thinner one comes and goes along the edge as dashes.
        float sbSeen = max(abs(sbGo.x) / sbPx.x, abs(sbGo.y) / sbPx.y);
        sbHit = mix(1.0, sbHit, smoothstep(0.8, 1.8, sbSeen));
        float sbSide = 1.0 - smoothstep(0.9, 0.99, sbHit);
        vec2 sbTo = sbU + sbGo * min(sbHit + 0.22, 1.3);
        vec3 sbClay = diffuse * textureLod(map, sbTo / vec2(${CELLS}.0, ${COURSES}.0), 2.0).rgb;
        // Little of the sky reaches the back of a joint as deep as it is wide.
        float sbShade = mix(1.0, 0.45, sbHit);
        #if NUM_DIR_LIGHTS > 0
          vec3 sbSun = directionalLights[0].direction;
          float sbFacing = dot(sbSun, sbN);
          if (sbFacing > 0.02) {
            vec3 sbOut = sbSun * (${f(DEEP)} * sbHit / max(sbFacing, 0.12));
            float sbLit = sbMeet(sbU + sbGo * sbHit * 0.98, vec2(dot(sbOut, sbAlong), dot(sbOut, sbRise)));
            sbShade *= mix(1.0, 0.4, step(sbLit, 0.99) * smoothstep(0.02, 0.2, sbFacing));
          }
        #endif
        vec3 sbMortar = diffuseColor.rgb * 1.45; // the picture's own joint colour is the joint in the shade
        vec3 sbBack = mix(sbMortar, sbClay * 0.85, sbSide) * sbShade;
        diffuseColor.rgb = mix(diffuseColor.rgb, sbBack, sbDeep * sbJoint);
      }
    }
  }`;

const done = new WeakSet<THREE.Material>();

/** Cuts the joints into a wall's material (its picture `slim_brick`, its places in metres from a course's foot). Once a material. */
export function slimBrick(m: THREE.MeshStandardMaterial): void {
  if (done.has(m)) return;
  done.add(m);
  followBrickDetail(m); // BRICK_DETAIL with the presets, as the other brick walls
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.slimBricks = { value: bricks() };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `#ifdef BRICK_DETAIL\n${FUNCTIONS}\n#endif\nvoid main() {`)
      .replace('#include <alphamap_fragment>', `#if defined( USE_MAP ) && defined( BRICK_DETAIL )\n${SURFACE}\n#endif\n#include <alphamap_fragment>`);
  };
  m.customProgramCacheKey = () => `${key()}|slimBrick`;
  m.needsUpdate = true;
}
