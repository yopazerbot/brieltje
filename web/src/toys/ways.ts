/**
 * The way on foot to a game's own place (toys/darts.ts, pool.ts), from anywhere near it: over a grid of free spots, round
 * the chairs and the tables. Worked out a little each frame while you are near, and anew every few seconds: a room's walls
 * and furniture come after its game does. It says how far it is, so a game is offered only where one can walk to it (never
 * through a wall), and where to go next.
 */
type Spot = [number, number];

/** m between two spots of the grid */
const GRID = 0.15;
/** s until it is all looked at again */
const ANEW = 3;
/** m ahead at most that the next stretch goes straight */
const STRAIGHT = 2.4;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** What is known of every spot of the grid. */
interface Known {
  /** m to the place, on foot; the spot it is reached by; whether one can stand there (0: not looked at yet) */
  m: Float32Array;
  by: Int32Array;
  room: Int8Array;
}

export class Ways {
  private readonly x: number;
  private readonly z: number;
  private readonly reach: number;
  private readonly free: (x: number, z: number) => boolean;
  private readonly to: readonly Spot[];
  private readonly n: number;
  /** As it was looked at last, and as it is being looked at now; the spots to go on from */
  private known: Known;
  private now: Known;
  private open: number[] = [];
  /** s since it was all looked at; -1: it is being looked at */
  private since = -1;

  /** `reach`: m round (x, z) that count; `free`: whether someone can stand there; `to`: where the way ends, one spot or more. */
  constructor(x: number, z: number, reach: number, free: (x: number, z: number) => boolean, to: readonly Spot[]) {
    this.x = x;
    this.z = z;
    this.reach = reach;
    this.free = free;
    this.to = to;
    this.n = 2 * Math.ceil(reach / GRID) + 1;
    const none = (): Known => ({ m: new Float32Array(this.n * this.n).fill(Infinity), by: new Int32Array(this.n * this.n), room: new Int8Array(this.n * this.n) });
    this.known = none();
    this.now = none();
    this.start();
  }

  private start(): void {
    const { m, by, room } = this.now;
    m.fill(Infinity);
    by.fill(-1);
    room.fill(0);
    this.since = -1;
    for (const p of this.to) {
      const i = this.at(...p);
      if (i < 0 || m[i] === 0 || !this.free(...p)) continue;
      m[i] = 0;
      room[i] = 1;
      this.open.push(i);
    }
  }

  /** One frame with someone near: on with it, or after a while all over again. */
  update(dt: number): void {
    if (this.since < 0) this.work(60);
    else if ((this.since += dt) > ANEW) this.start();
  }

  private at(x: number, z: number): number {
    const h = (this.n - 1) / 2;
    const i = Math.round((x - this.x) / GRID) + h, k = Math.round((z - this.z) / GRID) + h;
    return i < 0 || k < 0 || i >= this.n || k >= this.n ? -1 : k * this.n + i;
  }

  private spot(i: number): Spot {
    const h = (this.n - 1) / 2;
    return [this.x + ((i % this.n) - h) * GRID, this.z + (Math.floor(i / this.n) - h) * GRID];
  }

  /** Looks at `most` more spots; true once all are known. */
  work(most: number): boolean {
    const { m, by, room } = this.now;
    while (this.open.length && most > 0) {
      let k = 0;
      for (let j = 1; j < this.open.length; j++) if (m[this.open[j]] < m[this.open[k]]) k = j;
      const i = this.open[k];
      this.open[k] = this.open[this.open.length - 1];
      this.open.pop();
      const [cx, cz] = [i % this.n, Math.floor(i / this.n)];
      for (const [dx, dz] of AROUND) {
        const [x, z] = [cx + dx, cz + dz];
        if (x < 0 || z < 0 || x >= this.n || z >= this.n) continue;
        const j = z * this.n + x;
        const far = m[i] + GRID * (dx && dz ? Math.SQRT2 : 1);
        if (far >= m[j] - 1e-6) continue;
        if (!room[j]) {
          const p = this.spot(j);
          most--;
          room[j] = Math.hypot(p[0] - this.x, p[1] - this.z) <= this.reach && this.free(...p) ? 1 : -1;
        }
        if (room[j] < 0) continue;
        if (m[j] === Infinity) this.open.push(j);
        m[j] = far;
        by[j] = i;
      }
    }
    if (this.open.length) return false;
    [this.known, this.now] = [this.now, this.known];
    this.since = 0;
    return true;
  }

  /** The spot nearest to (x, z) one can walk from, or -1. */
  private from(x: number, z: number): number {
    const i = this.at(x, z);
    if (i < 0) return -1;
    const { m } = this.known;
    if (m[i] < Infinity) return i;
    let [best, least] = [-1, Infinity];
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const j = this.at(x + dx * GRID, z + dz * GRID);
      if (j < 0 || m[j] === Infinity) continue;
      const p = this.spot(j), d = Math.hypot(p[0] - x, p[1] - z);
      if (d < least) [best, least] = [j, d];
    }
    return best;
  }

  /** m to the place from (x, z), on foot; Infinity: there is no way, or it isn't known yet. */
  far(x: number, z: number): number {
    const i = this.from(x, z);
    return i < 0 ? Infinity : this.known.m[i];
  }

  /** Where to walk to next from (x, z): as far along the way as one gets in a straight line. null: no way. */
  next(x: number, z: number): Spot | null {
    let i = this.from(x, z);
    if (i < 0) return null;
    const { m, by } = this.known;
    let last = this.spot(i);
    for (let l = 0; by[i] >= 0 && l < STRAIGHT; l += GRID) {
      i = by[i];
      const p = this.spot(i);
      if (l && !this.clear(x, z, p)) break; // (the next spot itself is a step away)
      last = p;
    }
    if (m[i] > 0) return last;
    // There: the place itself, not the grid's spot by it.
    return this.to.reduce((a, b) => (Math.hypot(b[0] - last[0], b[1] - last[1]) < Math.hypot(a[0] - last[0], a[1] - last[1]) ? b : a));
  }

  /** Whether the straight way from (x, z) to `p` keeps to free spots. */
  private clear(x: number, z: number, p: Spot): boolean {
    const { room } = this.known;
    const n = Math.ceil(Math.hypot(p[0] - x, p[1] - z) / (GRID * 0.5));
    // Where you stand it may be too close already, against a chair: the first bit of the way out of that counts for nothing.
    const out = room[this.at(x, z)] === 1 ? 0 : 0.3;
    for (let k = 1; k < n; k++) {
      const i = this.at(x + ((p[0] - x) * k) / n, z + ((p[1] - z) * k) / n);
      if (i < 0 || (room[i] !== 1 && k * GRID * 0.5 > out)) return false;
    }
    return true;
  }
}
