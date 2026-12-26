/**
 * How sharp the picture is drawn in play: with as many dots as the graphics chip has time for. A computer only: a phone
 * or tablet keeps its own rule (main.ts adaptQuality).
 *
 * Every picture costs the page its own work (where everybody is, what is in view, telling the chip what to draw) and
 * the chip its drawing, and the slower of the two sets the pace. Only the chip's part follows from the number of dots.
 * Until 26 Dec 2026 slow pictures always took dots away. On a laptop whose processor is the slower one, Low went from 55
 * to 33 % of the window's dots a side, and not one picture a second more came of it: 38 a second at 35 %, and 38 at the
 * screen's own dots with four samples each (this PC's weak built-in chip, its processor held to half its speed).
 *
 * - **Who is the slower one?** The page, when its own work fills the time between two pictures (95 % of it then, about
 *   40 % when it is the chip): the picture keeps its dots.
 * - **Has the chip time left?** By its own clock (src/chipClock.ts), where the browser has one. The picture grows then, up
 *   to the screen's own dots, and never so far that the chip couldn't make 60 pictures a second.
 * - Without that clock (Firefox, Safari) it tries: dots taken away that bring nothing are given back, dots given that
 *   slow the pictures down are taken away.
 * - What was too much is left alone for a while, twice as long after each time: no swinging.
 */

/** A way to draw the picture: `scale` times the window's own (CSS) dots a side, `samples` a dot (0: one). */
export interface Size {
  scale: number;
  samples: number;
}

/** What it can do about the pictures. */
export interface Hands {
  /** Draws at this size from the next picture on. */
  draw(size: Size): void;
  /** Takes some of the chip's other work off (the street's picture for the glass); false when there is none. */
  ease(): boolean;
  /** Gives that back; false when none was taken off. */
  unease(): boolean;
  /** Goes a preset lower. */
  lower(): void;
  /** This size has proven right: the next start may begin with it. */
  keep(size: Size): void;
}

/** What the sizes follow from: the preset's own, and the window on this screen. */
export interface Frame {
  /** The preset's own size */
  own: Size;
  /** The window, in CSS dots */
  width: number;
  height: number;
  /** The screen's own dots for one of those (devicePixelRatio) */
  ratio: number;
  /** The most dots a picture may have: they take the chip's memory */
  most: number;
  /** Samples may come on in play. Not where that has the browser build every shader again. */
  resamples: boolean;
  /** Auto, with a preset below this one: a page that is too slow is helped by that */
  falls: boolean;
}

/** A pace slower than this is slow (ms from picture to picture: 52 a second), and under this it is as fast as it should be. */
const SLOW = 1000 / 52, FAST = 1000 / 58;
/** The page's own work, or the chip's, takes this share of the time or more: it sets the pace. */
const SHARE = 0.75;
/** What the chip may take of a picture (ms): 60 a second stay possible, whatever the page does. */
const CHIP_MS = 12;
/** The chip's clock runs on while the chip waits for the page's next orders: this part of the page's own work (measured: 0.2 to 0.35). */
const WAITS = 0.25;
/** The time looked at for one verdict (ms), and at least so many pictures. */
const LOOK = 600, FEW = 8;
/** Pictures left out after a change of size: the chip still had some of the old size to do. */
const SKIP = 4;
/** Verdicts in a row with time to spare before the picture grows; how many a new size is watched. */
const CALM = 4, WATCH = 3;
/** After so many a size is kept for the next start; and after so many its failures are forgotten. */
const KEPT = 12, SOUND = 100;
/** Verdicts of slow pictures that no size helps, before Auto takes a preset lower. */
const TIRED = 5;
/** Fewer dots have to bring this much (the new time over the old) or they are given back. */
const GAIN = 0.94;
/** A size that was too much is left alone this long (ms): up to the preset's own, sharper than that; twice as long after each time, and at most this long. */
const WAIT = 8e3, WAIT_MORE = 60e3, WAIT_MOST = 900e3;
/** The parts of the preset's own size below it (the first: Low's), and the sizes above. */
const BELOW = [[0.6, 0.7, 0.8, 0.9], [0.75, 0.8, 0.9]];
const ABOVE = [0.65, 0.75, 0.87, 1, 1.15, 1.3, 1.5];
/** Never more dots than this times the window's own a side: finer than that nobody sees from a chair. */
const FINEST = 1.5;

