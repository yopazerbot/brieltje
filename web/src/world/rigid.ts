/**
 * Small rigid bodies for the loose things along the streets (world/looseProps.ts): a wheelie bin knocked
 * over by a car, a parked bike falling flat, a garden chair pushed across the patio. Our own solver, no
 * physics library (DECISIONS: "Own simple collision instead of a physics library"); no imports, so the
 * node tests run it as the game does.
 *
 * A body is a box for how it turns (its inertia) and a handful of points it touches the ground with (a
 * bin's corners, a bike's wheels, pedal and handlebar ends). Each step: gravity, then for every point
 * under the ground an impulse that stops it going further down (bouncing a little when it lands hard)
 * and friction along the ground, then a ball round its middle against walls. Small steps (240 a
 * second) keep it steady; a body that has barely moved for a moment sleeps until something pushes it.
 *
 * Bodies knock each other too (`bump`): a bin into a bin, a crate off a stack. Two boxes part along the face they
 * overlap least on, at the corners of each that lie in the other, so a crate rests on the one under it. Those that may
 * touch are stepped together (`stepTogether`), a contact after each small step. A ball (`ball`) rolls.
 *
 * A pole (a letterbox on its post, a sign) is anchored at its foot instead: it leans and wobbles back on
 * a spring, and a push past its yield bends it for good, the way a steel post stays bent after a car.
 */

export type V3 = [number, number, number];
/** A rotation as a quaternion: x, y, z, w */
export type Q = [number, number, number, number];

const G = 9.81;
const STEP = 1 / 240;
/** A ball's rolling drag, as a share of its weight: between short grass and paving. */
const ROLL = 0.03;
/** The air's share of the speed in a second, where a spec says nothing. */
const AIR = 0.05;
/** The fastest anything but a ball turns (rad/s): four times round in a second. */
const MOST_TURN = 25;
/** Faster up than this (m/s) it looks for a roof over it. */
const RISING = 1.5;
/** Metres two bodies may lie into each other before they are parted, so that what rests on another keeps touching it. */
const SLOP = 0.002;
/** Metres a corner may be off another body's face and still count as on it. */
const SKIN = 0.012;

/** The world a body moves in. */
export interface RigidWorld {
  /** The ground's height under (x, z), looking down from y */
  ground(x: number, z: number, y: number): number;
  /** A wall in the way of a ball of radius r from a to b: its normal on the plan (pointing back out), or null */
  wall(a: V3, b: V3, r: number): [number, number] | null;
  /** Whether something solid is between a and b: asked for what is thrown up, under a roof */
  roof?(a: V3, b: V3): boolean;
}

export interface RigidSpec {
  /** kg */
  mass: number;
  /** Half the sizes of the box its turning follows (m) */
  half: V3;
  /** Where it touches the ground, in its own frame round its centre of mass (m) */
  points: V3[];
  /** Share of the speed into the ground that comes back on a hard landing */
  bounce: number;
  /** Friction against the ground */
  friction: number;
  /** The ball round its middle that walls stop (m) */
  radius: number;
  /** Points far from the middle that walls stop too, once a frame (a bike's handlebar and saddle as it falls) */
  edges?: V3[];
  /** A ball of this radius (m): it touches the ground right under its middle and rolls */
  ball?: number;
  /** Share of its speed the air takes in a second (AIR if not given): more for what is light and wide */
  air?: number;
}

/** v rotated by q, into `out`. */
export function rotate(q: Q, v: V3, out: V3 = [0, 0, 0]): V3 {
  const [x, y, z, w] = q;
  const [vx, vy, vz] = v;
  // t = 2 (q.xyz x v); v' = v + w t + q.xyz x t
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  out[0] = vx + w * tx + (y * tz - z * ty);
  out[1] = vy + w * ty + (z * tx - x * tz);
  out[2] = vz + w * tz + (x * ty - y * tx);
  return out;
}

