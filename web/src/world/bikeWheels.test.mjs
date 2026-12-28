// A city bike's two wheels over kerbs, steps and hills (world/bikeWheels.ts, bike.ts), without a page: the front one up it
// and the back one after it, a small hop when it is fast, down off it wheel by wheel, glued to the ground on every slope,
// and the same on another player's page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY, DT, on, plain, terrain, watched } from './bikeTestBed.mjs';

const DEG = 180 / Math.PI, KERB = 0.08, WB = 1.12;
/** A pavement `KERB` high from 10 to 25 m on. */
const kerbs = { ...plain(), groundAt: (_x, z) => ({ y: z < -10 && z > -25 ? KERB : 0, mat: z < -10 && z > -25 ? 'pave_light' : 'road' }) };

/** Over it at `kmh`, held there: each frame its two wheels, height, nose and knocks. */
function over(kmh, world = kerbs, secs = 34 / (kmh / 3.6), dt = DT) {
  const { k, ride } = on(CITY, world, dt), rows = [];
  ride({});
  for (let t = 0; t < secs; t += dt) {
    k.speed = kmh / 3.6;
    ride({ throttle: 1 });
    rows.push({ t, x: k.x, z: k.z, yaw: k.yaw, y: k.y, front: k.wheels.y[0], back: k.wheels.y[1], pitch: k.pitch, hit: [...k.wheels.hit], bump: k.wheels.bump, slows: kmh / 3.6 - k.speed });
  }
  return rows;
}

test('up a kerb: the front wheel first, then the back one, the nose up between them', () => {
  for (const kmh of [8, 15, 25, 40]) {
    const rows = over(kmh), first = rows.find((r) => r.hit[0] > 0), then = rows.find((r) => r.hit[1] > 0);
    const apart = -(then.z - first.z);
    assert.ok(apart > WB - 0.25 && apart < WB + 0.4, `${kmh} km/h: the back wheel ${apart.toFixed(2)} m after the front one`);
    const nose = Math.max(...rows.filter((r) => r.z > -12).map((r) => r.pitch)) * DEG;
    assert.ok(nose > (kmh > 30 ? 1.8 : 2.5) && nose < 8, `${kmh} km/h: its nose ${nose.toFixed(1)} degrees up`);
    assert.ok(Math.abs(rows.find((r) => r.z < -18).y - KERB) < 1e-6, 'then level on the pavement');
  }
});

test('one kerb is one knock for each wheel, at any pace', () => {
  for (const kmh of [4, 8, 12, 18, 25, 32, 40]) {
    const rows = over(kmh).filter((r) => r.z > -15);
    // (fast, a wheel that hopped off the top is heard to land as well)
    for (const i of [0, 1]) assert.ok(rows.filter((r) => r.hit[i] > 0).length <= (kmh > 15 ? 2 : 1), `${kmh} km/h, wheel ${i}: ${rows.filter((r) => r.hit[i] > 0).map((r) => r.hit[i].toFixed(2))}`);
  }
});

test('it hops off the top a little, the more the faster, and is down again at once', () => {
  const hop = (kmh) => Math.max(...over(kmh).filter((r) => r.z > -18).map((r) => r.front)) - KERB;
  const [slow, along, fast] = [8, 25, 40].map(hop);
  assert.ok(slow < 0.012 && along > 0.012 && along < 0.04 && fast >= along && fast < 0.05, `${[slow, along, fast].map((h) => (h * 100).toFixed(1)).join(', ')} cm`);
});

test('down a kerb the wheels drop off it, front then back, landing with a knock', () => {
  for (const kmh of [8, 25, 40]) {
    const rows = over(kmh).filter((r) => r.z < -20), front = rows.find((r) => r.hit[0] > 0), back = rows.find((r) => r.hit[1] > 0);
    assert.ok(front && back && back.t > front.t, `${kmh} km/h`);
    assert.ok(Math.min(...rows.map((r) => r.pitch)) * DEG < -1, 'its nose down between them');
    assert.ok(front.hit[0] > 0.9 && front.hit[0] < 1.6, `lands at ${front.hit[0].toFixed(2)} m/s, as from 8 cm`);
  }
});

test('the rider is thrown up a touch and settles; a kerb costs a little speed, no more', () => {
  const rows = over(25), up = Math.max(...rows.map((r) => r.bump)), slowed = Math.max(...rows.map((r) => r.slows));
  assert.ok(up > 0.008 && up <= 0.03, `${(up * 100).toFixed(1)} cm off the saddle`);
  assert.ok(Math.abs(rows.at(-1).bump) < 1e-3, 'and back on it');
  assert.ok(slowed > 0.05 && slowed < 0.35, `${slowed.toFixed(2)} m/s`);
});

test('on slopes and over the real ground both wheels stay down, without a knock', () => {
  for (const slope of [0.1, -0.1, 0.25, -0.25]) assert.ok(over(35, plain(slope), 3).every((r) => r.hit[0] === 0 && r.hit[1] === 0 && Math.abs((r.front - r.back) / WB - slope) < 0.02), `${slope}`);
  const hills = { ...plain(), groundAt: (x, z) => ({ y: terrain.height(x + 300, z - 300), mat: 'grass' }) };
  for (const r of over(40, hills, 20)) {
    const [f, b] = [-Math.sin(r.yaw), -Math.cos(r.yaw)];
    assert.equal(r.hit[0] + r.hit[1], 0);
    assert.ok(Math.abs(r.front - hills.groundAt(r.x + (f * WB) / 2, r.z + (b * WB) / 2).y) < 0.02, 'on the ground');
  }
});

test('off a step of half a metre it falls as things fall, and is not left up there', () => {
  const ledge = { ...plain(), groundAt: (_x, z) => ({ y: z > -10 ? 0.5 : 0, mat: 'road' }) };
  const rows = over(25, ledge, 3), edge = rows.findIndex((r) => r.front < 0.49), down = rows.findIndex((r) => r.back < 0.001);
  assert.ok(down > edge && (down - edge) * DT > 0.2 && (down - edge) * DT < 0.6, `${((down - edge) * DT).toFixed(2)} s`);
});

test('the same at 30 and at 144 pictures a second', () => {
  for (const hz of [30, 144]) {
    const [a, b] = [over(25), over(25, kerbs, 34 / (25 / 3.6), 1 / hz)].map((rows) => [Math.max(...rows.map((r) => r.front)), Math.max(...rows.map((r) => r.pitch)) * DEG]);
    assert.ok(Math.abs(a[0] - b[0]) < 0.03 && Math.abs(a[1] - b[1]) < 1.7, `${hz}: ${a.map((v) => v.toFixed(3))} against ${b.map((v) => v.toFixed(3))}`);
  }
});

test("another player's page has the kerb as sharp, from its own ground", () => {
  const rows = over(25);
  let nose = 0, knocks = 0;
  watched(CITY, rows.map((r) => ({ ...r })), (k, i) => { if (i < 10) return; nose = Math.max(nose, k.pitch * DEG); knocks += (k.wheels.hit[0] > 0) + (k.wheels.hit[1] > 0); }, kerbs);
  assert.ok(nose > 2.2 && nose < 8, `its nose ${nose.toFixed(1)} degrees up`);
  assert.ok(knocks >= 4 && knocks <= 8, `${knocks} knocks: up and down with both wheels`);
});
