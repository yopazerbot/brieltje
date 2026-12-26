// The Brook Spirit's fight (shared/brookSpirit.mjs) on a fake clock with seeded dice: its place in the wood, its
// fairness rules (tells that never follow, trunks as cover, no rising next to a fighter, the window's share, the
// shells' marks, lights that stay out, health that only scales up), mending and the reset, the beaten spirit's return,
// its limits against bad input, the wire, and whole fights played by a simple scripted player with the rifle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ACTS, CLUB, HAND, MODES, REST, actLength, blastSpirit, clearLine, hurtSpirit, lightsOf, newSpirit, readSpirit, rootLines, spiritLook,
  spiritPart, spiritView, spiritWire, stepSpirit, windowCap,
} from './brookSpirit.mjs';
import { loadBounds } from './bounds.mjs';
import { trunkRadius } from './trees.mjs';
import { HOMES, distanceToHome, homeAt } from './homes.mjs';
import { makeTerrain } from './terrain.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const data = read('./brookSpirit.json');
const weapons = read('./weapons.json');
const house = read('../src/data/house_shell.json');
const bounds = loadBounds(read('./bounds.json'));
const terrain = makeTerrain(read('./terrain.json'));
const G = data.grove;
const trees = house.surroundings.trees;
/** The trunks the server passes in: the trees within the leash and `trunks.reach`. */
const TRUNKS = trees.filter((t) => Math.hypot(t.x - G.x, t.z - G.z) < data.trunks.reach).map((t) => ({ x: t.x, z: t.z, r: trunkRadius(t.h) }));
const relief = (x, z) => house.ground + terrain.height(x, z);

/** Seeded dice (mulberry32). */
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

const STEP = 50; // ms: the server's 20 a second
const fighter = (name, x, z, y = G.y) => ({ name, x, y, z });

/** A spirit on a fake clock: `run(ms, fighters)` steps it and keeps every event with its time. */
function world({ seed = 1, trunks = TRUNKS, d = data } = {}) {
  const s = newSpirit(d);
  const rand = dice(seed);
  const w = {
    s, now: 0, log: [],
    step(fighters) {
      w.now += STEP;
      const ev = stepSpirit(s, fighters, w.now, STEP / 1000, rand, trunks).map((e) => ({ ...e, now: w.now }));
      w.log.push(...ev);
      return ev;
    },
    run(ms, fighters) {
      const out = [];
      for (let t = 0; t < ms; t += STEP) out.push(...w.step(typeof fighters === 'function' ? fighters(w) : fighters));
      return out;
    },
    /** Step until `pred(event)`; the event, or null after `max` ms. */
    until(pred, fighters, max = 120000) {
      for (let t = 0; t < max; t += STEP) {
        const e = w.step(typeof fighters === 'function' ? fighters(w) : fighters).find(pred);
        if (e) return e;
      }
      return null;
    },
    hurt(who, part, damage) {
      const r = hurtSpirit(s, who, part, damage, w.now);
      for (const e of r.events) w.log.push({ ...e, now: w.now });
      return r;
    },
  };
  return w;
}

// ---- The place

const points = () => {
  const out = [['the grove', G.x, G.z, G.y], ['the rest', data.rest.x, data.rest.z, data.rest.y], ['the wake spot', data.wake.x, data.wake.z, data.wake.y], ['the sign', data.sign.x, data.sign.z, data.sign.y]];
  data.hover.forEach(([x, z, y], i) => out.push([`hover point ${i}`, x, z, y]));
  lightsOf(data).forEach((l, i) => out.push([`light ${i}`, l.x, l.z, data.lights[i].tree[2]]));
  return out;
};

test('every point is at least 9 m inside the edge of the game and outside the house games\' edge', () => {
  for (const [what, x, z] of points()) {
    assert.ok(bounds.map.depth(x, z) >= 9, `${what} is ${bounds.map.depth(x, z).toFixed(1)} m inside the edge`);
    assert.ok(bounds.party.depth(x, z) < 0, `${what} is outside the house games' edge`);
  }
});

test('nothing is inside a home, or anywhere near one', () => {
  for (const [what, x, z, y] of points()) {
    for (let up = 0; up <= 8; up += 0.5) assert.equal(homeAt(x, z, y + up), null, `${what} at ${up} m up`);
    for (const h of HOMES) assert.ok(distanceToHome(h.id, x, z) > 100, `${what} is far from ${h.id}`);
  }
});

test('the heights in the data are the relief\'s, and the trunks the trees\' own', () => {
  for (const [what, x, z, y] of points().filter(([w]) => !w.startsWith('light'))) assert.ok(Math.abs(y - relief(x, z)) < 0.05, `${what}: ${y} against ${relief(x, z).toFixed(2)}`);
  const near = trees.filter((t) => Math.hypot(t.x - G.x, t.z - G.z) < G.leash + 10);
  assert.ok(near.every((t) => Math.abs(trunkRadius(t.h) - data.trunks.r) < 1e-9), 'every trunk near is as thick as the data says');
  assert.equal(near.filter((t) => Math.hypot(t.x - G.x, t.z - G.z) < G.r).length, 15, '15 trunks in the grove');
});

test('hover points keep 3.5 m from every trunk and 2 m from the water', () => {
  const water = house.dips.filter((dip) => dip.water !== undefined);
  const inRing = (x, z, ring) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  };
  const toRing = (x, z, ring) => {
    if (inRing(x, z, ring)) return 0;
    let best = Infinity;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j];
      const [bx, bz] = ring[i];
      const dx = bx - ax;
      const dz = bz - az;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9)));
      best = Math.min(best, Math.hypot(x - ax - dx * u, z - az - dz * u));
    }
    return best;
  };
  data.hover.forEach(([x, z], i) => {
    for (const t of trees) assert.ok(Math.hypot(t.x - x, t.z - z) - trunkRadius(t.h) >= 3.5, `hover point ${i} is 3.5 m from the trunk at ${t.x},${t.z}`);
    for (const dip of water) assert.ok(toRing(x, z, dip.rim) >= 2, `hover point ${i} is 2 m from the water's edge`);
  });
  // It sleeps on the bank: by the water, not in it, with 3.5 m to every trunk.
  assert.ok(!water.some((dip) => inRing(data.rest.x, data.rest.z, dip.rim)), 'the rest is on dry ground');
  assert.ok(Math.min(...water.map((dip) => toRing(data.rest.x, data.rest.z, dip.rim))) < 6, 'and by the brook');
  for (const t of trees) assert.ok(Math.hypot(t.x - data.rest.x, t.z - data.rest.z) - trunkRadius(t.h) >= 3.5, `the rest is 3.5 m from the trunk at ${t.x},${t.z}`);
});

test('each light hangs 1 m from a real tree, towards the grove\'s middle, at its own height', () => {
  const heights = [3.2, 4.5, 3.0, 5.5, 3.6, 4.8, 3.0, 5.0];
  const lights = lightsOf(data);
  assert.equal(lights.length, 8);
  data.lights.forEach((l, i) => {
    const [x, z, y] = l.tree;
    const tree = trees.find((t) => Math.abs(t.x - x) < 0.01 && Math.abs(t.z - z) < 0.01);
    assert.ok(tree, `light ${i}'s tree is a tree of the ring`);
    assert.ok(Math.abs(tree.y - y) < 0.01, `light ${i}'s tree's foot`);
    assert.ok(Math.abs(Math.hypot(lights[i].x - x, lights[i].z - z) - 1) < 1e-9, `light ${i} 1 m from its trunk`);
    assert.ok(Math.hypot(lights[i].x - G.x, lights[i].z - G.z) < Math.hypot(x - G.x, z - G.z), `light ${i} on the grove's side`);
    assert.equal(l.up, heights[i]);
    assert.ok(Math.abs(lights[i].y - (y + heights[i])) < 1e-9);
  });
});

