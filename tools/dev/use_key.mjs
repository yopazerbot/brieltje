// The Use key as a player meets it, alone in the village: by each thing the line at the bottom of the screen says what E does,
// and E does that. Then two things at once: on a bench with a car beside it E lets you stand up, and by a bike with a full
// car beside it E gets you on the bike (src/useKey.ts picks one thing for the key and for its line).
//
//   node tools/dev/use_key.mjs [--url http://localhost:5200/] [--port 9443] [--preset low]
//
// Needs a page with window.briel (the dev server, or a build made with NODE_ENV=development). Exits 1 when a check fails.
import { gameTime, launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5200/', port: '9443', preset: 'low' });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const b = await launch({ port: Number(o.port), width: 960, height: 560 });
console.log('browser PID:', b.pid);
const js = (s) => b.evaluate(`(() => { ${s} })()`);
const line = () => js(`return document.getElementById('prompt')?.textContent ?? ''`);
const press = () => js(`requestAnimationFrame(() => { briel.hold({ usePressed: true }); requestAnimationFrame(() => briel.hold({})); })`);
let time = null; // the game's own (cdp.mjs gameTime)
const DOES = 4; // s of it at the most, from the key to what it does (getting into a car, sitting down)
/** By a thing (`put`): its line, then E, then `done` holds. */
const thing = async (name, put, says, done) => {
  await js(put);
  await time.pass(0.3); // the line of where you were goes first
  await time.until(`${says}.test(document.getElementById('prompt')?.textContent ?? '')`, 2);
  const said = await line();
  ok(`${name}: the line`, says.test(said), `"${said}"`);
  await press();
  ok(`${name}: E does it`, await time.until(done, DOES));
};
/** E again: out of it, or off it. */
const off = async (name, done) => {
  await time.pass(1.2); // in it, or on it
  await press();
  ok(`${name}: E again lets you out`, await time.until(done, DOES));
  await time.pass(0.5);
};
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.lang', 'en'); localStorage.setItem('briel.playMode', 'action'); localStorage.setItem('briel.graphics', '${o.preset}'); localStorage.setItem('briel.spawn', 'house');` });
  await startGame(b, o.url, { village: true, noAsk: true });
  await b.waitFor('briel.player.chute === null', 40000);
  await b.waitFor('!!briel.toys()', 60000);
  time = await gameTime(b);
  await js(`
    briel.hold({});
    window.__at = (x, z, yaw, up = 60) => briel.teleport(x, z, briel.world.groundAt(x, z, up, 0).y, yaw, -0.25);
    // Beside q (its x, z and yaw), m to its left, looking at it.
    window.__beside = (q, m) => { const x = q.x - m * Math.cos(q.yaw), z = q.z + m * Math.sin(q.yaw); __at(x, z, Math.atan2(x - q.x, z - q.z), q.y === undefined ? 60 : q.y + 0.6); };
    window.__driving = () => /km\\/h/.test(document.getElementById('prompt').textContent);`);
  await thing('the car', `__beside(briel.car, 1.9)`, /Drive/, `__driving()`);
  await off('the car', `!__driving()`);
  await thing('the bike', `const k = briel.bikes.bikes.find((q) => q.id === 'house'); __beside(k, 1)`, /Ride the bike/, `!!briel.bikes.mounted`);
  await off('the bike', `!briel.bikes.mounted`);
  // A car with both seats taken right beside the bike: nothing to do there, so the bike's line and key stay.
  await js(`const c = briel.car, k = briel.bikes.bikes.find((q) => q.id === 'house'); window.__full = [c.x, c.z, c.driver, c.passenger]; __beside(k, 1); c.x = briel.player.x - 1.6; c.z = briel.player.z; c.driver = 'One'; c.passenger = 'Two'`);
  await time.pass(0.9);
  const free = await line();
  ok('a bike beside a full car: the line is the bike\'s', /Ride the bike/.test(free), `"${free}"`);
  await press();
  ok('a bike beside a full car: E gets you on the bike', await time.until(`briel.bikes.mounted`, DOES));
  await js(`[briel.car.x, briel.car.z, briel.car.driver, briel.car.passenger] = __full`);
  await time.pass(1.2);
  await press();
  await time.until(`!briel.bikes.mounted`, DOES);
  await b.waitFor(`briel.helis.machines.find((q) => q.spec.id === 'house').ready`, 60000);
  await thing('the helicopter', `const m = briel.helis.machines.find((q) => q.spec.id === 'house').s; __beside(m, 1.9)`, /Fly the helicopter/, `!!briel.helis.aboard`);
  await off('the helicopter', `!briel.helis.aboard`);
  await thing('a horse', `const h = [0, 1, 2, 3].map((i) => briel.horses.body(i)).find((q) => q && !q.state.rider); __beside(h, 1.2)`, /Ride the horse/, `briel.horses.mounted >= 0`);
  await off('a horse', `briel.horses.mounted < 0`);
  // The church square: the notice board, the wooden bench, and a car put beside that bench.
  await js(`briel.travel('church')`);
  await b.waitFor(`Math.hypot(briel.player.x - 538, briel.player.z + 762) < 90`, 60000);
  await time.pass(4);
  // (On the school's field, where a click kicks it: the line of the ball, not the notice about shooting on the way in.)
  await thing('a ball', `const v = briel.football.views.slice().sort((a, c) => Math.hypot(a.ball.x - briel.player.x, a.ball.z - briel.player.z) - Math.hypot(c.ball.x - briel.player.x, c.ball.z - briel.player.z))[0]; window.__v = v; window.__was = [v.ball.x, v.ball.z]; __at(v.ball.x + 0.5, v.ball.z, Math.PI / 2, v.ball.y + 1)`, /Kick the ball/, `Math.hypot(__v.ball.x - __was[0], __v.ball.z - __was[1]) > 0.5`);
  const bench = [547.03, -755.89, -1.4];
  await thing('a bench', `const [x, z, yaw] = ${JSON.stringify(bench)}; for (const s of [1, -1]) { const q = [x - s * Math.sin(yaw) * 0.75, z - s * Math.cos(yaw) * 0.75]; if (!briel.world.touching?.(q[0], q[1], 6, 7.5, 0.25)?.length) { __at(q[0], q[1], Math.atan2(q[0] - x, q[1] - z), 9); break; } }`, /Sit down/, `briel.toys().rest.sitting`);
  await time.pass(1);
  await js(`window.__car = [briel.car.x, briel.car.z]; briel.car.x = briel.player.x + 2.2; briel.car.z = briel.player.z`);
  await time.pass(0.7);
  const seated = await line();
  ok('on the bench, a car beside it: the line is the bench\'s', !/Drive/.test(seated), `"${seated}"`);
  await press();
  const up = await time.until(`!briel.toys().rest.busy`, DOES);
  await time.pass(1); // and not into the car
  ok('on the bench, a car beside it: E lets you stand up, not drive', up && (await js(`return !__driving()`)));
  await js(`[briel.car.x, briel.car.z] = __car`);
  await thing('the notice board', `__at(549 - 0.8 * 1.6, -761 - 0.6 * 1.6, Math.atan2(-0.8, -0.6), 9)`, /leaderboard/, `!!document.getElementById('pause-panel')?.offsetParent`);
  const wrong = b.logs.filter((l) => /^(error|exception)/i.test(l) && !/favicon|404/.test(l));
  ok('no errors on the page', !wrong.length, wrong.slice(0, 2).join(' | '));
} finally {
  await b.close();
}
process.exit(failed ? 1 : 0);
