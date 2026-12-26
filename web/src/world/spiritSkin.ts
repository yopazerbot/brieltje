import * as THREE from 'three';
import { snowOnCar } from './snowCover';
import type { SpiritMaps } from './spiritModel';
import { wet } from './wetGround';

/**
 * The Brook Spirit's materials (world/brookSpirit.ts). All of it is three's own lit wood (sun, sky, reflections, the
 * world's shadows, fog, rain and snow as everything else gets them), with a few things of its own:
 * - The lantern's light: how much of it reaches each spot is baked in its colour map's alpha (the hollow, the ribs'
 *   gaps, the plates' inner sides). It moves over the wood like something alive, never evenly.
 * - Water: wet from the brook (from its feet up) and from the rain; on Medium and up it runs down it in thin streaks.
 * - `crack`: light in the furrows of the bark, more as it is worn down, and all of it at its end.
 * - `hair` (rods, twigs, leaves, weed, loose bark, wire): bent in the vertex shader along its length from where it
 *   hangs. The rods by its mood, the limp things by how it moves; a rod snaps off when its number comes up.
 * - The lantern: an uneven body of light with something moving in it. The eyes: a small light deep in each hole.
 * No value comes near a half float's limit (65504).
 */

/** How many splats of paint its bark holds (Medium and up); the oldest makes way */
export const SPLATS = 12;

export function spiritUniforms() {
  return {
    /** The light's colour, and how strong it is in the hollow */
    uLight: { value: new THREE.Color() },
    uInner: { value: 1 },
    /** 0..1: light in the furrows */
    uCrack: { value: 0 },
    /** Its light on the edges of the bark round the cracks */
    uEdge: { value: 0 },
    /** 1 asleep: old weathered bark like any tree's, without the wet dark and pale of the woken one */
    uSleep: { value: 0 },
    /** Seconds */
    uTime: { value: 0 },
    /** Its own wet: up to which height (m, as modelled), and how wet */
    uSoak: { value: new THREE.Vector2(0.5, 1) },
    uRain: wet.amount,
    /** How much snow still lies on it, 0 to 1 */
    uLoad: { value: 1 },
    /** The rods: which way their tips are pulled, and how much they tremble */
    uMood: { value: new THREE.Vector4(0, 0, 0, 0) },
    /** What is limp: which way it swings */
    uSwing: { value: new THREE.Vector3() },
    /** The share of its rods still whole, and of its leaves still on */
    uRods: { value: new THREE.Vector2(1, 0.1) },
    /** How much thicker what is thin is drawn, far off (m) */
    uThick: { value: 0 },
    /** Paint on its bark (paintball): where on the body as modelled and how wide (m); its colour and how much is left of it */
    uPaint: { value: Array.from({ length: SPLATS }, () => new THREE.Vector4(0, 0, 0, 1)) },
    uPaintIn: { value: Array.from({ length: SPLATS }, () => new THREE.Vector4()) },
    uPainted: { value: 0 },
  };
}
export type SpiritUniforms = ReturnType<typeof spiritUniforms>;

