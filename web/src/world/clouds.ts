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
 * Nothing is read finer than it is sampled (24 Dec 2026): the block of noise has smaller copies of itself, and every read
 * takes the one for its step along the ray, or for the patch of sky a point of the map covers. Without them the veils low
 * in the sky fell apart into rows of dots, and the heaps' edges into grain. The ray takes long steps through clear air
 * and short ones once it is in a cloud, so a far cloud's edge has its billows too.
 *
 * Only what is drawn: their shadows over the land are a pattern of their own (world/cloudShadow.ts), and they thin out round the sun, which keeps shining as the shadows
 * say. On a computer only; the module is fetched by the first preset that has it. Low has them too since 27 Dec 2026, painted
 * at a quarter of the pace: a clear gradient over half the screen gave Low away more than anything else. On a weak built-in chip
 * they take 0.1 ms of a picture's 7.5. The maps hold shares of light
 * (8 bits), not light itself, so nothing here can run over in a half-float picture.
 */

/** Tiles along each side of the map. */
const TILES = 8;
/** How much is spent on them: Low's, Medium's, and High's and Ultra's */
export type CloudCare = 'low' | 'medium' | 'high';
/** The map's side in pixels. Low has Medium's: a page that comes down to it keeps its sky. */
const SIZE = { low: 1024, medium: 1024, high: 1536 };
/** Frames for a tile, once the first two maps are there: on Low a map takes about four seconds, some 40 m of wind. */
const PACE = { low: 4, medium: 1, high: 1 };
/** Steps a ray may take at most, and how long a short one is beside a long one. */
const MARCH = { medium: { STEPS: 72, SHORT: '0.24' }, high: { STEPS: 110, SHORT: '0.16' } }; // (Low's are Medium's: the same shader)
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
  const float BLOCK = float(BLOCK_SIDE); // the noise's points along a side
  const int LONG = 34; // long steps through the whole layer
  const int SUN_STEPS = 5;

  // How far a ray going up by dy goes to a height h over a round earth (km).
  float reach(float dy, float h) {
    const float R = 6371.0;
    float b = R * dy;
    return (2.0 * R * h + h * h) / (b + sqrt(b * b + 2.0 * R * h + h * h));
  }

  // The noise's smaller copy whose points lie as far apart as the samples: "turns" of the block a km, "span" km apart.
  float copyFor(float turns, float span) { return log2(max(turns * span * BLOCK, 1.0)); }

  // Where the clouds stand, some 2 to 8 km apart and of uneven size.
  float standing(vec3 q) {
    float field = textureLod(noise, vec3(q.xz * 0.061, 0.31), 0.0).r * 0.68 + textureLod(noise, vec3(q.zx * 0.019, 0.77), 0.0).r * 0.32;
    return smoothstep(1.0 - cover, 1.0 - cover + 0.2, field);
  }

  // How thick the air is at q (km, drifted along) with "here" of a cloud standing there, over a sample "span" km long.
  float density(vec3 q, float here, float span, bool fine) {
    float h = (q.y - BASE) / (TOP - BASE);
    if (h <= 0.0 || h >= 1.0 || here <= 0.0) return 0.0;
    // A flat base, round shoulders, and the strong ones taller.
    float shape = smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.15 + 0.35 * here, 0.35 + 0.65 * here, h));
    float body = textureLod(noise, q * vec3(0.32, 0.42, 0.32), copyFor(0.36, span)).r;
    float d = body - (1.0 - here * shape * 0.78);
    if (d <= 0.0) return 0.0;
    if (fine) {
      float crumbs = textureLod(noise, q * 1.35, copyFor(1.35, span)).g * 0.68 + textureLod(noise, q * 3.7, copyFor(3.7, span)).g * 0.32;
      d -= (1.0 - crumbs) * 0.26 * (1.0 - smoothstep(0.0, 0.45, d));
    }
    return clamp(d * 3.2, 0.0, 1.0);
  }

  // An even scatter over neighbouring points: what is left of the steps averages out as the map is drawn larger.
  float scatter(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  // A slow read of the noise's smaller copy "m", curved between its points too: a bend read straight between them has kinks.
  float slow(vec2 p, float z, float m) {
    float n = BLOCK * exp2(-m);
    vec2 at = p * n - 0.5, i = floor(at), f = at - i;
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return textureLod(noise, vec3((i + f + 0.5) / n, z), m).r;
  }

  // The veils' strands at "turns" of the block a km along and across them, "slant" across for each km along: the smaller
  // copy for the patch of the layer a point of the map covers ("a" and "b": to the points beside it).
  vec2 strands(vec2 w, vec2 a, vec2 b, vec2 turns, float slant, float z) {
    mat2 to = mat2(turns.x, slant * turns.y, 0.0, turns.y);
    return textureLod(noise, vec3(to * w, z), log2(max(max(length(to * a), length(to * b)) * BLOCK, 1.0))).rg;
  }

  // The veils: ice cloud combed out by the wind up there into long strands that bend and curl, fine lines slanting
  // through a soft body, in patches with clear air between them.
  float veils(vec3 d) {
    vec2 v = d.xz * reach(d.y, VEIL) + drift * 1.6;
    vec2 w = vec2(v.x * 0.94 + v.y * 0.34, v.y * 0.94 - v.x * 0.34);
    w.y += (slow(w * 0.011, 0.5, 2.0) - 0.5) * 5.5 + (slow(w * 0.035, 0.7, 2.0) - 0.5) * 2.2;
    vec2 a = dFdx(w), b = dFdy(w);
    float body = strands(w, a, b, vec2(0.009, 0.05), 0.0, 0.2).r, folds = strands(w, a, b, vec2(0.02, 0.17), 0.064, 0.6).r;
    float lines = strands(w, a, b, vec2(0.08, 0.55), 0.16, 0.4).g;
    float where = smoothstep(0.38, 0.85, slow(v * 0.013, 0.9, 1.0));
    return 0.5 * pow(smoothstep(0.3, 0.85, (body + folds) * 0.5), 1.25) * mix(0.65, 1.0, smoothstep(0.2, 0.8, lines)) * where;
  }

  void main() {
    vec2 e = vUv * 2.0 - 1.0;
    float r2 = dot(e, e);
    gl_FragColor = vec4(0.0);
    vec3 d = normalize(vec3(2.0 * e.x, max(1.0 - r2, 0.004), 2.0 * e.y));
    float veil = veils(d); // before any point stops: it looks at the points beside it
    if (r2 > 1.03) return; // under the horizon
    float point = 4.0 / (size * (1.0 + r2)); // the angle a point of the map covers

    float from = reach(d.y, BASE), whole = reach(d.y, TOP), to = min(whole, from + 7.0);
    float stride = (to - from) / float(LONG);
    float tread = max(stride * SHORT, 0.014);
    float at = from + stride * scatter(vUv * size + salt), last = from;
    float through = 1.0, sun = 0.0, sky = 0.0;
    float clear = -1.0; // short steps since the last cloud; under 0: no cloud yet, long steps
    for (int i = 0; i < STEPS; i++) {
      if (at > to) break;
      vec3 q = d * at;
      q.y = mix(BASE, TOP, (at - from) / max(whole - from, 0.001)); // the height over a round earth
      q.xz += drift;
      float here = standing(q);
      if (clear < 0.0) {
        if (density(q, here, stride, false) > 0.0) {
          at = max(at - stride, last); // back to where it was still clear, and on in short steps
          clear = 0.0;
        } else at += stride;
        continue;
      }
      float den = density(q, here, max(tread, at * point), true);
      if (den > 0.0) {
        clear = 0.0;
        float depth = 0.0, go = 0.05;
        vec3 s = q;
        for (int k = 0; k < SUN_STEPS; k++) {
          s += sunDir * go;
          depth += density(s, k < 3 ? here : standing(s), go, k < 2) * go;
          go *= 1.7;
        }
        // Light dies off fast at first, then slowly: it bounces about in a cloud. Thin edges send back less.
        float lit = max(exp(-depth * 9.0), 0.5 * exp(-depth * 2.2)) * (1.0 - 0.45 * exp(-den * 9.0));
        float h = (q.y - BASE) / (TOP - BASE);
        float a = 1.0 - exp(-den * 13.0 * tread);
        sun += through * a * lit;
        sky += through * a * (0.5 + 0.5 * smoothstep(0.0, 0.6, h));
        through *= 1.0 - a;
        if (through < 0.01) { through = 0.0; break; }
      } else if (++clear > 6.0) clear = -1.0;
      at += tread;
      last = at;
    }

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
  /** Frames since the last tile */
  private waited = 0;
  private done = 0;
  private come = 0;
  private quad: FullScreenQuad | null = null;
  private quadFor = 0;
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
    this.tile = this.waited = this.done = this.come = 0;
  }

  /** Paints a tile and hands the sky its maps. `amount` 0 to 1: how much of the clouds the mood has (0: nothing is done). */
  update(dt: number, sky: Sky, care: CloudCare, amount: number, light: { sun: THREE.Color; sky: THREE.Color; dir: THREE.Vector3 }): void {
    if (this.making) {
      const end = performance.now() + BUDGET;
      while (performance.now() < end) {
        const got = this.making.next();
        if (!got.done) continue;
        this.making = null;
        const t = new THREE.Data3DTexture(got.value, N, N, N);
        t.format = THREE.RGFormat;
        t.magFilter = THREE.LinearFilter;
        t.minFilter = THREE.LinearMipmapLinearFilter; // the smaller copies (see above)
        t.generateMipmaps = true;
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
    const size = SIZE[care];
    if (this.maps[0]?.width !== size) {
      this.drop();
      for (let i = 0; i < 3; i++) this.maps.push(new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false }));
    }
    const pace = this.done < 2 ? 1 : PACE[care];
    if (++this.waited >= pace) (this.waited = 0), this.paint(size, light.dir);
    if (this.done < 2) return sky.noFair();
    this.come = Math.min(1, this.come + dt / COME);
    sky.setFair(this.maps[0].texture, this.maps[1].texture, (this.tile + this.waited / pace) / (TILES * TILES), amount * this.come, light.sun, light.sky, light.dir);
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
    if (!this.quad || this.quadFor !== size) {
      (this.quad?.material as THREE.Material | undefined)?.dispose();
      this.quad?.dispose();
      this.quadFor = size;
      const defines = { BLOCK_SIDE: N, ...(size === SIZE.high ? MARCH.high : MARCH.medium) };
      this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, defines, vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }));
    }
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
