// Players who all typed a home's code see each other inside it. Against a throwaway game server, for the main house:
// guests type the code (made by the admin here, never printed), walk in, and every tick list each one gets must list the
// others inside. Cases: both typed it before going in; one typed it while the other was inside already; one went in and
// then rejoined (a new socket on the same session); one on another floor; a third who types it later at the door.
//
//   ADMIN_PASSWORD=... node tools/dev/homes_together_check.mjs --api http://localhost:8437 [--home house]
//
// The password comes from the environment and is never printed; nor is the code. Needs a fresh server on your own port.
import { readFileSync } from 'node:fs';
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { findHome, homeAt } from '../../web/shared/homes.mjs';
import { PORTALS } from '../../web/shared/portals.mjs';
import { localOnly, options } from './cdp.mjs';

const PLACES = JSON.parse(readFileSync(new URL('../../web/shared/places.json', import.meta.url), 'utf8')).places;
const o = options({ api: 'http://localhost:8437', home: 'house' });
localOnly(o.api); // it makes a home's code: a throwaway server on this computer only
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error('ADMIN_PASSWORD is not set');
const host = new URL(o.api).host;
let failed = 0;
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
const connect = async (cookie) => {
  const log = [];
  const ws = new WebSocket(`ws://${host}/ws?v=4&sight=1`, { headers: { Cookie: cookie, Origin: o.api } });
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', n: m.n })); // as a page does: a silent one is let go
    log.push(m);
  });
  await new Promise((res, rej) => (ws.on('open', res), ws.on('error', rej)));
  await sleep(800);
  return { ws, log, send: (m) => ws.send(JSON.stringify(m)) };
};
const players = [];
const guest = async (asked) => {
  const cookie = cookieOf((await call('POST', '/api/join', { name: asked, age: true })).r);
  const c = await connect(cookie);
  const p = { name: c.log.find((m) => m.t === 'welcome')?.you ?? asked, cookie, ...c };
  players.push(p);
  return p;
};
/** The same session again on a new socket (a rejoin, a reload): the old socket goes. */
const rejoin = async (p) => {
  p.ws.close();
  await sleep(500);
  Object.assign(p, await connect(p.cookie));
  return p.log.find((m) => m.t === 'welcome');
};

