// The jumping course for horses (Yoshi, 26 Dec 2026: "And a jumping course for horses"): its places and rules in plain
// numbers, without the page or a socket. The page uses them for how a jump feels (when the horse takes off, how high it
// goes: takeOff), the server for what counts (server/jumping.mjs: stepRound, from its own positions). shared/jumping.json
// has the ring and its fences.
//
// A round: ask for it at the gate (small or big), ride over the start line, jump the fences in their order between the
// flags (red on your right, white on your left), and past the last one it is done. 4 points a fence with a pole down, 4 a
// stop or a run-out, 1 for each second begun over the time allowed; the fewest points win, then the quickest time.

/** How high its hooves are over the ground at the top of a jump, more than the horse's body rose (m): the knees are up. */
export const LEGS = 0.36;
/** A hoof this much under a pole's top, or less, makes it rock; more, and it falls (m). */
export const ROCK = 0.09;
/** From the middle of a fence to its flags (m): the poles are 3.5 m long. */
export const FLAG = 2.1;
/** A horse in the ring: a canter with the forward key, quicker with the gallop's (m/s); no breath goes on it. */
export const CANTER = 6.6;
export const QUICK = 8;
/** The start line is this far before the first fence, the finish as far past the last (m): two strides. */
export const LINE = 7.3;
/**
 * The time allowed (s), small and big: a tidy canter takes 59, a quick one 51, a stop costs about 10. A round is over after
 * MAX_S whatever happens, and must start within WAIT_S.
 */
export const ALLOWED = [75, 68];
export const MAX_S = 240;
export const WAIT_S = 90;
export const POLE_POINTS = 4;
export const STOP_POINTS = 4;
/** How quick a whole round may be on average (m/s): the ring's quickest canter and a little for lag; and the least it can take (s). */
export const TOP = 8.7;
const FLOOR_S = 40;
/** A horse in the air longer than this, or further, is no jump (s, m): the pole falls. The page's longest: 1 s and 8 m. */
export const AIR_S = 1.3;
export const AIR_M = 9.5;
/** The fall of a jump (m/s2), a little quicker than the world's: a horse pushes off and comes down on its legs. */
export const FALL = 12;
/** Points and a time in one whole number that sorts as the boards do: fewest points, then the time (ms). */
const PACK = 1_000_000;
const EPS = 1e-9;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** The course in the world from its JSON: each fence's front pole's middle, its way (dx, dz) and what is on its right (rx, rz). */
export function makeCourse(data) {
  const { x, z, way, half } = data.ring;
  const c = Math.cos(way), s = Math.sin(way);
  const toWorld = (u, v) => [x + c * u - s * v, z + s * u + c * v];
  const toRing = (px, pz) => [(px - x) * c + (pz - z) * s, -(px - x) * s + (pz - z) * c];
  const fences = data.fences.map((f, i) => {
    const [fx, fz] = toWorld(f.at[0], f.at[1]), a = way + f.way, dx = Math.cos(a), dz = Math.sin(a);
    const first = data.fences.findIndex((g) => g.no === f.no);
    return { i, no: f.no, first, kind: f.kind, high: f.high, deep: f.deep, x: fx, z: fz, dx, dz, rx: -dz, rz: dx, yaw: Math.atan2(dx, dz) };
  });
  const last = fences[fences.length - 1], one = fences[0];
  const start = { x: one.x - one.dx * LINE, z: one.z - one.dz * LINE };
  const end = { x: last.x + last.dx * LINE, z: last.z + last.dz * LINE };
  // The shortest it can be: straight from fence to fence.
  let short = 0, at = start;
  for (const q of [...fences, end]) (short += Math.hypot(q.x - at.x, q.z - at.z)), (at = q);
  const [gx, gz] = toWorld(data.gate.at[0], data.gate.at[1]);
  return {
    id: data.id, rev: data.rev, fences, start, end, short, floorMs: Math.round(Math.max(FLOOR_S, short / TOP) * 1000), toWorld, toRing,
    ring: { x, z, way, half: [half[0], half[1]] }, gate: { x: gx, z: gz, half: data.gate.half, dx: c, dz: s },
    /** Whether a place is in the ring, or within `more` m of it. */
    inRing: (px, pz, more = 0) => {
      const [u, v] = toRing(px, pz);
      return Math.abs(u) <= half[0] + more && Math.abs(v) <= half[1] + more;
    },
  };
}

/** Where a place is from a fence: how far past its front pole (`along`, m, before it negative), and how far to its right (`side`). */
export function fromFence(f, x, z) {
  const px = x - f.x, pz = z - f.z;
  return { along: px * f.dx + pz * f.dz, side: px * f.rx + pz * f.rz };
}

