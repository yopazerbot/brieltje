// Cars that run into each other (Yoshi, 16 Dec 2026: "taking into account good physics"): the physics, on its own, so that
// the page at the wheel (src/world/carCrashes.ts) and the server (server/carPush.mjs) work out the same crash from the same
// numbers. Nothing here knows the game: cars are boxes on the plan with a weight.
//
// A body: { x, z, yaw, vx, vz, w, m, I, hl, hw }. yaw as everywhere in the game (the nose along (-sin yaw, -cos yaw)),
// w how fast yaw grows (rad/s: to the left), m its weight (kg), I how hard it is to turn (kg m2), hl and hw half its length
// and width.
//
// - `touch` finds where two boxes meet and which way they push each other;
// - `collide` gives both the push (an impulse: what one gets, the other loses), off the middle it turns them, with a
//   little bounce at a nudge and hardly any at speed (the rest goes into the crumple), and some grip between the two
//   skins. It never gives a pair more energy than it had;
// - `slide` lets a car nobody drives slide on until its tyres have stopped it: the back wheels held by the brake, the front
//   ones rolling, all four holding sideways. In steps small enough that no wall is jumped over.

export const CRASH = Object.freeze({
  step: 1 / 120, // s a slide goes at a time, and
  far: 0.08, // m it goes at most in one go
  bounce: 0.3, // how much of the closing speed comes back at a walking pace,
  bounceFast: 0.08, // and at BOUNCE_FULL m/s and over
  skin: 0.35, // the grip between two cars' sides
  grip: 0.7, // of its weight a locked tyre, or any tyre sideways, holds with
  roll: 0.03, // of its weight a free wheel takes to roll
  wall: 0.15, // how much of its speed a wall gives back
  rest: 0.04, // m/s (and rad/s) under which it stands still
  spin: 7, // rad/s it turns at most
  long: 12_000, // ms the longest slide may take
});
const BOUNCE_FULL = 10;
const G = 9.81;

/** kg each model weighs with a driver in it. */
const MASS = { hatch: 1150, estate: 1500, van: 2150, 'model-y': 1950, 'model-3': 1800 };
/** A car's weight by its model ("/models/model-y.glb", "proc:street-van") and size. */
export function massOf(spec) {
  const name = /([a-z0-9-]+?)(\.glb)?$/i.exec(String(spec.model ?? ''))?.[1]?.replace(/^street-/, '') ?? '';
  return Object.hasOwn(MASS, name) ? MASS[name] : Math.round(Math.max(800, Math.min(3000, spec.length * spec.width * spec.height * 130)));
}

/** A body for a car of `spec` standing at (x, z, yaw), going (vx, vz) and turning at w. */
export function bodyOf(spec, { x, z, yaw }, vx = 0, vz = 0, w = 0) {
  const m = massOf(spec);
  // A car's weight sits a little closer to its middle than a plain box's.
  return { x, z, yaw, vx, vz, w, m, I: (m * (spec.length ** 2 + spec.width ** 2)) / 12.5, hl: spec.length / 2, hw: spec.width / 2 };
}

/** How fast the point (x, z) of body `b` goes. */
export const velocityAt = (b, x, z) => [b.vx + b.w * (z - b.z), b.vz - b.w * (x - b.x)];
/** Its energy of motion (J). */
export const energy = (b) => (b.m * (b.vx ** 2 + b.vz ** 2) + b.I * b.w ** 2) / 2;

/** A push (jx, jz) (kg m/s) on body `b` at the point (x, z). */
export function push(b, jx, jz, x, z) {
  b.vx += jx / b.m;
  b.vz += jz / b.m;
  b.w += ((z - b.z) * jx - (x - b.x) * jz) / b.I;
}

const axes = (b) => {
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
  return [[-s, -c], [c, -s]]; // ahead, to its right
};
const corners = (b, [f, r]) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [b.x + f[0] * b.hl * u + r[0] * b.hw * v, b.z + f[1] * b.hl * u + r[1] * b.hw * v]);

