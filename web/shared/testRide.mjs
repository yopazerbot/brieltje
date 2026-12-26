// A rider for the tests of the jumping course (shared/jumping.test.mjs, server/jumping.test.mjs) and for its check in
// the game (tools/dev/jumping.mjs): the line round the course, turns and straights, and who follows it. Never loaded
// by the game itself.

const TAU = Math.PI * 2, mod = (a) => ((a % TAU) + TAU) % TAU;
export const around = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** The shortest way of turn, straight and turn (radius R) from one pose to another ({ x, z, a }: a from x to z), as points. */
export function lineTo(from, to, R) {
  let best = null;
  for (const [d1, d2] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const c1 = [from.x - d1 * R * Math.sin(from.a), from.z + d1 * R * Math.cos(from.a)], c2 = [to.x - d2 * R * Math.sin(to.a), to.z + d2 * R * Math.cos(to.a)];
    const dx = c2[0] - c1[0], dz = c2[1] - c1[1], D = Math.hypot(dx, dz);
    let th = Math.atan2(dz, dx), straight = D;
    if (d1 !== d2) {
      if (D < 2 * R) continue;
      th += d1 * Math.asin((2 * R) / D);
      straight = Math.sqrt(D * D - 4 * R * R);
    }
    const t1 = d1 > 0 ? mod(th - from.a) : mod(from.a - th), t2 = d2 > 0 ? mod(to.a - th) : mod(th - to.a);
    const long = R * ((t1 > TAU - 1e-6 ? 0 : t1) + (t2 > TAU - 1e-6 ? 0 : t2)) + straight;
    if (!best || long < best.long) best = { long, d1, d2, t1: t1 > TAU - 1e-6 ? 0 : t1, t2: t2 > TAU - 1e-6 ? 0 : t2, straight };
  }
  const out = [];
  let { x, z, a } = from;
  const go = (l, k) => {
    const n = Math.max(1, Math.ceil(l / 0.5)), d = l / n;
    for (let i = 0; i < n; i++) {
      a += (k * d) / 2;
      x += Math.cos(a) * d;
      z += Math.sin(a) * d;
      a += (k * d) / 2;
      out.push([x, z]);
    }
  };
  if (best.t1) go(R * best.t1, best.d1 / R);
  go(best.straight, 0);
  if (best.t2) go(R * best.t2, best.d2 / R);
  return out;
}

/** The line from a pose over the fences from `next` on to past the finish: straight `into` m before each and 4 m after it. */
export function ridingLine(course, pose, next, R = 7, into = 9) {
  const F = course.fences, at = (f, d) => ({ x: f.x + f.dx * d, z: f.z + f.dz * d, a: Math.atan2(f.dz, f.dx) });
  const out = [[pose.x, pose.z]];
  let from = pose;
  const straight = (f, a, b) => {
    for (let d = a; d <= b; d += 0.5) out.push([f.x + f.dx * d, f.z + f.dz * d]);
    from = at(f, b);
  };
  for (let i = next; i < F.length; i++) {
    const f = F[i], g = F[i + 1];
    const line = i > next && Math.abs(around(Math.atan2(f.dz, f.dx) - Math.atan2(F[i - 1].dz, F[i - 1].dx))) < 0.01;
    if (!line) {
      out.push(...lineTo(from, at(f, -into), R));
      straight(f, -into, 0);
    } else straight(f, -Math.hypot(f.x - from.x, f.z - from.z), 0);
    straight(f, 0, g ? 4 : 12);
  }
  return out;
}

/** Follows a line: how to steer from (x, z) facing `yaw` at `v` m/s (-1 left .. 1 right, as the game's keys). */
export class Follower {
  constructor(points) {
    this.points = points;
    this.i = 0;
  }

  steer(x, z, yaw, v) {
    const P = this.points;
    let best = Infinity, k = this.i;
    for (let i = this.i; i < Math.min(P.length, this.i + 14); i++) {
      const d = Math.hypot(P[i][0] - x, P[i][1] - z);
      if (d < best) [best, k] = [d, i];
    }
    this.i = k;
    const q = P[Math.min(P.length - 1, k + Math.round(1.5 + v * 0.7))]; // some 3 m on
    const turn = around(Math.atan2(q[0] - x, q[1] - z) - yaw), long = Math.max(1, Math.hypot(q[0] - x, q[1] - z));
    const rate = (2 * Math.max(1, v) * Math.sin(turn)) / long; // rad/s that comes out on it
    return Math.max(-1, Math.min(1, -rate / (1.9 - 0.11 * Math.abs(v))));
  }

  get done() {
    return this.i >= this.points.length - 3;
  }
}
