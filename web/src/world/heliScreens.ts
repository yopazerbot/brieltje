import { DIALS, handAt, type Dial, type DialName, type Flying, values } from './heliReadings';

/**
 * The pictures on the helicopter's panel (world/heliCockpit.ts), drawn here on canvases: the faces of the six dials and
 * the marks on the plates once, the pilots' screens (how it lies in the air, its speed, height, climb and heading) and
 * the middle one (the rotor, the engines, the fuel, and the village from above as it turns under you) as they change.
 * Our own simple design: no maker, no words, only numbers and what they count in.
 */

const FONT = 'Bahnschrift, "DIN Alternate", "Roboto Condensed", Arial, sans-serif';
const COLOURS = { green: '#35c46a', amber: '#f0a92a', red: '#e8412f' } as const;
const WHITE = '#eef1f4';
const GREY = '#8c959f';
const DARK = '#07090c';

/** Where each part of the painted plate lies on it: x, y from the top left, width, height (of its side). */
export type Atlas = Record<string, [number, number, number, number]>;
type G = CanvasRenderingContext2D;

const canvas = (w: number, h: number): [HTMLCanvasElement, G] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};

function text(g: G, s: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = 'center', weight = 600): void {
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = colour;
  g.fillText(s, x, y);
}

function line(g: G, x0: number, y0: number, x1: number, y1: number, w: number, colour: string): void {
  g.strokeStyle = colour;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

/** A dial's face in the square at (0, 0) of `s` px. */
function face(g: G, s: number, d: Dial): void {
  const c = s / 2;
  g.fillStyle = '#0b0c0e';
  g.fillRect(0, 0, s, s);
  const at = (v: number, r: number): [number, number] => {
    const a = handAt(d, v);
    return [c + Math.sin(a) * r * c, c - Math.cos(a) * r * c];
  };
  for (const [from, to, colour] of d.bands) {
    g.strokeStyle = COLOURS[colour];
    g.lineWidth = s * 0.028;
    g.beginPath();
    g.arc(c, c, c * 0.93, handAt(d, from) - Math.PI / 2, handAt(d, to) - Math.PI / 2);
    g.stroke();
  }
  for (let v = d.from; v <= d.to + 1e-6; v += d.minor) {
    const long = Math.abs(v / d.step - Math.round(v / d.step)) < 1e-6;
    line(g, ...at(v, long ? 0.76 : 0.83), ...at(v, 0.92), long ? s * 0.016 : s * 0.008, WHITE);
    if (long) text(g, String(Math.abs(v)), ...at(v, 0.58), s * 0.105, WHITE);
  }
  text(g, d.unit, c, c + s * (d === DIALS.climb ? 0.2 : 0.24), s * 0.075, GREY);
}

/** Small signs without words for the lit keys: a lamp, a fan, the wipers, the beacon, warmth, a lock, the sun, a swap. */
const GLYPHS: ((g: G) => void)[] = [
  (g) => { g.arc(-2, 0, 7, Math.PI / 2, -Math.PI / 2); g.closePath(); for (const y of [-6, 0, 6]) { g.moveTo(4, y); g.lineTo(12, y); } },
  (g) => { for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; g.moveTo(0, 0); g.quadraticCurveTo(12 * Math.cos(a + 0.7), 12 * Math.sin(a + 0.7), 11 * Math.cos(a), 11 * Math.sin(a)); g.lineTo(0, 0); } },
  (g) => { g.arc(0, 10, 18, -Math.PI * 0.8, -Math.PI * 0.2); g.moveTo(0, 10); g.lineTo(9, -6); },
  (g) => { g.moveTo(-8, 8); g.lineTo(8, 8); g.moveTo(-5, 8); g.arc(0, 1, 5, Math.PI, 0); g.lineTo(5, 8); for (const a of [-2.4, -1.57, -0.74]) { g.moveTo(8 * Math.cos(a), 1 + 8 * Math.sin(a)); g.lineTo(13 * Math.cos(a), 1 + 13 * Math.sin(a)); } },
  (g) => { for (const x of [-7, 0, 7]) { g.moveTo(x, 10); g.bezierCurveTo(x - 6, 4, x + 6, -4, x, -10); } },
  (g) => { g.rect(-8, -1, 16, 11); g.moveTo(-5, -1); g.arc(0, -5, 5, Math.PI, 0); g.lineTo(5, -1); },
  (g) => { g.arc(0, 0, 5, 0, Math.PI * 2); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.moveTo(8 * Math.cos(a), 8 * Math.sin(a)); g.lineTo(12 * Math.cos(a), 12 * Math.sin(a)); } },
  (g) => { g.moveTo(-10, -4); g.lineTo(9, -4); g.lineTo(4, -9); g.moveTo(10, 5); g.lineTo(-9, 5); g.lineTo(-4, 10); },
];

