import * as THREE from 'three';
import type { HorseLook, HorsePictures } from './horseCoat';
import { softCut } from './softCut';
import { wet } from './wetGround';

/**
 * A horse's long hair (world/horseFine.ts; Medium and up): mane, forelock, tail, the tufts behind its fetlocks, its lashes
 * and whiskers. Locks of strands (tools/horse_hair.py) with a picture of strands on them, their ends soft
 * (world/softCut.ts), in the light the figures' hair has (net/hairLook.ts): a tight pale band and a broad one in the hair's
 * own colour across the way the strands run, light that comes through from behind, dark between the locks.
 *
 * Each point knows how free it hangs. The mane lags behind the neck and lifts with the stride (world/horseGait.ts
 * `swing`), and the wind gets into it lock by lock; the tail hangs on bones of its own and only its ends flutter here.
 */
export interface HairUniforms {
  /** How the mane swings, and how the wind pushes it (m, in the horse's own frame) */
  uSwing: { value: THREE.Vector3 };
  uGust: { value: THREE.Vector3 };
  /** s, on the shared clock */
  uTime: { value: number };
}

const PARS = /* glsl */ `
varying vec3 vRest;
varying vec3 vStrand;
varying vec3 vLook;
varying vec2 vPic;
flat varying float vKind;
`;

const VERT = /* glsl */ `
attribute vec4 hN;
attribute vec4 hWay;
attribute vec4 hLook;
attribute vec2 hUv;
uniform vec3 uSwing, uGust;
uniform float uTime;
${PARS}
`;

const BEGIN = /* glsl */ `
vRest = position;
vKind = floor(hLook.x * 8.0 + 0.5);
vLook = hLook.yzw;
vPic = hUv;
vec3 hStrand = hWay.xyz;
#ifdef USE_SKINNING
hStrand = mat3(skinMatrix) * hStrand;
#endif
vStrand = normalMatrix * hStrand;
`;

const SWAY = /* glsl */ `
#ifdef USE_SKINNING
if (vKind < 1.5) {
  // A lock hangs down, however its neck and head are turned: a rider's horse with its nose in the grass too.
  vec3 hFell = mat3(skinMatrix) * vec3(0.0, -1.0, 0.0), hTo = vec3(0.0, -1.0, 0.0) - hFell, hNo = normalize(objectNormal);
  hTo -= hNo * min(0.0, dot(hTo, hNo));
  transformed += hTo * hLook.w * (vKind < 0.5 ? 0.27 : 0.13);
}
#endif
{
  float hMuch = max(0.0, hWay.w) * (vKind < 1.5 ? 1.0 : vKind < 2.5 ? 0.45 : 0.0);
  if (hMuch > 0.0) {
    float hOwn = hLook.y * 6.2832;
    vec3 hOff = uSwing * (0.7 + 0.6 * hLook.y) + uGust * (0.55 + 0.45 * sin(uTime * (2.3 + 1.4 * hLook.y) + hOwn * 5.0 + position.z * 4.0 - position.y * 3.0));
    // It lifts off the neck, never into it.
    vec3 hNo = normalize(objectNormal);
    hOff -= hNo * min(0.0, dot(hOff, hNo)) * 0.9;
    // A lock keeps its length: what goes aside comes up a little.
    hOff.y += 1.6 * dot(hOff.xz, hOff.xz);
    transformed += hOff * hMuch;
  }
}
`;

const FRAG = /* glsl */ `
uniform vec3 uMane, uTail, uCoat, uPoints;
uniform vec4 uSocks;
uniform float uDark, uWet;
uniform sampler2D uLocks;
${PARS}
float hShift = 0.0, hGlint = 1.0;
`;

