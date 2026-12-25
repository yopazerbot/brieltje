import { smoothSlope, terrain } from './terrain';

/**
 * Paving, gravel, fields, the woods' floor and the streets' strips laid on the relief, in as few triangles as keep them
 * close to it, and without a slit between neighbours.
 *
 * The lawn is two flat triangles per 4 m square (world/terrain.ts). A cover lies only 1 to 3 cm over it, so where the
 * lawn bends the cover must bend too, or the grass rises through it. Until 25 Dec 2026 a triangle that didn't lie close
 * enough was cut into every half square under it at once, and the woods' floor always was: 660,000 triangles over the
 * village. A piece left whole beside one that was cut lay up to 5 cm off it (30 cm in a field), and the lawn showed
 * through the slit between them as a thin green line.
 *
 * Now every edge is settled first, by itself: it gets a corner where the relief strays too far from the straight line,
 * the farthest place first, until it is close enough. Two pieces that share an edge so give it the same corners, and
 * nothing gapes between them. Then a piece is filled with triangles; only where the relief inside it strays too far is
 * it cut, along the crease where that is; the corner such a cut puts on an edge, the triangle on the other side gets too.
 * Corners are the relief's own, to the last bit the same in both neighbours, so equal ones can be drawn as one.
 */

/** A corner of a laid cover: its place on the plan, its height (the relief's with its lift), and its lift. */
export interface Laid {
  x: number;
  z: number;
  y: number;
  lift: number;
  /** Where a crease was cut across an edge: that edge */
  side?: Side;
}

/** An edge between two corners that creases were cut across, by the pieces on either side of it: the corners put on it there. */
interface Side {
  a: Laid;
  b: Laid;
  on: Laid[];
}

/** How far the relief may rise over a cover's plane (it would show through) and fall away under it (the cover floats), in metres. */
export interface Fit {
  rise: number;
  fall: number;
}

type Pt = [number, number];
type Emit = (a: Laid, b: Laid, c: Laid) => void;

const { x0: X0, z0: Z0, step: STEP } = terrain;
/** Corners are set on a grid this fine (a millimetre), which a 32-bit number holds exactly all over the map. */
const FINE = 1024;
/** Metres within which another piece's corner lies on an edge. */
const ON = 0.0015;
/** Pieces wider than this many metres are halved before they are looked at closer. */
const WIDE = 5 * STEP;
/** Square metres that count as none. */
const NONE = 1e-6;
/** A piece narrower than this many metres isn't laid (what is left of a triangle cut along its side). */
const THIN = 0.001;
/** The most corners a piece is filled from as it is; one with more is cut in two. */
const MOST = 48;

/** A corner on the relief. */
function onRelief(x: number, z: number, lift: number): Laid {
  return { x, z, y: terrain.height(x, z) + lift, lift };
}

/** Twice the area of a, b, c on the plan: over 0 when they face up in this order. */
const turn = (a: Laid, b: Laid, c: Laid): number => (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);

// ---------------------------------------------------------------- how far the relief strays from an edge

let fit: Fit = { rise: 0.01, fall: 0.02 };
/** What `stray` found: how far the relief goes over what is allowed (1: just as far), where along the edge, and on which crease. */
let most = 0;
let where = 0;
/** 0: a line of one x, 1: of one z, 2: a diagonal (x - z). */
let crease = 0;
let line = 0;

/** How much of what is allowed the relief's height `d` over a cover takes up. */
const share = (d: number): number => (d > 0 ? d / fit.rise : -d / fit.fall);

function along(a: Laid, b: Laid, f0: number, f1: number, kind: number): void {
  if (f0 === f1) return;
  const last = Math.max(f0, f1) - 1e-6;
  for (let k = Math.floor(Math.min(f0, f1) + 1e-6) + 1; k < last; k++) {
    const t = (k - f0) / (f1 - f0);
    const s = share(terrain.height(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) + a.lift + (b.lift - a.lift) * t - (a.y + (b.y - a.y) * t));
    if (s > most) {
      most = s;
      where = t;
      crease = kind;
      line = k;
    }
  }
}

