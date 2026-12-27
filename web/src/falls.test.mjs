// Down from a roof on the page (src/player.ts) and as the server tells it from the positions the page sends
// (shared/falls.mjs FallWatch): the real player falls, jumps, runs and climbs here, twenty times a second its place goes
// out as main.ts sends it, and both must come to the same height.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';
import { RUN_FACTOR } from '../shared/pace.mjs';
import { DROP, dropStep, roomToOpen } from '../shared/parachute.mjs';
import { FALL, FallWatch, ROLL } from '../shared/falls.mjs';
import { makeTerrain } from '../shared/terrain.mjs';
import { guided, raisedAt } from '../shared/bigRamp.mjs';
import { trailAt } from '../shared/trail.mjs';
import { ViewMotion } from './viewMotion.ts';
import * as FOOT from './footMove.ts';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
function load(file, deps, names) {
  const src = read(file).replace(/^import[^;]*;\s*$/gm, '').replace(/^export (?=(class|function|const|interface|type) )/gm, '');
  return new Function(...Object.keys(deps), `${stripTypeScriptTypes(src, { mode: 'transform' })}\nreturn { ${names.join(', ')} };`)(...Object.values(deps));
}
const terrain = makeTerrain(JSON.parse(read('../shared/terrain.json')));
const { RoofField, climb } = load('./world/roofField.ts', {}, ['RoofField', 'climb']);
const { World } = load('./world/collision.ts', { terrain, trailAt, guided, raisedAt, RoofField, climb }, ['World']);
const { Player, FASTEST } = load('./player.ts', { THREE, RUN_FACTOR, DROP, dropStep, roomToOpen, FLOAT: 1.35, wetGround: () => null, ViewMotion, ...FOOT }, ['Player', 'FASTEST']);

const NONE = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, sprint: false, jumpPressed: false, jumpHeld: false, downHeld: false };
const RUN = { ...NONE, moveY: 1, sprint: true };
const camera = new THREE.PerspectiveCamera();
const G = new Player(new World([], 0), { x: 0, z: 14, yaw: 0 }).feet;
/** A flat roof of 8 by 8 m, `high` m up; its edge at z 10, open ground beyond (towards -z). */
const roof = (high, more = []) => new World([{ m: 'concrete', y0: G - 2, y1: G + high, p: [[[-4, 10], [4, 10], [4, 18], [-4, 18]]] }, ...more], 0);

/** Plays `s` seconds at `fps` (or a function: how long the next picture takes, ms) with `input(t)`: what the page's landing says and what the server makes of it. */
function play(world, fps, s, input, start = {}) {
  const p = new Player(world, { x: 0, z: 14, yaw: 0 });
  p.canFly = !!start.fly;
  p.place(start.x ?? 0, start.z ?? 14, start.feet ?? G, 0, 0);
  const watch = new FallWatch();
  const page = [], server = [];
  let top = -Infinity;
  p.onLand = (speed, fallen) => {
    page.push(fallen);
    assert.ok(speed <= FALL.top + 1e-6, `never faster down: ${speed}`);
  };
  let sent = -1, clock = 1000.4;
  for (let t = 0, took; t < s; t += took) {
    took = typeof fps === 'function' ? fps(t) / 1000 : 1 / fps;
    const dt = Math.min(took, 0.05); // main.ts
    p.update(dt, input(t, p), camera, took - dt);
    clock += took * 1000;
    top = Math.max(top, p.feet);
    if (clock - sent < 46) continue;
    sent = clock;
    const f = watch.feed(Math.round(clock), Math.round(p.feet * 100) / 100);
    if (f) server.push(f.height);
  }
  return { p, page: page.filter((m) => m > FALL.free), server: server.filter((m) => m > FALL.free), heard: page, top };
}

test('nobody falls faster than the shared number says', () => {
  assert.equal(FASTEST, FALL.top);
});

