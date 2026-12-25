import { band } from './bandSound';
import { Pulse } from './pulse';
import { AUDIENCE } from './stage';

/**
 * The people in the café while someone plays on the stage (toys/drums.ts, keys.ts): in the doors of the hall and at its
 * buffet, heard, not seen. One audience for all who play: keep a beat for a few seconds and they clap along for as long as
 * it is held (toys/pulse.ts), more of them the longer it goes on, and they applaud whoever stops.
 */

/** How loud one of them is; s each of them is off the beat at most; s from one clap to the next in applause */
const LOUD = 0.3;
const OFF = 0.026;
const PACE = [0.19, 0.3] as const;
/** People who clap along at first and at most, and the beats it takes for one more */
const CLAPS = [3, 9, 6] as const;
/** Sounds before you are applauded; and beats they clapped along for a longer one */
const APPLAUD = 24;
const LONG = 24;

class Audience {
  /** The beat in what is played */
  readonly pulse = new Pulse();
  /** Beats they have clapped along: now, and at most since someone began */
  beats = 0;
  private long = 0;
  private clapped = -9;
  private seen = -1;
  private readonly players = new Set<object>();
  /** Each of them off the beat, always the same way */
  private readonly off = AUDIENCE.map((_, i) => OFF * Math.sin(i * 2.4 + 0.6));
  /** Applause: how much longer (s), how many of them; s to the next clap of each */
  private cheer = 0;
  private many = 0;
  private next: number[] = [];

  /** Something sounded at `at` (s), `weight`: how much it says of the beat. */
  hit(who: object, at: number, weight: number): void {
    if (!this.players.has(who)) {
      if (!this.players.size) this.long = 0;
      this.players.add(who);
    }
    this.pulse.hit(at, weight);
  }

  /** `who` stops after `n` sounds: thank you. */
  leaves(who: object, n: number): void {
    this.players.delete(who);
    if (n >= APPLAUD) this.applaud(this.long > LONG);
    if (!this.players.size) this.pulse.clear();
  }

  applaud(much: boolean): void {
    this.cheer = much ? 3.6 : 2.2;
    this.many = much ? 9 : 5;
    this.next = AUDIENCE.map(() => 0.05 + Math.random() * 0.4);
  }

  /** Once a frame, at `now` (s), whoever of those who play asks first. */
  step(now: number, dt: number): void {
    if (Math.abs(now - this.seen) < 0.002) return;
    this.seen = now;
    this.along(now);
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

  /** They clap on every beat for as long as there is one. */
  private along(now: number): void {
    const { pulse } = this;
    pulse.step(now);
    if (!pulse.on) {
      this.beats = 0;
      return;
    }
    const next = pulse.next(now);
    if (next - now > 0.1 || next < this.clapped + 0.6 / pulse.rate) return;
    this.clapped = next;
    this.beats++;
    this.long = Math.max(this.long, this.beats);
    const n = Math.min(CLAPS[1], CLAPS[0] + Math.floor(this.beats / CLAPS[2]), AUDIENCE.length);
    for (let i = 0; i < n; i++) this.hands(i, 1, Math.max(0, next - now + this.off[i] + (Math.random() - 0.5) * 0.02));
  }

  private hands(i: number, loud: number, s: number): void {
    band.clap(i, LOUD * loud * (0.75 + Math.random() * 0.5), AUDIENCE[i], s > 0 ? band.now + s : 0);
  }
}

/** One for the whole stage. */
export const audience = new Audience();
