import DATA from '../../shared/jumping.json' with { type: 'json' };
import { FLAG, makeCourse } from '../../shared/jumping.mjs';
import type { Prism, Surroundings } from './houseData';

/**
 * Where everything stands at the jumping course for horses (shared/jumping.json has the ring and its fences): the white
 * rail and its way in, the judges' hut, straw bales to sit on, the lamps, and who watches. In the ring's own frame: `u`
 * along it (m, the way in at the low end, nearest the horses' meadow), `v` across (the field lane on the low side).
 * world/jumpRing.ts draws it, these are its solids, its lamps and its places; the rides and the rounds: world/jumping.ts.
 */
export const COURSE = makeCourse(DATA);

type P = [number, number];
type Pole = NonNullable<Surroundings['poles']>[number];

const [U, V] = COURSE.ring.half;
const GATE = DATA.gate.half;

/** The rail: its height, how far apart its posts stand, and its runs, each from corner to corner (or to the way in). */
export const RAIL = { high: 1.15, every: 2.4, thick: 0.09 };
export const RUNS: [P, P][] = [
  [[-U, GATE + 0.35], [-U, V]],
  [[-U, V], [U, V]],
  [[U, V], [U, -V]],
  [[U, -V], [-U, -V]],
  [[-U, -V], [-U, -GATE - 0.35]],
];
/** The two tall posts of the way in, `high` m, with a beam between them that a rider goes under. */
export const ARCH = { at: [[-U, -GATE - 0.35], [-U, GATE + 0.35]] as [P, P], high: 3.7 };
/** The judges' hut outside the far rail, half way along: its middle, how long and how deep (m), its floor and its eaves over the ground. */
export const HUT = { at: [2, V + 2.3] as P, size: [3, 2] as P, floor: 0.45, eaves: 2.55 };
/** Straw bales to sit on, along the rail: [u, v, turned (rad)], each 1.05 x 0.5 x 0.45 m. */
export const BALES: [number, number, number][] = [
  [-19.4, V + 1.7, 0.03], [-18.2, V + 1.72, -0.04], [-16.95, V + 1.66, 0.05], [-18.75, V + 2.55, 0.1],
  [13.1, V + 1.7, -0.05], [14.3, V + 1.68, 0.02], [15.5, V + 1.75, 0.06],
  [-12.4, -V - 1.25, 0.02], [-11.2, -V - 1.28, -0.05], [8.4, -V - 1.6, 0.04], [9.6, -V - 1.62, -0.02], [10.85, -V - 1.6, 0.05], [9.1, -V - 2.35, 0.3],
];
export const BALE: [number, number, number] = [1.05, 0.45, 0.5];
/** Lamps: six tall masts along the rail, their light meeting in the middle of the ring, and a lantern on each side of the way in. */
const MAST = 1.6; // times a street lamp's height: 9.4 m
const LAMPS: [string, number, number, P][] = [
  ...[-25, 0, 25].flatMap((u): [string, number, number, P][] => [['post', u, -V - 0.45, [0, 1]], ['post', u - (u ? 0 : 2.5), V + 0.45, [0, -1]]]), // (the hut stands half way along)
  ['lantern', -U - 1.1, -GATE - 1.3, [1, 0]], ['lantern', -U - 1.1, GATE + 1.3, [1, 0]],
];
/** Who watches when somebody rides: where, and whether they sit on a bale. */
export const WATCHERS: { at: P; sits?: boolean }[] = [
  { at: [-18.3, V + 1.7], sits: true }, { at: [-15.4, V + 0.85] }, { at: [-14.6, V + 0.95] }, { at: [14.2, V + 1.7], sits: true }, { at: [11.3, V + 0.9] },
  { at: [-10.1, -V - 0.85] }, { at: [-11.3, -V - 1.27], sits: true }, { at: [7.0, -V - 0.9] }, { at: [9.7, -V - 1.61], sits: true },
];
/** m from the front pole's middle to where a stand holds its poles, and to the outer end of its wing; how deep a wing is. */
export const STAND = 1.92;
export const WING = { out: 2.95, deep: 0.36 };
/** How far to its side the flags are (m): what counts as over it. */
export const FLAGS = FLAG;

