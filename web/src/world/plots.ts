import type { Opening, Prism } from './houseData';
import { BlockGrid, inside, isBrick, stable } from './houseKeys';
import { PANEL_TOP } from './panelFences';
import { ARENAS } from '../../shared/arenas.mjs';
import { END_GARDEN, HOMES } from '../../shared/homes.mjs';
import { PORTALS } from '../../shared/portals.mjs';

/**
 * The plots in front of the generated houses, in numbers only (world/villagePlots.ts gathers what they need
 * and main.ts adds them to the village's covers before they are claimed; world/plots.test.mjs checks them). The data has
 * paving where the aerial photo saw it, but often lawn from the door to the road. Here, where a straight way from a door
 * to a street is free: a paved path 1.1 m wide; from a garage door a drive as wide as the door and 20 cm each side.
 *
 * They are ground covers as the data's (world/groundLayers.ts claims them by rank after the data's own, so the data's
 * paving, the streets and the houses win every overlap): drawn only, in no collision, never seen by the server. Picked
 * by the house's key (its corner in model coordinates), so every player sees the same. For the village and the streets
 * round the start (world/ringPlots.ts), and none near our models: the hand-built streets and homes, the church, the
 * school and the football ground keep theirs. The front gardens' boundaries (frontSteps) likewise: none before our models.
 */

/** A path's half width (m). */
const PATH_HALF = 0.55;
/** The longest way from a door to a street (m), and from a garage door. */
const PATH_MAX = 14;
const DRIVE_MAX = 16;
/** A drive reaches this far either side of its garage door (m). */
const DRIVE_SIDE = 0.2;
/** Less lawn than this (m) on the way: the data's paving is there already, no path. */
const MIN_LAWN = 0.5;
/** A way runs this far into the street's drawn hard edge (m), under its edge, so no grass shows between them. */
const INTO_STREET = 0.05;
/** A way that meets its street at less than this (degrees) is left out: it would run along it. */
const MIN_ANGLE = 45;
/** A block whose top lies this close (m) under the ground or above it lies on the ground (a deck, a terrace). */
const GROUND_SLACK = 0.05;
/** The steps a way is walked in (m), from this far out from the wall. */
const STEP = 0.25;
const START = 0.3;
/** What stands by a way is cleared by this much (m) beyond its half width: a tree by more, a pond's rim so far. */
const CLEAR = 0.2;
const TREE_CLEAR = 0.6;
const POND_CLEAR = 0.5;
/** No way starts or runs within this much (m) of a house or street one of our models stands for. */
const MODEL_CLEAR = 12;
/** A block standing at the ground stops a way: from under this over the ground (m) (a canopy overhead is no obstacle). */
const STAND_LOW = 1.5;
/** The paths' and drives' surfaces by the house's key: warm pavers, light pavers, the rest gravel. */
const PAVE_WARM = 0.45;
const PAVE_LIGHT = 0.35;
/** A parked car's half length and half width (m), as the traffic parks them. */
const CAR_HALF: [number, number] = [2.45, 1];

/*
 * The front gardens' boundaries along the street (the Street View walk of 3 Dec 2026: on nearly every street the
 * gardens end at the pavement in a clipped hedge, a low brick wall with piers or a green mesh fence; the data has the
 * lines between the plots but nothing along the street, so the lawns ran open into the pavement). Along each side of
 * each street, just beyond its hard edge as its detail draws it (pavement, apron), where the ground is lawn and a house
 * stands behind it: a boundary of that house's kind, open where a path or drive (above, or the data's paving) comes out.
 */
/** The boundary's middle this far beyond the street's hard edge (m): past the verge's gravel. */
const FRONT_LINE = 0.55;
/** Samples along the street this far apart (m). */
const FRONT_STEP = 0.5;
/** A house's wall this near behind the line (m), and not nearer (no garden: a house at the pavement). */
const FRONT_DEEP = 18;
/** A boundary runs on this far past where its house stands straight behind it (m): the garden is wider than the house. */
const FRONT_WIDEN = 5;
const FRONT_SHALLOW = 3;
/** Nothing else standing (a hedge, fence, wall, post or pole of the data) within this of the line (m). */
const FRONT_FREE = 0.6;
/** Open this far either side of a path or drive (m), and beside a tree. */
const FRONT_GATE = 0.3;
const FRONT_TREE = 0.7;
/** Open in front of each ground-floor door this far beyond its sides (m), and of each garage door; at least this wide. */
const GATE_DOOR = 0.4;
const GATE_GARAGE = 0.6;
const GATE_MIN = 0.75;
/** A door's way out runs this far (m): past any front garden. */
const GATE_REACH = 30;
/** Open this far either side of a villager's way (m). */
const FRONT_WALKWAY = 0.9;
/** The shortest boundary kept (m). */
const FRONT_MIN = 3;
/** The houses' shares: a clipped hedge, a low brick wall with piers, a mesh fence on green posts; the rest stay open. */
const FRONT_HEDGE = 0.42;
const FRONT_WALL = 0.2;
const FRONT_MESH = 0.15;
/** A straight piece of a boundary at most this long (m), and off the line it stands for by at most this much (m). */
const FRONT_PIECE = 12;
const FRONT_BEND = 0.04;
/** A wall's piers at most this far apart (m), and the mesh fence's posts. */
const PIER_EVERY = 6;
const MESH_POST = 2.5;
/**
 * Concrete panel fences (`panels`): a sample this near one of their lines (m) is one, whatever house stands behind it;
 * their posts this far apart (m), the panels this high (m) and the posts a hand higher.
 */
const PANEL_NEAR = 1.5;
const PANEL_POST = 2;
/** A panel fence along a lane may stand this near a villager's way (m): they walk beside it. */
const PANEL_WALKWAY = 0.4;
/** The covers a panel fence may stand on: a lane's loose edge. */
const LOOSE = /^(gravel|track)$/;
/** Open where one of our models' own drives or yards comes this near the line from the garden's side (m). */
const MODEL_PAVING_REACH = 3;

export type FrontKind = 'hedge' | 'wall' | 'mesh' | 'panel';
/** The kind of boundary a house's front garden has, by its key (null: open). */
export function frontKind(key: number): FrontKind | null {
  const h = stable(key, 91);
  return h < FRONT_HEDGE ? 'hedge' : h < FRONT_HEDGE + FRONT_WALL ? 'wall' : h < FRONT_HEDGE + FRONT_WALL + FRONT_MESH ? 'mesh' : null;
}

/** A street's run (world/roadDetail.ts, data/roadDetail.json): stations x, z; half widths and aprons either side. */
export interface StreetRun {
  p: number[];
  /** Per station the carriageway's half width to the + side of its normal, then the - side */
  w: number[];
  /** Per station and side the pavement's or the paved apron's width beyond it */
  q: number[];
}

