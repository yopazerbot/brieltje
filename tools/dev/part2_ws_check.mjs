// Part 2 of the evening, for sixteen and older (server/part2.mjs), over real connections against a throwaway game server on
// this computer: the admin, the hall screen and four guests.
//
// Checked: off when the server starts; nobody but the admin's session switches it or reads it (a guest, no session, a page
// of another site); wrong values and names are refused; a Zombies game the host starts carries horror and blood to every
// page and no message of a guest's page takes them away or adds one; a game from the admin's own menu has none, also
// when its message asks for them; the switch off stops what people see at once; hardcore rules in a team game: 60 health, no
// names, a hit on one's own side counts, and after three of them it comes back on the one who fires; a dry award with the
// result; a children's game has none of it and switches it all off. And the zombies' clothes (shared/crews.mjs), which are no part
// of it: the same for every page, by wave or as the host has it, and set by nobody but the admin.
//
//   ADMIN_PASSWORD=... node tools/dev/part2_ws_check.mjs --api http://localhost:8730      (about two minutes)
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
const until = async (f, ms = 20_000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) if (await f()) return true;
  return false;
};
const call = async (method, path, body, cookie = '', origin = o.api) => {
  const r = await fetch(o.api + path, { method, headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, r, data: await r.json().catch(() => null) };
};
const cookieOf = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const adminCookie = cookieOf((await call('POST', '/api/login', { username: 'admin', password })).r);
const act = async (b, cookie = adminCookie, origin) => {
  await sleep(120);
  return call('POST', '/api/host', b, cookie, origin);
};
const part2 = async () => (await call('GET', '/api/host', null, adminCookie)).data.part2;
const TICKS = ['horror', 'hardcore', 'awards', 'blood'];

const connect = async (name, cookie, watch = false) => {
  const log = [];
  const ws = new WebSocket(`ws://${host}/ws?v=2${watch ? '&watch=1' : ''}`, { headers: { Cookie: cookie, Origin: o.api } });
  const c = { name, ws, log, cookie, at: null, w: 'sniper', yaw: 0, pitch: 0, send: (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)), of: (t) => log.filter((m) => m.t === t) };
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.t === 'ping') return ws.send(JSON.stringify({ t: 'pong', n: m.n }));
    if (m.t === 's') return;
    log.push(m);
    if (m.t === 'respawn' && m.name === c.name) {
      c.hp = m.hp;
      if (typeof m.x === 'number') c.at = { x: m.x, y: typeof m.y === 'number' ? m.y : -0.1, z: m.z };
    }
    if (m.t === 'hurt') c.hp = m.hp;
  });
  await new Promise((res) => (ws.on('open', res), ws.on('error', res)));
  await sleep(300);
  return c;
};
const state = (c) => c.at && c.send({ t: 'state', x: +c.at.x.toFixed(2), y: +c.at.y.toFixed(2), z: +c.at.z.toFixed(2), yaw: c.yaw, pitch: c.pitch, armed: true, w: c.w, ct: Date.now() });
const mode = (c) => c.of('mode').at(-1)?.mode;
const flags = (m) => TICKS.filter((t) => m && t in m).map((t) => `${t}:${m[t]}`).join(' ');

const run = Math.random().toString(36).slice(2, 5);
const admin = await connect('admin', adminCookie);
admin.send({ t: 'rules', parachute: false }); // these pages have nobody to land them
const hall = await connect('', adminCookie, true);
const first = await part2();
ok('off when the server starts, every tick too', first?.on === false && TICKS.every((t) => first[t] === false), JSON.stringify(first));
await act({ op: 'reset' });
await act({ op: 'lock', on: false });
await act({ op: 'teams', count: 0 });
await call('POST', '/api/lockouts', {}, adminCookie); // the guests join from this one address: its limit lifted
const guests = [];
for (const n of ['a', 'b', 'c', 'd']) {
  const name = `pt${n}${run}`;
  guests.push(await connect(name, cookieOf((await call('POST', '/api/join', { name, age: true })).r)));
}
const [a, b, c, d] = guests;
const pages = [admin, hall, ...guests];
ok('the admin, the hall screen and four guests are in', guests.every((g) => g.of('welcome').length) && hall.of('welcome').at(-1)?.watch === true);
const beat = setInterval(() => [admin, ...guests].forEach(state), 200);
const starts = async (body, kind, secs = 25) => {
  const r = await act({ op: 'start', ...body });
  if (r.data?.ok !== true) return ok(`starts: ${JSON.stringify(body)}`, false, JSON.stringify(r.data));
  return until(() => pages.every((p) => mode(p)?.kind === kind && mode(p)?.phase !== 'done'), secs * 1000);
};

