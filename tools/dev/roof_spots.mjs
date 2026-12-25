// Where a player on foot can stand in a Zombies game and the horde can't get at them: roofs, sheds, walls, ledges, at every
// Zombies place. The base for giving those spots a way up for the zombies too (Yoshi, 25 Dec 2026: "Make sure the zombies
// also climb up on the roofs"), and the check afterwards that none is left.
//
// Three steps:
//   1. the page samples every floor with room over it, STEP metres apart, as its own player stands on them: the blocks and the
//      roofs as they are drawn (world/collision.ts, world/roofField.ts; the server has no drawn roofs);
//   2. here a player goes over them on foot from every spot the horde does reach: a step, a jump, pulling yourself up over an
//      edge, a leap over a gap (src/player.ts STEP_UP, JUMP_HEIGHT, MANTLE), rather too good at it than not;
//   3. each floor got at is put to the horde's own rule (shared/zombies.mjs Horde.reachOf) on the grid the server plays on
//      (server/game.mjs zombieGround).
// What is out of reach is grouped into spots: how large, how high, and the first way up onto it.
//
//   node tools/dev/roof_spots.mjs --url http://localhost:5527/ [--arenas church,house,...] [--port 15240] [--ways open]
//        [--least 0.5] [--out <file.json>]
// --url: a dev build (window.briel). --ways open: the ladders and ropes round the church count as ways up (shared/roofways.json).
// --least: m2, smaller spots are only counted. The bungalow plays on the house's grid, so `house` stands for both.
import { readFileSync, writeFileSync } from 'node:fs';
import { launch, startGame } from './cdp.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : d;
};
const STEP = 0.5; // m between two samples
const WALK_UP = 0.5; // m a step takes you up (STEP_UP)
const STEEP = 0.87; // m up over STEP on a roof of 60 degrees, the steepest walked (roofField.ts CLIMB_MAX)
const PULL_UP = 2.1; // m a jump and pulling yourself up take you (JUMP_HEIGHT + MANTLE.most)
const LEAP = 3; // m over a gap on one level; DROP_LEAP where it lands 1.5 m lower or more
const DROP_LEAP = 4.5;
const LEAST = Number(opt('least', 0.5));
const web = new URL('../../web/', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, web), 'utf8'));

const say = console.log;
console.log = () => {}; // the server's start-up lines
const { Game } = await import(new URL('server/game.mjs', web));
const { ARENAS, arenaEdge, arenaOf } = await import(new URL('shared/arenas.mjs', web));
const { loadBounds } = await import(new URL('shared/bounds.mjs', web));
const { Horde } = await import(new URL('shared/zombies.mjs', web));
const game = new Game({ session: () => null }, []);
console.log = say;
const BOUNDS = loadBounds(read('shared/bounds.json'));
const WAYS = read('shared/roofways.json');
const asked = opt('arenas', ARENAS.map((a) => a.id).filter((id) => id !== 'bungalow').join(',')).split(',');

/** Runs in the page: the floors (cm) at each sample of one column of the area, from the top down. */
const COLUMN = `(x, z0, nz, step) => {
  const w = briel.world, out = [];
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * step, base = w.groundAt(x, z, -100, 0).y, list = [];
    let feet = 200;
    for (let n = 0; n < 24 && list.length < 6; n++) {
      const y = w.groundAt(x, z, feet, 0).y;
      if (y > feet + 1e-6) { feet -= 0.5; if (feet < base) break; continue; }
      const p = { x, z };
      w.resolve(p, y, 0.12, 0.5, 1.8);
      if (Math.hypot(p.x - x, p.z - z) <= 0.25 && w.ceilingAbove(x, z, 0.12, y + 0.5, y + 1.75) === null && !w.roofBlocks(x, z, y, 0.5, 1.8)) list.push(Math.round(y * 100));
      if (y <= base + 0.01) break;
      feet = y - 0.05;
    }
    out.push(list);
  }
  return out;
}`;

