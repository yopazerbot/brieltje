import * as THREE from 'three';
import { followBrickDetail } from './brickSurface';
import { mustReplace, NORMAL_DONE } from './shaderText';

/**
 * A terrace of pale stone slabs in four sizes, laid in the one pattern that comes back every few steps (the friends' house on
 * Molenhoek: tools/molenhoek_home.py says so in its slabs' extras, `laid`). One flat surface with its places in metres: each
 * pixel works out the slab it lies on. Every slab takes its look from a place of its own in the stone's picture and is a
 * shade lighter or darker than the next, the joints are dark, and thin out evenly with the distance instead of coming and
 * going. From Medium up its edges are rounded, clouds and small pits lie in the stone, sand and grit in the joints. Not on
 * phones: they have the picture of a terrace that is loaded anyway. Fetched only where a model asks for it (main.ts gameTextures).
 */

/** m: the square all sizes are counted in, and where a corner of the pattern lies in the surface's own metres. */
const SQUARE = 0.1545;
const CORNER = [10.4, 12.407] as const;
/** The slabs of one round of the pattern, in squares: where, how wide, how deep. The next round lies 10 along, the next row 5 up and 6 along. */
const SLABS = [
  [0, 0, 2, 2], [2, 0, 1, 1], [2, 1, 1, 1], [3, 0, 2, 3], [5, 0, 2, 2], [0, 2, 3, 3],
  [3, 3, 3, 3], [5, 2, 1, 1], [6, 2, 2, 3], [7, 1, 1, 1], [8, 1, 2, 2], [8, 3, 2, 2],
] as const;
const ROUND = 10;
const ROW = 5;
const SHIFT = 6;

/** For each square of a round: how far it lies in its slab (2 bits along, 2 up) and that slab's size (2 and 2). */
export function squares(): number[] {
  const at = new Array<number>(ROUND * ROW).fill(-1);
  for (const [x, y, w, d] of SLABS) {
    for (let i = 0; i < w; i++) {
      for (let j = 0; j < d; j++) {
        const row = Math.floor((y + j) / ROW);
        at[(y + j - row * ROW) * ROUND + ((x + i - SHIFT * row + ROUND * 9) % ROUND)] = i | (j << 2) | (w << 4) | (d << 6);
      }
    }
  }
  return at;
}

const FUNCTIONS = () => /* glsl */ `
const int lsRound[${ROUND * ROW}] = int[${ROUND * ROW}](${squares().join(', ')});
const float LS_SQUARE = ${SQUARE.toFixed(4)};
float lsHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float lsNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lsHash(i), lsHash(i + vec2(1.0, 0.0)), f.x), mix(lsHash(i + vec2(0.0, 1.0)), lsHash(i + 1.0), f.x), f.y);
}
// The slab at p (squares): its corner and its size.
vec4 lsSlab(vec2 p) {
  ivec2 c = ivec2(floor(p)) + ivec2(0, ${ROW * 100});
  int row = c.y / ${ROW};
  int e = lsRound[(c.x - ${SHIFT} * row + ${ROUND * 200}) % ${ROUND} + ${ROUND} * (c.y - ${ROW} * row)];
  return vec4(floor(p) - vec2(float(e & 3), float((e >> 2) & 3)), float((e >> 4) & 3), float((e >> 6) & 3));
}
// How much of a pixel this wide a joint covers, its middle this far off.
vec2 lsJoint(vec2 off, vec2 px, float hw) {
  return clamp((min(vec2(hw), off + 0.5 * px) - max(vec2(-hw), off - 0.5 * px)) / px, 0.0, 1.0);
}`;

