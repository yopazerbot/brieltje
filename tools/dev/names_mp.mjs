// Opponents' names in a game of two teams (web/src/net/nameSight.ts), in two pages: Alice on blue, Bob on red, church
// against school. The admin (a socket of this script, on blue) walks to a spot behind a wall and one in the open and brings
// Bob there. Proves on Alice's page: no name while Bob is behind a wall, the name soon after he is in sight, gone soon after
// he is not; her own side's name also through the wall; in free play every name through the wall as before. Prints what a
// frame's looks cost. Takes pictures with --out.
//
//   ADMIN_PASSWORD=... node tools/dev/names_mp.mjs --url http://localhost:8438/ --api http://localhost:8438 --ports 9862,9863
//        [--preset medium] [--out <folder>]
//
// The password comes from the environment and is never printed. A fresh server on an empty web/.data, on your own port.
import { join } from 'node:path';
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:8438/', api: 'http://localhost:8438', ports: '9862,9863', preset: 'medium', out: '' });
localOnly(o.url, '--url');
localOnly(o.api); // the admin starts games: a throwaway server on this computer only
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error('ADMIN_PASSWORD is not set');
const ports = o.ports.split(',').map(Number);
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const login = await fetch(`${o.api}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api }, body: JSON.stringify({ username: 'admin', password }) });
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const act = (b) => fetch(`${o.api}/api/host`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api, Cookie: cookie }, body: JSON.stringify(b) }).then((r) => r.json()).catch(() => null);
const root = new WebSocket(`ws://${new URL(o.api).host}/ws?v=4`, { headers: { Cookie: cookie, Origin: o.api } });
const me = { x: 4.5, y: -0.1, z: 14 };
root.on('message', (d) => {
  const m = JSON.parse(String(d));
  if (m.t === 'ping') root.send(JSON.stringify({ t: 'pong', n: m.n }));
  if (m.t === 'respawn' && m.name === 'admin') Object.assign(me, { x: m.x, y: m.y ?? me.y, z: m.z });
});
await new Promise((res, rej) => (root.on('open', res), root.on('error', rej)));
const stand = () => root.send(JSON.stringify({ t: 'state', ...me, yaw: 0, pitch: 0, armed: true, w: 'rifle' }));
const beat = setInterval(stand, 200); // the admin's page, sending where they are
const walk = async (to) => {
  const from = { ...me };
  const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.5));
  for (let i = 1; i <= n; i++) {
    for (const k of ['x', 'y', 'z']) me[k] = from[k] + ((to[k] - from[k]) * i) / n;
    stand();
    await sleep(90);
  }
};

