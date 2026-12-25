/**
 * Where the windows and doors of our own house models are (the hand-made village houses, Molenhoek, Kapellenhoek, the
 * houses round the square, the ones at home), read from their triangles as the page loads: the models carry no window
 * data, their meshes are merged by material. world/houseDetail.ts then gives each window a real frame profile and each
 * door its panels near the eye, without a new export of any model (which would lose its light layout) and without a byte
 * more to download.
 *
 * A window is a flat upright patch of glass; what lies flat a few centimetres in front of it (the frame, the bars between
 * its lights, a shutter part way down) divides it into the clear lights. A door is an upright leaf of a door's size.
 *
 * No three.js here, so node can test it (houseOpenings.test.mjs).
 */

/** Loose triangles: nine numbers each (x, y, z of its corners), and a colour each (linear red, green, blue). */
export interface Tris {
  pos: Float32Array;
  col: Float32Array;
}

/** A side of a light: how wide the frame beside it is there (m; 0: none) and how far its face stands before the glass. */
export interface Side {
  w: number;
  d: number;
}

/** A clear light: its edges along the wall and up, and its frame at the left, right, bottom and top. */
export interface Light {
  s0: number;
  s1: number;
  y0: number;
  y1: number;
  sides: [Side, Side, Side, Side];
}

/** An upright plane: along it (ax, az), out of the wall (nx, nz), at `off` metres from the origin along n. */
export interface Plane {
  ax: number;
  az: number;
  nx: number;
  nz: number;
  off: number;
}

export interface WindowSpot extends Plane {
  /** The whole opening */
  s0: number;
  s1: number;
  y0: number;
  y1: number;
  lights: Light[];
  /** The frame's colour (linear) */
  color: [number, number, number];
  /** A pane in a door's leaf (no frame of its own) */
  inDoor?: boolean;
  /** How far its sashes stand out of the frame's face (m), when not as the models' (an open-data house's glass lies before its frame) */
  rise?: number;
}

/** An upright pipe: its middle, its foot and top, its radius, and the way out of the wall behind it (`wall`: how far that is). */
export interface PipeSpot {
  x: number;
  z: number;
  y0: number;
  y1: number;
  r: number;
  /** A box or a tube of few sides: a round one is drawn round it */
  square: boolean;
  nx: number;
  nz: number;
  wall: number;
  color: [number, number, number];
  /** Its bend from its top out to under the gutter, `out` from its middle and `up` higher, and from there straight up to `gutter` */
  bend?: { out: number; up: number; gutter: number };
}

/** A gutter: from a to b, its top and bottom, its depth, the way out, and its colour. */
export interface GutterSpot {
  a: [number, number];
  b: [number, number];
  y0: number;
  y1: number;
  /** Half its depth */
  half: number;
  color: [number, number, number];
}

export interface DoorSpot extends Plane {
  s0: number;
  s1: number;
  y0: number;
  y1: number;
  color: [number, number, number];
  /** What already lies on the leaf (panes, panels, grooves, a handle): s0, s1, y0, y1, d */
  on: [number, number, number, number, number][];
}

interface Rect extends Plane {
  s0: number;
  s1: number;
  y0: number;
  y1: number;
  color: [number, number, number];
}

const CELL = 3; // m: the squares the rectangles are found by

/** An upright triangle's plane, or null for one that leans or has no area. */
function planeOf(p: Float32Array, i: number): (Plane & { area: number }) | null {
  const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2];
  const vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-7 || Math.abs(ny) > 0.04 * len) return null;
  const flat = Math.hypot(nx, nz);
  const [x, z] = [nx / flat, nz / flat];
  return { nx: x, nz: z, ax: z, az: -x, off: x * p[i] + z * p[i + 2], area: len / 2 };
}

const span = (p: Float32Array, i: number, ax: number, az: number): [number, number, number, number] => {
  const s = [0, 3, 6].map((k) => p[i + k] * ax + p[i + k + 2] * az);
  return [Math.min(...s), Math.max(...s), Math.min(p[i + 1], p[i + 4], p[i + 7]), Math.max(p[i + 1], p[i + 4], p[i + 7])];
};

/** Upright rectangles lying level (halves of them, really: a triangle with a right angle stands for its whole), by place. */
export class RectField {
  private cells = new Map<string, Rect[]>();

  constructor(...lists: Tris[]) {
    for (const t of lists) this.add(t);
  }

