/**
 * What stands behind walls, worked out before anything is drawn.
 *
 * In a street most of what lies in the picture's angle stands behind the houses: in front of a wall by the church the
 * graphics chip was still sent 2.8 million triangles a frame, nearly all of them hidden (measured, 25 Dec 2026). Big
 * games leave out what a house hides; on flat land a simple way does it ("occlusion horizons"): round the eye lies a ring
 * of narrow columns, and each keeps how high the walls in that direction reach (the rise per metre of the line of sight
 * over their top) and from how far out they hide. A box is hidden when in every column it lies in a wall stands nearer
 * than the box and the line over that wall passes over the box's top.
 *
 * It only ever errs one way: what it calls hidden can't be seen, as long as each wall given to it is closed from the
 * ground up to its top.
 */

/** Columns in a quarter turn. They go by |x| + |z| = 1 instead of by the angle: as good, and without a sine or an arc. */
const QUARTER = 256;
const COLUMNS = QUARTER * 4;
/** Walls one behind the other that a column remembers, each higher (from the eye) than those before it. */
const DEEP = 5;
/** Metres: a slit this narrow between two walls counts as closed (two halves of a row, drawn a hair apart), if it is no more than this part of a column. */
const SLIT = 0.01;
const HAIR = 0.12;
/** About how wide a column is, metres per metre of distance. */
const WIDE = 1.6 / QUARTER;

/** The way each column's edge points, as unit vectors. */
const wayX = new Float64Array(COLUMNS + 1);
const wayZ = new Float64Array(COLUMNS + 1);
for (let k = 0; k <= COLUMNS; k++) {
  const q = (k / QUARTER) | 0;
  const t = k / QUARTER - q;
  const [x, z] = [[1 - t, t], [-t, 1 - t], [t - 1, -t], [t, t - 1]][q % 4];
  const l = Math.hypot(x, z);
  wayX[k] = x / l;
  wayZ[k] = z / l;
}

/** Where the way (x, z) lies on the ring of columns: 0 to 4, a whole number each quarter turn from +x over +z. */
function round(x: number, z: number): number {
  const s = Math.abs(x) + Math.abs(z);
  if (z >= 0) return x >= 0 ? z / s : 1 - x / s;
  return x < 0 ? 2 - z / s : 3 + x / s;
}

/**
 * What an eye in a room sees of out of doors. `ways`: past a window or an open door, five numbers each: from the way (x, z)
 * to the way (x, z), as `round` goes, and the rise of the lowest line through. `corners`: the home's on the plan, the eye
 * well inside them (x, z of each, in their order). `doors`: another number whenever a door changed what shows.
 */
export interface Outlook { ways: number[][]; corners: number[]; doors: number }

/**
 * What the picture being made leaves out (world/hidden.ts sets it), for those that draw: `walls` while it is drawn,
 * `listing` while three.js lists its objects for it. (`x`, `y`, `z`): its eye; `least`: how large something has to be
 * across, per metre it is away, to fill a dot of it; `all`: nothing is left out (before you play).
 */
export const behind: { walls: Horizon | null; listing: boolean; all: boolean; x: number; y: number; z: number; least: number } = { walls: null, listing: false, all: true, x: 0, y: 0, z: 0, least: 0 };

/** How many were begun, all of them together. */
let begun = 0;

