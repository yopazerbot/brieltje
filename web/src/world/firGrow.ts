import { FIR_H, firRadius, limbAt, mipmaps, paintSpray, seeded, type Levels, type Limb } from './firShoot';

/**
 * The big Christmas tree from close by (world/firFine.ts), grown beside the game (firWorker.ts): on the very branches of
 * world/firTree.ts, so the lights and the baubles hang where they hung, but each branch built up as a fir's is: a limb, and
 * left and right of it boughs of sprays that droop to their tips, each spray a small folded card with a picture where you
 * can see through between the twigs. Dark at the trunk, lighter outwards, this year's growth the lightest; round each of
 * the lights the needles are lit by it at night. No three.js in here.
 */

/** Where a picture is on the sheet: u, v of its corner, and its size; and how long and wide it is on the tree (m). */
interface Tile { u: number; v: number; w: number; h: number; long: number; wide: number }
export const SHEET = 2048;
const IN = 3 / SHEET; // clear of the next picture in the smaller copies
const tile = (x: number, y: number, w: number, h: number, long: number, wide: number): Tile => ({ u: x + IN, v: y + IN / 3, w: w - 2 * IN, h: h - IN, long, wide });
/** Three full sprays, a slim one, a single twig; and a strip of bark. */
export const TILES = {
  full: [tile(0, 0, 0.5, 0.5, 0.3, 0.3), tile(0.5, 0, 0.5, 0.5, 0.3, 0.3), tile(0, 0.5, 0.5, 0.5, 0.32, 0.32)],
  slim: tile(0.5, 0.5, 0.25, 0.5, 0.28, 0.14),
  twig: tile(0.75, 0.5, 0.125, 0.5, 0.26, 0.065),
  bark: tile(0.875, 0.5, 0.125, 0.5, 0.5, 0.125),
};

