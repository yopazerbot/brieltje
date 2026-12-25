import { sound } from '../sound';

/** What the games' sounds are made of (toys/dartSound.ts, poolSound.ts, kickerSound.ts): a puff of noise through a band, and a tone that rings out. */

export type At = { x: number; y: number; z: number };
let noise: AudioBuffer | null = null;

/** A second of noise, made once. */
export function noiseOf(ctx: AudioContext): AudioBuffer {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** A burst of noise through a band at `f` Hz (moving to `to`): `loud`, up in `up` s and gone `long` s later, `when` s from now. */
export function puff(at: At, f: number, q: number, loud: number, up: number, long: number, when = 0, to = f): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y, at.z, 2.5);
  if (!ctx || !dest) return;
  const t = ctx.currentTime + when;
  const n = ctx.createBufferSource();
  n.buffer = noiseOf(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.setValueAtTime(f, t);
  band.frequency.exponentialRampToValueAtTime(to, t + up + long);
  band.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(loud, t + up);
  g.gain.exponentialRampToValueAtTime(0.0001, t + up + long);
  n.connect(band).connect(g).connect(dest);
  n.start(t, Math.random() * 0.8);
  n.stop(t + up + long + 0.02);
}

/** A ringing tone from `f` to `to` Hz. */
export function ring(at: At, f: number, to: number, loud: number, long: number, when = 0, type: OscillatorType = 'sine'): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y, at.z, 2.5);
  if (!ctx || !dest) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(to, t + long);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(loud, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + long + 0.02);
}

/** The people at the tables clap: `hands` pairs of them for `long` s, thinning out. */
export function applause(at: At, hands: number, long: number): void {
  for (let h = 0; h < hands; h++) {
    const every = 0.2 + Math.random() * 0.09;
    const f = 950 + Math.random() * 900;
    const from = { x: at.x + (Math.random() - 0.5) * 5, y: at.y, z: at.z + (Math.random() - 0.5) * 5 };
    for (let t = 0.1 + Math.random() * 0.35; t < long * (0.6 + Math.random() * 0.4); t += every * (0.92 + Math.random() * 0.16)) {
      puff(from, f * (0.95 + Math.random() * 0.1), 1.1, 0.13 * Math.min(1, (long - t) / (long * 0.45)), 0.002, 0.03, t);
    }
  }
}

/** Something that rolls or slides as long as it goes: noise under a low edge. How loud per m/s and at most; the edge at rest, how much higher per m/s and at most (Hz). */
export interface Rolling {
  loud: readonly [number, number];
  edge: readonly [number, number, number];
}
/** Balls over cloth */
const CLOTH: Rolling = { loud: [0.02, 0.16], edge: [170, 42, 420] };

export class Rumble {
  constructor(private readonly of: Rolling = CLOTH) {}
  private nodes: { source: AudioBufferSourceNode; low: BiquadFilterNode; gain: GainNode } | null = null;
  private quiet = 0;

  /** `speed`: that of all of them together (m/s) */
  set(at: At, speed: number, dt: number): void {
    const { loud: [per, most], edge: [low, up, far] } = this.of;
    const loud = Math.min(most, speed * per);
    if (!this.nodes && loud > 0.004) this.start(at);
    const n = this.nodes;
    const ctx = sound.context();
    if (!n || !ctx) return;
    n.gain.gain.setTargetAtTime(Math.max(0.0001, loud), ctx.currentTime, 0.05);
    n.low.frequency.setTargetAtTime(low + Math.min(far, speed * up), ctx.currentTime, 0.08);
    this.quiet = loud > 0.002 ? 0 : this.quiet + dt;
    if (this.quiet > 0.6) this.stop();
  }

  private start(at: At): void {
    const ctx = sound.context();
    const dest = sound.at(at.x, at.y, at.z, 2.5);
    if (!ctx || !dest) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseOf(ctx);
    source.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = this.of.edge[0];
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    source.connect(low).connect(gain).connect(dest);
    source.start();
    this.nodes = { source, low, gain };
    this.quiet = 0;
  }

  stop(): void {
    if (!this.nodes) return;
    this.nodes.source.stop();
    this.nodes.gain.disconnect();
    this.nodes = null;
  }
}
