/**
 * Where you can sit down (toys/rest.ts): the benches, chairs and low walls near someone. The benches with a back, or that
 * nothing solid stands for, are known by their place (toys/benchPlaces.ts); anything else is found in the blocks you walk
 * against (world/collision.ts ledgeAt): its top knee-high, room for a body over it and for the feet before it. Pure, for
 * the tests (perch.test.mjs).
 */

type Point = [number, number];
type Ring = readonly (readonly [number, number])[];

/** The world as this asks it (world/collision.ts World). */
export interface Floors {
  ledgeAt(x: number, z: number, floor: number, lo: number, hi: number): { y: number; ring: Ring; mat?: string; name?: string } | null;
  groundAt(x: number, z: number, feet: number, stepUp: number): { y: number };
  boxFree(cx: number, cz: number, yaw: number, halfL: number, halfW: number, y0: number, y1: number): boolean;
}

/**
 * A bench or chair whose place is known: where the hips come at its middle, the way you look from it (a camera's yaw), half
 * the length you sit along (0: one place), the seat over the floor, a high stool's rail for the feet over the floor, for
 * one up in a tree hut the height of its floor, and for one at a table the table's top over the floor and how far its
 * edge is ahead of the hips (all m); at a computer, how far past that edge the hands are, at its keys and its mouse.
 */
export type Bench = readonly [x: number, z: number, yaw: number, half: number, h: number, rail?: number, at?: number | null, top?: number, edge?: number, keys?: number];

/** A table before a seat, for the forearms: its top over the floor, how far its edge is ahead of the hips, and with a computer on it how far past that edge the hands are (m) */
export type Desk = readonly [top: number, edge: number, keys?: number];

/** A place to sit. */
export interface Perch {
  /** Where the hips come, and the way you face (a camera's yaw) */
  x: number;
  z: number;
  yaw: number;
  /** The seat's top and the floor before it (heights in the world) */
  y: number;
  floor: number;
  /** Where you stand before you sit down: before the seat, or beside it when a table stands there */
  from: Point;
  /** A table before it: the feet go under it */
  table: boolean;
  /** The rail under a high stool for the feet, over the floor (m); 0: they stand on the floor */
  rail: number;
  /** That table's top, when the forearms reach it */
  desk: Desk | null;
}

/** m over the floor a seat's top may be: a low bench to a high wall you still sit on with your feet down. */
export const SEAT_LO = 0.33;
export const SEAT_HI = 0.62;
/** m the feet stand ahead of the hips, sitting; and how far from its front edge you sit on something deep */
export const AHEAD = 0.42;
/** The same on a high stool, the feet on its rail */
export const ON_RAIL = 0.24;
const INSET = 0.24;
/** m within which you can sit down on it from where you stand */
export const REACH = 1.15;
/** Not to sit on, whatever their height */
const NEVER = /hedge|trampoline|glass|water|car|roof|leaf|leaves/;

const ahead = (yaw: number): Point => [-Math.sin(yaw), -Math.cos(yaw)];

/** The rectangle round an outline, square to its longest edge: its middle, the way of that edge, half its length and half its width. */
export function boxOf(ring: Ring): { x: number; z: number; ax: number; az: number; hl: number; hw: number } {
  let [ax, az, long] = [1, 0, 0];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [dx, dz] = [ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]];
    const n = Math.hypot(dx, dz);
    if (n > long) [ax, az, long] = [dx / n, dz / n, n];
  }
  let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of ring) {
    const [a, b] = [x * ax + z * az, -x * az + z * ax];
    [a0, a1, b0, b1] = [Math.min(a0, a), Math.max(a1, a), Math.min(b0, b), Math.max(b1, b)];
  }
  const [a, b] = [(a0 + a1) / 2, (b0 + b1) / 2];
  const [hl, hw] = [(a1 - a0) / 2, (b1 - b0) / 2];
  const [x, z] = [a * ax - b * az, a * az + b * ax];
  return hl >= hw ? { x, z, ax, az, hl, hw } : { x, z, ax: -az, az: ax, hl: hw, hw: hl };
}

