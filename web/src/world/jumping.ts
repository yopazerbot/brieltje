import * as THREE from 'three';
import { formatTime } from '../../shared/goals.mjs';
import { HEARD_S, newRound, poleId, RIGHT_S, riseAt, scoreKey, packScore, readScore, stepAir, stepOver, stepRound, tooLong, ROCK, type Air, type At, type Round, type Size } from '../../shared/jumping.mjs';
import { lang, t } from '../i18n';
import { key, type Control } from '../shortcuts';
import type { World } from './collision';
import type { Horses } from './horses';
import { COURSE } from './jumpPlace';
import { JumpRide } from './jumpRide';
import type { JumpLife } from './jumpLife';
import type { JumpRing } from './jumpRing';

/**
 * The jumping course for horses, as this page has it (Yoshi, 26 Dec 2026: "And a jumping course for horses"): riding a
 * horse in the ring you jump its fences by themselves, as often as you like; at the way in the race key asks for a round,
 * with small fences or big ones. Then the clock runs from the line before the first fence to the one past the last.
 *
 * Together the server counts (server/jumping.mjs), with its own positions; this page only goes ahead of it, so that a
 * pole falls the moment you touch it, and takes the server's word for it. Alone the page counts, by the same rules
 * (shared/jumping.mjs). In your round you see your own fallen poles and nobody else's, so two can ride at once; who
 * rides no round sees all that lie. The best round of each size stays in this browser too, as the routes' times do.
 *
 * What there is to see and hear (world/jumpRing.ts, world/jumpLife.ts) is fetched when you come near.
 */

const [X, Z] = [COURSE.ring.x, COURSE.ring.z];
/** This near a fence (m) no hint hangs over the picture. */
const HINT_M = 15;
/** m from the ring's middle: the model fetched and drawn, on a phone nearer; its poles are solid; somebody at the way in may ask for a round. */
const SEEN = 330, SEEN_LOW = 190, SOLID = 75, GATE_M = 15;
/** ms: a pole without a round is back up; the end of a round stays on the line; what happened, too; the server's word on a pole awaited. */
const UP_MS = 20000, DONE_MS = 9000, SAID_MS = 2600, WORD_MS = 2500;
const BEST_KEY = 'briel.jumps';

/** The horse you ride, as the page has it. */
export interface Rides {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  jump: number;
}

export interface JumpingOptions {
  scene: THREE.Scene;
  world: World;
  horses: Horses;
  ground: (x: number, z: number) => number;
  /** Shaders ready before something is drawn */
  prepare: (o: THREE.Object3D) => Promise<unknown> | void;
  /** Low, or a phone: fewer corners, nobody watches */
  low: () => boolean;
  /** Who watches, on Medium and up */
  life: (make: typeof JumpLife) => JumpLife;
  /** To the server, or null alone */
  send: () => ((m: Record<string, unknown>) => void) | null;
  me: () => string;
  announce: (big: string, small: string) => void;
}

interface Mine {
  size: Size;
  /** Asked the server, the way to the start, riding, or its result shows */
  at: 'asked' | 'ready' | 'on' | 'done';
  r: Round;
  t0: number;
  points: number;
  since: number;
  /** Poles this page let fall that the server has said nothing about yet: until when it waits */
  guess: Map<string, number>;
  text: string;
}

const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isSize = (v: unknown): v is Size => v === 0 || v === 1;
const isPole = (v: unknown): v is string => typeof v === 'string' && /^\d{1,2}[fb]$/.test(v) && parseInt(v, 10) < COURSE.fences.length;
const NAME_MAX = 60;

function readBest(): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    const kept = JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}') as Record<string, unknown>;
    for (const s of [0, 1] as const) {
      const v = kept?.[scoreKey(COURSE, s)];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e9) out[scoreKey(COURSE, s)] = v;
    }
  } catch {
    // nothing kept, or storage blocked
  }
  return out;
}

/** This browser's best round of a size, for the leaderboard ("on this device"). */
export function bestRound(size: Size): { points: number; ms: number } | null {
  const v = readBest()[scoreKey(COURSE, size)];
  return v === undefined ? null : readScore(v);
}

