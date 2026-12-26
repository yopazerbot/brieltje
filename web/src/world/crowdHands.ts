import * as THREE from 'three';
import type { BonePicture } from './limpCrowd';

/**
 * Hands at work, for figures drawn from a picture of bones (world/villagers.ts): the pose their clip has now, but the back
 * leans, the head turns to what they look at and each hand goes to its place, elbow and shoulder with it. The result is
 * written into a row of that same picture kept free for it, as the fallen ones' is (world/limpCrowd.ts), and drawn like
 * any other pose: the near, the far and the real-looking figure alike. Afterwards `held` says where each hand has what it
 * holds. All in the figure's own frame: x to its left, y up, z ahead, in metres at rest (a scaled figure's divided by it).
 */

/** What a hand is asked: to close round `at`, a thing `r` thick (its radius, m) that stands along `up` (to the thumb), the fingers going `along`. */
export interface HandGoal {
  /** How much of it (0 the clip's own hand, to 1) */
  w: number;
  at: THREE.Vector3;
  up: THREE.Vector3;
  along: THREE.Vector3;
  r: number;
  /** Between the tips of the thumb and the fingers (1), not in the palm (0) */
  pinch: number;
  /** At the mouth this much (0 to 1): what it holds comes to the lips, tipped `tip` rad back; `rim`: from its middle to what touches them, up and towards the face (m) */
  mouth: number;
  tip: number;
  rim: readonly [number, number];
}
export interface HandPose {
  /** Bent forwards and turned to the left at the waist (rad) */
  lean: number;
  twist: number;
  /** The head turned to `yaw` (to the left) and `pitch` (up), this much of the way (0 to 1) */
  look: number;
  yaw: number;
  pitch: number;
  /** The left hand, the right hand */
  hands: [HandGoal, HandGoal];
}
export const handGoal = (): HandGoal => ({ w: 0, at: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), along: new THREE.Vector3(0, 0, 1), r: 0.04, pinch: 0, mouth: 0, tip: 0, rim: [0, 0] });
export const handPose = (): HandPose => ({ lean: 0, twist: 0, look: 0, yaw: 0, pitch: 0, hands: [handGoal(), handGoal()] });

/** A kind's bones that take part, where their joints are at rest, and which bones go with each. */
export interface HandRig {
  bones: number;
  /** A joint each, at rest: x, y, z by bone */
  rest: Float32Array;
  spine: number;
  chest: number;
  neck: number;
  head: number;
  /** What stands by itself in the right hand, an elder's stick (world/villagerHold.ts); -1 without */
  stick: number;
  arms: [[number, number, number], [number, number, number]];
  /** Everything over the waist, over the chest's joint, and the neck with the head */
  overSpine: number[];
  overChest: number[];
  overNeck: number[];
  /** How big its hands are beside a man's */
  hand: number;
  /** m from the head's joint to the lips */
  mouth: [number, number, number];
}

/** What it takes from a kind's skinned mesh; null if a joint is missing. `prefix`: before its bones' names; `tall`: its height (m). */
export function handRig(mesh: THREE.SkinnedMesh, prefix: string, tall: number): HandRig | null {
  const names = mesh.skeleton.bones.map((b) => b.name.slice(prefix.length).replace(/[._\s]/g, '').toLowerCase());
  const of = (n: string) => names.indexOf(n);
  const bind = mesh.bindMatrix.clone().invert();
  const rest = new Float32Array(names.length * 3);
  names.forEach((_, i) => new THREE.Vector3().setFromMatrixPosition(bind.clone().multiply(mesh.skeleton.boneInverses[i].clone().invert())).toArray(rest, i * 3));
  const arm = (s: string): [number, number, number] => [of(`upperarm${s}`), of(`lowerarm${s}`), of(`hand${s}`)];
  const arms: HandRig['arms'] = [arm('l'), arm('r')];
  const above = ['chest', 'claviclel', 'clavicler', 'neck', 'head'].map(of).concat(...arms);
  const [spine, chest, neck, head] = ['spine', 'chest', 'neck', 'head'].map(of);
  if ([spine, ...above].some((b) => b < 0)) return null;
  const child = tall < 1.4;
  return {
    bones: names.length, rest, spine, chest, neck, head, stick: of('heldr'), arms, overSpine: [spine, ...above], overChest: above, overNeck: [neck, head],
    hand: child ? 0.66 : tall < 1.69 ? 0.88 : tall < 1.75 ? 0.96 : 1, mouth: child ? [0, 0.03, 0.126] : [0, 0.024, 0.15],
  };
}

