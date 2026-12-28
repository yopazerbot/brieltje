// The village's garden fences and hedges where somebody would have put them (web/src/data/village.json, made by
// private-src/tools/build_house.py from plot lines): the lines know nothing of doors, so a fence ran through a shed, before a garage
// door, down a brook or twice side by side, and many stopped a hand short of the wall they should meet.
//
//   node tools/tidy_fences.mjs [--dry]
//
// Changes web/src/data/village.json in place (its hedges, fences and their posts, nothing else) and prints what it did.
// Run it again after the village's data, a house model's outline or data/modelDoors.json changed: on tidy data it changes
// nothing. web/src/world/fences.test.mjs checks the result.
//
// Cut away: what lies in a house, on the way out of a door (DOOR) or a garage door (GARAGE), across a drive or a path,
// in a parked car, along the bed of a brook or a pond, on a street, on the open ground one of our own models draws
// (its `clear` outlines: a forecourt, a terrace), across a swimming pool; and one of two that run side by side. A fence one of them stands in for
// (its middle in the model's `fencesGone`, as the page has it: world/streetModel.ts clearFences) goes whole. What is
// left shorter than SCRAP goes too. Then an end that stops up to REACH short of a house, or of another fence or hedge in
// its way, runs on to it, unless a way lies between (a door's, a drive, a villager's walk).
// A line laid with bends in one outline becomes a block per straight stretch. The school's own blocks (`lm`) stay.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// The game's modules import each other without extensions, as Vite has them: add .ts here.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { Streets, toRing } = await import('../web/src/world/plots.ts');
const { inside, isBrick } = await import('../web/src/world/houseKeys.ts');
const { hedgeKind } = await import('../web/src/world/hedgeKind.ts');
const { poolCopings } = await import('../web/src/world/poolShape.ts');

const WEB = new URL('../web/', import.meta.url);
const VILLAGE = new URL('src/data/village.json', WEB);
const read = (file) => JSON.parse(readFileSync(new URL(file, WEB), 'utf8'));

/** m: how far out of a door, and of a garage door, nothing stands; and beside its frame */
export const DOOR = 1.5;
export const GARAGE = 4.5;
const BESIDE = 0.25;
/** m: side by side within this, one of two goes: two fences, a fence along a hedge, two hedges */
export const TWICE = { fence: 0.9, mixed: 0.45, hedge: 0.3 };
/** m: a piece left shorter goes; an end this far short of a wall or a fence runs on to it */
export const SCRAP = 1;
export const REACH = 0.75;
/** m: a brook crossed in less than this keeps its fence; paving under it for longer is a border between two yards */
const CROSSING = 2.5;
const ALONG = 6;
/** m: paving this far to both sides of a fence means it stands in the middle of a yard, not along it */
const AMID = 1.5;
/** m: between two samples along a fence */
const STEP = 0.05;

/** The blocks this is about: a hedge or a fence of the data, standing on the relief. */
export const isBoundary = (p) => p.d !== undefined && p.y1 > 0.2 && /^(nb_hedge|fence)$/.test(p.m) && !p.lm;
const kindOf = (p) => (/hedge/.test(p.m) ? 'hedge' : 'fence');

/** A block's middle line: its longest side's way (u), its ends (a, b), its length and half its thickness. */
export function middleLine(ring) {
  let best = 0;
  let from = 0;
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const l = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]);
    if (l > best) [best, from] = [l, i];
  }
  const [o, q] = [ring[from], ring[(from + 1) % ring.length]];
  const u = [(q[0] - o[0]) / best, (q[1] - o[1]) / best];
  let [s0, s1, c0, c1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of ring) {
    const s = (x - o[0]) * u[0] + (z - o[1]) * u[1];
    const c = (z - o[1]) * u[0] - (x - o[0]) * u[1];
    [s0, s1, c0, c1] = [Math.min(s0, s), Math.max(s1, s), Math.min(c0, c), Math.max(c1, c)];
  }
  const c = (c0 + c1) / 2;
  const at = (s) => [o[0] + u[0] * s - u[1] * c, o[1] + u[1] * s + u[0] * c];
  return { a: at(s0), b: at(s1), u, len: s1 - s0, half: (c1 - c0) / 2 };
}

