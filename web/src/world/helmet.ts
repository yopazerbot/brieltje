/** The helmet of whoever rides a quad, a mountain bike or a horse: an open one with a peak. net/swat.ts hangs it on the rider's head. */
import * as THREE from 'three';

/** Its sizes from the head's joint (m): the skull under it is 0.19 wide, 0.22 long and 0.16 high (the everyday figures'), hair on top. */
const WIDE = 0.121, LONG = 0.146, TOP = 0.203, BACK = -0.004;
/** How low its edge is: over the brow, over the ears, in the neck. */
const EDGE = { brow: 0.093, ear: 0.018, neck: -0.014 };
const ROUND = 40, UP = 12;
const SHELL = [1, 1, 1], VENT = [0.03, 0.03, 0.035], DARK = [0.025, 0.027, 0.03], PEAK = [0.62, 0.62, 0.62];

let shape: THREE.BufferGeometry | null = null;
export interface Helmet { geometry: THREE.BufferGeometry; material: THREE.Material }
const made = new Map<string, Helmet>();

/** The helmet in `colour`: one shape for all, matt lacquer whose dark parts are on its corners (the cars' own kind of material). */
export function helmet(colour: string): Helmet {
  let h = made.get(colour);
  if (!h) made.set(colour, (h = { geometry: (shape ??= build()), material: new THREE.MeshStandardMaterial({ color: colour, roughness: 0.38, metalness: 0.02, vertexColors: true }) }));
  return h;
}

function build(): THREE.BufferGeometry {
  const at: number[] = [], tint: number[] = [], index: number[] = [];
  /** A sheet of points; `round`: its last column is its first. */
  const sheet = (rows: number[][][], colour: (i: number, j: number) => number[]) => {
    const base = at.length / 3, k = rows[0].length;
    rows.forEach((row, i) => row.forEach((p, j) => { at.push(...p); tint.push(...colour(i, j)); }));
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < k; j++) {
      const a = base + i * k + j;
      index.push(a, a + 1, a + k, a + 1, a + k + 1, a + k);
    }
  };
  const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
  /** Round it: 0 ahead (-z), to the right. */
  const edge = (a: number) => {
    const c = Math.cos(a);
    return c > 0 ? EDGE.ear + (EDGE.brow - EDGE.ear) * smooth((c - 0.25) / 0.5) : EDGE.ear + (EDGE.neck - EDGE.ear) * smooth(-c * 1.3);
  };
  const point = (a: number, u: number, grow = 0) => {
    const e = u * Math.PI / 2, low = edge(a);
    const r = Math.cos(e) ** 0.72 * (1 - 0.06 * (1 - u) ** 6) + grow;
    return [Math.sin(a) * WIDE * r, low + (TOP - low) * Math.sin(e) ** 0.92, -Math.cos(a) * LONG * r * (Math.cos(a) < 0 ? 1.05 : 1) - BACK];
  };
  const turn = (j: number) => -(j / ROUND) * 2 * Math.PI;
  const rows: number[][][] = [];
  for (let i = 0; i <= UP; i++) rows.push(Array.from({ length: ROUND + 1 }, (_, j) => point(turn(j), i === UP ? 0.999 : i / UP)));
  sheet(rows, (i) => (i === 0 ? DARK : SHELL));
  // Slots for the air, front to back, two each side of the ridge: dark strips a hair over the shell.
  const over = (x: number, z: number) => {
    const r = Math.min(1, Math.hypot(x / WIDE, (z + BACK) / LONG)), low = edge(Math.atan2(x, -z)), e = Math.acos(r ** (1 / 0.72));
    return low + (TOP - low) * Math.sin(e) ** 0.92 + 0.0016;
  };
  for (const [x, from, to] of [[0.032, -0.098, 0.1], [-0.032, -0.098, 0.1], [0.07, -0.062, 0.076], [-0.07, -0.062, 0.076]]) {
    sheet([-1, 1].map((s) => Array.from({ length: 13 }, (_, j) => {
      const z = from + ((to - from) * j) / 12, half = 0.0065 * Math.sqrt(Math.max(0, 1 - (j / 6 - 1) ** 4));
      return [x + s * half, over(x + s * half, z), z];
    })), () => VENT);
  }
  // Its edge turned in: the lining.
  sheet([1, 0].map((k) => Array.from({ length: ROUND + 1 }, (_, j) => point(turn(j), 0, k ? -0.16 : 0))), () => DARK);
  // The peak over the eyes, both sides of it.
  const peak = (y: number) => [0, 0.5, 1].map((f) => Array.from({ length: 11 }, (_, j) => {
    const s = j / 5 - 1, a = s * 0.86;
    return [Math.sin(a) * WIDE * (1.0 - 0.1 * f), EDGE.brow + 0.022 + 0.016 * f - 0.028 * s * s + y, -Math.cos(a) * LONG * 0.98 - f * 0.075 * (1 - 0.45 * s * s) - BACK];
  }));
  sheet(peak(0.004), () => PEAK);
  sheet(peak(0).map((r) => r.reverse()), () => DARK);
  // The strap under the chin.
  const strap = [[0.108, 0.03, -0.012], [0.098, -0.02, -0.03], [0.078, -0.062, -0.052], [0.044, -0.094, -0.072], [0, -0.102, -0.078]];
  const way = [...strap, ...strap.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])];
  for (const flip of [false, true]) {
    const band = [-0.008, 0.008].map((d) => way.map(([x, y, z]) => [x, y, z + d]));
    sheet(flip ? band.reverse() : band, () => DARK);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
