// A page's word that its shot hit someone is a claim, and the server weighs it before anything is hurt (a code review,
// Dec 2026: a changed page could hit any armed player within 120 m through walls, as headshots, 43 % faster than the gun
// fires). As the big shooters do it (the server rewinds the others by the shooter's lag and checks the shot against the
// world it knows, and against where the shooter looked), lenient enough that a fair shot is never refused:
//
// - LINE OF SIGHT: from the shooter's eyes (where the server has them, now or in the last moments) to the target's head,
//   chest or legs, or SIDE m either side of the chest (where the server had them over the shooter's round trip and the
//   time the others are drawn behind), against the walls as a page has them (server/sightWorld.mjs: the café and the
//   walk-in homes opened): the blocks a bullet can't pass. Glass, frames, hedges, fences, poles,
//   roofs and floors don't count (a pane may be broken, a rifle goes through a hedge), nor do low walls under 0.8 m.
//   Any one point seen at any one moment is enough. Doors and cars are not in it: they stop no claim.
// - AIM: one of the shooter's last few looks (their states' yaw and pitch, and the latest one carried on at the pace it
//   turned) points at the target, within its size and AIM_SLACK.
// - RANGE: within the gun's reach (REACH; the laser's beam its own), and Game.hit's MAX_HIT_RANGE as before.
// - RATE: one clock for all of a player's hits on players and vehicles (and one for zombies), a token bucket kept as the
//   time the next shot is due (GCRA): each shot moves it on by RATE of the gun's delay, and it may run BURST_MS ahead of
//   now, for messages that arrive bunched. The shotgun's pellets of one shot on two targets are one shot (SAME_SHOT_MS).
// - HEADSHOTS: believed only when the head was in sight and the aim near it; else the pellets count on the body.
//
// A claim whose aim or sight fails before the shooter's next state came is held until that state (it was sent just
// after the shot, and shows where they looked when they fired: a flick, a peek round a corner), then judged once more.
// A refused claim is not counted, nothing else: no kick, nothing told. Every verdict is counted for Prometheus
// (server/metrics.mjs hitCheck) so false refusals show in production.
//
// The server's own shooters (Steal the flag's guards, the officers) aim by the server's sight already: their hits pass
// only the clock here.

/** Fraction of a gun's delay that one shot moves the clock on: the steady pace allowed is a tenth over the gun's. */
export const RATE = 0.9;
/** ms the clock may run ahead of now: a few shots' messages delayed and then arriving together. */
export const BURST_MS = 250;
/** ms: a multi-pellet gun's hits arriving this close together, pellets within one shot's, are one shot. */
export const SAME_SHOT_MS = 60;
/** m: each gun's reach for a hit (the laser's beam has its own range in shared/weapons.json); else the server's cap. */
export const REACH = { shotgun: 80 };
/** m of slack on a reach: positions lag, the target's chest against its middle. */
const REACH_SLACK = 0;
/** Radians the aim may be off a target's size. */
export const AIM_SLACK = 0.35;
/** Radians the aim may be off the head's size for a headshot to be believed. */
const HEAD_SLACK = 0.1;
/** m either side of the body's middle line at the chest: two more points a shot may meet (a shoulder) */
const SIDE = 0.2;
/** ms of the shooter's own past looked at (their latest state may be from just before the shot) */
const SHOOTER_MS = 350;
/** ms the others are drawn behind their last state on a page (shared/wire.mjs interpolation) and network jitter */
const DRAWN_MS = 350;
/** ms of round trip taken at most, and when none is measured yet */
const RTT_MAX = 600;
const RTT_NONE = 200;
/** ms more for the sniper rifle's bullet, which flies (380 m/s, src/weapon.ts) and is told on landing */
const FLIGHT_MS = 600;
/** ms a held claim waits for the shooter's next state at most */
export const HOLD_MS = 350;
/** Held claims per shooter at most (more are refused as they come) */
const HOLD_MAX = 8;
/** States kept per player (about 1.6 s at 20 a second) */
const TRAIL = 32;
const F = 8; // fields per state kept: t, x, y, z, yaw, pitch, crouched, seated

