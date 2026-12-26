import * as THREE from 'three';
import { DARTS, Darts, FAR, scoreAt, START } from '../../shared/darts.mjs';
import { Regular } from '../../shared/regular.mjs';
import { ahead, LINE, REGULAR, right, STAND, throwSpot, type BoardPlace } from '../../shared/toyPlaces.mjs';
import { t } from '../i18n';
import { mood } from '../world/mood';
import { key, type Control } from '../shortcuts';
import { Chalk } from './chalk';
import { AimMark, boardFace, BoardLamp, DART_LONG, DartSet, FLIGHTS } from './dartLook';
import { AGAIN, OUT, SIDE, Thrower } from './dartPose';
import { chalk as chalkSound, clatter, knock, thok, tug, whoosh } from './dartSound';
import type { AtPlay, Held, Rider, ToyInput } from './held';
import { Room } from './own';
import type { Film, PlayDeps, Score, Table } from './play';
import { company, HOMES, LATE, nameOf, RegularFigure } from './regular';
import { applause } from './tones';
import { Ways } from './ways';

/**
 * Darts at a board in one of the cafés (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for people to
 * interact with"): 301 down to exactly 0, alone or with one other. You step up to the line, side-on as players do; the
 * mouse, the stick or the walking keys move your aim, which sways with your hand. Holding the fire key steadies it, for a
 * moment; letting go throws. The darts stick where they land, you walk up and pull them out, and the slate beside the
 * board keeps the score in chalk.
 *
 * The rules are in shared/darts.mjs. Alone this page counts; together the server does (server/toyTables.mjs) and says
 * how it stands: both go through `hear`, and nothing is counted before its dart is in the board.
 */

/** Aiming: mm the aim goes per rad you turn (the board from the camera), mm/s with the stick or the keys, and how far from the bull at most. */
const TURN = 3270;
const PUSH = 150;
const WIDE = 285;
/**
 * The hand (mm): how far it sways at rest and once steadied, s until it is, s it stays so before the arm tires, and what
 * no hand helps: how far off a dart goes by itself.
 */
const HAND = { free: 27, still: 8, in: 0.75, hold: 2.6, tired: 4, slip: 3.2 };
/** s a dart flies; how deep its point goes in (m) */
const FLY = 0.34;
const DEEP = 0.011;
/** Round the board: as far from the bull as a dart still sticks (mm) */
const CATCH = 300;
/** After a turn's last dart (s): a look at them, at the board by, a dart out every, and out of it for good */
const PULL = { look: 0.5, there: 1.65, each: 0.25, out: 2.4 };
/** m/s up to the board and back; m from its face you stand to pull them out */
const PACE = 2.5;
const BY = 0.6;
/** Where the other one waits: m behind the line and to the right, the first that is free */
const ASIDE: [number, number][] = [[0.4, -0.95], [1.05, -0.8], [1.0, 0.95], [1.5, 0.3]];
/** Where the café's regular does: further back, out of your camera */
const BEHIND: [number, number][] = [[1.35, -0.95], [1.5, -0.35], [1.75, 0.9], [1.0, 0.95], [0.4, -0.95]];
/** s a throw let go too early still counts */
const SOON = 0.5;
/** s a result shows */
const SAY = 2.2;
const KEEP = 'briel.darts';
/** How bright the board's lamp burns while nobody plays */
const GLOW = 0.6;
/** m from which you no longer hear how a game stands (server/toyTables.mjs HEAR) */
const GONE = 29;

const smooth = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** A dart on its way, or that has fallen. */
interface Flying {
  by: string;
  /** mm from the bull; and there in the world */
  x: number;
  y: number;
  to: THREE.Vector3;
  from: THREE.Vector3 | null;
  /** s since the throw began; below OUT it is in the hand still */
  t: number;
  /** How it stands once it is in (heard meanwhile) */
  then: Darts | null;
  mine: boolean;
  /** s it has waited for whoever throws it to be at the line (the café's regular) */
  wait?: number;
}
interface Stuck {
  m: THREE.Matrix4;
  /** Turned a little aside and up as it stands in the board, and how it still trembles */
  tilt: [number, number, number];
  t: number;
  at: THREE.Vector3;
  by: number;
  /** Off the board: it falls to the floor */
  fall: { v: THREE.Vector3; spin: number; down: boolean } | null;
}
/** Someone who takes part. */
interface Seat {
  pose: Thrower;
  colour: number;
}
type Said = { text: () => string; until: number } | null;

