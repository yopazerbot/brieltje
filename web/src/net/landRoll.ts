import { Vector3, type Object3D } from 'three';

/**
 * A landing roll seen from outside (shared/falls.mjs ROLL, player.ts): off your feet, over a shoulder and your back, and up again
 * on the way you were going. The figure is posed as ever, low and tucked in on the way round (net/swat.ts ROLL, the trampoline's
 * turn); then the whole of it goes over here, and lies on the ground with whatever is lowest: a hand, a shoulder, the back, the
 * hips, the feet. Nothing is made ahead for it: the pose is the one it has.
 */

/** s it takes, as on your own page (player.ts ROLL.time). */
export const ROLL_TIME = 0.72;
/** rad it leans to the side on the way, so it goes over a shoulder and not over the head */
const LEAN = 0.55;
/** The figure's bones that can be lowest, and how thick it is round each (m) */
const ROUND: readonly (readonly [string, number])[] = [
  ['Head', 0.17], ['Neck', 0.1], ['Chest', 0.17], ['Torso', 0.16], ['Body', 0.16], ['UpperArmL', 0.09], ['UpperArmR', 0.09], ['LowerArmL', 0.06], ['LowerArmR', 0.06],
  ['WristL', 0.05], ['WristR', 0.05], ['LowerLegL', 0.08], ['LowerLegR', 0.08], ['LowerLegL_end', 0.09], ['LowerLegR_end', 0.09],
];
/**
 * What it lies on is looked at so far before and after as well (part of the way round), and these shares of it taken. Where a
 * shoulder takes over from a hand, or the hips from the back, the body's rise turned into a fall in one picture (26 Dec 2026:
 * by 4 to 8 m/s, four times in a roll). (Savitzky and Golay's shares: they round such a corner off and leave an arc as it is; a
 * plain middle put the head 5 cm in the ground.)
 */
const SOFT = 0.1;
const SHARES = [-21, 14, 39, 54, 59, 54, 39, 14, -21].map((v) => v / 231);
/** The same for how it is laid down and set up again: slowly begun and slowly ended (part of the way, and to its own way back). */
const LAID = 0.16, ASIDE = [0.2, 0.26] as const;
const at = new Vector3();
const parts = ROUND.map(() => new Vector3());
const smooth = (x: number): number => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

/** How far round it is (rad) `k` of the way through (0 to 1): slowly off the feet, fast over the back, slowly up onto them. */
export const turned = (k: number): number => {
  const u = Math.min(1, Math.max(0, k));
  return Math.PI * 2 * u * u * (3 - 2 * u);
};

/**
 * A figure standing at its place on `floor`, facing `yaw`, in a roll `k` of the way through (0 to 1) that goes the way of
 * `roll.yaw`: after it is posed upright. It turns to that way as it goes down, and back to its own as it comes up.
 */
export function rollOver(root: Object3D, yaw: number, roll: { k: number; yaw: number }, floor: number): void {
  const { k } = roll;
  const turn = turned(k);
  const body = root.getObjectByName('Body');
  if (!body || turn <= 0 || turn >= Math.PI * 2) return;
  const x = root.position.x, z = root.position.z;
  const aside = Math.atan2(Math.sin(roll.yaw - yaw), Math.cos(roll.yaw - yaw)) * smooth(k / ASIDE[0]) * smooth((1 - k) / ASIDE[1]);
  root.updateMatrixWorld(true); // (what blends or tips a figure comes after its pose)
  const bones = ROUND.map(([name], i) => {
    const bone = root.getObjectByName(name);
    return bone ? root.worldToLocal(parts[i].setFromMatrixPosition(bone.matrixWorld)) : null;
  });
  root.rotation.set(-turn, yaw + aside, LEAN * Math.sin(turn / 2), 'YXZ');
  root.updateMatrixWorld(true);
  // Its middle stays over its place, and the lowest of it on the ground; eased in and out with its feet, which stand as they stood.
  const w = smooth(Math.min(k, 1 - k) / LAID);
  at.setFromMatrixPosition(body.matrixWorld);
  root.position.x += (x - at.x) * w;
  root.position.z += (z - at.z) * w;
  /** How far under its place the lowest of it is, `q` of the way round (m). */
  const under = (q: number): number => {
    const t = turned(q), c = LEAN * Math.sin(t / 2);
    let low = Infinity;
    for (let i = 0; i < bones.length; i++) {
      const p = bones[i];
      if (p) low = Math.min(low, (p.x * Math.sin(c) + p.y * Math.cos(c)) * Math.cos(t) + p.z * Math.sin(t) - ROUND[i][1]);
    }
    return low;
  };
  let low = 0;
  for (let i = 0; i < SHARES.length; i++) low += under(k + SOFT * (i / 4 - 1)) * SHARES[i];
  root.position.y += (floor - low - root.position.y) * w;
}
