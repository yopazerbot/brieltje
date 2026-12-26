// People in a fright together (src/world/fright.ts), two players on a throwaway game server, through a dev server whose
// proxy points at it (API_PORT=<server port> npx vite --port <n>), in Action, on the church square: once both have come
// down (a start is a drop by parachute, and the server passes no shot on from one) Alice fires in the air, and on Bob's
// page people run or duck too. Then all are back at their places on both pages.
//   node tools/dev/scare_mp.mjs --url http://localhost:5461/ --ports 9725,9726
import { LANDED, landed, launch, localOnly, options, ownEyes } from './cdp.mjs';

const o = options({ url: 'http://localhost:5461/', ports: '9725,9726' });
localOnly(o.url, '--url'); // two players join: a throwaway server on this computer only
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const pages = [];
async function player(port, name) {
  const b = await launch({ port, width: 900, height: 520 });
  pages.push(b);
  await ownEyes(b);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.playMode','action');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.feedback','later');" });
  await b.send('Page.navigate', { url: o.url });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  const step = (n) => b.waitFor(`Number(document.getElementById('start-panel').dataset.step) === ${n}`, 30000);
  await b.evaluate(`(() => { const n = document.getElementById('nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('guest-go').click(); return true; })()`);
  await step(2);
  await b.evaluate("(() => { const a = document.getElementById('mp-age'); a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#mp-choice [data-mp=multi]').click(); return true; })()");
  await step(3);
  await b.evaluate("(() => { document.querySelector('#mode-start [data-play=action]').click(); document.getElementById('choose-kbm').click(); return true; })()");
  await b.waitFor('!!window.briel', 90000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 120000);
  await b.waitFor('!!briel.combat.me', 60000);
  await b.evaluate("document.getElementById('cc-close')?.click(); briel.travel('church')", false); // the server's own trip: it knows where we are
  await b.sleep(4000);
  await b.evaluate('briel.weapon.setEnabled(true)', false);
  return b;
}
const FRIGHT = "JSON.stringify(briel.villagers.order.filter((v) => v.fright && !v.away).reduce((n, v) => (n[v.fright.way]++, n), { run: 0, duck: 0, look: 0 }))";
try {
  const [a, b] = await Promise.all(o.ports.split(',').map((p, i) => player(Number(p), `${['Alice', 'Bob'][i]}${Date.now() % 10000}`))) // a guest's name stays taken for the day;
  await landed(a, b);
  await Promise.all([a, b].map((p) => p.waitFor('briel.villagers.order.filter((v) => v.dist < 45 && v.fade > 0.9).length > 4', 30000)));
  const before = JSON.parse(await b.evaluate(FRIGHT, false));
  ok('nobody is in a fright before', before.run + before.duck === 0, JSON.stringify(before));
  await a.evaluate("briel.weapon.give('rifle'); briel.weapon.select('rifle'); briel.player.pitch = 0.6", false);
  await a.sleep(1200);
  ok('both stand on the ground', (await a.evaluate(LANDED, false)) && (await b.evaluate(LANDED, false)));
  await a.evaluate('briel.fire()', false);
  await a.sleep(1500);
  const [na, nb] = [JSON.parse(await a.evaluate(FRIGHT, false)), JSON.parse(await b.evaluate(FRIGHT, false))];
  ok("Alice's page: people run or duck", na.run + na.duck > 2, JSON.stringify(na));
  ok("Bob's page: they do too", nb.run + nb.duck > 2, JSON.stringify(nb));
  await a.sleep(28000);
  for (const [name, p] of [['Alice', a], ['Bob', b]]) {
    const off = Number(await p.evaluate("briel.villagers.states().filter((s) => s.mode !== 'down' && s.off > 14).length", false));
    ok(`${name}'s page: nearly everyone is back`, off <= 2, `${off} further than 14 m from their place`);
  }
} finally {
  for (const p of pages) p.close();
}
process.exit(failed ? 1 : 0);
