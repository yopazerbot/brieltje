import { edgeBeds, frontGarden, type FrontPlant } from './frontGardens';
import type { Prism } from './houseData';
import { inside, isBrick, stable } from './houseKeys';
import { OUTBUILDING } from './outbuildings';
import { PANEL_TOP } from './panelFences';
import { box, clockwise, isCover, isWild, piersAlong, Points, Streets, Surfaces, toRing, type PlotInput, type Plots } from './plots';
import { HOMES } from '../../shared/homes.mjs';

/**
 * The back gardens of the village's generated houses, in numbers only (world/villagePlots.ts hands them to main.ts with
 * the front plots; world/backGardens.test.mjs checks them). From the air and from the side streets the ground behind the
 * houses was one flat lawn. A Flemish back garden has a paved terrace against the back wall, a lawn, a shed at the far
 * end, a hedge or a fence along each side, a small tree or two, and now and then a washing line, a trampoline, a
 * greenhouse, a swing, a compost bin or a vegetable patch. Made up, not any real garden's contents: each is picked by the
 * house's key (its corner in model coordinates), so every player sees the same garden.
 *
 * A home is a wall block with a ground-floor door, or a storey-high block of HOME_MIN m² built against no bigger one,
 * with its annexes; our hand-made houses (`modelHomes`) are homes too. Its back is the side away from the street it faces
 * (its front path's door, else the nearest street, else its door's), squared to its walls. The garden is the ground
 * straight behind it, as wide as the house, up to the first thing that stands (another house, a shed, a hedge or a fence
 * of the data), a street, a field, a wood, a declared meadow or water. One open beyond DEEP_MAX is furnished to a depth of
 * its own and closed off there with the hedge or fence of its sides; a paddock (world/groundShade.ts shades those) is left
 * as it is, but for the houses of the street models (Kapellenhoek, Molenhoek): a plot of theirs is fenced off from it. Nothing goes near our other
 * models, the landmarks, the private homes, the places the server plays on its own grid (as the front gardens:
 * frontClear) or the villagers' ways; nothing on a drive, the data's paving, a tree or a pond.
 *
 * Terraces and vegetable patches are ground covers as the data's, hedges and fences blocks on the relief (drawn by the
 * village's tiles in materials the game already loads, walked against on the page only, as the front gardens'
 * boundaries); the trees are tree spots for the village's own trees. The sheds (each with a block walked against) and the
 * props (washing lines, trampolines, swings, greenhouses, compost bins) are drawn by world/gardenProps.ts. `light` (a
 * phone): the terraces and the sheds only.
 */

/** The deepest garden furnished (m); one open further is a paddock or a meadow, left as it is. */
const DEEP_MAX = 34;
/** A garden open beyond DEEP_MAX is furnished this deep (m), and up to this much deeper by its key. */
const OPEN_DEPTH = 14;
const OPEN_MORE = 8;
/** A lawn over this (m²) is a paddock (world/groundShade.ts PASTURE). */
const PADDOCK = 1500;
/** The shallowest garden furnished (m), and the narrowest. */
const DEEP_MIN = 4.5;
const WIDE_MIN = 3;
/** A home's ground floor at least this big (m²), and not bigger (a farm's barn and house under one roof). */
const HOUSE_MIN = 25;
const HOUSE_MAX = 420;
/** A block without a door of the data this big (m²) or more, standing on its own, is a home. */
const HOME_MIN = 50;
/** A block built against another this many times its size or less is an annex of it (a house in a terraced row is not). */
const ANNEX = 0.6;
/** The rays into the garden: a column every COLUMN m across, a sample every STEP m along. */
const COLUMN = 0.8;
const STEP = 0.5;
/** Nothing within this of our models' houses and streets (m), of the private homes, of the villagers' ways. */
const MODEL_CLEAR = 8;
const HOME_CLEAR = 15;
const WALKWAY_CLEAR = 1.2;
/** A standing block under this (m²) that stops a ray is a shed of the data: the garden has one. */
const SHED_AREA = 30;
/** Shares: a terrace where the ground behind is lawn, a shed, trees (one, two), each prop. */
const TERRACE = 0.9;
const SHED = 0.75;
const ONE_TREE = 0.42;
const TWO_TREES = 0.18;
const WASHING = 0.3;
const TRAMPOLINE = 0.12;
const SWING = 0.07;
const GREENHOUSE = 0.08;
const COMPOST = 0.3;
const VEGETABLES = 0.12;
const PATH = 0.6;
/** The dividers' shares: a clipped hedge, a wooden fence, concrete plates, a mesh fence. */
const DIV_HEDGE = 0.45;
const DIV_WOOD = 0.25;
const DIV_PLATE = 0.15;
/** No tree within this of another (m), nor within this of a wall or a shed. */
const TREE_GAP = 4;
const TREE_WALL = 2.2;

export type PropKind = 'washing' | 'trampoline' | 'swing' | 'greenhouse' | 'compost';
/** A prop's foot: its kind, place and turn (its front +z turned by yaw, as three.js turns about y). */
export interface GardenProp {
  kind: PropKind;
  x: number;
  z: number;
  yaw: number;
}
export interface GardenTree {
  x: number;
  z: number;
  y: number;
  h: number;
  r: number;
  /** The tree's kind (world/cardTrees.ts Kind): 0 broad-leaved, 1 birch, 4 fruit */
  k: number;
}
/** A garden as worked out: its house's key, its outline and size, and the outlines of what was put in it (for the test). */
export interface Garden {
  key: number;
  ring: [number, number][];
  depth: number;
  width: number;
  items: { what: string; ring: [number, number][] }[];
}
/**
 * A shed, drawn by world/gardenProps.ts: its foot's middle, turned by `yaw` (its front, the door's side, toward the house
 * is its +z), `w` across and `d` deep (m). A pent roof falls from `eave` + `rise` at the front to `eave` at the back; a
 * low gable rises from `eave` to `eave` + `rise` along its middle, front to back.
 */
