import * as THREE from 'three';
import HORSES from '../../shared/horses.json';
import { goesHome, PILLION, STRAY } from '../../shared/horseCall.mjs';
import type { HorseSample } from '../../shared/wire.mjs';
import { netClock, Track } from '../net/track';
import { sound } from '../sound';
import type { World } from './collision';
import { helmet, type Helmet } from './helmet';
import { horseInTime } from './horseModel';
import { paintWhole, repainted } from './paint';
import type { FineHorse } from './horseFine';
import type { HorseWay } from './horseGait';
import { HorseLeap } from './horseLeap';
import { ahead, beside, type JumpRide } from './jumpRide';
import { LiveReins, type ReinHold } from './reins';

/**
 * Three horses in the meadow across the road (our own model, tools/horse.py): a bay, a chestnut
 * and a grey. Each walks from spot to spot in the field and grazes a while at each, on the shared
 * clock like the cats, so every player sees them in the same place without anything being sent.
 * Four more are the jumping course's own (Yoshi, 28 Dec 2026: "put a few horses near the horse jumping course"): a black,
 * a palomino, a buckskin and a white one, saddled, each standing in its bay by the way in (world/jumpPlace.ts BAYS) and
 * looking about. Left somewhere, they go back there (shared/horseCall.mjs goesHome).
 *
 * You can ride them (E next to one): W to walk and trot, Shift to gallop while it has the breath
 * for it, A/D to steer, Space to jump a hedge or a fence; seen from the saddle, which rises and
 * falls with the horse. A horse you get off stays there and grazes. In multiplayer the server
 * keeps who rides which horse and where it is (see game.mjs); one someone else rides is drawn a
 * little behind on the server's clock, between the states it sends (net/track.ts).
 *
 * The model is turned by its joints: the legs (and, when the model has them, the lower legs at
 * the knee and the hock, and the ears), neck, head and tail. The gaits blend into each other with
 * the speed: a walk in four beats, a trot in diagonal pairs with the body bouncing, a gallop with
 * the body rocking; each hoof is heard as it lands (sharper on paving than on grass).
 */

export interface HorseState {
  i: number;
  x: number;
  z: number;
  yaw: number;
  /** m/s, for its legs */
  speed: number;
  /** Height of a jump in progress (m) */
  jump?: number;
  rider: string | null;
  /** Got off here: it grazes where it was left */
  parked: boolean;
  /** Who sits behind the rider (world/horseCall.ts, server/horseRide.mjs) */
  pillion?: string | null;
}

/** What a rider's seat follows on a horse someone else rides, as it is drawn this frame (net/swat.ts). */
export interface RiderFeel {
  /** The stirrup irons' treads in the world, the horse's left then right */
  stirrups: [THREE.Vector3, THREE.Vector3];
  /** The phase of the stride (rad), and how much of a trot and of a gallop it is (0..1) */
  gait: number;
  trot: number;
  gallop: number;
  /** m/s, negative backing */
  speed: number;
  /** The body's rise (m), its pitch (rad, nose down) and roll (rad, as its rotation.z), and the height of a jump (m) */
  bounce: number;
  pitch: number;
  roll: number;
  jump: number;
  /** Getting on or off (world/horseBoard.ts): each knee out to its side over the croup (0..1), and the hands on the saddle's front (0..1, where) */
  over?: [number, number];
  holds?: number;
  pommel?: THREE.Vector3;
  /** The neck's nod about how its gait carries it (rad, down): the hands give with it; and where the hands have the reins, which their figure says (world/reins.ts) */
  nod?: number;
  /** How far the rider folds over a jump, where the horse is in it says so (0..1, world/horseLeap.ts); left out: by its height */
  fold?: number;
  reins?: ReinHold;
  /** Behind a rider: the hands at the rider's sides */
  behind?: boolean;
  /** On the rider's head (world/helmet.ts) */
  helmet?: Helmet;
  /** Your own, seen from its own eyes (world/riderEyes.ts): how far the rider leans forward (rad), whatever the gait asks; the hands so much further ahead, up and apart (m); its arms (net/swat.ts Pose.arms) */
  own?: { lean: number; ahead: number; up: number; apart: number; long: number; low: number; free: number };
}

export interface RideInput {
  throttle: number;
  brake: number;
  /** -1 left .. 1 right */
  steer: number;
  gallop: boolean;
  jump: boolean;
}

const JOINTS = ['Body', 'Tack', 'Neck', 'Head', 'Reins', 'Ear_L', 'Ear_R', 'Tail', 'Leg_FL', 'Leg_FR', 'Leg_BL', 'Leg_BR', 'Shin_FL', 'Shin_FR', 'Shin_BL', 'Shin_BR'];
const LEGS = ['BL', 'FL', 'BR', 'FR'] as const;
const GRAZE = 1.56; // neck down (rad), with the head turned back up so the muzzle reaches the grass
const HEAD = -1.07;
const BLEND = 1.5; // s to lower or raise the head
const HELMET = '#20242e'; // the riders' helmets: dark, as riding helmets are
const SADDLE = 1.64; // m, the deepest point of the seat (the model's Tack), 1 cm ahead of its middle
const EYE = 0.85; // m above the seat
const REINS_FAR = 70; // m: further off nobody sees a rein (2 cm wide)
// The left stirrup iron's tread (the right one mirrored in x), in the horse's frame: measured on horse.glb (tools/horse.py).
const STIRRUP = new THREE.Vector3(0.325, 0.977, 0.125);
// Per gait: stride (m), how far the legs swing and the lower legs fold (rad), and each leg's place in the stride (BL, FL, BR, FR).
const GAITS = [
  { stride: 1.6, swing: 0.3, fold: 0.55, phase: [0, 0.25, 0.5, 0.75] }, // walk: four beats
  { stride: 2.6, swing: 0.42, fold: 0.95, phase: [0.5, 0, 0, 0.5] }, // trot: diagonal pairs
  { stride: 4.8, swing: 0.62, fold: 1.25, phase: [0, 0.45, 0.1, 0.55] }, // gallop
];
const FOLD = { F: 1, B: -1 }; // a front knee folds the lower leg back, a hock folds it forward

