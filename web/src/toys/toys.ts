import * as THREE from 'three';
import type { PlacedProp } from '../world/gardenProps';
import type { World } from '../world/collision';
import { mood } from '../world/mood';
import type { Prism } from '../world/houseData';
import type { Held, OnBench, OnSwing, Rider, Toy, ToyInput } from './held';
import type { Control } from '../shortcuts';
import { toyLine, type ToyHint } from './line';
import { Mats } from './mats';
import { Play, type Film } from './play';
import { Rest } from './rest';
import type { Robin } from './robin';
import { Seats } from './seats';
import { MAT, REST, Spring } from './spring';
import { SEAT, SwingArc, togo } from './swingArc';
import { hooks, Rush, springs, thump } from './toySound';
import { Treats } from './treats';
import { EDGE, flipAngle, flipTime, matUnder, onSeat, overMat, PAD, padAhead, seatAt, type Spot } from './where';

export { MARKS } from './play';

/**
 * The trampolines and swings to play on (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for people to
 * interact with"). The gardens had them standing there; now you climb a trampoline and bounce, higher in time with it and
 * over your head with crouch, and you sit down on a swing, work it up and leap from it. No goal and no screen: a line with
 * how high or how far, and your own best to beat, kept in the browser.
 *
 * All of it is your own movement, as a jump is: the server hears where you are, as always, and checks it as always. The
 * others are seen on a mat or a seat from where they are: the mat hangs down under them, the seat swings with them.
 * Sitting down on benches and chairs goes the same way (toys/rest.ts); the games with a place of their own, the darts and
 * the pool table in the cafés, are in toys/play.ts.
 *
 * Built once the gardens are (main.ts), never on a phone; on Low only the ones in public places (`open`). None in Zombies, and
 * those in public places are gone while a game is fought there (`cleared`).
 */

const G = 9.81;
const EYE = 1.65;
/** On the mat: m/s you walk, and the stick's share as you jump; how strongly it throws you back to its middle */
const WALK = 1.1;
const LEAN = 1.5;
const HOME = 0.75;
/** How much of the ropes' angle the view tips with you */
const TIP = 0.3;
/** How near the pad's edge the climb is told (m from your middle, the way you face): as far as the jump key takes you onto it (player.ts ledge) */
const CLIMB = 0.54;
/** m: a seat within reach of the use key; and how far off its mats and seats are drawn */
const REACH = 1.25;
const DRAW = 320;
/** s: how long the keys are told, and a result shows */
const TELL = 14;
const SHOW = 5;
/** s you sit still before the robin comes */
const STILL = 9;
const KEEP = 'briel.toys';

/** Your best: how high (m), turns in one bounce, how far from a swing (m). */
interface Best {
  high: number;
  turns: number;
  far: number;
}

/** You, standing there; `facing`: the way your figure faces, seen from behind with the view turned free of it (player.ts). */
interface Stander {
  x: number;
  z: number;
  feet: number;
  yaw: number;
  facing?: number | null;
}

/** Another player on a mat or a seat, as last seen. */
interface Seen {
  at: number;
  y: number;
  vy: number;
  mat: number;
  /** The springs were heard on this way up */
  sang: boolean;
  seat: number;
  way: number;
  a: number;
  w: number;
  kick: number;
  turn: { t: number; len: number; back: boolean } | null;
  /** s since they sat down on it */
  sat: number;
}

/** A swing's frame (world/gardenProps.ts 'swing') as blocks: each leaning post in three pieces, the beam over them. */
function frameBlocks(p: PlacedProp): Prism[] {
  const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
  const slab = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): Prism => ({
    m: 'old_wood', y0: p.y + y0, y1: p.y + y1,
    p: [([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const).map(([x, z]): [number, number] => [p.x + cos * x + sin * z, p.z - sin * x + cos * z])],
  });
  const out: Prism[] = [slab(-1.4, 1.4, -0.05, 0.05, 2.15, 2.25)];
  for (const x of [-1.25, 1.25]) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const [a, b] = [0.85 * (1 - i / 3), 0.85 * (1 - (i + 1) / 3)];
        out.push(slab(x - 0.05, x + 0.05, Math.min(s * a, s * b) - 0.02, Math.max(s * a, s * b) + 0.02, (i * 2.15) / 3 - (i ? 0 : 0.3), ((i + 1) * 2.15) / 3));
      }
    }
  }
  return out;
}

