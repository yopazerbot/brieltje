// Calling a horse with a whistle, and riding two on one horse: the numbers and the sums the server (server/horseRide.mjs)
// and the page (src/world/horseCall.ts) share, so both have a called horse in the same place at the same moment.
//
// A called horse runs on the shared clock, as the herd's walks do (horseOnLoop): a straight line from where it was to two
// metres short of its caller, speeding up, at a canter, then slowing to a stop. Nothing about it is sent while it runs.
// One of the jumping course's own, in its bay, comes out of that first, straight ahead, and then rounds a corner to its caller.

/** The whistle. Distances in m, times in ms, speeds in m/s. */
export const CALL = {
  /** The farthest a horse hears it (measured to where the server has the horse) */
  range: 150,
  /** Players this near the whistler hear it */
  hear: 120,
  /** It stops this far short of where its caller stood */
  stop: 2,
  /** Its top speed on the way (a canter, between the trot's 4.5 and the gallop's 10) */
  speed: 7,
  /** How quickly it speeds up and slows down */
  accel: 3,
  /** Once there it waits this long for its caller alone; then it is any parked horse again */
  waitMs: 60_000,
  /** One whistle per player this often (on the server, and on the page so a held key does not repeat) */
  everyMs: 2_000,
};

/**
 * The jumping course's own horses (shared/horses.json, those with a `yaw`), got off somewhere and left there: back in their
 * bays after `idle` ms with nobody in earshot, who could still whistle, or after `late` with nobody within `by` m. As the
 * village's cars go back (shared/streetCars.mjs goesBack), so that whoever comes to the course finds a horse.
 */
export const STRAY = { idle: 60_000, late: 240_000, by: 45, room: 1.8 };
/** Whether such a horse left alone for `left` ms goes back, the nearest player `d` m from it. */
export const goesHome = (left, d) => (left > STRAY.idle && d > CALL.range) || (left > STRAY.late && d > STRAY.by);

/** The second saddle, behind the rider: where its seat is in the horse's frame (m), and how slow the horse must be to get on. */
export const PILLION = {
  /** Behind the saddle's deepest point (0.01) and a little lower: on the horse's back, over its loins */
  z: -0.6,
  dy: -0.04,
  /** m/s: nobody gets on behind a horse moving faster than a walk */
  maxSpeed: 1.8,
};

/** Out of a bay (`out` of a call): so far straight ahead (m), and from so far before that corner to so far past it, round it. */
export const OUT = { ahead: 3.4, round: 1.3 };

/** The bay of a horse in shared/horses.json that has one, those with a `yaw` (null: one that walks about). */
export const bayOf = ({ loop: [[x, z]], yaw }) => (yaw === undefined ? null : { x, z, yaw });

/**
 * The run of a horse at `at` ({ x, z, yaw }) to a caller at (px, pz), as a call has it. Standing in its `bay` it comes out
 * of that first, or stays there for a caller who is that near.
 */
export function callRun(at, px, pz, bay = null) {
  const run = { x0: at.x, z0: at.z, x1: at.x, z1: at.z, yaw: at.yaw };
  if (bay && Math.hypot(at.x - bay.x, at.z - bay.z) < 0.6) {
    if (Math.hypot(px - at.x, pz - at.z) <= OUT.ahead + CALL.stop) return run;
    Object.assign(run, { yaw: bay.yaw, out: OUT.ahead });
  }
  const k = way(run), to = callTarget(k.x, k.z, px, pz);
  return Object.assign(run, { x1: to.x, z1: to.z });
}

/** A call's way: the corner before the bay (without one: where it begins), the straight run from there, how long and which way, and the two together. */
function way(c) {
  const out = c.out ?? 0, x = c.x0 + Math.sin(c.yaw ?? 0) * out, z = c.z0 + Math.cos(c.yaw ?? 0) * out;
  const dx = c.x1 - x, dz = c.z1 - z, run = Math.hypot(dx, dz);
  return { out, x, z, run, ux: dx / (run || 1), uz: dz / (run || 1), d: out + run };
}

