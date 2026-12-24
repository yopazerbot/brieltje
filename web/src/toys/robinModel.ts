import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * A robin made in code (toys/robin.ts): one skin over its body and head, so the neck turns without a seam, the wings close on
 * its flanks or spread to fly, a tail, thin legs, big dark eyes. About 14 cm, looking along +z, its feet at the origin.
 */

type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const step01 = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

const [BROWN, DARK, ORANGE, GREY, WHITE, BUFF, LEG, BEAK] = ['#7a664a', '#4b3e2d', '#c8551d', '#8a918f', '#d9d3c5', '#a98f69', '#5a4434', '#25211d'].map((c) => new THREE.Color(c));
/** The hips it bows from, the neck its head turns on, the shoulders (m) */
export const HIP = 0.044;
export const NECK = v3(0, 0.084, 0.016);
export const SHOULDER = v3(0.022, 0.074, 0.012);

/** How far a point is outside a ball stretched along its own axis (tilted `tilt` up at the front). */
function egg(p: V3, y: number, z: number, wide: number, long: number, high: number, tilt: number): number {
  const [dy, dz] = [p.y - y, p.z - z];
  const [s, c] = [Math.sin(tilt), Math.cos(tilt)];
  const [a, b] = [dz * c + dy * s, dy * c - dz * s];
  const k = Math.hypot(p.x / wide, a / long, b / high);
  return (k - 1) * Math.min(wide, long, high);
}
const join = (a: number, b: number, k: number): number => {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return mix(b, a, h) - k * h * (1 - h);
};
/** Its outside: a plump body tilted up, the rump, and the head on it with no neck to speak of. */
function shape(p: V3): number {
  let d = egg(p, 0.057, 0, 0.0305, 0.041, 0.0305, 0.62);
  d = join(d, egg(p, 0.048, -0.036, 0.0125, 0.021, 0.0105, 0.12), 0.02);
  d = join(d, egg(p, 0.0935, 0.0215, 0.0168, 0.0182, 0.0165, 0.2), 0.016);
  return d;
}
const _n = v3();
function slope(p: V3): V3 {
  const e = 5e-4;
  const at = (x: number, y: number, z: number) => shape(_n.set(p.x + x, p.y + y, p.z + z));
  return v3(at(e, 0, 0) - at(-e, 0, 0), at(0, e, 0) - at(0, -e, 0), at(0, 0, e) - at(0, 0, -e)).normalize();
}

type Paint = (p: V3, n: V3) => THREE.Color;
const _c = new THREE.Color();

/** Its coat: orange over the face and the breast with a grey edge, a pale belly, buff flanks, an olive brown back. */
const coat: Paint = (p, n) => {
  // Where the orange is: the front of the head to behind the eye, the breast down to the belly.
  const head = step01(0.083, 0.092, p.y);
  const face = step01(0.0165, 0.0245, p.z - Math.max(0, p.y - 0.101) * 1.1);
  const breast = step01(0.004, 0.017, p.z + (p.y - 0.062) * 0.35 - Math.abs(p.x) * 0.25) * step01(0.043, 0.053, p.y);
  const red = mix(breast, face, head);
  _c.copy(BROWN).lerp(DARK, 0.25 * step01(0.35, 0.9, n.y));
  _c.lerp(BUFF, step01(0.15, -0.35, n.y) * 0.8);
  _c.lerp(WHITE, step01(-0.3, -0.75, n.y) * step01(0.06, 0.05, p.y));
  _c.lerp(GREY, Math.max(0, 1 - Math.abs(red - 0.42) / 0.42) * 0.6 * step01(0.06, 0.07, p.y));
  return _c.lerp(ORANGE, step01(0.45, 0.85, red));
};

