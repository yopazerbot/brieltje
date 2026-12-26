import * as THREE from 'three';
import DATA from '../../shared/roofways.json';
import { roofwayPrisms, type RoofwayData } from '../../shared/roofways.mjs';
import { t } from '../i18n';
import { keyName } from '../keys';
import { key, type Control } from '../shortcuts';
import type { AtPlay, Held, Rider, ToyInput } from '../toys/held';
import type { World } from '../world/collision';
import type { LampSpot } from '../world/lampLight';
import type { LadderHold } from '../world/playground';
import { knock } from '../world/propSound';
import { windAt } from '../world/wind';
import { dayNow, seasonOn } from '../world/season';
import { puff } from '../toys/tones';
import { BalanceArc } from './balanceArc';
import { PACE as CLIMB, WayLadder } from './ladder';
import { course, Ledge, PULL } from './ledge';
import { LedgeClimber } from './ledgePose';
import type { RoofLook } from './look';
import { Balance, DECK, HANG, PACE, WayRope, type Load } from './rope';
import { RopeLook } from './ropeLook';
import { RopeWalker } from './ropePose';
import type { RoofCat } from './roofCat';
import { RopeTrim, type Trim } from './ropeTrim';
import { Slide } from './slide';
import { LooseTiles } from './tiles';
import { HighWind, ropeCreak, ropeTwang, slap } from './waySounds';

/**
 * Up a ladder, over a gutter, over a rope: the ways over the roofs round the church square, as you go over them and as
 * others are seen to, and down a cable to the square (roofs/roofs.ts fetches all this when you come near; the places are shared/roofways.json, from
 * tools/roofways.py).
 *
 * A ladder and a rope take you when you walk onto them, as the play tower's ladder does, and leave you at their end; where
 * a jute sack hangs over an edge a jump pulls you up on it (roofs/ledge.ts). On a
 * bridge a hand on either rope, everybody gets across. On a single rope you keep your balance with left and right; lose it
 * and you have it by your hands, to go on hand over hand, climb back up or let go. No gun in your hands meanwhile.
 *
 * Others need no word more in the messages: their place says that they are on a rope, how far along, and how far they swing.
 */

const EYE = 1.65;
/** s to go from standing to hanging when you slip, when you let yourself down, and to climb back up; s your hands last */
const HANGS = { slip: 0.42, down: 0.75, up: 0.95, last: 24 };
/** m aside, and m up or down, that still is on the rope */
const NEAR = { side: 0.85, up: 0.42 };
/** s the line with the keys stays */
const TELLS = 8;
/** m from which the small things are drawn, and an empty rope still moves in the wind */
const FINE = 26;
const STIRS = 55;
/** The square's ground (m), and round where the wind is heard on its roofs */
const SQUARE = { x: 530, z: -765, y: 5, r: 75 };
/** The small lights along a rope as one lamp by whoever is on it (world/lampLight.ts): how strong, m over the rope, m from them on the eye's side */
const GLOW = { strength: 1.9, up: 2.2, aside: 1.3 };
/** The months with bunting */
const SUMMER = [6, 7, 8];

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
/** A stick's rest left out */
const push = (v: number): number => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);

interface Climbing {
  on: 'ladder';
  l: WayLadder;
  s: number;
}
interface Crossing {
  on: 'rope';
  r: Rope;
  load: Load;
  /** m along it from its start, and how fast (m/s) */
  d: number;
  go: number;
  /** Which way along it you look */
  dir: 1 | -1;
  balance: Balance;
  /** On your feet, on the way down to your hands (slipped, or on purpose), hanging, on the way up */
  how: 'walk' | 'slip' | 'down' | 'hang' | 'up';
  /** How far down (0 on your feet, 1 hanging), and s your hands have held */
  k: number;
  held: number;
  /** A bridge pushed aside with left and right (eased) */
  rock: number;
  /** m since the last foot came down, and which */
  since: number;
  foot: 1 | -1;
}
interface Pulling {
  on: 'pull';
  l: Ledge;
  /** How much of it is done (0 to 1), and m along the edge */
  k: number;
  along: number;
}
interface Sliding {
  on: 'cable';
  s: Slide;
}
/** Crouched beside the cat (roofs/roofCat.ts) */
interface Stroking {
  on: 'cat';
}
type On = Climbing | Crossing | Pulling | Sliding | Stroking;