test('a page sends its place in the rhythm the watch counts on (falls.mjs moved)', () => {
  // One every 50 ms while they move, 4 ms early at most, and after a late one so much sooner, 25 ms at most.
  const main = read('./main.ts');
  assert.match(main, /const every = changed \|\| sent\.moved \|\| now < sent\.quick \? 50 : 300;/);
  assert.match(main, /now - sent\.at >= every - 4\)/);
  assert.match(main, /at: Math\.max\(sent\.at \+ every, now - 25\)/);
});

test('off a roof at a run: the page and the server count the same metres, at any frame rate', () => {
  for (const high of [3.6, 5, 7.5, 9, 12, 20, 30]) for (const fps of [24, 30, 60, 144, 240]) {
    const { page, server } = play(roof(high), fps, 5, () => RUN, { feet: G + high });
    assert.equal(page.length, 1, `${high} m, ${fps}`);
    assert.ok(Math.abs(page[0] - high) < 0.12, `the page: ${page[0].toFixed(2)} for ${high} m at ${fps}`);
    assert.equal(server.length, 1, `the server, ${high} m at ${fps}: ${server}`);
    assert.ok(Math.abs(server[0] - page[0]) < 0.25, `${server[0].toFixed(2)} and ${page[0].toFixed(2)} at ${fps}`);
  }
});

test('a slow page, pictures of 30 to 150 ms all mixed: as fast as the world, and the server counts what the page does', () => {
  let seed = 7;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const [least, most] of [[30, 70], [45, 90], [30, 150], [100, 240]]) for (const high of [most < 100 ? 3.8 : 5, 6.5, 9, 13.4]) for (let n = 0; n < 12; n++) {
    let left = 0, landed = 0;
    const { page, server } = play(roof(high), () => least + rand() * (most - least), 9, (t, p) => {
      if (p.feet < G + high - 0.01) left ||= t;
      if (left && p.feet < G + 0.01) landed ||= t;
      return RUN;
    }, { feet: G + high });
    assert.equal(page.length, 1);
    assert.ok(Math.abs(landed - left - Math.sqrt((2 * high) / 9.81)) < 0.05 + most / 500, `${high} m in ${(landed - left).toFixed(2)} s at ${least} to ${most} ms`);
    assert.equal(server.length, 1, `${high} m, pictures of ${least} to ${most} ms: the server counts one`);
    assert.ok(Math.abs(server[0] - page[0]) < 0.35, `${server[0].toFixed(2)} for ${page[0].toFixed(2)} at ${least} to ${most} ms`);
  }
});

test('and along the same way: a running jump off a roof comes as far, its metres counted from its top, and the parachute opens', () => {
  let seed = 3;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const leap = (pictures, base) => {
    let jumped = false, z = NaN;
    const r = play(roof(16), pictures, 12, (t, p) => {
      if (base) p.base = () => (p.opened ??= p.feet - G) > 0;
      if (p.feet < G + 0.01 && Number.isNaN(z)) z = p.z; // the first picture on the ground
      const press = !jumped && p.z < 10.4 && p.z > 9;
      jumped ||= press;
      return { ...RUN, jumpPressed: press || (!!base && p.vy < -1) };
    }, { feet: G + 16 });
    return { ...r, z };
  };
  const fast = leap(120);
  assert.ok(fast.z < 5, `${fast.z}`);
  for (const [least, most] of [[30, 70], [50, 120], [100, 240]]) for (let n = 0; n < 10; n++) {
    const slow = leap(() => least + rand() * (most - least));
    assert.ok(Math.abs(slow.z - fast.z) < 0.45, `${least} to ${most} ms: comes down at ${slow.z.toFixed(2)}, not ${fast.z.toFixed(2)}`);
    assert.ok(slow.server.length === 1 && Math.abs(slow.server[0] - slow.page[0]) < 0.4, `${least} to ${most} ms: ${slow.server} for ${slow.page}`);
    const under = leap(() => least + rand() * (most - least), true);
    assert.ok(under.p.opened > 12.4, `${least} to ${most} ms: opened at ${under.p.opened}`);
  }
});

