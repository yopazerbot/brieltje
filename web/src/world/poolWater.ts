import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Pool } from './poolShape';
import { washWaterOn } from './washShader';
import { inPoolWater, MIRROR_GLSL, RAIN_GLSL, waterClock, waterMirror, waterRain, waterTime, waterWind } from './water';
import { wet } from './wetGround';
import { wind } from './wind';

/**
 * The gardens' swimming pools as water with a depth. The surface is one flat piece; what is under it is worked out per pixel: the
 * line of sight bends at the waves, goes down to the pool's own floor or walls (world/poolShape.ts: the same shape you stand and
 * float in), and meets the tiles there with the sun's net of light over them, in the shadow of the pool's own edge, bluer the
 * further it goes through the water. So the ground needs no hole, and a pool costs its pixels only. The sky and what stands round
 * it lie on the surface as on the ponds (world/water.ts). At night a lamp under water in some. By December a few leaves lie on the
 * floor. A phone keeps the plain plate (world/surroundings.ts).
 */

/** Who moves in the water near the eye: x, z, how hard they stir it (0: nobody), and the body's size under it. */
const SWIMMERS = 4;
const swimmers = Array.from({ length: SWIMMERS }, () => new THREE.Vector4());
const night = { value: 0 };
let material: THREE.MeshStandardMaterial | null = null;

/** Three small trains of waves across each other: length (m), way (radians), slope. */
const WAVES: [number, number, number][] = [[0.95, 0.3, 0.03], [0.6, 2.2, 0.026], [0.37, -1.1, 0.02]];
const waves = WAVES.map(([length, angle, slope], i) => {
  const k = (Math.PI * 2) / length;
  return `grad += vec2(${Math.cos(angle).toFixed(4)}, ${Math.sin(angle).toFixed(4)}) * ${slope.toFixed(3)} * cos(dot(p, vec2(${(Math.cos(angle) * k).toFixed(4)}, ${(Math.sin(angle) * k).toFixed(4)})) - waterTime * ${Math.sqrt(9.81 * k).toFixed(3)} + ${(i * 1.9).toFixed(1)} + sin(dot(p, vec2(0.7, -0.5)) + waterTime * 0.3)) * clamp(1.0 - px * ${(k * 0.35).toFixed(3)}, 0.0, 1.0);`;
}).join('\n          ');

