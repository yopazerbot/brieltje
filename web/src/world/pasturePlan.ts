/**
 * What stands on the meadows (world/pasture.ts draws it), worked out per square of ground from its place alone, the same
 * for everyone. Pure: no three.js and no world, so the tests can run it (pasturePlan.test.mjs).
 *
 * As the big open-world games lay out a field: one map of the ground decides what grows where, and the kinds answer to
 * it. The map is the one that colours the grass (world/meadowLook.ts): in the damp, deeper green hollows soft rush
 * stands in clumps, which cattle leave alone; over the rest the tussocks they graze round, more of them where it is dry
 * and straw-coloured; dead dock stalks in groups; a mole's run of heaps here and there; and along the edge, under the
 * wire, the fringe no mouth or mower reaches.
 */

export type Ring = [number, number][];
/** An area with its box (x0, z0, x1, z1): its outline, then any holes. */
export interface Area {
  rings: Ring[];
  box: [number, number, number, number];
  /** Of ground kept clear: how far round it nothing stands either, m (a building's garden). */
  margin: number;
}

export const Kind = { Rush: 0, Tussock: 1, Dock: 2, Mole: 3 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];
/** m: the side of a square worked out at once. */
export const CELL = 24;
/** Numbers per plant: x, z, kind, size, turn, tone (each 0..1 but the turn), rank (0..1: the lowest stay on Medium). */
export const STRIDE = 7;

/** m round a building where a garden or a yard is: nothing of a meadow stands there. */
const GARDEN = 13;
/** How far round a block nothing of a meadow stands, m: a building's garden, or just clear of anything lower. */
export const clearRound = (p: { m: string; y0: number; y1: number }): number => (p.y1 - p.y0 >= 1.5 && !/hedge|fence|pole|alu/.test(p.m) ? GARDEN : 0.7);

export function areaOf(rings: Ring[], margin = 0.7): Area {
  const box: Area['box'] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of rings[0]) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], z);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], z);
  }
  return { rings, box, margin };
}

export function inside(x: number, z: number, a: Area, margin = 0): boolean {
  if (x < a.box[0] - margin || x > a.box[2] + margin || z < a.box[1] - margin || z > a.box[3] + margin) return false;
  let odd = false;
  for (const ring of a.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
      if (margin && nearSide(x, z, xi, zi, xj, zj) < margin) return true;
    }
  }
  return odd;
}