/** How far the relief strays from the straight line a to b: at most at one of the creases it crosses. */
function stray(a: Laid, b: Laid): void {
  most = 0;
  const ax = (a.x - X0) / STEP, az = (a.z - Z0) / STEP, bx = (b.x - X0) / STEP, bz = (b.z - Z0) / STEP;
  along(a, b, ax, bx, 0);
  along(a, b, az, bz, 1);
  along(a, b, ax - az, bx - bz, 2);
}

/** The corners the edge a to b needs between them, put on `out` in order. The same for both pieces along it: always worked out from its lower x. */
function settle(a: Laid, b: Laid, out: Laid[]): void {
  const back = a.x > b.x || (a.x === b.x && a.z > b.z);
  const from = out.length;
  if (back) between(b, a, out);
  else between(a, b, out);
  if (back) for (let i = from, j = out.length - 1; i < j; i++, j--) [out[i], out[j]] = [out[j], out[i]];
}

function between(a: Laid, b: Laid, out: Laid[]): void {
  stray(a, b);
  if (most <= 1) return;
  const t = where;
  const c = onRelief(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.lift + (b.lift - a.lift) * t);
  between(a, c, out);
  out.push(c);
  between(c, b, out);
}

// ---------------------------------------------------------------- a piece

/** The lift over a piece: L + gx * x + gz * z. */
interface Slope {
  l: number;
  gx: number;
  gz: number;
}

// The relief's grid points inside the piece at hand: x, z and the height a cover would have there.
const nodeX: number[] = [];
const nodeZ: number[] = [];
const nodeY: number[] = [];

function nodesIn(p: Laid[], lift: Slope): void {
  nodeX.length = nodeZ.length = nodeY.length = 0;
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const c of p) {
    if (c.x < x0) x0 = c.x;
    if (c.x > x1) x1 = c.x;
    if (c.z < z0) z0 = c.z;
    if (c.z > z1) z1 = c.z;
  }
  for (let j = Math.ceil((z0 - Z0) / STEP); Z0 + j * STEP < z1; j++) {
    for (let i = Math.ceil((x0 - X0) / STEP); X0 + i * STEP < x1; i++) {
      const x = X0 + i * STEP;
      const z = Z0 + j * STEP;
      let inside = true;
      for (let k = 0; k < p.length && inside; k++) {
        const a = p[k];
        const b = p[k + 1 === p.length ? 0 : k + 1];
        inside = (b.z - a.z) * (x - a.x) - (b.x - a.x) * (z - a.z) > 1e-3;
      }
      if (!inside) continue;
      nodeX.push(x);
      nodeZ.push(z);
      nodeY.push(terrain.height(x, z) + lift.l + lift.gx * x + lift.gz * z);
    }
  }
}

/** The grid point inside a, b, c that strays most (its number, or -1), and how much, in `most`. */
function nodeIn(a: Laid, b: Laid, c: Laid): number {
  const all = turn(a, b, c);
  let at = -1;
  most = 0;
  for (let k = 0; k < nodeX.length; k++) {
    const [x, z] = [nodeX[k], nodeZ[k]];
    const wc = ((b.z - a.z) * (x - a.x) - (b.x - a.x) * (z - a.z)) / all;
    if (wc < 0) continue;
    const wa = ((c.z - b.z) * (x - b.x) - (c.x - b.x) * (z - b.z)) / all;
    const wb = 1 - wa - wc;
    if (wa < 0 || wb < 0) continue;
    const s = share(nodeY[k] - (a.y * wa + b.y * wb + c.y * wc));
    if (s > most) {
      most = s;
      at = k;
    }
  }
  return at;
}

const diagonals = new Float64Array(MOST * MOST);
const left: number[] = [];
const cost: number[] = [];
/** The triangles found for the piece at hand: three corner numbers each. */
const found: number[] = [];

/**
 * Triangles for a piece whose edges are settled, on `found`: ear by ear, the ear with the shortest new side of those
 * that lie close enough. False if some don't: then `crease` and `line` say where the relief strays most.
 */
