import { sound } from '../sound';
import { CLAPS, KIT, VOICES, type Part, type Voice } from './bandSynth';
import type { Answer, Ask } from './bandWorker';
import { SPEAKERS } from './stage';
import type { At } from './tones';

/**
 * What is played on the Sparrenhof's stage as it is heard (toys/drums.ts, keys.ts), and at its parties (partyMusic.ts).
 * The sounds are worked out beside the game (toys/bandWorker.ts, bandSynth.ts) the first time someone comes near; each
 * instrument is heard from where it stands, the party's music out of the hall's two loudspeakers. All of it goes through
 * one gate: never louder than a band in a hall may be, dull in the other rooms, a murmur through the walls outside and
 * nothing further on.
 */

/** Samples a second; one key's sound does for its neighbours too, every THIRD of them its own */
const RATE = 32000;
const THIRD = 3;
const LOW = 36;
const HIGH = 96;
/** Ways each part of the kit has to sound */
const WAYS = 3;
/** The kit's bronze */
const METAL: ReadonlySet<Part> = new Set<Part>(['hat', 'open', 'pedal', 'crash', 'ride']);
/** Sounds at once; the oldest goes first */
const MOST = 44;
/** Where it is heard from: in the hall itself, in the café's other rooms, out of doors: how loud, and what is left of its high notes (Hz) */
const HEARD = { hall: [0.72, 18000], house: [0.3, 1300], out: [0.15, 420] } as const;
/** m from the walls outside over which it dies away */
const FAR = 22;

export type Where = keyof typeof HEARD;
/** Another place than the stage (the church: toys/churchMusic.ts). */
export interface Venue {
  speakers: readonly At[];
  heard: Record<Where, readonly [number, number]>;
  far: number;
  /** m from a loudspeaker within which it is as loud as it gets */
  near: number;
  /** It has the room's echo only as far as `echo` lets it: a beat drowns in a church's */
  dry: boolean;
}
const STAGE: Venue = { speakers: SPEAKERS, heard: HEARD, far: FAR, near: 3, dry: false };
/** Where a sound comes from: a place, or the hall's loudspeakers */
export type From = At | 'speakers';

/** A key that sounds. */
export interface Key {
  source: AudioBufferSourceNode;
  gain: GainNode;
  voice: Voice;
  n: number;
  /** When it was struck (s, the sound's own clock), and when it was let go */
  at: number;
  off: number;
}
interface Sample {
  buffer: AudioBuffer;
  loop: readonly [number, number] | null;
}
/** s a voice's key goes on once let go: a piano's as with the pedal half down */
const AFTER: Record<Voice, number> = { piano: 0.24, organ: 0.035, accordion: 0.06, bells: 0.5, bassline: 0.07, pipes: 0.045, strings: 0.09 };

export class Band {
  private worker: Worker | null = null;
  private users = 0;
  private samples = new Map<string, Sample | null>();
  private gate: { bus: GainNode; dull: BiquadFilterNode; level: GainNode; dry: GainNode | null; wet: GainNode | null } | null = null;
  private outs = new Map<string, PannerNode>();
  private live: { source: AudioBufferSourceNode; gain: GainNode; end: number; from: number; to: AudioNode }[] = [];
  /** What rings of the hats, on the kit and out of the loudspeakers */
  private open = new Map<AudioNode, GainNode>();
  private speakers: GainNode | null = null;
  private loud = 0;
  private where: Where = 'hall';
  private off = 0;
  private wet = 1;

  constructor(private readonly venue: Venue = STAGE) {}

  /** Someone comes near the stage: `done` once they have gone. */
  come(): void {
    this.users++;
  }

  done(): void {
    if (--this.users > 0) return;
    this.users = 0;
    this.hush(0.05);
    this.worker?.terminate();
    this.worker = null;
    this.samples.clear();
    for (const p of this.outs.values()) p.disconnect();
    this.outs.clear();
    this.speakers?.disconnect();
    this.speakers = null;
    this.gate?.level.disconnect();
    this.gate?.dry?.disconnect();
    this.gate?.wet?.disconnect();
    this.gate = null;
  }

  /** The kit's sounds and those of the people who clap, or a voice's, made beforehand. */
  kit(): void {
    for (const part of KIT) for (let way = 0; way < WAYS; way++) this.ask({ id: `${part}${way}`, rate: RATE, part, way });
    this.people();
  }

  voice(voice: Voice): void {
    for (let n = LOW; n <= HIGH; n += THIRD) this.ask({ id: `${voice}${n}`, rate: RATE, voice, n });
    this.people();
  }

  private people(): void {
    for (let who = 0; who < CLAPS; who++) this.ask({ id: `clap${who}`, rate: RATE, who });
  }

