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
  const { bikes, k, ride } = on(id, { ...world, clearance: () => 1 }), camera = new THREE.PerspectiveCamera(72, 1.6), way = new THREE.Vector3(), rows = [];
  Object.assign(k, { speed: v });
  bikes.camHeading = 0;
  for (let t = 0; t < secs; t += DT) {
    if (hold) k.speed = v;
    ride(input(t));
    bikes.chase(camera, DT, 0, 0);
    camera.getWorldDirection(way);
    const heading = Math.atan2(-way.x, -way.z);
    rows.push({ t, heading, off: wrap(heading - k.yaw), y: camera.position.y, far: Math.hypot(camera.position.x - k.x, camera.position.z - k.z), bend: k.bend, yaw: k.yaw });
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
