import * as THREE from 'three';
import { random } from './schoolYardArt';

/**
 * The pictures on the walls of the café at the church (tools/keet_more.py hangs them), painted in code when the café is
 * first near on Medium and up: a sketch of blocks and curves, then some thousands of brush strokes that take their colour
 * from it, so they read as small old oil paintings. The last is a slate with chalk. All made up, and no lettering.
 * One sheet of four by four tiles.
 */
const TILE = 384;
type C2D = CanvasRenderingContext2D;
type Sketch = (g: C2D, r: () => number) => void;

const wash = (g: C2D, stops: [number, string][], y0 = 0, y1 = 100): void => {
  const f = g.createLinearGradient(0, y0, 0, y1);
  for (const [at, c] of stops) f.addColorStop(at, c);
  g.fillStyle = f;
  g.fillRect(0, y0, 100, y1 - y0);
};
const blob = (g: C2D, c: string, x: number, y: number, rx: number, ry = rx, turn = 0): void => {
  g.fillStyle = c;
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, 7);
  g.fill();
};
const shape = (g: C2D, c: string, ...p: number[]): void => {
  g.fillStyle = c;
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.fill();
};
const line = (g: C2D, c: string, w: number, ...p: number[]): void => {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.stroke();
};
const clouds = (g: C2D, r: () => number, c: string, low: number): void => {
  for (let k = 0; k < 9; k++) blob(g, c, r() * 100, 6 + r() * (low - 10), 6 + r() * 14, 2 + r() * 4);
};
const poplar = (g: C2D, x: number, foot: number, h: number, c = '#2f3d24'): void => blob(g, c, x, foot - h / 2, h * 0.11, h / 2);
const cow = (g: C2D, x: number, y: number, s: number, c: string): void => {
  blob(g, c, x, y, 7 * s, 3.8 * s);
  blob(g, '#efe8da', x + s, y - 0.5 * s, 2.6 * s, 2.4 * s);
  blob(g, c, x - 8.5 * s, y - 2.2 * s, 2.4 * s, 1.8 * s, 0.5);
  for (const k of [-5, -3.4, 3.6, 5.2]) line(g, '#3a2a20', 1.1 * s, x + k * s, y + 2 * s, x + k * s, y + 7 * s);
};

