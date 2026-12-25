/**
 * The pictures on the walls of the cafés (tools/keet_rooms.py, tools/sparrenhof_rooms.py and tools/corner_cafe_rooms.py hang
 * them), painted in code when a café is first near on Medium and up: a sketch of blocks and curves, then some thousands of
 * brush strokes that take their colour from it, so they read as small old oil paintings. After them a slate with chalk, and
 * for the café on the corner a racing pigeon and two photographs brown with age. All made up, and no lettering.
 * One sheet of four by four tiles, the same one for every café. Painted in a worker (world/cafeArt.ts): nothing of the page
 * or of three.js in here.
 */
const TILE = 384;
type C2D = CanvasRenderingContext2D;
type Sketch = (g: C2D, r: () => number) => void;

const random = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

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
  (g) => { // garden flowers in a blue jug on a table, the light from the left
    const q = random(4711);
    wash(g, [[0, '#6b6146'], [0.6, '#5b4d37'], [1, '#43372a']]);
    // The wall in broad strokes, all one way: olive where the light falls on it, brown and dark behind the bunch.
    for (let k = 0; k < 150; k++) {
      const x = q() * 104 - 2, y = q() * 80, far = Math.min(1, Math.hypot(x - 14, y - 16) / 88), tone = q();
      g.globalAlpha = 0.34 + 0.3 * tone;
      line(g, far < 0.32 ? '#978a63' : far < 0.55 ? (tone < 0.5 ? '#7a6d4c' : '#6d6548') : far < 0.8 ? (tone < 0.5 ? '#574a35' : '#4d4632') : '#392f24', 7 + q() * 4, x - 9, y + 6, x + 9, y - 6);
    }
    g.globalAlpha = 1;
    shape(g, '#7d5c3a', 0, 81, 100, 77, 100, 100, 0, 100); // the table, lit from the left
    for (let k = 0; k < 40; k++) {
      const x = q() * 100, y = 80 + q() * 19;
      g.globalAlpha = 0.45;
      line(g, x < 45 ? '#a17a4c' : x < 70 ? '#7c5a38' : '#553d28', 2.6, x - 10, y + 0.4, x + 10, y - 0.4);
    }
    g.globalAlpha = 1;
    blob(g, 'rgba(38,26,16,0.62)', 70, 90.4, 20, 3.6, -0.04); // what the jug keeps the light from
    shape(g, '#3f5f72', 42, 58, 58, 58, 56.4, 66, 62, 75, 61, 84, 57, 91, 43, 91, 39, 84, 38, 75, 43.6, 66);
    shape(g, '#26394a', 54, 58, 58, 58, 56.4, 66, 62, 75, 61, 84, 57, 91, 51, 91, 56, 82, 56, 74, 52.6, 66);
    line(g, '#8fb2be', 2.2, 43, 71, 41.6, 77, 43, 84);
    line(g, '#dbe6e2', 1.1, 43.4, 73, 42.8, 77);
    for (const [x, y, u, v] of [[24, 44, 40, 50], [28, 24, 38, 36], [76, 44, 62, 50], [74, 22, 62, 34], [50, 8, 50, 22], [36, 56, 44, 52], [66, 57, 58, 52], [18, 34, 32, 42], [82, 34, 68, 42]] as const) {
      line(g, '#3d4a28', 1.1, x, y, u, v); // leaves between them
      blob(g, y < 30 ? '#5d6b38' : '#46552e', (x * 2 + u) / 3, (y * 2 + v) / 3, 6.4, 2.7, Math.atan2(v - y, u - x));
      line(g, '#8a9458', 0.6, x, y, (x + u) / 2, (y + v) / 2);
    }
    const rose = (x: number, y: number, s: number, dark: string, mid: string, pale: string) => {
      blob(g, dark, x + 0.8 * s, y + 0.8 * s, 9.4 * s, 8.8 * s);
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785 + x;
        blob(g, k % 2 ? mid : dark, x + Math.cos(a) * 5.4 * s, y + Math.sin(a) * 5 * s, 4.2 * s, 3.1 * s, a + 1.57);
      }
      blob(g, mid, x - 1.4 * s, y - 1.4 * s, 5.6 * s, 5 * s);
      blob(g, pale, x - 3.6 * s, y - 3.8 * s, 3.8 * s, 2.7 * s, -0.7);
      blob(g, pale, x - 0.4 * s, y - 2.6 * s, 2.6 * s, 1.5 * s, -0.4);
      blob(g, dark, x + 0.6 * s, y - 0.4 * s, 1.9 * s, 1.5 * s);
    };
    rose(36, 25, 1.0, '#8a5b4a', '#d2a184', '#f0d9bf');
    rose(63, 24, 0.95, '#7d2c22', '#b4452f', '#dd8264');
    rose(29, 43, 0.92, '#9b7426', '#d5ab48', '#f0d98c');
    rose(71, 43, 0.96, '#8d857a', '#d9d0c0', '#f5efe2');
    rose(50, 38, 1.2, '#701f26', '#ab3440', '#d9797c');
    rose(49, 16, 0.8, '#4f3a62', '#7f629a', '#b49cc4');
    rose(44, 55, 0.7, '#9a5a30', '#cf8a4a', '#eec08a');
    rose(60, 55, 0.66, '#7d4a58', '#b9788a', '#e2b3bd');
    blob(g, '#7a2a1c', 21, 87.6, 5.6, 5.1); // an apple beside it
    blob(g, '#b5492c', 19.8, 86.4, 4.1, 3.7);
    blob(g, '#e3a06a', 18.4, 84.8, 1.4, 1);
    for (const [x, y, c] of [[34, 93, '#d2a184'], [78, 86, '#b4452f']] as const) blob(g, c, x, y, 2.4, 1.1, 0.3); // fallen petals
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

