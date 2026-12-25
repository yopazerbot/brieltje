// Which files the game fetches on every computer, whatever was chosen: written to web/src/early.json, from which the build
// tells the start screen what it can have fetched while the player still chooses (web/vite.config.ts early, web/src/early.ts).
// Starts the game on Low, Medium and High in turn, on a finished build served by web/server.mjs or any plain file server, and
// takes what all three asked for on the way to play: `files` (web/public) in the order they were asked for, `chunks` by their
// names. `fine`: what only Medium and High ask for. Each start has a date of its own, four months apart, so what belongs to
// a season (Santa, the winter sun's sky) stays out. Small ones do too: they come along in one go anyway.
//
//   node tools/dev/early_files.mjs --url http://localhost:8505/ [--port 9950] [--least 60] [--out web/src/early.json]
//
// Run it again after a change to what the start loads (a file that is gone fails web/src/early.test.mjs).
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, options } from './cdp.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const o = options({ url: 'http://localhost:8080/', port: '9950', least: '60', out: resolve(ROOT, 'web/src/early.json') });
const LEAST = Number(o.least) * 1000;
/** The start screen's own, the pages' fonts, and what the server answers. */
const NOT = /^\/(start|things|fonts|api)\//;

async function asked(quality, port, days) {
  const b = await launch({ port, width: 1536, height: 883 });
  try {
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const D = Date, off = ${days * 864e5}; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } }; } performance.setResourceTimingBufferSize(5000); localStorage.setItem('briel.look', 'b0s3o0c4'); localStorage.setItem('briel.graphics', '${quality}');` });
    await b.send('Page.navigate', { url: o.url });
    await b.waitFor("!!document.querySelector('#overlay:not(.hidden)')", 60000);
    await b.evaluate("document.getElementById('guest-go').click()", false);
    await b.sleep(300);
    await b.evaluate("document.querySelector('#mp-choice [data-mp=solo]').click()", false);
    await b.sleep(300);
    await b.evaluate("document.getElementById('choose-kbm').click()", false);
    await b.waitFor("document.getElementById('overlay').classList.contains('hidden')", 180000);
    return await b.evaluate("performance.getEntriesByType('resource').map((e) => [e.name, e.encodedBodySize, e.startTime])");
  } finally {
    b.close();
  }
}

const origin = new URL(o.url).origin;
const runs = [];
for (const [i, q] of ['low', 'medium', 'high'].entries()) {
  const seen = new Map();
  for (const [name, size, at] of await asked(q, Number(o.port) + i, i * 120)) {
    if (!name.startsWith(origin)) continue;
    const path = new URL(name).pathname;
    if (NOT.test(path) || size < LEAST) continue;
    const chunk = path.match(/^\/assets\/(.+)\.[\w-]{8}\.js$/);
    seen.set(chunk ? chunk[1] : path, { chunk: !!chunk, at, size });
  }
  console.log(q, seen.size, 'files');
  runs.push(seen);
}
const [low, medium, high] = runs;
const order = (keys) => keys.sort((a, b) => medium.get(a).at - medium.get(b).at);
const all = order([...medium.keys()].filter((k) => low.has(k) && high.has(k)));
const fine = order([...medium.keys()].filter((k) => !low.has(k) && high.has(k)));
const files = (keys) => keys.filter((k) => !medium.get(k).chunk && k.startsWith('/') && !k.startsWith('/assets/') && existsSync(resolve(ROOT, 'web/public', `.${k}`)));
const chunks = (keys) => keys.filter((k) => medium.get(k).chunk);
const list = { files: files(all), fine: files(fine), chunks: chunks([...all, ...fine]) };
writeFileSync(o.out, `${JSON.stringify(list, null, 1)}\n`);
const mb = (keys) => (keys.reduce((s, k) => s + medium.get(k).size, 0) / 1e6).toFixed(1);
console.log(`${o.out}: ${list.files.length} files (${mb(list.files)} MB as this server sends them), ${list.fine.length} more for Medium and up (${mb(list.fine)} MB), ${list.chunks.length} chunks`);
