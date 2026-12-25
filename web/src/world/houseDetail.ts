import * as THREE from 'three';
import { doorsOf, houseSpots, RectField, rainGoodsOf, seenFrom, WallField, windowsOf, type DoorSpot, type GutterSpot, type Light, type PipeSpot, type Plane, type Tris, type WindowSpot } from './houseOpenings';
import { stable } from './houseKeys';
import { mood } from './mood';
import { powerLeft } from './power';
import { reflectionSkips } from './reflections';
import { soon } from '../pause';
import { sunOnWalls } from './wallSun';

/**
 * The houses' windows and doors as a joiner makes them, near the eye: round every light of a window a sash with its own
 * depth (a shadow gap, a raised face, a bevel down to the glass, a black rubber seal), a sealed joint where the frame
 * meets the wall, drain caps in the bottom rail; on a door mouldings round its panels, a lever and a lock, a drip board and an
 * aluminium threshold; here and there a lamp and a bell beside it and a vent in the wall; round downpipes held by
 * brackets, the gutters' rolled rim and joints. From across the street a
 * window's frame was one flat board with the glass painted behind it.
 *
 * As big open-world games keep the small parts of a street only round the player, nothing of this is built until the eye
 * comes near: where the windows and doors are is read once as the page loads (world/houseOpenings.ts, from the models'
 * own triangles; the open-data houses tell theirs, world/surroundings.ts), a few numbers each, and their geometry is
 * made a square of CELL metres at a time within NEAR metres and dropped again beyond FAR. One draw call a square. Medium and
 * up on computers only: a phone never reads or builds any of it. Drawn only: nothing here stops a player or a shot.
 */

const CELL = 20;
const NEAR = 36;
const FAR = 46;

type RGB = [number, number, number];
const RUBBER: RGB = [0.012, 0.012, 0.013];
const ALU: RGB = [0.2, 0.203, 0.207];
const STEEL: RGB = [0.24, 0.24, 0.236];
const DARK: RGB = [0.028, 0.029, 0.031];
const times = (c: RGB, k: number): RGB => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];

/** Something on a wall: a lamp or a bell by a door, a vent. `d`: the wall's face before the plane. */
interface Fixture extends Plane {
  kind: 'lamp' | 'lantern' | 'bell' | 'vent';
  s: number;
  y: number;
  color: RGB;
}

interface Square {
  x: number;
  z: number;
  windows: WindowSpot[];
  doors: { door: DoorSpot; panes: WindowSpot[] }[];
  fixtures: Fixture[];
  pipes: PipeSpot[];
  gutters: GutterSpot[];
  mesh: THREE.Mesh | null;
  glow: THREE.Mesh | null;
}

/** Triangles being put together: position (from the square's middle), normal and colour a corner. */
class Shape {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];

  constructor(private cx: number, private cy: number, private cz: number) {}

  /** A flat quad, its corners in order round it, turned to face `out`. */
  quad(a: number[], b: number[], c: number[], d: number[], out: number[], color: RGB): void {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-9) return;
    const turned = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
    n = n.map((x) => (turned ? -x : x) / len);
    for (const p of turned ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) {
      this.pos.push(p[0] - this.cx, p[1] - this.cy, p[2] - this.cz);
      this.nor.push(n[0], n[1], n[2]);
      this.col.push(color[0], color[1], color[2]);
    }
  }

  mesh(material: THREE.Material): THREE.Mesh | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const m = new THREE.Mesh(g, material);
    m.position.set(this.cx, this.cy, this.cz);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    return m;
  }
}

/** Drawing in a wall's own measures: s along it, y up, d out of it. */
class OnWall {
  readonly n: number[];
  readonly t: number[];

  constructor(private shape: Shape, private q: Plane) {
    this.n = [q.nx, 0, q.nz];
    this.t = [q.ax, 0, q.az];
  }

  p(s: number, y: number, d: number): number[] {
    const { ax, az, nx, nz, off } = this.q;
    return [ax * s + nx * (off + d), y, az * s + nz * (off + d)];
  }

  /** Level with the wall. */
  flat(s0: number, s1: number, y0: number, y1: number, d: number, c: RGB): void {
    this.shape.quad(this.p(s0, y0, d), this.p(s1, y0, d), this.p(s1, y1, d), this.p(s0, y1, d), this.n, c);
  }