/** The dials' faces and the plates' marks, once: `px` a side. */
export function paintPlate(atlas: Atlas, px = 1024): HTMLCanvasElement {
  const [c, g] = canvas(px, px);
  g.fillStyle = '#0a0b0c';
  g.fillRect(0, 0, px, px);
  const on = (name: string, draw: (w: number, h: number) => void): void => {
    const [x, y, w, h] = atlas[name].map((v) => v * px);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    draw(w, h);
    g.restore();
  };
  for (const name of Object.keys(DIALS) as DialName[]) on(name, (w) => face(g, w, DIALS[name]));
  // The radios: a window with two numbers in it, a stroke over each key.
  for (const [name, a, b] of [['radio', '122.80', '118.35'], ['radio2', '127.15', '121.50']] as const) {
    on(name, (w, h) => {
      g.fillStyle = '#0d0f11';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#04120d';
      g.beginPath();
      g.roundRect(w * 0.05, h * 0.1, w * 0.68, h * 0.46, 6);
      g.fill();
      text(g, a, w * 0.22, h * 0.34, h * 0.32, '#62e6b0');
      text(g, b, w * 0.55, h * 0.34, h * 0.32, '#2f8f6c');
      for (let k = 0; k < 5; k++) line(g, w * (0.075 + k * 0.1117), h * 0.63, w * (0.135 + k * 0.1117), h * 0.63, 2, GREY);
      g.strokeStyle = GREY;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(w * 0.893, h * 0.5, h * 0.38, -2.4, -0.74);
      g.stroke();
    });
  }
  on('keypad', (w, h) => {
    g.fillStyle = '#0d0f11';
    g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 5; k++) {
        g.fillStyle = (r * 5 + k) % 7 === 3 ? COLOURS.green : '#aab2ba';
        g.beginPath();
        g.arc(w * (0.149 + k * 0.1144), h * (0.06 + r * 0.232), 3, 0, Math.PI * 2);
        g.fill();
      }
    }
    for (const [y, r] of [[0.29, 0.2], [0.75, 0.15]]) {
      for (let i = 0; i <= 8; i++) {
        const a = -Math.PI * 1.2 + (i * Math.PI * 1.4) / 8;
        line(g, w * 0.83 + Math.cos(a) * h * r, h * y + Math.sin(a) * h * r, w * 0.83 + Math.cos(a) * h * (r + 0.035), h * y + Math.sin(a) * h * (r + 0.035), 2, WHITE);
      }
    }
  });
  on('engines', (w, h) => {
    g.fillStyle = '#0d0f11';
    g.fillRect(0, 0, w, h);
    for (const [i, x] of [0.26, 0.74].entries()) {
      text(g, String(i + 1), w * (x + (i ? 0.17 : -0.17)), h * 0.3, h * 0.17, WHITE);
      g.strokeStyle = GREY;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(w * (x - 0.1), h * 0.02, w * 0.2, h * 0.66, 8);
      g.stroke();
    }
    for (let k = 0; k < 4; k++) {
      line(g, w * (0.085 + k * 0.277), h * 0.72, w * (0.085 + k * 0.277), h * 0.78, 3, WHITE);
      line(g, w * (0.055 + k * 0.277), h * 0.97, w * (0.115 + k * 0.277), h * 0.97, 3, k === 2 ? COLOURS.amber : GREY);
    }
  });
  on('overhead', (w, h) => {
    g.fillStyle = '#101214';
    g.fillRect(0, 0, w, h);
    const [px0, py0] = [w / 0.32, h / 0.26]; // the plate in metres
    for (let r = 0; r < 3; r++) {
      const y = (0.125 - (0.095 - r * 0.048)) * py0;
      for (let k = 0; k < 8; k++) {
        const x = (0.16 - 0.135 + k * 0.0386) * px0;
        line(g, x, y - h * 0.09, x, y - h * 0.065, 2.5, WHITE);
        line(g, x - 6, y + h * 0.075, x + 6, y + h * 0.075, 2, GREY);
      }
      for (const k of [0, 3, 6]) {
        const x = (0.16 - 0.135 + (k - 0.42) * 0.0386) * px0;
        const to = (0.16 - 0.135 + (Math.min(7, k + 2) + 0.42) * 0.0386) * px0;
        g.strokeStyle = 'rgba(170, 178, 186, 0.45)';
        g.lineWidth = 1.5;
        g.strokeRect(x, y - h * 0.105, to - x, h * 0.2);
      }
    }
    for (let r = 0; r < 2; r++) for (let k = 0; k < 10; k++) {
      const x = (0.16 - 0.1395 + k * 0.031) * px0;
      const y = (0.125 + 0.062 + r * 0.038) * py0;
      text(g, String([5, 5, 10, 3, 15, 5, 7, 20, 5, 10][(k + r * 3) % 10]), x, y + h * 0.068, h * 0.042, GREY);
    }
  });
  on('lights', (w, h) => {
    g.fillStyle = '#060708';
    g.fillRect(0, 0, w, h);
    const lit: (keyof typeof COLOURS | null)[] = [null, null, 'green', null, null, 'green', null, null];
    lit.forEach((colour, i) => {
      g.fillStyle = colour ? COLOURS[colour] : i % 3 ? '#22190a' : '#240c09';
      g.globalAlpha = colour ? 0.8 : 1;
      g.beginPath();
      g.roundRect((w * (i + 0.09)) / 8, h * 0.18, (w * 0.82) / 8, h * 0.64, 5);
      g.fill();
      g.globalAlpha = 1;
    });
  });
  on('card', (w, h) => {
    g.fillStyle = '#0b0c0e';
    g.fillRect(0, 0, w, h);
    for (let deg = 0; deg < 360; deg += 10) {
      const x = w * (1 - deg / 360);
      const long = deg % 30 === 0;
      for (const over of deg ? [0] : [0, -w]) {
        line(g, x + over, h * (long ? 0.62 : 0.76), x + over, h, 3, WHITE);
        if (long) text(g, String(deg / 10), x + over, h * 0.34, h * 0.52, deg === 0 ? '#ff6a52' : WHITE);
      }
    }
  });
  for (const [name, colour] of [['white', WHITE], ['amber', COLOURS.amber], ['red', COLOURS.red], ['green', COLOURS.green], ['lamp', '#fff0d8']] as const) {
    on(name, (w, h) => {
      g.fillStyle = colour;
      g.fillRect(0, 0, w, h);
    });
  }
  on('glyphs', (w, h) => {
    g.fillStyle = '#17191c';
    g.fillRect(0, 0, w, h);
    GLYPHS.forEach((draw, i) => {
      g.save();
      g.translate((w * (i + 0.5)) / 8, h / 2);
      g.scale(h / 40, h / 40);
      g.strokeStyle = i === 3 || i === 6 ? '#7fe0a6' : WHITE;
      g.lineWidth = 2.4;
      g.lineCap = 'round';
      g.beginPath();
      draw(g);
      g.stroke();
      g.restore();
    });
  });
  return c;
}

