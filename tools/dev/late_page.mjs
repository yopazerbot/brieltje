// The page's own parts (menus, messages, dials, the red edge when you are hit) are drawn by the browser with shaders of its
// own, one per kind: text, text in a rounded box, a glow, a mask. The first of a kind is built when it is first drawn, and the
// whole page stands still for it: with a graphics driver busy on the game's shaders up to seconds. This goes through the
// game's screens and writes down every such shader that was built after play began, by step, with how long it took.
//
//   node tools/dev/late_page.mjs --url http://localhost:5200/ --port 9340 [--preset high] [--most 120] [--all] [--list <file>]
//
// Needs a build with window.briel. Good is "0 built in play over 30 ms". Exit 1 above `--most` ms in all.
// `--all`: the slow ones before play as well. `--list`: every one of them, early or late, into a file.
import { writeFileSync } from 'node:fs';
import { launch, options, startGame, landed } from './cdp.mjs';

const o = options({ url: 'http://localhost:5200/', port: 9340, preset: 'high', most: 120, all: false, list: '' });
// Two minutes after it starts the browser looks at the chip for its own records and stands still for it (4 s here, whatever the
// page). With this switch part of that is done as it starts; the rest is told below, apart from what the page did.
const b = await launch({ port: Number(o.port), width: 1920, height: 1080, extra: ['--no-delay-for-dx12-vulkan-info-collection'] });
const ev = (js, wait = false) => b.evaluate(js, wait);

// A trace of the chip's process, over the browser's own connection.
const ws = new WebSocket((await (await fetch(`http://127.0.0.1:${o.port}/json/version`)).json()).webSocketDebuggerUrl);
await new Promise((ok) => (ws.onopen = ok));
let n = 0, finished;
const asked = new Map(), events = [], complete = new Promise((ok) => (finished = ok));
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) asked.get(d.id)?.(d.result ?? d.error);
  else if (d.method === 'Tracing.dataCollected') for (const e of d.params.value) if (/CreatePixelShader|CreateVertexShader|CreateRenderPipeline/.test(e.name) || /^gpu_info_collector/.test(e.name) || e.cat?.includes('blink.user_timing')) events.push(e);
  if (d.method === 'Tracing.tracingComplete') finished();
};
const send = (method, params = {}) => new Promise((ok) => { asked.set(++n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
await send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['gpu.dawn', 'gpu', 'blink.user_timing'], excludedCategories: ['*'], recordMode: 'recordContinuously', traceBufferSizeInKb: 600000 } });