export class Jumping {
  /** False during a game mode and while watching: horses jump as anywhere, no round */
  enabled = true;
  readonly ride = new JumpRide(COURSE);
  private mine: Mine | null = null;
  private last: Size = 0; // the size you asked for last
  /** Everybody else's rounds, by name, and poles that fell without a round (until when) */
  private rounds = new Map<string, { size: Size; down: Set<string> }>();
  private loose = new Map<string, number>();
  /** How high the fences stand for who rides no round: as the last round that was asked for */
  private stands: Size = 0;
  private lying = new Set<string>();
  private was: (At & { at: number }) | null = null;
  private air: Air | null = null;
  private ring: JumpRing | null = null;
  private life: JumpLife | null = null;
  private sounds: typeof import('./jumpLife') | null = null;
  private job: Promise<void> | null = null;
  private again = 0;
  private plain = false;
  private solids = new Map<string, number>();
  private said: { text: () => string; until: number } | null = null;
  private jumps = 0; // clean ones so far, for the hint
  private strays = 0; // s until its horses are looked for again, alone
  private near = false;

  constructor(private readonly o: JumpingOptions) {
    o.horses.onRing = (event, at) => {
      if (event === 'land') this.jumps++;
      if (event === 'refuse') this.o.horses.onBalk(at);
    };
  }

  // ---------------------------------------------------------------- what the player does

  /** The race key (K, the D-pad's right, a tap on the line), when it is about this: ask for a round, the other height before the start, or stop. */
  press(): boolean {
    if (!this.enabled || !this.was || !(this.near || this.mine)) return false;
    const m = this.mine;
    if (m?.at === 'on') this.stop('asked');
    else if (m?.at === 'ready') this.ask(m.size ? 0 : 1);
    else if (m?.at !== 'asked' && this.near) this.ask(this.last);
    else return !!m;
    return true;
  }

  private ask(size: Size): void {
    const send = this.o.send(), now = performance.now();
    this.last = size;
    this.said = null;
    this.mine = { size, at: send ? 'asked' : 'ready', r: newRound(size, now), t0: 0, points: 0, since: now, guess: new Map(), text: '' };
    if (send) send({ t: 'jumps', op: 'go', size });
    else this.ready();
  }

  /** The bell: you may start. */
  private ready(): void {
    if (!this.mine) return;
    this.mine.at = 'ready';
    this.stands = this.mine.size;
    this.loose.clear();
    this.sounds?.bell(1);
  }

  private stop(why: 'asked' | 'left' | 'late'): void {
    const m = this.mine;
    if (!m) return;
    if (m.at !== 'done') {
      this.o.send()?.({ t: 'jumps', op: 'off' });
      this.tell(() => t(why === 'late' ? 'jump.late' : 'jump.stopped'));
    }
    this.keep(m);
    this.mine = null;
  }

  /** What you knocked down lies a while longer. */
  private keep(m: Mine): void {
    const until = performance.now() + UP_MS / 2;
    for (const id of m.r.down) this.loose.set(id, until);
  }

  private tell(text: () => string, ms = SAID_MS): void {
    this.said = { text, until: performance.now() + ms };
  }

  // ---------------------------------------------------------------- the server's word

  /** The world as the server had it when you joined. */
  welcome(m: unknown): void {
    this.mine = null;
    this.rounds.clear();
    this.loose.clear();
    const o = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
    if (isSize(o.size)) this.stands = o.size;
    if (Array.isArray(o.down)) for (const id of o.down.slice(0, 40)) if (isPole(id)) this.loose.set(id, performance.now() + UP_MS);
    if (Array.isArray(o.rounds)) for (const r of o.rounds.slice(0, 40) as Record<string, unknown>[]) {
      if (typeof r?.by === 'string' && r.by.length <= NAME_MAX && isSize(r.size)) this.rounds.set(r.by, { size: r.size, down: new Set(Array.isArray(r.down) ? r.down.filter(isPole).slice(0, 40) : []) });
    }
  }

