// The game's own photographs, all taken again with one command after a large update: the pictures behind the start
// screen and the site's other pages (web/public/start/), the cards of the things board and the loading step
// (web/public/things/) and the README's (docs/screenshots/). In the game itself, on Ultra: nothing is painted over.
//
//   node tools/dev/stills.mjs                              all of them, into a folder of this run (its name is printed)
//   node tools/dev/stills.mjs --install                    and written over the ones in the repository
//   node tools/dev/stills.mjs market-dusk roofs --draft    two of them, small and quick, to look at the picture's frame
//   node tools/dev/stills.mjs --set things                 one group of tools/dev/stills.json: slides, things or docs
//
// It makes its own test build of this worktree (a few seconds; `--dist <folder>` takes one that is there), serves it from
// this script and opens one page, so nothing stays running after it. A new browser for every ten pictures (`--fresh`), as
// its memory grows at this size; `--minutes 6` stops after so long and says which are left. What each picture shows stands
// in stills.json:
//
//   at     [x, z, height over the ground], or [x, z, y, "y"] with the height itself; look: [x, y, z] looked at (or yaw, pitch)
//   room   inside one of the buildings (ROOMS): at, look and cast then count from its corner, heights from its floor
//   aside  where what is looked at stands across the picture (0 left, 0.5 the middle, 1 right); rise: and down it (0 the top)
//   fov    the lens, upright, in degrees: 30 to 50 looks like a photograph, the game's own view is 75. roll: tilted (degrees)
//   mood   sunny, overcast, rain, snow, dusk, night, nightrain. wet: how wet the ground still is without rain (0 to 1),
//          snow: how much of it lies
//   day    the date (the sun's height, the leaves, what hangs in the streets): each date in the list costs one start
//   play   paintball or action: with the weapons of that way to play (explore: none)
//   clock  the villagers' clock (s): the same number brings the same people to the same places
//   cast   people put there: [kind, x, z, yaw, clip, seconds into it, { palette slot: colour }, height over the ground or
//          { y }]; they face (sin yaw, cos yaw), the other way round than a camera
//   empty  true: none of the villagers in it (nobody put there either); calm: true: no car drives by
//   me     your own figure in the picture: { x, z, yaw, h, look, js }
//   keep   of what is left out of the pictures, what this one shows: portals, pickups, rewards, goals, games, flagWorld
//   js     what else happens before the picture: still.heli, chute, horse, jump, car, party, drinks, santa, onRope, spirit, zombies, mist,
//          torch, race, players, paint (inPage below), put back after it, or a line of its own (undo: and what puts that back)
//   wait   seconds at least before the picture; until: and until this holds
//   expose  a longer exposure than the game's own, for a dark room (1.5 is half as long again)
//   scale    drawn so many times larger than the picture, instead of --scale
//   samples  fewer than usual for something that goes on moving while the picture is drawn (the creature's arms)
//   size   [width, height] of the picture (a slide has 2560 x 1440 and 1280 x 720), kb: at most this large
//
// The picture is drawn several times, each a part of a pixel aside, while the game stands still, at more pixels than it
// needs (`--scale`, `--samples`), and averaged: twigs, wires and grass come out as a lens would draw them. It stays under
// about 2 GB of the graphics chip's memory. Run it with nothing else heavy on the chip; a full run takes some 8 minutes.
import { spawnSync } from 'node:child_process';
import { createReadStream, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, options, startGame } from './cdp.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const o = options({ dist: '', url: '', out: '', set: '', port: '9340', serve: '8790', scale: '1.5', samples: '8', minutes: '0', fresh: '10', quality: 'ultra', views: join(ROOT, 'tools/dev/stills.json'), draft: false, install: false, png: false });
const all = JSON.parse(readFileSync(o.views, 'utf8'));
const views = [];
for (const set of ['slides', 'things', 'docs']) for (const v of all[set] ?? []) views.push({ set, ...v });
const wanted = views.filter((v) => (!o.set || o.set.split(',').includes(v.set)) && (!o._.length || o._.includes(v.name) || o._.includes(`${v.set}/${v.name}`)));
for (const name of o._) if (!wanted.some((v) => name === v.name || name === `${v.set}/${v.name}`)) throw new Error(`no picture called ${name} in ${o.views}`);
if (!wanted.length) throw new Error('no picture to take');

