import * as THREE from 'three';
import { copy, GOALS, HALF, LEVELS, R, RODS, table, type KickerTable, type Told } from '../../shared/kicker.mjs';
import { sideAt, type KickerPlace } from '../../shared/toyPlaces.mjs';
import { t } from '../i18n';
import { key, type Control } from '../shortcuts';
import type { AtPlay, Held, Rider, ToyInput } from './held';
import { Ahead } from './kickerAhead';
import { Hands } from './kickerHands';
import { FIELD, inKicker, KickerLook, rise, type Seen } from './kickerLook';
import { faceOf, KickerPlayer, placeOf, toWorld } from './kickerPose';
import { bead, board, comesIn, foot, goal, nudge, post, stop, take } from './kickerSound';
import { Room } from './own';
import type { Film, PlayDeps, Score, Table } from './play';
import { wayRound, type Round } from './round';
import { applause, Rumble } from './tones';

/**
 * Table football in the Sparrenhof's lounge (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for people
 * to interact with"): against the café, or two players against each other, first to five. What you do is what your hands do:
 * looking up and down slides the rods, looking aside turns them, the fire key swings your men back and lets them kick
 * (toys/kickerHands.ts). You hold two rods at a time and take the other two by yourself as the ball gets past.
 *
 * The ball, the men and the goals are in shared/kicker.mjs. Alone this page runs it; together the server does
 * (server/toyTables.mjs), and toys/kickerAhead.ts keeps this page's table level with it. The rods, the men, the ball and
 * the beads are drawn here (toys/kickerLook.ts) in the place of the café's own as soon as you are near.
 */

/** m/s to your place at the table; m from it where your hands take the rods */
const PACE = 3;
const NEAR = 0.12;
/** The camera, on your side of the table: m along it with the ball, how high, how far from its middle; where it looks; degrees on a wide screen */
const VIEW = { along: 0.1, high: 1.86, out: 0.7, to: [0.16, 0.74, 0.12], fov: 50 } as const;
/** Your view as you walk away again (rad); m from your head within which the camera would only see hair */
const TILT = -0.32;
const HEAD = 0.75;
/** s between the messages with your moves */
const SEND = 0.05;
/** m from which our table takes the café's own one's place, and from which that one will do again; from which you no longer hear how it stands (server/toyTables.mjs HEAR) */
const OURS = [13, 16] as const;
const GONE = 29;
/** s a goal's bead waits, and takes to go over */
const COUNT = 0.55;
const OVER = 0.15;
const SAY = 2.4;
const KEEP = 'briel.kicker';
const START = 2;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const toward = (v: number, to: number, by: number): number => (Math.abs(to - v) <= by ? to : v + Math.sign(to - v) * by);
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
type Side = 0 | 1;

interface Player {
  side: Side;
  body: KickerPlayer;
}

