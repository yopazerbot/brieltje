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
  /** Walking round a bend tighter than this (rad for each m; a winding stair), the line bends along, up to `bends`; how quickly that is told (per s), and how long (s) after the turn. */
  winds: 0.15, bends: 1.3, tells: 7, lags: 0.083,
  /** A landing is moved no faster than this (m/s), and `quick` more for each m/s they go: the foot in the air never leaps. */
  moves: 1, quick: 1.2,
  /** The stride goes over to another number of treads this quickly (per s), once that is this much (treads) off. */
  fits: 14, keeps: 0.65,
  /** A riser: so much higher or lower (m) within one look. Less is a slope, more a ledge. */
  least: 0.05, most: 0.32,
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
  /** A swinging foot is kicked up `flat` less where it goes half a metre up or down, and comes no nearer under the hips than `fold` m (eased over the last `soft`). */
  flat: 0.55, fold: 0.33, soft: 0.1,
  /** A foot leaves its tread as soon as its leg is `reach` m short of it, from this part of its time on the ground on. */
  strain: 0.01, soon: 0.6,
  /** And from then on its knee bends: the leg this much (part) shorter by a third of the way. */
  bend: 0.14,
  /** Up, a foot comes down on its tread from so much (m) over it. */
  clear: 0.06,
  /** A foot is lifted over an edge no faster than this (m/s); until then its toes stay before the riser. It comes down after it no faster than `sink`. */
  raise: 3, sink: 2.5,
  /** Going down the ball of the foot comes first, the heel so much (rad) higher. */
  tip: 0.3,
  /** Standing: the ground is looked at so far (m) round an ankle; a foot, half its width `broad`, sticks out over an edge by no more than `stands`. */
  room: 0.25, stands: 0.05, broad: 0.065,
  /** Standing, the hips go to the height the feet ask for as quickly as this (per s). */
  settle: 13,
} as const;

export class Stairs {
  /** The risers along the way: where (m), and how much higher (+) or lower (-) the ground is past each. */
  readonly at: number[] = [];
  readonly up: number[] = [];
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
  /** How far it was looked at (m along the way), and how high the ground is there. */
  private far = 0;
  private last = 0;

  clear(): void {
    this.x = NaN;
    this.at.length = this.up.length = 0;
    this.going = this.rise = this.per = 0;
  }

  /** How far along the way a point is (m); on a bend, round its middle. */
  s(x: number, z: number): number {
    const a = (x - this.x) * this.dx + (z - this.z) * this.dz;
    return this.k ? Math.atan2(this.k * a, 1 - this.k * this.left(x, z)) / this.k : a;
  }

  /** How far to the left of the way's start a point is (m). */
  private left(x: number, z: number): number {
    return (x - this.x) * this.dz - (z - this.z) * this.dx;
  }

  /** Into `out` (its x and z): the place `s` m along the way. */
  spot(s: number, out: { x: number; z: number }): void {
    const a = this.k ? Math.sin(this.k * s) / this.k : s;
    const l = this.k ? (1 - Math.cos(this.k * s)) / this.k : 0;
    out.x = this.x + this.dx * a + this.dz * l;
    out.z = this.z + this.dz * a - this.dx * l;
  }