  add(t: Tris): void {
    for (let i = 0; i < t.pos.length; i += 9) {
      const pl = planeOf(t.pos, i);
      if (!pl) continue;
      const [s0, s1, y0, y1] = span(t.pos, i, pl.ax, pl.az);
      // Half of a level rectangle; an arch's or a slope's piece is left out.
      if (Math.abs((s1 - s0) * (y1 - y0) - 2 * pl.area) > 0.02 * pl.area + 1e-6) continue;
      const k = i / 3;
      const r: Rect = { ...pl, s0, s1, y0, y1, color: [t.col[k], t.col[k + 1], t.col[k + 2]] };
      const same = (q: Rect) => q.nx * r.nx + q.nz * r.nz > 0.9995 && Math.abs(q.off - r.off) < 1e-3 && Math.abs(q.s0 - s0) < 2e-3 && Math.abs(q.s1 - s1) < 2e-3 && Math.abs(q.y0 - y0) < 2e-3 && Math.abs(q.y1 - y1) < 2e-3;
      const keys = this.keys(r, 0);
      if (this.cells.get(keys[0])?.some(same)) continue; // its other half
      for (const key of keys) {
        const c = this.cells.get(key);
        if (c) c.push(r);
        else this.cells.set(key, [r]);
      }
    }
  }

  private keys(r: { ax: number; az: number; nx: number; nz: number; off: number; s0: number; s1: number }, pad: number): string[] {
    const at = (s: number) => [r.ax * s + r.nx * r.off, r.az * s + r.nz * r.off];
    const [a, b] = [at(r.s0 - pad), at(r.s1 + pad)];
    const out: string[] = [];
    for (let i = Math.floor(Math.min(a[0], b[0]) / CELL); i <= Math.floor(Math.max(a[0], b[0]) / CELL); i++)
      for (let j = Math.floor(Math.min(a[1], b[1]) / CELL); j <= Math.floor(Math.max(a[1], b[1]) / CELL); j++) out.push(`${i},${j}`);
    return out;
  }

  /** Those facing as `p`, `d0` to `d1` metres before it, that touch the box; in its own measures. */
  before(p: Plane & { s0: number; s1: number; y0: number; y1: number }, d0: number, d1: number, pad = 0): (Rect & { d: number })[] {
    const seen = new Set<Rect>();
    const out: (Rect & { d: number })[] = [];
    const keys = new Set([d0 - 0.02, d1 + 0.02].flatMap((d) => this.keys({ ...p, off: p.off + d }, pad + 0.3))); // those before it can lie in the next square
    for (const key of keys) {
      for (const r of this.cells.get(key) ?? []) {
        if (seen.has(r)) continue;
        seen.add(r);
        if (r.nx * p.nx + r.nz * p.nz < 0.999) continue;
        // Its distance at its own middle (a wall's two parts can differ by a fraction of a degree).
        const m = (r.s0 + r.s1) / 2;
        const x = r.ax * m + r.nx * r.off, z = r.az * m + r.nz * r.off;
        const d = x * p.nx + z * p.nz - p.off;
        if (d < d0 || d > d1) continue;
        const s = x * p.ax + z * p.az;
        const [s0, s1] = [s - (r.s1 - r.s0) / 2, s + (r.s1 - r.s0) / 2];
        if (s1 < p.s0 - pad || s0 > p.s1 + pad || r.y1 < p.y0 - pad || r.y0 > p.y1 + pad) continue;
        out.push({ ...r, s0, s1, d });
      }
    }
    return out;
  }

  *all(): Generator<Rect> {
    const seen = new Set<Rect>();
    for (const list of this.cells.values())
      for (const r of list) {
        if (seen.has(r)) continue;
        seen.add(r);
        yield r;
      }
  }
}

/** The sorted cuts in a list of numbers, those within 3 mm of each other taken as one. */
function cuts(v: number[]): number[] {
  v.sort((a, b) => a - b);
  return v.filter((x, i) => i === 0 || x - v[i - 1] > 0.003);
}

/** A bar thinner than this divides a light's glass but not its frame (the glazing bars of small panes). */
const THIN = 0.046;
/** The smallest light that gets a frame. */
const LEAST = 0.1;