/**
 * Where boxes `a` and `b` meet: { nx, nz (from b to a), depth (m into each other, below 0: apart), x, z }, or null when they
 * are more than `gap` m apart.
 */
export function touch(a, b, gap = 0) {
  const A = axes(a), B = axes(b);
  const dx = a.x - b.x, dz = a.z - b.z;
  const reach = a.hl + a.hw + b.hl + b.hw + gap;
  if (dx * dx + dz * dz > reach * reach) return null;
  let best = null;
  for (const [i, [nx, nz]] of [...A, ...B].entries()) {
    const along = (box, [f, r]) => box.hl * Math.abs(f[0] * nx + f[1] * nz) + box.hw * Math.abs(r[0] * nx + r[1] * nz);
    const d = dx * nx + dz * nz;
    const depth = along(a, A) + along(b, B) - Math.abs(d);
    if (depth < -gap) return null;
    // The shallowest way out; a later axis must be clearly better, so the choice doesn't flicker between two faces.
    if (!best || depth < best.depth - 0.002) {
      const s = d < 0 ? -1 : 1;
      best = { nx: nx * s, nz: nz * s, depth, i };
    }
  }
  // The stretch where they touch: the face of one, and how far the other's nearest corners reach along it.
  const ref = best.i < 2 ? a : b, R = best.i < 2 ? A : B;
  const inc = best.i < 2 ? b : a, N = best.i < 2 ? B : A;
  const way = best.i < 2 ? -1 : 1; // from the face's car towards the other
  const ox = best.nx * way, oz = best.nz * way;
  const side = best.i % 2 ? R[0] : R[1];
  const half = best.i % 2 ? ref.hl : ref.hw;
  const face = best.i % 2 ? ref.hw : ref.hl;
  const list = corners(inc, N).map(([x, z]) => ({ u: (x - ref.x) * side[0] + (z - ref.z) * side[1], d: (x - ref.x) * ox + (z - ref.z) * oz })).sort((p, q) => p.d - q.d);
  // Both near corners when the two faces lie (nearly) flat on each other, weighed over to the nearer one as they turn.
  const flat = Math.max(0, 1 - (list[1].d - list[0].d) / 0.12);
  const [p, q] = [Math.max(-half, Math.min(half, list[0].u)), Math.max(-half, Math.min(half, list[1].u))];
  const u = p * (1 - flat / 2) + (q * flat) / 2;
  return { nx: best.nx, nz: best.nz, depth: best.depth, x: ref.x + side[0] * u + ox * face, z: ref.z + side[1] * u + oz * face };
}

/**
 * The push two bodies give each other at `c` (touch): changes both their speeds and turns. Returns how hard they met
 * (m/s they closed at; 0 when they were already parting) and the push on `a` (jx, jz).
 */
