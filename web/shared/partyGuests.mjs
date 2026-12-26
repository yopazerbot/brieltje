// Who of the café comes to dance when there is a party in the Sparrenhof's hall (shared/party.mjs), and where each of them is
// at any moment of it: at table, getting up, on the way through the rooms, at their place on the floor, and all of that
// back again when it stops. Everyone goes by one clock of their own (`GuestClock`): it runs up while the party is on and,
// after the applause, down again. So one number tells every page and the server where everybody is; and because the ways are
// free of the furniture and of each other going up (partyGuests.test.mjs walks them), they are so coming back too, whenever
// somebody pulls the switch. What they do there with their arms and legs is the page's own affair (src/world/partyPeople.ts).
import PLAN from './party_guests.json' with { type: 'json' };

/** s to get up from a chair at table or to sit down on it again. */
export const UP = 3.4;
/** ms they stay and applaud when it stops, before the first goes back. */
export const HOLD = 3800;
/** s from standing to walking pace, and from there to standing. */
const RAMP = 0.7;
/** s of their walk in which they turn to it, or out of it. */
const TURN = 0.9;

/** The dance floor: its id among the toys' places, its middle, m to its corners from there, its height, its corners, the round tables on it. */
export const FLOOR = PLAN.floor;
/** The hall's own door, which they walk through: opened for them when somebody shut it (its id in shared/sparrenhof.json). */
export const DOOR = 'spar-party';

