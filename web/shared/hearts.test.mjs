// The hearts to find (hearts.mjs, hearts.json): what one gives, how they lie over the map and come back elsewhere, and that
// the list keeps to what it was made by (tools/hearts.mjs): at nobody's home, off the road, away from the school.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { arenaPlaces, HOW, rules } from '../../tools/hearts.mjs';
import { HEARTS, Hearts, heal, soak } from './hearts.mjs';
import { makeTerrain } from './terrain.mjs';

/** A dice that throws the same every time. */
const dice = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
/** Sixty places on a grid of 150 m, and near three starts a few more. */
const PLACES = [
  ...Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, x: 1000 + (i % 10) * 150, y: 0, z: Math.floor(i / 10) * 150 })),
  ...[0, 1, 2, 3, 4].map((i) => ({ id: `c${i}`, x: i * 20, y: 0, z: 0, by: 'church' })),
  ...[0, 1, 2].map((i) => ({ id: `h${i}`, x: i * 40, y: 0, z: 600, by: 'house' })),
  ...[0, 1].map((i) => ({ id: `s${i}`, x: i * 30, y: 0, z: 1200, by: 'sparrenhof' })),
];
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (h, i) => h.places[i];
const count = (h, by) => [...h.lying].filter((i) => at(h, i).by === by).length;

test('a heart gives 25 health; what is over a whole health goes on top, to 150 in all', () => {
  assert.deepEqual(heal(40), { hp: 65, extra: 0 });
  assert.deepEqual(heal(90), { hp: 100, extra: 15 });
  assert.deepEqual(heal(100), { hp: 100, extra: 25 });
  assert.deepEqual(heal(100, 40), { hp: 100, extra: 50 });
  assert.equal(heal(100, 50), null, 'nothing to gain: it stays for someone else');
  assert.equal(heal(0), null, 'not for who is down');
  assert.deepEqual(heal(60, 30), { hp: 85, extra: 30 }, 'what was on top stays');
  // In Zombies: to a whole health and no further.
  assert.deepEqual(heal(90, 0, 0), { hp: 100, extra: 0 });
  assert.equal(heal(100, 0, 0), null);
  // However many: never past 150.
  let s = { hp: 1, extra: 0 };
  for (let i = 0; i < 20; i++) s = heal(s.hp, s.extra) ?? s;
  assert.deepEqual(s, { hp: HEARTS.whole, extra: HEARTS.extra });
});

test('the extra goes first when you are hurt', () => {
  assert.deepEqual(soak(25, 10), { extra: 15, left: 0 });
  assert.deepEqual(soak(25, 40), { extra: 0, left: 15 });
  assert.deepEqual(soak(0, 40), { extra: 0, left: 40 });
  assert.deepEqual(soak(undefined, 40), { extra: 0, left: 40 }, 'someone who never had any');
  assert.deepEqual(soak(25, -5), { extra: 25, left: -5 });
});

test('24 lie at a time, some near every start, the rest all over', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const h = new Hearts(PLACES, dice(seed));
    h.fill();
    assert.equal(h.lying.size, HEARTS.up);
    for (const [by, n] of Object.entries(HEARTS.easy)) assert.ok(count(h, by) >= n, `${by}: ${count(h, by)}`);
    const list = [...h.lying].map((i) => at(h, i)).filter((p) => !p.by);
    const next = list.map((p) => Math.min(...list.filter((q) => q !== p).map((q) => far(p, q))));
    assert.ok(next.reduce((a, d) => a + d, 0) / next.length > 170, 'no heap of them');
  }
  // A list shorter than that: all of them, once.
  const few = new Hearts(PLACES.slice(0, 5), dice(1));
  assert.equal(few.fill().length, 5);
});

test('a taken one comes back after four minutes, 80 m or more away', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const h = new Hearts(PLACES, dice(seed));
    h.fill();
    const i = [...h.lying][seed % HEARTS.up];
    assert.ok(h.take(i, 1000));
    assert.equal(h.take(i, 1000), false, 'once');
    assert.equal(h.lying.size, HEARTS.up - 1);
    for (const t of [1000, 60_000, 1000 + HEARTS.backMs - 1]) assert.deepEqual(h.tick(t), { on: [], off: [] });
    const { on, off } = h.tick(1000 + HEARTS.backMs);
    assert.deepEqual([on.length, off.length], [1, 0]);
    assert.ok(far(at(h, on[0]), at(h, i)) >= HEARTS.apart, `${far(at(h, on[0]), at(h, i))}`);
    assert.equal(h.lying.size, HEARTS.up);
  }
});

