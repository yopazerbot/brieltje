import type { PackHead } from './cafeRoomsPack';

/**
 * Which of the café Sparrenhof's rooms can be seen from a spot: through its doors, windows and wide openings, from room to
 * room, each opening narrowing what is seen beyond it. In plan only (along the front, across it), so rather one room too
 * many than one too few. The rest isn't drawn: on an ordinary laptop that is most of the café, most of the time.
 * A home of more than one storey says how high the eye is too: how steeply it looks up or down through one opening is how
 * steeply it goes on through the next, so a stairwell doesn't bring in all that lies above and below it.
 */
export type Opening = PackHead['through'][number];

/** Metres: this close to an opening everything beyond it may be in view (the eye may stand in it) */
const NEAR = 0.7;
const TURN = Math.PI * 2;

/** From the origin to the line from (ax, ay) to (bx, by). */
export function distance(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + dx * t, ay + dy * t);
}

/** Whether the outer wall with opening `o` in it turns its outside to (u, d); `m`: a spot well inside the room behind it. */
export function faces(o: Opening, m: readonly number[], u: number, d: number): boolean {
  const side = (o[4] - o[2]) * (m[1] - o[3]) - (o[5] - o[3]) * (m[0] - o[2]);
  const eye = (o[4] - o[2]) * (d - o[3]) - (o[5] - o[3]) * (u - o[2]);
  return side > 0 !== eye > 0;
}

/**
 * The rooms seen from (u, d), standing in room `from` (-1: outside), nearest first. `open`: whether a door stands open (one
 * with glass is seen through when shut too). `middles`: a spot well inside each room, to tell an outer wall's two sides.
 * `y`: how high the eye is over the ground floor; left out: seen in plan only.
 */
export function roomsSeen(openings: readonly Opening[], middles: readonly (readonly number[])[], from: number, u: number, d: number, open: (door: string) => boolean, y?: number): number[] {
  const out: number[] = from >= 0 ? [from] : [];
  const queue: { room: number; start: number; wide: number; came: number; depth: number; low: number; high: number }[] = [{ room: from, start: 0, wide: TURN, came: -1, depth: 0, low: -Infinity, high: Infinity }];
  while (queue.length) {
    const { room, start, wide, came, depth, low, high } = queue.shift()!;
    for (let i = 0; i < openings.length; i++) {
      const o = openings[i];
      if (i === came || (o[0] !== room && o[1] !== room) || (!o[9] && !open(o[8]))) continue;
      const to = o[0] === room ? o[1] : o[0];
      const ax = o[2] - u, ay = o[3] - d, bx = o[4] - u, by = o[5] - d;
      let first = 0, width = TURN, least = low, most = high;
      const near = distance(ax, ay, bx, by);
      if (near > NEAR) {
        const cross = ax * by - ay * bx;
        if (room < 0 && !faces(o, middles[to], u, d)) continue; // from outside only through a wall that faces you
        if (y !== undefined) {
          const far = Math.max(Math.hypot(ax, ay), Math.hypot(bx, by)), foot = o[6] - y, head = o[7] - y;
          least = Math.max(low, foot / (foot < 0 ? near : far));
          most = Math.min(high, head / (head > 0 ? near : far));
          if (least >= most) continue;
        }
        const a = cross > 0 ? Math.atan2(ay, ax) : Math.atan2(by, bx);
        const b = cross > 0 ? Math.atan2(by, bx) : Math.atan2(ay, ax);
        width = (((b - a) % TURN) + TURN) % TURN;
        if (wide >= TURN) first = a;
        else {
          let off = (((a - start) % TURN) + TURN) % TURN;
          if (off > Math.PI) off -= TURN;
          const lo = Math.max(0, off), hi = Math.min(wide, off + width);
          if (hi <= lo) continue;
          first = start + lo;
          width = hi - lo;
        }
      } else if (wide < TURN) {
        first = start;
        width = wide;
      }
      if (to >= 0 && !out.includes(to)) out.push(to);
      if (depth < 5) queue.push({ room: to, start: first, wide: width, came: i, depth: depth + 1, low: least, high: most });
    }
  }
  return out;
}
