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
/**
 * m/s up after a landing: faster than anyone jumps or runs up a roof, and slower than a trampoline throws whoever came from over
 * 3 m. For THROW_MS at least: whoever lands on a roof's slope goes on up it for a picture, on a slow page 0.18 m between two
 * positions, and that was taken for a trampoline. A fall of 13 m off the church's roof walk cost nothing (26 Dec 2026).
 */
const THROWN = 3.4;
const THROW_MS = 80;
/**
 * A trampoline (toys/spring.ts), for whoever came down on it from high enough to be hurt. deep: m its mat gives way, nearly.
 * over: m further up than any jump, and not as far as it throws them (1.58 at least). quick: m/s they may be going up by then,
 * faster than anyone runs up a roof.
 */
const MAT = { deep: 0.7, over: 0.9, quick: 3.5 };
/** m/s: nobody who jumps goes up faster, from one position to the next */
const JUMP = 3.3;

/** ms along the curve by the clock itself before it is a fall whose beginning nobody saw */
const LEAST = 350;
/** m of its height such a fall can have lost to what it brushed past: a rail, a parachute that did not open */
const BRUSH = 0.1;
/** m down that nobody falls: they stay on their feet, on a stair or off a kerb (player.ts STEP_UP) */
const STEP = 0.5;
/** ms a step may take more or less than it should: times come in whole ones, and a page adds a fall up picture by picture */
const SLACK = 2.5;
/** m a height may be off: they come in whole centimetres */
const CM = 0.0055;
/** s and m from rest to the fastest there is */
const TOP_S = FALL.top / FALL.g;
const TOP_M = (FALL.top * TOP_S) / 2;

/** m down, `t` s after rest. (At the fastest there is it is all one how long: Infinity.) */
const deep = (t) => (t < TOP_S ? (FALL.g * t * t) / 2 : t < Infinity ? TOP_M + (t - TOP_S) * FALL.top : t);
/** The other way round: s after rest at which the next `d` m take `t` s. The quicker they go, the later it is. Below 0: quicker still from rest itself. */
function when(d, t) {
  const at = d / (FALL.g * t) - t / 2;
  if (at + t <= TOP_S) return at;
  const left = t - d / FALL.top;
  return left > 0 ? TOP_S - Math.sqrt(2 * TOP_S * left) : Infinity;
}

/**
 * How long a page's player moved between two positions `gap` ms apart by its clock: [the least, the most] ms. `real`: a page
 * that lets a fall go on through a slow picture (player.ts LATE): in real time. Any other moves nobody more than PICTURE ms for
 * a picture, however long it took. Its message goes with the first picture past 46 ms, so it holds that one and what went
 * before it. `late`: how late the message before was by the page's own rhythm (feed): so much sooner this one goes.
 * `single`: a message for every picture (none came sooner than a full one after the one before).
 */
function moved(gap, late, real, single) {
  if (real && gap <= GAP) return [gap, gap];
  return [Math.min(gap, PICTURE), Math.min(gap, single ? PICTURE : gap > GAP ? PICTURE * 1.3 : 46 - late + PICTURE)];
}
/** Has this page sent one for every picture, in what is kept of it? */
const singles = (s) => s.every((p, k) => !k || p.t - s[k - 1].t >= 46);

/**
 * The heights from which a fall passes `a` and then `b` in `min` to `max` ms, as [lowest, highest]; [Infinity, Infinity]: `b` is
 * further down than anyone falls in that time, [-Infinity, -Infinity]: not as far as from rest at `a` itself.
 */
function rests(a, b, min, max) {
  const d = a.y - b.y;
  const first = when(d - 2 * CM, (max + SLACK) / 1000), last = when(d + 2 * CM, (min - SLACK) / 1000);
  if (last < 0 || first === Infinity) return last < 0 ? [-Infinity, -Infinity] : [Infinity, Infinity];
  return [a.y - CM + deep(Math.max(0, first)), a.y + CM + deep(last)];
}

