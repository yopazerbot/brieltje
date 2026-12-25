/**
 * Where the robot mower is (world/mower.ts draws it). It works like a real one: out of its station, straight across the lawn
 * until it meets the boundary wire, a turn on the spot to a new heading into the lawn, and again; after its mowing time it
 * follows the wire round to the station and charges until its next round. Its rounds come from the shared clock (a round of
 * ROUND seconds, the round's number seeds its turns), so every player sees it in the same place without the server sending
 * anything.
 *
 * When it may not be out (winter, rain, snow, night: world/outNow.ts) it stands in its station. Caught out on the lawn it drives
 * straight home; once it may go out again it drives to where the shared round will be by then and goes on from there, so from
 * that moment everyone sees it in the same place again. The weather comes from the same clock for everyone too.
 *
 * No three.js and nothing of the page in here (mowerRounds.test.mjs).
 */

type P = [number, number];
/** x, z and heading (its front +z turned by it) */
export type Pose = [number, number, number];

// The wire, as the path of the mower's middle (about 35 cm in from the hedges and the beds, round
// the curved borders): from the back left corner along the back hedge, up the right hedge, along
// the lawn's edge behind the terrace, round the border's curve, down beside the path to the
// station, round the border at the end of the path and back.
export const WIRE: P[] = [
  [-2.15, -22.25], [11.05, -22.25], [11.05, -6.6], [4.75, -6.6], [4.6, -7.0], [4.45, -7.75], [4.1, -8.5], [3.6, -9.3],
  [3.0, -9.95], [2.4, -10.45], [1.9, -10.75], [1.9, -14.0], [1.75, -14.6], [1.45, -15.2], [0.95, -15.55], [0.2, -15.78],
  [-0.6, -15.88], [-1.4, -15.88], [-2.15, -15.8],
];
/** The station, on the wire beside the path; the mower drives in heading -z (the wire's direction there). */
export const DOCK = { x: 1.9, z: -12.4, yaw: Math.PI };
const DOCK_EDGE = 10; // the wire's side from point 10 to 11

export const SPEED = 0.33; // m/s
const TURN = 1.4; // rad/s
export const ROUND = 2400; // s: one round, mowing and charging
const MOWING = 1500; // s of mowing a round before it heads home

export interface Leg {
  t0: number;
  t1: number;
  a: Pose; // at the start
  b: Pose; // and at the end
}

/** A repeatable random series (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where a ray from p along d first meets a side of the wire: distance and the side (index in WIRE, or -1). */
function hit(p: P, d: P): { t: number; side: number } {
  let best = { t: Infinity, side: -1 };
  for (let i = 0; i < WIRE.length; i++) {
    const a = WIRE[i];
    const b = WIRE[(i + 1) % WIRE.length];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const den = d[0] * ez - d[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - p[0]) * ez - (a[1] - p[1]) * ex) / den;
    const u = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den;
    if (t > 1e-4 && u >= 0 && u <= 1 && t < best.t) best = { t, side: i };
  }
  return best;
}

/** The heading (as the model's yaw: its front +z turned by yaw) of a direction on the plan. */
const yawOf = (dx: number, dz: number) => Math.atan2(dx, dz);

/** The shortest turn from heading a to heading b. */
function turnTo(a: number, b: number): number {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d;
}

/** Legs one after the other from a pose, the first at `t`. */
class Drive {
  readonly legs: Leg[] = [];
  pose: Pose;
  t: number;

  constructor(pose: Pose, t: number) {
    this.pose = pose;
    this.t = t;
  }

  go(x: number, z: number, yaw: number, seconds: number): void {
    const b: Pose = [x, z, yaw];
    this.legs.push({ t0: this.t, t1: this.t + seconds, a: this.pose, b });
    this.t += seconds;
    this.pose = b;
  }

  turn(yaw: number): void {
    const [x, z, from] = this.pose;
    const to = turnTo(from, yaw);
    this.go(x, z, to, Math.abs(to - from) / TURN + 0.4);
  }

