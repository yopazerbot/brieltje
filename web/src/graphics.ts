import * as THREE from 'three';
import type { Size } from './sharpness';

/**
 * Graphics quality presets and automatic selection.
 *
 * "Auto" looks at the graphics chip, then times a few test frames of the
 * real scene while the start screen is up, and picks the best preset that
 * still runs at about 60 frames per second. If play later turns out slower
 * (for example a hot laptop), Auto steps down one preset.
 */

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type Mode = Quality | 'auto';

export interface Preset {
  label: string;
  /** Render resolution relative to the window (1 = full) */
  scale: number;
  /** Soft shadows in corners (ambient occlusion) */
  ao: 'off' | 'half' | 'full';
  /** Sun shadow detail; 0 switches sun shadows off */
  shadowMap: 0 | 1024 | 2048 | 4096;
  /**
   * How soft the sun shadows' edges are, in texels of the shadow map (three's PCF filter, 5 samples
   * whatever the radius, so no extra cost). About 4 cm on High and Ultra, as a real sun's penumbra a few
   * metres from what casts it; 1 is three's own hard edge.
   */
  shadowSoft: number;
  /** The sun's shadows sharp near what casts them and softer further from it (world/sunShadow.ts), in place of shadowSoft */
  shadowContact: boolean;
  /**
   * Metres from the middle of the sun's shadow map to its side (world/sunShadow.ts). 0: the map stays on the
   * main house (17 m round it) and is only drawn near it, as it always was. Otherwise it follows the eye and
   * reaches further ahead than behind, so the players, cars and bikes throw a shadow everywhere.
   */
  shadowReach: number;
  /**
   * The far shadow map round it (world/sunShadow.ts `far`): metres from its middle to its side (0: none), its size
   * in texels, and every how many frames it is drawn. What moves and the street's furniture throw the sun's shadow
   * this far out; beyond it the ground's bake (world/groundShade.ts) and the figures' soft shadows (world/figureShadows.ts).
   */
  shadowFar: number;
  shadowFarMap: 1024 | 2048 | 4096;
  shadowFarEvery: number;
  /**
   * The glow round bright light (lamps and lit windows at night, the sun's glints, muzzle flashes, portals):
   * worked out at a half (2) or a quarter (4) of the resolution, 0 for none (src/bloom.ts).
   */
  bloom: 0 | 2 | 4;
  /** Edge smoothing */
  smaa: boolean;
  /** Samples a pixel the scene is drawn with, for what is thinner than a pixel; 0: one (src/sceneComposer.ts). Never on a phone. */
  samples: 0 | 4;
  /** Sharpness of textures seen at an angle */
  anisotropy: number;
  /** Baked lighting for the house (cheaper, with bounced light) instead of real-time lighting */
  /**
   * Draw distance in metres: a tile of the surroundings further than this is hidden. 725 m is
   * where the haze hides about 85%; Low stops at 550 m (about 66%), a phone at 450 m (FAR_PHONE).
   */
  far: number;
}

export const PRESETS: Record<Quality, Preset> = {
  low: { label: 'Low', scale: 0.55, ao: 'off', shadowMap: 1024, shadowSoft: 1, shadowContact: false, shadowReach: 0, shadowFar: 0, shadowFarMap: 1024, shadowFarEvery: 1, bloom: 0, smaa: false, samples: 0, anisotropy: 1, far: 550 },
  medium: { label: 'Medium', scale: 0.8, ao: 'off', shadowMap: 2048, shadowSoft: 1.5, shadowContact: false, shadowReach: 22, shadowFar: 60, shadowFarMap: 1024, shadowFarEvery: 2, bloom: 4, smaa: true, samples: 4, anisotropy: 2, far: 725 },
  high: { label: 'High', scale: 1, ao: 'half', shadowMap: 2048, shadowSoft: 2.5, shadowContact: true, shadowReach: 26, shadowFar: 100, shadowFarMap: 2048, shadowFarEvery: 2, bloom: 4, smaa: true, samples: 4, anisotropy: 4, far: 725 },
  ultra: { label: 'Ultra', scale: 1, ao: 'full', shadowMap: 4096, shadowSoft: 5, shadowContact: true, shadowReach: 36, shadowFar: 120, shadowFarMap: 2048, shadowFarEvery: 2, bloom: 2, smaa: true, samples: 4, anisotropy: 8, far: 725 },
};
/** A phone or tablet's draw distance, whatever the preset. */
export const FAR_PHONE = 450;
export const ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'];

