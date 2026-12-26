import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BIN_R, BINS, CHALET, CHALETS, chaletRing, inMarket, TABLE_R, TABLES } from './christmasMarket.mjs';
import { BITE, MARKET_PEOPLE, marketDoing, ORDER, ROUND_S, TREATS } from './marketPeople.mjs';
import { buildVillagers, villagerHittable, villagerPose, VKIND } from './villagers.mjs';

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const data = json('../src/data/villagers.json');
const roads = json('../src/data/roads.json');
const set = buildVillagers(data);
const people = set.list.filter((d) => d.what === 'market');
const pose = () => ({ x: 0, z: 0, yaw: 0, hx: 0, hz: 1, speed: 0, here: true, road: false, sit: false, talk: false });
/** A moment on the market's days, and one off them (s). */
const OPEN = Date.UTC(2026, 11, 25, 12) / 1000;
const SHUT = Date.UTC(2027, 1, 25, 12) / 1000;

test('the market’s people come after everybody else, one each, and nobody else’s number changes with them', () => {
  assert.equal(people.length, MARKET_PEOPLE.length);
  // After them only the children at table in a café, who came to the village later.
  const kids = set.list.slice(people.at(-1).id + 1);
  assert.ok(kids.every((d) => d.what === 'cafe' && d.kind === 4 && d.role === 'sit'));
  people.forEach((d, i) => assert.equal(d.id, set.list.length - kids.length - people.length + i));
  assert.equal(set.list[people[0].id - 1].what, 'cafe');
  assert.deepEqual(people.map((d) => d.market), MARKET_PEOPLE.map((_, i) => i));
});

test('a seller in every chalet, behind the counter and facing out over it', () => {
  CHALETS.forEach((c, i) => {
    const d = people.find((p) => MARKET_PEOPLE[p.market].sells === i);
    const p = villagerPose(set, d.id, OPEN, pose());
    const out = (p.x - c.x) * Math.sin(c.face) + (p.z - c.z) * Math.cos(c.face);
    assert.ok(out < -0.4 && out > -CHALET.d + 0.6, `${out} m from the front`);
    assert.ok(Math.abs(Math.sin(p.yaw) - Math.sin(c.face)) < 1e-9 && Math.abs(Math.cos(p.yaw) - Math.cos(c.face)) < 1e-9);
  });
});

/** Everyone's place every quarter of a second of a whole round. */
const track = [];
for (let t = 0; t < ROUND_S; t += 0.25) track.push(people.map((d) => ({ ...villagerPose(set, d.id, t, pose()) })));

test('nobody walks through a chalet, a table, a bin or the tree, and the lanes and the bus stop are far off', () => {
  const row = CHALETS.map(chaletRing).flat();
  const front = Math.max(...row.map(([x]) => x));
  const lanes = roads.routes.flatMap((r) => r.legs).flatMap((l) => {
    const out = [];
    for (let k = 0; k + 3 < l.p.length; k += 2) if (Math.hypot(l.p[k] - 525, l.p[k + 1] + 766) < 60) out.push([l.p[k], l.p[k + 1], l.p[k + 2], l.p[k + 3]]);
    return out;
  });
  const near = [Infinity, Infinity, Infinity, Infinity, Infinity];
  for (const at of track) {
    at.forEach((p, i) => {
      if (MARKET_PEOPLE[i].sells !== undefined) return;
      if (p.z > -770.6 && p.z < -760.8) near[0] = Math.min(near[0], p.x - front);
      for (const t of TABLES) near[1] = Math.min(near[1], Math.hypot(p.x - t.x, p.z - t.z) - TABLE_R);
      for (const b of BINS) near[2] = Math.min(near[2], Math.hypot(p.x - b.x, p.z - b.z) - BIN_R);
      near[3] = Math.min(near[3], Math.hypot(p.x - 529, p.z + 765.5));
      for (const [ax, az, bx, bz] of lanes) {
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
        const f = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.z - az) * (bz - az)) / l2));
        near[4] = Math.min(near[4], Math.hypot(p.x - ax - (bx - ax) * f, p.z - az - (bz - az) * f));
      }
    });
  }
  const [counter, table, bin, tree, lane] = near;
  assert.ok(counter >= 0.4, `counter ${counter.toFixed(2)}`);
  assert.ok(table >= 0.25, `table ${table.toFixed(2)}`);
  assert.ok(bin >= 0.3, `bin ${bin.toFixed(2)}`);
  assert.ok(tree >= 2.6, `tree ${tree.toFixed(2)}`);
  assert.ok(lane >= 1.6, `lane ${lane.toFixed(2)}`);
});

