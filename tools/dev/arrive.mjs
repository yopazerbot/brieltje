// Everyone arrives at once: N browsers starting the game together against a throwaway game server (a build of this branch
// on this computer), as at the start of a game night. What one start asks for, whether the server keeps its ticks for the
// ones already playing while it hands that out N times, and how long everyone waits.
//
//   node tools/dev/arrive.mjs --api http://localhost:8591 [--n 30] [--playing 2] [--gfx high] [--list requests.json]
//        [--lines 6] [--within 0] [--port 9960]
//
// First one real page (headless Chromium, its cache empty) starts the game: every request it makes is noted, up to 15 s into
// play, and once more after a reload with its cache. --list keeps that in a file, or takes it from there (no page then).
// Then --playing guests sit in the game and time the gaps between their ticks (50 ms), and N guests come in within
// --within seconds: each fetches the same files in the same order, --lines at once (a browser's six connections; behind
// Caddy they are one HTTP/2 connection), joins and opens its socket. (A reload asks mostly whether a file changed: its bytes
// are the page's own, above.)
// The files' bytes come over this computer's own loopback: for a real network divide the megabytes by its speed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ api: 'http://localhost:8591', n: '30', playing: '2', gfx: 'high', list: '', lines: '6', within: '0', port: '9960' });
localOnly(o.api);
const base = new URL(o.api);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = Date.now().toString(36).slice(-5); // a name is taken for the day: other names every run
const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;

/** One real page's requests: { cold, again }, each [[path, bytes, on the start screen], …] in the order asked. */
async function record() {
  const b = await launch({ port: Number(o.port), width: 1600, height: 900 });
  const open = new Map();
  let list = [];
  b.listeners.push(({ method, params: p }) => {
    if (method === 'Network.requestWillBeSent') open.set(p.requestId, { url: p.request.url, get: p.request.method === 'GET', at: p.timestamp });
    const r = open.get(p?.requestId);
    if (method === 'Network.responseReceived' && r) r.cached = p.response.fromDiskCache;
    if (method === 'Network.loadingFinished' && r) list.push({ ...r, bytes: p.encodedDataLength });
  });
  const start = async () => {
    list = [];
    await b.send('Page.navigate', { url: o.api });
    await b.waitFor("!!document.querySelector('#choose-kbm') && !document.getElementById('overlay').classList.contains('hidden')", 90000);
    await b.sleep(5000);
    const early = new Set(list);
    await b.evaluate(`(() => {
      const ov = document.getElementById('overlay');
      new MutationObserver(() => { if (ov.classList.contains('hidden')) window.__play ??= performance.now(); }).observe(ov, { attributes: true });
      const n = document.getElementById('nick');
      if (n && !n.value) { n.value = 'Check'; n.dispatchEvent(new Event('input', { bubbles: true })); }
      document.querySelector('#mode-start [data-play=action]')?.click();
      document.querySelector('#choose-kbm').click();
    })()`, false);
    await b.waitFor('!!window.__play', 240000);
    await b.sleep(15000);
    const own = list.filter((r) => r.get && !r.cached && r.url.startsWith(base.origin) && r.bytes > 0);
    return own.sort((p, q) => p.at - q.at).map((r) => [r.url.slice(base.origin.length), r.bytes, early.has(r)]);
  };
  try {
    await b.send('Network.enable');
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('briel.look', 'b0s3o0c4'); localStorage.setItem('briel.graphics', ${JSON.stringify(o.gfx)}); localStorage.setItem('briel.feedback', 'later'); } catch {}` });
    return { cold: await start(), again: await start() };
  } finally {
    b.close();
  }
}
const seen = o.list && existsSync(o.list) ? JSON.parse(readFileSync(o.list, 'utf8')) : await record();
if (o.list && !existsSync(o.list)) writeFileSync(o.list, JSON.stringify(seen));
for (const [what, l] of Object.entries(seen)) {
  const sum = (q) => mb(q.reduce((s, r) => s + r[1], 0));
  console.log(`${what === 'cold' ? 'the first start' : 'a reload'}: ${l.length} requests, ${sum(l)}; on the start screen ${l.filter((r) => r[2]).length}, ${sum(l.filter((r) => r[2]))}`);
}

const get = (path, agent) => new Promise((done, fail) => {
  const t = performance.now();
  http.get({ host: base.hostname, port: base.port, path, agent, headers: { 'Accept-Encoding': 'gzip, deflate, br, zstd', Origin: o.api } }, (r) => {
    let bytes = 0;
    const first = performance.now() - t;
    r.on('data', (d) => (bytes += d.length));
    r.on('end', () => done({ status: r.statusCode, bytes, first }));
    r.on('error', fail);
  }).on('error', fail);
});
async function join(name) {
  const r = await fetch(`${o.api}/api/join`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api }, body: JSON.stringify({ name, age: true }) });
  if (!r.ok) throw new Error(`${name}: ${r.status} ${(await r.text()).slice(0, 120)}`);
  const ws = new WebSocket(`ws://${base.host}/ws?v=2`, { headers: { Cookie: r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '), Origin: o.api } });
  const me = { name, ws, ticks: [], closed: null };
  ws.on('message', (d) => {
    const s = String(d);
    if (s.startsWith('{"t":"s"')) me.ticks.push(performance.now());
    else if (d.length < 120 && s.includes('"ping"')) ws.send(JSON.stringify({ t: 'pong', n: JSON.parse(s).n }));
  });
  ws.on('close', (c) => (me.closed = c));
  await new Promise((done, fail) => (ws.on('open', done), ws.on('error', fail)));
  return me;
}
const gaps = (me, from, to) => me.ticks.filter((t) => t >= from && t <= to).map((t, i, l) => (i ? t - l[i - 1] : 0)).slice(1).sort((a, b) => a - b);
const say = (g) => (g.length ? `half under ${g[g.length >> 1].toFixed(0)} ms, 1 in 100 over ${g[Math.floor(g.length * 0.99)].toFixed(0)}, the longest ${g.at(-1).toFixed(0)}` : 'no ticks');

