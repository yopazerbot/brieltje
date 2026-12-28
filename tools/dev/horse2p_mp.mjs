// Whistle for a horse and ride two on one (world/horseCall.ts, server/horseRide.mjs), three players on a throwaway game
// server through a dev server whose proxy points at it (API_PORT=<server port> npx vite --port <n>). Alice whistles in
// the meadow's road side: a horse comes to her and stops beside her; she gets on. Bob climbs on behind her (Use by her
// horse): on his page he sits behind her and his gun is put away; on Carol's and Alice's he sits behind the saddle. Alice
// rides on with W: Bob goes along on every page. Alice gets off: Bob is off too, on his feet beside the horse. Pictures
// of all three pages on the way. With --phone, a fourth run alone on a phone (touch, Low): holding the Use button with
// nothing to use whistles, and a horse comes. With --at jumping they start at the jumping course: one of its own horses
// comes out of its bay.
//   node tools/dev/horse2p_mp.mjs --url http://localhost:5437/ --ports 9741,9742,9743 --out <folder> [--phone 9744] [--at jumping]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options, ownEyes, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5437/', ports: '9741,9742,9743', out: '', phone: '', at: 'house' });
/** Where Alice whistles, Bob and Carol, and the way they look. */
const [ALICE, BOB, CAROL, LOOK] = { house: [[-6, 50], [-9, 47], [0, 46], Math.PI], jumping: [[-37, 329], [-40, 331.5], [-32, 324], -2.44] }[o.at];
localOnly(o.url, '--url'); // three players join: a throwaway server on this computer only
const ports = o.ports.split(',').map(Number);
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};
const browsers = [];

/** A page that joins the game together under `name`, in Action and in first person: there a gun shows in the hand, or doesn't. */
async function player(port, name) {
  const b = await launch({ port, width: 1000, height: 560 });
  browsers.push(b);
  console.log(name, 'browser PID:', b.pid);
  await ownEyes(b);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','${o.at}');localStorage.setItem('briel.playMode','action');localStorage.setItem('briel.feedback','later');` });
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
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.evaluate("document.getElementById('cc-close')?.click(); document.querySelectorAll('.things-close, #things-close').forEach((e) => e.click())", false);
  await b.sleep(1500);
  return b;
}
/** To (x, z) facing `yaw`, then long enough for the server's copy to catch up at a run. */
const goTo = async (b, x, z, yaw = 0, wait = true) => {
  const d = await b.evaluate(`(() => { const p = briel.player; const d = Math.hypot(p.x - ${x}, p.z - ${z}); briel.teleport(${x}, ${z}, briel.world.groundAt(${x}, ${z}, 200, 0).y, ${yaw}, -0.05); return d; })()`);
  if (wait) await b.sleep(Math.min(30000, 1500 + (d / 4) * 1000));
};
const key = (b, code, type) => b.send('Input.dispatchKeyEvent', { type, code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: code.charCodeAt(3) });
const press = async (b, code, ms = 80) => {
  await key(b, code, 'keyDown');
  await b.sleep(ms);
  await key(b, code, 'keyUp');
};
const view = (b) => b.evaluate(`(() => ({
  mounted: briel.horses.mounted, behind: briel.horseCall.behind,
  horses: briel.horses.horses.map((_, i) => { const h = briel.horses.body(i); return { i, x: +h.x.toFixed(2), z: +h.z.toFixed(2), rider: h.state.rider, pillion: h.state.pillion ?? null, speed: +h.speed.toFixed(2) }; }),
  gun: !briel.weapon.hiddenFlag, x: +briel.player.x.toFixed(2), z: +briel.player.z.toFixed(2),
}))()`);
/** Where the page draws `name`'s figure, and the seat it sits on (world/horses.ts seat). */
const figure = (b, name) => b.evaluate(`(() => {
  const key = [...briel.avatars.avatars.keys()].find((k) => k.toLowerCase() === '${name}'.toLowerCase());
  const a = key && briel.avatars.avatars.get(key);
  const seat = key ? briel.horses.seat(key) : null;
  if (!a) return null;
  const p = a.root.position;
  return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), shown: a.root.visible, seat: seat ? { x: +seat.x.toFixed(2), y: +seat.y.toFixed(2), z: +seat.z.toFixed(2) } : null };
})()`);
const shots = async (label, pages) => {
  if (!o.out) return;
  for (const [n, b] of pages) await b.screenshot(join(o.out, `${label}_${n}.png`));
};

