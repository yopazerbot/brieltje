import type * as THREE from 'three';
import { sound } from '../sound';

/**
 * What a LAN party sounds like, made in code (no files): fifteen people at their keys and mice, the fans of the machines, a murmur
 * of voices without words, soft music from the stage, and a short cheer when something goes right. In the hall all of it, softly;
 * at its door and its windows what comes through. The samples are made once, a little at a time, in the browser's idle time.
 */

const RATE = 24000;
/** Their levels in the hall */
const KEYS = 0.115, FANS = 0.034, VOICES = 0.075, MUSIC = 0.085, CHEER = 0.18;
/** m: how far off the door they are still heard, and how loud there against inside: the door open, or shut */
const DOOR = 11, OPEN = 0.5, SHUT = 0.2;

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Samples = Float32Array<ArrayBuffer>;
/** The ends of a loop faded into each other over `n` samples. */
function seamless(d: Samples, n: number): Samples {
  const out = d.slice(0, d.length - n);
  for (let i = 0; i < n; i++) out[i] = d[i] * (i / n) + d[d.length - n + i] * (1 - i / n);
  return out;
}

/** Nine seconds of a room full of keyboards: runs of keys, single ones, mice that click once or twice; near ones and far ones. */
function* keys(): Generator<void, Samples> {
  const rnd = seeded(20270220), d = new Float32Array(RATE * 9);
  const tap = (at: number, loud: number, dull: number) => {
    const start = Math.floor(at * RATE), low = 170 + 160 * rnd(), high = 1500 + 2300 * rnd() * (1 - dull * 0.6);
    for (let i = 0; i < RATE * 0.035 && start + i < d.length; i++) {
      const s = i / RATE;
      d[start + i] += loud * ((rnd() * 2 - 1) * Math.exp(-s / 0.0016) * 0.5 + Math.sin(2 * Math.PI * high * s) * Math.exp(-s / 0.0028) * 0.35 + Math.sin(2 * Math.PI * low * s) * Math.exp(-s / 0.009) * 0.4);
    }
  };
  for (let who = 0; who < 14; who++) {
    const loud = 0.1 + 0.5 * rnd() ** 2, dull = rnd();
    for (let t = rnd(); t < 8.8; ) {
      if (rnd() < 0.3) {
        // A line typed.
        const n = 4 + Math.floor(rnd() * 13), pace = 0.09 + 0.07 * rnd();
        for (let k = 0; k < n && t < 8.8; k++) tap(t, loud * (0.5 + 0.5 * rnd()), dull), (t += pace * (0.6 + 0.9 * rnd()));
      } else if (rnd() < 0.55) {
        tap(t, loud * 0.7, 0), tap(t + 0.07 + 0.03 * rnd(), loud * 0.45, 0); // a click, down and up
        if (rnd() < 0.4) tap(t + 0.17, loud * 0.65, 0), tap(t + 0.24, loud * 0.4, 0);
      } else tap(t, loud * (0.4 + 0.5 * rnd()), dull);
      t += 0.12 + 0.75 * rnd();
    }
    yield;
  }
  return seamless(d, RATE * 0.05);
}

/** Five seconds of fans: air, and a few soft tones that beat against each other. */
function fans(): Samples {
  const rnd = seeded(77), d = new Float32Array(RATE * 5.5);
  let a = 0, b = 0;
  for (let i = 0; i < d.length; i++) {
    const s = i / RATE, n = rnd() * 2 - 1;
    a += (n - a) * 0.09;
    b += (a - b) * 0.09;
    d[i] = (a - b) * 1.2 + 0.05 * (Math.sin(2 * Math.PI * 118 * s) + 0.7 * Math.sin(2 * Math.PI * 121.4 * s) + 0.4 * Math.sin(2 * Math.PI * 236.8 * s + Math.sin(s)));
  }
  return seamless(d, RATE * 0.5);
}

/** Eleven seconds of a hall of people talking: a dozen voices, no words. */
function* voices(): Generator<void, Samples> {
  const d = new Float32Array(RATE * 11.5);
  for (let v = 0; v < 9; v++) {
    const rnd = seeded(300 + v * 17), base = 105 + 26 * v, loud = 0.35 + 0.65 * rnd();
    let phase = 0, on = 0, until = rnd() * 2, talk = rnd() < 0.5;
    const [p, q, r] = [rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i < d.length; i++) {
      const s = i / RATE;
      if (s > until) (talk = !talk), (until = s + (talk ? 0.8 + 2.2 * rnd() : 0.7 + 2.4 * rnd()));
      on += ((talk ? 1 : 0) - on) * 0.0006;
      if (on < 0.002) continue;
      const f = base * (1 + 0.1 * Math.sin(2 * Math.PI * 0.55 * s + p) + 0.05 * Math.sin(2 * Math.PI * 1.9 * s + q));
      phase += (2 * Math.PI * f) / RATE;
      const beat = Math.max(0, Math.sin(2 * Math.PI * (3.7 + 0.25 * v) * s + 1.4 * Math.sin(2 * Math.PI * 0.8 * s + r))) ** 1.4;
      let x = 0;
      for (let k = 1; k <= 6; k++) x += (Math.sin(phase * k) / k) * (1 + 1.6 * Math.exp(-(((k * f - 620) / 350) ** 2)));
      d[i] += x * beat * on * loud * 0.075;
    }
    yield;
  }
  return seamless(d, RATE * 0.5);
}

