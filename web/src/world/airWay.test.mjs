// What flies stays out of houses: the garden birds' ways between every two of their places, among the real blocks and roofs of
// both gardens, the robin's and the butterflies'; and in by an open door, never. Run: node --test src/world/airWay.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';
import { makeTerrain } from '../../shared/terrain.mjs';
import { guided, raisedAt } from '../../shared/bigRamp.mjs';
import { trailAt } from '../../shared/trail.mjs';
import { along, bow, clear, findWay, Flight, heading } from './airWay.ts';
import { BIRD_FORMS } from './birdKinds.ts';
import { BIRD_POSE, birdShape } from './birdShape.ts';
import { atRoost } from './outNow.ts';

function load(file, deps, names) {
  const src = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/^import[^;]*;\s*$/gm, '').replace(/^export (?=(class|function|const|interface|type) )/gm, '');
  return new Function(...Object.keys(deps), `${stripTypeScriptTypes(src, { mode: 'transform' })}\nreturn { ${names.join(', ')} };`)(...Object.values(deps));
}
const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const terrain = makeTerrain(read('../../shared/terrain.json'));
const house = read('../data/house_shell.json');
const { RoofField, climb } = load('./roofField.ts', {}, ['RoofField', 'climb']);
const { World } = load('./collision.ts', { terrain, trailAt, guided, raisedAt, RoofField, climb }, ['World']);
const mood = { night: 0 };
const { Birds, bungalowRoof, gableTop } = load('./birds.ts', { THREE, along, findWay, Flight, heading, BIRD_FORMS, BIRD_POSE, birdShape, house, mood, atRoost }, ['Birds', 'bungalowRoof', 'gableTop']);

/** The real gardens: the houses' blocks, and the neighbours' pitched roofs as two slopes each. */
const roofs = new RoofField();
for (const r of house.surroundings.roofs) {
  if (r.shape === 'shed') continue;
  const c = r.p.map(([x, z]) => new THREE.Vector2(x, z));
  if (!r.fixed && !r.windows && !r.gableWindows && c[0].distanceTo(c[1]) < c[1].distanceTo(c[2])) c.push(c.shift());
  const half = c[3].clone().sub(c[0]).multiplyScalar(0.5);
  const [a, b] = [c[0].clone().add(half), c[1].clone().add(half)];
  const [low, high] = [([v]) => [v.x, r.y, v.y], ([v]) => [v.x, r.ridge, v.y]];
  const tri = (...p) => p.flat();
  roofs.add([...tri(low([c[0]]), low([c[1]]), high([b])), ...tri(low([c[0]]), high([b]), high([a])), ...tri(low([c[2]]), low([c[3]]), high([a])), ...tri(low([c[2]]), high([a]), high([b]))], r.y);
}
const world = new World(house.prisms, house.ground, roofs);
world.addPrisms(house.surroundings.prisms ?? []);
// The bungalow's roof is drawn, but the World has none there: the birds know it from the data.
const own = gableTop(bungalowRoof());
const stands = (x, z) => world.groundAt(x, z, 1e4, 0).y;
const top = (x, z) => Math.max(stands(x, z), own(x, z));
const ground = (x, z) => house.ground + terrain.height(x, z);
const free = (...box) => world.boxFree(...box);
const newBirds = () => new Birds(ground, stands, free);

let seed = 5;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** m of a way that lie inside something, looked at every few cm but for the last 0.7 m at either end. */
function inside(way) {
  const [a, , , d] = way;
  let n = 0;
  let was = along(way, 0);
  for (let i = 1; i <= 1200; i++) {
    const p = along(way, i / 1200);
    const step = Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z);
    was = p;
    if (Math.min(Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z), Math.hypot(p.x - d.x, p.y - d.y, p.z - d.z)) < 0.7) continue;
    if (top(p.x, p.z) > p.y) n += step;
  }
  return n;
}
/** The way the birds took before 26 Dec 2026: three points, the middle one lifted over a roof. */
function before(from, to) {
  const mid = from.clone().lerp(to, 0.5);
  mid.y = Math.max(from.y, to.y) + 0.6 + from.distanceTo(to) * 0.15;
  const over = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].some((t) => {
    const p = from.clone().lerp(to, t);
    return p.y < 9.2 && p.x > -0.1 && p.x < 9.1 && p.z > -3.1 && p.z < 12.1;
  });
  if (over) mid.y = Math.max(mid.y, 2 * 10.2 - (from.y + to.y) / 2);
  return bow(from, mid, to);
}

