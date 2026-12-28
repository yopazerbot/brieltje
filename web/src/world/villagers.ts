import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mood } from './mood';
import type { World } from './collision';
import type { Obstacle } from './traffic';
import { nextFrame } from '../pause';
import { TRY_AGAIN } from './keptFile';
import { sound } from '../sound';
import { figureShadowMesh } from './figureShadows';
import type { CrowdBase, Look } from './crowd';
import type { Faces } from './crowdLife';
import { SCREEN, solid, view } from '../net/seeThrough';
import { hear, held, lot, STRAY_M, type Fright, type Hearer } from './fright';
import { Leads } from './leads';
import { LimpCrowd, limpRig, type BonePicture, type Fallen, type LimpRig } from './limpCrowd';
import { marketNow } from './season';
import { STALL_LIGHT, stands } from './marketStands';
import type { MarketPeople } from './marketPeople';
import type { PartyCrowd } from './partyCrowd';
import { partyPeople, type AtParty } from './partyPeople';
import { phone } from '../device';
import { dressHead, UNDER } from './villagerHead';
import { carrier, carry, carrying, heldBone, intoHand, type Carrier } from './villagerHold';
import { shoulderBag } from './villagerBag';
import { evenSteps, PASSING, toPassing, type Feet } from './villagerSteps';
import { behindMarket, inMarket } from '../../shared/christmasMarket.mjs';
import { MARKET_PEOPLE } from '../../shared/marketPeople.mjs';
import { CHURCH_GUESTS } from '../../shared/churchParty.mjs';
import { GUESTS } from '../../shared/partyGuests.mjs';
import { noShoot } from '../../shared/zones.mjs';
import { buildVillagers, dice, rebuildHub, villagerPose, VILLAGER_DOWN_S, type VillagerDef, type VillagerPaths, type VillagerPose, type VillagerSet } from '../../shared/villagers.mjs';

/**
 * Villagers: people walking and cycling round the village, in every mode (Yoshi, 7 Nov 2026: Action and
 * Paintball too), but gone during Zombies. Sculpted public domain bodies, rigged, dressed for November and
 * animated by tools/villagers.py (web/public/models/villagers.glb): a man, a woman, an older person with a stick,
 * a teen, a child, a cyclist on a city bike and a dog, invented and generic, each villager in colours of its own
 * (jacket, trousers, shoes, skin, hair, a beard, a bag, a knitted hat, glasses, a scarf, an umbrella in the rain).
 * Each walks at its own pace (a walk or a stroll, some with their hands in their pockets) with its feet planted,
 * stands about in three ways in turn, and two friends take turns talking.
 *
 * The same villagers for everyone (Yoshi, 14 Nov 2026): who there is and where each one is now follows from
 * a clock shared with the server (shared/villagers.mjs), as the cats do it, so every player sees the same
 * villager in the same place and nothing of their walking goes over the network. Each walks up and down a
 * way of its own along the pavements and the edges of the country roads, across a street at a crossing (the
 * traffic stops for one on the road), cyclists one way on the right. More of them round the church square,
 * the school and the Sparrenhof, fewer in the fields. Friends stand and chat, some sit on the benches, a
 * parent walks with a child or a dog on a lead, a jogger runs by. Fewer at night, and in heavy rain only a
 * few, under umbrellas (world/mood.ts).
 *
 * What a page adds of its own, for show: close to the player a villager steps aside or stops, looks at you,
 * and now and then waves, then catches up with where the clock has it; it steps out of the way of a car
 * coming at it; walls keep it out (world/collision.ts). Cars and the player still pass through them. At a shot or
 * an explosion near by people run off or duck, further off they look up (world/fright.ts), and then walk back.
 *
 * In Action a grown-up or a teen can be shot (Yoshi, 14 Nov 2026): a short cry, a puff of dust, it tips over
 * and fades away, cartoon style and no blood, and it is back after a while. In Paintball the paint sticks to
 * its clothes and it jumps. Never a child, a dog or someone walking with a child, and never on the school
 * grounds (shared/zones.mjs). Their meshes take no rays: `rayHit` finds the one a shot meets, and in
 * multiplayer the server decides (server/game.mjs).
 *
 * Cheap to draw, as world/zombies.ts does it: every clip of every kind is sampled into one picture of bone
 * matrices (half floats), and each kind is one instanced mesh skinned in its vertex shader, with a second one of
 * far fewer triangles for those further off, so seven kinds are at most fourteen draws however many walk about,
 * and a round patch on the ground under each is one more. Their colours
 * come from a small picture too (16 colours a villager). Only within reach of the player (fewer and nearer
 * on Low and on phones), and the model and the paths load the first time they are needed.
 */
const URL_GLB = '/models/villagers.glb';
/** The dog, sculpted, with its skeleton and clips (tools/village_dogs.py): in place of the one in villagers.glb */
const URL_DOG = '/models/dogs.glb';
const KINDS = ['man', 'woman', 'elder', 'teen', 'child', 'cyclist', 'dog'] as const;
const MAN = 0, WOMAN = 1, ELDER = 2, TEEN = 3, CHILD = 4, BIKE = 5, DOG = 6;
const MAX = [16, 16, 10, 10, 12, 12, 8];
/** Room for the figures someone else moves (`addExtras`: world/footballLife.ts, the training and the spectators), on top of MAX */
const EXTRA = [16, 16, 8, 6, 16, 0, 0];
const ALL = MAX.map((n, k) => n + EXTRA[k]);
/** The kinds' numbers, for `addExtras` and `dressRow`. */
export const VILLAGER_KIND = { man: 0, woman: 1, elder: 2, teen: 3, child: 4, cyclist: 5, dog: 6 } as const;
/** A bit of a figure's extras (`flags`): its umbrella up. */
export const VILLAGER_UMBRELLA = 1;

/**
 * A figure someone else moves: drawn with the villagers (the same instanced meshes), but not one of them: where it
 * stands, which way it faces, its clip and how far into it (s), its palette row (`dressRow`) and how far faded in.
 */
export interface Extra {
  kind: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  clip: string;
  time: number;
  pal: number;
  fade: number;
  flags: number;
  /** The clip it changes from (and where in it), and how far it is into the change (0 to 1); without them it changes at once */
  from?: string;
  fromTime?: number;
  blend?: number;
  /** Its whole turn, when it isn't just upright facing `yaw` (a driver pulled out of their car, world/carJack.ts) */
  quat?: THREE.Quaternion;
  /** Looked at from afar, through a window: drawn as those far off are, all of a kind in one go */
  far?: boolean;
  /** The row of the bones' picture that somebody else has written for it (`forDances`), over its clip's; -1: none. `real`: drawn as a photoreal figure now (world/crowd.ts). And how glad its face is (0 to 1). */
  own?: (e: Extra, rA: number, rB: number, mix: number, real: boolean) => number;
  glad?: number;
}
/** How tall each kind stands (m, tools/villagers.py), for what they hold (eachHand) */
const TALL = [1.79, 1.67, 1.66, 1.71, 1.18, 1.75, 0.6];
/** Their shoes (a dog's paws) against a grown man's. */
const SHOE = [1, 0.88, 0.93, 0.94, 0.68, 1, 1];
const PALETTE_ROWS = 128;
/** How near two people on foot come to each other (m), and how far one steps aside for it at most (makeRoom). */
const ROOM = 0.68;
const ASIDE = 0.5;
const BLEND = 0.25; // s to change from one clip to the next
export const EXTRA_BLEND = BLEND;
/** What they run with: the recorded jog and run, and the gait between the two (made of both as they load) */
const RUNS = ['Jog', 'Trot', 'Run'];
/** m/s an old one goes at most, off from a shot or after its place on its round: 140 steps a minute (at 1.9 and 2.2 it was 200) */
const HURRY = 1.3;
const ease = (t: number) => t * t * (3 - 2 * t);

/** A foot's joint in the bone picture: which bone, and where it is at rest. */
interface Joint {
  bone: number;
  at: THREE.Vector3;
}
/** Where joint `j` is in the frame `line` of the bone picture (axis 0..2). */
const jointAt = (line: Float32Array, j: Joint, axis: number) => {
  const o = j.bone * 12 + axis * 4;
  return line[o] * j.at.x + line[o + 1] * j.at.y + line[o + 2] * j.at.z + line[o + 3];
};
/** The frames of a walk or run spread over the ground its planted foot covers (world/villagerSteps.ts), so that foot stands still. */
function standStill(rows: Float32Array[], clip: Clip, joints: Joint[]): void {
  const lines = rows.slice(clip.row, clip.row + clip.frames);
  const feet: Feet = { up: new Float32Array(clip.frames * 4), ahead: new Float32Array(clip.frames * 4) };
  lines.forEach((line, f) => joints.forEach((j, p) => {
    feet.up[f * 4 + p] = jointAt(line, j, 1);
    feet.ahead[f * 4 + p] = jointAt(line, j, 2);
  }));
  const even = evenSteps(feet, clip.frames, clip.dist);
  if (!even) return;
  clip.dist = even.dist;
  even.at.forEach((t, f) => {
    const i = Math.min(clip.frames - 1, Math.floor(t));
    const a = lines[i];
    const b = lines[(i + 1) % clip.frames];
    rows[clip.row + f] = a.map((v, n) => v + (b[n] - v) * (t - i));
  });
}
/**
 * Standing under an umbrella: four moments of standing (its slow sway runs through them), the arm that holds it as in the
 * walk with one, moved with the shoulder. That walk stopped wherever it was did it before, a foot in the air.
 */
function underUmbrella(rows: Float32Array[], clips: Map<string, Clip>, bones: THREE.Bone[], inverses: THREE.Matrix4[], name: string): void {
  const stand = clips.get('Idle');
  const walk = clips.get('WalkUmb');
  if (!stand || !walk) return;
  const arm = ['UpperArmR', 'LowerArmR', 'HandR'].map((n) => bones.findIndex((b) => b.name === `${name}_${n}`));
  if (arm.some((i) => i < 0)) return;
  const shoulder: Joint = { bone: arm[0], at: new THREE.Vector3().applyMatrix4(_m.copy(inverses[arm[0]]).invert()) };
  const held = rows[walk.row];
  clips.set('StandUmb', { row: rows.length, frames: 4, duration: stand.duration, dist: 0 });
  for (let f = 0; f < 4; f++) {
    const line = rows[stand.row + Math.floor((f * stand.frames) / 4)].slice();
    const off = [0, 1, 2].map((axis) => jointAt(line, shoulder, axis) - jointAt(held, shoulder, axis));
    for (const b of arm) {
      line.set(held.subarray(b * 12, b * 12 + 12), b * 12);
      for (let axis = 0; axis < 3; axis++) line[b * 12 + axis * 4 + 3] += off[axis];
    }
    rows.push(line);
  }
}
/** A villager appears somewhere in the first seconds of its clip, so two side by side don't move as one. */
const START_S = 8;
/** Clips with quick hands, sampled more often than the other long ones. */
const BUSY = /^(Talk|Wave|Cheer)/;
/** Beyond this far (m) a villager is drawn with far fewer triangles: [desktop, phone or Low]. */
const FAR_M = [26, 18];
/** Up to how far off (m) the people of world/crowd.ts are drawn on Medium and up, and up to how far with all their triangles. */
const CROWD_M = 42;
const CROWD_NEAR_M = 9;
/** From how far off (m) a footballer in kit has the people in kit fetched (tools/crowd.py KIT). */
const KIT_M = 160;
/** s after the page's start of the villagers before they are fetched: play has begun by then. */
const CROWD_AFTER = 4;
const FADE = 0.9; // s to fade in or out
/** How far off they are drawn: [desktop, phone or Low]; and the share of them a phone or Low shows. */
const REACH = [105, 65];
const CHEAP_SHARE = 0.6;
/** A villager that is hit: how long it takes to tip over (s), and how long it lies before it fades away. */
const FALL = 0.45;
const LIE = 1.7;
/** Medium and up: how many may lie limp at once (world/limpCrowd.ts), how many of them falling, and how long one lies before it fades (s). */
const LIMP_ROWS = 12;
const LIMP_FALLING = 6;
const LIMP_LIE = 3.2;
/** Rows of the bones' picture for the Christmas market's people, whose hands are at work (world/marketPeople.ts): one each. */
const HAND_ROWS = 16;
/** And for the café's guests who dance at a party in the Sparrenhof (world/partyCrowd.ts), or those in the church (world/churchCrowd.ts): never both in sight */
const PARTY_ROWS = Math.max(GUESTS.length, CHURCH_GUESTS.length);
/** And for those at the LAN party in the hall beside the school (world/lanCrowd.ts): one each */
const LAN_ROWS = 19;
/** m a dancer keeps from you: closer by they give way */
const YOURS_M = 0.95;

const UMB = 1, BAG = 2, HAT = 4, SCARF = 8, SPECS = 16, HAIR_A = 32, HAIR_B = 64, BEARD = 128;
/** In a dog's flags: dark over its back and tan below, a shepherd's coat, rather than with white (world/dogCoat.ts) */
export const SADDLE = 512;

type Mode = 'walk' | 'cross' | 'stand' | 'sit' | 'ride' | 'follow' | 'hub' | 'down';
interface Clip {
  row: number;
  frames: number;
  duration: number;
  /** Metres a loop covers (walks, the ride), else 0 */
  dist: number;
}

export interface Kind {
  mesh: THREE.InstancedMesh;
  clips: Map<string, Clip>;
  anim: THREE.InstancedBufferAttribute;
  look: THREE.InstancedBufferAttribute;
  /** What their heads and faces do (world/crowdLife.ts): the people near by on Medium and up have it */
  life?: Faces;
  /** Its recorded walks and strolls, by clip name (walkOf) */
  ways: string[];
  /** Drawn this many times over, its fur (world/dogCoat.ts); once when left out */
  layers?: number;
}
/** A villager near enough to draw: what this page shows of it. */
interface V {
  id: number;
  def: VillagerDef;
  kind: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  ground: number;
  gx: number;
  gz: number;
  /** When its ground was last looked up (this page's villager clock, s): a still one looks again now and then */
  groundAt: number;
  speed: number;
  /** As the shared clock has it now: sitting, standing with its friend, on a carriageway */
  sit: boolean;
  talk: boolean;
  road: boolean;
  /** Put where the clock has it (false: at once, without walking there) */
  placed: boolean;
  /** How long it has stood still (s) */
  still: number;
  /** Walks with its hands in its pockets */
  pk: boolean;
  /** Its clip, time, the clip it changes from and how far */
  clip: string;
  time: number;
  from: string;
  fromTime: number;
  /** Stopping: how much further its walk goes meanwhile (s of the clip), until its feet are side by side */
  fromGo: number;
  blend: number;
  /** A clip it plays once (a wave), and when that ends */
  once: string;
  onceEnd: number;
  fade: number;
  pal: number;
  flags: number;
  waved: number;
  /** Standing still for a moment (a wave, a fright), until when */
  holdUntil: number;
  /** How far to the right of its way it steps round the player */
  avoid: number;
  /** Metres it stands aside of its place for someone else in it (makeRoom) */
  roomX: number;
  roomZ: number;
  /** Stepping out of a car's way: until when, and which way */
  dodgeUntil: number;
  dodgeX: number;
  dodgeZ: number;
  /** Hit: when it started to fall (-1 not), which way it tips, and away until it is back */
  downAt: number;
  fallX: number;
  fallZ: number;
  /** Limp (world/limpCrowd.ts), else it tips over; the rows it was last drawn from */
  limp: Fallen | null;
  rowA: number;
  rowB: number;
  rowMix: number;
  away: boolean;
  /** A bang near by (world/fright.ts), and after it on its way back to where the clock has it: since when (-1 not) */
  fright: Fright | null;
  backAt: number;
  /** When it last cried out */
  cried: number;
  /** A little jump (paint, a fright): when it started */
  hopAt: number;
  /** Paint on its clothes: the colour its top had before */
  topWas: [number, number, number] | null;
  drawn: boolean;
  dist: number;
  /** On a round of the Christmas market: the stop it came to last, and how long ago (s) */
  stop: number;
  since: number;
  /** Up from table for a party in the Sparrenhof (world/partyPeople.ts); null: as ever */
  party: AtParty | null;
  glad: number;
}

