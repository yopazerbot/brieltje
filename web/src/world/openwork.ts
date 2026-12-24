import * as THREE from 'three';
import bond from '../data/brick_bond.json';
import type { Prism } from './houseData';

/**
 * Open brickwork in the main house's facing brick: a tall band where in every course two bricks stand a hand apart, the
 * gaps of one course over the middle of the bricks below, so light falls through and you see into it from the side. It was a
 * picture with holes cut in it on a flat sheet. Here every brick beside a gap is a brick, its ends, top and underside 10 cm
 * deep, laid in line with the courses of the wall round it (whose picture runs on beside the band), all in the wall's own
 * material (world/houseMeshes.ts): no draw call of its own, about 1,300 triangles.
 */
const { tile, slots, courses, starts, shifts, joint } = bond;
const H = tile / courses;
const W = tile / slots;
const J = joint;
/** The gaps: how wide, and from one column of them to the next (a course has every second column). */
const GAP = 0.085;
const COLUMN = 0.145;
/** How far a brick beside the band stands before the wall's picture it covers. */
const OVER = 0.0015;

/** The bricks of the picture, whole and half: the metres of their left edge and foot in it. */
const whole: [number, number][] = [];
const half: [number, number][] = [];
starts.forEach((bits, r) => {
  for (let s = 0; s < slots; s++) {
    if (!((bits >> s) & 1)) continue;
    ((bits >> ((s + 1) % slots)) & 1 ? half : whole).push([(s + shifts[r]) * W + J / 2, r * H + J / 2]);
  }
});

