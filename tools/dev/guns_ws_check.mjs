// The guns everyone holds, against a throwaway game server (a build of this branch), as the server has them: two
// guests and the admin join and are told their guns (all five; the admin the bazooka too); a hit with each of the five
// counts, before and after a death; an old page's 'loadout' changes nothing and is not answered; a player who holsters
// right after a hit is still hit back, and only 10 s after the last fight is out of reach; one who drops the connection
// in a fight and comes back is not healed, is hit at once and gets no car seat; in a Zombies game a
// hit with the rifle is dropped (the pistol only) while the pistol's counts; when it ends everyone is told all five again
// and the hits count again.
//
//   ADMIN_PASSWORD=... node tools/dev/guns_ws_check.mjs --api http://localhost:8420 [--rifle]
//
// --rifle also takes a rifle dropped by a zombie (shared/loot.mjs 'rifle'): Alice takes it and her rifle's hits count,
// Bob gets none and his are dropped. It waits for a beaten zombie to leave a rifle, so run it against a server whose
// every reward is a rifle (for example a launcher that sets LOOT.chance = 1 and LOOT.weights = [['rifle', 1]] before it
// imports web/server.mjs); on the game's own odds it can wait a long time.
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { readFileSync } from 'node:fs';
import { localOnly, options } from './cdp.mjs';
import { makeSight } from '../../web/server/hitCheck.mjs';
import { solidBlocks } from '../../web/shared/solidBlocks.mjs';
import { makeTerrain } from '../../web/shared/terrain.mjs';

