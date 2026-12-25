import type { Part, Work } from '../handling';
import type { DoorSpec } from './houseData';

/**
 * Doors, heard (25 Dec 2026). Not one of them made a sound: not your own, not a friend's behind you, and not the café's
 * door that a zombie shoves open. Now the lever goes down and the latch lets go as you open one, a dry hinge creaks on
 * some of them (always the same ones), and it falls shut with its weight. One to the street is heavier, a glass one rolls
 * and stops, a garage door rattles up sheet by sheet, a low gate flaps. A zombie throws it open against the wall.
 *
 * What is heard when, in here (doorSound.test.mjs); the sounds themselves are worked out in handling.ts. Which door moves is
 * already known to the page (world/doors.ts onMove): nothing more is sent, and a home's inside doors are heard only by who is
 * told of them (server/game.mjs broadcastHome).
 */
export type DoorKind = 'inside' | 'front' | 'slide' | 'roll' | 'flap';
/** It sets off to open or to shut, it is open, it is shut, or a zombie throws it open */
export type DoorDoes = 'opens' | 'shuts' | 'open' | 'shut' | 'shoved';

export function kindOf(spec: Pick<DoorSpec, 'panels' | 'both'>): DoorKind {
  if (spec.both) return 'flap';
  if (spec.panels.some((p) => p.lift)) return 'roll';
  if (spec.panels.some((p) => p.slide && (p.slide[0] || p.slide[1]))) return 'slide';
  return spec.panels.some((p) => p.outside) ? 'front' : 'inside';
}

/** Whether this inside door has a dry hinge: one in three, always the same ones. */
export function creaks(id: string): boolean {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 3 === 0;
}

/** What is heard; `from`: how far open it was as it set off (half way there is no latch to let go). */
export function doorWorks(kind: DoorKind, does: DoorDoes, dry: boolean, from: number): Work[] {
  const at = (part: Part, s = 0): Work => ({ part, at: s });
  if (does === 'shoved') return [at('shoved')];
  if (kind === 'slide') return does === 'opens' || does === 'shuts' ? [at('glide')] : [at('glideEnd')];
  if (kind === 'roll') return does === 'opens' || does === 'shuts' ? [at('sheets')] : [at('sheetsEnd')];
  if (kind === 'flap') return does === 'opens' || does === 'shuts' ? [at('flap')] : does === 'shut' ? [at('flapEnd')] : [];
  if (does === 'open') return [];
  if (does === 'shut') return [at(kind === 'front' ? 'frontShut' : 'leafShut')];
  if (does === 'shuts') return dry ? [at('hingeBack', 0.12)] : [];
  const lets = from < 0.02 ? [at(kind === 'front' ? 'bolts' : 'lever')] : [];
  return dry ? [...lets, at('hinge', 0.16)] : lets;
}

/** How loud: the thud of a door over its lever, and a zombie's shove so that you look round at it. In your own hands (`mine`) softer than one across the room. */
export const doorLoud = (does: DoorDoes, mine = false): number => (does === 'shoved' ? 1.9 : does === 'shut' ? (mine ? 0.42 : 0.75) : mine ? 0.34 : 0.62);
/** m: a door is heard this far; one thrown open further */
export const doorFar = (does: DoorDoes): number => (does === 'shoved' ? 45 : 18);
/** Its parts, to make ahead as you stand before it. */
export const doorParts = (kind: DoorKind, dry: boolean): Part[] => (['opens', 'open', 'shuts', 'shut'] as const).flatMap((d) => doorWorks(kind, d, dry, 0).map((w) => w.part));
