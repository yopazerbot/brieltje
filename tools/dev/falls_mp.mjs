// Down from the roofs, together (server/falls.mjs, src/player.ts): two real pages on a throwaway game server that serves a
// build with window.briel (NODE_ENV=development). Faller, in Action, runs off a roof by the church and goes over the rail of
// the church's roof walk: what the server takes for it must be what the page counted itself, and Watcher sees and hears it
// land; nobody's kill, and a line in the feed only when it was the end. Then a Zombies game: down until helped up. No
// message says "I fell".
//
//   ADMIN_PASSWORD=... node tools/dev/falls_mp.mjs --url http://localhost:8700/ --api http://localhost:8700 \
//     --ports 15600,15601 [--quality medium] [--part roofs|zombies] [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:8700/', api: 'http://localhost:8700', ports: '15600,15601', quality: 'medium', part: '', out: '' });
localOnly(o.url, '--url');
localOnly(o.api); // it logs in as the admin and starts games: a throwaway server on this computer only
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error('ADMIN_PASSWORD is not set');
const ports = o.ports.split(',').map(Number);
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const js = JSON.stringify;

const login = await fetch(`${o.api}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api }, body: js({ username: 'admin', password }) });
ok('admin login', login.ok);
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const { default: WebSocket } = await import('../../web/node_modules/ws/wrapper.mjs');
const admin = new WebSocket(`ws://${new URL(o.api).host}/ws?v=4`, { headers: { Cookie: cookie, Origin: o.api } });
admin.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.t === 'ping') admin.send(js({ t: 'pong', n: m.n }));
});
await new Promise((res, rej) => (admin.on('open', res), admin.on('error', rej)));
admin.send(js({ t: 'rules', parachute: false }));

