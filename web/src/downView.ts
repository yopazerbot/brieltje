/**
 * Beaten, filmed from behind: you see your own figure lie there (25 Dec 2026). The camera stayed over where you had stood,
 * at the way you looked. With a wall or a van at your back, as in two of three falls in a round of Steal the flag, it had
 * no room there: it went through your figure into the eyes of somebody lying on the pavement, and the street lay on its
 * side for four seconds. Now it goes back and up from where the body lies, looks down at it, and where something is in
 * the way it comes round to the nearest side that is free. Your mouse still turns it. In your own eyes nothing changed.
 */
export const DOWN = {
  /** From the body back to the camera, and how far over the body it looks (m) */
  dist: 3.3,
  over: 0.4,
  /** It looks down this much more than you did, within these two (rad) */
  lower: 0.5,
  pitch: [-0.95, -0.42],
  /** With less room than this (m) it looks for a better side, every so often (s) */
  least: 2.1,
  /** With less than this it doesn't go round: straight over there (m) */
  squeezed: 1.1,
  /** A post or a trunk this near beside the line (m) cuts the picture in two: that side counts for this share of its room */
  beside: 0.55,
  cut: 0.6,
  every: 0.3,
  /** The sides it tries, the nearest to the way you look first (rad, round the body) */
  sides: [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI],
  /** How fast it goes over to it, and round to another side (1/s) */
  ease: 4,
  round: 2.6,
} as const;

/** The side to film from: the one it is on (`now`) while that has room, else the first with enough, else the one with most. */
export function freeSide(now: number, room: (side: number) => number): number {
  if (room(now) >= DOWN.least) return now;
  let best = now, most = -1;
  for (const s of DOWN.sides) {
    const r = room(s);
    if (r >= DOWN.least) return s;
    if (r > most + 0.15) [best, most] = [s, r];
  }
  return best;
}

/** How far down it looks at you, from how far down you looked (rad). */
export const downPitch = (yours: number): number => Math.min(DOWN.pitch[1], Math.max(DOWN.pitch[0], yours - DOWN.lower));

/** How much of your own figure is drawn with the camera `m` from it: a thin screen as it comes close, nothing right by it. */
export function ownShare(m: number): number {
  const u = Math.min(1, Math.max(0, (m - 0.3) / 0.4));
  return u * u * (3 - 2 * u);
}