interface Rope {
  way: WayRope;
  look: RopeLook;
  /** The lights or the bunting along it */
  trim: RopeTrim | null;
  /** Still moving */
  stirs: boolean;
  /** Where its middle is */
  at: THREE.Vector3;
}
/** Someone else on a rope */
interface Other {
  r: Rope;
  load: Load;
  walker: RopeWalker;
  d: number;
  dir: 1 | -1;
  hang: number;
  since: number;
  seen: boolean;
}

export type WayHint = 'climb' | 'ladder' | 'ledge' | 'bridge' | 'rope' | 'hang' | 'slide' | 'cat' | null;

export class Ways {
  readonly group = new THREE.Group();
  /** Shut (a game of two sides): nobody gets onto a ladder or a rope. Open in Zombies: they come up there after you (shared/climbs.mjs) */
  shut = false;
  /** A game goes on here: no little lights along the ropes */
  game = false;
  /** How your figure holds the ladder or goes over the rope, for it and for the camera behind it; null off them */
  ladder: LadderHold | null = null;
  play: AtPlay | null = null;
  hint: WayHint = null;
  /** The view's movement (the setting, 0 to 1): how much of the lean and the swing it takes; and filmed from behind, or from your own eyes */
  strength = 1;
  outside = true;

  readonly ladders: WayLadder[];
  readonly ledges: Ledge[];
  readonly ropes: Rope[];
  readonly slides: Slide[];
  readonly tiles: LooseTiles;
  /** What the ropes' small lights throw on whoever is on them: a lamp a rope, out while there is nobody (shine) */
  readonly lamps: LampSpot[];
  /** Up on a ridge (roofs/roofs.ts brings it) */
  cat: RoofCat | null = null;
  private trim: Trim | 'none yet' = 'none yet';
  private trimIn = 0;
  private readonly climber = new LedgeClimber();
  private readonly theirs = new LedgeClimber();
  /** Others pulling themselves up over an edge: s they are still taken to, once they are over it */
  private readonly pulls = new Map<string, number>();
  private readonly wind = new HighWind();
  /** m your feet are up, and s that is still so (on foot) */
  private stands = { y: 0, left: 0 };
  private on: On | null = null;
  private readonly walker = new RopeWalker();
  private readonly others = new Map<string, Other>();
  private readonly arc = new BalanceArc();
  /** From where you were onto it over a few frames */
  private from = { x: 0, y: 0, z: 0 };
  private clock = 0;
  private again = 0;
  private tells = 0;
  private wasDown = false;

  /** `bulbs`: so many of the Christmas lights' glows to put along the ropes, null while there are none. */
  constructor(private readonly world: World, private readonly look: RoofLook, private readonly bulbs: (n: number) => THREE.InstancedMesh | null, low: boolean) {
    const data = DATA as unknown as RoofwayData;
    world.addPrisms(roofwayPrisms(data));
    this.ladders = data.ladders.map((l) => new WayLadder(l));
    this.ledges = data.ledges.map((l) => new Ledge(l));
    this.ropes = data.ropes.map((spec) => {
      const way = new WayRope(spec);
      const drawn = new RopeLook(way, look.rope);
      return { way, look: drawn, trim: null, stirs: false, at: drawn.mesh.geometry.boundingSphere!.center.clone() };
    });
    this.lamps = this.ropes.map(() => ({ x: 0, y: 0, z: 0, strength: 0 }));
    this.group.name = 'roof ways';
    this.slides = data.cables.map((c) => new Slide(c, look));
    this.group.add(look.root, ...this.ropes.map((r) => r.look.mesh), ...this.slides.map((s) => s.group));
    this.tiles = new LooseTiles(world, low);
    if (this.tiles.mesh) this.group.add(this.tiles.mesh);
    this.dress();
  }

  /** Lights along the ropes in the Christmas season, bunting in summer: put up and taken down as the day says. */
  private dress(): void {
    const day = dayNow();
    const want: Trim = seasonOn(day).christmas ? 'lights' : SUMMER.includes(day.m) ? 'bunting' : null;
    if (want === this.trim) return;
    for (const r of this.ropes) {
      if (r.trim) this.group.remove(r.trim.mesh);
      r.trim = RopeTrim.make(r.way, want, this.bulbs);
      if (want && !r.trim) return; // the lights aren't there yet: asked again later
      if (r.trim) this.group.add(r.trim.mesh);
    }
    this.trim = want;
  }

