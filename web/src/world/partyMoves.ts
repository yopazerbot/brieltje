import { clapped } from '../toys/partyTune';
import { lot } from './fright';

/**
 * What each of the café's guests does on the floor when there is a party in the Sparrenhof's hall, bar by bar: which of the
 * recorded dances (tools/dances.py), from where in its loop, left for right or not, and when they clap along instead. All
 * of it follows from the beat alone, so it is the same on every page. No two do the same at once: everybody has a few
 * dances of their own, goes on to the next at a bar of their own, and is a little behind the beat, each by as much; and
 * those who share a dance are at different bars of it.
 */
export interface Move {
  clip: string;
  flip: boolean;
  /** Bars its loop is ahead */
  shift: number;
  /** Clapping along: whose hands */
  hands: 'clapA' | 'clapB' | null;
}

/** Bars before somebody goes on to another dance */
const PHRASE = 8;
/** By guest (shared/party_guests.json): their dances in turn, the bar they change at, how far behind the beat (s) */
const OWN: readonly (readonly [dances: readonly string[], bar: number, late: number])[] = [
  [['swing', 'step', 'rock'], 1, 0.05],
  [['easy', 'calm', 'cool', 'step'], 5, 0.02],
  [['wild', 'silly', 'calm'], 3, 0.07],
  [['jump', 'silly', 'step'], 6, 0.04],
  [['cool', 'easy', 'wild'], 2, 0.03],
  [['step', 'loose', 'calm', 'swing'], 7, 0.09],
  [['silly', 'jump', 'easy'], 4, 0.06],
  [['step', 'jump', 'silly'], 0, 0.02],
  [['calm', 'cool', 'silly', 'easy'], 6, 0.05],
  [['rock', 'step', 'swing'], 3, 0.03],
  [['loose', 'swing', 'step'], 5, 0.07],
  [['step', 'rock', 'loose'], 1, 0.08],
];
/** Who has a dance, in turn. */
const WHO = new Map<string, number[]>();
OWN.forEach(([list], id) => list.forEach((clip) => WHO.set(clip, [...(WHO.get(clip) ?? []), id])));
/** Who claps like a man, and with whose body: hardly dancing meanwhile */
const CLAPS: readonly ('clapA' | 'clapB')[] = ['clapB', 'clapA', 'clapA', 'clapA', 'clapA', 'clapB', 'clapA', 'clapA', 'clapA', 'clapB', 'clapA', 'clapB'];
/** How many of them clap along, of those who could */
const MANY = 0.5;

/** How far guest `id` is behind the beat (s). */
export const late = (id: number): number => OWN[id]?.[2] ?? 0.04;

/** What guest `id` does in bar `bar` of the evening. */
export function moveOf(id: number, bar: number, winter: boolean): Move {
  const [list, own] = OWN[id] ?? OWN[0];
  const n = Math.floor((bar + own) / PHRASE), beat = bar * 4;
  if (clapped(winter).some(([a, b]) => beat >= a && beat < b) && lot(id, 100 + Math.floor((bar + (id % 4)) / 4)) < MANY) return { clip: id % 3 ? 'calm' : 'step', flip: lot(id, 7) < 0.5, shift: Math.floor(lot(id, 8) * 10), hands: CLAPS[id] ?? 'clapA' };
  const clip = list[n % list.length], i = WHO.get(clip)!.indexOf(id);
  return { clip, flip: Math.floor(i / 2) % 2 > 0, shift: i * 3, hands: null };
}

/** The dances you have (shared/danceFloor.mjs DANCES), in turn: the recording, and whether you clap along to it. */
export const YOURS: readonly (readonly [clip: string, claps?: boolean])[] = [['step'], ['swing'], ['easy'], ['rock'], ['cool'], ['loose'], ['wild'], ['calm', true]];

/** What guest `id` dances with somebody who does `YOURS[d]`: as they do, in a mirror and elsewhere in it. */
export function partnerOf(id: number, d: number): Move {
  const [clip, claps] = YOURS[d] ?? YOURS[0];
  return { clip, flip: true, shift: 4 + (id % 3) * 2, hands: claps ? (CLAPS[id] ?? 'clapA') : null };
}

/** How the hands go from clap to clap, `x` of the way from one to the next (0 to 1), as part of a recorded clap: open at once, wide for a while, and together faster and faster. */
export function clapAt(x: number): number {
  if (x < 0.45) return 0.5 * Math.sin((x / 0.45) * (Math.PI / 2));
  if (x < 0.78) return 0.5 + 0.06 * ((x - 0.45) / 0.33);
  return 0.56 + 0.44 * ((x - 0.78) / 0.22) ** 1.6;
}