test('one long hitch in the middle: you hang still over it, and never more than the page counted', () => {
  for (const hitch of [260, 300, 600, 2000]) {
    let was = 0, held = 0;
    const { page, server } = play(roof(9), (t) => (Math.abs(t - 2.6) < 0.009 ? hitch : 16.7), 9, (t, p) => {
      held = Math.max(held, was - p.feet);
      was = p.feet;
      return t < 1.4 ? NONE : RUN;
    }, { feet: G + 9, z: 12 });
    assert.equal(page.length, 1);
    assert.ok(held < 0.8, `${hitch} ms: ${held.toFixed(2)} m in one picture`);
    assert.ok(server.length === 1 && server[0] < page[0] + 0.1 && server[0] > 5, `${hitch} ms: ${server} for ${page}`);
  }
});

test('jumping off counts from the top of the jump', () => {
  const jump = (t, p) => ({ ...RUN, jumpPressed: p.z < 11 && p.z > 10.6, jumpHeld: p.z < 11 && p.feet > G + 5 });
  const { page, server } = play(roof(6), 60, 5, jump, { feet: G + 6 });
  assert.ok(page[0] > 6.3 && page[0] < 6.65, `${page}`);
  assert.ok(Math.abs(server[0] - page[0]) < 0.2, `${server}`);
});

test('from ledge to ledge: each way down counts by itself, a drop of a storey costs nothing', () => {
  const steps = [0, 1, 2].map((i) => ({ m: 'concrete', y0: G - 2, y1: G + 8.7 - 2.9 * (i + 1), p: [[[-4, 7 - 3 * i], [4, 7 - 3 * i], [4, 10 - 3 * i], [-4, 10 - 3 * i]]] }));
  const { page, server, heard, p } = play(roof(8.7, steps), 60, 6, () => ({ ...NONE, moveY: 1 }), { feet: G + 8.7 });
  assert.ok(p.feet < G + 0.2, 'down');
  assert.ok(heard.length >= 3, 'three landings');
  assert.deepEqual([page, server], [[], []]);
});

test('down stairs and down a steep roof at a run: nothing', () => {
  const stairs = Array.from({ length: 48 }, (_, i) => ({ m: 'concrete', y0: G - 2, y1: G + 9 - 0.1875 * (i + 1), p: [[[-4, 10 - 0.25 * (i + 1)], [4, 10 - 0.25 * (i + 1)], [4, 10 - 0.25 * i], [-4, 10 - 0.25 * i]]] }));
  const down = play(roof(9, stairs), 60, 5, () => RUN, { feet: G + 9 });
  assert.ok(down.p.feet < G + 0.2);
  assert.deepEqual([down.page, down.server], [[], []]);
  for (const slope of [30, 45, 55]) {
    const world = roof(0.01);
    const k = Math.tan((slope * Math.PI) / 180);
    const len = 9 / k;
    world.roofs.add([-4, G + 9, 10, 4, G + 9, 10, 4, G, 10 - len, -4, G + 9, 10, 4, G, 10 - len, -4, G, 10 - len], G - 2);
    const r = play(world, 60, 6, () => RUN, { z: 9.9, feet: G + 9 });
    assert.ok(r.p.feet < G + 0.2, `${slope}: down at ${(r.p.feet - G).toFixed(2)}`);
    assert.deepEqual([r.page, r.server], [[], []], `${slope} degrees`);
  }
});

test('let go of flying: the way down costs nothing, the next fall does', () => {
  const { page, p, top } = play(roof(9), 60, 5, (t, q) => ({ ...NONE, jumpHeld: t < 2.4, downHeld: q.flying && t > 2.6 }), { z: 4, fly: true });
  assert.ok(top > G + 4.5 && !p.flying && p.feet < G + 0.1, `up ${(top - G).toFixed(1)} m and down`);
  assert.deepEqual(page, []);
});

