import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { gpuName, startQuality } from '../graphics';
import { dayNow, noonSunHeight } from './season';
import { Sky } from './sky';
import { ROUND } from './hazeWay';
import { BAKE_SKY, hazeScale, skyUrl, sunnySkyFor } from './sunnySkies';
import { warmSkyLight } from './warmShaders';
import { phone } from '../device';

/**
 * Sky and sunlight from a real photographed sky (Poly Haven HDRI, CC0).
 * The sky image lights every surface softly; the sun itself is a directional
 * light that casts the sharp shadows, placed where the sun is in the photo.
 * One sun: the copy of the photo that lights the world has its sun (or moon) and the bright halo round it painted
 * out (paintOutSun), so that light comes only from the directional light, shadowed; the sky you see keeps its sun.
 * The sky is turned so the sun comes from the side we want (house.sun). The sunny photo is the day's: one of five,
 * its sun nearest the height of that day's noon sun (world/sunnySkies.ts).
 * Distance haze takes the sky's colour at the horizon. The sky seen is
 * drawn by world/sky.ts, where its clouds drift.
 *
 * The other skies of the weather (world/weather.ts: overcast, night) come through `loadSky` when they are first
 * chosen, prepared the same way, and swap in for this one without a shader of the world being compiled again.
 */

/** A photographed sky, ready to light the world and be seen. */
export interface SkyLook {
  /** The photo, equirectangular, for the background (world/sky.ts) */
  photo: THREE.DataTexture;
  /** Its light for every surface (the scene's environment) */
  env: THREE.Texture;
  /** How far it is turned round the vertical (radians, the scene's environment rotation) */
  turn: number;
  /** Where its brightest spot (the sun, the moon) is in the world, after the turn */
  bright: THREE.Vector3;
  /** The colour just above the horizon, all the way round (for the haze) */
  haze: THREE.Color;
  /** The same by direction (world/hazeWay.ts ROUND of them, evenly from +x towards +z in the world), three numbers each */
  low: Float32Array;
  /**
   * How much light its lighting copy (`env`, the sun painted out) sends onto an upward-facing surface (the
   * cosine-weighted mean of its upper half, luminance)
   */
  irradiance: number;
  /**
   * What painting out its sun (or moon) and halo took away from that, in the same measure: the light the directional
   * light carries instead (0 for a photo without a sun spot). The bakes still hold it (world/bakedLight.ts).
   */
  sun: number;
}

/** Luminance above which a pixel of a sky photo is its sun or moon, not sky (the photos' brightest clouds are about 20). */
const SUN_SPOT = 100;
/**
 * Radians from the sun: within the first its disc and halo are painted out whole, out to the second the photo comes
 * back, eased by the angle. Measured round the sunny photo's sun: 0.5 degrees hold 65 % of all the light onto the
 * ground, the halo out to 10 degrees another 8 % (a mean of 1.3 there against the sky's 0.7 beyond 12); the night
 * photo's moon alike. From 9 to 16 degrees the painted sky's mean stays within 0.67 to 0.75 all the way out: no ring
 * (7 to 12, eased by the cosine, left one of 0.97 at 10 degrees).
 */
const SUN_IN = (9 * Math.PI) / 180;
const SUN_OUT = (16 * Math.PI) / 180;

/**
 * A phone or tablet (src/device.ts): the sky's light maps made from the photo at 1024 pixels across instead of 2048
 * (768 x 1024 instead of 1536 x 2048, a quarter of the memory, each). On a canvas some 700 pixels wide nothing shows
 * the difference; the background keeps the whole photo. An iPhone's start ran out of memory: some 56 MB less on its graphics chip, 20 MB less beside it.
 */
const PHONE = phone;
const PHONE_LIGHT_WIDTH = 1024;
/** Pixels across the photo every sky's light maps are made from on a computer (a smaller photo is stretched to it). */
export const LIGHT_WIDTH = 2048;

