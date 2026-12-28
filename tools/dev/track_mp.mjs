// Two players at the track in the woods (web/shared/trail.mjs) on a throwaway game server: Ann takes a quad, Bas gets on
// behind her, and she rides the first jumps with him; then Bas gets off, takes a mountain bike and rides them himself while
// she watches. Checks: who sits where on both pages, that each sees the other's jump, no jumps in place from frame to
// frame, both ends of the ride at the same spot on both pages, no health lost by a landing, and one speed for the quad
// that the server takes (its page and the server's copy never drift apart).
//   node tools/dev/track_mp.mjs --url http://localhost:8810/ --ports 15832,15833 [--out <folder>]
//
// With --only ramp the big ramp instead (web/shared/bigRamp.mjs): Bas rides up the boardwalk, over the lip and back to the
// start while Ann watches; then she walks up on foot, he sees her up there, and she walks off the lip: that costs health.
// With --only sprint: Bas rides the first 200 m, first at an ordinary pace, then with the sprint key held (Shift). The server
// takes the speed (on Ann's page he is as fast and never leaps), and she sees him out of the saddle for the sprint only.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { climbLine, climbTop, LAND_TO, LIP, onRun, PLATFORM, runTop, runWay } from '../../web/shared/bigRamp.mjs';
import { trailLine } from '../../web/shared/trail.mjs';
import { landed, launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:8810/', ports: '15832,15833', out: '', only: '' });
localOnly(o.url, '--url'); // two players join and ride: a throwaway server on this computer only
if (o.out) mkdirSync(o.out, { recursive: true });
const [pa, pb] = o.ports.split(',').map(Number);
let failed = 0;
const ok = (name, pass, extra = '') => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`); if (!pass) failed++; };
const loop = trailLine('loop');
const LINE = JSON.stringify(Array.from({ length: Math.ceil(loop.long * 2) }, (_, i) => loop.at(i / 2).slice(0, 2).map((v) => +v.toFixed(2))));

async function player(port, name) {
  const b = await launch({ port, width: 960, height: 540 });
  console.log(name, 'browser PID:', b.pid);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.steps','done');localStorage.setItem('briel.playMode','explore');window.__errs=[];addEventListener('error',(e)=>__errs.push(e.message));" });
  const url = new URL(o.url);
  url.searchParams.set('nobake', '');
  await b.send('Page.navigate', { url: url.href });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(5000);
  await b.evaluate(`(() => {
    const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-mp=multi]').click();
    const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
    if (${o.only === 'ramp'}) document.querySelector('#mode-start [data-play=action]').click(); // (only whoever is armed has health to lose by a fall)
    document.querySelector('#choose-kbm').click();
  })()`, false);
  await b.waitFor('!!window.briel', 60000);
  await b.waitFor("briel.village()==='ready'", 90000);
  await b.evaluate(`(() => {
    const L = ${LINE}, n = L.length;
    // Steers along the loop from where it is, up to __top m/s; stops at __end (m along it).
    window.__along = (k) => { let e = 1e9, at = 0; for (let i = 0; i < n; i++) { const d = Math.hypot(L[i][0] - k.x, L[i][1] - k.z); if (d < e) [e, at] = [d, i]; } return [at / 2, e]; };
    window.__keys = (k) => {
      const [s] = __along(k); window.__s = s;
      if (!window.__go || s > __end && s < __end + 60) return { throttle: 0, brake: 1, steer: 0, handbrake: true };
      // Against the next bike in the rack: a second and a half back, as you would with S.
      const now = performance.now(); if (Math.abs(k.speed) > 0.3 || !window.__stood) window.__stood = now;
      if (now - __stood > 2500) { window.__back = now + 1500; window.__stood = now + 1500; }
      if (now < window.__back) return { throttle: 0, brake: 1, steer: 0, handbrake: false };
      const p = L[Math.round((s + 1.6 + 0.42 * Math.max(1, k.speed)) * 2) % n], w = Math.atan2(k.x - p[0], k.z - p[1]) - k.yaw;
      return { throttle: k.speed < __top ? 1 : 0, brake: 0, steer: Math.max(-1, Math.min(1, -2.8 * Math.atan2(Math.sin(w), Math.cos(w)))), handbrake: false, sprint: !!window.__sprint };
    };
    window.__top = 8; window.__end = 125; window.__go = false;
    for (const c of briel.cars) if (c.spec.quad) { const drive = c.drive; c.drive = function (dt, input, others) { return drive.call(this, dt, __keys(this), others); }; }
    const ride = briel.bikes.ride; briel.bikes.ride = function (dt, input, others) { const k = this.byId.get(this.mounted); return ride.call(this, dt, k ? { ...input, ...__keys(k) } : input, others); };
  })()`, false);
  return b;
}
const read = async (b, code) => JSON.parse(await b.evaluate(`JSON.stringify(${code})`));
/** On this page, every frame: how high \`what\` is over the ground, and how far it moved since the last. */
const watch = (b, what) => b.evaluate(`(() => { window.__seen = { high: 0, step: 0, n: 0 }; let last = null, t0 = 0; window.__look = Math.random(); const mine = __look;
  const look = (t) => { if (mine !== __look) return; const k = ${what}; if (k) { const g = Math.max(...[-0.6, 0, 0.6].map((d) => briel.world.groundAt(k.x - Math.sin(k.yaw) * d, k.z - Math.cos(k.yaw) * d, k.y + 0.4, 0.3).y));
    __seen.high = Math.max(__seen.high, k.y - g); if (last && t - t0 < 60) __seen.step = Math.max(__seen.step, Math.hypot(k.x - last[0], k.z - last[1]) / ((t - t0) / 1000)); last = [k.x, k.z]; t0 = t; __seen.n++; } requestAnimationFrame(look); }; requestAnimationFrame(look); })()`, false);
const shot = async (b, name) => o.out && b.screenshot(join(o.out, `${name}.png`));

const tag = Math.random().toString(36).slice(2, 6);
const [A, B] = [`Ann${tag}`, `Bas${tag}`];
const ann = await player(pa, A);
const bas = await player(pb, B);
const quad = "briel.carById('quad1')";
try {
  // Both walk to their places, straight, at 4.2 m/s. (Put there at once, the server only follows at a run,
  // and slower still: a page that stands still tells it little.)
  // Something in the way right there (another bike in the rack): as near as they get will do, after 3 s.
  const stand = (b, x, z) => b.evaluate(`(async () => { const p = briel.player, t0 = performance.now(); let last = t0, best = 1e9, nearer = t0;
    while (last - t0 < 260000) { await new Promise((r) => requestAnimationFrame(r)); const now = performance.now(), dt = Math.min(0.4, (now - last) / 1000), d = Math.hypot(${x} - p.x, ${z} - p.z); last = now; if (d < 0.02) break;
      if (d < best - 0.05) (best = d), (nearer = now); else if (d < 3 && now - nearer > 3000) break;
      const s = Math.min(d, 4.2 * dt), nx = p.x + (${x} - p.x) / d * s, nz = p.z + (${z} - p.z) / d * s; p.place(nx, nz, briel.world.groundAt(nx, nz, 60, 0).y, Math.atan2(p.x - ${x}, p.z - ${z}), -0.1); } })()`, true);
  // From the church, where new players start, through the track's own portal.
  // (First the drop at its start place: until that begins a page stands by the house, and a trip asked in the air does nothing.)
  await Promise.all([ann, bas].map(async (b) => {
    await b.waitFor("document.getElementById('overlay').classList.contains('hidden')", 180000);
    await b.waitFor('briel.player.chute !== null', 60000).catch(() => {});
    await landed(b);
    for (let i = 0; i < 20 && !(await b.evaluate('briel.player.chute === null && Math.hypot(briel.player.x + 328.6, briel.player.z + 126.6) < 40')); i++) {
      await b.evaluate("briel.player.chute === null && void briel.travel('track')", false);
      await b.sleep(4000);
    }
  }));
  console.log('  from', JSON.stringify([await read(ann, '[briel.player.x, briel.player.z]'), await read(bas, '[briel.player.x, briel.player.z]')]));
  if (o.only === 'ramp') await ramp(stand);
  else if (o.only === 'sprint') await sprint(stand);
  else await track(stand);
} catch (e) {
  ok('the check ran to its end', false, String(e.message).slice(0, 300));
  await shot(ann, 'x_ann').catch(() => {}); await shot(bas, 'x_bas').catch(() => {});
} finally { ann.close(); bas.close(); }
console.log(failed ? `${failed} FAILED` : 'passed');
process.exitCode = failed ? 1 : 0;

/** Bas over the big ramp by bike, Ann up it on foot. */
async function ramp(stand) {
  const list = (n, at) => JSON.stringify(Array.from({ length: n }, (_, i) => at(i).map((v) => +v.toFixed(2))));
  const climb = climbLine(), back = trailLine('back');
  const [P, D] = [onRun(0), runWay()];
  const UP = list(Math.floor(climb.long), (i) => [...climb.at(i).slice(0, 2), climbTop(i)]);
  const DOWN = list(Math.floor(LIP), (i) => [...onRun(i + 1), runTop(i + 1)]); // (its back rail keeps who walks a step from the very edge)
  const HOME = list(Math.floor(back.long), (i) => back.at(i).slice(0, 2));
  const bike = "briel.bikes.byId.get('track1')";
  const k = await read(bas, `(({ x, z }) => ({ x, z }))(${bike})`);
  await Promise.all([stand(bas, k.x + 0.8, k.z), stand(ann, -328, -104)]);
  const t1 = Date.now();
  while (Date.now() - t1 < 60000 && (await bas.evaluate("briel.bikes.mounted ?? ''")) !== 'track1') {
    await bas.evaluate("briel.getOnBike('track1')", false);
    await bas.sleep(2500);
  }
  ok('Bas rides a mountain bike', (await bas.evaluate("briel.bikes.mounted ?? ''")) === 'track1');
  const hp = [await ann.evaluate('briel.combat.hp'), await bas.evaluate('briel.combat.hp')];
  // On both pages, every frame: the bike's height over the flat ground, how far along the run it is, and its speed on screen.
  for (const b of [ann, bas]) await b.evaluate(`(() => { window.__r = { top: 0, over: 0, far: 0, step: 0, n: 0, under: 0 }; let last = null, t0 = 0;
    const look = (t) => { const k = ${bike}; if (k.rider) { const u = (k.x - ${P[0]}) * ${D[0]} + (k.z - ${P[1]}) * ${D[1]}, v = -(k.x - ${P[0]}) * ${D[1]} + (k.z - ${P[1]}) * ${D[0]}, y = k.y - briel.world.baseGround;
        __r.top = Math.max(__r.top, y); if (Math.abs(v) < 2 && u > ${LIP} && u < ${LAND_TO}) { __r.over = Math.max(__r.over, y); if (y > 3.4) __r.far = Math.max(__r.far, u); }
        if (last && t - t0 < 60) __r.step = Math.max(__r.step, Math.hypot(k.x - last[0], k.y - last[2], k.z - last[1]) / ((t - t0) / 1000)); last = [k.x, k.z, k.y]; t0 = t; __r.n++; }
      requestAnimationFrame(look); }; requestAnimationFrame(look); })()`, false);
  // The driver: back out of the rack, onto the deck, up along the boardwalk, down the run, home. Where it is it reads from its
  // place. Slowly round a tight bend; and beside the boardwalk instead of on it (a bike slides along its edge) back to its foot.
  await bas.evaluate(`(() => { const UP = ${UP}, HOME = ${HOME}; window.__leg = 0; window.__stood = performance.now(); window.__back = __stood + 3500;
    const near = (L, k) => { let e = 1e9, at = 0; L.forEach((p, i) => { const d = Math.hypot(p[0] - k.x, p[1] - k.z); if (d < e) [e, at] = [d, i]; }); return [at, e]; };
    window.__keys = (k) => { const u = (k.x - ${P[0]}) * ${D[0]} + (k.z - ${P[1]}) * ${D[1]}, y = k.y - briel.world.baseGround, now = performance.now();
      if (Math.abs(k.speed) > 0.3) window.__stood = now;
      if (now - __stood > 2500 && __leg < 3) { window.__back = now + 1500; window.__stood = now + 1500; }
      if (now < window.__back) return { throttle: 0, brake: 1, steer: 0, handbrake: false };
      if (__leg === 0 && y > ${PLATFORM.y} - 0.1 && u > 1.2 && u < ${PLATFORM.long}) window.__leg = 1;
      if (__leg === 1 && u > ${LAND_TO} - 5) window.__leg = 2;
      const L = __leg === 0 ? UP : HOME, [i, off] = near(L, k);
      if (__leg === 0 && i > 5 && (off > 1.3 || y < L[i][2] - 0.35)) { window.__back = now + 900 * i; window.__stood = window.__back; }
      if (__leg === 2 && i > HOME.length - 6) window.__leg = 3;
      if (__leg === 3) return { throttle: 0, brake: 1, steer: 0, handbrake: true };
      const p = __leg === 1 ? [k.x + ${D[0]}, k.z + ${D[1]}] : L[Math.min(L.length - 1, i + 3)], a = Math.atan2(k.x - p[0], k.z - p[1]) - k.yaw, w = Math.atan2(Math.sin(a), Math.cos(a));
      const most = __leg === 1 ? 99 : __leg === 0 && Math.abs(w) > 0.5 ? 1.8 : __leg === 2 ? 5.5 : 99;
      return { throttle: k.speed > most ? 0 : 1, brake: k.speed > most + 1 ? 0.8 : 0, steer: Math.max(-1, Math.min(1, -2.6 * w)), handbrake: false }; };
  })()`, false);
  await bas.waitFor('window.__leg === 1', 90000);
  await shot(bas, 'r1_bas_platform'); await shot(ann, 'r1_ann_sees');
  await bas.waitFor('window.__leg === 2', 30000);
  await shot(ann, 'r2_ann_after');
  await bas.waitFor('window.__leg === 3', 60000);
  await bas.sleep(3500);
  const [saw, his] = [await read(ann, '__r'), await read(bas, '__r')];
  ok('Bas is up on the platform on both pages', Math.abs(his.top - PLATFORM.y) < 0.1 && Math.abs(saw.top - his.top) < 0.1, JSON.stringify([his, saw]));
  ok('he comes over the lip as high on both', his.over > 5 && Math.abs(saw.over - his.over) < 0.3, `${his.over.toFixed(2)} m on his own page, ${saw.over.toFixed(2)} on hers`);
  ok('and as far', his.far > LIP + 8 && Math.abs(saw.far - his.far) < 1.5, `${(his.far - LIP).toFixed(1)} and ${(saw.far - LIP).toFixed(1)} m past the lip still as high as it`);
  ok('and he never leaps', saw.step < 30, `${saw.step.toFixed(1)} m/s at most between two frames`);
  const at = await Promise.all([ann, bas].map((b) => read(b, `[${bike}.x, ${bike}.y, ${bike}.z]`)));
  ok('the bike ends at one place on both pages', Math.hypot(at[0][0] - at[1][0], at[0][1] - at[1][1], at[0][2] - at[1][2]) < 0.4, JSON.stringify(at));
  ok('the landing cost him no health', (await bas.evaluate('briel.combat.hp')) === hp[1]);
  // Ann goes up on foot, along the boardwalk's middle, her feet on its planks.
  const walk = (points, pace = 4) => ann.evaluate(`(async () => { const p = briel.player, L = ${points}; let last = performance.now(), i = 0;
    while (i < L.length && i < 1e5) { await new Promise((r) => requestAnimationFrame(r)); const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      const d = Math.hypot(L[i][0] - p.x, L[i][1] - p.z); if (d < 0.1) { i++; continue; }
      const s = Math.min(d, ${pace} * dt), nx = p.x + (L[i][0] - p.x) / d * s, nz = p.z + (L[i][1] - p.z) / d * s; p.place(nx, nz, briel.world.groundAt(nx, nz, p.feet + 0.3, 0.3).y, Math.atan2(p.x - L[i][0], p.z - L[i][1]), -0.1); } return p.feet - briel.world.baseGround; })()`, true);
  await stand(ann, ...climb.at(0).slice(0, 2));
  const foot = await ann.evaluate('briel.combat.hp'); // (her way here went over roofs, and off them)
  const up = await walk(UP);
  await ann.sleep(1500);
  const seen = await read(bas, `(() => { const v = briel.avatars.view('${A.toLowerCase()}') ?? briel.avatars.view('${A}'); return v ? [v.at.x, v.at.y - briel.world.baseGround, v.at.z] : null; })()`);
  ok('Ann walks up to the platform, and Bas sees her there', up > PLATFORM.y - 0.1 && !!seen && Math.abs(seen[1] - PLATFORM.y) < 0.3, `${up.toFixed(2)} m up, he sees ${JSON.stringify(seen)}`);
  await shot(ann, 'r3_ann_up');
  await walk(DOWN, 3.5);
  const before = await ann.evaluate('briel.combat.hp');
  ok('neither the way up nor the run down on foot costs her any', before >= foot, `${foot}, then ${before}`);
  // Over the edge on her own feet, with the key held: a step at once would be no fall to the server.
  await ann.evaluate(`(async () => { const p = briel.player, y = p.feet; p.place(p.x, p.z, p.feet, Math.atan2(-${D[0]}, -${D[1]}), 0); briel.hold({ moveY: 1 });
    for (let t = performance.now(); performance.now() - t < 6000 && p.feet > y - 1;) await new Promise((r) => requestAnimationFrame(r)); briel.hold(null); })()`, true);
  await ann.sleep(2500);
  const [after, low] = [await ann.evaluate('briel.combat.hp'), await ann.evaluate('briel.player.feet - briel.world.baseGround')];
  ok('stepping off the lip costs her health, not her life', low < 0 && after < before && after > 0, `${before} to ${after}, down at ${low.toFixed(2)} m`);
  for (const [n, b] of [['Ann', ann], ['Bas', bas]]) { const e = await read(b, 'window.__errs'); ok(`no errors on ${n}'s page`, !e.length, e.slice(0, 3).join(' | ')); }
}

