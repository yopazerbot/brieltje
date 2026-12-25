import { sound } from '../sound';
import { type Ear, type Loop, make, type Mix, mix, type Part, PARTS } from './rainDrops';
import type { Asked, Made } from './rainWorker';

/**
 * The rain as you hear it (world/rain.ts says how hard and where you stand): four loops made in code (world/rainDrops.ts),
 * each with a loudness of its own that follows the place: single drops on paving or on grass by what lies round you, a
 * drumming overhead under a canopy, the sheet roof when you sit at the wheel, all of it dull through a house's walls
 * (sound.ts). Now and then in a downpour a far roll of thunder, low and slow, sound only (no flash).
 *
 * The loops are worked out by a worker as the first rain begins (a tenth of a second or two of work), or a little each
 * frame where there is none. Once it has been dry for a while nothing of it runs. A phone gets shorter ones, the same in
 * both ears.
 */

/** Seconds between two far rolls of thunder in a downpour, at least and at most. */
const THUNDER_MIN = 55;
const THUNDER_MAX = 170;
/** Seconds between two looks at the place, and how long a change of place takes to be heard. */
const LOOK = 0.2;
const EASE = 0.3;
/** Milliseconds a frame for making the loops here, without a worker. */
const BUDGET = 1.5;

interface Nodes {
  bus: GainNode;
  sources: Map<Part, { source: AudioBufferSourceNode; gain: GainNode; cut: BiquadFilterNode | null }>;
}

export class RainSound {
  /** On a phone: less of it to hold */
  small = false;
  private buffers = new Map<Part, AudioBuffer>();
  private asked = false;
  private worker: Worker | null = null;
  /** Without a worker: what is still to be made here */
  private here: { part: Part; work: Generator<void, Loop> }[] = [];
  private nodes: Nodes | null = null;
  private looked = 0;
  private dry = 0;
  private thunderIn = THUNDER_MIN;

  /** Every frame; `amount`: how hard it rains, 0 to 1; `ear` is asked a few times a second. */
  update(dt: number, amount: number, ear: () => Ear): void {
    const ctx = sound.context();
    if (!ctx || ctx.state !== 'running') return;
    if (amount > 0) {
      this.dry = 0;
      this.ask(ctx);
    } else if (this.nodes && (this.dry += dt) > 4) this.end();
    if (this.here.length) this.work(ctx);
    if (!this.nodes && amount > 0 && this.buffers.has('wash')) this.begin(ctx);
    if (!this.nodes) return;
    this.looked -= dt;
    if (this.looked <= 0) {
      this.looked = LOOK;
      const at = ear();
      this.play(ctx, amount, mix(at));
      this.indoors = at.indoors;
    }
    if (amount > 0.7) {
      this.thunderIn -= dt;
      if (this.thunderIn <= 0) {
        this.thunderIn = THUNDER_MIN + Math.random() * (THUNDER_MAX - THUNDER_MIN);
        this.roll(ctx, amount);
      }
    } else this.thunderIn = Math.max(this.thunderIn, THUNDER_MIN * 0.5);
  }

  private indoors = false;

  /** Dev build: how loud each loop is now, for checking headless (nothing is heard there). */
  levels(): Record<string, number> {
    return Object.fromEntries([...(this.nodes?.sources ?? [])].map(([part, n]) => [part, +n.gain.gain.value.toFixed(3)]));
  }

