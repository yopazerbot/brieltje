import * as THREE from 'three';
import { FUR_REACH } from './fur';
import { softCut } from './softCut';
import { wet } from './wetGround';

/**
 * The coat of a horse seen from close by (world/horseFine.ts; Medium and up), worked out in the shader from numbers its
 * points carry (tools/horse_fine.py): how dark a bay is there, bare skin, how open to the sky, which way the hair lies and
 * how long it is. A colour is a few numbers (HorseLook), so every horse is its own: bay, chestnut, grey or black, its
 * points darker, white on its face and legs with ragged edges, a grey dappled.
 *
 * Short hair shines along the way it lies: two bands across it, a pale one from the hairs' outside and a broad one in the
 * coat's own colour, broken up strand by strand, as Kajiya and Kay's light has it and as the figures' hair (net/hairLook.ts)
 * and the other animals' fur (world/fur.ts) do. A winter coat stands off the skin a little: near the eye it is drawn in
 * shells, one mesh several times over in one draw, from the same block of hairs the dogs, the cats and the cattle use.
 */
export interface HorseLook {
  /** Its coat, that of its belly and flanks, its points (legs, muzzle, ears), its mane and its tail */
  coat: string;
  belly: string;
  points: string;
  mane: string;
  tail: string;
  /** How far its legs and muzzle are in its points' colour, and how clearly it is dappled (0..1) */
  dark: number;
  dapple: number;
  /** White on its face (m): half the width of a star, of a stripe below it, how far down that goes, and of a snip between the nostrils */
  face: [number, number, number, number];
  /** How high (m) each leg is white: left and right in front, left and right behind */
  socks: [number, number, number, number];
  /** How it shines (1: a well kept riding horse in winter), and a number of its own */
  gloss: number;
  seed: number;
}

export interface HorsePictures {
  normal: THREE.Texture;
  coat: THREE.Texture;
  hair: THREE.Texture;
}

/** What changes as a horse goes, shared by its materials. */
export interface HorseUniforms {
  /** How many shells are drawn, the skin with them, and how long the coat stands (0..1: with 0 they lie on the skin) */
  uShells: { value: number };
  uLong: { value: number };
}

const FUR_MAX = 0.03; // m, as tools/horse_fine.py has it