function fill(p: Laid[]): boolean {
  const n = p.length;
  found.length = 0;
  if (n === 3 && !nodeX.length) {
    found.push(0, 1, 2);
    return true;
  }
  diagonals.fill(-1, 0, n * n);
  left.length = cost.length = 0;
  let area = 0;
  for (let k = 0; k < n; k++) {
    left.push(k);
    if (k > 1) area += turn(p[0], p[k - 1], p[k]);
  }
  /** What the ear at place k of `left` costs: its new side's length if it lies close enough, else more the farther it strays. */
  const ear = (k: number): number => {
    const m = left.length;
    const [i, j, l] = [left[(k + m - 1) % m], left[k], left[(k + 1) % m]];
    const [a, b, c] = [p[i], p[j], p[l]];
    const size = turn(a, b, c);
    const long = (c.x - a.x) ** 2 + (c.z - a.z) ** 2;
    const thin = NONE + THIN * Math.sqrt(long);
    if (size <= thin || (m > 3 && area - size <= thin)) return Infinity; // it, or what it leaves, is a needle
    let s = 0;
    if (m > 3) {
      s = diagonals[i * n + l];
      if (s < 0) {
        stray(a, c);
        s = diagonals[i * n + l] = diagonals[l * n + i] = most;
      }
    }
    if (nodeX.length) {
      nodeIn(a, b, c);
      s = Math.max(s, most);
    }
    return s <= 1 ? long * 1e-7 : s;
  };
  for (let k = 0; k < n; k++) cost.push(ear(k));
  let worst = 1;
  let [wa, wb, wc] = [-1, -1, -1];
  while (left.length >= 3) {
    let best = 0;
    for (let k = 1; k < left.length; k++) if (cost[k] < cost[best]) best = k;
    if (cost[best] === Infinity) {
      ladder(p); // a needle
      break;
    }
    const m = left.length;
    const [i, j, l] = [left[(best + m - 1) % m], left[best], left[(best + 1) % m]];
    found.push(i, j, l);
    if (cost[best] > worst) {
      worst = cost[best];
      [wa, wb, wc] = [i, j, l];
    }
    if (m === 3) break;
    area -= turn(p[i], p[j], p[l]);
    left.splice(best, 1);
    cost.splice(best, 1);
    const at = best % left.length;
    cost[at] = ear(at);
    const before = (at + left.length - 1) % left.length;
    cost[before] = ear(before);
  }
  if (wa < 0) return true;
  // The crease where the worst of them strays most.
  const at = nodeIn(p[wa], p[wb], p[wc]);
  const inside = most;
  stray(p[wa], p[wc]);
  if (inside >= most && at >= 0) heaviest(nodeX[at], nodeZ[at]);
  return false;
}

/**
 * The corners in `left` as triangles between the piece's two long sides, each side's next corner in turn: for a needle, whose
 * neighbours follow the relief along both sides, and so must it.
 */
function ladder(p: Laid[]): void {
  const n = left.length;
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const k of left) [x0, x1, z0, z1] = [Math.min(x0, p[k].x), Math.max(x1, p[k].x), Math.min(z0, p[k].z), Math.max(z1, p[k].z)];
  const far = (k: number): number => (x1 - x0 > z1 - z0 ? p[left[k]].x : p[left[k]].z);
  let [first, last] = [0, 0];
  for (let k = 1; k < n; k++) {
    if (far(k) < far(first)) first = k;
    if (far(k) > far(last)) last = k;
  }
  for (let i = (first + 1) % n, j = first; (i + 1) % n !== j; ) {
    const [on, back] = [(i + 1) % n, (j + n - 1) % n];
    const ahead = j === last || (i !== last && far(on) <= far(back));
    const [a, b, c] = ahead ? [left[j], left[i], left[on]] : [left[back], left[j], left[i]];
    if (turn(p[a], p[b], p[c]) > NONE) found.push(a, b, c);
    if (ahead) i = on;
    else j = back;
  }
}

/** Of the three creases that meet at a grid point, the one the relief bends most over. */
function heaviest(x: number, z: number): void {
  const i = Math.min(terrain.nx - 2, Math.max(1, Math.round((x - X0) / STEP)));
  const j = Math.min(terrain.nz - 2, Math.max(1, Math.round((z - Z0) / STEP)));
  const { at } = terrain;
  const h = at(i, j), e = at(i + 1, j), n = at(i, j + 1), w = at(i - 1, j), s = at(i, j - 1), up = at(i + 1, j + 1), down = at(i - 1, j - 1);
  // The slope on one side less the slope on the other, over the line's two stretches from here.
  const bendX = Math.abs(up - n - h + w) + Math.abs(e - h - s + down);
  const bendZ = Math.abs(up - e - h + s) + Math.abs(n - h - w + down);
  const bendD = Math.SQRT2 * (Math.abs(e + n - h - up) + Math.abs(s + w - down - h));
  crease = bendX >= bendZ && bendX >= bendD ? 0 : bendZ >= bendD ? 1 : 2;
  line = crease === 0 ? i : crease === 1 ? j : i - j;
}

