import * as THREE from 'three';
import { phone } from '../device';

/**
 * Brickwork as a mason lays it, on the walls with the neighbours' brick (tools/textures.py standard_brick: the
 * open-data houses, the hand-made ones, the street models). A wall's colour was laid over its joints too, so a red
 * house had red mortar and read as one flat colour. Here the mortar keeps a sand grey of its own, every brick takes a
 * shade of its own (a few burnt dark, a few pale), which never repeats as the texture's tile does, and the wall
 * varies softly over metres, as batches of brick do. Far off, where a joint is thinner than a pixel, the mortar's
 * share stays in the colour: that is why a real brick wall looks greyer from a distance.
 *
 * Only the brick's and mortar's own colour: no dirt band at the foot and no moss (Yoshi, 18 Nov 2026). White painted
 * and black walls take little of it, rendered ones nothing. No texture lookup. Medium
 * and up (setBrickDetail: on Low it took 0.3 ms of a frame of 3), not on phones. ?nobrick turns it off
 * in development, for comparing.
 */

/** The texture's bricks (tools/textures.py standard_brick): across and up a tile, and the joint's share of each. */
const ACROSS = 8;
const COURSES = 28;

const off = phone || (import.meta.env.DEV && new URLSearchParams(location.search).has('nobrick'));

const FUNCTIONS = /* glsl */ `
float brHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// The brick there is from 0 to p along a course and up the wall, its joints left out.
vec2 brRun(vec2 p) {
  const vec2 part = vec2(0.955, 0.84);
  return floor(p) * part + min(fract(p), part);
}
float brNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(brHash(i), brHash(i + vec2(1.0, 0.0)), f.x), mix(brHash(i + vec2(0.0, 1.0)), brHash(i + 1.0), f.x), f.y);
}`;

const SURFACE = /* glsl */ `
  {
    vec2 brU = vMapUv * vec2(${ACROSS}.0, ${COURSES}.0);
    vec2 brPx = max(fwidth(brU), vec2(1e-4));
    float brCourse = floor(brU.y);
    float brX = brU.x + 0.5 * mod(brCourse, 2.0);
    vec2 brCell = vec2(floor(brX), brCourse);
    // The joint is the last 4.5 % of a brick's length and 16 % of a course (1 cm).
    // How much of the pixel is brick and how much joint, exactly (a box as wide as 1.3 pixels): a joint thinner than a
    // pixel is neither drawn nor skipped by chance, which drew rings over a gable across the street.
    vec2 brW = 1.3 * brPx;
    vec2 brAt = vec2(brX, brU.y);
    vec2 brCover = (brRun(brAt + 0.5 * brW) - brRun(brAt - 0.5 * brW)) / brW;
    float brBrick = mix(clamp(brCover.x * brCover.y, 0.0, 1.0), 0.955 * 0.84, smoothstep(0.45, 0.75, brPx.y));
    float brNear = 1.0 - smoothstep(0.2, 0.55, max(brPx.x, brPx.y));
    // How much of it the wall's own colour takes: clay all, grey brick half, white paint and black little.
    vec3 brWall = BR_WALL;
    float brMax = max(brWall.r, max(brWall.g, brWall.b));
    float brMin = min(brWall.r, min(brWall.g, brWall.b));
    float brClay = smoothstep(0.08, 0.4, (brMax - brMin) / max(brMax, 1e-3));
    float brOn = mix(0.35, 1.0, brClay) * (1.0 - BR_RENDER);
    float brA = brHash(brCell), brB = brHash(brCell + 53.7);
    vec3 brTone = mix(vec3(0.80, 0.79, 0.82), vec3(1.17, 1.16, 1.10), brA);
    brTone = mix(brTone, brTone * vec3(0.94, 1.03, 1.08), step(0.6, brB)); // browner and greyer ones
    if (brB > 0.95) brTone *= vec3(0.62, 0.62, 0.68); // burnt
    vec2 brM = vMapUv * 1.76;
    float brSoft = 0.65 * brNoise(brM * 0.45 + 7.3) + 0.35 * brNoise(brM * 1.7);
    vec3 brC = diffuseColor.rgb * mix(vec3(1.0), brTone, brNear) * mix(0.9, 1.09, brSoft);
    diffuseColor.rgb = mix(diffuseColor.rgb, brC, brOn);
    // Sand and cement: its grain from the texture, its shade from the wall (a dark wall is pointed darker).
    float brLum = dot(brWall, vec3(0.2126, 0.7152, 0.0722));
    vec3 brMortar = vec3(0.40, 0.375, 0.335) * mix(0.45, 1.0, smoothstep(0.0, 0.3, brLum)) * mix(0.9, 1.08, brSoft);
    brMortar *= mix(1.0, dot(sampledDiffuseColor.rgb, vec3(0.3333)) / 0.66, 0.6 * brNear);
    float brPointed = brClay * (1.0 - BR_RENDER) * smoothstep(0.9, 0.6, brLum);
    diffuseColor.rgb = mix(diffuseColor.rgb, brMortar, (1.0 - brBrick) * brPointed * 0.85);
  }`;

const done = new Set<THREE.Material>();
let detail = true;

/** Medium and up (main.ts applyQuality); on Low the walls keep their texture and colour alone. */
export function setBrickDetail(on: boolean): void {
  if (off || on === detail) return;
  detail = on;
  for (const m of done) {
    m.defines = { ...m.defines };
    if (on) m.defines.BRICK_DETAIL = '';
    else delete m.defines.BRICK_DETAIL;
    m.needsUpdate = true;
  }
}

/**
 * A copy of a brick wall's material (the baked houses', world/bakedLight.ts) that runs its shader patch: three leaves a
 * material's defines out of its copies, and without this the copy had no brickwork at all.
 */
export function brickCopy(from: THREE.Material, copy: THREE.Material): void {
  if (!done.has(from)) return;
  done.add(copy);
  if (detail) copy.defines = { ...copy.defines, BRICK_DETAIL: '' };
}

/** Patches a brick material once (`facade`: its walls carry the render byte, world/facadeLook.ts). Returns it. */
export function brickSurface<T extends THREE.Material>(m: T, facade = false): T {
  if (off || done.has(m)) return m;
  done.add(m);
  if (detail) m.defines = { ...m.defines, BRICK_DETAIL: '' };
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  const wall = (m as unknown as THREE.MeshStandardMaterial).vertexColors ? '(diffuse * vColor.rgb)' : 'diffuse';
  const surface = SURFACE.replace('BR_WALL', wall).replaceAll('BR_RENDER', facade ? 'vFacade' : '0.0');
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FUNCTIONS}\nvoid main() {`)
      .replace('#include <alphamap_fragment>', `#if defined( USE_MAP ) && defined( BRICK_DETAIL )\n${surface}\n#endif\n#include <alphamap_fragment>`);
  };
  m.customProgramCacheKey = () => `${key()}|brick${facade ? 'F' : ''}`;
  m.needsUpdate = true;
  return m;
}
