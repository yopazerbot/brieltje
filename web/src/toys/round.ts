/** A table people walk round (toys/pool.ts, kicker.ts): its middle and turn in the world, half its length and width with the room a body needs. */
export interface Round {
  x: number;
  z: number;
  yaw: number;
  half: readonly [number, number];
}
type Spot = [number, number];

/** A place in the world on the table's own plan (along it, across it), and back. */
export const onPlan = (t: Round, x: number, z: number): Spot => {
  const c = Math.cos(t.yaw), s = Math.sin(t.yaw);
  return [(x - t.x) * c - (z - t.z) * s, (x - t.x) * s + (z - t.z) * c];
};
export const offPlan = (t: Round, u: number, v: number): Spot => {
  const c = Math.cos(t.yaw), s = Math.sin(t.yaw);
  return [t.x + u * c + v * s, t.z - u * s + v * c];
};

/** The next point on the way from `a` to `b` round the table (world): `b` itself once nothing is in between. */
export function wayRound(t: Round, a: readonly [number, number], b: readonly [number, number]): Spot {
  const [X, Z] = [t.half[0] - 0.03, t.half[1] - 0.03];
  const [from, to] = [onPlan(t, ...a), onPlan(t, ...b)];
  if (!crosses(from, to, X, Z)) return [b[0], b[1]];
  const C: Spot[] = [[X + 0.03, Z + 0.03], [X + 0.03, -Z - 0.03], [-X - 0.03, -Z - 0.03], [-X - 0.03, Z + 0.03]];
  const far = (p: Spot, q: Spot) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  let best: Spot | null = null;
  let least = Infinity;
  C.forEach((c, i) => {
    // At this corner already: on to what comes after it (or whoever walks slowly turns back just before it, again and again).
    const there = far(from, c) < 0.05;
    if (!there && crosses(from, c, X, Z)) return;
    if (!crosses(c, to, X, Z)) {
      const l = far(from, c) + far(c, to);
      if (l < least) [least, best] = [l, there ? to : c];
    }
    for (const d of [C[(i + 1) % 4], C[(i + 3) % 4]]) {
      const l = far(from, c) + far(c, d) + far(d, to);
      if (!crosses(d, to, X, Z) && l < least) [least, best] = [l, there ? d : c];
    }
  });
  const at = best as Spot | null;
  if (at) return offPlan(t, at[0], at[1]);
  // Inside its edge: straight out of it first.
  return X - Math.abs(from[0]) < Z - Math.abs(from[1]) ? offPlan(t, Math.sign(from[0] || 1) * (X + 0.04), from[1]) : offPlan(t, from[0], Math.sign(from[1] || 1) * (Z + 0.04));
}

/** Whether the straight way from a to b goes through the rectangle ±X, ±Z. */
function crosses(a: Spot, b: Spot, X: number, Z: number): boolean {
  let [t0, t1] = [0, 1];
  for (const [p, d, m] of [[a[0], b[0] - a[0], X], [a[1], b[1] - a[1], Z]]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) >= m) return false;
      continue;
    }
    const [u, v] = [(-m - p) / d, (m - p) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t1 - t0 > 1e-6;
}