if (process.env.BRIEL_BROWSER) await b.sleep(9000); // Edge puts a page of its own in the first tab of a new profile
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries({ graphics: '${o.preset}', steps: 'done', lang: 'en', feedback: 'later', spawn: 'church' })) localStorage.setItem('briel.' + k, v);` });
await startGame(b, o.url, { village: true, noAsk: true });
await b.waitFor('!!window.briel', 60000);
await landed(b);
await ev(`(() => { window.__gaps = []; let last = performance.now(); const f = () => { const t = performance.now(); if (t - last > 80) __gaps.push(Math.round(t - last)); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);

const key = async (code, ms = 80) => {
  const k = { code, key: code.replace(/^Key/, '').toLowerCase(), windowsVirtualKeyCode: { Tab: 9, Escape: 27, Enter: 13 }[code] ?? code.charCodeAt(3) };
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
  await b.sleep(ms);
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
};
const stops = [];
const step = async (name, act, ms = 1800) => {
  await ev(`__gaps.length = 0; performance.mark('step:${name}'); 1`);
  try { await act(); } catch (e) { console.log(`${name}: ${String(e.message ?? e).slice(0, 120)}`); }
  await b.sleep(ms);
  stops.push([name, await ev('__gaps')]);
};
await step('standing', async () => {}, 3000);
await step('the car', () => ev('briel.teleport(545, -752, briel.world.groundAt(545, -752, 60, 0).y + 0.05, 0, 0); briel.getIn(); 1'), 4000);
await step('from its seat', () => ev('briel.cockpit?.on || briel.cockpit?.toggle(); 1'), 3000);
await step('out of the car', () => ev('briel.getOut(); 1'), 2500);
await step('a bike', () => ev("briel.getOnBike('church1'); 1"), 3000);
await step('off the bike', () => key('KeyE'), 2000);
await step('the travel list', () => key('KeyG'), 1500);
await step('typing', () => key('KeyT'), 1500);
await step('typed', () => key('Escape'), 1200);
await step('the scores', () => key('Tab', 1200), 1200);
await step('the big map', () => key('KeyM'), 2500);
await step('the map gone', () => key('Escape'), 1800);
await step('the menu', () => key('Escape'), 2500);
for (const tab of await ev(`[...document.querySelectorAll('#overlay .rail .tab, #pause .rail .tab')].filter((t) => t.offsetParent).map((t) => t.id || t.dataset.tab)`)) await step(`menu ${tab}`, () => ev(`[...document.querySelectorAll('.rail .tab')].find((t) => (t.id || t.dataset.tab) === ${JSON.stringify(tab)})?.click(); 1`), 1200);
await step('back in play', () => key('Escape'), 2000);
await step('hurt', () => ev('briel.combat.hurt?.(30); 1'), 2500);
// What only shows now and then, shown by hand: a message, a banner, the way a shot came from, a hit, a bullet close by, the trip's flash.
const show = (id, css) => ev(`(() => { const e = document.getElementById('${id}'); if (!e) return; e.style.cssText += ';${css}'; setTimeout(() => e.removeAttribute('style'), 700); })()`);
await step('a message', () => ev(`(() => { const e = document.getElementById('toast'); e.replaceChildren('Hello there'); e.classList.add('show'); setTimeout(() => e.classList.remove('show'), 900); })()`), 1600);
await step('a banner', () => ev(`(() => { const e = document.getElementById('banner'); e.classList.remove('hidden'); document.getElementById('banner-title').textContent = 'Wave 4'; document.getElementById('banner-sub').textContent = 'They come from the church'; setTimeout(() => e.classList.add('hidden'), 900); })()`), 1600);
for (const [name, id, css] of [['hit from the side', 'hitdir', 'opacity:0.8;rotate:40deg'], ['a hit', 'hitmarker', 'opacity:0.9'], ['a bullet close by', 'near-miss', 'opacity:0.7'], ['the flash of a trip', 'warp', 'opacity:0.8'], ['a paint splash', 'damage', 'opacity:0.7;background:radial-gradient(circle at 5% 16%, #ff4fa3 0 7%, transparent 7.4%), radial-gradient(circle at 95% 82%, #ff4fa3 0 8%, transparent 8.4%)']]) await step(name, () => show(id, css), 1300);
await step('the scope', () => ev('briel.hudScope?.(true); 1'), 1200);
await step('a weapon, aimed', () => ev("briel.press({ aimHeld: true }, 1.5); 1"), 2500);
await step('shooting', () => ev('briel.fire(); 1'), 2000);
await step('the helicopter', () => ev("briel.travel('house'); 1"), 5000);

await send('Tracing.end');
await complete;
const marks = events.filter((e) => /^step:|^briel:play/.test(e.name)).sort((p, q) => p.ts - q.ts);
const from = marks.find((e) => e.name === 'briel:play')?.ts ?? marks[0]?.ts ?? 0;
const own = events.filter((e) => e.dur > 30000 && /^gpu_info_collector/.test(e.name)); // the browser's
const made = events.filter((e) => e.dur && /Shader/.test(e.name) && !own.some((q) => q.ts < e.ts + e.dur && e.ts < q.ts + q.dur)).sort((p, q) => p.ts - q.ts);
const before = made.filter((e) => e.ts < from);
console.log(`${before.length} of the page's own shaders built before play, ${Math.round(before.reduce((s, e) => s + e.dur, 0) / 1000)} ms`);
if (o.all) for (const e of before.filter((e) => e.dur > 30000)) console.log(`early ${Math.round(e.dur / 1000).toString().padStart(5)} ms  ${((e.ts - from) / 1e6).toFixed(1)} s  ${e.args?.label ?? ''}`);
if (o.list) writeFileSync(o.list, made.map((e) => `${(e.dur / 1000).toFixed(1).padStart(8)}  ${((e.ts - from) / 1e6).toFixed(2).padStart(8)}  ${e.name.includes('Pixel') ? 'P' : 'V'}  ${e.args?.label ?? ''}`).join('\n'));
let all = 0, over = 0;
for (const e of made.filter((e) => e.ts >= from)) {
  const at = marks.filter((m) => m.ts <= e.ts).pop()?.name ?? '';
  const ms = e.dur / 1000;
  all += ms;
  if (ms > 30) over++;
  console.log(`LATE ${ms.toFixed(0).padStart(5)} ms  ${at.replace('step:', '').padEnd(18)} ${e.name.replace('DeviceD3D11::Create', '')} ${e.args?.label ?? ''}`);
}
for (const e of own) console.log(`the browser itself: ${e.name.split('::').pop()} ${Math.round(e.dur / 1000)} ms, ${e.ts < from ? 'before play' : `in "${marks.filter((m) => m.ts <= e.ts).pop()?.name.replace('step:', '')}"`}`);
for (const [name, l] of stops) if (l.length) console.log(`stop ${name.padEnd(18)} ${l.join(' ')} ms`);
console.log(`${over} built in play over 30 ms, ${Math.round(all)} ms in all`);
await b.close();
process.exit(all > Number(o.most) ? 1 : 0);
