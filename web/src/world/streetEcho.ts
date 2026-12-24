import type { Echo } from './soundPaths';

/**
 * The walls round you answering a loud sound (24 Dec 2026): what goes in comes back as the few echoes of world/soundPaths.ts,
 * each as late, as dull and as loud as its wall is far, from that wall's side, and a little of it once more between the
 * walls. A house front is not a mirror: each echo is spread over a twentieth of a second by one short burst of noise. Made in
 * code from web audio's own nodes, one small set for every loud sound together.
 */
export const SPREAD_S = 0.07; // s
/** How much of the echoes goes round again. The taps' gains are at most a half and there are three: this keeps it dying away. */
const AGAIN = 0.28;
/** m: where an echo is placed, on its wall's side; far enough that a few steps don't turn it. */
const AWAY = 60;
/** An echo changes place (you walked on) by going quiet first: fading a delay would bend its tone. */
const QUIET_S = 0.09;

interface Tap { delay: DelayNode; dull: BiquadFilterNode; gain: GainNode; pan: PannerNode; echo: Echo | null }

export class StreetEcho {
  readonly into: GainNode;
  private taps: Tap[] = [];

  /** `out`: where the echoes go; `spread`: a short burst of noise (world/acoustics.ts impulse), one channel. */
  constructor(private c: BaseAudioContext, out: AudioNode, spread: Float32Array<ArrayBuffer>, most: number) {
    this.into = c.createGain();
    this.into.channelCount = 1;
    this.into.channelCountMode = 'explicit';
    // As loud out as in: a convolver's own levelling is meant for a hall's long tail and leaves a short burst 23 dB down.
    const wall = c.createConvolver();
    wall.normalize = false;
    const all = Math.sqrt(spread.reduce((sum, v) => sum + v * v, 0)) || 1;
    const burst = c.createBuffer(1, spread.length, c.sampleRate);
    burst.copyToChannel(spread.map((v) => v / all), 0);
    wall.buffer = burst;
    this.into.connect(wall);
    const again = c.createGain();
    again.gain.value = AGAIN;
    for (let i = 0; i < most; i++) {
      const delay = c.createDelay(0.4);
      const dull = c.createBiquadFilter();
      dull.type = 'lowpass';
      dull.Q.value = 0.3;
      const gain = c.createGain();
      gain.gain.value = 0;
      const pan = c.createPanner();
      pan.panningModel = 'equalpower';
      pan.rolloffFactor = 0; // how loud it is follows from the wall, not from here
      wall.connect(delay).connect(dull).connect(gain);
      again.connect(delay);
      gain.connect(pan).connect(out);
      gain.connect(again);
      this.taps.push({ delay, dull, gain, pan, echo: null });
    }
  }

  /** The echoes where the ears are now (at `ear`): each tap goes to the wall nearest to the one it had, so that little changes as you walk. */
  set(list: readonly Echo[], ear: { x: number; y: number; z: number }): void {
    const t = this.c.currentTime;
    const left = [...list];
    for (const tap of this.taps) {
      let best = -1;
      if (tap.echo) for (let i = 0; i < left.length; i++) if (left[i].way === tap.echo.way && (best < 0 || Math.abs(left[i].delay - tap.echo.delay) < Math.abs(left[best].delay - tap.echo.delay))) best = i;
      const e = best >= 0 ? left.splice(best, 1)[0] : null;
      if (e) this.move(tap, e, t);
      else if (tap.echo) (tap.echo = null), tap.gain.gain.setTargetAtTime(0, t, QUIET_S / 3);
    }
    for (const tap of this.taps) if (!tap.echo && left.length) this.move(tap, left.shift()!, t);
    // From the wall's side, as far as the ears turn: a point on the way there, along with the ears.
    for (const tap of this.taps) {
      if (!tap.echo) continue;
      for (const [axis, v] of [['positionX', ear.x - Math.sin(tap.echo.way) * AWAY], ['positionY', ear.y], ['positionZ', ear.z - Math.cos(tap.echo.way) * AWAY]] as const) tap.pan[axis].setTargetAtTime(v, t, 0.05);
    }
  }

  private move(tap: Tap, e: Echo, t: number): void {
    const was = tap.echo;
    if (was && was.way === e.way && Math.abs(was.delay - e.delay) < 0.004 && Math.abs(was.gain - e.gain) < 0.03) return;
    tap.echo = e;
    const g = tap.gain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0, t, was ? QUIET_S / 4 : 0.001);
    const then = t + (was ? QUIET_S : 0.005);
    tap.delay.delayTime.cancelScheduledValues(t);
    tap.delay.delayTime.setValueAtTime(e.delay, then);
    tap.dull.frequency.cancelScheduledValues(t);
    tap.dull.frequency.setValueAtTime(e.cut, then);
    g.setTargetAtTime(e.gain, then, 0.03);
  }

  /** Dev build: what answers now. */
  get now(): Echo[] {
    return this.taps.flatMap((t) => (t.echo ? [t.echo] : []));
  }
}
