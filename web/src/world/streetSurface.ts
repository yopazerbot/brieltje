import * as THREE from 'three';
import { phone } from '../device';
import { paveNoise } from './pavingDetail';

/**
 * The streets' surfaces over metres (Yoshi, 15 Dec 2026: the streets and pavements looked like a cartoon). A texture of two
 * metres has the stones; alone it made a street one even sheet. Real ones are patchy at every size at once, so here, worked
 * out from where a spot lies in the world and never repeating with the texture:
 *
 * - **asphalt**: stretches bleached or darker, pale silt where rain left it, dark drips and stains;
 * - **concrete**: the same, stains drawn out along the way people drive, and darker damp patches;
 * - **pavers** (street_pavers, whose courses tools/textures.py lays): a shade and a warmth for every paver, some stretches
 *   dirty, and here and there grass or earth in the joints.
 *
 * Each also reads its texture once more, turned and three times as large, which hides the two-metre repeat. Five or six
 * texture reads a pixel more in all; not on a phone or tablet, which keep the textures and colours alone.
 */

type Kind = 'asphalt' | 'concrete' | 'pavers' | 'model';

const uniforms = { streetNoise: { value: null as THREE.Texture | null } };

/** Development only: ?nostreet leaves this out, to compare looks and cost. */
const OFF = import.meta.env?.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('nostreet');

const PARS = /* glsl */ `
uniform sampler2D streetNoise;
varying vec2 vStreetXZ;
float ssHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`;

/** What all three share: noise at four sizes (tiles of 83, 17, 3 and 0.8 m), each turned its own way. */
const BASE = /* glsl */ `
  vec2 ssP = vStreetXZ;
  vec4 ssWide = texture2D(streetNoise, vec2(ssP.x * 0.8 - ssP.y * 0.6, ssP.x * 0.6 + ssP.y * 0.8) / 83.0);
  vec4 ssMid = texture2D(streetNoise, vec2(ssP.x * 0.28 + ssP.y * 0.96, ssP.y * 0.28 - ssP.x * 0.96) / 17.0);
  vec4 ssFine = texture2D(streetNoise, vec2(ssP.x * 0.5 - ssP.y * 0.866, ssP.x * 0.866 + ssP.y * 0.5) / 3.1);
  vec4 ssTiny = texture2D(streetNoise, vec2(ssP.x * 0.94 + ssP.y * 0.34, ssP.y * 0.94 - ssP.x * 0.34) / 0.83);
  // Their edges are ragged down to a finger's width: smooth ones read as blobs of camouflage.
  float ssRag = (ssFine.r - 0.5) * 0.5 + (ssTiny.g - 0.5) * 0.55 + (ssTiny.b - 0.5) * 0.25;
  float ssSilt = smoothstep(0.42, 0.95, ssMid.b * 0.6 + ssWide.g * 0.4 + ssRag);
  float ssStain = smoothstep(0.62, 1.0, ssMid.a * 0.65 + ssWide.b * 0.35 + ssRag);
  float ssDrip = smoothstep(0.8, 0.92, ssTiny.a * 0.55 + ssMid.g * 0.45); // gum, oil: a coin to a hand wide`;

/** The texture again, larger and turned: how light it is there next to its middle tone. */
const AGAIN = /* glsl */ `
  float ssBig = dot(texture2D(map, vec2(vMapUv.x * 0.8 + vMapUv.y * 0.6, vMapUv.y * 0.8 - vMapUv.x * 0.6) * 0.31 + 0.37).rgb, vec3(0.333));`;

const ASPHALT = /* glsl */ `
  ${AGAIN}
  ssC *= mix(0.84, 1.16, ssWide.r) * mix(0.93, 1.07, ssMid.g) * mix(0.94, 1.06, ssFine.g) * mix(0.93, 1.07, ssTiny.r);
  ssC *= mix(1.0, ssBig / 0.45, 0.4);
  ssC *= mix(vec3(1.04, 1.0, 0.94), vec3(0.97, 1.0, 1.03), ssMid.r);
  // Silt a shade lighter than the asphalt it lies on, whatever that one's own shade: one fixed colour stood out on dark
  // asphalt as camouflage.
  ssC *= mix(vec3(1.0), vec3(1.24, 1.17, 1.05), 0.6 * ssSilt);
  ssC *= (1.0 - 0.16 * ssStain) * (1.0 - 0.28 * ssDrip);
  ssR = mix(1.04, 0.9, ssWide.r) - 0.12 * ssStain;`;

