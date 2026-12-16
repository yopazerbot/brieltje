/**
 * The sums of the third-person view on foot (world/footCam.ts), apart from the drawing so they can be tested: where the
 * camera goes for what you are doing, how far it may back off, and which way your figure faces.
 */

/** How the camera frames you: m behind, m to the side of you, m over your eyes. */
export interface Frame {
  dist: number;
  side: number;
  lift: number;
}

/**
 * You are in the middle, as open-world games film you on foot: straight behind you and looking over your head, so the
 * crosshair is clear of you with a gun too (Yoshi, 16 Dec 2026: off to one side all the time "feels wrong"). Only aiming
 * moves it over the shoulder, close by. Running and flying back off.
 */
export const FRAMES = {
  free: { dist: 3.2, side: 0, lift: 0.32 },
  armed: { dist: 3, side: 0, lift: 0.34 },
  aim: { dist: 1.3, side: 0.5, lift: 0 },
  down: { dist: 3.6, side: 0, lift: 0.5 },
} as const satisfies Record<string, Frame>;

export interface Doing {
  alive: boolean;
  armed: boolean;
  aiming: boolean;
  flying: boolean;
  /** m/s over the ground */
  speed: number;
  /** A phone's small screen: a little closer */
  touch: boolean;
}

export function frameFor(d: Doing): Frame {
  const f = !d.alive ? FRAMES.down : d.aiming ? FRAMES.aim : d.armed ? FRAMES.armed : FRAMES.free;
  const fast = d.aiming || !d.alive ? 0 : Math.min(1, Math.max(0, (d.speed - 2) / 3));
  const back = (f.dist + fast * 0.4 + (d.flying && !d.aiming ? 0.9 : 0)) * (d.touch ? 0.92 : 1);
  return { dist: back, side: f.side, lift: f.lift };
}

/** The angle the short way round (-PI..PI). */
export const turnOf = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The way your figure faces (a camera's yaw): with a gun up or in the air, where you look; empty-handed the way you walk,
 * and standing still it stays as it was, so you can look at it from all sides.
 */
export function facing(was: number, look: number, vx: number, vz: number, withView: boolean, dt: number): number {
  const moving = Math.hypot(vx, vz) > 0.35;
  const want = withView ? look : moving ? Math.atan2(-vx, -vz) : was;
  return turnOf(was + turnOf(want - was) * (1 - Math.exp(-dt * (withView ? 18 : 11))));
}

/**
 * How much of the way back (0..1) the camera can go: `free(k)` says whether the point at k is clear and in sight of you.
 * Looks from the far end first (nearly always clear), then halves in on where it stops being so.
 */
export function backOff(free: (k: number) => boolean, steps = 6): number {
  if (free(1)) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < steps; i++) {
    const m = (lo + hi) / 2;
    if (free(m)) lo = m;
    else hi = m;
  }
  return lo;
}

/** What one press of the view key does: aiming from behind, the other shoulder; else the other view. */
export function viewKey(third: boolean, aiming: boolean, side: 1 | -1): { third: boolean; side: 1 | -1 } {
  return third && aiming ? { third, side: side === 1 ? -1 : 1 } : { third: !third, side };
}
