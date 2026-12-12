/**
 * Whether this is a phone or tablet, in one place: the graphics settings, the memory a start may take and the sizes of
 * what is fetched follow it (main.ts, the world's modules). Read once, as the page loads.
 *
 * A coarse pointer: a touch screen is the main way in. An iPad's Safari says it is a Mac and, with a trackpad or a
 * mouse attached, answers the media query with a fine pointer; it still has an iPad's memory, so it counts as a tablet
 * by its touch points (the test start.ts uses for its full-screen corner). A Mac has no touch points, and a laptop
 * with a touch screen doesn't say it is a Mac: both stay computers. In Node (the tests) it is false.
 */
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** An iPad whose Safari says it is a Mac (iPadOS 13 and later), with or without a trackpad. */
export const ipad = typeof navigator === 'object' && navigator.maxTouchPoints > 1 && /Macintosh|iPad/.test(navigator.userAgent ?? '');

/** A phone or tablet. */
export const phone = coarse || ipad;
