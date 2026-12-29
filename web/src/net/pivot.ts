/**
 * Turning round on the run (Yoshi, 7 Dec 2026: "animations is also key"; 24 Dec 2026: "aim for really AAA quality"). Filmed
 * from the side, the body went through standing in the middle of it: straight as a plank, the legs together, sliding a
 * quarter of a metre until the turn was done. Someone running who turns back puts a foot down ahead, sinks into the knees,
 * comes round over that foot and pushes off it, and the foot that was behind is the first one ahead the other way. So the
 * feet hardly move in the world: the front one becomes the back one.
 *
 * This is when that happens and how far it is; net/swat.ts poses the figure by it. Only from what every page knows of
 * everyone (how they move and which way they face), so all see the same. No page: tested in Node (pivot.test.mjs).
 */

export const PIVOT = {
  /** Going at least this fast (m/s), pushed back at least this hard (m/s2; or `slow` times its pace, when it goes slower with a gun) and squarely (the cosine), turning at least this fast (rad/s) */
  from: 1.5, push: 9, slow: 3.5, square: -0.88, spin: 3,
  /** The whole of it (s), or until the foot it turns on is this far behind (m) */
  time: 0.42, reach: 0.6,
  /** The way that foot falls behind is at least this long (m); the footwork goes at most this fast (parts of it a second) */
  least: 0.2, rate: 6,
  /** The body sinks and comes up over these (s) */
  down: 0.09, up: 0.16,
  /** Sprinting: how far the hips go down (m); less slower. (The body's lean to the new way: net/swat.ts LEAN.) */
  drop: 0.1, full: 3.4,
  /** The stride's place (0..1) where the one foot pushes off behind and the other comes down ahead: turning on the left foot, on the right */
  left: 0.44, right: 0.94,
  /** The strides go on as at this share of the pace it had, while it goes through standing still; once it is over they come down to the real pace at most this fast (m/s2) */
  pace: 0.85, eases: 6,
};

export interface Going {
  /** How fast it goes, in the world (m/s), and the way it faces (rad, a camera's yaw) */
  vx: number;
  vz: number;
  yaw: number;
  /** On its feet and free to: alive, on the ground, going its own way (not turned by its aim) */
  free: boolean;
  /** Coming to a stand: then one doesn't begin (a tap back, let go again: they stood on their toes for half a second, and the hips hopped) */
  stops?: boolean;
  /** The stride (0..1: the right foot comes down at 0.5, the left at 1) */
  phase: number;
}

const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

export class Pivot {
  /** Under way: seconds in, or -1 */
  t = -1;
  /** The foot it turns on: -1 the left, 1 the right */
  foot: -1 | 1 = -1;
  /** The new way (a direction in the world), and which way round (1 to the left, -1 to the right) */
  x = 0;
  z = 0;
  round: -1 | 1 = 1;
  /** How far the body is into it (0..1), and how much of a sprint it is (0..1): for the hips */
  w = 0;
  size = 0;
  /** How far along the footwork is (0..1) */
  done = 1;
  /** The strides' pace while it lasts (m/s) */
  pace = 0;
  /** The way the figure faced as it began */
  yaw = 0;
  private wasX = 0;
  private wasZ = 0;
  private vx = NaN;
  private vz = NaN;
  private yawWas = NaN;
  private pushX = 0;
  private pushZ = 0;
  private from = 0;
  private to = 0;
  private out = 0;
  private start = NaN;
  private left = 0;

  /** Under way now. */
  get on(): boolean {
    return this.t >= 0;
  }

  /** The stride's place while it lasts (0..1). */
  get phase(): number {
    const u = this.from + (this.to - this.from) * this.done;
    return u - Math.floor(u);
  }

  /** The next frame. True as one begins. */
  step(dt: number, g: Going): boolean {
    const known = !Number.isNaN(this.vx) && dt > 0;
    const spin = known ? turn(g.yaw - this.yawWas) / dt : 0;
    const k = 1 - Math.exp(-dt * 30);
    if (known) {
      this.pushX += ((g.vx - this.vx) / dt - this.pushX) * k;
      this.pushZ += ((g.vz - this.vz) / dt - this.pushZ) * k;
    }
    this.vx = g.vx;
    this.vz = g.vz;
    this.yawWas = g.yaw;
    const was = Math.hypot(this.wasX, this.wasZ);
    const push = Math.hypot(this.pushX, this.pushZ);
    let began = false;
    if (this.t < 0 && g.free && !g.stops && was > PIVOT.from && push > Math.min(PIVOT.push, PIVOT.slow * was) && Math.abs(spin) > PIVOT.spin) {
      const back = (this.pushX * this.wasX + this.pushZ * this.wasZ) / was / push;
      if (back < PIVOT.square) {
        began = true;
        this.t = 0;
        this.done = 0;
        this.start = NaN;
        this.left = 0;
        this.x = this.pushX / push;
        this.z = this.pushZ / push;
        this.round = spin > 0 ? 1 : -1;
        this.yaw = g.yaw;
        this.size = Math.min(1, was / PIVOT.full);
        this.pace = was * PIVOT.pace;
        // On the foot that bears it or is about to come down ahead; the other swings on to the front.
        const p = g.phase;
        this.foot = p >= 0.28 && p < 0.78 ? 1 : -1;
        this.from = p;
        this.to = this.foot > 0 ? PIVOT.right : p >= 0.78 ? 1 + PIVOT.left : PIVOT.left;
        this.wasX = this.wasZ = 0; // not twice for one turn
      }
    }
    if (this.t >= 0) {
      if (!g.free) this.stop();
      else if (!began) this.t += dt;
    }
    if (!began) {
      const s = 1 - Math.exp(-dt * 8);
      this.wasX += (g.vx - this.wasX) * s;
      this.wasZ += (g.vz - this.wasZ) * s;
    }
    if (this.t >= 0) {
      this.done = Math.max(this.done, Math.min(this.done + dt * PIVOT.rate, Math.max(this.left, smooth(this.t / PIVOT.time))));
      this.out = 1;
    }
    // Down into it at once, up again as the run takes over.
    const want = this.t >= 0 && this.done < 0.8 ? 1 : 0;
    this.w += Math.max(-dt / PIVOT.up, Math.min(dt / PIVOT.down, want - this.w));
    if (this.t >= PIVOT.time) this.stop();
    if (this.w <= 0) this.out = 0;
    return began;
  }

  /**
   * The foot it turns on is `behind` m behind the body, the new way: further along, and at PIVOT.reach over. It came down
   * ahead the old way, so it is behind from the start: what counts is what it falls behind from there. By the whole of it
   * the stride was half way in the first frame and three quarters in the second, and the shoulders turned 28° in one.
   */
  trails(behind: number): void {
    if (this.t < 0) return;
    if (Number.isNaN(this.start)) this.start = Math.min(behind, PIVOT.reach - PIVOT.least);
    this.left = smooth((behind - this.start) / (PIVOT.reach - this.start));
    if (behind >= PIVOT.reach) this.stop();
  }

  /** How deep the body is into it, eased (0..1). */
  get weight(): number {
    return this.out ? smooth(this.w) : 0;
  }

  stop(): void {
    this.t = -1;
    this.done = 1;
  }
}
