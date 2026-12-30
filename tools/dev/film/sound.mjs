// Sound for the films, made in code as the game's own is: no samples, nothing downloaded. Instruments (a felt piano, a plucked
// string, a marimba, bells, pads, a bass, drums), noises (rain, wind, footsteps, a dart, a paintball) and the desk they go
// over: a hall worked out as an echo (convolution), the music ducked under the kick, and at the end one loudness for all
// (ITU-R BS.1770) under a limiter. Every sound is a Float32Array at 48 kHz, made once and laid down where it is wanted.
import { writeFileSync } from 'node:fs';

export const SR = 48000;
const TAU = Math.PI * 2;
export const hz = (note) => 440 * 2 ** ((note - 69) / 12);
/** 'D4', 'F#3' or 'Bb2' as its number (C4 is 60). */
export const note = (name) => {
  const [, l, s, o] = /^([A-G])([#b]?)(-?\d)$/.exec(name) ?? [];
  if (!l) throw new Error(`no note ${name}`);
  return 'C D EF G A B'.indexOf(l) + (s === '#') - (s === 'b') + 12 * (Number(o) + 1);
};
/** Chance that is the same each time. */
export function chance(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2147483648 - 1;
}
const make = (seconds, f) => {
  const out = new Float32Array(Math.max(1, Math.round(seconds * SR)));
  for (let i = 0; i < out.length; i++) out[i] = f(i / SR, i);
  return out;
};
/** A low pass that lets `a` (0 to 1) of what is new through; a second one makes it steeper. */
const low = () => { let v = 0; return (x, a) => (v += (x - v) * a); };
const cut = (f) => 1 - Math.exp((-TAU * f) / SR);
/** A ringing filter at `f` Hz, `q` how sharp. */
function ring(f, q) {
  const r = Math.exp((-Math.PI * f) / (q * SR)), a = 2 * r * Math.cos((TAU * f) / SR), b = r * r, g = (1 - r * r) * 0.5;
  let y1 = 0, y2 = 0, x1 = 0, x2 = 0;
  return (x) => { const y = g * (x - x2) + a * y1 - b * y2; (x2 = x1), (x1 = x), (y2 = y1), (y1 = y); return y; };
}
/** Adds amp * r^n * sin(wn + phase) to `out`: a partial that dies away, without working out a sine each time. */
function partial(out, amp, f, tau, phase) {
  if (f > SR * 0.45 || amp < 1e-6) return;
  const r = Math.exp(-1 / (tau * SR)), w = (TAU * f) / SR, a = 2 * r * Math.cos(w), b = r * r;
  let y1 = (amp / r) * Math.sin(phase - w), y2 = (amp / b) * Math.sin(phase - 2 * w);
  const n = Math.min(out.length, Math.ceil(tau * SR * 9));
  for (let i = 0; i < n; i++) { const y = a * y1 - b * y2; out[i] += y; (y2 = y1), (y1 = y); }
}

// ---- Instruments: each gives [left, right], or one for both. -----------------------------------------------------------

/**
 * A piano with felt before its hammers, heard from close by. `vel` 0 to 1; let go after `dur` s (its damper takes a moment).
 * Stiff strings put the partials a little too high; two strings a note, a hair apart, beat; each partial dies away fast, then slowly.
 */
export function piano(n, vel = 0.5, dur = 4, felt = 0.6, rnd = chance(n * 7 + 3)) {
  const f = hz(n), tau = (14 * 2 ** (-(n - 36) / 17)) / 6.9, len = Math.min(dur + 0.6, tau * 9);
  const stiff = 1.5e-4 * Math.exp(0.06 * Math.max(0, n - 45)), both = [0, 1].map(() => new Float32Array(Math.round(len * SR)));
  const most = Math.min(26, Math.floor(8000 / f)), apart = [-0.35, 0.3].map((c) => 2 ** (c / 1200));
  for (let k = 1; k <= most; k++) {
    const fk = k * f * Math.sqrt(1 + stiff * k * k), bright = 600 + 5200 * vel * (1.15 - felt);
    const amp = Math.max(0.14, Math.abs(Math.sin((Math.PI * k) / 8.2))) * k ** -(0.85 + felt) * Math.exp(-fk / bright);
    const tk = tau / (1 + 0.26 * (k - 1) + (fk / 3400) ** 2);
    for (const [side, out] of both.entries()) for (const [s, d] of apart.entries()) {
      const phase = rnd() * Math.PI, share = side === s ? 0.62 : 0.38;
      partial(out, amp * share * 0.72, fk * d, tk * 0.62, phase);
      partial(out, amp * share * 0.28, fk * d, tk * 2.3, phase);
    }
  }
  const rise = 0.0025 + 0.006 * felt, bed = low(), body = ring(170, 1.6), wood = ring(420, 2.2);
  const g = 1.7 * vel ** 1.2 * 2 ** (-(n - 60) / 60);
  for (let i = 0; i < both[0].length; i++) {
    const t = i / SR, on = t < rise ? 0.5 - 0.5 * Math.cos((Math.PI * t) / rise) : 1, off = t < dur ? 1 : Math.exp(-(t - dur) / 0.11);
    const x = rnd(), thud = (body(x) * 2.6 + wood(x) * 0.9) * Math.exp(-t / 0.022) * 0.16 + bed(x, 0.01) * Math.exp(-t / 0.05) * 0.25;
    for (const out of both) out[i] = (out[i] * on * off + thud * (0.5 + 0.5 * vel)) * g;
  }
  return both;
}

/** A nylon string, plucked with a finger (Karplus and Strong): a burst that goes round a loop as long as the string and loses its edge. */
export function string(n, vel = 0.6, dur = 3, soft = 0.55, rnd = chance(n * 13 + 5)) {
  const f = hz(n), period = SR / f, size = Math.floor(period - 0.5), rest = period - 0.5 - size, loop = new Float32Array(size + 1);
  const finger = low(), a = cut(900 + 5200 * vel * (1 - soft)), pick = Math.max(1, Math.round(size * 0.21));
  const burst = make((size + 1) / SR, () => finger(rnd(), a));
  let mean = 0;
  for (const v of burst) mean += v / burst.length;
  for (let i = 0; i <= size; i++) loop[i] = (burst[i] - mean - 0.8 * ((burst[(i - pick + size + 1) % (size + 1)] ?? 0) - mean)) * 1.6;
  const loss = Math.exp(-1 / (f * (2.6 * 2 ** (-(n - 52) / 22)))), s = 0.5;
  let p = 0, was = 0;
  const parts = [ring(104, 9), ring(207, 8), ring(392, 7)], g = 0.9 * vel;
  return make(Math.min(dur + 0.25, 7), (t) => {
    const x = loop[p], next = loop[(p + 1) % (size + 1)], out = x + (next - x) * rest, y = ((1 - s) * out + s * was) * loss;
    was = out;
    loop[p] = y;
    p = (p + 1) % (size + 1);
    const box = parts[0](out) * 1.5 + parts[1](out) * 1.2 + parts[2](out) * 0.8;
    return (out * 0.8 + box) * g * (t < dur ? 1 : Math.exp(-(t - dur) / 0.05)) * Math.min(1, t * 900);
  });
}

/** A marimba's bar: its note, two high ones that are gone at once, and the mallet. */
export function marimba(n, vel = 0.7, rnd = chance(n + 91)) {
  const f = hz(n), out = new Float32Array(Math.round(SR * 1.3)), t = 0.42 * 2 ** (-(n - 60) / 20);
  partial(out, 0.8, f, t, 0);
  partial(out, 0.22 * vel, f * 3.96, t * 0.22, 0.5);
  partial(out, 0.1 * vel, f * 9.6, t * 0.07, 1);
  const lp = low();
  for (let i = 0; i < out.length; i++) { const s = i / SR; out[i] = (out[i] * Math.min(1, s * 700) + lp(rnd(), 0.2) * Math.exp(-s / 0.004) * 0.35) * vel * 0.5; }
  return out;
}

/** A church bell with its minor third, struck. `n`: the note one hears. */
export function bell(n, vel = 0.8, dur = 7, rnd = chance(n + 17)) {
  const f = hz(n), out = [0, 1].map(() => new Float32Array(Math.round(dur * SR)));
  for (const [r, a, t] of [[0.5, 0.42, 3.4], [1, 0.62, 2.5], [1.19, 0.5, 1.9], [1.5, 0.2, 1.1], [2, 0.6, 1.3], [2.51, 0.16, 0.7], [2.66, 0.14, 0.6], [3.01, 0.26, 0.55], [4.17, 0.2, 0.32], [5.43, 0.12, 0.2], [6.79, 0.08, 0.13]])
    for (const o of out) for (const d of [-1, 1]) partial(o, a * 0.5, f * r * (1 + d * 0.00045), t, rnd() * 3);
  const strike = ring(f * 5.1, 6);
  for (let i = 0; i < out[0].length; i++) {
    const t = i / SR, hit = strike(rnd()) * Math.exp(-t / 0.012) * 1.4, off = Math.min(1, (dur - t) / 0.6), on = Math.min(1, t * 1200);
    for (const o of out) o[i] = (o[i] * on + hit) * vel * 0.3 * off;
  }
  return out;
}

/** A chord held by soft strings: many saws a little apart, their tops taken off. `open`: how far the filter goes (Hz), from and to. */
export function pad(notes, dur, { from = 500, to = 1100, rise = 0.6, fall = 0.8, gain = 1 } = {}, rnd = chance(notes[0] + 41)) {
  const out = [0, 1].map(() => new Float32Array(Math.round((dur + fall) * SR)));
  for (const o of out) {
    const voices = notes.flatMap((n) => [-9, -3, 4, 10].map((c) => ({ w: (hz(n) * 2 ** ((c + rnd() * 2) / 1200)) / SR, p: rnd() * 0.5 + 0.5 })));
    const a = low(), b = low(), hp = low(), g = (0.11 / Math.sqrt(voices.length)) * gain;
    for (let i = 0; i < o.length; i++) {
      const t = i / SR;
      let v = 0;
      for (const k of voices) {
        k.p += k.w;
        if (k.p >= 1) k.p -= 1;
        // A saw without the noise a digital one has: its step rounded over a sample (polyBLEP).
        const q = k.p < k.w ? k.p / k.w : k.p > 1 - k.w ? (k.p - 1) / k.w : null;
        v += 2 * k.p - 1 - (q === null ? 0 : q > 0 || k.p < k.w ? 2 * q - q * q - 1 : q * q + 2 * q + 1);
      }
      const x = cut(from + (to - from) * Math.min(1, t / dur)), y = b(a(v, x), x), env = Math.min(1, t / rise) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / fall));
      o[i] = (y - hp(y, cut(130))) * g * env * env * (3 - 2 * env) * 3;
    }
  }
  return out;
}

