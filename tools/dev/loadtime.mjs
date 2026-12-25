// Click to play, cold: a fresh Chromium profile per run, the cache off, the time from the click on the start
// button to the start screen going away, measured inside the page; then the frames of the first seconds of play.
// Works on a production build (no window.briel needed). Several URLs are run in turn, round after round
// (A, B, A, B), because other agents share the graphics chip and the processor (AGENTS.md).
//
//   node tools/dev/loadtime.mjs http://localhost:8650/ http://localhost:8651/ [--rounds 3] [--port 9940]
//        [--spawn church] [--play action|paintball] [--gfx high] [--phone] [--throttle 4] [--after 10] [--wait 6]
//        [--prof out.cpuprofile] [--profafter 0] [--top 30] [--swiftshader] [--slow 50] [--cache] [--line 50] [--first]
//
// --cache: the browser's cache stays on and the mouse moves once the start screen shows, so what the page fetches
// ahead while a player chooses (src/early.ts) counts; --wait is then how long the player chooses. --line 50: a line of
// 50 Mbit/s with 20 ms of delay. --first: a first visit, whose start button leads to the character
// (src/ui/lookStep.ts): that step stands --wait seconds more, and the clock begins with its button.
// --phone: touch and a phone's screen; --throttle 4: the processor 4x slower (as for a phone).
// --prof: a CPU profile from the click to play, saved (open it in Chrome's DevTools), and its top functions
// printed by their own time and by the time spent in them and what they call. --profafter 2: the profile goes on
// 2 s into play (for the long frames just after it begins). --slow 25: a frame counts as long from 25 ms on
// (50 by default: three frames of a 60 Hz screen), and up to 40 of them are listed with their time into play.
// Where the page marks them (briel:ready, briel:warm, briel:play), the click to play is split into its parts: the
// world, the rest that comes before play, and the warm-up frames behind the start screen.
// --trace out.json: a browser trace (style, layout, paint, the compositor, the GPU process and the GPU programs it
// builds; what a CPU profile doesn't show) from the warm-up's start to --traceafter seconds into play (2 by default),
// saved for DevTools' Performance panel; the moment play begins is marked in it as 'loadtime:play'.
// tools/dev/traceframes.mjs reads it.
import { writeFileSync } from 'node:fs';
import { launch, options } from './cdp.mjs';

const o = options({ rounds: '1', port: '9940', spawn: 'church', play: 'action', gfx: '', phone: false, throttle: '1', after: '10', wait: '6', prof: '', profafter: '0', top: '30', swiftshader: false, slow: '50', trace: '', traceafter: '2', cache: false, line: '', first: false });
const SLOW = Number(o.slow);
const urls = o._;
if (!urls.length) throw new Error('give one or more URLs');

const hidden = "(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()";

