// Makes the film to give away out of what film.mjs filmed: the shots one after the other (a hard cut, or one going over into
// the next), the words over them (titles.html, photographed picture by picture), the sound under them. One pass: the masters
// are nearly lossless, so only the film itself is pressed. h264, yuv420p, bt709, what every phone and television plays.
//
//   node tools/dev/film/cut.mjs cut.json --clips <film.mjs's folder> --sound sound.wav --out film.mp4 [--crf 16]
//   node tools/dev/film/cut.mjs cut.json --clips … --cover cover.jpg      only its cover (cut.json `cover`)
//   … --size 2560x1440                                                    larger than the list says: the words grow with it
//
// cut.json: { size: [1080, 1920], fps: 30, unit: 0.5, cuts: [{ shot, for: 4, from: 0, over: 0 }], words: [{ kind, at, until, … }], fade: [0, 0] }
//   unit    seconds in one of the numbers below (a beat of the music; 1: plain seconds)
//   cuts    each shot in its turn: `for` how long until the next begins, `from` where in it (s), `over` how long it takes to come
//           up through the one before (0: a hard cut), `clip` when its file has another name
//   words   what is said (titles.html): kind line, chip, veil, quiet or card, from `at` to `until`. {date}, {hour}, {place} are
//           read from the sign-up page (facts.mjs), so a film never tells an old hour
//   fade    how long it takes to come up from black and to go down to it
//   safe    [left, top, right, bottom]: words outside it are told of (what a phone's app draws over a film)
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, options } from '../cdp.mjs';
import { facts } from './facts.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const o = options({ clips: '.', sound: '', out: 'film.mp4', cover: '', ffmpeg: 'ffmpeg', ffprobe: '', port: '9346', crf: '16', preset: 'slow', maxrate: '', words: true, trial: false, size: '' });
const film = JSON.parse(readFileSync(o._[0], 'utf8'));
const [W0, H0] = film.size, [W, H] = o.size ? o.size.split('x').map(Number) : film.size, fps = film.fps, unit = film.unit ?? 1;

const fact = /\{(date|hour|place)\}/.test(JSON.stringify(film)) ? facts() : {};
const told = (v) => (typeof v === 'string' ? v.replace(/\{(\w+)\}/g, (all, k) => fact[k] ?? all) : Array.isArray(v) ? v.map(told) : v);
const words = (o.words ? (o.cover ? film.cover?.words : film.words) ?? [] : []).map((w) => ({ ...w, text: told(w.text), lines: told(w.lines), at: (w.at ?? 0) * unit, until: (w.until ?? 1) * unit }));

