// The Christmas baubles together (world/baubleBreak.ts, server/baubles.mjs): two real pages on a throwaway game server
// (a build of this branch on --api) through a dev server whose proxy points at it (API_PORT=<server port> npx vite
// --port <n>). Shooter stands by the tree on the church square, aims at the nearest bauble and fires; Watcher, a few
// metres off, must see it gone (the server's word), and a third page that joins afterwards must too (its welcome).
// Pictures of the tree before and after from Watcher (--out). No page errors.
//
//   ADMIN_PASSWORD=... node tools/dev/bauble_mp.mjs --url http://localhost:5417/ --api http://localhost:8417 \
//     --ports 9417,9418,9419 [--out <folder>] [--paint 1]
//
// --paint 1: the same with the pages playing paintball: paint pellets break them too.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options, ownEyes } from './cdp.mjs';

const o = options({ url: 'http://localhost:5417/', api: 'http://localhost:8417', ports: '9417,9418,9419', out: '', paint: '' });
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
const TREE = { x: 529, z: -765.5 };

// The admin: nobody dropped by parachute at the start (a drop is calm: no shooting from the air).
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
admin.send(JSON.stringify({ t: 'rules', parachute: false }));

const pages = [];
async function page(port, name, mobile = false) {
  const b = await launch({ port, width: 1000, height: 562 });
  console.log(`${name}: browser PID ${b.pid}`);
  pages.push(b);
  await ownEyes(b);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics','high');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.playMode','explore');localStorage.setItem('briel.feedback','later');" });
  const url = new URL(o.url);
  url.searchParams.set('nobake', '');
  await b.send('Page.navigate', { url: url.href });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  const step = (n) => b.waitFor(`Number(document.getElementById('start-panel').dataset.step) === ${n}`, 30000);
  await b.evaluate(`(() => { const n = document.getElementById('nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('guest-go').click(); return true; })()`);
  await step(2);
  await b.evaluate("(() => { const a = document.getElementById('mp-age'); a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#mp-choice [data-mp=multi]').click(); return true; })()");
  await step(3);
  await b.evaluate(`(() => { document.querySelector('#mode-start [data-play=${o.paint ? 'paintball' : 'explore'}]').click(); document.getElementById('choose-kbm').click(); return true; })()`);
  await b.waitFor('!!window.briel', 300000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor('!!briel.combat.me', 60000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  return b;
}

/**
 * To a spot `dx`, `dz` from the tree, on the ground; then wait until the tree is up. Only on this page: the server
 * keeps where it last saw us (a teleport is no move it takes). `travel`: to the church by the game's own trip
 * instead, which the server makes, so it knows we stand near the tree.
 */
async function toTree(b, dx, dz, travel = false) {
  if (travel) {
    await b.evaluate("briel.travel('church')", false);
    await b.sleep(4000);
  } else await b.evaluate(`briel.player.flying = false; briel.teleport(${TREE.x + dx}, ${TREE.z + dz}, 40, 0, 0); briel.walk(4, 0, 0)`, false);
  await b.waitFor('!!briel.christmas.baubleTree()', 120000);
}

/** Look at the tree's middle from where we stand. */
const lookAtTree = (b) => b.evaluate(`(() => {
  const p = briel.player;
  const t = briel.christmas.baubleTree().tree;
  const dx = t.position.x - p.x, dz = t.position.z - p.z;
  briel.teleport(p.x, p.z, p.feet, Math.atan2(-dx, -dz), 0.12);
  return true;
})()`, false);

process.on('exit', (code) => code && console.log('FAILED (stopped)'));
try {
  const tag = Array.from({ length: 4 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
  const shooter = await page(ports[0], `Shoot${tag}`);
  const watcher = await page(ports[1], `Watch${tag}`);
  await toTree(shooter, 0, 0, true);
  console.log('     shooter at', await shooter.evaluate(`JSON.stringify({ d: +Math.hypot(briel.player.x - ${TREE.x}, briel.player.z - ${TREE.z}).toFixed(1) })`));
  await toTree(watcher, 0, 9);
  await lookAtTree(watcher);
  await watcher.sleep(1500);
  if (o.out) await watcher.screenshot(join(o.out, 'before.png'));
  // The shooter's own view: the gun drawn and aimed at the bauble it will shoot (pictures in its middle).
  if (o.out) {
    await shooter.evaluate('briel.weapon.setEnabled(true)', false);
    await shooter.sleep(1500);
  }
  // Aim at the nearest bauble on our side (the needles take no rays; the trunk might) and fire once at a time.
  const aimAndFire = () => shooter.evaluate(`(async () => {
    const cam = briel.three.composer.passes.map((q) => q.camera).find(Boolean);
    const p = briel.player;
    briel.weapon.setEnabled(true);
    await new Promise((r) => setTimeout(r, 1500)); // the gun drawn, and the server told (its state says armed) before the shot
    const tree = briel.christmas.baubleTree();
    tree.tree.updateWorldMatrix(true, false);
    const eye = () => { cam.updateMatrixWorld(true); const e = cam.matrixWorld.elements; return [e[12], e[13], e[14]]; };
    const dirOf = (yaw, pitch) => { briel.teleport(p.x, p.z, p.feet, yaw, pitch); cam.updateMatrixWorld(true); const e = cam.matrixWorld.elements; return [-e[8], -e[9], -e[10]]; };
    const spots = tree.baubles.at.map((b, i) => { const e = tree.tree.matrixWorld.elements; const v = { x: e[0] * b.x + e[4] * b.y + e[8] * b.z + e[12], y: e[1] * b.x + e[5] * b.y + e[9] * b.z + e[13], z: e[2] * b.x + e[6] * b.y + e[10] * b.z + e[14] }; return { i, v }; });
    const e0 = eye();
    spots.sort((a, b) => Math.hypot(a.v.x - e0[0], a.v.y - e0[1], a.v.z - e0[2]) - Math.hypot(b.v.x - e0[0], b.v.y - e0[1], b.v.z - e0[2]));
    const target = spots.find((s) => !briel.baubles.list().includes(s.i));
    for (let n = 0; n < 6; n++) {
      const at = eye();
      const to = [target.v.x - at[0], target.v.y - at[1], target.v.z - at[2]];
      const L = Math.hypot(...to);
      const want = to.map((c) => c / L);
      let best = null;
      for (const yaw of [Math.atan2(-want[0], -want[2]), Math.atan2(want[0], want[2])]) for (const pitch of [Math.asin(want[1]), -Math.asin(want[1])]) {
        const d = dirOf(yaw, pitch);
        const dot = d[0] * want[0] + d[1] * want[1] + d[2] * want[2];
        if (!best || dot > best.dot) best = { yaw, pitch, dot };
      }
      dirOf(best.yaw, best.pitch);
      if (window.__aimOnly) return JSON.stringify({ aimed: target.i });
      briel.fire();
      await new Promise((r) => setTimeout(r, 150));
      if (briel.baubles.list().includes(target.i)) return JSON.stringify({ i: target.i, shots: n + 1, dist: +L.toFixed(1), aim: +best.dot.toFixed(5) });
    }
    return JSON.stringify({ missed: target.i, armed: briel.weapon.enabled });
  })()`);
  if (o.out) {
    await shooter.evaluate('window.__aimOnly = true', false);
    await aimAndFire();
    await shooter.sleep(600);
    await shooter.screenshot(join(o.out, 'shooter-before.png'));
    await shooter.evaluate('window.__aimOnly = false', false);
  }
  const shot = await aimAndFire();
  if (o.out) await shooter.screenshot(join(o.out, 'shooter-shards.png'));
  console.log('     shooter:', shot);
  const { i } = JSON.parse(shot);
  ok('the shooter broke a bauble', Number.isInteger(i));
  if (o.paint) ok('the shooter plays paintball', await shooter.evaluate('!!briel.paintball.on', false));
  let seen = false;
  for (let t = 0; t < 5000 && !seen; t += 250) {
    seen = await watcher.evaluate(`briel.baubles.list().includes(${i})`, false);
    if (!seen) await watcher.sleep(250);
  }
  ok('the watcher sees it gone', seen);
  await watcher.sleep(300);
  if (o.out) await watcher.screenshot(join(o.out, 'after.png'));
  const hidden = await watcher.evaluate(`(() => { const b = briel.christmas.baubleTree().baubles; const [mesh, k] = ${i} < b.glossyN ? [b.glass, ${i}] : [b.dull, ${i} - b.glossyN]; const a = mesh.instanceMatrix.array; return a[k * 16] === 0 && a[k * 16 + 5] === 0; })()`, false);
  ok('its instance is scaled to nothing on the watcher', hidden);
  if (o.out) await shooter.screenshot(join(o.out, 'shooter-after.png'));
  const late = await page(ports[2], `Late${tag}`);
  await toTree(late, -6, 0);
  ok('a page that joins later has it broken', await late.evaluate(`briel.baubles.list().includes(${i})`, false));
  // A break the server turns down (the watcher holds no gun) hangs there again on that page within about 1.5 s.
  const j = i === 0 ? 1 : 0;
  await watcher.evaluate(`briel.weapon.setEnabled(false); briel.baubles.hit(${j})`, false);
  const gone = await watcher.evaluate(`briel.baubles.list().includes(${j})`, false);
  await watcher.sleep(2500);
  ok('a break the server turned down is mended on its page', gone && !(await watcher.evaluate(`briel.baubles.list().includes(${j})`, false)));
  for (const b of pages) {
    const errors = b.logs.filter((l) => /error/i.test(l) && !/favicon|ERR_|net::/i.test(l));
    ok(`no page errors (${pages.indexOf(b)})`, errors.length === 0, errors.slice(0, 3).join(' | '));
  }
} finally {
  admin.close();
  for (const b of pages) b.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
