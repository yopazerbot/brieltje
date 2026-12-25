// The Zombies game's waves with a character of their own, together, in two pages, through a dev server whose proxy points
// at a throwaway game server (API_PORT=<server port> npx vite --port <n>): the admin (a socket of this script, not
// playing) starts Zombies at the church and picks the fog wave (9). The check proves that both pages (Alice on a PC, Bob
// on a phone on Low) get the fog's name and its haze, and that once one of them, both standing still, goes down, the
// other gets a marker with their name where they lie; then the admin picks the rush (7): the fog lifts, both are up
// again, and only runners come. It takes pictures.
//
//   ADMIN_PASSWORD=... node tools/dev/zombie_waves_mp.mjs --url http://localhost:5437/ --api http://localhost:8437
//        --ports 9862,9863 [--preset high] [--out <folder>] [--secs 60]
//
// --secs: how long the first one may take to go down. The password comes from the environment and is never printed. A fresh server
// on an empty web/.data, on your own port.
import { join } from 'node:path';
import WebSocket from '../../web/node_modules/ws/wrapper.mjs';
import { readPlayer } from '../../web/shared/wire.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5437/', api: 'http://localhost:8437', ports: '9862,9863', preset: 'high', out: '', secs: '60' });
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
const sort = (b) => b.evaluate('briel.zombies.states().map((z) => z.kind).join("")');
const fog = (b) => b.evaluate('briel.three.scene.fog.density');
const toast = (b) => b.evaluate("document.getElementById('toast')?.textContent ?? ''");
const downAt = (b) => b.evaluate("[...document.querySelectorAll('.tactical-markers span.down')].map((e) => e.textContent).join('|')");
/** The fog of both pages once it `fits`, or as it is after `secs`: a page on a busy PC draws a few pictures a second, and the haze moves with those. */
const fogs = async (fits, secs = 40) => {
  let now = [];
  for (let i = 0; i < secs * 2; i++) {
    now = [await fog(alice), await fog(bob)];
    if (now.every(fits)) break;
    await sleep(500);
  }
  return { alice: now[0], bob: now[1] };
};
/** Whether the Zombies game still runs, as Alice's page has it. */
const playing = () => alice.evaluate('!!briel.games.view?.zombies');
try {
  admin({ t: 'mode', kind: 'zombies', place: 'church' });
  await sleep(4000);
  // Alice in the lane well away from Bob, who stands where the game put him.
  const at = await bob.evaluate('({ x: briel.player.x, z: briel.player.z })');
  // (the furthest place on the street within 24 m that Bob can be seen from).
  const spot = await alice.evaluate(`(() => {
    const at = { x: ${at.x}, y: briel.world.groundAt(${at.x}, ${at.z}, briel.player.feet + 1, 0).y, z: ${at.z} };
    for (let d = 24; d > 8; d -= 2) for (let k = 0; k < 32; k++) {
      const x = at.x + Math.cos(k * Math.PI / 16) * d, z = at.z + Math.sin(k * Math.PI / 16) * d;
      const y = briel.world.groundAt(x, z, at.y + 0.6, 0).y;
      if (Math.abs(y - at.y) > 0.5 || briel.world.blocked({ x: at.x, y: at.y + 1.2, z: at.z }, { x, y: y + 1.2, z })) continue;
      briel.teleport(x, z, y, Math.atan2(-(at.x - x), -(at.z - z)), 0);
      return [x, z, d];
    }
    return null;
  })()`);
  console.log('Alice stands', JSON.stringify(spot));
  await sleep(9000);
  admin({ t: 'zwave', wave: 9 });
  await sleep(1200);
  for (const who of ['alice', 'bob']) ok(`${who}: the fog wave's name`, /Fog closes in/.test(await toast(pages[who])), await toast(pages[who]));
  const thick = await fogs((f) => f > 0.05);
  for (const who of ['alice', 'bob']) ok(`${who}: the haze has closed in`, thick[who] > 0.05, String(thick[who]));
  await shot(alice, 'fog_alice.png');
  await shot(bob, 'fog_bob.png');
  let down = '';
  let who = 'alice';
  for (let i = 0; i < Number(o.secs) * 2 && !down; i++) {
    await sleep(500);
    if (!(await playing())) {
      // Both went down between two looks (a busy PC): the game is lost and over. Once more.
      console.log('both down at once: the game starts again');
      admin({ t: 'mode', kind: 'zombies', place: 'church' });
      await sleep(9000);
      admin({ t: 'zwave', wave: 9 });
      continue;
    }
    who = (await alice.evaluate('briel.combat.alive')) ? 'alice' : 'bob'; // whoever is still up looks
    down = await downAt(pages[who]);
  }
  ok('the one still up sees who is down, by name', down.toLowerCase().includes(names[who === 'alice' ? 'bob' : 'alice'].toLowerCase()), down || 'no marker');
  await shot(alice, 'down_alice.png');
  await shot(bob, 'down_bob.png');
  admin({ t: 'zwave', wave: 7 });
  await sleep(1200);
  for (const who of ['alice', 'bob']) ok(`${who}: the rush's name`, /A rush!/.test(await toast(pages[who])), await toast(pages[who]));
  console.log('state', await alice.evaluate("JSON.stringify([briel.games.view.phase, briel.games.view.zombies?.wave, briel.games.view.zombies?.sort, briel.games.view.zombies?.down])"));
  ok('both are up again', (await downAt(alice)) === '' && (await alice.evaluate('briel.combat.alive')) && (await bob.evaluate('briel.combat.alive')));
  await sleep(3000);
  const thin = await fogs((f) => f < 0.02);
  for (const who of ['alice', 'bob']) ok(`${who}: the fog has lifted`, thin[who] < 0.02, String(thin[who]));
  const kinds = await sort(alice);
  ok('only runners in the rush', kinds.length > 0 && /^1+$/.test(kinds), kinds);
  await shot(alice, 'rush_alice.png');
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
