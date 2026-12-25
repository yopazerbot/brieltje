// A horde sent at a player on every roof of the Zombies places (Yoshi, 25 Dec 2026: "Make sure the zombies also climb up on
// the roofs"): who gets there, how soon, by which ways, and whether anyone hangs at the foot of one. No page and no network:
// the grid the server plays on (server/game.mjs zombieGround) and its horde, tick by tick.
//
//   node tools/dev/roof_horde.mjs [--arenas church,house,...] [--spots 24] [--wave 6] [--players 1] [--s 75] [--every] [--still]
// --spots: so many places per arena, spread over the roofs (those furthest from one another first); --wave: the wave sent; --s: seconds
// of it; --every: a line per place; --still: who stands about at the end: moved less than 0.5 m in 12 s, near nobody and at nobody
// (a zombie swipes at someone up to 2.1 m above it), in line for a way up or not.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : d;
};
const web = new URL('../../web/', import.meta.url);
const say = console.log;
console.log = () => {};
const { Game } = await import(new URL('server/game.mjs', web));
const { ARENAS, arenaOf } = await import(new URL('shared/arenas.mjs', web));
const { Horde } = await import(new URL('shared/zombies.mjs', web));
const game = new Game({ session: () => null }, []);
console.log = say;

const DT = 50; // ms a tick
const seconds = Number(opt('s', 75)), wave = Number(opt('wave', 6)), many = Number(opt('spots', 24));
/** The same dice every time (mulberry32) */
const dice = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const mid = (l) => (l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : NaN);
const n1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '-');

for (const id of opt('arenas', ARENAS.map((a) => a.id).filter((a) => a !== 'bungalow').join(',')).split(',')) {
  const { nav, spots, home, doors, doorOpen } = game.zombieGround(arenaOf(id));
  const floors = [], ground = spots.find((s) => !nav.aloft(s.node)).node;
  for (let k = nav.outdoor; k < nav.nodes; k++) {
    if (!nav.open(k) || !nav.aloft(k) || !nav.joined(k, ground)) continue; // (a chimney or a tree's top no player gets onto is no place to hold)
    const p = { k, x: nav.px(k), y: nav.y(k), z: nav.pz(k) };
    if (p.y - nav.ground(p.x, p.z) > 1.8 && new Horde(nav, []).nav.region(k) >= 0) floors.push(p);
  }
  if (!floors.length) { say(`${id}: no roofs`); continue; }
  // Spread out: each next one the furthest from those there are.
  const at = [floors[0]], d = floors.map((f) => Math.hypot(f.x - at[0].x, (f.y - at[0].y) * 2, f.z - at[0].z));
  while (at.length < Math.min(many, floors.length)) {
    let best = 0;
    d.forEach((v, i) => v > d[best] && (best = i));
    at.push(floors[best]);
    floors.forEach((f, i) => (d[i] = Math.min(d[i], Math.hypot(f.x - floors[best].x, (f.y - floors[best].y) * 2, f.z - floors[best].z))));
  }
  const first = [], tenth = [], used = {}, never = [], stuck = [], cost = [];
  for (const [n, p] of at.entries()) {
    const open = new Set(); // the doors they shoved open
    const horde = new Horde(nav, spots, { home, doors, doorOpen: (d) => open.has(d) || doorOpen(d), rand: dice(n + 1), mix: () => dice(n * 7 + 3) });
    const you = { name: 'p', x: p.x, y: p.y, z: p.z, alive: true, fighter: true, safe: false };
    horde.start(0);
    let now = 0;
    horde.selectWave(now, wave, Number(opt('players', 1)));
    const near = new Map(), still = new Map(), kinds = {};
    let hit = Infinity, perch = 0;
    const mount = horde.mount.bind(horde);
    horde.mount = (z, c) => {
      const kind = nav.ways[c.w].c.spec.kind;
      if (c.up) kinds[kind] = (kinds[kind] ?? 0) + 1;
      return mount(z, c);
    };
    for (; now < seconds * 1000; now += DT) {
      const t0 = process.hrtime.bigint();
      const ev = horde.tick(now, DT / 1000, [you]);
      cost.push(Number(process.hrtime.bigint() - t0) / 1e6);
      for (const e of ev) {
        if (e.type === 'swipe') hit = Math.min(hit, now);
        if (e.type === 'perch') perch++;
        if (e.type === 'door') open.add(e.id);
      }
      for (const z of horde.zombies.values()) {
        if (z.act === 'down') continue;
        const close = Math.hypot(z.x - you.x, z.z - you.z) < 2.5 && you.y - z.y < 2.1 && you.y - z.y > -1.5;
        if (close && !near.has(z.id)) near.set(z.id, now);
        const s = still.get(z.id);
        if (!s || close || z.act !== 'walk' || Math.hypot(z.x - s.x, z.y - s.y, z.z - s.z) > 0.5) still.set(z.id, { x: z.x, y: z.y, z: z.z, at: now });
      }
    }
    const left = [...still].filter(([zid, s]) => now - s.at > 12000 && horde.zombies.has(zid)).map(([zid]) => Object.assign(horde.zombies.get(zid), { far: nav.distance(horde.zombies.get(zid).node), you: p }));
    const when = [...near.values()].sort((a, b) => a - b);
    first.push(hit / 1000);
    tenth.push(when.length >= 10 ? when[9] / 1000 : Infinity);
    for (const [k, v] of Object.entries(kinds)) used[k] = (used[k] ?? 0) + v;
    if (hit === Infinity) never.push(p);
    stuck.push(...left);
    if (args.includes('--every')) say(`  ${n1(p.x)}, ${n1(p.z)}, ${n1(p.y - nav.ground(p.x, p.z))} m up: first swipe ${n1(hit / 1000)} s, ${when.length} of ${horde.zombies.size} there, tenth ${n1(when.length >= 10 ? when[9] / 1000 : NaN)} s; up by ${JSON.stringify(kinds)}; standing about ${left.length}${perch ? `; ${perch} out-of-reach warnings` : ''}`);
  }
  const good = first.filter(Number.isFinite);
  say(`${id}: ${at.length} places on its roofs, ${good.length} got at; the first swipe after ${n1(Math.min(...good))} to ${n1(Math.max(...good))} s, half within ${n1(mid(first))} s; ten zombies there within ${n1(mid(tenth))} s (half of the places); up by ${JSON.stringify(used)}; ${stuck.length} standing about at the end (${stuck.filter((z) => z.queue).length} in line for a way); ${mid(cost).toFixed(3)} ms a tick (half), ${[...cost].sort((a, b) => a - b)[Math.floor(cost.length * 0.99)].toFixed(2)} ms (1 in 100)`);
  if (never.length) say(`  never got at: ${never.map((p) => `${n1(p.x)}, ${n1(p.z)} (${n1(p.y - nav.ground(p.x, p.z))} m)`).join('; ')}`);
  if (args.includes('--still')) for (const z of stuck.slice(0, 20)) say(`  still: ${n1(z.x)}, ${n1(z.y)}, ${n1(z.z)} kind ${z.kind} act ${z.act} ${z.on ? `on ${nav.ways[z.on.w].c.spec.id} ${z.on.phase} t ${n1(z.on.t)}` : ''}${z.queue ? ` waits for ${nav.ways[z.queue.w].c.spec.id} ${z.queue.up ? 'up' : 'down'}` : ''}, ${n1(z.far)} m to go to ${n1(z.you.x)}, ${n1(z.you.z)}`);
}
process.exit(0);