/**
 * A right hand at rest, hanging down, as it is in the figures' files: the fingers' way, the way to the thumb's side and the
 * way the palm looks. And along those three, from the wrist's joint (m, a man's): the palm's skin where something lies in
 * it, and what the finger tips meet at. `curl`: a hand can't close, its fingers are bent as they are; what is round lies
 * so much of its radius further off. All of it measured from the models: world/marketHands.test.mjs holds them to it.
 */
export interface RestHand {
  along: V;
  thumb: V;
  palm: V;
  grip: V;
  tips: V;
  curl: number;
}
type V = readonly [number, number, number];
/** The photoreal ones' (tools/crowd.py) and the light ones' (tools/villagers.py): two different hands on the same bones. */
export const REAL_HAND: RestHand = { along: [0.18, -0.97, -0.17], thumb: [0.57, -0.04, 0.82], palm: [0.8, 0.24, -0.55], grip: [0.084, 0.027, -0.0055], tips: [0.15, 0.05, 0.033], curl: 0.27 };
export const LIGHT_HAND: RestHand = { along: [-0.201, -0.973, -0.11], thumb: [-0.101, -0.091, 0.991], palm: [0.974, -0.21, 0.08], grip: [0.084, 0.029, 0.026], tips: [0.16, 0.05, 0.04], curl: 0 };
/** Where the elbows go by themselves: out, down and back (the right one's) */
const ELBOW = new THREE.Vector3(-0.5, -0.8, -0.32);

type M3 = Float64Array;
const m3 = (): M3 => new Float64Array(9);
const [_r, _hc, _rest, _want] = [m3(), m3(), m3(), m3()];
const [_a, _b, _c, _w, _n, _p, _e, _t, _u, _f, _h] = Array.from({ length: 11 }, () => new THREE.Vector3());
const [_q, _q2, _q3] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const _m = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

/** The rows of a turn. */
function rows(q: THREE.Quaternion, out: M3): M3 {
  const e = _m.makeRotationFromQuaternion(q).elements;
  out[0] = e[0], out[1] = e[4], out[2] = e[8], out[3] = e[1], out[4] = e[5], out[5] = e[9], out[6] = e[2], out[7] = e[6], out[8] = e[10];
  return out;
}

export class CrowdHands {
  private skin = new Float32Array(64 * 12);
  /** Where the left and the right hand hold something, after `pose`: its middle, x from the palm to it, y the way it stands */
  readonly held: [THREE.Matrix4, THREE.Matrix4] = [new THREE.Matrix4(), new THREE.Matrix4()];
  private touched = false;
  private onStick = handGoal();

  /** `lines`: the rows of the picture kept for this. */
  constructor(private picture: BonePicture, private lines: readonly number[]) {}

  get size(): number {
    return this.lines.length;
  }

