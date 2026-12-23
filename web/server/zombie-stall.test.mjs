// The stall in the Zombies game on the server (server/zombies.mjs buy, beat and bonus; shared/stall.mjs):
// a page only says "I buy a claymore" (zbuy, one field). The coins, the price, the break, who buys and
// what it gives are the server's. One test per attack class: the forged, replayed, raced and
// out-of-place messages a page could send, and what the server does with each.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { makeBounds } from '../shared/bounds.mjs';
import { arenaOf, ARENAS } from '../shared/arenas.mjs';
import { LOOT } from '../shared/loot.mjs';
import { priceOf, STALL, stallSpot } from '../shared/stall.mjs';
import { BIG, breakAfter, makeNav, RUNNER } from '../shared/zombies.mjs';
import { Game } from './game.mjs';
import { Rooms } from './rooms.mjs';
import { ZombieGame } from './zombies.mjs';
import { aimFor, openSight } from './testAim.mjs';

const GRENADE = JSON.parse(readFileSync(new URL('../shared/grenade.json', import.meta.url), 'utf8'));
const edge = makeBounds([[-40, -40], [40, -40], [40, 40], [-40, 40]]);
const nav = makeNav({ prisms: [], height: () => 0, edge });
const BAD = ['__proto__', 'constructor', 'toString', '', 'ammo', 'scope', 'stakes', 'lull', 5, null, {}, ['medkit'], 'MEDKIT', undefined];

function player(x) {
  return {
    key: `k-${x}`, role: 'player', alive: true, hp: 100, protectedUntil: 0, ws: [],
    state: { x, y: 0, z: 0, yaw: 0, pitch: 0, armed: true, flying: false, w: 'pistol', c: false },
    weapons: new Set(['pistol']), nades: Array(GRENADE.carry).fill(0), thrown: [], score: { kills: 0, deaths: 0, points: 0 },
  };
}

/** A real game server with a Zombies game on an open field, in the break: players `a` and `b` side by side. */
function fixture() {
  const game = new Game({ session: () => null }, []);
  openSight(game); // players placed at will on the house's blocks (the walls' own checks: hitCheck.test.mjs)
  const all = [];
  game.broadcast = (m) => all.push(m);
  game.send = (ws, m) => ws?.push(m);
  game.stats = () => {};
  game.zombieGround = () => ({ nav, spots: nav.spawnSpots(), home: { x: 0, z: 0 }, edge, stall: { x: 0, y: 0, z: 0 } });
  game.players.set('a', player(0));
  game.players.set('b', player(0.5));
  const z = new ZombieGame(game, game.modes, ['a', 'b'], Date.now());
  game.modes.state = { kind: 'zombies', phase: 'break', until: 0, z };
  z.horde.phase = 'break';
  const a = game.players.get('a');
  const b = game.players.get('b');
  /** What each page was told as the game began; then the pages' logs start empty */
  const started = { a: [...a.ws], b: [...b.ws] };
  a.ws.length = 0;
  b.ws.length = 0;
  /** A message from `name`'s page, as the socket hands it to the server; the stall's and the shot's rate cleared first unless `keep`. */
  const say = (name, m, keep = false) => {
    const p = game.players.get(name);
    if (!keep) p.nextBuy = p.nextZombie = 0;
    aimFor(game, p, m); // an honest page looks at whom it shoots (server/hitCheck.mjs)
    game.handle(name, p, JSON.stringify(m));
  };
  const of = (p, t) => p.ws.filter((m) => m.t === t);
  const coins = (name) => z.stall.of(name);
  const lastCoins = (p) => of(p, 'zcoins').at(-1);
  const codes = (p) => of(p, 'system').map((m) => m.code);
  /** A zombie the server has, `hp` left, 5 m in front of the players. */
  const zombie = (id, kind = 0, hp = 1, x = 5) => z.horde.zombies.set(id, { id, kind, x, y: 0, z: 0, yaw: 0, hp, act: 'walk' });
  /** One shot of `w` on zombie `id`: one body hit (a shotgun: one pellet). */
  const shoot = (name, id, w = 'pistol') => say(name, { t: 'zhit', w, hits: [[id, 1, 0]] });
  return { game, z, all, a, b, started, say, of, coins, lastCoins, codes, zombie, shoot };
}

