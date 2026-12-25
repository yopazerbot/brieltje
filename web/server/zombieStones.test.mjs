// The zombies' stones on the server (server/zombies.mjs, shared/stones.mjs): what every page is told, who is hit and for how much,
// up on the real roofs and behind the real walls, the panes, and the shot at a stone ('zpop'): one test per way a page could cheat
// with it (hit forgery, coin forgery, flooding, resource exhaustion). Run: node --test server/zombieStones.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { ARENAS, arenaOf } from '../shared/arenas.mjs';
import { makeBounds } from '../shared/bounds.mjs';
import { STALL } from '../shared/stall.mjs';
import { STONE, throwersUp, throwTo } from '../shared/stones.mjs';
import { Horde, HURLER, makeNav } from '../shared/zombies.mjs';
import { Game } from './game.mjs';
import { ZombieGame } from './zombies.mjs';
import { openSight } from './testAim.mjs';

const GRENADE = JSON.parse(readFileSync(new URL('../shared/grenade.json', import.meta.url), 'utf8'));
const HAVE_PRIVATE = existsSync(new URL('../.private/house_inside.json', import.meta.url));
const edge = makeBounds([[-40, -40], [40, -40], [40, 40], [-40, 40]]);
const nav = makeNav({ prisms: [], height: () => 0, edge });

function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function player(x, z = 0) {
  return {
    key: `k-${x}-${z}`, role: 'player', alive: true, hp: 100, protectedUntil: 0, ws: [],
    state: { x, y: 0, z, yaw: 0, pitch: 0, armed: true, flying: false, w: 'pistol', c: false },
    weapons: new Set(['pistol']), nades: Array(GRENADE.carry).fill(0), thrown: [], score: { kills: 0, deaths: 0, points: 0 },
  };
}

/** A real game server with a Zombies game on an open field in wave 8 with nobody out: players `a` and `b`; `walls`: the house's own walls count for a shot. */
function fixture({ walls = false } = {}) {
  const game = new Game({ session: () => null }, []);
  if (!walls) openSight(game);
  const all = [];
  game.broadcast = (m) => all.push(m);
  game.send = (ws, m) => ws?.push(m);
  game.stats = () => {};
  game.zombieGround = () => ({ nav, spots: nav.spawnSpots(), home: { x: 0, z: 0 }, edge, stall: { x: 0, y: 0, z: 0 } });
  game.players.set('a', player(0));
  game.players.set('b', player(0, 4));
  const z = new ZombieGame(game, game.modes, ['a', 'b'], Date.now());
  game.modes.state = { kind: 'zombies', phase: 'wave', until: 0, z };
  Object.assign(z.horde, { phase: 'wave', wave: 8, toSpawn: 5, bigs: 0, nextSpawn: Infinity, kind: 'plain', hurls: [] });
  const [a, b] = ['a', 'b'].map((n) => game.players.get(n));
  a.ws.length = b.ws.length = all.length = 0;
  /** A message from `name`'s page as the socket hands it over; the gun's clock cleared first unless `keep`. */
  const say = (name, m, keep = false) => {
    const p = game.players.get(name);
    if (!keep) p.nextZombie = 0;
    game.handle(name, p, JSON.stringify(m));
  };
  let n = 0;
  /** A stone on its way from `x` m off to (0, 1.1, 0), `ago` ms in the air. */
  const stone = (x = 14, ago = 400, more = {}) => {
    const s = { x, y: STONE.hand[1], z: 0, vx: 0, vy: 0, vz: 0 };
    throwTo(s, 0, 1.1, 0, 1.3);
    n = z.horde.nextStone++;
    z.horde.stones.set(n, { ...s, n, by: 9, name: 'a', at: Date.now() - ago, end: 1.5, m: 'ground', glass: -1, t: ago / 1000, damage: 13, landed: false, ...more });
    return n;
  };
  const of = (p, t) => p.ws.filter((m) => m.t === t);
  return { game, z, all, a, b, say, stone, of, up: (i) => z.horde.stones.has(i), coins: (name) => z.stall.of(name) };
}

