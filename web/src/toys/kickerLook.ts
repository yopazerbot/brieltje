import * as THREE from 'three';
import { GOAL, GOALS, HALF, HIGH, LEG, R, RODS, type KickerTable } from '../../shared/kicker.mjs';

/**
 * How the table football in the Sparrenhof looks while you are near it (toys/kicker.ts): the field with its lines and
 * raised corners, a goal's mouth in the board at each end, eight chrome rods that slide and turn with their men, the ball,
 * and beads on the rails that keep the score. The café's own legs, long boards and rails stay.
 *
 * All of it is drawn with the café's own material (world/cafeRoomsLook.ts) in colours of its own: the same light, the room
 * mirrored in what shines, the sun when it falls in, and no shader more. How much light comes from which side was worked
 * out beforehand for what stood there: it is read off those corners (Light) and laid on ours.
 *
 * In metres round the table's middle on the floor: x from the red goal to the blue one, y up, z across, red's side at +z.
 */

/** The field's height, the rods', the rails' top, half a long board's faces inside and out, the end boards' outer face. */
export const FIELD = 0.74;
export const RODS_AT = FIELD + HIGH;
const RAIL = 0.912;
const [L, W] = HALF;
const OUT = 0.376;
const END = 0.722;
/** A goal's mouth over the field */
const MOUTH = 0.085;
/** A rod's radius; a handle: from the table's middle when its rod is in the middle (its inner end), how long, how thick */
const ROD = 0.0078;
export const GRIP = { long: 0.108, thick: 0.0168 };
export const gripFrom = (i: number): number => OUT + 0.014 + RODS[i].travel;
/** Which side of the table a rod's handle is on: +1 red's, -1 blue's */
export const sideOf = (i: number): 1 | -1 => (RODS[i].side ? -1 : 1);

/** What it is made of: its colour, its kind in the café's palette, how rough, metal or not. */
const MADE = {
  grass: ['#1f6b43', 'gloss', 0.4, 0], grass2: ['#237549', 'gloss', 0.4, 0], corner: ['#1b5f3b', 'gloss', 0.44, 0], line: ['#d2d2c6', 'gloss', 0.44, 0], spot: ['#c9c9bd', 'gloss', 0.44, 0],
  chrome: ['#d3d6d8', 'metal', 0.12, 1], grip: ['#7a4c2a', 'wood', 0.34, 0], black: ['#17181a', 'paint', 0.62, 0], dark: ['#0b0b0c', 'paint', 0.95, 0], board: ['#4a3322', 'wood', 0.5, 0], post: ['#d8d6cd', 'gloss', 0.4, 0],
  red: ['#a5221c', 'gloss', 0.3, 0], blue: ['#1f479f', 'gloss', 0.3, 0], white: ['#dad8d0', 'gloss', 0.34, 0], skin: ['#c8977a', 'gloss', 0.42, 0], hair: ['#2c1d15', 'gloss', 0.46, 0], fair: ['#8a6237', 'gloss', 0.46, 0], shoe: ['#141416', 'gloss', 0.3, 0],
  ball: ['#e8e2d2', 'gloss', 0.34, 0], patch: ['#222327', 'gloss', 0.34, 0], redBead: ['#dd5447', 'gloss', 0.28, 0], blueBead: ['#6d9dec', 'gloss', 0.28, 0],
} as const;
type Made = keyof typeof MADE;
const ROWS = Object.keys(MADE) as Made[];
const row = (m: Made): number => ROWS.indexOf(m);
/** Colours in the café's palette that tell its kinds' numbers (tools/sparrenhof_kit.py MATS) */
const TELLS = { wood: '#4a3322', metal: '#d3d6d8', gloss: '#8e1f1d', paint: '#1b1b1d' } as const;

/** How high the field stands at (x, z): its four corners are raised, a flat slope each. */
export function rise(x: number, z: number): number {
  const over = (Math.abs(x) - L) / 0.2 + (Math.abs(z) - W) / 0.21 + 1;
  return over > 0 ? over * 0.012 : 0;
}

// ---- The café's light --------------------------------------------------------------------------------------------------

/** How many places along the table the light is read at, from which sides, and what of it: the lamps' red, green and blue, the sky's, the flames', the sun's off the floor */
const PLACES = 5;
const SIDES = 6;
const PARTS = 6;

/** The light on what the café had there: at five places along the table, on faces to each of the six sides; and on its field. */
export class Light {
  room = 0;
  private readonly e = new Float32Array(PLACES * SIDES * PARTS);
  private readonly field = new Float32Array(PARTS);

  /** `to`: from the mesh to the table's plan */
  constructor(g: THREE.BufferGeometry, to: THREE.Matrix4) {
    const { position: pos, normal, lit, more } = g.attributes as Record<string, THREE.BufferAttribute>;
    const m = to.elements, p = pos.array, n = normal.array, l = lit.array, q = more.array;
    const [sp, sn, sl, sq] = [pos.itemSize, normal.itemSize, lit.itemSize, more.itemSize];
    const w = new Float32Array(PLACES * SIDES);
    const one = new Float32Array(PARTS), all = new Float32Array(PARTS);
    let [sum, on] = [0, 0];
    for (let i = 0; i < pos.count; i++) {
      const [a, b, c] = [p[i * sp], p[i * sp + 1], p[i * sp + 2]];
      const y = m[1] * a + m[5] * b + m[9] * c + m[13];
      if (y < FIELD - 0.001 || y > RAIL - 0.02) continue;
      const x = m[0] * a + m[4] * b + m[8] * c + m[12], z = m[2] * a + m[6] * b + m[10] * c + m[14];
      if (Math.abs(x) > L - 0.004 || Math.abs(z) > W - 0.004) continue;
      const [u, v, t] = [n[i * sn] / 127, n[i * sn + 1] / 127, n[i * sn + 2] / 127];
      const nx = m[0] * u + m[4] * v + m[8] * t, ny = m[1] * u + m[5] * v + m[9] * t, nz = m[2] * u + m[6] * v + m[10] * t;
      for (let k = 0; k < 4; k++) one[k] = (l[i * sl + k] / 255) ** 2;
      one[4] = (q[i * sq] / 255) ** 2;
      one[5] = (q[i * sq + 1] / 255) ** 2;
      this.room = q[i * sq + 3];
      for (let k = 0; k < PARTS; k++) all[k] += one[k];
      sum++;
      if (y < FIELD + 0.0015) {
        // Its lines, laid flat on the field.
        if (ny > 0.9) {
          for (let k = 0; k < PARTS; k++) this.field[k] += one[k];
          on++;
        }
        continue;
      }
      [nx, -nx, ny, -ny, nz, -nz].forEach((d, s) => {
        if (d < 0.2) return;
        for (let h = 0; h < PLACES; h++) {
          const near = (d * d) / (0.02 + (x - at(h)) ** 2);
          w[h * SIDES + s] += near;
          for (let k = 0; k < PARTS; k++) this.e[(h * SIDES + s) * PARTS + k] += near * one[k];
        }
      });
    }
    for (let i = 0; i < w.length; i++) for (let k = 0; k < PARTS; k++) this.e[i * PARTS + k] = w[i] ? this.e[i * PARTS + k] / w[i] : all[k] / Math.max(1, sum);
    for (let k = 0; k < PARTS; k++) this.field[k] = on ? this.field[k] / on : this.e[(2 * SIDES + 2) * PARTS + k];
  }

