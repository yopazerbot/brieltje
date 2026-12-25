// The village church together (world/churchRooms.ts, world/churchLife.ts, server/churchLife.mjs): real pages on a throwaway
// game server (a build of this branch on --api) through a dev server whose proxy points at it (API_PORT=<server port> npx
// vite --port <n>). Ringer walks in from the square, pulls the rope in the porch, lights candles in the transept and climbs
// the tower's stairs to the roof walk, at a real pace on real keys; Watcher stays on the square and must hear and see all of
// it, and be refused what it asks for from there; a third page that joins afterwards must find the candles burning.
//
//   ADMIN_PASSWORD=... node tools/dev/church_mp.mjs --url http://localhost:5522/ --api http://localhost:8521 \
//     --ports 15241,15242,15243 [--quality medium] [--out <folder>]
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeChurch } from '../../web/shared/church.mjs';
import { CHURCH_LIFE } from '../../web/shared/churchLife.mjs';
import { makeTerrain } from '../../web/shared/terrain.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5522/', api: 'http://localhost:8521', ports: '15241,15242,15243', quality: 'medium', out: '' });
localOnly(o.url, '--url');
localOnly(o.api); // it logs in as the admin and changes the rules: a throwaway server on this computer only
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error('ADMIN_PASSWORD is not set');
const ports = o.ports.split(',').map(Number);
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const read = (p) => JSON.parse(readFileSync(new URL(`../../web/${p}`, import.meta.url)));
const data = read('shared/church.json');
const church = makeChurch(data, read('src/data/house_shell.json').ground + makeTerrain(read('shared/terrain.json')).height(...data.origin));

// The admin: nobody dropped by parachute at the start.
const login = await fetch(`${o.api}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api }, body: JSON.stringify({ username: 'admin', password }) });
ok('admin login', login.ok);
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const { default: WebSocket } = await import('../../web/node_modules/ws/wrapper.mjs');
const admin = new WebSocket(`ws://${new URL(o.api).host}/ws?v=2`, { headers: { Cookie: cookie, Origin: o.api } });
admin.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.t === 'ping') admin.send(JSON.stringify({ t: 'pong', n: m.n }));
});
await new Promise((res, rej) => (admin.on('open', res), admin.on('error', rej)));
admin.send(JSON.stringify({ t: 'rules', parachute: false }));

