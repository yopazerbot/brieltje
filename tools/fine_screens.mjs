// The pictures on the finer furniture (tools/fine_furniture.py, drawn on Medium and up): what is on the desk's wide screen, and
// the print on the wall. Each is a page of our own, drawn once in the headless browser of tools/dev/cdp.mjs and kept as a webp file.
// The desk is a calm place to work at, and so is its screen: a report and the week's calendar over misty hills. Nothing of anyone
// else's: no marks, no pictures, no names.
//
//   node tools/fine_screens.mjs screen       web/public/models/desk_screen.webp
//   node tools/fine_screens.mjs print        web/public/models/print.webp
//   … [--port 9346] [--out folder]
//
// A third one moves and isn't made here: the ride on the indoor bike's screen, web/public/models/ride.ivf. The film tool rides through the
// game's own village for it (tools/dev/film/ride.json, on any running dev server): 25.25 s for a round of 23.75 s, so that what comes after
// the end fades into the beginning. The curves make it softer: on the bike's screen the game's tone mapping comes over it a second time, and
// they undo that (from a chart of greys shown there). Its player (web/src/world/fineScreens.ts) writes the numbers over it, and wants bare VP9
// pictures with one key picture, the first, and none hidden. The first line gives ride.mp4; the others in that folder:
//
//   node tools/dev/film/film.mjs tools/dev/film/ride.json --url http://localhost:5200/ --quality high --grain 0 --out <folder>
//   ffmpeg -i ride.mp4 -filter_complex "split=3[a][b][c]; [a]trim=start_frame=570:end_frame=600,setpts=PTS-STARTPTS[end];
//     [b]trim=end_frame=30,setpts=PTS-STARTPTS[start]; [c]trim=start_frame=30:end_frame=570,setpts=PTS-STARTPTS[rest];
//     [end][start]xfade=fade:1.25:0[seam]; [seam][rest]concat,
//     curves=all='0/0 .102/.125 .242/.251 .41/.376 .569/.502 .705/.627 .797/.753 .875/.85 .94/.935 1/1'" -crf 8 loop.mp4
//   ffmpeg -i loop.mp4 -c:v libvpx-vp9 -pix_fmt yuv420p -b:v 960k -g 9999 -auto-alt-ref 0 -cpu-used 1 -row-mt 1 -pass 1 -f null -
//   ffmpeg -i loop.mp4 -c:v libvpx-vp9 -pix_fmt yuv420p -b:v 960k -g 9999 -auto-alt-ref 0 -cpu-used 1 -row-mt 1 -pass 2 ride.ivf
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, options } from './dev/cdp.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const o = options({ port: '9346', out: '' });
const out = resolve(o.out || join(ROOT, 'web/public/models'));
/** Chance that is the same every time. */
const dice = (seed) => () => ((seed = (Math.imul(seed, 48271) >>> 0) % 2147483647) / 2147483647);

// ---------------------------------------------------------------------------------------------------------------------
// The wide screen: 0.93 x 0.392 m, 2048 points across.
// ---------------------------------------------------------------------------------------------------------------------
const WEEK = [
  // day, from, to (hours), what, which of the four tints
  [0, 9, 10, 'Team meeting', 0], [0, 13, 15, 'Focus time', 1], [1, 10, 11.5, 'Review', 0], [1, 15, 16, 'Call', 2], [2, 9, 12, 'Focus time', 1],
  [2, 17, 18, 'Ride', 3], [3, 11, 12, 'Planning', 2], [3, 14, 16, 'Workshop', 0], [4, 9.5, 10.5, 'Call', 2], [4, 13, 14.5, 'Focus time', 1], [4, 16.5, 17.5, 'Ride', 3],
];
const TINTS = [['#dde7df', '#3f5a48', '#7c9b86'], ['#ece5d8', '#665a42', '#bfa77c'], ['#dbe3ea', '#3c5062', '#7b95ab'], ['#f1dfd4', '#78482f', '#c48a66']];

