/**
 * Feet on stairs and kerbs (Yoshi, 25 Dec 2026: "proper leg movement at all speeds and all movements"). A stride fell where
 * it fell on a flight of steps: toes up to 7 cm in the risers, steps of two and three treads by turns, the hips going up and
 * down with every riser at 4 to 7 m/s. People look where the treads are. So does this: it finds the risers along the way
 * the figure goes, makes the stride a whole number of treads, moves each landing (some 10 cm) so that the foot lies on its
 * tread, and has the hips go up along the flight's own slope.
 *
 * Plain numbers and no three.js, so it has a test of its own; net/swat.ts sets the feet and the hips by it. It only draws:
 * the player's height, pace and what the server hears are the player's own (player.ts).
 *
 * Along the way: `s` in metres from where the ground was last looked at, ahead is more.
 */
export const STAIR = {
  /** The ground is looked at every `coarse` m, from `back` m behind to where the next foot lands; again after `again` m, or `turn` (rad) or `aside` (m) off the line. */
  coarse: 0.1, back: 0.8, again: 0.25, turn: 0.12, aside: 0.15,
  /** Walking round a bend tighter than this (rad for each m; a winding stair), the line bends along, up to `bends`; how quickly that is told (per s), and which way they go beside where they face (`ways`; over `about` rad: they turned back). */
  winds: 0.15, bends: 1.3, tells: 7, ways: 14, about: 1.6,
  /** The stair itself shows it sooner: two risers that stand askew to each other by over `same` (part), each looked for `beside` m to the side of the way, no further on or back than `askew` m. */
  same: 0.1, beside: 0.2, askew: 0.2,
  /** A landing is moved no faster than this (m/s), and `quick` more for each m/s they go, and gets up to that at `starts` m/s2: the foot in the air never leaps. */
  moves: 1, quick: 1.2, starts: 120,
  /** Down, a foot is kept on its place until it is held there, in this first part of the stride at the most: at a sprint it goes on for some 10 cm. */
  stops: 0.15,
  /** ... and if it is past it by then, it goes back no faster than this (m/s). Drawn within `there` m of its place it stands at that tread's height. */
  goesBack: 0.6, there: 0.12,
  /** On a winding stair the place is looked at on the ground itself, this far through the swing, and `aim` m before and behind it too for the tread that was meant. */
  aim: 0.12,
  sure: 0.6,
  /** The stride goes over to another number of treads this quickly (per s), once that is this much (treads) off. */
  fits: 14, keeps: 0.65,
  /** A riser: so much higher or lower (m) within one look. Less is a slope, more a ledge. Its place is `found` to within so much (m). */
  least: 0.05, most: 0.32, found: 0.01,
  /** The ground further from under them than this (m) is not what they walk on. */
  under: 0.7,
  /** The foot from its ankle: to the heel, to the tip of the toes, half its width (m). */
  heel: 0.075, toes: 0.215, wide: 0.05,
  /** How far ahead of the body a foot comes down, walking and running, until one has (part of the stride of two steps). */
  reach: 0.19, runs: 0.105,
  /** As many treads with the one foot as with the other: each one more or less counts as so much (m) further away. */
  even: 0.12,
  /** How far it stays off a riser, and how far it may stick out over an edge (m). */
  gap: 0.02, over: 0.1,
  /** Up, the feet land further ahead of the body than on the flat; down, a little nearer (m). No landing moves more than `shift`. */
  up: 0.14, down: -0.1, shift: 0.3,
  /** The other way (a leg reaching far down ahead, a foot coming down under a body that goes up) no more than this (m), if it can be helped. */
  against: 0.05,
  /** Where the treads would have them land nearer or further than that, the steps come so much (part) quicker or slower until they fit. */
  pace: 0.15,
  /** How high a step may take you (m) at 1.4 m/s, and how much more for each m/s: so many treads at once. */
  rise: 0.4, more: 0.2,
  /** How deep a tread counts where there is no second riser to tell (a kerb). */
  going: 0.4,
  /** The hips so much lower (m) for each metre up or down per metre ahead, and more for each m/s over a walk: the legs reach the treads before and behind. */
  low: 0.1, lower: 0.05,
  /** ... and this much (part) of the stride's own rise and fall: they climb, they don't bounce. */
  bob: 0.45,
  /** A swinging foot is kicked up `flat` less where it goes half a metre up or down, and comes no nearer under the hips than `fold` m (eased over the last `soft`). */
  flat: 0.55, fold: 0.33, soft: 0.1,
  /** A foot leaves its tread as soon as its leg is `reach` m short of it, from this part of its time on the ground on. */
  strain: 0.01, soon: 0.6,
  /** And from then on its knee bends: the leg this much (part) shorter by a third of the way. */
  bend: 0.14,
  /** Up, a foot comes down on its tread from so much (m) over it. */
  clear: 0.06,
  /**
   * A foot is lifted over an edge no faster than this (m/s); until then its toes stay before the riser. It comes down after it
   * no faster than `sink`. It is up for the edge it comes to within `early` s, up to `sees` m on: sprinting up it stood still
   * before each edge for a picture (measured 29 Dec 2026). To its tread it falls no faster than `falls`: another tread chosen
   * at the last moment, as they turn back, had it down by 25 cm in one picture.
   */
  raise: 3, sink: 2.5, early: 0.05, sees: 0.5, falls: 8,
  /** Going down the ball of the foot comes first, the heel so much (rad) higher. How a sole comes down on its tread changes no quicker than `lays` (per s). */
  tip: 0.3, lays: 20,
  /** Standing: the ground is looked at so far (m) round an ankle; a foot, half its width `broad`, sticks out over an edge by no more than `stands`. */
  room: 0.25, stands: 0.05, broad: 0.065,
  /** Standing, the hips go to the height the feet ask for as quickly as this (per s). */
  settle: 13,
} as const;

