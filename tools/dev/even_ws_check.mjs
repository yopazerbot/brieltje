// The one swap the host page names after a team game (server/evenTeams.mjs, server/host.mjs `even`), played through over
// real connections against a throwaway game server on this computer: the admin, the hall screen and four guests.
//
// Two of a team do nearly all the tagging in a four-minute team game (the least the server names anyone after is three).
// Checked: nothing is said while it is played; after it the admin's view has the two teams' sums and two names, one of
// each team; no guest's page and no hall screen is told of it; a guest's own call is refused (403), and so are a wrong
// pair, a missing name, a value of another type and more than ten calls a second; the swap changes exactly those two, on
// every page; it is done once; the next team game deals them on their new sides.
//
//   ADMIN_PASSWORD=... node tools/dev/even_ws_check.mjs --api http://localhost:8730      (about five minutes)
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { localOnly, options } from './cdp.mjs';

const o = options({ api: 'http://localhost:8730' });
localOnly(o.api); // it logs in as the admin and starts games: a throwaway server on this computer only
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
  return { status: r.status, r, data: await r.json().catch(() => null) };
};
const cookieOf = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const adminCookie = cookieOf((await call('POST', '/api/login', { username: 'admin', password })).r);
const post = (b, cookie = adminCookie) => call('POST', '/api/host', b, cookie);
const act = async (b, cookie) => {
  await sleep(150);
  return post(b, cookie);
};
const view = async () => (await call('GET', '/api/host', null, adminCookie)).data;

const connect = async (name, cookie, watch = false) => {
  const log = [];
  const ws = new WebSocket(`ws://${host}/ws?v=2${watch ? '&watch=1' : ''}`, { headers: { Cookie: cookie, Origin: o.api } });
  const c = { name, ws, log, cookie, at: null, w: 'sniper', yaw: 0, pitch: 0, send: (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)), of: (t) => log.filter((m) => m.t === t) };
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.t === 'ping') return ws.send(JSON.stringify({ t: 'pong', n: m.n }));
    if (m.t === 's') return;
    log.push(m);
    if (m.t === 'respawn' && m.name === c.name && typeof m.x === 'number') c.at = { x: m.x, y: typeof m.y === 'number' ? m.y : -0.1, z: m.z };
    if (m.t === 'spawn' && m.ok === false) c.at = { x: m.x, y: c.at?.y ?? -0.1, z: m.z };
  });
  await new Promise((res) => (ws.on('open', res), ws.on('error', res)));
  await sleep(400);
  return c;
};
const state = (c) => c.at && c.send({ t: 'state', x: +c.at.x.toFixed(2), y: +c.at.y.toFixed(2), z: +c.at.z.toFixed(2), yaw: c.yaw, pitch: c.pitch, armed: true, w: c.w, ct: Date.now() });
const lastMode = (c) => c.of('mode').at(-1)?.mode;

const run = Math.random().toString(36).slice(2, 5);
const admin = await connect('admin', adminCookie);
admin.send({ t: 'rules', parachute: false }); // these pages have nobody to land them
const hall = await connect('', adminCookie, true);
await act({ op: 'reset' });
await act({ op: 'lock', on: false });
await act({ op: 'teams', count: 0 });
await call('POST', '/api/lockouts', {}, adminCookie); // the guests join from this one address: its limit lifted
const guests = [];
for (const n of ['a', 'b', 'c', 'd']) {
  const name = `ev${n}${run}`;
  const { r } = await call('POST', '/api/join', { name, age: true });
  guests.push(await connect(name, cookieOf(r)));
}
const everyone = [admin, ...guests];
ok('the admin, the hall screen and four guests are in', guests.every((g) => g.of('welcome').length) && hall.of('welcome').at(-1)?.watch === true);
const beat = setInterval(() => everyone.forEach(state), 250);