export class Toys implements Toy {
  readonly group = new THREE.Group();
  readonly mats: Spot[];
  private readonly drawnMats: Mats | null;
  private readonly seats: Seats | null;
  /** What is solid of them, by its number in the world: off where they aren't drawn, and in Zombies */
  private readonly blocks: { n: number; open: boolean }[] = [];
  private readonly open: { mats: boolean[]; seats: boolean[] };

  private readonly spring = new Spring();
  private readonly arc = new SwingArc();
  private readonly rush = new Rush();
  private clock = 0;
  /** The mat you are on and the seat you sit on (-1: none), and which way you face on it (1: the frame's +z) */
  private mat = -1;
  private seat = -1;
  private way = 1;
  /** From where you stood onto the seat, in a moment */
  /** Onto a swing: from where you stood to the seat (m), what is left of it now, and for how long already (s) */
  private from = { x: 0, y: 0, z: 0, eye: 0 };
  private ease = { x: 0, y: 0, z: 0, eye: 0 };
  private down = 0;
  private turning = false;
  /** The camera behind you, held by the swing's middle (`calm`): how much, and by which seat */
  private still = { w: 0, seat: 0 };
  private getOff = false;
  /** In the air: from a mat, or leapt from a seat */
  private flight: { mat: number; seat: number; high: number; turns: number } | null = null;
  private turn: { t: number; len: number; back: boolean } | null = null;
  private told = { bounce: 0, swing: 0 };
  /** What you just did, for the line on the screen */
  private did: { kind: 'high' | 'far'; m: number; turns: number; best: boolean; until: number } | null = null;
  readonly best: Best = { high: 0, turns: 0, far: 0 };
  private others = new Map<string, Seen>();
  private enabled = true;
  private low = false;
  private cleared = false;
  /** Sitting down on benches, chairs and low walls */
  readonly rest: Rest;
  /** The games with a place of their own: the darts, the pool table */
  readonly play: Play;
  /** What you carry from the Christmas market */
  readonly treats = new Treats();
  /** The robin that comes when you sit still by day (toys/robin.ts, fetched then), and until when its line shows */
  private robin: Robin | null = null;
  private robinAsked = false;
  private alarm = false;
  private guest = 0;
  /** A bounce you feel in the controller, `speed` m/s */
  onBounce: (speed: number) => void = () => {};

  constructor(private world: World, places: PlacedProp[]) {
    this.group.name = 'toys';
    this.rest = new Rest(world);
    this.play = new Play(world);
    this.group.add(this.play.group, this.treats.group);
    // They ask the same of the page as the games do.
    Object.assign(this.treats, { send: (m: Record<string, unknown>) => this.play.send(m), eyes: () => this.play.eyes(), compile: (root: THREE.Object3D) => this.play.compile(root), ready: () => this.play.ready() });
    const mats = places.filter((p) => p.kind === 'trampoline');
    const frames = places.filter((p) => p.kind === 'swing');
    this.mats = mats;
    this.drawnMats = mats.length ? new Mats(mats) : null;
    this.seats = frames.length ? new Seats(frames) : null;
    this.open = { mats: mats.map((p) => !!p.open), seats: frames.flatMap((p) => [!!p.open, !!p.open]) };
    if (this.drawnMats) this.group.add(this.drawnMats.mesh);
    if (this.seats) this.group.add(this.seats.mesh);
    const solid = (p: PlacedProp, list: Prism[]) => {
      const first = world.addPrisms(list);
      list.forEach((_, i) => this.blocks.push({ n: first + i, open: !!p.open }));
    };
    // Solid from the ground to the pad: climbed onto as any ledge, with the jump key.
    for (const p of mats) {
      solid(p, [{
        m: 'trampoline', y0: p.y - 0.4, y1: p.y + MAT.top,
        p: [Array.from({ length: 16 }, (_, i): [number, number] => [p.x + Math.cos((i * Math.PI) / 8) * PAD, p.z + Math.sin((i * Math.PI) / 8) * PAD])],
      }]);
    }
    // The swings' posts and beams: solid too, for you and for the camera behind you.
    for (const p of frames) solid(p, frameBlocks(p));
    try {
      const kept = JSON.parse(localStorage.getItem(KEEP) ?? '{}') as Partial<Best>;
      for (const k of ['high', 'turns', 'far'] as const) if (Number.isFinite(kept[k]) && kept[k]! > 0) this.best[k] = Math.min(kept[k]!, 50);
    } catch {} // private window, or something else in it: no best yet
  }