const pages = [];
async function page(port, name) {
  const b = await launch({ port, width: 1000, height: 562 });
  console.log(`${name}: browser PID ${b.pid}`);
  pages.push(b);
  const own = "const send = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { window.__ws = this; return send.call(this, d); };";
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `${own}localStorage.setItem('briel.graphics','${o.quality}');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','church');` });
  const url = new URL(o.url);
  url.searchParams.set('nobake', '');
  url.searchParams.set('day', '2026-12-24');
  await b.send('Page.navigate', { url: url.href });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  const step = (n) => b.waitFor(`Number(document.getElementById('start-panel').dataset.step) === ${n}`, 30000);
  await b.evaluate(`(() => { const n = document.getElementById('nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('guest-go').click(); return true; })()`);
  await step(2);
  await b.evaluate("(() => { const a = document.getElementById('mp-age'); a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#mp-choice [data-mp=multi]').click(); return true; })()");
  await step(3);
  await b.evaluate("(() => { document.querySelector('#mode-start [data-play=explore]').click(); document.getElementById('choose-kbm').click(); return true; })()");
  await b.waitFor('!!window.briel', 300000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor('!!briel.combat.me', 60000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  await b.evaluate(`window.__walk = async (list, near = 0.3) => {
    // On the ground at a player's own pace, a twentieth of a second at a time: the server follows every step.
    for (const [x, z] of list) {
      for (let n = 0, stuck = 0; ; n++) {
        const p = briel.player, d = Math.hypot(x - p.x, z - p.z);
        if (d < near) break;
        const was = [p.x, p.z], dt = Math.min(0.05, d / 4);
        briel.teleport(p.x, p.z, p.feet, Math.atan2(-(x - p.x), -(z - p.z)), 0);
        briel.walk(dt, 0, 1);
        await new Promise((r) => setTimeout(r, dt * 1000));
        stuck = Math.hypot(p.x - was[0], p.z - was[1]) < 0.01 ? stuck + 1 : 0;
        // Someone in the way: a step aside, to the one side and then to the other.
        if (stuck && stuck % 10 === 0) for (let k = 0, aside = Math.atan2(-(x - p.x), -(z - p.z)) + (stuck % 20 ? 1.4 : -1.4); k < 12; k++) {
          briel.teleport(p.x, p.z, p.feet, aside, 0);
          briel.walk(0.05, 0, 1);
          await new Promise((r) => setTimeout(r, 50));
        }
        if (stuck > 40 || n > 1200) return { ok: false, to: [x, z], at: [p.x, p.z, p.feet] };
      }
    }
    return { ok: true, feet: briel.player.feet };
  }`, false);
  return b;
}
const js = JSON.stringify;
const spot = (list) => list.map((q) => (Array.isArray(q) ? church.point(q) : q)).map((p) => [p.x, p.z]);
const walk = (b, list, near) => b.evaluate(`__walk(${js(spot(list))}, ${near ?? 0.3})`, true);
const look = (b, p, pitch) => b.evaluate(`(() => { const q = briel.player; briel.teleport(q.x, q.z, q.feet, Math.atan2(-(${p.x} - q.x), -(${p.z} - q.z)), ${pitch}); })()`, false);
const use = async (b) => {
  for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, code: 'KeyE', key: 'e', windowsVirtualKeyCode: 69 });
};
const prompt = (b) => b.evaluate("[...document.querySelectorAll('#prompt, .prompt')].map((e) => e.textContent).join(' ')", false);
const rung = (b) => b.evaluate('briel.churchLife.rung[1]?.from ?? 0', false);
const burning = async (b) => JSON.parse(await b.evaluate('JSON.stringify([...briel.churchLife.burning.keys()].sort((a, c) => a - c))', false));

