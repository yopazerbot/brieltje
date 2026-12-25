import * as THREE from 'three';
import { HEARTS, Hearts, heal, ofWave, type HeartPlace } from '../shared/hearts.mjs';
import LIST from '../shared/hearts.json';
import { sound } from './sound';
import { BEAT, beatAt, HANGS, HeartsLook } from './world/hearts';
import type { Particles } from './world/particles';

/**
 * The hearts to find (Yoshi, 25 Dec 2026: "there should be some health up hearts across the map to incentivize people to
 * wander around"), on the page: where they hang, what you hear of them, and what the minimap says. Numbers, places and
 * which lie when: shared/hearts.mjs, hearts.json. Together the server lays them and gives them (server/hearts.mjs) and this
 * only shows its word; a page alone does here what the server does there, with the same class.
 */

/** m at which a heart can be heard beating, and at which the minimap shows it */
const HEARD = 12;
const SEEN = 70;
/** Marks on the minimap at most: the nearest */
const MARKS = 3;

/** What it needs of the game (main.ts). */
export interface HeartsEnv {
  particles: Particles;
  low: boolean;
  /** How high the ground is at (x, z), near the height y */
  ground: (x: number, z: number, y: number) => number;
  /** Nobody else is in the game: this page lays them and gives them */
  alone: () => boolean;
  /** What a page alone lays them for: free play, a wave of its Zombies game, nothing yet; null while you explore: they stay as they are, unseen */
  on: () => 'free' | 'none' | { wave: number; inside: (x: number, z: number) => boolean } | null;
  /** You: where your feet are, and the health you have */
  me: () => { x: number; y: number; z: number; hp: number; extra: number };
  /** Where the chest of `name` is, as drawn ('' you); null when they are not to be seen */
  chest: (name: string) => THREE.Vector3 | null;
  /** Yours: your health and what is on top of it now */
  got: (hp: number, extra: number) => void;
}

/** What the server says of them: all that lie, or what changed (`by`: who took those in `off`). */
export type HeartsTold = { up?: number[]; on?: number[]; off?: number[]; by?: string };

export class HeartHunt {
  readonly look: HeartsLook;
  private places = LIST.places as HeartPlace[];
  /** Alone: this page's own (the server's class) */
  private own = new Hearts(this.places);
  private ownFor = '';
  private nextLook = 0;
  /** Together: the server's */
  private told = new Set<number>();
  private lying: ReadonlySet<number> = this.told;
  /** Where along its beat the nearest one was a frame ago */
  private beat = 0;

  constructor(private env: HeartsEnv) {
    this.look = new HeartsLook(this.places, env.particles, env.low, env.ground);
  }

  /** On joining: those that lie (anything else in it is let go). */
  welcome(up: unknown): void {
    this.told = new Set(this.known(up));
    this.show(performance.now(), false);
  }

  /** The server's word while playing; `me`: your name. */
  heard(m: HeartsTold, me: string): void {
    if (m.up) this.told = new Set(this.known(m.up));
    for (const i of this.known(m.off)) {
      if (this.told.delete(i) && typeof m.by === 'string') this.gone(i, m.by === me ? '' : m.by);
    }
    for (const i of this.known(m.on)) this.told.add(i);
    this.show(performance.now(), true);
  }

  private known(list: unknown): number[] {
    return Array.isArray(list) ? list.filter((i): i is number => Number.isInteger(i) && i >= 0 && i < this.places.length) : [];
  }

  private show(now: number, grow: boolean): void {
    this.lying = this.env.alone() ? this.own.lying : this.told;
    this.look.set(this.lying, now, grow);
  }

  /** A frame; `eye`: the camera; `on`: they are to be seen (not while exploring, nor on the start screen); `can`: you could take one (up, on your own feet). */
  update(dt: number, now: number, eye: THREE.Vector3, on: boolean, can: boolean): void {
    if (this.env.alone()) this.play(now, on && can);
    else {
      this.ownFor = '';
      if (this.lying !== this.told) this.show(now, false); // just joined
    }
    this.look.update(dt, now, eye, on);
    if (on) this.listen(now, eye);
  }

