// Two real pages that both typed a home's code see each other inside it (server/homeGate.mjs, net/avatars.ts). Against a
// throwaway game server (its API on --api) through a dev server whose proxy points at it (API_PORT=<port> npx vite
// --port <n>): Alice and Bob join as guests, each types the main house's code on its page (made by the admin here, never
// printed), both walk in, and each must draw the other's figure where the server has them. Pictures to --out.
// --late: Bob types the code only once Alice stands inside (he first stands at the door without it).
// --revoke: Bob never types it. Alice walks in, her page stops sending where she is (as a tab in the background does), the
// admin revokes the code: the server must put her out on its own within about a second (Game.homeGuard), and Bob must see her
// there; once her page runs again it stands where the server put her.
//
//   ADMIN_PASSWORD=... node tools/dev/homes_together_mp.mjs --url http://localhost:5613/ --api http://localhost:8613 \
//     --ports 9613,9614 --out <folder> [--late]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { findHome, homeAt } from '../../web/shared/homes.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5613/', api: 'http://localhost:8613', ports: '9613,9614', out: '', home: 'house', late: false, restart: '', revoke: false });
localOnly(o.url, '--url');
localOnly(o.api); // it makes a home's code: a throwaway server on this computer only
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
const call = async (method, path, body, cookie = '') => {
  const r = await fetch(o.api + path, { method, headers: { 'Content-Type': 'application/json', Origin: o.api, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { r, data: await r.json().catch(() => null) };
};
const login = await call('POST', '/api/login', { username: 'admin', password });
const admin = login.r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const code = (await call('POST', `/api/admin/homes/${o.home}/code`, {}, admin)).data?.code;
ok('the admin made a code', typeof code === 'string');
const h = findHome(o.home);

const pages = [];
async function page(port, name) {
  const b = await launch({ port, width: 1000, height: 562 });
  console.log(`${name}: browser PID ${b.pid}`);
  pages.push(b);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.playMode','explore');localStorage.setItem('briel.feedback','later');" });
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
  await b.evaluate("(() => { document.querySelector('#mode-start [data-play=explore]').click(); document.getElementById('choose-kbm').click(); return true; })()");
  await b.waitFor('!!window.briel', 300000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor('!!briel.combat.me', 60000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  await b.evaluate("(() => { const s = document.createElement('style'); s.textContent = '#capture-hint { display: none !important; }'; document.head.appendChild(s); return true; })()");
  return b;
}
/** A spot well inside the ground floor, the n-th such one. */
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
const where = (b) => b.evaluate('({ x: briel.player.x, z: briel.player.z, feet: briel.player.feet })');
/** Walk there in small teleports (the server takes about a runner's pace), facing `face` at the end. */
async function walkTo(b, x, z, face) {
  const from = await where(b);
  const n = Math.max(1, Math.ceil(Math.hypot(x - from.x, z - from.z) / 0.35));
  for (let k = 1; k <= n; k++) {
    const px = from.x + ((x - from.x) * k) / n, pz = from.z + ((z - from.z) * k) / n;
    await b.evaluate(`briel.teleport(${px}, ${pz}, briel.world.groundAt(${px}, ${pz}, briel.player.feet + 1, 0).y, briel.player.yaw, 0)`, false);
    await sleep(110);
  }
  if (face) await b.evaluate(`briel.teleport(${x}, ${z}, briel.player.feet, ${Math.atan2(-(face.x - x), -(face.z - z))}, -0.05)`, false);
}
/** What page `b` draws of player `who`: shown or not, where, and how far from where that player's own page has them. */
async function drawn(b, who, whoPage) {
  const me = await where(whoPage);
  const f = await b.evaluate(`(() => { const a = briel.avatars.avatars.get(${JSON.stringify(who)}); if (!a) return null; const p = a.root.position; return { visible: a.root.visible, away: !!a.away, x: p.x, y: p.y, z: p.z }; })()`);
  return { ...f, off: f ? Math.hypot(f.x - me.x, f.z - me.z) : null };
}

process.on('exit', (c) => c && console.log('FAILED (stopped)'));
try {
  const tag = Array.from({ length: 3 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
  const A = await page(ports[0], `Alice${tag}`);
  const B = await page(ports[1], `Bob${tag}`);
  const nameA = await A.evaluate('briel.combat.me');
  const nameB = await B.evaluate('briel.combat.me');
  const door = [-0.46, 20.5];
  const sA = insideSpot(0);
  const sB = insideSpot(2);
  ok('Alice: the code opens it on her page', (await A.evaluate(`briel.homeLocks.unlock(${JSON.stringify(o.home)}, ${JSON.stringify(code)})`)) === '');
  if (!o.late && !o.revoke) ok('Bob: the code opens it on his page', (await B.evaluate(`briel.homeLocks.unlock(${JSON.stringify(o.home)}, ${JSON.stringify(code)})`)) === '');
  await Promise.all([walkTo(A, door[0] + 1, door[1]), walkTo(B, door[0] - 1, door[1])]);
  await sleep(1500);
  await walkTo(A, sA.x, sA.z, { x: sB.x, z: sB.z });
  if (o.revoke) {
    await sleep(1500);
    const hidden = await drawn(B, nameA, A);
    ok('Bob without the code does not see Alice inside', !hidden || !hidden.visible || hidden.away, JSON.stringify(hidden));
    // Her page sends no more positions (a tab in the background, a changed page): only the server can put her out.
    await A.evaluate("(() => { const send = WebSocket.prototype.send; window.__mute = true; WebSocket.prototype.send = function (d) { if (window.__mute && typeof d === 'string' && d.includes('\"t\":\"state\"')) return; return send.call(this, d); }; return true; })()");
    await sleep(500);
    const t0 = Date.now();
    await call('DELETE', `/api/admin/homes/${o.home}/code`, undefined, admin);
    let seen = null;
    while (Date.now() - t0 < 4000) {
      seen = await B.evaluate(`(() => { const a = briel.avatars.avatars.get(${JSON.stringify(nameA)}); if (!a || !a.root.visible || a.away) return null; const p = a.root.position; return { x: p.x, y: p.y, z: p.z }; })()`);
      if (seen && homeAt(seen.x, seen.z, seen.y + 0.05) !== h.id) break;
      await sleep(100);
    }
    const took = Date.now() - t0;
    ok('Bob sees Alice put out while her page sends nothing', !!seen && homeAt(seen.x, seen.z, seen.y + 0.05) !== h.id, `${JSON.stringify(seen)} after ${took} ms`);
    console.log(`note revoked to seen outside: ${took} ms (the server's check runs once a second, plus the tick and Bob's own delay)`);
    await A.evaluate('window.__mute = false');
    await sleep(2500);
    const p = await where(A);
    ok("Alice's page stands outside once it runs again", homeAt(p.x, p.z, p.feet + 0.05) !== h.id, `${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    ok("Alice's page has the home shut", (await A.evaluate(`briel.homeLocks.isOpen(${JSON.stringify(o.home)})`)) === false);
    const ba = await drawn(B, nameA, A);
    ok('Bob draws Alice where her page has her', !!ba && ba.visible && !ba.away && ba.off < 1.5, JSON.stringify(ba));
    if (o.out) await B.screenshot(join(o.out, 'bob-sees-revoked.png'));
    const errors = pages.flatMap((b) => b.logs.filter((l) => /^(error|exception)/i.test(l) && !/Failed to load resource/.test(l)));
    ok('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
    process.exitCode = failed ? 1 : 0;
  }
  if (!o.revoke) {
  if (o.late) {
    await sleep(1500);
    const before = await drawn(B, nameA, A);
    console.log(`note Bob without the code at the door draws Alice: ${JSON.stringify(before)}`);
    ok('Bob: the code opens it on his page (Alice inside already)', (await B.evaluate(`briel.homeLocks.unlock(${JSON.stringify(o.home)}, ${JSON.stringify(code)})`)) === '');
    await sleep(1000);
  }
  await walkTo(B, sB.x, sB.z, { x: sA.x, z: sA.z });
  await walkTo(A, sA.x, sA.z, { x: sB.x, z: sB.z }); // face Bob where he stands now
  await sleep(2500);
  for (const [b, n] of [[A, nameA], [B, nameB]]) {
    const p = await where(b);
    console.log(`note ${n} stands at ${p.x.toFixed(2)}, ${p.z.toFixed(2)} (feet ${p.feet.toFixed(2)}), inside: ${homeAt(p.x, p.z, p.feet + 0.05) === h.id}`);
  }
  const ab = await drawn(A, nameB, B);
  const ba = await drawn(B, nameA, A);
  ok('Alice draws Bob inside, where he is', !!ab && ab.visible && !ab.away && ab.off < 1, JSON.stringify(ab));
  ok('Bob draws Alice inside, where she is', !!ba && ba.visible && !ba.away && ba.off < 1, JSON.stringify(ba));
  if (o.out) {
    await A.screenshot(join(o.out, `alice-sees${o.late ? '-late' : ''}.png`));
    await B.screenshot(join(o.out, `bob-sees${o.late ? '-late' : ''}.png`));
  }
  if (o.restart) {
    // A restart of the server while both stand inside (a deploy): whoever runs the server restarts it on this file.
    const { writeFileSync, existsSync } = await import('node:fs');
    writeFileSync(o.restart, 'restart');
    while (existsSync(o.restart)) await sleep(200);
    await sleep(8000); // the pages reconnect
    for (const [b, n] of [[A, nameA], [B, nameB]]) {
      const p = await where(b);
      console.log(`note after the restart ${n}'s page: at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}, inside: ${homeAt(p.x, p.z, p.feet + 0.05) === h.id}, open on the page: ${await b.evaluate(`briel.homeLocks.isOpen(${JSON.stringify(o.home)})`)}`);
    }
    const ab2 = await drawn(A, nameB, B);
    const ba2 = await drawn(B, nameA, A);
    ok('after the restart: Alice draws Bob where he is', !!ab2 && ab2.visible && !ab2.away && ab2.off < 1, JSON.stringify(ab2));
    ok('after the restart: Bob draws Alice where she is', !!ba2 && ba2.visible && !ba2.away && ba2.off < 1, JSON.stringify(ba2));
    if (o.out) {
      await A.screenshot(join(o.out, 'alice-after-restart.png'));
      await B.screenshot(join(o.out, 'bob-after-restart.png'));
    }
  }
  const errors = pages.flatMap((b) => b.logs.filter((l) => /^(error|exception)/i.test(l) && !/Failed to load resource/.test(l)));
  ok('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  } // not --revoke
} finally {
  for (const b of pages) b.close();
  await call('DELETE', `/api/admin/homes/${o.home}/code`, undefined, admin);
  console.log(failed ? `${failed} FAILED` : 'all ok');
}
