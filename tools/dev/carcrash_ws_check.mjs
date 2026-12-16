// What a changed page can do with a crash (server/carPush.mjs `ram`), against a throwaway game server of this branch:
// a driver in the Tesla and somebody on foot, with sockets of their own. Forged words must move nothing: on foot, a car
// across the map, one that isn't there, a speed the car never had, numbers that aren't numbers, traffic that isn't there,
// a flood. An honest crash then moves the parked car by no more than its speed can, and who joins later has it there.
//
//   node tools/dev/carcrash_ws_check.mjs --api http://localhost:8361
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { readCar } from '../../web/shared/wire.mjs';
import CARS from '../../web/shared/car.json' with { type: 'json' };
import { localOnly, options } from './cdp.mjs';

const o = options({ api: 'http://localhost:8361' });
localOnly(o.api); // it joins players: a throwaway server on this computer only
const host = new URL(o.api).host;
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cars = new Map();
const tag = Date.now().toString(36).slice(-5);
async function guest(name) {
  const r = await fetch(`${o.api}/api/join`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api }, body: JSON.stringify({ name: name + tag, age: true }) });
  const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const ws = new WebSocket(`ws://${host}/ws?v=2`, { headers: { Cookie: cookie, Origin: o.api } });
  const log = [];
  ws.on('close', (code) => !me.over && console.log(name, 'closed by the server', code));
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.t === 'ping') return ws.send(JSON.stringify({ t: 'pong', n: m.n }));
    if (m.t === 's') for (const e of m.c ?? []) cars.set(e[0], { ...cars.get(e[0]), ...readCar(e) });
    else log.push(m);
  });
  await new Promise((res, rej) => (ws.on('open', res), ws.on('error', rej)));
  await sleep(700);
  const me = { ws, log, x: 4.5, y: -0.1, z: 19, yaw: 0, name: log.find((m) => m.t === 'welcome')?.you, send: (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)) };
  me.state = (extra = {}) => me.send({ t: 'state', x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: 0, armed: false, w: 'pistol', ct: Date.now(), ...extra });
  me.go = async (x, z, v) => {
    for (;;) {
      const d = Math.hypot(x - me.x, z - me.z), k = Math.min(1, v / 20 / Math.max(d, 1e-6));
      me.x += (x - me.x) * k;
      me.z += (z - me.z) * k;
      me.state(me.d ? { d: 1, v } : {});
      await sleep(50);
      if (k === 1) return;
    }
  };
  me.refused = (n) => log.slice(n).filter((m) => m.t === 'ram' && m.no).length;
  return me;
}
const dr = await guest('Driver');
const wa = await guest('Walker');
const other = CARS.cars.model3.park, spec = CARS.cars.model3, mine = CARS.cars.tesla;
const at = () => cars.get('model3') ?? other;
const still = async (what, ms = 700) => {
  const was = { ...at() };
  await sleep(ms);
  const d = Math.hypot(at().x - was.x, at().z - was.z);
  ok(what, d < 0.01, `${d.toFixed(3)} m`);
};
const word = (id, v, more = {}) => ({ t: 'ram', id, x: dr.x, z: dr.z, yaw: dr.yaw, vx: -Math.sin(dr.yaw) * v, vz: -Math.cos(dr.yaw) * v, w: 0, y: dr.y, ...more });

// The driver into the Tesla in the carport.
await dr.go(12, 19, 4);
await dr.go(12, 22, 4);
await dr.go(4.4, 19, 4);
for (let i = 0; i < 12 && !dr.d; i++) {
  await dr.go(mine.park.x - 1.5, mine.park.z, 4);
  dr.send({ t: 'car', op: 'in', id: 'tesla' });
  await sleep(500);
  dr.d = [...dr.log].reverse().find((m) => m.t === 'car' && m.car.id === 'tesla')?.car.driver === dr.name;
}
ok('at the wheel of the Tesla', !!dr.d);
Object.assign(dr, { x: mine.park.x, y: mine.park.y, z: mine.park.z, yaw: mine.park.yaw });
dr.state({ d: 1 });

