// A home's inside as a carpenter would look it over: does anything hold what is in it, does it go through a wall or through
// something else, is a door's way free from shut to open, is there a slit round a shut door, do two faces flicker in one
// another. It only prints; nothing of a home is written down here (a home's own files are private: they stay where they are).
//
//   ADMIN_PASSWORD=... node tools/dev/homecheck.mjs --url http://localhost:<port>/ --home <id> --scene <file>
//   node tools/dev/homecheck.mjs --scene <file> --rooms <rooms.bin> [--names <rooms.json>] [--only holds,walls,hits,doors,slits,tight,flicker,sight] [--most 40]
//   node tools/dev/homecheck.mjs --scene <file> --rooms <rooms.bin> --rays "x,y,z:dx,dy,dz x,y,z:dx,dy,dz"
//
// The first line saves what the page draws in and round the home (furniture players move, the house itself, the doors), from a
// local server with a throwaway password: take it again when that changes, and keep it outside the repository. With --rooms
// (the home's packed rooms, tools/home_pack.py) it looks at once. --names: the work file of tools/home_rooms.py, for the
// pieces' names. Without --scene there are no doors to swing. --rays: what each of these rays meets, one after the other (to
// find out what one sees at a place in a picture). Not every line it prints is a fault: a socket stands in its
// wall, a cushion in its sofa. What stays the same after a change was looked at before; what is new asks for a look.
// Lengths in metres, places in the game's x, y, z.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const HERE = new URL('.', import.meta.url);
const NEAR = 0.012; // so close and it is held
const MOST = +arg('most', 40);

// ---------------------------------------------------------------- what there is: triangles of things
/** One thing: `from` shell (the walls of the lit rooms), room (what is fixed in them), piece (furniture players move), scene (the rest the page draws) or leaf (a door); `soft`: cloth, leaves, paper: nothing is inside it. */
const things = [];
const tri = { n: 0 };
/** Every corner is kept from here (metres): a home far from the map's middle keeps its millimetres */
let O = null;
const looks = []; // the ways a face can look: '#rrggbb kind'
const lookOf = new Map();
const look = (s) => {
  if (!lookOf.has(s)) {
    lookOf.set(s, looks.length);
    looks.push(s);
  }
  return lookOf.get(s);
};
const SOFT = /cloth|linen|boucle|knit|wool|rug|towel|leaves|needles|plain|lace|curtain|sheer|twig|paper|picture|leather|wax|hair|straw|wicker|shade|flame|\bfur\b/;

function thing(name, room, from) {
  things.push({ name, room, from, soft: false, first: tri.n, end: tri.n, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
  return things.length - 1;
}
let P = new Float32Array(9 << 18), W = new Int32Array(1 << 18), R = new Int32Array(1 << 18);
/** A triangle of thing `t` (the last one made) that looks like `row`; its nine numbers in the game's metres. */
function put(t, row, c) {
  const i = tri.n++;
  if (i >= W.length) {
    const grow = (a, K) => {
      const b = new K(a.length * 2);
      b.set(a);
      return b;
    };
    P = grow(P, Float32Array);
    W = grow(W, Int32Array);
    R = grow(R, Int32Array);
  }
  W[i] = t;
  R[i] = row;
  const T = things[t];
  T.end = tri.n;
  for (let k = 0; k < 9; k++) {
    const a = k % 3, v = c[k] - O[a];
    P[i * 9 + k] = v;
    if (v < T.lo[a]) T.lo[a] = v;
    if (v > T.hi[a]) T.hi[a] = v;
  }
}

/** The home's own rooms: their walls, what is fixed in them, the doors' leaves (each in its own axes). */
async function rooms(path, names) {
  const { unpack } = await import(new URL('../../web/src/world/cafeRoomsPack.ts', HERE).href);
  const all = readFileSync(path), end = all.indexOf(10), line = JSON.parse(all.subarray(0, end).toString());
  const got = unpack(new Uint8Array(gunzipSync(all.subarray(end + 1, end + 1 + line.parts[0][1]))), true), { head } = got;
  const [ox, oy, oz] = [head.origin[0], head.ground, head.origin[1]];
  const kind = (row) => `${head.palette[row][0]} ${head.kinds[head.palette[row][1]]}`;
  const named = names && JSON.parse(readFileSync(names, 'utf8'));
  const label = (i) => named ? named.pieces[named.places[i].piece].name.slice(0, 60) : `piece ${head.places[i][0]}`;
  O ??= [Math.round(ox + head.corner[0]), Math.round(oy), Math.round(oz + head.corner[1])];
  // The rooms' faces look into the air: together they say what is wall.
  const shell = thing('wall', -1, 'shell');
  head.shell.forEach((s, r) => {
    for (let i = 0; i < s.i.length; i += 3) put(shell, look(`${kind(s.m[s.i[i]])} wall ${r}`), [0, 1, 2].flatMap((k) => [s.p[s.i[i + k] * 3] + ox, s.p[s.i[i + k] * 3 + 1] + oy, s.p[s.i[i + k] * 3 + 2] + oz]));
  });
  const next = head.rooms.map(() => ({ big: 0, small: 0, cut: 0, glass: 0, net: 0 }));
  const leaves = got.leaves.map((l) => ({ door: l.door, panel: l.panel, position: l.bunch.position, index: l.bunch.index, row: (i) => kind(l.bunch.more[i * 4 + 2]) }));
  head.places.forEach(([piece, room, , , , , season, door], i) => {
    if ((season !== 0 && season !== 1) || door) return; // as at Christmas: then the most is there
    let t = -1, soft = 0;
    for (const [k] of head.pieces[piece][3]) {
      const what = k === 1 ? 'cut' : k === 2 ? 'glass' : k === 3 ? 'net' : head.pieces[piece][4] ? 'big' : 'small';
      const b = got.rooms[room][what], cell = next[room][what]++, g = b.position;
      if (t < 0) t = thing(label(i), room, 'room');
      for (let q = b.cells.starts[cell]; q < b.cells.starts[cell + 1]; q += 3) {
        const row = kind(b.more[b.index[q] * 4 + 2]);
        soft += SOFT.test(row) ? 1 : -1;
        put(t, look(row), [0, 1, 2].flatMap((c) => [g[b.index[q + c] * 3] + ox, g[b.index[q + c] * 3 + 1] + oy, g[b.index[q + c] * 3 + 2] + oz]));
      }
    }
    if (t >= 0) things[t].soft = soft > 0;
  });
  // Every way out: two ends (x, z), its foot and its head.
  const flat = (u, d) => [ox + head.corner[0] + u * head.u[0] + d * head.d[0], oz + head.corner[1] + u * head.u[1] + d * head.d[1]];
  const out = head.through.filter((t) => t[0] < 0 || t[1] < 0).map((t) => ({ door: t[8], clear: t[9] === 1, a: flat(t[2], t[3]), b: flat(t[4], t[5]), y0: t[6] + oy, y1: t[7] + oy }));
  return { leaves, windows: out.filter((t) => !t.door), panes: out.filter((t) => t.door && t.clear), head };
}

// ---------------------------------------------------------------- finding what is near
/** A tree of boxes over some triangles. */
class Tree {
  constructor(list) {
    this.list = list;
    const n = list.length, mid = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { const o = list[i] * 9 + a; mid[i * 3 + a] = (P[o] + P[o + 3] + P[o + 6]) / 3; }
    this.box = [];
    this.node = []; // first, count (a leaf) | left child, 0
    const order = new Int32Array(n).map((_, i) => i);
    const build = (from, to) => {
      const me = this.node.length / 2;
      this.node.push(0, 0);
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], m = b.slice();
      for (let i = from; i < to; i++) {
        const o = list[order[i]] * 9;
        for (let k = 0; k < 9; k++) { const v = P[o + k], a = k % 3; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; }
        for (let a = 0; a < 3; a++) { const v = mid[order[i] * 3 + a]; if (v < m[a]) m[a] = v; if (v > m[a + 3]) m[a + 3] = v; }
      }
      this.box.push(...b);
      const axis = [0, 1, 2].reduce((p, a) => (m[a + 3] - m[a] > m[p + 3] - m[p] ? a : p), 0);
      if (to - from <= 6 || m[axis + 3] - m[axis] < 1e-6) { this.node[me * 2] = from; this.node[me * 2 + 1] = to - from; return me; }
      const cut = (m[axis] + m[axis + 3]) / 2;
      let i = from, j = to - 1;
      while (i <= j) { if (mid[order[i] * 3 + axis] < cut) i++; else { const q = order[i]; order[i] = order[j]; order[j--] = q; } }
      if (i === from || i === to) i = (from + to) >> 1;
      build(from, i); // always the next node
      this.node[me * 2] = build(i, to);
      return me;
    };
    if (n) build(0, n);
    this.order = Int32Array.from(order, (i) => list[i]);
    this.box = Float32Array.from(this.box);
    this.node = Int32Array.from(this.node);
  }

  /** Every triangle whose leaf's box touches this one; `each` may return true to stop. */
  touch(x0, y0, z0, x1, y1, z1, each) {
    if (!this.node.length) return;
    const stack = [0];
    while (stack.length) {
      const i = stack.pop(), b = i * 6;
      if (this.box[b] > x1 || this.box[b + 3] < x0 || this.box[b + 1] > y1 || this.box[b + 4] < y0 || this.box[b + 2] > z1 || this.box[b + 5] < z0) continue;
      const n = this.node[i * 2 + 1], at = this.node[i * 2];
      if (n) { for (let k = at; k < at + n; k++) if (each(this.order[k])) return; }
      else stack.push(i + 1, at);
    }
  }

  /** The nearest triangle a ray meets before `far`: how far, which, and whether from behind. `not`: things it passes. */
  ray(o, d, far, not = null) {
    let best = far, hit = -1, back = false;
    const inv = d.map((v) => 1 / (Math.abs(v) < 1e-12 ? 1e-12 : v));
    const stack = this.node.length ? [0] : [];
    while (stack.length) {
      const i = stack.pop(), b = i * 6;
      let t0 = 0, t1 = best;
      for (let a = 0; a < 3; a++) {
        const p = (this.box[b + a] - o[a]) * inv[a], q = (this.box[b + a + 3] - o[a]) * inv[a];
        t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
      }
      if (t0 > t1 + 1e-6) continue;
      const n = this.node[i * 2 + 1], at = this.node[i * 2];
      if (!n) { stack.push(i + 1, at); continue; }
      for (let k = at; k < at + n; k++) {
        const f = this.order[k], q = f * 9;
        if (not && not(f)) continue;
        const e1x = P[q + 3] - P[q], e1y = P[q + 4] - P[q + 1], e1z = P[q + 5] - P[q + 2], e2x = P[q + 6] - P[q], e2y = P[q + 7] - P[q + 1], e2z = P[q + 8] - P[q + 2];
        const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-14) continue;
        const sx = o[0] - P[q], sy = o[1] - P[q + 1], sz = o[2] - P[q + 2], u = (sx * px + sy * py + sz * pz) / det;
        if (u < -1e-7 || u > 1 + 1e-7) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
        if (v < -1e-7 || u + v > 1 + 1e-7) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (t > 1e-7 && t < best) { best = t; hit = f; back = det < 0; }
      }
    }
    return hit < 0 ? null : { far: best, tri: hit, back };
  }

  /** How far the nearest triangle lies from a point, no further than `most`. */
  near(x, y, z, most, not = null) {
    let best = most, which = -1;
    this.touch(x - most, y - most, z - most, x + most, y + most, z + most, (f) => {
      if (not && not(f)) return false;
      const d = apart(x, y, z, f);
      if (d < best) { best = d; which = f; }
      return false;
    });
    return { far: best, tri: which };
  }
}

