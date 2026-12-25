import * as THREE from 'three';

/**
 * The garden gnome from close by (world/gnomes.ts; from further off, on Low and on phones it is the plain one there): a
 * painted statue of 45 cm, its feet at 0 and its face towards +z. A red hat that has sunk in a little, a beard in locks, a
 * blue coat with a belt, its hands on its belly. All of it made in code: every part a skin of rings, in its own paint, with
 * the dark that gathers between the parts already in the colours. About 12,000 triangles, made in small steps, so that no
 * frame waits for it.
 */

type V3 = readonly [number, number, number];
type Skin = (t: number, a: number) => V3;
type Paint = (t: number, a: number, p: V3) => THREE.Color;

const TAU = Math.PI * 2;
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const step = (a: number, b: number, v: number): number => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const bump = (v: number, at: number, wide: number): number => Math.exp(-(((v - at) / wide) ** 2));
/** The way round from the front, -pi to pi. */
const front = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** A number that goes smoothly through these, [where, how much]. */
function through(points: readonly (readonly [number, number])[], v: number): number {
  let i = 1;
  while (i < points.length - 1 && v > points[i][0]) i++;
  const [x0, y0] = points[i - 1], [x1, y1] = points[i];
  const slope = (k: number): number => (k <= 0 || k >= points.length - 1 ? 0 : (points[k + 1][1] - points[k - 1][1]) / (points[k + 1][0] - points[k - 1][0]));
  const w = x1 - x0, k = Math.max(0, Math.min(1, (v - x0) / w)), k2 = k * k, k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * y0 + (k3 - 2 * k2 + k) * w * slope(i - 1) + (3 * k2 - 2 * k3) * y1 + (k3 - k2) * w * slope(i);
}
/** A little unevenness, the same every time: -1 to 1, some millimetres from one to the next. */
const uneven = ([x, y, z]: V3): number => (Math.sin(x * 610 + 2.1 * Math.sin(z * 470)) + Math.sin(y * 530 + 1.7 * Math.sin(x * 390)) + Math.sin(z * 580 + 1.9 * Math.sin(y * 430))) / 3;
/** Locks of hair side by side: 1 on top of each, 0 in the groove between two. */
const locks = (v: number): number => Math.sqrt(Math.abs(Math.cos(v)));

/** Its paints. */
const INK = Object.fromEntries(
  Object.entries({ stone: '#8f8b82', boot: '#4a2f1d', cuff: '#7a5535', trousers: '#4d5661', coat: '#2f5bb0', belt: '#2c1c12', brass: '#c79a3e', skin: '#f0c4a0', rose: '#e08a70', nose: '#e39a7e', hair: '#f4f2ec', groove: '#a9a294', hat: '#c62f2a', eye: '#f7f5ef', pupil: '#2a1d18', lip: '#b4553f' })
    .map(([k, v]) => [k, new THREE.Color(v)]),
) as Record<string, THREE.Color>;
const _ink = new THREE.Color();
const blend = (a: THREE.Color, b: THREE.Color, k: number): THREE.Color => _ink.copy(a).lerp(b, Math.max(0, Math.min(1, k)));

/** What stands in the way of the light: [x, y, z, how thick]. The coat's and the head's own skins don't count for themselves. */
const ROUND: readonly (readonly [number, number, number, number])[] = [
  [0, 0.276, 0, 0.052], [0, 0.328, -0.006, 0.047], [0, 0.152, 0.004, 0.09], [0, 0.198, 0, 0.068], [0, 0.103, 0, 0.084],
  [0, 0.232, 0.064, 0.034], [0, 0.2, 0.086, 0.03], [0, 0.174, 0.1, 0.018],
  ...([-1, 1] as const).flatMap((s) => [
    [s * 0.094, 0.186, 0.006, 0.025], [s * 0.106, 0.165, 0.014, 0.022], [s * 0.09, 0.15, 0.056, 0.02], [s * 0.05, 0.147, 0.1, 0.015],
    [s * 0.037, 0.03, 0.01, 0.026], [s * 0.042, 0.022, 0.036, 0.019], [s * 0.036, 0.06, -0.002, 0.024],
  ] as const),
];

class Statue {
  private readonly pos: number[] = [];
  private readonly ink: number[] = [];
  private readonly index: number[] = [];
  /** Rings that are one point: their corners look one way */
  private readonly ends: [number, number][] = [];

