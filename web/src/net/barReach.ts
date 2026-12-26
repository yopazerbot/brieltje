import * as THREE from 'three';

/**
 * Both hands stay on the bars of a bike or a quad: before a hand would let go, the body gives way (26 Dec 2026: filmed in a
 * banked bend of the track, the inner fist hung 15 to 20 cm beside its grip). The trunk bends and turns over the hips just as
 * far as the arm that is too short asks, or both: forward, to its side, the shoulders round with the bars. The head turns
 * back a part of it, so the eyes stay on the way ahead. Arms with length to spare leave it as it is.
 */

/** How much of an arm's length may lie between shoulder and wrist: a little bend stays in the elbow. */
export const ARM_MOST = 0.97;
/** What each bone of the spine takes of the bend, from the hips up: a rider folds at the hips and keeps the back long. */
const SHARE = [0.8, 0.1, 0.1];
/** How much of the bend the neck and the head take back, each. */
const EYES = 0.35;
/** m short that is let be; the most turns it takes to find the bend, and rad of the most a turn. Only sums: the bones move once. */
const NEAR = 0.0005, TURNS = 40, STEP = 0.5;

const _at = [new THREE.Vector3(), new THREE.Vector3()]; // the shoulders
const _bones = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _was = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]; // the spine's bones, as they were
const _bend = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]; // and how far each is turned since
const _j = [new THREE.Vector3(), new THREE.Vector3()];
const _r = new THREE.Vector3();
const _way = new THREE.Vector3();
const _w = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _hold = new THREE.Quaternion();
const _short = [0, 0];

/** Gives `bone` the turn `to` in the world. */
function turned(bone: THREE.Object3D, to: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(_hold);
  bone.quaternion.copy(_hold.invert().multiply(to));
}

/**
 * Bends the three bones of `spine` (from the hips up) until both `shoulders` are within `most` m of where their `wrists` go;
 * `eyes`: the neck and the head. World matrices up to date before and after. Returns what the worse arm still lacks (m).
 */
export function giveWay(spine: readonly THREE.Object3D[], eyes: readonly THREE.Object3D[], shoulders: readonly THREE.Object3D[], wrists: readonly THREE.Vector3[], most: readonly number[]): number {
  for (let i = 0; i < 2; i++) _at[i].setFromMatrixPosition(shoulders[i].matrixWorld);
  for (let b = 0; b < 3; b++) _bones[b].setFromMatrixPosition(spine[b].matrixWorld), _bend[b].identity();
  let worst = 0, bends = false;
  for (let n = 0; n <= TURNS; n++) {
    for (let i = 0; i < 2; i++) {
      _way.copy(wrists[i]).sub(_at[i]);
      const far = _way.length();
      _short[i] = Math.max(0, far - most[i]);
      // How the shoulder goes with a turn that the spine's bones share.
      _r.copy(_at[i]);
      for (let b = 0; b < 3; b++) _r.addScaledVector(_bones[b], -SHARE[b]);
      _j[i].crossVectors(_r, _way.divideScalar(far));
    }
    worst = Math.max(_short[0], _short[1]);
    if (worst < NEAR || n === TURNS) break;
    // The smallest turn that gives each arm what it lacks.
    const a = _j[0].lengthSq() + 1e-4, c = _j[1].lengthSq() + 1e-4;
    if (_short[0] > 0 && _short[1] > 0) {
      const b = _j[0].dot(_j[1]), d = Math.max(a * c - b * b, 1e-5);
      _w.copy(_j[0]).multiplyScalar((c * _short[0] - b * _short[1]) / d).addScaledVector(_j[1], (a * _short[1] - b * _short[0]) / d);
    } else if (_short[0] > 0) _w.copy(_j[0]).multiplyScalar(_short[0] / a);
    else _w.copy(_j[1]).multiplyScalar(_short[1] / c);
    const by = _w.length();
    if (by < 1e-6) break;
    _w.divideScalar(by);
    bends = true;
    let all = 0;
    for (let b = 0; b < 3; b++) {
      _turn.setFromAxisAngle(_w, Math.min(by, STEP) * SHARE[b]);
      for (let o = b + 1; o < 3; o++) _bones[o].sub(_bones[b]).applyQuaternion(_turn).add(_bones[b]);
      for (const p of _at) p.sub(_bones[b]).applyQuaternion(_turn).add(_bones[b]);
      all += SHARE[b];
      _bend[b].premultiply(_turn.setFromAxisAngle(_w, Math.min(by, STEP) * all)); // (it goes with those under it)
    }
  }
  if (!bends) return worst;
  for (let b = 0; b < 3; b++) spine[b].getWorldQuaternion(_was[b]);
  for (let b = 0; b < 3; b++) turned(spine[b], _was[b].premultiply(_bend[b]));
  const back = _bend[2].invert();
  if (back.w < 0) back.set(-back.x, -back.y, -back.z, -back.w);
  _turn.identity().slerp(back, EYES);
  for (const bone of eyes) turned(bone, bone.getWorldQuaternion(_was[0]).premultiply(_turn));
  spine[0].updateMatrixWorld(true);
  return worst;
}
