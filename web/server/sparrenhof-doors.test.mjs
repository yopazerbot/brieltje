import assert from 'node:assert/strict';
import test from 'node:test';
import { doorPlace, Game } from './game.mjs';
import { homeOfDoor } from '../shared/homes.mjs';
import { arenaOf } from '../shared/arenas.mjs';

// The Sparrenhof's doors and panes on the game server (24 Dec 2026): public, each message held to the same checks as the
// church café's (server/keet-doors.test.mjs): only ids and numbers that exist, from someone who can reach them, at a pace.
function setup() {
  const game = new Game({ session: () => null }, []);
  game.homes = { granted: () => false };
  const player = (name, x, z, role = 'guest') => {
    const p = {
      key: `k-${name}`, role, got: [], ws: { readyState: 1, OPEN: 1, send(d) { p.got.push(JSON.parse(d)); } }, alive: true, state: { x, y: -1, z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol' },
      budget: 100, vbudget: 100, movedAt: Date.now(), warp: 0, stamp: 0, weapons: new Set(['pistol']), nades: [], window: Date.now(), msgs: 0, states: 0, others: 0,
    };
    game.players.set(name, p);
    return p;
  };
  // A door is swung from beside it (server/doorReach.mjs): for that message the sender stands there.
  const send = (name, p, m) => {
    const by = m.t === 'door' && doorPlace(m.id);
    const at = p.state;
    if (by) p.state = { ...at, x: by.x, y: by.y0, z: by.z };
    game.handle(name, p, JSON.stringify(m));
    if (by) p.state = at;
  };
  const door = (name, p, id, open = true) => {
    p.nextDoor = 0;
    send(name, p, { t: 'door', id, open, dir: 1 });
  };
  return { game, player, send, door };
}
const IDS = ['spar-front', 'spar-side', 'spar-lounge', 'spar-ter1', 'spar-ter2', 'spar-hall1', 'spar-hall2', 'spar-back', 'spar-yard', 'spar-passage', 'spar-service', 'spar-kitchen', 'spar-catering', 'spar-toilet1', 'spar-toilet2', 'spar-stage', 'spar-party'];

test("a guest opens every door of the Sparrenhof, and every other page is told; an id that only looks like one is ignored", () => {
  const { game, player, door } = setup();
  const guest = player('guest', 660, 955);
  const other = player('other', 662, 957, 'player');
  for (const id of IDS) {
    assert.equal(homeOfDoor(id), null, id);
    door('guest', guest, id);
  }
  assert.deepEqual(other.got.filter((m) => m.t === 'door').map((m) => m.id), IDS);
  assert.deepEqual(Object.keys(game.doorsFor(other)).sort(), [...IDS].sort(), 'a page that joins later is told their states');
  other.got.length = 0;
  const before = JSON.stringify(game.doors);
  for (const id of ['spar-nosuch', 'spar-front-x', 'spar-', 'spar-FRONT', '__proto__', 'constructor', 'house-out-1', 'kh-home-front']) door('guest', guest, id);
  assert.deepEqual(other.got, []);
  assert.equal(JSON.stringify(game.doors), before);
});

test('fifty door messages at once: one taken, and the sender told how the door really is', () => {
  const { game, player, send } = setup();
  const guest = player('guest', 660, 955);
  const other = player('other', 662, 957, 'player');
  guest.nextDoor = 0;
  for (let i = 0; i < 50; i++) send('guest', guest, { t: 'door', id: 'spar-side', open: i % 2 === 0, dir: 1 });
  assert.equal(other.got.filter((m) => m.t === 'door').length, 1);
  assert.equal(game.doors['spar-side'], true);
  assert.ok(guest.got.filter((m) => m.t === 'door').every((m) => m.open === true));
});

test('its panes: broken by someone who can fire and stands within reach; every other number is refused', () => {
  const { game, player, send } = setup();
  const guest = player('guest', 660, 955);
  const other = player('other', 662, 957, 'player');
  send('guest', guest, { t: 'glass', i: 13000 });
  assert.ok(!game.broken.has(13000), "not from a player who can't fire");
  guest.state.armed = true;
  for (const i of [13000, 13016, 13500, 13512]) send('guest', guest, { t: 'glass', i });
  assert.deepEqual([...game.broken].sort(), [13000, 13016, 13500, 13512]);
  assert.deepEqual(other.got.filter((m) => m.t === 'glass').map((m) => m.i), [13000, 13016, 13500, 13512]);
  for (const i of [12999, 13017, 13499, 13513, 13999, 14000, 1e9, -1, 13000.5, '13001', null]) send('guest', guest, { t: 'glass', i });
  assert.equal(game.broken.size, 4, 'only its own panes');
  send('guest', guest, { t: 'crack', i: 13001, x: 655, y: 0, z: 953 });
  assert.ok(game.cracked.has(13001));
  // From the other end of the village: out of reach.
  const far = player('far', 540, -716);
  far.state.armed = true;
  send('far', far, { t: 'glass', i: 13002 });
  assert.ok(!game.broken.has(13002), 'not from across the map');
});

test("Zombies at the Sparrenhof: the server's grid has its rooms and doors, a zombie's shove is told to every page, and coming back into a room puts you there", () => {
  const { game, player, door } = setup();
  const g = game.zombieGround(arenaOf('sparrenhof'));
  assert.deepEqual(g.doors.map((d) => d.id).sort(), [...IDS].sort());
  assert.equal(g.doorOpen('spar-front'), true, 'its front door stands open at the start');
  assert.equal(g.doorOpen('spar-side'), false);
  const other = player('other', 662, 957, 'player');
  game.zombieDoor('spar-side', 1);
  game.zombieDoor('spar-nosuch', 1);
  assert.deepEqual(other.got.filter((m) => m.t === 'door').map((m) => [m.id, m.open]), [['spar-side', true]]);
  assert.equal(game.doors['spar-nosuch'], undefined);
  door('other', other, 'spar-side', false);
  assert.equal(game.doors['spar-side'], false);
});
