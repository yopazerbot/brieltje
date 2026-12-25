import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { allOf, HeartField, wound } from './hearts.mjs';
import { HEARTS } from '../shared/hearts.mjs';

// The hearts to find, together (server/hearts.mjs): laid, seen taken and given by the server alone, one test for each rule
// of who may, and nothing a page sends that names a heart, a health or a place where one lies.

function setup() {
  let clock = 1_970_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const sent = new Map();
  const told = [];
  game.broadcast = (m) => told.push(structuredClone(m));
  game.broadcastFrom = (m) => told.push(structuredClone(m));
  game.send = (ws, m) => sent.get(ws.name)?.push(structuredClone(m));
  const field = game.hearts, h = field.hearts;
  const player = (name, over = {}) => {
    const p = {
      ws: { name, readyState: 1, OPEN: 1, send: () => {} }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0, ctGap: null, ctAt: 0,
      state: { x: -9000, y: 0, z: 0, yaw: 0, pitch: 0, armed: true, flying: false, w: 'rifle', c: false },
      weapons: new Set(['pistol', 'rifle']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, extra: 0, score: { kills: 0, deaths: 0, points: 0 }, proto: 2, ...over,
    };
    sent.set(name, []);
    game.players.set(name, p);
    return p;
  };
  const tick = (ms = 50) => ((clock += ms), field.tick(clock));
  /** A place where one lies now. */
  const one = () => [...h.lying][0];
  /** `p` with their feet on place `i`, `dx`, `dy`, `dz` off it. */
  const put = (p, i, dx = 0, dy = 0, dz = 0) => Object.assign(p.state, { x: h.places[i].x + dx, y: h.places[i].y + dy, z: h.places[i].z + dz });
  const hearts = () => told.filter((m) => m.t === 'hearts');
  return { game, field, h, sent, told, player, tick, one, put, hearts, now: () => clock };
}

test('somebody comes in: they are laid, everyone is told, and who comes later has them in the welcome', () => {
  const s = setup();
  assert.deepEqual(s.field.up, []);
  s.player('ann');
  s.tick();
  assert.equal(s.field.up.length, HEARTS.up);
  assert.deepEqual(s.hearts(), [{ t: 'hearts', up: s.field.up }]);
  const w = s.game.welcome(s.player('bob'), 'bob', '#fff', s.now());
  assert.deepEqual(w.hearts, s.field.up);
  for (let k = 0; k < 40; k++) s.tick();
  assert.equal(s.hearts().length, 1, 'and nothing more is said while nobody takes one');
});

test('walked into: 25 health, its page told, everyone sees it gone; four minutes later one lies elsewhere', () => {
  const s = setup();
  const p = s.player('ann', { hp: 40 });
  s.tick();
  const i = s.one();
  s.put(p, i, 0.6, 0, 0.6);
  s.tick();
  assert.equal(p.hp, 65);
  assert.deepEqual(s.sent.get('ann'), [{ t: 'heal', hp: 65, x: 0 }]);
  assert.deepEqual(s.hearts().slice(1), [{ t: 'hearts', off: [i], by: 'ann' }]);
  assert.equal(s.field.up.includes(i), false);
  for (let k = 0; k < 20; k++) s.tick();
  assert.equal(p.hp, 65, 'once');
  Object.assign(p.state, { x: -9000 });
  s.tick(HEARTS.backMs - 3000);
  assert.equal(s.hearts().length, 2);
  for (let k = 0; k < 5; k++) s.tick(1000);
  const next = s.hearts()[2];
  assert.equal(next.on.length, 1);
  const a = s.h.places[i], b = s.h.places[next.on[0]];
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= HEARTS.apart);
  assert.equal(s.field.up.length, HEARTS.up);
});

test('whole already: on top, to 150 and no further; the last one stays for someone who has use of it', () => {
  const s = setup();
  const p = s.player('ann');
  s.tick();
  for (const extra of [25, 50]) {
    s.put(p, s.one());
    s.tick();
    assert.deepEqual([p.hp, p.extra], [100, extra]);
  }
  const i = s.one();
  s.put(p, i);
  s.tick();
  assert.ok(s.field.up.includes(i), 'left lying');
  assert.equal(allOf(p), 150);
  const q = s.player('bob', { hp: 10 });
  s.put(q, i);
  s.tick();
  assert.equal(q.hp, 35);
});

test('hurt: what was on top goes first, by whatever it is, and the page hears both', () => {
  const s = setup();
  const p = s.player('ann', { extra: 50 });
  const bob = s.player('bob');
  s.game.damage('bob', bob, 'ann', p, 30, false, 'rifle', s.now());
  assert.deepEqual([p.hp, p.extra], [100, 20]);
  assert.deepEqual(s.sent.get('ann').at(-1), { t: 'hurt', hp: 100, x: 20, by: 'bob' });
  s.game.npcDamage('ann', p, 30, s.now());
  assert.deepEqual([p.hp, p.extra], [90, 0]);
  assert.deepEqual(s.sent.get('ann').at(-1), { t: 'hurt', hp: 90, by: 'a strongman' });
  // All they have at once (a wreck: server/vehicleDamage.mjs, heliCrash.mjs) is what is on top as well.
  const q = s.player('cat', { extra: 50 });
  s.game.npcDamage('cat', q, allOf(q), s.now(), 'a crash');
  assert.equal(q.alive, false);
  assert.deepEqual(wound({ hp: 100, extra: 10 }, 30), { hp: 80 });
  assert.deepEqual(wound({ hp: 100 }, 30), { hp: 70 }, 'who never had any');
  assert.deepEqual(wound({ hp: 20, extra: 5 }, 300), { hp: 0 });
});

