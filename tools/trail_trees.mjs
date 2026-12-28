// No tree through the big ramp of the track in the woods (Yoshi, 28 Dec 2026: "some trees sticking through the bike jump in
// the woods"). tools/trail_line.mjs laid the ramp clear of the trunks, but a crown is up to 14 m across: as it is drawn its
// limbs went over the platform, across the run at a rider's head and up through the boardwalk.
//
//   node tools/trail_trees.mjs [--dry]
//
// Lays every tree near the track, as the game draws it, against the room its riders have (`roomAt`): over the boardwalk, the
// platform and the run, between their legs, in the flight and on the landing, and round the loop, the bikes' own line and
// the way back, higher where one jumps. A tree that reaches in goes to the nearest spot where nothing of it does, a trunk's
// distance from the wood. A tree's turn, its lean and its shape all follow from its place, so a hand's breadth is often
// enough, and the ramp stays high among the trees. Low draws a crown as one round shell (world/vegetation.ts): beside the
// ramp that gets slimmer (`slim`, the share of its width that is left).
//
// Changes web/src/data/village.json and house_shell.json in place (those trees, nothing else) and prints which ones; on tidy
// data it changes nothing. Run it again after tools/trail_line.mjs or tools/clear_trees.py, when the ramp changes shape, or
// when the trees are drawn another way (web/src/world/cardTrees.ts, vegetation.ts).
// web/src/world/trailTrees.test.mjs checks the result.
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { climbLine, HALF_RUN, LAND_TO, LANDING, landTop, LIP, onRun, PLATFORM, raisedAt, runTop, runWay } from '../web/shared/bigRamp.mjs';
import { makeTerrain } from '../web/shared/terrain.mjs';
import { ON_LOOP, ON_SIDE, QUAD_STAND, startDeck, trailAt, trailLine } from '../web/shared/trail.mjs';

// The game's modules import each other without extensions, as Vite has them: add .ts here.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { cardCrown, cardTrunk, crownFit, spotHash, treeKind, treeStands, TRUNK_OF, VARIANTS } = await import('../web/src/world/cardTrees.ts');
const { smoothTree, treeCrown, treeTrunk, wholeCrown } = await import('../web/src/world/vegetation.ts');

const WEB = new URL('../web/', import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, WEB), 'utf8'));
const terrain = makeTerrain(read('shared/terrain.json'));

/** m: over the planks (a rider standing on the pedals, a hop, and the view behind them), under them, and beside them (the rails). */
const OVER = 3;
const UNDER = 0.5;
const BESIDE = 0.35;
/** m over the ground of the track, and from a jump's lip to where one is down again. */
const RIDE = 2.8;
const JUMP = 4.2;
/** m/s off the big ramp's lip, the slowest and the fastest; its slope there. */
const FLY = [8, 15];
const STEEP = Math.atan(0.6);
/** m from the raised wood's edge to a moved trunk's middle, from one trunk to the next, and from a field track. */
const OFF = 1.2;
const APART = 3;
const ROAD = 0.7;
/** m: a tree goes this far at most. And the slimmest a crown may get on Low. */
const FAR = 9;
const SLIMMEST = 0.3;
/** m: the squares the riders' room is kept in, and between two points along a limb. */
const CELL = 0.1;
const STEP = 0.12;

const [DX, DZ] = runWay();
const [X0, Z0] = onRun(0);
/** How far along the run and beside it (x, z) is. */
const along = (x, z) => [(x - X0) * DX + (z - Z0) * DZ, -(x - X0) * DZ + (z - Z0) * DX];
/** The height `d` m past the lip, off it at `v` m/s. */
const flight = (d, v) => runTop(LIP) + d * Math.tan(STEEP) - (9.81 * d * d) / (2 * (v * Math.cos(STEEP)) ** 2);
const jumps = (on) => on.filter((f) => f.kind === 'table' || f.kind === 'drop').map((f) => [f.s + (f.up ?? 0) - 1, f.s + (f.up ?? 0) + (f.top ?? f.long ?? 0) + (f.down ?? 0) + 6]);
const JUMPS = { loop: jumps(ON_LOOP), side: jumps(ON_SIDE) };

/** What has to stay free over (x, z): rows of [from, to, where], in metres over the model's flat ground. */
function free(x, z) {
  const out = [];
  const bare = terrain.bare(x, z);
  const [u, v] = along(x, z);
  if (u > LIP && u < LAND_TO && Math.abs(v) < LANDING.half - 0.5) {
    const earth = bare + landTop(u - LIP - LANDING.at);
    out.push([Math.max(earth, flight(u - LIP, FLY[0])) - 0.4, Math.max(earth, flight(u - LIP, FLY[1])) + OVER, 'the flight']);
  }
  const wood = raisedAt(x, z);
  if (wood) out.push([bare + 0.5, wood.y - UNDER, 'under the wood']);
  for (let k = 0; k <= 8; k++) {
    const [dx, dz] = k ? [Math.cos((k * Math.PI) / 4) * BESIDE, Math.sin((k * Math.PI) / 4) * BESIDE] : [0, 0];
    const at = raisedAt(x + dx, z + dz);
    if (at && at.y - bare > 0.6) out.push([at.y - UNDER, at.y + OVER, { climb: 'the boardwalk', platform: 'the platform', run: 'the run' }[at.part]]);
  }
  const at = trailAt(x, z);
  if (at && at.line !== 'land' && Math.abs(at.t) < at.half + 0.3) {
    const y = terrain.height(x, z);
    out.push([y + 0.3, y + ((JUMPS[at.line] ?? []).some(([a, b]) => at.s > a && at.s < b) ? JUMP : RIDE), at.line === 'loop' ? 'the loop' : 'the bikes\' line']);
  }
  return out;
}

