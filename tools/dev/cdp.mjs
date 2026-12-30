// A small headless Chromium driver over the DevTools protocol, for checks on this PC (no Playwright library:
// only the Chromium that Playwright installed under %LOCALAPPDATA%\ms-playwright). Node 22+ (built-in WebSocket).
//
//   import { launch, startGame } from './cdp.mjs';
//   const b = await launch({ port: 9340 });
//   await startGame(b, 'http://localhost:5200/');           // through the start screen, until window.briel
//   console.log(await b.evaluate('briel.bench(60)'));
//   await b.screenshot('view.png');
//   b.close();                                              // stops Chromium and deletes its profile
//
// Each agent picks its own debugging port (--port), as for the dev server (AGENTS.md, "One PC, shared"). A port that
// already has a browser on it is refused, and every browser launched here is stopped when the script ends.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * What keeps Edge to itself: with an empty profile it signs in with the account Windows has and fetches that person's history, bookmarks
 * and extensions into it (seen on 29 Dec 2026). So a guest's window, no sync, no extensions, and no other host than the game's.
 */
const ALONE = ['--guest', '--disable-sync', '--disable-extensions', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1, EXCLUDE brieltje.be, EXCLUDE *.brieltje.be'];

/** The newest Playwright Chromium on this PC, or the browser in BRIEL_BROWSER (Edge's msedge.exe, say: always with an empty profile of its own). */
export function chromePath() {
  if (process.env.BRIEL_BROWSER) return process.env.BRIEL_BROWSER;
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = existsSync(root) ? readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : [];
  for (const d of dirs) {
    const exe = join(root, d, 'chrome-win64', 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error(`no Playwright Chromium under ${root}`);
}

/**
 * Start a headless Chromium and connect to its first page.
 * `swiftshader`: software rendering (Apple-like half-float overflow, see AGENTS.md); otherwise the real graphics chip.
 * `downloads`: a folder where the page's downloads land.
 */
/**
 * Profiles that earlier runs left behind: `close` removes its profile on a timer, which never fires when the script
 * ends right after it (most do), and a run stopped by a timeout never gets there. They held 253 GB on 5 Dec 2026.
 * At each launch, any over 6 hours old goes (another agent's browser in use keeps its own; a locked one is skipped).
 */
function sweepProfiles() {
  const cut = Date.now() - 6 * 3600 * 1000;
  for (const d of readdirSync(tmpdir())) {
    if (!d.startsWith('briel-cdp-')) continue;
    const dir = join(tmpdir(), d);
    try {
      if (statSync(dir).mtimeMs < cut) rmSync(dir, { recursive: true, force: true });
    } catch {
      // in use, or gone already
    }
  }
}

/**
 * The browsers this script launched and has not closed: stopped when the script ends, however it ends (a thrown
 * error, Ctrl+C, a timeout's kill), so none is left running on the shared PC.
 */
const live = new Set();
let exitHooked = false;
function hookExit() {
  if (exitHooked) return;
  exitHooked = true;
  process.on('exit', () => {
    for (const p of live) p.kill();
  });
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) {
    process.once(sig, () => process.exit(130)); // through 'exit' above
  }
}

/** Something already answers DevTools on `port`: another agent's browser, never to be driven or stopped by this one. */
async function portTaken(port) {
  try {
    await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}

export async function launch({ port = 9340, width = 1600, height = 900, swiftshader = false, extra = [], downloads } = {}) {
  if (await portTaken(port)) throw new Error(`port ${port} already has a browser on it (not launched here): pick another --port`);
  sweepProfiles();
  const profile = mkdtempSync(join(tmpdir(), 'briel-cdp-'));
  const gpu = swiftshader ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
  const args = [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, ...gpu, ...(/msedge/i.test(chromePath()) ? ALONE : []),
    '--no-first-run', '--no-default-browser-check', `--window-size=${width},${height}`, ...extra, 'about:blank',
  ];
  const proc = spawn(chromePath(), args, { stdio: 'ignore' });
  hookExit();
  live.add(proc);
  let exited = false;
  proc.once('exit', () => {
    exited = true;
    live.delete(proc);
  });
  let ws;
  for (let i = 0; i < 80 && !ws && !exited; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
      if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
    } catch {
      // not up yet
    }
    if (!ws) await new Promise((r) => setTimeout(r, 250));
  }
  if (!ws) {
    proc.kill();
    throw new Error(`Chromium did not answer on port ${port}`);
  }
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const waiting = new Map();
  const listeners = [];
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && waiting.has(msg.id)) {
      const { resolve, reject } = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method) for (const l of listeners) l(msg);
  });
  const ask = (method, params) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      waiting.set(n, { resolve, reject });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  /** A page that couldn't be opened (the PC's network changed at that moment, say) says so only in its answer: three more tries. */
  const send = async (method, params = {}) => {
    let r = await ask(method, params);
    for (let more = 3; method === 'Page.navigate' && r?.errorText && more > 0; more--) {
      console.log(`the page didn't open (${r.errorText}): again`);
      await new Promise((done) => setTimeout(done, 1500));
      r = await ask(method, params);
    }
    return r;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  if (downloads) await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  /** Console lines and uncaught errors, newest last. */
  const logs = [];
  listeners.push((m) => {
    if (m.method === 'Runtime.consoleAPICalled') logs.push(`${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (m.method === 'Runtime.exceptionThrown') logs.push(`exception: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  /** Run an expression in the page; promises are awaited; the value comes back as JSON. */
  const evaluate = async (expression, awaitPromise = true) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, timeout: 600000 });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  /** Wait until an expression is truthy in the page. */
  const waitFor = async (expression, ms = 120000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await evaluate(expression, false).catch(() => false)) return;
      await sleep(500);
    }
    const at = await evaluate("location.href.split('?')[0] + ', ' + document.readyState", false).catch((e) => `no answer: ${e.message}`);
    throw new Error(`timed out waiting for ${expression} (the page: ${at})`);
  };
  const screenshot = async (file) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(file, Buffer.from(r.data, 'base64'));
  };
  const close = () => {
    try {
      ws.close();
    } catch {
      // gone already
    }
    proc.kill();
    live.delete(proc);
    // The profile stays locked (EPERM, EBUSY on Windows) until the browser is quite gone: try again later, never throw.
    const remove = (tries) => {
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        if (tries > 1) setTimeout(() => remove(tries - 1), 1500).unref?.();
      }
    };
    setTimeout(() => remove(10), 1500).unref?.();
  };
  return { send, evaluate, waitFor, sleep, screenshot, close, logs, listeners, pid: proc.pid };
}

