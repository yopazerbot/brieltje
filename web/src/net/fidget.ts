/**
 * What someone who stands about does now and then (28 Dec 2026): a look over the shoulder, the arms shaken loose, the hair or
 * the shoulder put right, a hand to the face. Until then a figure that stood still stood like a statue, but for a glance.
 * The movements are recordings of people (`Idle_A` to `Idle_D` in the players' models, tools/player_rig.py), each beginning and
 * ending as the stand itself does. Plain numbers and no three.js, so it has a test of its own; net/swat.ts weighs the clips by
 * it. Everyone sees another moment of it: it means nothing, so nothing is sent.
 */
export const FIDGETS = ['Idle_A', 'Idle_B', 'Idle_C', 'Idle_D'] as const;
/** `first`: how long they stand before the first (s, between), `every`: how long between two, `ease`: how long it takes to come in and go out, `off`: to go when they do something else. */
export const FIDGET = { first: [4, 9], every: [7, 18], ease: 0.4, off: 0.18 } as const;

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export class Fidget {
  /** Which one shows (its place in the list), how far on it is (s) and how much of the pose it is (0..1). */
  which = 0;
  at = 0;
  w = 0;
  private wait: number;
  private on = false;
  private out = 1;
  private readonly long: readonly number[];
  private readonly random: () => number;

  /** `long`: how long each one takes (s). */
  constructor(long: readonly number[], random: () => number = Math.random) {
    this.long = long;
    this.random = random;
    this.wait = this.between(FIDGET.first);
  }

  private between(a: readonly [number, number]): number {
    return a[0] + this.random() * (a[1] - a[0]);
  }

  /** On by `dt`. `free`: they stand with nothing to do and nowhere to look. */
  step(dt: number, free: boolean): void {
    if (!this.long.length) return;
    if (!this.on) {
      this.wait = free ? this.wait - dt : Math.max(this.wait, FIDGET.first[0]);
      if (!free || this.wait > 0) return;
      // Another one than the last.
      const n = this.long.length;
      this.which = n > 1 ? (this.which + 1 + Math.floor(this.random() * (n - 1) * 0.999)) % n : 0;
      (this.on = true), (this.at = 0), (this.out = 1);
    }
    this.at += dt;
    const T = this.long[this.which];
    if (!free || this.out < 1) this.out = Math.max(0, this.out - dt / FIDGET.off); // once going out, it goes
    this.w = smooth(this.at / FIDGET.ease) * smooth((T - this.at) / FIDGET.ease) * smooth(this.out);
    if (this.at >= T || this.out <= 0) {
      this.on = false;
      this.w = 0;
      this.wait = this.between(free ? FIDGET.every : FIDGET.first);
    }
  }
}
