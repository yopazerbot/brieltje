/**
 * A car's seat on the page when people play together (main.ts getIn and the server's 'car' message; server/game.mjs
 * enterCar decides who sits where).
 *
 * The page asks for a seat and waits for the server's word. It waits SEAT_WAIT_MS at most: a refusal comes as the car
 * as it is (no seat for this page) and looks just like news of someone else getting in, so only a full car or the time
 * ends the wait early. Before, any news of the car ended it: when two got in at once, the first message (the other one
 * at the wheel) ended the wait, the second (this page in the passenger's seat) came "not asked for", and the page gave
 * the seat back with an 'out' the server then dropped (its 300 ms between car messages). The page stood on foot while
 * the server kept it in the car: its walk dragged the car along, or it stayed pinned in it, and once put out it ran on
 * under the ground on everyone's screen (the game night's "one stayed behind under the ground").
 */

/** ms the page waits for the server's answer to its 'in' (a round trip and more on a busy evening's network). */
export const SEAT_WAIT_MS = 1500;

/** What the page has, and what the server says of one car's seats. */
export interface SeatNews {
  /** The server has this page at the car's wheel */
  driver: boolean;
  /** The server has this page in the car's passenger seat */
  passenger: boolean;
  /** Both seats taken (by anyone) */
  full: boolean;
  /** The car is the one the page sits in or asked for */
  ours: boolean;
  /** The page drives */
  driving: boolean;
  /** The page rides along */
  riding: boolean;
  /** The page still waits for its answer about this car (SEAT_WAIT_MS not past) */
  waiting: boolean;
}

/**
 * What the page does with the news: start driving or riding (the seat it asked for), give back a seat it never asked
 * for (an old connection's), get out (the server took its seat: a death, a respawn, a home's gate), stop waiting (the car
 * is full of others), or nothing.
 */
export type SeatStep = 'drive' | 'ride' | 'giveBack' | 'out' | 'stopWaiting' | 'none';

export function seatStep(n: SeatNews): SeatStep {
  if (n.driver || n.passenger) {
    if ((n.driver && n.driving) || (n.passenger && n.riding)) return 'none'; // as it is
    if (!n.waiting) return 'giveBack';
    return n.driver ? 'drive' : 'ride';
  }
  if (!n.ours) return 'none';
  if (n.driving || n.riding) return 'out';
  return n.waiting && n.full ? 'stopWaiting' : 'none';
}

/** m: a car this far under the ground under it, for SUNK_S on end, puts its passenger out (main.ts, riding along). */
export const SUNK_M = 1.5;
/** s a car must stay sunk before its passenger is put out: never for a moment's lag between two of its states. */
export const SUNK_S = 1;

/** How long the car ridden in has been well under the ground (SUNK_M); `step` says when to get out. */
export class Sunk {
  private t = 0;
  /** `depth`: m the car is under the ground under it (negative: over it). True once it stayed sunk SUNK_S. */
  step(dt: number, depth: number): boolean {
    this.t = depth > SUNK_M ? this.t + Math.max(0, dt) : 0;
    return this.t >= SUNK_S;
  }
  reset(): void {
    this.t = 0;
  }
}