/** What the bakes need of the photo they were made under: where its sun stands in the world, its light without and with it. */
export type BakeSky = Pick<SkyLook, 'bright' | 'irradiance' | 'sun'>;

/**
 * The sunny sky and the background drawn from it, once loaded (world/weather.ts swaps other skies in); `bake`: the
 * photo the bakes were made under (the 48-degree one), measured when it is the sunny sky, else from its numbers.
 */
export const environment: { sunny: SkyLook | null; sky: Sky | null; sunDir: THREE.Vector3 | null; bake: BakeSky | null; clouds: number } = {
  sunny: null, sky: null, sunDir: null, bake: null, clouds: 1, // clouds: see SunnySky.clouds, the day's photo's
};

/** A direction on `dir`'s compass side, `h` radians over the horizon. */
function onSide(dir: THREE.Vector3, h: number): THREE.Vector3 {
  const across = Math.hypot(dir.x, dir.z) || 1;
  return new THREE.Vector3((dir.x / across) * Math.cos(h), Math.sin(h), (dir.z / across) * Math.cos(h));
}

/**
 * Load and prepare a sky photo. `gain` scales its light (the night's photo is far brighter than a night); `width`:
 * a smaller photo is stretched to this many pixels across first, so its light maps come out the same size for every
 * photo (LIGHT_WIDTH; their size is part of every surface's shader: another size would compile them all again).
 * `wantedDir`: the compass direction its brightest spot is turned to. `clear`: the night's: the background loses its
 * smudged stars and its moon (world/nightSky.ts draws them).
 */
export async function loadSky(renderer: THREE.WebGLRenderer, url: string, wantedDir: THREE.Vector3, gain = 1, width = 0, clear = false): Promise<SkyLook> {
  const loader = new HDRLoader().setDataType(THREE.FloatType);
  const hdr = await loader.loadAsync(url);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const { data, width: w, height: h } = hdr.image as { data: Float32Array; width: number; height: number };
  if (gain !== 1) for (let i = 0; i < data.length; i++) if ((i & 3) !== 3) data[i] *= gain;

  // Find the sun: the brightest pixel of the photo.
  let best = 0;
  let bestIndex = 0;
  for (let i = 0; i < w * h; i++) {
    const lum = data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722;
    if (lum > best) {
      best = lum;
      bestIndex = i;
    }
  }
  const px = bestIndex % w;
  const py = Math.floor(bestIndex / w);
  const lon = ((px + 0.5) / w - 0.5) * Math.PI * 2;
  const lat = (0.5 - (py + 0.5) / h) * Math.PI;
  const photoSun = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));

  // The sky's light maps (and the background) are kept as half-precision floats, which end at
  // 65504. The sun's brightest pixels go past that (73216): an iPhone's graphics chip turns them
  // into infinity, and blurring the maps spreads it into every reflection, so every surface came
  // out black while the sky looked fine. Capped a little under; the sunlight itself comes from
  // the directional light.
  for (let i = 0; i < data.length; i++) if (data[i] > 60000) data[i] = 60000;

  // Turn the sky around the vertical axis so its sun sits at the wanted compass direction.
  const turn = Math.atan2(photoSun.z, photoSun.x) - Math.atan2(wantedDir.z, wantedDir.x);
  const bright = photoSun.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).normalize();

  // Haze: far things fade into the colour of the sky just above the horizon (averaged all
  // the way round), so the ground's far edge and the distant houses melt into the sky.
  const haze = new THREE.Color(0, 0, 0);
  let n = 0;
  for (let y = Math.floor(h * 0.47); y < Math.floor(h * 0.495); y++) {
    for (let x = 0; x < w; x += 4) {
      const i = (y * w + x) * 4;
      haze.r += data[i];
      haze.g += data[i + 1];
      haze.b += data[i + 2];
      n++;
    }
  }
  haze.multiplyScalar(1 / Math.max(1, n));
  const low = lowSky(data, w, h, turn);

  // The light maps are made from the photo stretched to LIGHT_WIDTH (see above); the background keeps the
  // small photo, which is all the graphics memory it takes.
  const lightWidth = PHONE ? PHONE_LIGHT_WIDTH : width;
  let source = lightWidth && w < lightWidth ? stretch(hdr, lightWidth) : PHONE && w > lightWidth ? shrink(hdr, lightWidth) : hdr;
  // That copy lights the world without the photo's sun and halo (painted out in place; where it is the photo itself,
  // a copy for the time the light maps take: the photo, the background, keeps them). A photo without a sun spot
  // (overcast, dusk) lights as it is.
  const { data: lit, width: lw, height: lh } = source.image as { data: Float32Array; width: number; height: number };
  const full = irradianceOf(lit, lw, lh);
  let irradiance = full;
  if (best > SUN_SPOT) {
    if (source === hdr) source = like(hdr, data.slice(), w, h);
    paintOutSun((source.image as { data: Float32Array }).data, lw, lh, photoSun);
    irradiance = irradianceOf((source.image as { data: Float32Array }).data, lw, lh);
  }
  if (clear) clearNight(data, w, h, photoSun); // the light maps have their own copy by now: the light stays as it was
  for (const t of new Set([hdr, source])) {
    // Older iPads (A12/A13 chips) can't filter 32-bit float textures smoothly, and WebGL then reads
    // the sky as black: the background and, through the light maps, every shaded surface with it.
    // Half floats filter everywhere, take half the memory, and after the cap above every value fits in
    // one: on every device, so no chip takes another path (AGENTS.md: no 32-bit float linear textures).
    toHalf(t);
    // Turned, the photo's left and right edges meet somewhere in view (world/sky.ts): they must join, set before its first use.
    t.wrapS = THREE.RepeatWrapping;
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(source).texture;
  pmrem.dispose();
  if (source !== hdr) source.dispose();
  // A phone: once the chip has the photo, its copy beside it goes (16 MB for the sunny sky). Nothing draws it into the
  // texture again: the sky only switches between photos already uploaded; its size (`image.width`) stays known.
  if (PHONE) hdr.onUpdate = () => ((hdr.image as { data: ArrayBufferView | null }).data = null);
  return { photo: hdr, env, turn, bright, haze, low, irradiance, sun: full - irradiance };
}