test('waiting where one was does not pay: it takes many times longer than walking to the next', () => {
  // Somebody stands at one place all the time and takes whatever comes there.
  for (const seed of [2, 5, 9]) {
    const h = new Hearts(PLACES, dice(seed));
    h.fill();
    const spot = PLACES[33];
    let got = 0;
    for (let t = 0; t < 3600_000; t += 1000) {
      h.tick(t, [spot]);
      const i = h.touched(spot.x, 0, spot.z);
      if (i >= 0 && h.take(i, t)) got++;
    }
    assert.ok(got <= 2, `${got} in an hour`);
  }
});

test('none comes up before your eyes, unless there is nowhere else', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const h = new Hearts(PLACES, dice(seed));
    const people = [PLACES[0], PLACES[25], PLACES[44]];
    h.fill(people);
    let now = 0;
    for (let k = 0; k < 40; k++) {
      const i = [...h.lying][k % HEARTS.up];
      h.take(i, now);
      now += HEARTS.backMs;
      for (const j of h.tick(now, people).on) assert.ok(people.every((p) => far(p, at(h, j)) > HEARTS.away), `${at(h, j).id}`);
    }
  }
  const one = new Hearts([PLACES[0]], dice(1));
  assert.deepEqual(one.fill([PLACES[0]]), [0]);
});

test('near a start one lies again four minutes after the last was taken there, from where nobody comes', () => {
  const h = new Hearts(PLACES, dice(4));
  h.fill();
  // All of those at the church are taken within a minute.
  for (const i of [...h.lying]) if (at(h, i).by === 'church') h.take(i, 60_000);
  assert.equal(count(h, 'church'), 0);
  let now = 60_000;
  for (let k = 0; k < 6; k++) h.tick((now += 1000));
  assert.equal(count(h, 'church'), 0, 'not at once: standing there would pay');
  now = 60_000 + HEARTS.backMs;
  const seen = [];
  for (let k = 0; k < 12; k++) seen.push(h.tick((now += 1000)));
  assert.ok(count(h, 'church') >= HEARTS.easy.church, `${count(h, 'church')}`);
  assert.equal(h.lying.size, HEARTS.up, 'and no more in all');
  for (const { on, off } of seen) for (const [k, i] of off.entries()) assert.ok(far(at(h, i), at(h, on[k])) >= HEARTS.apart, 'not one that moved a few steps');
});

test('taken by walking into it, near enough across and up and down', () => {
  const h = new Hearts([{ id: 'roof', x: 10, y: 9, z: 20, roof: 1 }], dice(1));
  h.fill();
  assert.equal(h.touched(10.8, 9, 20.5), 0);
  assert.equal(h.touched(10, 9.9, 20), 0, 'jumping');
  assert.equal(h.touched(11.3, 9, 20), -1, 'beside it');
  assert.equal(h.touched(10, 5, 20), -1, 'under the roof');
  assert.equal(h.touched(10, 12, 20), -1, 'flying over');
  h.take(0, 0);
  assert.equal(h.touched(10, 9, 20), -1, 'gone');
});

const { places } = JSON.parse(readFileSync(new URL('./hearts.json', import.meta.url), 'utf8'));

test('the list: enough of them, everywhere, and every one keeps the rules it was made by', () => {
  assert.ok(places.length >= 54, `${places.length}`);
  assert.equal(new Set(places.map((p) => p.id)).size, places.length);
  const R = rules();
  for (const p of places) {
    assert.ok(p.how in HOW, p.id);
    assert.deepEqual(R.faults(p), [], p.id);
    assert.equal(!!p.roof, p.how === 'roof', p.id);
  }
  for (const [i, a] of places.entries()) for (const b of places.slice(i + 1)) assert.ok(R.apart(a, b), `${a.id} and ${b.id}`);
  const xs = places.map((p) => p.x), zs = places.map((p) => p.z);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 2000 && Math.max(...zs) - Math.min(...zs) > 1900, 'over the whole map');
  assert.ok(places.filter((p) => p.roof).length >= 7, 'on the roofs too');
});

test('the list: on the ground, or up where only a roof is', () => {
  const terrain = makeTerrain(JSON.parse(readFileSync(new URL('./terrain.json', import.meta.url), 'utf8')));
  const { ground } = JSON.parse(readFileSync(new URL('../src/data/house_shell.json', import.meta.url), 'utf8'));
  for (const p of places) {
    const up = p.y - ground - terrain.height(p.x, p.z);
    assert.ok(p.roof ? up > 2 : Math.abs(up) < 0.8, `${p.id}: ${up.toFixed(2)} m over the ground`);
  }
});

test('the list: more near a start than lie there at once, and some inside every Zombies place in the village', () => {
  for (const [by, n] of Object.entries(HEARTS.easy)) assert.ok(places.filter((p) => p.by === by).length > n, by);
  assert.ok(places.every((p) => !p.by || p.by in HEARTS.easy));
  for (const [id, list] of arenaPlaces(places)) assert.ok(list.length >= 2, `${id}: ${list.map((p) => p.id)}`);
});
