// Check the jumping course (web/src/world/jumping.ts, web/server/jumping.mjs) in the real game, on a running dev server.
// Alone: a rider made of code (web/shared/testRide.mjs), which holds the keys as a player does, rides the course clear at
// both heights; one with a restless hand, who presses late, touches poles and stops, and nobody falls off; a fallen pole
// lies there and is back up for the next round; the key asks for a round, takes the other height before the start line and
// stops it; a ride without a round knocks a pole down that comes back; the best rounds are kept; solo Zombies has no ring line.
// One of the course's own horses, taken in its bay with the key, carries its rider out, in and round the course, and left there
// it is back in its bay once nobody is near.
// --together: three pages on a throwaway server (tools/dev/jumping_server.mjs) behind the dev server's proxy. Two ride at
// the same moment, one well and one badly: the server counts each round as the rider's own page does, each rider sees
// only their own poles, the third, who only watches, sees all of them; a round asked for without a horse is refused.
//
//   node tools/dev/jumping.mjs --url http://localhost:5490/ --port 15840 [--quality medium] [--only small,big,bad,key,free,bay,zombies] [--shots <folder>] [--trace]
//   (cd web && ADMIN_PASSWORD=... PORT=8821 node ../tools/dev/jumping_server.mjs) and (API_PORT=8821 npx vite --port 5490), then
//   node tools/dev/jumping.mjs --url http://localhost:5490/ --together --ports 15840,15843,15844
//
// Prints one line per check and a summary; exits 1 when any check failed.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5490/', port: '15840', ports: '15840,15843,15844', quality: 'medium', only: '', shots: '', together: false, trace: false });
localOnly(o.url, '--url');
if (o.shots) mkdirSync(o.shots, { recursive: true });
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures.push(name);
};
const js = (b, code) => b.evaluate(code, false);
const read = async (b, code) => JSON.parse(await js(b, `JSON.stringify(${code})`));
const state = (b) => read(b, 'briel.jumping.state()');

/** What the checks need in a page: the course, the rider, and a loop that lets it hold the keys before each picture. */
const HELPERS = `(async () => {
  const T = await import('/shared/testRide.mjs'), P = await import('/src/world/jumpPlace.ts');
  const G = (x, z) => briel.world.groundAt(x, z, 60, 0).y;
  window.J = {
    course: P.COURSE, latePress: T.latePress, log: [], rider: null, falls: 0,
    /** On horse i, by the gate */
    at(i, side) { const [x, z] = P.place(-41.5, side + 1.4), [hx, hz] = P.place(-40, side); return { x, z, y: G(x, z), hx, hz, hy: G(hx, hz), yaw: Math.atan2(...P.way(1, 0)), horse: i }; },
    go(how) { this.rider = T.pageRider(briel, P.COURSE, how); },
    /** In front of horse i in its bay, the nose half a metre off. */
    bay(i) { const h = briel.horses.body(i), a = 1.9; return { x: h.x + Math.sin(h.yaw) * a, z: h.z + Math.cos(h.yaw) * a, yaw: h.yaw }; },
    /** From its bay straight out, then round and up to the way in. */
    out() {
      const now = () => briel.horses.body(briel.horses.mounted), h = now(), a = Math.PI / 2 - h.yaw, line = [], [gx, gz] = P.place(-40, 0), into = P.way(1, 0);
      for (let d = 0; d <= 4; d += 0.5) line.push([h.x + Math.cos(a) * d, h.z + Math.sin(a) * d]);
      const [x, z] = line.at(-1), follow = new T.Follower([...line, ...T.lineTo({ x, z, a }, { x: gx, z: gz, a: Math.atan2(into[1], into[0]) }, 3.5)]);
      this.there = false;
      this.rider = () => {
        const h = now();
        this.there ||= P.COURSE.toRing(h.x, h.z)[0] > -41;
        briel.hold(this.there ? { brake: h.speed > 0.2 ? 1 : 0 } : { throttle: 0.42, moveX: follow.steer(h.x, h.z, h.yaw, h.speed) });
      };
    },
    rest() { this.rider = null; briel.hold({}); },
  };
  let last = performance.now();
  const loop = (now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; J.rider?.(dt); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const server = briel.jumping.server.bind(briel.jumping);
  briel.jumping.server = (m) => { J.log.push(m); return server(m); };
})()`;
/** A bad day: no key at every third fence until it has stopped there once, a key too late at the ones after those, and a restless hand. */
const LATE = `(() => {
  const been = new Set(), late = J.latePress(0.04, (f) => f.i % 3 === 2);
  return { wander: 0.25, press: (n, t) => {
    if (briel.jumping.ride.halt && briel.horses.body(briel.horses.mounted).speed < 1) been.add(n.f.i);
    return n.f.i % 3 === 1 && !been.has(n.f.i) ? false : late(n, t);
  } };
})()`;

