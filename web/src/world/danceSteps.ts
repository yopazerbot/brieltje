import { BEATS } from '../toys/partyTune';
import { blend, KEPT, Moment, soft, withHands, type Body, type DanceClip, type Dances, type Rig } from './dances';
import { clapAt } from './partyMoves';

/**
 * One body's way through the recorded movement (world/dances.ts): what it does now, by the band's beat, by the clock or as
 * far as it is told, and how that comes out of what it did before. For the café's guests at a party (world/partyCrowd.ts)
 * and for whoever dances there themselves (toys/dance.ts).
 */

/** Something to do: a clip and what it goes by. */
export interface Act {
  clip: DanceClip;
  /** Left for right */
  flip: boolean;
  /** The band's beat; the clock, once and then as it ends; or how far into it `part` says (0 to 1) */
  by: 'beat' | 'time' | 'part';
  part: number;
  /** Frames it is ahead */
  from: number;
  /** When it began (s), and how fast it goes beside the recording */
  at: number;
  rate: number;
  /** Clapping along meanwhile: whose hands */
  hands: DanceClip | null;
}

export class Steps {
  act: Act | null = null;
  /** Before that; null: it began with `act` */
  was: Act | null = null;
  /** How far it has gone over from `was` to `act` (0 to 1) */
  k = 1;
  private readonly last = new Float32Array(KEPT);
  /** As it was drawn last, going over; and as it stood when something else came in the middle of that: it goes on from there */
  private readonly drawn = new Moment();
  private readonly stood = new Moment();
  private high = 0;
  private stoodHigh = 0;
  private still = false;

  /** Something else from now on: out of what it does (`over`), or at once. */
  to(act: Act | null, over: boolean): void {
    const half = over && this.k > 0 && this.k < 1;
    if (half) this.stood.copy(this.drawn), (this.stoodHigh = this.high);
    if (over && this.k > 0) this.still = half; // (at 0 nothing of the last one was seen yet)
    if (!over) this.still = false;
    if (!over || this.k > 0) this.was = over && !half ? this.act : null;
    this.act = act;
    this.k = this.was || this.still ? 0 : 1;
    this.last.fill(0);
  }

  /** `dt` s on, of the `long` s that going over takes. */
  step(dt: number, long: number): void {
    this.k = Math.min(1, this.k + dt / long);
    if (this.k >= 1) (this.was = null), (this.still = false);
  }

  /**
   * This moment of it on the bones of `rig`: `since` s of music, `now` s by the clock. `up` and `ahead`: how far its hips
   * are off the recording's (m).
   */
  fit(d: Dances, rig: Rig, since: number, now: number, out: Body, up = 0, ahead = 0): Body {
    const { act, was } = this;
    const m = this.moment(d, act!, since, now, _a);
    let high = rig.stands(d, act!.clip);
    if (was || this.still) {
      const k = soft(this.k);
      blend(was ? this.moment(d, was, since, now, _b) : this.stood, m, k, m, this.last);
      high = (was ? rig.stands(d, was.clip) : this.stoodHigh) * (1 - k) + high * k;
      this.drawn.copy(m);
      this.high = high;
    }
    m.hips[2] += (ahead * m.leg) / rig.leg;
    return rig.fit(m, high + up, out);
  }

  private moment(d: Dances, act: Act, since: number, now: number, out: Moment): Moment {
    const { clip, flip } = act;
    if (act.by === 'part') return d.sample(clip, act.part * (clip.n - 1), out, flip, true);
    if (act.by === 'time') return d.sample(clip, (now - act.at) * d.rate * act.rate + act.from, out, flip, true);
    const beat = (since * BEATS) / 60;
    d.sample(clip, beat * d.per + act.from, out, flip);
    if (!act.hands) return out;
    // A clap on the second and the fourth beat of each bar.
    const claps = (beat - 1) / 2, n = Math.floor(claps);
    return withHands(out, d.sample(act.hands, (n + clapAt(claps - n)) * d.clap, _h, flip), 1);
  }
}

const [_a, _b, _h] = [new Moment(), new Moment(), new Moment()];
