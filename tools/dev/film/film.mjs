// Films the game: shots on a smooth camera way, one picture at a time, as an offline renderer does it. The page has a clock of
// our own (clock.mjs), so the film is perfectly even at any number of pictures a second, however long the PC takes over one.
// Each picture is the game drawn several times, spread over the time a film camera's shutter is open, each a part of a pixel
// aside, on Ultra and larger than the film: what moves is blurred as a lens blurs it, and edges are smooth.
//
//   node tools/dev/film/film.mjs shots.json                    every shot, finished: <out>/<name>.mp4 (a master for the cut)
//   node tools/dev/film/film.mjs shots.json nave tower --draft two of them, half the size, one drawing a picture
//   node tools/dev/film/film.mjs shots.json --look             no film: does a camera go through a wall, or jerk?
//   node tools/dev/film/film.mjs shots.json --at 0,0.5,1       no film: the picture at the start, halfway and at the end
//   … --at 0,0.5,1 --whole nave  pictures of all of them, but this one finished: a test shot and a first look in one go
//   … --missing --most 330     only what is not there yet, and nothing new begun after 330 s (it ends with 3: run it again)
//   … --live 300               after that, for 300 s, every shot that is changed in shots.json at once again: to find a way by looking
//
// shots.json: { size: [1920, 1080], fps: 60, shots: [shot, …] }. A shot (all but `name`, `seconds` and `keys` may be left out):
//
//   name, seconds
//   keys, ease, soft, sway    the camera's way (path.mjs): [{ at: [x, y, z], look: [x, y, z], lens: 28 }, …]
//   ride     [x, y, z]: the keys' places are from there, and from you once the shot's js calls stage.rides() (me.mjs)
//   room     church, cafe or sparrenhof: all places are then [along, up from the floor, across] in it (stage.mjs ROOMS)
//   base     'ground': heights are over the ground at the first key; a number: over that height
//   day      the date (and time) in the page, '2027-02-20T19:30': the sun's height, the leaves, what hangs in the streets.
//            A new day opens the game again
//   mood     sunny, overcast, rain, snow, dusk, night, nightrain. wet, snow: how wet the ground is, how much of it lies (0 to 1)
//   clouds   [x, y]: which clouds are over it (km, 0 to 40). Without it every page has others
//   evening  instead of a mood: how far the evening is, 0 the golden hour, 1 the blue hour with the lamps on, 2 the night;
//            [[0, 0.4], [3, 2]]: night falls during the shot
//   play     explore (no gun), paintball or action: which way of playing the page has (opens the game again)
//   look     how you look yourself, where you are in the picture (me.mjs): 'b1s1o1c5h2' (opens the game again)
//   spawn    where the page starts ('church'); near the shot, it has less to fetch
//   expose   longer or shorter than the game's own exposure: 1.2, or [[0, 1], [3, 1.4]] over the shot
//   rate     the game's time against the film's: 0.5 is slow motion, 8 a time lapse, [[0, 1], [2, 0.25]] slows down
//   stop     the lens's opening (its f-number, 1.4 to 8): what is not in focus is blurred. focus: metres, or [[0, 2], [3, 6]] (else
//            what is looked at). It takes many moments: `moments` 32 and more
//   cast     people put there: [kind, x, z, facing ([x, z] or a yaw), clip, seconds into it, { palette slot: colour }, height]
//   clock    the villagers' clock (s): the same number brings the same people to the same places
//   empty    none of the villagers. traffic: false: no moving cars in the streets. keep: what else of the game's marks shows
//            (portals, pickups, …). names: false: the cafés' boards without their names
//   js       done before the shot, with `stage` (stage.mjs, props.mjs and me.mjs: stage.people, stage.heli, stage.me, …) and `briel`
//   before   the same, before the weather is set. cues: [{ t: 1.5, js: '…' }] during it
//   part     only from here to there of it, [2.5, 5.7] (s): the same way filmed in four seasons, each its quarter
//   seed     the page's chance starts from here (7): the same shot is the same each time
//   near     metres the camera keeps from everything (--look; 0.22). calm: what it may do more than CALM allows (path.mjs)
//
// The master is nearly lossless (4:4:4, bt709): cut.mjs makes the film to give away. Run it with nothing else heavy on the chip.
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, localOnly, options, startGame } from '../cdp.mjs';
import { ownClock } from './clock.mjs';
import { jumps } from './jumps.mjs';
import { cameraWay, motion } from './path.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const SHARED = resolve(HERE, '../../../web/shared');
const o = options({
  dist: '', url: '', out: '', port: '9345', serve: '8795', quality: 'ultra', ffmpeg: 'ffmpeg', opening: '',
  size: '', fps: '', moments: '8', shutter: '0.5', scale: '1.5', samples: '', grain: '0.8', at: '', each: '6', crf: '9',
  draft: false, look: false, keep: false, live: '0', whole: '', missing: false, most: '0',
});
const [file, ...names] = o._;
if (!file) throw new Error('which shots? node tools/dev/film/film.mjs shots.json [name …]');
const listed = () => JSON.parse(readFileSync(file, 'utf8'));
const list = listed(), whole = (l) => l.shots.map((s) => ({ ...l.all, ...s }));
for (const n of names) if (!list.shots.some((s) => s.name === n)) throw new Error(`no shot called ${n} in ${file}`);
const shots = whole(list).filter((s) => (names.length ? names.includes(s.name) : !s.off));
const [W0, H0] = o.size ? o.size.split('x').map(Number) : list.size ?? [1920, 1080];
const even = (v) => Math.round(v / 2) * 2;
const small = o.draft || o.look ? 0.5 : 1;
const how = {
  W: even(W0 * small), H: even(H0 * small), fps: Number(o.fps) || (o.draft ? 30 : list.fps ?? 60), draft: o.draft || o.look,
  moments: o.draft ? 1 : Number(o.moments), shutter: Number(o.shutter), scale: o.draft || o.look ? 1 : Number(o.scale), grain: Number(o.grain),
  samples: o.samples === '' ? undefined : Number(o.samples),
};
const finished = new Set(o.whole ? o.whole.split(',') : []), [W1, H1] = list.size ?? [W0, H0];
const full = { ...how, W: even(W1), H: even(H1) };
const t0 = Date.now();
const say = (...a) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s`, ...a);

// First what can be said without the game: a way that is not calm. A shot may allow itself more ({ calm: { speed: 12 } }).
const calmly = (s) => {
  const m = motion(cameraWay(s), { speed: 1.6, gain: 1.6, turn: 26, turnGain: 34, ...s.calm });
  say(`${s.name}: ${s.seconds} s, at most ${m.speed} m/s and ${m.turn} degrees/s${m.trouble.length ? `; NOT CALM: ${m.trouble.map((t) => `${t.what} ${t.value} at ${t.t} s (limit ${t.limit})`).join(', ')}` : ''}`);
};
shots.forEach(calmly);

const out = resolve(o.out || '.');
mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
/** Where the pictures coming in go: a stream for one name at a time. */
let taking = null;
/**
 * The build's files, this folder's own scripts under /film/, and the pictures the page sends back, on this computer only. The
 * page may be another server's of this computer (--url: a game's server with its homes), so ours says anyone may read it.
 */
function serve(dir, port) {
  const server = createServer((q, r) => {
    const path = decodeURIComponent(q.url.split('?')[0]);
    const free = { 'access-control-allow-origin': '*', 'access-control-allow-private-network': 'true' };
    if (q.method === 'OPTIONS') return void r.writeHead(204, { ...free, 'access-control-allow-headers': '*' }).end();
    if (path === '/film/picture' && q.method === 'POST') {
      const to = taking;
      if (!to) return void r.writeHead(409, free).end();
      q.pipe(to, { end: false });
      q.on('end', () => r.writeHead(204, free).end());
      q.on('error', () => r.destroy());
      return;
    }
    const shared = path.startsWith('/film/shared/'), own = path.startsWith('/film/'); // shared: the game's own rules, for where its track and its fences are
    let p = normalize(own ? path.slice(shared ? 13 : 6) : path).replace(/^([/\\])+/, '');
    if (!p || /[/\\]$/.test(p)) p += 'index.html';
    const root = shared ? SHARED : own ? HERE : resolve(dir || '.'), f = resolve(root, p);
    try {
      if (!f.startsWith(resolve(root) + sep) || (own && extname(f) !== '.mjs') || (!own && !dir)) throw new Error('not here');
      const s = statSync(f);
      r.writeHead(200, { ...free, 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'content-length': s.size, 'cache-control': own ? 'no-store' : 'max-age=600' });
      createReadStream(f).pipe(r);
    } catch {
      r.writeHead(path.startsWith('/api') ? 401 : 404, { ...free, 'content-type': 'application/json' });
      r.end('{}');
    }
  });
  return new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', () => done(server)));
}

/** ffmpeg fed with bare pictures: { stdin, done } */
function encoder(args, how) {
  const p = spawn(o.ffmpeg, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${how.W}x${how.H}`, '-r', String(how.fps), '-i', '-', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  p.stdin.on('error', () => {});
  return { stdin: p.stdin, done: new Promise((ok, no) => p.once('error', no).once('close', (c) => (c ? no(new Error(`ffmpeg ended with ${c}`)) : ok()))) };
}
const TO709 = 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int';
const TAGS = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];
const master = (f, how) => encoder(['-vf', `${TO709},format=${o.draft ? 'yuv420p' : 'yuv444p'},setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709`, ...TAGS, '-c:v', 'libx264', '-preset', o.draft ? 'veryfast' : 'fast', '-crf', o.draft ? '20' : o.crf, '-threads', '6', '-movflags', '+faststart', f], how);
const pictures = (f, how) => encoder(['-q:v', '2', '-pix_fmt', 'yuvj444p', f], how);

