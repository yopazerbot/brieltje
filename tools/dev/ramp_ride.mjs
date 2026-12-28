// Rides the big ramp of the track in the woods (web/shared/bigRamp.mjs) in a fresh browser, frame by frame through the
// bike's own code: up the boardwalk (steering along it, and with the bars let go: its rails lead), down the run and off the
// lip in every way a player may (pedalling, sprinting, rolling, braking a little, hopping on the lip, the bars held to one side), down
// on the landing and back to the start. Says for each how fast, how far and how it came down. Fails when a ride leaves the
// wood, hits something or doesn't come down on the landing.
//
//   node tools/dev/ramp_ride.mjs --url http://localhost:5480/ --port 15840 [--quality low] [--out dir] [--mood night]
//
// With --out also pictures of a real ride, from behind as you play.
import { climbLine, LANDING, LAND_TO, LIP, onRun, PLATFORM, runWay } from '../../web/shared/bigRamp.mjs';
import { trailLine } from '../../web/shared/trail.mjs';
import { launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5480/', port: '15840', quality: 'medium', out: '', tag: 'ramp', mood: '' });
const b = await launch({ port: Number(o.port), width: 1600, height: 900 });
const row = (l, step = 0.5) => Array.from({ length: Math.floor(l.long / step) }, (_, i) => l.at(i * step).slice(0, 2).map((v) => +v.toFixed(3)));
const [dx, dz] = runWay();
let failed = false;
const say = (ok, what, more = '') => { if (!ok) failed = true; console.log(ok ? 'ok  ' : 'FAIL', what, more); };
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','${o.quality}');localStorage.setItem('briel.steps','done');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.feedback','later');window.__errs=[];addEventListener('error',(e)=>__errs.push(String(e.message)));` });
  await startGame(b, o.url, { village: true, noAsk: true });
  await b.waitFor(`briel.village()==='ready'`, 90000);
  await b.sleep(1000);
  await b.evaluate(`(() => {
    const climb = ${JSON.stringify(row(climbLine()))}, back = ${JSON.stringify(row(trailLine('back')))};
    const P = ${JSON.stringify(onRun(0))}, D = ${JSON.stringify([dx, dz])};
    const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    window.__along = (x, z) => [(x - P[0]) * D[0] + (z - P[1]) * D[1], -(x - P[0]) * D[1] + (z - P[1]) * D[0]];
    // Steers along a row of points: the one \`ahead\` m further on.
    window.__steer = (list, k, ahead) => { let i = 0, d = 1e9; list.forEach((p, n) => { const e = Math.hypot(p[0] - k.x, p[1] - k.z); if (e < d) d = e, i = n; });
      const p = list[Math.min(list.length - 1, i + Math.round(ahead * 2))]; return { i, d, steer: Math.max(-1, Math.min(1, -angle(Math.atan2(-(p[0] - k.x), -(p[1] - k.z)) - k.yaw) * 2.6)) }; };
    window.__set = (x, z, y, yaw, v = 0) => { const k = briel.bikes.byId.get('track1'); Object.assign(k, { x, z, yaw, speed: v, steer: 0, ramp: false, from: null, led: false });
      k.y = briel.world.groundAt(x, z, y, 0.6).y; k.springs.rest(); if (briel.bikes.mounted !== 'track1') briel.getOnBike('track1'); k.speed = v; return k; };
    window.__climb = climb; window.__down = climb.slice(0, 101).reverse(); window.__back = back; window.__D = D;
  })()`);
  /** One ride: \`js\` gives each frame's input from (k, t, u, v) with u, v along and beside the run. */
  const ride = async (from, input, stop, longest = 60) => JSON.parse(await b.evaluate(`JSON.stringify((() => {
    const k = __set(${from}); const dt = 1 / 60; let t = 0, most = 0, top = -1e9, hits = [], lip = null, down = null, air = 0, far = 0;
    briel.bikes.flew = 0;
    while (t < ${longest}) {
      const [u, v] = __along(k.x, k.z);
      if (${stop}) break;
      const flew = k.springs.air > 0.05;
      const hit = briel.bikes.ride(dt, (${input})(k, t, u, v), []);
      briel.bikes.feel(k, dt, true); // what is under its wheels
      const [a, c] = __along(k.x, k.z);
      if (!lip && a > ${LIP} && k.springs.air > 0) lip = [+k.speed.toFixed(2), +c.toFixed(2)];
      if (k.springs.air > 0.05) { air += dt; top = Math.max(top, k.y - briel.world.baseGround); }
      if (flew && k.springs.air < 0.05 && lip && !down && a > ${LIP} + 1) down = { u: +a.toFixed(2), t: +c.toFixed(2), hard: +k.springs.landed.toFixed(2), air: +air.toFixed(2), flew: +briel.bikes.flew.toFixed(1), v: +k.speed.toFixed(1) };
      if (hit > k.springs.landed * 0.5 + 0.3) hits.push([+t.toFixed(1), +hit.toFixed(1), +k.x.toFixed(1), +k.z.toFixed(1), +k.y.toFixed(1), briel.world.touching(k.x, k.z, k.y + 0.2, k.y + 1.7, 1.2)?.name ?? null]);
      most = Math.max(most, k.speed); t += dt;
    }
    const [u, v] = __along(k.x, k.z);
    return { t: +t.toFixed(1), most: +most.toFixed(1), top: +top.toFixed(1), lip, down, hits: hits.slice(0, 4), u: +u.toFixed(2), v: +v.toFixed(2), y: +(k.y - briel.world.baseGround).toFixed(2), x: +k.x.toFixed(1), z: +k.z.toFixed(1), speed: +k.speed.toFixed(1) };
  })())`));
  const show = (r) => JSON.stringify(r);
  const foot = `(() => { const [p, q] = [__climb[1], __climb[4]]; return [p[0], p[1], 0.6, Math.atan2(-(q[0] - p[0]), -(q[1] - p[1]))]; })()`;
  // ---- up
  const up = `u > 1 && u < ${PLATFORM.long} && Math.abs(v) < 1.2 && k.y - briel.world.baseGround > ${PLATFORM.y} - 0.1`;
  let r = await ride(`...${foot}`, `(k) => ({ throttle: 1, brake: 0, steer: __steer(__climb, k, 3).steer })`, up);
  say(r.y > PLATFORM.y - 0.1 && !r.hits.length, `up the boardwalk onto the platform in ${r.t} s`, show(r));
  r = await ride(`...${foot}`, `(k) => ({ throttle: 1, brake: 0, steer: __steer(__climb, k, 3).i < 12 ? __steer(__climb, k, 3).steer : 0 })`, up);
  say(r.y > PLATFORM.y - 0.1, `and with the bars let go after 6 m: its rails lead, ${r.t} s`, show(r));
  // Half-way it is turned round, and rolls down again.
  r = await ride(`...(() => { const [p, q] = [__climb[100], __climb[98]]; return [p[0], p[1], 6.5, Math.atan2(-(q[0] - p[0]), -(q[1] - p[1]))]; })()`, `(k) => ({ throttle: 0.4, brake: 0, steer: __steer(__down, k, 3).steer })`, `__steer(__climb, k, 0).i < 4`);
  say(r.y < 0.5 && !r.hits.length, `down it again the other way, ${r.t} s`, show(r));
  // ---- down and off: every way a player may
  const start = (u, t = 0, turn = 0, v = 0) => `...(() => { const p = ${JSON.stringify(onRun(u, t))}; return [p[0], p[1], ${PLATFORM.y} + 0.3, Math.atan2(-__D[0], -__D[1]) + ${turn}, ${v}]; })()`;
  const LANDS = `!!down && u > down.u + 3 || u > ${LAND_TO} + 6`;
  const ways = {
    'pedalling': [start(1), '() => ({ throttle: 1, brake: 0, steer: 0 })'],
    'rolling, a push at the edge': [start(3.4, 0, 0, 1.4), '() => ({ throttle: 0, brake: 0, steer: 0 })'],
    'full speed over the edge': [start(1, 0, 0, 6), '() => ({ throttle: 1, brake: 0, steer: 0 })'],
    'a touch of the brakes half-way': [start(1), '(k, t, u) => ({ throttle: u < 6 ? 1 : 0, brake: u > 9 && u < 11 ? 0.5 : 0, steer: 0 })'],
    'a hop on the lip': [start(1), `(k, t, u) => { if (u > ${LIP} - 1.1 && u < ${LIP} - 0.6) briel.bikes.hop(); return { throttle: 1, brake: 0, steer: 0 }; }`],
    'the bars held left': [start(1), '(k, t, u) => ({ throttle: 1, brake: 0, steer: u > 3.5 ? -1 : 0 })'],
    'the bars held right': [start(1), '(k, t, u) => ({ throttle: 1, brake: 0, steer: u > 3.5 ? 1 : 0 })'],
    'askew from the platform\'s side': [start(1.6, 1.1, 0.5), '() => ({ throttle: 1, brake: 0, steer: 0 })'],
    'the sprint key held': [start(1), '() => ({ throttle: 1, brake: 0, steer: 0, sprint: true })'],
    'a sprint over the edge': [start(1, 0, 0, 8.7), '() => ({ throttle: 1, brake: 0, steer: 0, sprint: true })'],
    'a sprint and a hop on the lip': [start(1, 0, 0, 8.7), `(k, t, u) => { if (u > ${LIP} - 1.1 && u < ${LIP} - 0.6) briel.bikes.hop(); return { throttle: 1, brake: 0, steer: 0, sprint: true }; }`],
    'twisting in the air': [start(1), `(k, t, u) => ({ throttle: 1, brake: 0, steer: u > ${LIP} ? 1 : 0 })`],
  };
  for (const [name, [from, input]] of Object.entries(ways)) {
    r = await ride(from, input, LANDS, 25);
    const on = r.down && r.down.u > LIP + LANDING.at - 0.1 && r.down.u < LAND_TO && Math.abs(r.down.t) < LANDING.half;
    say(on && !r.hits.length, `${name}: ${r.down ? `${r.down.flew} m through the air, ${r.down.air} s` : 'no landing'}`, show(r));
  }
  // Stopped on the run: it rolls into the bottom and gets out one way or the other, never stuck in it.
  r = await ride(start(1), '(k, t, u) => ({ throttle: u < 5 ? 1 : 0, brake: u > 6 && t < 9 ? 1 : 0, steer: 0 })', 't > 20', 25);
  say(r.u > 4 && r.u < LAND_TO, `braked on the run, then let go`, show(r));
  r = await ride(start(24, 0, 0, 0), '(k, t, u) => ({ throttle: 1, brake: 0, steer: 0 })', `u > ${LIP} + 6 || !!down && t > 20`, 25);
  say(r.u > LIP, 'from a standstill in the bottom, pedalling: over the lip', show(r));
  // ---- and home
  r = await ride(start(1), `(k, t, u) => ({ throttle: k.speed < 5.5 || u < ${LIP} ? 1 : 0, brake: u > ${LIP} + 16 && k.speed > 6.5 ? 0.8 : 0, steer: u > ${LAND_TO} - 3 ? __steer(__back, k, 3).steer : 0 })`, `!!down && __steer(__back, k, 0).i > __back.length - 6`, 60);
  say(!r.hits.length && r.t < 59, `from the platform over the landing and back to the start in ${r.t} s`, show(r));
  if (o.out) {
    if (o.mood) { await b.evaluate(`(()=>{ const w=briel.three.weather; w.setSolo('sunny'); w.setSolo('${o.mood}'); w.setSolo=()=>{}; })()`); await b.sleep(8000); }
    await b.evaluate(`(()=>{const st=document.createElement('style');st.textContent='body>*:not(canvas):not(:has(canvas)){visibility:hidden!important}#hud,.hud,#crosshair,#minimap,#hint,.toast,#toast,#prompt,[class*=card]{visibility:hidden!important}';document.head.append(st)})()`);
    // The frames' own ride, the driver at the bars; it stands still at each spot for its picture.
    const film = async (from, input, shots) => {
      await b.evaluate(`(() => { const k = __set(${from}); briel.bikes.camHeading = k.yaw; briel.bikes.camYaw = 0; window.__stop = false; window.__next = null; window.__t0 = 0;
        const proto = Object.getPrototypeOf(briel.bikes).ride, drive = ${input};
        briel.bikes.ride = (dt, _, others) => { if (__stop) return 0; __t0 += dt; const [u, v] = __along(k.x, k.z), i = __steer(__climb, k, 0).i / 2; const hit = proto.call(briel.bikes, dt, drive(k, __t0, u, v), others); if (__next?.(u, i, k)) __stop = true; return hit; }; })()`);
      for (const [when, name] of shots) {
        await b.evaluate(`window.__next = (u, s, k) => ${when}; window.__stop = false;`);
        await b.waitFor('__stop === true', 60000);
        await b.sleep(120);
        await b.screenshot(`${o.out}/${o.tag}_${name}.png`);
      }
      await b.evaluate('delete briel.bikes.ride; window.__stop = true;');
    };
    await film(`...${foot}`, `(k) => ({ throttle: 1, brake: 0, steer: __steer(__climb, k, 3).steer })`, [['s > 3', '1_foot'], ['s > 22', '2_climb'], ['s > 48', '3_edge'], ['s > 72', '4_turn'], ['s > 93', '5_platform']]);
    await film(start(1), `(k, t, u) => ({ throttle: k.speed < 5.5 || u < ${LIP} ? 1 : 0, brake: u > ${LIP} + 16 && k.speed > 6.5 ? 0.8 : 0, steer: u > ${LAND_TO} - 3 ? __steer(__back, k, 3).steer : 0 })`,
      [['u > 3.8', '6_edge'], ['u > 9', '7_down'], ['u > 22', '8_bottom'], [`u > ${LIP} - 0.4`, '9_lip'], [`u > ${LIP} + 6`, 'a_air'], [`u > ${LIP} + 12`, 'b_air2'], [`u > ${LIP} + 21`, 'c_down'], [`__steer(__back, k, 0).i > 30`, 'd_bank']]);
  }
  const errs = JSON.parse(await b.evaluate('JSON.stringify(__errs)'));
  if (errs.length) say(false, 'errors on the page', errs.slice(0, 4).join(' | '));
} finally { b.close(); }
console.log(failed ? 'FAILED' : 'all passed');
process.exitCode = failed ? 1 : 0;
