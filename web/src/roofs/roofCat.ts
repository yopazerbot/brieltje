import * as THREE from 'three';
import { sound } from '../sound';
import { noiseOf } from '../toys/tones';
import type { AtPlay, Held, PlayHand } from '../toys/held';
import { Cats } from '../world/cats';
import type { World } from '../world/collision';

/**
 * The cat on the ridge across the street from the church: it walks up and down up there, sits down, washes and looks out
 * over the square, on the shared clock as the garden's cats do (world/cats.ts), so whoever is up there sees the same one.
 * It is no target of any shot. Go up to it and you can stroke it: you crouch beside it, it sits down and purrs.
 */

/** Its ridge: the end it is counted from, its way and its height, and where on it the cat stops (m) */
const RIDGE = { x: 521.36, z: -785.15, way: [0.9648, 0.263], y: 14.42 } as const;
const STOPS = [1.4, 1.65, 4.9, 5.15, 8.7, 8.95, 5.8];
const WALK = { respawnSeconds: 15, speed: 0.5, pause: 4, cats: [STOPS.map((s) => [RIDGE.x + RIDGE.way[0] * s, RIDGE.z + RIDGE.way[1] * s])] };
/** m: from how far you may stroke it, how far beside it you crouch; s it takes; s a hand takes once down its back */
const STROKE = { reach: 1.25, beside: 0.6, time: 3, pass: 1.05 };
/** m from the eye it is drawn to */
const SEEN = 90;

const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** A purr of `long` s: a low rattle, louder breathing out than in. */
function purr(at: THREE.Vector3, long: number): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y + 0.2, at.z, 1.5);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const n = ctx.createBufferSource();
  n.buffer = noiseOf(ctx);
  n.loop = true;
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 230;
  low.Q.value = 1.2;
  // The rattle: some 25 beats a second.
  const beat = ctx.createGain();
  beat.gain.value = 0.5;
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = 25;
  const deep = ctx.createGain();
  deep.gain.value = 0.5;
  o.connect(deep).connect(beat.gain);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  for (let s = 0, out = true; s < long; s += 0.62, out = !out) {
    g.gain.linearRampToValueAtTime(out ? 1.1 : 0.6, t + s + 0.2);
    g.gain.linearRampToValueAtTime(out ? 0.9 : 0.45, t + s + 0.5);
  }
  g.gain.linearRampToValueAtTime(0.0001, t + long + 0.4);
  n.connect(low).connect(beat).connect(g).connect(dest);
  n.start(t, Math.random());
  o.start(t);
  n.stop(t + long + 0.45);
  o.stop(t + long + 0.45);
}

export class RoofCat {
  readonly cats: Cats;
  /** How you crouch beside it, for your figure; null off it */
  pose: AtPlay | null = null;
  private k = 0; // s you are at it
  private from = { x: 0, y: 0, z: 0 };
  /** From the cat to you */
  private side = { x: 0, z: 0 };
  private readonly hand: PlayHand = { w: 1, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(0, -1, 0), elbow: new THREE.Vector3(), curl: [0.15, 0.15, 0.15, 0.2, 0.2] };

  constructor(private readonly world: World) {
    this.cats = new Cats((x, z) => world.groundAt(x, z, RIDGE.y + 0.5, 0).y, WALK, 0, true);
  }

  /** Whether you, on your feet up there, are near enough to stroke it. */
  near(p: { x: number; z: number; feet: number }): boolean {
    const c = this.cats.at(0);
    return !!c && Math.abs(c.at.y - p.feet) < 1.2 && Math.hypot(c.at.x - p.x, c.at.z - p.z) < STROKE.reach;
  }

  start(p: { x: number; z: number; feet: number }): boolean {
    const c = this.cats.at(0);
    if (!c || !this.near(p)) return false;
    this.cats.stay(0, STROKE.time + 0.2);
    purr(c.at, STROKE.time - 0.3);
    let [x, z] = [p.x - c.at.x, p.z - c.at.z];
    // Beside it, not before its nose: the side of the ridge you stand on.
    const [wx, wz] = RIDGE.way;
    const along = x * wx + z * wz;
    const across = x * -wz + z * wx;
    const s = (across < 0 ? -1 : 1) * Math.max(Math.abs(across), 1.2 * Math.abs(along), 0.2);
    [x, z] = [wx * along - wz * s, wz * along + wx * s];
    const n = Math.hypot(x, z);
    this.side = { x: x / n, z: z / n };
    this.k = 0;
    this.from = { x: p.x, y: p.feet, z: p.z };
    return true;
  }

  /** A frame of you beside it; `done` once you get up. */
  step(dt: number, eyes: boolean): Held {
    this.k += dt;
    const c = this.cats.at(0);
    const { x: sx, z: sz } = this.side;
    const cat = c?.at ?? RIDGE;
    const over = ease(this.k / 0.45);
    const x = this.from.x + (cat.x + sx * STROKE.beside - this.from.x) * over;
    const z = this.from.z + (cat.z + sz * STROKE.beside - this.from.z) * over;
    const feet = this.world.groundAt(x, z, cat.y + 0.4, 0).y;
    const down = ease((this.k - 0.1) / 0.6) * (1 - ease((this.k - STROKE.time + 0.55) / 0.55));
    const held: Held = { x, z, feet, vx: 0, vy: 0, vz: 0, eye: [-sx * 0.22 * down, 1.62 - 0.62 * down, -sz * 0.22 * down], mat: 'roof', upright: true };
    if (!c || this.k >= STROKE.time) {
      this.pose = null;
      held.done = true;
      return held;
    }
    // The hand from its neck down its back, lifted on the way to its neck again.
    const [fx, fz] = [Math.sin(c.yaw), Math.cos(c.yaw)];
    const pass = (this.k / STROKE.pass) % 1;
    const back = pass < 0.72 ? ease(pass / 0.72) : 1 - ease((pass - 0.72) / 0.28);
    const lift = pass < 0.72 ? 0 : 0.06 * Math.sin((Math.PI * (pass - 0.72)) / 0.28);
    const m = 0.13 - 0.26 * back;
    const h = this.hand;
    h.w = down;
    h.at.set(c.at.x + fx * m + sx * 0.03, c.at.y + 0.33 - 0.11 * back + lift, c.at.z + fz * m + sz * 0.03);
    h.along.set(-sx, -0.25, -sz);
    h.palm.set(-sx * 0.2, -1, -sz * 0.2);
    h.elbow.set(x + (cat.x - x) * 0.4 + sz * 0.2, feet + 0.75, z + (cat.z - z) * 0.4 - sx * 0.2);
    const low = Math.max(0, Math.min(1, 1 - (c.at.y - feet) / 0.8));
    this.pose = { yaw: Math.atan2(sx, sz), hands: [null, h], lean: [-sx * 0.55 * down, -sz * 0.55 * down], twist: 0, feet: null, drop: (0.3 + 0.22 * low) * down, level: 0.5, hidden: eyes ? 'head' : undefined };
    return held;
  }

  update(dt: number, eye: THREE.Vector3 | { x: number; y: number; z: number }, night: number, furry: boolean): void {
    this.cats.group.visible = Math.hypot(eye.x - RIDGE.x, eye.z - RIDGE.z) < SEEN;
    if (this.cats.group.visible) this.cats.update(dt, eye as THREE.Vector3, night, furry);
  }
}
