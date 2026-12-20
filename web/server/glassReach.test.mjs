import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Game, WALK_IN_PANES, SHOT_REACH, PANES_PER_S } from './game.mjs';
import { WALK_INS } from '../shared/homes.mjs';
import { paneSpots, PANE_SLACK } from './paneReach.mjs';
import { noShoot } from '../shared/zones.mjs';

// A broken pane (`glass`) was taken from anyone, from anywhere: a page could break every window of the village from
// one spot, dead or unarmed, from the school grounds or during a party game. Now only from a player who can fire, off
// the school grounds, never in a party game or a freeze, a couple of dozen a second, and only a pane within reach:
// within the guns' reach of where the server has the player, or within the radius of a blast the server set off for
// them a moment ago (as for the villagers and the cats). Each forged message below must break nothing.

const house = JSON.parse(readFileSync(new URL('../src/data/house_shell.json', import.meta.url), 'utf8'));
const SPOTS = paneSpots(house.prisms, house.doors);
const [PANE, AT] = [...SPOTS][0]; // a window of the main house's shell, and where it is

function setup() {
  const game = new Game({ session: () => null, store: { addStats: async () => {} } }, []);
  game.homes = { granted: () => true }; // the right to every home: only the reach and the gates are checked here
  game.broadcast = () => {};
  game.broadcastHome = () => {};
  game.send = () => {};
  const now = Date.now();
  const p = {
    ws: { readyState: 1, OPEN: 1, send() {} }, key: 'k-anna', role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
    state: { x: AT.x + 3, y: AT.y, z: AT.z + 3, yaw: 0, pitch: 0, armed: true, flying: false, w: 'rifle', c: false },
    weapons: new Set(['pistol']), nades: [0, 0], window: now, msgs: 0, states: 0, others: 0, budget: 100, vbudget: 100, movedAt: now,
    hp: 100, score: { kills: 0, deaths: 0, points: 0 }, thrown: [],
  };
  game.players.set('anna', p);
  /** `p` sends a broken pane `i` (its message counts of this second cleared): whether it is broken now. */
  const glass = (i = PANE) => {
    p.window = Date.now();
    p.msgs = p.others = 0;
    game.handle('anna', p, JSON.stringify({ t: 'glass', i }));
    return game.broken.has(i);
  };
  return { game, p, glass };
}

test('a pane near the shooter breaks', () => {
  const { glass } = setup();
  assert.equal(glass(), true);
});

test('a pane beyond the guns\' reach does not break; within the reach it does', () => {
  const { p, glass } = setup();
  const far = SHOT_REACH + PANE_SLACK + 5;
  p.state = { ...p.state, x: AT.x + far, z: AT.z };
  assert.equal(glass(), false, 'too far');
  p.state = { ...p.state, x: AT.x, y: AT.y + far, z: AT.z };
  assert.equal(glass(), false, 'too far above it (the height counts)');
  p.state = { ...p.state, x: AT.x + SHOT_REACH - 5, y: AT.y, z: AT.z };
  assert.equal(glass(), true, 'within reach');
});

test('far away, a blast the server set off for this player a moment ago breaks the panes around it', () => {
  const { p, glass } = setup();
  p.state = { ...p.state, x: AT.x + 500, z: AT.z };
  p.lastBlast = { x: AT.x + 1, y: AT.y, z: AT.z, at: Date.now() - 5000, w: 'bazooka' };
  assert.equal(glass(), false, 'a blast too long ago');
  p.lastBlast = { x: AT.x + 1, y: AT.y, z: AT.z, at: Date.now(), w: 'bazooka' };
  assert.equal(glass(), true, 'the blast of a moment ago');
});

test('a walked-into house\'s pane (its number only): within reach of the house, not from across the map', () => {
  const { p, glass } = setup();
  const i = WALK_INS.molenhoek_end.glass;
  assert.equal(glass(i), false, 'from the main house, far from it');
  p.state = { ...p.state, x: 1505, y: 9.5, z: -355 }; // in front of it (shared/homes.mjs BANDS)
  assert.equal(glass(i), true, 'at the house');
});

test('no pane from a player who is dead, unarmed, on the school grounds, or in a party game', () => {
  for (const [why, set] of [
    ['dead', (g, p) => (p.alive = false)],
    ['unarmed', (g, p) => (p.state = { ...p.state, armed: false })],
    ['in a drop', (g, p) => (p.drop = { until: Date.now() + 60_000 })],
    ['a party game', (g) => Object.defineProperty(g.modes, 'noShooting', { get: () => true })],
  ]) {
    const { game, p, glass } = setup();
    set(game, p);
    assert.equal(glass(), false, why);
  }
  // On the school grounds (shared/zones.mjs), far from the main house: the reach let through to see this gate alone.
  const { game, p, glass } = setup();
  game.paneInReach = () => true;
  p.state = { ...p.state, x: 470, z: -815 };
  assert.ok(noShoot(p.state.x, p.state.z), 'a spot on the school grounds');
  assert.equal(glass(), false, 'on the school grounds');
});

test('at most PANES_PER_S panes a second from one player', () => {
  // The windows of a walked-into house (numbers only on the server), the reach let through to see this gate alone.
  const { game, p } = setup();
  game.paneInReach = () => true;
  // Two walked-into houses' windows together: more than one second's worth.
  const n = PANES_PER_S + 6;
  const panes = ['kapellenhoek_home', 'molenhoek_end', 'friends_house', 'molenhoek_home'].flatMap((h) => Array.from({ length: WALK_IN_PANES[h].windows }, (_, k) => WALK_INS[h].glass + k)).slice(0, n);
  assert.equal(panes.length, n, 'enough panes to try');
  p.window = Date.now();
  for (const i of panes) {
    p.msgs = p.others = 0;
    game.handle('anna', p, JSON.stringify({ t: 'glass', i }));
  }
  assert.equal(game.broken.size, PANES_PER_S, 'the rest of that second refused');
  p.glassAt -= 1000; // a second later
  p.msgs = p.others = 0;
  game.handle('anna', p, JSON.stringify({ t: 'glass', i: panes[n - 1] }));
  assert.equal(game.broken.size, PANES_PER_S + 1, 'the next second, more');
});

test('a blast still on its way breaks panes after its thrower died or holstered', () => {
  for (const [why, set] of [
    ['died', (p) => (p.alive = false)],
    ['holstered', (p) => (p.state = { ...p.state, armed: false })],
  ]) {
    const { p, glass } = setup();
    p.lastBlast = { x: p.state.x, y: p.state.y, z: p.state.z, w: 'grenade', at: Date.now() };
    set(p);
    assert.equal(glass(), true, why);
  }
});

test('one who died or holstered breaks panes only near their own blast, never from where they now stand', () => {
  const { p, glass } = setup();
  p.alive = false;
  assert.equal(glass(), false, 'no blast: nothing, though the pane is near');
  p.lastBlast = { x: p.state.x + 150, y: p.state.y, z: p.state.z, w: 'grenade', at: Date.now() };
  assert.equal(glass(), false, 'a blast far from the pane: nothing');
});