  /** What falls on a face at x that looks (nx, ny, nz), dimmed by `ao`: into the corner's bytes. */
  lay(x: number, nx: number, ny: number, nz: number, ao: number, lit: Uint8Array, more: Uint8Array, o: number): void {
    const u = Math.max(0, Math.min(PLACES - 1.001, (x + L) / (2 * L) * (PLACES - 1)));
    const h = Math.floor(u), f = u - h;
    const [a, b, c] = [nx * nx, ny * ny, nz * nz];
    const [sx, sy, sz] = [nx > 0 ? 0 : 1, ny > 0 ? 2 : 3, nz > 0 ? 4 : 5];
    const e = this.e;
    for (let k = 0; k < PARTS; k++) {
      let v = 0;
      for (const [s, i] of [[1 - f, h], [f, h + 1]] as const) {
        const j = i * SIDES;
        v += s * (a * e[(j + sx) * PARTS + k] + b * e[(j + sy) * PARTS + k] + c * e[(j + sz) * PARTS + k]);
      }
      put(v * ao, k, lit, more, o);
    }
  }

  /** On the field itself. */
  ground(ao: number, lit: Uint8Array, more: Uint8Array, o: number): void {
    for (let k = 0; k < PARTS; k++) put(this.field[k] * ao, k, lit, more, o);
  }
}
const at = (h: number): number => -L + (2 * L * h) / (PLACES - 1);
const put = (v: number, k: number, lit: Uint8Array, more: Uint8Array, o: number): void => {
  const byte = Math.min(255, Math.round(255 * Math.sqrt(v)));
  if (k < 4) lit[o + k] = byte;
  else more[o + k - 4] = byte;
};

// ---- Its shapes --------------------------------------------------------------------------------------------------------

/** Triangles whose corners' light is still to come: place, facing, metres along and across the grain, made of, how open they lie. */
class Shape {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly g: number[] = [];
  readonly c: number[] = [];
  readonly o: number[] = [];
  /** Lies flat on the field: takes the field's own light */
  readonly flat: number[] = [];
  /** Three corners a triangle, against the clock as seen from its front */
  readonly i: number[] = [];

  corner(x: number, y: number, z: number, nx: number, ny: number, nz: number, made: number, u = 0, v = 0, open = 1, flat = 0): number {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.g.push(u, v);
    this.o.push(open);
    this.flat.push(flat);
    return this.c.push(made) - 1;
  }

  /** A flat face with corners a b c d in turn (seen from its front, against the clock), facing n. */
  face(q: readonly (readonly [number, number, number])[], n: readonly [number, number, number], made: number, open: number | ((p: readonly [number, number, number]) => number) = 1, flat = 0): void {
    const along = Math.abs(n[1]) > 0.7 ? 0 : Math.abs(n[0]) > 0.7 ? 2 : 0;
    const over = Math.abs(n[1]) > 0.7 ? 2 : 1;
    const [a, b, c, d] = q.map((p) => this.corner(p[0], p[1], p[2], n[0], n[1], n[2], made, p[along] + 1, p[over] + 1, typeof open === 'number' ? open : open(p), flat));
    this.i.push(a, b, c);
    if (d !== undefined) this.i.push(a, c, d);
  }

  /** Another one moved by (x, y, z), turned about when `back`. */
  take(s: Shape, x: number, y: number, z: number, back = false): void {
    const k = back ? -1 : 1;
    const first = this.c.length;
    for (let i = 0; i < s.c.length; i++) {
      this.corner(s.p[3 * i] * k + x, s.p[3 * i + 1] + y, s.p[3 * i + 2] * k + z, s.n[3 * i] * k, s.n[3 * i + 1], s.n[3 * i + 2] * k, s.c[i], s.g[2 * i], s.g[2 * i + 1], s.o[i], s.flat[i]);
    }
    for (const v of s.i) this.i.push(first + v);
  }

  /** The same lying along x instead of along z. */
  along(): Shape {
    const s = new Shape();
    for (let i = 0; i < this.c.length; i++) s.corner(this.p[3 * i + 2], this.p[3 * i + 1], -this.p[3 * i], this.n[3 * i + 2], this.n[3 * i + 1], -this.n[3 * i], this.c[i], this.g[2 * i], this.g[2 * i + 1], this.o[i]);
    s.i.push(...this.i);
    return s;
  }
}

/** A ring of a body: how high, half its width (z) and half its depth (x), how square (2: an oval, 5: nearly a box), a groove down its front and back, how far its middle is to the front. */
type Ring = readonly [y: number, wide: number, deep: number, square: number, groove?: number, front?: number];

