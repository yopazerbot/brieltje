// The hidden party in the village church (Yoshi, 26 Dec 2026: "when you pull a lever behind the altar, the church becomes a
// party scene"), as the page (web/src/toys/churchParty.ts) and the server (server/toyTables.mjs) both have it: where the
// lever is, how long the party lasts, where everybody dances, and the way of the one who leads the dancing through the
// church, from beat to beat. It is a party like the one in the Sparrenhof's hall (shared/party.mjs) with rules of its own:
// it ends when nobody is left in the church (the host of a game night can keep it shut: server/toyTables.mjs). A page only
// says "on" or "off".
//
// Places are on the church's own plan (tools/church_plan.py): u along it towards the choir, n to the north, m; heights over
// the ground it was built on.

import { Party, PARTY_MS } from './party.mjs';

/** The church on the map: its plan's origin, how it is turned, the ground (all three as shared/church.mjs has them: churchParty.test.mjs). */
export const CHURCH_AT = { x: 521.51, z: -744.15, yaw: 2.525, ground: 5.895 };
const [C, S] = [Math.cos(CHURCH_AT.yaw), Math.sin(CHURCH_AT.yaw)];

/** From the plan to the map, back, and the way somebody faces who looks along (du, dn) (0: along +z, as the villagers). */
export const toMap = (u, n) => [CHURCH_AT.x + C * u - S * n, CHURCH_AT.z - S * u - C * n];
export const toPlan = (x, z) => [C * (x - CHURCH_AT.x) - S * (z - CHURCH_AT.z), -S * (x - CHURCH_AT.x) - C * (z - CHURCH_AT.z)];
export const faces = (du, dn) => Math.atan2(C * du - S * dn, -S * du - C * dn);

/** The floors: the nave's, the choir's, and the three steps between them (u where each begins). */
export const NAVE = 0.3;
export const CHOIR = 0.78;
const STEPS = [5.95, 6.55, 6.95];
/** How high the floor is at `u`. */
export const floorAt = (u) => NAVE + STEPS.reduce((h, at) => h + (u >= at ? 0.16 : 0), 0);
/** The same for whoever goes over the steps: no jolt at each of them. */
const slope = (u) => NAVE + (CHOIR - NAVE) * Math.max(0, Math.min(1, (u - 5.7) / 1.45));

/** The lever: on the back of the altar's north leg, under the cloth's edge; `yaw`: the way someone looks who stands before it (a camera's). */
const LEVER = [9.602, 0.78, 1.42];
const [lx, lz] = toMap(LEVER[0], LEVER[1]);
export const CHURCH_SWITCH = { id: 'church-party', x: lx, y: CHURCH_AT.ground + LEVER[2], z: lz, yaw: Math.atan2(C, -S), floor: CHURCH_AT.ground + CHOIR };
/** Who can see that there is a lever at all: behind the altar, looking at its back. `more`: m that somebody's place may be behind the times (the server). */
export const behindAltar = (x, z, more = 0) => {
  const [u, n] = toPlan(x, z);
  return u > LEVER[0] + 0.12 - more && u < LEVER[0] + 1.35 + more && Math.abs(n - LEVER[1]) < 1 + more;
};

/** Whether (x, z) is in the church: nave, arms, choir, sacristies, the porch and the tower's foot. */
export const inChurch = (x, z) => {
  const [u, n] = toPlan(x, z);
  return u > -18 && u < 13.9 && Math.abs(n) < (u > 1.04 ? 7.9 : u > -13.7 ? 4.8 : 2.05);
};

/** ms from the lever to the first beat: the lamps die, it is still, the organ, the mirror ball comes down. */
export const DROP_MS = 6000;
/** Beats a minute of the music, and ms a bar of it lasts. */
export const CHURCH_BEATS = 126;
export const BAR_MS = 240_000 / CHURCH_BEATS;
/** ms without anybody in the church after which it is over; m from the lever at which it is still heard and seen, softly, on the square. */
export const EMPTY_MS = 60_000;
export const CHURCH_HEARD = 75;
/** m in the church from which he sees somebody to raise a hand to; and beside which it is a bow, not a high five. */
export const SEES = 3;
export const HAND = 1.35;

