// The stones a zombie throws (shared/stones.mjs, and Horde's part of them in shared/zombies.mjs): the arc and what it meets,
// who is hit and who isn't, whom it picks, how many throw, how often. The server's side: server/zombieStones.test.mjs.
// Run: node --test shared/stones.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBounds } from './bounds.mjs';
import { airTime, blocksOf, meets, pathEnd, STONE, stoneAt, throwersOf, throwersUp, throwTo } from './stones.mjs';
import { readZombie, zombieEntry } from './wire.mjs';
import { BIG, Horde, HURLER, makeNav, waveSize } from './zombies.mjs';

/** mulberry32: a seeded dice */
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HAND = STONE.hand[1];
const block = (x0, z0, x1, z1, y0 = 0, y1 = 3, more = {}) => ({ m: 'brick', y0, y1, p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]], ...more });
const world = (prisms, more = {}) => ({ blocks: [blocksOf(prisms)], ground: () => 0, roof: () => -Infinity, ...more });
const stone = (x, y, z, tx, ty, tz, t) => {
  const s = { x, y, z, vx: 0, vy: 0, vz: 0 };
  assert.ok(throwTo(s, tx, ty, tz, t), 'no arm throws that hard');
  return s;
};
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

const edge = makeBounds([[-60, -60], [60, -60], [60, 60], [-60, 60]]);
const field = (prisms = []) => makeNav({ prisms, height: () => 0, edge });
const OPEN = field();
const player = (x, z, name = 'p', more = {}) => ({ name, x, y: 0, z, alive: true, fighter: true, safe: false, ...more });
/** A horde in wave `wave` for `players` with nobody of its own left to come out, but `coming` said to be. */
function horde(nav, { wave = 8, coming = 5, seed = 3, players = 4, ...more } = {}) {
  const h = new Horde(nav, nav.spawnSpots(), { home: { x: 0, z: 0 }, rand: dice(seed), ...more });
  h.start(0);
  Object.assign(h, { phase: 'wave', wave, players, toSpawn: coming, bigs: 0, nextSpawn: Infinity, kind: 'plain', hurls: [] });
  return h;
}
let shape = null;
/** One zombie at (x, z), as the horde makes them: a thrower unless told otherwise. */
function put(h, x, z, more = {}) {
  if (!shape) {
    const q = new Horde(OPEN, OPEN.spawnSpots(), { home: { x: 0, z: 0 }, rand: dice(1) });
    q.selectWave(0, 1, 1);
    for (let now = 0; !q.zombies.size; now += 50) q.tick(now, 0.05, [player(0, 0)]);
    shape = { ...q.zombies.values().next().value };
  }
  const id = h.nextId++;
  const node = h.nav.locate(x, 0, z);
  const z0 = { ...shape, id, kind: HURLER, x, y: 0, z, node, yaw: Math.atan2(-x, -z), hp: 200, max: 200, act: 'walk', hurler: true, aim: null, stoneAt: 0, look: 0, sees: null, side: 1, ...more };
  h.zombies.set(id, z0);
  return z0;
}
/** Runs `h` for `s` seconds; `each(now, events)` after every step. */
function run(h, players, s, each = () => {}, from = 50) {
  for (let now = from; now < from + s * 1000; now += 50) each(now, h.tick(now, 0.05, typeof players === 'function' ? players(now) : players));
}

test('the arc: at the spot it was thrown at in its time, 1 to 1.6 s on level ground, longer up to a roof, where it comes down', () => {
  for (const d of [9, 14, 19, 24]) {
    const t = airTime(d, -0.7);
    assert.ok(t >= 1 && t <= 1.6, `${d} m off: ${t} s`);
    const s = stone(0, HAND, 0, d, 1.1, 0, t), at = stoneAt(s, t);
    near(at.x, d); near(at.y, 1.1); near(at.z, 0);
    const v = Math.hypot(s.vx, s.vy, s.vz);
    assert.ok(v > 8 && v < 18, `${d} m off: ${v} m/s`);
  }
  assert.ok(airTime(9) < airTime(16) && airTime(16) < airTime(24));
  for (const h of [3, 5, 7, 9]) {
    const t = airTime(12, h), s = stone(0, HAND, 0, 12, HAND + h, 0, t);
    assert.ok(s.vy - STONE.g * t <= -STONE.drop + 1e-9, `${h} m up it still goes up as it gets there`);
    assert.ok(Math.hypot(s.vx, s.vy, s.vz) <= STONE.fastest);
  }
  assert.equal(throwTo({ x: 0, y: 0, z: 0 }, 60, 0, 0, 1.2), false, 'no arm throws 60 m in 1.2 s');
});