const h = findHome(o.home);
if (!h) throw new Error(`no home ${o.home}`);
const floorOf = (band) => (band.y0 < -1 ? 0 : band.y0 + 3);
/** A spot well inside band `bi` of the home (0.5 m from every side still inside), the n-th such one. */
function insideSpot(bi, n = 0) {
  const band = h.bands[bi];
  const y = floorOf(band) + 0.05;
  const [x0, z0, x1, z1] = band.box;
  let k = 0;
  for (let x = x0; x <= x1; x += 0.25) {
    for (let z = z0; z <= z1; z += 0.25) {
      if ([[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([dx, dz]) => homeAt(x + dx, z + dz, y) === h.id) && k++ === n * 40) return { x, y, z };
    }
  }
  throw new Error(`no spot inside ${h.id} band ${bi}`);
}
const pos = {};
const at = (p, x, z, y) => {
  pos[p.name] = { x, z, y };
  p.send({ t: 'state', x, y, z, yaw: 0, pitch: 0, armed: false });
};
const walk = async (p, x, z, y) => {
  const from = pos[p.name];
  const n = Math.max(1, Math.ceil(Math.hypot(x - from.x, z - from.z, y - from.y) / 0.4));
  for (let k = 1; k <= n; k++) {
    at(p, from.x + ((x - from.x) * k) / n, from.z + ((z - from.z) * k) / n, from.y + ((y - from.y) * k) / n);
    await sleep(100);
  }
};
/** Where `who` is in `p`'s ticks since log index `from`, last seen. */
const seen = (p, who, from = 0) => {
  for (let i = p.log.length - 1; i >= from; i--) {
    const e = p.log[i].t === 's' ? p.log[i].p?.find((q) => q[0] === who) : null;
    if (e) return { x: e[2], y: e[3], z: e[4] };
  }
  return null;
};
/** Keep everyone moving a little where they are for `ms` (a page sends its state all the time). */
const idle = async (ms) => {
  const end = Date.now() + ms;
  let i = 0;
  while (Date.now() < end) {
    for (const p of players) if (pos[p.name]) at(p, pos[p.name].x + (i % 2 ? 0.05 : -0.05), pos[p.name].z, pos[p.name].y);
    i++;
    await sleep(150);
  }
};
/** Does `p` see `q` where `q` stands now: q's entry in p's latest ticks, within half a metre of q's position. */
const sees = async (p, q) => {
  const mark = p.log.length;
  await idle(1600);
  const s = seen(p, q.name, mark);
  return !!s && Math.hypot(s.x - pos[q.name].x, s.z - pos[q.name].z) < 0.6;
};
const out = PORTALS.find((q) => q.id === h.id)?.out ?? h.out;
const toDoor = async (p, dx = 0) => {
  const street = PLACES.reduce((best, q) => (Math.hypot(q.x - out[0], q.z - out[1]) < Math.hypot(best.x - out[0], best.z - out[1]) ? q : best));
  if (Math.hypot(pos[p.name].x - out[0], pos[p.name].z - out[1]) > 250) {
    p.send({ t: 'travel', to: street.id, via: 'chat' });
    await sleep(700);
    pos[p.name] = { x: street.x, z: street.z, y: -0.4 };
    at(p, street.x, street.z, -0.4);
    await sleep(200);
  }
  await walk(p, out[0] + dx, out[1], 0);
};

const admin = cookieOf((await call('POST', '/api/login', { username: 'admin', password })).r);
const code = (await call('POST', `/api/admin/homes/${h.id}/code`, {}, admin)).data?.code;
ok('the admin made a code', typeof code === 'string');
const a = await guest('Alice');
const b = await guest('Bob');
await sleep(600);
for (const [p, q] of [[a, b], [b, a]]) pos[p.name] = seen(q, p.name);
ok('both joined and see each other', !!pos[a.name] && !!pos[b.name]);
if (failed) process.exit(1);
await Promise.all([toDoor(a, 1), toDoor(b, -1)]);
ok('at the door, they see each other', (await sees(a, b)) && (await sees(b, a)));

// 1. Alice types the code and walks in; Bob, without it, loses her.
ok('Alice: the code opens it', (await call('POST', '/api/home/unlock', { id: h.id, code }, a.cookie)).r.status === 200);
const sA = insideSpot(0, 0);
await walk(a, sA.x, sA.z, sA.y);
ok('Alice is inside (the server took it: Bob is told she is out of sight)', b.log.some((m) => m.t === 's' && (m.o ?? []).includes(a.name)));
ok('Bob, without the code, does not see her', !(await sees(b, a)));

// 2. Bob types the code at the door while she is inside: he sees her at once, then walks in.
ok('Bob: the code opens it', (await call('POST', '/api/home/unlock', { id: h.id, code }, b.cookie)).r.status === 200);
ok('Bob sees Alice inside, from the door', await sees(b, a));
const sB = insideSpot(0, 3);
await walk(b, sB.x, sB.z, sB.y);
ok('Bob is inside', homeAt(pos[b.name].x, pos[b.name].z, pos[b.name].y) === h.id);
ok('both inside: Alice sees Bob', await sees(a, b));
ok('both inside: Bob sees Alice', await sees(b, a));
ok('nobody was told the other is out of sight while both inside', ![a, b].some((p) => p.log.slice(-40).some((m) => m.t === 's' && (m.o ?? []).length)));

// 3. Bob rejoins (a reload): his welcome keeps the home, and they still see each other.
const w = await rejoin(b);
ok('Bob rejoined: his welcome has the home', (w?.homes ?? []).includes(h.id), JSON.stringify(w?.homes));
pos[b.name] = seen(a, b.name) ?? pos[b.name];
at(b, pos[b.name].x, pos[b.name].z, pos[b.name].y);
ok('after the rejoin: Alice sees Bob', await sees(a, b));
ok('after the rejoin: Bob sees Alice', await sees(b, a));

// 4. Another floor, when the home has one.
if (h.bands.length > 1) {
  const up = insideSpot(1, 0);
  // Straight up is no walk the server takes: put her there as a teleport would, then check where the server has her.
  await walk(a, up.x, up.z, up.y);
  const there = seen(b, a.name);
  const onFloor = there && homeAt(there.x, there.z, there.y) === h.id && Math.abs(there.y - up.y) < 0.5;
  console.log(`note Alice ${onFloor ? 'is on the upper floor' : `did not get to the upper floor (server has her at y ${there?.y})`}`);
  ok('another floor: Bob sees Alice', await sees(b, a));
  ok('another floor: Alice sees Bob', await sees(a, b));
  await walk(a, sA.x, sA.z, sA.y);
}

// 5. A third guest, Carol, types the code later and walks in: all three see each other.
const c = await guest('Carol');
await sleep(400);
pos[c.name] = seen(a, c.name) ?? seen(b, c.name) ?? { x: out[0], z: out[1] + 1, y: 0 };
if (!seen(a, c.name)) {
  // she spawned out of their sight or far away: take her position from the admin's view
  const root = await connect(admin);
  await sleep(400);
  pos[c.name] = seen(root, c.name) ?? pos[c.name];
  root.ws.close();
}
await toDoor(c, 0.5);
ok('Carol: the code opens it', (await call('POST', '/api/home/unlock', { id: h.id, code }, c.cookie)).r.status === 200);
const sC = insideSpot(0, 6);
await walk(c, sC.x, sC.z, sC.y);
for (const [p, q] of [[a, c], [b, c], [c, a], [c, b]]) ok(`all three inside: ${p.name} sees ${q.name}`, await sees(p, q));

// 6. The admin makes a new code while they are inside (to hand it to somebody else): the old one's grants end. Whoever
// typed only the old code is put out the moment they move, and their page is told the home is shut to it.
const code2 = (await call('POST', `/api/admin/homes/${h.id}/code`, {}, admin)).data?.code;
ok('Bob types the new code', (await call('POST', '/api/home/unlock', { id: h.id, code: code2 }, b.cookie)).r.status === 200);
const markA = a.log.length;
await idle(1600);
ok('Alice (the old code only) is told the home is shut to her', a.log.slice(markA).some((m) => m.t === 'homelock' && m.id === h.id));
const put = seen(b, a.name);
console.log(`note Alice got: ${JSON.stringify([...new Set(a.log.slice(markA).map((m) => m.t))])}; Bob has her at ${JSON.stringify(put)}; she sends ${JSON.stringify(pos[a.name])}`);
ok('and is put out in front of it', !!put && homeAt(put.x, put.z, put.y + 0.05) !== h.id, JSON.stringify(put));

// 7. A second tab of Alice's (the same session, another socket while the first stays open).
const tab = await connect(a.cookie);
const tw = tab.log.find((m) => m.t === 'welcome');
console.log(`note a second tab of Alice: ${tw ? `welcome as ${tw.you}, homes ${JSON.stringify(tw.homes)}` : `no welcome (${JSON.stringify(tab.log.slice(0, 2)).slice(0, 200)})`}`);
tab.ws.close();
await sleep(500);

for (const p of players) p.ws.close();
await call('DELETE', `/api/admin/homes/${h.id}/code`, undefined, admin);
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