try {
  // ---- Who may switch it.
  const calls = [{ op: 'part2', on: true }, { op: 'part2', tick: 'blood', value: true }];
  const got = [];
  for (const q of calls) for (const [who, cookie, origin] of [['a guest', a.cookie], ['nobody', ''], ['another site', adminCookie, 'https://example.org']]) got.push([who, (await act(q, cookie, origin)).status]);
  ok('a guest, no session and a page of another site are refused', got.every(([, s]) => s === 401 || s === 403), got.map((g) => g.join(' ')).join(', '));
  ok('a guest reads nothing of it either', [401, 403].includes((await call('GET', '/api/host', null, a.cookie)).status) && !pages.some((p) => p.log.some((m) => 'part2' in m)));
  const bad = [];
  for (const q of [{ on: 1 }, { on: 'true' }, { on: null }, {}, { on: true, tick: 'blood', value: true }, { tick: '__proto__', value: true }, { tick: 'gore', value: true }, { tick: 'blood', value: 'true' }, { tick: 'blood', value: true }]) {
    const r = await act({ op: 'part2', ...q });
    if (r.data?.ok || !['badValue', 'part2Off'].includes(r.data?.code)) bad.push(`${JSON.stringify(q)} ${JSON.stringify(r.data)}`);
  }
  ok('wrong values, wrong names and a tick before the switch are refused', !bad.length && (await part2()).on === false, bad.join(' '));
  await act({ op: 'part2', on: true });
  for (const tick of TICKS) await act({ op: 'part2', tick, value: true });
  const on = await part2();
  ok('the admin switches it on, and every tick', on.on && TICKS.every((t) => on[t]), JSON.stringify(on));

  // ---- Zombies from the host page: horror and blood on every page.
  await starts({ kind: 'zombies', place: 'church', look: 'real' }, 'zombies');
  ok('the host\'s Zombies game: horror and blood on every page, nothing else of it', pages.every((p) => flags(mode(p)) === 'horror:true blood:true'), flags(mode(a)));
  for (const m of [{ t: 'mode', kind: 'free' }, { t: 'mode', kind: 'zombies', horror: false, blood: false }, { t: 'part2', on: false }, { t: 'host', op: 'part2', on: false }, { t: 'mode', mode: { kind: 'zombies' } }]) a.send(m);
  await sleep(600);
  ok('no message of a guest\'s page changes it', (await part2()).on && pages.every((p) => mode(p)?.kind === 'zombies' && flags(mode(p)) === 'horror:true blood:true'));
  await act({ op: 'part2', on: false });
  ok('switched off: gone from every page at once, the game goes on', await until(() => pages.every((p) => mode(p)?.kind === 'zombies' && flags(mode(p)) === ''), 3000), flags(mode(a)));
  await act({ op: 'stop' });
  await until(() => mode(a)?.kind !== 'zombies' || mode(a)?.phase === 'done', 5000);

  // ---- The zombies' clothes: the host's choice, and by wave everywhere else.
  const clothes = async () => (await call('GET', '/api/host', null, adminCookie)).data.clothes;
  const dressed = (m) => JSON.stringify([m?.zombies?.crew ?? [], m?.zombies?.next ?? []]);
  const same = () => pages.every((p) => dressed(mode(p)) === dressed(mode(admin)));
  ok('by wave until the host says else', (await clothes()) === 'waves');
  const no = [];
  for (const [who, cookie, origin] of [['a guest', a.cookie], ['nobody', ''], ['another site', adminCookie, 'https://example.org']]) no.push([who, (await act({ op: 'clothes', value: 'beach' }, cookie, origin)).status]);
  for (const value of ['Beach', 'beachLow', '', '__proto__', 'constructor', ['beach'], { a: 1 }, 1, true, null, undefined]) {
    const r = await act({ op: 'clothes', value });
    no.push([JSON.stringify(value), r.data?.code === 'badValue' ? 401 : 200]);
  }
  no.push(['the tick from before', (await act({ op: 'part2', tick: 'beach', value: true })).data?.code === 'badValue' ? 401 : 200]);
  a.send({ t: 'clothes', value: 'beach' });
  a.send({ t: 'host', op: 'clothes', value: 'beach' });
  await sleep(400);
  ok('only the admin sets them, and only the four words', no.every(([, s]) => s === 401 || s === 403) && (await clothes()) === 'waves', no.filter(([, s]) => s !== 401 && s !== 403).join(' '));
  await sleep(1100);
  const t0 = Date.now();
  const many = (await Promise.all(Array.from({ length: 16 }, (_, i) => call('POST', '/api/host', { op: 'clothes', value: i % 2 ? 'usual' : 'ward' }, adminCookie)))).map((r) => r.data);
  const room = 10 * Math.ceil((Date.now() - t0) / 1000); // on a busy PC the sixteen take longer than the second they are counted in
  ok('ten a second, then no more', many.filter((r) => r?.ok).length <= room && many.some((r) => r?.code === 'tooFast'), `${many.filter((r) => r?.ok).length} of 16 taken in ${Date.now() - t0} ms`);
  await sleep(1100);
  await act({ op: 'clothes', value: 'ward' });
  await starts({ kind: 'zombies', place: 'church', look: 'paint' }, 'zombies');
  ok('the host\'s choice, a children\'s game too: on every page before the first wave', same() && dressed(mode(a)) === '[[],["ward"]]', dressed(mode(a)));
  await act({ op: 'stop' });
  await until(() => mode(a)?.kind !== 'zombies' || mode(a)?.phase === 'done', 5000);
  admin.send({ t: 'mode', kind: 'free' });
  await sleep(700);
  admin.send({ t: 'mode', kind: 'zombies', place: 'house', clothes: 'beach' });
  await until(() => mode(a)?.kind === 'zombies' && mode(a)?.phase !== 'done', 5000);
  await sleep(400);
  const waves = [];
  let alike = same();
  for (let wave = 1; wave <= 12; wave++) {
    // The server takes one now and then only: asked again until it is there.
    for (let i = 0; i < 6 && mode(admin)?.zombies?.wave !== wave; i++) {
      admin.send({ t: 'zwave', wave });
      await until(() => pages.every((p) => mode(p)?.zombies?.wave === wave), 800);
    }
    alike &&= same() && mode(a)?.zombies?.wave === wave;
    waves.push((mode(a)?.zombies?.crew ?? []).join('+'));
  }
  const crews = waves.filter(Boolean);
  ok('a game from the menu is by wave, whatever its message asks: the same on every page', alike && crews.length >= 3 && new Set(crews).size === 2, waves.map((w, i) => `${i + 1}:${w || '-'}`).join(' '));
  ok('the first three and the rushes the usual ones, never two crews in a row nor the same one twice', [0, 1, 2, 6, 11].every((i) => !waves[i]) && waves.every((w, i) => !w || !waves[i - 1]) && crews.every((w, i) => w !== crews[i - 1]));
  admin.send({ t: 'mode', kind: 'free' });
  await act({ op: 'clothes', value: 'waves' });
  await sleep(700);

  // ---- The admin's own menu, with everything on: a game without any of it.
  await act({ op: 'part2', on: true });
  for (const tick of TICKS) await act({ op: 'part2', tick, value: true });
  await sleep(500);
  admin.send({ t: 'mode', kind: 'free' });
  await sleep(700);
  admin.send({ t: 'mode', kind: 'zombies', place: 'house', horror: true, blood: true, part2: { horror: true, blood: true } });
  const menu = await until(() => mode(a)?.kind === 'zombies' && mode(a)?.phase !== 'done', 5000);
  await sleep(400);
  ok('a game from the admin\'s own menu has none, whatever its message asks', menu && flags(mode(a)) === '', `${mode(a)?.kind} ${flags(mode(a))}`);
  admin.send({ t: 'mode', kind: 'free' });
  await sleep(700);

  // ---- Hardcore rules and a dry award: one minute between two teams.
  await act({ op: 'teams', count: 2 });
  for (const [i, g] of guests.entries()) await act({ op: 'move', name: g.name, team: i < 3 ? 0 : 1 });
  await starts({ kind: 'teams', minutes: 1, goal: 40, look: 'real' }, 'teams');
  ok('a team game: hardcore and blood, no horror', pages.every((p) => flags(mode(p)) === 'hardcore:true blood:true'), flags(mode(a)));
  ok('sixty health for everyone', guests.every((g) => g.hp === 60), guests.map((g) => g.hp).join(' '));
  ok('no names above heads', guests.every((g) => g.of('rules').at(-1)?.rules?.names === false));
  await sleep(2600);
  const shoot = async (by, target) => {
    const [dx, dy, dz] = [target.at.x - by.at.x, target.at.y - by.at.y, target.at.z - by.at.z];
    by.yaw = Math.atan2(-dx, -dz);
    by.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    for (let i = 0; i < 3; i++) {
      state(by);
      await sleep(60);
    }
    const [hp, kills] = [by.hp, hall.of('kill').length];
    by.send({ t: 'hit', target: target.name, w: by.w, body: 1, head: 0 });
    await sleep(350);
    const fell = hall.of('kill').slice(kills);
    return { kill: fell.find((m) => m.victim === target.name) ?? null, own: by.hp < hp || fell.some((m) => m.victim === by.name) };
  };
  // Their start lies on both sides of the main house: whoever comes back behind it walks round its west side, to two metres from `by`.
  const close = async (c, by) => {
    const way = (c.at.z < 5) === (by.at.z < 5) ? [by.at] : [{ x: -4.5, z: c.at.z }, { x: -4.5, z: by.at.z }, by.at];
    for (const [k, p] of way.entries()) {
      for (let i = 0; i < 160; i++) {
        const [dx, dz] = [p.x - c.at.x, p.z - c.at.z], far = Math.hypot(dx, dz);
        if (far < (k === way.length - 1 ? 2.2 : 0.3)) break;
        c.at = { ...c.at, x: c.at.x + (dx / far) * 0.25, z: c.at.z + (dz / far) * 0.25 };
        state(c);
        await sleep(50);
      }
    }
  };
  // `a` brings down their own side three times; the next one comes back on them.
  const downs = [];
  for (let i = 0, t0 = Date.now(); downs.length < 3 && Date.now() - t0 < 30_000; i++) {
    const mate = [b, c][i % 2];
    await close(mate, a);
    const { kill } = await shoot(a, mate);
    if (kill) downs.push(kill);
    await sleep(1300); // the sniper rifle's own pace
  }
  ok('a hit on one\'s own side counts, and it is said', downs.length === 3 && downs.every((k) => k.killer === a.name && k.own === 1), JSON.stringify(downs));
  const scores = () => hall.of('scores').at(-1)?.list?.find((s) => s.name === a.name || s[0] === a.name);
  ok('and it is no tag of theirs, nor a point for the team', !(scores()?.kills > 0) && mode(hall)?.score?.house === 0, JSON.stringify([scores(), mode(hall)?.score]));
  let back = null;
  for (let i = 0; !back && i < 12; i++) {
    await close([b, c][i % 2], a);
    const r = await shoot(a, [b, c][i % 2]);
    if (r.own || r.kill) back = r;
    else await sleep(1300);
  }
  ok('after three of them it comes back on the one who fires', back?.own === true && !back.kill, JSON.stringify(back));
  await until(() => mode(hall)?.phase === 'done', 60_000);
  await sleep(400);
  const awards = mode(d)?.results?.awards ?? [];
  ok('its result has a dry award: the one who stood still all game', awards.some((w) => w.id === 'camper' && w.n >= 45), JSON.stringify(awards));

  // ---- A children's game: none of it, and it is all off after it.
  await act({ op: 'stop' });
  await sleep(500);
  await starts({ kind: 'zombies', place: 'house', look: 'paint' }, 'zombies');
  const after = await part2();
  ok('a children\'s game has none of it, and Part 2 is off', pages.every((p) => flags(mode(p)) === '') && after.on === false && TICKS.every((t) => after[t] === false), `${flags(mode(a))} ${JSON.stringify(after)}`);
  ok('its players have their hundred health back', await until(() => guests.every((g) => g.hp === undefined || g.hp === 100), 4000), guests.map((g) => g.hp).join(' '));
  await act({ op: 'stop' });
} finally {
  clearInterval(beat);
  await act({ op: 'reset' }).catch(() => {});
  for (const p of pages) p.ws.close();
}
console.log(failed ? `${failed} failed` : 'all good');
await sleep(300);
process.exit(failed ? 1 : 0);
