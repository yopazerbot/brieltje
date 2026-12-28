// The helicopter's instruments and controls as numbers (world/heliReadings.ts): the hands point where the faces are
// painted, what isn't a number does no harm, and the stick, the lever and the pedals follow how the machine really flies
// (shared/heli.mjs, flown here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIALS, controlsFor, ease, glassRain, handAt, heading, insideSkin, panelLight, values } from './heliReadings.ts';
import { HELI, heliStart, heliStep } from '../../shared/heli.mjs';

const still = heliStart({ x: 0, y: 0, z: 0, yaw: 0 });
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

test('a hand goes from one end of its dial to the other and stops there', () => {
  for (const [name, d] of Object.entries(DIALS)) {
    assert.ok(near(handAt(d, d.from), d.a0) && near(handAt(d, d.to), d.a1), name);
    assert.ok(near(handAt(d, d.from - 99), d.a0) && near(handAt(d, d.to + 99), d.a1), `${name}: no further than its ends`);
    assert.ok(near(handAt(d, NaN), d.a0), `${name}: not a number`);
    assert.ok(d.a1 - d.a0 < 2 * Math.PI, `${name}: no place on it means two things`);
    assert.ok(Number.isInteger((d.to - d.from) / d.step) && Number.isInteger(d.step / d.minor), `${name}: its numbers fall on its strokes`);
  }
  assert.ok(near(handAt(DIALS.climb, 0), -Math.PI / 2), 'no climb: the hand lies to the left');
  assert.ok(handAt(DIALS.climb, 3) > -Math.PI / 2, 'climbing: it goes up');
});

test('the dials hold what the machine can do', () => {
  assert.ok(HELI.V_CAP * 3.6 < DIALS.speed.to);
  assert.ok(HELI.CLIMB_MAX <= DIALS.climb.to && HELI.SINK <= -DIALS.climb.from);
  const flat = values(still);
  assert.deepEqual([flat.speed, flat.height, flat.climb, flat.rotor, flat.power], [0, 0, 0, 0, 0]);
  const fast = values({ ...still, vx: 30, vz: -40, vy: 2, h: 80, rotor: 1, coll: 1 });
  assert.ok(near(fast.speed, 180) && fast.height === 80 && fast.climb === 2 && fast.rotor === 100 && fast.power > 80 && fast.power <= DIALS.power.to);
  assert.equal(fast.fuel, flat.fuel, 'the fuel stays full');
});

test('the heading: nought to the north, a quarter on to the east', () => {
  const north = { x: 0, z: -1 };
  assert.ok(near(heading(0, north), 0));
  assert.ok(near(heading(-Math.PI / 2, north), 90), 'a turn to the right counts up');
  assert.ok(near(heading(Math.PI / 2, north), 270));
  assert.ok(near(heading(0.3, { x: -Math.sin(0.3), z: -Math.cos(0.3) }) % 360, 0, 1e-6), "the game's own north");
});

test('flown forward, up and round: the stick, the lever and the pedals go with it', () => {
  const env = { ground: () => 0, ceiling: 300 };
  const s = heliStart({ x: 0, y: 0, z: 0, yaw: 0 });
  const fly = (input, seconds) => {
    for (let i = 0; i < seconds * 60; i++) heliStep(s, input, env, 1 / 60);
    return controlsFor(s);
  };
  assert.deepEqual(controlsFor(s), { fwd: 0, side: 0, lift: 0, pedal: -0 });
  const up = fly({ lift: 1 }, 12);
  assert.ok(up.lift > 0.3 && s.h > 5, `the lever is up in a climb (${up.lift})`);
  const ahead = fly({ fwd: 1 }, 1.2);
  assert.ok(ahead.fwd > 0.3, `the stick is forward (${ahead.fwd})`);
  fly({}, 8);
  const right = fly({ turn: 1 }, 0.6);
  assert.ok(right.pedal > 0.4, `the right pedal (${right.pedal})`);
  for (const c of [up, ahead, right]) for (const v of Object.values(c)) assert.ok(v >= -1 && v <= 1);
  assert.equal(controlsFor({ ...s, pitch: NaN }).fwd, -1, 'never out of its throw');
});

test('a hand gets there without a jump, whatever the frame', () => {
  let a = 0;
  for (let i = 0; i < 60; i++) a = ease(a, 1, 1 / 60, 6);
  assert.ok(near(a, ease(0, 1, 1, 6), 1e-9), 'the same after a second at any frame rate');
  assert.equal(ease(0.4, 1, 0, 6), 0.4);
  assert.equal(ease(0.4, 1, -1, 6), 0.4);
});

