import * as THREE from 'three';
import { groundNoise } from './groundNoise';
import { followRoofDetail } from './roofRelief';

/**
 * Clay pantiles that stand out of the roof (the friends' house on Molenhoek: tools/molenhoek_home.py names them in its roof's
 * extras, `tiles`: a tile's width and the length of it that shows, in metres). Its picture of a tiled roof lay flat: from the
 * garden path one looks up along a slope, and there a roof of clay is mostly the tiles' own lower edges, a dark wave under
 * every course.
 *
 * Here each pixel follows the eye's ray down into the tiles: their rolls and troughs, and each course lying a tile's thickness
 * over the one below it. So the rolls hide what lies behind them, the courses' edges stand up as one looks along them, the sky
 * reaches less far under an edge, and the sun throws the edges' and the rolls' shadows. No two tiles are alike: a shade of
 * their own, laid a few millimetres out of line, greyer where the weather had them longest, moss in some troughs.
 *
 * Further off four rays a pixel, so the thin edges don't come and go; from about 40 m on it fades into the roof's own even
 * shade. No geometry and no picture (one read of the shared noise). Medium and up, not on phones: there the roof keeps its
 * picture. Fetched only where a model asks for it (main.ts gameTextures).
 */

/** m: how high a roll stands over the trough, and a course's lower edge over the tile it lies on. */
const ROLL = 0.042;
const LIP = 0.032;

const functions = (wide: number, long: number) => /* glsl */ `
uniform sampler2D ptNoise;
const vec2 PT_TILE = vec2(${wide.toFixed(4)}, ${long.toFixed(4)});
const float PT_ROLL = ${ROLL.toFixed(4)}, PT_LIP = ${LIP.toFixed(4)}, PT_TOP = ${(ROLL + LIP).toFixed(4)};
float ptHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// The tile at p (tiles along the eaves, courses up the slope): xy its column and course, zw how far across it and up it p lies.
vec4 ptTile(vec2 p) {
  float col = floor(p.x + 0.13), k = floor(p.y + 0.5);
  float row = p.y < k + 0.055 * (ptHash(vec2(col, k)) - 0.5) ? k - 1.0 : k;
  return vec4(col, row, p.x - col, p.y - row);
}
float ptWave(float x) { float c = 0.5 - 0.5 * cos(6.28318 * x); return c * sqrt(c); }
// Metres over the deepest trough.
float ptHigh(vec2 p) { return PT_ROLL * ptWave(p.x) + PT_LIP * (1.0 - ptTile(p).w); }
// A ray from p, in the plane of the tiles' tops, that goes 'go' over them by the time it is down in the troughs: how far along
// it meets them (x, 0 to 1), and whether on a course's lower edge (y).
vec2 ptMeet(vec2 p, vec2 go, int steps) {
  float a = 0.0, b = 1.0;
  for (int i = 1; i <= steps; i ++) {
    float t = float(i) / float(steps);
    if (ptHigh(p + go * t) >= PT_TOP * (1.0 - t)) { b = t; break; }
    a = t;
  }
  for (int i = 0; i < 4; i ++) {
    float t = 0.5 * (a + b);
    if (ptHigh(p + go * t) >= PT_TOP * (1.0 - t)) b = t; else a = t;
  }
  return vec2(b, smoothstep(0.0015, 0.004, ptHigh(p + go * b) - PT_TOP * (1.0 - b)));
}
// What of the sun reaches a point (p, h over the troughs), 'to' its way over the tiles by the time it is out of them from there.
float ptSunAt(vec2 p, float h, vec2 to) {
  float lit = 1.0;
  for (int i = 1; i <= 5; i ++) {
    float t = (float(i) - 0.4) / 5.0;
    lit = min(lit, 1.0 - smoothstep(0.0, 0.006, ptHigh(p + to * t) - (h + (PT_TOP - h) * t) - 0.002));
  }
  return lit;
}`;

