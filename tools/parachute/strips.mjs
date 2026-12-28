// Film strips of the drop, to judge how it moves: the preview page (web/parachute-preview.html) flies the game's own figures and
// parachutes by the game's own rules on an even clock, and each scene becomes one sheet for each side it is seen from.
//
// Usage, with the dev server running (npx vite --port <n> --strictPort in web/):
//   node tools/parachute/strips.mjs --url=http://localhost:<n> --out=<folder> [--scenes=neutral,open,land] [--who=woman,man]
//     [--views=drop,side] [--port=<the browser's>] [--film='{"fps":6,"night":true}']
// Scenes: below. Who: woman, man (everyday clothes), soldier, soldierw (combat), or a look's code. Views: drop (the game's own
// camera), side, left, front, back, below, above, quarter. --film: more for window.parachute.film (src/dev/parachutePreview.ts).
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from '../dev/cdp.mjs';

const open = [[0, {}], [1.5, { open: true }], [1.55, {}]];
export const SCENES = {
  out: { s: 2, fps: 12 },
  neutral: { s: 5, from: 2.5, fps: 5 },
  forward: { s: 4.4, from: 1.9, hold: [[0, {}], [2, { moveY: 1 }], [3.6, {}]] },
  back: { s: 4.2, from: 1.9, hold: [[0, {}], [2, { moveY: -1 }], [3.4, {}]] },
  left: { s: 4.2, from: 1.9, hold: [[0, {}], [2, { moveX: -1 }], [3.4, {}]] },
  right: { s: 4.2, from: 1.9, hold: [[0, {}], [2, { moveX: 1 }], [3.4, {}]] },
  turn: { s: 4.4, from: 1.9, hold: [[0, {}], [2, { turn: 4.5 }], [2.35, {}], [2.9, { turn: -4.5 }], [3.5, {}]] },
  dive: { s: 4.4, from: 1.9, hold: [[0, {}], [2, { dive: true }], [3.6, {}]] },
  open: { s: 5.2, from: 1.9, hold: [[0, {}], [2, { open: true }], [2.05, {}]] },
  canopy: { s: 12, from: 5, fps: 5, hold: [...open, [5.4, { moveX: -1 }], [7.2, { moveX: 1 }], [9, {}], [9.5, { moveY: -1 }], [10.8, { moveY: 1 }]] },
  land: { s: 8.6, from: 5, hold: open, low: [4.6, 5.5] },
  landfast: { s: 8, from: 4.6, hold: [...open.slice(0, 2), [1.55, { moveY: 1 }]], low: [4.6, 7] },
};

const args = Object.fromEntries(process.argv.slice(2).map((a) => (a.match(/^--([^=]+)=(.*)$/s) ?? [, a.replace(/^--/, ''), '1']).slice(1)));
if (!args.url || !args.out) {
  console.log('usage: node tools/parachute/strips.mjs --url=http://localhost:<vite port> --out=<folder> [--scenes=...] [--who=...] [--views=...]');
  process.exit(2);
}
mkdirSync(args.out, { recursive: true });
const b = await launch({ port: Number(args.port ?? 9417), width: 1000, height: 800 });
let bad = [];
try {
  await b.send('Page.navigate', { url: `${args.url.replace(/\/$/, '')}/parachute-preview.html?hud=0` });
  await b.waitFor('!!window.parachute', 60000);
  await b.sleep(1500); // the finest bodies and their pictures
  for (const who of (args.who ?? 'woman').split(',')) for (const scene of (args.scenes ?? 'neutral,forward,left,open,canopy,land').split(',')) {
    if (!SCENES[scene]) throw new Error(`no scene ${scene}: ${Object.keys(SCENES).join(', ')}`);
    const film = { ...SCENES[scene], who, views: (args.views ?? 'drop,side').split(','), ...JSON.parse(args.film ?? '{}') };
    const sheets = await b.evaluate(`window.parachute.film(${JSON.stringify(film)})`, true);
    for (const [view, url] of Object.entries(sheets)) writeFileSync(`${args.out}/${who}_${scene}_${view}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
    console.log(who, scene, Object.keys(sheets).join(' '));
  }
  bad = b.logs.filter((l) => /^(error|exception)|Shader Error|not compiled/i.test(l) && !/favicon|404/.test(l));
  console.log('errors:', bad.length, bad.slice(0, 5).join(' | ').slice(0, 900));
} finally {
  b.close();
}
process.exit(bad.length ? 1 : 0);