const pages = [];
async function page(port, name) {
  const b = await launch({ port, width: 1200, height: 675 });
  console.log(`${name}: browser PID ${b.pid}`);
  pages.push(b);
  // What its page sends of where it is, kept: [when, the message] (told when a check fails).
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const was = WebSocket.prototype.send; window.__out = []; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.includes('"t":"state"')) { __out.push([Math.round(performance.now()), d]); if (__out.length > 600) __out.shift(); } return was.call(this, d); }; })()` });
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','${o.quality}');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','church');` });
  const url = new URL(o.url);
  url.searchParams.set('nobake', '');
  url.searchParams.set('day', '2026-12-25');
  await b.send('Page.navigate', { url: url.href });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // a build with window.briel attaches the start screen's handlers late
  const step = (n) => b.waitFor(`Number(document.getElementById('start-panel').dataset.step) === ${n}`, 30000);
  await b.evaluate(`(() => { const n = document.getElementById('nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('guest-go').click(); return true; })()`);
  await step(2);
  await b.evaluate("(() => { const a = document.getElementById('mp-age'); a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#mp-choice [data-mp=multi]').click(); return true; })()");
  await step(3);
  await b.evaluate("(() => { document.querySelector('#mode-start [data-play=action]').click(); document.getElementById('choose-kbm').click(); return true; })()");
  await b.waitFor('!!window.briel', 300000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor('!!briel.combat.me', 60000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  return b;
}
const put = (b, [x, z, feet], [tx, tz], pitch = 0) => b.evaluate(`briel.teleport(${x}, ${z}, ${feet}, Math.atan2(${x - tx}, ${z - tz}), ${pitch}), 0`, false);
const read = async (b, s) => JSON.parse(await b.evaluate(`JSON.stringify(${s})`, false));
const hold = (b, h) => b.evaluate(`briel.hold(${js(h)}), 0`, false);

process.on('exit', (code) => code && console.log('FAILED (stopped)'));
try {
  const tag = Array.from({ length: 4 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
  const [faller, watcher] = [await page(ports[0], `Fall${tag}`), await page(ports[1], `Watch${tag}`)];
  const name = `fall${tag}`;
  for (const b of [faller, watcher]) await b.evaluate("briel.travel('church')", false); // the server's own trip: it knows where we stand
  await faller.sleep(4000);
  await put(watcher, [548, -757, 5.4], [530, -765]);
  await watcher.evaluate("(() => { const a = briel.avatars, was = a.onAir; window.__heard = []; a.onAir = (at, v) => { if (v) window.__heard.push(v); was(at, v); }; })()", false);
  await faller.evaluate(`(() => { const p = briel.player, land = p.onLand; window.__fell = []; p.onLand = (v, m) => { window.__fell.push([v, m]); land(v, m); }; })()`, false);
  const own = () => read(faller, "({ x: briel.player.x, y: briel.player.feet, z: briel.player.z, hp: briel.combat.hp, alive: briel.combat.alive, fell: window.__fell, title: document.getElementById('death-title').textContent })");
  const seen = () => read(watcher, `(() => { const p = briel.avatars.avatars.get(${js(name)})?.root.position; return p ? { x: p.x, y: p.y, z: p.z } : null; })()`);
  const feed = (b) => read(b, "[...document.querySelectorAll('#killfeed .kf')].map((e) => e.textContent)");
  const cost = (m) => (m > 3 ? Math.round((m - 3) * 11) : 0);
  /** The way down as Faller's page sent it: [when, its own time, height], for whoever looks into a check that failed. */
  const sent = async (what) => {
    const list = await read(faller, "__out.slice(-160).map(([at, d]) => { const m = JSON.parse(d); return [at, m.ct, m.y, m.armed ? 1 : 0, m.flying ? 1 : 0]; })");
    console.log(`     sent, ${what}: ${js(list)}`);
  };
  /** Faller to a place, until Watcher sees it there: the server lets nobody go up faster than a climb. */
  const start = async (what, [x, z, feet], k) => {
    await hold(faller, null);
    await faller.evaluate(`briel.teleport(${x}, ${z}, ${feet}, ${k}, 0), 0`, false);
    let q = null;
    for (let i = 0; i < 100; i++) {
      await faller.sleep(400);
      q = await seen();
      const p = await own();
      if (q && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 0.3) break;
      if (i === 99) ok(`${what}: Watcher sees Faller at the start`, false, js([p, q]));
    }
    await faller.sleep(500);
    await faller.evaluate('window.__fell.length = 0', false);
  };

  /** Running, with the jump key pressed in every picture or not at all, until they are down, or `ms` have gone by. (Pressed, not held: held you fly. And not with briel.press: that is a step of the body the page's time knows nothing of.) */
  const run = async (jumps, ms = 6000) => {
    await hold(faller, { moveY: 1, sprint: true, ...(jumps ? { jumpPressed: true } : {}) });
    const until = Date.now() + ms;
    let q = await own();
    const y = q.y;
    while (Date.now() < until && q.alive && !q.fell.some((f) => f[1] > 2)) {
      await faller.sleep(150);
      q = await own();
      if (y - q.y > 2.4) await hold(faller, null); // on the way down: no further than where they land
    }
    await hold(faller, null);
    await faller.sleep(900); // the server's word, and Watcher's page a moment behind
    return own();
  };
  // Where from, looking which way, jumping or not, and where Watcher stands to see it (within 25 m: heard).
  for (const [what, at, k, jumps, by] of o.part === 'zombies' ? [] : [
    ['off a roof at a run', [508, -745, 12.9], Math.PI / 4, false, [497, -752, 5]],
    ['over the rail of the church’s roof walk', [532, -735, 21.9], (3 * Math.PI) / 4, true, [517.5, -732.5, 5.9]],
  ]) {
    const before = (await own()).hp;
    await put(watcher, by, [at[0], at[1]], 0.3);
    await start(what, at, k);
    await watcher.evaluate('window.__heard.length = 0', false);
    const from = await own();
    const now = await run(jumps);
    const page = Math.max(0, ...now.fell.map((f) => f[1]));
    const taken = before - now.hp;
    ok(`${what}: down`, now.y < from.y - 2.5 || !now.alive, `${from.y.toFixed(1)} to ${now.y.toFixed(1)} m, the page counted ${page.toFixed(2)} m`);
    const same = Math.abs(Math.min(before, cost(page)) - taken) <= 6;
    ok(`${what}: the server takes what the page counted`, same, `${taken} of health, for ${cost(page)}`);
    if (!same) await sent(what);
    const heard = Math.max(0, ...(await read(watcher, 'window.__heard')));
    ok(`${what}: Watcher sees and hears it land`, now.alive ? Math.abs((heard * heard) / 19.62 - page) < 1.6 : true, now.alive ? `at ${heard.toFixed(1)} m/s` : 'they fell down: no landing');
    if (!now.alive) {
      const [mine, theirs] = [await feed(faller), await feed(watcher)];
      ok(`${what}: said as it was, on both`, /You fell from too high/.test(mine.at(-1)) && theirs.at(-1) === `Fall${tag} fell from too high` && /You fell/.test(now.title), js([mine.at(-1), theirs.at(-1), now.title]));
      if (o.out) await watcher.screenshot(join(o.out, 'down_watcher.png'));
      await faller.waitFor('briel.combat.alive', 12000);
      ok(`${what}: back, whole`, (await own()).hp === 100);
    }
  }
  if (o.part !== 'zombies') {
    const scores = await read(faller, 'briel.combat.scores.map((s) => [s.kills, s.deaths])');
    ok('nobody scored for it', scores.every(([k]) => !k) && scores.reduce((a, s) => a + s[1], 0) === 1, js(scores));
  }

  // In Zombies: down where they landed, and helped up there.
  if (o.part !== 'roofs') {
  admin.send(js({ t: 'mode', kind: 'zombies', place: 'church' }));
  for (const b of [faller, watcher]) await b.waitFor('!!briel.games.view?.zombies', 30000);
  await faller.sleep(1500);
  await put(watcher, [517.5, -732.5, 5.9], [532, -735], 0.3);
  await start('in Zombies', [532, -735, 21.9], (3 * Math.PI) / 4);
  const deep = await run(true);
  const lying = () => read(watcher, 'briel.games.view.zombies.down');
  ok('in Zombies: down', !deep.alive && (await lying()).includes(name), js([deep.y, deep.hp, await lying()]));
  if (deep.alive) await sent('in Zombies');
  await faller.sleep(4000);
  ok('and not back by themselves', !(await own()).alive);
  const at = await own();
  await put(watcher, [at.x + 0.7, at.z + 0.7, at.y + 0.05], [at.x, at.z]);
  await watcher.sleep(2500); // the server has them there
  await hold(watcher, { useHeld: true });
  await faller.waitFor('briel.combat.alive', 15000).catch(() => {});
  const helper = await read(watcher, "({ x: briel.player.x, y: briel.player.feet, z: briel.player.z, hp: briel.combat.hp, alive: briel.combat.alive, armed: JSON.parse(__out.at(-1)[1]).armed, prompt: document.getElementById('prompt').textContent, wave: briel.games.view.zombies })");
  await hold(watcher, null);
  const up = await own();
  const helped = up.alive && up.hp >= 40 && up.hp <= 50 && Math.hypot(up.x - at.x, up.z - at.z) < 2;
  ok('helped up where they landed, with half their health', helped, js([up.alive, up.hp]));
  if (!helped) console.log(`     ${js({ lies: [at.x, at.y, at.z], helper })}`);
  }
  for (const [n, b] of [['Faller', faller], ['Watcher', watcher]]) {
    const errors = b.logs.filter((l) => /^(error|exception)/i.test(l));
    ok(`${n}: no errors in the page`, !errors.length, errors.slice(0, 3).join(' | ').slice(0, 500));
  }
} finally {
  for (const b of pages) b.close();
  admin.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