export interface PlotInput {
  /** The village's blocks (walls, covers, hedges, fences, poles), as the tiles draw them */
  prisms: Prism[];
  openings: Opening[];
  trees: { x: number; z: number; r: number }[];
  /** Ponds and ditches: their rims (only those with water stop a way) */
  dips: { rim: [number, number][]; water?: number }[];
  runs: StreetRun[];
  /** Small things standing about, each x, z and a radius (m): letterboxes, signs, posts, poles, bikes, shelters */
  things: [number, number, number][];
  /** Parked cars: x, z, yaw (nose along -z turned by yaw) */
  cars: [number, number, number][];
  /** The house whose walls stand round (x, z): its key */
  keyAt: (x: number, z: number) => number;
  /** Rings no way goes into: the landmarks, the football ground */
  keepOut: [number, number][][];
  /** Rings no way comes within MODEL_CLEAR of: the houses and streets our models stand for, their open ground */
  models: [number, number][][];
  groundAt: (x: number, z: number) => number;
  /** How far a door's step reaches out from the wall (world/housePlan.ts `planSteps`): its path starts there */
  stepOf?: (o: Opening) => number;
  /**
   * For the front gardens: the outlines of the houses our models stand for, the models' own open ground and the
   * landmarks, and the blocks the models bring (their walls, hedges and fences): no boundary runs in them or stands
   * before them (a boundary could close off a door we don't know of), except before `modelHouses`. The ways keep to
   * `models`.
   */
  standIns?: [number, number][][];
  /**
   * The houses of our models whose doors are known (data/modelDoors.json, read from their geometry): each outline (the
   * same ring as in `standIns`, and in `openGround` for a street model's), a key of its own, and its doors and garage
   * doors. A front garden's boundary may stand before these, their doors' ways out kept open as the village's.
   */
  modelHouses?: { ring: [number, number][]; key: number; doors: Opening[] }[];
  /**
   * Where Street View shows concrete panel fences along a street (world/panelFences.ts): lines ax, az, bx, bz on the
   * boundaries' line. Free samples near one are a panel fence, with or without a garden behind (a lane between gardens'
   * side fences); every other rule of the front gardens holds (doors, places, walk-in homes).
   */
  panels?: [number, number, number, number][];
  /** Our models' own paving (drives, yards, paths: data/modelDoors.json): the line stays open where it meets one. */
  modelPaving?: [number, number][][];
  /** The pieces of road beside the runs (world/roadDetail.ts streetFills), outline and holes each: nothing of a garden's on them */
  fills?: [number, number][][][];
  /**
   * No boundary within each circle (x, z, radius m): the Zombies places and the game fields the server plays out on its
   * own grid of the village, the portals' pads, their spots to step out and park, the places' parking spots.
   */
  clearCircles?: [number, number, number][];
  /** No boundary within `margin` m of each ring (the walk-in homes and their gardens). */
  clearRings?: { ring: [number, number][]; margin: number }[];
  /** The villagers' walks and rides (data/villagers.json): flat lists x, z, x, z ...; no boundary stands across one */
  walkways?: number[][];
  openGround?: [number, number][][];
  standing?: Prism[];
  /** The blocks round the start (data/house_shell.json), where they border on the village: no garden in their walls or on their paving */
  beside?: Prism[];
}

export interface Plots {
  /** The covers to add, as the data's: { m, y0, y1, d, p } */
  covers: Prism[];
  paths: number;
  drives: number;
  /** Each way: its door's middle, its outline (as its cover), its direction and half width (for the test) */
  ways: { from: [number, number]; ring: [number, number][]; n: [number, number]; half: number; kind: 'path' | 'drive' }[];
  /** The front gardens' hedges, walls with their piers and copings, and mesh fences: blocks on the relief, as the data's */
  fronts: Prism[];
  /** The mesh fences' posts: x, z, height, as the data's */
  posts: [number, number, number][];
  /** Each boundary: its kind, its house's key and its line (for the test) */
  lines: { kind: FrontKind; key: number; pts: [number, number][] }[];
}

const CELL = 10;
const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + cz + 32768;

/** Points in cells of CELL metres. */
export class Points<T> {
  private cells = new Map<number, T[]>();
  constructor(list: T[], at: (t: T) => [number, number]) {
    for (const t of list) {
      const [x, z] = at(t);
      const k = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
      const c = this.cells.get(k);
      if (c) c.push(t);
      else this.cells.set(k, [t]);
    }
  }
  /** Whether one in the 3 by 3 cells round (x, z) passes `test`. */
  some(x: number, z: number, test: (t: T) => boolean): boolean {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const c = this.cells.get(cellKey(cx + i, cz + j));
        if (c) for (const t of c) if (test(t)) return true;
      }
    }
    return false;
  }
}

/**
 * Ground covers in cells of CELL metres, as world/houseKeys.ts `BlockGrid`, for long outlines (a whole street's road, a
 * field): each outline's edges are kept in bands of BAND metres across z, so a point is tested against the few edges of
 * its band, not the hundreds of the whole outline.
 */
const BAND = 2;
export class Surfaces {
  private cells = new Map<number, number[]>();
  private list: { p: Prism; box: number[]; bands: Map<number, number[]> }[] = [];
  add(p: Prism): void {
    const ring = p.p[0];
    const b = box(ring);
    const bands = new Map<number, number[]>();
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const z0 = Math.min(ring[i][1], ring[j][1]);
      const z1 = Math.max(ring[i][1], ring[j][1]);
      for (let k = Math.floor(z0 / BAND); k <= Math.floor(z1 / BAND); k++) {
        const e = bands.get(k);
        if (e) e.push(i);
        else bands.set(k, [i]);
      }
    }
    const n = this.list.length;
    this.list.push({ p, box: b, bands });
    for (let cx = Math.floor(b[0] / CELL); cx <= Math.floor(b[2] / CELL); cx++) {
      for (let cz = Math.floor(b[1] / CELL); cz <= Math.floor(b[3] / CELL); cz++) {
        const k = cellKey(cx, cz);
        const c = this.cells.get(k);
        if (c) c.push(n);
        else this.cells.set(k, [n]);
      }
    }
  }
  /** The covers whose outline holds (x, z). */
  at(x: number, z: number): Prism[] {
    const out: Prism[] = [];
    for (const n of this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const { p, box: b, bands } = this.list[n];
      if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      const ring = p.p[0];
      let yes = false;
      for (const i of bands.get(Math.floor(z / BAND)) ?? []) {
        const j = i === 0 ? ring.length - 1 : i - 1;
        const [xi, zi] = ring[i];
        const [xj, zj] = ring[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) yes = !yes;
      }
      if (yes) out.push(p);
    }
    return out;
  }
}

/**
 * The streets as their detail draws them (world/roadDetail.ts): each run's segments between stations, with the hard
 * width (carriageway and pavement or paved apron) of each side at each end. A point is on a street when it lies within
 * that side's hard width of a segment.
 */
