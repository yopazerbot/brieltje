// Two players together on a throwaway game server, through a dev server whose proxy points at it
// (API_PORT=<server port> npx vite --port <n>), at a café one can walk into: Alice opens its front door with the use key
// (one that stands open at the start she shuts and opens again), walks in and shoots a window from inside; on Bob's page the same door
// must open, she must stand on the same floor at the same spot and the same pane must be gone. Bob then opens a door far
// away: the server must not pass that on.
// In December Santa's sleigh stands in the way from the church: add ?day=2027-04-20 to the address (world/season.ts).
//   node tools/dev/cafe_mp.mjs --url http://localhost:5742/ --ports 9926,9927 [--cafe sparrenhof|corner_cafe|keet] [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { arrived, landed, launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5742/', ports: '9926,9927', out: '', quality: 'medium', cafe: 'sparrenhof' });
localOnly(o.url, '--url'); // two players join: a throwaway server on this computer only
const [pa, pb] = o.ports.split(',').map(Number);
/** Where a player starts for it, how the page hands it over (main.ts `briel`), how far before its front door Alice stands (m),
 * the way both take there first (`way`: the church stands between a start behind it and the café beside it), and where only
 * she walks by after that (`by`): a village map on its post and the porch's pillar stand before the corner café's door (the
 * server takes nobody through them). */
const CAFES = {
  sparrenhof: { spawn: 'sparrenhof', it: 'briel.sparrenhof()', before: 1.5 },
  corner_cafe: { spawn: 'church', it: 'briel.cornerCafe()', before: 0.4, by: [[552.2, -762.6], [552.96, -760.6]] },
  keet: { spawn: 'church', it: 'briel.keetCafe()', before: 1.2, way: [[537, -772], [536.6, -760.6]] },
};
const cafe = CAFES[o.cafe];
if (!cafe) throw new Error(`--cafe is one of ${Object.keys(CAFES).join(', ')}`);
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