test('down past a roof and into its slope: that is the landing', () => {
  // A house whose roof falls towards you, a little lower than the one you run off: at 3 to 4 m down you meet its slope.
  const world = roof(9);
  const eaves = G + 4.2, ridge = G + 7.2;
  world.roofs.add([-4, eaves, 8.9, 4, eaves, 8.9, 4, ridge, 5.9, -4, eaves, 8.9, 4, ridge, 5.9, -4, ridge, 5.9], G - 2);
  for (const fps of [30, 60, 144]) {
    // Walking on over the other roof, and with the jump key pressed all the way: that spares nobody the landing.
    for (const jump of [false, true]) {
      const { page, server, p } = play(world, fps, 2.6, (t, q) => (q.feet > G + 8.9 ? RUN : { ...NONE, moveY: 1, jumpPressed: jump }), { feet: G + 9 });
      const what = `${fps}, ${jump ? 'jumping on' : 'walking on'}: the page ${page}, the server ${server}`;
      assert.ok(p.feet > G + 4, `on the other roof: ${(p.feet - G).toFixed(2)}`);
      assert.equal(page.length, 1, what);
      assert.ok(page[0] > 3.2 && page[0] < 4.2, what);
      assert.equal(server.length, 1, what);
      assert.ok(Math.abs(page[0] - server[0]) < 0.5, what);
    }
  }
});

test('put somewhere on the way down: counted from there', () => {
  let moved = false;
  const { page } = play(roof(0.5), 60, 4, (t, p) => {
    if (!moved && p.feet < G + 6) (moved = true), p.place(8, 4, G + 5, 0, 0);
    return NONE;
  }, { z: 4, feet: G + 12 });
  assert.equal(page.length, 1);
  assert.ok(Math.abs(page[0] - 5) < 0.1, `${page}`);
});

/** A rail of `top` m along the roof's edge, 5 cm thick; `cover`: a low wall of 0.6 m, 0.3 m wide, on its inside. */
const railed = (high, cover = false) => roof(high, [
  { m: 'steel', y0: G + high, y1: G + high + 1.06, p: [[[-4, 10], [4, 10], [4, 10.05], [-4, 10.05]]] },
  ...(cover ? [{ m: 'steel', y0: G + high, y1: G + high + 0.61, p: [[[-4, 10.05], [4, 10.05], [4, 10.35], [-4, 10.35]]] }] : []),
]);

test('a roof with a rail: held by it on foot, over it with the jump key, and down', () => {
  for (const cover of [false, true]) {
    const world = railed(8, cover);
    const walk = play(world, 60, 4, () => RUN, { feet: G + 8 });
    assert.ok(walk.p.feet > G + 7.9 && walk.p.z > 10.2, `walking: held (cover ${cover})`);
    for (const [how, input] of [['standing', NONE], ['running', RUN]]) {
      let pressed = false;
      const at = cover ? 10.62 : 10.32;
      const r = play(world, 60, 5, (t, p) => {
        if (pressed || p.z > at + (how === 'running' ? 0.5 : 0)) return pressed ? NONE : RUN;
        pressed = true;
        return { ...input, jumpPressed: true, jumpHeld: true };
      }, { feet: G + 8 });
      const what = `${how}, cover ${cover}`;
      assert.ok(pressed && r.p.feet < G + 0.2 && r.p.z < 9.9, `${what}: over it and down: ${(r.p.feet - G).toFixed(2)} m up at z ${r.p.z.toFixed(2)}`);
      assert.equal(r.page.length, 1, `${what}: one fall`);
      assert.ok(r.page[0] > 8.6 && r.page[0] < 9.1, `${what}: from over the rail, ${r.page[0].toFixed(2)} m`);
      assert.ok(Math.abs(r.server[0] - r.page[0]) < 0.6, `${what}: the server has ${r.server[0]?.toFixed(2)} m, the page ${r.page[0].toFixed(2)}`);
    }
  }
});