export function collide(a, b, c) {
  const [ax, az] = velocityAt(a, c.x, c.z);
  const [bx, bz] = velocityAt(b, c.x, c.z);
  const { nx, nz } = c;
  const vn = (ax - bx) * nx + (az - bz) * nz;
  if (!(vn < 0)) return { speed: 0, jx: 0, jz: 0 };
  const tx = -nz, tz = nx;
  const vt = (ax - bx) * tx + (az - bz) * tz;
  // How much a push along n or t speeds them apart along n, along t, and one along the other (off the middle, both at once).
  const arm = (o, px, pz) => (c.z - o.z) * px - (c.x - o.x) * pz;
  const [an, at, bn, bt] = [arm(a, nx, nz), arm(a, tx, tz), arm(b, nx, nz), arm(b, tx, tz)];
  const light = 1 / a.m + 1 / b.m;
  const knn = light + an * an / a.I + bn * bn / b.I, ktt = light + at * at / a.I + bt * bt / b.I, knt = an * at / a.I + bn * bt / b.I;
  const e = CRASH.bounceFast + (CRASH.bounce - CRASH.bounceFast) * Math.max(0, 1 - -vn / BOUNCE_FULL);
  const before = energy(a) + energy(b);
  const was = [a.vx, a.vz, a.w, b.vx, b.vz, b.w];
  // Their skins hold on to each other as far as their grip goes, else they slide past.
  const want = -(1 + e) * vn;
  const det = knn * ktt - knt * knt;
  let j = (want * ktt + vt * knt) / det;
  let jt = (-vt * knn - want * knt) / det;
  if (!(j > 0) || Math.abs(jt) > CRASH.skin * j) {
    const mu = -Math.sign(vt) * CRASH.skin;
    const k = knn + mu * knt;
    j = want / (k > knn * 0.3 ? k : knn);
    jt = k > knn * 0.3 ? mu * j : 0;
  }
  let jx = nx * j + tx * jt, jz = nz * j + tz * jt;
  push(a, jx, jz, c.x, c.z);
  push(b, -jx, -jz, c.x, c.z);
  if (energy(a) + energy(b) > before) {
    // The bounce and the grip together, at an odd angle, may add up to more than there was: then no bounce, no grip.
    [a.vx, a.vz, a.w, b.vx, b.vz, b.w] = was;
    const only = -vn / knn;
    [jx, jz] = [nx * only, nz * only];
    push(a, jx, jz, c.x, c.z);
    push(b, -jx, -jz, c.x, c.z);
  }
  for (const o of [a, b]) o.w = Math.max(-CRASH.spin, Math.min(CRASH.spin, o.w));
  return { speed: -vn, jx, jz };
}

/**
 * `dt` s of tyres on a car nobody drives: each wheel holds against its own sliding, as hard as it can and never past
 * standing still. `held`: all four wheels stopped (somebody stands on the brake), else the front ones roll.
 */
export function tyres(b, dt, grip = CRASH.grip, held = false) {
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
  const base = b.hl * 0.6, track = b.hw * 0.82;
  const share = b.m / 4;
  let jx = 0, jz = 0, turn = 0;
  for (const [u, v] of [[base, -track], [base, track], [-base, -track], [-base, track]]) {
    const rx = -s * u + c * v, rz = -c * u - s * v;
    const [px, pz] = [b.vx + b.w * rz, b.vz - b.w * rx];
    const ahead = -px * s - pz * c, across = px * c - pz * s;
    const size = Math.hypot(ahead, across);
    if (size < 1e-9) continue;
    const most = grip * G * dt; // m/s a wheel at full grip takes off
    const rolls = !held && u > 0;
    // (0.75: the four act together on one car, which turns more easily than their weights say.)
    const k = Math.min(0.75, most / size);
    const ka = rolls ? Math.min(0.75, (CRASH.roll * G * dt) / Math.max(1e-9, Math.abs(ahead))) : k;
    const fa = -ahead * ka * share, fc = -across * (rolls ? Math.min(0.75, most / Math.max(1e-9, Math.abs(across))) : k) * share;
    const fx = -s * fa + c * fc, fz = -c * fa - s * fc;
    jx += fx;
    jz += fz;
    turn += rz * fx - rx * fz;
  }
  b.vx += jx / b.m;
  b.vz += jz / b.m;
  b.w += turn / b.I;
}

/** Whether it has come to rest. */
export const resting = (b) => Math.hypot(b.vx, b.vz) < CRASH.rest && Math.abs(b.w) < CRASH.rest;

const DIRS = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);

/**
 * `dt` s of a car sliding on by itself. `free(x, z, yaw, hl, hw)`: whether a box may be there. It never ends up where it
 * may not be: at a wall it stops or glances off along it, turned by the corner that struck. Returns the hardest knock
 * against a wall (m/s) with its place, or null. `after(b)` runs after every small step (other cars in its way).
 */