const DEG = 180 / Math.PI;

/** The pilots' screen: how it lies in the air, its speed, height and climb, its heading. */
export class FlightScreen {
  readonly canvas: HTMLCanvasElement;
  private g: G;
  private shown = '';

  constructor(readonly w = 400, readonly h = 508) {
    [this.canvas, this.g] = canvas(w, h);
  }

  /** Drawn for how it flies now; true when the picture changed. `dark`: not on yet (0) to on (1). */
  draw(s: Flying, head: number, on: number): boolean {
    const v = values(s);
    const word = on <= 0 ? 'off' : [(s.pitch * 400).toFixed(0), (s.roll * 400).toFixed(0), v.speed.toFixed(1), v.height.toFixed(1), v.climb.toFixed(1), head.toFixed(1), on.toFixed(2)].join();
    if (word === this.shown) return false;
    this.shown = word;
    const { g, w, h } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = DARK;
    g.fillRect(0, 0, w, h);
    if (on <= 0) return true;
    g.globalAlpha = on;
    const [cx, cy, view] = [w / 2, 178, 356]; // the horizon's window: the upper part
    const k = 5.4; // px a degree
    g.save();
    g.beginPath();
    g.rect(0, 0, w, view);
    g.clip();
    g.translate(cx, cy);
    g.rotate(-s.roll);
    g.translate(0, -s.pitch * DEG * k);
    const sky = g.createLinearGradient(0, -300, 0, 0);
    sky.addColorStop(0, '#0d3f86');
    sky.addColorStop(1, '#2f83cf');
    g.fillStyle = sky;
    g.fillRect(-600, -900, 1200, 900);
    const ground = g.createLinearGradient(0, 0, 0, 260);
    ground.addColorStop(0, '#80552a');
    ground.addColorStop(1, '#43290f');
    g.fillStyle = ground;
    g.fillRect(-600, 0, 1200, 900);
    line(g, -600, 0, 600, 0, 3, '#ffffff');
    for (let d = -40; d <= 40; d += 5) {
      if (!d) continue;
      const half = d % 10 ? 22 : 46;
      line(g, -half, -d * k, half, -d * k, 2, '#ffffff');
      if (d % 10 === 0) for (const x of [-half - 16, half + 16]) text(g, String(Math.abs(d)), x, -d * k, 17, '#ffffff');
    }
    g.restore();
    // The bank: a fixed arc, a mark that turns with the horizon.
    g.save();
    g.translate(cx, cy);
    g.strokeStyle = WHITE;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(0, 0, 138, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05);
    g.stroke();
    for (const d of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) {
      const a = d / DEG;
      const r = d % 30 ? 147 : 154;
      line(g, Math.sin(a) * 138, -Math.cos(a) * 138, Math.sin(a) * r, -Math.cos(a) * r, 2.5, WHITE);
    }
    g.fillStyle = WHITE;
    g.beginPath();
    g.moveTo(0, -139);
    g.lineTo(-9, -155);
    g.lineTo(9, -155);
    g.fill();
    g.rotate(-s.roll);
    g.fillStyle = '#ffd23c';
    g.beginPath();
    g.moveTo(0, -136);
    g.lineTo(-10, -119);
    g.lineTo(10, -119);
    g.fill();
    g.restore();
    // The machine itself: yellow, fixed.
    for (const x of [-1, 1]) {
      g.strokeStyle = '#101010';
      for (const [wide, colour] of [[9, '#0c0c0c'], [5, '#ffd23c']] as const) {
        g.strokeStyle = colour;
        g.lineWidth = wide;
        g.beginPath();
        g.moveTo(cx + x * 82, cy);
        g.lineTo(cx + x * 34, cy);
        g.lineTo(cx + x * 34, cy + 13);
        g.stroke();
      }
    }
    g.fillStyle = '#ffd23c';
    g.fillRect(cx - 4, cy - 4, 8, 8);
    this.tape(0, 34, 66, 290, v.speed, 2.1, 10, 20, 'left', 'km/h');
    this.tape(w - 66, 34, 66, 290, v.height, 1.9, 10, 20, 'right', 'm');
    // The climb: a bar beside the height, from the middle.
    const x = w - 80;
    g.fillStyle = 'rgba(5, 8, 12, 0.6)';
    g.fillRect(x - 5, 64, 14, 230);
    const y = 179 - Math.max(-10, Math.min(10, v.climb)) * 11;
    g.fillStyle = '#6fe39d';
    g.fillRect(x - 3, Math.min(179, y), 10, Math.max(2, Math.abs(y - 179)));
    for (const m of [-10, -5, 0, 5, 10]) line(g, x - 5, 179 - m * 11, x + 9, 179 - m * 11, m ? 1.5 : 2.5, WHITE);
    this.rose(head);
    g.globalAlpha = 1;
    return true;
  }

