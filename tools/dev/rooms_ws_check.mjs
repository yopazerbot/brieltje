// The host's Zombies in rooms (server/duel.mjs kind 'rooms', server/nightRooms.mjs) against a throwaway game server (a
// build of this branch on this computer): forged games and a guest's own refused, everyone dealt over the rooms and moved
// in by the server, each told their room and who is with them, a page that asks for another room or starts its own game
// put off, no players' room beside it, a dropped connection back in its room, somebody late in the smallest one, the host
// moving somebody, a caught room going on by itself, the hall screen's view of each room, the result on the clock, the
// evening's points once each, and everyone back in the open world where they stood.
//
// Start the server with a short minute (never a setting a page can send; off in production):
//   DUEL_TEST_MINUTE_MS=15000 ADMIN_PASSWORD=... PORT=8231 node server.mjs
//   ADMIN_PASSWORD=... node tools/dev/rooms_ws_check.mjs --api http://localhost:8231 [--players 17] [--minutes 10]
// The server's load with four rooms of eight: node tools/dev/night_load.mjs --phases rooms
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { localOnly, options } from './cdp.mjs';

const o = options({ api: 'http://localhost:8231', players: '17', minutes: '10' });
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
  return { r, data: await r.json().catch(() => null) };
};
const cookieOf = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const adminCookie = cookieOf((await call('POST', '/api/login', { username: 'admin', password })).r);
const act = async (b) => (await call('POST', '/api/host', b, adminCookie)).data;
const view = async () => (await call('GET', '/api/host', null, adminCookie)).data;
const until = async (what, ms, step = 250) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(step)) if (await what()) return true;
  return !!(await what());
};

/** A page as the game's own does it (src/net/client.ts; tools/dev/duel_ws_check.mjs): it stands where the server last put it. */
class Page {
  constructor(name, cookie) {
    Object.assign(this, { name, cookie, log: [], welcomes: [], closes: [], room: '', pos: null, stopped: false });
    this.timer = setInterval(() => this.pos && this.send({ t: 'state', ...this.pos, yaw: 0, pitch: 0, armed: true, w: 'pistol' }), 100);
    this.connect();
  }

  connect() {
    const ws = new WebSocket(`ws://${host}/ws?v=2&sight=1${this.room ? `&room=${encodeURIComponent(this.room)}` : ''}`, { headers: { Cookie: this.cookie, Origin: o.api } });
    this.ws = ws;
    ws.on('message', (d) => {
      const m = JSON.parse(String(d));
      if (m.t === 'ping') return this.send({ t: 'pong', n: m.n });
      if (m.t === 's' || m.t === 'z') return; // the ticks: not kept
      this.log.push(m);
      if (m.t === 'welcome') {
        this.welcomes.push(m.room ?? null);
        this.pos = null;
        this.log.push({ t: 'duel', duel: null }); // a welcome clears the page's line (src/main.ts)
      }
      if (m.t === 'respawn' && m.name === this.name && typeof m.x === 'number') this.pos = { x: m.x, y: m.y ?? 0, z: m.z };
    });
    ws.on('close', (code) => {
      this.closes.push(code);
      this.pos = null;
      if (this.stopped || ws !== this.ws) return;
      if (code === 4004 || code === 4006) { // a room gone, or moved into a room or out of it (src/net/client.ts)
        this.room = '';
        return this.connect();
      }
      setTimeout(() => !this.stopped && this.connect(), 1000);
    });
    ws.on('error', () => {});
  }

  send(m) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m));
  }

  of(t) {
    return this.log.filter((m) => m.t === t);
  }

  said(code) {
    return this.of('system').filter((m) => m.code === code);
  }

  get line() {
    return this.of('duel').at(-1)?.duel ?? null;
  }

  get where() {
    return this.welcomes.at(-1)?.duel ?? 'world';
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.ws?.close();
  }
}

