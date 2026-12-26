import * as THREE from 'three';
import {
  type Choice, type Cycle, cycleTime, DEFAULT_CHOICE, DEFAULT_MOOD, DRY_MS, isChoice, isCycle, type Mood, MoodCycle, MOODS, newCycle, runOf, sameRun,
  skipCycle, winterAt,
} from '../../shared/moods.mjs';
import { marketAt } from '../../shared/calendar.mjs';
import { GROUND } from './airHaze';
import { hazeRound, hazeWay } from './hazeWay';
import { bakeMood, setBakeSkySun } from './bakedLight';
import type { Clouds } from './clouds';
import type { World } from './collision';
import { CoverMap, type CoverCrown } from './coverMap';
import { environment, LIGHT_WIDTH, loadSky, type SkyLook } from './environment';
import { blendProduct } from './blendLight';
import { NightSky } from './nightSky';
import { powerLeft } from './power';
import { duskSunHeight } from './season';
import { groundSun } from './groundShade';
import type { IndoorLight } from './indoorLight';
import { moodShown } from './mood';
import { setFigureSun } from './figureShadows';
import { Rain } from './rain';
import { Snow } from './snow';
import { snowCover } from './snowCover';
import { StreetLights } from './streetLights';
import { noonSun } from './wallDusk';
import { sunnyLight } from './winterSun';
import { wet as wetGround, wetState } from './wetGround';
import { windStep } from './wind';
import { cloudShadows } from './cloudShadow';

/**
 * The weather and the time of day: sunny (as it always was), overcast, rain and night (shared/moods.mjs), or Auto,
 * the default: the moods follow each other by themselves, slowly (20 to 40 minutes each, the night 10 to 20, sunny
 * most often, never sunny straight to night), each change blending over two and a half minutes (Yoshi: "I also want
 * the weather to automatically cycle, but don't rush it too much"). Alone each player picks a mood or Auto in the
 * settings (src/settings.ts) and runs the cycle here; together the admin picks it for everyone, and every page works
 * out the same cycle from the server's seed and clock (setServer). "Next weather" ends the mood shown on Auto: the
 * player's own alone, the admin's for everyone together (the server checks it).
 *
 * A mood is a set of numbers (LOOKS) and a sky photo: the sunny one from the start (world/environment.ts), the
 * overcast and the night ones (Poly Haven, CC0) fetched only when a mood that needs them comes up (on Auto, as soon as
 * the next mood is known, minutes before its blend). Each frame the numbers of the two moods are blended; the sky
 * seen crossfades (world/sky.ts reads the second photo only while two blend); the sky's light (one light map at a
 * time) changes over halfway, its strength kept to the blend so the swap doesn't show. A mood picked by hand blends
 * in a few seconds. Only uniforms, lights' strengths and textures of the same size change: no shader of the world
 * compiles again. The sun stays where it is: under clouds its light fades out (its shadow map is no longer drawn);
 * at night it is the moon, from the night photo's moon's side at 38 degrees (MOON_HEIGHT), the far shadows
 * (world/bakedLight.ts, world/groundShade.ts) made for it as dusk's are for dusk's sun. The baked sky light follows the sky's (bakeMood).
 *
 * The rain (world/rain.ts) falls round the eye and makes the ground wet (world/wetGround.ts: darker, glossy, puddles
 * with rain rings that mirror the street), drying slowly after; at night the street lamps glow (world/streetLights.ts). Others read the mood shown
 * from world/mood.ts (lit windows, birdsong), which has no graphics in it.
 *
 * Dusk: golden hour into blue hour (on Auto it darkens through its time, then turns into the night). The sun goes
 * low and warm, from the same compass side as the noon sun the bakes were made with, so the baked shadows still
 * agree in direction; near the main house, where the real-time shadow map draws, its shadows grow long. The dusk sky
 * photo's sun is turned to that side too. The lamps and the lit windows come on as it darkens (`night` ramps).
 * Snow: flakes drifting round the eye (world/snow.ts), and snow lying (world/snowCover.ts: the ground, roofs, hedges
 * and crowns turn white where they face up), building up slowly while it falls and melting slowly after. On Auto
 * snow only comes in winter (shared/moods.mjs).
 */

/** The fair-weather clouds' light (world/clouds.ts): the sun's strength onto a bright cloud's side, the haze's (its brightness, in the sky's blue-grey) onto its shade. */
const CLOUD_SUN = 0.36;
const CLOUD_SKY = 0.8;

export { MOODS, type Mood };
export { mood, onMoodChange, type MoodState } from './mood';

/** Which photo a mood's sky is. */
type SkyName = 'sunny' | 'overcast' | 'dusk' | 'night';

/**
 * The photos fetched when first needed (web/public/env/, credited in docs/CREDITS.md): 1024 pixels across, about a
 * megabyte each. `gain`: their light as stored is a well exposed photo; the night is far darker than that.
 */
const SKIES: Record<Exclude<SkyName, 'sunny'>, { url: string; gain: number }> = {
  overcast: { url: '/env/overcast_1k.hdr', gain: 1 },
  dusk: { url: '/env/dusk_1k.hdr', gain: 1 },
  night: { url: '/env/night_1k.hdr', gain: 0.1 },
};

/**
 * Indoors, how much of the photo's painted-out sun (or moon) the sky's fill keeps (world/indoorLight.ts): the rooms were
 * tuned under the whole photo, whose sun lit only the surfaces turned its way; fitted against the rooms as they were.
 */
const INSIDE_SUN = 0.15;

/** Radians: how high the night's moonlight stands, on the night photo's moon's compass side (see the night's look). */
const MOON_HEIGHT = (38 * Math.PI) / 180;