  /** A band of numbers that slides past a window with the number now. */
  private tape(x: number, y: number, w: number, h: number, v: number, k: number, step: number, label: number, side: 'left' | 'right', unit: string): void {
    const { g } = this;
    const mid = y + h / 2;
    g.save();
    g.fillStyle = 'rgba(5, 8, 12, 0.62)';
    g.fillRect(x, y, w, h);
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    const edge = side === 'left' ? x + w : x;
    const into = side === 'left' ? -1 : 1;
    for (let m = Math.max(0, Math.ceil((v - h / 2 / k) / step) * step); m <= v + h / 2 / k; m += step) {
      const at = mid - (m - v) * k;
      line(g, edge, at, edge + into * (m % label ? 8 : 13), at, 2, WHITE);
      if (m % label === 0) text(g, String(m), edge + into * 17, at, 19, WHITE, side === 'left' ? 'right' : 'left');
    }
    g.restore();
    g.fillStyle = '#05070a';
    g.strokeStyle = WHITE;
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(x + 1, mid - 19, w - 2, 38, 5);
    g.fill();
    g.stroke();
    text(g, String(Math.round(v)), x + w / 2, mid + 1, 28, '#ffffff', 'center', 700);
    g.fillStyle = 'rgba(5, 8, 12, 0.62)';
    g.fillRect(x, y - 24, w, 24);
    text(g, unit, x + w / 2, y - 12, 17, GREY);
  }