test('who is in its way is met, at the moment it gets there; who stands beside or under the arc is not', () => {
  const s = stone(0, HAND, 0, 12, 1.1, 0, 1.2);
  const t = meets(s, 0, 2, 12, 0, 0);
  assert.ok(t > 1.1 && t < 1.2, `met at ${t}`);
  assert.equal(meets(s, 0, 2, 12, 0, 1), -1, 'a step aside');
  assert.equal(meets(s, 0, 2, 5, 0, 0, 1.6), -1, 'it goes over their head half way');
  assert.equal(meets(s, 0, 0.8, 12, 0, 0), -1, 'not there yet');
  assert.equal(meets(s, 0, 2, 12, -4, 0), -1, 'on a floor below');
  // In two steps of the clock as in one.
  const a = meets(s, 0, 1.14, 12, 0, 0), b = meets(s, 1.14, 2, 12, 0, 0);
  near(Math.max(a, b), t, 0.02);
});

test('what stands in its way: a wall and its side, a wall\'s top, a pane (until it is out), a roof from above and from below, the ground', () => {
  const wall = pathEnd(world([block(6, -3, 6.3, 3)]), stone(0, HAND, 0, 12, 1.1, 0, 1));
  assert.equal(wall.m, 'brick');
  near(wall.t, 0.5, 0.01);
  near(wall.nx, -1); near(wall.nz, 0); // the side it came from
  const other = pathEnd(world([block(6, -3, 6.3, 3)]), stone(12, HAND, 0, 0, 1.1, 0, 1));
  near(other.nx, 1);
  const top = pathEnd(world([block(8, -3, 14, 3, 0, 1)]), stone(0, HAND, 0, 11, 0.9, 0, 1.4));
  assert.deepEqual([top.m, top.ny], ['brick', 1]);
  // Glass is told by its number; with the pane out the stone goes on, to the wall behind.
  const house = [block(6, -3, 6.1, 3, 0, 3, { m: 'glass', glass: 7 }), block(9, -3, 9.3, 3)];
  const s = stone(0, HAND, 0, 12, 1.4, 0, 1);
  assert.deepEqual([pathEnd(world(house), s).m, pathEnd(world(house), s).glass], ['glass', 7]);
  assert.deepEqual([pathEnd(world(house, { gone: (i) => i === 7 }), s).m, pathEnd(world(house, { gone: (i) => i === 7 }), s).glass], ['brick', -1]);
  // A flat roof 4 m up from x = 8 on: down on it from above; into its underside when thrown too low.
  const roof = { roof: (x) => (x >= 8 ? 4 : -Infinity) };
  const onto = pathEnd(world([], roof), stone(0, HAND, 0, 12, 4, 0, airTime(12, 4 - HAND)));
  assert.equal(onto.m, 'roof');
  assert.ok(onto.t > airTime(12, 4 - HAND) - 0.1);
  const under = pathEnd(world([], roof), { x: 9, y: 2, z: 0, vx: 1, vy: 12, vz: 0 });
  assert.deepEqual([under.m, under.t < 0.3], ['roof', true]);
  const miss = pathEnd(world([]), stone(0, HAND, 0, 12, 1.1, 0, 1.2));
  assert.equal(miss.m, 'ground');
  assert.ok(miss.t > 1.2 && miss.t < 1.45);
  // Paving is no block. A hedge follows the relief: on a bank 3 m up it is as high over the ground as at its foot.
  assert.equal(blocksOf([block(0, 0, 5, 5, 0, 0.06), block(0, 0, 5, 5, 0, 0.06, { d: 1 })]).size, 0);
  const bank = (x) => Math.max(0, (x - 4) * 0.5), hedge = [block(9.5, -3, 10.5, 3, -0.1, 1.4, { m: 'hedge', d: 1 })];
  const up = { blocks: [blocksOf(hedge, { height: bank })], ground: bank, roof: () => -Infinity };
  assert.equal(pathEnd(up, stone(0, HAND, 0, 10, bank(10) + 0.8, 0, 1.2)).m, 'hedge');
  assert.equal(pathEnd(up, stone(0, HAND, 0, 9.7, bank(9.7) + 1.5, 0, 1.2)).m, 'hedge', 'down on its top');
  assert.equal(pathEnd({ ...up, blocks: [] }, stone(0, HAND, 0, 10, bank(10) + 0.8, 0, 1.2)).m, 'ground');
  // Only the first `panes` blocks can be a pane with a number (the rest is what a tool put there: a glasshouse, a lamp).
  assert.equal(pathEnd(world([]), s).m, 'ground');
  assert.equal(pathEnd({ ...world([]), blocks: [blocksOf(house, { panes: 0 })] }, s).glass, -1);
});