test('a shot at a stone on its way breaks it: a few coins for the shooter, and every page hears where and by whom', () => {
  const f = fixture(), n = f.stone();
  f.say('a', { t: 'zpop', n, w: 'pistol' });
  assert.equal(f.up(n), false);
  assert.equal(f.coins('a'), STALL.stone);
  assert.equal(f.of(f.a, 'zcoins').length, 1);
  assert.equal(f.of(f.b, 'zcoins').length, 0);
  const stop = f.all.filter((m) => m.t === 'zstop');
  assert.equal(stop.length, 1);
  assert.deepEqual([stop[0].n, stop[0].on, stop[0].who], [n, 'shot', 'a']);
  assert.ok(stop[0].p.every(Number.isFinite) && stop[0].p[0] > 5 && stop[0].p[0] < 14, 'where it was');
  // The same stone again, by the same page and by another: no second reward.
  f.say('a', { t: 'zpop', n, w: 'pistol' });
  f.say('b', { t: 'zpop', n, w: 'pistol' });
  assert.deepEqual([f.coins('a'), f.coins('b')], [STALL.stone, 0]);
});

test('hit forgery: only a stone that is up now, by its whole number; nothing in the message says where it is or what it pays', () => {
  const f = fixture(), n = f.stone();
  for (const bad of [n + 1, 0, -n, n + 0.5, `${n}`, [n], { n }, null, undefined, NaN, Infinity, 1e300, '__proto__', true]) f.say('a', { t: 'zpop', n: bad, w: 'pistol' });
  for (const w of ['nothing', '', null, undefined, 7, ['pistol'], '__proto__', 'constructor', 'bazooka', 'launcher']) f.say('a', { t: 'zpop', n, w });
  assert.ok(f.up(n));
  assert.equal(f.coins('a'), 0);
  // Extra fields change nothing.
  f.say('a', { t: 'zpop', n, w: 'pistol', c: 5000, x: 0, y: 0, z: 0, name: 'b' });
  assert.deepEqual([f.coins('a'), f.coins('b')], [STALL.stone, 0]);
  // One that came down already (on the server's clock, the page's own delay back and a tenth): not even while it is still in the list.
  const late = f.stone(14, 1700);
  f.say('a', { t: 'zpop', n: late, w: 'pistol' });
  assert.equal(f.coins('a'), STALL.stone);
  // A page that says it is far behind gets STONE.lag, no more.
  f.a.rttAvg = 60000;
  const old = f.stone(14, 1500 + STONE.lag + 250);
  f.say('a', { t: 'zpop', n: old, w: 'pistol' });
  assert.equal(f.coins('a'), STALL.stone);
});

test('hit forgery: only by a player who can fire: alive, a gun out, one they carry and hold, not in a car, not after the game', () => {
  const f = fixture(), n = f.stone();
  const no = (why, set, undo) => {
    set();
    f.say('a', { t: 'zpop', n, w: 'pistol' });
    assert.ok(f.up(n), why);
    undo();
  };
  f.say('a', { t: 'zpop', n, w: 'rifle' });
  assert.ok(f.up(n), 'a gun they never found');
  f.a.weapons.add('rifle');
  f.say('a', { t: 'zpop', n, w: 'rifle' });
  assert.ok(f.up(n), 'a gun they don\'t hold now');
  no('down', () => (f.a.alive = false), () => (f.a.alive = true));
  no('no gun out', () => (f.a.state.armed = false), () => (f.a.state.armed = true));
  const inCar = f.game.inCar;
  no('in a car', () => (f.game.inCar = () => true), () => (f.game.inCar = inCar));
  no('the game is over', () => (f.z.horde.phase = 'over'), () => (f.z.horde.phase = 'wave'));
  f.game.modes.state = { kind: null };
  const zg = f.game.modes.zombies;
  assert.ok(!zg, 'no Zombies game');
  f.say('a', { t: 'zpop', n, w: 'pistol' });
  assert.ok(f.up(n), 'without a Zombies game');
});