/** From a point to a triangle. */
function apart(x, y, z, f) {
  const q = f * 9, ax = P[q], ay = P[q + 1], az = P[q + 2];
  const abx = P[q + 3] - ax, aby = P[q + 4] - ay, abz = P[q + 5] - az, acx = P[q + 6] - ax, acy = P[q + 7] - ay, acz = P[q + 8] - az;
  const apx = x - ax, apy = y - ay, apz = z - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const to = (u, v) => Math.hypot(apx - abx * u - acx * v, apy - aby * u - acy * v, apz - abz * u - acz * v);
  if (d1 <= 0 && d2 <= 0) return to(0, 0);
  const bb = abx * abx + aby * aby + abz * abz, cc = acx * acx + acy * acy + acz * acz, bc = abx * acx + aby * acy + abz * acz;
  const d3 = d1 - bb, d4 = d2 - bc;
  if (d3 >= 0 && d4 <= d3) return to(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return to(d1 / (d1 - d3 || 1e-20), 0);
  const d5 = d1 - bc, d6 = d2 - cc;
  if (d6 >= 0 && d5 <= d6) return to(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return to(0, d2 / (d2 - d6 || 1e-20));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1e-20); return to(1 - w, w); }
  const den = 1 / (va + vb + vc || 1e-20);
  return to(vb * den, vc * den);
}

/** Points all over some triangles, no two of one part (`of`) in one cube of `step`. */
function points(first, end, step, of = () => 0, only = null) {
  const seen = new Set(), out = [];
  const add = (x, y, z, f) => {
    const k = `${Math.round(x / step)},${Math.round(y / step)},${Math.round(z / step)},${of(f)}`;
    if (!seen.has(k)) { seen.add(k); out.push([x, y, z, f]); }
  };
  for (let f = first; f < end; f++) {
    if (only && !only(f)) continue;
    const q = f * 9, long = Math.max(Math.hypot(P[q] - P[q + 3], P[q + 1] - P[q + 4], P[q + 2] - P[q + 5]), Math.hypot(P[q] - P[q + 6], P[q + 1] - P[q + 7], P[q + 2] - P[q + 8]), Math.hypot(P[q + 3] - P[q + 6], P[q + 4] - P[q + 7], P[q + 5] - P[q + 8]));
    const n = Math.min(60, Math.max(1, Math.ceil(long / step)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, v = j / n, w = 1 - u - v;
      add(P[q] * w + P[q + 3] * u + P[q + 6] * v, P[q + 1] * w + P[q + 4] * u + P[q + 7] * v, P[q + 2] * w + P[q + 5] * u + P[q + 8] * v, f);
    }
  }
  return out;
}

const range = (a, b) => Int32Array.from({ length: b - a }, (_, i) => a + i);
const at = (p) => p.slice(0, 3).map((v, a) => (v + O[a]).toFixed(2)).join(', ');
const mm = (v) => `${(v * 1000).toFixed(v < 0.01 ? 1 : 0)} mm`;
/** What a home answers for: what is fixed in it, its furniture, and what else the page draws within its walls (a lamp's mark is no thing, nor a string of lights along the eaves). */
let within = null; // the home's box, from O
const ours = (T) => T.from === 'leaf' || ((T.from === 'room' || T.from === 'piece') && T.hi.some((v, a) => v - T.lo[a] > 0.004)) || (T.from === 'scene' && !!within && !/^(crowd|villager|player|avatar|ped|christmas)/.test(T.name)
  && T.lo[0] > within[0] && T.hi[0] < within[2] && T.lo[2] > within[1] && T.hi[2] < within[3] && T.lo[1] > within[4] - 0.3 && T.hi[1] < within[5]);
const called = (t) => `${things[t].name}${things[t].room >= 0 ? ` [${things[t].room}]` : ''}`;
const box = (lo, hi) => `${at(lo)} to ${at(hi)}`;

/** The way a triangle looks. */
const normal = (f) => {
  const o = f * 9, a = [P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]], b = [P[o + 6] - P[o], P[o + 7] - P[o + 1], P[o + 8] - P[o + 2]];
  const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n) || 1;
  return n.map((v) => v / l);
};

/** Whether a point lies in something closed: most of the ways out meet its faces from behind first. */
const WAYS = [[1, 0.013, 0.021], [-1, 0.017, -0.011], [0.019, 1, 0.012], [-0.012, -1, 0.023], [0.014, 0.022, 1], [0.021, -0.016, -1], [0.61, 0.52, 0.6], [-0.63, 0.5, -0.59]].map((d) => { const l = Math.hypot(...d); return d.map((v) => v / l); });
function inside(tree, p, far = 60) {
  let back = 0, front = 0;
  for (const d of WAYS) {
    const h = tree.ray(p, d, far);
    if (h) h.back ? back++ : front++;
  }
  return back >= 5 && front <= 1;
}

// ---------------------------------------------------------------- does it hang in the air?
function holds(all) {
  console.log('\n== what nothing holds ==');
  // The parts of every thing: triangles that share corners.
  const part = new Int32Array(tri.n), up = [];
  const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const join = (a, b) => { a = root(a); b = root(b); if (a !== b) up[Math.max(a, b)] = Math.min(a, b); return a !== b; };
  const parts = [], firm = [], big = 6;
  things.forEach((T, t) => {
    const at_ = new Map(), mine = [];
    const f0 = T.first, base = up.length;
    if (T.from === 'shell' || T.from === 'leaf') { // the walls, and the doors on their hinges
      up.push(base);
      for (let f = f0; f < T.end; f++) part[f] = base;
      parts.push(t);
      firm.push(base);
      return;
    }
    for (let f = f0; f < T.end; f++) {
      const ids = [0, 3, 6].map((k) => {
        const o = f * 9 + k, key = `${Math.round(P[o] * 5000)},${Math.round(P[o + 1] * 5000)},${Math.round(P[o + 2] * 5000)}`;
        if (!at_.has(key)) { at_.set(key, mine.length); mine.push(mine.length); }
        return at_.get(key);
      });
      const r = (i) => { while (mine[i] !== i) i = mine[i] = mine[mine[i]]; return i; };
      const [a, b, c] = ids.map(r);
      mine[b] = a; mine[c] = a;
      part[f] = ids[0];
    }
    const num = new Map();
    for (let f = f0; f < T.end; f++) {
      let i = part[f]; while (mine[i] !== i) i = mine[i];
      if (!num.has(i)) { num.set(i, up.length); up.push(up.length); parts.push(t); }
      part[f] = num.get(i);
    }
  });
  // The ground, a road, a whole wall outside: what is that large holds itself.
  const size = new Map();
  for (let f = 0; f < tri.n; f++) {
    if (things[W[f]].from !== 'scene') continue;
    let b = size.get(part[f]);
    if (!b) size.set(part[f], (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]));
    for (let k = 0; k < 9; k++) {
      b[k % 3] = Math.min(b[k % 3], P[f * 9 + k]);
      b[(k % 3) + 3] = Math.max(b[(k % 3) + 3], P[f * 9 + k]);
    }
  }
  for (const [p, b] of size) if (Math.hypot(b[3] - b[0], b[5] - b[2]) > big) firm.push(p);
  for (const p of firm) join(p, firm[0]);
  const ROOT = firm[0] ?? 0;
  // Two parts of one thing that lie in one another or touch hold each other as two things do.
  const meet = (step, loose_) => things.forEach((T) => {
    if (T.from === 'shell') return;
    const wide = Math.max(...T.hi.map((v, a) => v - T.lo[a]));
    for (const [x, y, z, f] of points(T.first, T.end, step ?? (wide > 3 ? 0.06 : wide > 0.8 ? 0.03 : wide > 0.2 ? 0.015 : 0.006), (q) => part[q], loose_)) {
      all.touch(x - NEAR, y - NEAR, z - NEAR, x + NEAR, y + NEAR, z + NEAR, (g) => {
        if (part[g] === part[f]) return false;
        if (root(part[g]) !== root(part[f]) && apart(x, y, z, g) <= NEAR) join(part[g], part[f]);
        return false;
      });
    }
  });
  meet();
  meet(0.006, (f) => ours(things[W[f]]) && root(part[f]) !== root(ROOT)); // what still hangs loose, once more and closer
  const loose = new Map();
  for (let f = 0; f < tri.n; f++) {
    const r = root(part[f]);
    if (r === root(ROOT) || !ours(things[W[f]])) continue;
    let l = loose.get(r);
    if (!l) loose.set(r, (l = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], n: 0, of: new Map(), tris: [] }));
    l.n++; l.tris.push(f);
    l.of.set(W[f], (l.of.get(W[f]) ?? 0) + 1);
    for (let k = 0; k < 9; k++) { const v = P[f * 9 + k], a = k % 3; if (v < l.lo[a]) l.lo[a] = v; if (v > l.hi[a]) l.hi[a] = v; }
  }
  const list = [...loose.values()].map((l) => {
    let gap = 1;
    const mine = new Set(l.tris);
    for (const f of l.tris.filter((_, i) => i % Math.ceil(l.tris.length / 400) === 0)) for (let k = 0; k < 9; k += 3) gap = Math.min(gap, all.near(P[f * 9 + k], P[f * 9 + k + 1], P[f * 9 + k + 2], gap, (g) => mine.has(g)).far);
    return { ...l, gap, size: Math.hypot(...l.hi.map((v, a) => v - l.lo[a])) };
  }).sort((a, b) => b.size - a.size);
  for (const l of list.slice(0, MOST)) console.log(`  ${mm(l.gap)} from anything, ${l.size.toFixed(2)} m, ${l.n} triangles: ${[...l.of].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => called(t)).join(' + ')} | ${box(l.lo, l.hi)}`);
  console.log(`  ${list.length} in all`);
  return list.length;
}