/** A page that joins the game together under `name`, by the café (as tools/dev/toys_mp.mjs). */
async function player(port, name) {
  const b = await launch({ port, width: 1100, height: 700 });
  console.log(name, 'browser PID:', b.pid);
  const keep = { graphics: o.quality, lang: 'en', look: 'b0s3o1c0h0', spawn: cafe.spawn, playMode: 'action', steps: 'done', auto: '0', feedback: 'asked' }; // the last: no card over the page after two minutes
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
/** Walked to (x, z) at 4 m/s, straight (the server lets no one go faster), then turned to `yaw`; gives up after 2 minutes.
 * On a busy computer a page draws a frame or two a second: then a step is as long as that takes, up to 1.6 m. */
const walk = (b, x, z, yaw = 0, pitch = -0.05) => b.evaluate(`(async () => {
  const p = briel.player, from = performance.now(); let last = from;
  while (last - from < 120000) {
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now(), dt = Math.min(0.4, (now - last) / 1000); last = now;
    const d = Math.hypot(${x} - p.x, ${z} - p.z);
    if (d < 0.02) break;
    const s = Math.min(d, 4 * dt), nx = p.x + ((${x} - p.x) / d) * s, nz = p.z + ((${z} - p.z) / d) * s;
    p.place(nx, nz, briel.world.groundAt(nx, nz, p.feet, 0.5).y, Math.atan2(-(${x} - p.x), -(${z} - p.z)), -0.1);
  }
  p.place(p.x, p.z, p.feet, ${yaw}, ${pitch});
  return Math.hypot(${x} - p.x, ${z} - p.z);
})()`, true);
const yawTo = ([x, z], [tx, tz]) => Math.atan2(x - tx, z - tz);

const tag = Math.random().toString(36).slice(2, 6);
const [A, B] = [`alice${tag}`, `bob${tag}`]; // the server writes names in small letters
const [alice, bob] = await Promise.all([player(pa, A), new Promise((r) => setTimeout(r, 4000)).then(() => player(pb, B))]);
try {
  await arrived(cafe.it, alice, bob);
  await landed(alice, bob);
  await Promise.all([alice, bob].map((b) => b.waitFor(`!!${cafe.it}?.drawn`, 180000)));
  // Its front door, the way in through it, and the window nearest to that door.
  const plan = await alice.evaluate(`(() => {
    const c = ${cafe.it}.cafe, d = c.doors.find((e) => e.panels.some((p) => p.outside)), p = d.panels;
    const from = p[0].a, to = p.length > 1 ? p[1].a : p[0].b, at = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]), n = [(to[1] - from[1]) / l, -(to[0] - from[0]) / l], inwards = c.contains(at[0] + n[0] * 1.8, at[1] + n[1] * 1.8) ? n : [-n[0], -n[1]]; // (1.8 m: past a porch)
    const panes = c.prisms.filter((q) => Number.isInteger(q.glass) && !q.off).map((q) => ({ i: q.glass, x: q.p[0].reduce((s, v) => s + v[0], 0) / q.p[0].length, z: q.p[0].reduce((s, v) => s + v[1], 0) / q.p[0].length, y: (q.y0 + q.y1) / 2 }));
    panes.sort((a, b) => Math.hypot(a.x - at[0], a.z - at[1]) - Math.hypot(b.x - at[0], b.z - at[1]));
    const last = c.doors.map((e) => e.panels[0].a).map((v, i) => [Math.hypot(v[0] - at[0], v[1] - at[1]), i]).sort((a, b) => b[0] - a[0])[0][1];
    return { id: d.id, at, inwards, panes, far: c.doors[last].id, floor: c.floor };
  })()`);
  const spot = (m) => [plan.at[0] + plan.inwards[0] * m, plan.at[1] + plan.inwards[1] * m];
  const [out, inside, aside] = [spot(-cafe.before), spot(2.2), [spot(-3.4)[0] + plan.inwards[1] * 2, spot(-3.4)[1] - plan.inwards[0] * 2]];
  for (const at of cafe.way ?? []) await Promise.all([walk(alice, ...at), walk(bob, ...at)]);
  for (const by of cafe.by ?? []) await walk(alice, ...by);
  const short = await Promise.all([walk(alice, ...out, yawTo(out, plan.at)), walk(bob, ...aside, yawTo(aside, plan.at))]);
  ok('both walked to the front door', short.every((d) => d < 0.3), short.map((d) => d.toFixed(2)).join(' and ') + ' m off');
  await bob.waitFor(`briel.avatars.names().includes('${A}')`, 20000).catch(() => {});

  const open = (b, id) => b.evaluate(`briel.doors.isOpen('${id}')`);
  const use = async () => {
    for (const type of ['keyDown', 'keyUp']) { await alice.send('Input.dispatchKeyEvent', { type, code: 'KeyE', key: 'e', windowsVirtualKeyCode: 69 }); await alice.sleep(70); }
    await alice.sleep(900);
  };
  /** Whether it comes to stand so on their page: a page on a busy PC takes its time over it. */
  const comes = async (b, want) => {
    for (let i = 0; i < 25; i++) {
      if ((await open(b, plan.id)) === want) return true;
      await b.sleep(200);
    }
    return false;
  };
  const was = await open(alice, plan.id); // (a café may start the day with its door open)
  ok('the door stands the same on both pages', was === (await open(bob, plan.id)), `${plan.id} ${was ? 'open' : 'shut'}`);
  await alice.sleep(300);
  await use();
  ok('Alice swings it with the use key', await comes(alice, !was));
  ok('and it swings on Bob\'s page too', await comes(bob, !was));
  await alice.waitFor(`!briel.doors.ajar('${plan.id}') || ${!was}`, 8000).catch(() => {}); // shut it hangs before her again, on a slow page after a while
  if (was) await use();
  ok('open on both for the way in', (await comes(alice, true)) && (await comes(bob, true)));

  const off = await walk(alice, ...inside, yawTo(inside, plan.at));
  await alice.sleep(900);
  const own = await alice.evaluate(`[briel.player.x, briel.player.feet, briel.player.z, ${cafe.it}.inside, ${cafe.it}.room]`);
  const seen = await bob.evaluate(`(() => { const v = briel.avatars.view('${A}'); return v && [v.at.x, v.at.y, v.at.z]; })()`);
  ok('Alice is in the café', off < 0.3 && own[3], `${own[4] || '-'}, floor ${(own[1] - plan.floor).toFixed(3)} m off`);
  ok('Bob sees her where she is', !!seen && Math.hypot(seen[0] - own[0], seen[1] - own[1], seen[2] - own[2]) < 0.2, seen ? `${Math.hypot(seen[0] - own[0], seen[1] - own[1], seen[2] - own[2]).toFixed(3)} m apart` : 'not at all');
  await shot(bob, 'bob-sees-her-inside');

  // The nearest window in plain sight from where she stands inside.
  const pane = await alice.evaluate(`(() => {
    const p = briel.player, eye = p.feet + 1.65;
    return ${JSON.stringify(plan.panes)}.find((q) => {
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      for (let d = 0.3; d < l - 0.4; d += 0.08) {
        const k = d / l, y = eye + (q.y - eye) * k;
        if (briel.world.touching(p.x + (q.x - p.x) * k, p.z + (q.z - p.z) * k, y - 0.06, y + 0.06, 0.06)) return false;
      }
      return l > 1;
    }) ?? null;
  })()`);
  ok('a window in plain sight', !!pane, pane ? `pane ${pane.i}` : '');
  if (!pane) throw new Error('no window to shoot at');
  const aim = `(() => { const p = briel.player; p.place(p.x, p.z, p.feet, Math.atan2(p.x - (${pane.x}), p.z - (${pane.z})), Math.atan2(${pane.y} - (p.feet + 1.65), Math.hypot(p.x - (${pane.x}), p.z - (${pane.z})))); })()`;
  const broken = (b) => b.evaluate(`briel.glass.brokenList.includes(${pane.i})`);
  ok('its window is whole on both pages', !(await broken(alice)) && !(await broken(bob)), `pane ${pane.i}`);
  for (let i = 0; i < 6 && !(await broken(alice)); i++) {
    await alice.evaluate(aim, false);
    await alice.sleep(150);
    await alice.evaluate('void briel.fire()', false);
    await alice.sleep(450);
  }
  await alice.sleep(600);
  ok('Alice shoots it out', await broken(alice));
  ok('it is gone on Bob\'s page too', await broken(bob));
  await shot(alice, 'alice-at-the-window');

  // What the server must not take: a door out of reach (server/doorReach.mjs).
  const farWas = await open(alice, plan.far);
  await bob.evaluate(`briel.doors.onToggle('${plan.far}', ${!farWas}, 1)`, false);
  await bob.sleep(900);
  ok('a door out of Bob\'s reach stays as it was for Alice', (await open(alice, plan.far)) === farWas, plan.far);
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