/** Each in a square of 100 by 100, stretched to its frame. */
const SKETCHES: Sketch[] = [
  (g, r) => { // evening over the fields, a row of poplars, a church far off
    wash(g, [[0, '#6f8796'], [0.6, '#e0b67e'], [1, '#f0cf96']], 0, 58);
    clouds(g, r, '#c99a80', 44);
    blob(g, '#fff0c0', 70, 49, 3.4, 5);
    shape(g, '#59603f', 0, 56, 100, 53, 100, 62, 0, 64);
    shape(g, '#4a4f4e', 21, 56, 21, 44, 22.5, 36, 24, 44, 24, 48, 31, 48, 31, 56);
    wash(g, [[0, '#8e8443'], [0.5, '#6c6a34'], [1, '#3c3f22']], 61, 100);
    for (let k = 0; k < 7; k++) poplar(g, 44 + k * 7.5 + r() * 2, 63 + k * 0.8, 21 + k * 3.4);
    shape(g, '#b59b66', 30, 100, 47, 100, 43, 63, 41, 63);
  },
  (g) => { // a jug and apples
    wash(g, [[0, '#30281f'], [1, '#4d3b28']]);
    shape(g, '#7b5a38', 0, 68, 100, 66, 100, 100, 0, 100);
    blob(g, '#231a13', 50, 78, 40, 5);
    blob(g, '#8c9aa0', 40, 55, 17, 20);
    shape(g, '#a9b6ba', 31, 20, 48, 20, 50, 42, 29, 42);
    line(g, '#7d8b92', 4, 54, 27, 66, 34, 62, 48, 55, 54);
    blob(g, '#dfe6e6', 33, 48, 3, 9);
    for (const [x, y, c] of [[66, 72, '#a33524'], [80, 74, '#c99a2e'], [57, 78, '#b4472a']] as const) {
      blob(g, c, x, y, 9);
      blob(g, '#f0d9b0', x - 3, y - 4, 1.8);
    }
  },
  (g, r) => { // cows in a meadow
    wash(g, [[0, '#8fb0c2'], [1, '#dfe4d6']], 0, 45);
    clouds(g, r, '#f3f1ea', 36);
    for (let k = 0; k < 9; k++) blob(g, '#4c6138', k * 13, 45, 9, 5 + r() * 4);
    wash(g, [[0, '#92a052'], [1, '#4f6a2c']], 46, 100);
    cow(g, 34, 66, 1.7, '#8a4a2c');
    cow(g, 72, 58, 1.1, '#3a3230');
    cow(g, 84, 78, 1.8, '#9a5a36');
    line(g, '#6b563c', 1.4, 0, 60, 100, 54);
  },
  (g, r) => { // a windmill by a pond
    wash(g, [[0, '#7d98ab'], [1, '#e6d9b4']], 0, 62);
    clouds(g, r, '#eee6d6', 40);
    shape(g, '#5e6b3b', 0, 60, 100, 56, 100, 76, 0, 76);
    shape(g, '#6d4a35', 40, 60, 60, 60, 56, 27, 44, 27);
    shape(g, '#33291f', 43, 28, 57, 28, 53, 20, 47, 20);
    for (const a of [0.5, 2.07, 3.64, 5.21]) line(g, '#40342a', 2.4, 50, 27, 50 + 27 * Math.cos(a), 27 + 27 * Math.sin(a));
    wash(g, [[0, '#a9b8b2'], [1, '#5c7078']], 74, 100);
    shape(g, '#7a6250', 44, 76, 56, 76, 54, 94, 46, 94);
    for (let k = 0; k < 10; k++) line(g, '#5a6a33', 1, 4 + k * 3 + r(), 88, 4 + k * 3, 74 + r() * 5);
  },
  (g, r) => { // a village street in the snow
    wash(g, [[0, '#8c98a6'], [1, '#d9cfc8']], 0, 60);
    shape(g, '#d5dade', 0, 62, 100, 62, 100, 100, 0, 100);
    for (const [x, w, h, c] of [[0, 24, 34, '#8a4a38'], [23, 17, 26, '#a89276'], [62, 16, 24, '#7a4436'], [77, 24, 36, '#94604a']] as const) {
      g.fillStyle = c;
      g.fillRect(x, 64 - h, w, h + 5);
      shape(g, '#eef1f3', x - 2, 64 - h, x + w + 2, 64 - h, x + w / 2, 64 - h - 13);
      for (const k of [0.3, 0.7]) blob(g, '#f2c66a', x + w * k, 66 - h * 0.55, 1.7, 2.6);
    }
    shape(g, '#5e5a5e', 47, 64, 47, 38, 50, 22, 53, 38, 53, 64);
    shape(g, '#aeb6be', 40, 100, 72, 100, 54, 66, 50, 66);
    for (const x of [44, 57, 60]) line(g, '#2e2a2c', 2, x, 74, x, 80);
    for (let k = 0; k < 40; k++) blob(g, '#ffffff', r() * 100, r() * 100, 0.6);
  },
  (g, r) => { // the sea, a boat with a brown sail
    wash(g, [[0, '#7894a4'], [1, '#e4dcc4']], 0, 50);
    clouds(g, r, '#d4d4cc', 36);
    wash(g, [[0, '#6d8f92'], [1, '#33555e']], 50, 86);
    shape(g, '#c9b283', 0, 88, 100, 82, 100, 100, 0, 100);
    shape(g, '#2e2620', 34, 56, 62, 56, 57, 62, 39, 62);
    shape(g, '#8f4d2c', 47, 18, 47, 53, 65, 53);
    shape(g, '#a8653a', 45, 24, 45, 53, 34, 53);
    for (let k = 0; k < 14; k++) line(g, '#dfe8e4', 0.8, r() * 90, 62 + r() * 22, r() * 90, 62 + r() * 22);
  },
  (g, r) => { // a river, willows, a flat boat
    wash(g, [[0, '#9fb0ae'], [1, '#e8dfc0']], 0, 48);
    for (let k = 0; k < 12; k++) blob(g, k % 2 ? '#5d6c3c' : '#75814a', r() * 100, 45, 9, 10);
    wash(g, [[0, '#b7bfa8'], [1, '#66776c']], 50, 100);
    shape(g, '#5c6a34', 0, 58, 40, 56, 18, 100, 0, 100);
    shape(g, '#3a2f26', 50, 68, 90, 66, 86, 73, 55, 74);
    line(g, '#4a3a2a', 1.6, 70, 67, 72, 36);
    blob(g, '#4e5c2e', 14, 38, 16, 20);
    line(g, '#4a3c2a', 3, 14, 66, 14, 44);
  },
  (g, r) => { // heather, birches
    wash(g, [[0, '#a9b8c4'], [1, '#f0dcc8']], 0, 48);
    wash(g, [[0, '#8a6a86'], [0.5, '#97577c'], [1, '#54404c']], 47, 100);
    for (let k = 0; k < 24; k++) blob(g, k % 3 ? '#b0709a' : '#6b6f3e', r() * 100, 55 + r() * 45, 4, 2);
    for (const x of [22, 30, 74]) {
      blob(g, '#7f8a4a', x, 28, 10, 18);
      line(g, '#e9e4da', 2, x, 62, x + 1, 22);
    }
  },
  (g) => { // a poster: a tall glass before a sun's rays
    g.fillStyle = '#17443f';
    g.fillRect(0, 0, 100, 100);
    for (let k = 0; k < 16; k += 1) {
      const a = (k * Math.PI) / 8, b = a + Math.PI / 16;
      shape(g, '#d9a441', 50, 46, 50 + 90 * Math.cos(a), 46 + 90 * Math.sin(a), 50 + 90 * Math.cos(b), 46 + 90 * Math.sin(b));
    }
    blob(g, '#f0d9a0', 50, 46, 31, 27);
    shape(g, '#c7761a', 34, 30, 66, 30, 60, 82, 40, 82);
    shape(g, '#e79a2c', 38, 30, 45, 30, 46, 82, 42, 82);
    for (const [x, y] of [[36, 28], [44, 24], [53, 25], [62, 28], [50, 30]]) blob(g, '#fbf3dc', x, y, 8, 6);
    shape(g, '#8a2f22', 0, 90, 100, 90, 100, 100, 0, 100);
  },
  (g) => { // a horse's head
    wash(g, [[0, '#6b6a50'], [1, '#39382a']]);
    shape(g, '#6a3d24', 30, 100, 78, 100, 70, 40, 56, 22, 48, 26, 24, 60, 27, 68, 36, 68, 46, 58);
    shape(g, '#6a3d24', 54, 26, 57, 11, 63, 26);
    shape(g, '#24170f', 60, 24, 70, 34, 80, 62, 84, 100, 74, 100, 68, 50);
    blob(g, '#140d09', 47, 38, 2);
    blob(g, '#dcc9ae', 38, 48, 2.6, 8, 0.6);
    line(g, '#2d1c12', 1.6, 32, 56, 52, 62, 60, 26);
  },
  (g) => { // cyclists climbing a cobbled hill
    wash(g, [[0, '#9db3b8'], [1, '#e7dcc0']], 0, 56);
    shape(g, '#7f8f4c', 0, 60, 100, 30, 100, 100, 0, 100);
    shape(g, '#a79c8c', 0, 84, 100, 48, 100, 82, 0, 100);
    for (const [x, y, c] of [[24, 70, '#b03428'], [46, 62, '#e0b13a'], [68, 54, '#2f5a8a']] as const) {
      g.strokeStyle = '#262422';
      g.lineWidth = 1.3;
      for (const k of [-7, 7]) {
        g.beginPath();
        g.arc(x + k, y + 10 - k * 0.36, 5.4, 0, 7);
        g.stroke();
      }
      line(g, c, 1.4, x - 7, y + 12, x + 1, y + 3, x + 7, y + 7);
      line(g, '#26282c', 3, x - 2, y - 1, x + 1, y + 5, x - 1, y + 10);
      line(g, c, 5, x - 2, y - 2, x + 5, y - 9);
      blob(g, '#d9a884', x + 8, y - 12, 2.6);
    }
  },
  (g) => { // a small bunch of flowers
    wash(g, [[0, '#c9b891'], [1, '#8f7a58']]);
    shape(g, '#5b7a8a', 40, 62, 60, 62, 57, 92, 43, 92);
    for (const [x, y, c] of [[50, 30, '#c0402e'], [34, 40, '#e8c04a'], [66, 40, '#e9e2d6'], [42, 22, '#8a5a94'], [60, 22, '#d98a3a'], [50, 48, '#b83a5a']] as const) {
      line(g, '#4d5e30', 1.6, x, y, 50, 64);
      blob(g, c, x, y, 9);
      blob(g, '#5a3a1c', x, y, 2.6);
    }
  },
];