/** Rides until the round is over, or `most` s: the last state while it was on, and the result. */
async function round(b, most = 200) {
  let was = null;
  let n = 0;
  for (const end = Date.now() + most * 1000; Date.now() < end; await b.sleep(400)) {
    const s = await state(b);
    if (o.trace && n++ % 5 === 0) console.log('     ', await js(b, `(() => { const h = briel.horses.body(briel.horses.mounted), [u, v] = J.course.toRing(h.x, h.z), R = briel.jumping.ride; return [u.toFixed(1), v.toFixed(1), 'speed', h.speed.toFixed(1), 'next', briel.jumping.state().next, 'points', briel.jumping.state().points, 'near', R.near?.f.i, 'halt', R.halt?.i, J.rider?.line?.i, J.rider?.line?.slow, J.rider?.line?.points.length].join(' '); })()`));
    if (s.at === 'on') was = s;
    if (s.at === 'done' || (was && s.at === null)) return { was, end: s };
  }
  return { was, end: await state(b) };
}
const stored = (b) => read(b, "JSON.parse(localStorage.getItem('briel.jumps') || '{}')");
const noErrors = (b, where) => {
  const bad = b.logs.filter((l) => l.startsWith('exception'));
  check(`no errors on ${where}`, !bad.length, bad.slice(0, 3).join(' | ').slice(0, 600));
};
const pressKey = (b) => js(b, 'briel.jumping.press()');
const shot = async (b, name) => o.shots && b.screenshot(join(o.shots, `${name}.png`));