const kept = new Map();
/** Where a rider has to be able to go, at (x, y, z) in the model's metres: the part of the track, or null. */
export function roomAt(x, y, z, ground = -0.1) {
  const [i, j] = [Math.round(x / CELL), Math.round(z / CELL)];
  const key = i * 1e5 + j;
  let rows = kept.get(key);
  if (!rows) kept.set(key, (rows = free(i * CELL, j * CELL)));
  for (const [from, to, where] of rows) if (y - ground > from && y - ground < to) return where;
  return null;
}

/** Whether something of `geometry`, stood by `matrix`, comes into the riders' room: where, or null. `faces`: its faces too, not only their edges. */
function comesIn(geometry, matrix, faces = false) {
  const at = geometry.getAttribute('position');
  const e = matrix.elements;
  const p = new Float64Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    for (let k = 0; k < 3; k++) p[i * 3 + k] = e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k];
  }
  // A limb is long and thin: it crosses the way between two of its corners. So along the edges, a point every STEP.
  const line = (ax, ay, az, bx, by, bz) => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) / STEP));
    for (let k = 0; k <= n; k++) {
      const where = roomAt(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, az + ((bz - az) * k) / n);
      if (where) return where;
    }
    return null;
  };
  const ix = geometry.index.array;
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3];
    if (Math.min(p[a + 1], p[b + 1], p[c + 1]) > PLATFORM.y + OVER) continue;
    const corner = (k) => [p[k], p[k + 1], p[k + 2]];
    let where = line(...corner(a), ...corner(b)) ?? line(...corner(b), ...corner(c)) ?? line(...corner(c), ...corner(a));
    if (!where && faces) {
      const rows = Math.ceil(Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]) / 0.3);
      for (let k = 1; k < rows && !where; k++) where = line(...[0, 1, 2].map((m) => p[a + m] + ((p[b + m] - p[a + m]) * k) / rows), ...[0, 1, 2].map((m) => p[c + m] + ((p[b + m] - p[c + m]) * k) / rows));
    }
    if (where) return where;
  }
  return null;
}

const shapes = new Map();
const shapeOf = (key, make) => shapes.get(key) ?? shapes.set(key, make()).get(key);
export const inRing = (x, z, ring) => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[ax, az], [bx, bz]] = [ring[i], ring[j]];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) on = !on;
  }
  return on;
};

/** What of a tree comes into the riders' room as Medium and up draws it (world/surroundings.ts buildCardTrees): [what, where], or null. `wood`: it stands in a wood. */
export function reaches(t, wood) {
  const kind = treeKind(t, wood);
  const variant = Math.floor(spotHash(t.x, t.z, 5) * VARIANTS[kind]) % VARIANTS[kind];
  const { crown, trunk } = treeStands(t, kind, crownFit(kind, t, wholeCrown(t), wood));
  const { branches, cards, twigs } = shapeOf(`${kind}|${variant}`, () => cardCrown(kind, variant, false));
  for (const [what, geometry, at] of [['trunk', shapeOf(`trunk${kind}`, () => cardTrunk(TRUNK_OF[kind], true)), trunk], ['limb', branches, crown], ['twigs', twigs, crown], ['leaves', cards, crown]]) {
    const where = geometry && comesIn(geometry, at);
    if (where) return [what, where];
  }
  return null;
}

/** The same as Low draws it, a crown of `slim` of its width: where it comes in, or null. */
export function shellReaches(t, slim = t.slim ?? 1) {
  const { shape, crown, trunk } = smoothTree(t, wholeCrown(t) * slim);
  return comesIn(shapeOf('stick', () => treeTrunk(true)), trunk) ?? comesIn(shapeOf(`shell${shape}`, () => treeCrown(1234 + shape * 999, true)), crown, true);
}

/** How much of its crown's width a tree keeps on Low: 1, or the most that stays out of the riders' room; 0 when nothing does. */
export function slimOf(t) {
  for (let s = 20; s > 0; s--) if (!shellReaches(t, s / 20)) return s / 20;
  return 0;
}

/** The trees that can reach the track or its ramp, and the woods of the open data. */
export const nearTrack = (t) => t.x > -412 && t.x < -260 && t.z > -165 && t.z < 40;
export const woodsOf = (prisms) => prisms.filter((p) => p.m === 'forest').map((p) => p.p[0]);

