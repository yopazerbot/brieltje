/**
 * The one thing the Use key does now, and the line at the bottom of the screen that says so.
 *
 * Several things can be at hand at once: a player you may tag beside a parked car, the notice board by the bench you sit
 * on. The key and the line each worked out for themselves which of them goes first, and in 41 of 409 pairs they came to
 * another answer: the line named the one and E did the other, or both at once (25 Dec 2026). Now main.ts hands over each
 * thing at hand with its line and what E does with it, together, and this picks one for both.
 *
 * A new thing to use: a name in ORDER, and its entry in main.ts's `hand`.
 */
export const ORDER = [
  'portal', // the list of places on a portal, with keys of its own (ui/travel.ts)
  'tag', // a party game: the player you caught up with
  'help', // Zombies: a teammate down (the key held)
  // Out of what you are in, or off what you are on, before anything beside it.
  'heliOut',
  'carOut',
  'riderOff',
  'horseOff',
  'bikeOff',
  'seat', // a bench, a swing, a game of darts or pool
  'door',
  'ball',
  'treat', // the Christmas market: a mug over the counter, or a table to put it down on
  'stall', // Zombies: what you face on the market stall
  'supply', // Attack and defend: a crate or a vehicle of your side
  'street', // one of the village's own cars
  'car',
  'horse',
  'bike',
  'heli',
  'rider', // someone riding by at a walk, to sit behind: after what you can ride that stands still, which you walked up to on purpose
  'sint',
  'church', // a candle on the church's stand, the rope of its bell
  'board',
  'poster', // by the door of the hall beside the school: the game night's sign-up page
  'swing',
  'game',
  'bench',
  // Only a line, about other keys.
  'ladder',
  'sip',
  'ways', // a ladder to a roof, a rope between two; the cat up there
  'mat',
] as const;
export type Thing = (typeof ORDER)[number];

export interface AtHand {
  /** Its line at the bottom of the screen ('' once you know its keys). */
  line: () => string;
  /** What E does with it; false: nothing after all, the press is left for what you carry. Left out: only the line, which says why not (a full car, a taken bike). */
  use?: () => boolean | void;
  /** A click does it too (where a click doesn't shoot). */
  click?: boolean;
}
export type Things = { [K in Thing]?: AtHand | null | false | '' };

/** Of all that is at hand the one thing E is for: the first of ORDER that can be used; when none can, the first with a line. */
export function atHand(near: Things): AtHand | null {
  let mute: AtHand | null = null;
  for (const thing of ORDER) {
    const h = near[thing];
    if (!h) continue;
    if (h.use) return h;
    mute ??= h;
  }
  return mute;
}
