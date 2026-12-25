// The café Sparrenhof and the wood round it, shared by the page and the server (Yoshi, 7 Nov 2026: a Zombies place
// where the horde comes out of the woods, with stairs up the café's roofs as a shooting base).
//
// - The café's blocks for walking into (tools/sparrenhof.py writes sparrenhof.json, heights above the ground at its
//   origin): its own walls and roofs in place of the open data's plain block, with made-up outside stairs of steel to
//   its roofs (the annex's flat roof with a roof walk across the veranda, the carport's roof, and since 8 Nov 2026 an
//   upper deck, a platform on the hall's ridge and a walkway between two roofs). For walking, shots and the zombies'
//   grid alike; `area` is where that grid is finer and has every floor, so the zombies follow the players up the
//   stairs (shared/zombies.mjs makeNav, as in the church tower).
// - Its ground floor to walk about in (Yoshi, 24 Dec 2026: "Can we make sparrenhof interior enterable as well?"; the rooms:
//   tools/sparrenhof_plan.py): the walls, floors, ceilings and furniture are among those blocks, its doors and breakable
//   panes are here too. Public, as the café at the church (shared/keet.mjs): no home's, no code; its door ids start with
//   `spar-`, its panes have numbers of their own.
// - The tree huts in the wood round it (Yoshi, 8 Nov 2026: shooting bases; tools/tree_huts.py writes tree_huts.json):
//   their blocks with the café's, each hut a finer grid of its own, up their timber stairs as up the café's.
// - The wood: the trunks of the village's trees as thin blocks the zombies walk round, and the spots deep among them
//   where the horde comes out (not near a hut).

import { zombieTrunks } from './trees.mjs';

/** The Sparrenhof's pane numbers: its windows from `glass` (sparrenhof.json's `panes`, in order), its doors' glass from `doorGlass`. */
export const CAFE_PANES = { glass: 13000, doorGlass: 13500, size: 500 };
/** One of its doors' id: `spar-` and a short name */
export const CAFE_DOOR = /^spar-[a-z0-9]{1,12}$/;
/** m: how high a point may be over the floor and still be in its rooms (their ceilings; the hall's roof is higher) */
const ROOM_TOP = 2.6;
/** m: a seat's top in the zombies' grid, just over their step (as shared/keet.mjs): they walk round the furniture, never over it */
const SEAT = 0.55;
/** What marks its blocks, numbers its panes and names its doors; another café made here has its own (shared/cornerCafe.mjs) */
const OWN = { name: 'the Sparrenhof', lm: 'sparrenhof', panes: CAFE_PANES, door: CAFE_DOOR };

/**
 * The café's data placed on the ground (`ground`: the game's height of the ground at its origin), with the tree huts
 * in the wood round it (`huts`: tools/tree_huts.py writes tree_huts.json, its heights measured from the same origin):
 * their blocks join the café's, each its finer grid for the zombies (`areas`), its floors and stairs.
 *
 * Its ground floor: `floor` (its height), `contains(x, z)` (inside its outer walls, the porch left out), `rooms` (each
 * room's floor, a block named after it; `top`: as high as that room counts), `doors` (their leaves' glass numbered),
 * `panes` (the pane numbers there are), `doorIds`, `publicPane(i)`, `spots` (each room's middle), and `fill`: the rooms as
 * solid blocks, for what is put down out of doors (a parked car, a bike, a strongman). Throws when a door id is not one of
 * its own. `own`: whose café it is (OWN).
 */
export function makeCafe(data, ground, huts = null, own = OWN) {
  const at = ([x, z, y]) => ({ x, z, y: y + ground });
  const box = ([x0, z0, x1, z1]) => ({ minX: x0, minZ: z0, maxX: x1, maxZ: z1 });
  if (huts && (huts.origin[0] !== data.origin[0] || huts.origin[1] !== data.origin[1])) throw new Error('tree huts: not on the café\'s origin');
  const lift = (lm) => (p) => ({ ...p, lm, y0: p.y0 + ground, y1: p.y1 + ground });
  const hutList = (huts?.huts ?? []).map((h) => ({
    id: h.id,
    trees: h.trees,
    floors: h.floors.map(at),
    stairs: h.stairs.map((s) => ({ id: s.id, foot: at(s.foot), top: at(s.top), risers: s.risers, rise: s.rise, going: s.going })),
    area: box(h.area),
    footprint: h.footprint,
  }));
  let glassNo = own.panes.doorGlass;
  const doorGlass = [];
  const doors = (data.doors ?? []).map((d) => {
    if (typeof d.id !== 'string' || !own.door.test(d.id)) throw new Error(`${own.name} has a door that is not one of its own: ${d.id}`);
    return {
      ...d, open: !!d.open, y0: d.y0 + ground, y1: d.y1 + ground,
      panels: d.panels.map((p) => {
        if (!p.glass) return { ...p };
        doorGlass.push(glassNo);
        return { ...p, glassNo: glassNo++ };
      }),
    };
  });
  const windows = (data.panes ?? []).map((p, i) => ({ ...lift(own.lm)(p), m: 'glass', glass: own.panes.glass + i }));
  const panes = [...windows.map((w) => w.glass), ...doorGlass];
  if (windows.length > own.panes.size || doorGlass.length > own.panes.size) throw new Error(`${own.name} has more panes than its range`);
  const paneSet = new Set(panes);
  const blocks = data.blocks.map(lift(own.lm));
  const floor = (data.floor ?? 0) + ground;
  const indoors = data.inside ?? [];
  const rooms = blocks.filter((p) => p.n && Math.abs(p.y1 - floor) < 1e-6).map((p) => ({ ...p, top: floor + ROOM_TOP }));
  const middle = (r) => [r.reduce((t, q) => t + q[0], 0) / r.length, r.reduce((t, q) => t + q[1], 0) / r.length];
  return {
    prisms: [...blocks, ...windows, ...(huts?.blocks ?? []).map(lift('tree_huts'))],
    floor,
    contains: (x, z) => indoors.some((ring) => inside(ring, x, z)),
    rooms,
    doors,
    panes,
    doorIds: new Set(doors.map((d) => d.id)),
    publicPane: (i) => Number.isInteger(i) && paneSet.has(i),
    spots: rooms.map((p) => {
      const [x, z] = middle(p.p[0]);
      return { name: p.n, x, z, y: floor };
    }),
    fill: indoors.map((ring) => ({ m: 'nb_white', lm: own.lm, y0: ground - 1, y1: floor + ROOM_TOP, p: [ring] })),
    outlines: data.outlines,
    clear: data.clear,
    area: box(data.area),
    areas: [box(data.area), ...hutList.map((h) => h.area)],
    stairs: data.stairs.map((s) => ({ id: s.id, foot: at(s.foot), top: at(s.top), risers: s.risers, rise: s.rise, going: s.going })),
    roofs: data.roofs.map((r) => ({ id: r.id, at: at(r.at) })),
    huts: hutList,
  };
}

