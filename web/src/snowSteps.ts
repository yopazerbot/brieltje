/**
 * A step in the snow (footsteps.ts): the crunch of crystals breaking under a boot. Made in code, as no recording of ours
 * has it: some eighty tiny cracks, each a click with a pitch of its own, thickest as the heel goes in and again as the ball
 * of the foot follows, over the soft thud of the snow pressed together. Foley artists squeeze a bag of starch for it, for
 * the same reason: grains that slip and catch by the dozen, not one even hiss.
 */

/** Seconds a step lasts, and how many different ones there are. */
const LONG = 0.36;
const TAKES = 5;
/** Heel, then ball and toes: when (s), how long (s), how loud, how many cracks. */
const PRESSES = [{ at: 0.012, long: 0.13, loud: 1, cracks: 52 }, { at: 0.135, long: 0.17, loud: 0.62, cracks: 40 }] as const;

/** One step as samples (-1 to 1) at `rate` a second; `chance` as Math.random. */
export function crunch(rate: number, chance: () => number = Math.random): Float32Array {
  const out = new Float32Array(Math.ceil(rate * LONG));
  for (const p of PRESSES) {
    for (let i = 0; i < p.cracks; i++) {
      const u = chance() ** 1.5; // most of them early on
      const from = Math.floor((p.at + p.long * u) * rate);
      const long = (0.0025 + 0.009 * chance() ** 2) * rate;
      const loud = p.loud * (0.25 + 0.75 * chance() ** 2) * (1 - 0.75 * u);
      // A short noise through a resonance (two poles): a crack with a pitch.
      const f = 700 + 3600 * chance() ** 1.4;
      const w = (2 * Math.PI * f) / rate;
      const r = Math.exp((-Math.PI * f) / (4.5 * rate));
      const [a1, a2, gain] = [2 * r * Math.cos(w), -r * r, (1 - r * r) * 1.7];
      let [y1, y2] = [0, 0];
      const n = Math.min(out.length - from, Math.ceil(long * 4));
      for (let k = 0; k < n; k++) {
        const x = k < long ? (chance() * 2 - 1) * (1 - k / long) : 0;
        const y = x * gain + a1 * y1 + a2 * y2;
        y2 = y1;
        y1 = y;
        out[from + k] += y * loud;
      }
    }
    // The snow gives way under the weight: low, soft and short.
    let low = 0;
    const from = Math.floor(p.at * rate);
    const n = Math.min(out.length - from, Math.floor(p.long * 0.8 * rate));
    const pass = 1 - Math.exp((-2 * Math.PI * 190) / rate);
    for (let k = 0; k < n; k++) {
      low += ((chance() * 2 - 1) - low) * pass;
      const t = k / n;
      out[from + k] += low * 1.5 * p.loud * Math.min(1, t * 9) * (1 - t) ** 2;
    }
  }
  let top = 0;
  for (const v of out) top = Math.max(top, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] /= top || 1;
  return out;
}

let takes: AudioBuffer[] = [];
let last = -1;

/** One step at `t`, `volume` 0 to 1, into `dest`. */
export function snowStep(ctx: AudioContext, dest: AudioNode, t: number, volume: number): void {
  if (takes[0]?.sampleRate !== ctx.sampleRate) {
    takes = Array.from({ length: TAKES }, () => {
      const d = crunch(ctx.sampleRate);
      const b = ctx.createBuffer(1, d.length, ctx.sampleRate);
      b.getChannelData(0).set(d);
      return b;
    });
  }
  last = (last + 1 + Math.floor(Math.random() * (TAKES - 1))) % TAKES; // never the same one twice running
  const src = ctx.createBufferSource();
  src.buffer = takes[last];
  src.playbackRate.value = 0.88 + Math.random() * 0.2 + 0.1 * volume; // a run is over sooner than a walk
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 0.4;
  tone.frequency.value = 2600 + 4200 * Math.min(1, volume); // softly put down: duller too
  const g = ctx.createGain();
  g.gain.value = GAIN * volume;
  src.connect(tone).connect(g).connect(dest);
  src.start(t);
}
/** As loud as a step on gravel (measured: A-weighted, the loudest eighth of a second, softly and at a run). */
const GAIN = 0.27;