/**
 * Open the game and click through the start screen (a name, then keyboard and mouse, or touch with
 * `phone`), then wait for `window.briel` (dev server only). `village`: also wait until the village is in. `noAsk`: the
 * feedback card (ui/feedback.ts) held back for this page, as asked before, so it never covers a picture.
 */
export async function startGame(b, url, { phone = false, village = false, noAsk = false, look = 'b0s3o0c4' } = {}) {
  // A look chosen before, so the start screen does not ask for one after the start button (src/ui/lookStep.ts);
  // `look: null` for a first visit, which goes on past that step with the look it offers.
  if (look) await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { if (!localStorage.getItem('briel.look')) localStorage.setItem('briel.look', ${JSON.stringify(look)}); } catch {}` });
  if (phone) {
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await b.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  }
  if (noAsk) await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('briel.feedback', 'later'); } catch {}" });
  await b.send('Page.navigate', { url });
  const button = phone ? '#choose-touch' : '#choose-kbm';
  await b.waitFor(`!!document.querySelector('${button}')`);
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  await b.evaluate("(() => { const n = document.querySelector('#nick'); if (n && !n.value) { n.value = 'Check'; n.dispatchEvent(new Event('input', { bubbles: true })); } })()", false);
  await b.evaluate(`document.querySelector('${button}').click()`, false);
  await intoPlay(b);
  await b.waitFor('!!window.briel', 60000);
  // Play has begun once the start panel is gone (loading and the graphics test happen behind it).
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  if (village) await b.waitFor("briel.village() === 'ready'", 240000);
}

/**
 * On past what follows a start button (src/ui/startFlow.ts) until play has begun: your character, when the page asks for
 * it (`briel.look` not set), and on the way to the village the button that comes once it is there (a headless browser gets
 * that step only with ?wait in the address). `press(selector)`: a click, or the check's own tap or controller. Answers with
 * the buttons it pressed.
 */
export async function intoPlay(b, press = (sel) => b.evaluate(`document.querySelector('${sel}').click()`, false), most = 240000) {
  const pressed = [], pause = (ms) => new Promise((r) => setTimeout(r, ms)); // (a check may hand in a page of its own)
  const end = Date.now() + most;
  while (Date.now() < end) {
    const at = await b.evaluate(`(() => {
      if (document.getElementById('overlay').classList.contains('hidden')) return 'play';
      const id = { 4: 'look-go', 5: 'wait-go' }[document.getElementById('start-panel').dataset.step], e = id && document.getElementById(id);
      return e && !e.disabled && !e.matches('.hidden, .waiting, .loading, .pressed') ? '#' + id : '';
    })()`, false);
    if (at === 'play') return pressed;
    if (at) {
      await press(at);
      pressed.push(at);
      await pause(400);
    }
    await pause(200);
  }
  throw new Error(`play never began${pressed.length ? ` (after ${pressed.join(', ')})` : ''}`);
}

/**
 * The player looks out of their own eyes on this page (before it loads): for a check that aims from there, or looks for the gun
 * in the hand. Since 18 December 2026 a new player is filmed from behind (src/settings.ts), where the middle of the view is
 * not where the eyes look.
 */
export const ownEyes = (b) => b.send('Page.addScriptToEvaluateOnNewDocument', {
  source: "try { localStorage.setItem('briel.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('briel.settings') || '{}'), thirdPerson: false, views: 2 })); } catch {}",
});

/** Said by a player's page: he stands on the ground. */
export const LANDED = '!briel.player.chute && briel.player.feet - briel.world.groundAt(briel.player.x, briel.player.z, briel.player.feet, 0.8).y < 0.1';
/**
 * Waits until the players of these pages stand on the ground. A start in free play is a drop by parachute of some 20 s, and
 * nobody shoots from one: the server passes no shot on from there. So a check of two players that shoots waits for this first.
 */
export const landed = (...pages) => Promise.all(pages.map((b) => b.waitFor(LANDED, 60000)));
/**
 * Waits until these pages have come to the start place by a café (`it`: how the page hands it over). The trip there follows
 * the server's welcome; until then a page stands on the ground at the house, and the café's rooms can be drawn already. It
 * stands on the ground there too until the server's answer lifts it into its drop: walking off before that ends the drop
 * behind the houses. (With the drops switched off none comes: then on after a minute.) Only once the loading screen is
 * gone: behind it the start hangs you under a parachute for half a second, to have its shaders ready (main.ts), and a check
 * that took that for the drop walked off in the real one. `it` empty: no café, the start alone.
 */
export const arrived = (it, ...pages) => Promise.all(pages.map(async (b) => {
  if (it) await b.waitFor(`(() => { const a = ${it}?.cafe?.doors[0].panels[0].a; return !!a && Math.hypot(a[0] - briel.player.x, a[1] - briel.player.z) < 200; })()`, 180000);
  await b.waitFor("document.getElementById('overlay').classList.contains('hidden')", 180000);
  await b.waitFor('briel.player.chute !== null', 60000).catch(() => {});
}));

/**
 * Waiting by the game's own time: its loop counts at most 0.05 s a picture, so on a busy PC, with few pictures a second,
 * a check waits as long as the game needs, and on a calm one no longer than by the clock. `until(js, most)`: until the
 * expression holds, `most` s of it at the most; whether it did. `pass(s)`: just that long.
 */
export async function gameTime(b) {
  await b.evaluate(`(() => {
    let passed = 0, last = performance.now();
    const tick = (now) => { passed += Math.min(Math.max(0, now - last) / 1000, 0.05); last = now; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    window.__until = (test, most) => new Promise((done) => {
      const from = passed, look = () => (test() ? done(true) : passed - from > most ? done(false) : requestAnimationFrame(look));
      requestAnimationFrame(look);
    });
  })()`);
  const until = (js, most) => b.evaluate(`__until(() => !!(${js}), ${most})`);
  return { until, pass: (s) => until('false', s) };
}

/**
 * Stop unless `url` points at this computer (localhost, 127.0.0.1 or [::1]). For the checks that change a server's state
 * (log in as the admin, make or revoke a home's code, make accounts, join as players): they must never run against
 * brieltje.be or anyone else's server, whatever --api or --url they are given.
 */
export function localOnly(url, what = '--api') {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    // not a URL: refused below
  }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    console.error(`${what} must be this computer (localhost, 127.0.0.1 or [::1]), not ${host || String(url)}`);
    process.exit(2);
  }
  return url;
}

/** Read `--name value` and `--flag` options from process.argv. */
export function options(defaults) {
  const out = { ...defaults, _: [] };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) out._.push(a);
    else if (typeof defaults[a.slice(2)] === 'boolean') out[a.slice(2)] = true;
    else out[a.slice(2)] = argv[++i];
  }
  return out;
}