/** The kit's numbers and the coins of `name`, to compare before and after. */
const snap = (f, name) => {
  const p = f.game.players.get(name);
  return JSON.stringify({ c: f.coins(name), n: f.z.stall.view(name).n, kit: f.z.loot.kits.get(name) ?? null, hp: p.hp, w: [...p.weapons] });
};

test('1. coin forgery: no message carries coins; only a kill the server decided pays, and only its shooter', () => {
  const f = fixture();
  const { z, a, b, say, coins, zombie, shoot } = f;
  // Fields a page could add to a purchase, and the server's own messages sent up: nothing changes.
  for (const extra of [{ coins: 99999 }, { price: 0 }, { price: -500 }, { n: [0, 0, 0, 0, 0, 0] }, { c: 99999 }]) say('a', { t: 'zbuy', k: 'turret', ...extra });
  say('a', { t: 'zcoins', c: 99999, n: [] });
  say('a', { t: 'zgift', kind: 'turret', kit: { turrets: 1 } });
  say('a', { t: 'system', code: 'zBonus', args: { n: 99999 } });
  assert.equal(coins('a'), 0);
  assert.equal(z.loot.kit('a').turrets, 0);
  assert.deepEqual(f.codes(a), Array(5).fill('zStallShort'), 'each purchase refused for want of coins');
  // Shots at a zombie that is down already, or that the server doesn't have: no coins.
  zombie(1, 0, 1);
  z.horde.zombies.get(1).act = 'down';
  shoot('a', 1);
  shoot('a', 4242);
  assert.equal(coins('a'), 0);
  // Checked kills: a walker 10, a runner 15, a big one 100, to the shooter alone.
  zombie(2, 0, 1);
  shoot('a', 2);
  assert.equal(coins('a'), STALL.kill.walker);
  zombie(3, RUNNER, 1);
  shoot('a', 3);
  assert.equal(coins('a'), STALL.kill.walker + STALL.kill.runner);
  zombie(4, BIG, 1);
  shoot('a', 4);
  assert.equal(coins('a'), STALL.kill.walker + STALL.kill.runner + STALL.kill.big);
  assert.equal(coins('b'), 0, 'nobody else');
  assert.equal(f.of(b, 'zcoins').length, 0, 'and b\'s page hears nothing of it');
  assert.equal(f.lastCoins(a).c, 125, 'a\'s page is told');
  // A shot refused for its own reasons (a gun not held, too many pellets) beats nothing and pays nothing.
  zombie(5, 0, 1);
  say('a', { t: 'zhit', w: 'rifle', hits: [[5, 1, 0]] });
  say('a', { t: 'zhit', w: 'pistol', hits: [[5, 5, 0]] });
  assert.equal(coins('a'), 125);
});

test('2. attribution: the last hit gets the coins; a turret\'s, a claymore\'s and a grenade\'s kill pay their owner', () => {
  const f = fixture();
  const { z, a, b, coins, zombie, shoot } = f;
  zombie(1, 0, 40);
  shoot('a', 1); // 34: hurt
  assert.equal(coins('a'), 0);
  shoot('b', 1); // the last hit
  assert.equal(coins('b'), STALL.kill.walker);
  assert.equal(coins('a'), 0);
  // The turret's shot and the claymore's blast, as the tick hands them out (shared/loot.mjs tick).
  zombie(2, 0, 1);
  zombie(3, RUNNER, 1);
  const now = Date.now();
  z.horde.tick = () => [];
  z.loot.tick = () => ({ gone: [], booms: [{ mine: { id: 70, x: 5, y: 0, z: 0, yaw: 0, owner: 'b' }, ids: [3] }], broke: [], worn: 0, shots: [{ turret: { id: 60, owner: 'a', rounds: 9 }, id: 2 }], spent: [], faded: [] });
  z.tick(now, 50);
  assert.equal(coins('a'), STALL.kill.walker, 'the turret\'s owner');
  assert.equal(coins('b'), STALL.kill.walker + STALL.kill.runner, 'the claymore\'s owner');
  // A blast set off or checked by the server.
  zombie(4, 0, 1, 2);
  z.blast('a', { x: 2, y: 0, z: 0 }, 3, 200, 'nade', now);
  assert.equal(coins('a'), 2 * STALL.kill.walker);
  assert.equal(f.lastCoins(a).c, 20);
  assert.equal(f.lastCoins(b).c, 25);
});

