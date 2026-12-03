// The doors and garage doors of our house models and street models, read from their geometry, for the front gardens'
// boundaries (web/src/world/plots.ts keeps every door's way out to the street open). The models carry no door data of
// their own: their meshes are merged by material. Writes web/src/data/modelDoors.json.
//
//   node tools/model_doors.mjs [--only vh_cottage,kapellenhoek]    (DOORS_DEBUG=1 or raw: each wall's rays)
//
// Run it again after a hand-made house (tools/village_houses_b*.py) or a street model (Kapellenhoek, Molenhoek) is
// built anew or added; a model it has not seen keeps no front garden (world/villagePlots.ts).
//
// How: each house's outline (a house model's `replaces`, a street model's `outlines`) is walked edge by edge, every
// SAMPLE m. From OUT m outside the wall, a level ray goes in at three heights over the ground there. Where the wall's
// face stands, it is hit at about OUT m; in an opening the ray goes on past the face (to the door leaf or glass set back
// in its reveal, or into the room). A stretch open at the upper two heights and in part at the lowest, as wide as a door (DOOR) or a garage door
// (GARAGE), is a door: a window has wall under its sill. Nothing of the models goes into the output but those spans.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTerrain } from '../web/shared/terrain.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODELS = path.join(ROOT, 'web', 'public', 'models');
const OUT_FILE = path.join(ROOT, 'web', 'src', 'data', 'modelDoors.json');
const terrain = makeTerrain(JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'shared', 'terrain.json'), 'utf8')));

const SAMPLE = 0.1; // m along a wall between rays
const OUT = 0.8; // m outside the outline a ray starts
const REACH = 1.6; // m a ray looks
const DEEPER = 0.04; // m past the wall's face that counts as an opening
const HEIGHTS = [0.75, 1.2, 1.6]; // m over the ground at the wall (under low eaves)
const LOW_OPEN = 0.3; // m of an opening open at the lowest height
const DOOR = [0.7, 1.8]; // a door's width (m)
const GARAGE = [2.0, 6.0]; // a garage door's (or a carport's) width (m)
const EDGE_MIN = 0.9; // m: shorter outline edges are passed over
// Meshes that are no wall: ground surfaces and the gardens' plants.
const SKIP = /(foliage|asphalt|pavers|gravel|paving|hedge|tiles$)/;

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = flag('only')?.split(',');

/** A glb's JSON and binary chunk. */
function readGlb(file) {
  const b = fs.readFileSync(file);
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  return { json, bin: b.subarray(binStart, binStart + b.readUInt32LE(20 + jsonLen)) };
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

/** The model's wall triangles in its root's frame (x, y up, z as the game's), and its root's extras. */
function load(name) {
  const glb = readGlb(path.join(MODELS, `${name}.glb`));
  const { json } = glb;
  const rootIndex = json.nodes.findIndex((n) => n.extras?.origin);
  const root = json.nodes[rootIndex];
  const tris = [];
  const walk = (index, chain) => {
    const node = json.nodes[index];
    const here = index === rootIndex ? [] : [...chain, node];
    if (node.mesh !== undefined && !SKIP.test(node.name ?? '')) {
      for (const prim of json.meshes[node.mesh].primitives) {
        if ((prim.mode ?? 4) !== 4) continue;
        const mat = prim.material !== undefined ? json.materials[prim.material]?.name ?? '' : '';
        if (SKIP.test(mat)) continue;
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
        for (let i = 0; i < idx.length; i += 3) {
          const t = [];
          for (let c = 0; c < 3; c++) t.push(world[3 * idx[i + c]], world[3 * idx[i + c] + 1], world[3 * idx[i + c] + 2]);
          tris.push(t);
        }
      }
    }
    for (const c of node.children ?? []) walk(c, here);
  };
  for (const s of json.scenes[json.scene ?? 0].nodes) walk(s, []);
  return { extras: root.extras, tris };
}

/** Triangles in cells of CELL m over x, z. */
const CELL = 1;
function grid(tris) {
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
function cast(tris, cells, o, d, far) {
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
      if (dist > 0 && dist < best) best = dist;
    }
    if (best <= s) break;
  }
  return best <= far ? best : Infinity;
}

const area = (ring) => ring.reduce((s, [x, z], i) => {
  const [x2, z2] = ring[(i + 1) % ring.length];
  return s + x * z2 - x2 * z;
}, 0) / 2;
const r2 = (v) => Math.round(v * 100) / 100;

