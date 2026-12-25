// Two players at the Christmas market (web/src/toys/treats.ts, web/server/treats.mjs), on a throwaway game server, through a
// dev server whose proxy points at it (API_PORT=<server port> npx vite --port <n>): one asks for something at a counter, walks
// on with it, takes a sip and puts it down on a table, and the other sees each of it. And what the server must not take: a mug
// from across the square, something from another counter, one that isn't there, a sip of nothing.
//   node tools/dev/market_mp.mjs --url http://localhost:5742/ --ports 9926,9927 [--quality medium] [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CHALETS, TABLES } from '../../web/shared/christmasMarket.mjs';
import { atStall, BEFORE, TREATS } from '../../web/shared/marketPeople.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5742/', ports: '9926,9927', out: '', quality: 'medium', items: '1' });
localOnly(o.url, '--url'); // two players join: a throwaway server on this computer only
const [pa, pb] = o.ports.split(',').map(Number);
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const shot = async (b, name) => {
  if (!o.out) return;
  mkdirSync(o.out, { recursive: true });
  await b.screenshot(join(o.out, `${name}.png`));
};

/** A page that joins the game together under `name`, on the square (as tools/dev/games_mp.mjs); on a day of the market. */
async function player(port, name, third) {
  const b = await launch({ port, width: 1280, height: 720 });
  console.log(name, 'browser PID:', b.pid);
  const keep = { graphics: o.quality, lang: 'en', look: name.startsWith('a') ? 'b0s3o1c0h0' : 'b1s1o1c2h0', spawn: 'church', playMode: 'explore', steps: 'done', auto: '0', thirdPerson: String(third), feedback: 'later' };
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries(${JSON.stringify(keep)})) localStorage.setItem('briel.' + k, v);` });
  await b.send('Page.navigate', { url: o.url });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  await b.evaluate(`(() => {
    const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-mp=multi]').click();
    const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
    document.querySelector('#choose-kbm').click();
  })()`, false);
  await b.waitFor('!!window.briel', 90000);
  await b.waitFor('briel.net().rtt !== undefined', 90000);
  await b.evaluate("document.getElementById('cc-close')?.click(); briel.three.holdQuality?.(true)", false);
  await b.waitFor('!!briel.toys() && !!briel.three.scene.getObjectByName("christmas-market")', 90000);
  return b;
}
const use = async (b) => {
  for (const type of ['keyDown', 'keyUp']) {
    await b.send('Input.dispatchKeyEvent', { type, code: 'KeyE', key: 'e', windowsVirtualKeyCode: 69 });
    await b.sleep(70);
  }
};
/** Straight to (x, z) at 3.5 m/s (the server lets no one go faster) with what they hold, then turned to `yaw`. */
const walk = (b, x, z, yaw, pitch = -0.1) => b.evaluate(`(async () => {
  const p = briel.player;
  let last = performance.now();
  for (let n = 0; n < 4000; n++) {
    const dx = ${x} - p.x, dz = ${z} - p.z, d = Math.hypot(dx, dz);
    if (d < 0.02) break;
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now(), s = Math.min(d, 3.5 * Math.min(0.05, (now - last) / 1000));
    last = now;
    p.x += (dx / d) * s, p.z += (dz / d) * s, p.yaw = Math.atan2(-dx, -dz);
    const g = briel.world.groundAt(p.x, p.z, p.feet + 0.3, 0.4);
    p.feet = g.y, p.ground = g;
  }
  p.yaw = ${yaw}, p.pitch = ${pitch};
  return Math.hypot(${x} - p.x, ${z} - p.z);
})()`, true);
/** What `b` sees in the hand of `name`: 'item/left', or '' */
const seen = (b, name) => b.evaluate(`(() => { const h = briel.toys().treats.others.get('${name}')?.hand; return h?.has ? h.item + '/' + h.left : ''; })()`);
const until = async (b, js, ms = 12000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await b.sleep(100)) if (await b.evaluate(js)) return true;
  return false;
};
const sees = async (b, name, want, ms = 6000) => {
  let got = '';
  for (const t0 = Date.now(); Date.now() - t0 < ms; await b.sleep(100)) if ((got = await seen(b, name)) === want) return [true, got];
  return [false, `sees '${got}', not '${want}'`];
};

const tag = Math.random().toString(36).slice(2, 6);
const [A, B] = [`alice${tag}`, `bob${tag}`];
const [alice, bob] = await Promise.all([player(pa, A, false), player(pb, B, false)]);
try {
  for (const b of [alice, bob]) await b.evaluate("briel.season?.fake?.('2026-12-26'); briel.three.weather.setSolo('sunny')", false);
  const [bx, bz] = [525.6, -760.6];
  await walk(bob, bx, bz, 1.2);
  const T = 'briel.toys().treats';
  for (const item of o.items.split(',').map(Number)) {
    const { stall, n } = TREATS[item], c = CHALETS[stall];
    const [x, z] = atStall(c, item === 5 ? -0.3 : 0.3, BEFORE); // the last stall has its baubles on the left and its candles on the right
    ok(`${TREATS[item].id}: at its counter`, (await walk(alice, x, z, c.face, -0.2)) < 0.05);
    ok('what it sells is on offer', await until(alice, `${T}.near?.how === 'take' && ${T}.near.item === ${item}`));
    const [mx, mz] = atStall(c, 1.5, 2.6);
    await walk(bob, mx, mz, Math.atan2(mx - x, mz - z) , -0.08);
    await use(alice);
    ok('asked, and it is in their hand', await until(alice, `${T}.mine.has`), await alice.evaluate(`JSON.stringify([${T}.mine.item, ${T}.mine.left])`));
    ok('the other sees them have it', ...(await sees(bob, A, `${item}/${n}`)));
    await alice.sleep(700);
    await shot(bob, `${item}_has`);
    if (n) {
      // Off to the first table with it, and a sip there.
      const t = TABLES[0], a = 0.95;
      await walk(alice, t.x + Math.sin(a) * 0.95, t.z + Math.cos(a) * 0.95, a, -0.35);
      const [ax, az] = [t.x + Math.sin(a) * 0.95, t.z + Math.cos(a) * 0.95], [vx, vz] = [ax + 1.3, az - 1.3];
      await walk(bob, vx, vz, Math.atan2(vx - ax, vz - az), -0.05);
      ok('still, walking with it', ...(await sees(bob, A, `${item}/${n}`)));
      await alice.sleep(600);
      await alice.evaluate(`${T}.sip()`, false);
      await until(bob, `(${T}.others.get('${A}')?.hand.mouth ?? 0) > 0.7`);
      await shot(bob, `${item}_sips`);
      ok('a sip, or a bite', ...(await sees(bob, A, `${item}/${n - 1}`)));
      await until(alice, `${T}.mine.sip < 0`);
      ok('a table to put it down on', await until(alice, `${T}.near?.how === 'table'`));
    } else {
      // Some steps away with it and back: it goes on its own counter again.
      await walk(alice, x + 2.4, z + 0.4, c.face, -0.2);
      ok('still, walking with it', ...(await sees(bob, A, `${item}/0`)));
      await walk(alice, x, z, c.face, -0.2);
      ok('its own counter to put it back on', await until(alice, `${T}.near?.how === 'counter'`));
    }
    await use(alice);
    ok('put down: nothing in hand any more', ...(await sees(bob, A, '')));
  }
  // What must not work. Bob is on the square, some 4 m from the counters.
  await walk(bob, 526.2, -760.4, 1.2);
  const say = (m) => bob.evaluate(`briel.toys().treats.send(${JSON.stringify({ t: 'treat', ...m })})`, false);
  for (const m of [{ do: 'take', at: 1 }, { do: 'take', at: 3 }, { do: 'take', at: 99 }, { do: 'take', at: '1' }, { do: 'take' }, { do: 'sip' }, { do: 'down' }, { do: 'win' }]) {
    await say(m);
    await bob.sleep(350);
  }
  ok('nothing taken from across the square, and nothing that is not there', (await seen(alice, B)) === '');
  const [x, z] = atStall(CHALETS[0], 0.25, BEFORE);
  await walk(bob, x, z, CHALETS[0].face);
  await bob.sleep(500);
  await say({ do: 'take', at: 3 });
  await bob.sleep(500);
  ok('nor another counter\'s', (await seen(alice, B)) === '');
  await say({ do: 'take', at: 1, left: 60 });
  ok('its own: yes, and as full as it is made', ...(await sees(alice, B, `1/${TREATS[1].n}`)));
  for (let i = 0; i < 5; i++) await say({ do: 'sip' });
  await bob.sleep(900);
  const after = await seen(alice, B);
  ok('five sips in one go: at most one', after === `1/${TREATS[1].n - 1}` || after === `1/${TREATS[1].n}`, after);
  await say({ do: 'down' });
  ok('and gone', ...(await sees(alice, B, '')));
  const bad = [...alice.logs, ...bob.logs].filter((l) => /^(error|exception)/i.test(l) && !/favicon|401|404/.test(l));
  ok('no errors on either page', !bad.length, bad.slice(0, 3).join(' | ').slice(0, 600));
} finally {
  alice.close();
  bob.close();
}
console.log(failed ? `${failed} failed` : 'all fine');
process.exitCode = failed ? 1 : 0;