const NOISE = /* glsl */ `
float spiritHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float spiritNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(spiritHash(i), spiritHash(i + vec3(1, 0, 0)), f.x), mix(spiritHash(i + vec3(0, 1, 0)), spiritHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(spiritHash(i + vec3(0, 0, 1)), spiritHash(i + vec3(1, 0, 1)), f.x), mix(spiritHash(i + vec3(0, 1, 1)), spiritHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

/** Where a corner lies on the body as modelled (m), whatever it does now. */
const PLACE = /* glsl */ `
varying vec3 vMade;`;

/** The wood: the stem or the limbs, with their maps. `fine`: running water (Medium and up). */
export function woodMaterial(maps: SpiritMaps, u: SpiritUniforms, fine: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    map: maps.color, normalMap: maps.normal, roughnessMap: maps.orm, aoMap: maps.orm, metalness: 0, roughness: 1, aoMapIntensity: 1,
  });
  m.normalScale.set(1, -1); // the maps' green is up in the picture, as glTF's
  m.envMapIntensity = fine ? 0.8 : 0.4;
  m.color.setRGB(0.52, 0.49, 0.45); // as dark as the trunks round it: it has stood in the wet for years
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uLight: u.uLight, uInner: u.uInner, uCrack: u.uCrack, uEdge: u.uEdge, uSleep: u.uSleep, uTime: u.uTime, uSoak: u.uSoak, uRain: u.uRain, ...(fine ? { uPaint: u.uPaint, uPaintIn: u.uPaintIn, uPainted: u.uPainted } : {}) });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${PLACE}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMade = (bindMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${PLACE}
        uniform vec3 uLight;
        uniform float uInner;
        uniform float uCrack;
        uniform float uEdge;
        uniform float uSleep;
        uniform float uTime;
        uniform vec2 uSoak;
        uniform float uRain;
        ${fine ? `uniform vec4 uPaint[${SPLATS}];
        uniform vec4 uPaintIn[${SPLATS}];
        uniform int uPainted;` : ''}
        float spiritLit = 0.0;
        ${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        spiritLit = max(sampledDiffuseColor.a * 2.0 - 1.03, 0.0); // (compressed: a little over nothing is nothing)
        diffuseColor.a = opacity;
        {
          // Wet dark hollows against pale split wood: what is dark goes darker, what is pale paler.
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          diffuseColor.rgb *= mix(mix(0.55, 0.95, uSleep), mix(1.5, 0.9, uSleep), smoothstep(0.02, 0.16, l));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l) * vec3(0.98, 0.93, 0.82), 0.45 * uSleep);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        {
          // Wet: from the brook, up to where it stood in it, and from the rain; what drains stays wettest.
          float edge = uSoak.x + 0.35 * sin(vMade.x * 5.0) * sin(vMade.z * 6.0 + 1.0);
          float soaked = max(uSoak.y * smoothstep(edge + 0.25, edge - 0.35, vMade.y), uRain) * (1.0 - 0.45 * texelRoughness.b);
          diffuseColor.rgb *= 1.0 - 0.42 * soaked;
          roughnessFactor = mix(roughnessFactor, 0.24, 0.8 * soaked);
          ${fine ? `// Runs of water, each at its own pace, down the furrows.
          float run = spiritNoise(vec3(vMade.x * 17.0, vMade.y * 1.5 + uTime * (0.55 + 0.35 * sin(floor(vMade.x * 8.0) * 3.1)), vMade.z * 17.0));
          run = smoothstep(0.60, 0.78, run) * max(soaked, 0.35 * uSoak.y * smoothstep(3.4, 0.6, vMade.y));
          roughnessFactor = mix(roughnessFactor, 0.07, run);
          diffuseColor.rgb *= 1.0 - 0.25 * run;
          // Paint that hit it: ragged splats, longer downwards where it runs.
          for (int i = 0; i < ${SPLATS}; i++) {
            if (i >= uPainted) break;
            vec3 off = vMade - uPaint[i].xyz;
            off.y *= off.y < 0.0 ? 0.62 : 1.0;
            float far = length(off) / uPaint[i].w;
            if (far > 1.5 || uPaintIn[i].w <= 0.0) continue;
            float ragged = 0.6 * spiritNoise(vMade * 13.0 + float(i) * 7.3) + 0.3 * spiritNoise(vMade * 37.0);
            float on = smoothstep(0.07, -0.03, far - 0.5 - ragged) * uPaintIn[i].w;
            diffuseColor.rgb = mix(diffuseColor.rgb, uPaintIn[i].rgb, 0.94 * on);
            roughnessFactor = mix(roughnessFactor, 0.32, on);
          }` : ''}
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float live = spiritNoise(vMade * 2.3 + vec3(0.0, -uTime * 0.7, uTime * 0.31)) * 0.65 + spiritNoise(vMade * 6.1 - vec3(uTime * 0.5, uTime * 0.9, 0.0)) * 0.35;
          totalEmissiveRadiance += uLight * diffuseColor.rgb * spiritLit * uInner * (0.35 + 1.5 * live) * 3.0;
          // Through the bark of the stem, in the furrows round the light and nowhere else.
          float deep = length((vMade - vec3(0.02, 2.46, 0.02)) * vec3(0.9, 0.62, 0.9));
          float furrow = smoothstep(0.50, 0.24, texture2D(aoMap, vAoMapUv).r) * smoothstep(0.40, 0.78, live) * smoothstep(1.35, 0.7, deep);
          totalEmissiveRadiance += uLight * furrow * uCrack * 0.5;
          // What gets out through the cracks catches the edges of the bark near them.
          float edge = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
          totalEmissiveRadiance += uLight * edge * (0.25 + live) * smoothstep(2.3, 0.7, deep) * uEdge;
        }`);
  };
  m.customProgramCacheKey = () => `spirit-wood-${fine ? 1 : 0}`;
  snowOnCar(m, u.uLoad);
  return m;
}

