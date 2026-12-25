import { DRUMS } from '../../shared/toyPlaces.mjs';
import type { Where } from './bandSound';
import { offPlan, onPlan, wayRound, type Round } from './round';
import type { At } from './tones';

/**
 * The stage in the Sparrenhof's party hall, for what is played there (toys/drums.ts, keys.ts, party.ts): where someone
 * hears it from, who listens, and the way of a player to their place behind an instrument and out again.
 */

/** The hall and the whole building on the drums' own plan (x to their player's right, z towards the player), m; how high the hall is over the stage */
const HALL = [[-5.4, 5.62], [-14.35, 0.97]] as const;
const HOUSE = [[-5.65, 21.3], [-14.6, 1.55]] as const;
const HIGH = [-0.6, 3.2] as const;
const D = { ...DRUMS[0], half: [0, 0] } as Round & { floor: number };

/** Where people stand to listen: in the doors of the hall, along its wall and at the buffet (out of the same plan); their hands in the world */
export const AUDIENCE: readonly At[] = [[5.3, -7.5], [4.6, -5.2], [5.2, -10], [3.2, -6.5], [1.5, -8.5], [-2.5, -7], [4.8, -12], [0.5, -5.5], [-1, -10]].map(([u, v]) => {
  const [x, z] = offPlan(D, u, v);
  return { x, y: D.floor + 1.15, z };
});

/** The hall's two loudspeakers, one on either side of the stage (tools/sparrenhof_things.py), in the world */
export const SPEAKERS: readonly At[] = [2.7, -2.7].map((u) => {
  const [x, z] = offPlan(D, u, -1.2);
  return { x, y: D.floor + 1.1, z };
});
/** When somebody last struck a drum or a key (s, the page's clock): the party's own drums and tune make room for them (toys/partyMusic.ts) */
export const struckAt = { drums: -99, keys: -99 };

/** Where (x, y, z) is: in the hall, elsewhere in the café, or outside it and how far (m). */
export function hearsFrom(x: number, y: number, z: number): [where: Where, off: number] {
  const [u, v] = onPlan(D, x, z);
  const h = y - D.floor;
  const up = Math.max(0, h - HIGH[1], HIGH[0] - h);
  const out = (r: typeof HALL | typeof HOUSE) => Math.hypot(Math.max(0, r[0][0] - u, u - r[0][1]), Math.max(0, r[1][0] - v, v - r[1][1]), up);
  if (!out(HALL)) return ['hall', 0];
  const off = out(HOUSE);
  return [off ? 'out' : 'house', off];
}

/** m/s to one's place and away from it */
const PACE = 2.7;

/** The way to a place behind an instrument that stands in the way: round it, in from behind, and later out to where there is room. */
export class Way {
  /** s on the way so far */
  private t = 0;
  private out: readonly [number, number] | null = null;

  /** `round`: the instrument with the room a body needs; `at`: one's place, `by`: from where one steps in to it (on its plan). */
  constructor(private readonly round: Round, private readonly at: readonly [number, number], private readonly by: readonly [number, number]) {}

  begin(): void {
    this.t = 0;
    this.out = null;
  }

  /** Out again, to the nearest of `to` (on its plan) that `free` says has room. */
  leave(x: number, z: number, to: readonly (readonly [number, number])[], free: (x: number, z: number) => boolean): void {
    this.t = 0;
    const far = (p: readonly [number, number]) => Math.hypot(...sub(offPlan(this.round, ...p), [x, z]));
    const open = to.filter((p) => free(...offPlan(this.round, ...p)));
    this.out = [...(open.length ? open : to)].sort((a, b) => far(a) - far(b))[0];
  }

  /** The next step from (x, z): where to, and how far it still is (0: there). */
  step(dt: number, x: number, z: number): { x: number; z: number; left: number } {
    const goal = this.out ?? this.at;
    const to = offPlan(this.round, ...goal);
    const left = Math.hypot(to[0] - x, to[1] - z);
    if (left < 0.012) return { x: to[0], z: to[1], left: 0 };
    const [u, v] = onPlan(this.round, x, z);
    // From where one steps in it is straight on; and out the same way.
    const inside = Math.abs(u - this.by[0]) < 0.3 && v > Math.min(this.at[1], this.by[1]) - 0.05 && v < this.by[1] + 0.12;
    const via = this.out ? wayRound(this.round, [x, z], to) : inside ? to : wayRound(this.round, [x, z], offPlan(this.round, ...this.by));
    const [gx, gz] = sub(via, [x, z]);
    const far = Math.hypot(gx, gz);
    this.t += dt;
    const go = far > 1e-4 ? Math.min(far, Math.min(PACE, 0.3 + left * 5, 0.5 + this.t * 9) * dt) / far : 0;
    return { x: x + gx * go, z: z + gz * go, left };
  }
}

const sub = (a: readonly [number, number], b: readonly [number, number]): [number, number] => [a[0] - b[0], a[1] - b[1]];