/** People singing 'aah' softly, some way off: the same saws, wavering a little, through a mouth's own tones. */
export function choir(notes, dur, { rise = 0.7, fall = 1.2, gain = 1 } = {}, rnd = chance(notes[0] + 43)) {
  return [0, 1].map(() => {
    const voices = notes.flatMap((n) => [-7, 0, 6].map((c) => ({ w: (hz(n) * 2 ** ((c + rnd() * 4) / 1200)) / SR, p: rnd() * 0.5 + 0.5, v: 4.6 + rnd() * 0.7, s: rnd() * 3 })));
    const mouth = [[640, 5, 1], [1080, 7, 0.55], [2650, 9, 0.2], [3400, 9, 0.12]].map(([f, q, g]) => [ring(f, q), g]), breath = low(), g = (0.5 / Math.sqrt(voices.length)) * gain;
    return make(dur + fall, (t) => {
      let v = 0;
      for (const k of voices) {
        k.p = (k.p + k.w * (1 + 0.006 * Math.min(1, t) * Math.sin(TAU * k.v * t + k.s))) % 1;
        const q = k.p < k.w ? k.p / k.w : k.p > 1 - k.w ? (k.p - 1) / k.w : null;
        v += 2 * k.p - 1 - (q === null ? 0 : k.p < k.w ? 2 * q - q * q - 1 : q * q + 2 * q + 1);
      }
      v += breath(rnd(), 0.5) * 0.5;
      const env = Math.min(1, t / rise) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / fall));
      return mouth.reduce((s, [f, a]) => s + f(v) * a, 0) * g * env * env * (3 - 2 * env);
    });
  });
}

