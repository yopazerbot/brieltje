import * as THREE from 'three';
import { sound } from '../sound';
import { t } from '../i18n';

/**
 * The little game on the computer you sit at, at the LAN party in the hall beside the school (world/lanParty.ts): Brieltje as it
 * might have been in 1986, seen from above in 160 by 100 dots. It is night, the hens are out between the church and the houses,
 * and zombies shuffle after you: catch as many as you can in half a minute. A golden one counts for three; caught, you lose one.
 *
 * All of it is drawn here, dot by dot, on a canvas of that size. The best score stays in this browser and nothing goes to the
 * server. The arrows or the walking keys run; the rest of the game's keys do nothing meanwhile.
 */
export const DOTS_W = 160, DOTS_H = 100;
const ROUND = 30;
const KEY = 'briel.lanBest';
const STEP = 1 / 60;
const RUN = 47, SHUFFLE = 17, QUICK = 31;

/** A small font, three dots by five, a row a digit of eight: what the screen says is short. */
const FONT: Record<string, string> = {
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644',
  Q: '25563', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247', 0: '75557', 1: '26227', 2: '61247', 3: '61216', 4: '55711', 5: '74616', 6: '34757', 7: '71222', 8: '75757', 9: '75716',
  ':': '02020', '-': '00700', '!': '22202', '.': '00002', "'": '22000', '+': '02720',
};
type G = CanvasRenderingContext2D;
/** `text` with its upper left dot at (x, y), or its middle there. */
function write(g: G, text: string, x: number, y: number, color: string, big = 1, middle = false): void {
  const plain = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (middle) x = Math.round(x - ((plain.length * 4 - 1) * big) / 2);
  g.fillStyle = color;
  for (const c of plain) {
    const rows = FONT[c];
    if (rows) for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if ((Number(rows[r]) >> (2 - b)) & 1) g.fillRect(x + b * big, y + r * big, big, big);
    x += 4 * big;
  }
}

/** What is in the way: x, y, wide, high; the church first, then the houses and their roofs' colours. */
const CHURCH = [62, 30, 34, 17] as const;
const HOUSES: readonly (readonly [number, number, number, number, string, string])[] = [
  [8, 14, 20, 11, '#8c3b32', '#a84a3e'], [34, 10, 15, 11, '#5b5f73', '#6e7389'], [112, 12, 22, 11, '#8c3b32', '#a84a3e'], [139, 16, 14, 13, '#7a5a3c', '#946f4c'],
  [8, 62, 16, 13, '#5b5f73', '#6e7389'], [30, 70, 20, 11, '#8c3b32', '#a84a3e'], [104, 68, 17, 12, '#7a5a3c', '#946f4c'], [129, 66, 22, 12, '#8c3b32', '#a84a3e'],
];
const TREES: readonly (readonly [number, number])[] = [[56, 14], [101, 26], [104, 48], [54, 58], [6, 44], [152, 48], [84, 84], [70, 88], [26, 50], [128, 44], [94, 12], [60, 80]];
const SOLID: readonly (readonly [number, number, number, number])[] = [CHURCH, [54, 27, 9, 12], ...HOUSES.map((h) => [h[0], h[1], h[2], h[3]] as const), ...TREES.map(([x, y]) => [x - 1, y, 3, 3] as const)];
const free = (x: number, y: number): boolean => x > 3 && x < DOTS_W - 3 && y > 12 && y < DOTS_H - 3 && !SOLID.some(([a, b, w, h]) => x > a - 2 && x < a + w + 2 && y > b - 1 && y < b + h + 3);

interface Walker { x: number; y: number; way: number; turn: number }
interface Hen { x: number; y: number; gold: boolean; age: number }

