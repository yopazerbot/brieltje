import { sound } from '../sound';

/**
 * The trampolines' and swings' sounds, made in code as the play tower's are (world/playgroundSound.ts): the cloth taking
 * you, the springs singing as it throws you up, the swing's hooks at each end of its way and the air past your ears.
 */

let noise: AudioBuffer | null = null;

function noiseOf(ctx: AudioContext): AudioBuffer {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

type At = { x: number; y: number; z: number } | undefined;
const out = (at: At): AudioNode | null => (at ? sound.at(at.x, at.y, at.z, 3) : sound.out());

/** Feet into the mat at `speed` m/s: a soft low thump and the cloth going taut. */
export function thump(speed: number, at?: At): void {
  const ctx = sound.context();
  const dest = out(at);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const loud = Math.min(1, 0.15 + speed / 7);
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(105, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.16);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.42 * loud, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.22);
  const n = ctx.createBufferSource();
  n.buffer = noiseOf(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.setValueAtTime(700, t);
  band.frequency.exponentialRampToValueAtTime(260, t + 0.14);
  band.Q.value = 0.9;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.22 * loud, t + 0.015);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
  n.connect(band).connect(ng).connect(dest);
  n.start(t, Math.random());
  n.stop(t + 0.2);
}

/** The springs, throwing you up at `speed` m/s: a few steel coils singing upwards, each a little off the other. */
export function springs(speed: number, at?: At): void {
  const ctx = sound.context();
  const dest = out(at);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const loud = Math.min(1, speed / 6.5);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.075 * loud, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
  const high = ctx.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = 180;
  g.connect(high).connect(dest);
  const base = 150 + 26 * speed + Math.random() * 12;
  for (const [k, level] of [[1, 1], [1.51, 0.5], [2.76, 0.32], [4.1, 0.14]] as const) {
    const o = ctx.createOscillator();
    o.type = k === 1 ? 'triangle' : 'sine';
    o.frequency.setValueAtTime(base * k * 0.72, t);
    o.frequency.exponentialRampToValueAtTime(base * k, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(base * k * 0.94, t + 0.34);
    const og = ctx.createGain();
    og.gain.value = level;
    o.connect(og).connect(g);
    o.start(t);
    o.stop(t + 0.36);
  }
}

/** The swing's hooks turning over at the end of its way: a short dry squeak, `loud` 0 to 1. */
export function hooks(loud: number, at?: At): void {
  const ctx = sound.context();
  const dest = out(at);
  if (!ctx || !dest || loud < 0.05) return;
  const t = ctx.currentTime;
  const vary = 0.92 + Math.random() * 0.16;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(610 * vary, t);
  o.frequency.linearRampToValueAtTime(760 * vary, t + 0.07);
  o.frequency.linearRampToValueAtTime(690 * vary, t + 0.16);
  const wobble = ctx.createOscillator(); // iron sticking and slipping on iron
  wobble.frequency.value = 47 * vary;
  const depth = ctx.createGain();
  depth.gain.value = 60;
  wobble.connect(depth).connect(o.frequency);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1900 * vary;
  band.Q.value = 5;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.07 * Math.min(1, loud), t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
  o.connect(band).connect(g).connect(dest);
  for (const n of [o, wobble]) {
    n.start(t);
    n.stop(t + 0.2);
  }
}

/** Clothes, as someone sits down or gets up: a short soft rustle, `loud` 0 to 1. */
export function rustle(loud: number, at?: At): void {
  const ctx = sound.context();
  const dest = out(at);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const n = ctx.createBufferSource();
  n.buffer = noiseOf(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.setValueAtTime(1500, t);
  band.frequency.linearRampToValueAtTime(2300, t + 0.12);
  band.frequency.linearRampToValueAtTime(1300, t + 0.34);
  band.Q.value = 0.7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.035 * loud, t + 0.07);
  g.gain.linearRampToValueAtTime(0.014 * loud, t + 0.17);
  g.gain.linearRampToValueAtTime(0.03 * loud, t + 0.24);
  g.gain.linearRampToValueAtTime(0.0001, t + 0.38);
  n.connect(band).connect(g).connect(dest);
  n.start(t, Math.random());
  n.stop(t + 0.4);
}

/** Wood taking a body's weight: a dull knock and a short creak, `loud` 0 to 1. */
export function creak(loud: number, at?: At): void {
  const ctx = sound.context();
  const dest = out(at);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const k = ctx.createOscillator();
  k.frequency.setValueAtTime(150, t);
  k.frequency.exponentialRampToValueAtTime(82, t + 0.06);
  const kg = ctx.createGain();
  kg.gain.setValueAtTime(0.0001, t);
  kg.gain.exponentialRampToValueAtTime(0.16 * loud, t + 0.008);
  kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  k.connect(kg).connect(dest);
  k.start(t);
  k.stop(t + 0.12);
  // The creak: wood slipping in small steps, slower and slower.
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  const f = 62 + Math.random() * 16;
  o.frequency.setValueAtTime(f * 1.5, t + 0.05);
  o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.3);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 900 + Math.random() * 250;
  band.Q.value = 6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t + 0.05);
  g.gain.exponentialRampToValueAtTime(0.055 * loud, t + 0.1);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.31);
  o.connect(band).connect(g).connect(dest);
  o.start(t + 0.05);
  o.stop(t + 0.32);
}

/** A small bird's wings as it goes up or comes down: a quick soft whirr, `loud` 0 to 1. */
export function flutter(loud: number, at?: At): void {
  const ctx = sound.context();
  const dest = out(at);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const n = ctx.createBufferSource();
  n.buffer = noiseOf(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1150;
  band.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  for (let i = 0; i < 9; i++) {
    const at0 = t + i / 14;
    const level = 0.09 * loud * (1 - i / 10);
    g.gain.linearRampToValueAtTime(level, at0 + 0.018);
    g.gain.linearRampToValueAtTime(level * 0.15, at0 + 0.055);
  }
  g.gain.linearRampToValueAtTime(0.0001, t + 0.68);
  n.connect(band).connect(g).connect(dest);
  n.start(t, Math.random());
  n.stop(t + 0.7);
}

/** The air past your ears on a swing: louder and brighter the faster you go. One sound, kept while you sit. */
export class Rush {
  private n: AudioBufferSourceNode | null = null;
  private g: GainNode | null = null;
  private f: BiquadFilterNode | null = null;

  /** `speed` m/s; 0: fades out and stops. */
  set(speed: number): void {
    const ctx = sound.context();
    const dest = sound.out();
    if (!ctx || !dest) return;
    if (!this.n) {
      if (speed <= 0) return;
      this.n = ctx.createBufferSource();
      this.n.buffer = noiseOf(ctx);
      this.n.loop = true;
      this.f = ctx.createBiquadFilter();
      this.f.type = 'bandpass';
      this.f.Q.value = 0.6;
      this.g = ctx.createGain();
      this.g.gain.value = 0;
      this.n.connect(this.f).connect(this.g).connect(dest);
      this.n.start();
    }
    const k = Math.min(1, speed / 4.2);
    this.g!.gain.setTargetAtTime(0.09 * k * k, ctx.currentTime, 0.06);
    this.f!.frequency.setTargetAtTime(320 + 700 * k, ctx.currentTime, 0.08);
    if (speed <= 0) {
      this.n.stop(ctx.currentTime + 0.4);
      this.n = this.g = this.f = null;
    }
  }
}
