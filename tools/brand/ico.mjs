// The Windows icon of the game server's shortcut (lan/shortcut.ps1), headless (tools/dev/cdp.mjs):
//   lan/brieltje.ico   16 to 256 pixels, from the tab icon: rounded, and drawn to be read that small
// An .ico is a list of pictures: a 6-byte head, 16 bytes about each, then the PNG files as they are (Windows Vista and up).
//
//   node tools/brand/ico.mjs [--port 9341]
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, options } from '../dev/cdp.mjs';

const o = options({ port: '9341' });
const PUB = resolve(import.meta.dirname, '../../web/public');
const OUT = resolve(import.meta.dirname, '../../lan/brieltje.ico');
const SIZES = [16, 24, 32, 48, 64, 128, 256];
const scratch = mkdtempSync(join(tmpdir(), 'briel-ico-'));
const b = await launch({ port: Number(o.port), width: 256, height: 256, extra: ['--allow-file-access-from-files'] });

/** An SVG drawn n x n on a clear background, as a PNG file's bytes. */
async function draw(svg, n) {
  const file = join(scratch, `${n}.html`);
  writeFileSync(file, `<!doctype html><style>html,body{margin:0;background:transparent}img{display:block;width:${n}px;height:${n}px}</style><img src="${pathToFileURL(join(PUB, svg))}">`);
  await b.send('Emulation.setDeviceMetricsOverride', { width: n, height: n, deviceScaleFactor: 1, mobile: false });
  await b.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await b.send('Page.navigate', { url: pathToFileURL(file).href });
  await b.waitFor("document.readyState === 'complete'");
  await b.evaluate('Promise.all([...document.images].map((i) => i.decode())).then(() => true)');
  await b.sleep(200);
  const r = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: n, height: n, scale: 1 } });
  return Buffer.from(r.data, 'base64');
}

try {
  const pictures = [];
  for (const n of SIZES) pictures.push([n, await draw('favicon.svg', n)]);
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2); // an icon
  head.writeUInt16LE(pictures.length, 4);
  let at = head.length;
  pictures.forEach(([n, png], i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(n % 256, e); // 256 is written as 0
    head.writeUInt8(n % 256, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8);
    head.writeUInt32LE(at, e + 12);
    at += png.length;
  });
  writeFileSync(OUT, Buffer.concat([head, ...pictures.map(([, png]) => png)]));
  console.log('saved', OUT, readFileSync(OUT).length, 'bytes,', pictures.length, 'sizes');
} finally {
  b.close();
  rmSync(scratch, { recursive: true, force: true });
}
