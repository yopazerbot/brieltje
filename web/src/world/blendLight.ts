/**
 * Light that is a product of a mood's numbers (the sky's light times its gain times `fill`, the bakes' scale times
 * `bakeFill` times `fill`, the hemisphere's colour times its strength) blended between two moods as one number each:
 * each mood's product first, then the blend. Blending the factors apart and multiplying after made the product
 * peak in the middle of a blend (night to sunny: the street's foreground 1.74 times its end, review of 3 Dec 2026),
 * a milky minute at every dawn on Auto. A blend of products stays between the two moods' own.
 *
 * No graphics in here, so tests run it as is (blendLight.test.mjs).
 */

/** The product of `a`'s numbers blended `k` of the way to the product of `b`'s. */
export function blendProduct(a: readonly number[], b: readonly number[], k: number): number {
  let pa = 1;
  let pb = 1;
  for (const v of a) pa *= v;
  for (const v of b) pb *= v;
  return pa + (pb - pa) * k;
}

/** As blendProduct, but the factors blended apart and multiplied after (how it was: for the tests' comparison). */
export function productOfBlends(a: readonly number[], b: readonly number[], k: number): number {
  let p = 1;
  for (let i = 0; i < a.length; i++) p *= a[i] + (b[i] - a[i]) * k;
  return p;
}