const o = options({ api: 'http://localhost:8420', rifle: false });
localOnly(o.api); // it logs in as the admin and starts a Zombies game: a throwaway server on this computer only
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error('ADMIN_PASSWORD is not set');
const host = new URL(o.api).host;
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (method, path, body, cookie = '') => {
  const r = await fetch(o.api + path, { method, headers: { 'Content-Type': 'application/json', Origin: o.api, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { r, data: await r.json().catch(() => null) };
};
const cookieOf = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const ALL = 'laser+pistol+rifle+shotgun+sniper'; // the laser rifle is everyone's too outside Zombies (21 Nov 2026)
const sorted = (list) => [...(list ?? [])].sort().join('+');

/** Where the server has each player and each zombie, as the ticks say (a page's own player is left out of its ticks). */
const seen = { players: new Map(), zombies: new Map() };
/** The main house's footprint with a margin (shared/homes.mjs BANDS), and corners a little outside it. */
const HOUSE_BOX = { x0: -0.5, x1: 9.5, z0: -3, z1: 12.5 };
const CORNERS = [{ x: -2.5, z: -5 }, { x: 11.5, z: -5 }, { x: 11.5, z: 14.5 }, { x: -2.5, z: 14.5 }];
/** Whether the way from a to b crosses the house's box (sampled every 20 cm). */
const crossesHouse = (a, b) => {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2);
  for (let i = 1; i < n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n, z = a.z + ((b.z - a.z) * i) / n;
    if (x > HOUSE_BOX.x0 && x < HOUSE_BOX.x1 && z > HOUSE_BOX.z0 && z < HOUSE_BOX.z1) return true;
  }
  return false;
};
/** Where to walk next from `a` towards `b`: straight, or the house's corner on the shortest way round it. */
const wayRound = (a, b) => {
  if (!crossesHouse(a, b)) return b;
  let best = null;
  for (const c of CORNERS) {
    if (Math.hypot(c.x - a.x, c.z - a.z) < 0.3 || crossesHouse(a, c)) continue;
    const rest = crossesHouse(c, b) ? Math.min(...CORNERS.filter((e) => !crossesHouse(c, e) && !crossesHouse(e, b)).map((e) => Math.hypot(e.x - c.x, e.z - c.z) + Math.hypot(b.x - e.x, b.z - e.z)), Infinity) : Math.hypot(b.x - c.x, b.z - c.z);
    const len = Math.hypot(c.x - a.x, c.z - a.z) + rest;
    if (len < Infinity && (!best || len < best.len)) best = { ...c, len };
  }
  return best ?? b;
};
const connect = async (name, cookie) => {
  const log = [];
  const ws = new WebSocket(`ws://${host}/ws?v=2`, { headers: { Cookie: cookie, Origin: o.api } });
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.t === 's') {
      for (const p of m.p ?? []) seen.players.set(p[0], { x: p[2], y: p[3], z: p[4] });
      for (const z of m.z ?? []) seen.zombies.set(z[0], { id: z[0], x: z[1], z: z[2], hp: z[5] });
      return;
    }
    if (m.t === 'ping') return ws.send(JSON.stringify({ t: 'pong', n: m.n })); // as a page does: a silent one is let go after 30 s
    if (m.t === 'zgone') for (const id of m.ids ?? []) seen.zombies.delete(id);
    log.push(m);
  });
  await new Promise((res, rej) => (ws.on('open', res), ws.on('error', rej)));
  await sleep(800);
  const raw = (m) => ws.send(JSON.stringify(m));
  const me = { name, ws, log, armed: false, w: 'pistol' };
  /**
   * A message from the page. A hit is sent as a page sends it: looking at whom it shoots (a state with its yaw and
   * pitch at their chest first), for the server's aim check (server/hitCheck.mjs).
   */
  me.send = (m) => {
    if (m.t === 'hit') {
      const at = seen.players.get(name), to = seen.players.get(m.target);
      if (at && to && Math.hypot(to.x - at.x, to.z - at.z) > 0.05) {
        const yaw = Math.atan2(-(to.x - at.x), -(to.z - at.z));
        const pitch = Math.atan2(to.y + 1.25 - at.y - 1.6, Math.hypot(to.x - at.x, to.z - at.z));
        raw({ t: 'state', ...at, yaw, pitch, armed: me.armed, w: me.w });
      }
    }
    raw(m);
  };
  /** Armed with `w`, where the server has them. */
  me.hold = (w) => {
    const at = seen.players.get(name) ?? { x: 4.5, y: -0.1, z: 19 };
    Object.assign(me, { armed: true, w });
    raw({ t: 'state', ...at, yaw: 0, pitch: 0, armed: true, w });
  };
  /** Unarmed (Explore), where the server has them. */
  me.holster = () => {
    const at = seen.players.get(name) ?? { x: 4.5, y: -0.1, z: 19 };
    Object.assign(me, { armed: false, w: 'pistol' });
    raw({ t: 'state', ...at, yaw: 0, pitch: 0, armed: false, w: 'pistol' });
  };
  /**
   * Walk at a run (twenty states a second) to half a metre beside `other`, where the server has them: after a respawn
   * far off, so that a hit is one the server can believe (in sight, server/hitCheck.mjs). Round the main house (a guest
   * may not walk through it): by its corners when the straight way crosses it.
   */
  me.meet = async (other) => {
    for (let i = 0; i < 2400; i++) {
      const at = seen.players.get(name), to = seen.players.get(other.name);
      if (!at || !to) {
        await sleep(100);
        continue;
      }
      const goal = { x: to.x + 0.5, z: to.z };
      if (Math.hypot(goal.x - at.x, goal.z - at.z) < 0.3) return;
      const next = wayRound(at, goal);
      const d = Math.hypot(next.x - at.x, next.z - at.z);
      const step = Math.min(d, 4 / 20);
      const pos = { x: at.x + ((next.x - at.x) / d) * step, y: at.y + Math.max(-0.8, Math.min(0.15, to.y - at.y)), z: at.z + ((next.z - at.z) / d) * step };
      raw({ t: 'state', ...pos, yaw: 0, pitch: 0, armed: me.armed, w: me.w });
      seen.players.set(name, pos); // as a page has itself (the ticks correct it)
      await sleep(50);
    }
    console.log(`${name} could not reach ${other.name}: at ${JSON.stringify(seen.players.get(name))}, they at ${JSON.stringify(seen.players.get(other.name))}`);
  };
  me.weapons = () => log.filter((m) => m.t === 'weapons');
  return me;
};
/** A guest under `name` and a number of this run (a guest's name stays with its first player for the day), by the name the server gave. */
const guest = async (name) => {
  const j = await call('POST', '/api/join', { name: `${name}${process.pid % 10000}`, age: true });
  if (!j.data?.username) throw new Error(`join ${name}: ${j.r.status} ${j.data?.code ?? ''}`);
  const me = await connect(j.data.username, cookieOf(j.r));
  me.cookie = cookieOf(j.r); // to come back on (a reconnect)
  return me;
};