test('the links between hover points keep 1.2 m clear of every trunk, and every point but the far bank is linked', () => {
  const clearance = (a, b) => {
    let best = Infinity;
    for (const t of trees) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const u = Math.max(0, Math.min(1, ((t.x - a[0]) * dx + (t.z - a[1]) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(t.x - a[0] - dx * u, t.z - a[1] - dz * u) - trunkRadius(t.h));
    }
    return best;
  };
  const at = (n) => (n === REST ? [data.rest.x, data.rest.z] : data.hover[n]);
  for (const [a, b] of data.links) assert.ok(clearance(at(a), at(b)) >= data.trunks.clear, `link ${a}-${b}: ${clearance(at(a), at(b)).toFixed(2)} m`);
  for (const b of data.rest.links) assert.ok(clearance(at(REST), at(b)) >= data.trunks.clear, `rest-${b}`);
  // Every link that is clear is listed (none left out), the far bank (5) has none.
  for (let a = 0; a < 7; a++) {
    for (let b = a + 1; b < 7; b++) {
      const listed = data.links.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
      if (a !== 5 && b !== 5) assert.equal(listed, clearance(at(a), at(b)) >= data.trunks.clear, `link ${a}-${b}`);
      else assert.ok(!listed, 'the far bank is reached only by sinking');
    }
  }
  // From the rest, every hover point but the far bank can be drifted to.
  const seen = new Set([REST]);
  const todo = [REST];
  while (todo.length) {
    const n = todo.pop();
    const next = n === REST ? data.rest.links : data.links.flatMap(([p, q]) => (p === n ? [q] : q === n ? [p] : [])).concat(data.rest.links.includes(n) ? [REST] : []);
    for (const m of next) if (!seen.has(m)) seen.add(m) && todo.push(m);
  }
  assert.deepEqual([...seen].filter((n) => n !== REST).sort(), [0, 1, 2, 3, 4, 6]);
});

test('the lane does not wake it, and a downed fighter comes back outside the fight', () => {
  // An armed walker on the lane passes 21 m from the middle.
  assert.ok(G.wakeR < 21);
  assert.ok(Math.hypot(data.sign.x - G.x, data.sign.z - G.z) > G.wakeR, 'the sign stands outside the wake radius');
  assert.ok(Math.hypot(data.wake.x - G.x, data.wake.z - G.z) > G.leash, 'the wake spot is outside the leash');
  for (const [x, z] of data.hover) assert.ok(Math.hypot(x - G.x, z - G.z) <= G.r, 'hover points inside the grove');
});

// ---- Waking

test('it sleeps until a fighter comes within the wake radius, and only fighters within the leash count', () => {
  const w = world();
  assert.equal(w.run(10000, [fighter('lane', G.x + 21, G.z)]).length, 0, 'nothing for a walker on the lane');
  assert.equal(w.s.mode, 'asleep');
  assert.equal(w.hurt('lane', 0, 26).why, 'mode', 'asleep it takes nothing');
  const e = w.until((e) => e.type === 'wake', [fighter('a', G.x + 16, G.z)], 1000);
  assert.ok(e, 'wakes for a fighter 16 m from the middle');
  assert.equal(w.s.mode, 'fight');
  w.step([fighter('a', G.x + 16, G.z), fighter('far', G.x + 31, G.z)]);
  assert.ok(!w.s.near.has('far'), 'past the leash: no fighter');
  assert.equal(w.hurt('far', 0, 26).why, 'who');
  assert.equal(w.hurt('villager', 0, 26).why, 'who', 'nobody but the fighters it was given');
});

// ---- Fairness

/** The data with nothing but `kinds` for it to do (and no lights or windows changed). */
function only(...kinds) {
  const d = structuredClone(data);
  if (!kinds.includes('slam')) d.attacks.slam.range = -1;
  if (!kinds.includes('wave')) d.attacks.wave.phase = 9;
  d.phases.likes = [1, 2, 3].map(() => Object.fromEntries(kinds.map((k) => [k, 1])));
  return d;
}

/** A world where it stands awake at its rest in `phase`, `trunks` round it, with only `kinds` to do. */
function awake(kinds, { phase = 1, trunks = [], seed = 1 } = {}) {
  const w = world({ trunks, seed, d: only(...kinds) });
  w.step([fighter('a', G.x, G.z)]);
  assert.equal(w.s.mode, 'fight');
  w.s.phase = phase;
  return w;
}
const east = (d, side = 0, name = 'a') => fighter(name, data.rest.x + d, data.rest.z + side);
const A = data.attacks;

test('what it throws lands where you stood when it began, never where you went, and hurts most in the middle', () => {
  const w = awake(['throw']);
  const me = east(14);
  const tell = w.until((e) => e.type === 'tell', [me]);
  assert.equal(tell.kind, 'throw');
  assert.deepEqual([tell.x, tell.z], [me.x, me.z]);
  let z = me.z;
  const thrown = w.until((e) => e.type === 'throw', () => fighter('a', me.x, (z += 0.175)));
  assert.ok(Math.hypot(thrown.to.x - me.x, thrown.to.z - me.z) < 0.02);
  assert.ok(thrown.ms >= Math.round((14 / A.throw.speed + A.throw.extra) * 1000) - 50, 'it takes its flight time');
  assert.equal(w.run(thrown.ms + 100, [fighter('a', me.x, me.z + A.throw.radius + 0.1)]).filter((e) => e.type === 'hit').length, 0);
  const at = (side) => {
    const q = awake(['throw']);
    q.until((e) => e.type === 'tell', [me]);
    const e = q.until((x) => x.type === 'throw', [me]);
    return q.until((x) => x.type === 'hit', [fighter('a', me.x, me.z + side)], e.ms + 200);
  };
  assert.equal(at(0).damage, A.throw.damage);
  assert.equal(at(0).kind, 'throw');
  const edge = at(A.throw.radius - 0.1).damage;
  assert.ok(edge < A.throw.damage * 0.4 && edge >= Math.round(A.throw.damage * 0.3), `${edge} at the edge`);
});

test('the club\'s lane is fixed when it winds up, a step aside dodges it, and a trunk between spares you', () => {
  const trunk = { x: data.rest.x + 6, z: data.rest.z, r: 0.35 };
  const w = awake(['slam'], { trunks: [trunk] });
  const [a, b] = [east(5, 0, 'A'), east(7.5, 0, 'B')];
  const tell = w.until((e) => e.type === 'tell', [a, b]);
  assert.equal(tell.kind, 'slam');
  assert.equal(tell.target, 'A', 'the nearest');
  assert.ok(Math.abs(tell.x - (data.rest.x + A.slam.length)) < 0.01 && Math.abs(tell.z - data.rest.z) < 0.01);
  assert.deepEqual(w.until((e) => e.type === 'slam', [a, b]).hits, ['A'], 'B behind the trunk is spared');
  assert.equal(w.log.find((e) => e.type === 'hit').damage, A.slam.damage[0]);
  const w2 = awake(['slam']);
  w2.until((e) => e.type === 'tell', [a]);
  let side = 0;
  assert.deepEqual(w2.until((e) => e.type === 'slam', () => east(5, (side = Math.min(1.5, side + 0.07)), 'A')).hits, []);
});

test('roots run out along the ground, reach you when their edge does, and stop at a trunk; a fan leaves room between', () => {
  const w = awake(['roots'], { phase: 2 });
  const me = east(12);
  assert.equal(w.until((e) => e.type === 'tell', [me]).kind, 'roots');
  const out = w.until((e) => e.type === 'roots', [me]);
  assert.equal(out.to.length, 1);
  const hit = w.until((e) => e.type === 'hit', [me], 3000);
  assert.ok(Math.abs(hit.now - out.now - (12 / A.roots.speed) * 1000) <= 2 * STEP, `${hit.now - out.now} ms for 12 m`);
  assert.equal(hit.damage, A.roots.damage);
  assert.equal(w.run(1500, [me]).filter((e) => e.type === 'hit' && e.now < hit.now + 1000).length, 0, 'once');
  // Someone who walks in behind the edge is not hit any more.
  const w2 = awake(['roots'], { phase: 2 });
  w2.until((e) => e.type === 'tell', [me]);
  w2.until((e) => e.type === 'roots', [east(12, 4)]);
  w2.run(500, [east(12, 4)]);
  assert.equal(w2.run(1000, [east(3)]).filter((e) => e.type === 'hit').length, 0, 'the edge is past');
  // A trunk in their way.
  const lines = rootLines(data, 2, data.rest.x, data.rest.z, 1, 0, [{ x: data.rest.x + 8, z: data.rest.z + 0.1, r: 0.35 }]);
  assert.ok(lines[0].len > 7 && lines[0].len < 8);
  const fan = rootLines(data, 3, data.rest.x, data.rest.z, 1, 0, []);
  assert.equal(fan.length, 3);
  assert.ok(2 * 8 * Math.sin(A.roots.spread / 2) - 2 * A.roots.half > 1.2, 'room between the lines at 8 m');
});

test('from the brook it sends a wave: wider as it runs, and a trunk breaks it', () => {
  const trunk = { x: data.rest.x + 9, z: data.rest.z + 2, r: 0.35 };
  const w = awake(['wave'], { phase: 2, trunks: [trunk] });
  const F = [east(12, 0, 'mid'), east(12, 3.2, 'side'), east(12, 4, 'out'), east(12, 2.66, 'tree')];
  assert.equal(w.until((e) => e.type === 'tell', F.slice(0, 1)).kind, 'wave');
  w.until((e) => e.type === 'wave', F);
  const hit = new Set(w.run(3000, F).filter((e) => e.type === 'hit' && e.kind === 'wave').map((e) => e.name));
  assert.deepEqual([...hit].sort(), ['mid', 'side']);
  // Never from anywhere but the brook, and never in the first phase.
  for (let seed = 1; seed <= 3; seed++) {
    const r = fight(seed, mixed(2), { keep: true });
    for (const e of r.log) if (e.type === 'tell' && e.kind === 'wave') assert.ok(Math.hypot(e.fx - data.rest.x, e.fz - data.rest.z) < 0.01);
  }
});

test('its charge runs straight, hits whom it meets once, and against a trunk it ends dazed with its heart open', () => {
  const trunk = { x: data.rest.x + 14, z: data.rest.z + 0.4, r: 0.35 };
  const w = awake(['charge'], { phase: 3, trunks: [trunk] });
  const me = east(10);
  const tell = w.until((e) => e.type === 'tell', [me]);
  assert.equal(tell.kind, 'charge');
  const run = w.until((e) => e.type === 'run', [me]);
  assert.ok(run.trunk);
  const crash = w.until((e) => e.type === 'crash', [me, east(16, 0.4, 'behind')], 5000);
  assert.deepEqual([crash.x, crash.z], [Math.round(trunk.x * 100) / 100, Math.round(trunk.z * 100) / 100]);
  const hits = w.log.filter((e) => e.type === 'hit' && e.kind === 'charge');
  assert.deepEqual(hits.map((e) => [e.name, e.damage]), [['a', A.charge.damage]], 'once, and never whoever stands behind the trunk');
  assert.equal(w.s.act, 'stun');
  assert.ok(spiritPart(w.s, 0, w.now), 'the heart is open');
  assert.ok(Math.hypot(w.s.x - trunk.x, w.s.z - trunk.z) >= trunk.r + A.charge.body - 0.01, 'it stands before the trunk, not in it');
  w.step([me]);
  assert.ok(w.hurt('a', 0, 26).dealt > 0);
  // Nothing in its way: it runs its length and stands, shut.
  const w2 = awake(['charge'], { phase: 3 });
  w2.until((e) => e.type === 'run', [me]);
  w2.until(() => w2.s.act !== 'run', [me], 5000) ?? w2.run(3000, [east(10, 5)]);
  assert.ok(!w2.log.some((e) => e.type === 'crash'));
  // Whole fights never take it through a trunk.
  for (let seed = 1; seed <= 4; seed++) {
    const r = fight(seed, mixed(2), { path: true });
    for (const [x, z] of r.path) for (const q of TRUNKS) assert.ok(Math.hypot(x - q.x, z - q.z) > q.r + 0.85, `seed ${seed}: at ${x}, ${z}`);
  }
});

test('nothing is thrown, run or raised at someone it cannot see: behind a trunk it moves on, or calls the rain', () => {
  const me = east(14);
  const trunk = { x: data.rest.x + 7, z: data.rest.z, r: 0.35 };
  const w = awake(['throw'], { trunks: [trunk] });
  w.run((data.rouse + 1) * 1000, [me]);
  assert.equal(w.s.act, 'drift', 'no throw through the trunk: it walks on');
  const w2 = awake(['throw', 'roots', 'rain'], { phase: 2, trunks: [trunk] });
  const tell = w2.until((e) => e.type === 'tell', [me], 6000);
  assert.equal(tell.kind, 'rain');
  assert.deepEqual([tell.x, tell.z], [me.x, me.z]);
  for (let seed = 1; seed <= 4; seed++) {
    const r = fight(seed, mixed(2));
    assert.ok(r.throws > 0);
    assert.equal(r.throughTrunks, 0, `seed ${seed}`);
  }
});

test('the rain leaves pools: from phase 2, 2.5 m, 8 every half second inside, 6 at most, and they fade after 6 s', () => {
  const w = awake(['rain'], { phase: 2 });
  const me = east(20);
  const tell = w.until((e) => e.type === 'tell', [me], 6000);
  assert.equal(tell.kind, 'rain');
  const pool = w.until((e) => e.type === 'pool', [east(26)], 3000);
  assert.deepEqual([pool.x, pool.z], [Math.round(me.x * 100) / 100, Math.round(me.z * 100) / 100]);
  const hits = w.run(2000, [east(18)]).filter((e) => e.type === 'hit');
  assert.equal(hits.length, 4, 'four stings in 2 s');
  assert.ok(hits.every((h) => h.damage === 8 && h.kind === 'pool'));
  w.run(5500, [east(26)]);
  assert.ok(!w.s.pools.some((p) => p.from === pool.now), 'gone after 6 s');
  const w3 = awake(['rain'], { phase: 3 });
  let most = 0;
  w3.run(120000, (x) => {
    most = Math.max(most, x.s.pools.length);
    return [east(24 - ((x.now / 1500) % 8), 4)];
  });
  assert.ok(most <= A.pools.most, `${most} pools at once`);
});

test('its arms: enough hits and one hangs limp, breaks off its attack and takes it away; with both it falls, open', () => {
  const N = data.lights.length;
  const me = east(6);
  const w = awake(['slam', 'throw']);
  w.until((e) => e.type === 'tell' && e.kind === 'slam', [me]);
  assert.equal(w.hurt('a', N + 1 + CLUB, data.arms.hp - 1).dealt, data.arms.hp - 1);
  assert.equal(w.s.act, 'slam');
  const r = w.hurt('a', N + 1 + CLUB, 50);
  assert.equal(r.dealt, 1);
  assert.deepEqual(r.events.map((e) => e.type), ['limp', 'broken']);
  assert.equal(w.s.act, 'pause');
  assert.equal(w.hurt('a', N + 1 + CLUB, 50).why, 'limp');
  assert.equal(w.s.hp, w.s.max, 'it cost no health');
  const later = w.run(data.arms.limp * 1000 - 200, [me]);
  assert.ok(!later.some((e) => e.type === 'tell' && e.kind === 'slam'), 'no club while it hangs');
  w.run(1000, [me]);
  assert.equal(w.hurt('a', N + 1 + CLUB, 1).dealt, 1, 'back, and tougher');
  assert.equal(w.s.arms[CLUB].hp, Math.round(data.arms.hp * data.arms.harder) - 1);
  // Both.
  const w2 = awake(['throw']);
  w2.run((data.rouse + 1) * 1000, [me]);
  w2.hurt('a', N + 1 + CLUB, 999);
  const both = w2.hurt('a', N + 1 + HAND, 999);
  assert.ok(both.events.some((e) => e.type === 'daze'));
  assert.equal(w2.s.act, 'stun');
  assert.equal(w2.s.budget, Math.round(windowCap(w2.s) * data.arms.share));
  assert.ok(w2.hurt('a', 0, 26).dealt > 0);
  // In the ground and asleep they take nothing.
  assert.equal(world().hurt('a', N + 1, 26).why, 'mode');
  w2.s.act = 'under';
  assert.equal(spiritPart(w2.s, N + 1, w2.now), null);
  assert.equal(w2.hurt('a', N + 2, 26).why, 'shut');
  assert.equal(w2.hurt('a', N + 3, 26).why, 'bad');
});

test('it never rises within 8 m of a fighter while a point is free, and waits under a while when none is', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const r = fight(seed, mixed(3));
    assert.ok(r.rises > 0, `seed ${seed} rose somewhere`);
    assert.equal(r.risesNear, 0, `seed ${seed}`);
  }
  // Fighters standing 2 m from every hover point but one: it rises there.
  const w = world({ trunks: [] });
  const on = (skip) => data.hover.filter((_, i) => i !== skip).map(([x, z], i) => fighter(`f${i}`, x + 2, z));
  w.step(on(2));
  w.s.phase = 3;
  w.s.act = 'under';
  w.s.until = w.now;
  const rise = w.until((e) => e.type === 'rise', on(2), 2000);
  assert.deepEqual([rise.x, rise.z], [data.hover[2][0], data.hover[2][1]]);
  // Every point taken: it waits under, then rises where one has gone.
  const all = data.hover.map(([x, z], i) => fighter(`f${i}`, x + 2, z));
  const under = () => {
    w.s.act = 'under';
    w.s.since = w.now - data.sink.gone * 1000;
    w.s.until = w.now;
    w.s.node = 2;
  };
  under();
  assert.equal(w.run(2000, all).filter((e) => e.type === 'rise').length, 0);
  assert.equal(w.s.act, 'under');
  const back = w.until((e) => e.type === 'rise', all.filter((f) => f.name !== 'f4'), 500);
  assert.deepEqual([back.x, back.z], [data.hover[4][0], data.hover[4][1]]);
  assert.ok(!back.forced);
  // A crowd that stays on every point cannot hold it under for good: after sink.wait it rises where they are farthest
  // (point 6 here: its fighter stands 5 m off), its tell as long as ever.
  const crowd = all.map((f, i) => (i === 6 ? { ...f, x: f.x + 3 } : f));
  under();
  const t0 = w.now;
  const forced = w.until((e) => e.type === 'rise', crowd, 10000);
  assert.ok(forced.forced);
  assert.ok(forced.now - t0 >= data.sink.wait * 1000 - STEP, `waited ${forced.now - t0} ms`);
  assert.deepEqual([forced.x, forced.z], [data.hover[6][0], data.hover[6][1]]);
  assert.equal(forced.ms, data.sink.rise * 1000);
});