/** The browns of an old photograph, from 0 (dark) to 255. */
const sepia = (v: number): string => `rgb(${Math.round(16 + v * 0.93)},${Math.round(11 + v * 0.79)},${Math.round(8 + v * 0.58)})`;
/** Its grain, a few pale spots, and darker towards the edges. */
const aged = (g: C2D, r: () => number): void => {
  for (let k = 0; k < 1500; k++) {
    g.fillStyle = r() < 0.5 ? 'rgba(40,24,10,0.13)' : 'rgba(255,238,205,0.11)';
    g.fillRect(r() * 100, r() * 100, 0.5, 0.5);
  }
  for (let k = 0; k < 7; k++) blob(g, 'rgba(255,240,210,0.16)', r() * 100, r() * 100, 0.6 + r() * 1.6);
  const v = g.createRadialGradient(50, 50, 28, 50, 50, 70);
  v.addColorStop(0, 'rgba(60,36,14,0)');
  v.addColorStop(1, 'rgba(48,28,10,0.55)');
  g.fillStyle = v;
  g.fillRect(0, 0, 100, 100);
};
/** Someone in a club's picture: their head at (x, y), folded arms, a striped shirt. */
const member = (g: C2D, r: () => number, x: number, y: number, kind: number): void => {
  const shirt = sepia(kind ? 58 : 176 + r() * 12), dark = sepia(kind ? 40 : 66), skin = sepia(186 + r() * 26), hair = sepia(34 + r() * 70);
  shape(g, shirt, x - 2, y + 4.4, x + 2, y + 4.4, x + 6.4, y + 7.2, x + 6.2, y + 28, x - 6.2, y + 28, x - 6.4, y + 7.2);
  if (!kind) for (const k of [-4.1, -1.4, 1.4, 4.1]) line(g, dark, 1.1, x + k, y + 6.6, x + k * 1.02, y + 27);
  line(g, shirt, 3, x - 6.2, y + 9, x - 5.6, y + 16.5, x + 3.6, y + 15.2);
  line(g, shirt, 3, x + 6.2, y + 9, x + 5.6, y + 17, x - 3, y + 17.4);
  line(g, 'rgba(30,18,8,0.4)', 0.5, x - 5, y + 18.6, x + 4.6, y + 18.4);
  blob(g, skin, x + 4.4, y + 15, 1.3, 1);
  blob(g, skin, x - 3.6, y + 17.2, 1.3, 1);
  shape(g, skin, x - 1.3, y + 2, x + 1.3, y + 2, x + 1.6, y + 5.4, x, y + 6.8, x - 1.6, y + 5.4);
  blob(g, hair, x, y - 0.7, 3.05, 3.6);
  blob(g, skin, x + 0.1, y + 0.5, 2.55, 3.3);
  if (r() < 0.35) { // a cap
    blob(g, sepia(62), x, y - 2.6, 3.4, 1.7);
    blob(g, sepia(44), x + 0.8, y - 1.5, 2.8, 0.7);
  }
  for (const s of [-1, 1]) blob(g, 'rgba(38,22,10,0.75)', x + 0.1 + s * 0.95, y + 0.3, 0.34, 0.28);
  line(g, 'rgba(70,38,20,0.6)', 0.35, x - 0.7, y + 2.1, x + 0.9, y + 2.1);
  blob(g, 'rgba(60,34,14,0.25)', x + 1.6, y + 0.9, 0.9, 2.4);
};

