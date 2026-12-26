// The hidden party in the church (shared/churchParty.mjs): where things are on the church's own plan, who can get at the lever, his way through the church, whom he greets, and how it ends.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BAR_MS, behindAltar, CHOIR, CHURCH_AT, CHURCH_FLOOR, CHURCH_GUESTS, CHURCH_SWITCH, ChurchParty, DROP_MS, EMPTY_MS, faces, floorAt, GREET_BAR, greetsAt, inChurch, jesusAt, NAVE, PRIEST, SEES, toMap, toPlan } from './churchParty.mjs';
import { PARTY_MS, PULL_MS } from './party.mjs';

const near = (a, b, d, why) => assert.ok(Math.abs(a - b) < d, `${why}: ${a}, not ${b}`);

test('the plan lies on the map as the church itself does', () => {
  const data = JSON.parse(readFileSync(new URL('./church.json', import.meta.url), 'utf8'));
  near(CHURCH_AT.x, data.origin[0], 0.005, 'x');
  near(CHURCH_AT.z, data.origin[1], 0.005, 'z');
  near(CHURCH_AT.yaw, data.yaw, 0.001, 'yaw');
  for (const [u, n] of [[0, 0], [9.6, 0.78], [-13, -3]]) {
    const [x, z] = toMap(u, n), back = toPlan(x, z);
    near(back[0], u, 1e-9, 'u');
    near(back[1], n, 1e-9, 'n');
    assert.ok(inChurch(x, z));
    // The way somebody looks: a step along it is a step along (du, dn).
    const yaw = faces(3, -4), [u2, n2] = toPlan(x + Math.sin(yaw) * 5, z + Math.cos(yaw) * 5);
    near(u2 - u, 3, 1e-6, 'along u');
    near(n2 - n, -4, 1e-6, 'along n');
  }
  assert.ok(!inChurch(...toMap(0, 12)) && !inChurch(...toMap(20, 0)) && !inChurch(...toMap(-15, 4)));
  assert.equal(floorAt(0), NAVE);
  near(floorAt(9), CHOIR, 1e-9, 'the choir');
});

test('the lever is only there for whoever has walked round behind the altar', () => {
  assert.ok(behindAltar(...toMap(10.15, 0.7)));
  for (const [u, n, why] of [[8.4, 0.7, 'before the altar'], [9.4, 2.6, 'beside it'], [12.4, 0.7, 'at the wall behind'], [10.1, -0.9, 'at its other end'], [0, 0, 'in the nave']]) assert.ok(!behindAltar(...toMap(u, n)), why);
  assert.ok(Math.hypot(...toMap(10.3, 0.7).map((v, i) => v - [CHURCH_SWITCH.x, CHURCH_SWITCH.z][i])) < 1.2);
});

test('everybody dances in the church, clear of each other and of his way', () => {
  for (const g of CHURCH_GUESTS) {
    assert.ok(CHURCH_FLOOR.free(g.x, g.z), `guest ${g.id}`);
    for (const o of CHURCH_GUESTS) if (o.id < g.id) assert.ok(Math.hypot(g.u - o.u, g.n - o.n) > 0.85, `${o.id} and ${g.id}`);
  }
  assert.ok(CHURCH_GUESTS.length >= 12 && CHURCH_GUESTS.some((g) => g.kind === 'child') && CHURCH_GUESTS.some((g) => g.kind === 'elder'));
  const j = {};
  let was = null, least = 9;
  for (let ms = 0; ms < PARTY_MS; ms += 50) {
    jesusAt(ms, j);
    assert.ok(CHURCH_FLOOR.free(j.x, j.z));
    if (was) assert.ok(Math.hypot(j.x - was[0], j.z - was[1]) / 0.05 < 2.4 && Math.abs(j.y - was[2]) / 0.05 < 0.9, `no leap at ${ms} ms`);
    was = [j.x, j.z, j.y];
    for (const g of CHURCH_GUESTS) least = Math.min(least, Math.hypot(j.u - g.u, j.n - g.n));
    assert.ok(Math.hypot(j.u - PRIEST.u, j.n - PRIEST.n) > 1.5);
  }
  assert.ok(least > 0.55, `${least} m from a guest`);
});

/** A party that began at 1000 with these people in the church. */
const party = (...people) => {
  const p = new ChurchParty();
  p.inside = () => people;
  assert.ok(p.pull(true, 1000));
  return p;
};

test('it ends by itself, and after a minute without anybody in the church', () => {
  const [x, z] = toMap(-12, 3);
  const people = [{ name: 'ann', x, z }], p = party(...people);
  p.inside = () => people;
  assert.equal(p.pull(true, 1000 + PULL_MS + 5), false, 'on already');
  for (let t = 1050; t < 90_000; t += 50) p.step(t);
  assert.ok(p.on);
  people.length = 0;
  let ended = 0;
  for (let t = 90_000; !ended && t < 200_000; t += 50) if (p.step(t)) ended = t;
  assert.ok(Math.abs(ended - 90_000 - EMPTY_MS) <= 100, `after ${ended - 90_000} ms`);
  assert.equal(p.state().ms, -1);
  assert.equal(p.step(ended + 50), false, 'once');
  // Somebody comes back in time: it goes on, to its own end.
  assert.ok(p.pull(true, 300_000));
  for (let t = 300_050; t < 300_000 + PARTY_MS; t += 50) {
    people.length = t % 50_000 < 2000 ? 1 : 0;
    if (people.length) people[0] = { name: 'ann', x, z }; // (a length alone leaves a hole)
    assert.equal(p.step(t), false);
  }
  assert.ok(p.step(300_000 + PARTY_MS));
});

test('he greets whoever is near him, once on each stretch, and nobody who is far', () => {
  const j = {}, at = [];
  for (let leg = 0; leg < 12; leg++) if (greetsAt(leg) > 0) at.push([leg, greetsAt(leg)]);
  assert.ok(at.length >= 4);
  const [leg, ms] = at[0];
  jesusAt(ms, j);
  assert.equal(j.leg, leg);
  near(j.bar, GREET_BAR, 0.01, 'two bars in');
  const p = party({ name: 'far', x: j.x + SEES + 1, z: j.z }, { name: 'ann', x: j.x + 1.4, z: j.z }, { name: 'ben', x: j.x, z: j.z + 1.1 });
  const said = [];
  for (let t = 1050; t < 1000 + ms + 3 * BAR_MS; t += 50) if (p.step(t)) said.push([t - 1000, p.state().h]);
  assert.equal(said.length, 1);
  assert.deepEqual(said[0][1], ['ben', leg]);
  assert.ok(said[0][0] >= ms && said[0][0] < ms + 100);
  const alone = party({ name: 'far', x: j.x + SEES + 1, z: j.z });
  for (let t = 1050; t < 1000 + ms + 3 * BAR_MS; t += 50) assert.equal(alone.step(t), false);
  assert.equal(alone.state().h, 0);
});

test('nobody dances before the first beat, nor when it is over', () => {
  const p = party({ name: 'ann', x: CHURCH_AT.x, z: CHURCH_AT.z });
  p.step(1000 + DROP_MS - 60);
  assert.equal(p.dances, false);
  p.step(1000 + DROP_MS);
  assert.equal(p.dances, true);
  p.stop(9000);
  assert.equal(p.dances, false);
});