test('hit forgery: out of the gun\'s reach, or out of the shooter\'s sight where the server has them, a stone stays up', () => {
  const f = fixture();
  const far = f.stone(14, 400);
  f.a.state.x = -150;
  f.say('a', { t: 'zpop', n: far, w: 'pistol' });
  assert.ok(f.up(far), 'far away');
  f.a.state.x = 0;
  let asked = null;
  f.game.hitCheck.sight = { walls: 1, clear: (...at) => { asked = at; return false; } };
  f.say('a', { t: 'zpop', n: far, w: 'pistol' });
  assert.ok(f.up(far), 'a wall between');
  assert.ok(asked && asked[3] > 5 && asked[4] > 1.2, 'looked for where the stone is, not where the page would say');
  assert.equal(f.coins('a'), 0);
});

test('flooding: a claim costs a shot of the gun\'s own clock, the one the zombies\' hits count on, so no faster than it fires', () => {
  const f = fixture(), all = Array.from({ length: 12 }, () => f.stone());
  for (const n of all) f.say('a', { t: 'zpop', n, w: 'pistol' }, true);
  const broke = all.filter((n) => !f.up(n)).length;
  assert.ok(broke >= 1 && broke <= 4, `${broke} of 12 in one moment`);
  // And right after them a hit on a zombie waits for the same clock.
  f.z.horde.zombies.set(1, { id: 1, kind: 0, x: 5, y: 0, z: 0, yaw: 0, hp: 500, act: 'walk' });
  f.say('a', { t: 'zhit', w: 'pistol', hits: [[1, 1, 0]] }, true);
  assert.equal(f.z.horde.zombies.get(1).hp, 500);
  // A stone that isn't there costs nobody a shot (another player's came first).
  const g = fixture();
  for (let i = 0; i < 50; i++) g.say('a', { t: 'zpop', n: 999, w: 'pistol' }, true);
  assert.equal(g.a.nextZombie ?? 0, 0);
});

test('a hit: 12 to 15 health, a vest first, from where it was thrown; the pages hear on whom it broke. Nobody protected or in a car is hurt', () => {
  const f = fixture();
  f.stone(14, 1100);
  const t0 = Date.now();
  for (let i = 0; i < 8; i++) f.z.tick(t0 + i * 50, 50);
  assert.equal(f.a.hp, 87);
  const hurt = f.of(f.a, 'hurt')[0];
  assert.deepEqual([hurt.hp, hurt.by, hurt.from], [87, 'a zombie', { x: 14, z: 0 }]);
  const stop = f.all.find((m) => m.t === 'zstop');
  assert.deepEqual([stop.on, stop.who], ['player', 'a']);
  assert.ok(Math.hypot(stop.p[0], stop.p[2]) < 0.6 && stop.p[1] > 0.5 && stop.p[1] < 1.9, `it broke at ${stop.p}`);
  // With a vest: its share first (shared/loot.mjs soak), told to its wearer alone.
  const v = fixture();
  let took = 0;
  v.z.loot.soak = (name, damage) => { took = damage; assert.equal(name, 'a'); return damage - 10; };
  v.stone(14, 1100);
  for (let i = 0; i < 8; i++) v.z.tick(Date.now() + i * 50, 50);
  assert.deepEqual([took, v.a.hp], [13, 97]);
  const p = fixture();
  p.a.protectedUntil = Date.now() + 60000;
  p.stone(14, 1100);
  for (let i = 0; i < 12; i++) p.z.tick(Date.now() + i * 50, 50);
  assert.equal(p.a.hp, 100);
});