async function once(url, round) {
  const b = await launch({ port: Number(o.port), width: 1600, height: 900, swiftshader: o.swiftshader });
  try {
    if (o.phone) {
      await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await b.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
    }
    await b.send('Network.enable');
    if (!o.cache) await b.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (o.line) await b.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: Number(o.line) * 125000, uploadThroughput: Number(o.line) * 31250 });
    await b.send('Page.navigate', { url });
    await b.waitFor("!!document.querySelector('#choose-kbm')", 60000);
    // A look chosen already, but for --first: with none the start button leads to the character.
    await b.evaluate(`(() => { ${o.first ? '' : "localStorage.setItem('briel.look', 'b0s3o0c4');"} localStorage.setItem('briel.spawn', ${JSON.stringify(o.spawn)}); localStorage.setItem('briel.playMode', ${JSON.stringify(o.play)}); ${o.gfx ? `localStorage.setItem('briel.graphics', ${JSON.stringify(o.gfx)});` : ''} })()`, false);
    await b.send('Page.reload');
    await b.sleep(500);
    await b.waitFor("!!document.querySelector('#choose-kbm') && !document.getElementById('overlay').classList.contains('hidden')", 60000);
    if (o.cache) await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 300 }); // somebody is there (src/start.ts headStart)
    await b.sleep(Number(o.wait) * 1000); // what the start screen fetches while a player reads it
    if (Number(o.throttle) > 1) await b.send('Emulation.setCPUThrottlingRate', { rate: Number(o.throttle) });
    if (o.prof) {
      await b.send('Profiler.enable');
      await b.send('Profiler.setSamplingInterval', { interval: 200 });
      await b.send('Profiler.start');
    }
    const button = o.phone ? '#choose-touch' : '#choose-kbm';
    // Inside the page: the click's time, the time the overlay hides (play), and every frame's length from the
    // click on (so the long frames before and after play are both known).
    await b.evaluate(`(() => {
      const ov = document.getElementById('overlay');
      window.__frames = [];
      let last = performance.now();
      const f = (t) => { window.__frames.push([t, t - last]); last = t; requestAnimationFrame(f); };
      requestAnimationFrame(f);
      new MutationObserver(() => { if (!window.__play && ov.classList.contains('hidden')) { window.__play = performance.now(); performance.mark('loadtime:play'); } }).observe(ov, { attributes: true });
      const n = document.getElementById('nick');
      if (n && !n.value) { n.value = 'Check'; n.dispatchEvent(new Event('input', { bubbles: true })); }
      document.querySelector('#mode-start [data-play=${o.play}]')?.click();
      window.__click = performance.now();
      document.querySelector('${button}').click();
    })()`, false);
    if (o.first) {
      await b.waitFor("document.getElementById('start-panel').dataset.step === '4'", 30000);
      await b.sleep(Number(o.wait) * 1000);
      await b.evaluate("window.__click = performance.now(); document.getElementById('look-go').click()", false);
    }
    const traceFile = o.trace ? `${o.trace.replace(/\.json$/, '')}${urls.length > 1 || Number(o.rounds) > 1 ? `-${round}-${urls.indexOf(url)}` : ''}.json` : '';
    if (traceFile) {
      // From the warm-up's start (the long frames come after it), looked for often so it isn't missed.
      const t0 = Date.now();
      while (!(await b.evaluate("performance.getEntriesByName('briel:warm').length > 0 || !!window.__play", false)) && Date.now() - t0 < 300000) await b.sleep(50);
      await b.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { includedCategories: ['devtools.timeline', 'blink.user_timing', 'cc', 'gpu', 'viz', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'toplevel', 'disabled-by-default-skia.shaders'] } });
    }
    await b.waitFor(`!!window.__play && ${hidden}`, 300000);
    if (traceFile) {
      await b.sleep(Number(o.traceafter) * 1000);
      const done = new Promise((res) => b.listeners.push((m) => m.method === 'Tracing.tracingComplete' && res(m.params.stream)));
      await b.send('Tracing.end');
      const stream = await done;
      const parts = [];
      for (;;) {
        const r = await b.send('IO.read', { handle: stream, size: 1 << 20 });
        parts.push(r.base64Encoded ? Buffer.from(r.data, 'base64').toString() : r.data);
        if (r.eof) break;
      }
      await b.send('IO.close', { handle: stream });
      writeFileSync(traceFile, parts.join(''));
      console.log(`  trace ${traceFile}`);
    }
    let profile;
    if (o.prof && Number(o.profafter) > 0) await b.sleep(Number(o.profafter) * 1000);
    if (o.prof) profile = (await b.send('Profiler.stop')).profile;
    await b.sleep(Math.max(0, Number(o.after) * 1000 + 300 - (o.prof ? Number(o.profafter) * 1000 : 0) - (traceFile ? Number(o.traceafter) * 1000 + 500 : 0)));
    const r = await b.evaluate(`(() => {
      const play = window.__play, end = play + ${Number(o.after) * 1000};
      const after = window.__frames.filter(([t]) => t > play && t <= end).map(([, d]) => d);
      const before = window.__frames.filter(([t]) => t > window.__click && t <= play).map(([, d]) => d);
      const slow = window.__frames.filter(([t, d]) => t > play && t <= end && d > ${SLOW}).map(([t, d]) => ((t - play) / 1000).toFixed(2) + 's:' + d.toFixed(0));
      const s = [...after].sort((a, z) => a - z);
      // The start's parts, where the page marks them (src/main.ts getEverythingReady): the world, the rest, the warm-up.
      const m = (n) => performance.getEntriesByName(n)[0]?.startTime;
      const parts = m('briel:ready') && m('briel:play') ? [m('briel:ready') - window.__click, m('briel:warm') - m('briel:ready'), m('briel:play') - m('briel:warm')].map((v) => (v / 1000).toFixed(2)) : null;
      return { parts, play: (play - window.__click) / 1000, n: after.length, median: s[Math.floor(s.length / 2)], worst: s.slice(-3).reverse(), over50: after.filter((d) => d > ${SLOW}).length, lost: after.reduce((a, d) => a + Math.max(0, d - 17), 0), slow, beforeWorst: Math.max(0, ...before) };
    })()`, false);
    const errs = b.logs.filter((l) => /^(error|exception)/.test(l)).slice(0, 4);
    console.log(`round ${round} ${url}  PLAY ${r.play.toFixed(2)} s${r.parts ? ` (world ${r.parts[0]} s, the rest ${r.parts[1]} s, warm-up ${r.parts[2]} s)` : ''}; first ${o.after} s: ${r.n} frames, median ${r.median?.toFixed(1)} ms, worst ${r.worst.map((x) => x.toFixed(0)).join(' ')} ms, over ${SLOW} ms: ${r.over50}, ${r.lost.toFixed(0)} ms lost to long frames${r.slow.length ? ' (' + r.slow.slice(0, SLOW < 50 ? 40 : 8).join(' ') + ')' : ''}${errs.length ? '\n  errors: ' + errs.join(' | ') : ''}`);
    if (profile) summarise(profile, `${o.prof.replace(/\.cpuprofile$/, '')}${urls.length > 1 || Number(o.rounds) > 1 ? `-${round}-${urls.indexOf(url)}` : ''}.cpuprofile`);
    return r;
  } finally {
    b.close();
    await new Promise((res) => setTimeout(res, 2000));
  }
}

