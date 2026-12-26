/**
 * Where wheels and feet go when snow lies: the cars' own ways (data/roads.json, the traffic drives them), the other streets
 * down their middle and the footpaths, drawn into the ground's shading (world/snowTracks.ts), and the steps of whoever walked
 * the villagers' ways before you came (world/snowPrints.ts). Plain numbers, no three.js, so a test can read them.
 */

type P = [number, number];

/** Metres from the middle of a car's way to its wheels' (the track of a family car). */
const WHEEL = 0.77;
/** Half the width of what a wheel leaves bare (metres). */
const RUT = 0.3;
/** How bare: the traffic's ways, a quiet street (0 to 1). */
const DRIVEN = 1;
const QUIET = 0.62;
/** A street with a way of the traffic this near (metres) is driven there already. */
const NEAR = 5;
/** Room a wheel's line keeps from the paving's edge (metres): nearer, it ended there in a hard line, for only the paving shows it. */
const ROOM = 0.08;
/** Half the width of what feet tread down on a path, and how bare. */
const FEET = 0.38;
const WALKED = 0.42;

/** A line to lay: its points, how far to its left (metres), half its width and how bare it is. */
export interface Line {
  p: P[];
  side: number;
  half: number;
  bare: number;
}

/**
 * A street as it is drawn (world/roadDetail.ts): its stations (x, z), the carriageway's width to either side of each (first the
 * side of (-dz, dx), where it runs along (dx, dz)), what is paved beside that, and whether only feet go there.
 */
export interface Paved {
  p: number[];
  w: number[];
  q?: number[];
  feet?: boolean;
}

const pairs = (flat: number[]): P[] => Array.from({ length: flat.length >> 1 }, (_, i) => [flat[2 * i], flat[2 * i + 1]]);

/** A street's stations: where, the way across it (a unit), and the carriageway's and the whole paving's edges along that. */
interface Station {
  at: P;
  across: P;
  road: P;
  paved: P;
}
function stations({ p, w, q }: Paved): Station[] {
  const at = pairs(p);
  return at.map((here, k) => {
    const [a, b] = [at[Math.max(0, k - 2)], at[Math.min(at.length - 1, k + 2)]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const road: P = [-w[2 * k + 1], w[2 * k]];
    return { at: here, across: [-(b[1] - a[1]) / d, (b[0] - a[0]) / d], road, paved: [road[0] - (q?.[2 * k + 1] ?? 0), road[1] + (q?.[2 * k] ?? 0)] };
  });
}
const aside = ({ at, across }: Station, by: number): P => [at[0] + across[0] * by, at[1] + across[1] * by];

/** Half of what a car's wheels need (metres). */
const CAR = WHEEL + RUT + ROOM;
/** Metres: the squares the streets' stations are looked up in, and how far from one a car's way still follows it. */
const SQUARE = 8;
const ALONG = 7;

/**
 * The traffic's ways with both wheels on the paving: on a narrow street two cars that meet each have a way half beside it.
 * Only beside a street that runs the same way: on a crossing it stays as it is.
 */
function onPaving(streets: Paved[]): (p: P[]) => P[] {
  const squares = new Map<string, Station[]>();
  for (const s of streets) {
    if (s.feet) continue;
    for (const f of stations(s)) {
      const key = `${Math.floor(f.at[0] / SQUARE)},${Math.floor(f.at[1] / SQUARE)}`;
      const all = squares.get(key);
      if (all) all.push(f);
      else squares.set(key, [f]);
    }
  }
  return (p) => p.map(([x, z], k): P => {
    const [a, b] = [p[Math.max(0, k - 1)], p[Math.min(p.length - 1, k + 1)]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let best: Station | null = null;
    let near = ALONG;
    const [i, j] = [Math.floor(x / SQUARE), Math.floor(z / SQUARE)];
    for (let m = i - 1; m <= i + 1; m++) {
      for (let n = j - 1; n <= j + 1; n++) {
        for (const s of squares.get(`${m},${n}`) ?? []) {
          const far = Math.hypot(s.at[0] - x, s.at[1] - z);
          if (far < near && Math.abs(s.across[0] * (b[0] - a[0]) + s.across[1] * (b[1] - a[1])) < 0.5 * d) [best, near] = [s, far];
        }
      }
    }
    if (!best) return [x, z];
    const off = (x - best.at[0]) * best.across[0] + (z - best.at[1]) * best.across[1];
    const [lo, hi] = [best.paved[0] + CAR, best.paved[1] - CAR];
    const by = (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, off))) - off;
    return [x + best.across[0] * by, z + best.across[1] * by];
  });
}

