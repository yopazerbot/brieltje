// A car is no hiding place in free play (server/carHits.mjs), two players on a throwaway game server, through a dev
// server whose proxy points at it (API_PORT=<server port> npx vite --port <n>), in Action. Alice sits at the wheel of
// the Model Y. Bob, on foot 10 m behind it, shoots at it with the rifle: each shot that meets the car is told the server
// (`vhit`), never a hit on Alice herself; the car smokes, burns and explodes; Alice is killed, the kill Bob's (`wreck`),
// and she is out of the seat; nobody gets into the wreck. Pictures of both pages on the way with --out.
//   node tools/dev/carhits_mp.mjs --url http://localhost:5461/ --ports 9725,9726 [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5461/', ports: '9725,9726', out: '' });
localOnly(o.url, '--url'); // two players join and fight: a throwaway server on this computer only
const [pa, pb] = o.ports.split(',').map(Number);
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};

/** A page that joins the game together under `name`, in Action (a gun in hand), its messages both ways kept. */
async function player(port, name) {
  const b = await launch({ port, width: 1000, height: 560 });
  console.log(name, 'browser PID:', b.pid);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.playMode','action');
    window.__sent = []; window.__got = [];
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      try { const m = JSON.parse(data); if (m.t !== 'state') window.__sent.push(m); } catch {}
      if (!this.__kept) { this.__kept = true; this.addEventListener('message', (e) => { try { const m = JSON.parse(e.data); if (['vdmg', 'kill', 'blast', 'car', 'system'].includes(m.t)) window.__got.push(m); } catch {} }); }
      return send.call(this, data);
    };` });
  const url = new URL(o.url);
  url.searchParams.set('nobake', '');
  await b.send('Page.navigate', { url: url.href });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  await b.evaluate(`(() => {
    const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-mp=multi]').click();
    const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
    document.querySelector('#choose-kbm').click();
  })()`, false);
  await b.waitFor('!!window.briel', 60000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor('briel.cars.slice(0,2).every(c=>c.wheels.length===4)');
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  return b;
}

const tag = Math.random().toString(36).slice(2, 6); // names stay with whoever joined with them for the day
const A = `Alice${tag}`;
const B = `Bob${tag}`;
const alice = await player(pa, A);
const bob = await player(pb, B);
const shot = async (name) => {
  if (!o.out) return;
  await alice.screenshot(join(o.out, `${name}_alice.png`));
  await bob.screenshot(join(o.out, `${name}_bob.png`));
};

try {
  await alice.sleep(3000); // the start's spawn protection runs out
  for (let i = 0; i < 30 && !(await alice.evaluate('briel.askState().driving')); i++) {
    await alice.evaluate(`(() => { const c = briel.cars.find((c) => c.id === 'tesla'); const at = c.exitSpot(false); briel.player.place(at.x, at.z, c.y, 0, 0); setTimeout(() => briel.getIn(), 200); })()`, false);
    await alice.sleep(1500);
  }
  ok('Alice sits at the wheel of the Model Y', await alice.evaluate('briel.askState().driving'));
  // Bob 10 m behind it, looking at its middle, the rifle in hand.
  await bob.evaluate(`(() => {
    const c = briel.cars.find((c) => c.id === 'tesla'), fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    const x = c.x - fx * 10, z = c.z - fz * 10;
    briel.player.place(x, z, briel.world.groundAt(x, z, c.y + 2, 0.3).y, Math.atan2(-(c.x - x), -(c.z - z)), -0.05);
    briel.weapon.setEnabled(true);
    briel.weapon.select('rifle');
  })()`, false);
  await bob.sleep(2500);
  await shot('1_aimed');
  await bob.evaluate('window.__sent.length = 0; window.__got.length = 0', false);
  await alice.evaluate('window.__got.length = 0', false);
  let shots = 0;
  for (; shots < 120; shots++) {
    if (!(await alice.evaluate('briel.askState().alive'))) break;
    const left = await bob.evaluate("briel.weapon.ammo.rifle");
    if (left <= 0) {
      await bob.evaluate('briel.weapon.reload()', false);
      await bob.sleep(2600);
    }
    // Held on the car's middle (it sits still), then one shot.
    await bob.evaluate(`(() => {
      const c = briel.cars.find((c) => c.id === 'tesla'), p = briel.player, eye = { x: p.x, y: p.feet + 1.6, z: p.z };
      const dx = c.x - eye.x, dy = c.y + 0.8 - eye.y, dz = c.z - eye.z;
      briel.teleport(p.x, p.z, p.feet, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
      briel.fire();
    })()`, false);
    await bob.sleep(160);
    if (shots === 12) await shot('2_smoking');
  }
  await bob.sleep(1500);
  await shot('3_exploded');
  const sent = await bob.evaluate("window.__sent.map((m) => m.t)");
  const got = JSON.parse(JSON.stringify(await alice.evaluate('window.__got')));
  const stages = [...new Set(got.filter((m) => m.t === 'vdmg' && m.id === 'tesla').map((m) => m.st))];
  console.log(`  ${shots} shots; Bob sent ${sent.filter((t) => t === 'vhit').length} vhit, ${sent.filter((t) => t === 'hit').length} hit; stages ${JSON.stringify(stages)}`);
  ok('Bob\'s shots meet the car and are told as car hits, never as hits on Alice', sent.includes('vhit') && !sent.includes('hit'));
  ok('the car smokes, burns and explodes', stages.includes(1) && stages.includes(2) && stages.includes(3), JSON.stringify(stages));
  const kill = got.find((m) => m.t === 'kill' && m.victim?.toLowerCase() === A.toLowerCase()); // the server's names are lower case
  ok('Alice is killed, the kill Bob\'s, by the wreck', kill?.killer?.toLowerCase() === B.toLowerCase() && kill?.w === 'wreck', JSON.stringify(kill));
  ok('the explosion is shown (a wreck blast)', got.some((m) => m.t === 'blast' && m.w === 'wreck'));
  ok('Alice is out of the seat', !(await alice.evaluate('briel.askState().driving')));
  const car = JSON.parse(JSON.stringify(await bob.evaluate("(() => { const c = briel.cars.find((c) => c.id === 'tesla'); return { driver: c.driver, passenger: c.passenger }; })()")));
  ok('Bob\'s page: nobody in the car', car.driver === null && car.passenger === null, JSON.stringify(car));
  for (const [who, b] of [['Alice', alice], ['Bob', bob]]) ok(`${who}: no errors on the page`, !b.logs.some((l) => /^(error|exception)/.test(l)), JSON.stringify(b.logs.filter((l) => /^(error|exception)/.test(l)).slice(-3)));
} finally {
  alice.close();
  bob.close();
}
process.exitCode = failed ? 1 : 0;
