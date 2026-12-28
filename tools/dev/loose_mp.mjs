// Two players together on a throwaway game server (web/server.mjs with a built dist, or a dev server whose proxy
// points at it), at High: Bob runs through the cones by the street before the main house. The cones must fall on Bob's page
// and on Alice's, who only watches (world/looseMovers.ts: other players push the loose things too), and Alice's own
// cones stand again once nobody looks at them for a while.
//   node tools/dev/loose_mp.mjs --url http://localhost:8787/ --ports 9924,9925 [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:8787/', ports: '9924,9925', out: '' });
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

/** A page that joins the game together under `name`, with the small loose things in it. */
async function player(port, name) {
  const b = await launch({ port, width: 960, height: 540 });
  console.log(name, 'browser PID:', b.pid);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.graphics','high');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.look','b0s3o0c4');localStorage.setItem('briel.steps','done');localStorage.setItem('briel.spawn','house')" });
  await b.send('Page.navigate', { url: o.url });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(4000);
  await b.evaluate(`(() => {
    const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-mp=multi]').click();
    const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
    document.querySelector('#choose-kbm').click();
  })()`, false);
  await b.waitFor('!!window.briel', 90000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 90000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  await b.waitFor("!!briel.props.state()['thing-cone']", 120000);
  await b.evaluate('briel.three.holdQuality(true)', false);
  return b;
}
/** The three cones by the street, as this page has them now. */
const cones = (b) => b.evaluate("briel.props.spots('thing-cone').filter((s) => Math.hypot(s.x + 7.9, s.z - 16) < 4).map((s) => ({ away: s.away, off: +Math.hypot(s.now[0] - s.x, s.now[1] - s.z).toFixed(2) }))");
const place = (b, x, z, yaw, pitch = -0.2) => b.evaluate(`briel.player.place(${x}, ${z}, briel.world.groundAt(${x}, ${z}, 3, 0.3).y, ${yaw}, ${pitch})`, false);

const tag = Math.random().toString(36).slice(2, 6);
const [alice, bob] = await Promise.all([player(pa, `Alice${tag}`), player(pb, `Bob${tag}`)]);
try {
  await place(alice, -11.2, 19.9, -0.8);
  await place(bob, -14, 15.98, -Math.PI / 2);
  await alice.sleep(9000); // both where they are for the server too, and Bob in sight of Alice
  const before = await cones(alice);
  ok('the three cones stand on both pages', before.length === 3 && [...before, ...(await cones(bob))].every((c) => !c.away), JSON.stringify(before));
  await shot(alice, '0_before');
  await bob.evaluate('briel.hold({ moveY: 1, sprint: true })', false);
  for (let i = 1; i < 6; i++) {
    await alice.sleep(250);
    await shot(alice, `${i}_run`);
  }
  await bob.evaluate('briel.hold(null)', false);
  await alice.sleep(2500);
  await shot(alice, '6_after');
  const [a, b] = [await cones(alice), await cones(bob)];
  ok('Bob knocks them over on his own page', b.filter((c) => c.away).length >= 2, JSON.stringify(b));
  ok('and on the page of Alice, who only watches', a.filter((c) => c.away).length >= 2, JSON.stringify(a));
  // Nobody looks: Alice turns away round the house.
  await place(alice, 12, -8, 0);
  await alice.sleep(36000);
  const back = await cones(alice);
  ok('they stand again when nobody looks', back.every((c) => !c.away), JSON.stringify(back));
} finally {
  alice.close();
  bob.close();
}
console.log(failed ? `${failed} failed` : 'all good');
process.exitCode = failed ? 1 : 0;