/** A body out of rings one over the other, smooth; `made` by where on it (the ring below, the angle: 0 its front); `shut`: whether its foot and its top are closed; `z`: beside the middle. */
function body(s: Shape, rings: readonly Ring[], sides: number, made: (k: number, angle: number) => Made, open: (y: number) => number, shut: readonly [boolean, boolean] = [false, false], z = 0): void {
  const spot = (k: number, a: number): [number, number, number] => {
    const [y, wide, deep, square, groove = 0, front = 0] = rings[k];
    const [c, d] = [Math.cos(a), Math.sin(a)];
    const x = Math.sign(c) * Math.abs(c) ** (2 / square) * deep * (1 - groove * Math.exp(-((d / 0.3) ** 2)));
    return [x + front, y, Math.sign(d) * Math.abs(d) ** (2 / square) * wide + z];
  };
  const facing = (k: number, a: number): [number, number, number] => {
    const [p, q] = [spot(k, a + 0.06), spot(k, a - 0.06)];
    const [u, v] = [spot(Math.min(rings.length - 1, k + 1), a), spot(Math.max(0, k - 1), a)];
    const [ax, ay, az] = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], [bx, by, bz] = [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
    // Up its side times on round it: out.
    const n = [by * az - bz * ay, bz * ax - bx * az, bx * ay - by * ax];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  const step = (2 * Math.PI) / sides;
  const pts = rings.map((_, k) => Array.from({ length: sides + 1 }, (_, i) => ({ p: spot(k, (i - 0.5) * step), n: facing(k, (i - 0.5) * step) })));
  const part = (k: number, i: number) => row(made(k, i * step > Math.PI ? i * step - 2 * Math.PI : i * step));
  // A corner once for each colour that meets there.
  const had = new Map<number, number>();
  const corner = (k: number, i: number, m: number): number => {
    const id = (k * 64 + i) * 32 + m;
    let v = had.get(id);
    if (v === undefined) {
      const e = pts[k][i];
      had.set(id, (v = s.corner(...e.p, ...e.n, m, e.p[1] + 0.2, e.p[2] + 0.5, open(e.p[1]))));
    }
    return v;
  };
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < sides; i++) {
    const m = part(k, i);
    const [a, b, c, d] = [corner(k, i, m), corner(k, i + 1, m), corner(k + 1, i + 1, m), corner(k + 1, i, m)];
    s.i.push(a, c, b, a, d, c);
  }
  for (const [end, k, up] of [[shut[0], 0, -1], [shut[1], rings.length - 1, 1]] as const) {
    if (!end) continue;
    const flat = (p: [number, number, number], m: number) => s.corner(...p, 0, up, 0, m, p[1] + 0.2, p[2] + 0.5, open(p[1]));
    const m = part(Math.min(k, rings.length - 2), Math.floor(sides / 2));
    const mid = flat([rings[k][5] ?? 0, rings[k][0], z], m);
    const rim = Array.from({ length: sides }, (_, i) => flat(pts[k][i].p, m));
    for (let i = 0; i < sides; i++) {
      const [a, b] = [rim[i], rim[(i + 1) % sides]];
      if (up > 0) s.i.push(mid, b, a);
      else s.i.push(mid, a, b);
    }
  }
}

/** One of the men, facing +x, hanging from his rod at (0, 0): eleven centimetres of painted plastic. */
function man(red: boolean, fine: boolean, fair: boolean): Shape {
  const s = new Shape();
  const n = fine ? 14 : 8;
  const kit: Made = red ? 'red' : 'blue';
  // Darker the nearer to the field, between the others.
  const open = (y: number) => 0.62 + 0.38 * Math.max(0, Math.min(1, (y + LEG) / 0.1));
  const all = (m: Made) => () => m;
  const foot = -LEG;
  // The block he kicks with: his two boots in one, flat before and behind.
  body(s, [[foot, 0.0118, 0.0072, 5], [foot + 0.0016, 0.0125, 0.0088, 5], [foot + 0.012, 0.0125, 0.009, 5], [foot + 0.0175, 0.0112, 0.0078, 4]], n, all('shoe'), open, [true, true]);
  if (fine) {
    body(s, [[foot + 0.016, 0.0104, 0.0066, 2.6, 0.3], [foot + 0.026, 0.0104, 0.0068, 2.6, 0.34], [foot + 0.034, 0.0112, 0.0074, 2.6, 0.34], [foot + 0.04, 0.0113, 0.0073, 2.6, 0.34]], n, (k) => (k > 1 ? 'white' : kit), open, [false, true]);
    body(s, [[foot + 0.0385, 0.0106, 0.0069, 2.6, 0.32], [foot + 0.046, 0.0112, 0.0074, 2.6, 0.32], [foot + 0.058, 0.0124, 0.0084, 2.6, 0.26]], n, all('skin'), open);
  } else body(s, [[foot + 0.016, 0.0104, 0.0066, 2.6], [foot + 0.036, 0.0112, 0.0074, 2.6], [foot + 0.058, 0.0122, 0.0082, 2.6]], n, (k) => (k ? 'skin' : kit), open);
  // Shorts, shirt, neck.
  body(s, [[-0.0345, 0.0142, 0.0102, 2.8, 0.12], [-0.026, 0.0146, 0.0106, 2.8, 0.08], [-0.0125, 0.0139, 0.0101, 2.6], [-0.0085, 0.0134, 0.0098, 2.6]], n, all('white'), open, [true, false]);
  body(s, [[-0.0105, 0.0138, 0.0101, 2.6], [-0.002, 0.0143, 0.0104, 2.6], [0.009, 0.0158, 0.0112, 2.6], [0.0165, 0.0168, 0.0106, 2.5], [0.0212, 0.0152, 0.0092, 2.4], [0.0246, 0.0092, 0.0072, 2.2]], n, (k) => (k === 4 ? 'white' : kit), open, [true, true]);
  body(s, [[0.0225, 0.0054, 0.0054, 2], [0.0305, 0.0052, 0.0054, 2]], fine ? 10 : 6, all('skin'), open);
  // The head: his face before, his hair over and behind it.
  const h = 0.0405, head = fine ? 8 : 5;
  const ring = (k: number): Ring => {
    const a = -Math.PI / 2 + (Math.PI * (0.35 + (k * (head - 0.35)) / head)) / head * 1;
    const r = Math.cos(a), up = Math.sin(a);
    return [h + up * 0.0124, 0.0098 * r + 1e-4, 0.0111 * r + 1e-4, 2, 0, up < 0 ? 0.0009 : 0];
  };
  body(s, Array.from({ length: head + 1 }, (_, k) => ring(k)), fine ? 14 : 8, (k, a) => (Math.abs(a) < 1.25 && k < head * 0.66 && k > 0 ? 'skin' : k < 2 && Math.abs(a) < 2.2 ? 'skin' : fair ? 'fair' : 'hair'), open, [true, true]);
  if (fine) {
    body(s, [[h - 0.0028, 0.0011, 0.0009, 2, 0, 0.0108], [h - 0.0005, 0.0014, 0.0016, 2, 0, 0.0112], [h + 0.0025, 0.0009, 0.0008, 2, 0, 0.0104]], 6, all('skin'), open, [true, true]); // his nose
    // His arms, close to his sides, the hands a little ahead.
    for (const z of [-1, 1]) {
      body(s, [[-0.0205, 0.0026, 0.0031, 2, 0, 0.0035], [-0.0165, 0.0034, 0.0038, 2, 0, 0.0031], [-0.0125, 0.0029, 0.0031, 2, 0, 0.0024], [-0.003, 0.0034, 0.0035, 2, 0, 0.0008], [0.004, 0.0037, 0.0038, 2]], 10, all('skin'), open, [true, false], z * 0.0186);
      body(s, [[0.0025, 0.0045, 0.0046, 2], [0.009, 0.0045, 0.0047, 2], [0.0155, 0.0042, 0.0044, 2], [0.0195, 0.0028, 0.003, 2]], 10, all(kit), open, [true, true], z * 0.0174);
    }
  }
  return s;
}

