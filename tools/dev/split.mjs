// The split screen (/splitscreen), headless: fake Xbox controllers through the Gamepad API, the four steps walked,
// then each seat timed from Start until it plays (its start panel gone) and its village is in. Screenshots of the
// steps and of each seat's loading card (src/splitscreen/loadCard.ts) in every state it shows, and per seat the
// parts of its start as the page marks them (briel:ready, briel:warm, briel:play; see tools/dev/loadtime.mjs).
// Works on a production build (npm run build, then server.mjs on your own port): no window.briel needed.
//
//   node tools/dev/split.mjs http://localhost:8352 --players 4 --out <folder> [--port 9352] [--tag base-]
//        [--after 0]   seconds to watch the views after every seat plays (frames per seat, the heap)
//        [--stop]      press Stop twice at the end, as a player would
//        [--drop 3]    seat 3's session ended before its turn: its card shows the error, then "Try again" is pressed
//        [--padretry]  ... with that seat's controller (A) instead of the mouse
//
// The graphics chip is shared with other agents' browsers: compare runs of one session only, A, B, A, B (AGENTS.md).
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { launch, options } from './cdp.mjs';

const o = options({ players: '2', out: '.', port: '9352', tag: '', after: '0', stop: false, limit: '420', drop: '0', padretry: false });
const BASE = (o._[0] || 'http://localhost:5200').replace(/\/$/, '');
const N = Number(o.players);
const out = o.out;
mkdirSync(out, { recursive: true });
const name = (s) => `${out}/${o.tag}${N}p-${s}`;
const log = (...a) => {
  const s = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  console.log(s);
  appendFileSync(name('log.txt'), s + '\n');
};

const b = await launch({ port: Number(o.port), width: 1920, height: 1080 });
log('chrome pid', b.pid);
// The controllers: four standard pads on the top page; the seats read them from there (src/seat.ts gamepads).
const fake = `(() => {
  try { localStorage.setItem('briel.feedback', 'later'); } catch {}
  if (window.top !== window) {
    Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: function () { try { return window.top.__pads; } catch { return []; } } });
    return;
  }
  const mk = (i) => ({ id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', index: i, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null });
  window.__pads = [mk(0), mk(1), mk(2), mk(3)];
  Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: function () { return window.__pads; } });
  window.__press = (i, btn, ms = 150) => { const p = window.__pads[i]; p.buttons[btn] = { pressed: true, touched: true, value: 1 }; p.timestamp++; setTimeout(() => { p.buttons[btn] = { pressed: false, touched: false, value: 0 }; p.timestamp++; }, ms); };
  window.__msgs = [];
  window.__t0 = 0;
  addEventListener('message', (e) => { if (e.data && e.data.briel === 'seat') window.__msgs.push({ n: e.data.n, state: e.data.state, pct: e.data.pct, t: +((performance.now() - window.__t0) / 1000).toFixed(1) }); });
})()`;
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: fake });
await b.send('Performance.enable');
await b.send('Page.navigate', { url: `${BASE}/splitscreen/` });
await b.waitFor("!!document.querySelector('.count') && !document.getElementById('setup').hidden", 60000);
await b.sleep(1500);
await b.evaluate(`document.querySelector('[data-count="${N}"]').click()`, false);
await b.sleep(500);
// Each controller presses until its card lights up (a busy page can miss a short press).
for (let i = 0; i < N; i++) {
  for (let k = 0; k < 10 && (await b.evaluate('document.querySelectorAll("#pad-cards .seat.on").length', false)) <= i; k++) {
    await b.evaluate(`__press(${i}, 0)`, false);
    await b.sleep(400);
  }
}
await b.evaluate("document.querySelector('#step-2 [data-next]').click()", false);
await b.sleep(600);
// Names of this run's own: a name the server still holds from an earlier run would be refused.
const tagN = Math.random().toString(36).slice(2, 7);
await b.evaluate(`[...document.querySelectorAll('#name-cards input')].forEach((el, i) => { el.value = 'test-${tagN}-' + (i + 1); el.dispatchEvent(new Event('input', { bubbles: true })); })`, false);
await b.evaluate("document.getElementById('age').checked = true", false);
await b.evaluate("document.querySelector('#step-3 [data-next]').click()", false);
await b.sleep(600);
if (!(await b.evaluate("!document.getElementById('step-4').hidden", false))) throw new Error('step 4 not reached: ' + (await b.evaluate("[...document.querySelectorAll('.step')].filter((e) => !e.hidden).map((e) => e.id + ' ' + e.querySelector('.error:not([hidden])')?.textContent).join()", false)));

