import * as THREE from 'three';
import { mustReplace } from './shaderText';

/**
 * A wall of brick laid by hand, for a brick whose picture and bond come from a tool (tools/house_brick.py for the main
 * house, tools/moulded_brick.py for the friends' house on Molenhoek). Each brick of the wall takes its look from another one
 * of the picture, any of the same length, so no two metres of wall are alike while every joint stays where it is. Close by
 * the joints are as deep as the bond says: a pixel in one follows the eye's ray in and meets the mortar at the back or the
 * side of the next brick, and the sun leaves the shadow of the brick's edge in it, as in world/brickSurface.ts for the
 * neighbours' brick. Over metres the wall is a breath lighter and darker, as the pallets it came on were. No geometry; two
 * texture reads a pixel, as before, and a few more in the joints near by. Medium and up, not on phones.
 *
 * `onEnd`: bricks standing on their ends too (a soldier course over a window, the row at a wall's foot). They lie in the
 * same material and mesh: a face whose texture places run along the bricks from ON_END tiles on is a row of whole bricks
 * side by side, one from twice that a row of half ones; from there on up the brick, and along the row a course a brick.
 */
export interface Bond {
  tile: number;
  courses: number;
  slots: number;
  joint: number;
  deep: number;
  starts: number[];
  shifts: number[];
}

/** How many tiles of the picture along the rows of bricks on end begin (tools/shell_kit.py has it too). */
export const ON_END = 66;

const glf = (v: number, n = 4) => v.toFixed(n);