/** Whether a body fits over the feet at (x, z): nothing from the knees up. */
const room = (w: Floors, x: number, z: number, floor: number, from = 0.66): boolean => w.boxFree(x, z, 0, 0.17, 0.17, floor + from, floor + 1.55);

/** The floor someone could stand on at (x, z), level with `floor`; null: none, or something on it. */
function standing(w: Floors, x: number, z: number, floor: number): number | null {
  const y = w.groundAt(x, z, floor, 0.3).y;
  return Math.abs(y - floor) < 0.26 && !w.ledgeAt(x, z, y, 0.2, 2) && room(w, x, z, y, 0.3) ? y : null;
}

/** Whether a place is free: nobody sits there. */
type Free = (x: number, z: number) => boolean;
/** m along a bench from one place to the next */
const APART = 0.62;

const deskOf = (top?: number, edge?: number, keys?: number): Desk | null => (!top || !edge ? null : keys ? [top, edge, keys] : [top, edge]);

/** A known bench's free place nearest someone at (x, z), when they are on its side of it and within reach. */
function onBench(w: Floors, b: Bench, x: number, z: number, feet: number, reach: number, free: Free): Perch | null {
  const [bx, bz, yaw, half, h, rail = 0, at, top, edge, keys] = b;
  const [dx, dz] = [x - bx, z - bz];
  if (dx * dx + dz * dz > (half + reach) ** 2 || (at != null && Math.abs(at - feet) > 0.6)) return null;
  const [fx, fz] = ahead(yaw);
  const [side, front] = [-dx * fz + dz * fx, dx * fx + dz * fz];
  const near = Math.max(-half, Math.min(half, side));
  // A bench from before it; a chair from any side.
  if ((front < -0.2 && half > 0) || Math.hypot(front, side - near) > reach) return null;
  const t = half === 0 ? (free(bx, bz) ? 0 : undefined)
    : [0, APART, -APART, 2 * APART, -2 * APART].map((o) => near + o).filter((o) => Math.abs(o) <= half + 1e-6 && free(bx - fz * o, bz + fx * o))
      .sort((p, q) => Math.abs(p - side) - Math.abs(q - side))[0];
  if (t === undefined) return null;
  const [sx, sz] = [bx - fz * t, bz + fx * t];
  const by = side >= t ? 1 : -1;
  const place = (out: number, along: number): Point => [sx + fx * out - fz * along, sz + fz * out + fx * along];
  const sit = { x: sx, z: sz, yaw, rail, desk: deskOf(top, edge, keys) };
  // Feet down before it, or, with a table there, onto it from beside it: the side you are on first.
  const before = place(rail ? ON_RAIL + 0.1 : AHEAD, 0);
  const table = [0.55, 0.42, 0.3].some((o) => !!w.ledgeAt(...place(o, 0), feet, SEAT_HI, 1.15));
  for (const from of table ? [place(0.1, by * 0.48), place(0.1, -by * 0.48), place(AHEAD, by * 0.6), place(AHEAD, -by * 0.6), place(0, by * 0.62), place(0, -by * 0.62)] : [before]) {
    const floor = table ? standing(w, from[0], from[1], feet) : w.groundAt(from[0], from[1], feet, 0.3).y;
    if (floor !== null && Math.abs(floor - feet) < 0.55) return { ...sit, y: floor + h, floor, from, table };
  }
  // No room beside it: from where you stand.
  return table && Math.hypot(dx, dz) < 0.8 ? { ...sit, y: feet + h, floor: feet, from: [x, z], table } : null;
}

/**
 * How to sit on the block with outline `ring` and top `y`, for someone standing at (px, pz) on `floor` and looking at
 * (qx, qz) on it. Away from its back when it has one, to a table before it, else to the side they stand on.
 */
