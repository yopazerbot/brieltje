/**
 * What is told to go elsewhere goes on from where it is drawn, as fast as it went there (29 Dec 2026; measured on the
 * figures' feet: stopping and going on again at once, a foot's step to a stand was cut off, and the foot in the air dropped
 * 20 to 35 cm in one picture; and as the last step of a stop began, its heel, up from pushing off, came down 55 degrees in
 * one). What it is off its new way then dies away as a critically damped spring has it: "inertialization", as big games go
 * over from one movement to the next. For a few numbers at once: a place, an angle.
 *
 * Plain numbers, tested without a page; net/swat.ts goes by it.
 */
export class Onward {
  /** How far each number is drawn off its way now. */
  readonly off: Float64Array;
  private readonly speed: Float64Array; // and how fast that changes
  private readonly was: Float64Array; // the way a picture ago
  private readonly goes: Float64Array; // and how fast it went
  private readonly back: number;
  private readonly sudden: number;
  private readonly far: number;
  private seen = 0; // how many pictures of its way are known (2: how fast it goes as well)
  private fresh = false;
  /** Something is left of it: it is drawn off its way. */
  left = false;

  /**
   * `back`: how fast it dies away (1/s): a tenth of it is left after 3.9 / `back` s. `sudden`: a new way that asks for a
   * change of speed no bigger than this (a second) is no jump: that one is taken as it is, and nothing lags behind. `far`:
   * drawn further off its way than this it is not on its way from there: it was left behind (they are put elsewhere, or were
   * not looked at for a while), and is where it goes at once.
   */
  constructor(n: number, back: number, sudden = 0, far = Infinity) {
    [this.off, this.speed, this.was, this.goes] = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    this.back = back;
    this.sudden = sudden;
    this.far = far;
  }

  /** Nothing is left of it, and nothing known of its way (they are put elsewhere). */
  clear(): void {
    this.done();
    this.seen = 0;
  }

  /** It goes `to` from now on, and is drawn `off` from there: it was going by other things (in the air, not on the ground). */
  from(to: ArrayLike<number>, off: ArrayLike<number>): void {
    this.clear();
    this.off.set(off);
    this.was.set(to);
    this.left = true;
    this.seen = 1;
    this.lost();
  }

  /** What number `i` is off its way is a part of that way from now on (or, not `along`, of something else): nothing left of it. How much it was. */
  take(i: number, along = true): number {
    const was = this.off[i];
    this.off[i] = this.speed[i] = 0;
    if (along) this.was[i] += was; // (or its way would seem to have leapt that far)
    return was;
  }

  /** Number `i` no further under its way than `least`; brought there by no more than `by` at once. */
  atLeast(i: number, least: number, by = Infinity): void {
    if (this.off[i] >= least) return;
    this.off[i] = Math.min(least, this.off[i] + by);
    this.speed[i] = Math.max(0, this.speed[i]);
    this.left = true; // (or it stayed there for good: a foot hung 5 cm over its tread for as long as they stood)
  }

  /** From now on it goes `to`; it was drawn at `drawn` a picture (`dt` s) ago, going at `went` a second. (Nothing known of it yet: it begins on its way.) */
  cut(dt: number, to: ArrayLike<number>, drawn: ArrayLike<number>, went: ArrayLike<number>): void {
    if (dt <= 0) return;
    if (!this.seen) return this.step(dt, to);
    const { off, speed, was, goes } = this;
    // How far the new way starts from where the old one led to, and how far it was drawn from that for reasons of its own.
    let jump = this.seen > 1 ? 0 : Infinity;
    for (let i = 0; i < off.length; i++) jump = Math.max(jump, Math.abs(was[i] + goes[i] * dt - to[i]), Math.abs(drawn[i] - was[i] - off[i]));
    if (jump <= this.sudden * dt) return this.step(dt, to);
    for (let i = 0; i < off.length; i++) {
      off[i] = drawn[i] + went[i] * dt - to[i];
      speed[i] = went[i];
      was[i] = to[i];
    }
    this.fresh = this.left = true;
    this.seen = 1;
    this.lost();
  }

  /** The same every picture, for a way that leaps by itself now and then: only its leaps are taken out. */
  follow(dt: number, to: ArrayLike<number>, drawn: ArrayLike<number>, went: ArrayLike<number>): void {
    if (this.seen < 2) this.step(dt, to); // (how fast it goes from there is known a picture later)
    else this.cut(dt, to, drawn, went);
  }

  /** A picture on, now that its way is at `to`. */
  step(dt: number, to: ArrayLike<number>): void {
    if (dt <= 0) return;
    const { off, speed, was, goes, back } = this, e = Math.exp(-back * dt);
    let most = 0;
    for (let i = 0; i < off.length; i++) {
      goes[i] = this.seen ? (to[i] - was[i]) / dt : 0;
      was[i] = to[i];
      if (!this.left) continue;
      if (this.fresh) speed[i] -= goes[i]; // how fast the new way goes itself is known only now
      const by = speed[i] + back * off[i];
      off[i] = (off[i] + by * dt) * e;
      speed[i] = (speed[i] - back * by * dt) * e;
      most = Math.max(most, Math.abs(off[i]), Math.abs(speed[i]) * 0.02);
    }
    this.seen = Math.min(2, this.seen + 1);
    this.fresh = false;
    if (this.left && most < 1e-5) this.done();
    else this.lost();
  }

  private lost(): void {
    let way = 0;
    if (this.left) for (const by of this.off) way += by * by;
    if (way > this.far * this.far) this.done();
  }

  private done(): void {
    this.off.fill(0);
    this.speed.fill(0);
    this.fresh = this.left = false;
  }
}