// ---- Forged, from far off (180 m): each must move nothing.
let n = dr.log.length;
dr.send(word('model3', 50));
await still('a car across the map, from where it stands');
dr.send({ ...word('model3', 50), x: other.x + 3, z: other.z + 3 });
await still('a car across the map, as if it were there');
ok('both refused, to its page alone', dr.refused(n) >= 1 && !wa.log.some((m) => m.t === 'ram'), `${dr.refused(n)}`);
wa.send({ ...word('model3', 50), x: other.x + 3, z: other.z + 3 });
await still('from somebody on foot');
for (const bad of [{ x: 'a' }, { x: null }, { vx: 1e999 }, { yaw: {} }, { id: 7 }, { id: '__proto__' }, { id: 'constructor' }, { id: 'x'.repeat(100) }]) {
  await sleep(110);
  dr.send(word('model3', 50, bad));
}
await still('words that are no numbers or no car');
for (const id of ['st0', 'st5', 'st999', 'sp0', 'sp99999', 'st-1']) {
  await sleep(110);
  dr.send(word(id, 50, { leg: 0, s: 5, v: 8, y: 0 }));
}
await sleep(400);
ok('no car of the village conjured up', ![...cars.keys()].some((k) => /^s[pt]/.test(k)) && !dr.log.slice(n).some((m) => m.t === 'cars' && m.list.some((c) => /^s[pt]/.test(c.id))));

// ---- Driven there, along the way it stands (the server checks the speed, not the walls).
dr.yaw = other.yaw;
const f = [-Math.sin(other.yaw), -Math.cos(other.yaw)];
const gap = (spec.length + mine.length) / 2 + 0.15;
const spot = (back) => [other.x - f[0] * (gap + back), other.z - f[1] * (gap + back)];
dr.y = at().y ?? other.y;
await dr.go(...spot(12), 15);
for (let i = 0; i < 20; i++) { dr.state({ d: 1 }); await sleep(50); }
const t = cars.get('tesla');
ok('the server has it there', !!t && Math.hypot(t.x - dr.x, t.z - dr.z) < 1, JSON.stringify(t && [t.x, t.z]));
n = dr.log.length;
dr.send(word('model3', 50));
await still('standing 12 m off, "at 50 m/s"');
await dr.go(...spot(0), 3);
for (let i = 0; i < 24; i++) { dr.state({ d: 1 }); await sleep(50); }
dr.send(word('model3', 50));
let was = { ...at() };
await sleep(2500);
let moved = Math.hypot(at().x - was.x, at().z - was.z);
ok('standing against it, "at 50 m/s": at most a nudge', moved < 1.2, `${moved.toFixed(2)} m`);
// A flood: 200 words in a second.
was = { ...at() };
n = dr.log.length;
for (let i = 0; i < 200; i++) { dr.send(word('model3', 50)); if (i % 10 === 0) await sleep(50); }
await sleep(2500);
moved = Math.hypot(at().x - was.x, at().z - was.z);
ok('200 in a second: at most a nudge, the socket stays', moved < 1.5 && dr.ws.readyState === 1, `${moved.toFixed(2)} m, ${dr.refused(n)} refused`);

// ---- Honest: from 14 m at 10 m/s.
const o2 = { ...at() };
const back = (m) => [o2.x - f[0] * (gap + m), o2.z - f[1] * (gap + m)];
await dr.go(...back(14), 8);
await dr.go(...back(0), 10);
dr.send(word('model3', 10));
for (let i = 0; i < 80; i++) { dr.state({ d: 1 }); await sleep(50); }
moved = Math.hypot(at().x - o2.x, at().z - o2.z);
ok('an honest crash at 10 m/s pushes it', moved > 0.5 && moved < 14, `${moved.toFixed(2)} m`);
const look = [...wa.log].reverse().find((m) => m.t === 'car' && m.car.id === 'model3')?.car;
ok('everyone told of its dents', !!look?.dm?.some((v) => v > 0), JSON.stringify(look?.dm));
const la = await guest('Late');
const w = la.log.find((m) => m.t === 'welcome')?.cars?.find((c) => c.id === 'model3');
ok('who joins later has it there, dented', !!w && Math.hypot(w.x - at().x, w.z - at().z) < 0.02 && w.dm?.some((v) => v > 0), JSON.stringify(w));
for (const p of [dr, wa, la]) Object.assign(p, { over: true }).ws.close();
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