const probe = { x: 0, z: 0 };
const tried = { x: 0, z: 0 };
const off = { x: 0, z: 0 };
const found = { x: 0, z: 0 };

export class Stairs {
  /** The risers along the way: where (m), and how much higher (+) or lower (-) the ground is past each. */
  readonly at: number[] = [];
  readonly up: number[] = [];
  /** How far (part) each stands askew of the way, once looked at. */
  private readonly askew: (number | undefined)[] = [];
  /** The ground's height (m, in the world) where the line begins. */
  base = 0;
  /** How deep a tread is, and how high (m; 0: no flight, at most one riser). */
  going = 0;
  rise = 0;
  /** How many treads a step takes now (fit): another number only once it is clearly nearer. */
  per = 0;
  /** How often another line was looked for (not the same one further on). */
  looks = 0;
  private x = NaN;
  private z = 0;
  private dx = 0;
  private dz = 1;
  /** How the line bends (rad for each m, + to the left; 0 straight on). */
  private k = 0;
  /** The bend begins so far on (m; 0: they are in it); `own`: the stair itself shows it (none: it goes straight on), it is not told by how they turn. */
  private from = 0;
  private own = false;
  /** How far it was looked at (m along the way), and how high the ground is there. */
  private far = 0;
  private last = 0;

  clear(): void {
    this.x = NaN;
    this.at.length = this.up.length = this.askew.length = 0;
    this.going = this.rise = this.per = 0;
    this.k = this.from = 0;
    this.own = false;
  }

  /**
   * A place chosen on a line that only comes near to how the stair winds (the bend is told bit by bit), looked at on the ground
   * itself: moved to where the foot lies on one tread, the one meant (`y` high) if it is within reach; how high that one is.
   * `at`: the ankle, moved; pointing (fx, fz), its middle `mid` m ahead of the ankle.
   */
  sure(at: { x: number; z: number }, fx: number, fz: number, mid: number, y: number, ground: (x: number, z: number, y: number) => number): number {
    let best = y;
    let least = Infinity;
    for (const by of [0, -STAIR.aim, STAIR.aim]) {
      (tried.x = at.x), (tried.z = at.z);
      this.go(tried, by);
      foothold(tried.x, tried.z, fx, fz, y, ground, off, STAIR.wide, STAIR.over);
      const x = tried.x + off.x, z = tried.z + off.z, h = ground(x + fx * mid, z + fz * mid, y);
      const cost = Math.hypot(x - at.x, z - at.z) + (Math.abs(h - y) < STAIR.least ? 0 : 1); // another tread only if there is no other way
      if (Math.abs(h - y) > STAIR.most || cost >= least) continue;
      (least = cost), (best = h), (found.x = x), (found.z = z);
      if (cost < STAIR.aim) break;
    }
    if (least < Infinity) (at.x = found.x), (at.z = found.z);
    return best;
  }

