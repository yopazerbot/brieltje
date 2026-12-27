// The ways over the roofs round the church, together (src/roofs/): two real pages on a throwaway game server that serves a
// build with window.briel (NODE_ENV=development). Climber goes up a ladder, over the rope bridge, along the single rope until
// the balance is gone, hand over hand under it, up over the garage's edge and down the cable, on held keys at its own pace;
// Watcher stands by, and must see it where it is, in the pose of that way: nothing of it is sent but the place. Then the
// admin starts a teams game and one of Steal the flag: every way is shut for both, and open again after it. Last a Zombies
// game: every way stays open, and the horde comes up after both of them on the long house's roof, the same ones in both pages.
//
//   ADMIN_PASSWORD=... node tools/dev/roofs_mp.mjs --url http://localhost:8521/ --api http://localhost:8521 \
//     --ports 15241,15242 [--quality medium] [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:8521/', api: 'http://localhost:8521', ports: '15241,15242', quality: 'medium', out: '' });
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
  const [climber, watcher] = [await page(ports[0], `Climb${tag}`), await page(ports[1], `Watch${tag}`)];
  const name = `climb${tag}`;
  for (const b of [climber, watcher]) await b.evaluate("briel.travel('church')", false); // the server's own trip: it knows where we stand
  for (const b of [climber, watcher]) await b.waitFor('!!briel.roofs?.ways', 60000);
  await climber.sleep(3000);
  const own = () => read(climber, "(() => { const p = briel.player, q = briel.roofs.ways.on; return { x: p.x, y: p.feet, z: p.z, on: q?.on ?? '', how: q?.how ?? '' }; })()");
  /** Climber as Watcher has it: the place, and what Watcher's ways make of it. */
  const seen = () => read(watcher, `(() => { const a = briel.avatars.avatars.get(${js(name)}), w = briel.roofs.ways; if (!a) return null; const p = a.root.position, r = w.others.get(a.name) ?? w.others.get(${js(name)}) ?? [...w.others.values()][0];
    return { x: p.x, y: p.y, z: p.z, ladder: !!w.onLadder(p.x, p.z, p.y), rope: r?.r.way.spec.id ?? '', hang: r?.hang ?? 0, edge: w.pulls.size, cable: w.slides[0]?.others.size ?? 0 }; })()`);
  const apart = (a, q) => (q ? Math.hypot(a.x - q.x, a.y - q.y, a.z - q.z) : Infinity);
  const at = (q) => q && js(Object.fromEntries(Object.entries(q).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v])));
  /** Climber to a place, and until Watcher sees it there: the server lets nobody go faster than a run. */
  const start = async (what, from, to) => {
    await hold(climber, null);
    await put(climber, from, to);
    let q = null;
    for (let i = 0; i < 100; i++) {
      await climber.sleep(400);
      q = await seen();
      if (apart(await own(), q) < 0.35) return;
    }
    ok(`${what}: Watcher sees Climber at the start`, false, `${at(await own())} seen ${at(q)}`);
  };
  /** The way of the one and of the other while `go` runs, and how far Watcher ever saw them from the way they went. */
  const follow = async (go) => {
    for (const [b, s] of [[climber, 'const p = briel.player; return [p.x, p.feet, p.z];'], [watcher, `const p = briel.avatars.avatars.get(${js(name)})?.root.position; return p ? [p.x, p.y, p.z] : null;`]]) {
      await b.evaluate(`(() => { clearInterval(window.__rec); window.__way = []; const f = () => { ${s} }; window.__rec = setInterval(() => { const q = f(); if (q) window.__way.push(q); }, 30); })()`, false);
    }
    await go();
    await climber.sleep(700);
    const [mine, theirs] = [await read(climber, '(clearInterval(window.__rec), window.__way)'), await read(watcher, '(clearInterval(window.__rec), window.__way)')];
    let worst = 0;
    for (const q of theirs) {
      let near = Infinity;
      for (let i = 1; i < mine.length; i++) {
        const [a, b] = [mine[i - 1], mine[i]];
        const d = b.map((v, k) => v - a[k]);
        const long = d.reduce((n, v) => n + v * v, 0);
        const f = long ? Math.max(0, Math.min(1, d.reduce((n, v, k) => n + v * (q[k] - a[k]), 0) / long)) : 0;
        near = Math.min(near, Math.hypot(...q.map((v, k) => v - a[k] - d[k] * f)));
      }
      worst = Math.max(worst, near);
    }
    return worst;
  };
  const shot = async (n) => {
    if (!o.out) return;
    await watcher.screenshot(join(o.out, `${n}_watcher.png`));
    await climber.screenshot(join(o.out, `${n}_climber.png`));
  };

  // Up the ladder of the long house.
  await put(watcher, [509.4, -775.2, 4.8], [506.8, -773.2], 0.25);
  await start('ladder', [507.473, -774.375, 4.67], [504.472, -769.353]);
  let worst = await follow(async () => {
    await hold(climber, { moveY: 1 });
    await climber.waitFor('briel.player.feet > 5.6', 9000).catch(() => {}); // by height: a slow page climbs slower than the clock
    await hold(climber, null);
  });
  let [me, q] = [await own(), await seen()];
  for (let i = 0; i < 10 && !(q?.ladder && apart(me, q) < 0.2); i++) { // it has just stopped: the other page draws it to a stand a moment later
    await climber.sleep(150);
    [me, q] = [await own(), await seen()];
  }
  ok('on the ladder, for both', me.on === 'ladder' && me.y > 5.2 && q?.ladder && apart(me, q) < 0.2, `${at(me)} seen ${at(q)}`);
  ok('and on the way there', worst < 0.5, `${worst.toFixed(2)} m from it at most`); // drawn a fifth of a second late, more on a busy PC
  await shot('ladder');

  // Over the street by the rope bridge.
  await put(watcher, [505.9, -767.2, 13.2], [508.6, -778], 0.02);
  await start('bridge', [504.428, -768.187, 13.32], [512.338, -787.292]);
  worst = await follow(async () => {
    await hold(climber, { moveY: 1 });
    await climber.sleep(4200);
    await hold(climber, null);
  });
  [me, q] = [await own(), await seen()];
  ok('on the rope bridge, for both', me.on === 'rope' && q?.rope === 'street' && q.hang < 0.05 && apart(me, q) < 0.3, `${at(me)} seen ${at(q)}`);
  ok('and on the way there', worst < 0.45, `${worst.toFixed(2)} m from it at most`);
  await shot('bridge');

  // The single rope over the drive: along it in balance, then off it, by the hands.
  await put(watcher, [544.2, -778.6, 14.4], [540.5, -780.7], 0.05);
  await start('single rope', [536.149, -781.543, 14.14], [543.597, -780.025]);
  worst = await follow(async () => {
    await climber.evaluate(`(() => { clearInterval(window.__bal); window.__bal = setInterval(() => { const o = briel.roofs.ways.on; const a = o?.on === 'rope' && o.how === 'walk' ? (o.balance.a + o.balance.v * 0.6) * o.dir : 0; briel.hold({ moveY: 1, moveX: Math.max(-1, Math.min(1, -a * 3)) }); }, 30); })()`, false);
    await climber.sleep(3300);
  });
  [me, q] = [await own(), await seen()];
  ok('on the single rope, for both', me.on === 'rope' && me.how === 'walk' && q?.rope === 'drive' && q.hang < 0.05 && apart(me, q) < 0.8, `${at(me)} seen ${at(q)}`);
  ok('and on the way there', worst < 0.45, `${worst.toFixed(2)} m from it at most`);
  await shot('single');
  await climber.evaluate('clearInterval(window.__bal), briel.hold(null), 0', false);
  await climber.waitFor("briel.roofs.ways.on?.how === 'hang'", 20000).catch(() => {});
  worst = await follow(async () => {
    await climber.sleep(600);
    await hold(climber, { moveY: 1 });
    await climber.sleep(1500);
    await hold(climber, null);
  });
  [me, q] = [await own(), await seen()];
  ok('out of balance: hanging from it, for both', me.on === 'rope' && me.how === 'hang' && q?.rope === 'drive' && q.hang > 0.9 && apart(me, q) < 0.35, `${at(me)} seen ${at(q)}`);
  await shot('hang');

  // Up over the garage's edge.
  await put(watcher, [546.9, -746.2, 5.6], [549.6, -743.3], 0.3);
  await start('edge', [549.291, -743.297, 6.905], [554.583, -742.863]);
  let edge = 0;
  worst = await follow(async () => {
    await climber.evaluate('briel.press({ jumpPressed: true }), 0', false);
    for (let i = 0; i < 12; i++) {
      await climber.sleep(110);
      edge = Math.max(edge, (await seen())?.edge ?? 0);
      if (i === 4) await shot('edge');
    }
  });
  [me, q] = [await own(), await seen()];
  ok('over the garage’s edge, for both', me.y > 8.8 && edge > 0 && apart(me, q) < 0.3, `${at(me)} seen ${at(q)}, pulling themselves up: ${edge > 0}`);

  // Down the cable.
  await put(watcher, [525.2, -762, 5.3], [519.5, -760.4], 0.28);
  await start('cable', [512.119, -763.57, 13.32], [529.366, -756.45]);
  let hung = 0;
  worst = await follow(async () => {
    await hold(climber, { moveY: 1 });
    // 16 looks take it down; a page that draws slowly plays slower than the clock and needs more.
    for (let i = 0; i < 60 && (i < 16 || (await own()).on); i++) {
      await climber.sleep(280);
      hung = Math.max(hung, (await seen())?.cable ?? 0);
      if (i === 9) await shot('cable');
    }
    await hold(climber, null);
  });
  [me, q] = [await own(), await seen()];
  ok('down the cable and on the square, for both', me.y < 5.5 && !me.on && hung > 0 && apart(me, q) < 0.35, `${at(me)} seen ${at(q)}, on the cable: ${hung > 0}`);
  ok('and on the way there', worst < 0.6, `${worst.toFixed(2)} m from it at most`);

  // A game of two sides: no way up, for either side; the ladders are gone.
  const shut = (b) => read(b, "({ shut: briel.roofs.ways.shut, ladders: briel.roofs.ways.look.ladder.filter((m) => m.visible).length, lights: briel.roofs.ways.ropes.filter((r) => r.trim?.mesh.visible).length })");
  const open = [await shut(climber), await shut(watcher)];
  ok('open before it', open.every((s) => !s.shut && s.ladders > 0), js(open));
  for (const [what, mode, on] of [['a teams game', { kind: 'teams' }, 'briel.games.teamsOn'], ['Steal the flag', { kind: 'flag', place: 'compact' }, 'briel.games.flagOn']]) {
    admin.send(js({ t: 'mode', ...mode }));
    for (const b of [climber, watcher]) await b.waitFor(on, 30000);
    await climber.sleep(1500);
    const now = [await shut(climber), await shut(watcher)];
    ok(`${what}: every way is shut, for both`, now.every((s) => s.shut && !s.ladders && !s.lights), js(now));
    let took = '';
    for (const l of await read(climber, "briel.roofs.ways.ladders.map((l) => [l.spec.id, l.spec.foot, l.spec.exit])")) {
      const [id, f, e] = l;
      const [dx, dz] = [e[0] - f[0], e[2] - f[2]];
      const n = Math.hypot(dx, dz);
      await put(climber, [f[0] - (dx / n) * 0.7, f[2] - (dz / n) * 0.7, f[1] + 0.05], [e[0], e[2]]);
      await climber.sleep(250);
      await hold(climber, { moveY: 1 });
      await climber.sleep(1300);
      await hold(climber, null);
      const p = await own();
      if (p.on || p.y > f[1] + 1) took += `${id} ${at(p)} `;
    }
    ok(`${what}: no ladder takes anybody up`, !took, took);
    if (what === 'a teams game') {
      await put(watcher, [521.5, -771.5, 5], [522.6, -780], 0.15);
      await watcher.sleep(1200);
      await shot('shut');
    }
    admin.send(js({ t: 'mode', kind: 'free' }));
    for (const b of [climber, watcher]) await b.waitFor(`!(${on})`, 30000);
    await climber.sleep(1500);
  }
  const after = [await shut(climber), await shut(watcher)];
  ok('open again after it', after.every((s) => !s.shut && s.ladders > 0), js(after));

  // Zombies: up the long house's ladder both, and the horde after them.
  admin.send(js({ t: 'mode', kind: 'zombies', place: 'church' }));
  for (const b of [climber, watcher]) await b.waitFor("briel.games.view.kind === 'zombies'", 30000);
  await climber.sleep(2500);
  const horde = [await shut(climber), await shut(watcher)];
  ok('Zombies: every way stays open', horde.every((s) => !s.shut && s.ladders > 0), js(horde));
  await start('ladder in Zombies', [507.473, -774.375, 4.67], [504.472, -769.353]);
  await put(watcher, [507.2, -774.9, 4.67], [504.472, -769.353]);
  await hold(climber, { moveY: 1 });
  await climber.sleep(3500);
  await hold(watcher, { moveY: 1 });
  await climber.sleep(3500);
  await hold(climber, null);
  await watcher.sleep(3500);
  await hold(watcher, null);
  me = await own();
  ok('Zombies: up the ladder and on the roof', me.y > 9, at(me));
  admin.send(js({ t: 'zwave', wave: 5 }));
  const up = `({ on: briel.combat.alive, zs: [...briel.zombies.zs.values()].filter((z) => !z.downAt).map((z) => [z.id, z.x, z.y, z.z, z.aloft && z.climb?.way >= 0 ? z.climb.phase : '']) })`;
  const climbed = new Set(), agreed = new Set(), phases = new Set();
  let far = 0, taken = 0;
  for (let i = 0; i < 150; i++) {
    const [a, b] = await Promise.all([read(climber, up), read(watcher, up)]);
    if (!a.on && !b.on) break;
    const theirs = new Map(b.zs.map((z) => [z[0], z]));
    let busy = 0;
    for (const z of a.zs) {
      if (!z[4]) continue;
      climbed.add(z[0]);
      phases.add(z[4]);
      busy++;
      const q = theirs.get(z[0]);
      if (!q?.[4]) continue;
      agreed.add(z[0]);
      far = Math.max(far, Math.hypot(z[1] - q[1], z[2] - q[2], z[3] - q[3]));
    }
    if (busy >= 2 && taken < 3) await shot(`horde${taken++}`);
    await climber.sleep(300);
  }
  ok('Zombies: they come up after them, in both pages', climbed.size >= 3 && agreed.size >= climbed.size * 0.8, `${climbed.size} climbing, ${agreed.size} of them seen by both, ${far.toFixed(2)} m apart at most, ${[...phases].join(' ')}`);
  ok('Zombies: as high in both', far < 1.2, far.toFixed(2));
  admin.send(js({ t: 'mode', kind: 'free' }));
  await climber.sleep(1500);
  for (const [n, b] of [['Climber', climber], ['Watcher', watcher]]) {
    const errors = b.logs.filter((l) => /^(error|exception)/i.test(l));
    ok(`${n}: no errors in the page`, !errors.length, errors.slice(0, 3).join(' | ').slice(0, 500));
  }
} finally {
  for (const b of pages) b.close();
  admin.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
