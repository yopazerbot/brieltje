import { sound } from '../sound';
import { silent, VOICES, voices, type Rubs, type Voices } from './bikeVoices';
import { beat, stoneLoop } from './carSound';
import { rolling, type Tread } from './roadFeel';

/**
 * A bike's sounds, all made in code (nothing to download), from where the bike is:
 *
 * - the bell: two quick strikes of a small dome bell, a bright note with the uneven overtones of
 *   struck metal, ringing out for half a second;
 * - the tyres on the road, a soft rush that rises with speed, by what is under them (world/roadFeel.ts): stones crunch on
 *   gravel, the mudguards rattle on clinkers, and each wheel knocks over a joint between two slabs;
 * - the freewheel ticking while it rolls without pedalling, faster with the speed;
 * - a skidding back wheel, a wall it rubs along, the brakes, the chain, and on your own the wind (world/bikeVoices.ts);
 * - a knock when it runs into something.
 *
 * The rolling sound starts when the bike first moves (after a first click or key: browsers keep
 * sound off until then).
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

/** The bell's partials: a dome's struck note and its inharmonic overtones, each with its share and how long it rings (s). */
const BELL: [number, number, number][] = [[1, 1, 0.55], [2.76, 0.45, 0.3], [5.4, 0.22, 0.16], [8.9, 0.1, 0.08]];
const BELL_HZ = 2350;

/** Ring a bell at (x, y, z): two strikes. */
export function ringBell(x: number, y: number, z: number): void {
  const c = sound.context();
  const at = sound.at(x, y, z, 3);
  if (!c || !at) return;
  const t0 = c.currentTime;
  for (const [k, strike] of [[0, 1], [0.13, 0.85]] as const) {
    const t = t0 + k;
    for (const [ratio, share, ring] of BELL) {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(BELL_HZ * ratio * (1 + (Math.random() - 0.5) * 0.004), t);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09 * share * strike, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
      o.connect(g).connect(at);
      o.start(t);
      o.stop(t + ring + 0.02);
    }
    // The clapper's tick on the dome.
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    const band = c.createBiquadFilter();
    band.type = 'highpass';
    band.frequency.value = 3500;
    const g = c.createGain();
    g.gain.setValueAtTime(0.05 * strike, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    src.connect(band).connect(g).connect(at);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.03);
  }
}

/** What the bike is doing this frame, for its sound. */
export interface BikeNoise {
  x: number;
  y: number;
  z: number;
  /** m/s */
  speed: number;
  /** Rolling without pedalling: the freewheel ticks */
  coasting: boolean;
  /** What it rolls on, and how wet and white that is (0..1) */
  tread: Tread;
  wet: number;
  snow: number;
  /** Off the ground: its tyres are quiet */
  air: boolean;
  /** What else it does; null further off, where none of it is heard */
  rubs: Rubs | null;
}

/** How much of its mudguards, chain and basket rattles on each of these. */
const RATTLE: Partial<Record<Tread, number>> = { clinker: 0.34, pavers: 0.13, gravel: 0.12, soft: 0.05 };

interface Loop {
  at: PannerNode;
  src: AudioBufferSourceNode;
  roll: BiquadFilterNode;
  road: GainNode;
  stones: { src: AudioBufferSourceNode; gain: GainNode } | null;
  /** Its other voices, each made the first time it is heard, and how loud each was asked to be */
  more: Partial<Record<keyof Voices, { band: BiquadFilterNode; gain: GainNode; was: number }>>;
}

export class BikeSound {
  private loop: Loop | null = null;
  private tick = 0;
  private readonly voices = silent();

  /** Every frame the bike is in sight. */
  update(n: BikeNoise, dt: number): void {
    if (!this.loop && n.speed < 0.3) return; // not before it first moves
    const c = sound.context();
    if (!c) return;
    const a = (this.loop ??= this.start(c, n));
    const t = c.currentTime;
    const v = n.speed;
    a.at.positionX.setTargetAtTime(n.x, t, 0.03);
    a.at.positionY.setTargetAtTime(n.y + 0.3, t, 0.03);
    a.at.positionZ.setTargetAtTime(n.z, t, 0.03);
    // Thin tyres: lighter than a car's and brighter, and in the wet they hiss.
    const r = rolling(n.tread, v, n.wet, n.snow);
    a.roll.frequency.setTargetAtTime((240 + 1.5 * r.cut) * (1 + 0.6 * n.wet), t, 0.1);
    a.road.gain.setTargetAtTime(n.air ? 0 : Math.min(0.09, r.rush), t, n.air ? 0.03 : 0.1);
    const slips = n.rubs && n.tread === 'gravel' ? 0.7 * n.rubs.slips : 0; // stones thrown up
    const grit = n.air ? 0 : Math.min(1, v / 6) * ((RATTLE[n.tread] ?? 0) * (1 - n.snow) + 0.8 * r.grit + slips);
    if (grit > 0.03 && !a.stones) a.stones = stoneLoop(c, a.at, 2900);
    if (a.stones) {
      a.stones.gain.gain.setTargetAtTime(0.4 * grit, t, 0.1);
      a.stones.src.playbackRate.setTargetAtTime(Math.min(1.5, 0.5 + v / 9), t, 0.1);
    }
    if (n.rubs) voices(this.voices, n.rubs, v, n.tread, n.wet, n.snow);
    for (const name of VOICES) {
      const { hz, q, gain } = this.voices[name], loud = n.rubs && gain > 0.0006 ? gain : 0;
      let m = a.more[name];
      if (!m) {
        if (!loud) continue;
        const band = c.createBiquadFilter(), out = c.createGain();
        band.type = 'bandpass';
        band.frequency.value = hz;
        out.gain.value = 0;
        a.src.connect(band).connect(out).connect(a.at);
        m = a.more[name] = { band, gain: out, was: 0 };
      }
      if (!loud && !m.was) continue;
      m.band.frequency.setTargetAtTime(hz, t, 0.04);
      m.band.Q.setTargetAtTime(q, t, 0.04);
      m.gain.gain.setTargetAtTime(loud, t, loud > m.was ? 0.025 : 0.07);
      m.was = loud;
    }
    // The freewheel: a click per pawl passing, about six a metre, at most twenty-five a second.
    if (n.coasting && v > 0.8) {
      this.tick += dt * Math.min(25, v * 6);
      if (this.tick >= 1) {
        this.tick %= 1;
        this.click(c, a.at, v);
      }
    } else this.tick = 0;
  }

