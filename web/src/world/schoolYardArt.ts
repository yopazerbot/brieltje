import * as THREE from 'three';

/**
 * What is painted and pasted at the school (world/schoolYard.ts), drawn in code: a sheet of children's things for the
 * windows, a mural and a chalkboard, and the games painted on the playground. Made up: nothing of the real school's.
 */

type C2D = CanvasRenderingContext2D;

export const random = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

function canvas(w: number, h: number): C2D {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d')!;
}

function texture(g: C2D): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(g.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The sheet: twelve squares of 256 px (4 by 3), then the mural and the board under them. As u0, v0, u1, v1. */
const SHEET = 1024, TALL = 1280;
export type Rect = [number, number, number, number];
const rect = (x: number, y: number, w: number, h: number): Rect => [x / SHEET, 1 - (y + h) / TALL, (x + w) / SHEET, 1 - y / TALL];
export const TILES: Rect[] = Array.from({ length: 12 }, (_, i) => rect((i % 4) * 256 + 2, Math.floor(i / 4) * 256 + 2, 252, 252));
/** Which of them are what: cut out of paper, and the crayon pictures */
export const CUT = [0, 1, 2, 0, 1];
export const DRAWN = [4, 5, 6, 7, 8, 9, 10, 11];
export const MURAL = rect(0, 768, 640, 512);
export const BOARD = rect(644, 772, 376, 376);

/** A six-pointed star cut out of folded paper, `kind` its cuts. */
function snowflake(g: C2D, kind: number): void {
  g.strokeStyle = '#f4f6f8';
  g.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    g.save();
    g.rotate((k * Math.PI) / 3);
    g.lineWidth = 13;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -108);
    for (const [at, reach] of kind ? [[44, 26], [78, 34]] : [[32, 20], [60, 36], [88, 20]]) {
      g.moveTo(-reach, -at - reach * 0.6);
      g.lineTo(0, -at);
      g.lineTo(reach, -at - reach * 0.6);
    }
    g.stroke();
    g.restore();
  }
}

function flower(g: C2D, petals: string, heart: string): void {
  g.fillStyle = petals;
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    g.beginPath();
    g.arc(Math.cos(a) * 58, Math.sin(a) * 58, 44, 0, 7);
    g.fill();
  }
  g.fillStyle = heart;
  g.beginPath();
  g.arc(0, 0, 36, 0, 7);
  g.fill();
}

/** Thick, shaky strokes, as with a wax crayon. */
function crayon(g: C2D, r: () => number, colour: string, points: [number, number][], width = 9): void {
  g.strokeStyle = colour;
  g.lineCap = g.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    g.globalAlpha = 0.75;
    g.lineWidth = width * (0.7 + r() * 0.5);
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x + (r() - 0.5) * 7, y + (r() - 0.5) * 7) : g.moveTo(x, y)));
    g.stroke();
  }
  g.globalAlpha = 1;
}

const scribble = (x0: number, y0: number, x1: number, y1: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [i % 2 ? x1 : x0, y0 + ((y1 - y0) * i) / (n - 1)]);
const ring = (x: number, y: number, r: number): [number, number][] => Array.from({ length: 15 }, (_, i) => [x + Math.cos(i * 0.45) * r, y + Math.sin(i * 0.45) * r]);

/** A sheet of paper with a drawing on it: a house, a tree, a cat or a rainbow; `second`: another child's of the same. */
function drawing(g: C2D, r: () => number, what: number, second: boolean): void {
  g.fillStyle = ['#f3efe4', '#e9eef2', '#f4e9d2', '#eef0e4'][(what + (second ? 2 : 0)) % 4];
  g.fillRect(-88, -116, 176, 232);
  if (second) {
    crayon(g, r, '#6fa3cf', scribble(-78, -104, 78, -84, 8), 12); // the sky as a strip along the top, and all of it leaning
    g.transform(-0.92, 0.05, 0.08, 0.86, 0, 12);
  }
  const wall = second ? '#5f7fae' : '#b5452f', fur = second ? '#6d6a68' : '#e0862c', fruit = second ? '#e3c23c' : '#c93a32';
  crayon(g, r, '#4f8f3f', [[-76, 92], [-30, 86], [20, 94], [76, 88]], 14);
  if (what === 0) {
    crayon(g, r, wall, scribble(-42, 6, 38, 78, 12), 8);
    crayon(g, r, '#5b3a29', [[-54, 4], [-2, -48], [50, 4], [-54, 4]]);
    crayon(g, r, '#e5b021', ring(52, -80, 17), 12);
  } else if (what === 1) {
    crayon(g, r, '#6b4a2f', [[0, 86], [-3, 20], [2, -10]], 18);
    for (const [x, y] of [[-26, -26], [22, -30], [0, -58]]) crayon(g, r, '#3f8a45', ring(x, y, 24), 18);
    for (const [x, y] of [[-20, -30], [18, -44], [4, -12]]) crayon(g, r, fruit, ring(x, y, 4), 8);
  } else if (what === 2) {
    crayon(g, r, fur, ring(0, 34, 36), 26);
    crayon(g, r, fur, ring(0, -28, 22), 22);
    crayon(g, r, fur, [[-28, -44], [-24, -74], [-8, -54], [10, -54], [26, -74], [28, -44]], 10);
    crayon(g, r, '#2b2622', ring(-10, -32, 3), 5);
    crayon(g, r, '#2b2622', ring(12, -32, 3), 5);
  } else {
    ['#c93a32', '#e08a2c', '#e5c32b', '#4c9a4c', '#3f6fb8'].forEach((c, k) => crayon(g, r, c, Array.from({ length: 12 }, (_, i) => [Math.cos(Math.PI - (i / 11) * Math.PI) * (78 - k * 12), 56 - Math.sin((i / 11) * Math.PI) * (112 - k * 12)] as [number, number]), 12));
  }
}