async function alone() {
  const all = ['small', 'big', 'bad', 'key', 'free', 'bay', 'zombies'], only = new Set(o.only ? o.only.split(',') : all);
  const b = await launch({ port: Number(o.port), width: 1280, height: 720 });
  try {
    const url = new URL(o.url);
    url.searchParams.set('nobake', '');
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics', '${o.quality}'); localStorage.setItem('briel.lang', 'en'); localStorage.setItem('briel.playMode', 'explore');` });
    await startGame(b, url.href, { village: true, noAsk: true });
    await b.evaluate(HELPERS);
    const mount = async () => {
      await js(b, `{ const a = J.at(0, 0); briel.teleport(a.x, a.z, a.y, 0, -0.05); } void 0`);
      await b.sleep(1500);
      await js(b, `{ if (briel.horses.mounted < 0) { const a = J.at(0, 0); Object.assign(briel.horses.horses[0], { x: a.hx, z: a.hz, y: a.hy, yaw: a.yaw, speed: 0, jump: 0 }); briel.mountHorse(0); } } void 0`);
      await b.waitFor('briel.jumping.state().ring && briel.horses.mounted === 0', 60000);
      await b.sleep(3500); // up into the saddle
    };
    /** Back to the gate, as someone who rides there would stand. */
    const gate = async () => {
      await js(b, '{ J.rest(); if (briel.jumping.mine?.at !== "done") briel.jumping.mine = null; const a = J.at(0, 0); Object.assign(briel.horses.horses[0], { x: a.hx, z: a.hz, y: a.hy, yaw: a.yaw, speed: 0, jump: 0 }); } void 0');
      await b.waitFor("briel.jumping.state().at !== 'done'", 20000);
      await b.sleep(800);
    };
    await mount();
    /** Asks for a round at `size`, by the key alone. */
    const ask = async (size) => {
      await pressKey(b);
      if ((await state(b)).size !== size) await pressKey(b);
      await b.sleep(400); // a picture or more later the poles are up
      return state(b);
    };
    for (const [name, size] of [['small', 0], ['big', 1]]) {
      if (!only.has(name)) continue;
      await gate();
      const s = await ask(size);
      check(`${name}: the key asks for a round`, s.size === size && s.at !== null, JSON.stringify(s));
      await js(b, 'J.go({})');
      const { was, end } = await round(b);
      const best = await stored(b);
      check(`${name}: ridden clear`, end.at === 'done' && was?.points === 0 && !end.lying.length, JSON.stringify({ next: was?.next, points: was?.points, end: end.at, best }));
      check(`${name}: nobody fell off`, await js(b, 'briel.horses.mounted === 0'));
      await shot(b, name);
    }
    if (only.has('bad')) {
      await gate();
      await ask(1);
      await js(b, `J.go(${LATE})`);
      const { was, end } = await round(b, 300);
      check('bad: a late, restless rider pays for it, and still comes home', end.at === 'done' && was?.points >= 16, JSON.stringify({ next: was?.next, points: was?.points, lying: was?.lying, end: end.at }));
      check('bad: nobody fell off', await js(b, 'briel.horses.mounted === 0'));
      await shot(b, 'bad');
      await gate();
      await ask(1);
      check('bad: every pole is back up for the next round', !(await state(b)).lying.length);
      await pressKey(b);
    }
    if (only.has('key')) {
      await gate();
      await pressKey(b);
      const first = await state(b);
      await pressKey(b);
      const other = await state(b);
      check('key: before the start line it takes the other height', first.size !== other.size && other.at === first.at, JSON.stringify([first, other]));
      await js(b, 'J.go({})');
      await b.waitFor("briel.jumping.state().at === 'on'", 60000);
      await b.sleep(1500);
      await pressKey(b);
      check('key: in a round it stops it', (await state(b)).at === null, JSON.stringify(await state(b)));
    }
    if (only.has('free')) {
      await gate();
      await js(b, `J.go(${LATE})`);
      await b.waitFor('briel.jumping.state().lying.length > 0', 90000).catch(() => {});
      const lying = (await state(b)).lying;
      await js(b, 'J.rest()');
      check('free: without a round a pole that is hit falls', lying.length > 0, JSON.stringify(lying));
      await b.waitFor('briel.jumping.state().lying.length === 0', 60000).catch(() => {});
      check('free: and is back up after a while', !(await state(b)).lying.length);
    }
    if (only.has('bay')) {
      await js(b, 'J.rest(); briel.jumping.mine = null; briel.getOffHorse(); briel.horses.horses[0].state.parked = false'); // (that one back to its meadow, out of the way in)
      const i = await js(b, 'briel.horses.horses.findIndex((h) => J.course.toRing(h.x, h.z)[0] < -36 && Math.hypot(h.x - J.course.gate.x, h.z - J.course.gate.z) < 25 && h.state.i > 2)');
      const from = await read(b, `(({ x, z, yaw }) => ({ x, z, yaw }))(briel.horses.body(${i}))`);
      await js(b, `{ const a = J.bay(${i}); briel.teleport(a.x, a.z, briel.world.groundAt(a.x, a.z, 60, 0).y, a.yaw, -0.05); } void 0`);
      await b.sleep(1200);
      await shot(b, 'bay_before');
      const line = await js(b, "document.getElementById('prompt').textContent");
      for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, code: 'KeyE', key: 'e' });
      await b.waitFor(`briel.horses.mounted === ${i}`, 5000).catch(() => {});
      check('bay: on the horse in its bay with the key', await js(b, `briel.horses.mounted === ${i}`), `horse ${i}, ${line}`);
      await b.sleep(3000);
      await shot(b, 'bay_up');
      await js(b, 'J.out()');
      await b.waitFor('J.there', 60000).catch(() => {});
      check('bay: out of it and to the way in', await js(b, 'J.there'), JSON.stringify(await read(b, `J.course.toRing(briel.horses.body(${i}).x, briel.horses.body(${i}).z).map((n) => +n.toFixed(1))`)));
      await b.sleep(1200);
      await shot(b, 'bay_out');
      const s = await ask(1);
      await js(b, 'J.go({})');
      const { was, end } = await round(b);
      check('bay: round the whole course on it, clear', s.size === 1 && end.at === 'done' && was?.points === 0, JSON.stringify({ asked: s, next: was?.next, points: was?.points, end: end.at }));
      // Left there, and you 300 m off: a minute later it stands in its bay.
      await js(b, `{ J.rest(); briel.getOffHorse(); const x = J.course.ring.x, z = J.course.ring.z - 300; briel.teleport(x, z, briel.world.groundAt(x, z, 60, 0).y, 0, 0); } void 0`);
      await b.sleep(2500);
      const off = `Math.hypot(briel.horses.body(${i}).x - ${from.x}, briel.horses.body(${i}).z - ${from.z})`;
      const left = await js(b, off);
      await js(b, `briel.horses.horses[${i}].since -= 61000`); // (the minute it waits)
      await b.sleep(2500);
      check('bay: left in the ring, it is back in its bay once nobody is in earshot', left > 10 && (await js(b, off)) < 0.01, `${left.toFixed(0)} m, then ${(await js(b, off)).toFixed(2)} m from it`);
      await mount();
    }
    if (only.has('zombies')) {
      await gate();
      await js(b, 'briel.zombiesSolo.start()');
      await b.sleep(2500);
      const s = await read(b, '({ on: briel.jumping.enabled, pressed: briel.jumping.press(), at: briel.jumping.state().at })');
      check('zombies: no ring in a game of Zombies', !s.on && !s.pressed && s.at === null, JSON.stringify(s));
      await js(b, 'briel.zombiesSolo.stop()');
      await b.waitFor('briel.jumping.enabled', 20000).catch(() => {});
      check('zombies: and there again after it', await js(b, 'briel.jumping.enabled'));
    }
    noErrors(b, 'the page');
  } finally {
    await b.close?.();
  }
}