function onBlock(w: Floors, ring: Ring, y: number, px: number, pz: number, floor: number, qx: number, qz: number): Perch | null {
  const b = boxOf(ring);
  if (b.hw < 0.1 || b.hl < 0.16) return null;
  const sides = ([[-b.az, b.ax, b.hw, b.hl], [b.az, -b.ax, b.hw, b.hl], [b.ax, b.az, b.hl, b.hw], [-b.ax, -b.az, b.hl, b.hw]] as const)
    .slice(0, b.hl > 0.5 && b.hw < 0.42 ? 2 : 4) // from a bench's end nobody sits
    .map(([nx, nz, deep, half]) => {
      const t = half < 0.3 ? 0 : Math.max(0.26 - half, Math.min(half - 0.26, (qx - b.x) * -nz + (qz - b.z) * nx));
      const inset = deep - Math.min(deep, INSET);
      return { nx, nz, x: b.x + nx * inset - nz * t, z: b.z + nz * inset + nx * t, edge: Math.min(deep, INSET), toYou: (px - b.x) * nx + (pz - b.z) * nz };
    });
  type Side = (typeof sides)[number];
  // A back: something a good bit higher right at that side's edge.
  const back = (s: Side) => [0, 0.06].some((o) => !!w.ledgeAt(s.x + s.nx * (s.edge + o), s.z + s.nz * (s.edge + o), y, 0.2, 0.75));
  /** m to a table before that side; Infinity: none */
  const table = (s: Side) => {
    for (let o = 0.05; o < 0.5; o += 0.05) if (w.ledgeAt(s.x + s.nx * (s.edge + o), s.z + s.nz * (s.edge + o), floor, SEAT_HI, 0.95)) return o;
    return Infinity;
  };
  const backs = sides.map(back);
  const order = sides
    .map((s, i) => ({ s, i, table: backs[i] ? Infinity : table(s), opposite: backs[i ^ 1] }))
    .filter((e) => !backs[e.i])
    .sort((a, c) => Number(c.opposite) - Number(a.opposite) || (a.table === c.table ? 0 : a.table - c.table) || c.s.toYou - a.s.toYou);
  for (const e of order) {
    const { s } = e;
    const yaw = Math.atan2(-s.nx, -s.nz);
    if (!room(w, s.x, s.z, y, 0.3)) continue;
    const at = { x: s.x, z: s.z, yaw, y, table: e.table < Infinity, rail: 0, desk: e.table < Infinity ? deskAt(w, s.x, s.z, yaw, y, floor) : null };
    // Feet down before it.
    if (e.table > 0.42) {
      const from: Point = [s.x + s.nx * AHEAD, s.z + s.nz * AHEAD];
      const on = standing(w, from[0], from[1], floor);
      if (on !== null) return { ...at, floor: on, from };
      if (e.table === Infinity) continue;
    }
    // A table there: onto it from beside, the nearer side first; none free, from where you stand.
    for (const side of [1, -1].sort((p, q) => q * ((px - s.x) * -s.nz + (pz - s.z) * s.nx) - p * ((px - s.x) * -s.nz + (pz - s.z) * s.nx))) {
      const from: Point = [s.x - s.nz * side * 0.46, s.z + s.nx * side * 0.46];
      const on = standing(w, from[0], from[1], floor);
      if (on !== null) return { ...at, floor: on, from };
    }
    return { ...at, floor, from: [px, pz] };
  }
  return null;
}

/** The table before someone who sits at (x, z) facing `yaw` on a seat with its top at `y`, when their forearms reach it. */
export function deskAt(w: Floors, x: number, z: number, yaw: number, y: number, floor: number): Desk | null {
  const [fx, fz] = ahead(yaw);
  for (let o = 0.12; o < 0.56; o += 0.04) {
    const l = w.ledgeAt(x + fx * o, z + fz * o, y, 0.14, 0.42);
    if (l) return [l.y - floor, o];
  }
  return null;
}