// Each seat: its frame's start panel, its bar, its marks (in the top page's clock), and the card over it.
const probe = `(() => [...document.querySelectorAll('#grid .cell')].map((cell, i) => {
  const f = cell.querySelector('iframe'); const card = cell.querySelector('.load-card');
  const r = { n: i + 1, card: card && !card.hidden ? card.dataset.state : null };
  if (!f) return r;
  try {
    const w = f.contentWindow, d = f.contentDocument;
    const p = d.getElementById('start-panel'); const s = p && getComputedStyle(p);
    const c = d.querySelector('.choice.loading');
    // Play has begun once the page is loaded and the start screen gone (menu.ts takes 'on-start' off the body).
    r.panel = !p || d.readyState !== 'complete' || d.body.classList.contains('on-start') ? 'shown' : (p.offsetParent === null || s.visibility === 'hidden' || Number(s.opacity) < 0.05) ? 'gone' : 'shown';
    r.pct = c?.dataset.pct ?? null;
    r.form = !!d.getElementById('who-cards') && d.getElementById('who-cards').offsetParent !== null;
    r.village = w.briel?.village?.() ?? null;
    const at = (m) => { const e = w.performance.getEntriesByName(m)[0]; return e ? +((w.performance.timeOrigin + e.startTime - performance.timeOrigin - window.__t0) / 1000).toFixed(1) : null; };
    r.marks = { ready: at('briel:ready'), warm: at('briel:warm'), play: at('briel:play') };
    r.born = +((w.performance.timeOrigin - performance.timeOrigin - window.__t0) / 1000).toFixed(1);
  } catch (e) { r.err = String(e).slice(0, 80); }
  return r;
}))()`;

await b.evaluate('window.__t0 = performance.now()', false);
const T0 = Date.now();
await b.evaluate("document.getElementById('start').click()", false);
await b.waitFor("!document.getElementById('grid').hidden || !document.getElementById('start-error').hidden || !document.getElementById('fix').hidden", 30000);
if (await b.evaluate("document.getElementById('grid').hidden", false)) throw new Error('not started: ' + (await b.evaluate("document.getElementById('start-cards').textContent", false)));
const sec = () => +((Date.now() - T0) / 1000).toFixed(1);
const shots = new Set();
const shot = async (s) => {
  if (shots.has(s)) return;
  shots.add(s);
  await b.screenshot(name(`${s}.png`));
  log('shot', name(`${s}.png`), 't', sec());
};
const playable = {}, village = {}, form = {}, cardStates = {};
if (Number(o.drop) > 1) await b.evaluate(`fetch('/api/logout', { method: 'POST', credentials: 'same-origin', headers: { 'X-Briel-Seat': '${Number(o.drop)}', 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status)`);
let retried = false;
let last = [];
let probeErr = '';
while (sec() < Number(o.limit)) {
  const st = await b.evaluate(probe, false).catch((e) => {
    if (!probeErr) log('probe', (probeErr = String(e).slice(0, 200)));
    return [];
  });
  last = st;
  for (const s of st) {
    if (s.panel === 'gone' && !(s.n in playable)) { playable[s.n] = sec(); log('seat', s.n, 'playable at', sec()); }
    if (s.village === 'ready' && !(s.n in village)) village[s.n] = sec();
    if (s.form) form[s.n] = (form[s.n] ?? 0) + 1;
    if (s.card) {
      (cardStates[s.n] ??= []);
      if (cardStates[s.n].at(-1) !== s.card) cardStates[s.n].push(s.card);
      await shot(`card-${s.card}`);
    }
    if (s.card === 'error' && s.n === Number(o.drop) && !retried) {
      retried = true;
      await b.sleep(800);
      await shot('card-error');
      log('error card', await b.evaluate(`document.querySelectorAll('#grid .cell')[${s.n - 1}].querySelector('.load-card').textContent`, false));
      if (o.padretry) await b.evaluate(`__press(${s.n - 1}, 0)`, false); // the seats took the controllers in order
      else await b.evaluate(`document.querySelectorAll('#grid .cell')[${s.n - 1}].querySelector('.lc-retry').click()`, false);
      log('retry pressed', sec());
    }
  }
  if (st.length === N && Object.keys(playable).length === N) break;
  await b.sleep(250);
}
log('playable', playable, 'all', Math.max(...Object.values(playable)));
log('marks', last.map((s) => ({ n: s.n, born: s.born, ...s.marks })));
log('card states', cardStates, 'login form seen (probes)', form);
log('messages', (await b.evaluate('window.__msgs', false)).filter((m) => m.pct === undefined || m.pct % 25 === 0));
await b.sleep(2500);
await shot('all-playing');

if (Number(o.after) > 0) {
  const ms = Number(o.after) * 1000;
  const fps = await b.evaluate(`Promise.all([...document.querySelectorAll('#grid iframe')].map((f) => new Promise((res) => {
    const w = f.contentWindow; const ts = []; const t0 = w.performance.now();
    const step = (t) => { ts.push(t); if (t - t0 < ${ms}) w.requestAnimationFrame(step); else { const d = ts.slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b); res({ n: +f.dataset.seat, frames: ts.length, p50: +d[Math.floor(d.length / 2)].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1) }); } };
    w.requestAnimationFrame(step);
  })))`);
  log('rAF per seat', fps);
  const m = (await b.send('Performance.getMetrics')).metrics.filter((x) => /JSHeapUsedSize/.test(x.name));
  log('heap', m.map((x) => (x.value / 1048576).toFixed(0) + 'MB'));
}
if (o.stop) {
  await b.evaluate("document.getElementById('stop').click()", false);
  await b.sleep(300);
  await b.evaluate("document.getElementById('stop').click()", false);
  await b.sleep(2500);
  await shot('after-stop');
}
log('errors', b.logs.filter((l) => /^(error|exception)/.test(l)).slice(0, 15));
writeFileSync(name('result.json'), JSON.stringify({ playable, village, cardStates }, null, 1));
b.close();
await new Promise((r) => setTimeout(r, 1500));
process.exit(0);
