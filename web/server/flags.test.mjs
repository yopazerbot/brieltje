import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { RESULTS_MS } from './awards.mjs';
import { ASSIST_MS, BACK_MOST, BACK_MS, BEACON_MS, CAPTURE, FLAG_MS, GUARD_R, RETURN_MS, SAFE_MS, SUDDEN_MS, TOUCH, WORTH, flagTie } from './flags.mjs';
import { FIELDS, coreOf, fieldOf } from '../shared/flagFields.mjs';
import { NO_SHOOT, noShoot } from '../shared/zones.mjs';
import { PORTALS, REACH } from '../shared/portals.mjs';
import { HOMES, homeAt } from '../shared/homes.mjs';

// Steal the flag (server/flags.mjs, driven from server/modes.mjs): blue at the church against red at Molenhoek or the
// Sparrenhof. Every flag event is the server's, from where it has the players: no message takes, drops or scores a flag.

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null, addCar: async () => 1, deleteCar: async () => {} };
  const game = new Game({ session: () => null, store, log: () => {} }, [], null);
  for (const t of game.timers) clearInterval(t);
  game.auth = { ...game.auth, store, session: () => null, log: () => {}, addressOf: () => '127.0.0.1' };
  const out = [];
  const sent = new Map();
  game.broadcast = (m) => out.push(structuredClone(m));
  game.broadcastThing = (m) => out.push(structuredClone(m));
  game.send = (ws, m) => sent.get(ws?.name)?.push(structuredClone(m));
  game.stampState = () => {};
  const closers = new Map();
  const join = (name, role = 'player') => {
    sent.set(name, []);
    const ws = { name, readyState: 1, OPEN: 1, send() {}, on: (ev, fn) => ev === 'close' && closers.set(name, fn), close: () => {} };
    game.join(ws, { username: name, role, key: `k-${name}` }, { headers: {}, socket: {} });
    return game.players.get(name);
  };
  /** A message from `name`'s page, the flood guards let go. */
  const msg = (name, m) => {
    const p = game.players.get(name);
    Object.assign(p, { window: clock, msgs: 0, states: 0, others: 0, nextCar: 0, nextTravelAsk: 0, nextTravel: 0 });
    game.handle(name, p, JSON.stringify(m));
  };
  const tick = (ms = 50) => {
    clock += ms;
    game.modes.tick(clock, ms);
  };
  /** Stand `name` at (x, z) on the ground `y`, on foot. */
  const put = (name, x, z, y) => Object.assign(game.players.get(name).state, { x, y, z, flying: false, armed: true });
  const lines = (name) => sent.get(name).filter((m) => m.t === 'system' || m.t === 'travel').map((m) => m.code);
  const events = () => out.filter((m) => m.t === 'flag').map((m) => `${m.ev}:${m.team}:${m.name}`);
  return { game, join, msg, tick, put, lines, events, out, sent, leave: (name) => closers.get(name)(), at: (ms) => (clock += ms), now: () => clock };
}

/** Four players, two a side, in Steal the flag on `field`; `teams`: the names on blue and on red. */
function four(field = 'compact', opts = {}) {
  const s = setup();
  for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(n);
  s.game.modes.start('flag', 'admin', field, opts);
  const teams = s.game.modes.state.teams;
  const blue = Object.keys(teams).filter((n) => teams[n] === 'blue');
  const red = Object.keys(teams).filter((n) => teams[n] === 'red');
  const f = fieldOf(field);
  const stand = (team) => f.bases[team].stand;
  /** The middle of `team`'s base: its players start round it (its flag stands there, or on the small field out on the street). */
  const core = (team) => coreOf(f.bases[team]);
  /** Stand `name` on `team`'s stand. */
  const onStand = (name, team) => s.put(name, stand(team)[0], stand(team)[1], stand(team)[2]);
  return { ...s, blue, red, f, stand, core, onStand, flag: () => s.game.modes.state.f };
}

test('the game starts: two even teams, everyone at their own base, a fight between the teams only', () => {
  const s = four();
  assert.equal(s.blue.length, 2);
  assert.equal(s.red.length, 2);
  assert.equal(s.game.modes.teamMatch, true);
  assert.equal(s.game.modes.peaceful, false);
  assert.equal(s.game.fenced(), false, 'not fenced round the houses: its field is the edge');
  assert.equal(s.game.fence(), s.flag().edge);
  for (const team of ['blue', 'red']) {
    const [sx, sz] = s.core(team);
    for (const n of team === 'blue' ? s.blue : s.red) {
      const st = s.game.players.get(n).state;
      assert.ok(Math.hypot(st.x - sx, st.z - sz) < 25, `${n} starts at the ${team} base`);
    }
  }
  assert.equal(s.game.modes.friends(s.blue[0], s.blue[1]), true);
  assert.equal(s.game.modes.friends(s.blue[0], s.red[0]), false);
  const v = s.game.modes.view();
  assert.equal(v.kind, 'flag');
  assert.deepEqual(v.flag.flags.blue.at, 'home');
  assert.deepEqual(v.colors, { blue: '#4fa3e0', red: '#e5484d' });
});

test('take: walking into the other team\'s flag takes it; your own on its stand stays, out of reach nothing', () => {
  const s = four();
  const [b] = s.blue;
  const [r] = s.red;
  const [bx, bz, by] = s.stand('blue');
  s.put(r, bx + TOUCH + 0.5, bz, by);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home', 'too far');
  s.put(r, bx + TOUCH - 0.3, bz, by + HIGHER);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home', 'too high (on a roof above it)');
  s.onStand(b, 'blue');
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home', 'its own team does not take it');
  s.put(r, bx + TOUCH - 0.3, bz, by);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'carried');
  assert.equal(s.flag().flags.blue.by, r);
  assert.equal(s.game.modes.carrying(r), 'blue');
  assert.deepEqual(s.events(), [`taken:blue:${r}`]);
});
const HIGHER = 3;

test('take: not from a car, a helicopter seat or while dead', () => {
  const s = four();
  const [r] = s.red;
  const p = s.game.players.get(r);
  s.onStand(r, 'blue');
  p.alive = false;
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home', 'down');
  p.alive = true;
  s.game.carOf = (n) => (n === r ? {} : null);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home', 'in a car');
});

test('score only with your own flag home; a capture counts once and both flags are home after it', () => {
  const s = four();
  const [b] = s.blue;
  const [r] = s.red;
  // Red takes blue's flag, blue takes red's.
  s.onStand(r, 'blue');
  s.onStand(b, 'red');
  s.tick();
  assert.equal(s.flag().flags.blue.by, r);
  assert.equal(s.flag().flags.red.by, b);
  // Red's carrier home: no score while red's own flag is away.
  s.onStand(r, 'red');
  s.put(b, 100, 100, 0); // blue's carrier somewhere else
  s.tick();
  assert.equal(s.flag().score.red, 0);
  assert.equal(s.flag().flags.blue.by, r, 'still carried');
  // Blue's carrier goes down: red's flag drops; a red player touches it: home. Now red scores.
  s.game.players.get(b).alive = false;
  s.tick();
  assert.equal(s.flag().flags.red.at, 'ground');
  const [, r2] = s.red;
  const f = s.flag().flags.red;
  s.put(r2, f.x, f.z, f.y);
  s.tick();
  assert.equal(s.flag().flags.red.at, 'home', 'returned by its own team');
  s.tick();
  assert.equal(s.flag().score.red, 1, 'red scores once its own flag is home');
  assert.equal(s.flag().flags.blue.at, 'home', 'the captured flag is back on its stand');
  s.tick();
  assert.equal(s.flag().score.red, 1, 'once');
  assert.ok(s.events().includes(`captured:blue:${r}`));
  assert.ok(s.events().includes(`returned:red:${r2}`));
});

test('a capture at your stand is within CAPTURE m on foot, and from a car a little further', () => {
  const s = four();
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  const [rx, rz, ry] = s.stand('red');
  s.put(r, rx + CAPTURE + 1, rz, ry);
  s.tick();
  assert.equal(s.flag().score.red, 0);
  s.game.carOf = (n) => (n === r ? { driver: r } : null); // driving: the car's middle within CAPTURE_CAR
  s.tick();
  assert.equal(s.flag().score.red, 1);
});

test('drop: the carrier down drops it where they fell; a teammate picks it up by touch and goes on', () => {
  const s = four();
  const [b] = s.blue;
  const [r, r2] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 600, -740, 6);
  s.tick();
  const victim = s.game.players.get(r);
  s.game.damage(b, s.game.players.get(b), r, victim, 500, false, 'rifle', s.now());
  assert.equal(victim.alive, false);
  s.tick();
  const f = s.flag().flags.blue;
  assert.equal(f.at, 'ground');
  assert.deepEqual([f.x, f.z], [600, -740]);
  assert.ok(s.events().includes(`dropped:blue:${r}`));
  // Back after BACK_MS, at red's base, protected for SAFE_MS.
  assert.equal(victim.respawnAt, s.now() - 50 + BACK_MS);
  s.at(BACK_MS);
  s.game.tick();
  assert.equal(victim.alive, true);
  const [rx, rz] = s.core('red');
  assert.ok(Math.hypot(victim.state.x - rx, victim.state.z - rz) < 25, 'back at red\'s base');
  assert.ok(victim.protectedUntil - Date.now() === SAFE_MS, 'protected for SAFE_MS');
  // The teammate picks it up.
  s.put(r2, 600.5, -740, 6);
  s.tick();
  assert.equal(s.flag().flags.blue.by, r2);
});

test('drop: a carrier who falls from too high drops it where they fell; nobody\'s tag, and back after the usual five seconds', () => {
  const s = four();
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  const f = () => s.flag().flags.blue;
  assert.equal(f().by, r);
  const [x, z] = [s.stand('blue')[0] + 20, s.stand('blue')[1] + 5];
  s.put(r, x, z, s.stand('blue')[2]);
  s.tick();
  const p = s.game.players.get(r);
  p.protectedUntil = 0;
  const mark = { t: s.now(), x, z, armed: true };
  s.game.falls.land(r, p, { height: 14, marks: [mark, mark] }, s.now());
  assert.equal(p.alive, false);
  assert.equal(p.respawnAt, s.now() + BACK_MS);
  s.tick();
  assert.equal(f().at, 'ground');
  assert.ok(Math.hypot(f().x - x, f().z - z) < 0.02);
  assert.deepEqual(s.flag().tags, { blue: 0, red: 0 });
  assert.equal(p.score.deaths, 1);
  for (const n of s.blue) assert.equal(s.game.players.get(n).score.kills, 0);
});