  /** Turning over in the air: how far (rad, + forward). */
  get flip(): number {
    return this.turn ? flipAngle(this.turn.t, this.turn.len) * (this.turn.back ? -1 : 1) : 0;
  }

  get sitting(): boolean {
    return this.seat >= 0 || this.rest.busy || this.play.busy;
  }

  /** A camera of its own: a game's, or your own figure before your eyes with something in its hand (world/footCam.ts). */
  get film(): Film | null {
    return this.play.film ?? this.treats.film;
  }

  /** Its camera is on, and films whoever plays rather than you (a game's stays here after you have left it, at 0) */
  get filmsAll(): boolean {
    const f = this.film;
    return !!f?.all && f.w > 0.5;
  }

  /** On a mat or in the air over it. */
  get bouncing(): boolean {
    return this.mat >= 0 || (this.flight?.mat ?? -1) >= 0;
  }

  /** In the middle of something: on a swing or in the air off it, on a trampoline, or at a game in a café. (A bench is a quiet place.) */
  get busy(): boolean {
    return this.seat >= 0 || !!this.flight || this.mat >= 0 || this.play.busy;
  }

  // ---- You ------------------------------------------------------------------------------------------------------

  step(p: Rider, dt: number, input: ToyInput, looked: boolean): Held | null {
    if (!this.enabled) return null;
    if (this.seat >= 0) return this.swing(p, dt, input, looked);
    const held = this.play.step(p, dt, input) ?? this.rest.step(p, dt, input, looked);
    if (held) return held;
    if (this.bouncing) this.told.bounce += dt;
    this.fly(p, dt, input);
    return this.bounce(p, dt, input);
  }

  takes(x: number, z: number): boolean {
    return this.enabled && this.under(x, z) >= 0;
  }

  drop(): void {
    if (this.seat >= 0) this.rush.set(0);
    this.rest.drop();
    this.play.drop();
    this.treats.drop();
    this.mat = this.seat = -1;
    this.flight = this.turn = null;
    this.getOff = false;
  }

  private bounce(p: Rider, dt: number, input: ToyInput): Held | null {
    if (this.mat < 0) {
      if (p.vy > 0) return null;
      const i = this.under(p.x, p.z);
      if (i < 0) return null;
      const h = overMat(this.mats[i], p.feet);
      if (h > 0.03 || h < -0.35) return null;
      this.mat = i;
      this.spring.land(-p.vy);
      if (p.vy < -0.8) {
        thump(-p.vy);
        this.onBounce(-p.vy);
      }
      this.landed(i);
    }
    const m = this.mats[this.mat];
    const top = m.y + MAT.top;
    const out = this.spring.step(dt, input.jumpHeld, input.jumpPressed);
    // A few slow steps on it, held back while it has you deep.
    const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    const mx = -sin * input.moveY + cos * input.moveX;
    const mz = -cos * input.moveY - sin * input.moveX;
    const deep = Math.max(0, Math.min(1, (this.spring.y - REST * 1.5) / 0.25));
    const k = 1 - Math.exp(-dt * 9);
    let vx = p.vx + (mx * WALK * (1 - deep * 0.7) - p.vx) * k;
    let vz = p.vz + (mz * WALK * (1 - deep * 0.7) - p.vz) * k;
    const x = p.x + vx * dt;
    const z = p.z + vz * dt;
    const [dx, dz] = [x - m.x, z - m.z];
    const r = Math.hypot(dx, dz);
    if (out > 0) {
      const air = (2 * out) / G;
      vx = mx * LEAN - (dx * HOME) / air;
      vz = mz * LEAN - (dz * HOME) / air;
      if (out > 2) springs(out);
      this.flight = { mat: this.mat, seat: -1, high: 0, turns: 0 };
      this.mat = -1;
      return { x, z, feet: top, vx, vy: out, vz, eye: [0, EYE, 0], mat: 'trampoline', done: true, thrown: true };
    }
    if (r > EDGE) {
      // Onto the pad round it.
      this.mat = -1;
      this.flight = null;
      return { x, z, feet: top, vx, vy: 0, vz, eye: [0, EYE, 0], mat: 'trampoline', done: true };
    }
    // Nearer its rim the mat gives less.
    const give = 1 - Math.max(0, Math.min(1, (r - 0.9) / 0.46)) ** 2;
    const depth = this.spring.y * give;
    this.drawnMats?.press(this.mat, dx, dz, depth);
    return { x, z, feet: top - depth, vx, vy: 0, vz, eye: [0, EYE - 0.24 * Math.min(1, Math.max(0, this.spring.y - REST) / 0.6), 0], mat: 'trampoline' };
  }

