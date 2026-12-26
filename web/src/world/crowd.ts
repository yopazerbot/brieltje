import * as THREE from 'three';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addLife, waysOf, type Ways } from '../net/faceLife';
import { FINE, FINE_LEAN } from '../net/figureFine';
import { HAIR_FRAG, HAIR_SKY, HAIR_VERT_PARS, HAIR_WAY, hairColour, hairLights, hairVert } from '../net/hairLook';
import { type Locks, stripsOf } from '../net/hairLocks';
import { hazed } from '../net/seeThrough';
import { stickInHand } from './crowdStick';
import { intoHand, type Carrier } from './villagerHold';
import { shoulderBag } from './villagerBag';
import { addLimbs, FOLD_FRAG_PARS, FOLD_NORMAL, FOLD_SKY, FOLD_VERT_PARS, foldVert, limbWays, loadFolds } from './clothFolds';
import { weaveFrag } from './clothWeave';
import { Faces, headOf, headUniforms, LIFE_CROWD, LIFE_CROWD_PARS } from './crowdLife';
import { figureTone } from './figureTone';
import { STALL_LIGHT, stands } from './marketStands';
import { softCut } from './softCut';
import { loadArray } from './textureFiles';
import type { Kind } from './villagers';

/**
 * The villagers near the eye, on Medium and up: people with a photographed skin, eyes, hair and clothes, in place of the
 * plain figures (Yoshi, 22 Dec 2026: photorealistic everywhere). Low and phones never fetch this module or its files.
 *
 * As big games make a crowd: a few people (`LOOKS` in tools/crowd.py), several per kind of villager, all moving by the
 * villagers' own clips (the same picture of bones, world/villagers.ts), all drawn with one material from one stack of
 * pictures (tools/crowd_maps.py), and coloured by the villager's own row of the palette. So who walks where, what a
 * villager wears in which colour and everything the server knows stay as they were; only what is drawn near you
 * changes. Each look is one instanced mesh near and one with fewer triangles further off; beyond CROWD_M (villagers.ts) the plain
 * far figures go on.
 */
const URL_GLB = '/models/crowd.glb';
/** The young footballers in their kits (`KIT` in tools/crowd.py), for world/footballLife.ts */
export const URL_KIT = '/models/crowd_kit.glb';
const URL_COLOUR = '/models/crowd/colour.ktx2';
const URL_NORMAL = '/models/crowd/normal.ktx2';

/** What of the villagers the crowd is drawn with. */
export interface CrowdBase {
  bones: THREE.Texture;
  palette: THREE.Texture;
  /** How many frames lie side by side in the bone picture, and how many of its texels one takes */
  wrap: number;
  rowW: number;
  /** Per kind (its name): its number, its bones in the picture's order, and how many can be drawn */
  kinds: Map<string, { bones: string[]; clips: Kind['clips']; room: number; hold?: Carrier | null }>;
  vertPars: string;
}
export interface Look {
  near: Kind;
  mid: Kind;
}

const VERT = /* glsl */ `
#define cAt uv // three.js declares that one anyway, and with it there are sixteen, all a graphics chip takes
attribute vec2 cWhat;
varying vec2 vAt;
flat varying float vLayer;
centroid varying float vSky;
varying float vLampBack; // vLamp for a side seen from behind: the inside of a scarf or a collar
${HAIR_VERT_PARS}
${FOLD_VERT_PARS}
${LIFE_CROWD_PARS}`;
const SKIN = /* glsl */ `
mat4 vSkin = vSkinAt(aAnim.x) * (1.0 - aAnim.z) + vSkinAt(aAnim.y) * aAnim.z;
${LIFE_CROWD}
objectNormal = normalize(mat3(vSkin) * objectNormal);
// 31 is a colour of its own, in no group (tools/crowd_layout.py FIXED)
float vGroup = cWhat.x > 30.5 && cWhat.x < 31.5 ? 0.0 : floor(cWhat.x / 16.0);
// Hair under a hat (tools/hair_cuts.py): gone while the hat is on (9), or pressed down (from 10 on, by 6 mm more each)
bool vHat = (int(aLook.y + 0.5) & 4) != 0;
bool vHidden = vGroup > 8.5 ? vHat && vGroup < 9.5 : vGroup > 0.5 && ((int(aLook.y + 0.5) >> (int(vGroup) - 1)) & 1) == 0;
vSlot = cWhat.x > 30.5 && cWhat.x < 31.5 ? 31.0 : mod(cWhat.x, 16.0);
vRow = aAnim.w;
vAt = cAt;
vLayer = cWhat.y;
vFade = aLook.x;
vLamp = vLampAt((vSkin * vec4(position, 1.0)).xyz, objectNormal);
vLampBack = vLampAt((vSkin * vec4(position, 1.0)).xyz, -objectNormal);
${hairVert('mat3(instanceMatrix) * mat3(vSkin) * s')}
${foldVert((b) => `vBone(${b}, aAnim.x) * (1.0 - aAnim.z) + vBone(${b}, aAnim.y) * aAnim.z`)}
`;