test('drop: a carrier who leaves the game drops it where the server had them last', () => {
  const s = four();
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 610, -745, 6);
  s.tick();
  s.leave(r);
  const f = s.flag().flags.blue;
  assert.equal(f.at, 'ground');
  assert.deepEqual([f.x, f.z], [610, -745]);
});

test('drop: moved by the server (the host bringing them) drops it where they stood before', () => {
  const s = four();
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 615, -745, 6);
  s.tick();
  s.join('host', 'admin');
  s.put('host', 700, -720, 7);
  s.game.bring('host', r);
  s.tick();
  const f = s.flag().flags.blue;
  assert.equal(f.at, 'ground');
  assert.deepEqual([f.x, f.z], [615, -745]);
});

test('return: the flag\'s own team touching it sends it home at once; left alone it goes home after 30 s', () => {
  const s = four();
  const [b] = s.blue;
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 600, -740, 6);
  s.tick();
  s.game.players.get(r).alive = false;
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'ground');
  s.put(b, 600 + TOUCH - 0.2, -740, 6);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home');
  // Again, nobody touches it: home after RETURN_MS, not before.
  const p = s.game.players.get(r);
  p.alive = true;
  s.put(b, 0, 0, 0);
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 600, -740, 6);
  s.tick();
  p.alive = false;
  s.tick();
  s.put(r, 0, 0, 0);
  s.at(RETURN_MS - 1000);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'ground');
  s.at(1000);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home');
  assert.equal(s.events().at(-1), 'returned:blue:');
});

test('the clock: most captures wins when time is up; the programme\'s minutes set it', () => {
  const s = four('compact', { minutes: 2 });
  assert.equal(s.game.modes.state.until - s.now(), 120_000);
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.onStand(r, 'red');
  s.tick();
  assert.equal(s.flag().score.red, 1);
  s.at(120_000);
  s.tick();
  assert.equal(s.game.modes.state.phase, 'done');
  assert.equal(s.game.modes.state.resultCode, 'flagWon');
  assert.equal(s.game.modes.state.resultArgs.team, 'red');
  const d = setup();
  d.join('a');
  d.join('b');
  d.game.modes.start('flag', 'admin', 'compact');
  assert.equal(d.game.modes.state.until - d.now(), FLAG_MS, 'twelve minutes by default');
});

test('sudden death: level when time is up with a flag away, the next capture wins', () => {
  const s = four();
  const [b] = s.blue;
  s.onStand(b, 'red');
  s.tick(); // blue carries red's flag as the time runs out
  s.at(FLAG_MS);
  s.tick();
  assert.equal(s.game.modes.state.phase, 'playing');
  assert.equal(s.flag().sudden, true);
  assert.equal(s.game.modes.state.until - s.now(), SUDDEN_MS);
  assert.equal(SUDDEN_MS, 120_000, 'two minutes at most');
  assert.ok(s.out.some((m) => m.code === 'flagSuddenStart'));
  s.onStand(b, 'blue');
  s.tick();
  assert.equal(s.game.modes.state.phase, 'done');
  assert.equal(s.game.modes.state.resultCode, 'flagWon');
  assert.equal(s.game.modes.state.resultArgs.team, 'blue');
});

test('level with both flags home when time is up: it ends at once on the tie-break, no sudden death', () => {
  const s = four();
  s.at(FLAG_MS);
  s.tick();
  assert.equal(s.game.modes.state.phase, 'done', 'at the time, not five minutes later');
  assert.equal(s.game.modes.flag, null, 'no longer played');
  assert.equal(s.game.modes.state.f.sudden, false);
  assert.ok(!s.out.some((m) => m.code === 'flagSuddenStart'));
  assert.equal(s.game.modes.state.resultCode, 'flagDraw', 'nobody got a flag anywhere, no tags: a draw');
});

test('sudden death lasts while a flag is away: both home again, the tie-break at once; two minutes at most', () => {
  // Brought home in sudden death: over at that tick.
  const s = four();
  const [b] = s.blue;
  const [r] = s.red;
  s.onStand(b, 'red');
  s.tick();
  s.at(FLAG_MS);
  s.tick();
  assert.equal(s.flag().sudden, true);
  s.game.players.get(b).alive = false; // the carrier down: red's flag lies there
  s.tick();
  assert.equal(s.flag().flags.red.at, 'ground');
  assert.equal(s.game.modes.state.phase, 'playing', 'still away: play goes on');
  const f = s.flag().flags.red;
  s.put(r, f.x, f.z, f.y);
  s.tick();
  assert.equal(s.game.modes.state.phase, 'done', 'both home: over at once');
  assert.match(s.game.modes.state.resultCode, /^flagFar(Blue|Red)$|^flagTagsWon$|^flagDraw$/);
  // Still away after two minutes: over then.
  const d = four();
  d.onStand(d.blue[0], 'red');
  d.tick();
  d.at(FLAG_MS);
  d.tick();
  assert.equal(d.flag().sudden, true);
  d.put(d.blue[0], 100, 100, 0); // away with it, nowhere near either stand
  d.at(SUDDEN_MS - 100);
  d.tick();
  assert.equal(d.game.modes.state.phase, 'playing');
  d.tick(200);
  assert.equal(d.game.modes.state.phase, 'done', 'two minutes at most');
});

test('the tie-break: the team that got the other flag furthest (the share of the way); within 5 %, the tags; then a draw', () => {
  // Blue carries red's flag 80 % of the way from red's stand to blue's, then is tagged; level at 0-0, both home at the time.
  const s = four();
  const [b] = s.blue;
  const [r] = s.red;
  const [rx, rz, ry] = s.stand('red');
  const [bx, bz] = s.stand('blue');
  s.onStand(b, 'red');
  s.tick();
  s.put(b, rx + (bx - rx) * 0.8001, rz + (bz - rz) * 0.8001, ry);
  s.tick();
  assert.equal(s.flag().view(Date.now(), true).way.blue, 80, 'the share of the way, whole per cent, with the counts');
  assert.equal(s.flag().view().way, undefined, 'not in what every page gets while the game plays: it would tell how far a carried flag has come');
  s.game.damage(r, s.game.players.get(r), b, s.game.players.get(b), 500, false, 'rifle', s.now());
  s.tick();
  s.at(RETURN_MS);
  s.tick(); // home by itself
  assert.equal(s.flag().flags.red.at, 'home');
  s.at(FLAG_MS);
  s.tick();
  assert.equal(s.game.modes.state.resultCode, 'flagFarBlue', 'blue got further, though red has more tags');
  assert.deepEqual({ ...s.game.modes.state.resultArgs }, { team: 'blue', blue: 0, red: 0, a: 80, b: 0 });
  // The pure rule.
  assert.deepEqual(flagTie({ blue: 0.8, red: 0.45 }, { blue: 0, red: 9 }), { team: 'blue', why: 'far', a: 80, b: 45 });
  assert.deepEqual(flagTie({ blue: 0.42, red: 0.46 }, { blue: 3, red: 1 }), { team: 'blue', why: 'tags', a: 3, b: 1 }, 'within 5 %: level on the way');
  assert.equal(flagTie({ blue: 0.42, red: 0.47 }, { blue: 3, red: 1 }).team, 'red', '5 % apart: red got further');
  assert.deepEqual(flagTie({ blue: 0.1, red: 0.1 }, { blue: 2, red: 2 }), { team: null, why: 'draw' });
});

test('the tie: level in captures and in how far the flags got, most tags; still level, a draw', () => {
  const s = four();
  const [b] = s.blue;
  const [r] = s.red;
  s.game.damage(b, s.game.players.get(b), r, s.game.players.get(r), 500, false, 'rifle', s.now());
  assert.deepEqual(s.flag().tags, { blue: 1, red: 0 });
  s.game.damage(b, s.game.players.get(b), s.blue[1], s.game.players.get(s.blue[1]), 500, false, 'rifle', s.now());
  assert.deepEqual(s.flag().tags, { blue: 1, red: 0 }, 'a teammate down is no tag');
  s.at(FLAG_MS);
  s.tick();
  assert.equal(s.game.modes.state.resultCode, 'flagTagsWon');
  assert.equal(s.game.modes.state.resultArgs.team, 'blue');
  const d = four();
  d.at(FLAG_MS);
  d.tick();
  assert.equal(d.game.modes.state.resultCode, 'flagDraw');
});

test('the carrier is refused a portal, a trip from the chat and a helicopter seat, each with a line saying why', () => {
  const s = four('village', { look: 'real' });
  const [r] = s.red;
  s.game.rules.portals = s.game.rules.travel = true;
  s.onStand(r, 'blue');
  s.tick();
  const church = PORTALS.find((p) => p.id === 'church');
  s.put(r, church.x, church.z, 4.7);
  s.msg(r, { t: 'travel', to: 'sparrenhof' });
  s.msg(r, { t: 'travel', to: 'sparrenhof', via: 'chat' });
  s.msg(r, { t: 'heli', op: 'in', id: 'church' });
  assert.deepEqual(s.lines(r), ['flagNoTravel', 'flagNoTravel', 'flagHeli']);
  assert.equal(s.flag().flags.blue.by, r, 'still carried, nowhere else');
});

