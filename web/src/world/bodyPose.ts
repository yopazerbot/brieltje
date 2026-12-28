import * as THREE from 'three';

/**
 * A person's pose by the angles of their joints, as a physiotherapist measures them, laid straight on the game's figure
 * (net/swat.ts), whichever body it is: a skydiver's (world/skydive.ts). Hands and feet pulled to points in the air, with the
 * elbows and knees left to find their own way, gave limbs no person can make (Yoshi, 28 Dec 2026: "character movement still
 * needs a serious improvement, while falling from the sky").
 *
 * All angles in degrees, 0 for somebody standing up straight with their arms hanging, palms to the thighs, looking ahead:
 *   arch, bend, twist   the back: backwards, to the right, to the left
 *   nod, tilt, look     the head on it: up, over to the right, turned to the left
 *   lift, plane         the upper arm: 0 hanging, 90 level, 180 up; level it points to the side at plane 0, ahead at 90, and
 *                       behind the shoulders below 0
 *   roll, elbow, turn   the upper arm round its own length (level to the side and bent square, the hand points ahead at 0, up at
 *                       90), the elbow, and the forearm: the palm turned down (+) or up (-) from facing the other hand
 *   wrist, cock         the hand bent back (+) or to the palm (-), and to the thumb's side
 *   curl, fan           the fingers: 0 straight .. 1 a fist, and how far apart
 *   flex, out, spin     the thigh: ahead, to its own side, and round its own length with the toes outwards
 *   knee, point         the shin back, and the toes pointed
 *
 * The figure's own space here: x to its left, y up, z ahead. What its joints are at rest is read from its skeleton, so the
 * angles hold whatever pose the model was made in (it was taken for a T with the palms down, and is an A with bent elbows:
 * hence the bent hands). LIMITS is what joints allow: no pose, spring or gust goes past it.
 */
export type Pose = Float64Array;

const TRUNK = ['arch', 'bend', 'twist', 'nod', 'tilt', 'look'] as const;
const ARM = ['lift', 'plane', 'roll', 'elbow', 'turn', 'wrist', 'cock', 'curl', 'fan'] as const;
const LEG = ['flex', 'out', 'spin', 'knee', 'point'] as const;
type Trunk = Partial<Record<(typeof TRUNK)[number], number>>;
type Arm = Partial<Record<(typeof ARM)[number], number>>;
type Leg = Partial<Record<(typeof LEG)[number], number>>;

const places = <T extends string>(names: readonly T[]) => Object.fromEntries(names.map((n, i) => [n, i])) as Record<T, number>;
/** Where each angle is in a pose: the trunk's as they are, an arm's and a leg's from ARM_AT and LEG_AT on (0 left, 1 right). */
export const AT = { ...places(TRUNK), ...places(ARM), ...places(LEG) };
export const ARM_AT = [TRUNK.length, TRUNK.length + ARM.length] as const;
export const LEG_AT = [TRUNK.length + 2 * ARM.length, TRUNK.length + 2 * ARM.length + LEG.length] as const;
export const ANGLES = TRUNK.length + 2 * ARM.length + 2 * LEG.length;

const RANGE: Record<string, [number, number]> = {
  arch: [-55, 35], bend: [-28, 28], twist: [-32, 32], nod: [-45, 58], tilt: [-30, 30], look: [-60, 60],
  lift: [0, 172], plane: [-55, 125], roll: [-65, 92], elbow: [3, 142], turn: [-85, 80], wrist: [-55, 55], cock: [-22, 18], curl: [0, 1], fan: [0, 14],
  flex: [-22, 112], out: [-12, 42], spin: [-25, 40], knee: [1, 128], point: [-18, 52],
};
/** The least and the most of each angle: what a joint allows. */
export const LIMITS: readonly [Pose, Pose] = [0, 1].map((k) => {
  const p = new Float64Array(ANGLES);
  TRUNK.forEach((n, i) => (p[i] = RANGE[n][k]));
  for (const at of ARM_AT) ARM.forEach((n, i) => (p[at + i] = RANGE[n][k]));
  for (const at of LEG_AT) LEG.forEach((n, i) => (p[at + i] = RANGE[n][k]));
  return p;
}) as unknown as [Pose, Pose];

