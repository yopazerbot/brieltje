// The zombies' cobblestones with two people on one server: does a stone fly in both pages as the server throws it, does it hit who
// stands, miss who steps aside, and break in the air when it is shot, in both pages alike? In two real browsers against a server
// on which two zombies throw from the first wave on (tools/dev/stones_server.mjs) and its build with window.briel
// (NODE_ENV=development).
//
//   ADMIN_PASSWORD=... node tools/dev/stones_mp.mjs --url http://localhost:8521/ --api http://localhost:8521 \
//     --ports 15241,15242 [--quality medium] [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:8521/', api: 'http://localhost:8521', ports: '15241,15242', quality: 'medium', out: '' });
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
const read = async (b, s) => JSON.parse(await b.evaluate(`JSON.stringify(${s})`, false));

/**
 * In each page: every stone it is told of ([n, from, way, s in the air, whether it is thrown at who plays here]) and how it ended,
 * the health lost, and what who plays here does: 'stand', 'aside' (a step out of its way once it flies) or 'shoot' (at it).
 */
const WATCH = `(() => {
  const z = briel.zombies, threw = z.threw, ends = z.stoneEnds, p = briel.player;
  const w = (window.__w = { stones: [], ends: [], hurt: [], does: 'stand', steps: 0, shots: 0, stumble: 0, hp: briel.combat.hp });
  z.threw = (s) => {
    const x = s.x + s.vx * s.end, y = s.z + s.vz * s.end, near = Math.min(...[0.8, 0.85, 0.9, 0.95, 1].map((k) => Math.hypot(s.x + s.vx * s.end * k - p.x, s.z + s.vz * s.end * k - p.z)));
    const mine = near < 1.3;
    w.stones.push({ n: s.n, p: [s.x, s.y, s.z], v: [s.vx, s.vy, s.vz], end: s.end, mine, at: performance.now(), end2: [x, y] });
    threw.call(z, s);
    if (mine && w.does === 'aside') {
      const to = ++w.steps % 2 ? 1 : -1; // eyes on who threw it, a run to one side; the next time back to the other
      setTimeout(() => { p.yaw = Math.atan2(p.x - s.x, p.z - s.z); p.pitch = 0; briel.hold({ moveX: to }); }, 350);
      setTimeout(() => briel.hold(null), 1700);
    }
  };
  // Shooting: every frame the crosshair goes to where the stone will be a frame later, and the shot goes off when it is there.
  const up = z.update;
  let last = 0, aimed = null;
  z.update = (dt, eye) => {
    up.call(z, dt, eye);
    if (w.does !== 'shoot') return;
    if (aimed !== null && performance.now() - last > 380 && z.stones?.list.get(aimed)?.gone === 0) { last = performance.now(); w.shots++; briel.fire(); }
    aimed = null;
    const s = [...(z.stones?.list.values() ?? [])].find((q) => !(q.gone > 0) && q.t > 0.3 && q.t + 2 * dt < q.end);
    if (!s) return;
    const at = z.stones.where(s, s.t + dt, s.off.clone()), d = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
    p.yaw = Math.atan2(eye.x - at.x, eye.z - at.z);
    p.pitch = Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z));
    if (d > 1.5 && d < 13) aimed = s.n;
  };
  z.stoneEnds = (n, how, at) => { w.ends.push({ n, how, at: performance.now() }); return ends.call(z, n, how, at); };
  setInterval(() => {
    w.stumble = Math.max(w.stumble, p.stumble);
    const hp = briel.combat.hp;
    if (hp < w.hp) w.hurt.push(w.hp - hp);
    w.hp = hp;
  }, 16);
})()`;

