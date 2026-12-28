/**
 * Where the ground's plants were trodden on or brushed aside lately, round the eye (world/tread.ts draws them so): one square
 * of small cells that goes along with you. Plain numbers, no three.js, so a node test runs it as the game does.
 *
 * A cell holds two things:
 * - how flat its plants lie (`flat`, 0 to 1) and which way: a shoe, a hoof or a tyre pressed them. They come up again slowly,
 *   the harder pressed the slower, so a trail stays behind whoever went there;
 * - how far they lean at this moment, on a spring: held aside by the legs or the car that goes through, let go they swing back
 *   past where they stood and settle, as a stem does.
 *
 * The square wraps round (a cell is a place in the world modulo the square's side), so nothing is copied as you go: what falls
 * more than half a side behind you is forgotten. Only cells something happened to cost anything.
 */

/** How somebody or something goes through the plants. */
export interface Gait {
  /** m: how far from its middle it holds them aside, and how far it treads them down */
  aside: number;
  under: number;
  /** 0 to 1: how flat it leaves them, and for about how long (s) */
  flat: number;
  stay: number;
}

/** A stem's own swing: rad/s, and its damping (of the critical: it goes past two or three times). */
const SWING = 13;
const DAMP = 0.2;
/** How quickly legs that come push a stem aside (1/s). */
const PUSH = 28;
/** The longest way gone between two frames that is still one walk (m); further is a jump: nothing in between. */
const LEAP = 3;
/** Under this a cell is as it was. */
const LEAST = 0.012;
/** s after which one not seen again is forgotten. */
const GONE = 1;

export class TreadField {
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** m: the side of the square */
  readonly side: number;
  private flat: Float32Array;
  private stay: Float32Array;
  /** The way they lie, as long as they are flat */
  private lieX: Float32Array;
  private lieZ: Float32Array;
  private x: Float32Array;
  private z: Float32Array;
  private vx: Float32Array;
  private vz: Float32Array;
  /** Held aside in this step: no spring */
  private held: Uint8Array;
  private inUse: Uint8Array;
  /** Which place in the world the cell stands for now */
  private ix: Int32Array;
  private iz: Int32Array;
  private live: number[] = [];
  private mid: [number, number] = [0, 0];
  private last = new Map<unknown, { x: number; z: number; age: number }>();

  readonly n: number;
  readonly cell: number;
  /** The way the last one went (`go`), one long; none: 0, 0 */
  readonly way: [number, number] = [0, 0];