/** What an angle is called ('left knee'), for the tests. */
export const nameOf = (i: number): string => {
  if (i < TRUNK.length) return TRUNK[i];
  if (i < LEG_AT[0]) return `${i < ARM_AT[1] ? 'left' : 'right'} ${ARM[(i - ARM_AT[0]) % ARM.length]}`;
  return `${i < LEG_AT[1] ? 'left' : 'right'} ${LEG[(i - LEG_AT[0]) % LEG.length]}`;
};

/** A pose from its angles: `arms` and `legs` for both sides, `left` and `right` on top for one. What isn't named is as standing. */
export function pose(trunk: Trunk = {}, arms: Arm = {}, legs: Leg = {}, left: Arm & Leg = {}, right: Arm & Leg = {}): Pose {
  const p = new Float64Array(ANGLES);
  TRUNK.forEach((n, i) => (p[i] = trunk[n] ?? 0));
  for (const s of [0, 1]) {
    const own = { ...arms, ...legs, ...(s ? right : left) } as Arm & Leg;
    ARM.forEach((n, i) => (p[ARM_AT[s] + i] = own[n] ?? STAND[n] ?? 0));
    LEG.forEach((n, i) => (p[LEG_AT[s] + i] = own[n] ?? STAND[n] ?? 0));
  }
  return p;
}
const STAND: Record<string, number> = { lift: 12, elbow: 14, curl: 0.3, fan: 2, out: 4, spin: 6, knee: 4 };

/** Every angle within what its joint allows. */
export function clamp(p: Pose): Pose {
  for (let i = 0; i < ANGLES; i++) p[i] = Math.min(LIMITS[1][i], Math.max(LIMITS[0][i], p[i]));
  return p;
}

const RAD = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const SIDES = [['L', 1], ['R', -1]] as const; // his left is at +x
/** How the back's turn is shared over its bones, and the head's over the neck and the skull. */
const BACK = [['Hips', 0.16], ['Abdomen', 0.34], ['Torso', 0.3], ['Chest', 0.2]] as const;
const NECK = [['Neck', 0.4], ['Head', 0.6]] as const;
/** The collarbone goes with the arm: up from `from` degrees of lift on, and ahead or back with it (degrees per degree). */
const COLLAR = { from: 25, up: 0.24, most: 32, ahead: 0.17 };
/** The forearm's two bones take this much of the hand's turn, the wrist the rest. */
const FOREARM = 0.55;
/**
 * How far each finger's joints are bent, each on top of the one before (degrees): open on the wind, and in a fist; and to
 * the thumb's side of the middle one, side by side and for each degree of `fan`.
 */
const FINGERS: [string, number[], number[], number, number][] = [
  ['Index', [-4, 8, 15], [66, 162, 214], 3, 1], ['Middle', [-3, 11, 19], [72, 172, 227], 0, 0.1],
  ['Ring', [-1, 16, 25], [76, 178, 234], -3, -0.75], ['Pinky', [1, 21, 31], [80, 180, 236], -7, -1.7],
];
const THUMB = [[4, 10, 16], [26, 60, 104]] as const;

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const a1 = new THREE.Vector3(), e1 = new THREE.Vector3(), h1 = new THREE.Vector3(), f1 = new THREE.Vector3(), n1 = new THREE.Vector3(), d1 = new THREE.Vector3(), c1 = new THREE.Vector3();
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), s1 = new THREE.Vector3();