  /** In the air: how high, the turns, and where a leap from a swing comes down. */
  private fly(p: Rider, dt: number, input: ToyInput): void {
    const f = this.flight;
    if (this.turn) {
      this.turn.t += dt;
      if (this.turn.t >= this.turn.len) {
        this.turn = null;
        if (f) f.turns++;
      }
    }
    if (!f) return;
    if (f.mat >= 0) {
      const h = overMat(this.mats[f.mat], p.feet);
      f.high = Math.max(f.high, h);
      // Off it, onto the grass or something else.
      if (p.vy <= 0 && p.feet <= p.floor + 0.02 && this.under(p.x, p.z) < 0) {
        this.flight = this.turn = null;
        return;
      }
      if (!this.turn && input.downHeld && h > 0.15) {
        const len = flipTime(h, p.vy);
        // Backwards when you go backwards.
        if (len) this.turn = { t: 0, len, back: -Math.sin(p.yaw) * p.vx - Math.cos(p.yaw) * p.vz < -0.35 };
      }
    } else if (p.vy <= 0 && p.feet <= p.floor + 0.02) {
      const s = this.seats!.at[f.seat];
      const far = Math.hypot(p.x - s.x, p.z - s.z);
      this.flight = null;
      if (far > 1.2) this.result('far', far, 0);
    }
  }

  /** Back on mat `i`: what that bounce was. */
  private landed(i: number): void {
    const f = this.flight;
    this.flight = null;
    if (this.turn) {
      // A turn all but done as the mat takes you: it counts.
      if (f && this.turn.t > this.turn.len * 0.8) f.turns++;
      this.turn = null;
    }
    if (f && f.mat === i && f.high > 0.25) this.result('high', f.high, f.turns);
  }

  private result(kind: 'high' | 'far', m: number, turns: number): void {
    const round = Math.round(m * 10) / 10;
    const was = kind === 'high' ? this.best.high : this.best.far;
    const best = round > was || turns > this.best.turns;
    if (kind === 'high') Object.assign(this.best, { high: Math.max(was, round), turns: Math.max(this.best.turns, turns) });
    else this.best.far = Math.max(was, round);
    if (best) {
      try {
        localStorage.setItem(KEEP, JSON.stringify(this.best));
      } catch {} // kept for this visit only
    }
    this.did = { kind, m: round, turns, best: best && was > 0, until: this.clock + SHOW };
  }

