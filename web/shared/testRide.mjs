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
      const to = at(f, -into);
      if (Math.hypot(to.x - from.x, to.z - from.z) > 0.01) out.push(...lineTo(from, to, R)); // (there already: wayRound)
      straight(f, -into, 0);
    } else straight(f, -Math.hypot(f.x - from.x, f.z - from.z), 0);
    straight(f, 0, g ? 4 : 12);
  }
  return out;
}

/**
 * After a stop: a way round to fence `next` that stays off the rail and comes over no other fence, and from there on as
 * planned; null when there is none from here (a few steps back, then look again). The turns are tight: SLOWLY as far as `slow`.
 */
export function wayRound(course, pose, next, R = 7) {
  const f = course.fences[next], a = Math.atan2(f.dz, f.dx);
  let best = null, least = Infinity;
  for (const into of [9, 7.5, 6, 11]) for (const r of [5, 3.5, 2.6]) {
    const to = { x: f.x - f.dx * into, z: f.z - f.dz * into, a }, P = [[pose.x, pose.z], ...lineTo(pose, to, r)];
    const bad = P.some(([x, z], i) => !course.inRing(x, z, -1.2) || (i > 0 && course.fences.some((g) => {
      const at = (q) => (q[0] - g.x) * g.dx + (q[1] - g.z) * g.dz, side = (x - g.x) * g.rx + (z - g.z) * g.rz;
      return at(P[i - 1]) < 0 !== at(P[i]) < 0 && Math.abs(side) < 3.2;
    })));
    if (!bad && P.length < least) [best, least] = [[P, into], P.length];
  }
  return best && Object.assign(new Follower([...best[0], ...ridingLine(course, { ...pose, x: f.x - f.dx * best[1], z: f.z - f.dz * best[1], a }, next, R, best[1])]), { slow: best[0].length });
}
const SLOWLY = 0.42; // of the forward key

/** A key `late` seconds after the moment to take off, at every fence `at(fence)` says so; the rest in good time. (A horse that brakes makes its own moment move.) */
export function latePress(late, at = () => true) {
  let f = null, from = 0;
  return (n, t) => {
    if (!at(n.f)) return n.s < 0.35;
    if (n.f !== f) {
      if (n.s > 0.02) return false;
      [f, from] = [n.f, t];
    }
    return t - from >= late;
  };
}

/** Follows a line: how to steer from (x, z) facing `yaw` at `v` m/s (-1 left .. 1 right, as the game's keys). */
export class Follower {
  constructor(points) {
    this.points = points;
    this.i = this.slow = 0;
  }

  steer(x, z, yaw, v) {
    const P = this.points;
    let best = Infinity, k = this.i;
    for (let i = this.i; i < Math.min(P.length, this.i + (this.i < this.slow ? 5 : 14)); i++) {
      const d = Math.hypot(P[i][0] - x, P[i][1] - z);
      if (d < best) [best, k] = [d, i];
    }
    this.i = k;
    const q = P[Math.min(P.length - 1, k + Math.round(1.5 + v * (this.i < this.slow ? 0.3 : 0.7)))]; // some 3 m on, less in a tight turn
    const turn = around(Math.atan2(q[0] - x, q[1] - z) - yaw), long = Math.max(1, Math.hypot(q[0] - x, q[1] - z));
    const rate = (2 * Math.max(1, v) * Math.sin(turn)) / long; // rad/s that comes out on it
    return Math.max(-1, Math.min(1, -rate / (1.9 - 0.11 * Math.abs(v))));
  }

  get done() {
    return this.i >= this.points.length - 3;
  }
}

/**
 * A rider in plain numbers: rides the course along its line with the same speeds and turns as the game's horse
 * (world/horses.ts) on `horse` (world/jumpRide.ts), and tells `hz` times a second where it is, rounded as the page's
 * messages are: `tell(was, now, secs, t)`, false when the round is over. `press(near)`: whether to press the key; `next()`: the fence to
 * begin again at after a stop; `saw(event)`: what the horse did. Returns how high it went (m).
 */
