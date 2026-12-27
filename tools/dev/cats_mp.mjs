// A home's cat hit, together (world/cats.ts): one player hits it, the server allows it (server/game.mjs catInReach) and
// both see it leap up and run off along its own loop, out of sight before three seconds are over and back after the
// fifteen of shared/cats.json. Two real pages on a throwaway game server (its API on --api) through a dev server whose
// proxy points at it: the one who hits plays on High (its cats in fur), the one who watches on Low (smooth).
//
//   ADMIN_PASSWORD=... node tools/dev/cats_mp.mjs --url http://localhost:5681/ --api http://localhost:8681 \
//     --ports 9685,9686 [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5681/', api: 'http://localhost:8681', ports: '9685,9686', out: '' });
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The admin: nobody dropped by parachute at the start.
const login = await fetch(`${o.api}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api }, body: JSON.stringify({ username: 'admin', password }) });
ok('admin login', login.ok);
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const { default: WebSocket } = await import('../../web/node_modules/ws/wrapper.mjs');
const host = new URL(o.api).host;
const admin = new WebSocket(`ws://${host}/ws?v=2`, { headers: { Cookie: cookie, Origin: o.api } });
admin.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.t === 'ping') admin.send(JSON.stringify({ t: 'pong', n: m.n }));
});
await new Promise((res, rej) => (admin.on('open', res), admin.on('error', rej)));
admin.send(JSON.stringify({ t: 'rules', parachute: false, travel: true }));

const pages = [];
async function page(port, name, quality) {
  const b = await launch({ port, width: 1000, height: 562 });
  console.log(`${name}: browser PID ${b.pid}`);
  pages.push(b);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','${quality}');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.playMode','paintball');localStorage.setItem('briel.feedback','later');` });
  const url = new URL(o.url);
  url.searchParams.set('nobake', ''); // no light bake while the pages load
  await b.send('Page.navigate', { url: url.href });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  // The start's three steps (as tools/dev/menuLogoutCheck.mjs): a guest's name, together, explore.
  const step = (n) => b.waitFor(`Number(document.getElementById('start-panel').dataset.step) === ${n}`, 30000);
  await b.evaluate(`(() => { const n = document.getElementById('nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('guest-go').click(); return true; })()`);
  await step(2);
  await b.evaluate("(() => { const a = document.getElementById('mp-age'); a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#mp-choice [data-mp=multi]').click(); return true; })()");
  await step(3);
  await b.evaluate("(() => { document.querySelector('#mode-start [data-play=paintball]').click(); document.getElementById('choose-kbm').click(); return true; })()");
  await b.waitFor('!!window.briel', 300000).catch((e) => {
    console.log(`     ${name}'s last lines:\n       ${b.logs.slice(-8).join('\n       ')}`);
    throw e;
  });
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor('briel.cats.group.children.length === 4 && !!briel.combat.me', 60000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  return b;
}

process.on('exit', (code) => code && console.log('FAILED (stopped)'));
try {
  const tag = Array.from({ length: 4 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
  const a = await page(ports[0], `Hitter${tag}`, 'high');
  const b = await page(ports[1], `Watcher${tag}`, 'low');
  const state = (p, i = 0) => p.evaluate(`(() => { const c = briel.cats.cats[${i}], g = c.group.position; return { at: [g.x, g.y, g.z], clip: c.current, seen: c.group.visible, shown: c.look.uShown.value, fur: !!c.fur?.visible, down: briel.cats.now < c.deadUntil }; })()`);
  const near = (p, dx, dz) => p.evaluate(`(() => { const c = briel.cats.cats[0].group.position, x = c.x + ${dx}, z = c.z + ${dz}; briel.teleport(x, z, briel.world.groundAt(x, z, c.y + 1.2, 0).y + 0.02, Math.atan2(${dx}, ${dz}), -0.35); return true; })()`);
  for (const p of [a, b]) if (await p.evaluate('briel.footCam.third')) await p.evaluate('briel.footCam.press(false)');
  await near(a, 2.4, 1.2);
  await near(b, -1.5, 3);
  await sleep(6000);
  const [sa, sb] = [await state(a), await state(b)];
  ok('both see the cat in the same place', Math.hypot(sa.at[0] - sb.at[0], sa.at[2] - sb.at[2]) < 0.8, `${sa.at.map((v) => v.toFixed(2))} and ${sb.at.map((v) => v.toFixed(2))}, ${sa.clip} and ${sb.clip}`);
  ok('in fur on High, smooth on Low', sa.fur && !sb.fur);
  const asked = await b.evaluate("performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /cat_coat|[/]fur[.-]/.test(n))");
  ok('Low never asked for the fur', !asked.length, asked.join(' '));
  await near(a, 1.8, 0.8);
  await sleep(1200);
  await a.evaluate('briel.weapon.onCatHit(0, briel.cats.cats[0].group.position.clone().setY(briel.cats.cats[0].group.position.y + 0.2))');
  // Both pages watched at once: the other one is told by the server and draws at its own pace, and three seconds later the
  // cat is gone from both. Looked at one after the other on a busy computer, the second had seen it run already.
  const runs = async (p) => {
    let s = await state(p);
    for (const until = Date.now() + 4000; Date.now() < until && !(s.clip === 'Run' && s.seen && s.down); ) await sleep(50), (s = await state(p));
    return s;
  };
  const [ra, rb] = await Promise.all([runs(a), runs(b)]);
  ok('hit, it runs for the one who hit it', ra.clip === 'Run' && ra.seen && ra.down, JSON.stringify(ra.at.map((v) => +v.toFixed(2))));
  ok('and for the one who watches', rb.clip === 'Run' && rb.seen && rb.down, JSON.stringify(rb.at.map((v) => +v.toFixed(2))));
  if (o.out) for (const [n, p] of [['hitter', a], ['watcher', b]]) await p.screenshot?.(join(o.out, `cats_mp_${n}.png`));
  await sleep(3300);
  const [ga, gb] = [await state(a), await state(b)];
  ok('gone from sight for both', !ga.seen && !gb.seen);
  await sleep(13500);
  const [ba, bb] = [await state(a), await state(b)];
  ok('back for both', ba.seen && bb.seen && !ba.down && !bb.down && ba.shown === 1 && bb.shown === 1);
  ok('in the same place again', Math.hypot(ba.at[0] - bb.at[0], ba.at[2] - bb.at[2]) < 0.8, `${ba.at.map((v) => v.toFixed(2))} and ${bb.at.map((v) => v.toFixed(2))}, ${ba.clip} and ${bb.clip}`);
  for (const p of pages) {
    const errors = p.logs.filter((l) => /^(error|exception)/i.test(l));
    ok('no page errors', !errors.length, errors.slice(0, 2).join(' | ').slice(0, 300));
  }
} finally {
  for (const p of pages) p.close();
  admin.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
