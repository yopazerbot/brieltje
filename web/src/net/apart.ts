/**
 * Figures standing in one another are drawn nudged apart, and one you walk into steps aside: a crowd at a door looks
 * like people, not one body with eight heads. Only the drawing moves: their states, and where the server has them, stay
 * as they are; nobody is blocked.
 *
 * On the very same spot their places give no way out, and that is no rare case: whoever starts at the same place stands
 * there to the millimetre. There it goes by how they already stand apart as drawn, so a group spreads evenly and nobody
 * changes sides as you look round. The first on your own spot goes to your right and the next to your left, never before
 * your eyes.
 */
const APART = 0.6; // m: two figures closer than this are drawn nudged apart
const MAX_PUSH = 0.35; // m the most a figure is drawn aside
const SAME = 1e-3; // m: closer than this is the very same spot

/** A figure as far as this goes: where its state puts it (`y`: its floor), how far aside it is drawn, how far it should be */
export interface Stander {
  x: number;
  y: number;
  z: number;
  push: { x: number; y: number };
  want: { x: number; y: number };
}

/** Sets `want` of the figures on their feet. `me`: where you stand on foot, and the way you look. */
export function standApart(walkers: readonly Stander[], me?: { x: number; z: number; yaw: number } | null): void {
  for (const a of walkers) a.want.x = a.want.y = 0;
  let onMe = 0;
  for (let i = 0; i < walkers.length; i++) {
    const a = walkers[i];
    for (let j = i + 1; j < walkers.length; j++) {
      const b = walkers[j];
      if (Math.abs(a.y - b.y) > 1.2) continue; // on another floor
      let dx = a.x - b.x;
      let dz = a.z - b.z;
      let d = Math.hypot(dx, dz);
      if (d >= APART) continue;
      const each = (APART - d) / 2;
      if (d < SAME) {
        d = Math.hypot((dx = a.push.x - b.push.x), (dz = a.push.y - b.push.y));
        if (d < 0.01) [dx, dz, d] = [Math.cos(i * 2.4 + j), Math.sin(i * 2.4 + j), 1]; // not apart yet: every two a way of their own
      }
      a.want.x += (dx / d) * each;
      a.want.y += (dz / d) * each;
      b.want.x -= (dx / d) * each;
      b.want.y -= (dz / d) * each;
    }
    if (!me) continue;
    let dx = a.x - me.x;
    let dz = a.z - me.z;
    let d = Math.hypot(dx, dz);
    if (d >= APART) continue;
    const far = APART - d;
    if (d < SAME) {
      const side = onMe++ % 2 ? -1 : 1;
      d = Math.hypot((dx = a.push.x), (dz = a.push.y));
      if (d < 0.01) [dx, dz, d] = [side * Math.cos(me.yaw), -side * Math.sin(me.yaw), 1];
    }
    a.want.x += (dx / d) * far;
    a.want.y += (dz / d) * far;
  }
  for (const a of walkers) {
    const l = Math.hypot(a.want.x, a.want.y);
    if (l > MAX_PUSH) (a.want.x *= MAX_PUSH / l), (a.want.y *= MAX_PUSH / l);
  }
}
