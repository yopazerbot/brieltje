import * as THREE from 'three';
import { softCut } from './softCut';

/**
 * The coat of the home's cats (world/cats.ts), worked out in the shader from numbers the points carry (tools/cats.py):
 * where stripes fall, where a cat with white is white, what is dark skin, and how open to the sky it lies. Without
 * `fur` it is the smooth cat of Low and of further off; with it, a shell of its fur. world/fur.ts itself is handed in
 * by world/cats.ts, which fetches it on Medium and up only.
 */
export interface Fur {
  FUR_HAIR: string;
  FUR_LIGHT: string;
  FUR_REACH: string;
  hair: THREE.Data3DTexture;
}

export interface CatLook {
  /** Its ground colour, its stripes, its paler underside, its nose and its eyes */
  coat: string;
  stripe: string;
  pale: string;
  nose: string;
  eyes: string;
  /** How clearly it is striped (0: one colour), and whether it has white */
  stripes: number;
  white: number;
}

const FUR_MAX = 0.03; // m, as tools/cats.py

const pars = (fur: Fur | null) => /* glsl */ `
attribute vec4 cN;
attribute vec4 cFlow;
attribute vec4 cMask;
attribute float cBand;
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vGaze;
varying vec3 vLie;
varying vec4 vMask;
varying float vBand;
varying float vUp;
varying float vHair;
flat varying float vPart;
${fur ? `uniform float uShells;\n${fur.FUR_REACH}` : ''}`;
const BEGIN = /* glsl */ `
vPart = floor(cN.w * 127.0 + 0.5);
vRest = position;
vRestN = cN.xyz;
vGaze = cFlow.xyz;
vMask = cMask;
vBand = cBand;
vHair = cFlow.w * ${FUR_MAX.toFixed(3)};
vUp = 0.0;
vec3 cLie = cFlow.xyz;
#ifdef USE_SKINNING
cLie = mat3(skinMatrix) * cLie;
#endif
vLie = normalMatrix * cLie;
`;
const SHELL = /* glsl */ `
vUp = float(gl_InstanceID) / max(1.0, uShells - 1.0);
transformed += furReach(normalize(objectNormal), normalize(cLie), vHair, vUp);
if (vUp > 0.0 && vPart > 0.5) transformed = vec3(0.0); // nose, eyes, claws and whiskers: whole pieces, in the first shell only
`;