/** Save the profile and print its top functions by self time and by total time. */
function summarise(profile, file) {
  writeFileSync(file, JSON.stringify(profile));
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const selfUs = new Map();
  for (let i = 0; i < profile.samples.length; i++) selfUs.set(profile.samples[i], (selfUs.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i + 1] ?? 0));
  const name = (n) => { const f = n.callFrame; return `${f.functionName || '(anon)'} ${f.url.replace(/^.*\//, '').replace(/\?.*$/, '')}:${f.lineNumber + 1}`; };
  const self = new Map();
  const total = new Map();
  for (const [id, us] of selfUs) {
    const k = name(byId.get(id));
    self.set(k, (self.get(k) ?? 0) + us);
    const seen = new Set();
    for (let cur = id; cur !== undefined; cur = parent.get(cur)) {
      const kk = name(byId.get(cur));
      if (seen.has(kk)) continue;
      seen.add(kk);
      total.set(kk, (total.get(kk) ?? 0) + us);
    }
  }
  const sum = [...selfUs.values()].reduce((a, z) => a + z, 0);
  const idle = [...selfUs].filter(([id]) => byId.get(id).callFrame.functionName === '(idle)').reduce((a, [, us]) => a + us, 0);
  console.log(`  profile ${file}: ${(sum / 1000).toFixed(0)} ms sampled, ${(idle / 1000).toFixed(0)} ms idle`);
  const top = Number(o.top);
  console.log('  -- self (ms)');
  for (const [k, v] of [...self].sort((a, z) => z[1] - a[1]).slice(0, top)) console.log(`  ${(v / 1000).toFixed(0).padStart(6)}  ${k}`);
  console.log('  -- total (ms)');
  for (const [k, v] of [...total].sort((a, z) => z[1] - a[1]).slice(0, top)) console.log(`  ${(v / 1000).toFixed(0).padStart(6)}  ${k}`);
}

const all = new Map(urls.map((u) => [u, []]));
for (let i = 1; i <= Number(o.rounds); i++) for (const u of urls) all.get(u).push(await once(u, i));
for (const [u, rs] of all) {
  const p = rs.map((r) => r.play).sort((a, z) => a - z);
  console.log(`${u}: play ${p.map((x) => x.toFixed(2)).join(', ')} s (median ${p[Math.floor(p.length / 2)].toFixed(2)}); frames over ${SLOW} ms in the first ${o.after} s: ${rs.map((r) => r.over50).join(', ')}`);
}
