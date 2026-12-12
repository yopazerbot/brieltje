// What the server's checks of claimed hits cost (server/hitCheck.mjs): a game in this process with N players spread
// round the house and its street, each walking slowly, sending its state 20 times a second and firing at another
// player in sight at its gun's pace (aimed at their chest, a few with a flick). Prints the mean and the 99th percentile
// of a tick (Game.tick) and of a hit message (Game.handle), the hits counted and refused, over simulated seconds.
// Run it against another checkout's web/ (--web) to compare: the same script works with or without the checks.
//
//   node tools/dev/hitcost.mjs [--players 60] [--seconds 30] [--web <path to a web/ folder>]
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { options } from './cdp.mjs';

const o = options({ players: '60', seconds: '30', web: new URL('../../web', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });
const web = resolve(o.web);
const { Game } = await import(pathToFileURL(`${web}/server/game.mjs`).href);
const { homeAt } = await import(pathToFileURL(`${web}/shared/homes.mjs`).href);
const { noShoot } = await import(pathToFileURL(`${web}/shared/zones.mjs`).href);

let clock = 1_960_000_000_000;
Date.now = () => clock;
const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
for (const t of game.timers) clearInterval(t);
game.broadcast = () => {};
game.send = () => {};
game.rules.parachute = false;

let seed = 17;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x80000000;
};
const spot = () => {
  for (;;) {
    const x = -40 + rnd() * 130, z = -40 + rnd() * 160;
    const s = game.standAt(x, z);
    if (s.ok && !homeAt(x, z, s.y) && !homeAt(x, z, s.y + 1) && !noShoot(x, z)) return { x, y: s.y, z };
  }
};
const GUNS = ['pistol', 'rifle', 'shotgun', 'sniper', 'laser'];
const DELAY = { pistol: 160, rifle: 100, shotgun: 850, sniper: 1300, laser: 250 };
const N = Number(o.players);
const players = [];
for (let i = 0; i < N; i++) {
  const at = spot();
  const name = `p${i}`;
  const w = GUNS[i % GUNS.length];
  const p = {
    ws: { name, readyState: 1, OPEN: 1, send: () => {}, bufferedAmount: 0 }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
    state: { ...at, yaw: 0, pitch: 0, armed: true, flying: false, w, c: false },
    weapons: new Set(GUNS), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
    hp: 1e9, score: { kills: 0, deaths: 0, points: 0 }, proto: 2, rtt: 80, rttAvg: 80,
  };
  game.players.set(name, p);
  players.push({ name, p, w, home: at, phase: rnd() * Math.PI * 2, next: clock + rnd() * 1000 });
}
const send = (q, m) => {
  q.p.window = clock;
  q.p.msgs = q.p.states = q.p.others = 0;
  game.handle(q.name, q.p, JSON.stringify(m));
};
const look = (a, b) => [Math.atan2(-(b.x - a.x), -(b.z - a.z)), Math.atan2(b.y + 1.25 - a.y - 1.6, Math.hypot(b.x - a.x, b.z - a.z))];

const ticks = [], hits = [];
const before = game.hitCheck ? JSON.stringify((await import(pathToFileURL(`${web}/server/metrics.mjs`).href)).metrics.hits?.player ?? {}) : '';
const t0 = clock;
for (let step = 0; clock - t0 < Number(o.seconds) * 1000; step++) {
  clock += 50;
  for (const q of players) {
    q.p.hp = 1e9;
    q.p.alive = true;
    // A slow walk round where they began; looking at their target.
    const a = q.phase + (clock - t0) / 4000;
    const x = q.home.x + Math.cos(a) * 1.5, z = q.home.z + Math.sin(a) * 1.5;
    q.target ??= players[(players.indexOf(q) + 1 + Math.floor(rnd() * (N - 1))) % N];
    const [yaw, pitch] = look(q.p.state, q.target.p.state);
    send(q, { t: 'state', x, y: game.standAt(x, z).y, z, yaw, pitch, armed: true, w: q.w });
    if (clock >= q.next) {
      q.next = clock + DELAY[q.w];
      const h0 = performance.now();
      send(q, { t: 'hit', target: q.target.name, w: q.w, body: 1, head: rnd() < 0.3 ? 1 : 0 });
      hits.push(performance.now() - h0);
      if (rnd() < 0.05) q.target = null; // another target now and then
    }
  }
  const k0 = performance.now();
  game.tick();
  ticks.push(performance.now() - k0);
}
const stat = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return `mean ${(s.reduce((a, b) => a + b, 0) / s.length).toFixed(3)} ms, p99 ${s[Math.floor(s.length * 0.99)].toFixed(3)} ms, max ${s[s.length - 1].toFixed(3)} ms (${s.length})`;
};
console.log(`${N} players, ${o.seconds} s simulated, ${web}`);
console.log('tick:', stat(ticks.slice(20)));
console.log('hit message:', stat(hits));
if (before) console.log('claims (player):', JSON.stringify((await import(pathToFileURL(`${web}/server/metrics.mjs`).href)).metrics.hits.player));
process.exit(0);