export function slide(b, dt, free, { grip, held, after } = {}) {
  let struck = null;
  let left = Math.min(dt, 0.5);
  while (left > 1e-9) {
    const edge = Math.hypot(b.vx, b.vz) + Math.abs(b.w) * Math.hypot(b.hl, b.hw);
    const h = Math.min(left, CRASH.step, CRASH.far / Math.max(edge, 1e-6));
    left -= h;
    tyres(b, h, grip, held);
    if (resting(b)) {
      b.vx = b.vz = b.w = 0;
      after?.(b);
      if (resting(b)) break;
    }
    const x = b.x + b.vx * h, z = b.z + b.vz * h, yaw = b.yaw + b.w * h;
    if (free(x, z, yaw, b.hl, b.hw)) Object.assign(b, { x, z, yaw });
    else {
      const hit = wall(b, x, z, yaw, free);
      if (hit && hit.speed > (struck?.speed ?? 0)) struck = hit;
    }
    after?.(b);
  }
  b.yaw = Math.atan2(Math.sin(b.yaw), Math.cos(b.yaw));
  return struck;
}

/** `b` can't go to (x, z, yaw): which corner is stopped, which way is out, and its speed and turn after it. */
function wall(b, x, z, yaw, free) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  let px = 0, pz = 0, n = 0;
  for (const u of [-0.75, -0.25, 0.25, 0.75]) {
    for (const v of [-0.5, 0.5]) {
      const qx = x - s * b.hl * u + c * b.hw * v, qz = z - c * b.hl * u - s * b.hw * v;
      if (free(qx, qz, yaw, b.hl / 4, b.hw / 2)) continue;
      px += x - s * b.hl * Math.sign(u) * Math.min(1, Math.abs(u) + 0.25) + c * b.hw * Math.sign(v);
      pz += z - c * b.hl * Math.sign(u) * Math.min(1, Math.abs(u) + 0.25) - s * b.hw * Math.sign(v);
      n++;
    }
  }
  if (!n) [px, pz, n] = [x, z, 1];
  px /= n;
  pz /= n;
  // The way out: where there is room round about.
  let nx = 0, nz = 0;
  for (const r of [0.12, 0.35]) {
    for (const [dx, dz] of DIRS) {
      if (!free(x + dx * r, z + dz * r, yaw, b.hl, b.hw)) continue;
      nx += dx;
      nz += dz;
    }
    if (nx || nz) break;
  }
  const size = Math.hypot(nx, nz);
  const [vx, vz] = velocityAt(b, px, pz);
  const go = Math.hypot(vx, vz);
  if (size < 1e-3) {
    b.vx = b.vz = b.w = 0; // nowhere to go
    return { speed: go, x: px, z: pz, nx: 0, nz: 0 };
  }
  nx /= size;
  nz /= size;
  const vn = vx * nx + vz * nz;
  if (vn > -1e-3) {
    // It turns into the wall rather than drives into it: the turn stops, and it is eased off.
    b.w *= -0.2;
    b.vx *= 0.9;
    b.vz *= 0.9;
    return null;
  }
  const arm = (pz - b.z) * nx - (px - b.x) * nz;
  const j = (-(1 + CRASH.wall) * vn) / (1 / b.m + arm ** 2 / b.I);
  push(b, nx * j, nz * j, px, pz);
  const [tx, tz] = [-nz, nx];
  const vt = vx * tx + vz * tz;
  const tArm = (pz - b.z) * tx - (px - b.x) * tz;
  const jt = Math.max(-0.2 * j, Math.min(0.2 * j, -vt / (1 / b.m + tArm ** 2 / b.I)));
  push(b, tx * jt, tz * jt, px, pz);
  b.w = Math.max(-CRASH.spin, Math.min(CRASH.spin, b.w));
  return { speed: -vn, x: px, z: pz, nx, nz };
}

/**
 * Two bodies that are into each other, out again: each by its share of the weight, where it may go (`can(body, x, z)`).
 * Only their places: no speed comes of it. Returns whether they are apart now.
 */
export function apart(a, b, c, can) {
  let left = c.depth - 0.005;
  if (left <= 0) return true;
  for (const [o, way, share] of [[b, -1, a.m / (a.m + b.m)], [a, 1, 1], [b, -1, 1]]) {
    const d = left * share;
    const x = o.x + c.nx * way * d, z = o.z + c.nz * way * d;
    if (!can(o, x, z)) continue;
    o.x = x;
    o.z = z;
    left -= d;
    if (left <= 1e-4) return true;
  }
  return false;
}