  /**
   * The lights along a rope shine on whoever is on it, beside the one nearest to the eye. One lamp for the hundred bulbs: the
   * things round it take the light of six lamps at most, and who walks here is lit from both sides wherever they are.
   */
  private shine(r: Rope, lamp: LampSpot, eye: { x: number; z: number }): void {
    lamp.strength = 0;
    if (this.trim !== 'lights' || this.game || !r.way.loads.length) return;
    const at = r.way.local(eye.x, eye.z)[0] / r.way.length;
    const by = r.way.loads.reduce((a, l) => (Math.abs(l.u - at) < Math.abs(a.u - at) ? l : a));
    r.way.point(by.u + clamp((at - by.u) * r.way.length, -GLOW.aside, GLOW.aside) / r.way.length, lamp);
    lamp.y += GLOW.up;
    lamp.strength = GLOW.strength * by.w;
  }

  /** On a ladder or a rope: both hands at it. */
  get busy(): boolean {
    return this.on !== null;
  }

  /** The way your figure faces there (a yaw), for the others. */
  get faces(): number | null {
    return this.ladder?.yaw ?? this.play?.yaw ?? null;
  }

  /** Something hit you (a zombie's stone): on a single rope that costs you your balance, a bridge rocks under you. */
  struck(): void {
    if (this.on?.on !== 'rope') return;
    if (this.on.r.way.spec.kind === 'single') this.on.balance.knocked();
    else this.on.r.way.kick(-0.9, Math.random() < 0.5 ? -0.5 : 0.5);
  }

  /** Let go at once: put elsewhere, flying, down. */
  drop(): void {
    if (this.on?.on === 'rope') this.leave(this.on);
    if (this.on?.on === 'cable') this.on.s.stop();
    this.on = null;
    this.ladder = null;
    this.play = this.walker.off(); // the next rope starts afresh
  }

  /** A frame of yours (src/player.ts `ways`): where the ladder or the rope has you, or null. */
  step(p: Rider, dt: number, input: ToyInput): Held | null {
    const down = input.downHeld && !this.wasDown;
    this.wasDown = input.downHeld;
    this.hint = null;
    this.stands = { y: p.feet, left: 0.25 };
    if (!this.on) {
      this.ladder = this.play = null;
      this.tiles.tread(p, dt);
      if (this.shut || this.clock < this.again) return null;
      this.on = this.take(p, input);
      if (!this.on) {
        if (!this.hint && this.cat?.near(p)) this.hint = 'cat';
        return null;
      }
      const at = this.on.on === 'ladder' ? this.on.l.at(this.on.s) : this.on.on === 'pull' ? this.on.l.at(0, 0, this.on.along) : this.on.on === 'cable' ? this.on.s.way.at(this.on.s.d) : this.on.on === 'cat' ? p : this.place(this.on);
      this.from = { x: p.x - at.x, y: p.feet - at.feet, z: p.z - at.z };
      this.tells = TELLS;
    }
    this.tells -= dt;
    if (this.on.on === 'cat') return this.stroke(dt);
    const fade = Math.exp(-dt * 8);
    this.from = { x: this.from.x * fade, y: this.from.y * fade, z: this.from.z * fade };
    return this.on.on === 'ladder' ? this.climb(this.on, p, dt, input) : this.on.on === 'pull' ? this.pull(this.on, dt) : this.on.on === 'cable' ? this.slide(this.on.s, dt, input) : this.cross(this.on, p, dt, input, down);
  }

  /** E beside the cat: you stroke it. */
  pet(p: { x: number; z: number; feet: number }): boolean {
    if (this.on || !this.cat?.start(p)) return false;
    this.on = { on: 'cat' };
    return true;
  }
  private stroke(dt: number): Held {
    const held = this.cat!.step(dt, !this.outside);
    this.play = this.cat!.pose;
    if (held.done) this.on = null;
    return held;
  }

  /** Walking onto a ladder or a rope, a jump under an edge. */
  private take(p: Rider, input: ToyInput): On | null {
    for (const l of this.ledges) {
      if (!l.reach(p.x, p.z, p.feet, p.yaw)) continue;
      if (input.jumpPressed) return { on: 'pull', l, k: 0, along: clamp(l.local(p.x, p.z)[1], 0.15, l.length - 0.15) };
      this.hint = 'ledge';
    }
    for (const l of this.ladders) {
      const s = l.grab(p, input.moveY);
      if (s !== null) return { on: 'ladder', l, s };
      if (l.atFoot(p.x, p.z, p.feet, p.yaw)) this.hint = 'climb';
    }
    for (const s of this.slides) {
      if (!s.takes(p)) continue;
      s.start();
      slap({ x: p.x, y: p.feet + HANG, z: p.z }, 0.7, 1100);
      return { on: 'cable', s };
    }
    for (const r of this.ropes) {
      const { way } = r;
      const [d, side] = way.local(p.x, p.z);
      if (Math.abs(side) > 0.42 || d < -0.62 || d > way.length + 0.62 || (d > 0.55 && d < way.length - 0.55)) continue;
      const start = d < way.length / 2;
      if (Math.abs(p.feet - way.spec.decks[start ? 0 : 1]) > 0.25) continue;
      const along = p.vx * way.way[0] + p.vz * way.way[1];
      if ((start ? along : -along) < 0.35) continue;
      this.hint = null;
      const u = start ? 0.001 : 0.999;
      const load = { u, w: 0, dip: 0, lat: 0 };
      way.loads.push(load);
      const dir = this.ahead(way, p.yaw) || (start ? 1 : -1);
      return { on: 'rope', r, load, d, go: along, dir, balance: new Balance(), how: 'walk', k: 0, held: 0, rock: 0, since: 0, foot: 1 };
    }
    return null;
  }