const tag = Math.random().toString(36).slice(2, 6);
const names = [`Alice${tag}`, `Bob${tag}`];
const pages = [];
try {
  for (const [i, name] of names.entries()) {
    const b = await launch({ port: ports[i], width: 960, height: 540 });
    pages.push(b);
    console.log(name, 'browser PID:', b.pid);
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','${i ? 'low' : o.preset}');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.settings', JSON.stringify({ thirdPerson: true, views: 2 }))` });
    await b.send('Page.navigate', { url: o.url });
    await b.waitFor("!!document.querySelector('#choose-kbm')");
    await b.sleep(5000);
    await b.evaluate(`(() => {
      const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-mp=multi]').click();
      const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
      document.querySelector('#choose-kbm').click();
    })()`, false);
    await b.waitFor('!!window.briel', 90000);
    await b.waitFor("document.getElementById('overlay').classList.contains('hidden')", 240000);
    await b.waitFor("briel.village() === 'ready'", 240000);
  }
  const [alice, bob] = pages;
  const shot = async (n) => {
    if (o.out) await alice.screenshot(join(o.out, n));
  };
  /** The share of a name Alice's page draws now: 0 none, 1 whole; -1 no such figure. */
  const share = (name) => alice.evaluate(`(() => { const a = [...briel.avatars.avatars].find(([n]) => n.toLowerCase() === '${name.toLowerCase()}')?.[1]; return !a ? -1 : a.tag.visible && a.tag.material.visible ? a.tag.material.opacity : 0; })()`);
  const bring = async (at) => {
    await walk(at);
    for (const n of new Set([names[1], names[1].toLowerCase()])) await act({ op: 'bring', name: n });
  };
  await act({ op: 'teams', count: 2 });
  for (const [n, team] of [['admin', 0], [names[0], 0], [names[1], 1], [names[0].toLowerCase(), 0], [names[1].toLowerCase(), 1]]) await act({ op: 'move', name: n, team });
  ok('church against school starts', !!(await act({ op: 'start', kind: 'teams', blue: 'church', red: 'school', minutes: 10, look: 'paint' })));
  await alice.waitFor("briel.games.view.kind === 'teams' && briel.games.view.phase === 'playing'", 30000);
  await sleep(5000);
  ok('Alice and Bob are opponents', await alice.evaluate(`!!briel.games.team && !briel.games.friend('${names[1]}') && !briel.games.friend('${names[1].toLowerCase()}')`));
  ok('Bob at the school, behind the houses: no name', (await share(names[1])) === 0, String(await share(names[1])));
  await shot('1_start.png');
  // Two spots 12 to 26 m from Alice, before her: one in the open, one behind something solid.
  const spots = await alice.evaluate(`(() => {
    const p = briel.player, eye = briel.three.composer.passes.find((q) => q.camera?.isPerspectiveCamera).camera.position, found = {};
    for (let r = 12; r <= 26; r += 2) for (let k = -8; k <= 8; k++) {
      const a = p.yaw + k * 0.15, x = p.x - Math.sin(a) * r, z = p.z - Math.cos(a) * r, y = briel.world.groundAt(x, z, p.feet + 2, 0).y;
      if (Math.abs(y - p.feet) > 1.2 || !briel.world.boxFree(x, z, 0, 0.6, 0.6, y + 0.3, y + 1.8)) continue;
      const parts = [0.4, 1.65, 2.2].map((up) => [-0.4, 0, 0.4].map((s) => briel.world.sees(eye, { x: x + Math.cos(a) * s, y: y + up, z: z - Math.sin(a) * s }, p))).flat();
      const kind = parts.every(Boolean) ? 'open' : parts.some(Boolean) ? null : 'behind';
      if (kind && !found[kind]) found[kind] = { x, y, z, r };
    }
    return found;
  })()`);
  console.log('spots', JSON.stringify(spots));
  ok('a spot in the open and one behind a wall', !!spots.open && !!spots.behind);
  await bring(spots.open);
  await walk({ ...spots.open, x: spots.open.x + 2 });
  await sleep(1500);
  ok('in sight: the name', (await share(names[1])) === 1, String(await share(names[1])));
  await shot('2_in_sight.png');
  await bring(spots.behind);
  await sleep(1800);
  ok('behind the wall: no name', (await share(names[1])) === 0, String(await share(names[1])));
  ok('her own side there: the name, through the wall', (await share('admin')) === 1, String(await share('admin')));
  await shot('3_behind.png');
  // What the looks cost: sixteen opponents' worth, over this square and far off.
  const cost = await alice.evaluate(`(() => {
    const eye = briel.three.composer.passes.find((q) => q.camera?.isPerspectiveCamera).camera.position, p = briel.player; let t = performance.now(), n = 0;
    for (let i = 0; i < 2000; i++) { const a = i * 0.61, r = 10 + (i % 80); briel.world.sees(eye, { x: p.x + Math.sin(a) * r, y: p.feet + 1.6, z: p.z + Math.cos(a) * r }, p); n++; }
    return (performance.now() - t) / n;
  })()`);
  ok('the looks cost next to nothing', cost * 2 < 0.5, `${(cost * 2).toFixed(2)} ms a frame at most (two lines, 10 to 90 m)`);
  await act({ op: 'stop' });
  await sleep(2500);
  await bring(spots.behind);
  await sleep(1500);
  ok('free play: every name as before, through the wall', (await share(names[1])) === 1, String(await share(names[1])));
} finally {
  clearInterval(beat);
  root.close();
  for (const b of pages) b.close();
}
console.log(failed ? `${failed} failed` : 'all ok');
await sleep(300);
process.exit(failed ? 1 : 0);
