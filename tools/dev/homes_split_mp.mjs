// The split screen (/splitscreen, src/seat.ts) and a code-locked home: two seats of one page, each with its own session,
// stand inside the main house. Against a throwaway game server (its API on --api) through a dev server whose proxy points
// at it (API_PORT=<port> npx vite --port <n>). The check joins the two seats as guests the way the split-screen page does
// (X-Briel-Seat) and puts their two frames on that page, then:
//   --mode both  each seat types the code in its own frame (the default);
//   --mode one   only seat 1 types it: seat 2 must stay out, and neither sees the other while seat 1 is inside;
//   --mode rejoin both type it, then both seats join again as guests (a new session each, as the page's Start does):
//                each frame is told the home is shut, and it opens again only with the code.
// Each seat's frame must draw the other's figure where it stands (and the server's ticks to each seat list the other).
// The code is made by the admin here and never printed. Pictures to --out.
//
//   ADMIN_PASSWORD=... node tools/dev/homes_split_mp.mjs --url http://localhost:5613/ --api http://localhost:8613 \
//     --port 9615 --out <folder> [--mode both|one|rejoin]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { findHome, homeAt } from '../../web/shared/homes.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5613/', api: 'http://localhost:8613', port: '9615', out: '', mode: 'both' });
localOnly(o.url, '--url');
localOnly(o.api); // it makes a home's code: a throwaway server on this computer only
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error('ADMIN_PASSWORD is not set');
if (o.out) mkdirSync(o.out, { recursive: true });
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
const login = await call('POST', '/api/login', { username: 'admin', password });
const admin = login.r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const code = (await call('POST', '/api/admin/homes/house/code', {}, admin)).data?.code;
ok('the admin made a code', typeof code === 'string');
const h = findHome('house');
// Nobody dropped by parachute at the start (as heliWash_mp.mjs): the seats start on the ground, where the check moves them.
const { default: WebSocket } = await import('../../web/node_modules/ws/wrapper.mjs');
const root = new WebSocket(`ws://${new URL(o.api).host}/ws?v=4`, { headers: { Cookie: admin, Origin: o.api } });
const rootLog = [];
root.on('message', (d) => {
  const m = JSON.parse(String(d));
  if (m.t === 's' || m.t === 'homelock' || m.t === 'system') rootLog.push(m);
  if (m.t === 'ping') root.send(JSON.stringify({ t: 'pong', n: m.n }));
});
await new Promise((res, rej) => (root.on('open', res), root.on('error', rej)));
root.send(JSON.stringify({ t: 'rules', parachute: false }));