  /** A closed skin of `rings` + 1 rings (t: 0 to 1) of `n` corners (a: once round). */
  skin(rings: number, n: number, at: Skin, paint: Paint): void {
    const from = this.pos.length / 3, first = this.index.length;
    for (let i = 0; i <= rings; i++) {
      let one = true, p0: V3 | null = null;
      for (let j = 0; j < n; j++) {
        const a = (j / n) * TAU, p = at(i / rings, a);
        p0 ??= p;
        one &&= Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]) < 1e-6;
        this.pos.push(...p);
        const c = paint(i / rings, a, p), k = 1 + 0.05 * uneven(p);
        this.ink.push(c.r * k, c.g * k, c.b * k);
        if (i === rings) continue;
        const q = from + i * n, m = (j + 1) % n;
        this.index.push(q + j, q + m, q + n + m, q + j, q + n + m, q + n + j);
      }
      if (one) this.ends.push([from + i * n, n]);
    }
    // Whichever way its rings go, its outside is out: what it holds is more than nothing.
    let holds = 0;
    const { pos, index } = this, [ox, oy, oz] = pos.slice(from * 3, from * 3 + 3);
    for (let i = first; i < index.length; i += 3) {
      const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
      const ax = pos[a] - ox, ay = pos[a + 1] - oy, az = pos[a + 2] - oz, bx = pos[b] - ox, by = pos[b + 1] - oy, bz = pos[b + 2] - oz;
      const cx = pos[c] - ox, cy = pos[c + 1] - oy, cz = pos[c + 2] - oz;
      holds += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    if (holds < 0) for (let i = first; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  }

  /** A ball, or an egg: its middle, how thick along x, y and z, turned by `turn` round the upright axis. */
  ball(m: V3, r: V3, rings: number, n: number, paint: Paint, turn = 0): void {
    const c = Math.cos(turn), s = Math.sin(turn);
    this.skin(rings, n, (t, a) => {
      const u = Math.sin(t * Math.PI), x = r[0] * u * Math.sin(a), z = r[2] * u * Math.cos(a);
      return [m[0] + x * c + z * s, m[1] - r[1] * Math.cos(t * Math.PI), m[2] + z * c - x * s];
    }, paint);
  }

  /** A limb along `path`, thick as `wide` says: across (`side` is about that way) and through; closed and round at both ends. */
  limb(path: readonly V3[], side: V3, rings: number, n: number, wide: (t: number, a: number) => readonly [number, number], paint: Paint): void {
    const line = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))), c = new THREE.Vector3(), along = new THREE.Vector3(), across = new THREE.Vector3(), through3 = new THREE.Vector3();
    let last = -1;
    this.skin(rings, n, (t, a) => {
      if (t !== last) {
        line.getPoint(t, c);
        line.getTangent(t, along);
        across.set(...side).addScaledVector(along, -along.dot(across)).normalize();
        through3.crossVectors(across, along);
        last = t;
      }
      const end = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - (Math.min(t, 1 - t) * rings) / 1.5) ** 2)), [w, d] = wide(t, a), s = Math.sin(a) * w * end, k = Math.cos(a) * d * end;
      return [c.x + across.x * s + through3.x * k, c.y + across.y * s + through3.y * k, c.z + across.z * s + through3.z * k];
    }, paint);
  }

  /** All of it as one shape, the dark between its parts put into the colours. */
  *done(): Generator<void, THREE.BufferGeometry> {
    const g = new THREE.BufferGeometry();
    const position = new THREE.Float32BufferAttribute(this.pos, 3), color = new THREE.Float32BufferAttribute(this.ink, 3);
    g.setAttribute('position', position);
    g.setIndex(this.index);
    g.computeVertexNormals();
    const normal = g.getAttribute('normal') as THREE.BufferAttribute, n = new THREE.Vector3();
    for (const [from, many] of this.ends) {
      n.set(0, 0, 0);
      for (let i = 0; i < many; i++) n.add(_v.fromBufferAttribute(normal, from + i));
      n.normalize();
      for (let i = 0; i < many; i++) normal.setXYZ(from + i, n.x, n.y, n.z);
    }
    for (let i = 0; i < position.count; i++) {
      if (i % 1500 === 0) yield;
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      n.fromBufferAttribute(normal, i);
      // The ground below, and every round part near by that it looks at.
      let open = 1 - 0.55 * Math.max(0, -n.y) - 0.3 * bump(y, 0, 0.03) * (1 - Math.max(0, n.y));
      for (const [cx, cy, cz, r] of ROUND) {
        const dx = cx - x, dy = cy - y, dz = cz - z, to = n.x * dx + n.y * dy + n.z * dz, d2 = dx * dx + dy * dy + dz * dz;
        if (to <= 0 || d2 > 16 * r * r || d2 < 1.08 * r * r) continue; // behind it, too far to matter, or part of it
        open *= 1 - (to * r * r) / (d2 * Math.sqrt(d2));
      }
      open = Math.max(0.1, open);
      // What little light comes there is warmer: it has been round the paint first.
      color.setXYZ(i, color.getX(i) * open ** 0.95, color.getY(i) * open ** 1.15, color.getZ(i) * open ** 1.25);
    }
    g.setAttribute('color', color);
    g.computeBoundingSphere();
    return g;
  }
}
const _v = new THREE.Vector3();