  /** A box on the wall, without its back. */
  box(s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, c: RGB): void {
    this.flat(s0, s1, y0, y1, d1, c);
    const { t } = this;
    this.shape.quad(this.p(s0, y0, d0), this.p(s0, y1, d0), this.p(s0, y1, d1), this.p(s0, y0, d1), t.map((x) => -x), c);
    this.shape.quad(this.p(s1, y0, d0), this.p(s1, y1, d0), this.p(s1, y1, d1), this.p(s1, y0, d1), t, c);
    this.shape.quad(this.p(s0, y1, d0), this.p(s1, y1, d0), this.p(s1, y1, d1), this.p(s0, y1, d1), [0, 1, 0], c);
    this.shape.quad(this.p(s0, y0, d0), this.p(s1, y0, d0), this.p(s1, y0, d1), this.p(s0, y0, d1), [0, -1, 0], c);
  }

  /**
   * A band round a rectangle, mitred at its corners: from the rectangle `a` (s0, s1, y0, y1) at depth da to `b` at db.
   * `lean`: the way its sides look, in or out (1: towards the middle, -1: away from it).
   */
  band(a: number[], da: number, b: number[], db: number, lean: number, c: RGB): void {
    const r = (e: number[], d: number) => [this.p(e[0], e[2], d), this.p(e[1], e[2], d), this.p(e[1], e[3], d), this.p(e[0], e[3], d)];
    const [u, v] = [r(a, da), r(b, db)];
    const { t, n } = this;
    const face = (x: number, y: number) => [t[0] * x * lean + n[0] * 1e-3, y * lean, t[2] * x * lean + n[2] * 1e-3];
    const ways = da === db ? [n, n, n, n] : [face(0, 1), face(-1, 0), face(0, -1), face(1, 0)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.shape.quad(u[i], u[j], v[j], v[i], ways[i], c);
    }
  }

  /** A round bar from one point of the wall's measures to another. */
  rod(a: [number, number, number], b: [number, number, number], r: number, c: RGB, sides = 8, r1 = r): void {
    const [p, q] = [this.p(...a), this.p(...b)].map((x) => new THREE.Vector3(...(x as [number, number, number])));
    const axis = q.clone().sub(p).normalize();
    const u = new THREE.Vector3(0, 1, 0).cross(axis);
    if (u.lengthSq() < 0.01) u.set(1, 0, 0).cross(axis);
    u.normalize();
    const v = axis.clone().cross(u);
    const at = (o: THREE.Vector3, k: number, rr: number) => o.clone().addScaledVector(u, Math.cos((k / sides) * Math.PI * 2) * rr).addScaledVector(v, Math.sin((k / sides) * Math.PI * 2) * rr).toArray();
    for (let k = 0; k < sides; k++) {
      const m = at(new THREE.Vector3(), k + 0.5, 1);
      this.shape.quad(at(p, k, r), at(p, k + 1, r), at(q, k + 1, r1), at(q, k, r1), m, c);
      const [e, f] = [q.toArray(), axis.toArray()];
      this.shape.quad(e, at(q, k, r1), at(q, k + 1, r1), e, f, c);
    }
  }
}

const inset = (e: number[], k: number): number[] => [e[0] + k, e[1] - k, e[2] + k, e[3] - k];

/** One light of a window: its sash round it. */
function sash(w: OnWall, l: Light, color: RGB, rise = 0.014): void {
  const clear = [l.s0, l.s1, l.y0, l.y1];
  const d = Math.max(...l.sides.map((x) => x.d));
  // As wide as the frame leaves on each side, a step back from its edge.
  const k = l.sides.map((x) => (x.w > 0.02 ? Math.min(0.048, x.w - 0.009) : 0));
  const outer = [l.s0 - k[0], l.s1 + k[1], l.y0 - k[2], l.y1 + k[3]];
  const face = d + rise;
  w.band([outer[0] - 0.004, outer[1] + 0.004, outer[2] - 0.004, outer[3] + 0.004], d + 0.0015, outer, d + 0.0015, 1, times(color, 0.4)); // the gap round it (no darker: thinner than a pixel across the street, black broke up into dashes)
  w.band(outer, d, outer.map((x, i) => x + (i % 2 ? -0.003 : 0.003)), face, -1, color); // its edge, a little rounded
  const lip = outer.map((x, i) => x + (i % 2 ? -0.003 : 0.003));
  w.band(lip, face, inset(clear, -0.002), face, 1, color);
  w.band(inset(clear, -0.002), face, inset(clear, 0.012), Math.max(0.006, Math.min(face - 0.012, 0.03)), 1, color); // the bevel
  const bead = Math.max(0.006, Math.min(face - 0.012, 0.03));
  w.band(inset(clear, 0.012), bead, inset(clear, 0.013), 0.004, 1, color);
  w.band(inset(clear, 0.013), 0.004, inset(clear, 0.018), 0.004, 1, RUBBER); // the seal
  if (k[2] > 0.02 && l.s1 - l.s0 > 0.5) {
    // Two drain caps in the bottom rail.
    const y = l.y0 - k[2] * 0.6;
    for (const s of [l.s0 + 0.12, l.s1 - 0.12]) w.box(s - 0.016, s + 0.016, y - 0.005, y + 0.005, face, face + 0.004, times(color, 0.8));
  }
}

