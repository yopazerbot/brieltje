// Health lost and found, together: down from the roofs (server/falls.mjs, src/player.ts) and the hearts to find
// (server/hearts.mjs, src/hearts.ts). Two real pages on a throwaway game server that serves a build with window.briel
// (NODE_ENV=development). Faller, in Action, walks into a heart: on top of a whole health, gone for Watcher too, and another
// one lies elsewhere `--back` s later (240, but for a server whose shared/hearts.mjs says otherwise). Faller runs off a roof
// by the church and goes over the rail of the church's roof walk: what the server takes for it must be what the page counted
// itself, and Watcher sees and hears it land; nobody's kill, and a line in the feed only when it was the end. Then the moves:
// a roll out of a landing (Watcher sees it, and it costs what it costs without), a parachute off the tower (down whole), one
// that isn't there (a changed page's: it says so and comes down like a stone, and pays), and one the server says no to, which
// is taken away again. Then a Zombies game: down until helped up, and the heart of the wave. No message says "I fell" or "I
// took a heart".
//
//   ADMIN_PASSWORD=... node tools/dev/falls_mp.mjs --url http://localhost:8700/ --api http://localhost:8700 \
//     --ports 15600,15601 [--quality medium] [--parts hearts,roofs,moves,zombies] [--back 240] [--out <folder>]
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HEARTS } from '../../web/shared/hearts.mjs';
import { launch, localOnly, options } from './cdp.mjs';

const { places: PLACES } = JSON.parse(readFileSync(new URL('../../web/shared/hearts.json', import.meta.url), 'utf8'));
const o = options({ url: 'http://localhost:8700/', api: 'http://localhost:8700', ports: '15600,15601', quality: 'medium', parts: 'hearts,roofs,moves,zombies', back: '240', out: '' });
const part = (name) => o.parts.split(',').includes(name);
localOnly(o.url, '--url');
localOnly(o.api); // it logs in as the admin and starts games: a throwaway server on this computer only
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error('ADMIN_PASSWORD is not set');
const ports = o.ports.split(',').map(Number);
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const js = JSON.stringify;

const login = await fetch(`${o.api}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o.api }, body: js({ username: 'admin', password }) });
ok('admin login', login.ok);
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const { default: WebSocket } = await import('../../web/node_modules/ws/wrapper.mjs');
const admin = new WebSocket(`ws://${new URL(o.api).host}/ws?v=4`, { headers: { Cookie: cookie, Origin: o.api } });
admin.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.t === 'ping') admin.send(js({ t: 'pong', n: m.n }));
});
await new Promise((res, rej) => (admin.on('open', res), admin.on('error', rej)));
admin.send(js({ t: 'rules', parachute: false }));