/** a then b: the rotation b applied after a (b * a). */
export function compose(b: Q, a: Q): Q {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    bw * ax + bx * aw + by * az - bz * ay,
    bw * ay - bx * az + by * aw + bz * ax,
    bw * az + bx * ay - by * ax + bz * aw,
    bw * aw - bx * ax - by * ay - bz * az,
  ];
}

/** A turn of `angle` round the unit axis (x, y, z). */
export function axisAngle(x: number, y: number, z: number, angle: number): Q {
  const s = Math.sin(angle / 2);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
}

/** The tilt that leans an upright thing's top towards (lx, lz) on the plan, by the length of (lx, lz) in radians. */
export function leanQuat(lx: number, lz: number): Q {
  const a = Math.hypot(lx, lz);
  if (a < 1e-6) return [0, 0, 0, 1];
  // up x (lx, 0, lz) = (lz, 0, -lx)
  return axisAngle(lz / a, 0, -lx / a, a);
}

const cross = (a: V3, b: V3, out: V3): V3 => {
  const x = a[1] * b[2] - a[2] * b[1];
  const y = a[2] * b[0] - a[0] * b[2];
  const z = a[0] * b[1] - a[1] * b[0];
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
};

export class RigidBody {
  /** Its centre of mass (world) */
  readonly p: V3;
  /** Its turn */
  readonly q: Q;
  /** m/s */
  readonly v: V3 = [0, 0, 0];
  /** Turning, rad/s round the world's axes */
  readonly w: V3 = [0, 0, 0];
  asleep = false;
  /** The hardest landing since it was last read (m/s into the ground) */
  knock = 0;
  /** Points on the ground in the last step */
  touching = 0;
  /** Points on another body since the last step (bump) */
  held = 0;
  /** Asked before another body's knock wakes it: false, and it stands like a wall (looseProps: no room among those that move) */
  rouse: (() => boolean) | null = null;
  /** Its box's corners, and the middles of its long edges, round its middle: what it feels other bodies with */
  readonly corners: V3[];
  private still = 0;
  private invI: V3;
  private invM: number;
  private groundY = 0;
  private groundAt: [number, number] = [Infinity, Infinity];
  // Scratch vectors: no new objects per step.
  private r: V3 = [0, 0, 0];
  private t: V3 = [0, 0, 0];
  private u: V3 = [0, 0, 0];
  private back: Q = [0, 0, 0, 1];

  readonly spec: RigidSpec;

  constructor(spec: RigidSpec, p: V3, q: Q) {
    this.spec = spec;
    this.p = [...p] as V3;
    this.q = [...q] as Q;
    const [hx, hy, hz] = spec.half;
    const m = spec.mass;
    // A solid box: I = m/12 (b^2 + c^2) over the full sizes, so m/3 over the halves.
    this.invI = [3 / (m * (hy * hy + hz * hz)), 3 / (m * (hx * hx + hz * hz)), 3 / (m * (hx * hx + hy * hy))];
    this.invM = 1 / m;
    this.calm = spec.ball ? 0.12 / spec.ball : Math.max(0.3, 0.1 / Math.max(hx, hy, hz));
    this.corners = [];
    for (const x of [-hx, hx]) for (const y of [-hy, hy]) for (const z of [-hz, hz]) this.corners.push([x, y, z]);
    const long = hx > hy && hx > hz ? 0 : hy > hz ? 1 : 2;
    if (spec.half[long] > 0.4) for (const c of this.corners.slice(0, 8)) if (c[long] > 0) this.corners.push(c.map((v, i) => (i === long ? 0 : v)) as V3);
  }

  /** The inverse inertia in the world's frame times x, into out. */
  private invInertia(x: V3, out: V3): V3 {
    const q = this.q;
    this.back[0] = -q[0];
    this.back[1] = -q[1];
    this.back[2] = -q[2];
    this.back[3] = q[3];
    rotate(this.back, x, out);
    out[0] *= this.invI[0];
    out[1] *= this.invI[1];
    out[2] *= this.invI[2];
    return rotate(q, out, out);
  }