export class Streets {
  /** Each side's hard strip between two stations, as drawn: a quad, and the run's direction there */
  private quads: { ring: [number, number][]; box: number[]; dir: [number, number] }[] = [];
  private cells = new Map<number, number[]>();
  constructor(runs: StreetRun[]) {
    for (const r of runs) {
      const n = r.p.length / 2;
      const x = (k: number) => r.p[2 * k];
      const z = (k: number) => r.p[2 * k + 1];
      // The normals as world/roadDetail.ts `Frame` has them: along the line from two stations back to two on.
      const normal = (k: number): [number, number] => {
        const [a, b] = [Math.max(0, k - 2), Math.min(n - 1, k + 2)];
        const [tx, tz] = [x(b) - x(a), z(b) - z(a)];
        const l = Math.hypot(tx, tz) || 1;
        return [-tz / l, tx / l];
      };
      for (let k = 0; k < n - 1; k++) {
        const len = Math.hypot(x(k + 1) - x(k), z(k + 1) - z(k));
        if (len < 1e-6) continue;
        const dir: [number, number] = [(x(k + 1) - x(k)) / len, (z(k + 1) - z(k)) / len];
        const [n0, n1] = [normal(k), normal(k + 1)];
        // The + side (the normal's), then the - side: carriageway and pavement or apron.
        for (const [s, i] of [[1, 0], [-1, 1]]) {
          const e0 = s * (r.w[2 * k + i] + (r.q[2 * k + i] ?? 0));
          const e1 = s * (r.w[2 * k + 2 + i] + (r.q[2 * k + 2 + i] ?? 0));
          const ring: [number, number][] = [[x(k), z(k)], [x(k + 1), z(k + 1)], [x(k + 1) + n1[0] * e1, z(k + 1) + n1[1] * e1], [x(k) + n0[0] * e0, z(k) + n0[1] * e0]];
          const b = box(ring);
          const q = this.quads.length;
          this.quads.push({ ring, box: b, dir });
          for (let cx = Math.floor(b[0] / CELL); cx <= Math.floor(b[2] / CELL); cx++) {
            for (let cz = Math.floor(b[1] / CELL); cz <= Math.floor(b[3] / CELL); cz++) {
              const key = cellKey(cx, cz);
              const c = this.cells.get(key);
              if (c) c.push(q);
              else this.cells.set(key, [q]);
            }
          }
        }
      }
    }
  }
  /** The run's direction (unit) where (x, z) lies on a street's hard strip, or null off the streets. */
  at(x: number, z: number): [number, number] | null {
    for (const q of this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const { ring, box: b, dir } = this.quads[q];
      if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inside(ring, x, z)) return dir;
    }
    return null;
  }
}

/** The distance from (x, z) to a ring's edge. */
export function toRing(ring: [number, number][], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

/** Whether two rings overlap (a corner of one inside the other, or two edges crossing). */
export function overlaps(a: [number, number][], b: [number, number][]): boolean {
  if (a.some(([x, z]) => inside(b, x, z)) || b.some(([x, z]) => inside(a, x, z))) return true;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    for (let k = 0, l = b.length - 1; k < b.length; l = k++) {
      const [p, q, r, s] = [a[j], a[i], b[l], b[k]];
      const d1 = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      const d2 = (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]);
      const d3 = (s[0] - r[0]) * (p[1] - r[1]) - (s[1] - r[1]) * (p[0] - r[0]);
      const d4 = (s[0] - r[0]) * (q[1] - r[1]) - (s[1] - r[1]) * (q[0] - r[0]);
      if (d1 * d2 < 0 && d3 * d4 < 0) return true;
    }
  }
  return false;
}

export function box(ring: [number, number][]): number[] {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (const [x, z] of ring) {
    x0 = Math.min(x0, x);
    z0 = Math.min(z0, z);
    x1 = Math.max(x1, x);
    z1 = Math.max(z1, z);
  }
  return [x0, z0, x1, z1];
}

export const isCover = (p: Prism) => p.d !== undefined && p.y1 <= 0;
export const isWild = (p: Prism) => p.m.startsWith('field') || p.m === 'forest';
const PAVING = /^(pave_|gravel$|concrete$)/;

