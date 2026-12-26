import { act } from '../bodySound';
import { sound } from '../sound';
import { rolling, type Tread } from './roadFeel';

/**
 * A car's sound, all made in code (nothing to download), from where the car is:
 *
 * - the electric motor's whine, two thin notes whose pitch follows the speed, louder on the pedal and a
 *   little when it slows down on the motor;
 * - the tyres rolling, by what is under them (world/roadFeel.ts): a soft rush on asphalt, brighter on concrete with a beat
 *   for each axle over each joint, a hum on clinkers that rises with the speed, stones crunching on gravel, a dull rustle on
 *   grass, a hiss in the wet; silent in the air;
 * - the wind round the body at high speed;
 * - a squeal while the tyres slide (world/carBody.ts: skid), a scrub instead on grass or gravel;
 * - a thump when it goes over a kerb or runs into something;
 * - a grinding while it slides along a wall, a rustle of leaves and twigs while it pushes through a hedge, a rushing
 *   slosh through water, and the whine gone while its motor is drowned (world/carDamage.ts).
 *
 * The loop starts when the car first moves (after your first click or key: browsers keep sound off
 * until then) and runs while the car is in the game.
 */

let noise: AudioBuffer | null = null;
/** A second of white noise, made once per sample rate. */
function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise?.sampleRate === c.sampleRate) return noise;
  noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

let stones: AudioBuffer | null = null;
/** Two seconds of small stones pressed and thrown: short dry clicks, thick and uneven; played faster with the speed. */
function stoneBuffer(c: AudioContext): AudioBuffer {
  if (stones?.sampleRate === c.sampleRate) return stones;
  const n = c.sampleRate * 2;
  stones = c.createBuffer(1, n, c.sampleRate);
  const d = stones.getChannelData(0);
  for (let k = 0; k < 520; k++) {
    const at = Math.floor(Math.random() * n), len = Math.floor(c.sampleRate * (0.0015 + 0.006 * Math.random() ** 2));
    const loud = 0.15 + 0.85 * Math.random() ** 3;
    for (let i = 0; i < len; i++) d[(at + i) % n] += (Math.random() * 2 - 1) * loud * (1 - i / len) ** 2;
  }
  return stones;
}

/** The stones under a wheel into `to`, silent until its gain says otherwise. */
export function stoneLoop(c: AudioContext, to: AudioNode, hz: number): { src: AudioBufferSourceNode; gain: GainNode } {
  const src = c.createBufferSource();
  src.buffer = stoneBuffer(c);
  src.loop = true;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = hz;
  band.Q.value = 0.6;
  const gain = c.createGain();
  gain.gain.value = 0;
  src.connect(band).connect(gain).connect(to);
  src.start(0, Math.random() * 2);
  return { src, gain };
}

let dunk: AudioBuffer | null = null;
/** A wheel over a joint in the slabs: a dull knock of the body, and the tread's slap on it. */
function dunkBuffer(c: AudioContext): AudioBuffer {
  if (dunk?.sampleRate === c.sampleRate) return dunk;
  const n = Math.floor(c.sampleRate * 0.16);
  dunk = c.createBuffer(1, n, c.sampleRate);
  const d = dunk.getChannelData(0);
  let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / c.sampleRate;
    low += (Math.random() * 2 - 1 - low) * 0.12;
    d[i] = Math.min(1, t * 900) * (0.75 * Math.sin(2 * Math.PI * (92 - 130 * t) * t) * Math.exp(-t * 30) + 1.5 * low * Math.exp(-t * 60));
  }
  return dunk;
}
/** That knock into `to`, by the speed `v` (m/s); the rear axle's a little lower. For cars, the traffic and bikes alike. */
export function beat(to: AudioNode, v: number, rear: boolean, share = 1): void {
  const c = to.context as AudioContext;
  const src = c.createBufferSource();
  src.buffer = dunkBuffer(c);
  src.playbackRate.value = (rear ? 0.9 : 1) * (0.94 + 0.12 * Math.random());
  const g = c.createGain();
  g.gain.value = share * Math.min(0.2, 0.011 * v) * (0.7 + 0.3 * Math.random());
  src.connect(g).connect(to);
  src.start();
}