// ------------------------------------------------------------------------------------------------- the world's walls

/** Surfaces a bullet passes on some page, or that are no wall: glass, frames, cover, roofs, floors, poles. */
const SEE_THROUGH = new Set(['glass', 'alu', 'alu_out', 'alu_in', 'old_frame', 'fence', 'hedge', 'nb_hedge', 'pole', 'claustra',
  'roof', 'nb_roof', 'ceiling', 'old_ceiling', 'terrace', 'oak', 'walnut']);
/** m: a block lower than this is no wall for a shot (head and chest go over it). */
const LOW = 0.8;
/** m of the grid's squares */
const CELL = 6;
/** m at each end of a sight line where a wall doesn't count (an eye by a wall, a target leaning on one) */
const END_SLACK = 0.35;

/** Whether block `p` (the house data's prisms) stops a shot. */
export const opaque = (p) => !SEE_THROUGH.has(p.m) && p.glass === undefined && p.y1 - p.y0 >= LOW;

/**
 * The walls of `prisms` (the house data's blocks, as makeSolids takes them; `height(x, z)` the relief a draped block
 * follows) for one question: whether the straight line from a to b passes through none (`clear`). The blocks sit in
 * CELL-metre squares, and a line looks only at the squares it crosses.
 */
export function makeSight(prisms, height) {
  const walls = [];
  for (const p of prisms) {
    if (!opaque(p)) continue;
    const ring = p.p?.[0];
    if (!ring || ring.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const lift = p.d ? height((minX + maxX) / 2, (minZ + maxZ) / 2) : 0;
    const edges = [];
    for (const r of p.p) for (let a = 0, b = r.length - 1; a < r.length; b = a++) edges.push(r[b][0], r[b][1], r[a][0], r[a][1]);
    walls.push({ y0: p.y0 + lift, y1: p.y1 + lift, minX, maxX, minZ, maxZ, edges: Float64Array.from(edges) });
  }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const w of walls) {
    x0 = Math.min(x0, w.minX);
    z0 = Math.min(z0, w.minZ);
    x1 = Math.max(x1, w.maxX);
    z1 = Math.max(z1, w.maxZ);
  }
  if (!walls.length) [x0, z0, x1, z1] = [0, 0, 1, 1];
  const nx = Math.floor((x1 - x0) / CELL) + 1;
  const nz = Math.floor((z1 - z0) / CELL) + 1;
  const cells = new Array(nx * nz).fill(null);
  walls.forEach((w, n) => {
    for (let i = Math.floor((w.minX - x0) / CELL); i <= Math.floor((w.maxX - x0) / CELL); i++) {
      for (let j = Math.floor((w.minZ - z0) / CELL); j <= Math.floor((w.maxZ - z0) / CELL); j++) (cells[i * nz + j] ??= []).push(n);
    }
  });
  const stamp = new Uint32Array(walls.length);
  let query = 0;

  /** Whether wall `w` stands across the line from a to b (between ends tA and tB of it), at its height there. */
  const across = (w, ax, ay, az, dx, dy, dz, tA, tB) => {
    const e = w.edges;
    for (let k = 0; k < e.length; k += 4) {
      const ex = e[k + 2] - e[k], ez = e[k + 3] - e[k + 1];
      const den = dx * ez - dz * ex;
      if (den === 0) continue; // parallel
      const qx = e[k] - ax, qz = e[k + 1] - az;
      const t = (qx * ez - qz * ex) / den;
      if (t <= tA || t >= tB) continue;
      const u = (qx * dz - qz * dx) / den;
      if (u < 0 || u > 1) continue;
      const y = ay + dy * t;
      if (y > w.y0 && y < w.y1) return true;
    }
    return false;
  };

  return {
    walls: walls.length,
    /** Whether the line from (ax, ay, az) to (bx, by, bz) is clear of every wall (END_SLACK at each end aside). */
    clear(ax, ay, az, bx, by, bz) {
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len <= 2 * END_SLACK) return true;
      const tA = END_SLACK / len, tB = 1 - END_SLACK / len;
      const ylo = Math.min(ay, by), yhi = Math.max(ay, by);
      const sminX = Math.min(ax, bx), smaxX = Math.max(ax, bx), sminZ = Math.min(az, bz), smaxZ = Math.max(az, bz);
      if (++query === 0xffffffff) {
        stamp.fill(0);
        query = 1;
      }
      // The squares the line crosses (a grid walk).
      let i = Math.floor((ax - x0) / CELL), j = Math.floor((az - z0) / CELL);
      const iEnd = Math.floor((bx - x0) / CELL), jEnd = Math.floor((bz - z0) / CELL);
      const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
      const tdx = dx !== 0 ? Math.abs(CELL / dx) : Infinity;
      const tdz = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
      let tx = dx !== 0 ? ((dx > 0 ? (i + 1) * CELL : i * CELL) + x0 - ax) / dx : Infinity;
      let tz = dz !== 0 ? ((dz > 0 ? (j + 1) * CELL : j * CELL) + z0 - az) / dz : Infinity;
      // As many squares as lie between its ends, also from far outside the grid (the Christmas market's is two squares).
      for (let steps = Math.min(4000, Math.abs(iEnd - i) + Math.abs(jEnd - j)) + 4; steps > 0; steps--) {
        if (i >= 0 && j >= 0 && i < nx && j < nz) {
          const list = cells[i * nz + j];
          if (list) {
            for (const n of list) {
              if (stamp[n] === query) continue;
              stamp[n] = query;
              const w = walls[n];
              if (w.maxX < sminX || w.minX > smaxX || w.maxZ < sminZ || w.minZ > smaxZ || w.y1 <= ylo || w.y0 >= yhi) continue;
              if (across(w, ax, ay, az, dx, dy, dz, tA, tB)) return false;
            }
          }
        }
        if (i === iEnd && j === jEnd) break;
        if (tx < tz) {
          if (tx > 1) break;
          tx += tdx;
          i += si;
        } else {
          if (tz > 1) break;
          tz += tdz;
          j += sj;
        }
      }
      return true;
    },
  };
}