/** A short bright one, as a synthesizer plucks: two saws whose tops close at once. */
export function pluck(n, vel = 0.7, dur = 0.5, rnd = chance(n + 61)) {
  return [-5, 5].map((c) => {
    const w = [c, c * 0.3].map((d) => (hz(n) * 2 ** (d / 1200)) / SR), p = [rnd() * 0.5 + 0.5, rnd() * 0.5 + 0.5], a = low(), b = low();
    return make(dur, (t) => {
      let v = 0;
      for (const k of [0, 1]) {
        p[k] = (p[k] + w[k]) % 1;
        const q = p[k] < w[k] ? p[k] / w[k] : p[k] > 1 - w[k] ? (p[k] - 1) / w[k] : null;
        v += 2 * p[k] - 1 - (q === null ? 0 : p[k] < w[k] ? 2 * q - q * q - 1 : q * q + 2 * q + 1);
      }
      const x = cut(350 + (2500 + 6500 * vel) * Math.exp(-t / 0.075));
      return b(a(v, x), x) * Math.exp(-t / (dur * 0.34)) * Math.min(1, t * 900, (dur - t) * 60) * vel * 0.3;
    });
  });
}

/** A round bass: a sine with a little of its octave, and a saw's edge as it starts. */
export function bass(n, dur, { edge = 0.4, gain = 1 } = {}) {
  const f = hz(n), lp = low(), lp2 = low();
  let p = 0;
  return make(dur + 0.05, (t) => {
    p = (p + f / SR) % 1;
    const saw = lp2(lp(2 * p - 1, cut(140 + 1500 * edge * Math.exp(-t / 0.07))), cut(1800));
    const v = Math.sin(TAU * p) * 0.8 + Math.sin(2 * TAU * p) * 0.16 + saw * edge;
    return Math.tanh(v * 1.25) * 0.42 * gain * Math.min(1, t * 260) * Math.exp((-0.8 * t) / dur) * Math.min(1, Math.max(0, (dur + 0.05 - t) / 0.05));
  });
}

// ---- Drums -------------------------------------------------------------------------------------------------------------
export const kick = (g = 1, rnd = chance(3)) => { const c = low(); return make(0.42, (t) => (Math.sin(TAU * (47 * t + (118 / 32) * (1 - Math.exp(-32 * t)))) * Math.exp(-7.5 * t) + c(rnd(), 0.4) * Math.exp(-t / 0.003) * 0.5) * 0.9 * g * Math.min(1, (0.42 - t) * 30)); };
export const clap = (g = 1, rnd = chance(5)) => { const a = ring(1150, 1.3), b = ring(2100, 1.6); return make(0.3, (t) => { const x = rnd(), many = [0, 0.011, 0.023].reduce((s, d) => s + (t >= d ? Math.exp(-(t - d) / 0.006) : 0), 0) + (t > 0.03 ? Math.exp(-(t - 0.03) / 0.062) * 1.1 : 0); return (a(x) * 1.5 + b(x)) * many * 0.62 * g; }); };
export const snare = (g = 1, rnd = chance(7)) => { const l = low(); return make(0.24, (t) => { const x = rnd(); return ((x - l(x, 0.25)) * Math.exp(-t / 0.055) * 0.42 + Math.sin(TAU * (178 * t + 1.1 * (1 - Math.exp(-60 * t)))) * Math.exp(-t / 0.045) * 0.5) * g; }); };
export const hat = (g = 1, open = 0, rnd = chance(11)) => { const l = low(), m = low(); return make(open ? 0.34 : 0.07, (t) => { const x = rnd(), h = x - l(x, 0.62); return (h - m(h, 0.4)) * Math.exp(-t / (open ? 0.1 : 0.016)) * 0.34 * g; }); };
export const shaker = (g = 1, rnd = chance(13)) => { const r = ring(6200, 1.4); return make(0.11, (t) => r(rnd()) * Math.sin(Math.PI * Math.min(1, t / 0.1)) ** 2 * 0.42 * g); };
export const tom = (n, g = 1) => { const f = hz(n); return make(0.5, (t) => Math.sin(TAU * (f * t + (f * 0.45) / 20 * (1 - Math.exp(-20 * t)))) * Math.exp(-t / 0.14) * 0.7 * g); };