// ---------------------------------------------------------------- does it go into a wall, or into something else?
function walls(shell) {
  console.log('\n== what goes into a wall, a floor, a ceiling ==');
  const list = [];
  things.forEach((T, t) => {
    if (T.from !== 'room' && T.from !== 'piece') return;
    let deep = 0, n = 0, all = 0, where = null;
    for (const p of points(T.first, T.end, 0.03)) {
      all++;
      const h = shell.near(p[0], p[1], p[2], 0.6);
      if (h.tri < 0 || h.far < 0.006 || h.far <= deep * 0.5) continue;
      if (!inside(shell, p)) continue;
      n++;
      if (h.far > deep) { deep = h.far; where = p; }
    }
    if (n) list.push({ t, deep, n, all, where });
  });
  list.sort((a, b) => b.deep - a.deep);
  for (const l of list.slice(0, MOST)) console.log(`  ${mm(l.deep)} deep, ${Math.round((100 * l.n) / l.all)}% of it: ${called(l.t)} at ${at(l.where)} | ${box(things[l.t].lo, things[l.t].hi)}`);
  console.log(`  ${list.length} in all`);
  return list.length;
}

/** What reaches through a window from the room to the open: the frames themselves lie in it, not through it. */
function windows(list) {
  console.log('\n== what goes through a window ==');
  let found = 0;
  for (const w of list) {
    const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), dx = (w.b[0] - w.a[0]) / l, dz = (w.b[1] - w.a[1]) / l;
    const side = new Map();
    for (let f = 0; f < tri.n; f++) {
      const T = things[W[f]];
      if (T.from !== 'room' && T.from !== 'piece') continue;
      for (let k = 0; k < 9; k += 3) {
        const x = P[f * 9 + k] + O[0] - w.a[0], y = P[f * 9 + k + 1] + O[1], z = P[f * 9 + k + 2] + O[2] - w.a[1], along = x * dx + z * dz, off = x * dz - z * dx;
        if (along < 0 || along > l || y < w.y0 || y > w.y1 || Math.abs(off) > 1) continue;
        const s = side.get(W[f]) ?? side.set(W[f], [0, 0, [x, y, z]]).get(W[f]);
        s[0] = Math.min(s[0], off);
        s[1] = Math.max(s[1], off);
      }
    }
    for (const [t, s] of side) if (s[0] < -0.12 && s[1] > 0.12) {
      found++;
      console.log(`  ${called(t)}: ${mm(-s[0])} to one side, ${mm(s[1])} to the other, by ${w.a.map((v) => v.toFixed(2)).join(', ')}`);
    }
  }
  console.log(`  ${found} in all`);
  return found;
}

/** One piece, cut where two rooms meet (a window's frame that runs on): its halves lie in one another there. */
const kin = (T, U) => T.room !== U.room && !!/^\w+:/.exec(T.name) && /^\w+:/.exec(T.name)[0] === /^\w+:/.exec(U.name)?.[0];

function hits() {
  console.log('\n== what stands in something else ==');
  const pairs = new Map(), trees = new Map();
  const treeOf = (t) => { if (!trees.has(t)) trees.set(t, new Tree(range(things[t].first, things[t].end))); return trees.get(t); };
  const has = (T) => T.from === 'room' || T.from === 'piece' || T.from === 'leaf';
  things.forEach((T, t) => {
    if (!has(T)) return;
    for (const p of points(T.first, T.end, 0.02)) {
      const near = new Set();
      // In what could this point be: things with a face straight along one of the ways.
      for (let u = 0; u < things.length; u++) {
        const U = things[u];
        if (u === t || !has(U) || U.soft || kin(T, U) || p[0] < U.lo[0] || p[0] > U.hi[0] || p[1] < U.lo[1] || p[1] > U.hi[1] || p[2] < U.lo[2] || p[2] > U.hi[2]) continue;
        near.add(u);
      }
      for (const u of near) {
        // The foot of a door brushes over a mat or a doorstep.
        if ([T, things[u]].some((q) => q.from === 'leaf' && p[1] < q.lo[1] + 0.012)) continue;
        const tree = treeOf(u), d = tree.near(p[0], p[1], p[2], 0.5);
        if (d.far < 0.005 || !inside(tree, p, 5)) continue;
        const key = `${t}/${u}`, was = pairs.get(key);
        if (!was) pairs.set(key, { t, u, deep: d.far, n: 1, where: p });
        else { was.n++; if (d.far > was.deep) { was.deep = d.far; was.where = p; } }
      }
    }
  });
  const list = [...pairs.values()].filter((l) => l.deep > (things[l.t].soft ? 0.03 : 0.007)).sort((a, b) => b.deep * Math.sqrt(b.n) - a.deep * Math.sqrt(a.n));
  for (const l of list.slice(0, MOST)) console.log(`  ${mm(l.deep)} deep in ${l.n} places: ${called(l.t)} in ${called(l.u)} at ${at(l.where)}`);
  console.log(`  ${list.length} in all`);
  return list.length;
}

/** What cuts through a board, which has nothing inside to be deep in: its edges go in at one face and out at the one behind it. */
function through() {
  console.log('\n== what goes through a board of something else ==');
  const has = (T) => T.from === 'room' || T.from === 'piece', list = [], trees = new Map();
  const treeOf = (t) => { if (!trees.has(t)) trees.set(t, new Tree(range(things[t].first, things[t].end))); return trees.get(t); };
  things.forEach((T, t) => {
    if (!has(T)) return;
    things.forEach((U, u) => {
      if (u === t || !has(U) || U.soft || kin(T, U) || [0, 1, 2].some((a) => T.lo[a] > U.hi[a] || T.hi[a] < U.lo[a])) return;
      const cut = [];
      for (let f = T.first; f < T.end; f++) for (let e = 0; e < 3; e++) {
        const p = f * 9 + e * 3, q = f * 9 + ((e + 1) % 3) * 3, d = [0, 1, 2].map((a) => P[q + a] - P[p + a]), len = Math.hypot(...d) - 0.003; // an end that stands on a face goes through nothing
        if (len < 0.001 || [0, 1, 2].some((a) => Math.min(P[p + a], P[q + a]) > U.hi[a] || Math.max(P[p + a], P[q + a]) < U.lo[a])) continue;
        const n = d.map((v) => v / (len + 0.003)), o = [0, 1, 2].map((a) => P[p + a] + n[a] * 0.0015), met = new Set();
        for (let k = 0; k < 8; k++) {
          const h = treeOf(u).ray(o, n, len, (g) => met.has(g));
          if (!h) break;
          met.add(h.tri);
          cut.push({ at: o.map((v, a) => v + n[a] * h.far), n: normal(h.tri) });
        }
      }
      // Only where it comes out again behind: two faces that look away from each other, no further apart than a board is thick.
      const both = cut.filter((c) => cut.some((e) => { const w = e.at.map((v, a) => v - c.at[a]), off = w[0] * c.n[0] + w[1] * c.n[1] + w[2] * c.n[2]; return c.n[0] * e.n[0] + c.n[1] * e.n[1] + c.n[2] * e.n[2] < -0.95 && off < -0.001 && off > -0.05 && Math.hypot(...w) < 0.08; }));
      if (!both.length) return;
      const wide = Math.hypot(...[0, 1, 2].map((a) => Math.max(...both.map((c) => c.at[a])) - Math.min(...both.map((c) => c.at[a]))));
      if (wide > 0.03) list.push({ t, u, wide, n: both.length, where: both[both.length >> 1].at });
    });
  });
  list.sort((a, b) => b.wide - a.wide);
  for (const l of list.slice(0, MOST)) console.log(`  over ${mm(l.wide)}: ${called(l.t)} through ${called(l.u)} at ${at(l.where)}`);
  console.log(`  ${list.length} in all`);
  return list.length;
}

