// The village police together (server/police.mjs, shared/police.mjs, src/world/police.ts), two players on a throwaway
// game server, through a dev server whose proxy points at it (API_PORT=<server port> npx vite --port <n>), in Action.
// On the church square Alice knocks over villagers until she is wanted: her stars show (Bob's page shows none); her
// connection drops and they go, and come back with her. An
// officer comes; both pages draw it. Alice holsters: the officer walks up and takes her in (the cuffs, a line in both
// feeds), and she is back at a start place with no stars. Then wanted again, she shoots at the officer: it shoots back
// (its shots heard on Bob's page, Alice's health down). Pictures of both pages with --out.
//   node tools/dev/police_mp.mjs --url http://localhost:5461/ --ports 9725,9726 [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5461/', ports: '9725,9726', out: '', debug: false });
localOnly(o.url, '--url'); // two players join: a throwaway server on this computer only
const [pa, pb] = o.ports.split(',').map(Number);
if (o.out) mkdirSync(o.out, { recursive: true });
let failed = 0;
const ok = (name, pass, extra = '') => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
  if (!pass) failed++;
};

/** A page that joins together under `name`, in Action, keeping the police's messages it gets. */
async function player(port, name) {
  const b = await launch({ port, width: 1000, height: 560 });
  console.log(name, 'browser PID:', b.pid);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','low');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.playMode','action');
    window.__got = [];
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      if (!this.__kept) { this.__kept = true; window.__ws = this; this.addEventListener('message', (e) => { try { const m = JSON.parse(e.data); if (['wanted', 'arrest', 'kill', 'hurt', 'join', 'leave', 'officer', 'respawn'].includes(m.t) || (m.t === 'shot' && /^Officer /.test(m.name))) window.__got.push(m); } catch {} }); }
      return send.call(this, data);
    };` });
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
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false).catch(() => {});
  await b.evaluate('briel.weapon.setEnabled(true)', false);
  return b;
}

/** The nearest villager that may be hit now, 4 to 40 m off: its number, or ''. */
const NEAREST = `(() => {
  const p = briel.player;
  const all = briel.villagers.states().filter((v) => v.canHit && v.fade > 0.9 && v.mode !== 'sit');
  all.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  const v = all.find((s) => { const d = Math.hypot(s.x - p.x, s.z - p.z); return d > 4 && d < 40; });
  return v ? String(v.id) : '';
})()`;

/** Turn `b`'s view to the point `at` (an expression for { x, y, z }) and fire once. */
const aimFire = (b, at) => b.evaluate(`(() => {
  const t = ${at};
  if (!t) return false;
  const cam = briel.three.composer.passes.map((q) => q.camera).find(Boolean);
  const p = briel.player;
  const dirOf = (yaw, pitch) => { briel.teleport(p.x, p.z, p.feet, yaw, pitch); cam.updateMatrixWorld(true); const e = cam.matrixWorld.elements; return [-e[8], -e[9], -e[10]]; };
  const eye = [cam.matrixWorld.elements[12], cam.matrixWorld.elements[13], cam.matrixWorld.elements[14]];
  const to = [t.x - eye[0], t.y - eye[1], t.z - eye[2]];
  const L = Math.hypot(...to);
  const want = to.map((c) => c / L);
  let best = null;
  for (const yaw of [Math.atan2(-want[0], -want[2]), Math.atan2(want[0], want[2])]) {
    for (const pitch of [Math.asin(want[1]), -Math.asin(want[1])]) {
      const d = dirOf(yaw, pitch);
      const dot = d[0] * want[0] + d[1] * want[1] + d[2] * want[2];
      if (!best || dot > best.dot) best = { yaw, pitch, dot };
    }
  }
  dirOf(best.yaw, best.pitch);
  briel.fire();
  return true;
})()`);

const VILLAGER = (id) => `(() => { const v = briel.villagers.states().find((s) => s.id === ${id}); return v && v.canHit ? { x: v.x, y: v.y + 1.1, z: v.z } : null; })()`;
const OFFICER = `(() => { for (const [k, a] of briel.avatars.avatars) if (/^Officer /.test(k) && a.root.visible && a.latest?.alive) return { x: a.root.position.x, y: a.root.position.y + 1.2, z: a.root.position.z }; return null; })()`;
const officerSeen = (b) => b.evaluate(`[...briel.avatars.avatars.keys()].some((k) => /^Officer /.test(k))`);
const got = async (b) => JSON.parse(JSON.stringify(await b.evaluate('window.__got')));
const lower = (n) => String(n ?? '').toLowerCase();

/** To the church square, Alice's gun in hand, and villagers knocked over until she is wanted. */
async function makeWanted(alice, me) {
  // Together the server moves you (a teleport is only this page's): by the portal's travel, as /location does.
  if (await alice.evaluate('Math.hypot(briel.player.x - 536, briel.player.z + 771) > 60')) {
    await alice.evaluate("briel.travel('church')", false);
    await alice.sleep(8000);
  }
  await alice.evaluate('briel.weapon.setEnabled(true); briel.weapon.select("pistol")', false);
  await alice.sleep(2000);
  for (let n = 0; n < 40; n++) {
    const lv = (await got(alice)).filter((m) => m.t === 'wanted').at(-1)?.lv ?? 0;
    if (lv >= 1) return lv;
    const id = await alice.evaluate(NEAREST, false);
    if (o.debug) console.log('try', n, 'villager', id, 'armed', await alice.evaluate('briel.weapon.enabled'), 'got', JSON.stringify((await got(alice)).map((m) => m.t)), await alice.evaluate('briel.villagers.states().filter((v) => v.mode === "down").length'));
    if (!id) {
      await alice.sleep(1000);
      continue;
    }
    for (let k = 0; k < 6 && (await alice.evaluate(VILLAGER(id))); k++) {
      if ((await alice.evaluate('briel.weapon.ammo.pistol')) <= 0) {
        await alice.evaluate('briel.weapon.reload()', false);
        await alice.sleep(1600);
      }
      await aimFire(alice, VILLAGER(id));
      await alice.sleep(350);
    }
  }
  return 0;
}

const tag = Math.random().toString(36).slice(2, 6);
const A = `Alice${tag}`;
const B = `Bob${tag}`;
const pages = [];
try {
  const alice = await player(pa, A);
  pages.push(alice);
  const bob = await player(pb, B);
  pages.push(bob);
  const shot = async (name) => {
    if (!o.out) return;
    await alice.screenshot(join(o.out, `${name}_alice.png`));
    await bob.screenshot(join(o.out, `${name}_bob.png`));
  };
  await bob.evaluate("briel.travel('church')", false); // Bob near the square, in Explore: never wanted
  await bob.sleep(6000);
  await bob.evaluate('briel.weapon.setEnabled(false)', false);
  // 1. Wanted.
  const lv = await makeWanted(alice);
  ok('Alice is wanted after knocking villagers over', lv >= 1, `level ${lv}`);
  ok('her stars show', await alice.evaluate("!document.getElementById('wanted').hidden && document.querySelectorAll('#wanted span.on').length >= 1"));
  ok("Bob's page shows no stars", await bob.evaluate("document.getElementById('wanted').hidden"));
  ok('Bob was told nothing of it', !(await got(bob)).some((m) => m.t === 'wanted' && m.lv > 0));
  // 1b. The connection drops: the stars go with it (nobody is after her while she is away); back, they show again.
  // (The page connects again within half a second: watched every frame from the close.)
  const gone = await alice.evaluate(`new Promise((done) => {
    window.__ws.close();
    const t0 = performance.now();
    const look = () => document.getElementById('wanted').hidden ? done(true) : performance.now() - t0 > 1500 ? done(false) : requestAnimationFrame(look);
    look();
  })`);
  ok('the stars go when the connection drops', gone);
  let back = false;
  for (let t = 0; t < 20 && !back; t++) {
    await alice.sleep(1000);
    back = await alice.evaluate("!document.getElementById('wanted').hidden");
  }
  ok('and show again once she is back (her session kept its heat)', back);
  // 2. An officer comes; both pages draw it.
  let came = false;
  for (let t = 0; t < 30 && !came; t++) {
    came = (await officerSeen(alice)) && (await officerSeen(bob));
    if (!came) await alice.sleep(1000);
  }
  ok('an officer came, drawn on both pages', came);
  ok('a siren for Alice', (await got(alice)).some((m) => m.t === 'wanted' && m.siren === 1));
  // The patrol officer's model (net/officer.ts), loaded once an officer is drawn: on Bob's page too, who was never wanted.
  const modelled = (b) => b.evaluate(`[...briel.avatars.avatars].some(([k, a]) => /^Officer /.test(k) && !!a.body.root.getObjectByName('police_body'))`);
  let both = false;
  for (let t = 0; t < 15 && !both; t++) {
    both = (await modelled(alice)) && (await modelled(bob));
    if (!both) await alice.sleep(1000);
  }
  ok("the officer is the patrol officer's model on both pages", both);
  ok('the officer is no one online and has no line in the chat', !(await bob.evaluate("[...document.querySelectorAll('#chat-log *')].some((e) => /Officer/.test(e.textContent))")));
  await alice.sleep(6000);
  await shot('1_officer');
  // 3. Alice holsters: taken in.
  await alice.evaluate('briel.weapon.setEnabled(false)', false);
  let arrest = null;
  for (let t = 0; t < 60 && !arrest; t++) {
    arrest = (await got(bob)).find((m) => m.t === 'arrest' && lower(m.name) === lower(A));
    if (!arrest) await alice.sleep(1000);
  }
  ok('the officer took Alice in (Bob saw the cuffs)', !!arrest, JSON.stringify(arrest));
  await alice.sleep(400);
  ok("Alice's page holds her in the cuffs", await alice.evaluate('briel.police.cuffed'));
  await shot('2_cuffs');
  await alice.sleep(3500);
  const after = await got(alice);
  ok('back at a start place, no stars', after.filter((m) => m.t === 'wanted').at(-1)?.lv === 0 && (await alice.evaluate("document.getElementById('wanted').hidden")));
  ok('no death counted', !after.some((m) => m.t === 'kill' && lower(m.victim) === lower(A)));
  // 4. Wanted again; she shoots at the officer; it shoots back.
  await alice.evaluate('window.__got = []', false);
  await bob.evaluate('window.__got = []', false);
  const lv2 = await makeWanted(alice);
  ok('wanted again', lv2 >= 1);
  let seenOfficer = null;
  for (let t = 0; t < 40 && !seenOfficer; t++) {
    seenOfficer = await alice.evaluate(OFFICER);
    if (!seenOfficer) await alice.sleep(1000);
  }
  ok('an officer in sight', !!seenOfficer);
  let hurt = null;
  for (let t = 0; t < 80 && !hurt; t++) {
    if ((await alice.evaluate('briel.weapon.ammo.pistol')) <= 0) {
      await alice.evaluate('briel.weapon.reload()', false);
      await alice.sleep(1600);
    }
    await aimFire(alice, OFFICER);
    await alice.sleep(500);
    hurt = (await got(alice)).find((m) => m.t === 'hurt' && /^Officer /.test(m.by)) ?? (await got(alice)).find((m) => m.t === 'kill' && /^Officer /.test(m.killer) && lower(m.victim) === lower(A));
  }
  ok('the officer shot back and hit Alice', !!hurt, JSON.stringify(hurt));
  ok("Bob's page heard the officer's shots", (await got(bob)).some((m) => m.t === 'shot'));
  await shot('3_shootout');
  for (const [n, b] of [['alice', alice], ['bob', bob]]) {
    const errors = b.logs.filter((l) => /^(error|exception)/.test(l) && !/WebSocket|favicon|net::/.test(l));
    ok(`no errors on ${n}'s page`, errors.length === 0, errors.slice(0, 3).join(' | '));
  }
} finally {
  for (const b of pages) await b.close();
}
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