/** The numbers of a mood, all blended between two (`sky` aside). */
interface Look {
  sky: SkyName;
  /** The sky photo's light and look, times this (the rain's darker clouds) */
  skyGain: number;
  /** The sun (or the moon): strength and colour; at 0 its shadow map is not drawn */
  sun: number;
  sunColor: THREE.Color;
  /** The hemisphere light outside: from above, from below, strength as a factor of the sunny day's */
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemi: number;
  /** Indoors' fill light as a factor of the sunny day's (at night the rooms' own lamps) */
  inside: number;
  /** The eyes' brightness as a factor of the sunny day's (main.ts eye adaptation) */
  exposure: number;
  /** The haze: density (FogExp2), and its colour (the sky's horizon) times this */
  fog: number;
  fogTint: THREE.Color;
  /** How far the painted tree line on the horizon fades into the haze's colour (0: as painted) */
  horizonFade: number;
  /** How much of the bake's contrast stays (1 all; world/bakedLight.ts) */
  contrast: number;
  /**
   * The bake's sky light as a factor of the sky photo's (1 but at night): the night's photo, dimmed to look like a
   * night sky, would light the baked walls and roofs of the whole village almost black.
   */
  bakeFill: number;
  /**
   * The sky photo's light outdoors, on the ground, the walls and in the bakes, as a factor: 1 but at golden hour (less:
   * the low sun stays most of the light on open ground) and at night (a touch more, 1.05, with the night's balance:
   * see its look)
   */
  fill: number;
  /** 0 to 1: wet ground, rain falling, night (street lamps on, birds asleep), overcast, snow falling */
  wet: number;
  rain: number;
  night: number;
  overcast: number;
  snow: number;
  /** 0 to 1: from the noon sun's height down to dusk's (world/season.ts duskSunHeight: 15 degrees, 14 to 15 around midwinter), on the same compass side */
  sunLow: number;
  /** 0 to 1: from there to the night's moonlight (MOON_HEIGHT, on the same compass side as the night photo's moon) */
  moon: number;
  /** Stops: how bright an ordinary street view is against the light on open ground (src/eyes.ts; the means over 44 and 11 places) */
  view: number;
}

const look = (sky: SkyName, n: Omit<Look, 'sky' | 'sunColor' | 'hemiSky' | 'hemiGround' | 'fogTint' | 'bakeFill' | 'fill' | 'moon' | 'view'> & { bakeFill?: number; fill?: number; moon?: number; view?: number }, c: [string, string, string, string]): Look => ({
  sky,
  bakeFill: 1,
  fill: 1,
  moon: 0,
  view: -4.8,
  ...n,
  sunColor: new THREE.Color(c[0]),
  hemiSky: new THREE.Color(c[1]),
  hemiGround: new THREE.Color(c[2]),
  fogTint: new THREE.Color(c[3]),
});

/** The moods' numbers. A new mood is a line here, its name in shared/moods.mjs and src/i18n.ts. */
const LOOKS: Record<Mood, Look> = {
  // One sun: the directional light, about as strong as the sky photo's own (world/environment.ts paints it out of the
  // sky's light), some two thirds of the light on open ground, the sky's light the rest.
  sunny: look('sunny', { skyGain: 1, sun: 5, hemi: 1, inside: 1, exposure: 1, fog: 0.0019, horizonFade: 0, contrast: 1, wet: 0, rain: 0, night: 0, overcast: 0, snow: 0, sunLow: 0, view: -5.1 }, ['#fff1de', '#dfe9f5', '#b9a487', '#ffffff']),
  overcast: look('overcast', { skyGain: 1, sun: 0, hemi: 1, inside: 0.85, exposure: 1.15, fog: 0.0032, horizonFade: 0.55, contrast: 0.6, wet: 0, rain: 0, night: 0, overcast: 1, snow: 0, sunLow: 0 }, ['#ffffff', '#d6dce4', '#8c897f', '#ffffff']),
  rain: look('overcast', { skyGain: 0.62, sun: 0, hemi: 0.8, inside: 0.8, exposure: 1.4, fog: 0.007, horizonFade: 0.9, contrast: 0.55, wet: 1, rain: 1, night: 0, overcast: 1, snow: 0, sunLow: 0 }, ['#ffffff', '#b9c0ca', '#6f6c66', '#e4e9ee']),
  // Dusk is worked out each frame between its golden start and its blue end (DUSK below).
  dusk: look('dusk', { skyGain: 1, sun: 0, hemi: 1, inside: 1, exposure: 1, fog: 0, horizonFade: 0, contrast: 1, wet: 0, rain: 0, night: 0, overcast: 0, snow: 0, sunLow: 1 }, ['#fff', '#fff', '#fff', '#fff']),
  // The night: the moon and a dim blue-grey light from the sky (the hemisphere, and the bake brighter than the night
  // photo's), enough to read walls, roofs, hedges and cars at 30 m (19 Nov 2026: outside the lamps' pools all was black).
  // The moon 0.55 (was 0.42) since the photo's own moon is painted out of the sky's light and the bakes, and the bake
  // at 1.8 times (was 3) since it is now scaled against the painted sunny sky (3 Dec 2026: night as before within a few
  // points, sRGB). The moonlight on the compass side of the night photo's moon, but higher (MOON_HEIGHT, 38 degrees
  // where the photo's moon stands at 17): from the moon's own height it lit open ground a third as much as from the noon
  // sun's, and made up by more moon or more fill, walls turned to the moon and the far houses came out a third to half
  // brighter than before and shadows faint (review, 3 Dec 2026). At 38 degrees against main's (the photo's sun, 48):
  // open ground 0.351 (0.372), the moon half of it (57 %), street walls x1.04, far houses x1.07, the main house's pale
  // side x1.27, roofs x0.98, the square's far-shadowed walls x1.04 on High and x0.96 on Low (world/wallSun.ts NIGHT_KEEP,
  // 4 Dec 2026). Main lit the night from 48 degrees under the 17-degree moon, so this stands nearer the moon you see
  // than it did. The ground's and the Blender-baked walls' far shadows are the low pictures (`sunLow` 1), made for the
  // moon's direction while no dusk is near (update: groundSun.dusk), so they agree with the maps'. The generated houses'
  // (world/wallSun.ts) keep dusk's pictures, read at NIGHT_KEEP by moonlight (`moon`).
  // Its blue a calmer one since 25 Dec 2026 (the moon was #a9bdff at 0.55): the film grade turns a full blue to violet, and
  // white brick stood there purple. As bright as before.
  night: look('night', { skyGain: 1, sun: 0.5, hemi: 2.0, inside: 0.7, exposure: 2.0, fog: 0.003, horizonFade: 0.85, contrast: 0.8, bakeFill: 1.8, fill: 1.05, wet: 0, rain: 0, night: 1, overcast: 0, snow: 0, sunLow: 1, moon: 1, view: -3.7 }, ['#b2c6ea', '#3c4a60', '#2c2e35', '#ffffff']),
  // A rainy night: no moon and no stars, the light only from lamps, windows and what the clouds throw back of it, and
  // all of it a second time in the wet streets.
  nightrain: look('overcast', { skyGain: 0.028, sun: 0, hemi: 3.4, inside: 0.7, exposure: 2.0, fog: 0.007, horizonFade: 0.9, contrast: 0.7, bakeFill: 2.8, fill: 1.6, wet: 1, rain: 1, night: 1, overcast: 1, snow: 0, sunLow: 1, moon: 1, view: -3.7 }, ['#b2c6ea', '#39424f', '#2c2d31', '#d9dde6']),
  snow: look('overcast', { skyGain: 0.82, sun: 0, hemi: 1, inside: 0.85, exposure: 1.05, fog: 0.0065, horizonFade: 0.9, contrast: 0.55, wet: 0, rain: 0, night: 0, overcast: 1, snow: 1, sunLow: 0 }, ['#ffffff', '#dde3ec', '#9a9ca2', '#eef2f8']),
};