interface Horse {
  group: THREE.Group;
  joints: Record<string, THREE.Object3D | undefined>;
  state: HorseState;
  /** Where it is drawn (follows the server's state smoothly when someone else rides it) */
  x: number;
  z: number;
  y: number;
  yaw: number;
  speed: number;
  gait: number; // phase of the stride (rad)
  weights: [number, number, number]; // walk, trot, gallop, blended with the speed
  grazing: number; // 0 head up .. 1 grazing
  lean: number; // into a turn (rad)
  bounce: number; // the body's rise this frame (m), for the rider's view
  rock: number; // the body's pitch this frame (rad)
  jump: number; // height of a jump in progress (m)
  lastJump: number; // its height a frame ago: rising or falling
  footfall: number[]; // last stride phase of each leg, to hear it land
  fidget: number; // seconds to the next ear flick, head shake or snort
  track: Track<null>; // someone else rides it: x, z, yaw, speed, jump from the ticks
  sat?: boolean; // whether someone sat on it as it was last drawn: getting on and off is heard
  reins?: LiveReins; // in its rider's hands, once it was ridden
  nod?: number; // the neck's, about how its gait carries it (rad, down)
  plain?: THREE.Object3D; // horse.glb, painted
  plainReins?: LiveReins;
  fine?: FineHorse; // and the finer one (world/horseFine.ts), once it is in: Medium and up
  fineReins?: LiveReins;
  wants?: number; // s until its files are asked for again; Infinity: on their way
  since?: number; // ms (this page's): alone, since when one of the course's own has been left somewhere
  breath: number; // s until it breathes out
  slope: number; // how far its body goes with the ground's slope (rad, nose down)
  wore: number; // its yaw as it was last drawn
  turn: number; // rad/s, evened out a little
  leap: HorseLeap; // over a jump, before it and after it
}

/** m: from here on in a horse is fetched in its finer form, on Medium and up. */
const FINE_M = 150;
/** m: a horse nobody rides is made as you first come this near and drawn up to here, on Low and phones up to the second. */
const SEEN = 300;
const SEEN_LOW = 160;

/** An angle the short way round (rad). */
const around = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Where a horse is at time t on its walk: walking between spots, or grazing at one (and how far into it); one of the course's own stands in its bay. */
export function horseOnLoop(i: number, t: number): { x: number; z: number; heading: number; grazing: number } {
  const { loop, graze, yaw } = HORSES.herd[i];
  if (yaw !== undefined) return { x: loop[0][0], z: loop[0][1], heading: yaw, grazing: 0 };
  const legs = loop.map((p, k) => {
    const q = loop[(k + 1) % loop.length];
    return { from: p, to: q, time: Math.hypot(q[0] - p[0], q[1] - p[1]) / HORSES.speed };
  });
  const cycle = legs.reduce((s, l) => s + l.time + graze, 0);
  let u = (((t + i * 11) % cycle) + cycle) % cycle;
  for (const l of legs) {
    const heading = Math.atan2(l.to[0] - l.from[0], l.to[1] - l.from[1]);
    if (u < graze) return { x: l.from[0], z: l.from[1], heading: NaN, grazing: Math.min(1, u / BLEND, (graze - u) / BLEND) };
    u -= graze;
    if (u < l.time) {
      const f = u / l.time;
      return { x: l.from[0] + (l.to[0] - l.from[0]) * f, z: l.from[1] + (l.to[1] - l.from[1]) * f, heading, grazing: 0 };
    }
    u -= l.time;
  }
  return { x: loop[0][0], z: loop[0][1], heading: 0, grazing: 0 };
}

/** How much of each gait at this speed (m/s), blended over about half a metre a second. */
function gaitWeights(v: number): [number, number, number] {
  const ramp = (a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  const trot = ramp(2.3, 2.9);
  const gallop = ramp(5.7, 6.5);
  return [1 - trot, trot * (1 - gallop), gallop];
}

/** A hoof landing, made in code: a knock (sharper on paving and roads, duller on grass). */
function hoof(at: THREE.Vector3, hard: boolean, loud: number): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y, at.z, 4);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(hard ? 520 : 140, t);
  o.frequency.exponentialRampToValueAtTime(hard ? 260 : 70, t + 0.06);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime((hard ? 0.35 : 0.5) * loud, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (hard ? 0.07 : 0.12));
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.15);
}

/** A snort, made in code: a short burst of breath through the nose. */
export function snort(at: THREE.Vector3): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y + 1.5, at.z, 4);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const len = 0.35;
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * len), ctx.sampleRate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / d.length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.5;
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(350, t + len);
  const g = ctx.createGain();
  g.gain.value = 0.5;
  src.connect(f).connect(g).connect(dest);
  src.start(t);
}

export class Horses {
  readonly group = new THREE.Group();
  private horses: Horse[] = HORSES.herd.map((_, i) => ({
    group: new THREE.Group(), joints: {}, state: { i, x: 0, z: 0, yaw: 0, speed: 0, rider: null, parked: false },
    x: 0, z: 0, y: 0, yaw: 0, speed: 0, gait: i, weights: [1, 0, 0], grazing: 0, lean: 0, bounce: 0, rock: 0, jump: 0, lastJump: 0,
    footfall: [0, 0, 0, 0], fidget: 3 + i * 4, breath: i, slope: 0, wore: NaN, turn: 0, leap: new HorseLeap(), track: new Track<null>([false, false, true, false, false], 10, [0, 1]),
  }));
  private drawn = [0, 0, 0, 0, 0];
  private offset = 0; // shared clock minus local clock, in seconds
  /** The horse you ride, or -1 */
  mounted = -1;
  /** Breath for galloping (0..1); out of it, it has to get some back before it gallops again */
  stamina = 1;
  private blown = false;
  private jumpT = -1; // seconds into your jump, or -1
  /** Riding in the jumping ring (world/jumpRide.ts), once it is there (world/jumping.ts) */
  ring: JumpRide | null = null;
  /** The horse you ride took off over one of its fences, landed, stopped before one, or heard the key too early. */
  onRing: (event: 'off' | 'land' | 'refuse' | 'early', at: THREE.Vector3) => void = () => {};
  /** Where you look from the saddle (rad, from the horse's way): the view behind you shares it (world/horseCam.ts) */
  look = { yaw: 0, pitch: 0 };
  /** The horse you ride ran into the edge of the game this frame (main.ts says so) */
  atEdge = false;
  /** Asked to jump too slow for it: it snorts (you hear that the key was heard) */
  onBalk: (at: THREE.Vector3) => void = () => {};
  /** Someone gets on or off a horse (`mine`: you do) */
  onSaddle: (at: THREE.Vector3, up: boolean, mine: boolean) => void = () => {};
  /** A hoof landed at a gallop on soft ground: a little dust there. */
  onDust: (at: THREE.Vector3) => void = () => {};
  /** A hoof lands there, the horse going along that yaw (a camera's): its print in the snow (main.ts) */
  onHoof: ((x: number, y: number, z: number, yaw: number) => void) | null = null;
  /** You spurred the horse you ride into a gallop (world/horseFeel.ts: a snort or a whinny). */
  onSpur: (at: THREE.Vector3) => void = (at) => {
    if (Math.random() < 0.5) snort(at);
  };
  /** A horse called with a whistle (world/horseCall.ts): where it runs at `ms` on the shared clock, or null. */
  called: (i: number, ms: number) => { x: number; z: number; heading: number; speed: number } | null = () => null;
  /** Whether this page may get on horse i (one called by someone else waits for them: world/horseCall.ts). */
  mayMount: (i: number) => boolean = () => true;

