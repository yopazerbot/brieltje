/**
 * How bare a crown is by the date, and the two times of the year in which half of a tree's cards show nothing at all:
 * in winter its leaves, in summer its bare twigs. The shaders fold such cards to a point (world/leafCards.ts), but they
 * still went to the graphics chip corner by corner, in the view, in the sun's shadow maps and in what the windows mirror.
 */

/** A crown that has lost more of its leaves than this has its leaf cards folded away. */
export const LEAVES_GONE = 0.97;
/** A crown that has lost less than this shows none of its bare twigs. */
export const TWIGS_FROM = 0.08;
/** How many of the leaves have fallen by the end of November (world/season.ts leafYear); after that all of them go. */
const NOVEMBER = 0.62;
/** What a crown keeps at most: the odd leaf. */
const BAREST = 0.985;

/**
 * How bare a crown is (0 to BAREST): `turned` 0 to 1 says how early it turns (from the tree's place), `bare` how far the
 * year is (world/wind.ts `bare`). The same sum as the leaf shaders' (world/leafCards.ts crownBareGlsl).
 */
export function crownBare(turned: number, bare: number): number {
  return bare <= NOVEMBER ? turned * bare : turned * NOVEMBER + (BAREST - turned * NOVEMBER) * ((bare - NOVEMBER) / (1 - NOVEMBER));
}

/** Whether every crown has its leaf cards folded away (the latest to turn is the last to lose them). `cap`: at most this much of the date's fall. */
export const noLeaves = (bare: number, cap = 1): boolean => crownBare(0, Math.min(bare, cap)) > LEAVES_GONE;
/** Whether no crown shows a bare twig (the first to turn is the first to show them). */
export const noTwigs = (bare: number): boolean => crownBare(1, bare) <= TWIGS_FROM;