test('how many throw: none before wave 4, one then, slowly more, with the group; none in a rush; one up for each full three players, never more than five', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 8, 10].map((n) => throwersOf(n, 100)), [0, 0, 0, 1, 1, 2, 3, 4]);
  assert.deepEqual([4, 6, 8, 10, 12].map((n) => throwersOf(n, waveSize(n, 1), 'plain', 1)), [1, 1, 2, 2, 3], 'alone');
  assert.deepEqual([4, 6, 8, 10].map((n) => throwersOf(n, waveSize(n, 15), 'plain', 15)), [4, 8, 11, 15], 'fifteen');
  assert.equal(throwersOf(8, 100, 'rush'), 0);
  assert.equal(throwersOf(30, 3), 0);
  for (let n = 4; n < 60; n++) for (const p of [1, 4, 8, 15, 30]) assert.ok(throwersOf(n, waveSize(n, p), 'plain', p) <= Math.max(1, Math.round(waveSize(n, p) * STONE.share)));
  assert.deepEqual([1, 2, 3, 4, 6, 7, 8, 12, 15, 20, 30].map(throwersUp), [1, 1, 1, 1, 2, 2, 2, 4, 5, 5, 5]);
});

test('its arm goes back for 0.9 s before the stone leaves it, 4 to 6 s between two throws, and the stone comes from its hand', () => {
  const h = horde(OPEN), z = put(h, 0, 16), you = player(0, 0), wind = [], thrown = [];
  let aim = 0;
  run(h, [you], 60, (now, ev) => {
    if (z.aim && !z.struck && !aim) aim = now;
    for (const e of ev) if (e.type === 'stone') {
      wind.push(now - aim);
      thrown.push(now);
      aim = 0;
      assert.ok(Math.hypot(e.x - z.x, e.z - z.z) < 0.7 && e.y > 1.5 && e.y < 2.2, 'out of its hand');
      assert.deepEqual([e.by, e.name], [z.id, 'p']);
      assert.ok(e.end > 0.3 && e.end < 3);
    }
  });
  assert.ok(thrown.length >= 8, `${thrown.length} throws in a minute`);
  assert.ok(thrown[0] >= STONE.spare, 'none in the first 8 s');
  assert.ok(wind.every((ms) => ms >= STONE.wind && ms <= STONE.wind + 100), `arm back for ${wind.join(', ')} ms`);
  for (let i = 1; i < thrown.length; i++) assert.ok(thrown[i] - thrown[i - 1] >= STONE.every[0], `${thrown[i] - thrown[i - 1]} ms between two`);
});

test('alone every stone is for you: more time between two throws than in a group', () => {
  const gaps = (players) => {
    const h = horde(OPEN, { players }), at = [];
    put(h, 0, 15, { top: 0.001 });
    run(h, [player(0, 0)], 200, (now, ev) => { if (ev.some((e) => e.type === 'stone')) at.push(now); });
    return at.slice(1).map((t, i) => t - at[i]);
  };
  const [one, eight] = [gaps(1), gaps(8)], mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  assert.ok(Math.min(...one) >= STONE.every[0] * (1 + STONE.alone), `${Math.min(...one)} ms`);
  assert.ok(mean(one) > 1.35 * mean(eight), `${mean(one).toFixed(0)} against ${mean(eight).toFixed(0)} ms`);
});

/** Of about `n` stones at one player who does `move(p, since the stone left, dt)`: how many hit, and the health each took. */
function game(move, n = 60) {
  const h = horde(OPEN), you = player(0, 0), z = put(h, 0, 15, { top: 0.001 });
  let thrown = 0, hit = 0, at = Infinity, side = 1;
  const took = [];
  run(h, () => {
    return [you];
  }, n * 5.2, (now, ev) => {
    for (const e of ev) {
      if (e.type === 'stone') { thrown++; at = now; side = -side; }
      if (e.type === 'stoneHit') { hit++; took.push(e.damage); assert.equal(e.id, z.id); }
    }
    move(you, (now - at) / 1000, 0.05, side);
    // Back to about where they were, between the throws.
    if (now - at > 2500) Object.assign(you, { x: you.x * 0.9, z: you.z * 0.9 });
  });
  return { thrown, share: hit / thrown, took };
}