test('3. buying for another player: the buyer is the socket\'s player; a name or for field is never read', () => {
  const f = fixture();
  const { z, a, b, say } = f;
  z.stall.coins.set('a', 500);
  const before = snap(f, 'b');
  say('a', { t: 'zbuy', k: 'claymore', name: 'b', for: 'b', by: 'b', to: 'b' });
  assert.equal(z.stall.of('a'), 500 - priceOf('claymore', 0));
  assert.equal(z.loot.kit('a').claymores, 1);
  assert.equal(snap(f, 'b'), before, 'b untouched');
  assert.equal(f.of(b, 'zgift').length + f.of(b, 'zcoins').length, 0);
  assert.equal(f.of(a, 'zgift').at(-1).kind, 'claymore');
});

test('4. outside the break: a wave or the end answers shut; the end screen and no game answer nothing', () => {
  const f = fixture();
  const { game, z, a, say, coins } = f;
  z.stall.coins.set('a', 5000);
  for (const phase of ['wave', 'over']) {
    z.horde.phase = phase;
    a.ws.length = 0;
    say('a', { t: 'zbuy', k: 'medkit' });
    assert.deepEqual(f.codes(a), ['zStallShut'], phase);
    assert.equal(f.lastCoins(a).c, 5000);
  }
  z.horde.phase = 'break';
  for (const state of [{ kind: 'zombies', phase: 'done', until: 0, z }, { kind: 'free' }]) {
    game.modes.state = state;
    a.ws.length = 0;
    say('a', { t: 'zbuy', k: 'claymore' });
    assert.equal(a.ws.length, 0, `${state.kind} ${state.phase ?? ''}: nothing`);
  }
  game.modes.state = { kind: 'zombies', phase: 'break', until: 0, z };
  assert.equal(coins('a'), 5000);
  assert.equal(z.loot.kit('a').claymores, 0);
  // The tick that ends the break starts the wave (the horde's own): a purchase after it is refused.
  const now = Date.now();
  z.horde.until = now - 1;
  z.tick(now, 50);
  assert.equal(z.horde.phase, 'wave');
  a.ws.length = 0;
  say('a', { t: 'zbuy', k: 'claymore' });
  assert.deepEqual(f.codes(a), ['zStallShut']);
  assert.equal(coins('a'), 5000);
  assert.equal(z.loot.kit('a').claymores, 0);
});

test('5. who: down, unarmed, in a car or not in the game buys nothing, in silence; a malformed kind changes nothing', () => {
  const f = fixture();
  const { game, z, a, say } = f;
  game.players.set('c', player(1));
  const c = game.players.get('c');
  for (const n of ['a', 'c']) z.stall.coins.set(n, 5000);
  a.hp = 40;
  const before = snap(f, 'a');
  const cases = [
    ['down', () => (a.alive = false), () => (a.alive = true)],
    ['down until the wave is beaten', () => z.down.add('a'), () => z.down.delete('a')],
    ['unarmed', () => (a.state.armed = false), () => (a.state.armed = true)],
    ['no state', () => { a.saved = a.state; a.state = undefined; }, () => (a.state = a.saved)],
    ['in a car', () => (game.inCar = (n) => n === 'a'), () => delete game.inCar],
  ];
  for (const [why, set, undo] of cases) {
    set();
    say('a', { t: 'zbuy', k: 'medkit' });
    undo();
    assert.equal(snap(f, 'a'), before, why);
    assert.equal(a.ws.length, 0, `${why}: silent`);
  }
  say('c', { t: 'zbuy', k: 'claymore' });
  assert.equal(z.stall.of('c'), 5000, 'not in z.players');
  assert.equal(c.ws.length, 0);
  for (const k of BAD) {
    assert.doesNotThrow(() => say('a', { t: 'zbuy', k }));
    assert.equal(snap(f, 'a'), before, `k ${JSON.stringify(k)}`);
  }
  say('a', { t: 'zbuy' });
  game.handle('a', a, '["zbuy","medkit"]');
  game.handle('a', a, 'null');
  assert.equal(snap(f, 'a'), before, 'no kind, an array, null');
  assert.equal(a.ws.length, 0);
  assert.equal(z.loot.kit('a').ammo.length, 0, 'never the bigger ammo pack through the stall');
});