  /** How far along the way a point is (m); on a bend, round its middle. */
  s(x: number, z: number): number {
    const a = (x - this.x) * this.dx + (z - this.z) * this.dz;
    if (!this.k || (this.from > 0 && a < this.from)) return a;
    return this.from + Math.atan2(this.k * (a - this.from), 1 - this.k * this.left(x, z)) / this.k;
  }

  /** How far to the left of the way's start a point is (m). */
  private left(x: number, z: number): number {
    return (x - this.x) * this.dz - (z - this.z) * this.dx;
  }

  /** How far to the left of the way itself a point is (m). */
  private across(x: number, z: number): number {
    const a = (x - this.x) * this.dx + (z - this.z) * this.dz - this.from;
    const l = this.left(x, z);
    return !this.k || (this.from > 0 && a < 0) ? l : 1 / this.k - Math.sign(this.k) * Math.hypot(a, 1 / this.k - l);
  }

  /** How far the way has turned there (rad, + to the left). */
  private turned(s: number): number {
    return this.k * (this.from > 0 ? Math.max(0, s - this.from) : s);
  }

  /** Into `out` (its x and z): the place `s` m along the way, `q` m to the left of it. */
  spot(s: number, out: { x: number; z: number }, q = 0): void {
    const t = this.turned(s);
    const bent = this.k && !(this.from > 0 && s < this.from);
    const a = bent ? this.from + Math.sin(t) * (1 / this.k - q) : s;
    const l = bent ? 1 / this.k - Math.cos(t) * (1 / this.k - q) : q;
    out.x = this.x + this.dx * a + this.dz * l;
    out.z = this.z + this.dz * a - this.dx * l;
  }

  /** Into `out` (its x and z): the way it goes on `s` m along it. */
  way(s: number, out: { x: number; z: number }): void {
    const t = this.k && !(this.from > 0 && s < this.from) ? this.turned(s) : 0, cos = Math.cos(t), sin = Math.sin(t);
    out.x = this.dx * cos + this.dz * sin;
    out.z = this.dz * cos - this.dx * sin;
  }

  /** Moves a point `by` m along the way, as far beside it as it was. */
  go(at: { x: number; z: number }, by: number): void {
    this.spot(this.s(at.x, at.z) + by, at, this.across(at.x, at.z));
  }

  /** How far along the way a metre is there: on the inside of a bend more than one, on the outside less. */
  wide(x: number, z: number): number {
    return this.k && !(this.from > 0 && this.s(x, z) < this.from) ? 1 / Math.max(0.5, 1 - this.k * this.across(x, z)) : 1;
  }