/** A watch view of room `side`, as the hall screen opens it: { status } when refused, else the welcome's room. */
const watch = (side, cookie) => new Promise((done) => {
  const ws = new WebSocket(`ws://${host}/ws?v=2&watch=1&duel=${side}`, { headers: { Cookie: cookie, Origin: o.api } });
  const end = (v) => {
    ws.close();
    done(v);
  };
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.t === 'welcome') end({ room: m.room?.duel ?? 'world', watch: true });
  });
  ws.on('unexpected-response', (_q, res) => done({ status: res.statusCode }));
  ws.on('error', () => {});
  setTimeout(() => end({ status: 'nothing' }), 5000);
});

await call('POST', '/api/lockouts', {}, adminCookie);
for (const b of [{ op: 'reset' }, { op: 'lock', on: false }, { op: 'limit', max: 32 }, { op: 'teams', count: 0 }]) await act(b);
const n = Math.max(4, Math.min(32, Number(o.players) || 17));
const tag = Math.random().toString(36).slice(2, 5);
const pages = [];
const guest = async (name) => {
  if (pages.length % 8 === 0) await call('POST', '/api/lockouts', {}, adminCookie); // every guest joins from this one address
  const { r, data } = await call('POST', '/api/join', { name, age: true });
  if (!r.ok) throw new Error(`join ${name}: ${data?.code}`);
  const p = new Page(name, cookieOf(r));
  pages.push(p);
  return p;
};
for (let i = 0; i < 3; i++) await guest(`z${tag}${i}`);
await sleep(1500);

// --- What the server refuses.
const minutes = Math.max(6, Math.min(30, Number(o.minutes) || 10));
const few = await act({ op: 'start', kind: 'rooms' });
ok('three people are too few for rooms, said so', few?.code === 'roomsFew' && few.args?.n === 4, JSON.stringify(few));
for (let i = 3; i < n; i++) await guest(`z${tag}${i}`);
await sleep(1500);
const forged = [{ place: 'moon' }, { place: ['house'] }, { place: 'constructor' }, { rooms: 1 }, { rooms: 5 }, { rooms: 2.5 }, { rooms: '3' }, { rooms: [2] }, { minutes: 0 }, { minutes: 31 }, { minutes: '20' }, { host: 'no' }, { host: 1 }, { look: 'gore' }];
const taken = [];
for (const b of forged) {
  const d = await act({ op: 'start', kind: 'rooms', ...b });
  if (d?.ok || !d?.code) taken.push(`${JSON.stringify(b)} ${JSON.stringify(d)}`);
  await sleep(150); // ten a second at most
}
ok(`${forged.length} forged games are refused`, !taken.length, taken.join(' | '));
const own = await call('POST', '/api/host', { op: 'start', kind: 'rooms' }, pages[0].cookie);
ok('a guest cannot start it', own.r.status === 401 || own.r.status === 403, String(own.r.status));
const early = await act({ op: 'room', name: pages[0].name, side: 'r1' });
ok('nobody is put in a room while none is on', early?.code === 'roomsOff', JSON.stringify(early));