const MAP = (size: number) => /* glsl */ `
#ifdef USE_MAP
  vec2 lsM = vMapUv * ${size.toFixed(3)} - vec2(${CORNER[0].toFixed(3)}, ${CORNER[1].toFixed(3)}); // metres
  vec2 lsPx = max(fwidth(lsM), vec2(1e-5));
  vec4 lsS = lsSlab(lsM / LS_SQUARE);
  vec2 lsQ = lsM - lsS.xy * LS_SQUARE, lsWide = lsS.zw * LS_SQUARE;
  vec2 lsOff = min(lsQ, lsWide - lsQ); // to its nearest joints
  float lsOwn = lsHash(lsS.xy + 3.1), lsHue = lsHash(lsS.xy + 57.7);
  float lsFlip = lsHue > 0.5 ? -1.0 : 1.0;
  vec2 lsAt = vMapUv * lsFlip + vec2(lsOwn, lsHash(lsS.xy + 91.3)) * 5.0;
  vec2 lsDx = dFdx(vMapUv) * lsFlip, lsDy = dFdy(vMapUv) * lsFlip;
  vec4 sampledDiffuseColor = textureGrad(map, lsAt, lsDx, lsDy);
  float lsFar = smoothstep(0.03, 0.12, max(lsPx.x, lsPx.y));
  vec3 lsStone = sampledDiffuseColor.rgb * mix(mix(0.9, 1.06, lsOwn), 1.0, lsFar) * mix(vec3(1.02, 1.0, 0.965), vec3(0.985, 1.0, 1.03), lsHue);
  float lsHalf = 0.0036; // half a joint
  vec3 lsDirt = vec3(0.046, 0.042, 0.036);
#ifdef BRICK_DETAIL
  float lsNear = 1.0 - smoothstep(0.004, 0.014, max(lsPx.x, lsPx.y));
  {
    // Clouds in the stone, each slab its own, and small pits where one looks closely.
    vec2 lsC = lsM + vec2(lsOwn, lsHue) * 37.0;
    float lsCloud = 0.6 * lsNoise(lsC * 11.0) + 0.4 * lsNoise(lsC * 27.0);
    lsStone *= mix(1.0, mix(0.86, 1.09, lsCloud), 1.0 - 0.75 * lsFar);
    if (lsNear > 0.0) {
      float lsPit = smoothstep(0.7, 0.86, lsNoise(lsC * vec2(150.0, 92.0))) * smoothstep(0.42, 0.7, lsNoise(lsC * 19.0 + 9.0));
      lsStone *= 1.0 - 0.34 * lsPit * lsNear;
    }
    // The years: darker towards the joints, and over metres where the wet stays longest.
    float lsEdge = min(lsOff.x, lsOff.y);
    lsStone *= 1.0 - 0.10 * (1.0 - smoothstep(0.004, 0.03, lsEdge)) * (1.0 - lsFar);
    float lsOld = lsNoise(lsM * 0.55 + 4.0);
    lsStone *= mix(0.93, 1.03, lsOld);
    // Damp sand swept into the joints, a little of it on the slabs' edges, with grit in it; blown out along some stretches.
    float lsFull = smoothstep(0.30, 0.62, 0.65 * lsNoise(lsM * 0.9 + 21.0) + 0.35 * lsNoise(lsM * 6.0 + 5.0));
    lsHalf += 0.0030 * lsFull * smoothstep(0.35, 0.75, lsNoise(lsM * 38.0 + 5.0)) * lsNear;
    vec3 lsSand = vec3(0.128, 0.106, 0.078) * mix(1.0, mix(0.70, 1.30, lsNoise(lsM * 170.0)), lsNear);
    float lsGrit = lsHash(floor(lsM * 380.0) + 0.5), lsTiny = 1.0 - smoothstep(0.0007, 0.0020, max(lsPx.x, lsPx.y));
    lsSand = mix(lsSand, lsGrit > 0.90 ? vec3(0.300, 0.290, 0.270) : lsGrit < 0.10 ? vec3(0.040, 0.039, 0.038) : lsSand, lsTiny);
    lsDirt = mix(lsDirt, lsSand, lsFull);
  }
#endif
  diffuseColor.rgb = min(diffuseColor.rgb * lsStone * 1.2, 0.86); // the picture is a floor's: this stone is paler
  vec2 lsCover = lsJoint(lsOff, lsPx, lsHalf);
  diffuseColor.rgb = mix(diffuseColor.rgb, lsDirt, max(lsCover.x, lsCover.y) * 0.96);
#endif`;

/** The relief read where the colour was; the slabs' rounded edges in it, and a breath of a slope a slab (no two lie quite level). */
const READ = mustReplace(THREE.ShaderChunk.normal_fragment_maps, 'vec3 mapN = texture2D( normalMap, vNormalMapUv )', 'vec3 mapN = textureGrad( normalMap, lsAt, lsDx, lsDy )', 'the relief of slabs laid one by one');
const NORMAL = mustReplace(READ, 'mapN.xy *= normalScale;', /* glsl */ `mapN.xy *= normalScale * lsFlip;
#ifdef BRICK_DETAIL
  {
    vec2 lsRim = (1.0 - smoothstep(vec2(0.0016), vec2(0.0085), lsOff)) * sign(lsQ - 0.5 * lsWide);
    mapN.xy += lsRim * 0.75 * (1.0 - smoothstep(0.0022, 0.007, max(lsPx.x, lsPx.y))) + (vec2(lsOwn, lsHue) - 0.5) * 0.012;
  }
#endif`, 'the rounded edges of slabs');

const done = new WeakSet<THREE.Material>();

/** Lays the slabs on a material whose places are in metres. Once a material. */
export function laidSlabs(m: THREE.MeshStandardMaterial): void {
  if (done.has(m) || !m.map) return;
  done.add(m);
  const size = 1 / m.map.repeat.x; // its picture's, in metres
  followBrickDetail(m); // BRICK_DETAIL with the presets, as the brick walls
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FUNCTIONS()}\nvoid main() {`)
      .replace('#include <map_fragment>', MAP(size))
      .replace('#include <normal_fragment_maps>', `${NORMAL}\n${NORMAL_DONE}`);
  };
  m.customProgramCacheKey = () => `${key()}|laidSlabs`;
  m.needsUpdate = true;
}