  /** Whether that part or key can sound yet */
  has(what: Part | Voice, n = 0): boolean {
    return !!this.samples.get((VOICES as readonly string[]).includes(what) ? `${what}${near(n)}` : `${what}${n}`);
  }

  private ask(a: Ask): void {
    if (this.samples.has(a.id) || !sound.enabled) return;
    this.samples.set(a.id, null);
    if (!this.worker) {
      this.worker = new Worker(new URL('./bandWorker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<Answer>) => {
        const ctx = sound.context();
        if (!ctx || !this.samples.has(e.data.id)) return;
        const buffer = ctx.createBuffer(1, e.data.x.length, RATE);
        buffer.copyToChannel(e.data.x, 0);
        this.samples.set(e.data.id, { buffer, loop: e.data.loop });
      };
    }
    this.worker.postMessage(a);
  }

  /** Where sounds from (x, y, z) go in: heard from there, through the gate. */
  private out(at: From, near = 3): AudioNode | null {
    const ctx = sound.context();
    const world = sound.out();
    if (!ctx || !world) return null;
    if (!this.gate) {
      const bus = ctx.createGain();
      const cap = ctx.createDynamicsCompressor();
      cap.threshold.value = -14;
      cap.knee.value = 8;
      cap.ratio.value = 16;
      cap.attack.value = 0.002;
      cap.release.value = 0.16;
      const dull = ctx.createBiquadFilter();
      dull.type = 'lowpass';
      dull.Q.value = 0.4;
      const level = ctx.createGain();
      bus.connect(cap).connect(dull).connect(level);
      const past = this.venue.dry ? sound.musicOut() : null;
      const dry = past && ctx.createGain(), wet = past && ctx.createGain();
      if (past && dry && wet) {
        dry.gain.value = 1 - this.wet;
        wet.gain.value = this.wet;
        level.connect(dry).connect(past);
        level.connect(wet).connect(world);
      } else level.connect(world);
      this.gate = { bus, dull, level, dry, wet };
      this.hears(0);
    }
    if (at === 'speakers') {
      if (this.speakers) return this.speakers;
      const g = ctx.createGain();
      g.gain.value = this.loud;
      for (const s of this.venue.speakers) g.connect(this.out(s, this.venue.near)!);
      return (this.speakers = g);
    }
    const id = `${at.x.toFixed(1)},${at.y.toFixed(1)},${at.z.toFixed(1)}`;
    let p = this.outs.get(id);
    if (!p) {
      p = ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = near;
      p.rolloffFactor = 0.8;
      p.positionX.value = at.x;
      p.positionY.value = at.y;
      p.positionZ.value = at.z;
      p.connect(this.gate.bus);
      this.outs.set(id, p);
    }
    return p;
  }

  /** Once a frame: where you are, and how far outside its walls (m). */
  heard(where: Where, off: number): void {
    if (where === this.where && Math.abs(off - this.off) < 0.3) return;
    this.where = where;
    this.off = off;
    this.hears(0.18);
  }

  private hears(over: number): void {
    const ctx = sound.context();
    if (!ctx || !this.gate) return;
    const [loud, high] = this.venue.heard[this.where];
    const k = Math.max(0, 1 - this.off / this.venue.far);
    const set = (p: AudioParam, v: number) => (over ? p.setTargetAtTime(v, ctx.currentTime, over) : p.setValueAtTime(v, ctx.currentTime));
    set(this.gate.level.gain, loud * k * k);
    set(this.gate.dull.frequency, high);
  }

  /** How much of the room's own echo it has (0 to 1), within `over` s: where it goes past it otherwise (Venue dry). */
  echo(k: number, over = 0.05): void {
    if (k === this.wet) return;
    this.wet = k;
    const ctx = sound.context();
    if (!ctx || !this.gate) return;
    this.gate.dry?.gain.setTargetAtTime(1 - k, ctx.currentTime, over);
    this.gate.wet?.gain.setTargetAtTime(k, ctx.currentTime, over);
  }

  /** How loud the loudspeakers are (0 to 1). */
  turn(loud: number): void {
    if (loud === this.loud) return;
    this.loud = loud;
    const ctx = sound.context();
    if (ctx) this.speakers?.gain.setTargetAtTime(loud, ctx.currentTime, 0.08);
  }

  /** The power goes off them: what still sounds there sinks away in `over` s, lower and lower. */
  wind(over: number): void {
    const ctx = sound.context();
    if (!ctx || !this.speakers) return;
    const now = ctx.currentTime, to = this.speakers;
    for (const l of this.live) {
      if (l.to !== to) continue;
      if (l.from > now + 0.04) {
        l.source.stop(now);
        l.end = now;
        continue;
      }
      l.source.playbackRate.setTargetAtTime(l.source.playbackRate.value * 0.12, now, over * 0.42);
      l.gain.gain.cancelScheduledValues(now);
      l.gain.gain.setTargetAtTime(0, now + over * 0.3, over * 0.2);
      l.source.stop(now + over * 1.3);
      l.end = now + over * 1.3;
    }
  }

  /** The sound's own clock (s); 0 while there is none */
  get now(): number {
    return sound.context()?.currentTime ?? 0;
  }

  private start(sample: Sample, dest: AudioNode, loud: number, when: number, rate: number, tone: number): { source: AudioBufferSourceNode; gain: GainNode } | null {
    const ctx = sound.context();
    if (!ctx) return null;
    const t = Math.max(ctx.currentTime, when);
    this.live = this.live.filter((l) => l.end > ctx.currentTime);
    if (this.live.length >= MOST) {
      const old = this.live.shift()!;
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
      old.source.stop(ctx.currentTime + 0.08);
    }
    const source = ctx.createBufferSource();
    source.buffer = sample.buffer;
    source.playbackRate.value = rate;
    if (sample.loop) {
      source.loop = true;
      [source.loopStart, source.loopEnd] = sample.loop;
    }
    const gain = ctx.createGain();
    gain.gain.value = loud;
    if (tone < 9000) {
      // Struck softly it sounds duller.
      const soft = ctx.createBiquadFilter();
      soft.type = 'lowpass';
      soft.Q.value = 0.5;
      soft.frequency.value = tone;
      source.connect(soft).connect(gain);
    } else source.connect(gain);
    gain.connect(dest);
    source.start(t);
    source.onended = () => gain.disconnect();
    this.live.push({ source, gain, end: sample.loop ? Infinity : t + sample.buffer.duration / rate + 0.05, from: t, to: dest });
    return { source, gain };
  }

  /** A blow on `part` at `at`, `hard` (0 to 1), `when` on the sound's own clock (0: now). False: not made yet. */
  hit(part: Part, hard: number, at: From, when = 0): boolean {
    const sample = this.samples.get(`${part}${Math.floor(Math.random() * WAYS)}`);
    const dest = sample && this.out(at);
    if (!sample || !dest) return false;
    // A skin struck softly sounds dull; bronze keeps its shine, or the hats would be gone.
    const tone = METAL.has(part) ? 4500 + 12000 * hard : 1500 + 12000 * hard * hard;
    const got = this.start(sample, dest, 0.95 * hard ** 1.5, when, 1 + (Math.random() - 0.5) * 0.024, tone);
    if (got && (part === 'hat' || part === 'open' || part === 'pedal')) {
      // The two hats shut on what still rang.
      this.open.get(dest)?.gain.setTargetAtTime(0, Math.max(this.now, when), 0.018);
      if (part === 'open') this.open.set(dest, got.gain);
      else this.open.delete(dest);
    }
    return true;
  }

  /** `who` claps at `at`. */
  clap(who: number, loud: number, at: From, when = 0): void {
    const sample = this.samples.get(`clap${who % CLAPS}`);
    const dest = sample && this.out(at);
    if (sample && dest) this.start(sample, dest, loud, when, 1 + (Math.random() - 0.5) * 0.07, 20000);
  }

  /** Key `n` on `voice` goes down. */
  press(voice: Voice, n: number, hard: number, at: From, when = 0): Key | null {
    const from = near(n);
    const sample = this.samples.get(`${voice}${from}`);
    const dest = sample && this.out(at);
    if (!sample || !dest) return null;
    const got = this.start(sample, dest, 0.5 * hard ** 1.2, when, 2 ** ((n - from) / 12), voice === 'piano' ? 1200 + 9000 * hard : 20000);
    return got && { ...got, voice, n, at: Math.max(this.now, when), off: Infinity };
  }

  /** And up again. */
  release(k: Key | null, when = 0): void {
    if (!k || k.off < Infinity) return;
    const t = Math.max(this.now, when, k.at + 0.05);
    k.off = t;
    const after = AFTER[k.voice] * (k.voice === 'piano' && k.n > 88 ? 3 : 1); // (up there a piano has no dampers)
    k.gain.gain.setTargetAtTime(0, t, after);
    try {
      k.source.stop(t + after * 6);
    } catch {} // it has rung out
    for (const l of this.live) if (l.source === k.source) l.end = t + after * 6;
  }

  /** Everything still, over `over` s. */
  hush(over: number): void {
    const ctx = sound.context();
    if (!ctx) return;
    for (const l of this.live) {
      l.gain.gain.cancelScheduledValues(ctx.currentTime);
      l.gain.gain.setTargetAtTime(0, ctx.currentTime, over / 3);
      l.source.stop(ctx.currentTime + over);
    }
    this.live = [];
    this.open.clear();
  }
}

/** The key whose sound does for `n`. */
const near = (n: number): number => Math.max(LOW, Math.min(HIGH, LOW + THIRD * Math.round((n - LOW) / THIRD)));

/** One for the whole stage. */
export const band = new Band();