/** Small feathers: soft overlapping strokes along the body, light and dark. */
export function feathers(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#dedede';
  g.fillRect(0, 0, 128, 128);
  g.lineCap = 'round';
  let s = 77;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) {
    const [x, y, l] = [rnd() * 128, rnd() * 128, 4 + rnd() * 8];
    const light = rnd() < 0.5;
    g.strokeStyle = light ? `rgba(255,255,255,${0.25 + rnd() * 0.3})` : `rgba(70,66,60,${0.1 + rnd() * 0.2})`;
    g.lineWidth = 0.7 + rnd() * 1.1;
    for (const [ox, oy] of [[0, 0], [128, 0], [-128, 0], [0, 128], [0, -128]]) {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.lineTo(x + ox + (rnd() - 0.5) * 2, y + oy + l);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function made(points: V3[], normals: V3[] | null, uv: number[], index: number[], paint: Paint): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => p.toArray()), 3));
  g.setIndex(index);
  if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals.flatMap((n) => n.toArray()), 3));
  else g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return painted(g, paint);
}

function painted(g: THREE.BufferGeometry, paint: Paint): THREE.BufferGeometry {
  const [p, n] = [g.attributes.position, g.attributes.normal];
  const rgb = new Float32Array(p.count * 3);
  const [at, way] = [v3(), v3()];
  for (let i = 0; i < p.count; i++) {
    const c = paint(at.fromBufferAttribute(p, i), way.fromBufferAttribute(n, i));
    rgb.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return g;
}
const plain = (c: THREE.Color): Paint => () => c;

/** Its skin: from its middle outwards to the shape, in rows from the tail to the head's top. */
export function skin(): THREE.BufferGeometry {
  const [rows, round] = [22, 24];
  const mid = v3(0, 0.068, 0.006);
  const axis = v3(0, 0.62, 0.78).normalize();
  const up = v3(0, axis.z, -axis.y);
  const points: V3[] = [];
  const uv: number[] = [];
  const d = v3();
  for (let i = 0; i <= rows; i++) {
    const q = Math.PI * (1 - i / rows);
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * Math.PI * 2;
      d.copy(axis).multiplyScalar(Math.cos(q)).addScaledVector(up, Math.sin(q) * Math.cos(a));
      d.x += Math.sin(q) * Math.sin(a);
      // The last crossing from outside in.
      let [lo, hi] = [0, 0.085];
      let r = hi;
      const p = v3();
      for (; r > 0; r -= 0.002) if (shape(p.copy(mid).addScaledVector(d, r)) < 0) break;
      [lo, hi] = [r, r + 0.002];
      for (let k = 0; k < 9; k++) {
        const m = (lo + hi) / 2;
        if (shape(p.copy(mid).addScaledVector(d, m)) < 0) lo = m;
        else hi = m;
      }
      points.push(v3().copy(mid).addScaledVector(d, lo));
      uv.push((j / round) * 3, -(i / rows) * 2);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < round; j++) {
    const a = i * (round + 1) + j;
    const b = a + round + 1;
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return made(points, points.map(slope), uv, index, coat);
}

/** Where the skin's side is at height y and depth z (m from the middle line); 0 past it. */
function flank(y: number, z: number): number {
  const p = v3();
  for (let x = 0.036; x > 0; x -= 0.0006) if (shape(p.set(x, y, z)) < 0) return x;
  return 0;
}

/** The feathers of a wing: brown with a pale line across, the long ones dark with lighter edges. */
const plume = (s: number, t: number): THREE.Color => {
  _c.copy(BROWN);
  const quill = step01(0.42, 0.62, s + t * 0.12);
  _c.lerp(DARK, quill * (0.55 + 0.45 * Math.abs(Math.sin(t * 9))));
  return _c.lerp(BUFF, Math.max(0, 1 - Math.abs(s + t * 0.1 - 0.42) / 0.05) * 0.5);
};

/** A wing closed on its flank: from the shoulder to over the tail, close on the skin. */
export function closedWing(side: number): THREE.BufferGeometry {
  const [along, across] = [12, 5];
  const points: V3[] = [];
  const uv: number[] = [];
  const paints: THREE.Color[] = [];
  for (let i = 0; i <= along; i++) {
    const s = i / along;
    const [y, z] = [mix(0.0765, 0.0515, s ** 1.1), mix(0.0195, -0.0665, s)];
    const wide = 0.0165 * Math.min(1, (s + 0.03) / 0.2) ** 0.5 * (1 - 0.86 * s ** 1.6);
    for (let j = 0; j <= across; j++) {
      const t = (j / across) * 2 - 1;
      const [py, pz] = [y - t * wide - 0.004, z + t * wide * 0.25];
      const x = flank(py, pz);
      const over = 0.0034 * (1 - t * t) + 0.0004 - (i === 0 ? 0.002 : 0);
      points.push(v3(side * Math.max(0.0055 + 0.004 * (1 - s), x + over), py, pz));
      uv.push(t * 0.5, s * 1.6);
      paints.push(plume(s, t).clone());
    }
  }
  const index: number[] = [];
  for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
    const a = i * (across + 1) + j;
    const b = a + across + 1;
    index.push(...(side > 0 ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1]));
  }
  let k = 0;
  return made(points, null, uv, index, () => paints[k++]);
}

