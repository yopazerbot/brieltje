// Does the game stand still the first time something is seen? A shader is built as a thing is first drawn, and that picture
// waits for it: 0.1 to 5 s on a busy PC. So everything that can show in play has its shader ready behind the waiting screen
// (src/world/warmShaders.ts). This walks past what a new player meets and names each thing that was only built in play.
//
// Two kinds. LATE: a shader linked in the very draw that needed it. VERSION: the shader was there, but its vertex data are
// whole numbers read as fractions (a bone's number in a byte); the graphics process then makes one more version of the
// shader inside that first draw, some 100 ms in which nothing at all is drawn. Drawn once ahead (src/world/drawAhead.ts) or
// given as floats, it costs nothing in play.
//
//   node tools/dev/late_shaders.mjs [--url http://localhost:5200/] [--port 9447] [--preset high] [--parts home,ride,jumps,track,guns,hits,places,hearts,toys,lan,church,market,spirit,sky,zombies] [--wait 60000] [--places]
//   --wait: the build's START_WAIT (ms), when it was built with another one than src/main.ts has: a busy PC gets ready in time then
//   --places: also whether all that is drawn on this tour stands where three.js has it (places.mjs); slower
//
// Needs a page with window.briel (the dev server, or a build made with NODE_ENV=development), about 5 minutes for all of it.
// NO LINK: a shader the graphics chip won't have (too many pictures or attributes: 16 of each is all there is). A production
// build says nothing about it and draws the thing wrong or not at all.
// Exits 1 when anything was built or made in play or a shader doesn't link, 2 when the start's time ran out before all was ready (a very busy PC:
// src/main.ts START_WAIT): then play began without it, and the walk says nothing. "nearest": the program most like it that was there, and where their keys differ
// (three's own order; the last numbers but a few are sets of bits: normals, copies, shadow maps, both sides, ...).
import { readFileSync } from 'node:fs';
import { CHALETS, TABLES } from '../../web/shared/christmasMarket.mjs';
import { CHURCH_FLOOR, CHURCH_SWITCH, toMap } from '../../web/shared/churchParty.mjs';
import { atStall, BEFORE } from '../../web/shared/marketPeople.mjs';
import { BOARDS, DRUMS, KEYBOARDS, KICKERS, POOLS, SWITCHES, throwSpot } from '../../web/shared/toyPlaces.mjs';
import { makeCourse } from '../../web/shared/jumping.mjs';
import { onRun, PLATFORM, runWay } from '../../web/shared/bigRamp.mjs';
import { launch, options, startGame } from './cdp.mjs';
import { SAID, told, WATCH } from './places.mjs';
import { show } from './spirit_show.mjs';

const o = options({ url: 'http://localhost:5200/', port: '9447', preset: 'high', parts: 'home,ride,jumps,track,guns,hits,places,hearts,toys,lan,church,market,spirit,sky,zombies', wait: '', places: false });
const parts = o.parts.split(',');
const JUMPS = makeCourse(JSON.parse(readFileSync(new URL('../../web/shared/jumping.json', import.meta.url), 'utf8')));