/** Where the guests dance: [u, n, kind, the way they look (u, n)]. */
export const CHURCH_GUESTS = Object.freeze([
  [5.35, 1.45, 'woman', 7.6, 0], [4.4, -1.45, 'man', 7.6, 0], [4.9, 2.75, 'elder', 7.2, 0.3], [5.4, -2.35, 'child', 7.4, -0.4],
  [4.4, 1.15, 'child', 5, -0.4], [5.35, -1.25, 'teen', 7.6, 0.2], [7.95, 1.45, 'woman', 5.4, 0.2], [8.0, -2.35, 'elder', 5.6, -0.4],
  [-6.6, 0.3, 'man', 4, 0], [-8.3, -0.25, 'teen', 4, 0], [3.03, 1.75, 'woman', 7.6, 0.2], [3.03, -2.1, 'elder', 7.6, -0.2], [4.75, -3.6, 'child', 7.2, -0.6],
].map(([u, n, kind, tu, tn], id) => {
  const [x, z] = toMap(u, n);
  return Object.freeze({ id, u, n, x, z, y: CHURCH_AT.ground + floorAt(u), kind, yaw: faces(tu - u, tn - n) });
}));

/** The two decks on the altar: their records' middles (u, off the desk's own middle n), how high these lie; and the desk's middle. */
export const DECKS = Object.freeze({ u: 9.45, n: -0.1, apart: 0.32, y: 1.862 });
/** The priest at them: where he stands, looking down the nave. */
const [px, pz] = toMap(10.0, -0.12);
export const PRIEST = Object.freeze({ u: 10.0, n: -0.12, x: px, z: pz, y: CHURCH_AT.ground + CHOIR, yaw: faces(-1, 0.02) });

/** Jesus' round: [bars, u, n, the way he looks there (u, n), his dance; on the way: null], over and over. */
const ROUND = [
  [8, 7.75, -0.8, -4, 0.2, 'cool'], [2, null], [8, 4.95, 0, 8, 0, 'swing'], [2, null], [4, 1.35, 0, -6, 0, 'easy'], [3, null], [8, -3.9, 0, -9, 0, 'wild'],
  [5, null], [4, 4.95, 0, -4, 0, 'loose'], [2, null], [2, 7.75, -0.8, -4, 0.2, 'step'],
];
const BARS = ROUND.reduce((sum, r) => sum + r[0], 0);
const LEGS = [];
{
  let bar = 0;
  ROUND.forEach((r, i) => {
    const from = ROUND[(i + ROUND.length - 1) % ROUND.length], to = ROUND[(i + 1) % ROUND.length];
    LEGS.push(r[1] === null ? { bar, bars: r[0], from: [from[1], from[2]], to: [to[1], to[2]], clip: null } : { bar, bars: r[0], from: [r[1], r[2]], to: [r[1], r[2]], look: [r[3], r[4]], clip: r[5] });
    bar += r[0];
  });
}
/** Bars into a dance at which he looks round for somebody, and that the greeting takes. */
export const GREET_BAR = 2;
export const GREET_BARS = 2;
const STOPS = LEGS.flatMap((l, i) => (l.clip && l.bars >= 4 ? [i] : []));

const ease = (k) => k * k * (3 - 2 * k);

/**
 * Where he is `ms` after the lever went over, put into `out`: x, y, z on the map, yaw; `clip`: his dance, null: he walks;
 * `leg`: which stretch it is, counted from the first beat; `bar`: how far into it (bars, with its fraction), `speed` (m/s).
 */