/** Sixteen bars of soft, slow music for a hall full of players: a warm chord, a round bass, a few notes over it, a hat and a kick like brushes. */
function* music(): Generator<void, Samples> {
  const beat = 60 / 92, bars = 16, tail = 0.5, d = new Float32Array(Math.ceil(RATE * (beat * 4 * bars + tail)));
  const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
  const note = (at: number, last: number, n: number, loud: number, kind: 'pad' | 'bass' | 'bell') => {
    const from = Math.floor(at * RATE), to = Math.min(d.length, Math.floor((at + last) * RATE)), f = hz(n);
    for (let i = from; i < to; i++) {
      const s = (i - from) / RATE, w = 2 * Math.PI * f * s;
      if (kind === 'pad') d[i] += loud * Math.min(1, s / 0.35, (last - s) / 0.45) * (Math.sin(w) + 0.45 * Math.sin(w * 1.004 + 0.6) + 0.16 * Math.sin(w * 2) + 0.06 * Math.sin(w * 3));
      else if (kind === 'bass') d[i] += loud * Math.min(1, s / 0.012) * Math.exp(-s / 0.42) * (Math.sin(w) + 0.3 * Math.sin(2 * w) * Math.exp(-s / 0.1));
      else d[i] += loud * Math.min(1, s / 0.004) * Math.exp(-s / 0.34) * (Math.sin(w) + 0.35 * Math.sin(w * 3.01) * Math.exp(-s / 0.07));
    }
  };
  const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 66]];
  const rnd = seeded(5150), tune = [76, 74, 72, 69, 67, 72, 74, 79];
  for (let b = 0; b < bars; b++) {
    const c = chords[Math.floor(b / 2) % 4], at = b * 4 * beat;
    if (b % 2 === 0) for (const n of c) note(at, 8 * beat + 0.3, n, 0.045, 'pad');
    for (const [k, up] of [[0, 0], [1.5, 0], [2, 7], [3.5, 12]]) note(at + k * beat, 0.9, c[0] - 12 + up - (c[0] > 56 ? 12 : 0), 0.15, 'bass');
    for (let k = 0; k < 8; k++) if (rnd() < 0.42) note(at + k * 0.5 * beat, 1.1, tune[Math.floor(rnd() * tune.length)] - (c[0] === 55 && rnd() < 0.5 ? 1 : 0), 0.035 + 0.03 * rnd(), 'bell');
    for (let k = 0; k < 8; k++) {
      const from = Math.floor((at + (k * 0.5 + (k % 2 ? 0.06 : 0)) * beat) * RATE);
      for (let i = 0; i < RATE * 0.06 && from + i < d.length; i++) d[from + i] += (rnd() * 2 - 1) * Math.exp(-i / RATE / 0.014) * (k % 2 ? 0.02 : 0.034);
    }
    for (const k of [0, 2]) {
      const from = Math.floor((at + k * beat) * RATE);
      for (let i = 0; i < RATE * 0.2 && from + i < d.length; i++) {
        const s = i / RATE;
        d[from + i] += 0.2 * Math.sin(2 * Math.PI * (46 * s + 3.2 * (1 - Math.exp(-s / 0.03)))) * Math.exp(-s / 0.09);
      }
    }
    yield;
  }
  return seamless(d, Math.floor(RATE * tail));
}

/** A second and a half of a few people glad at once: open voices that go up and fall, and some clapping. */
function* cheer(): Generator<void, Samples> {
  const d = new Float32Array(RATE * 1.9);
  for (let v = 0; v < 7; v++) {
    const rnd = seeded(900 + v), base = 165 + 48 * v, from = 0.22 * rnd(), last = 0.7 + 0.6 * rnd();
    let phase = 0;
    for (let i = Math.floor(from * RATE); i < d.length; i++) {
      const s = i / RATE - from;
      if (s > last) break;
      const f = base * (1 + 0.32 * Math.sin(Math.PI * Math.min(1, s / last)) + 0.012 * Math.sin(2 * Math.PI * 6 * s));
      phase += (2 * Math.PI * f) / RATE;
      let x = 0;
      for (let k = 1; k <= 7; k++) x += (Math.sin(phase * k) / k) * (1 + 2.2 * Math.exp(-(((k * f - 850) / 320) ** 2)));
      d[i] += x * Math.min(1, s / 0.07) * Math.min(1, (last - s) / 0.3) * 0.075;
    }
    yield;
  }
  const rnd = seeded(41);
  for (let k = 0; k < 22; k++) {
    const from = Math.floor((0.25 + 1.4 * rnd()) * RATE), loud = 0.05 + 0.12 * rnd();
    for (let i = 0; i < RATE * 0.02 && from + i < d.length; i++) d[from + i] += (rnd() * 2 - 1) * loud * Math.exp(-i / RATE / 0.004);
  }
  return d;
}