process.on('exit', (code) => code && console.log('FAILED (stopped)'));
try {
  const tag = Array.from({ length: 4 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
  const names = [`Ring${tag}`, `Watch${tag}`, `Late${tag}`];
  const ringer = await page(ports[0], names[0]);
  const watcher = await page(ports[1], names[1]);
  for (const b of [ringer, watcher]) {
    await b.evaluate("briel.travel('church')", false); // the server's own trip: it knows where we stand
    await b.sleep(4500);
  }
  await ringer.waitFor('!!briel.church()?.drawn', 60000);
  const { stand, rope, stairs, roof, nave } = church.anchors;
  // From the portal on the square's south side behind the sleigh that stands there in these days (world/santa.ts), round the
  // tower and in by the front door to the rope.
  let w = await walk(ringer, [[-5.9, -23], [-14.5, -10], [-20.5, -5], [-22, -0.2], [-20, 0], [-16.6, 0.1]]);
  ok('in from the square to the porch', w.ok, js(w));
  await look(ringer, rope, -0.1);
  await ringer.sleep(800);
  ok('the rope is offered', (await ringer.evaluate('briel.churchLife.look !== null', false)) && (await prompt(ringer)).includes('Ring the bell'), js(await prompt(ringer)));
  const before = [await rung(ringer), await rung(watcher)];
  await use(ringer);
  await ringer.sleep(900);
  if (o.out) await ringer.screenshot(join(o.out, 'rope.png'));
  const after = [await rung(ringer), await rung(watcher)];
  ok('one pull rings it for both', after[0] > before[0] && after[1] > before[1], js({ before, after }));
  await use(ringer);
  await ringer.evaluate("__ws.send(JSON.stringify({ t: 'rope' }))", false);
  await ringer.sleep(900);
  ok('it rests after a pull, whatever a page asks', (await rung(watcher)) === after[1] && !(await prompt(ringer)).includes('Ring the bell'));
  // On to the stand.
  w = await walk(ringer, [[-12.6, 0], nave, [-3, 0], [3.4, 0.4], [4.3, 5.4]], 0.45);
  ok('through the nave to the stand', w.ok, js(w));
  await look(ringer, stand, -0.4);
  await ringer.sleep(800);
  ok('a candle is offered', (await prompt(ringer)).includes('Light a candle'), js(await prompt(ringer)));
  for (let k = 0; k < 3; k++) {
    await use(ringer);
    await ringer.sleep(CHURCH_LIFE.candleMs + 350);
  }
  let lit = [await burning(ringer), await burning(watcher)];
  ok('three candles burn for both', lit[0].length === 3 && js(lit[0]) === js(lit[1]), js(lit));
  if (o.out) await ringer.screenshot(join(o.out, 'candles.png'));
  await ringer.evaluate("for (let i = 0; i < 21; i++) __ws.send(JSON.stringify({ t: 'candle', i }))", false);
  await ringer.sleep(900);
  lit = [await burning(ringer), await burning(watcher)];
  ok('twenty-one asked for at once light one at most', lit[1].length <= 4 && js(lit[0]) === js(lit[1]), js(lit[1]));
  // Watcher, still on the square, asks for both: too far.
  await watcher.sleep(Math.max(0, CHURCH_LIFE.ropeMs - 9000));
  const now = [await rung(ringer), (await burning(ringer)).length];
  await watcher.evaluate("__ws.send(JSON.stringify({ t: 'rope' })); __ws.send(JSON.stringify({ t: 'candle', i: 20 }))", false);
  await watcher.sleep(1200);
  ok('neither from the square', (await rung(ringer)) === now[0] && (await burning(ringer)).length === now[1] && (await rung(watcher)) === after[1]);
  // One who joins now finds them burning.
  const late = await page(ports[2], names[2]);
  ok('one who joins later finds them burning', js(await burning(late)) === js(await burning(ringer)), js(await burning(late)));
  late.close();
  // Back and up the tower, at a sprint's pace, and the server follows: where Watcher sees Ringer.
  w = await walk(ringer, [[3.4, 0.4], [-3, 0], nave, [-12.8, -1.55]]);
  ok('back to the tower door', w.ok, js(w));
  w = await walk(ringer, [[-14.1, -1.5], ...stairs], 0.24);
  ok('up the stairs', w.ok, js(w));
  w = await walk(ringer, [[-16.9, 1.5], [-14.45, 1.5], [-14.4, 0], [-12.6, 0], roof], 0.35);
  await ringer.sleep(1500);
  const seen = JSON.parse(await watcher.evaluate(`JSON.stringify(briel.avatars.avatars.get(${js(names[0].toLowerCase())})?.root.position.toArray() ?? null)`, false));
  const own = JSON.parse(await ringer.evaluate('JSON.stringify({ x: briel.player.x, y: briel.player.feet, z: briel.player.z })', false));
  ok('on the roof walk', w.ok && Math.abs(own.y - roof.y) < 0.3, js({ w, own }));
  ok('and the server followed: Watcher sees Ringer there', !!seen && Math.hypot(seen[0] - own.x, seen[2] - own.z) < 1.5 && Math.abs(seen[1] - own.y) < 1, js(seen));
  if (o.out) {
    await ringer.screenshot(join(o.out, 'roof.png'));
    await watcher.screenshot(join(o.out, 'watcher.png'));
  }
  for (const [n, b] of [[names[0], ringer], [names[1], watcher]]) {
    const errors = b.logs.filter((l) => /^(error|exception)/i.test(l));
    ok(`${n}: no errors in the page`, !errors.length, errors.slice(0, 3).join(' | ').slice(0, 500));
  }
} finally {
  for (const b of pages) b.close();
  admin.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