  /** Someone's pose from rows `a` and `b` mixed by `mix`, with `want` done to it, into line `slot`: the row to draw them from. `own`: the hands they are drawn with. */
  pose(rig: HandRig, slot: number, a: number, b: number, mix: number, want: HandPose, own: RestHand): number {
    const data = this.picture.tex.image.data as unknown as Uint16Array;
    const from = THREE.DataUtils.fromHalfFloat;
    const skin = this.skin;
    const n = rig.bones * 12;
    const oa = this.picture.at(a), ob = this.picture.at(b);
    for (let i = 0; i < n; i++) skin[i] = from(data[oa + i]) * (1 - mix) + from(data[ob + i]) * mix;
    // A hand on a stick stays there, however they lean: the stick stands on the ground.
    let right = want.hands[1];
    if (rig.stick >= 0 && right.w < 0.005) {
      const g = this.onStick, { along, thumb } = own, o = rig.arms[1][2] * 12, s = skin;
      this.arm(rig, 1, right, own);
      const way = (a: V, out: THREE.Vector3) => out.set(s[o] * a[0] + s[o + 1] * a[1] + s[o + 2] * a[2], s[o + 4] * a[0] + s[o + 5] * a[1] + s[o + 6] * a[2], s[o + 8] * a[0] + s[o + 9] * a[1] + s[o + 10] * a[2]);
      g.at.setFromMatrixPosition(this.held[1]), way(along, g.along), way(thumb, g.up);
      right = Object.assign(g, { w: 1, r: right.r, pinch: right.pinch });
    }
    // The back: two thirds from the waist, the rest higher up.
    if (Math.abs(want.lean) + Math.abs(want.twist) > 1e-3) {
      for (const [bone, list, share] of [[rig.spine, rig.overSpine, 0.65], [rig.chest, rig.overChest, 0.35]] as const) {
        _q.setFromAxisAngle(Y, want.twist * share).multiply(_q2.setFromAxisAngle(X, want.lean * share));
        this.joint(rig, bone, _a);
        this.turn(list, rows(_q, _r), _a, _a);
      }
    }
    if (want.look > 0.01) this.look(rig, want);
    this.arm(rig, 0, want.hands[0], own);
    this.arm(rig, 1, right, own);
    const row = this.lines[slot];
    const base = this.picture.at(row);
    for (let i = 0; i < n; i++) data[base + i] = THREE.DataUtils.toHalfFloat(skin[i]);
    const tex = this.picture.tex;
    if (tex.userData.up) tex.addUpdateRange(base, n); // on the chip already: only this row again
    this.touched = true;
    return row;
  }

  /** Where the head is of whoever was posed last: takes a place in the figure at rest to where it is now (a headset on it, world/lanCrowd.ts). */
  headAt(rig: HandRig, out: THREE.Matrix4): THREE.Matrix4 {
    const s = this.skin, o = rig.head * 12;
    return out.set(s[o], s[o + 1], s[o + 2], s[o + 3], s[o + 4], s[o + 5], s[o + 6], s[o + 7], s[o + 8], s[o + 9], s[o + 10], s[o + 11], 0, 0, 0, 1);
  }

  /** After the last one of a frame. */
  done(): void {
    if (this.touched) this.picture.tex.needsUpdate = true;
    this.touched = false;
  }

  /** The head to `yaw` and `pitch`, the neck taking a part. */
  private look(rig: HandRig, want: HandPose): void {
    const cp = Math.cos(want.pitch);
    _w.set(Math.sin(want.yaw) * cp, Math.sin(want.pitch), Math.cos(want.yaw) * cp);
    for (const [bone, list, share] of [[rig.neck, rig.overNeck, 0.4], [rig.head, [rig.head], 1]] as const) {
      const o = rig.head * 12;
      _f.set(this.skin[o + 2], this.skin[o + 6], this.skin[o + 10]).normalize(); // the way the face looks now
      _q.setFromUnitVectors(_f, _w);
      _q2.identity().slerp(_q, want.look * share);
      this.joint(rig, bone, _a);
      this.turn(list, rows(_q2, _r), _a, _a);
    }
  }

  /** Where bone `b`'s joint is now. */
  private joint(rig: HandRig, b: number, out: THREE.Vector3): THREE.Vector3 {
    const x = rig.rest[b * 3], y = rig.rest[b * 3 + 1], z = rig.rest[b * 3 + 2];
    return this.at(b, x, y, z, out);
  }

  /** Where a point of bone `b`, (x, y, z) at rest, is now. */
  private at(b: number, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const s = this.skin, o = b * 12;
    return out.set(s[o] * x + s[o + 1] * y + s[o + 2] * z + s[o + 3], s[o + 4] * x + s[o + 5] * y + s[o + 6] * z + s[o + 7], s[o + 8] * x + s[o + 9] * y + s[o + 10] * z + s[o + 11]);
  }