export function poolMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0 });
  m.name = 'pool';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      waterTime, waterRain, waterWind, waterMirror, mirrorPic: wet.mirror, mirrorMatrix: wet.mirrorMatrix,
      poolSwim: { value: swimmers }, poolNight: night, poolBare: wind.bare,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 poolAt;
        attribute vec4 poolBox;
        attribute vec4 poolAxis;
        varying vec2 vWater;
        varying float vWaterY;
        varying vec2 vWaterLens;
        varying vec2 vPoolAt;
        varying vec4 vPoolBox;
        varying vec4 vPoolAxis;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec3 poolIs = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWater = poolIs.xz;
        vWaterY = poolIs.y;
        vWaterLens = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
        vPoolAt = poolAt;
        vPoolBox = poolBox;
        vPoolAxis = poolAxis;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float waterTime;
        uniform float waterRain;
        uniform vec3 waterWind;
        uniform vec2 waterMirror;
        uniform sampler2D mirrorPic;
        uniform mat4 mirrorMatrix;
        uniform vec4 poolSwim[ ${SWIMMERS} ];
        uniform float poolNight;
        uniform float poolBare;
        varying vec2 vWater;
        varying float vWaterY;
        varying vec2 vWaterLens;
        varying vec2 vPoolAt;
        varying vec4 vPoolBox; // half its length and width, how deep at either end
        varying vec4 vPoolAxis; // its long way, its own number
        vec2 waterBend = vec2(0.0);
        /** What the sun gives the place under the water, over what it gives the surface; the lamp's light there. */
        float poolSun = 1.0;
        vec3 poolGlow = vec3(0.0);
        ${RAIN_GLSL}
        // The net of light the waves throw on the floor: ridges of two bent sines, brightest where they cross.
        float poolNet(vec2 p, float t) {
          vec2 w = p * 4.6 + 0.8 * vec2(sin(p.y * 3.1 + t * 1.2), sin(p.x * 3.7 - t * 1.0));
          float a = 1.0 - abs(sin(w.x + 1.1 * sin(w.y * 0.8 + t)));
          float b = 1.0 - abs(sin(w.y * 1.07 + 1.2 * sin(w.x * 0.7 - t * 0.9)));
          a *= a; b *= b;
          return a * a + b * b + 2.0 * a * b;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 p = vWater;
          float px = length(fwidth(p));
          vec2 grad = vec2(0.0);
          ${waves}
          grad *= 0.35 + 0.65 * waterWind.z; // sheltered: hedges and a house round it
          for (int i = 0; i < ${SWIMMERS}; i++) {
            vec4 s = poolSwim[i];
            if (s.z <= 0.0) continue;
            vec2 v = p - s.xy;
            float r = length(v);
            if (r < 5.0) grad += v / max(r, 0.1) * cos(r * 8.0 - waterTime * 7.5) * 0.24 * s.z * exp(-r * 0.7) * smoothstep(0.15, 0.6, r);
          }
          if (waterRain > 0.0) {
            float keep = clamp(1.0 - (px - 0.008) * 55.0, 0.0, 1.0) * min(1.0, waterRain * 3.0);
            if (keep > 0.0) { rainRings(p, 0.0, keep, grad); rainRings(p, 1.0, keep, grad); }
          }
          vec3 up = normalize(vec3(-grad.x, 1.0, -grad.y));
          normal = normalize((viewMatrix * vec4(up, 0.0)).xyz);
          waterBend = grad;

          // Down through it, in the pool's own axes: x along it, y up, z across.
          vec2 ax = vPoolAxis.xy;
          float own = vPoolAxis.z;
          vec3 seen = refract(normalize(vec3(vWater.x, vWaterY, vWater.y) - cameraPosition), up, 0.752);
          vec3 d = vec3(dot(seen.xz, ax), min(seen.y, -0.05), dot(seen.xz, vec2(-ax.y, ax.x)));
          d.xz += vec2(1e-5);
          vec2 h = vPoolBox.xy, at = clamp(vPoolAt, -h, h);
          float slope = (vPoolBox.w - vPoolBox.z) / (2.0 * h.x);
          float down = vPoolBox.z + slope * (at.x + h.x);
          float toFloor = down / max(-d.y - slope * d.x, 0.02);
          vec2 toWall = (h * sign(d.xz) - at) / d.xz;
          float t = max(0.0, min(toFloor, min(toWall.x, toWall.y)));
          bool floored = toFloor <= min(toWall.x, toWall.y);
          vec3 hit = vec3(at.x + d.x * t, d.y * t, at.y + d.z * t);

          // Its lining: small light blue tiles, a pale grey one, sand, or slate. A band of darker tiles at the water's line.
          vec3 tone = own < 0.4 ? vec3(0.3, 0.5, 0.58) : own < 0.7 ? vec3(0.44, 0.5, 0.5) : own < 0.88 ? vec3(0.56, 0.51, 0.39) : vec3(0.1, 0.125, 0.14);
          vec2 q = floored ? hit.xz : toWall.x < toWall.y ? vec2(hit.z, hit.y) : vec2(hit.x, hit.y);
          float tile = own < 0.4 ? 0.1 : 0.6;
          vec2 joint = abs(fract(q / tile) - 0.5) * tile;
          float fine = clamp(1.0 - px * (1.0 + t) * 1.6 / tile, 0.0, 1.0);
          tone *= 1.0 - 0.28 * fine * smoothstep(0.5 * tile - 0.012, 0.5 * tile - 0.004, max(joint.x, joint.y));
          tone *= 1.0 + 0.16 * fine * (rainHash(floor(q / tile)).x - 0.5);
          if (!floored) tone = mix(tone, tone * vec3(0.25, 0.42, 0.62), smoothstep(-0.2, -0.17, hit.y));
          // A little silt in the corners, and the leaves nobody fished out yet.
          vec2 rim = h - abs(hit.xz);
          float corner = min(rim.x, rim.y);
          if (floored) {
            tone *= mix(vec3(1.0), vec3(0.72, 0.74, 0.62), 0.5 * exp(-corner * 3.5));
            float fallen = smoothstep(0.0, 0.55, poolBare);
            if (fallen > 0.0) {
              vec2 c = hit.xz / 0.34, cell = floor(c);
              vec2 r1 = rainHash(cell + own * 71.0), r2 = rainHash(cell.yx + 17.3 + own * 31.0);
              vec2 v = (c - cell - 0.25 - 0.5 * r1) * 0.34;
              float turn = r2.x * 6.283;
              v = vec2(v.x * cos(turn) + v.y * sin(turn), v.y * cos(turn) - v.x * sin(turn));
              float leaf = 1.0 - smoothstep(0.7, 1.0, length(v / vec2(0.055, 0.03 + 0.012 * r1.x)));
              tone = mix(tone, vec3(0.16, 0.085, 0.035) * (0.6 + 0.8 * r2.y), leaf * step(r2.y, fallen * (0.1 + 0.4 * exp(-corner * 2.2))));
            }
          }

          // The sun down there: through the surface the other way, unless the pool's own edge stands before it.
          #if NUM_DIR_LIGHTS > 0
          {
            vec3 sun = inverseTransformDirection(directionalLights[0].direction, viewMatrix);
            vec3 ray = refract(-sun, vec3(0.0, 1.0, 0.0), 0.752);
            float steep = max(0.25, -ray.y);
            vec3 r = vec3(dot(ray.xz, ax), 0.0, dot(ray.xz, vec2(-ax.y, ax.x))) / steep;
            vec2 from = hit.xz + r.xz * hit.y; // where that light came in at the surface
            vec2 open = h - abs(from);
            poolSun = smoothstep(-0.02, 0.05, min(open.x, open.y) - 0.04);
            // A wall takes it by how it stands to it.
            if (!floored) {
              vec2 face = toWall.x < toWall.y ? vec2(-sign(d.x), 0.0) : vec2(0.0, -sign(d.z));
              poolSun *= clamp(-dot(face, r.xz), 0.0, 1.6);
            }
            // The net sharpest half a metre to two down, softer deeper; gone where a mesh would be under a pixel or two.
            float net = poolNet(vWater - vPoolAt.x * ax - vPoolAt.y * vec2(-ax.y, ax.x) + from.x * ax + from.y * vec2(-ax.y, ax.x), waterTime * 0.9);
            poolSun *= mix(1.0, 0.55 + 0.75 * net, clamp(1.0 - px * 7.0, 0.0, 1.0) * smoothstep(0.0, 0.3, -hit.y) * 0.85);
          }
          #endif
          // The water takes the red first, and gives back a little blue green of its own.
          float path = t - hit.y;
          vec3 through = exp(-vec3(0.44, 0.075, 0.05) * path);
          float murk = 1.0 - exp(-0.13 * path);
          float shut = 1.0 - 0.45 * exp(-corner * 2.6) * smoothstep(0.0, 1.0, -hit.y); // less sky in its corners
          diffuseColor.rgb = mix(tone * through * shut, vec3(0.045, 0.165, 0.185), murk);
          // Those in it, seen through it: a darker shape that the waves pull about.
          for (int i = 0; i < ${SWIMMERS}; i++) {
            vec4 s = poolSwim[i];
            if (s.w <= 0.0) continue;
            vec2 v = p + seen.xz / max(-seen.y, 0.2) * 0.45 + grad * 1.4 - s.xy;
            diffuseColor.rgb *= 1.0 - 0.62 * (1.0 - smoothstep(0.12, 0.46, length(v) / s.w));
          }
          // The lamp under water, in the wall at the deep end, in half of them.
          if (poolNight > 0.0 && fract(own * 7.7) > 0.45) {
            vec3 lamp = vec3(h.x, -0.6, 0.0);
            float far = distance(hit, lamp);
            poolGlow = tone * exp(-vec3(0.44, 0.075, 0.05) * (t + far)) * (1.5 / (1.0 + far * far * 0.55)) + vec3(0.02, 0.2, 0.24) * murk * exp(-0.22 * distance(vec3(at.x, 0.0, at.y), lamp));
            poolGlow *= poolNight * 0.34;
          }
          roughnessFactor = 0.05 + 0.05 * clamp(px * 6.0, 0.0, 1.0) + 0.06 * waterRain;
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += poolGlow;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = material.specularColorBlended = vec3(0.02); // water, where stone has 0.04')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        ${MIRROR_GLSL}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= poolSun;');
    washWaterOn(shader); // a helicopter over it: rings, chop, spray (world/washShader.ts)
  };
  material = m;
  return m;
}