/** After the slate, and whether each gets brush strokes over it. */
const MORE: [Sketch, boolean][] = [
  [(g) => { // a racing pigeon on its ledge
    wash(g, [[0, '#7f8b80'], [0.6, '#b9ab86'], [1, '#8d7650']]);
    shape(g, '#5e4630', 0, 75, 100, 73, 100, 100, 0, 100);
    shape(g, '#8a6b49', 0, 75, 100, 73, 100, 77, 0, 79);
    for (const x of [47, 55]) line(g, '#b24a38', 1.8, x, 62, x + 1, 74, x + 6, 74.5);
    shape(g, '#4b5561', 32, 53, 6, 71, 9, 77, 38, 66);
    blob(g, '#77848f', 46, 53, 22, 13, 0.32);
    blob(g, '#8995a0', 62, 47, 13, 13.5);
    shape(g, '#5d7a6a', 54, 41, 62, 24, 75, 26, 74, 43, 66, 50);
    shape(g, '#7a5c80', 60, 42, 66, 31, 73.5, 34, 73, 45, 66, 50);
    blob(g, '#66737f', 68.5, 23.5, 7.4, 6.6);
    blob(g, '#a3afb9', 41, 52, 20, 8.6, 0.42);
    for (const k of [0, 6.5]) line(g, '#23272d', 2.6, 34 - k, 45 + k * 0.1, 31 - k, 58 + k * 0.5);
    shape(g, '#39424c', 26, 52, 8, 66, 12, 69, 34, 61);
    shape(g, '#3b342c', 75, 23, 82.5, 27.4, 75, 27.8);
    blob(g, '#ece7dc', 75.4, 22.6, 1.5, 1.2);
    blob(g, '#d8742c', 70.6, 22.4, 1.75);
    blob(g, '#17120e', 70.8, 22.4, 0.85);
  }, true],
  [(g, r) => { // a village square long ago
    wash(g, [[0, sepia(214)], [1, sepia(236)]], 0, 64);
    for (let k = 0; k < 6; k++) blob(g, sepia(226), r() * 100, 10 + r() * 24, 14, 3);
    shape(g, sepia(112), 41, 66, 41, 31, 53, 31, 53, 66);
    shape(g, sepia(78), 39.6, 31.6, 47, 7, 54.4, 31.6);
    line(g, sepia(70), 0.7, 47, 8, 47, 3.4);
    line(g, sepia(70), 0.6, 45.6, 5, 48.4, 5);
    shape(g, sepia(138), 53, 66, 53, 46, 76, 46, 76, 66);
    shape(g, sepia(88), 52, 47, 57, 35, 73, 35, 78, 47);
    for (const x of [58, 64, 70]) blob(g, sepia(60), x, 55, 1.7, 5);
    blob(g, sepia(54), 47, 42, 1.8, 3.6);
    blob(g, sepia(188), 47, 35.6, 2);
    shape(g, sepia(58), 44.6, 66, 44.6, 57, 47, 54, 49.4, 57, 49.4, 66);
    for (const [x, w, h, c] of [[10, 14, 17, 150], [24, 15, 21, 128], [78, 14, 18, 160]] as const) {
      g.fillStyle = sepia(c);
      g.fillRect(x, 67 - h, w, h);
      shape(g, sepia(c - 62), x - 1, 67 - h, x + w + 1, 67 - h, x + w - 2, 59 - h, x + 2, 59 - h);
      for (const k of [0.25, 0.72]) for (const q of [0.3, 0.72]) {
        g.fillStyle = sepia(52);
        g.fillRect(x + w * k - 1.1, 67 - h + h * q - 1.6, 2.2, 3.4);
      }
    }
    wash(g, [[0, sepia(186)], [0.4, sepia(172)], [1, sepia(128)]], 66, 100);
    for (let k = 0; k < 260; k++) {
      const y = 67 + r() ** 1.4 * 33;
      line(g, r() < 0.5 ? 'rgba(48,28,12,0.2)' : 'rgba(255,236,200,0.16)', 0.3 + (y - 66) * 0.012, r() * 100, y, r() * 3 - 1.5 + r() * 100, y);
    }
    for (const x of [16, 86]) { // two bare trees
      line(g, sepia(46), 1.3, x, 71, x + 0.4, 48);
      for (let k = 0; k < 16; k++) line(g, sepia(52), 0.45, x + 0.3, 57 - k * 0.6, x + (k % 2 ? 1 : -1) * (3 + r() * 5), 47 - r() * 13);
    }
    blob(g, 'rgba(40,24,10,0.35)', 60, 80.5, 13, 1.4); // a horse before a cart
    blob(g, sepia(60), 52, 74.4, 5.2, 2.7);
    shape(g, sepia(56), 48.6, 73, 45, 67.6, 43, 70.4, 46.6, 75);
    for (const x of [48.6, 50, 54.6, 56]) line(g, sepia(48), 0.8, x, 75, x, 80.4);
    shape(g, sepia(92), 59, 72, 72, 72, 71, 76.6, 60, 76.6);
    line(g, sepia(60), 0.6, 54, 74, 61, 75);
    g.strokeStyle = sepia(44);
    g.lineWidth = 0.7;
    g.beginPath();
    g.arc(65.4, 77, 3.6, 0, 7);
    g.stroke();
    for (const [x, y, s] of [[30, 77, 1], [33.6, 77.6, 0.94], [76, 73, 0.72], [38, 71, 0.6]] as const) {
      line(g, sepia(40), 2.4 * s, x, y - 5.4 * s, x, y);
      blob(g, sepia(176), x, y - 8 * s, 0.95 * s, 1.2 * s);
      blob(g, sepia(36), x, y - 9 * s, 1.3 * s, 0.6 * s);
    }
    aged(g, r);
  }, false],
  [(g, r) => { // the club, on the day it had its picture taken
    wash(g, [[0, sepia(96)], [1, sepia(122)]], 0, 76);
    for (let y = 0; y < 76; y += 3.1) {
      line(g, 'rgba(210,180,140,0.2)', 0.4, 0, y, 100, y);
      for (let x = (y / 3.1) % 2 ? 0 : 3.6; x < 100; x += 7.2) line(g, 'rgba(210,180,140,0.17)', 0.4, x, y, x, y + 3.1);
    }
    wash(g, [[0, sepia(158)], [1, sepia(118)]], 76, 100);
    for (let k = 0; k < 7; k++) member(g, r, 13.5 + k * 12.2, 30.5 + (r() - 0.5) * 3.4, k === 3 ? 1 : 0);
    for (let k = 0; k < 6; k++) {
      const x = 19.6 + k * 12.2, y = 49.5 + (r() - 0.5) * 2.2;
      member(g, r, x, y, 0);
      shape(g, sepia(205), x - 6, y + 26, x + 6, y + 26, x + 6.4, y + 33, x - 6.4, y + 33);
      for (const s of [-3.4, 3.4]) line(g, sepia(60), 3, x + s, y + 33.4, x + s * 1.04, y + 40);
    }
    blob(g, 'rgba(30,18,8,0.4)', 50, 87.6, 5.4, 1);
    blob(g, sepia(142), 50, 83.4, 4.4);
    for (const k of [-1, 0, 1]) line(g, sepia(80), 0.4, 46.4, 83.4 + k * 1.9, 50, 82.8 + k * 2.2, 53.6, 83.4 + k * 1.9);
    blob(g, 'rgba(255,240,210,0.35)', 48.6, 81.6, 1.2);
    aged(g, r);
  }, false],
];