// ---- What a cut wants ---------------------------------------------------------------------------------------------------
/** Low and wide, for a big change. */
export const boom = (g = 1, dur = 2.6, rnd = chance(19)) => { const l = low(); return make(dur, (t) => (Math.sin(TAU * (31 * t + (44 / 3.4) * (1 - Math.exp(-3.4 * t)))) * Math.exp(-1.9 * t) + l(rnd(), 0.05) * Math.exp(-4.2 * t) * 1.6) * 0.8 * g * Math.min(1, (dur - t) * 5)); };
/** Air going by, from low to high (`up`) or back. */
export function whoosh(dur = 0.7, up = true, g = 1, rnd = chance(23)) {
  return [0, 1].map((side) => {
    const a = low(), b = low(), h = low();
    return make(dur, (t) => {
      const x = t / dur, k = up ? x : 1 - x, y = b(a(rnd(), cut(300 + 5200 * k ** 2)), cut(500 + 7000 * k ** 2));
      return (y - h(y, cut(220))) * Math.sin(Math.PI * x ** (up ? 1.7 : 0.6)) ** 2 * (side ? 0.7 + 0.5 * x : 1.2 - 0.5 * x) * 0.95 * g;
    });
  });
}
/** It gets fuller and higher for `dur` s and stops: what follows is the drop. */
export const riser = (dur, g = 1, rnd = chance(29)) => { const a = low(), h = low(); let p = 0; return make(dur, (t) => { const x = t / dur, y = a(rnd(), cut(400 + 9000 * x * x)); p += (220 * 2 ** (x * 2)) / SR; return ((y - h(y, cut(300 + 900 * x))) * 0.7 + Math.sin(TAU * p) * 0.05) * x * x * 0.7 * g * Math.min(1, (dur - t) * 60); }); };