test('nobody travels while it is played: a portal, the chat and a start place refused for a non-carrier in every field; the teams game as before', () => {
  for (const field of ['compact', 'meadow', 'village']) {
    const s = four(field);
    const [b] = s.blue;
    s.game.rules.portals = s.game.rules.travel = true;
    const church = PORTALS.find((p) => p.id === 'church');
    s.put(b, church.x, church.z, 4.7);
    s.msg(b, { t: 'travel', to: field === 'village' ? 'sparrenhof' : 'molenhoek' });
    s.msg(b, { t: 'travel', to: 'molenhoek', via: 'chat' });
    const p = s.game.players.get(b);
    Object.assign(p, { spawned: false, joinedAt: { x: p.state.x, z: p.state.z }, joinTime: s.now() });
    s.msg(b, { t: 'spawn', to: 'church' });
    assert.deepEqual(s.lines(b), ['flagNoTravel', 'flagNoTravel', 'flagNoTravel'], field);
    assert.ok(!s.out.some((m) => m.t === 'travel' && m.ok), `${field}: nobody went anywhere`);
    assert.equal(s.sent.get(b).filter((m) => m.t === 'spawn' && m.ok === false).length, 1, 'the start place refused');
  }
  const t = setup();
  t.join('ann');
  t.join('bob');
  t.game.modes.start('teams', 'admin');
  t.msg('ann', { t: 'travel', to: 'church', via: 'chat' });
  assert.deepEqual(t.lines('ann'), ['travelGame'], 'the teams game: its own refusal, as before');
});

test('everyone in their team\'s colour: figures, scoreboard, kill feed and name tags (the roster\'s colours)', () => {
  const s = four();
  const colors = s.out.filter((m) => m.t === 'colors').at(-1).list;
  for (const n of [...s.blue, ...s.red]) {
    const team = s.blue.includes(n) ? 'blue' : 'red';
    assert.equal(colors.find((c) => c.name === n)?.color, { blue: '#4fa3e0', red: '#e5484d' }[team], n);
    assert.equal(s.game.colorOf(n, s.game.players.get(n)), { blue: '#4fa3e0', red: '#e5484d' }[team]);
  }
  const scores = s.game.scoreList();
  assert.ok(scores.every((r) => r.color === (s.blue.includes(r.name) ? '#4fa3e0' : '#e5484d')), 'the scoreboard too');
  s.game.modes.start('free', 'admin');
  const after = s.out.filter((m) => m.t === 'colors').at(-1).list;
  assert.ok(after.every((c) => c.color !== '#4fa3e0' || !s.blue.includes(c.name) || c.color === s.game.players.get(c.name).color), 'own colours back after it');
});

test('exploring (no gun, so nobody can hit them) a player takes, returns and keeps no flag, and is told why', () => {
  const s = four();
  const [r] = s.red;
  const [b] = s.blue;
  s.onStand(r, 'blue');
  s.game.players.get(r).state.armed = false;
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home', 'unarmed: not taken');
  s.tick();
  assert.equal(s.lines(r).filter((c) => c === 'flagExplore').length, 1, 'one line, not one a tick');
  s.game.players.get(r).state.armed = true;
  s.tick();
  assert.equal(s.flag().flags.blue.by, r);
  s.put(r, 600, -740, 6);
  s.tick();
  // Holstered out of a fight (in one the server keeps them armed: holsterFight): where they stand it falls.
  s.game.players.get(r).state.armed = false;
  s.game.players.get(r).state.x = 601;
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'ground');
  assert.deepEqual([s.flag().flags.blue.x, s.flag().flags.blue.z], [601, -740]);
  assert.ok(s.events().includes(`dropped:blue:${r}`));
  assert.ok(s.lines(r).includes('flagHolster'));
  // Its own team exploring does not bring it home either.
  s.put(b, 601, -740, 6);
  s.game.players.get(b).state.armed = false;
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'ground');
  s.game.players.get(b).state.armed = true;
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home');
});

test('logging in again drops the flag where the old connection was, no fresh start with it', () => {
  const s = four();
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 600, -740, 6);
  s.tick();
  s.join(r); // the same name from another tab: the old socket closes, its close skips leave
  assert.equal(s.flag().flags.blue.at, 'ground');
  assert.deepEqual([s.flag().flags.blue.x, s.flag().flags.blue.z], [600, -740]);
  assert.ok(s.events().includes(`dropped:blue:${r}`));
  s.tick();
  assert.notEqual(s.flag().flags.blue.by, r, 'not straight back: they would carry it with a reconnect\'s fresh protection');
  assert.ok(s.game.players.get(r).protectedUntil <= s.now() + 5000);
  s.at(5000);
  s.tick();
  assert.equal(s.flag().flags.blue.by, null, 'not before their page says they carry a gun again');
  s.game.players.get(r).state.armed = true;
  s.tick();
  assert.equal(s.flag().flags.blue.by, r, 'after REGRAB_MS (past any protection) it is theirs again by touch');
});

test('no flying while it is played, whatever the house rule says', () => {
  const s = four();
  s.game.rules.flying = true;
  const [b] = s.blue;
  const st = s.game.players.get(b).state;
  s.msg(b, { t: 'state', x: st.x, y: st.y, z: st.z, yaw: 0, pitch: 0, armed: true, w: 'pistol', flying: true });
  assert.equal(s.game.players.get(b).state.flying, false);
  s.game.modes.start('free', 'admin');
  s.msg(b, { t: 'state', x: st.x, y: st.y, z: st.z, yaw: 0, pitch: 0, armed: true, w: 'pistol', flying: true });
  assert.equal(s.game.players.get(b).state.flying, true, 'free play: the house rule');
});

/** A point inside the first private home's first band, at that band's height (shared/homes.mjs). */
function insideHome() {
  const band = HOMES[0].bands[0];
  const x = band.ring.reduce((a, p) => a + p[0], 0) / band.ring.length;
  const z = band.ring.reduce((a, p) => a + p[1], 0) / band.ring.length;
  const y = band.y0 + 0.5;
  assert.ok(homeAt(x, z, y), 'a point inside a home');
  return [x, y, z];
}

test('safe places (village field): the school grounds are open (the carrier keeps it, a flag dropped there lies there); into a private home, the flag goes home at once with a line', () => {
  const s = four('village');
  const [b] = s.blue;
  const [r, r2] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 470, -815, 4.4); // the school's playground (shared/zones.mjs)
  assert.ok(noShoot(470, -815));
  s.tick();
  assert.equal(s.flag().flags.blue.by, r, 'carried on, on the school grounds (Yoshi, 17 Nov 2026: "School zone ok to shoot in team v team")');
  assert.ok(!s.out.some((m) => m.t === 'flag' && m.ev === 'safe'), 'no safe event');
  s.game.damage(b, s.game.players.get(b), r, s.game.players.get(r), 500, false, 'rifle', s.now());
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'ground', 'down on the school grounds: it lies there');
  s.at(RETURN_MS);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home');
  s.at(BACK_MS);
  s.game.tick();
  s.onStand(r2, 'blue');
  s.tick();
  assert.equal(s.flag().flags.blue.by, r2);
  const [hx, hy, hz] = insideHome();
  s.put(r2, hx, hz, hy);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home');
  assert.ok(s.out.some((m) => m.t === 'flag' && m.ev === 'safe' && m.why === 'home' && m.name === r2));
});

test('a flag\'s place inside a private home is never sent: a carrier\'s place never, and one falling inside goes home', () => {
  const s = four('village');
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  const carried = s.game.modes.view().flag.flags.blue;
  assert.deepEqual(Object.keys(carried).sort(), ['at', 'by'], 'carried: who, never where');
  // Down on the very step into a home (the place it would fall): home instead of lying there.
  const [hx, hy, hz] = insideHome();
  s.put(r, hx, hz, hy);
  s.game.players.get(r).alive = false;
  s.tick();
  const f = s.game.modes.view().flag.flags.blue;
  assert.equal(f.at, 'home');
  assert.ok(!s.out.filter((m) => m.t === 'mode' && m.mode.flag).some((m) => Object.values(m.mode.flag.flags).some((g) => g.at === 'ground' && homeAt(g.x, g.z, g.y))), 'no mode ever carried a place in a home');
});

test('moved by the server, the carrier is told why the flag dropped', () => {
  const s = four();
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 615, -745, 6);
  s.tick();
  s.game.respawn(r, s.game.players.get(r), s.now());
  s.tick();
  assert.ok(s.lines(r).includes('flagMoved'));
});

test('a field car that is a wreck when the game ends: every page told it is whole before it goes', () => {
  const s = four('village');
  const id = Object.values(s.game.cars).find((c) => c.flag).id;
  s.game.vehicleDamage.recs.set(`car:${id}`, { kind: 'car', id, hp: 0, max: 100, st: 3, pct: 0 });
  s.game.modes.start('free', 'admin');
  assert.ok(s.out.some((m) => m.t === 'vdmg' && m.id === id && m.st === 0 && m.hp === 100));
  assert.ok(!s.game.vehicleDamage.recs.has(`car:${id}`));
});

test('someone in the house\'s helicopter as the game starts: red still gets it at the Sparrenhof', () => {
  const s = setup();
  for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(n);
  const h = s.game.helis.machines.get('house');
  h.seats[0] = 'ann';
  s.game.modes.start('flag', 'admin', 'village', { look: 'real' });
  assert.ok(!h.seats.includes('ann'), 'out of it first');
  const spot = FIELDS.village.heli.red;
  assert.deepEqual([h.x, h.z], [spot.x, spot.z]);
});

test('helicopters in every field and every look: anyone but the carrier boards', () => {
  for (const field of ['compact', 'meadow', 'village']) {
    for (const look of [undefined, 'paint', 'real']) {
      const s = four(field, { look });
      s.game.rules.heli = true;
      const [b] = s.blue;
      assert.equal(s.game.flagNoHeli(b, s.game.players.get(b), 'church'), false, `${field}, ${look}: not refused`);
      const h = s.game.helis.machines.get('church');
      s.at(20_000); // out of the start's fight clocks
      s.put(b, h.x + 1.4, h.z, h.y);
      s.msg(b, { t: 'heli', op: 'in', id: 'church' });
      assert.equal(s.game.helis.of(b), h, `${field}, ${look}: blue boards the church's machine`);
      assert.deepEqual(s.lines(b), []);
    }
  }
});