/** The sheet, painted on a canvas `blank` makes; `pause` now and then between the strokes, so no frame of a page waits for it (a worker needs none). */
export async function paintSheet<T extends HTMLCanvasElement | OffscreenCanvas>(blank: (side: number) => T, pause?: () => Promise<void>): Promise<T> {
  const N = 96;
  const sheet = blank(TILE * 4), c = blank(N);
  // Kept in memory, not on the graphics chip: each painting is read back for its strokes, and on the chip that made the whole
  // browser wait for all it still had to draw, the game too (2.3 s in one frame, from a worker as well).
  const out = sheet.getContext('2d', { willReadFrequently: true }) as C2D;
  const g = c.getContext('2d', { willReadFrequently: true }) as C2D;
  const r = random(90317);
  for (let i = 0; i <= SKETCHES.length + MORE.length; i++) {
    const [more, strokes] = MORE[i - SKETCHES.length - 1] ?? [null, true];
    out.save();
    out.beginPath();
    out.rect((i % 4) * TILE, Math.floor(i / 4) * TILE, TILE, TILE);
    out.clip();
    out.translate((i % 4) * TILE, Math.floor(i / 4) * TILE);
    out.scale(TILE / 100, TILE / 100);
    if (i === SKETCHES.length) slate(out, r);
    else if (!strokes) more!(out, r);
    else {
      (more ?? SKETCHES[i])(out, r);
      g.drawImage(sheet as CanvasImageSource, (i % 4) * TILE, Math.floor(i / 4) * TILE, TILE, TILE, 0, 0, N, N);
      const px = g.getImageData(0, 0, N, N).data;
      const calm = i === SKETCHES.length - 1 ? 0.45 : 1; // a wall and a table: strokes as light as each other
      for (const [count, size] of [[700, 7], [1500, 3.6], [1700, 2]]) {
        for (let k = 0; k < count; k++) {
          if (pause && k % 450 === 449) await pause();
          const x = r() * 100, y = r() * 100;
          const at = (Math.floor((y * N) / 100) * N + Math.floor((x * N) / 100)) * 4;
          const light = 0.99 + (r() - 0.5) * 0.3 * calm;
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
    if (pause) await pause();
  }
  return sheet;
}