/**
 * The fall that ends at `s[i]` (the last position in the air), or null when it was none: { top: the height of its highest
 * position, from: the place in `s` it goes back to, lo, hi: the height they were at rest at lies in between }.
 *
 * A body in the air goes along one curve and no other: from rest at one height, faster by gravity. So every step says how high
 * that was, between two bounds: how far it went, in no less and no more time than a page can have moved it (moved). It was a
 * fall as long as one height is left that is right for every step, back to where they stood or were at the top of a jump.
 * Whoever walks down a roof, a stair, a ladder or along a rope has another height at every step, and the first few already say
 * so. One look at each position, however many there are.
 */
function fell(s, i, real, single) {
  let lo = -Infinity, hi = Infinity, least = 0, most = 0, found = null, whole = real;
  for (let k = i; ; k--) {
    const [min, max] = k ? moved(s[k].t - s[k - 1].t, s[k - 1].late, real, single) : [0, 96];
    // At rest here, or a moment ago: since the position before.
    const rest = s[k].y + CM + deep((max + PICTURE / 2) / 1000);
    // By the clock itself so long on the curve is enough: over a rail they go down with some speed already, and what a silence hid nobody knows.
    if (i - k >= 3 && lo <= rest) found = { from: k, lo, hi: Math.min(hi, rest), up: Math.min(hi, rest) + CM };
    else if (i - k >= 4 && whole && most >= LEAST) found = { from: k, lo, hi, up: hi + BRUSH };
    if (!k) break;
    least += min;
    most += max;
    whole &&= s[k].t - s[k - 1].t <= GAP;
    const one = rests(s[k - 1], s[k], min, max), all = rests(s[k - 1], s[i], least, most);
    lo = Math.max(lo, one[0], all[0]);
    hi = Math.min(hi, one[1], all[1]);
    if (!Number.isFinite(lo) || lo > hi) break;
  }
  if (!found) return null;
  // From the highest place on their way down that they really were at.
  while (found.from && s[found.from - 1].y >= s[found.from].y && s[found.from - 1].y <= found.up && s[found.from].t - s[found.from - 1].t <= GAP) found.from--;
  return { ...found, top: s[found.from].y };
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
    // Its rhythm (main.ts): one every 50 ms, and after a late one so much sooner, 25 ms at most. How late this one is, or the least it can be.
    const late = !last || t - last.t > GAP ? -4 : Math.max(-4, Math.min(25, last.late + t - last.t - 50));
    s.push({ t, y, mark, late });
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
      const up = this.rise(), { rose, stood } = hit;
      hit.rose ||= w < -0.6;
      hit.stood ||= w < 0.35 * hit.v;
      if (w >= 0.75 * hit.v && !hit.sure) this.hit = null; // it went on: one slow picture
      else if ((w < -THROWN && this.sinking(THROW_MS) < -THROWN) || (hit.mat > 0 && up > MAT.over)) this.drop(); // a trampoline
      else if (hit.n < 2 || w < -THROWN || (w < -0.6 && up < MAT.over && (hit.mat > 0 || (hit.mat > -2 && hit.n < 10)))) hit.w = w; // (or on their way up, and it may be one yet)
      // The same way twice: standing still, running on over a slope, or jumping off again, slower and slower up. (Or never the
      // same for ten positions, on a stair: they are down.) So they are once they came up and go down again, or had all but
      // stopped and go down fast: that is the next fall.
      else if (hit.n >= 10 || (rose && w > 0) || (stood && w >= 0.75 * hit.v) || (w - hit.w > -0.5 && w - hit.w < 0.12 * hit.v)) return this.landed(w);
      else hit.w = w; // still turning round (a jump that began in between), or off down a slope after a moment on the spot: the next one tells
      return null;
    }
    const i = s.length - 2;
    if (i < 1) return null;
    const before = s[i - 1];
    const step = before.y - last.y;
    const v = (step * 1000) / (last.t - before.t);
    if (v < 3 || !(this.high(i) - y > FALL.free)) return null; // too slow or too low for a fall that counts
    // The same again, or a slow picture: at the pace of the step before they came as far in PICTURE ms.
    const falls = w >= 0.92 * v || (last.y - y >= 0.92 * step * Math.max(1, PICTURE / (last.t - before.t)) && t - last.t >= PICTURE - 6);
    const on = falls ? null : this.on(i);
    if (!falls && !on) this.hit = { i, y, v, n: 0, w: 0, sure: on === false, mat: 0, rose: false, stood: false };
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

  /**
   * m they have come up since their lowest after a landing. As far as a mat is deep every position there says whether it is one
   * (hit.mat, over 0): off a trampoline they start from standing still and go faster and faster, not half way up at half the
   * time, and soon faster than anyone runs. Up a slope at a run it is as fast all along, and a jump is fastest as it begins. When
   * one step was faster than another whichever way a page's pictures fell, that settles it.
   */
  rise() {
    const { s, hit } = this, n = s.length - 1, now = s[n], single = singles(s);
    let low = hit.i + 1;
    for (let k = low; k <= n; k++) if (s[k].y <= s[low].y) low = k;
    const up = now.y - s[low].y, half = (s[low].t + now.t) / 2;
    if (low > n - 2 || up < 0.2 || up > MAT.deep || now.y <= s[n - 1].y) return up;
    let k = low + 1;
    while (s[k].t < half) k++;
    const at = s[k - 1].y + ((s[k].y - s[k - 1].y) * (half - s[k - 1].t)) / (s[k].t - s[k - 1].t);
    // m/s of each step but the first, which began on the way: [the slowest, the fastest] it can have been.
    const pace = (j) => {
      const [min, max] = moved(s[j].t - s[j - 1].t, s[j - 1].late, false, single), d = s[j].y - s[j - 1].y;
      return [((d - 2 * CM) * 1000) / (max + 1), ((d + 2 * CM) * 1000) / (min - 1)];
    };
    const [slow, fast] = pace(n);
    if (at - s[low].y > up * 0.44) hit.mat--;
    else if (fast > MAT.quick) hit.mat++;
    for (let j = low + 2; j < n && Math.abs(hit.mat) < 50; j++) {
      const [a, b] = pace(j);
      if (slow > Math.max(b, JUMP)) hit.mat = 99;
      else if (fast < a && up < 0.55) hit.mat = -99; // (further up it is the mat's own height)
    }
    return up;
  }

  /** The highest they were in what is kept, up to `i`. */
  high(i) {
    let y = -Infinity;
    for (let k = 0; k <= i; k++) y = Math.max(y, this.s[k].y);
    return y;
  }

  /** Can the last position belong to the fall they were in at `s[i]`, whichever kind of page they have? null: they were in none. */
  on(i) {
    const s = this.s, single = singles(s);
    let on = null;
    for (const real of [true, false]) {
      const f = fell(s, i, real, single);
      if (!f) continue;
      const [lo, hi] = rests(s[i], s[i + 1], ...moved(s[i + 1].t - s[i].t, s[i].late, real, single));
      on ||= lo <= f.hi && hi >= f.lo;
    }
    return on;
  }

  /** Down: how far, by the curve they came along. `on`: how fast they go on down (m/s). */
  landed(on) {
    const { i, v } = this.hit;
    const s = this.s, single = singles(s), since = s[i + 1], now = s[s.length - 1];
    const slope = Math.max(0, ((since.y - now.y) * 1000) / (now.t - since.t || 1));
    let height = 0, from = i;
    // The last position in the air may be the one at which they already stood.
    for (const end of [i, i - 1]) {
      if (end < 3) continue;
      // Between that one and the next they came down, and went on from there as they do now: down a slope the next is lower than where they landed.
      const a = s[end], b = s[end + 1], gap = (b.t - a.t) / 1000;
      const ran = v > slope ? Math.min(a.y, Math.max(b.y, a.y - (v * (a.y - b.y - slope * gap)) / (v - slope))) : b.y;
      for (const real of [true, false]) {
        const f = fell(s, end, real, single);
        if (!f) continue;
        // Further down than they can have fallen in all that time: they landed, and went down a step as well.
        const y = rests(a, b, b.t - a.t, b.t - a.t)[0] > f.hi ? Math.min(a.y, Math.max(ran, b.y + STEP)) : ran;
        if (f.top - y > height) [height, from] = [f.top - y, f.from];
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