/** The plots, all at once (world/plots.test.mjs). */
export function plotCovers(input: PlotInput): Plots {
  const steps = plotSteps(input);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/**
 * The plots, in slices: the generator yields between doors, so the page can let a frame through now and then
 * (world/villagePlots.ts), and returns them at the end.
 */
export function* plotSteps(input: PlotInput, slice = 40): Generator<void, Plots> {
  const { prisms, groundAt } = input;
  // The ground covers apart from what stands on the ground (walls, hedges, fences, poles, pool water).
  const covers = new Surfaces();
  const upright = new BlockGrid();
  const roads = new Surfaces(); // the village's road surface where its streets have no detail
  for (const p of prisms) {
    if (!isCover(p)) upright.add(p);
    else {
      covers.add(p);
      if (p.m === 'road' || p.m === 'pave_grey') roads.add(p);
    }
  }
  yield;
  const streets = new Streets(input.runs);
  const trees = new Points(input.trees, (t) => [t.x, t.z]);
  const things = new Points(input.things, (b) => [b[0], b[1]]);
  const cars = new Points(input.cars, (c) => [c[0], c[1]]);
  const ponds = input.dips.filter((d) => d.water !== undefined).map((d) => ({ rim: d.rim, box: box(d.rim) }));
  const keep = input.keepOut.map((ring) => ({ ring, box: box(ring) }));
  const models = input.models.map((ring) => ({ ring, box: box(ring) }));
  const inBox = (b: number[], x: number, z: number, m: number) => x >= b[0] - m && x <= b[2] + m && z >= b[1] - m && z <= b[3] + m;
  /** On a street at (x, z): its direction, or null. */
  const street = (x: number, z: number): [number, number] | null => {
    const s = streets.at(x, z);
    if (s) return s;
    const road = roads.at(x, z)[0];
    if (!road) return null;
    // The village's road surface: its long side's direction.
    const ring = road.p[0];
    let best: [number, number] = [1, 0];
    let longest = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const l = Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
      if (l > longest && toRing([ring[j], ring[i]], x, z) < 8) {
        longest = l;
        best = [(ring[i][0] - ring[j][0]) / l, (ring[i][1] - ring[j][1]) / l];
      }
    }
    return best;
  };

  /** Along the line from (x, z) in direction n: how far to the street's edge (to a centimetre), or -1 within `max`. */
  const edge = (x: number, z: number, n: [number, number], max: number): number => {
    let end = -1;
    for (let t = START; t <= max && end < 0; t += STEP) if (street(x + n[0] * t, z + n[1] * t)) end = t;
    if (end < 0) return -1;
    let lo = Math.max(0, end - STEP);
    for (let k = 0; k < 5; k++) {
      const mid = (lo + end) / 2;
      if (street(x + n[0] * mid, z + n[1] * mid)) end = mid;
      else lo = mid;
    }
    return end;
  };

  /**
   * Straight out from (x, z) along n, `half` either side: its outline to the street's edge (each side cut where it meets
   * the edge), the lawn on the way and the first paving crossed; or null where it doesn't get there free.
   */
  const way = (x: number, z: number, n: [number, number], half: number, max: number, from: number) => {
    const side: [number, number] = [-n[1], n[0]];
    // A house or street of our models near the door: none.
    if (models.some((m) => inBox(m.box, x, z, MODEL_CLEAR) && (inside(m.ring, x, z) || toRing(m.ring, x, z) < MODEL_CLEAR))) return null;
    const end = edge(x, z, n, max);
    if (end < 0) return null;
    // The street's direction where the way meets it: at too flat an angle the way would run along it.
    const dir = street(x + n[0] * (end + 0.02), z + n[1] * (end + 0.02));
    if (!dir || Math.abs(dir[0] * n[1] - dir[1] * n[0]) < Math.sin((MIN_ANGLE * Math.PI) / 180)) return null;
    // Each side to its own meeting with the edge.
    const ends: number[] = [];
    for (const s of [half, -half]) {
      const e = edge(x + side[0] * s, z + side[1] * s, n, max + 2 * half);
      if (e < 0) return null;
      ends.push(e + INTO_STREET);
    }
    // The end along the street's edge: as slanted as the street meets it at most (another street, a bend: none).
    if (Math.abs(ends[0] - ends[1]) > 2 * half / Math.tan((MIN_ANGLE * Math.PI) / 180)) return null;
    const ring: [number, number][] = [
      [x + side[0] * half + n[0] * from, z + side[1] * half + n[1] * from],
      [x - side[0] * half + n[0] * from, z - side[1] * half + n[1] * from],
      [x - side[0] * half + n[0] * ends[1], z - side[1] * half + n[1] * ends[1]],
      [x + side[0] * half + n[0] * ends[0], z + side[1] * half + n[1] * ends[0]],
    ];
    // What stands on the way or within CLEAR of it (its outline, a little wider): walls, hedges, fences, decks, poles.
    const wide: [number, number][] = [
      [x + side[0] * (half + CLEAR) + n[0] * START, z + side[1] * (half + CLEAR) + n[1] * START],
      [x - side[0] * (half + CLEAR) + n[0] * START, z - side[1] * (half + CLEAR) + n[1] * START],
      [x - side[0] * (half + CLEAR) + n[0] * ends[1], z - side[1] * (half + CLEAR) + n[1] * ends[1]],
      [x + side[0] * (half + CLEAR) + n[0] * ends[0], z + side[1] * (half + CLEAR) + n[1] * ends[0]],
    ];
    const b = box(wide);
    for (const p of upright.inBox([b[0], b[1], b[2], b[3]])) {
      if (!overlaps(wide, p.p[0])) continue;
      if (p.d !== undefined) return null; // a hedge or a fence on the relief
      const [cx, cz] = p.p[0][0];
      const y = groundAt(cx, cz);
      if (p.y0 < y + STAND_LOW && p.y1 > y - GROUND_SLACK) return null; // a wall, a deck, pool water, a pole
    }
    // On the centre line: the ground covers (lawn or paving crossed, a field or a wood); along it the rings kept out,
    // trees, small things, parked cars and ponds.
    let lawn = 0;
    let paving: string | null = null;
    const last = Math.min(ends[0], ends[1]) - INTO_STREET;
    for (let t = START; t < last; t += STEP) {
      const [cx, cz] = [x + n[0] * t, z + n[1] * t];
      const under = covers.at(cx, cz);
      if (under.some(isWild)) return null;
      if (!under.length) lawn += STEP;
      else if (!paving) paving = under.find((p) => PAVING.test(p.m))?.m ?? null;
      if (keep.some((k) => inBox(k.box, cx, cz, half) && (inside(k.ring, cx, cz) || toRing(k.ring, cx, cz) < half))) return null;
      if (models.some((m) => inBox(m.box, cx, cz, MODEL_CLEAR) && (inside(m.ring, cx, cz) || toRing(m.ring, cx, cz) < MODEL_CLEAR))) return null;
      if (trees.some(cx, cz, (tr) => Math.hypot(tr.x - cx, tr.z - cz) < half + TREE_CLEAR)) return null;
      if (things.some(cx, cz, (th) => Math.hypot(th[0] - cx, th[1] - cz) < half + th[2] + CLEAR)) return null;
      if (cars.some(cx, cz, (c) => {
        // In the car's frame (nose along -z turned by its yaw).
        const [dx, dz] = [cx - c[0], cz - c[1]];
        const along = dx * -Math.sin(c[2]) + dz * -Math.cos(c[2]);
        const across = dx * Math.cos(c[2]) - dz * Math.sin(c[2]);
        return Math.abs(along) < CAR_HALF[0] + half + CLEAR && Math.abs(across) < CAR_HALF[1] + half + CLEAR;
      })) return null;
      if (ponds.some((d) => inBox(d.box, cx, cz, half + POND_CLEAR) && (inside(d.rim, cx, cz) || toRing(d.rim, cx, cz) < half + POND_CLEAR))) return null;
    }
    return { ring, lawn, paving };
  };

  const out: Prism[] = [];
  const ways: Plots['ways'] = [];
  const cover = (m: string, ring: [number, number][]): Prism => ({ m, y0: -0.15, y1: -0.075, d: 8, p: [ring] });
  /** A house's paths and drives: pavers warm or light, or gravel; one surface per house. */
  const surfaceOf = new Map<number, string>();
  const surface = (key: number, crossed: string | null) => {
    let m = surfaceOf.get(key);
    if (!m) {
      const h = stable(key, 73);
      m = crossed ?? (h < PAVE_WARM ? 'pave_warm' : h < PAVE_WARM + PAVE_LIGHT ? 'pave_light' : 'gravel');
      surfaceOf.set(key, m);
    }
    return m;
  };

  // Front paths and drives, in the openings' order (the same on every page).
  let paths = 0;
  let drives = 0;
  let done = 0;
  for (const o of input.openings) {
    if (o.k === 'w') continue;
    if (++done % slice === 0) yield;
    const l = Math.hypot(o.n[0], o.n[1]) || 1;
    const n: [number, number] = [o.n[0] / l, o.n[1] / l];
    const [mx, mz] = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
    // A door on the ground floor only.
    if (o.y[0] - groundAt(mx, mz) > 0.6) continue;
    const drive = o.k === 'g';
    const half = drive ? Math.hypot(o.a[0] - o.b[0], o.a[1] - o.b[1]) / 2 + DRIVE_SIDE : PATH_HALF;
    const w = way(mx, mz, n, half, drive ? DRIVE_MAX : PATH_MAX, drive ? 0 : input.stepOf?.(o) ?? 0);
    if (!w || w.lawn < MIN_LAWN) continue;
    out.push(cover(surface(input.keyAt(mx - n[0] * 0.3, mz - n[1] * 0.3), w.paving), w.ring));
    ways.push({ from: [mx, mz], ring: w.ring, n, half, kind: drive ? 'drive' : 'path' });
    if (drive) drives++;
    else paths++;
  }
  yield;
  const { fronts, posts, lines } = yield* frontSteps(input, { streets, street, covers, upright, trees, things, cars, ponds, keep, models, ways: out }, slice);
  return { covers: out, paths, drives, ways, fronts, posts, lines };
}

/** What the plots know of the village by the time the front gardens are worked out (plotSteps). */
interface Known {
  streets: Streets;
  street: (x: number, z: number) => [number, number] | null;
  covers: Surfaces;
  upright: BlockGrid;
  trees: Points<{ x: number; z: number; r: number }>;
  things: Points<[number, number, number]>;
  cars: Points<[number, number, number]>;
  ponds: { rim: [number, number][]; box: number[] }[];
  keep: { ring: [number, number][]; box: number[] }[];
  models: { ring: [number, number][]; box: number[] }[];
  /** The paths' and drives' covers */
  ways: Prism[];
}