const b = await launch({ port: Number(o.port), width: 1400, height: 520 });
console.log(`browser PID ${b.pid}`);
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.feedback','later');" });
await b.send('Page.navigate', { url: new URL('/splitscreen/', o.url).href });
await b.waitFor("document.readyState === 'complete'");
await b.sleep(1500);
const tag = Array.from({ length: 3 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
const names = [`Seatone${tag}`, `Seattwo${tag}`];
/** Join both seats as guests, as the split-screen page's Start does (its own fetch, with the seat's header). */
const joinSeats = () => b.evaluate(`(async () => {
  const out = [];
  for (const [i, name] of ${JSON.stringify(names)}.entries()) {
    const h = { 'X-Briel-Seat': String(i + 1), 'Content-Type': 'application/json' };
    const me = await fetch('/api/me', { headers: h });
    if (me.ok) await fetch('/api/logout', { method: 'POST', headers: h, body: '{}' });
    const r = await fetch('/api/join', { method: 'POST', headers: h, body: JSON.stringify({ name, age: true }) });
    out.push(r.ok ? r.status : r.status + ' ' + (await r.json().catch(() => ({}))).code);
  }
  return out;
})()`);
ok('both seats joined as guests', JSON.stringify(await joinSeats()) === '[200,200]');
const F = (i, expr) => `document.querySelectorAll('#grid iframe')[${i}].contentWindow.eval(${JSON.stringify(expr)})`;
const ev = (i, expr, wait = true) => b.evaluate(F(i, expr), wait);
/** The two frames, as the page's play() makes them (seat, controller, views), side by side; each seat's player starts. */
async function frames() {
  await b.evaluate(`(() => {
    document.getElementById('setup').hidden = true;
    const grid = document.getElementById('grid');
    grid.hidden = false;
    grid.dataset.count = '2';
    grid.replaceChildren();
    for (const n of [1, 2]) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const f = document.createElement('iframe');
      f.dataset.seat = String(n);
      f.dataset.pad = n === 1 ? 'kbm' : '0';
      f.dataset.views = '2';
      f.src = '/?nobake';
      cell.append(f);
      grid.append(cell);
    }
    return true;
  })()`);
  for (const i of [0, 1]) {
    await b.waitFor(`(() => { try { return !!${F(i, 'window.briel && briel.combat.me')}; } catch { return false; } })()`, 300000);
  }
  // Each seat's player starts playing (a click, or a press of its controller): its menu closes, its states go out.
  for (const i of [0, 1]) {
    let open = true;
    for (let k = 0; k < 40 && open; k++) {
      await ev(i, `document.getElementById('choose-${i ? 'pad' : 'kbm'}').click()`, false);
      await sleep(1500);
      open = await ev(i, 'briel.askState().menuOpen');
    }
    ok(`seat ${i + 1} plays (its menu shut)`, !open, open ? await ev(i, "document.body.className + ' | ' + document.getElementById('overlay').className") : '');
  }
}
await frames();
const me = [await ev(0, 'briel.combat.me'), await ev(1, 'briel.combat.me')];
ok('each frame plays as its seat', me[0] === names[0].toLowerCase() && me[1] === names[1].toLowerCase(), JSON.stringify(me));

const where = (i) => ev(i, '({ x: briel.player.x, z: briel.player.z, feet: briel.player.feet })');
async function walkTo(i, x, z, face) {
  const from = await where(i);
  const n = Math.max(1, Math.ceil(Math.hypot(x - from.x, z - from.z) / 0.35));
  for (let k = 1; k <= n; k++) {
    const px = from.x + ((x - from.x) * k) / n, pz = from.z + ((z - from.z) * k) / n;
    await ev(i, `briel.teleport(${px}, ${pz}, briel.world.groundAt(${px}, ${pz}, briel.player.feet + 1, 0).y, briel.player.yaw, 0)`, false);
    await sleep(110);
  }
  if (face) await ev(i, `briel.teleport(${x}, ${z}, briel.player.feet, ${Math.atan2(-(face.x - x), -(face.z - z))}, -0.05)`, false);
}
/** Wait (at most 15 s) until frame `i` draws `who` within a metre of where its own frame has them: the server's copy runs in. */
async function settled(i, who, whoFrame) {
  let d = null;
  for (let k = 0; k < 30; k++) {
    d = await drawn(i, who, whoFrame);
    if (d.visible && !d.away && d.off < 1) break;
    await sleep(500);
  }
  return d;
}
async function drawn(i, who, whoFrame) {
  const at = await where(whoFrame);
  const f = await ev(i, `(() => { const a = briel.avatars.avatars.get(${JSON.stringify(who)}); if (!a) return null; const p = a.root.position; return { visible: a.root.visible, away: !!a.away, x: p.x, y: p.y, z: p.z }; })()`);
  return { ...f, off: f ? Math.hypot(f.x - at.x, f.z - at.z) : null };
}
function insideSpot(n) {
  const [x0, z0, x1, z1] = h.bands[0].box;
  let k = 0;
  for (let x = x0; x <= x1; x += 0.25) {
    for (let z = z0; z <= z1; z += 0.25) {
      if ([[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([dx, dz]) => homeAt(x + dx, z + dz, 0.05) === h.id) && k++ === n * 40) return { x, z };
    }
  }
  throw new Error('no spot inside');
}
const unlock = (i) => ev(i, `briel.homeLocks.unlock('house', ${JSON.stringify(code)})`);
const inside = async (i) => {
  const p = await where(i);
  return homeAt(p.x, p.z, p.feet + 0.05) === h.id;
};
const s = [insideSpot(0), insideSpot(2)];
const door = [-0.46, 20.5];

try {
  await Promise.all([walkTo(0, door[0] + 1, door[1]), walkTo(1, door[0] - 1, door[1])]);
  await sleep(1500);
  if (process.env.TRACE) {
    const last = (n) => { for (let i = rootLog.length - 1; i >= 0; i--) { const e = rootLog[i].p?.find((q) => q[0] === n); if (e) return e; } return null; };
    console.log(`trace server has ${JSON.stringify(me.map(last))}; pages at ${JSON.stringify([await where(0), await where(1)])}; net ${JSON.stringify([await ev(0, 'briel.net()'), await ev(1, 'briel.net()')])}`);
  }
  ok('at the door: seat 1 draws seat 2', (await drawn(0, me[1], 1)).visible);
  ok('seat 1: the code opens it in its frame', (await unlock(0)) === '');
  if (o.mode !== 'one') ok('seat 2: the code opens it in its frame', (await unlock(1)) === '');
  ok(`seat 2's frame has the home ${o.mode === 'one' ? 'shut' : 'open'}`, (await ev(1, "briel.homeLocks.isOpen('house')")) === (o.mode !== 'one'));
  // In through the wall in one step (a shut front door would stop a walk on the page; the server runs its copy after).
  const into = (i, p, q) => ev(i, `briel.teleport(${p.x}, ${p.z}, briel.world.groundAt(${p.x}, ${p.z}, 1, 0).y, ${Math.atan2(-(q.x - p.x), -(q.z - p.z))}, -0.05)`, false);
  await into(0, s[0], s[1]);
  if (o.mode !== 'one') await into(1, s[1], s[0]); // without the code it stays at the door (a teleport would skip its page's barrier)
  await sleep(3000); // the server's copies run in at a runner's pace (settled waits for the rest)
  const shot = async (name) => o.out && b.screenshot(join(o.out, `split-${o.mode}-${name}.png`));
  if (o.mode === 'one') {
    ok('seat 1 is inside', await inside(0));
    ok('seat 2 is out', !(await inside(1)));
    const d = await drawn(1, me[0], 0);
    ok('seat 2 (no code) does not draw seat 1 inside', !d.visible || d.away, JSON.stringify(d));
    await shot('inside');
  } else {
    ok('both seats are inside', (await inside(0)) && (await inside(1)));
    const d01 = await settled(0, me[1], 1);
    const d10 = await settled(1, me[0], 0);
    ok('seat 1 draws seat 2 inside, where it is', d01.visible && !d01.away && d01.off < 1, JSON.stringify(d01));
    ok('seat 2 draws seat 1 inside, where it is', d10.visible && !d10.away && d10.off < 1, JSON.stringify(d10));
    await shot('inside');
  }
  if (o.mode === 'rejoin') {
    // Stop, then Start again on the split-screen page: the frames go, each seat leaves and joins again as a guest (a new
    // session, the server's new join_ok), and new frames load. Nothing of the code is kept: both frames start shut.
    await b.evaluate("(() => { document.getElementById('grid').replaceChildren(); return true; })()");
    await sleep(1500);
    const again = await joinSeats();
    ok('both seats joined again', JSON.stringify(again) === '[200,200]', JSON.stringify(again));
    await frames();
    for (const i of [0, 1]) ok(`seat ${i + 1}: the home is shut in its new frame (its new session has no grant)`, (await ev(i, "briel.homeLocks.isOpen('house')")) === false);
    await Promise.all([walkTo(0, door[0] + 1, door[1]), walkTo(1, door[0] - 1, door[1])]);
    ok('seat 1: the code opens it again', (await unlock(0)) === '');
    ok('seat 2: the code opens it again', (await unlock(1)) === '');
    await into(0, s[0], s[1]);
    await into(1, s[1], s[0]);
    await sleep(3000);
    ok('both seats are inside again', (await inside(0)) && (await inside(1)));
    const r01 = await settled(0, me[1], 1);
    const r10 = await settled(1, me[0], 0);
    ok('after joining again: seat 1 draws seat 2 inside', r01.visible && !r01.away && r01.off < 1, JSON.stringify(r01));
    ok('after joining again: seat 2 draws seat 1 inside', r10.visible && !r10.away && r10.off < 1, JSON.stringify(r10));
    await shot('rejoined');
  }
  const errors = b.logs.filter((l) => /^(error|exception)/i.test(l) && !/Failed to load resource/.test(l));
  ok('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
} finally {
  b.close();
  root.close();
  await call('DELETE', '/api/admin/homes/house/code', undefined, admin);
  console.log(failed ? `${failed} FAILED` : 'all ok');
}