/** The sky's colour just above the horizon in each of ROUND directions of the world, the photo turned by `turn` as the background is (world/sky.ts). */
function lowSky(data: Float32Array, w: number, h: number, turn: number): Float32Array {
  const out = new Float32Array(ROUND * 3);
  const count = new Float32Array(ROUND);
  for (let y = Math.floor(h * 0.47); y < Math.floor(h * 0.495); y += 2) {
    for (let x = 0; x < w; x += 2) {
      const around = ((x + 0.5) / w - 0.5) * Math.PI * 2 - turn;
      const k = ((Math.round((around / (Math.PI * 2)) * ROUND) % ROUND) + ROUND) % ROUND;
      const i = (y * w + x) * 4;
      for (let j = 0; j < 3; j++) out[3 * k + j] += data[i + j];
      count[k]++;
    }
  }
  for (let k = 0; k < ROUND; k++) for (let j = 0; j < 3; j++) out[3 * k + j] /= Math.max(1, count[k]);
  return out;
}

/** The light onto an upward-facing surface: each row of the upper half by its height's cosine and its share of the sphere. */
function irradianceOf(data: Float32Array, w: number, h: number): number {
  let irr = 0;
  let weight = 0;
  for (let y = 0; y < h / 2; y++) {
    const a = (0.5 - (y + 0.5) / h) * Math.PI;
    const k = Math.sin(a) * Math.cos(a);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      irr += (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722) * k;
      weight += k;
    }
  }
  return irr / Math.max(1e-6, weight);
}