test('6. replay, flood and race: one purchase per 300 ms; a replay pays the next price; never below 0; the cap holds', () => {
  const f = fixture();
  const { z, a, say, coins } = f;
  z.stall.coins.set('a', 1000);
  for (let i = 0; i < 10; i++) say('a', { t: 'zbuy', k: 'nades' }, true);
  assert.equal(z.loot.kit('a').nades, LOOT.nades, 'ten in one go: one purchase');
  assert.equal(coins('a'), 1000 - 120);
  a.nextBuy = 0; // 300 ms on
  say('a', { t: 'zbuy', k: 'nades' }, true);
  assert.equal(z.loot.kit('a').nades, LOOT.nadesCarry);
  assert.equal(coins('a'), 1000 - 120 - 160, 'the replay pays the higher price');
  // A refused purchase counts for the rate too.
  a.ws.length = 0;
  say('a', { t: 'zbuy', k: 'nades' });
  say('a', { t: 'zbuy', k: 'medkit' }, true);
  assert.deepEqual(f.codes(a), ['zStallFull'], 'the second, at once after a refused one: not looked at');
  // Coins for one: two purchases back to back give one, and a balance of 0 or more.
  z.stall.coins.set('a', priceOf('claymore', 0));
  say('a', { t: 'zbuy', k: 'claymore' });
  say('a', { t: 'zbuy', k: 'claymore' });
  assert.equal(z.loot.kit('a').claymores, 1);
  assert.equal(coins('a'), 0);
  assert.ok(coins('a') >= 0);
  // At the cap a kill pays nothing more.
  z.stall.coins.set('a', STALL.max);
  f.zombie(9, BIG, 1);
  f.shoot('a', 9);
  assert.equal(coins('a'), STALL.max);
});

test('7. the server\'s own effect: health on its count, a crate\'s gun that counts, a vest that soaks; told to the buyer alone', () => {
  const f = fixture();
  const { game, z, a, b, all, say, zombie, shoot } = f;
  z.stall.coins.set('a', 5000);
  a.hp = 40;
  say('a', { t: 'zbuy', k: 'medkit', hp: 1 });
  assert.equal(a.hp, 90);
  assert.equal(f.of(a, 'zgift').at(-1).hp, 90);
  a.weapons = new Set(['pistol', 'rifle', 'sniper']);
  say('a', { t: 'zbuy', k: 'gun', w: 'bazooka' });
  assert.ok(a.weapons.has('shotgun'));
  assert.ok(!a.weapons.has('bazooka'));
  a.state.w = 'shotgun';
  zombie(1, 0, 1);
  shoot('a', 1, 'shotgun');
  assert.equal(z.horde.zombies.get(1).act, 'down', 'a later shot with it counts');
  say('a', { t: 'zbuy', k: 'armor' });
  assert.equal(z.loot.kit('a').armor, LOOT.armor);
  zombie(2, 0, 100, 1);
  z.horde.tick = () => [{ type: 'swipe', name: 'a', id: 2, damage: 20 }];
  z.tick(Date.now(), 50);
  assert.equal(a.hp, 90, 'the vest took the swipe');
  assert.equal(z.loot.kit('a').armor, LOOT.armor - 20);
  // Nothing of it to b, and nothing about coins in any broadcast or in the public view.
  assert.equal(f.of(b, 'zgift').length + f.of(b, 'zcoins').length, 0);
  const keys = new Set();
  const walk = (v) => {
    if (v && typeof v === 'object') for (const [k, w] of Object.entries(v)) if (w !== undefined) keys.add(k), walk(w);
  };
  walk(all);
  walk(z.view(Date.now()));
  walk(game.modes.view?.(Date.now()));
  for (const k of ['c', 'coins', 'stall', 'bought']) assert.ok(!keys.has(k), `no ${k} in a broadcast`);
  assert.ok(!all.some((m) => m.t === 'zcoins' || m.code === 'zBonus'));
});

