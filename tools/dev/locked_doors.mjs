// Every outside door of every code-locked home (web/shared/homes.mjs), as a visitor without a code meets it: 1.1 m in front of
// it, looking at it, the line at the bottom asks for the code and the key opens the card to type it in; in your own eyes and
// filmed from behind. (For weeks most of them did neither: the lump that stands in for a home's inside reached out of the door's
// recess and counted as a wall, and the admin, whose homes are all open, never saw it.)
//
//   node tools/dev/locked_doors.mjs --url http://localhost:5200/ [--port 9442] [--shot <folder>] [--homes friends_house,...]
//
// Needs a page with window.briel (the dev server, or a build made with NODE_ENV=development). Exits 1 when a door does not ask.
import { launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5200/', port: '9442', shot: '', homes: '' });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const b = await launch({ port: Number(o.port), width: 960, height: 560 });
console.log('browser PID:', b.pid);
const key = async (k, code, n) => {
  for (const type of ['keyDown', 'keyUp']) {
    await b.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: n });
    await b.sleep(120);
  }
};
const line = "(() => { const p = document.getElementById('prompt'); return p.offsetParent && getComputedStyle(p).visibility !== 'hidden' && getComputedStyle(p).opacity > 0.1 ? p.innerText.replace(/\\s+/g, ' ').trim() : ''; })()";
try {
  await startGame(b, o.url, { village: true, noAsk: true });
  const doors = await b.evaluate(`(() => {
    const D = briel.doors, out = [];
    for (const d of D.doors) {
      const home = D.lockedHome(d.spec.id), i = d.spec.panels.findIndex((p) => p.outside);
      if (!home || i < 0) continue;
      const p = d.panels[i], s = d.spec.panels[i].outside, x = (p.a.x + p.b.x) / 2, z = (p.a.y + p.b.y) / 2;
      out.push({ id: d.spec.id, home, at: [x, z], n: [p.normal.x * s, p.normal.y * s], y: d.spec.y0 });
    }
    return out;
  })()`);
  const list = doors.filter((d) => !o.homes || o.homes.split(',').includes(d.home));
  ok('outside doors of locked homes', list.length > 0, `${list.length} of ${new Set(list.map((d) => d.home)).size} homes`);
  await b.sleep(4000);
  for (const third of [false, true]) {
    await b.evaluate(`briel.footCam.third = ${third}`);
    for (const d of list) {
      const [x, z] = [d.at[0] + d.n[0] * 1.1, d.at[1] + d.n[1] * 1.1];
      await b.evaluate(`briel.teleport(${x}, ${z}, ${d.y + 0.1}, ${Math.atan2(d.n[0], d.n[1])}, 0)`);
      let said = '';
      for (let i = 0; i < 24 && !/code/i.test(said); i++) (await b.sleep(250), (said = await b.evaluate(line)));
      await key('e', 'KeyE', 69);
      let card = false;
      for (let i = 0; i < 8 && !card; i++) (await b.sleep(150), (card = await b.evaluate("!document.getElementById('home-code').classList.contains('hidden')")));
      if (o.shot) await b.screenshot(`${o.shot}/${third ? 'behind' : 'eyes'}_${d.id}.png`);
      ok(`${d.home} ${d.id}, ${third ? 'from behind' : 'own eyes'}: asks for the code`, /code/i.test(said) && card, `"${said}" ${card ? 'card' : 'NO CARD'}`);
      await b.evaluate('briel.homeCard.close(true)');
    }
  }
} finally {
  await b.close();
}
console.log(failed ? `${failed} FAILED` : 'all doors ask');
process.exit(failed ? 1 : 0);
