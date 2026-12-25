import * as THREE from 'three';
import { sound } from '../sound';
import { acoustics } from './acoustics';
import { audio } from './traffic';

/**
 * The bells of the church of Smetlede: at every full hour the hour bell strikes the hour (one to
 * twelve strokes), at the half hour a higher bell strikes once. Belgian time (Europe/Brussels) on
 * the server's shared clock, so everyone hears the same stroke; heard from the tower's belfry,
 * quieter and duller with distance (the air takes the highs first) and as late as sound travels
 * (343 m/s: about 2.5 s at our house). Heard from inside a house they come through its walls; in the
 * church they ring on longer (world/acoustics.ts), up in the tower beside them they are loudest, but
 * held under a level that could ever hurt. The small one also swings on a rope that players pull in
 * the church's porch (shared/churchLife.mjs).
 *
 * A stroke is made in code: a bell's partials (hum, prime, tierce, quint, nominal and the ones
 * above it, the hum and prime as slightly detuned pairs so they beat as a cast bell does), each
 * dying away at its own rate, and the clapper's knock.
 */

// Partials as a share of the prime: ratio, loudness, seconds to fade to about a third.
const PARTIALS: [number, number, number][] = [
  [0.5, 0.45, 5.5], [1.0, 0.55, 3.6], [1.183, 0.42, 3.0], [1.506, 0.2, 2.0], [2.0, 0.6, 2.4],
  [2.514, 0.22, 1.4], [2.662, 0.16, 1.2], [3.011, 0.16, 1.0], [4.07, 0.09, 0.7],
];
const HOUR_BELL = 196; // Hz, the prime (its strike note a G4)
const HALF_BELL = 294; // Hz (a D5)
const SPACING = 2.4; // s between strokes
const LOUD = 0.55; // at the reference distance
const BESIDE = 0.75; // up in the tower beside them, after the limiter: some 40 % of what a speaker can give
const NAVE = 0.3; // under the tower's floors, in the church
/**
 * Out of doors the strokes go through a limiter too: on the square they ran into one another up to one and a half times what
 * a speaker can give, and crackled (25 Dec 2026). What stays under its threshold (dB) passes as loud as it was, from some
 * 100 m off nearly all: the node brings everything up by itself (the standard's 0.6 of what it takes off a full signal), and
 * `gain` takes that back.
 */
const OUTDOORS = { threshold: -9, ratio: 20, gain: 10 ** ((0.6 * -9 * (1 - 1 / 20)) / 20) };
const HALF_HOUR = 30 * 60 * 1000;

