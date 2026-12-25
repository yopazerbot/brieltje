import { playedOf, REST, SOUNDS } from '../../shared/band.mjs';

/**
 * What someone plays on the stage (toys/drums.ts), on its way to the others and from them. A page sends its last sounds a
 * few times a second, each with the time since the one before (shared/band.mjs). The others play them a fixed moment later,
 * on a clock that belongs to that player: so the rhythm stays as it was played, however unevenly the messages come in.
 */

/** s between messages */
const EVERY = 0.09;
/** s after they came in the others hear them; at least and at most; and s a frame that this comes back once a hitch has made it longer */
const DELAY = 0.15;
const LEAST = 0.015;
const MOST = 0.42;
const BACK = 0.004;

export class Sends {
  private notes: number[] = [];
  private last = -Infinity;
  private sent = -Infinity;

  /** `which` sounded at `t` (s), `hard`: 0 (let go) to 1. */
  add(which: number, hard: number, t: number): void {
    if (this.notes.length >= 3 * SOUNDS) return;
    const ms = Math.min(REST, Math.round((t - this.last) * 1000));
    this.last = t;
    this.notes.push(which, hard > 0 ? Math.max(1, Math.min(100, Math.round(hard * 100))) : 0, Math.max(0, ms));
  }

  /** What is to go out now, if anything. */
  take(t: number): number[] | null {
    if (!this.notes.length || t - this.sent < EVERY) return null;
    this.sent = t;
    return this.all();
  }

  /** All that is left, at once. */
  all(): number[] | null {
    const v = this.notes;
    this.notes = [];
    return v.length ? v : null;
  }

  clear(): void {
    this.notes = [];
    this.last = -Infinity;
  }
}

/** A sound of somebody else's: which, how hard (0 to 1; 0: let go), and when it is to be heard. */
export interface Note {
  which: number;
  hard: number;
  at: number;
}

export class Hears {
  /** Came in since the last frame, `at`: on their clock */
  private fresh: Note[] = [];
  private notes: Note[] = [];
  /** Their clock at the last sound, and what to add to it for ours */
  private clock = 0;
  private lag = NaN;

  /** What a message says they played (`v`). False when it is nothing they could have. */
  hear(v: unknown, kind: 'drums' | 'keys'): boolean {
    const p = playedOf({ v }, kind);
    if (!p) return false;
    for (let i = 0; i < p.length; i += 3) {
      this.clock += p[i + 2] / 1000;
      this.fresh.push({ which: p[i], hard: p[i + 1] / 100, at: this.clock });
    }
    return true;
  }

  /** Once a frame, at `now`: what came in since the last one, with the moment each is to be heard. */
  come(now: number): Note[] {
    const { fresh } = this;
    if (!fresh.length) return [];
    this.fresh = [];
    const [first, last] = [fresh[0].at, fresh[fresh.length - 1].at];
    // Too late, or the first: from now on by this one. All at once after a hitch: only the last of it.
    if (!(first + this.lag > now + LEAST)) this.lag = now + DELAY - first;
    else if (first + this.lag > now + DELAY + 0.06) this.lag -= BACK;
    if (last + this.lag > now + MOST) this.lag = now + MOST - last;
    const got = fresh.map((n) => ({ ...n, at: n.at + this.lag })).filter((n) => n.at > now);
    this.notes.push(...got);
    return got;
  }

  /** Those whose moment has come at `t`, once each. */
  due(t: number): Note[] {
    if (!this.notes.length) return [];
    const got = this.notes.filter((n) => n.at <= t);
    if (got.length) this.notes = this.notes.filter((n) => n.at > t);
    return got;
  }

  clear(): void {
    this.fresh = [];
    this.notes = [];
    this.lag = NaN;
  }
}
