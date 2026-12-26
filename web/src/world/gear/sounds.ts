import { sound } from '../../sound';

/**
 * The sounds of the Zombies game's gear, made in code as all of the game's: steel that lands, clicks and slides, small
 * motors, wood driven into the ground, rope pulled tight, cloth, a lid. Each is placed where it happens.
 */

type At = { x: number; y: number; z: number };

let hiss: AudioBuffer | null = null;
/** A second of noise, made once. */
function noise(ctx: AudioContext): AudioBuffer {
  if (hiss?.sampleRate === ctx.sampleRate) return hiss;
  hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = hiss.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return hiss;
}

const ear = (at: At, ref: number): [AudioContext, AudioNode] | null => {
  const ctx = sound.context(), dest = ctx && sound.at(at.x, at.y, at.z, ref);
  return ctx && dest ? [ctx, dest] : null;
};

/** A burst of noise through a band round `f` Hz, `q` narrow, `loud`, dying within `len` s, `wait` s from now. */
function burst(ctx: AudioContext, dest: AudioNode, wait: number, f: number, q: number, loud: number, len: number, rise = 0.001): void {
  const t = ctx.currentTime + wait;
  const n = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = noise(ctx);
  band.type = 'bandpass';
  band.frequency.value = f;
  band.Q.value = q;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(loud, t + rise);
  g.gain.exponentialRampToValueAtTime(0.0001, t + rise + len);
  n.connect(band).connect(g).connect(dest);
  n.start(t, Math.random() * 0.8, rise + len + 0.02);
}

/** A tone from `f0` to `f1` Hz, dying within `len` s. */
function tone(ctx: AudioContext, dest: AudioNode, wait: number, f0: number, f1: number, loud: number, len: number, type: OscillatorType = 'sine', rise = 0.002): void {
  const t = ctx.currentTime + wait;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + rise + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(loud, t + rise);
  g.gain.exponentialRampToValueAtTime(0.0001, t + rise + len);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + rise + len + 0.02);
}

