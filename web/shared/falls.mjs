// What a fall costs, and how to tell a fall from where someone was (Yoshi, 25 Dec 2026: "Make it possible to jump or fall
// from the roofs but take proportional dammage"). As the big games have it: a height that costs nothing, from there on so
// much for every metre, and none on stairs. The page alone takes the cost from here with the height it knows; together the
// server works the height out itself, from the positions it gets anyway (server/falls.mjs), and the page waits for its word.

/**
 * `free` m cost nothing; `per` health for every metre over that: 5 m 22, 6 m 33, 9 m 66, and a whole health of 100 is gone
 * from 12.1 m. `soft`: the share of it on something that gives. `top` m/s: nobody falls faster (it is reached after 12.2 m),
 * so a page's fall stays under what the server lets anyone move up or down (server/game.mjs MAX_SPEED, 16).
 */
export const FALL = { free: 3, per: 11, soft: 0.5, top: 15.5, g: 9.81 };

/**
 * The landing roll, as Mirror's Edge has it: crouch pressed at most `late` ms before you land from over `from` m, and you go over
 * your shoulder and on at the pace you came, with no stumble. It costs the same: only their own page knows when somebody
 * pressed a key, and nothing a page says takes anything off a fall (server/falls.mjs).
 */
export const ROLL = { late: 350, from: 2.2 };

/** What gives under you (a block's material): a hedge, bales of straw, a sunshade's canvas. */
const SOFT = new Set(['hedge', 'nb_hedge', 'straw', 'awning']);
/** What catches you whole: water out of your depth, a swimming pool, a trampoline. */
const CATCHES = new Set(['swim', 'pool_water', 'trampoline']);
/** The share of a fall's cost that is left on `mat`. */
export const softness = (mat) => (CATCHES.has(mat) ? 0 : SOFT.has(mat) ? FALL.soft : 1);

/** The health a fall of `m` metres costs; `share`: what is left of it (softness, a roll). */
export const fallCost = (m, share = 1) => (m > FALL.free ? Math.round((m - FALL.free) * FALL.per * share) : 0);

/** How hard a landing is from `m` metres up: 0 as long as it costs nothing, 1 where it costs a whole health (what is felt, seen and heard of it) */
export const hardFall = (m) => Math.min(1, Math.max(0, ((m - FALL.free) * FALL.per) / 100));

/** ms: the most one picture moves a page's player on, however long it took (main.ts); a silence longer than `GAP` hides what happened in it */
const PICTURE = 50;
const GAP = 250;
/** ms of positions kept: from the highest tower at the fastest fall, on a slow page too */
const KEEP = 7000;
/**
 * And never more of them than this, whatever the times say: a page's clock is its own, the list is the server's memory. The
 * server takes 30 positions a second at most (Game.handle), so 210 in that time, two seconds' worth of them in one heap.
 */
const MOST = 256;
/** m a position may be off the fall's own curve, and m more for each second of it: positions come in centimetres, times in ms */
const OFF = 0.05;
const OFF_S = 0.05;
/** m/s up at which a jump leaves the ground, and a little: before that it was no fall yet */
const JUMP = 3.5;
/** s along the curve before it is a fall: a walk down leaves it sooner, 3 m of falling take longer */
const LEAST = 0.35;
/**
 * m/s up after a landing: faster than anyone jumps or runs up a roof, and slower than a trampoline throws whoever came from over
 * 3 m. For THROW_MS at least: whoever lands on a roof's slope goes on up it for a picture, on a slow page 0.18 m between two
 * positions, and that was taken for a trampoline. A fall of 13 m off the church's roof walk cost nothing (26 Dec 2026).
 */
const THROWN = 3.4;
const THROW_MS = 80;

/**
 * How long a page's player moved between two positions `d` ms apart by its clock. A page at 20 pictures a second or more
 * moves them in real time. A slower one moves them PICTURE ms for each picture, and sends each: its falls are slower than
 * the world's. About 20 pictures a second it is now one, now two pictures to a message.
 */
const CLOCKS = [(d) => d, (d) => Math.min(d, PICTURE), (d) => (d <= 52 || (d > 70 && d <= 96) ? d : PICTURE)];

/**
 * Where the fall that ends at `s[i]` (the last position in the air) began: the height of its highest point and the place in
 * `s` it goes back to; null when it was none. A body in the air goes along one curve and no other: every position is held
 * against it, back from the end. Whoever walks down a roof, a stair, a ladder or along a rope leaves that curve within a
 * quarter of a second, however fast, and however few of their positions came.
 */
function began(s, i, clock) {
  let slips = clock === CLOCKS[0] ? 3 : 0;
  const speed = (k) => ((s[k - 1].y - s[k].y) * 1000) / clock(s[k].t - s[k - 1].t);
  // So long at the fastest there is.
  let end = i;
  while (end > 0 && speed(end) > FALL.top - 0.7 && speed(end) < FALL.top + 1.5) end--;
  let top = s[end].y;
  let t = 0, tt = 0, ty = 0, v = 0, n = 0, from = end;
  for (let k = end - 1; k >= 0; k--) {
    const rise = s[k].y - s[end].y;
    const gap = s[k + 1].t - s[k].t;
    let on = t + clock(gap) / 1000;
    if (!n) v = rise / on + (FALL.g * on) / 2;
    if (v > FALL.top + 1.5) break;
    const off = rise - (v * on - (FALL.g * on * on) / 2);
    if (Math.abs(off) > OFF + OFF_S * on) {
      // One slow picture in between: the page's time stood still for a part of it, never the other way round. What a message
      // can hold then is that picture and one before it; after a long silence only when it was no more than the one.
      const root = v * v - 2 * FALL.g * rise;
      const then = root > 0 ? (v - Math.sqrt(root)) / FALL.g : NaN;
      const took = (then - t) * 1000;
      if (!n || --slips < 0 || !(took >= PICTURE * 0.6) || took > (gap > GAP ? PICTURE * 1.3 : Math.min(gap, PICTURE * 2))) break;
      on = then;
    } else if (gap > GAP) break;
    if (v - FALL.g * on < -JUMP) break; // before the jump that began it
    t = on;
    tt += on * on;
    ty += on * (rise + (FALL.g * on * on) / 2);
    v = ty / tt;
    n++;
    from = k;
    top = Math.max(top, s[k].y);
  }
  return n >= 3 && t >= LEAST ? { top, from } : null;
}