/** A wave begins and is beaten on the horde's own events (wave `n`), with whoever fights at each moment. */
const wave = (z, n, between = () => {}) => {
  z.horde.wave = n;
  z.horde.tick = () => [{ type: 'wave', wave: n, count: 5, big: false, bigs: 0, runners: 0 }];
  z.tick(Date.now(), 50);
  between();
  z.horde.tick = () => [{ type: 'cleared', wave: n, ms: breakAfter(n) }];
  z.tick(Date.now(), 50);
  z.horde.tick = () => [];
};

test('8. the wave bonus: full when standing, half when down, counted before revive, said after the wave line', () => {
  const f = fixture();
  const { game, z, a, b } = f;
  game.broadcast = (m) => {
    f.all.push(m);
    for (const p of game.players.values()) p.ws.push(m); // here everyone hears the wave's own lines, in order
  };
  game.players.set('c', player(1));
  const c = game.players.get('c');
  c.state.armed = false; // an onlooker
  wave(z, 3, () => {
    b.alive = false;
    z.down.add('b');
  });
  assert.equal(z.stall.of('a'), 35, 'standing: the full bonus');
  assert.equal(z.stall.of('b'), 17, 'down: half, rounded down');
  assert.equal(z.stall.of('c'), 0, 'an unarmed onlooker: nothing');
  assert.equal(z.down.size, 0, 'and then revived');
  const line = (p) => f.of(p, 'system').find((m) => m.code === 'zBonus');
  assert.deepEqual(line(a).args, { n: 35 });
  assert.deepEqual(line(b).args, { n: 17 });
  assert.equal(line(c), undefined);
  assert.equal(f.lastCoins(b).c, 17);
  const codes = f.of(a, 'system').map((m) => m.code);
  assert.ok(codes.indexOf('zCleared') >= 0 && codes.indexOf('zCleared') < codes.indexOf('zBonus'), `the bonus after "wave beaten": ${codes}`);
  assert.deepEqual(f.of(a, 'system').find((m) => m.code === 'zCleared').args, { n: 3, s: 18 }, 'the line names the break after wave 3');
});

test('9. the wave bonus only for who fought in the wave: not from a car, not for arming at the last moment', () => {
  const f = fixture();
  const { game, z, a, b } = f;
  // b sits armed in a car all wave: the horde never counts them.
  game.inCar = (n) => n === 'b';
  wave(z, 2);
  assert.equal(z.stall.of('a'), 30);
  assert.equal(z.stall.of('b'), 0, 'armed in a car: no bonus');
  // b gets out, but stays unarmed as the wave begins and arms just before its last zombie falls.
  delete game.inCar;
  b.state.armed = false;
  wave(z, 3, () => (b.state.armed = true));
  assert.equal(z.stall.of('b'), 0, 'armed at the last moment: no bonus');
  assert.equal(z.stall.of('a'), 30 + 35);
  // A fighter as the wave began who sits in a car at its end: nothing either.
  wave(z, 4, () => (game.inCar = (n) => n === 'a'));
  delete game.inCar;
  assert.equal(z.stall.of('a'), 30 + 35);
  assert.equal(z.stall.of('b'), 40, 'b fought all of wave 4');
});

