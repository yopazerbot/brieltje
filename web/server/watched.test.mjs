// The one that stands still while somebody looks at it, on a horror night only (server/watched.mjs).
// Run: node --test server/watched.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { makeBounds } from '../shared/bounds.mjs';
import { BIG, Horde, makeNav, RUNNER, waveKind } from '../shared/zombies.mjs';
import { facing, WATCHED, Watched, watchedIn } from './watched.mjs';
import { ZombieGame } from './zombies.mjs';

const nav = makeNav({ prisms: [], height: () => 0, edge: makeBounds([[-60, -60], [60, -60], [60, 60], [-60, 60]]) });
const dice = (seed = 17) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const at = (z, p) => Math.atan2(-(z.x - p.x), -(z.z - p.z)); // the yaw that looks at it

/** A real horde at `wave` on a flat field with one player in its middle, played until one is picked. */
function field(wave = 3, seed = 17) {
  const h = new Horde(nav, nav.spawnSpots(), { home: { x: 0, z: 0 }, rand: dice(seed) });
  const p = { name: 'ann', x: 0, y: 0, z: 0, alive: true, fighter: true, safe: false };
  const views = new Map([['ann', { state: { yaw: 0 } }]]);
  const w = new Watched(dice(seed + 1));
  h.selectWave(0, wave, 1);
  const s = { h, p, views, w, now: 0, said: 0, events: [] };
  s.play = (ms, look) => {
    for (const end = s.now + ms; s.now < end; s.now += 50) {
      if (look) views.get('ann').state.yaw = look();
      if (w.before(s.now, h, [p], views, s.on ?? true)) s.said++;
      s.events.push(...h.tick(s.now, 0.05, [p]));
      w.after(h);
    }
  };
  for (let i = 0; i < 600 && !w.picked.size; i++) s.play(50);
  s.id = [...w.picked.keys()][0];
  s.z = h.zombies.get(s.id);
  s.near = () => { for (let i = 0; i < 400 && Math.hypot(s.z.x, s.z.z) > 32; i++) s.play(50, () => at(s.z, p) + Math.PI); return s; }; // up to where one sees it
  return s;
}

test('every second wave from the third has one, a rush never, two with sixteen fighting', () => {
  assert.deepEqual([1, 2, 4, 6, 8].map((n) => watchedIn(n, 30)), [0, 0, 0, 0, 0]);
  for (const n of [3, 5, 7, 9, 11, 13, 15]) assert.equal(watchedIn(n, 8), waveKind(n) === 'rush' ? 0 : 1, String(n));
  assert.equal(watchedIn(3, 15), 1);
  assert.equal(watchedIn(3, 16), 2);
});

test('looked at: within forty degrees of the middle of the view and no further than one sees', () => {
  const p = { x: 0, z: 0, yaw: 0 }; // looks to -z
  assert.equal(facing(p, { x: 0, z: -20 }), true);
  assert.equal(facing(p, { x: 0, z: 20 }), false, 'behind them');
  assert.equal(facing(p, { x: 20 * Math.sin(0.65), z: -20 * Math.cos(0.65) }), true);
  assert.equal(facing(p, { x: 20 * Math.sin(0.75), z: -20 * Math.cos(0.75) }), false);
  assert.equal(facing(p, { x: 0, z: -46 }), false, 'too far to see');
  assert.equal(facing({ ...p, yaw: Math.PI / 2 }, { x: -20, z: 0 }), true);
});

test('an ordinary walker, twice as tough, picked a few seconds in and never close to anybody', () => {
  for (const seed of [17, 99, 1234, 77]) {
    const { z, w, now } = field(3, seed);
    assert.ok(z && z.kind !== BIG && z.kind !== RUNNER);
    assert.ok(now >= WATCHED.after[0], `${now} ms`);
    assert.ok(Math.hypot(z.x, z.z) > WATCHED.away - 0.5);
    assert.equal(z.max, z.hp);
    assert.equal(w.picked.size, 1);
  }
});

test('never one that leaps or throws: those have a trick of their own', () => {
  for (const [seed, odd] of [[17, { lunger: true }], [99, { hurler: true }]]) {
    const { h, w, p, views } = field(3, seed);
    const plain = [...h.zombies.values()].slice(0, 6);
    plain.forEach((z, i) => { Object.assign(z, { act: 'walk', fall: null, on: 0, x: 20 + i, z: 20 }, i ? odd : { lunger: false }); });
    for (const [id, z] of h.zombies) if (!plain.includes(z)) h.zombies.delete(id);
    w.picked.clear();
    assert.equal(w.pick(0, h, [p], views), true);
    assert.deepEqual([...w.picked.keys()], [plain[0].id]);
    assert.equal(w.pick(0, h, [p], views), false, 'nobody else will do');
  }
});

