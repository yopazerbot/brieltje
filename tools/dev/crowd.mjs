// A full house against a throwaway game server (a build of this branch on this computer): N guests join and walk in
// circles round the house, each sending its state 20 times a second as a page does, for a while. Prints what each one
// receives (messages and kilobytes a second) and, given the server's process id, the server's share of one core.
// For how many the server carries (server/capacity.mjs; Yoshi, 12 Dec 2026: "as many as the server can handle").
//
//   node tools/dev/crowd.mjs --api http://localhost:8231 --n 31 --secs 30 [--pid 1234] [--spread] [--home] [--wide]
//
// Names are crowd00, crowd01...; TAG=b in the environment makes them crowdb00... (a guest's name stays taken for the day).
// --spread: each guest joins from an address of its own (198.18.x.y, a range kept for tests), sent as X-Forwarded-For.
//   Only a server started with TRUST_PROXY=1 (a test setting) believes it; past 40 guests one address hits the joins'
//   limit per address (server/auth.mjs GUEST_JOINS), which stays as it is.
// --home: the admin (ADMIN_PASSWORD in the environment) joins too and stands inside the main house the whole time, so
//   the others' ticks take the slower way (a home's inside hidden from those without its right).
// --wide: the guests walk spread over the village (circles 20 to 400 m from the house) instead of round its lawn.
// With ADMIN_PASSWORD the server's own figures (server/monitor.mjs, a sample every 5 s) are read at the end: the tick's
// time against its 50 ms, the event loop's lag and how busy it is, memory. A guest refused (the house full) is counted,
// not fatal: the run goes on with those who got in.
import { execFileSync } from 'node:child_process';
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { HOMES, homeAt } from '../../web/shared/homes.mjs';
import { localOnly, options } from './cdp.mjs';

const o = options({ api: 'http://localhost:8231', n: '31', secs: '30', pid: '', spread: false, home: false, wide: false });
localOnly(o.api);
const host = new URL(o.api).host;
const N = Number(o.n);
const SECS = Number(o.secs);
const password = process.env.ADMIN_PASSWORD ?? '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cookieOf = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

/** The server's CPU seconds so far (Windows: PowerShell; elsewhere: ps). */
const cpu = (pid) => {
  if (!pid) return null;
  if (process.platform === 'win32') return Number(execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).CPU`]).toString().trim().replace(',', '.'));
  const [m, s] = execFileSync('ps', ['-o', 'cputime=', '-p', String(pid)]).toString().trim().split(':').slice(-2).map(Number);
  return m * 60 + s;
};

let adminCookie = '';
if (password) {
  const r = await fetch(`${o.api}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api }, body: JSON.stringify({ username: 'admin', password }) });
  if (!r.ok) throw new Error(`admin login: ${r.status}`);
  adminCookie = cookieOf(r);
}
const server = async () => (await (await fetch(`${o.api}/api/host`, { headers: { Cookie: adminCookie, Origin: o.api } })).json()).server;

/** A socket that counts what it receives and answers pings; only a ping is parsed (the ticks are most of it). */
function connect(name, cookie) {
  const ws = new WebSocket(`${o.api.startsWith('https') ? 'wss' : 'ws'}://${host}/ws?v=2`, { headers: { Cookie: cookie, Origin: o.api } });
  const bot = { name, ws, bytes: 0, msgs: 0, closed: null, full: false };
  ws.on('message', (d) => {
    bot.bytes += d.length;
    bot.msgs++;
    if (d.length < 64) {
      const m = JSON.parse(String(d));
      if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', n: m.n }));
      if (m.t === 'full') bot.full = true;
    }
  });
  ws.on('close', (code) => (bot.closed = code));
  return new Promise((res, rej) => (ws.on('open', () => res(bot)), ws.on('error', rej)));
}