  /** The seat within reach of someone standing at (x, z); -1: none, or taken. */
  nearSeat(x: number, z: number, feet: number): number {
    if (!this.seats || !this.enabled || this.seat >= 0) return -1;
    let best = -1;
    let near = REACH;
    this.seats.at.forEach((s, i) => {
      if (!this.shown(this.open.seats[i]) || Math.abs(feet - s.y) > 0.5) return;
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < near && !this.taken(i)) [best, near] = [i, d];
    });
    return best;
  }

  private taken(i: number): boolean {
    for (const o of this.others.values()) if (o.seat === i && this.clock - o.at < 0.5) return true;
    return false;
  }

  /** Down on seat `i`, facing the way you look. */
  sit(i: number, p: Pick<Rider, 'x' | 'z' | 'feet' | 'yaw'>): void {
    const s = this.seats!.at[i];
    this.mat = -1;
    this.flight = this.turn = null;
    this.seat = i;
    this.way = -Math.sin(p.yaw) * Math.sin(s.yaw) - Math.cos(p.yaw) * Math.cos(s.yaw) >= 0 ? 1 : -1;
    this.arc.sit();
    this.arc.a = this.seats!.a[i] * this.way;
    const [x, y, z] = seatAt(s, this.seats!.a[i]);
    this.from = { x: p.x - x, y: p.feet - y, z: p.z - z, eye: EYE - 0.85 };
    this.down = 0;
    this.turning = true;
    this.getOff = false;
    hooks(0.5);
  }

  /** The use key on the swing: stand up from it, or leap when it is going. On a bench: up from it. At a game: you stop. */
  stand(): void {
    if (this.play.busy) this.play.stand();
    else if (this.seat >= 0) this.getOff = true;
    else this.rest.stand();
  }

  private swing(p: Rider, dt: number, input: ToyInput, looked: boolean): Held {
    const s = this.seats!.at[this.seat];
    const arc = this.arc;
    const ahead: [number, number] = [Math.sin(s.yaw) * this.way, Math.cos(s.yaw) * this.way];
    this.told.swing += dt;
    if (input.jumpPressed || this.getOff) {
      const slow = arc.reach < 0.25;
      const eye = this.eyes(ahead);
      const go = arc.leap();
      const [x, y, z] = seatAt(s, arc.a * this.way);
      this.seats!.hold(this.seat, arc.a * this.way, dt);
      const seat = this.seat;
      this.drop();
      if (this.told.swing > 1) this.told.swing = Math.max(this.told.swing, TELL * 0.6);
      hooks(0.6);
      const off = { x, z, feet: y, eye, tip: arc.a * TIP, mat: 'grass', done: true };
      // Standing up from it: a step ahead. Else off with its speed, the knees still up.
      if (slow) return { ...off, vx: ahead[0] * 1.5, vy: 0, vz: ahead[1] * 1.5, fold: SEAT.top };
      this.flight = { mat: -1, seat, high: 0, turns: 0 };
      return { ...off, vx: ahead[0] * go.f, vy: go.y, vz: ahead[1] * go.f, thrown: true, fold: 0.5 };
    }
    const was = Math.sign(arc.w);
    arc.step(dt, input.moveY);
    if (Math.sign(arc.w) !== was && Math.abs(arc.a) > 0.2) hooks(Math.min(1, Math.abs(arc.a) * 0.9));
    this.rush.set(Math.max(0.01, Math.abs(arc.w) * SEAT.L));
    const a = arc.a * this.way;
    this.seats!.hold(this.seat, a, dt);
    const [x, y, z] = seatAt(s, a);
    const e = this.from;
    const left = togo((this.down += dt));
    this.ease = { x: e.x * left, y: e.y * left, z: e.z * left, eye: e.eye * left };
    // Turned to the seat's way as you sit down, until you look round yourself.
    let turn = 0;
    if (looked) this.turning = false;
    if (this.turning) {
      const to = Math.atan2(-ahead[0], -ahead[1]) - p.yaw;
      const left = Math.atan2(Math.sin(to), Math.cos(to));
      turn = left * (1 - Math.exp(-dt * 6));
      if (Math.abs(left) < 0.01) this.turning = false;
    }
    return {
      x: x + this.ease.x, z: z + this.ease.z, feet: y + this.ease.y, vx: ahead[0] * arc.w * SEAT.L * Math.cos(arc.a), vy: 0, vz: ahead[1] * arc.w * SEAT.L * Math.cos(arc.a),
      eye: this.eyes(ahead), tip: arc.a * TIP, turn, sitting: true, mat: 'grass',
    };
  }

  /** Your eyes from the seat (m): the body leans back with the ropes, more on the way ahead, the eyes at its top. */
  private eyes(ahead: [number, number]): [number, number, number] {
    const back = this.arc.a + 0.2 + 0.14 * this.arc.kick;
    const f = -Math.sin(back) * 0.71 - 0.06;
    return [ahead[0] * f, 0.14 + Math.cos(back) * 0.71 + this.ease.eye, ahead[1] * f];
  }

  /** Your own figure on the swing or at a bench (world/footCam.ts), or null. */
  get mine(): { slope: number; yaw: number; swing?: OnSwing; bench?: OnBench } | null {
    if (this.seat < 0) return this.rest.mine;
    const s = this.seats!.at[this.seat];
    return { slope: 0, yaw: s.yaw + (this.way > 0 ? Math.PI : 0), swing: { a: this.arc.a * (1 - togo(this.down)), kick: this.arc.kick } }; // over with the ropes as you come down on it
  }

  /** The way your figure faces at a seat or a game (a yaw), for the others; null: its own. */
  get faces(): number | null {
    return this.rest.mine?.yaw ?? this.play.mine?.yaw ?? null;
  }

  /** Where the camera behind you looks: halfway to the swing's still middle, so the picture doesn't go to and fro with you; on a bench, clear of the wall at your back. */
  calm<T extends { x: number; z: number; eyeY: number }>(s: T, dt: number): T {
    const ahead = this.rest.ahead;
    if (ahead) return { ...s, x: s.x + ahead[0], z: s.z + ahead[1] };
    if (this.seat >= 0) this.still.seat = this.seat;
    this.still.w += ((this.seat >= 0 ? 0.7 : 0) - this.still.w) * (1 - Math.exp(-dt * 7));
    const w = this.still.w;
    if (w < 0.004) return s;
    const b = this.seats!.at[this.still.seat];
    if (Math.hypot(s.x - b.x, s.z - b.z) > 6) {
      this.still.w = 0; // put elsewhere
      return s;
    }
    return { ...s, x: s.x + (b.x - s.x) * w, z: s.z + (b.z - s.z) * w, eyeY: s.eyeY + (b.y + SEAT.top + 0.85 - s.eyeY) * w };
  }

  // ---- The line on the screen -----------------------------------------------------------------------------------

  /** The line at the bottom of the screen; '' for none. */
  line(p: Stander, nearSeat: number, control: Control): string {
    if (this.play.busy) return this.play.line(control);
    return toyLine(this.hint(p, nearSeat), this.clock < this.guest ? 'robin' : this.news, control);
  }

  /** What the keys do here: only while it is new to you. */
  hint(p: Stander, nearSeat: number): ToyHint {
    if (!this.enabled) return null;
    if (this.seat >= 0) return this.told.swing < TELL ? 'swing' : null;
    if (this.rest.busy) return this.rest.telling ? 'up' : null;
    if (this.bouncing) return this.told.bounce < TELL ? 'bounce' : null;
    if (nearSeat >= 0) return 'sit';
    const game = this.play.offer;
    if (game) return game.line;
    if (this.rest.near) return 'rest';
    // By a trampoline, on the ground, facing it.
    const i = this.under(p.x, p.z, PAD + CLIMB);
    if (i < 0 || Math.abs(p.feet - this.mats[i].y) > 0.5) return null;
    return padAhead(this.mats[i], p.x, p.z, p.facing ?? p.yaw) < CLIMB ? 'climb' : null;
  }

  /** What you just did, for a few seconds. */
  get news(): { kind: 'high' | 'far'; m: number; turns: number; best: boolean } | null {
    return this.did && this.clock < this.did.until ? this.did : null;
  }

  // ---- The others -----------------------------------------------------------------------------------------------

  /**
   * Another player at (x, y, z), each frame: presses the mat they are on, swings the seat they sit on. Returns how they
   * sit, if they do. `crouch`: the crouch key held, over a mat a turn in the air; `ahead`: m/s the way they face.
   */
  other(name: string, x: number, z: number, y: number, yaw: number, crouch: boolean, ahead: number, dt: number): { slope: number; yaw: number; swing?: OnSwing; bench?: OnBench } | null {
    if (!this.enabled) return null;
    // Someone walks by close to the robin.
    if (this.robin?.here && Math.abs(ahead) > 0.5 && Math.hypot(x - this.robin.group.position.x, z - this.robin.group.position.z) < 1.8) this.alarm = true;
    return this.playing(name, x, z, y, yaw, crouch, ahead, dt) ?? (this.under(x, z, PAD) < 0 ? this.rest.other(name, x, z, y, yaw, crouch) : null);
  }

  private playing(name: string, x: number, z: number, y: number, yaw: number, crouch: boolean, ahead: number, dt: number): { slope: number; yaw: number; swing: OnSwing } | null {
    let o = this.others.get(name);
    if (!o) {
      if (matUnder(this.mats, x, z, 4) < 0 && !this.seats?.at.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < 9)) return null; // nowhere near one
      this.others.set(name, (o = { at: this.clock, y, vy: 0, mat: -1, sang: false, seat: -1, way: 1, a: 0, w: 0, kick: 0, turn: null, sat: 0 }));
    }
    const vy = dt > 0 ? (y - o.y) / dt : 0;
    o.vy += (vy - o.vy) * (1 - Math.exp(-dt * 30));
    Object.assign(o, { at: this.clock, y });
    // On a seat: the one they were on first, else any their place fits.
    const seats = this.seats?.at ?? [];
    let a = o.seat >= 0 ? onSeat(seats[o.seat], x, y, z, 0.2) : null;
    if (a === null) {
      o.seat = -1;
      for (let i = 0; i < seats.length && o.seat < 0; i++) {
        a = onSeat(seats[i], x, y, z);
        if (a === null) continue;
        Object.assign(o, { seat: i, way: -Math.sin(yaw) * Math.sin(seats[i].yaw) - Math.cos(yaw) * Math.cos(seats[i].yaw) >= 0 ? 1 : -1, a, w: 0, kick: 0, sat: 0 });
      }
    }
    if (o.seat >= 0 && a !== null) {
      const w = dt > 0 ? (a - o.a) / dt : 0;
      const was = Math.sign(o.w);
      o.w += (w - o.w) * (1 - Math.exp(-dt * 14));
      o.a = a;
      const s = seats[o.seat];
      if (Math.sign(o.w) !== was && Math.abs(a) > 0.2) hooks(Math.min(1, Math.abs(a) * 0.9), { x: s.x, y: s.y + SEAT.beam, z: s.z });
      const wr = o.w * o.way;
      const want = Math.abs(wr) < 0.3 ? 0 : Math.sign(wr) * Math.min(1, Math.abs(wr) / 1.4);
      o.kick += (want - o.kick) * (1 - Math.exp(-dt * 7));
      this.seats!.hold(o.seat, a, dt);
      o.sat += dt;
      return { slope: 0, yaw: s.yaw + (o.way > 0 ? Math.PI : 0), swing: { a: a * o.way * (1 - togo(o.sat)), kick: o.kick } };
    }
    // On a mat, or in the air over one.
    const i = this.under(x, z, MAT.r);
    const h = i >= 0 ? overMat(this.mats[i], y) : 1;
    if (i >= 0 && h < 0.02 && h > -MAT.deepest - 0.2) {
      const m = this.mats[i];
      if (o.mat !== i && o.vy < -1) thump(-o.vy, { x, y: m.y + MAT.top, z });
      if (o.vy < 0) o.sang = false;
      else if (!o.sang && o.vy > 2.2) {
        o.sang = true; // once a bounce
        springs(o.vy, { x, y: m.y + MAT.top, z });
      }
      o.mat = i;
      o.turn = null;
      this.drawnMats?.press(i, x - m.x, z - m.z, -h);
    } else {
      if (o.turn) {
        o.turn.t += dt;
        if (o.turn.t >= o.turn.len) o.turn = null;
      } else if (crouch && i >= 0 && h > 0.15) {
        const len = flipTime(h, o.vy);
        if (len) o.turn = { t: 0, len, back: ahead < -0.35 };
      }
      o.mat = -1;
    }
    return null;
  }

  /** How far round another player is in the air (rad, + forward). */
  flipOf(name: string): number {
    const t = this.others.get(name)?.turn;
    return t ? flipAngle(t.t, t.len) * (t.back ? -1 : 1) : 0;
  }

  /** The height of the mat under feet at `y`, for a figure's feet in it; null: not in one. */
  floorAt(x: number, z: number, y: number): number | null {
    const i = this.under(x, z, MAT.r);
    if (i < 0) return null;
    const h = overMat(this.mats[i], y);
    return h < 0.02 && h > -MAT.deepest - 0.2 ? Math.min(y, this.mats[i].y + MAT.top) : null;
  }

  // ---- Every frame ----------------------------------------------------------------------------------------------

  /**
   * Once a frame, after the players: what moves by itself. `low`: the Low preset; `on`: not in Zombies; `cleared`: a game is
   * fought where the public ones stand; `pace`: how fast you go (m/s).
   */
  update(dt: number, camera: THREE.Vector3, low: boolean, on: boolean, cleared: boolean, pace = 0): void {
    this.clock += dt;
    if (low !== this.low || on !== this.enabled || cleared !== this.cleared || !this.set) {
      this.set = true;
      if (!on || cleared !== this.cleared) this.drop();
      Object.assign(this, { low, cleared, enabled: on });
      for (const b of this.blocks) this.world.setSolid(b.n, on && this.shown(b.open));
    }
    for (const [name, o] of this.others) if (this.clock - o.at > 3) this.others.delete(name);
    this.drawnMats?.update(dt, (i, m) => this.shown(this.open.mats[i]) && Math.hypot(m.x - camera.x, m.z - camera.z) < DRAW);
    this.seats?.update(dt, (i, s) => this.shown(this.open.seats[i]) && Math.hypot(s.x - camera.x, s.z - camera.z) < DRAW);
    this.rest.update(dt);
    this.play.update(dt, camera, on);
    this.treats.update(dt, camera, pace);
    this.company(dt);
  }
  private set = false;

  /** Someone who sits still by day, out of doors and in the dry, gets company (toys/robin.ts). */
  private company(dt: number): void {
    const s = this.rest.settled > STILL && !this.low && this.enabled && !this.cleared && mood.night < 0.3 && mood.wet < 0.25 && mood.snowing < 0.4 ? this.rest.place : null;
    if (!this.robin) {
      if (!s || this.robinAsked || !this.rest.outdoors) return;
      this.robinAsked = true;
      void import('./robin').then((m) => {
        this.robin = new m.Robin(this.world);
        this.robin.onCome = () => {
          this.guest = this.clock + SHOW;
        };
        this.group.add(this.robin.group);
      });
      return;
    }
    this.robin.update(dt, s && (this.robin.here || this.rest.outdoors) ? { x: s.x, z: s.z, yaw: s.yaw, floor: s.floor, beside: this.rest.beside } : null, this.alarm);
    this.alarm = false;
  }

  /** A shot or a blast at `at`: it frightens the robin off. */
  scare(at: { x: number; z: number }): void {
    if (this.robin && Math.hypot(at.x - this.robin.group.position.x, at.z - this.robin.group.position.z) < 45) this.alarm = true;
  }

  /** A shot fired at `from` landed on one of them: the mat quivers where it hit, the seat is knocked on, on its ropes. */
  shot(point: THREE.Vector3, from: THREE.Vector3, on: THREE.Object3D): void {
    if (on === this.drawnMats?.mesh) {
      const i = matUnder(this.mats, point.x, point.z, MAT.r + 0.1);
      if (i >= 0) this.drawnMats.quiver(i, point.x - this.mats[i].x, point.z - this.mats[i].z);
    } else if (this.seats && on === this.seats.mesh) {
      let best = -1;
      let near = 4;
      this.seats.at.forEach((s, i) => {
        const d = Math.hypot(point.x - s.x, point.z - s.z);
        if (d < near) [best, near] = [i, d];
      });
      if (best < 0) return;
      const [x, z, yaw] = [point.x - from.x, point.z - from.z, this.seats.at[best].yaw];
      this.seats.knock(best, (x * Math.sin(yaw) + z * Math.cos(yaw)) / Math.max(0.5, Math.hypot(x, z)));
    }
  }

  /** Whether one is drawn, in a garden or in a public place (`open`). */
  private shown(open: boolean): boolean {
    return open ? !this.cleared : !this.low;
  }

  private under(x: number, z: number, r = EDGE): number {
    const i = matUnder(this.mats, x, z, r);
    return i >= 0 && !this.shown(this.open.mats[i]) ? -1 : i;
  }
}
