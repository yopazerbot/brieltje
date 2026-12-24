import * as THREE from 'three';
import { nextFrame } from '../pause';

/**
 * Fur as big games draw it, in shells: an animal is drawn a few times over, every time a little further out along the
 * way its hair lies, and of each shell only the hairs that reach it are left. Which spot has a hair, and how long it
 * is, is read from a small block of noise at the spot's place on the standing animal: the same hair in every shell, no
 * seams. The shells are copies of one mesh in one draw (`gl_InstanceID`), so they cost triangles and nothing on the
 * CPU. The village's dogs wear it (world/dogCoat.ts) and the home's cats (world/catCoat.ts): Medium and up only.
 */
const SIZE = 64;
/** Hairs in a block of 64 texels, lying anywhere, over and over: r is 1 in the middle of a hair to 0 between them, g a number of the hair's own. */
export async function hairs(): Promise<THREE.Data3DTexture> {
  const out = new Uint8Array(SIZE * SIZE * SIZE * 2);
  const best = new Float32Array(SIZE * SIZE * SIZE).fill(1e9);
  const CELL = 4;
  const N = SIZE / CELL;
  let s = 5077;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < N; k++) {
    if (k % 4 === 0) await nextFrame();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const [x, y, z, id] = [(i + rand()) * CELL, (j + rand()) * CELL, (k + rand()) * CELL, Math.floor(rand() * 256)];
      const [x0, y0, z0] = [Math.floor(x) - 4, Math.floor(y) - 4, Math.floor(z) - 4];
      for (let c = z0; c < z0 + 9; c++) for (let b = y0; b < y0 + 9; b++) for (let a = x0; a < x0 + 9; a++) {
        const d = (a + 0.5 - x) ** 2 + (b + 0.5 - y) ** 2 + (c + 0.5 - z) ** 2;
        const at = ((c + SIZE) % SIZE) * SIZE * SIZE + ((b + SIZE) % SIZE) * SIZE + ((a + SIZE) % SIZE);
        if (d >= best[at]) continue;
        best[at] = d;
        out[at * 2] = Math.max(0, 255 * (1 - Math.sqrt(d) / (CELL * 0.9)));
        out[at * 2 + 1] = id;
      }
    }
  }
  const t = new THREE.Data3DTexture(out, SIZE, SIZE, SIZE);
  t.format = THREE.RGFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** For the vertex shader: where a hair of length `len` (m) is at `up` (0 at the skin, 1 at its tip). It leaves at a slant and lies down towards its tip, the long ones hanging a little. */
export const FUR_REACH = /* glsl */ `
vec3 furReach(vec3 n, vec3 lie, float len, float up) {
  return (n * (0.62 * up - 0.16 * up * up) + lie * (0.30 * up + 0.45 * up * up) - vec3(0.0, 6.0 * len * up * up, 0.0)) * len;
}
`;

/** For the fragment shader: the hair at a spot. `hair` is the noise there (g: a number of its own), `lock` the tuft it is in, `far` how long-haired it is; gives how much of the pixel it fills. */
export const FUR_HAIR = /* glsl */ `
uniform mediump sampler3D uHairs;
float furOn = 0.0;
float furHair(vec3 rest, float len, float up, out vec4 hair, out float lock, out float far) {
  // A long coat has coarser locks than a short one.
  far = smoothstep(0.010, 0.024, len);
  float fine = mix(30.0, 15.0, far);
  hair = texture(uHairs, rest * fine);
  float half1 = texture(uHairs, rest * fine * 0.51 + 0.71).r;
  lock = texture(uHairs, rest * fine * 0.23 + 0.37).r;
  // Further off a hair is thinner than a pixel and averages out: there the locks carry the coat.
  float strand = mix(hair.r, 0.55 * half1 + 0.5 * lock, far * smoothstep(1.2, 4.5, length(fwidth(rest)) * fine * 64.0));
  // Each shell higher up holds fewer and thinner hairs; whole locks reach further than others.
  float cut = mix(0.06, 0.86, pow(up, 0.8)) + (0.45 - lock) * 0.55 * up + (hair.g - 0.5) * 0.22 * up;
  float wide = clamp(fwidth(strand), 0.06, 1.0);
  if (up < 0.001) return 1.0;
  if (len < 0.0009) return 0.0; // bare skin has no shells
  float keep = clamp((strand - cut) / wide + 0.5, 0.0, 1.0);
  #ifdef ALPHA_TO_COVERAGE
  return keep;
  #else
  return step(0.5, keep);
  #endif
}
/** No two hairs quite the same; deep between them it is dark. */
float furShade(vec4 hair, float lock, float far, float len, float up) {
  return (0.78 + 0.44 * hair.g) * (1.0 + mix(0.12, 0.34, far) * (lock - 0.45)) * mix(mix(0.72, 0.42, smoothstep(0.006, 0.03, len)), 1.12, up);
}
`;

/** Hair takes light round its edges and has its gloss across the way it lies, not along a mirror's normal (Kajiya and Kay). */
export const FUR_LIGHT = /* glsl */ `#include <lights_physical_pars_fragment>
void RE_Direct_Fur(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  if (furOn < 0.5) {
    RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    return;
  }
  float nl = dot(geometryNormal, directLight.direction);
  float lit = saturate((nl + 0.22) / 1.22);
  reflectedLight.directDiffuse += lit * lit * directLight.color * BRDF_Lambert(material.diffuseContribution);
  float th = dot(normalize(vLie), normalize(directLight.direction + geometryViewDir));
  float gloss = pow(max(0.0, 1.0 - th * th), 24.0) * smoothstep(-0.1, 0.35, nl) * (0.25 + 0.75 * vUp);
  reflectedLight.directSpecular += gloss * directLight.color * (0.010 + 0.10 * material.diffuseContribution);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Fur`;