/** The lines of wheels and feet. `routes`: the traffic's legs; `streets`: every street and path as drawn. */
export function snowLines(routes: { legs: { p: number[] }[] }[], streets: Paved[]): Line[] {
  const keep = onPaving(streets);
  const out: Line[] = [];
  const wheels = (p: P[], bare: number) => {
    for (const side of [-WHEEL, WHEEL]) out.push({ p, side, half: RUT, bare });
  };
  const seen = new Map<string, P[]>();
  for (const r of routes) {
    for (const leg of r.legs) {
      const p = pairs(leg.p);
      wheels(keep(p), DRIVEN);
      for (const q of p) {
        const key = `${Math.floor(q[0] / NEAR)},${Math.floor(q[1] / NEAR)}`;
        const at = seen.get(key);
        if (at) at.push(q);
        else seen.set(key, [q]);
      }
    }
  }
  const driven = (x: number, z: number): boolean => {
    const [i, j] = [Math.floor(x / NEAR), Math.floor(z / NEAR)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) if (seen.get(`${a},${b}`)?.some((q) => Math.hypot(q[0] - x, q[1] - z) < NEAR)) return true;
    return false;
  };
  for (const s of streets) {
    // A piece at a time: wheels where a car fits, feet on a path or where it is too narrow for one, nothing twice.
    let run: P[] = [];
    let kind = '';
    const end = () => {
      if (run.length > 1 && kind === 'wheels') wheels(run, QUIET);
      else if (run.length > 1 && kind === 'feet') out.push({ p: run, side: 0, half: FEET, bare: WALKED });
      run = [];
    };
    for (const f of stations(s)) {
      const [lo, hi] = f.road;
      const at = aside(f, (lo + hi) / 2);
      const here = driven(...at) ? '' : s.feet || hi - lo < 2 * CAR ? 'feet' : 'wheels';
      if (here !== kind) {
        const last = run.at(-1);
        end();
        if (last && here && kind) run.push(last); // no gap where a street narrows to a path
        kind = here;
      }
      if (here) run.push(at);
    }
    end();
  }
  return out;
}

/** A crossing on a street: its middle, the way along the street (a unit) and the carriageway's half widths across it. */
export interface Crossing {
  x: number;
  z: number;
  u: [number, number];
  w: [number, number];
}

/**
 * Where people cross a street, all day long: what the wheels leave between them is trodden and carried off there, three metres
 * wide, so the strips of snow down the street break off at the crossing instead of running on through its white bars.
 */
export function crossed(zebras: Crossing[]): Line[] {
  return zebras.flatMap(({ x, z, u, w }) => {
    const p = [-w[1], (w[0] - w[1]) / 2, w[0]].map((o): P => [x - u[1] * o, z + u[0] * o]);
    return [-1.1, -0.4, 0.4, 1.1].map((side): Line => ({ p, side, half: 0.7, bare: 0.9 }));
  });
}

/** Where a crowd goes (world/marketFeet.ts): their ways, the spots where somebody stays, and the lines worn down to the stones. */
export interface Crowd {
  ways: number[][];
  spots: number[][];
  worn?: number[][];
}

/**
 * Where people tread it down all day (world/marketFeet.ts): along their ways, and most where they stand. From some way off
 * it is what one sees of their steps (world/snowPrints.ts, drawn near by only).
 */
export function trodden({ ways, spots, worn }: Crowd): Line[] {
  return [
    ...ways.map((w): Line => ({ p: pairs(w), side: 0, half: 0.6, bare: 0.34 })),
    ...spots.map(([x, z]): Line => ({ p: [[x - 0.5, z], [x, z + 0.1], [x + 0.5, z]], side: 0, half: 0.75, bare: 0.5 })),
    ...(worn ?? []).map((w): Line => ({ p: pairs(w), side: 0, half: 1.05, bare: 0.78 })),
  ];
}

/**
 * The lines as strips, two triangles a step: `at` the middle of the line (x, z), `out` the way to its edge (a unit
 * across, times one in a bend's inside), `of` across (-1 to 1), half its width and how bare.
 */