/** Something round lying along z: rings [z, radius], smooth or with flat sides. */
function turned(s: Shape, rings: readonly (readonly [number, number])[], sides: number, made: Made, open: (z: number) => number, flat = false): void {
  const step = (2 * Math.PI) / sides;
  const m = row(made);
  for (let k = 0; k + 1 < rings.length; k++) {
    const [[z0, r0], [z1, r1]] = [rings[k], rings[k + 1]];
    const l = Math.hypot(z1 - z0, r1 - r0), nz = (r0 - r1) / l, nr = (z1 - z0) / l;
    if (!l) continue;
    const c = (z: number, r: number, t: number, f: number) => s.corner(Math.cos(t) * r, Math.sin(t) * r, z, Math.cos(f) * nr, Math.sin(f) * nr, nz, m, z + 1.2, t * 0.0165 + 0.2, open(z));
    let was: [number, number] | null = null;
    for (let i = 0; i < sides; i++) {
      const [a, b] = [i * step, (i + 1) * step];
      const mid = (a + b) / 2;
      const [p, q] = !flat && was ? was : [c(z0, r0, a, flat ? mid : a), c(z1, r1, a, flat ? mid : a)];
      const [u, v] = [c(z0, r0, b, flat ? mid : b), c(z1, r1, b, flat ? mid : b)];
      s.i.push(p, u, v, p, v, q);
      was = [u, v];
    }
  }
}

/** Rod `i` with its men, its handle and its stops, its middle at (0, 0, 0). */
function rod(i: number, fine: boolean, men: Shape): Shape {
  const s = new Shape();
  const { men: n, gap, travel } = RODS[i];
  const side = sideOf(i);
  const from = gripFrom(i);
  const inside = (z: number) => (Math.abs(z) < W ? 0.8 : 1);
  const sides = fine ? 14 : 6;
  const both = (rings: [number, number][]): [number, number][] => (side > 0 ? rings : rings.map(([z, r]): [number, number] => [-z, r]).reverse());
  turned(s, both([[-from + 0.004, ROD], [-W, ROD], [W, ROD], [from + 0.004, ROD]]), sides, 'chrome', inside);
  // The handle: turned wood, eight flat sides; a cap on the other end.
  turned(s, both([[from, 0.0085], [from + 0.0025, GRIP.thick * 0.86], [from + 0.007, GRIP.thick], [from + 0.05, GRIP.thick * 1.05], [from + GRIP.long - 0.007, GRIP.thick], [from + GRIP.long - 0.002, GRIP.thick * 0.84], [from + GRIP.long, 0.001]]), fine ? 8 : 6, 'grip', inside, true);
  turned(s, both([[-from - 0.012, 0.001], [-from - 0.0105, 0.0062], [-from - 0.006, 0.0092], [-from + 0.004, 0.0096], [-from + 0.0055, ROD]]), sides, 'black', inside);
  // The rubbers it stops with.
  const last = ((n - 1) / 2) * gap;
  for (const e of [-1, 1]) {
    const [a, b] = n === 1 ? [W - travel - 0.012, W - travel - 0.0005] : [last + 0.0125, last + 0.016];
    const r: [number, number][] = [[a, ROD], [a, 0.0125], [b, 0.0125], [b, ROD]];
    turned(s, e > 0 ? r : r.map(([z, q]): [number, number] => [-z, q]).reverse(), sides, 'black', inside);
  }
  for (let j = 0; j < n; j++) s.take(men, 0, 0, (j - (n - 1) / 2) * gap, RODS[i].side === 1);
  return s;
}

/** How open a spot on the field lies between the four boards round it. */
function openAt(x: number, z: number): number {
  let k = 1;
  for (const d of [L - x, L + x, W - z, W + z]) k *= 0.5 + (0.5 * Math.max(0, d)) / Math.hypot(d, RAIL - FIELD);
  return k / 0.86;
}

