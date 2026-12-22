import { sound } from '../sound';
import { windFor } from './dropFrame';

/**
 * What you hear in your own drop, made in code as the game's other sounds are: the wind past your ears, louder and
 * sharper the faster you fall; the canopy streaming out of its pack and catching the air with a soft thump; then a
 * quiet glide with the cloth fluttering, livelier in a turn. Your own, from the middle; the settings' volume and Sound
 * off count as for everything else.
 */

let noise: AudioBuffer | null = null;
function noiseOf(ctx: AudioContext): AudioBuffer {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

interface Wind {
  src: AudioBufferSourceNode;
  beat: OscillatorNode;
  beatDepth: GainNode;
  body: BiquadFilterNode;
  low: GainNode;
  high: GainNode;
  cloth: GainNode;
}

/** The canopy opening: the cloth streaming out (a rising rush), then the thump and the snap as it fills. */
function opening(ctx: AudioContext, dest: AudioNode): void {
  const t = ctx.currentTime;
  const full = t + 0.6; // when it starts to brake (shared/parachute.mjs DROP.open)
  const rush = ctx.createBufferSource();
  rush.buffer = noiseOf(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 0.8;
  band.frequency.setValueAtTime(700, t);
  band.frequency.exponentialRampToValueAtTime(2400, full);
  band.frequency.exponentialRampToValueAtTime(500, full + 0.7);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, full - 0.05);
  g.gain.exponentialRampToValueAtTime(0.4, full + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, full + 0.75);
  rush.connect(band).connect(g).connect(dest);
  rush.start(t, Math.random());
  rush.stop(full + 0.8);
  const thump = ctx.createOscillator();
  thump.frequency.setValueAtTime(95, full);
  thump.frequency.exponentialRampToValueAtTime(42, full + 0.22);
  const tg = ctx.createGain();
  tg.gain.setValueAtTime(0.0001, full);
  tg.gain.exponentialRampToValueAtTime(0.5, full + 0.02);
  tg.gain.exponentialRampToValueAtTime(0.0001, full + 0.32);
  thump.connect(tg).connect(dest);
  thump.start(full);
  thump.stop(full + 0.35);
}

export class DropSound {
  private wind: Wind | null = null;
  private opened = false;
  private t = 0;

  /**
   * Each frame: `dropping` in a drop, `speed` through the air (m/s), `canopy` seconds since the canopy began to open
   * (null: in the free fall), `steer` the steering under it (-1 to 1).
   */
  update(dt: number, dropping: boolean, speed: number, canopy: number | null, steer: number): void {
    const ctx = sound.context();
    const dest = sound.outside();
    if (!ctx || !dest || !dropping) {
      this.stop();
      return;
    }
    const w = (this.wind ??= this.start(ctx, dest));
    // Heard from its beginning only (not a canopy already out: a page that was behind).
    if (canopy !== null && !this.opened) {
      this.opened = true;
      if (canopy < 0.3) opening(ctx, dest);
    }
    this.t += dt;
    const open = canopy === null ? 0 : Math.max(0, Math.min(1, (canopy - 0.5) / 1.2));
    const f = windFor(speed, open, steer);
    const gust = 1 + 0.14 * Math.sin(this.t * 1.7) + 0.09 * Math.sin(this.t * 4.3 + 1);
    const now = ctx.currentTime;
    w.body.frequency.setTargetAtTime(f.pitch * (0.9 + 0.1 * gust), now, 0.12);
    w.low.gain.setTargetAtTime(f.low * gust, now, 0.12);
    w.high.gain.setTargetAtTime(f.high * gust, now, 0.12);
    w.cloth.gain.setTargetAtTime(f.flutter, now, 0.2);
    w.beatDepth.gain.setTargetAtTime(f.flutter * 0.8, now, 0.2);
    w.beat.frequency.setTargetAtTime(8 + 4 * Math.abs(steer) + 1.5 * Math.sin(this.t * 0.9), now, 0.2);
  }

  private start(ctx: AudioContext, dest: AudioNode): Wind {
    const src = ctx.createBufferSource();
    src.buffer = noiseOf(ctx);
    src.loop = true;
    const gain = (v = 0): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const filter = (type: BiquadFilterType, hz: number, q: number): BiquadFilterNode => {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = hz;
      b.Q.value = q;
      return b;
    };
    const body = filter('lowpass', 300, 0.7);
    const low = gain();
    src.connect(body).connect(low).connect(dest);
    const high = gain();
    src.connect(filter('bandpass', 2600, 0.6)).connect(high).connect(dest);
    // The cloth: a duller band whose loudness beats a few times a second.
    const cloth = gain();
    src.connect(filter('bandpass', 750, 1.1)).connect(cloth).connect(dest);
    const beat = ctx.createOscillator();
    const beatDepth = gain();
    beat.frequency.value = 8;
    beat.connect(beatDepth).connect(cloth.gain);
    src.start(0, Math.random() * 2);
    beat.start();
    return { src, beat, beatDepth, body, low, high, cloth };
  }

  private stop(): void {
    this.opened = false;
    const w = this.wind;
    if (!w) return;
    this.wind = null;
    try {
      const now = w.src.context.currentTime;
      for (const g of [w.low, w.high, w.cloth, w.beatDepth]) g.gain.setTargetAtTime(0, now, 0.18);
      w.src.stop(now + 1.2);
      w.beat.stop(now + 1.2);
    } catch {
      // already stopped
    }
  }
}
