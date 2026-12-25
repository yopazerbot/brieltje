// The floors on the roofs in the horde's grid (shared/zombies.mjs makeNav): where a player can get up to at each Zombies
// place and the grid had no floor. The server has no drawn roofs, so tools/roofwalk.mjs takes them from the page's and
// writes shared/lofts.json, a height per 0.5 m square of the outdoor grid; shared/climbs.json has the ways up to them.
//
// In the grid they are nodes of their own after the outdoor squares and the houses' floors. A roof's squares join each
// other, the ground and a house's floor where one can walk from one to the other: a step of STEP at most, on a drawn slope
// STEEP a square (60 degrees, the steepest a player walks). Everything else goes over a climb.

const CELL = 0.5; // m: the outdoor grid's squares (shared/zombies.mjs ZOMBIE.cell)
export const STEP = 0.5;
export const STEEP = 0.87;
/** m up or down to the square across a corner, on a drawn slope */
const CORNER = 1.2;

/**
 * The floors `cells` ({ i, j, y, drawn }: square, m, whether it is a drawn roof rather than a block's top) as lofts.json has
 * them: rows along j, [i, j of the first, drawn, its height in cm, then each next one's difference to the one before].
 */
export function packLofts(cells, x0, z0) {
  const list = cells.map((c) => ({ i: c.i, j: c.j, y: Math.round(c.y * 100), drawn: c.drawn ? 1 : 0, shut: c.shut ?? 0 })).sort((a, b) => a.i - b.i || a.drawn - b.drawn || a.j - b.j || a.y - b.y);
  const rows = [];
  const open = []; // rows that may go on: { row, i, j, drawn, y }
  for (const c of list) {
    let best = null;
    for (const r of open) if (r.i === c.i && r.drawn === c.drawn && r.j === c.j - 1 && (!best || Math.abs(r.y - c.y) < Math.abs(best.y - c.y))) best = r;
    c.row = best ? best.row : null;
    if (best) {
      c.nth = best.row.push(c.y - best.y) - 4;
      best.j = c.j;
      best.y = c.y;
    } else {
      const row = (c.row = [c.i, c.j, c.drawn, c.y]);
      c.nth = 0;
      rows.push(row);
      open.push({ row, i: c.i, j: c.j, drawn: c.drawn, y: c.y });
    }
    while (open.length && (open[0].i < c.i || (open[0].drawn === c.drawn && open[0].j < c.j - 1))) open.shift();
  }
  // The sides with a wall, by the floors' numbers as unpackLofts counts them, each as so many on from the last.
  const first = new Map();
  rows.reduce((n, r) => (first.set(r, n), n + r.length - 3), 0);
  const shut = [];
  let last = 0;
  for (const [q, bits] of list.filter((c) => c.shut).map((c) => [first.get(c.row) + c.nth, c.shut]).sort((a, b) => a[0] - b[0])) {
    shut.push(q - last, bits);
    last = q;
  }
  return { x0, z0, rows, shut };
}

/** lofts.json's rows of one place back as floors: { x0, z0, I, J, Y (m), D (drawn), S (sides with a wall: 1 +x, 2 -x, 4 +z, 8 -z) }. */
export function unpackLofts({ x0, z0, rows, shut = [] }) {
  const n = rows.reduce((s, r) => s + r.length - 3, 0);
  const I = new Int16Array(n), J = new Int16Array(n), Y = new Float32Array(n), D = new Uint8Array(n);
  let q = 0;
  for (const r of rows) {
    let y = 0;
    for (let k = 3; k < r.length; k++, q++) {
      y += r[k];
      I[q] = r[0];
      J[q] = r[1] + k - 3;
      Y[q] = y / 100;
      D[q] = r[2];
    }
  }
  const S = new Uint8Array(n);
  for (let k = 0, at = 0; k < shut.length; k += 2) S[(at += shut[k])] = shut[k + 1];
  return { x0, z0, I, J, Y, D, S };
}

/** What makeNav takes as `lofts` at place `id` (home and the bungalow play on one grid), or null: no roof there. */
export function loftsAt(id, lofts, climbs) {
  const key = id === 'bungalow' ? 'house' : id;
  const p = lofts.places[key];
  return p ? { ...unpackLofts(p), climbs: climbs.places[key] ?? [] } : null;
}

/**
 * The roofs' part of a place's grid that never changes (zombies.mjs navBase), on its other parts `g`: { x0, z0, nx, nz, n, m,
 * H, FY, colStart, block, enabled, edge, ground }. Nodes n + m + q. Gives per loft its square, height, slopes; the first loft of each
 * square (`at`: 1 + its number, 0 none; those of one square lie together, the lowest first); and every plain join of a
 * node with a loft: rows of `to` and `cost`, the lofts' own first (row q), then the ground's and the houses' (`rowOf`).
 * Null with floors made for another edge of the place.
 */