// Forty joins a quarter of an hour is the most from one address (server/auth.mjs GUEST_JOINS): with the throwaway server's
// ADMIN_PASSWORD in the environment the count starts afresh, so a second run in a row works too.
if (process.env.ADMIN_PASSWORD) {
  const post = (path, body, cookie = '') => fetch(o.api + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api, Cookie: cookie }, body: JSON.stringify(body) });
  const r = await post('/api/login', { username: 'admin', password: process.env.ADMIN_PASSWORD });
  await post('/api/lockouts', {}, r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '));
}
const playing = [];
for (let i = 0; i < Number(o.playing); i++) playing.push(await join(`here${tag}${i}`));
await sleep(5000);
const calm = [performance.now() - 4500, performance.now()];
const files = seen.cold.filter(([p]) => !p.startsWith('/ws'));
const people = await Promise.all(Array.from({ length: Number(o.n) }, async (_, i) => {
  await sleep((Number(o.within) * 1000 * i) / Number(o.n));
  const agent = new http.Agent({ keepAlive: true, maxSockets: Number(o.lines) });
  const t0 = performance.now();
  const me = { bytes: 0, bad: {}, worst: 0 };
  const queue = [...files];
  const line = async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      try {
        const r = await get(f[0], agent);
        me.bytes += r.bytes;
        me.worst = Math.max(me.worst, r.first);
        if (r.status >= 400) me.bad[r.status] = (me.bad[r.status] ?? 0) + 1;
      } catch (e) {
        me.bad[e.code ?? e.message] = (me.bad[e.code ?? e.message] ?? 0) + 1;
      }
    }
  };
  await Promise.all(Array.from({ length: Number(o.lines) }, line));
  me.loaded = performance.now() - t0;
  agent.destroy();
  try {
    me.in = await join(`late${tag}${String(i).padStart(2, '0')}`);
  } catch (e) {
    me.refused = e.message;
  }
  me.all = performance.now() - t0;
  return me;
}));
const busy = [calm[1], performance.now()];
await sleep(5000);
const last = [busy[1] + 500, performance.now()];
const s = (v) => (v / 1000).toFixed(1);
const by = (k) => people.map((p) => p[k]).sort((a, b) => a - b);
const bad = {};
for (const p of people) for (const [k, n] of Object.entries(p.bad)) bad[k] = (bad[k] ?? 0) + n;
console.log(`${people.length} at once: ${mb(people.reduce((q, p) => q + p.bytes, 0))} in all; loaded after ${s(by('loaded')[people.length >> 1])} s (half), ${s(by('loaded').at(-1))} s (all); in the game ${people.filter((p) => p.in).length}, all of them after ${s(by('all').at(-1))} s; the slowest answer began after ${s(by('worst').at(-1))} s; refused or failed: ${JSON.stringify(bad)} ${people.filter((p) => p.refused).map((p) => p.refused).slice(0, 3).join(' | ')}`);
for (const [what, [a, b]] of Object.entries({ 'before anyone came': calm, 'while they came in': busy, 'with all of them in': last })) console.log(`ticks ${what}: ${say(playing.flatMap((p) => gaps(p, a, b)).sort((x, y) => x - y))}`);
const people2 = [...playing, ...people.map((p) => p.in).filter(Boolean)];
console.log(`closed by the server: ${people2.filter((p) => p.closed !== null).length}`);
for (const p of people2) p.ws.close();
await sleep(300);
process.exit(0);
