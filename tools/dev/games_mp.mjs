// Two players at the games in the cafés (web/src/toys/play.ts), on a throwaway game server, through a dev server whose
// proxy points at it (API_PORT=<server port> npx vite --port <n>): they walk in through the front door, one starts a game
// and the other sees it, then takes part. And what the server must not take: a move out of turn, one from far away, and
// one that isn't a move at all.
// (pool in December: ?day=2027-04-20 behind the address, as for tools/dev/cafe_mp.mjs)
// (the café's regular, who plays against whoever is alone: --game regular at the dart board, regularpool at the table)
//   node tools/dev/games_mp.mjs --url http://localhost:5742/ --ports 9926,9927 [--game darts|pool|regular|regularpool|kicker|drums|keys|party|dance|church] [--quality medium] [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CHURCH_FLOOR, CHURCH_SWITCH, greetsAt, jesusAt, toMap, toPlan } from '../../web/shared/churchParty.mjs';
import { arrived, landed, launch, localOnly, options } from './cdp.mjs';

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
  globalThis.HAND = { fire: false, yaw: 0, pitch: 0, x: 0, y: 0, jump: false };
  const play = briel.toys().play, step = play.step.bind(play);
  play.step = (p, dt, i) => {
    const h = step({ ...p, yaw: p.yaw + HAND.yaw, pitch: p.pitch + HAND.pitch }, dt, { ...i, fireHeld: HAND.fire || i.fireHeld, moveX: HAND.x || i.moveX, moveY: HAND.y || i.moveY, jumpPressed: HAND.jump || i.jumpPressed });
    if (h) { h.turn = (h.turn ?? 0) + HAND.yaw; h.nod = (h.nod ?? 0) + HAND.pitch; }
    HAND.yaw = HAND.pitch = 0;
    HAND.jump = false;
    return h;
  };
})()`;

/** A page that joins the game together under `name`, by the café (as tools/dev/cafe_mp.mjs). */
async function player(port, name, spawn) {
  const b = await launch({ port, width: 1100, height: 700 });
  console.log(name, 'browser PID:', b.pid);
  const keep = { graphics: o.quality, lang: 'en', look: 'b0s3o1c0h0', spawn, playMode: 'explore', steps: 'done', auto: '0', thirdPerson: 'true', feedback: 'later' };
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.protocol === 'http:') for (const [k, v] of Object.entries(${JSON.stringify(keep)})) localStorage.setItem('briel.' + k, v);` });
  await b.send('Page.navigate', { url: o.url });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  await b.evaluate(`(() => {
    const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-mp=multi]').click();
    const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
    document.querySelector('#choose-kbm').click();
  })()`, false);
  await b.waitFor('!!window.briel', 180000);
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
/** Walked to (x, z) round what stands there, at 3.5 m/s (the server lets no one go faster), then turned to `yaw`; how far off it ended. */
const walk = (b, x, z, floor, yaw, pitch = -0.05) => b.evaluate(`(async () => {
  const p = briel.player, to = [${x}, ${z}];
  // The way over a grid of free places, a door's opening and all; from far off a wider one over streets and paths, up and down with the ground.
  const G = Math.hypot(p.x - to[0], p.z - to[1]) > 25 ? 0.4 : 0.2, MOST = 400;
  const id = (i, k) => i * 4096 + k, at = (i, k) => [to[0] + i * G, to[1] + k * G];
  const si = Math.round((p.x - to[0]) / G), sk = Math.round((p.z - to[1]) / G), from = new Map([[id(0, 0), null]]);
  const step = (i, k, feet) => { const [a, c] = at(i, k); const y = briel.world.groundAt(a, c, feet, 0.5).y; return Math.abs(y - feet) < 0.45 && briel.world.boxFree(a, c, 0, 0.24, 0.24, y + 0.35, y + 1.7) ? y : null; };
  let edge = [[0, 0, ${floor}]], late = performance.now();
  while (edge.length && !from.has(id(si, sk)) && from.size < 400000) {
    const next = [];
    for (const [i, k, feet] of edge) for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [ni, nk] = [i + di, k + dk];
      if (from.has(id(ni, nk)) || Math.abs(ni) > MOST || Math.abs(nk) > MOST) continue;
      const y = ni === si && nk === sk ? p.feet : step(ni, nk, feet);
      if (y === null) continue;
      from.set(id(ni, nk), [i, k]);
      next.push([ni, nk, y]);
    }
    edge = next;
    if (performance.now() - late > 30) { await new Promise((r) => setTimeout(r, 0)); late = performance.now(); } // the page goes on meanwhile
  }
  const way = [];
  if (from.has(id(si, sk))) for (let c = [si, sk]; c; c = from.get(id(c[0], c[1]))) way.push(at(...c));
  else return Math.hypot(p.x - to[0], p.z - to[1]);
  way.push(to);
  let last = performance.now();
  for (const [wx, wz] of way) for (let n = 0; n < 200; n++) {
    const d = Math.hypot(wx - p.x, wz - p.z);
    if (d < (wx === to[0] && wz === to[1] ? 0.02 : 0.12)) break; // (along a wall one is pushed back a little each frame: on to the next, but for the last)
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
    const state = (page) => page.evaluate(`(() => { const t = ${table}; const g = t?.game; return g && { players: g.players.map((p) => [p.name, p.left]), thrower: g.thrower, stuck: g.stuck, on: t.on, shown: t.stuck.length, winner: g.winner, bar: document.getElementById('game-line')?.innerText.replace(/\\s+/g, ' '), line: document.getElementById('prompt')?.textContent }; })()`);
    const off = await walk(alice, ...spot, b.floor, b.yaw);
    ok('Alice walks to the line', off < 0.1, `${off.toFixed(2)} m off`);
    ok('Bob comes and stands behind', (await walk(bob, ...by, b.floor, b.yaw)) < 0.1);
    await alice.waitFor(`!!briel.toys().play.near`, 20000).catch(() => {});
    ok('the game is offered', await alice.evaluate('!!briel.toys().play.near'));
    await use(alice);
    let [a, c] = [null, null];
    for (let i = 0; i < 40 && !(a?.players[0]?.[0] === A && c?.players[0]?.[0] === A); i++) { // the server's word comes late on a busy PC
      await alice.sleep(250);
      [a, c] = [await state(alice), await state(bob)];
    }
    await alice.sleep(1200); // her figure takes its stand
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
    await bob.evaluate(`briel.player.place(briel.player.x, briel.player.z, briel.player.feet, ${b.yaw + Math.PI}, 0)`, false);
    await bob.sleep(500);
    await use(bob);
    await bob.sleep(400);
    ok('his back to the board, nothing is offered to Bob', !(await state(bob)).on);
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
    ok('the score line says how it stands and whose throw it is', a.bar?.includes(String(a.players[0][1])) && a.bar?.includes(String(a.players[1][1])) && a.line !== c.line, JSON.stringify([a.bar, a.line, c.bar, c.line]));
    // To its end: each throws the most that still fits (the messages alone, as a page sends them).
    const at = (left) => {
      const ring = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
      let best = [0, 0, 0];
      for (let k = 0; k < 20; k++) for (const [by, r] of [[1, 135], [2, 166], [3, 103]]) {
        const n = ring[k] * by;
        if (n <= left && n > best[0]) best = [n, Math.round(Math.sin((k * Math.PI) / 10) * r), Math.round(Math.cos((k * Math.PI) / 10) * r)];
      }
      return best;
    };
    for (let i = 0; i < 60 && !a.winner; i++) {
      const [page, n] = a.thrower === A ? [alice, 0] : [bob, 1];
      const [, x, y] = at(a.players[n][1]);
      await page.evaluate(`briel.toys().play.send({ t: 'toy', at: 'sparrenhof', do: 'dart', x: ${x}, y: ${y} })`, false);
      await page.sleep(900);
      a = await state(alice);
    }
    await bob.sleep(400);
    c = await state(bob);
    ok('somebody has won, on both pages', !!a.winner && c.winner === a.winner, `${a.winner}; ${JSON.stringify(a.players)}`);
    await alice.sleep(1500);
    [a, c] = [await state(alice), await state(bob)];
    ok('it stands, and both are asked for another', a.players.some(([, n]) => n === 0) && [a, c].every((e) => /again/i.test(e.line ?? '')), JSON.stringify([a.bar, a.line, c.bar, c.line]));
    await shot(alice, 'darts-won');
    await use(bob);
    await bob.sleep(1200);
    const won = a.winner;
    [a, c] = [await state(alice), await state(bob)];
    ok('E: another one, from 301, and who lost begins', [a, c].every((e) => !e.winner && e.players.every(([, n]) => n === 301) && e.thrower === (won === A ? B : A)), JSON.stringify([won, a.thrower, a.players]));
    await bob.evaluate(`briel.toys().play.send({ t: 'toy', at: 'sparrenhof', do: 'join' })`, false);
    await bob.sleep(500);
    ok('asked again halfway through, it goes on', (await state(alice)).thrower === a.thrower && (await state(alice)).players.length === 2);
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

/** The café at the church as the Sparrenhof hands itself over (main.ts briel.sparrenhof): its plan, and whether its rooms are in: the floor by the pool table free, the table there. */
const KEET = `(globalThis.KEET ??= (() => {
  const get = (n) => fetch('/src/data/keet_' + n + '.json').then((r) => r.json());
  const k = { cafe: null, pool: null, get installed() { return !!briel.keet(); }, get drawn() {
    const free = (x, y) => { const b = k.pool, c = Math.cos(b.yaw), s = Math.sin(b.yaw); return briel.world.boxFree(b.x + x * c + y * s, b.z - x * s + y * c, 0, 0.2, 0.2, b.floor + 0.35, b.floor + 0.7); };
    return !!k.cafe && !!k.pool && !!briel.keet() && free(0.4, 1.2) && !free(0, 0);
  } };
  Promise.all([import('/shared/keet.mjs'), import('/shared/toyPlaces.mjs'), get('shell'), get('rooms')]).then(([m, p, shell, rooms]) => { k.cafe = m.makeKeet(shell, rooms); k.pool = p.POOLS[0]; });
  return k;
})())`;

/** Pool in the church café: the same shot ends the same on both pages, and as the server played it. */
const POOL = {
  spawn: 'church',
  cafe: KEET,
  async run(alice, bob) {
    const b = await alice.evaluate(`import('/shared/toyPlaces.mjs').then((m) => m.POOLS[0])`, true);
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    // From the table's own plan to the world, and the camera's turn that looks along (x, y) on it.
    const at = (x, y) => [b.x + x * c + y * s, b.z - x * s + y * c];
    const along = (x, y) => Math.atan2(-(x * c + y * s), x * s - y * c);
    const table = `briel.toys().play.tables.get('${b.id}')`;
    const state = (page) => page.evaluate(`(() => { const t = ${table}, g = t?.game; if (!g) return null;
      const lie = (l) => JSON.stringify(l.map((q) => (q.on ? [Math.round(q.x * 1e4), Math.round(q.y * 1e4)] : 0)));
      return { players: g.players.map((p) => [p.name, p.shots, p.balls]), turn: g.players[g.turn]?.name, balls: lie(g.balls), seen: lie(t.balls), left: g.left, on: t.on }; })()`);
    const ready = (page) => page.waitFor(`(() => { const t = ${table}; return t.on && t.up && t.there && Math.abs(t.turnBy) < 0.002 && t.seats.get(t.name).body.down > 0.9; })()`, 30000);
    const still = (page) => page.waitFor(`(() => { const t = ${table}; return !t.under && t.racking <= 0 && !t.game.until; })()`, 40000);
    /** A shot along (x, y) on the table with `k` (0 to 1) of all there is; both pages wait until everything lies still. */
    const strike = async (page, x, y, k, name) => {
      await ready(page);
      await page.evaluate(`{ const t = ${table}, by = ${along(x, y)} - t.yaw; HAND.yaw = Math.atan2(Math.sin(by), Math.cos(by)); }`, false);
      await page.sleep(500);
      await ready(page);
      if (name) await shot(page === alice ? bob : alice, `${name}-aims`);
      await page.evaluate('HAND.fire = true', false);
      await page.sleep(400);
      await page.evaluate(`${table}.held = (1.35 / Math.PI) * Math.acos(1 - 2 * ${k}); HAND.fire = false`, false);
      await page.sleep(900);
      if (name) await shot(page === alice ? bob : alice, `${name}-rolls`);
      await Promise.all([still(alice), still(bob)]);
    };
    const same = async () => {
      const [p, q] = [await state(alice), await state(bob)];
      return [p.balls === q.balls && p.seen === p.balls && q.seen === q.balls && JSON.stringify(p.players) === JSON.stringify(q.players) && p.turn === q.turn, p, q];
    };
    ok('Alice walks to the table', (await walk(alice, ...at(0.4, 1.2), b.floor, along(0, -1), -0.25)) < 0.1);
    ok('Bob comes and stands by', (await walk(bob, ...at(-1.75, 0.5), b.floor, along(1, -0.2), -0.2)) < 0.1);
    await alice.waitFor('!!briel.toys().play.near', 20000).catch(() => {});
    ok('the game is offered', await alice.evaluate('!!briel.toys().play.near'));
    await use(alice);
    let [a, d] = [null, null];
    for (let i = 0; i < 40 && !(a?.players[0]?.[0] === A && d?.players[0]?.[0] === A); i++) {
      await alice.sleep(250);
      [a, d] = [await state(alice), await state(bob)];
    }
    ok('Alice plays, and Bob is told', a?.players[0]?.[0] === A && d?.players[0]?.[0] === A, JSON.stringify([a?.players, d?.players]));
    await strike(alice, 1, 0.02, 0.8, 'pool-alice-breaks');
    let [fine, p, q] = await same();
    ok('the break ends the same on both pages', fine && p.players[0][1] > 0, `${p.left} left; ${JSON.stringify(q.players)}`);
    // The two of them.
    await use(bob);
    await bob.sleep(1800);
    [a, d] = [await state(alice), await state(bob)];
    ok('Bob takes part: racked anew, Alice first', d.on && a.players.length === 2 && a.players.every(([, n, l]) => !n && !l) && a.left === 15 && a.turn === A, JSON.stringify(a.players));
    await bob.evaluate(`briel.toys().play.send({ t: 'toy', at: '${b.id}', do: 'shot', x: 10000, y: 0, v: 500, top: 0 })`, false);
    await bob.sleep(500);
    ok('a shot out of turn does nothing', (await state(alice)).players.every(([, n]) => !n));
    for (const m of [{ x: 0.5, y: 0, v: 300, top: 0 }, { x: 10000, y: 0, v: 99999, top: 0 }, { x: '1', y: 0, v: 300, top: 0 }, { x: 0, y: 0, v: 300, top: 0 }, { x: 10000, y: 0, v: 300, top: 5000 }, {}]) {
      await alice.evaluate(`briel.toys().play.send({ t: 'toy', at: '${b.id}', do: 'shot', ...${JSON.stringify(m)} })`, false);
      await alice.sleep(450);
    }
    ok('nor does what is no shot', (await state(alice)).players.every(([, n]) => !n));
    // Softly into the near cushion: nothing goes down, so it is Bob's shot.
    await strike(alice, -1, 0.3, 0.12, 'pool-alice-soft');
    [fine, p] = await same();
    ok('after a shot that pots nothing it is Bob\'s', fine && p.turn === B, JSON.stringify(p.players));
    await strike(bob, 1, 0.05, 0.75, 'pool-bob-breaks');
    [fine, p] = await same();
    ok('his shot ends the same on both pages', fine && p.players[1][1] > 0, `${p.left} left; ${JSON.stringify(p.players)}`);
    await shot(alice, 'pool-after-bob');
    await use(bob);
    await bob.sleep(700);
    ok('Bob stops: Alice plays on', (await state(alice)).players.length === 1 && !(await state(bob)).on);
    // Further off than the server lets anyone play from (server/toyTables.mjs reach): the first free place there.
    const far = await bob.evaluate(`(() => { for (let r = 3.4; r < 6; r += 0.2) for (let k = 0; k < 24; k++) {
      const x = ${b.x} + Math.cos(k * 0.262) * r, z = ${b.z} + Math.sin(k * 0.262) * r;
      if (${KEET}.cafe.contains(x, z) && Math.abs(briel.world.groundAt(x, z, ${b.floor}, 0.5).y - ${b.floor}) < 0.05 && briel.world.boxFree(x, z, 0, 0.3, 0.3, ${b.floor} + 0.3, ${b.floor} + 1.7)) return [x, z];
    } return null; })()`);
    ok('Bob walks off a little', !!far && (await walk(bob, ...far, b.floor, 0)) < 0.1, `${far && Math.hypot(far[0] - b.x, far[1] - b.z).toFixed(1)} m from the table`);
    await bob.evaluate(`briel.toys().play.send({ t: 'toy', at: '${b.id}', do: 'join' })`, false);
    await bob.sleep(600);
    ok('from too far away nobody gets in', (await state(alice)).players.length === 1);
    await use(alice);
    await alice.sleep(700);
    ok('the table is free again', !(await state(bob)).players.length);
  },
};

/** Someone at the rods: the nearest man goes after the ball, no faster than a hand, and kicks it when it is at his feet. */
const PLAYER = (table) => `(async () => {
  const S = await import('/shared/kicker.mjs');
  globalThis.PLAYS = false;
  const play = briel.toys().play, step = play.step.bind(play);
  let held = 0, long = 0.3, rest = 0;
  play.step = (p, dt, i) => {
    const t = ${table};
    if (PLAYS && t?.there) {
      const w = t.ahead.w, d = t.side ? -1 : 1, [x, y, vx, vy] = w.b.map((v) => v * d);
      const mine = S.OWN[t.side].filter((_, k) => S.holds(w, t.side, k)).map((n) => ({ n, rod: S.RODS[n], ahead: x - S.RODS[n].x * d }));
      const { n, rod, ahead } = mine.sort((a, b) => (a.ahead < -0.075) - (b.ahead < -0.075) || Math.abs(a.ahead) - Math.abs(b.ahead))[0];
      const to = Math.max(-0.32, Math.min(0.32, vx < -0.2 && ahead > 0 ? y - (vy * ahead) / vx : y));
      // The man who gets there soonest, and gets there at all.
      const goes = Array.from({ length: rod.men }, (_, j) => {
        const off = to - (j - (rod.men - 1) / 2) * rod.gap, slid = Math.max(-rod.travel, Math.min(rod.travel, off));
        return { go: slid - w.s[n] * d, miss: Math.abs(off - slid) };
      });
      const { go } = goes.sort((a, b) => Math.abs(a.go) + 3 * a.miss - Math.abs(b.go) - 3 * b.miss)[0];
      if (w.on && Math.abs(go) > 0.012) HAND.pitch = -Math.max(-1.1 * dt, Math.min(1.1 * dt, go)) / 0.55;
      const feet = w.on && ahead > -0.075 && ahead < 0.08 && Math.abs(go) < 0.035;
      rest -= dt;
      held = HAND.fire ? held + dt : 0;
      if (HAND.fire && held > long) { HAND.fire = false; rest = 0.25; }
      else if (!HAND.fire && feet && rest < 0) { HAND.fire = true; long = Math.hypot(vx, vy) > 0.7 ? 0.1 : 0.15 + 0.3 * Math.random(); }
    }
    return step(p, dt, i);
  };
})()`;
const KICKER = {
  spawn: 'sparrenhof',
  cafe: 'briel.sparrenhof()',
  async run(alice, bob) {
    const b = await alice.evaluate(`import('/shared/toyPlaces.mjs').then((m) => m.KICKERS[0])`, true);
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const at = (x, y) => [b.x + x * c + y * s, b.z - x * s + y * c];
    const along = (x, y) => Math.atan2(-(x * c + y * s), x * s - y * c);
    const table = `briel.toys().play.tables.get('${b.id}')`;
    const state = (page) => page.evaluate(`(() => { const t = ${table}; if (!t) return null; const w = t.w;
      return { players: [...t.players].map(([n, p]) => [n, p.side]), side: t.side, on: t.on, there: t.there, score: t.ahead.score, ball: w.on ? w.b.slice(0, 2) : null, s: [...w.s], a: [...w.a], live: t.ahead.live, seen: t.root.visible }; })()`);
    const send = (page, m) => page.evaluate(`briel.toys().play.send({ t: 'toy', at: '${b.id}', ...${JSON.stringify(m)} })`, false);
    ok('Alice walks to the table', (await walk(alice, ...at(-0.2, 1.25), b.floor, along(0, -1), -0.3)) < 0.1);
    ok('Bob comes to its other side', (await walk(bob, ...at(0.3, -1.3), b.floor, along(0, 1), -0.3)) < 0.1);
    for (const page of [alice, bob]) {
      await page.evaluate(PLAYER(table), true);
      await page.waitFor(`${table}?.root.visible`, 60000).catch(() => {});
    }
    ok('the game is offered', await alice.evaluate(`briel.toys().play.near?.kind === 'kicker'`));
    await use(alice);
    await alice.waitFor(`${table}.there`, 6000).catch(() => {});
    await alice.sleep(1500);
    let [p, q] = [await state(alice), await state(bob)];
    ok('Alice plays on her side, and Bob sees the table move', p.there && p.live && q.live && JSON.stringify([p.players, q.players]) === JSON.stringify([[[A, 0]], [[A, 0]]]), JSON.stringify([p.players, q.players]));
    // Her hands: towards her, and her men turned; the server and Bob's page have the same.
    await alice.evaluate('HAND.pitch = -0.12; HAND.x = 1', false);
    await alice.sleep(900);
    [p, q] = [await state(alice), await state(bob)];
    const far = Math.max(...p.s.map((v, i) => (i % 2 && i !== 3 && i !== 5 ? 0 : Math.abs(v - q.s[i]))));
    ok('her rods go where her hands go, on both pages', p.s.some((v) => Math.abs(v) > 0.03) && p.a.some((v) => v > 1) && q.a.some((v) => v > 1), `${far.toFixed(4)} m apart at most`);
    await shot(bob, 'kicker-alice-alone');
    await alice.evaluate('HAND.x = 0', false);
    await use(bob);
    await bob.waitFor(`${table}.there`, 6000).catch(() => {});
    await bob.sleep(1200);
    [p, q] = [await state(alice), await state(bob)];
    ok('Bob takes the other side, and it starts again', q.there && q.side === 1 && p.players.length === 2 && !p.score[0] && !p.score[1] && !q.score[0] && !q.score[1], JSON.stringify(q.players));
    for (const m of [{ f: 1e9, v: [0, 0, 0, 0] }, { f: 'x', v: [0, 0, 0, 0] }, { f: 100, v: [70000, 0, 0, 0] }, { f: 100, v: [0, 9000, 0, 0] }, { f: 100, v: new Array(500).fill(0) }, {}]) await send(bob, { do: 'rods', ...m });
    for (const page of [alice, bob]) await page.evaluate('PLAYS = true', false);
    await alice.sleep(6000);
    await shot(alice, 'kicker-alice');
    await shot(bob, 'kicker-bob');
    // How far the two pages' balls are from each other while it rolls: asked at the same moment as nearly as may be. Until
    // a goal has fallen; with fewer than some ten frames a second (two browsers on a busy graphics chip) nobody can play.
    const apart = [];
    const frames = (page) => page.evaluate('new Promise((r) => { const t = performance.now(); let n = 0; const f = () => { n++; performance.now() - t < 3000 ? requestAnimationFrame(f) : r(Math.round((n * 1000) / (performance.now() - t))); }; f(); })', true);
    const fps = await Promise.all([frames(alice), frames(bob)]);
    for (let i = 0; i < 160 && (i < 40 || !(p.score[0] + p.score[1])); i++) {
      await alice.sleep(600);
      [p, q] = await Promise.all([state(alice), state(bob)]);
      if (p.ball && q.ball) apart.push(Math.hypot(p.ball[0] - q.ball[0], p.ball[1] - q.ball[1]));
    }
    apart.sort((a, d) => a - d);
    await shot(alice, 'kicker-alice-later');
    for (const page of [alice, bob]) await page.evaluate('PLAYS = false; HAND.fire = false', false);
    await alice.sleep(800);
    [p, q] = [await state(alice), await state(bob)];
    ok('they play, and goals count the same on both pages', p.score[0] + p.score[1] > 0 && String(p.score) === String(q.score), `${p.score}; the balls ${apart[apart.length >> 1]?.toFixed(3)} m apart in the middle case; ${fps.join(' and ')} frames a second`);
    await use(bob);
    await bob.sleep(900);
    [p, q] = [await state(alice), await state(bob)];
    ok('Bob stops: Alice plays on against the café', p.players.length === 1 && p.live && p.on && !q.on, JSON.stringify(p.players));
    ok('Bob walks off', (await walk(bob, ...at(3.1, -1.2), b.floor, 0)) < 0.1);
    await send(bob, { do: 'join' });
    await bob.sleep(600);
    ok('from too far away nobody gets in', (await state(alice)).players.length === 1);
    await use(alice);
    await alice.sleep(900);
    q = await state(bob);
    ok('the table is free again', !q.players.length && !q.live);
  },
};

/** The drums on the Sparrenhof's stage: who stands in the hall hears what is played, in its rhythm, and sees who plays it. */
const DRUMS = {
  spawn: 'sparrenhof',
  cafe: 'briel.sparrenhof()',
  async run(alice, bob) {
    const b = await alice.evaluate(`import('/shared/toyPlaces.mjs').then((m) => m.DRUMS[0])`, true);
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const at = (x, y) => [b.x + x * c + y * s, b.z - x * s + y * c];
    const along = (x, y) => Math.atan2(-(x * c + y * s), x * s - y * c);
    const table = `briel.toys().play.tables.get('${b.id}')`;
    const state = (page) => page.evaluate(`(() => { const t = ${table}; return t && { who: t.who, on: t.on, there: t.there, offer: t.offer(), claps: CROWD.pulse.on, bpm: Math.round(CROWD.pulse.rate * 60), sits: t.drummer.at > 0.9, seen: t.root.visible }; })()`);
    const send = (page, m) => page.evaluate(`briel.toys().play.send({ t: 'toy', at: '${b.id}', ...${JSON.stringify(m)} })`, false);
    ok('Alice walks up on the stage', (await walk(alice, ...at(0.75, -1.15), b.floor, along(-0.4, 1), -0.3)) < 0.1);
    ok('Bob stands in the hall', (await walk(bob, ...at(0.9, -3), b.floor - 0.3, along(-0.25, 1), 0)) < 0.1);
    for (const page of [alice, bob]) {
      await page.waitFor(`${table}?.root.visible`, 60000).catch(() => {});
      // What each page lets sound, and when (s).
      await page.evaluate(`(async () => { globalThis.CROWD = (await import('/src/toys/crowd.ts')).audience; const t = ${table}, s = t.hit.bind(t); globalThis.HEARD = []; t.hit = (p, h, w) => { HEARD.push([p, performance.now() / 1000 + w]); s(p, h, w); }; })()`, true);
    }
    await alice.waitFor('!!briel.toys().play.near', 20000).catch(() => {});
    ok('the drums are offered', await alice.evaluate(`briel.toys().play.near?.kind === 'drums'`));
    await use(alice);
    await alice.waitFor(`${table}.there`, 9000).catch(() => {});
    await alice.sleep(1500);
    let [p, q] = [await state(alice), await state(bob)];
    ok('Alice sits at them, and Bob sees her there', p.there && p.who === A && q.who === A && q.sits && q.offer === 'full', JSON.stringify([p, q]));
    // A rock rhythm at 100: the hat on every half, bass and snare in turn.
    await alice.evaluate(`(() => { const play = briel.toys().play, step = play.step.bind(play), from = performance.now(); let was = -1; globalThis.PLAYS = true;
      play.step = (...a) => { const n = (performance.now() - from) / 300, i = Math.floor(n); HAND.x = PLAYS && n - i < 0.5 ? -1 : 0; if (PLAYS && i !== was && i % 4 === 0) HAND.jump = true; HAND.y = PLAYS && i % 4 === 2 && n - i < 0.5 ? -1 : 0; was = i; return step(...a); }; })()`, false);
    await alice.sleep(7000);
    await shot(bob, 'drums-bob-sees-alice');
    await alice.sleep(700);
    await shot(bob, 'drums-bob-sees-alice-2');
    await shot(alice, 'drums-alice');
    await alice.sleep(5000);
    [p, q] = [await state(alice), await state(bob)];
    ok('the café claps along on both pages, as fast', p.claps && q.claps && Math.abs(p.bpm - q.bpm) < 5, `${p.bpm} and ${q.bpm} a minute`);
    await alice.evaluate('PLAYS = false', false);
    await alice.sleep(1200);
    const [mine, his] = [await alice.evaluate('HEARD.splice(0)'), await bob.evaluate('HEARD.splice(0)')];
    ok('Bob hears every blow, the same drums', mine.length > 40 && mine.map((e) => e[0]).join() === his.map((e) => e[0]).join(), `${mine.length} and ${his.length}`);
    const off = mine.slice(1).map((e, i) => Math.abs(e[1] - mine[i][1] - ((his[i + 1]?.[1] ?? 9) - his[i][1]))).sort((x, y) => x - y);
    ok('in her rhythm', off[Math.floor(off.length * 0.9)] < 0.03, `from one blow to the next ${(1000 * off[off.length >> 1]).toFixed(0)} ms off in the middle case, ${(1000 * off[Math.floor(off.length * 0.9)]).toFixed(0)} in nine of ten`);
    // What the server must not pass on: from someone who isn't at them, and what is no music.
    await send(bob, { do: 'join' });
    await bob.sleep(200);
    await send(bob, { do: 'notes', v: [1, 80, 0] });
    for (const m of [{ v: [1, 80] }, { v: [99, 80, 0] }, { v: [1, 800, 0] }, { v: [1, 0.5, 0] }, { v: 'boom' }, { v: new Array(300).fill(1) }, {}]) await send(alice, { do: 'notes', ...m });
    await alice.sleep(900);
    ok('nobody else is heard from there, and made-up numbers are nothing', !(await alice.evaluate('HEARD.length')) && !(await bob.evaluate('HEARD.length')) && (await state(bob)).who === A);
    for (let i = 0; i < 25; i++) await send(alice, { do: 'notes', v: new Array(12).fill([7, 100, 1]).flat() });
    await alice.sleep(1200);
    const flood = await bob.evaluate('HEARD.splice(0).length');
    ok('of three hundred cymbals at once only a few get through', flood > 0 && flood <= 72, String(flood));
    await use(alice);
    await alice.sleep(1500);
    [p, q] = [await state(alice), await state(bob)];
    ok('Alice gets up: the stool is free', !p.on && !p.who && !q.who && q.offer === 'play', JSON.stringify([p.who, q.who]));
    await send(bob, { do: 'join' }); // (from the hall, 3 m off)
    await bob.sleep(600);
    ok('from too far away nobody gets in', !(await state(alice)).who);
    await shot(bob, 'drums-free-again');
  },
};

/** The keyboard beside them: whoever stands in the hall hears the keys go down and up, on the voice chosen, and sees who plays. */
const KEYS = {
  spawn: 'sparrenhof',
  cafe: 'briel.sparrenhof()',
  async run(alice, bob) {
    const b = await alice.evaluate(`import('/shared/toyPlaces.mjs').then((m) => m.KEYBOARDS[0])`, true);
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const at = (x, y) => [b.x + x * c + y * s, b.z - x * s + y * c];
    const along = (x, y) => Math.atan2(-(x * c + y * s), x * s - y * c);
    const table = `briel.toys().play.tables.get('${b.id}')`;
    const state = (page) => page.evaluate(`(() => { const t = ${table}; return t && { who: t.who, on: t.on, there: t.there, offer: t.offer(), voice: t.voice, held: t.theirs.size + t.down.size, stands: t.pianist.at > 0.9, seen: t.root.visible, tune: t.follow.tune.id, at: t.follow.at }; })()`);
    const send = (page, m) => page.evaluate(`briel.toys().play.send({ t: 'toy', at: '${b.id}', ...${JSON.stringify(m)} })`, false);
    ok('Alice walks up on the stage', (await walk(alice, ...at(0.3, -0.78), b.floor, along(-0.1, 1), -0.3)) < 0.1);
    ok('Bob stands in the hall', (await walk(bob, ...at(0.6, -2.7), b.floor - 0.3, along(-0.2, 1), -0.1)) < 0.1);
    for (const page of [alice, bob]) {
      await page.waitFor(`${table}?.root.visible`, 60000).catch(() => {});
      // What each page lets sound: a key down or up again, and when (s).
      await page.evaluate(`(async () => {
        const { band } = await import('/src/toys/bandSound.ts'); globalThis.HEARD = [];
        const time = (when) => performance.now() / 1000 + (when > 0 ? when - band.now : 0);
        const press = band.press.bind(band), release = band.release.bind(band);
        band.press = (v, n, h, a, when = 0) => { HEARD.push([n, time(when)]); return press(v, n, h, a, when) ?? { n, off: Infinity, dumb: true }; };
        band.release = (k, when = 0) => { if (!k || k.off < Infinity) return; HEARD.push([-k.n, time(when)]); if (k.dumb) k.off = 0; else release(k, when); };
      })()`, true);
    }
    await alice.waitFor('!!briel.toys().play.near', 20000).catch(() => {});
    ok('the keyboard is offered', await alice.evaluate(`briel.toys().play.near?.kind === 'keys'`));
    await use(alice);
    await alice.waitFor(`${table}.there`, 9000).catch(() => {});
    await alice.sleep(1500);
    let [p, q] = [await state(alice), await state(bob)];
    ok('Alice stands at it, and Bob sees her there', p.there && p.who === A && q.who === A && q.stands && q.offer === 'full', JSON.stringify([p, q]));
    // The tune that lights up, by the number keys, as fast as this test can: its first 16 notes.
    const row = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76];
    for (let i = 0; i < 16; i++) {
      const n = (row.indexOf(await alice.evaluate(`${table}.follow.next`)) + 1) % 10;
      await key(alice, `Digit${n}`, `${n}`, 48 + n);
      await alice.sleep(60);
      if (i === 9) await shot(bob, 'keys-bob-sees-alice');
      if (i === 12) await shot(alice, 'keys-alice');
    }
    ok('sixteen notes of the tune', (await state(alice)).at === 16, (await state(alice)).tune);
    await alice.sleep(3200); // the left hand lets go
    const [mine, his] = [await alice.evaluate('HEARD.splice(0)'), await bob.evaluate('HEARD.splice(0)')];
    ok('Bob hears every key go down and up, the same ones', mine.length > 40 && mine.map((e) => e[0]).join() === his.map((e) => e[0]).join(), `${mine.length} and ${his.length}`);
    const off = mine.slice(1).map((e, i) => Math.abs(e[1] - mine[i][1] - ((his[i + 1]?.[1] ?? 9) - his[i][1]))).sort((x, y) => x - y);
    ok('in her rhythm', off[Math.floor(off.length * 0.9)] < 0.03, `${(1000 * off[off.length >> 1]).toFixed(0)} ms off in the middle case, ${(1000 * off[Math.floor(off.length * 0.9)]).toFixed(0)} in nine of ten`);
    ok('no key stays down', !(await state(alice)).held && !(await state(bob)).held);
    await key(alice, 'Space', ' ', 32);
    await alice.sleep(700);
    [p, q] = [await state(alice), await state(bob)];
    ok('another voice, on both pages', p.voice === 1 && q.voice === 1, `${p.voice} and ${q.voice}`);
    // What the server must not pass on: from someone who isn't at it, and what is no music.
    await send(bob, { do: 'join' });
    await bob.sleep(200);
    await send(bob, { do: 'notes', v: [60, 80, 0] });
    for (const m of [{ v: [60, 80] }, { v: [35, 80, 0] }, { v: [97, 80, 0] }, { v: [4, 80, 0] }, { v: [0, 0, 0] }, { v: [60, 800, 0] }, { v: [60, 0.5, 0] }, { v: [60, 80, -5] }, { v: 'boom' }, { v: new Array(300).fill(60) }, {}]) await send(alice, { do: 'notes', ...m });
    await alice.sleep(900);
    ok('nobody else is heard from there, and made-up numbers are nothing', !(await alice.evaluate('HEARD.length')) && !(await bob.evaluate('HEARD.length')) && (await state(bob)).who === A);
    for (let i = 0; i < 25; i++) await send(alice, { do: 'notes', v: new Array(12).fill(0).flatMap((_, k) => [48 + k, 100, 1]) });
    await alice.sleep(1200);
    const flood = await bob.evaluate('HEARD.splice(0).filter((e) => e[0] > 0).length');
    ok('of three hundred keys at once only a few get through', flood > 0 && flood <= 96, String(flood));
    await bob.sleep(8500);
    ok('and those that never come up end by themselves', !(await state(bob)).held);
    // She walks away with a key still down.
    await alice.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit3', key: '3', windowsVirtualKeyCode: 51 });
    await alice.sleep(500);
    const held = (await state(bob)).held;
    await use(alice);
    await alice.sleep(1500);
    await alice.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit3', key: '3', windowsVirtualKeyCode: 51 });
    [p, q] = [await state(alice), await state(bob)];
    ok('Alice stops with a key down: it is let go of, and the place is free', held > 0 && !q.held && !p.held && !p.on && !p.who && !q.who && q.offer === 'play', JSON.stringify([held, p, q]));
    await send(bob, { do: 'join' }); // (from the hall, 2.8 m off)
    await bob.sleep(600);
    ok('from too far away nobody gets in', !(await state(alice)).who);
    await shot(bob, 'keys-free-again');
  },
};

/** The switch by the stage: one of them pulls it, and for both the party is on, as far along, with the same music; then off. */
const PARTY = {
  spawn: 'sparrenhof',
  cafe: 'briel.sparrenhof()',
  async run(alice, bob) {
    const b = await alice.evaluate(`import('/shared/toyPlaces.mjs').then((m) => m.SWITCHES[0])`, true);
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const at = (x, z) => [b.x + x * c + z * s, b.z - x * s + z * c];
    const table = `briel.toys().play.tables.get('${b.id}')`;
    const state = (page) => page.evaluate(`(() => { const t = ${table}; return t && { t: t.t, offer: t.offer(), shut: t.shut, lever: t.lever, on: t.on, turn: t.look?.ball.rotation.y, seen: t.root.visible }; })()`);
    const both = () => Promise.all([state(alice), state(bob)]);
    const send = (page, m) => page.evaluate(`briel.toys().play.send({ t: 'toy', at: '${b.id}', do: 'party', ...${JSON.stringify(m)} })`, false);
    ok('Alice walks to the switch', (await walk(alice, ...at(0.15, 0.95), b.floor, b.yaw, -0.2)) < 0.1);
    ok('Bob stands in the hall', (await walk(bob, ...at(-3.6, 4.6), b.floor, b.yaw - 0.45, 0)) < 0.1);
    for (const page of [alice, bob]) {
      await page.waitFor(`${table}?.root.visible`, 60000).catch(() => {});
      for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: 700, y: 300, button: 'left', clickCount: 1 }); // the sound's clock only runs after a click
      // What each page lets sound out of the loudspeakers, and when (s into the party); who is seen at the lever; and how often the party came or went.
      await page.evaluate(`(async () => {
        const { band } = await import('/src/toys/bandSound.ts'), t = ${table};
        globalThis.HEARD = []; globalThis.AT = new Set(); globalThis.TURNS = 0;
        const into = (when) => performance.now() / 1000 + when - band.now - t.since;
        const hit = band.hit.bind(band), press = band.press.bind(band), figure = t.figure.bind(t), set = t.set.bind(t);
        band.hit = (p, h, a, when = 0) => { if (a === 'speakers') HEARD.push([p, into(when)]); return hit(p, h, a, when); };
        band.press = (v, n, h, a, when = 0) => { if (a === 'speakers') HEARD.push([v + n, into(when)]); return press(v, n, h, a, when); };
        t.figure = (who, ...a) => { AT.add(who); return figure(who, ...a); };
        t.set = (ms) => { const was = t.since === null; set(ms); if (was !== (t.since === null)) TURNS++; };
      })()`, true);
    }
    await alice.waitFor('!!briel.toys().play.near', 20000).catch(() => {});
    ok('the switch is offered', await alice.evaluate(`briel.toys().play.near?.kind === 'party'`));
    let [p, q] = await both();
    ok('no party yet, on both pages', p.t === null && q.t === null && p.offer === 'play' && q.lever === 0, JSON.stringify([p, q]));
    await use(alice);
    await alice.sleep(400);
    await shot(bob, 'party-bob-sees-alice');
    await alice.sleep(1400);
    [p, q] = await both();
    ok('Alice pulls it: the party is on for both, as far along', p.t > 0.3 && Math.abs(p.t - q.t) < 0.35 && p.offer === 'join' && p.lever === 1 && q.lever === 1, `${p.t?.toFixed(2)} s and ${q.t?.toFixed(2)} s`);
    ok('Bob saw her at the lever', await bob.evaluate(`AT.has('${A}')`));
    ok('and she is free again', !p.on);
    // Again at once: the server lets nobody pull it twice in three seconds; nor from further off, nor to what isn't on or off.
    await send(alice, { on: 0 });
    await alice.sleep(300);
    ok('not off again within three seconds', (await both()).every((e) => e.t !== null));
    await alice.sleep(3200);
    await send(bob, { on: 0 });
    for (const on of [2, -1, 0.5, '0', null, true, false, [], {}]) await send(alice, { on });
    await send(alice, {});
    await alice.sleep(900);
    ok('nor by someone who stands in the hall, nor by made-up values', (await both()).every((e) => e.t !== null));
    await bob.sleep(6000);
    const [mine, his] = [await alice.evaluate('HEARD'), await bob.evaluate('HEARD')];
    // Each sound of hers beside the nearest of the same name of his, while both play: a page that lay still for a moment on a
    // full PC leaves out what it missed, and one missing sound must not shift all that come after it.
    const from = Math.max(mine[0]?.[1] ?? NaN, his[0]?.[1] ?? NaN) + 0.1, until = Math.min(mine.at(-1)?.[1] ?? NaN, his.at(-1)?.[1] ?? NaN) - 0.1;
    const hers = mine.filter((e) => e[1] >= from && e[1] <= until), n = hers.length;
    const off = hers.map((e) => Math.min(9, ...his.filter((h) => h[0] === e[0]).map((h) => Math.abs(h[1] - e[1])))).sort((x, y) => x - y);
    ok('the same music on both, in its place', n > 60 && off[Math.floor(n * 0.9)] < 0.06, `${n} sounds, ${(1000 * off[n >> 1]).toFixed(0)} ms apart in the middle case, ${(1000 * off[Math.floor(n * 0.9)]).toFixed(0)} in nine of ten; ${mine.length} and ${his.length} heard`);
    [p, q] = await both();
    ok('the ball stands the same way', Math.abs(p.turn - q.turn) < 0.05, `${p.turn?.toFixed(3)} and ${q.turn?.toFixed(3)} rad`);
    await shot(bob, 'party-bob');
    await shot(alice, 'party-alice');
    // Sixty at once, on and off by turns: one of them counts.
    await bob.evaluate('TURNS = 0', false);
    for (let i = 0; i < 60; i++) await send(alice, { on: i % 2 });
    await alice.sleep(2200);
    ok('of sixty pulls at once one counts', (await bob.evaluate('TURNS')) === 1, String(await bob.evaluate('TURNS')));
    [p, q] = await both();
    ok('it is off for both', p.t === null && q.t === null, JSON.stringify([p.t, q.t]));
    await alice.sleep(1500);
    await walk(bob, ...at(-0.55, 0.9), b.floor, b.yaw - 0.4, -0.2);
    await bob.waitFor(`briel.toys().play.near?.kind === 'party'`, 9000).catch(() => {});
    await use(bob);
    await bob.sleep(1800);
    [p, q] = await both();
    ok('Bob starts it again', p.t !== null && q.t !== null && Math.abs(p.t - q.t) < 0.35 && (await alice.evaluate(`AT.has('${B}')`)));
    await bob.sleep(3000);
    await use(bob);
    await bob.sleep(1800);
    [p, q] = await both();
    ok('and stops it: the lever is up on both pages', p.t === null && q.t === null && !p.lever && !q.lever, JSON.stringify([p, q]));
  },
};

/** The café's guests at that party: the same people at the same place in the same dance for both, and one of them comes over to whoever dances. */
const DANCE = {
  spawn: 'sparrenhof',
  cafe: 'briel.sparrenhof()',
  async run(alice, bob) {
    const [b, f] = await alice.evaluate(`import('/shared/toyPlaces.mjs').then(async (m) => [m.SWITCHES[0], (await import('/shared/partyGuests.mjs')).FLOOR])`, true);
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const at = (x, z) => [b.x + x * c + z * s, b.z - x * s + z * c];
    const floor = `briel.toys().play.tables.get('${f.id}')`;
    const send = (page, m) => page.evaluate(`briel.toys().play.send({ t: 'toy', at: '${f.id}', ...${JSON.stringify(m)} })`, false);
    ok('Alice walks to the switch', (await walk(alice, ...at(0.15, 0.95), b.floor, b.yaw, -0.2)) < 0.1);
    ok('Bob stands in the hall', (await walk(bob, 673.4, 960.4, b.floor, -2.2, 0)) < 0.1);
    await alice.waitFor(`briel.toys().play.near?.kind === 'party'`, 20000).catch(() => {});
    await use(alice);
    // Every picture on both pages: where each guest is, which dance, and where both hands are.
    for (const page of [alice, bob]) {
      await page.waitFor('!!briel.villagers.party', 30000).catch(() => {});
      await page.evaluate(`(async () => {
        const { BODY } = await import('/src/world/dances.ts'), { partyPeople } = await import('/src/world/partyPeople.ts'), q = briel.villagers.party, L = BODY.indexOf('HandL') * 3, R = BODY.indexOf('HandR') * 3;
        const [begin, person, write] = ['begin', 'person', 'write'].map((n) => q[n].bind(q));
        globalThis.SEEN = []; globalThis.PARTY = partyPeople; globalThis.LOOK = false;
        let now = null;
        q.begin = (...a) => { now = LOOK ? { t: Date.now(), g: {} } : null; if (now) SEEN.push(now); return begin(...a); };
        q.person = (v, a, ...r) => { if (now) now.g[a.g.id] = [v.x, v.z, null, 0, 0, 0, 0, 0, 0, a.with?.who ?? null]; const row = person(v, a, ...r); if (now) now.g[a.g.id][2] = row < 0 ? null : q.doing[a.g.id].act?.clip.name + (q.doing[a.g.id].act?.flip ? '<' : '>'); return row; };
        q.write = (k, id, b, ...r) => { if (now?.g[id]) [L, R].forEach((h, i) => [0, 1, 2].forEach((e) => (now.g[id][3 + i * 3 + e] = b.at[h + e]))); return write(k, id, b, ...r); };
      })()`, true);
    }
    const on = (page) => page.evaluate('PARTY.clock.on');
    ok('the party is on for both', (await on(alice)) && (await on(bob)));
    await alice.sleep(16000);
    await shot(bob, 'dance-bob-they-come');
    ok('Alice comes in from the switch', (await walk(alice, 680.2, 958.2, b.floor, 1.05, -0.05)) < 0.1);
    await alice.sleep(20000);
    /** Both pages for `ms`: how many guests are up, and how far each is on one page from where they are on the other. */
    const compare = async (ms) => {
      for (const page of [alice, bob]) await page.evaluate('SEEN.length = 0; LOOK = true', false);
      await alice.sleep(ms);
      const [mine, his] = [await alice.evaluate('LOOK = false, SEEN'), await bob.evaluate('LOOK = false, SEEN')];
      const near = (l, t) => { const i = l.findIndex((r) => r.t >= t); return i > 0 && l[i].t - l[i - 1].t < 200 ? [l[i - 1], l[i], (t - l[i - 1].t) / (l[i].t - l[i - 1].t || 1)] : null; };
      const place = [], hands = [], ids = new Set();
      let same = 0, all = 0;
      for (const r of mine) {
        const n = near(his, r.t);
        if (n) for (const [id, g] of Object.entries(r.g)) {
          const [p, q] = [n[0].g[id], n[1].g[id]];
          if (!p || !q) continue;
          ids.add(id), all++;
          if (g[2] === p[2] || g[2] === q[2]) same++;
          const m = (e) => p[e] + (q[e] - p[e]) * n[2];
          place.push(Math.hypot(g[0] - m(0), g[1] - m(1)));
          if (g[2] && p[2] && q[2]) for (const h of [3, 6]) hands.push(Math.hypot(g[h] - m(h), g[h + 1] - m(h + 1), g[h + 2] - m(h + 2)));
        }
      }
      const part = (l, k) => l.sort((x, y) => x - y)[Math.floor((l.length - 1) * k)] ?? Infinity;
      return { who: ids.size, same: same / all, place: [part(place, 0.5), part(place, 0.95)], hands: [part(hands, 0.5), part(hands, 0.95)], n: mine.length, m: his.length, last: [mine.at(-1), his.at(-1)] };
    };
    const told = (r) => `${r.who} guests, ${r.n} and ${r.m} pictures; the same dance ${(100 * r.same).toFixed(1)} %, ${r.place.map((v) => (100 * v).toFixed(1)).join(' to ')} cm, hands ${r.hands.map((v) => (100 * v).toFixed(1)).join(' to ')} cm apart (half, 95 %)`;
    let r = await compare(9000);
    ok('the same guests at the same place in the same dance', r.who === 12 && r.same > 0.97 && r.place[1] < 0.05 && r.hands[0] < 0.08 && r.hands[1] < 0.3, told(r));
    await Promise.all([shot(alice, 'dance-alice'), shot(bob, 'dance-bob')]);

    // Alice dances: Bob sees it, and one and the same guest comes to stand before her.
    await alice.waitFor(`briel.toys().play.near?.kind === 'dance'`, 9000).catch(() => {});
    await use(alice);
    await alice.sleep(5000);
    r = await compare(3000);
    const to = r.last.map((l) => Object.keys(l.g).filter((id) => l.g[id][9] === A).join());
    ok('she dances, and Bob sees it', (await alice.evaluate(`${floor}.on`)) && (await bob.evaluate(`${floor}.who.has('${A}')`)));
    ok('the same guest came over to her on both pages', to[0] !== '' && to[0] === to[1] && r.place[1] < 0.05, `guest ${to.join(' and ')}; ${told(r)}`);
    await key(alice, 'Digit4', '4', 52);
    await alice.sleep(900);
    ok('another dance of hers goes over to Bob', (await bob.evaluate(`${floor}.who.get('${A}')?.d`)) === 3);
    await shot(bob, 'dance-bob-sees-her');
    // Made-up dances, a flood of them, and one who doesn't dance.
    for (const d of [-1, 8, 2.5, '1', null, true, [], {}]) await send(alice, { do: 'dance', d });
    await alice.sleep(700);
    ok('made-up dances do nothing', (await bob.evaluate(`${floor}.who.get('${A}')?.d`)) === 3);
    for (let i = 0; i < 80; i++) await send(alice, { do: 'dance', d: i % 2 ? 5 : 6 });
    for (let i = 0; i < 20; i++) await send(bob, { do: 'dance', d: 2 });
    await alice.sleep(900);
    ok('a flood of them neither, and who does not dance has none', [5, 6, 3].includes(await bob.evaluate(`${floor}.who.get('${A}')?.d`)) && !(await alice.evaluate(`${floor}.who.has('${B}')`)));
    // It stops: they applaud and go back to table, for both.
    await walk(bob, ...at(-0.55, 0.9), b.floor, b.yaw - 0.4, -0.2);
    await bob.waitFor(`briel.toys().play.near?.kind === 'party'`, 9000).catch(() => {});
    await use(bob);
    await bob.sleep(1900);
    await shot(alice, 'dance-applause');
    r = await compare(1200);
    ok('they applaud, on both pages', !(await on(alice)) && !(await on(bob)) && Object.values(r.last[1].g).some((g) => /applaud|cheer/.test(g[2] ?? '')), told(r));
    r = await compare(9000);
    ok('and go back the same way', r.who > 0 && r.place[1] < 0.08, told(r));
    await alice.sleep(28000);
    ok('until all are at table', !(await alice.evaluate('PARTY.on')) && !(await bob.evaluate('PARTY.on')) && !(await alice.evaluate(`${floor}.on`)));
    await shot(bob, 'dance-over');
  },
};

/**
 * The café's regular (shared/regular.mjs), who comes to play against whoever is alone: the server plays them, both pages
 * see the same, and nobody else has a say in it. `id`: the game's; `kind`: darts or pool.
 */
const regular = (kind, id, spawn, cafe) => ({
  spawn,
  cafe,
  async run(alice, bob) {
    const darts = kind === 'darts', table = `briel.toys().play.tables.get('${id}')`;
    const { b, spot, by } = await alice.evaluate(`import('/shared/toyPlaces.mjs').then((m) => { const d = ${darts}, b = (d ? m.BOARDS : m.POOLS).find((e) => e.id === '${id}'), c = Math.cos(b.yaw), s = Math.sin(b.yaw), at = (x, y) => [b.x + x * c + y * s, b.z - x * s + y * c];
      return { b, spot: d ? m.throwSpot(b) : at(0.4, 1.2), by: d ? m.throwSpot(b, 1.6, 0.4) : at(-1.75, 0.5) }; })`, true);
    const state = (page) => page.evaluate(`(() => { const t = ${table}, g = t?.game, r = t?.guest; return g && { players: g.players.map((p) => [p.name, ...(${darts} ? [p.left, p.thrown] : [p.shots, p.balls])]), turn: g.players[g.turn]?.name, until: !!g.until, under: ${darts} ? t.flying.length > 0 : !!t.under,
      lies: JSON.stringify(${darts} ? g.stuck : g.balls.map((q) => (q.on ? [Math.round(q.x * 1e4), Math.round(q.y * 1e4)] : 0))), on: t.on, at: r && [r.at.x, r.at.z], home: r && r.home.at, there: r?.there, shown: r?.shown,
      drawn: briel.avatars.position('*${id}')?.toArray() ?? null, listed: briel.avatars.names().filter((n) => n[0] === '*').length + briel.avatars.blips().filter((n) => n.name[0] === '*').length + briel.avatars.marks().filter((n) => n.name[0] === '*').length,
      bar: document.getElementById('game-line')?.innerText.replace(/\\s+/g, ' '), line: document.getElementById('prompt')?.textContent }; })()`);
    const send = async (page, m) => {
      await page.evaluate(`briel.toys().play.send({ t: 'toy', at: '${id}', ...${JSON.stringify(m)} })`, false);
      await page.sleep(650); // (longer than between two of a player's messages, and two of these)
    };
    const both = async () => [await state(alice), await state(bob)];
    const until = async (what, most = 30000) => {
      for (const t0 = Date.now(); Date.now() - t0 < most; await alice.sleep(150)) {
        const s = await both();
        if (what(...s)) return s;
      }
      return both();
    };
    const theirs = (s) => s.players.find(([n]) => n === '*');
    const off = (s) => Math.hypot(s.at[0] - s.home[0], s.at[1] - s.home[1]);
    const went = await walk(alice, ...spot, b.floor, b.yaw, darts ? -0.1 : -0.25);
    const came = await walk(bob, ...by, b.floor, darts ? b.yaw : b.yaw - Math.PI / 2, darts ? -0.05 : -0.2);
    ok('Alice walks up to it, and Bob stands by', went < 0.1 && came < 0.1, `${went.toFixed(2)} and ${came.toFixed(2)} m off`);
    await alice.waitFor('!!briel.toys().play.near', 20000).catch(() => {});
    ok('the game is offered', await alice.evaluate('!!briel.toys().play.near'));
    let [a, c] = await until((x, y) => x?.shown && y?.shown);
    ok('the regular stands in the café, on both pages, on no list', a.shown && c.shown && !!a.drawn && !!c.drawn && !a.listed && !c.listed && off(a) < 0.05, JSON.stringify([a.at, a.listed]));
    await use(alice);
    [a, c] = await until((x, y) => theirs(x) && theirs(y));
    ok('Alice is alone at it: they come to play, both are told', a.players[0][0] === A && !!theirs(a) && !!theirs(c) && a.turn === A, JSON.stringify(a.players));
    [a, c] = await until((x, y) => off(x) > 0.8 && off(y) > 0.8, 9000);
    await shot(bob, `${kind}-regular-comes`);
    ok('they walk up to it, on both pages', off(a) > 0.8 && off(c) > 0.8, `${off(a).toFixed(1)} and ${off(c).toFixed(1)} m from where they stood`);
    // Nobody but the player at it says whether they play, and nobody plays for them.
    await send(bob, { do: 'regular', on: 0 });
    for (const m of [{ on: 2 }, { on: '0' }, { on: null }, {}]) await send(alice, { do: 'regular', ...m });
    ok('who does not play has no say in it, nor has what is no choice', !!theirs((await both())[0]));
    // Alice's turn, by the messages alone.
    const mine = darts ? [{ do: 'dart', x: 0, y: 0 }, { do: 'dart', x: 40, y: 60 }, { do: 'dart', x: -30, y: 20 }] : [{ do: 'shot', x: -9000, y: 3000, v: 120, top: 0 }];
    for (const m of mine) await send(alice, m);
    [a, c] = await until((x, y) => x.turn === '*' && y.turn === '*' && !x.until && !y.until, 20000);
    ok('then it is theirs', a.turn === '*' && c.turn === '*', JSON.stringify(a.players));
    [a, c] = await until((x) => /regular/i.test(x.line ?? ''), 2000); // (drawn a frame later)
    ok('the line says so', /regular/i.test(a.line ?? '') && /regular/i.test(a.bar ?? ''), JSON.stringify([a.bar, a.line]));
    const lay = a.lies;
    for (const page of [alice, bob]) await send(page, mine[0]);
    ok('nobody else plays their turn', (await both()).every((s) => s.lies === lay || s.players.find(([n]) => n === A)[darts ? 2 : 1] === a.players[0][darts ? 2 : 1]));
    [a, c] = await until((x, y) => x.there && y.there, 9000);
    await alice.sleep(darts ? 300 : 900);
    await shot(alice, `${kind}-regular-ready`);
    [a, c] = await until((x, y) => (theirs(x)?.[darts ? 2 : 1] ?? 0) > 0 && (theirs(y)?.[darts ? 2 : 1] ?? 0) > 0, 15000);
    await shot(bob, `${kind}-regular-played`);
    ok(darts ? 'they throw, on both pages' : 'they strike, on both pages', theirs(a)[darts ? 2 : 1] > 0 && theirs(c)[darts ? 2 : 1] > 0, JSON.stringify([a.players, c.players]));
    [a, c] = await until((x, y) => x.turn === A && y.turn === A && !x.until && !y.until && !x.under && !y.under, 60000);
    ok('it ends the same for both, and Alice is on again', a.turn === A && a.lies === c.lies && JSON.stringify(a.players) === JSON.stringify(c.players), JSON.stringify(a.players));
    await shot(alice, `${kind}-alice-again`);
    // Rather alone; and back.
    await key(alice, 'KeyR', 'r', 82);
    [a, c] = await until((x, y) => !theirs(x) && !theirs(y), 5000);
    ok('R: Alice plays on alone', a.on && a.players.length === 1 && c.players.length === 1, JSON.stringify([a.players, a.line]));
    [a, c] = await until((x, y) => off(x) < 0.1 && off(y) < 0.1, 15000);
    ok('they go back to where they stood', off(a) < 0.1 && off(c) < 0.1, `${off(a).toFixed(2)} and ${off(c).toFixed(2)} m off`);
    for (let i = 0; i < 12; i++) await alice.evaluate(`briel.toys().play.send({ t: 'toy', at: '${id}', do: 'regular', on: ${(i + 1) % 2} })`, false);
    await alice.sleep(700);
    a = await state(alice);
    ok('a flood of it is one choice', !!theirs(a), JSON.stringify(a.players));
    if (!theirs(a)) await key(alice, 'KeyR', 'r', 82);
    // Another player: they make room.
    await bob.evaluate(`briel.player.place(briel.player.x, briel.player.z, briel.player.feet, Math.atan2(briel.player.x - ${b.x}, briel.player.z - ${b.z}), 0)`, false);
    await bob.waitFor('!!briel.toys().play.near', 9000).catch(() => {});
    const offer = await bob.evaluate('briel.toys().play.offer?.how');
    await use(bob);
    [a, c] = await until((x, y) => y.on && x.players.length === 2 && !theirs(x) && y.players.length === 2 && !theirs(y), 9000);
    ok('Bob takes their place, from the start', offer === 'join' && c.on && a.players.map(([n]) => n).join() === `${A},${B}`, JSON.stringify([offer, a.players]));
    await send(bob, { do: 'regular', on: 1 });
    ok('and with two there is no room for them', !theirs(await state(alice)));
    await use(alice);
    await use(bob);
    [a, c] = await until((x, y) => !x.players.length && !y.players.length, 6000);
    ok('it is free again', !a.players.length && !c.players.length);
  },
});

/** The hidden party in the church: the lever behind the altar, one and the same party on both pages, and what the server must not take. */
const CHURCH = {
  spawn: 'church',
  cafe: 'briel.church()',
  open: true, // its doors stand open
  async run(alice, bob) {
    const party = `briel.toys().play.tables.get('${CHURCH_SWITCH.id}')`, floor = `briel.toys().play.tables.get('${CHURCH_FLOOR.id}')`;
    const state = (page) => page.evaluate(`(() => { const t = ${party}, l = t?.leads; return !t ? { t: null } : { t: t.t, offer: t.offer(), lever: t.lever, hi: t.hi, j: l && [l.jesus.group.position.x, l.jesus.group.position.z, l.jesus.group.visible], p: l?.priest.group.visible, crowd: t.crowd?.mesh?.count ?? null, show: { ...t.show } }; })()`);
    const both = () => Promise.all([state(alice), state(bob)]);
    const send = (page, m) => page.evaluate(`briel.toys().play.send({ t: 'toy', at: '${CHURCH_SWITCH.id}', do: 'party', ...${JSON.stringify(m)} })`, false);
    const go = (page, u, n, yaw, pitch = 0) => walk(page, ...toMap(u, n), CHURCH_FLOOR.up(...toMap(u, n)), yaw, pitch);
    const near = (page, kind) => page.waitFor(`briel.toys().play.near?.kind === '${kind}'`, 20000).then(() => true, () => false);
    const down = CHURCH_SWITCH.yaw; // a camera that looks down the nave

    for (const b of [alice, bob]) await b.waitFor(`Math.hypot(briel.player.x - ${CHURCH_SWITCH.x}, briel.player.z - ${CHURCH_SWITCH.z}) < 90`, 90000); // the trip to where they start
    await landed(alice, bob);
    // To the square before the doors first, and then in: the search for one way round the church takes minutes on a busy machine.
    await Promise.all([walk(alice, ...toMap(-24, 1), CHURCH_OUT, down, 0), walk(bob, ...toMap(-26, -1), CHURCH_OUT, down, 0)]);
    const [wayB, wayA] = await Promise.all([go(bob, 4.6, 0.6, down + Math.PI), go(alice, CHURCH_SWITCH_AT[0] + 0.62, CHURCH_SWITCH_AT[1], down, -0.6)]);
    ok('Bob walks in to the crossing', wayB < 0.1);
    ok('Alice walks round behind the altar', wayA < 0.1);
    ok('the lever is offered to her', await near(alice, 'lever'), await alice.evaluate('briel.toys().play.offer?.line ?? "nothing"'));
    ok('and not to him before the altar', (await bob.evaluate('briel.toys().play.near?.kind ?? null')) === null);
    await send(bob, { on: 1 });
    await bob.sleep(900);
    let [p, q] = await both();
    ok('nor does the server take it from him there', p.t === null && q.t === null, JSON.stringify([p.t, q.t]));
    for (const on of [2, -1, 0.5, '1', null, true, [], {}]) await send(alice, { on });
    await alice.sleep(900);
    ok('made-up values do nothing', (await both()).every((e) => e.t === null));
    await use(alice);
    // (her hand goes there first, and the lever over slowly; a page that was busy just then hears within four seconds how far it is)
    await Promise.all([alice, bob].map((b) => b.waitFor(`${party}?.t > 5.5`, 20000).catch(() => {})));
    [p, q] = await both();
    ok('Alice pulls it: it has begun for both, as far along', p.t > 0.3 && Math.abs(p.t - q.t) < 0.35 && p.lever === 1 && q.lever === 1, `${p.t?.toFixed(2)} s and ${q.t?.toFixed(2)} s`);
    await shot(bob, 'church-bob-dark');
    await alice.sleep(10000);
    /** How far each page's Jesus is from where the rules have him at that page's own moment. */
    const off = (e) => { const j = jesusAt(e.t * 1000, {}); return Math.hypot(e.j[0] - j.x, e.j[1] - j.z); };
    [p, q] = await both();
    ok('Jesus and the priest dance on both pages', !!p.j?.[2] && !!q.j?.[2] && p.p && q.p, JSON.stringify([p.j, q.j]));
    if (p.j && q.j) ok('he is where he should be on both', off(p) < 0.05 && off(q) < 0.05, `${(100 * off(p)).toFixed(1)} and ${(100 * off(q)).toFixed(1)} cm`);
    ok('the same light', Math.abs(p.show.spots - q.show.spots) < 0.05 && Math.abs(p.show.ball - q.show.ball) < 0.1, JSON.stringify([p.show.spots, q.show.spots]));
    await Promise.all([shot(alice, 'church-alice'), shot(bob, 'church-bob')]);
    // Who comes later: Bob goes off to the Sparrenhof and back, and finds the same party, as far along. (To the school it is 78 m: there he is still told of it.)
    await bob.evaluate("briel.travel('sparrenhof')");
    await bob.waitFor(`${party}?.t == null`, 30000).catch(() => {});
    ok('at the Sparrenhof he hears no more of it', (await state(bob))?.t == null);
    await landed(bob);
    await bob.sleep(6000); // (the way there has to be over before the way back can begin)
    await bob.evaluate("briel.travel('church')");
    await bob.waitFor(`Math.hypot(briel.player.x - ${CHURCH_SWITCH.x}, briel.player.z - ${CHURCH_SWITCH.z}) < 90`, 60000).catch(() => {});
    await landed(bob);
    ok('back in the crossing', (await go(bob, 4.6, 0.6, down + Math.PI)) < 0.1);
    await bob.sleep(1500);
    [p, q] = await both();
    ok('who comes later is in the same party, as far along', q?.t != null && Math.abs(p.t - q.t) < 0.35 && !!q.j && off(q) < 0.05, `${p.t?.toFixed(2)} and ${q?.t?.toFixed(2)} s`);

    // Bob stands before him where he dances next: he raises his hand to him, and Alice is told the same.
    let leg = jesusAt(p.t * 1000 + 9000, {}).leg;
    while (greetsAt(leg) < p.t * 1000 + 9000) leg++;
    const at = jesusAt(greetsAt(leg), {}), before = [at.x + Math.sin(at.yaw) * 1.1, at.z + Math.cos(at.yaw) * 1.1], [bu, bn] = toPlan(...before);
    await go(bob, bu, bn, Math.atan2(before[0] - at.x, before[1] - at.z), 0);
    await bob.waitFor(`${party}?.t * 1000 > ${greetsAt(leg) + 1500}`, 40000).catch(() => {});
    [p, q] = await both();
    ok('he raises his hand to Bob, on both pages', p.hi?.[0] === B && q.hi?.[0] === B && p.hi[1] === leg && q.hi[1] === leg, JSON.stringify([p.hi, q.hi, leg]));
    await shot(bob, 'church-bob-hand');

    // Bob dances himself: in the aisle, clear of the chairs (beside one the key is for sitting down).
    await go(bob, -5, 0, down + Math.PI);
    ok('there is dancing to join', await near(bob, 'dance'));
    await use(bob);
    await bob.sleep(2500);
    ok('he dances, and Alice sees it', (await bob.evaluate(`${floor}?.on`)) && (await alice.evaluate(`${floor}?.who.has('${B}')`)));
    await shot(alice, 'church-alice-sees-bob');

    // Sixty pulls at once: one of them counts, and it is off for both.
    for (let i = 0; i < 60; i++) await send(alice, { on: i % 2 });
    await alice.sleep(2500);
    [p, q] = await both();
    ok('of sixty pulls at once one counts: it is off', p.t === null && q.t === null && !p.lever && !q.lever, JSON.stringify([p.t, q.t]));
    ok('and the dancing with it', !(await bob.evaluate(`${floor}?.on`)));
    await alice.sleep(4500);
    [p, q] = await both();
    ok('all as it was on both', [p, q].every((e) => !e.j?.[2] && !e.p && !e.show.any && e.show.doors === 1 && e.show.altar === 1), JSON.stringify([p.show, q.show]));

    // On again, and everybody goes out: over within a minute or so.
    await near(alice, 'lever');
    await use(alice);
    await alice.sleep(1500);
    ok('on again', (await both()).every((e) => e.t !== null));
    const out = Date.now();
    await Promise.all([walk(alice, ...toMap(-24, 1), CHURCH_OUT, down + Math.PI, 0), walk(bob, ...toMap(-26, -1), CHURCH_OUT, down + Math.PI, 0)]);
    const left = Date.now();
    await shot(bob, 'church-from-outside');
    await alice.waitFor(`${party}?.t === null`, 100000).catch(() => {});
    ok('nobody in it any more: over by itself', (await alice.evaluate(`${party}?.t ?? null`)) === null, `${((Date.now() - left) / 1000).toFixed(0)} s after they were out (${((left - out) / 1000).toFixed(0)} s on the way)`);
  },
};
/** Where the lever is on the church's plan, and the ground before its door. */
const CHURCH_SWITCH_AT = toPlan(CHURCH_SWITCH.x, CHURCH_SWITCH.z), CHURCH_OUT = 5.9;

const GAMES = { regular: regular('darts', 'sparrenhof', 'sparrenhof', 'briel.sparrenhof()'), regularpool: regular('pool', 'keet-pool', 'church', KEET), darts: DARTS, pool: POOL, kicker: KICKER, drums: DRUMS, keys: KEYS, party: PARTY, dance: DANCE, church: CHURCH };
const game = GAMES[o.game];
if (!game) throw new Error(`--game is one of ${Object.keys(GAMES).join(', ')}`);
const [alice, bob] = await Promise.all([player(pa, A, game.spawn), new Promise((r) => setTimeout(r, 4000)).then(() => player(pb, B, game.spawn))]);
try {
  if (!game.open) await arrived(game.cafe, alice, bob);
  await landed(alice, bob);
  await Promise.all([['Alice', alice], ['Bob', bob]].map(([n, b]) => b.waitFor(`!!${game.cafe}${game.open ? '' : '?.drawn'} && !!briel.toys()`, 150000).catch(async (e) => {
    console.log(n, 'has', await b.evaluate(`JSON.stringify({ drawn: ${game.cafe}?.drawn, installed: ${game.cafe}?.installed, toys: !!briel.toys(), at: [briel.player.x, briel.player.feet, briel.player.z].map((v) => +v.toFixed(1)), play: document.body.className })`));
    throw e;
  })));
  for (const b of [alice, bob]) await b.evaluate(HOOK, false);
  // The front door, opened with the use key if it is shut.
  const door = !game.open && await alice.evaluate(`(() => {
    const c = ${game.cafe}.cafe, d = c.doors.find((e) => e.panels.some((p) => p.outside)), p = d.panels;
    const from = p[0].a, to = p.length > 1 ? p[1].a : p[0].b, at = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]), n = [(to[1] - from[1]) / l, -(to[0] - from[0]) / l], inwards = c.contains(at[0] + n[0] * 1.8, at[1] + n[1] * 1.8) ? n : [-n[0], -n[1]];
    return { id: d.id, at, inwards, floor: c.floor };
  })()`);
  if (door) {
  // On a busy PC the trip to where they start comes after they stood at home for a moment.
  await Promise.all([alice, bob].map((b) => b.waitFor(`Math.hypot(briel.player.x - ${door.at[0]}, briel.player.z - ${door.at[1]}) < 90`, 90000)));
  await landed(alice, bob);
  const front = [door.at[0] - door.inwards[0] * 1.4, door.at[1] - door.inwards[1] * 1.4];
  const facing = Math.atan2(-door.inwards[0], -door.inwards[1]);
  const [there] = await Promise.all([walk(alice, ...front, door.floor, facing), walk(bob, front[0] - door.inwards[0] * 1.6, front[1] - door.inwards[1] * 1.6, door.floor, facing)]);
  ok('Alice walks to the front door', there < 0.3, `${there.toFixed(2)} m off`);
  if (!(await alice.evaluate(`briel.doors.isOpen('${door.id}')`))) await use(alice);
  await alice.sleep(1500);
  ok('it stands open on both pages', (await alice.evaluate(`briel.doors.isOpen('${door.id}')`)) && (await bob.evaluate(`briel.doors.isOpen('${door.id}')`)));
  // Open is what it is told to be: on a busy PC it still swings, and nobody finds a way in.
  const through = `briel.world.boxFree(${door.at[0]}, ${door.at[1]}, 0, 0.24, 0.24, ${door.floor + 0.35}, ${door.floor + 1.7})`;
  const free = await Promise.all([alice, bob].map((b) => b.waitFor(through, 20000).then(() => true, () => false)));
  ok('and one can walk through it', free.every(Boolean), free.join(' '));
  }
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