  /** Along the rope (1), back along it (-1), or 0 for a look aside. */
  private ahead(way: WayRope, yaw: number): 1 | -1 | 0 {
    const look = -Math.sin(yaw) * way.way[0] - Math.cos(yaw) * way.way[1];
    return look > 0.25 ? 1 : look < -0.25 ? -1 : 0;
  }

  private climb(on: Climbing, p: Rider, dt: number, input: ToyInput): Held {
    const { l } = on;
    const way = l.facing(p.yaw) >= -0.2 ? 1 : -1;
    const step = l.step(on.s, clamp(input.moveY, -1, 1) * way * (input.sprint ? CLIMB.fast : CLIMB.climb), dt);
    on.s = step.s;
    const at = l.at(on.s);
    const held: Held = { x: at.x + this.from.x, z: at.z + this.from.z, feet: at.feet + this.from.y, vx: 0, vy: 0, vz: 0, eye: [0, EYE, 0], mat: 'oak', upright: true };
    const metal = l.spec.made === 'steel';
    for (let k = 0; k < step.rungs; k++) knock(metal ? 'metal' : 'wood', at.x, at.feet, at.z, metal ? 0.55 : 0.95);
    if (input.jumpPressed || step.end) {
      if (input.jumpPressed && !step.end) {
        // Let go: a little away from it, and down.
        [held.vx, held.vz] = [Math.sin(l.yaw) * 1.1, Math.cos(l.yaw) * 1.1];
      } else [held.x, held.z, held.feet] = [at.x, at.z, at.feet];
      held.done = true;
      this.on = null;
      this.again = this.clock + 0.6;
      this.ladder = null;
      return held;
    }
    this.ladder = l.hold(on.s);
    this.hint = this.tells > 0 ? 'ladder' : null;
    return held;
  }

  /** Up over an edge by your hands: nothing to steer, a second and a half. */
  private pull(on: Pulling, dt: number): Held {
    const { l } = on;
    const was = on.k;
    on.k = Math.min(1, on.k + dt / PULL.time);
    const { up, over } = course(on.k);
    const at = l.at(up, over, on.along);
    const s = 0.35 + 0.65 * this.strength;
    // The view: down a little before the jump, then with your head, bent over the edge, and up on your feet again.
    this.play = this.climber.step(l, up, over, on.along, at.x + this.from.x, at.feet + this.from.y, at.z + this.from.z, ease(on.k / 0.13));
    const { bent } = this.climber;
    const low = 0.1 * Math.sin(Math.PI * clamp(on.k / 0.2, 0, 1)) + 0.24 * bent * s;
    const on_ = this.outside ? 0 : 0.42 * bent;
    const held: Held = { x: at.x + this.from.x, z: at.z + this.from.z, feet: at.feet + this.from.y, vx: 0, vy: 0, vz: 0, eye: [l.spec.in[0] * on_, EYE - low, l.spec.in[1] * on_], mat: 'roof', upright: true, roll: 0.05 * Math.sin(Math.PI * clamp((on.k - 0.4) / 0.6, 0, 1)) };
    const past = (k: number): boolean => was < k && on.k >= k;
    const [ex, ez] = l.edge(on.along);
    const edge = { x: ex, y: l.top, z: ez };
    if (past(0.13)) slap(edge, 0.8, 900);
    for (const k of [0.27, 0.42, 0.56]) if (past(k)) puff({ ...edge, y: at.feet + 0.2 }, 900 + 500 * Math.random(), 1.2, 0.14, 0.02, 0.14);
    if (past(0.74)) slap(edge, 0.55, 600);
    if (on.k >= 1) {
      this.on = null;
      this.again = this.clock + 0.3;
      this.play = null;
      return { ...held, x: at.x, z: at.z, feet: at.feet, done: true };
    }
    return held;
  }