/** How far a corner lies beside a crease (metres, with its side as the sign). */
function beside(c: Laid, kind: number, k: number): number {
  return (kind === 0 ? c.x - X0 : kind === 1 ? c.z - Z0 : c.x - X0 - (c.z - Z0)) - k * STEP;
}

/** The edges of the cover at hand that creases were cut across, by the place of their first corner (the one of lower x). */
const sides = new Map<number, Side[]>();
const place = (c: Laid): number => Math.round((c.x + 2048) * 4096) * 16777216 + Math.round((c.z + 2048) * 4096);

/** The edge that a to b is (a part of), if a crease was cut across it; `make`: else made one. */
function sideOf(a: Laid, b: Laid, make: true): Side;
function sideOf(a: Laid, b: Laid, make?: false): Side | undefined;
function sideOf(a: Laid, b: Laid, make = false): Side | undefined {
  // From a corner such a cut made to another of the same edge, or to its end.
  if (a.side && (a.side === b.side || a.side.a === b || a.side.b === b || same(a.side.a, b) || same(a.side.b, b))) return a.side;
  if (b.side && (same(b.side.a, a) || same(b.side.b, a))) return b.side;
  const [c, d] = a.x < b.x || (a.x === b.x && a.z < b.z) ? [a, b] : [b, a];
  const key = place(c);
  const from = sides.get(key);
  let side = from?.find((q) => same(q.a, c) && same(q.b, d));
  if (side || !make) return side;
  side = { a: c, b: d, on: [] };
  if (from) from.push(side);
  else sides.set(key, [side]);
  return side;
}

const same = (a: Laid, b: Laid): boolean => a.x === b.x && a.z === b.z;

/** The corner where a crease crosses the edge a to b, `t` of the way: on the straight line, where the neighbour's edge runs too. The same one for both. */
function crossing(a: Laid, b: Laid, t: number): Laid {
  const side = sideOf(a, b, true);
  const [x, z] = [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t];
  const known = side.on.find((c) => Math.abs(c.x - x) < ON && Math.abs(c.z - z) < ON);
  if (known) return known;
  const c: Laid = { x, z, y: a.y + (b.y - a.y) * t, lift: a.lift + (b.lift - a.lift) * t, side };
  side.on.push(c);
  return c;
}

/** The corners on the edge a to b that the piece on its other side cut there, from a to b. */
function missing(a: Laid, b: Laid): Laid[] {
  const side = sideOf(a, b);
  if (!side) return [];
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const far = (c: Laid) => (c.x - a.x) * dx + (c.z - a.z) * dz;
  const long = far(b);
  return side.on.filter((c) => c !== a && c !== b && far(c) > 0 && far(c) < long).sort((c, d) => far(c) - far(d));
}

/** A triangle, cut to the corners its neighbours have on its edges. */
function whole(a: Laid, b: Laid, c: Laid, emit: Emit): void {
  for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]]) {
    const on = missing(p, q);
    if (!on.length) continue;
    const m = on[on.length >> 1];
    whole(p, m, r, emit);
    whole(m, q, r, emit);
    return;
  }
  emit(a, b, c);
}