test('each team\'s helicopter at its spot on the ground in every field and every look, whole; back on its own pad afterwards', () => {
  for (const field of ['compact', 'meadow', 'village']) {
    for (const look of [undefined, 'paint', 'real']) {
      const pre = setup();
      for (const n of ['ann', 'bob', 'cid', 'dee']) pre.join(n);
      // Before the game: both machines flown off, and red's a wreck.
      const church = pre.game.helis.machines.get('church');
      const house = pre.game.helis.machines.get('house');
      const pads = { church: { ...pre.game.helis.inner.get('church').park }, house: { ...pre.game.helis.inner.get('house').park } };
      Object.assign(church, { x: 600, z: -700, y: 40 });
      Object.assign(house, { x: 100, z: 50, y: 3 });
      pre.game.vehicleDamage.recs.set('heli:house', { kind: 'heli', id: 'house', hp: 0, max: 700, st: 3, pct: 0 });
      pre.game.modes.start('flag', 'admin', field, { look });
      const spot = FIELDS[field].heli.red;
      const blue = FIELDS[field].heli.blue;
      assert.deepEqual([church.x, church.y, church.z, church.yaw], [blue.x, blue.y, blue.z, blue.yaw], `${field}, ${look}: blue's on the ground west of the church`);
      assert.deepEqual([house.x, house.y, house.z, house.yaw], [spot.x, spot.y, spot.z, spot.yaw], `${field}, ${look}: red's at its spot`);
      assert.ok(!pre.game.vehicleDamage.out('heli', 'house'), 'whole');
      assert.ok(pre.out.some((m) => m.t === 'vdmg' && m.id === 'house' && m.st === 0 && m.hp === 100), 'every page told it is whole');
      pre.game.modes.start('free', 'admin');
      assert.deepEqual([house.x, house.y, house.z], [pads.house.x, pads.house.y, pads.house.z], 'back on its own pad');
      assert.deepEqual([church.x, church.y, church.z], [pads.church.x, pads.church.y, pads.church.z], 'blue\'s back on the church\'s deck');
      assert.deepEqual(pre.game.helis.inner.get('house').park, pads.house);
      assert.deepEqual(pre.game.helis.inner.get('church').park, pads.church);
    }
  }
});

test('every field\'s helicopters: inside the edge with room round them, more than 14 m from either stand, off the start places', () => {
  for (const field of ['compact', 'meadow', 'village']) {
    const s = four(field);
    for (const side of ['blue', 'red']) {
      const spot = FIELDS[field].heli[side];
      assert.ok(s.flag().edge.depth(spot.x, spot.z) > 6, `${field}, ${side}: well inside the edge`);
      for (const team of ['blue', 'red']) {
        const [x, z] = FIELDS[field].bases[team].stand;
        assert.ok(Math.hypot(spot.x - x, spot.z - z) > 14 + 5.2, `${field}, ${side}: the rotor clear of the 14 m round the ${team} stand`);
        for (const [sx, sz] of FIELDS[field].bases[team].spawns) assert.ok(Math.hypot(spot.x - sx, spot.z - sz) > 8, 'clear of the start places');
      }
      assert.equal(noShoot(spot.x, spot.z), null);
    }
  }
});

test('the field\'s edge holds a helicopter as it holds a walker: its pilot\'s step past it is put back inside', () => {
  const s = four('compact');
  s.game.rules.heli = true;
  const [r] = s.red;
  const h = s.game.helis.machines.get('house');
  s.at(20_000);
  s.put(r, h.x + 1.4, h.z, h.y);
  s.msg(r, { t: 'heli', op: 'in', id: 'house' });
  assert.equal(s.game.helis.of(r), h);
  const edge = s.flag().edge;
  const z0 = h.z;
  // Up and away to the north, over the gardens and out of the band, a step at a time within the flight's budgets.
  for (let i = 0; i < 80; i++) {
    s.at(100);
    const st = s.game.players.get(r).state;
    s.msg(r, { t: 'state', x: st.x, y: st.y + (i < 10 ? 1 : 0), z: st.z - 3, yaw: h.yaw, pitch: 0, armed: true, w: 'pistol', hp: 0, hr: 0, hn: 1, hg: 0 });
  }
  assert.ok(z0 - h.z > 15, `it flew: ${z0 - h.z} m`);
  assert.ok(edge.inside(h.x, h.z), `the machine stays inside: ${h.x}, ${h.z}`);
  assert.ok(!edge.inside(h.x, h.z - 3), 'held at the edge itself');
  assert.ok(s.game.helis.of(r) === h, 'still flying it');
});

test('a late joiner gets a team (the smaller one) and starts at its base', () => {
  const s = four();
  s.join('eve');
  const team = s.game.modes.state.teams.eve;
  assert.ok(team === 'blue' || team === 'red');
  const st = s.game.players.get('eve').state;
  const [x, z] = s.core(team);
  assert.ok(Math.hypot(st.x - x, st.z - z) < 25);
  s.join('fay');
  assert.notEqual(s.game.modes.state.teams.fay, team, 'the other, now smaller, team');
});

test('no player switches team in a team game: waiting or playing, a forged team, the host teams or not', () => {
  for (const kind of ['flag', 'teams']) {
    const s = setup();
    for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(n);
    s.game.modes.start(kind, 'admin', 'compact');
    const t = s.game.modes.state.teams;
    const before = { ...t };
    const sides = kind === 'flag' ? ['blue', 'red'] : ['house', 'bungalow'];
    for (const n of ['ann', 'bob', 'cid', 'dee']) {
      s.at(20_000);
      s.msg(n, { t: 'team', team: sides.find((x) => x !== t[n]) }); // alive, at full health, long after the start
      assert.ok(s.lines(n).includes('hostOnlyTeams'), `${kind}: ${n} told the host sets the teams`);
    }
    // Waiting to come back, and forged values.
    const p = s.game.players.get('ann');
    p.alive = false;
    p.respawnAt = Infinity;
    s.at(2000);
    for (const team of [sides.find((x) => x !== t.ann), 'green', '__proto__', 7, null]) s.msg('ann', { t: 'team', team });
    assert.deepEqual({ ...s.game.modes.state.teams }, before, `${kind}: every team as dealt`);
    // At most one answer a second (a page sending forty a second floods only itself, and not even that).
    s.at(1000);
    const n = s.lines('ann').filter((c) => c === 'hostOnlyTeams').length;
    for (let i = 0; i < 40; i++) s.msg('ann', { t: 'team', team: sides[0] });
    assert.equal(s.lines('ann').filter((c) => c === 'hostOnlyTeams').length, n + 1);
  }
});

test('the teams are dealt evenly at random: an odd player goes to either team, and the deal becomes the host teams', () => {
  const seen = { blue: 0, red: 0 };
  for (let i = 0; i < 40; i++) {
    const s = setup();
    for (const n of ['ann', 'bob', 'cid']) s.join(n);
    s.game.modes.start('flag', 'admin', 'compact');
    const t = Object.values(s.game.modes.state.teams);
    const blue = t.filter((x) => x === 'blue').length;
    assert.ok(blue === 1 || blue === 2, 'as even as can be');
    seen[blue === 2 ? 'blue' : 'red']++;
    const h = s.game.host;
    assert.equal(h.teamCount, 2, 'the deal is the two host teams now');
    for (const n of ['ann', 'bob', 'cid']) assert.equal(h.teams[n], s.game.modes.state.teams[n] === 'blue' ? 0 : 1);
  }
  assert.ok(seen.blue > 0 && seen.red > 0, `either team gets the odd player: ${JSON.stringify(seen)}`);
  // A late joiner with the teams level: either team, at random.
  const late = { blue: 0, red: 0 };
  for (let i = 0; i < 40; i++) {
    const s = setup();
    for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(n);
    s.game.modes.start('flag', 'admin', 'compact');
    s.join('eve');
    late[s.game.modes.state.teams.eve]++;
    s.join('fay');
    assert.notEqual(s.game.modes.state.teams.fay, s.game.modes.state.teams.eve, 'the next one to the smaller team');
  }
  assert.ok(late.blue > 0 && late.red > 0, `level: either team for a late joiner: ${JSON.stringify(late)}`);
});

test('a reconnecting player keeps their team', () => {
  const s = four();
  const [r] = s.red;
  s.leave(r);
  s.tick();
  s.join(r);
  assert.equal(s.game.modes.state.teams[r], 'red');
});

test('back after a reload: the page is told where the server has them, neither moved nor healed', () => {
  const s = four();
  const [r] = s.red;
  // Out on the field, half hurt, then the page reloads (its socket closes, a new one joins).
  const [mx, mz] = [640, -744];
  s.put(r, mx, mz, s.game.players.get(r).state.y);
  s.game.players.get(r).hp = 60;
  s.game.players.get(r).hurtAt = s.game.players.get(r).hurtByPlayerAt = s.now();
  s.leave(r);
  s.tick();
  s.join(r);
  const p = s.game.players.get(r);
  assert.equal(s.game.modes.state.teams[r], 'red');
  assert.deepEqual([p.state.x, p.state.z], [mx, mz], 'where they were, as the server had them');
  assert.deepEqual(s.sent.get(r).filter((m) => m.t === 'spawn'), [{ t: 'spawn', ok: false, x: mx, z: mz }], 'the page goes there (it starts at the house)');
  assert.equal(s.sent.get(r).some((m) => m.t === 'respawn'), false, 'no respawn: not at the base, nobody healed by a reload');
  assert.equal(p.hp, 60, 'the fight goes on with its health');
  // A newcomer still starts at its base, with no such line.
  s.join('eve');
  assert.equal(s.sent.get('eve').some((m) => m.t === 'spawn'), false);
});

