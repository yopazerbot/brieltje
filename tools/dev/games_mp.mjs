// Two players at the games in the cafés (web/src/toys/play.ts), on a throwaway game server, through a dev server whose
// proxy points at it (API_PORT=<server port> npx vite --port <n>): they walk in through the front door, one starts a game
// and the other sees it, then takes part. And what the server must not take: a move out of turn, one from far away, and
// one that isn't a move at all.
//   node tools/dev/games_mp.mjs --url http://localhost:5742/ --ports 9926,9927 [--game darts] [--quality medium] [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5742/', ports: '9926,9927', out: '', quality: 'medium', game: 'darts' });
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

/** Pressing the fire key needs the mouse locked to the page, which a headless browser doesn't do: `HAND` stands in for it, and for turning the view. */
const HOOK = `(() => {
  globalThis.HAND = { fire: false, yaw: 0, pitch: 0, x: 0, y: 0 };
  const play = briel.toys().play, step = play.step.bind(play);
  play.step = (p, dt, i) => {
    const h = step({ ...p, yaw: p.yaw + HAND.yaw, pitch: p.pitch + HAND.pitch }, dt, { ...i, fireHeld: HAND.fire || i.fireHeld, moveX: HAND.x || i.moveX, moveY: HAND.y || i.moveY });
    if (h) { h.turn = (h.turn ?? 0) + HAND.yaw; h.nod = (h.nod ?? 0) + HAND.pitch; }
    HAND.yaw = HAND.pitch = 0;
    return h;
  };
})()`;

/** A page that joins the game together under `name`, by the café (as tools/dev/cafe_mp.mjs). */
async function player(port, name, spawn) {
  const b = await launch({ port, width: 1100, height: 700 });
  console.log(name, 'browser PID:', b.pid);
  const keep = { graphics: o.quality, lang: 'en', look: 'b0s3o1c0h0', spawn, playMode: 'explore', steps: 'done', auto: '0', thirdPerson: 'true' };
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
  return b;
}
const key = async (b, code, k, vk) => {
  for (const type of ['keyDown', 'keyUp']) {
    await b.send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: vk });
    await b.sleep(70);
  }
};
const use = (b) => key(b, 'KeyE', 'e', 69);
/** Walked to (x, z) round what stands there, at 3.5 m/s (the server lets no one go faster), then turned to `yaw`; how far off it ended. `straight`: from further away than it looks for a way, straight there. */
const walk = (b, x, z, floor, yaw, pitch = -0.05, straight = false) => b.evaluate(`(async () => {
  const p = briel.player, G = 0.2, to = [${x}, ${z}];
  // The way over a grid of free places, a door's opening and all.
  const id = (i, k) => i * 4096 + k, at = (i, k) => [to[0] + i * G, to[1] + k * G];
  const si = Math.round((p.x - to[0]) / G), sk = Math.round((p.z - to[1]) / G), from = new Map([[id(0, 0), null]]);
  const free = (i, k) => { const [a, c] = at(i, k); const y = briel.world.groundAt(a, c, ${floor}, 0.5).y; return Math.abs(y - ${floor}) < 1.2 && briel.world.boxFree(a, c, 0, 0.24, 0.24, y + 0.35, y + 1.7); };
  let edge = [[0, 0]];
  while (edge.length && !from.has(id(si, sk)) && from.size < 60000) {
    const next = [];
    for (const [i, k] of edge) for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [ni, nk] = [i + di, k + dk];
      if (from.has(id(ni, nk)) || Math.abs(ni) > 220 || Math.abs(nk) > 220) continue;
      if (!(ni === si && nk === sk) && !free(ni, nk)) continue;
      from.set(id(ni, nk), [i, k]);
      next.push([ni, nk]);
    }
    edge = next;
  }
  const way = [];
  if (from.has(id(si, sk))) for (let c = [si, sk]; c; c = from.get(id(c[0], c[1]))) way.push(at(...c));
  else if (!${straight}) return Math.hypot(p.x - to[0], p.z - to[1]);
  way.push(to);
  let last = performance.now();
  for (const [wx, wz] of way) for (;;) {
    const d = Math.hypot(wx - p.x, wz - p.z);
    if (d < 0.02) break;
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    const s = Math.min(d, 3.5 * dt), nx = p.x + ((wx - p.x) / d) * s, nz = p.z + ((wz - p.z) / d) * s;
    p.place(nx, nz, briel.world.groundAt(nx, nz, p.feet, 0.5).y, Math.atan2(p.x - wx, p.z - wz), -0.1);
  }
  p.place(p.x, p.z, p.feet, ${yaw}, ${pitch});
  return Math.hypot(to[0] - p.x, to[1] - p.z);
})()`, true);

const tag = Math.random().toString(36).slice(2, 6);
const [A, B] = [`alice${tag}`, `bob${tag}`]; // the server writes names in small letters