  /** The heading: the upper part of a compass rose, with the number over it. */
  private rose(head: number): void {
    const { g, w, h } = this;
    const [cx, cy, r] = [w / 2, h + 74, 176];
    g.save();
    g.beginPath();
    g.rect(0, 356, w, h - 356);
    g.clip();
    g.fillStyle = '#0a0d12';
    g.fillRect(0, 356, w, h - 356);
    g.fillStyle = '#141a22';
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    for (let d = 0; d < 360; d += 10) {
      const off = ((d - head + 540) % 360) - 180;
      if (Math.abs(off) > 75) continue;
      g.save();
      g.translate(cx, cy);
      g.rotate(off / DEG);
      line(g, 0, -r, 0, -r + (d % 30 ? 9 : 16), d % 30 ? 2 : 3, WHITE);
      if (d % 30 === 0) text(g, String(d / 10), 0, -r + 32, 22, d === 0 ? '#ff7d66' : WHITE);
      g.restore();
    }
    g.fillStyle = '#ffd23c';
    g.beginPath();
    g.moveTo(cx, cy - r + 1);
    g.lineTo(cx - 9, cy - r - 13);
    g.lineTo(cx + 9, cy - r - 13);
    g.fill();
    g.restore();
    g.fillStyle = '#05070a';
    g.strokeStyle = WHITE;
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(cx - 34, 358, 68, 30, 5);
    g.fill();
    g.stroke();
    text(g, `${String(Math.round(head) % 360).padStart(3, '0')}°`, cx + 3, 374, 23, '#ffffff', 'center', 700);
  }
}