/** The program's two parts: its functions, and what takes the place of three's `map_fragment` (it leaves `hbAt`, `hbDx`, `hbDy` for the relief). */
export function laidGlsl(bond: Bond, standing = false): { functions: string; map: string } {
  const { slots, courses, starts, shifts, joint, deep, tile } = bond;
  /** A course's bond in one number: where its bricks start, a bit for each half brick of the grid, and above those the places of two of its half bricks. */
  const withHalves: number[] = [];
  const packed = starts.map((bits, r) => {
    const heads: number[] = [];
    for (let s = 0; s < slots; s++) if ((bits >> s) & 1 && (bits >> ((s + 1) % slots)) & 1) heads.push(s);
    if (heads.length) withHalves.push(r);
    return bits | (heads[0] << slots) | (heads[heads.length - 1] << (slots + 5));
  });
  const halfX = glf(joint / 2 / (tile / slots));
  const halfY = glf(joint / 2 / (tile / courses));
  // Where some courses have no half bricks, a half brick looks only at those that have.
  const n = withHalves.length;
  const some = n === courses ? '' : `\nconst int hbHalves[${n}] = int[${n}](${withHalves.join(', ')});`;
  const halves = n === courses ? '' : `{ r = hbHalves[int(hbHash(cell) * ${glf(n - 0.001, 3)})]; bits = hbBond[r]; `;
  const end = glf(ON_END * slots, 1);
  const onEnd = standing
    ? `\n  if (p.x > ${glf((ON_END * slots) / 2, 1)}) { float one = step(${glf(ON_END * slots * 1.5, 1)}, p.x), foot = ${end} * (1.0 + one); return vec3(foot, 2.0 - one, p.x - foot); } // on end`
    : '';
  const functions = /* glsl */ `
const int hbBond[${courses}] = int[${courses}](${packed.join(', ')});${some}
const float hbShift[${courses}] = float[${courses}](${shifts.map((s) => glf(s, 3)).join(', ')});
const vec2 HB_JOINT = vec2(${halfX}, ${halfY}); // half a joint: in half bricks along, in courses up
float hbHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float hbNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hbHash(i), hbHash(i + vec2(1.0, 0.0)), f.x), mix(hbHash(i + vec2(0.0, 1.0)), hbHash(i + 1.0), f.x), f.y);
}
int hbNext(int k) { return k == ${slots - 1} ? 0 : k + 1; }
int hbLast(int k) { return k == 0 ? ${slots - 1} : k - 1; }
// The brick at p (half bricks along, courses up): its place along its course, its length in half bricks, how far along it p is.
vec3 hbBrick(vec2 p) {${onEnd}
  int r = int(mod(floor(p.y), ${courses}.0));
  int bits = hbBond[r];
  float a = p.x - hbShift[r];
  float s = floor(a);
  int k = int(mod(s, ${slots}.0));
  if (((bits >> k) & 1) == 0) { s -= 1.0; k = hbLast(k); }
  return vec3(s, ((bits >> hbNext(k)) & 1) == 1 ? 1.0 : 2.0, a - s);
}
// Where in the picture the brick b at p takes its look from: any brick of its length, by the brick's own number.
vec2 hbFrom(vec2 p, vec3 b) {
  vec2 cell = vec2(b.x, floor(p.y));
  float pick = hbHash(cell + 31.7);
  int r = int(hbHash(cell) * ${glf(courses - 0.001, 3)});
  int bits = hbBond[r];
  int k;
  if (b.y > 1.5) {
    k = int(pick * ${glf(slots - 0.001, 3)});
    if (((bits >> k) & 1) == 0) k = hbLast(k);
    if (((bits >> hbNext(k)) & 1) == 1) k = hbNext(k); // a half brick: the one beside it is a whole one
  } else ${halves}k = (bits >> (pick < 0.5 ? ${slots} : ${slots + 5})) & 31;${halves && ' }'}
  return vec2((float(k) + hbShift[r] + b.z) / ${slots}.0, (float(r) + fract(p.y)) / ${courses}.0);
}
// In a joint at u: how far along the way it goes the first brick is met (0 to 1), 1 when none is.
float hbMeet(vec2 u, vec2 go) {
  for (int i = 1; i <= 6; i ++) {
    float t = (float(i) - 0.5) / 6.0;
    vec2 p = u + go * t;
    vec3 b = hbBrick(p);
    float v = fract(p.y);
    if (b.z > HB_JOINT.x && b.z < b.y - HB_JOINT.x && v > HB_JOINT.y && v < 1.0 - HB_JOINT.y) return t;
  }
  return 1.0;
}`;

  const map = /* glsl */ `
#ifdef USE_MAP
  vec2 hbP = vMapUv * vec2(${slots}.0, ${courses}.0);
  vec2 hbDx = dFdx(vMapUv), hbDy = dFdy(vMapUv);
  vec3 hbB = hbBrick(hbP);
  vec2 hbAt = hbFrom(hbP, hbB);
  vec4 sampledDiffuseColor = textureGrad(map, hbAt, hbDx, hbDy);
  {
    vec2 hbPx = max(fwidth(hbP), vec2(1e-5));
    float hbNear = 1.0 - smoothstep(0.25, 0.7, max(hbPx.x, hbPx.y));
    vec2 hbM = vMapUv * ${glf(tile, 2)};
    float hbSoft = 0.6 * hbNoise(hbM * 0.38 + 7.3) + 0.4 * hbNoise(hbM * 1.4);
    float hbOwn = hbHash(vec2(hbB.x, floor(hbP.y)) + 7.3);
    sampledDiffuseColor.rgb *= mix(0.965, 1.03, hbSoft) * mix(1.0, mix(0.95, 1.035, hbOwn), hbNear);
    float hbV = fract(hbP.y);
    bool hbOpen = hbB.z < HB_JOINT.x || hbB.z > hbB.y - HB_JOINT.x || hbV < HB_JOINT.y || hbV > 1.0 - HB_JOINT.y;
    // The joint's depth: only where it is some pixels wide.
    float hbDeep = 1.0 - smoothstep(0.055, 0.115, max(hbPx.y, hbPx.x * 2.2));
    if (hbOpen && hbDeep > 0.0) {
      // The wall's own directions along a course and up it, per metre (the view's space).
      vec3 hbSx = dFdx(-vViewPosition), hbSy = dFdy(-vViewPosition);
      vec2 hbTx = dFdx(hbP), hbTy = dFdy(hbP);
      vec3 hbN = normalize(cross(hbSx, hbSy));
      vec3 hbGx = cross(hbSy, hbN), hbGy = cross(hbN, hbSx);
      float hbArea = dot(hbSx, hbGx);
      if (abs(hbArea) > 1e-14) {
        vec3 hbAlong = (hbGx * hbTx.x + hbGy * hbTy.x) / hbArea;
        vec3 hbUp = (hbGx * hbTx.y + hbGy * hbTy.y) / hbArea;
        const float HB_DEEP = ${glf(deep, 4)};
        vec3 hbEye = normalize(vViewPosition);
        vec3 hbIn = -hbEye * (HB_DEEP / max(dot(hbEye, hbN), 0.12));
        vec2 hbGo = vec2(dot(hbIn, hbAlong), dot(hbIn, hbUp));
        float hbHit = hbMeet(hbP, hbGo);
        // Only where that side is wider than a pixel: a thinner one came and went along the edge as dashes.
        float hbSeen = hbV > HB_JOINT.y && hbV < 1.0 - HB_JOINT.y ? abs(hbGo.x) / hbPx.x : abs(hbGo.y) / hbPx.y;
        hbHit = mix(1.0, hbHit, smoothstep(0.8, 1.8, hbSeen));
        float hbSide = 1.0 - smoothstep(0.9, 0.99, hbHit);
        // The side of the brick in that brick's own colour, read a little further in than where the ray meets it.
        vec2 hbQ = hbP + hbGo * min(hbHit + 0.3, 1.3);
        vec3 hbClay = textureLod(map, hbFrom(hbQ, hbBrick(hbQ)), 1.0).rgb;
        vec3 hbBack = mix(sampledDiffuseColor.rgb, hbClay * mix(0.84, 0.52, hbHit), hbSide);
        #if NUM_DIR_LIGHTS > 0
          vec3 hbSun = directionalLights[0].direction;
          float hbFacing = dot(hbSun, hbN);
          if (hbFacing > 0.02) {
            vec3 hbOut = hbSun * (HB_DEEP * hbHit / max(hbFacing, 0.12));
            float hbLit = hbMeet(hbP + hbGo * hbHit * 0.98, vec2(dot(hbOut, hbAlong), dot(hbOut, hbUp)));
            hbBack *= mix(1.0, 0.66, step(hbLit, 0.99) * smoothstep(0.02, 0.2, hbFacing));
          }
        #endif
        sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, hbBack, hbDeep);
      }
    }
  }
  diffuseColor *= sampledDiffuseColor;
#endif`;
  return { functions, map };
}

/** The relief read where the colour was. */
export const LAID_NORMAL = mustReplace(THREE.ShaderChunk.normal_fragment_maps, 'vec3 mapN = texture2D( normalMap, vNormalMapUv )', 'vec3 mapN = textureGrad( normalMap, hbAt, hbDx, hbDy )', 'the relief of bricks laid one by one');