  /** Straight on, or straight back, as it stands. */
  drive(x: number, z: number): void {
    this.go(x, z, this.pose[2], Math.hypot(x - this.pose[0], z - this.pose[1]) / SPEED);
  }

  /** Round to there and there. */
  to(x: number, z: number): void {
    const [dx, dz] = [x - this.pose[0], z - this.pose[1]];
    if (Math.hypot(dx, dz) < 0.02) return;
    this.turn(yawOf(dx, dz));
    this.drive(x, z);
  }
}

/** One round's route: out of the station, mowing, home along the wire, charging until the round ends. */
export function route(round: number): Leg[] {
  const rnd = random(round * 7919 + 13);
  const go = new Drive([DOCK.x, DOCK.z, DOCK.yaw], 0);
  // Back out of the station and turn into the lawn.
  go.drive(DOCK.x, DOCK.z + 0.8);
  go.turn(yawOf(1, 0) + (rnd() - 0.5) * 1.6);
  let side = -1;
  for (;;) {
    const d: P = [Math.sin(go.pose[2]), Math.cos(go.pose[2])];
    const h = hit([go.pose[0], go.pose[1]], d);
    if (!isFinite(h.t)) break; // can't happen inside the wire
    const s = Math.max(0, h.t - 0.02);
    go.drive(go.pose[0] + d[0] * s, go.pose[1] + d[1] * s);
    side = h.side;
    if (go.t > MOWING) break;
    // A new heading into the lawn: away from the wire, up to 70 degrees either side of straight in.
    const a = WIRE[side];
    const b = WIRE[(side + 1) % WIRE.length];
    // The wire runs clockwise seen from above (x right, z down), so the lawn is on its right.
    go.turn(Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + (rnd() - 0.5) * 2.4);
  }
  // Home: along the wire in its own direction to the station.
  let i = side;
  for (let k = 0; k < WIRE.length + 1; k++) {
    const b = WIRE[(i + 1) % WIRE.length];
    if (i === DOCK_EDGE && (k > 0 || go.pose[1] >= DOCK.z)) {
      go.turn(yawOf(DOCK.x - go.pose[0], DOCK.z - go.pose[1]));
      go.drive(DOCK.x, DOCK.z);
      break;
    }
    go.turn(yawOf(b[0] - go.pose[0], b[1] - go.pose[1]));
    go.drive(b[0], b[1]);
    i = (i + 1) % WIRE.length;
  }
  go.turn(DOCK.yaw);
  go.legs.push({ t0: go.t, t1: ROUND, a: go.pose, b: go.pose }); // charging
  return go.legs;
}

