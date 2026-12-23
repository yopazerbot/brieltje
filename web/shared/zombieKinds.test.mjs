// Waves with a character of their own (shared/zombies.mjs waveKind), a stagger that steady fire can't hold for good, and
// a walker's lunge.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBounds } from './bounds.mjs';
import { BIG, bigOf, Horde, makeNav, RUNNER, waveCount, waveKind, waveSize, ZOMBIE } from './zombies.mjs';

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
const edge = makeBounds([[-60, -60], [60, -60], [60, 60], [-60, 60]]);
const nav = makeNav({ prisms: [], height: () => 0, edge });
const spots = nav.spawnSpots();
const horde = (seed = 1) => new Horde(nav, spots, { home: { x: 0, z: 0 }, rand: dice(seed), mix: (w) => dice(seed * 31 + w) });
const me = { name: 'p', x: 0, y: 0, z: 0, alive: true, fighter: true, safe: false };

/** One zombie of `kind`, `d` m in front of the player, alone in wave `wave`. */
function one(kind, d, wave = 6, more = {}) {
  const h = horde();
  h.selectWave(0, wave, 1);
  h.toSpawn = 0;
  h.bigs = 0;
  h.pulses.length = 0;
  h.cur = null;
  const z = { id: 1, kind, x: d, y: 0, z: 0, node: nav.locate(d, 0, 0, 0.6), yaw: -Math.PI / 2, speed: 0, top: kind === BIG ? 0.8 : 1.4, hp: 1e6, max: 1e6, damage: 10, act: 'walk', actAt: 0, until: 0, struck: false, next: 0, downAt: 0, target: null, ...more };
  h.zombies.set(1, z);
  return { h, z };
}

test('the kinds go by the wave\'s number alone: every fifth the big ones, the rush and the fog between', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(waveKind),
    ['plain', 'plain', 'plain', 'plain', 'big', 'plain', 'rush', 'plain', 'fog', 'big', 'plain', 'rush', 'plain', 'fog', 'big']);
  for (const n of [0, -3, NaN, undefined]) assert.equal(waveKind(n), 'plain');
  for (let n = 1; n <= ZOMBIE.lateBigFrom; n++) assert.equal(waveKind(n) === 'big', bigOf(n) > 0, `wave ${n}: the big ones only in theirs (later on others bring one too)`);
});

test('a rush: runners only, fewer than a plain wave, and a quiet after every group', () => {
  const h = horde();
  const ev = h.selectWave(0, 12, 4);
  assert.equal(ev.find((e) => e.type === 'wave').sort, 'rush');
  assert.ok(h.toSpawn < waveSize(12, 4) && h.toSpawn === waveCount(12, 4));
  assert.equal(h.runners, h.toSpawn);
  assert.ok(h.pulses.slice(0, -1).every((p) => p.rest), 'a rest after each');
  for (let now = 0; now < 20_000; now += 50) h.tick(now, 0.05, [me]);
  assert.ok(h.zombies.size > 2);
  for (const z of h.zombies.values()) assert.equal(z.kind, RUNNER);
});

test('the fog: they come out nearer in the open, beyond what the fog leaves in sight', () => {
  const near = (wave) => {
    const h = horde(3);
    h.selectWave(0, wave, 1);
    let least = Infinity;
    for (let now = 0; now < 9_000; now += 50) {
      for (const e of h.tick(now, 0.05, [me])) if (e.type === 'spawn') least = Math.min(least, Math.hypot(h.zombies.get(e.id).x, h.zombies.get(e.id).z));
    }
    return least;
  };
  const fog = near(9);
  assert.ok(fog >= ZOMBIE.fogSight - 0.5 && fog < ZOMBIE.sightCut - 5, `${fog} m`);
});

test('the same seed gives the same rush and fog (the duel\'s two rooms)', () => {
  for (const wave of [7, 9]) {
    const plan = () => {
      const h = horde(8);
      h.selectWave(0, wave, 2);
      return JSON.stringify([h.toSpawn, h.runners, h.pulses]);
    };
    assert.equal(plan(), plan());
  }
});

test('steady light fire slows a zombie but no longer holds it on the spot; a heavy hit always staggers', () => {
  const walk = (amount, every) => {
    const { h, z } = one(0, 20);
    for (let now = 0; now < 6000; now += 50) {
      if (every && now % every === 0) h.hit(1, amount, 'p', now);
      h.tick(now, 0.05, [me]);
    }
    return 20 - z.x;
  };
  const free = walk(0, 0);
  const light = walk(20, 100);
  assert.ok(light > free * 0.4, `it comes on through the fire: ${light.toFixed(1)} of ${free.toFixed(1)} m`);
  assert.ok(light < free * 0.85, 'yet slower');
  assert.ok(walk(ZOMBIE.heavy, 300) < free * 0.2, 'heavy hits hold it');
});

test('the big one: only a heavy hit staggers it, and not again at once', () => {
  const { h, z } = one(BIG, 20);
  h.hit(1, ZOMBIE.heavy - 1, 'p', 1000);
  assert.equal(z.act, 'walk');
  h.hit(1, ZOMBIE.heavy, 'p', 1000);
  assert.equal(z.act, 'hurt');
  Object.assign(z, { act: 'walk' });
  h.hit(1, 500, 'p', 1000 + ZOMBIE.hurtMs + ZOMBIE.bigSteady - 10);
  assert.equal(z.act, 'walk', 'still steady');
  h.hit(1, 500, 'p', 1000 + ZOMBIE.hurtMs + ZOMBIE.bigSteady);
  assert.equal(z.act, 'hurt');
});

test('a walker\'s lunge: a check, then quick steps, never faster than a player walks away, and a hit breaks it off', () => {
  const run = (hitAt) => {
    const { h, z } = one(0, 3.9, 6, { lunger: true });
    let top = 0;
    let slow = Infinity;
    for (let now = 0; now < 1300; now += 50) {
      if (now === hitAt) h.hit(1, 5, 'p', now);
      h.tick(now, 0.05, [{ ...me, x: -6 + 6 }]);
      if (now > 50 && now < ZOMBIE.lungeWind) slow = Math.min(slow, z.speed);
      if (z.act === 'walk') top = Math.max(top, z.speed);
    }
    return { top, slow };
  };
  const { top, slow } = run(-1);
  assert.ok(slow < 0.6, `it checks itself first: ${slow}`);
  assert.ok(top > 2.4 && top <= ZOMBIE.lungeSpeed + 0.05, `then ${top} m/s`);
  assert.ok(run(300).top < 1.6, 'hit in time: no lunge');
  assert.ok(ZOMBIE.lungeSpeed < ZOMBIE.runSpeed + 0.5, 'a sprint outruns it');
});