  /** Down a cable by your hands: it takes you along until the end, or until you let go. */
  private slide(s: Slide, dt: number, input: ToyInput): Held {
    const ended = s.go(dt);
    const at = s.way.at(s.d);
    const [wx, wz] = s.way.rope.way;
    const held: Held = { x: at.x + this.from.x, z: at.z + this.from.z, feet: at.feet + this.from.y, vx: wx * s.v, vy: 0, vz: wz * s.v, eye: [0, EYE, 0], mat: 'rope', upright: true };
    if (ended || input.jumpPressed) {
      if (ended) Object.assign(held, { x: at.x, z: at.z, feet: Math.min(at.feet, s.way.spec.ground + 0.02) });
      else held.vy = -0.5;
      held.done = true;
      s.stop();
      this.on = null;
      this.again = this.clock + 0.6;
      this.play = null;
      return held;
    }
    this.play = s.pose(dt, held.x, held.feet, held.z);
    this.hint = this.tells > 0 ? 'slide' : null;
    return held;
  }

  /** Where you are on a rope: over it or under it, or on the staging's floor at its ends. */
  private place(on: Crossing): { x: number; z: number; feet: number } {
    const { way } = on.r;
    const { spec } = way;
    const u = clamp(on.d / way.length, 0, 1);
    const x = way.aside(u);
    return { x: spec.a[0] + way.way[0] * on.d + way.right[0] * x, z: spec.a[2] + way.way[1] * on.d + way.right[1] * x, feet: way.floor(on.d) - HANG * ease(on.k) };
  }