const pages = [];
async function page(port, name) {
  const b = await launch({ port, width: 1200, height: 675 });
  console.log(`${name}: browser PID ${b.pid}`);
  pages.push(b);
  // What its page sends of where it is, kept: [when, the message] (told when a check fails).
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const was = WebSocket.prototype.send; window.__out = []; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.includes('"t":"state"')) { window.__ws = this; __out.push([Math.round(performance.now()), d]); if (__out.length > 600) __out.shift(); } return was.call(this, d); }; })()` });
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','${o.quality}');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','church');` });
  const url = new URL(o.url);
  url.searchParams.set('nobake', '');
  url.searchParams.set('day', '2026-12-25');
  await b.send('Page.navigate', { url: url.href });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // a build with window.briel attaches the start screen's handlers late
  const step = (n) => b.waitFor(`Number(document.getElementById('start-panel').dataset.step) === ${n}`, 30000);
  await b.evaluate(`(() => { const n = document.getElementById('nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('guest-go').click(); return true; })()`);
  await step(2);
  await b.evaluate("(() => { const a = document.getElementById('mp-age'); a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#mp-choice [data-mp=multi]').click(); return true; })()");
  await step(3);
  await b.evaluate("(() => { document.querySelector('#mode-start [data-play=action]').click(); document.getElementById('choose-kbm').click(); return true; })()");
  await b.waitFor('!!window.briel', 300000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor('!!briel.combat.me', 60000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  return b;
}
const put = (b, [x, z, feet], [tx, tz], pitch = 0) => b.evaluate(`briel.teleport(${x}, ${z}, ${feet}, Math.atan2(${x - tx}, ${z - tz}), ${pitch}), 0`, false);
const read = async (b, s) => JSON.parse(await b.evaluate(`JSON.stringify(${s})`, false));
const hold = (b, h) => b.evaluate(`briel.hold(${js(h)}), 0`, false);

process.on('exit', (code) => code && console.log('FAILED (stopped)'));
try {
  const tag = Array.from({ length: 4 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
  const [faller, watcher] = [await page(ports[0], `Fall${tag}`), await page(ports[1], `Watch${tag}`)];
  const name = `fall${tag}`;
  for (const b of [faller, watcher]) await b.evaluate("briel.travel('church')", false); // the server's own trip: it knows where we stand
  await faller.sleep(4000);
  await put(watcher, [548, -757, 5.4], [530, -765]);
  await watcher.evaluate("(() => { const a = briel.avatars, was = a.onAir; window.__heard = []; a.onAir = (at, v) => { if (v) window.__heard.push(v); was(at, v); }; })()", false);
  await faller.evaluate(`(() => { const p = briel.player, land = p.onLand; window.__fell = []; p.onLand = (v, m, rolled) => { window.__fell.push([v, m, rolled]); land(v, m, rolled); }; })()`, false);
  // `hp`: all of it, with what hearts gave on top (`extra`).
  const own = () => read(faller, "({ x: briel.player.x, y: briel.player.feet, z: briel.player.z, hp: briel.combat.hp + briel.combat.extra, extra: briel.combat.extra, alive: briel.combat.alive, fell: window.__fell, title: document.getElementById('death-title').textContent })");
  const seen = () => read(watcher, `(() => { const p = briel.avatars.avatars.get(${js(name)})?.root.position; return p ? { x: p.x, y: p.y, z: p.z } : null; })()`);
  const feed = (b) => read(b, "[...document.querySelectorAll('#killfeed .kf')].map((e) => e.textContent)");
  const cost = (m) => (m > 3 ? Math.round((m - 3) * 11) : 0);
  /** The way down as Faller's page sent it: [when, its own time, height], for whoever looks into a check that failed. */
  const sent = async (what) => {
    const list = await read(faller, "__out.slice(-160).map(([at, d]) => { const m = JSON.parse(d); return [at, m.ct, m.y, m.armed ? 1 : 0, m.flying ? 1 : 0]; })");
    console.log(`     sent, ${what}: ${js(list)}`);
  };
  /** Faller to a place, until Watcher sees it there: the server lets nobody go up faster than a climb. */
  const start = async (what, [x, z, feet], k) => {
    await hold(faller, null);
    await faller.evaluate(`briel.teleport(${x}, ${z}, ${feet}, ${k}, 0), 0`, false);
    let q = null;
    for (let i = 0; i < 100; i++) {
      await faller.sleep(400);
      q = await seen();
      const p = await own();
      if (q && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 0.3) break;
      if (i === 99) ok(`${what}: Watcher sees Faller at the start`, false, js([p, q]));
    }
    await faller.sleep(500);
    await faller.evaluate('window.__fell.length = 0', false);
  };

  /** Running, with the jump key pressed in every picture or not at all, until they are down, or `ms` have gone by. (Pressed, not held: held you fly. And not with briel.press: that is a step of the body the page's time knows nothing of.) */
  const run = async (jumps, ms = 6000) => {
    await hold(faller, { moveY: 1, sprint: true, ...(jumps ? { jumpPressed: true } : {}) });
    const until = Date.now() + ms;
    let q = await own();
    const y = q.y;
    while (Date.now() < until && q.alive && !q.fell.some((f) => f[1] > 2)) {
      await faller.sleep(150);
      q = await own();
      if (y - q.y > 2.4) await hold(faller, null); // on the way down: no further than where they land
    }
    await hold(faller, null);
    await faller.sleep(900); // the server's word, and Watcher's page a moment behind
    return own();
  };
  // The hearts to find. What one gives on top is the first to go in the falls that follow.
  const lie = (b) => read(b, '[...briel.hearts.lying].sort((p, q) => p - q)');
  const names = (list) => list.map((i) => PLACES[i].id).join(', ');
  await faller.evaluate("(() => { const c = briel.combat, was = c.healed; window.__healed = []; c.healed = (hp, extra) => { window.__healed.push([c.hp + c.extra, hp, extra]); was.call(c, hp, extra); }; })()", false);
  let took = null;
  if (part('hearts')) {
    const [mine, theirs] = [await lie(faller), await lie(watcher)];
    ok('hearts: the same ones on both pages', mine.length === HEARTS.up && js(mine) === js(theirs), `${mine.length}, in ${PLACES.length} places`);
    const i = mine.find((k) => PLACES[k].by === 'church'), p = PLACES[i];
    await watcher.evaluate("(() => { const l = briel.hearts.look, was = l.taken; window.__took = []; l.taken = (i, to) => { window.__took.push([i, !!to()]); was.call(l, i, to); }; })()", false);
    await start('a heart', [p.x, p.z, p.y], 0);
    const bar = await read(faller, "({ hp: briel.combat.hp, extra: briel.combat.extra, says: document.getElementById('hp-value').textContent, wide: document.getElementById('hp-extra').style.width })");
    ok('hearts: on top of a whole health', bar.hp === HEARTS.whole && bar.extra === HEARTS.health && bar.says === '125' && bar.wide === '25%', js([p.id, bar]));
    if (o.out) await faller.screenshot(join(o.out, 'heart_bar.png'));
    const [a, b] = [await lie(faller), await lie(watcher)];
    ok('hearts: gone for both', a.length >= HEARTS.up - 1 && !a.includes(i) && js(a) === js(b), `${a.length} and ${b.length} left`); // as many again when these looks took longer than `--back`
    ok('hearts: Watcher sees it go to Faller', (await read(watcher, 'window.__took')).some(([k, to]) => k === i && to));
    took = { i, first: mine, at: Date.now() };
  }

  let beaten = 0;
  /** The end of a fall: a line of its own on both pages, nobody's kill. */
  const told = async (what, now) => {
    beaten++;
    const [mine, theirs] = [await feed(faller), await feed(watcher)];
    ok(`${what}: said as it was, on both`, /You fell from too high/.test(mine.at(-1)) && theirs.at(-1) === `${name} fell from too high` && /You fell/.test(now.title), js([mine.at(-1), theirs.at(-1), now.title]));
    if (o.out) await watcher.screenshot(join(o.out, 'down_watcher.png'));
    await faller.waitFor('briel.combat.alive', 12000).catch(() => {});
    const again = await own();
    ok(`${what}: back, whole`, again.alive && again.hp === 100 && !again.extra, js([again.hp, again.extra]));
    await faller.evaluate("briel.travel('church')", false); // beaten, they come back round the house: the server's own trip again
    await faller.sleep(4000);
  };
  /** Whole again, or nearly: health comes back by a heart or by being beaten, so with little left they go off the tower once more. */
  const whole = async () => {
    if ((await own()).hp >= 60) return;
    await start('once more', [532, -735, 21.9], (3 * Math.PI) / 4);
    await told('once more', await run(true));
  };
  // Where from, looking which way, jumping or not, and where Watcher stands to see it (within 25 m: heard).
  for (const [what, at, k, jumps, by] of !part('roofs') ? [] : [
    ['off a roof at a run', [508, -745, 12.9], Math.PI / 4, false, [497, -752, 5]],
    ['over the rail of the church’s roof walk', [532, -735, 21.9], (3 * Math.PI) / 4, true, [517.5, -732.5, 5.9]],
  ]) {
    await put(watcher, by, [at[0], at[1]], 0.3);
    await start(what, at, k);
    await watcher.evaluate('window.__heard.length = 0', false);
    const from = await own(), { hp: before, extra } = from; // up there already: the tower may have had a heart for them
    const now = await run(jumps);
    const page = Math.max(0, ...now.fell.map((f) => f[1]));
    const taken = before - now.hp;
    ok(`${what}: down`, now.y < from.y - 2.5 || !now.alive, `${from.y.toFixed(1)} to ${now.y.toFixed(1)} m, the page counted ${page.toFixed(2)} m`);
    const same = Math.abs(Math.min(before, cost(page)) - taken) <= 6;
    ok(`${what}: the server takes what the page counted`, same, `${taken} of health, for ${cost(page)}`);
    if (!same) await sent(what);
    if (extra && now.alive) ok(`${what}: what the heart gave goes first`, now.extra === Math.max(0, extra - taken), js([before, extra, now.hp, now.extra]));
    const heard = Math.max(0, ...(await read(watcher, 'window.__heard')));
    ok(`${what}: Watcher sees and hears it land`, now.alive ? Math.abs((heard * heard) / 19.62 - page) < 1.6 : true, now.alive ? `at ${heard.toFixed(1)} m/s` : 'they fell down: no landing');
    if (!now.alive) await told(what, now);
  }

  if (part('moves')) {
    await watcher.evaluate(`(() => { const a = briel.avatars, was = a.onFigure, s = (window.__moves = { roll: 0, open: 0 }); a.onFigure = (name, root, body, colour, chute, open, ...more) => { if (name === ${js(name)}) { s.roll = Math.max(s.roll, a.avatars.get(name)?.roll?.k ?? 0); if (chute && open) s.open++; } was(name, root, body, colour, chute, open, ...more); }; })()`, false);
    await whole();
    await put(watcher, [497, -752, 5], [508, -745], 0.3);
    await start('a roll', [508, -745, 12.9], Math.PI / 4);
    const { hp } = await own();
    // Crouch for a moment, a fifth of a second before what they land on.
    await faller.evaluate(`(() => { const p = briel.player, top = p.feet; const t = setInterval(() => { const h = p.feet - p.ground.y, v = Math.sqrt(19.62 * Math.max(0, top - p.feet)); if (h > 0.8 && top - p.feet > 0.5 && (Math.sqrt(v * v + 19.62 * h) - v) / 9.81 < 0.2) { clearInterval(t); briel.hold({ moveY: 1, sprint: true, downHeld: true }); setTimeout(() => briel.hold(null), 150); } }, 3); setTimeout(() => clearInterval(t), 9000); briel.hold({ moveY: 1, sprint: true }); })()`, false);
    await faller.waitFor('window.__fell.some((f) => f[1] > 2)', 9000).catch(() => {});
    await faller.sleep(1300);
    const rolled = await own(), [, m, did] = rolled.fell.find((f) => f[1] > 2) ?? [0, 0, false];
    ok('a roll: it costs what it costs without', did === true && rolled.alive && m > 3 && Math.abs(hp - rolled.hp - cost(m)) <= 6, `${m.toFixed(2)} m, ${hp - rolled.hp} of health, for ${cost(m)}`);
    ok('a roll: Watcher sees it', (await read(watcher, 'window.__moves.roll')) > 0.6, js(await read(watcher, 'window.__moves')));

    /** Off the tower: over the rail, and jump again on the way down until something opens; then hands off until they stand, or lie, below. `lost`: of their health. */
    const leap = async (what) => {
      await start(what, [532, -735, 21.9], (3 * Math.PI) / 4);
      const { hp } = await own();
      await faller.evaluate('window.__at = null', false);
      await hold(faller, { moveY: 1, sprint: true, jumpPressed: true });
      await faller.waitFor('window.__at !== null || !briel.combat.alive', 30000).catch(() => {}); // (let go too soon on a slow page, they fell with nothing to pull)
      await hold(faller, null);
      if (o.out) await watcher.sleep(700).then(() => watcher.screenshot(join(o.out, `${what.replaceAll(' ', '_')}.png`)));
      await faller.waitFor('(briel.player.chute === null && briel.player.feet - briel.player.ground.y < 0.05) || !briel.combat.alive', 25000).catch(() => {});
      let died = !(await read(faller, 'briel.combat.alive'));
      await faller.sleep(1500);
      const end = await own();
      died ||= !end.alive;
      if (died) end.alive = false; // on a slow page they are back, whole, before this look (3 s)
      return { opened: await read(faller, 'window.__at'), end, lost: died ? hp : hp - end.hp, is: js([await read(faller, 'window.__at'), [end.x, end.y, end.z].map((v) => Number(v.toFixed(1))), hp, end.hp]) };
    };
    await faller.evaluate("(() => { const p = briel.player, was = p.base; p.base = () => { const yes = was.call(p); if (yes) window.__at ??= p.feet; return yes; }; })()", false);
    admin.send(js({ t: 'rules', parachute: true }));
    await faller.sleep(400);
    await put(watcher, [517.5, -732.5, 5.9], [532, -735], 0.5);
    const base = await leap('a parachute off the tower');
    const pulled = Date.now();
    ok('a parachute off the tower: down whole', base.opened > 18 && base.end.y < 16 && base.end.alive && !base.lost && !base.end.fell.some((f) => f[1] > 3), base.is);
    ok('a parachute off the tower: Watcher sees them under it', (await read(watcher, 'window.__moves.open')) > 20, js(await read(watcher, 'window.__moves')));
    // The server says yes to this one (15 s after the last), and nothing brakes them: `opens` false on their own page too.
    const cord = (opens) => faller.evaluate(`(() => { const p = briel.player; window.__pulled = window.__cut = 0; window.__cutAt = null; p.cutAway = () => { window.__cut++; window.__cutAt ??= p.feet; Object.getPrototypeOf(p).cutAway.call(p); }; p.base = () => { window.__at ??= p.feet; if (!window.__pulled++) setTimeout(() => __ws.send('{"t":"chute","air":true}'), 60); return ${opens}; }; })()`, false);
    await faller.sleep(Math.max(0, pulled + 16_000 - Date.now()));
    await cord(false);
    const none = await leap('a parachute that is not there');
    admin.send(js({ t: 'rules', parachute: false })); // or they come back out of the sky
    ok('a parachute that is not there: the whole fall is paid', none.opened > 18 && (none.lost >= 100 || !none.end.alive) && !(await read(faller, 'window.__cut')), `${none.is} ${js(await read(faller, '[window.__pulled, window.__cut]'))}`);
    if (!none.end.alive) await told('a parachute that is not there', none.end);
    await faller.evaluate('briel.player.base = () => false, 0', false);
    await whole();
    await cord(true);
    // What it braked before the server's no came is theirs: the fall counts from there on. On a slow page the no comes so late
    // that nothing of the fall is left: then once more.
    let no, from, left;
    for (let go = 0; go < 3; go++) {
      if (go) {
        await whole();
        await cord(true);
      }
      no = await leap('a parachute the server refuses');
      from = await read(faller, 'window.__cutAt');
      left = Math.min(100, cost(from === null ? 0 : from - no.end.y));
      if (from === null || left >= 50 || !no.end.alive) break;
    }
    ok('a parachute the server refuses: taken away again, and the fall counts', (await read(faller, 'window.__cut')) === 1 && left >= 50 && no.lost >= left - 12, `${no.is} taken away at ${from?.toFixed(1)}, so ${left}`);
    await faller.evaluate('briel.player.base = () => false, 0', false);
    if (!no.end.alive) await told('a parachute the server refuses', no.end);
  }
  const scores = await read(faller, 'briel.combat.scores.map((s) => [s.kills, s.deaths])');
  ok('nobody scored for it', scores.every(([k]) => !k) && scores.reduce((a, s) => a + s[1], 0) === beaten, js([scores, beaten]));

  if (took) {
    await faller.sleep(Math.max(0, took.at + (Number(o.back) + 4) * 1000 - Date.now()));
    await faller.waitFor(`briel.hearts.lying.size === ${HEARTS.up}`, (Number(o.back) + 10) * 1000).catch(() => {}); // they may have run into another one since
    const [a, b] = [await lie(faller), await lie(watcher)], fresh = a.filter((k) => !took.first.includes(k));
    const far = (k) => Math.hypot(PLACES[k].x - PLACES[took.i].x, PLACES[k].z - PLACES[took.i].z);
    ok('hearts: as many again, and another one elsewhere', a.length === HEARTS.up && js(a) === js(b) && fresh.some((k) => far(k) >= HEARTS.apart), `${names(fresh)}: ${fresh.map((k) => far(k).toFixed(0)).join(', ')} m from ${names([took.i])}`);
  }

  // In Zombies: down where they landed, and helped up there.
  if (part('zombies')) {
  admin.send(js({ t: 'mode', kind: 'zombies', place: 'church' }));
  for (const b of [faller, watcher]) await b.waitFor('!!briel.games.view?.zombies', 30000);
  await faller.sleep(1500);
  await put(watcher, [526.1, -729.6, 6.3], [532, -735], 0.3); // about where they come down: the horde is on its way
  await start('in Zombies', [532, -735, 21.9], (3 * Math.PI) / 4);
  const deep = await run(true);
  const lying = () => read(watcher, 'briel.games.view.zombies.down');
  ok('in Zombies: down', !deep.alive && (await lying()).includes(name), js([deep.y, deep.hp, await lying()]));
  if (deep.alive) await sent('in Zombies');
  // At once, before the horde is there: a helper who is hurt lets go.
  const at = await own();
  const by = await read(watcher, '[briel.player.x, briel.player.feet, briel.player.z]');
  if (Math.hypot(by[0] - at.x, by[2] - at.z) > 1.5 || Math.abs(by[1] - at.y) > 0.5) await put(watcher, [at.x, at.z, at.y + 0.05], [at.x + 1, at.z]); // they may lie on a lower roof
  await faller.evaluate("(() => { const c = briel.combat, t = performance.now(); window.__back = null; const iv = setInterval(() => { if (c.alive) { window.__back = [Math.round(performance.now() - t), c.hp]; clearInterval(iv); } }, 20); })()", false); // by the page's own clock: help takes 3 s, a look from here comes later on a busy PC
  await hold(watcher, { useHeld: true });
  await faller.waitFor('window.__back !== null', 27500).catch(() => {});
  const back = await read(faller, 'window.__back');
  ok('and not back by themselves', !back || (back[0] > 2700 && back[1] <= 50), js(back));
  const helper = await read(watcher, "({ x: briel.player.x, y: briel.player.feet, z: briel.player.z, hp: briel.combat.hp, alive: briel.combat.alive, armed: JSON.parse(__out.at(-1)[1]).armed, prompt: document.getElementById('prompt').textContent, wave: briel.games.view.zombies })");
  await hold(watcher, null);
  const up = await own();
  const helped = up.alive && up.hp >= 40 && up.hp <= 50 && Math.hypot(up.x - at.x, up.z - at.z) < 2;
  ok('helped up where they landed, with half their health', helped, js([up.alive, up.hp]));
  if (!helped) console.log(`     ${js({ lies: [at.x, at.y, at.z], helper })}`);
  if (!(await read(faller, '!!briel.games.view?.zombies'))) console.log('     the horde had them both: the game is over, and no heart of the wave to look at');
  else if (part('hearts')) {
    // One a wave, for health only.
    await faller.waitFor('briel.hearts.lying.size > 0', 20000).catch(() => {});
    const there = await lie(faller), p = PLACES[there[0]];
    ok('Zombies: one heart, up on a roof, the same on both', there.length === HEARTS.zombies && !!p?.roof && js(there) === js(await lie(watcher)), names(there));
    if (p) {
      await faller.evaluate('window.__healed.length = 0', false);
      await start('the heart of the wave', [p.x, p.z, p.y], 0);
      const [was, hp, extra] = (await read(faller, 'window.__healed'))[0] ?? [];
      ok('Zombies: it mends, and gives nothing on top', was < HEARTS.whole && hp === Math.min(HEARTS.whole, was + HEARTS.health) && extra === 0, js([was, hp, extra]));
      ok('Zombies: none left this wave', !(await lie(watcher)).length);
    }
  }
  }
  for (const [n, b] of [['Faller', faller], ['Watcher', watcher]]) {
    const errors = b.logs.filter((l) => /^(error|exception)/i.test(l));
    ok(`${n}: no errors in the page`, !errors.length, errors.slice(0, 3).join(' | ').slice(0, 500));
  }
} finally {
  for (const b of pages) b.close();
  admin.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
