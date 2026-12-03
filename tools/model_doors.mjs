// The doors and garage doors of our house models and street models, and their own drives and yards, for the front
// gardens' boundaries (web/src/world/plots.ts keeps every door's way out to the street open, and the line open where a
// model's own paving meets it). The models carry no door data: their meshes are merged by material. Writes
// web/src/data/modelDoors.json, with a hash of each model (web/src/world/modelDoors.test.mjs fails when a model has
// changed since).
//
//   node tools/model_doors.mjs [--only vh_cottage,kapellenhoek]    (DOORS_DEBUG=1: the rays' fallback per wall)
//
// Run it again after a hand-made house (tools/village_houses_b*.py) or a street model (Kapellenhoek, Molenhoek) is
// built anew or added.
//
// Where the doors come from, first that applies:
// - A hand-made house (tools/village_houses_kit.py): its door and garage leaves, thin boxes (4 to 5 cm) in the vh_trim
//   mesh standing on the ground, each its own connected piece; the leaf's outward side is the side off the house.
// - A street model built from a survey (data/<name>.json, tools/molenhoek.py): the doors and garage doors in each
//   house's `openings`, placed on its front wall as that tool places them.
// - Otherwise (and for a house the above leave without a door): level rays from outside along each outline wall at three
//   heights over the house's floor. Where they pass the wall's face at all three (gaps up to GAP bridged), as wide as a
//   door or a garage door, there is an opening; the lowest ray runs under window sills.
// A model's own paving (vh_paving, vh_gravel): each connected piece's outline as a convex ring.
// Nothing of the models goes into the output but those spans and rings.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeTerrain } from '../web/shared/terrain.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODELS = path.join(ROOT, 'web', 'public', 'models');
const OUT_FILE = path.join(ROOT, 'web', 'src', 'data', 'modelDoors.json');
const terrain = makeTerrain(JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'shared', 'terrain.json'), 'utf8')));

/** The models it reads: the hand-made houses and the street models. */
export const MODEL_NAME = /^(vh_.*|kapellenhoek|molenhoek(_end\d)?)$/;

// A kit's door leaf: as high, as thin and as wide as these (m), its foot within LEAF_FOOT of the ground.
const LEAF_H = [1.7, 4.5];
const LEAF_THICK = 0.08;
const LEAF_W = [0.65, 6.5];
const LEAF_FOOT = 0.6;
const GARAGE_FROM = 1.9; // m: a leaf or opening this wide is a garage door

// The rays' fallback.
const SAMPLE = 0.1; // m along a wall between rays
const OUT = 0.8; // m outside the outline a ray starts
const REACH = 1.6; // m a ray looks
const DEEPER = 0.04; // m past the wall's face that counts as an opening
const HEIGHTS = [0.35, 1.2, 1.6]; // m over the house's floor (the lowest under a window's sill, the highest under low eaves)
const LOW_OPEN = 0.2; // m of an opening open at the lowest height
const GAP = 0.15; // m: a door handle or a frame's post across a ray is bridged
const OPENING = [0.7, 6.0]; // m: as wide as a door to as wide as a double garage door
const EDGE_MIN = 0.9; // m: shorter walls are passed over
const COLLINEAR = Math.cos((5 * Math.PI) / 180); // walls joined across a corner this straight
// Meshes that are no wall: ground surfaces and the gardens' plants.
const SKIP = /(foliage|asphalt|pavers|gravel|paving|hedge|tiles$)/;
const PAVING = /^vh_(paving|gravel)$/;