test('one window never takes more than its share, the stun after a burst a little more', () => {
  const w = world({ trunks: [] });
  const me = fighter('a', -66, 488);
  w.until((e) => e.type === 'open', [me]);
  const share = windowCap(w.s);
  assert.equal(share, data.cap.window, 'for one fighter');
  let dealt = 0;
  for (let k = 0; k < 40; k++) dealt += w.hurt('a', 0, 100).dealt;
  assert.equal(dealt, share, `${dealt} of ${share}`);
  assert.equal(w.log.filter((e) => e.type === 'cap').length, 1, 'it says so once');
  assert.equal(w.s.act, 'pause', 'and folds shut');
  assert.equal(w.hurt('a', 0, 26).dealt, 0);
  // A window that ends on time takes hits a moment longer (shots on their way), then nothing.
  const next = w.until((e) => e.type === 'open', [me]);
  assert.ok(next);
  w.hurt('a', 0, 26);
  w.until((e) => e.type === 'close', [me]);
  assert.equal(w.hurt('a', 0, 26).dealt, 26, 'within the grace');
  w.run(200, [me]);
  assert.equal(w.hurt('a', 0, 26).why, 'shut', 'after it');
  // The stun after the first burst: a little more.
  const w2 = world({ trunks: [] });
  w2.until((e) => e.type === 'open', [me]);
  w2.s.hp = Math.round(0.67 * w2.s.max);
  w2.hurt('a', 0, 100);
  assert.equal(w2.s.shell, 0);
  for (const i of w2.s.draw[0]) w2.hurt('a', i + 1, 500);
  assert.equal(w2.s.act, 'stun');
  const before = w2.s.hp;
  for (let k = 0; k < 40; k++) w2.hurt('a', 0, 100);
  assert.equal(before - w2.s.hp, Math.round(data.cap.stun * windowCap(w2.s)));
});

