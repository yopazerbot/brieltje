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
/** Metres: and this close to a window or an outer door all there is out of doors, which is far more to draw than the rooms are */
const IN = 0.12;
const TURN = Math.PI * 2;

/** So much wider all round is an opening for what is drawn beyond it: from aside one sees past its ends, by a slanted reveal or a round corner */
const SLACK = 0.12;

/** Metres: two windows of a room this near each other round a corner are one, with glass between them */
const CORNER = 0.6;

/**
 * The openings a little wider all round. `matt`: nothing shows through the satin ones (world/satinGlass.ts, to an eye that has
 * been indoors for a moment), else they are as clear as the rest. Where the glass goes round a corner of the home, the corner
 * is one more.
 */
export function wider(openings: readonly Opening[], matt = false): Opening[] {
  const all = openings.map(([a, b, u0, d0, u1, d1, foot, top, door, clear, satin]): Opening => {
    const more = SLACK / (Math.hypot(u1 - u0, d1 - d0) || 1), [u, d] = [(u1 - u0) * more, (d1 - d0) * more];
    return [a, b, u0 - u, d0 - d, u1 + u, d1 + d, foot - SLACK, top + SLACK, door, satin ? (matt ? 0 : 1) : clear];
  });
  openings.forEach((o, i) => {
    if (o[1] >= 0 || !o[9]) return;
    for (const q of openings.slice(i + 1)) {
      if (q[1] >= 0 || !q[9] || q[0] !== o[0] || Math.min(o[7], q[7]) <= Math.max(o[6], q[6])) continue;
      const turn = (o[4] - o[2]) * (q[5] - q[3]) - (o[5] - o[3]) * (q[4] - q[2]);
      if (Math.abs(turn) < 0.5 * Math.hypot(o[4] - o[2], o[5] - o[3]) * Math.hypot(q[4] - q[2], q[5] - q[3])) continue;
      for (const [u0, d0] of [[o[2], o[3]], [o[4], o[5]]])
        for (const [u1, d1] of [[q[2], q[3]], [q[4], q[5]]])
          if (Math.hypot(u1 - u0, d1 - d0) < CORNER) all.push([o[0], -1, u0, d0, u1, d1, Math.min(o[6], q[6]) - SLACK, Math.max(o[7], q[7]) + SLACK, '', 1]);
    }
  });
  return all;
}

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

/** Where the eye still looks past the openings behind it: from where (an angle in plan) and how wide, and between which rises. */
interface Look { start: number; wide: number; low: number; high: number }

/** What of it goes through one more opening: its ends (ax, ay) and (bx, by) from the eye, the nearest of it `near` away, its foot and head over the eye. Null: nothing. */
function past(look: Look, ax: number, ay: number, bx: number, by: number, near: number, foot: number, head: number): Look | null {
  const { start, wide } = look;
  const far = Math.max(Math.hypot(ax, ay), Math.hypot(bx, by));
  const low = Math.max(look.low, foot / (foot < 0 ? near : far));
  const high = Math.min(look.high, head / (head > 0 ? near : far));
  if (low >= high) return null;
  const cross = ax * by - ay * bx;
  const a = cross > 0 ? Math.atan2(ay, ax) : Math.atan2(by, bx);
  const b = cross > 0 ? Math.atan2(by, bx) : Math.atan2(ay, ax);
  const width = (((b - a) % TURN) + TURN) % TURN;
  if (wide >= TURN) return { start: a, wide: width, low, high };
  let off = (((a - start) % TURN) + TURN) % TURN;
  if (off > Math.PI) off -= TURN;
  const lo = Math.max(0, off), hi = Math.min(wide, off + width);
  return hi <= lo ? null : { start: start + lo, wide: hi - lo, low, high };
}

/** Whether all that look `b` sees, `a` sees too. */
function takesIn(a: Look, b: Look): boolean {
  if (a.low > b.low || a.high < b.high) return false;
  return a.wide >= TURN || ((((b.start - a.start) % TURN) + TURN) % TURN) + b.wide <= a.wide + 1e-9;
}

/**
 * The rooms seen from (u, d), standing in room `from` (-1: outside), nearest first. `open`: whether a door stands open (one
 * with glass is seen through when shut too). `middles`: a spot well inside each room, to tell an outer wall's two sides.
 * `y`: how high the eye is over the ground floor; left out: seen in plan only. `outside` gets each way out of doors shows: from
 * where (an angle in plan), how wide, and the rise of the lowest line through.
 */
export function roomsSeen(openings: readonly Opening[], middles: readonly (readonly number[])[], from: number, u: number, d: number, open: (door: string) => boolean, y?: number, outside?: (start: number, wide: number, low: number) => void): number[] {
  const out: number[] = from >= 0 ? [from] : [];
  /** What has gone through each opening, to either side. From room to room and back by another door the same is found again and again. */
  const gone: (Look[] | undefined)[] = [];
  const queue: { room: number; look: Look; came: number; depth: number }[] = [{ room: from, look: { start: 0, wide: TURN, low: -Infinity, high: Infinity }, came: -1, depth: 0 }];
  while (queue.length) {
    const { room, look, came, depth } = queue.shift()!;
    for (let i = 0; i < openings.length; i++) {
      const o = openings[i];
      if (i === came || (o[0] !== room && o[1] !== room) || (!o[9] && !open(o[8]))) continue;
      const to = o[0] === room ? o[1] : o[0];
      const ax = o[2] - u, ay = o[3] - d, bx = o[4] - u, by = o[5] - d;
      const near = distance(ax, ay, bx, by), [foot, head] = y === undefined ? [-Infinity, Infinity] : [o[6] - y, o[7] - y];
      if (near > NEAR && room < 0 && !faces(o, middles[to], u, d)) continue; // from outside only through a wall that faces you
      const on = near > NEAR ? past(look, ax, ay, bx, by, near, foot, head) : look;
      if (!on) continue;
      const before = (gone[i * 2 + (o[0] === room ? 0 : 1)] ??= []);
      if (before.some((b) => takesIn(b, on))) continue;
      before.push(on);
      if (to >= 0) {
        if (!out.includes(to)) out.push(to);
      } else if (outside) {
        const off = Math.abs(ax * by - ay * bx) / (Math.hypot(bx - ax, by - ay) || 1);
        const sky = near > NEAR || off <= IN ? on : past(look, ax, ay, bx, by, near, foot, head);
        if (sky) outside(sky.start, sky.wide, sky.low);
      }
      if (depth < 5) queue.push({ room: to, look: on, came: i, depth: depth + 1 });
    }
  }
  return out;
}
