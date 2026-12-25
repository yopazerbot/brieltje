/**
 * How much of the sun itself falls into rooms with their light worked out beforehand (world/cafeRoomsLook.ts), by `share`: how much
 * of midwinter's clear sun shines now. All of it by day, whatever the season and the clouds leave of it. As evening turns into night
 * it fades away over the last of that, and is gone at SUN_GONE, where its shadows are no longer drawn (world/homeRooms.ts): it went
 * out in one step there, on everything it lay on.
 */
export const SUN_GONE = 0.01;
/** The end of dusk, before night comes, still has all of it (0.0256: world/weather.ts) */
const SUN_WHOLE = 0.025;

export function sunIn(share: number): number {
  const t = Math.min(1, Math.max(0, (share - SUN_GONE) / (SUN_WHOLE - SUN_GONE)));
  return t * t * (3 - 2 * t);
}
