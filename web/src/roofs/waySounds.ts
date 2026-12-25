import { sound } from '../sound';
import { noiseOf, type At } from '../toys/tones';

/** What the ways over the roofs sound like, made in code: a rope taking a step, a rope let go, a hand or a foot slapping round it. */

/** A thick rope under a foot: fibres slipping past each other in small jerks, low and dry. `loud` 0 to 1. */
export function ropeCreak(at: At, loud: number): void {
  const ctx = sound.context();
  const dest = ctx && sound.at(at.x, at.y, at.z, 1.5, true, 'walls');
  if (!ctx || !dest) return;
  const t = ctx.currentTime + Math.random() * 0.03;
  const long = 0.22 + Math.random() * 0.3;
  const jerks = ctx.createOscillator();
  jerks.type = 'sawtooth';
  const f = 34 + Math.random() * 22;
  jerks.frequency.setValueAtTime(f, t);
  jerks.frequency.linearRampToValueAtTime(f * (0.7 + Math.random() * 0.7), t + long);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.13 * loud, t + long * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  for (const [freq, q] of [[310 + Math.random() * 120, 5], [820 + Math.random() * 300, 7]] as const) {
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq;
    band.Q.value = q;
    jerks.connect(band).connect(g);
  }
  g.connect(dest);
  jerks.start(t);
  jerks.stop(t + long + 0.02);
}

/** The rope springing up as somebody lets go of it: a deep soft hum and the air round it. */
export function ropeTwang(at: At, loud: number): void {
  const ctx = sound.context();
  const dest = ctx && sound.at(at.x, at.y, at.z, 2, true, 'walls');
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(74, t);
  o.frequency.exponentialRampToValueAtTime(46, t + 0.5);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.22 * loud, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.72);
  slap(at, loud * 0.5, 700);
}

/** Hands closing round the rope: a short dull slap. */
export function slap(at: At, loud: number, high = 1100): void {
  const ctx = sound.context();
  const dest = ctx && sound.at(at.x, at.y, at.z, 1.5, true, 'walls');
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const n = ctx.createBufferSource();
  n.buffer = noiseOf(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = high * (0.85 + Math.random() * 0.3);
  band.Q.value = 0.8;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.3 * loud, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  n.connect(band).connect(g).connect(dest);
  n.start(t, Math.random());
  n.stop(t + 0.1);
}

/** The wind up on the roofs: more of it the higher you stand, rushing past your ears and singing a little in the gusts. */
export class HighWind {
  private gain: GainNode | null = null;
  private body: BiquadFilterNode | null = null;
  private sings: BiquadFilterNode | null = null;
  private high = 0;

  /** Each frame: m over the ground under you (0 indoors or away from here), and how hard it blows there (0 to 1). */
  update(dt: number, over: number, gust: number): void {
    const to = Math.min(1, Math.max(0, (over - 3) / 12));
    this.high += (to - this.high) * Math.min(1, dt * 1.5);
    if (this.high < 0.01 && !this.gain) return;
    const ctx = sound.context();
    if (!ctx || !sound.enabled) return;
    if (!this.gain) this.start(ctx);
    if (!this.gain || !this.body || !this.sings) return;
    const t = ctx.currentTime;
    this.gain.gain.setTargetAtTime(this.high * (0.35 + 0.65 * gust) * 0.12, t, 0.35);
    this.body.frequency.setTargetAtTime(260 + 420 * gust, t, 0.4);
    this.sings.frequency.setTargetAtTime(540 + 380 * gust, t, 0.6);
  }

  private start(ctx: AudioContext): void {
    const out = sound.outside();
    if (!out) return;
    const n = ctx.createBufferSource();
    n.buffer = noiseOf(ctx);
    n.loop = true;
    n.playbackRate.value = 0.7;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.body = ctx.createBiquadFilter();
    this.body.type = 'lowpass';
    this.body.Q.value = 0.4;
    this.sings = ctx.createBiquadFilter();
    this.sings.type = 'bandpass';
    this.sings.Q.value = 9;
    const soft = ctx.createGain();
    soft.gain.value = 0.3;
    n.connect(this.body).connect(this.gain);
    n.connect(this.sings).connect(soft).connect(this.gain);
    this.gain.connect(out);
    n.start();
  }
}