test('they sit on top of what stands there: a hedge, a ridge, the lawn; never in the air or inside something', () => {
  const birds = newBirds();
  let n = 0;
  for (const f of new Set(birds.birds.map((b) => b.spec))) {
    assert.ok(f.roost.length, `${f.kind} ${f.site}: nowhere to roost`);
    for (const p of f.perches) for (let k = 0; k < 40; k++) {
      const at = birds.spot(p);
      if (!at) continue;
      n++;
      const over = top(at.x, at.z) - at.y;
      assert.ok(over < 0.23, `${f.kind} ${f.site}: ${over.toFixed(2)} m under what stands at ${at.x.toFixed(1)}, ${at.z.toFixed(1)}`);
      assert.ok('sag' in p || over > -0.46, `${f.kind} ${f.site}: ${(-over).toFixed(2)} m up in the air at ${at.x.toFixed(1)}, ${at.z.toFixed(1)}`);
    }
  }
  assert.ok(n > 1000);
  // The hedges round the main house are there, whatever their height, and the birds use all three.
  const sparrows = birds.birds.find((b) => b.spec.kind === 'sparrow' && b.spec.site === 0).spec;
  assert.equal(sparrows.perches.filter((p) => 'hedge' in p).length, 3);
});

test('between any two of their places there is a way, and it never goes through a house', () => {
  const birds = newBirds();
  let ways = 0;
  let old = 0;
  let none = 0;
  for (const f of new Set(birds.birds.map((b) => b.spec))) {
    const places = [...f.perches, ...f.roost.slice(0, 6)];
    for (let k = 0; k < 160; k++) {
      const [a, b] = [birds.spot(places[Math.floor(random() * places.length)]), birds.spot(places[Math.floor(random() * places.length)])];
      if (!a || !b || a.distanceTo(b) < 2) continue;
      const way = findWay(top, a, b, free);
      ways++;
      if (f.site === 0 && inside(before(a, b)) > 0.1) old++;
      if (!way) {
        none++;
        continue;
      }
      const m = inside(way);
      assert.ok(m < 0.02, `${f.kind}: ${m.toFixed(2)} m through something from ${a.toArray().map((v) => v.toFixed(1))} to ${b.toArray().map((v) => v.toFixed(1))}`);
    }
  }
  assert.ok(ways > 1000 && old > 20, `the ways they took before go through one ${old} times of ${ways}: this test sees it`);
  assert.ok(none < ways * 0.02, `${none} of ${ways} without a way`);
});

test('as it gets dark they all go to roost, by night none is seen, and with the light they are back', () => {
  const birds = newBirds();
  const seen = () => birds.birds.filter((b) => !b.asleep).length;
  const eye = new THREE.Vector3(40, 1.6, 90); // near both gardens, and near no bird
  const run = (night, s) => {
    for (let t = 0; t < s; t += 1 / 30) {
      mood.night = night;
      birds.update(1 / 30, eye);
      for (const b of birds.birds) {
        if (!b.flight || Math.min(b.pos.distanceTo(b.flight.way[0]), b.pos.distanceTo(b.flight.way[3])) < 0.5) continue;
        assert.ok(top(b.pos.x, b.pos.z) < b.pos.y + 0.05, `a ${b.spec.kind} in a house at ${b.pos.toArray().map((v) => v.toFixed(1))}`);
      }
    }
  };
  const all = birds.birds.length;
  run(0, 60);
  assert.equal(seen(), all);
  run(0.4, 40);
  assert.ok(seen() > 0 && seen() < all, `${seen()} of ${all} are still about at dusk`);
  run(1, 40);
  assert.equal(seen(), 0);
  assert.equal(birds.group.visible, false, 'nothing of them is drawn');
  assert.equal(birds.sitting(eye, 500).length, 0, 'none to sing');
  run(0.1, 60);
  assert.equal(seen(), all);
  for (const b of birds.birds) if (!b.flight && !b.act && !('sag' in b.perch)) assert.ok(Math.abs(top(b.pos.x, b.pos.z) - b.pos.y) < 0.46, `a ${b.spec.kind} sits ${(b.pos.y - top(b.pos.x, b.pos.z)).toFixed(2)} m off what is under it`);
  // Who comes by night finds them asleep at once.
  mood.night = 1;
  const late = newBirds();
  late.update(1 / 60, eye);
  assert.equal(late.birds.filter((b) => !b.asleep).length, 0);
  mood.night = 0;
});

test('in the air they beat in bursts: a pigeon glides in between, a small one shuts its wings; those that sit have theirs closed', () => {
  const birds = newBirds();
  mood.night = 0;
  const eye = new THREE.Vector3(40, 1.6, 90);
  const seen = { glides: 0, bounds: 0, beats: 0, flares: 0 };
  for (let t = 0; t < 150; t += 1 / 60) {
    const was = birds.birds.map((b) => [b.beat, b.flight]);
    birds.update(1 / 60, eye);
    birds.birds.forEach((b, i) => {
      assert.ok(b.wings >= 0 && b.wings <= 1 && b.beat >= 0 && b.beat < 1 && b.flare >= 0 && b.flare <= 1);
      if (b.flight && b.flight === was[i][1]) {
        assert.equal(b.bow, 0, 'none pecks in the air');
        const still = Math.abs(b.beat - was[i][0]) < 2e-4;
        if (still && b.wings === 1) {
          assert.ok(Math.abs(b.beat - 0.25) < 0.01, 'it glides on level wings');
          seen.glides++;
        }
        if (b.wings < 0.5 && b.resting) seen.bounds++;
        if (!still) seen.beats++;
        if (b.flare > 0.9) seen.flares++;
      } else if (!b.flight && b.act !== 'in' && b.act !== 'out' && b.nextAct - birds.time.value < 0) assert.ok(b.wings < 1);
    });
  }
  assert.ok(Object.values(seen).every((n) => n > 20), JSON.stringify(seen));
  assert.ok(seen.beats > 2 * (seen.glides + seen.bounds), JSON.stringify(seen));
});