// --- Everyone in a room.
for (const [i, p] of pages.entries()) p.pos = { x: 1.5 + (i % 6) * 1.5, y: -0.1, z: 21 + Math.floor(i / 6) * 1.5 }; // a walk from the start place
await sleep(4000);
const stood = new Map(pages.map((p) => [p, { ...p.pos }]));
const plan = (await view()).deal;
ok('the host sees whom it would deal, and how many in each room', plan?.all?.n === n && plan.all.sizes.length === 4 && plan.all.sizes.every((s) => s.reduce((a, b) => a + b, 0) === n), JSON.stringify(plan?.all));
ok('the host starts it with one request', !!(await act({ op: 'start', kind: 'rooms', minutes, look: 'paint' }))?.ok);
await sleep(10_500); // the countdown
ok('everyone is moved into a room', await until(() => pages.every((p) => p.where !== 'world'), 10_000), pages.map((p) => p.where).join(' '));
const sizes = () => {
  const c = {};
  for (const p of pages) if (p.where !== 'world') c[p.where] = (c[p.where] ?? 0) + 1;
  return c;
};
const dealt = sizes();
ok('as few rooms as hold everyone at eight a room, their sizes within one', Object.keys(dealt).length === Math.max(2, Math.ceil(n / 8)) && Math.max(...Object.values(dealt)) - Math.min(...Object.values(dealt)) <= 1, JSON.stringify(dealt));
ok('moved with a close of its own (4006), never told a room is gone', pages.every((p) => p.closes[0] === 4006 && !p.of('roomgone').length));
const told = () => pages.filter((p) => {
  const m = p.said('roomsYours').at(-1);
  const others = pages.filter((q) => q !== p && q.where === p.where).map((q) => q.name).sort().join(', ');
  return !(m && `r${m.args.r}` === p.where && m.args.list === others);
});
await sleep(500);
ok('each is told their room, and by name who is in it', !told().length, told().map((p) => `${p.name} ${p.where} ${JSON.stringify(p.said('roomsYours').at(-1)?.args)}`).join(' | '));
ok('the live line reaches every page', await until(() => pages.every((p) => p.line?.kind === 'rooms' && p.line.sides.length === Object.keys(dealt).length), 5000), JSON.stringify(pages[0].line));
ok('the look holds in every room (paint)', pages.every((p) => p.of('rules').at(-1)?.rules?.paintball === true || p.of('welcome').at(-1)?.rules?.paintball === true));
ok('they stand at the Sparrenhof', pages.every((p) => p.welcomes.at(-1)?.place === 'sparrenhof'), [...new Set(pages.map((p) => p.welcomes.at(-1)?.place))].join(','));

// --- What a page tries by itself.
const [sneak] = pages;
const home = sneak.where;
sneak.room = pages.find((p) => p.where !== home).welcomes.at(-1)?.id;
sneak.ws.close();
await sleep(2500);
ok('a page asking for another room by its id is put in its own', sneak.where === home, `${sneak.where}, not ${home}`);
sneak.send({ t: 'mode', kind: 'free' });
sneak.send({ t: 'mode', kind: 'zombies', place: 'house' });
sneak.send({ t: 'zwave', wave: 30 });
await sleep(1200);
ok('a page cannot stop the game, start its own or pick a wave', sneak.line?.kind === 'rooms' && sneak.of('mode').at(-1)?.mode?.kind === 'zombies' && Math.max(...sneak.line.sides.map((s) => s.wave)) < 5, JSON.stringify(sneak.line?.sides));
const closed = await call('POST', '/api/rooms', { place: 'church' }, adminCookie);
ok('no players\' room opens beside it', closed.r.status === 409 && closed.data?.code === 'hostPlaying', JSON.stringify(closed.data));
const cut = pages[1];
const cutHome = cut.where;
const before = cut.welcomes.length;
cut.ws.terminate();
ok('a dropped connection comes back into its room', await until(() => cut.welcomes.length > before && cut.where === cutHome, 8000), cut.where);
const again = await act({ op: 'start', kind: 'rooms' });
ok('a second one is refused while it is on', again?.code === 'roomsOn', JSON.stringify(again));

// --- Somebody late, and the host moving somebody.
await sleep(1000);
const was = sizes();
const least = Math.min(...Object.values(was));
const late = await guest(`z${tag}late`);
ok('somebody late comes into the smallest room', await until(() => late.where !== 'world', 8000) && was[late.where] === least, `${late.where} of ${JSON.stringify(was)}`);
const mover = pages[2];
const from = mover.where;
const to = Object.keys(dealt).find((t) => t !== from);
const wrong = [];
for (const b of [{ name: mover.name, side: 'r9' }, { name: mover.name, side: 'blue' }, { name: mover.name, side: [to] }, { name: mover.name, side: '__proto__' }, { name: mover.name }, { name: 'nobody-here', side: to }]) {
  const d = await act({ op: 'room', ...b });
  if (d?.ok || !d?.code) wrong.push(`${JSON.stringify(b)} ${JSON.stringify(d)}`);
  await sleep(150);
}
ok('a move to no room, or of nobody, is refused', !wrong.length, wrong.join(' | '));
const mine = await call('POST', '/api/host', { op: 'room', name: mover.name, side: to }, mover.cookie);
ok('a guest moves nobody', mine.r.status === 401 || mine.r.status === 403, String(mine.r.status));
ok('the host puts somebody in another room', !!(await act({ op: 'room', name: mover.name, side: to }))?.ok && await until(() => mover.where === to, 8000), `${from} to ${mover.where}`);