  /** Alone: as server/hearts.mjs has it. */
  private play(now: number, can: boolean): void {
    const want = this.env.on();
    if (!want) return;
    const key = typeof want === 'string' ? want : `z${want.wave}`;
    const me = this.env.me();
    if (key !== this.ownFor) {
      this.ownFor = key;
      this.own.clear();
      if (want === 'free') this.own.fill([me]);
      else if (want !== 'none') for (const i of ofWave(this.places, want.wave, want.inside)) this.own.lay(i);
      this.show(now, true);
    }
    const free = want === 'free';
    const i = can ? this.own.touched(me.x, me.y, me.z) : -1;
    const got = i < 0 ? null : heal(me.hp, me.extra, free ? HEARTS.extra : 0);
    if (got && this.own.take(i, now, free)) {
      this.gone(i, '');
      this.env.got(got.hp, got.extra);
      this.show(now, true);
    }
    if (!free || now < this.nextLook) return;
    this.nextLook = now + 1000;
    const { on, off } = this.own.tick(now, [me]);
    if (on.length || off.length) this.show(now, true);
  }

  /** Taken by `name` ('' you): it flies to them, bursts, and two warm notes are heard. */
  private gone(i: number, name: string): void {
    const p = this.places[i];
    this.look.taken(i, () => this.env.chest(name));
    chime(name ? { x: p.x, y: p.y + HANGS, z: p.z } : null);
  }

  /** The nearest one beats, quietly, in time with how it is seen to. */
  private listen(now: number, eye: THREE.Vector3): void {
    let near: HeartPlace | null = null, d = HEARD;
    for (const i of this.lying) {
      const p = this.places[i];
      const m = Math.hypot(p.x - eye.x, p.y + HANGS - eye.y, p.z - eye.z);
      if (m < d) (d = m), (near = p);
    }
    if (!near) return;
    const b = beatAt(near.x, near.z, now / 1000), was = this.beat;
    this.beat = b;
    if (Math.abs(b - was) > 0.2) return; // another one, or it began anew
    const at = { x: near.x, y: near.y + HANGS, z: near.z };
    if (was < FIRST && b >= FIRST) thump(at, 1);
    else if (was < SECOND && b >= SECOND) thump(at, 0.7);
  }

  /** For the minimap, seen from (x, z): the nearest, each with how far it is. */
  marks(x: number, z: number): { x: number; y: number; z: number }[] {
    return [...this.lying].map((i) => this.places[i]).map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) })).filter((q) => q.d < SEEN).sort((a, b) => a.d - b.d).slice(0, MARKS).map(({ p }) => ({ x: p.x, y: p.y, z: p.z }));
  }
}

/** Where along its beat it is heard: as it begins to swell, a little before the glass is at its widest (world/hearts.ts heartBeat). */
const FIRST = 0.1 - 0.05 / BEAT;
const SECOND = 0.31 - 0.05 / BEAT;

/** One beat, from (x, y, z): a soft low push, with enough above it for a laptop's speakers. */
function thump(at: { x: number; y: number; z: number }, loud: number): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y, at.z, 1.6);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  for (const [f0, f1, level, long] of [[74, 46, 0.34, 0.16], [148, 96, 0.13, 0.1]]) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + long * 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level * loud, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + long + 0.02);
  }
}

/** Two warm notes, a fifth apart: yours (`at` null) close by, someone else's from where it hung. */
function chime(at: { x: number; y: number; z: number } | null): void {
  const ctx = sound.context();
  const dest = at ? sound.at(at.x, at.y, at.z, 3) : sound.out();
  if (!ctx || !dest) return;
  const t0 = ctx.currentTime + (at ? 0 : 0.05);
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 2600;
  soft.connect(dest);
  [440, 659.25].forEach((f, i) => {
    const t = t0 + i * 0.13;
    for (const [part, level, long] of [[1, 0.15, 1.1], [2, 0.045, 0.7], [3.01, 0.014, 0.35]]) {
      const o = ctx.createOscillator();
      o.frequency.value = f * part;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + long);
      o.connect(g).connect(soft);
      o.start(t);
      o.stop(t + long + 0.05);
    }
  });
}
