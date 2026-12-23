// A team match in two pages (Alice on a PC, Bob on a phone on Low), through a dev server whose proxy points at a throwaway
// game server (API_PORT=<server port> npx vite --port <n>). The admin (a socket of this script, on blue) starts Steal the
// flag and brings Bob (red) onto blue's stand. The check proves that Bob gets the flag and the marker that shows the way
// home with it, that choosing Explore while carrying drops it where they stand with a line why, that nobody exploring can
// pick it up, and that health lost to a hit comes back by itself once the fight is over, not all of it. Then a two-minute
// team deathmatch: both pages call out the last minute once and the last ten seconds. It takes pictures.
//
//   ADMIN_PASSWORD=... node tools/dev/team_match_mp.mjs --url http://localhost:5438/ --api http://localhost:8438
//        --ports 9862,9863 [--preset high] [--out <folder>]
//
// The password comes from the environment and is never printed. A fresh server on an empty web/.data, on your own port.
import { join } from 'node:path';
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { FIELDS } from '../../web/shared/flagFields.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5438/', api: 'http://localhost:8438', ports: '9862,9863', preset: 'high', out: '' });
localOnly(o.url, '--url');
localOnly(o.api); // the admin starts games: a throwaway server on this computer only
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error('ADMIN_PASSWORD is not set');
const [pa, pb] = o.ports.split(',').map(Number);
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The admin's socket.
const login = await fetch(`${o.api}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api }, body: JSON.stringify({ username: 'admin', password }) });
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const rootLog = [];
const act = (b) => fetch(`${o.api}/api/host`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api, Cookie: cookie }, body: JSON.stringify(b) }).then((r) => r.json()).catch(() => null);
const root = new WebSocket(`ws://${new URL(o.api).host}/ws?v=4`, { headers: { Cookie: cookie, Origin: o.api } });
root.on('message', (d) => {
  const m = JSON.parse(String(d));
  if (m.t === 'ping') root.send(JSON.stringify({ t: 'pong', n: m.n }));
  rootLog.push(m);
});
await new Promise((res, rej) => (root.on('open', res), root.on('error', rej)));
const admin = (m) => root.send(JSON.stringify(m));

/** A page that joins together under `name` (as tools/dev/drive_mp.mjs does). */
async function player(port, name, phone, preset) {
  const b = await launch({ port, width: 960, height: 540 });
  console.log(name, 'browser PID:', b.pid);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','${preset}');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.playMode','action');localStorage.setItem('briel.feedback','later');` });
  if (phone) {
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await b.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  }
  await b.send('Page.navigate', { url: o.url });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000);
  await b.evaluate(`(() => {
    const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-mp=multi]').click();
    const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
    document.querySelector('${phone ? '#choose-touch' : '#choose-kbm'}').click();
  })()`, false);
  await b.waitFor('!!window.briel', 90000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor("briel.village() === 'ready'", 240000);
  return b;
}
const tag = Math.random().toString(36).slice(2, 6);
const alice = await player(pa, `Alice${tag}`, false, o.preset);
const bob = await player(pb, `Bob${tag}`, true, 'low');
const pages = { alice, bob };
const names = { alice: `Alice${tag}`, bob: `Bob${tag}` };
const shot = async (b, name) => {
  if (o.out) await b.screenshot(join(o.out, name));
};
const toast = (b) => b.evaluate("document.getElementById('toast')?.textContent ?? ''");
const marks = (b) => b.evaluate("[...document.querySelectorAll('.obj-mark')].filter((e) => e.style.opacity > 0).map((e) => e.textContent).join('|')");
const lines = (b) => b.evaluate("document.body.innerText");
const me = { x: 0, y: 0, z: 0 };
const stand = (x, z, y, yaw = 0) => {
  Object.assign(me, { x, y, z });
  admin({ t: 'state', x, y, z, yaw, pitch: 0, armed: true, w: 'rifle' });
};
const walk = async (x, z, y) => {
  const from = { ...me };
  const n = Math.ceil(Math.hypot(x - from.x, z - from.z) / 0.34);
  for (let i = 1; i <= n; i++) {
    stand(from.x + ((x - from.x) * i) / n, from.z + ((z - from.z) * i) / n, from.y + ((y - from.y) * i) / n);
    await sleep(100);
  }
};
const flagNow = (b) => b.evaluate("JSON.stringify(briel.games.view.flag?.flags?.blue ?? null)").then((s) => JSON.parse(s ?? 'null'));
try {
  stand(4.5, 14, -0.1);
  await act({ op: 'teams', count: 2 });
  await act({ op: 'move', name: 'admin', team: 0 });
  await act({ op: 'move', name: names.alice, team: 0 });
  await act({ op: 'move', name: names.bob, team: 1 });
  await act({ op: 'move', name: names.alice.toLowerCase(), team: 0 });
  await act({ op: 'move', name: names.bob.toLowerCase(), team: 1 });
  admin({ t: 'mode', kind: 'flag', place: 'compact' });
  await sleep(6500); // past the spawn protection
  const teams = await alice.evaluate('JSON.stringify([briel.games.team, briel.games.view.kind])');
  ok('Steal the flag is on, Alice on blue', teams === '["blue","flag"]', teams);
  ok('Bob on red', (await bob.evaluate('briel.games.team')) === 'red');
  const home = rootLog.filter((m) => m.t === 'respawn' && m.name === 'admin').at(-1) ?? {};
  const [sx, sz, sy] = FIELDS.compact.bases.blue.stand;
  // The admin walks onto blue's stand in honest steps, brings Bob there, and steps aside (blue's touch sends a fallen flag home).
  Object.assign(me, { x: home.x, y: home.y ?? sy, z: home.z });
  await walk(sx, sz, sy);
  await act({ op: 'bring', name: names.bob });
  await act({ op: 'bring', name: names.bob.toLowerCase() });
  await sleep(1500);
  await walk(sx - 7, sz, sy);
  let f = await flagNow(alice);
  ok('Bob has the flag', f?.at === 'carried' && f.by?.toLowerCase() === names.bob.toLowerCase(), JSON.stringify(f));
  await sleep(6500); // the first seconds' markers have gone: this one stays
  ok('the way home with it is shown', /Bring it home/.test(await marks(bob)), await marks(bob));
  await shot(bob, 'carry_bob.png');
  await shot(alice, 'carry_alice.png');
  await bob.evaluate('briel.weapon.setEnabled(false)');
  await sleep(1500);
  f = await flagNow(alice);
  ok('Bob goes exploring: the flag falls', f?.at === 'ground', JSON.stringify(f));
  ok('and is told why', /put your gun away/.test(await lines(bob)));
  ok('no marker home any more', !/Bring it home/.test(await marks(bob)), await marks(bob));
  await sleep(5000); // past the rule against picking it straight up again
  f = await flagNow(alice);
  ok('standing by it exploring picks nothing up', f?.at === 'ground', JSON.stringify(f));
  ok('and says how to join in', /cannot touch a flag/.test(await lines(bob)));
  await shot(bob, 'explore_bob.png');
  await bob.evaluate('briel.weapon.setEnabled(true)');
  await sleep(1000);
  // The admin shoots Bob until about half.
  const hp = () => bob.evaluate('briel.combat.hp');
  for (let i = 0; i < 12 && (await hp()) > 55; i++) {
    const at = await bob.evaluate('({ x: briel.player.x, z: briel.player.z })');
    stand(me.x, me.z, me.y, Math.atan2(-(at.x - me.x), -(at.z - me.z)));
    await sleep(120);
    admin({ t: 'hit', target: names.bob.toLowerCase(), w: 'rifle', body: 1, head: 0 });
    await sleep(400);
  }
  const low = await hp();
  ok('Bob is hurt', low > 0 && low <= 60, String(low));
  await sleep(4000);
  ok('no healing in the fight', (await hp()) === low, String(await hp()));
  await sleep(5000);
  const mid = await hp();
  ok('then it comes back slowly', mid > low && mid <= 70, `${low} -> ${mid}`);
  await sleep(6000);
  ok('up to 70 and no further', (await hp()) === 70, String(await hp()));
  // The team deathmatch: two minutes, its last minute and last seconds called on both pages.
  for (const b of [alice, bob]) await b.evaluate("(() => { window.calls = []; const c = briel.combat, f = c.matchCall.bind(c); c.matchCall = (k) => { window.calls.push(k); f(k); }; })()", false);
  admin({ t: 'mode', kind: 'free' });
  await sleep(500);
  await act({ op: 'programme', list: [{ kind: 'teams', minutes: 2, goal: 5 }] });
  await act({ op: 'rewind', index: 0 });
  await act({ op: 'next' });
  let left = Infinity;
  let shown = '';
  for (let i = 0; i < 600; i++) {
    await sleep(300);
    const s = JSON.parse(await alice.evaluate("JSON.stringify([briel.games.view.kind, briel.games.view.phase, briel.games.match()?.left ?? null])"));
    if (s[0] === 'teams' && s[2] !== null) left = s[2];
    if (!shown && left < 59_500 && left > 57_000) {
      shown = await toast(alice);
      await shot(alice, 'minute_alice.png');
      await shot(bob, 'minute_bob.png');
      await alice.evaluate(`briel.combat.assist('Bob', 50)`, false);
    }
    if (s[0] === 'teams' && s[1] === 'done') break;
  }
  ok('the last minute on screen', /One minute left/.test(shown), shown);
  for (const who of ['alice', 'bob']) {
    const calls = JSON.parse(await pages[who].evaluate('JSON.stringify(window.calls)'));
    ok(`${who}: the last minute once, ten ticks`, calls.filter((c) => c === 'minute').length === 1 && calls.filter((c) => c === 'tick').length >= 9, calls.join(' '));
  }
  for (const who of ['alice', 'bob']) {
    const errors = pages[who].logs.filter((l) => /^(error|exception):/.test(l));
    ok(`${who}'s page: no errors`, !errors.length, errors.slice(0, 3).join(' | '));
  }
  admin({ t: 'mode', kind: 'free' });
  await sleep(500);
} finally {
  alice.close();
  bob.close();
  root.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