export class KickerCorner implements Table {
  on = false;
  mine: AtPlay | null = null;
  readonly film: Film = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: VIEW.fov, w: 0 };
  private readonly ahead = new Ahead();
  private readonly players = new Map<string, Player>();
  private name = '';
  private side: Side = 0;
  /** The game runs on this page */
  private local = false;
  /** The table as it is drawn */
  private readonly w: KickerTable = table();
  private readonly seen: Seen = { w: this.w, x: 0, y: 0, h: R, ball: false, q: new THREE.Quaternion(), beads: [new Array<number>(GOALS).fill(0), new Array<number>(GOALS).fill(0)] };
  /** On its way down behind a goal: s, and m/s it still goes on */
  private sunk: { t: number; vx: number; vy: number } | null = null;
  /** m the ball comes in over the field */
  private high = 0;
  private counted: [number, number] = [0, 0];
  private wait = 0;
  private won = -1;
  private readonly hands = new Hands();
  /** The way you look at the table when your hands are still (a camera's yaw and pitch) */
  private yaw = 0;
  private tilt = 0;
  private first = true;
  private asked = 0;
  private walk = 0;
  private there = false;
  private since = 0;
  private follow = 0;
  private sends = 0;
  /** The table had this frame already */
  private ran = false;
  private readonly eye = new THREE.Vector3();
  private clock = 0;
  private lastFoot = 0;
  private said: { text: () => string; until: number } | null = null;
  private level = START;

  private readonly round: Round;
  private readonly root = new THREE.Group();
  private readonly room: Room;
  private look: KickerLook | null = null;
  private lookOf: THREE.Material | null = null;
  private making: KickerLook | null = null;
  private ours = false;
  private looked = -9;
  private gone = false;
  private readonly rolls = new Rumble({ loud: [0.022, 0.07], edge: [260, 130, 900] });
  private readonly slides = new Rumble({ loud: [0.016, 0.045], edge: [420, 380, 1300] });
  private readonly at = new Array<number>(8).fill(0);

  constructor(private readonly b: KickerPlace, private readonly deps: PlayDeps) {
    this.round = { x: b.x, z: b.z, yaw: b.yaw, half: [1.02, 0.93] };
    this.root.position.set(b.x, b.floor, b.z);
    this.root.rotation.y = b.yaw;
    this.root.visible = false;
    this.root.updateMatrixWorld(true);
    this.room = new Room(this.root, 1, inKicker);
    deps.group.add(this.root);
    this.ahead.told = this.hears;
    try {
      const kept = Number(localStorage.getItem(KEEP) ?? START);
      if (Number.isInteger(kept) && kept >= 0 && kept <= LEVELS) this.level = kept;
    } catch {} // private window: as for someone new
  }

  // ---- Who plays ------------------------------------------------------------------------------------------------

  /** The other player */
  private get him(): string | null {
    for (const name of this.players.keys()) if (name !== (this.on ? this.name : this.deps.me())) return name;
    return null;
  }

  offer(): 'play' | 'join' | 'full' {
    if (!this.deps.together()) return 'play';
    let n = 0;
    for (const name of this.players.keys()) if (name !== this.deps.me()) n++;
    return n > 1 ? 'full' : n ? 'join' : 'play';
  }

  join(p: { x: number; z: number; yaw: number }): void {
    this.name = this.deps.me() || 'you';
    this.local = !this.deps.together();
    this.on = true;
    this.first = true;
    this.hands.fresh();
    this.there = false;
    this.yaw = p.yaw;
    this.tilt = NaN;
    this.asked = this.walk = this.since = this.follow = this.film.w = 0;
    this.said = null;
    // On the side you stand on, or on the other when someone is there.
    const him = this.players.get(this.him ?? '');
    this.side = him ? (him.side ? 0 : 1) : sideAt(this.b, p.x, p.z);
    if (!this.local) return this.deps.send({ t: 'toy', at: this.b.id, do: 'join', l: this.level });
    this.ahead.alone(this.name, this.level, this.side);
    this.seat([[this.name, this.side]]);
  }

  leave(): void {
    if (!this.on) return;
    this.on = false;
    this.mine = null;
    if (this.local) {
      this.local = false;
      this.seat([]);
      return;
    }
    this.deps.send({ t: 'toy', at: this.b.id, do: 'leave' });
    this.ahead.side = -1;
  }

  hear(m: Record<string, unknown>): void {
    if (this.local) return;
    if (m.k !== undefined) return this.ahead.hear(m.k);
    const p = (m.s as { p?: unknown } | null | undefined)?.p;
    if (Array.isArray(p)) this.seat(p.filter((q): q is [string, Side] => Array.isArray(q) && typeof q[0] === 'string' && (q[1] === 0 || q[1] === 1)).slice(0, 2));
  }

  /** Who is at the table now, and on which side. */
  private seat(list: [string, Side][]): void {
    for (const name of this.players.keys()) if (!list.some(([n]) => n === name)) this.players.delete(name);
    for (const [name, side] of list) {
      const p = this.players.get(name);
      if (p) p.side = side;
      else this.players.set(name, { side, body: new KickerPlayer() });
    }
    const me = this.on ? this.players.get(this.name) : undefined;
    if (me) this.side = me.side;
    this.ahead.side = me ? me.side : -1;
    if (!list.length) this.ahead.end();
  }

  // ---- You ------------------------------------------------------------------------------------------------------

  step(p: Rider, dt: number, input: ToyInput): Held {
    const { b } = this;
    const me = this.players.get(this.name);
    this.asked += dt;
    // Not let in (someone was quicker), or together no more: you are free again.
    if ((!me && this.asked > 2.5) || this.local === this.deps.together()) this.leave();
    const base = { feet: p.feet + (b.floor - p.feet) * (1 - Math.exp(-dt * 9)), vy: 0, eye: [0, 1.65, 0] as [number, number, number], mat: 'pave' };
    if (!this.on || input.jumpPressed) {
      this.leave();
      return { ...base, x: p.x, z: p.z, vx: 0, vz: 0, done: true };
    }
    // To your place, round the table.
    const to = placeOf(b, this.side);
    const [nx, nz] = wayRound(this.round, [p.x, p.z], to);
    const [gx, gz] = [nx - p.x, nz - p.z];
    const next = Math.hypot(gx, gz);
    const left = Math.hypot(to[0] - p.x, to[1] - p.z);
    this.walk = left > 0.02 ? this.walk + dt : 0;
    const go = next > 1e-4 ? Math.min(next, Math.min(PACE, 0.25 + left * 5, 0.5 + this.walk * 9) * dt) / next : 0;
    const [x, z] = [p.x + gx * go, p.z + gz * go];
    this.there = !!me && left < NEAR;
    if (this.there) this.since += dt;

    // How far you turned and looked up in this frame is what your hands do; your view goes back to the table each time.
    if (Number.isNaN(this.tilt)) this.tilt = p.pitch;
    const [right, up] = this.first ? [0, 0] : [turnTo(p.yaw, this.yaw), (p.pitch - this.tilt) * (this.deps.inverted() ? -1 : 1)];
    this.first = false;
    if (this.there) this.hands.step(dt, { right, up, x: input.moveX, y: input.moveY, fire: input.fireHeld, still: input.aimHeld }, this.w, this.side);
    const k = 1 - Math.exp(-dt * 6);
    this.yaw += turnTo(this.yaw, faceOf(b, this.side)) * k;
    this.tilt += (TILT - this.tilt) * k;

    this.run(dt);
    if (me) {
      this.mine = me.body.step(dt, x, z, b, this.w, this.side, this.there);
      if (left > 0.5) this.mine.yaw = Math.atan2(-gx, -gz);
      // Your head is left out as soon as the camera gets to it.
      const head = Math.hypot(this.eye.x - x - this.mine.lean[0] * 0.6, this.eye.y - b.floor - 1.5, this.eye.z - z - this.mine.lean[1] * 0.6);
      this.mine.hidden = head < HEAD ? 'head' : false;
    }
    this.camera(dt);
    return { ...base, x, z, vx: dt > 0 ? (x - p.x) / dt : 0, vz: dt > 0 ? (z - p.z) / dt : 0, turn: turnTo(p.yaw, this.yaw), nod: this.tilt - p.pitch };
  }

  /** Over your own hands, the whole table before you. */
  private camera(dt: number): void {
    const f = this.film, { b, side } = this;
    f.w = Math.min(1, f.w + dt / 0.7);
    const x = this.w.on ? this.seen.x * (side ? -1 : 1) : 0;
    this.follow += (x - this.follow) * (1 - Math.exp(-dt * 3));
    const [px, pz] = toWorld(b, side, this.follow * VIEW.along, VIEW.out);
    const [ax, az] = toWorld(b, side, this.follow * VIEW.to[0], VIEW.to[2]);
    f.p.set(px, b.floor + VIEW.high, pz);
    _m.lookAt(f.p, _at.set(ax, b.floor + VIEW.to[1], az), _up);
    f.q.setFromRotationMatrix(_m);
    // On a narrower screen a wider view: both goals stay in it.
    const wide = Math.max(1, 1.6 / (innerWidth / Math.max(1, innerHeight)));
    f.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(VIEW.fov / 2)) * wide));
  }

  private say(text: () => string, long = SAY): void {
    this.said = { text, until: this.clock + long };
  }

  line(control: Control): string {
    if (!this.on || !this.players.has(this.name)) return '';
    const keys = { shoot: key('shoot', control), aim: key('aim', control), use: key('use', control) };
    // What the keys do: at first how to slide and kick, then the finer things.
    const kbm = control === 'kbm';
    const { kicks } = this.hands;
    if (kicks < 3 && this.since < 25) return t(kbm ? 'kicker.how.kbm' : 'kicker.how.stick', keys);
    if (kicks < 9 && this.since < 40) return t(kbm ? 'kicker.how2.kbm' : 'kicker.how2.stick', keys);
    return t('play.stop', keys);
  }

  /** The goals each has made; beside it what just happened. */
  score(): Score | null {
    if (!this.on || !this.players.has(this.name)) return null;
    const { a, b, name } = this.stands;
    const said = this.said && this.clock < this.said.until ? this.said.text() : '';
    return { seats: [{ name: t('play.you'), n: String(a), best: this.won === this.side }, { name, n: String(b), best: this.won === 1 - this.side }], note: said || t('kicker.aim', { n: GOALS }), fresh: !!said };
  }

  /** How it stands, as the texts tell it. */
  private get stands(): { a: number; b: number; name: string } {
    const { score } = this.ahead;
    return { a: score[this.side], b: score[1 - this.side], name: this.him ?? t('kicker.cafe') };
  }

  // ---- The table ------------------------------------------------------------------------------------------------

  /** One frame of the table: before the hands go to its rods, so whoever comes first in a frame has it done. */
  private run(dt: number): void {
    if (this.ran) return;
    this.ran = true;
    const { ahead: a, w } = this;
    a.step(dt, this.hands.push, this.hands.turns);
    this.hands.push.fill(0);
    const pair = [w.h[0], w.h[1]];
    const on = w.on;
    if (a.live) copy(a.w, w);
    else {
      w.on = false;
      for (let i = 0; i < 8; i++) w.a[i] *= Math.exp(-dt * 5);
    }
    for (const p of this.players.values()) if (a.live && on && w.h[p.side] !== pair[p.side]) take(this.ear(p.side ? -0.17 : 0.17, p.side ? -0.45 : 0.45));
    if (this.on && !this.local && (this.sends += dt) >= SEND) {
      this.sends = Math.min(SEND, this.sends - SEND);
      const m = a.send();
      if (m) this.deps.send({ t: 'toy', at: this.b.id, do: 'rods', ...m });
    }
    if (a.won !== this.won) {
      this.won = a.won;
      if (a.won === 0 || a.won === 1) this.over(a.won);
    }
  }

  /** What is heard at the table. */
  private readonly hears: Told = (kind, v, x, y) => {
    const at = this.ear(x, y);
    if (kind === 'foot') {
      if (this.clock - this.lastFoot > 0.025) foot(at, v);
      this.lastFoot = this.clock;
    } else if (kind === 'board') board(at, v);
    else if (kind === 'post') post(at, v);
    else if (kind === 'nudge') nudge(this.ear(0, 0));
    else if (kind === 'in') {
      comesIn(at);
      this.high = 0.03;
      this.sunk = null;
      this.seen.ball = false; // it comes from the side, it doesn't roll there
    } else {
      const [vx, vy] = [this.w.b[2], this.w.b[3]];
      goal(at, Math.hypot(vx, vy));
      this.sunk = { t: 0, vx: (x < 0 ? -1 : 1) * clamp(Math.abs(vx), 0.4, 3), vy: vy * 0.3 };
      const by = v === 1 ? 0 : 1; // who scored: 1 red, 2 blue
      if (this.on) this.say(() => t(by === this.side ? 'kicker.goal' : 'kicker.against', this.stands));
    }
  };

  /** A game is over. */
  private over(won: Side): void {
    const at = this.ear(0, 0);
    at.y += 0.6;
    const cafe = this.players.size < 2 && ![...this.players.values()].some((p) => p.side === won);
    applause(at, cafe ? 3 : 7, cafe ? 1.4 : 3);
    if (!this.on) return;
    const mine = won === this.side;
    const alone = this.players.size < 2;
    if (alone) {
      this.level = clamp(this.level + (mine ? 1 : -1), 0, LEVELS);
      try {
        localStorage.setItem(KEEP, String(this.level));
      } catch {} // private window: only for now
    }
    const s = this.stands;
    this.say(() => t(mine ? (alone ? 'kicker.wonCafe' : 'kicker.won') : alone ? 'kicker.lostCafe' : 'kicker.lost', s), 6.5);
  }

  // ---- The others -----------------------------------------------------------------------------------------------

  other(name: string, x: number, z: number, y: number, _yaw: number, dt: number): AtPlay | null {
    const p = this.players.get(name);
    const { b } = this;
    if (!p || (this.on && name === this.name) || Math.hypot(x - b.x, z - b.z) > 3.4 || Math.abs(y - b.floor) > 1) return null;
    this.run(dt);
    const [px, pz] = placeOf(b, p.side);
    return p.body.step(dt, x, z, b, this.w, p.side, Math.hypot(px - x, pz - z) < 0.3);
  }

  // ---- What is to be seen ---------------------------------------------------------------------------------------

  private ear(x: number, y: number): { x: number; y: number; z: number } {
    const [wx, wz] = toWorld(this.b, 0, x, y);
    return { x: wx, y: this.b.floor + FIELD, z: wz };
  }

  ready(): void {
    // Its parts are made one by one as you come near (swap).
  }

  /** The café's own table out of the way while you are near, once ours is there; looked for now and then, as its rooms are made anew. */
  private swap(camera: THREE.Vector3): void {
    const far = Math.hypot(camera.x - this.b.x, camera.z - this.b.z);
    if (this.ours && far > OURS[1]) {
      this.ours = false;
      this.room.out(false);
    }
    const next = this.making;
    if (next) {
      if (next.more()) return;
      this.making = null;
      const of = this.lookOf;
      void this.deps.compile(next.root).then(() => {
        if (this.gone || of !== this.lookOf) return next.dispose();
        this.look?.dispose();
        this.look = next;
        this.root.add(next.root);
        this.looked = -9;
      });
      return;
    }
    if (this.clock - this.looked < 1.5 || far > OURS[this.ours ? 1 : 0]) return;
    this.looked = this.clock;
    const scene = this.deps.scene();
    if (!scene) return;
    if (this.look) {
      this.ours = true;
      this.room.out(true);
    }
    this.room.find(scene);
    const mesh = this.room.mesh;
    if (!mesh || mesh.material === this.lookOf) return;
    // The café's rooms are drawn another way than ours is made for: with their light, once more.
    this.lookOf = mesh.material as THREE.Material;
    this.making = KickerLook.on(mesh, new THREE.Matrix4().copy(this.root.matrixWorld).invert().multiply(mesh.matrixWorld));
  }

  update(dt: number, camera: THREE.Vector3): void {
    this.clock += dt;
    this.eye.copy(camera);
    this.swap(camera);
    // Alone it waits for you while you are in the menu.
    if (!(this.on && this.local)) this.run(dt);
    const ran = this.ran;
    this.ran = false;
    if (!this.on) {
      this.film.w = Math.max(0, this.film.w - dt / 0.45);
      if (this.players.size && Math.hypot(camera.x - this.b.x, camera.z - this.b.z) > GONE) this.seat([]);
    }
    if (ran) {
      this.ball(dt);
      this.count(dt);
      this.listen(dt);
    }
    const show = !!this.look && this.ours && this.room.there;
    this.root.visible = show;
    if (show) this.look!.show(this.seen);
  }

  /** The ball, rolling, or on its way down behind a goal. */
  private ball(dt: number): void {
    const s = this.seen, { w, sunk } = this;
    if (w.on) {
      const [x, y] = this.ahead.ball;
      const [dx, dy] = [x - s.x, y - s.y];
      const d = Math.hypot(dx, dy);
      if (s.ball && d > 1e-6 && d < 0.4) s.q.premultiply(_q.setFromAxisAngle(_at.set(dy / d, 0, -dx / d), d / R));
      s.x = x;
      s.y = y;
      s.ball = true;
      this.high = Math.max(0, this.high - dt * 0.35);
      s.h = R + rise(x, y) + this.high;
      this.sunk = null;
    } else if (sunk) {
      sunk.t += dt;
      s.x = clamp(s.x + sunk.vx * dt, -HALF[0] - 0.02, HALF[0] + 0.02);
      s.y = clamp(s.y + sunk.vy * dt, -0.08, 0.08);
      s.h = R - 4.9 * sunk.t * sunk.t;
      if (s.h < -0.09) {
        s.ball = false;
        this.sunk = null;
      }
    } else s.ball = false;
  }

  /** The beads on the rails: one goes over for each goal, all of them back for a new game. */
  private count(dt: number): void {
    const { score } = this.ahead;
    const at = (side: number) => this.ear(0, side ? -0.36 : 0.36);
    if (score[0] !== this.counted[0] || score[1] !== this.counted[1]) {
      this.wait += dt;
      if (this.wait > COUNT) {
        for (const side of [0, 1]) if (score[side] !== this.counted[side]) bead(at(side));
        this.counted = [score[0], score[1]];
        this.wait = 0;
      }
    } else this.wait = 0;
    this.seen.beads.forEach((side, i) => (side as number[]).forEach((v, j) => {
      (side as number[])[j] = toward(v, this.counted[i] > j ? 1 : 0, dt / OVER);
    }));
  }

  /** The ball that rolls, the rods that slide and run into their stops. */
  private listen(dt: number): void {
    const { w } = this;
    const v = this.ahead.live && w.on ? Math.hypot(w.b[2], w.b[3]) : 0;
    this.rolls.set(this.ear(this.seen.x, this.seen.y), v, dt);
    let slid = 0;
    for (let i = 0; i < 8; i++) {
      const by = dt > 0 ? Math.abs(w.s[i] - this.at[i]) / dt : 0;
      const end = RODS[i].travel - 1e-4;
      if (by < 4) slid += by;
      if (by > 0.3 && Math.abs(w.s[i]) >= end && Math.abs(this.at[i]) < end) stop(this.ear(RODS[i].x, RODS[i].side ? -0.36 : 0.36), Math.min(2.4, by));
      this.at[i] = w.s[i];
    }
    this.slides.set(this.ear(0, 0), Math.min(3, slid), dt);
  }

  dispose(): void {
    this.gone = true;
    this.room.out(false);
    this.making?.dispose();
    this.look?.dispose();
    this.look = this.making = null;
    this.rolls.stop();
    this.slides.stop();
    this.root.removeFromParent();
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _at = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