/** The windows' things, the mural and the board. `winter`: paper snowflakes in place of paper flowers. */
export function yardSheet(winter: boolean): THREE.CanvasTexture {
  const g = canvas(SHEET, TALL);
  const r = random(20261);
  for (let i = 0; i < 12; i++) {
    g.save();
    g.translate((i % 4) * 256 + 128, Math.floor(i / 4) * 256 + 128);
    if (i < 2) winter ? snowflake(g, i) : flower(g, i ? '#e6c23a' : '#d9688c', i ? '#b5632b' : '#f0d060');
    else if (i > 3) drawing(g, r, (i - 4) % 4, i > 7);
    else if (i === 2) {
      // A paper lantern's folded star
      g.fillStyle = winter ? '#d8b23c' : '#5f9fd0';
      g.beginPath();
      for (let k = 0; k < 10; k++) g.lineTo(Math.sin((k * Math.PI) / 5) * (k % 2 ? 46 : 112), -Math.cos((k * Math.PI) / 5) * (k % 2 ? 46 : 112));
      g.fill();
    } else {
      // Three painted hands on a strip of paper
      g.fillStyle = '#f1eee6';
      g.fillRect(-116, -62, 232, 124);
      ['#c94f3a', '#3f7fb8', '#57a052'].forEach((c, k) => hand(g, -74 + k * 74, 8, 25, c, (k - 1) * 0.2));
    }
    g.restore();
  }
  // The mural: a tree of painted hands on the shed's boards
  g.save();
  g.translate(320, 768);
  g.lineCap = 'round';
  g.strokeStyle = '#6d4c33';
  const limb = (x: number, y: number, a: number, long: number, wide: number) => {
    const x1 = x + Math.cos(a) * long, y1 = y - Math.sin(a) * long;
    g.lineWidth = wide;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x1, y1);
    g.stroke();
    if (wide > 9) for (const d of [-0.55, 0.05, 0.6]) limb(x1, y1, a + d + (r() - 0.5) * 0.2, long * 0.62, wide * 0.55);
  };
  limb(0, 505, Math.PI / 2, 190, 44);
  const greens = ['#5f9a45', '#86b04a', '#3f7f49', '#d9a531', '#c8693a', '#4b88a8'];
  for (let i = 0; i < 74; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r());
    hand(g, Math.cos(a) * d * 262, 178 + Math.sin(a) * d * 142, 19 + r() * 7, greens[Math.floor(r() * greens.length)], (r() - 0.5) * 2.2);
  }
  g.restore();
  // The chalkboard
  g.fillStyle = '#28332f';
  g.fillRect(644, 772, 376, 376);
  g.save();
  g.translate(832, 960);
  // Wiped many times: faint, wide strokes of old chalk
  g.strokeStyle = '#dfe4df';
  for (let i = 0; i < 30; i++) {
    const x = -165 + r() * 200, y = -160 + r() * 320;
    g.globalAlpha = 0.02 + r() * 0.04;
    g.lineWidth = 18 + r() * 26;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 60 + r() * 70, y + (r() - 0.5) * 50);
    g.stroke();
  }
  g.globalAlpha = 1;
  crayon(g, r, '#e9ece8', [[-140, 96], [-60, 84], [30, 98], [140, 88]], 6);
  crayon(g, r, '#e9ece8', [[-100, 90], [-100, 10], [-55, -34], [-8, 10], [-8, 90]], 6);
  crayon(g, r, '#e6d27a', ring(100, -96, 27), 6);
  crayon(g, r, '#d89aa8', ring(66, 34, 23), 6);
  crayon(g, r, '#d89aa8', [[66, 57], [66, 92]], 6);
  g.restore();
  return texture(g);
}