test('the host moves a player during the game: at once, the flag and the bazooka dropped, at the new base, protected, in the new colour', () => {
  const s = four();
  const [r] = s.red;
  const h = s.game.host;
  // The red player takes blue's flag and red's bazooka is theirs.
  s.onStand(r, 'blue');
  s.tick();
  assert.equal(s.flag().carrying(r), 'blue');
  const rack = s.flag().arms.racks.red;
  Object.assign(rack, { at: 'held', by: r, left: 2, until: 0, next: s.now() + 9000 });
  s.game.players.get(r).weapons.add('bazooka');
  const st = s.game.players.get(r).state;
  const was = { x: st.x, z: st.z };
  assert.deepEqual(h.act('host', { op: 'move', name: r, team: 0 }), { ok: true });
  assert.equal(s.game.modes.state.teams[r], 'blue', 'on blue at once');
  assert.equal(s.flag().carrying(r), null, 'the flag left their hands');
  assert.notEqual(s.flag().flags.blue.at, 'carried');
  assert.equal(rack.at, 'rack', 'the launcher back on the red rack at once');
  assert.equal(rack.next, undefined, 'its reload clock gone with it');
  assert.equal(s.game.players.get(r).weapons.has('bazooka'), false);
  const [bx, bz] = s.core('blue');
  assert.ok(Math.hypot(st.x - bx, st.z - bz) < 30 && Math.hypot(st.x - was.x, st.z - was.z) > 1, 'at the blue base');
  assert.ok(s.game.players.get(r).protectedUntil > s.now(), 'protected');
  const roster = s.out.filter((m) => m.t === 'colors').at(-1).list;
  assert.equal(roster.find((p) => p.name === r)?.color, s.game.modes.teamColor('blue'), 'every page told the new colour');
  // Forged values: refused, nothing changes.
  for (const b of [{ op: 'move', name: r, team: 2 }, { op: 'move', name: r, team: -1 }, { op: 'move', name: r, team: '1' }, { op: 'move', name: 'nobody', team: 1 }, { op: 'move', name: r, team: 0.5 }]) {
    s.at(200);
    assert.ok(h.act('host', b).error, JSON.stringify(b));
  }
  assert.equal(s.game.modes.state.teams[r], 'blue');
});

test('taking or returning a flag ends spawn protection, as a first shot does', () => {
  const s = four();
  const [b] = s.blue;
  const [r] = s.red;
  const R = s.game.players.get(r);
  R.protectedUntil = s.now() + 60_000;
  s.onStand(r, 'blue');
  s.tick();
  assert.equal(s.flag().carrying(r), 'blue');
  assert.equal(R.protectedUntil, 0, 'taken: protected no longer');
  // Down far from its stand: blue's own player, freshly back and protected, returns it by touch.
  s.put(r, 600, -740, 6);
  s.tick();
  s.game.damage(b, s.game.players.get(b), r, R, 500, false, 'rifle', s.now());
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'ground');
  const B = s.game.players.get(b);
  B.protectedUntil = s.now() + 60_000;
  s.put(b, 600.4, -740, 6);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home');
  assert.equal(B.protectedUntil, 0, 'returned: protected no longer');
});

test('the host swaps the sides: flags home, launchers on their racks, bases, racks, start places, vehicles and helicopters traded; scores and clock carry on', () => {
  for (const field of ['compact', 'meadow', 'village']) {
    const s = four(field);
    const h = s.game.host;
    const [b] = s.blue;
    const [r] = s.red;
    s.game.rules.heli = true;
    // Red carries blue's flag, blue holds its launcher, a red player sits in red's helicopter; a capture already scored.
    s.flag().score.red = 2;
    s.flag().tags.blue = 3;
    const until = s.game.modes.state.until;
    s.onStand(r, 'blue');
    s.tick();
    assert.equal(s.flag().carrying(r), 'blue');
    const rack = s.flag().arms.racks.blue;
    Object.assign(rack, { at: 'held', by: b, left: 1, until: 0, next: s.now() + 5000 });
    const house = s.game.helis.machines.get('house');
    const [r2] = s.red.filter((n) => n !== r);
    s.at(20_000);
    s.put(r2, house.x + 1.4, house.z, house.y);
    s.msg(r2, { t: 'heli', op: 'in', id: 'house' });
    assert.equal(s.game.helis.of(r2), house);
    s.out.length = 0;
    assert.deepEqual(h.act('host', { op: 'swap' }), { ok: true });
    const f = s.flag();
    assert.equal(f.swapped, true);
    assert.deepEqual([f.flags.blue.at, f.flags.red.at], ['home', 'home'], 'both flags home');
    assert.deepEqual([f.flags.blue.x, f.flags.blue.z], [s.f.bases.red.stand[0], s.f.bases.red.stand[1]], 'blue\'s flag on the stand at red\'s old base');
    assert.equal(rack.at, 'rack', 'the launcher back on its rack at once');
    assert.equal(rack.next, undefined, 'its reload clock gone with it');
    assert.deepEqual(f.arms.spot('blue'), s.f.bases.red.rack, 'blue\'s rack at red\'s old base');
    assert.equal(s.game.helis.of(r2), null, 'put out of the helicopter');
    assert.equal(f.owner('heli', 'house'), 'blue', 'the machine at red\'s old base is blue\'s now');
    assert.equal(f.owner('heli', 'church'), 'red');
    for (const n of s.blue) {
      const st = s.game.players.get(n).state;
      const [x, z] = s.core('red');
      // A base's places reach up to 10 m past its own six start places (server/teamStarts.mjs), which lie up to 22 m from its middle.
      assert.ok(Math.hypot(st.x - x, st.z - z) < 35, `${field}: ${n} at blue's new base`);
      assert.ok(s.game.players.get(n).protectedUntil - s.now() === SAFE_MS, 'protected');
    }
    assert.equal(f.score.red, 2, 'the score carries on');
    assert.equal(f.tags.blue, 3);
    assert.equal(s.game.modes.state.until, until, 'the clock carries on');
    assert.ok(s.out.some((m) => m.t === 'flag' && m.ev === 'swapped'), 'every page told: a line and a sound');
    const view = s.game.modes.view().flag;
    assert.equal(view.swapped, true, 'part of the game\'s view: a page joining later sees it');
    if (field !== 'compact') { // the fields with cars
      const car = s.game.cars.fb1;
      assert.equal(car.kind, 'modelY-red', 'the cars at the church are red\'s now, in red');
      assert.equal(f.owner('car', 'fb1'), 'red');
    }
    // A capture at blue's new stand counts for blue.
    s.onStand(b, 'blue'); // the church's stand
    s.tick();
    assert.equal(f.carrying(b), 'red', 'red\'s flag stands at the church now');
    // Again within 10 s: refused; after it, back as it was.
    s.at(2000);
    assert.equal(h.act('host', { op: 'swap' }).code, 'tooFast');
    s.at(10_000);
    assert.deepEqual(h.act('host', { op: 'swap' }), { ok: true });
    assert.equal(f.swapped, false);
    // Never automatic: the clock running out, sudden death, the end, none swap.
    const s2 = four(field, { minutes: 1 });
    const f2 = s2.flag();
    for (let i = 0; i < 20; i++) s2.tick(5000);
    assert.equal(f2.swapped, false);
  }
});

test('swap: a downed player is not brought back early; they come back at their new base on their own clock', () => {
  const s = four();
  const [b] = s.blue;
  const [r] = s.red;
  const R = s.game.players.get(r);
  s.put(r, 600, -740, 6);
  s.tick();
  s.game.damage(b, s.game.players.get(b), r, R, 500, false, 'rifle', s.now());
  assert.equal(R.alive, false);
  const back = R.respawnAt;
  s.at(1000);
  assert.deepEqual(s.game.host.act('host', { op: 'swap' }), { ok: true });
  assert.equal(R.alive, false, 'still down after the swap');
  assert.equal(R.respawnAt, back, 'their own clock');
  s.at(back - s.now());
  s.game.tick();
  assert.equal(R.alive, true, 'back on their clock');
  const [x, z] = s.core('blue'); // red plays from the church now
  assert.ok(Math.hypot(R.state.x - x, R.state.z - z) < 25, 'at their new base');
});

test('swap: only while Steal the flag is played', () => {
  const s = setup();
  for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(n);
  assert.equal(s.game.host.act('host', { op: 'swap' }).code, 'noFlagGame', 'free play');
  s.game.modes.start('teams', 'admin');
  assert.equal(s.game.host.act('host', { op: 'swap' }).code, 'noFlagGame', 'the teams game');
  s.game.modes.start('flag', 'admin', 'compact');
  s.game.modes.finish('over', 'flagDraw', { blue: 0, red: 0, a: 0, b: 0 });
  assert.equal(s.game.host.act('host', { op: 'swap' }).code, 'noFlagGame', 'its result showing');
});

test('the field\'s vehicles take no damage from their own team, empty or not; the other team always may', () => {
  const s = four('village');
  const [b] = s.blue;
  const [r] = s.red;
  const vd = s.game.vehicleDamage;
  const hp = (kind, id) => vd.recs.get(`${kind}:${id}`)?.hp ?? Infinity;
  for (const [kind, id, own] of [['car', 'fb1', 'blue'], ['car', 'fr1', 'red'], ['heli', 'church', 'blue'], ['heli', 'house', 'red']]) {
    const v = vd.vehicle(kind, id);
    assert.equal(s.flag().owner(kind, id), own);
    const mine = own === 'blue' ? b : r;
    const theirs = own === 'blue' ? r : b;
    assert.equal(vd.mayDamage(mine, kind, v), false, `${id}: not by its own team, empty`);
    assert.equal(vd.mayDamage(theirs, kind, v), true, `${id}: by the other team`);
    s.game.blast(mine, { x: v.x, y: v.y + 0.8, z: v.z }, 'bazooka');
    assert.equal(hp(kind, id), Infinity, `${id}: no damage from its own team's rocket`);
    s.game.blast(theirs, { x: v.x, y: v.y + 0.8, z: v.z }, 'bazooka');
    assert.ok(hp(kind, id) < Infinity, `${id}: the other team's rocket counts`);
  }
  // The village's own vehicles: as before (anyone may, a teammate aboard aside); the teams game: as before.
  assert.equal(s.flag().owner('car', 'tesla'), null);
});

