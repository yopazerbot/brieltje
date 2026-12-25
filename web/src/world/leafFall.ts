/**
 * The hazel's last yellow leaves fall with the trees' (25 December 2026: some twenty flat yellow leaves hung on every
 * bush until spring, and at night they were the brightest things in the wood). The model has them in one shape with its
 * twigs and its catkins (tools/undergrowth.py `hazel`), so a leaf is told by its colour. As the wood's models come in, as
 * large a share of them is left out as the trees are bare (world/season.ts leafYear `bare`): by December just the stems
 * and the catkins stand. Plain arrays, for the test.
 */

/** How many of a crown's `triangles`, two a leaf, are still drawn with the year this `bare`: for leaves that lie in their shape in no order. */
export const leavesLeft = (triangles: number, bare: number): number => 2 * Math.round((triangles / 2) * (1 - bare));

/** Whether a corner is a yellow leaf's: brighter than a twig, and yellower than a catkin (linear colour). */
export const isLeaf = (r: number, g: number, b: number): boolean => r > 0.15 && g < r * 0.82 && b < r * 0.28;

/** The corners of a shape's triangles without the fallen leaves': `position` and `color` three numbers a corner, `bare` 0 (all hang) to 1 (none). */
export function withoutFallen(position: ArrayLike<number>, color: ArrayLike<number>, index: ArrayLike<number>, bare: number): number[] {
  const out: number[] = [];
  const leafy = (i: number) => isLeaf(color[3 * i], color[3 * i + 1], color[3 * i + 2]);
  const spot = (i: number) => `${position[3 * i].toFixed(4)},${position[3 * i + 1].toFixed(4)},${position[3 * i + 2].toFixed(4)}`;
  // The triangles of one leaf hang together by their corners' places: each place knows the leaf it is part of.
  const part = new Map<string, string>();
  const leaf = (k: string): string => {
    let at = k;
    for (let up = part.get(at); up !== undefined && up !== at; up = part.get(at)) at = up;
    return at;
  };
  const leaves: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    if (!(leafy(a) && leafy(b) && leafy(c))) {
      out.push(a, b, c);
      continue;
    }
    leaves.push(t);
    const roots = [a, b, c].map((i) => {
      const k = spot(i);
      if (!part.has(k)) part.set(k, k);
      return leaf(k);
    });
    part.set(roots[1], roots[0]);
    part.set(leaf(roots[2]), leaf(roots[0]));
  }
  // Which fall first: a number of each leaf's own, from its place.
  const number = (k: string): number => {
    let h = 2166136261;
    for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
  for (const t of leaves) if (number(leaf(spot(index[t]))) >= bare) out.push(index[t], index[t + 1], index[t + 2]);
  return out;
}
