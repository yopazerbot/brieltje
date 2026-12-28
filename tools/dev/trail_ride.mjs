// Rides the track in the woods (web/shared/trail.mjs) in a fresh browser with a bike or a quad: a driver in the page steers
// along the loop, frame by frame through the vehicle's own code, at three speeds (a child's, an easy one, as fast as it
// goes), the bikes' own line and the way back from the big ramp (the ramp itself: ramp_ride.mjs); on a bike flat out also with the sprint key held all the way. Says for each: the time round, how far off the middle it came, what it hit, every
// flight and landing. Fails when it stands still, leaves the track or hits something.
//
//   node tools/dev/trail_ride.mjs --url http://localhost:5480/ --port 15830 [--with bike|quad] [--quality low] [--out dir]
//
// --only ground: every half metre of its lines and the big ramp's landing, at the middle and near both edges: the page's ground, the server's height
// (shared/terrain.mjs) and the earth as it is drawn, against each other.
//
// With --out also pictures of a real ride (from behind, as you play) at the jumps, the banks and the bikes' own line.
import { readFileSync } from 'node:fs';
import { makeTerrain } from '../../web/shared/terrain.mjs';
import { earthLift, trailLift, trailAt, trailLine } from '../../web/shared/trail.mjs';
import { launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5480/', port: '15830', with: 'bike', quality: 'medium', out: '', tag: 'ride', mood: '', only: '' });
const b = await launch({ port: Number(o.port), width: 1600, height: 900 });
const pts = (name) => { const l = trailLine(name); return { long: l.long, closed: l.closed, p: Array.from({ length: Math.ceil(l.long * 2) }, (_, i) => { const [x, z] = l.at(i / 2); return [+x.toFixed(3), +z.toFixed(3), +l.bank(i / 2).toFixed(2)]; }) }; };
let failed = false;
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','${o.quality}');localStorage.setItem('briel.steps','done');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.playMode','explore');localStorage.setItem('briel.feedback','later');window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));` });
  await startGame(b, o.url, { village: true, noAsk: true });
  await b.waitFor(`briel.village()==='ready'`, 90000);
  await b.sleep(1000);
  const quad = o.with === 'quad';
  await b.evaluate(`window.__t = { loop: ${JSON.stringify(pts('loop'))}, side: ${JSON.stringify(pts('side'))}, back: ${JSON.stringify(pts('back'))} };
  // The driver: where along the line it is, and what it does with the bars, the throttle and the brake.
  window.__drive = (line, s, k, v, top) => {
    const L = __t[line], n = L.p.length, at = (d) => { let i = Math.round(d * 2); i = L.closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i)); return L.p[i]; };
    let best = 1e9, bs = s;
    for (let d = -2; d <= 6; d += 0.5) { const p = at(s + d), e = Math.hypot(p[0] - k.x, p[1] - k.z); if (e < best) best = e, bs = s + d; }
    const ahead = 1.6 + 0.42 * Math.max(1, v), p = at(bs + ahead), q = at(bs + ahead + 0.5), w = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const out = p[2] * 0.6, tx = p[0] - (q[1] - p[1]) / w * out, tz = p[1] + (q[0] - p[0]) / w * out;
    const want = Math.atan2(-(tx - k.x), -(tz - k.z)), err = Math.atan2(Math.sin(want - k.yaw), Math.cos(want - k.yaw));
    // How sharp it bends further on: no faster than that takes.
    let limit = top; for (let d = 3; d <= Math.max(9, v * v / 9 + 6); d += 3) { const a = at(bs + d), c = at(bs + d + 3), e = at(bs + d + 6); let g = Math.atan2(e[0] - c[0], e[1] - c[1]) - Math.atan2(c[0] - a[0], c[1] - a[1]); g = Math.abs(Math.atan2(Math.sin(g), Math.cos(g))) / 3; limit = Math.min(limit, Math.sqrt(8.5 / Math.max(g / (1 + Math.abs(c[2])), 0.02) + 2 * 3.5 * (d - 3))); }
    return { s: bs, off: best, steer: Math.max(-1, Math.min(1, -err * 2.6)), throttle: v < limit ? 1 : 0, brake: v > limit + 1 ? 0.7 : 0 };
  };
  window.__put = (line, s, id) => {
    const L = __t[line], p = L.p[Math.round(s * 2)], q = L.p[Math.min(L.p.length - 1, Math.round(s * 2) + 1)], yaw = Math.atan2(-(q[0] - p[0]), -(q[1] - p[1]));
    const y = briel.world.groundAt(p[0], p[1], 3, 0).y;
    const k = ${quad ? 'briel.carById(id)' : 'briel.bikes.byId.get(id)'};
    k.x = p[0]; k.z = p[1]; k.y = y; k.yaw = yaw; k.speed = 0; ${quad ? 'k.rig.lastY = NaN;' : 'k.springs.rest();'}
    return k;
  };`);
  if (o.only === 'ground') {
    const terrain = makeTerrain(JSON.parse(readFileSync(new URL('../../web/shared/terrain.json', import.meta.url), 'utf8')));
    for (const name of ['loop', 'side', 'back', 'land']) {
      const l = trailLine(name), spots = [];
      for (let s = 0; s < l.long; s += 0.5) for (const t of [0, -l.half * 0.8, l.half * 0.8]) { const [x, z, dx, dz] = l.at(s), p = [x - dz * t, z + dx * t]; spots.push([...p, terrain.height(...p) - 0.1, s, trailAt(...p)?.on ?? null]); }
      const seen = JSON.parse(await b.evaluate(`JSON.stringify(${JSON.stringify(spots.map((p) => p.slice(0, 3)))}.map(([x, z, y]) => briel.world.groundAt(x, z, y + 0.4, 0.3).y))`));
      const off = spots.map((p, i) => Math.abs(seen[i] - p[2])), worst = off.indexOf(Math.max(...off));
      console.log(name, `${spots.length} spots: page against server at most ${(off[worst] * 1000).toFixed(1)} mm (at ${spots[worst][3]} m, on ${spots[worst][4]}), ${off.filter((v) => v > 0.02).length} over 2 cm`);
      if (spots.some((p, i) => off[i] > 0.02 && p[4] !== 'planks')) failed = true;
    }
    // The earth as drawn: every corner of it against the ground there. (On Low it is laid only once you are near.)
    await b.evaluate(`briel.player.place(-326, -104, briel.world.groundAt(-326, -104, 5, 0).y, 0, 0)`, false);
    await b.waitFor(`(() => { let n = 0; briel.three.scene.traverse((m) => { if (m.name === 'trail wood') n++; }); return n > 0; })()`, 30000);
    const corners = JSON.parse(await b.evaluate(`JSON.stringify((() => { const gaps = []; briel.three.scene.traverse((m) => { if (m.name !== 'trail earth') return; m.updateWorldMatrix(true, false); const p = m.geometry.attributes.position, e = m.matrixWorld.elements;
      for (let i = 0; i < p.count; i++) { const [a, c, d] = [p.getX(i), p.getY(i), p.getZ(i)], x = e[0] * a + e[4] * c + e[8] * d + e[12], y = e[1] * a + e[5] * c + e[9] * d + e[13], z = e[2] * a + e[6] * c + e[10] * d + e[14]; gaps.push([+(y - briel.world.baseAt(x, z)).toFixed(4), +x.toFixed(3), +z.toFixed(3)]); } }); return gaps; })())`));
    // Under the bridge, the planks, the log and the start's deck you stand on the wood, over the earth.
    const wood = corners.filter(([, x, z]) => trailLift(x, z) - earthLift(x, z) > 0.003), drawn = corners.filter((c) => !wood.includes(c)).map((c) => c[0]).sort((q, r) => q - r);
    console.log(`${wood.length} corners lie under wood, up to ${(-Math.min(0, ...wood.map((c) => c[0])) * 1000).toFixed(0)} mm`);
    const share = (f) => (drawn[Math.floor((drawn.length - 1) * f)] * 1000).toFixed(0);
    console.log(`drawn earth, ${drawn.length} corners over the ground: ${share(0)} mm lowest, ${share(0.05)} to ${share(0.95)} for most, ${share(1)} highest`);
    if (!drawn.length || drawn[0] < -0.06 || drawn[drawn.length - 1] > 0.12) failed = true;
  }
  const run = (line, from, top, sprint = false) => b.evaluate(`JSON.stringify((() => {
    const k = __put('${line}', ${from}, '${quad ? 'quad1' : 'track1'}');
    ${quad ? 'k.vx = k.vz = k.turn = k.vy = k.pedal = 0; k.air = false; k.fresh = true;' : "if (briel.bikes.mounted !== 'track1') briel.getOnBike('track1');"}
    let vy = 0;
    const dt = 1 / 60; let s = ${from}, t = 0, far = 0, hits = [], still = 0, air = 0, from = 0, flights = [], most = 0, went = 0, worst = 0, low = 1e9;
    const need = ${line === 'loop' ? '__t.loop.long' : `__t.${line}.long - 3 - ${from}`};
    while (went < need && t < 400) {
      const v = ${quad ? 'k.speed' : 'k.speed'};
      const d = __drive('${line}', s, k, v, ${top});
      went += d.s - s; s = ${line === 'loop' ? 'd.s % __t.loop.long' : 'd.s'};
      far = Math.max(far, d.off); if (far === d.off) worst = s;
      const hit = ${quad ? 'k.drive(dt, { ...d, handbrake: false }, [])' : `briel.bikes.ride(dt, { ...d, sprint: ${sprint} }, [])`};
      ${quad ? 'k.update(dt, true);' : 'briel.bikes.feel(k, dt, true);' /* what is under its wheels */}
      const flies = ${quad ? 'k.air' : 'k.springs.air > 0.05'}; if (${quad ? 'k.air' : 'false'}) vy = k.vy; const landed = ${quad ? '-vy' : 'k.springs.landed'};
      if (flies && !air) { air = t; from = s; }
      if (!flies && air) { if (t - air > 0.12) flights.push([+from.toFixed(0), +(t - air).toFixed(2), +((s - from + __t.loop.long) % __t.loop.long).toFixed(1), +landed.toFixed(1)]); air = 0; }
      const wall = ${quad ? 'hit' : 'hit > k.springs.landed * 0.5 + 0.01 ? hit : 0'};
      if (wall > 0.5) hits.push([+s.toFixed(1), +wall.toFixed(1), +k.x.toFixed(1), +k.z.toFixed(1), +d.off.toFixed(2), +(briel.world.groundAt(k.x - Math.sin(k.yaw) * 1, k.z - Math.cos(k.yaw) * 1, k.y + 0.4, 0.4).y - k.y).toFixed(2), JSON.stringify(briel.world.touching(k.x, k.z, k.y + 0.2, k.y + 1.7, 1.2)?.name ?? null)]);
      still = v < 0.4 && t > 3 ? still + dt : 0; if (still > 3) break;
      if (t > 4) low = Math.min(low, v);
      most = Math.max(most, v); t += dt;
    }
    return { done: went >= need, s: +s.toFixed(1), time: +t.toFixed(1), off: +far.toFixed(2), at: +worst.toFixed(0), top: +most.toFixed(1), slowest: +low.toFixed(1), hits: hits.slice(0, 8), flights };
  })())`).then((r) => JSON.parse(r));
  if (!o.only || o.only === 'runs') for (const [line, from, top, sprint] of [['loop', 0, 4.2], ['loop', 0, 7], ['loop', 0, 99], ...(quad ? [] : [['loop', 0, 99, true], ['side', 1, 5], ['side', 1, 99], ['side', 1, 99, true], ['back', 1, 5], ['back', 1, 99], ['back', 1, 99, true]])]) {
    const r = await run(line, from, top, sprint);
    console.log(line, sprint ? 'at a sprint' : top === 99 ? 'flat out' : `${top} m/s`, JSON.stringify(r));
    if (!r.done || r.off > 2.3 || r.hits.length) failed = true;
  }
  if (o.out) {
    if (o.mood) { await b.evaluate(`(()=>{ const w=briel.three.weather; w.setSolo('sunny'); w.setSolo('${o.mood}'); w.setSolo=()=>{}; })()`); await b.sleep(8000); }
    await b.evaluate(`(()=>{const st=document.createElement('style');st.textContent='#hud,.hud,#crosshair,#minimap,#hint,.toast,#toasts,#keys,#feed,#clock,#ask,[class*=card]{visibility:hidden!important}';document.head.append(st)})()`);
    // A real ride: the frames' own, the driver at the keys.
    const film = async (line, from, top, shots) => {
      if (quad && !(await b.evaluate('briel.driving()'))) {
        await b.evaluate("briel.getInCar('quad1')", false);
        await b.waitFor('briel.driving()', 20000);
        await b.sleep(2500); // the leg over it
      }
      if (quad) await b.evaluate(`(() => { const k = __put('${line}', ${from}, 'quad1');
        const v = ${Math.min(top, 6)}; Object.assign(k, { speed: v, vx: -Math.sin(k.yaw) * v, vz: -Math.cos(k.yaw) * v, turn: 0, vy: 0, air: false, fresh: true, camHeading: k.yaw, camYaw: 0 });
        window.__s = ${from}; window.__stop = false; window.__next = null; delete k.drive; delete k.update;
        const proto = Object.getPrototypeOf(k);
        k.drive = (dt, input, others) => { if (__stop) return 0; const d = __drive('${line}', __s, k, k.speed, ${top}); __s = d.s; const hit = proto.drive.call(k, dt, { ...d, handbrake: false }, others); if (__next !== null && __s >= __next) __stop = 2; return hit; };
        k.update = (...a) => { if (__stop === true) return; if (__stop === 2) __stop = true; proto.update.apply(k, a); }; })()`);
      else       await b.evaluate(`(() => { const k = __put('${line}', ${from}, 'track1'); if (briel.bikes.mounted !== 'track1') briel.getOnBike('track1'); k.speed = ${Math.min(top, 6)};
        window.__s = ${from}; window.__stop = false; briel.bikes.camHeading = k.yaw; briel.bikes.camYaw = 0;
        const ride = briel.bikes.ride.bind(briel.bikes); delete briel.bikes.ride;
        const proto = Object.getPrototypeOf(briel.bikes).ride;
        briel.bikes.ride = (dt, input, others) => { if (__stop) return 0; const d = __drive('${line}', __s, k, k.speed, ${top}); __s = d.s; const go = (h) => proto.call(briel.bikes, h, d, others); let hit = 0; const slow = window.__slow ?? 1; hit = go(dt * slow); if (__next !== null && ((__s >= __next && ${line === 'side'}) || (${line === 'loop'} && __s >= __next))) { __stop = true; } return hit; };
        window.__next = null; })()`);
      for (const [s, name, view] of shots) {
        await b.evaluate(`window.__next = ${s}; window.__stop = false;`);
        await b.waitFor('__stop === true', 60000);
        if (view) await b.evaluate(view);
        await b.sleep(view ? 350 : 120);
        await b.screenshot(`${o.out}/${o.tag}_${name}.png`);
      }
      await b.evaluate(quad ? "delete briel.carById('quad1').drive; delete briel.carById('quad1').update; window.__stop = true;" : 'delete briel.bikes.ride; window.__stop = true;');
    };
    // From behind, as you play; r1 to r4: a jump from 20 m before its lip.
    const BEHIND = [[22, 'a_start'], [33, 'r1_table20'], [46, 'b_rolls'], [54.4, 'c_table'], [80, 'd_bank'], [96.5, 'r2_table20'], [105, 'e_dip'], [118, 'f_table2'], [165, 'g_bank2'], [192, 'h_roots'], [250.4, 'r3_big20'], [268, 'i_up'], [273, 'j_big'], [290.6, 'r4_table20'], [310, 'k_table'], [469, 'l_bridge']];
    // From the side: `side` m to its right, `up` m over it, `ahead` of it.
    const own = quad ? "briel.carById('quad1')" : "briel.bikes.byId.get('track1')";
    const eye = quad ? "briel.carById('quad1')" : 'briel.bikes';
    const beside = (side, up = 1, ahead = 0, at = 0.75) => `(() => { const k = ${own}; const fx = -Math.sin(k.yaw), fz = -Math.cos(k.yaw);
      const c = [k.x - fz * ${side} + fx * ${ahead}, k.y + ${up}, k.z + fx * ${side} + fz * ${ahead}];
      ${eye}.chase = (cam) => { cam.position.set(...c); cam.lookAt(k.x, k.y + ${at}, k.z); }; })()`;
    const strip = async (line, from, top, shots) => {
      await film(line, from, top, shots.map(([s, name, ...v]) => [s, name, beside(...v)]));
      await b.evaluate(`delete ${eye}.chase`);
    };
    if (quad && o.only === 'poses') {
      await strip('loop', 8, 99, [[22, 'p01_start', 2.9], [33, 'p02_rolls', 2.9], [52, 'p03_up', 2.9], [54.6, 'p04_air', 2.9], [58, 'p05_lands', 2.9], [82, 'p06_bank', -2.4, 1.1, 2.2], [104, 'p07_dip', 2.9], [166, 'p08_bankback', 0.6, 1.4, -3.6], [192, 'p09_roots', 2.9],
        [270, 'p10_up', 2.9], [273, 'p11_air', 2.9], [276, 'p12_air2', 2.9], [280, 'p13_down', 2.9]]);
      await film('loop', 252, 99, [[260, 'q1_eyes', 'briel.quadPeople.eyes = true'], [272, 'q2_eyesair', '0']]);
      await b.evaluate('briel.quadPeople.eyes = false');
    } else if (quad) await film('loop', 8, 99, BEHIND);
    else if (o.only === 'eyes') await film('loop', 252, 99, [[260, 'q1_eyes', 'briel.bikes.eyes = true'], [266, 'q3_eyesup', '0'], [272, 'q2_eyesair', '0']]);
    else if (o.only === 'poses' && !quad) {
      await strip('loop', 8, 99, [[22, 'p01_pedals', 2.3], [47, 'p02_roller', 2.3], [51.5, 'p03_up', 2.3], [53.3, 'p04_lip', 2.3], [54.4, 'p05_air', 2.3], [57.5, 'p06_lands', 2.3],
        [82, 'p07_bank', -1.9, 1, 1.6], [105, 'p08_dip', 2.3], [166, 'p09_bankback', 0.5, 1.3, -2.8], [269.5, 'p10_bigup', 2.3], [271.5, 'p11_bigair', 2.3], [274, 'p12_bigair2', 2.3], [280, 'p13_down', 2.3]]);
      // From the rider's own eyes (V), then left lying where it was got off.
      await film('loop', 252, 99, [[260, 'q1_eyes', 'briel.bikes.eyes = true'], [272, 'q2_eyesair', '0']]);
      await b.evaluate('briel.bikes.eyes = false');
      await strip('side', 24, 6, [[33, 'p14_droptop', 2.2], [35.2, 'p15_drop', 2.2], [46, 'p16_log', 2.2]]);
    } else if (!quad) {
      await film('loop', 8, 99, BEHIND);
      await film('side', 6, 6, [[17, 'm_planks'], [35.5, 'n_drop'], [46, 'o_log']]);
    }
  }
  const errs = JSON.parse(await b.evaluate('JSON.stringify(__errs)'));
  if (errs.length) { failed = true; console.log('errors', errs.slice(0, 4)); }
} finally { b.close(); }
console.log(failed ? 'FAILED' : 'passed');
process.exitCode = failed ? 1 : 0;