function window(shape: Shape, q: WindowSpot): void {
  const w = new OnWall(shape, q);
  for (const l of q.lights) if (l.sides.some((s) => s.w > 0)) sash(w, l, q.color, q.rise);
  // The joint between the frame and the wall.
  const d = Math.max(0, ...q.lights.flatMap((l) => l.sides.map((s) => s.d)));
  if (d > 0) w.band([q.s0, q.s1, q.y0, q.y1], d + 0.002, inset([q.s0, q.s1, q.y0, q.y1], 0.006), d + 0.002, 1, times(q.color, 0.6));
}

/** A moulding round a rectangle on a door, and the bevelled rim of the field inside it (the leaf itself shows in both: it carries the light it was baked with). */
function moulding(w: OnWall, e: number[], d: number, color: RGB): void {
  w.band(e, d, inset(e, 0.01), d + 0.012, -1, color);
  w.band(inset(e, 0.01), d + 0.012, inset(e, 0.016), d + 0.012, 1, color);
  w.band(inset(e, 0.016), d + 0.012, inset(e, 0.028), d + 0.0015, 1, color);
  if (Math.min(e[1] - e[0], e[3] - e[2]) < 0.2) return;
  const f = inset(e, 0.055);
  w.band(f, d + 0.001, inset(f, 0.014), d + 0.007, -1, color);
  w.band(inset(f, 0.014), d + 0.007, inset(f, 0.02), d + 0.001, 1, color);
}