/** All that never moves: the field and its lines, the end boards with the goals, where the ball comes in, the bearings, the rods the beads slide on. */
function still(fine: boolean): Shape {
  const s = new Shape();
  type P = readonly [number, number, number];
  const lies = (p: P) => openAt(p[0], p[2]);
  // The field, in bands as it is mown; its corners apart, so their fold is sharp.
  const xs = new Set([-L, L]);
  for (let i = 0; i <= 8; i++) xs.add(Math.max(-L, Math.min(L, -0.68 + i * 0.17)));
  if (fine) for (let i = 1; i < 32; i++) xs.add(-L + (2 * L * i) / 32);
  const X = [...xs].sort((a, b) => a - b), Z = Array.from({ length: (fine ? 16 : 6) + 1 }, (_, i) => -W + (2 * W * i) / (fine ? 16 : 6));
  for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Z.length; j++) {
    const [a, b, c, d] = [X[i], X[i + 1], Z[j], Z[j + 1]];
    if (b - a < 1e-6) continue;
    s.face([[a, FIELD, d], [b, FIELD, d], [b, FIELD, c], [a, FIELD, c]], [0, 1, 0], row(Math.floor(((a + b) / 2 + 0.68) / 0.17 + 8) % 2 ? 'grass2' : 'grass'), lies, 1);
  }
  for (const [ex, ez] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const top = rise(L, W);
    const a: P = [ex * L, FIELD + top, ez * W], b: P = [ex * (L - 0.2), FIELD + 0.0002, ez * W], c: P = [ex * L, FIELD + 0.0002, ez * (W - 0.21)];
    const l = Math.hypot(top / 0.2, top / 0.21, 1);
    const n: [number, number, number] = [(-ex * top) / 0.2 / l, 1 / l, (-ez * top) / 0.21 / l];
    s.face(ex * ez > 0 ? [a, c, b] : [a, b, c], n, row('corner'), (p) => lies(p) * 0.96, 1);
  }
  // Its lines, 5 mm wide.
  const up = FIELD + 0.0004;
  const strip = (x0: number, x1: number, z0: number, z1: number, made: Made = 'line') => {
    const n = fine ? Math.max(1, Math.round(Math.max(x1 - x0, z1 - z0) / 0.06)) : 1;
    for (let i = 0; i < n; i++) {
      const long = x1 - x0 > z1 - z0;
      const [a, b] = long ? [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n] : [x0, x1];
      const [c, d] = long ? [z0, z1] : [z0 + ((z1 - z0) * i) / n, z0 + ((z1 - z0) * (i + 1)) / n];
      s.face([[a, up, d], [b, up, d], [b, up, c], [a, up, c]], [0, 1, 0], row(made), lies, 1);
    }
  };
  const w = 0.0025;
  const ringOn = (x: number, r: number, from: number, to: number, n: number, inner = r - w) => {
    for (let i = 0; i < n; i++) {
      const [a, b] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
      const q = (t: number, k: number): P => [x + Math.cos(t) * k, up, -Math.sin(t) * k];
      s.face([q(a, inner), q(a, r + w), q(b, r + w), q(b, inner)], [0, 1, 0], row('line'), lies, 1);
    }
  };
  strip(-w, w, -W, W);
  ringOn(0, 0.1, 0, 2 * Math.PI, fine ? 48 : 20);
  ringOn(0, 0.007 - w, 0, 2 * Math.PI, 12, 0);
  for (const e of [-1, 1]) {
    const box = (deep: number, wide: number) => {
      const [a, b] = [e * L, e * (L - deep)].sort((p, q) => p - q);
      strip(a, b, wide - w, wide + w);
      strip(a, b, -wide - w, -wide + w);
      strip(e * (L - deep) - w, e * (L - deep) + w, -wide - w, wide + w);
    };
    box(0.172, 0.19);
    box(0.07, 0.125);
    ringOn(e * (L - 0.172), 0.05, e > 0 ? Math.PI / 2 : -Math.PI / 2, e > 0 ? (3 * Math.PI) / 2 : Math.PI / 2, fine ? 18 : 8);
    ringOn(e * (L - 0.118), 0.005 - w, 0, 2 * Math.PI, 10, 0);
  }
  // The end boards, a goal's mouth in each.
  for (const e of [-1, 1]) {
    const n: [number, number, number] = [-e, 0, 0], board = row('board'), dark = row('dark');
    // A face across the table at x: its corners against the clock as the field sees it.
    const wall = (x: number, z0: number, z1: number, y0: number, y1: number, made: number, dir: 1 | -1, open = 0.8) =>
      s.face(e * dir > 0 ? [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]] : [[x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]], [n[0] * dir, 0, 0], made, open);
    const top = RAIL - 0.014, bar = FIELD + MOUTH;
    wall(e * L, GOAL, W + 0.001, FIELD - 0.01, top, board, 1);
    wall(e * L, -W - 0.001, -GOAL, FIELD - 0.01, top, board, 1);
    wall(e * L, -GOAL, GOAL, bar, top, board, 1);
    wall(e * (END - 0.004), -GOAL, GOAL, FIELD - 0.08, bar, dark, 1, 0.12);
    // Its outside, a hair past the long boards' ends, and its top, which the rails leave bare at the corners.
    const past = OUT + 0.0006, high = top + 0.002;
    wall(e * END, -past, past, 0.62, high, board, -1, 0.9);
    const [lo, hi] = [e * L, e * END].sort((p, q) => p - q);
    s.face([[lo, high, past], [hi, high, past], [hi, high, -past], [lo, high, -past]], [0, 1, 0], board, 0.7);
    for (const z of [-1, 1]) {
      const [a, b] = [e * L, e * (END - 0.004)];
      const [p, q]: [number, number] = e * z > 0 ? [a, b] : [b, a];
      s.face([[p, FIELD - 0.08, z * GOAL], [q, FIELD - 0.08, z * GOAL], [q, bar, z * GOAL], [p, bar, z * GOAL]].map((c) => c as unknown as P).reverse(), [0, 0, -z], dark, 0.2); // the mouth's sides
      const [o, i]: [number, number] = e * z > 0 ? [e * 0.692, e * END] : [e * END, e * 0.692];
      s.face([[o, 0.62, z * past], [i, 0.62, z * past], [i, high, z * past], [o, high, z * past]], [0, 0, z], board, 0.9); // the board's ends
    }
    const [a, b] = [e * L, e * (END - 0.004)].sort((p, q) => p - q);
    s.face([[a, bar, -GOAL], [b, bar, -GOAL], [b, bar, GOAL], [a, bar, GOAL]], [0, -1, 0], dark, 0.2);
    // The goal's frame.
    const f = 0.007, t = e * (L - 0.0016);
    const lath = (z0: number, z1: number, y0: number, y1: number) => {
      wall(t, z0, z1, y0, y1, row('post'), 1, 0.85);
      s.face([[Math.min(t, e * L), y1, z1], [Math.max(t, e * L), y1, z1], [Math.max(t, e * L), y1, z0], [Math.min(t, e * L), y1, z0]], [0, 1, 0], row('post'), 0.85);
      for (const [z, q] of [[z0, -1], [z1, 1]] as const) {
        const [c, d]: [number, number] = [Math.min(t, e * L), Math.max(t, e * L)];
        s.face(q > 0 ? [[c, y0, z], [d, y0, z], [d, y1, z], [c, y1, z]] : [[d, y0, z], [c, y0, z], [c, y1, z], [d, y1, z]], [0, 0, q], row('post'), 0.85);
      }
    };
    lath(-GOAL - f, -GOAL, FIELD, bar + f);
    lath(GOAL, GOAL + f, FIELD, bar + f);
    lath(-GOAL, GOAL, bar, bar + f);
  }
  // The hole on each side the ball comes out of.
  for (const e of [-1, 1]) {
    const y = FIELD + R + 0.003, n = fine ? 24 : 10;
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * 2 * Math.PI, ((i + 1) / n) * 2 * Math.PI];
      const q = (t: number, r: number, off: number): P => [Math.cos(t) * r, y + Math.sin(t) * r, e * (W - off)];
      const order = <T>(l: T[]): T[] => (e < 0 ? l : l.reverse());
      s.face(order([q(a, 0.0185, 0.0008), q(b, 0.0185, 0.0008), q(b, 0.0001, 0.0008), q(a, 0.0001, 0.0008)]), [0, 0, -e], row('dark'), 0.15);
      s.face(order([q(a, 0.0225, 0.0016), q(b, 0.0225, 0.0016), q(b, 0.0185, 0.0016), q(a, 0.0185, 0.0016)]), [0, 0, -e], row('chrome'), 0.8);
    }
  }
  // A bearing round each rod, on both boards.
  RODS.forEach(({ x }) => {
    for (const e of [-1, 1]) {
      const b = new Shape();
      const r: [number, number][] = [[OUT - 0.001, 0.0165], [OUT + 0.004, 0.0165], [OUT + 0.006, 0.0145], [OUT + 0.0065, ROD]];
      turned(b, e > 0 ? r : r.map(([z, q]): [number, number] => [-z, q]).reverse(), fine ? 16 : 6, 'black', () => 0.95);
      const q: [number, number][] = [[W + 0.001, 0.0135], [W - 0.0025, 0.0135], [W - 0.003, ROD]];
      if (fine) turned(b, e > 0 ? q.map(([z, k]): [number, number] => [z, k]).reverse() : q.map(([z, k]): [number, number] => [-z, k]), 16, 'black', () => 0.75);
      s.take(b, x, RODS_AT, 0);
    }
  });
  // What the beads slide on, on each long rail.
  for (const e of [-1, 1]) {
    const b = new Shape();
    turned(b, [[-BEADS.half, 0.0019], [BEADS.half, 0.0019]], fine ? 8 : 4, 'chrome', () => 1);
    for (const z of [-BEADS.half, BEADS.half]) turned(b, [[z - 0.004, 0.0005], [z - 0.004, 0.005], [z + 0.004, 0.005], [z + 0.004, 0.0005]], fine ? 10 : 5, 'black', () => 1);
    s.take(b.along(), 0, BEADS.y, e * BEADS.z);
    for (const x of [-BEADS.half, BEADS.half]) {
      const h = 0.004;
      const [y0, y1] = [RAIL - 0.001, BEADS.y];
      const c = (a: number, d: number): [number, number] => [x + a * h, e * BEADS.z + d * h];
      for (const [p, q, n] of [[[-1, 1], [1, 1], [0, 0, 1]], [[1, 1], [1, -1], [1, 0, 0]], [[1, -1], [-1, -1], [0, 0, -1]], [[-1, -1], [-1, 1], [-1, 0, 0]]] as const) {
        const [a, d] = [c(p[0], p[1]), c(q[0], q[1])];
        s.face([[a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [a[0], y1, a[1]]], n, row('black'), 1);
      }
    }
  }
  return s;
}