/** The sheet's pictures, painted on `c` (SHEET square). */
export function paintSheet(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void {
  const half = SHEET / 2;
  paintSpray(c, 0, 0, half, half, half / 0.3, seeded(2412), { gap: 0.05, needle: 0.0185, fan: 1 });
  paintSpray(c, half, 0, half, half, half / 0.3, seeded(901), { gap: 0.056, needle: 0.02, fan: 1.04 });
  paintSpray(c, 0, half, half, half, half / 0.32, seeded(77), { gap: 0.063, needle: 0.0195, fan: 0.95 });
  paintSpray(c, half, half, half / 2, half, half / 0.28, seeded(5), { gap: 0.05, needle: 0.0175, fan: 0.42 });
  paintSpray(c, half * 1.5, half, half / 4, half, half / 0.26, seeded(41), { gap: 9, needle: 0.0205, fan: 0 });
  // Bark: a grey-brown with scales and streaks along it.
  const rand = seeded(8), x0 = half * 1.75;
  c.fillStyle = 'rgb(98, 82, 66)';
  c.fillRect(x0, half, half / 4, half);
  for (let i = 0; i < 1400; i++) {
    const k = rand(), v = 60 + 70 * rand();
    c.fillStyle = `rgba(${v + 14}, ${v}, ${v - 14}, 0.5)`;
    c.fillRect(x0 + rand() * (half / 4), half + rand() * half, 2 + 5 * k, 8 + 44 * rand());
  }
}

/** The light round a bulb, from its middle (m): how near it stops growing, and how far it still tells. */
const BULB = { a2: 0.005, far: 0.95, k: 0.011 };

export interface Grown {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  color: Float32Array;
  /** How much of the lights reaches it at night */
  lamp: Float32Array;
  index: Uint32Array | Uint16Array;
  levels: Levels;
}
/**
 * What the tree is grown from: its branches, its lights (x, y, z each; the first `strung` of them on one string, in
 * order) and its baubles (x, y, z and radius each), in its own frame.
 */
export interface Seedling {
  limbs: Limb[];
  bulbs: Float32Array;
  strung: number;
  baubles: Float32Array;
}

type V = [number, number, number];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a: V, b: V, k: number): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function growCrown({ limbs, bulbs, strung, baubles }: Seedling, seed = 1925): Omit<Grown, 'levels'> {
  const rand = seeded(seed);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  /** How light it is there: dark at the trunk, full at the crown's outside. */
  const depth = (p: V) => 0.2 + 0.8 * smooth(0.22, 0.98, Math.hypot(p[0], p[2]) / (firRadius(p[1]) || 0.08));
  /**
   * A spray from `at` along `d`, its face `up` (both unit), `long` m; `lift`: how far its two halves fold up (m at the edge,
   * down below 0), `sag`: how far its tip hangs (m), `out`: how much of its light's way is up, `shade`: of its own.
   */
  const spray = (at: V, d: V, up: V, t: Tile, long: number, lift: number, sag: number, out: number, shade: number, fresh = 1, rows = 2) => {
    const side = unit(cross(d, up)), face = cross(side, d), wide = (long / t.long) * t.wide;
    const flip = rand() < 0.5, first = pos.length / 3;
    const [r, g, b] = [0.93 + rand() * 0.12, 0.95 + rand() * 0.1, 0.9 + rand() * 0.12];
    for (let i = 0; i <= rows; i++) for (let j = -1; j <= 1; j++) {
      const f = i / rows, drop = -sag * f * f + lift * Math.abs(j);
      const p: V = [0, 1, 2].map((k) => at[k] + d[k] * long * f + side[k] * j * wide * 0.5 + face[k] * drop) as V;
      pos.push(...p);
      const far = Math.hypot(p[0], p[2]) || 1;
      const n = unit([(p[0] / far) * 0.62 + face[0] * 0.5 + side[0] * j * lift * -6, out + 0.2 * (p[1] / FIR_H) + face[1] * 0.5, (p[2] / far) * 0.62 + face[2] * 0.5 + side[2] * j * lift * -6]);
      nor.push(...n);
      uv.push(t.u + t.w * (0.5 + (flip ? -0.5 : 0.5) * j), t.v + t.h * f);
      const l = depth(p) * shade * (0.86 + 0.14 * f) * (1 + (fresh - 1) * f);
      col.push(r * l * (1 + (fresh - 1) * f * 0.35), g * l, b * l);
    }
    for (let i = 0; i < rows; i++) for (const j of [0, 1]) {
      const a = first + i * 3 + j;
      idx.push(a, a + 1, a + 4, a, a + 4, a + 3);
    }
  };
  const full = () => TILES.full[Math.floor(rand() * 3)];
  /** `up` leaning out of the plumb by `roll` round `d`. */
  const face = (d: V, roll: number): V => {
    const side = unit(cross(d, [0, 1, 0])), up = cross(side, d);
    return unit(mix([up[0] * Math.cos(roll), up[1] * Math.cos(roll), up[2] * Math.cos(roll)], side, Math.sin(roll)));
  };
  /** A bough: sprays one after another along `d`, more and more hanging, the last one at its end. */
  const bough = (at: V, d: V, long: number, roll: number, sag: number, shade: number) => {
    const n = Math.max(1, Math.round((long - 0.12) / 0.165));
    let p: V = [...at], way: V = [...d];
    for (let i = 0; i < n; i++) {
      const last = i === n - 1, l = last ? Math.min(0.32, Math.max(0.17, long - i * 0.165)) : 0.27 + rand() * 0.05;
      spray(p, way, face(way, roll + (rand() - 0.5) * 0.45), last && l < 0.22 && rand() < 0.4 ? TILES.slim : full(), l, -0.012 - rand() * 0.02, 0.018 + sag * 0.09 * (0.5 + rand()), 0.34, shade * (0.9 + rand() * 0.16), last ? 1.16 : 1);
      p = mix(p, way, 0.165);
      way = unit([way[0], way[1] - sag * 0.13, way[2]]);
    }
  };
  const bark = (from: V, to: V, r0: number, r1: number, sides: number, tint: V) => {
    const d = unit([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
    const side = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, d);
    const first = pos.length / 3, t = TILES.bark, long = Math.min(1, Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / t.long);
    for (const [q, r, f] of [[from, r0, 0], [to, r1, long]] as const) for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, n: V = [0, 1, 2].map((i) => side[i] * Math.cos(a) + up[i] * Math.sin(a)) as V;
      const p: V = mix([...q], n, r);
      pos.push(...p);
      nor.push(...n);
      uv.push(t.u + t.w * (k / sides), t.v + t.h * f);
      const l = tint[0] > 2 ? 1 : 0.35 + 0.65 * depth(p);
      col.push(tint[0] * l, tint[1] * l, tint[2] * l);
    }
    for (let k = 0; k < sides; k++) {
      const a = first + k, b = a + sides + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  };

  for (const l of limbs) {
    const [c, s] = [Math.cos(l.a), Math.sin(l.a)], high = l.y / FIR_H;
    const on = (t: number): V => {
      const [out, up] = limbAt(l, t);
      return [c * out, up, s * out];
    };
    const slope = l.rise / l.reach;
    // The limb itself, under its needles, bare near the trunk.
    if (l.reach > 0.3) {
      const parts = l.small ? 1 : 3, r = 0.005 + 0.006 * l.reach, low = (t: number): V => mix(on(t), [0, 1, 0], -0.014 - 0.012 * l.reach);
      for (let i = 0; i < parts; i++) bark(low((i / parts) * 0.72), low(((i + 1) / parts) * 0.72), r * (1 - (0.7 * i) / parts), r * (1 - (0.7 * (i + 1)) / parts), l.small ? 3 : 4, [0.62, 0.6, 0.58]);
    }
    const heavy = (1 - high) * (l.small ? 0.8 : 1);
    // Boughs left and right, longest a third of the way out.
    const n = Math.max(1, Math.round((l.reach * 0.78) / (l.small ? 0.2 : 0.165)));
    for (let i = 0; i < n; i++) for (const k of [-1, 1]) {
      const t = 0.17 + 0.75 * ((i + (k > 0 ? 0.5 : 0) + (rand() - 0.5) * 0.3) / n);
      const long = Math.min(0.66, l.reach * 0.43 * Math.pow(1 - t, 0.62) * (t < 0.34 ? 0.5 + 1.5 * t : 1) + 0.1) * (0.84 + rand() * 0.3);
      const turn = l.a + k * (0.98 - 0.3 * t + (rand() - 0.5) * 0.24);
      const droop = 0.12 + (0.2 + 0.3 * rand()) * heavy;
      bough(on(t), unit([Math.cos(turn), slope * 0.55 - droop, Math.sin(turn)]), long, k * (0.12 + 0.3 * rand()), 0.35 + 0.65 * heavy, l.small ? 0.84 : 0.96);
    }
    // Along the limb, over it, and at its tip.
    const over = Math.max(1, Math.round((l.reach * 0.7) / 0.21));
    for (let i = 0; i < over; i++) {
      const t = Math.max(0.12, 1 - (0.29 + i * 0.21) / l.reach), a = on(t), b = on(Math.min(1, t + 0.25 / l.reach));
      const way = unit([b[0] - a[0], b[1] - a[1] - (i ? 0 : 0.03), b[2] - a[2]]);
      spray(a, way, face(way, (rand() - 0.5) * 0.5), full(), i ? 0.29 : 0.31, -0.012, i ? 0.012 : 0.03 * heavy + 0.01, 0.42, i ? 0.95 : 1.02, i ? 1 : 1.2);
    }
    // Under the outer half of the lower limbs: twigs that hang.
    if (!l.small && l.reach > 0.5) for (let i = 0; i < Math.round(l.reach * 2.6); i++) {
      const t = 0.36 + 0.56 * rand(), turn = l.a + (rand() - 0.5) * 1.5;
      const way = unit([Math.cos(turn), -(0.55 + rand() * 0.75), Math.sin(turn)]);
      spray(on(t), way, face(way, (rand() - 0.5) * 0.8), rand() < 0.35 ? TILES.slim : full(), 0.2 + rand() * 0.1, 0.012, -0.012, -0.3, 0.62 + 0.14 * rand(), 1.05);
    }
  }
  // The leading shoot: twigs round the trunk's tip, under the topper, and a short whorl below it.
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, y = FIR_H - 0.72 + (i / 12) * 0.5, tilt = 0.9 - 0.62 * (i / 12);
    const way = unit([Math.cos(a) * tilt, 1 - tilt * 0.55, Math.sin(a) * tilt]);
    spray([Math.cos(a) * 0.012, y, Math.sin(a) * 0.012], way, face(way, 0), i % 3 ? TILES.slim : TILES.twig, 0.27, 0.006, 0, 0.5, 1.05, 1.15);
  }
  bark([0, FIR_H - 1.1, 0], [0, FIR_H + 0.02, 0], 0.02, 0.008, 5, [0.9, 0.95, 0.8]);
  // Dark inside, whatever way you look through it: a rough core round the trunk, in sprays that lie round it.
  for (let y = 0.95; y < FIR_H - 1.2; y += 0.17) for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2, r = firRadius(y) * (0.24 + 0.24 * rand());
    const way = unit([-Math.sin(a), -0.2 - 0.3 * rand(), Math.cos(a)]);
    const at: V = [Math.cos(a) * r - way[0] * 0.18, y, Math.sin(a) * r - way[2] * 0.18];
    spray(at, way, unit([Math.cos(a), 0.4, Math.sin(a)]), full(), 0.36, 0, 0, 0, 0.75, 1, 1);
  }
  // Cut boughs laid in the box over the soil.
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4 + rand() * 0.5, r = 0.1 + 0.5 * Math.sqrt(rand());
    const way = unit([Math.cos(a), -0.04 - 0.1 * rand(), Math.sin(a)]);
    spray([Math.cos(a) * r, 0.585 + 0.05 * rand(), Math.sin(a) * r], way, face(way, (rand() - 0.5) * 0.5), full(), 0.3, -0.015, 0.05, 0.5, 2.6 * (0.8 + 0.3 * rand()));
  }
  // Each bauble's cap, and the thread it hangs by from its twig.
  for (let i = 0; i < baubles.length; i += 4) {
    const [x, y, z, r] = baubles.subarray(i, i + 4);
    bark([x, y + r * 0.97, z], [x, y + r * 1.16, z], r * 0.2, r * 0.17, 6, [6, 4.6, 1.9]);
    bark([x, y + r * 1.1, z], [x * 1.004, y + r + 0.075, z * 1.004], 0.0012, 0.0012, 3, [5, 3.9, 1.7]);
  }

  // The cable their lights are on, from one to the next along the string (the first `strung` of them).
  for (let i = 0; i + 5 < strung * 3; i += 3) {
    const [a, b] = [i, i + 3].map((k) => [bulbs[k], bulbs[k + 1] + 0.012, bulbs[k + 2]] as V);
    bark(a, b, 0.0022, 0.0022, 3, [0.16, 0.3, 0.2]);
  }

  // The lights' own light on the needles round them.
  const cells = new Map<string, number[]>(), size = BULB.far;
  const cell = (x: number, y: number, z: number) => `${Math.floor(x / size)},${Math.floor(y / size)},${Math.floor(z / size)}`;
  for (let i = 0; i < bulbs.length; i += 3) {
    const key = cell(bulbs[i], bulbs[i + 1], bulbs[i + 2]);
    (cells.get(key) ?? cells.set(key, []).get(key)!).push(i);
  }
  const count = pos.length / 3, lamp = new Float32Array(count), near: number[] = [];
  let was = '';
  for (let v = 0; v < count; v++) {
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], key = cell(x, y, z);
    if (key !== was) {
      was = key;
      near.length = 0;
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) for (const dz of [-1, 0, 1]) near.push(...(cells.get(cell(x + dx * size, y + dy * size, z + dz * size)) ?? []));
    }
    let sum = 0;
    for (const i of near) {
      const d: V = [bulbs[i] - x, bulbs[i + 1] - y, bulbs[i + 2] - z], d2 = dot(d, d);
      if (d2 < size * size) sum += (BULB.k / (d2 + BULB.a2)) * (1 - d2 / (size * size)) ** 2;
    }
    lamp[v] = Math.min(1.8, sum);
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), uv: new Float32Array(uv), color: new Float32Array(col), lamp, index: count > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

/** All of it: the crown and its sheet of pictures, painted on `c` (SHEET square). */
export function grow(from: Seedling, c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, cut: number): Grown {
  paintSheet(c);
  return { ...growCrown(from), levels: mipmaps(c.getImageData(0, 0, SHEET, SHEET), cut) };
}
