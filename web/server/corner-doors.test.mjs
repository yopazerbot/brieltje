import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Game } from './game.mjs';
import { homeOfDoor } from '../shared/homes.mjs';
import { arenaOf } from '../shared/arenas.mjs';

// The doors and panes of the café on the corner by the church, on the game server (24 Dec 2026): public, each message held to
// the same checks as the other two cafés' (server/keet-doors.test.mjs, server/sparrenhof-doors.test.mjs): only ids and
// numbers that exist, from someone who can reach them, at a pace.
function setup() {
  const game = new Game({ session: () => null }, []);
  game.homes = { granted: () => false };
  const player = (name, x, z, role = 'guest') => {
    const p = {
      key: `k-${name}`, role, got: [], ws: { readyState: 1, OPEN: 1, send(d) { p.got.push(JSON.parse(d)); } }, alive: true, state: { x, y: 6, z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol' },
      budget: 100, vbudget: 100, movedAt: Date.now(), warp: 0, stamp: 0, weapons: new Set(['pistol']), nades: [], window: Date.now(), msgs: 0, states: 0, others: 0,
    };
    game.players.set(name, p);
    return p;
  };
  const send = (name, p, m) => game.handle(name, p, JSON.stringify(m));
  const door = (name, p, id, open = true) => {
    p.nextDoor = 0;
    send(name, p, { t: 'door', id, open, dir: 1 });
  };
  return { game, player, send, door };
}
const IDS = ['hoek-front', 'hoek-side', 'hoek-yard', 'hoek-back', 'hoek-toilet1', 'hoek-toilet2'];
const [X, Z] = [553, -752]; // in the taproom
const CAFE = JSON.parse(readFileSync(new URL('../shared/corner_cafe.json', import.meta.url), 'utf8'));
/** `p` stands at that door. */
const goTo = (p, id) => {
  const { a, b } = CAFE.doors.find((d) => d.id === id).panels[0];
  Object.assign(p.state, { x: (a[0] + b[0]) / 2, y: CAFE.floor, z: (a[1] + b[1]) / 2 });
};

test('a guest opens every door of the corner café, and every other page is told; an id that only looks like one is ignored', () => {
  const { game, player, door } = setup();
  const guest = player('guest', X, Z);
  const other = player('other', X + 2, Z + 1, 'player');
  for (const id of IDS) {
    assert.equal(homeOfDoor(id), null, id);
    goTo(guest, id);
    door('guest', guest, id);
  }
  assert.deepEqual(other.got.filter((m) => m.t === 'door').map((m) => m.id), IDS);
  assert.deepEqual(Object.keys(game.doorsFor(other)).sort(), [...IDS].sort(), 'a page that joins later is told their states');
  other.got.length = 0;
  const before = JSON.stringify(game.doors);
  for (const id of ['hoek-nosuch', 'hoek-front-x', 'hoek-', 'hoek-FRONT', '__proto__', 'constructor', 'house-out-1', 'kh-home-front']) door('guest', guest, id);
  assert.deepEqual(other.got, []);
  assert.equal(JSON.stringify(game.doors), before);
});

test('fifty door messages at once: one taken, and the sender told how the door really is', () => {
  const { game, player, send } = setup();
  const guest = player('guest', X, Z);
  const other = player('other', X + 2, Z + 1, 'player');
  goTo(guest, 'hoek-side');
  guest.nextDoor = 0;
  for (let i = 0; i < 50; i++) send('guest', guest, { t: 'door', id: 'hoek-side', open: i % 2 === 0, dir: 1 });
  assert.equal(other.got.filter((m) => m.t === 'door').length, 1);
  assert.equal(game.doors['hoek-side'], true);
  assert.ok(guest.got.filter((m) => m.t === 'door').every((m) => m.open === true));
});

test('its panes: broken by someone who can fire and stands within reach; every other number is refused', () => {
  const { game, player, send } = setup();
  const guest = player('guest', X, Z);
  const other = player('other', X + 2, Z + 1, 'player');
  send('guest', guest, { t: 'glass', i: 14000 });
  assert.ok(!game.broken.has(14000), "not from a player who can't fire");
  guest.state.armed = true;
  for (const i of [14000, 14009, 14500, 14502]) send('guest', guest, { t: 'glass', i });
  assert.deepEqual([...game.broken].sort(), [14000, 14009, 14500, 14502]);
  assert.deepEqual(other.got.filter((m) => m.t === 'glass').map((m) => m.i), [14000, 14009, 14500, 14502]);
  for (const i of [13999, 14010, 14499, 14503, 14999, 15000, 1e9, -1, 14000.5, '14001', null]) send('guest', guest, { t: 'glass', i });
  assert.equal(game.broken.size, 4, 'only its own panes');
  send('guest', guest, { t: 'crack', i: 14001, x: 551.6, y: 7, z: -757 });
  assert.ok(game.cracked.has(14001));
  // From the Sparrenhof: out of reach.
  const far = player('far', 660, 955);
  far.state.armed = true;
  send('far', far, { t: 'glass', i: 14002 });
  assert.ok(!game.broken.has(14002), 'not from across the map');
});

test("Zombies at the church: the server's grid has its rooms and doors, a zombie's shove is told to every page", () => {
  const { game, player, door } = setup();
  const g = game.zombieGround(arenaOf('church'));
  assert.deepEqual(g.doors.map((d) => d.id).filter((id) => id.startsWith('hoek-')).sort(), [...IDS].sort());
  assert.equal(g.doorOpen('hoek-front'), true, 'the door in its porch stands open at the start');
  assert.equal(g.doorOpen('hoek-side'), false);
  const other = player('other', X + 2, Z + 1, 'player');
  game.zombieDoor('hoek-side', 1);
  game.zombieDoor('hoek-nosuch', 1);
  assert.deepEqual(other.got.filter((m) => m.t === 'door').map((m) => [m.id, m.open]), [['hoek-side', true]]);
  assert.equal(game.doors['hoek-nosuch'], undefined);
  goTo(other, 'hoek-side');
  door('other', other, 'hoek-side', false);
  assert.equal(game.doors['hoek-side'], false);
});