/** The free place to sit nearest someone standing at (x, z) with their feet at `feet`, facing `yaw`; null: none within reach. */
export function perchNear(w: Floors, benches: readonly Bench[], x: number, z: number, feet: number, yaw: number, free: Free = () => true, reach = REACH): Perch | null {
  let best: Perch | null = null;
  let near = Infinity;
  for (const b of benches) {
    const p = onBench(w, b, x, z, feet, reach, free);
    const d = p ? Math.hypot(p.x - x, p.z - z) : Infinity;
    if (d < near) [best, near] = [p, d];
  }
  if (best) return best;
  // Ahead of them, and a little to either side.
  for (const turn of [0, 0.35, -0.35]) {
    const [fx, fz] = ahead(yaw + turn);
    for (let d = 0.2; d < reach; d += 0.1) {
      const [qx, qz] = [x + fx * d, z + fz * d];
      if (benches.some((b) => (b[0] - qx) ** 2 + (b[1] - qz) ** 2 < (b[3] + 0.4) ** 2)) break; // a known one, from behind
      const l = w.ledgeAt(qx, qz, feet, SEAT_LO, SEAT_HI);
      if (!l) {
        if (w.ledgeAt(qx, qz, feet, SEAT_HI, 3)) break; // something higher in the way
        continue;
      }
      if (NEVER.test(l.mat ?? '') || /^(church-)?stair/.test(l.name ?? '')) break;
      const p = onBlock(w, l.ring, l.y, x, z, feet, qx, qz);
      if (p && free(p.x, p.z) && Math.hypot(p.x - x, p.z - z) < reach + 0.35) return p;
      break;
    }
  }
  return null;
}

/**
 * The top of the seat under another player who may be sitting: a known bench at (x, z), or a block whose top is higher than
 * their feet, which nobody stands inside; `way`: the way they face, for a table before them. Null: they don't sit there.
 */
export function seatUnder(w: Floors, benches: readonly Bench[], x: number, z: number, feet: number, near = 0.14, way?: number): { y: number; rail: number; desk: Desk | null } | null {
  for (const [bx, bz, yaw, half, h, rail = 0, at, top, edge, keys] of benches) {
    const [dx, dz] = [x - bx, z - bz];
    if (dx * dx + dz * dz > (half + near) ** 2 || (at != null && Math.abs(at - feet) > 0.6)) continue;
    const [fx, fz] = ahead(yaw);
    if (Math.abs(dx * fx + dz * fz) < near && Math.abs(-dx * fz + dz * fx) < half + near) return { y: feet + h, rail, desk: deskOf(top, edge, keys) };
  }
  const l = w.ledgeAt(x, z, feet, SEAT_LO - 0.03, SEAT_HI + 0.03);
  return l && !NEVER.test(l.mat ?? '') ? { y: l.y, rail: 0, desk: way === undefined ? null : deskAt(w, x, z, way, l.y, feet) } : null;
}

/** m between the feet's middles, standing and sitting */
const STANCE = 0.1;
const SAT = 0.125;
const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};
type Foot = [x: number, lift: number, z: number];

/**
 * Where the feet stand, `k` of the way from standing at `from` to sitting at (x, z) facing `yaw`: they stay down when the
 * seat is right behind them; from beside it each takes one step, the one on that side first; and onto a stool's rail each
 * goes up in turn.
 */
export function feetAt(k: number, from: Point, x: number, z: number, yaw: number, rail = 0): [Foot, Foot] {
  const [fx, fz] = ahead(yaw);
  const [rx, rz] = [-fz, fx];
  const side = (x - from[0]) * rx + (z - from[1]) * rz;
  const out = rail ? ON_RAIL : AHEAD;
  return ([-1, 1] as const).map((s): Foot => {
    const a: Point = [from[0] + rx * s * STANCE, from[1] + rz * s * STANCE];
    const b: Point = [x + fx * out + rx * s * SAT, z + fz * out + rz * s * SAT];
    const first = Math.abs(side) < 0.08 ? s > 0 : s * side > 0;
    const w = Math.abs(side) < 0.08 && !rail ? k : smooth((k - (first ? 0.04 : 0.42)) / 0.42);
    const lift = Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.08 || rail ? 0.07 * Math.sin(Math.PI * w) : 0;
    return [a[0] + (b[0] - a[0]) * w, lift + rail * smooth(w * 1.15), a[1] + (b[1] - a[1]) * w];
  }) as [Foot, Foot];
}