test('the village\'s own vehicles by a base are out of play for the game, and back after it', () => {
  for (const field of ['compact', 'meadow', 'village']) {
    const s = setup();
    for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(n);
    s.game.bikes.church1.rider = null;
    s.game.modes.start('flag', 'admin', field);
    const off = FIELDS[field].off;
    for (const id of off.cars) assert.ok(s.game.vehicleDamage.out('car', id), `${field}: ${id} out of play (nobody gets in)`);
    for (const id of off.bikes) assert.equal(s.game.bikes[id], undefined, `${field}: bike ${id} out of play`);
    assert.deepEqual(s.game.modes.view().flag.vehicles.off.sort(), [...off.bikes].sort(), 'every page told which bikes');
    s.msg('ann', { t: 'bike', op: 'on', id: off.bikes[0] });
    assert.equal(s.game.bikeOf?.('ann') ?? null, null, 'nobody rides one');
    s.game.modes.start('free', 'admin');
    s.game.vehicleDamage.tick(s.now());
    for (const id of off.cars) assert.ok(!s.game.vehicleDamage.out('car', id), `${field}: ${id} back`);
    for (const id of off.bikes) assert.ok(s.game.bikes[id], `${field}: bike ${id} back`);
  }
});

test('both teams alike on each field: start places 12 m or more off, the same spread; racks 6 m off; the same bikes and cars', () => {
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  for (const field of Object.values(FIELDS).filter((f) => !f.assault)) { // Attack and defend's camps have rules of their own (server/assault.test.mjs)
    const d = {};
    for (const team of ['blue', 'red']) {
      const { spawns, rack } = field.bases[team];
      const core = coreOf(field.bases[team]); // the base's middle: its flag stands there, or further out on the street
      d[team] = spawns.map(([x, z]) => Math.hypot(x - core[0], z - core[1]));
      assert.ok(Math.min(...d[team]) >= 12, `${field.id}, ${team}: no start place nearer than 12 m`);
      assert.ok(Math.abs(Math.hypot(rack[0] - core[0], rack[1] - core[1]) - 6) < 0.05, `${field.id}, ${team}: the rack 6 m off`);
      assert.equal(field.vehicles[team].bikes.length, field.vehicles.blue.bikes.length);
      assert.equal(field.vehicles[team].cars.length, field.vehicles.blue.cars.length);
    }
    assert.ok(Math.abs(mean(d.blue) - mean(d.red)) < 1.5, `${field.id}: mean ${mean(d.blue)} and ${mean(d.red)}`);
    assert.ok(Math.abs(Math.max(...d.blue) - Math.max(...d.red)) < 2.5 && Math.abs(Math.min(...d.blue) - Math.min(...d.red)) < 1, `${field.id}: min and max alike`);
  }
});

test('no message from a page takes, drops or scores a flag', () => {
  const s = four();
  const [r] = s.red;
  for (const m of [{ t: 'flag', ev: 'taken', team: 'blue' }, { t: 'flag', op: 'capture' }, { t: 'pickup', id: 'flag' }, { t: 'coin', i: 0 }, { t: 'tag', target: s.blue[0] }]) s.msg(r, m);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home');
  assert.equal(s.flag().score.red, 0);
});

for (const field of ['meadow', 'village']) test(`the ${field} field parks cars and bikes at each base for the game only, enough seats for a team of 15`, () => {
  const s = four(field);
  const v = FIELDS[field].vehicles;
  for (const team of ['blue', 'red']) assert.ok(v[team].cars.length * 2 + v[team].bikes.length >= 15, `${team}: 15 seats`);
  const cars = Object.values(s.game.cars).filter((c) => c.flag);
  assert.equal(cars.length, v.blue.cars.length + v.red.cars.length);
  assert.ok(s.out.some((m) => m.t === 'teslas' && m.list.some((c) => c.flag)), 'every page told');
  for (const k of [...v.blue.bikes, ...v.red.bikes]) assert.ok(s.game.bikes[k.id], `bike ${k.id} parked`);
  // Nobody takes one away or moves it with /tesla, the admin neither.
  s.join('boss', 'admin');
  return s.game.placeCar('boss', s.game.players.get('boss'), { t: 'tesla', op: 'del', id: cars[0].id }, s.now()).then(() => {
    assert.ok(s.game.cars[cars[0].id], 'still there');
    s.game.modes.start('free', 'admin');
    assert.equal(Object.values(s.game.cars).filter((c) => c.flag).length, 0, 'gone when the game is');
    for (const k of v.blue.bikes) assert.equal(s.game.bikes[k.id], undefined);
  });
});

test('the parked cars stand where a car may stand, and the bikes clear of walls', () => {
  const s = setup();
  for (const field of ['meadow', 'village']) {
    const v = FIELDS[field].vehicles;
    for (const team of ['blue', 'red']) {
      for (const c of v[team].cars) assert.equal(s.game.parkingProblem(c.kind, c, null), null, `${field}, ${team} car at ${c.x}, ${c.z}`);
      for (const k of v[team].bikes) assert.equal(s.game.bikeHits.spotOk(k.x, k.z, k.yaw, null), true, `${field}, ${team} bike ${k.id}`);
    }
  }
});

test('the meadow field: red in the open halfway along Molenhoek, everything on the ground, off the road, the portal and every home', () => {
  const s = setup();
  const f = FIELDS.meadow;
  const { stand, spawns, rack } = f.bases.red;
  const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const far = apart(coreOf(f.bases.red), coreOf(f.bases.blue));
  assert.ok(far > 500 && far < 600, `${Math.round(far)} m from the church`);
  // Both flags stand out from their bases, towards each other: neither beside its own start places, nor out of reach of them.
  for (const b of [f.bases.blue, f.bases.red]) assert.ok(apart(b.stand, coreOf(b)) > 35 && apart(b.stand, coreOf(b)) < 80, `${Math.round(apart(b.stand, coreOf(b)))} m out`);
  assert.ok(apart(f.bases.red.stand, f.bases.blue.stand) < far - 60);
  const at = [stand, coreOf(f.bases.red), ...spawns, rack, ...f.vehicles.red.cars.map((c) => [c.x, c.z, c.y]), ...f.vehicles.red.bikes.map((k) => [k.x, k.z, k.y]), [f.heli.red.x, f.heli.red.z, f.heli.red.y]];
  for (const [x, z, y] of at) {
    const g = s.game.standAt(x, z);
    assert.ok(g.ok && Math.abs(g.y - y) < 0.05, `${x}, ${z}: on the ground at ${g.y}`);
    assert.equal(homeAt(x, z), null, `${x}, ${z}: no home`);
    assert.equal(noShoot(x, z), null);
    for (const p of PORTALS) assert.ok(Math.hypot(p.x - x, p.z - z) > 8, `${x}, ${z}: off the ${p.id} portal`);
  }
  // Open and exposed (Yoshi, 17 Nov 2026): nothing to stand behind within 14 m of the flag.
  for (let a = 0; a < 24; a++) for (let r = 1; r <= 14; r++) assert.ok(s.game.standAt(stand[0] + Math.sin((a * Math.PI) / 12) * r, stand[1] + Math.cos((a * Math.PI) / 12) * r).ok, `${a * 15} degrees, ${r} m`);
  assert.equal(fieldOf('meadow').id, 'meadow');
  assert.deepEqual(s.game.host.entry({ kind: 'flag', place: 'meadow' }).place, 'meadow', "in the host's programme");
  assert.deepEqual(s.game.host.entry({ kind: 'flag', place: 'constructor' }).place, 'compact');
});

test('helicopters in the village field played for real: anyone but the carrier flies, they take damage, the game keeps them flying', () => {
  const s = four('village', { look: 'real' });
  s.game.rules.heli = true;
  const [b] = s.blue;
  const h = s.game.helis.machines.get('church');
  s.at(20_000); // out of the start's fight clocks
  s.put(b, h.x + 1.4, h.z, h.y);
  s.msg(b, { t: 'heli', op: 'in', id: 'church' });
  assert.equal(s.game.helis.of(b), h, 'blue boards the church\'s machine');
  s.game.tick();
  assert.equal(s.game.helis.of(b), h, 'not emptied by the game (as a game in the house would)');
  assert.equal(s.game.modes.teamMatch, true);
  assert.equal(s.game.vehicleDamage.live, true, 'vehicles take damage (server/vehicleDamage.mjs)');
  // The red machine at the Sparrenhof is where the field put it, the carrier still refused (see above).
  const red = s.game.helis.machines.get('house');
  assert.deepEqual([red.x, red.z], [FIELDS.village.heli.red.x, FIELDS.village.heli.red.z]);
});

test('no helicopter at a base: one low near a stand goes back to its spot, whoever is aboard put out and told', () => {
  const s = four('village', { look: 'real' });
  s.game.rules.heli = true;
  const [b] = s.blue;
  const h = s.game.helis.machines.get('church');
  s.at(20_000);
  s.put(b, h.x + 1.4, h.z, h.y);
  s.msg(b, { t: 'heli', op: 'in', id: 'church' });
  assert.equal(s.game.helis.of(b), h);
  const [rx, rz, ry] = s.stand('red');
  Object.assign(h, { x: rx + 5, z: rz, y: ry + 0.5, g: 1 }); // flown there and set down by the stand
  s.tick();
  assert.equal(s.game.helis.of(b), null, 'put out');
  assert.ok(s.lines(b).includes('flagHeliBase'));
  const pad = FIELDS.village.heli.red; // not the church's own spot moved: its pad
  assert.ok(Math.hypot(h.x - rx, h.z - rz) > 14, 'back on its own spot');
  assert.notDeepEqual([h.x, h.z], [pad.x, pad.z]);
  // High over a base is flying, not landing: left alone.
  const [bx, bz, by] = s.stand('blue');
  Object.assign(h, { x: bx, z: bz, y: by + 30, g: 0 });
  s.tick();
  assert.deepEqual([h.x, h.z], [bx, bz]);
});