/** Each of them in the shader, with a place in the head's own measure: down the face from the poll, out of the face, from the middle. */
const PARS = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vWay;
varying vec3 vLie;
varying vec4 vMask;
varying float vUp;
varying float vHair;
flat varying float vPart;
#ifdef HORSE_NEAR
varying vec2 vPic;
#endif
`;

const VERT = /* glsl */ `
attribute vec4 hN;
attribute vec4 hFlow;
attribute vec4 hMask;
#ifdef HORSE_NEAR
attribute vec2 hUv;
#endif
uniform float uShells;
uniform float uLong;
${PARS}
${FUR_REACH}
`;

const BEGIN = /* glsl */ `
vPart = floor(hN.w * 127.0 + 0.5);
vRest = position;
vRestN = hN.xyz;
vWay = hFlow.xyz;
vMask = hMask;
vHair = hFlow.w * ${FUR_MAX.toFixed(3)} * uLong;
vUp = 0.0;
#ifdef HORSE_NEAR
vPic = hUv;
#endif
vec3 hLie = hFlow.xyz;
#ifdef USE_SKINNING
hLie = mat3(skinMatrix) * hLie;
#endif
vLie = normalMatrix * hLie;
`;

/** Short hair lies flatter than a dog's: half as far off the skin, further along it. */
const SHELL = /* glsl */ `
#ifdef HORSE_SHELLS
vUp = float(gl_InstanceID) / max(1.0, uShells - 1.0);
{
  vec3 hOff = furReach(normalize(objectNormal), normalize(hLie), vHair, vUp);
  transformed += hOff - normalize(objectNormal) * dot(hOff, normalize(objectNormal)) * 0.42;
}
if (vUp > 0.0 && vPart > 0.5) transformed = vec3(0.0); // the eyes: whole pieces, in the first shell only
#endif
`;

const FRAG = /* glsl */ `
uniform vec3 uCoat, uBelly, uPoints;
uniform float uDark, uDapple, uGloss, uSeed, uWet;
uniform vec4 uFace, uSocks;
uniform mediump sampler3D uHairs;
#ifdef HORSE_NEAR
uniform sampler2D uNormals, uStrands;
#endif
${PARS}
// 1 where it is hair; how its bands of light are shifted there; what is hidden in a fold; how wet; white hair
float hOn = 0.0, hShift = 0.0, hFold = 1.0, hSoak = 0.0;
vec3 hHead(vec3 p) {
  vec2 q = p.yz - vec2(1.985, 1.165);
  return vec3(dot(q, vec2(-0.83867, 0.54464)), dot(q, vec2(0.54464, 0.83867)), p.x) / 1.04;
}
// A grey's dapples: rounds that push each other aside, as wide on a flank as over a rib. How far into one (1: its middle).
float hDapples(vec3 p, vec3 n) {
  vec3 at = p * 18.0, i = floor(at - 0.5);
  float a = 9.0, b = 9.0;
  for (int k = 0; k < 8; k++) {
    vec3 c = i + vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 q = fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 437.585);
    vec3 d = c + 0.5 + (q - 0.5) * 0.7 - at;
    d -= n * dot(d, n) * 0.75;
    float l = dot(d, d);
    if (l < a) { b = a; a = l; } else b = min(b, l);
  }
  a = sqrt(a); b = sqrt(b);
  return smoothstep(0.02, 0.42, b - a) * smoothstep(0.75, 0.15, a);
}
// How far (m) a foot's point lies under the hairline of its hoof.
float hHoof(vec3 p) { return (p.z > 0.0 ? 0.0455 + 0.448 * (p.z - 0.501) : 0.0460 + 0.467 * (p.z + 0.761)) - p.y; }
`;

const COLOUR = /* glsl */ `
float hRough = 0.6, hDull = 0.0;
{
  float hOwn = uSeed * 0.37;
  if (vPart < 0.5) {
    vec3 hWayR = normalize(vWay);
    // The hairs by themselves: read a few times along the way they lie, so they are strands and not dots.
    float hFine = 0.0;
    for (int i = 0; i < 4; i++) hFine += texture(uHairs, (vRest + hWayR * (float(i) - 1.5) * 0.0021) * 58.0 + hOwn).r;
    hFine = clamp((hFine * 0.25 - 0.45) * 1.7 + 0.5, 0.0, 1.0);
    vec4 hTuft = texture(uHairs, vRest * 9.0 + hOwn);
    float hLock = hTuft.r, hBroad;
#ifdef HORSE_NEAR
    vec4 hPic = texture(uStrands, vPic);
    hBroad = hPic.r;
    hFold = hPic.a;
#else
    hBroad = 0.5 + 0.22 * (texture(uHairs, vRest * 26.0 + hOwn).r - 0.45);
#endif
    float hKeep = 1.0, hClose = smoothstep(0.0016, 0.0004, length(fwidth(vRest))), hBare = vMask.y;
#ifdef HORSE_SHELLS
    if (vUp > 0.001) {
      if (vHair < 0.0014) discard; // hooves and bare skin have none
      vec3 hRoot = vRest * 46.0 + hOwn, hAlong = hWayR * 0.0008 * 46.0;
      vec4 hA = texture(uHairs, hRoot + hAlong), hB = texture(uHairs, hRoot - hAlong);
      float hStrand = 0.5 * (hA.r + hB.r);
      float hCut = mix(0.20, 0.80, pow(vUp, 0.8)) + (0.45 - hLock) * 0.5 * vUp + (hA.g - 0.5) * 0.2 * vUp;
      hKeep = clamp((hStrand - hCut) / clamp(fwidth(hStrand), 0.06, 1.0) + 0.5, 0.0, 1.0);
      #ifndef ALPHA_TO_COVERAGE
      hKeep = step(0.5, hKeep);
      #endif
      if (hKeep < 0.1) discard;
    }
#endif
    vec3 hAt = hHead(vRest);
    float hHeadOn = smoothstep(0.90, 1.0, vRest.z), hUnder = hHoof(vRest);
    float hFoot = vRest.y < 0.13 ? smoothstep(-0.0012, 0.0012, hUnder) : 0.0;
    // Its ground colour: darker along the top, paler and warmer under the belly, in the flank and between the legs.
    float hTop = smoothstep(0.25, 0.95, vRestN.y) * smoothstep(1.15, 1.55, vRest.y) * (1.0 - 0.6 * hHeadOn);
    float hLow = smoothstep(0.15, -0.75, vRestN.y) * smoothstep(1.32, 1.02, vRest.y) * smoothstep(0.62, 0.86, vRest.y);
    vec2 hFlankAt = vRest.yz - vec2(1.10, -0.36);
    hLow = max(hLow, 0.8 * exp(-dot(hFlankAt, hFlankAt) / 0.010));
    vec3 hBase = mix(uCoat * (1.0 - 0.24 * hTop), uBelly, 0.75 * hLow);
    float hCloud = texture(uHairs, vRest * 2.1 + hOwn).r + 0.5 * texture(uHairs, vRest * 4.7 - hOwn).r - 0.68;
    hBase *= 1.0 + 0.16 * hCloud;
    // A grey's dapples: pale rounds in a darker net, on its barrel and its quarters.
    if (uDapple > 0.0) {
      float hRound = clamp(hDapples(vRest + hOwn + hWayR * (hBroad - 0.5) * 0.012, normalize(vRestN)) + 0.10 * (hFine - 0.5), 0.0, 1.0);
      float hZone = smoothstep(0.80, 1.05, vRest.y) * (1.0 - 0.85 * hHeadOn) * (1.0 - 0.75 * hLow) * smoothstep(0.95, 0.55, vRest.z);
      hBase *= mix(1.0, mix(0.52, 1.08, hRound), uDapple * hZone * (0.45 + 0.55 * smoothstep(-0.25, 0.25, hCloud)));
    }
    // The points: they run into the coat hair by hair.
    float hPoint = clamp(vMask.x + (vMask.x > 0.004 && vMask.x < 0.996 ? (hFine - 0.5) * 0.24 + (hLock - 0.45) * 0.22 : 0.0), 0.0, 1.0) * uDark;
    vec3 hHairs = mix(hBase, uPoints, hPoint);
    // White: a star, a stripe under it, a snip; socks. Its edge is ragged hair by hair, softer on bare skin, and never the same twice.
    float hRag = (texture(uHairs, vRest * 4.1 + hOwn * 3.0).r - 0.45) * 0.009 + (hLock - 0.45) * 0.005 + (hBroad - 0.5) * 0.007 * (1.0 - hBare);
    float hX = abs(hAt.z + 0.007 * sin(hAt.x * 19.0 + uSeed * 5.0) * smoothstep(0.10, 0.30, hAt.x));
    float hStar = uFace.x > 0.0 ? length(vec2((hAt.x - 0.150) * (hAt.x < 0.150 ? 0.9 : 0.6), hX)) - uFace.x : 1.0;
    float hWide = uFace.y * (0.8 + 0.35 * smoothstep(0.42, 0.56, hAt.x) + 0.25 * smoothstep(0.30, 0.16, hAt.x));
    if (uFace.y > 0.0) hStar = min(hStar, max(hX - hWide, max(hAt.x - uFace.z, 0.150 - hAt.x)));
    if (uFace.w > 0.0) hStar = min(hStar, length(vec2((hAt.x - 0.560) * 0.7, hX)) - uFace.w);
    // Over a centimetre white hairs stand among the coloured ones, fewer and fewer: each hair is one or the other, further off a mix.
    float hAmong = (hFine - 0.5) * 0.75 * hClose + (hBroad - 0.5) * 0.45, hSoft = mix(0.42, 0.20, hClose);
    float hWhite = smoothstep(0.5 - hSoft, 0.5 + hSoft, clamp(0.5 - (hStar + hRag) / 0.018, -0.2, 1.2) + hAmong * smoothstep(0.022, 0.006, abs(hStar + hRag))) * hHeadOn * step(-0.10, hAt.y) * smoothstep(-0.05, 0.25, dot(vRestN, vec3(0.0, 0.54464, 0.83867)));
    float hSock = vRest.z > 0.0 ? (vRest.x > 0.0 ? uSocks.x : uSocks.y) : (vRest.x > 0.0 ? uSocks.z : uSocks.w);
    if (hSock > 0.0 && vRest.y < 0.70) {
      float hTo = vRest.y - hSock + 1.3 * hRag;
      hWhite = max(hWhite, smoothstep(0.5 - hSoft, 0.5 + hSoft, clamp(0.5 - hTo / 0.017, -0.2, 1.2) + hAmong * smoothstep(0.028, 0.008, abs(hTo))));
    }
    hHairs = mix(hHairs, vec3(0.62, 0.59, 0.53), hWhite);
    // The strands: each a tone of its own, dark in between.
    float hStrands = (hFine - 0.5) * (0.26 + 0.16 * hClose) + (hBroad - 0.5) * 0.40 + (hLock - 0.45) * 0.10;
    hShift = clamp((hBroad - 0.5) * 1.0 + (hFine - 0.5) * 0.6, -1.0, 1.0) * 0.22;
    hHairs *= (1.0 + hStrands) * mix(0.90, 1.12, vUp);
    // Bare skin: dark and soft; pink where the hair round it is white.
    // (a muzzle has the finest of hairs still, that catch the light)
    hBare = clamp(hBare + (hBare > 0.02 && hBare < 0.98 ? (hFine - 0.5) * 0.3 : 0.0), 0.0, 1.0);
    float hPore = texture(uHairs, vRest * 21.0 + hOwn).r - 0.45;
    vec3 hSkin = mix(vec3(0.034, 0.028, 0.026), vec3(0.30, 0.145, 0.115), hWhite) * (0.84 + 0.30 * hFine + 0.45 * hPore + 0.5 * (hLock - 0.45));
    vec3 hOut = mix(hHairs, hSkin, hBare * 0.9);
    hOn = 1.0 - 0.7 * hBare;
    hRough = mix(0.58, 0.46 + 0.25 * hPore, hBare);
    // A hoof: horn in rings, finely lined downwards; pale under a white foot; earth on it.
    if (hFoot > 0.0) {
      float hRing = sin(hUnder * 900.0 + 3.0 * hCloud) * 0.5 + 0.5, hLine = texture(uHairs, vRest * vec3(42.0, 3.0, 42.0)).r;
      vec3 hHorn = mix(vec3(0.055, 0.046, 0.040), vec3(0.34, 0.265, 0.185), hSock > 0.0 ? 0.85 : 0.0) * (0.80 + 0.12 * hRing + 0.45 * (hLine - 0.3));
      hHorn = mix(hHorn, vec3(0.13, 0.095, 0.065), 0.55 * smoothstep(0.022, 0.0, vRest.y + 0.012 * (hLock - 0.45)));
      hOut = mix(hOut, hHorn, hFoot);
      hOn *= 1.0 - hFoot;
      hRough = mix(hRough, 0.46, hFoot);
      hShift = 0.0;
    }
    // Winter: a little dried mud on the feet, up to the knees and hocks.
    float hMud = smoothstep(0.42, 0.04, vRest.y) * smoothstep(0.42, 0.80, hTuft.r * 0.5 + 0.55 * texture(uHairs, vRest * 3.7 + hOwn).r + 0.25 * smoothstep(0.16, 0.03, vRest.y));
    hOut = mix(hOut, vec3(0.150, 0.108, 0.072) * (0.8 + 0.5 * hFine), 0.55 * hMud * (1.0 - uWet));
    hOn *= 1.0 - 0.5 * hMud;
    // Rain: the coat darkens from the top down, and shines.
    hSoak = uWet * smoothstep(-0.5, 0.5, vRestN.y + 0.5 * (hLock - 0.45)) * (1.0 - 0.6 * hBare);
    hOut *= mix(vec3(1.0), 0.32 + 0.5 * sqrt(hOut), hSoak);
    hRough = mix(hRough, 0.36, hSoak);
    // The root of the tail and the skin under it swing out with the tail at a gallop: dark as the tail, and nothing shines in it.
    float hDock = smoothstep(-0.70, -0.76, vRest.z) * smoothstep(1.53, 1.49, vRest.y) * smoothstep(1.20, 1.30, vRest.y) * smoothstep(0.065, 0.040, abs(vRest.x));
    hDull = hDock * max(hBare, smoothstep(-0.83, -0.855, vRest.z));
    hOut = mix(hOut, uPoints * 0.5, 0.95 * hDull);
    hRough = mix(hRough, 0.9, hDull);
    // In the ears and the nostrils it is dark.
    hOut *= 0.35 + 0.65 * smoothstep(0.02, 0.30, vMask.w);
    diffuseColor.rgb = hOut;
    diffuseColor.a = hKeep;
  } else {
    // A big dark eye: an iris of deep brown nearly as wide as what the lids leave open, a level pupil with its small dark
    // grapes along the top, a dark rim, and at the corners a little of the white, which is brown.
    vec3 g = normalize(vWay), n = normalize(vRestN);
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), g));
    vec2 e = vec2(dot(n, side), dot(n, cross(g, side)));
    float r = length(e), a = atan(e.y, e.x);
    float hPupil = length(e / vec2(0.46, 0.235 + 0.018 * sin(e.x * 40.0) * step(0.0, e.y)));
    float hPx = max(fwidth(hPupil), 0.03);
    vec3 hIris = vec3(0.060, 0.023, 0.0085) * (0.65 + 0.75 * smoothstep(0.15, 0.62, r)) * (0.88 + 0.16 * sin(a * 31.0) * sin(a * 17.0 + 1.0));
    hIris = mix(hIris, vec3(0.006, 0.004, 0.003), smoothstep(0.70, 0.80, r));
    hIris = mix(hIris, vec3(0.085, 0.055, 0.042), smoothstep(0.82, 0.90, r));
    diffuseColor.rgb = mix(vec3(0.0016, 0.0018, 0.0026), hIris, clamp((hPupil - 1.0) / hPx + 0.5, 0.0, 1.0));
    hRough = 0.045;
  }
}
`;

const ROUGH = 'roughnessFactor = hRough;';

/** The skin finer than the points: its normal is written down in the frame of the hair's way, which left and right share mirrored. */
const NORMAL = /* glsl */ `
#ifdef HORSE_NEAR
if (vPart < 0.5) {
  vec2 hT = texture(uNormals, vPic).rg * 2.0 - 1.0;
  vec3 hF = vLie - normal * dot(vLie, normal);
  float hL = dot(hF, hF);
  if (hL > 1e-8) {
    hF *= inversesqrt(hL);
    vec3 hS = cross(normal, hF) * (vRest.x < 0.0 ? -1.0 : 1.0);
    normal = normalize(hF * hT.x + hS * hT.y + normal * sqrt(max(0.02, 1.0 - dot(hT, hT))));
  }
}
#endif
`;

const LIGHT = /* glsl */ `#include <lights_physical_pars_fragment>
uniform float uGloss2;
void RE_Direct_Horse(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  if (hOn < 0.02) {
    RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    return;
  }
  vec3 hOwn = material.diffuseContribution;
  float nl = dot(geometryNormal, directLight.direction);
  float hIn = saturate((nl + 0.16) / 1.16); // light goes into the coat and comes out a little further on
  reflectedLight.directDiffuse += hIn * hIn * directLight.color * BRDF_Lambert(hOwn);
  vec3 hHalf = normalize(directLight.direction + geometryViewDir);
  vec3 hW = normalize(vLie + vec3(1e-6));
  float hA = dot(normalize(hW + geometryNormal * (hShift + 0.10)), hHalf), hB = dot(normalize(hW + geometryNormal * (hShift - 0.16)), hHalf);
  // Along the hair the light holds together, across it it runs out over the round of the muscle.
  float hRound = saturate(dot(geometryNormal, hHalf));
  float hPale = pow(saturate(1.0 - hA * hA), 18.0) * pow(hRound, 6.0), hDeep = pow(saturate(1.0 - hB * hB), 4.0) * pow(hRound, 2.5);
  float hSide = smoothstep(-0.04, 0.40, nl) * hFold;
  float hShine = uGloss2 * mix(1.0, 1.7, hSoak) * hOn;
  // Against the light the ends of the hair along its edge glow.
  float hEdge = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  float hBack = pow(saturate(-dot(geometryViewDir, directLight.direction)), 2.0) * hEdge * hEdge * hEdge * saturate(nl + 0.75);
  reflectedLight.directSpecular += directLight.color * (hSide * hShine * (hPale * (0.022 + 0.03 * hOwn) + hDeep * (0.004 + 0.17 * hOwn)) + hBack * hOn * (0.03 + 1.1 * sqrt(hOwn)) * (0.5 + 0.5 * vUp));
}
#undef RE_Direct
#define RE_Direct RE_Direct_Horse`;