type Name = 'keys' | 'fans' | 'voices' | 'music' | 'cheer';
let data: Record<Name, Samples> | null = null;
let making = false;
/** The samples, a step at a time while the browser has nothing else to do. */
function make(): void {
  if (making) return;
  making = true;
  const got: Partial<Record<Name, Samples>> = {};
  const jobs: [Name, Generator<void, Samples>][] = [['keys', keys()], ['fans', (function* () { return fans(); })()], ['voices', voices()], ['music', music()], ['cheer', cheer()]];
  const idle = (fn: (d?: IdleDeadline) => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 60));
  const run = (deadline?: IdleDeadline) => {
    do {
      const [name, job] = jobs[0], r = job.next();
      if (r.done) (got[name] = r.value), jobs.shift();
    } while (jobs.length && (deadline?.timeRemaining() ?? 0) > 6);
    if (jobs.length) idle(run);
    else data = got as Record<Name, Samples>;
  };
  idle(run);
}

export class LanSounds {
  private ctx: AudioContext | null = null;
  private buffers: Record<Name, AudioBuffer> | null = null;
  private live: { sources: AudioBufferSourceNode[]; gains: Record<'keys' | 'fans' | 'voices' | 'music', GainNode>; wall: BiquadFilterNode } | null = null;
  private level = 0;

  /**
   * Each frame. `inside`: the ear is in the hall; else `off`: m to its nearest outer door, and `open`: whether that stands open.
   * `people`: they are there. `ear` for the stage's side: how far from it (0 at the stage, 1 at the other end).
   */
  update(inside: boolean, off: number, open: boolean, people: boolean, stage: number): void {
    const want = inside ? 1 : Math.max(0, 1 - off / DOOR) ** 1.5 * (open ? OPEN : SHUT);
    if (want > 0.004) make();
    const active = navigator.userActivation?.hasBeenActive ?? true;
    const c = want > 0.004 && active && data ? sound.context() : null;
    if (!c || c !== this.ctx) this.stop();
    if (!c) return;
    this.ctx = c;
    if (!this.live) this.start(c);
    if (!this.live) return;
    const t = c.currentTime, { gains, wall } = this.live;
    const set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 0.25);
    this.level = want;
    set(gains.keys, people ? KEYS * want : 0);
    set(gains.fans, FANS * want);
    set(gains.voices, people ? VOICES * want : 0);
    set(gains.music, MUSIC * want * (inside ? 1.15 - 0.5 * stage : 1));
    wall.frequency.setTargetAtTime(inside ? 9000 : open ? 1500 : 620, t, 0.2);
  }

  /** They cheer, at `at`. */
  cheer(at: THREE.Vector3, inside: boolean): void {
    const c = this.ctx, to = c && this.buffers && this.live ? (inside ? sound.at(at.x, at.y, at.z, 5) : this.live.wall) : null;
    if (!c || !to) return;
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = this.buffers!.cheer;
    src.playbackRate.value = 0.92 + 0.16 * Math.random();
    g.gain.value = CHEER * (inside ? 1 : this.level * 0.8);
    src.connect(g).connect(to);
    src.onended = () => g.disconnect();
    src.start();
  }

  private start(c: AudioContext): void {
    const out = sound.out();
    if (!out || !data) return;
    if (!this.buffers) {
      this.buffers = Object.fromEntries(Object.entries(data).map(([k, d]) => {
        const b = c.createBuffer(1, d.length, RATE);
        b.copyToChannel(d, 0);
        return [k, b];
      })) as Record<Name, AudioBuffer>;
    }
    const wall = c.createBiquadFilter();
    wall.type = 'lowpass';
    wall.frequency.value = 600;
    wall.connect(out);
    const sources: AudioBufferSourceNode[] = [];
    const loop = (name: 'keys' | 'fans' | 'voices' | 'music', low: number): GainNode => {
      const src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      src.buffer = this.buffers![name];
      src.loop = true;
      g.gain.value = 0;
      f.type = 'lowpass';
      f.frequency.value = low;
      src.connect(f).connect(g).connect(wall);
      src.start(0, Math.random() * src.buffer.duration);
      sources.push(src);
      return g;
    };
    this.live = { sources, wall, gains: { keys: loop('keys', 6500), fans: loop('fans', 1800), voices: loop('voices', 900), music: loop('music', 3200) } };
  }

  private stop(): void {
    const { live, ctx } = this;
    this.live = null;
    if (!live || !ctx) return;
    const t = ctx.currentTime;
    for (const g of Object.values(live.gains)) g.gain.setTargetAtTime(0, t, 0.1);
    live.sources.forEach((s, i) => {
      s.stop(t + 0.7);
      s.onended = () => i === 0 && live.wall.disconnect();
    });
  }
}