/** The clear lights of the glass (`g`) between what lies before it. */
export function lightsOf(g: { s0: number; s1: number; y0: number; y1: number }, covers: { s0: number; s1: number; y0: number; y1: number; d: number }[]): Light[] {
  const bars = covers.filter((c) => Math.min(c.s1 - c.s0, c.y1 - c.y0) >= THIN);
  const xs = cuts([g.s0, g.s1, ...bars.flatMap((c) => [c.s0, c.s1])].filter((x) => x >= g.s0 - 1e-6 && x <= g.s1 + 1e-6));
  const ys = cuts([g.y0, g.y1, ...bars.flatMap((c) => [c.y0, c.y1])].filter((y) => y >= g.y0 - 1e-6 && y <= g.y1 + 1e-6));
  const [nx, ny] = [xs.length - 1, ys.length - 1];
  const at = (x: number, y: number) => bars.filter((c) => x > c.s0 && x < c.s1 && y > c.y0 && y < c.y1);
  const clear = (x: number, y: number) => x > g.s0 && x < g.s1 && y > g.y0 && y < g.y1 && !at(x, y).length;
  const open = Array.from({ length: nx * ny }, (_, k) => clear((xs[k % nx] + xs[(k % nx) + 1]) / 2, (ys[Math.floor(k / nx)] + ys[Math.floor(k / nx) + 1]) / 2));
  const out: Light[] = [];
  for (let k = 0; k < open.length; k++) {
    if (!open[k]) continue;
    // The largest rectangle from here: to the right, then up while the whole row is clear.
    const [i, j] = [k % nx, Math.floor(k / nx)];
    let i1 = i;
    while (i1 + 1 < nx && open[j * nx + i1 + 1]) i1++;
    let j1 = j;
    const row = (r: number) => {
      for (let q = i; q <= i1; q++) if (!open[r * nx + q]) return false;
      return true;
    };
    while (j1 + 1 < ny && row(j1 + 1)) j1++;
    for (let r = j; r <= j1; r++) for (let q = i; q <= i1; q++) open[r * nx + q] = false;
    const [s0, s1, y0, y1] = [xs[i], xs[i1 + 1], ys[j], ys[j1 + 1]];
    if (s1 - s0 < LEAST || y1 - y0 < LEAST) continue;
    const [sm, ym] = [(s0 + s1) / 2, (y0 + y1) / 2];
    /** The frame beside an edge: from the edge out, half of a bar between two lights. */
    const side = (x: number, y: number, dx: number, dy: number): Side => {
      const c = at(x + dx * 0.002, y + dy * 0.002);
      if (!c.length) return { w: 0, d: 0 };
      const top = c.reduce((a, b) => (b.d > a.d ? b : a));
      const far = dx < 0 ? x - top.s0 : dx > 0 ? top.s1 - x : dy < 0 ? y - top.y0 : top.y1 - y;
      return { w: clear(x + dx * (far + 0.002), y + dy * (far + 0.002)) ? far / 2 : far, d: top.d };
    };
    out.push({ s0, s1, y0, y1, sides: [side(s0, ym, -1, 0), side(s1, ym, 1, 0), side(sm, y0, 0, -1), side(sm, y1, 0, 1)] });
  }
  return out;
}