// ------------------------------------------------------------------------------------------------- the clock

/**
 * Whether `p` may land a hit of gun `w` (`spec`, shared/weapons.json) with `pellets` pellets now, on clock `key`
 * ('nextHit': players and vehicles; 'nextZombie': zombies). With `charge`, it counts: the clock moves on (or the
 * pellets come off the shot it is part of). Nothing changes on a refusal.
 */
export function fireClock(p, key, spec, w, pellets, now, charge = true) {
  const shots = (p.hitShots ??= {});
  const shot = shots[key];
  if (spec.pellets > 1 && shot && shot.w === w && now - shot.at <= SAME_SHOT_MS && pellets <= shot.left) {
    if (charge) shot.left -= pellets;
    return true; // the same shot's pellets on another target
  }
  const due = Number(p[key]) || 0;
  if (due - now > BURST_MS) return false;
  if (charge) {
    p[key] = Math.max(due, now) + spec.delay * 1000 * RATE;
    shots[key] = { w, at: now, left: spec.pellets - pellets };
  }
  return true;
}

// ------------------------------------------------------------------------------------------------- the past

/** Keep where `p` is now (its state) at time `now`: a state message, or the tick for those moved by the server. */
export function note(p, now) {
  const s = p.state;
  if (!s) return;
  const tr = (p.trail ??= { buf: new Float64Array(TRAIL * F), n: 0 });
  const last = tr.n ? ((tr.n - 1) % TRAIL) * F : -1;
  // Several states within a few ms: the newest stands for them.
  const o = last >= 0 && now - tr.buf[last] < 25 ? last : (tr.n++ % TRAIL) * F;
  const b = tr.buf;
  b[o] = now;
  b[o + 1] = s.x;
  b[o + 2] = s.y;
  b[o + 3] = s.z;
  b[o + 4] = Number(s.yaw) || 0;
  b[o + 5] = Number(s.pitch) || 0;
  b[o + 6] = s.c ? 1 : 0;
  b[o + 7] = s.d ? 1 : 0;
}