/** A line in straight pieces: each as long as the line stays within FRONT_BEND of it, at most FRONT_PIECE long. */
function straightPieces(pts: [number, number][]): [[number, number], [number, number]][] {
  const out: [[number, number], [number, number]][] = [];
  let i = 0;
  while (i < pts.length - 1) {
    let j = i + 1;
    while (j + 1 < pts.length) {
      const [a, b] = [pts[i], pts[j + 1]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > FRONT_PIECE) break;
      const off = (q: [number, number]) => Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / (l || 1);
      if (pts.slice(i + 1, j + 1).some((q) => off(q) > FRONT_BEND)) break;
      j++;
    }
    out.push([pts[i], pts[j]]);
    i = j;
  }
  return out;
}

/** Points along a line at its ends and evenly between, at most `every` metres apart, each with the line's direction there. */
export function piersAlong(pts: [number, number][], every: number): [[number, number], [number, number]][] {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
  const total = lens.reduce((t, l) => t + l, 0);
  const count = Math.max(1, Math.ceil(total / every - 1e-9));
  const out: [[number, number], [number, number]][] = [];
  let i = 0;
  let walked = 0;
  for (let n = 0; n <= count; n++) {
    const at = (n * total) / count;
    while (i < lens.length - 1 && walked + lens[i] < at - 1e-9) walked += lens[i++];
    const l = lens[i] || 1;
    const t = Math.min(1, Math.max(0, (at - walked) / l));
    const [a, b] = [pts[i], pts[i + 1] ?? pts[i]];
    out.push([[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [(b[0] - a[0]) / l, (b[1] - a[1]) / l]]);
  }
  return out;
}

/** A ring turned as the data has its blocks (clockwise seen from above in x, z: a negative area). */
export function clockwise(ring: [number, number][]): [number, number][] {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a > 0 ? ring.reverse() : ring;
}

/** The outline of a straight block from a to b, `half` either side of the line, reaching `over` past each end. */
export function slab(a: [number, number], b: [number, number], half: number, over = 0): [number, number][] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const [nx, nz] = [-dz * half, dx * half];
  const [ax, az] = [a[0] - dx * over, a[1] - dz * over];
  const [bx, bz] = [b[0] + dx * over, b[1] + dz * over];
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return clockwise([[r(ax + nx), r(az + nz)], [r(bx + nx), r(bz + nz)], [r(bx - nx), r(bz - nz)], [r(ax - nx), r(az - nz)]]);
}

/**
 * The front gardens' boundaries (see FRONT_LINE): along each side of each street, a sample every FRONT_STEP metres on
 * the line FRONT_LINE beyond its hard edge; a sample holds where it lies on lawn, free of the streets, the paths and
 * drives, what stands about and our models, with a house's wall FRONT_SHALLOW to FRONT_DEEP metres behind it. Runs of
 * samples of one house become that house's boundary (frontKind), in straight pieces.
 */