const admin = await connect('admin', cookieOf((await call('POST', '/api/login', { username: 'admin', password })).r));
const alice = await guest('Alice');
let bob = await guest('Bob');
ok('a guest joining is told all five', sorted(alice.weapons().at(-1)?.list) === ALL, sorted(alice.weapons().at(-1)?.list));
ok('the admin joining is told all five and the bazooka', sorted(admin.weapons().at(-1)?.list) === `bazooka+${ALL}`, sorted(admin.weapons().at(-1)?.list));
// A respawn by parachute would keep Bob in the air (calm) until his page lands him: this check has no page, so no drops.
const parachute = admin.log.find((m) => m.t === 'welcome')?.rules?.parachute;
admin.send({ t: 'rules', parachute: false });
for (const c of [admin, alice, bob]) c.hold('pistol');
await sleep(2500); // spawn protection (2 s)

/** Alice hits Bob once with each gun: which of them counted ('hurt' to Bob, or his 'kill'). */
const hitsWithEach = async (label) => {
  const counted = [];
  for (const w of ['laser', 'pistol', 'rifle', 'shotgun', 'sniper']) {
    await bob.meet(alice);
    alice.hold(w);
    bob.hold('pistol');
    await sleep(200);
    const before = bob.log.length;
    alice.send({ t: 'hit', target: bob.name, w, body: 1, head: 0 });
    await sleep(1500); // the sniper's 1.3 s between shots, and Bob's own spawn protection after a kill
    const after = bob.log.slice(before);
    if (after.some((m) => m.t === 'hurt' || (m.t === 'kill' && m.victim === bob.name && m.w === w))) counted.push(w);
    if (after.some((m) => m.t === 'kill' && m.victim === bob.name)) await sleep(5500); // back after RESPAWN_MS, past his protection
  }
  ok(`${label}: a hit with each of the five counts`, counted.join('+') === ALL, counted.join('+'));
};
await hitsWithEach('in Action');
// Bob was beaten by the sniper's hit (100): he came back. Again with each, now that he lives again.
await hitsWithEach('after a death and a respawn');

// An old page's choice of guns: no answer, nothing changes, the four still hit.
const answers = alice.weapons().length;
// (300 entries: a message over the socket's 4 KB limit closes the connection, as any would.)
for (const w of [['sniper'], ['bazooka'], 'rifle', null, Array(300).fill('shotgun')]) alice.send({ t: 'loadout', w });
await sleep(800);
ok('an old page\'s \'loadout\' is not answered, and the connection stays', alice.weapons().length === answers && alice.ws.readyState === WebSocket.OPEN);
await hitsWithEach('after an old \'loadout\'');

// Holstering out of a fight (server/game.mjs state, inFight). Before, Alice hit Bob, sent one state unarmed, Bob's hit on
// her was dropped and she armed again to hit. Now she stays armed for 10 s after the last fight (hitting or being hit).
const hurtIn = (c, from) => c.log.slice(from).some((m) => m.t === 'hurt' || (m.t === 'kill' && m.victim === c.name));
await bob.meet(alice); // beside her again after his last respawn
for (const c of [alice, bob]) c.hold('pistol');
await sleep(300);
const holsterFrom = alice.log.length;
const bobFrom = bob.log.length;
alice.send({ t: 'hit', target: bob.name, w: 'pistol', body: 1, head: 0 });
await sleep(150);
ok('holstering: Alice\'s hit on Bob counts', hurtIn(bob, bobFrom));
alice.holster();
await sleep(300);
let mark = alice.log.length;
bob.send({ t: 'hit', target: alice.name, w: 'pistol', body: 1, head: 0 });
await sleep(400);
ok('holstered 0.15 s after her hit: Bob\'s hit on her counts', hurtIn(alice, mark));
ok('she is told why, with its code', alice.log.slice(holsterFrom).filter((m) => m.t === 'system' && m.code === 'holsterFight').length === 1);
// Unarmed states as a page sends them (three a second at least) until 10 s after the last fight (Bob's hit), and a little.
const bobScores = bob.log.length;
for (let i = 0; i < 35; i++) {
  alice.holster();
  await sleep(300);
}
mark = alice.log.length;
bob.send({ t: 'hit', target: alice.name, w: 'pistol', body: 1, head: 0 });
await sleep(400);
ok('10 s after the last fight her holster counts: Bob\'s hit is dropped', !hurtIn(alice, mark));
ok('everyone is told she is out of the fight', bob.log.slice(bobScores).some((m) => m.t === 'scores' && m.list?.find((s) => s.name === alice.name)?.armed === false));
for (const c of [alice, bob]) c.hold('pistol');
await sleep(300);