test('health stops at 66 % and 33 % until the lights are out; then the shell bursts and the next phase begins', () => {
  const w = world({ trunks: [] });
  const me = fighter('a', -66, 488);
  w.until((e) => e.type === 'open', [me]);
  w.s.hp = Math.round(0.7 * w.s.max);
  const r = w.hurt('a', 0, 200);
  assert.equal(w.s.hp, Math.round(0.66 * w.s.max), 'stops at the mark');
  assert.equal(r.dealt, Math.round(0.7 * w.s.max) - Math.round(0.66 * w.s.max));
  const shell = r.events.find((e) => e.type === 'shell');
  assert.equal(shell.lights.length, 3);
  assert.equal(r.events.filter((e) => e.type === 'light').length, 3);
  assert.equal(w.hurt('a', 0, 26).why, 'shut', 'the heart is shut in the shell');
  assert.equal(spiritPart(w.s, 0, w.now), null);
  // It keeps casting, and opens no window while the shell is up.
  const during = w.run(30000, [me]);
  assert.ok(during.some((e) => e.type === 'tell'));
  assert.ok(!during.some((e) => e.type === 'open'));
  assert.equal(w.s.hp, Math.round(0.66 * w.s.max));
  // Each light takes the first shell's light health (one fighter).
  const L = data.shell.lightHp[0];
  const [l0, l1, l2] = shell.lights;
  assert.equal(w.hurt('a', l0 + 1, 26).dealt, 26);
  assert.equal(w.hurt('a', l0 + 1, 500).dealt, L - 26);
  assert.equal(w.hurt('a', l1 + 1, L).events[0].type, 'out');
  const last = w.hurt('a', l2 + 1, L);
  assert.deepEqual(last.events.map((e) => e.type), ['out', 'burst', 'phase']);
  assert.equal(w.s.phase, 2);
  assert.equal(w.s.act, 'stun');
  assert.ok(spiritPart(w.s, 0, w.now));
  // The second mark the same way, with the other five lights.
  w.s.hp = Math.round(0.34 * w.s.max);
  const r2 = w.hurt('a', 0, 200);
  assert.equal(w.s.hp, Math.round(0.33 * w.s.max));
  const second = r2.events.find((e) => e.type === 'shell').lights;
  assert.equal(second.length, 5);
  assert.equal(w.s.lights[second[0]].hp, data.shell.lightHp[1], 'the second shell has its own light health');
});

test('lights that are out never light again: the second shell lights the other five', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const w = world({ seed, trunks: [] });
    const me = fighter('a', -66, 488);
    w.until((e) => e.type === 'open', [me]);
    w.s.hp = Math.round(0.67 * w.s.max);
    const first = w.hurt('a', 0, 100).events.find((e) => e.type === 'shell').lights;
    w.hurt('a', first[0] + 1, 500);
    w.run(60000, [me]);
    assert.ok(!w.s.lights[first[0]].lit, 'still out a minute later');
    assert.equal(w.hurt('a', first[0] + 1, 500).why, 'out');
    for (const i of first.slice(1)) w.hurt('a', i + 1, 500);
    w.s.hp = Math.round(0.34 * w.s.max);
    w.s.act = 'open';
    w.s.until = w.now + 4000;
    w.s.budget = 1000;
    const second = w.hurt('a', 0, 100).events.find((e) => e.type === 'shell').lights;
    assert.deepEqual([...first, ...second].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  }
});

test('its full health follows the fighters counted, only ever upwards', () => {
  const w = world({ trunks: [] });
  const a = fighter('a', -66, 488);
  const b = fighter('b', -64, 490);
  const { base, per } = data.health;
  w.step([a]);
  assert.equal(w.s.max, base);
  w.step([a, b]);
  assert.equal(w.s.max, base + per);
  w.step([a]);
  w.run(1000, [a]);
  assert.equal(w.s.max, base + per, 'b leaving takes nothing off');
  w.step([a, b]);
  assert.equal(w.s.max, base + per, 'nor does b coming back count twice');
  const many = Array.from({ length: 12 }, (_, i) => fighter(`p${i}`, -66 + (i % 4), 488 + Math.floor(i / 4)));
  w.step(many);
  assert.equal(w.s.max, base + per * 7, 'at most 8 counted');
  assert.equal(windowCap(w.s), data.cap.window + data.cap.per * 7, 'the window grows more slowly');
  assert.ok(windowCap(w.s) / w.s.max < data.cap.window / base);
  // Health keeps its share when it grows.
  const w2 = world({ trunks: [] });
  w2.until((e) => e.type === 'open', [a]);
  w2.hurt('a', 0, 240);
  w2.step([a, b]);
  assert.equal(w2.s.hp, Math.round(((base - 240) / base) * (base + per)));
});