const LOOK: Record<Kind, string> = {
  asphalt: ASPHALT,
  // Molenhoek's rebuilt street, a model with its colours baked in: its asphalt newer than the village's but not black, its
  // red cycle lanes the dull red of worn pigment.
  model: /* glsl */ `
  float ssRed = smoothstep(1.3, 1.9, ssC.r / max(ssC.g, 1e-4));
  ssC = mix(ssC * vec3(1.62, 1.52, 1.4), mix(vec3(dot(ssC, vec3(0.3, 0.59, 0.11))), ssC, 0.62) * vec3(0.95, 0.92, 0.88), ssRed);
  ${ASPHALT}`,
  concrete: /* glsl */ `
  ${AGAIN}
  // Along the way the street runs (the texture's v): what drips and rubs off is drawn out.
  float ssDrawn = texture2D(streetNoise, vec2(vMapUv.x * 0.9, vMapUv.y * 0.07) + 0.19).g;
  ssC *= mix(0.88, 1.12, ssWide.r) * mix(0.94, 1.06, ssMid.g) * mix(0.95, 1.05, ssFine.g) * mix(0.95, 1.05, ssTiny.r) * mix(0.88, 1.1, ssDrawn);
  ssC *= mix(1.0, ssBig / 0.53, 0.5);
  ssC *= mix(vec3(1.05, 1.0, 0.92), vec3(0.97, 1.0, 1.02), ssMid.r);
  ssC = mix(ssC, vec3(0.3, 0.26, 0.2), 0.26 * ssSilt);
  ssC *= (1.0 - 0.22 * ssStain) * (1.0 - 0.22 * ssDrip);
  // Yellow under a blue sky reads as green: less of it, and a shade lighter, as old concrete bleaches.
  ssC = mix(vec3(dot(ssC, vec3(0.2126, 0.7152, 0.0722))), ssC, 0.6) * vec3(1.14, 1.11, 1.06);
  ssR = mix(1.04, 0.9, ssWide.r) - 0.1 * ssStain;`,
  pavers: /* glsl */ `
  // The courses as tools/textures.py street_pavers lays them: 8 pavers along u, 12 courses along v, each other one shifted.
  vec2 ssU = vMapUv * vec2(8.0, 12.0);
  float ssCourse = floor(ssU.y);
  float ssShift = 0.5 * (1.0 - mod(ssCourse, 2.0));
  vec2 ssCell = vec2(floor(ssU.x + ssShift), ssCourse);
  vec2 ssIn = vec2(fract(ssU.x + ssShift), fract(ssU.y));
  float ssJoint = min(min(ssIn.x, 1.0 - ssIn.x) * 0.3, min(ssIn.y, 1.0 - ssIn.y) * 0.2);
  float ssPx = max(max(fwidth(ssU.x) * 0.3, fwidth(ssU.y) * 0.2), 1e-4);
  float ssSharp = 1.0 - smoothstep(0.25, 0.6, max(fwidth(ssU.x), fwidth(ssU.y)));
  float ssOwn = ssHash(ssCell);
  vec3 ssTone = vec3(0.82 + 0.34 * ssOwn) * mix(vec3(1.05, 1.0, 0.92), vec3(0.98, 1.0, 1.02), ssHash(ssCell + 29.1));
  if (ssHash(ssCell + 71.3) > 0.985) ssTone *= 0.72; // one laid later
  ssC *= mix(vec3(1.0), ssTone, ssSharp);
  ssC *= mix(0.82, 1.12, ssWide.r) * mix(0.86, 1.1, ssMid.g);
  ssC = mix(ssC, ssC * vec3(0.72, 0.65, 0.53), 0.75 * ssSilt);
  ssC *= 1.0 - 0.3 * ssStain;
  // Earth in the joints, and grass where few walk.
  float ssWeed = smoothstep(0.55, 0.85, ssMid.a * 0.6 + ssWide.b * 0.4 + ssRag * 0.6) * smoothstep(0.4, 0.7, ssTiny.r);
  float ssDirt = clamp((0.005 - ssJoint) / ssPx + 0.5, 0.0, 1.0) * ssSharp;
  ssC = mix(ssC, vec3(0.05, 0.042, 0.03), 0.45 * ssDirt);
  float ssBlade = clamp((0.003 + 0.015 * ssWeed * ssFine.b * 1.6 - ssJoint) / ssPx + 0.5, 0.0, 1.0) * ssWeed;
  ssC = mix(ssC, vec3(0.062, 0.068, 0.027) * (0.5 + 0.9 * ssTiny.b), mix(0.1 * ssWeed, 0.8 * ssBlade * smoothstep(0.3, 0.6, ssTiny.g), ssSharp));
  ssR = mix(1.03, 0.94, ssOwn);`,
};

/** Chained after what the material has already (the ground's shading, the rain). */
function weather(material: THREE.MeshStandardMaterial, kind: Kind): void {
  if (material.userData.street) return;
  material.userData.street = true;
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStreetXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStreetXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float ssR = 1.0;
  {
  vec3 ssC = diffuseColor.rgb;
  ${BASE}
  ${LOOK[kind]}
  diffuseColor.rgb = ssC;
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * ssR, 0.04, 1.0);');
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|street-${kind}`;
  material.needsUpdate = true;
}

/** A model's own asphalt (Molenhoek's): once its materials have the ground's shading. */
export function weatherModelStreet(root: THREE.Object3D): void {
  if (phone || OFF) return;
  uniforms.streetNoise.value ??= paveNoise();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.name !== 'mh_asphalt') return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) weather(m as THREE.MeshStandardMaterial, 'model');
  });
}

export function weatherStreets(material: (name: string) => THREE.MeshStandardMaterial): void {
  if (phone || OFF) return;
  uniforms.streetNoise.value ??= paveNoise();
  weather(material('rd_asphalt'), 'asphalt');
  weather(material('rd_concrete'), 'concrete');
  weather(material('pave_walk'), 'pavers');
}