const frag = (fur: Fur | null) => /* glsl */ `
uniform vec3 uCoat, uStripe, uPale, uNose, uEyes;
uniform float uStripes, uWhite, uPupil, uShown;
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vGaze;
varying vec3 vLie;
varying vec4 vMask;
varying float vBand;
varying float vUp;
varying float vHair;
flat varying float vPart;
${fur ? fur.FUR_HAIR : 'float furOn = 0.0;'}`;
const colour = (fur: boolean) => /* glsl */ `
{
  furOn = vPart < 0.5 ? 1.0 : 0.0;
  vec4 cHair = vec4(0.5);
  float cLock = 0.45, cLong = 0.0, cKeep = 1.0;
  ${fur ? 'cKeep = furHair(vRest, vHair, vUp, cHair, cLock, cLong);' : ''}
  if (furOn > 0.5) {
    if (cKeep < 0.1) discard;
    // Stripes: never quite straight or alike, thinning out and breaking up on the way down, their edges hair by hair.
    vec3 q = vRest;
    float cWave = 0.22 * sin(q.y * 47.0 + q.z * 19.0 + 3.0 * sin(q.x * 31.0)) + 0.13 * sin(q.z * 71.0 - q.y * 38.0 + 1.7);
    float cBreak = 0.5 * sin(q.y * 83.0 + q.z * 57.0 + 2.0 * sin(q.z * 29.0 + q.x * 40.0)) + 0.4 * sin(q.z * 118.0 - q.y * 64.0 + 0.6);
    float cLine = sin(6.2832 * (vBand + cWave)) + 0.45 * sin(6.2832 * (vBand * 0.5 + 0.7 * cWave)) + 0.45 * cBreak + (cHair.g - 0.5) * 1.1 + (cLock - 0.45) * 0.8;
    // Where the count jumps (the neck into the head, a leg into the body) they would pack together: there they stop.
    float cPack = smoothstep(55.0, 100.0, fwidth(vBand) / max(1e-6, length(fwidth(vRest))));
    float cStripe = clamp(mix(smoothstep(0.15, 1.25, cLine), 0.25, cPack) + (vMask.y - 0.5) * 2.4, 0.0, 1.0) * uStripes;
    vec3 cBase = mix(uCoat, uPale, clamp((0.5 - vMask.y) * 1.9, 0.0, 1.0) * 0.75);
    // A striped cat's hairs are banded themselves: light and dark tips through one another.
    cBase *= 1.0 + uStripes * (cHair.g - 0.5) * 0.45;
    vec3 cCoat = mix(cBase, uStripe, cStripe);
    cCoat = mix(cCoat, 0.4 * uPale + 0.6 * mix(uNose, vec3(0.14, 0.11, 0.10), 0.5), 0.6 * (1.0 - smoothstep(0.0, 0.07, vMask.y))); // skin shows inside its ears
    float cWhite = uWhite * smoothstep(0.35, 0.65, vMask.x + (cHair.g - 0.5) * 0.25);
    cCoat = mix(cCoat, vec3(0.66, 0.63, 0.58), cWhite);
    cCoat *= ${fur ? 'furShade(cHair, cLock, cLong, vHair, vUp)' : '0.84'}; // the dark between the hairs
    diffuseColor.rgb = mix(cCoat, vec3(0.020, 0.015, 0.013), vMask.z * 0.92);
    diffuseColor.a = cKeep;
  } else if (vPart < 1.5) diffuseColor.rgb = uNose;
  else if (vPart < 2.5) {
    // An eye: a slit of a pupil by day, wide and round at night, in an iris with a dark rim.
    vec3 g = normalize(vGaze), n = normalize(vRestN);
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), g));
    vec2 e = vec2(dot(n, side), dot(n, cross(g, side)));
    float r = length(e);
    float w = mix(0.17, 0.60, uPupil), h = mix(0.62, 0.68, uPupil);
    float slit = length(e / vec2(w, h));
    float px = max(fwidth(slit), 0.02);
    vec3 iris = uEyes * (0.62 + 0.55 * smoothstep(0.75, 0.2, r)) * (0.96 + 0.08 * sin(atan(e.y, e.x) * 23.0));
    iris = mix(iris, vec3(0.012, 0.010, 0.008), smoothstep(0.78, 0.92, r));
    diffuseColor.rgb = mix(vec3(0.004), iris, clamp((slit - 1.0) / px + 0.5, 0.0, 1.0));
  } else if (vPart < 4.5) diffuseColor.rgb = vec3(0.30, 0.27, 0.24);
  else {
    // A whisker is thinner than a pixel from two steps away on: it thins out instead of breaking up.
    diffuseColor.rgb = vec3(0.75);
    float a = clamp(0.0011 / max(1e-5, length(fwidth(vRest)) * 0.6), 0.0, 1.0);
    #ifdef ALPHA_TO_COVERAGE
    diffuseColor.a = a;
    if (a < 0.12) discard;
    #else
    if (a < 0.7) discard;
    #endif
  }
}
`;
const ROUGH = /* glsl */ `
roughnessFactor = vPart < 0.5 ? 0.85 : vPart < 1.5 ? 0.45 : vPart < 2.5 ? 0.05 : 0.5;
`;
const SKY = /* glsl */ `
reflectedLight.indirectDiffuse *= 0.3 + 0.7 * vMask.w;
reflectedLight.indirectSpecular *= furOn > 0.5 ? 0.25 * vMask.w : vMask.w;
reflectedLight.directDiffuse *= 0.6 + 0.4 * vMask.w;
`;

export interface CatUniforms {
  uPupil: { value: number };
  uShown: { value: number };
  uShells: { value: number };
}

/** One cat's material; `shared` holds what changes as it goes, for its smooth and its furry one alike. */
export function catCoat(look: CatLook, shared: CatUniforms, fur: Fur | null): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0 });
  if (fur) softCut(m);
  const c = (v: string) => ({ value: new THREE.Color(v) });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, {
      uCoat: c(look.coat), uStripe: c(look.stripe), uPale: c(look.pale), uNose: c(look.nose), uEyes: c(look.eyes),
      uStripes: { value: look.stripes }, uWhite: { value: look.white }, uHairs: { value: fur?.hair ?? null },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${pars(fur)}`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>\n${BEGIN}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${fur ? SHELL : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${frag(fur)}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (uShown < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) >= uShown) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${colour(!!fur)}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${ROUGH}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${SKY}`);
    if (fur) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', fur.FUR_LIGHT);
  };
  m.customProgramCacheKey = () => `cat-coat-${fur ? 'fur' : 'smooth'}`;
  return m;
}

/** The numbers of tools/cats.py under the names the shader knows them by. */
export function catGeometry(from: THREE.BufferGeometry, shells: boolean): THREE.BufferGeometry {
  const geo = shells ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  const a = from.attributes;
  geo.setAttribute('position', a.position);
  for (const [to, was] of [['normal', '_n'], ['cN', '_n'], ['cFlow', '_flow'], ['cMask', '_mask'], ['cBand', '_band'], ['skinIndex', 'skinIndex'], ['skinWeight', 'skinWeight']]) {
    geo.setAttribute(to, (a[was] ?? a[was === 'skinIndex' ? 'joints_0' : 'weights_0']) as THREE.BufferAttribute);
  }
  geo.setIndex(from.index);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 0.55);
  return geo;
}