const server = await serve(o.dist, Number(o.serve));
const mine = `http://localhost:${o.serve}`;
const url = o.url ? localOnly(o.url, '--url') : `${mine}/`;
if (!o.url && !existsSync(join(resolve(o.dist || '.'), 'index.html'))) throw new Error('--dist: a test build of the page (with window.briel), or --url: where one runs');
/** Another way in than the plain start (a home behind its code): a module with `export default async (b, url, day) => {}` that leaves the game running. */
const opening = o.opening ? (await import(pathToFileURL(resolve(o.opening)).href)).default : null;

let b = null, opened = null, filmed = 0, failed = 0;
async function open(shot) {
  b?.close();
  if (b) await new Promise((r) => setTimeout(r, 1500));
  for (let i = 0; ; i++) {
    try {
      b = await launch({ port: Number(o.port) + i, width: 1280, height: 860, extra: ['--hide-scrollbars'] });
      break;
    } catch (e) {
      if (i === 2) throw e; // a busy PC may take longer than launch waits: twice more, each on a port of its own
      say(`${e.message}: once more`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  await b.send('Page.setBypassCSP', { enabled: true });
  const page = finished.size ? full : how;
  await b.send('Emulation.setDeviceMetricsOverride', { width: page.W, height: page.H, deviceScaleFactor: 1, mobile: false });
  const keep = { graphics: o.quality, auto: 'off', spawn: shot.spawn ?? 'church', steps: 'done', lang: 'nl', playMode: shot.play ?? 'explore', feedback: 'later', ...(shot.look ? { look: shot.look } : {}) };
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.filmClock = (${ownClock.toString()})(window, ${JSON.stringify({ day: shot.day ?? null })}); for (const [k, v] of Object.entries(${JSON.stringify(keep)})) try { localStorage.setItem('briel.' + k, v); } catch {}` });
  if (opening) await opening(b, url, shot);
  else await startGame(b, url, { village: true, noAsk: true });
  await b.waitFor("!!window.briel && briel.village() === 'ready'", 240000);
  await b.evaluate('(() => { const p = briel.player, g = briel.world.groundAt(p.x, p.z, 60, 0).y; briel.teleport(p.x, p.z, g + 0.05, 0, 0); return 1; })()', false); // no parachute
  await b.waitFor('!briel.three.hidden || (!briel.three.hidden.off && briel.three.hidden.roofed !== false)', 60000).catch(() => {});
  await b.evaluate(`import('${mine}/film/stage.mjs').then(() => 1)`);
  opened = keyOf(shot);
  filmed = 0;
  say(`in the game (${await b.evaluate('briel.three.quality()')}${shot.day ? `, ${shot.day}` : ''})`);
}
/** How much of a shot the list's own cut shows (cut.mjs): the rest of it is not filmed. */
const used = (s) => {
  if (s.part || !list.cuts) return s.part ?? [0, s.seconds];
  const u = list.unit ?? 1, end = Math.max(0, ...list.cuts.map((c, i) => (c.shot === s.name ? (c.from ?? 0) + (c.for + (list.cuts[i + 1]?.over ?? 0)) * u : 0)));
  return [0, end ? Math.min(s.seconds, end + 2 / how.fps) : s.seconds];
};
const keyOf = (s) => [s.day ?? '', s.play ?? '', s.spawn ?? '', s.look ?? ''].join('|');
const keys = shots.map(keyOf), queue = [...shots].sort((a, c) => keys.indexOf(keyOf(a)) - keys.indexOf(keyOf(c))); // what needs the same page, together
/** One shot filmed, or looked over. */
async function take(shot) {
  if (!b || opened !== keyOf(shot) || filmed >= Number(o.each)) await open(shot); // the page keeps growing: a new one every few shots
  filmed++;
  if (o.look) {
    const r = await b.evaluate(`film.look(${JSON.stringify(shot)}, ${JSON.stringify(how)})`);
    say(`${shot.name}: nearest thing ${r.nearest} m${r.trouble.length ? `; TROUBLE: ${r.trouble.map(([t, what]) => `${t} s ${what}`).join(', ')}` : '; clear'}${r.errors.length ? ` | errors: ${r.errors.join(' | ')}` : ''}`);
    if (r.trouble.length) failed++;
    return;
  }
  const [from, until] = used(shot), own = finished.has(shot.name) ? full : how;
  const only = o.at && own === how ? o.at.split(',').map((k) => from + Number(k) * (until - from - 1 / how.fps)) : null;
  const f = join(out, only ? `${shot.name}-%02d.jpg` : `${shot.name}.going.mp4`), there = join(out, `${shot.name}.mp4`);
  const e = only ? pictures(f, own) : master(f, own);
  const walls = shot.ride ? [] : await b.evaluate(`film.clear(${JSON.stringify(shot)})`, false); // one that rides along has its places from who it follows
  if (walls.length) say(`${shot.name}: TROUBLE: ${walls.map(([t, what]) => `${t} s ${what}`).join(', ').slice(0, 400)}`);
  taking = e.stdin;
  await b.evaluate(`void film.roll(${JSON.stringify({ ...shot, part: [from, until] })}, ${JSON.stringify({ ...own, only, to: `${mine}/film/picture?of=${encodeURIComponent(shot.name)}` })}); 1`, false);
  let said = Date.now(), s;
  for (;;) {
    await b.sleep(400);
    s = await b.evaluate('film.state', false);
    if (s.stage === 'done' || s.stage === 'failed') break;
    if (Date.now() - said > 20000) (said = Date.now()), say(`${shot.name}: ${s.stage} ${s.done} of ${s.of}`);
  }
  taking = null;
  e.stdin.end();
  await e.done.catch((x) => (s = { ...s, stage: 'failed', error: String(x) }));
  const errors = await b.evaluate('film.errors.slice(0, 4)', false);
  if (s.stage === 'failed') {
    failed++;
    say(`${shot.name} FAILED: ${s.error}`);
    if (!only) rmSync(f, { force: true });
  } else if (!only) renameSync(f, there);
  if (s.stage !== 'failed') say(`${shot.name}: ${s.done} pictures of ${own.W} x ${own.H} (ready in ${Math.round(s.dressed / 1000)} s, filmed in ${Math.round(s.rolled / 1000)} s, ${Math.round(s.rolled / s.done)} ms each)${only ? '' : `, ${(statSync(there).size / 1e6).toFixed(1)} MB`}`);
  if (errors.length) say(`errors in the page: ${errors.join(' | ').slice(0, 500)}`);
  const leaps = s.stage === 'failed' || only ? [] : await jumps(there, o.ffmpeg);
  if (leaps.length) say(`${shot.name}: IT JUMPS at ${leaps.map(([t, by]) => `${t.toFixed(2)} s (${by.toFixed(1)})`).join(', ')}: look at the pictures there`);
}
let left = 0; // not begun: there was no time for them
try {
  for (const shot of queue) {
    if (o.missing && existsSync(join(out, `${shot.name}.mp4`))) continue;
    if (Number(o.most) && Date.now() - t0 > Number(o.most) * 1000) left++;
    else await take(shot);
  }
  if (left) say(`${left} of the shots still to do`);
  // The list read again as it is changed, and what changed in it filmed again: a way is found by looking.
  const till = Date.now() + Number(o.live) * 1000, done = new Map(whole(list).map((s) => [s.name, JSON.stringify(s)])), stop = join(out, 'stop');
  rmSync(stop, { force: true });
  if (Number(o.live)) say(`live for ${o.live} s: change ${file}, or make ${stop}`);
  while (Date.now() < till && !existsSync(stop)) {
    await new Promise((r) => setTimeout(r, 500));
    let now = [];
    try {
      now = whole(listed());
    } catch {} // half written
    for (const s of now) if (done.get(s.name) !== JSON.stringify(s)) (done.set(s.name, JSON.stringify(s)), calmly(s), await take(s));
  }
} catch (e) {
  failed++;
  say(`FAILED: ${String(e?.stack ?? e).slice(0, 900)}`);
  for (const l of (b?.logs ?? []).filter((x) => /error|exception/i.test(x)).slice(-4)) say(l.slice(0, 300));
} finally {
  if (o.keep && b) {
    writeFileSync(join(out, 'film.pid'), String(b.pid));
    say(`left open on port ${o.port} (pid ${b.pid}): stop it yourself`);
    await new Promise(() => {});
  }
  b?.close();
  server.close();
  server.closeAllConnections();
}
process.exit(failed ? 1 : left ? 3 : 0);