/** How far out the coat is at a height, all round: a belly over the belt, folds under it. */
const COAT = [[0.082, 0.094], [0.1, 0.0935], [0.122, 0.086], [0.134, 0.0835], [0.148, 0.09], [0.17, 0.091], [0.192, 0.082], [0.212, 0.066], [0.228, 0.046], [0.24, 0.024]] as const;
function coat(y: number, a: number): number {
  const f = front(a), skirt = 1 - step(0.09, 0.126, y), body = step(0.14, 0.15, y);
  let r = through(COAT, y) * (1 + 0.1 * bump(f, 0, 0.95) * bump(y, 0.157, 0.036) - 0.05 * bump(Math.abs(f), Math.PI, 0.7));
  r += skirt * (0.0042 * Math.sin(8 * a + 0.7) + 0.0022 * Math.sin(13 * a + 2.2));
  r -= 0.007 * skirt * bump(f, 0.07, 0.05); // where it closes
  // Creases that run from under the arms to the belly.
  return r + body * (0.0021 * Math.sin(y * 330 + 4 * Math.sin(2 * a)) * bump(Math.abs(f), 1.35, 0.6) + 0.0019 * Math.sin(12 * a + 1) * bump(y, 0.148, 0.016) - 0.003 * bump(Math.abs(f), Math.PI, 0.05));
}