  private cross(on: Crossing, p: Rider, dt: number, input: ToyInput, down: boolean): Held {
    const { way } = on.r;
    const { length, spec } = way;
    const single = spec.kind === 'single';
    const looks = this.ahead(way, p.yaw);
    if (looks) on.dir = looks;
    const aside = push(input.moveX) * on.dir; // to the rope's right
    const over = on.d > 0 && on.d < length; // on the rope itself, not on the floor before it
    const hangs = on.how !== 'walk';

    // Along it.
    const fast = input.sprint;
    const pace = hangs ? (on.how === 'hang' ? PACE.hang : 0) : single ? (fast ? PACE.singleFast : PACE.single) * (1 - 0.65 * Math.min(1, Math.abs(on.balance.a) / 0.5)) : fast ? PACE.bridgeFast : PACE.bridge;
    on.go += (clamp(input.moveY, -1, 1) * on.dir * pace - on.go) * (1 - Math.exp(-dt * 7));
    const was = on.d;
    on.d += on.go * dt;
    if (hangs) on.d = clamp(on.d, 0.35, length - 0.35);
    const u = clamp(on.d / length, 0.001, 0.999);
    on.load.u = u;
    on.load.w += ((over ? 1 : 0) - on.load.w) * (1 - Math.exp(-dt * 7));
    on.load.dip = way.give(u, way.loads.length - 1) * on.load.w;

    // Your balance, or a bridge rocked with left and right.
    let lean = 0;
    let lost = false;
    if (single && on.how === 'walk') {
      if (over) lost = on.balance.step(dt, on.d, u, aside);
      else on.balance.again();
      lean = on.balance.a;
    } else if (!single) {
      on.rock += (aside - on.rock) * (1 - Math.exp(-dt * 6));
      lean = on.rock * 0.2;
    } else on.rock += (aside * 0.4 - on.rock) * (1 - Math.exp(-dt * 4)); // hanging: you swing with it
    way.sway(dt, -(single ? (on.how === 'walk' ? lean * 0.42 : on.rock * 0.5) : on.rock * 0.32));
    on.r.stirs = true;

    // Each foot, each hand.
    on.since += Math.abs(on.d - was);
    const stride = hangs ? 0.3 : single ? 0.4 : 0.48;
    const at = this.place(on);
    if (on.since > stride && over) {
      on.since -= stride;
      on.foot = on.foot === 1 ? -1 : 1;
      way.kick(hangs ? -0.12 : -0.3, on.foot * (single ? 0.03 : 0.07));
      if (hangs) slap({ x: at.x, y: at.feet + HANG, z: at.z }, 0.35);
      else if (Math.random() < 0.7) ropeCreak({ x: at.x, y: at.feet, z: at.z }, 0.35 + 0.5 * Math.random());
    }

    // Down to your hands, and up again.
    if (on.how === 'walk' && over && single && (lost || down)) {
      on.how = lost ? 'slip' : 'down';
      way.kick(-1.1, Math.sign(on.balance.a) * 0.5);
      slap({ x: at.x, y: at.feet, z: at.z }, 0.9);
    }
    if (on.how === 'slip' || on.how === 'down') {
      on.k = Math.min(1, on.k + dt / (on.how === 'slip' ? HANGS.slip : HANGS.down));
      if (on.k >= 1) on.how = 'hang';
    } else if (on.how === 'up') {
      on.k = Math.max(0, on.k - dt / HANGS.up);
      if (on.k <= 0) {
        on.how = 'walk';
        on.balance.again();
      }
    } else if (on.how === 'hang') {
      on.held += dt;
      if (input.jumpPressed) on.how = 'up';
    } else on.held = Math.max(0, on.held - dt * 0.3);

    const now = this.place(on);
    const out: Held = {
      x: now.x + this.from.x, z: now.z + this.from.z, feet: now.feet + this.from.y, vx: way.way[0] * on.go, vy: 0, vz: way.way[1] * on.go, eye: [0, EYE, 0], mat: 'rope', upright: true,
    };
    const own = lean * on.dir; // to your own right
    // The view leans and swings with you, as far as you let it (Camera movement); without it only your place moves.
    const s = this.strength;
    const [rx, rz] = [way.right[0], way.right[1]];
    const tilt = lean * 0.5 * s;
    const ahead = this.outside ? 0 : 0.2 * ease(on.k) * on.dir; // hanging, your eyes before your arms
    const swing = way.aside(u) * (1 - s);
    out.eye = [rx * (Math.sin(tilt) * EYE - swing) + way.way[0] * ahead, EYE * Math.cos(tilt) - way.bob * 4 * u * (1 - u) * (1 - 0.5 * s), rz * (Math.sin(tilt) * EYE - swing) + way.way[1] * ahead];
    out.roll = -own * 0.3 - (hangs ? way.swing * on.dir * 0.12 : 0);

    // Off it: on the floor at an end, off the side, let go of, or your feet find a roof under you.
    const roof = hangs && on.how === 'hang' ? this.world.groundAt(now.x, now.z, now.feet + 0.4, 0.5).y : -Infinity;
    const tired = on.held > HANGS.last;
    const hop = input.jumpPressed && on.how === 'walk' && over && (single || Math.abs(aside) > 0.4);
    if ((on.d <= -DECK && on.go < 0.05) || (on.d >= length + DECK && on.go > -0.05)) {
      Object.assign(out, { x: now.x, z: now.z, feet: now.feet, done: true });
    } else if (roof > now.feet - 0.06) {
      Object.assign(out, { feet: roof, vx: 0, vz: 0, done: true });
    } else if (hop) {
      const way1 = Math.abs(aside) > 0.2 ? Math.sign(aside) : 0;
      Object.assign(out, { vx: out.vx + rx * way1 * 1.8, vz: out.vz + rz * way1 * 1.8, vy: 2.6, done: true });
    } else if (on.how === 'hang' && (down || tired)) {
      Object.assign(out, { vx: 0, vz: 0, done: true });
    }
    if (out.done) {
      this.leave(on);
      this.on = null;
      this.again = this.clock + 0.5;
      this.play = this.walker.off();
      return out;
    }
    this.play = this.walker.step(dt, way, on.d, out.x, out.feet, out.z, on.dir, lean, ease(on.k), !this.outside); // from the last of the staging on: the foot ahead goes for the rope, not for what is under it
    this.hint = on.how === 'hang' || on.how === 'slip' ? 'hang' : over && this.tells > 0 ? (single ? 'rope' : 'bridge') : null;
    return out;
  }

  /** Off a rope: it springs up. */
  private leave(on: Crossing): void {
    const { way } = on.r;
    const u = on.load.u;
    way.loads.splice(way.loads.indexOf(on.load), 1);
    const loose = on.load.dip;
    way.bob -= loose * 0.6;
    way.kick(loose * 4);
    if (loose > 0.05) ropeTwang(way.point(u, { x: 0, y: 0, z: 0 }), Math.min(1, loose * 2));
    on.r.stirs = true;
  }

