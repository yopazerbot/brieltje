import type { Day } from '../../shared/calendar.mjs';

/**
 * What is about out of doors round the houses, by the time of year, the hour and the weather: the insects (world/butterflies.ts),
 * the robot mower (world/mower.ts) and the birds (world/birds.ts, world/fieldBirds.ts). Plain sums on the calendar's day
 * (world/season.ts dayNow) and the weather as shown (world/mood.ts), so the tests run them as they are (outNow.test.mjs).
 */

/** The part of world/mood.ts that says what the weather is like now, each 0 to 1. */
export interface Out {
  night: number;
  rain: number;
  wet: number;
  snowing: number;
  snow: number;
}

/** The months grass grows in and is mown (April up to and with October), and those insects fly in (up to and with September) */
const GROWS = [4, 10];
const WARM = [4, 9];
const during = ({ m }: Day, [from, to]: number[]): boolean => m >= from && m <= to;

/** How many insects are about: 1 all of them, 0 none. By day, in the dry, in the warm half of the year. */
export function insectsOut(day: Day, now: Out): number {
  if (!during(day, WARM)) return 0;
  return Math.max(0, Math.min(1, (0.5 - now.night) * 5, (0.5 - now.wet) * 5, (0.2 - now.snowing) * 5, (0.2 - now.snow) * 5));
}

/**
 * Whether the mower may be out: while the grass grows, never in rain or snow or before the grass has dried a little, and not by
 * night, when hedgehogs are about. `out`: it is out now; one in its station waits until the grass is drier than that.
 */
export function mowerMay(day: Day, now: Out, out: boolean): boolean {
  if (!during(day, GROWS)) return false;
  return now.rain < 0.05 && now.snowing < 0.05 && now.snow < 0.05 && now.wet < (out ? 0.35 : 0.2) && now.night < (out ? 0.5 : 0.35);
}

/** How dark it is (`night`) when the first and the last of the birds go to roost; they are out again when it is a little lighter than that. */
export const ROOST = [0.32, 0.48];
const AGAIN = 0.08;

/** Whether a bird is at its roost: `bed` 0 to 1, how late it goes; `at`: it is there now. */
export function atRoost(night: number, bed: number, at: boolean): boolean {
  const dark = ROOST[0] + (ROOST[1] - ROOST[0]) * bed;
  return night > (at ? dark - AGAIN : dark);
}
