import { footstep, type Surface } from './footsteps';
import type { Part } from './handling';
import { hands, ready } from './handlingSound';
import { FALL, hardFall } from '../shared/falls.mjs';

/**
 * What a body does, heard as it does it (25 Dec 2026). Measured in a new player's first minutes: crouching, standing up,
 * getting on a horse or a bike and off again made no sound at all, a jump only as you came down (0.6 s after the key), a
 * car only as its door fell shut (0.9 s). Now the foot pushes off, the clothes move, the saddle takes your weight, the
 * bike's stand clicks up and the door's handle is the first thing you hear. Soft: under a running step, all of it.
 *
 * `at`: another one's, from where they are; nothing of it is sent (net/avatars.ts reads it off how they move).
 */
type At = { x: number; y: number; z: number };
const LOUD = 0.34;

/** One of them, `loud` 1 as it is meant; gives back how to break it off. */
export const act = (part: Part, loud = 1, at?: At, late = 0): (() => void) | null => hands([{ at: late, part }], LOUD * loud, at);

/** Made ahead, so the first one doesn't cost a frame. */
export const readyBody = (): void => ready(['leap', 'landing', 'thud', 'huff', 'crouch', 'rise', 'handle', 'belt', 'saddleUp', 'saddleOff', 'tumble', 'stand', 'standDown', 'halt', 'mapOut', 'mapAway']);

/** Off the ground: a foot pushes, your clothes go with you. */
export function takeOff(on: Surface, at?: At): void {
  footstep(on, 0.5, at);
  act('leap', 1, at);
}

/** Down again at `speed` m/s: one foot, the other right after it, and from a real jump on the weight of you; `rolled`: over your shoulder and up. */
export function touchDown(on: Surface, speed: number, at?: At, rolled = false): void {
  const loud = Math.min(1, speed / 6);
  footstep(on, loud, at);
  footstep(on, loud * 0.75, at, 0.035 + Math.random() * 0.03);
  if (speed > 2.8 && on !== 'water' && on !== 'swim') act('landing', Math.min(1.7, 0.6 + (speed - 2.8) / 4), at);
  if (rolled) act('tumble', 1, at, 0.05);
  else fell(on, (speed * speed) / (2 * FALL.g), at);
}

/** From higher up than costs nothing (`m`, shared/falls.mjs): all your weight on what you land on, a hand after it, and the air it knocks out of you. */
function fell(on: Surface, m: number, at?: At): void {
  if (m <= FALL.free || on === 'water' || on === 'swim') return;
  const hard = hardFall(m);
  act(on === 'wood' ? 'boards' : on === 'metal' ? 'plate' : 'thud', 1.5 + 1.1 * hard, at);
  act('huff', (at ? 0.3 : 0.45) + 0.45 * hard, at, 0.06);
}

/** Setting off from a stand: the foot that pushes, before the first step lands (0.4 s later). */
export function setOff(on: Surface): void {
  footstep(on, 0.13);
  act('leap', 0.4);
}

/** Onto a horse or a bike, or off it: your own feet come down beside it at the end. */
export function saddled(what: 'horse' | 'bike', up: boolean, at?: At): void {
  if (what === 'horse') act(up ? 'saddleUp' : 'saddleOff', 1, at);
  else act(up ? 'stand' : 'standDown', 1, at, up ? 0 : 0.2);
}
