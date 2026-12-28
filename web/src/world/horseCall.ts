import * as THREE from 'three';
import HORSES from '../../shared/horses.json';
import { bayOf, CALL, PILLION, callPos, callRun, callTime, pillionOff, type HorseCallRun } from '../../shared/horseCall.mjs';
import { sound } from '../sound';
import type { World } from './collision';
import type { Horses } from './horses';

/**
 * Whistle for a horse, and ride two on one (Yoshi: "Call your horse" and "Ride together").
 *
 * The whistle (H, the D-pad's left, or Use held with nothing to use): the nearest horse within CALL.range that nobody
 * rides or called runs to you, as Red Dead's horse does: it speeds up, comes at a canter and slows to a stop two metres
 * short of you, then waits for you a minute. It runs a straight line on the shared clock (shared/horseCall.mjs), as the
 * herd walks its meadow paths, so every page has it in the same place without anything sent while it runs. Playing
 * alone the page picks the horse; together the server does (server/horseRide.mjs) and tells every page the call.
 *
 * Behind the rider: Use by a horse someone else rides at a walk puts you on its back behind them, as a car's passenger
 * seat (the server decides; src/carSeat.ts waits for its word). You look round, the horse takes you; nothing is shot or
 * taken from there, as from a car's passenger seat. When the rider gets off, you get off too.
 */
export class HorseCall {
  /** The horse you sit on behind its rider, or -1 */
  behind = -1;
  private calls = new Map<number, HorseCallRun>();
  private look = { yaw: 0, pitch: 0 };
  private held = 0; // s the Use button has been held with nothing to use
  private nextWhistle = 0; // performance.now() ms

  constructor(private horses: Horses, private world: World, private me: () => string) {
    horses.called = (i, ms) => {
      const c = this.calls.get(i);
      if (!c || ms >= c.until) return null;
      return callPos(c, ms);
    };
    horses.mayMount = (i) => {
      const c = this.calls.get(i);
      return !c || c.by === this.me() || this.horses.sharedMs() >= c.until;
    };
  }

  /** A horse as the server sends it (a 'horse' message, the welcome's list): its call, if it has one. */
  heard(h: { i: number; call?: unknown; rider?: string | null }): void {
    const c = h.call as Partial<HorseCallRun> | null | undefined;
    const ok = !!c && typeof c === 'object' && [c.x0, c.z0, c.x1, c.z1, c.at, c.until, c.yaw ?? 0, c.out ?? 0].every((v) => typeof v === 'number' && Number.isFinite(v)) && typeof c.by === 'string';
    if (ok && !h.rider) this.calls.set(h.i, c as HorseCallRun);
    else this.calls.delete(h.i);
  }

  /** Back to no calls (playing alone again, a new welcome). */
  forget(): void {
    this.calls.clear();
  }

