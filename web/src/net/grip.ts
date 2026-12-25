import * as THREE from 'three';
import type { WeaponId } from '../weapon';

/**
 * How a hand holds a gun, in the gun's frame (right, up, back along the barrel; metres): the middle of what it closes
 * round, where the hand points (from wrist to knuckles) and where its palm faces. A fist goes round a grip, a cup lies
 * under a fore-end (and over the other hand on the pistol).
 */
interface Hold { at: THREE.Vector3; along: THREE.Vector3; palm: THREE.Vector3; cup: boolean }
const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const TRIGGER: Hold = { at: at(0, -0.05, -0.005), along: at(-0.12, -0.25, -0.96), palm: at(-1, 0, 0), cup: false };
/** The left hand round a front grip. */
const front = (y: number, z: number): Hold => ({ at: at(0, y, z), along: at(0.12, -0.15, -0.98), palm: at(1, 0, 0), cup: false });
/** The left hand under a fore-end, the fingers up its far side. */
const under = (y: number, z: number): Hold => ({ at: at(0, y, z), along: at(0.5, 0.08, -0.85), palm: at(0.3, 0.95, 0), cup: true });
const HOLDS: Record<WeaponId, { right: Hold; left: Hold }> = {
  pistol: { right: TRIGGER, left: { at: at(-0.012, -0.06, -0.03), along: at(0.3, -0.35, -0.88), palm: at(1, 0.1, 0), cup: true } },
  rifle: { right: TRIGGER, left: under(0.003, -0.38) },
  shotgun: { right: TRIGGER, left: under(-0.004, -0.34) }, // weapon.ts PUMP_BACK
  sniper: { right: TRIGGER, left: under(0.006, -0.22) },
  bazooka: { right: TRIGGER, left: front(-0.02, -0.3) },
  launcher: { right: TRIGGER, left: front(-0.01, -0.3) },
  laser: { right: TRIGGER, left: under(0.022, -0.22) }, // behind the handguard's hand stop (lasergun.glb)
};

/** Where a wrist goes and how it is turned, in the gun's frame, and whether the hand is a cup. */
export interface Wrist { at: THREE.Vector3; turn: THREE.Quaternion; cup: boolean }

/** Something round a hand closes on, in the world (a bike's grip, a car's wheel): where, which way the hand points and where its palm faces. */
export interface Bar { at: THREE.Vector3; along: THREE.Vector3; palm: THREE.Vector3 }
export const newBar = (): Bar => ({ at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3() });
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();

/** From the wrist to the middle of what the hand holds: along the hand (of its palm's length, wrist to knuckles), out of the palm and towards the little finger (m). */
const HELD = { along: 0.84, palm: 0.036, down: 0.018 };

/** The hand's frame: along it, out of its palm, and square to both. */
const frameOf = (along: THREE.Vector3, palm: THREE.Vector3): THREE.Matrix4 => {
  const x = along.clone().normalize();
  const y = palm.clone().addScaledVector(x, -palm.dot(x)).normalize();
  return new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y));
};

/** The model's two closed hands (its clips Grip and Hold), and from them where each gun wants its wrists. */
export function gripPose(model: THREE.Object3D, fist: THREE.AnimationClip, cup: THREE.AnimationClip) {
  const mixer = new THREE.AnimationMixer(model);
  const fingersOf = (clip: THREE.AnimationClip): Map<string, THREE.Quaternion> => {
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    mixer.update(0);
    const fingers = new Map<string, THREE.Quaternion>();
    model.traverse((bone) => {
      if (/^(Index|Middle|Ring|Pinky|Thumb)\d[LR]$/.test(bone.name)) fingers.set(bone.name, bone.quaternion.clone());
    });
    return fingers;
  };
  const cupped = fingersOf(cup);
  const fingers = fingersOf(fist);
  model.updateMatrixWorld(true);
  const hand = (s: 'L' | 'R') => {
    const wrist = model.getObjectByName(`Wrist${s}`)!;
    const joint = (name: string): THREE.Vector3 => wrist.worldToLocal(model.getObjectByName(name + s)!.getWorldPosition(new THREE.Vector3()));
    const along = joint('Middle1');
    const down = joint('Pinky1').sub(joint('Index1'));
    const palm = s === 'L' ? down.clone().cross(along) : along.clone().cross(down);
    return new THREE.Quaternion().setFromRotationMatrix(frameOf(along, palm)).invert();
  };
  const own = { right: hand('R'), left: hand('L') };
  const palm = model.getObjectByName('Middle1R')!.position.length() * HELD.along; // a smaller hand holds nearer its wrist
  const wrist = (side: 'right' | 'left', h: Hold): Wrist => {
    const frame = frameOf(h.along, h.palm);
    const held = new THREE.Vector3(palm, HELD.palm, side === 'left' ? HELD.down : -HELD.down).applyMatrix4(frame);
    return { at: h.at.clone().sub(held), turn: new THREE.Quaternion().setFromRotationMatrix(frame).multiply(own[side]), cup: h.cup };
  };
  const guns = Object.fromEntries(Object.entries(HOLDS).map(([w, h]) => [w, { right: wrist('right', h.right), left: wrist('left', h.left) }])) as Record<WeaponId, { right: Wrist; left: Wrist }>;
  /** Where a hand on a bar has its wrist, and how it is turned (both in the world); `out`: the bar's middle out of the palm (m). */
  const onBar = (side: 'right' | 'left', b: Bar, at: THREE.Vector3, turn: THREE.Quaternion, out = HELD.palm): void => {
    _x.copy(b.along).normalize();
    _y.copy(b.palm).addScaledVector(_x, -b.palm.dot(_x)).normalize();
    _z.crossVectors(_x, _y);
    turn.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)).multiply(own[side]);
    at.copy(b.at).addScaledVector(_x, -palm).addScaledVector(_y, -out).addScaledVector(_z, side === 'left' ? -HELD.down : HELD.down);
  };
  mixer.stopAllAction();
  mixer.uncacheRoot(model);
  return { guns, fingers, cupped, onBar };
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
