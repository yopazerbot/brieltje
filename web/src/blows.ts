/**
 * What reaches you in a fight: a shot that goes by, and how hard one that doesn't (24 Dec 2026). Measured before: a pass was
 * taken from the camera, which behind you hangs three metres off, so a bullet over the camera counted and one by your ear
 * didn't; it hissed in both ears alike whichever side it went, and past 1.6 m there was nothing at all, where a real one
 * is heard from ten times that. A hit turned the whole screen red as much for 5 of your health as for 60.
 *
 * Now a pass is measured at your own head, and it tells: which side, how near, and what kind of bullet (a rifle's and a
 * sniper's go faster than sound and crack like a whip as they pass; the slower ones only hiss). Within `SEEN` of your head
 * the edges of the view darken, as before; on to `HEARD` you only hear it. A hit weighs by what it takes from you.
 *
 * Plain numbers and no page, so it has a test of its own (blows.test.mjs). Nothing here is sent or decided: whether a shot
 * hits you is the server's to say.
 */
export type V3 = readonly [number, number, number];

/** m from your head: near enough to darken the view (Yoshi, 10 Nov 2026); near enough to hear; to hear it crack */
export const SEEN = 1.6;
export const HEARD = 4.5;
const CRACKS = 3;
/** Fired nearer than this you hear the gun, not the bullet (m). */
const OFF = 4;
/** A line that ends this near your middle hit you: the hit says so itself (m, seen from above). */
const YOU = 0.5;
/** The ear hears it from at least this far, so its side stays clear (m). */
const EAR = 0.6;
const FAST = new Set(['rifle', 'sniper']);

export interface Pass {
  /** How far off your head it went (m), and which side: -1 to your left .. 1 to your right */
  by: number;
  side: number;
  /** 0..1: how much the edges of the view darken; how loud it is; how much of it is the crack */
  dark: number;
  loud: number;
  crack: number;
  /** From your head to where it is heard (m), and the way it flies (a direction) */
  at: V3;
  way: V3;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** The shot from `a` to `b` with gun `w`, as it goes by a head at `head` that looks along `yaw` (0 is to -z); null: not by you. */
export function passing(a: V3, b: V3, head: V3, yaw: number, w: string): Pass | null {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const long = Math.hypot(...d);
  if (!(long > OFF)) return null;
  const way: V3 = [d[0] / long, d[1] / long, d[2] / long];
  const along = Math.min(long, Math.max(0, (head[0] - a[0]) * way[0] + (head[1] - a[1]) * way[1] + (head[2] - a[2]) * way[2]));
  if (along <= OFF) return null;
  const off: V3 = [a[0] + way[0] * along - head[0], a[1] + way[1] * along - head[1], a[2] + way[2] * along - head[2]];
  const by = Math.hypot(...off);
  if (by >= HEARD) return null;
  // It ended in you: that is a hit, and the server says what it did.
  if (along === long && Math.hypot(off[0], off[2]) < YOU && off[1] < 0.35 && off[1] > -1.9) return null;
  const side = by > 1e-3 ? (off[0] * Math.cos(yaw) - off[2] * Math.sin(yaw)) / Math.max(by, EAR) : 0;
  const far = Math.max(by, EAR);
  // Straight through the ear it is heard from where it came.
  const at: V3 = by > 1e-3 ? [(off[0] / by) * far, (off[1] / by) * far, (off[2] / by) * far] : [-way[0] * far, -way[1] * far, -way[2] * far];
  return {
    by, side, at, way,
    dark: clamp(1 - by / SEEN),
    loud: clamp(1 - by / HEARD) ** 1.5,
    crack: FAST.has(w) ? clamp(1 - by / CRACKS) : 0,
  };
}

/** How hard a hit feels that takes `lost` of your health (0..1): a scratch a little, 60 and more all of it. */
export const hardness = (lost: number): number => Math.sqrt(clamp(lost / 60));

/** A push along (x, z) as you see it, looking along `yaw`: how much of it goes ahead and to your right (a direction). */
export function seen(x: number, z: number, yaw: number): { ahead: number; right: number } {
  const n = Math.hypot(x, z) || 1;
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return { ahead: (-x * s - z * c) / n, right: (x * c - z * s) / n };
}