/** Test frames (src/frameTest.ts) must fit in this to count as "60 fps with room to spare". */
export const BUDGET_MS = 14;
/**
 * What the scene's extra samples add to a frame at most (measured on a weak built-in chip: 6 to 24 %). Auto times the
 * presets without them, so they never cost a computer its preset; this says whether it starts with them.
 */
const SAMPLES_COST = 1.25;
/** Whether a computer that draws a frame in `ms` without the samples still makes 60 a second with them. */
export const samplesFit = (ms: number, views = 1): boolean => ms * SAMPLES_COST <= 1000 / 60 / views;

/** The graphics chip's name, when the browser shares it. */
export function gpuName(renderer: THREE.WebGLRenderer): string {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const raw = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  // "ANGLE (AMD, AMD Radeon(TM) Graphics (0x000013C0) Direct3D11 ...)" -> "AMD Radeon(TM) Graphics"
  const m = raw.match(/ANGLE \([^,]*,\s*([^,(]+(?:\([^)]*\))?[^,(]*)/);
  return (m ? m[1] : raw).replace(/\s+Direct3D.*$/, '').trim();
}

/**
 * Whether the picture may get more samples a dot in play without a stop: with Direct3D under the browser (Windows) the
 * samples are no part of a shader's own build. Metal and Vulkan build every shader again for them.
 */
export function resamples(renderer: THREE.WebGLRenderer): boolean {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return !!ext && /Direct3D/.test(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)));
}

/**
 * The most dots a sharper picture may have (src/sharpness.ts): each takes about 25 bytes of the chip's memory, about 100
 * with four samples, and a built-in chip has the computer's own. Low 230 MB at most, the others 370.
 */
export const mostDots = (q: Quality, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8): number =>
  (q === 'low' ? 2.3e6 : 3.7e6) * (memory < 8 ? 0.6 : 1);

/** A first guess from the chip's name, used to choose where testing starts. */
export function guessFromName(name: string): Quality {
  const n = name.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(n)) return 'low';
  if (/rtx|radeon rx|rx \d{4}|geforce gtx 1[0-9]{3}|arc a\d|apple m\d (pro|max|ultra)/.test(n)) return 'ultra';
  if (/apple m\d|geforce|quadro|radeon pro/.test(n)) return 'high';
  if (/iris|radeon\(tm\) \d{3}m|780m|760m|680m|660m/.test(n)) return 'medium';
  return 'medium'; // other integrated graphics
}

/**
 * Pick the best preset by testing. Starts at the guess from the chip's name,
 * then moves up while there is room, or down while it is too slow.
 * `measure` applies a preset and returns milliseconds per frame.
 * `views`: the split screen's views sharing the chip (src/seat.ts). Each gets its share of the time,
 * and none goes above Medium: Low by default, Medium on a fast chip.
 * `cap`: the highest preset to try at all. Trying a preset allocates its shadow maps, targets and sharper textures,
 * and a phone's browser ends a page that takes too much memory, however fast its chip is.
 * `known`: the guess is what an earlier start tested (lastAuto). The preset above was too slow then: it is only tried
 * again, with all its shaders to build, when this one takes less than half the time it may.
 * `late`: the player has waited long enough: nothing higher is tried any more, and a preset that was too slow is stepped
 * down from without a test of the next (two steps when it took more than twice its time).
 */
export async function pickQuality(guess: Quality, measure: (q: Quality) => number | Promise<number>, views = 1, cap: Quality = 'ultra', known = false, late = () => false): Promise<{ quality: Quality; ms: number }> {
  const budget = BUDGET_MS / views;
  const top = Math.min(views > 1 ? ORDER.indexOf('medium') : ORDER.length - 1, ORDER.indexOf(cap));
  let i = Math.min(ORDER.indexOf(guess), top);
  let ms = await measure(ORDER[i]);
  if (ms <= budget) {
    while (i < top && (!known || ms <= budget / 2) && !late()) {
      await new Promise((r) => setTimeout(r, 0)); // keep the page responsive between tests
      const next = await measure(ORDER[i + 1]);
      if (next > budget) break;
      i++;
      ms = next;
    }
  } else {
    while (i > 0 && ms > budget) {
      if (late()) return { quality: ORDER[Math.max(0, i - (ms > budget * 2 ? 2 : 1))], ms };
      await new Promise((r) => setTimeout(r, 0));
      i--;
      ms = await measure(ORDER[i]);
    }
  }
  return { quality: ORDER[i], ms };
}