/** The beads: half the rod they slide on, its height and distance from the middle, half a bead's length, its radius. */
const BEADS = { half: 0.092, y: RAIL + 0.0135, z: 0.36, long: 0.0072, r: 0.0088 };
/** Where bead `k` of 5 is: at the left end, or slid over to the right one (as its player sees it). */
const beadAt = (k: number, over: boolean): number => (over ? 1 : -1) * (BEADS.half - 0.006 - BEADS.long - (over ? k : GOALS - 1 - k) * BEADS.long * 2.06);

/** A ball with a football's twelve dark patches: ways out from its middle, what each is made of, its triangles. Turned by hand, so its light stays while they go round. */
function ballShape(split: number): { dirs: Float32Array; made: number[]; index: number[] } {
  const t = (1 + Math.sqrt(5)) / 2;
  const five: THREE.Vector3[] = [];
  for (const a of [-1, 1]) for (const b of [-t, t]) five.push(new THREE.Vector3(a, b, 0), new THREE.Vector3(0, a, b), new THREE.Vector3(b, 0, a));
  five.forEach((v) => v.normalize());
  const next = (a: number, b: number) => a !== b && five[a].dot(five[b]) > 0.4;
  const dirs: number[] = [], made: number[] = [], index: number[] = [];
  const had = new Map<string, number>();
  const corner = (v: THREE.Vector3, m: number): number => {
    const d = v.clone().normalize();
    const id = `${m} ${d.x.toFixed(4)} ${d.y.toFixed(4)} ${d.z.toFixed(4)}`;
    if (!had.has(id)) {
      had.set(id, made.push(m) - 1);
      dirs.push(d.x, d.y, d.z);
    }
    return had.get(id)!;
  };
  const lay = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, m: number, n: number): void => {
    if (!n) return void index.push(corner(a, m), corner(b, m), corner(c, m));
    const [x, y, z] = [a.clone().add(b), b.clone().add(c), c.clone().add(a)].map((v) => v.multiplyScalar(0.5));
    for (const [p, q, r] of [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]) lay(p, q, r, m, n - 1);
  };
  /** A patch round `mid`: its corners in turn, against the clock from outside. */
  const patch = (mid: THREE.Vector3, rim: THREE.Vector3[], m: Made): void => {
    const u = rim[0].clone().sub(mid).normalize(), v = mid.clone().normalize().cross(u);
    const by = (p: THREE.Vector3) => Math.atan2(p.clone().sub(mid).dot(v), p.clone().sub(mid).dot(u));
    rim.sort((a, b) => by(a) - by(b)).forEach((p, i) => lay(mid, p, rim[(i + 1) % rim.length], row(m), split));
  };
  const third = (a: number, b: number) => five[a].clone().lerp(five[b], 1 / 3);
  for (let a = 0; a < 12; a++) {
    const rim = five.flatMap((_, b) => (next(a, b) ? [third(a, b)] : []));
    patch(rim.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / rim.length), rim, 'patch');
    for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) {
      if (!next(a, b) || !next(b, c) || !next(a, c)) continue;
      patch(five[a].clone().add(five[b]).add(five[c]).multiplyScalar(1 / 3), [third(a, b), third(b, a), third(b, c), third(c, b), third(c, a), third(a, c)], 'ball');
    }
  }
  return { dirs: new Float32Array(dirs), made, index };
}

// ---- On the graphics chip ----------------------------------------------------------------------------------------------

type Uniforms = Record<string, { value: unknown }>;
/** What the café's material is fed with. */
function fed(m: THREE.Material): Uniforms | null {
  const s = { uniforms: {} as Uniforms, vertexShader: '', fragmentShader: '' };
  try {
    m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  } catch {
    return null;
  }
  return s.uniforms.spPalette ? s.uniforms : null;
}

