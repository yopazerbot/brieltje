// The village's everyday cars as cars you take (src/streetRide.ts, world/carJack.ts), alone, on a running dev server: a
// parked hatchback, estate and van got into, driven and left; one of the traffic stopped, its driver pulled out and it
// driven off, with pictures of every part of that when --out is given.
//   node tools/dev/streetcars.mjs --url http://localhost:5321/ --port 9731 --out <folder> [--quality high|low] [--phone]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5173/', port: '9731', out: '', quality: 'high', phone: false });
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const check = (ok, what, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
  if (!ok) failed++;
};
const b = await launch({ port: Number(o.port), width: 1280, height: 720 });
console.log('browser pid', b.pid);
const key = (code, type) => b.send('Input.dispatchKeyEvent', { type, code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: code.charCodeAt(3) });
const press = async (code) => {
  await key(code, 'keyDown');
  await b.sleep(60);
  await key(code, 'keyUp');
};
const run = (js) => b.evaluate(js, false);
const json = async (js) => JSON.parse(await run(`JSON.stringify(${js})`));
const shot = async (n) => o.out && b.screenshot(join(o.out, `${n}.png`));
const until = async (js, ms, step = 50) => {
  for (let t = 0; t < ms; t += step) {
    if (await run(js)) return true;
    await b.sleep(step);
  }
  return false;
};
const prompt = () => run("[...document.querySelectorAll('#prompt, .prompt')].map((e) => e.textContent).join(' ').trim()");
const mine = () => json('(() => { const c = briel.jacks && briel.three && briel.cars.find((x) => x.id === window.__id); return c ? { id: c.id, kind: c.kind, x: c.x, z: c.z, y: c.y, speed: c.speed, shown: c.shown, door: c.doorAt } : null; })()');
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.lang','en');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.playMode','action');" });
  await startGame(b, o.url, { phone: o.phone, village: true, noAsk: true });
  await run("document.getElementById('cc-close')?.click(); document.querySelectorAll('.things-close, #things-close').forEach((e) => e.click())");
  await run(`briel.three.applyQuality('${o.phone ? 'low' : o.quality}'); briel.three.holdQuality?.(true); briel.three.weather.setSolo('sunny'); briel.weapon.setEnabled(false)`);
  const at = async (x, z, yaw, pitch = -0.1) => run(`briel.teleport(${x}, ${z}, briel.world.groundAt(${x}, ${z}, 200, 0).y, ${yaw}, ${pitch})`);
  await at(640, 165, 0.15);
  await until('briel.roadLife.traffic.moverCount > 0', 60000, 500);

  // ---- The parked ones.
  for (const [k, name] of ['hatch', 'estate', 'van'].entries()) {
    const p = await json(`(() => { const t = briel.roadLife.traffic, w = briel.world;
      for (const [n, c] of t.parked.entries()) {
        if (c.kind !== ${k}) continue;
        const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
        const x = c.x + fz * 1.75, z = c.z - fx * 1.75;
        let free = true;
        for (let d = 4.2; d < 22 && free; d += 1) if (w.touching(c.x + fx * d, c.z + fz * d, c.y + 0.4, c.y + 2, 1.1)) free = false;
        for (let d = 1.5; d < 6 && free; d += 0.5) if (w.touching(c.x + fz * d, c.z - fx * d, c.y + 0.4, c.y + 2, 0.4)) free = false;
        if (free) return { n, x, z, yaw: c.yaw, cx: c.x, cz: c.z };
      } return null; })()`);
    if (!p) { check(false, `a free parked ${name}`); continue; }
    await at(p.x, p.z, p.yaw - Math.PI / 2);
    await b.sleep(k ? 5000 : 9000);
    const words = await prompt();
    check(/Drive the/.test(words), `${name}: the prompt`, words);
    await shot(`${name}-1-beside`);
    await run(`window.__id = 'sp${p.n}'`);
    await press('KeyE');
    await b.sleep(380);
    await shot(`${name}-2-door`);
    await b.sleep(1500);
    let c = await mine();
    check(!!c?.shown && Math.hypot(c.x - p.cx, c.z - p.cz) < 0.1, `${name}: it is yours, where it stood`, JSON.stringify(c));
    check(await run(`briel.roadLife.traffic.parked[${p.n}].out`), `${name}: the parked one is gone from the drive`);
    await shot(`${name}-3-in`);
    console.log('     seat', JSON.stringify(await json(`briel.carPeople.report(briel.cars.find((x) => x.id === window.__id)).map(({ pokes, checked, headRoom, top, wristGap, ankleGap, hips, where }) => ({ pokes, checked, headRoom, top, wristGap, ankleGap, hips, where }))`)));
    await key('KeyW', 'keyDown');
    await b.sleep(1700);
    c = await mine();
    check(c.speed > 3, `${name}: it drives`, `${c.speed.toFixed(1)} m/s`);
    await shot(`${name}-4-drive`);
    await key('KeyW', 'keyUp');
    await key('KeyS', 'keyDown');
    await b.sleep(1300);
    await key('KeyS', 'keyUp');
    await b.sleep(500);
    await press('KeyE');
    await b.sleep(420);
    await shot(`${name}-5-out`);
    await b.sleep(800);
    check(!(await run('briel.jacks.mine(briel.cars[0])')) && (await run(`briel.cars.some((x) => x.id === window.__id)`)), `${name}: left standing there`);
  }

  // ---- One of the traffic: stand where it comes, let it stop, take it.
  for (const round of ['a', 'b']) {
    const m = await json(`(() => { const t = briel.roadLife.traffic;
      for (let n = ${round === 'a' ? 0 : 1}; n < t.moverCount; n++) { const c = t.mover(n); if (c && c.v > 2) { const p = t.stopsAt('st' + n, 26); return { n, ...p }; } } return null; })()`);
    if (!m) { check(false, 'a car driving somewhere'); continue; }
    await run(`window.__id = 'st${m.n}'`);
    // Beside its lane (a) or in front of it (b: it stops for you).
    const side = 0;
    const spot = { x: m.x + Math.cos(m.yaw) * -side, z: m.z + Math.sin(m.yaw) * side };
    await at(spot.x, spot.z, m.yaw + Math.PI, -0.05);
    const there = await until(`(() => { const c = briel.roadLife.traffic.mover(${m.n}); return c && Math.hypot(c.x - ${spot.x}, c.z - ${spot.z}) < 5.6 && c.v < 0.4; })()`, 15000, 30);
    check(there, `${round}: it comes by`);
    await shot(`jack-${round}-0-before`);
    {
      // To its nose's corner, within reach: the driver's side (b), the other one (a).
      await run(`(() => { const c = briel.roadLife.traffic.mover(${m.n}); const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw); const x = c.x + fx * 2.9 - fz * ${round === 'a' ? 0.9 : -0.6}, z = c.z + fz * 2.9 + fx * ${round === 'a' ? 0.9 : -0.6}; briel.teleport(x, z, briel.world.groundAt(x, z, 200, 0).y, c.yaw + Math.PI, -0.1); })()`);
      await b.sleep(500);
    }
    const words = await prompt();
    await press('KeyE');
    const on = await until('briel.jacks.scenes.size > 0', 800, 20);
    check(on, `${round}: it is stopped`, words);
    if (!on) continue;
    const t = await json('[...briel.jacks.scenes.values()][0].times');
    for (const [n, ms] of [['1-run', t.stop * 0.6], ['2-door', t.open - 60], ['3-grab', t.open + 260], ['4-pull', t.open + 520], ['5-out', t.out - 120], ['6-in', t.out + 250], ['7-shut', t.in - 80]]) {
      await until(`(() => { const s = [...briel.jacks.scenes.values()][0]; return !s || s.t * 1000 >= ${ms}; })()`, 6000, 15);
      await shot(`jack-${round}-${n}`);
    }
    await until('briel.jacks.scenes.size === 0', 4000);
    await b.sleep(700);
    await shot(`jack-${round}-8-yours`);
    await key('KeyW', 'keyDown');
    await b.sleep(1800);
    const c = await mine();
    check(c?.speed > 3, `${round}: you drive it off`, JSON.stringify(c));
    await shot(`jack-${round}-9-off`);
    await key('KeyW', 'keyUp');
    check(await run(`briel.roadLife.traffic.mover(${m.n}) === null`), `${round}: the traffic drives without it`);
    await key('KeyS', 'keyDown');
    await b.sleep(1500);
    await key('KeyS', 'keyUp');
    await b.sleep(400);
    await press('KeyE');
    await b.sleep(900);
  }
  const errors = b.logs.filter((l) => /^(error|exception)/.test(l));
  check(!errors.length, 'no console errors', errors.slice(0, 3).join(' | ').slice(0, 800));
} finally {
  b.close();
}
process.exit(failed ? 1 : 0);
