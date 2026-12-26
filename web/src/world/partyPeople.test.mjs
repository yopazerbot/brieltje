// A guest of the party whom somebody held up in a doorway comes after along their own way, not through a wall: node --test src/world/partyPeople.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { ALL, FLOOR, GUESTS, HOLD } from '../../shared/partyGuests.mjs';
import { buildVillagers, villagerPose } from '../../shared/villagers.mjs';
registerHooks({
  resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } },
  load(url, c, n) { return url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }) } : n(url, c); },
});
let T = 0;
performance.now = () => T;
const { partyPeople } = await import('./partyPeople.ts');
const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const set = buildVillagers(json('../data/villagers.json')), cafe = json('../../shared/sparrenhof.json');
partyPeople.know(set);
const ids = GUESTS.map((g) => set.list.find((d) => d.role === 'sit' && d.cafe && d.pts[0] === g.seat[0] && d.pts[1] === g.seat[1]).id);

/** What stands in the way of someone walking, as in shared/partyGuests.test.mjs. */
const solid = cafe.blocks.filter((b) => b.y1 > cafe.floor + 0.12 && b.y0 < cafe.floor + 1.6).flatMap((b) => b.p);
const edge = (x, z, [ax, az], [bx, bz]) => {
  const [dx, dz] = [bx - ax, bz - az], k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * k, z - az - dz * k);
};
const inside = (r, x, z) => r.reduce((c, [ax, az], i) => {
  const [bx, bz] = r[(i + 1) % r.length];
  return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !c : c;
}, false);
const room = (x, z) => Math.min(...solid.map((r) => (inside(r, x, z) ? 0 : Math.min(...r.map((p, i) => edge(x, z, p, r[(i + 1) % r.length]))))));

/**
 * Guest `id` walked as world/villagers.ts does it, 20 times a second, and stopped by what is solid. `held(s)`: somebody stands
 * before them at that second. `each(s, v, p)` after every step; how long until `s` is over (s).
 */
function walk(id, seconds, held, each) {
  const v = { x: GUESTS[id].seat[0], z: GUESTS[id].seat[1] }, p = {}, start = T;
  for (let s = 0; s < seconds; s += 0.05) {
    T = start + s * 1000;
    partyPeople.step(FLOOR.x, FLOOR.z);
    villagerPose(set, ids[id], 1.8e9 + T / 1000, p);
    const a = partyPeople.place(ids[id], p), real = { x: p.x, z: p.z }, sit = p.sit && Math.hypot(p.x - v.x, p.z - v.z) < 0.3;
    if (a && !sit) partyPeople.late(a, v.x, v.z, p);
    const gx = p.x - v.x, gz = p.z - v.z, gap = Math.hypot(gx, gz);
    if (sit) Object.assign(v, real);
    else if (!held(s) && gap > 0) {
      const k = Math.min(gap, Math.min(Math.max(1.8, GUESTS[id].pace * 1.5), p.speed + gap * 1.5) * 0.05) / gap;
      const [x, z] = [v.x + gx * k, v.z + gz * k];
      // Against something they slide along it, as World.resolve lets them; at their own chair they are right beside it.
      const free = p.sit || room(v.x, v.z) <= 0.2 ? [x, z] : [[x, z], [x, v.z], [v.x, z]].find(([a, b]) => room(a, b) > 0.2);
      if (free) [v.x, v.z] = free;
    }
    each?.(s, v, real);
  }
  return v;
}
const says = (on) => partyPeople.hear({ at: 'sparrenhof-party', s: { p: [], ms: on ? 0 : -1, g: [partyPeople.clock.at(T), on ? 0 : HOLD] } });
const begin = (t) => { partyPeople.clear(); T = t; says(true); };

test('held up for some seconds, wherever: they come after through the doors, and are where they should be', () => {
  let t = 1e6;
  for (const g of GUESTS) for (const [at, long] of [[0.1, 3], [0.2, 5], [0.45, 7], [0.7, 5]]) {
    begin((t += 1e5));
    const from = g.start + 3.4 + g.walk * at;
    let off = 0;
    const v = walk(g.id, from + long + 25, (s) => s > from && s < from + long, (s, w, p) => { if (s < from + long) off = Math.max(off, Math.hypot(w.x - p.x, w.z - p.z)); });
    assert.ok(off > 1 || at > 0.6, `guest ${g.id} was behind: ${off.toFixed(1)} m`);
    assert.ok(Math.hypot(v.x - g.at[0], v.z - g.at[1]) < 0.05, `guest ${g.id}, held ${long} s at ${at}: ends ${Math.hypot(v.x - g.at[0], v.z - g.at[1]).toFixed(1)} m from their place`);
  }
});

test('it stops while they are late: they wait for the others to come back, and sit down at their own table', () => {
  let t = 2e7;
  for (const g of GUESTS) {
    begin((t += 2e5));
    const from = g.start + 3.4 + g.walk * 0.4, over = from + 6;
    let said = false, back = 0;
    const v = walk(g.id, over + HOLD / 1000 + ALL / 1000 + 25, (s) => s > from && s < from + 6.5, (s) => {
      if (s >= over && !said) says(false), (said = true);
      back = s;
    });
    assert.ok(back > over && Math.hypot(v.x - g.seat[0], v.z - g.seat[1]) < 0.05, `guest ${g.id} ends ${Math.hypot(v.x - g.seat[0], v.z - g.seat[1]).toFixed(1)} m from their chair`);
  }
});

test('called over by somebody who dances while they are late: first through the door, then to them; and never held at their own place', () => {
  let t = 4e7;
  for (const g of GUESTS) for (const late of [0, 7]) {
    begin((t += 1e5));
    const from = g.start + 3.4 + g.walk * 0.5, to = [FLOOR.x + 0.9, FLOOR.z + 0.4];
    let told = false;
    const v = walk(g.id, ALL / 1000 + 25, (s) => late && s > from && s < from + late, (s) => {
      if (s > ALL / 1000 - 5 && !told) (told = true), partyPeople.hear({ at: FLOOR.id, s: { p: [['you', 1, to[0] * 100 + 70, to[1] * 100, 0, 0, g.id, to[0] * 100, to[1] * 100]] } });
    });
    assert.ok(Math.hypot(v.x - to[0], v.z - to[1]) < 0.05, `guest ${g.id}, ${late} s late: ${Math.hypot(v.x - to[0], v.z - to[1]).toFixed(1)} m from who called`);
  }
});

test('who is on time is left alone, and who is much too far off is put in place as before', () => {
  const g = GUESTS[3], a = { g, x: 0, z: 0, gone: 6, come: 0 }, p = { x: g.pts[20][0], z: g.pts[20][1], speed: 1, hx: 1, hz: 0 }, was = { ...p };
  assert.equal(partyPeople.late(a, p.x + 0.8, p.z, p), false);
  assert.equal(a.come, 6);
  assert.equal(partyPeople.late(a, p.x + 40, p.z, p), false);
  assert.deepEqual(p, was);
});