/** The gnome, 0.45 m tall, its feet at 0 and its face towards +z: a step of the work each time it is asked. */
export function* gnomeStatue(): Generator<void, THREE.BufferGeometry> {
  const s = new Statue(), plain = (c: THREE.Color): Paint => () => c;

  // What it stands on: a slab with an uneven edge, cast with it.
  s.skin(4, 24, (t, a) => {
    const r = [0, 0.092, 0.098, 0.092, 0][Math.round(t * 4)] * (1 + 0.035 * Math.sin(3 * a + 1) + 0.02 * Math.sin(7 * a));
    return [r * Math.sin(a), [0, 0, 0.006, 0.012, 0.0135][Math.round(t * 4)], 0.008 + 0.9 * r * Math.cos(a)];
  }, plain(INK.stone));

  for (const k of [-1, 1]) {
    // A boot, its toe a little out, the leg's part of it turned over at the top; and the trousers in it.
    const out = k * 0.24, c = Math.cos(out), n = Math.sin(out), mx = k * 0.036;
    s.skin(9, 12, (t, a) => {
      const z = mix(-0.03, 0.058, t), end = Math.sqrt(Math.max(0, 1 - Math.abs(2 * t - 1) ** 5));
      const w = through([[0, 0.02], [0.3, 0.021], [0.68, 0.026], [1, 0.02]], t) * end, h = through([[0, 0.05], [0.4, 0.047], [0.7, 0.031], [1, 0.026]], t) * end;
      const x = w * Math.sin(a), up = Math.cos(a), y = 0.012 + h * (up > 0 ? 0.4 + 0.6 * up : 0.4 * (1 + up) ** 1.6) + 0.004 * step(0.7, 1, t);
      return [mx + x * c + z * n, y, z * c - x * n];
    }, (t, _a, p) => blend(INK.boot, INK.belt, p[1] < 0.018 ? 1 : 0.35 * bump(t, 0.52, 0.03)));
    s.skin(7, 14, (t, a) => {
      const y = mix(0.036, 0.082, t), r = through([[0, 0.0225], [0.45, 0.0235], [0.6, 0.0245], [0.68, 0.0285], [0.9, 0.029], [1, 0.0265]], t) * (1 + 0.03 * Math.sin(3 * a + k));
      return [mx + r * Math.sin(a), y, -0.004 + r * Math.cos(a)];
    }, (t) => blend(INK.boot, INK.cuff, step(0.58, 0.68, t)));
    s.skin(3, 10, (t, a) => {
      const r = (0.024 + 0.012 * t) * (1 + 0.05 * Math.sin(4 * a + t * 6));
      return [mx * (1 - 0.15 * t) + r * Math.sin(a), mix(0.074, 0.118, t), -0.003 + r * Math.cos(a)];
    }, plain(INK.trousers));
    yield;
  }

  // The coat, its hem turned in; the belt over it, with a buckle.
  s.skin(19, 42, (t, a) => {
    const y = t < 0.12 ? mix(0.096, 0.082, t / 0.12) : mix(0.082, 0.24, (t - 0.12) / 0.88), r = coat(Math.max(0.082, t < 0.12 ? 0.082 : y), a) * (t < 0.12 ? mix(0.6, 0.97, t / 0.12) : 1);
    return [r * Math.sin(a), y, r * Math.cos(a)];
  }, (t, a, p) => blend(INK.coat, INK.belt, t < 0.1 ? 0.7 : 0.35 * bump(front(a), 0.07, 0.05) * (1 - step(0.1, 0.13, p[1]))));
  yield;
  s.skin(4, 42, (t, a) => {
    const y = 0.134 + (t - 0.5) * 0.017, r = coat(0.134, a) + 0.0045 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.4 - 0.001;
    return [r * Math.sin(a), y, r * Math.cos(a)];
  }, plain(INK.belt));
  const buckle = coat(0.134, 0) + 0.0055;
  s.skin(4, 24, (t, a) => {
    // A square ring: round its middle once (a), and through the metal (t).
    const x = Math.cos(a), y = Math.sin(a), q = 0.0125 / Math.max(Math.abs(x) ** 6 + Math.abs(y) ** 6, 1e-6) ** (1 / 6), w = [-1, 0, 1, 0, -1][Math.round(t * 4)] * 0.0025, d = [0, 1, 0, -1, 0][Math.round(t * 4)] * 0.0022;
    return [(q + w) * x, 0.134 + (q * 0.88 + w) * y, buckle + d];
  }, plain(INK.brass));
  s.limb([[-0.004, 0.134, buckle + 0.001], [0.004, 0.134, buckle + 0.003], [0.013, 0.134, buckle + 0.001]], [0, 1, 0], 3, 5, () => [0.0016, 0.0016], plain(INK.brass));

  for (const k of [-1, 1]) {
    // An arm: the sleeve creased at the elbow, its cuff turned back.
    const arm: V3[] = [[k * 0.043, 0.213, -0.002], [k * 0.074, 0.203, 0], [k * 0.0985, 0.172, 0.008], [k * 0.0945, 0.15, 0.046], [k * 0.066, 0.147, 0.087]];
    s.limb(arm, [0, 1, 0.1], 18, 13, (t, a) => {
      const w = through([[0, 0.022], [0.25, 0.0262], [0.5, 0.0255], [0.8, 0.0215], [1, 0.0205]], t) * (1 + 0.075 * Math.sin(t * 52 + 0.8 * Math.sin(a + 1)) * bump(t, 0.53, 0.17) + 0.02 * Math.sin(3 * a + t * 9));
      return [w, w];
    }, plain(INK.coat));
    s.limb([[k * 0.079, 0.1475, 0.0745], [k * 0.07, 0.147, 0.0845], [k * 0.0605, 0.1465, 0.0925]], [0, 1, 0], 5, 14, () => [0.0232, 0.0232], (t) => blend(INK.coat, INK.belt, 0.35 + 0.3 * bump(t, 0, 0.2)));
    yield;
    // The hand on the belly: a palm, four fingers over it, the thumb up.
    s.ball([k * 0.047, 0.1475, 0.1005], [0.0165, 0.0135, 0.0095], 6, 10, plain(INK.skin), k * 0.42);
    for (let i = 0; i < 4; i++) {
      const y = 0.1555 - i * 0.0062, long = [0.021, 0.0235, 0.0225, 0.018][i], r = 0.0036 - 0.0002 * i, z = (x: number): number => Math.cos(x / 0.1) * coat(y, x / 0.1) + 0.0042;
      const x0 = 0.04, x1 = x0 - long * 0.55, x2 = x0 - long;
      s.limb([[k * x0, y, z(x0) + 0.0015], [k * x1, y - 0.0005, z(x1) + 0.0022], [k * x2, y - 0.0025, z(x2) - 0.0008]], [0, 1, 0], 5, 6, () => [r, r * 0.95], (t) => blend(INK.skin, INK.rose, 0.35 * step(0.7, 1, t)));
    }
    s.limb([[k * 0.05, 0.157, 0.103], [k * 0.042, 0.1655, 0.1055], [k * 0.034, 0.1695, 0.1065]], [0, 0, 1], 5, 6, (t) => [mix(0.0052, 0.004, t), mix(0.0052, 0.004, t)], (t) => blend(INK.skin, INK.rose, 0.3 * step(0.6, 1, t)));
    yield;
  }

  // The head: cheeks, sockets for the eyes; nose, ears, eyes, brows.
  s.skin(16, 28, (t, a) => {
    const u = Math.sin(t * Math.PI), f = front(a), y = -Math.cos(t * Math.PI), cheek = bump(Math.abs(f), 0.62, 0.3) * bump(y, -0.16, 0.28), socket = bump(Math.abs(f), 0.36, 0.17) * bump(y, 0.2, 0.15);
    const r = 1 + 0.115 * cheek - 0.075 * socket + 0.05 * bump(f, 0, 0.6) * bump(y, 0.42, 0.12);
    return [0.0515 * u * Math.sin(a) * r, 0.276 + 0.056 * y, 0.001 + 0.052 * u * Math.cos(a) * r];
  }, (t, a) => blend(INK.skin, INK.rose, 0.62 * bump(Math.abs(front(a)), 0.64, 0.26) * bump(-Math.cos(t * Math.PI), -0.14, 0.24)));
  s.ball([0, 0.2715, 0.0605], [0.0135, 0.0125, 0.0135], 7, 12, (t, a) => blend(INK.nose, INK.rose, 0.6 * bump(front(a), 0, 0.8) * bump(t, 0.45, 0.25)));
  s.ball([0, 0.2455, 0.0615], [0.0085, 0.0042, 0.006], 5, 8, plain(INK.lip));
  for (const k of [-1, 1]) {
    s.ball([k * 0.0545, 0.279, -0.001], [0.0062, 0.0135, 0.0095], 6, 10, (t, a) => blend(INK.skin, INK.rose, 0.7 * bump(front(a - k * 0.9), 0, 0.5) * bump(t, 0.5, 0.2)), k * 0.35);
    s.ball([k * 0.0184, 0.2862, 0.0462], [0.0066, 0.0056, 0.0042], 6, 10, plain(INK.eye), k * 0.36);
    s.ball([k * 0.0192, 0.2864, 0.0489], [0.0037, 0.0041, 0.0018], 5, 8, plain(INK.pupil), k * 0.34);
    s.ball([k * 0.0192 + 0.0013, 0.2881, 0.0505], [0.0009, 0.0009, 0.0006], 3, 5, plain(INK.eye));
    s.limb([[k * 0.0085, 0.2985, 0.0535], [k * 0.019, 0.3, 0.05], [k * 0.0315, 0.2925, 0.0415]], [0, 1, 0.3], 7, 7, (t, a) => {
      const w = through([[0, 0.0034], [0.35, 0.0046], [1, 0.0016]], t) * (1 + 0.16 * Math.sin(4 * a + 9 * t));
      return [w, w];
    }, plain(INK.hair));
    yield;
  }

  // White hair: at the back of the head, down from the ears, the beard in locks over the belly, and a moustache on top.
  const strand = (v: number): THREE.Color => blend(INK.groove, INK.hair, 0.25 + 0.75 * v);
  s.skin(9, 30, (t, a) => {
    const u = Math.sin(t * Math.PI), r = 1 + 0.05 * locks(5 * a + 0.8 * Math.sin(t * 6));
    return [0.054 * u * Math.sin(a) * r, 0.259 - 0.046 * Math.cos(t * Math.PI), -0.013 + 0.047 * u * Math.cos(a) * r];
  }, (t, a) => strand(locks(5 * a + 0.8 * Math.sin(t * 6))));
  for (const k of [-1, 1]) {
    const lock = (t: number, a: number): number => locks(2.5 * a + 1.3 * Math.sin(3.2 * t + k));
    s.limb([[k * 0.0485, 0.296, 0.012], [k * 0.0505, 0.274, 0.022], [k * 0.044, 0.25, 0.036], [k * 0.026, 0.228, 0.056]], [1, 0, -0.6], 10, 15, (t, a) => {
      const w = through([[0, 0.006], [0.4, 0.0125], [0.8, 0.017], [1, 0.012]], t) * (0.9 + 0.14 * lock(t, a));
      return [w, w * 0.9];
    }, (t, a) => strand(lock(t, a)));
    yield;
  }
  const beard = (t: number, a: number): number => 0.72 * locks(7 * a + 1.5 * Math.sin(3.4 * t + 0.5) + 1.1 * Math.sin(2 * a)) + 0.28 * locks(14 * a + 2.4 * Math.sin(4.6 * t));
  s.limb([[0, 0.262, 0.036], [0, 0.238, 0.062], [0, 0.208, 0.083], [0, 0.182, 0.099], [0.003, 0.156, 0.109]], [1, 0, 0], 20, 42, (t, a) => {
    const lock = 0.86 + 0.2 * beard(t, a);
    return [through([[0, 0.034], [0.25, 0.047], [0.5, 0.0425], [0.78, 0.0265], [1, 0.006]], t) * lock, through([[0, 0.014], [0.25, 0.021], [0.6, 0.0175], [0.85, 0.0125], [1, 0.005]], t) * lock];
  }, (t, a) => strand(beard(t, a)));
  yield;
  for (const k of [-1, 1]) {
    const lock = (t: number, a: number): number => locks(2.5 * a + 2 * t);
    s.limb([[k * 0.001, 0.2595, 0.0655], [k * 0.015, 0.2575, 0.071], [k * 0.033, 0.249, 0.066], [k * 0.047, 0.2505, 0.055], [k * 0.053, 0.259, 0.05]], [0, 1, 0.2], 12, 10, (t, a) => {
      const w = through([[0, 0.0065], [0.28, 0.0095], [0.6, 0.0072], [1, 0.0016]], t) * (0.88 + 0.16 * lock(t, a));
      return [w, w * 0.85];
    }, (t, a) => strand(lock(t, a)));
    yield;
  }

  // The hat: a rolled brim, then a tall cone that has sunk in a little and bends back at the top.
  const lean = 0.13, hatAt = (t: number): V3 => [0.021 * t ** 4, 0.3 + 0.157 * t - 0.01 * t ** 4, -0.003 - 0.151 * Math.sin(lean) * t - 0.026 * t ** 4];
  s.skin(24, 28, (t, a) => {
    const [x, y, z] = hatAt(t), dent = 0.05 * (1 - t) * Math.sin(3 * a + 1.2) * step(0.05, 0.3, t), sunk = 0.11 * Math.sin(t * 40 + 0.9 * Math.sin(a) + 0.5) * bump(t, 0.62, 0.17) * (0.62 - 0.38 * Math.cos(a - 0.6));
    const r = through([[0, 0.0585], [0.12, 0.0555], [0.4, 0.0375], [0.7, 0.0195], [0.93, 0.0082], [1, 0]], t) * (1 + dent + sunk);
    return [x + r * Math.sin(a), y - lean * r * Math.cos(a) * -1 * (1 - t), z + r * Math.cos(a)];
  }, (t) => blend(INK.hat, INK.lip, 0.4 * step(0.86, 1, t)));
  yield;
  s.skin(7, 28, (t, a) => {
    const b = t * TAU, r = 0.0575 + 0.0062 * Math.cos(b), y = 0.0072 * Math.sin(b);
    return [r * Math.sin(a), 0.301 + y + lean * r * Math.cos(a), -0.003 + r * Math.cos(a)];
  }, (_t, a) => blend(INK.hat, INK.belt, 0.12 + 0.1 * Math.sin(5 * a)));
  return yield* s.done();
}
