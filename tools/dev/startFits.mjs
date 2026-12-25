/**
 * Does the start fit a laptop's window? Its steps up to the character, at eight sizes a window has once the browser's own
 * bars are off the screen, in both languages: how far each step runs on below the panel (px), and whether the button that
 * goes on is whole in sight without scrolling. Fails when one is not. The village never loads, so it takes a minute.
 *
 *   node tools/dev/startFits.mjs --url http://localhost:8514/ --port 9471 [--shots <folder>]
 *
 * --url: any build of the game, a plain file server will do. --shots: a picture of the character's step at each size.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch } from './cdp.mjs';

const arg = (name, otherwise) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : otherwise);
const url = arg('url', 'http://localhost:5173/');
const shots = arg('shots', null);
if (shots) mkdirSync(shots, { recursive: true });
const SIZES = [[1920, 950], [1536, 730], [1366, 650], [1366, 600], [1280, 567], [1280, 530], [1100, 620], [900, 560]];

/** In the page: through the steps as a guest alone, and what each looks like. */
const walk = (lang) => `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const panel = document.getElementById('start-panel');
  const out = [];
  const see = (sel) => {
    const [b, p] = [document.querySelector(sel).getBoundingClientRect(), panel.getBoundingClientRect()];
    out.push({ step: Number(panel.dataset.step), over: panel.scrollHeight - panel.clientHeight, cut: Math.max(0, Math.round(b.bottom - Math.min(p.bottom, innerHeight)), Math.round(p.top - b.top)) });
  };
  localStorage.removeItem('briel.look');
  document.querySelector('[data-lang=${lang}]').click();
  await wait(200);
  see('#guest-go');
  const nick = document.getElementById('nick');
  nick.value = 'Klaproos-18';
  nick.dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('guest-go').click();
  await wait(350);
  see('#mp-choice [data-mp=solo]');
  document.querySelector('#mp-choice [data-mp=solo]').click();
  await wait(350);
  see('#choose-kbm');
  document.querySelector('#mode-start [data-play=action]').click();
  await wait(150);
  document.getElementById('choose-kbm').click();
  await wait(900);
  see('#look-go');
  return out;
})()`;

let failed = 0;
const b = await launch({ port: Number(arg('port', 9471)), width: 1536, height: 883 });
try {
  for (const lang of ['en', 'nl']) {
    for (const [width, height] of SIZES) {
      await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await b.send('Page.navigate', { url: 'about:blank' });
      await b.send('Page.navigate', { url: `${url}?wait` });
      await b.waitFor("!!document.querySelector('#choose-kbm') && !document.getElementById('overlay').classList.contains('hidden')", 60000);
      await b.sleep(900);
      const steps = await b.evaluate(walk(lang), true);
      const bad = steps.length < 4 || steps.some((s) => s.cut);
      if (bad) failed++;
      console.log(`${bad ? 'FAIL' : 'ok  '} ${lang} ${width}x${height}: ${steps.map((s) => `step ${s.step} ${s.cut ? `button cut off by ${s.cut} px` : 'whole'}${s.over ? ` (${s.over} px to scroll)` : ''}`).join(', ')}`);
      if (shots) {
        await b.sleep(2500);
        await b.screenshot(resolve(shots, `${lang}_${width}x${height}.png`));
      }
    }
  }
} finally {
  b.close();
}
console.log(failed ? `${failed} of ${SIZES.length * 2} failed` : 'all passed');
process.exit(failed ? 1 : 0);
