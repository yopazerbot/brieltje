import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { BLOCK as N, cloudBlock } from './cloudNoise';
import type { Sky } from './sky';
import { wind } from './wind';

/**
 * Fair-weather clouds on a sunny day and at dusk (22 Dec 2026): the winter's sky photos are clear, so half the screen
 * was an empty gradient. Heaps of cumulus from 1.1 to 2.3 km up and thin veils of ice cloud far above them, drifting
 * with the one wind (world/wind.ts).
 *
 * As big games do it: a small block of noise that repeats in all three directions, a ray stepped through the layer of
 * air, and at each step a few more towards the sun, so a cloud is bright on its sunlit side, grey underneath and see-through
 * at its edges. Doing that for every pixel of every frame is too much for a browser, and clouds hardly change from one
 * frame to the next. So it is painted into a map of the sky's upper half, one tile of 64 a frame (about a second for the
 * whole), and the sky (world/sky.ts) reads the last two maps and goes smoothly from one to the other: two reads a pixel.
 *
 * Only what is drawn: their shadows over the land are a pattern of their own (world/cloudShadow.ts), and they thin out round the sun, which keeps shining as the shadows
 * say. Medium and up on a computer; the module is fetched by the first preset that has it. The maps hold shares of light
 * (8 bits), not light itself, so nothing here can run over in a half-float picture.
 */

/** Tiles along each side of the map. */
const TILES = 8;
/** The map's side in pixels: Medium's, and High's and Ultra's. */
const SIZE = { medium: 1024, high: 1536 };
/** Milliseconds a frame for making the noise. */
const BUDGET = 3;
/** Seconds for the clouds to come up once the first maps are there. */
const COME = 4;

const fragmentShader = /* glsl */ `
  precision highp sampler3D;
  uniform sampler3D noise;
  uniform vec3 sunDir;
  uniform vec2 drift; // km
  uniform float cover;
  uniform float size;
  uniform float salt;
  varying vec2 vUv;

  const float BASE = 1.1, TOP = 2.3, VEIL = 7.5; // km
  const int STEPS = 56;
  const int SUN_STEPS = 5;

  // How far a ray going up by dy goes to a height h over a round earth (km).
  float reach(float dy, float h) {
    const float R = 6371.0;
    float b = R * dy;
    return (2.0 * R * h + h * h) / (b + sqrt(b * b + 2.0 * R * h + h * h));
  }

  float density(vec3 p, bool fine) {
    float h = (p.y - BASE) / (TOP - BASE);
    if (h <= 0.0 || h >= 1.0) return 0.0;
    vec3 q = vec3(p.x + drift.x, p.y, p.z + drift.y);
    // Where the clouds stand, some 2 to 8 km apart and of uneven size.
    float field = texture(noise, vec3(q.xz * 0.061, 0.31)).r * 0.68 + texture(noise, vec3(q.zx * 0.019, 0.77)).r * 0.32;
    float here = smoothstep(1.0 - cover, 1.0 - cover + 0.2, field);
    if (here <= 0.0) return 0.0;
    // A flat base, round shoulders, and the strong ones taller.
    float shape = smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.15 + 0.35 * here, 0.35 + 0.65 * here, h));
    float body = texture(noise, q * vec3(0.32, 0.42, 0.32)).r;
    float d = body - (1.0 - here * shape * 0.78);
    if (d <= 0.0) return 0.0;
    if (fine) {
      float crumbs = texture(noise, q * 1.35).g * 0.68 + texture(noise, q * 3.7).g * 0.32;
      d -= (1.0 - crumbs) * 0.26 * (1.0 - smoothstep(0.0, 0.45, d));
    }
    return clamp(d * 3.2, 0.0, 1.0);
  }

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  void main() {
    vec2 e = vUv * 2.0 - 1.0;
    float r2 = dot(e, e);
    gl_FragColor = vec4(0.0);
    if (r2 > 1.03) return; // under the horizon
    vec3 d = vec3(2.0 * e.x, max(1.0 - r2, 0.004), 2.0 * e.y) / (1.0 + r2);
    d = normalize(d);

    float from = reach(d.y, BASE), to = min(reach(d.y, TOP), from + 7.0);
    float stride = (to - from) / float(STEPS);
    float at = from + stride * (0.25 + 0.5 * hash(vUv * size + salt));
    float through = 1.0, sun = 0.0, sky = 0.0;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = d * at;
      p.y = mix(BASE, TOP, (at - from) / max(reach(d.y, TOP) - from, 0.001)); // the height over a round earth
      float den = density(p, true);
      if (den > 0.0) {
        float depth = 0.0, go = 0.05;
        vec3 s = p;
        for (int k = 0; k < SUN_STEPS; k++) {
          s += sunDir * go;
          depth += density(s, k < 2) * go;
          go *= 1.7;
        }
        // Light dies off fast at first, then slowly: it bounces about in a cloud. Thin edges send back less.
        float lit = max(exp(-depth * 9.0), 0.5 * exp(-depth * 2.2)) * (1.0 - 0.45 * exp(-den * 9.0));
        float h = (p.y - BASE) / (TOP - BASE);
        float a = 1.0 - exp(-den * 13.0 * stride);
        sun += through * a * lit;
        sky += through * a * (0.5 + 0.5 * smoothstep(0.0, 0.6, h));
        through *= 1.0 - a;
        if (through < 0.01) { through = 0.0; break; }
      }
      at += stride;
    }

    // The veils: ice cloud combed out by the wind up there, long one way and fine the other.
    vec2 v = d.xz * reach(d.y, VEIL) + drift * 1.6;
    vec2 w = vec2(v.x * 0.94 + v.y * 0.34, v.y * 0.94 - v.x * 0.34);
    w.y += (texture(noise, vec3(w * 0.011, 0.5)).r - 0.5) * 2.2;
    float strands = texture(noise, vec3(w.x * 0.011, w.y * 0.05, 0.2)).r * 0.4 + texture(noise, vec3(w.x * 0.03, w.y * 0.19, 0.6)).r * 0.33
      + texture(noise, vec3(w.x * 0.07, w.y * 0.62, 0.4)).g * 0.27;
    float where = smoothstep(0.35, 0.85, texture(noise, vec3(v * 0.011, 0.9)).r);
    float veil = 0.42 * pow(smoothstep(0.3, 0.95, strands), 1.6) * where;

    gl_FragColor = vec4(sun, sky, veil * through, 1.0 - through);
  }`;

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