// The landing roll (shared/falls.mjs ROLL): crouch pressed `press` s before the ground, held for `hold` s, off a roof 6 m up
// at a run. It is their own page's alone: the server counts the same metres.
let wall = 0;
const Rolls = load('./player.ts', { THREE, RUN_FACTOR, DROP, dropStep, roomToOpen, FLOAT: 1.35, wetGround: () => null, ViewMotion, ...FOOT, performance: { now: () => wall } }, ['Player', 'ROLL', 'RADIUS']);
function leap(world, fps, { press = null, hold = 0.25, after = RUN, z = 11.5, feet = G + 6, s = 4 } = {}) {
  const go = (down) => {
    wall = 5000;
    const p = new Rolls.Player(world, { x: 0, z, yaw: 0 });
    p.canFly = false;
    p.place(0, z, feet, 0, 0);
    const watch = new FallWatch();
    const out = { p, at: null, page: null, server: null, way: [] };
    p.onLand = (_speed, fallen, rolled) => {
      if (fallen > ROLL.from) Object.assign(out, { at: out.at ?? wall, page: out.page ?? { fallen, rolled } });
    };
    let sent = -1;
    for (let t = 0; t < s; t += 1 / fps) {
      wall += 1000 / fps;
      p.update(Math.min(1 / fps, 0.05), { ...(out.at === null ? RUN : after), downHeld: down(wall) }, camera);
      if (out.at !== null) out.way.push({ t: (wall - out.at) / 1000, z: p.z, feet: p.feet, rolling: p.rolling, crouching: p.crouching, eyes: p.eyeY - p.feet });
      if (wall - sent < 46) continue;
      sent = wall;
      out.server ??= watch.feed(Math.round(wall), Math.round(p.feet * 100) / 100, { t: wall });
    }
    return out;
  };
  if (press === null) return go(() => false);
  if (press === 'held') return go(() => true);
  const { at } = go(() => false);
  return go((t) => t >= at - press * 1000 - 0.5 && t < at - press * 1000 + hold * 1000);
}

test('a roll: crouch in the last third of a second, at any frame rate; the metres stay the same', () => {
  assert.deepEqual([Rolls.ROLL.late, Rolls.ROLL.from], [ROLL.late, ROLL.from]);
  const world = roof(6);
  for (const fps of [20, 30, 60, 144]) {
    for (let press = 0; press < 0.75; press += 0.03) {
      const { page, server } = leap(world, fps, { press });
      const how = `${press.toFixed(2)} s before, ${fps} pictures a second`;
      if (press > 0 && press < 0.32) assert.equal(page.rolled, true, how);
      if (press > 0.36 + 1 / fps) assert.equal(page.rolled, false, how); // (a key is read with the next picture)
      assert.ok(Math.abs(page.fallen - 6) < 0.15 && Math.abs(server.height - page.fallen) < 0.6, `${how}: ${page.fallen}, ${server.height}`);
    }
    for (const press of [null, 'held']) {
      assert.equal(leap(world, fps, { press }).page.rolled, false, `${press}, ${fps}`);
    }
  }
});

test('a tap of the key is enough', () => {
  for (const press of [0.3, 0.2, 0.1, 0.04]) assert.equal(leap(roof(6), 60, { press, hold: 0.02 }).page.rolled, true, `${press}`);
});

test('in it: on at the pace you came, low, no jump, and up again on the run in under a second', () => {
  const { way } = leap(roof(6), 60, { press: 0.2, after: { ...RUN, jumpPressed: true } });
  const inIt = way.filter((w) => w.rolling);
  assert.ok(Math.abs(inIt.at(-1).t - Rolls.ROLL.time) < 0.05, `${inIt.at(-1).t} s`);
  assert.ok(inIt.every((w, i) => i === 0 || w.rolling.k > inIt[i - 1].rolling.k));
  assert.ok(inIt.every((w) => w.crouching && Math.abs(w.feet - G) < 0.01 && Math.abs(w.rolling.yaw) < 0.01));
  const far = way[0].z - inIt.at(-1).z;
  assert.ok(far > 1.6 && far < 2.6, `${far} m`);
  const end = leap(roof(6), 60, { press: 0.2 }).way.at(-1);
  assert.ok(!end.rolling && !end.crouching && end.eyes > 1.55 && end.z < way[0].z - 5, 'running on');
});