function nearSide(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/**
 * How dry (over 0, to about 1) or damp (under 0) the ground is: the same sum as the grass's colour (world/meadowLook.ts).
 * `noise(u, v)`: the small tile of soft noise (world/groundNoise.ts), 0 to 1, repeating at 1.
 */
export function dryness(x: number, z: number, noise: (u: number, v: number) => number): number {
  const big = noise((0.951 * x - 0.309 * z) / 430, (0.309 * x + 0.951 * z) / 430);
  const mid = noise((0.682 * x + 0.731 * z) / 137 + 0.37, (-0.731 * x + 0.682 * z) / 137 + 0.61);
  return (big * 0.62 + mid * 0.38 - 0.5) * 3.6;
}

/**
 * A square's plants: (i, j) counts squares of CELL. `meadows`: declared grassland, with a long fringe along its edge;
 * `open`: any other grass (the whole map: what covers it is in `clear`). Nothing stands on `clear` nor in its margin.
 */
export function plan(i: number, j: number, meadows: Area[], clear: Area[], noise: (u: number, v: number) => number, open: Area[] = []): Float32Array {
  const x0 = i * CELL;
  const z0 = j * CELL;
  const near = (a: Area, m: number) => a.box[0] < x0 + CELL + m && a.box[2] > x0 - m && a.box[1] < z0 + CELL + m && a.box[3] > z0 - m;
  const own = meadows.filter((a) => near(a, 0));
  const wide = open.filter((a) => near(a, 0));
  if (!own.length && !wide.length) return new Float32Array(0);
  const off = clear.filter((a) => near(a, a.margin));
  let s = ((((i * 83492791) ^ (j * 19349663)) >>> 0) % 2147483646) + 1;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  rand();
  const out: number[] = [];
  const put = (kind: Kind, x: number, z: number, size = rand(), tone = rand()) => {
    const turn = rand() * Math.PI * 2;
    const rank = rand();
    if (x < x0 || x >= x0 + CELL || z < z0 || z >= z0 + CELL) return;
    if (off.some((a) => inside(x, z, a, a.margin)) || !(own.some((a) => inside(x, z, a)) || wide.some((a) => inside(x, z, a)))) return;
    out.push(x, z, kind, size, turn, tone, rank);
  };
  const spot = (): [number, number] => [x0 + rand() * CELL, z0 + rand() * CELL];
  // Soft rush: clumps in stands of a few metres, only where the ground is damp.
  for (let k = 0; k < 150; k++) {
    const [x, z] = spot();
    const damp = Math.min(1, Math.max(0, (-dryness(x, z, noise) - 0.1) / 0.45));
    const stand = noise(x / 57 + 0.13, z / 57 + 0.71) > 0.52 ? 1 : 0.05;
    if (rand() < damp * stand * 0.75) put(Kind.Rush, x, z);
  }
  // The tussocks cattle graze round.
  for (let k = 0; k < 170; k++) {
    const [x, z] = spot();
    const dry = dryness(x, z, noise);
    const patch = noise(x / 41 + 0.53, z / 41 + 0.29);
    if (rand() < (0.05 + 1.5 * Math.max(0, patch - 0.45)) * (dry > 0 ? 1.2 : 0.8)) put(Kind.Tussock, x, z, rand(), Math.min(1, Math.max(0, 0.5 + dry * 0.5 + (rand() - 0.5) * 0.4)));
  }
  // Dead dock: a few stalks together, now and then.
  if (rand() < 0.5) {
    const [cx, cz] = spot();
    const count = 3 + Math.floor(rand() * 6);
    for (let k = 0; k < count; k++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * 3.2;
      put(Kind.Dock, cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
  }
  // A mole's run: heaps a metre or two apart along a line that wanders, not in the wettest ground.
  if (rand() < 0.3) {
    let [x, z] = spot();
    let way = rand() * Math.PI * 2;
    const age = rand();
    const count = 5 + Math.floor(rand() * 9);
    for (let k = 0; k < count; k++) {
      const fresh = Math.min(1, Math.max(0, age + (rand() - 0.5) * 0.4));
      if (dryness(x, z, noise) > -0.55) put(Kind.Mole, x + (rand() - 0.5) * 0.8, z + (rand() - 0.5) * 0.8, rand(), fresh);
      way += (rand() - 0.5) * 1.3;
      const step = 0.8 + rand() * 1.5;
      x += Math.cos(way) * step;
      z += Math.sin(way) * step;
    }
  }
  // The fringe along the meadow's edge. Each side's places count from its own corner: the same from every square.
  for (const a of own) {
    for (const ring of a.rings) {
      for (let k = 0; k < ring.length; k++) {
        const [ax, az] = ring[k];
        const [bx, bz] = ring[(k + 1) % ring.length];
        if (Math.max(ax, bx) < x0 - 1 || Math.min(ax, bx) > x0 + CELL + 1 || Math.max(az, bz) < z0 - 1 || Math.min(az, bz) > z0 + CELL + 1) continue;
        const long = Math.hypot(bx - ax, bz - az);
        if (long < 2) continue;
        const [ux, uz] = [(bx - ax) / long, (bz - az) / long];
        for (let d = 0.4; d < long; d += 0.75) {
          const x = ax + ux * d;
          const z = az + uz * d;
          if (x < x0 - 1 || x > x0 + CELL + 1 || z < z0 - 1 || z > z0 + CELL + 1) continue;
          if (rand() > 0.35 + 0.5 * noise(x / 63, z / 63)) continue;
          const o = (rand() - 0.5) * 0.9; // either side of the line: only the meadow's own side stays
          put(Kind.Tussock, x - uz * o, z + ux * o, 0.45 + rand() * 0.55, 0.35 + rand() * 0.6);
        }
      }
    }
  }
  return new Float32Array(out);
}
