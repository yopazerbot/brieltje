import type * as THREE from 'three';
import { BAUBLES } from '../../shared/baubles.mjs';
import { CHALETS } from '../../shared/christmasMarket.mjs';
import { atStall } from '../../shared/marketPeople.mjs';
import { music } from '../music';
import { sound } from '../sound';
import { puff, ring, type At } from '../toys/tones';
import { seeded } from './firShoot';
import { COUNTER, FLOOR, MUSIC_BOX } from './marketShape';
import { stands } from './marketStands';
import { CAROLS, carolAt, REST_S, WIND_S } from './marketTunes';
import { mood } from './mood';
import { wind } from './wind';

/**
 * What is heard of the Christmas market from close by, all of it made in code and soft: the pan of fat that seethes, the
 * pot of chocolate that simmers, the sellers at their work in time with their hands (world/marketPeople.ts says how far
 * they are: a ladle run back into the pot, a fork on the waffle iron, sugar shaken, smoutebollen tumbling into the bowl),
 * people talking without a word, a spoon round in one of their mugs, a small brass bell now and then, the wind in the big
 * fir (as hard as it blows there: world/wind.ts), and on the last counter a music box with four old carols
 * (world/marketTunes.ts; everybody hears the same one). Each is gone some 15 m from where it comes from. All of it is of
 * the world (sound.ts `at`), and the music box follows the Music setting on top. Brought in by world/christmas.ts the
 * first time you come near, never on a phone.
 */

/** Their levels, as the café's (world/cafeSounds.ts). */
const FAT = 0.1, POT = 0.09, TALK = 0.1, FIR = 0.09, BOX = 0.06, BELL = 0.03, SPOON = 0.02;
/** From here on out of hearing (m from the market's middle; its furthest sound lies 7 m from that). */
const REACH = 24;
/** s that the music box's notes are given to the sound's clock ahead of time. */
const AHEAD = 0.35;
const RATE = 32000, TALK_RATE = 16000, TINE_RATE = 44100;
/** The note the comb's one sample is of. */
const TINE = 84;

/** Heard whole up to `a` m, not at all from `b` on. */
const within = (d: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (d - a) / (b - a)));
  return 1 - t * t * (3 - 2 * t);
};
type Samples = Float32Array<ArrayBuffer>;
/** A loop without a seam: its last `n` samples faded into its first, and cut off. */
function seamless(d: Samples, n: number): Samples {
  const long = d.length - n;
  for (let i = 0; i < n; i++) d[i] = d[i] * (i / n) + d[long + i] * (1 - i / n);
  return d.subarray(0, long);
}

/** Five seconds of fat with something frying in it: a thin hiss that breathes, and bubbles that burst, a second a step. */
function* seething(): Generator<void, Samples> {
  const long = 5, d = new Float32Array(RATE * long), rnd = seeded(41);
  let low = 0;
  for (let i = 0; i < d.length; i++) {
    const n = rnd() * 2 - 1, t = (i / d.length) * Math.PI * 2;
    low += 0.42 * (n - low);
    d[i] = (n - low) * 0.17 * (0.75 + 0.16 * Math.sin(t * 2 + 1) + 0.09 * Math.sin(t * 5));
  }
  for (let s = 0; s < long; s++) {
    yield;
    for (let k = 0; k < 170; k++) {
      const from = Math.floor((s + rnd()) * RATE), high = rnd(), loud = (0.02 + 0.5 * rnd() ** 6) * (0.45 + 0.55 * high), f = (700 + 4600 * high) / RATE, last = (0.0014 + 0.005 * rnd()) * RATE;
      for (let i = 0; i < last * 5 && from + i < d.length; i++) d[from + i] += loud * Math.sin(2 * Math.PI * f * i * (1 + i / last / 14)) * Math.exp(-i / last);
    }
  }
  return seamless(d, RATE * 0.25);
}