function door(shape: Shape, q: DoorSpot, panes: WindowSpot[]): void {
  const w = new OnWall(shape, q);
  const key = stable(q.s0, q.off, q.y0);
  const { s0, s1, y0, y1, color, on } = q;
  const width = s1 - s0;
  // Its panes, each with a bead round it.
  for (const p of panes) for (const l of p.lights) {
    const d = p.off - q.off; // the glass before the leaf (both in its plane's measures)
    const e = [l.s0 - 0.024, l.s1 + 0.024, l.y0 - 0.024, l.y1 + 0.024];
    w.band(e, 0, inset(e, 0.008), d + 0.014, -1, color);
    w.band(inset(e, 0.008), d + 0.014, inset(e, 0.018), d + 0.014, 1, color);
    w.band(inset(e, 0.018), d + 0.014, inset(e, 0.026), d + 0.003, 1, color);
    w.band(inset(e, 0.026), d + 0.003, inset(e, 0.03), d + 0.003, 1, RUBBER);
  }
  const planks = on.filter((c) => c[1] - c[0] < 0.04 && c[3] - c[2] > 1).length >= 3;
  const raised = on.filter((c) => c[1] - c[0] > 0.25 && c[3] - c[2] > 0.18);
  if (raised.length) for (const c of raised) moulding(w, [c[0] + 0.02, c[1] - 0.02, c[2] + 0.02, c[3] - 0.02], c[4], color);
  else if (!planks) {
    const big = panes.filter((p) => p.s1 - p.s0 > 0.3 && p.y1 - p.y0 > 0.4);
    const small = panes.length > 0 && !big.length;
    const top = big.length ? Math.min(...big.map((p) => p.y0)) - 0.12 : y1 - 0.14;
    const [a, b] = [s0 + 0.13, s1 - 0.13];
    if (small || (!big.length && key < 0.35)) {
      // A plain modern leaf: shallow grooves across it, clear of its panes.
      for (let y = y0 + 0.42; y < y1 - 0.25; y += 0.42) {
        if (panes.some((p) => p.y0 < y + 0.03 && p.y1 > y - 0.03)) continue;
        w.flat(s0 + 0.01, s1 - 0.01, y - 0.004, y + 0.004, 0.0015, times(color, 0.35));
        w.flat(s0 + 0.01, s1 - 0.01, y - 0.007, y - 0.004, 0.0016, times(color, 1.25));
      }
    } else if (b - a > 0.3) {
      const two = key > 0.65 && width > 0.8;
      const columns = two ? [[a, (a + b) / 2 - 0.04], [(a + b) / 2 + 0.04, b]] : [[a, b]];
      const rows = big.length || top - y0 < 1.2 ? [[y0 + 0.2, top]] : [[y0 + 0.2, y0 + 0.88], [y0 + 1.06, top]];
      for (const [c0, c1] of columns) for (const [r0, r1] of rows) if (r1 - r0 > 0.2) moulding(w, [c0, c1, r0, r1], 0, color);
    }
  }
  // The handle: what the model has is its plate (or a bar handle of its own); a lever on it, the lock under it.
  const plate = on.find((c) => c[1] - c[0] < 0.08 && c[3] - c[2] > 0.07 && c[3] - c[2] < 0.9 && c[2] > y0 + 0.6 && c[3] < y0 + 1.7 && c[4] > 0.012);
  if (!plate || plate[3] - plate[2] < 0.4) {
    const left = plate ? (plate[0] + plate[1]) / 2 < (s0 + s1) / 2 : key < 0.5;
    const s = plate ? (plate[0] + plate[1]) / 2 : left ? s0 + 0.07 : s1 - 0.07;
    const y = plate ? (plate[2] + plate[3]) / 2 + 0.02 : y0 + 1.05;
    const d = plate ? plate[4] : 0;
    if (!plate) w.box(s - 0.02, s + 0.02, y - 0.15, y + 0.07, 0, 0.008, STEEL);
    const out = d + (plate ? 0.012 : 0.05);
    w.rod([s, y, d], [s, y, out + 0.008], 0.011, STEEL);
    w.rod([s, y, out], [s + (left ? 0.13 : -0.13), y, out], 0.009, STEEL);
    w.rod([s, y - 0.1, 0], [s, y - 0.1, d + 0.016], 0.017, ALU, 10);
    w.box(s - 0.003, s + 0.003, y - 0.107, y - 0.093, d + 0.016, d + 0.0165, RUBBER);
  }
  // The drip board along its foot, and the threshold.
  if (y1 - y0 > 1.9) {
    const [a, b, f] = [s0 + 0.015, s1 - 0.015, y0 + 0.03];
    shape.quad(w.p(a, f + 0.06, 0.002), w.p(b, f + 0.06, 0.002), w.p(b, f + 0.012, 0.03), w.p(a, f + 0.012, 0.03), [q.nx, 1, q.nz], color);
    shape.quad(w.p(a, f + 0.012, 0.03), w.p(b, f + 0.012, 0.03), w.p(b, f, 0.03), w.p(a, f, 0.03), w.n, color);
    shape.quad(w.p(a, f, 0.03), w.p(b, f, 0.03), w.p(b, f, 0), w.p(a, f, 0), [0, -1, 0], times(color, 0.5));
    w.box(s0, s1, y0 - 0.01, y0 + 0.018, 0, 0.055, ALU);
  }
}