/** After the lights: how much sky it sees, and the pale bloom a coat has towards its edges. */
const SKY = /* glsl */ `
{
  float hOpen = vMask.w * mix(1.0, hFold, 0.7);
  reflectedLight.indirectDiffuse *= 0.22 + 0.78 * hOpen;
  reflectedLight.directDiffuse *= 0.72 + 0.28 * hFold;
  float hEdge = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  vec3 hAround = (iblIrradiance + irradiance) * RECIPROCAL_PI;
  // Hair mirrors the sky across the way it lies: spread out thin, in its own colour as well.
  reflectedLight.indirectSpecular *= hOpen * mix(1.0, 0.55 * uGloss * mix(1.0, 1.8, hSoak), hOn);
  reflectedLight.indirectSpecular += hOn * hOpen * hAround * (hEdge * hEdge * hEdge * (0.05 + 0.40 * material.diffuseContribution) + uGloss * 0.10 * material.diffuseContribution * hEdge);
  reflectedLight.indirectSpecular *= 1.0 - 0.95 * hDull;
  reflectedLight.directSpecular *= 1.0 - 0.95 * hDull;
}
`;

const colour = (v: string): { value: THREE.Color } => ({ value: new THREE.Color(v) });

/**
 * One horse's coat. `near`: with the pictures of its skin (the mesh of close by); `shells`: with its hair standing off it.
 */