/**
 * A copy of the photo with its sun (or moon) and the bright halo round it painted out: within SUN_IN of `sun` every
 * pixel takes the mean colour of the sky in a ring just outside SUN_OUT, between the two it eases back into the photo.
 * As big games light with an analytic sun and a sky probe that holds only the sky: the directional light is the sun,
 * shadowed, and the sky's light no longer holds a second, unshadowed one (about two thirds of all its light onto the
 * ground in the sunny photo). In place; only the rows round the sun are looked at, a few milliseconds.
 */
function paintOutSun(data: Float32Array, w: number, h: number, sun: THREE.Vector3): void {
  const sunLat = Math.asin(Math.max(-1, Math.min(1, sun.y)));
  const ring = SUN_OUT + (4 * Math.PI) / 180;
  const row = (lat: number) => Math.max(0, Math.min(h - 1, Math.floor((0.5 - lat / Math.PI) * h)));
  const y0 = row(sunLat + ring);
  const y1 = row(sunLat - ring);
  const cosOut = Math.cos(SUN_OUT);
  const cosRing = Math.cos(ring);
  const dot = (x: number, y: number) => {
    const lon = ((x + 0.5) / w - 0.5) * Math.PI * 2;
    const lat = (0.5 - (y + 0.5) / h) * Math.PI;
    return Math.cos(lat) * Math.cos(lon) * sun.x + Math.sin(lat) * sun.y + Math.cos(lat) * Math.sin(lon) * sun.z;
  };
  // The ring's mean colour, each pixel by its share of the sphere.
  const mean = [0, 0, 0];
  let n = 0;
  for (let y = y0; y <= y1; y++) {
    const k = Math.cos((0.5 - (y + 0.5) / h) * Math.PI);
    for (let x = 0; x < w; x++) {
      const d = dot(x, y);
      if (d > cosOut || d < cosRing) continue;
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) mean[c] += data[i + c] * k;
      n += k;
    }
  }
  if (n <= 0) return;
  for (let c = 0; c < 3; c++) mean[c] /= n;
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < w; x++) {
      const d = dot(x, y);
      if (d <= cosOut) continue;
      const t = Math.min(1, (SUN_OUT - Math.acos(Math.min(1, d))) / (SUN_OUT - SUN_IN));
      const k = t * t * (3 - 2 * t);
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] += (mean[c] - data[i + c]) * k;
    }
  }
}

/**
 * The night photo without its moon and stars: each row through the moon and its glow drawn from the sky left of it to
 * the sky right of it (a round patch of one colour, as for the light, showed), and every spot of the sky that stands out against a ring of eight points round it (a star was 3 or 4 of the photo's pixels wide) set to that ring's
 * darker half. In place, some 30 ms, once.
 */