export const CROWD_FRAG = /* glsl */ `
uniform highp sampler2D uPal;
uniform mediump sampler2DArray uColour;
uniform mediump sampler2DArray uNormal;
uniform mediump sampler2DArray figFine;
flat varying float vSlot;
flat varying float vRow;
flat varying float vLayer;
varying vec2 vAt;
// Taken inside the triangle, also where a pixel's middle lies beside it (soft edges): run on past the edge of a lip or a lid it came to three and more, a white dot.
centroid varying float vSky;
varying float vFade;
${FOLD_FRAG_PARS}
float figSkin = 0.0, figFuzz = 0.0;
${weaveFrag(FINE, FINE_LEAN)}
// A face lies on its side in its picture (u from the brow down to the chin, v across, the same in every skin): how far a place is
// from a spot in it, its size being 1.
float cSpot(vec2 at, vec2 size) { vec2 d = (vec2(vAt.x, abs(vAt.y - 0.5)) - at) / size; return exp(-dot(d, d)); }
`;

export const CROWD_COLOUR = /* glsl */ `
int cSlot = int(vSlot + 0.5);
float cHairy = 0.0, cLid = 1.0, cPx1 = 1.0, cMatt = -1.0, cNail = 0.0;
bool cHand = vLayer > 20.5; // a bare hand (tools/hand_paint.py)
int cLay = int(floor(vLayer + 0.5)), cOf = weaveOf(cLay, cSlot); // which cloth (world/clothWeave.ts)
vec4 cPores = vec4(0.5, 0.5, 0.07, 0.6), cFlesh = vec4(0.5, 0.5, 0.01, 0.5); // net/figureFine.ts: far off, only how rough they make it
vec3 cBase = cSlot == 31 ? vec3(0.5) : texelFetch(uPal, ivec2(cSlot, int(vRow + 0.5)), 0).rgb;
if (cSlot == 0) {
  // The palette's skins were picked for the plain figures. A real one sends back two fifths of the light at most and a fifteenth at
  // least, and green and blue with its red: without those a brown skin was orange, and a dark one black in the shade. With too much
  // blue the palest was lilac under a clear sky. (The horde's are green or grey, and stay it.)
  float cHow = max(dot(cBase, vec3(0.3, 0.6, 0.1)), 1e-3);
  cBase.g = max(cBase.g, cBase.r * 0.545);
  cBase.b = max(cBase.b, cBase.g * 0.64);
  if (cBase.r > cBase.g * 1.2) {
    cBase.g = min(cBase.g, cBase.r * 0.7);
    cBase.b = min(cBase.b, cBase.g * 0.73);
  }
  cBase *= 0.478 * pow(cHow, 0.6) / max(dot(cBase, vec3(0.3, 0.6, 0.1)), 1e-3);
}
if (vLayer > -0.5) {
  vec4 cPic = texture(uColour, vec3(vAt, vLayer));
  // Hair and lashes: cut at their edge, which a smaller copy of the picture would thin.
  vec2 cPx = fwidth(vAt) * 1024.0;
  cPx1 = max(cPx.x, cPx.y);
  if (vLayer > 9.5 && cPic.a * (1.0 + 0.3 * max(0.0, log2(max(cPx.x, cPx.y)))) < 0.42) discard;
  if (vLayer > 6.5 && vLayer < 8.5 && (cSlot == 4 || cSlot == 31)) { // the shoes (tools/shoe_paint.py)
    cMatt = cPic.a;
    if (cSlot == 4 && (vLayer > 7.5 || vAt.y > 0.5) && cBase.g > 0.3) cBase = vec3(0.25, 0.125, 0.052); // no white leather ones: tan
  }
  if (cOf >= 0 && cSlot != 31) cPic.rgb = vec3(dot(cPic.rgb, vec3(0.3, 0.6, 0.1))); // cloth to be dyed is grey; the picture's compression gave it a tinge here and there
  if (cSlot == 0 && vLayer > 9.5 && vAt.x < 0.55 && vFold.z > 0.0) cPic.rgb = mix(cPic.rgb, textureLod(uColour, vec3(0.342, vAt.y > 0.5 ? 0.558 : 0.442, vLayer), 4.5).rgb * vec3(0.95, 0.87, 0.86), vFold.z); // a lid that comes down: what its fold held is a few dark points of the picture, so it is as the skin under the eye
  if (cSlot == 0 && vLayer > 9.5 && !cHand) { // so it did a face, lilac here and green there: only what is really red stays, lips and ears
    float cGrey = dot(cPic.rgb, vec3(0.3, 0.6, 0.1));
    vec3 cTint = cPic.rgb - cGrey;
    cPic.rgb = cGrey + cTint * smoothstep(0.05, 0.3, length(cTint) / max(cGrey, 1e-3));
  }
  if (weaveOther(cLay, cSlot)) cPic.rgb = mix(vec3(0.5), cPic.rgb, 0.4); // the jeans' cut in another cloth: no fades
  cBase *= cPic.rgb * 2.0;
  if (cOf >= 0) cBase += WEAVE_TONE[cOf].w * max(cPic.rgb * 2.0 - 1.0, 0.0); // where it is worn the dye is gone (the photograph's few ends of copper thread, its alpha, stay out: orange specks on a thigh)
  if (cSlot == 0 && vLayer > 9.5) {
    float cTile = 1.0;
    if (cHand) { // four times as large in its picture as a face is; its palm and nails are lighter than a dark skin
      cTile = 0.24;
      cNail = clamp((0.79 - cPic.a) * 16.0, 0.0, 1.0);
      float cTan = dot(texelFetch(uPal, ivec2(0, int(vRow + 0.5)), 0).rgb, vec3(0.3, 0.6, 0.1));
      cBase = mix(cBase, cPic.rgb * vec3(0.64, 0.37, 0.27), clamp((1.0 - cPic.a) * 6.7, 0.0, 1.0) * 0.6 * (1.0 - smoothstep(0.05, 0.3, cTan)));
    } else cHairy = clamp((1.0 - cPic.a) * 2.5, 0.0, 1.0); // the scalp's stubble, a shade under the brows
    vec2 cDx = dFdx(vAt), cDy = dFdy(vAt);
    if (cPx1 < 9.0) {
      cPores = textureGrad(figFine, vec3(vAt * 28.0 * cTile, 0.0), cDx * 28.0 * cTile, cDy * 28.0 * cTile);
      cFlesh = textureGrad(figFine, vec3(vAt * 7.0 * cTile, 1.0), cDx * 7.0 * cTile, cDy * 7.0 * cTile);
      // A crease or a pore in the picture is darker than what lies round it: no shine in there, and less light, or a face is flat.
      float cRound = dot(textureLod(uColour, vec3(vAt, vLayer), log2(max(cPx1, 1.0)) + 3.5).rgb, vec3(1.0));
      figOil = clamp(dot(cPic.rgb, vec3(1.0)) / max(cRound, 0.05), 0.55, 1.1);
      cBase *= pow(figOil, 0.65);
      figOil *= figOil * (0.72 + 0.56 * cFlesh.a) * (0.8 + 0.4 * cPores.a);
      // Blood runs nearer to the skin in some places than in others.
      cBase *= 1.0 + (cFlesh.a - 0.5) * vec3(0.06, -0.12, -0.13) + (cPores.a - 0.6) * 0.16;
    }
    // Every face has more of it in the cheeks, the nose and the ears, and least on the brow.
    if (vAt.x < 0.55 && !cHand) {
      float cRed = cSpot(vec2(0.35, 0.08), vec2(0.035, 0.04)) + 0.55 * cSpot(vec2(0.338, 0.0), vec2(0.024, 0.02)) + 0.7 * cSpot(vec2(0.31, 0.2), vec2(0.04, 0.03));
      cBase *= vec3(1.0, 1.0, 0.99) + cRed * vec3(0.015, -0.07, -0.06) + cSpot(vec2(0.24, 0.0), vec2(0.035, 0.09)) * vec3(0.0, 0.012, -0.03);
    }
  }
  // The eyes' picture has blue-green irises: brown ones for a dark skin and for half of the others, grey-blue for the rest.
  if (cSlot == 31 && vLayer > 9.5) {
    cLid = clamp((texture(uColour, vec3(vAt + vFold.xy, vLayer)).a - 0.6) * 2.5, 0.0, 1.0); // what the lids and the lashes let through to it, turned or not (net/faceLife.ts; 1 is once round the picture)
    float cLum = dot(cBase, vec3(0.3, 0.6, 0.1));
    float cIris = smoothstep(0.1, 0.4, (cBase.g - cBase.r) / max(cLum, 0.004)); // by its hue, the dark ring round the pupil too
    float cTan = texelFetch(uPal, ivec2(0, int(vRow + 0.5)), 0).g;
    vec3 cEye = cTan < 0.28 ? vec3(0.12, 0.052, 0.024) : fract(vRow * 0.618) < 0.5 ? vec3(0.21, 0.093, 0.04) : vec3(0.19, 0.245, 0.285);
    cBase = mix(cBase * vec3(0.8, 0.76, 0.73), cLum * cEye, cIris); // the white of an eye is no white: a dark face's eyes seemed lit
  }
}
if (cOf >= 0) cBase = woven(cOf, cLay, vAt, cBase);
if (cSlot == 14) cBase = vAt.y > 0.75 ? vec3(0.5, 0.44, 0.36) : cBase * 0.12; // the edge of the teeth, and the lips' colour deep in the mouth (tools/face_life.py)
if (cSlot == 1) cBase.gb = max(cBase.gb, cBase.r * vec2(0.38, 0.22)); // red hair is copper, never pure red (a warm lamp made it so)
if (cHairy > 0.0) cBase = mix(cBase, texelFetch(uPal, ivec2(1, int(vRow + 0.5)), 0).rgb * 0.7, cHairy * 0.9);
figOil *= 1.0 - 0.8 * cHairy; // the roots of hair don't mirror the sky as skin does
diffuseColor.rgb = cBase;
bool cCloth = cSlot == 2 || cSlot == 3 || cSlot == 5 || cSlot == 6 || (cSlot == 31 && cOf >= 0);
figSkin = cSlot == 0 ? 1.0 : 0.0;
figFuzz = cOf >= 0 ? WEAVE_FUZZ[cOf] : cCloth ? 1.0 : 0.0;
figHair = cSlot == 1 && vLayer > 15.5 ? 1.0 : 0.0;
// Skin has down and pores, hair and cloth end in fibres: seen along them they mirror far less than a smooth thing. At full
// strength every jaw, collar and cap had a line of light round it.
float cDull = cSlot == 0 ? 0.8 : cSlot == 1 ? 0.9 : cCloth ? 0.6 : 0.0;
`;
export const CROWD_ROUGH = /* glsl */ `
roughnessFactor = cSlot == 0 ? 0.6 : cSlot == 1 ? 0.52 : cSlot == 4 ? 0.55 : cSlot == 31 ? (vLayer > 9.5 ? mix(0.1, 0.42, smoothstep(2.0, 12.0, cPx1)) : 0.8) : cSlot == 10 ? 0.4 : cSlot == 11 || cSlot == 8 ? 0.35 : 0.9;
if (cMatt >= 0.0) roughnessFactor = cMatt;
if (cOf >= 0) roughnessFactor = WEAVE[cOf].w;
if (cSlot == 0) roughnessFactor -= 0.27 * cNail;
if (cSlot == 0 && vLayer > 9.5 && vAt.x < 0.55 && !cHand) { // a face: oilier on the nose and the middle of the brow, wet on the lips and the lids' edge
  float cLips = cSpot(vec2(0.402, 0.0), vec2(0.017, 0.027));
  roughnessFactor -= 0.1 * cSpot(vec2(0.34, 0.0), vec2(0.016, 0.014)) + 0.05 * cSpot(vec2(0.24, 0.0), vec2(0.03, 0.05)) + 0.17 * cLips + 0.2 * cSpot(vec2(0.306, 0.053), vec2(0.005, 0.014));
  roughnessFactor += 0.1 * (0.5 - cFlesh.a);
}
`;
export const CROWD_NORMAL = /* glsl */ `
float cFace = faceDirection;
// Cloth pushed over itself in the hollow of an arm shows a face's back there: it is the outside all the same, not a lining.
if (cCloth && cFace < 0.0 && dot(normal, vViewPosition) < 0.0) { normal = -normal; cFace = 1.0; }
bool cFine = cSlot == 0 && vLayer > 9.5;
if ((vLayer > -0.5 && vLayer < 9.5) || cFine || cOf >= 0) {
  figPlain = normal;
  if (cCloth) figEven = normal; // light that grazes a fold's far side still gets there from its near one
  vec3 cN;
  if (cFine) {
    vec2 cLean = ((cPores.xy * 2.0 - 1.0) + (cFlesh.xy * 2.0 - 1.0) * 0.5) * 0.6;
    vec2 cLost = cPores.xy * 2.0 - 1.0, cLess = cFlesh.xy * 2.0 - 1.0;
    // What a pixel holds of it and can't show makes the shine broader instead.
    float cVary = 0.36 * (max(0.0, cPores.z - dot(cLost, cLost)) + 0.25 * max(0.0, cFlesh.z - dot(cLess, cLess)));
    roughnessFactor = pow(pow(roughnessFactor, 4.0) + cVary, 0.25);
    cN = vec3(cLean * (1.0 - cNail), 1.0);
    if (cHand) {
      vec3 cFold = texture(uNormal, vec3(vAt, 10.0)).xyz * 2.0 - 1.0;
      cN.xy += cFold.xy / max(cFold.z, 0.3);
    }
  } else {
    cN = vLayer > -0.5 ? texture(uNormal, vec3(vAt, vLayer)).xyz * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
    if (cOf >= 0) { // the threads on it, and as on skin: what a pixel can't show of them makes it rougher
      vec2 cLean = cThreads.xy * 2.0 - 1.0;
      cN = vec3(cN.xy / max(cN.z, 0.3) + cLean * WEAVE[cOf].z, 1.0);
      roughnessFactor = pow(pow(roughnessFactor, 4.0) + WEAVE[cOf].z * WEAVE[cOf].z * max(0.0, cThreads.z - dot(cLean, cLean)), 0.25);
    }
  }
  // The picture's own ways over the surface, from how it runs across the pixels (as three.js does it); v runs down in it.
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(vAt) * vec2(1.0, -1.0), st1 = dFdy(vAt) * vec2(1.0, -1.0);
  vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
  vec3 cT = q1p * st0.x + q0p * st1.x, cB = q1p * st0.y + q0p * st1.y;
  float cD = max(dot(cT, cT), dot(cB, cB));
  float cS = cD == 0.0 ? 0.0 : inversesqrt(cD) * cFace;
  normal = normalize(cT * cS * cN.x + cB * cS * cN.y + normal * max(cN.z, 0.2));
}
${FOLD_NORMAL}`;
/**
 * What of the sky a point sees past its own body, as the tool measured it with the arms hanging: all of what comes from all
 * round goes by it, and a little of a lamp's or the sun's (their shadows aren't drawn on it). Never none: the arms move
 * away, and cloth beside cloth still lights it (a jacket's sides stood pitch black in the shade). An eye lies in the shade of
 * its lids whatever the light, or it seems to glow in a dim room.
 */