/** Draws the ground as far as `half` m round (x, z) in the game's metres, a layer a step (ui/bigmap.ts paintGroundGame, as the minimap has it). */
export type GroundPaint = (g: CanvasRenderingContext2D, pxPerM: number, x: number, z: number, half: number) => Iterator<void>;
export interface Ground {
  paint: GroundPaint;
  /** Another number when the ground's outlines changed */
  version: () => number;
}
/** The picture of the ground kept round you: m to each side, px a metre; drawn again when you are this far from its middle. */
const PIECE = { half: 1000, res: 0.6, slack: 260 };
/** px a metre on the screen */
const SCALE = 0.42;
interface Piece {
  image: HTMLCanvasElement;
  x: number;
  z: number;
  version: number;
  layers: Iterator<void>;
}

/** The middle screen: the rotor, the engines and the fuel on the left, the village under you on the right, the nose up. */
export class MiddleScreen {
  readonly canvas: HTMLCanvasElement;
  private g: G;
  private piece: Piece | null = null;
  private coming: Piece | null = null;
  private off = false;

  constructor(private ground: Ground | null, private pads: readonly { x: number; z: number }[], readonly w = 560, readonly h = 504) {
    [this.canvas, this.g] = canvas(w, h);
  }

  /** The picture of the ground round (x, z), a layer further each time. */
  private map(x: number, z: number): Piece | null {
    if (!this.ground) return null;
    const version = this.ground.version();
    const far = (p: Piece | null) => !p || p.version !== version || Math.hypot(p.x - x, p.z - z) > PIECE.slack;
    if (!this.coming && far(this.piece)) {
      const { half, res } = PIECE;
      const [image, g] = canvas(half * 2 * res, half * 2 * res);
      g.fillStyle = '#1a2440';
      g.fillRect(0, 0, image.width, image.height);
      g.setTransform(res, 0, 0, res, res * (half - x), res * (half - z));
      this.coming = { image, x, z, version, layers: this.ground.paint(g, res, x, z, half) };
    }
    // The first one quicker: there is nothing to show yet.
    for (let i = this.piece ? 1 : 10; i && this.coming; i--) if (this.coming.layers.next().done) [this.piece, this.coming] = [this.coming, null];
    return this.piece;
  }