  /** A message about a round (`t: 'jumps'`), checked before use. */
  server(m: { t: string } & Record<string, unknown>): void {
    const op = m.op, now = performance.now();
    if (op === 'no') {
      if (this.mine?.at !== 'asked') return;
      this.mine = null;
      return this.tell(() => t(m.code === 'jumpHorse' ? 'jump.no.horse' : 'jump.no.gate'));
    }
    if (op === 'over') {
      if (this.mine?.at === 'on' && whole(m.next, 1, COURSE.fences.length)) this.mine.r.next = Math.max(this.mine.r.next, m.next);
      return;
    }
    if (op === 'best') {
      const { place } = m;
      if (isSize(m.size) && whole(place, 1, 1e6)) this.tell(() => t('jump.place', { n: place }), 6000);
      return;
    }
    if (typeof m.by !== 'string' || m.by.length > NAME_MAX) return;
    const mine = m.by === this.o.me() ? this.mine : null, by = m.by, own = by === this.o.me();
    switch (op) {
      case 'go':
        if (!isSize(m.size)) return;
        this.stands = m.size;
        if (!own) return void this.rounds.set(by, { size: m.size, down: new Set() });
        if (!mine) return;
        mine.size = m.size;
        mine.r = newRound(m.size, now);
        return this.ready();
      case 'start':
        if (mine && mine.at !== 'on') this.start(mine, now);
        return;
      case 'pole': {
        if (!isPole(m.pole)) return;
        const pole = m.pole;
        if (m.points === undefined) return own ? void this.loose.set(pole, now + UP_MS) : this.later(() => this.loose.set(pole, performance.now() + UP_MS));
        if (!own) return this.later(() => this.rounds.get(by)?.down.add(pole));
        if (!mine) return;
        mine.guess.delete(pole);
        if (whole(m.points, 0, 9999)) this.points(mine, m.points, 'jump.pole');
        mine.r.down.add(pole);
        return;
      }
      case 'stop': {
        const first = m.next;
        if (!whole(first, 0, COURSE.fences.length - 1) || !whole(m.i, 0, COURSE.fences.length - 1)) return;
        const last = m.i, down = own ? mine?.r.down : this.rounds.get(by)?.down;
        if (first < last && down) for (let i = first; i <= last; i++) for (const back of [false, true]) down.delete(poleId(i, back));
        if (!mine) return;
        mine.r.next = first;
        if (whole(m.points, 0, 9999)) this.points(mine, m.points, m.out === true ? 'jump.out' : 'jump.refused', true);
        return;
      }
      case 'end': {
        const r = this.rounds.get(by);
        this.rounds.delete(by);
        if (r) for (const id of r.down) this.loose.set(id, now + UP_MS / 2);
        if (!whole(m.ms, 1, 600000) || !whole(m.points, 0, 9999) || !whole(m.time, 0, 9999)) return;
        this.life?.applaud(m.clear === true);
        if (mine) this.end(mine, m.ms, m.points, m.time);
        return;
      }
      case 'off': {
        const r = this.rounds.get(by);
        this.rounds.delete(by);
        if (r) for (const id of r.down) this.loose.set(id, now + UP_MS / 2);
        if (!mine || mine.at === 'done') return;
        if (m.why !== 'asked') this.tell(() => t(m.why === 'late' ? 'jump.late' : 'jump.stopped'));
        this.keep(mine);
        this.mine = null;
      }
    }
  }

  /** Somebody else's horse is drawn a moment behind: so are its poles. */
  private later(job: () => void): void {
    setTimeout(job, 140);
  }

  // ---------------------------------------------------------------- a round

  private start(m: Mine, now: number): void {
    m.at = 'on';
    m.t0 = now;
    m.r.t0 ??= now;
    this.said = null;
  }

  private points(m: Mine, points: number, why: 'jump.pole' | 'jump.out' | 'jump.refused', always = false): void {
    if (points > m.points || always) this.tell(() => t(why));
    m.points = m.r.points = points;
  }