// Out of a fight by reconnecting (server/game.mjs join, fights). Before, Bob hit, dropped his socket and joined again,
// and came back healed, protected and unarmed: unhittable at once, free to take a seat. Now the fight waits for him.
alice.send({ t: 'hit', target: bob.name, w: 'pistol', body: 1, head: 0 });
await sleep(300);
const bobHp = [...bob.log].reverse().find((m) => m.t === 'hurt')?.hp;
await sleep(700);
bob.ws.close();
await sleep(100);
bob = await connect(bob.name, bob.cookie); // 1 s after the hit, the same session
ok('back 1 s after a hit: told the same health, not healed', bobHp < 100 && bob.log.some((m) => m.t === 'hurt' && m.hp === bobHp), `${bobHp} / ${JSON.stringify(bob.log.filter((m) => m.t === 'hurt'))}`);
mark = bob.log.length;
alice.send({ t: 'hit', target: bob.name, w: 'pistol', body: 1, head: 0 });
await sleep(400);
ok('back from a fight: hit at once (no spawn protection, still armed)', hurtIn(bob, mark));
bob.send({ t: 'car', op: 'in', id: 'tesla' });
await sleep(400);
ok('back from a fight: no car seat', bob.log.some((m) => m.t === 'system' && m.code === 'heliFight'));
for (const c of [alice, bob]) c.hold('pistol');
await sleep(10_500); // out of that fight before the Zombies game

// The Zombies game: down to the pistol. A rifle's hit on a zombie is dropped, a pistol's counts.
admin.send({ t: 'mode', kind: 'zombies', place: 'house' });
const zdowns = (by, w) => [...admin.log, ...alice.log].filter((m) => m.t === 'zdown' && m.by === by && (!w || m.w === w)).length;
/** The house data's walls, as the server weighs a hit with them (server/hitCheck.mjs): a page hits only what it sees. */
const data = (file) => JSON.parse(readFileSync(new URL(`../../web/${file}`, import.meta.url), 'utf8'));
const terrain = makeTerrain(data('shared/terrain.json'));
const shell = data('src/data/house_shell.json');
const SIGHT = makeSight([...shell.prisms, ...solidBlocks(shell.surroundings?.prisms), ...Object.values(data('src/data/homestreet.json').clusters).flatMap((c) => c.blocks ?? [])], (x, z) => terrain.height(x, z));
/** The nearest zombie within `within` m of `name` that they can see. */
const nearest = (name, within) => {
  const at = seen.players.get(name);
  if (!at) return null;
  let best = null;
  for (const z of seen.zombies.values()) {
    const d = Math.hypot(z.x - at.x, z.z - at.z);
    if (!SIGHT.clear(at.x, at.y + 1.6, at.z, z.x, at.y + 1.1, z.z)) continue;
    if (z.hp > 0 && d < within && (!best || d < best.d)) best = { ...z, d };
  }
  return best;
};
/** `c` fires `w` at the nearest zombie within 60 m, `n` times, as fast as the gun allows. */
const shoot = async (c, w, n) => {
  let tries = 0;
  for (let i = 0; i < n * 20 && tries < n; i++) {
    c.hold(w);
    const z = nearest(c.name, 60);
    if (z) {
      c.send({ t: 'zhit', w, hits: [[z.id, 1, 0]] });
      tries++;
    }
    await sleep(400);
  }
  return tries;
};
let waited = 0;
while (!nearest(alice.name, 60) && waited < 90000) {
  for (const c of [admin, alice, bob]) c.hold('pistol');
  await sleep(1000);
  waited += 1000;
}
ok('the first wave comes near', !!nearest(alice.name, 60), `after ${waited / 1000} s (${seen.zombies.size} zombies seen, ${alice.name} at ${JSON.stringify(seen.players.get(alice.name))}; the server said: ${admin.log.filter((m) => m.t === 'system').slice(-2).map((m) => m.text ?? m.code).join(' / ')})`);
const rifleTries = await shoot(alice, 'rifle', 12);
ok('Zombies: a hit with the rifle (not held) beats nothing', rifleTries > 0 && zdowns(alice.name, 'rifle') === 0, `${rifleTries} shots`);
const pistolTries = await shoot(alice, 'pistol', 12);
ok('Zombies: the pistol\'s hits count', zdowns(alice.name, 'pistol') > 0, `${zdowns(alice.name, 'pistol')} beaten in ${pistolTries} shots`);

