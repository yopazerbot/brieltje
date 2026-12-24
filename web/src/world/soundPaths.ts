/**
 * What stands between you and a sound out of doors, and what throws a loud one back at you (24 Dec 2026). Before, a shot
 * behind a house sounded as open as one in front of it, and one between two rows of houses as dry as in a field: indoors
 * there was an echo (world/acoustics.ts), out of doors none at all. The best shooters let you hear where you are and where
 * they are: a shot round the corner is dull, one in your own street is thrown back by the fronts a moment later.
 *
 * - `hidden`: how much of a house is in the way, by four paths: straight, round either side and over the top. A post, a
 *   hedge or a low wall takes little, a house nearly all of the bright part.
 * - `echoes`: from how far the walls are eight ways round you, the few echoes you hear: each as late as sound needs there
 *   and back, softer and duller the further, strong from a whole front and weak from something small.
 *
 * Plain numbers, tested without a page; world/acoustics.ts makes the sound of it. Not on a phone.
 */
interface P { x: number; y: number; z: number }
/** The world's walls (world/collision.ts World.clearance): how far from a towards b (0..1) the way is clear; `give`: what sound goes through. */
export interface Walls {
  clearance(a: P, b: P, skip?: string, give?: (b: { mat?: string; thick: number }) => boolean): number;
}

const SOUND = 343; // m/s
/** Sound goes through a hedge, and through wire and slats this thin (m). */
const through = (b: { mat?: string; thick: number }): boolean => b.mat === 'hedge' || b.thick < 0.06;
/** The ways round: this share of the distance to the side, and over the top (m). */
const ROUND = { share: 0.14, least: 1.2, most: 5, over: 5 };
/** Nearer than this nothing is in between; further than `far` only the straight way is looked at (m). */
const NEAR = 2.5;
const FAR = 120;

/** How much is in the way of a sound at `src` for ears at `ear`: 0 open .. 1 behind a house. */
export function hidden(walls: Walls, ear: P, src: P): number {
  const dx = src.x - ear.x, dz = src.z - ear.z;
  const flat = Math.hypot(dx, dz);
  if (Math.hypot(flat, src.y - ear.y) < NEAR) return 0;
  const clear = (a: P, b: P) => walls.clearance(a, b, '*', through) >= 1; // cars and doors let it by
  const open = (m: P) => clear(ear, m) && clear(m, src);
  if (clear(ear, src)) return 0;
  if (flat > FAR) return 0.6;
  const by = Math.min(ROUND.most, Math.max(ROUND.least, flat * ROUND.share)) / (flat || 1);
  const mid = (k: number, up: number): P => ({ x: (ear.x + src.x) / 2 - dz * by * k, y: (ear.y + src.y) / 2 + up, z: (ear.z + src.z) / 2 + dx * by * k });
  const left = open(mid(-1, 0)), right = open(mid(1, 0));
  if (left && right) return 0.3;
  const over = open(mid(0, ROUND.over));
  return left || right ? (over ? 0.4 : 0.55) : over ? 0.6 : 1;
}
/** What `h` in the way leaves of a sound: up to which tone (Hz), and how loud. */
export const muffled = (h: number): { cut: number; gain: number } => ({ cut: 20000 * (900 / 20000) ** h, gain: 1 - 0.45 * h });

/** Looked round for walls: so many ways, so far (m), this much over the ears (over fences, hedges and cars). */
export const LOOK = { ways: 8, far: 45, up: 1.3 };
/** At most so many echoes; how strong a front beside you throws it back, half as strong at `half` m; a small thing `alone` of that; nearer than `near` m it is part of the shot. */
export const ECHO = { most: 3, level: 0.36, half: 14, alone: 0.35, near: 2 };
export interface Echo {
  /** s after the sound, how strong (0..1), up to which tone (Hz) */
  delay: number;
  gain: number;
  cut: number;
  /** Which way it comes from (rad, a yaw: 0 to -z, growing to the left) */
  way: number;
}
/** The echoes of a loud sound with walls at `d` m each way round (way i at yaw i/ways of a turn); Infinity: nothing there. */
export function echoes(d: readonly number[]): Echo[] {
  const n = d.length;
  const out: Echo[] = [];
  for (let i = 0; i < n; i++) {
    const at = d[i];
    const [a, b] = [d[(i + n - 1) % n], d[(i + 1) % n]];
    if (!(at < LOOK.far) || at < ECHO.near || a < at || b <= at) continue; // the nearest of its side only
    // A whole front shows in the ways beside it too, further off as it slants away: at 45 degrees by the root of 2.
    const wide = (Number(a < at * 2) + Number(b < at * 2)) / 2;
    out.push({
      delay: (2 * at) / SOUND,
      gain: (ECHO.level * ECHO.half * (ECHO.alone + (1 - ECHO.alone) * wide)) / (ECHO.half + at) * (1 - (at / LOOK.far) ** 3),
      cut: 5200 / (1 + at / 22),
      way: (i / n) * Math.PI * 2,
    });
  }
  return out.sort((p, q) => q.gain - p.gain).slice(0, ECHO.most);
}

/** Looks one way round each call, so a whole round costs one short line a frame. */
export class Around {
  readonly d: number[] = new Array(LOOK.ways).fill(Infinity);
  private i = 0;
  /** `ear`: from where; true once a round is done. */
  look(walls: Walls, ear: P): boolean {
    const a = (this.i / LOOK.ways) * Math.PI * 2;
    const y = ear.y + LOOK.up;
    const k = walls.clearance({ x: ear.x, y, z: ear.z }, { x: ear.x - Math.sin(a) * LOOK.far, y, z: ear.z - Math.cos(a) * LOOK.far }, '*', through);
    this.d[this.i] = k >= 1 ? Infinity : k * LOOK.far;
    this.i = (this.i + 1) % LOOK.ways;
    return this.i === 0;
  }
}