/** A glb's JSON and binary chunk. */
function readGlb(file) {
  const b = fs.readFileSync(file);
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  return { json, bin: b.subarray(binStart, binStart + b.readUInt32LE(20 + jsonLen)), hash: crypto.createHash('sha256').update(b).digest('hex').slice(0, 16) };
}

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
/** An accessor's values as floats (normalised integers scaled as glTF says). */
function accessor({ json, bin }, index) {
  const a = json.accessors[index];
  const view = json.bufferViews[a.bufferView];
  const n = COMPONENTS[a.type];
  const size = { 5126: 4, 5125: 4, 5123: 2, 5122: 2, 5121: 1, 5120: 1 }[a.componentType];
  const stride = view.byteStride ?? n * size;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out = new Float64Array(a.count * n);
  for (let i = 0; i < a.count; i++) {
    for (let c = 0; c < n; c++) {
      const o = start + i * stride + c * size;
      let v;
      switch (a.componentType) {
        case 5126: v = bin.readFloatLE(o); break;
        case 5125: v = bin.readUInt32LE(o); break;
        case 5123: v = bin.readUInt16LE(o); if (a.normalized) v /= 65535; break;
        case 5122: v = bin.readInt16LE(o); if (a.normalized) v = Math.max(v / 32767, -1); break;
        case 5121: v = bin.readUInt8(o); if (a.normalized) v /= 255; break;
        default: v = bin.readInt8(o); if (a.normalized) v = Math.max(v / 127, -1);
      }
      out[i * n + c] = v;
    }
  }
  return out;
}

/** Quaternion q applied to v. */
function rotate(q, v) {
  const [x, y, z, w] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}

/** A model: its root's extras, its hash and its triangles per material in the root's frame (x, y up, z as the game's). */
export function loadModel(name) {
  const glb = readGlb(path.join(MODELS, `${name}.glb`));
  const { json } = glb;
  const rootIndex = json.nodes.findIndex((n) => n.extras?.origin);
  const root = json.nodes[rootIndex];
  const by = {};
  const walk = (index, chain) => {
    const node = json.nodes[index];
    const here = index === rootIndex ? [] : [...chain, node];
    if (node.mesh !== undefined) {
      for (const prim of json.meshes[node.mesh].primitives) {
        if ((prim.mode ?? 4) !== 4) continue;
        const mat = prim.material !== undefined ? json.materials[prim.material]?.name ?? '' : '';
        const pos = accessor(glb, prim.attributes.POSITION);
        const idx = prim.indices !== undefined ? accessor(glb, prim.indices) : Float64Array.from({ length: pos.length / 3 }, (_, i) => i);
        const world = new Float64Array(pos.length);
        for (let i = 0; i < pos.length; i += 3) {
          let v = [pos[i], pos[i + 1], pos[i + 2]];
          for (let k = here.length - 1; k >= 0; k--) {
            const t = here[k];
            if (t.scale) v = [v[0] * t.scale[0], v[1] * t.scale[1], v[2] * t.scale[2]];
            if (t.rotation) v = rotate(t.rotation, v);
            if (t.translation) v = [v[0] + t.translation[0], v[1] + t.translation[1], v[2] + t.translation[2]];
          }
          world.set(v, i);
        }
        const list = (by[SKIP.test(node.name ?? '') && !PAVING.test(mat) ? `skip:${mat}` : mat] ??= []);
        for (let i = 0; i < idx.length; i += 3) {
          const t = [];
          for (let c = 0; c < 3; c++) t.push(world[3 * idx[i + c]], world[3 * idx[i + c] + 1], world[3 * idx[i + c] + 2]);
          list.push(t);
        }
      }
    }
    for (const c of node.children ?? []) walk(c, here);
  };
  for (const s of json.scenes[json.scene ?? 0].nodes) walk(s, []);
  return { name, extras: root.extras, hash: glb.hash, by };
}

