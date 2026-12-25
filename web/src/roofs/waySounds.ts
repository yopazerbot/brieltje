import { sound } from '../sound';
import { noiseOf, puff, type At } from '../toys/tones';
import { Rush } from '../toys/toySound';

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

/** A zinc gutter giving under someone's hands: a stretched groan of thin metal that ticks as it settles. Heard further than the rest and over a zombie's groan: it is a warning. */
export function gutterCreak(at: At, loud: number): void {
  const ctx = sound.context();
  const dest = ctx && sound.at(at.x, at.y, at.z, 5, true, 'walls');
  if (!ctx || !dest) return;
  const t = ctx.currentTime + Math.random() * 0.02, long = 0.62 + Math.random() * 0.2;
  // Stick and slip: a slow saw through the sheet's own few tones, sliding as the weight comes on.
  const slip = ctx.createOscillator();
  slip.type = 'sawtooth';
  const f = 58 + Math.random() * 18;
  slip.frequency.setValueAtTime(f, t);
  slip.frequency.linearRampToValueAtTime(f * 1.75, t + long * 0.55);
  slip.frequency.linearRampToValueAtTime(f * 1.2, t + long);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.55 * loud, t + long * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  const sheet = 0.9 + Math.random() * 0.25;
  for (const [freq, q, k] of [[620, 9, 1], [1130, 14, 0.8], [2050, 18, 0.45]] as const) {
    const band = ctx.createBiquadFilter(), part = ctx.createGain();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(freq * sheet, t);
    band.frequency.linearRampToValueAtTime(freq * sheet * 1.12, t + long);
    band.Q.value = q;
    part.gain.value = k;
    slip.connect(band).connect(part).connect(g);
  }
  g.connect(dest);
  slip.start(t);
  slip.stop(t + long + 0.02);
  for (let i = 0; i < 3; i++) puff(at, 1700 + Math.random() * 900, 9, 0.45 * loud, 0.002, 0.05, long * 0.4 + i * 0.13 + Math.random() * 0.06);
}

/** Roof tiles pushed over one another by a body coming over the edge: two or three dull scrapes with a clack in them. */
export function tileScrape(at: At, loud: number): void {
  for (let i = 0; i < 3; i++) {
    const when = 0.23 * i + Math.random() * 0.07;
    puff(at, 900 + Math.random() * 500, 1.1, 0.46 * loud, 0.03, 0.16 + Math.random() * 0.1, when);
    if (i < 2) puff(at, 2300 + Math.random() * 500, 7, 0.3 * loud, 0.002, 0.045, when);
  }
}

/** A hand or a shoe on a rung (`wood`, `steel`), or a shoe scraping up a wall. */
export function rungKnock(at: At, loud: number, made: string): void {
  if (made === 'steel') {
    const f = 1480 + Math.random() * 260;
    puff(at, f, 12, 0.62 * loud, 0.002, 0.16);
    puff(at, f * 1.94, 9, 0.3 * loud, 0.002, 0.07);
  } else if (made === 'wall') puff(at, 1250 + Math.random() * 500, 0.9, 0.22 * loud, 0.02, 0.13);
  else {
    puff(at, 390 + Math.random() * 80, 2.5, 1.3 * loud, 0.003, 0.09);
    puff(at, 1150 + Math.random() * 300, 2, 0.4 * loud, 0.002, 0.035); // the knock of the rung in its stile
  }
}

/** One turn of a trolley's wheels over a cable, for someone else's: at `v` m/s. */
export const trolleyTick = (at: At, v: number): void => puff(at, 1300 + 260 * v, 3.5, Math.min(0.24, 0.05 * v), 0.008, 0.075);

/** The trolley over your head: its wheels hum up as it gathers speed, and the air goes by. */
export class Whirr {
  private gain: GainNode | null = null;
  private hum: OscillatorNode | null = null;
  private hiss: AudioBufferSourceNode | null = null;
  private band: BiquadFilterNode | null = null;
  private readonly air = new Rush();

  /** `v` m/s; 0: it runs out. */
  set(v: number): void {
    this.air.set(v * 0.8);
    const ctx = sound.context();
    const out = sound.out();
    if (!ctx || !out) return;
    if (!this.gain) {
      if (v <= 0) return;
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      this.hum = ctx.createOscillator();
      this.hum.type = 'sawtooth';
      this.hum.frequency.value = 40;
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 520;
      const less = ctx.createGain();
      less.gain.value = 0.35;
      this.hiss = ctx.createBufferSource();
      this.hiss.buffer = noiseOf(ctx);
      this.hiss.loop = true;
      this.band = ctx.createBiquadFilter();
      this.band.type = 'bandpass';
      this.band.Q.value = 4;
      this.hum.connect(low).connect(less).connect(this.gain);
      this.hiss.connect(this.band).connect(this.gain);
      this.gain.connect(out);
      this.hum.start();
      this.hiss.start();
    }
    const t = ctx.currentTime;
    this.gain.gain.setTargetAtTime(Math.min(0.13, 0.028 * v), t, 0.06);
    this.hum!.frequency.setTargetAtTime(38 + 31 * v, t, 0.05);
    this.band!.frequency.setTargetAtTime(900 + 420 * v, t, 0.05);
    if (v <= 0) {
      this.hum!.stop(t + 0.5);
      this.hiss!.stop(t + 0.5);
      this.gain = this.hum = this.hiss = this.band = null;
    }
  }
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