function fixture(shape: Shape, glow: Shape, f: Fixture): void {
  const w = new OnWall(shape, f);
  const { s, y } = f;
  if (f.kind === 'bell') {
    w.box(s - 0.028, s + 0.028, y - 0.045, y + 0.045, 0, 0.014, f.color);
    w.rod([s, y - 0.012, 0.014], [s, y - 0.012, 0.018], 0.011, ALU, 10);
  } else if (f.kind === 'vent') {
    // A louvred cover over a fan's or a cellar's outlet.
    w.band([s - 0.085, s + 0.085, y - 0.085, y + 0.085], 0, [s - 0.08, s + 0.08, y - 0.08, y + 0.08], 0.018, -1, f.color);
    w.band([s - 0.08, s + 0.08, y - 0.08, y + 0.08], 0.018, [s - 0.066, s + 0.066, y - 0.066, y + 0.066], 0.018, 1, f.color);
    w.flat(s - 0.066, s + 0.066, y - 0.066, y + 0.066, 0.002, DARK);
    for (let k = 0; k < 4; k++) {
      const b = y - 0.066 + 0.033 * k;
      shape.quad(w.p(s - 0.066, b, 0.02), w.p(s + 0.066, b, 0.02), w.p(s + 0.066, b + 0.03, 0.005), w.p(s - 0.066, b + 0.03, 0.005), [f.nx, 0.5, f.nz], f.color);
    }
  } else if (f.kind === 'lamp') {
    // A modern one: a cylinder that shines up and down the wall.
    w.box(s - 0.03, s + 0.03, y - 0.05, y + 0.05, 0, 0.03, f.color);
    w.rod([s, y - 0.1, 0.075], [s, y + 0.1, 0.075], 0.046, f.color, 14);
    const g = new OnWall(glow, f);
    g.rod([s, y - 0.098, 0.075], [s, y - 0.103, 0.075], 0.036, [1, 0.8, 0.55], 12);
  } else {
    // A lantern on a bracket.
    w.box(s - 0.035, s + 0.035, y - 0.1, y + 0.1, 0, 0.015, f.color);
    w.rod([s, y + 0.1, 0.01], [s, y + 0.15, 0.12], 0.009, f.color, 6);
    w.rod([s, y + 0.09, 0.12], [s, y + 0.16, 0.12], 0.085, f.color, 4, 0.015);
    w.rod([s, y - 0.12, 0.12], [s, y - 0.1, 0.12], 0.04, f.color, 4, 0.052);
    const g = new OnWall(glow, f);
    g.rod([s, y - 0.1, 0.12], [s, y + 0.09, 0.12], 0.05, [1, 0.82, 0.6], 4, 0.072);
  }
}

/** A downpipe: a round one where the model has a square one, held to the wall by brackets, its lengths socketed, a shoe at its foot. */
function pipe(shape: Shape, p: PipeSpot): void {
  const w = new OnWall(shape, { nx: p.nx, nz: p.nz, ax: p.nz, az: -p.nx, off: p.x * p.nx + p.z * p.nz });
  const s = p.x * p.nz - p.z * p.nx;
  const r = p.square ? p.r + 0.002 : p.r;
  if (p.square) w.rod([s, p.y0, 0], [s, p.y1, 0], r, p.color, 14);
  if (p.bend) {
    const { out, up, gutter: rim } = p.bend;
    w.rod([s, p.y1 - 0.03, 0], [s, p.y1 + up, out], r, p.color, 14);
    w.rod([s, p.y1 + up - 0.03, out], [s, rim, out], r, p.color, 14);
    for (const [y, d] of [[p.y1 - 0.03, 0], [p.y1 + up + 0.02, out]]) w.rod([s, y - 0.025, d], [s, y + 0.025, d], r + 0.005, times(p.color, 0.95), 14); // the bends' sockets
  }
  const high = p.y1 - p.y0;
  const steps = Math.max(2, Math.round(high / 1.7));
  for (let k = 0; k < steps; k++) {
    const y = p.y0 + 0.35 + ((high - 0.6) * k) / (steps - 1);
    w.rod([s, y - 0.013, 0], [s, y + 0.013, 0], r + 0.005, times(p.color, 0.85), 14);
    if (p.wall > r) w.box(s - 0.012, s + 0.012, y - 0.012, y + 0.012, -p.wall, -r * 0.5, times(p.color, 0.8));
    for (const e of [-1, 1]) w.box(s + e * (r + 0.011) - 0.008, s + e * (r + 0.011) + 0.008, y - 0.012, y + 0.012, -0.006, 0.006, times(p.color, 0.85));
  }
  if (high > 2.4) w.rod([s, p.y0 + high * 0.62, 0], [s, p.y0 + high * 0.62 + 0.07, 0], r + 0.004, p.color, 14); // a socket where two lengths meet
}

/** A gutter's rolled rim along its top edges and the joints between its lengths (no straps: from the street they read as ticks). */
function gutter(shape: Shape, g: GutterSpot): void {
  const len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
  const [ax, az] = [(g.b[0] - g.a[0]) / len, (g.b[1] - g.a[1]) / len];
  for (const side of [1, -1]) {
    const [nx, nz] = [-az * side, ax * side];
    const q = { nx, nz, ax, az, off: g.a[0] * nx + g.a[1] * nz };
    const w = new OnWall(shape, q);
    const s0 = g.a[0] * ax + g.a[1] * az;
    w.rod([s0 - 0.004, g.y1 - 0.004, g.half - 0.004], [s0 + len + 0.004, g.y1 - 0.004, g.half - 0.004], 0.012, times(g.color, 1.04), 8);
    for (let s = 3; s < len - 1; s += 3) w.box(s0 + s - 0.035, s0 + s + 0.035, g.y0 - 0.006, g.y1 - 0.012, g.half - 0.02, g.half + 0.0065, times(g.color, 0.95));
  }
}

