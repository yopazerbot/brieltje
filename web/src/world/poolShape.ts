/**
 * A garden's swimming pool, worked out from the plate the data has for it (`pool_water`: four corners and its top): its middle,
 * its long and short way, how deep it is along it, and where you stand or float in it. Plain numbers, no three.js: a node test
 * runs it. The water is drawn by world/poolWater.ts and walked into by world/water.ts, both from here, so what you see is where
 * you are.
 */
export interface Pool {
  /** Its middle (x, z) and its long way, one long */
  x: number;
  z: number;
  ux: number;
  uz: number;
  /** Half its length and half its width (m) */
  hu: number;
  hv: number;
  /** The water's level (m), and how deep it is at the shallow end (-hu) and at the deep end (+hu) */
  level: number;
  shallow: number;
  deep: number;
  /** 0 to 1, its own: its lining, its lamp */
  own: number;
}

/** m the water stands under the plate's top: the coping round it (4 cm over the plate) throws its edge on it */
const UNDER = 0.02;
/** m from its edge within which you stand on the first step, and how deep that is: less than a step up onto the coping (player.ts STEP_UP) */
const STEP_WIDE = 0.3;
const STEP_DEEP = 0.3;
/** m deeper a metre further in, until its floor: no sheer wall, so you can wade out over any side */
const STEEP = 1.9;

export function poolOf(ring: readonly (readonly [number, number] | readonly number[])[], top: number): Pool | null {
  if (ring.length !== 4) return null;
  const x = (ring[0][0] + ring[1][0] + ring[2][0] + ring[3][0]) / 4;
  const z = (ring[0][1] + ring[1][1] + ring[2][1] + ring[3][1]) / 4;
  const side = (i: number): [number, number] => [ring[(i + 1) % 4][0] - ring[i][0], ring[(i + 1) % 4][1] - ring[i][1]];
  const a = side(0), b = side(1);
  const la = Math.hypot(...a), lb = Math.hypot(...b);
  if (la < 1 || lb < 1) return null;
  const [long, l, s] = la >= lb ? [a, la, lb] : [b, lb, la];
  const own = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  // A long one slopes down from where children can stand; a small or a square one is as deep everywhere.
  const slopes = l > 6.5 && l > 1.4 * s;
  return { x, z, ux: long[0] / l, uz: long[1] / l, hu: l / 2, hv: s / 2, level: top - UNDER, shallow: slopes ? 1.1 : 1.45, deep: slopes ? 1.75 : 1.45, own };
}

/** Where (x, z) is in the pool: along it and across it from its middle (m). */
export function inPool(p: Pool, x: number, z: number): [number, number] | null {
  const dx = x - p.x, dz = z - p.z;
  const u = dx * p.ux + dz * p.uz, v = dz * p.ux - dx * p.uz;
  return Math.abs(u) < p.hu && Math.abs(v) < p.hv ? [u, v] : null;
}

/** How deep its floor is at `u` along it (m). */
export const floorAt = (p: Pool, u: number): number => p.shallow + ((p.deep - p.shallow) * (u + p.hu)) / (2 * p.hu);

/** How deep you stand at (u, v): its floor, less towards the sides (a step, then down). */
export function standsAt(p: Pool, u: number, v: number): number {
  const edge = Math.min(p.hu - Math.abs(u), p.hv - Math.abs(v));
  return Math.min(floorAt(p, u), STEP_DEEP + Math.max(0, edge - STEP_WIDE) * STEEP);
}

/** A block of the data (world/houseData.ts Prism), as far as it matters here. */
export interface Block { m: string; p: number[][][]; y0: number; y1: number }

/** The outline of each pool's coping (the stone plate with the pool as its hole) and its top. */
export function poolCopings(prisms: readonly Block[]): { ring: [number, number][]; top: number }[] {
  const plates = prisms.filter((p) => p.m === 'pool_water');
  if (!plates.length) return [];
  return prisms.filter((p) => p.m === 'stone' && p.p.length === 2 && p.p[0].length === 4 && plates.some((w) => {
    const [x, z] = w.p[0][0];
    return p.p[1].some((v) => Math.hypot(v[0] - x, v[1] - z) < 0.1);
  })).map((p) => ({ ring: p.p[0] as [number, number][], top: p.y1 }));
}