/** A slate: a bowl of soup, a glass of beer and a sandwich in chalk. */
function slate(g: C2D, r: () => number): void {
  g.fillStyle = '#2b3032';
  g.fillRect(0, 0, 100, 100);
  g.globalAlpha = 0.07;
  for (let k = 0; k < 30; k++) line(g, '#dfe6e0', 4, r() * 100, r() * 100, r() * 100, r() * 100);
  g.globalAlpha = 0.9;
  const chalk = (c: string, ...p: number[]) => {
    for (let k = 0; k < 3; k++) line(g, c, 0.7, ...p.map((v) => v + (r() - 0.5) * 0.7));
  };
  const curve = (c: string, x: number, y: number, rx: number, ry: number, a: number, b: number) => {
    const p: number[] = [];
    for (let k = 0; k <= 16; k++) p.push(x + rx * Math.cos(a + ((b - a) * k) / 16), y + ry * Math.sin(a + ((b - a) * k) / 16));
    chalk(c, ...p);
  };
  curve('#f0efe6', 30, 26, 17, 13, 0, Math.PI);
  curve('#f0efe6', 30, 26, 17, 3.4, 0, 6.3);
  for (const x of [22, 30, 38]) curve('#cfd6d0', x, 14, 2, 5, 1.2, 5);
  chalk('#f0efe6', 66, 46, 69, 76, 81, 76, 84, 46);
  for (const x of [68, 75, 82]) curve('#ffffff', x, 45, 5, 4, 2.6, 6.8);
  for (const x of [71, 75, 79]) chalk('#e5b04a', x, 54, x, 72);
  chalk('#e8c890', 12, 74, 44, 60, 50, 74, 12, 74);
  chalk('#8fbf6a', 13, 78, 20, 76, 28, 79, 36, 76, 44, 79, 50, 77);
  chalk('#e8c890', 12, 82, 50, 82, 50, 86, 12, 86, 12, 82);
  curve('#d88a7a', 82, 20, 6, 5, 2.4, 7);
  chalk('#d88a7a', 88, 20, 82, 32, 76, 20);
  g.globalAlpha = 1;
}