test('it stands as long as somebody looks, comes on fast while nobody does, and stands again', () => {
  const s = field().near();
  const { z, p } = s;
  s.play(700, () => at(z, p));
  const [x, y, yaw] = [z.x, z.z, z.yaw];
  s.play(3000, () => at(z, p));
  assert.ok(Math.hypot(z.x - x, z.z - y) < 0.02 && z.yaw === yaw && z.speed < 0.01, `it moved ${Math.hypot(z.x - x, z.z - y)} m`);
  const d = Math.hypot(z.x, z.z);
  s.play(2000, () => at(z, p) + Math.PI);
  const came = d - Math.hypot(z.x, z.z);
  assert.ok(came > 3.2 && came < 6.6, `closer by ${came.toFixed(2)} m in two seconds`);
  s.play(500, () => at(z, p));
  const [x2, y2] = [z.x, z.z];
  s.play(1500, () => at(z, p));
  assert.ok(Math.hypot(z.x - x2, z.z - y2) < 0.02, 'and it stands again');
});

test('with a wall in between nobody sees it, nor does somebody who is down', () => {
  const s = field().near();
  const { z, p, h } = s;
  h.inSight = () => false;
  let d = Math.hypot(z.x, z.z);
  s.play(1500, () => at(z, p));
  assert.ok(d - Math.hypot(z.x, z.z) > 2);
  delete h.inSight;
  s.views.get('ann').state.yaw = at(z, p);
  assert.equal(s.w.seen(z, h, [p], s.views), true);
  assert.equal(s.w.seen(z, h, [{ ...p, alive: false }], s.views), false);
  for (const yaw of [NaN, undefined, 'x', null]) assert.equal(s.w.seen(z, h, [p], new Map([['ann', { state: { yaw } }]])), false, String(yaw));
  assert.equal(s.w.seen(z, h, [p], new Map()), false);
});

test('looked at it never hits; looked away from it does', () => {
  const s = field();
  const { z, p, h } = s;
  for (const [id] of h.zombies) if (id !== z.id) h.zombies.delete(id);
  h.toSpawn = 0;
  h.bigs = 0;
  Object.assign(z, { x: 1, z: 0, node: nav.locate(1, 0, 0, 1) });
  s.play(500, () => at(z, p));
  s.events.length = 0;
  s.play(6000, () => at(z, p));
  assert.equal(s.events.filter((e) => e.type === 'swipe').length, 0);
  s.play(4000, () => at(z, p) + Math.PI);
  assert.ok(s.events.some((e) => e.type === 'swipe' && e.name === 'ann'));
});

test('horror switched off in the middle of a wave: an ordinary one again, at its own pace', () => {
  const s = field();
  const { z, w, p } = s;
  const own = w.picked.get(s.id).top;
  s.play(1000, () => at(z, p) + Math.PI);
  assert.equal(z.top, WATCHED.speed);
  s.on = false;
  s.play(1000, () => at(z, p));
  assert.equal(w.picked.size, 0);
  assert.equal(z.top, own);
  assert.ok(z.speed > 0.2, 'and it walks on while they look');
});

test('a game: one with the host\'s tick says so once; without it there is never one', () => {
  for (const part2 of [Object.freeze({ horror: true }), null, { horror: 1 }, Object.freeze({ blood: true })]) {
    const said = [];
    const ann = { state: { x: 0, y: 0, z: 0, yaw: 0, armed: true }, alive: true, hp: 100, protectedUntil: 1e12 };
    const game = {
      players: new Map([['ann', ann]]), zombieBests: {}, zombieGround: () => ({ nav, spots: nav.spawnSpots(), home: { x: 0, z: 0 }, edge: nav.edge }),
      inCar: () => false, calm: () => false, dropping: () => false, broadcast: () => {}, send: () => {}, saveZombieBest: () => {}, gather: () => {}, audience: () => [], npcDamage: () => {},
    };
    const modes = { state: { kind: 'zombies', phase: 'break', part2 }, say: (_text, code) => said.push(code), send: () => {}, finish: () => {} };
    const z = new ZombieGame(game, modes, ['ann'], 0);
    modes.state.z = z;
    z.selectWave(3, 'admin', 0);
    let most = 0;
    for (let now = 50; now < 40_000; now += 50) {
      z.tick(now, 50);
      most = Math.max(most, z.watched?.picked.size ?? 0);
    }
    assert.equal(most, part2?.horror === true ? 1 : 0, JSON.stringify(part2));
    assert.equal(said.filter((c) => c === 'zWatched').length, part2?.horror === true ? 1 : 0);
  }
});
