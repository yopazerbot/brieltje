// Cars that run into each other (src/world/carCrashes.ts, shared/carCrash.mjs), alone, on a running dev server: the Tesla
// driven into parked everyday cars and a Tesla on a straight road (from behind, on a corner, side on, lightly, hard, a
// van and a small car, a row of three), into one against a wall, and into a car of the traffic, with every frame looked
// at: what was pushed how far, what speed it cost, how far the two ever were into each other, whether anything jumped.
//   node tools/dev/carcrash.mjs --url http://localhost:5361/ --port 9861 [--out <folder>] [--quality high|low] [--phone] [--only <name>]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5361/', port: '9861', out: '', quality: 'high', phone: false, only: '', width: '1280', height: '720' });
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const check = (ok, what, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
  if (!ok) failed++;
};
const b = await launch({ port: Number(o.port), width: Number(o.width), height: Number(o.height) });
console.log('browser pid', b.pid);
const run = (js) => b.evaluate(js);
const shot = async (n) => o.out && b.screenshot(join(o.out, `${n}.png`));
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.lang','en');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.spawn','house');" });
  const url = new URL(o.url);
  url.searchParams.set('nobake', '');
  await startGame(b, url.href, { phone: o.phone, village: true, noAsk: true });
  await run(`briel.three.applyQuality('${o.phone ? 'low' : o.quality}'); briel.three.holdQuality?.(true); briel.three.weather.setSolo('sunny'); document.getElementById('cc-close')?.click()`);
  await b.waitFor('briel.roadLife.traffic.moverCount > 0 && briel.cars.slice(0,2).every((c) => c.wheels.length === 4)');
  await run('briel.getIn()');
  await b.waitFor('briel.driving()');
  await run(`(() => {
    const car = briel.currentCar(), T = briel.roadLife.traffic;
    window.__drive = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    const drive = car.drive;
    car.drive = function (dt, input, others) { return drive.call(this, dt, { ...input, ...window.__drive }, others); };
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    window.__frame = frame;
    // The road is the traffic's too: while the crashes are measured its cars are kept out of them (one standing in between
    // would take the knock); the traffic's own crash comes last, with them back (window.__traffic).
    const around = T.around;
    window.__traffic = false;
    T.around = function (...a) { return around.apply(this, a).filter((n) => window.__traffic || !n.move); };
    const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    /** How far two cars are into each other (m, below 0: apart). */
    const into = (p, q) => {
      const box = (c) => ({ x: c.x, z: c.z, f: [-Math.sin(c.yaw), -Math.cos(c.yaw)], r: [Math.cos(c.yaw), -Math.sin(c.yaw)], l: c.spec.length / 2, w: c.spec.width / 2 });
      const [a, b] = [box(p), box(q)];
      return Math.min(...[a.f, a.r, b.f, b.r].map(([x, z]) => {
        const on = (c) => c.l * Math.abs(c.f[0] * x + c.f[1] * z) + c.w * Math.abs(c.r[0] * x + c.r[1] * z);
        return on(a) + on(b) - Math.abs((a.x - b.x) * x + (a.z - b.z) * z);
      }));
    };
    /** Car \`id\` of the village (or a Tesla of the game) standing at (x, z, yaw), as if it were parked there. */
    window.__stand = async (id, kind, x, z, yaw) => {
      let c = briel.cars.find((q) => q.id === id);
      const y = briel.world.groundAt(x, z, 50, 0.3).y;
      if (!c) c = briel.carCrashes.d.add({ id, kind, x, y, z, yaw, s: 0, driver: null });
      c.place(x, y, z, yaw);
      c.park = { x, y, z, yaw };
      while (!c.shown) await frame();
      for (let i = 0; i < 4; i++) await frame();
      return c.id;
    };
    /** The Tesla from \`back\` m away along its heading into what stands there, at \`v\` m/s; every frame of \`s\` seconds. */
    window.__ram = async ({ x, z, yaw, v, s = 6, ids, gas = 0 }) => {
      const list = ids.map((id) => briel.cars.find((q) => q.id === id));
      const y = briel.world.groundAt(x, z, 50, 0.3).y;
      window.__drive = { throttle: 0, brake: 0, steer: 0, handbrake: false };
      car.place(x, y, z, yaw);
      await frame();
      car.vx = -Math.sin(yaw) * v;
      car.vz = -Math.cos(yaw) * v;
      window.__drive.throttle = gas;
      const t0 = performance.now();
      const from = list.map((c) => ({ x: c.x, z: c.z, yaw: c.yaw }));
      const log = { v0: v, into: -9, jump: 0, jerk: 0, frames: 0, after: null, yawed: 0, spin: 0, hits: 0, rested: null };
      let was = list.map((c) => ({ x: c.x, z: c.z, yaw: c.yaw })), mine = { x: car.x, z: car.z, yaw: car.yaw }, t = 0, hit = 0;
      while (t < s) {
        const before = performance.now();
        await frame();
        const dt = Math.max(0.008, (performance.now() - before) / 1000);
        t = (performance.now() - t0) / 1000;
        log.frames++;
        list.forEach((c, i) => {
          log.into = Math.max(log.into, into(car, c));
          for (const [k, d] of list.entries()) if (k < i) log.into = Math.max(log.into, into(d, c));
          const d = Math.hypot(c.x - was[i].x, c.z - was[i].z);
          log.jump = Math.max(log.jump, d - 0.06 - 60 * dt);
          log.spin = Math.max(log.spin, Math.abs(angle(c.yaw - was[i].yaw)) / Math.max(dt, 1 / 60));
          was[i] = { x: c.x, z: c.z, yaw: c.yaw };
        });
        const moved = list.some((c, i) => Math.hypot(c.x - from[i].x, c.z - from[i].z) > 0.02);
        if (moved && !hit) hit = t;
        if (hit && log.after === null && t > hit + 0.1) log.after = Math.hypot(car.vx, car.vz);
        if (hit && t > hit + 0.6 && !log.yawed) log.yawed = angle(car.yaw - yaw);
        if (hit && log.rested === null && t > hit + 0.3 && !briel.carCrashes.loose.size) log.rested = t - hit;
        if (hit && t > hit + 0.7 && !gas) window.__drive = { throttle: 0, brake: Math.hypot(car.vx, car.vz) > 0.5 ? 1 : 0, steer: 0, handbrake: true };
        mine = { x: car.x, z: car.z, yaw: car.yaw };
      }
      const r = (n) => n === null ? null : Math.round(n * 100) / 100;
      return { ...Object.fromEntries(Object.entries(log).map(([k, n]) => [k, r(n)])), me: { ...mine, v: r(Math.hypot(car.vx, car.vz)) },
        moved: list.map((c, i) => r(Math.hypot(c.x - from[i].x, c.z - from[i].z))), along: list.map((c, i) => r(-(c.x - from[i].x) * Math.sin(yaw) - (c.z - from[i].z) * Math.cos(yaw))),
        turned: list.map((c, i) => r(angle(c.yaw - from[i].yaw))), shown: list.map((c) => c.shown && c.group.visible) };
    };
  })()`);
  // A straight road out in the fields (tools/dev/drive.mjs).
  const road = { x: 636.6, z: 142.6, dx: 668.9 - 636.6, dz: 355.8 - 142.6 };
  const len = Math.hypot(road.dx, road.dz), [ux, uz] = [road.dx / len, road.dz / len];
  const yaw = Math.atan2(-ux, -uz);
  const spot = (a, side = 0) => ({ x: road.x + ux * a - uz * side, z: road.z + uz * a + ux * side });
  const KIND = { hatch: ['sp0', 'hatch-b3261e'], estate: ['sp1', 'estate-2b3c5a'], van: ['sp2', 'van-eceeef'], tesla: ['model3', null] };
  const ids = [];
  /** One crash: \`target\` standing 60 m down the road turned \`turn\`, the Tesla at \`v\` m/s, \`side\` m off its middle. */
  const crash = async (name, { target = 'hatch', turn = 0, v = 10, side = 0, s = 6, gas = 0, row = 0 }) => {
    if (o.only && !name.includes(o.only)) return null;
    for (const [id] of Object.values(KIND)) await run(`(() => { const c = briel.cars.find((q) => q.id === '${id}'); if (c && c !== briel.currentCar()) c.place(0, 0, -60 - ${ids.length}, 0); })()`);
    const at = spot(60);
    const [id, kind] = KIND[target];
    const list = [await run(`__stand('${id}', ${JSON.stringify(kind)}, ${at.x}, ${at.z}, ${yaw + turn})`)];
    for (let i = 1; i <= row; i++) {
      const p = spot(60 + i * 5.1);
      const [rid, rkind] = Object.values(KIND)[i];
      list.push(await run(`__stand('${rid}', ${JSON.stringify(rkind)}, ${p.x}, ${p.z}, ${yaw})`));
    }
    const from = spot(60 - 5.2 - Math.max(0.4, v * 0.5), side);
    const r = await run(`__ram(${JSON.stringify({ ...from, yaw, v, s, ids: list, gas })})`);
    console.log(`${name}: ${JSON.stringify(r)}`);
    check(r.into < 0.12, `${name}: never in each other`, `${r.into} m at most`);
    check(r.jump <= 0, `${name}: no jump`, `${r.jump}`);
    check(r.shown.every(Boolean), `${name}: drawn`);
    await shot(name);
    return r;
  };
  const rear = await crash('hatch-rear-36kmh', { v: 10 });
  const van = await crash('van-rear-36kmh', { target: 'van', v: 10 });
  if (rear && van) {
    check(rear.along[0] > 2 && rear.along[0] < 16, 'a small car slides metres on', `${rear.along[0]} m`);
    check(van.along[0] < rear.along[0] * 0.75, 'a van less far', `${van.along[0]} m`);
    check(van.after < rear.after, 'and it costs you more speed', `${van.after} against ${rear.after} m/s left of 10`);
  }
  const touch = await crash('hatch-touch-4kmh', { v: 1.2, s: 4 });
  if (touch) check(touch.moved[0] > 0.005 && touch.moved[0] < 0.8, 'a light touch only nudges it', `${touch.moved[0]} m`);
  const corner = await crash('hatch-corner-50kmh', { v: 14, side: 1.1 });
  if (corner) check(Math.abs(corner.turned[0]) > 0.2 && Math.abs(corner.yawed) > 0.04, 'off the middle both turn', `it ${corner.turned[0]} rad, you ${corner.yawed}`);
  await crash('estate-side-50kmh', { target: 'estate', turn: Math.PI / 2, v: 14 });
  await crash('tesla-rear-36kmh', { target: 'tesla', v: 10 });
  const fast = await crash('hatch-rear-150kmh', { v: 42, s: 8 });
  if (fast) check(fast.moved[0] > 15, 'at full speed too, no going through', `${fast.moved[0]} m`);
  const push = await crash('hatch-pushed-along', { v: 2, gas: 0.5, s: 4 });
  if (push) check(push.moved[0] > 4, 'kept on the throttle you push it along', `${push.moved[0]} m`);
  const row = await crash('row-of-three-50kmh', { v: 14, row: 2, s: 8 });
  if (row) check(row.moved.every((m) => m > 0.3), 'the first knocks on the next', row.moved.join(', '));

  // A strip of one crash over time, from the side of the road: a small car's corner hit at 50 km/h, drawn by the game itself
  // (each picture copied off its canvas right after the frame), with the time under each.
  if (o.out && (!o.only || 'strip'.includes(o.only))) {
    for (const [id] of Object.values(KIND)) await run(`(() => { const c = briel.cars.find((q) => q.id === '${id}'); if (c && c !== briel.currentCar()) c.place(0, 0, -60, 0); })()`);
    const at = spot(60), eye = spot(62, 8), look = spot(62);
    const id = await run(`__stand('sp0', 'hatch-b3261e', ${at.x}, ${at.z}, ${yaw})`);
    const from = spot(60 - 12, 1);
    await run(`(() => {
      const cam = briel.three.composer.passes.find((p) => p.camera && p.scene === briel.three.scene).camera, up = cam.updateMatrixWorld, y = briel.world.groundAt(${at.x}, ${at.z}, 50, 0.3).y;
      cam.updateMatrixWorld = function (f) { cam.position.set(${eye.x}, y + 3.6, ${eye.z}); cam.lookAt(${look.x}, y + 0.5, ${look.z}); return up.call(this, f); };
      const gl = briel.three.renderer.domElement, c = briel.cars.find((q) => q.id === '${id}'), start = { x: c.x, z: c.z };
      const W = 640, H = 360, when = [-0.25, 0.02, 0.2, 0.5, 1, 2.2], strip = document.createElement('canvas');
      strip.width = W * 3; strip.height = (H + 34) * 2;
      const g = strip.getContext('2d');
      g.fillStyle = '#111'; g.fillRect(0, 0, strip.width, strip.height);
      let hit = 0, k = 0;
      const keep = document.createElement('canvas'); keep.width = W; keep.height = H;
      const put = (src, t) => { const x = (k % 3) * W, y0 = Math.floor(k / 3) * (H + 34); g.drawImage(src, x, y0, W, H); g.fillStyle = '#fff'; g.font = '20px sans-serif'; g.fillText(t < 0 ? 'the moment before' : t.toFixed(2) + ' s after, the car ' + Math.hypot(c.x - start.x, c.z - start.z).toFixed(1) + ' m on, you at ' + Math.round(Math.hypot(briel.currentCar().vx, briel.currentCar().vz) * 3.6) + ' km/h', x + 10, y0 + H + 24); k++; };
      window.__strip = null;
      const see = () => {
        const now = performance.now();
        if (!hit && Math.hypot(c.x - start.x, c.z - start.z) > 0.01) { hit = now; put(keep, -1); }
        if (!hit) keep.getContext('2d').drawImage(gl, 0, 0, W, H);
        else if (k < when.length && (now - hit) / 1000 >= when[k]) put(gl, (now - hit) / 1000);
        if (k < when.length) return requestAnimationFrame(see);
        cam.updateMatrixWorld = up;
        window.__strip = strip.toDataURL('image/jpeg', 0.9);
      };
      requestAnimationFrame(see);
    })()`);
    await run(`__ram(${JSON.stringify({ ...from, yaw, v: 14, s: 5, ids: [id] })})`);
    const url = await run('window.__strip');
    check(!!url, 'the strip of a crash');
    if (url) writeFileSync(join(o.out, 'crash-strip.jpg'), Buffer.from(url.split(',')[1], 'base64'));
  }

  // One of the traffic: the Tesla put across its way ahead of it, then driven at it head on.
  if (!o.only || 'traffic'.includes(o.only)) {
    const hit = await run(`(async () => {
      window.__traffic = true;
      const car = briel.currentCar(), T = briel.roadLife.traffic;
      for (let tries = 0; tries < 400; tries++) {
        for (let n = 0; n < T.moverCount; n++) {
          const c = T.mover(n);
          if (!c || c.v < 5) continue;
          const f = [-Math.sin(c.yaw), -Math.cos(c.yaw)];
          const x = c.x + f[0] * 24, z = c.z + f[1] * 24, yaw = c.yaw + Math.PI;
          const y = briel.world.groundAt(x, z, c.y + 2, 0.3).y;
          if (Math.abs(y - c.y) > 1 || !briel.world.boxFree(x, z, yaw, 8, 1.2, y + 0.4, y + 1.5)) continue;
          car.place(x, y, z, yaw);
          window.__drive = { throttle: 0.2, brake: 0, steer: 0, handbrake: false };
          car.vx = -Math.sin(yaw) * 11; car.vz = -Math.cos(yaw) * 11;
          const v0 = c.v, id = 'st' + n;
          for (let i = 0; i < 400; i++) {
            await __frame();
            const it = briel.cars.find((q) => q.id === id);
            if (!it) continue;
            window.__drive = { throttle: 0, brake: 0, steer: 0, handbrake: true };
            const at = { x: it.x, z: it.z }, t0 = performance.now();
            const left = [];
            while (performance.now() - t0 < 7000) { await __frame(); left.push(briel.jacks.leavers.length + ':' + briel.jacks.runners.length); }
            return { id, v0, slid: Math.hypot(it.x - at.x, it.z - at.z), shown: it.shown && it.group.visible, mover: !!T.mover(n), people: [...new Set(left)], me: Math.hypot(car.vx, car.vz) };
          }
          break;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      return null;
    })()`);
    console.log('traffic:', JSON.stringify(hit));
    check(!!hit && hit.shown && !hit.mover, 'a car of the traffic run into becomes a car of the game, drawn once');
    check(!!hit && hit.people.includes('1:0') && hit.people.some((p) => p.endsWith(':1')), 'its driver gets out and is off');
    await shot('traffic');
  }
  const bad = b.logs.filter((l) => /^(error|exception)/.test(l) && !/favicon|Failed to load resource/.test(l));
  check(!bad.length, 'no console errors', bad.slice(0, 3).join(' | ').slice(0, 400));
} catch (e) {
  check(false, 'the run', e.stack);
} finally {
  b.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exitCode = failed ? 1 : 0;
