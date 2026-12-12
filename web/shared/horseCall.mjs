// Calling a horse with a whistle, and riding two on one horse: the numbers and the sums the server (server/horseRide.mjs)
// and the page (src/world/horseCall.ts) share, so both have a called horse in the same place at the same moment.
//
// A called horse runs on the shared clock, as the herd's walks do (horseOnLoop): a straight line from where it was to two
// metres short of its caller, speeding up, at a canter, then slowing to a stop. Nothing about it is sent while it runs.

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

/** The second saddle, behind the rider: where its seat is in the horse's frame (m), and how slow the horse must be to get on. */
export const PILLION = {
  /** Behind the saddle's deepest point (0.01) and a little lower: on the horse's back, over its loins */
  z: -0.6,
  dy: -0.04,
  /** m/s: nobody gets on behind a horse moving faster than a walk */
  maxSpeed: 1.8,
};

/** Where `c` (a call: x0, z0 to x1, z1, from `at` ms) has the horse at `ms`: its place, heading, speed and whether it is there. */
export function callPos(c, ms) {
  const dx = c.x1 - c.x0, dz = c.z1 - c.z0;
  const d = Math.hypot(dx, dz);
  const heading = d > 1e-6 ? Math.atan2(dx, dz) : (c.yaw ?? 0);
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
  return { x: c.x0 + (dx * s) / d, z: c.z0 + (dz * s) / d, heading, speed: v, done: s >= d };
}

/** ms the run of a call takes. */
export function callTime(c) {
  const d = Math.hypot(c.x1 - c.x0, c.z1 - c.z0);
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