export function horseCoat(look: HorseLook, shared: HorseUniforms, hair: THREE.Data3DTexture, pictures: HorsePictures | null, shells: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0 });
  m.name = 'horse-coat';
  if (shells) softCut(m);
  m.defines = { ...m.defines, ...(pictures && { HORSE_NEAR: '' }), ...(shells && { HORSE_SHELLS: '' }) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, {
      uCoat: colour(look.coat), uBelly: colour(look.belly), uPoints: colour(look.points),
      uDark: { value: look.dark }, uDapple: { value: look.dapple }, uGloss: { value: look.gloss }, uGloss2: { value: look.gloss }, uSeed: { value: look.seed },
      uFace: { value: new THREE.Vector4(...look.face) }, uSocks: { value: new THREE.Vector4(...look.socks) },
      uHairs: { value: hair }, uWet: wet.amount, uNormals: { value: pictures?.normal ?? null }, uStrands: { value: pictures?.coat ?? null },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>\n${BEGIN}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${SHELL}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${ROUGH}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL}`)
      .replace('#include <lights_physical_pars_fragment>', LIGHT)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${SKY}`);
  };
  m.customProgramCacheKey = () => `horse-coat-${pictures ? 'near' : 'mid'}${shells ? '-fur' : ''}`;
  return m;
}

/** The numbers of tools/horse_fine.py under the names the shader knows them by. */
export function horseGeometry(from: THREE.BufferGeometry, shells: boolean): THREE.BufferGeometry {
  const geo = shells ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  const a = from.attributes;
  geo.setAttribute('position', a.position);
  for (const [to, was] of [['normal', '_n'], ['hN', '_n'], ['hFlow', '_flow'], ['hMask', '_mask'], ['hUv', 'uv'], ['skinIndex', 'skinIndex'], ['skinWeight', 'skinWeight']]) {
    if (a[was]) geo.setAttribute(to, a[was] as THREE.BufferAttribute);
  }
  geo.setIndex(from.index);
  return geo;
}