test('who stands is hit, for 12 to 15 health; who steps aside once it is thrown is not; who runs across is hit less than half of the time', () => {
  const stands = game(() => {});
  assert.ok(stands.thrown > 40 && stands.share > 0.9, `standing: ${stands.share}`);
  assert.ok(stands.took.every((d) => d >= STONE.damage[0] && d <= STONE.damage[1] && Number.isInteger(d)));
  // Seen, and 0.35 s later a walk aside at the jog (3.5 m/s).
  const aside = game((p, t, dt, side) => { if (t > 0.35 && t < 1.4) p.x += side * 3.5 * dt; });
  assert.ok(aside.share < 0.05, `stepping aside: ${aside.share}`);
  let way = 1;
  const runs = game((p, t, dt) => { if (Math.abs(p.x) > 7) way = -Math.sign(p.x); p.x += way * 3.5 * dt; });
  assert.ok(runs.share < 0.5, `running across: ${runs.share}`);
});

test('a stone hits where the player\'s own page shows it: who was out of its way on their screen is not hit, however late that got here', () => {
  const at = (lag, stepsAt) => {
    const h = horde(OPEN), s = stone(0, HAND, 12, 0, 1.1, 0, 1.2);
    h.stones.set(1, { ...s, n: 1, by: 99, name: 'p', at: 0, end: 1.4, m: 'ground', glass: -1, t: 0, damage: 12, landed: false });
    let hit = 0;
    run(h, (now) => [player(now / 1000 >= stepsAt ? 2 : 0, 0, 'p', { lag })], 2.5, (now, ev) => { hit += ev.filter((e) => e.type === 'stoneHit').length; });
    return hit;
  };
  assert.equal(at(0, 5), 1);
  assert.equal(at(0, 1.05), 0);
  assert.equal(at(0, 1.3), 1, 'no delay of theirs: too late');
  assert.equal(at(200, 1.3), 0, 'on their page it was still under way');
  assert.equal(at(5000, 1.7), 1, 'a delay counts for STONE.lag at most, whatever it is said to be');
});

test('through nothing: behind a wall nobody is thrown at, nor hit; over a garden wall they are', () => {
  const shut = horde(field([block(-9, 5, 9, 5.4)])), over = horde(field([block(-9, 5, 9, 5.4, 0, 1.2)]));
  for (const h of [shut, over]) put(h, 0, 14, { top: 0.001 });
  let a = 0, b = 0;
  run(shut, [player(0, 0)], 30, (now, ev) => { a += ev.filter((e) => e.type.startsWith('stone')).length; });
  run(over, [player(0, 0)], 30, (now, ev) => { b += ev.filter((e) => e.type === 'stoneHit').length; });
  assert.equal(a, 0);
  assert.ok(b >= 2, `${b} hits over the wall`);
  // One already on its way breaks on a wall that stands between.
  const h = horde(field([block(-9, 5, 9, 5.4)])), s = stone(0, HAND, 14, 0, 1.1, 0, 1.2), end = pathEnd(h.world, s);
  h.stones.set(1, { ...s, n: 1, by: 99, name: 'p', at: 0, end: end.t, m: end.m, glass: end.glass, t: 0, damage: 12, landed: false });
  const seen = [];
  run(h, [player(0, 0)], 2, (now, ev) => seen.push(...ev.filter((e) => e.type.startsWith('stone')).map((e) => e.type)));
  assert.deepEqual(seen, ['stoneEnd']);
  assert.equal(h.stones.size, 0, 'and is gone after');
});

test('it keeps 9 to 24 m off: back from someone close, nearer to someone far; on top of it, it swipes as the others do', () => {
  const h = horde(OPEN), z = put(h, 0, 7), you = player(0, 0);
  run(h, [you], 12);
  const d = Math.hypot(z.x, z.z);
  assert.ok(d >= STONE.near - 0.5 && d <= STONE.far, `after 12 s it stands ${d.toFixed(1)} m off`);
  const far = horde(OPEN), y = put(far, 0, 34);
  run(far, [you], 20);
  assert.ok(Math.hypot(y.x, y.z) < STONE.far && Math.hypot(y.x, y.z) > STONE.near - 0.5, `from 34 m it came to ${Math.hypot(y.x, y.z).toFixed(1)} m`);
  const close = horde(OPEN), w = put(close, 0, 2.5);
  let swipes = 0, stones = 0;
  run(close, [you], 6, (now, ev) => { swipes += ev.filter((e) => e.type === 'swipe').length; stones += ev.filter((e) => e.type === 'stone').length; });
  assert.ok(swipes > 0 && stones === 0 && Math.hypot(w.x, w.z) < 2.5, 'from 2.5 m it goes for them');
});