/** A piece cut in two along a crease, the new edge settled once for both; null if the crease only runs along its side. */
function cutAlong(p: Laid[], kind: number, k: number): [Laid[], Laid[]] | null {
  // Its corners with those where the crease crosses its edges, and which side of the crease each is on.
  const ring: Laid[] = [];
  const side: number[] = [];
  let a = p[p.length - 1];
  let d0 = beside(a, kind, k);
  for (const b of p) {
    const d1 = beside(b, kind, k);
    if ((d0 > ON && d1 < -ON) || (d0 < -ON && d1 > ON)) {
      ring.push(crossing(a, b, d0 / (d0 - d1)));
      side.push(0);
    }
    ring.push(b);
    side.push(d1 > ON ? 1 : d1 < -ON ? -1 : 0);
    a = b;
    d0 = d1;
  }
  // Round from the first corner on one side: that side's, then the one on the crease that ends them; the rest is the other half.
  const n = ring.length;
  let first = -1;
  for (let i = 0; i < n && first < 0; i++) if (side[i] === 1 && side[(i + n - 1) % n] !== 1) first = i;
  if (first < 0 || !side.includes(-1)) return null;
  const one: Laid[] = [ring[(first + n - 1) % n]];
  let i = first;
  for (; side[i % n] === 1; i++) one.push(ring[i % n]);
  one.push(ring[i % n]);
  const two: Laid[] = [];
  for (; i < first + n; i++) two.push(ring[i % n]);
  const [from, to] = [two[0], two[two.length - 1]];
  if (from === to) return null;
  const mid: Laid[] = [];
  settle(from, to, mid);
  for (const c of mid) one.push(c);
  for (let q = mid.length - 1; q >= 0; q--) two.push(mid[q]);
  return [one, two];
}

function layPiece(p: Laid[], lift: Slope, emit: Emit, depth: number): void {
  if (p.length < 3) return;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const c of p) {
    if (c.x < x0) x0 = c.x;
    if (c.x > x1) x1 = c.x;
    if (c.z < z0) z0 = c.z;
    if (c.z > z1) z1 = c.z;
  }
  const long = Math.max(x1 - x0, z1 - z0);
  let halves: [Laid[], Laid[]] | null = null;
  if (long > WIDE || (p.length > MOST && long > STEP)) {
    const kind = x1 - x0 > z1 - z0 ? 0 : 1;
    halves = cutAlong(p, kind, Math.round((kind ? (z0 + z1) / 2 - Z0 : (x0 + x1) / 2 - X0) / STEP));
  }
  if (!halves && p.length > MOST) {
    // So many corners in so little room (not seen in the village).
    found.length = left.length = 0;
    for (let k = 0; k < p.length; k++) left.push(k);
    ladder(p);
  } else if (!halves) {
    nodesIn(p, lift);
    if (!fill(p) && depth < 60) halves = cutAlong(p, crease, line);
  }
  if (halves) {
    layPiece(halves[0], lift, emit, depth + 1);
    layPiece(halves[1], lift, emit, depth + 1);
    return;
  }
  for (let k = 0; k < found.length; k += 3) emit(p[found[k]], p[found[k + 1]], p[found[k + 2]]);
}

// ---------------------------------------------------------------- what comes in

/** The lift over a triangle (or any piece, by three of its corners that aren't in line), as a plane. */
function slopeOf(a: Laid, b: Laid, c: Laid): Slope {
  if (a.lift === b.lift && b.lift === c.lift) return { l: a.lift, gx: 0, gz: 0 };
  const det = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
  const gx = ((b.lift - a.lift) * (c.z - a.z) - (c.lift - a.lift) * (b.z - a.z)) / det;
  const gz = ((c.lift - a.lift) * (b.x - a.x) - (b.lift - a.lift) * (c.x - a.x)) / det;
  return { l: a.lift - gx * a.x - gz * a.z, gx, gz };
}

/** The outline a piece's corners make, each edge settled. */
function settled(p: Laid[]): Laid[] {
  const out: Laid[] = [];
  for (let k = 0; k < p.length; k++) {
    out.push(p[k]);
    settle(p[k], p[k + 1 === p.length ? 0 : k + 1], out);
  }
  return out;
}

/**
 * One triangle of a surface whose lift differs from corner to corner (a street's camber), on the relief. `emit` gets the
 * triangles, facing the way it did. A neighbour with the same corners and lifts along their shared edge meets it without a slit.
 */
export function layTriangle(t: Pt[], lift: [number, number, number], how: Fit, emit: Emit): void {
  fit = how;
  const p = t.map(([x, z], k) => onRelief(x, z, lift[k]));
  const size = turn(p[0], p[1], p[2]);
  if (Math.abs(size) <= NONE) return;
  const up = size > 0;
  if (!up) [p[1], p[2]] = [p[2], p[1]];
  matched((lay) => layPiece(settled(p), slopeOf(p[0], p[1], p[2]), lay, 0), up ? emit : (a, b, c) => emit(a, c, b));
}