/** Six seconds of thick chocolate kept just under the boil: slow bubbles that rise and open in a copper pot, over a small flame. */
function* simmering(): Generator<void, Samples> {
  const long = 6, d = new Float32Array(TALK_RATE * long), rnd = seeded(77);
  let low = 0, lower = 0;
  for (let i = 0; i < d.length; i++) {
    low += 0.17 * (rnd() * 2 - 1 - low);
    lower += 0.035 * (low - lower);
    d[i] = (low - lower) * 0.09;
  }
  yield;
  for (let t = 0; t < long - 0.1; t += 0.03 + 0.34 * rnd() ** 2) {
    // A bubble near the top sounds higher and higher, until it is open.
    const from = Math.floor(t * TALK_RATE), f = 150 + 210 * rnd(), last = (0.016 + 0.04 * rnd()) * TALK_RATE, loud = 0.06 + 0.42 * rnd() ** 3;
    let phase = 0;
    for (let i = 0; i < last * 6 && from + i < d.length; i++) {
      phase += (2 * Math.PI * f * (1 + (0.5 * i) / last)) / TALK_RATE;
      d[from + i] += loud * Math.sin(phase) * Math.exp(-i / last) * Math.min(1, i / 60);
    }
  }
  return seamless(d, TALK_RATE * 0.3);
}

/** Eight seconds of air through needles: not the rattle of leaves, one broad breath that never quite stands still. */
function* soughing(): Generator<void, Samples> {
  const long = 8, d = new Float32Array(TALK_RATE * long), rnd = seeded(23);
  let high = 0, low = 0;
  for (let i = 0; i < d.length; i++) {
    if (i % 32000 === 31999) yield;
    const t = (i / d.length) * Math.PI * 2;
    high += 0.62 * (rnd() * 2 - 1 - high);
    low += 0.2 * (high - low);
    d[i] = (high - low) * 0.75 * (0.7 + 0.18 * Math.sin(t * 3 + 0.6) + 0.12 * Math.sin(t * 7 + 2));
  }
  return seamless(d, TALK_RATE * 0.5);
}

/**
 * Twelve seconds of five people at a market talking through each other, no word of it: a buzz at a voice's pitch that rises
 * and falls, its mouth opening and closing on each syllable, in phrases with pauses between. Half a second of one voice a step.
 */
function* talking(): Generator<void, Samples> {
  const long = 12, d = new Float32Array(TALK_RATE * long);
  for (const [v, [pitch, loud]] of ([[104, 1], [132, 0.8], [188, 0.8], [214, 0.65], [272, 0.4]] as const).entries()) {
    const rnd = seeded(300 + v * 17);
    let phase = 0, open = 0, i = 0;
    for (let t = rnd() * 2.5; t < long - 0.6; t += 0.7 + rnd() * 2.6) {
      const syllables = 4 + Math.floor(rnd() * 11), rise = rnd() < 0.3 ? 0.22 : -0.16, whole = syllables * 0.19;
      const start = t;
      for (let k = 0; k < syllables && t < long - 0.3; k++) {
        const len = 0.13 + rnd() * 0.12, stress = 0.45 + 0.55 * rnd(), mouth = 330 + 430 * rnd(), accent = 0.1 * (rnd() - 0.3);
        for (i = Math.floor(t * TALK_RATE); i < (t + len) * TALK_RATE; i++) {
          const u = (i / TALK_RATE - t) / len, f = pitch * (1 + rise * ((i / TALK_RATE - start) / whole - 0.4) + accent * Math.sin(u * Math.PI));
          phase += (2 * Math.PI * f) / TALK_RATE;
          open += 0.004 * (mouth - open);
          let s = 0;
          for (let h = 1; h <= 7; h++) s += (Math.sin(phase * h) / h) * (0.35 + 1.9 * Math.exp(-(((h * f - open) / 210) ** 2)));
          d[i] += s * loud * stress * Math.max(0, Math.sin(Math.PI * Math.min(1, u * 1.15))) ** 0.8 * 0.13;
        }
        t += len + 0.012;
        if (k % 3 === 2) yield;
      }
    }
    yield;
  }
  return seamless(d, TALK_RATE * 0.5);
}