  private end(m: Mine, ms: number, points: number, time: number): void {
    const score = packScore(points, ms), k = scoreKey(COURSE, m.size), kept = readBest(), better = !(kept[k] <= score);
    if (better) {
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify({ ...kept, [k]: score }));
      } catch {
        // storage blocked or full: nothing is kept
      }
    }
    m.at = 'done';
    m.since = performance.now();
    m.points = points;
    const clock = formatTime(ms, lang() === 'nl'), clear = points === 0;
    m.text = clear ? t('jump.clearLine', { time: clock }) : t('jump.doneLine', { time: clock, points: this.count(points) });
    const small = [clear ? clock : `${this.count(points)} · ${clock}`, ...(time ? [t('jump.time', { n: time })] : []), ...(better ? [t('jump.newBest')] : [])].join(' · ');
    this.o.announce(clear ? t('jump.clear') : t('jump.done'), small);
    this.sounds?.bell(2);
  }

  private count(points: number): string {
    return points === 0 ? t('jump.points0') : points === 1 ? t('jump.points1') : t('jump.points', { n: points });
  }

  // ---------------------------------------------------------------- each frame

  /** After the horses moved. `me`: the horse you ride (not behind somebody), or null; `eye`: the camera; `riders`: every horse somebody rides. */
  update(dt: number, eye: THREE.Vector3, me: Rides | null, riders: readonly { x: number; z: number }[]): void {
    const now = performance.now(), { horses } = this.o;
    const far = Math.hypot(eye.x - X, eye.z - Z);
    horses.ring = this.enabled ? this.ride : null;
    if ((this.strays -= dt) <= 0) {
      this.strays = 1;
      if (!this.o.send()) horses.strays(eye.x, eye.z); // together the server brings them back (server/horseRide.mjs homeward)
    }
    if (!this.enabled && (this.mine || this.rounds.size)) {
      this.mine = null;
      this.rounds.clear();
    }
    this.near = !!me && this.enabled && (COURSE.inRing(me.x, me.z, 1) || Math.hypot(me.x - COURSE.gate.x, me.z - COURSE.gate.z) < GATE_M - 1);
    this.follow(me, now);
    for (const [id, until] of this.loose) if (now >= until) this.loose.delete(id);
    const m = this.mine;
    if (m) {
      for (const [id, until] of m.guess) if (now >= until) (m.guess.delete(id), m.r.down.delete(id)); // the server saw it stay up
      if (m.at === 'done' && now - m.since > DONE_MS) (this.keep(m), (this.mine = null));
      else if (m.at === 'asked' && now - m.since > 4000) this.mine = null; // no answer came
    }
    // Which poles lie for you, and how high the fences stand.
    const other = [...this.rounds.values()];
    const size = m ? m.size : other.length ? other[other.length - 1].size : this.stands;
    this.lying.clear();
    if (m && m.at !== 'asked') for (const id of m.r.down) this.lying.add(id);
    else {
      for (const r of other) if (r.size === size) for (const id of r.down) this.lying.add(id);
      for (const id of this.loose.keys()) this.lying.add(id);
    }
    this.ride.size = size;
    this.ride.down = this.lying;
    this.solid(far < SOLID + 20, size);
    this.draw(dt, eye, far, me, riders, size);
  }

  /** What your horse did since the last frame, by the rules. */
  private follow(me: Rides | null, now: number): void {
    const a = this.was;
    this.was = me ? { x: me.x, z: me.z, jump: me.jump, speed: me.speed, yaw: me.yaw, at: now } : null;
    const b = this.was, m = this.mine;
    if (!b) {
      this.air = null;
      if (m && m.at !== 'done' && !this.o.send()) this.stop('left');
      return;
    }
    if (!a || Math.hypot(b.x - a.x, b.z - a.z) > 4) return void (this.air = null);
    const secs = Math.max(0.001, (now - a.at) / 1000), alone = !this.o.send();
    if (!m || m.at === 'done' || m.at === 'asked') {
      this.air = stepAir(this.air, a, b, secs);
      if (!this.enabled || !COURSE.inRing(b.x, b.z, 2)) return;
      for (const f of COURSE.fences) for (const { back, low } of stepOver(f, this.ride.size, a, b)?.poles ?? []) {
        const id = poleId(f.i, back);
        if (this.lying.has(id)) continue;
        if (low >= -ROCK && !tooLong(this.air)) {
          if (low < 0) this.ring?.touch(id);
        } else this.loose.set(id, now + UP_MS);
      }
      return;
    }
    const before = m.r.down.size;
    for (const e of stepRound(COURSE, m.r, a, b, secs, now)) {
      if (e.type === 'start') this.start(m, now);
      else if (e.type === 'over' && e.touch) this.ring?.touch(poleId(e.i, false));
      else if (e.type === 'pole') {
        if (alone) this.points(m, m.r.points, 'jump.pole');
        else m.guess.set(poleId(e.i, e.back), now + WORD_MS);
      } else if (e.type === 'stop') {
        if (alone) this.points(m, m.r.points, e.out ? 'jump.out' : 'jump.refused', true);
      } else if (alone && e.type === 'end') {
        this.life?.applaud(e.clear);
        this.end(m, e.ms, e.points, e.time);
        return;
      } else if (alone && e.type === 'off') return this.stop(e.why);
    }
    if (!alone && before === m.r.down.size) m.r.points = m.points; // the server's count
  }

  /** The poles as things you walk, drive or ride into, while they are up; only near by. */
  private solid(near: boolean, size: Size): void {
    for (const f of COURSE.fences) {
      for (const back of f.deep[size] ? [false, true] : [false]) {
        const id = poleId(f.i, back), up = near && !this.lying.has(id) ? f.high[size] : 0;
        if ((this.solids.get(id) ?? 0) === up) continue;
        this.solids.set(id, up);
        const a = back ? f.deep[size] : 0, x = f.x + f.dx * a, z = f.z + f.dz * a, y = up ? this.o.ground(x, z) : 0;
        const at = (r: number, d: number): [number, number] => [x + f.rx * r + f.dx * d, z + f.rz * r + f.dz * d];
        this.o.world.setMoving(`jump-pole-${id}`, up ? [at(-1.9, -0.06), at(1.9, -0.06), at(1.9, 0.06), at(-1.9, 0.06)] : null, y - 0.2, y + up);
      }
    }
    if (!size) for (const [id, up] of this.solids) if (up && id.endsWith('b') && !COURSE.fences[parseInt(id, 10)].deep[0]) (this.solids.set(id, 0), this.o.world.setMoving(`jump-pole-${id}`, null));
  }

  private draw(dt: number, eye: THREE.Vector3, far: number, me: Rides | null, riders: readonly { x: number; z: number }[], size: Size): void {
    const low = this.o.low(), seen = low ? SEEN_LOW : SEEN;
    if (this.ring && low !== this.plain) {
      this.ring.dispose();
      this.ring = null;
    }
    if (!this.ring && far < seen && !this.job && performance.now() > this.again) this.job = this.fetch(low);
    const ring = this.ring;
    if (!ring) return;
    ring.group.visible = far < seen + 15;
    if (!ring.group.visible) return void this.life?.update(dt, false, null);
    ring.setSize(size);
    ring.show(this.lying, far > 150);
    // The pole you come to brightens as the moment to press comes.
    const { near, air, halt } = this.ride, on = me && this.enabled && near && !air && !halt;
    ring.shine(on ? near.f.i : -1, !!on && near.back, on ? Math.min(1, Math.max(0, (HEARD_S - near.s) / (HEARD_S - RIGHT_S))) ** 1.6 * Math.min(1, Math.max(0, near.s / 0.2 + 1.4)) : 0);
    const m = this.mine;
    ring.next(m && (m.at === 'on' || m.at === 'ready') && m.r.next < COURSE.fences.length ? m.r.next : -1);
    ring.update(dt, eye);
    const rider = riders.find((r) => COURSE.inRing(r.x, r.z, 4)) ?? null;
    this.life?.update(dt, !!rider && !low && this.enabled, rider);
  }

  /** On the way to (x, z), through a portal or from the chat (main.ts travel): the ring and the horses that stand there made ready, so they are there as you come out. */
  async expect(x: number, z: number): Promise<void> {
    const low = this.o.low(), near = Math.hypot(x - X, z - Z) < (low ? SEEN_LOW : SEEN);
    await Promise.all([this.o.horses.expect(x, z), near && !this.ring && (this.job ??= this.fetch(low))]);
  }

  private async fetch(low: boolean): Promise<void> {
    try {
      const [ring, life] = await Promise.all([import('./jumpRing'), import('./jumpLife')]);
      const made = new ring.JumpRing(this.o.ground, low);
      await this.o.prepare(made.group);
      this.sounds = life;
      made.onKnock = (at, loud, _first) => life.knock(at, loud, at.y - this.o.ground(at.x, at.z) < 0.2);
      if (!low) this.life ??= this.o.life(life.JumpLife);
      this.plain = low;
      this.ring = made;
      this.o.scene.add(made.group);
    } catch {
      this.again = performance.now() + 10000; // offline for a moment
    } finally {
      this.job = null;
    }
  }

  // ---------------------------------------------------------------- what you read

  /** The line at the top (world/goals.ts shows it): null when this has nothing to say. */
  line(mode: Control): { clock: string; text: string; to: [number, number] | null; tap: boolean } | null {
    const m = this.mine, now = performance.now();
    const said = this.said && now < this.said.until ? this.said.text() : '';
    const name = (s: Size) => t(s ? 'jump.big' : 'jump.small');
    if (m?.at === 'on') {
      const f = COURSE.fences[Math.min(m.r.next, COURSE.fences.length - 1)], over = m.r.next >= COURSE.fences.length;
      const total = COURSE.fences[COURSE.fences.length - 1].no;
      return { clock: formatTime(now - m.t0, lang() === 'nl'), text: said || `${over ? t('jump.finish') : t('jump.fence', { n: f.no, total })} · ${this.count(m.points)}`, to: over ? null : [f.x, f.z], tap: true };
    }
    if (m?.at === 'done') return { clock: '', text: said || m.text, to: null, tap: false };
    if (said) return { clock: '', text: said, to: null, tap: false };
    if (m?.at === 'ready') {
      const f = COURSE.fences[0], other: Size = m.size ? 0 : 1;
      return { clock: '', text: `${name(m.size)} · ${t('jump.toStart')} · ${mode === 'touch' ? t('jump.otherTouch', { size: name(other) }) : t('jump.other', { key: key('race', mode), size: name(other) })}`, to: [f.x, f.z], tap: true };
    }
    if (this.near && !m && mode === 'touch') return { clock: '', text: t('jump.offerTap'), to: null, tap: true };
    return null;
  }

  /** The game's one-line prompt, when it says nothing else: a round on offer, or how you jump. */
  prompt(text: string, mode: Control): string {
    if (text || !this.enabled || !this.was) return text;
    // Only by the way in: near a fence nothing hangs over the horse and what it is going to jump.
    const { x, z } = this.was, m = this.mine;
    if (!this.near || COURSE.fences.some((f) => Math.hypot(f.x - x, f.z - z) < HINT_M)) return text;
    if (!m) return mode === 'touch' ? text : t('jump.offer', { key: key('race', mode) });
    return m.at === 'ready' && this.jumps < 4 ? t('jump.how', { key: key('jump', mode) }) : text;
  }

  /** For the checks (tools/dev/jumping.mjs): where the round is. */
  state(): object {
    const m = this.mine;
    return { at: m?.at ?? null, size: m?.size ?? null, next: m?.r.next ?? null, points: m?.points ?? null, stands: this.stands, lying: [...this.lying], others: [...this.rounds.keys()], ring: !!this.ring, near: this.near, air: this.ride.air ? riseAt(this.ride.air.jump, this.ride.air.t) : null };
  }
}