  /** One of its wheels goes over a joint in the slabs at `v` m/s (world/roadFeel.ts Joints). */
  joint(v: number, rear: boolean): void {
    if (this.loop) beat(this.loop.at, v, rear, 0.7);
  }

  /** A wheel knocked up a kerb or dropped off one at `v` m/s: the tyre's thud, and the mudguard and the bell jumping. */
  kerb(v: number, rear: boolean): void {
    if (!this.loop) return;
    const loud = Math.min(1, v / 2.6);
    beat(this.loop.at, 6 + 6 * loud, rear, 0.9 + 0.8 * loud);
    const c = this.loop.at.context, t = c.currentTime + 0.012;
    for (const [hz, q, gain, long] of [[2700, 6, 0.05, 0.09], [4700, 16, 0.022, 0.2]] as const) {
      const src = c.createBufferSource();
      src.buffer = noiseBuffer(c as AudioContext);
      const band = c.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = hz * (0.94 + 0.12 * Math.random());
      band.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(gain * loud, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + long);
      src.connect(band).connect(g).connect(this.loop.at);
      src.start(t, Math.random() * 0.5);
      src.stop(t + long + 0.02);
    }
  }

  /** Two fat tyres and their springs coming down on earth at `v` m/s: a dull thud, a breath of oil, a rattle when it is hard. */
  land(x: number, y: number, z: number, v: number): void {
    const c = sound.context();
    const at = sound.at(x, y + 0.2, z, 2.5);
    if (!c || !at || !(v > 0.6)) return;
    const t = c.currentTime;
    const loud = Math.min(1, v / 5);
    const o = c.createOscillator();
    o.frequency.setValueAtTime(96, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    const og = c.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.3 * loud, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    o.connect(og).connect(at);
    o.start(t);
    o.stop(t + 0.2);
    for (const [hz, q, gain, late, long] of [[420, 0.7, 0.22, 0, 0.1], [1500, 1.2, 0.07, 0.02, 0.16], [3100, 5, 0.05 * loud, 0.05, 0.07]] as const) {
      const src = c.createBufferSource();
      src.buffer = noiseBuffer(c);
      const band = c.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = hz;
      band.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t + late);
      g.gain.exponentialRampToValueAtTime(gain * loud + 0.0002, t + late + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + late + long);
      src.connect(band).connect(g).connect(at);
      src.start(t + late, Math.random() * 0.5);
      src.stop(t + late + long + 0.02);
    }
  }

  /** A knock from (x, y, z): `strength` about the speed of the knock (m/s). */
  thump(x: number, y: number, z: number, strength: number): void {
    const c = sound.context();
    const at = sound.at(x, y + 0.4, z, 2);
    if (!c || !at || !(strength > 0)) return;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    const low = c.createBiquadFilter();
    low.type = 'bandpass';
    low.frequency.value = 600 + strength * 80;
    low.Q.value = 1.2;
    const g = c.createGain();
    g.gain.setValueAtTime(Math.min(0.6, 0.05 + strength / 12), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    src.connect(low).connect(g).connect(at);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.3);
  }

  /** Quiet again (out of sight, taken away). */
  stop(): void {
    if (!this.loop) return;
    this.loop.src.stop();
    this.loop.stones?.src.stop();
    this.loop.at.disconnect();
    this.loop = null;
  }

  private click(c: AudioContext, at: AudioNode, v: number): void {
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 4200;
    band.Q.value = 3;
    const g = c.createGain();
    g.gain.setValueAtTime(0.03 + Math.min(0.02, v * 0.002), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
    src.connect(band).connect(g).connect(at);
    src.start(t, Math.random() * 0.9);
    src.stop(t + 0.015);
  }

  private start(c: AudioContext, n: BikeNoise): Loop {
    const at = sound.at(n.x, n.y + 0.3, n.z, 3) as PannerNode;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    src.loop = true;
    const roll = c.createBiquadFilter();
    roll.type = 'lowpass';
    roll.frequency.value = 500;
    roll.Q.value = 0.7;
    const road = c.createGain();
    road.gain.value = 0;
    src.connect(roll).connect(road).connect(at);
    src.start();
    return { at, src, roll, road, stones: null, more: {} };
  }
}
