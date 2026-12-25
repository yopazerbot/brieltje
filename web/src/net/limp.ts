import * as THREE from 'three';
import { Flinch, partAt, PERSON, strengthOf } from '../world/flinch';
import { HEAD_UP, PART_BONES, PARTS, Ragdoll, segmentOf, SEGS, type RagdollWorld } from '../world/ragdoll';
import type { Body, Pose } from './swat';

/**
 * A player's figure going down (net/swat.ts). Big games let physics take over from the pose the body is in, pushed the
 * way the hit went, so no two falls are alike; one recorded fall, the same whichever way you were hit, reads as a
 * puppet. Here the solver of the fallen zombies (world/ragdoll.ts) moves the figure's own bones: `limping` wraps a
 * figure's `animate`. On Low, in deep water, or for someone already down when first seen, the recorded fall plays.
 *
 * And a hit that doesn't put them down (`Jolt`): the body takes it by where it lands.
 *
 * Only what is drawn: the server decides every hit, and where a player is stays where their states say.
 */

/** Where a blow came from (the world, m), how hard it pushes (m/s) and how much of that goes up (a blast); for a hit of yours, the point it met them at, and whether that is their head. */
export interface Blow {
  x: number;
  z: number;
  power?: number;
  up?: number;
  at?: { x: number; y: number; z: number };
  head?: boolean;
}

let world: RagdollWorld | null = null;
/** The blocks they fall on (main.ts, once). */
export function limpWorld(w: RagdollWorld): void {
  world = w;
}

const LATE = 0.5; // s after the fall began: a push that arrives later than this comes too late
const KEEP = 1; // s a blow is kept for the fall it may cause (the word that they are down comes a little later)
const UP_AGAIN = 0.5; // s from where they lay to the pose they get up in
const SQUAT = 0.38; // s of it on bent knees: the feet under them first, then up
const FAR = 90; // m: further off the recorded fall does
const KNEE = 0.06, HEEL = 0.07; // m a knee's and an ankle's joint are over the ground on it
const TOES = 0.1; // m from the joint of the toes to their tip
const UNDER = -0.005; // m: where that is to the ground with a foot standing flat (it goes on along the line from the ankle)

/** The solver's names for this skeleton's joints (PART_BONES' order). */
const JOINTS: Record<string, string> = {
  hips: 'Body', chest: 'Chest', neck: 'Neck', head: 'Head',
  upperarml: 'UpperArmL', lowerarml: 'LowerArmL', handl: 'WristL', upperarmr: 'UpperArmR', lowerarmr: 'LowerArmR', handr: 'WristR',
  upperlegl: 'UpperLegL', lowerlegl: 'LowerLegL', footl: 'FootL', upperlegr: 'UpperLegR', lowerlegr: 'LowerLegR', footr: 'FootR',
};
/** The bones the solver moves, a parent before its children: [name, its part's name, the part it bends towards, how far]. */
const DRIVEN: [string, string, string?, number?][] = [
  ['Body', 'hips'], ['Hips', 'hips'], ['Abdomen', 'hips', 'chest', 0.33], ['Torso', 'hips', 'chest', 0.67], ['Chest', 'chest'], ['Neck', 'head', 'chest', 0.5], ['Head', 'head'],
  ['ShoulderL', 'chest'], ['UpperArmL', 'upperarml'], ['LowerArmL', 'lowerarml'], ['WristL', 'lowerarml'],
  ['ShoulderR', 'chest'], ['UpperArmR', 'upperarmr'], ['LowerArmR', 'lowerarmr'], ['WristR', 'lowerarmr'],
  ['UpperLegL', 'upperlegl'], ['LowerLegL', 'lowerlegl'], ['FootL', 'lowerlegl'],
  ['UpperLegR', 'upperlegr'], ['LowerLegR', 'lowerlegr'], ['FootR', 'lowerlegr'],
];