/** The buildings one goes into: a corner, the ways along their front and into them, and where their floor's height stands. */
const ROOMS = {
  cafe: { o: [551.91, -759.56], u: [-0.1686, 0.9857], d: [0.9857, 0.1686], floor: 'briel.cornerCafe().cafe.floor' },
  keet: { o: [543.64, -724.39], u: [-0.99139, -0.13091], d: [-0.13091, 0.99139], floor: 'briel.keetLife.frame.floor' }, // as tools/keet_plan.py counts
  sparrenhof: { o: [655.86, 948.38], u: [-0.0773, 0.997], d: [0.997, 0.0773], floor: 'briel.sparrenhof().cafe.floor' },
  hall: { o: [497.37, -803.02], u: [0.97002, 0.24301], d: [0.24301, -0.97002], floor: 'briel.lanHall().cafe.floor' }, // as tools/lan_hall_plan.py counts
  church: { o: [521.51, -744.15], u: [-0.81585, -0.57826], d: [-0.57826, 0.81585], floor: 'briel.church().church.floor' },
};
/** A view in a room, put into the world's own places. */
function placed(v, floor) {
  const r = ROOMS[v.room];
  if (!r) return v;
  const to = (u, d) => [r.o[0] + r.u[0] * u + r.d[0] * d, r.o[1] + r.u[1] * u + r.d[1] * d];
  const [x, z] = to(v.at[0], v.at[1]), [tx, tz] = to(v.look[0], v.look[1]);
  // A figure's way is counted from the building's front as well: 0 looks out over it, a quarter turn further along it.
  const turn = Math.atan2(-r.d[0], -r.d[1]);
  return {
    ...v, at: [x, z, floor + v.at[2], 'y'], look: [tx, floor + v.look[2], tz],
    cast: v.cast?.map(([kind, u, d, yaw, clip, time, cols, up = 0]) => [kind, ...to(u, d), yaw + turn, clip, time, cols ?? {}, { y: floor + up, indoors: true }]),
  };
}

/** Where the pictures of a view go: [file, width, height, at most so many KB]. */
function files(v) {
  if (v.set === 'slides') return [[`web/public/start/${v.name}-2560.webp`, 2560, 1440, v.kb ?? 380], [`web/public/start/${v.name}-1280.webp`, 1280, 720, v.kb2 ?? 120]];
  if (v.set === 'things') return [[`web/public/things/${v.name}.webp`, ...(v.size ?? [720, 450]), v.kb ?? 60]];
  return [[`docs/screenshots/${v.name}.webp`, ...(v.size ?? [1280, 720]), v.kb ?? 160]];
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
/** The build's files on this computer only; the game's server stays unasked, so nothing of a player can be in a picture. */
function serve(dir, port) {
  const server = createServer((q, r) => {
    let p = normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([/\\])+/, '');
    if (!p || p.endsWith('\\') || p.endsWith('/')) p += 'index.html';
    const file = resolve(dir, p);
    try {
      if (!file.startsWith(resolve(dir) + sep)) throw new Error('outside the build');
      const s = statSync(file);
      r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': s.size, 'cache-control': 'max-age=600' });
      createReadStream(file).pipe(r);
    } catch {
      r.writeHead(q.url.startsWith('/api') ? 401 : 404, { 'content-type': 'application/json' });
      r.end('{}');
    }
  });
  return new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', () => done(server)));
}

/** A test build (with window.briel) of this worktree's page in `dir`: no compressed copies, so it takes seconds. */
function build(dir) {
  const script = `
    process.chdir('web');
    const { build, loadConfigFromFile } = await import('vite');
    const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' }, 'vite.config.ts', process.cwd());
    config.plugins = config.plugins.flat().filter((p) => p && p.name !== 'brotli');
    await build({ ...config, configFile: false, root: process.cwd(), logLevel: 'error', build: { ...config.build, outDir: ${JSON.stringify(dir)}, emptyOutDir: true } });`;
  const file = join(ROOT, 'web', `.stills-build-${process.pid}.mjs`); // beside its packages, or vite isn't found
  writeFileSync(file, script);
  try {
    const r = spawnSync(process.execPath, [file], { cwd: ROOT, env: { ...process.env, NODE_ENV: 'development' }, stdio: ['ignore', 'inherit', 'inherit'] });
    if (r.status) throw new Error('the test build failed');
  } finally {
    rmSync(file, { force: true });
  }
}

