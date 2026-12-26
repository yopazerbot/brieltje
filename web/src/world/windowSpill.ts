/**
 * How much of a lit window's light reaches the ground before it, in plain numbers (world/windowLight.ts draws it).
 *
 * A window is a bright sheet `area` m2 large whose middle is `high` m over the ground. What it lays on the ground `out` m
 * from the wall and `side` m along it falls with the square of the distance and with how flat it comes in, at both ends:
 * area x high x out / r^4. So it is strongest a little way off the wall (0.58 of the window's height), and three metres
 * further there is a fifth of it left.
 */
export const spillAt = (out: number, side: number, high: number, area: number): number => {
  const r2 = out * out + side * side + high * high;
  return (area * high * out) / (r2 * r2);
};

/** Where the patch's corners lie, m from the wall, and how many there are from side to side. */
export const SPILL_OUT = [0.06, 0.6, 1.3, 2.5, 4.4];
export const SPILL_ACROSS = 5;
/** A window that lays less than this on its brightest corner has no patch: one of the small ones high in a wall. */
export const SPILL_LEAST = 0.05;
/** m past the window's sides, at the wall and at the far end. */
const WIDE = [0.5, 2.6];

/**
 * The patch before a window `w` wide whose glass runs from `sill` to `top` m over the ground: for each corner how far along
 * the wall from the window's middle, how far out, and how much light lies there. Its rim has none, so it has no edge.
 */
export function spillPatch(w: number, sill: number, top: number): { side: number; out: number; light: number }[] {
  const high = Math.max(0.6, (sill + top) / 2);
  const area = w * (top - sill);
  const far = SPILL_OUT[SPILL_OUT.length - 1];
  const list: { side: number; out: number; light: number }[] = [];
  for (const out of SPILL_OUT) {
    const half = w / 2 + WIDE[0] + (WIDE[1] - WIDE[0]) * (out / far);
    for (let i = 0; i < SPILL_ACROSS; i++) {
      const t = (i / (SPILL_ACROSS - 1)) * 2 - 1;
      const side = Math.sign(t) * Math.abs(t) ** 1.3 * half;
      // The window's own width, as three strips; and down to nothing over the last of the way.
      const light = [-1, 0, 1].reduce((s, k) => s + spillAt(out, side - (k * w) / 3, high, area / 3), 0);
      const fade = (1 - Math.abs(t) ** 4) * (1 - (out / far) ** 3);
      list.push({ side, out, light: light * fade });
    }
  }
  return list;
}