/** Our colours, laid out as the café has its own. */
function palette(own: THREE.DataTexture): THREE.DataTexture {
  const from = own.image.data as Uint8Array;
  const c = new THREE.Color();
  const bytes = (hex: string) => {
    c.set(hex).convertLinearToSRGB();
    return [c.r, c.g, c.b].map((v) => Math.round(v * 255));
  };
  const kinds: Record<string, number> = {};
  for (const [kind, hex] of Object.entries(TELLS)) {
    const [r, g, b] = bytes(hex);
    for (let i = 0; i < 256 && kinds[kind] === undefined; i++) if (from[4 * i] === r && from[4 * i + 1] === g && from[4 * i + 2] === b) kinds[kind] = from[4 * i + 3];
  }
  const to = new Uint8Array(256 * 2 * 4);
  ROWS.forEach((m, i) => {
    const [hex, kind, rough, metal] = MADE[m];
    to.set([...bytes(hex), kinds[kind] ?? kinds.paint ?? 0], i * 4);
    to.set([Math.round(rough * 255), Math.round(metal * 255), 0, 255], (256 + i) * 4);
  });
  const t = new THREE.DataTexture(to, 256, 2);
  t.needsUpdate = true;
  return t;
}

/** A soft round shade, for under the men and the ball. */
function shade(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [k, a] of [[0, 1], [0.3, 0.86], [0.55, 0.48], [0.78, 0.15], [1, 0]]) q.addColorStop(k, `rgba(0,0,0,${a})`);
  g.fillStyle = q;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** What is to be seen of a table now. */
export interface Seen {
  w: KickerTable;
  /** The ball: where, how high its middle is over the field, whether it is there, how it is turned */
  x: number;
  y: number;
  h: number;
  ball: boolean;
  q: THREE.Quaternion;
  /** The beads: how far each side's have gone over, by bead (0 to 1) */
  beads: readonly [readonly number[], readonly number[]];
}

/** The things over the café's table, once its material is known. Made a part at a time (`more`), so that no frame waits for all of them. */
export class KickerLook {
  readonly root = new THREE.Group();
  readonly rods: THREE.Mesh[] = [];
  private readonly parts: THREE.Mesh[] = [];
  private ball!: THREE.Mesh;
  private shades!: THREE.Mesh;
  private beads!: THREE.Mesh;
  private dirs!: Float32Array;
  private light!: Light;
  private readonly palette: THREE.DataTexture;
  private readonly material: THREE.Material;
  private readonly grain: number;
  private bead!: Shape;
  private readonly todo: (() => void)[];
  private readonly was: number[] = [];
  private turned = new THREE.Quaternion(9, 9, 9, 9);
  private seenAt = 9;

  /** `from`: the café's mesh its own table is part of; `to`: from it to the table's plan. Null when it is no such mesh. */
  static on(from: THREE.Mesh, to: THREE.Matrix4): KickerLook | null {
    const u = fed(from.material as THREE.Material);
    return u && from.geometry.attributes.lit && from.geometry.attributes.more ? new KickerLook(from, to, u) : null;
  }