/** All sizes for a frame, the smallest first, and which one is the preset's own. */
export function sizesFor({ own, width, height, ratio, most, resamples }: Omit<Frame, 'falls'>): { sizes: Size[]; own: number } {
  const sizes: Size[] = BELOW[own.samples ? 1 : 0].map((k) => ({ scale: own.scale * k, samples: 0 }));
  if (own.samples) sizes.push({ scale: own.scale, samples: 0 }); // the samples go before the dots do
  sizes.push(own);
  const at = sizes.length - 1;
  // Up to the screen's own dots, one for one: the last step is exactly that.
  const top = Math.min(Math.max(1, ratio), FINEST, Math.sqrt(most / (width * height)));
  const scales = ABOVE.filter((s) => s > own.scale * 1.08 && s < top * 0.93);
  if (top > own.scale * 1.04) scales.push(top);
  for (const scale of scales) {
    // Low: from the window's own dots on with four samples each. They do more for the edges than more dots would, at the same price.
    const more = own.samples || (resamples && scale >= 1 ? 4 : 0);
    if (more && !sizes[sizes.length - 1].samples) sizes.push({ scale, samples: 0 });
    sizes.push({ scale, samples: more });
  }
  return { sizes, own: at };
}

/** How many times as long the chip takes at size `to` as at `from`, at most: about half of its time follows from the dots. */
export const grown = (from: Size, to: Size): number => (1 + 0.5 * ((to.scale / from.scale) ** 2 - 1)) * (to.samples > from.samples ? 1.3 : 1);

/** What the chip's clock may show at this pace and with this much work of the page's own (ms): on a screen of 120 or 144 a second less, so that none of those is lost. */
export const chipMost = (pace: number, page: number): number => Math.min(0.85 * pace, CHIP_MS + WAITS * page);

/**
 * Who holds up slow pictures: the page's own work, the chip, or something else, when both have time enough (a browser that
 * saves the battery, a screen of 30 a second). Null: not known, without the chip's clock always: a page may have to
 * wait for the chip in the middle of its own work.
 */
export function holder(pace: number, page: number, chip: number | null): 'page' | 'chip' | 'else' | null {
  if (chip === null) return null;
  if (page >= SHARE * pace && chip <= page) return 'page';
  if (chip >= SHARE * pace) return 'chip';
  return page < CHIP_MS && chip < chipMost(1000 / 60, page) ? 'else' : null;
}

interface Look {
  /** From picture to picture, the page's own work, and the chip's by its clock (ms); null: unknown */
  pace: number;
  page: number;
  chip: number | null;
}

const mean = (l: number[]): number => l.reduce((s, v) => s + v, 0) / l.length;

export class Sharpness {
  private hands: Hands;
  private sizes: Size[] = [{ scale: 1, samples: 0 }];
  private own = 0;
  private at = 0;
  private falls = false;
  /** Time of play so far (ms), and the pictures since the last verdict. */
  private clock = 0;
  private skip = 0;
  private gaps: number[] = [];
  private works: number[] = [];
  private chips: number[] = [];
  private sum = 0;
  /** Sizes that were too much: how often, and until when they are left alone. */
  private tries = new Map<Size, { times: number; until: number }>();
  /** Dots being taken away: from which size, at what pace, how often so far. */
  private less: { from: number; pace: number; times: number } | null = null;
  /** Fewer dots brought nothing: how often, and until when they aren't tried again. */
  private useless = { times: 0, until: 0 };
  /** A sharper size under watch: the verdicts still to come, the size before it and the pace then. */
  private more: { left: number; from: number; pace: number } | null = null;
  /** Verdicts in a row without the chip being too slow, and how full it was at most in those (1: all the time it may take). */
  private calm = 0;
  private full = 0;
  private tired = 0;
  /** Verdicts since the size changed. */
  private stood = 0;

  constructor(hands: Hands) {
    this.hands = hands;
  }

  /** What the last verdict was given on, for a measurement (briel.three.sharp). */
  last: Look | null = null;

  /** The size drawn now. */
  get size(): Size {
    return this.sizes[this.at];
  }

  /**
   * A preset chosen, or the window changed. `from`: begin at this size, what an earlier visit found right (or what was
   * drawn until now), as near as the sizes come to it without going over.
   */
  set(frame: Frame, from: Size | null = null): void {
    const { sizes, own } = sizesFor(frame);
    this.sizes = sizes;
    this.own = own;
    this.falls = frame.falls;
    this.at = from ? 0 : own;
    // (The samples the preset itself has come back with a start, or with a preset chosen: `from` doesn't take them away.)
    if (from) for (let i = 0; i < sizes.length; i++) if (sizes[i].scale <= from.scale * 1.01 && (i <= own || sizes[i].samples <= from.samples)) this.at = i;
    this.tries.clear();
    this.less = this.more = null;
    this.useless = { times: 0, until: 0 };
    this.tired = this.stood = 0;
    this.pause();
    this.hands.draw(this.size);
  }

  /** The start's own test found no time for the preset's samples: begun without them. */
  without(): void {
    if (this.at === this.own && this.size.samples) this.tooMuch();
  }

  /** The pictures say nothing for now (play resumed, something loads): what was looked at so far is forgotten. */
  pause(): void {
    this.clear();
    this.calm = this.full = 0;
  }

  private clear(): void {
    this.gaps.length = this.works.length = this.chips.length = this.sum = 0;
  }

