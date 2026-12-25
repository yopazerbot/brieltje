import type { Opening } from './cafeRoomsSight';

/**
 * Which of the church's rooms show in the picture, and whether the outdoors does: through its doors and openings, each
 * narrowing what is seen beyond it.
 *
 * The café's rooms are looked up in plan (cafeRoomsSight.ts). The church needs its heights too: its tower opens to the sky
 * 13 m up and to the nave through the organ loft, so in plan one saw all of the inside from the square, with the doors
 * shut. And the way you look counts: a room behind you isn't drawn, and while no way out is in the picture the sun's shadow
 * maps rest (churchRooms.ts).
 *
 * Rather a little too much than too little: an opening counts larger than it is, for the thickness of its wall, and one the
 * eye is near narrows nothing.
 */

/** Left, right, bottom, top: −1 to 1 is the picture. Nothing when left isn't under right. */
export type Part = [number, number, number, number];

/** Metres an opening counts larger on every side, but no more than half its width */
const MORE = 0.4;
/** Metres: this near to an opening everything beyond it may be in the picture */
const NEAR = 0.9;
/** Metres of wall round every opening, at the least: through a slit in it one doesn't look sideways */
const THICK = 0.35;
/** Openings one behind the other */
const DEEP = 6;
/** What lies this far beside the picture (1: its edge) counts as seen: it is there, shadow and all, when you turn to it */
export const BESIDE = 2;

export const empty = (p: Readonly<Part>): boolean => !(p[0] < p[1] && p[2] < p[3]);

/** Metres: this near to a room's floor, in a doorway, you are still in the room you came from */
const DOORWAY = 0.5;
/** Metres between the front door's leaves and the floor behind them: past the first and not yet on the second */
const SILL = 0.07;

/** The room (u, y, n) of the plan is in, or `last`, the one before, when it stands in a doorway; −1 outside. */
export function roomOf(head: { rooms: readonly string[]; seen: readonly (readonly number[])[]; floors?: readonly number[] }, last: number, u: number, y: number, n: number): number {
  const off = (i: number) => {
    const [, , , u0, u1, n0, n1, high] = head.seen[i];
    return y < (head.floors?.[i] ?? 0) - 0.3 || y > high ? Infinity : Math.hypot(Math.max(u0 - u, 0, u - u1), Math.max(n0 - n, 0, n - n1));
  };
  const porch = head.rooms.indexOf('porch');
  if (off(porch) === 0) return porch; // it lies in the tower's own square
  const at = head.seen.findIndex((_, i) => off(i) === 0);
  if (at >= 0) return at;
  if (last >= 0 && off(last) < DOORWAY) return last;
  return off(porch) < SILL ? porch : -1;
}

interface Step { room: number; part: Part; came: number; path: number; depth: number }

export class ChurchSight {
  /** For each room, and last for the outdoors, the part of the picture it shows in (reaching past its edges, BESIDE) */
  readonly parts: Part[];
  /** The rooms that show, the nearest first */
  readonly rooms: number[] = [];
  private readonly openings: readonly Opening[];
  private readonly middles: readonly (readonly [number, number])[];
  private readonly spans: Part[] = [];

  /** `middles`: a spot well inside each room (u, n), to tell an outer wall's two sides. */
  constructor(openings: readonly Opening[], middles: readonly (readonly [number, number])[]) {
    this.openings = openings;
    this.middles = middles;
    this.parts = [...middles, null].map(() => [1, -1, 1, -1]);
  }