function screen() {
  const W = 2048, H = 863, rnd = dice(20270620);
  const ridge = (y, high, n, seed) => { const r = dice(seed), p = [r() * 6, r() * 6, r() * 6]; return Array.from({ length: 129 }, (_, i) => [i * 16, y - high * (0.55 * Math.sin(i / 128 * n + p[0]) + 0.3 * Math.sin(i / 128 * n * 2.3 + p[1]) + 0.1 * Math.sin(i / 128 * n * 6.1 + p[2]))]); };
  const hills = [[470, 46, 7, 5, '#cfd8d5'], [550, 54, 9, 14, '#b6c4bf'], [640, 58, 8, 23, '#98aaa4'], [735, 50, 10, 31, '#7b9088'], [830, 44, 7, 47, '#62776f']]
    .map(([y, high, n, seed, ink], i) => `<linearGradient id="h${i}" x1="0" x2="0" y1="${y - high}" y2="${y + 150}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${ink}"/><stop offset="1" stop-color="${ink}" stop-opacity=".35"/></linearGradient><path d="M0 ${H}L${ridge(y, high, n, seed).map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}L${W} ${H}Z" fill="url(#h${i})"/>`).join('');
  // A line that climbs, as a report has one.
  const climb = Array.from({ length: 12 }, (_, i) => [i * 47, 92 - i * 5.6 - 12 * Math.sin(i * 0.9) - 9 * rnd()]), path = climb.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L');
  const hour = 41.5, from = 8, top = 92, side = 58, day = 150;
  const events = WEEK.map(([d, a, b, what, t]) => `<div style="left:${side + d * day + 5}px;top:${top + (a - from) * hour + 1}px;width:${day - 11}px;height:${(b - a) * hour - 3}px;background:${TINTS[t][0]};color:${TINTS[t][1]};border-left:4px solid ${TINTS[t][2]}">${what}</div>`).join('');
  return { w: W, h: H, name: 'desk_screen', quality: 88, html: `<style>
    * { box-sizing: border-box; margin: 0; }
    body { width: ${W}px; height: ${H}px; overflow: hidden; position: relative; color: #1f2326; font: 500 18px/28px 'Segoe UI', system-ui, sans-serif; background: #e4e7e2; }
    .w { position: absolute; background: #f7f7f5; border-radius: 12px; overflow: hidden; box-shadow: 0 14px 44px #2c3a3638, 0 0 0 1px #2c3a3614; }
    .bar { height: 38px; display: flex; align-items: center; gap: 8px; padding: 0 15px; color: #7a8186; font-size: 14px; border-bottom: 1px solid #e6e6e2; }
    .bar u { width: 11px; height: 11px; border-radius: 50%; background: #d5d7d4; }
    .bar span { margin: 0 auto; padding-right: 50px; }
    h1 { font: 600 36px/46px 'Segoe UI', system-ui, sans-serif; color: #14171a; } h2 { font: 600 20px/28px 'Segoe UI', system-ui, sans-serif; color: #14171a; margin: 17px 0 4px; }
    .doc { padding: 27px 60px; } .soft { color: #6d7478; }
    li { list-style: none; padding-left: 31px; position: relative; line-height: 34px; } li::before { content: ''; position: absolute; left: 1px; top: 9px; width: 16px; height: 16px; border: 2px solid #9fb0a6; border-radius: 50%; } li.ok::before { background: #7c9b86; border-color: #7c9b86; } li.ok { color: #6d7478; }
    .cal div { position: absolute; border-radius: 6px; padding: 5px 9px; font-size: 16.5px; line-height: 21px; font-weight: 600; }
    .cal p { position: absolute; color: #6d7478; font-size: 15px; line-height: 18px; }
    .dock { position: absolute; left: 50%; bottom: 13px; transform: translateX(-50%); height: 50px; padding: 0 13px; border-radius: 15px; background: #ffffff8c; display: flex; gap: 13px; align-items: center; }
    .dock em { width: 30px; height: 30px; border-radius: 9px; }
  </style>
  <svg width="${W}" height="${H}" style="position:absolute;inset:0"><defs><linearGradient id="s" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#dfe5e6"/><stop offset=".62" stop-color="#f0ece2"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#s)"/>${hills}</svg>
  <div class="w" style="left:236px;top:78px;width:716px;height:632px"><div class="bar"><u></u><u></u><u></u><span>Quarterly review</span></div><div class="doc">
    <h1>Quarterly review</h1><p class="soft">Summary for the team</p>
    <p style="margin-top:17px">The first three goals are met. The work on the last one goes on in spring. The scores rose over the year.</p>
    <h2>Progress</h2>
    <svg width="592" height="132" style="display:block;margin:10px 0 2px"><g stroke="#e3e4e0">${[8, 48, 88, 128].map((y) => `<path d="M0 ${y}.5H592"/>`).join('')}</g><g transform="translate(36 8)"><path d="M0 120L${path}L517 120Z" fill="#7c9b86" opacity=".16"/><path d="M${path}" fill="none" stroke="#6b8c76" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${climb[11][0]}" cy="${climb[11][1].toFixed(1)}" r="6" fill="#f7f7f5" stroke="#6b8c76" stroke-width="3.2"/></g></svg>
    <h2>Next steps</h2><ul style="padding:0"><li class="ok">Share the summary with the team</li><li class="ok">Update the list of risks</li><li>Book the next review</li><li>Choose the goals for spring</li></ul>
  </div></div>
  <div class="w cal" style="left:990px;top:130px;width:${side + 5 * day + 14}px;height:${top + 10 * hour + 20}px"><div class="bar" style="position:static;border-radius:0;font-weight:400"><u></u><u></u><u></u><span>This week</span></div>
    ${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((n, i) => `<p style="left:${side + i * day + 9}px;top:55px;color:${i === 2 ? '#3f5a48' : '#6d7478'};font-weight:${i === 2 ? 600 : 400};font-size:17px">${n}</p>`).join('')}
    <svg width="${side + 5 * day + 14}" height="${10 * hour + 16}" style="position:absolute;left:0;top:${top}px"><g stroke="#e9e9e5">${Array.from({ length: 11 }, (_, i) => `<path d="M${side} ${Math.round(i * hour)}.5h${5 * day}"/>`).join('')}${Array.from({ length: 6 }, (_, i) => `<path d="M${side + i * day}.5 -40V${10 * hour}"/>`).join('')}</g></svg>
    ${Array.from({ length: 10 }, (_, i) => `<p style="left:13px;top:${top + i * hour - 9}px">${String(from + i).padStart(2, '0')}:00</p>`).slice(1).join('')}${events}
  </div>
  <div class="dock">${['#7c9b86', '#bfa77c', '#7b95ab', '#c48a66', '#8b9094'].map((c) => `<em style="background:${c}"></em>`).join('')}</div>` };
}