/** A mesh's triangles in the world, with a colour each (its corners' own, times its material's). */
function trisOf(meshes: THREE.Mesh[]): Tris {
  const pos: number[] = [];
  const col: number[] = [];
  const v = new THREE.Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const p = g.attributes.position;
    const c = g.attributes.color;
    const tint = (mesh.material as THREE.MeshStandardMaterial).color;
    const count = g.index ? g.index.count : p.count;
    for (let i = 0; i < count; i++) {
      const k = g.index ? g.index.getX(i) : i;
      v.fromBufferAttribute(p, k).applyMatrix4(mesh.matrixWorld);
      pos.push(v.x, v.y, v.z);
      if (i % 3 === 0) col.push(...(c ? [c.getX(k) * tint.r, c.getY(k) * tint.g, c.getZ(k) * tint.b] : [tint.r, tint.g, tint.b]));
    }
  }
  return { pos: Float32Array.from(pos), col: Float32Array.from(col) };
}

// The meshes by what they hold (tools/village_houses_kit.py, molenhoek.py, town/town.py, homestreet): the glass over a
// made-up room, what may lie before it, the doors' leaves, the walls. A house you walk into has its ground floor's own
// glass and leaves (`_in`, `shut_`), which its inside takes over: those are left alone.
const GLASS = /^(vh|mh|near|hs)_glass$/;
const COVERS = /^(vh_frames_small|vh_metal_small|vh_trim|mh_detail|mh_panel|near_trim|hs_trim)$/;
const LEAVES = /^(vh_trim|mh_panel|near_trim|hs_trim|hs_wood)$/;
const WALLS = /^(vh_(brick|wall|render|plaster|painted|stone|clad|boards)\w*|mh_(brick|render|stone)|near_(brick|render)|hs_(brick_\w+|render|wood))$/;

