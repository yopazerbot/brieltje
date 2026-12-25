// What is played on the Sparrenhof's stage, as the page (web/src/toys/drums.ts, keys.ts) and the server
// (server/toyTables.mjs) both have it: what a message with music may hold, and who sits where. What an instrument sounds
// like is the page's own affair: a message only says which part of it, how hard and when.

/** The kit's parts and the keyboard's voices, by number (toys/bandSynth.ts KIT, VOICES); its keys as every keyboard counts them (60: the middle C). */
export const PARTS = 10;
export const VOICES = 4;
export const KEYS = [36, 96];
/** Sounds in one message at most; ms since the one before, at most (after that it is a rest, and time starts again). */
export const SOUNDS = 12;
export const REST = 60_000;

/**
 * What someone played, out of a message `m`: whole numbers in threes, [which, how hard (1 to 100), ms since the one before].
 * At the drums which: one of the kit's parts. At the keyboard: a key, let go at 0, or one of its voices, chosen.
 * Null when it is anything else.
 */
export function playedOf(m, kind) {
  const v = m?.v;
  if (!Array.isArray(v) || !v.length || v.length % 3 || v.length > 3 * SOUNDS) return null;
  for (let i = 0; i < v.length; i += 3) {
    const [n, hard, ms] = [v[i], v[i + 1], v[i + 2]];
    if (!Number.isInteger(n) || !Number.isInteger(hard) || !Number.isInteger(ms) || hard < 0 || hard > 100 || ms < 0 || ms > REST) return null;
    if (kind === 'drums' ? n < 0 || n >= PARTS || !hard : (n < KEYS[0] || n > KEYS[1]) && (n < 0 || n >= VOICES || !hard)) return null;
  }
  return v.slice();
}

/** The stool behind the drums ('drums'), or the place at the keyboard ('keys'): one at a time. */
export class Seat {
  constructor(kind) {
    this.kind = kind;
    this.players = [];
    /** The keyboard's voice */
    this.voice = 0;
    /** ms when it last sounded */
    this.last = 0;
  }

  find(name) {
    return this.players.find((p) => p.name === name) ?? null;
  }

  join(name, now) {
    if (this.players.length) return false;
    this.players.push({ name });
    this.last = now;
    return true;
  }

  leave(name) {
    if (!this.find(name)) return false;
    this.players = [];
    return true;
  }

  /** What `name` plays, `v` out of playedOf: remembers the voice, for whoever comes near later. */
  play(name, v, now) {
    if (!this.find(name)) return false;
    this.last = now;
    if (this.kind === 'keys') for (let i = 0; i < v.length; i += 3) if (v[i] < VOICES) this.voice = v[i];
    return true;
  }

  step() {
    return false;
  }

  state() {
    return { p: this.players.map((p) => [p.name]), v: this.voice };
  }
}