export class DartCorner implements Table {
  on = false;
  mine: AtPlay | null = null;
  readonly film: Film = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 40, w: 0 };
  /** How it stands, as far as it is to be seen; and who counts when you are alone */
  private game = new Darts();
  private local: Darts | null = null;
  private name = '';
  private readonly A: [number, number];
  private readonly R: [number, number];
  private readonly face = new THREE.Group();
  private readonly set = new DartSet(16);
  private readonly mark = new AimMark();
  private readonly slate = new THREE.Group();
  /** The slate the game hangs there, and whether it is dimmed for Low */
  private hung: THREE.Group | null = null;
  private dim = false;
  private readonly chalk = new Chalk(460, 560);
  private seats = new Map<string, Seat>();
  private flying: Flying[] = [];
  private stuck: Stuck[] = [];
  private pull: { t: number; by: string; out: number } | null = null;
  private clock = 0;
  private looked = 0;
  private aside: [number, number];
  /** The café's regular: who plays them when you play without the server, and their figure (toys/regular.ts); where they wait, and where everybody else in the game is */
  private readonly brain = new Regular('darts');
  private readonly guest: RegularFigure | null;
  private readonly behind: [number, number];
  private readonly stands = new Map<string, [number, number]>();
  private hush = false;
  /** You: the way your figure faces, your aim (mm), your hand, whether the fire key was down */
  private turn = 0;
  private aim: [number, number] = [0, 0];
  private hand = { held: 0, w: 0, seed: Math.random() * 100 };
  /** The key was down for a throw that is still to come, and s since it was let go */
  private was = false;
  private late = 0;
  private pointing: [number, number] = [0, 0];
  private walk = 0;
  private sent = -1;
  private asked = 0;
  /** The way to the line from wherever you come; you are on it still; the way you looked before counts for nothing */
  private readonly ways: Ways;
  private coming = true;
  private first = true;
  /** From when on walking off ends it for you, once somebody has won */
  private over = 0;
  private said: Said = null;
  private wiped = '';
  private due = 0;
  /** The café's own darts, found and (`off`) out of the way; the board's numbers and lamp are made */
  /** What stands out before the board's face: the café's own darts */
  private readonly room: Room;
  private off = false;
  private numbers: THREE.Group | null = null;
  private lamp: BoardLamp | null = null;
  private lit = 0;
  private gone = false;
  private best = 0;
  /** Until when the camera looks back from beside the board: at the café's regular, who comes up to you; and it does so now, from which side */
  private greet = 0;
  private front = 0;
  /** The camera: where it is on its way to */
  private shot = { side: 0.42, up: 1.72, back: 0.7, fov: 18, x: 0, y: 0 };

  constructor(private readonly b: BoardPlace, private readonly deps: PlayDeps) {
    this.A = ahead(b.yaw);
    this.R = right(b.yaw);
    this.aside = ASIDE.find(([back, side]) => deps.free(...throwSpot(b, back, side), b.floor)) ?? ASIDE[0];
    const line = throwSpot(b);
    this.ways = new Ways(...line, 3.4, (x, z) => deps.free(x, z, b.floor), [line]);
    this.behind = BEHIND.find((p) => Math.hypot(p[0] - this.aside[0], p[1] - this.aside[1]) > 0.7 && deps.free(...throwSpot(b, ...p), b.floor)) ?? this.aside;
    this.guest = HOMES[b.id] ? new RegularFigure(b.id, HOMES[b.id], b.floor, ...line, this.ways, deps) : null;
    // The board's own place in the world: x to the right as you look at it, y up, z to you.
    this.face.position.set(b.x, b.y, b.z);
    this.face.rotation.y = b.yaw;
    this.face.add(this.mark.group);
    this.face.updateMatrixWorld(true);
    const before = (v: THREE.Vector3) => Math.abs(v.x) < 0.22 && Math.abs(v.y) < 0.22 && v.z > -0.02 && v.z < 0.24;
    this.room = new Room(this.face, 0.3, (c) => c.every(before) && c.some((v) => v.z >= 0.004));
    this.mark.group.visible = false;
    const [sx, sy, sz, w, h, hang] = b.slate;
    this.slate.position.set(sx, sy, sz);
    if (hang) this.slate.add(this.hung = slateBoard(w, h));
    const chalked = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: this.chalk.texture, transparent: true, depthWrite: false, roughness: 1 }));
    chalked.position.z = 0.003;
    chalked.userData.ignoreRay = true;
    chalked.receiveShadow = true;
    this.slate.add(chalked);
    this.face.add(this.slate);
    // Shown once their shaders are there.
    void deps.compile(new THREE.Group().add(this.face, this.set.group)).then(() => {
      if (!this.gone) deps.group.add(this.face, this.set.group);
    });
    this.invite();
    try {
      const kept = Number(localStorage.getItem(KEEP));
      if (Number.isInteger(kept) && kept >= 6) this.best = kept;
    } catch {} // private window: no best yet
  }

  // ---- Who plays ------------------------------------------------------------------------------------------------

  offer(): 'play' | 'join' | 'full' {
    const n = this.game.players.filter((p) => p.name !== this.deps.me() && p.name !== REGULAR).length; // (the café's regular makes room)
    return !this.deps.together() || !n ? 'play' : n > 1 ? 'full' : 'join';
  }

  far(x: number, z: number): number {
    return this.ways.far(x, z);
  }

  join(p: { x: number; z: number; yaw: number }): void {
    this.name = this.deps.me() || 'you';
    this.local = this.deps.together() ? null : new Darts();
    this.coming = this.first = true;
    this.on = true;
    this.turn = p.yaw;
    this.aim = [0, 0];
    this.hand.held = this.hand.w = this.walk = this.asked = 0;
    this.was = false;
    this.sent = -1;
    this.said = null;
    this.film.w = 0;
    Object.assign(this.shot, WAIT);
    this.out({ do: 'join' });
  }

  leave(): void {
    if (!this.on) return;
    this.out({ do: 'leave' });
    this.on = false;
    this.mine = null;
    this.mark.group.visible = false;
    if (this.front) this.film.w = this.front = 0; // (no swing round from there)
    if (this.local) {
      this.local = null;
      this.show(new Darts());
    }
  }

  /** Once more, when somebody has won: asked of whoever counts, who takes it a moment after the last dart. */
  again(): boolean {
    if (!this.on || !this.game.winner) return false;
    this.out({ do: 'join' });
    return true;
  }

  /** To whoever counts: the server, or this page. */
  private out(m: { do: 'join' | 'leave' } | { do: 'regular'; on: 0 | 1 } | { do: 'dart'; x: number; y: number }): void {
    if (!this.local) return this.deps.send({ t: 'toy', at: this.b.id, ...m, ...(m.do === 'join' && company.on ? { regular: 1 } : {}) });
    const g = this.local;
    if (m.do === 'join') {
      if (!g.again(this.name, performance.now())) g.join(this.name);
      if (company.on) this.brain.meet(g);
    }
    if (m.do === 'regular' && !(m.on ? this.brain.meet(g) : this.brain.part(g))) return;
    if (m.do === 'leave' || (m.do === 'dart' && !g.throw(this.name, m.x, m.y, performance.now()))) return;
    this.hear({ s: g.state(), ...(m.do === 'dart' ? { e: [this.name, m.x, m.y] } : {}) });
  }

  hear(m: Record<string, unknown>): void {
    const s = Darts.read(m.s);
    if (!s) return;
    const e = m.e;
    if (Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1]) && Number.isFinite(e[2])) {
      const [by, x, y] = e as [string, number, number];
      // Your own is in the air already.
      const mine = by === this.name && this.on ? this.flying.find((f) => f.mine && !f.then) : null;
      if (mine) mine.then = s;
      else if (by === this.name && this.on) this.show(s);
      else {
        const seat = this.seats.get(by), regular = by === REGULAR && this.guest?.there === false;
        if (seat && !regular) seat.pose.since = 0;
        this.flying.push({ by, x, y, to: this.at(x, y), from: null, t: 0, then: s, mine: false, wait: regular ? 0 : undefined });
      }
      return;
    }
    const last = this.flying.at(-1);
    if (last) last.then = s;
    else this.show(s);
  }

  /** How it stands now, to be seen. */
  private show(s: Darts): void {
    const was = this.game;
    this.game = s;
    if (was.winner && !s.winner) this.said = null;
    if (this.on && s.find(this.name) && !!s.find(REGULAR) !== !!was.find(REGULAR)) {
      this.guest?.say(s.find(REGULAR) ? 'hello' : 'bye');
      if (s.find(REGULAR)) this.greet = this.clock + 2.3;
    }
    for (const name of this.seats.keys()) if (!s.find(name)) this.seats.delete(name);
    s.players.forEach((p, i) => {
      if (!this.seats.has(p.name)) this.seats.set(p.name, { pose: new Thrower(this.b), colour: i });
      this.seats.get(p.name)!.colour = i;
    });
    if (s.players.length && !was.players.length) this.begin();
    const thrower = s.players[s.turn]?.name ?? '';
    if (s.until && !was.until) {
      this.pull = { t: 0, by: thrower, out: 0 };
      this.due = this.clock + (s.winner ? 0.5 : PULL.there + 0.3);
      this.tell(s);
    } else if (!s.until && (was.until || !s.stuck.length)) {
      this.pull = null;
      this.stuck = [];
      if (s.players.length !== was.players.length || s.players.some((p) => !p.thrown && was.find(p.name)?.thrown)) this.due = this.clock + 0.25;
    }
    // The darts each still holds; and, come upon a game under way, those that are in the board.
    for (const [name, seat] of this.seats) seat.pose.darts = name === thrower && !s.until ? DARTS - s.stuck.length : 0;
    if (!s.until && this.stuck.length < s.stuck.length) this.stuck = s.stuck.map(([x, y]) => this.plant(x, y, s.turn, 9));
    if (!s.players.length) this.due = this.clock + 0.5;
  }

  /** What you hear of a turn that is over, or of a game. */
  private tell(s: Darts): void {
    const p = s.players[s.turn];
    if (!p) return;
    const mine = p.name === this.name && this.on;
    const ear = { x: this.b.x - this.A[0] * 3, y: this.b.y, z: this.b.z - this.A[1] * 3 };
    const got = s.stuck.reduce((sum, [x, y]) => sum + scoreAt(x, y).points, 0);
    this.regularThinks(s, p.name, got);
    if (s.winner) {
      this.over = this.clock + 1.2;
      applause(ear, 9, 3.4);
      if (!this.on) return;
      const first = !this.best || p.thrown < this.best;
      const [d, name, better, two] = [p.thrown, p.name, first && this.best > 0, s.players.length > 1];
      if (mine && first) {
        this.best = d;
        try {
          localStorage.setItem(KEEP, String(d));
        } catch {} // kept for this visit only
      }
      this.say(() => (mine ? t(better ? 'darts.wonBest' : two ? 'darts.wonTwo' : 'darts.won', { d }) : t('darts.lost', { name: nameOf(name) })), Infinity);
    } else if (this.on && !mine) this.say(() => (s.bust ? t('darts.bust', { n: p.left }) : t('darts.turn', { p: got })), 3);
    else if (this.on) {
      if (got >= 100 && !s.bust) applause(ear, got === 180 ? 8 : 3, got === 180 ? 2.4 : 1.1);
      const left = p.left;
      this.say(() => (s.bust ? t('darts.bust', { n: left }) : got === 180 ? t('darts.top') : t('darts.turn', { p: got })), 3);
    }
  }

  /** What the café's regular makes of a turn that is over: whose, and its points. */
  private regularThinks(s: Darts, by: string, got: number): void {
    const r = this.guest;
    if (!r || !s.find(REGULAR)) return;
    const theirs = by === REGULAR;
    if (s.winner) {
      r.react(theirs ? 'cheer' : 'clap');
      r.say(theirs ? 'won' : 'lost');
    } else if (theirs) {
      if (!s.bust && got >= 26) return;
      r.react('shake');
      r.say('miss');
    } else if (!s.bust && got >= 60) {
      if (got >= 100) r.react('clap', 1.9);
      r.say('good');
    }
  }

  private say(text: () => string, long = SAY): void {
    this.said = { text, until: this.clock + long };
  }

  /** What to do now, with the keys in use. */
  line(control: Control): string {
    const s = this.game;
    if (!this.on || !s.find(this.name)) return '';
    const use = key('use', control);
    const other = control === 'touch' ? '' : key('reload', control), theirs = !!other && !!s.find(REGULAR);
    if (s.winner) return theirs ? t('play.againRegular', { use, other }) : t('play.again', { use });
    const who = s.players[s.turn]?.name ?? '';
    if (who !== this.name) return who === REGULAR && other ? t('play.waitRegular', { use, other }) : t('play.wait', { name: nameOf(who), use });
    const how = t('darts.how', { shoot: key('shoot', control), use });
    return s.players.length < 2 && other && this.guest ? `${how} · ${t('play.invite', { other })}` : how;
  }

  /** What each has left and whose throw it is; beside it what the last dart did, and which one would finish it. */
  score(): Score | null {
    const s = this.game;
    const me = s.find(this.name);
    if (!this.on || !me) return null;
    const said = this.said && this.clock < this.said.until ? this.said.text() : '';
    const one = s.thrower === this.name ? finisher(me.left) : null;
    const two = s.players.length > 1;
    return {
      seats: s.players.map((p, i) => ({
        name: p.name === this.name ? t(two ? 'play.you' : 'darts.left') : nameOf(p.name), n: String(p.left), up: two && i === s.turn && !s.winner, won: two ? p.won : 0, best: s.winner === p.name,
        darts: i === s.turn && !s.winner ? (s.until ? 0 : DARTS - s.stuck.length) : undefined,
      })),
      note: said || (one ? t('darts.finish', { what: whatIs(...one) }) : two ? t('darts.aimTwo') : this.best && me.thrown >= DARTS ? t('play.best', { n: this.best }) : t('darts.aim')),
      fresh: !!said,
      says: this.guest?.says,
    };
  }

  // ---- You ------------------------------------------------------------------------------------------------------

  /** Your throw now, and nothing of yours still on its way. */
  private get up(): boolean {
    return this.game.thrower === this.name && this.sent < 0;
  }

  step(p: Rider, dt: number, input: ToyInput): Held {
    const b = this.b;
    const me = this.seats.get(this.name);
    const s = this.game;
    this.asked += dt;
    // Not let in (someone was quicker), or together no more: you are free again.
    if ((!me && this.asked > 2.5) || (!!this.local && this.deps.together()) || (!this.local && !this.deps.together())) this.leave();
    const base = { feet: p.feet + (b.floor - p.feet) * (1 - Math.exp(-dt * 9)), vy: 0, eye: [0, 1.65, 0] as [number, number, number], mat: 'pave' };
    if (!this.on || input.jumpPressed) {
      this.leave();
      return { ...base, x: p.x, z: p.z, vx: 0, vz: 0, done: true };
    }
    // It is over, and you walk off: free again.
    const off = !!s.winner && Math.hypot(input.moveX, input.moveY) > 0.5;
    if (off && this.clock < this.over) this.over = this.clock + 0.3; // (the keys that moved your last aim, held still)
    else if (off) {
      this.leave();
      return { ...base, x: p.x, z: p.z, vx: 0, vz: 0, done: true };
    }
    if (input.reloadPressed) this.withRegular();
    if (input.fireHeld || input.aimHeld) this.greet = 0; // you'd rather throw
    const { spot, mine, pull, next, at } = this.belongs(this.name, this.aside);
    this.stands.set(this.name, [p.x, p.z]);
    // From where you came from round the chairs and tables; from there on it is a step this way or that.
    const afoot = this.coming ? this.ways.far(p.x, p.z) : 0;
    this.coming &&= afoot > (next ? 0.3 : 1.1);
    const to = (this.coming && this.ways.next(p.x, p.z)) || spot;
    const [dx, dz] = [to[0] - p.x, to[1] - p.z];
    const left = this.coming ? Math.max(afoot, 0.5) : Math.hypot(dx, dz);
    this.walk = left > 0.03 ? this.walk + dt : 0;
    const pace = Math.min(PACE, 0.3 + left * 4, 0.6 + this.walk * 7);
    const l = Math.hypot(dx, dz);
    const go = Math.min(l, pace * dt);
    const [ux, uz] = l > 1e-4 ? [dx / l, dz / l] : [0, 0];
    const moving = left > 0.03;
    // The way your figure faces: where it walks, the board as you stand at it, side-on at the line.
    const want = left > 0.45 ? Math.atan2(-ux, -uz) : at ? b.yaw : b.yaw + (next ? SIDE : SIDE * 0.5);
    this.turn += turnTo(this.turn, want) * (1 - Math.exp(-dt * (left > 0.45 ? 9 : 7)));

    // The view turned since the last frame moves your aim, and is turned back.
    const [turned, tipped] = [turnTo(b.yaw, p.yaw), p.pitch];
    if (this.first) this.first = false; // (how you looked as you came up to it is no aim)
    else if (this.up) {
      const k = 1 - 0.45 * this.hand.w;
      this.aim[0] += -turned * TURN + input.moveX * PUSH * k * dt;
      this.aim[1] += tipped * TURN + input.moveY * PUSH * k * dt;
      const far = Math.hypot(...this.aim);
      if (far > WIDE) this.aim = [(this.aim[0] * WIDE) / far, (this.aim[1] * WIDE) / far];
    }
    this.pointing = this.steady(dt, input);
    const pose = me?.pose;
    if (pose) {
      const line = next && !moving && !pull;
      pose.draw += ((this.up && (input.fireHeld || input.aimHeld) ? 1 : 0) - pose.draw) * (1 - Math.exp(-dt * 9));
      // Let go throws; let go while the arm still comes up, it throws once it is.
      if (input.fireHeld) {
        this.was = mine;
        this.late = 0;
      } else if (this.was && this.up && pose.ready) {
        this.was = false;
        this.throwNow(pose);
      } else if (this.was && (this.late += dt) > SOON) this.was = false;
      this.grab(pose, this.name);
      const x = p.x + ux * go, z = p.z + uz * go;
      this.mine = pose.step(dt, x, z, b.floor, line || (mine && !!this.flying.length), this.at(...this.pointing));
      this.mine.yaw = this.turn;
    }
    this.camera(dt, mine && !(pull && pull.t > 0.75), pull);
    return { ...base, x: p.x + ux * go, z: p.z + uz * go, vx: dt > 0 ? (ux * go) / dt : 0, vz: dt > 0 ? (uz * go) / dt : 0, turn: -turned, nod: -tipped };
  }

  /** Where a player belongs now: at the line, by the board (`at`) to pull their darts out, or aside while the other one throws. */
  private belongs(name: string, aside: [number, number]): { spot: [number, number]; mine: boolean; next: boolean; at: boolean; pull: { t: number } | null } {
    const [b, s] = [this.b, this.game];
    const mine = !this.seats.has(name) || s.players[s.turn]?.name === name;
    const pull = this.pull?.by === name ? this.pull : null;
    const next = s.until && !s.winner ? s.players[(s.turn + 1) % s.players.length]?.name === name : mine;
    const at = !!pull && pull.t > PULL.look && pull.t < PULL.out;
    const spot = at && !s.winner ? throwSpot(b, BY - LINE - STAND) : next || (pull && pull.t <= PULL.look) ? throwSpot(b) : throwSpot(b, ...aside);
    return { spot, mine, next, at, pull };
  }

  /** The reload key: the café's regular goes and you play on alone, or comes after all. Not while somebody else plays with you. */
  private withRegular(): void {
    const s = this.game;
    const two = s.players.length > 1;
    if (!this.guest || !s.find(this.name) || (two && !s.find(REGULAR))) return;
    company.on = !two;
    this.out({ do: 'regular', on: two ? 0 : 1 });
  }

  /** One frame of the café's regular: to where they belong in the game, or back to where they were. */
  private regular(dt: number, near: number): void {
    const r = this.guest;
    if (!r) return;
    const s = this.game, b = this.b;
    if (!s.find(REGULAR)) return r.update(dt, near, null, (_, to) => to);
    const { spot, next, at } = this.belongs(REGULAR, this.behind);
    // Their eyes on the board as they throw and as a dart flies there, else on you.
    const you = s.players.find((p) => p.name !== REGULAR)?.name ?? '';
    const on = this.stands.get(you), look = next || at || this.flying.length || !on;
    r.update(dt, near, { x: spot[0], z: spot[1], face: at ? b.yaw : b.yaw + (next ? SIDE : SIDE * 0.5), eyes: look ? [b.x, b.y, b.z] : [on[0], b.floor + 1.6, on[1]] }, (_, to) => to);
  }

  /** Your hand: how far it is steadied, and where the dart points now (mm). */
  private steady(dt: number, input: ToyInput): [number, number] {
    const h = this.hand;
    const held = this.up && (input.fireHeld || input.aimHeld);
    h.held = held ? h.held + dt : 0;
    const tired = Math.max(0, h.held - HAND.in - HAND.hold) / HAND.tired;
    const want = held ? Math.max(0.15, 1 - tired) : 0;
    h.w += (want - h.w) * (1 - Math.exp((-dt * (want > h.w ? 3.2 : 2.4)) / HAND.in));
    const r = HAND.still + (HAND.free - HAND.still) * (1 - h.w);
    const c = this.clock + h.seed;
    // Slow round and to and fro, never the same way twice; a small tremble on top.
    const x = Math.sin(c * 1.43) * 0.55 + Math.sin(c * 2.37 + 1.1) * 0.35 + Math.sin(c * 6.1) * 0.1;
    const y = Math.sin(c * 1.71 + 2) * 0.5 + Math.sin(c * 2.81 + 0.4) * 0.38 + Math.sin(c * 5.3 + 3) * 0.12;
    this.mark.set(this.aim[0] / 1000, this.aim[1] / 1000, (r + 6) / 1000, this.up && !this.flying.length && this.film.w > 0.6 ? Math.min(1, (this.film.w - 0.6) * 4) : 0, (x * r) / 1000, (y * r) / 1000);
    return [this.aim[0] + x * r, this.aim[1] + y * r];
  }

  private throwNow(pose: Thrower): void {
    const slip = () => (Math.random() + Math.random() + Math.random() - 1.5) * HAND.slip * 1.6;
    const [x, y] = [this.pointing[0] + slip(), this.pointing[1] + slip()].map((v) => Math.max(-FAR, Math.min(FAR, Math.round(v))));
    pose.since = 0;
    this.sent = this.clock;
    this.flying.push({ by: this.name, x, y, to: this.at(x, y), from: null, t: 0, then: null, mine: true });
    this.out({ do: 'dart', x, y });
  }

  /** Where your camera is: over the shoulder as you aim; back a little for the walk to the board and while the other one throws. */
  private camera(dt: number, aiming: boolean, pull: { t: number } | null): void {
    const f = this.film;
    const s = this.shot;
    if (this.game.players.length > 1 && (this.game.winner ? this.clock > this.over - 0.5 : this.clock < this.greet)) return this.facing(dt);
    // Back from there at once, as a film cuts.
    const cut = this.front !== 0;
    this.front = 0;
    f.all = false;
    f.w = cut ? 1 : Math.min(1, f.w + dt / 0.7);
    const look = !!pull && pull.t <= 0.75 && !this.game.winner;
    const to = aiming ? (look ? CLOSE : AIM) : WAIT;
    const k = cut ? 1 : 1 - Math.exp(-dt * (aiming && !look ? 4.5 : 3.6));
    for (const c of ['side', 'up', 'back'] as const) s[c] += (to[c] - s[c]) * k;
    const near = aiming && !look ? 1 - 0.2 * this.hand.w : 1;
    s.fov += (to.fov * near - s.fov) * (cut ? 1 : 1 - Math.exp(-dt * 5));
    // It looks at the board, a little after your aim, and lower as it comes nearer: the line below lay over its lower numbers.
    // Aside, at the board and the slate.
    const [lx, ly] = aiming ? (look ? this.middle() : [this.aim[0] / 4000, this.aim[1] / 4000 - 0.05 * this.hand.w]) : [this.b.slate[0] * 0.42, this.b.slate[1] - 0.16];
    s.x += (lx - s.x) * k;
    s.y += (ly - s.y) * k;
    const b = this.b;
    const back = LINE + STAND + s.back;
    f.p.set(b.x - this.A[0] * back + this.R[0] * s.side, b.floor + s.up, b.z - this.A[1] * back + this.R[1] * s.side);
    _m.lookAt(f.p, _v.set(b.x + this.R[0] * s.x, b.y + s.y, b.z + this.R[1] * s.x), _up);
    f.q.setFromRotationMatrix(_m);
    f.fov = s.fov;
  }

  /** From beside the board at the two of you: as the café's regular comes up to it, and once somebody has won. */
  private facing(dt: number): void {
    const f = this.film, b = this.b;
    const first = !this.front;
    if (first) this.front = this.deps.free(...throwSpot(b, FRONT.back - LINE - STAND, FRONT.side), b.floor) ? 0.001 : -0.001;
    this.front += Math.sign(this.front) * dt;
    const side = Math.sign(this.front) * FRONT.side, back = FRONT.back + 0.06 * Math.min(4, Math.abs(this.front));
    f.w = 1;
    f.all = true;
    f.fov = FRONT.fov;
    f.p.set(b.x - this.A[0] * back + this.R[0] * side, b.floor + FRONT.up, b.z - this.A[1] * back + this.R[1] * side);
    // Between the line and whoever stands behind it.
    const [lx, lz] = throwSpot(b), other = this.stands.get(this.game.players.find((p) => p.name !== this.name)?.name ?? '');
    const [x, z] = other && Math.hypot(other[0] - lx, other[1] - lz) < 2.6 ? [(lx + other[0]) / 2, (lz + other[1]) / 2] : [lx, lz];
    _v.set(x, b.floor + 1.42, z);
    this.seen.lerp(_v, first ? 1 : 1 - Math.exp(-dt * 2.5));
    _m.lookAt(f.p, this.seen, _up);
    f.q.setFromRotationMatrix(_m);
  }
  private readonly seen = new THREE.Vector3();

  /** The middle of this turn's darts (m from the bull). */
  private middle(): [number, number] {
    const d = this.game.stuck;
    return d.length ? [d.reduce((a, [x]) => a + x, 0) / d.length / 1600, d.reduce((a, [, y]) => a + y, 0) / d.length / 1600] : [0, 0];
  }

  // ---- The others -----------------------------------------------------------------------------------------------

  other(name: string, x: number, z: number, y: number, _yaw: number, dt: number): AtPlay | null {
    if (name === this.name && this.on) return null;
    const seat = this.seats.get(name);
    const [lx, lz] = throwSpot(this.b);
    this.stands.set(name, [x, z]);
    if (seat && name === REGULAR) {
      const glad = this.guest!.gesture;
      if (glad !== null) return glad ?? null;
      // Their arm goes back before the throw; whoever counts says when it comes.
      const p = seat.pose;
      p.draw += ((this.guest!.there && p.ready && p.since > AGAIN + 0.35 ? 1 : 0) - p.draw) * (1 - Math.exp(-dt * 7));
    }
    if (!seat || Math.hypot(x - lx, z - lz) > 4 || Math.abs(y - this.b.floor) > 1) return null;
    this.grab(seat.pose, name);
    return seat.pose.step(dt, x, z, y, this.game.players[this.game.turn]?.name === name && Math.hypot(x - lx, z - lz) < 0.3 && !(this.pull && this.pull.t > PULL.look), this.at(0, 60));
  }

  /** By the board to pull them out: which dart the hand goes to, and how far it is. */
  private grab(pose: Thrower, name: string): void {
    const p = this.pull;
    const first = PULL.there - 0.25;
    if (!p || p.by !== name || this.game.winner || p.t < first || p.t > PULL.out + 0.15) return void (pose.grab = null);
    const i = Math.min(2, Math.max(0, Math.floor((p.t - PULL.there) / PULL.each)));
    const d = this.stuck.filter((q) => !q.fall)[Math.max(0, i - p.out)] ?? null;
    const u = (p.t - PULL.there - i * PULL.each) / PULL.each;
    const at = d?.at ?? this.at(0, 0);
    pose.grab = { at, k: p.t < PULL.there ? smooth((p.t - first) / 0.25) : p.t > PULL.out ? smooth(1 - (p.t - PULL.out) / 0.15) : 1 - 0.35 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 2 };
  }

  // ---- What is to be seen ---------------------------------------------------------------------------------------

  /** A point on the board (mm from the bull) in the world. */
  private at(x: number, y: number): THREE.Vector3 {
    return this.face.localToWorld(new THREE.Vector3(x / 1000, y / 1000, 0));
  }

  /** Someone may play here soon: the board's numbers and its lamp made, the café's own darts found. */
  ready(): void {
    if (!this.numbers) {
      const face = (this.numbers = boardFace(this.b.lamp ? 0.42 : 0.56));
      face.position.z = 0.0035;
      face.visible = false;
      const made = new THREE.Group().add(face);
      if (this.b.lamp) made.add((this.lamp = new BoardLamp(...this.b.lamp)).mesh);
      void this.deps.compile(made).then(() => {
        if (!this.gone) this.face.add(...made.children);
      });
    }
    this.find();
  }

  /** The café's own darts, found anew now and then. */
  private find(): void {
    const scene = this.deps.scene();
    this.looked = this.clock;
    if (scene) this.room.find(scene);
  }

  /** Someone plays: the café's own darts make room, and the board's numbers can be read. */
  private begin(): void {
    this.ready();
    this.off = true;
    this.room.out(true);
  }

  private plant(x: number, y: number, by: number, t = 0): Stuck {
    const r = (n: number) => Math.sin(x * 12.9 + y * 78.2 + n * 37.7) * 0.5;
    return { m: new THREE.Matrix4(), tilt: [0.1 + r(1) * 0.16, r(2) * 0.2, r(3) * 6], t, at: this.at(x, y), by, fall: null };
  }

  private land(f: Flying): void {
    const r = Math.hypot(f.x, f.y);
    const by = Math.max(0, this.game.players.findIndex((p) => p.name === f.by));
    const d = this.plant(f.x, f.y, by);
    const ear = { x: f.to.x, y: f.to.y, z: f.to.z };
    if (r > CATCH) {
      knock(ear);
      d.fall = { v: new THREE.Vector3(-this.A[0], 0.4, -this.A[1]).multiplyScalar(0.5 + Math.random() * 0.4), spin: 5 + Math.random() * 5, down: false };
    } else thok(ear, onWire(f.x, f.y));
    this.stuck.push(d);
    if (f.mine) this.sent = -1;
    if (f.then) this.show(f.then);
    if (f.mine && this.on && !this.game.until) {
      const h = scoreAt(f.x, f.y);
      this.say(() => (!h.points ? t('darts.miss') : h.times > 1 ? t('darts.hit', { what: whatIs(h.n, h.times), p: h.points }) : whatIs(h.n, 1)));
    }
  }

  update(dt: number, camera: THREE.Vector3): void {
    this.clock += dt;
    if (Math.hypot(camera.x - this.b.x, camera.z - this.b.z) < 9) this.ways.update(dt);
    if (this.off && this.clock - this.looked > 1.5 && Math.hypot(camera.x - this.b.x, camera.z - this.b.z) < 12) this.find();
    if (this.local?.step(performance.now())) this.hear({ s: this.local.state() });
    // Without the server this page has the café's regular throw, by the same rules.
    const theirs = this.local && this.brain.act(this.local, performance.now());
    if (theirs && this.local!.throw(REGULAR, ...theirs, performance.now())) this.hear({ s: this.local!.state(), e: [REGULAR, ...theirs] });
    if (this.hush) this.hush = false;
    else this.regular(dt, Math.hypot(camera.x - this.b.x, camera.z - this.b.z));
    if (!this.on) {
      this.film.w = Math.max(0, this.film.w - dt / 0.45);
      // Too far to be told how a game stands: forgotten.
      if (this.game.players.length && Math.hypot(camera.x - this.b.x, camera.z - this.b.z) > GONE) this.show(new Darts());
    }
    // Nobody counted your dart (the server didn't take it): it comes out again.
    if (this.sent >= 0 && this.clock - this.sent > 2.5) {
      this.sent = -1;
      this.flying = this.flying.filter((f) => !f.mine);
      this.stuck.length = Math.min(this.stuck.length, this.game.stuck.length);
      this.show(this.game);
    }
    this.throws(dt);
    this.pulls(dt);
    if (this.due && this.clock > this.due) this.chalkUp();
    if (this.hung && this.dim !== this.deps.low()) {
      this.dim = !this.dim;
      for (const m of new Set(this.hung.children.map((o) => (o as THREE.Mesh).material as THREE.MeshStandardMaterial))) m.color.multiplyScalar(this.dim ? 0.3 : 1 / 0.3);
    }
    const played = this.game.players.length > 0;
    if (this.numbers) this.numbers.visible = played;
    // The lamp over it burns low for whoever is in the room, and fully while someone plays.
    const want = played ? 1 : Math.hypot(camera.x - this.b.x, camera.z - this.b.z) < 11 ? GLOW : 0;
    this.lit += (want - this.lit) * (1 - Math.exp(-dt * (played ? 7 : 2.5)));
    this.draw(dt);
    this.lamp?.set(this.lit, mood.night, this.stuck.filter((d) => !d.fall).map((d) => [_a[0].clone().setFromMatrixPosition(d.m).applyMatrix4(_n.copy(this.face.matrixWorld).invert()), _a[1].clone().set(0, 0, DART_LONG).applyMatrix4(d.m).applyMatrix4(_n)]));
  }

  private throws(dt: number): void {
    for (const f of [...this.flying]) {
      if (f.wait !== undefined) {
        f.wait += dt;
        const seat = this.seats.get(f.by);
        if (f.wait < LATE && !(this.guest?.there && seat?.pose.ready)) continue;
        if (seat) seat.pose.since = 0;
        f.wait = undefined;
      }
      const was = f.t;
      f.t += dt;
      if (was < OUT && f.t >= OUT) {
        const seat = this.seats.get(f.by);
        const hand = seat?.pose.right.prop.position;
        f.from = hand && hand.lengthSq() > 0 ? hand.clone() : this.at(0, 0).add(_v.set(-this.A[0] * 2, 0, -this.A[1] * 2));
        if (seat) seat.pose.darts = Math.max(0, seat.pose.darts - 1);
        whoosh(f.from);
      }
      if (f.t < OUT + FLY) continue;
      this.flying.splice(this.flying.indexOf(f), 1);
      this.land(f);
    }
  }

  private pulls(dt: number): void {
    const p = this.pull;
    if (!p) return;
    p.t += dt;
    if (this.game.winner) return;
    const n = Math.floor((p.t - PULL.there - 0.12) / PULL.each) + 1;
    while (p.out < Math.min(3, n) && p.t < PULL.out + 1) {
      p.out++;
      const i = this.stuck.findIndex((d) => !d.fall);
      if (i < 0) break;
      tug(this.stuck[i].at);
      this.stuck.splice(i, 1);
    }
    if (p.t > PULL.out) this.stuck = [];
  }

  /** The score in chalk: what each has left after every turn, the last to be read, the ones before struck out; their games won under it. */
  private chalkUp(): void {
    this.due = 0;
    const s = this.game;
    const now = JSON.stringify(s.players.map((p) => [p.left, p.won, p.chalk]));
    if (now === this.wiped) return;
    this.wiped = now;
    const c = this.chalk;
    if (!s.players.length) return this.invite();
    c.wipe(s.players.reduce((a, p) => a * 31 + p.left + p.won * 7, 7));
    const cols = s.players.length > 1 ? [128, 332] : [230];
    if (s.players.length > 1) c.stroke([[232, 34], [229, 250], [233, 452]], 7, 0.75);
    s.players.forEach((p, i) => {
      const rows = [START, ...p.chalk].slice(-4);
      const x = cols[i];
      c.dot(x, 26, 9, FLIGHTS[i]);
      rows.forEach((n, k) => {
        const y = 92 + k * 94;
        const last = k === rows.length - 1;
        const wide = c.number(n, x, y, 62, last ? 1 : 0.62);
        if (!last) c.stroke([[x - wide * 0.62, y + 16], [x + wide * 0.62, y - 14]], 7, 0.7);
      });
      if (p.won) c.tally(p.won, x - Math.min(p.won, 5) * 8, 508, 40);
    });
    chalkSound({ x: this.b.x + this.R[0] * this.b.slate[0], y: this.b.y, z: this.b.z + this.R[1] * this.b.slate[0] }, 4);
  }

  /** Nobody plays: a dart on its way to the board, drawn on the slate for whoever comes by. */
  private invite(): void {
    const c = this.chalk;
    c.wipe(7);
    const ring = (r: number, light: number) => c.stroke(Array.from({ length: 25 }, (_, i): [number, number] => [176 + Math.cos(i / 3.95) * r, 356 + Math.sin(i / 3.95) * r * 1.02]), 8, light);
    ring(112, 0.9);
    ring(66, 0.75);
    c.dot(176, 356, 13, FLIGHTS[0]);
    // The dart: its shaft, and two flights at its end.
    c.stroke([[208, 322], [288, 236], [352, 166]], 9);
    c.stroke([[352, 166], [352, 108], [392, 70]], 7, 0.9);
    c.stroke([[352, 166], [410, 162], [444, 122]], 7, 0.9);
    c.stroke([[352, 166], [392, 122], [420, 94]], 6, 0.8);
  }

  private draw(dt: number): void {
    const set = this.set;
    set.begin();
    const c = (i: number) => _c.set(FLIGHTS[Math.min(2, i)]);
    // In the hands: pinched at the barrel, the others lying in the left.
    for (const [name, seat] of this.seats) {
      const h = seat.pose;
      if (name === this.name && this.on && !this.mine) continue;
      if (h.right.prop.position.lengthSq() === 0) continue;
      const up = h.armed;
      if (up) {
        h.right.prop.updateMatrixWorld();
        set.add(_m.copy(h.right.prop.matrixWorld).multiply(_back), c(seat.colour));
      }
      if (h.left.w > 0.35) {
        h.left.prop.updateMatrixWorld();
        const held = h.grab || this.pull?.by === name ? (this.pull?.out ?? 0) : h.darts - (up ? 1 : 0);
        for (let i = 0; i < held; i++) set.add(_m.copy(h.left.prop.matrixWorld).multiply(_n.makeRotationZ(i * 2.1)).multiply(_n.makeTranslation(0.004 * i, 0.003, -0.05 - i * 0.004)), c(seat.colour));
      }
    }
    for (const f of this.flying) {
      if (!f.from) continue;
      const u = Math.min(1, (f.t - OUT) / FLY);
      const arc = (k: number) => _v.copy(f.from!).lerp(f.to, k).addScaledVector(_up, 0.24 * k * (1 - k));
      const p = arc(u).clone();
      const q = arc(u + 0.02);
      _q.setFromUnitVectors(_z, p.clone().sub(q).normalize()).multiply(_r.setFromAxisAngle(_z, u * 5));
      set.add(_m.compose(p, _q, _one), c(Math.max(0, this.game.players.findIndex((o) => o.name === f.by))));
    }
    for (const d of this.stuck) {
      d.t += dt;
      if (d.fall) this.tumble(d, dt);
      else {
        // It trembles as it goes in, and stands a little up and aside.
        const w = Math.exp(-d.t * 13) * Math.sin(d.t * 75) * 0.13;
        _q.setFromEuler(_e.set(-d.tilt[0] + w, d.tilt[1] + w * 0.4, d.tilt[2]));
        d.m.compose(_v.set(0, 0, -DEEP), _q, _one).premultiply(_n.makeTranslation(this.face.worldToLocal(_w.copy(d.at)))).premultiply(this.face.matrixWorld);
      }
      set.add(d.m, c(d.by));
    }
    // Nobody at it: three stand in the board, as they hang in any café.
    if (this.off && !this.game.players.length) for (const [i, [x, y]] of HOUSE.entries()) {
      _q.setFromEuler(_e.set(-0.12 - i * 0.05, 0.08 - i * 0.07, i));
      set.add(_m.compose(_v.set(x, y, -DEEP), _q, _one).premultiply(this.face.matrixWorld), c(2));
    }
    set.end();
  }

  /** One that hit the wall: off it, over and over, and still on the floor. */
  private tumble(d: Stuck, dt: number): void {
    const f = d.fall!;
    if (!f.down) {
      f.v.y -= 9.81 * dt;
      d.at.addScaledVector(f.v, dt);
      if (d.at.y <= this.b.floor + 0.006) {
        d.at.y = this.b.floor + 0.006;
        f.down = true;
        clatter(d.at);
      }
    }
    _q.setFromEuler(_e.set(f.down ? 0.03 : d.t * f.spin, d.tilt[2], 0, 'YXZ'));
    d.m.compose(d.at, _q, _one);
  }

  quiet(): void {
    this.guest?.gone();
    this.hush = true;
  }

  dispose(): void {
    this.gone = true;
    this.guest?.gone();
    this.face.removeFromParent();
    this.set.group.removeFromParent();
    for (const o of [this.face, this.set.group]) o.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      m.geometry.dispose();
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
    this.chalk.dispose();
    this.room.out(false);
  }
}