  /** Bones `list` turned by `r` round `p`, which goes to `to`. */
  private turn(list: readonly number[], r: M3, p: THREE.Vector3, to: THREE.Vector3): void {
    const s = this.skin;
    const [px, py, pz, qx, qy, qz] = [p.x, p.y, p.z, to.x, to.y, to.z];
    for (const b of list) {
      const o = b * 12;
      for (let j = 0; j < 4; j++) {
        const k = j === 3 ? 1 : 0;
        const x = s[o + j] - px * k, y = s[o + 4 + j] - py * k, z = s[o + 8 + j] - pz * k;
        s[o + j] = r[0] * x + r[1] * y + r[2] * z + qx * k;
        s[o + 4 + j] = r[3] * x + r[4] * y + r[5] * z + qy * k;
        s[o + 8 + j] = r[6] * x + r[7] * y + r[8] * z + qz * k;
      }
    }
  }

  /** One arm to its goal: the shoulder and the elbow bend, half the hand's turn is the forearm's. */
  private arm(rig: HandRig, side: 0 | 1, g: HandGoal, { along, thumb, palm, grip, tips, curl }: RestHand): void {
    const [upper, lower, hand] = rig.arms[side];
    const s = this.skin;
    const flip = side ? 1 : -1; // the measures above are the right hand's
    const held = this.held[side];
    // The hand at rest: the fingers' way, the thumb's and the palm's.
    _rest.set([along[0] * flip, thumb[0] * flip, palm[0] * flip, along[1], thumb[1], palm[1], along[2], thumb[2], palm[2]]);
    // And from the wrist to the middle of what it holds, along those.
    const to = (i: 0 | 1 | 2) => (grip[i] + (tips[i] - grip[i]) * g.pinch) * rig.hand;
    const [ga, gt, gp] = [to(0), to(1), to(2) + g.r * (1 + curl) * (1 - g.pinch)];
    const gx = _rest[0] * ga + _rest[1] * gt + _rest[2] * gp, gy = _rest[3] * ga + _rest[4] * gt + _rest[5] * gp, gz = _rest[6] * ga + _rest[7] * gt + _rest[8] * gp;
    const [rx, ry, rz] = [rig.rest[hand * 3], rig.rest[hand * 3 + 1], rig.rest[hand * 3 + 2]];
    this.joint(rig, hand, _c);
    if (g.w > 0.005) {
      _t.copy(g.at);
      _u.copy(g.up).normalize();
      _n.copy(g.along);
      if (g.mouth > 0.005) {
        // To the lips, wherever the head has them: tipped back over its near edge.
        const [mx, my, mz] = rig.mouth, h = rig.head * 12;
        this.at(rig.head, rig.rest[rig.head * 3] + mx, rig.rest[rig.head * 3 + 1] + my, rig.rest[rig.head * 3 + 2] + mz, _b);
        _f.set(s[h + 2], s[h + 6], s[h + 10]).normalize();
        _h.set(s[h + 1], s[h + 5], s[h + 9]).normalize();
        const [c, d] = [Math.cos(g.tip), Math.sin(g.tip)];
        _e.copy(_h).multiplyScalar(c).addScaledVector(_f, -d); // the way it stands
        _p.copy(_h).multiplyScalar(-d).addScaledVector(_f, -c); // and to the face
        _b.addScaledVector(_e, -g.rim[0]).addScaledVector(_p, -g.rim[1]);
        _t.lerp(_b, g.mouth);
        _u.lerp(_e, g.mouth).normalize();
        // The fingers go ahead and in; with a bite between their tips they come up across the mouth, the palm to the face.
        _p.copy(_f).applyAxisAngle(_h, side ? 0.75 : -0.75);
        if (g.pinch > 0.5) {
          _w.crossVectors(_h, _f).multiplyScalar(flip); // inwards
          _p.copy(_w).multiplyScalar(0.75).addScaledVector(_h, 0.6).addScaledVector(_f, -0.2);
          _u.copy(g.up).normalize().lerp(_e.copy(_w).multiplyScalar(-0.54).addScaledVector(_h, 0.73).addScaledVector(_f, 0.15), g.mouth).normalize();
        }
        _n.lerp(_p, g.mouth);
      }
      _n.addScaledVector(_u, -_n.dot(_u)).normalize();
      _p.crossVectors(_u, _n).multiplyScalar(flip); // the way the palm looks
      // The turn that takes the resting hand there, and so the wrist's place.
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) _want[i * 3 + j] = _n.getComponent(i) * _rest[j * 3] + _u.getComponent(i) * _rest[j * 3 + 1] + _p.getComponent(i) * _rest[j * 3 + 2];
      _w.set(_t.x - (_want[0] * gx + _want[1] * gy + _want[2] * gz), _t.y - (_want[3] * gx + _want[4] * gy + _want[5] * gz), _t.z - (_want[6] * gx + _want[7] * gy + _want[8] * gz));
      this.joint(rig, upper, _a);
      this.joint(rig, lower, _b);
      const la = _a.distanceTo(_b), lb = _b.distanceTo(_c);
      _w.lerp(_c, 1 - g.w);
      _t.subVectors(_w, _a);
      const far = Math.min(_t.length(), (la + lb) * 0.998);
      _t.normalize();
      _w.copy(_a).addScaledVector(_t, far);
      // The elbow, in the plane it is asked to.
      _p.copy(ELBOW);
      if (!side) _p.x = -_p.x;
      _p.lerp(_e.subVectors(_b, _a).normalize(), 1 - g.w);
      _p.addScaledVector(_t, -_p.dot(_t)).normalize();
      const cos = Math.max(-1, Math.min(1, (la * la + far * far - lb * lb) / (2 * la * far)));
      _e.copy(_a).addScaledVector(_t, la * cos).addScaledVector(_p, la * Math.sqrt(1 - cos * cos));
      _q.setFromUnitVectors(_p.subVectors(_b, _a).normalize(), _t.subVectors(_e, _a).normalize());
      this.turn(rig.arms[side], rows(_q, _r), _a, _a);
      this.joint(rig, lower, _b);
      this.joint(rig, hand, _c);
      _q.setFromUnitVectors(_p.subVectors(_c, _b).normalize(), _t.subVectors(_w, _b).normalize());
      this.turn([lower, hand], rows(_q, _r), _b, _b);
      // The hand's own turn, `w` of the way from the clip's; half of what goes round the forearm is the forearm's.
      const o = hand * 12;
      _m.set(s[o], s[o + 1], s[o + 2], 0, s[o + 4], s[o + 5], s[o + 6], 0, s[o + 8], s[o + 9], s[o + 10], 0, 0, 0, 0, 1);
      _q.setFromRotationMatrix(_m);
      _m.set(_want[0], _want[1], _want[2], 0, _want[3], _want[4], _want[5], 0, _want[6], _want[7], _want[8], 0, 0, 0, 0, 1);
      _q2.setFromRotationMatrix(_m);
      _q3.copy(_q).slerp(_q2, g.w);
      _q2.copy(_q3).multiply(_q.invert());
      if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w);
      const round = 2 * Math.atan2(_q2.x * _t.x + _q2.y * _t.y + _q2.z * _t.z, _q2.w);
      this.turn([lower], rows(_q2.setFromAxisAngle(_t, round * 0.5), _r), _b, _b);
      rows(_q3, _hc);
      for (let i = 0; i < 3; i++) {
        s[o + i * 4] = _hc[i * 3], s[o + i * 4 + 1] = _hc[i * 3 + 1], s[o + i * 4 + 2] = _hc[i * 3 + 2];
        s[o + i * 4 + 3] = _w.getComponent(i) - (_hc[i * 3] * rx + _hc[i * 3 + 1] * ry + _hc[i * 3 + 2] * rz);
      }
    }
    // Where it has what it holds.
    const o = hand * 12;
    const col = (j: number, out: THREE.Vector3) => out.set(s[o] * _rest[j] + s[o + 1] * _rest[3 + j] + s[o + 2] * _rest[6 + j], s[o + 4] * _rest[j] + s[o + 5] * _rest[3 + j] + s[o + 6] * _rest[6 + j], s[o + 8] * _rest[j] + s[o + 9] * _rest[3 + j] + s[o + 10] * _rest[6 + j]);
    held.makeBasis(col(2, _p), col(1, _u), _n.crossVectors(_p, _u));
    this.at(hand, rx + gx, ry + gy, rz + gz, _t);
    held.setPosition(_t);
  }
}