/** The connected pieces of a list of triangles (corners welded to 2 mm). */
function pieces(tris) {
  const id = new Map();
  const parent = [];
  const find = (a) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const vid = (x, y, z) => {
    const k = `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;
    let i = id.get(k);
    if (i === undefined) {
      i = parent.length;
      parent.push(i);
      id.set(k, i);
    }
    return i;
  };
  const tv = tris.map((t) => [vid(t[0], t[1], t[2]), vid(t[3], t[4], t[5]), vid(t[6], t[7], t[8])]);
  for (const [a, b, c] of tv) {
    parent[find(a)] = find(b);
    parent[find(b)] = find(c);
  }
  const out = new Map();
  tris.forEach((t, i) => {
    const r = find(tv[i][0]);
    const l = out.get(r);
    if (l) l.push(t);
    else out.set(r, [t]);
  });
  return [...out.values()];
}

const inside = (ring, x, z) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const toSegment = (a, b, x, z) => {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
};
const toRing = (ring, x, z) => Math.min(...ring.map((a, i) => toSegment(a, ring[(i + 1) % ring.length], x, z)));
const r2 = (v) => Math.round(v * 100) / 100;
const span = (a, b, n, k) => [r2(a[0]), r2(a[1]), r2(b[0]), r2(b[1]), +n[0].toFixed(3), +n[1].toFixed(3), k];

/**
 * A hand-made house's door and garage leaves: { a, b, n, k, inner } in the game's x, z; `inner` where both sides of the
 * leaf lie in the house (a door between two of its parts: no way out).
 */
export function leavesOf(model) {
  const { extras, by } = model;
  const rings = extras.replaces ?? [];
  const g0 = terrain.height(extras.origin[0], extras.origin[1]);
  const out = [];
  for (const ts of pieces(by.vh_trim ?? [])) {
    const pts = ts.flatMap((t) => [[t[0], t[1], t[2]], [t[3], t[4], t[5]], [t[6], t[7], t[8]]]);
    const ys = pts.map((p) => p[1]);
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    if (y1 - y0 < LEAF_H[0] || y1 - y0 > LEAF_H[1]) continue;
    // Its long horizontal axis.
    const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const mz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
    let [sxx, sxz, szz] = [0, 0, 0];
    for (const p of pts) {
      sxx += (p[0] - mx) ** 2;
      sxz += (p[0] - mx) * (p[2] - mz);
      szz += (p[2] - mz) ** 2;
    }
    const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz);
    const u = [Math.cos(ang), Math.sin(ang)];
    const along = pts.map((p) => (p[0] - mx) * u[0] + (p[2] - mz) * u[1]);
    const across = pts.map((p) => -(p[0] - mx) * u[1] + (p[2] - mz) * u[0]);
    const [s0, s1] = [Math.min(...along), Math.max(...along)];
    const [c0, c1] = [Math.min(...across), Math.max(...across)];
    if (c1 - c0 > LEAF_THICK || s1 - s0 < LEAF_W[0] || s1 - s0 > LEAF_W[1]) continue;
    const ca = (c0 + c1) / 2;
    const at = (s) => [mx + u[0] * s - u[1] * ca + extras.origin[0], mz + u[1] * s + u[0] * ca + extras.origin[1]];
    const [cx, cz] = at((s0 + s1) / 2);
    if (y0 - (terrain.height(cx, cz) - g0) > LEAF_FOOT) continue; // not standing on the ground
    // Outward: the side whose point 0.7 m off lies outside the house; else away from the nearest outline's middle.
    const side = [-u[1], u[0]];
    const ins = [1, -1].map((s) => rings.some((r) => inside(r, cx + side[0] * 0.7 * s, cz + side[1] * 0.7 * s)));
    let n;
    if (ins[0] !== ins[1]) n = ins[0] ? [-side[0], -side[1]] : side;
    else {
      const ring = rings.reduce((best, r) => (toRing(r, cx, cz) < toRing(best, cx, cz) ? r : best), rings[0]);
      const [rx, rz] = [ring.reduce((s, q) => s + q[0], 0) / ring.length, ring.reduce((s, q) => s + q[1], 0) / ring.length];
      n = (cx - rx) * side[0] + (cz - rz) * side[1] >= 0 ? side : [-side[0], -side[1]];
    }
    out.push({ a: at(s0), b: at(s1), n, k: s1 - s0 >= GARAGE_FROM ? 'g' : 'd', inner: ins[0] && ins[1] });
  }
  return out;
}

/** A street model's doors from its survey (data/<name>.json), as tools/molenhoek.py places them on each front wall. */
function surveyDoors(name) {
  const file = path.join(ROOT, 'data', `${name}.json`);
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!data.houses) return null;
  const view = data.order === 'view';
  const leftFirst = (p, q, o) => (view ? (q[0] - p[0]) * o[1] - (q[1] - p[1]) * o[0] >= 0 : p[0] <= q[0]);
  const out = [];
  for (const h of Object.values(data.houses)) {
    const main = h.main;
    const ops = (h.openings ?? []).filter(([, , y, , kind]) => ['d', 'ad', 'g'].includes(kind) && y < LEAF_FOOT);
    if (!main || !h.front || !ops.length) continue;
    const [[ax, az], [bx, bz]] = h.front;
    const n = main.length;
    const mid = (i) => [(main[i][0] + main[(i + 1) % n][0]) / 2, (main[i][1] + main[(i + 1) % n][1]) / 2];
    let fi = 0;
    for (let i = 1; i < n; i++) if (Math.hypot(mid(i)[0] - (ax + bx) / 2, mid(i)[1] - (az + bz) / 2) < Math.hypot(mid(fi)[0] - (ax + bx) / 2, mid(fi)[1] - (az + bz) / 2)) fi = i;
    let [p, q] = [main[fi], main[(fi + 1) % n]];
    // Outward: off the main body's middle.
    const [cx, cz] = [main.reduce((s, v) => s + v[0], 0) / n, main.reduce((s, v) => s + v[1], 0) / n];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const t = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    let o = [t[1], -t[0]];
    if ((mid(fi)[0] - cx) * o[0] + (mid(fi)[1] - cz) * o[1] < 0) o = [-o[0], -o[1]];
    if (!leftFirst(p, q, o)) [p, q] = [q, p];
    const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    for (const [s, w, , , kind] of ops) {
      const a = [p[0] + u[0] * (s - w / 2), p[1] + u[1] * (s - w / 2)];
      const b = [p[0] + u[0] * (s + w / 2), p[1] + u[1] * (s + w / 2)];
      out.push({ a, b, n: o, k: kind === 'g' ? 'g' : 'd' });
    }
  }
  return out;
}

/** Triangles in cells of CELL m over x, z. */
const CELL = 1;
export function grid(tris) {
  const cells = new Map();
  tris.forEach((t, i) => {
    const xs = [t[0], t[3], t[6]];
    const zs = [t[2], t[5], t[8]];
    for (let cx = Math.floor(Math.min(...xs) / CELL); cx <= Math.floor(Math.max(...xs) / CELL); cx++) {
      for (let cz = Math.floor(Math.min(...zs) / CELL); cz <= Math.floor(Math.max(...zs) / CELL); cz++) {
        const k = `${cx},${cz}`;
        const c = cells.get(k);
        if (c) c.push(i);
        else cells.set(k, [i]);
      }
    }
  });
  return cells;
}

/** The distance along a level ray (o, d unit in x, z) to the first triangle, or Infinity within `far`. */
export function cast(tris, cells, o, d, far, hit) {
  const seen = new Set();
  let best = Infinity;
  for (let s = 0; s <= far + CELL; s += CELL / 2) {
    const k = `${Math.floor((o[0] + d[0] * Math.min(s, far)) / CELL)},${Math.floor((o[2] + d[2] * Math.min(s, far)) / CELL)}`;
    for (const i of cells.get(k) ?? []) {
      if (seen.has(i)) continue;
      seen.add(i);
      const t = tris[i];
      // Moller-Trumbore.
      const e1 = [t[3] - t[0], t[4] - t[1], t[5] - t[2]];
      const e2 = [t[6] - t[0], t[7] - t[1], t[8] - t[2]];
      const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
      const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
      if (Math.abs(det) < 1e-12) continue;
      const tv = [o[0] - t[0], o[1] - t[1], o[2] - t[2]];
      const u = (tv[0] * p[0] + tv[1] * p[1] + tv[2] * p[2]) / det;
      if (u < 0 || u > 1) continue;
      const q = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
      const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
      if (v < 0 || u + v > 1) continue;
      const dist = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
      if (dist > 0 && dist < best) {
        best = dist;
        if (hit) hit.i = i;
      }
    }
    if (best <= s) break;
  }
  return best <= far ? best : Infinity;
}

const area = (ring) => ring.reduce((s, [x, z], i) => {
  const [x2, z2] = ring[(i + 1) % ring.length];
  return s + x * z2 - x2 * z;
}, 0) / 2;

/** The wall's face among a wall's hit distances: the nearest cluster (3 cm) holding a fifth of them at least. */
function faceOf(ds) {
  const near = ds.filter((d) => d < OUT + 0.5).sort((x, y) => x - y);
  if (near.length < ds.length / 3) return null;
  for (let i = 0; i < near.length; i++) {
    let j = i;
    while (j + 1 < near.length && near[j + 1] - near[i] <= 0.03) j++;
    if (j - i + 1 >= ds.length / 5) return near[i] + 0.03;
  }
  return null;
}

/** The outline's walls, joined across corners straighter than COLLINEAR: [a, b] each. */
function walls(ring) {
  const pts = ring.filter((p, i) => {
    const a = ring[(i - 1 + ring.length) % ring.length];
    const b = ring[(i + 1) % ring.length];
    const [ux, uz, vx, vz] = [p[0] - a[0], p[1] - a[1], b[0] - p[0], b[1] - p[1]];
    return (ux * vx + uz * vz) / ((Math.hypot(ux, uz) * Math.hypot(vx, vz)) || 1) < COLLINEAR;
  });
  return pts.map((a, i) => [a, pts[(i + 1) % pts.length]]);
}

/** The rays' fallback: the openings in one house's outline that reach its floor. */
function rayDoors(ring, origin, tris, cells, glass) {
  const out = [];
  const g0 = terrain.height(origin[0], origin[1]);
  const ccw = area(ring) > 0;
  for (const [a, b] of walls(ring)) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < EDGE_MIN) continue;
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const n = ccw ? [u[1], -u[0]] : [-u[1], u[0]];
    const steps = Math.floor(len / SAMPLE);
    // The floor behind this wall: over the highest ground along it (a door on a slope stands over its upper end).
    const floor = Math.max(terrain.height(...a), terrain.height(...b), terrain.height((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) - g0 + 0.05;
    const hits = HEIGHTS.map(() => []);
    for (let j = 0; j <= steps; j++) {
      const s = (j + 0.5) * (len / (steps + 1));
      const [wx, wz] = [a[0] + u[0] * s, a[1] + u[1] * s];
      HEIGHTS.forEach((h, k) => {
        const hit = { i: -1 };
        const d = cast(tris, cells, [wx + n[0] * OUT - origin[0], floor + h, wz + n[1] * OUT - origin[1]], [-n[0], 0, -n[1]], REACH, hit);
        hits[k].push({ s, d, glass: d < Infinity && glass(hit.i) });
      });
    }
    const face = hits.map((row) => faceOf(row.map((r) => r.d)));
    if (process.env.DOORS_DEBUG) console.log(`  wall ${len.toFixed(1)} m face ${face.map((f) => f?.toFixed(2)).join(' ')}`);
    if (process.env.DOORS_DEBUG === 'raw') hits.forEach((row, k) => console.log('    ' + row.map((r) => (r.d === Infinity ? '_' : face[k] !== null && r.d > face[k] + DEEPER ? (r.glass ? 'g' : 'o') : '#')).join('')));
    if (face[0] === null || face[1] === null) continue; // no wall along here (a part of the outline the model leaves open)
    // The highest ray meets low eaves first, well before the wall: it says nothing there.
    const use = [0, 1, 2].filter((k) => face[k] !== null && face[k] > OUT - 0.3);
    if (!use.includes(0) || !use.includes(1)) continue;
    // Open at the upper heights; low down a door's step, sill or bottom rail may cross it, so there only part of it
    // (LOW_OPEN) need be open; a window has wall under its sill.
    const past = (k, j) => hits[k][j].d > face[k] + DEEPER;
    const open = hits[0].map((_, j) => use.filter((k) => k > 0).every((k) => past(k, j)));
    // Bridge short gaps (a handle, a frame's post).
    const bridge = Math.round(GAP / SAMPLE);
    for (let j = 1; j < open.length; j++) {
      if (open[j] || !open[j - 1]) continue;
      let e = j;
      while (e < open.length && !open[e]) e++;
      if (e < open.length && e - j <= bridge) for (let q = j; q < e; q++) open[q] = true;
      j = e;
    }
    for (let j = 0; j < open.length; ) {
      if (!open[j]) {
        j++;
        continue;
      }
      let e = j;
      while (e + 1 < open.length && open[e + 1]) e++;
      const s0 = hits[0][j].s - SAMPLE / 2;
      const s1 = hits[0][e].s + SAMPLE / 2;
      let low = 0;
      for (let q = j; q <= e; q++) low += past(0, q) ? SAMPLE : 0;
      if (s1 - s0 >= OPENING[0] && s1 - s0 <= OPENING[1] && low >= LOW_OPEN) {
        // Glass behind most of it at the lowest height: a window or a glazed wall down to the floor, no way out (a glazed
        // door has its glass higher up, over a solid panel).
        let panes = 0;
        for (let q = j; q <= e; q++) panes += hits[0][q].glass ? 1 : 0;
        if (panes <= (e - j + 1) / 2) out.push({ a: [a[0] + u[0] * s0, a[1] + u[1] * s0], b: [a[0] + u[0] * s1, a[1] + u[1] * s1], n, k: s1 - s0 >= GARAGE_FROM ? 'g' : 'd' });
      }
      j = e + 1;
    }
  }
  return out;
}

/** The convex outline of points in x, z (monotone chain). */
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** A model's own paving (drives, yards, paths): each connected piece as a convex ring, x, z flat. */
function pavingOf(model) {
  const { extras, by } = model;
  const tris = Object.entries(by).filter(([m]) => PAVING.test(m)).flatMap(([, t]) => t);
  return pieces(tris).map((ts) => hull(ts.flatMap((t) => [[t[0], t[2]], [t[3], t[5]], [t[6], t[8]]])))
    .filter((r) => r.length >= 3 && Math.abs(area(r)) > 0.5)
    .map((r) => r.flatMap(([x, z]) => [r2(x + extras.origin[0]), r2(z + extras.origin[1])]));
}

/** One model's doors per outline (its `outlines` or `replaces`, in order), its paving and its hash. */
export function doorsOfModel(model) {
  const { name, extras, by } = model;
  const rings = extras.outlines ?? extras.replaces ?? [];
  // Every leaf, also one with the house on both sides (a door into a lean-to or a carport that is an outline of its
  // own): its way out keeps boundaries off, nothing more.
  const found = name.startsWith('vh_') ? leavesOf(model) : surveyDoors(name) ?? [];
  const houses = rings.map(() => []);
  const ringOf = (d) => {
    // The outline the door's inside lies in (half a metre in), else the nearest.
    const [mx, mz] = [(d.a[0] + d.b[0]) / 2 - d.n[0] * 0.5, (d.a[1] + d.b[1]) / 2 - d.n[1] * 0.5];
    const i = rings.findIndex((r) => inside(r, mx, mz));
    if (i >= 0) return i;
    let best = 0;
    rings.forEach((r, k) => (toRing(r, mx, mz) < toRing(rings[best], mx, mz) ? (best = k) : 0));
    return best;
  };
  for (const d of found) houses[ringOf(d)].push(d);
  // The rays where the above found nothing for a house.
  const parts = Object.entries(by).filter(([m]) => !m.startsWith('skip:') && !SKIP.test(m));
  const walls = parts.flatMap(([, t]) => t);
  const mats = parts.flatMap(([m, t]) => t.map(() => m));
  const cells = grid(walls);
  const glass = (i) => i >= 0 && /glass/.test(mats[i]);
  // The rays along every outline as well: a garage door made of several low boxes is no leaf. A ray's opening that
  // overlaps a door already found is that door.
  rings.forEach((ring, i) => {
    const have = houses[i];
    const along = (d, x, z) => {
      const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) || 1;
      const t = ((x - d.a[0]) * (d.b[0] - d.a[0]) + (z - d.a[1]) * (d.b[1] - d.a[1])) / L;
      const off = Math.abs(((x - d.a[0]) * (d.b[1] - d.a[1]) - (z - d.a[1]) * (d.b[0] - d.a[0])) / L);
      return t > -0.3 && t < L + 0.3 && off < 0.6;
    };
    for (const r of rayDoors(ring, extras.origin, walls, cells, glass)) {
      const [mx, mz] = [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2];
      if (!have.some((d) => along(d, mx, mz) || along(r, (d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2))) have.push(r);
    }
  });
  // A door seen from both houses of a shared wall is kept once (in the first).
  const seen = [];
  const doors = houses.map((list) => list.filter((d) => {
    const [mx, mz] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
    if (seen.some(([x, z]) => Math.hypot(x - mx, z - mz) < 0.4)) return false;
    seen.push([mx, mz]);
    return true;
  }).map((d) => span(d.a, d.b, d.n, d.k)));
  return { hash: model.hash, doors, paving: pavingOf(model) };
}

export const modelNames = () => fs.readdirSync(MODELS).filter((f) => f.endsWith('.glb') && MODEL_NAME.test(f.slice(0, -4))).map((f) => f.slice(0, -4)).sort();

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--only');
  const only = i >= 0 ? args[i + 1].split(',') : null;
  const old = fs.existsSync(OUT_FILE) ? JSON.parse(fs.readFileSync(OUT_FILE, 'utf8')) : { models: {} };
  const models = only ? { ...old.models } : {};
  let [doors, garages, paving] = [0, 0, 0];
  for (const name of modelNames()) {
    if (only && !only.includes(name)) continue;
    if (process.env.DOORS_DEBUG) console.log(name);
    const m = doorsOfModel(loadModel(name));
    models[name] = m;
    const flat = m.doors.flat();
    doors += flat.filter((d) => d[6] === 'd').length;
    garages += flat.filter((d) => d[6] === 'g').length;
    paving += m.paving.length;
    console.log(name.padEnd(18), `${m.doors.length} outlines:`, m.doors.map((h) => h.map((d) => d[6]).join('') || '-').join(' '), m.paving.length ? `| ${m.paving.length} paving` : '');
  }
  const out = {
    _source: "tools/model_doors.mjs: per model (web/public/models) its hash, the door and garage door spans per house outline (`outlines` or `replaces`, in their order: ax, az, bx, bz, outward nx, nz, kind) and its own paving's convex rings (x, z flat)",
    models: Object.fromEntries(Object.keys(models).sort().map((k) => [k, models[k]])),
  };
  fs.writeFileSync(OUT_FILE, JSON.stringify(out) + '\n');
  console.log(`wrote ${path.relative(ROOT, OUT_FILE)}: ${doors} doors, ${garages} garage doors, ${paving} paving pieces`);
}