export function loftGrid(lofts, g) {
  const { x0, z0, nx, nz, n, m, H, FY, colStart, block, enabled, edge, ground } = g;
  if (Math.abs(lofts.x0 - x0) > 1e-6 || Math.abs(lofts.z0 - z0) > 1e-6) {
    // The place's edge moved since: a game without its roofs rather than none (server/roofHorde.test.mjs fails on it).
    console.error(`the roofs' floors are for another edge (${lofts.x0}, ${lofts.z0}, not ${x0}, ${z0}): run tools/roofwalk.mjs`);
    return null;
  }
  const list = [];
  for (let q = 0; q < lofts.I.length; q++) {
    const i = lofts.I[q], j = lofts.J[q];
    if (i >= 1 && j >= 1 && i < nx - 1 && j < nz - 1 && edge.inside(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL)) list.push([i * nz + j, lofts.Y[q], lofts.D[q], lofts.S[q]]);
  }
  list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const r = list.length;
  const K = Int32Array.from(list, (l) => l[0]), Y = Float32Array.from(list, (l) => l[1]), D = Uint8Array.from(list, (l) => l[2]), S = Uint8Array.from(list, (l) => l[3]);
  const at = new Uint16Array(n);
  for (let q = r - 1; q >= 0; q--) at[K[q]] = q + 1;
  /** The loft in square k that joins height y (`d`: from a drawn slope), at most `most` up or down on a slope; -1 none. */
  const join = (k, y, d, most) => {
    let best = -1, bd = Infinity;
    for (let q = at[k] - 1; q >= 0 && q < r && K[q] === k; q++) {
      const dy = Math.abs(Y[q] - y);
      if (dy < bd && dy <= (d && D[q] ? most : STEP)) [best, bd] = [q, dy];
    }
    return best;
  };
  const OFF = [nz, -nz, 1, -1, nz + 1, nz - 1, -nz + 1, -nz - 1];
  const SIDES = [null, null, null, null, [nz, 1], [nz, -1], [-nz, 1], [-nz, -1]];
  const WALLS = [1, 2, 4, 8, 5, 9, 6, 10]; // the sides (S) one passes that way
  const rows = Array.from({ length: r }, () => []);
  const back = new Map(); // a node below the lofts -> its joins with them
  const both = (q, node, cost) => {
    rows[q].push([node, cost]);
    if (!back.has(node)) back.set(node, []);
    back.get(node).push([n + m + q, cost]);
  };
  const GX = new Float32Array(r), GZ = new Float32Array(r);
  for (let q = 0; q < r; q++) {
    const k = K[q], y = Y[q], d = D[q];
    const cx = x0 + (Math.floor(k / nz) + 0.5) * CELL, cz = z0 + ((k % nz) + 0.5) * CELL;
    const next = [-1, -1, -1, -1];
    let open = 0;
    for (let s = 0; s < 8; s++) {
      if (S[q] & WALLS[s]) continue;
      const to = join(k + OFF[s], y, d, s < 4 ? STEEP : CORNER);
      if (to >= 0) {
        if (s < 4) next[s] = to;
        else if (SIDES[s].some((o) => join(k + o, y, d, STEEP) < 0)) continue; // no corner cut over the edge
        const dy = Math.abs(Y[to] - y);
        rows[q].push([n + m + to, (s < 4 ? 4 : 6) + (dy > 0.3 ? 2 : 0)]);
        open++;
        continue;
      }
      if (s >= 4) continue;
      // The ground beside it, or a house's floor (two of its squares lie along this one's side).
      const [dx, dz] = [s === 0 ? 1 : s === 1 ? -1 : 0, s === 2 ? 1 : s === 3 ? -1 : 0];
      const k2 = k + OFF[s];
      if (!block[k2] && Math.abs(ground(cx + dx * CELL, cz + dz * CELL) - y) <= STEP) {
        both(q, k2, 4);
        open++;
        continue;
      }
      let found = false;
      for (const side of [-0.125, 0.125]) {
        const c = H.colAt(cx + dx * 0.375 + dz * side, cz + dz * 0.375 + dx * side);
        if (c < 0) continue;
        let best = -1, bd = STEP;
        for (let v = colStart[c]; v < colStart[c + 1]; v++) if (enabled[v] && Math.abs(FY[v] - y) <= bd) [best, bd] = [v, Math.abs(FY[v] - y)];
        if (best < 0) continue;
        both(q, n + best, 3);
        found = true;
      }
      if (found) open++;
    }
    // Along the edge of a roof a step costs more: the way keeps off it, as it keeps off walls.
    if (open < 8) for (const e of rows[q]) if (e[0] >= n + m) e[1] += 1;
    const slope = (p, o) => (p >= 0 && o >= 0 ? (Y[p] - Y[o]) / (2 * CELL) : p >= 0 ? (Y[p] - y) / CELL : o >= 0 ? (y - Y[o]) / CELL : 0);
    if (d) [GX[q], GZ[q]] = [slope(next[0], next[1]), slope(next[2], next[3])];
  }
  // A join holds both ways or not at all: the field runs out from the players, the horde comes along it the other way.
  for (let q = 0; q < r; q++) rows[q] = rows[q].filter(([t]) => t < n + m || rows[t - n - m].some((e) => e[0] === n + m + q));
  const rowOf = new Map();
  for (const [node, l] of back) {
    rowOf.set(node, rows.length);
    rows.push(l);
  }
  const start = new Int32Array(rows.length + 1);
  const total = rows.reduce((s, l) => s + l.length, 0);
  const to = new Int32Array(total), cost = new Uint8Array(total);
  let e = 0;
  rows.forEach((l, row) => {
    start[row] = e;
    for (const [node, c] of l) {
      to[e] = node;
      cost[e++] = c;
    }
  });
  start[rows.length] = e;
  return { r, K, Y, GX, GZ, at, start, to, cost, rowOf };
}