/** What hangs flat on a wall with something standing right before it: a picture behind a cupboard. */
function covered(all, shell) {
  console.log('\n== what hangs behind something else ==');
  let found = 0;
  things.forEach((T, t) => {
    if (T.from !== 'room' && T.from !== 'piece') return;
    const size = T.hi.map((v, a) => v - T.lo[a]), a = size[0] < size[2] ? 0 : 2, b = 2 - a;
    if (size[a] > 0.07 || size[b] < 0.07 || size[1] < 0.07) return;
    const mid = T.lo.map((v, i) => (v + T.hi[i]) / 2), wall = [-1, 1].map((s) => shell.near(...mid.map((v, i) => (i === a ? (s < 0 ? T.lo[a] : T.hi[a]) : v)), 0.05).far);
    if (Math.min(...wall) >= 0.05) return;
    const s = wall[0] < wall[1] ? 1 : -1, way = [0, 0, 0], own = (f) => W[f] === t || SOFT.test(looks[R[f]]);
    way[a] = s;
    let hid = 0, by = -1;
    for (let i = 0; i < 25; i++) {
      const o = [0, 0, 0];
      o[a] = s > 0 ? T.hi[a] + 0.001 : T.lo[a] - 0.001;
      o[b] = T.lo[b] + size[b] * (0.1 + 0.2 * (i % 5));
      o[1] = T.lo[1] + size[1] * (0.1 + 0.2 * ((i / 5) | 0));
      const h = all.ray(o, way, 0.45, own);
      if (h) { hid++; by = W[h.tri]; }
    }
    if (hid < 8) return;
    found++;
    if (found <= MOST) console.log(`  ${called(t)}, ${hid * 4}% of it behind ${called(by)} at ${at(mid)}`);
  });
  console.log(`  ${found} in all`);
  return found;
}

// ---------------------------------------------------------------- what its rooms see of out of doors
/**
 * From a home's rooms only what shows past its windows and open doors is drawn (web/src/world/hidden.ts), by the openings its
 * file names, and of its rooms only those it sees through them (cafeRoomsSight.ts). Here an eye all over its rooms, and round
 * the home, looks every way through the drawn walls themselves: whatever gets out has to be past one of those openings, and
 * what it meets indoors has to be in a room that is drawn. Doors shut, and open.
 */
async function sight(all, shell, head, doors) {
  console.log('\n== seen out of doors where nothing is said to be ==');
  const { roomsSeen, wider } = await import(new URL('../../web/src/world/cafeRoomsSight.ts', HERE).href), { Horizon } = await import(new URL('../../web/src/world/behindWalls.ts', HERE).href);
  const { u: U, d: D, corner } = head, [ox, oy, oz] = [head.origin[0] + corner[0] - O[0], head.ground - O[1], head.origin[1] + corner[1] - O[2]];
  const flat = (u, d) => [ox + u * U[0] + d * D[0], oz + u * U[1] + d * D[1]], glass = looks.map((l) => / glass/.test(l)), leaf = things.map((T) => T.from === 'leaf');
  const rings = head.areas.flat(), us = rings.flatMap((r) => r.filter((_, i) => !(i & 1))), ds = rings.flatMap((r) => r.filter((_, i) => i & 1));
  const [u0, u1, d0, d1] = [Math.min(...us), Math.max(...us), Math.min(...ds), Math.max(...ds)], round = (more) => [[u0 - more, d0 - more], [u1 + more, d0 - more], [u1 + more, d1 + more], [u0 - more, d1 + more]].flatMap(([u, d]) => flat(u, d));
  const corners = round(0), beyond = round(0.45); // out of its walls
  const middles = head.seen.map((s) => [s[0], s[2]]), openings = wider(head.through, true), mirrored = U[0] * D[1] - U[1] * D[0] < 0, horizon = new Horizon();
  const clear = (g, u, d) => { let [hit, far] = [false, Infinity]; for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) { const [ax, ay, bx, by] = [g[j], g[j + 1], g[i], g[i + 1]]; if (by > d !== ay > d && u < ((ax - bx) * (d - by)) / (ay - by) + bx) hit = !hit; const t = Math.max(0, Math.min(1, ((u - ax) * (bx - ax) + (d - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1))); far = Math.min(far, Math.hypot(u - ax - t * (bx - ax), d - ay - t * (by - ay))); } return hit ? far : 0; };
  const by = new Map(), left = new Map(), STEP = +arg('step', 0.6), RISES = [-0.5, -0.25, -0.1, -0.02, 0.05, 0.15, 0.3, 0.6];
  // Satin glass shows nothing: what lies in such an opening is as good as a wall.
  const satin = new Uint8Array(tri.n), misty = head.through.filter((o) => o[10]).map((o) => [...flat(o[2], o[3]), ...flat(o[4], o[5]), o[6] + oy, o[7] + oy]);
  if (misty.length) for (let f = 0; f < tri.n; f++) {
    if (!glass[R[f]]) continue;
    const [x, y, z] = [0, 1, 2].map((a) => (P[f * 9 + a] + P[f * 9 + 3 + a] + P[f * 9 + 6 + a]) / 3);
    if (misty.some(([ax, az, bx, bz, y0, y1]) => { const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2))); return y > y0 - 0.1 && y < y1 + 0.1 && Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)) < 0.4; })) satin[f] = 1;
  }
  // A door's own pane isn't among what was read: where it hangs, shut.
  const sheets = doors.filter((d) => head.through.some((o) => o[10] && o[8] === d.id)).flatMap((d) => d.panels.map((p) => ({ ...leafAt(p, 0), y0: d.y0, y1: d.y1 })));
  const pane = (eye, way, far = Infinity) => sheets.some(({ o, d, n, w, y0, y1 }) => {
    const t = ((o[0] - eye[0]) * n[0] + (o[1] - eye[2]) * n[1]) / (way[0] * n[0] + way[2] * n[1]), [x, y, z] = way.map((v, i) => eye[i] + v * t);
    const s = (x - o[0]) * d[0] + (z - o[1]) * d[1];
    return t > 0 && t < far && s >= 0 && s <= w && y >= y0 && y <= y1;
  });
  const roomOf = looks.map((l) => +(/ wall (\d+)$/.exec(l)?.[1] ?? -1));
  let [met, unseen] = [0, 0];
  /** A line as --rays takes it: to a tenth of a millimetre, or it misses the slit it went through. */
  const line = (eye, way) => `${eye.map((v, i) => (v + O[i]).toFixed(4)).join(',')}:${way.map((v) => v.toFixed(6)).join(',')}`;
  /** Whether an eye can be there: not in a wall, nor shut in behind one (under a stair): what it sees first of the walls looks at it. */
  const free = (p) => WAYS.every((d) => !shell.ray(p, d, 40)?.back);
  /** Every room an eye there meets a wall or a thing of is one that is drawn for it. */
  const indoors = (room, u, d, y, open) => {
    const [x, z] = flat(u, d), eye = [x, y + oy, z], seen = new Set(roomsSeen(head.through, middles, room, u, d, () => open, y));
    for (let k = 0; k < 720; k++) for (const rise of RISES) {
      const a = (k * Math.PI) / 360 + 0.0013, l = Math.hypot(1, rise), way = [Math.cos(a) / l, rise / l, Math.sin(a) / l];
      const h = all.ray(eye, way, 40, (f) => (glass[R[f]] && !satin[f]) || (open && leaf[W[f]]));
      if (!h || h.back) continue;
      const r = things[W[h.tri]].from === 'shell' ? roomOf[R[h.tri]] : things[W[h.tri]].from === 'room' ? things[W[h.tri]].room : -1;
      if (r < 0) continue;
      met++;
      if (seen.has(r)) continue;
      // Something that is drawn right behind it closes the slit: a door's lining is in both rooms, a hair apart.
      const next = all.ray(eye.map((v, i) => v + way[i] * (h.far + 1e-4)), way, 0.012, (f) => {
        const T = things[W[f]], of = T.from === 'shell' ? roomOf[R[f]] : T.from === 'room' ? T.room : -1;
        return (of >= 0 && !seen.has(of)) || (glass[R[f]] && !satin[f]) || (open && leaf[W[f]]);
      });
      if (next || (!open && pane(eye, way, h.far))) continue;
      unseen++;
      const key = `${room} ${r}`, was = left.get(key) ?? left.set(key, { n: 0, open: 0, eyes: new Set(), at: '' }).get(key);
      was.n++;
      if (open) was.open++;
      was.eyes.add(`${u.toFixed(1)} ${d.toFixed(1)}`);
      was.at ||= line(eye, way);
    }
  };
  let [eyes, rays, out, lost] = [0, 0, 0, 0];
  for (const open of [false, true]) head.areas.forEach((area, room) => {
    for (const g of area) for (let u = Math.min(...g.filter((_, i) => !(i & 1))) + 0.15; u < Math.max(...g.filter((_, i) => !(i & 1))); u += STEP) for (let d = Math.min(...g.filter((_, i) => i & 1)) + 0.15; d < Math.max(...g.filter((_, i) => i & 1)); d += STEP) {
      if (clear(g, u, d) < 0.12) continue;
      for (const up of [1.05, 1.62, 2.15]) {
        const y = head.floors[room] + up, [x, z] = flat(u, d), eye = [x, y + oy, z], ways = [];
        if (y > head.seen[room][7] - 0.1 || !free(eye)) continue;
        indoors(room, u, d, y, open);
        let whole = false;
        roomsSeen(openings, middles, room, u, d, () => open, y, (start, wide, low) => {
          whole ||= wide > 6.2;
          const way = (a) => [Math.cos(a) * U[0] + Math.sin(a) * D[0], Math.cos(a) * U[1] + Math.sin(a) * D[1]];
          ways.push(mirrored ? [...way(start + wide), ...way(start), low] : [...way(start), ...way(start + wide), low]);
        });
        if (whole) continue; // right before a window: all of it is drawn
        eyes++;
        horizon.begin(x, y + oy, z);
        horizon.within({ ways, corners, doors: 0 });
        for (let k = 0; k < 720; k++) {
          const a = (k * Math.PI) / 360 + 0.0013, dir = [Math.cos(a), 0, Math.sin(a)];
          // Out of the home that way, and of its walls.
          let end = Infinity;
          for (let i = 0, j = beyond.length - 2; i < beyond.length; j = i, i += 2) { const [ax, az, ex, ez] = [beyond[j] - x, beyond[j + 1] - z, beyond[i] - beyond[j], beyond[i + 1] - beyond[j + 1]], on = (ax * ez - az * ex) / (dir[0] * ez - dir[2] * ex); if (on > 0) end = Math.min(end, on); }
          for (const rise of RISES) {
            const l = Math.hypot(1, rise), way = [dir[0] / l, rise / l, dir[2] / l], [px, pz] = [x + dir[0] * 60, z + dir[2] * 60];
            if (!horizon.hides(px - 0.01, pz - 0.01, px + 0.01, pz + 0.01, y + oy + rise * 60)) continue;
            rays++;
            if (all.ray(eye, way, end * l, (f) => (glass[R[f]] && !satin[f]) || (open && leaf[W[f]])) || (!open && pane(eye, way))) continue;
            out++;
            // Past which opening it went, and by how much beside it, under it or over it.
            const past = head.through.map((o) => {
              if (o[0] >= 0 && o[1] >= 0) return null;
              const [ax, ay, ex, ey] = [o[2] - u, o[3] - d, o[4] - o[2], o[5] - o[3]], [wu, wd] = [dir[0] * U[0] + dir[2] * U[1], dir[0] * D[0] + dir[2] * D[1]], det = wu * ey - wd * ex, len = Math.hypot(ex, ey);
              if (Math.abs(det) < 1e-9) return null;
              const far = (ax * ey - ay * ex) / det, along = ((ax * wd - ay * wu) / det) * len, h = y + rise * far;
              return far > 0 ? { o, beside: Math.max(-along, along - len, 0), under: Math.max(o[6] - h, 0), over: Math.max(h - o[7], 0) } : null;
            }).filter(Boolean).sort((p, q) => p.beside + p.under + p.over - q.beside - q.under - q.over)[0];
            if (!past) { lost++; continue; }
            const key = head.through.indexOf(past.o), was = by.get(key) ?? by.set(key, { n: 0, beside: 0, under: 0, over: 0, at: null, most: -1, open: 0, rooms: new Set() }).get(key);
            was.n++;
            was.rooms.add(room);
            if (open) was.open++;
            was.beside = Math.max(was.beside, past.beside); was.under = Math.max(was.under, past.under); was.over = Math.max(was.over, past.over);
            const most = past.beside + past.under + past.over;
            if (most > was.most) { was.most = most; was.at = line(eye, way); }
          }
        }
      }
    }
  });
  for (const [k, v] of [...by].sort((p, q) => q[1].n - p[1].n)) {
    const o = head.through[k];
    console.log(`  past opening ${k} (rooms ${o[0]} and ${o[1]}${o[8] ? `, ${o[8]}` : ''}): ${v.n} lines from room ${[...v.rooms].join(', ')} (${v.open} with the doors open), up to ${mm(v.beside)} beside it, ${mm(v.under)} under it, ${mm(v.over)} over it; one is ${v.at}`);
  }
  console.log(`  ${by.size} openings in all: ${out} of ${rays} lines, from ${eyes} places${lost ? `, ${lost} past none` : ''}`);
  console.log('\n== rooms seen that are not drawn ==');
  // From out of doors too, round it at three distances, on foot and higher up.
  for (const open of [false, true]) for (const [far, ups] of [[1.2, [1.62, 2.4]], [4, [1.62, 3, 6]], [12, [1.62, 5, 9]]]) for (let k = 0; k < 48; k++) {
    const a = ((k + 0.37) * Math.PI) / 24, [mu, md] = [(u0 + u1) / 2, (d0 + d1) / 2], c = [Math.cos(a), Math.sin(a)], t = Math.min((u1 - u0) / 2 / Math.abs(c[0]), (d1 - d0) / 2 / Math.abs(c[1])) + far;
    for (const up of ups) indoors(-1, mu + c[0] * t, md + c[1] * t, up, open);
  }
  for (const [k, v] of [...left].sort((p, q) => q[1].n - p[1].n)) console.log(`  room ${k.split(' ')[1]} from ${k.startsWith('-1') ? 'out of doors' : `room ${k.split(' ')[0]}`}: ${v.n} lines (${v.open} with the doors open) from ${v.eyes.size} places; one is ${v.at}`);
  console.log(`  ${left.size} in all: ${unseen} of ${met} lines`);
  return by.size + left.size;
}