/** In the page, as soon as the renderer is there: __late, what was drawn with a program linked in that very draw. */
const HOOK = `{ const wait = setInterval(() => {
  const three = window.briel?.three;
  if (!three?.renderer) return;
  clearInterval(wait);
  const late = (window.__late = []), r = three.renderer, gl = r.getContext(), link = gl.linkProgram.bind(gl), draw = r.renderBufferDirect;
  let linked = 0;
  gl.linkProgram = (p) => (linked++, link(p));
  const versions = new Set();
  /** Whether this draw is the first of its shader with these data as whole numbers: a version made inside it. */
  const version = (geometry, material) => {
    const program = r.properties.get(material).currentProgram;
    if (!program) return false;
    const whole = Object.entries(program.getAttributes()).filter(([name, a]) => {
      const given = geometry.attributes[name], array = given?.array ?? given?.data?.array;
      return array && !given.normalized && !/^Float/.test(array.constructor.name) && [0x1406, 0x8B50, 0x8B51, 0x8B52].includes(a.type);
    }).map(([name]) => name);
    const key = program.id + ' ' + whole.join(' ');
    if (!whole.length || versions.has(key)) return false;
    versions.add(key);
    return whole.join(', ');
  };
  const path = (o) => { const s = []; for (let q = o; q && s.length < 5; q = q.parent) s.push(q.name || q.type); return s.join(' < '); };
  r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const n = linked, t = performance.now();
    draw.call(this, camera, scene, geometry, material, object, group);
    const whole = version(geometry, material);
    if (linked === n) {
      if (whole) late.push({ whole, what: path(object), material: material.type + (material.name ? ' ' + material.name : '') });
      return;
    }
    const all = r.info.programs, mine = all.at(-1)?.cacheKey.split(',') ?? [];
    let near = null;
    for (const q of all.slice(0, -1)) {
      const k = q.cacheKey.split(',');
      if (k.length !== mine.length || k[0] !== mine[0] || k[1] !== mine[1]) continue;
      const d = k.flatMap((v, i) => { if (v === mine[i]) return []; let c = 0; while (v[c] === mine[i][c]) c++; c = Math.max(0, c - 4); return [i + ': ' + v.slice(c, c + 20) + ' > ' + mine[i].slice(c, c + 20)]; });
      const far = d.length + (k.at(-1) === mine.at(-1) ? 0 : 5); // rather one with the same change of its text (the last of the key)
      if (!near || far < near.far) near = Object.assign(d, { far });
    }
    const target = r.getRenderTarget();
    late.push({ ms: Math.round(performance.now() - t), what: path(object), material: material.type + (material.name ? ' ' + material.name : '') + (material.map ? ', a picture' : ''), target: target ? target.width + ' x ' + target.height : 'the screen', near });
  };
}, 5); }`;

const b = await launch({ port: Number(o.port), width: 960, height: 540, extra: ['--autoplay-policy=no-user-gesture-required'] });
console.log('browser PID:', b.pid);
const js = (s) => b.evaluate(`(() => { ${s} })()`);
let seen = 0, count = 0, versions = 0, total = 0, cut = false, placed = true, broken = [];
const elsewhere = new Set();
/** One step of the walk, then `ms` to look; what it built. */
const step = async (name, code, ms = 1500) => {
  await js(code).catch((e) => console.log(`     (${name}: ${String(e.message).split('\n')[0].slice(0, 110)})`));
  await b.sleep(ms);
  const l = await js(`return __late.slice(${seen})`);
  seen += l.length;
  if (o.places) for (const k of Object.keys(JSON.parse((await b.evaluate(SAID)) ?? '{"off":{}}').off)) if (!elsewhere.has(k)) console.log(`ELSEWHERE ${name}: ${elsewhere.add(k) && k}`);
  for (const e of l) {
    if (e.whole) {
      versions++;
      console.log(`VERSION ${name}: ${e.what} | ${e.material} | whole numbers: ${e.whole}`);
      continue;
    }
    count++;
    total += e.ms;
    console.log(`LATE ${name}: ${e.what} | ${e.material} | into ${e.target}, ${e.ms} ms | nearest ${e.near ? e.near.slice(0, 5).join(', ').slice(0, 170) : 'none'}`);
  }
};
const beside = (thing, m) => `const q = ${thing}, x = q.x - ${m} * Math.cos(q.yaw), z = q.z + ${m} * Math.sin(q.yaw);
  briel.teleport(x, z, briel.world.groundAt(x, z, (q.y ?? 60) + 0.6, 0).y, Math.atan2(x - q.x, z - q.z), -0.2);`;
const use = 'once({ usePressed: true });';
const round = `const y0 = briel.player.yaw; let i = 0; const turn = () => { briel.player.yaw = y0 + i++ * 0.1; if (i < 64) setTimeout(turn, 50); }; turn();`;

