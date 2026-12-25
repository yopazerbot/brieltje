// Two players in the snow (web/src/world/snowPrints.ts), on a throwaway game server that serves a test build: one walks a
// way over the church square and turns off it, and the other's page has to have a print under every step they took, left and
// right by turns, along the way they went (a villager may have pushed them aside), its toes forward. Then a car's: one drives off, and on the other's page its tracks
// follow it. Every page lays its own prints from what it draws, so this looks at the page of whoever stands and watches.
//   node tools/dev/snow_mp.mjs --url http://localhost:8742/ --ports 9926,9927 [--quality high] [--out <folder>]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:8742/', ports: '9926,9927', out: '', quality: 'high' });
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

async function player(port, name) {
  const b = await launch({ port, width: 1280, height: 720 });
  console.log(name, 'browser PID:', b.pid);
  const keep = { graphics: o.quality, lang: 'en', look: name === 'alice' ? 'b0s3o1c0h0' : 'b1s1o1c2h0', spawn: 'church', playMode: 'explore', steps: 'done', auto: '0', thirdPerson: 'false', feedback: 'later' };
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries(${JSON.stringify(keep)})) localStorage.setItem('briel.' + k, v);` });
  await b.send('Page.navigate', { url: o.url });
  await b.waitFor("!!document.querySelector('#choose-kbm')");
  await b.sleep(6000);
  await b.evaluate(`(() => {
    const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-mp=multi]').click();
    const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
    document.querySelector('#choose-kbm').click();
  })()`, false);
  await b.waitFor('!!window.briel', 90000);
  await b.waitFor('briel.net().rtt !== undefined', 90000);
  await b.evaluate("document.getElementById('cc-close')?.click(); briel.three.holdQuality?.(true)", false);
  // Snow lying deep on this page, whatever the server's weather is.
  await b.evaluate("(() => { const w = briel.three.weather; w.setSolo('snow'); w.setSolo = () => {}; Object.defineProperty(w, 'lying', { get: () => 0.95, set() {} }); })()", false);
  await b.waitFor('briel.snowPrints.on', 60000);
  return b;
}
/** Straight to (x, z) at 3 m/s (the server lets no one go faster on foot for long), then turned to `yaw`: where they went, [x, z, yaw] every 10 cm. */
const walk = (b, x, z, yaw, pitch = -0.1) => b.evaluate(`(async () => {
  const p = briel.player, went = [[p.x, p.z, p.yaw]];
  let last = performance.now();
  for (const t0 = last; performance.now() - t0 < 40000; ) { // (a wall in the way: no use trying on)
    const dx = ${x} - p.x, dz = ${z} - p.z, d = Math.hypot(dx, dz);
    if (d < 0.02) break;
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now(), s = Math.min(d, 3 * Math.min(0.05, (now - last) / 1000)), before = went.at(-1);
    if (Math.hypot(p.x - before[0], p.z - before[1]) > 0.1) went.push([p.x, p.z, p.yaw]);
    last = now;
    p.x += (dx / d) * s, p.z += (dz / d) * s, p.yaw = Math.atan2(-dx, -dz);
    const g = briel.world.groundAt(p.x, p.z, p.feet + 0.3, 0.4);
    p.feet = g.y, p.ground = g;
  }
  p.yaw = ${yaw}, p.pitch = ${pitch};
  return went;
})()`, true);
/** The prints of players (or wheels) this page has laid since it was at `from`: x, y, z, which way they point, left */
const prints = (b, pool, from = 0) => b.evaluate(`(() => {
  const s = briel.snowPrints, out = [];
  if (!s.mesh) return out;
  for (let i = s.start.${pool} + ${from}; i < s.start.${pool} + s.next.${pool}; i++) {
    const [a, l] = [s.at.array, s.look.array];
    if (l[4 * i]) out.push([a[4 * i], a[4 * i + 1], a[4 * i + 2], a[4 * i + 3], l[4 * i] < 0]);
  }
  return out;
})()`);
const count = (b, pool) => b.evaluate(`briel.snowPrints.mesh ? briel.snowPrints.next.${pool} : 0`);

const [a, b] = await Promise.all([player(pa, 'alice'), player(pb, 'bob')]);
try {
  await a.sleep(9000); // down from the parachute
  // To the square by the game's own trip, so the server knows they stand there; it takes as long as the village needs to come in.
  for (const p of [a, b]) {
    await p.evaluate("briel.travel('church')", false);
    await p.waitFor('Math.hypot(briel.player.x - 536, briel.player.z + 765) < 45', 90000);
  }
  await a.sleep(4000);
  const yawTo = (x, z, tx, tz) => Math.atan2(x - tx, z - tz);
  // Over the open square, some 13 m, then off to the side.
  const way = [[541, -757], [552, -749.5], [556, -753.5]];
  await Promise.all([walk(a, ...way[0], 0), walk(b, 549, -757, yawTo(549, -757, 547, -752), -0.45)]);
  await a.sleep(1500);
  const [a0, b0] = [await count(a, 'players'), await count(b, 'players')];
  const legs = [await walk(a, ...way[1], 0), await walk(a, ...way[2], 0)];
  await a.sleep(1200);
  await shot(b, 'bob_sees');
  const [own, seen] = [await prints(a, 'players', a0), await prints(b, 'players', b0)];
  const long = Math.hypot(way[1][0] - way[0][0], way[1][1] - way[0][1]) + Math.hypot(way[2][0] - way[1][0], way[2][1] - way[1][1]);
  ok('the one who watches has the prints of the one who walked', seen.length > long / 1.6 && seen.length < long / 0.45, `${seen.length} over ${long.toFixed(1)} m; the walker's own page ${own.length}`);
  /** How far from where they went, to which side, how far off their look the toes point (rad), and how far along that leg (m) */
  const beside = ([x, , z, yaw]) => {
    let best = null;
    legs.forEach((went, k) => {
      let along = 0;
      for (let i = 0; i < went.length - 1; i++) {
        const [[ax, az], [bx, bz, look]] = [went[i], went[i + 1]];
        const [ux, uz] = [bx - ax, bz - az];
        const l = Math.hypot(ux, uz) || 1e-6;
        const t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / (l * l)));
        const d = Math.hypot(x - ax - t * ux, z - az - t * uz);
        const side = ((x - ax) * uz - (z - az) * ux) / l; // + to the left, walking along it
        if (!best || d < best.d) best = { d, side, off: Math.abs(Math.atan2(Math.sin(yaw - look), Math.cos(yaw - look))), k, t: along + t * l };
        along += l;
      }
    });
    return best;
  };
  const steps = seen.map((p) => ({ ...beside(p), left: p[4] }));
  console.log('     steps', steps.map((p) => `${p.k ? 'b' : 'a'}${p.t.toFixed(1)}${p.left ? 'L' : 'R'} ${(p.side * 100).toFixed(0)} cm ${((p.off * 180) / Math.PI).toFixed(0)} deg`).join(', '));
  const far = Math.max(...steps.map((p) => p.d));
  ok('along their way', far < 0.45, `at most ${far.toFixed(2)} m beside it`);
  // Along the straight leg, not where they set off or turn the corner. One or two steps may be odd: a villager in the way.
  const straight = steps.filter((p) => p.k === 0 && p.t > 1.2 && p.t < 11.5);
  const share = (what) => straight.filter(what).length / Math.max(1, straight.length);
  const said = (v) => `${Math.round(v * straight.length)} of ${straight.length}`;
  const forward = share((p) => p.off < 0.35);
  ok('their toes forward', forward >= 0.8, said(forward));
  const turns = straight.slice(1).filter((p, i) => p.left !== straight[i].left).length;
  ok('left and right by turns', turns >= (straight.length - 1) * 0.8, `${turns} of ${straight.length - 1}`);
  const sided = share((p) => (p.left ? p.side > -0.03 : p.side < 0.03));
  ok('each on its own side', sided >= 0.75, said(sided));
  const heights = await b.evaluate(`${JSON.stringify(seen.map((p) => [p[0], p[2]]))}.map(([x, z]) => briel.world.groundAt(x, z, briel.player.feet + 1, 0).y)`);
  const off = Math.max(...seen.map((p, i) => Math.abs(p[1] - heights[i])));
  ok('on the snow', off < 0.06, `at most ${(off * 100).toFixed(1)} cm over it`);

  // A car's tracks: Alice backs the church's car off its place, Bob watches from beside it.
  const at = await a.evaluate("(() => { const c = briel.cars.find((c) => c.id === 'churchY'), e = c.exitSpot(); return { x: c.x, z: c.z, by: [e.x, e.z] }; })()");
  await Promise.all([walk(a, ...at.by, 0), walk(b, 543, -750, yawTo(543, -750, at.x, at.z), -0.25)]);
  await a.sleep(800);
  const w0 = await count(b, 'wheels');
  let inIt = false;
  for (let i = 0; i < 30 && !inIt; i++) {
    await a.evaluate('briel.getIn()', false);
    await a.sleep(400);
    inIt = await a.evaluate('!!briel.driving()');
  }
  ok('at the wheel', inIt);
  if (inIt) {
    await a.evaluate('briel.hold({ throttle: 0, brake: 0.6, steer: 0, handbrake: false })', false); // backwards, off its place
    await a.sleep(3500);
    await a.evaluate('briel.hold({ throttle: 0, brake: 0, steer: 0, handbrake: true })', false);
    await a.sleep(2000);
    const tracks = await prints(b, 'wheels', w0);
    const gone = await b.evaluate(`(() => { const c = briel.cars.find((c) => c.id === 'churchY'); return Math.hypot(c.x - ${at.x}, c.z - ${at.z}); })()`);
    ok("and a car's tracks under two wheels at least", gone > 1 && tracks.length >= 2 * Math.floor(gone / 1.3), `${tracks.length} pieces, the car ${gone.toFixed(1)} m on`);
    await shot(b, 'bob_sees_tracks');
  }
  const errors = [...a.logs, ...b.logs].filter((l) => /error|not compiled/i.test(l) && !/localStorage/.test(l));
  ok('no errors on either page', !errors.length, errors.slice(0, 3).join(' | ').slice(0, 300));
} finally {
  a.close();
  b.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
