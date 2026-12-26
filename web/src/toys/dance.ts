import * as THREE from 'three';
import { DANCERS, DANCES, DanceFloor } from '../../shared/danceFloor.mjs';
import { CHURCH_FLOOR } from '../../shared/churchParty.mjs';
import { FLOOR, HOLD, onFloor } from '../../shared/partyGuests.mjs';
import type { Control } from '../shortcuts';
import { BODY, Body, Dances } from '../world/dances';
import { Steps } from '../world/danceSteps';
import { lot } from '../world/fright';
import { YOURS } from '../world/partyMoves';
import { partyPeople } from '../world/partyPeople';
import { churchNow } from './churchNow';
import { frameOf } from './danceBody';
import type { AtPlay, Held, Rider, ToyInput } from './held';
import { toyLine } from './line';
import type { Film, PlayDeps, Table } from './play';

/**
 * You dance too, at a party in the Sparrenhof's hall (toys/party.ts): the use key anywhere on its floor, and your own figure
 * has a recorded dance (world/dances.ts), in time with the band. Jump or a number key gives another one of eight; walking on
 * ends it. One of the café's guests who dance there comes to stand before you and does as you do (world/partyPeople.ts).
 * Friends who choose the same dance are in step with each other. When the band stops you applaud with the rest.
 *
 * Who dances, where, and which guest comes is in shared/danceFloor.mjs: alone the page keeps that itself, together the server
 * does (server/toyTables.mjs), and a page only says "I dance, number 3" and "I stop". The hidden party in the church has such a
 * floor too (`CHURCH`), where nobody comes over and nobody waits to applaud: when it stops it is dark.
 */

/** s to go over from one dance into the next, and into the applause */
const NEXT = 0.8;
const INTO = 0.55;
/** s between two new dances told to the server, which takes one in 0.45 */
const PACE = 0.5;
/** s without the server's word that you dance: it didn't let you */
const WAITS = 1.5;
/** s a walking key is down before it ends the dance; s the keys are told */
const WALK = 0.12;
const TELL = 10;
/** Bars your dance is ahead in its loop: beside the guests' (world/partyMoves.ts) */
const AHEAD = 2;
/** s after a guest set out for you that you turn to them */
const COMES = 1.2;
/** rad your own body may be turned from where you look, out of your own eyes */
const NECK = 1;
/** How far your eyes go along with your dancing head: to the sides, up and down; and m at most */
const EYES = [0.85, 0.4] as const;
const FAR = 0.35;
/** m somebody who dances may be drawn from their place */
const NEAR = 1.5;
const HEAD = BODY.indexOf('Head');
const CLAPPERS = ['applaudA', 'applaudB', 'applaudC'] as const;

/** Where one dances. */
export interface Ballroom {
  id: string;
  /** Whether there is dancing; the floor's own rules when you are alone; when the music began (s), null: it doesn't play; somebody will dance soon */
  readonly on: boolean;
  rules: () => DanceFloor;
  readonly since: number | null;
  readonly soon: boolean;
  /** s whoever dances stays for the applause */
  hold: number;
  open: (x: number, z: number, edge: number) => boolean;
  /** How high the floor is there */
  up: (x: number, z: number) => number;
  /** Alone: what the server would have said, for the guests */
  hear: (m: { at: string; s: unknown }) => void;
}
const HALL: Ballroom = {
  id: FLOOR.id, hold: HOLD / 1000, open: onFloor, up: () => FLOOR.floor, rules: () => new DanceFloor(partyPeople.clock), hear: (m) => partyPeople.hear(m, false),
  get on() { return partyPeople.clock.on; },
  get since() { return partyPeople.since; },
  get soon() { return partyPeople.on || partyPeople.soon; },
};
/** The church's (toys/churchParty.ts says how it stands there: `now`). */
export const CHURCH: Ballroom & { now: { on: boolean; since: number | null } } = {
  id: CHURCH_FLOOR.id, hold: 0.25, open: (x, z) => CHURCH_FLOOR.free(x, z), up: CHURCH_FLOOR.up, rules: () => new DanceFloor(CHURCH.now, CHURCH_FLOOR.free), hear: () => {},
  now: churchNow,
  get on() { return churchNow.on; },
  get since() { return churchNow.since; },
  get soon() { return churchNow.on; },
};