/** The turn whose x and y (made square to it) go along these two. */
const facing = (x: THREE.Vector3, y: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion => {
  v1.copy(x).normalize();
  v2.copy(y).addScaledVector(v1, -y.dot(v1)).normalize();
  v3.crossVectors(v1, v2);
  return out.setFromRotationMatrix(m1.makeBasis(v1, v2, v3));
};
const about = (axis: THREE.Vector3, degrees: number, out: THREE.Quaternion): THREE.Quaternion => out.setFromAxisAngle(axis, degrees * RAD);

/** An upper arm's direction for its lift and plane, and which way the elbow bends the forearm (`e`), on the chest. */
function upperArm(sx: number, lift: number, plane: number, roll: number, a: THREE.Vector3, e: THREE.Vector3): void {
  const l = lift * RAD, p = plane * RAD;
  a.set(sx * Math.sin(l) * Math.cos(p), -Math.cos(l), Math.sin(l) * Math.sin(p));
  // Swung up from hanging the shortest way, then rolled round its own length.
  h1.set(-Math.sin(p), 0, sx * Math.cos(p));
  e.copy(Z).applyQuaternion(q1.setFromAxisAngle(h1, l)).applyQuaternion(q1.setFromAxisAngle(a, -sx * roll * RAD));
}

interface Joint {
  bone: THREE.Object3D;
  above?: Joint;
  /** From the figure's space at rest onto the bone (the skeleton's own) */
  undo: THREE.Matrix4;
  /** At rest: its turn in the figure's space, the turn of what it hangs from (undone), and where it is (m) */
  rest: THREE.Quaternion;
  over: THREE.Quaternion;
  at: THREE.Vector3;
  /** Now: how far it is turned from rest, in the figure's space */
  now: THREE.Quaternion;
  /** What it was before (its own animation's), to mix with */
  q: THREE.Quaternion;
  p: THREE.Vector3;
}

/** The game's figure, posed by the angles of its joints. */
export class Person {
  private readonly joints = new Map<string, Joint>();
  private readonly hung: Joint[] = [];
  /** Rest directions: of an arm (its frame), a hand, a leg and a foot, left then right */
  private readonly sides: {
    upper: THREE.Quaternion; fore: THREE.Quaternion; hand: THREE.Quaternion; twist: number; long: [number, number];
    thigh: THREE.Quaternion; shin: THREE.Quaternion; foot: THREE.Quaternion; leg: [number, number]; palm: THREE.Vector3;
    /** On its own bone: the knee's hinge, on the thigh; the shin's way down; and the sole's two ends, from the ankle */
    hinge: THREE.Vector3; down: THREE.Vector3; sole: [THREE.Vector3, THREE.Vector3];
    /** What a closed hand holds: its middle, and the way the knuckles run, to the thumb's side (at rest) */
    grip: THREE.Vector3; row: THREE.Vector3;
    /** Each finger's bones: bent round `axis` from `rest` on, and from the side it lies to (`aside`) to its place in the row */
    fingers: { joint: Joint; axis: THREE.Vector3; rest: number; open: number; fist: number; aside: number; row: number; fan: number }[];
  }[] = [];
  /** The figure's own bones and what they were bound with: its rest pose. */
  readonly skeleton: THREE.Skeleton;
  readonly root: THREE.Object3D;
  private readonly holder: THREE.Object3D;

  /** `root`: the figure (net/swat.ts Body.root), facing -z, inside `holder`. Throws for a figure without these bones (a block figure). */
  constructor(root: THREE.Object3D, holder: THREE.Object3D) {
    this.root = root;
    this.holder = holder;
    let mesh: THREE.SkinnedMesh | null = null;
    root.traverse((o) => void ((o as THREE.SkinnedMesh).isSkinnedMesh && (!mesh || o.name === 'SwatFigure') && (mesh = o as THREE.SkinnedMesh)));
    if (!mesh) throw new Error('a figure without bones');
    const { skeleton } = mesh as THREE.SkinnedMesh;
    this.skeleton = skeleton;
    const scale = new THREE.Vector3();
    skeleton.bones.forEach((bone, i) => {
      const at = new THREE.Vector3(), rest = new THREE.Quaternion();
      m1.copy(skeleton.boneInverses[i]).invert().decompose(at, rest, scale);
      this.joints.set(bone.name, { bone, undo: skeleton.boneInverses[i], rest, over: new THREE.Quaternion(), at, now: new THREE.Quaternion(), q: new THREE.Quaternion(), p: new THREE.Vector3() });
    });
    for (const [name, j] of this.joints) {
      const above = this.joints.get(j.bone.parent?.name ?? '');
      if (!above || name === 'Body' || name.startsWith('Foot')) continue; // those hang from the root (under)
      j.above = above;
      j.over.copy(above.rest).invert();
      this.hung.push(j);
    }
    for (const [s, sx] of SIDES) {
      const at = (n: string) => this.joint(n + s).at;
      const way = (a: string, b: string) => at(b).clone().sub(at(a)).normalize();
      const up = way('UpperArm', 'LowerArm'), fore = way('LowerArm', 'Wrist'), hinge = up.clone().cross(fore).normalize();
      // The palm, square to the hand: from the knuckles' row and the middle finger.
      const along = way('Wrist', 'Middle1'), row = at('Index1').clone().sub(at('Pinky1'));
      const palm = along.clone().cross(row).multiplyScalar(sx).normalize();
      const flat = palm.clone().addScaledVector(fore, -palm.dot(fore)).normalize(), none = hinge.clone().multiplyScalar(sx);
      const thigh = way('UpperLeg', 'LowerLeg'), shin = way('LowerLeg', 'Foot');
      const toes = way('Foot', 'Toe').setY(0);
      row.addScaledVector(along, -row.dot(along)).normalize(); // to the thumb's side
      const lies = (f: string) => {
        const to = way(`${f}1`, `${f}2`);
        return Math.atan2(to.dot(row), to.dot(along)) / RAD;
      };
      const straight = lies('Middle');
      const fingers = FINGERS.flatMap(([f, open, fist, near, fan]) => {
        const aside = lies(f), ahead = along.clone().multiplyScalar(Math.cos(aside * RAD)).addScaledVector(row, Math.sin(aside * RAD));
        return [0, 1, 2].map((k) => {
          const to = way(`${f}${Math.min(k, 1) + 1}`, `${f}${Math.min(k, 1) + 2}`); // the last one lies as the one before
          return { joint: this.joint(`${f}${k + 1}${s}`), axis: ahead.clone().cross(palm), rest: Math.atan2(to.dot(palm), to.dot(ahead)) / RAD, open: open[k], fist: fist[k], aside, row: straight + near, fan };
        });
      });
      // The thumb closes across the palm, over the fingers.
      const across = way('Thumb1', 'Thumb2').cross(palm.clone().multiplyScalar(0.55).addScaledVector(row, -0.85)).normalize();
      for (const k of [0, 1, 2]) fingers.push({ joint: this.joint(`Thumb${k + 1}${s}`), axis: across, rest: 0, open: THUMB[0][k], fist: THUMB[1][k], aside: 0, row: 0, fan: 0 });
      this.sides.push({
        upper: facing(up, hinge.clone().cross(up), new THREE.Quaternion()).invert(),
        fore: facing(fore, hinge, new THREE.Quaternion()).invert(),
        hand: facing(along, palm, new THREE.Quaternion()).invert(),
        twist: Math.atan2(none.clone().cross(flat).dot(fore), none.dot(flat)) / RAD,
        long: [at('UpperArm').distanceTo(at('LowerArm')), at('LowerArm').distanceTo(at('Wrist'))],
        thigh: facing(thigh, X, new THREE.Quaternion()).invert(),
        shin: facing(shin, X, new THREE.Quaternion()).invert(),
        foot: facing(toes, Y.clone().negate(), new THREE.Quaternion()).invert(),
        leg: [at('UpperLeg').distanceTo(at('LowerLeg')), at('LowerLeg').distanceTo(at('Foot'))],
        hinge: X.clone().applyQuaternion(this.joint(`UpperLeg${s}`).rest.clone().invert()), down: shin.clone().applyQuaternion(this.joint(`LowerLeg${s}`).rest.clone().invert()),
        sole: [new THREE.Vector3(0, -at('Foot').y, -0.07), new THREE.Vector3(0, -at('Foot').y, at('Toe').z - at('Foot').z + 0.06)],
        grip: at('Middle1').clone().addScaledVector(along, -0.012).addScaledVector(palm, 0.034), row,
        palm, fingers,
      });
    }
    this.joint('Body');
  }

  private joint(name: string): Joint {
    const j = this.joints.get(name);
    if (!j) throw new Error(`the figure has no bone ${name}`);
    return j;
  }

  /** Where a joint is at rest, standing (m, the figure's space: x to its left, z ahead). */
  restOf(name: string): THREE.Vector3 {
    return this.joint(name).at;
  }

  /** How far a bone was turned from rest at the last `lay` (the figure's space). */
  turned(name: string): THREE.Quaternion {
    return this.joint(name).now;
  }

  /** Where something worn is now, in the world: at `at` when the figure is at rest, carried by these bones, each with its share. */
  worn({ at, bones, shares }: { at: THREE.Vector3; bones: string[]; shares: number[] }, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    for (let i = 0; i < bones.length; i++) if (shares[i] > 0) out.addScaledVector(this.on(bones[i], s1.copy(at)), shares[i]);
    return out;
  }

  /** What hand `i` (0 left, 1 right) holds, in the world: its middle, and the way the knuckles run, to the thumb's side. */
  grip(i: 0 | 1, at: THREE.Vector3, row: THREE.Vector3): void {
    const { grip, row: along } = this.sides[i], wrist = `Wrist${SIDES[i][0]}`;
    this.on(wrist, at.copy(grip));
    this.on(wrist, row.copy(grip).add(along)).sub(at).normalize();
  }

  /** A place on the figure at rest, on this bone: where it is now, in the world. */
  private on(name: string, at: THREE.Vector3): THREE.Vector3 {
    const { bone, undo } = this.joint(name);
    return at.applyMatrix4(undo).applyMatrix4(bone.matrixWorld);
  }

  private readonly hips = new THREE.Vector3();
  private readonly feet = [new THREE.Vector3(), new THREE.Vector3()] as const;
  /** How far the last `lay` brought it down onto its soles (m) */
  sunk = 0;
  private readonly chain = new Map<string, string[]>();

  /** Where a joint is now, in the figure's space: from the pelvis up or down. */
  private place(name: string, out: THREE.Vector3): THREE.Vector3 {
    let way = this.chain.get(name);
    if (!way) {
      way = [];
      for (let b: THREE.Object3D | null = this.joint(name).bone; b && b.name !== 'Body'; b = b.parent) way.unshift(b.name);
      this.chain.set(name, way);
    }
    out.copy(this.hips);
    let above = this.joint('Body');
    for (const n of way) {
      const j = this.joint(n);
      out.add(s1.copy(j.at).sub(above.at).applyQuaternion(above.now));
      above = j;
    }
    return out;
  }

  /** The trunk's bones, from the pelvis' turn to the head's and the collarbones'. */
  private trunk(p: Pose, turn: THREE.Quaternion): void {
    const { now } = this.joint('Body');
    now.copy(turn);
    let above = now;
    for (const [n, k] of BACK) {
      const j = this.joint(n);
      j.now.copy(above).multiply(about(X, -p[AT.arch] * k, q1)).multiply(about(Z, p[AT.bend] * k, q1)).multiply(about(Y, p[AT.twist] * k, q1));
      above = j.now;
    }
    const chest = above;
    for (const [n, k] of NECK) {
      const j = this.joint(n);
      j.now.copy(above).multiply(about(Y, p[AT.look] * k, q1)).multiply(about(X, -p[AT.nod] * k, q1)).multiply(about(Z, p[AT.tilt] * k, q1));
      above = j.now;
    }
    SIDES.forEach(([s, sx], i) => {
      const lift = p[ARM_AT[i] + AT.lift], plane = p[ARM_AT[i] + AT.plane];
      const up = Math.min(COLLAR.most, Math.max(0, lift - COLLAR.from) * COLLAR.up), out = Math.sin(lift * RAD);
      this.joint(`Shoulder${s}`).now.copy(chest).multiply(about(Y, -sx * COLLAR.ahead * out * plane, q1)).multiply(about(Z, sx * up, q1));
    });
  }

  /**
   * The arm that puts the wrist on `target` (the holder's space) with the elbow towards `pole` (a direction on the chest: x out
   * to its own side, y up, z ahead), written into `to`: lift, plane, roll and elbow. The trunk goes by `p` and `turn`, its hips at `hips`.
   */
  reach(p: Pose, hips: THREE.Vector3, turn: THREE.Quaternion, i: 0 | 1, target: THREE.Vector3, pole: THREE.Vector3, to: Pose): void {
    const [s, sx] = SIDES[i], at = ARM_AT[i], [l1, l2] = this.sides[i].long;
    this.hips.copy(hips);
    const keep = [p[at + AT.lift], p[at + AT.plane]];
    // The shoulder's joint goes with the arm (the collarbone), so twice.
    for (let pass = 0; pass < 2; pass++) {
      this.trunk(p, turn);
      this.place(`UpperArm${s}`, c1);
      const v = d1.set(-target.x, target.y, -target.z).sub(c1).applyQuaternion(q2.copy(this.joint('Chest').now).invert());
      const far = Math.min(v.length(), (l1 + l2) * 0.998);
      v.normalize();
      const bend = Math.acos(Math.min(1, Math.max(-1, (far * far - l1 * l1 - l2 * l2) / (2 * l1 * l2))));
      const off = Math.atan2(l2 * Math.sin(bend), l1 + l2 * Math.cos(bend));
      n1.set(sx * pole.x, pole.y, pole.z).addScaledVector(v, -(sx * pole.x * v.x + pole.y * v.y + pole.z * v.z));
      if (n1.lengthSq() < 1e-6) n1.set(sx, 0, 0).addScaledVector(v, -sx * v.x);
      n1.normalize();
      a1.copy(v).multiplyScalar(Math.cos(off)).addScaledVector(n1, Math.sin(off));
      f1.copy(v).multiplyScalar(Math.sin(off)).addScaledVector(n1, -Math.cos(off)); // which way the forearm bends from there
      const lift = Math.acos(Math.min(1, Math.max(-1, -a1.y))) / RAD, plane = Math.atan2(a1.z, sx * a1.x) / RAD;
      upperArm(sx, lift, plane, 0, v1, e1);
      const roll = (-sx * Math.atan2(v2.crossVectors(e1, f1).dot(a1), e1.dot(f1))) / RAD;
      to[at + AT.lift] = p[at + AT.lift] = lift;
      to[at + AT.plane] = p[at + AT.plane] = plane;
      to[at + AT.roll] = roll;
      to[at + AT.elbow] = Math.max(3, bend / RAD);
    }
    [p[at + AT.lift], p[at + AT.plane]] = keep;
  }

  /** The pose the figure had (its own animation's), for `lay` with a weight below 1. */
  private keep(): void {
    for (const [, j] of this.joints) {
      j.q.copy(j.bone.quaternion);
      j.p.copy(j.bone.position);
    }
  }

  /**
   * Puts the figure in pose `p`, its pelvis at `hips` (m, the figure's space: from its feet's place, x to its left, z ahead),
   * turned by `turn` from standing. `weight` below 1 mixes that with the pose the figure had: to hand it back gently. `stand`
   * of it is set down on the ground at its feet's place, by its lowest sole.
   */
  lay(p: Pose, hips: THREE.Vector3, turn: THREE.Quaternion, weight = 1, stand = 0): void {
    if (weight < 1) this.keep();
    this.joint('Body').bone.parent!.updateWorldMatrix(true, false);
    this.hips.copy(hips);
    this.trunk(p, turn);
    const chest = this.joint('Chest').now;
    SIDES.forEach(([s, sx], i) => {
      const arm = ARM_AT[i], leg = LEG_AT[i], of = this.sides[i];
      // The arm.
      upperArm(sx, p[arm + AT.lift], p[arm + AT.plane], p[arm + AT.roll], a1, e1);
      this.joint(`UpperArm${s}`).now.copy(chest).multiply(facing(a1, e1, q2)).multiply(of.upper);
      const bend = p[arm + AT.elbow] * RAD;
      f1.copy(a1).multiplyScalar(Math.cos(bend)).addScaledVector(e1, Math.sin(bend));
      h1.crossVectors(a1, e1);
      const twist = sx * p[arm + AT.turn];
      about(f1, (twist - of.twist) * FOREARM, q3);
      this.joint(`LowerArm${s}`).now.copy(chest).multiply(q3).multiply(facing(f1, h1, q2)).multiply(of.fore);
      // The hand: along the forearm, its palm by the turn, bent back and to the side.
      n1.copy(h1).multiplyScalar(sx).applyQuaternion(about(f1, twist, q3));
      const w = p[arm + AT.wrist] * RAD, side = p[arm + AT.cock] * RAD;
      d1.copy(f1).multiplyScalar(Math.cos(w)).addScaledVector(n1, -Math.sin(w));
      n1.multiplyScalar(Math.cos(w)).addScaledVector(f1, Math.sin(w));
      c1.crossVectors(n1, d1).multiplyScalar(sx); // the thumb's side
      d1.multiplyScalar(Math.cos(side)).addScaledVector(c1, Math.sin(side));
      const hand = this.joint(`Wrist${s}`).now.copy(chest).multiply(facing(d1, n1, q2)).multiply(of.hand);
      const curl = p[arm + AT.curl], fan = p[arm + AT.fan] * (1 - curl);
      for (const f of of.fingers) f.joint.now.copy(hand).multiply(about(of.palm, sx * (f.row + f.fan * fan - f.aside), q1)).multiply(about(f.axis, f.open + (f.fist - f.open) * curl - f.rest, q1));
      // The leg.
      q3.copy(turn).multiply(about(X, -p[leg + AT.flex], q1)).multiply(about(Z, sx * p[leg + AT.out], q1)).multiply(about(Y, sx * p[leg + AT.spin], q1));
      a1.copy(Y).negate().applyQuaternion(q3);
      h1.copy(X).applyQuaternion(q3); // the knee's hinge
      this.joint(`UpperLeg${s}`).now.copy(facing(a1, h1, q2)).multiply(of.thigh);
      f1.copy(a1).applyQuaternion(about(h1, p[leg + AT.knee], q1));
      this.joint(`LowerLeg${s}`).now.copy(facing(f1, h1, q2)).multiply(of.shin);
      const tip = p[leg + AT.point] * RAD;
      d1.crossVectors(f1, h1); // where the foot points, square to the shin
      n1.copy(f1).multiplyScalar(Math.cos(tip)).addScaledVector(d1, -Math.sin(tip)); // out of the sole
      d1.multiplyScalar(Math.cos(tip)).addScaledVector(f1, Math.sin(tip));
      this.joint(`Foot${s}`).now.copy(facing(d1, n1, q2)).multiply(of.foot);
      this.joint(`Toe${s}`).now.copy(this.joint(`Foot${s}`).now);
      // The foot hangs from the figure's root, not from its shin: it goes where the shin ends.
      this.place(`UpperLeg${s}`, this.feet[i]).addScaledVector(a1, of.leg[0]).addScaledVector(f1, of.leg[1]);
    });
    this.sunk = 0;
    if (stand > 0) {
      let low = Infinity;
      SIDES.forEach(([s], i) => {
        for (const end of this.sides[i].sole) low = Math.min(low, this.feet[i].y + v1.copy(end).applyQuaternion(this.joint(`Foot${s}`).now).y);
      });
      this.sunk = low * stand;
      for (const at of [this.hips, ...this.feet]) at.y -= this.sunk;
    }
    this.under(this.joint('Body'), this.hips);
    SIDES.forEach(([s], i) => this.under(this.joint(`Foot${s}`), this.feet[i]));
    // Each other bone from what it hangs from, both turned from rest.
    for (const j of this.hung) j.bone.quaternion.copy(j.over).multiply(q1.copy(j.above!.now).invert()).multiply(j.now).multiply(j.rest);
    if (weight < 1) {
      for (const [, j] of this.joints) {
        q1.copy(j.bone.quaternion);
        j.bone.quaternion.copy(j.q).slerp(q1, weight);
        j.bone.position.lerpVectors(j.p, j.bone.position, weight);
      }
      this.meet();
    }
    this.root.updateMatrixWorld(true);
  }

  /**
   * The legs of a mixed pose, all in the space of the figure's root: with each bone mixed by itself the shin ended short of the
   * foot, which hangs from the root and not from the shin, and tore into strips. Each knee bends by what is left between the
   * hip and the ankle, its own way round.
   */
  private meet(): void {
    const body = this.joint('Body').bone;
    SIDES.forEach(([s], i) => {
      const { leg: [l1, l2], hinge, down } = this.sides[i];
      const upper = this.joint(`UpperLeg${s}`).bone, lower = this.joint(`LowerLeg${s}`).bone, foot = this.joint(`Foot${s}`).bone;
      const hip = v1.copy(upper.position).applyQuaternion(body.quaternion).add(body.position);
      q1.copy(body.quaternion).multiply(upper.quaternion);
      q2.copy(q1).multiply(lower.quaternion);
      a1.copy(lower.position).applyQuaternion(q1).normalize();
      f1.copy(down).applyQuaternion(q2);
      d1.copy(foot.position).sub(hip);
      const far = Math.min((l1 + l2) * 0.999, Math.max(Math.abs(l1 - l2) + 0.02, d1.length()));
      d1.normalize();
      const bend = Math.acos(Math.min(1, Math.max(-1, (far * far - l1 * l1 - l2 * l2) / (2 * l1 * l2))));
      h1.crossVectors(a1, f1);
      if (h1.lengthSq() < 0.003) h1.copy(hinge).applyQuaternion(q1);
      q3.setFromAxisAngle(h1.normalize(), bend - a1.angleTo(f1));
      q2.premultiply(q3);
      c1.copy(a1).multiplyScalar(l1).addScaledVector(f1.applyQuaternion(q3), l2).normalize();
      q3.setFromUnitVectors(c1, d1); // and the leg as a whole swings to it
      q1.premultiply(q3);
      q2.premultiply(q3);
      lower.quaternion.copy(q1).invert().multiply(q2);
      upper.quaternion.copy(body.quaternion).invert().multiply(q1);
      foot.position.copy(hip).addScaledVector(d1, far);
    });
  }

  /** The pelvis and the feet hang from the figure's root, wherever its own animation left that: put where they belong in the holder's space. */
  private under(j: Joint, at: THREE.Vector3): void {
    const { bone } = j, above = bone.parent!;
    m1.copy(this.holder.matrixWorld).invert().multiply(above.matrixWorld).invert(); // from the holder's space into what holds it
    v2.set(-at.x, at.y, -at.z).applyMatrix4(m1);
    // Half a turn between the figure's space and the holder's.
    q1.setFromRotationMatrix(m2.extractRotation(m1)).multiply(HALF).multiply(j.now).multiply(j.rest);
    bone.position.copy(v2);
    bone.quaternion.copy(q1);
  }
}
const HALF = new THREE.Quaternion(0, 1, 0, 0);