interface Loop {
  at: PannerNode;
  /** The car's shell, when you sit in it */
  shell: BiquadFilterNode;
  sources: AudioScheduledSourceNode[];
  whine: OscillatorNode;
  whine2: OscillatorNode;
  motor: GainNode;
  /** The petrol engine's dullness */
  tone: BiquadFilterNode;
  roll: BiquadFilterNode;
  road: GainNode;
  /** The blocks' hum and its octave; water under the tyres; stones (made when it first rolls on any) */
  hum: BiquadFilterNode;
  hum2: BiquadFilterNode;
  drone: GainNode;
  hiss: GainNode;
  stones: { src: AudioBufferSourceNode; gain: GainNode } | null;
  windBand: BiquadFilterNode;
  wind: GainNode;
  squeal: OscillatorNode;
  squealGain: GainNode;
  squeal2: OscillatorNode;
  squeal2Gain: GainNode;
  scrub: GainNode;
  /** The brakes: the pads' rush, its pitch, and the tyres working near their grip */
  pads: GainNode;
  padsBand: BiquadFilterNode;
  bite: GainNode;
  grind: GainNode;
  rustle: GainNode;
  wash: GainNode;
}

/** What the car is doing this frame, for its sound. */
export interface CarNoise {
  x: number;
  y: number;
  z: number;
  /** m/s, either way */
  speed: number;
  /** Someone is at the wheel: a petrol engine idles */
  on?: boolean;
  /** 0 to 1: how hard the motor pulls (the pedal, or for others' cars how fast it speeds up) */
  load: number;
  /** 0 to 1: how hard it slows down on the motor */
  regen: number;
  /** 0 to 1: how hard the brakes are held on */
  brake?: number;
  /** 0 to 1: how hard the tyres slide */
  skid: number;
  /** m/s the tyres slide over the ground (a locked wheel: about the car's speed); the screech rises with it */
  slide?: number;
  /** On grass, earth or gravel rather than paving */
  rough: boolean;
  /** What its tyres roll on (world/roadFeel.ts), and how wet and white that is (0..1) */
  tread: Tread;
  wet?: number;
  snow?: number;
  /** Off the ground (world/carBody.ts rideHeight): the tyres touch nothing, so they are still */
  air?: boolean;
  /** m/s it slides along something hard (a wall, a fence): the body grinding along it */
  scrape?: number;
  /** 0 to 1: pushing through a hedge, by how much of it is in and how fast (the leaves and twigs) */
  brush?: number;
  /** 0 to 1: how hard it pushes through water (deep and fast) */
  wade?: number;
  /** Its motor drowned in the water: no whine */
  dead?: boolean;
  /** Heard from its own seat: duller, all but the wind quieter */
  inside?: boolean;
}

/** How loud the pads and the tyres are, full on the brakes. */
const BRAKES = { pads: 0.055, bite: 0.065 };
/** Up to which speed (m/s) each gear pulls, and the engine's revolutions a minute idling and where it changes up. */
const GEARS = [4.5, 9, 15, 23, 33, 60];
const REVS = [850, 3600];

export class CarSound {
  private loop: Loop | null = null;
  private revs = REVS[0];
  private rolled = false; // it has driven since it last came to a stop

  /** `engine`: a petrol engine with gears (the village's everyday cars), or a quad's one cylinder, instead of the electric motor's whine. */
  constructor(private engine: boolean | 'quad' = false) {}