  /**
   * Looks at the ground again if need be: at (x, z) on a floor `y` high, going (dx, dz), as far as `far` m ahead. Straight on
   * along the same line only at the new end of it. `bend`: how their way bends as far as told (rad for each m, + to the left),
   * unless the stair itself shows how it winds.
   */
  look(x: number, z: number, dx: number, dz: number, y: number, far: number, ground: (x: number, z: number, y: number) => number, bend = 0): void {
    const s = this.s(x, z);
    const told = Math.abs(bend) < STAIR.winds ? 0 : Math.max(-STAIR.bends, Math.min(STAIR.bends, bend));
    const k = this.own ? this.k : told;
    // Off the line, and off the way it goes there.
    const aside = Math.abs(this.across(x, z));
    const cos = Math.cos(this.turned(s)), sin = Math.sin(this.turned(s));
    const along = dx * (this.dx * cos + this.dz * sin) + dz * (this.dz * cos - this.dx * sin);
    if (s >= 0 && s < STAIR.again && aside < STAIR.aside && along > Math.cos(STAIR.turn) && far <= this.far && Math.abs(k - this.k) < 0.4) return;
    // Each look from the height of the one before, so a flight is followed up or down it.
    const h = (d: number, from: number, q = 0): number => {
      this.spot(d, probe, q);
      return ground(probe.x, probe.z, from);
    };
    // On a rope between two roofs the world's ground is metres down: the steps there are not theirs.
    const under = ground(x, z, y);
    if (Math.abs(under - y) > STAIR.under) return this.clear();
    const all = (): void => {
      this.looks++;
      this.at.length = this.up.length = this.askew.length = 0;
      this.base = under;
      this.scan(-1, 0, STAIR.back, under, h);
      [this.far, this.last] = this.scan(1, 0, far + STAIR.again, under, h);
    };
    if (s >= 0 && s < this.far && aside < 0.01 && along > 0.9999 && k === this.k && !k) {
      const was = this.h(s);
      while (this.at.length && this.at[0] < s - STAIR.back) this.at.shift(), this.up.shift(), this.askew.shift();
      for (let i = 0; i < this.at.length; i++) {
        this.at[i] -= s;
        // A riser is found to within some mm: one right under them lies on the side the ground there tells. (Counted twice or
        // left out, the whole line was a tread off until the next look, and the hips and feet with it: 18 to 23 cm in one
        // picture, on up to one flight in ten; measured 29 Dec 2026.)
        const past = this.at[i] >= 0 ? 1 : -1;
        if (Math.abs(this.at[i]) < STAIR.found && (under - was) * this.up[i] * past > this.up[i] ** 2 / 2) this.at[i] = -past * 1e-6;
      }
      this.far -= s;
      this.base = under;
      Object.assign(this, { x, z, dx, dz });
      [this.far, this.last] = this.scan(1, this.far, far + STAIR.again, this.last, h);
    } else {
      this.from = this.own && this.from > s ? this.from - s : 0;
      Object.assign(this, { x, z, dx, dz, k });
      all();
    }
    for (let n = 0; n < 2 && this.winding(h, told); n++) all();
    this.going = this.rise = 0;
    // A flight: risers the same way, one after the other.
    let n = 0;
    let deep = 0;
    let high = 0;
    for (let i = 1; i < this.at.length; i++) {
      if (!this.next(i)) continue;
      n++, (deep += this.at[i] - this.at[i - 1]), (high += this.up[i]);
    }
    if (n) (this.going = deep / n), (this.rise = high / n);
  }

  /** The riser before this one is of the same flight. */
  private next(i: number): boolean {
    const d = this.at[i] - this.at[i - 1];
    return this.up[i] * this.up[i - 1] > 0 && d <= 0.6 && d >= 0.15;
  }

  /**
   * How the stair itself winds, from how its risers stand to each other (each a line out of the same middle): from which one on,
   * and how much. Their own turning tells it half a second late. Whether that made this another line.
   */
  private winding(h: (d: number, from: number, q?: number) => number, told: number): boolean {
    const was = this.k;
    const wasFrom = this.from;
    let i = 0;
    while (i < this.at.length - 1 && this.at[i + 1] <= 0) i++;
    const first = i;
    // Along a straight line, risers out of one middle R m aside stand 1/R more askew for each metre on; along a bent line it is the angle that grows so.
    const slant = (j: number): number => ((this.askew[j] ??= this.slant(j, h)), was ? Math.atan(this.askew[j]!) : this.askew[j]!);
    const from = this.at.length > 1 ? slant(i) : NaN;
    let turns = 0;
    let seen = 0;
    for (let j = i + 1; j < this.at.length && j <= i + 2 && this.next(j); j++) {
      const t = slant(j) - from;
      if (Number.isNaN(t)) break;
      seen++;
      const by = -t / (this.at[j] - this.at[i]);
      if (was) turns = seen === 1 ? by : turns * by <= 0 ? 0 : Math.abs(by) < Math.abs(turns) ? by : turns; // (as far as two of them say so)
      else if (Math.abs(t) > STAIR.same) turns = by;
      else if (!turns) i = j; // still beside each other: straight on to here
    }
    if (was && Math.abs(turns) < STAIR.same) turns = 0;
    this.own = seen > 0;
    if (!seen) (this.k = told), (this.from = 0);
    else if (turns) {
      const k = Math.max(-STAIR.bends, Math.min(STAIR.bends, was + turns));
      this.k = Math.abs(k) < STAIR.winds ? 0 : k;
      this.from = !this.k ? 0 : i === first && wasFrom > 0 ? wasFrom : Math.max(0, this.at[i]);
    }
    return Math.abs(this.k - was) > 0.02 || Math.abs(this.from - wasFrom) > 0.02;
  }

