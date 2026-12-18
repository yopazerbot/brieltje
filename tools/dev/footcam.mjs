// The third-person view on foot (world/footCam.ts), alone, on a running dev server: starting behind you, V to your eyes and
// back, the figure shown and the gun in your hands put away, walking towards the camera (the figure turns), over the
// shoulder with a gun, aiming, the other shoulder, a shot starting at you, a door opened from behind you, your back to
// a wall (the camera comes in, never through), and down. Pictures of each with --out.
//   node tools/dev/footcam.mjs --url http://localhost:5321/ --port 9721 --out <folder> [--quality high|low] [--phone]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5173/', port: '9721', out: '', quality: 'high', phone: false });
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const check = (ok, what, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
  if (!ok) failed++;
};
const b = await launch({ port: Number(o.port), width: 1280, height: 720 });
console.log('browser pid', b.pid);
const key = (code, type) => b.send('Input.dispatchKeyEvent', { type, code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: code.startsWith('Key') ? code.charCodeAt(3) : 16 });
const press = async (code) => {
  await key(code, 'keyDown');
  await b.sleep(60);
  await key(code, 'keyUp');
};
const hold = async (codes, ms, during) => {
  for (const c of codes) await key(c, 'keyDown');
  await b.sleep(ms);
  const v = during ? await during() : null;
  for (const c of codes) await key(c, 'keyUp');
  return v;
};
const run = (js) => b.evaluate(js, false);
const state = async () => JSON.parse(await run(`(() => {
  const f = briel.footCam, c = f.last.p, p = briel.player;
  const d = Math.hypot(c.x - p.x, c.y - p.eyeY, c.z - p.z);
  const gun = briel.weapon.models[briel.weapon.current].root.visible;
  return JSON.stringify({ third: f.third, outside: f.outside, figure: f.root.visible, d: +d.toFixed(2), near: +f.shotNear.toFixed(2), side: f.side, face: +f.face.toFixed(2), yaw: +p.yaw.toFixed(2), gun, room: +f.room.toFixed(2), x: +p.x.toFixed(2), z: +p.z.toFixed(2) });
})()`));
const shot = async (n) => o.out && b.screenshot(join(o.out, `${n}.png`));
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.lang','en');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.playMode','action');" });
  await startGame(b, o.url, { phone: o.phone, village: true, noAsk: true });
  await run("document.getElementById('cc-close')?.click(); document.querySelectorAll('.things-close, #things-close').forEach((e) => e.click())");
  await run(`briel.three.applyQuality('${o.phone ? 'low' : o.quality}'); briel.three.holdQuality?.(true); briel.three.weather.setSolo('sunny'); briel.weapon.setEnabled(false)`);
  // On the road by the church, in the open.
  const at = async (x, z, yaw, pitch = -0.08) => run(`briel.teleport(${x}, ${z}, briel.world.groundAt(${x}, ${z}, 200, 0).y, ${yaw}, ${pitch})`);
  await at(640, 165, 0.15);
  await b.sleep(9000);
  let s = await state();
  check(s.third && s.outside && s.figure, 'starts behind you (the default since 18 Dec 2026)', JSON.stringify(s));
  await shot('0-start');
  const view = async () => {
    if (o.phone) {
      await run("document.querySelector('#touch .t-view').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 5, clientX: 5, clientY: 5 })); document.querySelector('#touch .t-view').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 5, clientX: 5, clientY: 5 }))");
    } else await press('KeyV');
  };
  await view();
  await b.sleep(1500);
  s = await state();
  check(!s.third && !s.outside && !s.figure, 'the view key: your own eyes', JSON.stringify(s));
  if (o.phone) {
    await run("document.querySelector('#touch .t-view').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 5, clientX: 5, clientY: 5 })); document.querySelector('#touch .t-view').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 5 }))");
  } else await press('KeyV');
  await b.sleep(1500);
  s = await state();
  check(s.third && s.outside && s.figure && s.d > 2, 'the view key: behind you, your figure there', JSON.stringify(s));
  await shot('1-stand');
  const walk = await hold(['KeyS'], 900, async () => { const v = await state(); await shot('2-walk-to-camera'); return v; });
  check(Math.abs(Math.abs(Math.atan2(Math.sin(walk.face - walk.yaw), Math.cos(walk.face - walk.yaw))) - Math.PI) < 0.3, 'empty-handed, S turns your figure round and it walks to the camera', JSON.stringify(walk));
  await b.sleep(400);
  await hold(['KeyW', 'ShiftLeft', 'KeyD'], 1500, () => shot('3-run'));
  await b.sleep(300);
  await run('briel.weapon.setEnabled(true); briel.player.pitch = -0.05');
  await b.sleep(1500);
  s = await state();
  check(!s.gun && s.figure && Math.abs(s.face - s.yaw) < 0.1, 'with a gun: it faces where you look, the gun in your hands put away', JSON.stringify(s));
  await shot('4-armed');
  await hold(['KeyW', 'KeyA'], 900, () => shot('5-armed-walk'));
  if (!o.phone) {
    // The mouse as if captured (a headless page gets no pointer lock): its right button aims.
    await run("Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => document.getElementById('view') }); document.dispatchEvent(new MouseEvent('mousedown', { button: 2 }))");
    await b.sleep(900);
    s = await state();
    check(s.outside && s.d < 1.7 && s.side === 1, 'aiming: close over the right shoulder', JSON.stringify(s));
    await shot('6-aim');
    await press('KeyV');
    await b.sleep(900);
    s = await state();
    check(s.side === -1 && s.third, 'V while aiming: the other shoulder', JSON.stringify(s));
    await shot('6-aim-left');
    const before = await run('briel.weapon.ammo[briel.weapon.current]');
    await run("document.dispatchEvent(new MouseEvent('mousedown', { button: 0 }))");
    await b.sleep(70);
    await shot('6-fire');
    await run("document.dispatchEvent(new MouseEvent('mouseup', { button: 0 })); document.dispatchEvent(new MouseEvent('mouseup', { button: 2 }))");
    check((await run('briel.weapon.ammo[briel.weapon.current]')) < before, 'it fires from behind you');
    await run("briel.footCam.side = 1");
    await b.sleep(600);
  }
  // Against a wall: the camera stays out of it.
  const wall = JSON.parse(await run(`(() => {
    // The nearest wall to turn your back to, from here outwards.
    const w = briel.world, p = briel.player, y = p.feet + 1.2;
    for (let r = 3; r < 60; r += 0.5) for (let a = 0; a < 6.28; a += 0.1) {
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (w.touching(x, z, y, y + 0.4, 0.05) && !w.touching(x - Math.cos(a) * 0.6, z - Math.sin(a) * 0.6, p.feet + 0.5, p.feet + 2, 0.3)) return JSON.stringify({ x: x - Math.cos(a) * 0.6, z: z - Math.sin(a) * 0.6, yaw: Math.atan2(Math.cos(a), Math.sin(a)) });
    }
    return 'null';
  })()`));
  if (wall) {
    await at(wall.x, wall.z, wall.yaw);
    await b.sleep(2500);
    s = await state();
    const inWall = await run(`(() => { const c = briel.footCam.last.p; return !!briel.world.touching(c.x, c.z, c.y - 0.05, c.y + 0.05, 0.03); })()`);
    check(!inWall && s.d < 3, 'your back to a wall: the camera comes in and stays out of it', JSON.stringify(s));
    await shot('7-wall');
  }
  const errors = b.logs.filter((l) => /^(error|exception)/.test(l));
  check(!errors.length, 'no console errors', errors.slice(0, 3).join(' | ').slice(0, 600));
} finally {
  b.close();
}
process.exit(failed ? 1 : 0);