  /** Every frame the car is in the game. */
  update(n: CarNoise): void {
    if (!this.loop && n.speed < 0.5) return; // not before it first moves
    const c = sound.context();
    if (!c) return;
    const a = (this.loop ??= this.start(c, n));
    const t = c.currentTime;
    const v = n.speed;
    a.at.positionX.setTargetAtTime(n.x, t, 0.03);
    a.at.positionY.setTargetAtTime(n.y + 0.5, t, 0.03);
    a.at.positionZ.setTargetAtTime(n.z, t, 0.03);
    a.shell.frequency.setTargetAtTime(n.inside ? 950 : 20000, t, 0.06);
    // The motor: about 80 Hz at a crawl to 1.5 kHz flat out, its second note a little off three times higher.
    const f = 80 + v * 26;
    const pull = 0.35 + 0.65 * Math.max(n.load, 0.6 * n.regen);
    if (this.engine === 'quad') {
      // One cylinder on a belt: the revs jump up with the throttle and climb on with the speed, a bang every second turn;
      // in the air, nothing to push against, they run up. Its note over it is the fat silencer's rasp, open on the throttle.
      const rpm = 1450 + (n.air ? 4300 : 3000) * n.load + 3300 * Math.min(1, v / 17);
      this.revs += (rpm - this.revs) * (rpm > this.revs ? 0.11 : 0.05);
      const hz = this.revs / 60 / 2;
      a.whine2.frequency.setTargetAtTime(hz, t, 0.03);
      a.whine.frequency.setTargetAtTime(hz * 2.01, t, 0.03);
      a.tone.frequency.setTargetAtTime(190 + 950 * n.load + this.revs * 0.06, t, 0.06);
      a.motor.gain.setTargetAtTime(n.dead || !(n.on || v > 0.3) ? 0 : 0.085 + 0.1 * n.load + Math.min(0.03, v * 0.002), t, 0.1);
    } else if (this.engine) {
      // Four cylinders: two bangs a turn, and their half as a rougher note under it; up through the gears, down to idle.
      const g = GEARS.findIndex((top) => v < top);
      const from = g > 0 ? GEARS[g - 1] * 0.55 : 0;
      const rpm = Math.max(REVS[0] + 900 * n.load * (v < 3 ? 1 : 0), REVS[0] + (REVS[1] - REVS[0]) * Math.min(1, (v - from) / (GEARS[Math.max(0, g)] - from)));
      this.revs += (rpm - this.revs) * 0.12;
      const hz = (this.revs / 60) * 2;
      a.whine.frequency.setTargetAtTime(hz, t, 0.04);
      a.whine2.frequency.setTargetAtTime(hz / 2, t, 0.04);
      a.tone.frequency.setTargetAtTime(160 + 500 * n.load + v * 14, t, 0.08);
      a.motor.gain.setTargetAtTime(n.dead || !(n.on || v > 0.3) ? 0 : 0.045 + 0.06 * n.load + Math.min(0.03, v * 0.0015), t, 0.12);
    } else {
      a.whine.frequency.setTargetAtTime(f, t, 0.05);
      a.whine2.frequency.setTargetAtTime(f * 3.02, t, 0.05);
      a.motor.gain.setTargetAtTime(Math.min(0.035, 0.002 + v * 0.0012) * pull * (v > 0.3 && !n.dead ? 1 : 0), t, n.dead ? 0.25 : 0.08);
    }
    // The tyres: a rush that opens up with speed, by what they roll on. In the air they fade out (about a tenth of a
    // second) and come back as it lands (the thump is world/car.ts landed).
    const r = rolling(n.tread, v, n.wet, n.snow);
    const down = n.air ? 0 : 1;
    const soon = n.air ? 0.04 : 0.1;
    a.roll.frequency.setTargetAtTime(r.cut, t, 0.1);
    a.road.gain.setTargetAtTime(down * r.rush, t, soon);
    a.hum.frequency.setTargetAtTime(Math.max(40, r.hum), t, 0.05);
    a.hum2.frequency.setTargetAtTime(Math.max(80, 2 * r.hum), t, 0.05);
    a.drone.gain.setTargetAtTime(down * r.drone, t, soon);
    a.hiss.gain.setTargetAtTime(down * r.hiss, t, soon);
    if (r.grit > 0.05 && !a.stones) a.sources.push((a.stones = stoneLoop(c, a.shell, 2300)).src);
    if (a.stones) {
      a.stones.gain.gain.setTargetAtTime(down * 0.55 * r.grit, t, soon);
      a.stones.src.playbackRate.setTargetAtTime(Math.min(1.7, 0.45 + v / 14), t, 0.1);
    }
    // The brakes (they made no sound at all, 25 Dec 2026): the pads' dry rush, there with the pedal and lower as it slows;
    // full on them, the tyres near their grip, a scrub that comes and goes as ABS lets them roll. Under the road's own
    // rush at speed. It stands: a creak, and the body coming back on its springs.
    const held = Math.min(1, Math.max(0, n.brake ?? 0));
    const rub = down * held * Math.min(1, v / 2.5);
    const bite = down * Math.max(0, held - 0.6) * 2.5 * Math.min(1, v / 7);
    a.padsBand.frequency.setTargetAtTime(620 + v * 26, t, 0.05);
    a.pads.gain.setTargetAtTime(BRAKES.pads * rub * (0.5 + 0.5 * held), t, rub > 0 ? 0.015 : 0.05);
    a.bite.gain.setTargetAtTime((n.rough ? 1.6 : 1) * BRAKES.bite * bite, t, bite > 0 ? 0.03 : 0.06);
    if (v > 2.5) this.rolled = true;
    else if (v < 0.3 && this.rolled) {
      this.rolled = false;
      if (held > 0.1) act('halt', 0.5 + 0.5 * held, { x: n.x, y: n.y + 0.3, z: n.z });
    }
    // The wind: only at speed, rising with its square.
    a.windBand.frequency.setTargetAtTime(500 + v * 18, t, 0.2);
    a.wind.gain.setTargetAtTime((n.inside ? 0.12 : 0.07) * Math.min(1, (v / 55) ** 2), t, 0.2);
    // Sliding: a squeal on paving, a scrub on grass or gravel. The faster the rubber slides over the road,
    // the louder it screeches and the lower and rougher it gets (a locked wheel's long howl), its upper note
    // coming in as it gets hard.
    const s = n.air ? 0 : Math.min(1, Math.max(0, n.skid)); // nothing to slide on in the air
    const slide = Math.min(15, Math.max(0, n.slide ?? 3 * s));
    a.squeal.frequency.setTargetAtTime(880 - slide * 12 + v * 4, t, 0.08);
    a.squeal2.frequency.setTargetAtTime((880 - slide * 12 + v * 4) * 1.49, t, 0.08);
    a.squealGain.gain.setTargetAtTime(n.rough ? 0 : Math.min(0.13, (0.05 + 0.006 * slide) * s), t, s > 0 ? 0.03 : 0.08);
    a.squeal2Gain.gain.setTargetAtTime(n.rough ? 0 : 0.35 * Math.max(0, s - 0.4), t, 0.05);
    a.scrub.gain.setTargetAtTime(n.rough ? Math.min(0.3, (0.15 + 0.01 * slide) * s) : 0.05 * s, t, 0.05);
    // Along a wall: a harsh grinding that rises with the speed; through a hedge, leaves and twigs; through water, a
    // rushing slosh. All from the same noise.
    const grind = Math.min(1, (n.scrape ?? 0) / 10);
    a.grind.gain.setTargetAtTime(grind > 0.02 ? 0.05 + 0.2 * grind : 0, t, grind > 0.02 ? 0.02 : 0.08);
    a.rustle.gain.setTargetAtTime(0.35 * Math.min(1, n.brush ?? 0), t, 0.05);
    a.wash.gain.setTargetAtTime(0.4 * Math.min(1, n.wade ?? 0), t, 0.1);
  }