export interface GardenShed {
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  eave: number;
  rise: number;
  roof: 'pent' | 'gable';
  /** Felt (dark, its rolls' laps across the slope) or corrugated sheets (ribs down the slope) */
  sheet: 'felt' | 'corrugated';
  /** Timber boards, metal sheets, or brick to the eave (world/backGardens.ts gives the brick as a block of the house's) */
  walls: 'timber' | 'metal' | 'brick';
  /** The boards run up and down or across */
  boards: 'up' | 'across';
  /** The stain or the paint, by number (world/gardenProps.ts) */
  colour: number;
  /** One door or two, its middle across the front (m from the middle) */
  doors: 1 | 2;
  doorAt: number;
  /** A small window in a side */
  window: boolean;
  /** Its walls and roof as one block, walked against only */
  solid: Prism;
}
export interface BackGardens {
  /** Terraces and vegetable patches: ground covers as the data's */
  covers: Prism[];
  /** Hedges, fences and the brick sheds' walls: blocks on the relief, as the data's */
  blocks: Prism[];
  sheds: GardenShed[];
  /** The mesh fences' posts: x, z, height, as the data's */
  posts: [number, number, number][];
  trees: GardenTree[];
  props: GardenProp[];
  gardens: Garden[];
  /** The front gardens' beds (their covers are in `covers`) and what grows in them (world/frontGardens.ts) */
  beds: Pt[][];
  plants: FrontPlant[];
}
export interface GardenOptions {
  /** A phone: the terraces and the sheds only */
  light?: boolean;
  /** The gardens' lawns and the declared meadows (data/village.json grass): a garden ends at a meadow; a paddock is left */
  grass?: { lawns: { p: Pt[][] }[]; meadows: { p: Pt[][] }[] };
  /** The front plots' paths and drives, and the front gardens' boundaries (world/plots.ts) */
  plots?: Pick<Plots, 'covers' | 'fronts' | 'ways'> & Partial<Pick<Plots, 'lines'>>;
  /**
   * Our hand-made houses among the generated ones (world/villageHouses.ts): each its `replaces` rings (the generated
   * house's wall blocks and roofs it stands in for). A home as a generated house is, with a back garden of its own.
   */
  modelHomes?: Pt[][][];
  /** The houses of our street models (their `outlines`): a back garden each, their fronts are the models' own. Not on a phone. */
  streetHomes?: Pt[][];
}

type Pt = [number, number];
const CELL = 4;
/** A ring goes into the cells this much (m) round its margin too: a test may ask for up to this much more. */
const PAD = 0.6;
const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + cz + 32768;

/** Rings with a margin each, in cells of CELL m (each in every cell its box and margin touch): which one holds a point. */
class Rings<T> {
  private cells = new Map<number, { ring: Pt[]; margin: number; box: number[]; tag: T }[]>();
  add(ring: Pt[], margin: number, tag: T): void {
    const b = box(ring);
    const e = { ring, margin, box: b, tag };
    const m = margin + PAD;
    for (let cx = Math.floor((b[0] - m) / CELL); cx <= Math.floor((b[2] + m) / CELL); cx++) {
      for (let cz = Math.floor((b[1] - m) / CELL); cz <= Math.floor((b[3] + m) / CELL); cz++) {
        const k = cellKey(cx, cz);
        const c = this.cells.get(k);
        if (c) c.push(e);
        else this.cells.set(k, [e]);
      }
    }
  }
  /** Every ring within its margin (plus `extra`) of (x, z). */
  all(x: number, z: number, extra = 0): T[] {
    const out: T[] = [];
    for (const { ring, margin, box: b, tag } of this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const m = margin + extra;
      if (x < b[0] - m || x > b[2] + m || z < b[1] - m || z > b[3] + m) continue;
      if (inside(ring, x, z) || (m > 0 && toRing(ring, x, z) < m)) out.push(tag);
    }
    return out;
  }
  /** The first ring within its margin (plus `extra`) of (x, z), or undefined. */
  at(x: number, z: number, extra = 0): T | undefined {
    const c = this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!c) return undefined;
    for (const { ring, margin, box: b, tag } of c) {
      const m = margin + extra;
      if (x < b[0] - m || x > b[2] + m || z < b[1] - m || z > b[3] + m) continue;
      if (inside(ring, x, z) || (m > 0 && toRing(ring, x, z) < m)) return tag;
    }
    return undefined;
  }
}