/** The page with the words on it, see-through. */
async function page() {
  const b = await launch({ port: Number(o.port), width: W0, height: H0, extra: ['--hide-scrollbars', '--force-device-scale-factor=1', '--allow-file-access-from-files'] });
  await b.send('Emulation.setDeviceMetricsOverride', { width: W0, height: H0, deviceScaleFactor: W / W0, mobile: false });
  await b.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await b.send('Page.navigate', { url: pathToFileURL(join(HERE, 'titles.html')).href });
  await b.waitFor('typeof window.seek === "function"');
  await b.evaluate(`say(${JSON.stringify(words)})`, false);
  await b.evaluate("Promise.all(['600 90px Fredoka', '500 40px \"Alegreya Sans\"', '800 40px \"Alegreya Sans\"'].map((f) => document.fonts.load(f))).then(() => Promise.all([...document.images].map((i) => i.decode()))).then(() => true)");
  const [l, t, r, d] = film.safe ?? [0, 0, W0, H0];
  for (const [text, x0, y0, x1, y1] of await b.evaluate('places()', false)) if (x0 < l || y0 < t || x1 > r || y1 > d) console.log(`"${text}" is not all in the safe part: ${x0}, ${y0} to ${x1}, ${y1} (${l}, ${t} to ${r}, ${d})`);
  let was = '', png = null; // most of the time the words only stand there: one picture of them does for all that time
  const shoot = async (seconds) => {
    const how = await b.evaluate(`seek(${seconds})`, false);
    if (how !== was) (was = how), (png = how ? Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64') : null);
    return png;
  };
  return { b, shoot };
}
const IN = 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuva444p';
const AS709 = 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709'; // on the pictures: ffmpeg goes by them, not by the tags asked for
const TAGS = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];
const run = (args) => { const r = spawnSync(o.ffmpeg, ['-v', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'], input: args.input, maxBuffer: 1 << 28 }); if (r.status) throw new Error(`ffmpeg ended with ${r.status}`); };

if (o.cover) {
  const c = film.cover, picture = resolve(o.clips, c.picture), p = await page();
  const png = await p.shoot(c.at === undefined ? 0.9 * unit : c.at * unit);
  p.b.close();
  const args = ['-i', picture, ...(png ? ['-f', 'image2pipe', '-c:v', 'png', '-i', '-'] : []), '-filter_complex', `[0:v]scale=${W}:${H}:flags=lanczos,format=gbrp[a];${png ? '[1:v]format=gbrap[w];[a][w]overlay=format=gbrp' : '[a]null'},format=yuvj444p`, '-frames:v', '1', '-q:v', '2', '-map_metadata', '-1', resolve(o.cover)];
  args.input = png ?? undefined;
  run(args);
  console.log(`${resolve(o.cover)}: ${(statSync(resolve(o.cover)).size / 1e3).toFixed(0)} kB`);
  process.exit(0);
}

// Each shot's part, in pictures. A shot that comes up through the one before needs that one to go on as long.
const at = (v) => Math.round(v * unit * fps);
let start = 0;
const cuts = film.cuts.map((c, i) => {
  const next = film.cuts[i + 1], over = i ? at(c.over ?? 0) : 0, tail = next ? at(next.over ?? 0) : 0, begins = at(start);
  start += c.for;
  const n = at(start) - begins + tail, file = join(resolve(o.clips), `${c.clip ?? c.shot}.mp4`), first = Math.round((c.from ?? 0) * fps);
  if (!existsSync(file)) throw new Error(`no such shot: ${file}`);
  const has = Number(spawnSync(o.ffprobe || o.ffmpeg.replace(/ffmpeg(\.exe)?$/, 'ffprobe$1'), ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=nb_frames', '-of', 'csv=p=0', file], { encoding: 'utf8' }).stdout.trim());
  if (has < first + n) throw new Error(`${c.shot} is too short: ${has} pictures, ${first + n} needed`);
  return { ...c, file, first, n, over, begins };
});
const total = at(start), seconds = total / fps;
const graph = [];
cuts.forEach((c, i) => graph.push(`[${i}:v]trim=start_frame=${c.first}:end_frame=${c.first + c.n},setpts=PTS-STARTPTS,scale=${W}:${H}:flags=lanczos,setsar=1,format=yuv444p,fps=${fps},settb=1/${fps * 512}[c${i}]`));
// Hard cuts are joined; a shot that comes up through the one before is laid over the end of what there is.
let film0 = 'c0';
for (let i = 1; i < cuts.length; i++) {
  const c = cuts[i];
  graph.push(c.over ? `[${film0}][c${i}]xfade=transition=fade:duration=${(c.over / fps).toFixed(5)}:offset=${(c.begins / fps).toFixed(5)},settb=1/${fps * 512}[j${i}]` : `[${film0}][c${i}]concat=n=2:v=1:a=0,fps=${fps},settb=1/${fps * 512}[j${i}]`);
  film0 = `j${i}`;
}
const [up = 0, down = 0] = (film.fade ?? []).map((v) => v * unit);
const fades = [up && `fade=t=in:st=0:d=${up}`, down && `fade=t=out:st=${(seconds - down).toFixed(3)}:d=${down}`].filter(Boolean);
const k = cuts.length;
graph.push(words.length ? `[${k}:v]${IN},setpts=PTS-STARTPTS[w];[${film0}][w]overlay=format=yuv444:shortest=0:eof_action=pass[t]` : `[${film0}]null[t]`);
graph.push(`[t]${fades.length ? `${fades.join(',')},` : ''}trim=end_frame=${total},scale=flags=lanczos+accurate_rnd,format=yuv420p,${AS709}[v]`);
const s = k + (words.length ? 1 : 0);
const args = ['-v', 'error', '-y', ...cuts.flatMap((c) => ['-i', c.file]), ...(words.length ? ['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-'] : []), ...(o.sound ? ['-i', resolve(o.sound)] : []),
  '-filter_complex', graph.join(';'), '-map', '[v]', ...(o.sound ? ['-map', `${s}:a`, '-c:a', 'aac', '-b:a', '256k', '-ar', '48000'] : []), '-t', seconds.toFixed(4),
  '-c:v', 'libx264', '-preset', o.trial ? 'veryfast' : o.preset, '-crf', o.trial ? '22' : o.crf, ...(o.maxrate ? ['-maxrate', o.maxrate, '-bufsize', `${parseFloat(o.maxrate) * 2}M`] : []), '-profile:v', 'high', '-bf', '2', '-g', String(fps * 2), '-threads', '10',
  ...TAGS, '-movflags', '+faststart', '-map_metadata', '-1', resolve(o.out)];
const p = words.length ? await page() : null, ff = spawn(o.ffmpeg, args, { stdio: ['pipe', 'inherit', 'inherit'] });
const closed = new Promise((r) => ff.once('close', r));
const ended = new Promise((ok, no) => ff.once('error', no).once('close', (c) => (c ? no(new Error(`ffmpeg ended with ${c}`)) : ok())));
ff.stdin.on('error', () => {});
try {
  if (p) {
    const empty = await p.b.evaluate(`(async () => { const c = new OffscreenCanvas(${W}, ${H}); c.getContext('2d'); const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (const v of b) t += String.fromCharCode(v); return btoa(t); })()`).then((t) => Buffer.from(t, 'base64'));
    for (let i = 0; i < total; i++) {
      const png = (await p.shoot(i / fps)) ?? empty;
      if (!ff.stdin.write(png)) await Promise.race([closed, new Promise((r) => ff.stdin.once('drain', r))]);
    }
  }
} finally {
  ff.stdin.end();
  p?.b.close();
}
await ended;
console.log(`${resolve(o.out)}: ${seconds.toFixed(2)} s, ${W} x ${H} at ${fps} a second, ${(statSync(resolve(o.out)).size / 1e6).toFixed(1)} MB, ${cuts.length} shots`);