function clearNight(data: Float32Array, w: number, h: number, moon: THREE.Vector3): void {
  const rows = Math.floor(h * 0.52);
  const before = data.slice(0, (rows + 8) * w * 4);
  const [mx, my] = [(Math.atan2(moon.z, moon.x) / (Math.PI * 2) + 0.5) * w, (0.5 - Math.asin(moon.y) / Math.PI) * h];
  const reach = (36 / 180) * h;
  for (let y = Math.max(0, Math.ceil(my - reach)); y < Math.min(rows, my + reach); y++) {
    const squeeze = Math.cos((0.5 - (y + 0.5) / h) * Math.PI);
    const half = Math.min(w * 0.3, Math.sqrt(Math.max(0, reach * reach - (y - my) ** 2)) / squeeze);
    // The sky just outside on both sides, over a patch wide enough to smooth its grain and stars.
    const side = (at: number, c: number) => {
      let sum = 0;
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
        sum += before[(Math.max(0, Math.min(rows, y + j)) * w + ((Math.round(at + i) + w * 2) % w)) * 4 + c];
      }
      return sum / 81;
    };
    const ends = [0, 1, 2].map((c) => [side(mx - half - 4, c), side(mx + half + 4, c)]);
    for (let x = Math.ceil(mx - half); x <= mx + half; x++) {
      const t = (x - mx + half) / Math.max(1, 2 * half);
      const near = Math.min(1, Math.max(0, 2 - (2 * Math.hypot((x - mx) * squeeze, y - my)) / reach));
      const edge = near * near * (3 - 2 * near); // whole within 18 degrees, then slowly into the photo: no ring
      const i = (y * w + ((x + w * 2) % w)) * 4;
      for (let c = 0; c < 3; c++) data[i + c] += (ends[c][0] + (ends[c][1] - ends[c][0]) * t - data[i + c]) * edge;
    }
  }
  const was = before; // the same rows, the moon gone, as the stars are looked for
  was.set(data.subarray(0, was.length));
  const lum = new Float32Array((rows + 8) * w);
  for (let i = 0; i < lum.length; i++) lum[i] = was[i * 4] * 0.2126 + was[i * 4 + 1] * 0.7152 + was[i * 4 + 2] * 0.0722;
  const ring = new Int32Array(8); // the ring's points, darkest first
  const turns = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k / 4) * Math.PI);
  const down = turns.map((a) => Math.round(Math.sin(a) * 5.5));
  for (let y = 0; y < rows; y++) {
    const across = Math.min(w / 4, 5.5 / Math.max(0.02, Math.cos((0.5 - (y + 0.5) / h) * Math.PI))); // near the zenith a round spot is wide in the photo
    const over = turns.map((a) => Math.round(Math.cos(a) * across));
    for (let x = 0; x < w; x++) {
      for (let k = 0; k < 8; k++) {
        const p = Math.max(0, y + down[k]) * w + ((x + over[k] + w) % w);
        let j = k;
        for (; j > 0 && lum[ring[j - 1]] > lum[p]; j--) ring[j] = ring[j - 1];
        ring[j] = p;
      }
      const i = y * w + x;
      const middle = (lum[ring[3]] + lum[ring[4]]) / 2;
      if (lum[i] < middle * 1.04) continue;
      for (let c = 0; c < 3; c++) data[i * 4 + c] = (was[ring[1] * 4 + c] + was[ring[2] * 4 + c] + was[ring[3] * 4 + c] + was[ring[4] * 4 + c]) / 4;
    }
  }
}

/** A float photo like `hdr` (its mapping and filtering) holding `data`. */
function like(hdr: THREE.DataTexture, data: Float32Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = hdr.mapping;
  t.colorSpace = hdr.colorSpace;
  t.minFilter = hdr.minFilter;
  t.magFilter = hdr.magFilter;
  t.generateMipmaps = hdr.generateMipmaps;
  t.flipY = hdr.flipY;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** A float photo as half floats, in place. */
function toHalf(t: THREE.DataTexture): void {
  const data = (t.image as { data: Float32Array }).data;
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
  (t.image as { data: ArrayBufferView }).data = half;
  t.type = THREE.HalfFloatType;
}

/** A photo shrunk to `width` pixels across (and half that high), each pixel the mean of the block it covers. */
function shrink(hdr: THREE.DataTexture, width: number): THREE.DataTexture {
  const { data, width: w, height: h } = hdr.image as { data: Float32Array; width: number; height: number };
  const W = width;
  const H = width / 2;
  const kx = w / W;
  const ky = h / H;
  const out = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * ky);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * ky));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * kx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * kx));
      const o = (y * W + x) * 4;
      let r = 0, g = 0, b = 0, n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * w + sx) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          n++;
        }
      }
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 1;
    }
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = hdr.mapping;
  t.colorSpace = hdr.colorSpace;
  t.minFilter = hdr.minFilter;
  t.magFilter = hdr.magFilter;
  t.generateMipmaps = hdr.generateMipmaps;
  t.flipY = hdr.flipY;
  t.needsUpdate = true;
  return t;
}