try {
  const tag = Math.random().toString(36).slice(2, 6);
  const [A, B, C] = [`Alice${tag}`, `Bob${tag}`, `Carol${tag}`];
  const alice = await player(ports[0], A);
  const bob = await player(ports[1], B);
  const carol = await player(ports[2], C);
  const all = [['alice', alice], ['bob', bob], ['carol', carol]];

  // Alice on the meadow's road side, or by the course's bays; she whistles with H.
  await Promise.all([goTo(alice, ...ALICE, LOOK), goTo(bob, ...BOB, LOOK), goTo(carol, ...CAROL, LOOK)]);
  await press(alice, 'KeyH');
  await alice.sleep(600);
  const called = await alice.evaluate('briel.horses.horses.findIndex((_, i) => briel.horses.called(i, briel.horses.sharedMs()))');
  ok('H whistles: a horse is called to Alice', called >= 0, String(called));
  await carol.sleep(1200);
  await shots('1_coming', all);
  await alice.sleep(14000);
  const v1 = await view(alice);
  const h = v1.horses[called];
  const gap = Math.hypot(h.x - v1.x, h.z - v1.z);
  ok('it stops beside her, about two metres away', gap > 1.2 && gap < 3, `${gap.toFixed(2)} m`);
  const onCarol = (await view(carol)).horses[called];
  ok('Carol sees it at the same place', Math.hypot(onCarol.x - h.x, onCarol.z - h.z) < 0.3, JSON.stringify(onCarol));

  // Alice gets on (E), Bob comes to its side and gets on behind her (E).
  await press(alice, 'KeyE');
  await alice.sleep(1200);
  ok('E: Alice rides it', (await view(alice)).mounted === called);
  await goTo(bob, h.x - 1.3, h.z - 0.4, Math.PI / 2);
  const prompt = await bob.evaluate("document.querySelector('#prompt')?.textContent ?? document.querySelector('.prompt')?.textContent ?? ''");
  ok('Bob is offered the seat behind her', /behind/i.test(prompt), JSON.stringify(prompt));
  await press(bob, 'KeyE');
  await bob.sleep(1500);
  const vb = await view(bob);
  ok('E: Bob sits behind her', vb.behind === called && vb.horses[called].rider?.toLowerCase() === A.toLowerCase() && vb.horses[called].pillion?.toLowerCase() === B.toLowerCase(), JSON.stringify(vb.horses[called]));
  ok('his gun is put away there', !vb.gun);
  // Carol to the horse's side, looking at it.
  const hh = await carol.evaluate(`(() => { const b = briel.horses.body(${called}); return { x: b.x, z: b.z, yaw: b.yaw }; })()`);
  const side = { x: hh.x + Math.cos(hh.yaw) * 4.2, z: hh.z - Math.sin(hh.yaw) * 4.2 };
  await goTo(carol, side.x, side.z, Math.atan2(side.x - hh.x, side.z - hh.z));
  await carol.sleep(1000);
  const onC = await figure(carol, B);
  ok('on Carol\'s page Bob sits behind the saddle', !!onC?.seat && onC.shown, JSON.stringify(onC));
  const onA = await figure(alice, B);
  ok('on Alice\'s page too', !!onA?.seat && onA.shown, JSON.stringify(onA));
  await shots('2_two_on_one', all);

  // Alice rides on (W held): Bob goes along.
  const before = (await view(carol)).horses[called];
  await key(alice, 'KeyW', 'keyDown');
  await alice.sleep(2500);
  await key(alice, 'KeyW', 'keyUp');
  await alice.sleep(1500);
  const after = (await view(carol)).horses[called];
  const bobNow = await view(bob);
  ok('W: the horse goes on with both', Math.hypot(after.x - before.x, after.z - before.z) > 3 && after.pillion?.toLowerCase() === B.toLowerCase(), `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  ok('Bob\'s page goes along', Math.hypot(bobNow.x - bobNow.horses[called].x, bobNow.z - bobNow.horses[called].z) < 0.6, JSON.stringify(bobNow));
  const hh2 = await carol.evaluate(`(() => { const b = briel.horses.body(${called}); return { x: b.x, z: b.z, yaw: b.yaw }; })()`);
  const side2 = { x: hh2.x - Math.cos(hh2.yaw) * 4.5 - Math.sin(hh2.yaw) * 1.5, z: hh2.z + Math.sin(hh2.yaw) * 4.5 - Math.cos(hh2.yaw) * 1.5 };
  await goTo(carol, side2.x, side2.z, Math.atan2(side2.x - hh2.x, side2.z - hh2.z));
  await carol.sleep(800);
  await shots('3_after_the_ride', all);

  // Alice gets off: Bob is off too.
  await press(alice, 'KeyE');
  await alice.sleep(1500);
  const vb2 = await view(bob);
  ok('Alice gets off: Bob is off too, on his feet beside it', vb2.behind === -1 && Math.hypot(vb2.x - vb2.horses[called].x, vb2.z - vb2.horses[called].z) > 0.6 && Math.hypot(vb2.x - vb2.horses[called].x, vb2.z - vb2.horses[called].z) < 3, JSON.stringify(vb2));
  ok('and his gun is back', vb2.gun);
  await shots('4_off', all);
  for (const b of browsers.splice(0)) b.close();

  // A phone, alone, on Low: holding the Use button with nothing to use whistles.
  if (o.phone) {
    const p = await launch({ port: Number(o.phone), width: 844, height: 390 });
    browsers.push(p);
    console.log('phone browser PID:', p.pid);
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.feedback','later');" });
    const url = new URL(o.url);
    url.searchParams.set('nobake', '');
    await startGame(p, url.href, { phone: true, noAsk: true });
    await p.evaluate("document.getElementById('cc-close')?.click()", false);
    await p.sleep(1500);
    ok('the phone is on Low', await p.evaluate("briel.graphics?.preset?.() ?? localStorage.getItem('briel.graphics') ?? 'low'").then((q) => !q || /low/i.test(String(q))));
    await goTo(p, -6, 50, Math.PI, false);
    await p.sleep(800);
    const r = await p.evaluate("(() => { const b = document.querySelector('.tbtn.t-use'); if (!b || b.classList.contains('hidden')) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
    ok('the touch Use button shows on foot', !!r, JSON.stringify(r));
    if (r) {
      await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] });
      await p.sleep(1200);
      await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await p.sleep(600);
      const c2 = await p.evaluate('briel.horses.horses.findIndex((_, i) => briel.horses.called(i, briel.horses.sharedMs()))');
      ok('holding Use whistles on a phone: a horse comes', c2 >= 0, String(c2));
      if (o.out) await p.screenshot(join(o.out, '5_phone_whistle.png'));
    }
  }
} catch (e) {
  console.log('FAIL', String(e?.stack ?? e));
  failed++;
} finally {
  for (const b of browsers) b.close();
}
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
