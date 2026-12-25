import * as THREE from 'three';
import { sound } from '../sound';

/**
 * A café's quiet sounds, made in code (no files): a wall clock's tick near the clock, a faint crackle by the stove, and
 * while there are people in it a murmur of voices without words and now and then a clink of glasses (never in Zombies, when
 * they are gone). Only while you are inside, and with the game's sound on; its rooms take the short echo a home's rooms have
 * (world/acoustics.ts: they are rooms). For every café: the one by the tower (world/keet.ts) and those with rooms of their
 * own (world/cafeRooms.ts).
 */

/** How far each is heard (m) */
const CLOCK_REACH = 4;
const STOVE_REACH = 3;
const CLINK_REACH = 9;
const BALLS_REACH = 8;
/** Their levels: soft, under the wind's (world/ambience.ts) */
const TICK = 0.05;
const CRACKLE = 0.06;
const MURMUR = 0.05;
const CLINK = 0.05;
const BALLS = 0.09;
/** The samples' rates (Hz; the context plays them at its own): the voices low, as they are low-passed anyway */
const RATE = 48000;
const VOICE_RATE = 16000;

/** A small fixed random sequence (as world/acoustics.ts), so the sounds are the same each time. */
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

/** The ends of a loop faded into each other over `n` samples, so it has no seam. */
function seamless(d: Float32Array, n: number): void {
  for (let i = 0; i < n; i++) {
    const k = i / n;
    d[i] = d[i] * k + d[d.length - n + i] * (1 - k);
  }
}

/** Two seconds of a wall clock: a tick and a slightly lower tock, a second apart. */
function clockTicks(rate: number): Float32Array<ArrayBuffer> {
  const d = new Float32Array(rate * 2);
  const rnd = seeded(71);
  [[0, 2600], [1, 2150]].forEach(([at, f]) => {
    const start = Math.round(at * rate);
    for (let i = 0; i < rate * 0.03; i++) {
      const t = i / rate;
      d[start + i] += (rnd() * 2 - 1) * Math.exp(-t / 0.0012) * 0.6 + Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.005) * 0.5;
    }
  });
  return d;
}

/** Six seconds of a stove: a faint low roar and the pops and ticks of burning wood, now here, now there. */
function stoveFire(rate: number): Float32Array<ArrayBuffer> {
  const d = new Float32Array(rate * 6);
  const rnd = seeded(29);
  let low = 0;
  for (let i = 0; i < d.length; i++) {
    low = (low + 0.02 * (rnd() * 2 - 1)) / 1.02;
    d[i] = low * 0.9;
  }
  for (let k = 0; k < 40; k++) {
    const start = Math.floor(rnd() * (d.length - rate * 0.02));
    const amp = 0.15 + 0.85 * rnd() ** 2;
    const len = 0.002 + 0.006 * rnd();
    for (let i = 0; i < rate * 0.02; i++) d[start + i] += (rnd() * 2 - 1) * amp * Math.exp(-i / rate / len);
  }
  seamless(d, Math.floor(rate * 0.3));
  return d;
}

/**
 * Ten seconds of a few voices talking, without words: each a buzz at a voice's pitch, rising and falling, cut into
 * syllables and phrases with pauses between; through a low-pass filter afterwards, so no word could ever be heard.
 */
function* voices(rate: number): Generator<void, Float32Array<ArrayBuffer>> {
  const d = new Float32Array(rate * 10);
  for (const [v, [f0, seed]] of [[118, 3], [162, 11], [208, 17]].entries()) {
    const rnd = seeded(seed);
    // Phrases: talking for 1.2 to 3.4 s, quiet for 0.6 to 2.6 s.
    const talk: [number, number][] = [];
    for (let t = rnd() * 2; t < 10; ) {
      const len = 1.2 + rnd() * 2.2;
      talk.push([t, Math.min(10, t + len)]);
      t += len + 0.6 + rnd() * 2;
    }
    let phase = 0;
    const p1 = rnd() * 6, p2 = rnd() * 6, p3 = rnd() * 6;
    for (let i = 0; i < d.length; i++) {
      if (i % rate === 0) yield; // a second of one voice at a time (prepareCafeSounds: in idle time)
      const t = i / rate;
      const on = talk.find(([a, b]) => t >= a && t < b);
      if (!on) continue;
      const edge = Math.min(1, (t - on[0]) / 0.08, (on[1] - t) / 0.12);
      const syl = Math.max(0, Math.sin(2 * Math.PI * (4.2 + v * 0.4) * t + 1.3 * Math.sin(2 * Math.PI * 0.9 * t + p3))) ** 1.5;
      const f = f0 * (1 + 0.09 * Math.sin(2 * Math.PI * 0.6 * t + p1) + 0.04 * Math.sin(2 * Math.PI * 2.1 * t + p2));
      phase += (2 * Math.PI * f) / rate;
      let s = 0;
      for (let k = 1; k <= 8; k++) s += (Math.sin(phase * k) / k) * (1 + 1.5 * Math.exp(-(((k * f - 650) / 380) ** 2)));
      d[i] += s * syl * edge * 0.18;
    }
  }
  seamless(d, Math.floor(rate * 0.5));
  return d;
}