const KEY = 'briel.graphics';
/** What Auto's test chose last time, on which chip and for how many pixels: the next start loads that preset at once. */
const AUTO_KEY = 'briel.auto';
const AUTO_DAYS = 14;
/** A Low that was too slow as well: a slow computer, or a busy moment. A day, so a busy moment doesn't stay. */
const AUTO_UNSURE_DAYS = 1;
const pixels = () => window.innerWidth * window.innerHeight * window.devicePixelRatio ** 2;

/** The preset an earlier start's test chose here: the same chip, about as many pixels, not too long ago; else null. */
export function lastAuto(gpu: string, px = pixels, now = Date.now()): Quality | null {
  try {
    const was = JSON.parse(localStorage.getItem(AUTO_KEY) ?? 'null') as { gpu?: unknown; q?: unknown; px?: unknown; at?: unknown; days?: unknown } | null;
    if (!was || was.gpu !== gpu || typeof was.px !== 'number' || typeof was.at !== 'number' || typeof was.days !== 'number' || !ORDER.includes(was.q as Quality)) return null;
    const share = px() / was.px;
    const age = now - was.at;
    return share > 0.8 && share < 1.25 && age >= 0 && age < Math.min(AUTO_DAYS, was.days) * 864e5 ? (was.q as Quality) : null;
  } catch {
    return null; // storage blocked, or not ours: the test starts from the chip's name
  }
}

/** `ms`: what its test frames took. */
export function keepAuto(gpu: string, q: Quality, ms: number, px = pixels, now = Date.now()): void {
  try {
    localStorage.setItem(AUTO_KEY, JSON.stringify({ gpu, q, px: Math.round(px()), at: now, days: ms <= BUDGET_MS ? AUTO_DAYS : AUTO_UNSURE_DAYS }));
  } catch {
    // ignore: tested in full again next time
  }
}

/** How sharp a picture proved right in play (src/sharpness.ts), by preset, on which chip and for how many pixels: the next start begins with it. */
const SHARP_KEY = 'briel.sharp';

/** The size an earlier visit found right for preset `q`: the same chip, about as many pixels, not too long ago; else null. */
export function lastSize(gpu: string, q: Quality, px = pixels, now = Date.now()): Size | null {
  try {
    const was = JSON.parse(localStorage.getItem(SHARP_KEY) ?? 'null') as { gpu?: unknown; q?: unknown; px?: unknown; at?: unknown; scale?: unknown; samples?: unknown } | null;
    if (!was || was.gpu !== gpu || was.q !== q || typeof was.px !== 'number' || typeof was.at !== 'number' || typeof was.scale !== 'number' || typeof was.samples !== 'number') return null;
    const share = px() / was.px;
    const age = now - was.at;
    if (!(share > 0.8 && share < 1.25 && age >= 0 && age < AUTO_DAYS * 864e5 && was.scale > 0)) return null;
    return { scale: was.scale, samples: was.samples };
  } catch {
    return null; // storage blocked, or not ours: begun with the preset's own
  }
}

export function keepSize(gpu: string, q: Quality, { scale, samples }: Size, px = pixels, now = Date.now()): void {
  try {
    localStorage.setItem(SHARP_KEY, JSON.stringify({ gpu, q, scale, samples, px: Math.round(px()), at: now }));
  } catch {
    // ignore: found again next time
  }
}

export function loadMode(): Mode {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'auto' || (v && v in PRESETS)) return v as Mode;
  } catch {
    // storage blocked: fall back to Auto
  }
  return 'auto';
}

/**
 * The preset a start begins on: the one chosen in the menu, or on Auto what it chose last time or the chip's guess, a
 * phone or tablet never above Low (main.ts; world/environment.ts picks the sky photo's size by it before the game's own setup runs).
 */
export function startQuality(gpu: string, phone: boolean): Quality {
  const mode = loadMode();
  if (mode !== 'auto') return mode;
  return phone ? 'low' : (lastAuto(gpu) ?? guessFromName(gpu));
}

export function saveMode(mode: Mode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // ignore: the choice then lasts for this visit only
  }
}