const COLOUR = /* glsl */ `
float hRough = 0.5;
{
  vec4 hPic = texture(uLocks, vPic);
  vec2 hPx = vPic * vec2(1024.0, 512.0);
  float hMip = max(0.0, 0.5 * log2(max(dot(dFdx(hPx), dFdx(hPx)), dot(dFdy(hPx), dFdy(hPx)))));
  // From further off a pixel holds many strands: as much of it is filled as they fill.
  float hHas = hPic.a * (1.0 + 0.34 * hMip);
  float hGrain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy) + 97.0 * vLook.x, vec2(0.06711056, 0.00583715)))) - 0.5;
  float hMany = smoothstep(0.6, 2.4, hMip);
#ifdef ALPHA_TO_COVERAGE
  diffuseColor.a = mix(clamp((hHas - 0.42) / clamp(fwidth(hHas) * 1.5, 0.05, 1.0) + 0.5, 0.0, 1.0), clamp(smoothstep(0.16, 0.66, hPic.a) + hGrain * 0.12, 0.0, 1.0), hMany); // (a whole shape with a soft edge, no cloud of dots)
  if (diffuseColor.a < 0.1) discard;
#else
  if (hHas < 0.42 + hGrain * 0.3 * hMany) discard;
#endif
  float hTone = vLook.x, hSkyAt = vLook.y, hDown = vLook.z;
  vec3 hOwn = vKind < 1.5 ? uMane : uTail;
  if (vKind > 2.5) {
    float hSock = vRest.z > 0.0 ? (vRest.x > 0.0 ? uSocks.x : uSocks.y) : (vRest.x > 0.0 ? uSocks.z : uSocks.w);
    if (vKind < 3.5) hOwn = vRest.y > 1.0 ? mix(uCoat, uPoints, 0.35) * 1.15 : hSock > 0.13 ? vec3(0.62, 0.59, 0.53) : mix(uCoat, uPoints, max(uDark, 0.25)); // in the ears; behind the fetlocks
    else hOwn = vRest.z > 1.3 ? vec3(0.060, 0.050, 0.044) : vec3(0.012, 0.009, 0.008); // whiskers; lashes
  }
  float hPart = hPic.r / 0.42 - 1.0; // this strand against the hair as a whole
  hShift = clamp(hPart, -1.0, 1.0) * 0.17;
  hGlint = clamp(0.75 + 1.3 * hPart, 0.15, 2.0); // the strands on top have the shine
  float hFair = smoothstep(0.02, 0.35, dot(hOwn, vec3(0.3, 0.6, 0.1)));
  diffuseColor.rgb = hOwn * (1.0 + hPart * mix(0.95, 0.65, hFair));
  // The ends are bleached by a summer's sun; each lock has a tone of its own; deep between them it is dark.
  if (vKind < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.55, 1.38, 1.20) + vec3(0.0035, 0.0022, 0.0012), smoothstep(0.35, 1.0, hDown) * 0.65);
  diffuseColor.rgb *= mix(mix(0.52, 0.62, hFair), 1.0, smoothstep(0.15, 0.95, hSkyAt)) * (0.90 + 0.20 * hTone);
  diffuseColor.rgb *= mix(1.0, 0.62, uWet);
  hRough = mix(0.52, 0.34, uWet);
}
`;

const WAY = /* glsl */ `
#ifdef DOUBLE_SIDED
normal *= faceDirection; // a lock is seen from both sides; its light is that of the hair as a whole
#endif
`;

const LIGHT = /* glsl */ `#include <lights_physical_pars_fragment>
void RE_Direct_Mane(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  vec3 hOwn = material.diffuseContribution;
  float nl = dot(geometryNormal, directLight.direction);
  float hIn = saturate((nl + 0.35) / 1.35);
  vec3 hHalf = normalize(directLight.direction + geometryViewDir), hW = normalize(vStrand + vec3(1e-6));
  float hA = dot(normalize(hW + geometryNormal * (hShift + 0.10)), hHalf), hB = dot(normalize(hW + geometryNormal * (hShift - 0.12)), hHalf);
  float hOut = pow(saturate(1.0 - hA * hA), 46.0), hThrough = pow(saturate(1.0 - hB * hB), 10.0);
  float hSide = smoothstep(-0.25, 0.6, nl), hEdge = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  float hBack = pow(saturate(-dot(geometryViewDir, directLight.direction)), 3.0) * (0.35 + 0.65 * hEdge * hEdge);
  float hShine = mix(1.0, 1.9, uWet);
  reflectedLight.directSpecular += directLight.color * (hSide * hShine * (hOut * 0.0046 * hGlint * hGlint + hThrough * (0.0006 + 0.34 * hOwn)) + hBack * (hOwn * 0.7 + 0.005)) /* (with a low sun behind you the whole tail has the shine: black hair stays black) */;
  reflectedLight.directDiffuse += directLight.color * hIn * 0.8 * BRDF_Lambert(hOwn);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Mane`;

const SKY = /* glsl */ `
reflectedLight.indirectDiffuse *= 0.35 + 0.65 * vLook.y;
reflectedLight.indirectSpecular *= 0.22 * vLook.y;
`;

/** One horse's mane, tail and small hairs. */
export function horseHair(look: HorseLook, shared: HairUniforms, pictures: HorsePictures): THREE.MeshStandardMaterial {
  const m = softCut(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0, side: THREE.DoubleSide }));
  m.name = 'horse-hair';
  const c = (v: string) => ({ value: new THREE.Color(v) });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, {
      uMane: c(look.mane), uTail: c(look.tail), uCoat: c(look.coat), uPoints: c(look.points), uDark: { value: look.dark },
      uSocks: { value: new THREE.Vector4(...look.socks) }, uWet: wet.amount, uLocks: { value: pictures.hair },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>\n${BEGIN}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${SWAY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = hRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${WAY}`)
      .replace('#include <lights_physical_pars_fragment>', LIGHT)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${SKY}`);
  };
  m.customProgramCacheKey = () => 'horse-hair';
  return m;
}

/** The numbers of tools/horse_fine.py under the names the shader knows them by. */
export function hairGeometry(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry(), a = from.attributes;
  geo.setAttribute('position', a.position);
  for (const [to, was] of [['normal', '_n'], ['hN', '_n'], ['hWay', '_way'], ['hLook', '_look'], ['hUv', 'uv'], ['skinWeight', 'skinWeight']]) geo.setAttribute(to, a[was] as THREE.BufferAttribute);
  // The bones' numbers as fractions: given as bytes, the driver makes one more version of each shader inside the first picture they are in.
  geo.setAttribute('skinIndex', new THREE.Float32BufferAttribute(Float32Array.from(a.skinIndex.array), 4));
  geo.setIndex(from.index);
  return geo;
}