export const gearSound = {
  /** Something heavy of steel set down: on earth a dull thump, on stone a clank with it. */
  setDown(at: At, soft: boolean, k = 1): void {
    const e = ear(at, 2.5);
    if (!e) return;
    tone(...e, 0, 120, 52, 0.34 * k, 0.14);
    burst(...e, 0, soft ? 420 : 900, 0.8, 0.3 * k, 0.09);
    for (const f of soft ? [1240] : [1240, 2130, 3370]) tone(...e, 0.004, f * (0.97 + Math.random() * 0.06), f * 0.99, 0.035 * k, 0.16);
  },
  /** A leg sliding out of its tube until its stop. */
  slide(at: At, wait = 0, k = 1): void {
    const e = ear(at, 2);
    if (!e) return;
    burst(...e, wait, 2300, 1.4, 0.09 * k, 0.16, 0.05);
    burst(...e, wait + 0.17, 1700, 3, 0.3 * k, 0.03);
    tone(...e, wait + 0.17, 2650, 2600, 0.04 * k, 0.07);
  },
  /** A latch, a catch: one hard click. */
  click(at: At, wait = 0, k = 1, f = 2900): void {
    const e = ear(at, 1.6);
    if (!e) return;
    burst(...e, wait, f, 2.4, 0.26 * k, 0.022);
    tone(...e, wait, f * 0.62, f * 0.6, 0.05 * k, 0.045, 'triangle');
  },
  /** The turret's motor turning it for `len` s: a small whirr that starts and stops. */
  servo(at: At, len: number, quick: number): void {
    const e = ear(at, 1.5);
    if (!e) return;
    const [ctx, dest] = e;
    const t = ctx.currentTime, end = t + Math.max(0.09, len), f = 210 + 260 * quick;
    const band = ctx.createBiquadFilter(), g = ctx.createGain();
    band.type = 'bandpass';
    band.frequency.value = f * 3.1;
    band.Q.value = 1.1;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.045 + 0.03 * quick, t + 0.03);
    g.gain.setValueAtTime(0.045 + 0.03 * quick, end - 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
    for (const [mul, type] of [[1, 'sawtooth'], [2.02, 'square']] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f * mul * 0.7, t);
      o.frequency.exponentialRampToValueAtTime(f * mul, t + 0.06);
      o.frequency.setValueAtTime(f * mul, end - 0.04);
      o.frequency.exponentialRampToValueAtTime(f * mul * 0.6, end + 0.05);
      o.connect(band);
      o.start(t);
      o.stop(end + 0.06);
    }
    band.connect(g).connect(dest);
  },
  /** Awake: two short tones going up. */
  ready(at: At): void {
    const e = ear(at, 2);
    if (!e) return;
    tone(...e, 0, 1180, 1180, 0.05, 0.07, 'triangle');
    tone(...e, 0.1, 1570, 1570, 0.05, 0.1, 'triangle');
  },
  /** The hammer falls on nothing. */
  dry(at: At, wait = 0): void {
    const e = ear(at, 2.5);
    if (!e) return;
    burst(...e, wait, 3300, 2, 0.34, 0.02);
    burst(...e, wait + 0.035, 1500, 2.4, 0.2, 0.035);
    tone(...e, wait, 640, 610, 0.06, 0.06, 'triangle');
  },
  /** Its motor lets go: the whirr runs down while the head sinks. */
  runDown(at: At): void {
    const e = ear(at, 2);
    if (!e) return;
    tone(...e, 0, 420, 45, 0.07, 1.1, 'sawtooth', 0.05);
    burst(...e, 0.1, 900, 0.7, 0.05, 0.9, 0.2);
  },
  /** Wood: a pole hit into the ground (or knocked fast on stone), a light one put against another. */
  knock(at: At, wait: number, soft: boolean, k = 1): void {
    const e = ear(at, 3);
    if (!e) return;
    const f = (soft ? 175 : 260) * (0.92 + Math.random() * 0.16);
    tone(...e, wait, f, f * 0.5, 0.36 * k, 0.1);
    burst(...e, wait, soft ? 520 : 1150, 1.1, 0.4 * k, 0.05);
    burst(...e, wait + 0.012, 2300, 1.2, 0.09 * k, 0.05);
  },
  /** Rope pulled tight round wood: three short creaks that go up. */
  rope(at: At, wait = 0): void {
    const e = ear(at, 1.8);
    if (!e) return;
    for (let i = 0; i < 3; i++) burst(...e, wait + i * 0.07, 780 + i * 240, 7, 0.16, 0.05, 0.015);
  },
  /** Wood that bends under a weight. */
  creak(at: At, k = 1): void {
    const e = ear(at, 2.2);
    if (!e) return;
    const f = 190 + Math.random() * 130;
    for (let i = 0; i < 7; i++) burst(...e, i * (0.028 + Math.random() * 0.02), f * (1 + i * 0.05), 9, 0.2 * k, 0.026, 0.004);
  },
  /** A pole that breaks: one hard crack, fibres after it. */
  crack(at: At, k = 1): void {
    const e = ear(at, 4);
    if (!e) return;
    burst(...e, 0, 1900, 0.7, 0.75 * k, 0.05);
    tone(...e, 0, 240, 90, 0.4 * k, 0.09);
    for (let i = 0; i < 5; i++) burst(...e, 0.04 + Math.random() * 0.2, 1500 + Math.random() * 2200, 2.5, 0.2 * k, 0.02);
  },
  /** A lid of wood, steel or cloth that opens. */
  lid(at: At, of: 'wood' | 'steel' | 'cloth'): void {
    const e = ear(at, 1.6);
    if (!e) return;
    if (of === 'cloth') {
      for (let i = 0; i < 9; i++) burst(...e, i * 0.018, 3600 + i * 160, 3, 0.09, 0.02); // a zip
      burst(...e, 0.17, 700, 0.6, 0.12, 0.14, 0.03);
      return;
    }
    burst(...e, 0, of === 'steel' ? 2700 : 1500, 2.4, 0.3, 0.025);
    for (let i = 0; i < 5; i++) burst(...e, 0.05 + i * 0.03, (of === 'steel' ? 900 : 520) + i * 60, 9, 0.12, 0.03, 0.006);
    tone(...e, 0.2, of === 'steel' ? 520 : 170, of === 'steel' ? 480 : 90, 0.18, of === 'steel' ? 0.16 : 0.08);
  },
  /** A coin on a stone or in a hand: a small clear ring. */
  coin(at: At, k = 1, up = 1): void {
    const e = ear(at, 1.4);
    if (!e) return;
    const f = (3900 + Math.random() * 500) * up;
    tone(...e, 0, f, f * 0.995, 0.05 * k, 0.16);
    tone(...e, 0, f * 1.53, f * 1.52, 0.028 * k, 0.1);
    burst(...e, 0, 6200, 3, 0.07 * k, 0.012);
  },
  /** A music box wound up: a small ratchet. */
  wind(at: At): void {
    const e = ear(at, 1.6);
    if (!e) return;
    for (let i = 0; i < 9; i++) {
      burst(...e, 0.18 + i * 0.045, 3400 + (i % 3) * 260, 5, 0.12, 0.012);
      tone(...e, 0.18 + i * 0.045, 1500 + i * 25, 1480, 0.02, 0.02, 'triangle');
    }
  },
  /** Something soft or full taken up. */
  take(at: At): void {
    const e = ear(at, 1.4);
    if (!e) return;
    burst(...e, 0, 900, 0.5, 0.16, 0.11, 0.03);
    burst(...e, 0.05, 2600, 0.8, 0.06, 0.09, 0.02);
  },
  /** Pressed into the ground, and armed. */
  press(at: At, soft: boolean): void {
    const e = ear(at, 1.6);
    if (!e) return;
    burst(...e, 0, soft ? 340 : 1500, 0.8, 0.28, 0.11, 0.03);
    burst(...e, 0.16, 3000, 2.6, 0.2, 0.02);
  },
};