test('nobody is ever in another’s place', () => {
  let least = [Infinity, 0, 0, 0];
  track.forEach((at, k) => {
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        if (MARKET_PEOPLE[j].with && j - MARKET_PEOPLE[j].with === i && at[i].speed + at[j].speed > 0) continue; // one after the other, close behind
        const d = Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z);
        if (d < least[0]) least = [d, i, j, k / 4];
      }
    }
  });
  assert.ok(least[0] >= 0.5, `${least[1]} and ${least[2]} ${least[0].toFixed(2)} m apart at ${least[3]} s`);
});

test('what they hold: given at a counter, eaten, and gone after the bin or back on the counter', () => {
  const out = { act: 'via', item: 0, left: 1, bite: -1 };
  MARKET_PEOPLE.forEach((m, i) => {
    if (!m.stops || m.stops.length < 2) return;
    const d = people[i];
    let was = -1, bites = 0, biting = false, orders = 0;
    for (let t = 0; t < ROUND_S * 2; t += 0.1) {
      const p = villagerPose(set, d.id, t, pose());
      marketDoing(m, p.stop, p.since, d.td[p.stop] - d.ta[p.stop], d.id, out);
      assert.ok(out.left >= 0 && out.left <= 1 && out.bite < 1);
      if (was < 0) was = out.item;
      if (out.item !== was) {
        const act = m.stops[p.stop].act;
        if (out.item) {
          assert.equal(was, 0, 'the hand was free');
          assert.equal(act, 'order');
          assert.ok(p.since >= ORDER.takes && p.since < ORDER.s);
          assert.equal(out.left, 1);
          bites = 0;
          orders++;
        } else {
          assert.equal(act, was === 1 ? 'back' : 'bin', 'a mug goes back to its counter, paper into the bin');
          if (t > ROUND_S) assert.equal(bites, TREATS[was].n, `${i}: all of it eaten`);
        }
        was = out.item;
      }
      if (out.bite >= 0 && !biting) bites++;
      biting = out.bite >= 0;
      if (biting) assert.ok(p.speed === 0, 'standing still to eat');
    }
    assert.ok(orders >= 2);
  });
  assert.ok(BITE.s < BITE.every);
});

test('hit only on the days the market stands; never the child, whoever is with it, or a seller', () => {
  people.forEach((d, i) => {
    const m = MARKET_PEOPLE[i];
    const ok = m.kind !== VKIND.child && !m.guards && m.sells === undefined;
    const p = villagerPose(set, d.id, OPEN, pose());
    assert.equal(villagerHittable(set, d.id, OPEN, p.x + 5, p.z, 100), ok, `person ${i}`);
    const q = villagerPose(set, d.id, SHUT, pose());
    assert.equal(villagerHittable(set, d.id, SHUT, q.x + 5, q.z, 100), false);
  });
});

test('the bins stand clear of the row and the tables, and count as the market', () => {
  for (const b of BINS) {
    assert.ok(inMarket(b.x, b.z) && inMarket(b.x + BIN_R + 0.2, b.z, 0.3) && !inMarket(b.x + BIN_R + 0.4, b.z, 0.3));
    for (const c of CHALETS) for (const [x, z] of chaletRing(c)) assert.ok(Math.hypot(b.x - x, b.z - z) > BIN_R + 0.15);
    for (const t of TABLES) assert.ok(Math.hypot(b.x - t.x, b.z - t.z) > BIN_R + TABLE_R + 0.9);
  }
});