test('a roll never goes over the next edge, nor through a wall; into nothing it is over', () => {
  const ledge = (deep) => ({ m: 'concrete', y0: G - 2, y1: G + 3, p: [[[-4, 10 - deep], [4, 10 - deep], [4, 10], [-4, 10]]] });
  for (const deep of [3, 3.4, 4, 5]) {
    const { p, way } = leap(roof(6, [ledge(deep)]), 60, { press: 0.2, after: NONE, s: 3 });
    assert.ok(way.some((w) => w.rolling), 'rolled');
    assert.ok(Math.abs(p.feet - G - 3) < 0.01, `still on a ledge ${deep} m deep: ${(p.feet - G).toFixed(2)}, landed ${(10 - way[0].z).toFixed(2)} m out`);
  }
  const wall1 = { m: 'brick', y0: G - 2, y1: G + 3, p: [[[-4, 4.6], [4, 4.6], [4, 4.9], [-4, 4.9]]] };
  const { p, way } = leap(roof(6, [wall1]), 60, { press: 0.2, after: NONE, s: 3 });
  assert.ok(way[0].z < 6.6 && p.z > 4.9 + Rolls.RADIUS - 0.01 && p.z < 5.3, `landed at ${way[0].z}, up against the wall: ${p.z}`);
});

test('put somewhere, or in the air again: no roll any more', () => {
  const { p } = leap(roof(6), 60, { press: 0.2, s: 1.75 });
  for (let i = 0; i < 200 && !p.rolling; i++) p.update(1 / 60, NONE, camera);
  p.place(0, 0, G, 0, 0);
  p.update(1 / 60, NONE, camera);
  assert.equal(p.rolling, null);
});

/** Off a roof `high` m up at a run; jump pressed `after` s after leaving it, for `hold` s. `may`: what main.ts says to a parachute there. */
function cord(high, { after = 0.5, hold = 0.05, may = () => true, fly = false, fps = 60, s = 30, cut = null, world = roof(high) } = {}) {
  const p = new Player(world, { x: 0, z: 14, yaw: 0 });
  p.canFly = fly;
  p.place(0, 11, G + high, 0, 0);
  let left = null, t = 0, was = false;
  const seen = { asked: 0, opened: null, lands: [], down: null, sinks: [] };
  p.base = () => (seen.asked++, may());
  p.onLand = (speed, fallen) => seen.lands.push({ speed, fallen });
  for (; t < s && seen.down === null; t += 1 / fps) {
    if (left === null && p.feet < G + high - 0.01) left = t;
    const held = left !== null && t - left >= after && t - left < after + hold;
    const feet = p.feet;
    p.update(1 / fps, { ...(p.chute === null && !p.flying ? RUN : NONE), jumpPressed: held && !was, jumpHeld: held }, camera);
    was = held;
    if (p.chute !== null && !seen.opened) seen.opened = { high: p.feet - G, fell: G + high - p.feet, t: t - left };
    if (seen.opened) seen.sinks.push((feet - p.feet) * fps);
    if (cut !== null && seen.opened && t - left > seen.opened.t + cut) p.cutAway();
    if (seen.lands.length || (seen.opened && p.chute === null && cut === null)) seen.down = t - left; // (under it: wherever it ends, the ground rises there)
  }
  return { p, ...seen };
}