/** Two seconds of a tooth of a steel comb plucked, in its small wooden box. */
function plucked(): Samples {
  const d = new Float32Array(TINE_RATE * 2.2), rnd = seeded(9), f = 1046.5 / TINE_RATE;
  // How high beside its note, how loud, and how long it rings (s): a bar held at one end has its next tone far up.
  const tones = [[1, 0.72, 0.42], [1.0016, 0.3, 1.0], [2.003, 0.045, 0.2], [6.27, 0.13, 0.055], [9.8, 0.03, 0.02]];
  for (let i = 0; i < d.length; i++) {
    const t = i / TINE_RATE;
    let s = (rnd() * 2 - 1) * 0.14 * Math.exp(-t / 0.0012) + 0.11 * Math.sin(2 * Math.PI * 330 * t) * Math.exp(-t / 0.011);
    for (const [k, loud, last] of tones) s += loud * Math.sin(2 * Math.PI * f * k * i) * Math.exp(-t / last);
    d[i] = s * Math.min(1, t / 0.0006) * Math.min(1, (2.2 - t) / 0.2);
  }
  return d;
}

/** A spoon against an enamel mug, steel under glass: `rings` how long, short in a full one that is held, longer on its rim. */
function struck(rings: number): Samples {
  const long = 0.5, d = new Float32Array(TINE_RATE * long), rnd = seeded(61);
  // Hz, how loud, how long (s): a cup's tones are not in tune with each other.
  const tones = [[2350, 0.5, 0.055], [2391, 0.3, 0.05], [4020, 0.4, 0.034], [6180, 0.28, 0.02], [9050, 0.16, 0.011]];
  for (let i = 0; i < d.length; i++) {
    const t = i / TINE_RATE;
    let s = (rnd() * 2 - 1) * 0.35 * Math.exp(-t / 0.0009);
    for (const [f, loud, last] of tones) s += loud * Math.sin(2 * Math.PI * f * t + f) * Math.exp(-t / (last * rings));
    d[i] = s * Math.min(1, t / 0.0003) * Math.min(1, (long - t) / 0.05);
  }
  return d;
}

let data: { fat: Samples; pot: Samples; talk: Samples; fir: Samples; tine: Samples; tings: Samples[] } | null = null;
/** The samples, made in the browser's idle time a little at a time. */
function prepare(): void {
  const idle = (fn: (d?: IdleDeadline) => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 50));
  const making = [seething(), simmering(), talking(), soughing()], made: Samples[] = [];
  const run = (deadline?: IdleDeadline) => {
    do {
      const step = making[made.length].next();
      if (step.done) made.push(step.value);
      if (made.length === making.length) {
        const [fat, pot, talk, fir] = made;
        data = { fat, pot, talk, fir, tine: plucked(), tings: [struck(0.5), struck(2.2)] };
        return;
      }
    } while ((deadline?.timeRemaining() ?? 0) > 5);
    idle(run);
  };
  idle(run);
}