/** Everything below runs in the page: the camera held where the view has it, the people put there, the picture. */
function inPage() {
  const B = window.briel, { three } = B, { composer, renderer, scene } = three;
  const eye = scene.children.find((c) => c.isPerspectiveCamera);
  const S = (window.still = { pose: null, want: null, keep: [], empty: false, noCars: false, expose: 1, each: [] });
  // What only a player needs to see: travel rings and their signs, things to pick up, a game's marks.
  const MARKS = ['portals', 'pickups', 'rewards', 'goals', 'games', 'flagWorld'];
  S.hide = () => {
    for (const k of MARKS) if (B[k]?.group) B[k].group.visible = S.keep.includes(k);
    if (S.empty) B.villagers.group.visible = false;
    if (S.noCars) for (const c of B.roadLife.traffic.movers) c.group.visible = false;
  };
  const aim = () => {
    const p = S.pose;
    if (!p) return;
    eye.position.set(...p.from);
    eye.up.set(0, 1, 0);
    eye.lookAt(...p.to);
    if (p.roll) eye.rotateZ((p.roll * Math.PI) / 180);
    eye.fov = p.fov;
    eye.aspect = p.aspect;
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld(true);
  };
  const draw = composer.render.bind(composer);
  composer.render = (dt) => {
    S.hide();
    aim();
    for (const f of S.each) f();
    if (renderer.toneMappingExposure !== S.set) S.own = renderer.toneMappingExposure; // the game's own of this frame
    renderer.toneMappingExposure = S.set = S.own * S.expose;
    draw(dt);
    const q = S.want;
    if (!q) return;
    S.want = null;
    try {
      q.done(take(q));
    } catch (e) {
      q.fail(e);
    }
  };
  /** The picture drawn `samples` times, each a part of a pixel aside, and averaged: rows from the top, three bytes a pixel wide apart. */
  function take({ w, h, samples }) {
    const gl = renderer.getContext();
    const sum = new Uint16Array(w * h * 3), px = new Uint8Array(w * h * 4);
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    three.ao.setSize(w, h);
    const halton = (i, b) => {
      let f = 1, r = 0;
      for (; i > 0; i = Math.floor(i / b)) r += (f /= b) * (i % b);
      return r;
    };
    for (let k = 0; k < samples; k++) {
      eye.setViewOffset(w, h, samples > 1 ? halton(k + 1, 2) - 0.5 : 0, samples > 1 ? halton(k + 1, 3) - 0.5 : 0, w, h);
      draw(0);
      renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let y = 0, i = 0; y < h; y++) for (let j = (h - 1 - y) * w * 4, end = j + w * 4; j < end; j += 4, i += 3) {
        sum[i] += px[j];
        sum[i + 1] += px[j + 1];
        sum[i + 2] += px[j + 2];
      }
    }
    eye.clearViewOffset();
    dispatchEvent(new Event('resize')); // the game's own size again
    return { w, h, samples, sum };
  }
  /** One axis of a Lanczos resize, `src` w * h * 3 (floats), to `n` along the rows; the result lies on its side. */
  function side(src, w, h, n) {
    const out = new Float32Array(n * h * 3), step = w / n, wide = Math.max(1, step) * 3;
    const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
    for (let x = 0; x < n; x++) {
      const mid = (x + 0.5) * step - 0.5, a = Math.max(0, Math.ceil(mid - wide)), b = Math.min(w - 1, Math.floor(mid + wide));
      const part = [];
      let whole = 0;
      for (let i = a; i <= b; i++) {
        const t = (i - mid) / Math.max(1, step), v = Math.abs(t) < 3 ? sinc(t) * sinc(t / 3) : 0;
        part.push(v);
        whole += v;
      }
      for (let y = 0; y < h; y++) {
        let r = 0, g = 0, bl = 0;
        for (let i = a, j = (y * w + a) * 3, k = 0; i <= b; i++, j += 3, k++) {
          r += src[j] * part[k];
          g += src[j + 1] * part[k];
          bl += src[j + 2] * part[k];
        }
        const at = (x * h + y) * 3;
        out[at] = r / whole;
        out[at + 1] = g / whole;
        out[at + 2] = bl / whole;
      }
    }
    return out;
  }
  const b64 = async (blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  };
  /** A picture taken and written as WebP at each size asked for, the best quality that stays under its limit. */
  S.shoot = async ({ sizes, scale, samples, png }) => {
    const [W, H] = sizes[0];
    const shot = await new Promise((done, fail) => (S.want = { w: Math.round((W * scale) / 2) * 2, h: Math.round((H * scale) / 2) * 2, samples, done, fail }));
    const src = Float32Array.from(shot.sum, (v) => v / shot.samples);
    const out = [];
    for (const [w, h, kb] of sizes) {
      const small = w === shot.w && h === shot.h ? src : side(side(src, shot.w, shot.h, w), shot.h, w, h);
      const image = new ImageData(w, h);
      for (let i = 0, j = 0; i < small.length; i += 3, j += 4) {
        image.data[j] = small[i] + 0.5;
        image.data[j + 1] = small[i + 1] + 0.5;
        image.data[j + 2] = small[i + 2] + 0.5;
        image.data[j + 3] = 255;
      }
      const canvas = new OffscreenCanvas(w, h);
      canvas.getContext('2d').putImageData(image, 0, 0);
      let low = 0.5, high = 0.92, best = null, q = 0.9;
      for (let i = 0; i < 7; i++) {
        const blob = await canvas.convertToBlob({ type: 'image/webp', quality: q });
        if (blob.size <= kb * 1024) (best = { blob, q }), (low = q);
        else high = q;
        if (best && high - low < 0.015) break;
        q = (low + high) / 2;
      }
      best ??= { blob: await canvas.convertToBlob({ type: 'image/webp', quality: 0.5 }), q: 0.5 };
      out.push({ w, h, q: +best.q.toFixed(2), webp: await b64(best.blob), png: png ? await b64(await canvas.convertToBlob({ type: 'image/png' })) : null });
    }
    return out;
  };
  // The people put into a view: drawn with the villagers (world/villagers.ts addExtras).
  let extras = [];
  B.villagers.addExtras(() => extras);
  const KIND = { man: 0, woman: 1, elder: 2, teen: 3, child: 4 };
  S.people = (list) => {
    for (const e of extras) B.villagers.freeRow(e.pal);
    extras = [];
    for (const [kind, x, z, yaw, clip, time, cols = {}, up = 0] of list) {
      const row = B.villagers.dressRow(KIND[kind], cols);
      if (!row) continue;
      if (up.indoors) {
        // As the cafés' own guests: no hat, scarf, bag or umbrella, and a shirt or a jumper instead of the coat (world/villagers.ts).
        row.flags &= ~15;
        if (kind === 'man' || kind === 'woman') B.villagers.lookOf[row.pal] = 1 + (B.villagers.lookOf[row.pal] % 2);
      }
      extras.push({ kind: KIND[kind], x, z, y: typeof up === 'number' ? B.world.groundAt(x, z, 60, 0).y + up : up.y, yaw, scale: 1, clip, time, pal: row.pal, flags: row.flags, fade: 1 });
    }
    return extras.length;
  };
  /** Yourself on your feet at (x, z), height y, until `ready` holds (at most 40 s): a thing that wakes when you come by. */
  S.go = async (x, z, y, ready) => {
    clearInterval(S.hold);
    B.player.flying = false;
    for (let i = 0; i < 80 && !ready(); i++) {
      B.teleport(x, z, y, 0, 0);
      await new Promise((r) => setTimeout(r, 500));
    }
    return !!ready();
  };
  // What a view's `js` can put into it; each is put back after the picture (S.after).
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  let undo = [];
  /** `set` done over and over, so the game's own frames leave a thing where the picture has it. */
  /** Before every frame drawn, until this view is done. */
  const each = (f) => {
    S.each.push(f);
    undo.push(() => (S.each = S.each.filter((k) => k !== f)));
  };
  const keep = (set) => {
    const held = setInterval(set, 3);
    undo.push(() => clearInterval(held));
  };
  const floor = (x, z) => B.world.groundAt(x, z, 3, 0).y;
  S.after = async () => {
    for (const f of undo.reverse()) await f();
    undo = [];
  };
  /** The church's helicopter in the air with two people in it, tilted. */
  S.heli = (x, y, z, yaw, pitch, roll) => {
    const m = B.helis.machines.find((h) => h.spec.id === 'church'), { park } = m.spec;
    m.place(x, y, z, yaw, 1);
    undo.push(() => m.place(park.x, park.y, park.z, park.yaw, 0));
    keep(() => Object.assign(m.s, { x, y, z, yaw, pitch, roll, vx: 0, vy: 0, vz: 0, ground: false, rotor: 1, coll: 0.5 }));
    B.heliPeople.dummy(m, 0, '#d8452f');
    B.heliPeople.dummy(m, 1, '#3a6ea5');
  };
  /** Yourself under your parachute, your feet at `feet`. */
  S.chute = async (x, feet, z, yaw) => {
    const p = B.player;
    B.beginDrop({ x, z, yaw });
    await pause(1500);
    B.press({ jumpPressed: true });
    for (let i = 0; i < 40 && !(p.canopy > 1.5); i++) await pause(200);
    keep(() => Object.assign(p, { x, z, feet, yaw }));
  };
  /** Yourself on horse `i` (0 brown, 1 chestnut, 2 grey), going at `speed` (m/s: 3.6 a trot). */
  S.horse = (i, x, z, yaw, speed) => {
    const h = B.horses.horses[i], at = { x, z, y: floor(x, z), yaw, speed };
    Object.assign(h, at);
    B.mountHorse(i);
    B.hold({ moveY: 1 });
    undo.push(() => (B.hold(null), B.getOffHorse(), B.horses.reset())); // and it walks its meadow again
    keep(() => Object.assign(h, at));
  };
  /** Yourself over fence `n` of the jumping course on horse `i`: ridden at it, then held `share` of the way through the jump (0 to 1); `still.jumped` once it is. */
  S.jump = (i, n, share, size = 1) => {
    const ring = B.jumping, f = ring.ride.course.fences[n], x = f.x - f.dx * 15, z = f.z - f.dz * 15, from = performance.now();
    S.jumped = false;
    Object.assign(ring, { last: size, stands: size });
    const h = B.horses.horses[i];
    let at = null;
    Object.assign(h, { x, z, y: floor(x, z), yaw: f.yaw, speed: 0 });
    B.mountHorse(i);
    undo.push(() => (B.hold(null), B.getOffHorse()));
    each(() => {
      if (performance.now() - from < 5000) return void Object.assign(h, { x, z, y: floor(x, z), yaw: f.yaw, speed: 0 }); // up into the saddle first
      const { air, near } = ring.ride;
      if (at) return void (air && ((air.t = at.t), Object.assign(h, at.h)));
      B.hold({ throttle: 1, jumpPressed: !!near && !air && near.s < 0.3 });
      if (air && air.t >= share * air.jump.time) (at = { t: air.t, h: { x: h.x, z: h.z, y: h.y, yaw: h.yaw, speed: h.speed } }), (S.jumped = true);
    });
  };
  /** Yourself at the wheel of the car. */
  S.car = (x, z, yaw) => {
    B.currentCar().place(x, floor(x, z), z, yaw);
    B.getIn();
    undo.push(() => B.getOut());
  };
  /** The one with the drinks in the Veerleheem's crowd (world/lanCrowd.ts) stands at stop `n` of the round (src/data/lan_hall_places.json), out of the aisle. */
  S.drinks = async (n) => {
    const crowd = () => B.lan()?.party?.crowd;
    for (let i = 0; i < 120 && !crowd(); i++) await new Promise((r) => setTimeout(r, 250)); // they come in as the camera is near
    const C = crowd(), { e } = C.people.find((p) => p.role === 'walk'), at = C.way[n], next = C.way[(n + 1) % C.way.length];
    Object.assign(e, { x: at.x, z: at.z, yaw: Math.atan2(at.x - next.x, at.z - next.z) });
    [C.to, C.stands] = [(n + 1) % C.way.length, 600];
    undo.push(() => (C.stands = 1));
  };

  /** The party on in the Sparrenhof's hall: its switch by the door first, then its lights. */
  S.party = async (at = 12) => {
    const k = () => B.toys().play.tables.get('sparrenhof-party');
    await S.go(672.34, 950.98, B.sparrenhof().cafe.floor, () => k()?.ours);
    keep(() => (k().since = performance.now() / 1000 - at)); // the lamps stand still there
    S.stay();
  };
  /** Santa on the square with his sleigh: he flies every ten minutes, so this can take three (world/santaFlight.ts). */
  S.santa = async () => {
    for (let t; (t = B.santa.state().t) < 128 || t > 500; ) await new Promise((r) => setTimeout(r, 500));
  };
  /** Somebody walked here through the snow: their prints along a line of x, z, x, z ... (world/snowPrints.ts), as the game lays a
   *  villager's. `size` 1 is a grown man's shoe, 0.65 a child's. */
  S.walked = (line, size = 1) => {
    const who = {};
    let left = false, rest = 0;
    for (let i = 2; i < line.length; i += 2) {
      const [ax, az, bx, bz] = line.slice(i - 2, i + 2);
      const long = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(ax - bx, az - bz);
      for (; rest < long; rest += 0.72 * size, left = !left) {
        const [x, z] = [ax + ((bx - ax) * rest) / long, az + ((bz - az) * rest) / long];
        B.snowPrints.tread(who, 'shoe', x, B.world.groundAt(x, z, 60, 0).y, z, yaw, size, left);
      }
      rest -= long;
    }
  };
  /** Weight on the rope bridge at (x, z) for whom the view's `cast` puts there: it gives under them, and its small lights light
   *  who is on it (roofs/ways.ts). */
  S.onRope = (x, z) => {
    const { way } = B.player.ways.ways.ropes.find(({ way }) => {
      const [along, aside] = way.local(x, z);
      return along > 0 && along < way.length && Math.abs(aside) < 0.6;
    });
    const u = way.local(x, z)[0] / way.length, load = { u, w: 1, dip: way.give(u), lat: 0 };
    way.loads.push(load);
    undo.push(() => way.loads.splice(way.loads.indexOf(load), 1));
  };
  /** The Brook Spirit up in its grove, its shell so far open. */
  S.spirit = async (open, anger, yaw) => {
    await B.spiritLook({ open, anger, yaw });
    undo.push(() => B.spiritLook({ remove: true }));
  };
  /** The Zombies game's fog wave, so far in (0 to 1). */
  S.mist = (k) => {
    keep(() => (three.weather.mist = k));
    undo.push(() => (three.weather.mist = 0));
  };
  /** The torch on a gun, held at the camera: how strong (1: as in the game) and its half angle (radians; 0.4 in the game). */
  S.torch = (power = 1, wide = 0.4) => {
    const light = scene.children.find((c) => c.isSpotLight && c.distance === 46), was = light.angle;
    each(() => {
      const ahead = eye.getWorldDirection(eye.position.clone());
      light.position.copy(eye.position).addScaledVector(ahead, 0.25).y -= 0.12;
      light.target.position.copy(light.position).addScaledVector(ahead, 12);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      Object.assign(light, { intensity: 4.5 * power, angle: wide });
    });
    undo.push(() => (light.angle = was));
  };
  /** The rings of a race before its start (shared/routes.mjs: foot, bike, car, heli); the view keeps `goals`. */
  S.race = (id) =>
    each(() => {
      const r = B.goals.routes;
      Object.assign(r, { armed: id, canStart: true });
      r.showGates(eye.position);
    });
  /** Zombies standing about: [kind, x, z, yaw, clip, seconds into it, y, stones]. `stones` 1 makes the one in overalls (kind 2)
   *  the one that throws cobblestones, in its orange vest. With `y` on a ladder, a gutter or a rope bridge (shared/climbs.json)
   *  and no clip they climb, as in the game. */
  S.zombies = async (list) => {
    const Z = B.zombies, clips = new Map(), own = Z.clipFor;
    const clear = () => [...Z.zs.keys()].forEach((id) => Z.remove(id));
    clear();
    Z.clipFor = (z) => clips.get(z.id) ?? own.call(Z, z);
    undo.push(() => (clear(), (Z.clipFor = own)));
    Z.bringClimbers?.();
    for (const [i, [kind, x, z, yaw, clip, time = 0, y, stones = 0]] of list.entries()) {
      const one = Z.make({ id: 1000 + i * 4 + (i % 4), kind, x, z, yaw, act: 'walk', hp: 50, y: y ?? floor(x, z) });
      Object.assign(one, { fade: 1, time, stones });
      Z.zs.set(one.id, one);
      if (Z.kinds[kind].rigs[0].clips.has(clip)) clips.set(one.id, clip);
    }
    for (let i = 0; i < 40 && !(Z.worn && (Z.climbers || !Z.bringClimbers)); i++) await pause(250);
  };
  /** Other players: [name, look, x, z, yaw, weapon ('' for none)]; drawn as their own page would send them. */
  S.players = (list) => {
    const A = B.avatars;
    for (const [name, look, x, z, yaw, w] of list) {
      A.add(name, '#4a7ab5');
      A.setLook(name, look);
      const at = { name, x, y: floor(x, z), z, yaw, pitch: 0, fy: yaw, alive: true, armed: !!w, aim: !!w, c: false, flying: false, w: w || 'rifle', d: null, chute: false, open: false, safe: false, rl: false, gs: 0, warp: 0, age: 0 };
      A.avatars.get(name).track = { at: (_, p) => (([p[0], p[1], p[2], p[3], p[4], p[5]] = [at.x, at.y, at.z, at.yaw, at.pitch, at.fy]), true), shown: at, from: at, to: at, rests: () => null, clear() {}, push() {} };
      undo.push(() => A.remove(name));
    }
  };
  /** Paint where a paintball fight left it: [across, down (0 to 1 of the picture), colour, size (m)], on whatever is seen there. */
  S.paint = (list) => {
    const { splats, ray } = B.effects, Colour = scene.fog.color.constructor;
    const drawn = (o) => {
      for (let k = o; k; k = k.parent) if (!k.visible || k.userData.ignoreRay) return false;
      return o.material?.visible !== false && !!o.material?.colorWrite;
    };
    aim();
    for (const [across, down, colour, size = 0.35] of list) {
      ray.setFromCamera({ x: across * 2 - 1, y: 1 - down * 2 }, eye);
      ray.far = 60;
      const hit = ray.intersectObjects(scene.children, true).find((h) => h.face && drawn(h.object));
      if (!hit) continue;
      const turn = hit.object.matrixWorld.clone();
      if (hit.instanceId !== undefined) {
        const own = turn.clone();
        hit.object.getMatrixAt(hit.instanceId, own);
        turn.multiply(own);
      }
      const out = hit.face.normal.clone().transformDirection(turn);
      if (out.dot(ray.ray.direction) > 0) out.negate();
      let who = hit.object;
      while (who && who.userData.player === undefined) who = who.parent;
      if (who) splats.stick(hit.point, out, who, new Colour(colour), size * 0.6);
      else splats.add(hit.point, out, new Colour(colour), size, undefined, ray.ray.direction);
    }
  };
  /** Nothing new has come in for a while: models, pictures, shaders, files. */
  let was = '', since = 0;
  S.calm = () => {
    const i = renderer.info, now = [i.memory.geometries, i.memory.textures, i.programs.length, performance.getEntriesByType('resource').length].join();
    if (now !== was) (was = now), (since = performance.now());
    return performance.now() - since;
  };
  /** Somebody walks right before the lens, within 3 m of it. */
  S.inFront = () => {
    const e = eye.matrixWorld.elements, [x, y, z] = S.pose.from;
    return !S.empty && B.villagers.order.some((v) => v.speed > 0.2 && y > v.y - 0.5 && y < v.y + 2.5 && Math.hypot(v.x - x, v.z - z) < 3 && (x - v.x) * e[8] + (z - v.z) * e[10] > -0.5);
  };
}