// ---------------------------------------------------------------- the doors
/** The leaf of a door (its panel `p`) when it is `t` open: where its hinge's end is, and its own way and side (world/doors.ts). */
function leafAt(p, t, dir = 1) {
  const w = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]), way = [(p.b[0] - p.a[0]) / w, (p.b[1] - p.a[1]) / w], e = t * t * (3 - 2 * t), a = (p.swing ?? 0) * dir * e;
  const turn = ([x, z]) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)], d = turn(way), n = turn([-way[1], way[0]]), s = p.slide ?? [0, 0];
  return { o: [p.a[0] + n[0] * (p.offset ?? 0) + s[0] * e, p.a[1] + n[1] * (p.offset ?? 0) + s[1] * e], d, n, w };
}

/** Whether a triangle and a box about (0, 0, 0), `h` each way, have a point in common (points of the triangle in the box's axes). */
function boxTouch(v, h) {
  for (let a = 0; a < 3; a++) if (Math.min(v[a], v[3 + a], v[6 + a]) > h[a] || Math.max(v[a], v[3 + a], v[6 + a]) < -h[a]) return false;
  const e = [[v[3] - v[0], v[4] - v[1], v[5] - v[2]], [v[6] - v[3], v[7] - v[4], v[8] - v[5]], [v[0] - v[6], v[1] - v[7], v[2] - v[8]]];
  const apart_ = (x, y, z) => { const a = v[0] * x + v[1] * y + v[2] * z, b = v[3] * x + v[4] * y + v[5] * z, c = v[6] * x + v[7] * y + v[8] * z, r = h[0] * Math.abs(x) + h[1] * Math.abs(y) + h[2] * Math.abs(z); return Math.min(a, b, c) > r || Math.max(a, b, c) < -r; };
  const n = [e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]];
  if (apart_(...n)) return false;
  for (const [x, y, z] of e) if (apart_(0, -z, y) || apart_(z, 0, -x) || apart_(-y, x, 0)) return false;
  return true;
}

function ways(all, list) {
  console.log("\n== what is in a door's way ==");
  let found = 0;
  const sunk = new Set();
  for (const d of list) d.panels.forEach((p, i) => {
    if (!p.swing && !(p.slide ?? [0, 0]).some(Boolean)) return;
    const met = new Map();
    for (const dir of d.both ? [1, -1] : [1]) for (let s = 0; s <= 40; s++) {
      const L = leafAt(p, s / 40, dir), y0 = d.y0 + 0.012, y1 = d.y1 - 0.03, w = L.w;
      // The leaf, a little less than it is; and its handles, at both sides.
      const boxes = [[0.012, w - 0.012, y0, y1, -(p.thickness / 2 - 0.004), p.thickness / 2 - 0.004]];
      if (p.swing && p.handle !== false) boxes.push([w - 0.17, w - 0.04, d.y0 + 0.96, d.y0 + 1.08, -p.thickness / 2 - 0.05, p.thickness / 2 + 0.05]);
      boxes.forEach(([x0, x1, b0, b1, z0, z1], part) => {
        const c = [(x0 + x1) / 2, (b0 + b1) / 2, (z0 + z1) / 2], h = [(x1 - x0) / 2, (b1 - b0) / 2, (z1 - z0) / 2];
        const mid = [L.o[0] + L.d[0] * c[0] + L.n[0] * c[2], c[1], L.o[1] + L.d[1] * c[0] + L.n[1] * c[2]];
        const rx = Math.abs(L.d[0]) * h[0] + Math.abs(L.n[0]) * h[2], rz = Math.abs(L.d[1]) * h[0] + Math.abs(L.n[1]) * h[2];
        all.touch(mid[0] - rx, mid[1] - h[1], mid[2] - rz, mid[0] + rx, mid[1] + h[1], mid[2] + rz, (f) => {
          const T = things[W[f]];
          if (T.door === d.id) return false;
          const v = [];
          for (let k = 0; k < 9; k += 3) { const x = P[f * 9 + k] - mid[0], y = P[f * 9 + k + 1] - mid[1], z = P[f * 9 + k + 2] - mid[2]; v.push(x * L.d[0] + z * L.d[1], y, x * L.n[0] + z * L.n[1]); }
          if (!boxTouch(v, h)) return false;
          // A leaf that turns about the middle of its end sinks into the wall beside it there: nobody sees that.
          if (!part && p.swing && T.from !== 'piece') {
            const cut = 0.045 + p.thickness, w2 = v.map((q, k) => (k % 3 ? q : q - cut / 2)), h2 = [h[0] - cut / 2, h[1], h[2]];
            if (!boxTouch(w2, h2)) { sunk.add(`${d.id}/${i}`); return false; }
          }
          const m = met.get(W[f]) ?? met.set(W[f], { from: s, to: s, part, at: [P[f * 9], P[f * 9 + 1], P[f * 9 + 2]], n: 0 }).get(W[f]);
          m.to = Math.max(m.to, s); m.from = Math.min(m.from, s); m.n++; m.part = Math.min(m.part, part);
          return false;
        });
      });
    }
    for (const [t, m] of met) {
      if (!p.swing && m.from === 0 && m.to <= 4) continue; // a sliding leaf that stands in its post's groove when shut
      found++;
      console.log(`  ${d.id}/${i} ${m.part ? 'its handle' : 'its leaf'} meets ${called(t)} from ${Math.round(m.from * 2.5)}% to ${Math.round(m.to * 2.5)}% open, near ${at(m.at)}`);
    }
  });
  console.log(`  ${found} in all${sunk.size ? `; ${sunk.size} leaves sink into the wall right beside their hinge, which nobody sees` : ''}`);
  return found;
}

