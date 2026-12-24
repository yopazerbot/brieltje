import assert from 'node:assert/strict';
import test from 'node:test';
import { DOOR_REACH, DOOR_SLACK, doorSpots, doorWithin } from './doorReach.mjs';
import { doorPlace, Game, knownDoor } from './game.mjs';
import { brick, end, friends, home6, house } from '../shared/testData.mjs';

// A door swings from beside it only (server/doorReach.mjs). Before, the server asked whether the door exists, whether its
// home is yours to open and how quick you are, never where you stand: one page could slam every public door of the map.

function setup() {
  const game = new Game({ session: () => null }, []);
  game.homes = { granted: () => false };
  const player = (name, x, y, z, role = 'guest') => {
    const p = {
      key: `k-${name}`, role, got: [], ws: { readyState: 1, OPEN: 1, send(d) { p.got.push(JSON.parse(d)); } }, alive: true, state: { x, y, z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false },
      budget: 100, vbudget: 100, movedAt: Date.now(), warp: 0, stamp: 0, weapons: new Set(['pistol']), nades: [], window: Date.now(), msgs: 0, states: 0, others: 0,
    };
    game.players.set(name, p);
    return p;
  };
  const door = (name, p, id, open) => {
    p.nextDoor = p.msgs = p.others = 0;
    game.handle(name, p, JSON.stringify({ t: 'door', id, open, dir: 1 }));
  };
  const heard = (p) => p.got.filter((m) => m.t === 'door').map((m) => [m.id, m.open]);
  return { game, player, door, heard };
}

test('from across the village no door swings: nobody else hears of it, and the sender is told how it really is', () => {
  const { game, player, door, heard } = setup();
  for (const id of ['spar-side', 'keet-front']) {
    const at = doorPlace(id);
    const far = player('far', at.x + 60, at.y0, at.z);
    const other = player('other', at.x + 1, at.y0, at.z);
    const was = game.doorNow(id);
    door('far', far, id, !was);
    assert.equal(game.doorNow(id), was, `${id} stays as it was`);
    assert.deepEqual(heard(other), [], 'nobody is told');
    assert.deepEqual(heard(far), [[id, was]], 'their own page puts it back');
    door('other', other, id, !was);
    assert.equal(game.doorNow(id), !was, 'from beside it, it swings');
    assert.deepEqual(heard(far).at(-1), [id, !was], 'and the others see it');
  }
});

test('from one spot only the doors round it, not all of the map', () => {
  const { game, player, door } = setup();
  const at = doorPlace('spar-front');
  const p = player('one', at.x, at.y0, at.z);
  const ids = ['spar-front', 'spar-back', 'spar-hall1', 'spar-ter2', 'keet-front', 'keet-back', 'keet-gate'];
  for (const id of ids) door('one', p, id, !game.doorNow(id));
  assert.deepEqual(Object.keys(game.doors), ['spar-front']);
});

test('a home of your own is no different: its right does not reach across the map', () => {
  const { game, player, door } = setup();
  const at = doorPlace('house-out-1');
  const far = player('far', at.x, at.y0, at.z + 40, 'admin');
  door('far', far, 'house-out-1', true);
  assert.deepEqual(Object.keys(game.doors), []);
  far.state.z = at.z + 2;
  door('far', far, 'house-out-1', true);
  assert.deepEqual({ ...game.doors }, { 'house-out-1': true });
});

test('not from three floors up, not while dead, not before the server knows where you are', () => {
  const { game, player, door } = setup();
  const at = doorPlace('spar-side');
  const p = player('p', at.x, at.y0 + 12, at.z);
  door('p', p, 'spar-side', !game.doorNow('spar-side'));
  p.state.y = at.y0;
  p.alive = false;
  door('p', p, 'spar-side', !game.doorNow('spar-side'));
  p.alive = true;
  for (const state of [null, { ...p.state, x: NaN }]) {
    p.state = state;
    door('p', p, 'spar-side', !game.doorNow('spar-side'));
  }
  assert.deepEqual(Object.keys(game.doors), []);
});

test('every door of the game has a place, and swings for whoever has a leaf within arm\'s reach, shut or open', () => {
  const inWorld = [house, end, brick, friends, home6].map((h) => doorSpots(h.doors, h.frame ?? null));
  let n = 0;
  for (const [k, h] of [house, end, brick, friends, home6].entries()) {
    const c = Math.cos(h.frame?.a ?? 0), s = Math.sin(h.frame?.a ?? 0), [ox, oz] = h.frame?.o ?? [0, 0];
    for (const d of h.doors) {
      assert.ok(knownDoor(d.id) && doorPlace(d.id), d.id);
      const y = d.y0 + (h.frame?.floor ?? 0);
      for (const p of d.panels) {
        const l = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
        // The leaf's free end as the page draws it (src/world/doors.ts): shut, half way and open; from there 2.6 m any way.
        for (const t of [0, 0.5, 1]) {
          const turn = Math.atan2(p.b[1] - p.a[1], p.b[0] - p.a[0]) + (p.swing ?? 0) * t;
          const end = [p.a[0] + Math.cos(turn) * l + (p.slide?.[0] ?? 0) * t, p.a[1] + Math.sin(turn) * l + (p.slide?.[1] ?? 0) * t];
          const [x, z] = [ox + end[0] * c + end[1] * s, oz - end[0] * s + end[1] * c];
          for (let a = 0; a < 8; a++) {
            const at = [x + Math.cos((a * Math.PI) / 4) * DOOR_REACH, z + Math.sin((a * Math.PI) / 4) * DOOR_REACH];
            assert.ok(doorWithin(inWorld[k], d.id, at[0], y, at[1]), `${d.id} at ${at.map((v) => v.toFixed(1))}`);
          }
        }
      }
      n++;
    }
  }
  assert.ok(n >= 15, `${n} doors`);
  assert.ok(!doorWithin(inWorld[0], 'no-such-door', 0, 0, 0));
  assert.ok(DOOR_SLACK <= 3, 'not a way in from the street');
});
