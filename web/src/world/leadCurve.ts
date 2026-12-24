/** How a dog's lead hangs, apart from the drawing (world/leads.ts), so it can be tested on its own. */

/** m: the shortest and the longest a lead is held */
const LEAD_M = [0.95, 1.8] as const;
/** The walker takes up the slack: a hand's width longer than the way to the dog, so it hangs over the dog's back and not between its legs. */
export const leadLength = (d: number): number => Math.min(LEAD_M[1], Math.max(LEAD_M[0], d + 0.07));
export type P3 = [number, number, number];

/** How long an arc (a parabola) is that spans `d` and hangs `s` in the middle. */
function arc(d: number, s: number): number {
  const b = (4 * s) / d;
  return b < 1e-3 ? d : (d / 2) * (Math.sqrt(1 + b * b) + Math.asinh(b) / b);
}

/** How far the middle of a line of length `len` hangs below the straight one between two ends `d` apart. */
export function sagOf(d: number, len = leadLength(d)): number {
  if (d >= len || d < 1e-3) return d < 1e-3 ? len / 2 : 0;
  let [lo, hi] = [0, len / 2];
  for (let i = 0; i < 12; i++) {
    const s = (lo + hi) / 2;
    if (arc(d, s) < len) lo = s;
    else hi = s;
  }
  return (lo + hi) / 2;
}

/** `n` + 1 points from the hand to the collar, hanging, and lying on the ground where it would hang lower. */
export function hang(hand: P3, collar: P3, floor: number, n: number, out: P3[] = []): P3[] {
  const sag = sagOf(Math.hypot(collar[0] - hand[0], collar[1] - hand[1], collar[2] - hand[2]));
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p = (out[i] ??= [0, 0, 0]);
    for (let c = 0; c < 3; c++) p[c] = hand[c] + (collar[c] - hand[c]) * u;
    p[1] = Math.max(Math.min(p[1], floor + 0.012), p[1] - sag * 4 * u * (1 - u));
  }
  out.length = n + 1;
  return out;
}
