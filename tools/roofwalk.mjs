// The roofs in the zombies' grid, and the ways they climb up to them (Yoshi, 25 Dec 2026: "Make sure the zombies also climb
// up on the roofs"). Writes web/shared/lofts.json (the floors up there, for the server and for whoever plays alone) and
// web/shared/climbs.json (the ways between them and the ground, which every page in a Zombies game reads).
//
// The server has no drawn roofs, so the page says where one can stand. Per place of shared/arenas.mjs:
//   1. in the page: every floor with room over it, 0.5 m apart, on the squares of the horde's own outdoor grid;
//   2. here: a player goes over them on foot from everywhere the horde reaches (a step, a jump, pulling yourself up, a leap),
//      rather too good at it than not. What is got at and isn't in the horde's reach goes into its grid, in patches;
//   3. in the page: where such a patch ends over something lower, the edge itself to 2 cm, which way it faces, what is under
//      it and whether a wall stands there;
//   4. here: the players' own ladders and rope bridges (shared/roofways.json) are ways already; each patch gets climbs over
//      its edges until there are two ways up to it that share no part of the way, and more on a large one; and a closed garden
//      a player gets into gets ways down from the roof beside it.
//
//   node tools/roofwalk.mjs --url http://localhost:5527/ [--arenas church,house,...] [--port 15242] [--keep <folder>] [--dry]
//        [--off] [--why] [--at x,z]
// --url: a dev build (window.briel). --keep: what the page said is kept there, and read from there the next time (a page is
// opened only for what is missing). --dry: write nothing. --off: never open a page (edges not kept count as none). --why: for
// each patch with fewer than two ways, why its edges fell away, and how a player gets at what stays out of reach. --at x,z:
// what the roof there has and could have.
// Run it again when a house, a shed or a fence at one of the places changed: web/server/roofHorde.test.mjs says when.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { launch, startGame } from './dev/cdp.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : d;
};
const web = new URL('../web/', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, web), 'utf8'));

const say = console.log;
console.log = () => {}; // the server's start-up lines
const { Game, ZOMBIE_NAVS } = await import(new URL('server/game.mjs', web));
const { ARENAS, arenaEdge, arenaOf } = await import(new URL('shared/arenas.mjs', web));
const { loadBounds } = await import(new URL('shared/bounds.mjs', web));
const { Horde, navBase, navOn } = await import(new URL('shared/zombies.mjs', web));
const { packLofts, unpackLofts } = await import(new URL('shared/lofts.mjs', web));
const { climbTime, wayClimbs } = await import(new URL('shared/climbs.mjs', web));
new Game({ session: () => null }, []);
console.log = say;

const STEP = 0.5; // m between two samples: the outdoor grid's squares
const PULL_UP = 2.1; // m a jump and pulling yourself up take you (src/player.ts JUMP_HEIGHT + MANTLE.most)
const LEAP = 3; // m over a gap on one level; DROP_LEAP where it lands 1.5 m lower or more
const DROP_LEAP = 4.5;
const WALK = 0.5; // m a zombie steps up or down (shared/zombies.mjs STEP); on a drawn slope STEEP a square (60 degrees)
const STEEP = 0.87;
/** A climb: m from foot to edge, least and most; over HIGH only where a wall or a pipe is under it */
const RISE = [0.5, 7.6];
const HIGH = 2.6;
/** m2 of roof that one more way up is made for, past the first two */
const PER_WAY = 90;
/**
 * m between a patch's two ways at least (half as far as it is wide, where that is less; half as much on one of fewer than SMALL
 * squares): a hand's breadth apart they are one, and one player holds both. As far as FAR they count as nearer together
 * than one would like.
 */
const APART = 3;
const SMALL = 40;
const FAR = 9;

const BOUNDS = loadBounds(read('shared/bounds.json'));
const WAYS = read('shared/roofways.json');
const asked = opt('arenas', ARENAS.map((a) => a.id).filter((id) => id !== 'bungalow').join(',')).split(',');
const keep = opt('keep', '');
if (keep && !existsSync(keep)) mkdirSync(keep, { recursive: true });

/**
 * Runs in the page: the floors at each sample of one column of the area, from the top down: [cm, slope, open]. `slope`: a
 * drawn roof or a block's slope, no step; `open`: bits for +x, -x, +z, -z where a body as high as that floor passes on to the
 * next square (no wall, nothing over it).
 */
const COLUMN = `(x, z0, nz, step) => {
  const w = briel.world, out = [];
  const slopes = (x, z, y) => [[0.1, 0], [0, 0.1]].some(([dx, dz]) => {
    const a = w.groundAt(x + dx, z + dz, y + 0.22, 0).y - y, b = w.groundAt(x - dx, z - dz, y + 0.22, 0).y - y;
    return Math.abs(a) < 0.2 && Math.abs(b) < 0.2 && Math.max(Math.abs(a), Math.abs(b)) > 0.02;
  });
  const open = (x, z, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((bits, [dx, dz], i) => {
    for (const d of [0.17, 0.34]) {
      const mx = x + dx * d, mz = z + dz * d, p = { x: mx, z: mz };
      w.resolve(p, y, 0.12, 0.5, 1.6);
      if (Math.hypot(p.x - mx, p.z - mz) > 0.1 || w.ceilingAbove(mx, mz, 0.05, y + 0.5, y + 1.5) !== null) return bits;
    }
    return bits | (1 << i);
  }, 0);
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * step, base = w.groundAt(x, z, -100, 0).y, list = [];
    let feet = 200;
    for (let n = 0; n < 24 && list.length < 6; n++) {
      const g = w.groundAt(x, z, feet, 0), y = g.y;
      if (y > feet + 1e-6) { feet -= 0.5; if (feet < base) break; continue; }
      const p = { x, z };
      w.resolve(p, y, 0.12, 0.5, 1.8);
      if (Math.hypot(p.x - x, p.z - z) <= 0.25 && w.ceilingAbove(x, z, 0.12, y + 0.5, y + 1.75) === null && !w.roofBlocks(x, z, y, 0.5, 1.8)) {
        const r = w.roofs.sample(x, z) ? w.roofs.floor : null;
        list.push([Math.round(y * 100), (typeof r === 'number' && Math.abs(r - y) < 0.02) || slopes(x, z, y) ? 1 : 0, open(x, z, y)]);
      }
      if (y <= base + 0.01) break;
      feet = y - 0.05;
    }
    out.push([Math.round(base * 100), list]);
  }
  return out;
}`;

