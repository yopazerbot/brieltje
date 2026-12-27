/**
 * Our lines in three.js' own shader text (a material's onBeforeCompile). A piece of text that is not there is replaced by
 * nothing, without a word: after a new three.js a surface then loses its look and nobody hears of it.
 * world/shaderText.test.mjs holds every text we look for against the installed three.js.
 */

/** In development and in the tests a text that is gone stops everything; in the live game it is said once and the surface goes without. */
const STRICT = import.meta.env?.DEV !== false;
const said = new Set<string>();

/** three.js no longer has the text for `what`. */
export function textGone(what: string): void {
  const word = `${what}: three.js' shader text changed (world/shaderText.ts)`;
  if (STRICT) throw new Error(word);
  if (!said.has(word)) console.warn(word);
  said.add(word);
}

/** `text.replace(from, to)` that says so when `from` isn't in it (`what` goes missing then): for a text inside three's own chunks. */
export function mustReplace(text: string, from: string | RegExp, to: string, what: string): string {
  if (typeof from === 'string' ? !text.includes(from) : !from.test(text)) textGone(what);
  return text.replace(from, to);
}

/**
 * Left behind by a surface that works out its own normal in the place of three's `normal_fragment_maps`: where what comes
 * after the normal goes (the wet: world/wetGround.ts). The surface's own code can come in before the wet is asked for or
 * after it, and the wet lies on it either way.
 */
export const NORMAL_DONE = '// the normal is done';