const SURFACE = (size: number) => /* glsl */ `
  float ptLit = 1.0;
  vec3 ptNormal = vec3(0.0);
  {
    vec2 ptM = vMapUv * ${size.toFixed(3)}; // metres along the eaves and up the slope
    vec2 ptP = ptM / PT_TILE;
    vec2 ptDx = dFdx(ptP), ptDy = dFdy(ptP);
    // The roof's own ways in the view's space: along the eaves, up the slope, out.
    vec3 ptSx = dFdx(-vViewPosition), ptSy = dFdy(-vViewPosition);
    vec3 ptN = normalize(cross(ptSx, ptSy));
    vec2 ptTx = dFdx(ptM), ptTy = dFdy(ptM);
    vec3 ptGx = cross(ptSy, ptN), ptGy = cross(ptN, ptSx);
    float ptArea = dot(ptSx, ptGx);
    if (abs(ptArea) < 1e-14) ptArea = 1e-14;
    vec3 ptA = (ptGx * ptTx.x + ptGy * ptTy.x) / ptArea, ptU = (ptGx * ptTx.y + ptGy * ptTy.y) / ptArea;
    vec3 ptEye = normalize(vViewPosition);
    // A pixel's width in metres, across the way one looks.
    float ptPx = length(vViewPosition) * 0.5 * (length(dFdx(ptEye)) + length(dFdy(ptEye)));
    float ptNear = 1.0 - smoothstep(0.036, 0.07, ptPx);
    // The weather of the whole roof, over metres.
    float ptOld = texture2D(ptNoise, ptM * vec2(0.043, 0.031)).r, ptRun = texture2D(ptNoise, ptM * vec2(0.27, 0.021) + 0.37).r;
    vec3 ptClay = diffuse * mix(0.88, 1.1, 0.6 * ptOld + 0.4 * ptRun);
    ptClay = mix(ptClay, vec3(dot(ptClay, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.1, 1.0, 0.92), 0.34 * smoothstep(0.35, 0.85, 0.5 * ptOld + 0.5 * ptRun));
    vec3 ptSum = vec3(0.0);
    float ptSunSum = 0.0, ptCount = 0.0;
    if (ptNear > 0.0) {
      vec3 ptE = vec3(dot(ptEye, ptA), dot(ptEye, ptU), max(dot(ptEye, ptN), 0.07));
      vec2 ptGo = -ptE.xy / ptE.z * PT_TOP / PT_TILE;
      vec3 ptTo = vec3(0.0);
      #if NUM_DIR_LIGHTS > 0
        vec3 ptS = directionalLights[0].direction;
        ptTo = vec3(dot(ptS, ptA), dot(ptS, ptU), dot(ptS, ptN));
      #endif
      int ptRays = ptPx > 0.0045 ? 4 : 1;
      for (int i = 0; i < ptRays; i ++) {
        vec2 ptO = ptRays == 1 ? vec2(0.0) : i == 0 ? vec2(0.125, 0.375) : i == 1 ? vec2(-0.375, 0.125) : i == 2 ? vec2(0.375, -0.125) : vec2(-0.125, -0.375);
        vec2 ptQ = ptP + ptDx * ptO.x + ptDy * ptO.y;
        vec2 ptHit = ptMeet(ptQ, ptGo, ptRays == 1 ? 14 : 7);
        ptQ += ptGo * ptHit.x;
        float ptH = PT_TOP * (1.0 - ptHit.x);
        vec4 ptT = ptTile(ptQ);
        float ptW = ptWave(ptT.z);
        // Its way up: across by the roll, along by the tile's lying on the next; an edge looks down the slope.
        float ptC = 0.5 - 0.5 * cos(6.28318 * ptT.z);
        vec3 ptFace = vec3(-PT_ROLL * 1.5 * sqrt(ptC) * 3.14159 * sin(6.28318 * ptT.z) / PT_TILE.x, PT_LIP / PT_TILE.y, 1.0);
        ptFace = normalize(mix(ptFace, vec3(0.0, -1.0, 0.28), ptHit.y));
        // Under the next course's edge and down in the trough the sky reaches less far.
        float ptUnder = 1.0 - ptT.w;
        float ptSky = mix(0.74, 1.0, ptW) * (1.0 - 0.62 * exp(-max(ptUnder, 0.0) * PT_TILE.y / 0.03));
        float ptUp = clamp((ptH - PT_ROLL * ptW) / PT_LIP, 0.0, 1.0);
        ptSky = mix(ptSky, 0.24 + 0.4 * ptUp, ptHit.y);
        // Where the next tile lies over this one's side.
        float ptSide = abs(ptT.z - 0.87) * PT_TILE.x;
        ptSky *= 1.0 - 0.42 * (1.0 - smoothstep(0.002, 0.0055 + ptPx * 0.7, ptSide)) * (1.0 - ptHit.y);
        float ptOwn = ptHash(ptT.xy + 5.3), ptHue = ptHash(ptT.xy + 41.7);
        vec3 ptC3 = ptClay * mix(0.80, 1.17, ptOwn) * mix(vec3(1.05, 0.98, 0.94), vec3(0.96, 1.01, 1.05), ptHue);
        ptC3 *= 1.0 - 0.25 * step(0.965, fract(ptHue * 7.13)); // here and there one burnt darker
        float ptMoss = smoothstep(0.66, 0.9, texture2D(ptNoise, ptQ * PT_TILE * 0.6 + 0.11).r) * (1.0 - ptW) * (1.0 - ptHit.y);
        ptC3 = mix(ptC3, vec3(0.105, 0.108, 0.062), 0.5 * ptMoss);
        ptSum += ptC3 * ptSky;
        ptNormal += ptFace;
        ptSunSum += ptTo.z > 0.02 ? ptSunAt(ptQ, ptH + 0.002, ptTo.xy / max(ptTo.z, 0.1) * max(PT_TOP - ptH, 0.004) / PT_TILE) : 1.0;
        ptCount += 1.0;
      }
    }
    float ptPart = 1.0 / max(ptCount, 1.0);
    diffuseColor.rgb = mix(ptClay * 0.74, ptSum * ptPart, ptNear);
    ptLit = mix(0.86, ptSunSum * ptPart, ptNear);
    vec3 ptFar = mix(vec3(0.0, 0.0, 1.0), ptNormal * ptPart, ptNear);
    ptNormal = normalize(ptA * ptFar.x + ptU * ptFar.y + ptN * max(ptFar.z, 0.05));
  }`;

