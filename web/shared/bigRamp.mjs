// The big ramp of the track in the woods (Yoshi, 27 Dec 2026: "make 1 very big ramp, with a trail leading up to it high in
// the trees"): a boardwalk that starts at the bikes' rack and winds up between the trunks to a platform 11 m over the woods'
// floor, a steep run down from it, a kicker with its lip 5 m up, 13 m of nothing with the loop underneath, and a mound of
// earth to come down on. From there trail.mjs has the way back to the start round an oak.
//
// The wood stands free: one can walk and ride under it. So it is no lift on the relief, as the rest of the track, but a
// floor of its own (`raisedAt`), asked by the page's collision world (src/world/collision.ts groundAt). Only the landing
// is ground (`landLift`, in trail.mjs's trailLift). What is solid about it (`rampBlocks`) the page and the server share.
//
// How it was sized: the page's own bike (world/bike.ts, world/mtb.ts) run over it. Whoever rolls over the edge and keeps
// their hands off the brakes reaches the landing, pedalling or not: 17 to 23 m from the lip, 1.5 to 2.1 s in the air.
// Heights are metres over the model's flat ground, as terrain.mjs has them.

import { CLIMB, RUN } from './trailLine.mjs';
import { gridOf, lay, near, pointOf } from './trailPath.mjs';

/** Half the width of the boardwalk, and of the run and the kicker (m). */
export const HALF_CLIMB = 0.85;
export const HALF_RUN = 0.95;
/** The platform: metres along the run from its back edge, and half as wide as `half`. */
export const PLATFORM = { long: 4.2, half: 1.95, y: 11.2 };
/** The run from the platform's back edge: metres along it, the slope it begins with and ends with. Its lip rises 31 degrees. */
const SHAPE = [[PLATFORM.long, 0, 0], [3, 0, -0.62], [11, -0.62, -0.62], [11, -0.62, 0.6], [0.8, 0.6, 0.6]];
/** Metres along the run to the lip. */
export const LIP = SHAPE.reduce((sum, [long]) => sum + long, 0);
/** From here on (m along the run) it has no rails: a low kerb, and air. */
export const RAILS_TO = 13;
/** The landing: its upright front `at` m past the lip, `h` m of earth, round over its top, down at `fall`, out over `out` m. */
export const LANDING = { at: 13.4, h: 4.2, round: 2.5, fall: 0.46, out: 5, half: 2.3 };
const LAND_LONG = LANDING.round + (LANDING.h - (LANDING.fall * (LANDING.round + LANDING.out)) / 2) / LANDING.fall + LANDING.out;
export const LAND_TO = LIP + LANDING.at + LAND_LONG;
/** The boardwalk is level over the start's deck and on the platform, `ease` m to and from its climb. */
const LEVEL = { from: 2.2, to: 3, ease: 3 };
/** Two posts at the foot of the boardwalk, `t` m either side: a bicycle goes between them, a quad doesn't. */
export const POSTS = { s: 4.2, t: 0.62, r: 0.07, h: 1.05 };

let made = null;
function shape() {
  if (made) return made;
  const climb = lay(CLIMB, false);
  const { x, z, dx, dz } = RUN;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const put = (px, pz, r) => {
    box[0] = Math.min(box[0], px - r);
    box[1] = Math.min(box[1], pz - r);
    box[2] = Math.max(box[2], px + r);
    box[3] = Math.max(box[3], pz + r);
  };
  for (let i = 0; i < climb.m; i++) put(climb.x[i], climb.z[i], 1);
  for (let u = 0; u <= LAND_TO; u += 1) put(x + dx * u, z + dz * u, 3);
  return (made = { climb, box, grid: gridOf([climb]) });
}

/** How high the run stands `u` m along it. */
export function runTop(u) {
  let y = PLATFORM.y;
  for (const [long, from, to] of SHAPE) {
    const v = Math.min(u, long);
    y += from * v + ((to - from) * v * v) / (2 * long);
    if ((u -= long) <= 0) break;
  }
  return y;
}

/** How steep the run is there (rise per metre). */
export function runSlope(u) {
  for (const [long, from, to] of SHAPE) {
    if (u <= long) return from + ((to - from) * u) / long;
    u -= long;
  }
  return SHAPE[SHAPE.length - 1][2];
}

/** How high the boardwalk stands `s` m along it: level, one even climb, level. */
export function climbTop(s) {
  const { from, to, ease } = LEVEL;
  const long = shape().climb.long - to - from;
  const v = Math.max(0, Math.min(long, s - from));
  const steep = (PLATFORM.y - RUN.foot) / (long - ease); // its slope between the two bends
  if (v < ease) return RUN.foot + (steep * v * v) / (2 * ease);
  if (v > long - ease) return PLATFORM.y - (steep * (long - v) ** 2) / (2 * ease);
  return RUN.foot + steep * (v - ease / 2);
}