async function together() {
  const tag = Math.random().toString(36).slice(2, 6), ports = o.ports.split(',').map(Number), pages = [];
  try {
    for (const [i, who] of ['Alice', 'Bob', 'Carol'].entries()) {
      const b = await launch({ port: ports[i], width: 900, height: 506 });
      pages.push(b);
      await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics', 'low'); localStorage.setItem('briel.lang', 'en'); localStorage.setItem('briel.look', 'b0s3o0c4'); localStorage.setItem('briel.feedback', 'later'); localStorage.setItem('briel.spawn', 'house'); localStorage.setItem('briel.playMode', 'explore');" });
      const url = new URL(o.url);
      url.searchParams.set('nobake', '');
      await b.send('Page.navigate', { url: url.href });
      await b.waitFor("!!document.querySelector('#choose-kbm')");
      await b.sleep(6000); // the dev build attaches the start screen's handlers late
      await js(b, `(() => {
        const n = document.querySelector('#nick'); n.value = '${who}${tag}'; n.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-mp=multi]').click();
        const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
        document.querySelector('#choose-kbm').click();
      })()`);
      await b.waitFor('!!window.briel', 90000);
      await b.waitFor("document.getElementById('overlay').classList.contains('hidden')", 180000);
      await b.waitFor("briel.village() === 'ready'", 240000);
      await b.evaluate(HELPERS);
      await b.sleep(1500);
    }
    const [alice, bob, carol] = pages;
    /** By the gate, on the page and on the server; riders get on their horse. */
    const put = async (b, horse, side) => {
      await js(b, `{ const a = J.at(${horse}, ${side}); briel.jumping.o.send()({ t: 'devput', ...a }); briel.teleport(a.x, a.z, a.y, 0, -0.05); } void 0`);
      await b.sleep(1500);
      if (horse < 0) return;
      await js(b, `briel.mountHorse(${horse})`);
      await b.waitFor(`briel.horses.mounted === ${horse}`, 20000);
      await b.sleep(3500);
    };
    await put(alice, 0, 0);
    await put(bob, 1, 3);
    await put(carol, -1, -7);
    await js(carol, "briel.jumping.o.send()({ t: 'jumps', op: 'go', size: 0 })");
    await carol.sleep(1200);
    check('a round asked for without a horse is refused', (await read(carol, 'J.log')).some((m) => m.op === 'no' && m.code === 'jumpHorse') && !(await read(alice, 'J.log')).some((m) => m.op === 'go'));

    // Both at once: Alice the small fences and well, Bob the big ones and badly.
    await pressKey(alice);
    if ((await state(alice)).size !== 0) await alice.sleep(600).then(() => pressKey(alice));
    await js(alice, 'J.go({})');
    await bob.sleep(7000); // so many metres behind her
    await pressKey(bob);
    if ((await state(bob)).size !== 1) await bob.sleep(600).then(() => pressKey(bob));
    await js(bob, `J.go(${LATE})`);
    let over = false;
    const seen = { alice: 0, bob: 0, carol: 0, own: true };
    const watch = (async () => {
      for (let i = 0; i < 400 && !over; i++, await carol.sleep(500)) {
        const [a, b, c] = await Promise.all([state(alice), state(bob), state(carol)]);
        seen.alice = Math.max(seen.alice, a.at === 'on' ? a.lying.length : 0);
        seen.bob = Math.max(seen.bob, b.lying.length);
        seen.carol = Math.max(seen.carol, c.lying.length);
        if (i === 60) await Promise.all(pages.map((p, k) => shot(p, `together_${k}`)));
      }
    })();
    const [ra, rb] = await Promise.all([round(alice, 220), round(bob, 220)]);
    over = true;
    await watch;
    await carol.sleep(2500);
    const said = await read(carol, 'J.log'), of = (who, op) => said.filter((m) => m.by?.toLowerCase() === `${who}${tag}`.toLowerCase() && m.op === op);
    const endA = of('Alice', 'end')[0], endB = of('Bob', 'end')[0], poles = (who) => of(who, 'pole').length;
    check('Alice rides clear, by the server too', endA?.clear === true && endA.points === 0 && ra.was?.points === 0, JSON.stringify({ endA, page: ra.was?.points }));
    check('Bob pays, and his page counts what the server counts', (endB ? endB.points >= rb.was?.points : of('Bob', 'off').length > 0) && poles('Bob') + of('Bob', 'stop').length > 0,
      JSON.stringify({ endB, off: of('Bob', 'off'), poles: poles('Bob'), stops: of('Bob', 'stop').length, last: [...of('Bob', 'pole'), ...of('Bob', 'stop')].at(-1), page: rb.was?.points }));
    check('Alice saw none of Bob\'s poles in her round', seen.alice === 0, JSON.stringify(seen));
    check('Bob and Carol, who watches, saw his', seen.bob > 0 && seen.carol > 0, JSON.stringify(seen));
    check('a guest gets no message of a place on the boards', !(await read(alice, 'J.log')).some((m) => m.op === 'best'));
    check('both still in the saddle', (await js(alice, 'briel.horses.mounted')) === 0 && (await js(bob, 'briel.horses.mounted')) === 1);
    pages.forEach((b, i) => noErrors(b, `page ${i + 1}`));
  } finally {
    for (const b of pages) await b.close?.();
  }
}

await (o.together ? together() : alone());
console.log(failures.length ? `${failures.length} failed: ${failures.join('; ')}` : 'all fine');
process.exit(failures.length ? 1 : 0);
