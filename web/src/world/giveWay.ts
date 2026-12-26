import { floorAt, NAVE } from '../../shared/churchParty.mjs';

/**
 * How the villagers at the church's party (world/churchCrowd.ts) keep clear of the players: whoever comes nearer than
 * KEEPS to where one of them dances, or is put there, has them step aside, and back when there is room again: to any side,
 * but not over the choir's steps nor into the altar. In the aisle there is no room for that between the chairs: who dances
 * there fades while you pass (`inTheWay`). On the church's plan (tools/church_plan.py).
 */
export const KEEPS = 0.95;
type At = readonly [number, number];
/** Half the aisle, m */
const AISLE = 0.7;
const STEP = 5.55;
const CHOIR = [7.2, 8.35] as const;

export const inAisle = (u: number, n: number): boolean => Math.abs(n) < AISLE && u < 0;

/** Whether somebody at (u, n) is too near a player, or stands between you and the eye behind you. */
export function inTheWay(u: number, n: number, players: readonly At[], you?: At, eye?: At): boolean {
  if (players.some((p) => Math.hypot(u - p[0], n - p[1]) < KEEPS + 0.1)) return true;
  if (!you || !eye) return false;
  const [du, dn] = [eye[0] - you[0], eye[1] - you[1]], l = du * du + dn * dn;
  if (l > 36) return false; // it isn't behind you: it flies about
  const k = l ? Math.max(0, Math.min(1, ((u - you[0]) * du + (n - you[1]) * dn) / l)) : 0;
  return Math.hypot(u - you[0] - k * du, n - you[1] - k * dn) < KEEPS;
}

/** Where one stands who dances at (u, n) with players at `at`: put into `out`. */
export function givesWay(u: number, n: number, at: readonly At[], out: [number, number]): [number, number] {
  const high = floorAt(u) > NAVE;
  out[0] = u;
  out[1] = n;
  for (let turn = 0; turn < 12; turn++) {
    let clear = true;
    for (const [pu, pn] of at) {
      let [du, dn] = [out[0] - pu, out[1] - pn];
      const far = Math.hypot(du, dn);
      if (far >= KEEPS - 1e-3) continue;
      clear = false;
      if (far < 0.02) [du, dn] = [0.02 * (u < pu ? -1 : 1), 0.02 * (n < 0 ? -1 : 1)];
      const l = Math.hypot(du, dn), need = KEEPS - l;
      out[0] += (du / l) * need;
      out[1] += (dn / l) * need;
      // Up against the steps or the altar: along them.
      const held = Math.min(high ? CHOIR[1] : STEP, Math.max(high ? CHOIR[0] : -99, out[0]));
      if (held !== out[0]) (out[0] = held), (out[1] += 0.12 * (dn < 0 ? -1 : 1));
    }
    if (clear) break;
  }
  return out;
}