test('jump again on the way down, high enough: your parachute opens and sets you down', () => {
  for (const high of [14, 16.15, 25, 60]) for (const fps of [30, 60, 144]) {
    const c = cord(high, { fps, after: 0.4 });
    const how = `${high} m, ${fps} pictures a second`;
    assert.equal(c.asked, 1, how);
    assert.ok(c.opened.t < 0.6 && c.opened.fell < 1.9, `${how}: opened ${c.opened.fell.toFixed(2)} m down`);
    assert.ok(c.p.chute === null && c.down > 2, `${how}: down after ${c.down} s`);
    assert.ok(c.sinks.at(-3) < 4.5, `${how}: ${c.sinks.at(-3).toFixed(1)} m/s at the end`);
    assert.ok(Math.max(...c.sinks) < DROP.jumpSink + 0.01, `${how}: never faster than the server takes a parachute to be`);
    assert.deepEqual(c.lands.filter((l) => l.fallen > FALL.free), [], `${how}: no fall`);
  }
});

test('pressed early it opens as soon as you come down fast enough; too low, on the ground or once refused it does not', () => {
  const early = cord(16.15, { after: 0.15 }); // (sooner after the edge it is still a jump off it)
  assert.ok(early.opened.t > 0.25 && early.opened.t < 0.4 && early.opened.fell < 0.8, `${early.opened.t.toFixed(2)} s`);
  for (const high of [6, 9, 11.9, 12.8]) assert.deepEqual([cord(high).opened, cord(high).asked], [null, 0], `${high} m`);
  const late = cord(16.15, { after: 1 }); // 4.9 m down by then
  assert.deepEqual([late.opened, late.asked], [null, 0]);
  const no = cord(16.15, { may: () => false });
  assert.deepEqual([no.opened, no.asked], [null, 1]);
  assert.ok(no.lands[0].fallen > 16, 'a fall like any other');
});

test('pressed over a ledge below the edge (the church’s roof walk under its platform): it opens, and you are past it', () => {
  const ledge = { m: 'concrete', y0: G - 2, y1: G + 16.15 - 3.3, p: [[[-4, 7.9], [4, 7.9], [4, 10], [-4, 10]]] };
  const c = cord(16.15, { after: 0.2, world: roof(16.15, [ledge]) });
  assert.equal(c.asked, 1);
  assert.ok(c.opened.fell < 2.9 && c.p.z < 7.9 && c.p.feet < G + 0.1 && c.p.chute === null, `${c.opened.fell.toFixed(2)} m down`);
  assert.deepEqual(c.lands.filter((l) => l.fallen > FALL.free), []);
});

/** A roof's slope under the edge: from `top` m over the ground down to `eave`, `out` m on, in steps of 0.2 m. */
const slope = (top, eave, out) => Array.from({ length: Math.round(out / 0.2) }, (_, i) => {
  const z = 10 - i * 0.2, y = top + ((eave - top) * i * 0.2) / out;
  return { m: 'concrete', y0: G - 2, y1: G + y, p: [[[-4, z - 0.2], [4, z - 0.2], [4, z], [-4, z]]] };
});

test('over a roof’s slope (the church’s own, 6 m under its roof walk, the yard 15.6 m): it opens when you are past the eave before you would be down on it', () => {
  for (const fps of [20, 30, 60, 144]) for (const after of [0.25, 0.4]) {
    const c = cord(15.6, { fps, after, world: roof(15.6, slope(9.6, 7, 3)) });
    const how = `${fps} pictures a second, after ${after} s`;
    assert.ok(c.asked === 1 && c.opened, how);
    assert.ok(c.opened.fell < 2, `${how}: opened ${c.opened.fell.toFixed(2)} m down`);
    assert.ok(c.p.z < 7 && c.p.feet < G + 0.1 && c.p.chute === null, `${how}: down in the yard at z ${c.p.z.toFixed(1)}`);
    assert.deepEqual(c.lands.filter((l) => l.fallen > FALL.free), [], `${how}: no fall`);
  }
  // A roof that goes on under you: you come down on it, a fall like any other, and nothing is asked.
  const long = cord(15.6, { world: roof(15.6, slope(9.6, 3, 10)) });
  assert.deepEqual([long.opened, long.asked], [null, 0]);
  assert.ok(long.lands[0].fallen > 5 && long.lands[0].fallen < 11, `${long.lands[0].fallen}`);
});