// ---- Noises of the world -------------------------------------------------------------------------------------------------
/** Rain: its hiss and single drops near by. */
export function rain(dur, g = 1, rnd = chance(31)) {
  const out = [0, 1].map(() => { const a = low(), h = low(), slow = low(); return make(dur, () => { const y = a(rnd(), 0.5); return (y - h(y, cut(700))) * (0.13 + 0.05 * slow(rnd(), 0.0004) * 40) * g; }); });
  for (let i = 0; i < dur * 46; i++) {
    const at = Math.floor((rnd() * 0.5 + 0.5) * dur * SR), f = 1500 + (rnd() * 0.5 + 0.5) * 3800, side = rnd(), v = 0.02 + 0.05 * (rnd() * 0.5 + 0.5) ** 3;
    for (let k = 0; k < 900 && at + k < out[0].length; k++) { const s = Math.sin((TAU * f * (1 + k / 5200) * k) / SR) * Math.exp(-k / 170) * v * g; out[0][at + k] += s * (0.6 - side * 0.4), (out[1][at + k] += s * (0.6 + side * 0.4)); }
  }
  return out;
}
/** Wind round the ears: high up, or over the fields. */
export const wind = (dur, g = 1, rnd = chance(37)) => [0, 1].map(() => { const a = low(), b = low(), h = low(), gust = low(), g2 = low(); return make(dur, (t) => { const k = 0.6 + 26 * g2(gust(rnd(), 0.00012), 0.0006), y = b(a(rnd(), cut(260 + 420 * Math.max(0, k))), cut(900)); return (y - h(y, cut(90))) * Math.max(0.15, k) * 1.5 * g * Math.min(1, t * 3, (dur - t) * 3); }); });
/** A helicopter: its blades beat the air, its engine sings behind them. `near`: 0 to 1 over the time. */
export function chopper(dur, near = () => 1, g = 1, rnd = chance(41)) {
  const a = low(), b = low(), h = low();
  let p = 0, q = 0;
  return make(dur, (t) => {
    p = (p + 21.5 / SR) % 1;
    q += 610 / SR;
    const beat = Math.exp(-p * 6.5) - 0.15 * Math.exp(-((p - 0.5) ** 2) * 60), x = rnd(), low1 = b(a(x, cut(380)), cut(600));
    return ((low1 - h(low1, cut(45))) * (0.35 + 2.6 * beat) * 1.6 + Math.sin(TAU * q) * 0.012 + Math.sin(TAU * q * 1.505) * 0.008) * near(t) * g;
  });
}
/** A quad's one big cylinder, coming nearer: `from` and `to`: how hard it turns (0 to 1), at first and at last. */
export function motor(dur, from = 0.35, to = 0.75, g = 1, rnd = chance(83)) {
  const a = low(), b = low(), n = low(), h = low();
  let p = 0;
  return make(dur, (t) => {
    const k = t / dur, rev = from + (to - from) * k, near = (0.3 + 0.7 * k * k) * Math.min(1, t / 0.04, (dur - t) / 0.06);
    p = (p + (38 + 44 * rev) / SR) % 1;
    const bang = Math.exp(-p * (5 + 4 * rev)), body = b(a(bang + 0.5 * bang * rnd(), cut(1500)), cut(700 + 900 * k)), rasp = n(rnd(), cut(3200)) * bang * 0.12;
    return Math.tanh((body - h(body, cut(40)) + rasp) * 2.6) * near * 0.42 * g;
  });
}
/** Hands clapping, a dozen people's. */
export function applause(dur, g = 1, rnd = chance(89)) {
  const claps = [];
  for (let who = 0; who < 12; who++) for (let t = 0.1 * Math.abs(rnd()) + 0.02 * who; t < dur; t += 0.21 + 0.05 * Math.abs(rnd()) + 0.004 * who) claps.push([t, 0.5 + 0.5 * Math.abs(rnd()), who % 2]);
  claps.sort((x, y) => x[0] - y[0]);
  return [0, 1].map((side) => {
    const a = ring(1050, 1.6), b = ring(1900, 1.8);
    let i = 0, e = 0;
    return make(dur, (t) => {
      while (i < claps.length && claps[i][0] <= t) (e = Math.max(e, claps[i][1] * (claps[i][2] === side ? 1 : 0.55))), i++;
      e *= Math.exp(-1 / (0.007 * SR));
      const x = rnd() * e;
      return (a(x) * 1.6 + b(x)) * 0.8 * Math.min(1, t / 0.15, (dur - t) / 0.4) * g;
    });
  });
}
/** A step on wood. */
export const step = (g = 1, n = 45, rnd = chance(43)) => { const a = ring(hz(n) * 2, 4), b = ring(hz(n) * 5.1, 5), l = low(); return make(0.16, (t) => { const x = rnd() * Math.exp(-t / 0.006); return (a(x) * 5 + b(x) * 2.6 + l(x, 0.08) * 1.2) * 1.5 * g * Math.min(1, (0.16 - t) * 40); }); };
/** A parachute opening: a crack of cloth, a thump in the harness, and the cloth shaking out. */
export const canopy = (g = 1, dur = 1.1, rnd = chance(97)) => [0, 1].map((side) => {
  const a = low(), h = low(), l = low(), r = ring(side ? 420 : 370, 1.1);
  return make(dur, (t) => {
    const x = rnd(), y = a(x, cut(2600)), shakes = 0.5 + 0.5 * Math.sin(TAU * (26 * t - 9 * t * t) + side), cloth = (y - h(y, cut(260))) * (Math.exp(-t / 0.03) * 1.5 + shakes ** 2 * Math.exp(-t / 0.3) * 0.75);
    return (cloth + r(x) * Math.exp(-t / 0.09) * 1.3 + Math.sin(TAU * (52 * t + 1.6 * (1 - Math.exp(-22 * t)))) * Math.exp(-t / 0.16) * 0.8 + l(x, 0.03) * Math.exp(-t / 0.2)) * 0.8 * g * Math.min(1, (dur - t) * 8);
  });
});
/** A shoe on wet stone: its heel, and the water under it. */
export const shoe = (g = 1, wet = 0.6, rnd = chance(103)) => { const a = ring(165, 1.8), b = ring(980, 1.6), l = low(), h = low(); return make(0.2, (t) => { const x = rnd(), y = l(x, 0.7); return (a(x * Math.exp(-t / 0.007)) * 7 + b(x * Math.exp(-t / 0.003)) * 2.2 + (y - h(y, cut(1800))) * (Math.exp(-((t - 0.022) ** 2) / 0.0002) * 0.32 + Math.exp(-t / 0.035) * 0.12) * wet) * g * Math.min(1, (0.2 - t) * 30); }); };
/** And one that slides over it, as somebody brakes. */
export const skid = (dur = 0.35, g = 1, rnd = chance(107)) => { const a = ring(720, 0.9), b = ring(2300, 1), n = low(); return make(dur, (t) => { const x = rnd(), k = t / dur, grains = 0.55 + 14 * n(rnd(), 0.004); return (a(x) * 1.5 + b(x) * 0.7) * Math.max(0.1, grains) * Math.sin(Math.PI * k ** 0.45) * (1 - 0.5 * k) * 0.55 * g; }); };
/** One stroke of a wiper over a wet windscreen, and the click where it turns. */
export const wiper = (g = 1, rnd = chance(109)) => { const a = ring(520, 1.2), b = ring(1300, 1.4), c = ring(240, 3); return make(0.62, (t) => { const x = rnd(), k = Math.min(1, t / 0.52), rubs = Math.sin(Math.PI * k) ** 1.5 * (0.8 + 0.2 * Math.sin(TAU * 31 * t)); return ((a(x) * 0.8 + b(x) * 0.4) * rubs * 0.5 + c(x * (t > 0.52 ? Math.exp(-(t - 0.52) / 0.006) : 0)) * 3) * g; }); };
/** A car as you hear it from its seat: the engine far off through the dashboard, the tyres on a wet road. `from`, `to`: how fast it turns (0 to 1). */
export function cabin(dur, from = 0.3, to = 0.55, g = 1, rnd = chance(113)) {
  return [0, 1].map(() => {
    const a = low(), b = low(), h = low(), r = low(), r2 = low();
    let p = 0;
    return make(dur, (t) => {
      const rev = from + (to - from) * (t / dur);
      p = (p + (27 + 46 * rev) / SR) % 1;
      const x = rnd(), hums = Math.sin(TAU * p) * 0.5 + Math.sin(TAU * 2 * p + 0.6) * 0.42 + Math.sin(TAU * 4 * p + 1.1) * 0.16, tyres = b(a(x, cut(950)), cut(700)), y = r2(r(x, 0.35), 0.35);
      return ((tyres - h(tyres, cut(110))) * 0.5 + (y - tyres) * 0.05 + hums * 0.09) * g * Math.min(1, t * 8, (dur - t) * 8);
    });
  });
}
/** A hoof in the sand. */
export const hoof = (g = 1, rnd = chance(127)) => { const a = ring(88, 1.6), l = low(), l2 = low(); return make(0.22, (t) => { const x = rnd(); return (a(x * Math.exp(-t / 0.012)) * 10 + l2(l(x, 0.2), 0.2) * Math.exp(-t / 0.045) * 1.5 + Math.sin(TAU * (64 * t + 0.9 * (1 - Math.exp(-50 * t)))) * Math.exp(-t / 0.05) * 0.8) * g * Math.min(1, (0.22 - t) * 30); }); };
/** A bicycle's freewheel running, `from` and `to` clicks a second. */
export function freewheel(dur, from = 26, to = 44, g = 1, rnd = chance(131)) {
  const a = ring(3100, 9), b = ring(5200, 7);
  let p = 0, e = 0;
  return make(dur, (t) => {
    p += (from + (to - from) * (t / dur)) / SR;
    if (p >= 1) (p -= 1), (e = 0.7 + 0.3 * Math.abs(rnd()));
    e *= Math.exp(-1 / (0.0011 * SR));
    const x = rnd() * e;
    return (a(x) * 9 + b(x) * 5) * 0.22 * g * Math.min(1, t * 20, (dur - t) * 20);
  });
}
/** A dart in its board. */
export const dart = (g = 1, rnd = chance(47)) => { const a = ring(310, 3), b = ring(1250, 5); return make(0.2, (t) => { const x = rnd() * Math.exp(-t / 0.004); return (a(x) * 6 + b(x) * 2 + Math.sin(TAU * 820 * t) * Math.exp(-t / 0.03) * 0.05) * g * 1.5; }); };
/** One billiard ball against another. */
export const clack = (g = 1, rnd = chance(53)) => { const a = ring(2650, 14), b = ring(4300, 16); return make(0.12, (t) => (a(rnd() * Math.exp(-t / 0.0012)) * 26 + b(rnd() * Math.exp(-t / 0.001)) * 16) * g * 0.5); };
/** Paint that bursts: a pop, then wet. */
export const splat = (g = 1, n = 52, rnd = chance(59)) => { const l = low(), r = ring(1500, 1.2), wob = ring(640, 2.4); return make(0.28, (t) => { const x = rnd(); return (Math.sin(TAU * (hz(n) * t * (1 - 1.1 * t))) * Math.exp(-t / 0.028) * 0.75 + l(x, 0.5) * Math.exp(-t / 0.005) * 0.6 + r(x) * Math.exp(-t / 0.05) * 1.1 + wob(x) * Math.exp(-((t - 0.05) ** 2) / 0.0014) * 1.3) * g * 0.8; }); };
/** A paintball marker: a short dry puff. */
export const puff = (g = 1, rnd = chance(61)) => { const a = ring(520, 1.4), l = low(); return make(0.12, (t) => { const x = rnd(); return (a(x) * Math.exp(-t / 0.012) * 2.4 + l(x, 0.3) * Math.exp(-t / 0.006) * 0.8) * g; }); };
/** Someone who is no longer quite himself, far off: a voice low in the throat. */
export function groan(dur = 1.6, n = 40, g = 1, rnd = chance(67)) {
  const mouth = [ring(430, 5), ring(870, 7), ring(2300, 8)], l = low(), wander = low();
  let p = 0;
  return make(dur, (t) => {
    const x = t / dur, f = hz(n) * (1 + 0.16 * Math.sin(Math.PI * x) - 0.12 * x + 9 * wander(rnd(), 0.0005));
    p = (p + f / SR) % 1;
    const throat = (p < 0.42 ? Math.sin((Math.PI * p) / 0.42) ** 2 : 0) - 0.2 + l(rnd(), 0.3) * 0.35;
    return (mouth[0](throat) * 2.6 + mouth[1](throat) * 1.5 + mouth[2](throat) * 0.5) * Math.sin(Math.PI * x ** 0.7) * 1.2 * g;
  });
}
/** A fire in a stove: a soft roar and its crackles. */
export function fire(dur, g = 1, rnd = chance(71)) {
  const out = [0, 1].map(() => { const a = low(), b = low(); return make(dur, () => b(a(rnd(), cut(190)), cut(320)) * 0.5 * g); });
  for (let i = 0; i < dur * 7; i++) {
    const at = Math.floor((rnd() * 0.5 + 0.5) * dur * SR), v = 0.05 + 0.3 * (rnd() * 0.5 + 0.5) ** 4, side = rnd(), r = ring(1800 + 2600 * (rnd() * 0.5 + 0.5), 3);
    for (let k = 0; k < 700 && at + k < out[0].length; k++) { const s = r(rnd() * Math.exp(-k / 60)) * v * 5 * g; out[0][at + k] += s * (0.6 - side * 0.3), (out[1][at + k] += s * (0.6 + side * 0.3)); }
  }
  return out;
}
/** Birds in a garden: short calls, each its own way, some way off. */
export function birds(dur, many = 2.2, g = 1, rnd = chance(73)) {
  const out = [0, 1].map(() => new Float32Array(Math.round(dur * SR)));
  for (let i = 0; i < dur * many * 0.4; i++) {
    let at = (rnd() * 0.5 + 0.5) * dur;
    const f0 = 2600 + 2200 * (rnd() * 0.5 + 0.5), calls = 2 + Math.floor((rnd() * 0.5 + 0.5) * 5), side = rnd() * 0.7, v = 0.012 + 0.03 * (rnd() * 0.5 + 0.5), up = rnd() * 0.35, long = 0.05 + 0.07 * (rnd() * 0.5 + 0.5);
    for (let c = 0; c < calls; c++, at += long * (1.5 + 0.5 * rnd())) {
      let p = 0;
      const i0 = Math.floor(at * SR), n = Math.floor(long * SR);
      for (let k = 0; k < n && i0 + k < out[0].length; k++) { const x = k / n; p += (f0 * (1 + up * x + 0.06 * Math.sin(x * 40))) / SR; const s = Math.sin(TAU * p) * Math.sin(Math.PI * x) ** 2 * v * g; out[0][i0 + k] += s * (1 - side), (out[1][i0 + k] += s * (1 + side)); }
    }
  }
  return out;
}
/** Crickets of a summer night: each its own note and its own beat, near and far. */
export function crickets(dur, many = 6, g = 1, rnd = chance(79)) {
  const out = [0, 1].map(() => new Float32Array(Math.round(dur * SR))), u = () => rnd() * 0.5 + 0.5;
  for (let i = 0; i < many; i++) {
    const f = 4000 + 900 * u(), gap = 0.45 + 0.35 * u(), side = rnd() * 0.8, v = 0.005 + 0.016 * u() ** 2, beats = 3 + Math.floor(2 * u());
    for (let at = u() * gap; at < dur; at += gap * (1 + 0.06 * rnd()))
      for (let b = 0; b < beats; b++) {
        const i0 = Math.floor((at + b * 0.043) * SR), n = Math.floor(0.027 * SR), loud = v * g * (0.6 + 0.4 * u());
        for (let k = 0; k < n && i0 + k < out[0].length; k++) { const s = Math.sin((TAU * f * k) / SR) * Math.sin((Math.PI * k) / n) ** 2 * loud; out[0][i0 + k] += s * (1 - side), (out[1][i0 + k] += s * (1 + side)); }
      }
  }
  return out;
}
/** A front door that opens: its latch goes back, and the leaf comes out of its frame. */
export const latch = (g = 1, rnd = chance(83)) => { const a = ring(1750, 8), b = ring(3100, 10), l = low(), h = low(); return make(0.7, (t) => { const x = rnd(), late = t - 0.09; return (a(x * Math.exp(-t / 0.002)) * 9 + b(late > 0 ? x * Math.exp(-late / 0.0016) : 0) * 7 + (late > 0 ? l(x, 0.03) * Math.exp(-late / 0.05) * 2.2 + h(x, 0.12) * Math.sin(Math.PI * Math.min(1, late / 0.6)) ** 2 * 0.05 : 0)) * g * 0.5; }); };