function slits(all, list, shell, panes) {
  console.log('\n== light round a shut door ==');
  let found = 0;
  /** Whether a point is in a room or out of doors, not in a wall or over a ceiling: what it sees first of the walls looks at it. */
  const air = (p) => { let back = 0; for (const d of WAYS.slice(0, 6)) { const h = shell.ray(p, d, 40); if (h?.back) back++; } return back === 0; };
  for (const d of list) {
    const w0 = d.panels[0], L = leafAt(w0, 0), hits_ = [];
    // All round the doorway, from both sides, at every slant one can look from.
    const ends = d.panels.flatMap((p) => { const q = leafAt(p, 0); return [0, q.w].map((s) => (q.o[0] + q.d[0] * s - L.o[0]) * L.d[0] + (q.o[1] + q.d[1] * s - L.o[1]) * L.d[1]); });
    const x0 = Math.min(...ends), x1 = Math.max(...ends), rim = [];
    // The rest of its opening is a pane that stands still: that is shut too.
    const beside = panes.filter((q) => q.door === d.id).map((q) => {
      const [u, v] = [q.a, q.b].map(([x, z]) => [x - O[0] - L.o[0], z - O[2] - L.o[1]]).map(([x, z]) => [x * L.d[0] + z * L.d[1], x * L.n[0] + z * L.n[1]]);
      return { x0: Math.min(u[0], v[0]), x1: Math.max(u[0], v[0]), n: (u[1] + v[1]) / 2, y0: q.y0 - O[1], y1: q.y1 - O[1] };
    });
    // And so is the glass of its own leaves (two that slide past each other show their stiles alone here).
    const glazed = d.panels.filter((p) => p.glass).map((p) => { const q = leafAt(p, 0), u = (q.o[0] - L.o[0]) * L.d[0] + (q.o[1] - L.o[1]) * L.d[1], way = Math.sign(q.d[0] * L.d[0] + q.d[1] * L.d[1]) * q.w; return { x0: Math.min(u, u + way), x1: Math.max(u, u + way), n: (q.o[0] - L.o[0]) * L.n[0] + (q.o[1] - L.o[1]) * L.n[1] }; });
    const glass = (x, y, dir) => glazed.some((q) => { const u = x + (dir[0] / dir[2]) * q.n, v = y + (dir[1] / dir[2]) * q.n; return u > q.x0 + 0.02 && u < q.x1 - 0.02 && v > d.y0 + 0.04 && v < d.y1 - 0.02; });
    const pane = (x, y, dir) => glass(x, y, dir) || beside.some((q) => { const u = x + (dir[0] / dir[2]) * q.n, v = y + (dir[1] / dir[2]) * q.n; return u > q.x0 && u < q.x1 && v > q.y0 && v < q.y1 && (u < x0 - 0.02 || u > x1 + 0.02); });
    for (let y = d.y0 + 0.05; y < d.y1; y += 0.12) for (const x of [...new Set(ends)]) rim.push([x, y, 1, 0]);
    for (let x = x0 + 0.03; x < x1; x += 0.06) rim.push([x, d.y1, 0, 1]);
    for (const [x, y, ex, ey] of rim) for (let off = -0.03; off <= 0.0301; off += 0.0015) for (const side of [-0.75, -0.4, -0.15, 0, 0.15, 0.4, 0.75]) for (const rise of ey ? [-0.5, -0.15, -0.05, 0, 0.05, 0.15] : [-0.5, -0.15, 0.1]) { // over a leaf one looks through nearly level: it is as deep as the leaf is thick
      const q = [x + ex * off, y + ey * off], dir = [side, rise, 1], far = 0.45;
      const world = (u, v, n) => [L.o[0] + L.d[0] * u + L.n[0] * n, v, L.o[1] + L.d[1] * u + L.n[1] * n];
      const a = world(q[0] - (dir[0] / dir[2]) * far, q[1] - (dir[1] / dir[2]) * far, -far), b = world(q[0] + (dir[0] / dir[2]) * far, q[1] + (dir[1] / dir[2]) * far, far);
      const way = b.map((v, k) => v - a[k]), len = Math.hypot(...way);
      if (!pane(q[0], q[1], dir) && !all.ray(a, way.map((v) => v / len), len) && air(a) && air(b)) hits_.push([x, y, off, side]);
    }
    if (new Set(hits_.map((h) => h[2])).size < 2) continue; // one line exactly between two faces is no slit
    const by = new Map();
    for (const [x, y, off, side] of hits_) { const k = `${x.toFixed(2)} ${y > d.y1 - 0.02 ? 'over it' : 'beside it'}`; const v = by.get(k) ?? by.set(k, { n: 0, lo: 9, hi: -9, y0: 99, y1: -99, sides: new Set() }).get(k); v.n++; v.lo = Math.min(v.lo, off); v.hi = Math.max(v.hi, off); v.y0 = Math.min(v.y0, y); v.y1 = Math.max(v.y1, y); v.sides.add(side); }
    found++;
    console.log(`  ${d.id}: ${[...by].slice(0, 6).map(([k, v]) => `${k} (${mm(v.lo)} to ${mm(v.hi)}, ${v.y0.toFixed(2)} to ${v.y1.toFixed(2)} up, slants ${[...v.sides].join(' ')})`).join('; ')}`);
  }
  console.log(`  ${found} doors in all`);
  return found;
}

/**
 * The room behind a shut door isn't drawn (cafeRoomsSight.ts), so from either room the leaf, that room's own half of the frame
 * and the floor under it have to close by themselves: past any gap one sees out of doors, or black, in dots along the leaf.
 * From eyes all over both rooms, lines to every edge of the leaf, from a little on it to well past it.
 */