const secs = (): number => performance.now() / 1000;
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Somebody who dances: you, or another player. */
interface Dancer {
  d: number;
  x: number;
  z: number;
  /** Where the guest stands who came to them, and how long ago that one set out (s) */
  to: readonly [number, number] | null;
  met: number;
  /** s since the band stopped: they applaud; -1: it plays */
  over: number;
  steps: Steps;
  /** What `steps` was given */
  has: string;
  at: AtPlay;
}

export class DanceSpot implements Table {
  on = false;
  mine: AtPlay | null = null;
  readonly film: Film = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 60, w: 0, stays: true };
  private readonly who = new Map<string, Dancer>();
  private dances: Dances | null = null;
  private asked = false;
  private readonly body = new Body();
  /** When the band began, also just after it stopped (s) */
  private begun = 0;
  /** Alone: the floor's own rules, here */
  private floor: DanceFloor | null = null;
  private name = '';
  private d = 0;
  private yaw = 0;
  private face = 0;
  /** s since you asked; the server has you; what it still has to hear, and when it may */
  private since = 0;
  private known = false;
  private wish = -1;
  private nextAt = 0;
  /** The walking keys were let go of since you began; s one is down */
  private stood = false;
  private walks = 0;
  private idle = 0;
  private told = 0;
  /** How far your head is from where it is standing still, in your figure; and your eyes with it, in the world (m) */
  private readonly head = [0, 0, 0];
  private readonly eye = [0, 0, 0];

  constructor(private readonly deps: PlayDeps, private readonly hall: Ballroom = HALL) {}

  ready(): void {}

  get shut(): boolean {
    return !this.hall.on || !this.dances;
  }

  offer(): 'play' | 'full' {
    return this.who.size >= DANCERS ? 'full' : 'play';
  }

  // ---- You ------------------------------------------------------------------------------------------------------

  join(p: { x: number; z: number; yaw: number }): void {
    this.name = this.deps.me() || 'you';
    this.on = true;
    this.yaw = this.face = p.yaw;
    this.since = this.idle = this.walks = this.nextAt = 0;
    this.known = this.stood = false;
    this.wish = -1;
    this.floor = this.deps.together() ? null : this.hall.rules();
    this.mine = this.dancer(this.name, this.d, p.x, p.z).at;
    if (this.floor) {
      if (this.floor.join(this.name, this.d, p, performance.now())) this.say();
      else this.leave();
    } else this.deps.send({ t: 'toy', at: this.hall.id, do: 'join', d: this.d });
  }

  leave(): void {
    if (!this.on) return;
    this.on = false;
    this.mine = null;
    this.who.delete(this.name);
    if (this.floor) {
      this.floor.leave(this.name);
      this.say();
      this.floor = null;
    } else if (this.hall.on) this.deps.send({ t: 'toy', at: this.hall.id, do: 'leave' });
  }

  /** Alone: what the server would have said. */
  private say(): void {
    const m = { at: this.hall.id, s: this.floor!.state() };
    this.hall.hear(m);
    this.list(m.s.p);
  }

  step(p: Rider, dt: number, input: ToyInput): Held {
    const q = this.who.get(this.name), over = !this.hall.on;
    this.idle = 0;
    this.since += dt;
    this.keys(dt, input, over);
    // Not let in, together no more, or the applause is over: you are free again.
    if (!q || (!this.floor && !over && !this.known && this.since > WAITS) || !this.floor !== this.deps.together() || q.over > this.hall.hold) this.leave();

    // To whoever came to dance with you; out of your own eyes never far from where you look.
    const eyes = this.deps.eyes?.() ?? false, sway = Math.min(1, this.deps.sway?.() ?? 1);
    let want = q?.to && q.met > COMES ? Math.atan2(p.x - q.to[0], p.z - q.to[1]) : this.yaw;
    if (eyes) want = p.yaw - Math.max(-NECK, Math.min(NECK, turnTo(want, p.yaw)));
    this.face += turnTo(this.face, want) * (1 - Math.exp(-dt * 3.5));
    if (q) (q.at.yaw = this.face), (q.at.hidden = eyes ? 'head' : false);

    // Your eyes go along with your head, which isn't drawn to you, so your shoulders stay under them.
    const own = this.on && eyes ? sway : 0, [hx, hy, hz] = this.head, [s, c] = [Math.sin(this.face), Math.cos(this.face)];
    let [ex, ez] = [(-c * hx - s * hz) * EYES[0] * own, (s * hx - c * hz) * EYES[0] * own];
    const most = FAR / Math.max(FAR, Math.hypot(ex, ez));
    if (this.hall.open(p.x + ex * most, p.z + ez * most, 0.12)) (ex *= most), (ez *= most);
    else ex = ez = 0;
    const k = 1 - Math.exp(-dt * 14);
    [ex, Math.max(-0.2, Math.min(0.15, hy)) * EYES[1] * own, ez].forEach((v, i) => (this.eye[i] += (v - this.eye[i]) * k));
    return {
      x: p.x, z: p.z, feet: p.feet + (this.hall.up(p.x, p.z) - p.feet) * (1 - Math.exp(-dt * 9)), vx: 0, vy: 0, vz: 0,
      eye: [this.eye[0], 1.65 + this.eye[1], this.eye[2]], mat: 'pave', upright: true, done: !this.on,
    };
  }

  private keys(dt: number, input: ToyInput, over: boolean): void {
    const go = Math.hypot(input.moveX, input.moveY);
    if (go < 0.2) this.stood = true;
    this.walks = this.stood && go > 0.5 ? this.walks + dt : 0;
    if (this.walks > WALK) return this.leave();
    if (over) return;
    let d = input.jumpPressed ? (this.d + 1) % DANCES : this.d;
    for (let n = 1; n <= DANCES; n++) if (input.digitsPressed & (1 << n)) d = n - 1;
    const q = this.who.get(this.name);
    if (d !== this.d && q) this.d = q.d = this.wish = d;
    // The others hear of the last one you chose, not of each on the way there.
    this.nextAt -= dt;
    if (this.wish < 0 || this.nextAt > 0 || (!this.floor && !this.known)) return;
    this.nextAt = PACE;
    if (!this.floor) this.deps.send({ t: 'toy', at: this.hall.id, do: 'dance', d: this.wish });
    else if (this.floor.dance(this.name, this.wish, performance.now())) this.say();
    this.wish = -1;
  }

  line(control: Control): string {
    if (this.told > TELL || !this.hall.on) return '';
    return toyLine(control === 'kbm' ? 'dance.how.kbm' : 'dance.how', null, control);
  }

  // ---- Who dances -----------------------------------------------------------------------------------------------

  private dancer(name: string, d: number, x: number, z: number): Dancer {
    let q = this.who.get(name);
    if (!q) {
      const at: AtPlay = { yaw: 0, hands: [null, null], lean: [0, 0], twist: 0, feet: null };
      const made: Dancer = { d, x, z, to: null, met: 0, over: -1, steps: new Steps(), has: '', at };
      at.body = (figure, w) => this.lay(made, figure, w);
      this.who.set(name, (q = made));
    }
    return Object.assign(q, { d, x, z });
  }

  hear(m: Record<string, unknown>): void {
    const s = m.s as { p?: unknown } | null | undefined;
    if (!this.floor && Array.isArray(s?.p)) this.list(s.p);
  }

  /** The list of who dances (shared/danceFloor.mjs state). */
  private list(p: unknown[]): void {
    // The band stopped: whoever danced applauds first.
    if (!p.length && !this.hall.on) return;
    const here = new Set<string>();
    for (const e of p.slice(0, DANCERS)) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !e.slice(1).every(Number.isFinite) || !YOURS[e[1]]) continue;
      const [name, d, x, z, , , guest, gx, gz] = e as [string, ...number[]], mine = this.on && name === this.name;
      here.add(name);
      if (mine) this.known = true;
      const q = this.dancer(name, mine ? this.d : d, x / 100, z / 100);
      q.over = -1;
      const to = guest >= 0 ? ([gx / 100, gz / 100] as const) : null;
      if (!to || !q.to || Math.hypot(to[0] - q.to[0], to[1] - q.to[1]) > 0.05) q.met = 0;
      q.to = to;
    }
    for (const name of [...this.who.keys()]) {
      if (here.has(name)) continue;
      if (this.on && name === this.name) {
        if (this.known) this.leave();
      } else this.who.delete(name);
    }
  }

  other(name: string, x: number, z: number, y: number): AtPlay | null {
    const q = this.who.get(name);
    if (!q || (this.on && name === this.name) || Math.hypot(x - q.x, z - q.z) > NEAR || Math.abs(y - this.hall.up(x, z)) > 1) return null;
    return q.at;
  }

  /** Their dance on their figure. */
  private lay(q: Dancer, figure: THREE.Object3D, w: number): void {
    const f = this.dances && q.steps.act && frameOf(figure);
    if (!f) return;
    const now = secs(), b = q.steps.fit(this.dances!, f.rig, now - this.begun, now, this.body);
    f.lay(b, w);
    if (q.at === this.mine) for (let i = 0; i < 3; i++) this.head[i] = b.at[HEAD * 3 + i] - f.rig.rest[HEAD * 3 + i];
  }

  /** What `q` does now: their dance, or applause. */
  private move(name: string, q: Dancer): void {
    const dances = this.dances!, has = q.over >= 0 ? 'thanks' : String(q.d);
    if (q.has === has) return;
    q.has = has;
    const [clip, claps] = YOURS[q.d], bar = dances.bar * dances.per, luck = lot([...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7), 5);
    q.steps.to(
      q.over >= 0
        ? { clip: dances.clip(CLAPPERS[Math.floor(luck * 2.999)]), flip: false, by: 'time', part: 0, from: luck * 20, at: secs(), rate: 0.94 + luck * 0.12, hands: null }
        : { clip: dances.clip(clip), flip: false, by: 'beat', part: 0, from: AHEAD * bar, at: secs(), rate: 1, hands: claps ? dances.clip('clapA') : null },
      !!q.steps.act,
    );
  }

  update(dt: number): void {
    if (!this.asked && this.hall.soon) {
      this.asked = true;
      Dances.load().then((d) => (this.dances = d), () => (this.asked = false));
    }
    this.begun = this.hall.since ?? this.begun;
    if (this.on) {
      this.told += dt;
      if ((this.idle += dt) > 0.4) this.leave(); // put elsewhere
    }
    if (this.floor?.step(performance.now()) && this.hall.on) this.say();
    const eyes = this.on && (this.deps.eyes?.() ?? false) && (this.deps.sway?.() ?? 1) > 0;
    this.film.w = Math.max(0, Math.min(1, this.film.w + (eyes ? dt : -dt) / 0.25));
    if (!this.dances) return;
    for (const [name, q] of this.who) {
      q.met += dt;
      if (!this.hall.on) q.over = Math.max(0, q.over) + dt;
      this.move(name, q);
      q.steps.step(dt, q.over >= 0 ? INTO : NEXT);
      if (q.over > this.hall.hold + 0.3 && !(this.on && name === this.name)) this.who.delete(name);
    }
  }

  quiet(): void {
    this.leave();
    this.who.clear();
  }

  dispose(): void {
    this.leave();
    this.who.clear();
  }
}