interface Moved {
  bone: THREE.Object3D;
  seg: number;
  to: number;
  bend: number;
  /** In the world as it fell, and now */
  start: THREE.Matrix4;
  now: THREE.Matrix4;
  /** Its own place and turn as `animate` left them (put back before the next one: the mixer only writes what changes) */
  p: THREE.Vector3;
  q: THREE.Quaternion;
  /** As it lay when they got up */
  lieP: THREE.Vector3;
  lieQ: THREE.Quaternion;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3();

/** `body`'s animate, with the fall of `figure` (its skinned mesh) left to physics. `low`: whether the plain fall must do.
 * `gun`: the one in their hands now. `named`: another skeleton's own name for one of these bones ('' for none). */
export function limping(body: Body, figure: THREE.SkinnedMesh, low: () => boolean, gun: () => THREE.Object3D | null, named: (bone: string) => string = (n) => n): Body {
  const own = new Map(figure.skeleton.bones.map((b) => [b.name, b]));
  const byName = { get: (n: string) => own.get(named(n)) };
  const joints = PART_BONES.map((n) => byName.get(JOINTS[n]));
  const moved: Moved[] = [];
  for (const [name, part, to, bend] of DRIVEN) {
    const bone = byName.get(name);
    if (bone) moved.push({ bone, seg: segmentOf(part), to: segmentOf(to ?? part), bend: bend ?? 0, start: new THREE.Matrix4(), now: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), lieP: new THREE.Vector3(), lieQ: new THREE.Quaternion() });
  }
  if (joints.some((j) => !j)) return body;
  const at = new Map(moved.map((m) => [m.bone, m]));
  const frames = new Float32Array(SEGS * 16);
  const segs = Array.from({ length: SEGS }, () => new THREE.Matrix4());
  const pose = body.animate.bind(body);
  // The feet, as the solver has none (they hang from the shins): each with the joint of its toes and its shin.
  const feet = ['L', 'R'].flatMap((s) => {
    const m = at.get(byName.get(`Foot${s}`)!), shin = at.get(byName.get(`LowerLeg${s}`)!), toe = byName.get(`Toe${s}`);
    return m && shin && toe?.parent === m.bone ? [{ m, shin, toe, by: 0 }] : [];
  });
  let rag: Ragdoll | null = null;
  let pushed = false; // it fell with a blow known
  let held = false; // the bones are where the solver put them, not where `animate` did
  let was: boolean | null = null; // alive the frame before
  let upT = UP_AGAIN;
  let blow: (Blow & { left: number }) | null = null;
  let away: THREE.Object3D | null = null; // the gun, out of sight till the hands are where it is held
  const from = new THREE.Vector3(); // where the root was the frame before, for its speed
  const speed = new THREE.Vector3();

  const shove = (b: Blow) => {
    if (!rag) return;
    const [x, y, z] = rag.p;
    const dx = x - b.x, dz = z - b.z;
    const l = Math.hypot(dx, dz) || 1;
    const k = b.power ?? 1.8;
    const side = (Math.random() - 0.5) * 0.5 * k; // not all alike
    rag.push((dx / l) * k - (dz / l) * side, 0.3 + (b.up ?? 0) * k, (dz / l) * k + (dx / l) * side, b.up ? null : { x, y: y + 0.35, z }, 0.5);
  };