  /** Before each picture: ms since the one before, the page's own work on that one, and the chip's time by its clock (null: none came in). */
  tick(gap: number, work: number, chip: number | null): void {
    this.clock += gap;
    if (this.skip > 0) {
      this.skip--;
      return;
    }
    this.gaps.push(gap);
    this.works.push(work);
    if (chip !== null) this.chips.push(chip);
    this.sum += gap;
    if (this.sum < LOOK || this.gaps.length < FEW) return;
    // The longest twentieth doesn't count: a stop (something loads, the browser tidies up) isn't the pace.
    const order = this.gaps.map((g, i) => [g, this.works[i]]).sort((a, b) => a[0] - b[0]);
    order.length -= Math.max(1, Math.round(order.length / 20));
    const chips = this.chips.sort((a, b) => a - b);
    const look: Look = { pace: mean(order.map((o) => o[0])), page: mean(order.map((o) => o[1])), chip: chips.length ? chips[chips.length >> 1] : null };
    this.clear();
    this.last = look;
    this.judge(look);
    if (++this.stood === KEPT) this.hands.keep(this.size);
    if (this.stood === SOUND) this.tries.delete(this.size);
  }

  private judge({ pace, page, chip }: Look): void {
    const slow = pace > SLOW;
    const busy = page >= SHARE * pace;
    const most = chipMost(pace, page);
    // Fewer dots have just brought nothing, and the page is busy all the time: then it is the page, with or without the chip's clock.
    const who = slow ? holder(pace, page, chip) ?? (busy && this.clock < this.useless.until ? 'page' : null) : 'none';
    if (this.more) {
      const { from, pace: before } = this.more;
      const much = chip !== null ? chip > most * 1.05 || who === 'chip' || who === null : !busy && (slow || pace > before * 1.06);
      if (much) this.tooMuch();
      if (this.at <= from) this.more = null;
      else if (much) this.more.left = WATCH;
      else if (--this.more.left <= 0) this.more = null;
      return;
    }
    if (who === 'chip' || who === null) {
      this.calm = this.full = 0;
      if (this.clock < this.useless.until) this.tire();
      else this.fewer(pace, who === 'chip');
      return;
    }
    this.less = null; // fast enough again, or it isn't the chip: what was taken away helped, or no longer matters
    if (who === 'page' && this.falls) return this.tire();
    this.tired = Math.max(0, this.tired - 1);
    // Time to spare for a while: first what was taken off beside the dots comes back, then the picture grows.
    this.full = Math.max(this.full, chip !== null ? chip / most : pace < FAST || busy ? 0 : 1);
    if (++this.calm < CALM) return;
    const next = this.next(chip !== null);
    this.calm = this.full = 0;
    if (this.at >= this.own && !slow && this.hands.unease()) return;
    if (next === this.at) return;
    this.more = { left: WATCH, from: this.at, pace };
    this.to(next);
  }

  /** The sharpest size the chip has time for: by its clock at once, without it one further. */
  private next(clock: boolean): number {
    let best = this.at;
    for (let i = this.at + 1; i < this.sizes.length; i++) {
      if (this.clock < (this.tries.get(this.sizes[i])?.until ?? 0) || this.full * grown(this.size, this.sizes[i]) > 1) break;
      best = i;
      if (!clock) break;
    }
    return best;
  }

  /** The pictures are slow, and not for the page. `sure`: the chip's own clock says that it is the chip. */
  private fewer(pace: number, sure: boolean): void {
    if (!sure && this.less && this.less.times >= 2 && pace > this.less.pace * GAIN) {
      // Two sizes smaller and no faster: it isn't the dots. They come back.
      this.useless = { times: this.useless.times + 1, until: this.clock + Math.min(WAIT_MOST, WAIT_MORE * 2 ** this.useless.times) };
      this.to(this.less.from);
      this.less = null;
      return this.tire();
    }
    if (this.at <= this.own && this.hands.ease()) return;
    if (!this.at) return this.tire();
    this.less ??= { from: this.at, pace, times: 0 };
    this.less.times++;
    this.tooMuch();
  }

  /** This size is too much for now: one smaller, and this one is left alone for a while. */
  private tooMuch(): void {
    const { size } = this, times = this.tries.get(size)?.times ?? 0;
    this.tries.set(size, { times: times + 1, until: this.clock + Math.min(WAIT_MOST, (this.at > this.own ? WAIT_MORE : WAIT) * 2 ** times) });
    this.to(this.at - 1);
  }

  /** Slow pictures that no size helps: after a while a preset lower. */
  private tire(): void {
    if (++this.tired < TIRED) return;
    this.tired = 0;
    if (this.falls) this.hands.lower();
  }

  private to(i: number): void {
    this.at = Math.max(0, i);
    this.skip = SKIP;
    this.stood = 0;
    this.pause();
    this.hands.draw(this.size);
  }
}
