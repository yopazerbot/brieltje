import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { Rooms } from './rooms.mjs';
import { ARENAS } from '../shared/arenas.mjs';
import { homeAt } from '../shared/homes.mjs';
import { PORTALS } from '../shared/portals.mjs';

// The locked home checker (Game.homeGuard, server/homeGate.mjs strays): once a second the server puts out anyone who
// stands inside a code-locked home without its right now, standing still or not.
function setup() {
  const sessions = new Map();
  const game = new Game({ session: () => null, sessions, log() {} }, []);
  const sent = [];
  game.send = (_ws, m) => sent.push(m);
  game.broadcast = () => {};
  const grants = new Set(); // `${key}|${home}`
  game.homes = { granted: (key, id) => grants.has(`${key}|${id}`) };
  const player = (name, x, z, role = 'player') => {
    const p = {
      key: `k-${name}`, role, got: [], ws: { readyState: 1, OPEN: 1, send(d) { p.got.push(JSON.parse(d)); }, close() { p.closed = true; } }, alive: true, state: { x, y: 0, z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false },
      budget: 100, vbudget: 100, movedAt: Date.now(), warp: 0, stamp: 0, weapons: new Set(['pistol']), nades: [], window: Date.now(), msgs: 0, states: 0, others: 0, heard: 0,
    };
    sessions.set(p.key, { role });
    game.players.set(name, p);
    return p;
  };
  return { game, sent, grants, player };
}

const where = (p) => homeAt(p.state.x, p.state.z, p.state.y);

test('a player inside whose right is revoked is out within about a second, standing still', async () => {
  const { game, sent, grants, player } = setup();
  try {
    grants.add('k-a|bungalow');
    const a = player('a', 85, 188);
    assert.equal(where(a), 'bungalow');
    game.homeGuard(Date.now());
    assert.equal(where(a), 'bungalow', 'with the right: stays');
    grants.clear(); // revoked: no move message from the page after this
    const warp = a.warp;
    const t0 = Date.now();
    while (where(a) && Date.now() - t0 < 1500) await new Promise((r) => setTimeout(r, 50)); // the game's own clock
    const took = Date.now() - t0;
    assert.equal(where(a), null, 'out, by the server alone');
    assert.ok(took <= 1300, `within about a second (${took} ms)`);
    const out = PORTALS.find((p) => p.id === 'bungalow').out;
    assert.deepEqual([a.state.x, a.state.z], [out[0], out[1]], 'where the portal brings you out, as the page does');
    assert.notEqual(a.warp, warp, 'the others see a jump');
    assert.deepEqual(sent.filter((m) => m.t === 'homelock'), [{ t: 'homelock', id: 'bungalow' }], 'only their own page is told');
    assert.equal(game.gate.hides(a, player('b', 0, 30)), false, 'no longer hidden from the others');
  } finally {
    game.close();
  }
});

test('a player with the right stays, and nobody is told anything', () => {
  const { game, sent, grants, player } = setup();
  try {
    grants.add('k-a|house');
    const a = player('a', 6, 9);
    assert.equal(where(a), 'house');
    const before = { ...a.state, warp: a.warp };
    for (let i = 0; i < 3; i++) game.homeGuard(Date.now());
    assert.deepEqual({ ...a.state, warp: a.warp }, before);
    assert.deepEqual(sent, []);
  } finally {
    game.close();
  }
});

test('the admin stays inside every home without a code', () => {
  const { game, sent, player } = setup();
  try {
    const root = player('root', 6, 9, 'admin');
    const b = player('root2', 85, 188, 'admin');
    game.homeGuard(Date.now());
    assert.equal(where(root), 'house');
    assert.equal(where(b), 'bungalow');
    assert.deepEqual(sent, []);
  } finally {
    game.close();
  }
});

test('the right to one home is no right to another; the dead and the guards are left to their own rules', () => {
  const { game, sent, grants, player } = setup();
  try {
    grants.add('k-a|house');
    const a = player('a', 85, 188); // in the bungalow with the main house's right
    const dead = player('d', 85, 188);
    dead.alive = false;
    const guard = player('g', 6, 9);
    guard.guard = true;
    game.homeGuard(Date.now());
    assert.equal(where(a), null, 'out of the bungalow');
    assert.equal(where(dead), 'bungalow', 'the respawn places the dead (mayStand)');
    assert.equal(where(guard), 'house', 'a flag guard has no session');
    assert.equal(sent.filter((m) => m.t === 'homelock').length, 1);
  } finally {
    game.close();
  }
});

test('in a duel\'s room by the bungalow too: put out, inside the room\'s edge; the right and the admin stay', () => {
  const { game: main, grants } = setup();
  const rooms = new Rooms(main, (room) => {
    const g = new Game(main.auth, [], room);
    g.copyWorldFrom(main); // the homes' rights are the open world's
    return g;
  });
  const g = rooms.hostRoom('team', ARENAS.find((a) => a.id === 'bungalow'), 4).game;
  try {
    g.send = () => {};
    g.broadcast = () => {};
    const at = (key, role) => ({ key, role, alive: true, state: { x: 85, y: 0, z: 188 }, ws: { close() {} }, warp: 0, stamp: 0 });
    const a = at('k-a', 'player');
    const b = at('k-b', 'player');
    const root = at('k-root', 'admin');
    g.players.set('a', a).set('b', b).set('root', root);
    assert.ok(g.fence().inside(85, 188), 'the bungalow lies inside this room');
    grants.add('k-b|bungalow');
    g.homeGuard(Date.now());
    assert.equal(where(a), null, 'out');
    assert.ok(g.fence().inside(a.state.x, a.state.z), 'inside the room\'s edge');
    assert.equal(where(b), 'bungalow');
    assert.equal(where(root), 'bungalow');
  } finally {
    g.close();
    main.close();
  }
});

test('the cost with 200 players, a quarter inside a home', () => {
  const { game, grants, player } = setup();
  try {
    const n = 200;
    for (let i = 0; i < n; i++) {
      const inside = i % 4 === 0;
      player(`p${i}`, inside ? 6 : 0, inside ? 9 : 30 + i * 0.1);
      if (inside) grants.add(`k-p${i}|house`);
    }
    for (let i = 0; i < 50; i++) game.homeGuard(Date.now()); // warm up
    const runs = 1000;
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) game.homeGuard(Date.now());
    const ms = (performance.now() - t0) / runs;
    console.log(`homeGuard: ${n} players, ${ms.toFixed(4)} ms a run`);
    assert.ok(ms < 2, `${ms} ms a run`);
  } finally {
    game.close();
  }
});
