import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { roofwayPrisms } from '../shared/roofways.mjs';
import { asRope, WAITS, WayCable } from '../src/roofs/cable.ts';
import { course, Ledge, PULL } from '../src/roofs/ledge.ts';
import { PACE as CLIMB, WayLadder } from '../src/roofs/ladder.ts';
import { HANG, PACE, WayRope } from '../src/roofs/rope.ts';
import { Game } from './game.mjs';

// The ways over the roofs round the church (shared/roofways.json, src/roofs/) and the server's checks of where a page says
// it is (speed and height forgery): going up a ladder, over a gutter and over a rope is slower than running and climbing
// already may be, so no check gives way for them. These tests fail when a pace or a place would ask for more, and show that a
// forged one gets no further by them than anywhere else.

const data = JSON.parse(readFileSync(new URL('../shared/roofways.json', import.meta.url)));

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  game.broadcast = () => {};
  game.send = () => {};
  game.stampState = () => {};
  game.rules.flying = false;
  const player = (at) => {
    const p = {
      ws: { name: 'w' }, key: 'k-w', role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { ...at, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false },
      weapons: new Set(['pistol']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5,
      movedAt: clock - 5000, hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    game.players.set('w', p);
    return p;
  };
  /** A state 50 ms after the last; how far the server's place is from it (m). */
  const state = (p, at) => {
    clock += 50;
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    game.handle('w', p, JSON.stringify({ t: 'state', x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: false, w: 'pistol' }));
    return Math.hypot(p.state.x - at.x, p.state.y - at.y, p.state.z - at.z);
  };
  /** Along a way given as a function of the time (s): the most the server held it back. */
  const go = (way, secs) => {
    const p = player(way(0));
    let most = 0;
    for (let t = 0.05; t <= secs; t += 0.05) most = Math.max(most, state(p, way(t)));
    return most;
  };
  return { game, player, state, go };
}

test('up every ladder in a hurry, up over every edge, over every rope and hanging from it: the server follows, as it is', () => {
  const s = setup();
  for (const spec of data.ladders) {
    const l = new WayLadder(spec);
    const held = s.go((t) => { const q = l.at(Math.min(l.length, t * CLIMB.fast)); return { x: q.x, y: q.feet, z: q.z }; }, l.length / CLIMB.fast);
    assert.ok(held < 0.03, `${spec.id}: held back ${held.toFixed(2)} m`);
  }
  for (const spec of data.ledges) {
    const l = new Ledge(spec);
    const held = s.go((t) => { const { up, over } = course(Math.min(1, t / PULL.time)); const q = l.at(up, over, l.length / 2); return { x: q.x, y: q.feet, z: q.z }; }, PULL.time + 0.2);
    assert.ok(held < 0.03, `${spec.id}: held back ${held.toFixed(2)} m`);
  }
  for (const spec of data.ropes) {
    const r = new WayRope(spec);
    const pace = spec.kind === 'bridge' ? PACE.bridgeFast : PACE.singleFast;
    const over = (below) => (t) => { const d = Math.min(r.length, t * pace); return { x: spec.a[0] + r.way[0] * d, y: r.floor(d) - below, z: spec.a[2] + r.way[1] * d }; };
    for (const below of spec.kind === 'single' ? [0, HANG] : [0]) {
      const held = s.go(over(below), r.length / pace);
      assert.ok(held < 0.03, `${spec.id}: held back ${held.toFixed(2)} m`);
    }
  }
});

test('down the cable: faster than a runner for a moment, within what the server lets anyone catch up', () => {
  for (const spec of data.cables) {
    const c = new WayCable(spec, new WayRope(asRope(spec)));
    const s = setup();
    // As it goes in the game: a run up to it over its floor, down it in frames of a 60th, and on over the square at a run.
    const at = [];
    let [d, v, t] = [-0.4 - 4.5, 4.5, 0];
    for (; d < WAITS; d += 4.5 / 60, t += 1 / 60) at.push({ x: c.at(d).x, y: spec.deck, z: c.at(d).z });
    d = WAITS;
    v = 0.6;
    while (d < spec.end) {
      [d, v] = c.step(d, v, 1 / 60);
      const q = c.at(d);
      at.push({ x: q.x, y: q.feet, z: q.z });
    }
    const held = s.go((sec) => at[Math.min(at.length - 1, Math.round(sec * 60))], at.length / 60);
    assert.ok(held < 0.03, `${spec.id}: held back ${held.toFixed(2)} m`);
    // The same ride forged at three times the pace is held to a runner's.
    const p = s.player({ x: spec.a[0], y: spec.deck, z: spec.a[2] });
    for (let k = 0; k < at.length; k += 9) s.state(p, at[k]);
    const gone = Math.hypot(p.state.x - spec.a[0], p.state.z - spec.a[2]);
    const secs = Math.ceil(at.length / 9) * 0.05;
    assert.ok(gone < 4.55 * secs + 3, `went ${gone.toFixed(1)} m in ${secs.toFixed(1)} s`);
  }
});

test('the attack: forged states along a rope at 12 m/s, and up beside a ladder at 16: held to a runner’s and a climber’s pace', () => {
  const s = setup();
  const spec = data.ropes.find((r) => r.id === 'church');
  const r = new WayRope(spec);
  const p = s.player({ x: spec.a[0], y: spec.a[1], z: spec.a[2] });
  for (let t = 0.05; t <= 2; t += 0.05) s.state(p, { x: spec.a[0] + r.way[0] * 12 * t, y: r.floor(12 * t), z: spec.a[2] + r.way[1] * 12 * t });
  const gone = Math.hypot(p.state.x - spec.a[0], p.state.z - spec.a[2]);
  assert.ok(gone < 4.55 * 2 + 3, `went ${gone.toFixed(1)} m in 2 s (24 forged)`);
  const l = data.ladders[0];
  const q = s.player({ x: l.foot[0], y: l.foot[1], z: l.foot[2] });
  for (let t = 0.05; t <= 3; t += 0.05) s.state(q, { x: l.foot[0], y: l.foot[1] + 16 * t, z: l.foot[2] });
  assert.ok(q.state.y - l.foot[1] <= 5 + 3 * 3 + 0.01, `rose ${(q.state.y - l.foot[1]).toFixed(1)} m in 3 s (48 forged)`);
});

test('what stands there is solid for the server too: its floors, its rails, its crates', () => {
  const blocks = roofwayPrisms(data);
  const game = readFileSync(new URL('./game.mjs', import.meta.url), 'utf8');
  assert.match(game, /roofwayPrisms\(shared\('roofways\.json'\)\)/, 'the same file, among the solid things');
  for (const n of ['scaffold', 'roof staging', 'gangway', 'crates', 'cable slide', 'straw bales']) assert.ok(blocks.some((b) => b.n === n), n);
});