/** The windows of a model: its glass, and what lies before it (its frames, its shutters). */
export function windowsOf(glass: Tris, covers: RectField): WindowSpot[] {
  const p = glass.pos;
  const n = p.length / 9;
  const planes = Array.from({ length: n }, (_, i) => planeOf(p, i * 9));
  // Triangles that share a corner and a plane are one patch.
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const corners = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const a = planes[i];
    if (!a) continue;
    for (let k = 0; k < 9; k += 3) {
      const key = `${Math.round(p[i * 9 + k] * 250)},${Math.round(p[i * 9 + k + 1] * 250)},${Math.round(p[i * 9 + k + 2] * 250)}`;
      const list = corners.get(key);
      if (!list) {
        corners.set(key, [i]);
        continue;
      }
      for (const j of list) {
        const b = planes[j]!;
        if (a.nx * b.nx + a.nz * b.nz > 0.9995) up[root(i)] = root(j); // (with the corner they share: one plane)
      }
      list.push(i);
    }
  }
  const patches = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    if (!planes[i]) continue;
    const r = root(i);
    const list = patches.get(r);
    if (list) list.push(i);
    else patches.set(r, [i]);
  }
  const out: WindowSpot[] = [];
  for (const list of patches.values()) {
    const { ax, az, nx, nz, off } = planes[list[0]]!;
    const g = { s0: Infinity, s1: -Infinity, y0: Infinity, y1: -Infinity };
    let area = 0;
    for (const i of list) {
      const [s0, s1, y0, y1] = span(p, i * 9, ax, az);
      g.s0 = Math.min(g.s0, s0);
      g.s1 = Math.max(g.s1, s1);
      g.y0 = Math.min(g.y0, y0);
      g.y1 = Math.max(g.y1, y1);
      area += planes[i]!.area;
    }
    if (g.s1 - g.s0 < LEAST || g.y1 - g.y0 < LEAST) continue;
    if (area < 0.97 * (g.s1 - g.s0) * (g.y1 - g.y0)) {
      // An arched head: the straight part under its springing, where the sides are upright.
      let spring = g.y0;
      for (const i of list)
        for (let k = 0; k < 9; k += 3) {
          const s = p[i * 9 + k] * ax + p[i * 9 + k + 2] * az;
          if (s < g.s0 + 0.01 || s > g.s1 - 0.01) spring = Math.max(spring, p[i * 9 + k + 1]);
        }
      if (spring - g.y0 < 0.35 || spring > g.y1 - 0.02) continue;
      g.y1 = spring;
    }
    const before = covers.before({ ax, az, nx, nz, off, ...g }, 0.003, 0.16, 0.02);
    const lights = lightsOf(g, before);
    if (!lights.length) continue;
    // The whole opening: the glass and the frame's parts that reach beyond it (a frame round the glass).
    const whole = { ...g };
    const frames = before.filter((c) => Math.min(c.s1 - c.s0, c.y1 - c.y0) >= THIN && Math.min(c.s1 - c.s0, c.y1 - c.y0) < 0.13);
    for (const c of frames) {
      if (c.s0 < g.s0 - 0.13 || c.s1 > g.s1 + 0.13 || c.y0 < g.y0 - 0.13 || c.y1 > g.y1 + 0.13) continue;
      whole.s0 = Math.min(whole.s0, c.s0);
      whole.s1 = Math.max(whole.s1, c.s1);
      whole.y0 = Math.min(whole.y0, c.y0);
      whole.y1 = Math.max(whole.y1, c.y1);
    }
    const c = frames[0]?.color ?? [0.6, 0.6, 0.58];
    out.push({ ax, az, nx, nz, off, ...whole, lights, color: c, inDoor: !frames.length });
  }
  return out;
}

/**
 * A window as another wall plane sees it: moved along and onto a plane parallel to `q`, with `d`, how far before q it
 * lies. Two planes are only ever compared at a spot of theirs: a kilometre from the village's origin a hair's difference
 * between their directions moves `off` by centimetres.
 */
export function seenFrom<T extends Plane & { s0: number; s1: number }>(w: T, q: Plane): T & { d: number } {
  const m = (w.s0 + w.s1) / 2;
  const x = w.ax * m + w.nx * w.off, z = w.az * m + w.nz * w.off;
  const d = x * q.nx + z * q.nz - q.off;
  const move = x * q.ax + z * q.az - m;
  const moved = { ...w, nx: q.nx, nz: q.nz, ax: q.ax, az: q.az, off: q.off + d, s0: w.s0 + move, s1: w.s1 + move, d };
  const lights = (w as { lights?: Light[] }).lights;
  return lights ? { ...moved, lights: lights.map((l) => ({ ...l, s0: l.s0 + move, s1: l.s1 + move })) } : moved;
}

/** The doors of a model: the upright leaves of a door's size among `leaves`; `all`: what may lie on them. */
export function doorsOf(leaves: RectField, all: RectField): DoorSpot[] {
  const out: DoorSpot[] = [];
  for (const r of leaves.all()) {
    const [w, h] = [r.s1 - r.s0, r.y1 - r.y0];
    if (w < 0.62 || w > 1.35 || h < 1.8 || h > 2.75) continue;
    const { ax, az, nx, nz, off, s0, s1, y0, y1, color } = r;
    const before = all.before(r, 0.002, 0.14).filter((c) => c.s0 > s0 - 0.01 && c.s1 < s1 + 0.01);
    // Something as large as the leaf lies before it (a shutter, a second sheet): that one is the leaf.
    if (before.some((c) => (c.s1 - c.s0) * (c.y1 - c.y0) > 0.75 * w * h)) continue;
    const twice = (d: DoorSpot) => {
      if (d.nx * nx + d.nz * nz < 0.999 || Math.abs(d.y0 - y0) > 0.1) return false;
      const e = seenFrom(d, r);
      return Math.abs(e.d) < 0.12 && Math.abs(e.s0 - s0) < 0.1;
    };
    if (out.some(twice)) continue;
    out.push({ ax, az, nx, nz, off, s0, s1, y0, y1, color, on: before.map((c) => [c.s0, c.s1, c.y0, c.y1, c.d]) });
  }
  // A leaf that is a whole box has a back as well, facing the room: the side with more on it is the outside.
  const middle = (d: DoorSpot) => {
    const s = (d.s0 + d.s1) / 2;
    return [d.ax * s + d.nx * d.off, d.az * s + d.nz * d.off];
  };
  const back = (d: DoorSpot) => {
    const [x, z] = middle(d);
    return out.some((e) => {
      if (d.nx * e.nx + d.nz * e.nz > -0.999 || Math.abs(d.y0 - e.y0) > 0.1) return false;
      const [u, v] = middle(e);
      return Math.hypot(x - u, z - v) < 0.15 && e.on.length >= d.on.length;
    });
  };
  return out.filter((d) => !back(d));
}