test('from hedge to hedge past the house: round it or over it', () => {
  const [a, b] = [new THREE.Vector3(11.65, 1.16, 5.6), new THREE.Vector3(-2.75, 1.16, 5.6)];
  assert.ok(inside(before(a, b)) > 1, 'before: through the upper corners');
  const way = findWay(top, a, b);
  assert.ok(way && inside(way) === 0);
});

test('in by an open door, never: a room has nothing solid in it, but a roof over it', () => {
  // Four walls with a door standing open in two of them, opposite each other; a flat roof.
  const block = (x0, z0, x1, z1, y0, y1) => ({ m: 'brick', y0, y1, p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]] });
  const room = new World([block(-3, -3, -1, -2.7, 0, 3), block(1, -3, 3, -2.7, 0, 3), block(-3, 2.7, -1, 3, 0, 3), block(1, 2.7, 3, 3, 0, 3), block(-3, -3, -2.7, 3, 0, 3), block(2.7, -3, 3, 3, 0, 3), block(-3, -3, 3, 3, 3, 3.3)], 0);
  const over = (x, z) => room.groundAt(x, z, 1e4, 0).y;
  const y = room.groundAt(0, -9, 1, 0).y;
  const [a, b] = [{ x: 0, y: y + 0.4, z: -8 }, { x: 0, y: y + 0.4, z: 8 }];
  const through = bow(a, { x: 0, y: y + 1.6, z: 0 }, b);
  for (let i = 1; i < 60; i++) {
    const p = along(through, i / 60);
    assert.ok(room.boxFree(p.x, p.z, 0, 0.1, 0.1, p.y, p.y + 0.2), 'nothing solid in the way: the doors stand open');
  }
  assert.equal(clear(over, through), false);
  const way = findWay(over, a, b);
  assert.ok(way);
  for (let i = 0; i <= 300; i++) {
    const p = along(way, i / 300);
    assert.ok(p.y > 3.3 || Math.abs(p.x) > 3 || Math.abs(p.z) > 3, `in the room at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
  }
  // A fence of 2 cm across the straight way: over it, not through it.
  const fence = new World([block(-20, -0.01, 20, 0.01, 0, 1.8)], 0);
  const high = (x, z) => fence.groundAt(x, z, 1e4, 0).y;
  const [c, d] = [{ x: 0, y: y + 0.4, z: -2.13 }, { x: 0.7, y: y + 0.4, z: 2.07 }];
  const past = findWay(high, c, d, (...box) => fence.boxFree(...box));
  let at = 0;
  while (along(past, at).z < 0) at += 0.0005;
  assert.ok(along(past, at).y > y + 1.8, `over the fence at ${along(past, at).y.toFixed(2)} m`);
  // A place with walls and a roof all round it has no way out: it stays.
  assert.equal(findWay(over, { x: 0, y: y + 0.4, z: 0 }, b), null);
});

test('it flies on without a stop, slower as it climbs and as it lands', () => {
  const f = new Flight(findWay(top, new THREE.Vector3(11.65, 1.16, 5.6), new THREE.Vector3(-2.75, 1.16, 5.6)));
  let was = along(f.way, 0);
  const speeds = [];
  for (let i = 1; i <= 100; i++) {
    const p = along(f.way, f.at(i / 100));
    speeds.push(Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) * 100);
    was = p;
  }
  assert.ok(Math.hypot(was.x - f.way[3].x, was.z - f.way[3].z) < 1e-6, 'it arrives');
  assert.ok(Math.min(...speeds) > 0.15 * Math.max(...speeds), 'no stop');
  assert.ok(speeds.at(-1) < speeds[60], 'slower at its end');
  const flat = new Flight(bow({ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }));
  assert.ok(Math.abs(flat.long - 10) < 2.5, `${flat.long.toFixed(1)} m of effort for 10 m`);
});

test('the butterflies have their rounds over beds and lawns, clear of every wall and window', () => {
  const { ROUNDS } = load('./butterflies.ts', { THREE, dayNow: () => null }, ['ROUNDS']);
  for (const { x, z, r } of ROUNDS) {
    const reach = r * 1.35 + 0.1;
    for (let a = 0; a < 6.28; a += 0.1) for (const k of [0.3, 0.65, 1]) {
      const [px, pz] = [x + Math.cos(a) * reach * k, z + Math.sin(a) * reach * k];
      const over = top(px, pz) - ground(px, pz);
      assert.ok(over < 1.6, `the one at ${x}, ${z}: something ${over.toFixed(1)} m high stands at ${px.toFixed(1)}, ${pz.toFixed(1)}`);
    }
  }
});