/** Bas by mountain bike, pedalling and then at a sprint; Ann stands by the start and sees him go by. */
async function sprint(stand) {
  const bike = "briel.bikes.byId.get('track1')";
  const k = await read(bas, `(({ x, z }) => ({ x, z }))(${bike})`);
  await Promise.all([stand(bas, k.x + 0.8, k.z), stand(ann, -345, -88)]);
  const t1 = Date.now();
  while (Date.now() - t1 < 60000 && (await bas.evaluate("briel.bikes.mounted ?? ''")) !== 'track1') {
    await bas.evaluate("briel.getOnBike('track1')", false);
    await bas.sleep(2500);
  }
  ok('Bas rides a mountain bike', (await bas.evaluate("briel.bikes.mounted ?? ''")) === 'track1');
  // On both pages, every frame: where along the loop it is, how fast it goes by there (over a quarter of a second), its rider's
  // pose. Ann turns after him.
  for (const b of [ann, bas]) await b.evaluate(`(() => { window.__log = []; const past = []; const look = (t) => { const k = ${bike}, p = briel.player;
      if (${b === ann}) Object.assign(p, { yaw: Math.atan2(p.x - k.x, p.z - k.z), pitch: -0.05 });
      if (k.rider) { past.push([t, k.x, k.z]); while (past.length > 2 && t - past[1][0] > 250) past.shift(); const [t0, x, z] = past[0], [s, off] = __along(k);
        if (t - t0 > 150 && off < 3) __log.push([+s.toFixed(1), +(Math.hypot(k.x - x, k.z - z) / ((t - t0) / 1000)).toFixed(2), +k.effort.up.toFixed(2)]); }
      requestAnimationFrame(look); }; requestAnimationFrame(look); })()`, false);
  await watch(ann, `(${bike}.rider ? ${bike} : null)`);
  await bas.evaluate('window.__top = 7; window.__end = 300; window.__sprint = false; window.__go = true', false);
  await bas.waitFor('window.__s > 95 && window.__s < 150', 60000);
  await bas.evaluate('window.__top = 99; window.__sprint = true', false);
  await bas.waitFor('window.__s > 126 && window.__s < 180', 60000);
  await shot(ann, 's1_ann_sees'); await shot(bas, 's1_bas');
  await bas.waitFor('window.__s > 255 && window.__s < 320', 60000);
  await bas.evaluate('window.__sprint = false; window.__end = 262', false);
  await bas.sleep(4500);
  const [saw, his] = [await read(ann, '__log'), await read(bas, '__log')];
  const [top, most] = [(l, from, to) => Math.max(0, ...l.filter(([s]) => s > from && s < to).map((r) => r[1])), (l, from, to) => Math.max(0, ...l.filter(([s]) => s > from && s < to).map((r) => r[2]))];
  ok('pedalling he goes at an ordinary pace, in the saddle', top(his, 30, 90) < 8.5 && most(his, 30, 90) < 0.05, `${top(his, 30, 90)} m/s`);
  ok('and so she sees him', most(saw, 30, 90) < 0.05, `${top(saw, 30, 90)} m/s, out of the saddle ${most(saw, 30, 90)}`);
  ok('with the sprint he is a good deal faster', top(his, 120, 250) > 9.5, `${top(his, 120, 250)} m/s`);
  ok('the server takes it: as fast on her page', Math.abs(top(saw, 120, 250) - top(his, 120, 250)) < 1.5, `${top(saw, 120, 250)} m/s`);
  ok('and she sees him out of the saddle', most(saw, 120, 250) > 0.8, `${most(saw, 120, 250)}`);
  const seen = await read(ann, '__seen');
  ok('he never leaps', seen.step < 22, `${seen.step.toFixed(1)} m/s at most between two frames`);
  const at = await Promise.all([ann, bas].map((b) => read(b, `[${bike}.x, ${bike}.z]`)));
  ok('the bike ends at one place on both pages', Math.hypot(at[0][0] - at[1][0], at[0][1] - at[1][1]) < 0.6, JSON.stringify(at));
  for (const [n, b] of [['Ann', ann], ['Bas', bas]]) { const e = await read(b, 'window.__errs'); ok(`no errors on ${n}'s page`, !e.length, e.slice(0, 3).join(' | ')); }
}