  /** How far (part) a riser stands askew: further on to the left of the way (+) or to its right (-). NaN: it does not go on beside it. */
  private slant(i: number, h: (d: number, from: number, q?: number) => number): number {
    const at = this.at[i];
    const low = this.h(at - 0.03);
    const past = (d: number, q: number): boolean => (h(d, low, q) - low) * Math.sign(this.up[i]) > Math.abs(this.up[i]) / 2;
    const edge = (q: number): number => {
      let a = at - STAIR.askew;
      let b = at + STAIR.askew;
      if (past(a, q) || !past(b, q)) return NaN;
      for (let n = 0; n < 6; n++) {
        const m = (a + b) / 2;
        past(m, q) ? (b = m) : (a = m);
      }
      return (a + b) / 2;
    };
    // (Beside a bend a metre along it is not a metre.)
    const beside = (q: number): number => ((edge(q) - at) / q) * (at > this.from || !this.from ? 1 - this.k * q : 1);
    const left = beside(STAIR.beside);
    return Number.isNaN(left) ? beside(-STAIR.beside) : left; // (a wall there: to the other side)
  }

  /** The risers from `d` to `end` m, ahead (1) or behind (-1), the ground `was` high at `d`; how far it came, and how high it is there. */
  private scan(way: 1 | -1, d: number, end: number, was: number, h: (d: number, from: number) => number): [number, number] {
    for (; d < end - 1e-6; d += STAIR.coarse) {
      const now = h((d + STAIR.coarse) * way, was);
      const by = now - was;
      if (Math.abs(by) > STAIR.most) return [Math.max(end, d), was]; // a ledge or a wall: as if it went on level
      if (Math.abs(by) >= STAIR.least) {
        let a = d;
        let b = d + STAIR.coarse;
        let low = was;
        let high = now;
        for (let i = 0; i < 4; i++) {
          const m = (a + b) / 2;
          const y = h(m * way, was);
          if (Math.abs(y - was) < Math.abs(by) / 2) (a = m), (low = y);
          else (b = m), (high = y);
        }
        const r = ((a + b) / 2) * way;
        const step = Math.abs(high - low) >= STAIR.least; // (else a slope)
        if (step && way > 0) this.at.push(r), this.up.push(by), this.askew.push(undefined);
        if (step && way < 0) this.at.unshift(r), this.up.unshift(-by), this.askew.unshift(undefined);
      }
      was = now;
    }
    return [d, was];
  }

  /** The tread's height at `s` (m, in the world). */
  h(s: number): number {
    let y = this.base;
    for (let i = 0; i < this.at.length; i++) {
      const r = this.at[i];
      if (r >= 0 ? s >= r : s < r) y += r >= 0 ? this.up[i] : -this.up[i];
    }
    return y;
  }

  /** The line along the edges of the treads, never under a tread (m, in the world): a foot in the air stays over it. */
  line(s: number): number {
    const g = this.going || STAIR.going;
    const here = this.h(s);
    let y = here;
    for (let i = 0; i < this.at.length; i++) {
      const d = this.up[i] > 0 ? this.at[i] - s : s - this.at[i]; // how far off the riser, on its low side
      if (d > 0 && d < g) y = Math.max(y, this.h(this.at[i] + (this.up[i] > 0 ? 0.01 : -0.01)) - (Math.abs(this.up[i]) * d) / g);
    }
    return y;
  }

  /** The slope the hips follow: each riser spread over a tread's depth, half before and half after it (m, in the world). */
  ramp(s: number): number {
    const g = this.going || STAIR.going;
    let y = this.base;
    for (let i = 0; i < this.at.length; i++) {
      const r = this.at[i];
      const w = Math.min(1, Math.max(0, (s - r) / g + 0.5));
      y += this.up[i] * (r >= 0 ? w : w - 1);
    }
    return y;
  }

  /** How steep that is at `s` (up +). */
  steep(s: number): number {
    const g = this.going || STAIR.going;
    let up = 0;
    for (let i = 0; i < this.at.length; i++) if (Math.abs(s - this.at[i]) < g / 2) up += this.up[i];
    return up / g;
  }

