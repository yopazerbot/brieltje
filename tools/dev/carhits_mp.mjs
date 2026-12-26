// A car is no hiding place in free play (server/carHits.mjs), two players on a throwaway game server, through a dev
// server whose proxy points at it (API_PORT=<server port> npx vite --port <n>), in Action. Alice sits at the wheel of
// the Model Y. Bob, on foot 10 m behind it, shoots at it with the rifle: each shot that meets the car is told the server
// (`vhit`), never a hit on Alice herself. First the helicopter on its pad with Alice at the stick: it smokes, burns and
// explodes, Alice killed, the kill Bob's (`wreck`). Then Alice drives the Tesla along the street, Bob hits it, and she
// jumps out at speed: a small tumble's damage from the server and the car rolls on without her. Then, back in, the
// Tesla shot until it explodes with her inside. Last, Alice climbs 30 m in the helicopter and jumps out: it comes
// down by itself and explodes where it lands, nobody's kill (server/heliCrash.mjs). Pictures of both pages with --out.
//   node tools/dev/carhits_mp.mjs --url http://localhost:5461/ --ports 9725,9726 [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { landed, launch, localOnly, options, ownEyes } from './cdp.mjs';

const o = options({ url: 'http://localhost:5461/', ports: '9725,9726', out: '' });
localOnly(o.url, '--url'); // two players join and fight: a throwaway server on this computer only
const [pa, pb] = o.ports.split(',').map(Number);
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};