// ---- Colours (sRGB; the picture holds them linear). Slots as in tools/villagers.py.
const SKINS = ['#ebc5a8', '#e2b696', '#e2b08d', '#d29e7b', '#c08463', '#a46c4c', '#87553a', '#64402b', '#4b2f20'];
const SKIN_W = [3, 4, 4, 3, 2, 2, 1.5, 1, 1];
const HAIRS = ['#1f1a17', '#33261d', '#4b3424', '#6b4a2e', '#8f6a40', '#b8935c', '#d3b67c', '#8c3f22', '#2b2b2b'];
const GREYS = ['#a3a19d', '#979490', '#8a8782', '#aaa8a5', '#787570']; // silver at most: between its strands white hair is in its own shade, and sends back two fifths of the light
// What people wear here in November: mostly dark and muted jackets and coats (navy, black, charcoal, olive, camel,
// brown, burgundy, bottle green), now and then a brighter one; jeans, chinos and dark trousers; dark shoes, boots,
// white trainers; knitted hats and scarves in wool colours. Two people side by side should differ at a glance: the
// darkest colours are a little lifted (pure black crushes to a flat shape in the sun), there is beige, grey, camel,
// a red, rust or mustard jacket now and then, lighter jeans and chinos, and top and trousers seldom both dark (dress1).
const TOPS = ['#26324a', '#26262a', '#383a40', '#4a4d52', '#4b5235', '#6d6450', '#a07c52', '#4a3428', '#6a2630', '#2a4a36', '#24505c', '#33507a',
  '#9a2e2a', '#b08a2e', '#c8bba3', '#ddd5c4', '#5d6b7a', '#30333a', '#9da2a8', '#a4532f'];
const TOP_W = [3, 2, 2, 3, 3, 2, 3, 2, 2, 2, 2, 3, 2, 2, 3, 2, 2, 1, 2, 1];
const BOTTOMS = ['#28324a', '#3b4d6b', '#5e7493', '#25262a', '#3a3b3f', '#8a7f66', '#a89a7c', '#4d3b30', '#5f6165', '#4d4f3a'];
const BOTTOM_W = [3, 5, 4, 3, 3, 3, 2, 1, 3, 1];
/** A cook: a white top, dark trousers and shoes. */
const COOK = { 2: '#e4e1d8', 3: '#2f3136', 4: '#26262a' };
/** The Christmas market's sellers, chalet by chalet: a warm jumper, a scarf and a hat in one wool. */
const SELLERS: readonly Record<number, string>[] = [{ 2: '#7d2b2b', 5: '#d8cfbd', 6: '#d8cfbd' }, { 2: '#33503d', 5: '#8c2f2f', 6: '#8c2f2f' }, { 1: '#a19d97', 2: '#39435a', 5: '#b58b32', 6: '#b58b32' }, { 2: '#c8bba3', 5: '#9b2c2c', 6: '#9b2c2c' }];
/** Too dark to stand apart from another dark colour at a distance (sRGB luminance under 70 of 255). */
const dark = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) < 70;
};
const SHOES = ['#1c1b1a', '#3b2a20', '#5a3f2b', '#e6e3dd', '#6b6e74', '#252c3a', '#8a6440'];
const SHOE_W = [5, 3, 2, 4, 1, 1, 1];
const ACCS = ['#5b5e63', '#26304a', '#5e2430', '#b58b32', '#222224', '#d8cfbd', '#2f4a36', '#9b2c2c', '#5a3a26'];
const ACC2S = ['#8c2f2f', '#2b3d6b', '#c9a14a', '#3a3a3a', '#6b4a7a', '#d8d2c4', '#2e6b5c', '#b5562f', '#7d7f84'];
const FRAMES = ['#2f5f8a', '#8a2f2f', '#2e2e30', '#e0ddd5', '#3d6b45', '#6b6f75', '#c26a2a', '#1f3f6a'];
/** Dogs as you meet them here: the coat, its white (or its tan, under a dark saddle). First those with hanging ears, then the long-haired. */
type Coat = readonly [string, string, boolean?];
const SMOOTH_COATS: readonly Coat[] = [
  ['#1f1b19', '#2a2421'], ['#b3946a', '#cdb998'], ['#cdbd9f', '#ded4c0'], ['#3f2a1f', '#4b3428'], ['#6b4a37', '#dad1c3'], ['#24201d', '#e8e1d5'],
];
const LONG_COATS: readonly Coat[] = [['#1d1a18', '#e9e3d8'], ['#1f1a17', '#836a4e', true], ['#634938', '#dad1c5'], ['#55514c', '#dfd9ce']];
/** Where the lead clips on, on the standing dog: the collar's back (tools/village_dogs.py COLLAR) */
const COLLAR = new THREE.Vector3(0, 0.668, 0.248);
const COLLARS = ['#7c2420', '#24406b', '#2c2926', '#5d3c24', '#35533a', '#8a6a2c'];

/** The dice the picks below throw: the villager's own while it is dressed (the same clothes on every page), else any. */
let rnd: () => number = Math.random;
const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
function pickW<T>(list: readonly T[], w: readonly number[]): T {
  let t = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) if ((t -= w[i]) <= 0) return list[i];
  return list[list.length - 1];
}
const chance = (p: number) => rnd() < p;

/**
 * After this way of standing (or sitting): mostly a calm one (the first two), now and then a gesture, never the same
 * gesture twice running. They all begin and end in the same stand (tools/villagers.py MOVES), so any can follow any.
 */
function after(k: Kind, family: string, clip: string): string {
  const all = [...k.clips.keys()].filter((n) => n.startsWith(family) && !n.endsWith('Bg'));
  const calm = all.slice(0, family === 'Idle' ? 2 : 1);
  const rest = all.filter((n) => !calm.includes(n) && n !== clip);
  const from = rest.length && Math.random() < 0.4 ? rest : calm;
  return from[Math.floor(Math.random() * from.length)] ?? family;
}

/**
 * A colour into the palette picture as sRGB bytes (the picture is read as sRGB). `Color.set` gives it linear, as
 * three.js works; the bytes go back to sRGB once. Before, they were made linear a second time: nearly all cloth black.
 */
const _pc = new THREE.Color();
const _eyes = new THREE.Vector3();
const _rgb = { r: 0, g: 0, b: 0 };
function putSRGB(out: Uint8Array, o: number, color: THREE.ColorRepresentation): void {
  _pc.set(color).getRGB(_rgb, THREE.SRGBColorSpace);
  out[o] = Math.round(_rgb.r * 255);
  out[o + 1] = Math.round(_rgb.g * 255);
  out[o + 2] = Math.round(_rgb.b * 255);
}

/** A short cry made in code, cartoon style: a voice that jumps up and falls off ("oh!"). `soft`: a fright, not a fall. */
function cry(x: number, y: number, z: number, kind: number, soft: boolean): void {
  const ctx = sound.context();
  const dest = sound.at(x, y + 1.4, z, 3);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const len = soft ? 0.22 : 0.42;
  const base = (kind === WOMAN ? 330 : kind === TEEN ? 290 : kind === ELDER ? 170 : 200) * (0.92 + Math.random() * 0.16);
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(base * 1.1, t);
  o.frequency.exponentialRampToValueAtTime(base * (soft ? 1.7 : 1.5), t + len * 0.25);
  o.frequency.exponentialRampToValueAtTime(base * (soft ? 1.3 : 0.75), t + len);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 2.5;
  f.frequency.setValueAtTime(700, t);
  f.frequency.linearRampToValueAtTime(soft ? 1100 : 500, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(soft ? 0.3 : 0.45, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f).connect(g).connect(dest);
  o.start(t);
  o.stop(t + len + 0.05);
}

/** The skinning added to the standard material: each villager's frames from the bone picture, its colours from the palette, its extras shown or not. */
const VERT_PARS = /* glsl */ `
#ifndef USE_SKINNING
attribute vec4 skinIndex;
attribute vec4 skinWeight;
#endif
attribute vec4 aAnim;
attribute vec4 aLook;
uniform highp sampler2D uBones;
uniform int uWrap;
uniform int uRowW;
uniform vec4 uStall; // the Christmas market's lamps (world/marketStands.ts): x, y, from z, to z
varying float vLamp;
flat varying float vSlot;
flat varying float vRow;
varying float vShade;
varying float vFade;
mat4 vBone(float bone, float row) {
  // A frame's bones are uWrap frames to a line of the picture (so it stays under 2048 lines high).
  int r = int(row + 0.5);
  ivec2 at = ivec2(int(bone) * 3 + (r % uWrap) * uRowW, r / uWrap);
  vec4 a = texelFetch(uBones, at, 0);
  vec4 b = texelFetch(uBones, at + ivec2(1, 0), 0);
  vec4 c = texelFetch(uBones, at + ivec2(2, 0), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
mat4 vSkinAt(float row) {
  return vBone(skinIndex.x, row) * skinWeight.x + vBone(skinIndex.y, row) * skinWeight.y
    + vBone(skinIndex.z, row) * skinWeight.z + vBone(skinIndex.w, row) * skinWeight.w;
}
/** What the lamps under the market's eaves give this point (aLook.z: how far they are on, 0 for who is nowhere near). */
float vLampAt(vec3 at, vec3 n) {
  if (aLook.z <= 0.0) return 0.0;
  vec3 p = (instanceMatrix * vec4(at, 1.0)).xyz;
  vec3 to = vec3(uStall.xy, clamp(p.z, uStall.z, uStall.w)) - p;
  float d = dot(to, to);
  return aLook.z * max(0.0, 0.22 + 0.78 * dot(normalize(mat3(instanceMatrix) * n), to / sqrt(d))) / (0.5 + d);
}
`;
const VERT_SKIN = /* glsl */ `
mat4 vSkin = vSkinAt(aAnim.x) * (1.0 - aAnim.z) + vSkinAt(aAnim.y) * aAnim.z;
objectNormal = normalize(mat3(vSkin) * objectNormal);
float vGroup = floor(uv.x / 16.0);
bool vHidden = vGroup > 0.5 && ((int(aLook.y + 0.5) >> (int(vGroup) - 1)) & 1) == 0;
vSlot = mod(floor(uv.x), 16.0);
vRow = aAnim.w;
// A little form for free (per point, not per pixel): what faces down (under the arms, between the legs, under a hem
// or a chin) a shade darker, so a dark coat is not a flat cut-out.
vShade = uv.y * (0.8 + 0.2 * smoothstep(-0.7, 0.3, objectNormal.y));
vFade = aLook.x;
vLamp = vLampAt((vSkin * vec4(position, 1.0)).xyz, objectNormal);
`;

function villagerMaterial(bones: THREE.Texture, palette: THREE.Texture, wrap: number, rowW: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = { value: bones };
    shader.uniforms.uWrap = { value: wrap };
    shader.uniforms.uRowW = { value: rowW };
    shader.uniforms.uPal = { value: palette };
    shader.uniforms.uStall = stands.lamps;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aUnder;\n${VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERT_SKIN}`)
      // With a hat on, hair goes in under it (world/villagerHead.ts).
      .replace('#include <begin_vertex>', `#include <begin_vertex>
if ((int(aLook.y + 0.5) & ${HAT}) != 0) transformed += aUnder.xyz * ${UNDER};
transformed = vHidden ? vec3(0.0) : (vSkin * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform highp sampler2D uPal;
flat varying float vSlot;
flat varying float vRow;
varying float vShade;
varying float vLamp;
varying float vFade;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${STALL_LIGHT}`)
      // Fading in or out, or standing between the camera and you: a screen, so no sorting is needed.
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${SCREEN('vFade')}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = texelFetch(uPal, ivec2(int(vSlot + 0.5), int(vRow + 0.5)), 0).rgb * vShade;`);
  };
  m.customProgramCacheKey = () => 'villager-skin';
  return m;
}