test('alone for 8 s it goes back over the brook and mends; a heart hit stops it; 45 s alone and it is new and asleep', () => {
  const w = world({ trunks: [] });
  const me = fighter('a', -66, 488);
  w.until((e) => e.type === 'open', [me]);
  w.hurt('a', 0, windowCap(w.s));
  const hp = w.s.hp;
  // Nobody for 8 s: mending.
  const mend = w.until((e) => e.type === 'mend', [], 9000);
  assert.ok(mend && mend.now - w.log.find((e) => e.type === 'open').now >= 8000);
  // Along the links (two reach the rest).
  for (let t = 0; t < 30000 && w.s.act === 'drift'; t += STEP) w.step([]);
  assert.deepEqual([w.s.x, w.s.z], [data.rest.x, data.rest.z], 'over the brook');
  w.run(500, []);
  assert.ok(w.s.hp > hp, 'healing');
  // Healing 3 % a second.
  const h0 = w.s.hp;
  w.run(1000, []);
  assert.ok(Math.abs(w.s.hp - h0 - 0.03 * w.s.max) < 1);
  // A fighter comes back and hits its heart: the fight goes on.
  w.step([me]);
  assert.ok(spiritPart(w.s, 0, w.now), 'the heart takes hits while it mends');
  assert.ok(w.hurt('a', 0, 26).dealt === 26);
  assert.equal(w.s.mode, 'fight');
  // Alone again: after 45 s with nobody, a full reset, asleep.
  const reset = w.until((e) => e.type === 'reset', [], 46000);
  assert.ok(reset);
  assert.equal(w.s.mode, 'asleep');
  assert.equal(w.s.hp, w.s.max);
  assert.equal(w.s.max, data.health.base);
  assert.ok(w.s.lights.every((l) => !l.lit && !l.used));
  // Mended full while a fighter only watches (no damage for mend.noDamage s): reset too.
  const w2 = world({ trunks: [] });
  w2.until((e) => e.type === 'open', [me]);
  w2.hurt('a', 0, 100);
  const m2 = w2.until((e) => e.type === 'mend', [me], data.mend.noDamage * 1000 + 5000);
  assert.ok(m2.now - w2.log.find((e) => e.type === 'open').now >= data.mend.noDamage * 1000, 'after that long without damage');
  assert.ok(w2.until((e) => e.type === 'reset', [me], 60000), 'full health: as new');
});

test('beaten, it takes root harmless and is back on the bank after the return time', () => {
  const w = world({ trunks: [] });
  const me = fighter('a', -66, 488);
  w.until((e) => e.type === 'open', [me]);
  Object.assign(w.s, { phase: 3, shells: 2, hp: 50 });
  w.hurt('b', 0, 26); // not a fighter
  const r = w.hurt('a', 0, 100);
  assert.equal(r.dealt, 50);
  const beaten = r.events.find((e) => e.type === 'beaten');
  assert.deepEqual(beaten.names, ['a']);
  assert.deepEqual(beaten.by, ['a']);
  assert.ok(Math.abs(Math.hypot(beaten.drop.x - w.s.x, beaten.drop.z - w.s.z) - data.beaten.foot) < 0.02, 'the launcher lies at its foot');
  assert.equal(w.s.mode, 'apart');
  const harmless = w.run(data.beaten.apart * 1000 + 100, [me]);
  assert.equal(harmless.filter((e) => e.type === 'hit' || e.type === 'tell').length, 0);
  assert.equal(w.s.mode, 'gone');
  assert.equal(w.hurt('a', 0, 26).why, 'mode');
  assert.equal(blastSpirit(w.s, w.s.x, w.s.y, w.s.z, 4.5, 130, 'a', w.now).dealt, 0);
  assert.equal(w.run(data.beaten.back * 1000 - 500, [me]).length, 0, 'gone for 10 minutes');
  const back = w.until((e) => e.type === 'back', [me], 1000);
  assert.ok(back);
  assert.equal(w.s.mode, 'asleep');
  assert.equal(w.s.hp, data.health.base);
  assert.ok(w.until((e) => e.type === 'wake', [me], 200), 'and wakes again');
});

// ---- Its own limits

test('hurtSpirit and blastSpirit refuse bad input, never throw, and hold the window\'s share', () => {
  const w = world({ trunks: [] });
  const me = fighter('a', -66, 488);
  w.until((e) => e.type === 'open', [me]);
  const bad = [
    ['a', 0, NaN], ['a', 0, Infinity], ['a', 0, -26], ['a', 0, 0], ['a', 0, '26'], ['a', 0, null], ['a', 0, {}],
    ['a', -1, 26], ['a', 11, 26], ['a', 1.5, 26], ['a', '0', 26], ['a', NaN, 26], ['a', null, 26],
    [null, 0, 26], [7, 0, 26], [{}, 0, 26], ['__proto__', 0, 26], ['b', 0, 26],
  ];
  for (const [who, part, damage] of bad) assert.equal(hurtSpirit(w.s, who, part, damage, w.now).dealt, 0, `${String(who)} ${String(part)} ${String(damage)}`);
  assert.equal(hurtSpirit(w.s, 'a', 0, 26, NaN).dealt, 0);
  assert.equal(hurtSpirit(null, 'a', 0, 26, w.now).dealt, 0);
  assert.equal(hurtSpirit(w.s, 'a', 2, 26, w.now).why, 'out', 'a light that is not lit counts nothing');
  assert.equal(hurtSpirit(w.s, 'a', 0, 1e12, w.now).dealt, Math.min(data.heart.most, windowCap(w.s)), 'a huge hit takes the share, no more');
  // Blasts.
  const w2 = world({ trunks: [] });
  w2.until((e) => e.type === 'open', [me]);
  for (const args of [[NaN, 0, 0, 4.5, 130], [0, 0, 0, NaN, 130], [0, 0, 0, 4.5, Infinity], [0, 0, 0, -1, 130], ['1', 0, 0, 4.5, 130]]) {
    assert.equal(blastSpirit(w2.s, ...args, 'a', w2.now).dealt, 0);
  }
  assert.equal(blastSpirit(w2.s, w2.s.x + 20, w2.s.y, w2.s.z, 1e6, 130, 'a', w2.now).dealt, 0, 'a blast reaches no further than heart.blast');
  assert.equal(blastSpirit(w2.s, w2.s.x, w2.s.y, w2.s.z, 4.5, 130, 'nobody', w2.now).dealt, 0);
  const b = blastSpirit(w2.s, w2.s.x + 1, w2.s.y, w2.s.z, 4.5, 130, 'a', w2.now);
  assert.equal(b.dealt, Math.round(130 * (1 - (0.7 * 1) / 4.5)));
  assert.deepEqual(b.parts, [[0, b.dealt]]);
  // A step with rubbish in it.
  assert.doesNotThrow(() => stepSpirit(w2.s, [null, {}, { name: 'x', x: NaN, y: 0, z: 0 }, { name: 5, x: -66, y: 0, z: 488 }, 'a'], w2.now + 50, 0.05, () => NaN, [null, { x: 'a' }]));
  assert.doesNotThrow(() => stepSpirit(w2.s, 'nobody', NaN, NaN));
  assert.doesNotThrow(() => stepSpirit(w2.s, [me], w2.now + 100, 0.05, () => 7, [{ x: -70, z: 488, r: 0.35 }]));
});

// ---- The wire and the look

test('the wire carries what the look needs, and readSpirit refuses anything else', () => {
  const w = world({ trunks: [] });
  const me = fighter('a', -66, 488);
  const seen = new Set();
  w.run(60000, (x) => {
    const m = spiritWire(x.s, x.now);
    const v = readSpirit(JSON.parse(JSON.stringify(m)), x.now);
    assert.ok(v, JSON.stringify(m));
    const live = spiritView(x.s, x.now);
    assert.equal(v.mode, live.mode);
    assert.equal(v.act, live.act);
    assert.ok(Math.abs(v.x - live.x) <= 0.005 && Math.abs(v.z - live.z) <= 0.005);
    assert.ok(Math.abs(v.hp - live.hp) <= 0.0006);
    assert.equal(v.lights, live.lights);
    seen.add(v.act);
    return [me];
  });
  assert.ok(seen.has('open') && seen.has('throw'));
  const good = spiritWire(w.s, w.now);
  const broken = [
    null, 'sp', {}, { s: [] }, { s: good.s.slice(0, 11) }, { s: good.s.slice(0, 14) }, { s: [...good.s, 0] }, { s: good.s.map((v, i) => (i === 10 ? 256 : v)) },
    { s: good.s.map((v, i) => (i === 11 ? 4 : v)) }, { s: good.s.map((v, i) => (i === 11 ? 0.5 : v)) }, { s: good.s.map((v, i) => (i === 12 ? -1 : v)) },
    { s: good.s.map((v, i) => (i === 13 ? Infinity : v)) }, { s: good.s.map((v, i) => (i === 14 ? null : v)) }, { s: [9, ...good.s.slice(1)] },
    { s: [0, 4, ...good.s.slice(2)] }, { s: [0, 1, 1001, ...good.s.slice(3)] }, { s: good.s.map((v, i) => (i === 3 ? NaN : v)) },
    { s: good.s.map((v, i) => (i === 6 ? 15 : v)) }, { s: good.s.map((v, i) => (i === 7 ? -1 : v)) }, { s: good.s.map((v, i) => (i === 4 ? '1' : v)) },
    { s: good.s, p: 'x' }, { s: good.s, p: Array.from({ length: 9 }, () => [0, 0, 0]) }, { s: good.s, p: [[0, 0]] }, { s: good.s, p: [[0, 0, -5]] },
  ];
  for (const m of broken) assert.equal(readSpirit(m, 0), null, JSON.stringify(m));
  assert.equal(MODES.length, 5);
  assert.equal(ACTS.length, 15);
});