// ---- The desk ------------------------------------------------------------------------------------------------------------
/** A Fourier transform in place (n a power of two). */
function fft(re, im, back = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]];
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, a = ((back ? 1 : -1) * TAU) / len, cosT = new Float64Array(half), sinT = new Float64Array(half);
    for (let k = 0; k < half; k++) (cosT[k] = Math.cos(a * k)), (sinT[k] = Math.sin(a * k));
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < half; k++) {
        const p = i + k, q = p + half, xr = re[q] * cosT[k] - im[q] * sinT[k], xi = re[q] * sinT[k] + im[q] * cosT[k];
        (re[q] = re[p] - xr), (im[q] = im[p] - xi), (re[p] += xr), (im[p] += xi);
      }
  }
  if (back) for (let i = 0; i < n; i++) (re[i] /= n), (im[i] /= n);
}
/** `x` as it sounds in a room whose answer to one clap is `room`. */
export function echo(x, room) {
  let size = 1;
  while (size < room.length * 2) size <<= 1;
  size = Math.max(size, 1 << 16);
  const hop = size - room.length, out = new Float32Array(x.length), hr = new Float64Array(size), hi = new Float64Array(size);
  hr.set(room);
  fft(hr, hi);
  for (let at = 0; at < x.length; at += hop) {
    const re = new Float64Array(size), im = new Float64Array(size), part = x.subarray(at, at + hop);
    if (!part.some((v) => v)) continue;
    re.set(part);
    fft(re, im);
    for (let k = 0; k < size; k++) [re[k], im[k]] = [re[k] * hr[k] - im[k] * hi[k], re[k] * hi[k] + im[k] * hr[k]];
    fft(re, im, true);
    for (let k = 0; k < size && at + k < out.length; k++) out[at + k] += re[k];
  }
  return out;
}
/** A room's answer to a clap: the first walls, then ever more echoes, their high tones gone first. `seconds`: until it is 60 dB down. */
export function hall(seconds = 2.2, { before = 0.018, dark = 0.5 } = {}, rnd = chance(101)) {
  return [0, 1].map((side) => {
    const out = new Float32Array(Math.round((before + seconds * 1.15) * SR)), a = low(), h = low(), i0 = Math.round(before * SR);
    let sum = 0;
    for (let i = i0; i < out.length; i++) {
      const t = (i - i0) / SR, x = a(rnd(), cut(9000 * (1 - dark) * Math.exp((-2.6 * t) / seconds) + 650));
      out[i] = (x - h(x, cut(170))) * Math.exp((-6.9 * t) / seconds) * Math.min(1, 0.25 + t * 26);
    }
    for (const [ms, v] of [[11, 0.5], [17, -0.42], [23, 0.36], [31, -0.3], [41, 0.24]]) out[Math.round((before * 0.4 + (ms + side * 2.3) / 1000) * SR)] += v * 0.5;
    for (const v of out) sum += v * v;
    const g = 1 / Math.sqrt(sum);
    return out.map((v) => v * g);
  });
}

