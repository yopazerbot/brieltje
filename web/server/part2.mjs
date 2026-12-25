// Part 2 of a game night, for sixteen and older (Yoshi, 25 Dec 2026: the evening's second half has to feel different from
// the children's part). One switch on the host page and a tick for each thing it opens:
//
//   horror    Horror night, in every Zombies game: at the place, the duel, the rooms (web/src/world/horror.ts)
//   hardcore  Hardcore rules, in the games between two teams (HARDCORE below)
//   awards    Dry awards when a game ends (server/dryAwards.mjs)
//   beach     Beach zombies: the horde in swimwear, a file of its own that the pages fetch only then
//   blood     Blood where a shot or a swipe lands (Yoshi: "Blood is ok for 16+"), web/src/world/blood.ts
//
// What holds for all of it:
// - Off when the server starts, every tick too, and never kept over a restart (server/hostKeep.mjs writes nothing of it).
// - Only `part2` of POST /api/host changes it: the admin's session (server.mjs), values checked here (set). No message
//   of a page's socket names it, and nothing a page sends adds it to a game.
// - A game takes what counts for it as it begins (forGame) and only when the host starts it from the host page. Never a
//   game from the menu, a players' Zombies room or free play.
// - A child-friendly game (the look "paint", or none while the house rule is child-friendly) never has any of it, and
//   starting one switches Part 2 off: the children's part is as it always was, also when somebody forgot the switch.
//
// Attack classes: broken access control (one way in, behind the admin's session), parameter tampering (true or false and
// the five names here, nothing else; `__proto__` or any other word is refused), privilege escalation (a player's page
// asking for a game with these flags gets the game without them: the flags are no part of any message it can send).

/** The ticks, in the host page's order. */
export const TICKS = Object.freeze(['horror', 'hardcore', 'awards', 'beach', 'blood']);

/**
 * Hardcore rules, all of them the server's: what a player's full health is, and after how many of their own side somebody
 * brought down in one game their hits on their own side turn on themselves (the usual cure for doing it on purpose).
 */
export const HARDCORE = Object.freeze({ health: 60, ownMost: 2 });

const TEAM_KINDS = new Set(['teams', 'flag', 'assault']);
const ZOMBIE_KINDS = new Set(['zombies', 'duel', 'rooms']);
/** In which games a tick counts. */
const COUNTS = {
  horror: (kind) => ZOMBIE_KINDS.has(kind),
  beach: (kind) => ZOMBIE_KINDS.has(kind),
  hardcore: (kind) => TEAM_KINDS.has(kind),
  awards: (kind) => TEAM_KINDS.has(kind) || ZOMBIE_KINDS.has(kind),
  blood: (kind) => TEAM_KINDS.has(kind) || ZOMBIE_KINDS.has(kind),
};
/** What every page is told of a game's flags (server/modes.mjs view); the awards come with the result. */
const SHOWN = ['horror', 'hardcore', 'beach', 'blood'];

const none = () => Object.fromEntries(TICKS.map((t) => [t, false]));

export class Part2 {
  constructor() {
    this.clear();
  }

  /** Off, every tick with it. */
  clear() {
    this.on = false;
    this.ticks = none();
  }

  /**
   * The host page's `part2` action: `{ on }`, the switch, or `{ tick, value }`, one tick while it is on. Exactly one of the
   * two, with true or false; anything else changes nothing. Returns { ok } or { error, code }.
   */
  set(b) {
    const bad = { error: 'Out of range', code: 'badValue' };
    const flip = b?.on !== undefined;
    if (flip === (b?.tick !== undefined)) return bad;
    if (flip) {
      if (typeof b.on !== 'boolean') return bad;
      if (b.on !== this.on) this.clear(); // on or off: every tick begins off
      this.on = b.on;
      return { ok: true };
    }
    if (!TICKS.includes(b.tick) || typeof b.value !== 'boolean') return bad;
    if (!this.on) return { error: 'Switch Part 2 on first', code: 'part2Off' };
    this.ticks[b.tick] = b.value;
    return { ok: true };
  }

  /** For the host page (and the hall screen's 16+ mark). */
  view() {
    return { on: this.on, ...this.ticks };
  }

  /**
   * What the game of `kind` that begins now plays with: { horror: true, ... }, only what is on and counts in it, or null.
   * `paint`: it is child-friendly for everyone (server/host.mjs); Part 2 ends there.
   */
  forGame(kind, paint) {
    if (paint) this.clear();
    if (!this.on) return null;
    const on = TICKS.filter((t) => this.ticks[t] && COUNTS[t](kind));
    return on.length ? Object.freeze(Object.fromEntries(on.map((t) => [t, true]))) : null;
  }
}

/** The flags of a game's state every page gets: each `true`, or not there at all. */
export const shown = (flags) => (flags ? Object.fromEntries(SHOWN.filter((t) => flags[t] === true).map((t) => [t, true])) : {});

/** What is left of a running game's flags when the host switches Part 2 off: what people see goes at once, its rules stay to its end. */
export function calmed(flags) {
  if (!flags) return null;
  const left = Object.fromEntries(['hardcore', 'awards'].filter((t) => flags[t]).map((t) => [t, true]));
  return Object.keys(left).length ? Object.freeze(left) : null;
}