/** A painted hand: a palm and five fingers. */
function hand(g: C2D, x: number, y: number, size: number, colour: string, turn: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.fillStyle = g.strokeStyle = colour;
  g.lineCap = 'round';
  g.lineWidth = size * 0.36;
  g.beginPath();
  g.arc(0, 0, size * 0.6, 0, 7);
  g.fill();
  g.beginPath();
  for (const [a, l] of [[-0.55, 1.35], [-0.18, 1.55], [0.18, 1.5], [0.52, 1.3], [1.35, 1.1]]) {
    g.moveTo(0, 0);
    g.lineTo(Math.sin(a) * size * l, -Math.cos(a) * size * l);
  }
  g.stroke();
  g.restore();
}

/** The painted games' size (m): along the long block and across the yard. */
export const GAMES = { long: 20, wide: 6.2 };

/** The games painted on the concrete: a road to ride round with a crossing, and a caterpillar of ten numbers; worn by feet. */
export function yardGames(): THREE.CanvasTexture {
  const W = 2048, H = 1024;
  const g = canvas(W, H);
  const r = random(77123);
  g.scale(W / GAMES.long, H / GAMES.wide); // in metres from here on
  const road = (inset: number, round: number) => {
    g.beginPath();
    g.roundRect(inset, inset, GAMES.long - 2 * inset, GAMES.wide - 2 * inset, round);
    g.stroke();
  };
  g.strokeStyle = '#e8e6de';
  g.lineWidth = 0.08;
  road(0.12, 2.2);
  road(1.42, 1.1);
  g.lineWidth = 0.07;
  g.setLineDash([0.5, 0.45]);
  road(0.77, 1.65);
  g.setLineDash([]);
  // A crossing on either long side
  for (const y of [0.24, GAMES.wide - 1.34]) {
    g.clearRect(9.2, y - 0.02, 2.2, 1.14);
    g.fillStyle = '#e8e6de';
    for (let k = 0; k < 4; k++) g.fillRect(9.35 + k * 0.52, y, 0.28, 1.1);
  }
  // Arrows for the way round
  g.fillStyle = '#e3bf3a';
  for (const [x, y, d] of [[5, 0.45, 1], [15, 0.45, 1], [5, GAMES.wide - 0.45, -1], [15, GAMES.wide - 0.45, -1]] as const) {
    g.beginPath();
    for (const [a, b] of [[-0.45, -0.06], [0.05, -0.06], [0.05, -0.18], [0.45, 0], [0.05, 0.18], [0.05, 0.06], [-0.45, 0.06]]) g.lineTo(x + a * d, y + b);
    g.fill();
  }
  // The caterpillar
  const colours = ['#b0584b', '#c08d4e', '#c4ad55', '#6c9466', '#5d84a3'];
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 0.52px sans-serif';
  const at = (k: number): [number, number] => [4.2 + k * 1.02, GAMES.wide / 2 + Math.sin(k * 0.95) * 0.5];
  for (let k = 0; k < 10; k++) {
    const [x, y] = at(k);
    g.fillStyle = colours[k % 5];
    g.beginPath();
    g.arc(x, y, 0.5, 0, 7);
    g.fill();
    g.fillStyle = '#f2f0e8';
    // Upright for who walks along it from the street
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 2);
    g.fillText(String(k + 1), 0, 0.03);
    g.restore();
  }
  const [hx, hy] = [at(10)[0] + 0.12, at(10)[1]];
  g.fillStyle = '#5fa257';
  g.beginPath();
  g.arc(hx, hy, 0.62, 0, 7);
  g.fill();
  g.strokeStyle = '#2f5a34';
  g.lineWidth = 0.07;
  g.beginPath();
  g.arc(hx, hy + 0.08, 0.32, 0.3, Math.PI - 0.3);
  g.moveTo(hx - 0.2, hy - 0.58);
  g.lineTo(hx - 0.36, hy - 0.95);
  g.moveTo(hx + 0.2, hy - 0.58);
  g.lineTo(hx + 0.36, hy - 0.95);
  g.stroke();
  g.fillStyle = '#22301f';
  for (const d of [-0.2, 0.2]) {
    g.beginPath();
    g.arc(hx + d, hy - 0.16, 0.07, 0, 7);
    g.fill();
  }
  // Worn: thin all over, bare specks where the concrete's grains come through, and paler where most feet go
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 60000; i++) {
    g.globalAlpha = 0.25 + r() * 0.6;
    const s = 0.008 + r() * r() * 0.05;
    g.fillRect(r() * GAMES.long, r() * GAMES.wide, s, s * (0.5 + r()));
  }
  for (let i = 0; i < 110; i++) {
    const x = r() * GAMES.long, y = r() * GAMES.wide, s = 0.4 + r() * 1.3;
    const worn = g.createRadialGradient(x, y, 0, x, y, s);
    worn.addColorStop(0, `rgba(0,0,0,${0.2 + r() * 0.45})`);
    worn.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 1;
    g.fillStyle = worn;
    g.fillRect(x - s, y - s, 2 * s, 2 * s);
  }
  return texture(g);
}