export function openwork(p: Prism): THREE.BufferGeometry {
  const xs = p.p[0].map(([x]) => x);
  const zs = p.p[0].map(([, z]) => z);
  const box = [[Math.min(...xs), Math.max(...xs)], [Math.min(...zs), Math.max(...zs)]];
  const along = box[0][1] - box[0][0] > box[1][1] - box[1][0] ? 0 : 1;
  const [lo, hi] = box[along];
  const [near, far] = box[1 - along];
  const out = Math.sign(p.out?.[1 - along] ?? -1);
  const front = out > 0 ? far : near;
  const deep = far - near;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  /** A spot of the wall: `s` along it, `y` up, `t` in from its face. */
  const at = (s: number, y: number, t: number): [number, number, number] => (along === 0 ? [s, y, front - out * t] : [front - out * t, y, s]);
  const [a, b, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  /** A flat piece with corners c (round it), facing n (along, up, in), its picture from u0, v0 over du by dv metres. */
  const quad = (c: [number, number, number][], facing: [number, number, number], u0: number, v0: number, du: number, dv: number) => {
    const w = c.map((q) => at(...q));
    const zero = at(0, 0, 0);
    const f = at(...facing);
    n.set(f[0] - zero[0], f[1] - zero[1], f[2] - zero[2]);
    a.set(w[1][0] - w[0][0], w[1][1] - w[0][1], w[1][2] - w[0][2]);
    b.set(w[2][0] - w[0][0], w[2][1] - w[0][1], w[2][2] - w[0][2]);
    const uvs = [[u0, v0], [u0 + du, v0], [u0 + du, v0 + dv], [u0, v0 + dv]];
    for (const i of a.cross(b).dot(n) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      pos.push(...w[i]);
      nor.push(n.x, n.y, n.z);
      uv.push(uvs[i][0], uvs[i][1]);
    }
  };
  /** The face of a wall's piece in the wall's own picture. */
  const wall = (s0: number, s1: number, y0: number, y1: number) => {
    if (s1 - s0 > 0.001) quad([[s0, y0, 0], [s1, y0, 0], [s1, y1, 0], [s0, y1, 0]], [0, 0, -1], s0, y0, s1 - s0, y1 - y0);
  };
  let salt = 0;
  const pick = (from: [number, number][]) => {
    const h = Math.sin(++salt * 91.7 + lo * 13.1) * 43758.5453;
    const [u, v] = from[Math.floor((h - Math.floor(h)) * from.length)];
    return [u + tile * (salt % 7), v]; // another tile of the same picture: its own look where bricks are laid by hand (houseBrick.ts)
  };
  /** A brick's face from s0 to s1 in the course whose foot is y; `beside`: the joints at its left and right end drawn too. */
  const brick = (s0: number, s1: number, y: number, t: number, left = 0, right = 0) => {
    const [u, v] = pick(whole);
    const u0 = right ? u + (2 * W - J) - (s1 - s0) : u; // its real end beside the joint
    quad([[s0 - left, y + J / 2, t], [s1 + right, y + J / 2, t], [s1 + right, y + H - J / 2, t], [s0 - left, y + H - J / 2, t]], [0, 0, -1], u0 - left, v, s1 - s0 + left + right, H - J);
  };
  /** Mortar: any strip of a bed joint. */
  const mortar = (c: [number, number, number][], facing: [number, number, number], long: number) => quad(c, facing, 0.3 + (salt++ % 5) * 0.2, H * 5 - J * 0.3, long, J * 0.6);

  const c0 = Math.ceil(p.y0 / H - 0.02);
  const c1 = Math.floor(p.y1 / H + 0.02);
  wall(lo, hi, p.y0, c0 * H);
  wall(lo, hi, c1 * H, p.y1);
  const mid = (lo + hi) / 2;
  const gaps = (c: number): [number, number][] => (c < c0 || c >= c1 ? [] : (((c % 2) + 2) % 2 ? [-0.5, 1.5] : [-1.5, 0.5]).map((k) => [mid + k * COLUMN - GAP / 2, mid + k * COLUMN + GAP / 2]));
  for (let c = c0; c < c1; c++) {
    const y = c * H;
    const [g, h] = gaps(c);
    // The wall's picture up to the band, and over it the whole bricks that end at a gap: long ones and half ones in turn.
    const long = 2 * W - J;
    const short = W - J;
    const [l, r] = c % 2 ? [long, short] : [short, long];
    wall(lo, g[0], y, y + H);
    wall(h[1], hi, y, y + H);
    const s0 = Math.max(lo, g[0] - l);
    brick(s0, g[0], y, -OVER, s0 > lo + J ? J : 0);
    const s1 = Math.min(hi, h[1] + r);
    brick(h[1], s1, y, -OVER, 0, s1 < hi - J ? J : 0);
    brick(g[1], h[0], y, 0);
    for (const [e0, e1] of [g, h]) {
      const [y0, y1] = [y + J / 2, y + H - J / 2];
      for (const [s, side] of [[e0, 1], [e1, -1]] as const) {
        const [u, v] = pick(half);
        quad([[s, y0, 0], [s, y0, deep], [s, y1, deep], [s, y1, 0]], [side, 0, 0], u, v, deep, H - J);
        if (c > c0) mortar([[s, y0 - J, 0], [s, y0 - J, deep], [s, y0, deep], [s, y0, 0]], [side, 0, 0], deep);
        if (c < c1 - 1) mortar([[s, y1, 0], [s, y1, deep], [s, y1 + J, deep], [s, y1 + J, 0]], [side, 0, 0], deep);
      }
      // The top of the brick under the gap and the underside of the one over it.
      const [u, v] = pick(whole);
      const [foot, head] = [c > c0 ? y0 - J : y0, c < c1 - 1 ? y1 + J : y1];
      quad([[e0, foot, 0], [e1, foot, 0], [e1, foot, deep], [e0, foot, deep]], [0, 1, 0], u, v, e1 - e0, (H - J) * 0.98);
      quad([[e0, head, 0], [e1, head, 0], [e1, head, deep], [e0, head, deep]], [0, -1, 0], u + 0.1, v, e1 - e0, (H - J) * 0.98);
    }
    // The bed joint on this course, between the gaps of it and of the next.
    if (c === c1 - 1) continue;
    const shut = [...gaps(c), ...gaps(c + 1)].sort((q, w) => q[0] - w[0]);
    for (let i = 0; i + 1 < shut.length; i++) {
      const [q0, q1] = [shut[i][1], shut[i + 1][0]];
      mortar([[q0, y + H - J / 2, 0], [q1, y + H - J / 2, 0], [q1, y + H + J / 2, 0], [q0, y + H + J / 2, 0]], [0, 0, -1], q1 - q0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}
