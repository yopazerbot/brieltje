/** ms: how long a digit waits for a second one, where both together are a number of the list too. */
const SECOND_MS = 650;

/** A number from a list, typed on the number keys (the portals' places, ui/travel.ts): of 13 a 2 is meant at once; a 1 waits a moment, as 10 and up begin with it. */
export class TypedNumber {
  /** The digit that waits for a second one, or 0. */
  first = 0;
  private since = 0;
  private readonly max: number;

  constructor(max: number) {
    this.max = max;
  }

  /** The number keys pressed since the last frame (controls/input.ts digitsPressed), at `now` ms: the number meant, or 0 while there is none. */
  take(digits: number, now: number): number {
    const typed = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].flatMap((d) => (digits & (1024 << d) ? [d, d] : digits & (1 << d) ? [d] : []));
    for (const d of typed) {
      const both = this.first * 10 + d;
      if (this.first && both <= this.max) return this.done(both);
      this.first = 0; // not in the list: the new digit begins a number of its own
      if (!d || d > this.max) continue;
      if (d * 10 > this.max) return d;
      this.first = d;
      this.since = now;
    }
    return this.first && now - this.since > SECOND_MS ? this.done(this.first) : 0;
  }

  /** Nothing typed any more. */
  done(n = 0): number {
    this.first = 0;
    return n;
  }
}