  /** A push of `j` (kg m/s) at the world point `at`: it moves and turns, and wakes. */
  impulse(j: V3, at: V3): void {
    const r = this.r;
    r[0] = at[0] - this.p[0];
    r[1] = at[1] - this.p[1];
    r[2] = at[2] - this.p[2];
    this.apply(j, r);
    this.wake();
  }

  wake(): void {
    this.asleep = false;
    this.still = 0;
  }

  /** Impulse j at r from the centre of mass. */
  apply(j: V3, r: V3): void {
    this.v[0] += j[0] * this.invM;
    this.v[1] += j[1] * this.invM;
    this.v[2] += j[2] * this.invM;
    const dw = this.invInertia(cross(r, j, this.t), this.u);
    this.w[0] += dw[0];
    this.w[1] += dw[1];
    this.w[2] += dw[2];
  }

  /** How hard it is to push the point at r along the unit n (1 / the effective mass). */
  give(r: V3, n: V3): number {
    const a = this.invInertia(cross(r, n, this.t), this.u);
    const b = cross(a, r, this.t);
    return this.invM + b[0] * n[0] + b[1] * n[1] + b[2] * n[2];
  }

  /** Move it on by dt seconds (nothing while it sleeps). */
  step(dt: number, world: RigidWorld): void {
    if (this.asleep || !(dt > 0)) return;
    const n = Math.min(16, Math.ceil(dt / STEP));
    this.begin();
    for (let i = 0; i < n && !this.asleep; i++) this.sub(dt / n, world);
    this.finish(world);
  }

  private before: V3[] = [];
  /** Where it was before a frame in which it flies up */
  private under: V3 = [0, 0, 0];
  private rising = false;
  /** Turning slower than this (rad/s) is as good as still: a few cm/s at its rim, so more for a small one */
  private readonly calm: number;

  /** Before a frame's small steps: where its far points are. */
  begin(): void {
    this.before = (this.spec.edges ?? []).map((c) => this.toWorld(c));
    this.rising = this.v[1] > RISING;
    if (this.rising) for (let i = 0; i < 3; i++) this.under[i] = this.p[i];
  }

  /** After them: its far points against walls: pushed back out along the wall's normal, their speed into it taken away. */
  finish(world: RigidWorld): void {
    const before = this.before;
    // Thrown up against a roof: back down from it.
    if (this.rising && world.roof?.(this.under, [this.p[0], this.p[1] + this.spec.radius, this.p[2]])) {
      for (let i = 0; i < 3; i++) this.p[i] = this.under[i];
      this.knock = Math.max(this.knock, this.v[1]);
      this.v[1] *= -this.spec.bounce;
    }
    this.spec.edges?.forEach((c, i) => {
      if (!before[i]) return; // (woken by another during these steps: from the next frame on)
      const now = this.toWorld(c);
      const hit = world.wall(before[i], now, 0.04);
      if (!hit) return;
      const [nx, nz] = hit;
      const into = -((now[0] - before[i][0]) * nx + (now[2] - before[i][2]) * nz);
      if (into > 0) {
        this.p[0] += nx * into;
        this.p[2] += nz * into;
      }
      const r = rotate(this.q, c, this.r);
      const vn = (this.v[0] + (this.w[1] * r[2] - this.w[2] * r[1])) * nx + (this.v[2] + (this.w[0] * r[1] - this.w[1] * r[0])) * nz;
      if (vn >= 0) return;
      const n3: V3 = [nx, 0, nz];
      const j = (-(1 + this.spec.bounce) * vn) / this.give(r, n3);
      this.apply([nx * j, 0, nz * j], r);
      this.knock = Math.max(this.knock, -vn);
    });
    this.before = [];
  }