export class Horizon {
  /** Another number each time one is begun anew */
  made = 0;
  x = Number.NaN;
  y = 0;
  z = 0;
  /** Per column: from how far out its walls hide, and the rise under which they do (both growing from one to the next). */
  private far = new Float32Array(COLUMNS * DEEP);
  private rise = new Float32Array(COLUMNS * DEEP);
  private many = new Uint8Array(COLUMNS);
  /** A wall that ends inside a column: the part of it that is covered, until the next wall covers the rest. */
  private from = new Float32Array(COLUMNS);
  private to = new Float32Array(COLUMNS);
  private partFar = new Float32Array(COLUMNS);
  private partRise = new Float32Array(COLUMNS);
  /** For an eye in a home: the rise of the lowest line that leaves it there, and how far the home goes. */
  private sill = new Float32Array(COLUMNS);
  private ends = new Float32Array(COLUMNS);
  private home = false;
  private lowest = Infinity;
  /** Of a building one looks into (`over`): the rise from which it is closed over its openings, up to which, and how far it goes. */
  private foot = new Float32Array(COLUMNS).fill(Infinity);
  private edge = new Float32Array(COLUMNS);
  private past = new Float32Array(COLUMNS);
  private open = false;

  /** Nothing hidden yet, seen from here. */
  begin(x: number, y: number, z: number): void {
    this.made = ++begun;
    this.x = x;
    this.y = y;
    this.z = z;
    this.many.fill(0);
    this.from.fill(1);
    this.to.fill(0);
    this.home = false;
    if (this.open) this.foot.fill(Infinity);
    this.open = false;
  }

  /** A wall straight from (ax, az) to (bx, bz), closed from the ground up to `top`. */
  wall(ax: number, az: number, bx: number, bz: number, top: number): void {
    ax -= this.x;
    bx -= this.x;
    az -= this.z;
    bz -= this.z;
    let cross = ax * bz - az * bx;
    if (cross < 0) {
      [ax, az, bx, bz] = [bx, bz, ax, az];
      cross = -cross;
    }
    if (cross < 1e-3) return; // seen end on
    const up = top - this.y;
    const [ex, ez] = [bx - ax, bz - az];
    const pa = round(ax, az) * QUARTER;
    let pb = round(bx, bz) * QUARTER;
    if (pb < pa) pb += COLUMNS;
    const [first, last] = [Math.floor(pa), Math.floor(pb)];
    let near = Math.hypot(ax, az);
    for (let c = first; c <= last; c++) {
      const edge = (c + 1) % COLUMNS;
      const next = c === last ? Math.hypot(bx, bz) : cross / (wayX[edge] * ez - wayZ[edge] * ex);
      const far = Math.max(near, next);
      const rise = up >= 0 ? up / far : up / Math.min(near, next);
      const u0 = c === first ? pa - c : 0;
      const u1 = c === last ? pb - c : 1;
      const col = c % COLUMNS;
      if (u0 <= 1e-6 && u1 >= 1 - 1e-6) this.hold(col, far, rise);
      else this.part(col, u0, u1, far, rise);
      near = next;
    }
  }

  private part(c: number, u0: number, u1: number, far: number, rise: number): void {
    const slit = Math.min(SLIT / (far * WIDE), HAIR);
    if (this.to[c] > this.from[c] && u0 <= this.to[c] + slit && u1 >= this.from[c] - slit) {
      u0 = Math.min(u0, this.from[c]);
      u1 = Math.max(u1, this.to[c]);
      far = Math.max(far, this.partFar[c]);
      rise = Math.min(rise, this.partRise[c]);
    } else if (u1 - u0 < this.to[c] - this.from[c]) return;
    if (u0 <= slit && u1 >= 1 - slit) {
      this.hold(c, far, rise);
      this.from[c] = 1;
      this.to[c] = 0;
      return;
    }
    this.from[c] = u0;
    this.to[c] = u1;
    this.partFar[c] = far;
    this.partRise[c] = rise;
  }