/**
 * Runs in the page: whether a player put at each [x, y, z] stays standing there for as long as it takes to look round (1), or is
 * pushed off or slides down (0: a player passes over it, nobody holds it).
 */
const STANDS = `(list) => list.map(([x, y, z]) => {
  briel.teleport(x, z, y + 0.04, 0, 0);
  const p = briel.press({}, 0.7);
  return Math.hypot(p.x - x, p.z - z) < 0.3 && Math.abs(p.feet - y) < 0.2 ? 1 : 0;
})`;

/**
 * Runs in the page: for each [x, y, z, ox, oz, gy] (a place up there, roughly the way out over the edge, the height of what
 * is under it) the edge: [r, a, h, wall, rooms]: m from the place to it, the angle it faces, its height, whether a wall
 * stands under it, and where there is room to stand below ([m out from it, height], nothing over the head all the way up).
 * Null: no edge there. An edge is a drop at once, or a slope too steep to walk (WALK down in EDGE_M).
 */
const EDGES = `(list) => {
  const w = briel.world, at = (x, z, y) => w.groundAt(x, z, y, 0).y;
  const march = (x, y, z, a) => {
    const dx = Math.cos(a), dz = Math.sin(a);
    let was = y;
    const past = [];
    for (let r = 0.04; r <= 1.5; r += 0.04) {
      const g = at(x + dx * r, z + dz * r, was + 0.3);
      if (g < was - 0.45) {
        let lo = r - 0.04, hi = r;
        for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2; if (at(x + dx * m, z + dz * m, was + 0.3) < was - 0.45) hi = m; else lo = m; }
        return [(lo + hi) / 2, was];
      }
      if (past.length >= 6 && past[past.length - 6] - g > 0.5) return [r - 0.24, past[past.length - 6]];
      if (g > was + 0.29) return null;
      past.push(g);
      was = g;
    }
    return null;
  };
  return list.map(([x, y, z, ox, oz, gy]) => {
    const a0 = Math.atan2(oz, ox);
    let best = null;
    const look = (a) => { const m = march(x, y, z, a); if (m && (!best || m[0] < best[0] - 1e-4)) best = [m[0], a, m[1]]; };
    for (let k = -5; k <= 5; k++) look(a0 + k * 0.15);
    if (!best) return null;
    for (const s of [0.06, 0.025]) { const b = best[1]; look(b - s); look(b + s); }
    const [r, a, h] = best, dx = Math.cos(a), dz = Math.sin(a);
    // A wall under it: something to hold on to on the way up.
    const mid = gy + Math.max(0.3, (h - gy) * 0.5), p = { x: x + dx * (r + 0.1), z: z + dz * (r + 0.1) }, q = { ...p };
    w.resolve(p, mid, 0.55, 0.1, 0.5);
    const wall = Math.hypot(p.x - q.x, p.z - q.z) > 0.02 ? 1 : 0;
    // Room to stand under it, and nothing over that place up to the edge and a head over it.
    const rooms = [];
    for (const out of [0.42, 0.55, 0.7, 0.9, 1.1, 1.3]) {
      const fx = x + dx * (r + out), fz = z + dz * (r + out), g = at(fx, fz, h - 0.4);
      if (Math.abs(g - gy) > 0.45) continue;
      const s = { x: fx, z: fz };
      w.resolve(s, g, 0.22, 0.4, 1.7);
      if (Math.hypot(s.x - fx, s.z - fz) > 0.03 || w.ceilingAbove(fx, fz, 0.1, g + 0.5, h + 1.6) !== null) continue;
      rooms.push([out, g]);
    }
    return [r, a, h, wall, rooms];
  });
}`;

// ---------------------------------------------------------------- the page

let page = null;
async function open() {
  if (page) return page;
  if (args.includes('--off')) throw new Error('--off: not all of it is kept, a page is needed');
  const b = await launch({ port: Number(opt('port', 15242)), width: 960, height: 540 });
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.playMode','explore');localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.spawn','church')" });
  await startGame(b, opt('url', 'http://localhost:5173/'), { village: true, noAsk: true });
  page = { b, at: null };
  return page;
}
/** The page over a place, once no more roofs come in with its tiles, and the church is open: a solid block until its rooms come. */
async function over(id, x, z) {
  const p = await open();
  if (p.at === id) return p.b;
  await p.b.evaluate(`briel.teleport(${x}, ${z}, 30, 0, 0), 0`);
  for (let last = -1, same = 0, i = 0; same < 6 && i < 60; i++) {
    const n = await p.b.evaluate('briel.world.roofs.count');
    same = n === last ? same + 1 : 0;
    last = n;
    await p.b.sleep(500);
  }
  if (id === 'church') await p.b.waitFor('!!briel.church()?.installed', 120000);
  p.at = id;
  return p.b;
}
/** What `make` gives, or what it gave the last time (--keep). */
async function kept(name, make) {
  const file = keep && `${keep}/${name}.json`;
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const v = await make();
  if (file) writeFileSync(file, JSON.stringify(v));
  return v;
}

// ---------------------------------------------------------------- one place

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const p3 = (p) => p.map(r3);