/** The walls' upright triangles, to ask where a wall's face is. */
export class WallField {
  private cells = new Map<string, number[]>();
  private tris: (Plane & { p: number[] })[] = [];

  add(t: Tris): void {
    for (let i = 0; i < t.pos.length; i += 9) {
      const pl = planeOf(t.pos, i);
      if (!pl || pl.area < 0.01) continue;
      const p: number[] = [];
      for (let k = 0; k < 9; k += 3) p.push(t.pos[i + k] * pl.ax + t.pos[i + k + 2] * pl.az, t.pos[i + k + 1]);
      const id = this.tris.push({ ...pl, p }) - 1;
      const xs = [t.pos[i], t.pos[i + 3], t.pos[i + 6]];
      const zs = [t.pos[i + 2], t.pos[i + 5], t.pos[i + 8]];
      for (let a = Math.floor(Math.min(...xs) / CELL); a <= Math.floor(Math.max(...xs) / CELL); a++)
        for (let b = Math.floor(Math.min(...zs) / CELL); b <= Math.floor(Math.max(...zs) / CELL); b++) {
          const c = this.cells.get(`${a},${b}`);
          if (c) c.push(id);
          else this.cells.set(`${a},${b}`, [id]);
        }
    }
  }

  /** How far before the plane `q` (m, `d0` to `d1`) a wall facing the same way stands at (s, y), the nearest to the street; or null. */
  at(q: Plane, s: number, y: number, d0: number, d1: number): number | null {
    const x = q.ax * s + q.nx * q.off, z = q.az * s + q.nz * q.off;
    const near = new Set<number>();
    for (const [i, j] of [[0, 0], [d1, d1], [d0, d0]]) for (const id of this.cells.get(`${Math.floor((x + q.nx * i) / CELL)},${Math.floor((z + q.nz * j) / CELL)}`) ?? []) near.add(id);
    let best: number | null = null;
    for (const id of near) {
      const t = this.tris[id];
      if (t.nx * q.nx + t.nz * q.nz < 0.998) continue;
      const d = t.off - (x * t.nx + z * t.nz);
      if (d < d0 || d > d1 || (best !== null && d <= best)) continue;
      const u = x * t.ax + z * t.az;
      const side = (a: number, b: number) => (t.p[b] - t.p[a]) * (y - t.p[a + 1]) - (t.p[b + 1] - t.p[a + 1]) * (u - t.p[a]);
      const [e, f, g] = [side(0, 2), side(2, 4), side(4, 0)];
      if ((e >= 0 && f >= 0 && g >= 0) || (e <= 0 && f <= 0 && g <= 0)) best = d;
    }
    return best;
  }

  /** The nearest wall behind the point (x, z) at height y, within `far` metres: the way out of it, and how far it is. */
  behind(x: number, z: number, y: number, far: number): { nx: number; nz: number; d: number } | null {
    let best: { nx: number; nz: number; d: number } | null = null;
    for (const i of [-far, far]) for (const j of [-far, far]) {
      for (const id of this.cells.get(`${Math.floor((x + i) / CELL)},${Math.floor((z + j) / CELL)}`) ?? []) {
        const t = this.tris[id];
        const d = x * t.nx + z * t.nz - t.off;
        if (d < 0 || d > (best?.d ?? far)) continue;
        const u = x * t.ax + z * t.az;
        if (u < Math.min(t.p[0], t.p[2], t.p[4]) - 0.1 || u > Math.max(t.p[0], t.p[2], t.p[4]) + 0.1) continue;
        if (y < Math.min(t.p[1], t.p[3], t.p[5]) || y > Math.max(t.p[1], t.p[3], t.p[5])) continue;
        best = { nx: t.nx, nz: t.nz, d };
      }
    }
    return best;
  }
}