/** Loudness of a stereo sound as it is heard, in LUFS (ITU-R BS.1770-4, with its gates). */
export function loudness(L, R) {
  const weigh = (x) => {
    const two = (b0, b1, b2, a1, a2) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return (v) => { const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; (x2 = x1), (x1 = v), (y2 = y1), (y1 = y); return y; }; };
    const head = two(1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), rlb = two(1, -2, 1, -1.99004745483398, 0.99007225036621);
    return x.map((v) => rlb(head(v)));
  };
  const l = weigh(L), r = weigh(R), size = Math.round(0.4 * SR), hop = size / 4, blocks = [];
  for (let i = 0; i + size <= l.length; i += hop) { let s = 0; for (let k = i; k < i + size; k++) s += l[k] * l[k] + r[k] * r[k]; blocks.push(s / size); }
  const lufs = (v) => -0.691 + 10 * Math.log10(v), mean = (b) => b.reduce((s, v) => s + v, 0) / b.length;
  const heard = blocks.filter((v) => lufs(v) > -70);
  if (!heard.length) return -Infinity;
  const gate = lufs(mean(heard)) - 10;
  return lufs(mean(heard.filter((v) => lufs(v) > gate)));
}

/**
 * The desk for `seconds` of sound. put(at, sound, { gain, pan (-1 left to 1 right), hall (how much goes into the room), soft }):
 * `soft` ones go down a little under each beat told with `beat(at)`. mix() gives [left, right] at `lufs`, never over `top` (dBFS).
 */
