import * as THREE from 'three';

/**
 * A leaf shutter fixed open against the wall, beside a ground-floor window (world/houseTrim.ts): 3.5 cm of painted
 * wood, not a painted rectangle. One kind to a house: upright boards on two battens, a frame of slats, or two raised
 * panels, each on two iron hinges at the window's side. A phone gets the leaf and its boards, slats twice as wide or
 * flat panels: a third of the triangles (they are many leaves, and all of them stay in its memory).
 */
export type ShutterKind = 'boards' | 'slats' | 'panels';
export const shutterKind = (share: number): ShutterKind => (share < 0.5 ? 'boards' : share < 0.8 ? 'slats' : 'panels');

/** How world/houseTrim.ts makes its pieces: a flat face, and a box without its back and underside, by its middle. */
export interface Make {
  face: (at: THREE.Vector3, d: THREE.Vector3, n: THREE.Vector3, w: number, h: number, colour: THREE.Color) => THREE.BufferGeometry;
  box: (at: THREE.Vector3, d: THREE.Vector3, n: THREE.Vector3, w: number, h: number, t: number, colour: THREE.Color) => THREE.BufferGeometry;
  /** The leaner version, for a phone */
  lean: boolean;
}

const THICK = 0.035;
const IRON = new THREE.Color('#1d1e20');

/**
 * `at`: its middle, on the wall's face; `d`, `n`: along the wall and out of it; `hinge`: which way along `d` the window
 * is (1 or -1); `vary(i)`: 0 to 1, how light its board `i` came out.
 */
export function leafShutter(make: Make, kind: ShutterKind, at: THREE.Vector3, d: THREE.Vector3, n: THREE.Vector3, w: number, h: number, colour: THREE.Color, hinge: number, vary: (i: number) => number): THREE.BufferGeometry[] {
  const p = (x: number, y: number, out: number) => at.clone().addScaledVector(d, x).addScaledVector(n, out).setY(at.y + y);
  const tone = (k: number) => colour.clone().multiplyScalar(k);
  const front = THICK + 0.012;
  const parts = [make.box(p(0, 0, 0.012 + THICK / 2), d, n, w, h, THICK, tone(kind === 'panels' ? 1 : 0.4))];
  const flat = (x: number, y: number, fw: number, fh: number, k: number, lift = 0.004) => parts.push(make.face(p(x, y, front + lift), d, n, fw, fh, tone(k)));
  if (kind === 'boards') {
    const count = Math.max(3, Math.round(w / 0.13));
    const each = w / count;
    for (let i = 0; i < count; i++) flat((i + 0.5) * each - w / 2, 0, each - 0.009, h, 0.9 + 0.16 * vary(i));
    if (!make.lean) for (const y of [-0.32, 0.32]) parts.push(make.box(p(0, y * h, front + 0.013), d, n, w - 0.05, 0.1, 0.02, tone(0.97)));
  } else if (kind === 'slats') {
    const rim = make.lean ? 0 : 0.055;
    if (!make.lean) for (const s of [-1, 1]) {
      flat(s * (w / 2 - rim / 2), 0, rim, h, 1, 0.008);
      flat(0, s * (h / 2 - rim / 2), w - 2 * rim, rim, 0.98, 0.008);
    }
    if (!make.lean) flat(0, 0, w - 2 * rim, rim, 0.98, 0.008);
    // Each slat leans out at its foot: its upper part in the light, the gap under it dark.
    const count = Math.round((h - 2 * rim) / (make.lean ? 0.14 : 0.062));
    const step = (h - 2 * rim) / count;
    for (let i = 0; i < count; i++) flat(0, (i + 0.5) * step - h / 2 + rim + 0.007, w - 2 * rim, step - 0.02, 0.84 + 0.1 * vary(i));
  } else {
    for (const [y, ph] of [[0.24, 0.42], [-0.24, 0.42]]) {
      const pw = w - 0.16;
      flat(0, y * h, pw, ph * h, make.lean ? 0.8 : 0.5); // the groove round the panel
      if (!make.lean) parts.push(make.box(p(0, y * h, front + 0.006), d, n, pw - 0.03, ph * h - 0.03, 0.012, tone(1.02)));
    }
  }
  if (!make.lean) for (const y of [-0.32, 0.32]) parts.push(make.face(p(hinge * (w / 2 - 0.13), y * h, front + 0.027), d, n, 0.26, 0.028, IRON));
  return parts;
}