  /** A point of its own frame in the world. */
  toWorld(c: V3): V3 {
    const r = rotate(this.q, c);
    return [this.p[0] + r[0], this.p[1] + r[1], this.p[2] + r[2]];
  }

  /** One small step of h seconds. */
  sub(h: number, world: RigidWorld): void {
    const { p, q, v, w, spec } = this;
    const from: V3 = [p[0], p[1], p[2]];
    v[1] -= G * h;
    p[0] += v[0] * h;
    p[1] += v[1] * h;
    p[2] += v[2] * h;
    const [qx, qy, qz, qw] = q;
    const k = 0.5 * h;
    q[0] += k * (w[0] * qw + w[1] * qz - w[2] * qy);
    q[1] += k * (-w[0] * qz + w[1] * qw + w[2] * qx);
    q[2] += k * (w[0] * qy - w[1] * qx + w[2] * qw);
    q[3] += k * (-w[0] * qx - w[1] * qy - w[2] * qz);
    const ql = Math.hypot(q[0], q[1], q[2], q[3]);
    for (let j = 0; j < 4; j++) q[j] /= ql;

    // The ground under its middle, looked up again once it has moved a little (10 cm: off a kerb it drops).
    if (Math.hypot(p[0] - this.groundAt[0], p[2] - this.groundAt[1]) > 0.1) {
      this.groundY = world.ground(p[0], p[2], p[1] + 0.6);
      this.groundAt = [p[0], p[2]];
    }
    const gy = this.groundY;
    const r = this.r;
    const ball = spec.ball ?? 0;
    let deepest = 0;
    let touching = 0;
    for (const c of ball ? FOOT : spec.points) {
      if (ball) {
        r[0] = r[2] = 0;
        r[1] = -ball;
      } else rotate(q, c, r);
      const depth = gy - (p[1] + r[1]);
      if (depth < -0.003) continue;
      touching++;
      deepest = Math.max(deepest, depth);
      // The point's speed: v + w x r.
      const vy = v[1] + (w[2] * r[0] - w[0] * r[2]);
      if (vy >= 0) continue;
      const e = -vy > (ball ? 0.5 : 1.2) ? spec.bounce : 0; // no bouncing at rest: it would never settle
      const jn = (-(1 + e) * vy) / this.give(r, UP);
      this.apply([0, jn, 0], r);
      this.knock = Math.max(this.knock, -vy);
      // Friction along the ground, at most `friction` times the push up.
      const vx = v[0] + (w[1] * r[2] - w[2] * r[1]);
      const vz = v[2] + (w[0] * r[1] - w[1] * r[0]);
      const vt = Math.hypot(vx, vz);
      if (vt < 1e-5) continue;
      const tdir: V3 = [-vx / vt, 0, -vz / vt];
      const jt = Math.min(vt / this.give(r, tdir), spec.friction * jn);
      this.apply([tdir[0] * jt, 0, tdir[2] * jt], r);
    }
    if (deepest > 0) p[1] += Math.min(deepest, 0.05) * 0.8;
    this.touching = touching;

    // Walls: a ball round its middle, kept off the ground's own test (that is the points' job).
    const hit = world.wall(from, p, spec.radius);
    if (hit) {
      p[0] = from[0];
      p[2] = from[2];
      const into = v[0] * hit[0] + v[2] * hit[1];
      if (into < 0) {
        v[0] -= (1 + spec.bounce) * into * hit[0];
        v[2] -= (1 + spec.bounce) * into * hit[1];
        this.knock = Math.max(this.knock, -into);
      }
      for (let j = 0; j < 3; j++) w[j] *= 0.7;
    }

    // Air, and the ground taking the spin out (rolling on edges).
    let air = Math.exp(-(spec.air ?? AIR) * h);
    // (The last slow rocking goes sooner: a cone lying on its side would go on for a quarter of a minute.)
    const last = touching > 2 && Math.hypot(v[0], v[1], v[2]) < 0.2 && Math.hypot(w[0], w[1], w[2]) < 3 * this.calm;
    let roll = Math.exp(-(ball || !touching ? 0.2 : last ? 4 : 1.2) * h);
    if (ball && touching) air = roll = Math.max(0, 1 - (ROLL * G * h) / Math.max(1e-4, Math.hypot(v[0], v[2])));
    for (let j = 0; j < 3; j++) {
      v[j] *= air;
      w[j] *= roll;
    }
    // Something small struck off its middle would spin like a top, and run off on it when it lands.
    const turning = Math.hypot(w[0], w[1], w[2]);
    if (!ball && turning > MOST_TURN) for (let j = 0; j < 3; j++) w[j] *= MOST_TURN / turning;
    const slow = Math.hypot(v[0], v[1], v[2]) < 0.12 && Math.hypot(w[0], w[1], w[2]) < this.calm;
    // Something round or tapered rocks from point to point as it comes to rest: a step on one of them counts back a little.
    const on = touching + this.held;
    this.still = !slow || !on ? 0 : on >= (ball ? 1 : 2) ? this.still + h : Math.max(0, this.still - h / 4);
    this.held = 0;
    if (this.still > 0.35) {
      // The ground right under it once more before it sleeps: never at rest floating over, or sunk into, a kerb.
      const g = world.ground(p[0], p[2], p[1] + 0.6);
      this.groundAt = [p[0], p[2]];
      if (Math.abs(g - this.groundY) > 0.02) {
        this.groundY = g;
        this.still = 0;
        return;
      }
      this.asleep = true;
      v.fill(0);
      w.fill(0);
    }
  }
}