const t0 = Date.now();
const say = (...a) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s`, ...a);
const out = o.install ? ROOT : resolve(o.out || mkdtempSync(join(tmpdir(), 'briel-stills-')));
let dist = o.dist && resolve(o.dist), made = '';
if (!o.url && !dist) {
  dist = made = mkdtempSync(join(tmpdir(), 'briel-stills-build-'));
  build(dist.replaceAll('\\', '/'));
  say('test build made');
}
const server = o.url ? null : await serve(dist, Number(o.serve));
const url = o.url || `http://localhost:${o.serve}/`;
let b = null, failed = 0;
/** A new browser: at this size its memory keeps growing, so every `--fresh` pictures get one of their own. */
const browser = async () => {
  b?.close();
  if (b) await b.sleep(3000);
  b = await launch({ port: Number(o.port), width: 1280, height: 860 });
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await b.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `for (const [k, v] of Object.entries({ graphics: ${JSON.stringify(o.quality)}, spawn: 'church', steps: 'done', lang: 'en', playMode: 'explore', feedback: 'later' })) localStorage.setItem('briel.' + k, v);
      window.stillErrors = []; addEventListener('error', (e) => stillErrors.push(String(e.message))); addEventListener('unhandledrejection', (e) => stillErrors.push(String(e.reason?.message ?? e.reason)));`,
  });
};
try {
  let mood = '', day = null, play = '', taken = 0;
  /** The game opened on a date (it places the sun, and dresses the village, as it starts), ready for pictures. A browser that
   *  never answers, as now and then on a busy PC: once `again`, with a new one. */
  const open = async (date, again = true) => {
    if (day !== null) await errors();
    try {
      if (!b || taken >= Number(o.fresh)) await browser(), (taken = 0);
      await startGame(b, date ? `${url}?day=${date}` : url, { village: true, noAsk: true });
      await b.waitFor('!!window.briel', 60000);
    } catch (e) {
      if (!again) throw e;
      say(`once more with a new browser: ${e.message}`);
      (day = null), (taken = Infinity);
      await new Promise((r) => setTimeout(r, 5000)); // the port free again
      return open(date, false);
    }
    // Only this script picks the weather from here.
    await b.evaluate(`briel.three.holdQuality(true); (${inPage.toString()})(); (() => { const w = briel.three.weather; still.mood = w.setSolo.bind(w); w.setSolo = () => {}; })(); true`, false);
    await b.sleep(3000);
    await b.evaluate('(() => { const g = briel.world.groundAt(545, -752, 3, 0).y; briel.teleport(545, -752, g + 0.05, 0, 0); return 1; })()', false); // down: no parachute in the pictures
    (day = date), (mood = ''), (play = 'explore');
    say(`in the game${date && ` on ${date}`} (${await b.evaluate('briel.three.quality()')})`);
  };
  const errors = async () => {
    const seen = await b.evaluate('stillErrors.slice(0, 5)', false);
    if (seen.length) say('errors in the page:', seen.join(' | ').slice(0, 600));
  };
  // By date (each its own start), then in the order that changes the weather least; views asked by name in the order asked.
  const order = ['sunny', 'overcast', 'rain', 'snow', 'dusk', 'night', 'nightrain'];
  const key = (v) => `${v.day ?? ''}|${o._.length ? 0 : order.indexOf(v.mood ?? 'sunny')}`;
  const queue = [...wanted].sort((a, c) => (key(a) < key(c) ? -1 : key(a) > key(c) ? 1 : 0));
  for (const [i, asked] of queue.entries()) {
    if (Number(o.minutes) && Date.now() - t0 > Number(o.minutes) * 60000) {
      say(`stopped after ${o.minutes} minutes, not taken: ${queue.slice(i).map((v) => `${v.set}/${v.name}`).join(' ')}`);
      break;
    }
    if ((asked.day ?? '') !== day || taken >= Number(o.fresh)) await open(asked.day ?? '');
    if (asked.room && !(await b.evaluate(`(() => { try { return ${ROOMS[asked.room].floor}; } catch { return null; } })()`, false))) {
      say(`${asked.name}: this build has no ${asked.room}`);
      failed++;
      continue;
    }
    const v = asked.room ? placed(asked, await b.evaluate(ROOMS[asked.room].floor, false)) : asked;
    const [x, z, up, how] = v.at;
    await b.evaluate(`(() => {
      const g = ${how === 'y' ? 0 : `briel.world.groundAt(${x}, ${z}, ${v.under ?? 60}, 0).y`};
      const from = [${x}, g + ${up}, ${z}], fov = ${v.fov ?? 45}, w = ${files(v)[0][1]}, h = ${files(v)[0][2]};
      let to = ${v.look ? JSON.stringify(v.look) : `[from[0] - Math.sin(${v.yaw}) * Math.cos(${v.pitch ?? 0}) * 10, from[1] + Math.sin(${v.pitch ?? 0}) * 10, from[2] - Math.cos(${v.yaw}) * Math.cos(${v.pitch ?? 0}) * 10]`};
      let yaw = Math.atan2(-(to[0] - from[0]), -(to[2] - from[2])), pitch = Math.atan2(to[1] - from[1], Math.hypot(to[0] - from[0], to[2] - from[2]));
      // What is looked at stands \`aside\` across and \`rise\` down the picture: the camera turned past it.
      const half = Math.tan((fov * Math.PI) / 360);
      yaw += Math.atan((2 * ${v.aside ?? 0.5} - 1) * (w / h) * half);
      pitch += Math.atan((2 * ${v.rise ?? 0.5} - 1) * half);
      to = [from[0] - Math.sin(yaw) * Math.cos(pitch) * 10, from[1] + Math.sin(pitch) * 10, from[2] - Math.cos(yaw) * Math.cos(pitch) * 10];
      clearInterval(still.hold);
      const me = ${JSON.stringify(v.me ?? null)}, p = briel.player;
      still.pose = { from, to, fov, aspect: w / h, roll: ${v.roll ?? 0} };
      briel.avatars.showNames = false;
      if (briel.footCam.third !== !!me) briel.footCam.press(false);
      still.put = () => {
        p.flying = false;
        briel.teleport(me.x, me.z, (me.y ?? briel.world.groundAt(me.x, me.z, 60, 0).y) + (me.h ?? 0.02), me.yaw ?? 0, me.pitch ?? 0);
      };
      if (me) still.put();
      else {
        // Yourself unseen where the camera is; \`js\` may send you elsewhere first (still.go) and back (still.stay).
        still.stay = () => {
          clearInterval(still.hold);
          briel.teleport(from[0], from[2], from[1] - 1.65, yaw, pitch);
          still.hold = setInterval(() => {
            // Just begun, the game may take up its setting (seen from behind) only now: the camera would hang in your own head.
            if (briel.footCam.third) briel.footCam.press(false);
            p.place(from[0], from[2], from[1] - 1.65, yaw, pitch);
            p.flying = true;
          }, 5);
        };
        still.stay();
      }
      still.keep = ${JSON.stringify(v.keep ?? [])};
      still.empty = ${!!v.empty};
      still.noCars = ${!!v.calm};
      still.expose = ${Number(v.expose ?? 1)};
      still.people(${JSON.stringify(v.cast ?? [])});
      return 1;
    })()`, false);
    if ((v.play ?? 'explore') !== play) {
      play = v.play ?? 'explore';
      await b.evaluate(`[...document.querySelectorAll('[data-play="${play}"]')].at(-1).click(); 1`, false); // the menu's own button
    }
    if ((v.mood ?? 'sunny') !== mood) {
      mood = v.mood ?? 'sunny';
      await b.evaluate(`still.mood(${JSON.stringify(mood)}); 1`, false);
      await b.sleep(17000); // a mood picked by hand blends in (world/weather.ts)
      if ((await b.evaluate('briel.three.weather.state().chosen', false)) !== mood) {
        say(`${v.name}: this build has no weather called ${mood}`);
        (mood = ''), failed++;
        continue;
      }
    }
    // Wet ground and snow lying as the view asks, not whatever the last rain left.
    await b.evaluate(`Object.assign(briel.three.weather, { ${/rain/.test(mood) ? '' : `wet: ${v.wet ?? 0}, `}lying: ${v.snow ?? (mood === 'snow' ? 1 : 0)} }); 1`, false);
    if (v.js) await b.evaluate(`(async () => { ${v.js}\n })()`).catch((e) => (failed++, say(`${v.name}: its js failed: ${String(e.message ?? e).slice(0, 200)}`)));
    const least = Date.now() + (v.wait ?? 5) * 1000, most = least + (o.draft ? 5000 : 20000);
    while (Date.now() < least || ((await b.evaluate('still.calm()', false)) < 2500 && Date.now() < most)) await b.sleep(250);
    if (v.clock !== undefined) {
      await b.evaluate(`briel.villagers.setClock(${v.clock * 1000}); 1`, false);
      await b.sleep(1800); // those who weren't there fade in
    }
    if (v.me && !v.js) {
      await b.evaluate('still.put(); 1', false); // again, now that what stands there is in: a rope bridge comes late
      await b.sleep(900);
    }
    taken++;
    if (v.until) await b.waitFor(v.until, 30000).catch(() => say(`${v.name}: ${v.until} never held`));
    for (let i = 0; i < 40 && (await b.evaluate('still.inFront()', false)); i++) await b.sleep(400); // until they are past
    try {
      const sizes = o.draft ? [[v.set === 'slides' ? 1280 : files(v)[0][1], v.set === 'slides' ? 720 : files(v)[0][2], 400]] : files(v).map(([, w, h, kb]) => [w, h, kb]);
      const made = await b.evaluate(`still.shoot(${JSON.stringify({ sizes, scale: o.draft ? 1 : Number(v.scale ?? o.scale), samples: o.draft ? 2 : Number(v.samples ?? o.samples), png: o.png })})`);
      for (const [i, m] of made.entries()) {
        const file = join(out, o.draft ? `${v.set}-${v.name}.webp` : files(v)[i][0]);
        mkdirSync(join(file, '..'), { recursive: true });
        writeFileSync(file, Buffer.from(m.webp, 'base64'));
        if (m.png) writeFileSync(file.replace(/webp$/, 'png'), Buffer.from(m.png, 'base64'));
        say(`${v.set}/${v.name} ${m.w} x ${m.h}: ${Math.round((m.webp.length * 3) / 4 / 1024)} KB (quality ${m.q})`);
      }
    } catch (e) {
      failed++;
      say(`${v.name} FAILED: ${String(e.message ?? e).slice(0, 300)}`);
    }
    await b.evaluate(`(async () => { ${v.undo ?? ''}; await still.after(); })()`).catch((e) => (failed++, say(`${v.name}: not all put back: ${String(e.message ?? e).slice(0, 200)}`)));
  }
  await errors();
  say(`done: ${out}`);
} finally {
  b?.close();
  server?.close();
  server?.closeAllConnections();
  if (made) rmSync(made, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