/** A way with its corners rounded (Chaikin's, three times over); its two ends stay. */
function rounded(way) {
  let p = way;
  for (let k = 0; k < 3; k++) {
    const q = [p[0]];
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

/**
 * The guests who dance: `seat` (x, z, the way they look, its height: as web/src/data/villagers.json has it), `side` where they get up
 * to, `turn` (1: that is on their left, -1: on their right), `at` their place, `ring` the middle they face there; `start` and
 * `there`: s on the guests' clock that they get up and have arrived.
 */
export const GUESTS = PLAN.guests.map((g, id) => {
  const pts = rounded([g.side, ...g.way, g.at]), far = [0];
  for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const long = far[far.length - 1], walk = long / g.pace + RAMP, [x, z, face] = g.seat;
  // Left of someone who looks along (sin, cos) is (cos, -sin).
  const turn = (g.side[0] - x) * Math.cos(face) - (g.side[1] - z) * Math.sin(face) > 0 ? 1 : -1;
  return { id, seat: g.seat, child: !!g.child, start: g.start, pace: g.pace, side: g.side, turn, at: g.at, ring: g.ring, pts, far, long, walk, there: g.start + UP + walk };
});

/** Who of the villagers they are (`set`: shared/villagers.mjs buildVillagers): a guest by the villager's number. */
export function guestsOf(set) {
  const out = new Map();
  for (const d of set.list) {
    if (d.role !== 'sit' || !d.cafe) continue;
    const g = GUESTS.find((o) => o.seat[0] === d.pts[0] && o.seat[1] === d.pts[1]);
    if (g) out.set(d.id, g);
  }
  return out;
}

/** ms on the guests' clock until all of them are on the floor. */
export const ALL = Math.ceil(Math.max(...GUESTS.map((g) => g.there)) * 1000);

/** The guests' clock (ms): up while the party is on, to ALL; when it stops they stay for HOLD, and it runs down to 0. */
export class GuestClock {
  constructor() {
    this.on = false;
    /** What it was at `since` (ms, whatever clock the caller has), and how long it stays there */
    this.from = 0;
    this.since = 0;
    this.stay = 0;
  }

  at(now) {
    const t = Math.max(0, now - this.since);
    return this.on ? Math.min(ALL, this.from + t) : Math.max(0, this.from - Math.max(0, t - this.stay));
  }

  /** The party goes on or stops at `now`. */
  turn(on, now) {
    this.from = this.at(now);
    this.since = now;
    this.on = on;
    this.stay = on || !this.from ? 0 : HOLD;
  }

  /** Everyone at table at once: nobody is there to see it. */
  clear() {
    this.on = false;
    this.from = this.stay = 0;
  }

  /** ms they still stay where they are. */
  stays(now) {
    return this.on ? 0 : Math.max(0, this.stay - Math.max(0, now - this.since));
  }

  /** As someone else has it: `value` now, with `stay` ms to go before it runs down. */
  set(on, value, stay, now) {
    this.on = on;
    this.from = value;
    this.since = now;
    this.stay = stay;
  }
}

const smooth = (x) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
const between = (a, b, w) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * w;

/** The place `d` m along guest `g`'s way from their table, and which way it goes there: [x, z, hx, hz]. */
export function wayAt(g, d) {
  let i = 1;
  while (i < g.far.length - 1 && g.far[i] < d) i++;
  const [a, b] = [g.pts[i - 1], g.pts[i]], n = g.far[i] - g.far[i - 1] || 1, f = Math.max(0, Math.min(1, (d - g.far[i - 1]) / n));
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, (b[0] - a[0]) / n, (b[1] - a[1]) / n];
}

/**
 * Where guest `g` is at `ms` on the guests' clock, `back`: on the way back to their table. Into `out`: x, z, yaw (0 towards +z),
 * hx and hz (the way they go), speed (m/s), sit (on the chair, or getting up from it), rise (-1, or how far they are up from it,
 * 0 to 1; `back`: the same way down), there (at their place on the floor), gone (m along their way).
 */
export function guestAt(g, ms, back, out) {
  const t = ms / 1000 - g.start, [x, z, face] = g.seat;
  out.speed = 0;
  out.rise = -1;
  out.sit = t < UP;
  out.there = false;
  out.gone = 0;
  if (out.sit) {
    const k = Math.max(0, t / UP), w = smooth((k - 0.25) / 0.65);
    out.x = x + (g.side[0] - x) * w;
    out.z = z + (g.side[1] - z) * w;
    // Up they turn away from the table to the free side; coming back they walk up to the chair and turn to the table.
    out.yaw = face + (back ? -g.turn : g.turn) * w * (Math.PI / 2);
    out.hx = Math.sin(out.yaw);
    out.hz = Math.cos(out.yaw);
    if (t > 0) out.rise = k;
    return out;
  }
  const stand = face + ((back ? -g.turn : g.turn) * Math.PI) / 2;
  const s = Math.min(g.walk, t - UP), left = g.walk - s;
  const d = s < RAMP ? (g.pace * s * s) / (2 * RAMP) : left < RAMP ? g.long - (g.pace * left * left) / (2 * RAMP) : g.pace * (s - RAMP / 2);
  const way = back ? -1 : 1;
  let hx, hz;
  [out.x, out.z, hx, hz] = wayAt(g, d);
  out.hx = hx * way;
  out.hz = hz * way;
  out.gone = Math.max(0, Math.min(g.long, d));
  out.there = left <= 0;
  out.speed = out.there ? 0 : g.pace * Math.min(1, s / RAMP + 0.1, left / RAMP + 0.1);
  // They turn as they set off and as they come to a stand: from their chair or to it, and to the middle of their ring.
  const ring = Math.atan2(g.ring[0] - g.at[0], g.ring[1] - g.at[1]);
  out.yaw = out.there ? ring : Math.atan2(out.hx, out.hz);
  if (s < TURN) out.yaw = between(stand, out.yaw, smooth(s / TURN));
  else if (left < TURN) out.yaw = between(ring, out.yaw, smooth(left / TURN));
  return out;
}

/** Whether (x, z) is on the dance floor, `edge` m in from its sides. */
export function onFloor(x, z, edge = 0) {
  const c = FLOOR.corners;
  for (let i = 0; i < c.length; i++) {
    const [a, b] = [c[i], c[(i + 1) % c.length]], ex = b[0] - a[0], ez = b[1] - a[1];
    // The corners go round with the floor on the left (from above, z down).
    if ((ex * (z - a[1]) - ez * (x - a[0])) * SIDE < edge * Math.hypot(ex, ez)) return false;
  }
  return true;
}
const SIDE = (() => {
  const c = FLOOR.corners;
  return Math.sign((c[1][0] - c[0][0]) * (FLOOR.z - c[0][1]) - (c[1][1] - c[0][1]) * (FLOOR.x - c[0][0]));
})();
