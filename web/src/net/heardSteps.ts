/**
 * Which of the other players' footsteps are played. With thirty about that came to some ninety a second, each a row of
 * sound parts with the ears' own filtering, which the sound's thread works out too, for steps a street away as well. Big games
 * play the loudest few and leave out what nobody can hear ("voice limiting").
 */
export const STEPS = {
  /** From here on (m) a step is over 28 dB softer than your own: under any wind. */
  far: 40,
  /** Up to here (m) placed by the ears' own filtering, further off by left and right alone. */
  near: 12,
  /** At most this many louder ones begun in the last `over` s: another one isn't heard among them. */
  most: 7,
  over: 0.25,
};

/** How loud a sound of `loud` is from `d` m away, as the page places a step (footsteps.ts, sound.ts `at`). */
export const loudAt = (loud: number, d: number): number => (loud * 1.5) / (1.5 + 1.1 * Math.max(0, d - 1.5));

export class HeardSteps {
  /** The last ones played: when (s) and how loud here. */
  private when = new Float64Array(STEPS.most * 2).fill(-1);
  private loud = new Float64Array(STEPS.most * 2);
  private next = 0;

  /** A step of `loud` (0 to 1) `d` m from you at `now` s: how it is played, or null: not. */
  take(now: number, d: number, loud: number): 'near' | 'far' | null {
    if (d > STEPS.far) return null;
    const here = loudAt(loud, d);
    let louder = 0;
    for (let i = 0; i < this.when.length; i++) if (now - this.when[i] < STEPS.over && this.when[i] >= 0 && this.loud[i] >= here) louder++;
    if (louder >= STEPS.most) return null;
    this.when[this.next] = now;
    this.loud[this.next] = here;
    this.next = (this.next + 1) % this.when.length;
    return d <= STEPS.near ? 'near' : 'far';
  }
}