export function snowStrips(lines: Line[]): { at: Float32Array; out: Float32Array; of: Float32Array; index: Uint32Array } {
  let n = 0;
  let quads = 0;
  for (const l of lines) {
    n += l.p.length * 2;
    quads += Math.max(0, l.p.length - 1);
  }
  const [at, out, of, index] = [new Float32Array(n * 2), new Float32Array(n * 2), new Float32Array(n * 3), new Uint32Array(quads * 6)];
  let v = 0;
  let i = 0;
  for (const { p, side, half, bare } of lines) {
    for (let k = 0; k < p.length; k++) {
      const [a, b] = [p[Math.max(0, k - 1)], p[Math.min(p.length - 1, k + 1)]];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, nz] = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
      for (const s of [-1, 1]) {
        at.set([p[k][0] + nx * side, p[k][1] + nz * side], v * 2);
        out.set([nx * s, nz * s], v * 2);
        of.set([s, half, bare], v * 3);
        v++;
      }
      if (k + 1 < p.length) {
        const q = v - 2;
        index.set([q, q + 1, q + 2, q + 1, q + 3, q + 2], i);
        i += 6;
      }
    }
  }
  return { at, out, of, index };
}

/** One step of somebody who went before: where, which way (a camera's yaw: 0 along -z), how big (a grown man's 1), how much of it is still there. */
export interface Step {
  x: number;
  z: number;
  yaw: number;
  size: number;
  left: boolean;
  deep: number;
  paw: boolean;
  /** Filled in by whoever lays it: the ground's height, and how it rises over half the print (NaN: no print there) */
  y?: number;
  rise?: number;
}

/** Metres: the trails are kept by squares this wide, in each at most this many steps, so a square everyone crosses isn't trampled to nothing. */
const CELL = 4;
const MOST = 9;
/** How many people went each way, and how far beside its line they kept (metres). */
const PASSERS = 2;
const ASIDE = 0.55;
/** The same where everybody goes, and how many steps lie round a spot where one stands a while, how far from it (metres). */
const BUSY = { most: 52, passers: 7 };
const STOOD = 11;
const ROUND = 0.42;
const SWAY = 0.45;