const r = Math.random;
/** What is heard of the sellers' work, `k` how loud where you are. */
const HEARD = {
  /** The ladle against the copper */
  ladle: (at: At, k: number) => (ring(at, 1240 + r() * 90, 1225, 0.016 * k, 0.16), ring(at, 2890, 2870, 0.007 * k, 0.09), puff(at, 700, 1.2, 0.012 * k, 0.03, 0.14)),
  /** Chocolate poured from it */
  pour: (at: At, k: number) => {
    puff(at, 620, 1.6, 0.03 * k, 0.08, 0.62, 0, 980);
    for (let i = 0; i < 7; i++) ring(at, 380 + r() * 340, 640 + r() * 500, 0.012 * k, 0.05, 0.06 + i * 0.085 + r() * 0.03);
  },
  mug: (at: At, k: number) => (ring(at, 1890, 1875, 0.014 * k, 0.2), ring(at, 3150, 3120, 0.008 * k, 0.12)),
  /** The fork against the iron */
  fork: (at: At, k: number) => (ring(at, 1530 + r() * 120, 1500, 0.01 * k, 0.09), ring(at, 3870, 3840, 0.006 * k, 0.05), puff(at, 1900, 1.4, 0.014 * k, 0.002, 0.03)),
  /** A waffle let go by the hot plates */
  sizzle: (at: At, k: number) => (puff(at, 5200, 0.7, 0.028 * k, 0.12, 1.5, 0, 3600), puff(at, 7600, 0.9, 0.014 * k, 0.05, 0.9, 0.1)),
  /** A waffle on the pile, or something set down on wood */
  pat: (at: At, k: number) => puff(at, 260, 1.1, 0.07 * k, 0.004, 0.06),
  /** Sugar out of a tin */
  sugar: (at: At, k: number) => {
    for (let i = 0; i < 9; i++) puff(at, 5600 + r() * 900, 1.3, 0.011 * k, 0.03, 0.08, i * 0.166 * 2);
  },
  paper: (at: At, k: number) => {
    for (let i = 0; i < 6; i++) puff(at, 2800 + r() * 3200, 0.9, (0.006 + r() * 0.012) * k, 0.003, 0.03, i * 0.045 + r() * 0.03);
  },
  /** The skimmer up out of the fat: it seethes up and drips */
  lift: (at: At, k: number) => (puff(at, 4600, 0.6, 0.026 * k, 0.15, 1.1, 0, 6200), puff(at, 1500, 2.2, 0.012 * k, 0.01, 0.05, 0.7), puff(at, 1800, 2.2, 0.01 * k, 0.01, 0.05, 1.0)),
  /** Six of them into the steel bowl */
  tumble: (at: At, k: number) => {
    for (let i = 0; i < 6; i++) puff(at, 230 + r() * 120, 1.3, 0.045 * k, 0.003, 0.05, i * 0.07 + r() * 0.03);
    ring(at, 905, 890, 0.009 * k, 0.25, 0.02);
  },
  /** Glass against glass, very lightly */
  glass: (at: At, k: number) => (ring(at, 4150 + r() * 500, 4140, 0.007 * k, 0.14), ring(at, 6900, 6880, 0.004 * k, 0.07)),
};
type Heard = keyof typeof HEARD;
/** By chalet: how long the seller's round of work lasts, what is heard at which second of it, and of serving somebody (world/marketPeople.ts). */
const WORK: readonly { round: number; idle: readonly [number, Heard][]; serve: readonly [number, Heard][] }[] = [
  { round: 15, idle: [[3.2, 'ladle'], [7.6, 'ladle'], [11, 'pour'], [12.7, 'ladle']], serve: [[2, 'mug'], [3.4, 'ladle'], [4.3, 'pour'], [6.2, 'pour'], [7.4, 'ladle']] },
  { round: 17, idle: [[1.2, 'fork'], [1.8, 'sizzle'], [5.8, 'pat'], [8.9, 'sugar'], [15.1, 'fork'], [15.4, 'sizzle']], serve: [[2, 'paper'], [4.3, 'sugar']] },
  { round: 16, idle: [[8.7, 'lift'], [12.3, 'tumble']], serve: [[1.8, 'paper'], [3, 'lift'], [4.3, 'paper'], [5.6, 'lift'], [6.5, 'paper']] },
  { round: 13, idle: [[2.1, 'glass'], [9.6, 'pat']], serve: [[2, 'glass']] },
];

interface Live { c: AudioContext; fat: GainNode; pot: GainNode; talk: GainNode[]; fir: GainNode; needles: AudioParam; box: GainNode; tine: AudioBuffer; tings: AudioBuffer[]; sources: AudioBufferSourceNode[] }

export class MarketSounds {
  private live: Live | null = null;
  private readonly places: At[];
  private readonly middle: At;
  private readonly box: At;
  private readonly fir: At;
  private was = CHALETS.map(() => ({ serve: false, u: 0 }));
  private bellIn = 20;
  private spoonIn = 5;
  private asked = false;
  /** The carol that is on, its next note, and when it began on the sound's clock (s) */
  private carol = -1;
  private next = 0;
  private from = 0;
  private click = 0;

  constructor() {
    const over = (i: number, u: number, v: number): At => {
      const [x, z] = atStall(CHALETS[i], u, v);
      return { x, y: stands.floors[i] - FLOOR + COUNTER + 0.12, z };
    };
    this.places = [over(0, -0.38, -0.05), over(1, -0.3, -0.05), over(2, -0.35, -0.06), over(3, 0.2, -0.05)];
    this.box = over(3, ...MUSIC_BOX);
    this.middle = { x: CHALETS[0].x + 3, y: stands.floors[0] + 1.4, z: (CHALETS[0].z + CHALETS[3].z) / 2 };
    this.fir = { ...BAUBLES.tree, y: this.middle.y + 2 };
    prepare();
    // In a hidden tab nothing moves, so nothing is heard; `update` starts it again.
    document.addEventListener('visibilitychange', () => document.hidden && this.stop());
  }

