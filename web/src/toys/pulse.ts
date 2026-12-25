/**
 * The beat in what someone drums (toys/drums.ts), so that the people in the café can clap along: out of the blows of the
 * last seconds alone, whoever plays whatever. Each speed a beat can have is laid over them, with its halves and quarters:
 * the one they fall on best is it. Sure enough for a while, and it is on; lost, and it is off again.
 */

/** Beats a second a beat can have (72 to 150 a minute), and how fine it looks; the speed people clap at easiest, and how much less easily an octave off it */
const SLOW = 1.2;
const FAST = 2.5;
const FINE = 0.0155;
const EASY = 1.85;
const WIDE = 0.62;
/** s of playing it looks at; how much counts on the beat, halfway, and in between */
const LOOKS = 6;
const COMB = [0.5, 0.3, 0.2] as const;
/** How well the blows must fall on it to begin and to go on (1: exactly), for how long (s), with how many of them */
const SURE = 0.74;
const LOST = 0.5;
const FOR = 1.3;
const BLOWS = 6;
/** s without a blow, or this many beats, and it is over; how fast the clapping gives in to the drummer */
const REST = 1.1;
const RESTS = 2.6;
const GIVES = 0.3;
const PHASES = 24;

export class Pulse {
  /** Beats a second; and a moment (s) one falls on */
  rate = 0;
  beat = 0;
  /** How well the last blows fell on it (0 to 1) */
  sure = 0;
  /** The people have it */
  on = false;
  private blows: { t: number; w: number }[] = [];
  private from = -1;
  private last = -9;

  /** A blow at `t` s, `w`: how much it weighs. */
  hit(t: number, w: number): void {
    this.last = t;
    this.blows.push({ t, w });
    while (this.blows.length > 90 || t - this.blows[0].t > LOOKS) this.blows.shift();
    this.find(t);
    if (this.on) this.on = this.sure > LOST;
    else {
      if (this.sure < SURE || this.blows.length < BLOWS) this.from = -1;
      else if (this.from < 0) this.from = t;
      this.on = this.from >= 0 && t - this.from >= FOR;
    }
    if (!this.on && this.sure < LOST) this.from = -1;
  }

  /** Once a frame, at `t`. */
  step(t: number): void {
    if (this.blows.length && t - this.last >= Math.max(REST, this.on ? RESTS / this.rate : 0)) this.clear();
  }

  clear(): void {
    this.on = false;
    this.from = -1;
    this.sure = 0;
    this.blows = [];
  }

  /** The first beat after `t`. */
  next(t: number): number {
    return this.beat + (Math.floor((t - this.beat) * this.rate + 1e-6) + 1) / this.rate;
  }

  private find(now: number): void {
    const { blows } = this;
    let all = 0;
    for (const b of blows) all += b.w;
    let [best, rate, phase, sure] = [-1, 0, 0, 0];
    // Once they clap, they look near the speed they have.
    const [lo, hi] = this.on ? [Math.max(SLOW, this.rate * 0.92), Math.min(FAST, this.rate * 1.08)] : [SLOW, FAST];
    for (let f = lo; f <= hi + 1e-9; f += FINE) {
      const p = [0, 0, 0, 0, 0, 0];
      for (const b of blows) {
        const a = 2 * Math.PI * f * (b.t - now);
        let [c, s] = [Math.cos(a), Math.sin(a)];
        p[0] += b.w * c;
        p[1] += b.w * s;
        [c, s] = [c * c - s * s, 2 * c * s];
        p[2] += b.w * c;
        p[3] += b.w * s;
        [c, s] = [c * c - s * s, 2 * c * s];
        p[4] += b.w * c;
        p[5] += b.w * s;
      }
      const easy = Math.exp(-0.5 * (Math.log2(f / EASY) / WIDE) ** 2);
      if ((COMB[0] * Math.hypot(p[0], p[1]) + COMB[1] * Math.hypot(p[2], p[3]) + COMB[2] * Math.hypot(p[4], p[5])) * easy <= best) continue; // it can't be better
      for (let i = 0; i < PHASES; i++) {
        const a = (2 * Math.PI * i) / PHASES;
        const v = (COMB[0] * (p[0] * Math.cos(a) + p[1] * Math.sin(a)) + COMB[1] * (p[2] * Math.cos(2 * a) + p[3] * Math.sin(2 * a)) + COMB[2] * (p[4] * Math.cos(4 * a) + p[5] * Math.sin(4 * a))) * easy;
        if (v <= best) continue;
        best = v;
        rate = f;
        phase = i / PHASES;
        sure = Math.max(Math.hypot(p[0], p[1]), Math.hypot(p[2], p[3]), 0.94 * Math.hypot(p[4], p[5])) / all;
      }
    }
    this.sure = blows.length < 4 ? 0 : sure;
    const beat = now + phase / rate;
    if (!this.on) {
      this.rate = rate;
      this.beat = beat;
      return;
    }
    // They give in to the drummer, they don't jump.
    const near = this.next(now - 0.5 / this.rate);
    let off = (beat - near) * rate;
    off -= Math.round(off);
    // (Half a beat off is the same playing, felt the other way round: they stay with what they have.)
    if (Math.abs(off) > 0.34) off -= Math.sign(off) * 0.5;
    this.beat = near + (off / rate) * GIVES;
    this.rate += (rate - this.rate) * GIVES;
  }
}