/**
 * One player's way up and down, for the server: each position they send goes in, and a fall comes out as they have landed
 * from it. Nothing else does, whatever they walked down, rode, held on to or missed sending.
 */
export class FallWatch {
  constructor() {
    this.reset();
  }

  /** Put somewhere, in a seat, on a horse, in a drop: from here on anew. `caught`: and the first way down is no fall either (let go of flying, out of a helicopter), until they stand. */
  reset(caught = false) {
    this.s = [];
    this.hit = null;
    this.still = 0;
    this.caught = caught || (this.caught ?? false);
  }

  /**
   * At `t` ms (their page's clock) their feet were at `y`; `mark`: anything to keep with it, its own `t` (ms) being when the
   * server got it. As soon as they have landed from a fall: { height, marks (of the positions of the fall and the one they
   * landed at, oldest first), fast (m/s: the fastest they came down in it, over a tenth of a second), on (m/s: how fast they
   * still come down after it: down a slope, or held by a canopy that has just opened) }, else null.
   */
  feed(t, y, mark = null) {
    if (!Number.isFinite(t)) return null; // no time at all
    if (t < this.s[this.s.length - 1]?.t) this.reset(); // another clock
    const s = this.s;
    const last = s[s.length - 1];
    if (last && t - last.t < 1) return null; // the same moment again
    s.push({ t, y, mark });
    while (s.length > MOST || s[0].t < t - KEEP || s[0].mark?.t < mark?.t - KEEP) {
      s.shift();
      if (this.hit) this.hit.i--;
    }
    if (!last) return null;
    const w = ((last.y - y) * 1000) / (t - last.t); // m/s down
    // On their feet for three positions: at the top of a jump it is two at most.
    this.still = Math.abs(w) < 0.35 ? this.still + 1 : 0;
    if (this.still >= 3) this.caught = false;

    const hit = this.hit;
    if (hit) {
      hit.n++;
      if (w >= 0.75 * hit.v) this.hit = null; // it went on: one slow picture
      else if (w < -THROWN && this.sinking(THROW_MS) < -THROWN) this.drop(); // a trampoline
      else if (hit.n < 2 || w < -THROWN) hit.w = w;
      // The same way twice: standing still, running on over a slope, or jumping off again, slower and slower up. (Or never the
      // same for ten positions, on a stair: they are down.)
      else if (hit.n >= 10 || (w - hit.w > -0.5 && w - hit.w < 0.12 * hit.v)) return this.landed(w);
      else hit.w = w; // still turning round (a jump that began in between), or off down a slope after a moment on the spot: the next one tells
      return null;
    }
    const i = s.length - 2;
    if (i < 1) return null;
    const before = s[i - 1];
    const step = before.y - last.y;
    const v = (step * 1000) / (last.t - before.t);
    if (v < 3 || !(this.high(i) - y > FALL.free)) return null; // too slow or too low for a fall that counts
    const falls = w >= 0.92 * v || (last.y - y >= 0.92 * step && t - last.t >= PICTURE - 6);
    if (!falls) this.hit = { i, y, v, n: 0, w: 0 };
    return null;
  }

  /**
   * How fast they come down (m/s) by their page's clock, over the last `ms` or a little more of what is kept, as far back as
   * `fits(mark)`; 0 when that does not go back so far.
   */
  sinking(ms = 40, fits = () => true) {
    const s = this.s, b = s[s.length - 1];
    for (let i = s.length - 2; i >= 0 && fits(s[i].mark); i--) if (b.t - s[i].t >= ms) return ((s[i].y - b.y) * 1000) / (b.t - s[i].t);
    return 0;
  }

  /** The highest they were in what is kept, up to `i`. */
  high(i) {
    let y = -Infinity;
    for (let k = 0; k <= i; k++) y = Math.max(y, this.s[k].y);
    return y;
  }

  /** Down: how far, by the curve they came along. `on`: how fast they go on down (m/s). */
  landed(on) {
    const { i, y } = this.hit;
    const s = this.s;
    let height = 0, from = i;
    // The last position in the air may be the one at which they already stood.
    for (const end of [i, i - 1]) {
      for (const clock of end > 1 ? CLOCKS : []) {
        const b = began(s, end, clock);
        if (b && b.top - y > height) [height, from] = [b.top - y, b.from];
      }
    }
    const marks = s.slice(from, i + 2).map((p) => p.mark);
    let fast = 0;
    for (let k = from, to = from; k < i && to < i; k++) {
      while (to < i && s[to].t - s[k].t < 100) to++;
      fast = Math.max(fast, ((s[k].y - s[to].y) * 1000) / (s[to].t - s[k].t));
    }
    const caught = this.caught;
    this.drop();
    return caught || height <= 0 ? null : { height, marks, fast, on };
  }

  /** Done with what lies behind: from the last position on. */
  drop() {
    this.s = this.s.slice(-1);
    this.hit = null;
  }
}
