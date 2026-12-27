// The village's everyday cars together (server/streetCars.mjs, src/streetRide.ts, world/carJack.ts): two players on a
// throwaway game server, through a dev server whose proxy points at it (API_PORT=<server port> npx vite --port <n>).
// Alice takes a parked car by the church: on both pages it leaves its drive and she sits at its wheel. She drives it and
// gets out. Then she stops a car of the traffic and pulls its driver out: Bob's page plays the same scene and sees her
// drive it off. A jack forged from far away is refused. Pictures of both pages.
//   node tools/dev/streetcars_mp.mjs --url http://localhost:5331/ --ports 9735,9736 [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PORTALS } from '../../web/shared/portals.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5331/', ports: '9735,9736', out: '', part: 'all', at: '', stall: '' }); // --stall 3000: her page stands still after it asked for a parked car; --part jack: only the hijack; --at football: a parked car near that travel point
localOnly(o.url, '--url'); // two players join and drive: a throwaway server on this computer only
const [pa, pb] = o.ports.split(',').map(Number);
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const RUN = Date.now().toString(36).slice(-5); // a name stays with whoever joined with it, so new ones each run
const ALICE = `alice${RUN}`;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};

/** A page that joins the game together under `name`, in Action (a gun in hand). */
async function player(port, name) {
  const b = await launch({ port, width: 1000, height: 560 });
  console.log(name, 'browser PID:', b.pid);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.playMode','action');" });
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
  try {
    await b.waitFor('!!window.briel', 60000);
  } catch (e) {
    console.log(name, 'did not start:', JSON.stringify(await b.evaluate("document.getElementById('mp-msg')?.textContent ?? ''")));
    b.close();
    throw e;
  }
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor('briel.cars.slice(0,2).every(c=>c.wheels.length===4)');
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  return b;
}
const ev = (b, js) => b.evaluate(js, false);
const get = async (b, js) => JSON.parse((await ev(b, `JSON.stringify(${js})`)) ?? 'null');
const shot = async (b, n) => o.out && b.screenshot(join(o.out, `${n}.png`));
const until = async (b, js, ms, step = 60) => {
  for (let t = 0; t < ms; t += step) {
    if (await ev(b, js)) return true;
    await b.sleep(step);
  }
  return false;
};
const key = async (b, code, type) => b.send('Input.dispatchKeyEvent', { type, code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: code.charCodeAt(3) });
const press = async (b, code) => { await key(b, code, 'keyDown'); await b.sleep(60); await key(b, code, 'keyUp'); };
/** On foot to (x, z) at a run the server takes, looking at (lx, lz) there. */
const walk = (b, x, z, lx = x, lz = z + 1) => b.evaluate(`new Promise((done) => {
  const p = briel.player, until = performance.now() + 12000, step = () => { // a hedge or a wall in the way: as far as it goes
    const dx = ${x} - p.x, dz = ${z} - p.z, d = Math.hypot(dx, dz), k = Math.min(1, 0.2 / Math.max(d, 1e-6));
    const nx = p.x + dx * k, nz = p.z + dz * k;
    p.place(nx, nz, briel.world.groundAt(nx, nz, p.feet + 0.6, 0).y, Math.atan2(-(${lx} - nx), -(${lz} - nz)), -0.08);
    if (d > 0.2 && performance.now() < until) setTimeout(step, 50); else done(true);
  };
  step();
})`);
const CAR = (id) => `(() => { const c = briel.cars.find((x) => x.id === '${id}'); return c ? { x: c.x, z: c.z, yaw: c.yaw, shown: c.shown, driver: c.driver, speed: c.speed, stage: !!c.stage } : null; })()`;

