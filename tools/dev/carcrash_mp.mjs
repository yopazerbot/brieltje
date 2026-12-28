// Cars that run into each other, together (server/carPush.mjs, src/world/carCrashes.ts): two players on a throwaway game
// server through a dev server whose proxy points at it (API_PORT=<server port> npx vite --port <n>). By the church, Alice
// takes the Tesla there and runs into the parked one beside it, then into one of the everyday cars: on both pages it must
// end in the same place, without a jump on the way. Bob gets into the pushed car and Alice runs into him: his car moves by
// his own page, the same on hers. Then Bob leaves and Carol joins late: she must see every car where it ended.
//   node tools/dev/carcrash_mp.mjs --url http://localhost:5361/ --ports 9862,9863 [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5361/', ports: '9862,9863', out: '' });
localOnly(o.url, '--url'); // players join and drive: a throwaway server on this computer only
const [pa, pb] = o.ports.split(',').map(Number);
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const RUN = Date.now().toString(36).slice(-5); // a name stays with whoever joined with it, so new ones each run
const shot = async (b, n) => o.out && b.screenshot(join(o.out, `${n}.png`));

async function player(port, name) {
  const b = await launch({ port, width: 900, height: 506 });
  console.log(name, 'browser PID:', b.pid);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.playMode','explore');localStorage.setItem('briel.feedback','later');" });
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
  await b.waitFor('!!window.briel', 90000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  await b.waitFor('briel.roadLife.traffic.parked.length > 0 && briel.roadLife.traffic.moverCount > 0', 120000);
  await b.evaluate("briel.weapon.setEnabled(false); briel.travel('church')", false);
  await b.sleep(7000);
  await b.evaluate(`(() => {
    const car = () => briel.currentCar();
    window.__hold = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    for (const c of briel.cars) window.__wrap?.(c);
    window.__wrap = (c) => { const drive = c.drive; c.drive = function (dt, input, others) { return drive.call(this, dt, window.__hold ? { ...input, ...window.__hold } : input, others); }; };
    for (const c of briel.cars) window.__wrap(c);
    window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
    /** Every car as this page draws it, each frame, for the jumps. */
    window.__most = {};
    const was = new Map();
    let last = performance.now();
    const look = () => {
      const now = performance.now(), dt = (now - last) / 1000;
      const me = window.__watch && briel.cars.find((c) => c.id === window.__watch);
      if (window.__clear && me && Math.abs(me.speed) > 4) { window.__clear = false; window.__most = {}; }
      last = now;
      for (const c of briel.cars) {
        const p = was.get(c.id);
        if (p && dt > 0.004) { const d = Math.hypot(c.x - p[0], c.z - p[1]); window.__most[c.id] = Math.max(window.__most[c.id] ?? 0, d - 0.05 - 25 * dt); }
        was.set(c.id, [c.x, c.z]);
      }
      requestAnimationFrame(look);
    };
    look();
    /** Next to car \`id\`'s door and in. */
    window.__enter = async (id) => {
      for (let i = 0; i < 30 && !briel.driving(); i++) {
        const c = briel.cars.find((q) => q.id === id), at = c.exitSpot(), p = briel.player;
        const d = Math.hypot(at.x - p.x, at.z - p.z), k = Math.min(1, 3 / Math.max(d, 1e-6));
        p.place(p.x + (at.x - p.x) * k, p.z + (at.z - p.z) * k, c.y, 0, 0);
        await __wait(700);
        if (d < 1) { for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyE', key: 'e', bubbles: true })); await __wait(1200); }
      }
      return briel.driving() && briel.currentCar().id === id;
    };
    /** Until the game has played on for \`ms\`: a picture counts for 50 ms at most there (main.ts), so on a busy PC that is longer than by the clock. */
    window.__played = (ms) => new Promise((done) => {
      let left = ms, was = performance.now();
      const go = (now) => {
        left -= Math.min(50, now - was);
        was = now;
        if (left > 0) requestAnimationFrame(go);
        else done();
      };
      requestAnimationFrame(go);
    });
    /** A straight way free up to what stands at \`t\` ({ x, z }): [x, z, yaw], or null. */
    window.__way = (t) => { for (const [back, past] of [[13, 6], [11, 3], [9, 2], [7.5, 1]]) { const way = __line(t, back, past); if (way) return way; } return null; };
    window.__line = (t, back, past) => {
      const soft = (k) => k.startsWith('car-') || k.startsWith('traffic-'), c = car();
      for (let i = 0; i < 32; i++) {
        const yaw = (i / 32) * Math.PI * 2, f = [-Math.sin(yaw), -Math.cos(yaw)];
        let free = true;
        for (let s = -past; s <= back && free; s += 0.6) {
          const x = t.x - f[0] * s, z = t.z - f[1] * s, y = briel.world.groundAt(x, z, t.y + 1, 0.3).y;
          free = Math.abs(y - t.y) < 0.5 && briel.world.boxFree(x, z, yaw, 2.4, 1, y + 0.35, y + 1.5, soft, (b) => b.name === 'Car' && s < 4) && !briel.cars.some((q) => q !== c && q.id !== t.id && Math.hypot(q.x - x, q.z - z) < (q.ready ? 3.6 : 0));
        }
        if (free) return [t.x - f[0] * back, t.z - f[1] * back, yaw];
      }
      return null;
    };
    /** The car you drive to (x, z, yaw) in hops the server takes (tools/dev/drive_mp.mjs), then off at \`v\` m/s. */
    window.__runAt = async ([x, z, yaw], v, gas = 0.4) => {
      const c = car();
      for (let i = 0; i < 20; i++) {
        const d = Math.hypot(x - c.x, z - c.z), k = Math.min(1, 12 / Math.max(d, 1e-6));
        const nx = c.x + (x - c.x) * k, nz = c.z + (z - c.z) * k;
        c.place(nx, briel.world.groundAt(nx, nz, c.y + 1.5, 0.3).y, nz, yaw);
        await __wait(1200);
        if (k === 1) break;
      }
      await __wait(1500);
      window.__most = {};
      window.__hold = { throttle: gas, brake: 0, steer: 0, handbrake: false };
      c.vx = -Math.sin(yaw) * v; c.vz = -Math.cos(yaw) * v;
      await __played(1900);
      window.__hold = { throttle: 0, brake: 0, steer: 0, handbrake: true };
      await __played(3000);
      await __wait(1200);
    };
  })()`, false);
  return b;
}
const car = (b, id) => b.evaluate(`(() => { const c = briel.cars.find((q) => q.id === '${id}'); return c ? { x: c.x, y: c.y, z: c.z, yaw: c.yaw, driver: c.driver, shown: c.shown, jump: window.__most?.[c.id] ?? 0, dents: Math.max(...(c.wear?.damage.level ?? [0])) } : null; })()`);
const apart = (p, q) => (p && q ? Math.hypot(p.x - q.x, p.z - q.z) : Infinity);
const turned = (p, q) => Math.abs(Math.atan2(Math.sin(p.yaw - q.yaw), Math.cos(p.yaw - q.yaw)));
const same = (what, p, q, near = 0.15) => ok(what, apart(p, q) < near && turned(p, q) < 0.06, `${apart(p, q).toFixed(3)} m, ${p && q ? turned(p, q).toFixed(3) : '-'} rad apart ${JSON.stringify([p, q])}`);

/** Alice's run; the jumps counted on both pages from its start. */
const run = async (js) => {
  for (const b of [alice, bob]) await b.evaluate("window.__watch = 'churchY'; window.__clear = true", false);
  await alice.evaluate(js);
};
const alice = await player(pa, `alice${RUN}`);
let bob = await player(pb, `bob${RUN}`);
const pages = [[alice, 'Alice'], [bob, 'Bob']];
try {
  ok('Alice in the Tesla by the church', await alice.evaluate("__enter('churchY')"));
  await alice.evaluate(`(() => { window.__ram = []; const send = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.includes('"ram"')) window.__ram.push(d); return send.call(this, d); }; })()`, false);

  // ---- The parked Tesla beside it.
  const from = await car(bob, 'church3');
  const way = await alice.evaluate(`__way({ ...${JSON.stringify(from)}, id: 'church3' })`);
  console.log('way', JSON.stringify(way));
  await run(`__runAt(${JSON.stringify(way)}, 10)`);
  let [a, b] = [await car(alice, 'church3'), await car(bob, 'church3')];
  ok('it was pushed', apart(from, b) > 1, `${apart(from, b).toFixed(2)} m, ${turned(from, b).toFixed(2)} rad; ${await alice.evaluate('__ram.length')} words to the server`);
  same('the parked Tesla: in the same place on both pages', a, b);
  ok('no jump on either page', a.jump <= 0.12 && b.jump <= 0.12, `${a.jump.toFixed(2)} ${b.jump.toFixed(2)}`);
  ok('dented on both', a.dents > 0.1 && b.dents > 0.1, `${a.dents.toFixed(2)} ${b.dents.toFixed(2)}`);
  same("Alice's own car the same on both", await car(alice, 'churchY'), await car(bob, 'churchY'));
  await shot(alice, 'mp-1-alice');

  // ---- One of the village's own.
  const p = await alice.evaluate(`(() => { const me = briel.currentCar(); let best = null;
    for (const [n, c] of briel.roadLife.traffic.parked.entries()) { const d = Math.hypot(c.x - me.x, c.z - me.z); if (c.out || d > 160 || (best && d > best.d)) continue; const way = __way({ x: c.x, y: c.y, z: c.z, id: '' }); if (way) best = { n, d, way, x: c.x, z: c.z, yaw: c.yaw }; } return best; })()`);
  console.log('parked', JSON.stringify(p));
  if (p) {
    await run(`__runAt(${JSON.stringify(p.way)}, 10)`);
    [a, b] = [await car(alice, `sp${p.n}`), await car(bob, `sp${p.n}`)];
    ok('an everyday car was pushed', !!b && apart(p, b) > 0.3, b ? `${apart(p, b).toFixed(2)} m` : 'not out');
    same('the everyday car: in the same place on both pages', a, b);
    if (a && b) ok('no jump, dented on both', a.jump <= 0.12 && b.jump <= 0.12 && a.dents > 0.1 && b.dents > 0.1, JSON.stringify([a.jump, b.jump, a.dents, b.dents]));
    ok('gone from where it was parked on both', (await alice.evaluate(`briel.roadLife.traffic.parked[${p.n}].out`)) && (await bob.evaluate(`briel.roadLife.traffic.parked[${p.n}].out`)));
    await shot(alice, 'mp-2-alice');
  }

  // ---- Bob in the pushed one, still a car like any other; Alice runs into him.
  ok('Bob gets into the pushed car', await bob.evaluate("__enter('church3')"));
  // Back to near where it stood, where there is room to run into him (its own place forgotten on his page: standing there it would be mended).
  await bob.evaluate(`__runAt([${from.x}, ${from.z}, ${from.yaw}], 0, 0)`);
  await bob.evaluate(`(() => { const c = briel.currentCar(), shove = c.shove; c.park = { ...c.park, x: 1e6 }; window.__told = []; window.__top = 0; c.shove = function (...a) { window.__told.push([...a.slice(0, 3), a[3].speed].map((v) => +v.toFixed(2))); return shove.apply(this, a); }; const look = () => { if (!window.__clear) window.__top = Math.max(window.__top, Math.hypot(c.vx, c.vz)); requestAnimationFrame(look); }; look(); })()`, false);
  const his = await car(bob, 'church3');
  const to = await alice.evaluate(`__way({ ...${JSON.stringify(his)}, id: 'church3' })`);
  console.log('way to Bob', JSON.stringify(to));
  ok('a free way to him', !!to);
  if (to) {
    await run(`__runAt(${JSON.stringify(to)}, 9)`);
    [a, b] = [await car(alice, 'church3'), await car(bob, 'church3')];
    ok('no jump on either page', a.jump <= 0.15 && b.jump <= 0.15, `${a.jump.toFixed(2)} ${b.jump.toFixed(2)}`);
    console.log('told', JSON.stringify(await bob.evaluate('({ told: window.__told, top: window.__top, met: [...briel.carCrashes.met] })')));
    ok("Bob's car was pushed", apart(his, b) > 0.5, `${apart(his, b).toFixed(2)} m (his handbrake on)`);
    ok('dented, both', b.dents > 0.1 && (await car(alice, 'churchY')).dents > 0.1, `${b.dents.toFixed(2)}`);
    same("Bob's car: the same on both pages", a, b);
    same("Alice's car: the same on both pages", await car(alice, 'churchY'), await car(bob, 'churchY'));
    await shot(bob, 'mp-3-bob');
  }
  const ids = ['churchY', 'church3', ...(p ? [`sp${p.n}`] : [])];
  const ends = await Promise.all(ids.map((id) => car(alice, id)));
  const errors = (q) => q.logs.filter((l) => /^(error|exception)/.test(l));
  for (const [q, who] of pages) ok(`${who}: no console errors`, !errors(q).length, errors(q).slice(0, 3).join(' | ').slice(0, 600));

  // ---- Bob gone, Carol in late.
  bob.close();
  bob = null;
  bob = await player(pb, `carol${RUN}`);
  // (The everyday car, left on the traffic's way with nobody by it, may have gone home by now: then on every page.)
  for (const [i, id] of ids.entries()) {
    const [late, now] = [await car(bob, id), await car(alice, id)];
    if (id.startsWith('sp') && !late) ok(`Carol, who joined later: ${id} went home again, on both pages`, !now && !(await bob.evaluate(`briel.roadLife.traffic.parked[${p.n}].out`)));
    else same(`Carol, who joined later: ${id}`, late, ends[i], 0.2);
  }
  ok('Carol: no console errors', !errors(bob).length, errors(bob).slice(0, 3).join(' | ').slice(0, 600));
} catch (e) {
  ok('the run', false, e.stack);
} finally {
  alice.close();
  bob?.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