test('where holding jump makes you fly: a tap opens the parachute, holding on flies', () => {
  assert.ok(cord(25, { fly: true, hold: 0.1 }).opened);
  const held = cord(25, { fly: true, hold: 0.6, s: 2 });
  assert.deepEqual([held.opened, held.asked, held.p.flying], [null, 0, true]);
  assert.ok(cord(25, { fly: false, hold: 0.6 }).opened, 'with flying off at once');
});

/**
 * Off a roof of 20 m with the pictures `took` s long, and what the page sends of it, as main.ts does: twenty times a second,
 * and at once when the cord is pulled. What the server then makes of the way down (m/s, Game.baseJump).
 */
function told(took, after) {
  const p = new Player(roof(20), { x: 0, z: 14, yaw: 0 });
  p.place(0, 11, G + 20, 0, 0);
  const watch = new FallWatch();
  let pulled = false, sink = null, sent = 0, clock = 1000.4, left = null, pressed = 0;
  p.base = () => (pulled = true);
  for (let t = 0; t < 3 && sink === null; t += took) {
    if (left === null && p.feet < G + 19.99) left = t;
    const dt = Math.min(took, 0.05);
    clock += took * 1000;
    p.update(dt, { ...RUN, jumpPressed: left !== null && t - left > after - 0.001 && !pressed++ }, camera, took - dt);
    if (!pulled && clock - sent < 46) continue;
    sent = Math.max(sent + 50, clock - 25);
    watch.feed(Math.round(clock), Math.round(p.feet * 100) / 100);
    if (pulled) sink = watch.sinking();
  }
  return sink;
}

test('the picture in which the parachute opens goes on down too: the server sees a fall, at any frame rate', () => {
  // Before, that one picture stood still in the air: at 30 pictures a second and fewer the server saw nobody fall, and said no.
  for (const fps of [240, 144, 60, 40, 30, 25, 20, 15, 10, 7, 5]) for (let k = 0; k < 6; k++) {
    const sink = told(1 / fps, 0.2 + k * 0.07);
    assert.ok(sink > 1.5 * 1.2, `${fps} pictures a second, pressed after ${(0.2 + k * 0.07).toFixed(2)} s: ${sink?.toFixed(2)} m/s`);
  }
});

test('taken away again (the server\'s no): on down, and the fall counts from the roof', () => {
  const c = cord(16.15, { cut: 0.1 });
  assert.ok(c.opened && c.p.chute === null);
  assert.equal(c.lands.length, 1);
  assert.ok(Math.abs(c.lands[0].fallen - 16.15) < 0.1, `${c.lands[0].fallen}`);
  // The key again and again on the way down: no other one before you have stood. (Each would brake you until the server's next no.)
  const q = new Player(roof(30), { x: 0, z: 14, yaw: 0 });
  q.place(0, 11, G + 30, 0, 0);
  let asked = 0, fell = 0;
  q.base = () => (asked++, true);
  q.onLand = (speed, fallen) => (fell ||= fallen > FALL.free ? fallen : 0);
  for (let i = 0; i < 600 && !fell; i++) {
    q.update(1 / 60, { ...RUN, jumpPressed: i % 4 === 0 && q.feet < G + 29 }, camera);
    if (q.chute !== null) q.cutAway();
  }
  assert.equal(asked, 1);
  assert.ok(Math.abs(fell - 30) < 0.1, `${fell}`);
  q.update(1 / 60, NONE, camera);
  q.place(0, 11, G + 30, 0, 0);
  for (let i = 0; i < 90 && q.chute === null; i++) q.update(1 / 60, { ...RUN, jumpPressed: q.feet < G + 29 }, camera);
  assert.equal(asked, 2, 'on the next way down it opens again');
  const p = new Player(roof(16), { x: 0, z: 14, yaw: 0 });
  const before = JSON.stringify([p.x, p.feet, p.chute]);
  p.cutAway();
  assert.equal(JSON.stringify([p.x, p.feet, p.chute]), before, 'without one: nothing');
});
