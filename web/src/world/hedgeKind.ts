/** A number in each kind's band (beech, privet, hawthorn), for the sprigs' material per kind (world/hedgeCards.ts). */
export const HEDGE_KINDS = [0.2, 0.6, 0.9];

/**
 * Hedges whose kind is known, by the middle of their outline rounded to the metre (model x, z) and the kind's place in
 * HEDGE_KINDS. The tall hedge at (12, -3), towards the house across the side road, is beech or hornbeam: fine oval
 * leaves, clipped, a little yellow in October.
 */
const PINNED_HEDGES: [number, number, number][] = [[12, -3, 0]];

/**
 * A hedge block's kind, 0 to 1 (world/wind.ts HEDGE_YEAR_GLSL: under 0.4 beech, under 0.8 privet, else hawthorn), from the middle of
 * its outline rounded to the metre. Kept on the block (`hedgeKind`), so the pieces left when a car breaks through it
 * (world/breakage.ts: copies of the block with a shorter outline) stay of its kind.
 */
export function hedgeKind(block: { p: [number, number][][] }): number {
  const kept = block as { hedgeKind?: number };
  if (kept.hedgeKind !== undefined) return kept.hedgeKind;
  const ring = block.p[0];
  let x = 0;
  let z = 0;
  for (const [px, pz] of ring) {
    x += px / ring.length;
    z += pz / ring.length;
  }
  const pinned = PINNED_HEDGES.find(([px, pz]) => px === Math.round(x) && pz === Math.round(z));
  if (pinned) return (kept.hedgeKind = HEDGE_KINDS[pinned[2]]);
  const h = Math.abs(Math.sin(Math.round(x) * 12.9898 + Math.round(z) * 78.233) * 43758.5453) % 1;
  // The middle of its kind's band: the block keeps it as a byte (world/houseMeshes.ts), its lumps and sprigs as is, and a
  // value on a band's edge (0.4, 0.8) could fall either side of it after the rounding.
  kept.hedgeKind = HEDGE_KINDS[h < 0.4 ? 0 : h < 0.8 ? 1 : 2];
  return kept.hedgeKind;
}