/** The sheet, painted a tile at a time with `pause` between, so no frame waits for it. */
export async function cafeArt(pause: () => Promise<void>): Promise<THREE.CanvasTexture> {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = TILE * 4;
  const out = sheet.getContext('2d')!;
  const r = random(90317);
  const N = 96;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  for (let i = 0; i <= SKETCHES.length; i++) {
    out.save();
    out.beginPath();
    out.rect((i % 4) * TILE, Math.floor(i / 4) * TILE, TILE, TILE);
    out.clip();
    out.translate((i % 4) * TILE, Math.floor(i / 4) * TILE);
    out.scale(TILE / 100, TILE / 100);
    if (i === SKETCHES.length) slate(out, r);
    else {
      SKETCHES[i](out, r);
      g.drawImage(sheet, (i % 4) * TILE, Math.floor(i / 4) * TILE, TILE, TILE, 0, 0, N, N);
      const px = g.getImageData(0, 0, N, N).data;
      for (const [count, size] of [[700, 7], [1500, 3.6], [1700, 2]]) {
        for (let k = 0; k < count; k++) {
          if (k % 450 === 449) await pause();
          const x = r() * 100, y = r() * 100;
          const at = (Math.floor((y * N) / 100) * N + Math.floor((x * N) / 100)) * 4;
          const light = 0.84 + r() * 0.3;
          const turn = Math.sin(x * 0.07 + y * 0.05) * 0.7 + (r() - 0.5) * 0.7;
          const half = size * (0.6 + r());
          line(out, `rgb(${px[at] * light},${px[at + 1] * light},${px[at + 2] * light * 0.96})`, size * (0.28 + r() * 0.24), x - half * Math.cos(turn), y - half * Math.sin(turn), x + half * Math.cos(turn), y + half * Math.sin(turn));
        }
      }
      // Old varnish: browner to the edges.
      const v = out.createRadialGradient(50, 50, 30, 50, 50, 74);
      v.addColorStop(0, 'rgba(120,80,20,0.1)');
      v.addColorStop(1, 'rgba(50,28,8,0.5)');
      out.fillStyle = v;
      out.fillRect(0, 0, 100, 100);
    }
    out.restore();
    await pause();
  }
  const t = new THREE.CanvasTexture(sheet);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A tile's corner and side in the sheet (from the foot, as textures count), a hair inside its edge. */
export const tileAt = (i: number): [number, number, number] => [(i % 4) / 4 + 0.002, 1 - (Math.floor(i / 4) + 1) / 4 + 0.002, 0.246];