/** The doors in one house's outline: [ax, az, bx, bz, nx, nz, kind] in the game's x, z ('d' a door, 'g' a garage door). */
function doorsOf(ring, origin, tris, cells) {
  const out = [];
  const g0 = terrain.height(origin[0], origin[1]);
  const ccw = area(ring) > 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < EDGE_MIN) continue;
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    // Outward: to the right of the edge in x, z for a ring whose signed area is positive.
    const n = ccw ? [u[1], -u[0]] : [-u[1], u[0]];
    const steps = Math.floor(len / SAMPLE);
    const hits = HEIGHTS.map(() => []);
    for (let j = 0; j <= steps; j++) {
      const s = Math.min(len, (j + 0.5) * (len / (steps + 1)));
      const wx = a[0] + u[0] * s;
      const wz = a[1] + u[1] * s;
      const ground = terrain.height(wx, wz) - g0;
      HEIGHTS.forEach((h, k) => {
        const o = [wx + n[0] * OUT - origin[0], ground + h, wz + n[1] * OUT - origin[1]];
        hits[k].push({ s, d: cast(tris, cells, o, [-n[0], 0, -n[1]], REACH) });
      });
    }
    // The wall's face along this edge at each height: a near quarter of the distances (openings and proud bits apart).
    const face = hits.map((row) => {
      const ds = row.map((r) => r.d).filter((d) => d < OUT + 0.5).sort((x, y) => x - y);
      return ds.length >= row.length / 3 ? ds[Math.floor(ds.length / 4)] : null;
    });
    if (process.env.DOORS_DEBUG) {
      console.log(`edge ${i} len ${len.toFixed(1)} face ${face.map((f) => f?.toFixed(2)).join(' ')}`);
      if (process.env.DOORS_DEBUG === 'raw') hits.forEach((row) => console.log('  ' + row.filter((_, j) => j % 3 === 0).map((r) => (r.d === Infinity ? '-' : r.d.toFixed(2))).join(' ')));
      hits.forEach((row, k) => console.log('  ' + row.map((r) => (r.d === Infinity ? '_' : face[k] !== null && r.d > face[k] + DEEPER ? 'o' : r.d < OUT - 0.1 ? 'p' : '#')).join('')));
    }
    if (face.some((f) => f === null)) continue; // no wall along this edge (a part of the outline the model leaves open)
    // Open at the two upper heights; a window has wall under its sill, so an opening must be open low down too, over
    // LOW_OPEN m of it at least (a door's frame and step narrow it there).
    const past = (k, j) => hits[k][j].d > face[k] + DEEPER;
    const open = hits[0].map((_, j) => past(1, j) && past(2, j));
    for (let j = 0; j < open.length; ) {
      if (!open[j]) {
        j++;
        continue;
      }
      let e = j;
      while (e + 1 < open.length && open[e + 1]) e++;
      const s0 = hits[0][j].s - SAMPLE / 2;
      const s1 = hits[0][e].s + SAMPLE / 2;
      const w = s1 - s0;
      let low = 0;
      for (let q = j; q <= e; q++) if (past(0, q)) low += SAMPLE;
      const kind = low < LOW_OPEN ? null : w >= DOOR[0] && w <= DOOR[1] ? 'd' : w >= GARAGE[0] && w <= GARAGE[1] ? 'g' : null;
      if (kind) out.push([r2(a[0] + u[0] * s0), r2(a[1] + u[1] * s0), r2(a[0] + u[0] * s1), r2(a[1] + u[1] * s1), +n[0].toFixed(3), +n[1].toFixed(3), kind]);
      j = e + 1;
    }
  }
  return out;
}

const names = fs.readdirSync(MODELS).filter((f) => /^(vh_.*|kapellenhoek|molenhoek(_end\d)?)\.glb$/.test(f)).map((f) => f.slice(0, -4)).sort();
const old = fs.existsSync(OUT_FILE) ? JSON.parse(fs.readFileSync(OUT_FILE, 'utf8')) : { models: {} };
const models = only ? { ...old.models } : {};
let doors = 0;
let garages = 0;
for (const name of names) {
  if (only && !only.includes(name)) continue;
  const { extras, tris } = load(name);
  const cells = grid(tris);
  // A street model's houses each by their outline; a house model's by the outlines it replaces.
  const rings = extras.outlines ?? extras.replaces ?? [];
  const houses = rings.map((ring) => doorsOf(ring, extras.origin, tris, cells));
  models[name] = houses;
  const flat = houses.flat();
  doors += flat.filter((d) => d[6] === 'd').length;
  garages += flat.filter((d) => d[6] === 'g').length;
  console.log(name.padEnd(18), `${rings.length} outlines, ${houses.filter((h) => h.length).length} with doors:`, houses.map((h) => h.map((d) => d[6]).join('')).join(' '));
}
const out = {
  _source: 'tools/model_doors.mjs: the door and garage door spans read from our models\' geometry (web/public/models), per model and per house outline (`outlines` or `replaces`, in their order): ax, az, bx, bz, outward nx, nz, kind',
  models: Object.fromEntries(Object.keys(models).sort().map((k) => [k, models[k]])),
};
fs.writeFileSync(OUT_FILE, JSON.stringify(out) + '\n');
console.log(`wrote ${path.relative(ROOT, OUT_FILE)}: ${doors} doors, ${garages} garage doors`);