/** The key a size's best round is kept under on the boards ('jumps0@1': small, 'jumps1@1': big). */
export const scoreKey = (course, size) => `${course.id}${size}@${course.rev}`;
export const packScore = (points, ms) => Math.min(999, Math.max(0, Math.round(points))) * PACK + Math.min(PACK - 1, Math.max(0, Math.round(ms)));
export const readScore = (v) => ({ points: Math.floor(v / PACK), ms: v % PACK });

/** The points for the time: 1 for each second begun over what is allowed. */
export const timePoints = (size, ms) => Math.max(0, Math.ceil(ms / 1000 - ALLOWED[size] - EPS));

// ------------------------------------------------------------------ the jump (the page, and the tests' riders)

/**
 * The jump that fits a fence at speed `v` (m/s): `off`: how far before its front pole the horse takes off (m, its middle),
 * `rise`: how high its body goes, `time`: how long it is in the air. `how`: 'clean'; 'touch' and 'fall' are a jump from
 * `from` m before the pole that comes that much too low over it.
 */
export function takeOff(high, deep, v, how = 'clean', from = 0) {
  const need = high - LEGS;
  if (how === 'clean') {
    const over = Math.max(0.3, need + 0.1);
    let rise = Math.max(0.42, over), time = 0, long = 0;
    for (let k = 0; k < 6; k++) {
      time = Math.sqrt((8 * rise) / FALL);
      long = v * time;
      const f = Math.max(0.12, 0.5 - deep / 2 / long); // where in the jump it is over the front pole, and the back one as far from its end
      rise = Math.min(1.45, Math.max(0.42, over / (4 * f * (1 - f))));
    }
    time = Math.sqrt((8 * rise) / FALL);
    return { off: (v * time) / 2 - deep / 2, rise, time };
  }
  const h = Math.max(0.03, need - (how === 'touch' ? ROCK / 2 : ROCK + 0.06));
  const speed = Math.max(...[from, from + deep].map((d) => h / (d / v) + (FALL * (d / v)) / 2)); // up at the start, so that it is that high over both poles
  const up = Math.min(speed, Math.sqrt(2 * FALL * 1.45));
  return { off: from, rise: (up * up) / (2 * FALL), time: (2 * up) / FALL };
}

/** How high the body is `t` seconds into a jump. */
export const riseAt = (jump, t) => (t <= 0 || t >= jump.time ? 0 : (4 * jump.rise * t * (jump.time - t)) / (jump.time * jump.time));

/** A key this long before the take-off is right (s), and this long still heard, for a less tidy jump. */
export const RIGHT_S = 0.6;
export const HEARD_S = 1.25;
/** The latest a horse can still take off before a pole at `v` (m). */
export const latest = (v) => Math.max(1.25, 0.21 * v);

/**
 * How well a key pressed `s` seconds before the take-off was timed: 1 right, down to 0 for the earliest heard; a late one
 * (s < 0) is below 0. Null: too early to be about this fence.
 */
export function timing(s) {
  if (s > HEARD_S) return null;
  if (s > RIGHT_S) return 1 - (s - RIGHT_S) / (HEARD_S - RIGHT_S);
  return s >= 0 ? 1 : Math.max(-1, s / 0.2);
}

// ------------------------------------------------------------------ what counts (the server; the page playing alone)

/**
 * A step of a horse from `a` to `b` ({ x, z, jump }) over fence `f` at `size`: null when it doesn't come over it between
 * the flags, else { back: it came from behind, poles: [{ back, low }] } with how far its hooves were over each pole the
 * step crosses (m, under it negative). `flags`: { side } where the step passes its line outside the flags.
 */
export function stepOver(f, size, a, b) {
  const p = fromFence(f, a.x, a.z), q = fromFence(f, b.x, b.z);
  const deep = f.deep[size], poles = [];
  let side = null;
  for (const [at, back] of deep > 0 ? [[0, false], [deep, true]] : [[0, false]]) {
    if (p.along < at === q.along < at) continue;
    const k = (at - p.along) / (q.along - p.along), s = p.side + (q.side - p.side) * k;
    if (Math.abs(s) > FLAG) {
      if (!back) side = s;
      continue;
    }
    poles.push({ back, low: a.jump + (b.jump - a.jump) * k + LEGS - f.high[size] });
  }
  if (!poles.length) return side === null ? null : { back: q.along < p.along, poles, side };
  return { back: q.along < p.along, poles, side: null };
}

/** The poles' names, as the page and the messages have them: '2f' the third fence's front pole, '2b' its back one. */
export const poleId = (i, back) => `${i}${back ? 'b' : 'f'}`;

