import { DROP_MS } from '../../shared/churchParty.mjs';

/**
 * The hidden party in the church, as a running order: what is lit, what hangs and who is there `t` seconds after the lever
 * went over, and `off` seconds after it came back. The turn is the joke, so it has its own time: a clunk, the lamps die from
 * the doors to the altar, a second of silence with only the candles left, an organ, the mirror ball comes down in one white
 * beam, the priest shows as a shape behind the decks, and then the beat. Back is shorter: the record is held, all goes dark,
 * and when the lamps come up again everybody is gone.
 */

/** s: the lamps go out, the organ comes in, the ball comes down, the beat */
const DIES = 0.15;
const DEAD = 1.05;
const ORGAN = 2.2;
const BALL = 3;
export const BEAT = DROP_MS / 1000;
/** s after the lever is back: the lights out, the lamps up again (from the altar to the doors), and all as it was */
const HELD = 0.32;
const LIGHT = 1.7;
const LIT = 3.1;
export const OVER = 5;
/** What is left of the ordinary light, so that nobody walks into a chair */
const LEFT = 0.035;
/** m along the church: beyond the doors, beyond the choir */
const DOORS = -20;
const APSE = 17;
/** The lamps hang in so many banks */
const BANKS = 4;

export interface Show {
  /** The ordinary light: the share of it left towards the doors and towards the altar, and where along the church the one becomes the other (m) */
  doors: number;
  altar: number;
  edge: number;
  /** The party's colours, its moving lamps, the white beam on the ball, the lamp on the priest (0 to 1) */
  party: number;
  spots: number;
  pin: number;
  priest: number;
  /** The mirror ball: 0 up in the vault, 1 down; the mist; the light behind the windows; the people */
  ball: number;
  mist: number;
  panes: number;
  people: number;
  /** The altar is the DJ's */
  decks: boolean;
  /** Something of it is still to be seen */
  any: boolean;
}

export const nothing = (): Show => ({ doors: 1, altar: 1, edge: DOORS, party: 0, spots: 0, pin: 0, priest: 0, ball: 0, mist: 0, panes: 0, people: 0, decks: false, any: false });

const soft = (x: number): number => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
/** `k` of the way along the church, a bank of lamps at a time. */
const banks = (k: number): number => {
  const n = Math.min(BANKS, Math.max(0, k) * BANKS), i = Math.floor(n);
  return DOORS + ((APSE - DOORS) * (i + soft((n - i) * 2.2))) / BANKS;
};

/** `t`: s since it began (it stays what it was when `off` counts on); `calm`: less movement is chosen, so the light only fades. */
export function showAt(t: number, off: number | null, calm: boolean, out: Show): Show {
  const o = off ?? 0, slow = calm ? 3 : 1, stay = off === null ? 1 : 1 - soft((o - HELD) / (0.45 * slow));
  out.party = soft((t - BEAT + 0.12) / (0.5 * slow)) * stay;
  out.spots = soft((t - BEAT + 0.05) / (0.35 * slow)) * stay;
  out.pin = soft((t - BALL) / 0.8) * (1 - 0.6 * soft((t - BEAT) / 0.5)) * stay;
  out.priest = (0.3 * soft((t - 4.3) / 0.9) + 0.7 * soft((t - BEAT + 0.05) / (0.35 * slow))) * stay;
  out.panes = (0.22 * soft((t - ORGAN) / 1.6) + 0.78 * soft((t - BEAT + 0.12) / (0.5 * slow))) * stay;
  out.ball = soft((t - BALL) / 2.9) * (off === null ? 1 : 1 - soft((o - 0.9) / 3.6));
  out.mist = soft((t - ORGAN) / 7) * (off === null ? 1 : 1 - soft((o - 0.4) / 2.6));
  out.people = soft((t - 1.35) / 0.55) * (off === null ? 1 : 1 - soft((o - 0.72) / (0.4 * slow)));
  out.decks = t > 1.6 && (off === null || o < 1.35);
  if (calm) {
    out.doors = out.altar = 1 + (LEFT - 1) * soft((t - DIES) / 1.5) * (off === null ? 1 : 1 - soft((o - LIGHT) / 2));
    out.edge = DOORS;
  } else if (off === null || o < LIGHT) {
    out.doors = LEFT;
    out.altar = off === null ? 1 : LEFT;
    out.edge = banks((t - DIES) / (DEAD - DIES));
    if (off !== null) out.doors = out.altar = LEFT + (1 - LEFT) * (1 - soft((t - DIES) / (DEAD - DIES))) * (1 - soft(o / 0.5));
  } else {
    out.doors = LEFT;
    out.altar = 1;
    out.edge = banks(1 - (o - LIGHT) / (LIT - LIGHT));
  }
  out.any = off === null ? t >= 0 : o < OVER;
  if (!out.any) Object.assign(out, nothing());
  return out;
}
