import * as THREE from 'three';
import { mustReplace } from './shaderText';
import { wet } from './wetGround';

/**
 * A horse's saddle, cloth, girth, stirrups and bridle (world/horseFine.ts; Medium and up), one mesh in one draw
 * (tools/horse_tack.py). What a piece is made of, how far a point lies from its edge and where along and across the piece it
 * lies are written on its points; the leather's grain, its stitches and burnished edges, the cloth's quilting and binding
 * are worked out from those in the shader, so they are sharp from as near as you like and cost no picture.
 */
export interface HorseTack {
  leather: string;
  seat: string;
  cloth: string;
  /** The cloth's binding and the stitches in the leather */
  edge: string;
  metal: string;
}

const PARS = /* glsl */ `
varying vec3 vRest;
varying vec4 vLook;
varying vec2 vAt;
`;

const FRAG = /* glsl */ `
uniform vec3 uLeather, uSeat, uCloth, uEdge, uMetal;
uniform float uWet;
uniform mediump sampler3D uHairs;
${PARS}
float tHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// Soft clouds, -0.5 to 0.5.
float tSoft(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 a = vec4(tHash(i), tHash(i + vec3(1, 0, 0)), tHash(i + vec3(0, 1, 0)), tHash(i + vec3(1, 1, 0)));
  vec4 b = vec4(tHash(i + vec3(0, 0, 1)), tHash(i + vec3(1, 0, 1)), tHash(i + vec3(0, 1, 1)), tHash(i + vec3(1, 1, 1)));
  vec4 c = mix(a, b, f.z);
  vec2 d = mix(c.xy, c.zw, f.y);
  return mix(d.x, d.y, f.x) - 0.5;
}
// Relief from a height (m), without a picture.
vec3 tBump(vec3 n, float h) {
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
// A line \`wide\` m across at distance d, no thinner than a pixel, thinning out from further off.
float tLine(float d, float wide) {
  float px = max(fwidth(d), 1e-5);
  return clamp((0.5 * wide - abs(d)) / px + 0.5, 0.0, 1.0) * min(1.0, wide / px);
}
`;