  const start = (p: Pose): void => {
    const root = body.root;
    if (!world || low() || p.swim || (p.wade ?? 0) > 0.6 || p.far > FAR) return;
    const pts = new Float64Array(PARTS * 3);
    joints.forEach((j, i) => {
      const e = j!.matrixWorld.elements;
      _p.set(e[12], e[13], e[14]);
      if (i === 3) _p.addScaledVector(_p2.set(e[4], e[5], e[6]).normalize(), HEAD_UP * 1.75);
      pts.set([_p.x, _p.y, _p.z], i * 3);
    });
    root.getWorldPosition(_p);
    if (!(Math.hypot(pts[0] - _p.x, pts[1] - _p.y, pts[2] - _p.z) < 3)) return; // not drawn where they are now
    for (const m of moved) m.start.copy(m.bone.matrixWorld);
    _p.set(0, 0, -1).transformDirection(root.matrixWorld);
    const fx = _p.x, fz = _p.z;
    if (speed.length() > 6) speed.setLength(6);
    const vel = new Float64Array(PARTS * 3);
    for (let i = 0; i < PARTS; i++) vel.set([speed.x, Math.max(-6, Math.min(3, speed.y)), speed.z], i * 3);
    rag = new Ragdoll(pts, { fwd: [fx, fz], vel });
    pushed = !!blow;
    shove(blow ?? { x: pts[0] + fx, z: pts[2] + fz, power: 1.2 });
    blow = null;
    // The knees give, so the body doesn't stand balanced on stiff legs.
    rag.push(fx * 0.8, 0, fz * 0.8, { x: pts[0], y: pts[1] - 0.45, z: pts[2] }, 0.25, 0);
    figure.frustumCulled = false; // it may come to lie outside its ball
    for (const f of feet) f.by = 0;
  };

  /** A foot with its toes in the ground, as with someone on their knees or on their front: turned about its ankle until they lie on it,
   * stretched along the shin, or bent up if that is much nearer. */
  const layFoot = (f: (typeof feet)[number], ease: number): void => {
    const now = f.m.now;
    _p.setFromMatrixPosition(now);
    _p2.copy(f.toe.position).applyMatrix4(now).sub(_p);
    const reach = _p2.length() + TOES;
    _p2.normalize(); // from the ankle to the toes
    _s.setFromMatrixPosition(f.shin.now).sub(_p).normalize().negate(); // on along the shin: stretched all the way
    const c = _p2.dot(_s), si = Math.sqrt(Math.max(0, 1 - c * c));
    if (si < 0.1) return;
    const low = (world!.groundAt(_p.x + _p2.x * reach, _p.z + _p2.z * reach, _p.y, 0.1).y + UNDER - _p.y) / reach;
    let by = 0;
    if (_p2.y < low) {
      // Turned by x towards the shin's line the toes are at y cos x + k sin x: as far as brings them up to `low`, either way round.
      const k = (_s.y - _p2.y * c) / si, top = Math.PI + Math.atan2(-k, -_p2.y), up = Math.acos(Math.max(-1, Math.min(1, low / Math.hypot(_p2.y, k))));
      const on = Math.min(top - up, Math.acos(c)), back = 2 * Math.PI - top - up;
      by = back < on * 0.5 ? -Math.min(back, 0.6) : on;
    }
    f.by += (by - f.by) * ease;
    if (Math.abs(f.by) < 1e-3) return;
    _q.setFromAxisAngle(_p2.cross(_s).divideScalar(si), f.by);
    _m.makeRotationFromQuaternion(_q);
    now.setPosition(0, 0, 0).premultiply(_m).setPosition(_p);
  };

  /** Half-way up a knee or an ankle would go through the ground: the whole body a little higher. */
  const overGround = (): void => {
    body.root.getWorldPosition(_p);
    const feetAt = _p.y;
    let up = 0;
    for (const m of moved) m.bone.updateWorldMatrix(m === moved[0], false);
    for (const f of feet) {
      for (const [m, over] of [[f.shin, KNEE], [f.m, HEEL]] as const) {
        const e = m.bone.matrixWorld.elements;
        up = Math.max(up, world!.groundAt(e[12], e[14], feetAt, 0.3).y + over - e[13]);
      }
    }
    if (up < 1e-3) return;
    up = Math.min(up, 0.08); // no higher: the body would hang in the air
    for (const m of moved) {
      const parent = m.bone.parent!;
      if (at.has(parent)) continue; // it goes along
      _p.copy(m.bone.position).applyMatrix4(parent.matrixWorld);
      _p.y += up;
      m.bone.position.copy(_p.applyMatrix4(_m.copy(parent.matrixWorld).invert()));
    }
  };