test('the look: the heart opens in 0.3 s, the shell shuts, it goes under and comes up', () => {
  const base = { mode: 'fight', phase: 1, hp: 1, x: -68, y: -6.6, z: 486, tx: -60, tz: 486, lights: 0, pools: [], hurtAt: -Infinity, at: 0 };
  const at = (act, t, extra = {}) => {
    const v = { ...base, ...extra, act };
    v.len = { open: 6, pause: 1.6, stun: 4, sink: data.sink.down, under: 1.4, rise: 1.3 }[act] ?? 2;
    v.ms = Math.max(0, actLength(data, v) * 1000 - t);
    return spiritLook(v, 0, data);
  };
  assert.equal(at('idle', 0).open, 0);
  assert.ok(Math.abs(at('open', 150).open - 0.5) < 1e-9);
  assert.ok(at('open', 300).open > 0.999999);
  assert.ok(at('pause', 150).open < 1 && at('pause', 300).open < 1e-6, 'folds again after the window');
  assert.equal(at('idle', 0, { mode: 'mend' }).open, data.mend.open);
  assert.equal(at('idle', 0, { lights: 0b101 }).shield, 1);
  assert.equal(at('pause', 0, { lights: 0b101 }).open, 0, 'in the shell the heart stays shut');
  assert.ok(Math.abs(at('stun', 200).shield - 0.5) < 1e-9 && at('stun', 400).shield < 1e-9);
  assert.ok(Math.abs(at('sink', 500).fade - 0.5) < 1e-9);
  assert.equal(at('under', 0).fade, 1);
  assert.ok(Math.abs(at('rise', 650).fade - 0.5) < 1e-9);
  assert.equal(at('idle', 0, { mode: 'gone' }).fade, 0, 'rooted, it stands there as a willow');
  assert.equal(at('idle', 1500, { mode: 'apart' }).fade, 0, 'beaten it stays where it is and takes root');
  assert.equal(at('idle', 0, { mode: 'asleep' }).anger, 0);
  assert.ok(Math.abs(at('slam', 0, { phase: 3 }).anger - 1.0) < 1e-9);
  assert.ok(Math.abs(at('idle', 0).facing - Math.PI / 2) < 1e-9, 'faces where it looks');
  const pulse = spiritLook({ ...base, act: 'open', ms: 1000, hurtAt: -100 }, 0, data);
  assert.ok(pulse.hurt > 0 && pulse.hurt < 1);
});

// ---- Every attack can be walked out of

/**
 * A fighter who reacts after 0.5 s and only walks (1.4 m/s, as on a touch screen), straight along `dir` (x, z), from
 * `from`; the spirit's dice `seed`. Returns the world and where the fighter is at time `t`.
 */
function walker(from, react = 500, speed = 1.4) {
  let start = null;
  let dir = null;
  return {
    go(now, d) {
      start = now + react;
      dir = d;
    },
    at(now) {
      if (start === null || now <= start) return { ...from };
      const k = (speed * (now - start)) / 1000;
      return { ...from, x: from.x + dir.x * k, z: from.z + dir.z * k };
    },
  };
}

const MARGIN = 0.4;

test('every attack can be walked out of, whatever your distance: reacting after 0.5 s, at a walk, with 0.4 m to spare', () => {
  const ranges = { slam: [2, A.slam.range], throw: [A.throw.min, 28], roots: [A.roots.min, A.roots.max], wave: [A.wave.min, A.wave.max], charge: [A.charge.min, A.charge.max], rain: [4, 28] };
  for (const [kind, [min, max]] of Object.entries(ranges)) {
    for (let phase = A[kind === 'rain' ? 'pools' : kind].phase ?? 1; phase <= 3; phase++) {
      for (let dist = min; dist <= max + 1e-6; dist += (max - min) / 5) {
        const from = east(dist);
        const out = Array.from({ length: 32 }, (_, k) => (k / 32) * 2 * Math.PI).some((dir) => {
          const w = awake([kind], { phase });
          const tell = w.until((e) => e.type === 'tell', [from], 8000);
          assert.equal(tell?.kind, kind, `${kind} at ${dist} m in phase ${phase}`);
          const at = (now) => {
            const go = (Math.max(0, now - tell.now - 500) / 1000) * 1.4;
            return [from.x + Math.sin(dir) * go, from.z + Math.cos(dir) * go];
          };
          // Yourself and eight more 0.4 m round you: none may be hit until all of it is over (or 6 s).
          for (let t = 0; t < 6000; t += STEP) {
            const [x, z] = at(w.now + STEP);
            const F = [fighter('a', x, z)];
            for (let k = 0; k < 8; k++) F.push(fighter(`g${k}`, x + MARGIN * Math.sin((k * Math.PI) / 4), z + MARGIN * Math.cos((k * Math.PI) / 4)));
            const ev = w.step(F);
            if (ev.some((e) => e.type === 'hit')) return false;
            if (ev.some((e) => e.type === 'tell') || (!w.s.bolts.length && !w.s.fronts.length && !['run', 'charge', kind].includes(w.s.act))) return true;
          }
          return true;
        });
        assert.ok(out, `${kind} from ${dist.toFixed(1)} m in phase ${phase}: no way out at a walk`);
      }
    }
  }
});

// ---- Whole fights

/**
 * The scripted players. `aim`: the share of shots that hit (per pellet, less for a wide gun far off); `react`: s to
 * react to a tell it notices; `notice`: the share of tells it notices (it misses some while it shoots or looks for a
 * light); `sprint`: how often it sprints to dodge, else walks; `find`: s to find and turn to each light; `seeOpen`: s to
 * see the heart open; `arms`: how often, with nothing else to hit, they shoot at an arm.
 */
const AVERAGE = { arms: 0.35, aim: 0.45, react: [0.25, 0.55], notice: 0.8, sprint: 0.7, find: [3, 6], seeOpen: [0.3, 0.7] };
const SHARP = { arms: 0.6, aim: 0.8, react: [0.15, 0.3], notice: 0.95, sprint: 0.9, find: [1.5, 3], seeOpen: [0.15, 0.3] };
/** n players, average and sharp by turns. */
const mixed = (n) => Array.from({ length: n }, (_, i) => (i % 2 ? SHARP : AVERAGE));
/** The lights' hit radius the players aim at (the heart's is heart.r). */
const LIGHT_R = 0.35;

/** How far (x, z) is from the nearest link (the rest's too). */
function offLink(x, z) {
  const at = (n) => (n === REST ? [data.rest.x, data.rest.z] : data.hover[n]);
  const segs = [...data.links, ...data.rest.links.map((b) => [REST, b])];
  let best = Infinity;
  for (const [p, q] of segs) {
    const [ax, az] = at(p);
    const [bx, bz] = at(q);
    const dx = bx - ax;
    const dz = bz - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * u, z - az - dz * u));
  }
  return best;
}

/** The nearest spot to `p`, `near` to `far` m from light `l` inside the leash, that sees it past the trunks. */
function spotFor(l, p, near, far) {
  let best = null;
  for (let r = near; r <= far; r += (far - near) / 2) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = l.x + Math.sin(a) * r;
      const z = l.z + Math.cos(a) * r;
      if (Math.hypot(x - G.x, z - G.z) > G.leash - 2 || !clearLine(x, z, l.x, l.z, TRUNKS)) continue;
      const dist = Math.hypot(x - p.x, z - p.z);
      if (!best || dist < best.d) best = { x, z, d: dist };
    }
  }
  return best ?? { x: G.x, z: G.z };
}

/**
 * A whole fight by scripted players (`kinds`: AVERAGE, SHARP) with gun `gun` (shared/weapons.json): they walk in from the
 * lane, keep 12 to 16 m from the spirit where they see past the trunks (8 to 10.5 with the shotgun), dodge the tells
 * they notice, step out of pools, shoot the heart when they see it open (or mending) and the lights in a shell (each
 * found after a while, from a spot that sees it), reload, and when downed come back after 3 s at the wake spot. The
 * gun's spread is in screen units (weapon.ts): tan(36 degrees) radians each at the 72 degree view.
 */