  /** The rope someone else with their feet at (x, y, z) is on, and how: how far along, how far down from standing on it (0 to 1). */
  private find(x: number, z: number, y: number): { r: Rope; d: number; hang: number } | null {
    for (const r of this.ropes) {
      const { way } = r;
      const [d, side] = way.local(x, z);
      if (d < 0.02 || d > way.length - 0.02 || Math.abs(side) > NEAR.side) continue;
      const u = d / way.length;
      const low = way.under(u) - y;
      if (low < -NEAR.up || low > HANG + NEAR.up) continue;
      if (low < NEAR.up) return { r, d, hang: clamp((low - 0.2) / HANG, 0, 1) };
      if (this.world.groundAt(x, z, y + 0.3, 0.6).y > y - 0.25) continue; // on a roof under it
      return { r, d, hang: clamp(low / HANG, 0, 1) };
    }
    return null;
  }

  /** What is under someone else's feet at (x, y, z) on a rope (the rope itself, or nothing they would fall to while they hang from it); null off them. */
  floorAt(x: number, z: number, y: number): number | null {
    const pull = this.edgeAt(x, z, y);
    if (pull && pull.over < 0.3) return y; // by their hands at an edge
    if (this.slides.some((s) => s.holds(x, z, y))) return y;
    if (!this.others.size && !this.near(x, z)) return null;
    const on = this.find(x, z, y);
    return on ? (on.hang > 0.15 ? y : Math.min(y, on.r.way.y(on.d / on.r.way.length))) : null;
  }

  /** The edge someone else at (x, y, z) is at, and how far up and over it. */
  private edgeAt(x: number, z: number, y: number): { l: Ledge; up: number; over: number; along: number } | null {
    for (const l of this.ledges) {
      if (Math.abs(x - l.spec.a[0]) + Math.abs(z - l.spec.a[2]) > 4) continue;
      const at = l.other(x, z, y);
      if (at) return { l, ...at };
    }
    return null;
  }

  /** Someone else pulling themselves up: from the air before an edge until they are over it. */
  private pulling(name: string, x: number, z: number, y: number, dt: number): AtPlay | null {
    const at = this.edgeAt(x, z, y);
    let left = this.pulls.get(name) ?? 0;
    if (at && at.over < 0.12 && at.up < 0.97) left = 0.9;
    else left -= dt;
    if (!at || left <= 0) {
      this.pulls.delete(name);
      return null;
    }
    this.pulls.set(name, left);
    return this.theirs.step(at.l, at.up, at.over, at.along, x, y, z, 1);
  }

  private near(x: number, z: number): boolean {
    return this.ropes.some((r) => Math.hypot(x - r.at.x, z - r.at.z) < r.way.length / 2 + 1);
  }

  onLadder(x: number, z: number, y: number): LadderHold | null {
    for (const l of this.ladders) {
      const hold = l.other(x, z, y);
      if (hold) return hold;
    }
    return null;
  }

  /** Each frame for someone else at (x, y, z), looking `yaw`: how they go over a rope or an edge, for their figure; null off them. */
  other(name: string, x: number, z: number, y: number, yaw: number, dt: number): AtPlay | null {
    const pull = this.pulling(name, x, z, y, dt);
    if (pull) return pull;
    for (const s of this.slides) {
      const down = s.other(name, x, z, y, dt);
      if (down) return down;
    }
    const on = this.near(x, z) ? this.find(x, z, y) : null;
    let o = this.others.get(name);
    if (o && (!on || on.r !== o.r)) {
      this.forget(name, o);
      o = undefined;
    }
    if (!on) return null;
    if (!o) {
      const load = { u: on.d / on.r.way.length, w: 0, dip: 0, lat: 0 };
      on.r.way.loads.push(load);
      o = { r: on.r, load, walker: new RopeWalker(), d: on.d, dir: this.ahead(on.r.way, yaw) || 1, hang: on.hang, since: 0, seen: true };
      this.others.set(name, o);
    }
    const { way } = o.r;
    const looks = this.ahead(way, yaw);
    if (looks) o.dir = looks;
    o.seen = true;
    o.hang += (on.hang - o.hang) * (1 - Math.exp(-dt * 12));
    if (o.hang < 0.02) o.hang = 0;
    o.since += Math.abs(on.d - o.d);
    o.d = on.d;
    o.load.u = clamp(on.d / way.length, 0.001, 0.999);
    o.load.w = Math.min(1, o.load.w + dt * 5);
    // The rope runs under their feet, or through their hands.
    const [, side] = way.local(x, z);
    way.fit(o.load, y + HANG * ease(o.hang), side, 1 - Math.exp(-dt * 14));
    o.r.stirs = true;
    if (o.since > 0.42) {
      o.since = 0;
      if (Math.random() < 0.6) ropeCreak({ x, y, z }, 0.3 + 0.4 * Math.random());
    }
    const lean = way.spec.kind === 'single' && o.hang < 0.3 ? clamp(-side / 0.36, -0.6, 0.6) : clamp(-side * 0.5, -0.2, 0.2);
    return o.walker.step(dt, way, on.d, x, y, z, o.dir, lean, o.hang);
  }