export class LanGame {
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  playing = false;
  best = 0;
  /** Of the last round; -1: none yet */
  score = -1;
  private readonly g: G;
  private readonly ground = document.createElement('canvas');
  private me: Walker = { x: 80, y: 56, way: 0, turn: 0 };
  private zombies: Walker[] = [];
  private hens: Hen[] = [];
  private bits: { x: number; y: number; vx: number; vy: number; left: number; color: string }[] = [];
  private left = 0;
  private points = 0;
  private safe = 0;
  private late = 0;
  private clock = 0;
  private won = false;

  constructor() {
    [this.canvas.width, this.canvas.height] = [this.ground.width, this.ground.height] = [DOTS_W, DOTS_H];
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.NearestFilter;
    try {
      this.best = Math.max(0, Math.min(9999, Math.floor(Number(localStorage.getItem(KEY)) || 0)));
    } catch {
      /* no store: the best of this visit */
    }
    this.lay(this.ground.getContext('2d')!);
    this.draw();
  }

  start(): void {
    this.playing = true;
    this.left = ROUND;
    this.points = this.late = 0;
    this.safe = 1.2;
    this.me = { x: 80, y: 56, way: 0, turn: 0 };
    this.zombies = [];
    this.hens = [];
    this.bits = [];
    for (let i = 0; i < 4; i++) this.stray();
    for (let i = 0; i < 2; i++) this.rise();
    blip([[523, 0], [659, 0.07], [784, 0.14]]);
  }

  /** Up from the computer: the round is over and doesn't count. */
  stop(): void {
    this.playing = false;
    this.draw();
  }

  step(dt: number, mx: number, my: number): void {
    this.clock += dt;
    if (this.playing) {
      this.late = Math.min(0.1, this.late + dt);
      while (this.late >= STEP && this.playing) (this.late -= STEP), this.tick(mx, my);
    }
    this.draw();
  }