/** A photo stretched to `width` pixels across (and half that high), each pixel read between its four neighbours. */
function stretch(hdr: THREE.DataTexture, width: number): THREE.DataTexture {
  const { data, width: w, height: h } = hdr.image as { data: Float32Array; width: number; height: number };
  const W = width;
  const H = width / 2;
  const out = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(h - 1, Math.max(0, ((y + 0.5) * h) / H - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(h - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < W; x++) {
      const sx = ((x + 0.5) * w) / W - 0.5;
      const x0 = (Math.floor(sx) + w) % w; // round the sphere: the left and right edges meet
      const x1 = (x0 + 1) % w;
      const fx = sx - Math.floor(sx);
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = data[(y0 * w + x0) * 4 + c] * (1 - fx) + data[(y0 * w + x1) * 4 + c] * fx;
        const b = data[(y1 * w + x0) * 4 + c] * (1 - fx) + data[(y1 * w + x1) * 4 + c] * fx;
        out[o + c] = a * (1 - fy) + b * fy;
      }
      out[o + 3] = 1;
    }
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = hdr.mapping;
  t.colorSpace = hdr.colorSpace;
  t.minFilter = hdr.minFilter;
  t.magFilter = hdr.magFilter;
  t.generateMipmaps = hdr.generateMipmaps;
  t.flipY = hdr.flipY;
  t.needsUpdate = true;
  return t;
}

/** The sunny sky, at the start: the background, the light, the sun's direction and the haze. */
export async function loadEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  sun: THREE.DirectionalLight,
  wantedSunDir: THREE.Vector3,
): Promise<void> {
  // The day's photo (world/sunnySkies.ts): its sun nearest the noon sun's height, 2048 across on a computer, 1024 on a
  // phone or on Low (a quarter of the graphics memory; a preset changed later keeps the photo it has). The light maps'
  // shaders compile while it downloads (world/warmShaders.ts), made at the same size whichever photo it is.
  const noon = noonSunHeight(dayNow());
  const pick = sunnySkyFor(noon);
  const small = PHONE || startQuality(gpuName(renderer), PHONE) === 'low';
  const warmed = warmSkyLight(renderer, PHONE ? PHONE_LIGHT_WIDTH : LIGHT_WIDTH);
  const look = await loadSky(renderer, skyUrl(pick, small), wantedSunDir, pick.gain, LIGHT_WIDTH).finally(warmed);
  scene.environmentRotation.set(0, look.turn, 0);
  // The haze (the far distance's tone) kept near the tuned photo's whatever the day's photo (world/sunnySkies.ts).
  look.haze.multiplyScalar(hazeScale(0.2126 * look.haze.r + 0.7152 * look.haze.g + 0.0722 * look.haze.b));
  // The sunny day's sun: on the photo's compass side, as high as the noon sun stands over Smetlede on the day the game
  // starts (world/season.ts noonSunHeight: 15.6 degrees at midwinter to 62.5 at midsummer), the photo's own sun within
  // 5.5 degrees of it. The sky's light no longer holds the photo's sun (paintOutSun); the ground's and the houses'
  // shadow pictures are made at the start for this sun.
  const sunDir = onSide(look.bright, noon);

  const sky = new Sky(look.photo, look.turn, look.bright);
  scene.add(sky.mesh);
  scene.environment = look.env;
  environment.sunny = look;
  environment.sky = sky;
  environment.sunDir = sunDir.clone();
  environment.clouds = pick.clouds;
  // The bakes' photo's numbers (the 48-degree photo at 2048 across, as measured there), whatever photo shows.
  environment.bake = { bright: onSide(look.bright, (BAKE_SKY.height * Math.PI) / 180), irradiance: BAKE_SKY.irradiance, sun: BAKE_SKY.sun };

  sun.position.copy(sun.target.position).addScaledVector(sunDir, 60);
  sun.userData.direction = sunDir;
  scene.fog = new THREE.FogExp2(look.haze.clone(), 0.0019);
}