  private forget(name: string, o: Other): void {
    const { way } = o.r;
    way.loads.splice(way.loads.indexOf(o.load), 1);
    way.bob -= o.load.dip * 0.6;
    way.kick(o.load.dip * 3);
    if (o.load.dip > 0.1) ropeTwang(way.point(o.load.u, { x: 0, y: 0, z: 0 }), 0.7);
    o.r.stirs = true;
    this.others.delete(name);
  }

  /** Every frame, after the others' figures: the ropes drawn as they hang, the small things near by. `low`: the plain version. */
  update(dt: number, eye: { x: number; y: number; z: number }, low: boolean, night = 0): void {
    this.clock += dt;
    for (const [name, o] of this.others) {
      if (!o.seen) this.forget(name, o);
      o.seen = false;
    }
    const mine = this.on?.on === 'rope' ? this.on.r : null;
    this.trimIn -= dt;
    if (this.trimIn <= 0) {
      this.trimIn = 3;
      this.dress();
    }
    this.tiles.update(dt);
    const here = this.stands.left > 0 && Math.hypot(eye.x - SQUARE.x, eye.z - SQUARE.z) < SQUARE.r;
    this.stands.left -= dt;
    const blows = windAt(eye.x, eye.z).speed / 4.5;
    this.wind.update(dt, here ? this.stands.y - SQUARE.y : 0, Math.min(1, blows));
    (this.look.rope as THREE.MeshStandardMaterial).emissiveIntensity = this.trim === 'lights' && !this.game ? night * 0.3 : 0; // the ropes in their own lights
    for (const [i, r] of this.ropes.entries()) {
      if (r.trim) r.trim.mesh.visible = !this.game; // no little lights over a game of two sides or the Zombies
      this.shine(r, this.lamps[i], eye);
      const far = Math.hypot(r.at.x - eye.x, r.at.z - eye.z) - r.way.length / 2;
      const wind = !low && far < STIRS;
      if (!r.stirs && !wind) continue;
      if (r !== mine) {
        const w = wind ? windAt(r.at.x, r.at.z) : null;
        r.stirs = r.way.sway(dt, w ? (w.x * r.way.right[0] + w.z * r.way.right[1]) * 0.05 : 0) || r.way.loads.length > 0;
      }
      r.look.draw();
      r.trim?.draw(this.clock, Math.min(1, blows));
      r.look.mesh.castShadow = far < 40;
    }
    for (const s of this.slides) s.update(dt, Math.hypot(s.way.spec.a[0] - eye.x, s.way.spec.a[2] - eye.z) > STIRS);
    for (const m of this.look.root.children) {
      if (!m.userData.fine) continue;
      const s = (m as THREE.Mesh).geometry.boundingSphere;
      const c = (m.userData.mid ??= s ? s.center.clone().applyMatrix4(m.matrix) : new THREE.Vector3()) as THREE.Vector3;
      m.visible = !low && Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) < FINE;
    }
    for (const m of this.look.ladder) m.visible = !this.shut && (!m.userData.fine || m.visible);
    if (this.shut && this.on) this.drop();
    this.arc.show(this.on?.on === 'rope' && this.on.how === 'walk' && this.on.r.way.spec.kind === 'single' && this.on.load.w > 0.3 ? (this.on.balance.a * this.on.dir) / 0.6 : null, dt);
  }

  /** The line at the bottom of the screen: the keys while they are new to you. */
  line(control: Control): string {
    const keys = { up: keyName('KeyW'), down: keyName('KeyS'), left: keyName('KeyA'), right: keyName('KeyD'), jump: key('jump', control), crouch: key('down', control) };
    const by = control === 'kbm' ? 'kbm' : control === 'pad' ? 'stick' : 'thumb';
    switch (this.hint) {
      case 'climb': return t(`prompt.climb.${by}`, keys);
      case 'ladder': return t(`prompt.ladder.${by}`, keys);
      case 'ledge': return t('prompt.ledge', keys);
      case 'bridge': return t(`rope.bridge.${by}`, keys);
      case 'rope': return t(`rope.walk.${by}`, keys);
      case 'hang': return t(`rope.hang.${by}`, keys);
      case 'slide': return t('rope.slide', keys);
      case 'cat': return t('prompt.cat', { use: key('use', control) });
      default: return '';
    }
  }
}