test('gone when they are beaten, start anew or are put into a game; out and in again brings none along', () => {
  const s = setup();
  const p = s.player('ann', { extra: 50 });
  s.game.respawn('ann', p, s.now());
  assert.deepEqual([p.hp, p.extra], [100, 0]);
  p.extra = 50;
  assert.equal('extra' in s.game.fightOf(p), false, 'nor kept for whoever connects again');
  // Held over a game's start, mid-fight: their health is, what was on top is not.
  Object.assign(p, { hp: 60, extra: 50, backAt: s.now() - 1000, hurtByPlayerAt: s.now(), hurtAt: s.now() });
  s.game.gather(['ann'], null, false, 'hp');
  assert.deepEqual([p.hp, p.extra], [60, 0]);
});

/** Every rule of who may take one: what is changed, and nothing else. */
const RULES = {
  'beaten': (s, p) => (p.alive = false),
  'exploring, no gun in the hand': (s, p) => (p.state.armed = false),
  'flying': (s, p) => (p.state.flying = true),
  'in a parachute': (s, p) => (p.drop = { until: s.now() + 60_000 }),
  'in a car': (s) => (Object.values(s.game.cars)[0].driver = 'ann'),
  'on a horse': (s) => (s.game.horses[0].rider = 'ann'),
  'on a bike': (s) => (Object.values(s.game.bikes)[0].rider = 'ann'),
  'in a helicopter': (s) => (s.game.helis.of = (n) => (n === 'ann' ? { seats: ['ann'] } : null)),
  'held by the host': (s, p) => Object.defineProperty(s.game, 'lan', { value: { holds: (q) => q === p } }),
  'held by an officer': (s, p) => (s.game.police = { holds: (q) => q === p }),
  'a flag game\'s guard': (s, p) => (p.guard = true),
  'an officer': (s, p) => (p.police = true),
  'the round just over': (s) => (s.game.roundOver = { winner: 'bob', until: s.now() + 5000 }),
  'nothing to gain': (s, p) => Object.assign(p, { hp: 100, extra: 50 }),
  'down': (s, p) => (p.hp = 0),
  'not there yet': (s, p) => (p.state = null),
};
for (const [what, change] of Object.entries(RULES)) {
  test(`${what}: it stays`, () => {
    const s = setup();
    const p = s.player('ann', { hp: 50 });
    s.tick();
    const i = s.one();
    s.put(p, i);
    change(s, p);
    const { hp } = p;
    for (let k = 0; k < 10; k++) s.tick();
    assert.ok(s.field.up.includes(i));
    assert.equal(p.hp, hp);
    assert.equal(s.sent.get('ann').length, 0);
    assert.equal(s.hearts().length, 1);
  });
}
test('and without any of those it is taken', () => {
  const s = setup();
  const p = s.player('ann', { hp: 50 });
  s.tick();
  s.put(p, s.one());
  s.tick();
  assert.equal(p.hp, 75);
});

test('near enough across and up and down: not through a wall beside it, under its roof or flying over', () => {
  const s = setup();
  const p = s.player('ann', { hp: 50 });
  s.tick();
  const i = s.h.places.findIndex((q) => q.roof);
  s.h.lying.add(i);
  for (const off of [[HEARTS.reach + 0.05, 0, 0], [0, 0, -HEARTS.reach - 0.05], [0, -HEARTS.under - 0.05, 0], [0, -4, 0], [0, HEARTS.over + 0.05, 0], [0, NaN, 0], [NaN, 0, 0]]) {
    s.put(p, i, ...off);
    s.tick();
    assert.equal(p.hp, 50, `${off}`);
  }
  s.put(p, i, 1, 0.5, 0);
  s.tick();
  assert.equal(p.hp, 75);
});

test('two at one heart: one of them has it', () => {
  const s = setup();
  const ann = s.player('ann', { hp: 50 }), bob = s.player('bob', { hp: 50 });
  s.tick();
  const i = s.one();
  s.put(ann, i);
  s.put(bob, i);
  s.tick();
  assert.equal(ann.hp + bob.hp, 125);
  assert.equal(s.hearts().length, 2);
});

/** A Zombies game at arena place `id` as the server has it, its wave `n` on. */
function zombies(s, wave, phase = 'wave', at = [548, -768]) {
  const edge = { inside: (x, z) => Math.hypot(x - at[0], z - at[1]) < 46 };
  s.game.modes.state = { kind: 'zombies', phase: 'fight', z: { edge, horde: { phase, wave }, down: new Set(), players: new Set() } };
}

