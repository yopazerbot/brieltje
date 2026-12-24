/**
 * How the road is under the wheels (Yoshi, 24 Dec 2026: "see what can improve regarding shooting, driving and flying").
 * Measured before: the tyres made one rush on every street and one other off it, the same on the old concrete slabs, on the
 * clinkers by the church and on new asphalt; the view never shook with the road; and at 55 km/h it was one degree wider
 * than standing still, so 30 and 90 looked alike. Most streets here are concrete slabs with a joint every five metres, and
 * what everybody who drives them knows is the beat of the front wheels and the back wheels over each joint.
 *
 * This says what a wheel rolls on (`treadOf` from the block's material; `Roads` for what that name doesn't tell: slabs or
 * asphalt), when an axle goes over a joint (`Joints`), how it sounds (`rolling`), how it shakes (`rattle`) and how much
 * wider the view gets with speed (`rush`). world/carSound.ts and world/bikeSound.ts play it, camWeight.ts shakes by it.
 *
 * Plain numbers and no page, so it has a test of its own (roadFeel.test.mjs). Nothing here is sent, and the driving itself
 * (speed, steering, grip, the server's checks) is the same.
 */
export type Tread = 'asphalt' | 'concrete' | 'pavers' | 'clinker' | 'gravel' | 'soft';

const LOOSE = /gravel|dirt|grit|track|sand/i;
const SOFT = /grass|lawn|meadow|field|earth|soil|mud|garden|hedge|leaves|moss|forest|wood_floor|crop/i;
const BLOCKS = /cobble|sett|klinker|clinker|brick|old_stone|pave_grey/i;
const SLABS = /pav|tile|terrace|stone/i;

/** What a wheel rolls on, by the name of the ground's material (none: the bare grass). A `road` is asphalt until `Roads` knows better. */
export function treadOf(mat: string | undefined): Tread {
  if (!mat || SOFT.test(mat)) return 'soft';
  if (LOOSE.test(mat)) return 'gravel';
  if (BLOCKS.test(mat)) return 'clinker';
  if (SLABS.test(mat)) return 'pavers';
  return 'asphalt';
}

/** A street as world/roadDetail.ts lays it: its stations (x, z …), the carriageway's half width either side of each, and its surface. */
export interface Bed {
  p: readonly number[];
  w: readonly number[];
  tread: Tread;
  /** Concrete: a joint across every so many stations */
  every?: number;
  /** Concrete this wide either side of the middle, asphalt beyond it (m) */
  core?: number;
}

/** Where a wheel is on a street: which one, what it is there, and how far along it in slabs (a whole number is a joint; NaN: no joints). */
export interface OnBed {
  bed: number;
  tread: Tread;
  slab: number;
}

const CELL = 12; // m
const key = (x: number, z: number) => (Math.floor(x / CELL) + 2048) * 4096 + Math.floor(z / CELL) + 2048;

/** The streets, to ask what lies under a wheel. */
export class Roads {
  private cells = new Map<number, number[]>();
  private beds: readonly Bed[];

  constructor(beds: readonly Bed[]) {
    this.beds = beds;
    beds.forEach((b, i) => {
      for (let k = 0; k < b.p.length / 2 - 1; k++) {
        const r = Math.max(b.w[2 * k] ?? 0, b.w[2 * k + 1] ?? 0, b.w[2 * k + 2] ?? 0, b.w[2 * k + 3] ?? 0);
        const [x0, x1] = [Math.min(b.p[2 * k], b.p[2 * k + 2]) - r, Math.max(b.p[2 * k], b.p[2 * k + 2]) + r];
        const [z0, z1] = [Math.min(b.p[2 * k + 1], b.p[2 * k + 3]) - r, Math.max(b.p[2 * k + 1], b.p[2 * k + 3]) + r];
        for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) {
          for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) {
            const at = key(x * CELL, z * CELL);
            const c = this.cells.get(at);
            if (c) c.push(i * 65536 + k);
            else this.cells.set(at, [i * 65536 + k]);
          }
        }
      }
    });
  }

  /** The street under (x, z), or null beside them. Where two meet, the one whose middle is nearer. */
  at(x: number, z: number): OnBed | null {
    let best: OnBed | null = null;
    let near = 1;
    for (const id of this.cells.get(key(x, z)) ?? []) {
      const i = Math.floor(id / 65536), k = id % 65536;
      const b = this.beds[i];
      const [ax, az, bx, bz] = [b.p[2 * k], b.p[2 * k + 1], b.p[2 * k + 2], b.p[2 * k + 3]];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-6) continue;
      const t = ((x - ax) * dx + (z - az) * dz) / l2;
      if (t < 0 || t > 1) continue;
      // To the + side (the normal's, as world/roadDetail.ts Frame has it) or the - side.
      const off = (-(x - ax) * dz + (z - az) * dx) / Math.sqrt(l2);
      const side = off >= 0 ? 0 : 1;
      const half = b.w[2 * k + side] + (b.w[2 * k + 2 + side] - b.w[2 * k + side]) * t;
      const share = Math.abs(off) / Math.max(0.1, half);
      if (share >= near) continue;
      near = share;
      const edge = b.core !== undefined && Math.abs(off) > b.core;
      best = { bed: i, tread: edge ? 'asphalt' : b.tread, slab: b.every && !edge ? (k + t) / b.every : NaN };
    }
    return best;
  }
}