  /** Each frame: `ear` where you hear from, `on` whether the market stands. */
  update(dt: number, ear: THREE.Vector3, on: boolean): void {
    const far = (p: At) => Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z);
    const c = on && data && far(this.middle) < REACH && (navigator.userActivation?.hasBeenActive ?? true) ? sound.context() : null;
    if (this.live && this.live.c !== c) this.stop();
    if (!c) return;
    const live = (this.live ??= this.start(c));
    if (!live) return;
    const t = c.currentTime, set = (g: GainNode, v: number, s: number) => g.gain.setTargetAtTime(v, t, s);
    set(live.fat, FAT * within(far(this.places[2]), 2, 12), 0.2);
    set(live.pot, POT * within(far(this.places[0]), 1.5, 9), 0.2);
    live.talk.forEach((g, i) => set(g, TALK * Math.min(1, stands.guests / 6) * within(Math.hypot(ear.x - this.middle.x, ear.z - this.middle.z - (i ? 3 : -3)), 4, 15), 0.6));
    // The fir breathes with the gusts that roll over the square, louder and higher; under snow it is quieter.
    const gust = wind.gust(this.fir.x, this.fir.z);
    set(live.fir, FIR * (0.12 + 0.88 * gust) * (1 - 0.5 * mood.snow) * within(far(this.fir), 5, 15), 0.5);
    live.needles.setTargetAtTime(900 + 3200 * Math.min(1.4, gust), t, 0.5);
    this.sellers(far);
    if ((this.spoonIn -= dt) < 0) {
      const { mugs } = stands, i = 3 * Math.floor((r() * mugs.length) / 3), at = { x: mugs[i], y: mugs[i + 1], z: mugs[i + 2] };
      this.spoonIn = mugs.length ? 7 + r() * 16 : 2;
      const k = mugs.length ? within(far(at), 3, 12) : 0;
      if (k > 0.02) this.spoon(live, at, k);
    }
    this.play(live, far(this.box));
    this.bellIn -= dt;
    // Your own is ready: a ding; and now and then for somebody else.
    const ask = !!stands.ask;
    if (this.bellIn < 0 || (this.asked && !ask)) {
      if (this.bellIn < 0) this.bellIn = 50 + r() * 70;
      this.bell(this.places[Math.floor(r() * 3)], within(far(this.middle), 4, 15));
    }
    this.asked = ask;
  }

  /** A spoon round in somebody's mug, and tapped off on its rim. */
  private spoon({ c, tings }: Live, at: At, k: number): void {
    const out = sound.at(at.x, at.y, at.z, 2.5), turns = 4 + Math.floor(r() * 5), pace = 0.24 + r() * 0.07;
    if (!out) return;
    const tap = (which: 0 | 1, loud: number, when: number) => {
      const src = c.createBufferSource(), g = c.createGain();
      src.buffer = tings[which];
      src.playbackRate.value = which ? 1.02 : 0.94 + 0.12 * r();
      g.gain.value = SPOON * loud * k;
      src.connect(g).connect(out);
      src.onended = () => g.disconnect();
      src.start(c.currentTime + when);
    };
    for (let i = 0; i < turns; i++) tap(0, 0.4 + 0.6 * r(), i * pace + r() * 0.05);
    tap(1, 0.9, turns * pace + 0.2);
    tap(1, 0.6, turns * pace + 0.38);
  }

  private bell(at: At, k: number): void {
    if (k < 0.02) return;
    const f = 2217 + r() * 30;
    for (const again of [0, 0.19]) for (const [up, loud, last] of [[1, 1, 1.3], [2.02, 0.35, 0.8], [2.74, 0.5, 0.5], [5.3, 0.22, 0.22]]) ring(at, f * up, f * up * 0.998, BELL * k * loud * (again ? 0.6 : 1), last, again);
  }

  /** The sellers' work, in time with their hands. */
  private sellers(far: (p: At) => number): void {
    WORK.forEach(({ round, idle, serve }, i) => {
      const { t, s } = stands.work[i], was = this.was[i], serving = s >= 0, u = serving ? s : ((t % round) + round) % round;
      const k = within(far(this.places[i]), 3, 13);
      if (k > 0.02 && was.serve === serving && u > was.u && u - was.u < 1) for (const [at, what] of serving ? serve : idle) if (at > was.u && at <= u) HEARD[what](this.places[i], k);
      (was.serve = serving), (was.u = u);
    });
  }

  /** The music box, a little ahead of time on the sound's own clock; where the shared clock is in its round of carols. */
  private play({ c, box, tine }: Live, far: number): void {
    const loud = Math.min(1, 2 * music.level) * within(far, 5, 16), now = c.currentTime;
    box.gain.setTargetAtTime(BOX * loud, now, 0.15);
    const { i, t } = carolAt(Date.now() / 1000), { plucks, long } = CAROLS[i];
    if (i !== this.carol || Math.abs(now - t - this.from) > 0.09) {
      (this.carol = i), (this.from = now - t), (this.click = 0);
      this.next = plucks.findIndex((p) => p.at > t);
      if (this.next < 0) this.next = plucks.length;
    }
    for (; this.next < plucks.length && plucks[this.next].at < t + AHEAD; this.next++) {
      if (loud < 0.01) continue;
      const { at, n, hard } = plucks[this.next], when = Math.max(now, this.from + at);
      const src = c.createBufferSource(), g = c.createGain();
      src.buffer = tine;
      src.playbackRate.value = 2 ** ((n - TINE) / 12) * (1 + (((n * 37) % 11) - 5) * 0.00025); // no comb is quite in tune
      g.gain.setValueAtTime(hard * (0.9 + 0.2 * r()), when);
      g.gain.setTargetAtTime(0, when + 1.9, 0.3);
      src.connect(g).connect(box);
      src.onended = () => g.disconnect();
      src.start(when);
      src.stop(when + 3.2);
    }
    // Wound up again for the next one: its ratchet, turn by turn.
    const left = long + REST_S - t;
    if (left < WIND_S + 0.6 && left > 0.6 && loud > 0.01 && now > this.click) {
      const turn = (left * 1.6) % 1;
      if (turn > 0.3) puff(this.box, 3300, 3, 0.012 * loud, 0.001, 0.012);
      this.click = now + 0.055;
    }
  }

  private start(c: AudioContext): Live | null {
    const buffer = (d: Samples, rate: number) => {
      const b = c.createBuffer(1, d.length, rate);
      b.copyToChannel(d, 0);
      return b;
    };
    const sources: AudioBufferSourceNode[] = [];
    // `precise` for what comes from one spot (sound.ts `at`)
    const loop = (d: Samples, from: number, at: At, ref: number, low: number, precise = true, rate = 1): { g: GainNode; f: BiquadFilterNode } => {
      const b = buffer(d, from);
      const src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      src.buffer = b;
      src.loop = true;
      src.playbackRate.value = rate;
      f.type = 'lowpass';
      f.frequency.value = low;
      g.gain.value = 0;
      src.connect(f).connect(g).connect(sound.at(at.x, at.y, at.z, ref, precise)!);
      src.start(0, Math.random() * b.duration);
      sources.push(src);
      return { g, f };
    };
    const { fat, pot, talk, fir, tine, tings } = data!, { x, y, z } = this.middle, box = c.createGain();
    box.gain.value = 0;
    box.connect(sound.at(this.box.x, this.box.y, this.box.z, 2.4)!);
    this.carol = -1;
    const tree = loop(fir, TALK_RATE, this.fir, 5, 1500, false);
    return {
      c, box, sources, tine: buffer(tine, TINE_RATE), tings: tings.map((d) => buffer(d, TINE_RATE)),
      fat: loop(fat, RATE, this.places[2], 1.8, 9000).g,
      pot: loop(pot, TALK_RATE, this.places[0], 1.4, 2400).g,
      // The same talk twice, at other places in it and a little higher: more people than there are.
      talk: [loop(talk, TALK_RATE, { x, y, z: z - 3 }, 4, 900, false).g, loop(talk, TALK_RATE, { x: x - 1.5, y, z: z + 3 }, 4, 900, false, 1.09).g],
      fir: tree.g, needles: tree.f.frequency,
    };
  }

  /** Out of hearing, or the sound switched off. */
  private stop(): void {
    const { live } = this;
    this.live = null;
    if (!live) return;
    const t = live.c.currentTime;
    for (const g of [live.fat, live.pot, live.fir, live.box, ...live.talk]) g.gain.setTargetAtTime(0, t, 0.08);
    for (const s of live.sources) {
      s.stop(t + 0.5);
      s.onended = () => s.disconnect();
    }
  }
}