/** Where `c` (a call: x0, z0 to x1, z1, from `at` ms) has the horse at `ms`: its place, heading, speed and whether it is there. */
export function callPos(c, ms) {
  const { out, x, z, run, ux, uz, d } = way(c);
  const heading = run > 1e-6 ? Math.atan2(ux, uz) : (c.yaw ?? 0);
  if (d <= 1e-6) return { x: c.x1, z: c.z1, heading, speed: 0, done: true };
  const a = CALL.accel;
  const top = Math.min(CALL.speed, Math.sqrt(a * d)); // a short way: it never reaches the canter
  const ramp = top / a; // s to speed up (and to slow down)
  const rampD = (top * top) / (2 * a);
  const cruise = Math.max(0, d - 2 * rampD) / top;
  const t = Math.max(0, (ms - c.at) / 1000);
  let s, v;
  if (t < ramp) [s, v] = [0.5 * a * t * t, a * t];
  else if (t < ramp + cruise) [s, v] = [rampD + top * (t - ramp), top];
  else if (t < 2 * ramp + cruise) {
    const u = t - ramp - cruise;
    [s, v] = [rampD + top * cruise + top * u - 0.5 * a * u * u, top - a * u];
  } else [s, v] = [d, 0];
  s = Math.min(d, s);
  const past = s - out, r = Math.min(OUT.round, out, run); // m past the corner
  if (past >= r) return { x: x + ux * past, z: z + uz * past, heading, speed: v, done: s >= d };
  const ax = Math.sin(c.yaw), az = Math.cos(c.yaw);
  if (past <= -r) return { x: x + ax * past, z: z + az * past, heading: c.yaw, speed: v, done: false };
  // Round the corner: a curve that leaves the way out r before it and is on the run r past it.
  const u = (past + r) / (2 * r), hx = ax * (1 - u) + ux * u, hz = az * (1 - u) + uz * u;
  return { x: x - ax * r * (1 - u) ** 2 + ux * r * u * u, z: z - az * r * (1 - u) ** 2 + uz * r * u * u, heading: Math.atan2(hx, hz), speed: v * Math.hypot(hx, hz), done: false };
}

/** ms the run of a call takes. */
export function callTime(c) {
  const { d } = way(c);
  if (d <= 1e-6) return 0;
  const top = Math.min(CALL.speed, Math.sqrt(CALL.accel * d));
  return ((2 * top) / CALL.accel + Math.max(0, d - (top * top) / CALL.accel) / top) * 1000;
}

/** Where a horse at (hx, hz) runs to for a caller at (px, pz): CALL.stop short of them on the line between, or where it is when nearer. */
export function callTarget(hx, hz, px, pz) {
  const d = Math.hypot(hx - px, hz - pz);
  if (d <= CALL.stop) return { x: hx, z: hz };
  return { x: px + ((hx - px) / d) * CALL.stop, z: pz + ((hz - pz) / d) * CALL.stop };
}

/**
 * A point in the frame of a horse at (x, z) facing `yaw` (its nose along +z, its left side along +x, as world/horses.ts
 * draws it): `side` m to its left (negative: right), `ahead` m forward.
 */
export function horsePoint(x, z, yaw, side, ahead) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: x + c * side + s * ahead, z: z - s * side + c * ahead };
}

/**
 * Where the one behind the rider gets off, in turn: by the horse's right hindquarter (the rider gets off on its left),
 * its left, then behind it. The first with room wins (server/horseRide.mjs off, src/world/horseCall.ts).
 */
export function pillionOff(x, z, yaw) {
  return [horsePoint(x, z, yaw, -0.9, -0.5), horsePoint(x, z, yaw, 0.9, -0.5), horsePoint(x, z, yaw, 0, -2)];
}