/** Each one's soft shadow, lying away from the sun (world/figureShadows.ts), one draw for all; its height in the y scale. */
function shadowPatches(n: number): THREE.InstancedMesh {
  return figureShadowMesh(n, 0.3);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q2 = new THREE.Quaternion();
const _p: VillagerPose = { x: 0, z: 0, yaw: 0, hx: 0, hz: 1, speed: 0, here: true, road: false, sit: false, talk: false };
const UP = new THREE.Vector3(0, 1, 0);
/** Getting up from a seat takes this long (s) */
const RISE_S = 0.4;
const _h: Hearer = { id: 0, x: 0, z: 0, can: 'all', pace: 4 };
/** On foot, up and here: one who makes room for another (makeRoom). */
const keepsRoom = (v: V) => v.kind !== DOG && v.kind !== BIKE && !v.sit && !v.away && v.downAt < 0 && v.fade > 0 && !v.fright;
/** Out together (friends, a parent with children): they keep the places they have beside each other. */
const together = (a: V, b: V) => a.def.leader === b.id || b.def.leader === a.id || (a.def.leader >= 0 && a.def.leader === b.def.leader);
/** Which chalet of the Christmas market someone sells in; -1 for anybody else. */
const sellsAt = (d: VillagerDef) => (d.what === 'market' ? MARKET_PEOPLE[d.market!].sells ?? -1 : -1);
/** A little further aside, ASIDE metres at most. Those at the market have places of their own (shared/marketPeople.mjs): they stay. */
function push(v: V, x: number, z: number): void {
  if (v.def.what === 'market') return;
  v.roomX += x;
  v.roomZ += z;
  const far = Math.hypot(v.roomX, v.roomZ);
  if (far <= ASIDE) return;
  v.roomX *= ASIDE / far;
  v.roomZ *= ASIDE / far;
}
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A car near the villagers: where, which way it faces (forward is (-sin yaw, -cos yaw)), its size. */
export interface CarNear {
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
}

export interface Me {
  x: number;
  z: number;
  feet: number;
}

/** A villager's number is under this before the list is in (it has about 300): what is heard earlier is kept, bounded. */
const MOST = 4096;

export class Villagers {
  readonly group = new THREE.Group();
  /** Resolves when the model and the paths are in (false if they couldn't be loaded); started by the first setActive(true). */
  ready: Promise<boolean> | null = null;
  private data: VillagerPaths | null = null;
  private set: VillagerSet | null = null;
  private kinds: Kind[] = [];
  /** Each kind with far fewer triangles (tools/villagers.py far_mesh), for those beyond FAR_M; null for none. */
  private fars: (Kind | null)[] = [];
  private boneTex: THREE.DataTexture | null = null;
  private palData = new Uint8Array(16 * PALETTE_ROWS * 4);
  private palTex: THREE.DataTexture;
  /** Those hit go limp (world/limpCrowd.ts), by kind (null: it tips over) */
  private limp: LimpCrowd | null = null;
  private limpRigs: (LimpRig | null)[] = [];
  /** The Christmas market's people at work (world/marketPeople.ts), fetched before play or as the first of them is near; what it takes to make them */
  private market: MarketPeople | null = null;
  private marketJob: Promise<void> | null = null;
  /** The guests of a party at it (world/partyCrowd.ts), fetched when there is one near */
  private party: PartyCrowd | null = null;
  private partyJob: Promise<void> | null = null;
  private forHands: { lines: number[]; party: number[]; lan: number[]; sat: number[]; at: (row: number) => number; skins: Pick<THREE.SkinnedMesh, 'skeleton' | 'bindMatrix'>[] } | null = null;
  private me: Me | null = null;
  private frame = 0;
  /** Pictures so far: far off, each villager meets what stands in their way in every third (move) */
  private pictures = 0;
  private palFree: number[] = [];
  /** Near the eye on Medium and up: people with skin, eyes and real clothes (world/crowd.ts), by kind; null until they are in. */
  private crowd: Look[][] | null = null;
  private crowdJob: Promise<void> | null = null;
  /** The same in a football kit, fetched once one is near (KIT_M) */
  private kits: Look[][] | null = null;
  private kitJob: Promise<void> | null = null;
  private standIn: THREE.InstancedMesh | null = null;
  private crowdBase: CrowdBase | null = null;
  /** Which of its kind's looks each palette row's villager has. */
  private lookOf = new Uint8Array(PALETTE_ROWS);
  /** Which rows are a football kit's (they name the socks' colour) */
  private inKit = new Uint8Array(PALETTE_ROWS);
  private patches = shadowPatches(96);
  private leads: Leads;
  /** Per kind where a lead is held: in the right hand, or at a dog's collar; and how to read it off the bone picture */
  private holds: ({ bone: number; at: THREE.Vector3 } | null)[] = [];
  private frameOf: ((row: number, bone: number, out: THREE.Matrix4) => THREE.Matrix4) | null = null;
  /** Those near enough to draw, by number; `order` the same, nearest first */
  private active = new Map<number, V>();
  private order: V[] = [];
  /** Who is down, and until when (s on the shared clock); whose clothes have paint on them */
  private downs = new Map<number, number>();
  private paints = new Map<number, { until: number; color: string }>();
  /** The shared clock minus this page's (s) */
  private offset = Date.now() / 1000 - performance.now() / 1000;
  private clock = 0;
  private scanAt = 0;
  private lastT = 0;
  private want = false;
  /** 0 hidden .. 1 shown: all of them together, as a Zombies game comes and goes */
  private shown = 0;
  private hubLen: number[] = [];
  private hubDone: boolean[] = [];
  private hubTried: number[] = [];
  private extras: (() => readonly Extra[])[] = [];
  /** Every mesh drawn so far, and how many figures it holds this frame. */
  private used = new Map<Kind, number>();
  private prevCars: { x: number; z: number }[] = [];
  private carSpeed: number[] = [];
  /** A foot comes down (a cyclist: each time they move on), at their own place and along a camera's yaw: their prints in the snow (main.ts) */
  onTread: ((who: object, kind: 'shoe' | 'paw' | 'bike', x: number, y: number, z: number, yaw: number, size: number, left: boolean) => void) | null = null;

  /**
   * `cheap`: Low or a phone (fewer, nearer). `compile`: builds a group's shaders ahead (src/main.ts precompile), so the
   * first villagers to appear don't stop the game for a moment.
   */
  constructor(private world: World, private cheap: () => boolean = () => false, private compile?: (root: THREE.Object3D) => Promise<unknown>, private renderer?: THREE.WebGLRenderer) {
    this.group.name = 'villagers';
    this.group.visible = false;
    this.group.add(this.patches);
    this.palTex = new THREE.DataTexture(this.palData, 16, PALETTE_ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.palTex.minFilter = this.palTex.magFilter = THREE.NearestFilter;
    this.palTex.generateMipmaps = false;
    // It holds sRGB bytes and the chip makes them linear as it reads them: dark cloth keeps its shades (in linear
    // bytes a navy and a black both fell to 0 to 3 of 255).
    this.palTex.colorSpace = THREE.SRGBColorSpace;
    this.palTex.needsUpdate = true;
    for (let i = PALETTE_ROWS - 1; i >= 0; i--) this.palFree.push(i);
    this.leads = new Leads(MAX[DOG]);
    this.group.add(this.leads.mesh);
  }

  /** Out (true) or not: they fade in or out. The first `true` loads the model and the paths; one that couldn't fetch them is tried again a while later. */
  setActive(on: boolean): void {
    this.want = on;
    if (on && !this.ready && performance.now() - this.failedAt > TRY_AGAIN) this.ready = this.load();
  }

  /** The model and the paths loaded, the figures built and their shaders compiled, without bringing them out (before play: main.ts). */
  preload(): Promise<boolean> {
    return (this.ready ??= this.load());
  }
  /** `preload`, and on Medium and up the people near the eye too: before play, so their shader isn't built during it. */
  async preloadAll(): Promise<void> {
    if ((await this.preload()) && !this.cheap()) await (this.crowdJob ??= this.bringCrowd());
    if (marketNow() && !phone) await (this.marketJob ??= this.bringMarket());
  }
  /**
   * The warm-up frames behind the start screen (main.ts): while on, one of the people near the eye stands at `at`, so
   * their shader is drawn for the first time there and not in play. Off takes it away.
   */
  warming(on: boolean, at?: THREE.Vector3): void {
    this.standIn?.removeFromParent();
    this.standIn?.dispose();
    this.standIn = null;
    const near = this.crowd?.find((l) => l.length)?.[0].near;
    if (!on || !near || !at || !this.group.parent) return;
    const m = new THREE.InstancedMesh(near.mesh.geometry, near.mesh.material, 1);
    m.setMatrixAt(0, _m.makeTranslation(at.x, at.y, at.z));
    near.look.setXYZW(0, 1, 0, 0, 0);
    near.look.needsUpdate = true;
    m.frustumCulled = false;
    m.raycast = () => {};
    this.standIn = m;
    this.group.parent.add(m);
  }

  /** How many are about, for the diagnostics. */
  get count(): number {
    return this.active.size;
  }

  /** The shared clock now (s). */
  private get now(): number {
    return performance.now() / 1000 + this.offset;
  }

  /** Line up with the server's clock (ms since 1970), so all players see the villagers in the same place. */
  setClock(serverMs: number): void {
    this.offset = serverMs / 1000 - performance.now() / 1000;
  }

  /** When fetching them last failed (ms): nothing of them is there yet, so a next try begins at the beginning. A failure further on is for good. */
  private failedAt = -Infinity;
  private async load(): Promise<boolean> {
    let fetched = false;
    try {
      // A frame between the steps: the model unpacked, the paths, the figures and the shaders in one go
      // stopped the game for 80 ms.
      const frame = nextFrame; // in a hidden tab, where no frame comes, at once (src/pause.ts)
      const [gltf, data, dog] = await Promise.all([new GLTFLoader().loadAsync(URL_GLB), import('../data/villagers.json'), new GLTFLoader().loadAsync(URL_DOG).catch(() => null)]);
      fetched = true;
      await frame();
      this.data = (data.default ?? data) as unknown as VillagerPaths;
      this.set = buildVillagers(this.data);
      partyPeople.know(this.set);
      // Who was down or painted before the villagers were in (the server's welcome comes first): only real numbers stay.
      for (const id of [...this.downs.keys()]) if (id >= this.set.list.length) this.downs.delete(id);
      for (const id of [...this.paints.keys()]) if (id >= this.set.list.length) this.paints.delete(id);
      await frame();
      this.build(gltf, dog);
      this.hubLen = this.set.hubs.map(() => -1);
      this.hubDone = this.set.hubs.map(() => false);
      this.hubTried = this.set.hubs.map(() => -1e9);
      // Out of sight until their shaders are built: a frame is drawn before that now, and drawing them in it
      // (even none of them) made the game wait for the shader after all.
      const lods = [...this.kinds, ...this.fars.filter((k): k is Kind => !!k)];
      if (this.compile) for (const k of lods) k.mesh.visible = false;
      await frame();
      if (this.compile) {
        // Shown for the moment the shaders are gathered (nothing is drawn), then as they were.
        const was = this.group.visible;
        this.group.visible = true;
        for (const k of lods) k.mesh.visible = true;
        const done = this.compile(this.group);
        this.group.visible = was;
        for (const k of lods) k.mesh.visible = false;
        await done;
      }
      return true;
    } catch (e) {
      console.warn('villagers: not loaded', e);
      if (!fetched) (this.failedAt = performance.now()), (this.ready = null);
      return false;
    }
  }
  /** Every kind's clips sampled into the bone picture, and an instanced mesh per kind. */
  private build(gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] }, dog: { scene: THREE.Group; animations: THREE.AnimationClip[] } | null): void {
    const scene = gltf.scene;
    if (dog?.scene.getObjectByName('vil_dog')) {
      scene.getObjectByName('vil_dog')?.removeFromParent();
      scene.add(dog.scene);
      gltf.animations = [...gltf.animations.filter((c) => !c.name.startsWith('dog_')), ...dog.animations];
    }
    scene.updateMatrixWorld(true);
    const mixer = new THREE.AnimationMixer(scene);
    const rest: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }[] = [];
    scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) rest.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
    });
    const toRest = () => rest.forEach((r) => {
      r.o.position.copy(r.p);
      r.o.quaternion.copy(r.q);
      r.o.scale.copy(r.s);
    });
    const rows: Float32Array[] = [];
    let width = 0;
    const found: { mesh: THREE.SkinnedMesh; far: THREE.SkinnedMesh | null; clips: Map<string, Clip>; hold: Carrier | null }[] = [];
    for (const name of KINDS) {
      const root = scene.getObjectByName(`vil_${name}`);
      let mesh: THREE.SkinnedMesh | null = null;
      let far: THREE.SkinnedMesh | null = null;
      root?.traverse((o) => {
        if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return;
        if (o.name.endsWith('_far')) far = o as THREE.SkinnedMesh;
        else if (!mesh) mesh = o as THREE.SkinnedMesh;
      });
      if (!mesh) throw new Error(`villagers.glb: no vil_${name}`);
      const sk = mesh as THREE.SkinnedMesh;
      let dist: Record<string, number> = {};
      root?.traverse((o) => {
        if (typeof o.userData.clips === 'string') dist = JSON.parse(o.userData.clips) as Record<string, number>;
      });
      const bones = sk.skeleton.bones, more = heldBone(name);
      if (more && !bones.some((b) => b.name.endsWith(more))) bones.push(Object.assign(new THREE.Bone(), { name: `${name}_${more}` })), sk.skeleton.boneInverses.push(new THREE.Matrix4()); // what they carry has a bone of its own
      width = Math.max(width, bones.length * 3);
      const clips = new Map<string, Clip>();
      const joints = name === 'cyclist' ? [] : ['FootL', 'ToeL', 'FootR', 'ToeR'].map((n) => bones.findIndex((b) => b.name === `${name}_${n}`));
      const feet = joints.length && joints.every((i) => i >= 0) ? joints.map((i) => ({ bone: i, at: new THREE.Vector3().applyMatrix4(_m.copy(sk.skeleton.boneInverses[i]).invert()) })) : null;
      const sample = (clipName: string, duration: number, dist: number, to: (part: number) => void) => {
        // Steps 30 times a second, talking and waving 15, the slow standing ones 10.
        const fps = duration <= 2 ? 30 : BUSY.test(clipName) ? 15 : 10;
        const frames = Math.max(2, Math.round(duration * fps));
        const clip: Clip = { row: rows.length, frames, duration, dist };
        clips.set(clipName, clip);
        for (let f = 0; f < frames; f++) {
          to(f / frames);
          root!.updateMatrixWorld(true);
          const line = new Float32Array(bones.length * 12);
          bones.forEach((b, i) => {
            _m.copy(b.matrixWorld).multiply(sk.skeleton.boneInverses[i]).multiply(sk.bindMatrix);
            const e = _m.elements;
            line.set([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]], i * 12);
          });
          rows.push(line);
        }
        if (dist && feet) standStill(rows, clip, feet);
      };
      const own = new Map(gltf.animations.filter((c) => c.name.startsWith(`${name}_`)).map((c) => [c.name.slice(name.length + 1), c]));
      for (const [clipName, c] of own) {
        if (this.cheap() && /P[cj]$/.test(clipName)) continue; // for the photoreal figures' own pockets (pocketsOf)
        toRest();
        const action = mixer.clipAction(c);
        action.reset().play();
        sample(clipName, c.duration, dist[clipName] ?? 0, (part) => mixer.setTime(part * c.duration));
        action.stop();
      }
      // At 3 to 4 m/s (off from a shot with a child or a dog) neither fits: the jog pattered, the run floated. Half of each.
      const [jog, run] = [own.get('Jog'), own.get('Run')];
      if (jog && run) {
        toRest();
        const both = [jog, run].map((c) => mixer.clipAction(c).reset().play().setEffectiveWeight(0.5));
        sample('Trot', (jog.duration + run.duration) / 2, ((dist.Jog ?? 0) + (dist.Run ?? 0)) / 2, (part) => {
          both.forEach((a) => (a.time = part * a.getClip().duration));
          mixer.update(0);
        });
        both.forEach((a) => a.stop().setEffectiveWeight(1));
      }
      underUmbrella(rows, clips, bones, sk.skeleton.boneInverses, name);
      const hold = carrier(name, bones.map((b) => b.name), (b) => new THREE.Vector3().applyMatrix4(_m.copy(sk.skeleton.boneInverses[b]).invert()));
      carry(name, rows, clips, hold, this.cheap());
      found.push({ mesh: sk, far, clips, hold });
    }
    // Several frames to a line of the picture when there are many (the walks, the standing loops): WebGL 2 only
    // promises pictures 2048 high.
    const all = rows.length + LIMP_ROWS + HAND_ROWS + PARTY_ROWS + LAN_ROWS; // and a row for each limp one, for each whose hands are at work and for each who dances
    const wrap = Math.ceil(all / 2048);
    const lines = Math.ceil(all / wrap);
    const rowFloats = width * 4 * wrap;
    const out = new Uint16Array(rowFloats * lines);
    const place = (r: number) => Math.floor(r / wrap) * rowFloats + (r % wrap) * width * 4;
    rows.forEach((line, r) => {
      const at = place(r);
      for (let i = 0; i < line.length; i++) out[at + i] = THREE.DataUtils.toHalfFloat(line[i]);
    });
    this.boneTex = new THREE.DataTexture(out, width * wrap, lines, THREE.RGBAFormat, THREE.HalfFloatType);
    this.boneTex.minFilter = this.boneTex.magFilter = THREE.NearestFilter;
    this.boneTex.generateMipmaps = false;
    this.boneTex.needsUpdate = true;
    this.boneTex.onUpdate = (tex: THREE.Texture) => (tex.userData.up = true);
    this.frameOf = (row, bone, m) => {
      const f = (i: number) => THREE.DataUtils.fromHalfFloat(out[place(row) + bone * 12 + i]);
      return m.set(f(0), f(1), f(2), f(3), f(4), f(5), f(6), f(7), f(8), f(9), f(10), f(11), 0, 0, 0, 1);
    };
    this.holds = found.map((f, k) => {
      const { bones, boneInverses } = f.mesh.skeleton;
      const rest = (name: string) => {
        const i = bones.findIndex((b) => b.name === `${KINDS[k]}_${name}`);
        return i < 0 ? null : { bone: i, at: new THREE.Vector3().applyMatrix4(_m.copy(boneInverses[i]).invert()) };
      };
      if (k === DOG) {
        const neck = rest('Neck');
        return neck && { bone: neck.bone, at: COLLAR.clone() };
      }
      const [hand, arm] = [rest('HandR'), rest('LowerArmR')];
      if (hand && arm) hand.at.addScaledVector(arm.at.sub(hand.at).normalize(), -0.085); // in the palm
      return hand;
    });
    this.limp = new LimpCrowd({ tex: this.boneTex, at: place }, Array.from({ length: LIMP_ROWS }, (_, i) => rows.length + i), this.world, LIMP_FALLING);
    this.forHands = { lines: Array.from({ length: HAND_ROWS }, (_, i) => rows.length + LIMP_ROWS + i), party: Array.from({ length: PARTY_ROWS }, (_, i) => rows.length + LIMP_ROWS + HAND_ROWS + i), lan: Array.from({ length: LAN_ROWS }, (_, i) => rows.length + LIMP_ROWS + HAND_ROWS + PARTY_ROWS + i), sat: found.map((f) => f.clips.get('Sit')?.row ?? 0), at: place, skins: found.map((f) => f.mesh) };
    this.limpRigs = found.map((f, k) => (k === BIKE || k === DOG ? null : limpRig(f.mesh, `${KINDS[k]}_`, TALL[k])));
    const material = villagerMaterial(this.boneTex, this.palTex, wrap, width);
    this.crowdBase = {
      bones: this.boneTex, palette: this.palTex, wrap, rowW: width, vertPars: VERT_PARS,
      kinds: new Map(found.map((f, k) => [KINDS[k], { bones: f.mesh.skeleton.bones.map((b) => b.name), clips: f.clips, room: ALL[k], hold: f.hold }])),
    };
    const lod = (src: THREE.SkinnedMesh, k: number, clips: Map<string, Clip>, bones: THREE.Bone[], label: string): Kind => {
      const geo = new THREE.BufferGeometry(), own = src.geometry.attributes as Record<string, THREE.BufferAttribute>;
      for (const a of ['position', 'normal', 'uv', 'skinWeight']) if (own[a]) geo.setAttribute(a, own[a]);
      // Its hat, its scarf and its hair put right (world/villagerHead.ts); a dog has none of them.
      const head = k === DOG ? null : dressHead({ position: own.position.array as Float32Array, normal: own.normal.array as Float32Array, uv: own.uv.array as Float32Array, index: src.geometry.index!.array });
      if (head) {
        for (const [a, n] of [['position', 3], ['normal', 3], ['uv', 2]] as const) geo.setAttribute(a, new THREE.BufferAttribute(head[a], n));
        const w = own.skinWeight, few = new Uint8Array(head.from.length * 4);
        head.from.forEach((i, k) => few.set([0, 1, 2, 3].map((c) => Math.round(w.getComponent(i, c) * 255)), k * 4));
        geo.setAttribute('skinWeight', new THREE.BufferAttribute(few, 4, true));
      }
      const count = geo.attributes.position.count;
      geo.setAttribute('aUnder', new THREE.BufferAttribute(head?.under ?? new Int8Array(count * 4), 4, true));
      // Its points name their bones by the near figure's order (the bone picture's), whatever order its own skin has.
      const map = src.skeleton.bones.map((b) => Math.max(0, bones.findIndex((n) => n.name === b.name)));
      const ids = new Uint16Array(count * 4);
      for (let i = 0; i < count; i++) for (let c = 0; c < 4; c++) ids[i * 4 + c] = map[own.skinIndex.getComponent(head ? head.from[i] : i, c)] ?? 0;
      const { hold } = found[k];
      if (hold) intoHand(KINDS[k], hold, geo.attributes.position, geo.attributes.normal, geo.attributes.uv, ids, true);
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
      geo.setIndex(head ? new THREE.BufferAttribute(head.index, 1) : src.geometry.index);
      const { position, normal, uv, skinIndex, skinWeight } = geo.attributes;
      if (k === MAN) shoulderBag({ position, normal, what: uv, joint: skinIndex, weight: skinWeight }, geo.index!, bones.map((b) => b.name.slice(KINDS[k].length + 1)));
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(ALL[k] * 4), 4).setUsage(THREE.DynamicDrawUsage);
      const look = new THREE.InstancedBufferAttribute(new Float32Array(ALL[k] * 4), 4).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aAnim', anim);
      geo.setAttribute('aLook', look);
      // Its bounds hold any pose (a bike is long): a ball round the figure, made bigger.
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), k === BIKE ? 1.5 : 1.3);
      const mesh = new THREE.InstancedMesh(geo, material, ALL[k]);
      mesh.count = 0;
      mesh.castShadow = false; // a patch on the ground instead
      mesh.receiveShadow = true;
      mesh.userData.ignoreRay = true;
      mesh.userData.noAO = true;
      mesh.raycast = () => {};
      mesh.name = `villagers-${KINDS[k]}${label}`;
      this.group.add(mesh);
      return { mesh, clips, anim, look, ways: [...clips.keys()].filter((n) => /^(Walk|Stroll)\d?(P[kcj])?$/.test(n)) };
    };
    found.forEach(({ mesh: src, far, clips }, k) => {
      this.kinds[k] = lod(src, k, clips, src.skeleton.bones, '');
      this.fars[k] = far ? lod(far, k, clips, src.skeleton.bones, '-far') : null;
    });
  }

  /** The people near the eye, fetched once the villagers have been out for a while (`CROWD_AFTER`), and shown when their shaders are built. */
  private async bringCrowd(kit = false): Promise<void> {
    if (!this.crowdBase || !this.renderer) return;
    try {
      const base = this.crowdBase;
      const [{ loadCrowd, URL_KIT }, dogs] = await Promise.all([import('./crowd'), kit ? null : import('./dogCoat').then((m) => m.loadDogs(base)).catch(() => null)]);
      const got = await loadCrowd(base, this.renderer, kit ? URL_KIT : undefined);
      if (!got) return;
      if (dogs) {
        got.group.add(...dogs.group.children);
        got.looks.set('dog', dogs.looks);
      }
      this.group.add(got.group);
      if (this.compile) {
        // Shown for the moment the shaders are gathered (nothing is drawn), as `load` does.
        const all = got.group.children;
        for (const m of all) m.visible = true;
        const done = this.compile(got.group);
        for (const m of all) m.visible = false;
        await done;
      }
      const looks = KINDS.map((k) => got.looks.get(k) ?? []);
      if (kit) this.kits = looks;
      else this.crowd = looks;
    } catch (e) {
      console.warn('villagers: the people near by not loaded', e);
    }
  }

  /** The hands of the Christmas market's people and what is in them; not on a phone, where the market has no people. */
  private async bringMarket(): Promise<void> {
    const f = this.forHands;
    if (!f || !this.boneTex || !this.set) return;
    try {
      const { MarketPeople } = await import('./marketPeople');
      const got = new MarketPeople(this.set, { tex: this.boneTex, at: f.at }, f.lines, f.skins, KINDS, TALL);
      const { mesh } = got.pool;
      this.group.add(mesh);
      if (this.compile) {
        mesh.visible = true; // for the moment its shader is gathered, as `load` does
        const done = this.compile(mesh);
        mesh.visible = false;
        await done;
      }
      this.market = got;
    } catch (e) {
      console.warn('villagers: the market not loaded', e);
    }
  }

  /** The movement of a party's guests (world/dances.ts), for whom one starts near. */
  private async bringParty(): Promise<void> {
    const f = this.forHands;
    if (!f || !this.boneTex) return;
    try {
      const [{ PartyCrowd }, { Dances }] = await Promise.all([import('./partyCrowd'), import('./dances')]);
      this.party = new PartyCrowd(await Dances.load(), { tex: this.boneTex, at: f.at }, f.party, f.sat, f.skins, KINDS, TALL);
    } catch (e) {
      console.warn('villagers: the dancing not loaded', e);
    }
  }

  /** What somebody needs who has such figures dance (world/danceCrowd.ts, `Extra.own`); null: the people aren't in yet. */
  forDances(): ConstructorParameters<typeof import('./danceCrowd').DanceCrowd> | null {
    const f = this.forHands;
    return f && this.boneTex && [{ tex: this.boneTex, at: f.at }, f.party, f.skins, KINDS, TALL];
  }

  /** What those at the LAN party need for their hands (world/lanCrowd.ts); null: the people aren't in yet. */
  forLan(): { picture: BonePicture; lines: readonly number[]; skins: readonly Pick<THREE.SkinnedMesh, 'skeleton' | 'bindMatrix'>[]; names: readonly string[]; tall: readonly number[] } | null {
    const f = this.forHands;
    return f && this.boneTex && { picture: { tex: this.boneTex, at: f.at }, lines: f.lan, skins: f.skins, names: KINDS, tall: TALL };
  }

  /** Everyone up and about within `r` m of `at`, each the same object from frame to frame: where they tread (world/treaders.ts). */
  treading(at: { x: number; z: number }, r: number, by: (who: object, x: number, y: number, z: number) => void): void {
    if (this.shown <= 0) return;
    for (const v of this.order) {
      if (v.fade < 0.5 || v.away || v.downAt >= 0 || v.sit || Math.abs(v.x - at.x) > r || Math.abs(v.z - at.z) > r) continue;
      by(v, v.x, v.y, v.z);
    }
  }

  /** What the traffic stops for: villagers on a carriageway (crossing, cycling on the road). */
  obstacles(): Obstacle[] {
    const out: Obstacle[] = [];
    if (this.shown <= 0) return out;
    for (const v of this.order) {
      if (v.fade < 0.5 || v.away || v.downAt >= 0 || !v.road) continue;
      out.push({ x: v.x, z: v.z, r: v.kind === BIKE ? 0.6 : 0.35 });
    }
    return out;
  }
  /** The figures someone else moves, asked for each frame they are drawn (world/footballLife.ts, world/carJack.ts). */
  addExtras(fn: () => readonly Extra[]): void {
    this.extras.push(fn);
  }

  /** A short fright from (x, y, z), as a villager's of `kind`. */
  shout(x: number, y: number, z: number, kind: number): void {
    cry(x, y, z, kind, true);
  }

  /**
   * A palette row for such a figure: a villager's colours as `dress` picks them, with these slots set (2 top, 3
   * bottoms, 4 shoes, 5 and 6 its things, 7 a child's lower legs; tools/villagers.py), and its extras (`flags`, or
   * picked as a villager's when left out); null when the model isn't in yet or no row is free. Give it back with `freeRow`.
   */
  dressRow(kind: number, cols: Record<number, string>, flags?: number): { pal: number; flags: number } | null {
    if (!this.boneTex) return null;
    const pal = this.palFree.pop();
    if (pal === undefined) return null;
    const v = { kind, pal, flags: 0 } as V;
    this.dress(v, cols, flags);
    return { pal, flags: v.flags };
  }

  freeRow(pal: number): void {
    if (!this.palFree.includes(pal)) this.palFree.push(pal);
  }

  /** What a figure of `kind` that stands or sits does when `clip` is over (`family` itself if it wasn't doing so). */
  next(kind: number, family: 'Idle' | 'Sit', clip: string): string {
    const k = this.kinds[kind];
    return k && clip.startsWith(family) ? after(k, family, clip) : family;
  }

  /** A clip's length (s) and the metres a loop of it covers (0 for one that stays put), or null without it. */
  clipOf(kind: number, clip: string): { duration: number; dist: number } | null {
    const c = this.kinds[kind]?.clips.get(clip);
    return c ? { duration: c.duration, dist: c.dist } : null;
  }


  /** Each villager now, for checks: its number, kind, where, what it does, its clip, whether it can be hit, how far it is from its place on the clock. */
  states(): { id: number; kind: string; what: string; x: number; y: number; z: number; mode: Mode; clip: string; fade: number; flags: number; canHit: boolean; off: number }[] {
    const T = this.now;
    return this.order.map((v) => {
      villagerPose(this.set!, v.id, T, _p);
      partyPeople.place(v.id, _p);
      return {
        id: v.id, kind: KINDS[v.kind], what: v.def.what, x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2), mode: this.modeOf(v), clip: v.clip, fade: +v.fade.toFixed(2),
        flags: v.flags, canHit: this.canHit(v), off: +Math.hypot(_p.x - v.x, _p.z - v.z).toFixed(2), // `off`: how far from where the shared clock has it (m)
      };
    });
  }

  private modeOf(v: V): Mode {
    if (v.away || v.downAt >= 0) return 'down';
    if (v.sit) return 'sit';
    if (v.kind === BIKE) return 'ride';
    if (v.def.role === 'follow') return 'follow';
    if (v.def.role === 'hub') return 'hub';
    return v.speed > 0.1 ? (v.road ? 'cross' : 'walk') : 'stand';
  }

  /**
   * Each person on foot with the right hand free, for world/sintmaarten.ts's paper lanterns: not a dog, a cyclist or
   * someone with a stick, not sitting, jogging, walking a dog or under an umbrella. Its number (the same on every
   * page), where its feet are, which way it faces, how tall it is (m), how far it has faded in (0 to 1), its speed.
   */
  eachHand(fn: (id: number, x: number, y: number, z: number, yaw: number, tall: number, fade: number, speed: number) => void): void {
    if (this.shown <= 0) return;
    for (const v of this.order) {
      if ((v.kind !== MAN && v.kind !== WOMAN && v.kind !== TEEN && v.kind !== CHILD) || v.sit || v.pk || v.def.jog || v.def.lead || v.flags & UMB || v.away || v.downAt >= 0) continue;
      fn(v.id, v.x, v.y, v.z, v.yaw, TALL[v.kind] * v.scale, Math.min(v.fade, this.shown), v.speed);
    }
  }

  /** Each one walking or cycling as drawn now, the feet at y: what they kick aside (world/looseMovers.ts). */
  eachOnFoot(fn: (id: number, x: number, y: number, z: number) => void): void {
    if (this.shown <= 0) return;
    for (const v of this.order) if (v.drawn && v.speed > 0.1 && !v.sit && !v.away && v.downAt < 0) fn(v.id, v.x, v.y, v.z);
  }

  // ---------------------------------------------------------------- shot, or painted
  /**
   * Whether this one can be hit now: a grown-up or a teen without a child, drawn and standing, not where nobody
   * shoots. As the server decides it (shared/villagers.mjs villagerHittable): for someone standing about on a busy
   * place the place's own middle counts too, so the page never shows a fall the server would refuse.
   */
  private canHit(v: V): boolean {
    if (v.party || (v.def.role === 'hub' && noShoot(v.def.cx, v.def.cz))) return false;
    return v.def.shootable && v.drawn && v.fade > 0.6 && this.shown > 0.6 && v.downAt < 0 && !v.away && !this.downs.has(v.id) && !noShoot(v.x, v.z);
  }

  /** How high its body stands (m) and how wide round (m), for a shot. */
  private body(v: V): [number, number] {
    return [(v.sit ? 1.25 : TALL[v.kind]) * v.scale, v.kind === BIKE ? 0.4 : 0.3];
  }

  /**
   * The villager a shot meets first: from `from` along `dir` (length 1), no farther than `max` metres. Its
   * number, where it is struck and how far off; null for none. A child, a dog and the others no shot may hit
   * let it through.
   */
  rayHit(from: THREE.Vector3, dir: THREE.Vector3, max: number): { id: number; point: THREE.Vector3; dist: number } | null {
    const a = dir.x * dir.x + dir.z * dir.z;
    if (a < 1e-9 || this.shown <= 0) return null;
    let best = max;
    let who = -1;
    for (const v of this.order) {
      if (v.dist > max + 2 || !this.canHit(v)) continue;
      const [tall, r] = this.body(v);
      const ox = from.x - v.x;
      const oz = from.z - v.z;
      const b = 2 * (ox * dir.x + oz * dir.z);
      const disc = b * b - 4 * a * (ox * ox + oz * oz - r * r);
      if (disc < 0) continue;
      const root = Math.sqrt(disc);
      let t = (-b - root) / (2 * a);
      const out = (-b + root) / (2 * a);
      if (out < 0) continue;
      t = Math.max(0, t);
      let y = from.y + dir.y * t;
      if (y > v.y + tall && dir.y < 0) {
        // Over its head on the way in: down through the top, if still above it.
        t = (v.y + tall - from.y) / dir.y;
        if (t > out) continue;
        y = v.y + tall;
      }
      if (y < v.y || y > v.y + tall || t >= best) continue;
      best = t;
      who = v.id;
    }
    return who < 0 ? null : { id: who, point: from.clone().addScaledVector(dir, best), dist: best };
  }

  /** Those a blast at `at` catches: within `radius` of it. */
  near(at: THREE.Vector3, radius: number): number[] {
    const out: number[] = [];
    for (const v of this.order) {
      if (!this.canHit(v) || Math.hypot(v.x - at.x, v.z - at.z) > radius || at.y < v.y - radius || at.y > v.y + 1.8 + radius) continue;
      out.push(v.id);
    }
    return out;
  }

  /** Whether any of a café's people (shared/villagers.mjs, `cafe`: its number) is out and shown now: its murmur (world/cafeSounds.ts). */
  cafeIn(cafe: number): boolean {
    for (const v of this.order) if (v.def.what === 'cafe' && v.def.cafe === cafe && v.fade > 0 && !v.away && v.downAt < 0) return true;
    return false;
  }

  /**
   * The nearest one shown within `radius` m of (x, z) that `ok` lets through, at eye height: someone your figure looks
   * at now and then (main.ts, net/swat.ts NOTICE).
   */
  nearestEyes(x: number, z: number, radius: number, ok: (px: number, pz: number) => boolean, out: THREE.Vector3): THREE.Vector3 | null {
    if (this.shown < 0.5) return null;
    let best = radius;
    let found: V | null = null;
    for (const v of this.order) {
      if (!v.drawn || v.fade < 0.5 || v.away || v.downAt >= 0) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < best && ok(v.x, v.z)) (best = d), (found = v);
    }
    return found ? out.set(found.x, found.y + (found.sit ? 1.25 : TALL[found.kind]) * found.scale * 0.93, found.z) : null;
  }

  /** Where villager `id` stands (its feet), or null when it isn't near. */
  where(id: number): THREE.Vector3 | null {
    const v = this.active.get(id);
    return v ? new THREE.Vector3(v.x, v.y, v.z) : null;
  }

  /** Your shot or blast hit villager `id` (`from`: where it came from): true if it could be hit, and then it falls. */
  hit(id: number, from?: { x: number; z: number; power?: number }): boolean {
    const v = this.active.get(id);
    if (!v || !this.canHit(v)) return false;
    this.down(id, VILLAGER_DOWN_S, from);
    return true;
  }

  /** Villager `id` is down (someone hit it, or it was down when you joined: then `quiet`), back in `seconds`. */
  down(id: number, seconds: number, from?: { x: number; z: number; power?: number }, quiet = false): void {
    if (!Number.isInteger(id) || id < 0 || id >= (this.set ? this.set.list.length : MOST) || !(seconds > 0)) return;
    this.downs.set(id, this.now + Math.min(seconds, 600));
    const v = this.active.get(id);
    if (!v || v.away || v.downAt >= 0) return;
    if (quiet || v.fade <= 0) {
      v.away = true;
      v.fade = 0;
      return;
    }
    v.downAt = this.clock;
    v.fright = null;
    v.backAt = -1;
    // It tips away from where the shot came from (backwards when that isn't known).
    let fx = from ? v.x - from.x : -Math.sin(v.yaw);
    let fz = from ? v.z - from.z : -Math.cos(v.yaw);
    const L = Math.hypot(fx, fz) || 1;
    fx /= L;
    fz /= L;
    v.fallX = fx;
    v.fallZ = fz;
    const rig = this.limpRigs[v.kind];
    if (rig && v.drawn && !this.cheap()) {
      const power = from?.power ?? 1.8;
      _m.compose(_v.set(v.x, v.y, v.z), _q.setFromAxisAngle(UP, v.yaw), _s.setScalar(v.scale));
      v.limp = this.limp?.fall(rig, v.rowA, v.rowB, v.rowMix, _m, v.yaw, v.sit ? 0 : Math.min(3, v.speed), fx * power, fz * power) ?? null;
    }
    v.once = '';
    cry(v.x, v.y, v.z, v.kind, false);
  }

  /** No longer limp: its row of the bones' picture is free again. */
  private stand(v: V): void {
    if (v.limp) this.limp?.release(v.limp);
    v.limp = null;
  }

  /** Those down when you join: [number, ms until it is back] each. */
  setDown(list: unknown): void {
    this.downs.clear();
    for (const v of this.order) {
      if (v.away) v.placed = false;
      v.away = false;
      this.stand(v);
      v.downAt = -1;
    }
    if (!Array.isArray(list)) return;
    for (const e of list.slice(0, 600)) if (Array.isArray(e) && typeof e[1] === 'number') this.down(Number(e[0]), e[1] / 1000, undefined, true);
  }

  /**
   * A bang at (x, z): a shot from gun `what`, an explosion ('blast') or a bullet striking there ('impact'). Those near
   * run off or duck, those further off look up (world/fright.ts); the nearest two or three cry out.
   */
  alarm(x: number, z: number, what: string): void {
    let cries = 0;
    for (const v of this.order) {
      if (v.away || v.downAt >= 0 || v.kind === BIKE || v.fade < 0.5) continue;
      const d = v.def;
      const led = d.leader >= 0;
      const lead = led ? this.set!.list[d.leader] : d;
      const alone = v.kind === CHILD && !led;
      const with3 = lead.guards || lead.lead || v.kind === DOG || v.kind === CHILD;
      _h.id = led ? d.leader : v.id;
      _h.x = v.x;
      _h.z = v.z;
      _h.can = sellsAt(d) >= 0 ? 'duck' : alone || d.what === 'cafe' || noShoot(v.x, v.z) ? 'look' : with3 || v.sit || v.kind === ELDER ? 'run' : 'all';
      _h.pace = v.kind === ELDER ? HURRY : with3 ? 3.2 : 4.2 + lot(_h.id, 7);
      const was = v.fright;
      v.fright = hear(_h, was, what, x, z, this.clock);
      if (!v.fright || v.fright === was || v.fright.way === 'look') continue;
      v.once = '';
      if (v.sit && v.fright.way === 'run') {
        // Up off the seat first, forwards, and not off over its back.
        const f = v.fright;
        const sx = Math.sin(v.yaw);
        const sz = Math.cos(v.yaw);
        f.up = RISE_S;
        if (f.dx * sx + f.dz * sz < 0.35) {
          const L = Math.hypot(sx + f.dx * 0.6, sz + f.dz * 0.6) || 1;
          f.dx = (sx + f.dx * 0.6) / L;
          f.dz = (sz + f.dz * 0.6) / L;
        }
      }
      if (cries < 3 && v.kind !== CHILD && v.kind !== DOG && this.clock - v.cried > 9 && lot(v.id, Math.floor(this.clock)) < 0.5) {
        cries++;
        v.cried = this.clock;
        const { x: cx, y: cy, z: cz, kind } = v;
        setTimeout(() => cry(cx, cy, cz, kind, true), (v.fright.at - this.clock) * 1000);
      }
    }
  }

  /** How far villager `id` is from where the shared clock, and so the server, has it (m); 0 when it isn't about. */
  strayed(id: number): number {
    const v = this.active.get(id);
    if (!v || !this.set) return 0;
    villagerPose(this.set, id, this.now, _p);
    partyPeople.place(id, _p);
    return Math.hypot(_p.x - v.x, _p.z - v.z);
  }

  /** Whether your paint may land on villager `id` (the same ones a shot may hit). */
  canPaint(id: number): boolean {
    const v = this.active.get(id);
    return !!v && this.canHit(v);
  }

  /** Paint of `color` (#rrggbb) on villager `id`'s clothes for `seconds`; with `fright` it jumps and stops a moment. */
  splat(id: number, color: string, seconds: number, fright = true): void {
    if (!Number.isInteger(id) || id < 0 || id >= (this.set ? this.set.list.length : MOST) || !(seconds > 0) || !/^#[0-9a-f]{6}$/i.test(color)) return;
    this.paints.set(id, { until: this.now + Math.min(seconds, 600), color });
    const v = this.active.get(id);
    if (!v) return;
    this.paintOn(v, color);
    if (!fright || v.away || v.downAt >= 0) return;
    v.hopAt = this.clock;
    v.holdUntil = this.clock + 1.3;
    cry(v.x, v.y, v.z, v.kind, true);
  }

  /** Those with paint on them when you join: [number, colour, ms left] each. */
  setPaint(list: unknown): void {
    for (const v of this.order) this.paintOff(v);
    this.paints.clear();
    if (!Array.isArray(list)) return;
    for (const e of list.slice(0, 600)) if (Array.isArray(e) && typeof e[1] === 'string' && typeof e[2] === 'number') this.splat(Number(e[0]), e[1], e[2] / 1000, false);
  }

  /** The paint goes onto its top (slot 2 of its colours). */
  private paintOn(v: V, color: string): void {
    const o = (v.pal * 16 + 2) * 4;
    if (!v.topWas) v.topWas = [this.palData[o], this.palData[o + 1], this.palData[o + 2]];
    putSRGB(this.palData, o, color);
    this.palTex.needsUpdate = true;
  }

  private paintOff(v: V): void {
    if (!v.topWas) return;
    const o = (v.pal * 16 + 2) * 4;
    [this.palData[o], this.palData[o + 1], this.palData[o + 2]] = v.topWas;
    v.topWas = null;
    this.palTex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- who is near
  // ---------------------------------------------------------------- the population
  private ground(x: number, z: number, hint: number | null): number {
    const bare = this.world.groundAt(x, z, -1e4, 0).y;
    return this.world.groundAt(x, z, (hint ?? bare) + 0.6, 0).y;
  }

  /**
   * The floor under a figure; a sitter's where its shins come down, 30 cm in front of the seat (further out it can be
   * off the café's raised floor). The seat is solid and within the 60 cm a step reaches: looked up on the seat itself,
   * a bench was the floor and the Sit clip sat them a bench higher (Yoshi, 18 Dec 2026: "these people are sitting weird").
   */
  private floor(x: number, z: number, yaw: number, sit: boolean): number {
    return sit ? this.ground(x + Math.sin(yaw) * 0.3, z + Math.cos(yaw) * 0.3, null) : this.ground(x, z, null);
  }

  /** Benches already checked for the side they are sat on (seat → turned round). */
  private seatWay = new Map<number, boolean>();

  /**
   * tools/villager_paths.py faces a stone bench away from a back it doesn't have, and on the church square that put
   * four sitters facing a planter wall a hand's width from their knees. A bench is sat on the other way round, once
   * and for good, when the side it is faced to is blocked within 60 cm and the other side is open. Checked once the
   * bench itself is in (solid); the café's chairs face their tables.
   */
  private turnSeat(def: VillagerDef, p: VillagerPose): void {
    const seat = this.set!.seats[def.seat];
    if (!seat || seat[4] || this.seatWay.has(def.seat)) return;
    const d = def as VillagerDef & { face: number };
    const [x, z] = seat;
    const bare = this.world.groundAt(x, z, -1e4, 0).y;
    const top = (dx: number, dz: number) => this.world.groundAt(x + dx, z + dz, bare + 0.6, 0).y - bare;
    if (top(0, 0) < 0.2) return; // the bench isn't in yet
    const fx = Math.sin(d.face) * 0.6;
    const fz = Math.cos(d.face) * 0.6;
    const turn = top(fx, fz) > 0.25 && top(-fx, -fz) < 0.15;
    this.seatWay.set(def.seat, turn);
    if (!turn) return;
    d.face += Math.PI;
    seat[2] = d.face;
    p.yaw = d.face;
  }

  /** Whether one of them sits at (x, z), or is up from there to dance: a player finds that seat taken (toys/rest.ts). */
  satAt(x: number, z: number): boolean {
    if (partyPeople.keeps(x, z)) return true;
    for (const v of this.active.values()) if (v.sit && !v.away && Math.hypot(v.x - x, v.z - z) < 0.42) return true;
    return false;
  }

  /** Whether a player sits at (x, z) (main.ts): nobody comes to sit there then. */
  seatBusy: (x: number, z: number) => boolean = () => false;

  /** A spot free for a body: nothing in the way from the knees to the head. */
  private free(x: number, z: number, y: number): boolean {
    return this.world.boxFree(x, z, 0, 0.25, 0.25, y + 0.35, y + 1.6);
  }

  private make(def: VillagerDef, p: VillagerPose): V | null {
    const pal = this.palFree.pop();
    if (pal === undefined) return null;
    if (p.sit) this.turnSeat(def, p);
    const r = dice(def.seed + 1);
    const kind = def.kind;
    const v: V = {
      id: def.id, def, kind, x: p.x, y: 0, z: p.z, yaw: p.yaw, scale: kind === DOG ? 0.72 + r() * 0.36 : kind === CHILD ? 0.9 + r() * 0.18 : 0.95 + r() * 0.1, ground: 0, gx: p.x, gz: p.z,
      speed: p.speed, sit: p.sit, talk: p.talk, road: p.road, placed: false, still: 0, groundAt: this.clock + (def.id % 20) * 0.1,
      clip: kind === BIKE ? 'Ride' : p.sit ? 'Sit' : 'Idle', time: r() * START_S, from: '', fromTime: 0, fromGo: 0, blend: 1, once: '', onceEnd: 0, fade: 0, pal, flags: 0, waved: -1e9,
      holdUntil: 0, avoid: 0, roomX: 0, roomZ: 0, dodgeUntil: 0, dodgeX: 0, dodgeZ: 0, downAt: -1, fallX: 0, fallZ: 1, limp: null, rowA: 0, rowB: 0, rowMix: 0, away: false, fright: null, backAt: -1, cried: -1e9, hopAt: -1e9, topWas: null, stop: 0, since: 0, party: null, glad: 0, drawn: false, dist: 0, pk: false,
    };
    const stall = sellsAt(def);
    this.dress(v, def.cook ? COOK : SELLERS[stall]);
    if (def.jog) v.flags &= ~(BAG | SCARF | UMB);
    if (def.lead || (p.sit && (kind === MAN || kind === TEEN))) v.flags &= ~BAG; // on their back it would be in the bench's
    if (def.what === 'cafe') {
      // Indoors nothing in hand, and the coat hangs on the rack: near by a shirt, a jumper or a skirt (the looks of
      // tools/crowd.py in their order), an elder in a suit; a cook in a shirt.
      v.flags &= ~(BAG | UMB | SCARF | HAT);
      if (kind === MAN || kind === WOMAN) this.lookOf[pal] = def.cook ? 1 : 1 + (this.lookOf[pal] % 2);
      if (kind === ELDER) this.lookOf[pal] = 0;
    }
    if (def.what === 'market') {
      // Dressed for the cold, both hands free: near by the men and the women in a jacket, a seller in a jumper (an elder has a
      // jacket, a child too), and most with a scarf, a hat or both.
      v.flags &= ~(kind === ELDER ? UMB : BAG | UMB);
      if (stall >= 0 || r() < 0.75) v.flags |= SCARF;
      if (stall >= 0 || r() < 0.6) v.flags |= HAT;
      if (stall === 2) v.flags |= BEARD;
      this.lookOf[pal] = kind === ELDER || kind === CHILD ? 1 : stall < 0 ? 0 : kind === MAN ? 2 : 1;
    }
    // Some walk with their hands in their pockets (not with a handbag, a lead or a child to hold).
    v.pk = def.what !== 'market' && (kind === MAN || kind === WOMAN || kind === TEEN) && !def.jog && !def.lead && !def.guards && !(kind === WOMAN && v.flags & BAG) && r() < 0.4;
    v.ground = this.floor(p.x, p.z, p.yaw, p.sit);
    v.y = p.sit ? v.ground + ((this.set!.seats[def.seat]?.[3] ?? 0.45) - 0.45) : v.ground;
    const paint = this.paints.get(def.id);
    if (paint) this.paintOn(v, paint.color);
    this.active.set(def.id, v);
    return v;
  }

  private remove(v: V): void {
    this.stand(v);
    v.topWas = null;
    this.palFree.push(v.pal);
    this.active.delete(v.id);
  }

  private reach(): number {
    return REACH[this.cheap() ? 1 : 0];
  }

  private get raining(): boolean {
    return mood.wet > 0.35;
  }

  /**
   * Whether this villager is out now: fewer at night, few in the rain (those who can hold an umbrella, and
   * cyclists), fewer on a phone or on Low. Those with the lowest `rank` stay, so every page drops the same ones.
   */
  private out(d: VillagerDef): boolean {
    const night = mood.night > 0.5;
    const rain = this.raining;
    if (d.what === 'market') {
      // While it stands, at night too: a few on Low, none on a phone; in the rain the sellers, and who has an umbrella.
      const m = MARKET_PEOPLE[d.market!], lead = m.with ? MARKET_PEOPLE[d.market! - m.with] : m;
      return stands.on && !phone && (!this.cheap() || !!lead.few) && (!rain || !!lead.wet);
    }
    let share = (this.cheap() ? CHEAP_SHARE : 1) * (1 - 0.7 * mood.night) * (1 - 0.8 * Math.min(1, mood.wet / 0.6));
    switch (d.what) {
      case 'elder': if (rain) return false; share *= night ? 0.3 : 1; break;
      case 'teen': share *= night ? 0.67 : 1; break;
      case 'jog': case 'dog': if (rain) return false; break;
      case 'family': case 'sit': if (rain || night) return false; break;
      case 'chat': if (rain) return false; share *= night ? 0.25 : 1; break;
      case 'hub': if (rain || (d.kind === CHILD && mood.night > 0.3)) return false; break;
      default: break;
    }
    return d.rank < share;
  }

  /** Whether (x, z) is in view and nearer than `d`. */
  private seen(x: number, z: number, eye: THREE.Vector3, look: THREE.Vector3, d: number): boolean {
    const dx = x - eye.x;
    const dz = z - eye.z;
    const L = Math.hypot(dx, dz);
    if (L > d) return false;
    if (L < 4) return true;
    const fl = Math.hypot(look.x, look.z) || 1;
    return (dx * look.x + dz * look.z) / (L * fl) > 0.55;
  }

  /**
   * A busy place near: the spots on its paving that are free in this page's world (blocks with a material: not a
   * lawn, not a garden; not on top of something), looked for again until the world round it is in.
   */
  private hubSpots(eye: THREE.Vector3): void {
    const set = this.set!;
    set.hubs.forEach(([hx, hz, r], h) => {
      if (this.hubDone[h] || this.clock - this.hubTried[h] < 30 || Math.hypot(hx - eye.x, hz - eye.z) > this.reach() + r) return;
      this.hubTried[h] = this.clock;
      const flat = this.data!.hubspots?.[h] ?? [];
      const out: number[] = [];
      for (let i = 0; i < flat.length; i += 2) {
        const x = flat[i];
        const z = flat[i + 1];
        const bare = this.world.groundAt(x, z, -1e4, 0).y;
        const g = this.world.groundAt(x, z, bare + 0.6, 0);
        if (!g.mat || g.mat === 'forest' || g.y - bare > 0.5 || !this.free(x, z, g.y)) continue;
        if (marketNow() && (inMarket(x, z, 0.5) || behindMarket(x, z))) continue; // the Christmas market may be built after this
        out.push(x, z);
      }
      if (out.length >= 24) this.hubDone[h] = true;
      if (out.length === this.hubLen[h]) return;
      this.hubLen[h] = out.length;
      rebuildHub(set, h, out);
    });
  }

  /** Something came to stand on a busy place: its free spots are looked for again. */
  lookAgain(): void {
    this.hubDone.fill(false);
    this.hubTried.fill(-Infinity);
  }

  /** Who is near enough to draw: those in reach come in, nearest first. */
  private scan(eye: THREE.Vector3): void {
    const set = this.set!;
    const T = this.now;
    const R = this.reach();
    this.hubSpots(eye);
    // Back again: one nobody has near.
    for (const [id, until] of this.downs) if (T >= until && !this.active.has(id)) this.downs.delete(id);
    for (const [id, p] of this.paints) {
      if (T < p.until) continue;
      this.paints.delete(id);
      const v = this.active.get(id);
      if (v) this.paintOff(v);
    }
    if (this.want) {
      for (const d of set.list) {
        if (d.gone || this.active.has(d.id) || this.downs.has(d.id) || !this.out(d)) continue;
        if (d.kind === DOG && this.downs.has(d.leader)) continue;
        if (Math.hypot(d.cx - eye.x, d.cz - eye.z) > R + d.r) continue;
        villagerPose(set, d.id, T, _p);
        partyPeople.place(d.id, _p);
        if (!_p.here || Math.hypot(_p.x - eye.x, _p.z - eye.z) > R) continue;
        if (_p.sit && this.seatBusy(_p.x, _p.z)) continue;
        if (!this.make(d, _p)) break;
      }
    }
    this.order = [...this.active.values()].sort((a, b) => a.dist - b.dist);
  }

  // ---------------------------------------------------------------- every frame
  /**
   * Every frame. `eye`: the camera, `look`: where it looks; `me`: the player on foot (or null in a car or on a
   * horse); `cars`: the moving cars near (the traffic and anyone driving).
   */
  update(dt: number, eye: THREE.Vector3, look: THREE.Vector3, me: Me | null, cars: CarNear[]): void {
    this.shown = Math.max(0, Math.min(1, this.shown + (this.want ? dt : -dt) / FADE));
    if (!this.want && this.shown <= 0) {
      if (this.active.size) {
        for (const v of [...this.active.values()]) this.remove(v);
        this.order = [];
      }
      this.group.visible = false;
      return;
    }
    if (!this.set || !this.boneTex) return;
    this.group.visible = true;
    this.clock += dt;
    this.pictures++;
    this.me = me;
    this.frame = dt;
    this.carSpeeds(cars, dt);
    if (this.clock > this.scanAt) {
      this.scanAt = this.clock + 0.4;
      this.scan(eye);
    }
    const T = this.now;
    // How long since the last frame on the shared clock: a villager keeps up with it however slowly the frames
    // come (the game's own `dt` is capped), up to a second.
    const real = Math.max(dt, Math.min(1, T - this.lastT));
    this.lastT = T;
    const near = this.cheap() ? 30 : 45;
    let gone = false;
    this.makeRoom(real);
    partyPeople.step(eye.x, eye.z);
    for (const v of this.order) {
      villagerPose(this.set, v.id, T, _p);
      v.party = partyPeople.place(v.id, _p);
      v.dist = Math.hypot(v.x - eye.x, v.z - eye.z);
      this.step(v, _p, dt, real, T, eye, look, me, cars, v.dist < near);
      if (!this.active.has(v.id)) gone = true;
    }
    if (gone) this.order = this.order.filter((v) => this.active.has(v.id));
    this.draw(eye, me);
  }

  private dress(v: V, set?: Record<number, string>, flags?: number): void {
    // A villager's own dice, so it wears the same on every page; a figure dressed for someone else throws any.
    rnd = v.def ? dice(v.def.seed) : Math.random;
    try {
      this.dress1(v, set, flags);
    } finally {
      rnd = Math.random;
    }
  }

  /** Its colours and extras: written into its row of the palette (`set`, `flags`: a figure dressed for someone else). */
  private dress1(v: V, set?: Record<number, string>, flags?: number): void {
    const k = v.kind;
    const cols: string[] = new Array(16).fill('#808080');
    const skin = pickW(SKINS, SKIN_W);
    cols[0] = skin;
    cols[1] = k === ELDER ? pick(GREYS) : pick(HAIRS);
    // Fair or red hair doesn't go with a brown skin: a dark one in its place (no dice, so the rest stays as it was).
    const tone = SKINS.indexOf(skin);
    if (k !== ELDER && tone > 3) cols[1] = HAIRS[tone % 3];
    cols[2] = pickW(TOPS, TOP_W);
    cols[3] = pickW(BOTTOMS, BOTTOM_W);
    // A dark top over dark trousers reads as one black shape: throw again for the trousers, twice at most.
    for (let i = 0; i < 2 && dark(cols[2]) && dark(cols[3]); i++) cols[3] = pickW(BOTTOMS, BOTTOM_W);
    cols[4] = pickW(SHOES, SHOE_W);
    cols[5] = pick(ACCS);
    cols[6] = pick(ACC2S);
    cols[7] = cols[3]; // a child's trousers below the knee (the football kit's socks, world/footballLife.ts)
    cols[8] = pick(FRAMES);
    cols[9] = '#f1efe9';
    cols[10] = '#1d1b1a';
    cols[11] = '#9a9ea3';
    cols[12] = '#1e1e1e';
    cols[13] = '#5a3a26';
    const lips = new THREE.Color(skin).lerp(new THREE.Color('#9a4a44'), 0.45);
    cols[14] = `#${lips.getHexString()}`;
    cols[15] = '#e6e3dc';
    let f = 0;
    if (k === DOG) {
      const long = chance(0.5);
      const [own, second, saddle] = pick(long ? LONG_COATS : SMOOTH_COATS);
      cols[2] = own;
      cols[3] = second;
      cols[5] = pick(COLLARS);
      f |= (long ? HAIR_B : HAIR_A) | (saddle ? SADDLE : 0);
    } else {
      // Its hair: one of two styles a kind has (tools/villagers.py HAIRS: the man parted or cropped, the woman to the
      // shoulders or short, a child long or short), and a beard for some grown-up men.
      f |= chance(([0.6, 0.75, 0.5, 0.7, 0.5, 0.6] as const)[k]) ? HAIR_A : HAIR_B;
      const extras = ({
        [MAN]: [[HAT, 0.3], [BAG, 0.3], [SPECS, 0.25], [SCARF, 0.3], [BEARD, 0.3]],
        [WOMAN]: [[BAG, 0.45], [SPECS, 0.2], [SCARF, 0.45], [HAT, 0.2]],
        [ELDER]: [[HAT, 0.55], [SPECS, 0.6], [SCARF, 0.45], [BEARD, 0.35]],
        [TEEN]: [[BAG, 0.5], [HAT, 0.3], [SCARF, 0.12]],
        [CHILD]: [[HAT, 0.5], [BAG, 0.4], [SCARF, 0.3]],
        [BIKE]: [[HAT, 0.5], [BAG, 0.35], [SCARF, 0.2], [BEARD, 0.2]],
      } as Record<number, [number, number][]>)[k] ?? [];
      for (const [bit, p] of extras) if (chance(p)) f |= bit;
      if (k === ELDER) f |= BAG; // a stick
    }
    if (set) for (const [i, col] of Object.entries(set)) cols[Number(i)] = col;
    // Which of its kind's people it is near by (world/crowd.ts): the last of its dice, so all it had before stays as it
    // was. A football kit (it names the socks' colour) has people of its own.
    this.lookOf[v.pal] = k === DOG ? (f & HAIR_B ? 1 : 0) : Math.floor(rnd() * 255); // a dog's by its ears (world/dogCoat.ts)
    this.inKit[v.pal] = set && 7 in set ? 1 : 0;
    // Flags given for someone else's figure keep a head of hair: its own pick when they name none.
    v.flags = flags === undefined ? f : flags & (HAIR_A | HAIR_B) ? flags : flags | (f & (HAIR_A | HAIR_B));
    for (let i = 0; i < 16; i++) {
      const o = (v.pal * 16 + i) * 4;
      putSRGB(this.palData, o, cols[i]);
      this.palData[o + 3] = 255;
    }
    this.palTex.needsUpdate = true;
  }

  private carSpeeds(cars: CarNear[], dt: number): void {
    this.carSpeed = cars.map((c) => {
      let best = Infinity;
      for (const p of this.prevCars) best = Math.min(best, Math.hypot(p.x - c.x, p.z - c.z));
      return best < 3 ? best / Math.max(dt, 1e-3) : 0;
    });
    this.prevCars = cars.map((c) => ({ x: c.x, z: c.z }));
  }

  /**
   * Two on the same spot (the people of a busy place take their stops from one list): each makes room, away from the
   * other, and goes back once there is none in its way. For show, on this page: the shared clock's places stay.
   */
  private makeRoom(dt: number): void {
    const l = this.order;
    const n = Math.min(l.length, 60); // nearest first
    for (let i = 0; i < n; i++) {
      const a = l[i];
      a.roomX *= 1 - Math.min(1, dt * 0.5);
      a.roomZ *= 1 - Math.min(1, dt * 0.5);
      if (!keepsRoom(a)) continue;
      for (let j = i + 1; j < n; j++) {
        const b = l[j];
        let dx = a.x - b.x;
        let dz = a.z - b.z;
        if (Math.abs(dx) > ROOM || Math.abs(dz) > ROOM || !keepsRoom(b) || Math.abs(a.y - b.y) > 1 || together(a, b)) continue;
        let d = Math.hypot(dx, dz);
        if (d >= ROOM) continue;
        if (d < 0.05) { // right in one another: a way of their own to part
          dx = Math.cos(a.id * 2.4);
          dz = Math.sin(a.id * 2.4);
          d = 1;
        }
        const k = ((ROOM - Math.min(d, ROOM)) || ROOM * 0.5) * Math.min(1, dt * 3) / d;
        push(a, dx * k, dz * k);
        push(b, -dx * k, -dz * k);
      }
    }
  }

  /** One villager, one frame: `p` where the shared clock has it now. */
  private step(v: V, p: VillagerPose, dt: number, real: number, T: number, eye: THREE.Vector3, look: THREE.Vector3, me: Me | null, cars: CarNear[], near: boolean): void {
    const d = v.def;
    const R = this.reach();
    // Down: back when its time is up and nobody looks (or a little later anyway).
    const until = this.downs.get(v.id);
    if (until !== undefined && T >= until && v.downAt < 0 && (!this.seen(p.x, p.z, eye, look, 80) || T > until + 12)) {
      this.downs.delete(v.id);
      v.away = false;
      v.placed = false;
    }
    let show = p.here && this.out(d) && v.dist < R + 15 && !v.away && this.want && !(d.kind === DOG && this.downs.has(d.leader));
    if (v.downAt >= 0) {
      // Falling, lying a moment, then it fades away.
      show = this.clock - v.downAt < (v.limp ? LIMP_LIE : LIE);
      if (v.limp) this.limp!.step(v.limp, this.limpRigs[v.kind]!, dt);
      if (!show && v.fade <= 0) {
        this.stand(v);
        v.downAt = -1;
        v.away = true;
      }
    }
    v.fade = Math.max(0, Math.min(1, v.fade + (show ? dt : -dt) / FADE));
    if (v.fade <= 0 && !show && v.downAt < 0 && (!v.away || v.dist > R + 15)) {
      this.remove(v);
      return;
    }
    if (v.away || v.downAt >= 0) return;
    v.stop = p.stop ?? 0;
    v.since = p.since ?? 0;
    if (v.fright && this.clock >= v.fright.at) {
      if (this.clock < v.fright.until) return this.frightened(v, v.fright, p, dt, real, near);
      v.fright = null;
      v.backAt = this.clock;
    }
    // On its way back after a bang: it walks there, however far (for half a minute; then as anyone too far off, below).
    const back = v.backAt >= 0;
    if (back && (Math.hypot(p.x - v.x, p.z - v.z) < 0.4 || this.clock - v.backAt > 30)) v.backAt = -1;
    v.sit = p.sit && v.backAt < 0 && !(v.party && !v.sit && Math.hypot(p.x - v.x, p.z - v.z) > 0.3); // (late for their chair: they walk up to it first)
    v.talk = p.talk && v.backAt < 0;
    v.road = p.road && p.speed > 0;
    if (v.sit) {
      v.x = p.x;
      v.z = p.z;
      v.yaw += wrapAngle(p.yaw - v.yaw) * (v.party ? Math.min(1, dt * 8) : 1);
      v.speed = 0;
      v.placed = true;
      this.animate(v, dt, 0, false);
      this.ground1(v, dt);
      return;
    }
    if (sellsAt(d) >= 0) {
      // Behind the counter, inside a block nobody walks into: put there, and only the hands and the head go (world/marketPeople.ts).
      v.x = p.x;
      v.z = p.z;
      v.yaw += wrapAngle(p.yaw - v.yaw) * (v.placed ? Math.min(1, dt * 5) : 1);
      v.speed = 0;
      v.placed = true;
      this.animate(v, dt, 0, false);
      this.ground1(v, dt);
      return;
    }
    if (v.party && v.placed) partyPeople.late(v.party, v.x, v.z, p);
    let tx = p.x;
    let tz = p.z;
    let hold = this.clock < v.holdUntil;
    // The player in its way ahead: it steps round, and stops when you stand right before it.
    let aside = 0;
    const meNear = me && Math.abs(me.feet - v.y) < 2 ? Math.hypot(me.x - v.x, me.z - v.z) : Infinity;
    if (me && meNear < 3 && p.speed > 0 && v.kind !== DOG) {
      const along = (me.x - v.x) * p.hx + (me.z - v.z) * p.hz;
      const side = (me.x - v.x) * p.hz - (me.z - v.z) * p.hx; // + on its left
      const reach = v.kind === BIKE ? 7 : 2.6;
      if (along > 0 && along < reach && Math.abs(side) < 0.9) {
        aside = side >= 0 ? 0.8 : -0.8;
        if (along < 0.8 && Math.abs(side) < 0.45) hold = true;
      }
    }
    v.avoid += (aside - v.avoid) * Math.min(1, dt * 2.5);
    if (v.party && me && meNear < YOURS_M && p.speed === 0) push(v, ((v.x - me.x) / (meNear || 1)) * (YOURS_M - meNear) * Math.min(1, dt * 7), ((v.z - me.z) / (meNear || 1)) * (YOURS_M - meNear) * Math.min(1, dt * 7));
    tx += -p.hz * v.avoid + v.roomX;
    tz += p.hx * v.avoid + v.roomZ;
    // A car coming at it: step out of its way, quickly.
    if (d.role !== 'follow') {
      cars.forEach((c, i) => {
        const sp = this.carSpeed[i] ?? 0;
        if (sp < 1.2) return;
        const cfx = -Math.sin(c.yaw);
        const cfz = -Math.cos(c.yaw);
        const dx = v.x - c.x;
        const dz = v.z - c.z;
        const along = dx * cfx + dz * cfz;
        const side = dx * cfz - dz * cfx;
        if (along > -c.length / 2 && along < c.length / 2 + sp * 1.4 && Math.abs(side) < c.width / 2 + 1.1) {
          const sgn = side >= 0 ? 1 : -1;
          v.dodgeUntil = this.clock + 0.9;
          v.dodgeX = cfz * sgn;
          v.dodgeZ = -cfx * sgn;
        }
      });
    }
    const dodging = this.clock < v.dodgeUntil;
    if (dodging) {
      tx = v.x + v.dodgeX * 2;
      tz = v.z + v.dodgeZ * 2;
      hold = false;
    }
    const gx = tx - v.x;
    const gz = tz - v.z;
    const gap = Math.hypot(gx, gz);
    const sx = v.x;
    const sz = v.z;
    let moved = 0;
    if (!v.placed || gap > (back ? 60 : 14)) {
      // Too far to walk there (the page slept, it came back): put there, faded in again.
      if (v.placed) v.fade = 0;
      v.x = tx;
      v.z = tz;
      v.yaw = p.yaw;
      v.speed = p.speed;
      v.placed = true;
      v.ground = this.floor(v.x, v.z, v.yaw, v.sit);
      v.y = v.ground;
    } else {
      // It walks after where the clock has it: at that pace when it is there, quicker to catch up.
      const max = dodging ? (v.kind === ELDER ? 1.8 : 2.7) : v.kind === BIKE ? d.pace * 1.5 : v.kind === ELDER ? HURRY : Math.max(1.8, d.pace * 1.5);
      const sp = hold ? 0 : Math.min(max, p.speed + gap * 1.5);
      moved = Math.min(gap, sp * real);
      if (moved > 1e-5) this.move(v, (gx / gap) * moved, (gz / gap) * moved, near);
      // Its pace is the ground it came on. Up against something (Santa's reindeer, a parked car) it is put back each frame:
      // by the pace it wanted it went on walking there, one foot in the air, for as long as it was held up.
      const came = moved > 1e-5 ? ((v.x - sx) * gx + (v.z - sz) * gz) / gap : 0;
      v.speed += (came / Math.max(real, 1e-3) - v.speed) * Math.min(1, dt * (near || moved < 1e-5 ? 8 : 2.5)); // (further off it is put back every third frame only)
      let want = p.yaw;
      if (moved > 1e-4 && gap > 0.35) want = Math.atan2(gx, gz);
      else if (p.speed === 0 || hold) {
        // Standing: it looks at the player when close (friends keep to each other unless you come right up).
        // At the market the head does that (world/marketPeople.ts): the body stays to the counter or the table.
        if (meNear < (p.talk ? 3.5 : 7) && me && d.what !== 'market' && !v.party) want = Math.atan2(me.x - v.x, me.z - v.z);
        if (!this.cheap() && this.crowd?.[v.kind][0]?.near.life) want -= THREE.MathUtils.clamp(wrapAngle(want - p.yaw), -0.9, 0.9); // its head turns (world/crowdLife.ts): the body does what that leaves
      }
      v.yaw += wrapAngle(want - v.yaw) * Math.min(1, dt * 5);
    }
    const moving = v.speed > (near || !v.still ? 0.15 : 0.45);
    v.still = moving ? 0 : v.still + dt;
    this.lookAndWave(v, me, moving);
    this.animate(v, real, v.speed, moving, moved > 0 ? Math.hypot(v.x - sx, v.z - sz) : 0);
    this.ground1(v, dt);
  }

  /** One villager in a fright, one frame: it runs, ducks or looks towards the bang (world/fright.ts). */
  private frightened(v: V, f: Fright, p: VillagerPose, dt: number, real: number, near: boolean): void {
    if (f.way === 'look' && p.sit && v.sit) {
      this.animate(v, dt, 0, false); // a sitter stays seated
      this.ground1(v, dt);
      return;
    }
    if (f.up > 0) {
      // Getting up from a seat: the body comes forward over the feet, on the ground in front of it.
      if (v.sit) v.ground = this.floor(v.x, v.z, v.yaw, true);
      v.sit = v.talk = false;
      f.up -= dt;
      v.x += Math.sin(v.yaw) * (0.55 / RISE_S) * dt;
      v.z += Math.cos(v.yaw) * (0.55 / RISE_S) * dt;
      v.y += (v.ground - v.y) * Math.min(1, dt * 12);
      v.gx = v.x;
      v.gz = v.z;
      this.animate(v, dt, 0, false);
      return;
    }
    v.sit = false;
    v.talk = false;
    v.road = false;
    v.placed = true;
    const strayed = Math.hypot(v.x - p.x, v.z - p.z);
    const further = (v.x - p.x) * f.dx + (v.z - p.z) * f.dz > 0;
    const sx = v.x;
    const sz = v.z;
    const runs = f.way === 'run' && !(strayed > (v.kind === ELDER ? STRAY_M / 2 : STRAY_M) && further);
    let want = Math.atan2(f.x - v.x, f.z - v.z);
    const pace = runs ? f.pace : 0;
    v.speed += (pace - v.speed) * Math.min(1, dt * (runs ? 5 : 8));
    if (f.way === 'duck') want = v.yaw;
    if (runs) {
      want = Math.atan2(f.dx, f.dz);
      const step = v.speed * real;
      const x = v.x;
      const z = v.z;
      // A planter's wall, a step down into a ditch: nobody runs over it. Looked up a stride ahead, eight times a second.
      if (this.clock > f.look) {
        f.look = this.clock + 0.12;
        const rise = this.ground(x + f.dx * 0.7, z + f.dz * 0.7, v.ground) - v.ground;
        f.shut = rise > 0.24 || rise < -0.5;
      }
      if (!f.shut) this.move(v, f.dx * step, f.dz * step, near);
      if (held(f, v.x, v.z, (v.x - x) * f.dx + (v.z - z) * f.dz, step, f.shut ? real * 3 : real)) f.look = 0;
    }
    v.yaw += wrapAngle(want - v.yaw) * Math.min(1, dt * (runs ? 9 : 5));
    v.still = runs ? 0 : v.still + dt;
    if (f.way === 'duck') v.once = 'Duck';
    this.animate(v, real, v.speed, v.speed > 0.4 && f.way !== 'duck', Math.hypot(v.x - sx, v.z - sz));
    v.once = '';
    this.ground1(v, dt);
  }

  private move(v: V, dx: number, dz: number, near: boolean): void {
    v.x += dx;
    v.z += dz;
    if (near || (this.pictures + v.id) % 3 === 0) { // (by the clock, at 20 pictures a second or fewer one in three never had a turn)
      const pos = { x: v.x, z: v.z };
      this.world.resolve(pos, v.y, v.kind === BIKE ? 0.3 : 0.25, 0.45, 1.6);
      v.x = pos.x;
      v.z = pos.z;
    }
  }

  /** Its feet on the ground: looked up again every 25 cm, eased up and down a step. */
  private ground1(v: V, dt: number): void {
    const stall = sellsAt(v.def);
    if (stall >= 0) {
      v.y = v.ground = stands.floors[stall] ?? v.ground; // the chalet's own floor
      return;
    }
    if (Math.hypot(v.x - v.gx, v.z - v.gz) > 0.25) {
      v.ground = this.ground(v.x, v.z, v.ground);
      v.gx = v.x;
      v.gz = v.z;
      v.groundAt = this.clock;
    } else if ((v.sit || v.speed < 0.05) && this.clock - v.groundAt > 2) {
      // Still (a sitter, someone standing): looked up again every two seconds, as when it came, for a floor that came
      // in after it (the café's rooms, built in idle time once playing: before them it stood on the ground beneath).
      // Only ever up: one that walked onto something higher stays on it.
      v.ground = Math.max(v.ground, this.floor(v.x, v.z, v.yaw, v.sit));
      v.groundAt = this.clock;
    }
    // A sitter is on its seat: the Sit clip sits on 45 cm, so it goes up or down by the seat's own height.
    const want = v.sit ? v.ground + ((this.set!.seats[v.def.seat]?.[3] ?? 0.45) - 0.45) * (1 - Math.max(0, v.party?.rise ?? 0)) : v.ground;
    v.y = Math.abs(want - v.y) > 1.2 ? want : v.y + (want - v.y) * Math.min(1, dt * 12);
  }

  /** Close to the player and looked at: it may wave (now and then), and stops for it. */
  private lookAndWave(v: V, me: Me | null, moving: boolean): void {
    if (!me || v.def.what === 'market' || v.party || v.kind === DOG || v.kind === BIKE || v.def.jog || v.sit || v.once || v.fade < 1) return;
    const d = Math.hypot(me.x - v.x, me.z - v.z);
    if (d > 9 || d < 1.5 || this.clock - v.waved < 60) return;
    v.waved = this.clock;
    if (!chance(v.kind === CHILD ? 0.55 : 0.3)) return;
    v.once = 'Wave';
    const L = this.clipOf(v.kind, 'Wave')?.duration ?? 2.4;
    v.onceEnd = this.clock + L - BLEND;
    if (moving && v.def.role !== 'follow') v.holdUntil = this.clock + L;
  }

  /** Which clip it plays and how far along, blending a change over BLEND. `way`: the ground it covered since the last time (m). */
  private animate(v: V, dt: number, speed: number, moving: boolean, way = 0): void {
    const k = this.kinds[v.kind];
    if (!k) return;
    if (v.once && v.once !== 'Duck' && this.clock > v.onceEnd) v.once = '';
    let want: string;
    if (v.kind === BIKE) want = 'Ride';
    else if (v.once && !moving) want = v.once;
    else if (v.sit && !(v.party && v.party.rise > 0.5)) want = this.goOn(v, k, 'Sit'); // (half up from their chair for a party they stand)
    else if (moving) {
      if (v.kind === DOG || v.kind === CHILD || v.kind === ELDER) want = v.kind === CHILD && speed > 2 ? this.runOf(v, k, speed) : this.walkOf(v, k, '', speed);
      else if (v.def.jog || speed > 2.3) want = this.runOf(v, k, speed);
      else if (v.flags & UMB) want = 'WalkUmb';
      else if (v.def.lead) want = 'WalkLead';
      else want = this.walkOf(v, k, v.pk ? this.pocketsOf(v, k) : '', speed);
    } else if (v.flags & UMB) want = 'StandUmb';
    else if (v.kind === DOG && v.still > 4) want = this.goOn(v, k, 'Sit');
    else if (v.talk && v.kind !== CHILD) want = v.id & 1 && k.clips.has('Talk2') ? 'Talk2' : 'Talk';
    else want = this.goOn(v, k, 'Idle');
    if (!k.clips.has(want)) want = k.clips.has('Idle') ? 'Idle' : 'Ride';
    if (v.flags & BAG) want = carrying(k.clips, want);
    if (want !== v.clip) {
      const was = k.clips.get(v.clip);
      const next = k.clips.get(want);
      v.from = v.clip;
      v.fromTime = v.time;
      v.fromGo = was?.dist && !next?.dist && v.kind !== DOG ? toPassing(v.time / was.duration) * was.duration : 0;
      v.blend = 0;
      v.clip = want;
      // From a walk into another or a run: on the same foot. Setting off: from feet side by side, on either foot.
      if (next?.dist) v.time = (was?.dist ? v.time / was.duration : PASSING + (v.id & 1) / 2) * next.duration;
      else if (/^(Wave|Idle|Sit|StandUmb)/.test(want)) v.time = 0;
    }
    const c = k.clips.get(v.clip);
    if (c && v.clip.startsWith('Talk')) {
      // Two friends take turns: the talk loops (all as long) have one talking for the first half and listening for the
      // other, on the shared clock, the one who follows half a loop later.
      v.time = this.now + (v.def.role === 'follow' || (v.def.what === 'market' && v.def.market! & 1) ? c!.duration / 2 : 0);
    } else if (c?.dist) {
      // Walking and riding go at the pace of the ground covered, so the feet (and wheels) don't slide; standing still it holds.
      const was = v.time;
      v.time += (way / (c.dist * v.scale)) * c.duration;
      if (this.onTread && way > 0) {
        // A foot takes their weight as the other swings past it: twice a loop, the left one first (PASSING).
        const n = Math.floor((v.time / c.duration - PASSING) * 2);
        if (v.kind === BIKE || n !== Math.floor((was / c.duration - PASSING) * 2)) this.onTread(v, v.kind === BIKE ? 'bike' : v.kind === DOG ? 'paw' : 'shoe', v.x, v.y, v.z, v.yaw + Math.PI, SHOE[v.kind] * v.scale, (n & 1) === 0);
      }
    } else v.time += dt * (0.92 + (v.id % 9) * 0.02); // nobody breathes and shifts at quite the same pace
    const old = v.blend < 1 ? k.clips.get(v.from) : undefined;
    const before = v.blend;
    v.blend = Math.min(1, v.blend + dt / BLEND);
    // The walk it changes from goes along: in step with the new one, or on to where its feet are side by side.
    if (old?.dist) v.fromTime = c?.dist ? (v.time / c.duration) * old.duration : v.fromTime + v.fromGo * (ease(v.blend) - ease(before));
  }

  /**
   * Running: its jog, its run or the one between, whichever has its own pace nearest to `speed` (m/s). Rather one played a
   * little slowly than one hurried, as people lengthen their steps more than they quicken them; a while longer the one it has.
   */
  private runOf(v: V, k: Kind, speed: number): string {
    let best = 'Run';
    let err = Infinity;
    for (const name of RUNS) {
      const c = k.clips.get(name);
      if (!c?.dist) continue;
      const own = Math.log((c.dist * v.scale) / c.duration / speed);
      const e = (own > 0 ? own * 0.5 : -own) - (v.clip === name ? 0.05 : 0);
      if (e < err) {
        err = e;
        best = name;
      }
    }
    return best;
  }

  /** Standing or sitting on: the same clip until it is over, then what comes next. */
  private goOn(v: V, k: Kind, family: 'Idle' | 'Sit'): string {
    if (!v.clip.startsWith(family)) return family;
    if (v.time < (k.clips.get(v.clip)?.duration ?? 0)) return v.clip;
    v.time = 0;
    return after(k, family, v.clip);
  }

  /**
   * This villager's own way of walking: one of the recorded walks or of the slower strolls, the one whose own pace is
   * nearest its own, so its feet keep to the ground without long slow strides; `style` for hands in the pockets (pocketsOf).
   */
  private walkOf(v: V, k: Kind, style: string, speed: number): string {
    const pace = Math.max(v.def.pace || 1.3, speed); // behind its place it walks on faster, at that walk
    let best = 'Walk';
    let err = Infinity;
    for (const base of ['Walk', 'Stroll']) {
      const own = k.ways.filter((n) => n.startsWith(base) && n.replace(/^[A-Z][a-z]+\d?/, '') === style);
      const name = own.length ? own[(v.id >> 1) % own.length] : base;
      const c = k.clips.get(name);
      if (!c?.dist) continue;
      const e = Math.abs(Math.log((c.dist * v.scale) / c.duration / pace)) - (v.clip.startsWith(name) ? 0.05 : 0);
      if (e < err) {
        err = e;
        best = name;
      }
    }
    return best;
  }

  /** Its hands in the pockets of what it wears: a jacket's, the jeans' under a jumper or a shirt; in a skirt it has none. The light figures have their own. */
  private pocketsOf(v: V, k: Kind): string {
    const looks = this.cheap() ? null : this.crowd?.[v.kind];
    if (!looks?.length || !k.ways.some((n) => n.endsWith('Pj'))) return 'Pk';
    const name = looks[this.lookOf[v.pal] % looks.length].near.mesh.name;
    return name.endsWith('_skirt') ? '' : name.endsWith('_jacket') ? 'Pc' : 'Pj';
  }

  /** In the rain the umbrella is up (those who have one: the man, the woman, the teen walking). */
  private umbrellas(): void {
    const up = this.raining;
    for (const v of this.order) {
      const m = v.def.what === 'market' ? MARKET_PEOPLE[v.def.market!] : null; // there only who came with one, and no seller
      const can = (!m || (!!m.wet && m.sells === undefined)) && (v.kind === MAN || v.kind === WOMAN || v.kind === TEEN) && !v.def.jog && !v.def.lead && !v.sit && v.def.what !== 'cafe' && !(v.fright && v.fright.way !== 'look');
      if (up && can) v.flags |= UMB;
      else v.flags &= ~UMB;
    }
  }

  private rows(c: Clip | undefined, t: number): [number, number, number] {
    if (!c) return [0, 0, 0];
    const f = ((((t / c.duration) % 1) + 1) % 1) * c.frames;
    const i = Math.floor(f);
    return [c.row + (i % c.frames), c.row + ((i + 1) % c.frames), f - i];
  }

  /** Where in the world a villager holds the lead, or a dog wears its collar, in the frame it is drawn in. */
  private holdAt(v: V): [number, number, number] | null {
    const h = this.holds[v.kind];
    if (!h || !this.frameOf) return null;
    _v.copy(h.at).applyMatrix4(this.frameOf(v.rowA, h.bone, _m));
    const other = _v2.copy(h.at).applyMatrix4(this.frameOf(v.rowB, h.bone, _m));
    _v.lerp(other, v.rowMix).multiplyScalar(v.scale).applyAxisAngle(UP, v.yaw);
    return [_v.x + v.x, _v.y + v.y, _v.z + v.z];
  }

  /** Into the instanced meshes, the patches and the leads. */
  private draw(eye: THREE.Vector3, me: Me | null): void {
    this.umbrellas();
    const now = { clock: this.clock, me, order: this.order };
    const counts = this.kinds.map(() => 0);
    const cheap = this.cheap();
    const farFrom = FAR_M[cheap ? 1 : 0];
    if (!cheap && !this.crowdJob && this.order.length && this.clock > CROWD_AFTER) this.crowdJob = this.bringCrowd();
    const crowd = cheap ? null : this.crowd;
    const used = this.used;
    for (const k of used.keys()) used.set(k, 0);
    // The near figure or, further off, the one with far fewer triangles; and its place in that mesh.
    const pickLod = (kind: number, x: number, z: number, pal: number, far = false): [Kind, number] => {
      const d = Math.hypot(x - eye.x, z - eye.z);
      const kit = this.inKit[pal] === 1;
      if (kit && !cheap && d < KIT_M) this.kitJob ??= this.bringCrowd(true);
      const looks = kit ? (cheap ? null : this.kits?.[kind]) : crowd?.[kind];
      let k = this.kinds[kind];
      if (looks?.length && d < CROWD_M && !far) {
        const look = looks[this.lookOf[pal] % looks.length];
        k = d < CROWD_NEAR_M ? look.near : look.mid;
      } else if (d > farFrom || far) k = this.fars[kind] ?? k;
      const i = used.get(k) ?? 0;
      used.set(k, i + 1);
      return [k, i];
    };
    let patches = 0;
    this.leads.begin();
    const market = this.market;
    market?.begin(this.now, this.frame, this.me && _eyes.set(this.me.x, this.me.feet + 1.62, this.me.z));
    const { party } = this;
    if (!party && (partyPeople.on || partyPeople.soon)) this.partyJob ??= this.bringParty();
    party?.begin(this.frame);
    const [lampX, , lampA, lampB] = stands.lamps.value;
    /** How far the market's lamps are on for someone at (x, z): none further than 7 m from its fronts. */
    const lampAt = (x: number, z: number) => (stands.on && Math.abs(x - lampX) < 7 && z > lampA - 5 && z < lampB + 5 ? stands.glow : 0);
    for (const v of this.order) {
      v.drawn = false;
      if (!this.kinds[v.kind] || v.away) continue;
      if (counts[v.kind] >= MAX[v.kind]) continue;
      v.drawn = true;
      counts[v.kind]++;
      const [k, i] = pickLod(v.kind, v.x, v.z, v.pal);
      const fade = Math.min(v.fade, this.shown);
      _q.setFromAxisAngle(UP, v.yaw);
      let y = v.y;
      const hop = this.clock - v.hopAt;
      if (hop < 0.4) y += 0.3 * Math.sin((Math.PI * hop) / 0.4);
      const down = v.downAt >= 0;
      if (down && !v.limp) {
        // Tipping over, away from the shot, with a little bounce as it lands; it lies on the ground, not in it.
        const ft = this.clock - v.downAt;
        const f = Math.min(1, ft / FALL);
        let ang = (Math.PI / 2) * f * f;
        if (ft > FALL && ft < FALL + 0.25) ang -= 0.16 * Math.sin((Math.PI * (ft - FALL)) / 0.25);
        _q.premultiply(_q2.setFromAxisAngle(_v.set(v.fallZ, 0, -v.fallX), ang));
        y += 0.14 * Math.sin(ang) * v.scale;
      }
      if (v.limp) _m.copy(v.limp.inst);
      else _m.compose(_v.set(v.x, y, v.z), _q, _s.setScalar(v.scale));
      k.mesh.setMatrixAt(i, _m);
      const [a0, a1, af] = this.rows(k.clips.get(v.clip), v.time);
      let [rA, rB, mix] = [a0, a1, af];
      if (v.blend < 1 && v.from) {
        const [f0] = this.rows(k.clips.get(v.from), v.fromTime);
        [rA, rB, mix] = [f0, a0, v.blend];
      }
      if (v.def.what === 'market' && !phone) {
        // Their hands are at work, over whatever their clip does.
        if (!market && v.dist < 60) this.marketJob ??= this.bringMarket();
        const row = market?.person(v, !!(v.flags & UMB), !down && v.fade > 0.5 && (!v.fright || v.fright.way === 'look' || this.clock < v.fright.at), rA, rB, mix, _m, v.dist, k.mesh.name.startsWith('crowd-')) ?? -1;
        if (row >= 0) (rA = rB = row), (mix = 0);
      }
      v.glad = 0;
      if (v.party) {
        const row = party?.person(v, v.party, rA, rB, mix, !down && (!v.fright || this.clock < v.fright.at)) ?? -1;
        if (row >= 0) (rA = rB = row), (mix = 0);
        if (v.party.there && !v.party.sit) v.glad = v.party.dances || v.party.thanks >= 0 ? 0.55 + 0.4 * lot(v.id, 6) : 0.3;
      }
      if (v.limp) rA = rB = v.limp.row;
      else if (!down) (v.rowA = rA), (v.rowB = rB), (v.rowMix = mix);
      k.anim.setXYZW(i, rA, rB, mix, v.pal);
      const d = Math.hypot(v.x - eye.x, v.z - eye.z);
      k.look.setXYZW(i, d < 6 && v.kind !== DOG ? Math.min(fade, solid(eye, view.you, v)) : fade, v.flags, lampAt(v.x, v.z), 0);
      k.life?.put(i, v, now, v.def.what === 'market' || !!v.party?.dances || (v.party?.rise ?? -1) >= 0);
      if (d < 140 && patches < 96 && !down) {
        const r = (v.kind === DOG ? 0.55 : v.kind === BIKE ? 0.9 : v.kind === CHILD ? 0.6 : 0.75) * v.scale * Math.min(1, fade * 1.4);
        const ground = v.sit ? v.ground : v.y;
        const tall = (v.kind === DOG ? 0.55 : v.kind === CHILD ? 1.2 : v.sit ? 1.25 : 1.75) * v.scale; // the shadow's length (world/figureShadows.ts)
        _m.compose(_v.set(v.x, ground + 0.03, v.z), _q.setFromAxisAngle(UP, v.yaw), _s.set(v.kind === BIKE ? r * 0.7 : r, tall, v.kind === BIKE ? r * 1.6 : r));
        this.patches.setMatrixAt(patches++, _m);
      }
      // The dog's lead: from the walker's right hand to the collar.
      const l = v.kind === DOG ? this.active.get(v.def.leader) : undefined;
      if (l && !l.away && l.downAt < 0 && Math.min(fade, l.fade) > 0.5) {
        const [hand, collar] = [this.holdAt(l), this.holdAt(v)];
        const o = (v.pal * 16 + 5) * 4; // the collar's colour: a matching set
        _pc.setRGB(this.palData[o] / 255, this.palData[o + 1] / 255, this.palData[o + 2] / 255, THREE.SRGBColorSpace);
        if (hand && collar) this.leads.add(hand, collar, Math.min(v.y, l.y), eye, _pc);
      }
    }
    for (const e of this.extras.flatMap((fn) => fn())) {
      if (!this.kinds[e.kind] || counts[e.kind] >= ALL[e.kind]) continue;
      counts[e.kind]++;
      const [k, i] = pickLod(e.kind, e.x, e.z, e.pal, e.far);
      _m.compose(_v.set(e.x, e.y, e.z), e.quat ?? _q.setFromAxisAngle(UP, e.yaw), _s.setScalar(e.scale));
      k.mesh.setMatrixAt(i, _m);
      let [rA, rB, mix] = this.rows(k.clips.get(e.clip), e.time);
      if (e.from && (e.blend ?? 1) < 1) [rA, rB, mix] = [this.rows(k.clips.get(e.from), e.fromTime ?? 0)[0], rA, e.blend!];
      const row = e.own?.(e, rA, rB, mix, k.mesh.name.startsWith('crowd-')) ?? -1;
      if (row >= 0) (rA = rB = row), (mix = 0);
      k.anim.setXYZW(i, rA, rB, mix, e.pal);
      const fade = Math.min(e.fade, this.shown);
      k.look.setXYZW(i, Math.min(fade, solid(eye, view.you, e)), e.flags, lampAt(e.x, e.z), 0);
      if (!e.quat) k.life?.put(i, e, now, row >= 0);
      if (patches < 96 && Math.hypot(e.x - eye.x, e.z - eye.z) < 140 && e.clip !== 'Sit') {
        const r = (e.kind === CHILD ? 0.6 : 0.75) * e.scale * Math.min(1, fade * 1.4);
        _m.compose(_v.set(e.x, e.y + 0.03, e.z), _q.setFromAxisAngle(UP, e.yaw), _s.set(r, (e.kind === CHILD ? 1.2 : 1.75) * e.scale, r));
        this.patches.setMatrixAt(patches++, _m);
      }
    }
    for (const [k, n] of used) {
      k.mesh.count = n * (k.layers ?? 1);
      k.mesh.visible = n > 0;
      if (!n) continue;
      k.mesh.instanceMatrix.needsUpdate = true;
      k.anim.needsUpdate = true;
      k.look.needsUpdate = true;
      if (k.life) k.life.at.needsUpdate = true;
      k.mesh.computeBoundingSphere();
    }
    this.patches.count = patches;
    this.patches.instanceMatrix.needsUpdate = true;
    this.leads.end();
    market?.end();
    party?.end();
  }
}