export function ride(course, horse, { size = 0, down, next, tell, saw = () => {}, fps = 60, hz = 15, press = (n) => n.s < 0.35, gallop = false, stopAt = 300, wander = 0 }) {
  const dt = 1 / fps, F = course.fences, R = gallop ? 8.6 : 7;
  horse.size = size;
  horse.down = down;
  const h = { x: course.start.x - F[0].dx * 6, z: course.start.z - F[0].dz * 6, yaw: F[0].yaw, speed: 0, jump: 0 };
  const said = () => ({ x: +h.x.toFixed(2), z: +h.z.toFixed(2), yaw: +h.yaw.toFixed(3), speed: +h.speed.toFixed(2), jump: +h.jump.toFixed(2) });
  const pose = () => ({ x: h.x, z: h.z, a: Math.PI / 2 - h.yaw });
  let line = new Follower(ridingLine(course, pose(), 0, R)), sent = said(), since = 0, held = false, top = 0, back = 0;
  for (let t = 0; t < stopAt; t += dt) {
    if (horse.halt && h.speed < 0.3 && back <= 0) back = 3; // it stopped: a few steps back, then round and at it again
    let want = { throttle: line.i < line.slow ? SLOWLY : 1, brake: 0, steer: line.steer(h.x, h.z, h.yaw, h.speed) + wander * Math.sin(t * 2.1) };
    if (back > 0) {
      want = { throttle: 0, brake: 1, steer: 0 };
      if ((back -= dt) <= 0) {
        const round = wayRound(course, pose(), Math.min(next(), F.length - 1), R);
        if (round) line = round;
        else back = 1;
      }
    }
    const near = !horse.air && horse.near, key = !!near && press(near, t);
    const s = horse.step(dt, h.x, h.z, h.yaw, h.speed, { ...want, gallop, jump: key && !held });
    held = key;
    if (s.event) saw(s.event === 'off' ? { type: 'jump', i: horse.air.f.i, how: horse.air.how } : { type: s.event });
    h.speed += Math.sign(s.want - h.speed) * Math.min(Math.abs(s.want - h.speed), s.rate * dt);
    h.yaw += (s.turn - (horse.air ? 0 : want.steer * (1.9 - 0.11 * Math.abs(h.speed)))) * dt;
    h.x += Math.sin(h.yaw) * h.speed * dt;
    h.z += Math.cos(h.yaw) * h.speed * dt;
    const [u, v] = course.toRing(h.x, h.z); // the rail
    if (Math.abs(u) < 40 && u > -35 && (u > 35.2 || Math.abs(v) > 19.2)) [h.x, h.z] = course.toWorld(Math.min(35.2, u), Math.max(-19.2, Math.min(19.2, v)));
    h.jump = s.height;
    top = Math.max(top, h.jump);
    if ((since += dt) < 1 / hz) continue;
    const now = said();
    if (!tell(sent, now, since, t)) break;
    since = 0;
    sent = now;
  }
  return top;
}

/**
 * The same rider in the game itself, through a dev page's own handle (`briel`): call it before each frame with the
 * seconds since the last; it holds the keys (tools/dev/jumping.mjs). `press(near)`: when to jump; `gallop`; `wander`: how unsteady.
 */
export function pageRider(briel, course, { press = (n) => n.s < 0.35, gallop = false, wander = 0 } = {}) {
  const H = briel.horses, R = gallop ? 8 : 7; // (a gallop turns in 7.8 m; much wider and the rail is in the way)
  let line = null, held = false, back = 0, t = 0, stood = { x: 0, z: 0, t: 0 };
  return (dt) => {
    const h = H.body(H.mounted), ring = briel.jumping.ride;
    if (!h) return briel.hold({});
    const pose = { x: h.x, z: h.z, a: Math.PI / 2 - h.yaw }, next = Math.min(briel.jumping.state().next ?? 0, course.fences.length - 1);
    t += dt;
    line ??= new Follower(ridingLine(course, pose, next, R));
    if (Math.hypot(h.x - stood.x, h.z - stood.z) > 0.5) stood = { x: h.x, z: h.z, t };
    if (back <= 0 && ((ring.halt && h.speed < 0.3) || (!line.done && t - stood.t > 2))) (back = 3), (stood.t = t + 3); // stopped before a fence, or against a wing or the rail
    if (back > 0) {
      if ((back -= dt) <= 0) {
        const round = wayRound(course, pose, next, R);
        if (round) line = round;
        else back = 1;
      }
      return briel.hold({ throttle: 0, brake: 1 });
    }
    const near = !ring.air && ring.near, key = !!near && press(near, t);
    briel.hold({ throttle: line.done ? 0 : line.i < line.slow ? SLOWLY : 1, moveX: line.steer(h.x, h.z, h.yaw, h.speed) + wander * Math.sin(t * 2.1), sprint: gallop, jumpPressed: key && !held });
    held = key;
  };
}