/** Whether a trunk may stand at (x, z): off the track, the raised wood, the roads and the other trunks. */
function stands(x, z, prisms, others) {
  for (let k = 0; k < 16; k++) {
    const [c, s] = [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)];
    if (raisedAt(x + c * OFF, z + s * OFF) || raisedAt(x, z)) return false;
    if (prisms.some((p) => (p.m === 'road' || p.m === 'track') && inRing(x + c * ROAD, z + s * ROAD, p.p[0]))) return false;
  }
  if (others.some((o) => Math.hypot(o.x - x, o.z - z) < APART)) return false;
  const [u, v] = along(x, z);
  if (u > PLATFORM.long && u < LAND_TO && Math.abs(v) < (u < LIP ? HALF_RUN + OFF : u < LIP + LANDING.at ? 3 : 5)) return false;
  const deck = startDeck();
  if (Math.hypot(x - deck.x, z - deck.z) < 5 || Math.hypot(x - QUAD_STAND.x, z - QUAD_STAND.z) < QUAD_STAND.r) return false;
  for (const [name, clear] of [['loop', 3.3], ['side', 1.7], ['back', 1.7]]) {
    const line = trailLine(name);
    for (let s = 0; s < line.long; s += 0.5) {
      const [px, pz] = line.at(s);
      if (Math.hypot(px - x, pz - z) < clear) return false;
    }
  }
  return true;
}

/** Puts the trees that reach in where they don't, and slims Low's crowns beside the ramp. Changes the trees; gives what it did, `rows` for the files: where each stood, and as it is now. */
export function clearTrack(sets) {
  const prisms = sets.flatMap((d) => d.prisms).filter((p) => p.p[0].some(([x, z]) => nearTrack({ x, z })));
  const woods = woodsOf(prisms);
  const wooded = (x, z) => woods.some((ring) => inRing(x, z, ring));
  const trees = sets.flatMap((d) => d.trees).filter(nearTrack);
  const moved = [];
  const slimmed = [];
  const rows = [];
  for (const t of trees) {
    const [was, wood] = [{ x: t.x, z: t.z }, wooded(t.x, t.z)];
    const why = reaches(t, wood);
    if (why) {
      const [kind, foot] = [treeKind(t, wood), t.y - terrain.bare(t.x, t.z)];
      const others = trees.filter((o) => o !== t);
      let to = null;
      for (let d = 0.05; d < FAR && !to; d += d < 0.99 ? 0.05 : 0.15) {
        for (let k = 0; k < 24 && !to; k++) {
          const [x, z] = [t.x + Math.cos((k * Math.PI) / 12) * d, t.z + Math.sin((k * Math.PI) / 12) * d].map((v) => Math.round(v * 100) / 100);
          const q = { ...t, x, z, y: Math.round((terrain.bare(x, z) + foot) * 100) / 100 };
          // The same kind of tree, in the wood or out of it as it was.
          if (wooded(x, z) !== wood || treeKind(q, wood) !== kind || !stands(x, z, prisms, others) || reaches(q, wood)) continue;
          if (slimOf(q) >= SLIMMEST) to = q;
        }
      }
      if (!to) throw new Error(`no place within ${FAR} m for the tree at ${t.x}, ${t.z}`);
      moved.push({ from: [t.x, t.z], to: [to.x, to.z], m: +Math.hypot(to.x - t.x, to.z - t.z).toFixed(2), its: why.join(', ') });
      Object.assign(t, to);
    }
    const slim = slimOf(t);
    const other = slim !== (t.slim ?? 1);
    if (other) slimmed.push({ at: [t.x, t.z], slim });
    if (slim < 1) t.slim = slim;
    else delete t.slim;
    if (why || other) rows.push({ was, now: t });
  }
  return { looked: trees.length, moved, slimmed, rows };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = ['village.json', 'house_shell.json'].map((name) => ({ name, text: readFileSync(new URL(`src/data/${name}`, WEB), 'utf8') }));
  const done = clearTrack(files.map(({ name, text }) => (name === 'village.json' ? JSON.parse(text) : JSON.parse(text).surroundings)));
  console.log(`${done.looked} trees near the track, ${done.moved.length} moved, ${done.slimmed.length} slimmer or wider on Low; the boardwalk is ${climbLine().long.toFixed(0)} m`);
  for (const m of done.moved) console.log(`  ${m.from.join(', ')} -> ${m.to.join(', ')}, ${m.m} m (${m.its})`);
  for (const s of done.slimmed) console.log(`  ${s.at.join(', ')}: ${s.slim} of its crown's width on Low`);
  // Only their own words in the files change: everything else stays as the tools in Python wrote it, to the letter.
  const number = (v) => `${String(v).replace('.', '\\.')}(?:\\.0)?`;
  let left = done.rows.length;
  for (const file of files) {
    let { text } = file;
    for (const { was, now } of done.rows) {
      text = text.replace(new RegExp(`\\{"x":${number(was.x)},"z":${number(was.z)},"y":[^{}]*\\}`), () => {
        left--;
        return JSON.stringify(now);
      });
    }
    if (text !== file.text && !process.argv.includes('--dry')) writeFileSync(new URL(`src/data/${file.name}`, WEB), text);
  }
  if (left) throw new Error(`${left} of the trees aren't in the files as they were read`);
}