// --- The hall screen.
const views = [];
for (const t of Object.keys(dealt)) views.push(await watch(t, adminCookie));
ok('the hall screen sees each room', views.every((v, i) => v.room === Object.keys(dealt)[i]), JSON.stringify(views));
const peek = await watch(Object.keys(dealt)[0], sneak.cookie);
ok('a guest does not', peek.status === 403, JSON.stringify(peek));
const board = await view();
ok('the host page names everyone with their room', board.duel?.kind === 'rooms' && pages.every((p) => board.duelPlayers?.find?.((x) => x.name === p.name)?.side === p.where || JSON.stringify(board).includes(p.name)));

// --- Nobody shoots: a room is caught, and goes on by itself.
const caught = await until(() => pages.some((p) => p.said('roomsAnew').length || p.said('roomsAgain').length), 110_000, 500);
ok('a room that is caught goes on by itself', caught, JSON.stringify(pages[0].line?.sides));
const roomOf = pages.find((p) => p.said('roomsAnew').length || p.said('roomsAgain').length)?.where;
const those = pages.filter((p) => p.where === roomOf);
await sleep(1500);
const last = (p, t, f = () => true) => p.log.findLastIndex((m) => m.t === t && f(m));
ok('everyone in it stands again', those.every((p) => last(p, 'respawn', (m) => m.name === p.name) > last(p, 'kill', (m) => m.victim === p.name)), roomOf);
ok('with a rifle', those.every((p) => last(p, 'zgift', (m) => m.w === 'rifle') > last(p, 'weapons')), JSON.stringify(those.map((p) => p.of('zgift').at(-1)?.w)));

// --- The clock, the result, the evening's points, and back.
const done = await until(() => pages.every((p) => p.line?.phase === 'done'), minutes * 16_000 + 20_000, 500);
ok('it ends on its clock, with a result on every page', done && !!pages[0].line?.winner, JSON.stringify(pages[0].line));
ok('the last minute was said', pages.every((p) => p.said('roomsMinute').length === 1));
ok('the result in the chat of every page', pages.every((p) => p.said('roomsWon').length + p.said('roomsShare').length + p.said('roomsDraw').length === 1));
ok('then everyone is back in the open world', await until(() => pages.every((p) => p.where === 'world' && p.line === null), 14_000), pages.map((p) => p.where).join(','));
await sleep(800);
const far = [...stood].filter(([p, s]) => !p.pos || Math.hypot(p.pos.x - s.x, p.pos.z - s.z) > 1);
ok('each where they stood', !far.length, far.map(([p, s]) => `${p.name}: ${JSON.stringify(p.pos)} not ${JSON.stringify(s)}`).join(' '));
const ev = (await view()).board;
ok('the evening\'s points count it once for each, the moved one too', pages.every((p) => ev.players.find((x) => x.name === p.name)?.played === 1), JSON.stringify(ev.players.map((x) => [x.name, x.played, x.points])));
const dropped = pages.filter((p) => p !== sneak && p !== cut && p.closes.some((c) => c !== 4004 && c !== 4006));
ok('no connection dropped by the server', !dropped.length, dropped.map((p) => `${p.name}:${p.closes}`).join(' '));
for (const p of pages) p.stop();
await sleep(300);
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
