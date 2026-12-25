/**
 * How far the eye opens in a home's lit rooms (world/homeRooms.ts), beside the exposure the game has indoors already.
 * `bright`: the light that comes at the head from all round (irradiance, its strongest colour); `exposure`: the game's.
 *
 * Halfway to the same picture everywhere, as eyes do it: a dim room stays dimmer than a sunny one, and an evening by the lamps
 * darker than the day, but one can see in all of them.
 */
const USUAL = 1.8;
const LEAST = 0.85;
const MOST = 2.0;

export function roomEyes(bright: number, exposure: number): number {
  const shown = bright * exposure;
  if (!(shown > 0)) return 1;
  return Math.min(MOST, Math.max(LEAST, Math.sqrt(USUAL / shown)));
}