  private constructor(from: THREE.Mesh, to: THREE.Matrix4, u: Uniforms) {
    const own = from.material as THREE.Material;
    const fine = !(own as THREE.MeshBasicMaterial).isMeshBasicMaterial;
    this.palette = palette(u.spPalette.value as THREE.DataTexture);
    this.grain = (u.spGrain.value as number) || 0.001;
    const m = this.material = own.clone();
    const mine = { value: this.palette };
    m.onBeforeCompile = (s, r) => {
      own.onBeforeCompile(s, r);
      s.uniforms.spPalette = mine;
    };
    m.customProgramCacheKey = () => own.customProgramCacheKey(); // the café's own program: only its colours are ours
    const add = (g: THREE.BufferGeometry, cast = true): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = fine && cast;
      mesh.receiveShadow = fine;
      mesh.userData.ignoreRay = true;
      this.root.add(mesh);
      this.parts.push(mesh);
      return mesh;
    };
    const men: Shape[] = [];
    this.todo = [
      () => (this.light = new Light(from.geometry, to)),
      () => add(this.lit(still(fine))),
      () => men.push(man(true, fine, false), man(false, fine, true)),
      ...RODS.map((r, i) => () => {
        const mesh = add(this.lit(rod(i, fine, men[r.side]), r.x));
        mesh.position.set(r.x, RODS_AT, 0);
        this.rods.push(mesh);
      }),
      () => this.scores(fine, add),
      () => this.balls(fine, add),
      () => this.soften(),
    ];
  }

  /** The next part, made; false when all are there. */
  more(): boolean {
    this.todo.shift()?.();
    return this.todo.length > 0;
  }

  /** The beads, moved by hand when a goal is counted. */
  private scores(fine: boolean, add: (g: THREE.BufferGeometry, cast?: boolean) => THREE.Mesh): void {
    const bead = (made: Made): Shape => {
      const b = new Shape();
      turned(b, [[-BEADS.long, 0.0025], [-BEADS.long * 0.86, BEADS.r * 0.72], [-BEADS.long * 0.4, BEADS.r], [BEADS.long * 0.4, BEADS.r], [BEADS.long * 0.86, BEADS.r * 0.72], [BEADS.long, 0.0025]], fine ? 14 : 7, made, () => 1);
      return b.along();
    };
    this.bead = bead('redBead');
    const all = new Shape();
    for (const side of [0, 1]) for (let k = 0; k < GOALS; k++) all.take(side ? bead('blueBead') : this.bead, 0, BEADS.y, (side ? -1 : 1) * BEADS.z);
    this.beads = add(this.lit(all), false);
  }

  private balls(fine: boolean, add: (g: THREE.BufferGeometry) => THREE.Mesh): void {
    const { dirs, made, index } = ballShape(fine ? 2 : 1);
    this.dirs = dirs;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dirs.length), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(dirs.length), 3));
    g.setAttribute('grain', new THREE.BufferAttribute(new Uint16Array(made.length * 2).fill(Math.round(0.1 / this.grain)), 2));
    g.setAttribute('lit', new THREE.BufferAttribute(new Uint8Array(made.length * 4), 4, true));
    g.setAttribute('more', new THREE.BufferAttribute(Uint8Array.from({ length: made.length * 4 }, (_, i) => [0, 0, made[i >> 2], this.light.room][i & 3]), 4));
    g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R);
    this.ball = add(g);
  }

  /** Under the men and the ball it is darker: a soft patch each, in one mesh. */
  private soften(): void {
    const n = RODS.reduce((k, r) => k + r.men, 0) + 1;
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3));
    q.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: n * 8 }, (_, i) => [0, 0, 1, 0, 1, 1, 0, 1][i % 8]), 2));
    q.setIndex(Array.from({ length: n * 6 }, (_, i) => Math.floor(i / 6) * 4 + [0, 2, 1, 0, 3, 2][i % 6]));
    q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, FIELD, 0), 1);
    this.shades = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ map: shade(), transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.shades.renderOrder = 1;
    this.shades.userData.ignoreRay = true;
    this.root.add(this.shades);
  }

  /** A shape with its light: `x`: where along the table its own 0 is. */
  private lit(s: Shape, x = 0): THREE.BufferGeometry {
    const n = s.c.length;
    const g = new THREE.BufferGeometry();
    const normal = new Int8Array(n * 4), grain = new Uint16Array(n * 2), lit = new Uint8Array(n * 4), more = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [s.n[3 * i], s.n[3 * i + 1], s.n[3 * i + 2]];
      normal.set([Math.round(a * 127), Math.round(b * 127), Math.round(c * 127)], 4 * i);
      grain.set([Math.max(0, Math.round(s.g[2 * i] / this.grain)), Math.max(0, Math.round(s.g[2 * i + 1] / this.grain))], 2 * i);
      if (s.flat[i]) this.light.ground(s.o[i], lit, more, 4 * i);
      else this.light.lay(s.p[3 * i] + x, a, b, c, s.o[i], lit, more, 4 * i);
      more[4 * i + 2] = s.c[i];
      more[4 * i + 3] = this.light.room;
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    g.setAttribute('grain', new THREE.BufferAttribute(grain, 2));
    g.setAttribute('lit', new THREE.BufferAttribute(lit, 4, true));
    g.setAttribute('more', new THREE.BufferAttribute(more, 4));
    g.setIndex(s.i);
    g.computeBoundingSphere();
    return g;
  }

  /** As the table stands now. */
  show(s: Seen): void {
    const { w } = s;
    this.rods.forEach((r, i) => {
      r.position.z = w.s[i];
      // More: feet towards +x.
      r.rotation.z = w.a[i];
    });
    // The shades, each under its foot: smaller the higher he holds it.
    const p = this.shades.geometry.attributes.position as THREE.BufferAttribute;
    let k = 0;
    const patch = (x: number, z: number, a: number, b: number) => {
      const y = FIELD + 0.0009 + rise(x, z);
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.setXYZ(k++, x + i * a, y, z + j * b);
    };
    RODS.forEach((r, i) => {
      const [up, off] = [Math.cos(w.a[i]), Math.sin(w.a[i])];
      const size = 0.45 + 0.55 * Math.max(0, up);
      for (let j = 0; j < r.men; j++) patch(r.x + off * LEG * 0.8, w.s[i] + (j - (r.men - 1) / 2) * r.gap, 0.021 * size + 0.006 * Math.abs(off), 0.024 * size);
    });
    const on = s.ball && s.h > 0;
    patch(s.x, s.y, on ? R * 1.25 : 0, on ? R * 1.25 : 0);
    p.needsUpdate = true;
    this.ball.visible = s.ball;
    if (s.ball) {
      this.ball.position.set(s.x, FIELD + s.h, s.y);
      if (Math.abs(this.turned.dot(s.q)) < 0.99999 || Math.abs(this.seenAt - s.x) > 0.05) this.roll(s);
    }
    s.beads.forEach((side, i) => side.forEach((v, j) => {
      const n = i * GOALS + j;
      if (this.was[n] === v) return;
      this.was[n] = v;
      const to = (i ? -1 : 1) * (beadAt(j, false) * (1 - v) + beadAt(j, true) * v);
      const q = this.beads.geometry.attributes.position as THREE.BufferAttribute;
      const c = this.bead.c.length;
      for (let e = 0; e < c; e++) q.setX(n * c + e, this.bead.p[3 * e] + to);
      q.needsUpdate = true;
    }));
  }

  /** The ball turned: its patches go round, its light stays. */
  private roll(s: Seen): void {
    this.turned.copy(s.q);
    this.seenAt = s.x;
    const { position, normal, lit, more } = this.ball.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const [p, n] = [position.array as Float32Array, normal.array as Float32Array];
    const e = _m.makeRotationFromQuaternion(s.q).elements, d = this.dirs;
    for (let i = 0; i < d.length; i += 3) {
      const x = e[0] * d[i] + e[4] * d[i + 1] + e[8] * d[i + 2], y = e[1] * d[i] + e[5] * d[i + 1] + e[9] * d[i + 2], z = e[2] * d[i] + e[6] * d[i + 1] + e[10] * d[i + 2];
      n[i] = x;
      n[i + 1] = y;
      n[i + 2] = z;
      p[i] = x * R;
      p[i + 1] = y * R;
      p[i + 2] = z * R;
      this.light.lay(s.x, x, y, z, 0.8 + 0.2 * y, lit.array as Uint8Array, more.array as Uint8Array, (i / 3) * 4);
    }
    position.needsUpdate = normal.needsUpdate = lit.needsUpdate = more.needsUpdate = true;
  }

  dispose(): void {
    this.todo.length = 0;
    for (const m of this.parts) m.geometry.dispose();
    this.material.dispose();
    this.palette.dispose();
    this.shades?.geometry.dispose();
    const m = this.shades?.material as THREE.MeshBasicMaterial | undefined;
    m?.map?.dispose();
    m?.dispose();
    this.root.removeFromParent();
  }
}

const _m = new THREE.Matrix4();

/** Whether a triangle with these corners is of what makes room for ours: the café's own rods, men, ball, field, end boards and beads. */
export function inKicker(c: readonly THREE.Vector3[]): boolean {
  const all = (f: (p: THREE.Vector3) => boolean) => f(c[0]) && f(c[1]) && f(c[2]);
  if (!all((p) => Math.abs(p.x) < 0.73 && Math.abs(p.z) < 0.56 && p.y > 0.6 && p.y < 0.96)) return false;
  return all((p) => Math.abs(p.x) < L && Math.abs(p.z) < W - 0.0005 && p.y > FIELD - 0.0005) // between the boards
    || all((p) => Math.abs(p.y - RODS_AT) < 0.021) // rods and handles
    || all((p) => Math.abs(p.y - FIELD) < 0.0006) // the field itself
    || all((p) => Math.abs(Math.abs(p.x) - 0.7) < 0.0166 && Math.abs(p.z) < 0.3615 && p.y < 0.902) // the end boards
    || all((p) => p.y > 0.922 && Math.abs(p.x) < 0.2); // the beads
}