/** A page that joins the game together under `name`, in Action (a gun in hand), its messages both ways kept. */
async function player(port, name) {
  const b = await launch({ port, width: 1000, height: 560 });
  console.log(name, 'browser PID:', b.pid);
  await ownEyes(b);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.playMode','action');
    window.__sent = []; window.__got = [];
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      try { const m = JSON.parse(data); if (m.t !== 'state') window.__sent.push(m); } catch {}
      if (!this.__kept) { this.__kept = true; this.addEventListener('message', (e) => { try { const m = JSON.parse(e.data); if (['vdmg', 'kill', 'blast', 'car', 'system', 'hurt'].includes(m.t)) window.__got.push(m); } catch {} }); }
      return send.call(this, data);
    };` });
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
  await b.waitFor('!!window.briel', 60000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.waitFor('briel.cars.slice(0,2).every(c=>c.wheels.length===4)');
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  return b;
}

const tag = Math.random().toString(36).slice(2, 6); // names stay with whoever joined with them for the day
const A = `Alice${tag}`;
const B = `Bob${tag}`;
const alice = await player(pa, A);
const bob = await player(pb, B);
const shot = async (name) => {
  if (!o.out) return;
  await alice.screenshot(join(o.out, `${name}_alice.png`));
  await bob.screenshot(join(o.out, `${name}_bob.png`));
};

const lower = (n) => String(n ?? '').toLowerCase(); // the server's names are lower case
const getIn = async () => {
  // Beaten, she starts again on either side of the house, and the server lets nobody through it: to the street by its own trips,
  // to the next portal and back (one to where you are already is none).
  const street = async () => Math.abs((await bob.evaluate('[...briel.avatars.avatars.values()][0]?.latest?.z ?? 0')) - 22) < 9.5;
  for (let i = 0; i < 20 && !(await street()); i++) {
    await alice.evaluate(`briel.travel('${i % 2 ? 'house' : 'bungalow'}')`, false);
    await alice.sleep(3000);
  }
  for (let i = 0; i < 30 && !(await alice.evaluate('briel.askState().driving')); i++) {
    await alice.evaluate(`(() => { const c = briel.cars.find((c) => c.id === 'tesla'); const at = c.exitSpot(false); briel.player.place(at.x, at.z, c.y, 0, 0); setTimeout(() => briel.getIn(), 200); })()`, false);
    await alice.sleep(1500);
  }
  return alice.evaluate('briel.askState().driving');
};
/** Bob `back` m from (x, z) on the far side from where he looks, the rifle in hand. */
const stand = (target, back) => bob.evaluate(`(() => {
  const t = ${target};
  const x = t.x + ${back}, z = t.z + 2;
  briel.player.place(x, z, briel.world.groundAt(x, z, t.y + 2, 0.3).y, Math.atan2(-(t.x - x), -(t.z - z)), -0.05);
  briel.weapon.setEnabled(true);
  briel.weapon.select('rifle');
})()`, false);
/** Until Alice's page (the server's ticks) has Bob where his page has him: a long step is walked at running speed. */
const settle = async (tries = 80) => {
  for (let i = 0; i < tries; i++) {
    const me = JSON.parse(JSON.stringify(await bob.evaluate('({ x: briel.player.x, z: briel.player.z })')));
    const seen = JSON.parse(JSON.stringify(await alice.evaluate(`(() => { const k = [...briel.avatars.avatars.keys()].find((k) => k.toLowerCase() === '${B}'.toLowerCase()); const a = k && briel.avatars.avatars.get(k); return a?.latest ? { x: a.latest.x, z: a.latest.z } : null; })()`)));
    if (seen && Math.hypot(seen.x - me.x, seen.z - me.z) < 1) return true;
    await bob.sleep(500);
  }
  return false;
};
/** One rifle shot of Bob's at the point `target` (a JS expression on his page), reloading when empty. */
const fireAt = async (target) => {
  if ((await bob.evaluate('briel.weapon.ammo.rifle')) <= 0) {
    await bob.evaluate('briel.weapon.reload()', false);
    await bob.sleep(2600);
  }
  await bob.evaluate(`(() => {
    const t = ${target}, p = briel.player, eye = { x: p.x, y: p.feet + 1.6, z: p.z };
    const dx = t.x - eye.x, dy = t.y - eye.y, dz = t.z - eye.z;
    briel.teleport(p.x, p.z, p.feet, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    briel.fire();
  })()`, false);
  await bob.sleep(160);
};
const CAR = "(() => { const c = briel.cars.find((c) => c.id === 'tesla'); return { x: c.x, y: c.y + 0.8, z: c.z }; })()";
const HELI = "(() => { const s = briel.helis.machines[0].s; return { x: s.x, y: s.y + 1.4, z: s.z }; })()";
const reset = () => Promise.all([bob.evaluate('window.__sent.length = 0; window.__got.length = 0', false), alice.evaluate('window.__got.length = 0', false)]);
const got = async () => JSON.parse(JSON.stringify(await alice.evaluate('window.__got')));
const sentTypes = () => bob.evaluate("window.__sent.map((m) => m.t + ':' + (m.kind ?? ''))");
const back = async () => { // Alice alive again after a death, and out of her start's protection
  for (let i = 0; i < 40 && !(await alice.evaluate('briel.askState().alive')); i++) await alice.sleep(500);
  await alice.sleep(3500);
};
/**
 * Bob by the house, the street before him (tools/dev/drive_mp.mjs), the rifle in hand. The wreck made him wanted (server/police.mjs):
 * an officer takes him in, and he comes back under a parachute. So first until his stars are gone and he stands: moved out of
 * the air his parachute is gone, and he falls to his death.
 */
const byHouse = async () => {
  await bob.waitFor("document.getElementById('wanted')?.hidden !== false && !briel.police.cuffed && briel.askState().alive", 120_000).catch(() => {});
  await bob.sleep(500);
  await landed(bob);
  const to = (x, z) => bob.evaluate(`briel.player.place(${x}, ${z}, briel.world.groundAt(${x}, ${z}, 2, 0.3).y, Math.PI * 0.85, -0.05)`, false);
  await to(10, 10);
  if (!(await settle(16))) {
    // He came down behind the house, and the server walks nobody through its walls: back out of it and round its east side.
    for (const [x, z] of [[6.5, -6], [15, -10], [10, 10]]) { await to(x, z); await settle(30); }
  }
  await bob.evaluate('briel.weapon.setEnabled(true); briel.weapon.select("rifle")', false);
};

try {
  await landed(alice, bob);
  await alice.sleep(3000); // the start's spawn protection runs out

  // 1. The helicopter on its pad, Alice at the stick: Bob's shots hit the machine, never her; it smokes, burns and
  //    explodes, Alice killed, the kill Bob's.
  const heliId = await alice.evaluate('briel.helis.machines[0].spec.id');
  for (let i = 0; i < 8 && !(await alice.evaluate('briel.helis.aboard')); i++) {
    await alice.evaluate(`(() => { const m = briel.helis.machines[0], at = m.exitSpot() ?? { x: m.s.x + 2, y: m.s.y, z: m.s.z }; briel.teleport(at.x, at.z, at.y + 0.3, 0, 0); setTimeout(() => briel.helis.ask(m), 400); })()`, false);
    await alice.sleep(2000);
  }
  ok('Alice at the stick of the helicopter on its pad', await alice.evaluate('briel.helis.aboard'), heliId);
  await stand(HELI, 14);
  await settle();
  await reset();
  let n = 0;
  for (; n < 80 && (await alice.evaluate('briel.askState().alive')); n++) await fireAt(HELI);
  await bob.sleep(1500);
  await shot('1_heli');
  {
    const g = await got();
    const sent = await sentTypes();
    const st = [...new Set(g.filter((m) => m.t === 'vdmg' && m.k === 'heli').map((m) => m.st))];
    console.log(`  helicopter: ${n} shots; stages ${JSON.stringify(st)}`);
    ok('helicopter: the shots are hits on the machine, never on Alice', sent.includes('vhit:heli') && !sent.some((t) => t.startsWith('hit:')));
    ok('helicopter: it smokes, burns and explodes', st.includes(1) && st.includes(2) && st.includes(3), JSON.stringify(st));
    const kill = g.find((m) => m.t === 'kill' && lower(m.victim) === lower(A));
    ok('helicopter: Alice killed, the kill Bob\'s', lower(kill?.killer) === lower(B) && kill?.w === 'wreck', JSON.stringify(kill));
  }
  await back();
  await byHouse();

  // 2. Alice drives the Tesla along the street in front of the house; Bob's shots hit it; she jumps out at speed:
  //    a tumble that hurts a little, and the car rolls on without her.
  ok('Alice at the wheel of the Model Y', await getIn());
  await alice.evaluate(`(() => {
    const car = briel.currentCar(), drive = car.drive;
    window.__drive = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    car.drive = function (dt, input, others) { return drive.call(this, dt, window.__drive ? { ...input, ...window.__drive } : input, others); };
    car.place(28, briel.world.groundAt(28, 17.7, 5, 0.3).y, 17.7, Math.PI / 2);
  })()`, false);
  await alice.sleep(2500);
  await byHouse();
  await reset();
  for (let i = 0; i < 4; i++) await fireAt(CAR);
  let hit = false;
  for (let i = 0; i < 20 && !hit; i++) { // a busy PC draws, and hears, a few times a second
    await bob.sleep(250);
    hit = (await got()).some((m) => m.t === 'vdmg' && m.k === 'car' && m.hp < 100);
  }
  ok('the Tesla under fire', hit, JSON.stringify(await sentTypes()));
  // By its speed, well over the 6 m/s from which the server lets a tumble hurt (its own speed is the last 300 ms': less than the page's): a slow page gives it less time. A car of the village's traffic may stand in the way: back, and again once it has gone.
  for (let go = 0; go < 4; go++) {
    await alice.evaluate("window.__drive = { throttle: 1, brake: 0, steer: 0, handbrake: false }", false);
    if (await alice.waitFor('briel.currentCar().speed > 10', 8000).then(() => true, () => false)) break;
    console.log('  something stood in the way: again');
    await alice.evaluate("window.__drive = { throttle: 0, brake: 0, steer: 0, handbrake: true }; briel.currentCar().place(28, briel.world.groundAt(28, 17.7, 5, 0.3).y, 17.7, Math.PI / 2)", false);
    await alice.sleep(6000);
  }
  const hp0 = await alice.evaluate('briel.combat.hp ?? null');
  const atOut = JSON.parse(JSON.stringify(await bob.evaluate(CAR)));
  await alice.evaluate('window.__drive = null; briel.getOut()', false);
  await alice.sleep(2500);
  await shot('2_bailed');
  const atLater = JSON.parse(JSON.stringify(await bob.evaluate(CAR)));
  const rolled = Math.hypot(atLater.x - atOut.x, atLater.z - atOut.z);
  const g2 = await got();
  const tumble = g2.find((m) => m.t === 'hurt' && m.by === '');
  console.log(`  bail-out: hp before ${hp0}, tumble ${JSON.stringify(tumble)}, the car rolled ${rolled.toFixed(1)} m on Bob's page`);
  ok('getting out at speed under fire: granted', !(await alice.evaluate('briel.askState().driving')));
  ok('a tumble that hurts a little, told by the server', !!tumble && tumble.hp >= 75 && tumble.hp < 100, JSON.stringify(tumble));
  ok('the car rolls on without her (Bob\'s page)', rolled > 3, `${rolled.toFixed(1)} m`);
  ok('nobody at its wheel', (await bob.evaluate("briel.cars.find((c) => c.id === 'tesla').driver")) === null);

  // 3. Back in once the fight's ten seconds are over; Bob shoots the Tesla until it explodes with her inside.
  await alice.sleep(10_500);
  ok('Alice back at the wheel', await getIn());
  await alice.sleep(1500);
  await settle();
  await reset();
  let shots = 0;
  for (; shots < 120 && (await alice.evaluate('briel.askState().alive')); shots++) await fireAt(CAR);
  await bob.sleep(1500);
  await shot('3_exploded');
  const sent = await sentTypes();
  const g3 = await got();
  const stages = [...new Set(g3.filter((m) => m.t === 'vdmg' && m.id === 'tesla').map((m) => m.st))];
  console.log(`  car: ${shots} shots; Bob sent ${sent.filter((t) => t === 'vhit:car').length} vhit, ${sent.filter((t) => t.startsWith('hit:')).length} hit; stages ${JSON.stringify(stages)}`);
  ok('Bob\'s shots meet the car and are told as car hits, never as hits on Alice', sent.includes('vhit:car') && !sent.some((t) => t.startsWith('hit:')));
  ok('the car burns and explodes', stages.includes(2) && stages.includes(3), JSON.stringify(stages));
  const kill = g3.find((m) => m.t === 'kill' && lower(m.victim) === lower(A));
  ok('Alice is killed, the kill Bob\'s, by the wreck', lower(kill?.killer) === lower(B) && kill?.w === 'wreck', JSON.stringify(kill));
  ok('the explosion is shown (a wreck blast)', g3.some((m) => m.t === 'blast' && m.w === 'wreck'));
  ok('Alice is out of the seat', !(await alice.evaluate('briel.askState().driving')));
  const car = JSON.parse(JSON.stringify(await bob.evaluate("(() => { const c = briel.cars.find((c) => c.id === 'tesla'); return { driver: c.driver, passenger: c.passenger }; })()")));
  ok('Bob\'s page: nobody in the car', car.driver === null && car.passenger === null, JSON.stringify(car));
  // 4. The helicopter left without a pilot high up (server/heliCrash.mjs): Alice climbs, jumps out under her parachute;
  //    the machine comes down by itself and explodes where it lands, nobody's kill (Yoshi, 12 Dec 2026).
  await back();
  for (let i = 0; i < 40 && !(await alice.evaluate('briel.helis.aboard')); i++) { // the first one's wreck back on its pad first
    await alice.evaluate(`(() => { const m = briel.helis.machines[0], at = m.exitSpot() ?? { x: m.s.x + 2, y: m.s.y, z: m.s.z }; briel.teleport(at.x, at.z, at.y + 0.3, 0, 0); setTimeout(() => briel.helis.ask(m), 400); })()`, false);
    await alice.sleep(2000);
  }
  ok('Alice at the stick again', await alice.evaluate('briel.helis.aboard'));
  await alice.evaluate(`(() => { const m = briel.helis.machines[0], fly = m.fly; m.fly = function (dt, input, others) { return fly.call(this, dt, window.__up ? { lift: 1 } : input, others); }; window.__up = true; })()`, false);
  let h = 0;
  for (let i = 0; i < 60 && h < 30; i++) {
    await alice.sleep(500);
    h = await alice.evaluate('briel.helis.machines[0].s.h');
  }
  await alice.evaluate('window.__up = false', false);
  ok('Alice 30 m up', h >= 30, `${h.toFixed(1)} m`);
  await reset();
  await alice.evaluate('briel.helis.leave({ x: 0, y: 0, z: 0 })', false);
  await alice.sleep(1500);
  ok('Alice jumped out', !(await alice.evaluate('briel.helis.aboard')));
  let crashed = null;
  for (let i = 0; i < 30 && !crashed; i++) {
    await bob.sleep(500);
    crashed = (await got()).find((m) => m.t === 'blast' && m.w === 'wreck');
  }
  await bob.sleep(1500); // its last pose reaches Bob's page a moment after the blast
  await shot('4_crash');
  {
    const g = await got();
    const st = [...new Set(g.filter((m) => m.t === 'vdmg' && m.k === 'heli').map((m) => m.st))];
    ok('the machine comes down by itself (a wreck)', st.includes(3), JSON.stringify(st));
    ok('it explodes where it lands, nobody\'s blast', !!crashed && crashed.by === '', JSON.stringify(crashed));
    const floor = await bob.evaluate('(() => { const s = briel.helis.machines[0].s; return s.h; })()');
    ok('it lies on the ground (Bob\'s page)', floor < 1.5, `${Number(floor).toFixed(2)} m over the ground`);
    ok('Alice was not killed by it (she floated away)', !g.some((m) => m.t === 'kill' && lower(m.victim) === lower(A)));
    ok('no player credited', !g.some((m) => m.t === 'kill' && lower(m.killer) === lower(B)));
  }

  for (const [who, b] of [['Alice', alice], ['Bob', bob]]) ok(`${who}: no errors on the page`, !b.logs.some((l) => /^(error|exception)/.test(l)), JSON.stringify(b.logs.filter((l) => /^(error|exception)/.test(l)).slice(-3)));
} finally {
  alice.close();
  bob.close();
}
process.exitCode = failed ? 1 : 0;