  /** How much further ahead of the body than on the flat a foot lands at `s` (m). */
  ahead(s: number): number {
    const steep = this.steep(s);
    return steep > 0 ? STAIR.up : steep < 0 ? STAIR.down : 0;
  }

  /** The first riser up between `a` and `b` (NaN: none). */
  wall(a: number, b: number): number {
    for (let i = 0; i < this.at.length; i++) if (this.up[i] > 0 && this.at[i] > a && this.at[i] <= b) return this.at[i];
    return NaN;
  }

  /** A step of `step` m at `pace` m/s, as long as a whole number of treads where there is a flight. */
  fit(step: number, pace: number): number {
    if (!this.going) return (this.per = 0), step;
    const most = Math.max(1, Math.floor((STAIR.rise + STAIR.more * (pace - 1.4)) / Math.abs(this.rise) + 0.1));
    const n = step / this.going - 0.15;
    this.per = Math.min(most, Math.max(1, this.per && Math.abs(n - this.per) < STAIR.keeps ? this.per : Math.round(n)));
    return this.per * this.going;
  }

  /**
   * Where the ankle comes down that would have landed at `lands`: the nearest place where the foot, `front` m ahead of it
   * and `back` m behind, lies on one tread: clear of a riser, over an edge by a little at the most. The other foot's middle
   * at `from`: as many treads past it as the steps take now (fit), if that is about as near. `more`: how much further than
   * on the flat; `out`: how far it may stick out over an edge.
   */
  place(lands: number, front: number, back: number, from = NaN, more = this.ahead(lands), out: number = STAIR.over): number {
    const s = lands + more;
    const least = more > 0 ? -STAIR.against : -STAIR.shift;
    const most = more < 0 ? STAIR.against : STAIR.shift;
    let best = s;
    let far = Infinity;
    const n = this.at.length;
    let on = 0; // the tread the other foot is on (0: none yet)
    for (const r of this.at) if (r <= from) on++;
    const even = this.per > 0 && on > 0 ? STAIR.even : 0;
    for (let i = 0; i <= n; i++) {
      const wallA = i > 0 && this.up[i - 1] < 0; // the riser of the step it came down from, behind the heel
      const wallB = i < n && this.up[i] > 0;
      let lo = i > 0 ? this.at[i - 1] + back + (wallA ? STAIR.gap : -out) : -Infinity;
      let hi = i < n ? this.at[i] - front + (wallB ? -STAIR.gap : out) : Infinity;
      if (lo > hi) {
        if (wallB && !wallA) lo = hi;
        else if (wallA && !wallB) hi = lo;
        else lo = hi = (lo + hi) / 2;
      }
      const to = Math.min(hi, Math.max(lo, s));
      const cost = Math.abs(to - s) + even * Math.abs(i - on - this.per) + 3 * Math.max(0, to - lands - most, least + lands - to);
      if (cost < far) (far = cost), (best = to);
    }
    return best;
  }
}

/** How far a foot reaches before and behind its ankle along the way, pointing `ahead` of it (1: the way it goes, -1: backwards, 0: across). */
export function footOver(ahead: number, wide: number = STAIR.wide): { front: number; back: number } {
  const side = wide * Math.sqrt(Math.max(0, 1 - ahead * ahead));
  return { front: Math.max(ahead * STAIR.toes, -ahead * STAIR.heel) + side, back: Math.max(-ahead * STAIR.toes, ahead * STAIR.heel) + side };
}

const near = new Stairs();
/**
 * A foot to stand on: how far off (x, z), its ankle, it lies on one tread, clear of a riser and hardly over an edge, pointing
 * (fx, fz). Into `out` (m, along the world's x and z): nothing where the ground is level all round. `y`: about how high it is.
 * `wide`, `most`: half the foot's width, and how far it may stick out over an edge.
 */