const UP: V3 = [0, 1, 0];
/** A ball's only foot: straight under its middle, however it has turned. */
const FOOT: V3[] = [[0, 0, 0]];

// Scratch for two bodies' contact: no new objects per step.
const axesA: V3[] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
const axesB: V3[] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
const UNIT: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const nrm: V3 = [0, 0, 0];
const tng: V3 = [0, 0, 0];
const ra: V3 = [0, 0, 0];
const rb: V3 = [0, 0, 0];
const jo: V3 = [0, 0, 0];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The speed of the point at `r` from the middle, along `n`. */
const along = (b: RigidBody, r: V3, n: V3): number =>
  (b.v[0] + b.w[1] * r[2] - b.w[2] * r[1]) * n[0] + (b.v[1] + b.w[2] * r[0] - b.w[0] * r[2]) * n[1] + (b.v[2] + b.w[0] * r[1] - b.w[1] * r[0]) * n[2];

/** One contact at ra from a's middle, rb from b's, the normal `nrm` from b to a: they stop closing in, with friction. How fast they closed in (m/s). */
function touch(a: RigidBody, b: RigidBody): number {
  const vn = along(a, ra, nrm) - (b.asleep ? 0 : along(b, rb, nrm));
  a.held++;
  if (!b.asleep) b.held++;
  if (b.asleep) {
    // Knocked hard enough to move it, or what it stands on slides away under it: it wakes.
    const push = -vn / a.give(ra, nrm) / b.spec.mass;
    const under = nrm[1] < -0.7 && Math.hypot(a.v[0], a.v[2]) > 0.05;
    if ((push > 0.08 || under) && (b.rouse ? b.rouse() : true)) b.wake();
  }
  if (vn >= 0) return 0;
  // Resting on it, the upper one alone is held up, by however many it carries: a stack neither sinks into itself nor creeps.
  const rests = vn > -0.4;
  const freeA = !(rests && nrm[1] < -0.7 && !b.asleep);
  const freeB = !b.asleep && !(rests && nrm[1] > 0.7);
  const give = (n: V3) => (freeA ? a.give(ra, n) : 0) + (freeB ? b.give(rb, n) : 0);
  const e = -vn > 1 ? Math.min(a.spec.bounce, b.spec.bounce) : 0;
  const jn = (-(1 + e) * vn) / give(nrm);
  const push = (j: number, n: V3) => {
    for (let i = 0; i < 3; i++) jo[i] = n[i] * j;
    if (freeA) a.apply(jo, ra);
    if (!freeB) return;
    for (let i = 0; i < 3; i++) jo[i] = -n[i] * j;
    b.apply(jo, rb);
  };
  push(jn, nrm);
  // Friction along the face, at most its share of the push.
  for (let i = 0; i < 3; i++) tng[i] = along(a, ra, UNIT[i]) - (b.asleep ? 0 : along(b, rb, UNIT[i]));
  const out = dot(tng, nrm);
  for (let i = 0; i < 3; i++) tng[i] -= out * nrm[i];
  const vt = Math.hypot(tng[0], tng[1], tng[2]);
  if (vt > 1e-4) {
    for (let i = 0; i < 3; i++) tng[i] /= -vt;
    push(Math.min(vt / give(tng), Math.sqrt(a.spec.friction * b.spec.friction) * jn), tng);
  }
  return -vn;
}