/** When `p`'s trail was last added to (0: never). */
export const notedAt = (p) => (p.trail?.n ? p.trail.buf[((p.trail.n - 1) % TRAIL) * F] : 0);

/**
 * `p`'s kept states from `from` on, newest first, its state now ahead of them, at most `max` of them spread over the
 * span: [x, y, z, yaw, pitch, crouched, seated] each.
 */
function past(p, from, max) {
  const s = p.state;
  const out = [[s.x, s.y, s.z, Number(s.yaw) || 0, Number(s.pitch) || 0, s.c ? 1 : 0, s.d ? 1 : 0]];
  const tr = p.trail;
  if (!tr) return out;
  const all = [];
  for (let k = 1; k <= Math.min(tr.n, TRAIL); k++) {
    const o = ((tr.n - k) % TRAIL) * F;
    if (tr.buf[o] < from) break;
    all.push(o);
  }
  const step = all.length > max - 1 ? all.length / (max - 1) : 1;
  for (let f = 0; f < all.length && out.length < max; f += step) {
    const o = all[Math.floor(f)];
    const b = tr.buf;
    out.push([b[o + 1], b[o + 2], b[o + 3], b[o + 4], b[o + 5], b[o + 6], b[o + 7]]);
  }
  return out;
}

/** The latest look carried on at the pace it last turned, `ms` on (a flick between two states), or null. */
function carried(p, ms) {
  const tr = p.trail;
  if (!tr || tr.n < 2) return null;
  const a = ((tr.n - 1) % TRAIL) * F, b = ((tr.n - 2) % TRAIL) * F;
  const dt = tr.buf[a] - tr.buf[b];
  if (dt <= 0 || dt > 400) return null;
  let dyaw = tr.buf[a + 4] - tr.buf[b + 4];
  dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
  const k = ms / dt;
  const s = p.state;
  return [s.x, s.y, s.z, (Number(s.yaw) || 0) + dyaw * k, Math.max(-1.6, Math.min(1.6, (Number(s.pitch) || 0) + (tr.buf[a + 5] - tr.buf[b + 5]) * k)), s.c ? 1 : 0, 0];
}

/** ms a shooter is carried on for a vehicle's claim, and m/s at most (a sprint; faster is a trip or a ride) */
const AHEAD_MS = 150;
const AHEAD_FASTEST = 9;

/** Where the shooter stands `ms` on at the pace of their last two states, or null (standing, or no two states near each other). */
function ahead(p, ms) {
  const tr = p.trail;
  if (!tr || tr.n < 2) return null;
  const a = ((tr.n - 1) % TRAIL) * F, b = ((tr.n - 2) % TRAIL) * F;
  const dt = tr.buf[a] - tr.buf[b];
  if (dt <= 0 || dt > 400) return null;
  const dx = tr.buf[a + 1] - tr.buf[b + 1], dz = tr.buf[a + 3] - tr.buf[b + 3];
  const pace = (Math.hypot(dx, dz) / dt) * 1000;
  if (pace < 0.2 || pace > AHEAD_FASTEST) return null;
  const s = p.state;
  return [s.x + (dx * ms) / dt, s.y, s.z + (dz * ms) / dt, 0, 0, s.c ? 1 : 0, 0];
}

/** Eye height over a state's feet. */
const eyeOf = (q) => (q[5] ? 1.15 : 1.6);
/** A player's points a shot may meet, over their feet: head, chest, legs (crouched or seated lower). */
const HEAD = 0, CHEST = 1;
const pointsOf = (q) => (q[6] ? [1.25, 0.9, 0.55] : q[5] ? [1.2, 0.9, 0.36] : [1.66, 1.25, 0.5]);

/** Whether a look (yaw, pitch) from the eye at e points at (x, y, z) within `size` m of it and `slack` radians. */
function aims(e, yaw, pitch, x, y, z, size, slack) {
  const vx = x - e[0], vy = y - e[1], vz = z - e[2];
  const d = Math.hypot(vx, vy, vz);
  if (d <= size) return true;
  const cp = Math.cos(pitch);
  const dot = (-Math.sin(yaw) * cp * vx + Math.sin(pitch) * vy - Math.cos(yaw) * cp * vz) / d;
  return Math.acos(Math.max(-1, Math.min(1, dot))) <= Math.asin(Math.min(1, size / d)) + slack;
}

