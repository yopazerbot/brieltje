// Three players against a throwaway game server (a build of this branch): the horses' whistle and their second saddle
// (server/horseRide.mjs). Alice and Bob walk to the meadow and whistle at the same moment: each gets a horse of their
// own, run to them on the shared clock; Carol hears both whistles. Bob tries to take Alice's called horse: refused. Alice
// gets on hers, Bob climbs on behind her; his forged states never move him off it, a whistle from there calls nothing,
// and Alice's ride takes him along in the ticks Carol gets. Alice gets off: Bob is off too, beside the horse.
//
//   ADMIN_PASSWORD=... node tools/dev/horse_ws_check.mjs --api http://localhost:8437
import { readFileSync } from 'node:fs';
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { callTime } from '../../web/shared/horseCall.mjs';
import { makeTerrain } from '../../web/shared/terrain.mjs';
import { readHorse, readPlayer } from '../../web/shared/wire.mjs';
import { localOnly, options } from './cdp.mjs';

const o = options({ api: 'http://localhost:8437' });
localOnly(o.api); // it joins players: a throwaway server on this computer only
const host = new URL(o.api).host;
const TERRAIN = makeTerrain(JSON.parse(readFileSync(new URL('../../web/shared/terrain.json', import.meta.url), 'utf8')));
let failed = 0;
let ending = false;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (method, path, body, cookie = '') => {
  const r = await fetch(o.api + path, { method, headers: { 'Content-Type': 'application/json', Origin: o.api, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { r, data: await r.json().catch(() => null) };
};
const cookieOf = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const RUNID = Math.floor(10 + Math.random() * 89);
const RUN = 1.4 * 2.5 * 1.3 * 0.9; // m/s, a little under the server's run (RUN_SPEED)

const guest = async (name) => {
  const j = await call('POST', '/api/join', { name: `${name}${RUNID}`, age: true }); // a name of this run's own: a left guest's name is held a while
  const cookie = cookieOf(j.r);
  const log = [];
  const ws = new WebSocket(`ws://${host}/ws?v=2`, { headers: { Cookie: cookie, Origin: o.api } });
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', n: m.n }));
    log.push(m);
  });
  ws.on('close', (code) => ending || ok(`${name}'s connection stays open to the end`, false, `closed with ${code}`));
  await new Promise((res, rej) => (ws.on('open', res), ws.on('error', rej)));
  await sleep(600);
  const me = { name, ws, log, x: 4.5, y: -0.1, z: 19, yaw: 0, send: (m) => ws.send(JSON.stringify(m)) };
  me.you = log.find((m) => m.t === 'welcome')?.you;
  me.state = (extra = {}) => me.send({ t: 'state', x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: 0, armed: false, w: 'pistol', ct: Date.now(), ...extra });
  me.go = async (x, z, speed = RUN, extra = {}) => {
    for (;;) {
      const d = Math.hypot(x - me.x, z - me.z);
      const step = Math.min(d, speed / 20);
      if (d > 1e-6) {
        me.x += ((x - me.x) / d) * step;
        me.z += ((z - me.z) / d) * step;
      }
      me.y = TERRAIN.height(me.x, me.z) - 0.1;
      me.state(extra);
      await sleep(50);
      if (d <= step) return;
    }
  };
  return me;
};
const horseMsgs = (p, from = 0) => p.log.slice(from).filter((m) => m.t === 'horse');

const a = await guest('Alice');
const b = await guest('Bob');
const c = await guest('Carol');
ok('the welcome has the horses, nobody on them', a.log.find((m) => m.t === 'welcome')?.horses?.every((h) => !h.rider && !h.pillion));

// To the meadow's road side, Carol a little behind them.
await Promise.all([a.go(-2, 30), b.go(-1, 31), c.go(1, 33)]);
await Promise.all([a.go(-6, 52), b.go(-4, 52), c.go(2, 45)]);
await sleep(400);

// Both whistle at once.
const [fa, fb, fc] = [a.log.length, b.log.length, c.log.length];
a.send({ t: 'whistle' });
b.send({ t: 'whistle' });
await sleep(500);
const callOf = (p, from, who) => horseMsgs(p, from).map((m) => m.horse).filter((h) => h.call?.by === who).at(-1);
const ha = callOf(a, fa, a.you);
const hb = callOf(b, fb, b.you);
ok('two whistles at once: each gets a horse of their own', !!ha && !!hb && ha.i !== hb.i, `${ha?.i} ${hb?.i}`);
ok('each horse stops two metres short of its caller', !!ha && Math.abs(Math.hypot(ha.call.x1 - a.x, ha.call.z1 - a.z) - 2) < 0.3, JSON.stringify(ha?.call));
const heard = c.log.slice(fc).filter((m) => m.t === 'whistle');
ok('Carol hears both whistles, from where the server has them', heard.length === 2 && heard.every((w) => Math.hypot(w.x - a.x, w.z - a.z) < 4), JSON.stringify(heard));
const toAlice = a.log.slice(fa).filter((m) => m.t === 'whistle');
ok('Alice hears Bob\'s whistle, never her own', toAlice.length === 1 && Math.hypot(toAlice[0].x - b.x, toAlice[0].z - b.z) < 0.2, JSON.stringify(toAlice));
// Flooding: ten more whistles at once change nothing.
const ff = a.log.length;
for (let k = 0; k < 10; k++) a.send({ t: 'whistle' });
await sleep(400);
ok('a flood of whistles calls nothing more', horseMsgs(a, ff).length === 0 && c.log.slice(fc).filter((m) => m.t === 'whistle').length === 2);

// Bob tries Alice's called horse on its way: refused, told no.
const fb2 = b.log.length;
b.send({ t: 'horse', op: 'on', i: ha.i });
await sleep(400);
ok('Bob can\'t take the horse Alice called', !horseMsgs(b, fb2).some((m) => m.horse.rider === b.you) && horseMsgs(b, fb2).some((m) => m.no === 1));

// It arrives; Alice gets on.
await sleep(Math.max(0, callTime(ha.call) - 900) + 300);
a.send({ t: 'horse', op: 'on', i: ha.i });
await sleep(500);
ok('her horse came to her, and she gets on', horseMsgs(c).some((m) => m.horse.i === ha.i && m.horse.rider === a.you && !m.horse.call));
const seatY = TERRAIN.height(ha.call.x1, ha.call.z1) - 0.1 + 1.64;
[a.x, a.z, a.y] = [ha.call.x1, ha.call.z1, seatY];
a.state({ c: true, hy: 0, hs: 0, hj: 0 });
// Bob walks over (his horse waits for him) and gets on behind her.
await b.go(a.x + 1.2, a.z);
await sleep(400);
const fb3 = b.log.length;
b.send({ t: 'horse', op: 'on', i: ha.i });
await sleep(500);
ok('Bob gets on behind Alice', horseMsgs(b, fb3).some((m) => m.horse.i === ha.i && m.horse.rider === a.you && m.horse.pillion === b.you));
// A forged state of his: 40 m away. The ticks Carol gets keep him on the horse.
const fc2 = c.log.length;
b.x += 40;
for (let k = 0; k < 6; k++) {
  b.state({ c: true });
  await sleep(50);
}
await sleep(300);
const bobAt = c.log.slice(fc2).filter((m) => m.t === 's').flatMap((m) => (m.p ?? []).map(readPlayer)).filter((p) => p.name === b.you).at(-1);
ok('his forged state never takes him off the horse', !!bobAt && Math.hypot(bobAt.x - a.x, bobAt.z - a.z) < 0.5, JSON.stringify(bobAt));
// A whistle from behind: nothing comes.
const fa2 = a.log.length;
b.send({ t: 'whistle' });
await sleep(400);
ok('no whistle from behind the rider', !horseMsgs(a, fa2).some((m) => m.horse.call?.by === b.you));

// Alice rides 12 m at a trot: Carol sees the horse, Alice and Bob go along.
const fc3 = c.log.length;
const ride = { c: true, hs: 4, hj: 0 };
const startX = a.x;
for (let k = 0; k < 60; k++) {
  a.x += 0.2;
  a.state({ ...ride, hy: Math.PI / 2 });
  await sleep(50);
}
await sleep(400);
const ticks = c.log.slice(fc3).filter((m) => m.t === 's');
const horse = ticks.flatMap((m) => (m.h ?? []).map(readHorse)).filter((h) => h.i === ha.i).at(-1);
const bob = ticks.flatMap((m) => (m.p ?? []).map(readPlayer)).filter((p) => p.name === b.you).at(-1);
ok('Carol sees the horse go with Alice in the saddle and Bob behind', !!horse && horse.rider === a.you && horse.pillion === b.you && horse.x - startX > 10, JSON.stringify(horse));
ok('and Bob carried along with it', !!bob && Math.abs(bob.x - horse.x) < 0.5 && Math.abs(bob.z - horse.z) < 0.5, JSON.stringify(bob));

// Alice gets off: Bob is off too.
const fb4 = b.log.length;
a.send({ t: 'horse', op: 'off' });
await sleep(500);
const last = horseMsgs(b, fb4).map((m) => m.horse).filter((h) => h.i === ha.i).at(-1);
ok('the rider gets off: the one behind is off too', !!last && !last.rider && !last.pillion);
b.x = horse.x;
b.z = horse.z;

ending = true;
for (const p of [a, b, c]) p.ws.close();
await sleep(200);
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