/** The cameras: m to the right of the thrower, over the floor and behind them, and the view (degrees). As you aim it is close by your shoulder: your head stays out of the picture. */
const AIM = { side: 0.4, up: 1.72, back: 0.42, fov: 18.5 };
const CLOSE = { side: 0.36, up: 1.74, back: 0.35, fov: 12 };
const WAIT = { side: 1, up: 1.6, back: 1.3, fov: 39 };
/** From beside the board back at the players: m from its face, to its side */
const FRONT = { side: 0.55, up: 1.6, back: 0.75, fov: 42 };
/** Where the café's own darts stand while nobody plays (m from the bull) */
const HOUSE: [number, number][] = [[-0.012, 0.104], [0.046, 0.061], [-0.07, -0.032]];

const _a = [new THREE.Vector3(), new THREE.Vector3()];
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const _z = new THREE.Vector3(0, 0, 1);
const _up = new THREE.Vector3(0, 1, 0);
const _one = new THREE.Vector3(1, 1, 1);
/** From the point between the fingers to a dart held there by the middle of its barrel */
const _back = new THREE.Matrix4().makeTranslation(0, 0, -0.056);

/** What a dart in `n`'s ring is called: 20, double 20, treble 20, the bull. */
const whatIs = (n: number, times: number): string => (n === 25 ? (times > 1 ? t('darts.bull') : '25') : times > 1 ? t(times > 2 ? 'darts.treble' : 'darts.double', { n }) : String(n));