/** The boardwalk's middle at `s` m along it: { long, at(s): [x, z, dx, dz] }. */
export const climbLine = () => ({ long: shape().climb.long, at: (s) => pointOf(shape().climb, s) });
/** The spot `u` m along the run from the platform's back edge, `t` m to its right. */
export const onRun = (u, t = 0) => [RUN.x + RUN.dx * u - RUN.dz * t, RUN.z + RUN.dz * u + RUN.dx * t];
/** The run's own way. */
export const runWay = () => [RUN.dx, RUN.dz];

const along = (x, z) => [(x - RUN.x) * RUN.dx + (z - RUN.z) * RUN.dz, -(x - RUN.x) * RUN.dz + (z - RUN.z) * RUN.dx];
const outside = (x, z) => {
  const { box } = shape();
  return x < box[0] || z < box[1] || x > box[2] || z > box[3];
};

/**
 * The raised wood over (x, z), or null: `y` its top, `part` ('climb', 'platform' or 'run'), `s` m along that part, `t` m to
 * the right of its middle, `half` its half width, `dx`, `dz` the way it goes. Whoever asks says whether they are on it or under it.
 */
export function raisedAt(x, z) {
  if (outside(x, z)) return null;
  const [u, v] = along(x, z);
  if (u >= 0 && u <= PLATFORM.long && Math.abs(v) <= PLATFORM.half) return { part: 'platform', y: PLATFORM.y, s: u, t: v, half: PLATFORM.half, dx: RUN.dx, dz: RUN.dz };
  if (u > PLATFORM.long && u <= LIP && Math.abs(v) <= HALF_RUN) return { part: 'run', y: runTop(u), s: u, t: v, half: HALF_RUN, dx: RUN.dx, dz: RUN.dz };
  let found = null;
  near(shape().grid, x, z, (line, s, t) => {
    if (Math.abs(t) > HALF_CLIMB || (found && Math.abs(found.t) < Math.abs(t))) return;
    const [, , dx, dz] = pointOf(line, s);
    found = { part: 'climb', y: climbTop(s), s, t, half: HALF_CLIMB, dx, dz };
  });
  return found;
}

/** How high the landing's earth lies over the relief `d` m past its front, in its middle. */
export function landTop(d) {
  const { h, round, fall, out } = LANDING;
  if (d < 0 || d > LAND_LONG) return 0;
  if (d < round) return h - (fall * d * d) / (2 * round);
  const left = LAND_LONG - d;
  return left > out ? (fall * out) / 2 + fall * (left - out) : (fall * left * left) / (2 * out);
}

/** How many metres the landing lies over the relief at (x, z): 0 everywhere else. Its sides are walls of logs. */
export function landLift(x, z) {
  if (outside(x, z)) return 0;
  const [u, v] = along(x, z);
  const d = u - LIP - LANDING.at;
  const side = LANDING.half + 0.12 - Math.abs(v);
  if (d < 0 || side <= 0) return 0;
  return landTop(d) * Math.min(1, side / 0.12);
}

/** The landing as a line of the track, from its front out (trail.mjs trailLine). */
export const landWay = () => ({ long: LAND_LONG, closed: false, half: LANDING.half, at: (s) => [...onRun(LIP + LANDING.at + s), RUN.dx, RUN.dz], bank: () => 0, banks: [] });

/** The spot of the landing at (x, z), as trail.mjs trailAt has them, or null. */
export function landSpot(x, z) {
  if (outside(x, z)) return null;
  const [u, t] = along(x, z);
  const s = u - LIP - LANDING.at;
  return s >= 0 && s <= LAND_LONG && Math.abs(t) <= LANDING.half + 0.12 ? { line: 'land', s, t, on: 'earth', half: LANDING.half } : null;
}

/** Rounds [x, z, r] over the landing and the boardwalk's foot: nothing grows or lies there. */
export function landRounds() {
  const out = [];
  for (let u = LIP + LANDING.at; u < LAND_TO; u += 2) out.push([...onRun(u), 3.4]);
  for (let s = 3; s < 9; s += 1.5) out.push([...pointOf(shape().climb, s).slice(0, 2), 1.4]);
  return out;
}

/** The landing's outline, `more` m past its edge. */
export const landRing = (more = 0) => [[-more, -1], [-more, 1], [LAND_LONG, 1], [LAND_LONG, -1]].map(([d, side]) => onRun(LIP + LANDING.at + d, side * (LANDING.half + 0.12 + more)));