// ---------------------------------------------------------------------------------------------------------------------
// The print, 0.56 x 0.76 m: a mountain pass in six inks on warm paper, its road up in hairpins, someone on a bike on it.
// ---------------------------------------------------------------------------------------------------------------------
function print() {
  const W = 840, H = 1140, M = 74, rnd = dice(1949);
  const wave = (seed, parts) => { const r = dice(seed), all = parts.map(([n, a]) => [n, a, r() * 6.283]); return (x) => all.reduce((s, [n, a, p]) => s + a * Math.sin(x * n + p), 0); };
  /** A ridge: peaks with straight flanks, roughened. */
  const ridge = (y, peaks, rough) => Array.from({ length: 141 }, (_, i) => { const x = i / 140; return [x * W, y - Math.max(0, ...peaks.map(([at, up, wide]) => up * (1 - Math.abs(x - at) / wide))) + rough(x * 10)]; });
  const fill = (top, ink) => `<path d="M0 ${H}L${top.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}L${W} ${H}Z" fill="${ink}"/>`;
  const far = ridge(520, [[0.2, 190, 0.3], [0.47, 120, 0.2], [0.79, 250, 0.33]], wave(5, [[3.1, 7], [7.7, 5], [17, 3]]));
  const mid = ridge(640, [[0.06, 190, 0.3], [0.63, 190, 0.34], [1.0, 150, 0.25]], wave(8, [[2.3, 9], [6.1, 7], [15, 3]]));
  /** The side of each peak turned from the sun, a darker ink, its edge as rough as rock. */
  const shade = (top, peaks, ink, to) => peaks.map(([at, up, wide], k) => {
    const r = dice(31 + k), i0 = top.reduce((b, p, i) => (Math.abs(p[0] - at * W) < 40 && p[1] < top[b][1] ? i : b), Math.round(at * 140)), [x, y] = top[i0], down = [];
    for (let s = 1; s <= 9; s++) down.push([x + (r() - 0.62) * 24 - s * 5, y + ((to - y) * s) / 9]);
    return `<path d="M${x} ${y}L${top.slice(i0).filter((p) => p[0] < (at + wide) * W).map((p) => p.join(' ')).join('L')}L${(at + wide) * W} ${to}L${down.reverse().map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z" fill="${ink}"/>`;
  }).join('');
  // The near slope and the road up it: legs from side to side, each shorter, narrower and closer to the next than the one below, with a round bend between.
  const near = ridge(742, [[0.3, 62, 0.5], [0.86, 96, 0.34]], wave(12, [[1.7, 12], [4.3, 8], [11, 3]]));
  const road = [], legs = 10;
  for (let i = 0, y = 1096; i < legs; i++) {
    const t = i / (legs - 1), k = (1 - t) ** 1.3, half = (0.3 * k + 0.045) * W, mid_ = (0.5 - 0.2 * t + 0.03 * Math.sin(i * 2.1)) * W, gap = 64 * (1 - 0.8 * t), w = 15.5 * k + 2.6, way = i % 2 ? 1 : -1;
    for (let j = 0; j <= 22; j++) { const q = j / 22; road.push([mid_ + way * half * (2 * q - 1), y - gap * 0.52 * q - Math.sin(q * 9 + i) * 1.6 * k, w]); }
    for (let j = 1; j < 12; j++) { const q = (j / 12) * Math.PI; road.push([mid_ + way * (half + gap * 0.62 * Math.sin(q)), y - gap * (0.52 + 0.24 * (1 - Math.cos(q))), w * (1 + 0.16 * Math.sin(q))]); }
    y -= gap;
  }
  const band = (lift, wide) => {
    const a = [], b = [];
    road.forEach(([x, y, w], i) => {
      const [px, py] = road[Math.max(0, i - 1)], [qx, qy] = road[Math.min(road.length - 1, i + 1)], l = Math.hypot(qx - px, (qy - py) * 1.9) || 1, nx = -((qy - py) * 1.9) / l, ny = (qx - px) / l;
      a.push([x + nx * w * wide, y + ny * w * wide * 0.52 + lift * w]);
      b.push([x - nx * w * wide, y - ny * w * wide * 0.52 + lift * w]);
    });
    return `M${[...a, ...b.reverse()].map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;
  };
  /** A fir of four skirts, its left side in the sun. */
  const fir = (x, y, h) => {
    const side = (s) => { let d = `M${x.toFixed(1)} ${(y - h).toFixed(1)}`; for (let j = 1; j <= 4; j++) { const q = j / 4, out_ = h * (0.07 + 0.19 * q); d += `L${(x + s * out_).toFixed(1)} ${(y - h * (1 - q) * 0.96 - (j < 4 ? 0 : h * 0.07)).toFixed(1)}L${(x + s * out_ * (j < 4 ? 0.52 : 0)).toFixed(1)} ${(y - h * (1 - q) * 0.96 - h * 0.035).toFixed(1)}`; } return `${d}L${x.toFixed(1)} ${y.toFixed(1)}Z`; };
    return `<path d="${side(-1)}" fill="#6d857b"/><path d="${side(1)}" fill="#4f665e"/>`;
  };
  const wood = wave(77, [[1.3, 1], [2.9, 0.8], [5.3, 0.5]]), free = (x, y, h) => road.every(([rx, ry, w]) => Math.abs(rx - x) > w + h * 0.3 || ry < y - h * 1.08 || ry > y + w * 0.7);
  const firs = Array.from({ length: 900 }, () => { const t = rnd() ** 1.25, y = 748 + 350 * t, x = rnd() * W; return [x, y, 15 + 62 * t * t + 9 * rnd()]; })
    .filter(([x, y, h]) => wood((x / W) * 6 + y * 0.006) > 0.18 - Math.abs(x / W - 0.45) * 1.1 && free(x, y, h) && near.some((p) => Math.abs(p[0] - x) < 4 && p[1] < y - 8)).sort((a, b) => a[1] - b[1]).map((f) => fir(...f)).join('');
  const [bx, by, bw] = road[33 + 12];
  const bike = `<g transform="translate(${bx.toFixed(1)} ${(by + 2).toFixed(1)}) scale(${(bw / 10.5).toFixed(3)})" fill="none" stroke="#1f2a2c" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="-11" cy="-8" r="8"/><circle cx="12" cy="-8" r="8"/><path d="M-11 -8L-4 -19L7 -19L12 -8M-4 -19L1 -8L7 -19M1 -8L-11 -8M7 -19L10 -24L14 -23"/><path d="M-5 -24L2 -36L10 -25" stroke="#c4532f" stroke-width="5.4"/><path d="M-5 -23L4 -17L0 -7" stroke-width="3.4"/><circle cx="6.5" cy="-41" r="4.3" fill="#1f2a2c" stroke="none"/></g>`;
  return { w: W, h: H, name: 'print', quality: 86, html: `<style>* { margin: 0; } body { width: ${W}px; height: ${H}px; background: #f1ebdf; overflow: hidden; } svg { display: block; }</style>
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
    <clipPath id="c"><rect x="${M}" y="${M}" width="${W - 2 * M}" height="${H - 2 * M - 34}"/></clipPath>
    <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#e6ddcd"/><stop offset=".34" stop-color="#efe7d9"/><stop offset=".5" stop-color="#f3ede1"/></linearGradient>
    <filter id="ink" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="4" result="n"/><feColorMatrix in="n" values="0 0 0 0 1  0 0 0 0 .97  0 0 0 0 .9  0 0 0 -1.5 .83" result="g"/><feComposite in="g" in2="SourceGraphic" operator="in" result="s"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="s"/></feMerge></filter>
    <filter id="paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="4" seed="9"/><feColorMatrix values="0 0 0 0 .35  0 0 0 0 .28  0 0 0 0 .2  0 0 0 .16 -.045"/></filter></defs>
    <g clip-path="url(#c)"><g filter="url(#ink)">
      <rect width="${W}" height="${H}" fill="url(#sky)"/>
      <circle cx="${W * 0.43}" cy="330" r="88" fill="#d3a07c"/>
      ${fill(far, '#bcc5c1')}${shade(far, [[0.2, 190, 0.3], [0.79, 250, 0.33]], '#a5b1ae', 660)}
      ${fill(mid, '#8c9e98')}${shade(mid, [[0.06, 190, 0.3], [0.63, 190, 0.34]], '#758a84', 800)}
      ${fill(near, '#a7b09b')}<path d="M0 ${H}L0 965Q${W * 0.3} 905 ${W * 0.56} 985T${W} 930L${W} ${H}Z" fill="#98a38c"/>
      <path d="${band(0.6, 1.05)}" fill="#74806c"/><path d="${band(0, 1)}" fill="#f3eee3"/>
      ${firs}${bike}
    </g></g>
    <rect width="${W}" height="${H}" filter="url(#paper)"/></svg>` };
}

const pages = { screen, print }, asked = o._.length ? o._ : Object.keys(pages);
for (const n of asked) if (!pages[n]) throw new Error(`no picture called ${n}: ${Object.keys(pages).join(', ')}`);
const b = await launch({ port: Number(o.port), width: 2100, height: 1200, extra: ['--hide-scrollbars'] });
try {
  for (const n of asked) {
    const p = pages[n]();
    await b.send('Emulation.setDeviceMetricsOverride', { width: p.w, height: p.h, deviceScaleFactor: 1, mobile: false });
    const { frameTree } = await b.send('Page.getFrameTree');
    await b.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html: `<!doctype html><meta charset="utf-8">${p.html}` });
    await b.evaluate('Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]).then(() => 1)');
    const { data } = await b.send('Page.captureScreenshot', { format: 'webp', quality: p.quality, clip: { x: 0, y: 0, width: p.w, height: p.h, scale: 1 } });
    writeFileSync(join(out, `${p.name}.webp`), Buffer.from(data, 'base64'));
    console.log(`${p.name}.webp: ${p.w} x ${p.h}, ${(data.length * 0.75 / 1024).toFixed(0)} kB`);
  }
} finally {
  b.close();
}