  private start(c: AudioContext, n: CarNoise): Loop {
    const out = sound.at(n.x, n.y + 0.5, n.z, 4) as PannerNode;
    // Everything through the car's shell when you sit in it: open outside, closed to a dull rumble inside.
    const at = c.createBiquadFilter();
    at.type = 'lowpass';
    at.frequency.value = 20000;
    at.Q.value = 0.5;
    at.connect(out);
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    src.loop = true;
    const gain = (v = 0) => {
      const g = c.createGain();
      g.gain.value = v;
      return g;
    };
    const filter = (type: BiquadFilterType, f: number, q = 1) => {
      const b = c.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      return b;
    };
    const osc = (type: OscillatorType, f: number) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = f;
      return o;
    };
    // The motor's two notes.
    const motor = gain();
    const whine = osc(this.engine ? 'sawtooth' : 'triangle', 80);
    const whine2 = osc(this.engine ? 'sawtooth' : 'sine', 240);
    const second = gain(this.engine ? 0.6 : 0.25);
    const tone = filter('lowpass', this.engine ? 220 : 20000, 0.8);
    whine.connect(motor);
    whine2.connect(second).connect(motor);
    motor.connect(tone).connect(at);
    // One noise for the tyres, the wind and the scrub, each through its own filter.
    const roll = filter('lowpass', 250, 0.7);
    const road = gain();
    src.connect(roll).connect(road).connect(at);
    // On blocks: the noise through two narrow bands, on the beat of the blocks and an octave over it.
    const hum = filter('bandpass', 60, 7);
    const hum2 = filter('bandpass', 120, 7);
    const octave = gain(0.55);
    const drone = gain();
    src.connect(hum).connect(drone).connect(at);
    src.connect(hum2).connect(octave).connect(drone);
    // Water under the tread: only the high of it.
    const hiss = gain();
    src.connect(filter('highpass', 2600, 0.6)).connect(hiss).connect(at);
    const windBand = filter('bandpass', 600, 0.6);
    const wind = gain();
    src.connect(windBand).connect(wind).connect(at);
    const scrub = gain();
    src.connect(filter('bandpass', 1400, 0.9)).connect(scrub).connect(at);
    const pads = gain();
    const padsBand = filter('bandpass', 900, 0.8);
    src.connect(padsBand).connect(pads).connect(at);
    const bite = gain();
    const pulse = osc('sine', 12); // ABS
    const pulseDepth = gain(0.45);
    const pulsed = gain(1);
    pulse.connect(pulseDepth).connect(pulsed.gain);
    src.connect(filter('bandpass', 480, 1.1)).connect(pulsed).connect(bite).connect(at);
    // The squeal: a sawtooth that wavers (a slow wobble on its pitch), through a narrow band.
    const squeal = osc('sawtooth', 850);
    const wobble = osc('sine', 6.3);
    const depth = gain(35);
    wobble.connect(depth).connect(squeal.frequency);
    const squealBand = filter('bandpass', 1150, 5);
    const squealGain = gain();
    squeal.connect(squealBand).connect(squealGain).connect(at);
    // Its upper note, a fifth over it and wavering the other way, mixed into the same squeal (only as it gets hard).
    const squeal2 = osc('sawtooth', 1270);
    const depth2 = gain(-50);
    wobble.connect(depth2).connect(squeal2.frequency);
    const squeal2Gain = gain();
    squeal2.connect(filter('bandpass', 1700, 6)).connect(squeal2Gain).connect(squealGain);
    // Grinding along a wall: two bands of the noise, a gritty high one and a low rumble of the panel.
    const grind = gain();
    src.connect(filter('bandpass', 2600, 1.5)).connect(grind).connect(at);
    src.connect(filter('bandpass', 420, 2.5)).connect(grind);
    // Leaves and twigs: the high noise, its loudness flickering (a fast wobble on the gain).
    const rustle = gain();
    const flick = osc('sine', 11);
    const flickDepth = gain(0.6);
    const rustleAmp = gain(1);
    flick.connect(flickDepth).connect(rustleAmp.gain);
    src.connect(filter('highpass', 2400, 0.7)).connect(rustleAmp).connect(rustle).connect(at);
    // Water: a low rush that sloshes (a slow wobble).
    const wash = gain();
    const slosh = osc('sine', 1.4);
    const sloshDepth = gain(0.5);
    const washAmp = gain(1);
    slosh.connect(sloshDepth).connect(washAmp.gain);
    src.connect(filter('lowpass', 650, 0.8)).connect(washAmp).connect(wash).connect(at);
    const sources = [src, whine, whine2, squeal, squeal2, wobble, flick, slosh, pulse];
    for (const s of sources) s.start();
    return { at: out, shell: at, sources, whine, whine2, motor, tone, roll, road, hum, hum2, drone, hiss, stones: null, windBand, wind, squeal, squealGain, squeal2, squeal2Gain, scrub, pads, padsBand, bite, grind, rustle, wash };
  }

  /** One of its axles goes over a joint in the slabs at `v` m/s (world/roadFeel.ts Joints). */
  joint(v: number, rear: boolean): void {
    if (this.loop && sound.context()) beat(this.loop.shell, v, rear);
  }

  /** Someone takes its door by the handle (bodySound.ts). */
  latch(x: number, y: number, z: number): void {
    act('handle', 1.5, { x, y: y + 0.9, z });
  }

  /** A thump from (x, y, z): `strength` about the speed of the knock (m/s), 1 a kerb, 10 a crash. */
  thump(x: number, y: number, z: number, strength: number): void {
    const c = sound.context();
    const at = sound.at(x, y + 0.5, z, 3);
    if (!c || !at || !(strength > 0)) return;
    const t = c.currentTime;
    const loud = Math.min(1, strength / 8);
    // The body's weight: a low note that drops.
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(75, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    const og = c.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.05 + 0.5 * loud, t + 0.01);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(og).connect(at);
    o.start(t);
    o.stop(t + 0.32);
    // The knock itself: a burst of dull noise.
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    const low = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 180 + strength * 30;
    const g = c.createGain();
    g.gain.setValueAtTime(Math.min(1, 0.04 + strength / 8), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(low).connect(g).connect(at);
    src.start(t);
    src.stop(t + 0.4);
  }

  /** The car is taken away: the loop stops. */
  dispose(): void {
    if (!this.loop) return;
    for (const s of this.loop.sources) s.stop();
    this.loop.at.disconnect();
    this.loop = null;
  }
}