  private tick(mx: number, my: number): void {
    const { me } = this, m = Math.hypot(mx, my);
    this.left -= STEP;
    this.safe = Math.max(0, this.safe - STEP);
    if (m > 0.2) {
      this.go(me, (mx / m) * RUN * STEP, (-my / m) * RUN * STEP);
      me.way += STEP * 9;
      if (Math.abs(mx) > 0.2) me.turn = Math.sign(mx);
    }
    if (this.zombies.length < 2 + Math.floor((ROUND - this.left) / 5) && this.left > 2) this.rise();
    const pace = SHUFFLE + (QUICK - SHUFFLE) * (1 - this.left / ROUND);
    this.zombies.forEach((z, i) => {
      const dx = me.x - z.x, dy = me.y - z.y, d = Math.hypot(dx, dy) || 1, p = pace * (0.8 + 0.12 * (i % 4)) * STEP;
      z.way += STEP * 5;
      // Straight at you, and along a wall that is in the way.
      const [x, y] = [z.x, z.y];
      this.go(z, (dx / d) * p, (dy / d) * p);
      if (Math.hypot(z.x - x, z.y - y) < p * 0.35) this.go(z, (i % 2 ? dy : -dy) / d * p, (i % 2 ? -dx : dx) / d * p);
      for (const o of this.zombies) if (o !== z && Math.hypot(o.x - z.x, o.y - z.y) < 6) this.go(z, Math.sign(z.x - o.x || 1) * 0.15, Math.sign(z.y - o.y || 1) * 0.15);
      if (d < 5 && !this.safe) {
        this.safe = 1.5;
        this.points = Math.max(0, this.points - 10);
        this.burst(me.x, me.y, '#e8584a', 9);
        blip([[196, 0], [147, 0.09], [110, 0.18]], 'sawtooth');
      }
    });
    for (const n of [...this.hens]) {
      n.age += STEP;
      if (n.gold && n.age > 6) this.hens.splice(this.hens.indexOf(n), 1);
      if (Math.hypot(n.x - me.x, n.y - me.y) > 6) continue;
      this.hens.splice(this.hens.indexOf(n), 1);
      this.points += n.gold ? 30 : 10;
      this.burst(n.x, n.y, n.gold ? '#ffd75e' : '#f4f1ea', n.gold ? 14 : 7);
      blip(n.gold ? [[784, 0], [988, 0.06], [1319, 0.12]] : [[880, 0], [1175, 0.05]]);
      this.stray();
    }
    if (this.hens.length < 6 && Math.random() < STEP * 0.5) this.stray(Math.random() < 0.3);
    for (const b of this.bits) (b.x += b.vx * STEP), (b.y += b.vy * STEP), (b.vy += 60 * STEP), (b.left -= STEP);
    this.bits = this.bits.filter((b) => b.left > 0);
    if (this.left > 0) return;
    this.playing = false;
    this.score = this.points;
    this.won = this.points > this.best;
    if (this.won) {
      this.best = this.points;
      try {
        localStorage.setItem(KEY, String(this.best));
      } catch {
        /* no store */
      }
    }
    blip(this.won ? [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.3]] : [[392, 0], [330, 0.14], [262, 0.28]]);
  }

  private go(w: Walker, dx: number, dy: number): void {
    if (free(w.x + dx, w.y)) w.x += dx;
    if (free(w.x, w.y + dy)) w.y += dy;
  }

  /** A hen somewhere, not right beside you. */
  private stray(gold = false): void {
    for (let i = 0; i < 60; i++) {
      const [x, y] = [6 + Math.random() * (DOTS_W - 12), 16 + Math.random() * (DOTS_H - 22)];
      if (free(x, y) && Math.hypot(x - this.me.x, y - this.me.y) > 26 && !this.hens.some((n) => Math.hypot(n.x - x, n.y - y) < 14)) return void this.hens.push({ x, y, gold, age: 0 });
    }
  }

  /** A zombie in from the edge. */
  private rise(): void {
    for (let i = 0; i < 40; i++) {
      const side = Math.floor(Math.random() * 4), k = Math.random();
      const [x, y] = side < 2 ? [side ? DOTS_W - 5 : 5, 15 + k * (DOTS_H - 22)] : [6 + k * (DOTS_W - 12), side === 2 ? 14 : DOTS_H - 5];
      if (free(x, y) && Math.hypot(x - this.me.x, y - this.me.y) > 42) return void this.zombies.push({ x, y, way: Math.random() * 6, turn: 0 });
    }
  }

  private burst(x: number, y: number, color: string, n: number): void {
    for (let i = 0; i < n; i++) this.bits.push({ x, y: y - 2, vx: (Math.random() - 0.5) * 50, vy: -14 - Math.random() * 28, left: 0.3 + Math.random() * 0.3, color });
  }

  /** The village by night: the grass, the roads round the church, the roofs, the trees. */
  private lay(g: G): void {
    const box = (x: number, y: number, w: number, h: number, c: string) => ((g.fillStyle = c), g.fillRect(x, y, w, h));
    box(0, 0, DOTS_W, DOTS_H, '#1c3a34');
    for (let i = 0; i < 420; i++) box((i * 61) % DOTS_W, (i * 37 + ((i * i) % 11)) % DOTS_H, 1, 1, i % 3 ? '#224640' : '#17302c');
    for (const [x, y, w, h] of [[0, 50, DOTS_W, 9], [50, 0, 8, DOTS_H], [98, 0, 8, DOTS_H], [50, 24, 56, 3]] as const) box(x, y, w, h, '#4c5470');
    for (let x = 2; x < DOTS_W; x += 8) box(x, 54, 4, 1, '#8d95ad');
    for (let y = 2; y < DOTS_H; y += 8) box(54, y, 1, 4, '#7a829b'), box(102, y, 1, 4, '#7a829b');
    // The square before the church, with its lamps' light.
    box(59, 27, 39, 23, '#5d6480');
    for (const [x, y] of [[59, 48], [97, 48], [59, 28], [97, 28]] as const) for (const [dx, dy, c] of [[-1, 0, '#8f8a68'], [1, 0, '#8f8a68'], [0, -1, '#8f8a68'], [0, 1, '#8f8a68'], [0, 0, '#ffe59a']] as const) box(x + dx, y + dy, 1, 1, c);
    const roof = (x: number, y: number, w: number, h: number, dark: string, light: string) => {
      box(x + 1, y + h, w, 2, '#10211f');
      box(x, y, w, h, dark);
      box(x, y, w, Math.floor(h / 2), light);
      box(x, y + Math.floor(h / 2), w, 1, '#d0b7a0');
      for (let k = x + 3; k < x + w - 2; k += 6) box(k, y + h - 1, 2, 2, '#ffd98a');
    };
    for (const [x, y, w, h, dark, light] of HOUSES) roof(x, y, w, h, dark, light);
    const [cx, cy, cw, ch] = CHURCH;
    roof(cx, cy, cw, ch, '#3a4058', '#4b526e');
    box(cx + 21, cy - 3, 8, ch + 6, '#454c67');
    box(54, 27, 9, 12, '#7b4436'), box(55, 28, 7, 10, '#2f3550'), box(58, 29, 1, 8, '#f2b33d'), box(56, 32, 5, 1, '#f2b33d'); // its tower, with the cross
    for (const [x, y] of TREES) box(x - 3, y - 4, 7, 7, '#0f2b26'), box(x - 3, y - 5, 6, 6, '#2c6b4c'), box(x - 2, y - 5, 3, 3, '#3d8a60'), box(x, y + 2, 1, 2, '#4b3325');
  }

  private draw(): void {
    const { g } = this, s = this.clock;
    g.drawImage(this.ground, 0, 0);
    const dot = (x: number, y: number, w: number, h: number, c: string) => ((g.fillStyle = c), g.fillRect(Math.round(x), Math.round(y), w, h));
    const hen = (x: number, y: number, gold: boolean) => {
      const up = Math.round(Math.abs(Math.sin(s * 4 + x)) * 1.2), to = Math.sin(s * 0.7 + x) > 0 ? 1 : -1; // it hops, and looks one way, then the other
      const part = (ahead: number, over: number, w: number, h: number, c: string) => dot(to > 0 ? x + ahead : x - ahead - w + 1, y + over - up, w, h, c);
      const feathers = gold ? '#ffd75e' : '#f4f1ea', legs = gold ? '#c9932a' : '#f2a03d';
      dot(x - 2, y + 2, 5, 1, '#10211f');
      part(-1, 1, 1, 1, legs), part(1, 1, 1, 1, legs);
      part(-3, -3, 2, 2, feathers), part(-2, -2, 5, 3, feathers), part(1, -5, 2, 4, feathers); // its tail, its body, its neck
      part(-1, -1, 2, 1, gold ? '#e0a93a' : '#cfc8ba'), part(1, -6, 2, 1, '#e2402e'), part(3, -4, 1, 1, legs); // a wing, its comb, its beak
    };
    const body = (w: Walker, skin: string, top: string, legs: string, hair: string, arms: boolean) => {
      const k = Math.sin(w.way * 1.6) > 0 ? 1 : 0;
      dot(w.x - 2, w.y + 2, 5, 1, '#10211f');
      dot(w.x - 2, w.y - 6, 4, 1, hair), dot(w.x - 2, w.y - 5, 4, 2, skin), dot(w.x - 2, w.y - 3, 4, 3, top);
      if (arms) dot(w.x - 4, w.y - 3 + k, 2, 1, skin), dot(w.x + 2, w.y - 2 - k, 2, 1, skin);
      dot(w.x - 2, w.y, 1, 2 + k, legs), dot(w.x + 1, w.y, 1, 3 - k, legs);
    };
    const [w2] = [DOTS_W / 2];
    if (this.playing) {
      const all: [number, () => void][] = [
        ...this.hens.map((n): [number, () => void] => [n.y, () => (n.gold && n.age > 4.5 && Math.floor(s * 8) % 2 ? undefined : hen(n.x, n.y, n.gold))]),
        ...this.zombies.map((z): [number, () => void] => [z.y, () => body(z, '#8fc27a', '#5a5f4a', '#3a3d46', '#3b4a34', true)]),
        [this.me.y, () => (this.safe && this.left < ROUND - 1.2 && Math.floor(s * 12) % 2 ? undefined : body(this.me, '#f3c9a5', '#f2b33d', '#3f5fa8', '#5b3a24', false))],
      ];
      // You: on a light spot of your own, and an arrow over you as you begin.
      dot(this.me.x - 4, this.me.y + 1, 9, 3, 'rgba(255, 246, 230, 0.35)');
      for (const [, f] of all.sort((a, b) => a[0] - b[0])) f();
      if (this.left > ROUND - 3 && Math.floor(s * 5) % 3) for (let i = 0; i < 3; i++) dot(this.me.x - 3 + i, this.me.y - 13 + i, 5 - 2 * i, 1, '#fff6e6');
      for (const b of this.bits) dot(b.x, b.y, 1, 1, b.color);
      dot(0, 0, DOTS_W, 9, '#10162f');
      write(g, String(this.points), 3, 2, '#ffd75e');
      write(g, `${t('lan.best')} ${this.best}`, DOTS_W - 3 - (`${t('lan.best')} ${this.best}`.length * 4 - 1), 2, '#c9d3f2');
      const bar = 50;
      dot(w2 - bar / 2 - 1, 2, bar + 2, 5, '#39426b');
      dot(w2 - bar / 2, 3, Math.ceil((bar * this.left) / ROUND), 3, this.left < 6 && Math.floor(s * 6) % 2 ? '#e8584a' : '#7fd08a');
    } else {
      // Waiting for someone: the village, zombies that go by, and what there is to do.
      for (let i = 0; i < 3; i++) body({ x: ((s * 9 + i * 31) % 190) - 15, y: 57 + (i % 2) * 2, way: s * 3 + i, turn: 0 }, '#8fc27a', '#5a5f4a', '#3a3d46', '#3b4a34', true);
      body({ x: ((s * 9 + 96) % 190) - 15, y: 57, way: s * 6, turn: 0 }, '#f3c9a5', '#f2b33d', '#3f5fa8', '#5b3a24', false);
      g.fillStyle = 'rgba(16, 22, 47, 0.82)';
      g.fillRect(24, 12, 112, 30), g.fillRect(24, 66, 112, this.score >= 0 ? 28 : 18);
      write(g, 'Brieltje', w2 + 1, 17, '#7a4a12', 3, true);
      write(g, 'Brieltje', w2, 16, '#f2b33d', 3, true);
      write(g, t('lan.hens'), w2, 34, '#c9d3f2', 1, true);
      if (Math.floor(s * 1.6) % 4) write(g, t('lan.press'), w2, 69, '#fff6e6', 1, true);
      write(g, `${t('lan.best')} ${this.best}`, w2, 77, '#7fd08a', 1, true);
      if (this.score >= 0) write(g, this.won ? `${t('lan.record')} ${this.score}!` : `${t('lan.yours')} ${this.score}`, w2, 86, this.won && Math.floor(s * 4) % 2 ? '#fff6e6' : '#ffd75e', 1, true);
    }
    this.texture.needsUpdate = true;
  }
}

/** A few soft square beeps, as such a machine made them: [Hz, s after now]. */
function blip(notes: readonly (readonly [number, number])[], type: OscillatorType = 'square'): void {
  const c = sound.context(), out = sound.out();
  if (!c || !out) return;
  for (const [hz, at] of notes) {
    const o = c.createOscillator(), g = c.createGain(), from = c.currentTime + at;
    o.type = type;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, from);
    g.gain.linearRampToValueAtTime(0.028, from + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0005, from + 0.12);
    o.connect(g).connect(out);
    o.start(from);
    o.stop(from + 0.14);
    o.onended = () => g.disconnect();
  }
}