  /** The bones to where the solver has their parts. */
  const lay = (dt: number): void => {
    const ease = 1 - Math.exp(-14 * dt);
    rag!.frames(frames);
    segs.forEach((s, i) => s.fromArray(frames, i * 16));
    moved[0].bone.parent!.updateWorldMatrix(true, false);
    for (const m of moved) {
      m.now.multiplyMatrices(segs[m.seg], m.start);
      if (m.bend) {
        _m.multiplyMatrices(segs[m.to], m.start).decompose(_p2, _q2, _s);
        m.now.decompose(_p, _q, _s);
        m.now.compose(_p.lerp(_p2, m.bend), _q.slerp(_q2, m.bend), _s);
      }
      const parent = m.bone.parent!;
      for (const f of feet) if (f.m === m) layFoot(f, ease);
      const up = at.get(parent)?.now ?? (parent.updateWorldMatrix(true, false), parent.matrixWorld);
      _m.copy(up).invert().multiply(m.now).decompose(m.bone.position, m.bone.quaternion, _s);
    }
  };

  body.animate = (dt, p) => {
    if (blow && (blow.left -= dt) <= 0) blow = null;
    if (held) {
      for (const m of moved) m.bone.position.copy(m.p), m.bone.quaternion.copy(m.q);
      held = false;
    }
    if (away) (away.visible = away === gun()), (away.userData.away = false), (away = null);
    if (was === true && !p.alive) start(p); // from the bones as they were last drawn
    if (p.alive && rag) {
      // Helped up where they lay: from there into the pose they get up in. Back somewhere else: at once.
      body.root.getWorldPosition(_p);
      upT = Math.hypot(rag.p[0] - _p.x, rag.p[2] - _p.z) < 2.5 ? 0 : UP_AGAIN;
      rag = null;
      figure.frustumCulled = true;
      body.lies = null;
    }
    was = p.alive;
    const squat = p.alive && upT < SQUAT && !p.crouch;
    if (squat) p.crouch = true;
    if (upT === 0 && p.alive) pose(0.4, p); // down on those knees already, unseen: the limbs then have one way to go
    pose(dt, p);
    if (squat) p.crouch = false;
    if (rag) {
      if (rag.awake && world) rag.step(dt, world, 6, 4);
    } else if (upT >= UP_AGAIN) {
      if (dt > 0) {
        body.root.getWorldPosition(_p);
        speed.copy(_p).sub(from).divideScalar(dt);
        from.copy(_p);
      }
      return;
    }
    for (const m of moved) m.p.copy(m.bone.position), m.q.copy(m.bone.quaternion);
    held = true;
    if (rag) {
      lay(dt);
      for (const m of moved) m.lieP.copy(m.bone.position), m.lieQ.copy(m.bone.quaternion);
      body.lies = { x: rag.p[0], y: rag.lowest(), z: rag.p[2] };
      return;
    }
    upT += dt;
    // From where they lie in the world, also as the figure turns to where they look or walks on at once.
    moved[0].bone.parent!.updateWorldMatrix(true, false);
    _m.copy(moved[0].bone.parent!.matrixWorld).invert().multiply(moved[0].now).decompose(moved[0].lieP, moved[0].lieQ, _s);
    const w = 1 - THREE.MathUtils.smoothstep(upT, 0, UP_AGAIN);
    if (w > 0.12 && (away = gun())) (away.visible = false), (away.userData.away = true); // (your own figure's fade shows it otherwise)
    for (const m of moved) m.bone.position.lerp(m.lieP, w), m.bone.quaternion.slerp(m.lieQ, w);
    if (world) overGround();
  };
  body.fell = (b) => {
    if (!rag) blow = { ...b, left: KEEP };
    else if (!pushed && rag.age < LATE) (pushed = true), shove(b); // their states were first
  };
  const flinch = body.flinch?.bind(body);
  body.flinch = (by) => {
    flinch?.(by);
    if (by) body.fell!(by); // the last one, perhaps
  };
  return body;
}

