import * as THREE from 'three';
import { groundNoise } from './groundNoise';
import { NORMAL_DONE } from './shaderText';
import { STONES_GLSL } from './stones';

/**
 * A drive of crushed stone as it lies after some winters (tools/molenhoek_home.py): blue-grey chips of two or three
 * centimetres, pale ones and dark ones side by side, each with its own flat faces; two tracks where the car's wheels run, the
 * chips pressed in one by one, dark and damp; thin places with the sandy grit under them, dirt and small leaves along the bed. The gravel's
 * picture, a warm pea gravel, made it an even sandy sheet.
 *
 * In the shader only: every chip is worked out where it lies (world/stones.ts), twice a pixel, until it is smaller than one;
 * from there on it is their mean. The places come with the material, in the house's own metres (u along its front, v into it).
 * Not on a phone, which keeps the picture with a tint.
 */
export interface Worn {
  /** The picture's size in metres as it lies here (web/public/textures/sizes.json, times how much coarser it is drawn) */
  size: number;
  /** The wheels' tracks: from (u, v) to (u, v), half its width, how far worn (0 to 1) */
  tracks: [u0: number, v0: number, u1: number, v1: number, half: number, worn: number][];
  /** Where the chips lie thin and the grit under them shows: round places, (u, v) and how far it reaches */
  thin: [u: number, v: number, r: number][];
  /** Fresh, dry chippings along a line: (u, v) to (u, v), how far from it, how much lighter */
  pale?: [u0: number, v0: number, u1: number, v1: number, far: number, gain: number][];
  /** Dirt and leaves along a line: (u, v) to (u, v), how far from it */
  dirt: [u0: number, v0: number, u1: number, v1: number, far: number][];
}

const n = (v: number) => v.toFixed(3);