const area = (r) => Math.abs(r.reduce((s, q, i) => s + q[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * q[1], 0)) / 2;
export const fromLine = (x, z, a, b) => {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
};

/** Things by the cells of 8 m their outline touches. */
class Cells {
  cells = new Map();
  put(o, ring) {
    const [xs, zs] = [ring.map((q) => q[0]), ring.map((q) => q[1])];
    for (let i = Math.floor(Math.min(...xs) / 8); i <= Math.max(...xs) / 8; i++) {
      for (let j = Math.floor(Math.min(...zs) / 8); j <= Math.max(...zs) / 8; j++) {
        const key = `${i},${j}`;
        const c = this.cells.get(key);
        if (c) c.push(o);
        else this.cells.set(key, [o]);
      }
    }
  }
  at(x, z) {
    return this.cells.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? [];
  }
}

/** What a fence may not stand in, by place: `at(x, z)` gives 'house', 'way', 'open', 'drive', 'water' or null. */
export function places(village) {
  const cells = new Cells();
  const models = [];
  for (const file of readdirSync(new URL('public/models/', WEB))) {
    if (!file.endsWith('.glb')) continue;
    const buf = readFileSync(new URL(`public/models/${file}`, WEB));
    if (buf.toString('ascii', 0, 4) !== 'glTF') continue;
    const root = (JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12))).nodes ?? []).find((n) => n.extras?.landmark);
    if (root) models.push(root.extras);
  }
  const add = (what, ring) => cells.put({ what, ring }, ring);
  for (const p of village.prisms) if (isBrick(p.m) && p.d === undefined && p.y1 - p.y0 > 1.5) add('house', (p.solid ?? p).p[0]); // where its walls are drawn
  for (const m of models) for (const ring of [...(m.replaces ?? []), ...(m.outlines ?? [])]) add('house', ring);
  // The plot lines know nothing of our models' own ground either: one ran between the Sparrenhof's forecourt and its terrace.
  for (const m of models) for (const ring of m.clear ?? []) add('open', ring);
  // Nor of a swimming pool: its coping is the stone plate with the pool as its hole.
  for (const { ring } of poolCopings(village.prisms)) add('open', ring);
  const known = Object.values(read('src/data/modelDoors.json').models);
  const doors = [
    ...village.openings.filter((o) => o.k === 'd' || o.k === 'g').map((o) => [...o.a, ...o.b, ...o.n, o.k]),
    ...known.flatMap((m) => m.doors.flat()),
  ];
  for (const [ax, az, bx, bz, nx, nz, k] of doors) {
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const [sx, sz] = [((bx - ax) / l) * BESIDE, ((bz - az) / l) * BESIDE];
    const out = k === 'g' ? GARAGE : DOOR;
    add('way', [[ax - sx, az - sz], [bx + sx, bz + sz], [bx + sx + nx * out, bz + sz + nz * out], [ax - sx + nx * out, az - sz + nz * out]]);
  }
  for (const m of known) for (const r of m.paving) add('drive', Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]]));
  for (const p of village.prisms) if (p.d !== undefined && p.y1 <= 0 && /^(pave_|gravel$|track$|concrete$)/.test(p.m)) add('drive', p.p[0]);
  for (const d of village.dips ?? []) if (d.water) add('water', d.rim);
  const cars = [...read('src/data/roads.json').parked, ...Object.values(read('shared/car.json').cars).filter((c) => c.village).map((c) => [c.park.x, c.park.z, c.park.yaw])];
  for (const [x, z, yaw] of cars) {
    const [f, s] = [[-Math.sin(yaw) * 2.5, -Math.cos(yaw) * 2.5], [Math.cos(yaw) * 1.15, -Math.sin(yaw) * 1.15]];
    add('way', [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + f[0] * a + s[0] * b, z + f[1] * a + s[1] * b]));
  }
  const streets = new Streets(read('src/data/roadDetail.json').runs);
  /** How deep in it counts (m): a fence may touch a wall, a drive's edge or a bank. */
  const deep = { house: 0.04, way: 0, open: 0, drive: 0.25, water: 0.2 };
  const paved = (x, z) => cells.at(x, z).some((c) => c.what === 'drive' && inside(c.ring, x, z));
  return {
    models,
    /** A fence with its middle at (x, z) is one a model of ours stands in for. */
    replaced: (x, z) => models.some((m) => m.fencesGone?.some((ring) => inside(ring, x, z))),
    /** Paving on both sides of a line (its way u) at (x, z): it stands in the middle of a yard. */
    amid: (x, z, u) => paved(x - u[1] * AMID, z + u[0] * AMID) && paved(x + u[1] * AMID, z - u[0] * AMID),
    at(x, z) {
      let found = streets.at(x, z) ? 'way' : null;
      for (const { what, ring } of cells.at(x, z)) {
        if (what === found || (found && found !== 'drive' && found !== 'water')) continue;
        if (inside(ring, x, z) && (deep[what] === 0 || toRing(ring, x, z) > deep[what])) found = what;
      }
      return found;
    },
  };
}