/** The board's own numbers, and the page's idea of the game there. */
const DARTS = {
  spawn: 'sparrenhof',
  cafe: 'briel.sparrenhof()',
  async run(alice, bob) {
    const board = (await alice.evaluate(`import('/shared/toyPlaces.mjs').then((m) => { const b = m.BOARDS.find((e) => e.id === 'sparrenhof'); return { b, spot: m.throwSpot(b), by: m.throwSpot(b, 1.6, 0.4) }; })`, true));
    const { b, spot, by } = board;
    const table = `briel.toys().play.tables.get('sparrenhof')`;
    const state = (page) => page.evaluate(`(() => { const t = ${table}; const g = t?.game; return g && { players: g.players.map((p) => [p.name, p.left]), thrower: g.thrower, stuck: g.stuck, on: t.on, shown: t.stuck.length }; })()`);
    const off = await walk(alice, ...spot, b.floor, b.yaw);
    ok('Alice walks to the line', off < 0.1, `${off.toFixed(2)} m off`);
    ok('Bob comes and stands behind', (await walk(bob, ...by, b.floor, b.yaw)) < 0.1);
    await alice.waitFor(`!!briel.toys().play.near`, 20000).catch(() => {});
    ok('the game is offered', await alice.evaluate('!!briel.toys().play.near'));
    await use(alice);
    await alice.sleep(1800);
    let [a, c] = [await state(alice), await state(bob)];
    ok('Alice plays, and Bob is told', a?.players[0]?.[0] === A && c?.players[0]?.[0] === A, JSON.stringify([a?.players, c?.players]));
    const pose = await bob.evaluate(`!!${table}.seats.get('${A}')`);
    ok('Bob sees her at the board', pose);
    await shot(bob, 'darts-bob-sees-alice');
    /** One dart of `page` at (x, y) mm. */
    const dart = async (page, x, y) => {
      await page.waitFor(`(() => { const t = ${table}; return t.up && t.seats.get(t.name)?.pose.ready; })()`, 9000);
      await page.evaluate(`${table}.aim = [${x}, ${y}]; HAND.fire = true;`, false);
      await page.sleep(1000);
      await page.evaluate('HAND.fire = false', false);
      await page.sleep(1500);
    };
    await dart(alice, 0, 103);
    [a, c] = [await state(alice), await state(bob)];
    ok('her dart is in the board on both pages', a.stuck.length === 1 && c.shown === 1 && JSON.stringify(a.stuck) === JSON.stringify(c.stuck) && a.players[0][1] === c.players[0][1], `${JSON.stringify(a.stuck)}, ${a.players[0][1]} to go`);
    await use(bob);
    await bob.sleep(400);
    ok('from behind the line nothing is offered to Bob', !(await state(bob)).on);
    await alice.evaluate(`${table}.leave()`, false);
    await alice.sleep(500);
    ok('Alice stops: nobody plays', !(await state(bob)).players.length);
    // The two of them.
    await use(alice);
    await alice.sleep(700);
    await walk(bob, ...(await bob.evaluate(`import('/shared/toyPlaces.mjs').then((m) => m.throwSpot(m.BOARDS.find((e) => e.id === 'sparrenhof'), 0.9, 0.35))`, true)), b.floor, b.yaw);
    await bob.sleep(500);
    await use(bob);
    await bob.sleep(1800);
    [a, c] = [await state(alice), await state(bob)];
    ok('Bob takes part: two from 301, Alice first', c.on && a.players.length === 2 && a.players.every(([, n]) => n === 301) && a.thrower === A, JSON.stringify(a.players));
    await shot(bob, 'darts-bob-waits');
    await bob.evaluate(`briel.toys().play.send({ t: 'toy', at: 'sparrenhof', do: 'dart', x: 0, y: 0 })`, false);
    await bob.sleep(500);
    ok('a dart out of turn does nothing', (await state(alice)).stuck.length === 0);
    for (const m of [{ x: 0.5, y: 0 }, { x: '0', y: 0 }, { x: 99999, y: 0 }, { x: null, y: null }, {}]) {
      await alice.evaluate(`briel.toys().play.send({ t: 'toy', at: 'sparrenhof', do: 'dart', ...${JSON.stringify(m)} })`, false);
      await alice.sleep(420);
    }
    ok('nor does what is no dart', (await state(alice)).stuck.length === 0);
    for (const [x, y] of [[0, 103], [2, 100], [-3, 106]]) await dart(alice, x, y);
    await shot(bob, 'darts-bob-watches-the-third');
    await alice.sleep(4200);
    [a, c] = [await state(alice), await state(bob)];
    ok('after three darts it is Bob\'s throw', a.thrower === B && c.thrower === B && a.players[0][1] < 301, JSON.stringify(a.players));
    await dart(bob, 0, 0);
    [a, c] = [await state(alice), await state(bob)];
    ok('his dart is in it on both', a.stuck.length === 1 && c.stuck.length === 1 && a.players[1][1] === c.players[1][1], JSON.stringify(a.players));
    await shot(alice, 'darts-alice-waits');
    await use(bob);
    await bob.sleep(700);
    ok('Bob stops: Alice plays on', (await state(alice)).players.length === 1);
    // Further off than the server lets anyone play from (server/toyTables.mjs REACH): the first free place there.
    const far = await bob.evaluate(`import('/shared/toyPlaces.mjs').then((m) => { const b = m.BOARDS.find((e) => e.id === 'sparrenhof');
      for (let back = 3.5; back < 6; back += 0.25) for (const side of [0.3, 1, -0.6, 1.8, -1.4]) { const [x, z] = m.throwSpot(b, back, side); if (briel.world.boxFree(x, z, 0, 0.3, 0.3, b.floor + 0.3, b.floor + 1.7)) return [x, z]; }
      return null; })`, true);
    ok('Bob walks off a little', !!far && (await walk(bob, ...far, b.floor, b.yaw)) < 0.1, `${far && Math.hypot(far[0] - spot[0], far[1] - spot[1]).toFixed(1)} m from the line`);
    await bob.evaluate(`briel.toys().play.send({ t: 'toy', at: 'sparrenhof', do: 'join' })`, false);
    await bob.sleep(600);
    ok('from too far away nobody gets in', (await state(alice)).players.length === 1);
    await use(alice);
    await alice.sleep(600);
    ok('the board is free again', !(await state(bob)).players.length);
  },
};

