// A player's own look, chosen on the character screen (src/ui/character.ts): the body, the skin, the clothes and their
// colours. One short code travels and is kept (with the account: server/accounts.mjs setLook; for a guest on the device),
// and both the server and the page read it with parseLook here, so only these choices ever reach anyone's screen.
//
// The code is letters each followed by a number: b the body, s the skin, o the outfit, c the outfit's colours, e.g.
// "b0s3o0c2"; and h the hair's colour, left out for the first one (so a code from before there was hair reads the same). A number past a list's end, an unknown letter, a letter twice or anything else: no look (null), and the
// figure is drawn as before a choice (net/avatars.ts: a suit from the name).
//
// Lists only grow at their end (a kept code must keep meaning the same).

/** The bodies; each has its own model (tools/player.py) on one skeleton, so every movement is shared. */
export const BODIES = ['man', 'woman'];
/** Skin tones, light to dark (sRGB). */
export const SKINS = ['#f3d6c4', '#e2b597', '#c99572', '#a87c62', '#7b5440', '#4e3327'];
/**
 * The outfits; each is clothes of its own on every body. The first goes by the game: everyday clothes in Explore, combat
 * gear in a fight. (It was "combat", the only one there was and kept for everybody who closed the screen, until 23 Dec 2026.)
 */
export const OUTFITS = ['auto', 'everyday', 'combat'];
/** The outfits' colours: the cloth (main) and what is darker on it (dark: the gear, the trim). The first four are the old suits. */
export const SUITS = [
  { main: '#4b4c3b', dark: '#25261f' }, // olive
  { main: '#5a4632', dark: '#2a241d' }, // brown
  { main: '#8a7a5a', dark: '#4a4232' }, // sand
  { main: '#3a3d42', dark: '#121212' }, // charcoal
  { main: '#2f3b52', dark: '#151b26' }, // navy
  { main: '#5b2f33', dark: '#261416' }, // maroon
  { main: '#7d8287', dark: '#3b3e42' }, // light grey
  { main: '#c6c0b2', dark: '#5c584f' }, // stone
];
/** The hair's colours (sRGB): what shows of it under the helmet (short at the back and the sides, and the woman's tail). */
export const HAIRS = ['#3b2a1e', '#15110f', '#6f4a2c', '#b8925a', '#8a3a1e', '#a3a29d'];
const LISTS = { b: BODIES, s: SKINS, o: OUTFITS, c: SUITS, h: HAIRS };
/** Before a choice: the suit is the name's (net/avatars.ts), the rest these. */
export const FIRST = { body: 0, skin: 3, outfit: 0, suit: 0, hair: 0 };

/** The look in `code`, or null when it is not one (see above). */
export function parseLook(code) {
  if (typeof code !== 'string' || code.length > 24 || !/^(?:[a-z]\d{1,2})+$/.test(code)) return null;
  const got = {};
  for (const [, k, n] of code.matchAll(/([a-z])(\d{1,2})/g)) {
    const list = LISTS[k];
    const i = Number(n);
    if (!list || k in got || i >= list.length || String(i) !== n) return null;
    got[k] = i;
  }
  if (!('b' in got && 's' in got && 'o' in got && 'c' in got)) return null;
  return { body: got.b, skin: got.s, outfit: got.o, suit: got.c, hair: got.h ?? 0 };
}

/** The code of a look (its numbers are taken as they are: give parseLook's or FIRST's). */
export function lookCode(l) {
  return `b${l.body}s${l.skin}o${l.outfit}c${l.suit}${l.hair ? `h${l.hair}` : ''}`;
}