/** Where the rails run: rows of [x, z, y of the planks under them], one row for each side without a gap. */
export function rails() {
  const { climb } = shape();
  const rows = [];
  const row = (n, spot, open = () => false) => {
    let list = [];
    for (let i = 0; i <= n; i++) {
      const p = spot(i / n);
      if (open(p[0], p[1])) {
        if (list.length > 1) rows.push(list);
        list = [];
      } else list.push(p);
    }
    if (list.length > 1) rows.push(list);
  };
  const deck = (x, z) => {
    const [u, v] = along(x, z);
    return u > -0.05 && u < PLATFORM.long + 0.05 && Math.abs(v) < PLATFORM.half + 0.05;
  };
  // Up either side of the boardwalk, from where it is a step off the ground to the platform.
  const from = POSTS.s, to = climb.long;
  for (const side of [-1, 1]) {
    row(Math.round((to - from) / 1.05), (k) => {
      const s = from + (to - from) * k;
      const [x, z, dx, dz] = pointOf(climb, s);
      return [x - dz * side * HALF_CLIMB, z + dx * side * HALF_CLIMB, climbTop(s)];
    }, deck);
  }
  // Round the platform, open where the boardwalk comes in and where the run goes down.
  const { long, half, y } = PLATFORM;
  const way = (x, z) => {
    let on = false;
    near(shape().grid, x, z, (_, s, t) => { on ||= Math.abs(t) < HALF_CLIMB - 0.02; });
    return on;
  };
  for (const side of [-1, 1]) {
    row(14, (k) => [...onRun(long * k, side * half), y], way);
    row(3, (k) => [...onRun(long, side * (half + (HALF_RUN - half) * k)), y]);
    // And down the first of the run.
    row(8, (k) => { const u = long + (RAILS_TO - long) * k; return [...onRun(u, side * HALF_RUN), runTop(u)]; });
  }
  row(12, (k) => [...onRun(0, half * (2 * k - 1)), y], way);
  return rows;
}

/** The legs under it: [x, z, top, r]. `ground(x, z)`: the relief there. None on the loop, which runs under the flight. */
export function legs(ground) {
  const { climb } = shape();
  const out = [];
  const leg = (x, z, top, r) => { if (top - ground(x, z) > 0.4) out.push([x, z, top, r]); };
  for (let s = POSTS.s + 0.4; s < climb.long - 3.2; s += 2.9) {
    const [x, z, dx, dz] = pointOf(climb, s);
    for (const t of [-HALF_CLIMB + 0.1, HALF_CLIMB - 0.1]) leg(x - dz * t, z + dx * t, climbTop(s) - 0.26, 0.09);
  }
  for (const u of [0.16, PLATFORM.long / 2, PLATFORM.long - 0.16]) for (const t of [-1, 1]) leg(...onRun(u, t * (PLATFORM.half - 0.16)), PLATFORM.y - 0.28, 0.12);
  for (let u = PLATFORM.long + 2.4; u < LIP; u += 2.6) for (const t of [-1, 1]) leg(...onRun(u, t * (HALF_RUN - 0.1)), runTop(u) - 0.28, 0.1);
  for (const t of [-1, 1]) leg(...onRun(LIP - 0.2, t * (HALF_RUN - 0.1)), runTop(LIP - 0.2) - 0.28, 0.11);
  return out;
}

const square = (x, z, r) => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];

/**
 * What of it stands in the way: blocks as the village's own (material, name, underside and top, outline). The planks' tops
 * lie a little under what one stands on: `raisedAt` is the floor, these are its body, for heads, shots and cars. `base`: the
 * flat ground's height; `ground(x, z)`: the relief over it. `rail`: with its rails, which stop walkers and no shot.
 */