const GAMES = { darts: DARTS };
const game = GAMES[o.game];
if (!game) throw new Error(`--game is one of ${Object.keys(GAMES).join(', ')}`);
const [alice, bob] = await Promise.all([player(pa, A, game.spawn), new Promise((r) => setTimeout(r, 4000)).then(() => player(pb, B, game.spawn))]);
try {
  for (const b of [alice, bob]) await b.waitFor('!briel.player.chute && briel.player.feet - briel.world.groundAt(briel.player.x, briel.player.z, briel.player.feet, 0.8).y < 0.1', 60000);
  await Promise.all([['Alice', alice], ['Bob', bob]].map(([n, b]) => b.waitFor(`!!${game.cafe}?.drawn && !!briel.toys()`, 150000).catch(async (e) => {
    console.log(n, 'has', await b.evaluate(`JSON.stringify({ drawn: ${game.cafe}?.drawn, installed: ${game.cafe}?.installed, toys: !!briel.toys(), at: [briel.player.x, briel.player.feet, briel.player.z].map((v) => +v.toFixed(1)), play: document.body.className })`));
    throw e;
  })));
  for (const b of [alice, bob]) await b.evaluate(HOOK, false);
  // The front door, opened with the use key if it is shut.
  const door = await alice.evaluate(`(() => {
    const c = ${game.cafe}.cafe, d = c.doors.find((e) => e.panels.some((p) => p.outside)), p = d.panels;
    const from = p[0].a, to = p.length > 1 ? p[1].a : p[0].b, at = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]), n = [(to[1] - from[1]) / l, -(to[0] - from[0]) / l], inwards = c.contains(at[0] + n[0] * 1.8, at[1] + n[1] * 1.8) ? n : [-n[0], -n[1]];
    return { id: d.id, at, inwards, floor: c.floor };
  })()`);
  const front = [door.at[0] - door.inwards[0] * 1.4, door.at[1] - door.inwards[1] * 1.4];
  const facing = Math.atan2(-door.inwards[0], -door.inwards[1]);
  const [there] = await Promise.all([walk(alice, ...front, door.floor, facing, -0.05, true), walk(bob, front[0] - door.inwards[0] * 1.6, front[1] - door.inwards[1] * 1.6, door.floor, facing, -0.05, true)]);
  ok('Alice walks to the front door', there < 0.3, `${there.toFixed(2)} m off`);
  if (!(await alice.evaluate(`briel.doors.isOpen('${door.id}')`))) await use(alice);
  await alice.sleep(1500);
  ok('it stands open on both pages', (await alice.evaluate(`briel.doors.isOpen('${door.id}')`)) && (await bob.evaluate(`briel.doors.isOpen('${door.id}')`)));
  await game.run(alice, bob);
  ok('both are still in the game', (await alice.evaluate('briel.net().rtt')) !== undefined && (await bob.evaluate('briel.net().rtt')) !== undefined);
  for (const [n, b] of [['Alice', alice], ['Bob', bob]]) {
    const errors = b.logs.filter((l) => /^(error|exception)/i.test(l));
    ok(`no errors on ${n}'s page`, !errors.length, errors.slice(0, 2).join(' | ').slice(0, 400));
  }
} finally {
  alice.close();
  bob.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