/**
 * Dusk, golden hour (0) into blue hour (1): the sun low and warm, then reddening and fading, the sky darker and bluer,
 * the lamps and windows coming on. At golden hour the low sun is still most of the light on open ground (about half,
 * with the sky photo's light at half its strength, `fill`), so the long shadows read across the streets; it was a
 * tenth (sun 2.0, the sky's full light) and no shadow showed. The sun's orange a little paler than the blue hour's, so
 * grey paving turns warm, not salmon. They fade as the sun reddens and weakens into blue hour.
 * On Auto it darkens through its time (the cycle's `progress`) and then blends into the night; picked by hand it holds
 * a little way in.
 */
const DUSK = [
  look('dusk', { skyGain: 0.9, sun: 5.0, hemi: 0.5, inside: 0.9, exposure: 1.05, fill: 0.5, fog: 0.0022, horizonFade: 0.55, contrast: 0.95, wet: 0, rain: 0, night: 0.1, overcast: 0, snow: 0, sunLow: 1 }, ['#ffb27a', '#a9b5da', '#7d634f', '#f2c4a2']),
  look('dusk', { skyGain: 0.42, sun: 0.55, hemi: 0.6, inside: 0.75, exposure: 2.0, fog: 0.0032, horizonFade: 0.8, contrast: 0.8, wet: 0, rain: 0, night: 0.6, overcast: 0, snow: 0, sunLow: 1 }, ['#ff8a5c', '#6c7cae', '#3b3640', '#d9ddff']),
] as const;
/** How far into dusk a dusk picked by hand holds. */
const DUSK_HELD = 0.25;

/**
 * The wind of each mood (world/wind.ts windStep): how hard as a factor of the sunny day's breeze, how much of the
 * sharper gusts, radians it has turned from the sunny day's south-west, and how far it wanders round that. Calm at dusk
 * (stiller as it darkens) and at night, a breeze in the sun (as it always was: the sniper's drift), fresh under
 * clouds, gusty in the rain from a little more south, light with snow from the north-east.
 */
type WindLook = readonly [speed: number, rough: number, veer: number, wander: number];
const WINDS: Record<Exclude<Mood, 'dusk'>, WindLook> = {
  sunny: [1, 0, 0, 0],
  overcast: [1.45, 0.15, 0.3, 0.25],
  rain: [1.85, 0.45, -0.35, 0.3],
  night: [0.25, 0, 0.3, 0.2],
  nightrain: [1.3, 0.35, -0.2, 0.3],
  snow: [0.6, 0.05, 2.6, 0.2],
};
const WIND_DUSK: readonly [WindLook, WindLook] = [[0.45, 0, 0.15, 0.2], [0.25, 0, 0.25, 0.2]];
/** A mood's wind, dusk as deep as it is (`depth`, 0 golden to 1 blue). */
const windOf = (m: Mood, depth: number): WindLook =>
  m === 'dusk' ? (WIND_DUSK[0].map((v, i) => v + (WIND_DUSK[1][i] - v) * depth) as unknown as WindLook) : WINDS[m];
const NUMBERS = ['skyGain', 'sun', 'hemi', 'inside', 'exposure', 'fog', 'horizonFade', 'contrast', 'bakeFill', 'fill', 'wet', 'rain', 'night', 'overcast', 'snow', 'sunLow', 'moon', 'view'] as const;
const COLOURS = ['sunColor', 'hemiSky', 'hemiGround', 'fogTint'] as const;

/** `out` = a blended k of the way from a to b. */
function blendLook(out: Look, a: Look, b: Look, k: number): Look {
  for (const n of NUMBERS) out[n] = a[n] + (b[n] - a[n]) * k;
  for (const c of COLOURS) out[c].lerpColors(a[c], b[c], k);
  return out;
}

/**
 * How far the sun's direction has turned when a blend is `k` of the way from a mood whose sun is `a` strong to one whose
 * is `b`: into the stronger sun within the first quarter, out of it only in the last; evenly when they are alike.
 */
function turnOf(a: number, b: number, k: number): number {
  const ease = (t: number) => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
  };
  if (b > a * 1.5) return ease(k / 0.25);
  if (a > b * 1.5) return ease((k - 0.75) / 0.25);
  return k;
}

/** The painted tree line's mean colour (world/horizon.ts), linear: what the fade divides by. */
const HORIZON_MEAN = new THREE.Color(0.2, 0.25, 0.21);

/** The fog wave: s to close in or lift; its density (half of a figure is left at 14 m, a tenth at 25); its brightness against the haze's */
const MIST_S = 7;
const MIST_DENSITY = 0.06;
const MIST_LIGHT = 0.72;

/** Streaks of rain per graphics preset; phones take Low's. */
const RAIN_COUNT: Record<string, number> = { low: 2500, medium: 12000, high: 20000, ultra: 26000 };
/** Snowflakes per graphics preset; phones take Low's. */
const SNOW_COUNT: Record<string, number> = { low: 1500, medium: 8000, high: 13000, ultra: 18000 };
/** Milliseconds (a time constant) for snow picked by hand to build up, and for any snow to melt once it stops falling. */
const SNOW_BUILD = 50_000;
const SNOW_MELT = 300_000;
/** The light bounced off snow lying (the hemisphere light's lower half). */
const SNOW_GROUND = new THREE.Color('#c4c8d0');

/** Milliseconds a mood picked by hand (or the admin's for everyone, or joining) takes to blend in. */
const PICK_MS = 8000;

/** Two moods and how far from the first to the second (0 to 1). */
interface Pair {
  a: Mood;
  b: Mood;
  k: number;
}