export function rampBlocks(base, ground, rail = true) {
  const { climb } = shape();
  const out = [];
  const block = (n, y0, y1, ring) => out.push({ m: 'old_wood', n, y0: base + y0, y1: base + y1, p: [ring] });
  const strip = (at, a, b, half, top) => {
    const [p, q] = [at(a), at(b)];
    // A bike's box is 1.85 m long and its bottom 20 cm over its wheels: wherever it stands over this piece, that clears it.
    let y = Math.min(top(a), top(b)) - 0.05;
    for (let v = a - 1; v <= b + 1; v += 0.1) y = Math.min(y, top(v) + 0.12);
    if (y - 0.2 - Math.max(ground(p[0], p[1]), ground(q[0], q[1])) < -0.1) return; // lies on the ground: nothing under it
    const side = ([x, z, dx, dz], t) => [x - dz * t, z + dx * t];
    block('ramp', y - 0.2, y, [side(p, -half), side(p, half), side(q, half), side(q, -half)]);
  };
  for (let s = 3; s < climb.long - 1; s += 1) strip((v) => pointOf(climb, v), s, s + 1, HALF_CLIMB, climbTop);
  const run = (u) => [...onRun(u), RUN.dx, RUN.dz];
  strip(run, 0, PLATFORM.long - 1, PLATFORM.half, runTop);
  strip(run, PLATFORM.long - 1, PLATFORM.long, PLATFORM.half, runTop);
  for (let u = PLATFORM.long; u < LIP - 0.01; u += 0.8) strip(run, u, Math.min(LIP, u + 0.8), HALF_RUN, runTop);
  for (const [x, z, top, r] of legs(ground)) block('ramp', ground(x, z) - 0.2, top, square(x, z, r));
  const foot = pointOf(climb, POSTS.s);
  for (const t of [-POSTS.t, POSTS.t]) {
    const [x, z] = [foot[0] - foot[3] * t, foot[1] + foot[2] * t];
    block('ramppost', ground(x, z) - 0.2, climbTop(POSTS.s) + POSTS.h, square(x, z, POSTS.r));
  }
  // The landing's walls of logs: its front and its two sides, a metre at a time down to a step's height.
  const thick = 0.24;
  const wall = (a, b, t0, t1) => {
    const ring = [onRun(a, t0), onRun(a, t1), onRun(b, t1), onRun(b, t0)];
    const low = Math.min(...ring.map(([x, z]) => ground(x, z)));
    const start = LIP + LANDING.at;
    const top = Math.min(landTop(Math.max(0, a - start)), landTop(Math.max(0, b - start)));
    if (top > 0.3) block('ramp', low - 0.2, low + top - 0.04, ring);
  };
  const start = LIP + LANDING.at;
  wall(start - thick, start, -LANDING.half - thick, LANDING.half + thick);
  for (let u = start; u < LAND_TO - 1; u += 1) for (const side of [-1, 1]) wall(u, u + 1, side * LANDING.half, side * (LANDING.half + thick));
  if (rail) {
    for (const row of rails()) {
      for (let i = 1; i < row.length; i++) {
        const [[ax, az, ay], [bx, bz, by]] = [row[i - 1], row[i]];
        const d = Math.hypot(bx - ax, bz - az) || 1;
        const [nx, nz] = [(-(bz - az) / d) * 0.03, ((bx - ax) / d) * 0.03];
        block('ramprail', Math.min(ay, by) + 0.1, Math.min(ay, by) + 1, [[ax - nx, az - nz], [ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz]]);
      }
    }
  }
  return out;
}

/** How far a bike's middle keeps from an edge with a rail or a kerb (m): its bars and the rider's elbow. */
const ELBOW = 0.42;

/**
 * Where the rails lead a bike on it: { x, z, yaw } is where it may be and `way` the heading it is turned to (NaN: none), or
 * null: not on it, or free of its edges. `y`: the bike's height over the flat ground. On the run it is led to the middle, a
 * little every `dt` s, and straight down, so that the jump goes where the landing is.
 */
export function guided(x, z, y, yaw, dt) {
  const on = raisedAt(x, z);
  if (!on || y < on.y - 0.6 || y > on.y + 1.6) return null;
  if (on.part === 'climb' && on.s < POSTS.s - 1.4) return null; // the start's deck: on and off it as one likes
  const heading = Math.atan2(-on.dx, -on.dz);
  const ahead = Math.cos(yaw - heading) >= 0;
  const way = ahead ? heading : heading + Math.PI;
  if (on.part === 'platform') {
    const [u, t] = [on.s, on.t];
    // Free on it, but for its rails: none where the run goes down and none where the boardwalk comes in.
    const v = Math.max(ELBOW, u);
    let side = Math.max(-PLATFORM.half + ELBOW, Math.min(PLATFORM.half - ELBOW, t));
    let walk = false;
    near(shape().grid, x, z, (_, s, off) => { walk ||= Math.abs(off) <= HALF_CLIMB - ELBOW; });
    if (walk) return null;
    if (u > PLATFORM.long - 0.7) side = Math.max(-HALF_RUN + ELBOW, Math.min(HALF_RUN - ELBOW, side));
    if (v === u && side === t) return null;
    const [px, pz] = onRun(v, side);
    return { x: px, z: pz, way: NaN, run: false };
  }
  // (through the two posts at its foot straight down the middle)
  const room = Math.min(on.half - ELBOW, on.part === 'climb' ? 0.12 + 0.25 * Math.max(0, Math.abs(on.s - POSTS.s) - 1.2) : Infinity);
  const run = on.part === 'run';
  const t = Math.max(-room, Math.min(room, on.t)) * (run ? Math.exp(-1.6 * dt) : 1);
  if (!run && t === on.t) return null;
  return { x: x + on.dz * (on.t - t), z: z - on.dx * (on.t - t), way, run };
}