/** Whether `k` parts of the way that are all different lead from region `r` to `root` over the links (`links`: [a, b]). */
function ways(r, root, links, k = 2) {
  if (r === root) return k;
  const used = new Int8Array(links.length); // 1 taken from a to b, -1 from b to a
  const at = new Map();
  links.forEach(([a, b], i) => [a, b].forEach((q) => at.set(q, [...(at.get(q) ?? []), i])));
  let found = 0;
  for (; found < k; found++) {
    const from = new Map([[r, null]]);
    const queue = [r];
    for (let h = 0; h < queue.length && !from.has(root); h++) {
      for (const i of at.get(queue[h]) ?? []) {
        const [a, b] = links[i];
        const dir = a === queue[h] ? 1 : -1;
        const to = dir > 0 ? b : a;
        if (used[i] === dir || from.has(to)) continue;
        from.set(to, [queue[h], i, dir]);
        queue.push(to);
      }
    }
    if (!from.has(root)) break;
    for (let q = root; from.get(q); q = from.get(q)[0]) {
      const [, i, dir] = from.get(q);
      used[i] = used[i] === -dir ? 0 : dir;
    }
  }
  return found;
}

async function place(id) {
  const arena = arenaOf(id), edge = arenaEdge(arena, BOUNDS);
  const [cx, cz] = arena.center ?? [(edge.minX + edge.maxX) / 2, (edge.minZ + edge.maxZ) / 2];
  const x0 = Math.floor(edge.minX) - 1 + STEP / 2, z0 = Math.floor(edge.minZ) - 1 + STEP / 2;
  const nx = Math.ceil((edge.maxX + 1 - x0) / STEP) + 1, nz = Math.ceil((edge.maxZ + 1 - z0) / STEP) + 1;

  // 1. Every floor there, as the page has it.
  const cols = await kept(`${id}_floors3`, async () => {
    const b = await over(id, cx, cz), out = [];
    for (let i = 0; i < nx; i += 8) out.push(...(await b.evaluate(`[${Array.from({ length: Math.min(8, nx - i) }, (_, k) => k + i).join(',')}].map((i) => (${COLUMN})(${x0} + i * ${STEP}, ${z0}, ${nz}, ${STEP}))`)));
    return out;
  });
  const F = []; // { i, j, x, z, y, base, drawn, open }
  const at = new Map(); // square -> its floors, from the top down
  cols.forEach((col, i) => col.forEach(([base, list], j) => {
    const x = x0 + i * STEP, z = z0 + j * STEP;
    // Of two floors less than half a metre apart one stands on the upper one.
    if (list.length && edge.inside(x, z)) at.set(i * nz + j, list.filter(([cm], n) => !n || list[n - 1][0] - cm >= 100 * WALK).map(([cm, drawn, open]) => F.push({ i, j, x, z, y: cm / 100, base: base / 100, drawn, open }) - 1));
  }));
  const floorsAt = (i, j) => (i < 0 || j < 0 || j >= nz ? [] : at.get(i * nz + j) ?? []);

  // 2. What the horde reaches without the roofs, and what a player gets at from there.
  const { lofts: _, ...bare } = ZOMBIE_NAVS.optsOf(arena);
  const nav0 = navOn(navBase(bare), []);
  const spots = ZOMBIE_NAVS.spotsOf(arena, nav0.spawnSpots());
  const reachOf = (nav) => {
    const horde = new Horde(nav, spots);
    return (f) => !!horde.reachOf({ name: 'p', x: f.x, y: f.y, z: f.z })?.ok;
  };
  const ok0 = F.map(reachOf(nav0));
  const mine = id === 'church' ? wayClimbs(WAYS) : [];
  const got = new Uint8Array(F.length), queue = [], came = new Int32Array(F.length).fill(-1);
  const start = (k) => k !== undefined && !got[k] && (got[k] = queue.push(k) > 0 ? 1 : 0);
  ok0.forEach((o, k) => o && start(k));
  const nearest = ([x, y, z], far = 1.5) => {
    let best, d = far;
    F.forEach((f, k) => {
      const e = Math.hypot(f.x - x, f.y - y, f.z - z);
      if (e < d) [best, d] = [k, e];
    });
    return best;
  };
  for (const c of mine) start(nearest(c.b));
  if (id === 'church') for (const r of WAYS.ropes) [[r.a[0], r.decks[0], r.a[2]], [r.b[0], r.decks[1], r.b[2]]].forEach((p) => start(nearest(p)));
  const top = (i, j) => Math.max(-Infinity, ...floorsAt(i, j).map((k) => F[k].y));
  /** Whether nothing stands in the way out of floor `f` towards (di, dj): the higher of two decides, one goes up first and then over. */
  const out = (f, di, dj) => (di && f.open & (di > 0 ? 1 : 2) ? true : !!(dj && f.open & (dj > 0 ? 4 : 8)));
  const R = Math.ceil(DROP_LEAP / STEP);
  for (let h = 0; h < queue.length; h++) {
    const a = F[queue[h]];
    for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++) {
      const d = Math.hypot(di, dj) * STEP;
      if (!d || d > DROP_LEAP) continue;
      for (const k of floorsAt(a.i + di, a.j + dj)) {
        if (got[k]) continue;
        const up = F[k].y - a.y, near = Math.max(Math.abs(di), Math.abs(dj)) === 1;
        if (near ? up > PULL_UP : up > (d <= 1.5 ? PULL_UP : WALK) || d > (up <= -1.5 ? DROP_LEAP : LEAP)) continue;
        if (near ? !(up > 0 ? out(F[k], -di, -dj) : out(a, di, dj)) : !out(a, di, dj) || !out(F[k], -di, -dj)) continue;
        // With another floor over it one gets in from the side only, never past a corner.
        if (floorsAt(F[k].i, F[k].j).some((q) => F[q].y > F[k].y)) {
          const [ax, az] = [Math.abs(di), Math.abs(dj)];
          if ((near && di && dj) || (ax >= az && !out(F[k], -di, 0)) || (az >= ax && !out(F[k], 0, -dj))) continue;
          // With a leap: over a square beside it with nothing up there (else it is a hollow in a wall).
          const n = Math.max(ax, az);
          if (!near && top(a.i + Math.round((di * (n - 1)) / n), a.j + Math.round((dj * (n - 1)) / n)) > F[k].y + WALK) continue;
        }
        // Down there one lands on the highest floor under one, not on what is inside the house: in under another floor only
        // where there is room for a body between that one and what one comes over last.
        if (up <= WALK) {
          const n = Math.max(Math.abs(di), Math.abs(dj));
          const last = near ? a.y : Math.max(F[k].y, top(a.i + Math.round((di * (n - 1)) / n), a.j + Math.round((dj * (n - 1)) / n)));
          if (floorsAt(a.i + di, a.j + dj).some((q) => F[q].y > F[k].y && F[q].y < last + 1.8)) continue;
        }
        if (!near) {
          const n = Math.ceil(d / STEP);
          let shut = false;
          // (A square with no floor at all is solid: a wall.)
          for (let s = 1; s < n && !shut; s++) {
            const t = top(a.i + Math.round((di * s) / n), a.j + Math.round((dj * s) / n));
            shut = t === -Infinity || t > Math.max(a.y, F[k].y) + 1.2;
          }
          if (shut) continue;
        }
        got[k] = 1;
        came[k] = queue[h];
        queue.push(k);
      }
    }
  }
  // The patches: floors that join on foot and that the grid hasn't got. Those the horde reaches all of already stay out.
  const has = F.map((f) => {
    const k = nav0.locate(f.x, f.y, f.z, WALK);
    return k >= 0 && Math.abs(nav0.y(k, f.x, f.z) - f.y) <= WALK;
  });
  const joins = (a, b) => Math.abs(a.y - b.y) <= (a.drawn && b.drawn ? STEEP : WALK);
  const patch = new Int32Array(F.length).fill(-1);
  const patches = [];
  F.forEach((f, s) => {
    if (!got[s] || patch[s] >= 0 || has[s] || f.y - f.base < WALK) return;
    const own = [s];
    patch[s] = patches.length;
    for (let h = 0; h < own.length; h++) {
      const a = F[own[h]];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const k of floorsAt(a.i + di, a.j + dj)) {
        if (patch[k] >= 0 || !got[k] || has[k] || F[k].y - F[k].base < WALK || !joins(a, F[k]) || !(F[k].y > a.y ? out(F[k], -di, -dj) : out(a, di, dj))) continue;
        patch[k] = patches.length;
        own.push(k);
      }
    }
    patches.push(own);
  });
  // With them those the players' ways start from and lead to: a crate's top is no base, but it is on the way up.
  const by = (own) => mine.some((c) => c.kind !== 'rope' && [c.a, c.b].some(([x, y, z]) => own.some((k) => Math.hypot(F[k].x - x, F[k].z - z) < 0.8 && Math.abs(F[k].y - y) < 0.5)));
  const wanted = patches.filter((own) => own.some((k) => !ok0[k]) || by(own));
  /** The highest floor lower than `u` at the square (di, dj) from it, with nothing between it and the edge; undefined: none. */
  const below = (u, di, dj) => {
    const list = floorsAt(u.i + di, u.j + dj), l = list.find((q) => F[q].y < u.y - RISE[0]);
    return l === undefined || list.some((q) => F[q].y >= u.y - RISE[0] && F[q].y < u.y + 1.7) ? undefined : l;
  };
  const ROUND = [-2, -1, 0, 1, 2].flatMap((di) => [-2, -1, 0, 1, 2].map((dj) => [di, dj])).filter(([di, dj]) => (di || dj) && Math.hypot(di, dj) <= 2.1);
  // And those one climbs over on the way: low eaves the horde claws up at from the ground already, with a ridge behind them.
  for (let q = 0; q < wanted.length; q++) {
    const hang = new Set();
    for (const k of wanted[q]) for (const [di, dj] of ROUND) {
      const l = below(F[k], di, dj);
      if (l !== undefined && !has[l] && patch[l] >= 0) hang.add(patch[l]);
    }
    for (const p of hang) if (!wanted.includes(patches[p])) wanted.push(patches[p]);
  }
  /** The sides of floor `f` with a wall between it and the floor beside it (bits as in `open`): the higher of the two says so, on one level either. */
  const shutOf = (f) => [[1, 0, 1, 2], [-1, 0, 2, 1], [0, 1, 4, 8], [0, -1, 8, 4]].reduce((bits, [di, dj, own, other]) => {
    const g = floorsAt(f.i + di, f.j + dj).map((k) => F[k]).sort((p, q) => Math.abs(p.y - f.y) - Math.abs(q.y - f.y))[0];
    if (!g || Math.abs(g.y - f.y) > STEEP) return bits;
    return (g.y < f.y + 0.05 && !(f.open & own)) || (g.y > f.y - 0.05 && !(g.open & other)) ? bits | own : bits;
  }, 0);
  const cells = wanted.flat().map((k) => ({ i: F[k].i, j: F[k].j, y: F[k].y, drawn: F[k].drawn, shut: shutOf(F[k]), k }));
  const packed = packLofts(cells, x0 - STEP / 2, z0 - STEP / 2);

  // 3. The grid with those floors and no way up yet; where each patch ends over something lower.
  const nav1 = navOn(navBase({ ...bare, lofts: { ...unpackLofts(packed), climbs: [] } }), []);
  const nav1m = navOn(navBase({ ...bare, lofts: { ...unpackLofts(packed), climbs: mine } }), []);
  // The ground most of them come out on: a closed garden with a spot or two in it is none to climb up from.
  const root = new Map();
  for (const s of spots) root.set(nav1.region(s.node), (root.get(nav1.region(s.node)) ?? 0) + 1);
  const street = [...root].sort((a, b) => b[1] - a[1])[0][0];
  const reg = (k) => nav1.region(k);
  const nodeOf = (f) => {
    const k = nav1.locate(f.x, f.y, f.z, 0.1);
    return k >= 0 && Math.abs(nav1.y(k, f.x, f.z) - f.y) < 0.35 ? k : -1;
  };
  // With them the floors the grid has and the horde never came to (a balcony, a platform), where a player does.
  // And the pile a way of the players' own starts from, however low: they have to get onto the crates to go on up from there.
  const loft = new Set(wanted.flat());
  const piles = new Set(nav1m.ways.map((w) => reg(w.a)));
  got.forEach((g, k) => {
    if (!g || !has[k]) return;
    const q = nodeOf(F[k]);
    if (q < 0 || reg(q) === street) return;
    if (piles.has(reg(q)) || (!ok0[k] && F[k].y - F[k].base >= 1)) loft.add(k);
  });
  const cand = [];
  for (const k of loft) {
    const u = F[k], nu = nodeOf(u);
    if (nu < 0) continue;
    for (const [di, dj] of ROUND) {
      const l = below(u, di, dj);
      if (l === undefined) continue;
      const g = F[l], rise = u.y - g.y, ng = nodeOf(g);
      if (rise > RISE[1] || ng < 0 || reg(ng) === reg(nu)) continue;
      // No other roof in between, two squares off.
      if (Math.max(Math.abs(di), Math.abs(dj)) === 2 && top(u.i + Math.round(di / 2), u.j + Math.round(dj / 2)) > u.y + 0.3) continue;
      cand.push({ u, g, nu, ng, ru: reg(nu), rg: reg(ng), rise, d: Math.hypot(di, dj), ox: di, oz: dj });
    }
  }
  // One a metre along an edge is enough to choose from: the nearest foot first.
  cand.sort((p, q) => p.d - q.d || p.rise - q.rise);
  const seen = new Map(), few = [];
  for (const c of cand) {
    const key = `${c.ru}:${c.rg}:${Math.floor(c.u.x)}:${Math.floor(c.u.z)}`;
    if ((seen.get(key) ?? 0) >= 2) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
    few.push(c);
  }
  const asks = few.map((c) => [c.u.x, c.u.y, c.u.z, c.ox, c.oz, c.g.y]);
  // (Each answer kept by its question: with other candidates only the new ones are asked.)
  const file = keep && `${keep}/${id}_edges_${createHash('sha256').update(EDGES).digest('hex').slice(0, 8)}.json`;
  const known = new Map(file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []);
  const fresh = asks.filter((a) => !known.has(JSON.stringify(a)));
  if (fresh.length && args.includes('--off')) say(`  ${fresh.length} edges of ${asks.length} never measured: left out`);
  else if (fresh.length) {
    const b = await over(id, cx, cz);
    for (let i = 0; i < fresh.length; i += 40) {
      const part = fresh.slice(i, i + 40);
      (await b.evaluate(`(${EDGES})(${JSON.stringify(part)})`)).forEach((e, n) => known.set(JSON.stringify(part[n]), e));
    }
    if (file) writeFileSync(file, JSON.stringify([...known]));
  }
  const edges = asks.map((a) => known.get(JSON.stringify(a)));
  const able = [];
  const why = new Map(); // region -> why its edges fell away (--why)
  const no = (c, what) => {
    if (!why.has(c.ru)) why.set(c.ru, {});
    why.get(c.ru)[what] = (why.get(c.ru)[what] ?? 0) + 1;
  };
  few.forEach((c, i) => {
    const e = edges[i];
    if (!e) return no(c, 'no edge');
    const [r, a, h, wall, rooms] = e;
    if (!rooms.length) return no(c, 'no room under it');
    const nxo = Math.cos(a), nzo = Math.sin(a);
    const ex = c.u.x + nxo * r, ez = c.u.z + nzo * r;
    // Both ends on floors of the grid that join what the candidate joins: the nearest to the edge that do.
    let foot = null, stand = null;
    for (const [out, g] of rooms) {
      const p = [ex + nxo * out, g, ez + nzo * out], k = nav1.locate(p[0], g, p[2], 0.45);
      if (k < 0 || reg(k) !== c.rg || Math.abs(nav1.y(k, p[0], p[2]) - g) > 0.45) continue;
      foot = p;
      break;
    }
    if (!foot) return no(c, 'its foot on no floor');
    for (const m of [0.5, 0.35, 0.7, 0.9, 0.2]) {
      const p = [ex - nxo * m, 0, ez - nzo * m], k = nav1.locate(p[0], h + 0.4 + m * 0.5, p[2], 0.3);
      if (k < 0 || reg(k) !== c.ru) continue;
      p[1] = nav1.y(k, p[0], p[2]);
      if (Math.abs(p[1] - h) > 0.4 + m) continue;
      stand = p;
      break;
    }
    // A small place (a wall's top): its middle.
    if (!stand && Math.abs(nav1.y(c.nu) - h) < 0.6) stand = [nav1.px(c.nu), nav1.y(c.nu), nav1.pz(c.nu)];
    if (!stand) return no(c, 'no floor over it');
    const gy = foot[1], rise = h - gy;
    if (rise < 0.45 || rise > RISE[1]) return no(c, 'too low or too high');
    if (rise > HIGH && !wall) return no(c, 'high and no wall under it');
    able.push({ kind: rise > 2.3 ? 'gutter' : 'hop', a: foot, e: [ex, h, ez], b: stand, rise, wall, ru: c.ru, rg: c.rg, ...(rise <= 3.2 ? { big: 1 } : {}) });
  });

  // 4. The ways: the players' own first, then climbs until every patch has two that share nothing.
  const chosen = [];
  // (Their ends as high as the floor there is in the grid: on a slope a player steps off at another place than one of its squares.)
  const onto = (p, k) => [p[0], nav1.y(k, p[0], p[2]), p[2]];
  for (const c of mine) {
    const w = nav1m.ways.find((q) => q.c.spec.id === c.id);
    if (w) chosen.push({ ...c, ...(c.kind === 'bridge' ? {} : { a: onto(c.a, w.a), b: onto(c.b, w.b) }), ru: reg(w.b), rg: reg(w.a) });
    else if (c.kind !== 'rope') say(`  ${c.id}: no floor at its foot or its head`);
  }
  const ropes = mine.filter((c) => c.kind === 'rope');
  const size = new Map(); // region -> squares of the wanted patches in it
  for (const k of loft) {
    const q = nodeOf(F[k]);
    if (q >= 0) size.set(reg(q), (size.get(reg(q)) ?? 0) + 1);
  }
  const regions = [...size.keys()].filter((r) => r !== street).sort((a, b) => size.get(b) - size.get(a));
  const mid = (c) => c.e ?? [(c.a[0] + c.b[0]) / 2, 0, (c.a[2] + c.b[2]) / 2];
  const span = new Map(); // region -> [x0, x1, z0, z1] of its squares
  for (const k of loft) {
    const q = nodeOf(F[k]);
    if (q < 0) continue;
    const b = span.get(reg(q)) ?? [Infinity, -Infinity, Infinity, -Infinity];
    span.set(reg(q), [Math.min(b[0], F[k].x), Math.max(b[1], F[k].x), Math.min(b[2], F[k].z), Math.max(b[3], F[k].z)]);
  }
  const wide = (r) => {
    const b = span.get(r);
    return b ? Math.hypot(b[1] - b[0], b[3] - b[2]) + 2 * STEP : Infinity;
  };
  const off = (c, o) => Math.hypot(mid(c)[0] - mid(o)[0], mid(c)[2] - mid(o)[2]);
  /** Two ways between the same two that lie so near together that they are one. */
  const apart = (r) => Math.min(size.get(r) < SMALL ? APART / 2 : APART, wide(r) / 2);
  const twins = (c, o) => ((c.ru === o.ru && c.rg === o.rg) || (c.ru === o.rg && c.rg === o.ru)) && off(c, o) < Math.min(apart(c.ru), apart(c.rg));
  const links = () => {
    const l = [];
    for (const c of chosen) if (!l.some((o) => twins(o, c))) l.push(c);
    return l.map((c) => [c.ru, c.rg]);
  };
  const cost = (c) => {
    let s = climbTime(c) + (c.rise > 3.6 ? (c.rise - 3.6) * 2.5 : 0) + (c.rise > HIGH && !c.wall ? 8 : 0) + (c.rg === street ? 0 : 1.5);
    for (const o of chosen) {
      const d = Math.hypot(mid(o)[0] - c.e[0], mid(o)[2] - c.e[2]);
      if (d < 9) s += (9 - d) * (o.ru === c.ru || o.rg === c.ru ? 1.4 : 0.4);
    }
    return s;
  };
  const add = (list) => {
    let best = null, bs = Infinity;
    for (const c of list) {
      const s = cost(c);
      if (s < bs) [best, bs] = [c, s];
    }
    if (best) {
      chosen.push(best);
      able.splice(able.indexOf(best), 1);
    }
    return best;
  };
  // Where a player stays standing, by the page (asked once each; --off: what was never asked counts as such a place).
  const held = new Map(keep && existsSync(`${keep}/${id}_stands.json`) ? JSON.parse(readFileSync(`${keep}/${id}_stands.json`, 'utf8')) : []);
  const place = (k) => JSON.stringify([F[k].x, F[k].y, F[k].z]);
  const real = async (list) => {
    const ask = list.filter((k) => !held.has(place(k)));
    if (ask.length && args.includes('--off')) say(`  ${ask.length} squares never tried by a player: counted`);
    else if (ask.length) {
      const b = await over(id, cx, cz);
      for (let i = 0; i < ask.length; i += 100) {
        const part = ask.slice(i, i + 100);
        (await b.evaluate(`(${STANDS})(${JSON.stringify(part.map((k) => [F[k].x, F[k].y, F[k].z]))})`)).forEach((v, n) => held.set(place(part[n]), v));
      }
      if (keep) writeFileSync(`${keep}/${id}_stands.json`, JSON.stringify([...held]));
    }
    return list.filter((k) => held.get(place(k)) !== 0);
  };
  /** The patches with two ways of their own, and what is still more than 1 m up and out of a zombie's reach from any of those and the ground. */
  const rich = () => new Set([street, ...regions.filter((r) => ways(r, street, links()) >= 2)]);
  const poorly = () => {
    const ok = rich();
    return F.map((f, k) => k).filter((k) => got[k] && F[k].y - F[k].base >= 1 && !ok0[k] && !nav1.seed(F[k].x, F[k].y, F[k].z, (q, x, z, gap) => ok.has(reg(q)) && (!gap || (gap <= 1.1 && nav1.reach(x, nav1.y(q, x, z) + 1.3, z, F[k].x, F[k].y + 1, F[k].z)))));
  };
  /**
   * For patch `r` the cheapest climbs that give it two ways down to the street that share none: chosen. Over other patches too, but
   * that counts for more: a second way that leads round over the next house and a rope bridge is none for those who stand
   * at the foot of the first.
   */
  const chain = (r) => {
    const round = (c) => (c.ru === r || c.rg === r ? 0 : 5);
    const all = [...chosen.map((c) => ({ c, a: c.ru, b: c.rg, s: climbTime(c) * 0.5 + round(c) })), ...able.map((c) => ({ c, a: c.ru, b: c.rg, s: cost(c) + round(c), fresh: true }))];
    const used = new Int8Array(all.length);
    const more = new Float32Array(all.length); // the second way: well away from the first
    for (let n = 0; n < 2; n++) {
      if (n) {
        const first = all.filter((e, q) => used[q]);
        all.forEach((e, q) => {
          if (!used[q]) for (const o of first) more[q] += twins(e.c, o.c) ? Infinity : Math.max(0, FAR - off(e.c, o.c)) * 1.5;
        });
      }
      const far = new Map([[r, 0]]), from = new Map();
      for (let again = true, i = 0; again && i < 60; i++) {
        again = false;
        all.forEach((e, q) => {
          for (const [p, to, dir] of [[e.a, e.b, 1], [e.b, e.a, -1]]) {
            if (used[q] === dir || !far.has(p)) continue;
            const s = far.get(p) + (used[q] === -dir ? -e.s : e.s + more[q]);
            if (s < (far.get(to) ?? Infinity) - 1e-9 && to !== r) far.set(to, s), from.set(to, [p, q, dir]), (again = true);
          }
        });
      }
      if (!far.has(street)) break;
      for (let to = street; to !== r; to = from.get(to)[0]) {
        const [, q, dir] = from.get(to);
        used[q] = used[q] === -dir ? 0 : dir;
      }
    }
    all.forEach((e, q) => {
      if (used[q] && e.fresh) chosen.push(e.c), able.splice(able.indexOf(e.c), 1);
    });
  };
  // The large ones first; then only those with a place left that no zombie on another patch gets at.
  for (const r of regions) if (size.get(r) >= 12) chain(r);
  for (const tried = new Set(); ; ) {
    const need = [...new Set((await real(poorly())).map((k) => nodeOf(F[k])).filter((q) => q >= 0).map(reg))].filter((r) => r !== street && !tried.has(r));
    if (!need.length) break;
    // Again after each: one patch with its ways often serves those beside it.
    for (const r of need.sort((a, b) => (size.get(b) ?? 0) - (size.get(a) ?? 0)).slice(0, Math.max(4, need.length >> 1))) {
      tried.add(r);
      if (ways(r, street, links()) < 2) chain(r);
    }
  }
  // The crates under a way of the players' own: their first top is lower than what counts as up there, and still a step too high.
  for (const r of piles) if (size.has(r) && ways(r, street, links()) < 2) chain(r);
  const less = await real(poorly()); // squares with fewer than two ways
  // A large one: more of them, from the street if it can be, where it is furthest to the next. (One from a closed garden is none.)
  for (const r of regions) {
    const want = 2 + Math.min(3, Math.floor(size.get(r) / 4 / PER_WAY)), all = links();
    const open = new Set([street, ...regions.filter((q) => q !== r && ways(q, street, all, 1))]);
    const up = (c) => c.ru === r && c.kind !== 'bridge' && open.has(c.rg);
    for (let have = chosen.filter(up).length; have < want; have++) {
      const free = able.filter((c) => up(c) && chosen.every((o) => Math.hypot(mid(o)[0] - c.e[0], mid(o)[2] - c.e[2]) > 6)), low = free.filter((c) => c.rg === street);
      if (!add(low.length ? low : free)) break;
    }
  }

  // A closed garden a player gets into and no zombie walks into: over the roof beside it and down there, by two ways if it can be.
  const yards = new Map();
  got.forEach((g, k) => {
    const q = g && has[k] ? nodeOf(F[k]) : -1;
    if (q < 0 || reg(q) === street || size.has(reg(q))) return;
    if (!yards.has(reg(q))) yards.set(reg(q), []);
    yards.get(reg(q)).push(k);
  });
  for (const [r, l] of yards) {
    if (l.length < 8) continue; // a gap behind a hedge
    let n = 0;
    for (; n < 2; n++) {
      const all = links(), on = new Set(regions.filter((q) => ways(q, street, all, 1)));
      if (!add(able.filter((c) => c.rg === r && on.has(c.ru) && chosen.every((o) => off(o, c) > APART)))) break;
    }
    const f = F[l[l.length >> 1]];
    say(`  a closed garden of ${l.length / 4} m2 at ${f.x}, ${f.z}: ${n} ways down into it`);
  }

  if (args.includes('--at')) {
    const [x, z] = opt('at').split(',').map(Number);
    const k = nav1.locate(x, 60, z), r = k >= 0 ? reg(k) : -1;
    say(`  at ${x}, ${z}: patch ${r}, ${(size.get(r) ?? 0) / 4} m2, ${r2(wide(r))} m across, ${ways(r, street, links())} ways`);
    const line = (c) => `    ${c.id ?? c.kind} from ${c.rg === street ? 'the ground' : c.rg} to ${c.ru === street ? 'the ground' : c.ru} at ${mid(c).map((v) => r2(v)).join(' ')}, ${r2(c.rise ?? 0)} m${c.wall ? '' : ', no wall'}`;
    for (const c of chosen) if (c.ru === r || c.rg === r) say(line(c));
    say('   not taken:');
    for (const c of able.filter((q) => q.ru === r || q.rg === r).sort((p, q) => cost(p) - cost(q)).slice(0, 30)) say(`${line(c)}, ${r2(cost(c))}`);
    say(`   fell away: ${JSON.stringify(why.get(r) ?? {})}`);
  }

  // Of the patches no way leads up to: without the squares no player stays standing on (the ledge of a wall they slide off).
  const joinedUp = links(), led = new Set([...new Set(chosen.flatMap((c) => [c.ru, c.rg]))].filter((r) => ways(r, street, joinedUp, 1))), regOf = (c) => reg(nodeOf(F[c.k]));
  const scraps = cells.filter((c) => nodeOf(F[c.k]) >= 0 && regOf(c) !== street && !led.has(regOf(c)));
  const firm = new Set(await real(scraps.map((c) => c.k))), stays = new Set(scraps.filter((c) => firm.has(c.k)).map(regOf));
  const drop = new Set(scraps.filter((c) => !firm.has(c.k))), gone = new Set(scraps.map(regOf).filter((r) => !stays.has(r)));
  const used = packLofts(cells.filter((c) => !drop.has(c)), x0 - STEP / 2, z0 - STEP / 2);
  const climbs = [...chosen.filter((c) => !gone.has(c.ru) && !gone.has(c.rg)), ...ropes].map((c, i) => ({ id: c.id ?? `${c.kind}${i + 1}`, kind: c.kind, a: p3(c.a), ...(c.e ? { e: p3(c.e) } : {}), b: p3(c.b), ...(c.line ? { line: c.line.map(p3) } : {}), ...(c.rung ? { rung: c.rung, first: r3(c.first), made: c.made } : {}), ...(c.big ? { big: 1 } : {}) }));

  // What is left out of reach with all of it in.
  const nav2 = navOn(navBase({ ...bare, lofts: { ...unpackLofts(used), climbs } }), []);
  const reach = reachOf(nav2);
  const slid = F.map((f, k) => k).filter((k) => got[k] && F[k].y - F[k].base >= 1 && !reach(F[k])), left = (await real(slid)).map((k) => F[k]);
  const before = F.filter((f, k) => got[k] && f.y - f.base >= 1 && !ok0[k]).length / 4;
  const kinds = {};
  climbs.forEach((c) => (kinds[c.kind] = (kinds[c.kind] ?? 0) + 1));
  say(`${id}: ${F.length} floors, ${wanted.length} patches of ${r2((cells.length - drop.size) / 4)} m2 (${patches.length} in all), ${able.length} edges to climb over left of ${few.length}; ${climbs.length} ways ${JSON.stringify(kinds)}`);
  say(`  out of reach more than 1 m up: ${before} m2 before, ${left.length / 4} m2 now (and ${(slid.length - left.length) / 4} m2 on which no player stays standing); with fewer than two ways: ${less.length / 4} m2`);
  const heaps = new Map();
  for (const k of less) {
    const q = nodeOf(F[k]), r = q >= 0 ? reg(q) : -1;
    if (!heaps.has(r)) heaps.set(r, []);
    heaps.get(r).push(F[k]);
  }
  for (const [r, l] of [...heaps].sort((a, b) => b[1].length - a[1].length).slice(0, 14)) {
    const f = l[l.length >> 1];
    say(`    ${l.length / 4} m2 at ${f.x}, ${f.z}, ${r2(f.y - f.base)} m up: ${r < 0 ? 'no floor of the grid' : `${ways(r, street, links())} of 2 ways`}${args.includes('--why') && r >= 0 ? `; edges that fell away ${JSON.stringify(why.get(r) ?? 'none looked at')}, good ones ${able.filter((c) => c.ru === r || c.rg === r).length}` : ''}`);
  }
  if (args.includes('--why')) {
    // How a player gets at what is still out of reach: each heap's lowest step to it.
    const lost = F.map((f, k) => k).filter((k) => got[k] && F[k].y - F[k].base >= 1 && !reach(F[k])), of = new Set(lost);
    for (const k of lost.filter((q) => came[q] >= 0 && !of.has(came[q])).slice(0, 60)) {
      const f = F[k], a = F[came[k]];
      say(`    out of reach at ${f.x}, ${f.z}, ${r2(f.y - f.base)} m up (open ${f.open}): from ${a.x}, ${a.z}, ${r2(a.y - a.base)} m up (open ${a.open}), ${r2(f.y - a.y)} m up, ${r2(Math.hypot(f.x - a.x, f.z - a.z))} m over; floors there ${floorsAt(f.i, f.j).map((q) => r2(F[q].y - F[q].base)).join(' ')}`);
    }
  }
  const up = climbs.filter((c) => c.e && c.kind !== 'ladder' && c.kind !== 'rungs').map((c) => c.e[1] - c.a[1]);
  say(`  edges climbed over: ${[1.35, 2.3, 3.2, 3.6, 4.5, 6, 8].map((h, i, l) => `${up.filter((u) => u <= h && u > (l[i - 1] ?? 0)).length} up to ${h} m`).join(', ')}`);
  return { packed: used, climbs, left: left.map((f) => [f.x, f.y, f.z, r2(f.y - f.base)]) };
}