/** From the ring's frame to the world: a place, and a way (du, dv). */
export const place = (u: number, v: number): P => COURSE.toWorld(u, v);
export function way(du: number, dv: number): P {
  const [a, b] = [COURSE.toWorld(0, 0), COURSE.toWorld(du, dv)];
  return [b[0] - a[0], b[1] - a[1]];
}

/** The corners of a box `w` along (ax, az), `d` across, its middle at (x, z). */
function corners(x: number, z: number, ax: number, az: number, w: number, d: number): P[] {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + (ax * i * w - az * j * d) / 2, z + (az * i * w + ax * j * d) / 2]);
}

/** What nobody walks, rides or drives through: the rail, the way in's posts, the hut, the bales, and the fences' wings. The poles come and go (world/jumping.ts). */
export function jumpSolids(ground: (x: number, z: number) => number): Prism[] {
  const out: Prism[] = [];
  const add = (x: number, z: number, ax: number, az: number, w: number, d: number, high: number, m = 'old_wood') => {
    const y = ground(x, z);
    out.push({ m, p: [corners(x, z, ax, az, w, d)], y0: y - 0.3, y1: y + high } as Prism);
  };
  for (const [a, b] of RUNS) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(long / 8), [ax, az] = way((b[0] - a[0]) / long, (b[1] - a[1]) / long);
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      add(...place(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k), ax, az, long / n, RAIL.thick, RAIL.high);
    }
  }
  const [ux, uz] = way(1, 0);
  for (const p of ARCH.at) add(...place(...p), ux, uz, 0.18, 0.18, ARCH.high);
  add(...place(...HUT.at), ux, uz, HUT.size[0], HUT.size[1], HUT.eaves);
  for (const [u, v, turn] of BALES) add(...place(u, v), ...way(Math.cos(turn), Math.sin(turn)), BALE[0], BALE[2], BALE[1]);
  for (const f of COURSE.fences) {
    for (const s of [-1, 1]) {
      const mid = (STAND + WING.out) / 2;
      add(f.x + f.rx * s * mid, f.z + f.rz * s * mid, f.rx, f.rz, WING.out - STAND, WING.deep, 1.35);
      const deep = f.deep[1];
      const mid2 = (f.deep[0] + deep) / 2; // (they stand further off at the big height: room for both)
      if (deep) add(f.x + f.rx * s * (STAND + 0.06) + f.dx * mid2, f.z + f.rz * s * (STAND + 0.06) + f.dz * mid2, f.rx, f.rz, 0.12, 0.3 + deep - f.deep[0], 1.35);
    }
  }
  return out;
}

/** Its lamps, as the street's (world/surroundings.ts, world/streetLights.ts): posts, glow, pools of light and light on what stands near. */
export function jumpLamps(ground: (x: number, z: number) => number): Pole[] {
  return LAMPS.map(([k, u, v, arm]) => {
    const [x, z] = place(u, v);
    return { k, x, z, y: ground(x, z), arm: way(...arm), ...(k === 'post' && { tall: MAST }) } as Pole;
  });
}

/** Where the grass is worn: before and after each fence, and in the way in. [x, z, way (rad), half its length, half its width, how bare (0..1)] */
export function worn(): [number, number, number, number, number, number][] {
  const out: [number, number, number, number, number, number][] = [];
  for (const f of COURSE.fences) {
    const deep = f.deep[1], at = (d: number, long: number, wide: number, bare: number) => out.push([f.x + f.dx * d, f.z + f.dz * d, f.yaw, long, wide, bare]);
    at(-2.05, 1.7, 1.45, 1);
    at(deep + 2.35, 1.9, 1.35, 0.92);
  }
  const [gx, gz] = place(-U + 0.2, 0), [du, dz] = way(1, 0);
  out.push([gx, gz, Math.atan2(du, dz), 3.4, 1.7, 0.95]);
  return out;
}

/** The ring's outline, for what doesn't grow in it (world/pasture.ts). */
export const GROUNDS: P[] = [place(-U, -V), place(U, -V), place(U, V), place(-U, V)];