  /** It breathes out in the cold, near by (main.ts sets this: world/effects.ts breath): from where, which way, how hard (0..1). */
  onBreath: ((at: THREE.Vector3, way: THREE.Vector3, hard: number) => void) | null = null;
  /** Compiles the shaders of something new before it is shown (main.ts). */
  prepare: (o: THREE.Object3D, shadow?: boolean) => unknown = () => {};
  private fine: THREE.WebGLRenderer | null = null; // Medium and up: the renderer the finer horses' pictures are for

  constructor(private world: World) {
    for (const h of this.horses) this.group.add(h.group);
    void horseInTime().then((scene) => {
      paintWhole(scene, JOINTS, ['Reins']); // two draw calls a horse (the reins hide: pose)
      scene.traverse((o) => (o.userData.ignoreRay = true));
      this.model = scene;
    });
  }

  /** The painted model, each horse's made from it (make). */
  private model: THREE.Object3D | null = null;

  /** Horse `h`'s own, in its colours, as you first come near: at a start far from them none is made. */
  private async make(h: Horse, ridden: boolean): Promise<void> {
    const { coat, dark, marking, pad } = HORSES.herd[h.state.i];
    const plain = (h.plain = repainted(this.model!, { Coat: coat, ...(dark && { Dark: dark }), ...(marking && { Marking: marking }), ...(pad && { Pad: pad }) }));
    h.joints = Object.fromEntries(JOINTS.map((n) => [n, plain.getObjectByName(n)]));
    if (!ridden) await Promise.resolve(this.prepare(plain)).catch(() => {}); // somebody on it: now
    h.group.add(plain);
  }

  /** On the way to (x, z) (world/jumping.ts expect): the horses that stand there made ready, on Medium and up the finer ones too. */
  async expect(x: number, z: number): Promise<void> {
    const fine = this.fine;
    if (!this.model) return;
    await Promise.all(this.horses.map(async (h, i) => {
      const { loop: [[hx, hz]], yaw } = HORSES.herd[i];
      if (yaw === undefined || Math.hypot(hx - x, hz - z) > FINE_M) return;
      await Promise.all([!h.plain && this.make(h, false), fine && !h.fine && h.wants !== Infinity && this.refine(h, fine)]);
    }));
  }

  private get now(): number {
    return performance.now() / 1000 + this.offset;
  }

  /** ms on the shared clock (the server's, once it said its time), as a call is timed (world/horseCall.ts). */
  sharedMs(): number {
    return this.now * 1000;
  }

  /** Horse i as it is drawn: its place, the way it faces, its speed, and its body's rise, pitch, lean and jump (null: none). */
  body(i: number): { x: number; y: number; z: number; yaw: number; speed: number; bounce: number; rock: number; lean: number; jump: number; state: HorseState } | null {
    const h = this.horses[i];
    return h ? { x: h.x, y: h.y, z: h.z, yaw: h.yaw, speed: h.speed, bounce: h.bounce, rock: h.rock, lean: h.lean, jump: h.jump, state: h.state } : null;
  }

  /** A horse within reach that someone else rides at a walk or slower, with nobody behind them, or -1 (world/horseCall.ts). */
  behindNear(x: number, z: number, me: string, slow: number): number {
    let best = -1;
    let bestD = HORSES.reach;
    this.horses.forEach((h, i) => {
      const d = Math.hypot(h.x - x, h.z - z);
      if (h.state.rider && h.state.rider !== me && !h.state.pillion && i !== this.mounted && Math.abs(h.speed) <= slow && d < bestD) [best, bestD] = [i, d];
    });
    return best;
  }

  /** Line up with the server's clock (ms since 1970), so all players see the horses in the same place. */
  setClock(serverMs: number): void {
    this.offset = serverMs / 1000 - performance.now() / 1000;
  }