/** What `work` lays, its triangles cut to the corners the ones beside them have. */
function matched(work: (lay: Emit) => void, emit: Emit): void {
  const laid: Laid[] = [];
  work((a, b, c) => laid.push(a, b, c));
  const cut = sides.size > 0;
  for (let k = 0; k < laid.length; k += 3) {
    if (cut) whole(laid[k], laid[k + 1], laid[k + 2], emit);
    else emit(laid[k], laid[k + 1], laid[k + 2]);
  }
  sides.clear();
}

/**
 * The convex pieces of one cover (what its claims left of it: world/groundLayers.ts), all `lift` over the relief. A corner of one
 * piece on another's edge is put in that edge too, so they meet corner to corner. `emit` gets the triangles, facing up.
 */
export function layPieces(pieces: Pt[][], lift: number, how: Fit, emit: Emit): void {
  fit = how;
  // Every corner once, however many pieces it has.
  const known = new Map<number, Laid>();
  const at = (x: number, z: number): Laid => {
    const i = Math.round(x * FINE), j = Math.round(z * FINE);
    const key = (i + 8388608) * 16777216 + j + 8388608;
    let c = known.get(key);
    if (!c) known.set(key, (c = onRelief(i / FINE, j / FINE, lift)));
    return c;
  };
  const sheets: Laid[][] = [];
  for (const piece of pieces) {
    const p: Laid[] = [];
    for (const [x, z] of piece) {
      const c = at(x, z);
      if (c !== p[p.length - 1] && c !== p[0]) p.push(c);
    }
    let area = 0;
    let long = 0;
    for (let k = 1; k < p.length; k++) {
      if (k > 1) area += turn(p[0], p[k - 1], p[k]);
      long = Math.max(long, Math.abs(p[k].x - p[k - 1].x), Math.abs(p[k].z - p[k - 1].z));
    }
    if (Math.abs(area) <= NONE + THIN * long) continue;
    if (area < 0) p.reverse();
    sheets.push(p);
  }
  const corners = pieces.length > 1 ? [...known.values()].sort((a, b) => a.x - b.x) : [];
  const flat: Slope = { l: lift, gx: 0, gz: 0 };
  matched((lay) => {
    for (const p of sheets) layPiece(settled(corners.length ? withNeighbours(p, corners) : p), flat, lay, 0);
  }, emit);
}

/** A piece's outline with the corners of others that lie on its edges (`corners`, by their x). */
function withNeighbours(p: Laid[], corners: Laid[]): Laid[] {
  const out: Laid[] = [];
  for (let k = 0; k < p.length; k++) {
    const a = p[k];
    const b = p[k + 1 === p.length ? 0 : k + 1];
    out.push(a);
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const long = Math.hypot(dx, dz);
    const [x0, x1] = [Math.min(a.x, b.x) - ON, Math.max(a.x, b.x) + ON];
    let [lo, hi] = [0, corners.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (corners[mid].x < x0) lo = mid + 1;
      else hi = mid;
    }
    const on: [number, Laid][] = [];
    for (; lo < corners.length && corners[lo].x <= x1; lo++) {
      const c = corners[lo];
      if (c === a || c === b) continue;
      const s = ((c.x - a.x) * dx + (c.z - a.z) * dz) / long;
      if (s < 2 * ON || s > long - 2 * ON || Math.abs((c.x - a.x) * dz - (c.z - a.z) * dx) > ON * long) continue;
      on.push([s, c]);
    }
    if (on.length > 1) on.sort((q, r) => q[0] - r[0]);
    for (const [, c] of on) out.push(c);
  }
  return out;
}

const slope: [number, number] = [0, 0];
/** The relief's smooth normal at a corner, put on `out` as three numbers: the lawn's own light on what lies on it. */
export function pushNormal(out: number[], x: number, z: number): void {
  smoothSlope(x, z, slope);
  const l = 1 / Math.sqrt(slope[0] * slope[0] + slope[1] * slope[1] + 1);
  out.push(-slope[0] * l, l, -slope[1] * l);
}