/** Everything thin that swings. */
export function hairMaterial(u: SpiritUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
  m.envMapIntensity = 0.5;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uMood: u.uMood, uSwing: u.uSwing, uRods: u.uRods, uThick: u.uThick, uTime: u.uTime, uRain: u.uRain });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uThick;
        attribute vec4 aColour; // how it is coloured (sRGB), how limp
        attribute vec4 aRoot; // where it hangs from, its number
        attribute vec2 aAlong; // how far along it, 0 to 1; a leaf's turn to fall (0: no leaf)
        uniform vec4 uMood;
        uniform vec3 uSwing;
        uniform vec2 uRods;
        uniform float uTime;
        varying vec3 vHair;`)
      .replace('#include <skinning_vertex>', `
        vHair = pow(aColour.rgb, vec3(2.2)) * vec3(0.46, 0.42, 0.40);
        vec3 at = (bindMatrix * vec4(position, 1.0)).xyz;
        vec3 root = (bindMatrix * vec4(aRoot.xyz, 1.0)).xyz;
        vec3 off = at - root;
        float len = length(off);
        float t = aAlong.x;
        float limp = aColour.a;
        float mine = aRoot.w * 41.0;
        bool rod = aRoot.w < 0.99;
        if (rod && aRoot.w > uRods.x && t > 0.16) { // snapped off: a stub is left
          len *= aAlong.y > 0.0 ? 0.0 : 0.16 / t;
        }
        if (aAlong.y > uRods.y) len = 0.0; // this leaf has fallen
        if (len > 1e-4 && limp > 0.01) {
          vec3 d0 = off / length(off);
          vec3 sway = vec3(sin(uTime * 1.3 + mine), 0.0, cos(uTime * 1.1 + mine * 1.7));
          vec3 pull = rod
            ? uMood.xyz * (0.75 + 0.5 * fract(mine)) + vec3(root.x * 0.35, 0.0, (root.z - 0.6) * 0.35) * max(-uMood.y, 0.0) + sway * 0.05 + sin(uTime * 31.0 + mine * 9.0) * uMood.w * vec3(0.10, 0.0, 0.07) + uSwing * 0.35
            : uSwing * limp + sway * 0.10 * limp;
          vec3 p = vec3(0.0);
          for (int k = 0; k < 4; k++) p += normalize(d0 + pull * t * (float(k) + 0.5) * 0.25 * 2.0);
          at = root + p * len * 0.25;
        } else at = root + (len > 0.0 ? off * (len / max(length(off), 1e-5)) : vec3(0.0));
        if (len > 0.0) at += normal * uThick * (rod ? 1.0 - 0.1 * t : 0.7);
        vec4 skinVertex = vec4(at, 1.0);
        vec4 skinned = boneMatX * skinVertex * skinWeight.x + boneMatY * skinVertex * skinWeight.y;
        transformed = (bindMatrixInverse * skinned).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHair;\nuniform float uRain;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vHair * (1.0 - 0.35 * uRain);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.28, uRain);');
  };
  m.customProgramCacheKey = () => 'spirit-hair';
  return m;
}