  /**
   * The eye stands in a home: past its windows and open doors it sees out, over their sills, and all else beyond the home
   * lies behind its walls, floors and ceilings, however high.
   */
  within({ ways, corners }: Outlook): void {
    const { sill } = this;
    this.home = true;
    sill.fill(Infinity);
    for (const [ax, az, bx, bz, low] of ways) {
      const a = round(ax, az) * QUARTER;
      let b = round(bx, bz) * QUARTER;
      if (b < a) b += COLUMNS;
      // A column more on either side.
      for (let c = Math.floor(a) - 1, n = Math.min(Math.floor(b) - Math.floor(a) + 3, COLUMNS); n > 0; c++, n--) {
        const col = (c + COLUMNS) % COLUMNS;
        if (low < sill[col]) sill[col] = low;
      }
    }
    // How far the home itself goes that way: to its outline at the column's two edges, or to a corner in between.
    const { ends } = this;
    let last = 0;
    for (let k = 0; k <= COLUMNS; k++) {
      let far = Infinity;
      for (let i = 0, j = corners.length - 2; i < corners.length; j = i, i += 2) {
        const [ax, az] = [corners[j] - this.x, corners[j + 1] - this.z];
        const [ex, ez] = [corners[i] - corners[j], corners[i + 1] - corners[j + 1]];
        const on = (ax * ez - az * ex) / (wayX[k] * ez - wayZ[k] * ex);
        if (on > 0) far = Math.min(far, on);
      }
      if (k) ends[k - 1] = Math.max(last, far);
      last = far;
    }
    for (let i = 0; i < corners.length; i += 2) {
      const [x, z] = [corners[i] - this.x, corners[i + 1] - this.z];
      const col = Math.floor(round(x, z) * QUARTER) % COLUMNS;
      ends[col] = Math.max(ends[col], Math.hypot(x, z));
    }
    this.lowest = Infinity;
    for (let c = 0; c < COLUMNS; c++) {
      if (sill[c] > -Infinity) this.hold(c, ends[c], sill[c]);
      if (sill[c] < this.lowest) this.lowest = sill[c];
    }
  }