/** The village's streets, once it is there (main.ts); null before, and on phones: what a wheel rolls on is then the ground's name alone. */
export const laid: { roads: Roads | null } = { roads: null };

/** The joints one car's (or bike's) axles go over: 0 the front, 1 the rear. */
export class Joints {
  private bed = [-1, -1];
  private slab = [NaN, NaN];

  /** This axle is there now (null: on no street): whether it went over a joint since the last time. */
  over(axle: 0 | 1, now: OnBed | null): boolean {
    const was = this.slab[axle];
    const same = now !== null && this.bed[axle] === now.bed;
    this.bed[axle] = now?.bed ?? -1;
    this.slab[axle] = now?.slab ?? NaN;
    // Not from one street into another, nor set down somewhere else along the same one.
    return same && Math.abs(now.slab - was) < 0.9 && Math.floor(now.slab) !== Math.floor(was);
  }
}

/** The tyres' sound: the rush (its lowpass Hz and loudness), the hum of the blocks (Hz, loudness), stones (0..1) and water (loudness). */
export interface Roll {
  cut: number;
  rush: number;
  hum: number;
  drone: number;
  grit: number;
  hiss: number;
}

/** Per surface: the rush's lowpass standing still and what each m/s adds; its loudness for each m/s, and at most. */
const RUSH: Record<Tread, [number, number, number, number]> = {
  asphalt: [240, 62, 0.0056, 0.12],
  concrete: [300, 92, 0.0078, 0.16],
  pavers: [240, 66, 0.0076, 0.16],
  clinker: [230, 60, 0.0088, 0.18],
  gravel: [190, 48, 0.0085, 0.16],
  soft: [150, 42, 0.0105, 0.19],
};
/** The blocks' length along the street (m): a wheel beats on each, a hum that rises with the speed; and how loud. */
const BLOCK: Partial<Record<Tread, [number, number]>> = { pavers: [0.2, 0.55], clinker: [0.105, 1] };

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** How tyres on `tread` sound at `v` m/s; `wet` and `snow` 0..1 (world/mood.ts). */
export function rolling(tread: Tread, v: number, wet = 0, snow = 0): Roll {
  const [low, per, loud, most] = RUSH[tread];
  const s = clamp(snow), hard = tread !== 'soft' && tread !== 'gravel';
  const [size, share] = BLOCK[tread] ?? [1, 0];
  const go = clamp(v / 9);
  return {
    cut: (low + v * per) * (1 - 0.45 * s),
    rush: Math.min(most, v * loud) * (1 - 0.35 * s),
    // Under 45 beats a second it is no tone yet: each block by itself, which the shaking has.
    hum: Math.min(420, v / size),
    drone: share * go * clamp(v / size / 45 - 0.6) * (1 - s),
    grit: (tread === 'gravel' ? go : tread === 'soft' ? 0.14 * go : 0) * (1 - 0.6 * s) + 0.3 * s * go,
    // Water between the tread and the road: a hiss that comes with speed, on what is hard.
    hiss: hard ? 0.055 * clamp(wet) * (1 - s) * clamp((v - 2) / 18) ** 1.3 : 0,
  };
}

/** Per surface: how hard it shakes at most, the speed (m/s) from which it does, and how it rises towards that. */
const SHAKE: Record<Tread, [number, number, number]> = {
  asphalt: [0.3, 38, 1.5],
  concrete: [0.36, 34, 1.4],
  pavers: [0.42, 22, 1.1],
  clinker: [0.55, 20, 1],
  gravel: [0.8, 15, 1],
  soft: [1, 14, 0.9],
};
/** How the ground shakes a car over it: `hard` 0..1, and the beats a second (soft ground heaves slowly, a hard road trembles). */
export function rattle(tread: Tread, v: number): { hard: number; rate: number } {
  const [most, full, rise] = SHAKE[tread];
  return { hard: most * clamp(v / full) ** rise, rate: tread === 'soft' ? 4 + 3 * clamp(v / 14) : tread === 'gravel' ? 7 + 3 * clamp(v / 14) : 9 + 4 * clamp(v / 30) };
}

/** How much of the speed you see (0..1): from 25 km/h on, half of it by 60 km/h, nearly all by 130. */
export const rush = (v: number): number => 1 - Math.exp(-Math.max(0, v - 7) / 13);