/** On the lawn, or on the wire round it. */
export function onLawn(x: number, z: number): boolean {
  let within = false;
  for (let i = 0, j = WIRE.length - 1; i < WIRE.length; j = i++) {
    const [ax, az] = WIRE[j];
    const [bx, bz] = WIRE[i];
    const [ex, ez] = [bx - ax, bz - az];
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    if (Math.hypot(x - ax - ex * t, z - az - ez * t) < 0.06) return true;
    if (az > z !== bz > z && x < (ex * (z - az)) / ez + ax) within = !within;
  }
  return within;
}
function free(a: P, b: P): boolean {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1);
  for (let i = 0; i <= n; i++) if (!onLawn(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false;
  return true;
}

/** Before the station on the lawn, and the places the way between there and the lawn's far corner bends round the border at */
const GATE: P = [2.35, -11.1];
const BENDS: P[][] = [[], [[3.0, -15.6]], [[3.0, -17.2]], [[0.4, -18.4], [3.0, -15.6]], [[2.4, -18.8], [3.0, -15.0]], [[-1.7, -18.6], [3.0, -16.2]]];

/** The places to go by from the lawn at `p` to before the station: the shortest way with none of it off the lawn. */
function between(p: P): P[] {
  let best: P[] | null = null;
  let least = Infinity;
  for (const bend of BENDS) {
    const by = [p, ...bend, GATE];
    let long = 0;
    let ok = true;
    for (let i = 1; i < by.length && ok; i++) {
      long += Math.hypot(by[i][0] - by[i - 1][0], by[i][1] - by[i - 1][1]);
      ok = free(by[i - 1], by[i]);
    }
    if (ok && long < least) [best, least] = [[...bend, GATE], long];
  }
  return best ?? [GATE];
}

/** Straight home from where it stands, into the station. */
export function wayHome(from: Pose, t: number): Leg[] {
  const go = new Drive(from, t);
  if (Math.abs(from[0] - DOCK.x) > 0.01 || from[1] < DOCK.z - 0.01 || from[1] > DOCK.z + 0.81) {
    for (const [x, z] of between([from[0], from[1]])) go.to(x, z);
    go.to(DOCK.x, DOCK.z + 0.75);
  }
  go.turn(DOCK.yaw);
  go.drive(DOCK.x, DOCK.z);
  return go.legs;
}

/** Out of the station to `to` on the lawn. */
function wayOut(to: Pose, t: number): Leg[] {
  const go = new Drive([DOCK.x, DOCK.z, DOCK.yaw], t);
  go.drive(DOCK.x, DOCK.z + 0.8);
  for (const [x, z] of between([to[0], to[1]]).reverse()) go.to(x, z);
  go.to(to[0], to[1]);
  go.turn(to[2]);
  return go.legs;
}

/** Where the legs have it at `t`. */
function at(legs: Leg[], t: number): Pose {
  let lo = 0;
  let hi = legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (legs[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  const { t0, t1, a, b } = legs[lo];
  const f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export class Rounds {
  private round = -1;
  private legs: Leg[] = [];
  /** On its round, in its station, on its way home, or on its way out to its round */
  private doing: 'round' | 'in' | 'home' | 'out' | null = null;
  private way: Leg[] = [];
  /** Out: it drives now, or stands at a turn */
  moving = false;

  /** Whether it is anywhere but in its station: an answer for `mowerMay`. */
  get out(): boolean {
    return this.doing !== 'in';
  }

  /** Where it is at `now` (s on the shared clock), when it may be out or not. */
  update(now: number, may: boolean): Pose {
    const round = Math.floor(now / ROUND);
    if (round !== this.round) {
      this.round = round;
      this.legs = route(round);
    }
    const t = now - round * ROUND;
    const charging = this.legs[this.legs.length - 1].t0;
    const end = this.way.length ? this.way[this.way.length - 1].t1 : 0;
    // The page has just begun, or its clock was set to the server's: it is where it belongs.
    if (!this.doing || ((this.doing === 'home' || this.doing === 'out') && (now < this.way[0].t0 - ROUND || now > end + ROUND))) this.doing = may ? 'round' : 'in';
    if (this.doing === 'home' && now >= end) this.doing = 'in';
    if (this.doing === 'out' && now >= end) this.doing = 'round';
    if (!may && this.doing === 'round') {
      if (t >= charging) this.doing = 'in';
      else this.start('home', wayHome(at(this.legs, t), now));
    } else if (!may && this.doing === 'out') {
      if (now <= this.way[0].t0) this.doing = 'in';
      else this.start('home', wayHome(at(this.way, now), now));
    } else if (may && this.doing === 'in') {
      if (t >= charging) this.doing = 'round'; // it charges there
      else {
        // The first place of the round it can be at in time, and out there just then.
        for (const l of this.legs) {
          if (l.t0 < t + 5 || l.t0 >= charging) continue;
          const way = wayOut(l.a, 0);
          const long = way[way.length - 1].t1;
          if (l.t0 - long < t) continue;
          const start = round * ROUND + l.t0 - long;
          this.start('out', way.map((w) => ({ ...w, t0: w.t0 + start, t1: w.t1 + start })));
          break;
        }
      }
    }
    const home: Pose = [DOCK.x, DOCK.z, DOCK.yaw];
    if (this.doing === 'in') this.moving = false;
    else if (this.doing === 'round') this.moving = t < charging;
    else this.moving = now >= this.way[0].t0;
    return this.doing === 'in' ? home : this.doing === 'round' ? at(this.legs, t) : at(this.way, now);
  }

  private start(doing: 'home' | 'out', way: Leg[]): void {
    this.doing = doing;
    this.way = way;
  }
}
