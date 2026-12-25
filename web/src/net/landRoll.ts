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
const at = new Vector3();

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
  const aside = Math.atan2(Math.sin(roll.yaw - yaw), Math.cos(roll.yaw - yaw)) * Math.min(1, k / 0.15, (1 - k) / 0.2);
  root.rotation.set(-turn, yaw + aside, LEAN * Math.sin(turn / 2), 'YXZ');
  root.updateMatrixWorld(true);
  // Its middle stays over its place, and the lowest of it on the ground; eased in and out with its feet, which stand as they stood.
  const w = Math.min(1, Math.min(k, 1 - k) / 0.12);
  at.setFromMatrixPosition(body.matrixWorld);
  root.position.x += (x - at.x) * w;
  root.position.z += (z - at.z) * w;
  let low = Infinity;
  for (const [name, r] of ROUND) {
    const bone = root.getObjectByName(name);
    if (bone) low = Math.min(low, at.setFromMatrixPosition(bone.matrixWorld).y - r);
  }
  root.position.y += (floor - low) * w;
}