export function desk(seconds, { room = hall() } = {}) {
  const n = Math.ceil(seconds * SR), two = () => [new Float32Array(n), new Float32Array(n)];
  const dry = two(), soft = two(), wet = two(), beats = [];
  return {
    seconds,
    beat: (at) => beats.push(at),
    put(at, sound, { gain = 1, pan = 0, hall: send = 0, soft: under = false } = {}) {
      const s = Array.isArray(sound) ? sound : [sound, sound], i0 = Math.round(at * SR), to = under ? soft : dry;
      const sides = Array.isArray(sound) ? [Math.min(1, 1 - pan), Math.min(1, 1 + pan)] : [Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2, Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2];
      for (const c of [0, 1]) for (let i = Math.max(0, -i0), k = i0 + i; i < s[c].length && k < n; i++, k++) {
        const v = s[c][i] * gain * sides[c];
        to[c][k] += v;
        if (send) wet[c][k] += v * send;
      }
    },
    mix({ lufs = -14, top = -1.2, fadeIn = 0.004, fadeOut = 0.4, duck = 0.45, press = 0.35 } = {}) {
      const under = new Float32Array(n).fill(1);
      for (const at of beats) for (let i = Math.max(0, Math.round(at * SR)), k = 0; k < SR * 0.4 && i < n; i++, k++) under[i] = Math.min(under[i], 1 - duck * Math.exp(-k / SR / 0.11));
      const out = [0, 1].map((c) => { const w = echo(wet[c], room[c]), h = low(), rumble = cut(26); return w.map((v, i) => { const x = v + dry[c][i] + soft[c][i] * under[i]; return x - h(x, rumble); }); });
      // The whole pressed together a little, as a mastering desk does: loud moments down, by how loud both sides are.
      const slow = low();
      for (let i = 0; i < n; i++) {
        const e = slow(out[0][i] ** 2 + out[1][i] ** 2, 0.0006), over = Math.max(0, 10 * Math.log10(e + 1e-12) + 20), g = 10 ** ((-press * over) / 20);
        (out[0][i] *= g), (out[1][i] *= g);
      }
      for (let turn = 0; turn < 3; turn++) {
        const g = 10 ** ((lufs - loudness(...out)) / 20);
        for (const o of out) for (let i = 0; i < n; i++) o[i] *= g;
        limit(out, 10 ** (top / 20));
      }
      for (const o of out) for (let i = 0; i < n; i++) o[i] *= Math.min(1, i / SR / fadeIn, (n - i) / SR / fadeOut);
      return out;
    },
  };
}
/** Nothing over `top`: it is turned down 4 ms before a peak comes and up again slowly after it. */
function limit([L, R], top) {
  const n = L.length, ahead = Math.round(0.004 * SR), g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = Math.min(1, top / Math.max(top, Math.abs(L[i]), Math.abs(R[i])));
  // The least of the next 4 ms, then smoothed over as long.
  const least = new Float32Array(n), q = [];
  for (let i = n - 1; i >= 0; i--) { while (q.length && g[q.at(-1)] >= g[i]) q.pop(); q.push(i); while (q[0] > i + ahead) q.shift(); least[i] = g[q[0]]; }
  let hold = 1, sum = 0;
  const up = 1 - Math.exp(-1 / (0.09 * SR)), line = new Float32Array(ahead + 1).fill(1);
  sum = ahead + 1;
  for (let i = 0, p = 0; i < n; i++, p = (p + 1) % (ahead + 1)) {
    hold = least[i] < hold ? least[i] : hold + (least[i] - hold) * up;
    sum += hold - line[p];
    line[p] = hold;
    const k = Math.min(sum / (ahead + 1), 1);
    (L[i] *= k), (R[i] *= k);
    if (Math.abs(L[i]) > top) L[i] = Math.sign(L[i]) * top;
    if (Math.abs(R[i]) > top) R[i] = Math.sign(R[i]) * top;
  }
}
/** A 48 kHz stereo WAV of 24 bits. */
export function write(file, [L, R]) {
  const n = L.length, b = Buffer.alloc(44 + n * 6);
  b.write('RIFF', 0), b.writeUInt32LE(36 + n * 6, 4), b.write('WAVEfmt ', 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24), b.writeUInt32LE(SR * 6, 28), b.writeUInt16LE(6, 32), b.writeUInt16LE(24, 34), b.write('data', 36), b.writeUInt32LE(n * 6, 40);
  for (let i = 0; i < n; i++) for (const [c, x] of [L, R].entries()) b.writeIntLE(Math.max(-8388608, Math.min(8388607, Math.round(x[i] * 8388607))), 44 + i * 6 + c * 3, 3);
  writeFileSync(file, b);
}