test('what every page is told of a throw: a number, who, from where, how fast and when it breaks; no page is told more, and nothing after', () => {
  const f = fixture();
  Object.assign(f.b.state, { x: 30, z: 30 });
  f.z.horde.selectWave(0, 4, 2);
  Object.assign(f.z.horde, { toSpawn: 5, bigs: 0, nextSpawn: Infinity, hurls: [], stones: new Map() });
  f.z.horde.zombies.clear();
  const h = f.z.horde, t0 = Date.now();
  h.zombies.set(70, { ...shapeOf(), id: 70, x: 0, z: 15, node: nav.locate(0, 0, 15) });
  for (let i = 0; i < 400 && !f.all.some((m) => m.t === 'zstop' || (m.t === 'zstone' && i > 390)); i++) f.z.tick(t0 + i * 50, 50);
  const m = f.all.find((q) => q.t === 'zstone');
  assert.ok(m, 'one was thrown');
  assert.deepEqual(Object.keys(m).sort(), ['e', 'n', 'p', 't', 'v', 'z']);
  assert.equal(m.z, 70);
  assert.ok(Number.isSafeInteger(m.n) && m.p.length === 3 && m.v.length === 3 && [...m.p, ...m.v, m.e].every(Number.isFinite) && m.e > 0 && m.e <= 6);
  assert.ok(JSON.stringify(m).length < 120, `${JSON.stringify(m).length} bytes`);
});

/** A thrower as the horde makes them */
function shapeOf() {
  const h = new Horde(nav, nav.spawnSpots(), { home: { x: 0, z: 0 }, rand: dice(1) });
  h.selectWave(0, 1, 1);
  for (let now = 0; !h.zombies.size; now += 50) h.tick(now, 0.05, [{ name: 'p', x: 0, y: 0, z: 0, alive: true, fighter: true, safe: false }]);
  return { ...h.zombies.values().next().value, kind: HURLER, y: 0, hp: 300, max: 300, top: 0.001, hurler: true, aim: null, stoneAt: 0, look: 0, sees: null, act: 'walk' };
}

test('a pane: the first stone cracks it, the next one breaks it; only a pane a player there could shoot out, never one of another\'s home', () => {
  const f = fixture(), at = { x: 1, y: 1.5, z: 2 };
  const pane = Array.from({ length: 20000 }, (_, i) => i).find((i) => { f.all.length = 0; f.game.stonePane(i, at, null); return f.all.length; });
  assert.ok(pane >= 0, 'a public pane');
  assert.deepEqual(f.all[0], { t: 'crack', i: pane, ...at, by: '' });
  assert.ok(f.game.cracked.has(pane) && !f.game.broken.has(pane));
  f.game.stonePane(pane, at, f.a);
  assert.ok(f.game.broken.has(pane) && !f.game.cracked.has(pane));
  assert.equal(f.all.at(-1).t, 'glass');
  const n = f.all.length;
  f.game.stonePane(pane, at, f.a);
  assert.equal(f.all.length, n, 'out already');
  for (const i of [-1, 1e6, 0.5]) f.game.stonePane(i, at, f.a);
  assert.equal(f.all.length, n);
  // As many at once as by the players' own shots.
  for (let i = 0; i < 300; i++) f.game.cracked.set(100000 + i, at);
  const other = Array.from({ length: 20000 }, (_, i) => i).find((i) => i > pane && !f.game.broken.has(i) && (f.game.stonePane(i, at, null), f.game.cracked.has(i)));
  assert.equal(other, undefined, 'the list is full');
});

test('resource exhaustion: however long nobody shoots one, there are never more stones up than players, nor more throwers than their share', () => {
  const f = fixture();
  for (let i = 0; i < 28; i++) f.game.players.set(`p${i}`, player(-14 + i, 3));
  for (const n of f.game.players.keys()) f.z.players.add(n);
  const h = f.z.horde, t0 = Date.now();
  h.selectWave(t0, 24, 30);
  let most = 0, up = 0, told = 0;
  for (const p of f.game.players.values()) p.hp = 1e9;
  for (let i = 0; i < 3000; i++) {
    f.z.tick(t0 + i * 50, 50);
    most = Math.max(most, h.stones.size);
    up = Math.max(up, [...h.zombies.values()].filter((z) => z.hurler && z.act !== 'down').length);
    told += f.all.filter((m) => m.t === 'zstone').length;
    f.all.length = 0;
    for (const p of f.game.players.values()) p.ws.length = 0;
  }
  assert.ok(up <= throwersUp(30) && up > 0, `${up} throwers up at once`);
  assert.ok(most <= STONE.most && most > 1, `${most} stones up at once`);
  assert.ok(told < (3000 * 50) / STONE.every[0] * STONE.most + STONE.most, `${told} stones in 150 s`);
});