  /**
   * From the eye at (u, y, n) in the church's plan, standing in room `from` (−1: outside). `clip`: the plan (u, y, n) to the
   * picture (a THREE.Matrix4's elements); `open`: whether a door stands open.
   */
  look(clip: ArrayLike<number>, from: number, u: number, y: number, n: number, open: (door: string) => boolean): void {
    const { openings, parts, rooms, spans } = this;
    const out = parts.length - 1;
    for (const p of parts) (p[0] = p[2] = Infinity), (p[1] = p[3] = -Infinity);
    rooms.length = spans.length = 0;
    const steps: Step[] = [{ room: from, part: [-BESIDE, BESIDE, -BESIDE, BESIDE], came: -1, path: 1 << (from + 1), depth: 0 }];
    for (let k = 0; k < steps.length; k++) {
      const { room, part, came, path, depth } = steps[k];
      const all = parts[room < 0 ? out : room];
      all[0] = Math.min(all[0], part[0]);
      all[1] = Math.max(all[1], part[1]);
      all[2] = Math.min(all[2], part[2]);
      all[3] = Math.max(all[3], part[3]);
      if (room >= 0 && !rooms.includes(room)) rooms.push(room);
      if (depth === DEEP || (room < 0 && k)) continue; // not in again from out there
      for (let i = 0; i < openings.length; i++) {
        const o = openings[i];
        if (i === came || (o[0] !== room && o[1] !== room) || (!o[9] && !open(o[8]))) continue;
        const to = o[0] === room ? o[1] : o[0];
        // A straight look never comes back into a room.
        if (path & (1 << (to + 1)) || sideways(o, u, n) || (room < 0 && !this.faces(o, to, u, n))) continue;
        const span = (spans[i] ??= spanOf(o, clip, u, y, n));
        const seen: Part = [Math.max(part[0], span[0]), Math.min(part[1], span[1]), Math.max(part[2], span[2]), Math.min(part[3], span[3])];
        if (!empty(seen)) steps.push({ room: to, part: seen, came: i, path: path | (1 << (to + 1)), depth: depth + 1 });
      }
    }
  }

  /** Whether the outer wall that opening `o` of `room` is in has its outside to (u, n). */
  private faces(o: Opening, room: number, u: number, n: number): boolean {
    const [mu, mn] = this.middles[room];
    const side = (a: number, b: number) => (o[4] - o[2]) * (b - o[3]) - (o[5] - o[3]) * (a - o[2]);
    return side(mu, mn) > 0 !== side(u, n) > 0;
  }
}

/** Whether (u, n) looks at an opening so much from the side that its wall's thickness closes it. */
function sideways(o: Opening, u: number, n: number): boolean {
  const du = o[4] - o[2], dn = o[5] - o[3], wide = Math.hypot(du, dn) || 1;
  const a = u - (o[2] + o[4]) / 2, b = n - (o[3] + o[5]) / 2;
  const along = Math.abs(a * du + b * dn) / wide, before = Math.abs(a * dn - b * du) / wide;
  return (along - wide) * THICK > wide * Math.max(before, NEAR);
}

/** The part of the picture an opening takes up; all there is when the eye is near it, nothing when it lies behind. */
function spanOf(o: Opening, clip: ArrayLike<number>, u: number, y: number, n: number): Part {
  const [, , au, an, bu, bn, foot, head] = o;
  const du = bu - au, dn = bn - an, wide = Math.hypot(du, dn) || 1;
  const along = Math.max(0, Math.min(1, ((u - au) * du + (n - an) * dn) / (wide * wide)));
  if (Math.hypot(au + du * along - u, an + dn * along - n, Math.max(foot - y, 0, y - head)) < NEAR) return [-Infinity, Infinity, -Infinity, Infinity];
  const more = Math.min(MORE, wide / 2), mu = (du / wide) * more, mn = (dn / wide) * more;
  const corners = [[au - mu, foot - more, an - mn], [bu + mu, foot - more, bn + mn], [bu + mu, head + more, bn + mn], [au - mu, head + more, an - mn]]
    .map(([a, b, c]) => [0, 1, 3].map((r) => clip[r] * a + clip[4 + r] * b + clip[8 + r] * c + clip[12 + r]));
  const part: Part = [Infinity, -Infinity, Infinity, -Infinity];
  const add = (x: number, h: number, w: number) => {
    part[0] = Math.min(part[0], x / w);
    part[1] = Math.max(part[1], x / w);
    part[2] = Math.min(part[2], h / w);
    part[3] = Math.max(part[3], h / w);
  };
  // Cut off where it comes behind the eye.
  const least = 0.05;
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % 4];
    if (p[2] >= least) add(p[0], p[1], p[2]);
    if (p[2] >= least !== q[2] >= least) {
      const t = (least - p[2]) / (q[2] - p[2]);
      add(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, least);
    }
  });
  return part;
}