/** A wing spread along x from the shoulder: broad and round, a little hollow, notched where its long feathers part. */
export function openWing(side: number): THREE.BufferGeometry {
  const [along, across] = [18, 4];
  const points: V3[] = [];
  const uv: number[] = [];
  const paints: THREE.Color[] = [];
  for (let i = 0; i <= along; i++) {
    const s = i / along;
    const notch = s > 0.55 ? 0.0035 * Math.abs(Math.sin(s * 42)) : 0.0012 * Math.abs(Math.sin(s * 42));
    const [fore, aft] = [0.019 - 0.021 * s ** 3, -0.036 + 0.004 * s + 0.034 * s ** 4 + notch];
    for (let j = 0; j <= across; j++) {
      const t = j / across;
      points.push(v3(side * s * 0.102, 0.012 * Math.sin(s * 2.3) + 0.0055 * Math.sin(t * Math.PI) * (1 - 0.6 * s), mix(fore, aft, t)));
      uv.push(s * 2, t);
      paints.push(plume(0.2 + t * 0.7, s * 2 - 1).clone());
    }
  }
  const index: number[] = [];
  for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
    const a = i * (across + 1) + j;
    const b = a + across + 1;
    index.push(...(side > 0 ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1]));
  }
  let k = 0;
  return made(points, null, uv, index, () => paints[k++]);
}

/** The tail: long feathers lying over each other, a shallow notch at the end. */
export function tail(): THREE.BufferGeometry {
  const parts = [-1, 0, 1].map((f) => {
    const g = new THREE.BoxGeometry(0.0085, 0.0011, 0.058, 1, 1, 4);
    g.translate(0, 0, -0.029).rotateY(-f * 0.075).rotateX(-0.12).translate(f * 0.0022, 0.0492 + 0.0009 * (1 - Math.abs(f)), -0.041);
    return painted(g, (p) => _c.copy(BROWN).lerp(DARK, 0.35 + 0.5 * step01(-0.05, -0.1, p.z)));
  });
  return merged(parts);
}

function rod(a: V3, b: V3, r0: number, r1: number, c: THREE.Color, n = 6): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), n, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.clone().normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return painted(g, plain(c));
}

export function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

/** Its beak and eyes, which turn with the head. */
export function faceParts(): { beak: THREE.BufferGeometry; eyes: THREE.BufferGeometry } {
  const beak = merged([1, -1].map((s) => rod(v3(0, 0.0915 + s * 0.0007, 0.0375), v3(0, 0.0903, 0.0508), 0.0023, 0.0004, BEAK, 7)));
  const eyes = merged([-1, 1].map((s) => painted(new THREE.SphereGeometry(0.0032, 12, 9).translate(s * 0.0139, 0.0961, 0.0296), plain(BEAK))));
  return { beak, eyes };
}

/** Its two legs, from under the belly to the toes: three ahead, one behind. */
export function legs(): THREE.BufferGeometry {
  return merged([-1, 1].flatMap((s) => {
    const [hip, knee, ankle] = [v3(s * 0.0095, 0.04, -0.006), v3(s * 0.0115, 0.0215, -0.0085), v3(s * 0.0125, 0.0018, 0.0035)];
    return [rod(knee, hip, 0.0013, 0.0026, LEG), rod(ankle, knee, 0.0009, 0.0011, LEG), ...[-0.55, 0, 0.55, Math.PI].map((q) => rod(ankle, v3(ankle.x + Math.sin(q) * 0.0125, 0.0008, ankle.z + Math.cos(q) * 0.0125), 0.001, 0.0005, LEG, 5))];
  }));
}