  private ask(ctx: AudioContext): void {
    if (this.asked) return;
    this.asked = true;
    const want: Asked = this.small ? { rate: 24000, seconds: 3, stereo: false } : { rate: Math.min(48000, ctx.sampleRate), seconds: 5, stereo: true };
    const alone = () => {
      this.worker = null;
      this.here = PARTS.filter((part) => !this.buffers.has(part)).map((part) => ({ part, work: make(part, want.rate, want.seconds, want.stereo) }));
    };
    try {
      const worker = (this.worker = new Worker(new URL('./rainWorker.ts', import.meta.url), { type: 'module' }));
      worker.onmessage = (e: MessageEvent<Made>) => {
        this.keep(ctx, e.data.part, e.data.loop, want.rate);
        if (e.data.part !== PARTS[PARTS.length - 1]) return;
        worker.terminate();
        this.worker = null;
      };
      worker.onerror = () => {
        worker.terminate();
        if (this.worker) alone();
      };
      worker.postMessage(want);
    } catch {
      alone();
    }
    this.rate = want.rate;
  }

  private rate = 48000;

  /** Without a worker: a little more of the loops. */
  private work(ctx: AudioContext): void {
    const from = performance.now();
    while (this.here.length && performance.now() - from < BUDGET) {
      const step = this.here[0].work.next();
      if (step.done) this.keep(ctx, this.here.shift()!.part, step.value, this.rate);
    }
  }

  private keep(ctx: AudioContext, part: Part, loop: Loop, rate: number): void {
    const stereo = loop[1] !== loop[0] && !this.small;
    const buffer = ctx.createBuffer(stereo ? 2 : 1, loop[0].length, rate);
    buffer.copyToChannel(loop[0], 0);
    if (stereo) buffer.copyToChannel(loop[1], 1);
    this.buffers.set(part, buffer);
    if (this.nodes) this.add(ctx, this.nodes, part);
  }

  private begin(ctx: AudioContext): void {
    const out = sound.outside(); // through the walls while you are inside (sound.ts)
    if (!out) return;
    const bus = ctx.createGain();
    bus.connect(out);
    this.nodes = { bus, sources: new Map() };
    this.looked = 0;
    for (const part of this.buffers.keys()) this.add(ctx, this.nodes, part);
  }

  private add(ctx: AudioContext, nodes: Nodes, part: Part): void {
    if (part === 'thunder' || nodes.sources.has(part)) return;
    const source = ctx.createBufferSource();
    source.buffer = this.buffers.get(part)!;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    let cut: BiquadFilterNode | null = null;
    if (part === 'wash' || part === 'roof') {
      cut = ctx.createBiquadFilter();
      cut.type = 'lowpass';
      cut.Q.value = 0.3;
      cut.frequency.value = 6000;
      source.connect(cut).connect(gain).connect(nodes.bus);
    } else source.connect(gain).connect(nodes.bus);
    source.start(0, Math.random() * source.buffer.duration);
    nodes.sources.set(part, { source, gain, cut });
  }

  private play(ctx: AudioContext, amount: number, m: Mix): void {
    const t = ctx.currentTime;
    // The first drops are few: heard singly later than the rush.
    const near = amount * amount;
    for (const [part, n] of this.nodes!.sources) {
      n.gain.gain.setTargetAtTime(part === 'wash' ? m.wash * amount : part === 'hard' ? m.hard * near : part === 'soft' ? m.soft * near : m.roof * near, t, EASE);
      n.cut?.frequency.setTargetAtTime(part === 'wash' ? m.washCut : m.roofCut, t, EASE);
      if (part === 'roof') n.source.playbackRate.setTargetAtTime(m.roofRate, t, 0.05);
    }
  }

  private end(): void {
    for (const n of this.nodes!.sources.values()) n.source.stop();
    this.nodes!.bus.disconnect();
    this.nodes = null;
  }

  /** A far roll of thunder: no crack (it is kilometres off), each a little faster or slower, louder or softer. */
  private roll(ctx: AudioContext, amount: number): void {
    const out = sound.outside(), buffer = this.buffers.get('thunder');
    if (!out || !buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.8 + Math.random() * 0.35;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = this.indoors ? 160 : 260;
    const g = ctx.createGain();
    g.gain.value = (0.14 + Math.random() * 0.12) * amount;
    src.connect(low).connect(g).connect(out);
    src.start();
    src.onended = () => g.disconnect();
  }
}