/** The rainwater goods among small parts: upright pipes along a wall, and box gutters (told by their section). */
export function rainGoodsOf(t: Tris, walls: WallField): { pipes: PipeSpot[]; gutters: GutterSpot[] } {
  const p = t.pos;
  const n = p.length / 9;
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  // Corners on the same spot (4 mm) belong together. A table of numbers, not a Map of texts: a street model has some
  // 100,000 corners, and the texts took a fifth of a second of every start.
  const at = Int32Array.from({ length: n * 9 }, (_, k) => Math.round(p[k] * 250));
  const size = 2 ** Math.ceil(Math.log2(n * 6 + 2));
  const table = new Int32Array(size).fill(-1); // each spot's first corner, by its place in `at`
  for (let i = 0; i < n; i++)
    for (let k = i * 9; k < i * 9 + 9; k += 3) {
      let h = (Math.imul(at[k], 73856093) ^ Math.imul(at[k + 1], 19349663) ^ Math.imul(at[k + 2], 83492791)) & (size - 1);
      while (table[h] >= 0 && (at[table[h]] !== at[k] || at[table[h] + 1] !== at[k + 1] || at[table[h] + 2] !== at[k + 2])) h = (h + 1) & (size - 1);
      if (table[h] < 0) table[h] = k;
      else up[root(i)] = root(Math.floor(table[h] / 9));
    }
  const parts = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const list = parts.get(root(i));
    if (list) list.push(i);
    else parts.set(root(i), [i]);
  }
  const pipes: PipeSpot[] = [];
  const gutters: GutterSpot[] = [];
  for (const list of parts.values()) {
    if (list.length < 8 || list.length > 64) continue; // a box (12) or a tube
    const pts = new Map<number, [number, number]>();
    let [y0, y1] = [Infinity, -Infinity];
    for (const i of list)
      for (let k = 0; k < 9; k += 3) {
        const [x, y, z] = [p[i * 9 + k], p[i * 9 + k + 1], p[i * 9 + k + 2]];
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        pts.set(Math.round(x * 200) * 2 ** 24 + Math.round(z * 200), [x, z]);
      }
    const plan = [...pts.values()];
    const c = [plan.reduce((s, q) => s + q[0], 0) / plan.length, plan.reduce((s, q) => s + q[1], 0) / plan.length];
    const r = Math.max(...plan.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])));
    const k = list[0];
    const color: [number, number, number] = [t.col[k * 3], t.col[k * 3 + 1], t.col[k * 3 + 2]];
    if (y1 - y0 > 1.6 && r > 0.03 && r < 0.085 && plan.length >= 4) {
      const wall = walls.behind(c[0], c[1], (y0 + y1) / 2, 0.22);
      if (wall) pipes.push({ x: c[0], z: c[1], y0, y1, r, square: plan.length < 10, nx: wall.nx, nz: wall.nz, wall: wall.d, color });
    } else if (plan.length === 4 && y1 - y0 > 0.09 && y1 - y0 < 0.16 && r > 0.75) {
      // Its long side along the eaves; its depth from the corners.
      const far = plan.slice(1).sort((a, b) => Math.hypot(a[0] - plan[0][0], a[1] - plan[0][1]) - Math.hypot(b[0] - plan[0][0], b[1] - plan[0][1]));
      const depth = Math.hypot(far[0][0] - plan[0][0], far[0][1] - plan[0][1]);
      if (depth < 0.1 || depth > 0.17) continue;
      const mid = (a: number[], b: number[]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      gutters.push({ a: mid(plan[0], far[0]), b: mid(far[1], far[2]), y0, y1, half: depth / 2, color });
    }
  }
  return { pipes, gutters };
}

/**
 * The open-data houses' windows, doors and rainwater goods, left here as their tiles are built (world/surroundings.ts) for
 * world/houseDetail.ts to take; on a phone, which never loads that, nothing is kept.
 */
export const houseSpots = {
  windows: [] as WindowSpot[],
  doors: [] as { door: DoorSpot; panes: WindowSpot[] }[],
  pipes: [] as PipeSpot[],
  gutters: [] as GutterSpot[],
};

/** An upright plane through (x, z) facing (nx, nz), and where that point lies along it. */
export function planeAt(x: number, z: number, nx: number, nz: number): Plane & { s: number } {
  return { nx, nz, ax: nz, az: -nx, off: x * nx + z * nz, s: x * nz - z * nx };
}
