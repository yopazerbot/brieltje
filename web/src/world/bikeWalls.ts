/**
 * A bike against a wall, a hedge, a fence or a tree (Yoshi, 28 Dec 2026: "also improve biking dynamics"). Before, the
 * lightest touch stopped it dead, at any speed and any angle, and it had to be walked back.
 *
 * At a slant it goes on along it: it loses what it had towards the wall, its nose comes round, and rubbing along costs
 * a little speed. The edge of something narrow (a post, a fence's end, a trunk) knocks it aside, past it. Steered away it turns about its back wheel, which stays at the wall until it is off it. Nearly head-on it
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
  /** m a step aside may be to get past something narrow, tried in turn; how fast that goes (m/s); and the share of its speed it keeps */
  aside: [0.07, 0.14, 0.2, 0.26],
  steps: 3,
  clips: 0.65,
  /** m beside it a wall still is, and how much of a lean towards it that leaves (or the rider's head was in it); m/s2 steering into it costs right at it */
  near: [0.12, 0.3, 0.5],
  leans: [0, 0.25, 0.5],
  presses: 0.7,
  /** s after a touch the next one is still the same */
  same: 0.25,
  /** m/s of a head-on stop from which it jolts */
  jolt: 2.2,
  /** m it is pulled back for each rad it is walked round with its nose to a wall, and at least */
  back: [0.36, 0.003],
} as const;

type Fits = (x: number, z: number, yaw: number) => boolean;

/** Where a step along the wall ends: there, its nose, its speed; how hard it met it (m/s, 0 rubbing on); and which side the wall is (1 right, -1 left, 0 past it). */
export interface Along {
  x: number;
  z: number;
  yaw: number;
  v: number;
  impact: number;
  wall: number;
}

/**
 * A step of `dt` s for the bike at `k` that can't go on along `way` (rad, as a yaw) with its nose at `yaw`, at `v` m/s:
 * along what is in its way, or null when there is no way along it. `since`: s since it last touched something; `side`: the
 * side it is steered to (+ left), tried first; `half`: m from its middle to either end; `can`: whether it fits somewhere.
 */
export function alongside(k: { x: number; z: number; yaw: number }, way: number, yaw: number, v: number, dt: number, since: number, side: number, half: number, can: Fits): Along | null {
  const first = side < 0 ? -1 : 1, fresh = since > WALL.same;
  // The line of what it met: the first way it could go on for a while as it is.
  let slant = 0;
  for (const a of WALL.ways) for (const s of [first, -first]) if (!slant && can(k.x - Math.sin(way + s * a) * WALL.probe, k.z - Math.cos(way + s * a) * WALL.probe, k.yaw)) slant = s * a;
  if (slant) {
    const s = Math.sign(slant), most = Math.abs(slant);
    const nose = yaw + s * Math.min(most, Math.min(WALL.turns[2], WALL.turns[0] + WALL.turns[1] * v) * dt), left = Math.max(0, (fresh ? v * Math.cos(slant) : v) - WALL.rubs * dt);
    for (const a of WALL.ways) {
      // (Its nose comes round about its middle, or else about its back wheel: its tail is at the wall too.)
      const x = k.x - Math.sin(way + s * a) * left * dt, z = k.z - Math.cos(way + s * a) * left * dt, at = can(x, z, nose) ? { x, z, yaw: nose } : pivoted(x, z, yaw, nose, half, can);
      if (at) return { ...at, v: left, impact: fresh ? v * Math.sin(most) : 0, wall: s };
      if (a > most) break;
    }
  }
  // Something narrow in front of it: past it, when a step aside is all it takes.
  for (const far of WALL.aside) for (const s of [first, -first]) {
    const x = k.x - Math.cos(k.yaw) * s * far, z = k.z + Math.sin(k.yaw) * s * far;
    if (!can(x, z, k.yaw) || !can(x - Math.sin(way) * WALL.probe, z - Math.cos(way) * WALL.probe, k.yaw)) continue;
    const go = Math.min(1, (WALL.steps * dt) / far), to = { x: k.x + (x - k.x) * go, z: k.z + (z - k.z) * go };
    if (can(to.x, to.z, k.yaw)) return { ...to, yaw: k.yaw, v: fresh ? v * WALL.clips : v, impact: fresh ? v * (1 - WALL.clips) : 0, wall: 0 };
  }
  return null;
}

/**
 * The same bike turned from `was` to `yaw` at (x, z): where it fits when not its middle but its end `half` m behind that stays
 * on its line (walking back its nose: below 0), or null.
 */
export function pivoted(x: number, z: number, was: number, yaw: number, half: number, can: Fits): { x: number; z: number; yaw: number } | null {
  const to = { x: x + (Math.sin(was) - Math.sin(yaw)) * half, z: z + (Math.cos(was) - Math.cos(yaw)) * half, yaw };
  return can(to.x, to.z, yaw) ? to : null;
}

/** Standing with its nose to a wall, steered: walked round from `was` to `yaw`, pulled back as much as that takes; or null. */
export function walkedRound(k: { x: number; z: number }, was: number, yaw: number, can: Fits): { x: number; z: number; yaw: number } | null {
  const back = WALL.back[0] * Math.abs(Math.atan2(Math.sin(yaw - was), Math.cos(yaw - was))) + WALL.back[1], x = k.x + Math.sin(was) * back, z = k.z + Math.cos(was) * back;
  return can(x, z, yaw) ? { x, z, yaw } : null;
}