test('Zombies: one a wave, up on a roof there, to a whole health and never on top; the same wave has the same place', () => {
  const s = setup();
  const p = s.player('ann', { hp: 90 });
  s.tick();
  zombies(s, 0, 'break');
  s.tick();
  assert.deepEqual(s.field.up, [], 'none before the first wave');
  const seen = [];
  for (let wave = 1; wave <= 4; wave++) {
    zombies(s, wave);
    s.tick();
    assert.equal(s.field.up.length, HEARTS.zombies, `wave ${wave}`);
    const i = s.field.up[0];
    assert.ok(s.h.places[i].roof);
    seen.push(i);
    zombies(s, wave, 'break');
    s.tick();
    assert.deepEqual(s.field.up, [i], 'still there after the wave');
  }
  assert.equal(new Set(seen).size, 4, 'another place each wave');
  s.put(p, seen[3]);
  s.tick();
  assert.deepEqual([p.hp, p.extra], [100, 0]);
  for (let k = 0; k < 10; k++) s.tick(60_000);
  assert.deepEqual(s.field.up, [], 'none comes back in the same wave');
  // The other room of a duel (server/duel.mjs): alike.
  const t = setup();
  t.player('bob');
  zombies(t, 3);
  t.tick();
  assert.deepEqual(t.field.up, [seen[2]]);
  // Whole: nothing to gain, it stays.
  zombies(s, 5);
  s.tick();
  s.put(p, s.field.up[0]);
  s.tick();
  assert.equal(s.field.up.length, 1);
});

test('Zombies without them: one number switches them off', () => {
  const s = setup();
  s.player('ann');
  const was = HEARTS.zombies;
  try {
    HEARTS.zombies = 0;
    zombies(s, 2);
    s.tick();
    assert.deepEqual(s.field.up, []);
  } finally {
    HEARTS.zombies = was;
  }
});

test('none in a game of two sides, a party game, or while a result shows; after it they are laid anew', () => {
  for (const state of [{ kind: 'teams', phase: 'playing' }, { kind: 'flag', phase: 'playing', f: {} }, { kind: 'tag', phase: 'playing' }, { kind: 'zombies', phase: 'done', z: {} }]) {
    const s = setup();
    const p = s.player('ann', { hp: 50 });
    s.tick();
    const i = s.one();
    s.put(p, i);
    s.game.modes.state = state;
    s.tick();
    assert.deepEqual(s.field.up, [], state.kind);
    assert.deepEqual(s.hearts().at(-1), { t: 'hearts', up: [] });
    assert.equal(p.hp, 50);
    s.game.modes.state = { kind: 'free' };
    p.state.x = -9000;
    s.tick();
    assert.equal(s.field.up.length, HEARTS.up);
  }
});

test('a Zombies room that waits for its game has none of the open world\'s', () => {
  const s = setup();
  s.player('ann');
  s.game.room = { id: 'r', edge: { inside: () => true } };
  s.tick();
  assert.deepEqual(s.field.up, []);
  zombies(s, 1);
  s.tick();
  assert.equal(s.field.up.length, 1);
});

test('pickup forgery and healing abuse: no message of a page gives a heart or a health', () => {
  const s = setup();
  const p = s.player('ann', { hp: 50 });
  s.tick();
  const i = s.one();
  const up = s.field.up;
  for (const m of [
    { t: 'heart', i }, { t: 'hearts', off: [i], by: 'ann' }, { t: 'hearts', up: [] }, { t: 'heal', hp: 100, x: 50 }, { t: 'pickup', i, kind: 'heart' }, { t: 'item', i },
    { t: 'hurt', hp: 100 }, { t: 'state', x: -9000, y: 0, z: 0, yaw: 0, pitch: 0, armed: true, hp: 150, extra: 50 },
  ]) {
    p.msgs = p.states = p.others = 0;
    s.game.handle('ann', p, JSON.stringify(m));
    s.tick();
    assert.deepEqual([p.hp, p.extra], [50, 0], m.t);
    assert.deepEqual(s.field.up, up, m.t);
  }
});

test('resource exhaustion: whoever takes however many, what lies and what is to come are never more than there were', () => {
  const s = setup();
  const p = s.player('ann');
  s.tick();
  let took = 0;
  for (let k = 0; k < 3000; k++) {
    Object.assign(p, { hp: 50, extra: 0 });
    const i = s.one();
    if (i !== undefined) s.put(p, i), took++;
    s.tick(1000);
    assert.ok(s.h.lying.size + s.h.due.length <= HEARTS.up, `${s.h.lying.size} and ${s.h.due.length}`);
    assert.ok(Object.keys(s.h.rest).length <= Object.keys(HEARTS.easy).length);
  }
  assert.ok(took > 200);
  assert.ok(s.hearts().length <= 2 * took + 1, 'and no more is told than what changed');
});

test('a list without places does no harm', () => {
  const s = setup();
  const none = new HeartField(s.game, []);
  s.player('ann');
  none.tick(s.now());
  zombies(s, 1);
  none.tick(s.now());
  assert.deepEqual(none.up, []);
});
