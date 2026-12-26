import * as THREE from 'three';
import { PARTY_MS, PULL_MS, type Party } from '../../shared/party.mjs';
import type { SwitchPlace } from '../../shared/toyPlaces.mjs';
import type { AtPlay, Held, PlayHand, Rider } from './held';
import type { Film, PlayDeps, Table } from './play';

/**
 * A lever that starts a party and ends it: the one by the stage of the Sparrenhof's hall (toys/party.ts) and the one behind
 * the altar (toys/churchParty.ts). Here is what they share: you walk up to it, your hand takes it over, and whoever is near
 * sees that; alone the page keeps the party's rules itself, together the server does (server/toyTables.mjs) and a page only
 * says "on" or "off" to it. What the party is, each of the two says for itself.
 */

/** How one gets at a lever: on its own plan (x to the right, y up, z out of what it is on, m). */
export interface Lever {
  /** Where one stands to pull it */
  stand: readonly [number, number];
  /** m your own eyes lean over to it, how high they are (1.65: upright), and where they look (rad off its middle, rad down) */
  fore: number;
  high: number;
  look: readonly [number, number];
  /** Where they look once it is over (rad down), as the hand comes back: `look`'s, if not said */
  after?: number;
  /** Where the elbow points: down and behind you; the fingers round the knob */
  elbow: readonly [number, number, number];
  curl: PlayHand['curl'];
  /** Where its end is, `k` over (0 off, 1 on) */
  knobAt: (k: number, out: THREE.Vector3) => THREE.Vector3;
  /** m the shoulders come to it with the hand, and the way the fingers point (up) as it is off, and what the lever takes off that */
  lean: number;
  up: readonly [number, number];
  /** m from which nothing is said of it any more (server/toyTables.mjs) */
  gone: number;
}

/** How fast one goes there (m/s) */
const PACE = 2.2;
/** s the hand is on its way to the lever, pulls it over, lets it go again; at most s on the way to it */
const REACH = 0.3;
const PULL = 0.24;
const BACK = 0.34;
const WAIT = 0.5;
export const secs = (): number => performance.now() / 1000;
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Somebody at the lever: s since the hand set out, and which way it goes. */
interface Pull {
  t: number;
  on: boolean;
  over: boolean;
}