export function foothold(x: number, z: number, fx: number, fz: number, y: number, ground: (x: number, z: number, y: number) => number, out: { x: number; z: number }, wide: number = STAIR.broad, most: number = STAIR.stands): void {
  out.x = out.z = 0;
  const here = ground(x, z, y);
  let gx = 0;
  let gz = 0;
  let uneven = false;
  for (let i = 0; i < 12; i++) {
    const dx = Math.cos((i * Math.PI) / 6);
    const dz = Math.sin((i * Math.PI) / 6);
    const by = ground(x + dx * STAIR.room, z + dz * STAIR.room, here) - here;
    if (Math.abs(by) < STAIR.least || Math.abs(by) > STAIR.most) continue;
    (uneven = true), (gx += dx * by), (gz += dz * by);
  }
  if (!uneven) return;
  // Straight up the steps (or along the foot, where it goes up or down on both sides).
  const g = Math.hypot(gx, gz);
  g > 0.05 ? ((gx /= g), (gz /= g)) : ((gx = fx), (gz = fz));
  near.clear();
  near.look(x, z, gx, gz, here, STAIR.shift, ground);
  const over = footOver(fx * gx + fz * gz, wide);
  const to = near.place(0, over.front, over.back, NaN, 0, most);
  (out.x = gx * to), (out.z = gz * to);
}

/**
 * The height the hips hang from (m, in the world). Standing it goes to what the feet ask for as a body does, from the speed
 * it had: stopping on a stair it was there in one frame, 17 cm down (measured 25 Dec 2026). Moving it is as asked at once,
 * and what was still to go fades, on from the speed it had as well (setting off again on a stair they jerked: 29 Dec 2026).
 */
export class Level {
  at = NaN;
  private by = 0;
  private left = 0;
  private goes = 0; // how fast what is left changes (m/s)
  private wanted = NaN;
  private fresh = false; // that way has just begun: how fast it goes itself is known a picture later
  private stood = false;

  to(want: number, stands: boolean, dt: number): number {
    if (!(Math.abs(this.at - want) < 0.8)) (this.at = want), (this.by = this.left = this.goes = 0);
    else if (stands) {
      const x = this.at - want;
      const j = this.by + STAIR.settle * x;
      const e = Math.exp(-STAIR.settle * dt);
      this.at = want + (x + j * dt) * e;
      this.by = (this.by - STAIR.settle * j * dt) * e;
    } else {
      const was = this.at;
      if (this.stood && dt > 0) (this.left = this.at + this.by * dt - want), (this.goes = this.by), (this.fresh = true);
      else if (this.left || this.goes) {
        if (this.fresh) (this.goes -= Math.max(-1.5, Math.min(1.5, (want - this.wanted) / Math.max(dt, 1e-3)))), (this.fresh = false);
        const j = this.goes + 14 * this.left, e = Math.exp(-14 * dt);
        this.left = (this.left + j * dt) * e;
        this.goes = (this.goes - 14 * j * dt) * e;
      }
      this.at = want + this.left;
      this.by = Math.max(-1.5, Math.min(1.5, (this.at - was) / Math.max(dt, 1e-3)));
    }
    this.wanted = want;
    this.stood = stands;
    return this.at;
  }
}

const ease = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much of its stride a foot is on the ground, walking and running at `pace` m/s. */
export const onGround = (runs: boolean, pace: number): number => (runs ? Math.min(0.44, Math.max(0.3, 0.41 - 0.095 * (pace - 2.45))) : 0.55);

/** How far a swinging foot still goes (part of the stride), `u` (0..1) through its swing: quickest halfway, nothing at the end. */
export const swungOn = (u: number): number => 1 - u + Math.sin(2 * Math.PI * u) / (2 * Math.PI);

/**
 * How much of what is left of the way to its tread a swinging foot goes this frame (0..1): `by` the part of its swing this frame
 * takes, `u` (0..1) how far it is through it; there a little before it lands. Nothing while the stride stands still (0 / 0).
 */
export const brought = (by: number, u: number): number => (by > 0 ? Math.min(1, (3 * by * ease(0, 0.25, u)) / Math.max(by, 0.92 - u)) : 0);

/** How far a swinging foot is from the height it left to the height it lands on, `u` (0..1) through its swing: up it rises first and at once, down it falls last. */
export const swungUp = (u: number, rises: boolean): number => {
  if (!rises) return ease(0.3, 1, u);
  const t = Math.min(1, Math.max(0, u / 0.65));
  return (ease(0, 1, t) + t * (2 - t)) / 2;
};
