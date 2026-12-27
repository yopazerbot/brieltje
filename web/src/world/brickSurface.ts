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
 * Close by, the joints lie 9 mm behind the bricks' faces: each pixel in a joint follows the eye's ray in and finds the
 * mortar at the back or the side of the brick next to it, so a wall seen along its length closes its joints as a real
 * one does, and the sun leaves the upper edge's shadow in them. No geometry and no texture lookup.
 *
 * A wall without baked light (whose wear page has it, world/bakedLight.ts) also shows its years: stretches bleached and
 * stretches gone greyer, and faint upright runs where rain comes down it, on plaster and paint as on brick. A generated
 * house stood in one clean colour from corner to corner beside them.
 *
 * No dirt band at the foot and no moss (Yoshi, 18 Nov 2026). White painted
 * and black walls take little of the mortar, rendered ones nothing. Paint covers brick and joint alike: a white wall is
 * one white, its bricks told by the shaded line of the joints and a breath of light and dark, not by their colours. No texture lookup. Medium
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
  const vec2 part = vec2(0.948, 0.82);
  return floor(p) * part + min(fract(p), part);
}
float brNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(brHash(i), brHash(i + vec2(1.0, 0.0)), f.x), mix(brHash(i + vec2(0.0, 1.0)), brHash(i + 1.0), f.x), f.y);
}
// In a joint at u (bricks along, courses up; no half-brick shift yet): how far along the way it goes the first brick is
// met (0 to 1), 1 when none is.
float brMeet(vec2 u, vec2 go) {
  for (int i = 1; i <= 6; i ++) {
    float t = (float(i) - 0.5) / 6.0;
    vec2 p = u + go * t;
    p.x += 0.5 * mod(floor(p.y), 2.0);
    vec2 f = fract(p);
    if (f.x < 0.948 && f.y < 0.82) return t;
  }
  return 1.0;
}`;

const SURFACE = /* glsl */ `
  {
    vec2 brU = vMapUv * vec2(${ACROSS}.0, ${COURSES}.0);
    vec2 brPx = max(fwidth(brU), vec2(1e-4));
    float brCourse = floor(brU.y);
    float brX = brU.x + 0.5 * mod(brCourse, 2.0);
    vec2 brCell = vec2(floor(brX), brCourse);
    // The joint is the last 5 % of a brick's length and 18 % of a course (1.1 cm: a hair more than the texture's own, whose
    // pale edge showed as dashes along the bricks).
    // How much of the pixel is brick and how much joint, exactly (a box as wide as 1.3 pixels): a joint thinner than a
    // pixel is neither drawn nor skipped by chance, which drew rings over a gable across the street.
    vec2 brW = 1.3 * brPx;
    vec2 brAt = vec2(brX, brU.y);
    vec2 brCover = (brRun(brAt + 0.5 * brW) - brRun(brAt - 0.5 * brW)) / brW;
    float brBrick = mix(clamp(brCover.x * brCover.y, 0.0, 1.0), 0.948 * 0.82, smoothstep(0.45, 0.75, brPx.y));
    float brNear = 1.0 - smoothstep(0.2, 0.55, max(brPx.x, brPx.y));
    // How much of it the wall's own colour takes: clay all, grey brick half, white paint and black little.
    vec3 brWall = diffuse;
    #ifdef USE_COLOR
    brWall *= vColor.rgb;
    #endif
    float brMax = max(brWall.r, max(brWall.g, brWall.b));
    float brMin = min(brWall.r, min(brWall.g, brWall.b));
    float brClay = smoothstep(0.08, 0.4, (brMax - brMin) / max(brMax, 1e-3));
    float brLum = dot(brWall, vec3(0.2126, 0.7152, 0.0722));
    // Painted white: the texture's pinker and bluer bricks are under the paint, and half their light and dark.
    float brPaint = (1.0 - brClay) * smoothstep(0.5, 0.75, brLum) * (1.0 - BR_RENDER);
    if (brPaint > 0.0) {
      const vec3 brL = vec3(0.2126, 0.7152, 0.0722);
      float brGrey = mix(dot(textureLod(map, vMapUv, 7.0).rgb, brL), dot(sampledDiffuseColor.rgb, brL), 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, brWall * brGrey, brPaint);
      diffuseColor.rgb *= 1.0 - 0.3 * brPaint * (1.0 - brBrick) * brNear;
    }
    float brOn = mix(0.35, 1.0, brClay) * (1.0 - BR_RENDER) * (1.0 - 0.7 * brPaint);
    float brA = brHash(brCell), brB = brHash(brCell + 53.7);
    // Together the bricks keep the mean below (the walls' colours were matched with it, some to photos); how far each lies
    // from it was twice as much until 24 Dec 2026: from ten metres a wall was a mosaic of dark and light tiles.
    vec3 brTone = mix(vec3(0.90, 0.895, 0.91), vec3(1.09, 1.085, 1.055), brA);
    brTone = mix(brTone, brTone * vec3(0.965, 1.015, 1.045), step(0.6, brB)); // browner and greyer ones
    if (brB > 0.965) brTone *= vec3(0.74, 0.74, 0.79); // burnt
    brTone = 1.0 + (brTone - 1.0) * (1.0 - 0.45 * smoothstep(0.1, 0.35, brPx.y)); // and less each the smaller they are drawn
    brTone *= vec3(0.96, 0.988, 0.985);
    vec2 brM = vMapUv * 1.76;
    float brSoft = 0.65 * brNoise(brM * 0.45 + 7.3) + 0.35 * brNoise(brM * 1.7);
    vec3 brC = diffuseColor.rgb * mix(vec3(1.0), brTone, brNear) * mix(0.9, 1.09, brSoft);
    diffuseColor.rgb = mix(diffuseColor.rgb, brC, brOn);
    // Sand and cement: its grain from the texture, its shade from the wall (a dark wall is pointed darker).
    vec3 brMortar = vec3(0.40, 0.375, 0.335) * mix(0.45, 1.0, smoothstep(0.0, 0.3, brLum)) * mix(0.9, 1.08, brSoft);
    brMortar *= mix(1.0, dot(sampledDiffuseColor.rgb, vec3(0.3333)) / 0.66, 0.6 * brNear);
    float brPointed = brClay * (1.0 - BR_RENDER) * smoothstep(0.9, 0.6, brLum);
    // The joint's depth: only where it is some pixels wide.
    float brDeep = (1.0 - smoothstep(0.05, 0.11, max(brPx.y, brPx.x * 2.0))) * (1.0 - BR_RENDER);
    float brJoint = 1.0 - brBrick;
    if (brDeep > 0.0 && brJoint > 0.01) {
      // The wall's own directions along a course and up it, per metre (the view's space).
      vec3 brSx = dFdx(-vViewPosition), brSy = dFdy(-vViewPosition);
      vec2 brTx = dFdx(brU), brTy = dFdy(brU);
      vec3 brN = normalize(cross(brSx, brSy));
      float brDet = brTx.x * brTy.y - brTx.y * brTy.x;
      if (abs(brDet) > 1e-12) {
        // Bricks along and courses up for each metre in the view's space.
        vec3 brGx = cross(brSy, brN), brGy = cross(brN, brSx);
        float brArea = dot(brSx, brGx);
        vec3 brAlong = (brGx * brTx.x + brGy * brTy.x) / brArea;
        vec3 brUp = (brGx * brTx.y + brGy * brTy.y) / brArea;
        const float DEEP = 0.009;
        vec3 brEye = normalize(vViewPosition);
        vec3 brIn = -brEye * (DEEP / max(dot(brEye, brN), 0.12));
        vec2 brGo = vec2(dot(brIn, brAlong), dot(brIn, brUp));
        float brHit = brMeet(brU, brGo);
        // Only where that side is wider than a pixel: a thinner one came and went along the edge as dashes.
        float brSeen = fract(brU.y) < 0.82 ? abs(brGo.x) / brPx.x : abs(brGo.y) / brPx.y;
        brHit = mix(1.0, brHit, smoothstep(0.8, 1.8, brSeen));
        float brSide = 1.0 - smoothstep(0.9, 0.99, brHit);
        // The brick's side in that brick's own colour, read a little further in than where the ray meets it.
        vec3 brClayAt = brWall * textureLod(map, (brU + brGo * min(brHit + 0.25, 1.3)) / vec2(${ACROSS}.0, ${COURSES}.0), 1.0).rgb;
        // Darker the deeper: little of the sky reaches the back of a joint.
        float brShade = mix(1.0, 0.55, brHit);
        #if NUM_DIR_LIGHTS > 0
          vec3 brSun = directionalLights[0].direction;
          float brFacing = dot(brSun, brN);
          if (brFacing > 0.02) {
            vec3 brOut = brSun * (DEEP * brHit / max(brFacing, 0.12));
            float brLit = brMeet(brU + brGo * brHit * 0.98, vec2(dot(brOut, brAlong), dot(brOut, brUp)));
            brShade *= mix(1.0, 0.55, step(brLit, 0.99) * smoothstep(0.02, 0.2, brFacing));
          }
        #endif
        vec3 brBack = mix(brMortar, brClayAt * 0.9, brSide);
        brMortar = mix(brMortar, brBack * brShade, brDeep);
      }
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, brMortar, brJoint * brPointed * mix(0.85, 1.0, brDeep));
    #ifndef BAKE_FINE
    {
      // In metres along the wall and up it. The runs waver a little and come and go; each stretch of wall its own.
      float brOld = 0.6 * brNoise(brM * vec2(0.31, 0.42) + 3.1) + 0.4 * brNoise(brM * vec2(0.9, 1.1) + 11.7);
      // The way along the wall is stretched here and squeezed there, or the runs stood a set distance apart, like a pattern.
      float brWay = brM.x + 1.1 * brNoise(vec2(brM.x * 0.47, brM.y * 0.07) + 5.0) + 0.05 * brNoise(brM * vec2(1.1, 1.9));
      float brFall = 0.55 * brNoise(vec2(brWay * 1.9, brM.y * 0.17)) + 0.45 * brNoise(vec2(brWay * 5.3 + 9.0, brM.y * 0.34));
      float brWet = smoothstep(0.55, 0.85, brFall) * smoothstep(0.35, 0.75, brNoise(brM * vec2(0.17, 0.3) + 21.0));
      // Dark walls hide it; on white ones a little goes a long way.
      float brShow = mix(1.0, 0.6, max(BR_RENDER, brPaint));
      diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.84, 0.835, 0.83), vec3(1.08, 1.072, 1.06), smoothstep(0.22, 0.72, brOld)), brShow);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.83, 0.82, 0.8), brWet * brShow);
    }
    #endif
  }`;

/**
 * On Low the joints' share of the colour alone: a red house was one flat red there, up close and down the street. Half
 * of what SURFACE mixes in from afar, since the texture's own pale joints are still in the colour here; with it a gable and
 * a street of yellow brick have Medium's colour (measured in pictures of both). No noise, no texture read: a few sums a pixel.
 */
const PLAIN = /* glsl */ `
  {
    vec3 brWall = diffuse;
    #ifdef USE_COLOR
    brWall *= vColor.rgb;
    #endif
    float brMax = max(brWall.r, max(brWall.g, brWall.b));
    float brMin = min(brWall.r, min(brWall.g, brWall.b));
    float brClay = smoothstep(0.08, 0.4, (brMax - brMin) / max(brMax, 1e-3)) * (1.0 - BR_RENDER);
    float brLum = dot(brWall, vec3(0.2126, 0.7152, 0.0722));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.96, 0.988, 0.985), brClay);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.375, 0.335) * mix(0.45, 1.0, smoothstep(0.0, 0.3, brLum)), 0.095 * brClay * smoothstep(0.9, 0.6, brLum));
  }`;

const done = new Set<THREE.Material>();
let detail = true;

/** Medium and up (main.ts applyQuality); on Low the walls keep their texture, and their colour with the joints' share in it. */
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

/** For another brick's own patch (world/slimBrick.ts): `m` gets BRICK_DETAIL with the presets, as the walls here. */
export function followBrickDetail(m: THREE.Material): void {
  if (off || done.has(m)) return;
  done.add(m);
  if (detail) m.defines = { ...m.defines, BRICK_DETAIL: '' };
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
  const [surface, plain] = [SURFACE, PLAIN].map((s) => s.replaceAll('BR_RENDER', facade ? 'vFacade' : '0.0'));
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FUNCTIONS}\nvoid main() {`)
      .replace('#include <alphamap_fragment>', `#if defined( USE_MAP ) && defined( BRICK_DETAIL )\n${surface}\n#elif defined( USE_MAP )\n${plain}\n#endif\n#include <alphamap_fragment>`);
  };
  m.customProgramCacheKey = () => `${key()}|brick${facade ? 'F' : ''}`;
  m.needsUpdate = true;
  return m;
}