async function tight(all, list, shell, head) {
  console.log("\n== past a shut door's edges, the room behind it not drawn ==");
  const { roomsSeen } = await import(new URL('../../web/src/world/cafeRoomsSight.ts', HERE).href);
  const { u: U, d: D, corner } = head, [ox, oy, oz] = [head.origin[0] + corner[0] - O[0], head.ground - O[1], head.origin[1] + corner[1] - O[2]];
  const middles = head.seen.map((q) => [q[0], q[2]]), glass = looks.map((l) => / glass/.test(l)), roomOf = looks.map((l) => +(/ wall (\d+)$/.exec(l)?.[1] ?? -1));
  let [found, lines, past] = [0, 0, 0];
  for (const o of head.through) {
    const d = list.find((q) => q.id === o[8]);
    if (!d || o[0] < 0 || o[1] < 0 || o[9]) continue;
    const got = new Map();
    for (const p of d.panels) {
      const L = leafAt(p, 0), at_ = (u, y) => [L.o[0] + L.d[0] * u, y, L.o[1] + L.d[1] * u];
      const rim = [];
      for (let k = 0; k < 12; k++) for (let off = -0.004; off < 0.0161; off += 0.001) {
        const [y, u] = [d.y0 + ((k + 0.37) / 12) * (d.y1 - d.y0), ((k + 0.37) / 12) * L.w];
        rim.push(['hinge', at_(-off, y)], ['lock', at_(L.w + off, y)], ['top', at_(u, d.y1 + off)], ['foot', at_(u, d.y0 - off)]);
      }
      for (const room of [o[0], o[1]]) for (const g of head.areas[room]) {
        const eyes = [], us = g.filter((_, i) => !(i & 1)), ds = g.filter((_, i) => i & 1);
        for (let u = Math.min(...us) + 0.2; u < Math.max(...us); u += 0.37) for (let v = Math.min(...ds) + 0.2; v < Math.max(...ds); v += 0.37) {
          let [hit, far] = [false, Infinity];
          for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) {
            const [ax, ay, bx, by] = [g[j], g[j + 1], g[i], g[i + 1]], t = Math.max(0, Math.min(1, ((u - ax) * (bx - ax) + (v - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
            if (by > v !== ay > v && u < ((ax - bx) * (v - by)) / (ay - by) + bx) hit = !hit;
            far = Math.min(far, Math.hypot(u - ax - t * (bx - ax), v - ay - t * (by - ay)));
          }
          const [x, z] = [ox + u * U[0] + v * D[0], oz + u * U[1] + v * D[1]];
          if (!hit || far < 0.15 || Math.hypot(x - L.o[0] - (L.d[0] * L.w) / 2, z - L.o[1] - (L.d[1] * L.w) / 2) > 4.5) continue;
          for (const up of [1.05, 1.62, 2.1]) {
            const y = Math.max(head.floors[room], d.y0 - oy) + up, eye = [x, y + oy, z];
            if (y < head.seen[room][7] - 0.1 && WAYS.every((w) => !shell.ray(eye, w, 40)?.back)) eyes.push({ eye, seen: new Set(roomsSeen(head.through, middles, room, u, v, () => false, y)) });
          }
        }
        const every = Math.max(1, Math.ceil(eyes.length / 40));
        eyes.forEach(({ eye, seen }, e) => {
          if (e % every) return;
          const other = room === o[0] ? o[1] : o[0];
          if (seen.has(other)) return; // round another way it is drawn after all
          const not = (f) => { const T = things[W[f]], r = T.from === 'shell' ? roomOf[R[f]] : T.from === 'room' ? T.room : -1; return T.from === 'piece' || glass[R[f]] || (r >= 0 && !seen.has(r)); };
          for (const [edge, q] of rim) {
            const way = q.map((v, i) => v - eye[i]), len = Math.hypot(...way), dir = way.map((v) => v / len);
            lines++;
            let [from, h] = [0, null];
            for (let k = 0; k < 6; k++) {
              h = all.ray(eye.map((v, i) => v + dir[i] * from), dir, len + 0.4 - from, not);
              if (!h || !h.back || things[W[h.tri]].from !== 'shell') break;
              from += h.far + 1e-4; // a wall seen from behind isn't drawn
            }
            if (h && things[W[h.tri]].from !== 'scene') continue;
            past++;
            const key = `${edge}, from room ${room}`, m = got.get(key) ?? got.set(key, { n: 0, at: '' }).get(key);
            m.n++;
            m.at ||= `${eye.map((v, i) => (v + O[i]).toFixed(4)).join(',')}:${dir.map((v) => v.toFixed(6)).join(',')}`;
          }
        });
      }
    }
    if (!got.size) continue;
    found++;
    console.log(`  ${d.id}: ${[...got].map(([k, v]) => `${v.n} at its ${k} (${v.at})`).join('; ')}`);
  }
  console.log(`  ${found} doors in all: ${past} of ${lines} lines`);
  return found;
}

// ---------------------------------------------------------------- two faces in one another
function flicker(all) {
  console.log('\n== faces that lie in one another ==');
  // Not seen: two panes (neither hides the other), what is laid on on purpose (polygonOffset), two of one colour.
  const tone = looks.map((l) => { const [hex, ...rest] = l.split(' '), n = rest.map(Number).filter((v) => !Number.isNaN(v)), c = [1, 3, 5].map((k) => (parseInt(hex.slice(k, k + 2), 16) / 255) ** 2.2 || 0); return n.length === 3 ? c.map((v, k) => v * n[k]) : c; });
  const plain = looks.map((l) => !/ picture/.test(l)), pane = looks.map((l) => / glass/.test(l)), laid = looks.map((l) => / laid/.test(l));
  const alike = (a, b) => (pane[a] && pane[b]) || laid[a] || laid[b] || (plain[a] && plain[b] && !pane[a] && !pane[b] && tone[a].every((v, k) => Math.abs(v ** (1 / 2.2) - tone[b][k] ** (1 / 2.2)) < 0.035));
  const N = new Float32Array(tri.n * 3), size = new Float32Array(tri.n);
  for (let f = 0; f < tri.n; f++) {
    const q = f * 9, ax = P[q + 3] - P[q], ay = P[q + 4] - P[q + 1], az = P[q + 5] - P[q + 2], bx = P[q + 6] - P[q], by = P[q + 7] - P[q + 1], bz = P[q + 8] - P[q + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1e-20;
    N.set([x / l, y / l, z / l], f * 3);
    size[f] = l / 2;
  }
  const found = new Map();
  for (let f = 0; f < tri.n; f++) {
    if (size[f] < 2e-5) continue;
    const q = f * 9, n = N.subarray(f * 3, f * 3 + 3), lo = [0, 1, 2].map((a) => Math.min(P[q + a], P[q + 3 + a], P[q + 6 + a])), hi = [0, 1, 2].map((a) => Math.max(P[q + a], P[q + 3 + a], P[q + 6 + a]));
    all.touch(lo[0] - 1e-3, lo[1] - 1e-3, lo[2] - 1e-3, hi[0] + 1e-3, hi[1] + 1e-3, hi[2] + 1e-3, (g) => {
      if (g <= f || size[g] < 2e-5 || R[g] === R[f] || alike(R[f], R[g])) return false;
      const m = g * 3;
      if (n[0] * N[m] + n[1] * N[m + 1] + n[2] * N[m + 2] < 0.9995) return false;
      const o = g * 9, off = (k) => (P[o + k] - P[q]) * n[0] + (P[o + k + 1] - P[q + 1]) * n[1] + (P[o + k + 2] - P[q + 2]) * n[2];
      const far = things[W[f]].from === 'scene' && things[W[g]].from === 'scene' ? 0.0012 : 0.00015;
      if (Math.max(Math.abs(off(0)), Math.abs(off(3)), Math.abs(off(6))) > far) return false;
      const both = overlap(f, g, n);
      if (!both || both.area < 1e-4 || both.area / both.long < 0.002) return false; // a hair past an edge hides the seam there
      const key = `${W[f]}/${W[g]}/${R[f]}/${R[g]}`, was = found.get(key);
      if (was) { was.area += both.area; if (both.area > was.most) { was.most = both.area; was.at = both.at; was.n = [...n]; } }
      else found.set(key, { a: W[f], b: W[g], ra: R[f], rb: R[g], area: both.area, most: both.area, at: both.at, n: [...n] });
      return false;
    });
  }
  // Only what one can see: from there the way out is free somewhere.
  const list = [...found.values()].filter((l) => {
    if (l.area < 1e-3 && things[l.a].from === 'scene' && things[l.b].from === 'scene') return false; // a leaf on the soil
    const p = l.at.map((v, a) => v + l.n[a] * 0.0015);
    return WAYS.concat([l.n]).some((d) => { const s = d[0] * l.n[0] + d[1] * l.n[1] + d[2] * l.n[2]; if (Math.abs(s) < 0.2) return false; const h = all.ray(p, d.map((v) => v * Math.sign(s)), 0.25); return !h; });
  }).sort((a, b) => b.area - a.area);
  for (const l of list.slice(0, MOST)) console.log(`  ${(l.area * 1e4).toFixed(0)} cm2: ${called(l.a)} (${looks[l.ra]}) and ${called(l.b)} (${looks[l.rb]}) at ${at(l.at)}, looking ${l.n.map((v) => v.toFixed(1)).join(' ')}`);
  console.log(`  ${list.length} in all`);
  return list.length;
}

/** What two triangles in one plane share: its area and its middle. */
function overlap(f, g, n) {
  const a = [0, 1, 2].reduce((p, k) => (Math.abs(n[k]) > Math.abs(n[p]) ? k : p), 0), u = (a + 1) % 3, v = (a + 2) % 3;
  let poly = [0, 3, 6].map((k) => [P[f * 9 + k + u], P[f * 9 + k + v]]);
  const cut = [0, 3, 6].map((k) => [P[g * 9 + k + u], P[g * 9 + k + v]]);
  const turn = Math.sign((cut[1][0] - cut[0][0]) * (cut[2][1] - cut[0][1]) - (cut[1][1] - cut[0][1]) * (cut[2][0] - cut[0][0]));
  for (let i = 0; i < 3 && poly.length > 2; i++) {
    const [p, q] = [cut[i], cut[(i + 1) % 3]], side = (r) => turn * ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])), out = [];
    poly.forEach((r, k) => {
      const s = poly[(k + 1) % poly.length], d = side(r), e = side(s);
      if (d >= 0) out.push(r);
      if ((d > 0 && e < 0) || (d < 0 && e > 0)) { const t = d / (d - e); out.push([r[0] + (s[0] - r[0]) * t, r[1] + (s[1] - r[1]) * t]); }
    });
    poly = out;
  }
  if (poly.length < 3) return null;
  let area = 0, cu = 0, cv = 0;
  poly.forEach((r, k) => { const s = poly[(k + 1) % poly.length]; area += r[0] * s[1] - r[1] * s[0]; cu += r[0] / poly.length; cv += r[1] / poly.length; });
  const q = f * 9, mid = [0, 0, 0];
  mid[u] = cu; mid[v] = cv;
  mid[a] = P[q + a] - (n[u] * (cu - P[q + u]) + n[v] * (cv - P[q + v])) / n[a];
  const long = Math.max(...poly.flatMap((r) => poly.map((s) => Math.hypot(r[0] - s[0], r[1] - s[1]))));
  return { area: Math.abs(area) / 2 / Math.abs(n[a]), at: mid, long };
}

// ---------------------------------------------------------------- what the page draws round it
/**
 * Said in the page: every mesh in and round the home that stands still, its triangles where they are in the world; a door's leaf in
 * its own metres; the doors. What the home's packed rooms hold is left out: --rooms reads that itself, thing by thing.
 */
const grab = (home, reach) => `(() => {
  const { scene } = briel.three, lit = briel.insides.litRooms(${JSON.stringify(home)})?.drawn, V = scene.position.constructor, M = scene.matrixWorld.constructor;
  scene.updateMatrixWorld(true);
  const band = globalThis.__band; // the home's box: x0, z0, x1, z1, its lowest floor, its roof
  const [x0, z0, x1, z1, y0, y1] = [band[0] - ${reach}, band[1] - ${reach}, band[2] + ${reach}, band[3] + ${reach}, band[4] - 0.5, band[5]];
  const skip = new Set();
  if (lit) for (const o of [lit.group, lit.glassware, ...lit.leaves.map((l) => l.mesh ?? l)]) o.traverse((q) => skip.add(q));
  const near = (p) => p[0] > x0 && p[0] < x1 && p[1] > z0 && p[1] < z1;
  const doors = briel.doors.doors.filter((d) => d.spec.panels.some((p) => near(p.a))), leafOf = new Map();
  for (const d of doors) d.panels.forEach((p, i) => p.mesh.traverse((o) => leafOf.set(o, [d.spec.id, i, p.mesh])));
  const list = [], parts = [], v = new V(), q3 = [new V(), new V(), new V()];
  const looks = (o) => { const m = Array.isArray(o.material) ? o.material[0] : o.material; return (m?.color ? '#' + m.color.getHexString() : '#') + (m?.transparent ? ' glass' : '') + (m?.alphaTest > 0 ? ' leaves' : '') + (m?.map ? ' picture' : '') + (m?.polygonOffset ? ' laid' : ''); };
  const take = (o, name, matrix, from, to, leaf) => {
    const g = o.geometry, pos = g.attributes.position, ix = g.index, tint = g.attributes.color, out = [], tints = new Map();
    for (let i = from; i + 2 < to; i += 3) {
      let here = !!leaf;
      const at = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k));
      for (let k = 0; k < 3; k++) {
        const p = q3[k].fromBufferAttribute(pos, at[k]).applyMatrix4(matrix);
        if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1 && p.y > y0 && p.y < y1) here = true;
      }
      if (!here) continue;
      const c = tint ? [tint.getX(at[0]), tint.getY(at[0]), tint.getZ(at[0])].map((n) => n.toFixed(2)).join(' ') : '';
      let t = tints.get(c);
      if (!t) tints.set(c, (t = []));
      for (const p of q3) t.push(p.x, p.y, p.z);
    }
    for (const [c, t] of tints) { list.push({ name, look: (looks(o) + ' ' + c).trim(), n: t.length / 9, leaf }); parts.push(Float64Array.from(t)); }
  };
  const walk = (o, name, shown) => {
    if (skip.has(o)) return;
    const mine = o.name || name, piece = mine.startsWith('furniture:'), on = (shown && o.visible) || piece, leaf = leafOf.get(o);
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position && m?.visible !== false && (on || leaf) && !/shade|sky|cloud|rain|snow/.test(mine)) {
      const g = o.geometry, all = g.index ? g.index.count : g.attributes.position.count, from = Math.max(0, g.drawRange.start), to = Math.min(all, from + g.drawRange.count);
      if (leaf) take(o, mine, leaf[2].matrixWorld.clone().invert().multiply(o.matrixWorld), 0, all, [leaf[0], leaf[1]]);
      else if (o.isInstancedMesh) {
        for (let i = 0, a = new M(); i < o.count; i++) {
          o.getMatrixAt(i, a);
          const w = a.clone().premultiply(o.matrixWorld), e = w.elements;
          if (e[12] > x0 - 8 && e[12] < x1 + 8 && e[14] > z0 - 8 && e[14] < z1 + 8) take(o, piece ? mine.split(' ')[0] + ' ' + [e[12], e[13], e[14]].map((n) => n.toFixed(2)).join(' ') : mine + ' ' + i, w, from, to);
        }
      } else if (!o.isBatchedMesh) {
        if (!g.boundingSphere) g.computeBoundingSphere();
        v.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);
        const s = g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
        if (v.x + s > x0 && v.x - s < x1 && v.z + s > z0 && v.z - s < z1) take(o, mine, o.matrixWorld, from, to);
      }
    }
    for (const c of o.children) walk(c, mine, on);
  };
  walk(scene, '', true);
  const text = new TextEncoder().encode(JSON.stringify({ list, doors: doors.map((d) => ({ ...d.spec, mesh: undefined })), band }) + '\\n');
  const all = new Uint8Array(text.length + parts.reduce((n, p) => n + p.byteLength, 0));
  all.set(text);
  let at = text.length;
  for (const p of parts) { all.set(new Uint8Array(p.buffer), at); at += p.byteLength; }
  globalThis.__grab = all;
  return all.length;
})()`;

/** Save what a page that is in the home draws there. `band`: the home's box (web/shared/homes.mjs). */
export async function saveScene(b, home, file, round = 5) {
  const { HOMES } = await import('../../web/shared/homes.mjs');
  const bands = HOMES.find((h) => h.id === home).bands, all = bands.map((q) => q.box);
  const floor = bands[0].y0 < -1 ? 0 : bands[0].y0 + 3;
  await b.evaluate(`globalThis.__band = ${JSON.stringify([0, 1, 2, 3].map((i) => Math[i < 2 ? 'min' : 'max'](...all.map((q) => q[i]))).concat(floor, floor + 14))}`, false);
  const size = await b.evaluate(grab(home, round), false);
  const out = [];
  for (let i = 0; i < size; i += 6e6) out.push(Buffer.from(await b.evaluate(`(() => { const a = __grab.subarray(${i}, ${Math.min(size, i + 6e6)}); let s = ''; for (let k = 0; k < a.length; k += 32768) s += String.fromCharCode.apply(null, a.subarray(k, k + 32768)); return btoa(s); })()`, false), 'base64'));
  await b.evaluate('delete globalThis.__grab', false);
  writeFileSync(file, Buffer.concat(out));
  return size;
}

/** A browser of our own, as the admin, alone in the game, in the home until its rooms are drawn. */
async function visit(url, home, file) {
  const { launch, localOnly, startGame } = await import('./cdp.mjs');
  const { HOMES, homeAt } = await import('../../web/shared/homes.mjs');
  localOnly(url, '--url');
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error('ADMIN_PASSWORD is not set');
  const h = HOMES.find((q) => q.id === home), [x0, z0, x1, z1] = h.bands[0].box, y = (h.bands[0].y0 < -1 ? 0 : h.bands[0].y0 + 3) + 0.05;
  let spot = null;
  for (let x = x0; x <= x1 && !spot; x += 0.25) for (let z = z0; z <= z1 && !spot; z += 0.25) if ([[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([dx, dz]) => homeAt(x + dx, z + dz, y) === home)) spot = [x, z];
  const b = await launch({ port: +arg('port', 9733), width: 1000, height: 640 });
  try {
    await b.send('Page.navigate', { url });
    await b.waitFor("document.readyState === 'complete'");
    const role = await b.evaluate(`fetch('/api/account/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: ${JSON.stringify(password)} }) }).then((r) => r.json()).then((r) => r.role ?? '')`);
    if (role !== 'admin') throw new Error('not logged in');
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics', 'high'); localStorage.setItem('briel.playMode', 'explore');" });
    await startGame(b, url, { village: true, noAsk: true });
    await b.evaluate(`briel.teleport(${spot[0]}, ${spot[1]}, ${y}, 0, 0)`, false);
    await b.waitFor(`(() => { const r = briel.insides.litRooms(${JSON.stringify(home)}); return r ? !!r.drawn : briel.insides.packs.has(${JSON.stringify(home)}); })()`, 120000);
    await b.sleep(4000);
    console.log(`${file}: ${((await saveScene(b, home, file, +arg('round', 5))) / 1e6).toFixed(1)} MB`);
  } finally {
    b.close();
  }
}

/** The saved scene: its furniture and the rest as things; its doors, and the leaves' own shapes. */
function saved(file) {
  const raw = readFileSync(file), end = raw.indexOf(10), head = JSON.parse(raw.subarray(0, end).toString());
  const f = new Float64Array(raw.buffer.slice(raw.byteOffset + end + 1));
  O ??= [Math.round(head.band[0]), Math.round(head.band[4]), Math.round(head.band[1])];
  const own = new Map(), byName = new Map();
  let o = 0;
  for (const l of head.list) {
    const part = f.subarray(o, (o += l.n * 9));
    if (/:depth$/.test(l.name)) continue; // only drawn into the depth: the same faces once more
    if (l.leaf) own.set(l.leaf.join('/'), [...(own.get(l.leaf.join('/')) ?? []), { part, look: l.look }]);
    else byName.set(l.name, [...(byName.get(l.name) ?? []), { part, look: l.look }]);
  }
  for (const [name, list] of byName) {
    const t = thing(name || 'the house', -1, name.startsWith('furniture:') ? 'piece' : 'scene');
    let soft = 0;
    for (const { part, look: l } of list) for (let i = 0; i < part.length; i += 9) {
      put(t, look(`${l} ${name.split(' ')[0]}`), part.subarray(i, i + 9));
      soft += SOFT.test(l) ? 1 : -1;
    }
    things[t].soft = soft > 0 || SOFT.test(name);
  }
  within = head.band.map((v, i) => v - O[[0, 2, 0, 2, 1, 1][i]]);
  return { doors: head.doors, own };
}

// ---------------------------------------------------------------- all of it
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = arg('scene'), only = arg('only', 'holds,walls,hits,doors,slits,tight,flicker,sight').split(','), t0 = Date.now();
  if (arg('url')) await visit(arg('url'), arg('home', 'house'), file);
  const lit = arg('rooms') ? await rooms(arg('rooms'), arg('names')) : { leaves: [], windows: [], panes: [] };
  const { doors, own } = file ? saved(file) : { doors: [], own: new Map() };
  for (const d of doors) {
    for (const p of d.panels) [p.a, p.b] = [p.a, p.b].map(([x, z]) => [x - O[0], z - O[2]]);
    d.y0 -= O[1];
    d.y1 -= O[1];
  }
  // Every leaf as it stands shut: the one drawn in the lit rooms, and its own shape where that is what one sees (outside, or without such rooms).
  for (const d of doors) d.panels.forEach((p, i) => {
    const L = leafAt(p, 0), t = thing(`door ${d.id}`, -1, 'leaf'), drawn = lit.leaves.filter((l) => l.door === d.id && l.panel === i);
    things[t].door = d.id;
    const set = (row, c) => put(t, row, [0, 3, 6].flatMap((k) => [L.o[0] + L.d[0] * c[k] + L.n[0] * c[k + 2] + O[0], d.y0 + c[k + 1] + O[1], L.o[1] + L.d[1] * c[k] + L.n[1] * c[k + 2] + O[2]]));
    for (const l of drawn) for (let k = 0; k < l.index.length; k += 3) set(look(`${l.row(l.index[k])} leaf`), [0, 1, 2].flatMap((c) => [...l.position.subarray(l.index[k + c] * 3, l.index[k + c] * 3 + 3)]));
    if (!drawn.length || lit.windows.length === 0) for (const { part, look: l } of own.get(`${d.id}/${i}`) ?? []) for (let k = 0; k < part.length; k += 9) set(look(`${l} leaf`), part.subarray(k, k + 9));
  });
  const all = new Tree(range(0, tri.n)), shell = new Tree(range(things[0].first, things[0].from === 'shell' ? things[0].end : things[0].first));
  console.log(`${things.length} things, ${tri.n} triangles, ${doors.length} doors, ${Date.now() - t0} ms`);
  for (const one of (arg('rays') ?? '').split(' ').filter(Boolean)) {
    const [from, way] = one.split(':').map((s) => s.split(',').map(Number)), len = Math.hypot(...way), d = way.map((v) => v / len), o = from.map((v, a) => v - O[a]), met = new Set();
    console.log(`\nfrom ${from.join(', ')} along ${d.map((v) => v.toFixed(3)).join(', ')}`);
    for (let k = 0; k < 8; k++) {
      const h = all.ray(o, d, 60, (f) => met.has(f));
      if (!h) break;
      met.add(h.tri);
      console.log(`  ${h.far.toFixed(4)} m  ${at(d.map((v, a) => o[a] + v * h.far))}  ${called(W[h.tri])}: ${looks[R[h.tri]]}${h.back ? ', from behind' : ''}`);
    }
  }
  if (arg('rays')) process.exit(0);
  let bad = 0;
  if (only.includes('holds')) bad += holds(all);
  if (only.includes('walls')) bad += walls(shell) + windows(lit.windows);
  if (only.includes('hits')) bad += hits() + through() + covered(all, shell);
  if (only.includes('doors')) bad += ways(all, doors);
  if (only.includes('slits')) bad += slits(all, doors, shell, lit.panes);
  if (only.includes('tight') && lit.head) bad += await tight(all, doors, shell, lit.head);
  if (only.includes('flicker')) bad += flicker(all);
  if (only.includes('sight') && lit.head) bad += await sight(all, shell, lit.head, doors);
  console.log(`\n${bad ? `${bad} to look at` : 'nothing to look at'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