/** A pool's surface at its level, over its plate's outline. */
export function poolSurface(pool: Pool, ring: [number, number][]): THREE.BufferGeometry {
  const n = ring.length;
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const at = new Float32Array(n * 2), box = new Float32Array(n * 4), axis = new Float32Array(n * 4);
  ring.forEach(([x, z], i) => {
    const dx = x - pool.x, dz = z - pool.z;
    position.set([x, pool.level, z], i * 3);
    normal.set([0, 1, 0], i * 3);
    uv.set([x, z], i * 2);
    at.set([dx * pool.ux + dz * pool.uz, dz * pool.ux - dx * pool.uz], i * 2);
    box.set([pool.hu, pool.hv, pool.shallow, pool.deep], i * 4);
    axis.set([pool.ux, pool.uz, pool.own, 0], i * 4);
  });
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['poolAt', at, 2], ['poolBox', box, 4], ['poolAxis', axis, 4]] as const) {
    g.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  // Facing up, whichever way round the outline goes.
  const turn = ring.reduce((s, [x, z], i) => s + x * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * z, 0);
  const index: number[] = [];
  for (let i = 1; i < n - 1; i++) index.push(0, turn > 0 ? i + 1 : i, turn > 0 ? i : i + 1);
  g.setIndex(index);
  return g;
}

