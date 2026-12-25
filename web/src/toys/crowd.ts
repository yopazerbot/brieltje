import { band } from './bandSound';
import type { At } from './tones';

/**
 * The people in the café while someone plays on the stage (toys/drums.ts): in the doors of the hall and at its buffet,
 * heard, not seen. They clap along with a beat, more of them the longer it goes on, and for whoever stops.
 */

/** How loud one of them is; s each of them is off the beat at most; s from one clap to the next in applause */
const LOUD = 0.3;
const OFF = 0.026;
const PACE = [0.19, 0.3] as const;

export class Crowd {
  /** Off the beat, always the same way each */
  private readonly off: number[];
  /** Applause: how much longer (s), how many of them; s to the next clap of each */
  private cheer = 0;
  private many = 0;
  private next: number[] = [];

  constructor(private readonly at: readonly At[]) {
    this.off = at.map((_, i) => OFF * Math.sin(i * 2.4 + 0.6));
  }

  /** `n` of them clap in `s` seconds. */
  clap(n: number, s: number): void {
    const { at, off } = this;
    for (let i = 0; i < Math.min(n, at.length); i++) this.hands(i, 1, Math.max(0, s + off[i] + (Math.random() - 0.5) * 0.02));
  }

  /** `n` of them applaud for `s` seconds. */
  applaud(n: number, s: number): void {
    this.cheer = s;
    this.many = Math.min(n, this.at.length);
    this.next = this.at.map(() => 0.05 + Math.random() * 0.4);
  }

  step(dt: number): void {
    if (this.cheer <= 0) return;
    this.cheer -= dt;
    for (let i = 0; i < this.many; i++) {
      if ((this.next[i] -= dt) > 0) continue;
      // One after the other has had enough.
      if (this.cheer < 0.9 * (i / this.many)) continue;
      this.next[i] += PACE[0] + (PACE[1] - PACE[0]) * ((i * 0.37) % 1) + Math.random() * 0.03;
      this.hands(i, Math.min(1, 0.45 + this.cheer * 0.5), 0);
    }
  }

  private hands(i: number, loud: number, s: number): void {
    band.clap(i, LOUD * loud * (0.75 + Math.random() * 0.5), this.at[i], s > 0 ? band.now + s : 0);
  }
}
