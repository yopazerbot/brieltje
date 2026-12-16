import * as THREE from 'three';
import type { WeaponId } from '../weapon';

/**
 * Wrist anchors in metres in the gun's frame: right, up, back along the barrel. The left wrist sits
 * under where the first-person hand holds the gun (weapons.glb), at the size the figures hold it
 * (swat.ts GUN_SCALE): the handguard, the pump, the fore-end, the bazooka's and the grenade launcher's front grips,
 * the laser rifle's handguard (lasergun.glb).
 */
export const GRIPS: Record<WeaponId, { right: THREE.Vector3; left: THREE.Vector3 }> = {
  pistol: { right: new THREE.Vector3(0, 0.02, 0.05), left: new THREE.Vector3(-0.035, -0.015, 0.065) },
  rifle: { right: new THREE.Vector3(0, 0.02, 0.05), left: new THREE.Vector3(0, -0.016, -0.24) },
  shotgun: { right: new THREE.Vector3(0, 0.02, 0.05), left: new THREE.Vector3(0, -0.05, -0.33) },
  sniper: { right: new THREE.Vector3(0, 0.02, 0.05), left: new THREE.Vector3(0, -0.028, -0.22) },
  bazooka: { right: new THREE.Vector3(0, -0.06, 0.02), left: new THREE.Vector3(0, -0.07, -0.27) },
  launcher: { right: new THREE.Vector3(0, 0.02, 0.05), left: new THREE.Vector3(0, -0.07, -0.24) },
  laser: { right: new THREE.Vector3(0, 0.02, 0.05), left: new THREE.Vector3(0, -0.02, -0.17) }, // under the handguard, behind its hand stop (lasergun.glb)
};

/** Sample the model's closed-hand shooting pose once, independent of walking animations. */
export function gripPose(model: THREE.Object3D, clip: THREE.AnimationClip) {
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(clip).play();
  mixer.update(0);
  model.updateMatrixWorld(true);
  const right = model.getObjectByName('WristR')!.getWorldQuaternion(new THREE.Quaternion());
  // The support palm faces up, with its fingers along the fore-end. The authored run pose
  // points this wrist down; keeping that rotation makes the hand hang below the magazine.
  const left = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0),
  ));
  const fingers = new Map<string, THREE.Quaternion>();
  model.traverse((bone) => {
    if (/^(Index|Middle|Ring|Pinky|Thumb)\d[LR]$/.test(bone.name)) fingers.set(bone.name, bone.quaternion.clone());
  });
  mixer.stopAllAction();
  mixer.uncacheRoot(model);
  return { right, left, fingers };
}

/** Move the gun just enough for both wrists to remain inside their arm's reach. */
export function fitGrip(origin: THREE.Vector3, offsets: THREE.Vector3[], shoulders: THREE.Vector3[], lengths: number[]): void {
  // Alternating projections keep both anchors on the same rigid gun, with a little elbow bend.
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < 2; i++) {
      const dx = origin.x + offsets[i].x - shoulders[i].x;
      const dy = origin.y + offsets[i].y - shoulders[i].y;
      const dz = origin.z + offsets[i].z - shoulders[i].z;
      const distance = Math.hypot(dx, dy, dz);
      const excess = distance - lengths[i] * 0.97;
      if (excess > 0) {
        const shift = excess / distance;
        origin.x -= dx * shift;
        origin.y -= dy * shift;
        origin.z -= dz * shift;
      }
    }
  }
}

/**
 * A long gun stays with its butt at the shoulder, and a left arm too short for the fore-end holds it further back: how far
 * (m) the left hand slides towards you along the barrel (`back`, a unit vector) to come within `length` of its shoulder,
 * at most `most`. Pulling the whole gun back instead pushed the stock out through the figure's back.
 */
export function slideBack(hand: THREE.Vector3, shoulder: THREE.Vector3, back: THREE.Vector3, length: number, most: number): number {
  const dx = hand.x - shoulder.x, dy = hand.y - shoulder.y, dz = hand.z - shoulder.z;
  const along = dx * back.x + dy * back.y + dz * back.z;
  const over = dx * dx + dy * dy + dz * dz - length * length;
  if (over <= 0) return 0;
  const root = along * along - over;
  // Never in reach along this line: to where it comes closest.
  return Math.min(most, Math.max(0, root < 0 ? -along : -along - Math.sqrt(root)));
}

const handParent = new THREE.Quaternion();

/** Hold a hand's grip orientation in the gun's aiming frame, rather than the animation's. */
export function alignHand(wrist: THREE.Object3D, frame: THREE.Quaternion, pose: THREE.Quaternion): void {
  wrist.parent!.getWorldQuaternion(handParent).invert();
  wrist.quaternion.copy(handParent.multiply(frame).multiply(pose));
  wrist.updateMatrixWorld(true);
}