/** The ladder over the side at the deep end: two bent steel tubes from the coping down into the water. */
export function poolLadder(pool: Pool): THREE.BufferGeometry {
  const wide = 0.25, r = 0.02;
  const tubes: THREE.BufferGeometry[] = [];
  const top = pool.level + 0.06;
  const u = pool.hu * 0.72;
  const to = (along: number, y: number, over: number) => new THREE.Vector3(
    pool.x + pool.ux * along - pool.uz * over, y, pool.z + pool.uz * along + pool.ux * over);
  for (const s of [-wide, wide]) {
    const v = pool.hv;
    const curve = new THREE.CatmullRomCurve3([
      to(u + s, top - 0.06, v + 0.42), to(u + s, top + 0.45, v + 0.4), to(u + s, top + 0.74, v + 0.24), to(u + s, top + 0.72, v + 0.02), to(u + s, top + 0.42, v - 0.1), to(u + s, top - 0.14, v - 0.12),
    ], false, 'centripetal');
    tubes.push(new THREE.TubeGeometry(curve, 18, r, 8, false));
  }
  const g = mergeGeometries(tubes)!;
  tubes.forEach((t) => t.dispose());
  return g;
}

/** Someone's feet, the same object from frame to frame (world/treaders.ts). */
type Feet = (who: object, x: number, y: number, z: number) => void;
/** How each stirs the water (0 to 1, eased) and where they were */
const stirs = new WeakMap<object, { x: number; z: number; k: number }>();
let at = 0;
let step = 0;
const wade: Feet = (who, x, y, z) => {
  if (at >= SWIMMERS || !inPoolWater(x, y, z)) return;
  let s = stirs.get(who);
  if (!s) stirs.set(who, (s = { x, z, k: 1 })); // just in: a splash
  const pace = step > 0 ? Math.hypot(x - s.x, z - s.z) / step : 0;
  s.k += (0.3 + 0.7 * Math.min(1, pace / 1.2) - s.k) * Math.min(1, step * (pace > 0.3 ? 4 : 1.2));
  s.x = x;
  s.z = z;
  swimmers[at++].set(x, z, s.k, 1);
};

/** Each frame: the waves' clock, the night (0 to 1), and whoever `all` calls is in the water makes rings in it. */
export function poolStep(dt: number, dark: number, all: (wade: Feet) => void): void {
  if (!material) return;
  waterClock();
  night.value = dark;
  at = 0;
  step = dt;
  all(wade);
  while (at < SWIMMERS) swimmers[at++].set(0, 0, 0, 0);
}