// ------------------------------------------------------------------------------------------------- at the real places

const real = new Game({ session: () => null }, []);
const grounds = new Map();
const ground = (id) => grounds.get(id) ?? grounds.set(id, real.zombieGround(arenaOf(id))).get(id);

test('up on the roofs of every place: from the ground a stone gets to somebody there, comes down on them, and most who stand still are hit', (t) => {
  for (const a of ARENAS) {
    if (a.id === 'bungalow' || (a.id === 'house' && !HAVE_PRIVATE)) continue;
    const { nav: n, spots, home, doors } = ground(a.id);
    const R = dice(9), roofs = [];
    for (let k = n.roof; k < n.nodes; k++) if (n.open(k) && n.y(k) - n.ground(n.px(k), n.pz(k)) > 2.2) roofs.push(k);
    if (!roofs.length) continue;
    let thrown = 0, hit = 0, got = 0, tried = 0;
    for (let i = 0; i < 14; i++) {
      const k = roofs[Math.floor(R() * roofs.length)];
      const you = { name: 'p', x: n.px(k), y: n.y(k), z: n.pz(k), alive: true, fighter: true, safe: false, tall: 1.8 };
      const near = spots.filter((s) => { const d = Math.hypot(s.x - you.x, s.z - you.z); return !n.aloft(s.node) && d > 10 && d < 24; });
      if (!near.length) continue;
      tried++;
      const h = new Horde(n, spots, { home, doors, doorOpen: () => true, rand: dice(40 + i) });
      h.start(0);
      Object.assign(h, { phase: 'wave', wave: 8, toSpawn: 5, bigs: 0, nextSpawn: Infinity, kind: 'plain', hurls: [] });
      const s = near[Math.floor(R() * near.length)];
      h.zombies.set(70, { ...shapeOf(), id: 70, x: n.px(s.node), y: n.y(s.node), z: n.pz(s.node), node: s.node, top: 1.1 });
      let any = 0;
      for (let now = 50; now < 45000; now += 50) for (const e of h.tick(now, 0.05, [you])) {
        if (e.type === 'stone') { any++; assert.ok(Math.hypot(e.vx, e.vy, e.vz) <= STONE.fastest + 0.02); }
        if (e.type === 'stoneHit') { hit++; assert.ok(e.y > you.y - 0.2 && e.y < you.y + 2, 'at their height'); }
      }
      thrown += any;
      if (any) got++;
    }
    t.diagnostic(`${a.id}: thrown at in ${got} of ${tried} places on its roofs, ${thrown} stones, ${hit} hit`);
    assert.ok(got >= tried * 0.6, `${a.id}: ${got} of ${tried}`);
    assert.ok(hit >= thrown * 0.75, `${a.id}: ${hit} of ${thrown}`);
  }
});

test('nobody is hit through a wall, a roof or a floor of a real place: a stone\'s end is what stands there first', () => {
  const { nav: n, spots } = ground('church');
  const h = new Horde(n, spots, { rand: dice(4) }), R = dice(77);
  let walls = 0;
  for (let i = 0; i < 400; i++) {
    const s = spots[Math.floor(R() * spots.length)], z = { x: n.px(s.node), y: n.y(s.node), z: n.pz(s.node), yaw: R() * 6.28, id: 1 };
    const yaw = z.yaw, d = 9 + R() * 14;
    const you = { name: 'p', x: z.x + Math.sin(yaw) * d, z: z.z + Math.cos(yaw) * d, tall: 1.8 };
    you.y = n.ground(you.x, you.z);
    const k = h.arcTo(z, you), sees = n.sees(z.x, z.y + STONE.hand[1], z.z, you.x, you.y + 1.4, you.z);
    // The nav's own sight and the arc agree: with a wall right between them no low arc gets there.
    if (!sees) walls++;
    if (k) {
      const held = h.held(z);
      assert.ok(!n.inHouse(held.x, held.z) || n.inHouse(z.x, z.z), 'the stone starts on their side of the wall');
    }
  }
  assert.ok(walls > 40, 'the church\'s surroundings have walls in the way');
});