test('the fields: red\'s compact base 150 to 250 m from the church, the same room behind both, no start on a portal or the school grounds', () => {
  const s = four();
  const edge = s.flag().edge;
  const [bx, bz] = s.core('blue');
  const [rx, rz] = s.core('red');
  const d = Math.hypot(rx - bx, rz - bz);
  assert.ok(d >= 150 && d <= 250, `${d} m`);
  // Each end of the band as far past its team's base (the school's grounds partly inside: open in a team match).
  const { from, to } = FIELDS.compact.edge;
  assert.ok(Math.abs(Math.hypot(from[0] - bx, from[1] - bz) - Math.hypot(to[0] - rx, to[1] - rz)) < 0.5, 'the same room behind each base');
  assert.ok(NO_SHOOT[0].poly.some(([x, z]) => edge.inside(x, z)), 'part of the school grounds in the field');
  for (const field of Object.values(FIELDS)) {
    for (const team of ['blue', 'red']) {
      const base = field.bases[team];
      for (const [x, z] of [base.stand, ...base.spawns]) {
        assert.equal(noShoot(x, z), null);
        assert.ok(PORTALS.every((p) => Math.hypot(p.x - x, p.z - z) > REACH + 0.5), `${x}, ${z} off the portals' pads`);
        if (field.id === 'compact') assert.ok(edge.inside(x, z));
      }
    }
  }
});

test('the small field: both flags out on the street, as far from their start places, clear of the traffic, room to go round to the south only', () => {
  const f = FIELDS.compact;
  const s = four();
  const edge = s.flag().edge;
  const mean = (team, k) => f.bases[team].spawns.reduce((a, q) => a + q[k], 0) / f.bases[team].spawns.length;
  const out = (team) => Math.hypot(f.bases[team].stand[0] - mean(team, 0), f.bases[team].stand[1] - mean(team, 1));
  assert.ok(Math.abs(out('blue') - out('red')) < 4, `blue's flag ${out('blue').toFixed(1)} m from its start places, red's ${out('red').toFixed(1)}`);
  const [b, r] = [f.bases.blue.stand, f.bases.red.stand];
  const apart = Math.hypot(b[0] - r[0], b[1] - r[1]);
  assert.ok(apart > 90 && apart < 110, `${apart.toFixed(1)} m between the flags`);
  for (const [x, z, y] of [b, r]) {
    const st = s.game.standAt(x, z);
    assert.ok(st.ok && Math.abs(st.y - y) < 0.05, `on the ground, in no wall: ${x}, ${z}, ${y} (${st.y})`);
    // Room round it, so that somebody can stand on it and shoot past it.
    for (let a = 0; a < 16; a++) for (const d of [1, 2, 3]) assert.ok(s.game.standAt(x + Math.sin((a * Math.PI) / 8) * d, z + Math.cos((a * Math.PI) / 8) * d).ok, `${d} m from ${x}, ${z}`);
  }
  // The band round the street: 30 m to the north (the school's side) everywhere, more to the south between the bases.
  const [ax, az] = f.edge.from, [cx, cz] = f.edge.to;
  const l = Math.hypot(cx - ax, cz - az), ux = (cx - ax) / l, uz = (cz - az) / l;
  for (let q = 0.05; q < 1; q += 0.05) {
    const x = ax + (cx - ax) * q, z = az + (cz - az) * q;
    assert.ok(!edge.inside(x + uz * 31, z - ux * 31), 'no further north than it was');
    assert.ok(edge.inside(x + uz * 29, z - ux * 29));
    assert.ok(edge.inside(x - uz * 60, z + ux * 60), 'a way round to the south');
  }
});

test('the small field: down longer the more players there are, from 5 s with ten to 16 s at most; the other fields 5 s', () => {
  for (const [field, n, ms] of [['compact', 4, BACK_MS], ['compact', 10, BACK_MS], ['compact', 16, 8000], ['compact', 30, 15_000], ['compact', 40, BACK_MOST], ['village', 30, BACK_MS]]) {
    const s = setup();
    for (let i = 0; i < n; i++) s.join(`p${i}`);
    s.game.modes.start('flag', 'admin', field, {});
    assert.equal(s.game.modes.backMs, ms, `${field}, ${n} players`);
    // Somebody who leaves counts no longer, and a watcher on no team never does.
    if (n === 16) {
      s.leave('p3');
      assert.equal(s.game.modes.backMs, 7500);
    }
    const [a] = Object.keys(s.game.modes.state.teams).filter((k) => s.game.modes.state.teams[k] === 'red' && s.game.players.has(k));
    const [b] = Object.keys(s.game.modes.state.teams).filter((k) => s.game.modes.state.teams[k] === 'blue' && s.game.players.has(k));
    const p = s.game.players.get(b);
    p.protectedUntil = 0;
    s.game.damage(a, s.game.players.get(a), b, p, 500, false, 'rifle', s.now());
    assert.equal(p.respawnAt - s.now(), n === 16 ? 7500 : ms, 'the server\'s own clock for them');
  }
});

test('the evening\'s scoreboard: a point for playing, three more for the winners', () => {
  const s = four('compact', { minutes: 1 });
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.onStand(r, 'red');
  s.tick();
  s.at(60_000);
  s.tick();
  const board = Object.fromEntries(s.game.host.board().players.map((p) => [p.name, p.points]));
  for (const n of s.red) assert.equal(board[n], n === r ? 5 : 4, 'the capturer one more: 500 of credit (the helpers\' credit test)');
  for (const n of s.blue) assert.equal(board[n], 1);
  // Its result shown (the results moment, server/awards.mjs RESULTS_MS), back to free play: the teams' colours go and the vehicles with them.
  s.at(RESULTS_MS + 1000);
  s.tick();
  assert.equal(s.game.modes.state.kind, 'free');
});

test('where a team comes back: a free place, away from opponents (teammates don\'t count), never where a teammate was just tagged; nobody near, any of the base\'s own spots', () => {
  const s = four();
  const f = s.flag();
  const spawns = s.f.bases.blue.spawns;
  const [b0, b1] = s.blue;
  const [r0, r1] = s.red;
  const at = (n, i) => s.put(n, spawns[i][0], spawns[i][1], spawns[i][2]);
  const pick = () => {
    const p = f.baseSpot(b0);
    // The base's own spot it is on, or -1 (a place of the rings round them: server/flags.mjs places).
    return spawns.findIndex(([x, z]) => x === p.x && z === p.z);
  };
  const picks = (n) => new Set(Array.from({ length: n }, pick));
  // Nobody near: the opponents at their own base; any of the base's own spots at random, but never the one a teammate
  // stands on (nobody starts inside another).
  s.onStand(r0, 'red');
  s.onStand(r1, 'red');
  at(b1, 4);
  const free = picks(300);
  assert.ok(free.size >= 4 && !free.has(-1), `any free spot of the base's own when nobody is near (${[...free]})`);
  assert.ok(!free.has(4), 'a teammate on a spot: taken');
  // A teammate a step beside a spot (to its side, not in its view): that spot is still free.
  const [sx, sz] = s.stand('blue');
  const d4 = Math.hypot(sx - spawns[4][0], sz - spawns[4][1]);
  s.put(b1, spawns[4][0] + ((sz - spawns[4][1]) / d4) * 1.6, spawns[4][1] - ((sx - spawns[4][0]) / d4) * 1.6, spawns[4][2]);
  assert.ok(picks(300).has(4), 'a teammate beside a spot does not keep you off it');
  // Opponents on the first two spots, the teammate on the last: never beside the opponents, never on the teammate.
  at(r0, 0);
  at(r1, 1);
  at(b1, 5);
  for (let i = 0; i < 200; i++) {
    const p = f.baseSpot(b0);
    const foe = Math.min(...[r0, r1].map((n) => Math.hypot(s.game.players.get(n).state.x - p.x, s.game.players.get(n).state.z - p.z)));
    assert.ok(foe > 5, `away from the opponents (${foe.toFixed(1)} m)`);
    assert.ok(Math.hypot(p.x - spawns[5][0], p.z - spawns[5][1]) >= 1.2, 'not on the teammate');
  }
  // Teammates don't count: one beside the place furthest from the opponents leaves its neighbours a choice.
  const far = f.places('blue').map((q) => ({ q, d: Math.min(...[r0, r1].map((n) => Math.hypot(s.game.players.get(n).state.x - q.x, s.game.players.get(n).state.z - q.z))) })).sort((a, b) => b.d - a.d)[0].q;
  s.put(b1, far.x + 1.3, far.z, far.y);
  const near = Array.from({ length: 300 }, () => f.baseSpot(b0)).some((p) => Math.hypot(p.x - (far.x + 1.3), p.z - far.z) < 4);
  assert.ok(near, 'beside a teammate is still a choice');
  // A teammate tagged on a spot just now (and gone from it): nobody of the team comes back there for a few seconds.
  s.onStand(r0, 'red');
  s.onStand(r1, 'red');
  at(b1, 2);
  f.tagged(r0, b1);
  s.onStand(b1, 'blue');
  assert.ok(!picks(300).has(2), 'not where a teammate was just tagged');
  s.at(9000);
  assert.ok(picks(300).has(2), 'a few seconds later, that spot again');
  // A tag of blue's at blue's base keeps no red player off red's own spots.
  const red = f.baseSpot(r0);
  assert.ok(s.f.bases.red.spawns.some(([x, z]) => x === red.x && z === red.z), 'red at its own base');
});

test('back after a tag at your base: the server picks the spot, away from the opponents there and not where you fell', () => {
  for (let run = 0; run < 20; run++) {
    const s = four();
    const spawns = s.f.bases.blue.spawns;
    const [b0] = s.blue;
    const [r0, r1] = s.red;
    const at = (n, i) => s.put(n, spawns[i][0], spawns[i][1], spawns[i][2]);
    at(b0, 5);
    at(r0, 0);
    at(r1, 1);
    s.tick();
    const p = s.game.players.get(b0);
    p.protectedUntil = 0;
    s.game.damage(r0, s.game.players.get(r0), b0, p, 500, false, 'rifle', s.now());
    assert.equal(p.alive, false);
    s.at(BACK_MS);
    s.game.tick();
    assert.equal(p.alive, true, 'back');
    const foe = Math.min(...[r0, r1].map((n) => Math.hypot(s.game.players.get(n).state.x - p.state.x, s.game.players.get(n).state.z - p.state.z)));
    assert.ok(foe > 5, `away from the opponents (${foe.toFixed(1)} m)`);
    assert.ok(Math.hypot(p.state.x - spawns[5][0], p.state.z - spawns[5][1]) > 1, 'not on the spot where they were tagged');
  }
});