  draw(s: Flying & { x: number; z: number }, on: number): boolean {
    const { g, w, h } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (on <= 0) {
      if (this.off) return false;
      this.off = true;
      g.fillStyle = DARK;
      g.fillRect(0, 0, w, h);
      return true;
    }
    this.off = false;
    g.fillStyle = DARK;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = on;
    const v = values(s);
    this.arc(104, 96, 74, v.rotor, DIALS.rotor, 1);
    this.arc(104, 252, 74, v.power, DIALS.power, 2);
    // Warmth and pressure of each engine as bars, the fuel under them: all in the green.
    const run = Math.min(1, s.rotor);
    [0.55 * run + 0.1 * run * s.coll, 0.6 * run, 0.52 * run + 0.13 * run * s.coll, 0.57 * run].forEach((share, i) => {
      const x = 26 + i * 44;
      g.fillStyle = '#1a2028';
      g.fillRect(x, 348, 16, 84);
      g.fillStyle = COLOURS.red;
      g.fillRect(x + 18, 348, 4, 8);
      g.fillStyle = COLOURS.green;
      g.fillRect(x + 18, 362, 4, 50);
      g.fillStyle = '#dfe5ea';
      g.fillRect(x, 432 - 84 * share, 16, 84 * share);
    });
    g.fillStyle = '#1a2028';
    g.fillRect(20, 452, 168, 14);
    g.fillStyle = COLOURS.green;
    g.fillRect(20, 452, (168 * v.fuel) / 100, 14);
    text(g, `${Math.round(v.fuel)} %`, 104, 484, 20, WHITE);
    line(g, 207, 0, 207, h, 3, '#2a323c');
    // The village from above, the nose up; you a little under its middle.
    g.save();
    g.beginPath();
    g.rect(209, 0, w - 209, h);
    g.clip();
    g.fillStyle = '#141c33';
    g.fillRect(209, 0, w - 209, h);
    const [cx, cy] = [209 + (w - 209) / 2, h * 0.62];
    g.translate(cx, cy);
    g.save();
    g.rotate(s.yaw);
    const p = this.map(s.x, s.z);
    if (p) {
      const { half } = PIECE;
      g.drawImage(p.image, (p.x - s.x - half) * SCALE, (p.z - s.z - half) * SCALE, half * 2 * SCALE, half * 2 * SCALE);
    }
    for (const pad of this.pads) {
      g.save();
      g.translate((pad.x - s.x) * SCALE, (pad.z - s.z) * SCALE);
      g.rotate(-s.yaw);
      g.fillStyle = '#0c1226';
      g.strokeStyle = '#ffd23c';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(0, 0, 13, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      text(g, 'H', 0, 1, 17, '#ffd23c', 'center', 700);
      g.restore();
    }
    g.restore();
    // A ring 250 m out, a stroke ahead for the next ten seconds, and the machine.
    g.strokeStyle = 'rgba(238, 241, 244, 0.55)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, 0, 250 * SCALE, 0, Math.PI * 2);
    g.stroke();
    const [sn, cs] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    const ahead = [(cs * s.vx - sn * s.vz) * 10 * SCALE, (sn * s.vx + cs * s.vz) * 10 * SCALE];
    if (Math.hypot(ahead[0], ahead[1]) > 14) line(g, 0, 0, ahead[0], ahead[1], 3, '#59e0ff');
    g.strokeStyle = '#ffffff';
    g.fillStyle = '#ffffff';
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(-15, -15);
    g.lineTo(15, 15);
    g.moveTo(15, -15);
    g.lineTo(-15, 15);
    g.moveTo(0, 0);
    g.lineTo(0, 25);
    g.moveTo(-6, 25);
    g.lineTo(6, 25);
    g.stroke();
    g.beginPath();
    g.ellipse(0, -1, 5.5, 11, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    text(g, '250 m', w - 12, h - 16, 18, GREY, 'right');
    g.globalAlpha = 1;
    return true;
  }

  /** An open arc with its coloured bands, a hand and the number in it. */
  private arc(x: number, y: number, r: number, v: number, d: Dial, digits: number): void {
    const { g } = this;
    const at = (n: number) => -Math.PI * 1.15 + (Math.PI * 1.3 * Math.max(0, Math.min(d.to, n))) / d.to;
    g.lineWidth = 9;
    g.strokeStyle = '#1f2630';
    g.beginPath();
    g.arc(x, y, r, at(0), at(d.to));
    g.stroke();
    for (const [from, to, colour] of d.bands) {
      g.lineWidth = 4;
      g.strokeStyle = COLOURS[colour];
      g.beginPath();
      g.arc(x, y, r + 7, at(from), at(to));
      g.stroke();
    }
    g.lineWidth = 9;
    g.strokeStyle = '#dfe5ea';
    g.beginPath();
    g.arc(x, y, r, at(0), at(v));
    g.stroke();
    const a = at(v);
    line(g, x + Math.cos(a) * (r - 22), y + Math.sin(a) * (r - 22), x + Math.cos(a) * (r + 10), y + Math.sin(a) * (r + 10), 4, '#ffffff');
    text(g, v.toFixed(digits === 1 && v > 0.05 ? 1 : 0), x, y + 2, 34, '#ffffff', 'center', 700);
    text(g, d.unit, x, y + 30, 18, GREY);
  }

  dispose(): void {
    this.piece = this.coming = null;
  }
}