function* frontSteps(input: PlotInput, k: Known, slice: number): Generator<void, Pick<Plots, 'fronts' | 'posts' | 'lines'>> {
  const inBox = (b: number[], x: number, z: number, m: number) => x >= b[0] - m && x <= b[2] + m && z >= b[1] - m && z <= b[3] + m;
  const wayGrid = new BlockGrid();
  for (const w of k.ways) wayGrid.add(w);
  // Our models' own paving: a drive that stops on the lawn short of the street still leads out through the line.
  const paved = new BlockGrid();
  for (const ring of input.modelPaving ?? []) paved.add({ m: '', y0: 0, y1: 0, p: [ring] });
  const standing = new BlockGrid();
  for (const p of input.standing ?? []) standing.add(p);
  for (const p of input.beside ?? []) if (!isCover(p)) standing.add(p);
  // The houses our models stand for and their open ground, in grids as blocks (a ring as a block's outline).
  const standIns = new BlockGrid();
  for (const ring of input.standIns ?? []) standIns.add({ m: '', y0: 0, y1: 0, p: [ring] });
  const open = new BlockGrid();
  for (const ring of input.openGround ?? []) open.add({ m: '', y0: 0, y1: 0, p: [ring] });
  const near = (grid: BlockGrid, x: number, z: number, m: number) => grid.inBox([x - m, z - m, x + m, z + m]).some((p) => inside(p.p[0], x, z) || toRing(p.p[0], x, z) < m);
  // Where any house stands, in cells of HOUSE_CELL metres: a sample with none within FRONT_DEEP has no house to look for.
  const HOUSE_CELL = 10;
  const houseCells = new Set<number>();
  const mark = (ring: [number, number][]) => {
    const b = box(ring);
    for (let cx = Math.floor(b[0] / HOUSE_CELL); cx <= Math.floor(b[2] / HOUSE_CELL); cx++) for (let cz = Math.floor(b[1] / HOUSE_CELL); cz <= Math.floor(b[3] / HOUSE_CELL); cz++) houseCells.add(cellKey(cx, cz));
  };
  for (const { p } of k.upright.list) if (isBrick(p.m) && p.d === undefined) mark(p.p[0]);
  for (const ring of input.standIns ?? []) mark(ring);
  const reachCells = Math.ceil(FRONT_DEEP / HOUSE_CELL);
  const anyHouse = (x: number, z: number) => {
    const [cx, cz] = [Math.floor(x / HOUSE_CELL), Math.floor(z / HOUSE_CELL)];
    for (let i = -reachCells; i <= reachCells; i++) for (let j = -reachCells; j <= reachCells; j++) if (houseCells.has(cellKey(cx + i, cz + j))) return true;
    return false;
  };
  // The villagers' ways, their segments in cells of WALK_CELL m (each in every cell its box, widened, touches).
  const WALK_CELL = 4;
  const walkSegs: number[] = [];
  const walkCells = new Map<number, number[]>();
  for (const w of input.walkways ?? []) {
    for (let i = 0; i + 3 < w.length; i += 2) {
      const n = walkSegs.length / 4;
      walkSegs.push(w[i], w[i + 1], w[i + 2], w[i + 3]);
      const r = FRONT_WALKWAY;
      for (let cx = Math.floor((Math.min(w[i], w[i + 2]) - r) / WALK_CELL); cx <= Math.floor((Math.max(w[i], w[i + 2]) + r) / WALK_CELL); cx++) {
        for (let cz = Math.floor((Math.min(w[i + 1], w[i + 3]) - r) / WALK_CELL); cz <= Math.floor((Math.max(w[i + 1], w[i + 3]) + r) / WALK_CELL); cz++) {
          const key = cellKey(cx, cz);
          const c = walkCells.get(key);
          if (c) c.push(n);
          else walkCells.set(key, [n]);
        }
      }
    }
  }
  const walkedNear = (x: number, z: number, r: number) => {
    for (const n of walkCells.get(cellKey(Math.floor(x / WALK_CELL), Math.floor(z / WALK_CELL))) ?? []) {
      if (toRing([[walkSegs[4 * n], walkSegs[4 * n + 1]], [walkSegs[4 * n + 2], walkSegs[4 * n + 3]]], x, z) < r) return true;
    }
    return false;
  };
  // Each ground-floor door's and garage door's way straight out to the street, as a strip: no boundary across it, whether
  // or not a path or drive was laid there (a door with no free way out still opens on the street).
  const gates = new BlockGrid();
  for (const o of [...input.openings, ...(input.modelHouses ?? []).flatMap((h) => h.doors)]) {
    if (o.k !== 'd' && o.k !== 'g') continue;
    const [mx, mz] = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
    if (o.y[0] - input.groundAt(mx, mz) > 0.6) continue;
    const l = Math.hypot(o.n[0], o.n[1]) || 1;
    const [nx, nz] = [o.n[0] / l, o.n[1] / l];
    const half = Math.max(GATE_MIN, Math.hypot(o.a[0] - o.b[0], o.a[1] - o.b[1]) / 2 + (o.k === 'g' ? GATE_GARAGE : GATE_DOOR));
    // Out to the first street it meets (not on across it to the gardens on the far side), a little into it.
    let reach = GATE_REACH;
    for (let t = 0.5; t < GATE_REACH; t += 0.5) {
      if (k.street(mx + nx * t, mz + nz * t)) {
        reach = t + 0.5;
        break;
      }
    }
    gates.add({ m: '', y0: 0, y1: 0, p: [slab([mx, mz], [mx + nx * reach, mz + nz * reach], half)] });
  }
  const circles = new Points(input.clearCircles ?? [], (c) => [c[0], c[1]]);
  const bigCircles = (input.clearCircles ?? []).filter((c) => c[2] > CELL);
  const clearRings = (input.clearRings ?? []).map((r) => ({ ...r, box: box(r.ring) }));
  /** The house whose wall stands behind (x, z) looking along o, FRONT_SHALLOW to FRONT_DEEP m off: its key and brick. */
  // What a look from the line into a garden can meet, in one grid: the houses our models stand for (a house), their
  // own blocks and open ground (no garden of ours), and the village's blocks standing on the ground.
  // Our models' houses whose doors are known are houses as the village's (`house`, with a key of their own).
  const behind = new BlockGrid();
  const behindKind = new Map<Prism, 'model' | 'stop' | 'block' | 'house'>();
  // By the ring's first corner and corner count: the same outline may come as copies (a street model's landmarks).
  const ringKey = (r: [number, number][]) => `${r[0][0]}|${r[0][1]}|${r.length}`;
  const known = new Map((input.modelHouses ?? []).map((h) => [ringKey(h.ring), h.key]));
  const modelKey = new Map<Prism, number>();
  for (const { p } of standIns.list) {
    const key = known.get(ringKey(p.p[0]));
    if (key !== undefined) modelKey.set(p, key);
    behindKind.set(p, key !== undefined ? 'house' : 'model');
    behind.add(p);
  }
  for (const { p } of standing.list) (behindKind.set(p, 'stop'), behind.add(p));
  for (const { p } of open.list) if (!known.has(ringKey(p.p[0]))) (behindKind.set(p, 'stop'), behind.add(p));
  for (const { p } of k.upright.list) if (p.m !== 'nb_roof') (behindKind.set(p, 'block'), behind.add(p));
  /**
   * Looking from (x, z) along o into the garden: the house whose wall stands FRONT_SHALLOW to FRONT_DEEP m behind (its
   * key and brick, none for our models'); 'stopped' where something stands first (a hedge, fence, shed, our models'
   * blocks and open ground, and their houses whose doors aren't known); null where nothing is.
   */
  const houseBehind = (x: number, z: number, o: [number, number]): { key: number; m: string } | 'stopped' | null => {
    for (let t = 0.75; t <= FRONT_DEEP; t += 0.75) {
      const [cx, cz] = [x + o[0] * t, z + o[1] * t];
      if (k.street(cx, cz)) return null;
      const here = behind.at(cx, cz);
      if (here.length) {
        if (here.some((p) => behindKind.get(p) === 'model' || behindKind.get(p) === 'stop')) return 'stopped';
        const model = here.find((p) => behindKind.get(p) === 'house');
        if (model) return t < FRONT_SHALLOW ? 'stopped' : { key: modelKey.get(model)!, m: '' };
        // What stands on the ground here (not a canopy or a balcony overhead).
        const foot = input.groundAt(cx, cz) + 1.5;
        const low = here.filter((p) => p.d !== undefined || p.y0 < foot);
        if (low.length) {
          const wall = low.find((p) => isBrick(p.m) && p.d === undefined);
          if (!wall || t < FRONT_SHALLOW) return 'stopped'; // a hedge, fence or shed first; or no front garden
          return { key: input.keyAt(cx, cz), m: wall.m };
        }
      }
      if (k.covers.at(cx, cz).some(isWild)) return null;
    }
    return null;
  };
  /** Whether the line may run through (x, z), o pointing into the garden: lawn, free of everything. */
  // `panel`: on a concrete panel fence's line, which stands on a lane's gravel edge as well (never on paving: a drive or
  // a yard); the paths, drives, doors' ways and the rest below still keep it open.
  const hard = (x: number, z: number, panel: boolean) => k.covers.at(x, z).some((c) => !panel || !LOOSE.test(c.m));
  const free = (x: number, z: number, o: [number, number], panel = false): boolean => {
    if (!anyHouse(x, z)) return false; // out in the fields: no garden to close
    for (const t of [0, 0.8]) {
      const [cx, cz] = [x + o[0] * t, z + o[1] * t];
      if (k.street(cx, cz) || hard(cx, cz, panel)) return false;
    }
    if (k.street(x - o[0] * 0.25, z - o[1] * 0.25) === null && hard(x - o[0] * 0.25, z - o[1] * 0.25, panel)) return false;
    const f = FRONT_FREE;
    for (const p of k.upright.inBox([x - f, z - f, x + f, z + f])) if (inside(p.p[0], x, z) || toRing(p.p[0], x, z) < f) return false;
    // Nor a hedge, fence or wall of the data just in front of it, on the street's side (the open data's road surface
    // reaches past some front hedges): a second one behind it would double it.
    for (const t of [0.6, 1.2]) {
      const [cx, cz] = [x - o[0] * t, z - o[1] * t];
      for (const p of k.upright.inBox([cx - 0.4, cz - 0.4, cx + 0.4, cz + 0.4])) if (p.y1 > 0 && (inside(p.p[0], cx, cz) || toRing(p.p[0], cx, cz) < 0.4)) return false;
    }
    for (const p of standing.inBox([x - f, z - f, x + f, z + f])) if (inside(p.p[0], x, z) || toRing(p.p[0], x, z) < f) return false;
    if (near(open, x, z, 0.5) || near(standIns, x, z, f)) return false;
    const g = FRONT_GATE;
    for (const w of wayGrid.inBox([x - g, z - g, x + g, z + g])) if (inside(w.p[0], x, z) || toRing(w.p[0], x, z) < g) return false;
    for (let t = 0; t <= MODEL_PAVING_REACH; t += 0.5) if (near(paved, x + o[0] * t, z + o[1] * t, g)) return false;
    if (k.trees.some(x, z, (t) => Math.hypot(t.x - x, t.z - z) < FRONT_TREE)) return false;
    if (walkedNear(x, z, panel ? PANEL_WALKWAY : FRONT_WALKWAY)) return false;
    if (gates.at(x, z).length) return false;
    if (circles.some(x, z, (c) => Math.hypot(c[0] - x, c[1] - z) < c[2]) || bigCircles.some((c) => Math.hypot(c[0] - x, c[1] - z) < c[2])) return false;
    if (clearRings.some((r) => inBox(r.box, x, z, r.margin) && (inside(r.ring, x, z) || toRing(r.ring, x, z) < r.margin))) return false;
    if (k.things.some(x, z, (t) => Math.hypot(t[0] - x, t[1] - z) < t[2] + 0.25)) return false;
    if (k.cars.some(x, z, (c) => Math.hypot(c[0] - x, c[1] - z) < CAR_HALF[0] + 0.3)) return false;
    if (k.ponds.some((d) => inBox(d.box, x, z, 1) && (inside(d.rim, x, z) || toRing(d.rim, x, z) < 1))) return false;
    if (k.keep.some((r) => inBox(r.box, x, z, 1) && (inside(r.ring, x, z) || toRing(r.ring, x, z) < 1))) return false;
    // Without the models' parts told apart (the plots' own test), as the ways: clear of them all.
    if (!input.standIns && k.models.some((m) => inBox(m.box, x, z, MODEL_CLEAR) && (inside(m.ring, x, z) || toRing(m.ring, x, z) < MODEL_CLEAR))) return false;
    return true;
  };

  /** The panel fence whose line runs within PANEL_NEAR of (x, z): its index, or -1. */
  const panelAt = (x: number, z: number) => (input.panels ?? []).findIndex(([ax, az, bx, bz]) => toRing([[ax, az], [bx, bz]], x, z) < PANEL_NEAR);

  const lines: Plots['lines'] = [];
  const houseBrick = new Map<number, string>();
  let done = 0;
  for (const r of input.runs) {
    const n = r.p.length / 2;
    if (n < 2) continue;
    const x = (i: number) => r.p[2 * i];
    const z = (i: number) => r.p[2 * i + 1];
    // The normals as world/roadDetail.ts `Frame` has them (as Streets).
    const normal = (i: number): [number, number] => {
      const [a, b] = [Math.max(0, i - 2), Math.min(n - 1, i + 2)];
      const [tx, tz] = [x(b) - x(a), z(b) - z(a)];
      const l = Math.hypot(tx, tz) || 1;
      return [-tz / l, tx / l];
    };
    for (const [s, side] of [[1, 0], [-1, 1]]) {
      // Every sample along this side: where it lies, whether the line may run there, and the house behind it.
      const samples: { at: [number, number]; ok: boolean; panel: number; house: { key: number; m: string } | 'stopped' | null }[] = [];
      for (let i = 0; i < n - 1; i++) {
        const len = Math.hypot(x(i + 1) - x(i), z(i + 1) - z(i));
        if (len < 1e-6) continue;
        const [n0, n1] = [normal(i), normal(i + 1)];
        const e0 = r.w[2 * i + side] + (r.q[2 * i + side] ?? 0);
        const e1 = r.w[2 * i + 2 + side] + (r.q[2 * i + 2 + side] ?? 0);
        const steps = Math.max(1, Math.round(len / FRONT_STEP));
        for (let j = 0; j < steps; j++) {
          const t = j / steps;
          const [nx0, nz0] = [n0[0] + (n1[0] - n0[0]) * t, n0[1] + (n1[1] - n0[1]) * t];
          const nl = Math.hypot(nx0, nz0) || 1;
          const o: [number, number] = [(s * nx0) / nl, (s * nz0) / nl];
          const e = e0 + (e1 - e0) * t + FRONT_LINE;
          const at: [number, number] = [x(i) + (x(i + 1) - x(i)) * t + o[0] * e, z(i) + (z(i + 1) - z(i)) * t + o[1] * e];
          // A garden's boundary by the usual rules; a panel fence's (on its line) by its own.
          const ok = free(at[0], at[1], o);
          const panel = panelAt(at[0], at[1]);
          samples.push({ at, ok, panel: panel >= 0 && free(at[0], at[1], o, true) ? panel : -1, house: ok ? houseBehind(at[0], at[1], o) : null });
          if (++done % (slice * 50) === 0) yield; // a frame through now and then: a long street side is thousands of samples
        }
      }
      // A house's boundary runs on past its walls to the width of its garden: a free sample with no house straight
      // behind it goes with the nearest house within FRONT_WIDEN metres along the line, free all the way.
      const reach = Math.round(FRONT_WIDEN / FRONT_STEP);
      // Not over a sample whose look was stopped (a hedge, fence or one of our models first: a boundary there would double
      // the data's or stand before a model's door).
      const usable = (q: (typeof samples)[number]) => q.ok && q.house !== 'stopped';
      const houseOf = (q: (typeof samples)[number]) => (q.house === 'stopped' ? null : q.house);
      const owner = samples.map(houseOf);
      // On a panel fence's line: that fence, with a key of its own (negative: no house's).
      const panelOf = samples.map((q) => q.panel);
      for (let i = 0; i < samples.length; i++) {
        if (!usable(samples[i]) || samples[i].house) continue;
        // The nearest house each way, over free samples only.
        let [a, da, b, db] = [null as { key: number; m: string } | null, Infinity, null as { key: number; m: string } | null, Infinity];
        for (let j = i - 1; j >= Math.max(0, i - reach) && usable(samples[j]); j--) {
          if (samples[j].house) {
            [a, da] = [houseOf(samples[j]), i - j];
            break;
          }
        }
        for (let j = i + 1; j <= Math.min(samples.length - 1, i + reach) && usable(samples[j]); j++) {
          if (samples[j].house) {
            [b, db] = [houseOf(samples[j]), j - i];
            break;
          }
        }
        if (a && da <= db) owner[i] = a;
        else if (b) owner[i] = b;
      }
      // A low wall a garden of the line has already stays (a panel fence doesn't take a neighbour's front).
      panelOf.forEach((k, i) => k >= 0 && (!owner[i] || frontKind(owner[i]!.key) !== 'wall') && (owner[i] = { key: -1 - k, m: '' }));
      let run: { key: number; m: string; pts: [number, number][] } | null = null;
      const close = () => {
        const kind = run && (run.key < 0 ? 'panel' : frontKind(run.key));
        if (run && kind && (run.pts.length - 1) * FRONT_STEP >= FRONT_MIN) {
          lines.push({ kind, key: run.key, pts: run.pts });
          if (!houseBrick.has(run.key)) houseBrick.set(run.key, run.m);
        }
        run = null;
      };
      samples.forEach((q, i) => {
        const house = owner[i];
        // A jump (a bend's outside, where the samples spread): a new line.
        const last = run ? (run as { pts: [number, number][] }).pts.at(-1)! : null;
        if (!house || (run && (run as { key: number }).key !== house.key) || (last && Math.hypot(last[0] - q.at[0], last[1] - q.at[1]) > 2 * FRONT_STEP)) close();
        if (!house) return;
        if (!run) run = { key: house.key, m: house.m, pts: [] };
        (run as { pts: [number, number][] }).pts.push(q.at);
      });
      close();
    }
  }

  // The boundaries' blocks: on the relief, as the data's hedges and fences (y above the ground there).
  const fronts: Prism[] = [];
  const posts: [number, number, number][] = [];
  const block = (m: string, y0: number, y1: number, ring: [number, number][]): Prism => ({ m, y0, y1, d: 8, p: [ring] });
  // A low wall's pieces and piers carry their house's key, so they share one brick look (world/houseKeys.ts Houses.keyOf).
  const brick = (key: number, y1: number, ring: [number, number][]): Prism => ({ ...block(brickOf.get(key) ?? wallBrick(key), -0.15, y1, ring), hk: key });
  const brickOf = new Map<number, string>();
  /** Whether a hedge, fence or wall of the data runs alongside a piece (within 1.2 m of its middle, within 25 degrees of it). */
  const alongside = (a: [number, number], b: [number, number]): boolean => {
    const [cx, cz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (const p of k.upright.inBox([cx - 1.2, cz - 1.2, cx + 1.2, cz + 1.2])) {
      if (p.d === undefined || p.y1 <= 0) continue; // on the relief and standing: a hedge, fence or garden wall
      const ring = p.p[0];
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [dx, dz] = [ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]];
        const e = Math.hypot(dx, dz);
        if (e < 0.5 || toRing([ring[j], ring[i]], cx, cz) > 1.2) continue;
        if (Math.abs(dx * ux + dz * uz) / e > Math.cos((25 * Math.PI) / 180)) return true;
      }
    }
    return false;
  };
  const kept: Plots['lines'] = [];
  for (const l of lines) {
    // Its straight pieces less those beside the data's, in runs that still join up; a run shorter than FRONT_MIN is
    // left out (no lone pier or stub where pieces were dropped). Each run is a boundary of its own.
    const runs: [number, number][][] = [];
    for (const [a, b] of straightPieces(l.pts)) {
      if (alongside(a, b)) {
        runs.push([]);
        continue;
      }
      const last = runs.at(-1);
      if (last?.length && last.at(-1) === a) last.push(b);
      else runs.push([a, b]);
    }
    for (const pts of runs) {
      let length = 0;
      for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (pts.length < 2 || length < FRONT_MIN) continue;
      kept.push({ kind: l.kind, key: l.key, pts });
      const pieces = pts.slice(1).map((b, i): [[number, number], [number, number]] => [pts[i], b]);
      const h = stable(l.key, 94);
      if (l.kind === 'hedge') {
        const half = 0.25 + 0.12 * stable(l.key, 93);
        const top = 0.8 + 0.7 * h;
        // One kind along the whole hedge (world/wind.ts HEDGE_KINDS: beech, privet, hawthorn), for its colour through the year.
        const k = stable(l.key, 95);
        const hedgeKind = k < 0.45 ? 0.2 : k < 0.85 ? 0.6 : 0.9;
        for (const [a, b] of pieces) fronts.push({ ...block('nb_hedge', -0.15, +top.toFixed(2), slab(a, b, half, half)), hedgeKind } as Prism);
      } else if (l.kind === 'wall') {
        const top = +(0.45 + 0.25 * h).toFixed(2);
        for (const [a, b] of pieces) {
          fronts.push(brick(l.key, top, slab(a, b, 0.11, 0.11)));
          fronts.push(block('bluestone', top, top + 0.06, slab(a, b, 0.15, 0.11)));
        }
        // Piers at its ends and between, a hand higher, capped.
        for (const [p, d] of piersAlong(pts, PIER_EVERY)) {
          const a: [number, number] = [p[0] - d[0] * 0.19, p[1] - d[1] * 0.19];
          const b: [number, number] = [p[0] + d[0] * 0.19, p[1] + d[1] * 0.19];
          fronts.push(brick(l.key, top + 0.3, slab(a, b, 0.19)));
          fronts.push(block('bluestone', top + 0.3, top + 0.36, slab(a, b, 0.22, 0.03)));
        }
      } else if (l.kind === 'panel') {
        // Precast concrete: panels 5 cm thick slotted between posts 12 cm square, weathered grey (the poles' concrete).
        for (const [a, b] of pieces) fronts.push(block('pole', -0.15, PANEL_TOP, slab(a, b, 0.025)));
        for (const [p, d] of piersAlong(pts, PANEL_POST)) {
          const a: [number, number] = [p[0] - d[0] * 0.06, p[1] - d[1] * 0.06];
          const b: [number, number] = [p[0] + d[0] * 0.06, p[1] + d[1] * 0.06];
          fronts.push(block('pole', -0.15, PANEL_TOP + 0.08, slab(a, b, 0.06)));
        }
      } else {
        const top = +(0.95 + 0.25 * h).toFixed(2);
        for (const [a, b] of pieces) fronts.push(block('fence', -0.15, top, slab(a, b, 0.015)));
        for (const [p] of piersAlong(pts, MESH_POST)) posts.push([Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, +(top + 0.05).toFixed(2)]);
      }
    }
  }
  return { fronts, posts, lines: kept };

  /** A low wall's brick: the house's own family most of the time, else a red or a brown. */
  function wallBrick(key: number): string {
    const own = houseBrick.get(key);
    const m = own && stable(key, 96) < 0.7 ? own : stable(key, 97) < 0.5 ? 'nb_red' : 'nb_brown';
    brickOf.set(key, m);
    return m;
  }
}