export class Weather {
  /** The moods' numbers, for the dev build's comparisons */
  readonly looks = LOOKS;
  readonly rain = new Rain();
  readonly snowfall = new Snow();
  readonly lamps: StreetLights;
  /** The player's own choice (the settings) and its cycle (snow in it only in winter, by this page's date), the server's (together, the admin's) and its */
  private solo: Choice = DEFAULT_CHOICE;
  private soloCycle: Cycle = newCycle(Math.floor(Math.random() * 2 ** 32), Date.now(), winterAt(Date.now()), undefined, marketAt(Date.now()));
  private soloRun = runOf(this.soloCycle);
  private server: Choice | null = null;
  private serverCycle: Cycle | null = null;
  private serverRun: MoodCycle | null = null;
  /** The server's clock minus this page's (ms), from its last message */
  private serverOffset = 0;
  /** The dev build's fast-forward (ms added to the cycle's clock) */
  private ahead = 0;
  private skies = new Map<SkyName, Promise<SkyLook>>();
  private loaded = new Map<SkyName, SkyLook>();
  /** The pair shown last frame, and a hand-picked change blending in from it (`t0` null: waiting for its sky) */
  private shown: Pair = { a: DEFAULT_MOOD, b: DEFAULT_MOOD, k: 0 };
  private fade: { from: Pair; t0: number | null } | null = null;
  /** The Zombies game's fog wave over whatever the weather is (setMist): wanted, and as thick as it is now, 0 to 1 */
  private stars: NightSky | null = null;
  private mistWant = 0;
  private mist = 0;
  private wet = 0;
  /** The snow lying, 0 to 1, and the dev build's fast-forward still to be taken by it (ms) */
  private lying = 0;
  private skipLying = 0;
  /** Where the sun stands: the noon sun's direction (from the sky photo, as the bakes have it) and dusk's, low, on the same side */
  private noonDir = new THREE.Vector3();
  private duskDir = new THREE.Vector3();
  private moonDir = new THREE.Vector3();
  private sunDir = new THREE.Vector3();
  private now: Look = blendLook(look('sunny', { ...LOOKS.sunny }, ['#fff', '#fff', '#fff', '#fff']), LOOKS.sunny, LOOKS.sunny, 0);
  private tmp: Look = blendLook(look('sunny', { ...LOOKS.sunny }, ['#fff', '#fff', '#fff', '#fff']), LOOKS.sunny, LOOKS.sunny, 0);
  private coverMap: CoverMap | null = null;
  private haze = new THREE.Color();
  /** The fair-weather clouds once a preset has fetched them (setFairClouds), whether this preset has them, and in the finer size */
  private clouds: { of: Clouds; on: boolean; big: boolean } | null = null;
  private cloudSun = new THREE.Color();
  private cloudSky = new THREE.Color();
  private cloudShade = new THREE.Color();
  /** The hemisphere's colours times strength of the second mood, for blending them as one (blendLight.ts) */
  private hemiB = new THREE.Color();
  private hazeB = new THREE.Color();
  private mistTone = new THREE.Color();
  private shadowOn = true;
  /** The light on open ground now, as a luminance: the sun's (or the moon's), the hemisphere's and the sky photo's (for the lamps' pools) */
  private groundFill = 1;
  /** The painted tree line on the horizon (world/horizon.ts), tinted towards the haze */
  horizon: THREE.Mesh | null = null;
  /** Called when the server's choice changes (null: playing alone) */
  onServer: (m: Choice | null) => void = () => {};

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private sun: THREE.DirectionalLight,
    private indoorLight: IndoorLight,
    private ready: Promise<void>,
    poles: ConstructorParameters<typeof StreetLights>[0],
    ground: number,
  ) {
    this.lamps = new StreetLights(poles, ground);
    scene.add(this.rain.mesh, this.snowfall.mesh, this.lamps.group);
    // The sunny sky is the one loaded at the start.
    this.skies.set('sunny', ready.then(() => environment.sunny!));
    void ready.then(() => {
      this.loaded.set('sunny', environment.sunny!);
      const d = environment.sunDir!;
      this.noonDir.copy(d).normalize();
      const across = Math.hypot(d.x, d.z) || 1;
      const low = duskSunHeight(Math.asin(Math.min(1, d.y))); // 15 degrees, a little under the day's noon sun around midwinter
      this.duskDir.set((d.x / across) * Math.cos(low), Math.sin(low), (d.z / across) * Math.cos(low));
      groundSun.dusk.copy(this.duskDir); // the ground's dusk shadows are made for this sun (world/duskShade.ts)
      groundSun.duskSun.copy(this.duskDir);
      this.moonDir.set((d.x / across) * Math.cos(MOON_HEIGHT), Math.sin(MOON_HEIGHT), (d.z / across) * Math.cos(MOON_HEIGHT));
      this.bySun();
      noonSun.day.copy(this.noonDir); // the baked walls' noon shadows for the day's sun (world/wallDusk.ts wallNoon)
      noonSun.photo.copy(environment.bake!.bright); // the bakes' own sun: the 48-degree photo's
    });
  }

  /**
   * The stars and the moon hung in the sky, unseen until a night comes. Before play too (main.ts), so their shaders are
   * built with the world's: the first night came with a stop for them (measured on a busy PC: 4.3 s).
   */
  nightReady(): void {
    if (this.stars || !environment.sky) return;
    this.stars = new NightSky();
    environment.sky.mesh.add(this.stars.group);
  }

  /** The sunny day's light by the day's noon sun (world/winterSun.ts): a low winter sun against a weaker sky. */
  private bySun(): void {
    if (this.noonDir.lengthSq() === 0) return;
    const s = sunnyLight(Math.asin(Math.min(1, this.noonDir.y)), this.winterMuch);
    const l = LOOKS.sunny;
    l.sun = s.sun;
    l.fill = s.fill;
    l.hemi = s.hemi;
    l.sunColor.set(s.sunColor);
    l.hemiSky.set(s.hemiSky);
  }
  /** Half of it on Low and on phones: the eyes don't adjust to a street in the shade there (src/eyes.ts) */
  private winterMuch = 1;

  /** The light on open ground now, and how far it is night: what the eyes measure a view against (src/eyes.ts). */
  get groundLight(): number {
    return this.groundFill;
  }
  get night(): number {
    return this.now.night;
  }
  get usualView(): number {
    return this.now.view;
  }

  /** The eyes' brightness for the mood shown, as a factor (main.ts multiplies its eye adaptation by it). */
  get exposure(): number {
    return this.now.exposure;
  }

  /** The choice that holds: the server's when playing together, else the player's own. */
  get chosen(): Choice {
    return this.server ?? this.solo;
  }

  /** The mood that shows most now. */
  get shownMood(): Mood {
    return this.shown.k < 0.5 ? this.shown.a : this.shown.b;
  }

  /** The admin's choice for everyone, or null when playing alone. */
  get serverMood(): Choice | null {
    return this.server;
  }

  /** The cycle's pace together (1, 10 or 60), for the admin's picker. */
  get serverSpeed(): number {
    return this.serverCycle?.speed ?? 1;
  }

  /**
   * What the rain and the snow stop at (world/coverMap.ts), once the world is there: its blocks and drawn roofs, and
   * the trees' crowns (a list that grows as the village comes in; `skipCrown`: a tree left out).
   */
  cover(world: World, crowns: CoverCrown[], skipCrown?: (x: number, z: number) => boolean): void {
    this.coverMap = new CoverMap(world, crowns, skipCrown);
    this.rain.setCover(this.coverMap);
    this.snowfall.setCover(this.coverMap);
  }

  /** Whether something is over a head at (x, y, z), a roof or a canopy, as far as the map round the eye knows: no snow lies there. */
  roofed(x: number, y: number, z: number): boolean {
    const top = this.coverMap?.topAt(x, z);
    return typeof top === 'number' && top > y + 1.2;
  }

  /** The player's own choice (the settings). */
  setSolo(c: unknown): void {
    const next = isChoice(c) ? c : DEFAULT_CHOICE;
    if (next === this.solo) return; // another setting changed
    this.solo = next;
    if (this.server === null) this.picked();
  }

  /**
   * The server's choice and cycle (the welcome, or the admin changed something), or null when playing alone again.
   * Anything that is not a choice from the list (an older server sends none) counts as the default; a cycle that is
   * not one keeps the last.
   */
  setServer(c: unknown, cycle?: unknown, time?: unknown): void {
    const next = c === null ? null : isChoice(c) ? c : DEFAULT_CHOICE;
    if (isCycle(cycle) && typeof time === 'number' && Number.isFinite(time)) {
      if (!sameRun(cycle, this.serverCycle)) this.serverRun = runOf(cycle);
      this.serverCycle = { ...cycle };
      this.serverOffset = time - Date.now();
    }
    if (next === null) this.serverCycle = this.serverRun = null;
    const changed = next !== this.server;
    this.server = next;
    if (changed) {
      this.onServer(next);
      this.picked();
    }
  }

  /**
   * "Next weather" alone: on Auto, the mood shown ends now and the usual blend into the next begins. Together it
   * is the admin's (a message to the server, main.ts). False when there is nothing to skip.
   */
  skip(): boolean {
    if (this.server !== null || this.solo !== 'auto') return false;
    const next = skipCycle(this.soloCycle, this.soloRun, Date.now() + this.ahead);
    if (!next) return false;
    this.soloCycle = next;
    return true;
  }

  /** Dev build: move the cycle's clock on by `seconds` (only this page; window.briel.weatherAhead). */
  forward(seconds: number): void {
    this.ahead += seconds * 1000;
    this.skipLying += seconds * 1000; // snow picked by hand builds up (or melts) as far on
  }

  /** Dev build: where the cycle is (window.briel.weatherState). */
  state(): Record<string, unknown> {
    const run = this.cycleNow();
    const together = this.server !== null && this.serverCycle;
    const tau = together ? cycleTime(this.serverCycle!, Date.now() + this.ahead + this.serverOffset) : cycleTime(this.soloCycle, Date.now() + this.ahead);
    const winter = together ? !!this.serverCycle!.winter : !!this.soloCycle.winter;
    return {
      chosen: this.chosen, shown: this.shown, fade: this.fade, wet: this.wet, snow: this.lying, cycle: run, tau, winter,
      speed: this.server === null ? this.soloCycle.speed : this.serverSpeed,
    };
  }

  /** The graphics preset: how many streaks of rain and flakes of snow. */
  setQuality(quality: string, phone: boolean): void {
    this.winterMuch = quality === 'low' || phone ? 0.5 : 1;
    this.bySun();
    this.rain.setCount(RAIN_COUNT[phone ? 'low' : quality] ?? RAIN_COUNT.medium, phone ? 'low' : quality);
    this.rain.heard.small = phone;
    this.snowfall.setCount(SNOW_COUNT[phone ? 'low' : quality] ?? SNOW_COUNT.medium, phone || quality === 'low');
    this.lamps.setQuality(quality, phone);
    void this.setFairClouds(quality !== 'low' && !phone, quality !== 'medium').catch(() => undefined); // not fetched: a clear sky, as before
  }

  /** The cycle at this moment: alone the page's, together the server's on the server's clock. */
  private cycleNow(): ReturnType<MoodCycle['at']> {
    const together = this.server !== null && this.serverCycle && this.serverRun;
    const now = Date.now() + this.ahead + (together ? this.serverOffset : 0);
    return together ? this.serverRun!.at(cycleTime(this.serverCycle!, now)) : this.soloRun.at(cycleTime(this.soloCycle, now));
  }

  /** The choice changed by hand (or the server's came): blend in from what shows now, once the new sky is in. */
  private picked(): void {
    this.fade = { from: { ...this.shown }, t0: null };
  }

  /** A sky photo, fetched the first time; null until it is in. A failed fetch is forgotten, to be tried again. */
  private sky(name: SkyName): SkyLook | null {
    const have = this.loaded.get(name);
    if (have) return have;
    if (!this.skies.has(name) && name !== 'sunny') {
      const { url, gain } = SKIES[name];
      const p = this.ready.then(() => loadSky(this.renderer, url, environment.sunDir!, gain, LIGHT_WIDTH, name === 'night'));
      this.skies.set(name, p);
      p.then(
        (s) => this.loaded.set(name, s),
        (e) => {
          console.warn(`weather: the ${name} sky did not load`, e);
          this.skies.delete(name);
        },
      );
    }
    return null;
  }

  /** The preset's fair-weather clouds: none on Low and on a phone, where the module isn't even fetched. */
  private async setFairClouds(on: boolean, big: boolean): Promise<void> {
    if (this.clouds) {
      if (this.clouds.on && !on) this.clouds.of.drop();
      this.clouds.on = on;
      this.clouds.big = big;
    } else if (on) {
      const { Clouds } = await import('./clouds');
      this.clouds ??= { of: new Clouds(this.renderer), on, big };
    }
  }

  /** Each frame: the pair of moods shown and how far, blended into every light, the rain round the eye and the lamps. */
  /** Fog closing in (true, or how far: 0 to 1) or lifting, over some seconds, whatever the weather is (the Zombies game's fog wave: main.ts). */
  setMist(on: boolean | number): void {
    this.mistWant = Math.min(1, Math.max(0, Number(on)));
  }

  /** A mood over the chosen one for as long as a game asks for it (Horror night: the night; world/horror.ts); null: as chosen. */
  hold(m: Mood | null): void {
    if (m === this.held) return;
    this.held = m;
    this.picked(); // it comes and goes as a pick does
  }
  private held: Mood | null = null;

  update(dt: number, eye: THREE.Vector3, indoors: boolean, cab = false): void {
    if (!environment.sunny) return; // the sky is still loading
    this.mist += Math.max(-dt / MIST_S, Math.min(dt / MIST_S, this.mistWant - this.mist));
    const chosen = this.held ?? this.chosen;
    const auto = chosen === 'auto';
    const c = auto ? this.cycleNow() : null;
    const target: Pair = c ? { a: c.mood, b: c.next, k: c.blend } : { a: chosen as Mood, b: chosen as Mood, k: 0 };
    // On Auto the next mood's sky is fetched as soon as it is known, long before its blend.
    this.sky(LOOKS[target.b].sky);
    let pair = target;
    if (this.fade) {
      const dominant = target.k < 0.5 ? target.a : target.b;
      if (this.fade.t0 === null && this.sky(LOOKS[dominant].sky) && this.sky(LOOKS[target.a].sky)) this.fade.t0 = performance.now();
      const s = this.fade.t0 === null ? 0 : Math.min(1, (performance.now() - this.fade.t0) / PICK_MS);
      const from = this.fade.from;
      const fromMood = from.k < 0.5 ? from.a : from.b;
      if (s >= 1) this.fade = null;
      else pair = { a: fromMood, b: dominant, k: s * s * (3 - 2 * s) };
    }
    // A sky that isn't in yet: the change waits at the mood that is.
    if (!this.sky(LOOKS[pair.b].sky)) pair = { a: pair.a, b: pair.a, k: 0 };
    if (!this.sky(LOOKS[pair.a].sky)) pair = { a: this.shown.a, b: this.shown.a, k: 0 };
    this.shown = pair;
    groundSun.soon = [target.a, target.b, pair.b].some((m) => LOOKS[m].sunLow > 0); // the low pictures made ahead (dusk's, the night's)
    // Those pictures are made for dusk's sun while a dusk is shown or coming, else for the night's moonlight (MOON_HEIGHT):
    // after a dusk they are made again for the moon and fade in (world/duskShade.ts, wallDusk.ts).
    const duskNear = target.a === 'dusk' || target.b === 'dusk' || pair.a === 'dusk' || pair.b === 'dusk';
    if (this.moonDir.lengthSq() > 0) groundSun.dusk.copy(duskNear ? this.duskDir : this.moonDir);
    // Dusk darkens through its time on Auto (blending in, it starts golden); picked by hand it holds.
    const depth = c && !this.fade ? (c.mood === 'dusk' ? c.progress : 0) : DUSK_HELD;
    blendLook(LOOKS.dusk, DUSK[0], DUSK[1], depth * depth * (3 - 2 * depth));
    this.apply(pair, eye.y);
    // The one wind (world/wind.ts): the two moods' blended as the light is, on the shared clock (the server's together).
    const wa = windOf(pair.a, depth), wb = windOf(pair.b, depth);
    const wk = (i: number) => wa[i] + (wb[i] - wa[i]) * pair.k;
    windStep(Date.now() + (this.server !== null ? this.serverOffset : 0), wk(0), wk(1), wk(2), wk(3));
    // Under a grey sky, cloud decks drifting with that wind instead of a flat white; darker in the rain (world/sky.ts).
    environment.sky?.setClouds(this.now.overcast * (1 - this.now.night * (1 - this.now.overcast)), this.now.rain, dt);
    // Fair-weather clouds in the sun and at dusk (world/clouds.ts), gone by night and under a grey sky.
    if (this.clouds && environment.sky) {
      const n = this.now;
      const amount = this.clouds.on ? (1 - n.overcast) * (1 - THREE.MathUtils.smoothstep(n.night, 0.45, 0.9)) * (environment.clouds ?? 0) : 0;
      this.cloudSun.copy(n.sunColor).multiplyScalar(n.sun * CLOUD_SUN);
      const h = this.cloudSky.copy(this.haze).lerp(this.hazeB, pair.k);
      h.lerp(this.cloudShade.copy(n.hemiSky).multiplyScalar((h.r * 0.2126 + h.g * 0.7152 + h.b * 0.0722) * 1.15), 0.7).multiplyScalar(CLOUD_SKY);
      this.clouds.of.update(dt, environment.sky, this.clouds.big, amount, { sun: this.cloudSun, sky: this.cloudSky, dir: this.sunDir });
      cloudShadows(amount, dt); // and their shadows over the land
    } else cloudShadows(0, dt);

    // Wet: on Auto as the cycle has it (the same on every page); else towards the mood's, quickly up, slowly dry.
    const want = blendLook(this.tmp, LOOKS[pair.a], LOOKS[pair.b], pair.k).wet;
    if (c && !this.fade) this.wet = c.wet;
    else this.wet += (want - this.wet) * (1 - Math.exp(-(dt * 1000) / (want > this.wet ? 3000 : DRY_MS)));
    bakeMood.value.w = this.wet;
    wetGround.amount.value = this.wet;
    wetGround.rain.value = this.now.rain;
    wetState.indoors = indoors;

    // Snow lying: on Auto as the cycle has it (turning to Auto, towards it within the pick's blend); else building
    // up slowly while it falls, melting slowly after.
    const falling = this.now.snow;
    const ms = dt * 1000 + this.skipLying;
    if (c && !this.fade) this.lying = c.snow;
    else if (c) this.lying += (c.snow - this.lying) * (1 - Math.exp(-ms / (PICK_MS / 3)));
    else {
      const up = falling > this.lying;
      this.lying += (falling - this.lying) * (1 - Math.exp(-ms / (up ? SNOW_BUILD : SNOW_MELT)));
      if (this.lying < 0.002 && !falling) this.lying = 0;
    }
    this.skipLying = 0;
    snowCover.value = this.lying;

    // What is over the ground round the eye, for the rain and the snow to stop at (asked only while either falls).
    this.coverMap?.update(eye, indoors, this.now.rain > 0.001 || falling > 0.001);
    this.rain.set(this.now.rain);
    // By night the sky lights a drop hardly at all: the street lamps do (world/rainRibbons.ts).
    this.rain.update(dt, eye, indoors, cab, this.now.skyGain * 1.1 + 0.03 * this.now.night, this.renderer);
    this.snowfall.set(falling);
    this.snowfall.update(dt, eye, indoors, this.now.skyGain * 1.25, this.renderer);
    this.lamps.set(this.now.night, this.groundFill);
    this.lamps.update(dt, eye, indoors);
    // Its shadow map is not drawn under clouds, but one must exist: a new graphics preset throws the old one away
    // (main.ts applyQuality), and without one every surface that takes the shadow draws nothing. Drawn once then.
    if (!this.sun.shadow.autoUpdate && !this.sun.shadow.map) this.sun.shadow.needsUpdate = this.renderer.shadowMap.needsUpdate = true;
    moodShown({
      current: this.shownMood, next: pair.b, blend: pair.k, night: this.now.night, rain: this.now.rain, wet: this.wet, overcast: this.now.overcast,
      snowing: falling, snow: this.lying, auto, byAdmin: this.server !== null,
    });
  }

  /** A sky's haze round the compass (world/airHaze.ts), worked out once. */
  private around(sky: SkyLook): Float32Array {
    let round = this.rounds.get(sky);
    if (!round) this.rounds.set(sky, (round = hazeRound(sky.low, sky.haze)));
    return round;
  }
  private rounds = new WeakMap<SkyLook, Float32Array>();

  /** The pair of moods into the lights, the sky, the haze (seen from `eyeY`) and the bakes. */
  private apply(p: Pair, eyeY: number): void {
    const la = LOOKS[p.a];
    const lb = LOOKS[p.b];
    const l = blendLook(this.now, la, lb, p.k);
    const sa = this.sky(la.sky)!;
    const sb = this.sky(lb.sky)!;
    const bake = environment.bake!;
    // Where the sun (or the moon) stands: at dusk low on the noon sun's side (world/season.ts duskSunHeight: 15 degrees,
    // 14 to 15 around midwinter), its shadows near the house long, the baked ones agreeing in direction.
    // The direction (and the shadow pictures with it) follows the mood whose sun is stronger: into the day it reaches
    // the day's height in the first quarter of the blend, while the light is still about the night's; into the night it
    // keeps the day's until the last quarter, when the light is mostly down. Moved evenly, the light sank from the moon's
    // 38 degrees to a winter day's 17 while it brightened and the street came out half again too bright (review).
    const kd = turnOf(la.sun, lb.sun, p.k);
    const low = la.sunLow + (lb.sunLow - la.sunLow) * kd;
    const moon = la.moon + (lb.moon - la.moon) * kd;
    if (this.noonDir.lengthSq() > 0) this.sunDir.copy(this.noonDir).lerp(this.duskDir, low).lerp(this.moonDir, moon).normalize();
    // The sky seen: the two photos crossfading, each with its own sun or moon where the photo has it (drawing it where
    // the day's sun stands is still open). Its light: one at a time, the second's from halfway, its strength that of
    // the blend (so the swap is a change of colour and direction at most, not of brightness).
    environment.sky?.show(
      { photo: sa.photo, turn: sa.turn, sunDir: sa.bright, gain: la.skyGain },
      { photo: sb.photo, turn: sb.turn, sunDir: sb.bright, gain: lb.skyGain },
      p.k,
    );
    // The stars and the moon over the night's photo (world/nightSky.ts): once the sky is dark, as far as the fog lets them.
    const night = (la.sky === 'night' ? 1 - p.k : 0) + (lb.sky === 'night' ? p.k : 0);
    if (night > 0) this.nightReady();
    this.stars?.show(THREE.MathUtils.smoothstep(night, 0.7, 1) * (1 - Math.min(1, this.mist * 1.5)), (la.sky === 'night' ? sa : sb).bright);
    const lit = p.k < 0.5 ? sa : sb;
    // Each of these is a product of a mood's numbers, blended as one (world/blendLight.ts): blended apart and multiplied
    // after, it peaked in the middle of a blend (night to sunny: the street 1.74 times its end, a milky dawn).
    const light = blendProduct([sa.irradiance, la.skyGain], [sb.irradiance, lb.skyGain], p.k);
    // The sky's light outdoors, its `fill` in it.
    const lightOut = blendProduct([sa.irradiance, la.skyGain, la.fill], [sb.irradiance, lb.skyGain, lb.fill], p.k);
    // The hemisphere: its colours times its strength, as a colour of the blended strength.
    if (l.hemi > 0) {
      l.hemiSky.copy(la.hemiSky).multiplyScalar(la.hemi).lerp(this.hemiB.copy(lb.hemiSky).multiplyScalar(lb.hemi), p.k).multiplyScalar(1 / l.hemi);
      l.hemiGround.copy(la.hemiGround).multiplyScalar(la.hemi).lerp(this.hemiB.copy(lb.hemiGround).multiplyScalar(lb.hemi), p.k).multiplyScalar(1 / l.hemi);
    }
    // The whole photo's light, its sun or moon in it, for the bakes (world/bakedLight.ts), made under the sunny one.
    const whole = (s: SkyLook, m: Look) => (s.irradiance + s.sun) * m.skyGain;
    const bakeLight = whole(sa, la) + (whole(sb, lb) - whole(sa, la)) * p.k;
    if (this.scene.environment !== lit.env) {
      this.scene.environment = lit.env;
      this.scene.environmentRotation.set(0, lit.turn, 0);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.haze.copy(sa.haze).multiplyScalar(la.skyGain);
      this.hazeB.copy(sb.haze).multiplyScalar(lb.skyGain);
      this.scene.fog.color.lerpColors(this.haze, this.hazeB, p.k).multiply(l.fogTint);
      // And its colour the way you look (world/airHaze.ts), less of it as thick fog closes in.
      const wa = this.around(sa), wb = this.around(sb), thin = 1 - this.mist;
      const [ga, gb] = [la.skyGain * (1 - p.k) * thin, lb.skyGain * p.k * thin];
      for (let i = 0; i < 15; i++) hazeWay[i] = (wa[i] * ga + wb[i] * gb) * (i % 3 === 0 ? l.fogTint.r : i % 3 === 1 ? l.fogTint.g : l.fogTint.b);
      this.scene.fog.density = l.fog;
      // From the air at dusk the haze lay over the whole village as one orange blanket. Up there it is a veil far off: no
      // thicker than the day's, and with half the colour, so the land near by keeps its own.
      const aloft = l.sunLow * Math.max(0, 1 - l.night - l.overcast) * THREE.MathUtils.smoothstep(eyeY - GROUND, 8, 45);
      if (aloft > 0) {
        this.scene.fog.density += (Math.min(l.fog, LOOKS.sunny.fog) - l.fog) * aloft;
        const f = this.scene.fog.color;
        f.lerp(this.mistTone.setScalar(f.r * 0.2126 + f.g * 0.7152 + f.b * 0.0722), 0.5 * aloft);
        for (let i = 0; i < 15; i += 3) {
          const grey = hazeWay[i] * 0.2126 + hazeWay[i + 1] * 0.7152 + hazeWay[i + 2] * 0.0722;
          for (let j = 0; j < 3; j++) hazeWay[i + j] += (grey - hazeWay[i + j]) * 0.5 * aloft;
        }
      }
      if (this.mist > 0) {
        // Greyer than the day's blue haze and a little darker: a wall of it, not a bright glare.
        const f = this.scene.fog.color;
        const grey = (f.r * 0.2126 + f.g * 0.7152 + f.b * 0.0722) * MIST_LIGHT;
        const m = this.mist * this.mist * (3 - 2 * this.mist);
        f.lerp(this.mistTone.setRGB(grey * 0.97, grey, grey * 1.02), m);
        this.scene.fog.density += (MIST_DENSITY - this.scene.fog.density) * m;
        l.sun *= 1 - 0.8 * m;
        l.horizonFade = Math.max(l.horizonFade, m);
      }
      environment.sky?.setMist(this.scene.fog.color, this.mist * this.mist * (3 - 2 * this.mist));
      // The painted tree line far off has no haze of its own: its colour is pulled towards the haze's (a factor on
      // its picture, which may be above one under bright clouds), and what stays of its own paint, a day's, goes with the
      // daylight: by night the trees stand dark against the haze.
      const tint = this.horizon?.material as THREE.MeshBasicMaterial | undefined;
      if (tint?.color) {
        const f = this.scene.fog.color, own = (1 - l.horizonFade) * (1 - 0.97 * l.night);
        tint.color.setRGB(own + (f.r / HORIZON_MEAN.r) * l.horizonFade, own + (f.g / HORIZON_MEAN.g) * l.horizonFade, own + (f.b / HORIZON_MEAN.b) * l.horizonFade);
      }
    }
    // The sun, or the moon from the same side; off under clouds (and its shadow map not drawn: nothing to cast).
    this.sun.intensity = l.sun;
    this.sun.color.copy(l.sunColor);
    if (this.sunDir.lengthSq() > 0) this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 60);
    groundSun.low = low; // the ground's baked shadows from noon's to dusk's as far (world/groundShade.ts)
    groundSun.moon = moon; // the houses' far shadows weaker by night (world/wallSun.ts NIGHT_KEEP)
    // The light on open ground (outside: the hemisphere at 0.9 of its strength, the sky photo at 0.9 times `fill`; world/indoorLight.ts).
    const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const fill = 0.9 * l.hemi * lum(l.hemiSky) + 0.9 * Math.PI * lightOut;
    this.groundFill = l.sun * lum(l.sunColor) * Math.max(this.sunDir.y, 0) + fill;
    // The figures' soft shadows (world/figureShadows.ts): as dark as the light a shadow takes away on open ground.
    groundSun.share = this.groundFill > 0 ? (this.groundFill - fill) / this.groundFill : 0; // what the ground and the walls throw back (world/skyLight.ts)
    setFigureSun(this.sunDir, groundSun.share);
    // Snow lying throws light back up: the hemisphere's lower half paler.
    if (this.lying > 0) l.hemiGround.lerp(SNOW_GROUND, this.lying * 0.7);
    const on = l.sun > 0.001;
    if (on !== this.shadowOn) {
      this.shadowOn = on;
      this.sun.shadow.autoUpdate = on;
      if (on) this.sun.shadow.needsUpdate = true;
    }
    this.indoorLight.setOutside(l.hemiSky, l.hemiGround, l.hemi, light / lit.irradiance, l.inside * (0.2 + 0.8 * powerLeft.value), light > 0 ? lightOut / light : l.fill, light > 0 ? (light + (bakeLight - light) * INSIDE_SUN) / light : 1, l.night);
    // The bakes' copy of the photo's sun (world/bakedLight.ts): none while a real-time sun or moon shines (`share` 1),
    // all under clouds; each mood's own, blended as the moods are, so a change of weather has no step.
    const shareOf = (m: Look) => Math.min(1, m.sun / 0.4);
    const share = shareOf(la) + (shareOf(lb) - shareOf(la)) * p.k;
    const held = 1 - share;
    setBakeSkySun(bake, share, Math.PI * (bake.irradiance + bake.sun));
    // The bakes under this sky: its light against the sunny sky's, both with as much of their sun as the bakes hold
    // now (none in the sun: the painted copies; all under clouds: the whole photos, as tuned), and the contrast round a
    // typical wall's light.
    const sunnyHeld = bake.irradiance + bake.sun * held;
    // Each mood's whole scale (its sky's light against the sunny sky's, times bakeFill and fill), then blended.
    const scaleOf = (s: SkyLook, m: Look) => {
      const h = 1 - shareOf(m);
      const lm = s.irradiance * m.skyGain;
      return ((lm + (whole(s, m) - lm) * h) / (bake.irradiance + bake.sun * h)) * m.bakeFill * m.fill;
    };
    bakeMood.value.x = blendProduct([scaleOf(sa, la)], [scaleOf(sb, lb)], p.k);
    bakeMood.value.y = l.contrast;
    bakeMood.value.z = Math.PI * sunnyHeld * 0.7;
  }
}