test('the last ones of a wave don\'t keep away: they come to you', () => {
  const h = horde(OPEN, { coming: 0 }), z = put(h, 0, 15);
  let swipes = 0;
  run(h, [player(0, 0)], 40, (now, ev) => { swipes += ev.filter((e) => e.type === 'swipe').length; });
  assert.ok(Math.hypot(z.x, z.z) < 2 && swipes > 0, `it stands ${Math.hypot(z.x, z.z).toFixed(1)} m off`);
});

test('two throwers, one player: never a second stone (nor an arm back for one) while the first is on its way; a second player gets their own', () => {
  const h = horde(OPEN), up = new Map();
  put(h, 0, 15, { top: 0.001 });
  put(h, 15, 0, { top: 0.001 });
  put(h, -15, 0, { top: 0.001 });
  let thrown = 0, both = 0;
  const two = [player(0, 0, 'a'), player(1.5, 1.5, 'b')];
  run(h, two, 60, (now, ev) => {
    for (const e of ev) {
      if (e.type === 'stone') {
        thrown++;
        assert.ok(!up.has(e.name), `a second stone at ${e.name}`);
        up.set(e.name, e.n);
      }
      if (['stoneHit', 'stoneEnd', 'stoneOn'].includes(e.type)) for (const [name, n] of up) if (n === e.n) up.delete(name);
    }
    if (up.size === 2) both++;
    assert.ok(h.stones.size <= 2);
  });
  assert.ok(thrown > 15 && both > 0, `${thrown} thrown, ${both} times two at once`);
});

test('nobody is thrown at in the first 8 s after they came back up, or while they are safe', () => {
  const h = horde(OPEN), first = [];
  put(h, 0, 15, { top: 0.001 });
  // Out from 12 to 20 s (another one keeps the wave going), then back.
  run(h, (now) => [player(0, 0, 'p', { alive: now < 12000 || now >= 20000 }), player(50, 50, 'q')], 45, (now, ev) => { for (const e of ev) if (e.type === 'stone' && e.name === 'p') first.push(now); });
  assert.ok(first.some((t) => t < 12000), 'thrown at before');
  const back = first.filter((t) => t >= 20000);
  assert.ok(back.length && back[0] >= 20000 + STONE.spare, `thrown at ${back[0] - 20000} ms after they were back`);
  const s = horde(OPEN);
  put(s, 0, 15, { top: 0.001 });
  let n = 0;
  run(s, [player(0, 0, 'p', { safe: true })], 25, (now, ev) => { n += ev.filter((e) => e.type === 'stone').length; });
  assert.equal(n, 0);
});

test('someone up on a roof or a rope is its favourite, before someone nearer on the ground', () => {
  const h = horde(OPEN), at = { up: 0, down: 0 };
  put(h, 0, 0, { top: 0.001 });
  run(h, [player(0, 11, 'down'), { ...player(17, 0, 'up'), y: 5 }], 40, (now, ev) => { for (const e of ev) if (e.type === 'stone') at[e.name]++; });
  // The first goes to the one up there; the one on the ground only gets one while that one's is on its way.
  assert.ok(at.up >= 5 && at.up > 2 * at.down, `${at.up} at the one up, ${at.down} at the one on the ground`);
});

test('another zombie in its way takes the stone and staggers; the one behind it is not hit', () => {
  const h = horde(OPEN), z = put(h, 0, 15), b = put(h, 0, 5, { hurler: false, kind: 0, top: 0.001, hp: 60, max: 60 });
  const s = stone(0, HAND, 14.5, 0, 0.5, 0, 0.9);
  h.stones.set(1, { ...s, n: 1, by: z.id, name: 'p', at: 0, end: 1.2, m: 'ground', glass: -1, t: 0, damage: 12, landed: false });
  const seen = [];
  run(h, [player(0, 0)], 1.5, (now, ev) => { for (const e of ev) if (e.type.startsWith('stone')) { seen.push(`${e.type} ${e.id}`); if (e.type === 'stoneOn') assert.equal(b.act, 'hurt'); } });
  assert.deepEqual(seen, [`stoneOn ${b.id}`]);
  assert.equal(b.hp, 60 - STONE.shove);
  // It never beats one: the players do that.
  b.hp = 3;
  h.stones.set(2, { ...s, n: 2, by: z.id, name: 'p', at: 2000, end: 1.2, m: 'ground', glass: -1, t: 0, damage: 12, landed: false });
  run(h, [player(0, 0)], 1.5, () => {}, 2050);
  assert.equal(b.hp, 3);
});