const done = new WeakSet<THREE.Material>();

/** Lays tiles of `wide` by `long` metres on a roof's material, whose places are in metres along the eaves and up the slope. Once a material. */
export function pantiles(m: THREE.MeshStandardMaterial, [wide, long]: readonly [number, number]): void {
  if (done.has(m) || !m.map) return;
  done.add(m);
  const size = 1 / m.map.repeat.x; // its picture's, in metres
  followRoofDetail(m); // ROOF_RELIEF with the presets, as the village's roofs
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.ptNoise = { value: groundNoise() };
    const either = (chunk: string, ours: string) => `#ifdef ROOF_RELIEF\n${ours}\n#else\n#include <${chunk}>\n#endif`;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `#ifdef ROOF_RELIEF\n${functions(wide, long)}\n#endif\nvoid main() {`)
      .replace('#include <map_fragment>', either('map_fragment', SURFACE(size)))
      .replace('#include <roughnessmap_fragment>', either('roughnessmap_fragment', 'float roughnessFactor = 0.9;'))
      .replace('#include <normal_fragment_maps>', either('normal_fragment_maps', 'normal = ptNormal;'))
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n#ifdef ROOF_RELIEF\nreflectedLight.directDiffuse *= ptLit;\nreflectedLight.directSpecular *= ptLit;\n#endif');
  };
  m.customProgramCacheKey = () => `${key()}|pantiles${wide}x${long}`;
  m.needsUpdate = true;
}