/** Half a second of two glasses that touch, and a cup set down on its saucer after them. */
function clinks(rate: number): Float32Array<ArrayBuffer> {
  const d = new Float32Array(Math.round(rate * 0.6));
  const hits: [number, number, number][] = [[0, 2870, 1], [0.012, 3240, 0.7], [0.31, 1930, 0.35]];
  for (const [at, f, loud] of hits) {
    const start = Math.round(at * rate);
    for (let i = 0; start + i < d.length; i++) {
      const t = i / rate;
      for (const [k, part, last] of [[1, 1, 0.09], [2.76, 0.55, 0.05], [5.4, 0.3, 0.025]]) d[start + i] += Math.sin(2 * Math.PI * f * k * t) * part * Math.exp(-t / last) * loud * 0.3;
    }
  }
  return d;
}

/** Nearly a second on a billiard: a ball struck into another, a lighter touch after it, and a dull knock against the cushion. */
function balls(rate: number): Float32Array<ArrayBuffer> {
  const d = new Float32Array(Math.round(rate * 0.9));
  const rnd = seeded(53);
  for (const [at, loud] of [[0, 1], [0.27, 0.3]]) {
    const start = Math.round(at * rate);
    for (let i = 0; i < rate * 0.05; i++) {
      const t = i / rate;
      d[start + i] += loud * ((rnd() * 2 - 1) * Math.exp(-t / 0.0006) * 0.5 + Math.sin(2 * Math.PI * 2350 * t) * Math.exp(-t / 0.0045) * 0.55 + Math.sin(2 * Math.PI * 4120 * t) * Math.exp(-t / 0.0022) * 0.35);
    }
  }
  const knock = Math.round(0.52 * rate);
  for (let i = 0; knock + i < d.length; i++) {
    const t = i / rate;
    d[knock + i] += Math.sin(2 * Math.PI * 128 * t) * Math.exp(-t / 0.028) * (1 - Math.exp(-t / 0.0015)) * 0.45;
  }
  return d;
}

type Name = 'tick' | 'stove' | 'murmur' | 'clink' | 'balls';
/** The samples, the same for every café: made once, in idle time */
let data: Record<Name, Float32Array<ArrayBuffer>> | null = null;
let preparing = false;
let buffers: Record<Name, AudioBuffer> | null = null;
let buffersOf: AudioContext | null = null;

/** The samples, made in the browser's idle time a little at a time (a second of one voice a step), never in a frame. */
export function prepareCafeSounds(): void {
  if (preparing) return;
  preparing = true;
  const idle = (fn: (d?: IdleDeadline) => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 50));
  const got: Partial<Record<Name, Float32Array<ArrayBuffer>>> = {};
  const murmur = voices(VOICE_RATE);
  const steps: (() => boolean)[] = [
    () => ((got.tick = clockTicks(RATE)), true),
    () => ((got.stove = stoveFire(RATE)), true),
    () => ((got.clink = clinks(RATE)), true),
    () => ((got.balls = balls(RATE)), true),
    () => {
      const r = murmur.next();
      if (r.done) data = { ...got, murmur: r.value } as Record<Name, Float32Array<ArrayBuffer>>;
      return !!r.done;
    },
  ];
  const run = (deadline?: IdleDeadline) => {
    do {
      if (steps[0]()) steps.shift();
    } while (steps.length && (deadline?.timeRemaining() ?? 0) > 4);
    if (steps.length) idle(run);
  };
  idle(run);
}

/** Where a café's sounds come from, in the world; without a clock or a stove it has none. */
export interface CafeSpots {
  clock?: THREE.Vector3;
  stove?: THREE.Vector3;
  /** Where glasses are: one of these clinks now and then */
  tables?: THREE.Vector3[];
  /** The billiard: now and then its balls click */
  balls?: THREE.Vector3;
  /** How much of the voices is heard where the ear is: 1 in the room they talk in */
  talk: (ear: THREE.Vector3) => number;
}

export class CafeSounds {
  private ctx: AudioContext | null = null;
  private live: { sources: AudioBufferSourceNode[]; tick: GainNode | null; stove: GainNode | null; murmur: GainNode } | null = null;
  private peopleAt = 0;
  private people = false;
  private clinkIn = 5;
  private ballsIn = 3;
  private spots: CafeSpots | null = null;