export class HouseDetail {
  readonly group = new THREE.Group();
  private squares = new Map<string, Square>();
  private material = sunOnWalls(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }));
  private lit = new THREE.MeshStandardMaterial({ color: '#d9d4c8', roughness: 0.5, emissive: '#ffc983', emissiveIntensity: 0 });

  constructor() {
    this.group.name = 'house_detail';
    reflectionSkips.objects.add(this.group); // a centimetre's relief doesn't show in a reflection
  }

  /** Read the house models (`roots`) a few milliseconds at a time and compile the two materials; then `update` may run. */
  async prepare(roots: THREE.Object3D[], compile: (root: THREE.Object3D) => Promise<unknown>): Promise<void> {
    for (const r of roots) {
      this.read(r);
      await soon(); // in a hidden tab too (src/pause.ts)
    }
    const shape = new Shape(0, 0, 0);
    shape.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], DARK);
    const sample = new THREE.Group().add(shape.mesh(this.material)!, shape.mesh(this.lit)!);
    await compile(sample);
    sample.children.forEach((m) => (m as THREE.Mesh).geometry.dispose());
  }

  private square(q: Plane, s: number): Square {
    const x = q.ax * s + q.nx * q.off, z = q.az * s + q.nz * q.off;
    const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    const key = `${i},${j}`;
    let sq = this.squares.get(key);
    if (!sq) this.squares.set(key, (sq = { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, windows: [], doors: [], fixtures: [], pipes: [], gutters: [], mesh: null, glow: null }));
    return sq;
  }

  addWindow(w: WindowSpot): void {
    this.square(w, (w.s0 + w.s1) / 2).windows.push(w);
  }

  addDoor(door: DoorSpot, panes: WindowSpot[]): void {
    this.square(door, (door.s0 + door.s1) / 2).doors.push({ door, panes });
  }

  addPipe(p: PipeSpot): void {
    this.square({ nx: 1, nz: 0, ax: 0, az: 1, off: p.x }, p.z).pipes.push(p);
  }

  addGutter(g: GutterSpot): void {
    this.square({ nx: 1, nz: 0, ax: 0, az: 1, off: (g.a[0] + g.b[0]) / 2 }, (g.a[1] + g.b[1]) / 2).gutters.push(g);
  }

  /** What the open-data houses left since the last time (world/surroundings.ts, as their tiles are built). */
  private collect(): void {
    const { windows, doors, pipes, gutters } = houseSpots;
    if (!windows.length && !doors.length && !pipes.length && !gutters.length) return;
    for (const w of windows) this.addWindow(w);
    for (const d of doors) this.addDoor(d.door, d.panes);
    for (const p of pipes) this.addPipe(p);
    for (const g of gutters) this.addGutter(g);
    windows.length = doors.length = pipes.length = gutters.length = 0;
  }

  /** A house model's windows and doors, once it stands in its place (call once, before its geometry is on the chip). */
  read(root: THREE.Object3D): void {
    root.updateWorldMatrix(true, true);
    const pick = new Map<RegExp, THREE.Mesh[]>([[GLASS, []], [COVERS, []], [LEAVES, []], [WALLS, []]]);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = mesh.name.replace(/^(home|bungalow)_/, '').replace(/(_[ewm])?(_\d+)?$/, '');
      for (const [re, list] of pick) if (re.test(name) || re.test((mesh.material as THREE.Material).name)) list.push(mesh);
    });
    if (!pick.get(GLASS)!.length) return;
    const small = trisOf(pick.get(COVERS)!);
    const covers = new RectField(small);
    const walls = new WallField();
    walls.add(trisOf(pick.get(WALLS)!));
    const rain = rainGoodsOf(small, walls);
    for (const p of rain.pipes) this.addPipe(p);
    for (const g of rain.gutters) this.addGutter(g);
    const windows = windowsOf(trisOf(pick.get(GLASS)!), covers);
    const baked = pick.get(LEAVES)!.some((m) => m.geometry.hasAttribute('uv1')); // a street's leaves carry their bake's shade, deep in their reveal
    const doors = doorsOf(new RectField(trisOf(pick.get(LEAVES)!)), covers);
    const used = new Set<WindowSpot>();
    for (const d of doors) {
      if (baked) d.color = times(d.color, 0.6);
      const panes: WindowSpot[] = [];
      for (const own of windows) {
        if (own.nx * d.nx + own.nz * d.nz < 0.999) continue;
        const w = seenFrom(own, d);
        if (w.d < -0.002 || w.d > 0.04 || w.s0 < d.s0 - 0.02 || w.s1 > d.s1 + 0.02 || w.y0 < d.y0 - 0.02 || w.y1 > d.y1 + 0.02) continue;
        panes.push(w);
        used.add(own);
      }
      this.addDoor(d, panes);
      this.beside(d, covers, walls);
    }
    for (const w of windows) {
      if (used.has(w) || w.inDoor) continue;
      this.addWindow(w);
      this.vent(w, covers, walls);
    }
  }

  /** Whether a spot of the wall is free: the wall runs on there at one depth and nothing hangs on it. Its depth, or null. */
  private free(q: Plane, s0: number, s1: number, y0: number, y1: number, covers: RectField, walls: WallField): number | null {
    let d: number | null = null;
    for (const [s, y] of [[s0, y0], [s1, y0], [s1, y1], [s0, y1], [(s0 + s1) / 2, (y0 + y1) / 2]]) {
      const a = walls.at(q, s, y, -0.05, 0.4);
      if (a === null || (d !== null && Math.abs(a - d) > 0.02)) return null;
      d = a;
    }
    return covers.before({ ...q, s0, s1, y0, y1 }, d! + 0.001, d! + 0.5).length ? null : d;
  }

  private beside(d: DoorSpot, covers: RectField, walls: WallField): void {
    const key = stable(d.off, d.s0, d.y0, 3);
    const order = key < 0.5 ? [1, -1] : [-1, 1];
    const at = (side: number, gap: number) => (side > 0 ? d.s1 + gap : d.s0 - gap);
    const put = (kind: Fixture['kind'], s: number, y: number, depth: number, color: RGB) => {
      const f: Fixture = { ax: d.ax, az: d.az, nx: d.nx, nz: d.nz, off: d.off + depth, kind, s, y, color };
      this.square(f, s).fixtures.push(f);
    };
    if (stable(d.off, d.s0, 5) < 0.6) {
      for (const side of order) {
        const [s, y] = [at(side, 0.38), d.y0 + 1.95];
        const wall = this.free(d, s - 0.14, s + 0.14, y - 0.2, y + 0.25, covers, walls);
        if (wall === null) continue;
        put(stable(d.off, d.s0, 7) < 0.5 ? 'lamp' : 'lantern', s, y, wall, stable(d.off, d.s0, 9) < 0.7 ? DARK : times(ALU, 0.7));
        break;
      }
    }
    for (const side of [...order].reverse()) {
      const [s, y] = [at(side, 0.24), d.y0 + 1.25];
      const wall = this.free(d, s - 0.06, s + 0.06, y - 0.08, y + 0.08, covers, walls);
      if (wall === null) continue;
      put('bell', s, y, wall, stable(d.off, 11) < 0.5 ? times(ALU, 1.1) : [0.6, 0.59, 0.56]);
      break;
    }
  }

  /** Now and then a vent in the wall beside a window: an extractor fan's. */
  private vent(w: WindowSpot, covers: RectField, walls: WallField): void {
    const key = stable(w.off, w.s0, w.y0, 13);
    if (key > 0.14 || w.y1 - w.y0 > 1.6) return;
    const [s, y] = [key < 0.07 ? w.s1 + 0.4 : w.s0 - 0.4, w.y1 - 0.02];
    const wall = this.free(w, s - 0.16, s + 0.16, y - 0.16, y + 0.16, covers, walls);
    if (wall === null) return;
    const color: RGB = key % 0.02 < 0.01 ? [0.62, 0.61, 0.58] : [0.17, 0.12, 0.09];
    const f: Fixture = { ax: w.ax, az: w.az, nx: w.nx, nz: w.nz, off: w.off + wall, kind: 'vent', s, y, color };
    this.square(f, s).fixtures.push(f);
  }

  /** Every frame: at most one square built, the nearest first; those far off dropped. */
  update(eye: THREE.Vector3, on: boolean): void {
    this.group.visible = on;
    this.lit.emissiveIntensity = 3 * mood.night * powerLeft.value;
    this.collect();
    let next: Square | null = null;
    let least = NEAR;
    for (const q of this.squares.values()) {
      const far = Math.hypot(Math.max(0, Math.abs(eye.x - q.x) - CELL / 2), Math.max(0, Math.abs(eye.z - q.z) - CELL / 2));
      if (q.mesh && (!on || far > FAR)) {
        for (const m of [q.mesh, q.glow]) {
          if (!m) continue;
          this.group.remove(m);
          m.geometry.dispose();
        }
        q.mesh = q.glow = null;
      } else if (on && !q.mesh && far < least) {
        least = far;
        next = q;
      }
    }
    if (next) this.build(next);
  }

  private build(q: Square): void {
    const y = q.windows[0]?.y0 ?? q.doors[0]?.door.y0 ?? q.pipes[0]?.y0 ?? q.gutters[0]?.y0 ?? 0;
    const shape = new Shape(q.x, y, q.z);
    const glow = new Shape(q.x, y, q.z);
    for (const w of q.windows) window(shape, w);
    for (const d of q.doors) door(shape, d.door, d.panes);
    for (const f of q.fixtures) fixture(shape, glow, f);
    for (const p of q.pipes) pipe(shape, p);
    for (const g of q.gutters) gutter(shape, g);
    q.mesh = shape.mesh(this.material);
    q.glow = glow.mesh(this.lit);
    if (q.mesh) this.group.add(q.mesh);
    else q.mesh = new THREE.Mesh(); // nothing to draw here: not asked again each frame
    if (q.glow) this.group.add(q.glow);
  }

  /** For the checks: the squares, how many stand, their triangles. */
  stats(): { squares: number; built: number; triangles: number; windows: number; doors: number; fixtures: number; pipes: number; gutters: number } {
    const all = [...this.squares.values()];
    return {
      squares: all.length, built: all.filter((q) => q.mesh).length,
      triangles: all.reduce((s, q) => s + (q.mesh?.geometry.attributes.position?.count ?? 0) / 3, 0),
      windows: all.reduce((s, q) => s + q.windows.length, 0), doors: all.reduce((s, q) => s + q.doors.length, 0), fixtures: all.reduce((s, q) => s + q.fixtures.length, 0),
      pipes: all.reduce((s, q) => s + q.pipes.length, 0), gutters: all.reduce((s, q) => s + q.gutters.length, 0),
    };
  }
}

/** The page's one set: the models (main.ts) and the open-data houses (world/surroundings.ts) add theirs to it. */
export const houseDetail = new HouseDetail();