const b = await launch({ port: Number(opt('port', 15240)), width: 960, height: 540 });
const ev = (q, w = false) => b.evaluate(q, w);
const found = {};
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.playMode','explore');localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.spawn','church');localStorage.setItem('briel.feedback','later');" });
  await startGame(b, opt('url', 'http://localhost:5173/'), { village: true, noAsk: true });
  for (const id of asked) {
    const arena = arenaOf(id), edge = arenaEdge(arena, BOUNDS);
    const [cx, cz] = arena.center ?? [(edge.minX + edge.maxX) / 2, (edge.minZ + edge.maxZ) / 2];
    await ev(`briel.teleport(${cx}, ${cz}, 30, 0, 0), 0`);
    // The roofs come with their tiles: wait until no more are added.
    for (let last = -1, same = 0, i = 0; same < 6 && i < 60; i++) {
      const n = await ev('briel.world.roofs.count');
      same = n === last ? same + 1 : 0;
      last = n;
      await b.sleep(500);
    }
    const x0 = Math.floor(edge.minX) + 0.25, z0 = Math.floor(edge.minZ) + 0.25;
    const nx = Math.ceil((edge.maxX - x0) / STEP), nz = Math.ceil((edge.maxZ - z0) / STEP);
    const floors = []; // { i, j, x, z, y }
    const at = new Map(); // i * nz + j -> its floors' numbers
    for (let i = 0; i < nx; i += 8) {
      const cols = await ev(`[${Array.from({ length: Math.min(8, nx - i) }, (_, k) => k + i).join(',')}].map((i) => (${COLUMN})(${x0} + i * ${STEP}, ${z0}, ${nz}, ${STEP}))`);
      cols.forEach((col, k) => col.forEach((list, j) => {
        const x = x0 + (i + k) * STEP, z = z0 + j * STEP;
        if (!list.length || !edge.inside(x, z)) return;
        at.set((i + k) * nz + j, list.map((cm) => floors.push({ i: i + k, j, x, z, y: cm / 100 }) - 1));
      }));
    }
    const { nav, spots, home, doors, doorOpen } = game.zombieGround(arena);
    const horde = new Horde(nav, spots, { home, doors, doorOpen });
    const ok = floors.map((f) => !!horde.reachOf({ name: 'p', x: f.x, y: f.y, z: f.z })?.ok);
    // On foot from everywhere the horde comes.
    const from = new Int32Array(floors.length).fill(-2); // -2 not got at, -1 a start, else the floor before
    const queue = [];
    const start = (k) => {
      if (k === undefined || from[k] !== -2) return;
      from[k] = -1;
      queue.push(k);
    };
    ok.forEach((o, k) => o && start(k));
    if (opt('ways', '') === 'open' && id === 'church') {
      const ends = [...WAYS.ladders.map((l) => l.exit), ...WAYS.ropes.flatMap((r) => [[r.a[0], r.decks[0], r.a[2]], [r.b[0], r.decks[1], r.b[2]]]), ...WAYS.ledges.map((l) => [(l.a[0] + l.b[0]) / 2 + l.in[0] * 0.7, l.floor, (l.a[2] + l.b[2]) / 2 + l.in[1] * 0.7])];
      for (const [x, y, z] of ends) {
        let best, d = 1.5;
        floors.forEach((f, k) => {
          const e = Math.hypot(f.x - x, f.y - y, f.z - z);
          if (e < d) [best, d] = [k, e];
        });
        start(best);
      }
    }
    const R = Math.ceil(DROP_LEAP / STEP);
    const highest = (i, j) => Math.max(-Infinity, ...(at.get(i * nz + j) ?? []).map((k) => floors[k].y));
    for (let h = 0; h < queue.length; h++) {
      const a = floors[queue[h]];
      for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++) {
        const d = Math.hypot(di, dj) * STEP;
        if (!d || d > DROP_LEAP || a.j + dj < 0 || a.j + dj >= nz) continue;
        for (const k of at.get((a.i + di) * nz + a.j + dj) ?? []) {
          if (from[k] !== -2) continue;
          const up = floors[k].y - a.y;
          const near = Math.max(Math.abs(di), Math.abs(dj)) === 1;
          if (near ? up > PULL_UP : up > (d <= 1.5 ? PULL_UP : WALK_UP) || d > (up <= -1.5 ? DROP_LEAP : LEAP)) continue;
          if (!near) {
            // Nothing over the head's way in between.
            const n = Math.ceil(d / STEP);
            let shut = false;
            for (let s = 1; s < n && !shut; s++) shut = highest(a.i + Math.round((di * s) / n), a.j + Math.round((dj * s) / n)) > Math.max(a.y, floors[k].y) + 1.2;
            if (shut) continue;
          }
          from[k] = queue[h];
          queue.push(k);
        }
      }
    }
    // What was got at and is out of the horde's reach, in groups.
    const group = new Int32Array(floors.length).fill(-1);
    const out = [];
    floors.forEach((_, s) => {
      if (from[s] === -2 || ok[s] || group[s] >= 0) return;
      const own = [s];
      group[s] = out.length;
      for (let h = 0; h < own.length; h++) {
        const a = floors[own[h]];
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const k of at.get((a.i + di) * nz + a.j + dj) ?? []) {
          if (group[k] >= 0 || from[k] === -2 || ok[k] || Math.abs(floors[k].y - a.y) > STEEP) continue;
          group[k] = out.length;
          own.push(k);
        }
      }
      const f = own.map((k) => floors[k]);
      const over = f.map((q) => q.y - nav.ground(q.x, q.z));
      const entry = own.find((k) => from[k] === -1 || ok[from[k]] || group[from[k]] !== group[s]) ?? s;
      const e = floors[entry], p = from[entry] >= 0 ? floors[from[entry]] : null;
      out.push({
        m2: own.length * STEP * STEP, x: f.reduce((t, q) => t + q.x, 0) / f.length, z: f.reduce((t, q) => t + q.z, 0) / f.length,
        low: Math.min(...over), high: Math.max(...over), way: p ? { from: [p.x, p.y, p.z], to: [e.x, e.y, e.z], street: ok[from[entry]] } : { from: null, to: [e.x, e.y, e.z], street: false },
        cells: own.map((k) => [floors[k].x, floors[k].y, floors[k].z]),
      });
    });
    out.sort((p, q) => q.m2 - p.m2);
    found[id] = out;
    const big = out.filter((q) => q.m2 >= LEAST);
    const n2 = (v) => v.toFixed(1);
    say(`${id}: ${floors.length} floors sampled, ${queue.length} got at on foot, ${out.reduce((s, q) => s + q.m2, 0).toFixed(0)} m2 of them out of the horde's reach in ${out.length} spots (${big.length} of ${LEAST} m2 or more)`);
    for (const q of big.slice(0, 24)) {
      say(`  ${q.m2.toFixed(2).padStart(7)} m2 at (${n2(q.x)}, ${n2(q.z)}), ${n2(q.low)} to ${n2(q.high)} m over the ground; ${q.way.from ? `from ${q.way.street ? 'the ground' : 'another spot'} (${q.way.from.map(n2).join(', ')}) to (${q.way.to.map(n2).join(', ')})` : 'by a ladder or a rope'}`);
    }
  }
  say('errors', b.logs.filter((l) => /^(error|exception)/i.test(l)).slice(0, 3).join(' | ').slice(0, 400) || 'none');
} finally {
  b.close();
}
if (opt('out', '')) writeFileSync(opt('out', ''), JSON.stringify(found));
process.exit(0);