/** Parted by `deep` metres along the normal, each by what the other weighs; one on top of the other, the upper one alone. */
function part(a: RigidBody, b: RigidBody, deep: number): void {
  const d = Math.min(0.01, Math.max(0, deep - SLOP) * 0.25);
  const k = b.asleep || nrm[1] > 0.7 ? 1 : nrm[1] < -0.7 ? 0 : b.spec.mass / (a.spec.mass + b.spec.mass);
  for (let i = 0; i < 3; i++) {
    a.p[i] += nrm[i] * d * k;
    if (!b.asleep) b.p[i] -= nrm[i] * d * (1 - k);
  }
}

/** A ball against a box or another ball, at the other's point nearest to its middle; `flip`: the ball is the pair's second. */
function bumpBall(ball: RigidBody, o: RigidBody, flip: boolean): number {
  const r = ball.spec.ball!;
  const d: V3 = [ball.p[0] - o.p[0], ball.p[1] - o.p[1], ball.p[2] - o.p[2]];
  const at: V3 = [0, 0, 0]; // from o's middle, in the world
  let deep: number;
  if (o.spec.ball) {
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    deep = r + o.spec.ball - l;
    if (deep < 0) return 0;
    for (let i = 0; i < 3; i++) at[i] = (d[i] / l) * o.spec.ball;
  } else {
    for (let i = 0; i < 3; i++) rotate(o.q, UNIT[i], axesB[i]);
    let near = Infinity;
    let face = 0;
    let side = 1;
    let inside = true;
    for (let i = 0; i < 3; i++) {
      const u = dot(d, axesB[i]);
      const h = o.spec.half[i];
      const c = Math.max(-h, Math.min(h, u));
      if (c !== u) inside = false;
      else if (h - Math.abs(u) < near) [near, face, side] = [h - Math.abs(u), i, Math.sign(u) || 1];
      for (let k = 0; k < 3; k++) at[k] += axesB[i][k] * c;
    }
    if (inside) {
      for (let k = 0; k < 3; k++) at[k] += axesB[face][k] * side * (near + 1e-3); // its middle in the box: out the nearest face
      deep = r + near;
      for (let k = 0; k < 3; k++) nrm[k] = axesB[face][k] * side;
    } else deep = r - Math.hypot(d[0] - at[0], d[1] - at[1], d[2] - at[2]);
    if (deep < 0) return 0;
    if (!inside) {
      const l = r - deep || 1;
      for (let k = 0; k < 3; k++) nrm[k] = (d[k] - at[k]) / l;
    }
  }
  if (o.spec.ball) for (let k = 0; k < 3; k++) nrm[k] = at[k] / o.spec.ball;
  const [a, b] = flip ? [o, ball] : [ball, o];
  const [mine, its] = flip ? [rb, ra] : [ra, rb];
  for (let k = 0; k < 3; k++) {
    mine[k] = -nrm[k] * r;
    its[k] = at[k];
    if (flip) nrm[k] = -nrm[k];
  }
  const v = touch(a, b);
  part(a, b, deep);
  return v;
}

