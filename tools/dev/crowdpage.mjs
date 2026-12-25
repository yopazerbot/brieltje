// A page among a crowd (tools/dev/crowd.mjs running beside it): one headless page joins the game together, stands on
// the house's lawn where the crowd walks, and measures its frames per graphics preset with the frame rate unlimited
// (no vsync): each frame's whole cost, the others' figures and the ticks they come in included. Also the render alone
// (briel.bench) and how many others the page holds.
//
//   node tools/dev/crowd.mjs --api http://localhost:8437 --n 60 --secs 120 --spread &
//   node tools/dev/crowdpage.mjs --url http://localhost:5437/ [--quality low,high] [--secs 6] [--phone] [--port 9351]
//
// --url: the dev build (window.briel), its /api and /ws led to the same server (vite with API_PORT). Other agents share
// the graphics chip: say so with the numbers (AGENTS.md).
import { launch, localOnly, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5437/', quality: 'low,high', secs: '6', phone: false, port: '9351', name: '' });
localOnly(o.url, '--url');
const b = await launch({ port: Number(o.port), width: 1600, height: 900, extra: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] });
console.log('browser PID:', b.pid);
try {
  const name = o.name || `watcher${Date.now() % 10000}`;
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('briel.lang','en');localStorage.setItem('briel.spawn','house');localStorage.setItem('briel.feedback','later');localStorage.setItem('briel.look','b0s3o0c4');" });
  if (o.phone) {
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await b.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  }
  const url = new URL(o.url);
  url.searchParams.set('nobake', '');
  await b.send('Page.navigate', { url: url.href });
  const button = o.phone ? '#choose-touch' : '#choose-kbm';
  await b.waitFor(`!!document.querySelector('${button}')`);
  await b.sleep(6000); // the dev build attaches the start screen's handlers late
  await b.evaluate(`(() => {
    const n = document.querySelector('#nick'); n.value = '${name}'; n.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-mp=multi]').click();
    const age = document.querySelector('#mp-age'); if (!age.checked) age.click();
    document.querySelector('${button}').click();
  })()`, false);
  await b.waitFor('!!window.briel', 120000);
  await b.waitFor("(() => { const p = document.getElementById('start-panel'); if (!p || p.offsetParent === null) return true; const s = getComputedStyle(p); return s.visibility === 'hidden' || Number(s.opacity) < 0.05; })()", 240000);
  await b.evaluate("document.getElementById('cc-close')?.click()", false);
  // On the lawn, looking at the house: the crowd walks in circles of 6 to 14 m round (4.5, 18).
  await b.evaluate('briel.teleport(4.5, 34, 0, 0, -0.1)', false);
  await b.sleep(3000);
  console.log('online:', await b.evaluate("document.getElementById('tog-count')?.textContent ?? '?'", false));
  // The page's memory: its JavaScript heap (Chromium's performance.memory) and what three.js holds on the graphics chip.
  const mem = await b.evaluate("(() => { const m = performance.memory; const r = briel.three.renderer.info.memory; return { heapMB: Math.round(m.usedJSHeapSize / 1048576), geometries: r.geometries, textures: r.textures }; })()", false);
  console.log(`memory: JS heap ${mem.heapMB} MB, ${mem.geometries} geometries, ${mem.textures} textures`);
  for (const q of o.quality.split(',')) {
    await b.evaluate(`briel.three.applyQuality(${JSON.stringify(q)}); briel.three.holdQuality?.(true)`, false);
    await b.sleep(2000);
    await b.evaluate('briel.bench(60)', false); // warm-up (shader compiles)
    const render = (await b.evaluate('briel.bench(120)', false)).msPerFrame;
    // Whole frames as they run: the page's own loop, unlimited, for `secs` seconds.
    const frames = await b.evaluate(`new Promise((done) => {
      const out = []; let last = performance.now(); const end = last + ${Number(o.secs) * 1000};
      const step = (t) => { out.push(t - last); last = t; if (t < end) requestAnimationFrame(step); else done(out); };
      requestAnimationFrame(step);
    })`, true);
    frames.sort((x, y) => x - y);
    const mean = frames.reduce((s, v) => s + v, 0) / frames.length;
    const p95 = frames[Math.floor(frames.length * 0.95)];
    console.log(`${q}: frames ${mean.toFixed(2)} ms average, ${p95.toFixed(2)} ms p95 (${frames.length} frames); render alone ${render} ms`);
  }
} finally {
  b.close();
}
process.exit(0);