/** The first jumps: on the quad together, then Bas by mountain bike. */
async function track(stand) {
  const q = await read(ann, `(({ x, y, z, yaw }) => ({ x, y, z, yaw }))(${quad})`);
  const [rx, rz] = [Math.cos(q.yaw), -Math.sin(q.yaw)]; // to its right
  await Promise.all([stand(ann, q.x - rx * 1.2, q.z - rz * 1.2), stand(bas, q.x + rx * 1.2, q.z + rz * 1.2)]);
  console.log('  walked to', JSON.stringify([await read(ann, '[briel.player.x, briel.player.z]'), await read(bas, '[briel.player.x, briel.player.z]')]));
  const t0 = Date.now();
  while (Date.now() - t0 < 60000 && !(await ann.evaluate('briel.driving()'))) {
    await ann.evaluate(`(() => { if (briel.driving()) return; briel.getInCar('quad1'); })()`, false);
    await ann.sleep(2500);
  }
  ok('Ann rides the quad', await ann.evaluate('briel.driving()'), `after ${Math.round((Date.now() - t0) / 1000)} s`);
  for (let i = 0; i < 25 && (await bas.evaluate(`${quad}.passenger ?? ''`)).toLowerCase() !== B.toLowerCase(); i++) {
    await bas.evaluate("briel.getInCar('quad1')", false);
    await bas.sleep(2500);
  }
  const who = await read(bas, `[${quad}.driver, ${quad}.passenger]`);
  ok('Bas sits behind Ann', who[0]?.toLowerCase() === A.toLowerCase() && who[1]?.toLowerCase() === B.toLowerCase(), who.join(' + '));
  await bas.sleep(2500);
  // How each sees the other: a figure on its seat, over the quad's own.
  const sits = (b, name) => read(b, `(() => { const s = briel.quadPeople.seat('${name}'), a = briel.avatars.view?.('${name}'), k = ${quad}; return s ? { up: s.y - k.y, off: Math.hypot(s.x - k.x, s.z - k.z), at: a ? Math.hypot(a.at.x - s.root.x, a.at.z - s.root.z) : null } : null; })()`);
  const [seesBas, seesAnn] = [await sits(ann, who[1]), await sits(bas, who[0])];
  ok('Ann sees Bas behind her', !!seesBas && seesBas.up > 0.8 && seesBas.up < 1.3 && seesBas.off > 0.4, JSON.stringify(seesBas));
  ok('Bas sees Ann in front of him', !!seesAnn && seesAnn.up > 0.75 && seesAnn.up < 1.3 && seesAnn.off < 0.5, JSON.stringify(seesAnn));
  await shot(ann, '1_ann_both'); await shot(bas, '1_bas_both');

  // Over the start hill and the first jumps together.
  const hp = [await ann.evaluate('briel.combat.hp'), await bas.evaluate('briel.combat.hp')];
  await watch(bas, quad);
  await ann.evaluate('window.__top = 9; window.__end = 122; window.__go = true', false);
  await ann.waitFor('window.__s > 118 && window.__s < 170', 60000);
  await ann.sleep(4000);
  const seen = await read(bas, '__seen');
  ok('Bas, riding along, is in the air with her', seen.high > 0.12, `${seen.high.toFixed(2)} m over the ground at most`);
  ok('and never leaps', seen.step < 30, `${seen.step.toFixed(1)} m/s at most between two frames`);
  const [qa, qb] = [await read(ann, `[${quad}.x, ${quad}.z]`), await read(bas, `[${quad}.x, ${quad}.z]`)];
  ok('the quad ends at one place on both pages', Math.hypot(qa[0] - qb[0], qa[1] - qb[1]) < 0.6, JSON.stringify([qa, qb]));
  await shot(bas, '2_bas_after');

  // Bas gets off, walks back to the rack and rides the same on a mountain bike; Ann stays and looks.
  await bas.evaluate('briel.getOut()', false);
  await bas.sleep(2000);
  const off = await read(bas, `({ d: Math.hypot(briel.player.x - ${quad}.x, briel.player.z - ${quad}.z), riding: !!briel.riding?.() })`);
  ok('Bas gets off beside it', off.d < 2.5 && off.d > 0.5 && !off.riding, JSON.stringify(off));
  const k = await read(bas, "(({ x, y, z, yaw }) => ({ x, y, z, yaw }))(briel.bikes.byId.get('track1'))");
  // Beside it on the side he comes from: the bike itself stops who walks through it.
  const at = await read(bas, '({ x: briel.player.x, z: briel.player.z })'), far = Math.max(0.1, Math.hypot(at.x - k.x, at.z - k.z));
  await stand(bas, k.x + ((at.x - k.x) / far) * 1.1, k.z + ((at.z - k.z) / far) * 1.1);
  const t1 = Date.now();
  while (Date.now() - t1 < 60000 && (await bas.evaluate("briel.bikes.mounted ?? ''")) !== 'track1') {
    await bas.evaluate("briel.getOnBike('track1')", false);
    await bas.sleep(2500);
  }
  ok('Bas rides a mountain bike', (await bas.evaluate("briel.bikes.mounted ?? ''")) === 'track1');
  for (const b of [ann, bas]) await watch(b, "(briel.bikes.byId.get('track1').rider ? briel.bikes.byId.get('track1') : null)");
  await bas.evaluate('window.__top = 9; window.__end = 108; window.__go = true', false);
  await bas.waitFor('window.__s > 57 && window.__s < 100', 60000); // (a busy PC looks only now and then)
  await shot(bas, '3_bas_table');
  await bas.waitFor('window.__s > 105 && window.__s < 160', 60000);
  await bas.sleep(3500);
  const saw = await read(ann, '__seen'), his = await read(bas, '__seen');
  ok('Ann sees his jump as high as he does', his.high > 0.04 && Math.abs(saw.high - his.high) < 0.06, `${saw.high.toFixed(2)} m over the ground at most, on his own page ${his.high.toFixed(2)}`);
  ok('and he never leaps', saw.step < 22, `${saw.step.toFixed(1)} m/s at most between two frames`);
  await shot(ann, '4_ann_sees_bas');
  const hp2 = [await ann.evaluate('briel.combat.hp'), await bas.evaluate('briel.combat.hp')];
  ok('no landing cost anyone health', hp2[0] === hp[0] && hp2[1] === hp[1], JSON.stringify([hp, hp2]));
  for (const [n, b] of [['Ann', ann], ['Bas', bas]]) { const e = await read(b, 'window.__errs'); ok(`no errors on ${n}'s page`, !e.length, e.slice(0, 3).join(' | ')); }
}
