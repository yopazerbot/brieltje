import { floorAt, NAVE } from '../../shared/churchParty.mjs';

/**
 * How the villagers at the church's party (world/churchCrowd.ts) keep clear of the players: whoever comes nearer than
 * KEEPS to where one of them dances, or is put there, has them step aside, and back when there is room again. On the church's
 * plan (tools/church_plan.py): in the aisle they only go up or down it, between the chairs; elsewhere to any side, but not
 * over the choir's steps nor into the altar.
 */
export const KEEPS = 0.95;
/** Half the aisle, m */
const AISLE = 0.7;
const STEP = 5.55;
const CHOIR = [7.2, 8.35] as const;

/** Where one stands who dances at (u, n) with players at `at` (u, n each): put into `out`. */
export function givesWay(u: number, n: number, at: readonly (readonly [number, number])[], out: [number, number]): [number, number] {
  const aisle = Math.abs(n) < AISLE && u < 0, high = floorAt(u) > NAVE;
  out[0] = u;
  out[1] = n;
  for (let turn = 0; turn < 12; turn++) {
    let clear = true;
    for (const [pu, pn] of at) {
      let [du, dn] = [out[0] - pu, out[1] - pn];
      const far = Math.hypot(du, dn);
      if (far >= KEEPS - 1e-3) continue;
      clear = false;
      if (aisle) {
        const need = Math.sqrt(KEEPS * KEEPS - dn * dn);
        out[0] = pu + (du < 0 || (du === 0 && turn % 2) ? -need : need);
        continue;
      }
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