// ------------------------------------------------------------------------------------------------- the verdicts

/** A held claim's answer: wait for the shooter's next state. */
export const WAIT = 'wait';

export class HitCheck {
  /**
   * `sight`: makeSight of the world's blocks; `maxRange`: Game's MAX_HIT_RANGE; `count(on, result)`: the metric
   * (server/metrics.mjs hitCheck).
   */
  constructor({ sight, maxRange, count = () => {} }) {
    this.sight = sight;
    this.maxRange = maxRange;
    this.count = count;
  }

  /** m: gun `w`'s reach for a hit. */
  reach(w, spec) {
    return Math.min(this.maxRange, REACH[w] ?? spec?.beam?.range ?? this.maxRange) + REACH_SLACK;
  }

  /**
   * A page's claim that `shooter`'s shot of gun `w` (`spec`) hit `target`, sent at `at` (ms, the server's clock when it
   * came). { ok, head } (head: a headshot is believed), { ok: false, why } ('range', 'aim', 'wall'), or WAIT when
   * `mayWait` and the shooter's next state could still show the shot was fair.
   */
  player(shooter, target, w, spec, head, at, now, mayWait) {
    const sniper = w === 'sniper';
    const rtt = Math.min(RTT_MAX, Number.isFinite(shooter.rttAvg) ? shooter.rttAvg : RTT_NONE);
    const back = rtt + DRAWN_MS + (sniper ? FLIGHT_MS : 0);
    const eyes = past(shooter, at - SHOOTER_MS - (sniper ? FLIGHT_MS : 0), 4);
    const turn = carried(shooter, 120);
    const looks = past(shooter, at - SHOOTER_MS - (sniper ? FLIGHT_MS : 0), 12);
    if (turn) looks.push(turn);
    const them = past(target, at - back, 7);
    const reach = this.reach(w, spec);
    // In reach: from some eye to some place of theirs.
    let near = false;
    for (const e of eyes) {
      for (const q of them) if (Math.hypot(q[0] - e[0], q[1] + 1.2 - e[1] - eyeOf(e), q[2] - e[2]) <= reach) near = true;
    }
    if (!near) return { ok: false, why: 'range' };
    // Aimed at: one look at some place of theirs (the body, then the head).
    let aimed = false, headAim = false;
    for (const l of looks) {
      const e = [l[0], l[1] + eyeOf(l), l[2]];
      for (const q of them) {
        const pts = pointsOf(q);
        if (!aimed && aims(e, l[3], l[4], q[0], q[1] + pts[CHEST], q[2], 0.9, AIM_SLACK)) aimed = true;
        if (head && !headAim && aims(e, l[3], l[4], q[0], q[1] + pts[HEAD], q[2], 0.3, HEAD_SLACK)) headAim = true;
        if (aimed && (headAim || !head)) break;
      }
      if (aimed && (headAim || !head)) break;
    }
    if (!aimed) return mayWait ? WAIT : { ok: false, why: 'aim' };
    // In sight: some point of theirs from some eye. The head's own sight for a headshot.
    let seen = false, headSeen = false;
    for (const e of eyes) {
      const ex = e[0], ey = e[1] + eyeOf(e), ez = e[2];
      for (const q of them) {
        const pts = pointsOf(q);
        for (let k = 0; k < pts.length; k++) {
          if (seen && (k !== HEAD || !headAim || headSeen)) continue;
          if (this.sight.clear(ex, ey, ez, q[0], q[1] + pts[k], q[2])) {
            seen = true;
            if (k === HEAD) headSeen = true;
          }
        }
        // The body's sides: SIDE m either way across the line, at the chest (a shoulder past a door's edge or a corner).
        if (!seen) {
          const dx = q[0] - ex, dz = q[2] - ez, d = Math.hypot(dx, dz) || 1;
          const sx = (-dz / d) * SIDE, sz = (dx / d) * SIDE, y = q[1] + pts[CHEST];
          seen = this.sight.clear(ex, ey, ez, q[0] + sx, y, q[2] + sz) || this.sight.clear(ex, ey, ez, q[0] - sx, y, q[2] - sz);
        }
        if (seen && (headSeen || !headAim)) break;
      }
      if (seen && (headSeen || !headAim)) break;
    }
    if (!seen) return mayWait ? WAIT : { ok: false, why: 'wall' };
    return { ok: true, head: head && headAim && headSeen };
  }