/** The dart that ends it with `left` to go: [number, how many times]; null: no single one does (or only a treble: too much to ask). */
function finisher(left: number): [number, number] | null {
  if (left < 1) return null;
  if (left <= 20) return [left, 1];
  if (left === 25 || left === 50) return [25, left / 25];
  return left <= 40 && !(left % 2) ? [left / 2, 2] : null;
}

/** Whether a dart at (x, y) mm goes in along a wire. */
function onWire(x: number, y: number): boolean {
  const r = Math.hypot(x, y);
  if (r > 172) return false;
  if ([6.35, 15.9, 99, 107, 162, 170].some((w) => Math.abs(w - r) < 1.4)) return true;
  const a = Math.abs((((Math.atan2(x, y) / (Math.PI / 10) + 20.5) % 1) + 1) % 1);
  return r > 16 && Math.min(a, 1 - a) * (Math.PI / 10) * r < 1.4;
}

/** A slate in its wooden frame, its face at z 0. */
function slateBoard(w: number, h: number): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#5b4029', roughness: 0.62 });
  const stone = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.012), new THREE.MeshStandardMaterial({ color: '#23272a', roughness: 0.86 }));
  stone.position.z = -0.006;
  g.add(stone);
  const t = 0.03;
  for (const [x, y, a, c] of [[0, h / 2 + t / 2, w + t * 2, t], [0, -h / 2 - t / 2, w + t * 2, t], [-w / 2 - t / 2, 0, t, h], [w / 2 + t / 2, 0, t, h]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(a, c, 0.026), wood);
    bar.position.set(x, y, -0.001);
    g.add(bar);
  }
  // A ledge with the chalk on it.
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(w + t * 2, 0.012, 0.045), wood);
  ledge.position.set(0, -h / 2 - t, 0.018);
  const bit = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.055, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#e9e8e0', roughness: 1 }));
  bit.position.set(w * 0.22, -h / 2 - t + 0.0115, 0.024);
  g.add(ledge, bit);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
  });
  return g;
}