export function jesusAt(ms, out) {
  const bars = Math.max(0, ms - DROP_MS) / BAR_MS, round = Math.floor(bars / BARS), b = bars - round * BARS;
  let i = LEGS.length - 1;
  while (LEGS[i].bar > b) i--;
  const l = LEGS[i], k = (b - l.bar) / l.bars;
  // He sets out and stops within half a bar; between them he goes at one pace.
  const e = Math.min(0.5, 0.35 / l.bars), v = 1 / (1 - e), w = k < e ? (v * k * k) / (2 * e) : k > 1 - e ? 1 - (v * (1 - k) ** 2) / (2 * e) : v * (k - e / 2);
  const u = l.from[0] + (l.to[0] - l.from[0]) * w, n = l.from[1] + (l.to[1] - l.from[1]) * w;
  [out.x, out.z] = toMap(u, n);
  out.u = u;
  out.n = n;
  out.y = CHURCH_AT.ground + slope(u);
  const way = l.clip ? [l.look[0] - u, l.look[1] - n] : [l.to[0] - l.from[0], l.to[1] - l.from[1]];
  out.yaw = faces(way[0], way[1]);
  out.clip = l.clip;
  out.leg = round * LEGS.length + i;
  out.bar = b - l.bar;
  out.bars = l.bars;
  out.speed = l.clip ? 0 : (Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1]) / ((l.bars * BAR_MS) / 1000)) * (k < e ? k / e : k > 1 - e ? (1 - k) / e : 1) * v;
  return out;
}
export { ease as churchEase };

/** ms after the lever at which he greets somebody on stretch `leg`; -1: he doesn't there. */
export function greetsAt(leg) {
  const i = leg % LEGS.length;
  return STOPS.includes(i) ? DROP_MS + (Math.floor(leg / LEGS.length) * BARS + LEGS[i].bar + GREET_BAR) * BAR_MS : -1;
}

/** Where whoever plays may dance: anywhere on the church's floor but the tower, the porch and the sacristies. */
const ROOMS = [[-13.5, 1.04, -4.6, 4.6], [1.04, 7.7, -7.6, 7.6], [7.7, 13.2, -2.7, 2.7]];
const [fx, fz] = toMap(0, 0);
export const CHURCH_FLOOR = {
  id: 'church-floor', x: fx, z: fz, r: 16, floor: CHURCH_AT.ground + 0.54, guests: [],
  free(x, z) {
    const [u, n] = toPlan(x, z);
    return ROOMS.some(([u0, u1, n0, n1]) => u > u0 && u < u1 && n > n0 && n < n1);
  },
  /** How high the floor is there. */
  up: (x, z) => CHURCH_AT.ground + floorAt(toPlan(x, z)[0]),
};

const _j = {};

/** The switch behind the altar. */
export class ChurchParty extends Party {
  constructor() {
    super();
    /** Who is in the church now: { name, x, z } each (the server's own list, or you alone) */
    this.inside = () => [];
    /** ms when somebody was in it last */
    this.seen = 0;
    /** Whom he greets, on which stretch of his way */
    this.hi = null;
    this.asked = -1;
  }

  awake() {
    return this.on;
  }

  /** Everybody dances: from the first beat on. */
  get dances() {
    return this.on && this.now - this.from >= DROP_MS;
  }

  pull(on, now) {
    if (!super.pull(on, now)) return false;
    this.seen = now;
    this.hi = null;
    this.asked = -1;
    return true;
  }

  /** True when it has ended by itself, or he greets somebody. */
  step(now) {
    this.now = now;
    if (!this.on) return false;
    const here = this.inside();
    if (here.length) this.seen = now;
    if (now - this.from >= PARTY_MS || now - this.seen >= EMPTY_MS) return this.stop(now);
    const ms = now - this.from, j = jesusAt(ms, _j), at = greetsAt(j.leg);
    if (at < 0 || ms < at || j.leg === this.asked) return false;
    this.asked = j.leg;
    let least = SEES, who = null;
    for (const p of here) {
      const far = Math.hypot(p.x - j.x, p.z - j.z);
      if (far < least) (least = far), (who = p);
    }
    if (!who) return false;
    this.hi = [who.name, j.leg];
    return true;
  }

  /** ms: how long it has been on; -1: it isn't. h: whom he greets and on which stretch of his way; 0: nobody. */
  state() {
    return { p: [], ms: this.on ? Math.max(0, Math.round(this.now - this.from)) : -1, h: this.on && this.hi ? this.hi : 0 };
  }
}