const LOFTS = new URL('shared/lofts.json', web), CLIMBS = new URL('shared/climbs.json', web);
const lofts = existsSync(LOFTS) ? JSON.parse(readFileSync(LOFTS, 'utf8')) : { _source: '', places: {} };
const climbs = existsSync(CLIMBS) ? JSON.parse(readFileSync(CLIMBS, 'utf8')) : { _source: '', places: {} };
lofts._source = 'tools/roofwalk.mjs: the floors on the roofs that the zombies walk on; run it again, never by hand';
climbs._source = 'tools/roofwalk.mjs: the ways the zombies climb between them; run it again, never by hand';
try {
  for (const id of asked) {
    const got = await place(id);
    lofts.places[id] = got.packed;
    climbs.places[id] = got.climbs;
    if (keep) writeFileSync(`${keep}/${id}_left.json`, JSON.stringify(got.left));
  }
  if (page) say('errors', page.b.logs.filter((l) => /^(error|exception)/i.test(l)).slice(0, 3).join(' | ').slice(0, 400) || 'none');
} finally {
  page?.b.close();
}
if (!args.includes('--dry')) {
  // A row a line: a change to one roof shows as that.
  const rows = (v) => Object.entries(v).map(([id, p]) => `    ${JSON.stringify(id)}: { "x0": ${p.x0}, "z0": ${p.z0}, "shut": ${JSON.stringify(p.shut)}, "rows": [\n${p.rows.map((r) => `      ${JSON.stringify(r)}`).join(',\n')}\n    ] }`).join(',\n');
  writeFileSync(LOFTS, `{\n  "_source": ${JSON.stringify(lofts._source)},\n  "places": {\n${rows(lofts.places)}\n  }\n}\n`);
  writeFileSync(CLIMBS, `{\n  "_source": ${JSON.stringify(climbs._source)},\n  "places": {\n${Object.entries(climbs.places).map(([id, l]) => `    ${JSON.stringify(id)}: [\n${l.map((c) => `      ${JSON.stringify(c)}`).join(',\n')}\n    ]`).join(',\n')}\n  }\n}\n`);
}
process.exit(0);