/** Whether (x, z) lies inside the outline `ring`. */
function inside(ring, x, z) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** Whether (x, z) lies inside the outline `ring` or within `slack` m of it. */
function near(ring, x, z, slack) {
  if (inside(ring, x, z)) return true;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    const dx = xj - xi;
    const dz = zj - zi;
    const t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(xi + dx * t - x, zi + dz * t - z) <= slack) return true;
  }
  return false;
}

/** Even-odd across an outline and its holes. */
function insideRings(x, z, rings) {
  let hit = false;
  for (const ring of rings) if (inside(ring, x, z)) hit = !hit;
  return hit;
}

/**
 * The village's blocks with the café's own in place of its plain ones: a standing block (not draped on the ground,
 * as the forecourt's paving and the fences are) whose every corner lies on or within half a metre of an outline
 * of the café (`outlines`) goes. Every other block stays.
 */
export function cafePrisms(prisms, cafe) {
  const replaced = (p) => p.d === undefined && p.p[0].every(([x, z]) => cafe.outlines.some((ring) => near(ring, x, z, 0.5)));
  return [...prisms.filter((p) => p.lm !== 'sparrenhof' && p.lm !== 'tree_huts' && !replaced(p)), ...cafe.prisms];
}

/**
 * The blocks as the zombies' grid takes them with the café's rooms open: a piece of its furniture low enough to be a step
 * for one (a bench's seat) a little higher, so they walk round it (as shared/keet.mjs keetPrisms has the chairs there).
 */
export function cafeGround(prisms, cafe) {
  const seat = (p) => p.lm === 'sparrenhof' && p.m === 'oak' && Math.abs(p.y0 - cafe.floor) < 0.01 && p.y1 - cafe.floor > 0.31 && p.y1 - cafe.floor <= 0.5;
  return prisms.map((p) => (seat(p) ? { ...p, y1: cafe.floor + SEAT } : p));
}

/**
 * The trunks of the trees (village.json's) within `box` (minX, maxX, minZ, maxZ; 2 m more) as blocks the zombies walk
 * between (shared/trees.mjs zombieTrunks: as wide as each drawn trunk, never a step). Not those on the café's open
 * ground, which the page drops (world/streetModel.ts clearOpenGround: inside or within 1.5 m of its rings).
 */
export function woodTrunks(trees, cafe, box) {
  return zombieTrunks(trees.filter((t) => !cafe.clear.some((ring) => near(ring, t.x, t.z, 1.5))), box);
}

/** m: how far in among the trees a spot must lie (every way round it still wood), and off the café's open ground */
export const WOOD_DEPTH = 3;
const OPEN_SLACK = 4;
/** m: no zombie comes out this close to a tree hut (its platform, posts and stairs) */
export const HUT_KEEP = 4;

/**
 * Of the places where zombies can come out (nav.spawnSpots), those deep in the wood: on the woods' ground (the
 * village's `forest` blocks, `prisms`) WOOD_DEPTH m in every way round, clear of the café's open ground and HUT_KEEP m
 * from the tree huts. Each is marked `wood`: the horde (shared/zombies.mjs Horde.pick) may bring one out there in
 * sight, far enough off, as if from between the trees.
 */
export function woodSpots(spots, prisms, cafe) {
  const woods = prisms.filter((p) => p.m === 'forest');
  const inWood = (x, z) => woods.some((w) => insideRings(x, z, w.p));
  const huts = (cafe.huts ?? []).map((h) => h.footprint);
  const out = [];
  for (const s of spots) {
    if (cafe.clear.some((ring) => near(ring, s.x, s.z, OPEN_SLACK))) continue;
    if (huts.some((ring) => near(ring, s.x, s.z, HUT_KEEP))) continue;
    let deep = inWood(s.x, s.z);
    for (let k = 0; k < 8 && deep; k++) {
      const a = (k / 8) * Math.PI * 2;
      deep = inWood(s.x + Math.cos(a) * WOOD_DEPTH, s.z + Math.sin(a) * WOOD_DEPTH);
    }
    if (deep) out.push({ ...s, wood: true });
  }
  return out;
}
