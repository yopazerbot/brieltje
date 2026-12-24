import type { PackHead } from './cafeRoomsPack';

/**
 * Which of the café Sparrenhof's rooms can be seen from a spot: through its doors, windows and wide openings, from room to
 * room, each opening narrowing what is seen beyond it. In plan only (along the front, across it), so rather one room too
 * many than one too few. The rest isn't drawn: on an ordinary laptop that is most of the café, most of the time.
 */
export type Opening = PackHead['through'][number];

/** Metres: this close to an opening everything beyond it may be in view (the eye may stand in it) */
const NEAR = 0.7;
const TURN = Math.PI * 2;

function distance(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + dx * t, ay + dy * t);
}

/**
 * The rooms seen from (u, d), standing in room `from` (-1: outside), nearest first. `open`: whether a door stands open (one
 * with glass is seen through when shut too). `middles`: a spot well inside each room, to tell an outer wall's two sides.
 */
export function roomsSeen(openings: readonly Opening[], middles: readonly (readonly number[])[], from: number, u: number, d: number, open: (door: string) => boolean): number[] {
  const out: number[] = from >= 0 ? [from] : [];
  const queue: { room: number; start: number; wide: number; came: number; depth: number }[] = [{ room: from, start: 0, wide: TURN, came: -1, depth: 0 }];
  while (queue.length) {
    const { room, start, wide, came, depth } = queue.shift()!;
    for (let i = 0; i < openings.length; i++) {
      const o = openings[i];
      if (i === came || (o[0] !== room && o[1] !== room) || (!o[9] && !open(o[8]))) continue;
      const to = o[0] === room ? o[1] : o[0];
      const ax = o[2] - u, ay = o[3] - d, bx = o[4] - u, by = o[5] - d;
      let first = 0, width = TURN;
      if (distance(ax, ay, bx, by) > NEAR) {
        const cross = ax * by - ay * bx;
        if (room < 0) {
          // From outside only through a wall that faces you.
          const m = middles[to];
          const side = (o[4] - o[2]) * (m[1] - o[3]) - (o[5] - o[3]) * (m[0] - o[2]);
          const eye = (o[4] - o[2]) * (d - o[3]) - (o[5] - o[3]) * (u - o[2]);
          if (side > 0 === eye > 0) continue;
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
      if (depth < 5) queue.push({ room: to, start: first, wide: width, came: i, depth: depth + 1 });
    }
  }
  return out;
}
