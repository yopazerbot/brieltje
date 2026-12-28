/**
 * A bike against a wall, a hedge, a fence or a tree (Yoshi, 28 Dec 2026: "also improve biking dynamics"). Before, the
 * lightest touch stopped it dead, at any speed and any angle, and it had to be walked back.
 *
 * At a slant it goes on along it: it loses what it had towards the wall, its nose comes round, and rubbing along costs
 * a little speed. Steered away it turns about its back wheel, which stays at the wall until it is off it. Nearly head-on it
 * stops, with a jolt (bike.ts); steered then, it is walked round where it stands. Plain numbers and no page:
 * bikeWalls.test.mjs.
 */
export const WALL = {
  /** rad off its way that it looks for one along the wall, a little at a time; past the last it is head-on */
  ways: [0.05, 0.12, 0.2, 0.3, 0.42, 0.56, 0.72, 0.9],
  /** rad/s its nose comes round: standing, more for each m/s, at most */
  turns: [1.4, 2.4, 8],
  /** m/s2 rubbing along it costs */
  rubs: 2.4,
  /** m ahead it looks for that way */
  probe: 0.4,
  /** s after a touch the next one is still the same */
  same: 0.25,
  /** m/s of a head-on stop from which it jolts */
  jolt: 2.2,
  /** m it is pulled back for each rad it is walked round with its nose to a wall, and at least */
  back: [0.36, 0.003],
} as const;

type Fits = (x: number, z: number, yaw: number) => boolean;

/** Where a step along the wall ends: there, its nose, its speed; and how hard it met it (m/s, 0 rubbing on). */
export interface Along {
  x: number;
  z: number;
  yaw: number;
  v: number;
  impact: number;
}

/**
 * A step of `dt` s for the bike at `k` that can't go on along `way` (rad, as a yaw) with its nose at `yaw`, at `v` m/s:
 * along what is in its way, or null when there is no way along it. `since`: s since it last touched something; `side`: the
 * side it is steered to (+ left), tried first; `can`: whether it fits somewhere.
 */
export function alongside(k: { x: number; z: number; yaw: number }, way: number, yaw: number, v: number, dt: number, since: number, side: number, can: Fits): Along | null {
  // The line of what it met: the first way it could go on for a while as it is.
  const first = side < 0 ? -1 : 1;
  let slant = 0;
  for (const a of WALL.ways) for (const s of [first, -first]) if (!slant && can(k.x - Math.sin(way + s * a) * WALL.probe, k.z - Math.cos(way + s * a) * WALL.probe, k.yaw)) slant = s * a;
  if (!slant) return null;
  const s = Math.sign(slant), most = Math.abs(slant), fresh = since > WALL.same;
  const nose = yaw + s * Math.min(most, Math.min(WALL.turns[2], WALL.turns[0] + WALL.turns[1] * v) * dt), left = Math.max(0, (fresh ? v * Math.cos(slant) : v) - WALL.rubs * dt);
  for (const a of WALL.ways) {
    const x = k.x - Math.sin(way + s * a) * left * dt, z = k.z - Math.cos(way + s * a) * left * dt;
    if (can(x, z, nose)) return { x, z, yaw: nose, v: left, impact: fresh ? v * Math.sin(most) : 0 };
    if (a > most) break;
  }
  return null;
}

/**
 * The same bike, `half` m long to either end, turned from `was` to `yaw` at (x, z): where it fits when not its middle but its
 * back wheel (or walking back, its front one) stays on its line; or null.
 */
export function pivoted(x: number, z: number, was: number, yaw: number, half: number, can: Fits): { x: number; z: number; yaw: number } | null {
  const dx = -Math.sin(yaw) + Math.sin(was), dz = -Math.cos(yaw) + Math.cos(was);
  for (const l of [half, -half]) if (can(x + dx * l, z + dz * l, yaw)) return { x: x + dx * l, z: z + dz * l, yaw };
  return null;
}

/** Standing with its nose to a wall, steered: walked round from `was` to `yaw`, pulled back as much as that takes; or null. */
export function walkedRound(k: { x: number; z: number }, was: number, yaw: number, can: Fits): { x: number; z: number; yaw: number } | null {
  const back = WALL.back[0] * Math.abs(Math.atan2(Math.sin(yaw - was), Math.cos(yaw - was))) + WALL.back[1], x = k.x + Math.sin(was) * back, z = k.z + Math.cos(was) * back;
  return can(x, z, yaw) ? { x, z, yaw } : null;
}