test('10. coins belong to a session: another one under the name starts at 0; the same one coming back keeps them', () => {
  const f = fixture();
  const { game, z, a } = f;
  // Every page is told 0 as the game begins (never the last game's coins).
  assert.deepEqual(f.started.a.filter((m) => m.t === 'zcoins'), [{ t: 'zcoins', c: 0, n: [0, 0, 0, 0, 0, 0, 0] }]);
  assert.deepEqual(f.started.b.filter((m) => m.t === 'zcoins'), [{ t: 'zcoins', c: 0, n: [0, 0, 0, 0, 0, 0, 0] }]);
  // A dropped connection and back within the game, the same session: coins and purchases told again.
  z.stall.coins.set('a', 400);
  f.say('a', { t: 'zbuy', k: 'claymore' });
  z.leave('a', a, Date.now());
  game.players.delete('a');
  const back = player(0); // the same key: the same session
  game.players.set('a', back);
  z.join('a', back);
  assert.deepEqual(f.of(back, 'zcoins').at(-1), { t: 'zcoins', c: 250, n: [0, 0, 1, 0, 0, 0, 0] });
  // The name taken by another session once that one is gone: it starts at 0, and its prices at the first.
  z.leave('a', back, Date.now());
  game.players.delete('a');
  const other = player(0);
  other.key = 'someone-else';
  game.players.set('a', other);
  z.join('a', other);
  assert.deepEqual(f.of(other, 'zcoins').at(-1), { t: 'zcoins', c: 0, n: [0, 0, 0, 0, 0, 0, 0] });
  assert.equal(z.stall.of('a'), 0);
  // A kill credited to the name while nobody holds it pays the name; a new session still starts clean.
  z.stall.coins.set('a', 0);
  game.players.delete('a');
  f.zombie(1, BIG, 1);
  z.damage(1, 12, 'a', 'turret', Date.now());
  assert.equal(z.stall.of('a'), 100);
  const third = player(0);
  third.key = 'a-third';
  game.players.set('a', third);
  z.join('a', third);
  assert.equal(z.stall.of('a'), 0);
  assert.deepEqual(f.of(third, 'zcoins').at(-1), { t: 'zcoins', c: 0, n: [0, 0, 0, 0, 0, 0, 0] });
  // Someone new hears 0 on joining.
  const d = player(2);
  game.players.set('d', d);
  z.join('d', d);
  assert.deepEqual(f.of(d, 'zcoins'), [{ t: 'zcoins', c: 0, n: [0, 0, 0, 0, 0, 0, 0] }]);
});

test('11. remote purchase: only where the server holds the buyer to be counts; a message naming a place is never read', () => {
  const f = fixture();
  const { z, a, b, say, coins, codes } = f;
  z.stall.coins.set('a', 500);
  z.stall.coins.set('b', 500);
  a.hp = 40;
  a.state.x = 30; // 30 m from the stall, on the server's own record
  const before = snap(f, 'a');
  const beforeB = snap(f, 'b');
  say('a', { t: 'zbuy', k: 'medkit' });
  assert.deepEqual(codes(a), ['zStallFar'], 'refused with its word why');
  assert.equal(snap(f, 'a'), before, 'coins, counts, kit and health unchanged');
  assert.equal(f.lastCoins(a).c, 500, 'a is told its coins again');
  assert.equal(f.of(b, 'zcoins').length + f.of(b, 'system').length, 0, 'b hears nothing');
  // Fields a page could add to put itself at the stall: never looked at.
  a.ws.length = 0;
  say('a', { t: 'zbuy', k: 'medkit', x: 0, y: 0, z: 0, near: true, at: { x: 30, y: 0, z: 0 }, stall: { x: 30, y: 0, z: 0 }, state: { x: 0 } });
  assert.deepEqual(codes(a), ['zStallFar']);
  assert.equal(snap(f, 'a'), before);
  // The server's own record at 3.4 m: it buys.
  a.ws.length = 0;
  a.state.x = 3.4;
  say('a', { t: 'zbuy', k: 'medkit' });
  assert.equal(coins('a'), 500 - priceOf('medkit', 0));
  assert.equal(a.hp, 90);
  assert.equal(f.of(a, 'zgift').at(-1).kind, 'medkit');
  // 1.7 m above (a roof over the stall): refused.
  a.ws.length = 0;
  a.state.x = 0;
  a.state.y = 1.7;
  say('a', { t: 'zbuy', k: 'claymore' });
  assert.deepEqual(codes(a), ['zStallFar']);
  assert.equal(z.loot.kit('a').claymores, 0);
  a.state.y = 0;
  // A game without a stall sells nothing.
  a.ws.length = 0;
  z.stallAt = null;
  say('a', { t: 'zbuy', k: 'claymore' });
  assert.deepEqual(codes(a), ['zStallFar']);
  assert.equal(z.loot.kit('a').claymores, 0);
  z.stallAt = { x: 0, y: 0, z: 0 };
  // In a wave from 30 m: shut first, as before.
  a.ws.length = 0;
  a.state.x = 30;
  z.horde.phase = 'wave';
  say('a', { t: 'zbuy', k: 'claymore' });
  assert.deepEqual(codes(a), ['zStallShut']);
  z.horde.phase = 'break';
  // Ten forged messages at once: one answer (the rate comes first and counts refusals).
  a.ws.length = 0;
  for (let i = 0; i < 10; i++) say('a', { t: 'zbuy', k: 'claymore', x: 0, z: 0 }, i > 0);
  assert.deepEqual(codes(a), ['zStallFar']);
  assert.equal(f.of(a, 'zcoins').length, 1);
  assert.equal(snap(f, 'b'), beforeB, 'b untouched throughout');
});