try {
  // ---- The two teams, and a game between the two houses.
  await act({ op: 'teams', count: 2 });
  const side = (n) => ['blue', 'red'].indexOf((admin.of('eveningteams').at(-1)?.teams ?? {})[n]);
  // Two guests a side, whatever the deal was: only the admin moves anybody.
  for (const [i, g] of guests.entries()) if (side(g.name) !== (i < 2 ? 0 : 1)) await act({ op: 'move', name: g.name, team: i < 2 ? 0 : 1 });
  await sleep(300);
  ok('the host puts two guests in each team', guests.every((g, i) => side(g.name) === (i < 2 ? 0 : 1)));
  const [b1, b2, r1, r2] = guests;
  ok('nothing said of the teams before a game', (await view()).even === null);
  await act({ op: 'start', kind: 'teams', minutes: 4, goal: 100 });
  const from = Date.now();
  while (Date.now() - from < 25_000 && !(lastMode(hall)?.kind === 'teams' && lastMode(hall)?.phase === 'playing')) await sleep(200);
  const started = Date.now();
  await sleep(1500);
  ok('it is on, each guest on their evening\'s side', lastMode(hall)?.phase === 'playing' && guests.every((g, i) => lastMode(hall).teams[g.name] === (i < 2 ? 'house' : 'bungalow')));
  ok('nothing is said while it is played', (await view()).even === null);

  // ---- The tagging: both blue guests walk to within fifteen metres of whoever they shoot, and shoot in turn.
  const walk = async (c, x, z, secs) => {
    for (let i = 0; i < secs * 20; i++) {
      const d = Math.hypot(x - c.at.x, z - c.at.z);
      if (d < 0.1) break;
      const step = Math.min(d, 0.22);
      c.at = { ...c.at, x: c.at.x + ((x - c.at.x) / d) * step, z: c.at.z + ((z - c.at.z) / d) * step };
      state(c);
      await sleep(50);
    }
  };
  const shoot = async (by, target) => {
    const [dx, dy, dz] = [target.at.x - by.at.x, target.at.y - by.at.y, target.at.z - by.at.z];
    by.yaw = Math.atan2(-dx, -dz);
    by.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    for (let i = 0; i < 3; i++) {
      state(by);
      await sleep(60);
    }
    by.send({ t: 'hit', target: target.name, w: 'sniper', body: 1, head: 0 });
    await sleep(300);
  };
  const tags = (c) => hall.of('kill').filter((m) => m.killer === c.name && m.victim !== c.name).length;
  await Promise.all([b1, b2].map((c, i) => walk(c, [r1, r2][i].at.x + 9, [r1, r2][i].at.z + 9, 75)));
  console.log(`     both at the other start after ${Math.round((Date.now() - started) / 1000)} s`);
  while (Date.now() - started < 205_000 && lastMode(hall)?.phase === 'playing') {
    for (const [c, t] of [[b1, r1], [b2, r2], [b1, r2], [b2, r1]]) {
      const near = Math.hypot(c.at.x - t.at.x, c.at.z - t.at.z);
      if (near > 14) await walk(c, t.at.x + ((c.at.x - t.at.x) / near) * 11, t.at.z + ((c.at.z - t.at.z) / near) * 11, 6);
      if (tags(c) <= tags(c === b1 ? b2 : b1)) await shoot(c, t); // about as many each
    }
    await sleep(1500);
  }
  console.log(`     tags: ${guests.map((g) => `${g.name} ${tags(g)}`).join(', ')}`);
  while (Date.now() - started < 260_000 && lastMode(hall)?.phase === 'playing') await sleep(300);
  await sleep(500);
  ok('the clock ends it', lastMode(hall)?.phase === 'done', `after ${Math.round((Date.now() - started) / 1000)} s`);

  // ---- What the host page is told, and nobody else.
  const { even } = await view();
  const [p, q] = even?.swap ?? [];
  ok('the admin\'s view has the two teams\' sums, blue the stronger, and one name of each team', even?.sums?.[0] > even?.sums?.[1] && [b1.name, b2.name].includes(p) && [r1.name, r2.name, 'admin'].includes(q), JSON.stringify(even));
  ok('no page and no hall screen is told of it', [hall, ...everyone].every((c) => !c.log.some((m) => 'even' in m || 'swap' in m)));
  const teams = () => JSON.stringify(admin.of('eveningteams').at(-1)?.teams);
  const was = teams();
  for (const [b, what] of [[{ op: 'even', a: p, b: q, go: true }, 'a guest\'s own swap'], [{ op: 'even', go: false }, 'a guest\'s own "leave the teams"']]) ok(`${what} is refused (403)`, (await act(b, b1.cookie)).status === 403);
  const refused = async (b, code) => {
    const r = await act({ op: 'even', ...b });
    return r.status === 400 && r.data?.code === code ? null : `${JSON.stringify(b)} ${r.status} ${JSON.stringify(r.data)}`;
  };
  const bad = [];
  for (const b of [{ a: q, b: p, go: true }, { a: p, go: true }, { a: p, b: 'nobody', go: true }, { a: [p], b: { q }, go: true }]) bad.push(await refused(b, 'evenOld'));
  for (const b of [{ a: p, b: q }, { a: p, b: q, go: 'true' }, { a: p, b: q, go: 1 }]) bad.push(await refused(b, 'badValue'));
  ok('any other pair, a missing name or another type is refused', !bad.some(Boolean), bad.filter(Boolean).join(' '));
  ok('and nobody has moved', teams() === was && JSON.stringify((await view()).even) === JSON.stringify(even));
  await sleep(1100);
  const flood = await Promise.all(Array.from({ length: 14 }, () => post({ op: 'even', a: 'x', b: 'y', go: true })));
  ok('more than ten calls a second are refused as too fast', flood.filter((r) => r.data?.code === 'tooFast').length >= 4, flood.map((r) => r.data?.code).join(' '));
  await sleep(1100);

  // ---- The swap: those two, on every page, once.
  ok('the host swaps them', (await act({ op: 'even', a: p, b: q, go: true })).data?.ok === true);
  await sleep(400);
  const now = JSON.parse(teams()), then = JSON.parse(was);
  ok('those two changed places and nobody else', now[p] === then[q] && now[q] === then[p] && Object.keys(then).every((n) => n === p || n === q || now[n] === then[n]), `${was} -> ${teams()}`);
  ok('every page has the new teams', everyone.every((c) => JSON.stringify(c.of('eveningteams').at(-1)?.teams) === teams()));
  ok('it is not said again, and a second click changes nothing', (await view()).even === null && !(await refused({ a: p, b: q, go: true }, 'evenOld')) && JSON.stringify(now) === teams());
  while (lastMode(hall)?.kind !== 'free') await sleep(300);
  await act({ op: 'start', kind: 'teams', minutes: 1, goal: 50 });
  const t1 = Date.now();
  while (Date.now() - t1 < 25_000 && !(lastMode(hall)?.kind === 'teams' && lastMode(hall)?.phase === 'playing')) await sleep(200);
  await sleep(500);
  const m = lastMode(hall);
  ok('the next team game has them on their new sides', m?.teams?.[p] === (now[p] === 'blue' ? 'house' : 'bungalow') && m?.teams?.[q] === (now[q] === 'blue' ? 'house' : 'bungalow'), JSON.stringify(m?.teams));
  await act({ op: 'stop' });
  await act({ op: 'reset' });
} catch (e) {
  ok('the check ran through', false, String(e?.stack ?? e));
} finally {
  clearInterval(beat);
  for (const c of [hall, ...everyone]) c.ws.close();
}
console.log(failed ? `\n${failed} FAILED` : '\nall ok');
process.exit(failed ? 1 : 0);