  /** Who rides which horse and where the ridden and parked ones are (from the server). */
  setAll(list: HorseState[], me: string): void {
    for (const s of list) {
      const index = s.i;
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= this.horses.length) continue;
      const h = this.horses[index];
      if (!h) continue;
      if (index === this.mounted && s.rider === me) {
        h.state.pillion = s.pillion ?? null; // yours: you move it, the server says who sits behind you
        continue;
      }
      const was = h.state;
      h.state = { ...s, i: index };
      if (!was.parked && !was.rider && (s.parked || s.rider)) Object.assign(h, { x: s.x, z: s.z, yaw: s.yaw }); // from its walk: no slide
      if (s.rider !== was.rider) h.track.clear();
    }
  }

  /** The horses in a tick taken at the server's time `st`: who rides which, where the ridden ones go. */
  receive(list: HorseSample[], st: number, me: string): void {
    for (const { age, ...s } of list) {
      if (s.i === this.mounted && s.rider === me) {
        const h = this.horses[s.i];
        if (h) h.state.pillion = s.pillion ?? null; // yours: you move it, the server says who sits behind you
        continue;
      }
      this.setAll([s], me);
      if (s.rider) this.horses[s.i]?.track.push(st - age, [s.x, s.z, s.yaw, s.speed, s.jump], null);
    }
  }

  /**
   * Horses gone out of this page's sight (ridden into, or left in, a home it may not see into): back on their walks, as a
   * page that joins then sees them (its welcome leaves them out), until a state of theirs comes again.
   */
  outOfSight(ids: number[]): void {
    for (const i of ids) {
      const h = this.horses[i];
      if (!h || i === this.mounted) continue;
      h.state = { ...h.state, rider: null, parked: false, speed: 0, jump: 0 };
      h.track.clear();
    }
  }

  /** Alone, now and then (world/jumping.ts): a horse of the course's own, left somewhere, is back in its bay by the server's rule; (x, z): you. */
  strays(x: number, z: number): void {
    const now = performance.now();
    this.horses.forEach((h, i) => {
      const away = h.state.parked && !h.state.rider && i !== this.mounted && HORSES.herd[i].yaw !== undefined && !this.called(i, this.sharedMs());
      if (!away) return void (h.since = undefined);
      h.since ??= now;
      const [bx, bz] = HORSES.herd[i].loop[0];
      if (!goesHome(now - h.since, Math.hypot(h.x - x, h.z - z)) || [{ x, z }, ...this.horses].some((o) => o !== h && Math.hypot(o.x - bx, o.z - bz) < STRAY.room)) return;
      h.state = { ...h.state, parked: false };
      h.since = undefined;
    });
  }

  /** Back to their walks (playing alone). */
  reset(): void {
    for (const h of this.horses) h.state = { ...h.state, rider: null, parked: false, speed: 0, jump: 0, pillion: null };
    this.mounted = -1;
  }

  /** The horse within reach of a point that nobody rides, or -1. */
  nearest(x: number, z: number): number {
    let best = -1;
    let bestD = HORSES.reach;
    this.horses.forEach((h, i) => {
      const d = Math.hypot(h.x - x, h.z - z);
      if (!h.state.rider && this.mayMount(i) && d < bestD) [best, bestD] = [i, d];
    });
    return best;
  }

  /** You get on horse i (alone right away; in multiplayer once the server says so). */
  mount(i: number, me: string): void {
    const h = this.horses[i];
    this.mounted = i;
    h.state = { ...h.state, rider: me, parked: false, x: h.x, z: h.z, yaw: h.yaw, speed: 0, jump: 0 };
    h.speed = 0;
    this.look = { yaw: 0, pitch: 0 };
    this.jumpT = -1;
    this.ring?.clear();
    h.sat = true;
    this.onSaddle(h.group.position, true, true);
  }

  /** You get off: it stays where it is. Returns where you stand (beside its left shoulder). */
  dismount(): { x: number; z: number; y: number } | null {
    const h = this.horses[this.mounted];
    if (!h) return null;
    this.mounted = -1;
    h.jump = 0;
    h.state = { ...h.state, rider: null, parked: true, x: h.x, z: h.z, yaw: h.yaw, speed: 0, jump: 0 };
    h.speed = 0;
    h.sat = false;
    this.onSaddle(h.group.position, false, true);
    const sx = Math.cos(h.yaw);
    const sz = -Math.sin(h.yaw);
    return { x: h.x + sx * 0.9, z: h.z + sz * 0.9, y: h.y };
  }

  /**
   * The saddle of the horse someone else rides, as drawn this frame (it rises, falls and rocks with
   * the horse), and the way the horse faces: their figure sits there (net/avatars.ts). Null when
   * they ride none. `horse`: what the rider's seat follows (net/swat.ts): the stirrups' treads in the
   * world (left, right), the gait's phase and blend, and the body's rise, pitch, roll and jump.
   */
  seat(rider: string): { x: number; y: number; z: number; yaw: number; horse: RiderFeel } | null {
    let i = this.horses.findIndex((h) => h.state.rider === rider);
    // Behind someone's rider (world/horseCall.ts): on the horse's back, legs hanging by its flanks; on your own horse too.
    const back = i < 0 && (i = this.horses.findIndex((h) => h.state.pillion === rider)) >= 0;
    if (i < 0 || (i === this.mounted && !back)) return null;
    return this.seatAt(i, back);
  }

  /** Your own seat on the horse you ride, as seat() gives the others' (your figure there: world/horseCam.ts); null on foot. */
  mySeat(): { x: number; y: number; z: number; yaw: number; horse: RiderFeel } | null {
    return this.mounted >= 0 ? this.seatAt(this.mounted) : null;
  }

  /** Out of breath: it only trots until it has some back. */
  get winded(): boolean {
    return this.blown;
  }

  /** How much of a gallop the horse you ride is in (0..1), as its legs are blended. */
  get gallopWeight(): number {
    return this.horses[this.mounted]?.weights[2] ?? 0;
  }

  /** `back`: the seat behind the saddle (world/horseCall.ts). */
  private seatAt(i: number, back = false): { x: number; y: number; z: number; yaw: number; horse: RiderFeel } {
    const h = this.horses[i];
    h.group.updateMatrixWorld();
    const p = this.seatPoint.set(0, back ? SADDLE + PILLION.dy : SADDLE, back ? PILLION.z : 0.01).applyMatrix4(h.group.matrixWorld);
    const f = this.feel;
    const sz = back ? PILLION.z : STIRRUP.z, sy = back ? STIRRUP.y + 0.08 : STIRRUP.y;
    f.stirrups[0].set(STIRRUP.x, sy, sz).applyMatrix4(h.group.matrixWorld);
    f.stirrups[1].set(-STIRRUP.x, sy, sz).applyMatrix4(h.group.matrixWorld);
    Object.assign(f, { gait: h.gait, trot: h.weights[1], gallop: h.weights[2], speed: h.speed, bounce: h.bounce, pitch: h.group.rotation.x, roll: h.group.rotation.z, jump: h.jump, nod: h.nod, fold: h.leap.mode || h.leap.fold ? h.leap.fold : undefined });
    if (!back && h.joints.Reins && !h.reins) h.reins = h.plainReins = new LiveReins(h.joints.Reins, h.group);
    f.reins = back ? undefined : h.reins?.hold;
    f.behind = back;
    f.helmet = helmet(HELMET);
    return { x: p.x, y: p.y, z: p.z, yaw: h.yaw, horse: f };
  }

  private seatPoint = new THREE.Vector3();
  private feel: RiderFeel = { stirrups: [new THREE.Vector3(), new THREE.Vector3()], gait: 0, trot: 0, gallop: 0, speed: 0, bounce: 0, pitch: 0, roll: 0, jump: 0 };

  /** The horse you ride: where it is, for your own state, the map and the prompt. */
  get ridden(): { x: number; y: number; z: number; yaw: number; speed: number; jump: number; i: number; rock: number; lean: number } | null {
    const h = this.horses[this.mounted];
    return h ? { x: h.x, y: h.y, z: h.z, yaw: h.yaw, speed: h.speed, jump: h.jump, i: this.mounted, rock: h.rock, lean: h.lean } : null;
  }

  /** One frame in the saddle: speed up, slow down, steer, jump; it stops against walls and hedges. */
  ride(dt: number, input: RideInput): void {
    const h = this.horses[this.mounted];
    if (!h) return;
    if (this.jumpT < 0 && this.ring?.course.inRing(h.x, h.z, 0.4)) return this.rideRing(dt, h, this.ring, input);
    this.ring?.clear();
    // A gallop takes breath; out of it, it only trots until it has some back.
    const galloping = input.gallop && !this.blown && input.throttle > 0.05;
    this.stamina = Math.min(1, Math.max(0, this.stamina + (galloping && h.speed > HORSES.trot ? -HORSES.stamina.drain : HORSES.stamina.regen) * dt));
    if (this.stamina <= 0) this.blown = true;
    else if (this.blown && this.stamina >= HORSES.stamina.resume) this.blown = false;
    const top = galloping ? HORSES.gallop : this.jumpT >= 0 ? Math.max(HORSES.trot, h.speed) : HORSES.trot; // (off the ground it keeps its pace)
    const want = input.throttle > 0.05 ? top * Math.min(1, input.throttle * 1.2) : input.brake > 0.05 ? -0.8 : 0;
    const rate = want > h.speed ? (galloping ? 3.2 : 2.4) : 4.5;
    const was = h.speed;
    h.speed += Math.sign(want - h.speed) * Math.min(Math.abs(want - h.speed), rate * dt);
    if (was <= HORSES.trot && h.speed > HORSES.trot + 0.5) this.onSpur(h.group.position);
    // Turns on the spot when standing, wider at a gallop; it leans into the turn.
    const turn = input.steer * (1.9 - 0.11 * Math.abs(h.speed));
    h.yaw -= turn * dt;
    h.lean += (Math.max(-0.14, Math.min(0.14, turn * h.speed * 0.02)) - h.lean) * (1 - Math.exp(-dt * 5));
    // A jump: up and over in `time` seconds, from a trot or faster.
    if (input.jump && this.jumpT < 0) {
      if (h.speed >= HORSES.jump.minSpeed) {
        this.jumpT = 0;
        hoof(h.group.position, false, 1); // it pushes off with both hind legs
      } else this.onBalk(h.group.position);
    }
    if (this.jumpT >= 0) {
      this.jumpT += dt;
      const f = this.jumpT / HORSES.jump.time;
      h.jump = f < 1 ? HORSES.jump.height * 4 * f * (1 - f) : 0;
      if (f >= 1) {
        this.jumpT = -1;
        hoof(h.group.position, false, 1.4); // landing
      }
    }
    const x = h.x + Math.sin(h.yaw) * h.speed * dt;
    const z = h.z + Math.cos(h.yaw) * h.speed * dt;
    // In the air it clears what is lower than its belly is high, but never the edge of the game
    // (shared/bounds.mjs), however high it jumps: there it stops, as at a wall too tall to jump.
    this.atEdge = !this.world.boxInBounds(x, z, h.yaw, 1.1, 0.35, { x: h.x, z: h.z, yaw: h.yaw });
    // (nor onto the planks up to the big ramp in the woods: those are for bikes and feet)
    if (!this.atEdge && !this.world.onRamp(x, z, h.y) && this.world.boxFree(x, z, h.yaw, 1.1, 0.35, h.y + 0.4 + h.jump, h.y + 1.7 + h.jump, `horse-${h.state.i}`)) [h.x, h.z] = [x, z];
    else h.speed *= 0.3;
    h.y = this.world.groundAt(h.x, h.z, h.y + 0.5, 0.4).y;
    Object.assign(h.state, { x: h.x, z: h.z, yaw: h.yaw, speed: h.speed, jump: h.jump });
  }

  /** One frame in the jumping ring (world/jumpRide.ts has how it goes there): a canter, no breath spent, and near a fence it does the fine part itself. */
  private rideRing(dt: number, h: Horse, ring: JumpRide, input: RideInput): void {
    this.stamina = Math.min(1, this.stamina + HORSES.stamina.regen * dt);
    if (this.blown && this.stamina >= HORSES.stamina.resume) this.blown = false;
    const s = ring.step(dt, h.x, h.z, h.yaw, h.speed, input), flying = !!ring.air || s.event === 'land';
    const was = h.speed;
    h.speed += Math.sign(s.want - h.speed) * Math.min(Math.abs(s.want - h.speed), s.rate * dt);
    if (was <= HORSES.trot && h.speed > HORSES.trot + 0.5) this.onSpur(h.group.position);
    const turn = (flying ? 0 : input.steer * (1.9 - 0.11 * Math.abs(h.speed))) - s.turn;
    h.yaw -= turn * dt;
    h.lean += (Math.max(-0.14, Math.min(0.14, turn * h.speed * 0.02)) - h.lean) * (1 - Math.exp(-dt * 5));
    h.jump = s.height;
    if (s.event) {
      if (s.event === 'off') hoof(h.group.position, false, 1); // it pushes off with both hind legs
      else if (s.event === 'land') hoof(h.group.position, false, 1.4);
      this.onRing(s.event, h.group.position);
    } else if (input.jump && !ring.near && !flying && h.speed >= HORSES.jump.minSpeed) {
      this.jumpT = 0; // no fence ahead: a jump for the fun of it, as anywhere
      hoof(h.group.position, false, 1);
    }
    const x = h.x + Math.sin(h.yaw) * h.speed * dt;
    const z = h.z + Math.cos(h.yaw) * h.speed * dt;
    this.atEdge = false;
    // The poles are no wall to a horse in the air over them (world/jumping.ts has which fall); the wings and the rail are.
    const mine = `horse-${h.state.i}`;
    const free = (ax: number, az: number) => this.world.boxFree(ax, az, h.yaw, 1.1, 0.35, h.y + 0.4 + h.jump, h.y + 1.7 + h.jump, (key) => key === mine || (flying && key.startsWith('jump-pole')));
    if (free(x, z)) [h.x, h.z] = [x, z];
    else {
      // It slides along a wing or the rail, slower.
      const at = beside(free, x, z, h.yaw);
      if (at) [h.x, h.z] = [at.x, at.z];
      h.speed *= at?.along ? Math.exp(-dt * 3) : 0.3;
    }
    h.y = this.world.groundAt(h.x, h.z, h.y + 0.5, 0.4).y;
    Object.assign(h.state, { x: h.x, z: h.z, yaw: h.yaw, speed: h.speed, jump: h.jump });
  }

  /** How horse `h` goes over a jump, with what this page knows of it: yours from its riding, another's from the fence it comes to and its height. */
  private leapOf(h: Horse, dt: number, gait: number, own: number): number {
    const ring = this.ring, mine = h.state.i === this.mounted, leap = h.leap;
    if (!h.state.rider) return leap.step(dt, 0, 0, null, null, false, gait, own);
    if (mine && this.jumpT >= 0) return leap.step(dt, h.jump, h.speed, null, { t: this.jumpT, jump: { rise: HORSES.jump.height, time: HORSES.jump.time } }, false, gait, own);
    if (!ring?.course.inRing(h.x, h.z, 1)) return leap.step(dt, h.jump, h.speed, null, null, false, gait, own);
    leap.slack = mine && ring.air ? { clean: 0, touch: 0.12, fall: 0.2 }[ring.air.how] : 0;
    if (mine) return leap.step(dt, h.jump, h.speed, ring.near && !ring.halt ? ring.near : null, ring.air, !!ring.halt, gait, own);
    const near = h.jump > 0.004 ? null : ahead(ring.course, ring.size, ring.down, h.x, h.z, h.yaw, h.speed);
    return leap.step(dt, h.jump, h.speed, near, null, false, gait, own);
  }

  /** The view from the saddle: it rises and falls and leans with the horse; `turn` and `tilt` (rad) look round. */
  saddleView(camera: THREE.PerspectiveCamera, turn: number, tilt: number): void {
    const h = this.horses[this.mounted];
    if (!h) return;
    this.look.yaw = Math.max(-2.2, Math.min(2.2, this.look.yaw - turn));
    this.look.pitch = Math.max(-1.2, Math.min(1.2, this.look.pitch + tilt));
    const back = -0.01 + Math.sin(h.rock) * 0.2; // the saddle swings fore and aft as the gallop rocks
    camera.position.set(h.x - Math.sin(h.yaw) * back, h.y + h.jump + SADDLE + EYE + h.bounce * 0.8, h.z - Math.cos(h.yaw) * back);
    camera.rotation.set(this.look.pitch - h.rock * 0.5, h.yaw + Math.PI + this.look.yaw, -h.lean * 0.6, 'YXZ');
  }

  /** Those somebody rides, as they are drawn. */
  riders(): { x: number; z: number }[] {
    return this.horses.filter((h) => h.state.rider !== null || h.state.i === this.mounted);
  }

  /** Every horse within `r` m of `at`, each the same object from frame to frame: where it treads (world/treaders.ts). */
  treading(at: { x: number; z: number }, r: number, by: (who: object, x: number, y: number, z: number) => void): void {
    for (const h of this.horses) if (Math.abs(h.x - at.x) < r && Math.abs(h.z - at.z) < r) by(h, h.x, h.y + h.jump, h.z);
  }

  /** Those somebody rides, one by one: the hooves at y, off the ground in a jump. */
  eachRidden(fn: (i: number, x: number, y: number, z: number, yaw: number) => void): void {
    this.horses.forEach((h, i) => {
      if (h.state.rider !== null || i === this.mounted) fn(i, h.x, h.y + h.jump, h.z, h.yaw);
    });
  }

  /** For the minimap. */
  blips(): { x: number; y: number; z: number }[] {
    return this.horses.map((h) => ({ x: h.x, y: h.y, z: h.z }));
  }

  /** Every frame: where each horse is and how it moves; `eye`: where you listen from; `fine`: on Medium and up the renderer, for the finer horses. */
  update(dt: number, eye: THREE.Vector3, fine: THREE.WebGLRenderer | null = null): void {
    const now = this.now;
    this.fine = fine;
    let made = false; // one a frame, but the ridden
    this.horses.forEach((h, i) => {
      const s = h.state;
      let grazing = 0;
      let run: { x: number; z: number; heading: number; speed: number } | null = null;
      const yawBefore = h.yaw;
      if (h.sat !== !!s.rider) {
        if (h.sat !== undefined && i !== this.mounted) this.onSaddle(h.group.position, !!s.rider, false);
        h.sat = !!s.rider;
      }
      if (i === this.mounted) {
        // Yours: ride() moves it.
      } else if (!s.rider && (run = this.called(i, now * 1000))) {
        // Called with a whistle (world/horseCall.ts): on its way to its caller, then waiting there.
        [h.x, h.z, h.yaw, h.speed] = [run.x, run.z, run.heading, run.speed];
        h.y = this.world.groundAt(h.x, h.z, h.y + 0.5, 0.4).y;
      } else if (s.rider) {
        // Someone else rides it: where their states put it at the drawing time.
        if (h.track.at(netClock.time, this.drawn)) [h.x, h.z, h.yaw, h.speed, h.jump] = this.drawn;
        h.y = this.world.groundAt(h.x, h.z, h.y + 0.5, 0.4).y;
      } else if (s.parked) {
        // Left here: it grazes, now and then looking up (after the last few steps, if someone just got off it).
        const k = Math.hypot(s.x - h.x, s.z - h.z) < 5 ? 1 - Math.exp(-dt * 8) : 1;
        h.x += (s.x - h.x) * k;
        h.z += (s.z - h.z) * k;
        h.yaw += Math.atan2(Math.sin(s.yaw - h.yaw), Math.cos(s.yaw - h.yaw)) * k;
        Object.assign(h, { speed: 0, jump: 0 });
        grazing = Math.sin(now * 0.07 + i * 2) > -0.6 ? 1 : 0;
        h.y = this.world.groundAt(h.x, h.z, 0.5, 0).y;
      } else {
        const p = horseOnLoop(i, now);
        // The finer one steps round to where it goes; its hooves hold on to the ground.
        if (!Number.isNaN(p.heading)) h.yaw = h.reins && h.reins === h.fineReins ? h.yaw + Math.max(-1.6 * dt, Math.min(1.6 * dt, around(p.heading - h.yaw))) : p.heading;
        h.speed = p.grazing === 0 && HORSES.herd[i].yaw === undefined ? HORSES.speed : 0;
        [h.x, h.z] = [p.x, p.z];
        grazing = p.grazing;
        h.y = this.world.groundAt(h.x, h.z, 0.5, 0).y;
      }
      // Others lean into their turns too.
      if (i !== this.mounted && dt > 0) {
        const turnRate = Math.atan2(Math.sin(h.yaw - yawBefore), Math.cos(h.yaw - yawBefore)) / dt;
        h.lean += (Math.max(-0.14, Math.min(0.14, -turnRate * h.speed * 0.02)) - h.lean) * (1 - Math.exp(-dt * 5));
      }
      // Lowering or raising the head takes a moment.
      h.grazing += Math.sign(grazing - h.grazing) * Math.min(Math.abs(grazing - h.grazing), dt / BLEND);
      const ridden = i === this.mounted || !!s.rider, seen = ridden || Math.hypot(h.x - eye.x, h.y - eye.y, h.z - eye.z) < (fine ? SEEN : SEEN_LOW);
      if (seen && !h.plain && this.model && (ridden || !made)) {
        void this.make(h, ridden);
        made = true;
      }
      if ((h.group.visible = seen)) this.pose(h, dt, now, eye);
      else {
        h.group.position.set(h.x, h.y, h.z);
        h.group.rotation.set(0, h.yaw, 0, 'YXZ');
      }
      // A block where the horse stands, so you can't walk through it.
      const fx = Math.sin(h.yaw);
      const fz = Math.cos(h.yaw);
      const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [h.x + fx * (0.15 + a * 1.15) + fz * b * 0.3, h.z + fz * (0.15 + a * 1.15) - fx * b * 0.3]);
      this.world.setMoving(`horse-${i}`, i === this.mounted ? null : ring, h.y, h.y + 1.7);
    });
  }

  /** Which of its two forms it has now; the finer one is fetched as you first come near it. */
  private wear(h: Horse, eye: THREE.Vector3, dt: number): FineHorse | null {
    const on = !!this.fine && !!h.fine;
    if (this.fine && !h.fine && (h.wants = (h.wants ?? 0) - dt) <= 0 && h.plain && h.group.position.distanceTo(eye) < FINE_M) {
      void this.refine(h, this.fine);
    }
    if (h.plain && h.plain.visible === on) {
      h.plain.visible = !on;
      if (h.fine) h.fine.model.visible = on;
      for (const r of [h.plainReins, h.fineReins]) if (r) r.mesh.visible = false;
      h.reins = on ? h.fineReins : h.plainReins;
    }
    return on ? h.fine! : null;
  }

  /** Its finer form, asked for once; again in a while when that failed. */
  private async refine(h: Horse, renderer: THREE.WebGLRenderer): Promise<void> {
    h.wants = Infinity;
    await this.fetchFine(h, renderer).catch(() => void (h.wants = 20));
  }

  private async fetchFine(h: Horse, renderer: THREE.WebGLRenderer): Promise<void> {
    const { DRESSES, FineHorse, horseFiles } = await import('./horseFine');
    const fine = new FineHorse(await horseFiles(renderer), DRESSES[h.state.i % DRESSES.length]);
    fine.model.visible = false;
    h.group.add(fine.model);
    await Promise.all([this.prepare(fine.model), this.prepare(fine.shadows(), true)]);
    h.fineReins = new LiveReins(fine.bit, h.group, fine.reins);
    h.fine = fine;
  }

  /** The finer horse for this frame (world/horseGait.ts has its joints): the back and the neck as the rider and the view have them, hooves as they land. */
  private poseFine(h: Horse, f: FineHorse, dt: number, eye: THREE.Vector3): void {
    const v = Math.abs(h.speed), way = this.way;
    if (dt > 0) h.turn += (Math.max(-3, Math.min(3, around(h.yaw - (Number.isNaN(h.wore) ? h.yaw : h.wore)) / dt)) - h.turn) * (1 - Math.exp(-dt * 12));
    h.wore = h.yaw;
    const c = f.carry(h.gait, dt, h.speed, h.turn, h.weights), air = h.jump > 0.05, rising = h.jump >= h.lastJump, leap = h.leap;
    c.gait = this.leapOf(h, dt, c.gait, f.strides(h.speed, h.weights));
    if (leap.mode) for (const k of ['bounce', 'rock', 'nod'] as const) c[k] *= leap.mode === 2 ? 0.25 : 0.6; // the jump has its own
    c.nod += leap.nod;
    [h.gait, h.bounce, h.rock, h.nod, h.lastJump] = [c.gait, c.bounce - leap.sink, c.rock, c.nod - c.moving * h.weights[2] * 0.18, h.jump];
    // On a bank each hoof stands as high as the ground is there, and the body goes with the slope between them.
    const near = Math.hypot(h.x - eye.x, h.z - eye.z) < 40, ground = near ? (x: number, z: number): number => this.world.groundAt(x, z, h.y + 0.5, 0.4).y : () => h.y;
    const fx = Math.sin(h.yaw) * 0.62, fz = Math.cos(h.yaw) * 0.62;
    const slope = near && !air ? Math.max(-0.3, Math.min(0.3, Math.atan2(ground(h.x - fx, h.z - fz) - ground(h.x + fx, h.z + fz), 1.24))) : 0;
    h.slope += (slope - h.slope) * (1 - Math.exp(-dt * 7));
    h.group.position.set(h.x, h.y + h.jump + h.bounce - c.moving * 0.03, h.z);
    h.group.rotation.set(c.rock + h.slope + leap.pitch, h.yaw, h.lean + c.sway, 'YXZ');
    const far = h.group.position.distanceTo(eye);
    h.fidget -= dt;
    if (h.fidget <= 0) {
      h.fidget = 4 + Math.random() * 9;
      if (v < 1 && Math.random() < 0.15 && far < 25) snort(h.group.position);
    }
    const ridden = !!h.state.rider;
    Object.assign(way, { speed: h.speed, turn: h.turn, gait: h.gait, nod: c.nod, grazing: h.grazing, jump: h.jump, rising, leap, ridden, shaking: v < 1 && h.fidget > 8.6, look: !ridden && far < 9 ? eye : null });
    way.weights = h.weights;
    for (const { leg, at } of f.step(dt, h.group, h.yaw, ground, way, far)) {
      if (far > 35 || v < 0.3) continue;
      const hard = /pav|road|terrace|concrete|kerb/.test(this.world.groundAt(at.x, at.z, h.y + 0.5, 0.4).mat ?? '');
      hoof(at, hard, Math.min(1.2, 0.4 + v * 0.1));
      this.onHoof?.(at.x, at.y, at.z, h.yaw + Math.PI);
      if (leg === 2 && h.weights[2] > 0.5 && !hard) this.onDust(at.clone().setY(at.y + 0.05)); // behind a hind hoof at a gallop
    }
    h.reins?.draw(dt, c.nod, 1 - 0.7 * h.weights[2] * c.moving, far < REINS_FAR);
    // At rest a breath every four seconds or so, at a gallop one with every stride.
    if (this.onBreath && far < 22 && (h.breath -= dt) <= 0) {
      const hard = Math.min(1, v / 8);
      h.breath = v > 5.7 ? 0.48 : (4.4 - 3.4 * Math.min(1, v / 4.5)) * (0.85 + 0.3 * Math.random());
      const at = f.nose.getWorldPosition(new THREE.Vector3());
      this.onBreath(at, f.nose.getWorldDirection(new THREE.Vector3()), hard);
    }
  }

  private way: HorseWay = { speed: 0, turn: 0, gait: 0, weights: [1, 0, 0], nod: 0, grazing: 0, jump: 0, rising: false, ridden: false, shaking: false, look: null };

  /** Legs by gait (blended), lower legs folding as they swing forward, the body, neck, head, ears and tail. */
  private pose(h: Horse, dt: number, now: number, eye: THREE.Vector3): void {
    const v = Math.abs(h.speed);
    const j = h.joints;
    h.reins?.take();
    const target = gaitWeights(v);
    for (let g = 0; g < 3; g++) h.weights[g] += (target[g] - h.weights[g]) * (1 - Math.exp(-dt * 6));
    const w = h.weights;
    const fine = this.wear(h, eye, dt);
    if (fine) return this.poseFine(h, fine, dt, eye);
    const stride = w[0] * GAITS[0].stride + w[1] * GAITS[1].stride + w[2] * GAITS[2].stride;
    h.gait += (v / stride) * Math.PI * 2 * dt * Math.sign(h.speed || 1);
    const moving = Math.min(1, v / 0.4);
    const air = h.jump > 0.05;
    const listen = h.group.position.distanceTo(eye) < 35;
    const main = w[2] > 0.5 ? 2 : w[1] > 0.5 ? 1 : 0; // the gait it is mostly in, for its footfalls
    LEGS.forEach((leg, k) => {
      const front = leg[0] === 'F';
      const upper = j[`Leg_${leg}`];
      const lower = j[`Shin_${leg}`];
      if (air) {
        // Over a jump: forelegs tucked up, hind legs trailing.
        if (upper) upper.rotation.x = front ? -0.9 : 0.6;
        if (lower) lower.rotation.x = (front ? FOLD.F : FOLD.B) * 1.5;
        return;
      }
      // Each gait's swing for this leg, weighted: where the leg is, and how far its lower leg is folded.
      let swing = 0;
      let fold = 0;
      for (let g = 0; g < 3; g++) {
        if (w[g] < 0.001) continue;
        const phase = h.gait + GAITS[g].phase[k] * Math.PI * 2;
        swing += w[g] * Math.sin(phase) * GAITS[g].swing;
        fold += w[g] * Math.max(0, -Math.cos(phase)) * GAITS[g].fold; // most folded half way through the swing forward
      }
      if (upper) upper.rotation.x = swing * moving;
      if (lower) lower.rotation.x = (front ? FOLD.F : FOLD.B) * fold * moving;
      // Heard as it lands: when the leg is furthest forward (its phase passes 3/2 pi).
      const tau = Math.PI * 2;
      const p = ((((h.gait + GAITS[main].phase[k] * tau) % tau) + tau) % tau);
      const last = h.footfall[k];
      h.footfall[k] = p;
      if (listen && v > 0.3 && last < Math.PI * 1.5 && p >= Math.PI * 1.5) {
        const at = h.group.position;
        const hard = /pav|road|terrace|concrete|kerb/.test(this.world.groundAt(at.x, at.z, at.y + 0.5, 0.4).mat ?? '');
        hoof(at, hard, Math.min(1.2, 0.4 + v * 0.1));
        if (this.onHoof && lower) {
          // From the knee down along the shin to the ground.
          const knee = lower.getWorldPosition(new THREE.Vector3());
          const down = new THREE.Vector3(0, -1, 0).transformDirection(lower.matrixWorld);
          const reach = down.y < -0.3 ? Math.min(0.9, (knee.y - at.y) / -down.y) : 0.5;
          this.onHoof(knee.x + down.x * reach, at.y, knee.z + down.z * reach, h.yaw + Math.PI);
        }
        // A hind hoof (BL, BR) at a gallop on soft ground: a little dust behind it.
        if (w[2] > 0.5 && !hard && k % 2 === 0) {
          const side = k === 0 ? 0.22 : -0.22;
          const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
          this.onDust(new THREE.Vector3(h.x - fx * 0.8 + fz * side, h.y + 0.05, h.z - fz * 0.8 - fx * side));
        }
      }
    });
    // The body: a walk sways a little, a trot bounces twice a stride, a gallop rocks once a stride.
    h.bounce = moving * (w[0] * 0.015 * Math.abs(Math.sin(h.gait * 2)) + w[1] * 0.06 * Math.max(0, Math.sin(h.gait * 2)) + w[2] * 0.1 * Math.max(0, Math.sin(h.gait + 0.6)));
    h.rock = moving * w[2] * Math.sin(h.gait) * 0.07;
    const sway = moving * w[0] * Math.sin(h.gait) * 0.02;
    // Over a jump the body tips nose up on the way up, nose down on the way down.
    const tip = air ? (h.jump >= h.lastJump ? -0.12 : 0.1) : 0;
    h.lastJump = h.jump;
    h.group.position.set(h.x, h.y + h.jump + h.bounce - moving * 0.03, h.z);
    h.group.rotation.set(h.rock + tip, h.yaw, h.lean + sway, 'YXZ');
    // Neck and head: down to the grass while grazing (chewing a little); nodding as it walks, stretched out at a gallop.
    const g = h.grazing * h.grazing * (3 - 2 * h.grazing);
    const nod = moving * (w[0] * Math.sin(h.gait * 2 + 0.5) * 0.05 + w[1] * Math.sin(h.gait * 2) * 0.03 + w[2] * (0.18 + Math.sin(h.gait + 1.2) * 0.1));
    h.nod = nod - moving * w[2] * 0.18;
    if (j.Neck) j.Neck.rotation.x = g * GRAZE + nod;
    if (j.Reins) j.Reins.visible = g < 0.3; // a rigid piece: it can't follow the head down to the grass
    // Now and then: an ear flicks, the head shakes, a snort.
    h.fidget -= dt;
    if (h.fidget <= 0) {
      h.fidget = 4 + Math.random() * 9;
      if (v < 1 && Math.random() < 0.15 && h.group.position.distanceTo(eye) < 25) snort(h.group.position);
    }
    const shaking = v < 1 && h.fidget > 8.6;
    if (j.Head) j.Head.rotation.set(g * HEAD + (g > 0.9 ? Math.sin(now * 3 + h.state.i) * 0.05 : 0) + moving * w[2] * 0.15, 0, shaking ? Math.sin(now * 25) * 0.15 : 0);
    j.Ear_L?.rotation.set(h.fidget % 4 < 0.4 ? -0.5 : 0, 0, 0);
    j.Ear_R?.rotation.set(-Math.max(0, Math.sin(now * 0.9 + h.state.i)) * 0.25, 0, 0);
    h.reins?.draw(dt, g * GRAZE + nod, 1 - 0.7 * w[2] * moving, g < 0.3 && h.group.position.distanceToSquared(eye) < REINS_FAR ** 2);
    // The tail: up and streaming at a gallop, a swish now and then.
    j.Tail?.rotation.set(moving * w[2] * 0.6, 0, Math.sin(now * 2.2 + h.state.i) * (Math.sin(now * 0.35 + h.state.i * 2) > 0.6 ? 0.35 : 0.06));
  }
}