/** A ring's area (m²). */
function area(ring: Pt[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return Math.abs(a) / 2;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** The back gardens, all at once (world/backGardens.test.mjs). */
export function backGardens(input: PlotInput, options: GardenOptions = {}): BackGardens {
  const steps = gardenSteps(input, options);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/** What stops a ray into a garden or keeps a thing out: */
type Stop = 'wall' | 'shed' | 'edge' | 'ours' | 'keep';

/**
 * The back gardens, in slices: the generator yields every `slice` houses, so the page can let a frame through now and
 * then (world/villagePlots.ts), and returns them at the end.
 */
export function* gardenSteps(input: PlotInput, options: GardenOptions = {}, slice = 25): Generator<void, BackGardens> {
  const { groundAt } = input;
  const light = !!options.light;
  const plots = options.plots;
  // The ground covers (the data's and the front plots' paths and drives), the streets and the village's road surface.
  const covers = new Surfaces();
  const roads = new Surfaces();
  // What stands: walls, sheds, hedges, fences, walls of our models, the front gardens' boundaries. A canopy or a balcony
  // overhead (its foot over STAND_LOW) and the flat roofs' lids are no obstacle.
  const standing = new Rings<Stop>();
  const STAND_LOW = 2;
  const addStanding = (p: Prism) => {
    if (p.m === 'nb_roof' || p.m === 'pool_water') return;
    const ring = p.p[0];
    if (p.d === undefined) {
      const [cx, cz] = ring[0];
      if (p.y0 > groundAt(cx, cz) + STAND_LOW) return;
    }
    standing.add(ring, 0, p.d !== undefined ? 'edge' : area(ring) < SHED_AREA ? 'shed' : 'wall');
  };
  for (const p of [...input.prisms, ...(input.beside ?? [])]) {
    if (isCover(p)) {
      covers.add(p);
      if (p.m === 'road' || p.m === 'pave_grey') roads.add(p);
    } else addStanding(p);
  }
  // The rest of the road as it is drawn (24 Dec 2026: a flower bed stood on Molenhoek's old carriageway).
  const pieces = new Surfaces();
  for (const p of input.fills ?? []) pieces.add({ m: 'road', y0: 0, y1: 0, p });
  for (const p of plots?.covers ?? []) covers.add(p);
  for (const p of plots?.fronts ?? []) addStanding(p);
  for (const p of input.standing ?? []) standing.add(p.p[0], 0, 'wall');
  // Ground kept clear: the landmarks and the football ground, our models' houses, streets and open ground, the private
  // homes, the places the server plays on its own grid, the portals and parking spots, water.
  const keep = new Rings<Stop>();
  for (const ring of input.keepOut) keep.add(ring, 2, 'keep');
  // A hand-made house stands as the house it stands in for: no more than its outline is kept clear.
  const ringKey = (r: Pt[]) => `${r[0][0]}|${r[0][1]}|${r.length}`;
  const homeRings = new Set((options.modelHomes ?? []).flat().map(ringKey));
  // Round a street model's houses, only the gardens of such houses.
  const streetHomes = light ? [] : (options.streetHomes ?? []);
  const streetSide = new Rings<Stop>();
  let atStreet = false;
  for (const ring of streetHomes) {
    homeRings.add(ringKey(ring));
    streetSide.add(ring, MODEL_CLEAR, 'keep');
    standing.add(ring, 0, 'wall');
  }
  for (const ring of input.models) if (!homeRings.has(ringKey(ring))) keep.add(ring, MODEL_CLEAR, 'keep');
  for (const ring of input.standIns ?? []) if (!homeRings.has(ringKey(ring))) keep.add(ring, MODEL_CLEAR, 'keep');
  for (const ring of (options.modelHomes ?? []).flat()) standing.add(ring, 0, 'wall');
  for (const ring of input.openGround ?? []) keep.add(ring, 2, 'keep');
  for (const ring of input.modelPaving ?? []) keep.add(ring, 1, 'keep');
  for (const r of input.clearRings ?? []) keep.add(r.ring, r.margin + 2, 'keep');
  for (const h of HOMES) for (const b of h.bands) keep.add(b.ring as Pt[], HOME_CLEAR, 'keep');
  for (const d of input.dips) if (d.water !== undefined) keep.add(d.rim, 1, 'keep');
  for (const w of plots?.ways ?? []) keep.add(w.ring, 0.4, 'keep');
  // The places' circles as rings of twelve corners.
  for (const [x, z, r] of input.clearCircles ?? []) keep.add(Array.from({ length: 12 }, (_, i) => [x + Math.cos((i * Math.PI) / 6) * r, z + Math.sin((i * Math.PI) / 6) * r] as Pt), 2, 'keep');
  // The villagers' ways: each segment as a thin ring with a margin.
  for (const w of input.walkways ?? []) {
    for (let i = 0; i + 3 < w.length; i += 2) keep.add([[w[i], w[i + 1]], [w[i + 2], w[i + 3]]], WALKWAY_CLEAR, 'keep');
  }
  // The declared meadows end a garden; the lawns over PADDOCK m² are paddocks.
  for (const m of options.grass?.meadows ?? []) keep.add(m.p[0], 0, 'edge');
  const paddocks = new Rings<true>();
  for (const l of options.grass?.lawns ?? []) if (area(l.p[0]) > PADDOCK) paddocks.add(l.p[0], 0, true);
  // The terraces, vegetable patches and props put down so far: later gardens' things keep off them.
  const flat = new Rings<Stop>();
  yield;
  const streets = new Streets(input.runs);
  const onStreet = (x: number, z: number) => !!streets.at(x, z) || roads.at(x, z).length > 0;
  const trees = new Points(input.trees.map((t) => [t.x, t.z] as Pt), (t) => t);
  const things = new Points(input.things, (t) => [t[0], t[1]]);
  const placedTrees: Pt[] = [];
  const treeNear = (x: number, z: number, r: number) =>
    trees.some(x, z, (t) => Math.hypot(t[0] - x, t[1] - z) < r) || placedTrees.some((t) => Math.hypot(t[0] - x, t[1] - z) < r);
  const cars = new Points(input.cars, (c) => [c[0], c[1]]);
  /** The way out of every door and garage door, a neighbour's too: nothing of a garden stands or grows before one. */
  const outs = new Rings<Stop>();
  for (const o of [...input.openings, ...(input.modelHouses ?? []).flatMap((m) => m.doors)]) {
    if (o.k !== 'd' && o.k !== 'g') continue;
    const [dx, dz] = [o.n[0] * (o.k === 'g' ? 4.5 : 1.5), o.n[1] * (o.k === 'g' ? 4.5 : 1.5)];
    outs.add([o.a, o.b, [o.b[0] + dx, o.b[1] + dz], [o.a[0] + dx, o.a[1] + dz]], 0, 'keep');
  }

  /** What stops the ground at (x, z) being a garden's: a street, a field or a wood, something standing, ground kept clear. */
  const stopAt = (x: number, z: number, margin: number): Stop | null => {
    if (onStreet(x, z) || pieces.at(x, z).length) return 'keep';
    const s = standing.at(x, z, margin);
    if (s) return s;
    const k = keep.at(x, z) ?? (atStreet ? undefined : streetSide.at(x, z));
    if (k) return k;
    if (covers.at(x, z).some((c) => isWild(c) || c.m === 'road')) return 'edge';
    return null;
  };
  /** Whether a rectangle (its outline) is free for a thing: nothing standing, kept clear, paved or put down within `margin`; nor a door's way out, unless it is something to walk on (`trod`). */
  const clear = (ring: Pt[], margin: number, paved = true, close = 0.5, trod = false): boolean => {
    const b = box(ring);
    // Its edges and inside, sampled every `close` m.
    for (let x = b[0]; x <= b[2] + 1e-6; x += close) {
      for (let z = b[1]; z <= b[3] + 1e-6; z += close) {
        if (!inside(ring, x, z) && toRing(ring, x, z) > close * 0.75) continue;
        if (stopAt(x, z, margin) || flat.at(x, z, margin)) return false;
        if (!trod && outs.at(x, z, margin)) return false;
        if (paved && covers.at(x, z).length) return false;
        if (treeNear(x, z, 0.8 + margin)) return false;
        if (things.some(x, z, (t) => Math.hypot(t[0] - x, t[1] - z) < t[2] + margin)) return false;
        if (cars.some(x, z, (c) => Math.hypot(c[0] - x, c[1] - z) < 2.6 + margin)) return false;
      }
    }
    for (const [x, z] of ring) if (stopAt(x, z, margin) || flat.at(x, z, margin)) return false;
    return true;
  };

  // The homes: each wall block on the ground with a door on the ground floor (each house of a terraced row is a block of its
  // own; world/houseKeys.ts Houses would take a row of one brick as one house), with the blocks that touch it and have no
  // door (an extension at the back, a garage beside it), each going with the biggest home it touches.
  const ground = new Rings<Prism>();
  const feet = input.prisms.filter((p) => isBrick(p.m) && p.d === undefined && p.y0 < groundAt(p.p[0][0][0], p.p[0][0][1]) + 1);
  for (const p of feet) ground.add(p.p[0], 0, p);
  const doorsOf = new Map<Prism, Pt[]>();
  for (const o of input.openings) {
    if (o.k !== 'd') continue;
    const [mx, mz] = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
    if (o.y[0] - groundAt(mx, mz) > 0.6) continue;
    const l = Math.hypot(o.n[0], o.n[1]) || 1;
    const p = ground.at(mx - (o.n[0] / l) * 0.3, mz - (o.n[1] / l) * 0.3);
    if (!p) continue;
    const list = doorsOf.get(p);
    const n: Pt = [o.n[0] / l, o.n[1] / l];
    if (list) list.push(n);
    else doorsOf.set(p, [n]);
  }
  /** The biggest block on the ground that `p` is built against and that passes `test`, where `p` is its annex (ANNEX). */
  const biggest = (p: Prism, test: (q: Prism) => boolean) => {
    let best: Prism | null = null;
    for (const [x, z] of p.p[0]) for (const q of ground.all(x, z, 0.15)) if (q !== p && test(q) && area(q.p[0]) * ANNEX > area(p.p[0]) && (!best || area(q.p[0]) > area(best.p[0]))) best = q;
    return best;
  };
  // A small block with the door (a porch, an entrance) stands for the bigger block it is built against.
  for (const [p, doors] of [...doorsOf]) {
    if (area(p.p[0]) >= 40) continue;
    const best = biggest(p, () => true);
    if (!best) continue;
    doorsOf.delete(p);
    doorsOf.set(best, [...(doorsOf.get(best) ?? []), ...doors]);
  }
  const homes = new Map<Prism, Prism[]>([...doorsOf.keys()].map((p) => [p, [p]]));
  for (const ring of streetHomes) {
    const p: Prism = { m: 'street', y0: 0, y1: 3, p: [ring] };
    homes.set(p, [p]);
  }
  // The hand-made houses: their rings as blocks, the first (its wall block's: world/villageHouses.test.mjs) its key's.
  for (const rings of options.modelHomes ?? []) {
    if (!rings.length) continue;
    const [main, ...rest] = rings.map((ring): Prism => ({ m: 'model', y0: 0, y1: 3, p: [ring] }));
    homes.set(main, [main, ...rest]);
  }
  // The data has doors on about half the houses: a block HOME_MIN m² or more that stands on its own (built against no
  // bigger block), a storey high, is a home too (its front then the way to the nearest street).
  for (const p of feet) {
    if (homes.has(p) || area(p.p[0]) < HOME_MIN || p.y1 - p.y0 < 2.4 || biggest(p, () => true)) continue;
    homes.set(p, [p]);
  }
  // The other blocks go with the biggest home they are built against (an extension at the back, a garage beside it).
  for (const p of feet) {
    if (homes.has(p)) continue;
    const best = biggest(p, (q) => homes.has(q));
    if (best) homes.get(best)!.push(p);
  }
  // Each home's front: the way out of its front path or drive (world/plots.ts), by the block it starts from.
  const frontOf = new Map<Prism, Pt>();
  for (const w of plots?.ways ?? []) {
    const p = ground.at(w.from[0] - w.n[0] * 0.3, w.from[1] - w.n[1] * 0.3);
    if (p && (!frontOf.has(p) || w.kind === 'path')) frontOf.set(p, w.n);
  }
  // A street model's house has its front where its door is (data/modelDoors.json).
  const modelDoorsOf = new Map((input.modelHouses ?? []).map((h) => [ringKey(h.ring), h.doors]));
  for (const p of homes.keys()) {
    if (p.m !== 'street') continue;
    const doors = modelDoorsOf.get(ringKey(p.p[0])) ?? [];
    const d = doors.find((o) => o.k === 'd') ?? doors[0];
    if (d) frontOf.set(p, [d.n[0], d.n[1]]);
  }
  /** A home's key: from the corner of its door's block furthest west (then north), as world/houseKeys.ts keys a house. */
  const keyOf = (p: Prism) => {
    const [x, z] = p.p[0].reduce((f, q) => (q[0] < f[0] - 1e-6 || (Math.abs(q[0] - f[0]) < 1e-6 && q[1] < f[1]) ? q : f));
    return stable(Math.round(x * 10) / 10, Math.round(z * 10) / 10, 211);
  };

  const out: BackGardens = { covers: [], blocks: [], sheds: [], posts: [], trees: [], props: [], gardens: [], beds: [], plants: [] };
  const planted = (g: { beds: Pt[][]; plants: FrontPlant[] }) => {
    for (const b of g.beds) {
      out.covers.push(cover('bed_soil', b));
      flat.add(b, 0, 'ours');
    }
    out.beds.push(...g.beds);
    out.plants.push(...g.plants);
  };
  // The openings on the ground floor, by the block they are in.
  const openingsOf = new Map<Prism, { a: Pt; b: Pt; k: string; sill: number }[]>();
  if (!light) {
    for (const o of input.openings) {
      const [mx, mz] = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
      const sill = o.y[0] - groundAt(mx, mz);
      if (sill > 2) continue;
      const l = Math.hypot(o.n[0], o.n[1]) || 1;
      const p = ground.at(mx - (o.n[0] / l) * 0.3, mz - (o.n[1] / l) * 0.3);
      if (p) openingsOf.set(p, [...(openingsOf.get(p) ?? []), { a: o.a, b: o.b, k: o.k, sill }]);
    }
  }
  // The hand-made houses whose doors are known (data/modelDoors.json), and all their doors and outlines: of a row that
  // several of them stand in for, one's outline may run along another's wall, past its door.
  const known = new Set((input.modelHouses ?? []).map((h) => ringKey(h.ring)));
  const modelDoors = (input.modelHouses ?? []).flatMap((h) => h.doors.map((o) => ({ a: o.a, b: o.b, k: o.k, sill: 0 })));
  const modelRings = [
    ...(options.modelHomes ?? []).flat(),
    // and the way out of each door, 2.5 m of it: a door round the corner opens onto the front too
    ...(input.modelHouses ?? []).flatMap((h) => h.doors.map((o) => [o.a, o.b, [o.b[0] + o.n[0] * 2.5, o.b[1] + o.n[1] * 2.5], [o.a[0] + o.n[0] * 2.5, o.a[1] + o.n[1] * 2.5]] as Pt[])),
  ];
  const cover = (m: string, ring: Pt[]): Prism => ({ m, y0: -0.15, y1: -0.075, d: 8, p: [clockwise(ring)] });
  const block = (m: string, y0: number, y1: number, ring: Pt[]): Prism => ({ m, y0, y1, d: 8, p: [clockwise(ring)] });
  const put = (p: Prism) => {
    out.blocks.push(p);
    standing.add(p.p[0], 0, p.m === 'nb_hedge' || p.m === 'fence' || p.m === 'pole' ? 'edge' : 'shed');
  };

  // In the order of the houses' keys, so every page puts the same things in the same gardens (a later garden keeps off an
  // earlier one's).
  const order = [...homes.keys()].map((p) => ({ p, key: keyOf(p) })).sort((a, b) => Number(a.p.m === 'street') - Number(b.p.m === 'street') || a.key - b.key);
  let done = 0;
  for (const { p: main, key } of order) {
    if (++done % slice === 0) yield;
    const feet = homes.get(main)!;
    atStreet = main.m === 'street';
    const floor = main.m === 'model' ? area(main.p[0]) : feet.reduce((s, p) => s + area(p.p[0]), 0);
    if (floor < HOUSE_MIN || floor > HOUSE_MAX) continue;
    const corners = feet.flatMap((p) => p.p[0]);
    const [cx, cz] = corners.reduce(([sx, sz], q) => [sx + q[0] / corners.length, sz + q[1] / corners.length], [0, 0]);
    // Its walls' run: the longest side of its biggest block.
    const big = feet.reduce((a, b) => (area(b.p[0]) > area(a.p[0]) ? b : a));
    let axis: Pt = [1, 0];
    let longest = 0;
    const ring = big.p[0];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const l = Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
      if (l > longest) [longest, axis] = [l, [(ring[i][0] - ring[j][0]) / l, (ring[i][1] - ring[j][1]) / l]];
    }
    // Its front: the way out of its front path or drive, else toward the nearest street, else its door's (a house down a
    // lane of its own).
    let front = frontOf.get(main);
    if (!front) {
      let best = Infinity;
      for (let a = 0; a < 16; a++) {
        const d: Pt = [Math.cos((a * Math.PI) / 8), Math.sin((a * Math.PI) / 8)];
        for (let t = 2; t < Math.min(best, 40); t += 1) {
          if (onStreet(cx + d[0] * t, cz + d[1] * t)) {
            best = t;
            front = d;
            break;
          }
        }
      }
    }
    front ??= doorsOf.get(main)?.[0];
    if (!front) continue; // no street near and no door: a farm's building down a track
    // Squared to its walls: the wall direction nearest the front's.
    const dirs: Pt[] = [axis, [-axis[0], -axis[1]], [-axis[1], axis[0]], [axis[1], -axis[0]]];
    const f = dirs.reduce((a, b) => (b[0] * front![0] + b[1] * front![1] > a[0] * front![0] + a[1] * front![1] ? b : a));
    const u: Pt = [-f[0], -f[1]]; // into the garden
    const s: Pt = [-u[1], u[0]]; // across it
    let back = -Infinity;
    let s0 = Infinity;
    let s1 = -Infinity;
    for (const [x, z] of corners) {
      back = Math.max(back, (x - cx) * u[0] + (z - cz) * u[1]);
      const a = (x - cx) * s[0] + (z - cz) * s[1];
      s0 = Math.min(s0, a);
      s1 = Math.max(s1, a);
    }
    const O: Pt = [cx + u[0] * back, cz + u[1] * back];
    const at = (du: number, ds: number): Pt => [O[0] + u[0] * du + s[0] * ds, O[1] + u[1] * du + s[1] * ds];
    const rect = (u0: number, u1: number, a0: number, a1: number): Pt[] => [at(u0, a0), at(u1, a0), at(u1, a1), at(u0, a1)].map(([x, z]) => [round(x), round(z)] as Pt);

    // The front: its beds and plants. Before a hand-made house only where its model's doors are known.
    if (!light && main.m !== 'model' && !atStreet) floor > OUTBUILDING.area && planted(frontGarden({ key, rings: feet.map((p) => p.p[0]), front: f, openings: feet.flatMap((p) => openingsOf.get(p) ?? []), clear }));
    else if (!light && known.has(ringKey(main.p[0]))) {
      const by = (q: Pt) => Math.hypot(q[0] - cx, q[1] - cz) < 40;
      planted(frontGarden({ key, rings: feet.map((p) => p.p[0]), front: f, openings: modelDoors.filter((o) => by(o.a)), clear, models: modelRings.filter((r) => r.some(by)) }));
    }

    // The rays: how deep the garden runs behind each column, and what stopped it.
    const cols: { a: number; depth: number; by: Stop | 'open' }[] = [];
    const n = Math.max(2, Math.round((s1 - s0 - 0.6) / COLUMN) + 1);
    for (let i = 0; i < n; i++) {
      const a = s0 + 0.3 + ((s1 - s0 - 0.6) * i) / (n - 1);
      let depth = 0;
      let by: Stop | 'open' = 'open';
      for (let t = 0.4; t <= DEEP_MAX; t += STEP) {
        const [x, z] = at(t, a);
        const stop = stopAt(x, z, 0.26);
        if (stop) {
          by = stop;
          break;
        }
        depth = t;
      }
      cols.push({ a, depth, by });
    }
    // The widest run of columns DEEP_MIN deep; the garden as deep as the shallowest of them.
    let run: [number, number] | null = null;
    for (let i = 0; i < cols.length; i++) {
      if (cols[i].depth < DEEP_MIN) continue;
      let j = i;
      while (j + 1 < cols.length && cols[j + 1].depth >= DEEP_MIN) j++;
      if (!run || j - i > run[1] - run[0]) run = [i, j];
      i = j;
    }
    if (!run) continue;
    const span = cols.slice(run[0], run[1] + 1);
    // Open all the way on most columns: a garden that runs into a big lawn. It is furnished to a depth of its own and closed
    // off there; a paddock (a plot over PADDOCK m² of lawn: world/groundShade.ts) is left as it is.
    const open = span.filter((c) => c.by === 'open').length > span.length / 2;
    const mid = (span[0].a + span[span.length - 1].a) / 2;
    if (open && !atStreet && paddocks.at(...at(12, mid))) continue;
    const depth = Math.min(open ? OPEN_DEPTH + OPEN_MORE * stable(key, 207) : Infinity, ...span.map((c) => c.depth));
    const a0 = run[0] === 0 ? s0 : span[0].a - 0.3;
    const a1 = run[1] === cols.length - 1 ? s1 : span[span.length - 1].a + 0.3;
    const width = a1 - a0;
    if (width < WIDE_MIN) continue;
    const hasShed = span.some((c) => c.by === 'shed' && c.depth < depth + 3);
    const garden: Garden = { key, ring: rect(0, depth, a0, a1), depth, width, items: [] };
    const h = (n: number) => stable(key, n);
    const keepFlat = (what: string, r: Pt[]) => {
      flat.add(r, 0, 'ours');
      garden.items.push({ what, ring: r });
    };

    // The terrace against the back wall, where the ground there is lawn (the data's paving is a terrace already).
    let terrace = 0;
    if (h(201) < TERRACE) {
      terrace = Math.min(2.5 + 1.5 * h(202), depth * 0.35);
      const w = width < 7 ? width : width * (0.55 + 0.45 * h(203));
      const [t0, t1] = h(204) < 0.5 ? [a0, a0 + w] : [a1 - w, a1];
      // From a hand's breadth off the back wall (its own walls stand at its edge: left out of the test, below).
      const r = rect(0.03, terrace, t0 + 0.05, t1 - 0.05);
      if (clear(rect(0.3, terrace, t0 + 0.05, t1 - 0.05), 0, true, 0.5, true)) {
        const pick = h(205);
        out.covers.push(cover(pick < 0.45 ? 'pave_light' : pick < 0.7 ? 'pave_warm' : pick < 0.9 ? 'concrete' : 'gravel', r));
        keepFlat('terrace', r);
      } else terrace = 1.2;
    }

    let shed: Pt[] | null = null;
    let shedSpan: [number, number] | null = null;
    if (!light) {
      // The dividers along both sides: a hedge or a fence from the terrace's end (a neighbour's done one stands already).
      const d = h(221);
      const kind = d < DIV_HEDGE ? 'hedge' : d < DIV_HEDGE + DIV_WOOD ? 'wood' : d < DIV_HEDGE + DIV_WOOD + DIV_PLATE ? 'plate' : 'mesh';
      /** One of them from `from` to `to`: along a side (`at` across the garden), or along the far end (`at` into it). */
      const divider = (from: number, to: number, line: number, across: boolean) => {
        const strip = (f0: number, half: number) => (across ? rect(line - half, line + half, f0, to) : rect(f0, to, line - half, line + half));
        const [a, b] = across ? [at(line, from), at(line, to)] : [at(from, line), at(to, line)];
        /** Posts along it, `half` thick, as blocks */
        const posts = (m: string, step: number, half: number, top: number) => {
          for (const [p, dir] of piersAlong([a, b], step)) {
            const q = (x: number, y: number): Pt => [p[0] + dir[0] * x - dir[1] * y, p[1] + dir[1] * x + dir[0] * y];
            put(block(m, -0.15, top, [q(-half, -half), q(half, -half), q(half, half), q(-half, half)]));
          }
        };
        let r: Pt[];
        if (kind === 'hedge') {
          const half = 0.28 + 0.1 * h(222);
          r = strip(across ? from : from + half, half);
          put({ ...block('nb_hedge', -0.15, +(1.5 + 0.4 * h(223)).toFixed(2), r), hedgeKind: h(224) < 0.55 ? 0.2 : 0.6 } as Prism);
        } else if (kind === 'wood') {
          // Timber panels 1.8 m high between square posts.
          r = strip(from, 0.02);
          put(block('cladding', -0.15, 1.8, r));
          posts('cladding', 1.8, 0.045, 1.88);
        } else if (kind === 'plate') {
          // Precast concrete plates between posts, as the panel fences along the lanes (world/plots.ts).
          r = strip(from, 0.025);
          put(block('pole', -0.15, PANEL_TOP, r));
          posts('pole', 2, 0.06, PANEL_TOP + 0.08);
        } else {
          const top = +(1 + 0.25 * h(225)).toFixed(2);
          r = strip(from, 0.015);
          put(block('fence', -0.15, top, r));
          for (const [p] of piersAlong([a, b], 2.5)) out.posts.push([Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, +(top + 0.05).toFixed(2)]);
        }
        garden.items.push({ what: kind === 'hedge' ? 'hedge' : 'fence', ring: r });
      };
      const free = (x: number, z: number, tree = 0.8) =>
        !(stopAt(x, z, 0.5) || flat.at(x, z, 0.3) || outs.at(x, z, 0.3) || cars.some(x, z, (c) => Math.hypot(c[0] - x, c[1] - z) < 2.8) || trees.some(x, z, (q) => Math.hypot(q[0] - x, q[1] - z) < tree));
      const sides: boolean[] = [];
      for (const [side, edge] of [[a0, a0 === s0], [a1, a1 === s1]] as [number, boolean][]) {
        sides.push(false);
        if (!edge) continue; // the garden stops short of the house's side: a neighbour's wall or the data's hedge is there
        // The samples along the line that are free, walked back from the far end; closed off there, a way in stays open by the house.
        let from = depth;
        for (let t = depth; t >= Math.max(open ? 1.4 : 0.6, terrace * 0.5); t -= STEP) {
          if (!free(...at(t, side))) break;
          from = t;
        }
        if (depth - from < 3) continue;
        divider(from, depth, side, false);
        sides[sides.length - 1] = true;
      }
      // The far end of a garden that is open there, between its sides' lines (off their own blocks).
      if (open) {
        const e0 = a0 + (sides[0] ? 0.55 : 0);
        const e1 = a1 - (sides[1] ? 0.55 : 0);
        let all = e1 - e0 >= 2.5;
        for (let a = e0; all && a <= e1; a += STEP) all = free(...at(depth, a), 1.2);
        if (all) divider(sides[0] ? a0 + 0.02 : e0, sides[1] ? a1 - 0.02 : e1, depth, true);
      }
    }

    // The shed at the far end, in a corner, its door toward the house; none where the data has one there already.
    if (!hasShed && depth >= 9 && width >= 3.6 && h(211) < SHED) {
      // 2.4 to 3 m along its front (the door's side), 2 to 2.8 m deep, never deeper than wide; the eave about 2 m.
      const sw = Math.min(width - 1.3, 2.4 + 0.6 * h(212));
      const sd = Math.min(sw, 2 + 0.8 * h(213));
      const tries: [number, number][] = h(216) < 0.5 ? [[a0 + 0.65, a0 + 0.65 + sw], [a1 - 0.65 - sw, a1 - 0.65]] : [[a1 - 0.65 - sw, a1 - 0.65], [a0 + 0.65, a0 + 0.65 + sw]];
      const back = depth - 0.5 - 0.4 * h(215);
      for (const [b0, b1] of sw >= 2.3 ? tries : []) {
        const r = rect(back - sd, back, b0, b1);
        if (!clear(rect(back - sd - 0.3, back + 0.2, b0 - 0.2, b1 + 0.2), 0.1, true) || treeNear((r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2, 2.2)) continue;
        const kind = h(217);
        const walls = kind < 0.65 ? 'timber' : kind < 0.85 ? 'metal' : 'brick';
        const roof = walls === 'metal' || h(220) < 0.35 ? 'gable' : 'pent';
        const eave = +(roof === 'pent' ? 1.85 + 0.12 * h(214) : 1.85 + 0.15 * h(214)).toFixed(2);
        // A pent falls about 0.25 m over its depth; a low gable rises about 20 degrees.
        const rise = +(roof === 'pent' ? 0.2 + 0.12 * h(231) : (sw / 2) * (0.3 + 0.15 * h(231))).toFixed(2);
        const doors = walls !== 'brick' && sw >= 2.4 && h(232) < 0.35 ? 2 : 1;
        const room = sw / 2 - (doors === 2 ? 0.85 : 0.55);
        const doorAt = +(walls === 'metal' || doors === 2 ? 0 : room * (2 * h(219) - 1) * 0.8).toFixed(2);
        const [mx, mz] = at(back - sd / 2, (b0 + b1) / 2);
        const solid = block('shed', -0.1, +(eave + rise + 0.1).toFixed(2), r);
        if (walls === 'brick') {
          // Its brick looks as the house's walls (world/houseKeys.ts Houses.keyOf); its timber ends and roof are drawn.
          const p = block(h(218) < 0.5 ? 'nb_brown' : 'nb_red', -0.1, eave, r);
          p.hk = key;
          out.blocks.push(p);
        }
        out.sheds.push({
          x: round(mx), z: round(mz), yaw: round(Math.atan2(-u[0], -u[1])), w: round(sw), d: round(sd), eave, rise, roof,
          sheet: walls === 'metal' || h(233) < 0.4 ? 'corrugated' : 'felt', walls, boards: walls === 'timber' && h(234) < 0.4 ? 'across' : 'up',
          colour: Math.floor(h(235) * 4), doors, doorAt, window: walls === 'timber' && h(236) < 0.4, solid,
        });
        standing.add(r, 0, 'shed');
        shed = r;
        shedSpan = [b0, b1];
        garden.items.push({ what: 'shed', ring: r });
        // Slabs from the terrace to its door.
        if (!light && h(237) < PATH) {
          const mid = (b0 + b1) / 2;
          const way = rect(Math.max(terrace, 0.4) + 0.02, back - sd - 0.35, mid - 0.32, mid + 0.32);
          if (back - sd - terrace > 3 && clear(way, 0.02, true, 0.5, true)) {
            out.covers.push(cover(h(238) < 0.6 ? 'pave_light' : 'gravel', way));
            keepFlat('path', way);
          }
        }
        break;
      }
    }

    if (!light) {
      // The lawn's free spots: on the lawn, off the terrace, the shed and the sides.
      const lawn0 = Math.max(terrace + 1.5, 2.5);
      const spot = (n: number, r: number, from = lawn0, to = depth - 1): Pt | null => {
        if (to - from < 2 * r || width < 2 * r + 1.2) return null;
        for (let k = 0; k < 6; k++) {
          const du = from + r + (to - from - 2 * r) * h(n + k * 7);
          const ds = a0 + 0.6 + r + (width - 1.2 - 2 * r) * h(n + k * 7 + 3);
          const [x, z] = at(du, ds);
          if (shed && (inside(shed, x, z) || toRing(shed, x, z) < r + 0.6)) continue;
          if (treeNear(x, z, r + 1.8)) continue;
          if (!clear(rect(du - r, du + r, ds - r, ds + r), 0.3, true, 0.6)) continue;
          return [du, ds];
        }
        return null;
      };
      const prop = (kind: PropKind, du: number, ds: number, r: number, turn = 0) => {
        const [x, z] = at(du, ds);
        out.props.push({ kind, x: round(x), z: round(z), yaw: +(Math.atan2(u[0], u[1]) + turn).toFixed(3) });
        keepFlat(kind, rect(du - r, du + r, ds - r, ds + r));
      };

      // The vegetable patch at the far end, before the shed.
      if (depth >= 12 && h(241) < VEGETABLES) {
        const vd = 2.5 + 1.5 * h(242);
        const vw = Math.min(width - 1.6, 2.4 + 1.6 * h(243));
        const end = depth - (shed ? 3.4 : 1);
        const ds0 = h(244) < 0.5 ? a0 + 0.8 : a1 - 0.8 - vw;
        const r = rect(end - vd, end, ds0, ds0 + vw);
        if (vw >= 1.6 && clear(r, 0.3, true) && !treeNear((r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2, 2.5)) {
          out.covers.push(cover('field_dark', r));
          keepFlat('vegetables', r);
        }
      }
      // A compost bin beside the shed, or in a back corner.
      if (h(251) < COMPOST) {
        const ds = shedSpan ? (shedSpan[0] - a0 > a1 - shedSpan[1] ? shedSpan[0] - 0.6 : shedSpan[1] + 0.6) : h(252) < 0.5 ? a0 + 0.8 : a1 - 0.8;
        const du = depth - 1;
        const [x, z] = at(du, ds);
        if (ds > a0 + 0.5 && ds < a1 - 0.5 && clear(rect(du - 0.45, du + 0.45, ds - 0.45, ds + 0.45), 0.1, true, 0.3) && !treeNear(x, z, 1.2)) prop('compost', du, ds, 0.4);
      }
      // A rotary washing line on the lawn, near the terrace.
      if (h(261) < WASHING) {
        const p = spot(262, 1.5, lawn0, Math.min(depth - 1, lawn0 + 5));
        if (p) prop('washing', p[0], p[1], 1.5, h(263) * Math.PI);
      }
      // A trampoline on the lawn.
      if (depth >= 12 && width >= 5.5 && h(271) < TRAMPOLINE) {
        const p = spot(272, 1.9);
        if (p) prop('trampoline', p[0], p[1], 1.9, h(273) * Math.PI);
      }
      // A swing frame across the garden.
      if (depth >= 11 && width >= 5 && h(281) < SWING) {
        const p = spot(282, 1.9);
        if (p) prop('swing', p[0], p[1], 1.9, Math.PI / 2);
      }
      // A small greenhouse near the far end.
      if (depth >= 12 && width >= 5 && h(291) < GREENHOUSE) {
        const p = spot(292, 1.5, depth * 0.55, depth - (shed ? 3.2 : 0.8));
        if (p) prop('greenhouse', p[0], p[1], 1.5);
      }
      // A small tree or two: a fruit tree, a birch, an ornamental one.
      const count = h(301) < TWO_TREES ? 2 : h(301) < TWO_TREES + ONE_TREE ? 1 : 0;
      for (let i = 0; i < count; i++) {
        const p = spot(311 + 40 * i, TREE_WALL, Math.max(lawn0, 4), depth - 1.2);
        if (!p) continue;
        const [x, z] = at(p[0], p[1]);
        if (treeNear(x, z, TREE_GAP)) continue;
        const pick = h(312 + 40 * i);
        const k = pick < 0.5 ? 4 : pick < 0.75 ? 1 : 0;
        const tall = h(313 + 40 * i);
        const tree: GardenTree = { x: round(x), z: round(z), y: +groundAt(x, z).toFixed(2), h: +(k === 1 ? 6 + 2.5 * tall : 4 + 2.5 * tall).toFixed(1), r: +(k === 1 ? 1.6 + 0.5 * tall : 1.9 + 0.8 * tall).toFixed(1), k };
        out.trees.push(tree);
        placedTrees.push([tree.x, tree.z]);
        garden.items.push({ what: 'tree', ring: rect(p[0] - 0.3, p[0] + 0.3, p[1] - 0.3, p[1] + 0.3) });
      }
    }
    if (garden.items.length) out.gardens.push(garden);
  }
  if (!light) planted(edgeBeds(plots?.lines ?? [], clear, onStreet));
  return out;
}