const bots = [];
let refused = 0;
const t00 = performance.now();
for (let i = 0; i < N; i++) {
  const name = `crowd${process.env.TAG ?? ''}${String(i).padStart(2, '0')}`;
  const headers = { 'Content-Type': 'application/json', Origin: o.api };
  if (o.spread) headers['X-Forwarded-For'] = `198.18.${i >> 8}.${(i & 255) || 1}`;
  const r = await fetch(`${o.api}/api/join`, { method: 'POST', headers, body: JSON.stringify({ name, age: true }) });
  if (!r.ok) {
    const why = await r.text();
    if (r.status === 503) {
      refused++;
      continue;
    }
    throw new Error(`${name} could not join: ${r.status} ${why}`);
  }
  const bot = await connect(name, cookieOf(r));
  await sleep(5);
  if (bot.closed !== null) refused++; // refused at the socket (the house full since the join)
  else bots.push(bot);
}
console.log(`${bots.length} joined in ${((performance.now() - t00) / 1000).toFixed(1)} s${refused ? `, ${refused} refused (full)` : ''}`);
// The admin inside the main house: a point inside it, on its ground floor.
let admin = null;
let inside = null;
if (o.home) {
  if (!adminCookie) throw new Error('--home needs ADMIN_PASSWORD');
  const house = HOMES.find((h) => h.id === 'house');
  const band = house.bands[0];
  for (let x = band.box[0]; x <= band.box[2] && !inside; x += 0.5) {
    for (let z = band.box[1]; z <= band.box[3] && !inside; z += 0.5) {
      const y = Math.max(0, band.y0) + 0.2;
      if (homeAt(x, z, y) === 'house') inside = { x, y, z };
    }
  }
  admin = await connect('admin', adminCookie);
}
await sleep(1500);
for (const b of bots) b.bytes = b.msgs = 0;
const cpu0 = cpu(o.pid);
const t0 = performance.now();
// Walking in circles round the house's lawn (or over the village), each at its own pace, 20 states a second.
const timer = setInterval(() => {
  const t = (performance.now() - t0) / 1000;
  bots.forEach((b, i) => {
    if (b.ws.readyState !== WebSocket.OPEN) return;
    const r = o.wide ? 20 + ((i * 37) % 380) : 6 + (i % 5) * 2;
    const a = t * (o.wide ? 3 / r : 0.3 + (i % 7) * 0.02) + i;
    b.ws.send(JSON.stringify({ t: 'state', x: 4.5 + Math.sin(a) * r, y: 0, z: 18 + Math.cos(a) * r, yaw: a, pitch: 0, armed: i % 2 === 0, w: 'pistol' }));
  });
  if (admin?.ws.readyState === WebSocket.OPEN) admin.ws.send(JSON.stringify({ t: 'state', ...inside, yaw: t, pitch: 0, armed: false, w: 'pistol' }));
}, 50);
await sleep(SECS * 1000);
clearInterval(timer);
const secs = (performance.now() - t0) / 1000;
const cpu1 = cpu(o.pid);
const kb = bots.map((b) => b.bytes / 1024 / secs);
const msgs = bots.map((b) => b.msgs / secs);
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
console.log(`each receives ${avg(msgs).toFixed(1)} messages and ${avg(kb).toFixed(1)} KB a second (most ${Math.max(0, ...kb).toFixed(1)} KB)`);
console.log(`all together ${(avg(kb) * bots.length * 8 / 1024).toFixed(2)} Mbit/s out of the server`);
if (cpu0 !== null) console.log(`server: ${(((cpu1 - cpu0) / secs) * 100).toFixed(1)} % of one core`);
if (adminCookie) {
  // The samples taken while they walked (each covers the 5 s before it).
  const since = Date.now() - secs * 1000 + 5000;
  const s = (await server()).samples.filter((x) => x.at >= since && x.players > 0);
  const top = (k) => Math.max(0, ...s.map((x) => x[k]));
  console.log(`monitor (${s.length} samples): tick ${avg(s.map((x) => x.tickMs)).toFixed(2)} ms average, ${top('tickMaxMs')} ms worst; loop busy ${avg(s.map((x) => x.loop)).toFixed(1)} %; lag p99 ${top('lagMs')} ms; cpu ${avg(s.map((x) => x.cpu)).toFixed(1)} %; memory ${top('memMB')} MB (heap ${top('heapMB')}); out ${avg(s.map((x) => x.mbitOut)).toFixed(1)} Mbit/s; slow skips ${s.reduce((t, x) => t + x.slowSkips, 0)}, closes ${s.reduce((t, x) => t + x.slowCloses, 0)}`);
}
if (admin) console.log(`the admin stood inside the main house at ${inside.x.toFixed(1)}, ${inside.z.toFixed(1)}`);
const dropped = bots.filter((b) => b.closed !== null);
console.log(dropped.length ? `closed: ${dropped.map((b) => `${b.name} ${b.closed}`).join(', ')}` : 'none dropped');
for (const b of bots) b.ws.close();
admin?.ws.close();
await sleep(300);
process.exit(0);