  /**
   * Whether `shooter` could have hit zombie `z` (the server's own position: x, y, z, big) with gun `w` (`spec`) at
   * `now`: in the gun's reach and in sight of some eye of the last moments, the zombie as drawn a little behind.
   */
  zombie(shooter, z, w, spec, now, big) {
    const eyes = past(shooter, now - SHOOTER_MS - (w === 'sniper' ? FLIGHT_MS : 0), 3);
    const zy = Number.isFinite(z.y) ? z.y : shooter.state.y;
    const reach = this.reach(w, spec);
    if (!eyes.some((e) => Math.hypot(z.x - e[0], z.z - e[2]) <= reach)) return 'range';
    const tall = big ? 1.5 : 1;
    const heights = [1.1 * tall, 1.6 * tall, 0.5 * tall];
    const off = big ? 0.9 : 0.6; // where it was drawn a moment ago, a step either way
    const spots = [[0, 0], [off, 0], [-off, 0], [0, off], [0, -off]];
    for (const [ox, oz] of spots) {
      for (const e of eyes) {
        const ey = e[1] + eyeOf(e);
        for (const h of heights) if (this.sight.clear(e[0], ey, e[2], z.x + ox, zy + h, z.z + oz)) return null;
      }
    }
    return 'wall';
  }

  /**
   * Whether `shooter`'s shot of gun `w`, told at `now`, could have met a vehicle: `points` on it ([x, y, z] each, where the
   * server has it), any one of them in sight of some eye of the last moments, or of the eye a step further on the way they
   * went (they may just have come round a corner, and that state is still under way: a vehicle's claim is not held).
   * `rider`: someone in it, whose own past says where it drove over the shooter's round trip; null: it stands.
   */
  vehicle(shooter, points, rider, w, now) {
    const flight = w === 'sniper' ? FLIGHT_MS : 0;
    const eyes = past(shooter, now - SHOOTER_MS - flight, 4);
    const next = ahead(shooter, AHEAD_MS);
    if (next) eyes.push(next);
    const shifts = [[0, 0, 0]];
    if (rider?.state) {
      const rtt = Math.min(RTT_MAX, Number.isFinite(shooter.rttAvg) ? shooter.rttAvg : RTT_NONE);
      const were = past(rider, now - rtt - DRAWN_MS - flight, 4);
      for (const q of were.slice(1)) shifts.push([q[0] - were[0][0], q[1] - were[0][1], q[2] - were[0][2]]);
    }
    for (const [sx, sy, sz] of shifts) {
      for (const e of eyes) {
        const ey = e[1] + eyeOf(e);
        for (const [x, y, z] of points) if (this.sight.clear(e[0], ey, e[2], x + sx, y + sy, z + sz)) return true;
      }
    }
    return false;
  }

  /** Hold `claim` for `p` until its next state (false: too many held). */
  hold(p, claim) {
    const list = (p.heldHits ??= []);
    if (list.length >= HOLD_MAX) return false;
    list.push(claim);
    return true;
  }

  /** `p`'s held claims due now: all of them after a state (`all`), else those that waited HOLD_MS. */
  due(p, now, all) {
    const list = p.heldHits;
    if (!list?.length) return [];
    if (all) {
      p.heldHits = [];
      return list;
    }
    const out = list.filter((c) => now - c.at >= HOLD_MS);
    if (out.length) p.heldHits = list.filter((c) => now - c.at < HOLD_MS);
    return out;
  }
}