/** The lantern: light with something moving in it, brightest where the eye looks through its thickest part. */
export function heartMaterial(u: SpiritUniforms, glow: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uLight: u.uLight, uTime: u.uTime, uGlow: glow, uBox: { value: new THREE.Matrix4() } },
    vertexShader: /* glsl */ `
      uniform mat4 uBox;
      varying vec3 vAt;
      varying vec3 vN;
      varying vec3 vEye;
      #include <fog_pars_vertex>
      void main() {
        vAt = (uBox * vec4(position, 1.0)).xyz;
        vec4 mvPosition = modelViewMatrix * vec4(vAt, 1.0);
        vN = normalMatrix * normal;
        vEye = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight;
      uniform float uTime;
      uniform float uGlow;
      varying vec3 vAt;
      varying vec3 vN;
      varying vec3 vEye;
      #include <common>
      #include <fog_pars_fragment>
      ${NOISE}
      void main() {
        float facing = clamp(dot(normalize(vN), normalize(vEye)), 0.0, 1.0);
        // Two slow swirls against each other, and dark veins that open and close.
        vec3 q = vAt * vec3(6.0, 4.0, 6.0) + vec3(0.6 * sin(uTime * 0.5), -uTime * 0.55, 0.6 * cos(uTime * 0.4));
        float a = spiritNoise(q + 1.7 * spiritNoise(q * 0.6 - uTime * 0.3));
        float vein = smoothstep(0.02, 0.16, abs(spiritNoise(vAt * vec3(9.0, 3.5, 9.0) + vec3(0.0, uTime * 0.12, 3.0)) - 0.5));
        float body = (0.20 + 1.5 * a * a) * (0.35 + 0.65 * vein) * (0.25 + 1.1 * pow(facing, 1.4));
        vec3 c = mix(uLight * uLight, uLight + vec3(0.2), smoothstep(0.35, 1.3, body));
        gl_FragColor = vec4(c * body * uGlow, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** The eyes: a small light deep in each hole, shut from above and below, turned towards what it watches. */
export function eyeMaterial(u: SpiritUniforms, own: Record<string, { value: unknown }>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uLight: u.uLight, uTime: u.uTime, ...own },
    vertexShader: /* glsl */ `
      attribute vec4 aMid;
      uniform float uOpen;
      uniform vec2 uLook;
      varying vec3 vN;
      varying vec3 vEye;
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position - aMid.xyz;
        p.y *= uOpen;
        p += aMid.xyz + vec3(uLook * aMid.w * 0.45, 0.0);
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        vN = normalMatrix * normal;
        vEye = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight;
      uniform float uTime;
      uniform float uGlow;
      uniform float uOpen;
      varying vec3 vN;
      varying vec3 vEye;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float facing = clamp(dot(normalize(vN), normalize(vEye)), 0.0, 1.0);
        float body = (0.25 + 0.9 * facing * facing) * smoothstep(0.02, 0.4, uOpen);
        vec3 c = mix(uLight * uLight, vec3(1.0), 0.25 * smoothstep(0.8, 1.0, facing));
        gl_FragColor = vec4(c * body * uGlow, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** A soft dark patch on the ground under it (Low and phones, where it casts no shadow). */
export function patchMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uDark: { value: 0 } },
    vertexShader: 'varying vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
    fragmentShader: 'uniform float uDark;\nvarying vec2 vUv;\nvoid main() {\n  float r = length(vUv * 2.0 - 1.0);\n  gl_FragColor = vec4(0.0, 0.0, 0.0, uDark * pow(1.0 - smoothstep(0.0, 1.0, r), 1.6));\n}',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}
