// A line over the ground laid through a tool's points: what the track in the woods (trail.mjs) and its big ramp
// (bigRamp.mjs) are made of. Where it runs at so many metres along it, and how far along and beside it a spot lies.

/** Metres from its middle that any of a line's ground reaches, and the side of a square of the grid it is looked up by. */
export const REACH = 5.6;
const CELL = 4;

/** Points in metres from the tool's whole centimetres. */
const points = (text) => text.split(' ').map((p) => p.split(',').map((n) => n / 100));

/** A line as the lift needs it: a point every half metre (a Catmull-Rom curve through the tool's), with the way it bends. */
export function lay(text, closed) {
  const src = points(text);
  const n = src.length;
  const at = (i) => (closed ? src[(i + n) % n] : src[Math.max(0, Math.min(n - 1, i))]);
  const x = [];
  const z = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (const t of [0, 0.5]) {
      const w = [-0.5 * t + t * t - 0.5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, 0.5 * t + 2 * t * t - 1.5 * t ** 3, -0.5 * t * t + 0.5 * t ** 3];
      x.push(a[0] * w[0] + b[0] * w[1] + c[0] * w[2] + d[0] * w[3]);
      z.push(a[1] * w[0] + b[1] * w[1] + c[1] * w[2] + d[1] * w[3]);
    }
  }
  if (!closed) {
    x.push(src[n - 1][0]);
    z.push(src[n - 1][1]);
  }
  const m = x.length;
  const s = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const j = closed ? (i + 1) % m : Math.min(m - 1, i + 1);
    s[i + 1] = s[i] + Math.hypot(x[j] - x[i], z[j] - z[i]);
  }
  // Which way it turns, over 3 m either side: + to the right as it goes.
  const turn = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const p = closed ? (i + m - 6) % m : Math.max(0, i - 6);
    const q = closed ? (i + 6) % m : Math.min(m - 1, i + 6);
    turn[i] = (x[i] - x[p]) * (z[q] - z[i]) - (z[i] - z[p]) * (x[q] - x[i]);
  }
  return { x, z, s, turn, closed, m, long: closed ? s[m] : s[m - 1] };
}

/** The spot `s` m along a line and the way it goes there. */
export function pointOf(l, s) {
  if (l.closed) s = ((s % l.long) + l.long) % l.long;
  else s = Math.max(0, Math.min(l.long - 1e-6, s));
  let i = Math.min(l.m - 1, Math.floor((s / l.long) * l.m));
  while (i > 0 && l.s[i] > s) i--;
  while (i < l.m - 1 && l.s[i + 1] <= s) i++;
  const j = l.closed ? (i + 1) % l.m : Math.min(l.m - 1, i + 1);
  const f = (s - l.s[i]) / (l.s[i + 1] - l.s[i] || 1);
  const d = Math.hypot(l.x[j] - l.x[i], l.z[j] - l.z[i]) || 1;
  return [l.x[i] + (l.x[j] - l.x[i]) * f, l.z[i] + (l.z[j] - l.z[i]) * f, (l.x[j] - l.x[i]) / d, (l.z[j] - l.z[i]) / d];
}

/** A grid over `list`'s lines: which half metres of each are near a square of CELL m, those a spot in it can lie on or beside. */
export function gridOf(list) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of list) {
    for (let i = 0; i < l.m; i++) {
      box[0] = Math.min(box[0], l.x[i] - REACH);
      box[1] = Math.min(box[1], l.z[i] - REACH);
      box[2] = Math.max(box[2], l.x[i] + REACH);
      box[3] = Math.max(box[3], l.z[i] + REACH);
    }
  }
  const nx = Math.ceil((box[2] - box[0]) / CELL);
  const nz = Math.ceil((box[3] - box[1]) / CELL);
  for (const l of list) {
    l.cells = new Array(nx * nz).fill(null);
    for (let i = 0; i < (l.closed ? l.m : l.m - 1); i++) {
      const ax = (l.x[i] - box[0]) / CELL, az = (l.z[i] - box[1]) / CELL, r = (REACH + 0.6) / CELL;
      for (let c = Math.max(0, Math.floor(ax - r)); c <= Math.min(nx - 1, Math.floor(ax + r)); c++) {
        for (let d = Math.max(0, Math.floor(az - r)); d <= Math.min(nz - 1, Math.floor(az + r)); d++) (l.cells[d * nx + c] ??= []).push(i);
      }
    }
    // The gate's half metres and the last ones are neighbours: put in one row.
    if (l.closed) for (const list of l.cells) {
      if (!list || list[0] > 60 || list[list.length - 1] < l.m - 60) continue;
      const cut = list.findIndex((i, k) => k > 0 && i - list[k - 1] > 60);
      if (cut > 0) list.push(...list.splice(0, cut));
    }
  }
  return { list, box, nx, nz };
}

/** Calls `each(line, s, t)` for the nearest spot of every stretch of the grid's lines that passes (x, z): `s` m along it, `t` m to its right. */
export function near({ list: all, box, nx, nz }, x, z, each) {
  if (x < box[0] || z < box[1] || x > box[2] || z > box[3]) return;
  const c = Math.min(nx - 1, Math.floor((x - box[0]) / CELL)) + Math.min(nz - 1, Math.floor((z - box[1]) / CELL)) * nx;
  for (const l of all) {
    const list = l.cells[c];
    if (!list) continue;
    let best = REACH * REACH;
    let s = -1;
    let t = 0;
    let last = list[0];
    for (let q = 0; q <= list.length; q++) {
      const i = q < list.length ? list[q] : -1000;
      if (Math.abs(i - last) > 40 && !(last > l.m - 3 && i < 3 && i >= 0)) { // another stretch of it, metres further along
        if (s >= 0) each(l, s, t);
        best = REACH * REACH;
        s = -1;
      }
      if (i < 0) break;
      last = i;
      const j = i + 1 === l.m ? 0 : i + 1;
      const dx = l.x[j] - l.x[i], dz = l.z[j] - l.z[i];
      const len2 = dx * dx + dz * dz;
      let f = ((x - l.x[i]) * dx + (z - l.z[i]) * dz) / len2;
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      const ox = x - l.x[i] - dx * f, oz = z - l.z[i] - dz * f;
      const d2 = ox * ox + oz * oz;
      if (d2 < best) {
        best = d2;
        s = l.s[i] + (l.s[i + 1] - l.s[i]) * f;
        t = Math.sqrt(d2) * (dx * oz - dz * ox > 0 ? 1 : -1); // + to its right as it goes (z runs south)
      }
    }
  }
}