const alice = await player(pa, ALICE);
const bob = await player(pb, `bob${RUN}`);
try {
  await until(alice, 'briel.roadLife.traffic.parked.length > 0 && briel.roadLife.traffic.moverCount > 0', 120000, 500);
  const spots = JSON.stringify(PORTALS.map(({ id, x, z }) => ({ id, x, z })));
  /** Both to the travel point `id`: the server moves them (a teleport is only a page's own). */
  const travel = async (id) => {
    for (const b of [alice, bob]) {
      await ev(b, `briel.weapon.setEnabled(false); briel.travel('${id}')`);
      await b.sleep(7000);
    }
  };
  // The travel point nearest a parked car, and the one nearest a way of the traffic.
  const near = await get(alice, `(() => { const w = briel.world, y = (x, z) => w.groundAt(x, z, 200, 0).y + 1; let best = null;
    for (const q of ${spots}) for (const c of briel.roadLife.traffic.parked) {
      const x = c.x + Math.cos(c.yaw) * -1.6, z = c.z + Math.sin(c.yaw) * 1.6, d = Math.hypot(x - q.x, z - q.z);
      if (d > 60 || (best && d > best.d) || w.touching(x, z, c.y + 0.4, c.y + 2, 0.4) || w.blocked({ x: q.x, y: y(q.x, q.z), z: q.z }, { x, y: c.y + 1, z }, 0.2)) continue;
      best = { id: q.id, d };
    } return best; })()`);
  console.log('parked near', JSON.stringify(near));
  if (o.part !== 'jack') await travel(o.at || near.id);

  // ---- A parked one.
  if (o.part !== 'jack') {
  const p = await get(alice, `(() => { const t = briel.roadLife.traffic, w = briel.world, me = briel.player; let best = null;
    for (const [n, c] of t.parked.entries()) {
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), x = c.x + fz * 1.6, z = c.z - fx * 1.6, d = Math.hypot(c.x - me.x, c.z - me.z);
      if (best && d > best.d) continue;
      if (w.touching(x, z, c.y + 0.4, c.y + 2, 0.4) || w.blocked({ x: me.x, y: me.feet + 1, z: me.z }, { x, y: c.y + 1, z }, 0.2)) continue; // a fence between
      best = { n, x, z, d, cx: c.x, cz: c.z };
    } return best; })()`);
  console.log('parked', JSON.stringify(p));
  if (!p) throw new Error('no parked car to walk to from there');
  const sp = `sp${p.n}`;
  await walk(alice, p.x, p.z, p.cx, p.cz);
  await walk(bob, p.x + 3 * Math.sign(p.x - p.cx || 1), p.z + 3 * Math.sign(p.z - p.cz || 1), p.cx, p.cz);
  await alice.sleep(800);
  // --stall <ms>: her page stands still that long just after it asked, as a slow laptop's does (src/carSeat.ts SeatClock).
  if (+o.stall) await ev(alice, `(() => { const send = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { const sent = send.call(this, d);
    if (typeof d === 'string' && d.includes('"car"') && d.includes('"in"')) { WebSocket.prototype.send = send; setTimeout(() => { const t = performance.now(); while (performance.now() - t < ${+o.stall}); }, 0); } return sent; }; })()`);
  await press(alice, 'KeyE');
  await alice.sleep(1500 + (+o.stall || 0));
  for (const [b, who] of [[alice, 'Alice'], [bob, 'Bob']]) {
    const c = await get(b, CAR(sp));
    ok(`${who}'s page: the parked car is Alice's`, c?.shown && c.driver === ALICE, JSON.stringify(c));
    ok(`${who}'s page: gone from its drive`, await ev(b, `briel.roadLife.traffic.parked[${p.n}].out`));
  }
  ok("Bob's page: she sits in it", await ev(bob, `!!briel.carPeople.seat('${ALICE}')`));
  await shot(alice, 'mp-1-alice-in');
  await shot(bob, 'mp-1-bob-sees');
  await key(alice, 'KeyW', 'keyDown');
  await alice.sleep(900);
  await key(alice, 'KeyW', 'keyUp');
  await key(alice, 'KeyS', 'keyDown');
  await alice.sleep(700);
  await key(alice, 'KeyS', 'keyUp');
  for (let i = 0; i < 30 && Math.abs((await get(alice, CAR(sp))).speed) > 0.02; i++) await alice.sleep(300); // until it has rolled out
  await alice.sleep(800);
  const [ca, cb] = [await get(alice, CAR(sp)), await get(bob, CAR(sp))];
  ok('it stands where she drove it on both pages', Math.hypot(ca.x - p.cx, ca.z - p.cz) > 0.4 && Math.hypot(ca.x - cb.x, ca.z - cb.z) < 0.4, JSON.stringify([ca, cb]));
  await press(alice, 'KeyE');
  await alice.sleep(1200);
  ok('she got out, the car stays', (await get(bob, CAR(sp)))?.driver === null);

  // ---- A jack forged from far off: refused.
  const far = await get(bob, `(() => { const t = briel.roadLife.traffic; for (let n = 0; n < t.moverCount; n++) { const c = t.mover(n); if (c && Math.hypot(c.x - briel.player.x, c.z - briel.player.z) > 30) return n; } return -1; })()`);
  if (far >= 0) {
    await ev(bob, `briel.streetRide.ask({ id: 'st${far}', y: 0, move: (() => { const c = briel.roadLife.traffic; return { leg: 0, s: 5, v: 5 }; })() })`);
    await bob.sleep(900);
    ok('a car far away: refused', (await get(bob, CAR(`st${far}`))) === null);
  }

  }
  const road = await get(alice, `${spots}.map((q) => { let d = 1e9; const t = briel.roadLife.traffic; for (let n = 0; n < t.moverCount; n++) for (let s = 0; s < 900; s += 10) { const a = t.stopsAt('st' + n, s); if (!a) break; d = Math.min(d, Math.hypot(a.x - q.x, a.z - q.z)); } return { id: q.id, d }; }).sort((a, b) => a.d - b.d)[0]`);
  console.log('road near', JSON.stringify(road));
  await travel(road.id);

  // ---- One of the traffic: where its way passes nearest, Alice in front of it, Bob on the side.
  const m = await get(alice, `(() => { const t = briel.roadLife.traffic, me = briel.player; let best = null;
    for (let n = 0; n < t.moverCount; n++) for (let s = 25; s < 900; s += 5) { const q = t.stopsAt('st' + n, s); if (!q) break; const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < s / 4 && (!best || s + d * 3 < best.w)) best = { n, s, d, w: s + d * 3, ...q }; }
    return best; })()`);
  console.log('mover', JSON.stringify(m));
  const st = `st${m.n}`;
  const fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw);
  await Promise.all([walk(alice, m.x, m.z, m.x - fx * 5, m.z - fz * 5), walk(bob, m.x + fx * 4.5 + fz * 2, m.z + fz * 4.5 - fx * 2, m.x - fx * 4, m.z - fz * 4)]);
  const came = await until(alice, `(() => { const c = briel.roadLife.traffic.mover(${m.n}); return c && Math.hypot(c.x - ${m.x}, c.z - ${m.z}) < 6 && c.v < 0.4; })()`, 120000, 100);
  ok('it stops for her', came);
  const at = await get(alice, `(() => { const c = briel.roadLife.traffic.mover(${m.n}); const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw); return { x: c.x + fx * 2.9 + fz * 0.6, z: c.z + fz * 2.9 - fx * 0.6, cx: c.x, cz: c.z }; })()`);
  await walk(alice, at.x, at.z, at.cx, at.cz);
  await alice.sleep(300);
  const before = await get(alice, `{ near: briel.roadLife.traffic.nearest(briel.player.x, briel.player.z, briel.player.feet, 4), me: [briel.player.x, briel.player.feet, briel.player.z], words: document.getElementById('prompt').textContent }`);
  await ev(alice, `(() => { window.__out = []; const send = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.includes('"car"')) window.__out.push(d); return send.call(this, d); }; })()`);
  await press(alice, 'KeyE');
  await alice.sleep(300);
  console.log('asked', JSON.stringify(before), JSON.stringify(await get(alice, 'window.__out')));
  console.log('after', await ev(alice, "briel.streetRide.asked + ' ' + document.getElementById('prompt').textContent + ' scenes ' + briel.jacks.scenes.size"), alice.logs.slice(-6).join(' | ').slice(0, 1500));
  ok("Alice's page plays the scene", await until(alice, 'briel.jacks.scenes.size > 0', 2500, 30));
  ok("Bob's page plays it too", await until(bob, 'briel.jacks.scenes.size > 0', 2500, 30));
  for (const [n, ms] of [['door', 900], ['pull', 1500], ['out', 2100]]) {
    await until(bob, `(() => { const s = [...briel.jacks.scenes.values()][0]; return !s || s.t * 1000 >= ${ms}; })()`, 5000, 20);
    await Promise.all([shot(alice, `mp-2-alice-${n}`), shot(bob, `mp-2-bob-${n}`)]);
  }
  await until(bob, 'briel.jacks.scenes.size === 0', 6000);
  await alice.sleep(800);
  ok("Bob's page: she sits at its wheel", (await get(bob, CAR(st)))?.driver === ALICE && (await ev(bob, `!!briel.carPeople.seat('${ALICE}')`)));
  const was = await get(bob, CAR(st));
  await key(alice, 'KeyW', 'keyDown');
  await alice.sleep(1600);
  await shot(bob, 'mp-3-bob-off');
  await key(alice, 'KeyW', 'keyUp');
  await alice.sleep(500);
  const now = await get(bob, CAR(st));
  ok("Bob's page: she drives it off", Math.hypot(now.x - was.x, now.z - was.z) > 3, JSON.stringify(now));
  ok('gone from the traffic on both', (await ev(alice, `briel.roadLife.traffic.mover(${m.n}) === null`)) && (await ev(bob, `briel.roadLife.traffic.mover(${m.n}) === null`)));
  for (const [b, who] of [[alice, 'Alice'], [bob, 'Bob']]) {
    const errors = b.logs.filter((l) => /^(error|exception)/.test(l));
    ok(`${who}: no console errors`, !errors.length, errors.slice(0, 3).join(' | ').slice(0, 600));
  }
} finally {
  alice.close();
  bob.close();
}
process.exit(failed ? 1 : 0);