export class Clouds {
  private making: Generator<void, Uint8Array<ArrayBuffer>> | null = cloudBlock();
  /** The maps: the two shown, and the one being painted */
  private maps: THREE.WebGLRenderTarget[] = [];
  private tile = 0;
  private done = 0;
  private come = 0;
  private quad: FullScreenQuad | null = null;
  private uniforms = {
    noise: { value: null as THREE.Data3DTexture | null },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    drift: { value: new THREE.Vector2() },
    cover: { value: 0.43 },
    size: { value: 0 },
    salt: { value: 0 },
  };
  private at = new THREE.Vector2(Math.random() * 40, Math.random() * 40);

  constructor(private renderer: THREE.WebGLRenderer) {}

  /** Lets the maps go (a preset without them). The noise stays: it is small, and made once. */
  drop(): void {
    for (const m of this.maps) m.dispose();
    this.maps = [];
    this.tile = this.done = this.come = 0;
  }

  /** Paints a tile and hands the sky its maps. `amount` 0 to 1: how much of the clouds the mood has (0: nothing is done). */
  update(dt: number, sky: Sky, big: boolean, amount: number, light: { sun: THREE.Color; sky: THREE.Color; dir: THREE.Vector3 }): void {
    if (this.making) {
      const end = performance.now() + BUDGET;
      while (performance.now() < end) {
        const got = this.making.next();
        if (!got.done) continue;
        this.making = null;
        const t = new THREE.Data3DTexture(got.value, N, N, N);
        t.format = THREE.RGFormat;
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
        t.unpackAlignment = 1;
        t.needsUpdate = true;
        this.uniforms.noise.value = t;
        break;
      }
      return;
    }
    // About 9 m/s up there in the sunny day's breeze, in km.
    this.at.addScaledVector(wind.dir.value, -wind.speed.value * dt * 0.009);
    if (amount <= 0) return sky.noFair();
    const size = big ? SIZE.high : SIZE.medium;
    if (this.maps[0]?.width !== size) {
      this.drop();
      for (let i = 0; i < 3; i++) this.maps.push(new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false }));
    }
    this.paint(size, light.dir);
    if (this.done < 2) return sky.noFair();
    this.come = Math.min(1, this.come + dt / COME);
    sky.setFair(this.maps[0].texture, this.maps[1].texture, this.tile / (TILES * TILES), amount * this.come, light.sun, light.sky, light.dir);
  }

  private paint(size: number, dir: THREE.Vector3): void {
    const u = this.uniforms;
    if (this.tile === 0) {
      // One map, one moment: where the clouds and the sun are is held while it is painted.
      u.drift.value.copy(this.at);
      u.sunDir.value.copy(dir);
      u.size.value = size;
      u.salt.value = (u.salt.value + 17.3) % 97;
    }
    this.quad ??= new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }));
    const r = this.renderer, map = this.maps[2], s = size / TILES;
    map.scissorTest = true;
    map.scissor.set((this.tile % TILES) * s, Math.floor(this.tile / TILES) * s, s, s);
    const target = r.getRenderTarget(), clear = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(map);
    this.quad.render(r);
    r.setRenderTarget(target);
    r.autoClear = clear;
    if (++this.tile < TILES * TILES) return;
    this.tile = 0;
    this.done++;
    const [a, b, c] = this.maps;
    this.maps = [b, c, a]; // the older one shown is painted over next
  }
}