export function wornGravel(m: THREE.MeshStandardMaterial, w: Worn): void {
  const noise = { value: groundNoise() };
  const before = m.onBeforeCompile;
  const line = ([a, b, c, d]: number[]) => `wgLine(wgM, vec2(${n(a)}, ${n(b)}), vec2(${n(c)}, ${n(d)}))`;
  const text = JSON.stringify(w);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.wgNoise = noise;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', /* glsl */ `uniform sampler2D wgNoise;
        ${STONES_GLSL}
        const float WG_CHIP = 0.023; // m
        // How far p lies from the line a to b.
        float wgLine(vec2 p, vec2 a, vec2 b) {
          vec2 q = b - a;
          return length(p - a - q * clamp(dot(p - a, q) / dot(q, q), 0.0, 1.0));
        }
        // The chip at m: its colour, its lean; how much of it wheels, grit and dirt have taken here. Chip by chip: each goes under at a share of its own.
        vec3 wgChipAt(vec2 m, float track, float thin, float dirt, float slow, out vec2 lean) {
          vec2 q = m / WG_CHIP;
          vec4 s = stoneAt(q + 0.16 * sin(q.yx * 2.9 + vec2(1.7, 4.1))); // crushed: no straight outlines
          float a = s.z, b = fract(a * 57.31), c = fract(a * 113.7);
          vec3 chip = a < 0.24 ? vec3(0.065, 0.066, 0.068) : a < 0.66 ? vec3(0.213, 0.216, 0.220) : a < 0.9 ? vec3(0.372, 0.375, 0.376) : vec3(0.58, 0.575, 0.56);
          // Broken over a line of its own: one face to the sky, one away from it.
          float face = smoothstep(-0.05, 0.05, dot(s.xy, vec2(cos(6.2832 * c), sin(6.2832 * c))) + (b - 0.5) * 0.4);
          chip *= (0.70 + 0.60 * b) * mix(0.55, 1.2, face) * (c > 0.88 ? vec3(1.12, 0.98, 0.80) : vec3(1.0));
          float gone = smoothstep(b - 0.06, b + 0.06, track);
          chip = mix(chip, vec3(0.050, 0.049, 0.049) * (0.4 + 1.2 * c) * mix(0.7, 1.25, face), gone);
          float under = smoothstep(c - 0.10, c + 0.10, dirt);
          chip = mix(chip, vec3(0.085, 0.061, 0.042) * (0.4 + 1.3 * b), under * 0.92);
          float grit = smoothstep(b - 0.10, b + 0.10, thin);
          chip = mix(chip, mix(vec3(0.112, 0.097, 0.077), vec3(0.165, 0.146, 0.118), slow) * (0.55 + 0.9 * c), grit * 0.88);
          float soft = max(gone * 0.5, max(under * 0.6, grit * 0.75)); // no deep gaps left there
          chip *= mix(mix(0.35, 1.0, smoothstep(0.0, 0.10 + 0.25 * c, s.w)), 1.0, soft);
          lean = ((vec2(b, c) - 0.5) * (3.0 * face - 1.5) + s.xy * 1.6 * smoothstep(0.45, 0.05, s.w)) * (1.0 - 0.7 * soft);
          return chip;
        }
        void main() {
          float wgWet = 0.0;
          vec2 wgLean = vec2(0.0);`)
      .replace('#include <map_fragment>', /* glsl */ `
        #ifdef USE_MAP
        {
          vec2 wgM = vMapUv * ${n(w.size)}; // metres in the house's frame
          float wgA = texture2D(wgNoise, wgM / 6.1).r;
          float wgB = texture2D(wgNoise, wgM / 1.7 + 0.37).r;
          float wgC = texture2D(wgNoise, wgM / 17.0 + 0.71).r;
          float wgD = texture2D(wgNoise, wgM / 0.53 + 0.19).r;
          vec2 wgX = dFdx(wgM), wgY = dFdy(wgM);
          vec2 wgWay = dot(wgX, wgX) > dot(wgY, wgY) ? wgX : wgY; // the way a pixel reaches furthest
          float wgFar = smoothstep(0.012, 0.036, length(wgWay));
          // The wheels' tracks; their edges wander.
          float wgTrack = 0.0;
          ${w.tracks.map((t) => `{ float d = ${line(t)} + (wgA - 0.5) * 2.4 + (wgB - 0.5) * 1.5 + (wgD - 0.5) * 0.7; wgTrack = max(wgTrack, ${n(t[5])} * (1.0 - smoothstep(${n(t[4] - 0.7)}, ${n(t[4] + 0.7)}, d))); }`).join('\n          ')}
          float wgThin = 0.0;
          ${w.thin.map((t) => `{ float d = distance(wgM, vec2(${n(t[0])}, ${n(t[1])})) / ${n(t[2])}; wgThin = max(wgThin, smoothstep(1.0, 0.35, d + (wgA - 0.5) * 1.3 + (wgB - 0.5) * 1.3 + (wgD - 0.5) * 0.9)); }`).join('\n          ')}
          float wgDirt = 0.0;
          ${w.dirt.map((t) => `wgDirt = max(wgDirt, smoothstep(${n(t[4])}, 0.0, ${line(t)} + (wgA - 0.45) * ${n(t[4] * 1.4)} + (wgB - 0.5) * ${n(t[4] * 0.5)}));`).join('\n          ')}
          // Their mean, for where a chip is smaller than a pixel.
          vec3 wgChip = mix(vec3(0.206, 0.207, 0.207), vec3(0.052, 0.051, 0.050), wgTrack);
          wgChip = mix(wgChip, vec3(0.085, 0.063, 0.044), wgDirt * 0.92);
          wgChip = mix(wgChip, mix(vec3(0.112, 0.097, 0.077), vec3(0.165, 0.146, 0.118), wgD), wgThin * 0.88);
          if (wgFar < 1.0) {
            vec2 wgOne, wgTwo;
            vec3 wgNear = 0.5 * (wgChipAt(wgM - wgWay * 0.25, wgTrack, wgThin, wgDirt, wgD, wgOne) + wgChipAt(wgM + wgWay * 0.25, wgTrack, wgThin, wgDirt, wgD, wgTwo));
            wgChip = mix(wgNear, wgChip, wgFar);
            wgLean = 0.5 * (wgOne + wgTwo) * (1.0 - wgFar);
          }
          wgChip *= 0.80 + 0.36 * wgC;
          ${(w.pale ?? []).map((t) => `wgChip *= mix(1.0, ${n(t[5])}, smoothstep(${n(t[4])}, ${n(t[4] * 0.45)}, ${line(t)} + (wgB - 0.5) * 0.4));`).join('\n          ')}
          diffuseColor.rgb = min(wgChip, vec3(0.9)); // not the tint: that is for the picture a phone keeps
          wgWet = wgTrack * (0.4 + 0.6 * wgB);
        }
        #endif`)
      .replace('#include <normal_fragment_maps>', `// Each chip leans its own way (u and v run near enough along the world's x, turned round, and z).\n        normal = normalize(normal + (viewMatrix * vec4(-wgLean.x, 0.0, wgLean.y, 0.0)).xyz * 0.42);\n${NORMAL_DONE}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n        roughnessFactor = mix(0.86, 0.66, wgWet * 0.6);');
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|wornGravel${text}`;
  m.needsUpdate = true;
}