export abstract class PartyLever<R extends Party> implements Table {
  on = false;
  mine: AtPlay | null = null;
  readonly film: Film = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 60, w: 0, stays: true };
  protected local = true;
  /** When it began (s, the page's clock); null: it isn't on */
  protected since: number | null = null;
  /** Pulled last (s): the server doesn't listen for a while after */
  protected pulled = -9;
  /** You: on the way there, then at it */
  private me: Pull | null = null;
  private walks = 0;
  private fore = 0;
  private idle = 0;
  /** The others at it, by name */
  private readonly others = new Map<string, Pull>();
  private readonly poses = new Map<string, AtPlay>();

  /** The lever: how far it is over (0 to 1) */
  protected lever = 0;
  /** On the lever's own plan */
  protected readonly root = new THREE.Group();

  constructor(protected readonly b: SwitchPlace, protected readonly deps: PlayDeps, protected readonly rules: R, private readonly how: Lever) {
    this.root.position.set(b.x, b.y, b.z);
    this.root.rotation.y = b.yaw;
    this.root.visible = false;
    this.root.updateMatrixWorld(true);
  }

  abstract ready(): void;
  abstract update(dt: number, camera: THREE.Vector3): void;
  abstract dispose(): void;
  /** On since `ms` ago, or off (-1); `s`: all the server says of it. */
  protected abstract set(ms: number, s?: Record<string, unknown>): void;
  /** The lever's own sound, as it comes over. */
  protected abstract clack(on: boolean): void;

  /** s since the party began; null: it isn't on. */
  protected get t(): number | null {
    return this.since === null ? null : secs() - this.since;
  }

  offer(): 'play' | 'join' | 'full' {
    return this.since === null ? 'play' : 'join';
  }

  get shut(): boolean {
    return secs() - this.pulled < PULL_MS / 1000;
  }

  line(): string {
    return '';
  }

  // ---- You pull it ----------------------------------------------------------------------------------------------

  join(): void {
    this.on = true;
    this.walks = this.idle = this.fore = 0;
    this.me = { t: -1, on: this.since === null, over: false };
  }

  leave(): void {
    this.on = false;
    this.mine = null;
    this.film.w = 0;
  }

  step(p: Rider, dt: number): Held {
    const { b, me, how } = this;
    this.idle = 0;
    this.walks += dt;
    _v.set(how.stand[0], 0, how.stand[1]).applyMatrix4(this.root.matrixWorld);
    const [dx, dz] = [_v.x - p.x, _v.z - p.z];
    const far = Math.hypot(dx, dz), go = far > 1e-4 ? Math.min(far, Math.min(PACE, 0.25 + far * 6) * dt) / far : 0;
    if (me) {
      if (me.t < 0 && (far < 0.14 || this.walks > WAIT)) me.t = 0;
      else if (me.t >= 0) me.t += dt;
      if (me.t >= REACH + PULL && !me.over) this.over(me);
      if (me.t >= REACH + PULL + BACK) this.on = false;
      this.mine = this.on ? this.figure('', me, p.x, p.z) : null;
    }
    // Out of your own eyes you see your arm go there, and look at it.
    const eyes = !!this.deps.eyes?.();
    this.film.w = this.on ? 1 : 0;
    if (this.mine) this.mine.hidden = eyes && 'head';
    const k = eyes ? 1 - Math.exp(-dt * 7) : 0;
    // (a little forward: not into your own collar)
    this.fore += ((eyes && this.on ? how.fore : 0) - this.fore) * (1 - Math.exp(-dt * 11));
    return {
      x: p.x + dx * go, z: p.z + dz * go, feet: p.feet + (b.floor - p.feet) * (1 - Math.exp(-dt * 9)), vx: dt > 0 ? (dx * go) / dt : 0, vy: 0, vz: dt > 0 ? (dz * go) / dt : 0,
      eye: [-Math.sin(p.yaw) * this.fore, 1.65 + (how.high - 1.65) * (how.fore ? this.fore / how.fore : 0), -Math.cos(p.yaw) * this.fore], mat: 'pave', turn: turnTo(p.yaw, b.yaw + how.look[0]) * k, nod: ((me?.over ? how.after ?? how.look[1] : how.look[1]) - p.pitch) * k, upright: true, done: !this.on,
    };
  }

  /** The lever is over: yours says so. */
  private over(me: Pull): void {
    me.over = true;
    this.pulled = secs();
    this.clack(me.on);
    if (this.local) {
      if (this.rules.pull(me.on, performance.now())) this.set(me.on ? 0 : -1);
    } else this.deps.send({ t: 'toy', at: this.b.id, do: 'party', on: me.on ? 1 : 0 });
  }

  // ---- What it is -----------------------------------------------------------------------------------------------

  hear(m: Record<string, unknown>): void {
    if (!this.deps.together()) return;
    this.local = false;
    const s = m.s as Record<string, unknown> | null | undefined;
    const ms = typeof s?.ms === 'number' && Number.isFinite(s.ms) ? Math.min(PARTY_MS, s.ms) : null;
    if (ms === null) return;
    const e = m.e;
    if (Array.isArray(e) && typeof e[0] === 'string') {
      this.pulled = secs();
      if (e[0] !== this.deps.me() && this.others.size < 8) this.others.set(e[0], { t: 0, on: ms >= 0, over: false });
    }
    this.set(ms, s!);
  }

  quiet(): void {
    this.rules.stop(performance.now());
    this.set(-1);
  }

  // ---- Figures --------------------------------------------------------------------------------------------------

  /** Whoever pulls the lever, standing at (x, z): the right hand goes to its knob, takes it over and lets it go. */
  private figure(who: string, p: Pull, x: number, z: number): AtPlay {
    const { how } = this;
    let pose = this.poses.get(who);
    if (!pose) {
      const hand: PlayHand = { w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: how.curl };
      this.poses.set(who, (pose = { yaw: this.b.yaw, hands: [null, hand], lean: [0, 0], twist: 0, feet: null }));
    }
    const m = this.root.matrixWorld, hand = pose.hands[1]!;
    const w = smooth(p.t / REACH) * (1 - smooth((p.t - REACH - PULL) / BACK));
    const k = this.at(p);
    how.knobAt(k, hand.at).applyMatrix4(m);
    // The palm on the knob, the fingers over it to the wall: from below when it is up, straight on when it is down.
    const up = how.up[0] * (1 - k) + how.up[1];
    hand.along.set(-0.1, up, -1).normalize().transformDirection(m);
    hand.palm.set(-0.15, -1, -up).normalize().transformDirection(m);
    hand.elbow.set(...how.elbow).applyMatrix4(m);
    hand.w = w;
    // To the wall as the hand goes there, and down with the lever.
    const lean = how.lean * w + (p.on ? 0.05 : -0.02) * bump((p.t - REACH) / PULL);
    _v.set(0, 0, -1).transformDirection(m);
    pose.lean = [_v.x * lean, _v.z * lean];
    pose.twist = 0.16 * w;
    pose.yaw = p.t < 0 ? Math.atan2(x - this.b.x, z - this.b.z) : this.b.yaw;
    return pose;
  }

  /** How far over the lever is in that pull. */
  private at(p: Pull): number {
    const k = smooth((p.t - REACH) / PULL);
    return p.on ? k : 1 - k;
  }

  other(name: string, x: number, z: number, y: number, _yaw: number, _dt: number): AtPlay | null {
    const p = this.others.get(name);
    if (!p || Math.hypot(x - this.b.x, z - this.b.z) > 1.8 || Math.abs(y - this.b.floor) > 1) return null;
    return this.figure(name, p, x, z);
  }

  // ---- A frame --------------------------------------------------------------------------------------------------

  /** Who keeps the rules, and whether it is over; then the lever: it goes with whoever's hand is on it, else where the party has it. */
  protected turns(dt: number, now: number, far: number): void {
    const { deps } = this;
    if (this.local === deps.together()) {
      // Alone now, or together: what was on there isn't here.
      this.quiet();
      this.local = !deps.together();
    }
    if (this.on && (this.idle += dt) > 0.4) this.leave(); // put elsewhere
    if (this.local) {
      if (this.rules.step(performance.now())) this.set(this.rules.state().ms, this.rules.state());
    } else if (this.since !== null && (far > this.how.gone || now - this.since > PARTY_MS / 1000 + 2)) this.set(-1); // nothing is said of it here any more
    let hand: Pull | null = this.on && this.me && this.me.t >= 0 ? this.me : null;
    for (const [name, p] of this.others) {
      p.t += dt;
      if (p.t >= REACH + PULL && !p.over) {
        p.over = true;
        this.clack(p.on);
      }
      if (p.t >= REACH + PULL + BACK) {
        this.others.delete(name);
        this.poses.delete(name);
      } else hand ??= p;
    }
    const to = this.since !== null ? 1 : 0;
    if (hand && hand.t < REACH + PULL) {
      if (hand.t > REACH) this.lever = this.at(hand);
    } else if (this.lever !== to && now - this.pulled > 0.6) {
      this.lever = to > this.lever ? Math.min(to, this.lever + dt / 0.12) : Math.max(to, this.lever - dt / 0.12);
      if (this.lever === to) this.clack(!!to);
    }
  }
}

export const smooth = (x: number): number => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
const bump = (x: number): number => Math.sin(Math.PI * Math.max(0, Math.min(1, x)));
const _v = new THREE.Vector3();