  place(spots: CafeSpots): void {
    this.spots = spots;
  }

  /** Each frame. `people`: whether there is anyone in the café, asked once a second. */
  update(dt: number, inside: boolean, ear: THREE.Vector3, people: () => boolean): void {
    const { spots } = this;
    const active = navigator.userActivation?.hasBeenActive ?? true;
    const c = inside && active && data && spots ? sound.context() : null;
    if (!c || c !== this.ctx) this.stop();
    if (!c || !spots) return;
    this.ctx = c;
    if (!this.live) this.start(c, spots);
    if (!this.live) return;
    this.peopleAt -= dt;
    if (this.peopleAt <= 0) {
      this.peopleAt = 1;
      this.people = people();
    }
    const t = c.currentTime;
    const share = (at: THREE.Vector3, reach: number) => Math.max(0, 1 - at.distanceTo(ear) / reach);
    if (spots.clock) this.live.tick?.gain.setTargetAtTime(TICK * share(spots.clock, CLOCK_REACH), t, 0.15);
    if (spots.stove) this.live.stove?.gain.setTargetAtTime(CRACKLE * share(spots.stove, STOVE_REACH), t, 0.15);
    this.live.murmur.gain.setTargetAtTime(this.people ? MURMUR * spots.talk(ear) : 0, t, 0.6);
    this.clinkIn -= dt;
    if (this.clinkIn <= 0) {
      this.clinkIn = 5 + Math.random() * 11;
      const at = spots.tables?.[Math.floor(Math.random() * spots.tables.length)];
      if (at && this.people) this.once(c, 'clink', at, CLINK * share(at, CLINK_REACH), CLINK_REACH);
    }
    this.ballsIn -= dt;
    if (this.ballsIn <= 0) {
      this.ballsIn = 4 + Math.random() * 9;
      if (spots.balls && this.people) this.once(c, 'balls', spots.balls, BALLS * share(spots.balls, BALLS_REACH), BALLS_REACH);
    }
  }

  /** One of the short sounds, `level` loud, never twice quite the same. */
  private once(c: AudioContext, name: 'clink' | 'balls', at: THREE.Vector3, level: number, reach: number): void {
    const to = level > 0.001 ? sound.at(at.x, at.y, at.z, reach) : null;
    if (!to || !buffers) return;
    const src = c.createBufferSource();
    src.buffer = buffers[name];
    src.playbackRate.value = 0.86 + Math.random() * 0.3;
    const g = c.createGain();
    g.gain.value = level * (0.5 + Math.random() * 0.5);
    src.connect(g).connect(to);
    src.onended = () => g.disconnect();
    src.start();
  }

  private start(c: AudioContext, spots: CafeSpots): void {
    if (!buffers || buffersOf !== c) {
      const make = (d: Float32Array<ArrayBuffer>, rate: number) => {
        const b = c.createBuffer(1, d.length, rate);
        b.copyToChannel(d, 0);
        return b;
      };
      buffers = { tick: make(data!.tick, RATE), stove: make(data!.stove, RATE), murmur: make(data!.murmur, VOICE_RATE), clink: make(data!.clink, RATE), balls: make(data!.balls, RATE) };
      buffersOf = c;
    }
    const out = sound.out();
    if (!out) return;
    const sources: AudioBufferSourceNode[] = [];
    const loop = (buffer: AudioBuffer, to: AudioNode | null, low?: number): GainNode | null => {
      if (!to) return null;
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const g = c.createGain();
      g.gain.value = 0;
      if (low) {
        const filter = c.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = low;
        src.connect(filter).connect(g).connect(to);
      } else src.connect(g).connect(to);
      src.start();
      sources.push(src);
      return g;
    };
    const { clock, stove } = spots;
    const tick = clock ? loop(buffers.tick, sound.at(clock.x, clock.y, clock.z, CLOCK_REACH)) : null;
    const fire = stove ? loop(buffers.stove, sound.at(stove.x, stove.y, stove.z, STOVE_REACH), 2200) : null;
    this.live = { sources, tick, stove: fire, murmur: loop(buffers.murmur, out, 850)! };
  }

  /** Everything faded out and stopped: out of the café, or the sound switched off. */
  private stop(): void {
    if (!this.live || !this.ctx) {
      this.live = null;
      return;
    }
    const t = this.ctx.currentTime;
    for (const g of [this.live.tick, this.live.stove, this.live.murmur]) g?.gain.setTargetAtTime(0, t, 0.08);
    for (const s of this.live.sources) {
      s.stop(t + 0.5);
      s.onended = () => s.disconnect();
    }
    this.live = null;
  }
}