test('a hard hit while its arm is back breaks the throw off; it starts afresh later', () => {
  const h = horde(OPEN), z = put(h, 0, 15, { top: 0.001 });
  let broke = 0, next = 0;
  run(h, [player(0, 0)], 20, (now, ev) => {
    if (z.aim && !z.struck && now > z.actAt + 400 && !broke) {
      h.hit(z.id, 60, 'p', now, { heavy: true });
      assert.equal(z.aim, null);
      broke = now;
    }
    for (const e of ev) if (e.type === 'stone' && broke && !next) next = now;
  });
  assert.ok(broke && next - broke > 1400 + STONE.wind, `the next stone ${next - broke} ms later`);
  assert.ok(next - broke < 6000);
});

test('a shot breaks a stone in the air: once, not when it is down already, with the shooter\'s own delay', () => {
  const h = horde(OPEN), s = { ...stone(0, HAND, 12, 0, 1.1, 0, 1.2), n: 5, by: 1, name: 'p', at: 1000, end: 1.3, m: 'ground', glass: -1, t: 0, damage: 12, landed: false };
  h.stones.set(5, s);
  assert.equal(h.pop(4, 1500), null);
  assert.equal(h.pop('5', 1500), null);
  assert.equal(h.pop(5, 2700), null, 'down already');
  assert.equal(h.pop(5, 2550, 200), s, 'on the shooter\'s page it was still in the air');
  assert.equal(h.pop(5, 1500), null, 'gone');
});

test('a wave has as many zombies as before, its throwers in walkers\' places, the same ones in both rooms of a duel', () => {
  const play = (seed) => {
    const h = new Horde(OPEN, OPEN.spawnSpots(), { home: { x: 0, z: 0 }, rand: dice(seed), mix: (w) => dice(500 + w) });
    h.selectWave(0, 6, 2);
    const kinds = [];
    let most = 0;
    for (let now = 0; h.left && now < 400000; now += 50) {
      for (const e of h.tick(now, 0.05, [player(0, 0, 'a'), player(1, 1, 'b')])) if (e.type === 'spawn') { const z = h.zombies.get(e.id); kinds.push(z.hurler ? 'throws' : z.kind); if (z.hurler) assert.equal(z.kind, HURLER); }
      most = Math.max(most, [...h.zombies.values()].filter((z) => z.hurler && z.act !== 'down').length);
      // The oldest ones beaten, a second after they came out.
      if (now % 1000 === 0) for (const z of h.zombies.values()) if (z.act !== 'down' && h.zombies.size > 3) { h.hit(z.id, 1e9, 'a', now); break; }
    }
    return { kinds, most };
  };
  const [blue, red] = [play(1), play(2)];
  assert.equal(blue.kinds.length, waveSize(6, 2));
  assert.equal(blue.kinds.filter((k) => k === 'throws').length, throwersOf(6, waveSize(6, 2), 'plain', 2));
  assert.deepEqual(blue.kinds, red.kinds);
  assert.ok(blue.most <= throwersUp(2) && red.most <= throwersUp(2));
  assert.notEqual(blue.kinds[0], 'throws');
});

test('in one message: 1 for one with stones, 2 while its arm is back; the others\' messages stay as they were', () => {
  const z = { id: 4, x: 1, y: 0, z: 2, yaw: 0, act: 'walk', kind: 0, hp: 50 };
  assert.equal(zombieEntry(z).length, 7);
  assert.equal(readZombie(zombieEntry(z)).stones, 0);
  assert.equal(readZombie(zombieEntry({ ...z, kind: HURLER, hurler: true, aim: null })).stones, 1);
  assert.equal(readZombie(zombieEntry({ ...z, kind: HURLER, act: 'attack', hurler: true, aim: { name: 'p' } })).stones, 2);
  for (const bad of [3, -1, '2', null, NaN, {}]) assert.equal(readZombie([4, 1, 2, 0, 8, 50, 0, bad]).stones, 0);
  assert.ok(BIG !== HURLER);
});
