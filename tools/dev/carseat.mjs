// The view from behind the wheel (web/src/world/carCockpit.ts) on a running dev server: V in both Teslas and in a parked
// hatchback, estate and van, alone, with pictures ahead, down at the wheel, to the sides and up, and what was fitted in each.
//   node tools/dev/carseat.mjs --url http://localhost:5321/ --port 9731 --out <folder> [--which teslas|street|all] [--quality high]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5173/', port: '9731', out: '.', which: 'all', quality: 'high' });
mkdirSync(o.out, { recursive: true });
const which = o.which;
const b = await launch({ port: Number(o.port), width: 1600, height: 900 }); const ev = (s, w = false) => b.evaluate(s, w);
const key = (code) => ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'${code}',key:'${code.slice(3).toLowerCase()}',bubbles:true}));setTimeout(()=>window.dispatchEvent(new KeyboardEvent('keyup',{code:'${code}',bubbles:true})),60)`);
const shot = async (n) => { await b.screenshot(join(o.out, `${n}.png`)); };
const set = async (n, yaw, pitch, wheel = null) => {
  await ev(`(()=>{const k=briel.cockpit; k.yaw=${yaw}; k.pitch=${pitch}; k.idle=-99; const c=briel.currentCar(); ${wheel === null ? '' : `Object.defineProperty(c,'wheelTurn',{configurable:true,writable:true,value:${wheel}});`}})()`);
  await b.sleep(450); await shot(n);
};
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.lang','en');localStorage.setItem('briel.playMode','explore');localStorage.setItem('briel.graphics','${o.quality}');localStorage.setItem('briel.spawn','house');` });
  await startGame(b, o.url, { village: true, noAsk: true }); await b.sleep(2500);
  await ev(`briel.three.holdQuality?.(true); briel.three.weather.setSolo('sunny')`);
  const views = async (n) => {
    await key('KeyV'); await b.sleep(900);
    console.log(n, await ev(`(()=>{const k=briel.cockpit;const c=briel.currentCar();return JSON.stringify({model:c.spec.model,on:k.on,inside:c.inside,fitted:k.fitted.length,wheel:k.fitted.filter(f=>f.split).map(f=>f.obj.userData.part+':'+f.split.turn.length/3),dash:!!k.dash,lines:k.lines.length})})()`));
    await set(`${n}_ahead`, 0, 0); await set(`${n}_down`, 0, -0.45); await set(`${n}_side`, 1.2, 0); await set(`${n}_right`, -0.9, -0.1); await set(`${n}_up`, 0, 0.6);
    await key('KeyV'); await b.sleep(500); await shot(`${n}_back`);
    await ev(`briel.getOut?.()`); await b.sleep(1500);
  };
  if (which !== 'street') for (const i of [0, 1]) {
    await ev(`(()=>{const c=briel.cars[${i}]; briel.teleport(c.x+Math.cos(c.yaw)*-1.8,c.z-Math.sin(c.yaw)*-1.8,briel.world.groundAt(c.x,c.z,200,0).y+0.1,0,0)})()`); await b.sleep(2000);
    await ev(`briel.getIn()`); await b.sleep(2500);
    await views(`t${i}`);
  }
  if (which !== 'teslas') {
    await ev(`briel.teleport(640,165,briel.world.groundAt(640,165,200,0).y,0.15,0)`);
    for (let i=0;i<60 && !(await ev('briel.roadLife.traffic.moverCount > 0'));i++) await b.sleep(500);
    for (const [k, name] of ['hatch', 'estate', 'van'].entries()) {
      const p = JSON.parse(await ev(`JSON.stringify((() => { const t = briel.roadLife.traffic, w = briel.world;
      for (const [n, c] of t.parked.entries()) { if (c.kind !== ${k} || c.out) continue;
        const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw); const x = c.x + fz * 1.75, z = c.z - fx * 1.75; let free = true;
        for (let d = 4.2; d < 14 && free; d += 1) if (w.touching(c.x + fx * d, c.z + fz * d, c.y + 0.4, c.y + 2, 1.1)) free = false;
        for (let d = 1.5; d < 4 && free; d += 0.5) if (w.touching(c.x + fz * d, c.z - fx * d, c.y + 0.4, c.y + 2, 0.4)) free = false;
        if (free) return { n, x, z, yaw: c.yaw }; } return null; })())`));
      if (!p) { console.log('no', name); continue; }
      await ev(`briel.teleport(${p.x},${p.z},briel.world.groundAt(${p.x},${p.z},200,0).y,${p.yaw - Math.PI / 2},-0.1)`); await b.sleep(k ? 3500 : 7000);
      await key('KeyE'); await b.sleep(3000);
      await views(name);
    }
  }
  console.log('errors', b.logs.filter((l) => /^(error|exception)/i.test(l)).slice(0, 4).join('|').slice(0, 700) || 'none');
} finally { b.close(); }