  constructor(n: number, cell: number) {
    this.n = n;
    this.cell = cell;
    this.side = n * cell;
    this.bytes = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) this.bytes[i * 4] = this.bytes[i * 4 + 1] = 128;
    const numbers = () => new Float32Array(n * n);
    [this.flat, this.stay, this.lieX, this.lieZ, this.x, this.z, this.vx, this.vz] = Array.from({ length: 8 }, numbers);
    [this.held, this.inUse] = [new Uint8Array(n * n), new Uint8Array(n * n)];
    [this.ix, this.iz] = [new Int32Array(n * n), new Int32Array(n * n)];
  }

  /** How many cells are not as they were. */
  get count(): number {
    return this.live.length;
  }

  /** The eye is at (x, z) now. */
  middle(x: number, z: number): void {
    this.mid[0] = x;
    this.mid[1] = z;
  }

  /** Whether (x, z) lies in the square, a cell or two from its edge. */
  within(x: number, z: number, room = 2 * this.cell): boolean {
    const half = this.side / 2 - room;
    return Math.abs(x - this.mid[0]) < half && Math.abs(z - this.mid[1]) < half;
  }

  private take(ix: number, iz: number): number {
    const { n } = this;
    const i = (((iz % n) + n) % n) * n + (((ix % n) + n) % n);
    if (!this.inUse[i]) {
      this.inUse[i] = 1;
      this.live.push(i);
    } else if (this.ix[i] === ix && this.iz[i] === iz) return i;
    this.ix[i] = ix;
    this.iz[i] = iz;
    this.flat[i] = this.stay[i] = this.lieX[i] = this.lieZ[i] = this.x[i] = this.z[i] = this.vx[i] = this.vz[i] = 0;
    return i;
  }

  /**
   * `who` is at (x, z) in this frame: the plants round it held aside, those under it trodden down the way it goes, all along
   * from where it was in the last frame. Says how far that was (m; 0: it stands, or it is new here).
   */
  go(who: unknown, x: number, z: number, as: Gait, dt: number): number {
    if (!this.within(x, z, as.aside + this.cell)) {
      this.last.delete(who);
      return 0;
    }
    const was = this.last.get(who);
    let [fx, fz, way] = [0, 0, 0];
    if (was) {
      [fx, fz] = [x - was.x, z - was.z];
      way = Math.hypot(fx, fz);
      if (way > LEAP) way = 0;
      else if (way > 1e-4) [fx, fz] = [fx / way, fz / way];
    }
    if (way > 0.004) {
      const steps = Math.ceil(way / (0.8 * this.cell));
      for (let i = 1; i <= steps; i++) this.stamp(x - fx * way * (1 - i / steps), z - fz * way * (1 - i / steps), as, fx, fz, Math.min(1, way / Math.max(dt, 1e-3) / 2.5), dt);
    } else this.stamp(x, z, as, 0, 0, 0, dt);
    [this.way[0], this.way[1]] = way > 1e-4 ? [fx, fz] : [0, 0];
    if (was) [was.x, was.z, was.age] = [x, z, 0];
    else this.last.set(who, { x, z, age: 0 });
    return way;
  }

  private stamp(x: number, z: number, as: Gait, fx: number, fz: number, pace: number, dt: number): void {
    const { cell } = this;
    const reach = Math.max(as.aside, as.under);
    const quick = 1 - Math.exp(-PUSH * Math.min(0.1, dt));
    for (let iz = Math.floor((z - reach) / cell); iz <= Math.floor((z + reach) / cell); iz++) {
      for (let ix = Math.floor((x - reach) / cell); ix <= Math.floor((x + reach) / cell); ix++) {
        const dx = (ix + 0.5) * cell - x, dz = (iz + 0.5) * cell - z;
        const d = Math.hypot(dx, dz);
        if (d > reach) continue;
        const i = this.take(ix, iz);
        // Away from its middle; what is right under it goes with it.
        const out = d > 1e-3 ? Math.min(1, d / (0.35 * reach)) / d : 0;
        let wx = dx * out + fx * (0.35 + 0.65 * pace), wz = dz * out + fz * (0.35 + 0.65 * pace);
        const long = Math.hypot(wx, wz);
        if (long > 1) [wx, wz] = [wx / long, wz / long];
        if (d < as.aside) {
          const k = 1 - (d / as.aside) ** 2;
          this.x[i] += (wx * k - this.x[i]) * quick;
          this.z[i] += (wz * k - this.z[i]) * quick;
          this.held[i] = 1;
        }
        if (d < as.under + 0.5 * cell) {
          const flat = as.flat * Math.min(1, (as.under + 0.5 * cell - d) / cell);
          if (flat >= this.flat[i] * 0.98) {
            // Trodden once more on what lay already: it lies a little flatter than one pass leaves it.
            this.flat[i] = Math.min(1, Math.max(flat, this.flat[i]));
            this.lieX[i] = wx;
            this.lieZ[i] = wz;
          }
          this.stay[i] = Math.max(this.stay[i] * 0.9, as.stay);
        }
      }
    }
  }

  /** A blast at (x, z): everything within `reach` m thrown flat, away from it. */
  blast(x: number, z: number, reach: number): void {
    const { cell } = this;
    for (let iz = Math.floor((z - reach) / cell); iz <= Math.floor((z + reach) / cell); iz++) {
      for (let ix = Math.floor((x - reach) / cell); ix <= Math.floor((x + reach) / cell); ix++) {
        const dx = (ix + 0.5) * cell - x, dz = (iz + 0.5) * cell - z;
        const d = Math.hypot(dx, dz);
        if (d > reach || !this.within(x + dx, z + dz)) continue;
        const i = this.take(ix, iz);
        const k = Math.min(1, 1.6 * (1 - d / reach)), o = 1 / Math.max(d, 0.1);
        this.vx[i] += dx * o * k * SWING;
        this.vz[i] += dz * o * k * SWING;
        if (k * 0.9 < this.flat[i]) continue;
        this.flat[i] = k * 0.9;
        this.lieX[i] = dx * o;
        this.lieZ[i] = dz * o;
        this.stay[i] = 20;
      }
    }
  }

  /** One frame on: they swing, settle and come up. Says whether anything still differs (the bytes are then written anew). */
  step(dt: number): boolean {
    for (const [who, l] of this.last) if ((l.age += dt) > GONE) this.last.delete(who);
    if (!this.live.length) return false;
    const t = Math.min(0.1, Math.max(0, dt)), parts = Math.max(1, Math.ceil(t / 0.02)), h = t / parts;
    const half = this.n / 2 - 1, mx = this.mid[0] / this.cell, mz = this.mid[1] / this.cell;
    let kept = 0;
    for (const i of this.live) {
      const gone = Math.abs(this.ix[i] + 0.5 - mx) > half || Math.abs(this.iz[i] + 0.5 - mz) > half;
      if (!gone) {
        this.flat[i] *= Math.exp(-t / Math.max(0.2, this.stay[i]));
        if (this.held[i]) {
          this.held[i] = 0;
          this.vx[i] = this.vz[i] = 0;
        } else {
          const toX = this.lieX[i] * this.flat[i], toZ = this.lieZ[i] * this.flat[i];
          for (let p = 0; p < parts; p++) {
            this.vx[i] += (SWING * SWING * (toX - this.x[i]) - 2 * DAMP * SWING * this.vx[i]) * h;
            this.vz[i] += (SWING * SWING * (toZ - this.z[i]) - 2 * DAMP * SWING * this.vz[i]) * h;
            this.x[i] += this.vx[i] * h;
            this.z[i] += this.vz[i] * h;
          }
        }
      }
      const b = i * 4;
      if (gone || (this.flat[i] < LEAST && Math.abs(this.x[i]) + Math.abs(this.z[i]) < LEAST && Math.abs(this.vx[i]) + Math.abs(this.vz[i]) < LEAST * SWING)) {
        this.inUse[i] = 0;
        this.bytes[b] = this.bytes[b + 1] = 128;
        this.bytes[b + 2] = 0;
        continue;
      }
      this.live[kept++] = i;
      this.bytes[b] = 128 + Math.round(127 * Math.max(-1, Math.min(1, this.x[i])));
      this.bytes[b + 1] = 128 + Math.round(127 * Math.max(-1, Math.min(1, this.z[i])));
      this.bytes[b + 2] = Math.round(255 * this.flat[i]);
    }
    this.live.length = kept;
    return true;
  }

  /** How the plants at (x, z) lean (x, z; -1 to 1) and how flat they lie, as the shaders read it. */
  at(x: number, z: number): [number, number, number] {
    const { n, cell } = this;
    const ix = Math.floor(x / cell), iz = Math.floor(z / cell);
    const i = (((iz % n) + n) % n) * n + (((ix % n) + n) % n);
    return this.inUse[i] && this.ix[i] === ix && this.iz[i] === iz ? [this.x[i], this.z[i], this.flat[i]] : [0, 0, 0];
  }

  /** Everything as it was (another place, another preset). */
  clear(): void {
    for (const i of this.live) {
      this.inUse[i] = this.held[i] = 0;
      this.bytes[i * 4] = this.bytes[i * 4 + 1] = 128;
      this.bytes[i * 4 + 2] = 0;
    }
    this.live.length = 0;
    this.last.clear();
  }
}
