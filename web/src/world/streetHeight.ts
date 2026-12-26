/**
 * How high a street's paving lies over the lawn at any spot, from the streets' runs in plain numbers (world/roadDetail.ts
 * draws them and gives its own heights): for what is laid flat on the ground beside a house, like the light from its windows
 * (world/windowLight.ts), which disappeared under the pavement.
 */
export interface Raised {
  /** Stations: x, z of each */
  p: readonly number[];
  /** Half the carriageway's width on the + and the - side (the normal is -dz, dx) of each station */
  w: readonly number[];
  /** The pavement's width behind the kerb, likewise */
  q: readonly number[];
  /** The carriageway over the lawn, m */
  road: number;
  /** The kerb's top over the carriageway at station k on side 0 (+) or 1 (-); 0: no kerb there */
  kerb: (k: number, side: 0 | 1) => number;
}

/** m: a square of the index */
const CELL = 16;
/** m: a kerb's width, and how much lower a pavement's back lies than its front */
const KERB = 0.12;
const FALL = 0.04;

/** Gives the height over the lawn at (x, z): 0 beside every street, the highest where two lie over each other. */
export function streetHeights(runs: readonly Raised[]): (x: number, z: number) => number {
  const cells = new Map<string, [Raised, number][]>();
  for (const r of runs) {
    for (let k = 0; k + 1 < r.p.length / 2; k++) {
      const wide = Math.max(...[0, 1, 2, 3].map((i) => r.w[2 * k + i] + Math.max(0, r.q[2 * k + i]))) + KERB;
      const [ax, az, bx, bz] = r.p.slice(2 * k, 2 * k + 4);
      for (let i = Math.floor((Math.min(ax, bx) - wide) / CELL); i <= Math.floor((Math.max(ax, bx) + wide) / CELL); i++) {
        for (let j = Math.floor((Math.min(az, bz) - wide) / CELL); j <= Math.floor((Math.max(az, bz) + wide) / CELL); j++) {
          const key = `${i},${j}`;
          const list = cells.get(key);
          if (list) list.push([r, k]);
          else cells.set(key, [[r, k]]);
        }
      }
    }
  }
  return (x, z) => {
    let up = 0;
    for (const [r, k] of cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const [ax, az, bx, bz] = [r.p[2 * k], r.p[2 * k + 1], r.p[2 * k + 2], r.p[2 * k + 3]];
      const [dx, dz] = [bx - ax, bz - az];
      const l = Math.hypot(dx, dz) || 1;
      const t = ((x - ax) * dx + (z - az) * dz) / (l * l);
      if (t < -0.02 || t > 1.02) continue;
      const off = ((x - ax) * -dz + (z - az) * dx) / l;
      const side = off >= 0 ? 0 : 1;
      const at = (list: readonly number[]) => list[2 * k + side] + (list[2 * k + 2 + side] - list[2 * k + side]) * t;
      const out = Math.abs(off) - at(r.w);
      if (out <= 0) {
        up = Math.max(up, r.road);
        continue;
      }
      const h = r.kerb(k, side);
      const walk = Math.max(0, at(r.q));
      if (h && out <= KERB + walk) up = Math.max(up, r.road + (out <= KERB ? h : Math.max(0.025, h - FALL * ((out - KERB) / Math.max(walk, 0.05)))));
    }
    return up;
  };
}