export const CROWD_SKY = /* glsl */ `
float cAlong = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
cAlong *= cAlong;
float cMirror = cSlot == 10 && vLayer > 9.5 ? 0.1 : 1.0 - cDull * cAlong * cAlong; // hardly any in lashes: on a shut lid they were a line of light
reflectedLight.indirectDiffuse *= (0.34 + 0.66 * vSky) * cLid;
reflectedLight.indirectSpecular *= vSky * vSky * cLid * cLid * cMirror;
reflectedLight.directDiffuse *= (0.55 + 0.45 * vSky) * cLid;
reflectedLight.directSpecular *= vSky * cLid * cMirror;
${FOLD_SKY}if (cSlot == 0) reflectedLight.indirectSpecular *= 0.75 * figOil;
if (cSlot == 0 || cCloth) {
  // Neither skin nor cloth burns out: what a lamp close by gives it bends off under white and keeps its colour, as a camera's film does.
  float cLit = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3(0.2126, 0.7152, 0.0722)) * figWhite;
  float cFrom = cSlot == 0 ? 0.46 : 0.55, cOver = cSlot == 0 ? 0.32 : 0.65;
  float cBend = cLit > cFrom ? (cFrom + cOver * (1.0 - exp((cFrom - cLit) / cOver))) / cLit : 1.0;
  reflectedLight.directDiffuse *= cBend;
  reflectedLight.indirectDiffuse *= cBend;
  reflectedLight.directSpecular *= cBend;
  reflectedLight.indirectSpecular *= cBend;
} else if (cSlot != 1) {
  // The rim of a pair of glasses, a buckle or an eye shines in the light of a torch or a lamp; it doesn't flare as the lamp
  // itself does. So all it throws back together stays near where the picture's glow begins (figShine, bloom.ts).
  float cShine = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3(0.2126, 0.7152, 0.0722)) * figWhite;
  float cHold = cShine > figShine ? figShine / cShine : 1.0;
  reflectedLight.directDiffuse *= cHold;
  reflectedLight.indirectDiffuse *= cHold;
  reflectedLight.directSpecular *= cHold;
  reflectedLight.indirectSpecular *= cHold;
}
`;