if (o.rifle) {
  // A beaten zombie's rifle: Alice walks over it and asks for it ('zitem'); the server decides.
  const items = () => [...alice.log].reverse().find((m) => m.t === 'mode')?.mode?.zombies?.items ?? [];
  let rifle = null;
  for (let i = 0; i < 60 && !rifle; i++) {
    rifle = items().find((it) => it[1] === 'rifle');
    if (!rifle) await shoot(alice, 'pistol', 2);
  }
  ok('a beaten zombie left a rifle', !!rifle);
  if (rifle) {
    const [id, , ix, iy, iz] = rifle;
    // Walk there at a run, twenty states a second, from where the server has her.
    const at = { ...(seen.players.get(alice.name) ?? { x: ix, y: iy, z: iz }) };
    for (let i = 0; i < 400 && Math.hypot(ix - at.x, iz - at.z) > 0.3; i++) {
      const d = Math.hypot(ix - at.x, iz - at.z);
      const step = Math.min(d, 4 / 20);
      at.x += ((ix - at.x) / d) * step;
      at.z += ((iz - at.z) / d) * step;
      at.y = iy;
      alice.send({ t: 'state', ...at, yaw: 0, pitch: 0, armed: true, w: 'pistol' });
      await sleep(50);
    }
    await sleep(300);
    bob.send({ t: 'zitem', id }); // Bob, far off: not his
    alice.send({ t: 'zitem', id });
    await sleep(600);
    const gift = alice.log.find((m) => m.t === 'zgift' && m.kind === 'rifle');
    ok('Alice takes the rifle', gift?.w === 'rifle');
    ok('Bob gets none', !bob.log.some((m) => m.t === 'zgift' && m.kind === 'rifle'));
    seen.players.set(alice.name, { ...at });
    await shoot(alice, 'rifle', 10);
    ok('Alice\'s rifle hits count', zdowns(alice.name, 'rifle') > 0, `${zdowns(alice.name, 'rifle')} beaten`);
    const bobTries = await shoot(bob, 'rifle', 10);
    ok('Bob\'s rifle hits are dropped (he holds none)', bobTries > 0 && zdowns(bob.name, 'rifle') === 0, `${bobTries} shots`);
  }
}

// Over: everyone told all five again (the admin the bazooka too), and the hits count again.
const told = alice.weapons().length;
admin.send({ t: 'mode', kind: 'free' });
await sleep(1500);
ok('after Zombies Alice is told all five', alice.weapons().length > told && sorted(alice.weapons().at(-1).list) === ALL, sorted(alice.weapons().at(-1)?.list));
ok('after Zombies Bob is told all five', sorted(bob.weapons().at(-1)?.list) === ALL);
ok('after Zombies the admin is told all five and the bazooka', sorted(admin.weapons().at(-1)?.list) === `bazooka+${ALL}`);
await sleep(1000);
await hitsWithEach('after Zombies');

if (parachute !== false) admin.send({ t: 'rules', parachute: true }); // the server's rule as it was
await sleep(300);
for (const c of [admin, alice, bob]) c.ws.close();
await sleep(300);
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
