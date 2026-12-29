// Two players together on a throwaway game server, through a dev server whose proxy points at it
// (API_PORT=<server port> npx vite --port <n>), both by the Sparrenhof (src/toys/places.ts): Alice sits down on the swing,
// works it up and leaps off, then climbs the trampoline, bounces and turns over. On Bob's page the same seat must swing
// with her and the same mat give under her, and she must be as high as on her own page (the server lets all of it through).
//   node tools/dev/toys_mp.mjs --url http://localhost:5742/ --ports 9926,9927 [--out <folder>]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { arrived, landed, launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5742/', ports: '9926,9927', out: '', quality: 'medium' });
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
const KEYS = { Space: [' ', 32], KeyW: ['w', 87], KeyS: ['s', 83], KeyE: ['e', 69], KeyC: ['c', 67] };
const key = (b, code, down) => b.send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key: KEYS[code][0], windowsVirtualKeyCode: KEYS[code][1] });

/** A page that joins the game together under `name`, by the Sparrenhof (as tools/dev/bike_knock_mp.mjs). */
async function player(port, name) {
  const b = await launch({ port, width: 1100, height: 700 });
  console.log(name, 'browser PID:', b.pid);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries({ graphics: '${o.quality}', lang: 'en', look: 'b0s3o1c0h0', spawn: 'sparrenhof', playMode: 'explore', steps: '1', feedback: 'later' })) localStorage.setItem('briel.' + k, v);` });
  const url = new URL(o.url);
  url.searchParams.set('nobake', '');
  await b.send('Page.navigate', { url: url.href });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  await b.evaluate(`(() => {
    const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-mp=multi]').click();
    const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
    document.querySelector('#choose-kbm').click();
  })()`, false);
  await b.waitFor('!!window.briel', 90000);
  await b.waitFor('!!briel.toys() && briel.net().rtt !== undefined', 90000);
  await b.evaluate("document.getElementById('cc-close')?.click(); briel.three.holdQuality?.(true)", false);
  return b;
}
/** Walked to (x, z) at 4 m/s, straight (the server lets no one go faster), then turned to `yaw`; as far in a long frame (a busy PC); gives up after 40 s. */
const walk = (b, x, z, yaw = 0) => b.evaluate(`(async () => {
  const p = briel.player, from = performance.now(); let last = from;
  for (;;) {
    if (last - from > 40000) break;
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
    const d = Math.hypot(${x} - p.x, ${z} - p.z);
    if (d < 0.02) break;
    const s = Math.min(d, 4 * dt), nx = p.x + ((${x} - p.x) / d) * s, nz = p.z + ((${z} - p.z) / d) * s;
    p.place(nx, nz, briel.world.groundAt(nx, nz, p.feet, 0.8).y, Math.atan2(-(${x} - p.x), -(${z} - p.z)), -0.1);
  }
  p.place(p.x, p.z, p.feet, ${yaw}, -0.1);
  const off = Math.hypot(${x} - p.x, ${z} - p.z);
  if (off > 0.3) console.warn('walk ended ' + off.toFixed(1) + ' m off, at ' + p.x.toFixed(1) + ', ' + p.z.toFixed(1));
  return off;
})()`, true);

/** The free spot `r` m round (x, z) where someone sees it from the side best: across `f`, on ground as high, nothing in the way. */
const beside = (b, [x, y0, z], [fx, fz], r) => b.evaluate(`(() => {
  const w = briel.world, y0 = ${y0};
  let best = null;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * 2 * Math.PI, X = ${x} + Math.sin(a) * ${r}, Z = ${z} + Math.cos(a) * ${r}, y = w.groundAt(X, Z, y0 + 0.4, 0.4).y;
    if (Math.abs(y - y0) > 0.4) continue;
    let free = true;
    for (const s of [1, 0.85, 0.7]) if (w.touching(${x} + (X - ${x}) * s, ${z} + (Z - ${z}) * s, y + 0.3, y + 1.7, 0.35)) free = false;
    const side = Math.abs(Math.sin(a) * (${fz}) - Math.cos(a) * (${fx})) + (free ? 1 : 0);
    if (!best || side > best[2]) best = [X, Z, side];
  }
  return best;
})()`);

const tag = Math.random().toString(36).slice(2, 6);
const [A, B] = [`alice${tag}`, `bob${tag}`]; // the server writes names in small letters
const [alice, bob] = await Promise.all([player(pa, A), new Promise((r) => setTimeout(r, 4000)).then(() => player(pb, B))]);
try {
  // Out of the drop, onto the ground; not before play has begun (on a busy PC a page still stood behind its loading screen
  // here, and walked off from there: put back at the end of it, 29 Dec 2026).
  await arrived('', alice, bob);
  await landed(alice, bob);
  const at = await alice.evaluate(`(() => { const t = briel.toys(), near = (p) => Math.hypot(p.x - 643, p.z - 967) < 8; const s = t.seats.at.findIndex(near), m = t.mats.findIndex(near), S = t.seats.at[s], M = t.mats[m]; return { s, m, seat: [S.x, S.y, S.z, S.yaw], mat: [M.x, M.y, M.z] }; })()`);
  ok('the swing and the trampoline by the café', at.s >= 0 && at.m >= 0, JSON.stringify(at));
  await bob.waitFor(`briel.avatars.names().includes('${A}')`, 20000).catch(() => {});
  ok('Bob sees Alice', await bob.evaluate(`!!briel.avatars.view('${A}')`), JSON.stringify(await bob.evaluate('briel.avatars.names()')));
  const same = await bob.evaluate(`(() => { const t = briel.toys(), S = t.seats.at[${at.s}], M = t.mats[${at.m}]; return Math.hypot(S.x - ${at.seat[0]}, S.z - (${at.seat[2]})) + Math.hypot(M.x - ${at.mat[0]}, M.z - (${at.mat[2]})); })()`);
  ok("Bob's page has the same ones", same < 0.01, `${same.toFixed(3)} m apart`);

  // Bob watches from the side; Alice stands behind the seat, facing over it.
  const [sx, , sz, sy] = at.seat;
  const f = [Math.sin(sy), Math.cos(sy)];
  const see = await beside(bob, at.seat, f, 4);
  const short = await Promise.all([walk(bob, see[0], see[1]), walk(alice, sx - f[0] * 0.7, sz - f[1] * 0.7, Math.atan2(-f[0], -f[1]))]);
  ok('both walked to the swing', short.every((d) => d < 0.3), short.map((d) => d.toFixed(2)).join(' and ') + ' m off');
  await bob.evaluate(`briel.player.place(briel.player.x, briel.player.z, briel.player.feet, Math.atan2(briel.player.x - ${sx}, briel.player.z - (${sz})), -0.12)`, false);
  // Every frame on both pages: how high Alice is, and what is under her.
  await alice.evaluate(`(() => { window.R = []; const f = () => { const p = briel.player, t = briel.toys(); R.push([Date.now(), p.feet, t.mine?.swing.a ?? null, t.flip, p.x, p.z]); requestAnimationFrame(f); }; f(); })()`, false);
  await bob.evaluate(`(() => { window.R = []; const f = () => { const v = briel.avatars.view('${A}'), t = briel.toys(), o = t.others.get('${A}'); if (v) R.push([Date.now(), v.at.y, o && o.seat >= 0 ? o.a * o.way : null, t.flipOf('${A}'), v.at.x, v.at.z, o?.seat ?? -1, o?.mat ?? -1, +briel.net().delay.toFixed(0), +briel.net().late.toFixed(0), briel.net().rate]); requestAnimationFrame(f); }; f(); })()`, false);
  await alice.sleep(800);
  await key(alice, 'KeyE', true); await alice.sleep(60); await key(alice, 'KeyE', false); await alice.sleep(1200);
  ok('Alice sits', await alice.evaluate('briel.toys().sitting'));
  ok('Bob sees her on that seat', (await bob.evaluate(`briel.toys().others.get('${A}')?.seat`)) === at.s);
  ok('and Bob may not take it', !(await bob.evaluate(`briel.toys().nearSeat(${sx}, ${sz}, ${at.seat[1]}) === ${at.s}`)));
  // Pumped for 9 s: W on the way forward, S on the way back.
  let held = '';
  for (const t0 = Date.now(); Date.now() - t0 < 9000; ) {
    const w = await alice.evaluate(`(() => { const a = briel.toys().mine?.swing.a ?? 0, d = a - (window.was ?? 0); window.was = a; return d; })()`);
    const want = w >= 0 ? 'KeyW' : 'KeyS';
    if (want !== held) {
      if (held) await key(alice, held, false);
      await key(alice, (held = want), true);
    }
    await alice.sleep(30);
  }
  if (held) await key(alice, held, false);
  await shot(bob, 'bob-sees-her-swing');
  await alice.evaluate(`new Promise((r) => { let was = 0; const f = () => { const a = briel.toys().mine?.swing.a ?? 0, up = a > was; was = a; up && a > 0.42 ? r(1) : requestAnimationFrame(f); }; f(); })`, true);
  await key(alice, 'Space', true); await alice.sleep(70); await key(alice, 'Space', false); await alice.sleep(1600);
  const swing = [await alice.evaluate('R.splice(0)'), await bob.evaluate('R.splice(0)')];
  const most = (list, i) => Math.max(...list.map((r) => Math.abs(r[i] ?? 0)));
  ok('swung as far on both pages', Math.abs(most(swing[0], 2) - most(swing[1], 2)) < 0.12 && most(swing[0], 2) > 0.6, `${most(swing[0], 2).toFixed(2)} and ${most(swing[1], 2).toFixed(2)} rad`);
  const end = [swing[0].at(-1), swing[1].at(-1)];
  ok('landed in the same place on both pages', Math.hypot(end[0][4] - end[1][4], end[0][5] - end[1][5]) < 0.25, `${Math.hypot(end[0][4] - end[1][4], end[0][5] - end[1][5]).toFixed(2)} m apart, ${Math.hypot(end[0][4] - sx, end[0][5] - sz).toFixed(1)} m from the seat`);

  // The trampoline: up with the jump key, held to bounce; a somersault on the way up.
  const [mx, my, mz] = at.mat;
  const from = await beside(bob, at.mat, [0, 1], 4.4);
  // A little beside its middle, as nobody walks up to it straight: pushing against the round rim she glides aside, and the
  // jump key takes her up all the same (footView.ts facing).
  await Promise.all([walk(alice, mx + 0.12, mz + 1.95, 0), walk(bob, from[0], from[1])]);
  await bob.evaluate(`briel.player.place(briel.player.x, briel.player.z, briel.player.feet, Math.atan2(briel.player.x - ${mx}, briel.player.z - (${mz})), 0)`, false);
  await alice.sleep(500);
  // Up against it, until her figure is turned to it.
  await key(alice, 'KeyW', true); await alice.sleep(350);
  await alice.waitFor('Math.abs(briel.player.facing ?? 0) < 0.15', 8000);
  await key(alice, 'KeyW', false); await alice.sleep(300);
  await key(alice, 'Space', true); await alice.sleep(110); await key(alice, 'Space', false); await alice.sleep(1000);
  ok('Alice is on the trampoline', await alice.evaluate('briel.toys().bouncing'), JSON.stringify(await alice.evaluate(`[briel.player.x - ${mx}, briel.player.z - (${mz}), briel.player.feet - (${my}), briel.player.facing, briel.player.yaw]`)));
  await alice.evaluate('R.length = 0', false); await bob.evaluate('R.length = 0', false);
  await key(alice, 'Space', true); await alice.sleep(6500);
  await alice.evaluate(`new Promise((r) => { const f = () => (briel.player.vy > 4.5 ? r(1) : requestAnimationFrame(f)); f(); })`, true);
  await key(alice, 'KeyC', true); await alice.sleep(330); await shot(bob, 'bob-sees-her-turn'); await key(alice, 'KeyC', false);
  await alice.sleep(2500); await key(alice, 'Space', false); await alice.sleep(400);
  const hop = [await alice.evaluate('R.splice(0)'), await bob.evaluate('R.splice(0)')];
  if (o.out) writeFileSync(join(o.out, 'hop.json'), JSON.stringify(hop));
  // (Turning over, a figure's feet go over its head: those moments left out.)
  const high = hop.map((l) => Math.max(...l.filter((r) => !r[3]).map((r) => r[1])) - my), deep = hop.map((l) => my + 0.9 - Math.min(...l.map((r) => r[1])));
  ok('as high on both pages', Math.abs(high[0] - high[1]) < 0.15 && high[0] > 2, `${high.map((v) => v.toFixed(2)).join(' and ')} m over the ground`);
  ok('as deep in the mat on both pages', Math.abs(deep[0] - deep[1]) < 0.15, `${deep.map((v) => v.toFixed(2)).join(' and ')} m`);
  ok("the mat gives under her on Bob's page", hop[1].some((r) => r[7] === at.m));
  ok('she turns over on both pages', most(hop[0], 3) > 3 && most(hop[1], 3) > 3, `${most(hop[0], 3).toFixed(1)} and ${most(hop[1], 3).toFixed(1)} rad`);
  // Held back by the server, she would lag behind herself on Bob's page: her height there at each moment, best matched in time.
  // Second by second, and of those the middle one: a page that stands still for half a second on a busy PC is later from there on.
  const height = (l, t) => l.reduce((best, r) => (Math.abs(r[0] - t) < Math.abs(best[0] - t) ? r : best))[1];
  const turning = (t) => hop[1].some((r) => r[3] && Math.abs(r[0] - t) < 500);
  const probe = hop[0].filter((r, i) => i % 6 === 0 && i > 60 && i < hop[0].length - 60 && !turning(r[0]));
  const seconds = [...Map.groupBy(probe, (r) => Math.floor((r[0] - probe[0][0]) / 1000)).values()].filter((l) => l.length > 3).map((l) => {
    let best = [0, Infinity];
    for (let d = 0; d <= 500; d += 10) {
      const e = Math.sqrt(l.reduce((s, r) => s + (height(hop[1], r[0] + d) - r[1]) ** 2, 0) / l.length);
      if (e < best[1]) best = [d, e];
    }
    return best;
  }).sort((a, b) => a[1] - b[1]);
  const [lag, off] = seconds[seconds.length >> 1] ?? [0, Infinity];
  ok('Bob sees each bounce as it was', off < 0.12, `${off.toFixed(3)} m off over ${probe.length} moments, ${lag} ms later`);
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
