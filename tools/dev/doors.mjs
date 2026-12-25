// Doors as a player meets them, on foot at home and in the café at the church: the line at the bottom of the screen says
// what the key does, the key opens it, and it is heard; somebody else's door behind you is heard too, one a zombie shoves
// open the loudest. (For a day no door had its line: the line by a trampoline or a bench, empty with none near, took its place.)
//
//   node tools/dev/doors.mjs [--url http://localhost:5200/] [--port 9441] [--preset low]
//
// Needs a page with window.briel (the dev server, or a build made with NODE_ENV=development). Exits 1 when a check fails.
import { gameTime, launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5200/', port: '9441', preset: 'low' });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const b = await launch({ port: Number(o.port), width: 960, height: 560, extra: ['--autoplay-policy=no-user-gesture-required'] });
console.log('browser PID:', b.pid);
try {
  // Every sound the page starts, with its time and its gain on the way out (0 is one that can't be heard).
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    localStorage.setItem('briel.lang', 'en'); localStorage.setItem('briel.playMode', 'action'); localStorage.setItem('briel.graphics', '${o.preset}'); localStorage.setItem('briel.spawn', 'house');
    window.__started = []; { const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (when, ...rest) { __started.push(/hands/.test(new Error().stack)); return start.call(this, when, ...rest); }; }` });
  await startGame(b, o.url, { village: true, noAsk: true });
  await b.waitFor('briel.player.chute === null', 40000);
  const time = await gameTime(b);
  await b.evaluate(`(() => {
    window.__door = (id) => briel.doors.doors.find((d) => d.spec.id === id);
    window.__stand = (id, m) => {
      const d = __door(id), p = d.panels.find((q) => q.swing || q.lift || q.slide.length() > 0) ?? d.panels[0], x0 = (p.a.x + p.b.x) / 2, z0 = (p.a.y + p.b.y) / 2, x = x0 + p.normal.x * m, z = z0 + p.normal.y * m;
      briel.teleport(x, z, briel.world.groundAt(x, z, d.spec.y0 + 0.6, 0.2).y, Math.atan2(-(x0 - x), -(z0 - z)), -0.05);
    };
    briel.hold({});
  })()`);
  const line = () => b.evaluate(`document.getElementById('prompt')?.textContent ?? ''`);
  const quiet = (id, open) => b.evaluate(`briel.doors.set('${id}', ${open}, 1, 'quiet')`);
  const heard = async (act, s) => {
    await b.evaluate(`__started.length = 0; ${act}; void 0`);
    await time.pass(s);
    return b.evaluate('__started.filter(Boolean).length');
  };
  const press = 'requestAnimationFrame(() => { briel.hold({ usePressed: true }); requestAnimationFrame(() => briel.hold({})); })';
  const own = async (id) => {
    await quiet(id, false);
    await time.pass(0.9);
    let said = '';
    for (const m of [1.2, -1.2]) {
      await b.evaluate(`__stand('${id}', ${m})`);
      await time.pass(0.3);
      await time.until(`/Open/.test(document.getElementById('prompt')?.textContent ?? '')`, 1.5);
      if (/Open/.test((said = await line()))) break;
    }
    ok(`${id}: the line says what the key does`, /Open/.test(said), `"${said}"`);
    const opens = await heard(press, 1.3);
    const s = await b.evaluate(`(() => { const d = __door('${id}'); return { open: +d.open.toFixed(2), target: d.target }; })()`);
    ok(`${id}: E opens it`, s.target === 1 && s.open > 0.9, JSON.stringify(s));
    ok(`${id}: opening it is heard`, opens > 0, `${opens} sounds`);
  };
  let home = '';
  for (const m of [-1.2, 1.2]) { // (its outside: from within, where a guest has no business, it says nothing)
    await b.evaluate(`__stand('house-out-2', ${m})`);
    await time.pass(0.9);
    if ((home = await line())) break;
  }
  ok('the home, locked for a guest: the line says what the key does', /Open|access code/.test(home), `"${home}"`);
  await b.evaluate(`briel.travel('church')`);
  await b.waitFor(`!!__door('keet-toilets')`, 120000);
  await time.pass(2.5);
  for (const id of ['keet-front', 'keet-toilets']) await own(id);
  // Somebody else's, as a message sets it, and one a zombie shoves open.
  for (const [by, m] of [['other', 5], ['zombie', 12]]) {
    await quiet('keet-front', false);
    await b.evaluate(`__stand('keet-front', ${m})`);
    await time.pass(1.2);
    const n = await heard(`briel.doors.set('keet-front', true, 1, '${by}')`, 1.3);
    ok(`${by === 'zombie' ? 'one a zombie shoves open' : "another player's"} is heard ${m} m off`, n > 0, `${n} sounds`);
  }
  const wrong = b.logs.filter((l) => /^(error|exception)/i.test(l) && !/favicon|404/.test(l));
  ok('no errors on the page', !wrong.length, wrong.slice(0, 2).join(' | '));
} finally {
  await b.close();
}
process.exit(failed ? 1 : 0);