/** A horse's time in the air, step by step: { s, m } while it is up, null on the ground. */
export function stepAir(air, a, b, secs) {
  if (b.jump <= 0.05 && a.jump <= 0.05) return null;
  return { s: (air?.s ?? 0) + secs, m: (air?.m ?? 0) + Math.hypot(b.x - a.x, b.z - a.z) };
}
export const tooLong = (air) => !!air && (air.s > AIR_S || air.m > AIR_M);

/** A round asked for at the gate: small (0) or big (1), `now` in ms. */
export const newRound = (size, now) => ({ size, asked: now, t0: null, next: 0, points: 0, stops: 0, down: new Set(), near: -1, air: null, path: 0 });

/**
 * One step of a round (it changes `r`): the horse from `a` to `b` ({ x, z, jump, speed, yaw }) in `secs`, at `now` (ms).
 * What happened, in order: { type: 'start' }, { type: 'over', i, touch }, { type: 'pole', i, back } (points once a
 * fence), { type: 'stop', i, out } (`out`: it ran past beside it; two fences or three under one number begin again at the
 * first), { type: 'end', ms, points, time, clear }, { type: 'off', why } ('left' the ring, 'late': too long).
 */
export function stepRound(course, r, a, b, secs, now) {
  const ev = [], F = course.fences;
  const off = (why) => (ev.push({ type: 'off', why }), ev);
  if (!course.inRing(b.x, b.z, r.t0 === null ? 25 : 3)) return off('left');
  if (r.t0 === null ? now - r.asked > WAIT_S * 1000 : now - r.t0 > MAX_S * 1000) return off('late');
  r.air = stepAir(r.air, a, b, secs);
  if (r.t0 === null) {
    const p = fromFence(F[0], a.x, a.z), q = fromFence(F[0], b.x, b.z);
    if (p.along < -LINE && q.along >= -LINE && q.along < 0 && Math.abs(q.side) < 5) {
      r.t0 = now;
      ev.push({ type: 'start' });
    } else return ev; // before the start line nothing counts
  } else r.path += Math.hypot(b.x - a.x, b.z - a.z);
  // Any pole of yours that falls counts, whichever fence and way: nothing is knocked down beforehand for free.
  for (const f of F) {
    const o = stepOver(f, r.size, a, b);
    if (!o) continue;
    let touch = false;
    for (const { back, low } of o.poles) {
      const id = poleId(f.i, back);
      if (r.down.has(id)) continue;
      if (low >= -ROCK && !tooLong(r.air)) {
        touch ||= low < 0;
        continue;
      }
      if (!r.down.has(poleId(f.i, !back))) r.points += POLE_POINTS;
      r.down.add(id);
      ev.push({ type: 'pole', i: f.i, back });
    }
    if (f.i !== r.next || o.back) continue;
    if (o.poles.some((p) => !p.back)) {
      ev.push({ type: 'over', i: f.i, touch });
      r.next++;
      r.near = -1;
      break; // the next fence is a stride away at the least
    } else if (o.side !== null && r.near === f.i && Math.abs(o.side) < 7) stop(r, F, f, true, ev);
  }
  if (r.next < F.length) {
    const f = F[r.next], q = fromFence(f, b.x, b.z), at = Math.cos(b.yaw - f.yaw);
    if (r.near !== f.i && q.along < -3.5 && q.along > -9 && Math.abs(q.side) < 3 && at > 0.7 && b.speed > 2) r.near = f.i; // on its way to it
    else if (r.near === f.i && q.along > -4.5 && q.along < 0 && b.speed < 0.5) stop(r, F, f, false, ev);
  } else {
    const l = F[F.length - 1];
    if (fromFence(l, b.x, b.z).along >= LINE) {
      const ms = Math.round(now - r.t0), time = timePoints(r.size, ms);
      ev.push({ type: 'end', ms, points: r.points + time, time, clear: r.points + time === 0 });
    }
  }
  return ev;
}

function stop(r, F, f, out, ev) {
  r.points += STOP_POINTS;
  r.stops++;
  r.near = -1;
  if (f.first !== f.i) {
    // Between two fences of one number there is no room to start again: from its first, with the poles back up.
    for (let i = f.first; i <= f.i; i++) for (const back of [false, true]) r.down.delete(poleId(i, back));
    r.next = f.first;
  }
  ev.push({ type: 'stop', i: f.i, out, next: r.next });
}

/** Whether a finished round's pace can be a horse's in this ring (server/jumping.mjs: no board otherwise). */
export const honest = (course, r, ms) => fin(ms) && ms >= course.floorMs && r.path / (ms / 1000) <= TOP;