  /**
   * Whistle, from (x, y, z). `together`: the server picks the horse ('server': main.ts sends 'whistle'); alone the page
   * does, and says whether one comes (false: none in earshot, main.ts says so). Too soon after the last: 'wait', nothing.
   */
  whistle(x: number, y: number, z: number, together: boolean): boolean | 'server' | 'wait' {
    const now = performance.now();
    if (now < this.nextWhistle) return 'wait';
    this.nextWhistle = now + CALL.everyMs;
    whistleSound(x, y, z);
    if (together) return 'server';
    const ms = this.horses.sharedMs();
    let best = -1;
    let bestD = CALL.range;
    for (let i = 0; ; i++) {
      const b = this.horses.body(i);
      if (!b) break;
      if (b.state.rider || i === this.horses.mounted) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= bestD) [best, bestD] = [i, d];
    }
    if (best < 0) return false;
    const b = this.horses.body(best)!;
    const call: HorseCallRun = { by: this.me(), ...callRun(b, x, z, bayOf(HORSES.herd[best])), at: ms, until: 0 };
    call.until = ms + callTime(call) + CALL.waitMs;
    this.calls.set(best, call);
    this.horses.setAll([{ ...b.state, i: best, x: call.x1, z: call.z1, yaw: callPos(call, call.until).heading, speed: 0, jump: 0, parked: true, rider: null }], this.me());
    return true;
  }

  /** Someone near whistled (the server's 'whistle'): heard from where they stand. */
  hear(x: number, y: number, z: number): void {
    if ([x, y, z].every(Number.isFinite)) whistleSound(x, y, z);
  }

  /** Use held `dt` more with nothing to use on foot (`idle`): true once, when it has been held long enough to whistle. */
  holdUse(dt: number, held: boolean, idle: boolean): boolean {
    this.held = held && idle ? this.held + dt : 0;
    if (this.held < 0.7) return false;
    this.held = -Infinity; // once per hold
    return true;
  }

  /** You sit behind the rider of horse i (the server said so). */
  sit(i: number): void {
    this.behind = i;
    this.look = { yaw: 0, pitch: 0 };
  }

  /** You get off from behind: where you stand (by the horse's right hindquarter, else its left, else behind it), or null. */
  off(): { x: number; y: number; z: number; yaw: number } | null {
    const b = this.horses.body(this.behind);
    this.behind = -1;
    if (!b) return null;
    const spot = pillionOff(b.x, b.z, b.yaw).find((s) => this.world.boxFree(s.x, s.z, 0, 0.3, 0.3, b.y + 0.5, b.y + 1.8, '')) ?? { x: b.x, z: b.z };
    return { ...spot, y: b.y, yaw: b.yaw };
  }

  /** The view from behind the rider: on the horse's back, rising and falling with it; `turn` and `tilt` (rad) look round. */
  view(camera: THREE.PerspectiveCamera, turn: number, tilt: number): { x: number; y: number; z: number } | null {
    const b = this.horses.body(this.behind);
    if (!b) return null;
    this.look.yaw = Math.max(-2.6, Math.min(2.6, this.look.yaw - turn));
    this.look.pitch = Math.max(-1.2, Math.min(1.2, this.look.pitch + tilt));
    const back = PILLION.z - 0.05;
    const y = b.y + b.jump + 1.64 + PILLION.dy + 0.82 + b.bounce * 0.9;
    camera.position.set(b.x + Math.sin(b.yaw) * back, y, b.z + Math.cos(b.yaw) * back);
    camera.rotation.set(this.look.pitch - b.rock * 0.6, b.yaw + Math.PI + this.look.yaw, -b.lean * 0.6, 'YXZ');
    return { x: b.x, y: b.y, z: b.z };
  }

  /** Your state behind the rider (main.ts sends it): the horse's place, your own look; the server pins it there anyway. */
  state(yaw: number, pitch: number): Record<string, number | boolean> | null {
    const b = this.horses.body(this.behind);
    if (!b) return null;
    const cm = (v: number) => Math.round(v * 100) / 100;
    return { x: cm(b.x), y: cm(b.y + b.jump + 1.64), z: cm(b.z), yaw: Math.round(yaw * 1000) / 1000, pitch: Math.round(pitch * 1000) / 1000, flying: false, c: true };
  }
}

/**
 * A rider's whistle, made in code: two notes through the lips, a rising "fwee" and a longer "fweet" that falls away at
 * its end, with a little breath and a tremble. Heard far (its reference distance is a horse's 4 m times three).
 */
function whistleSound(x: number, y: number, z: number): void {
  const ctx = sound.context();
  const dest = sound.at(x, y + 1.6, z, 12);
  if (!ctx || !dest) return;
  const t0 = ctx.currentTime;
  const out = ctx.createGain();
  out.gain.value = 0.32;
  out.connect(dest);
  const note = (at: number, len: number, from: number, peak: number, to: number) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(from, t0 + at);
    o.frequency.exponentialRampToValueAtTime(peak, t0 + at + len * 0.35);
    o.frequency.exponentialRampToValueAtTime(to, t0 + at + len);
    const lfo = ctx.createOscillator(); // the lips' tremble
    lfo.frequency.value = 6.5;
    const depth = ctx.createGain();
    depth.gain.value = 18;
    lfo.connect(depth).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0 + at);
    g.gain.exponentialRampToValueAtTime(1, t0 + at + 0.04);
    g.gain.setValueAtTime(1, t0 + at + len * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
    o.connect(g).connect(out);
    o.start(t0 + at);
    lfo.start(t0 + at);
    o.stop(t0 + at + len + 0.02);
    lfo.stop(t0 + at + len + 0.02);
  };
  note(0, 0.22, 1300, 2300, 2100);
  note(0.3, 0.55, 1500, 2700, 1700);
  // Breath under the notes: a little band of noise.
  const len = 0.9;
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * len), ctx.sampleRate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.06 * Math.sin((Math.PI * i) / d.length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 2200;
  f.Q.value = 2;
  src.connect(f).connect(out);
  src.start(t0);
}
