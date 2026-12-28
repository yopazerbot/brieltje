// The camera behind a bike (world/bike.ts chase), without a page: round a bend with it, still over a kerb and a joint of keys,
// nearer under the brakes, and none of that with Camera movement off.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CITY, DT, MOUNTAIN, on, plain } from './bikeTestBed.mjs';

const { sway } = await import('../camWeight.ts');
const DEG = 180 / Math.PI, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Every frame of a ride as its camera has it: `off`: rad it looks to the left of the way the bike points. */
function seen(id, v, secs, input, { by = 1, world = plain(), hold = false } = {}) {
  sway.by = by;
  const { bikes, k, ride } = on(id, world), camera = new THREE.PerspectiveCamera(72, 1.6), way = new THREE.Vector3(), rows = [];
  Object.assign(k, { speed: v });
  bikes.camHeading = 0;
  for (let t = 0; t < secs; t += DT) {
    if (hold) k.speed = v;
    ride(input(t));
    bikes.chase(camera, DT, 0, 0);
    camera.getWorldDirection(way);
    const heading = Math.atan2(-way.x, -way.z);
    rows.push({ t, heading, off: wrap(heading - k.yaw), x: camera.position.x, z: camera.position.z, y: camera.position.y, bike: [k.x, k.z], far: Math.hypot(camera.position.x - k.x, camera.position.z - k.z), bend: k.bend, yaw: k.yaw });
  }
  sway.by = 1;
  return rows;
}

test('round a bend it looks where the bike goes, a touch into it, on both sides', () => {
  for (const id of [CITY, MOUNTAIN]) for (const steer of [1, -1]) for (const v of [4, 6.9, 11]) {
    const on = seen(id, v, 2.4, (t) => ({ throttle: 1, sprint: v > 8, steer: t > 0.4 ? steer : 0 }), { hold: true }).at(-1).off * -steer * DEG;
    const off = seen(id, v, 2.4, (t) => ({ throttle: 1, sprint: v > 8, steer: t > 0.4 ? steer : 0 }), { hold: true, by: 0 }).at(-1).off * -steer * DEG;
    assert.ok(on > -1 && on < 6, `${id} at ${v} m/s: ${on.toFixed(1)} degrees into it`);
    assert.ok(off < -6, `with Camera movement off it comes after, as before: ${off.toFixed(1)}`);
  }
});

test('along a wall it stands to the open side, and as you steer off it stays out of the bricks', () => {
  const W = -0.42; // the wall's face, at the left of the way it rides
  const world = {
    ...plain(),
    boxFree: (x, z, yaw, l, w) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([a, b]) => x - Math.sin(yaw) * l * a + Math.cos(yaw) * w * b > W),
    clearance: (a, b) => (b.x > W ? 1 : Math.max(0, Math.ceil((Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * (a.x - W)) / (a.x - b.x) / 0.2) * 0.2 - 0.2) / Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)),
    resolve: (p, _feet, r) => { p.x = Math.max(p.x, W + r); },
  };
  for (const id of [CITY, MOUNTAIN]) {
    const rows = seen(id, 6, 4, (t) => ({ throttle: 1, steer: t < 0.4 ? -1 : t > 2 && t < 3 ? 1 : 0 }), { world }), rubs = rows.filter((r) => r.t > 1.6 && r.t < 2);
    assert.ok(rubs.every((r) => r.x - W > 1), `${id}: ${Math.min(...rubs.map((r) => r.x - W)).toFixed(2)} m from the wall along it`);
    assert.ok(rows.every((r) => r.x - W >= 0.29), `${id}: ${Math.min(...rows.map((r) => r.x - W)).toFixed(2)} m from it at the least`);
    const jump = Math.max(...rows.slice(1).map((r, i) => Math.hypot(r.x - r.bike[0] - rows[i].x + rows[i].bike[0], r.z - r.bike[1] - rows[i].z + rows[i].bike[1])));
    assert.ok(jump < 0.45, `${id}: ${jump.toFixed(2)} m in one frame`);
  }
});

test('its turning is smooth: no jerk from a tap or from side to side', () => {
  for (const id of [CITY, MOUNTAIN]) {
    const rows = seen(id, 6.9, 6, (t) => ({ throttle: 1, steer: t < 0.5 ? 0 : t < 0.6 ? 1 : t < 1.5 ? 0 : Math.floor(t / 0.6) % 2 ? 1 : -1 }));
    let turn = 0, jerk = 0, last = 0;
    for (let i = 1; i < rows.length; i++) {
      const rate = (wrap(rows[i].heading - rows[i - 1].heading) / DT) * DEG;
      turn = Math.max(turn, Math.abs(rate));
      if (i > 1) jerk = Math.max(jerk, Math.abs(rate - last) / DT);
      last = rate;
    }
    assert.ok(turn < 85 && jerk < 900, `${id}: ${turn.toFixed(0)} degrees a second, changing by ${jerk.toFixed(0)} a second each second`);
  }
});

test('over a kerb it hardly moves up and down, and it comes nearer under the brakes', () => {
  const kerb = { ...plain(), groundAt: (_x, z) => ({ y: z < -6 && z > -30 ? 0.08 : 0, mat: 'road' }) };
  const rows = seen(CITY, 6.9, 2.5, () => ({ throttle: 1 }), { world: kerb });
  for (let i = 1; i < rows.length; i++) assert.ok(Math.abs(rows[i].y - rows[i - 1].y) / DT < 0.7, `${((rows[i].y - rows[i - 1].y) / DT).toFixed(2)} m/s`);
  const brakes = (by) => { const r = seen(CITY, 9, 0.9, (t) => ({ brake: t > 0.3 ? 1 : 0 }), { by }); return [r[10].far, Math.min(...r.map((q) => q.far))]; };
  const [far, near] = brakes(1), [far0, near0] = brakes(0);
  assert.ok(near / far < near0 / far0 - 0.02, `${(near / far).toFixed(2)} against ${(near0 / far0).toFixed(2)}`);
});
