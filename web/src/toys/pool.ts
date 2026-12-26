import * as THREE from 'three';
import { ahead as aheadOf, BALLS, DT, HOLES, R, Shot, type Lying, type Stroke } from '../../shared/pool.mjs';
import { FULL, Pool, rolled, SEATS, shotOf, shown, TOP, WAY, WIN } from '../../shared/poolGame.mjs';
import { Regular, shotAt } from '../../shared/regular.mjs';
import { POOL_EDGE, REGULAR, toTable, type PoolPlace } from '../../shared/toyPlaces.mjs';
import { t } from '../i18n';
import { mood } from '../world/mood';
import { keyName } from '../keys';
import { key, type Control } from '../shortcuts';
import type { AtPlay, Held, Rider, ToyInput } from './held';
import { Room } from './own';
import type { Film, PlayDeps, Score, Table } from './play';
import { company, HOMES, LATE, nameOf, RegularFigure, type Post } from './regular';
import { Aids, ballSet, cueStick, lit, tableTop } from './poolLook';
import { CuePlayer, slopeFor, standFor, toCushion, type Aim } from './poolPose';
import { click, cushion, pocket, put, racked, strike } from './poolSound';
import { offPlan, wayRound, type Round } from './round';
import { applause, Rumble } from './tones';
import { Ways } from './ways';

/**
 * Pool on the table in the church café (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for people to
 * interact with"): alone, all fifteen balls down in as few shots as you can; with two, the most balls win. You aim by
 * turning, as you look round; your figure walks round the table to where the shot asks it to stand, bends over it and lays
 * its hand on the cloth. Holding the fire key draws the cue back, letting go strikes: the longer, the harder. Forward and
 * back strike the white high or low, so it runs on or comes back.
 *
 * How the balls roll is in shared/pool.mjs, whose shot it is in shared/poolGame.mjs. Alone this page counts; together the
 * server does (server/toyTables.mjs): it plays the same shot itself and tells everyone how it ended. The table's top, its
 * balls and its lamp's light are drawn here (toys/poolLook.ts) in the place of the café's own as soon as you are near.
 */

/** Aiming: how much of your turning counts while you aim finely (the aim key), rad/s with the walking keys (finely: a fifth) */
const FINE = 0.2;
const NUDGE = 0.16;
/** The cue: m it is off the white as you aim, m it is drawn back at most, s until it is; less than `least` of that is no shot */
const CUE = { rest: 0.022, draw: 0.16, full: 1.35, least: 0.07 };
/** m/s of the weakest and what comes on top of it at most */
const SPEED = [0.45, 9.55] as const;
/** s from letting go until the tip is at the white, and how far it follows through (m) */
const HIT = 0.075;
const THROUGH = 0.11;
/** Others hear of a shot when it is struck: s their cue takes back and forth before it */
const SWING = 0.34;
/** m/s round the table; m from your place you may be and strike */
const PACE = 3.4;
const NEAR = 0.3;
/** s the balls take to come together for a new game */
const RACK = 0.75;
const SAY = 2.6;
const KEEP = 'briel.pool';
/** m from which you no longer hear how a game stands (server/toyTables.mjs HEAR) */
const GONE = 29;
/** m from which our table takes the café's own one's place, and from which that one will do again: nobody sees the difference through the windows */
const OURS = [13, 16] as const;
/** The camera as you aim, from low behind the cue (0) to high over it (1): [m behind the white, m over the cloth, m ahead of it that it looks at, degrees] */
const VIEW: [number, number, number, number, number][] = [
  [0, 0.6, 0.27, 0.62, 44],
  [0.35, 0.64, 0.45, 0.16, 49],
  [0.65, 0.66, 0.8, 0.12, 50],
  [1, 0.92, 0.93, 0.22, 52],
];
/** What a place to watch from costs, `d` m from the café's regular as they strike: not in their neck, nor so far that the lamp hides their face */
const off = (d: number): number => 2 * Math.max(0, 1.05 - d) + 0.5 * Math.max(0, d - 1.9);
/** Above this your own figure would be in the way */
const OVER = 0.4;

const smooth = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** A ball as it is drawn: where, how it is turned, on its way down a pocket. */
interface Drawn {
  x: number;
  y: number;
  on: boolean;
  q: THREE.Quaternion;
  sink: { t: number; vx: number; vy: number } | null;
  /** The pocket it went down last */
  hole: readonly [number, number, number];
  /** Where it comes from as the balls are racked (`hop`: up out of its pocket); m over the cloth, being put back by hand */
  from: { x: number; y: number; hop: number } | null;
  lift: number;
}
/** A shot under way on the screen. */
interface Under {
  by: string;
  s: Stroke;
  shot: Shot;
  /** s until the tip is at the white, then s since */
  t: number;
  struck: boolean;
  then: Pool | null;
  mine: boolean;
  still: boolean;
  /** s it has waited for whoever strikes to be there and bent over it (the café's regular) */
  wait?: number;
}
interface Seat {
  body: CuePlayer;
  cue: THREE.Mesh;
  /** s since they struck; m the cue is back */
  since: number;
}
type Said = { text: () => string; until: number } | null;