/**
 * Two bodies that may touch, `a` awake: knocked apart where they do. Returns how fast they met (m/s; 0: they don't, or only rest).
 * One asleep stands like a wall until it is knocked hard enough (RigidBody.rouse).
 */
export function bump(a: RigidBody, b: RigidBody): number {
  if (a.spec.ball) return bumpBall(a, b, false);
  if (b.spec.ball) return bumpBall(b, a, true);
  const ha = a.spec.half;
  const hb = b.spec.half;
  const dx = a.p[0] - b.p[0];
  const dy = a.p[1] - b.p[1];
  const dz = a.p[2] - b.p[2];
  const far = Math.hypot(ha[0], ha[1], ha[2]) + Math.hypot(hb[0], hb[1], hb[2]);
  if (dx * dx + dy * dy + dz * dz > far * far) return 0;
  for (let i = 0; i < 3; i++) {
    rotate(a.q, UNIT[i], axesA[i]);
    rotate(b.q, UNIT[i], axesB[i]);
  }
  // The face they overlap least on, of a's three and b's three.
  let deep = Infinity;
  for (let k = 0; k < 6; k++) {
    const n = k < 3 ? axesA[k] : axesB[k - 3];
    const d = dx * n[0] + dy * n[1] + dz * n[2];
    let reach = 0;
    for (let i = 0; i < 3; i++) reach += ha[i] * Math.abs(dot(axesA[i], n)) + hb[i] * Math.abs(dot(axesB[i], n));
    const over = reach - Math.abs(d);
    if (over < -SKIN / 2) return 0;
    if (over < deep - 1e-5) {
      deep = over;
      const s = d < 0 ? -1 : 1;
      for (let i = 0; i < 3; i++) nrm[i] = n[i] * s;
    }
  }
  // Where: each one's corners that lie in the other.
  let hard = 0;
  let found = 0;
  const [nx, ny, nz] = nrm;
  for (let side = 0; side < 2; side++) {
    const [own, other, axes, h] = side ? [b, a, axesA, ha] : [a, b, axesB, hb];
    for (const c of own.corners) {
      const r = side ? rb : ra;
      const t = side ? ra : rb;
      rotate(own.q, c, r);
      for (let i = 0; i < 3; i++) t[i] = own.p[i] + r[i] - other.p[i];
      if (Math.abs(dot(t, axes[0])) > h[0] + SKIN || Math.abs(dot(t, axes[1])) > h[1] + SKIN || Math.abs(dot(t, axes[2])) > h[2] + SKIN) continue;
      found++;
      nrm[0] = nx;
      nrm[1] = ny;
      nrm[2] = nz;
      hard = Math.max(hard, touch(a, b));
    }
  }
  if (!found) {
    // Crossed, no corner of either in the other: at the point of b's box nearest to a's middle.
    if (deep < 0) return 0;
    const d: V3 = [dx, dy, dz];
    rb.fill(0);
    for (let i = 0; i < 3; i++) {
      const u = Math.max(-hb[i], Math.min(hb[i], dot(d, axesB[i])));
      for (let k = 0; k < 3; k++) rb[k] += axesB[i][k] * u;
    }
    for (let k = 0; k < 3; k++) ra[k] = rb[k] - d[k];
    hard = touch(a, b);
  }
  part(a, b, deep);
  return hard;
}

/**
 * A frame of dt seconds for bodies that may knock each other: all of them a small step, then each pair (`first[i]` awake
 * with `second[i]`) its contact, over and over. `hard[i]`: how fast pair i met (m/s), for its sound.
 */