  /**
   * Looks at the ground again if need be: at (x, z) on a floor `y` high, going (dx, dz), as far as `far` m ahead. Straight on
   * along the same line only at the new end of it. `bend`: how their way bends (rad for each m, + to the left).
   */
  look(x: number, z: number, dx: number, dz: number, y: number, far: number, ground: (x: number, z: number, y: number) => number, bend = 0): void {
    const s = this.s(x, z);
    const k = Math.abs(bend) < STAIR.winds ? 0 : Math.max(-STAIR.bends, Math.min(STAIR.bends, bend));
    // Off the line, and off the way it goes there.
    const l = this.left(x, z);
    const a = (x - this.x) * this.dx + (z - this.z) * this.dz;
    const aside = this.k ? Math.abs(Math.hypot(a, 1 / this.k - l) - 1 / Math.abs(this.k)) : Math.abs(l);
    const cos = Math.cos(this.k * s), sin = Math.sin(this.k * s);
    const along = dx * (this.dx * cos + this.dz * sin) + dz * (this.dz * cos - this.dx * sin);
    if (s >= 0 && s < STAIR.again && aside < STAIR.aside && along > Math.cos(STAIR.turn) && far <= this.far && Math.abs(k - this.k) < 0.4) return;
    // Each look from the height of the one before, so a flight is followed up or down it.
    const h = (d: number, from: number): number => {
      const ahead = k ? Math.sin(k * d) / k : d;
      const left = k ? (1 - Math.cos(k * d)) / k : 0;
      return ground(x + dx * ahead + dz * left, z + dz * ahead - dx * left, from);
    };
    // On a rope between two roofs the world's ground is metres down: the steps there are not theirs.
    const under = h(0, y);
    if (Math.abs(under - y) > STAIR.under) return this.clear();
    if (s >= 0 && s < this.far && aside < 0.01 && along > 0.9999 && k === this.k) {
      while (this.at.length && this.at[0] < s - STAIR.back) this.at.shift(), this.up.shift();
      for (let i = 0; i < this.at.length; i++) this.at[i] -= s;
      this.far -= s;
      this.base = under;
    } else {
      this.at.length = this.up.length = 0;
      this.looks++;
      this.far = 0;
      this.last = this.base = under;
      this.scan(-1, 0, STAIR.back, this.base, h);
    }
    Object.assign(this, { x, z, dx, dz, k });
    [this.far, this.last] = this.scan(1, this.far, far + STAIR.again, this.last, h);
    this.going = this.rise = 0;
    // A flight: risers the same way, one after the other.
    let n = 0;
    let deep = 0;
    let high = 0;
    for (let i = 1; i < this.at.length; i++) {
      const d = this.at[i] - this.at[i - 1];
      if (this.up[i] * this.up[i - 1] <= 0 || d > 0.6 || d < 0.15) continue;
      n++, (deep += d), (high += this.up[i]);
    }
    if (n) (this.going = deep / n), (this.rise = high / n);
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
        if (step && way > 0) this.at.push(r), this.up.push(by);
        if (step && way < 0) this.at.unshift(r), this.up.unshift(-by);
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
 */
export function foothold(x: number, z: number, fx: number, fz: number, y: number, ground: (x: number, z: number, y: number) => number, out: { x: number; z: number }): void {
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
  const over = footOver(fx * gx + fz * gz, STAIR.broad);
  const to = near.place(0, over.front, over.back, NaN, 0, STAIR.stands);
  (out.x = gx * to), (out.z = gz * to);
}

/**
 * The height the hips hang from (m, in the world). Standing it goes to what the feet ask for as a body does, from the speed
 * it had: stopping on a stair it was there in one frame, 17 cm down (measured 25 Dec 2026). Moving it is as asked at once,
 * and what was still to go fades.
 */
export class Level {
  at = NaN;
  private by = 0;
  private left = 0;
  private stood = false;

  to(want: number, stands: boolean, dt: number): number {
    if (!(Math.abs(this.at - want) < 0.8)) (this.at = want), (this.by = this.left = 0);
    else if (stands) {
      const x = this.at - want;
      const j = this.by + STAIR.settle * x;
      const e = Math.exp(-STAIR.settle * dt);
      this.at = want + (x + j * dt) * e;
      this.by = (this.by - STAIR.settle * j * dt) * e;
    } else {
      this.left = (this.stood ? this.at - want : this.left) * Math.exp(-10 * dt);
      const was = this.at;
      this.at = want + this.left;
      this.by = Math.max(-1.5, Math.min(1.5, (this.at - was) / Math.max(dt, 1e-3)));
    }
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