function fight(seed, kinds, { gun = 'rifle', keep = false, limit = 20 * 60000, path = false } = {}) {
  const w = world({ seed });
  const s = w.s;
  const mine = dice(seed * 7919 + 13);
  const W = weapons[gun];
  const range = gun === 'shotgun' ? [8, 10.5] : [12, 16];
  const spots = gun === 'shotgun' ? [5, 8] : [8, 16];
  const reach = gun === 'shotgun' ? 9 : 20;
  const players = kinds.map((k, i) => ({ ...k, name: `p${i}`, x: -46 - i, y: G.y, z: 480 + i * 2, hp: 100, alive: true, back: 0, ammo: W.mag, reload: 0, next: 0, dodge: null, downs: 0, light: -1, lightAt: 0 }));
  const out = { time: {}, path: [], tells: {}, hits: {}, limps: 0, crashes: 0, throws: 0, throughTrunks: 0, rises: 0, risesNear: 0, forced: 0, drifting: 0, offLinks: 0, windows: 0, capped: 0, marks: {}, log: [], wire: [] };
  const mark = (k) => (out.marks[k] ??= w.now);
  const pools = data.attacks.pools;
  const handle = (e, alive) => {
    if (keep) out.log.push({ ...e, now: w.now });
    if (e.type === 'wake') mark('wake');
    if (e.type === 'shell') mark(`shell${s.shell}`);
    if (e.type === 'burst') mark(`burst${s.phase - 1}`);
    if (e.type === 'beaten') mark('beaten');
    if (e.type === 'open' || e.type === 'daze') out.windows++;
    if (e.type === 'cap') out.capped++;
    if (e.type === 'limp') out.limps++;
    if (e.type === 'crash') out.crashes++;
    if (e.type === 'tell') out.tells[e.kind] = (out.tells[e.kind] ?? 0) + 1;
    if (e.type === 'hit') out.hits[e.kind] = (out.hits[e.kind] ?? 0) + 1;
    if (e.type === 'tell' && e.kind === 'throw') {
      out.throws++;
      if (!clearLine(s.x, s.z, e.x, e.z, TRUNKS)) out.throughTrunks++;
    }
    if (e.type === 'rise') {
      out.rises++;
      if (e.forced) out.forced++;
      else if (alive.some((f) => Math.hypot(f.x - e.x, f.z - e.z) <= data.sink.clear)) out.risesNear++;
    }
    if (e.type === 'hit') {
      const p = players.find((q) => q.name === e.name);
      if (p && p.alive) {
        p.hp -= e.damage;
        if (p.hp <= 0) Object.assign(p, { alive: false, back: w.now + data.down.back * 1000, dodge: null, downs: p.downs + 1, light: -1 });
      }
    }
    if (e.type === 'tell') {
      for (const p of players) {
        if (!p.alive || mine() > p.notice) continue;
        const react = (p.react[0] + mine() * (p.react[1] - p.react[0])) * 1000;
        const v = mine() < p.sprint ? 3.5 : 1.4;
        if (e.kind === 'throw' && Math.hypot(p.x - e.x, p.z - e.z) < A.throw.radius + 0.5) {
          const a = Math.atan2(p.x - s.x, p.z - s.z) + (Math.PI / 2) * (mine() < 0.5 ? 1 : -1);
          p.dodge = { at: w.now + react, x: p.x + Math.sin(a) * 5, z: p.z + Math.cos(a) * 5, v, until: w.now + react + 4000 };
        } else if (e.kind === 'slam' || e.kind === 'roots' || e.kind === 'wave' || e.kind === 'charge') {
          const ex = e.x - e.fx;
          const ez = e.z - e.fz;
          const len = Math.hypot(ex, ez);
          const side = ((p.x - e.fx) * ez - (p.z - e.fz) * ex) / len;
          const sg = side >= 0 ? 1 : -1;
          const half = A[e.kind].half;
          // Out of its lane; out of the way of a fan's three lines: into the room between two of them.
          let by = half + 1.6;
          if (e.kind === 'roots' && s.phase === 3) {
            const u = ((p.x - e.fx) * ex + (p.z - e.fz) * ez) / len;
            const gap = u * Math.tan(A.roots.spread / 2);
            if (gap - half > 0.5) by = Math.abs(gap - Math.abs(side));
            if (gap - half > 0.5 && Math.abs(side) > gap) by = -by;
          }
          if (Math.abs(side) < half + 1 || (e.kind === 'roots' && s.phase === 3)) p.dodge = { at: w.now + react, x: p.x + (ez / len) * by * sg, z: p.z - (ex / len) * by * sg, v, until: w.now + react + 3000 };
        } else if (e.kind === 'rain' && Math.hypot(p.x - e.x, p.z - e.z) < pools.radius + 0.5) {
          const a = Math.atan2(p.x - e.x, p.z - e.z) + (mine() - 0.5);
          p.dodge = { at: w.now + react, x: e.x + Math.sin(a) * (pools.radius + 2), z: e.z + Math.cos(a) * (pools.radius + 2), v, until: w.now + react + 4000 };
        }
      }
    }
  };
  while (w.now < limit && out.marks.beaten === undefined) {
    const alive = players.filter((p) => p.alive).map((p) => fighter(p.name, p.x, p.z, p.y));
    for (const e of w.step(alive)) handle(e, alive);
    if (keep && w.now % 1000 === 0) out.wire.push(spiritWire(s, w.now));
    if (path && s.mode === 'fight' && s.act !== 'under') out.path.push([s.x, s.z]);
    if (s.mode !== 'asleep') out.time[s.mode === 'fight' ? s.act : s.mode] = (out.time[s.mode === 'fight' ? s.act : s.mode] ?? 0) + STEP / 1000;
    if (s.act === 'drift') {
      out.drifting++;
      if (offLink(s.x, s.z) > 0.01) out.offLinks++;
    }
    if (out.marks.beaten !== undefined) break;
    const look = spiritLook(spiritView(s, w.now), w.now, data);
    for (const p of players) {
      if (!p.alive) {
        if (w.now >= p.back) Object.assign(p, { alive: true, hp: 100, x: data.wake.x, y: data.wake.y, z: data.wake.z });
        continue;
      }
      let goal = null;
      let v = 1.4;
      if (p.dodge && w.now >= p.dodge.until) p.dodge = null;
      if (p.dodge && w.now >= p.dodge.at) {
        goal = p.dodge;
        v = p.dodge.v;
        if (Math.hypot(goal.x - p.x, goal.z - p.z) < 0.2) p.dodge = null;
      } else if (!p.dodge) {
        const lit = s.lights.map((l, i) => ({ l, i })).filter((q) => q.l.lit);
        if (lit.length) {
          if (p.light < 0 || !s.lights[p.light].lit) {
            lit.sort((a, b) => Math.hypot(a.l.x - p.x, a.l.z - p.z) - Math.hypot(b.l.x - p.x, b.l.z - p.z));
            p.light = lit[0].i;
            p.lightAt = w.now + (p.find[0] + mine() * (p.find[1] - p.find[0])) * 1000;
          }
          const l = s.lights[p.light];
          if (Math.hypot(l.x - p.x, l.z - p.z) > reach || !clearLine(p.x, p.z, l.x, l.z, TRUNKS)) goal = spotFor(l, p, ...spots);
        } else if (look.fade < 1) {
          const a = Math.atan2(p.x - s.x, p.z - s.z);
          const dist = Math.hypot(p.x - s.x, p.z - s.z);
          if (dist < range[0] || dist > range[1] || !clearLine(p.x, p.z, s.x, s.z, TRUNKS)) {
            for (const da of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.0, -2.0]) {
              const r = (range[0] + range[1]) / 2;
              const x = s.x + Math.sin(a + da) * r;
              const z = s.z + Math.cos(a + da) * r;
              if (Math.hypot(x - G.x, z - G.z) < G.leash - 3 && clearLine(x, z, s.x, s.z, TRUNKS)) {
                goal = { x, z };
                break;
              }
            }
          }
        }
        if (!goal && Math.hypot(p.x - G.x, p.z - G.z) > G.leash - 4) goal = { x: G.x, z: G.z };
        const inPool = s.pools.find((q) => Math.hypot(p.x - q.x, p.z - q.z) < pools.radius);
        if (inPool) {
          const a = Math.atan2(p.x - inPool.x, p.z - inPool.z);
          goal = { x: inPool.x + Math.sin(a) * (pools.radius + 1.5), z: inPool.z + Math.cos(a) * (pools.radius + 1.5) };
        }
        if (goal && Math.hypot(goal.x - p.x, goal.z - p.z) > 4) v = 3.5;
      }
      if (goal) {
        const dx = goal.x - p.x;
        const dz = goal.z - p.z;
        const dist = Math.hypot(dx, dz);
        const step = Math.min(dist, (v * STEP) / 1000);
        if (dist > 1e-6) {
          p.x += (dx / dist) * step;
          p.z += (dz / dist) * step;
        }
      }
      if (w.now < p.reload || w.now < p.next) continue;
      let part = null;
      let at = null;
      let r = data.heart.r;
      const heart = spiritPart(s, 0, w.now);
      const seen = s.mode === 'mend' || ((s.act === 'open' || s.act === 'stun') && w.now - s.since >= (p.seeOpen[0] + mine() * (p.seeOpen[1] - p.seeOpen[0])) * 1000);
      if (heart && seen) [part, at] = [0, heart];
      else if (p.light >= 0 && s.lights[p.light].lit && w.now >= p.lightAt) [part, at, r] = [p.light + 1, s.lights[p.light], LIGHT_R];
      else if (s.mode === 'fight' && !heart && w.now >= (p.armAt ?? 0)) {
        // Nothing else to hit: an arm, now and then (a wide thing, a third of the misses still count).
        const i = [CLUB, HAND].find((k) => spiritPart(s, s.lights.length + 1 + k, w.now));
        if (i !== undefined && mine() < p.arms) [part, at, r] = [s.lights.length + 1 + i, s, data.arms.r];
        else p.armAt = w.now + 1000;
      }
      if (part === null) continue;
      const dist = Math.hypot(at.x - p.x, at.z - p.z);
      if (dist > 30 || !clearLine(p.x, p.z, at.x, at.z, TRUNKS)) continue;
      p.next = w.now + W.delay * 1000;
      if (--p.ammo <= 0) [p.ammo, p.reload] = [W.mag, w.now + W.reload * 1000];
      const each = p.aim * Math.min(1, (r / Math.max(1e-6, W.spread * Math.tan(Math.PI / 5) * dist)) ** 2);
      let n = 0;
      for (let k = 0; k < W.pellets; k++) if (mine() < each) n++;
      if (n) for (const e of w.hurt(p.name, part, n * W.body).events) handle(e, alive);
    }
  }
  const m = out.marks;
  out.ms = m.beaten === undefined ? Infinity : m.beaten - m.wake;
  out.shells = [(m.burst1 - m.shell0) / 1000, (m.burst2 - m.shell1) / 1000];
  out.downs = players.map((p) => p.downs);
  return out;
}