  /**
   * A building one looks into, before its walls and any other: outline `ring` (x and z of each corner, no corner inwards), closed
   * over its rooms and all round from over its openings up to `top`; `heads`: how high those go in the side that ends in each corner.
   * Under its windows' heads one looks through it, over its eaves past it, and in between never: what comes in there goes up
   * against its ceiling. So a wall (its own or whichever) that closes a column up to those heads closes it up to the eaves, and
   * to an eye in there for good.
   */
  over(ring: ArrayLike<number>, heads: ArrayLike<number>, top: number, inside: boolean): void {
    const { foot, edge, past, x, y, z } = this;
    if (y >= top) return;
    this.open = true;
    /** Of the way at a column's side: where it comes in and goes out, and the lowest rise over an opening there. */
    let [near, far, low] = [0, 0, Infinity];
    const way = (k: number): boolean => {
      [near, far, low] = [Infinity, 0, Infinity];
      let hits = 0;
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const [ax, az, ex, ez] = [ring[j] - x, ring[j + 1] - z, ring[i] - ring[j], ring[i + 1] - ring[j + 1]];
        const cross = wayX[k] * ez - wayZ[k] * ex;
        if (Math.abs(cross) < 1e-9) continue;
        const [on, part] = [(ax * ez - az * ex) / cross, (ax * wayZ[k] - az * wayX[k]) / cross];
        if (on <= 0 || part < 0 || part > 1) continue;
        hits++;
        near = Math.min(near, on);
        far = Math.max(far, on);
        low = Math.min(low, (heads[i / 2] - y) / on);
      }
      return hits > (inside ? 0 : 1);
    };
    let was = way(0);
    for (let c = 0; c < COLUMNS; c++) {
      const [n, f, l] = [near, far, low], had = was;
      was = way(c + 1);
      if (!had || !was) continue; // beside it, or only partly behind it
      foot[c] = Math.max(l, low);
      edge[c] = inside ? Infinity : (top - y) / Math.max(n, near);
      past[c] = Math.max(f, far);
    }
    for (let i = 0; i < ring.length; i += 2) {
      const [dx, dz] = [ring[i] - x, ring[i + 1] - z], c = Math.floor(round(dx, dz) * QUARTER) % COLUMNS;
      past[c] = Math.max(past[c], Math.hypot(dx, dz));
    }
  }

  /** Column `c` is closed from `far` metres out for all below the line that rises `rise` a metre. */
  private hold(c: number, far: number, rise: number): void {
    this.keep(c, far, rise);
    if (rise >= this.foot[c] && rise < this.edge[c]) this.keep(c, Math.max(far, this.past[c]), this.edge[c]);
  }

  private keep(c: number, far: number, rise: number): void {
    const { many } = this;
    const [fars, rises] = [this.far, this.rise];
    const o = c * DEEP;
    let n = many[c];
    // In their order: nearer ones first, and only while each hides more than those before it.
    let at = 0;
    while (at < n && fars[o + at] <= far) at++;
    if (at > 0 && rises[o + at - 1] >= rise) return;
    let gone = at;
    while (gone < n && rises[o + gone] <= rise) gone++;
    if (gone === at) {
      if (n === DEEP) {
        n--; // no room: the furthest gives way
        if (at > n) at = n;
      }
      for (let k = n; k > at; k--) {
        fars[o + k] = fars[o + k - 1];
        rises[o + k] = rises[o + k - 1];
      }
      many[c] = n + 1;
    } else {
      for (let k = gone, to = at + 1; k < n; k++, to++) {
        fars[o + to] = fars[o + k];
        rises[o + to] = rises[o + k];
      }
      many[c] = n - (gone - at) + 1;
    }
    fars[o + at] = far;
    rises[o + at] = rise;
  }

  /**
   * Whether the box between x0, z0 and x1, z1 on the plan, no higher than `top`, lies wholly behind the walls. `grows`: what is
   * in it stands out of doors only (grass, leaves, plants in a garden). An eye in a home sees that by its windows and open doors
   * alone, also what grows right against its walls, where a thing of any other kind may as well stand in the home.
   */
  hides(x0: number, z0: number, x1: number, z1: number, top: number, grows = false): boolean {
    x0 -= this.x;
    x1 -= this.x;
    z0 -= this.z;
    z1 -= this.z;
    const dx = x0 > 0 ? x0 : x1 < 0 ? -x1 : 0;
    const dz = z0 > 0 ? z0 : z1 < 0 ? -z1 : 0;
    const near = Math.sqrt(dx * dx + dz * dz);
    const out = grows && this.home;
    if (near === 0 && !out) return false; // over it, under it or in it
    const up = top - this.y;
    let rise = up / near;
    if (up < 0) {
      const ax = Math.max(-x0, x1);
      const az = Math.max(-z0, z1);
      rise = up / Math.sqrt(ax * ax + az * az);
    }
    if (near === 0) return this.lowest >= rise; // the grass round the home, and no window or door that shows the ground
    // Its two outermost corners, the way round.
    let a: number;
    let b: number;
    if (x0 > 0) {
      a = round(z0 > 0 ? x1 : x0, z0);
      b = round(z1 < 0 ? x1 : x0, z1);
    } else if (x1 < 0) {
      a = round(z1 < 0 ? x0 : x1, z1);
      b = round(z0 > 0 ? x0 : x1, z0);
    } else if (z0 > 0) {
      a = round(x1, z0);
      b = round(x0, z0);
    } else {
      a = round(x0, z1);
      b = round(x1, z1);
    }
    if (b < a) b += 4;
    const { far, rise: rises, many, sill } = this;
    for (let c = Math.floor(a * QUARTER), end = Math.floor(b * QUARTER); c <= end; c++) {
      const col = c % COLUMNS;
      if (out && sill[col] >= rise) continue;
      const o = col * DEEP;
      let k = many[col] - 1;
      // The furthest of its walls that still stands before the box hides the most.
      while (k >= 0 && far[o + k] > near) k--;
      if (k < 0 || rises[o + k] < rise) return false;
    }
    return true;
  }
}