test('12. the real ground: every place\'s stall stands where the zombies cannot', () => {
  const game = new Game({ session: () => null }, []);
  for (const a of ARENAS) {
    const g = game.zombieGround(arenaOf(a.id));
    const s = g.stall;
    assert.ok(s && [s.x, s.y, s.z].every(Number.isFinite), a.id);
    assert.equal(s.x, stallSpot(a.id).x);
    assert.equal(s.z, stallSpot(a.id).z);
    assert.equal(g.nav.walkable(s.x, s.z), false, `${a.id}: its square is shut`);
  }
});

test('13. two games at once: the open world\'s at the house and a room\'s at the church; each sells only at its own stall', () => {
  const auth = { log() {}, addressOf: () => '192.0.2.1', session: () => null, store: { saveZombieRun: async () => true, addStats: async () => {}, setMeta: async () => {} } };
  const main = new Game(auth);
  const made = [];
  const rooms = new Rooms(main, (room) => {
    const g = new Game(auth, undefined, room);
    made.push(g);
    return g;
  });
  try {
    const { id } = rooms.create({ username: 'bert', role: 'player' }, 'church').room;
    const room = rooms.rooms.get(id).game;
    /** A Zombies game in the break at `place` in `game`, its one player `name`, 500 coins; their page's messages logged. */
    const zombiesIn = (game, place, name) => {
      game.send = (ws, m) => ws?.push(m);
      game.broadcast = () => {};
      game.stats = () => {};
      game.players.set(name, player(0));
      const z = new ZombieGame(game, game.modes, [name], Date.now(), arenaOf(place));
      game.modes.state = { kind: 'zombies', phase: 'break', until: 0, z };
      z.horde.phase = 'break';
      z.stall.coins.set(name, 500);
      return z;
    };
    const zMain = zombiesIn(main, 'house', 'anna');
    const zRoom = zombiesIn(room, 'church', 'bert');
    const house = zMain.stallAt, church = zRoom.stallAt;
    assert.ok(house && church && Math.hypot(house.x - church.x, house.z - church.z) > 100, 'two stalls far apart');
    /** `name` in `game` stands at `at` and buys a claymore: the codes their page got back. */
    const buyAt = (game, name, at) => {
      const p = game.players.get(name);
      Object.assign(p.state, { x: at.x + 1, y: at.y, z: at.z });
      p.ws.length = 0;
      p.nextBuy = 0;
      game.handle(name, p, JSON.stringify({ t: 'zbuy', k: 'claymore' }));
      return p.ws.filter((m) => m.t === 'system').map((m) => m.code);
    };
    // At the other game's stall: refused, nothing charged, nothing given, the other game untouched.
    assert.deepEqual(buyAt(main, 'anna', church), ['zStallFar'], 'anna (open world) at the room\'s stall');
    assert.deepEqual(buyAt(room, 'bert', house), ['zStallFar'], 'bert (room) at the open world\'s stall');
    assert.equal(zMain.stall.of('anna'), 500);
    assert.equal(zRoom.stall.of('bert'), 500);
    assert.equal(zMain.loot.kit('anna').claymores, 0);
    assert.equal(zRoom.loot.kit('bert').claymores, 0);
    // At their own: bought, in their own game only.
    assert.deepEqual(buyAt(main, 'anna', house), []);
    assert.deepEqual(buyAt(room, 'bert', church), []);
    assert.equal(zMain.stall.of('anna'), 500 - priceOf('claymore', 0));
    assert.equal(zRoom.stall.of('bert'), 500 - priceOf('claymore', 0));
    assert.equal(zMain.loot.kit('anna').claymores, 1);
    assert.equal(zRoom.loot.kit('bert').claymores, 1);
    assert.equal(zMain.stall.of('bert') + zRoom.stall.of('anna'), 0, 'neither game knows the other\'s player');
    assert.equal(zRoom.loot.kits.has('anna') || zMain.loot.kits.has('bert'), false);
  } finally {
    for (const g of [main, ...made]) {
      g.players.clear(); // their pages are logs here, not sockets to close
      g.close();
    }
  }
});