function chance(a: number, b: number): number {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Soft, -1 to 1, a bend about every unit. */
function sway(at: number, seed: number): number {
  const i = Math.floor(at);
  const t = at - i;
  const u = t * t * (3 - 2 * t);
  return (chance(i, seed) * (1 - u) + chance(i + 1, seed) * u) * 2 - 1;
}

/**
 * The trails of the people who walked the villagers' ways (`walks`: lines of x, z, x, z ...) since the snow came: for each
 * way a few of them, one after the other foot, each a little beside the line, some with a dog. The same ones every time, and
 * worked out only for the squares somebody looks at.
 */
export class Trails {
  private walks: number[][];
  private busy: number; // the lines from here on are the busy ones
  private spots = new Map<string, number[][]>(); // by square: where somebody stands (x, z, the yaw they face)
  private pieces = new Map<string, [number, number][]>(); // by square: which line, which piece of it
  private from: number[][] = []; // how far along the line each point is
  private steps = new Map<string, Step[]>();

  /** `busy`: where many go (the Christmas market): their ways, and the spots where they stand (x, z, yaw). */
  constructor(quiet: number[][], busy: { ways: number[][]; spots: number[][] } = { ways: [], spots: [] }) {
    const walks = (this.walks = [...quiet, ...busy.ways]);
    this.busy = quiet.length;
    for (const s of busy.spots) {
      const key = `${Math.floor(s[0] / CELL)},${Math.floor(s[1] / CELL)}`;
      this.spots.set(key, [...(this.spots.get(key) ?? []), s]);
      if (!this.pieces.has(key)) this.pieces.set(key, []);
    }
    // In an order of their own, so what a busy square leaves out isn't always the last of the list.
    const order = walks.map((_, i) => i).sort((a, b) => chance(a, 11) - chance(b, 11));
    for (const l of order) {
      const w = walks[l];
      const at = (this.from[l] = [0]);
      for (let k = 0; k + 3 < w.length; k += 2) {
        const [ax, az, bx, bz] = [w[k], w[k + 1], w[k + 2], w[k + 3]];
        const d = Math.hypot(bx - ax, bz - az);
        at.push(at[k / 2] + d);
        const seen = new Set<string>();
        for (let s = 0, n = Math.max(1, Math.ceil(d)); s <= n; s++) {
          for (const side of [-1, 0, 1]) {
            const x = ax + ((bx - ax) * s) / n - ((bz - az) / (d || 1)) * side;
            const z = az + ((bz - az) * s) / n + ((bx - ax) / (d || 1)) * side;
            seen.add(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
          }
        }
        for (const key of seen) {
          const list = this.pieces.get(key);
          if (list) list.push([l, k / 2]);
          else this.pieces.set(key, [[l, k / 2]]);
        }
      }
    }
  }

  /** The steps within `r` metres of (x, z), at most `max`, the nearest squares first. */
  near(x: number, z: number, r: number, max: number): Step[] {
    const cells: [number, string][] = [];
    const [ci, cj, n] = [Math.floor(x / CELL), Math.floor(z / CELL), Math.ceil(r / CELL)];
    for (let i = ci - n; i <= ci + n; i++) {
      for (let j = cj - n; j <= cj + n; j++) {
        const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z);
        const key = `${i},${j}`;
        if (d <= r && this.pieces.has(key)) cells.push([d, key]);
      }
    }
    cells.sort((a, b) => a[0] - b[0]);
    const kept = new Map<string, Step[]>();
    const out: Step[] = [];
    for (const [, key] of cells) {
      const steps = this.steps.get(key) ?? this.make(key);
      kept.set(key, steps);
      for (const s of steps) if (out.length < max) out.push(s);
    }
    this.steps = kept; // what is far off is worked out again when you come back: the same ones
    return out;
  }

  private make(key: string): Step[] {
    const out: Step[] = [];
    const pieces = this.pieces.get(key)!;
    const stood = this.spots.get(key) ?? [];
    const most = stood.length || pieces.some(([l]) => l >= this.busy) ? BUSY.most : MOST;
    // Where someone stands they shuffle about: steps close together, most the way they face.
    for (let i = 0; i < STOOD; i++) {
      for (const [x, z, yaw] of stood) {
        if (out.length > most * 0.7) break; // (the ways past them want room too)
        const c = (n: number) => chance(Math.round(x * 100) + i * 7, Math.round(z * 100) + n);
        const [a, r, left] = [c(1) * Math.PI * 2, ROUND * Math.sqrt(c(2)), i % 2 === 0];
        out.push({ x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, yaw: yaw + (c(3) - 0.5) * (c(4) < 0.75 ? 0.9 : 5), size: 0.8 + 0.24 * c(5), left, deep: 0.5 + 0.4 * c(6), paw: false });
      }
    }
    for (let who = 0; who < BUSY.passers; who++) {
      for (const [l, k] of pieces) {
        if (who >= PASSERS && l < this.busy) continue;
        const w = this.walks[l];
        const [ax, az, bx, bz] = [w[2 * k], w[2 * k + 1], w[2 * k + 2], w[2 * k + 3]];
        const [s0, s1] = [this.from[l][k], this.from[l][k + 1]];
        if (!(s1 > s0)) continue;
        const [ux, uz] = [(bx - ax) / (s1 - s0), (bz - az) / (s1 - s0)];
        const seed = l * PASSERS + who + (l < this.busy ? 0 : 5000 + who * 91);
        const back = chance(seed, 1) < 0.5 ? -1 : 1;
        const child = chance(seed, 2) < 0.14;
        const size = child ? 0.62 + 0.14 * chance(seed, 3) : 0.86 + 0.18 * chance(seed, 3);
        const stride = child ? 0.44 : 0.62 + 0.14 * chance(seed, 4);
        const deep = 0.35 + 0.5 * chance(seed, 5);
        const aside = (chance(seed, 6) * 2 - 1) * ASIDE;
        const dog = !child && chance(seed, 7) < 0.16;
        const put = (s: number, side: number, turn: number, step: Omit<Step, 'x' | 'z' | 'yaw'>) => {
          const at = s - s0;
          const off = side + aside + SWAY * sway(s / 5, seed);
          const [x, z] = [ax + ux * at - uz * off, az + uz * at + ux * off];
          if (out.length < most && `${Math.floor(x / CELL)},${Math.floor(z / CELL)}` === key) out.push({ x, z, yaw: Math.atan2(-ux * back, -uz * back) + turn, ...step });
        };
        for (let i = Math.ceil(s0 / stride); i * stride < s1; i++) {
          const left = (i & 1) === 0;
          // To the walker's left is the other side of the line for whoever comes back along it.
          const side = (left ? -1 : 1) * back * 0.095 * size + (chance(i, seed) - 0.5) * 0.05;
          put(i * stride + (chance(i, seed + 7) - 0.5) * 0.08, side, (left ? 1 : -1) * 0.12 + (chance(i, seed + 13) - 0.5) * 0.12, { size, left, deep, paw: false });
        }
        // The dog trots along beside, a hind paw nearly in the print of the fore one.
        if (dog) for (let i = Math.ceil(s0 / 0.3); i * 0.3 < s1; i++) put(i * 0.3 + (chance(i, seed + 3) - 0.5) * 0.1, 0.62 + ((i >> 1) & 1 ? 0.06 : -0.06), (chance(i, seed + 5) - 0.5) * 0.2, { size: 0.9, left: false, deep, paw: true });
      }
    }
    return out;
  }
}