test('rain on the glass: lying and running down at a stand, driven along it at speed, gone when dry', () => {
  assert.deepEqual(Object.values(glassRain(0, 0, 40)).slice(0, 3), [0, 0, 0]);
  const stand = glassRain(1, 1, 0);
  const cruise = glassRain(1, 1, 45);
  assert.ok(stand.running === 1 && stand.driven === 0 && stand.lying === 1);
  assert.ok(cruise.driven === 1 && cruise.running === 0 && cruise.lying < 0.2 && cruise.along > 3 * stand.down);
  let last = 0;
  for (let v = 0; v <= 60; v += 2) {
    const g = glassRain(0.7, 1, v);
    assert.ok(near(g.running + g.driven, 0.7), 'as much water at any speed');
    assert.ok(g.driven >= last);
    last = g.driven;
  }
  assert.ok(glassRain(0, 1, 0).lying > 0 && glassRain(0, 1, 0).running === 0, 'after a shower drops stay on the glass');
});

test("the panel's light: its screens bright by day, soft at night, and the cabin never without light", () => {
  const day = panelLight(0);
  const night = panelLight(1);
  assert.ok(day.screens > night.screens && night.screens > 0.2);
  assert.ok(night.marks > day.marks && night.cabin > 0.9 && day.cabin > 0);
  assert.deepEqual(panelLight(NaN), day);
});

// The cabin's file (tools/heli_cabin.py) against what the game asks of it.
const file = readFileSync(new URL('../../public/models/helicopter_cabin.glb', import.meta.url));
const doc = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
const cabin = doc.nodes.find((n) => n.extras?.moves).extras;
const manifest = JSON.parse(readFileSync(new URL('../../../docs/helicopter/manifest.json', import.meta.url), 'utf8'));
const node = (n) => manifest.nodes[n].position;
const close = (a, b, e = 1e-4) => a.every((v, i) => Math.abs(v - b[i]) < e);

test("the cabin's file: every part the game moves or lights is in it, a hand for every dial, within its size", () => {
  const names = doc.meshes.map((m) => m.name);
  for (const part of ['Body_Grain', 'Body_Cloth', 'Body_Metal', 'Body_Keys', 'Body_ScreenP', 'Body_ScreenC', 'Seats_Grain', 'Seats_Cloth', 'Pane_Glass', 'Card_Keys', 'Cyclic_Grain', 'Collective_Grain', 'PedalL_Metal', 'PedalR_Metal']) assert.ok(names.includes(part), part);
  for (const dial of Object.keys(DIALS)) {
    assert.ok(names.includes(`Needle_${dial}_Keys`), dial);
    assert.ok(Math.abs(Math.hypot(...cabin.moves[`Needle_${dial}`].axis) - 1) < 1e-3, `${dial}: its hand turns about a line of length one`);
    assert.equal(cabin.atlas[dial][2], cabin.atlas[dial][3], `${dial}: its face is round`);
  }
  assert.ok(names.every((n) => /^(Body|Seats|Pane|Card|Cyclic|Collective|Pedal[LR]|Needle_\w+)_(Grain|Cloth|Metal|Keys|ScreenP|ScreenC|Glass)$/.test(n)), 'nothing without a material of its own');
  const triangles = doc.meshes.reduce((n, m) => n + doc.accessors[m.primitives[0].indices].count / 3, 0);
  assert.ok(triangles < 130000 && file.length < 3_600_000, `${triangles} triangles, ${file.length} bytes`);
  for (const [name, [x, y, w, h]] of Object.entries(cabin.atlas)) assert.ok(x >= 0 && y >= 0 && x + w <= 1 && y + h <= 1, name);
});

test("the cabin's controls turn where the outside model's do, and the lever is held at the same spot", () => {
  assert.ok(close(cabin.moves.Cyclic.at, node('Stick_Cyclic')) && close(cabin.moves.Collective.at, node('Stick_Collective')));
  assert.ok(close(cabin.moves.Collective.grip, node('Grip_Collective')));
  const [a, b] = [cabin.moves.Cyclic.grip, node('Grip_Cyclic')];
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.14, 'the stick stands a little nearer, no more');
});

test("what is inside the machine's skin and what isn't", () => {
  const at = (x, y, z) => insideSkin(cabin.skin, { x, y, z });
  for (let i = 0; i < 4; i++) assert.ok(at(...node(`Seat_${i}`)), `seat ${i}`);
  assert.ok(at(...node('Eye_Pilot')) && at(...node('Pedal_L')) && at(...node('Pedal_R')));
  assert.ok(!at(...node('Step_L')) && !at(...node('Step_R')), 'the steps you board from');
  assert.ok(!at(0, 0.3, 0) && !at(0, 2.9, 0) && !at(0, 1.5, 5) && !at(0.95, 0.1, -1), 'the belly, the cowling, the tail, a skid');
  assert.ok(!at(0.9, 1.5, -1) && !at(-0.9, 1.5, -1), "a door's outside");
});