/** The spans [s0, s1] along a line where `bad(s)` gives a kind, each { s0, s1, what }. */
function spans(len, bad) {
  const out = [];
  const n = Math.max(1, Math.round(len / STEP));
  for (let i = 0; i <= n; i++) {
    const s = (len * i) / n;
    const what = bad(s);
    const last = out.at(-1);
    if (what && last && last.what === what && last.i === i - 1) [last.s1, last.i] = [s, i];
    else if (what) out.push({ s0: s, s1: s, what, i });
  }
  return out;
}

/** The outline between s0 and s1 along its line (Sutherland and Hodgman's clip against the two ends). */
function cutRing(ring, line, s0, s1) {
  const along = ([x, z]) => (x - line.a[0]) * line.u[0] + (z - line.a[1]) * line.u[1];
  const clip = (r, keep, edge) => {
    const out = [];
    r.forEach((q, i) => {
      const p = r[(i + r.length - 1) % r.length];
      const [sp, sq] = [along(p), along(q)];
      if (keep(sp) !== keep(sq)) {
        const t = (edge - sp) / (sq - sp);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
      if (keep(sq)) out.push(q);
    });
    return out;
  };
  return clip(clip(ring, (s) => s >= s0, s0), (s) => s <= s1, s1);
}

/** The straight stretches of a line laid with a bend or more in one outline (its two sides run past each other), or null. */
export function stretches(ring) {
  const n = ring.length;
  if (n < 6 || n % 2) return null;
  const q = (i) => ring[((i % n) + n) % n];
  const wide = (k) => Array.from({ length: n / 2 }, (_, i) => Math.hypot(q(k + i)[0] - q(k - 1 - i)[0], q(k + i)[1] - q(k - 1 - i)[1]));
  for (let k = 0; k < n; k++) {
    const w = wide(k);
    // Its ends are cut square: as wide as each other, and no corner's mitre more than a few times that.
    if (Math.abs(w[0] - w.at(-1)) > 0.05 || w[0] > 1.3 || Math.max(...w) > w[0] * 3 + 0.05) continue;
    return w.slice(1).map((_, i) => [q(k + i), q(k + i + 1), q(k - 2 - i), q(k - 1 - i)]);
  }
  return null;
}

const mm = (ring) => ring.map((q) => q.map((v) => Math.round(v * 1000) / 1000));

/** Tidies `village`'s fences and hedges in place; returns the counts. */
export function tidyFences(village, where = places(village), walks = []) {
  const count = { cut: 0, gone: 0, twice: 0, joined: 0, posts: 0, bent: 0 };
  const metres = {};
  const removed = [];
  const runs = [];
  const near = new Cells();
  const lay = (r) => near.put(r, [r.a, r.b]);
  // Our models' own hedges and fences stand; the longest of the data's come first, the hedges before the fences.
  for (const m of where.models) for (const s of m.solids ?? []) if (/hedge|fence/.test(s.m ?? '')) lay({ ...middleLine(s.p), kind: kindOf(s), model: true });
  const kinds = new Map();
  const list = village.prisms.flatMap((p, i) => {
    if (!isBoundary(p)) return [];
    const parts = p.p.length === 1 ? stretches(p.p[0]) : null;
    if (parts) count.bent++;
    if (p.m === 'nb_hedge') kinds.set(i, hedgeKind({ p: p.p, hedgeKind: p.hedgeKind })); // its pieces are the same plant
    return (parts ?? [p.p[0]]).map((ring) => ({ p, i, ring, kind: kindOf(p), ...middleLine(ring) }));
  });
  list.sort((q, r) => (q.kind === r.kind ? r.len - q.len || q.i - r.i : q.kind === 'hedge' ? -1 : 1));
  const pieces = new Map(); // the block's place in the data: what is left of it
  for (const r of list) {
    const ring = r.ring;
    if (r.p.p.length > 1 || area(ring) < 0.8 * r.len * 2 * r.half) {
      lay(r); // an odd shape: it stays
      continue;
    }
    const point = (s) => [r.a[0] + r.u[0] * s, r.a[1] + r.u[1] * s];
    if (r.kind === 'fence' && where.replaced?.(...point(r.len / 2))) {
      removed.push([r.a, r.b]);
      pieces.set(r.i, pieces.get(r.i) ?? []);
      count.gone++;
      continue;
    }
    const bad = spans(r.len, (s) => {
      const what = where.at(...point(s));
      return what === 'drive' && where.amid?.(...point(s), r.u) ? 'yard' : what;
    }).filter((c) => {
      const l = c.s1 - c.s0;
      if (l < 2.5 * STEP) return false; // it only touches
      return c.what === 'water' ? l > CROSSING : c.what === 'drive' ? l < ALONG : true;
    });
    // Beside one laid already.
    const twin = spans(r.len, (s) => {
      const [x, z] = point(s);
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          for (const o of near.at(x + i, z + j)) {
            if (Math.abs(o.u[0] * r.u[0] + o.u[1] * r.u[1]) < 0.95) continue;
            const m = o.kind === r.kind ? TWICE[r.kind] : TWICE.mixed;
            const t = (x - o.a[0]) * o.u[0] + (z - o.a[1]) * o.u[1];
            if (t > 0 && t < o.len && fromLine(x, z, o.a, o.b) < m) return 'twice';
          }
        }
      }
      return null;
    }).filter((c) => c.s1 - c.s0 > 0.6);
    count.twice += twin.length;
    const all = [...bad, ...twin].sort((p, q) => p.s0 - q.s0);
    for (const c of all) metres[c.what] = (metres[c.what] ?? 0) + c.s1 - c.s0;
    const left = [];
    let from = 0;
    for (const c of all) {
      if (c.s0 > from) left.push([from, c.s0]);
      from = Math.max(from, c.s1);
    }
    if (from < r.len) left.push([from, r.len]);
    const kept = all.length ? left.filter(([s0, s1]) => s1 - s0 >= SCRAP) : [[0, r.len]];
    let s = 0;
    for (const [s0, s1] of [...kept, [r.len, r.len]]) {
      if (s0 - s > 0.01) removed.push([point(s), point(s0)]);
      s = s1;
    }
    if (all.length) count[kept.length ? 'cut' : 'gone']++;
    const mine = kept.map(([s0, s1]) => ({ ...r, a: point(s0), b: point(s1), len: s1 - s0, ring: all.length ? cutRing(ring, r, s0, s1) : ring }));
    pieces.set(r.i, [...(pieces.get(r.i) ?? []), ...mine]);
    for (const m of mine) {
      lay(m);
      runs.push(m);
    }
  }
  // An end that stops short of a house or of another in its way runs on to it.
  const onWalk = (a, b) => walks.some((w) => {
    for (let i = 0; i + 3 < w.length; i += 2) {
      const [px, pz, qx, qz] = w.slice(i, i + 4);
      if (Math.max(px, qx) < a[0] - 2 || Math.min(px, qx) > a[0] + 2 || Math.max(pz, qz) < a[1] - 2 || Math.min(pz, qz) > a[1] + 2) continue;
      for (let k = 0; k <= 4; k++) if (fromLine(a[0] + ((b[0] - a[0]) * k) / 4, a[1] + ((b[1] - a[1]) * k) / 4, [px, pz], [qx, qz]) < 0.6) return true;
    }
    return false;
  });
  for (const r of runs) {
    if (r.ring.length !== 4) continue;
    for (const end of ['a', 'b']) {
      const e = r[end];
      const u = end === 'a' ? [-r.u[0], -r.u[1]] : r.u;
      const others = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of near.at(e[0] + i, e[1] + j)) if (o !== r) others.push(o);
      let to = 0;
      let way = false;
      for (let s = 0; s <= REACH + 0.001 && !to && !way; s += 0.02) {
        const [x, z] = [e[0] + u[0] * s, e[1] + u[1] * s];
        const what = where.at(x, z);
        const met = what === 'house' || others.some((o) => fromLine(x, z, o.a, o.b) < Math.max(0.03, o.half * 0.6));
        if (met) to = s || -1;
        else if (what) way = true;
      }
      if (to < 0.06) continue; // it is there already, or nothing is near
      const f = [e[0] + u[0] * to, e[1] + u[1] * to];
      if (onWalk(e, f)) continue;
      // The corners at this end move along.
      const side = end === 'a' ? (s) => s < r.len / 2 : (s) => s > r.len / 2;
      r.ring = r.ring.map((q) => (side((q[0] - r.a[0]) * r.u[0] + (q[1] - r.a[1]) * r.u[1]) ? [q[0] + u[0] * to, q[1] + u[1] * to] : q));
      r[end] = f;
      r.len += to;
      count.joined++;
      metres.joined = (metres.joined ?? 0) + to;
    }
  }
  village.prisms = village.prisms.flatMap((p, i) => {
    const left = pieces.get(i);
    return left ? left.map((r) => (r.ring === p.p[0] ? p : { ...p, p: [mm(r.ring)], ...(kinds.has(i) ? { hedgeKind: kinds.get(i) } : {}) })) : [p];
  });
  // The posts of what went go too.
  const gone = new Cells();
  for (const [a, b] of removed) gone.put([a, b], [[Math.min(a[0], b[0]) - 0.5, Math.min(a[1], b[1]) - 0.5], [Math.max(a[0], b[0]) + 0.5, Math.max(a[1], b[1]) + 0.5]]);
  const stands = new Cells();
  for (const r of runs) if (r.kind === 'fence') stands.put(r, [[Math.min(r.a[0], r.b[0]) - 0.5, Math.min(r.a[1], r.b[1]) - 0.5], [Math.max(r.a[0], r.b[0]) + 0.5, Math.max(r.a[1], r.b[1]) + 0.5]]);
  const posts = village.posts.filter(([x, z]) => !gone.at(x, z).some(([a, b]) => fromLine(x, z, a, b) < 0.2) || stands.at(x, z).some((r) => fromLine(x, z, r.a, r.b) < 0.1));
  count.posts = village.posts.length - posts.length;
  village.posts = posts;
  return { ...count, metres: Object.fromEntries(Object.entries(metres).map(([k, v]) => [k, Math.round(v)])) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const village = JSON.parse(readFileSync(VILLAGE, 'utf8'));
  const people = read('src/data/villagers.json');
  // One that ran on can be what another then meets: again until nothing changes.
  for (let i = 0, changed = true; changed && i < 8; i++) {
    const done = tidyFences(village, places(village), [...people.walks, ...people.bikes]);
    console.log(JSON.stringify(done));
    changed = done.cut + done.gone + done.joined > 0;
  }
  if (!process.argv.includes('--dry')) writeFileSync(VILLAGE, JSON.stringify(village));
}