/**
 * A body rocked by a hit that doesn't put it down, by where it landed (world/flinch.ts): the head snaps back, a shoulder is
 * turned away, the belly folds over it, a leg gives. For figures posed bone by bone, facing down their root's own -z.
 */
export class Jolt {
  private f = new Flinch();
  private on = false;
  private axes = [new THREE.Vector3(), new THREE.Vector3(0, 1, 0), new THREE.Vector3()]; // its left, up and ahead, in the world

  /** Hit from `by` (its `at`: the point; without one, somewhere on the chest). `low`: how much lower they are (crouched, 0..1). */
  take(root: THREE.Object3D, by: Blow, low = 1): void {
    const e = root.matrixWorld.elements;
    const own = (x: number, z: number): [number, number] => [-(x * e[0] + z * e[2]), -(x * e[8] + z * e[10])];
    const [dx, dz] = own(e[12] - by.x, e[14] - by.z);
    const l = Math.hypot(dx, dz);
    if (!(l > 1e-3)) return;
    const d: [number, number, number] = [dx / l, 0, dz / l];
    let p: [number, number, number];
    if (by.at) {
      const [x, z] = own(by.at.x - e[12], by.at.z - e[14]);
      p = [x, (by.at.y - e[13]) / Math.max(0.5, low), z];
    } else {
      const side = (Math.random() - 0.5) * 0.26; // which shoulder isn't told
      p = [-d[0] * 0.12 + d[2] * side, 1.36, -d[2] * 0.12 - d[0] * side];
    }
    this.f.hit(PERSON.s, PERSON.at, by.head ? 'head' : by.at ? partAt(p) : 'chest', p, d, strengthOf(by.power ?? 1.8));
    this.on = true;
  }

  /** A step on, before the body is posed. */
  step(dt: number, root: THREE.Object3D): void {
    if (!this.on) return;
    this.f.step(Math.min(dt, 0.1));
    if (this.f.still) (this.on = false), this.f.clear();
    const e = root.matrixWorld.elements;
    this.axes[0].set(-e[0], -e[1], -e[2]);
    this.axes[2].set(-e[8], -e[9], -e[10]);
  }

  /** How far the hips are down now (m), and how far a knee gives (rad). */
  get sink(): number {
    return this.on ? this.f.sink : 0;
  }
  knee(left: boolean): number {
    return this.on ? this.f.knee(left) : 0;
  }
  /** `v` moved along as the hips are pushed (the world). */
  push(v: THREE.Vector3): THREE.Vector3 {
    return this.on ? v.addScaledVector(this.axes[0], this.f.hips[0]).addScaledVector(this.axes[2], this.f.hips[2]) : v;
  }

  /** The bones turned (`turn`: net/swat.ts rotateWorld): the back's three from the hips up, the neck and the head. */
  pose(spine: THREE.Object3D[], neck: THREE.Object3D, head: THREE.Object3D, turn: (bone: THREE.Object3D, axis: THREE.Vector3, angle: number) => void): void {
    if (!this.on) return;
    const by = (bone: THREE.Object3D, j: 'back' | 'chest' | 'head', k: number) => this.bend(bone, j, k, turn);
    by(spine[0], 'back', 0.5);
    by(spine[1], 'back', 0.5);
    by(spine[2], 'chest', 1);
    by(neck, 'head', 0.45);
    by(head, 'head', 0.55);
  }
  /** One bone turned by a joint's turn, `k` of it. */
  bend(bone: THREE.Object3D, j: 'back' | 'chest' | 'head' | 'armL' | 'armR', k: number, turn: (bone: THREE.Object3D, axis: THREE.Vector3, angle: number) => void): void {
    if (!this.on) return;
    const t = this.f.turn(j);
    const a = Math.hypot(t[0], t[1], t[2]);
    if (a < 1e-4) return;
    turn(bone, _p.set(0, 0, 0).addScaledVector(this.axes[0], t[0] / a).addScaledVector(this.axes[1], t[1] / a).addScaledVector(this.axes[2], t[2] / a), a * k);
  }
}