// ------------------------------------------------------------------ the beacon, the helpers' credit, a hosted evening

/** The last mode view every page was sent. */
const lastMode = (s) => [...s.out].reverse().find((m) => m.t === 'mode')?.mode;
/** ms: past REGRAB_MS (5 s) for whoever dropped a flag. */
const REGRAB_GAP = 6000;

test('the beacon: a flag away 45 s puts a beacon over whoever carries it, on every page; gone when dropped, back at once when a teammate picks it up; gone home', () => {
  const s = four();
  const [b] = s.blue;
  const [r, r2] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 600, -740, 6);
  s.at(BEACON_MS - 200);
  s.tick();
  assert.equal(s.game.modes.view().flag.flags.blue.seen, undefined, 'not yet');
  s.out.length = 0;
  s.tick(200);
  assert.equal(s.game.modes.view().flag.flags.blue.seen, true, '45 s after it left its stand');
  assert.equal(lastMode(s)?.flag.flags.blue.seen, true, 'every page told at once, in the flag\'s own view');
  assert.ok(!s.out.some((m) => m.t === 'flag' && m.ev === 'seen'), 'no flag line for it: the view carries it');
  // Dropped: gone. Picked up by a teammate: the flag's clock runs on, so back at once (no fresh start by dropping it).
  s.game.damage(b, s.game.players.get(b), r, s.game.players.get(r), 500, false, 'rifle', s.now());
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'ground');
  assert.equal(s.game.modes.view().flag.flags.blue.seen, undefined);
  s.put(r2, 600.5, -740, 6);
  s.tick();
  assert.equal(s.flag().flags.blue.by, r2);
  assert.equal(s.game.modes.view().flag.flags.blue.seen, true, 'the new carrier at once');
  // Home (its own team's touch): the clock starts again at the next take.
  s.game.damage(b, s.game.players.get(b), r2, s.game.players.get(r2), 500, false, 'rifle', s.now());
  s.tick();
  const f = s.flag().flags.blue;
  s.put(b, f.x, f.z, f.y);
  s.tick();
  assert.equal(s.flag().flags.blue.at, 'home');
  s.at(REGRAB_GAP);
  s.game.players.get(r).alive = true;
  s.onStand(r, 'blue');
  s.tick();
  assert.equal(s.flag().flags.blue.by, r);
  assert.equal(s.game.modes.view().flag.flags.blue.seen, undefined, 'a fresh take: a fresh clock');
  // Scored: gone with it.
  s.at(BEACON_MS);
  s.tick();
  assert.equal(s.game.modes.view().flag.flags.blue.seen, true);
  s.onStand(r, 'red');
  s.tick();
  assert.equal(s.flag().score.red, 1);
  assert.equal(s.game.modes.view().flag.flags.blue.at, 'home');
});

test('credit: a flag brought home, a carrier stopped, a guard\'s tag (own flag home, near the stand), each with its points', () => {
  const s = four();
  const [b, b2] = s.blue;
  const [r, r2] = s.red;
  const pts = (n) => s.game.players.get(n).score.points;
  const count = (n) => s.flag().countOf(n);
  // A carrier stopped: red takes blue's flag, blue tags them away from both stands.
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, 600, -740, 6);
  s.put(b, 610, -740, 6);
  s.tick();
  const before = pts(b);
  s.out.length = 0;
  s.game.damage(b, s.game.players.get(b), r, s.game.players.get(r), 500, false, 'rifle', s.now());
  assert.equal(count(b).stops, 1, 'a carrier stopped');
  assert.equal(count(b).tags, 1);
  assert.equal(count(r).tagged, 1);
  assert.equal(count(b).guards, 0, 'their own flag was away: no guard\'s tag');
  assert.equal(pts(b) - before, 100 + WORTH.stop, 'the tag and the stop');
  assert.ok(s.out.filter((m) => m.t === 'scores').length >= 2, 'the scoreboards told the points');
  // Brought home: blue's own flag on the ground, touched by blue.
  s.tick();
  const f = s.flag().flags.blue;
  const homeBefore = pts(b2);
  s.put(b2, f.x, f.z, f.y);
  s.tick();
  assert.equal(count(b2).returns, 1);
  assert.equal(pts(b2) - homeBefore, WORTH.home);
  // A guard's tag: blue's flag home, red comes to blue's stand, b2 tags them there.
  const [bx, bz, by] = s.stand('blue');
  s.put(r2, bx + 5, bz, by);
  s.put(b2, bx + 1, bz + GUARD_R + 30, by); // the tagger far off: the tagged near the stand counts
  s.game.damage(b2, s.game.players.get(b2), r2, s.game.players.get(r2), 500, false, 'rifle', s.now());
  assert.equal(count(b2).guards, 1);
  // Far from both: no guard's tag.
  s.game.players.get(r2).alive = true;
  s.put(r2, 640, -740, 6);
  s.put(b2, 645, -740, 6);
  s.game.damage(b2, s.game.players.get(b2), r2, s.game.players.get(r2), 500, false, 'rifle', s.now());
  assert.equal(count(b2).guards, 1, 'not near the stand');
  assert.equal(count(b2).tags, 2);
});

test('credit: an assist for a teammate within 10 m of the carrier in the last 10 s before a capture; not further, not earlier', () => {
  const s = four();
  const [r, r2] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  const [rx, rz, ry] = s.stand('red');
  // r2 walks beside the carrier, then stays behind 11 s before the capture: no assist.
  s.put(r, 600, -740, 6);
  s.put(r2, 605, -740, 6);
  s.tick();
  s.put(r2, 640, -740, 6); // 40 m off
  s.at(ASSIST_MS + 1000);
  s.onStand(r, 'red');
  s.tick();
  assert.equal(s.flag().score.red, 1);
  assert.equal(s.flag().countOf(r).captures, 1);
  assert.equal(s.flag().countOf(r2).assists, 0, 'too long ago');
  // Again, r2 within 10 m of the carrier 4 s before the capture: an assist.
  s.onStand(r, 'blue');
  s.tick();
  s.put(r, rx + 30, rz, ry);
  s.put(r2, rx + 30 + 8, rz, ry);
  s.tick();
  s.at(4000);
  s.put(r2, rx + 200, rz, ry); // gone off since, within the 10 s
  s.onStand(r, 'red');
  s.tick();
  assert.equal(s.flag().score.red, 2);
  assert.equal(s.flag().countOf(r2).assists, 1);
  assert.equal(s.game.players.get(r).score.points, 2 * WORTH.capture);
  assert.equal(s.game.players.get(r2).score.points, WORTH.assist);
});

test('the counts: each player\'s in the final state every page gets, the admin\'s board live, not in a page\'s view while it plays', () => {
  const s = four('compact', { minutes: 1 });
  const [b] = s.blue;
  const [r] = s.red;
  s.onStand(r, 'blue');
  s.tick();
  s.onStand(r, 'red');
  s.tick();
  const [bx, bz, by] = s.stand('blue');
  s.put(b, bx + 5, bz, by); // by their own stand, their flag home: a guard's tag
  s.game.damage(b, s.game.players.get(b), r, s.game.players.get(r), 500, false, 'rifle', s.now());
  assert.equal(s.game.modes.view().flag.stats, undefined, 'not sent to every page while it plays');
  const live = s.game.board().mode.flag.stats;
  assert.ok(Array.isArray(live) && live.find((x) => x.name === r).captures === 1, 'the admin\'s board, live');
  s.at(60_000);
  s.tick();
  assert.equal(s.game.modes.state.phase, 'done');
  const stats = lastMode(s).flag.stats;
  const row = stats.find((x) => x.name === r);
  assert.deepEqual(row, { name: r, team: 'red', captures: 1, returns: 0, stops: 0, guards: 0, assists: 0, tags: 0, helps: 0, tagged: 1, points: WORTH.capture });
  // b tagged from their base, their flag home: a guard's tag.
  assert.deepEqual(stats.find((x) => x.name === b), { name: b, team: 'blue', captures: 0, returns: 0, stops: 0, guards: 1, assists: 0, tags: 1, helps: 0, tagged: 0, points: WORTH.guard });
  assert.equal(stats[0].name, r, 'the most points first');
});

test('the evening\'s points from the helpers\' credit: one for every 300, three at most; the team\'s total with them', () => {
  const s = four('compact', { minutes: 1 });
  const [b, b2] = s.blue;
  const f = s.flag();
  for (let i = 0; i < 3; i++) f.credit(b, 'home'); // 300: one point
  for (let i = 0; i < 20; i++) f.credit(b2, 'stop'); // 2000: three at most
  assert.equal(f.eveningBonus(b), 1);
  assert.equal(f.eveningBonus(b2), 3);
  assert.equal(f.eveningBonus(s.red[0]), 0);
  s.at(60_000);
  s.tick(); // a draw: a point each for playing
  assert.equal(s.game.modes.state.resultCode, 'flagDraw');
  const board = Object.fromEntries(s.game.host.board().players.map((p) => [p.name, p.points]));
  assert.equal(board[b], 2);
  assert.equal(board[b2], 4);
  const blue = s.game.host.board().teams.find((t) => t.id === 'blue');
  assert.equal(blue.points, 6);
});

test('no message from a page gives credit: forged returns, stops, guards\' tags, assists and beacons do nothing', () => {
  const s = four();
  const [r] = s.red;
  for (const m of [{ t: 'flag', ev: 'returned', team: 'red' }, { t: 'credit', act: 'assist' }, { t: 'flag', op: 'home' }, { t: 'stats', captures: 9 }, { t: 'flag', ev: 'seen', team: 'blue' }]) s.msg(r, m);
  s.tick();
  assert.equal(s.flag().counts.size, 0, 'nothing counted');
  assert.equal(s.game.players.get(r).score.points, 0);
  assert.equal(s.game.modes.view().flag.flags.blue.seen, undefined);
});
