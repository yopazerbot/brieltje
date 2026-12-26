/**
 * What the zombies look like: the plain figures every page has (Low), the real-looking ones (world/horde.ts), and in some waves
 * a crew in place of either: the beach crew (world/beach.ts, on Low world/beachLow.ts) or the night shift (world/ward.ts,
 * world/wardLow.ts). Which wave has which crew is said by the server, alone by the page's own game (shared/crews.mjs). Each has
 * files of its own, fetched during the wave before.
 */
import type { Crew } from '../../shared/crews.mjs';

export type { Crew };
export type Look = 'plain' | 'real' | Crew | `${Crew}Low`;

/** A crew's figures for this preset. */
export const figuresOf = (crew: Crew, low: boolean): Look => (low ? `${crew}Low` : crew);

/** How many prints and colours the beach crew's clothes come in (world/beach.ts; on Low one), and which one it has on that comes in this wave. */
export const PRINTS = 4;
export const printOf = (wave: number): number => (wave >> 1) % PRINTS;

/** A game of Zombies as far as their clothes go: the wave, whether it is on (else the break after it), its crew and the next one's. */
export interface Dressed {
  wave: number;
  on: boolean;
  crew?: readonly Crew[];
  next?: readonly Crew[];
}

/**
 * Who they are dressed as, wave after wave. They change in the break only, once nobody is to be seen any more, the last fallen
 * one gone too: never a zombie in sight. A crew whose files are not in by the time its wave begins doesn't come: that wave is
 * the usual zombies', to its end.
 */
export class Clothes {
  /** Worn now: none (the usual ones), a crew, or two in one wave. */
  worn: readonly Crew[] = [];
  /** The wave they are dressed for. */
  for = 0;
  private wave = -1;
  private on = false;
  /** Another wave in the middle of one (the admin chose it): the old ones are on their way out, the new ones not there yet. */
  private swept = false;

  /** `there`: a crew's figures are in and ready to be drawn on this preset; `seen`: a zombie is drawn. Gives whose files to fetch. */
  step(game: Dressed | null, there: (crew: Crew) => boolean, seen: boolean): readonly Crew[] {
    if (!game) {
      this.worn = [];
      this.wave = -1;
      this.on = this.swept = false;
      return [];
    }
    if (this.worn.some((c) => !there(c))) this.worn = this.worn.filter(there); // another preset, without them
    const begins = game.on && (!this.on || game.wave !== this.wave);
    this.swept = game.on && (this.swept || (begins && this.on));
    if (!seen && (begins || this.swept || !game.on)) {
      this.worn = ((game.on ? game.crew : game.next) ?? []).filter(there);
      this.for = game.wave + (game.on ? 0 : 1);
      this.swept = false;
    }
    this.wave = game.wave;
    this.on = game.on;
    return game.next ?? [];
  }
}

/** Of two crews in one wave, whose a kind of zombie is (its number, world/zombies.ts KINDS): each has some of the slight and some of the broad ones. */
export const crewOfKind = (worn: readonly Crew[], kind: number): Crew | null => worn[worn.length > 1 ? (kind >> 1) % 2 : 0] ?? null;