/**
 * Where no front garden's boundary may stand (`clearCircles`: x, z and a radius in m; `clearRings`), given the places
 * (shared/places.json: each spot and its parking spot).
 * - The Zombies places (shared/arenas.mjs), their circle and a margin: the server walks the zombies on its own grid of
 *   the village, which has no boundaries of ours, and Steal the flag's guards on the same grid of their place
 *   (server/flagGuards.mjs). Elsewhere on the flag fields only players move, and they meet the boundaries on their pages.
 * - The portals' pads and the spots they put you and your car out on, and the places' parking spots (/location).
 */
export function frontClear(places: readonly { x: number; z: number; car?: number[] }[]): Required<Pick<PlotInput, 'clearCircles' | 'clearRings'>> {
  const out: [number, number, number][] = [];
  for (const a of ARENAS) if (a.center && a.radius) out.push([a.center[0], a.center[1], a.radius + 2]);
  for (const p of PORTALS) out.push([p.x, p.z, 3], [p.out[0], p.out[1], 2], [p.car[0], p.car[1], 3.5]);
  for (const p of places) {
    out.push([p.x, p.z, 1.5]);
    if (p.car) out.push([p.car[0], p.car[1], 3.5]);
  }
  // The walk-in homes, a margin round each floor's ring, and the end house's garden; the church's Zombies place's yard.
  const rings = [
    ...HOMES.flatMap((h) => h.bands.map((b) => ({ ring: b.ring, margin: 4 }))),
    { ring: END_GARDEN.ring, margin: 1 },
    ...ARENAS.flatMap((a) => (a.also ? [{ ring: a.also, margin: 2 }] : [])),
  ];
  return { clearCircles: out, clearRings: rings };
}