test('14. the assault rifle is no stall ware: a zbuy naming it is refused, costs nothing and gives no gun; the crate sells', () => {
  const f = fixture();
  const { z, a, say } = f;
  z.stall.coins.set('a', 5000);
  const before = snap(f, 'a');
  for (const k of ['rifle', 'Rifle', 'assault rifle']) {
    say('a', { t: 'zbuy', k });
    assert.equal(snap(f, 'a'), before, `k ${k}`);
  }
  assert.equal(a.weapons.has('rifle'), false);
  assert.equal(f.of(a, 'zgift').length, 0);
  say('a', { t: 'zbuy', k: 'gun' }); // the stall itself is open: its own gun sells
  assert.equal(f.of(a, 'zgift').length, 1);
  assert.ok(z.stall.of('a') < 5000);
});

test('15. one shotgun shot is eight pellets on the zombies: a volley over that budget beats nothing, the eight split counts', () => {
  const f = fixture();
  const { z, a, say, zombie } = f;
  a.weapons.add('shotgun');
  a.state.w = 'shotgun';
  const hp = (id) => z.horde.zombies.get(id).hp;
  // One shot: a pellet on one zombie, the other seven on the next (server/hitCheck.mjs fireClock: one shot's pellets).
  zombie(1, 0, 500);
  zombie(2, 0, 500, 6);
  say('a', { t: 'zhit', w: 'shotgun', hits: [[1, 1, 0]] });
  say('a', { t: 'zhit', w: 'shotgun', hits: [[2, 7, 0]] }, true);
  assert.ok(hp(1) < 500 && hp(2) < 500, 'the shot\'s eight pellets, split over two');
  // Forged: one pellet asks the shot's clock, then a full eight more in the same moment, the gun's pace not yet come.
  zombie(3, 0, 500);
  zombie(4, 0, 500, 6);
  say('a', { t: 'zhit', w: 'shotgun', hits: [[3, 1, 0]] });
  say('a', { t: 'zhit', w: 'shotgun', hits: [[4, 8, 0]] }, true);
  assert.ok(hp(3) < 500, 'the first pellet counts');
  assert.equal(hp(4), 500, 'nine pellets in one shot: the eight more beat nothing');
});

test('helping up pays once a wave for each teammate, and only the helper hears it', () => {
  const f = fixture();
  const now = Date.now();
  f.z.horde.phase = 'wave';
  const fall = () => {
    Object.assign(f.b, { alive: false, hp: 0 });
    f.z.downed('b');
  };
  fall();
  f.z.up('b', f.b, 'a', now);
  assert.equal(f.coins('a'), STALL.revive);
  assert.ok(f.codes(f.a).includes('zHelped'));
  assert.equal(f.coins('b'), 0);
  assert.ok(!f.codes(f.b).includes('zHelped'));
  fall();
  f.z.up('b', f.b, 'a', now); // down on purpose again: nothing more this wave (reward farming)
  assert.equal(f.coins('a'), STALL.revive);
  assert.equal(f.z.view(now).helps.a, 2, 'both count on the end screen');
  f.z.waveStarted({ wave: 2, count: 5, bigs: 0, big: false, sort: 'plain' });
  fall();
  f.z.up('b', f.b, 'a', now);
  assert.equal(f.coins('a'), 2 * STALL.revive);
});

test('a special wave beaten makes who fought and stands whole again, by the server\'s count; a plain one does not', () => {
  const f = fixture();
  f.a.hp = 30;
  f.b.hp = 40;
  f.z.waveFighters = new Set(['a']);
  f.z.restore(6);
  assert.equal(f.a.hp, 30);
  f.z.restore(7);
  assert.equal(f.a.hp, LOOT.health);
  assert.deepEqual(f.of(f.a, 'zgift').map((m) => [m.kind, m.hp]), [['whole', LOOT.health]]);
  assert.equal(f.b.hp, 40, 'not in the wave: nothing');
  Object.assign(f.a, { alive: false, hp: 0 });
  f.z.restore(9);
  assert.equal(f.a.hp, 0, 'nobody comes back up by it');
});