const COLOUR = /* glsl */ `
float tRough = 0.5, tMetal = 0.0, tHigh = 0.0, tShine = 1.0;
{
  float tKind = floor(vLook.x * 8.0 + 0.5), tIn = vLook.y * 0.03, tShade = vLook.z;
  float tPx = length(fwidth(vRest)); // m a pixel
  float tCloud = 0.6 * tSoft(vRest * 13.0) + 0.4 * tSoft(vRest * 37.0 + 5.0), tGrain = texture(uHairs, vRest * 40.0).r - 0.45, tFine = texture(uHairs, vRest * 85.0 + 0.3).r - 0.45;
  float tNear = smoothstep(0.004, 0.0008, tPx);
  vec3 tOut;
  if (tKind < 0.5 || tKind > 3.5) {
    bool tSeat = tKind > 3.5;
    tOut = (tSeat ? uSeat : uLeather) * (0.72 + 0.56 * tShade) * (1.0 + 0.34 * tCloud + 0.10 * tGrain + 0.06 * tFine);
    // Oiled leather, not lacquer: dull on the flaps, a soft shine only where one sits.
    tRough = (tSeat ? 0.56 : 0.80) + 0.12 * tCloud + 0.08 * tGrain;
    tShine = tSeat ? 0.8 : 0.42;
    tHigh = (0.00009 * tGrain + 0.00004 * tFine) * tNear;
    if (!tSeat) {
      // Along its edge it is burnished dark; a row of stitches runs beside that.
      float tEdge = smoothstep(0.0026, 0.0006, tIn);
      tOut *= 1.0 - 0.45 * tEdge;
      float tRow = tIn - 0.0043;
      if (vLook.y < 0.9) {
        float tStep = abs(fract(vAt.x / 0.0044) - 0.5) * 0.0044;
        float tDash = clamp((0.0015 - tStep) / max(fwidth(vAt.x), 1e-5) + 0.5, 0.0, 1.0);
        float tSewn = tLine(tRow, 0.0010) * tDash;
        tOut = mix(tOut * (1.0 - 0.35 * tLine(tRow, 0.0022)), uEdge * 0.7, tSewn * 0.85);
        tHigh -= 0.0005 * smoothstep(0.0016, 0.0002, abs(tRow)) * tNear;
      }
      // Where it is bent and rubbed it is paler.
      tOut *= 1.0 + 0.30 * smoothstep(0.05, 0.40, tCloud) * smoothstep(0.0, 0.01, tIn);
    }
  } else if (tKind < 1.5) {
    // Quilted in diamonds of a hand's breadth, bound at its edge.
    vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * vAt / 0.052;
    vec2 f = abs(fract(q) - 0.5);
    float tSeam = (0.5 - max(f.x, f.y)) * 0.052;
    float tBand = smoothstep(0.0128, 0.0138, tIn);
    float tPuff = 1.0 - exp(-tSeam * 150.0);
    float tWeave = texture(uHairs, vRest * 90.0).r - 0.45;
    tOut = mix(uEdge, uCloth * (0.80 + 0.20 * tPuff), tBand) * (1.0 + 0.10 * tCloud + 0.14 * tWeave * tNear);
    tOut = mix(tOut, uEdge * 0.8, tLine(tIn - 0.0165, 0.0016) * 0.8);
    tOut *= 1.0 - 0.10 * smoothstep(0.2, 0.0, vRest.y - 1.08); // a little dirt along the bottom
    tHigh = (0.0034 * tPuff * tBand + 0.0010 * (1.0 - tBand)) * smoothstep(0.012, 0.003, tPx) + 0.0002 * tWeave * tNear;
    tRough = 0.94;
  } else if (tKind < 2.5) {
    tOut = uMetal;
    tMetal = 1.0;
    tRough = 0.24 + 0.22 * (tGrain + 0.45) * 0.5;
  } else {
    float tRib = smoothstep(0.35, 0.65, abs(fract(vRest.z / 0.006) - 0.5) * 2.0);
    tOut = vec3(0.016) * (0.7 + 0.5 * tRib);
    tHigh = 0.0008 * tRib * tNear;
    tRough = 0.75;
  }
  if (tMetal < 0.5) {
    tOut *= mix(1.0, tKind > 0.5 && tKind < 1.5 ? 0.58 : 0.74, uWet);
    tRough = mix(tRough, tKind > 0.5 && tKind < 1.5 ? 0.7 : 0.22, uWet);
    tShine = mix(tShine, 1.0, uWet);
  }
  diffuseColor.rgb = tOut;
}
`;

const SKY = /* glsl */ `
reflectedLight.indirectDiffuse *= 0.25 + 0.75 * vLook.w;
reflectedLight.indirectSpecular *= (0.35 + 0.65 * vLook.w) * tShine;
reflectedLight.directSpecular *= tShine;
`;

export function horseTack(look: HorseTack, hair: THREE.Data3DTexture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0 });
  m.name = 'horse-tack';
  const c = (v: string) => ({ value: new THREE.Color(v) });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uLeather: c(look.leather), uSeat: c(look.seat), uCloth: c(look.cloth), uEdge: c(look.edge), uMetal: c(look.metal), uWet: wet.amount, uHairs: { value: hair } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 hLook;\nattribute vec2 hUv;\n${PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvLook = hLook;\nvAt = hUv;');
    shader.fragmentShader = mustReplace(shader.fragmentShader, 'varying vec3 vViewPosition;', `varying vec3 vViewPosition;\n${FRAG}`, "the leather and cloth of a horse's tack")
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(tRough, 0.08, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = tMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = tBump(normal, tHigh);')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${SKY}`);
  };
  m.customProgramCacheKey = () => 'horse-tack';
  return m;
}

/** The numbers of tools/horse_fine.py under the names the shader knows them by. */
export function tackGeometry(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry(), a = from.attributes;
  geo.setAttribute('position', a.position);
  for (const [to, was] of [['normal', '_n'], ['hLook', '_look'], ['hUv', 'uv'], ['skinIndex', 'skinIndex'], ['skinWeight', 'skinWeight']]) geo.setAttribute(to, a[was] as THREE.BufferAttribute);
  geo.setIndex(from.index);
  return geo;
}