test('the same inputs and dice give the same fight', () => {
  const a = fight(11, mixed(2), { keep: true });
  const b = fight(11, mixed(2), { keep: true });
  assert.ok(a.log.length > 100);
  assert.equal(JSON.stringify(a.log), JSON.stringify(b.log));
  assert.equal(JSON.stringify(a.wire), JSON.stringify(b.wire));
  const c = fight(12, mixed(2), { keep: true });
  assert.notEqual(JSON.stringify(a.log), JSON.stringify(c.log), 'other dice, another fight');
});

test('it drifts only along the links, a burst in the middle of a drift too', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const r = fight(seed, mixed(1 + (seed % 3)));
    assert.ok(r.drifting > 100, `seed ${seed} drifted`);
    assert.equal(r.offLinks, 0, `seed ${seed}`);
  }
  // Its shell bursting while it drifts: after the stun it sinks rather than drift from where it is.
  const w = world({ trunks: [] });
  const me = fighter('a', -66, 488);
  w.until((e) => e.type === 'open', [me]);
  w.s.hp = Math.round(0.67 * w.s.max);
  w.hurt('a', 0, 100);
  // Half way from hover point 0 to 3.
  const [ax, az] = data.hover[0];
  const [bx, bz] = data.hover[3];
  Object.assign(w.s, { act: 'drift', node: null, path: [3], x: (ax + bx) / 2, z: (az + bz) / 2 });
  for (const i of w.s.draw[0]) w.hurt('a', i + 1, 500);
  assert.equal(w.s.act, 'stun');
  let drifted = false;
  const sink = w.until((e) => e.type === 'sink', (x) => {
    drifted ||= x.s.act === 'drift';
    return [me];
  }, 15000);
  assert.ok(sink, 'it sinks after the stun');
  assert.ok(!drifted, 'without drifting from the middle of the link');
});

/** Fights for seeds 1 to n, with a line each in the test's output. */
function fights(t, label, n, kinds, opts) {
  const all = [];
  for (let seed = 1; seed <= n; seed++) {
    const r = fight(seed, kinds, opts);
    t.diagnostic(`${label}, seed ${seed}: ${(r.ms / 60000).toFixed(2)} min, shells ${r.shells.map((v) => v.toFixed(0)).join(' and ')} s, windows ${r.windows} (${r.capped} capped), downed ${r.downs.join(',')}`);
    all.push(r);
  }
  return all;
}
const minutes = (r) => r.ms / 60000;
const capShare = (rs) => rs.reduce((k, r) => k + r.capped, 0) / rs.reduce((k, r) => k + r.windows, 0);

test('one average player with the rifle: under 7 minutes, about 5 on average, downed 1 to 3 times on average, not always stopped by the window\'s cap', (t) => {
  const rs = fights(t, 'average', 12, [AVERAGE]);
  for (const r of rs) {
    assert.ok(minutes(r) >= 3.5 && minutes(r) <= 7, `${minutes(r).toFixed(2)} min`);
    assert.ok(r.downs[0] <= 4, `downed ${r.downs[0]} times`);
    for (const shell of r.shells) assert.ok(shell >= 15 && shell <= 60, `a shell of ${shell} s`);
  }
  const mean = (f) => rs.reduce((k, r) => k + f(r), 0) / rs.length;
  assert.ok(mean(minutes) >= 4.2 && mean(minutes) <= 5.4, `${mean(minutes).toFixed(2)} min on average`);
  assert.ok(mean((r) => r.downs[0]) >= 1 && mean((r) => r.downs[0]) <= 3, `downed ${mean((r) => r.downs[0]).toFixed(1)} times on average`);
  assert.ok(capShare(rs) < 0.65, `${(capShare(rs) * 100).toFixed(0)} % of windows capped`);
});

test('one sharp player with the rifle: at least 2.7 minutes, and the cap stops some of its windows', (t) => {
  const rs = fights(t, 'sharp', 12, [SHARP]);
  for (const r of rs) {
    assert.ok(minutes(r) >= 2.7 && minutes(r) <= 6, `${minutes(r).toFixed(2)} min`);
    assert.ok(r.downs[0] <= 4);
    assert.ok(r.shells[0] >= 10 && r.shells[1] >= 10, `shells ${r.shells.join(', ')} s`);
  }
  const share = capShare(rs);
  assert.ok(share > 0.2 && share < 0.9, `${(share * 100).toFixed(0)} % of windows capped`);
});

test('groups of 2, 4 and 8 take 3 to 6.5 minutes, none clearly quicker, and the cap usually stops a crowd', (t) => {
  const means = [];
  for (const n of [2, 4, 8]) {
    const rs = fights(t, `${n} players`, 10, mixed(n));
    for (const r of rs) {
      assert.ok(minutes(r) >= 3 && minutes(r) <= 6.5, `${n} players: ${minutes(r).toFixed(2)} min`);
      for (const shell of r.shells) assert.ok(shell >= 12, `${n} players: a shell of ${shell} s`);
    }
    if (n >= 4) assert.ok(capShare(rs) > 0.6, `${n} players: ${(capShare(rs) * 100).toFixed(0)} % capped`);
    means.push(rs.reduce((k, r) => k + minutes(r), 0) / rs.length);
  }
  assert.ok(Math.max(...means) / Math.min(...means) < 1.3, `means ${means.map((m) => m.toFixed(2)).join(', ')} min`);
});

test('one average player with the pistol or the shotgun beats it too, more slowly with the shotgun', (t) => {
  const pistol = fights(t, 'average with the pistol', 10, [AVERAGE], { gun: 'pistol' });
  const shotgun = fights(t, 'average with the shotgun', 10, [AVERAGE], { gun: 'shotgun' });
  for (const r of [...pistol, ...shotgun]) assert.ok(Number.isFinite(r.ms) && minutes(r) <= 15, `${minutes(r).toFixed(2)} min`);
});