try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.lang', 'en'); localStorage.setItem('briel.playMode', 'action'); localStorage.setItem('briel.graphics', '${o.preset}');
    localStorage.setItem('briel.spawn', 'house'); localStorage.setItem('briel.feedback', 'later'); ${HOOK}` });
  await startGame(b, o.url, { village: true, noAsk: true });
  await js(`window.once = (h) => requestAnimationFrame(() => { briel.hold(h); requestAnimationFrame(() => briel.hold({})); });
    window.at = (x, z, yaw, pitch = -0.1, up = 200) => briel.teleport(x, z, briel.world.groundAt(x, z, up, 0).y, yaw, pitch);
    window.shoot = (n, dy = 0, dp = 0) => { let i = 0; const f = () => { once({ clickPressed: true, fireHeld: true }); briel.weapon.refill(); briel.player.yaw += dy; briel.player.pitch += dp; if (++i < n) setTimeout(f, 260); }; f(); };
    window.gun = (w) => { if (w === 'bazooka') briel.weapon.giveLauncher(3); else if (w === 'laser') briel.weapon.giveLaser(); else briel.weapon.give?.(w); briel.weapon.select(w); briel.weapon.refill(); };`);
  seen = await js('return __late.length');
  console.log(`${await js('return __late.filter((e) => !e.whole).length')} built and ${await js('return __late.filter((e) => e.whole).length')} versions made before play, behind the waiting screen`);
  const took = await js(`const at = (name) => performance.getEntriesByName(name)[0]?.startTime ?? 0; return at('briel:play') - at('briel:ready');`);
  const most = Number(o.wait || readFileSync(new URL('../../web/src/main.ts', import.meta.url), 'utf8').match(/START_WAIT = (\d+)/)[1]);
  cut = took >= most - 100;
  console.log(`getting ready took ${(took / 1000).toFixed(1)} s of at most ${most / 1000}`);
  if (o.places) await b.evaluate(WATCH);
  await b.waitFor('briel.player.chute === null', 40000);
  await step('landing', 'briel.three.holdQuality?.(true);', 5000);
  await step('looking round', round, 4500);
  if (parts.includes('home')) {
    await step('sprinting', 'at(4.5, 19, 0); briel.hold({ moveY: 1, sprint: true });', 3000);
    await step('the trampoline', 'briel.hold({}); const t = briel.toys()?.mats?.[0]; if (t) at(t.x, t.z, 0, -0.3, 5);', 3000);
    await step('through your own eyes', 'once({ viewPressed: true });');
    await step('from behind again', 'once({ viewPressed: true });');
  }
  if (parts.includes('ride')) {
    await step('to the car', beside('briel.car', 1.9), 2500);
    await step('into the car', use, 3000);
    await step('driving', 'briel.hold({ throttle: 1 });', 8000);
    await step('a slide', 'briel.hold({ brake: 1, handbrake: true, steer: 1 });', 2500);
    await step('from the driver\'s seat', 'briel.hold({}); once({ viewPressed: true });', 5000);
    await step('looking about in it', 'const k = briel.cockpit; if (k) { k.idle = -99; [[1.2, 0], [-0.8, -0.1], [-1.9, 0], [0, -0.6], [0, 0.4]].forEach(([y, p], i) => setTimeout(() => { k.yaw = y; k.pitch = p; }, i * 700)); }', 4000);
    await step('rain on its glass', `briel.three.weather.setSolo('rain'); if (briel.cockpit) briel.cockpit.yaw = briel.cockpit.pitch = 0;`, 8000);
    await step('from behind it again', `briel.three.weather.setSolo('sunny'); once({ viewPressed: true });`, 3000);
    await step('out of the car', use, 3000);
    await step('to the bike', beside(`briel.bikes.bikes.find((k) => k.id === 'house')`, 1), 2500);
    await step('on the bike', use, 2500);
    await step('the bike through your own eyes', 'once({ squarePressed: true }); setTimeout(() => briel.hold({ throttle: 1 }), 200);', 2500);
    await step('the bike from behind again', 'once({ squarePressed: true });');
    await step('off the bike', use, 2500);
    await step('to a horse', beside('[0, 1, 2, 3].map((i) => briel.horses.body(i)).find((k) => k && !k.state.rider)', 1.2), 3000);
    await step('on the horse', use, 2500);
    await step('the horse through your own eyes', 'once({ squarePressed: true });', 2500);
    await step('the horse from behind again', 'once({ squarePressed: true });');
    await step('riding', 'briel.hold({ throttle: 1, moveY: 1, sprint: true });', 4000);
    await step('off the horse', use, 2500);
    await step('to the helicopter', beside(`briel.helis.machines.find((k) => k.spec.id === 'house').s`, 1.9), 5000);
    await step('into the helicopter', use, 6000);
    await step('up', 'briel.hold({ heliUp: 1, jumpHeld: true });', 7000);
    // High enough to jump: on a busy PC it climbs more slowly.
    await b.waitFor(`briel.helis.machines.find((k) => k.spec.id === 'house').s.h > 45`, 60000).catch(() => {});
    await step('jumping out', use, 4000);
    await step('under the parachute', 'once({ jumpPressed: true });', 3000);
    await b.waitFor('briel.player.chute === null', 60000).catch(() => {});
  }
  if (parts.includes('jumps')) {
    // The jumping course (world/jumping.ts): ridden without the key, so poles fall; people at the rail; a round, its line and its light.
    const [gx, gz] = JUMPS.toWorld(-41, 1.6), [hx, hz] = JUMPS.toWorld(-39, 0), way = Math.atan2(JUMPS.gate.dx, JUMPS.gate.dz);
    await step('to the jumping course', `at(${gx}, ${gz}, ${way + Math.PI});`, 7000);
    await step('on a horse there', `const h = briel.horses.horses[0]; Object.assign(h, { x: ${hx}, z: ${hz}, y: briel.world.groundAt(${hx}, ${hz}, 60, 0).y, yaw: ${way}, speed: 0, jump: 0 }); briel.mountHorse(0);`, 6000);
    await step('a round asked for', 'briel.jumping.press();', 1500);
    for (const i of [0, 3, 6, 7, 12]) {
      const f = JUMPS.fences[i], x = f.x - f.dx * 12, z = f.z - f.dz * 12;
      await step(`over fence ${i + 1} of 13`, `Object.assign(briel.horses.horses[0], { x: ${x}, z: ${z}, y: briel.world.groundAt(${x}, ${z}, 60, 0).y, yaw: ${f.yaw}, speed: 6 }); briel.hold({ throttle: 1 });`, 3500);
    }
    await step('off the horse there', 'briel.hold({}); once({ usePressed: true });', 2500);
  }
  // The track in the woods: its earth and stand, a quad ridden off its first bends and stood, a mountain bike, both with a helmet on.
  if (parts.includes('track')) {
    await step('to the quads', beside(`briel.carById('quad1')`, 1.3), 6000);
    await step('on the quad', use, 4000);
    await step('riding the quad', 'briel.hold({ throttle: 1, steer: 0.15 });', 4000);
    await step('the quad through your own eyes', 'once({ squarePressed: true });', 2500);
    await step('the quad from behind again', 'once({ squarePressed: true });');
    await step('off the quad', 'briel.hold({ brake: 1 });', 2500);
    await step('beside it', use, 3000);
    await step('to the mountain bikes', beside(`briel.bikes.bikes.find((k) => k.id === 'track1')`, 1), 3000);
    await step('on a mountain bike', use, 3000);
    await step('riding it', 'briel.hold({ throttle: 1 });', 4000);
    const [top, way] = [onRun(1), runWay()];
    await step('up on the big ramp', `briel.hold({}); const k = briel.bikes.byId.get('track1'), y = briel.world.baseGround + ${PLATFORM.y}; k.x = ${top[0]}; k.z = ${top[1]}; k.y = y; k.yaw = ${Math.atan2(-way[0], -way[1])}; k.speed = 0; k.springs?.rest();`, 4000);
    await step('off it, through the air', 'briel.hold({ throttle: 1 });', 9000);
    await step('off it', use, 2500);
  }
  if (parts.includes('guns')) {
    await step('an open street', 'at(640, 165, 0.15);', 7000);
    for (const w of ['pistol', 'rifle', 'shotgun', 'sniper', 'bazooka', 'laser']) {
      await step(`the ${w}`, `gun('${w}');`);
      await step(`shooting the ${w}`, 'briel.player.pitch = -0.08; shoot(1);', w === 'bazooka' ? 5000 : 900);
      await step(`aiming the ${w}`, 'briel.hold({ aimHeld: true });', 900);
      await step(`reloading the ${w}`, 'briel.hold({}); briel.weapon.ammo[briel.weapon.current] = 0; once({ reloadPressed: true });');
    }
    await step('a grenade', `gun('pistol'); once({ throwPressed: true });`, 5000);
    await step('hurt', 'briel.combat.hurt(30);');
  }
  if (parts.includes('hits')) {
    await step('before the house', `at(4.5, 19, 0, 0); gun('rifle');`, 5000);
    await step('shots along its front', 'shoot(26, 0.05);', 8000);
    await step('shots higher up', 'briel.player.yaw = -0.6; briel.player.pitch = 0.25; shoot(26, 0.05);', 8000);
    await step('shots at a car', `${beside('briel.car', 5)} setTimeout(() => shoot(8, 0.03, 0.01), 1200);`, 5000);
    await step('shots at the grass', 'at(4.5, -8, Math.PI, -0.5); shoot(3);', 2500);
    await step('a rocket at the house', `at(4.5, 19, 0, 0); gun('bazooka'); setTimeout(() => shoot(1), 1200);`, 6000);
  }
  if (parts.includes('places')) {
    for (const id of ['church', 'school', 'sparrenhof', 'molenhoek', 'house']) {
      await step(`arriving: ${id}`, `briel.travel('${id}');`, 9000);
      await step(`looking round: ${id}`, round, 4500);
    }
  }
  if (parts.includes('lan')) {
    // The hall behind the school (world/lanHall.ts): up to its door, in among the people at the tables, a free computer, its small game.
    await step('before the hall', `briel.teleport(494.9, -805.4, briel.world.groundAt(494.9, -805.4, 8, 0).y, -1.82, 0);`, 14000);
    await step('in the hall', 'briel.teleport(509.7, -816.4, briel.lanHall().cafe.floor, -0.25, -0.1);', 12000);
    await step('looking round the hall', round, 4500);
    await step('by a free computer', 'briel.teleport(510.9, -821.0, briel.lanHall().cafe.floor, -1.82, -0.3);', 2500);
    await step('sat down at it', use, 4500);
    const sat = await js('return briel.lan()?.party?.seated ?? false');
    console.log(`${sat ? '     ' : 'FAIL '}the hall: ${sat ? 'sat down' : 'no seat'}`);
    if (!sat) versions++;
    await step('its small game', 'briel.lan()?.party?.game.start();', 4500);
    await step('up again', 'briel.lan()?.party?.stop(); briel.toys()?.stand();', 2500);
  }
  if (parts.includes('hearts')) {
    // One to find (src/hearts.ts), hurt first: seen from a few metres off, then walked into.
    await step('to the church square', `briel.travel('church');`, 9000);
    const near = 'briel.hearts.places[[...briel.hearts.lying].sort((i, j) => { const d = (k) => Math.hypot(briel.hearts.places[k].x - briel.player.x, briel.hearts.places[k].z - briel.player.z); return d(i) - d(j); })[0]]';
    await step('a heart, from a few metres off', `const p = ${near}; briel.teleport(p.x + 4, p.z, briel.world.groundAt(p.x + 4, p.z, p.y + 0.5, 0.5).y, Math.PI / 2, 0);`, 4000);
    await step('a heart taken', `const p = ${near}; briel.combat.hurt(40); briel.teleport(p.x, p.z, p.y, Math.PI / 2, 0);`, 3000);
    const hp = await js('return briel.combat.hp');
    console.log(`${hp === 65 ? '     ' : 'FAIL '}a heart: ${hp} of health after 40`);
    if (hp !== 65) versions++;
  }
  if (parts.includes('toys')) {
    // What there is to play in the cafés: walked up to, played a moment, and the party in the Sparrenhof's hall looked round in.
    const beside = (b, u, v) => [b.x + u * Math.cos(b.yaw) + v * Math.sin(b.yaw), b.z - u * Math.sin(b.yaw) + v * Math.cos(b.yaw)];
    const games = [
      ...BOARDS.map((b) => ['the darts', b, throwSpot(b)]), ...POOLS.map((b) => ['the pool table', b, beside(b, 0.4, 1.2)]), ...KICKERS.map((b) => ['the table football', b, beside(b, -0.2, 1.25)]),
      ...DRUMS.map((b) => ['the drums', b, beside(b, 0.75, -1.1)]), ...KEYBOARDS.map((b) => ['the keyboard', b, beside(b, 0.3, -0.75)]), ...SWITCHES.map((b) => ['the party', b, beside(b, 0.1, 0.95)]),
    ].sort((p, q) => p[1].z - q[1].z);
    const near = () => b.waitFor('!!briel.toys()?.play.near', 20000).then(() => true, () => false); // (on a busy PC the café is still coming in)
    let last = null;
    for (const [name, b, [x, z]] of games) {
      const yaw = name === 'the darts' || name === 'the party' ? b.yaw : Math.atan2(x - b.x, z - b.z);
      const far = !last || Math.hypot(last.x - b.x, last.z - b.z) > 60;
      last = b;
      if (far) await step(`near ${name}`, `briel.teleport(${x}, ${z}, ${b.floor}, ${yaw}, -0.2);`, 12000);
      await step(`at ${name}`, `briel.teleport(${x}, ${z}, ${b.floor}, ${yaw}, -0.2);`, 5000);
      const offered = await near();
      await step(`playing ${name}`, use, 4500);
      console.log(`${offered ? '     ' : 'FAIL '}${name}: ${offered ? 'played' : 'not offered'}`);
      if (!offered) versions++;
      if (name === 'the party') {
        await step('the party round you', `briel.teleport(${beside(b, -6, 5.6)}, ${b.floor}, ${yaw}, 0.1); ${round}`, 6000);
        // The café's guests come and dance; you dance too, and one of them comes over; then it stops, and they applaud.
        await step('the guests on the floor', '', 26000);
        await step('dancing yourself', `briel.teleport(673.4, 960.4, ${b.floor}, -2.2, 0); setTimeout(() => ${use.replace(';', '')}, 1500);`, 9000);
        await step('back to the lever', `briel.teleport(${x}, ${z}, ${b.floor}, ${yaw}, -0.2);`, 2500);
        await step('the party over', use, 6000);
      }
      else await step(`a go at ${name}`, 'briel.hold({ fireHeld: true }); setTimeout(() => briel.hold({}), 700);', 3000);
      await step(`away from ${name}`, `briel.teleport(${x}, ${z}, ${b.floor}, ${yaw + Math.PI}, 0);`, 1500);
    }
  }
  if (parts.includes('market')) {
    // The Christmas market, in its days: along its counters, something asked for at each, tasted, and put down on a table.
    if (await js('return !!briel.three.scene.getObjectByName("christmas-market")')) {
      const go = (x, z, yaw, pitch = -0.2) => `briel.teleport(${x}, ${z}, briel.world.groundAt(${x}, ${z}, briel.world.baseAt(${x}, ${z}) + 0.4, 0).y, ${yaw}, ${pitch});`;
      await step('the church square', `briel.travel('church');`, 9000);
      for (const [i, c] of CHALETS.entries()) {
        await step(`at counter ${i}`, go(...atStall(c, 0.2, BEFORE), c.face), 4000);
        if (!(await js('return briel.toys()?.treats.near?.how === "take"'))) continue;
        await step(`something from counter ${i}`, use, 5500);
        await step('a taste of it', 'briel.toys().treats.sip();', 2800);
        const t = TABLES[0];
        await step('to a table with it', `const p = briel.player; p.x = ${t.x + 0.75}; p.z = ${t.z + 0.55}; p.yaw = ${Math.atan2(0.75, 0.55)};`, 1500);
        await step('put down', use, 2500);
      }
    } else console.log('     (no Christmas market now: world/season.ts)');
  }
  if (parts.includes('church')) {
    // In by the open doors, by day and with a candle lit, and up the tower past the clock and the bells to the roof (shared/church.mjs).
    await step('to the church square', `briel.travel('church');`, 15000);
    const go = (what) => `const c = briel.church().church, q = ${what}; briel.teleport(q.x, q.z, q.y, briel.player.yaw, 0); ${round}`;
    for (const [u, n, y] of [[-21, 0, 0], [-16, 0, 0.3], [-11.6, 0, 0.3], [0, 0, 0.3], [4, 4.4, 0.3], [8, 0, 0.8]]) await step(`in the church, at ${u}, ${n}`, go(`c.point([${u}, ${n}, ${y}])`), 4500);
    await step('a candle', 'briel.churchLife.setAll([[0, 60000], [5, 60000]]);', 2500);
    // The hidden party there: the lever behind the altar, the lamps, the mirror ball, everybody dancing, you too, and back.
    const plan = (u, n, yaw, pitch = 0) => { const [x, z] = toMap(u, n); return `briel.teleport(${x}, ${z}, ${CHURCH_FLOOR.up(x, z)}, ${yaw}, ${pitch});`; };
    const lever = plan(10.22, 0.78, CHURCH_SWITCH.yaw, -0.6), up = CHURCH_SWITCH.yaw + Math.PI;
    await step('round behind the altar', lever, 9000);
    const old = await js('return briel.toys()?.play.near?.kind');
    await step('the lever pulled', use, 1500);
    await step('the lamps out, and the turn', plan(2, 0, up, 0.25), 6500);
    await step('the party round you', `${plan(3.6, 0.5, up)} ${round}`, 9000);
    await step('from the door', plan(-12.5, 0, up, 0.1), 5000);
    await step('dancing there', `${plan(5, 1.9, up)} setTimeout(() => ${use.replace(';', '')}, 1500);`, 8000);
    await step('back to the old lever', lever, 2500);
    await step('the lights as they were', use, 7000);
    console.log(`${old === 'lever' ? '     ' : 'FAIL '}the old lever: ${old === 'lever' ? 'pulled' : 'not offered'}`);
    if (old !== 'lever') versions++;
    // Over the roofs round the square (src/roofs/), fetched when you come near: up a ladder, over a rope bridge, by the cat on
    // the ridge, along the single rope and off it, and down the cable.
    await b.waitFor('!!briel.roofs?.ways?.cat', 60000).catch(() => console.log('the ways over the roofs never came'));
    for (const [what, x, z, y, tx, tz, hold, ms] of [
      ['a ladder', 507.47, -774.38, 4.67, 504.47, -769.35, true, 2600], ['the bridge over the street', 504.43, -768.19, 13.32, 512.34, -787.29, true, 4500],
      ['the cat on the ridge', 527.7, -783.4, 14.5, 521.4, -785.2, false, 4000], ['the single rope', 536.15, -781.54, 14.14, 543.6, -780, true, 6000],
      ['the cable', 512.12, -763.57, 13.32, 529.37, -756.45, true, 6000],
    ]) await step(`on the roofs: ${what}`, `briel.teleport(${x}, ${z}, ${y}, Math.atan2(${x - tx}, ${z - tz}), 0); briel.hold(${hold ? '{ moveY: 1 }' : 'null'});`, ms);
    await step('off them', 'briel.hold(null);', 500);
    for (const k of ['stairs[8]', 'loft', 'stairs[40]', 'bells', 'roof', 'pad']) await step(`the tower: ${k}`, go(`c.anchors.${k}`), 4500);
  }
  if (parts.includes('spirit')) {
    // The Brook Spirit in its wood, fetched when you come near: asleep, waking, each attack, a limp arm, its light, its end.
    await step('to the wood by the brook', 'briel.teleport(-46, 466, briel.world.groundAt(-46, 466, -4, 0).y, 0.8, 0);', 15000);
    await show(b, { log: () => {}, wait: 2, shot: (name) => step(`the Brook Spirit: ${name}`, '', 400) });
  }
  if (parts.includes('sky')) {
    await step('the street again', 'at(640, 165, 0.15);', 4000);
    for (const k of ['night', 'rain', 'snow', 'overcast', 'dusk', 'nightrain', 'sunny']) await step(`weather: ${k}`, `briel.three.weather.setSolo('${k}');`, 14000);
  }
  if (parts.includes('zombies')) {
    await step('to the church', `briel.travel('church');`, 8000);
    await step('Zombies begins', `briel.zombiesSolo.start('church');`, 6000);
    await step('the first wave', '', 9000);
    for (const k of ['ammo', 'scope', 'claymore', 'stakes', 'turret', 'nades', 'medkit', 'armor', 'lull', 'gun', 'rifle', 'laser']) await step(`a drop: ${k}`, `briel.dropLoot('${k}');`, 1300);
    // What a player sets down: at work, then gone (world/gear/): cases, smoke, splinters, coins.
    await step('set down', `{ const l = briel.zombiesSolo.state()?.loot, p = briel.player, t = performance.now(), one = (id, u) => ({ id, owner: '__me', x: p.x + u, y: p.feet, z: p.z - 2.5, yaw: 0 });
      if (l) { l.turrets.set(9e5, { ...one(9e5, -1.5), set: 0, armedAt: t + 1200, rounds: 40, next: 0, target: -1, at: t }); l.rows.set(9e5 + 1, { ...one(9e5 + 1, 0.8), a: -0.9, b: 0.9, wear: 10 * 0.4 + 0.01, up: 3, in: new Set() });
        l.mines.set(9e5 + 2, { ...one(9e5 + 2, 2.2), armedAt: t + 9e5 }); l.lulls.set(9e5 + 3, { ...one(9e5 + 3, 3), until: t + 9e5 }); } }`, 4000);
    await step('fired, broken, gone', `{ const r = briel.rewards, p = briel.weapon.camera.position.clone(), l = briel.zombiesSolo.state()?.loot; p.z -= 9;
      for (let i = 0; i < 12; i++) setTimeout(() => r.fire(9e5, p, 12 - i), i * 160); r.boom(9e5 + 2); r.view?.coins.drop(p.clone().setZ(p.z + 6), 4, p);
      setTimeout(() => { for (const k of ['turrets', 'rows', 'mines', 'lulls']) for (const id of [...(l?.[k].keys() ?? [])]) if (id >= 9e5) l[k].delete(id); }, 2600); }`, 8000);
    // One that throws cobblestones, its sack, the stone in the air and its pieces: there is none before the fourth wave.
    // (Whoever plays here only stands: it stays well till one has thrown, and begins again when it was caught before this.)
    await step('the sixth wave', `{ const s = briel.zombiesSolo; if ((s.state()?.horde.phase ?? 'over') === 'over') s.start('church'); window.__well = setInterval(() => { briel.combat.hp = 100; }, 50); s.state()?.horde.selectWave(performance.now(), 6, 1); }`, 10000);
    await step('one that throws', `{ const h = briel.zombiesSolo.state()?.horde, z = briel.zombies, threw = z.threw; if (h) h.hurls = [h.out]; z.threw = (s) => { window.__stone = true; threw.call(z, s); }; }`, 26000);
    for (let i = 0; i < 20 && !(await b.evaluate('!!window.__stone')); i++) await b.sleep(2000);
    if (!(await b.evaluate('!!window.__stone'))) console.log('??   no stone was thrown: nothing said about them', JSON.stringify(await b.evaluate(`(() => { const h = briel.zombiesSolo.state()?.horde; return h ? { phase: h.phase, wave: h.wave, up: h.zombies.size, throwers: [...h.zombies.values()].filter((z) => z.hurler).length } : null; })()`)));
    else await step('its stone and the pieces', '', 4000);
    await b.evaluate('clearInterval(window.__well), 0');
    await step('beaten', 'briel.combat.hurt(200);', 3500);
  }
  if (o.places) placed = told(await b.evaluate(SAID));
  broken = [...new Set(b.logs.filter((l) => /WebGLProgram: Shader Error/.test(l)).map((l) => l.replace(/\s+/g, ' ').slice(0, 260)))];
  for (const l of broken) console.log(`NO LINK ${l}`);
  if (cut) console.log("??   the start's time ran out before all was ready: run this again when the PC is less busy");
  else console.log(`${count || versions || broken.length ? 'FAIL' : 'ok  '} ${count} built in play on ${o.preset}, ${total} ms of waiting; ${versions} versions made inside a draw; ${broken.length} that don't link`);
} finally {
  b.close();
}
process.exit(cut ? 2 : count || versions || broken.length || !placed ? 1 : 0);