export class PoolTable implements Table {
  on = false;
  mine: AtPlay | null = null;
  readonly film: Film = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 50, w: 0 };
  private game = new Pool();
  private local: Pool | null = null;
  private name = '';
  /** The table in the world, everything drawn hangs in it: x along it, y up from the cloth, z across */
  private readonly root = new THREE.Group();
  private readonly people = new THREE.Group();
  private readonly u = lit();
  private readonly meshes: THREE.Mesh[];
  private readonly cues: THREE.Mesh[];
  private readonly aids = new Aids();
  private readonly rumble = new Rumble();
  private readonly round: Round;
  private balls: Drawn[] = Array.from({ length: BALLS + 1 }, (_, i) => ({ x: 0, y: 0, on: true, q: new THREE.Quaternion(), sink: null, hole: HOLES[i % HOLES.length], from: null, lift: 0 }));
  private racking = 0;
  private seats = new Map<string, Seat>();
  private under: Under | null = null;
  private clock = 0;
  private lastClick = 0;
  /** You: the way you aim (a yaw), how high you strike, how long you have held, the camera's way up, the way you still have to turn */
  private yaw = 0;
  private top = 0;
  private held = 0;
  private was = true;
  private first = true;
  private view = 0.35;
  private turnBy = 0;
  private place: [number, number] = [0, 0];
  private there = false;
  private walk = 0;
  private asked = 0;
  private tried = 0;
  /** From when on walking off ends it for you, once the game is over */
  private over = 0;
  /** The way to the table from wherever you come, and whether you are on it still */
  private readonly ways: Ways;
  private coming = true;
  private said: Said = null;
  private best = 0;
  /** The café's regular: who plays them when you play without the server, and their figure (toys/regular.ts); the shot they see, for which balls, and where they wait */
  private readonly brain = new Regular('pool');
  private readonly guest: RegularFigure | null;
  private sees: { of: Pool; x: number; y: number } | null = null;
  private waits: [number, number] | null = null;
  /** Where they are on their way to for their shot, on the table's plan: out of the camera's way */
  private strikesAt: [number, number] | null = null;
  private hush = false;
  private watch: THREE.Vector3 | null = null;
  private readonly cam = { p: new THREE.Vector3(), at: new THREE.Vector3(), fov: 50, set: false };
  private readonly room: Room;
  private looked = -9;
  private made = false;
  private gone = false;

  constructor(private readonly b: PoolPlace, private readonly deps: PlayDeps) {
    this.round = { x: b.x, z: b.z, yaw: b.yaw, half: [1.38, 0.895] };
    this.room = new Room(this.root, 1.3, (c) => c.every(inTop));
    // It ends anywhere round the table, where one stands to play.
    const [hx, hz] = this.round.half;
    const by: [number, number][] = [];
    for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) by.push(offPlan(this.round, (hx * i) / 4, s * (hz + 0.06)), offPlan(this.round, s * (hx + 0.06), (hz * i) / 4));
    this.ways = new Ways(b.x, b.z, 2.9, (x, z) => deps.free(x, z, b.floor), by);
    this.guest = HOMES[b.id] ? new RegularFigure(b.id, HOMES[b.id], b.floor, b.x, b.z, this.ways, deps) : null;
    this.root.position.set(b.x, b.floor + b.cloth, b.z);
    this.root.rotation.y = b.yaw;
    this.meshes = ballSet(this.u);
    this.root.add(tableTop(this.u), ...this.meshes, this.aids.mesh);
    this.root.updateMatrixWorld(true);
    this.u.from.value.copy(this.root.matrixWorld).invert();
    this.lay(this.game.balls);
    for (const m of this.meshes) m.quaternion.random();
    this.balls.forEach((d, i) => d.q.copy(this.meshes[i].quaternion));
    this.cues = Array.from({ length: SEATS }, () => cueStick(this.u));
    // In the place of the café's own as soon as its shaders are there.
    void deps.compile(new THREE.Group().add(this.root, this.people.add(...this.cues))).then(() => {
      for (const c of this.cues) c.visible = false;
      if (this.gone) return;
      this.made = true;
      this.root.visible = false;
      deps.group.add(this.root, this.people);
    });
    try {
      const kept = Number(localStorage.getItem(KEEP));
      if (Number.isInteger(kept) && kept >= 1) this.best = kept;
    } catch {} // private window: no best yet
  }

  // ---- Who plays ------------------------------------------------------------------------------------------------

  offer(): 'play' | 'join' | 'full' {
    const n = this.game.players.filter((p) => p.name !== this.deps.me() && p.name !== REGULAR).length; // (the café's regular makes room)
    return !this.deps.together() || !n ? 'play' : n > 1 ? 'full' : 'join';
  }

  far(x: number, z: number): number {
    return toTable(this.b, POOL_EDGE, x, z) < 0.45 ? 0 : this.ways.far(x, z);
  }

  join(p: { x: number; z: number; yaw: number }): void {
    this.name = this.deps.me() || 'you';
    this.local = this.deps.together() ? null : new Pool(1 + Math.floor(Math.random() * 1e6));
    this.coming = true;
    this.on = true;
    this.yaw = p.yaw;
    this.top = this.held = this.asked = this.tried = this.walk = this.turnBy = 0;
    this.view = 0.35;
    this.was = this.first = true; // the key that was down before doesn't strike, the way you looked up or down doesn't count
    this.there = false;
    this.watch = null;
    this.place = [p.x, p.z];
    this.said = null;
    this.film.w = 0;
    this.cam.set = false;
    this.out({ do: 'join' });
  }

  leave(): void {
    if (!this.on) return;
    this.out({ do: 'leave' });
    this.on = false;
    this.mine = null;
    this.aids.off();
    if (this.local) {
      this.local = null;
      this.under = null;
      this.show(new Pool());
    }
  }

  /** Once more, when the game is over: asked of whoever counts. */
  again(): boolean {
    if (!this.on || !this.game.over) return false;
    this.out({ do: 'join' });
    return true;
  }

  /** To whoever counts: the server, or this page. */
  private out(m: { do: 'join' | 'leave' } | { do: 'regular'; on: 0 | 1 } | { do: 'shot'; x: number; y: number; v: number; top: number }): void {
    if (!this.local) return this.deps.send({ t: 'toy', at: this.b.id, ...m, ...(m.do === 'join' && company.on ? { regular: 1 } : {}) });
    const g = this.local;
    if (m.do === 'join') {
      if (!g.again(this.name, performance.now())) g.join(this.name);
      if (company.on) this.brain.meet(g);
    }
    if (m.do === 'regular' && !(m.on ? this.brain.meet(g) : this.brain.part(g))) return;
    if (m.do === 'leave') return;
    if (m.do === 'shot' && !g.shoot(this.name, shotOf(m), performance.now())) return;
    this.hear({ s: g.state(), ...(m.do === 'shot' ? { e: [this.name, m.x, m.y, m.v, m.top] } : {}) });
  }

  hear(m: Record<string, unknown>): void {
    const s = Pool.read(m.s);
    if (!s) return;
    const e = m.e;
    const shot = Array.isArray(e) && typeof e[0] === 'string' ? shotOf({ x: e[1], y: e[2], v: e[3], top: e[4] }) : null;
    if (shot) {
      const by = (e as [string])[0];
      // Your own is under way already.
      if (this.under?.mine && by === this.name && !this.under.then) this.under.then = s;
      else {
        this.finish();
        this.strikes(by, shot, false, s);
      }
      return;
    }
    if (this.under) this.under.then = s;
    else this.show(s);
  }

  /** How it stands now, to be seen. */
  private show(s: Pool): void {
    const was = this.game;
    this.game = s;
    if (was.over && !s.over) this.said = null;
    if (this.on && s.find(this.name) && !!s.find(REGULAR) !== !!was.find(REGULAR)) this.guest?.say(s.find(REGULAR) ? 'hello' : 'bye');
    for (const [name, seat] of this.seats) if (!s.find(name)) {
      seat.cue.visible = false;
      this.seats.delete(name);
    }
    for (const p of s.players) if (!this.seats.has(p.name)) {
      const cue = this.cues.find((c) => [...this.seats.values()].every((o) => o.cue !== c))!;
      this.seats.set(p.name, { body: new CuePlayer(), cue, since: 9 });
    }
    // A new game while you are there: the balls come together from where they lie, those gone down hop out of their pockets.
    const away = s.balls.reduce((n, b, i) => n + (b.on && (!this.balls[i].on || Math.hypot(b.x - this.balls[i].x, b.y - this.balls[i].y) > 0.03) ? 1 : 0), 0);
    if (was.players.length && away > 2) {
      racked(this.ear(0.5, 0));
      this.racking = RACK;
      for (const d of this.balls) d.from = d.on ? { x: d.x, y: d.y, hop: 0 } : { x: d.hole[0], y: d.hole[1], hop: 0.13 + Math.random() * 0.06 };
    } else if (!this.balls[0].on && s.balls[0].on && was.players.length) this.balls[0].lift = 0.09; // the white, back on its spot
    this.lay(s.balls);
    this.chosen = false;
  }

  /** The balls as they lie, at once. */
  private lay(balls: readonly Lying[]): void {
    balls.forEach((b, i) => {
      const d = this.balls[i];
      if (d.sink && !b.on) return;
      Object.assign(d, { x: b.x, y: b.y, on: b.on, sink: null });
    });
  }

  private say(text: () => string, long = SAY): void {
    this.said = { text, until: this.clock + long };
  }

  /** What to do now, with the keys in use: at first how to strike, then the finer things for two shots, and in short from then on. */
  line(control: Control): string {
    const s = this.game;
    if (!this.on || !s.find(this.name)) return '';
    const use = key('use', control), shoot = key('shoot', control);
    const other = control === 'touch' ? '' : key('reload', control);
    if (s.over && !this.under) return other && s.find(REGULAR) ? t('play.againRegular', { use, other }) : t('play.again', { use });
    const who = s.players[s.turn]?.name ?? '';
    if (who !== this.name) return who === REGULAR && other ? t('play.waitRegular', { use, other }) : t('play.wait', { name: nameOf(who), use });
    if (!this.tried) return t('pool.how', { shoot, use });
    if (this.tried > 2) return t('pool.short', { shoot, use }) + (s.players.length < 2 && other && this.guest ? ` · ${t('play.invite', { other })}` : '');
    return control === 'kbm' ? t('pool.how2.kbm', { left: keyName('KeyA'), right: keyName('KeyD'), up: keyName('KeyW'), down: keyName('KeyS'), use }) : t('pool.how2.stick', { use });
  }

  /** Alone what still lies there and your shots; with two what each has potted and whose shot it is. Beside it what the last shot did. */
  score(): Score | null {
    const s = this.game;
    const me = s.find(this.name);
    if (!this.on || !me) return null;
    const said = this.said && this.clock < this.said.until ? this.said.text() : '';
    const two = s.players.length > 1;
    const seats = two
      ? s.players.map((p, i) => ({ name: p.name === this.name ? t('play.you') : nameOf(p.name), n: String(p.balls), up: i === s.turn && !s.over, won: p.won, best: s.over && s.winner === p.name }))
      : [{ name: t('pool.balls'), n: String(s.left) }, { name: t('pool.shots'), n: String(me.shots) }];
    return { seats, note: said || (two ? t('pool.aimTwo', { n: WIN }) : this.tried < 3 ? t('pool.aim') : this.best ? t('play.best', { n: this.best }) : ''), fresh: !!said, says: this.guest?.says };
  }

  // ---- You ------------------------------------------------------------------------------------------------------

  /** Your aim has gone to the easiest ball since the balls came to rest */
  private chosen = false;
  /** Your shot now, and everything lies still. */
  private get up(): boolean {
    return this.game.shooter === this.name && !this.under && this.racking <= 0;
  }

  /** The way you aim, on the table's own plan. */
  private get aim(): [number, number] {
    return this.plan(-Math.sin(this.yaw), -Math.cos(this.yaw));
  }
  /** A direction in the world on the table's plan, and back. */
  private plan(dx: number, dz: number): [number, number] {
    const c = Math.cos(this.b.yaw), s = Math.sin(this.b.yaw);
    return [dx * c - dz * s, dx * s + dz * c];
  }
  private world(x: number, y: number): [number, number] {
    const c = Math.cos(this.b.yaw), s = Math.sin(this.b.yaw);
    return [x * c + y * s, -x * s + y * c];
  }

  step(p: Rider, dt: number, input: ToyInput): Held {
    const b = this.b;
    const me = this.seats.get(this.name);
    this.asked += dt;
    // Not let in (someone was quicker), or together no more: you are free again.
    if ((!me && this.asked > 2.5) || (!!this.local && this.deps.together()) || (!this.local && !this.deps.together())) this.leave();
    const base = { feet: p.feet + (b.floor - p.feet) * (1 - Math.exp(-dt * 9)), vy: 0, eye: [0, 1.65, 0] as [number, number, number], mat: 'pave' };
    if (!this.on || input.jumpPressed) {
      this.leave();
      return { ...base, x: p.x, z: p.z, vx: 0, vz: 0, done: true };
    }
    // It is over, and you walk off: free again.
    const off = this.game.over && !this.under && Math.hypot(input.moveX, input.moveY) > 0.5;
    if (off && this.clock < this.over) this.over = this.clock + 0.3; // (the keys that moved your last aim, held still)
    else if (off) {
      this.leave();
      return { ...base, x: p.x, z: p.z, vx: 0, vz: 0, done: true };
    }
    if (input.reloadPressed) this.withRegular();
    if (this.first) this.yaw = p.yaw; // the way you looked as you came up to it, not the way your figure faced
    const up = this.up;
    if (up && !this.chosen) {
      this.chosen = true;
      this.easiest();
    }
    // Turning turns the aim; finely with the aim key, and not at all while the cue is drawn back.
    const turned = turnTo(this.yaw, p.yaw);
    const drawn = up && this.held > 0;
    const fine = input.aimHeld ? FINE : 1;
    const own = drawn ? 0 : turned * fine - input.moveX * NUDGE * (input.aimHeld ? 0.2 : 1) * dt;
    if (Math.abs(turned) > 1e-5) this.turnBy = 0; // you turn: it no longer does it for you
    const helped = this.turnBy * (1 - Math.exp(-dt * 5));
    this.turnBy -= helped;
    this.yaw += own + helped;
    if (up) {
      this.top = Math.max(-1, Math.min(1, this.top + input.moveY * dt * 1.7));
      if (!this.first) this.view = Math.max(0, Math.min(1, this.view - p.pitch * 1.25));
    }
    this.first = false;
    this.eyeing += ((up && input.aimHeld ? 1 : up && this.held > 0 ? 0.35 : 0) - this.eyeing) * (1 - Math.exp(-dt * 7));
    this.spot += ((up && (Math.abs(this.top) > 0.03 || Math.abs(input.moveY) > 0.1) ? 1 : 0) - this.spot) * (1 - Math.exp(-dt * 8));

    // Your place for this shot, and the way there round the table.
    const [dx, dy] = this.aim;
    const w = this.game.balls[0];
    const [wx, wz] = this.world(w.x, w.y);
    const white = { x: b.x + wx, z: b.z + wz };
    const [ax, az] = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    const slope = slopeFor(this.game.balls, dx, dy, this.top);
    if (up) this.place = standFor(this.round, white, ax, az, slope, [p.x, p.z]);
    else if (this.game.shooter && this.game.shooter !== this.name) this.place = this.aside([p.x, p.z], this.game.shooter, this.there ? this.place : null, this.place);
    this.others.set(this.name, [p.x, p.z]);
    // From where you came from round the chairs, up to the table; from there on round the table.
    this.coming &&= this.far(p.x, p.z) > 0.2;
    const [nx, nz] = (this.coming && this.ways.next(p.x, p.z)) || wayRound(this.round, [p.x, p.z], this.place);
    const [gx, gz] = [nx - p.x, nz - p.z];
    const next = Math.hypot(gx, gz);
    const left = Math.hypot(this.place[0] - p.x, this.place[1] - p.z);
    this.walk = left > 0.02 ? this.walk + dt : 0;
    const pace = Math.min(PACE, 0.25 + left * 5, 0.5 + this.walk * 9);
    const go = next > 1e-4 ? Math.min(next, pace * dt) / next : 0;
    const [x, z] = [p.x + gx * go, p.z + gz * go];
    this.there = left < NEAR;

    this.draws(dt, input, up);
    const k = this.power;
    if (me) {
      const at: Aim | null = (up && this.there) || (this.under?.mine && this.under.t < 0.35) ? {
        white: _white.set(b.x + wx, b.floor + b.cloth + R, b.z + wz), dir: _dir.set(ax, 0, az), back: this.back(k), top: this.top, slope, rail: toCushion(w, dx, dy), cloth: b.floor + b.cloth,
      } : null;
      // Under way his place is where the shot was: the white has gone, the cue stays.
      if (at && this.under) {
        const [ux, uz] = this.world(this.from[0], this.from[1]);
        at.white.set(b.x + ux, b.floor + b.cloth + R, b.z + uz);
        Object.assign(at, this.struckAs);
      } else if (at) this.struckAs = { slope: at.slope, rail: at.rail, top: at.top };
      const face = left > 0.5 ? Math.atan2(-gx, -gz) : up ? this.yaw : Math.atan2(x - b.x, z - b.z);
      this.mine = me.body.step(dt, x, z, b.floor, face, at);
      // As you aim your figure goes there by itself, out of the picture; bent over the shot you see its hand and the cue. Not
      // with that hand on the rail: your head is where the camera is, your sleeve filled the picture and the hand hid the white.
      // As the balls roll it stands by the table, unless the camera passes right by its head.
      const close = this.cam.set && Math.hypot(this.cam.p.x - x, this.cam.p.z - z) < 1.05;
      this.mine.hidden = this.film.w > 0.6 && (up ? !this.there || me.body.down < 0.8 || this.view > OVER || me.body.raised : close);
      // With your figure out of the picture the cue goes off the table by itself, once it has followed through.
      if (at && this.under && this.mine.hidden) at.back += 1.7 * smooth((this.under.t - 0.14) / 0.2);
      const line = at ?? (up ? { white: _white.set(b.x + wx, b.floor + b.cloth + R, b.z + wz), dir: _dir.set(ax, 0, az), back: this.back(k), top: this.top, slope } : null);
      this.cueOf(me, this.mine.hidden || me.body.down > 0.8 ? line : null);
      if (this.mine.hidden && !line) me.cue.visible = false;
    }
    this.camera(dt, up, slope);
    this.marks(up, k);
    return { ...base, x, z, vx: dt > 0 ? (x - p.x) / dt : 0, vz: dt > 0 ? (z - p.z) / dt : 0, turn: turnTo(p.yaw, this.yaw), nod: -p.pitch };
  }

  /** How far you look along the cue (the aim key), and how clear the small picture of where you strike is (0 to 1) */
  private eyeing = 0;
  private spot = 0;
  /** The shot you struck: where the white lay, and how the cue came at it */
  private from: [number, number] = [0, 0];
  private struckAs: { slope: number; rail: number; top: number } = { slope: 0.05, rail: 1, top: 0 };

  /** How far the cue is drawn (0 to 1): up in CUE.full s, and back down again when you keep holding. */
  private get power(): number {
    return this.held > 0 ? 0.5 - 0.5 * Math.cos((Math.PI * this.held) / CUE.full) : 0;
  }
  /** m the tip is off the white now. */
  private back(k: number): number {
    const u = this.under;
    // No further than the bridge hand lets it: the tip stays before it.
    const far = Math.min(CUE.draw, (this.seats.get(this.name)?.body.hand ?? 1) - CUE.rest - 0.045);
    if (u?.mine) return u.struck ? -THROUGH * smooth(Math.min(1, u.t / 0.16)) : (CUE.rest + far * this.last) * Math.max(0, -u.t / HIT);
    return CUE.rest + far * k + (k ? 0 : 0.012 * Math.sin(this.clock * 2.1));
  }
  private last = 0;

  /** The fire key: held it draws the cue back, let go it strikes. */
  private draws(dt: number, input: ToyInput, up: boolean): void {
    const down = input.fireHeld;
    if (!down) this.was = false;
    if (!up || !this.there) {
      this.held = 0;
      this.was ||= down;
      return;
    }
    if (down && !this.was) {
      this.held += dt;
      return;
    }
    if (this.held <= 0) return;
    const k = this.power;
    this.held = 0;
    if (k < CUE.least) return this.say(() => t('pool.soft'), 3); // let go at once: not this time
    const [dx, dy] = this.aim;
    const m = { do: 'shot' as const, x: Math.round(dx * WAY * 0.9999), y: Math.round(dy * WAY * 0.9999), v: Math.min(FULL, Math.round((SPEED[0] + SPEED[1] * k * k) * 100)), top: Math.round(this.top * TOP) };
    const s = shotOf(m);
    if (!s) return;
    this.last = k;
    this.tried++;
    this.from = [this.game.balls[0].x, this.game.balls[0].y];
    this.strikes(this.name, s, true, null);
    this.top = 0;
    this.out(m);
  }

  /** A shot, seen from now on. */
  private strikes(by: string, s: Stroke, mine: boolean, then: Pool | null): void {
    this.under = { by, s, shot: new Shot(this.game.balls, s), t: mine ? -HIT : -SWING, struck: false, then, mine, still: false, wait: by === REGULAR ? 0 : undefined };
    const seat = this.seats.get(by);
    if (seat) seat.since = -(mine ? HIT : SWING);
    for (const d of this.balls) Object.assign(d, { from: null, lift: 0 });
    this.racking = 0;
    if (mine) this.watch = this.stand(s);
  }

  /** Where the camera watches a shot from: over the player's shoulder and aside, wherever there is room for it. */
  private stand(s: { x: number; y: number }): THREE.Vector3 {
    const l = Math.hypot(s.x, s.y) || 1;
    const back = Math.atan2(-s.y / l, -s.x / l);
    let best: [number, number] = [0, -1.7];
    let least = Infinity;
    for (const a of [0.62, -0.62, 0.35, -0.35, 0.95, -0.95, 1.4, -1.4]) for (const r of [1.95, 1.75, 1.55]) {
      const [px, py] = [Math.cos(back + a) * r, Math.sin(back + a) * r * 0.92];
      const [x, z] = this.world(px, py);
      if (Math.abs(px) < 1.3 && Math.abs(py) < 0.85) continue;
      const cost = Math.abs(Math.abs(a) - 0.62) + (1.95 - r) * 0.6 + (this.deps.free(this.b.x + x, this.b.z + z, this.b.floor) ? 0 : 5)
        + (this.strikesAt ? off(Math.hypot(px - this.strikesAt[0], py - this.strikesAt[1])) : 0);
      if (cost < least) [least, best] = [cost, [x, z]];
    }
    return new THREE.Vector3(this.b.x + best[0], this.b.floor + this.b.cloth + 1.2, this.b.z + best[1]);
  }

  /** Out of the way of `whose` turn it is: the nearest place by the table that is well off theirs; `now`: where someone waits already, unless that is in the way. */
  private aside(p: readonly [number, number], whose: string, now: [number, number] | null, or: [number, number]): [number, number] {
    const [hx, hz] = this.round.half;
    const him = this.others.get(whose) ?? null;
    let best = or;
    let least = Infinity;
    for (const [x, y] of [[hx, 0], [-hx, 0], [0, hz], [0, -hz], [hx * 0.6, hz], [-hx * 0.6, hz], [hx * 0.6, -hz], [-hx * 0.6, -hz]]) {
      const [ox, oz] = this.world(x * 1.06, y * 1.1);
      const [wx, wz] = [this.b.x + ox, this.b.z + oz];
      const near = him ? Math.hypot(him[0] - wx, him[1] - wz) : 9;
      const cost = Math.hypot(p[0] - wx, p[1] - wz) + (near < 1.5 ? (1.5 - near) * 6 : 0) + (this.deps.free(wx, wz, this.b.floor) ? 0 : 4);
      if (cost < least) [least, best] = [cost, [wx, wz]];
    }
    return now && (!him || Math.hypot(him[0] - now[0], him[1] - now[1]) > 1.35) ? now : best;
  }
  private readonly others = new Map<string, [number, number]>();

  /** The reload key: the café's regular goes and you play on alone, or comes after all. Not while somebody else plays with you. */
  private withRegular(): void {
    const s = this.game;
    const two = s.players.length > 1;
    if (!this.guest || this.under || !s.find(this.name) || (two && !s.find(REGULAR))) return;
    company.on = !two;
    this.out({ do: 'regular', on: two ? 0 : 1 });
  }

  /** The way the café's regular strikes: the shot under way, or the one they see (everybody's page the same). */
  private get theirs(): [number, number] {
    if (this.under?.by === REGULAR) return this.world(this.under.s.x, this.under.s.y);
    if (this.sees?.of !== this.game) this.sees = { of: this.game, ...shotAt(this.game.balls) };
    return this.world(this.sees!.x, this.sees!.y);
  }

  /** One frame of the café's regular: round the table to where their shot asks them to stand, out of your way, or back to where they were. */
  private regular(dt: number, near: number): void {
    const r = this.guest;
    if (!r) return;
    const s = this.game, b = this.b, at: [number, number] = [r.at.x, r.at.z];
    if (!s.find(REGULAR)) return r.update(dt, near, null, (_, to) => to);
    let post: Post;
    if (!s.over && (this.under ? this.under.by : s.players[s.turn]?.name) === REGULAR) {
      const [x, z] = this.theirs, l = Math.hypot(x, z) || 1, [ax, az] = [x / l, z / l];
      const w = s.balls[0], [wx, wz] = this.world(w.x, w.y);
      const [px, pz] = standFor(this.round, { x: b.x + wx, z: b.z + wz }, ax, az, slopeFor(s.balls, ...this.plan(ax, az), 0), at);
      this.waits = null;
      this.strikesAt = this.plan(px - b.x, pz - b.z);
      post = { x: px, z: pz, face: Math.atan2(-ax, -az), eyes: [b.x + wx + ax * 0.4, b.floor + b.cloth, b.z + wz + az * 0.4] };
    } else {
      const you = s.players.find((p) => p.name !== REGULAR)?.name ?? '';
      this.strikesAt = null;
      this.waits = this.aside(at, you, this.waits, this.waits ?? offPlan(this.round, this.round.half[0], 0));
      const [x, z] = this.waits, [ex, ey] = this.world(...this.busiest());
      const on = s.over ? this.others.get(you) : null;
      post = { x, z, face: Math.atan2(x - b.x, z - b.z), eyes: on ? [on[0], b.floor + 1.6, on[1]] : [b.x + ex, b.floor + b.cloth, b.z + ey] };
    }
    r.update(dt, near, post, (from, to) => wayRound(this.round, from, to));
  }

  /** What they make of a shot that is over: whose, and how the game stands now. */
  private regularThinks(by: string, s: Pool): void {
    const r = this.guest;
    if (!r || !s.find(REGULAR)) return;
    const theirs = by === REGULAR;
    if (s.over) {
      if (s.winner) r.react(s.winner === REGULAR ? 'cheer' : 'clap');
      r.say(s.winner === REGULAR ? 'won' : 'lost');
    } else if (theirs && (s.scratch || !s.potted)) {
      r.react('shake');
      r.say('miss');
    } else if (!theirs && s.potted && !s.scratch) {
      if (s.potted > 1) r.react('clap', 1.9);
      r.say('good');
    }
  }

  /** The aim goes to the ball that is easiest to pot, to its middle: the rest is up to you. */
  private easiest(): void {
    const g = this.game.balls;
    const w = g[0];
    let best: [number, number] | null = null;
    let most = -Infinity;
    const free = (x0: number, y0: number, x1: number, y1: number, but: number) => {
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const [ux, uy] = [(x1 - x0) / l, (y1 - y0) / l];
      return g.every((b, i) => {
        if (!b.on || !i || i === but) return true;
        const along = (b.x - x0) * ux + (b.y - y0) * uy;
        return along < 0 || along > l || Math.abs((b.x - x0) * uy - (b.y - y0) * ux) > 2 * R;
      });
    };
    g.forEach((b, i) => {
      if (!i || !b.on) return;
      const near = Math.hypot(b.x - w.x, b.y - w.y);
      let score = -5 - near; // no pocket for it: the nearest, at least
      for (const [hx, hy] of HOLES) {
        const d = Math.hypot(hx - b.x, hy - b.y) || 1;
        const [px, py] = [(hx - b.x) / d, (hy - b.y) / d];
        const [gx, gy] = [b.x - px * 2 * R, b.y - py * 2 * R];
        const l = Math.hypot(gx - w.x, gy - w.y) || 1;
        const cut = ((gx - w.x) * px + (gy - w.y) * py) / l;
        if (cut < 0.35 || !free(w.x, w.y, gx, gy, i) || !free(b.x, b.y, hx, hy, i)) continue;
        score = Math.max(score, cut * 1.4 - d * 0.55 - l * 0.35 - (hx ? 0 : 0.15));
      }
      if (score > most) [most, best] = [score, [b.x - w.x, b.y - w.y]];
    });
    if (!best) return;
    const [dx, dz] = this.world(...(best as [number, number]));
    this.turnBy = turnTo(this.yaw, Math.atan2(-dx, -dz));
  }

  /** Where your camera is: behind the cue as you aim, over the table as the balls roll and while the other one shoots. */
  private camera(dt: number, up: boolean, slope: number): void {
    const f = this.film;
    f.w = Math.min(1, f.w + dt / 0.8);
    f.all = !up;
    const b = this.b;
    const cloth = b.floor + b.cloth;
    const c = this.cam;
    let fov = 50;
    if (up) {
      const i = Math.max(1, VIEW.findIndex(([k]) => k >= this.view));
      const [k0, ...lo] = VIEW[i - 1];
      const [k1, ...hi] = VIEW[i];
      const k = (this.view - k0) / (k1 - k0);
      const [far, high, look, wide] = lo.map((v, n) => v + (hi[n] - v) * k);
      // Low down no further back than your own face: your shoulder would be in the picture.
      const body = this.seats.get(this.name)?.body;
      this.chest += ((body?.chest ?? 0.71) - this.chest) * (1 - Math.exp(-dt * 6));
      const back = Math.min(far, this.chest - 0.07 + 0.11 * Math.min(1, this.view / 0.35) + 9 * Math.max(0, this.view - OVER));
      const w = this.game.balls[0];
      const [wx, wz] = this.world(w.x, w.y);
      const [ax, az] = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
      // Over the cue where it comes down steeply, and over your own arm where your hand lies on the rail.
      const y = Math.max(high, R + Math.tan(slope) * back + 0.13, body?.raised ? 0.37 : 0);
      _p.set(b.x + wx - ax * back, cloth + y, b.z + wz - az * back);
      _at.set(b.x + wx + ax * look, cloth + 0.02, b.z + wz + az * look);
      fov = wide * (1 - 0.3 * this.eyeing);
    } else {
      // Your own shot from where you struck it; else from your side, turned as you look round; and once it is over, the café's regular from across the table.
      const glad = this.game.over && !this.under && this.guest && this.game.find(REGULAR) ? this.guest.at : null;
      if (glad) {
        const [x, y] = this.plan(glad.x - b.x, glad.z - b.z);
        this.watch = this.stand({ x, y }).setY(b.floor + 1.3); // (under the lamp's shade)
      } else if (!this.watch || !this.under?.mine) {
        const [x, y] = this.aim;
        this.watch = this.stand({ x, y });
      }
      _p.copy(this.watch);
      const w = this.busiest();
      const [wx, wz] = this.world(w[0] * 0.55, w[1] * 0.45);
      _at.set(b.x + wx, cloth - 0.05, b.z + wz);
      if (glad) _at.set(b.x + (glad.x - b.x) * 0.8, b.floor + 1.12, b.z + (glad.z - b.z) * 0.8);
      fov = glad ? 44 : 52;
    }
    // As you turn the aim it goes along at once; from one view to another it glides.
    const swift = up && this.steady > 0.5 ? 1 : 1 - Math.exp(-dt * (up ? 6 : 3.2));
    this.steady = up ? this.steady + dt : 0;
    const eased = up ? Math.max(swift, smooth((this.steady - 0.25) / 0.6)) : swift;
    if (!c.set) {
      c.p.copy(_p);
      c.at.copy(_at);
      c.fov = fov;
      c.set = true;
    } else {
      c.p.lerp(_p, eased);
      c.at.lerp(_at, up ? eased : 1 - Math.exp(-dt * 2.6));
      c.fov += (fov - c.fov) * (1 - Math.exp(-dt * 6));
    }
    f.p.copy(c.p);
    _m.lookAt(c.p, c.at, _up);
    f.q.setFromRotationMatrix(_m);
    f.fov = c.fov;
  }
  private steady = 0;
  /** m behind the white your shoulders are, eased */
  private chest = 0.71;

  /** Where it happens: the middle of the balls that roll, else the white. */
  private busiest(): [number, number] {
    const s = this.under?.shot;
    if (!s) return [0, 0];
    let [x, y, n] = [0, 0, 0];
    for (const q of s.balls) {
      if (!q.on) continue;
      const v = Math.min(2, Math.hypot(q.vx, q.vy));
      x += q.x * v;
      y += q.y * v;
      n += v;
    }
    return n > 0.01 ? [x / n, y / n] : [0, 0];
  }

  /** The line you aim along, and how hard it will be. */
  private marks(up: boolean, k: number): void {
    if (!up) return this.aids.off();
    const [dx, dy] = this.aim;
    const g = this.game.balls;
    const w = g[0];
    const hit = aheadOf(g, dx, dy);
    this.aids.set(w.x, w.y, dx, dy, hit, k, this.film.w * (this.there ? 1 : 0.6), this.top, this.spot);
  }

  // ---- The others -----------------------------------------------------------------------------------------------

  other(name: string, x: number, z: number, y: number, yaw: number, dt: number): AtPlay | null {
    if (name === this.name && this.on) return null;
    const seat = this.seats.get(name);
    const b = this.b;
    if (!seat || Math.hypot(x - b.x, z - b.z) > 4.2 || Math.abs(y - b.floor) > 1) {
      if (seat) seat.cue.visible = false;
      return null;
    }
    this.others.set(name, [x, z]);
    const them = name === REGULAR ? this.guest : null;
    if (them && them.gesture !== null) {
      // Both hands to clap with: the cue lies over the table meanwhile.
      seat.cue.position.copy(seat.body.tip);
      seat.cue.quaternion.copy(seat.body.turn);
      this.lies(seat.cue, smooth(them.free));
      return them.gesture ?? null;
    }
    const under = this.under?.by === name ? this.under : null;
    const shoots = (this.game.shooter === name && !this.under && this.racking <= 0 && (!them || them.there)) || (!!under && seat.since < 0.35 && (!them || them.there));
    if (them && shoots) yaw = Math.atan2(-this.theirs[0], -this.theirs[1]);
    let aim: Aim | null = null;
    if (shoots) {
      const s = under?.s;
      const [ax, az] = s ? this.world(s.x, s.y) : [-Math.sin(yaw), -Math.cos(yaw)];
      const l = Math.hypot(ax, az) || 1;
      const [dx, dy] = this.plan(ax / l, az / l);
      const w = this.game.balls[0];
      const [wx, wz] = this.world(w.x, w.y);
      const back = under ? (seat.since < 0 ? 0.03 + 0.2 * Math.sin(Math.PI * Math.min(1, (seat.since + SWING) / SWING)) : -THROUGH * smooth(seat.since / 0.16)) : 0.05 + 0.035 * Math.sin(this.clock * 2.4);
      const top = s?.top ?? 0;
      aim = { white: new THREE.Vector3(b.x + wx, b.floor + b.cloth + R, b.z + wz), dir: new THREE.Vector3(ax / l, 0, az / l), back, top, slope: slopeFor(this.game.balls, dx, dy, top), rail: toCushion(w, dx, dy), cloth: b.floor + b.cloth };
    }
    const pose = seat.body.step(dt, x, z, y, shoots ? yaw : Math.atan2(x - b.x, z - b.z), aim);
    this.cueOf(seat, null);
    return pose;
  }

  /** A player's cue where their hands have it; yours, as you aim, right on the line. */
  private cueOf(seat: Seat, aim: Pick<Aim, 'white' | 'dir' | 'back' | 'top' | 'slope'> | null): void {
    seat.cue.visible = true;
    seat.cue.position.copy(seat.body.tip);
    seat.cue.quaternion.copy(seat.body.turn);
    if (!aim) return;
    seat.body.lay(aim, seat.cue);
  }

  // ---- What is to be seen ---------------------------------------------------------------------------------------

  private ear(x: number, y: number): { x: number; y: number; z: number } {
    const [wx, wz] = this.world(x, y);
    return { x: this.b.x + wx, y: this.b.floor + this.b.cloth, z: this.b.z + wz };
  }

  ready(): void {
    // Everything is made with the table itself.
  }

  /** The café's own table top out of the way while you are near, once ours is there; looked for now and then, as its rooms are made anew. */
  private swap(camera: THREE.Vector3): void {
    const far = Math.hypot(camera.x - this.b.x, camera.z - this.b.z);
    if (this.ours && far > OURS[1]) {
      this.ours = false;
      this.room.out(false);
    }
    if (!this.made || this.clock - this.looked < 1.5 || far > OURS[this.ours ? 1 : 0]) return;
    const scene = this.deps.scene();
    this.looked = this.clock;
    if (!scene) return;
    this.ours = true;
    this.room.out(true);
    this.room.find(scene);
  }
  private ours = false;

  /** Nobody plays: a cue lies ready, over the table from one long rail to the other between the white and the rack. */
  private lies(c = this.cues[0], k = 1): void {
    c.visible = true;
    c.position.lerp(_v.set(-0.24, 0.0585, -0.7).applyMatrix4(this.root.matrixWorld), k);
    c.quaternion.slerp(_q.setFromEuler(_e.set(-0.006, 0.15, 0, 'YXZ')).premultiply(this.root.quaternion), k);
  }

  /** The end of a shot under way, at once. */
  private finish(): void {
    const u = this.under;
    if (!u) return;
    while (u.shot.step());
    this.under = null;
    if (u.then) this.show(u.then);
  }

  update(dt: number, camera: THREE.Vector3): void {
    this.clock += dt;
    if (Math.hypot(camera.x - this.b.x, camera.z - this.b.z) < 9) this.ways.update(dt);
    this.swap(camera);
    this.root.visible = this.made && this.ours && this.room.there;
    this.people.visible = this.root.visible;
    if (!this.game.players.length) this.lies();
    if (this.local?.step(performance.now())) this.hear({ s: this.local.state() });
    // Without the server this page has the café's regular strike, by the same rules.
    const theirs = this.local && !this.under && this.brain.act(this.local, performance.now());
    if (theirs && this.local!.shoot(REGULAR, shotOf({ ...theirs }), performance.now())) this.hear({ s: this.local!.state(), e: [REGULAR, theirs.x, theirs.y, theirs.v, theirs.top] });
    if (this.hush) this.hush = false;
    else this.regular(dt, Math.hypot(camera.x - this.b.x, camera.z - this.b.z));
    if (!this.on) {
      this.film.w = Math.max(0, this.film.w - dt / 0.45);
      if (this.game.players.length && Math.hypot(camera.x - this.b.x, camera.z - this.b.z) > GONE) {
        this.under = null;
        this.show(new Pool());
      }
    }
    for (const s of this.seats.values()) s.since += dt;
    this.roll(dt);
    this.racking = Math.max(0, this.racking - dt);
    this.draw(dt);
    this.u.eye.value.copy(camera).applyMatrix4(this.u.from.value);
    const [day, night] = LIGHT[this.deps.low() ? 'low' : this.room.shows('keet things') ? 'fine' : 'plain'];
    this.u.room.value.copy(ROOM).multiplyScalar(day[0] + (night[0] - day[0]) * mood.night);
    this.u.lamp.value = day[1] + (night[1] - day[1]) * mood.night;
  }

  /** The balls of the shot under way. */
  private roll(dt: number): void {
    const u = this.under;
    if (!u || u.t + dt < 0) this.rumble.set(this.ear(0, 0), 0, dt);
    if (!u) return;
    if (u.wait !== undefined) {
      u.wait += dt;
      const seat = this.seats.get(u.by);
      if (seat && this.guest && u.wait < LATE && !(this.guest.there && seat.body.down > 0.85)) return void (seat.since = -SWING);
      u.wait = undefined;
    }
    u.t += dt;
    if (u.t < 0) return;
    const at = this.ear(u.shot.balls[0].x, u.shot.balls[0].y);
    if (!u.struck) {
      u.struck = true;
      strike(at, u.s.v);
    }
    const until = rolled(u.t);
    while (!u.still && u.shot.t < until) {
      u.still = !u.shot.step();
      u.shot.balls.forEach((q, i) => {
        const d = this.balls[i];
        if (!q.on) return;
        d.x = q.x;
        d.y = q.y;
        const v = Math.hypot(q.rx, q.ry);
        if (v > 1e-4) d.q.premultiply(_q.setFromAxisAngle(_v.set(q.ry / v, 0, -q.rx / v), (v * DT) / R));
      });
      this.listen(u.shot);
    }
    let speed = 0;
    for (const q of u.shot.balls) if (q.on) speed += Math.hypot(q.vx, q.vy);
    this.rumble.set(at, u.still ? 0 : speed, dt);
    // Your shot, and nobody counted it (the server didn't take it): everything as it was.
    if (u.mine && !u.then && u.t > shown(u.shot.t) + 2.5) {
      this.under = null;
      this.show(this.game);
      return;
    }
    if (!u.still || !u.then || u.t < shown(u.shot.t) + 0.35) return;
    this.under = null;
    const was = this.game;
    this.show(u.then);
    this.tell(u, was);
  }

  /** What was heard in the last step: at most a few at once, the loudest. */
  private listen(s: Shot): void {
    const heard = s.heard.splice(0).sort((a, b) => b.v - a.v);
    let n = 0;
    for (const h of heard) {
      const at = this.ear(h.x, h.y);
      if (h.k === 'hole') {
        const d = this.balls[h.a];
        d.hole = HOLES.find(([x, y]) => x === h.x && y === h.y) ?? d.hole;
        const [ox, oy] = [d.hole[0] - d.x, d.hole[1] - d.y];
        const go = Math.min(1.2, h.v) / (Math.hypot(ox, oy) || 1);
        d.sink = { t: 0, vx: ox * go, vy: oy * go };
        d.on = false;
        pocket(at, h.v);
      } else if (n < 2 && this.clock - this.lastClick > (h.v > 1.5 ? 0.008 : 0.03)) {
        n++;
        this.lastClick = this.clock;
        if (h.k === 'ball') click(at, h.v);
        else cushion(at, h.v);
      }
    }
  }

  /** What you hear of a shot that is over, or of a game. */
  private tell(u: Under, was: Pool): void {
    const s = this.game;
    const ear = this.ear(0, 0);
    ear.y += 0.6;
    this.regularThinks(u.by, s);
    if (s.over) applause(ear, 8, 3.2);
    else if (s.potted > 1 && !s.scratch) applause(ear, 3, 1.1);
    if (!this.on) return;
    if (s.over) this.over = this.clock + 1.2;
    const mine = u.by === this.name;
    const me = s.find(this.name);
    const next = s.players[s.turn]?.name ?? '';
    if (s.over) {
      const other = s.players.find((p) => p.name !== this.name);
      if (other && me) {
        this.say(() => (s.winner === this.name ? t('pool.won', { a: me.balls, b: other.balls }) : s.winner ? t('pool.lost', { name: nameOf(other.name), a: me.balls, b: other.balls }) : t('pool.draw', { a: me.balls })), Infinity);
        return;
      }
      if (!me) return;
      const first = !this.best || me.shots < this.best;
      const better = first && this.best > 0;
      if (first) {
        this.best = me.shots;
        try {
          localStorage.setItem(KEEP, String(me.shots));
        } catch {} // kept for this visit only
      }
      this.say(() => t(better ? 'pool.clearedBest' : 'pool.cleared', { s: me.shots }), Infinity);
    } else if (s.scratch && mine) this.say(() => (s.players.length > 1 ? t('pool.scratchTwo', { name: nameOf(next) }) : t('pool.scratch')), 3);
    else if (mine && s.potted) this.say(() => (s.potted > 1 ? t('pool.more', { k: s.potted }) : t('pool.in')));
    else if (!mine && next === this.name && was.players.length > 1) this.say(() => t('pool.yours'));
  }

  private draw(dt: number): void {
    const k = this.racking > 0 ? smooth(1 - this.racking / RACK) : 1;
    this.balls.forEach((d, i) => {
      const m = this.meshes[i];
      let [x, y, z] = [d.x, R, d.y];
      let on = d.on;
      if (d.sink) {
        const s = d.sink;
        s.t += dt;
        // Over the edge and down; no further than the pocket's leather.
        x += s.vx * Math.min(s.t, 0.06);
        z += s.vy * Math.min(s.t, 0.06);
        const l = Math.hypot(x - d.hole[0], z - d.hole[1]);
        const room = d.hole[2] - R;
        if (l > room && s.t > 0.05) [x, z] = [d.hole[0] + ((x - d.hole[0]) * room) / l, d.hole[1] + ((z - d.hole[1]) * room) / l];
        y = R - 4.9 * s.t * s.t;
        on = y > -0.062;
      } else if (d.from) {
        const f = d.from;
        [x, z] = [f.x + (d.x - f.x) * k, f.y + (d.y - f.y) * k];
        y = R + (f.hop ? f.hop * Math.sin(Math.PI * k) - 0.05 * (1 - k) ** 6 : 0);
        if (this.racking <= 0) d.from = null;
        else if (Math.hypot(d.x - f.x, d.y - f.y) > 0.02) d.q.premultiply(_q.setFromAxisAngle(_v.set(d.y - f.y, 0, f.x - d.x).normalize(), dt * 9 * (1 - k)));
      } else if (d.lift > 0) {
        // Put back on its spot.
        d.lift = Math.max(0, d.lift - dt * 0.32);
        y = R + d.lift;
        if (!d.lift) put(this.ear(x, z));
      }
      m.visible = on;
      m.position.set(x, y, z);
      m.quaternion.copy(d.q);
      this.u.balls.value[i].set(on ? x : 9, on ? z : 9, on ? y : -9);
    });
  }

  quiet(): void {
    this.guest?.gone();
    this.hush = true;
  }

  dispose(): void {
    this.leave();
    this.guest?.gone();
    this.gone = true;
    this.rumble.stop();
    this.room.out(false);
    for (const g of [this.root, this.people]) {
      this.deps.group.remove(g);
      g.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        const m = o.material as THREE.MeshStandardMaterial;
        m.map?.dispose();
        m.dispose();
      });
    }
  }
}

/** The hue of the light in there: its lamps', where the light round the table is worked out as the sky's */
const ROOM = new THREE.Color(1, 0.76, 0.5);
/** How much of the light round it falls on the table, and how strong the lamp over it is, by day and at night: in the café's fine rooms, in the plain ones that come first, and on Low */
const LIGHT = { fine: [[0.8, 0.42], [0.6, 0.5]], plain: [[0.42, 0.7], [0.4, 0.9]], low: [[0.25, 0.45], [0.45, 0.4]] } as const;
/** Of the café's own table: its cloth, rails, cushions and balls, and the cloth's sides under them where our pockets go down; its apron and legs stay. */
const inTop = (v: THREE.Vector3): boolean => v.y < 0.075 && (v.y > -0.012 ? Math.abs(v.x) < 1.135 && Math.abs(v.z) < 0.65 : v.y > -0.135 && Math.abs(v.x) < 1.01 && Math.abs(v.z) < 0.525);

const _up = new THREE.Vector3(0, 1, 0);
const _white = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _p = new THREE.Vector3();
const _at = new THREE.Vector3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