export class Bells {
  private offset = Date.now() - performance.now(); // shared clock minus local, ms
  private slot = -1;
  /**
   * Told of what rings before it does, also with the sound off (world/churchLife.ts moves the bells): the hour bell (0) or the
   * small one (1), its strokes, each so many seconds from now and how loud, and whether it swings.
   */
  struck: ((bell: 0 | 1, strokes: readonly (readonly [number, number])[], swings: boolean) => void) | null = null;
  private readonly ear = new THREE.Vector3();
  private hours = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: 'numeric', hourCycle: 'h23' });

  /** `belfry`: where the sound comes from (the tower's louvres). */
  constructor(private belfry: THREE.Vector3) {}

  /** Line up with the server's clock (ms since 1970). */
  setClock(serverMs: number): void {
    this.offset = serverMs - performance.now();
  }

  /** Every frame (cheap): ring when a full or half hour has just begun. `ear` is the camera. */
  update(ear: THREE.Vector3): void {
    this.ear.copy(ear);
    const now = performance.now() + this.offset;
    const slot = Math.floor(now / HALF_HOUR);
    if (slot === this.slot) return;
    const first = this.slot < 0;
    this.slot = slot;
    // Not on joining, nor when the tab comes back long after the hour (Belgian hours begin on UTC's).
    if (first || now - slot * HALF_HOUR > 15000) return;
    const full = slot % 2 === 0;
    const hour = Number(this.hours.format(now)) % 12 || 12;
    this.ring(full ? hour : 1, full ? HOUR_BELL : HALF_BELL, ear);
  }

  /** Strike `count` times (also for trying it out), heard at `ear`. */
  ring(count: number, prime = HOUR_BELL, ear?: THREE.Vector3): void {
    this.play(prime, Array.from({ length: count }, (_, k) => [0.05 + k * SPACING, 1] as const), false, ear);
  }

  /** The hour bell tolled slowly: `count` strokes, `every` s apart (before a big wave on a horror night, world/horror.ts). */
  toll(count: number, every: number): void {
    this.play(HOUR_BELL, Array.from({ length: count }, (_, k) => [0.05 + k * every, 1] as const), false, this.ear);
  }

  /** The small bell swung by hand (shared/churchLife.mjs strokes). */
  swing(strokes: readonly (readonly [number, number])[]): void {
    this.play(HALF_BELL, strokes, true, this.ear);
  }

  private play(prime: number, strokes: readonly (readonly [number, number])[], swings: boolean, ear?: THREE.Vector3): void {
    if (!strokes.length) return;
    this.struck?.(prime === HALF_BELL ? 1 : 0, strokes, swings);
    const c = audio();
    if (!c || c.state !== 'running') return;
    const d = ear ? ear.distanceTo(this.belfry) : 50;
    // From the belfry: an own panner that carries further than the game's sounds, with the highs
    // taken off by the distance.
    const at = c.createPanner();
    at.panningModel = 'HRTF';
    at.distanceModel = 'inverse';
    at.refDistance = 25;
    at.rolloffFactor = 1;
    at.maxDistance = 5000;
    at.positionX.value = this.belfry.x;
    at.positionY.value = this.belfry.y;
    at.positionZ.value = this.belfry.z;
    const air = c.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = Math.max(1100, Math.min(16000, 16000 * Math.exp(-d / 380)));
    // In the tower beside them loud and long (its own echo carries them on, world/acoustics.ts); in the church under them
    // through the tower's floors; from a house through its walls; out of doors as they are. Nowhere louder than a limiter
    // lets through, however many strokes ring together.
    const room = acoustics.now?.room ?? 'outdoors';
    const tower = room === 'church' || room === 'tower';
    if (room === 'church') air.frequency.value = Math.min(air.frequency.value, 3800);
    const level = new GainNode(c, { gain: tower ? (room === 'church' ? NAVE : BESIDE) : OUTDOORS.gain });
    const held = new DynamicsCompressorNode(c, { attack: 0.002, release: 0.35, ...(tower ? { threshold: -20, knee: 6, ratio: 20 } : { threshold: OUTDOORS.threshold, knee: 0, ratio: OUTDOORS.ratio }) });
    air.connect(at).connect(held).connect(level).connect((tower ? sound.out() : sound.outside())!);
    const start = c.currentTime + d / 343;
    const ring = tower ? 1.5 : 1;
    for (const [s, loud] of strokes) this.stroke(c, air, start + s, prime * (1 + (Math.random() - 0.5) * 0.002), loud, ring);
    const last = strokes[strokes.length - 1][0];
    setTimeout(() => (at.disconnect(), level.disconnect()), (start - c.currentTime + last + SPACING + 8 * ring) * 1000);
  }

  /** One stroke at `t`: `loud` times as loud as out of doors, its partials ringing `ring` times as long. */
  private stroke(c: AudioContext, out: AudioNode, t: number, prime: number, loud = 1, ring = 1): void {
    const bus = c.createGain();
    bus.gain.value = LOUD * loud;
    bus.connect(out);
    for (const [ratio, amp, f] of PARTIALS) {
      const fade = f * ring;
      // The two lowest partials as pairs a little apart: the slow beat of a real bell.
      for (const detune of ratio <= 1 ? [-0.35, 0.35] : [0]) {
        const o = c.createOscillator();
        o.frequency.value = prime * ratio + detune;
        const g = c.createGain();
        const a = amp / (ratio <= 1 ? 2 : 1);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(a, t + 0.004 + 0.01 / ratio);
        g.gain.setTargetAtTime(0.0001, t + 0.02, fade);
        o.connect(g).connect(bus);
        o.start(t);
        o.stop(t + fade * 4.5);
      }
    }
    // The clapper's knock: a short burst of noise round 2.4 kHz.
    const len = Math.floor(c.sampleRate * 0.05);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const knock = c.createBufferSource();
    knock.buffer = buf;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2400;
    band.Q.value = 1.5;
    const kg = c.createGain();
    kg.gain.value = 0.35;
    knock.connect(band).connect(kg).connect(bus);
    knock.start(t);
    setTimeout(() => bus.disconnect(), (t - c.currentTime + 25 * ring) * 1000);
  }
}