function crowdMaterial(base: CrowdBase, colour: THREE.Texture, normal: THREE.Texture, heads: ReturnType<typeof headUniforms>, joints?: number[][]): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uStall: stands.lamps, uBones: { value: base.bones }, uWrap: { value: base.wrap }, uRowW: { value: base.rowW }, uPal: { value: base.palette }, uColour: { value: colour }, uNormal: { value: normal }, uLimb: { value: limbWays(joints) },
    }, heads, figureTone);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${base.vertPars}\n${VERT}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${SKIN}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = lifeMoved(transformed, fract(aLook.w) / 0.9);\ntransformed = vHidden ? vec3(0.0) : (vSkin * vec4(vHat && vGroup > 9.5 ? transformed - normal * 0.006 * (vGroup - 9.0) : transformed, 1.0)).xyz;');
    shader.fragmentShader = hazed(shader.fragmentShader, 'vFade')
      .replace('#include <common>', `#include <common>\nvarying float vLamp;\nvarying float vLampBack;\n${CROWD_FRAG}\n${HAIR_FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${hairColour(CROWD_COLOUR)}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${CROWD_ROUGH}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${CROWD_NORMAL}\n${HAIR_WAY}`)
      .replace('#include <lights_physical_pars_fragment>', hairLights)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${STALL_LIGHT.replace('vLamp', '(gl_FrontFacing ? vLamp : vLampBack)')}\n${CROWD_SKY}\n${HAIR_SKY}`);
  };
  m.customProgramCacheKey = () => 'crowd';
  return softCut(m); // the strands' ends
}

let pictures: Promise<{ colour: THREE.Texture; normal: THREE.Texture } | null> | null = null;
/** The stack of pictures (tools/crowd_maps.py), once for the villagers and the zombies (world/horde.ts); null where it can't be used. */
export function crowdPictures(renderer: THREE.WebGLRenderer): Promise<{ colour: THREE.Texture; normal: THREE.Texture } | null> {
  return (pictures ??= ownPictures(renderer));
}
/** The same for a renderer of its own (the character screen's): the compressed pictures belong to the one they were loaded for. */
export function ownPictures(renderer: THREE.WebGLRenderer): Promise<{ colour: THREE.Texture; normal: THREE.Texture } | null> {
  loadFolds(figureTone);
  return Promise.all([loadArray(URL_COLOUR, renderer), loadArray(URL_NORMAL, renderer)]).then(([colour, normal]) => {
    if (!colour || !normal) return null;
    for (const t of [colour, normal]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; // the knitting repeats
      t.anisotropy = 4;
      t.needsUpdate = true;
    }
    return { colour, normal };
  });
}

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
/** An attribute as it is in the file with `more` behind it, `size` numbers a point. */
function longer(a: Attr, more: THREE.TypedArray, size = a.itemSize): Attr {
  const [from, step, first] = 'data' in a ? [a.data.array, a.data.stride, a.offset] : [a.array, a.itemSize, 0];
  const all = new (more.constructor as new (n: number) => THREE.TypedArray)(a.count * size + more.length);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) all[i * size + c] = from[i * step + first + c];
  all.set(more, a.count * size);
  return size === a.itemSize ? new THREE.BufferAttribute(all, size, a.normalized) : new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(all, size), a.itemSize, 0, a.normalized);
}

/** The file with its people's hair on: their locks are only lines in it (net/hairLocks.ts); and with what their faces can do (`life`, net/faceLife.ts). */
export async function withHair(gltf: GLTF): Promise<GLTF> {
  const all: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => void ((o.userData.locks || o.userData.life) && all.push(o as THREE.Mesh)));
  const read = (of: { view: number }) => gltf.parser.getDependency('bufferView', of.view) as Promise<ArrayBuffer>;
  for (const mesh of all) {
    if (mesh.userData.life) mesh.userData.life = waysOf(await read(mesh.userData.life), mesh.userData.life.n);
    const locks = mesh.userData.locks as Locks & { view: number };
    if (!locks) continue;
    const s = stripsOf(await read(locks), locks);
    const g = mesh.geometry, at = g.attributes as Record<string, Attr>, n = at.position.count;
    const joints = at.skinIndex ? 'skinIndex' : 'joints_0';
    const old = g.index!.array, index = new (n + s.position.length / 3 < 65536 ? Uint16Array : Uint32Array)(old.length + s.index.length);
    index.set(old);
    for (let i = 0; i < s.index.length; i++) index[old.length + i] = s.index[i] + n;
    for (const [name, more, size] of [['position', s.position, 3], ['normal', s.normal, 4], ['uv', s.at, 2], ['uv1', s.what, 2], ['color', s.lock, 4], [joints, s.joints, 4], ['skinWeight', s.weights, 4]] as const) {
      g.setAttribute(name, longer(at[name], more, size));
    }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    delete mesh.userData.locks;
  }
  return gltf;
}

/** A figure's shape from the file (tools/crowd.py): `bone` gives a bone's number in the bone picture for its name in the file; `hold`: its arm that carries, if it has one. */
export function crowdGeometry(src: THREE.Mesh, bone: (name: string) => number, hold?: Carrier | null): THREE.BufferGeometry {
  const from = src.geometry.attributes;
  if (src.userData.kind === 'elder') stickInHand(from.position, from.normal, from.uv1, src.geometry.index!);
  if (src.userData.kind === 'man') shoulderBag({ position: from.position, normal: from.normal, what: from.uv1, joint: from.skinIndex ?? from.joints_0, weight: from.skinWeight, sky: from.color }, src.geometry.index!, src.userData.bones as string[]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', from.position);
  geo.setAttribute('normal', from.normal);
  geo.setAttribute('cAt', from.uv);
  geo.setAttribute('cWhat', from.uv1);
  const n = from.position.count;
  const shade = new Uint8Array(n * 4);
  const map = (src.userData.bones as string[]).map((b) => Math.max(0, bone(b)));
  const ids = new Uint8Array(n * 4);
  const joint = (from.skinIndex ?? from.joints_0) as THREE.BufferAttribute;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 4; c++) shade[i * 4 + c] = Math.round(from.color.getComponent(i, c) * 255); // the sky it sees; the rest is the hair's (net/hairLook.ts)
    for (let c = 0; c < 4; c++) ids[i * 4 + c] = map[joint.getComponent(i, c)] ?? 0;
  }
  if (hold) intoHand(src.userData.kind as string, hold, from.position, from.normal, from.uv1, ids);
  geo.setAttribute('cLock', new THREE.BufferAttribute(shade, 4, true));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
  geo.setAttribute('skinWeight', from.skinWeight);
  geo.setIndex(src.geometry.index);
  if (src.userData.joints && !src.name.endsWith('_mid')) {
    const { joints, bones, life } = src.userData as { joints: number[][]; bones: string[]; life?: Ways };
    addLimbs(geo, joints, bone);
    addLife(geo, life, joints, bones, bone);
  }
  return geo;
}

/** The crowd's looks per kind of villager (its name), or null where the pictures can't be used. */
export async function loadCrowd(base: CrowdBase, renderer: THREE.WebGLRenderer, url = URL_GLB): Promise<{ looks: Map<string, Look[]>; group: THREE.Group } | null> {
  const [gltf, pictures] = await Promise.all([new GLTFLoader().loadAsync(url).then(withHair), crowdPictures(renderer)]);
  if (!pictures) return null;
  const group = new THREE.Group();
  group.name = 'crowd';
  const looks = new Map<string, Look[]>();
  const made = new Map<string, Kind>();
  const nodes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) nodes.push(o as THREE.Mesh);
  });
  // All kinds stand the same way in the file, within a degree or two: one's limbs do for all.
  const heads = headUniforms();
  const material = crowdMaterial(base, pictures.colour, pictures.normal, heads, nodes[0]?.userData.joints as number[][] | undefined);
  for (const src of nodes) {
    const kind = src.userData.kind as string;
    const of = base.kinds.get(kind);
    if (!of) continue;
    const geo = crowdGeometry(src, (b) => of.bones.indexOf(`${kind}_${b}`), of.hold);
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(of.room * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const look = new THREE.InstancedBufferAttribute(new Float32Array(of.room * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAnim', anim);
    geo.setAttribute('aLook', look);
    const nr = [...base.kinds.keys()].indexOf(kind), life = new Faces(of.room, nr, look, of.clips);
    headOf(heads, nr, src.userData.turns as number[][] | undefined, of.bones.indexOf(`${kind}_Neck`), of.bones.indexOf(`${kind}_Head`));
    geo.setAttribute('aLife', life.at);
    geo.setAttribute('uv', geo.attributes.cAt).deleteAttribute('cAt'); // VERT
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), kind === 'cyclist' ? 1.5 : 1.3);
    const mesh = new THREE.InstancedMesh(geo, material, of.room);
    mesh.count = 0;
    mesh.visible = false;
    mesh.castShadow = false; // a patch on the ground instead (world/figureShadows.ts)
    mesh.receiveShadow = true;
    mesh.userData.ignoreRay = true;
    mesh.userData.noAO = true;
    mesh.raycast = () => {};
    mesh.name = `crowd-${src.name}`;
    group.add(mesh);
    made.set(src.name, { mesh, clips: of.clips, anim, look, life: src.userData.turns ? life : undefined, ways: [] });
  }
  for (const src of nodes) {
    const near = made.get(src.name);
    const mid = made.get(`${src.name}_mid`);
    if (!near || !mid) continue;
    const kind = src.userData.kind as string;
    looks.set(kind, [...(looks.get(kind) ?? []), { near, mid }]);
  }
  return { looks, group };
}