process.on('exit', (code) => code && console.log('FAILED (stopped)'));
try {
  const tag = Array.from({ length: 4 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
  const both = [await page(ports[0], `Stand${tag}`), await page(ports[1], `Shoot${tag}`)], [stand, shoot] = both;
  for (const b of both) await b.evaluate("briel.travel('church')", false);
  await stand.sleep(4000);
  admin.send(js({ t: 'mode', kind: 'zombies', place: 'church' }));
  for (const b of both) await b.waitFor("briel.games.view.kind === 'zombies'", 30000);
  for (const b of both) await b.waitFor('!!briel.zombies.stones', 60000);
  // On the square before the church, so far apart that neither steps into the other's stones: the horde sees both.
  for (const [i, b] of both.entries()) await b.evaluate(`briel.teleport(${518 + 9 * i}, -765.5, ${4.9}, 0, 0), 0`, false);
  for (const b of both) await b.evaluate(WATCH, false);
  const count = (b, s) => read(b, `__w.${s}`);
  const until = async (test, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await stand.sleep(250)) if (await test()) return true;
    return false;
  };

  ok('stones fly', await until(async () => (await count(stand, 'stones.length')) >= 3 && (await count(shoot, 'stones.length')) >= 3, 120000));
  if (o.out) await stand.screenshot(join(o.out, 'stones_stand.png'));
  const [a, b] = [await count(stand, 'stones'), await count(shoot, 'stones')];
  const same = a.filter((s) => b.some((q) => q.n === s.n && js([q.p, q.v, q.end]) === js([s.p, s.v, s.end])));
  ok('the same ones in both pages, on the same arc', same.length >= 3, `${same.length} of ${a.length} and ${b.length}`);
  ok('one that throws has them in both pages', (await read(stand, "[...briel.zombies.zs.values()].filter((z) => z.stones).length")) > 0 && (await read(shoot, "[...briel.zombies.zs.values()].filter((z) => z.stones).length")) > 0);

  // Who stands is hit: 12 to 15 health each time, a stumble, and the other page sees it end on a player.
  await until(async () => (await count(stand, 'hurt.length')) + (await count(shoot, 'hurt.length')) >= 3, 40000);
  const hurts = [...(await count(stand, 'hurt')), ...(await count(shoot, 'hurt'))], on = [await count(stand, "ends.filter((e) => e.how === 'player').length"), await count(shoot, "ends.filter((e) => e.how === 'player').length")];
  ok('who stands is hit, for 12 to 15', hurts.length >= 3 && hurts.every((h) => h >= 12 && h <= 15), js(hurts));
  ok('both pages see it end on a player', Math.min(...on) >= hurts.length - 1, js(on));
  ok('and who is hit stumbles', Math.max(await count(stand, 'stumble'), await count(shoot, 'stumble')) > 0.3);

  // Who steps aside once it flies is not hit.
  for (const p of both) await p.evaluate("Object.assign(__w, { does: 'aside', hurt: [], from: __w.stones.length }), 0", false);
  await until(async () => (await count(stand, 'stones.slice(__w.from).filter((s) => s.mine).length')) + (await count(shoot, 'stones.slice(__w.from).filter((s) => s.mine).length')) >= 5, 60000);
  await stand.sleep(3000);
  const at = [await count(stand, 'stones.slice(__w.from).filter((s) => s.mine).length'), await count(shoot, 'stones.slice(__w.from).filter((s) => s.mine).length')], still = [...(await count(stand, 'hurt')), ...(await count(shoot, 'hurt'))];
  ok('who steps aside is not hit', at[0] + at[1] >= 5 && still.length <= 1, `${at[0] + at[1]} thrown at them, ${still.length} hit`);

  // One is shot out of the air: gone in both pages, five coins for who shot it, nobody hurt by it.
  const coins = () => read(shoot, "document.getElementById('stall-chip')?.textContent ?? ''");
  const before = await coins();
  await shoot.evaluate("Object.assign(__w, { does: 'shoot', from: __w.ends.length, shots: 0 }), 0", false);
  await stand.evaluate("Object.assign(__w, { does: 'aside', from: __w.ends.length }), 0", false);
  const popped = await until(async () => (await count(shoot, "ends.slice(__w.from).some((e) => e.how === 'shot')")) && (await count(stand, "ends.slice(__w.from).some((e) => e.how === 'shot')")), 60000);
  if (o.out) await shoot.screenshot(join(o.out, 'stones_shot.png'));
  const after = await coins();
  ok('one is shot out of the air, in both pages', popped, `after ${await count(shoot, 'shots')} shots`);
  console.log(`     coins of who shot: ${before} -> ${after}`);
  await stand.sleep(2500);
  ok('and none is left hanging in either page', (await until(async () => !(await read(stand, 'briel.zombies.stones.flying')) || !(await read(shoot, 'briel.zombies.stones.flying')), 8000)));
  for (const [n, p] of [['Stand', stand], ['Shoot', shoot]]) {
    const errors = p.logs.filter((l) => /^(error|exception)/i.test(l));
    ok(`${n}: no errors in the page`, !errors.length, errors.slice(0, 3).join(' | ').slice(0, 500));
  }
  admin.send(js({ t: 'mode', kind: 'free' }));
} finally {
  for (const b of pages) b.close();
  admin.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