export function stepTogether(bodies: readonly RigidBody[], first: readonly RigidBody[], second: readonly RigidBody[], hard: number[], dt: number, world: RigidWorld): void {
  const n = Math.min(16, Math.ceil(dt / STEP));
  for (const b of bodies) b.begin();
  for (let i = 0; i < first.length; i++) hard[i] = 0;
  for (let k = 0; k < n; k++) {
    for (const b of bodies) if (!b.asleep) b.sub(dt / n, world);
    for (let i = 0; i < first.length; i++) {
      const [a, b] = first[i].asleep ? [second[i], first[i]] : [first[i], second[i]];
      if (!a.asleep) hard[i] = Math.max(hard[i], bump(a, b));
    }
  }
  for (const b of bodies) b.finish(world);
}

export interface PoleSpec {
  /** How fast it wobbles (Hz) */
  hz: number;
  /** Damping ratio (0: rings for ever, 1: no wobble) */
  damping: number;
  /** Radians it leans before it stays bent */
  yield: number;
  /** The most it bends (rad) */
  maxBend: number;
}

/**
 * Something on a post anchored in the ground: its lean (where its top went, on the plan: the
 * direction, the angle as the length, rad), the bend it keeps, and how fast it leans.
 */
export class Pole {
  readonly lean: [number, number] = [0, 0];
  readonly bend: [number, number] = [0, 0];
  readonly spin: [number, number] = [0, 0];
  asleep = true;

  readonly spec: PoleSpec;

  constructor(spec: PoleSpec) {
    this.spec = spec;
  }

  /** Knocked towards (dx, dz) on the plan (a unit direction), turning at `rate` rad/s. */
  push(dx: number, dz: number, rate: number): void {
    this.spin[0] += dx * rate;
    this.spin[1] += dz * rate;
    this.asleep = false;
  }

  /** Straight again (put back). */
  reset(): void {
    this.lean.fill(0);
    this.bend.fill(0);
    this.spin.fill(0);
    this.asleep = true;
  }

  step(dt: number): void {
    if (this.asleep || !(dt > 0)) return;
    const { hz, damping, yield: give, maxBend } = this.spec;
    const w0 = 2 * Math.PI * hz;
    const n = Math.min(16, Math.ceil(dt / STEP));
    const h = dt / n;
    const { lean, bend, spin } = this;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 2; j++) {
        spin[j] += (-w0 * w0 * (lean[j] - bend[j]) - 2 * damping * w0 * spin[j]) * h;
        lean[j] += spin[j] * h;
      }
      // Past its yield it stays bent: the bend follows the lean to within the yield.
      const dx = lean[0] - bend[0];
      const dz = lean[1] - bend[1];
      const d = Math.hypot(dx, dz);
      if (d > give) {
        const k = 1 - give / d;
        bend[0] += dx * k;
        bend[1] += dz * k;
      }
      const b = Math.hypot(bend[0], bend[1]);
      if (b > maxBend) {
        bend[0] *= maxBend / b;
        bend[1] *= maxBend / b;
      }
      const l = Math.hypot(lean[0], lean[1]);
      if (l > maxBend + give) {
        // Down on the ground: it stops there.
        lean[0] *= (maxBend + give) / l;
        lean[1] *= (maxBend + give) / l;
        const out = (spin[0] * lean[0] + spin[1] * lean[1]) / l;
        if (out > 0) {
          spin[0] -= (out * lean[0]) / l;
          spin[1] -= (out * lean[1]) / l;
        }
      }
    }
    if (Math.hypot(spin[0], spin[1]) < 0.01 && Math.hypot(lean[0] - bend[0], lean[1] - bend[1]) < 0.002) {
      lean[0] = bend[0];
      lean[1] = bend[1];
      spin.fill(0);
      this.asleep = true;
    }
  }
}
