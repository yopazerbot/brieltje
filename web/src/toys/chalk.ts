import * as THREE from 'three';

/**
 * Chalk on a slate (toys/darts.ts): figures, strokes and tallies drawn by hand, a little uneven and grainy, on a clear
 * canvas laid over the board. No font: every figure is a line of its own here.
 */

type P = [number, number];
/** The figures 0 to 9 as pen strokes in a box one wide and one and a half high, y down. */
const FIGURES: P[][][] = [
  [[[0.52, 0.02], [0.2, 0.2], [0.06, 0.75], [0.2, 1.32], [0.5, 1.48], [0.82, 1.3], [0.94, 0.75], [0.8, 0.2], [0.5, 0.02]]],
  [[[0.22, 0.36], [0.56, 0.03], [0.54, 0.7], [0.55, 1.48]]],
  [[[0.1, 0.36], [0.28, 0.08], [0.62, 0.03], [0.86, 0.3], [0.74, 0.72], [0.38, 1.1], [0.08, 1.46], [0.5, 1.42], [0.94, 1.46]]],
  [[[0.12, 0.12], [0.5, 0.02], [0.84, 0.24], [0.74, 0.58], [0.38, 0.7], [0.78, 0.82], [0.92, 1.14], [0.62, 1.46], [0.1, 1.36]]],
  [[[0.62, 0.02], [0.34, 0.55], [0.08, 1.02], [0.5, 1.0], [0.96, 1.0]], [[0.68, 0.68], [0.66, 1.1], [0.66, 1.48]]],
  [[[0.86, 0.05], [0.52, 0.05], [0.22, 0.06], [0.16, 0.64], [0.5, 0.56], [0.86, 0.78], [0.86, 1.2], [0.54, 1.47], [0.1, 1.36]]],
  [[[0.76, 0.04], [0.36, 0.34], [0.12, 0.88], [0.22, 1.36], [0.56, 1.48], [0.86, 1.22], [0.76, 0.86], [0.44, 0.76], [0.16, 1.0]]],
  [[[0.08, 0.08], [0.5, 0.05], [0.92, 0.06], [0.68, 0.6], [0.48, 1.05], [0.38, 1.48]]],
  [[[0.74, 0.18], [0.46, 0.02], [0.18, 0.22], [0.3, 0.56], [0.68, 0.82], [0.86, 1.14], [0.6, 1.46], [0.26, 1.4], [0.1, 1.1], [0.32, 0.8], [0.68, 0.52], [0.8, 0.28], [0.74, 0.18]]],
  [[[0.82, 0.5], [0.52, 0.76], [0.18, 0.6], [0.18, 0.2], [0.5, 0.02], [0.82, 0.2], [0.84, 0.6], [0.72, 1.1], [0.46, 1.48]]],
];

/** A point `t` (0..1) along a smooth line through `pts`. */
function along(pts: P[], t: number): P {
  const n = pts.length - 1;
  const f = Math.min(n - 1e-6, Math.max(0, t * n));
  const i = Math.floor(f);
  const u = f - i;
  const [a, b, c, d] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(n, i + 2)]];
  const cr = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u);
  return [cr(0), cr(1)];
}

export class Chalk {
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private seed = 1;

  constructor(readonly w: number, readonly h: number) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  private rnd(): number {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }

  /** The slate wiped: a thin haze of old chalk in the wipe's streaks. `seed`: the same marks for the same score. */
  wipe(seed = 1): void {
    this.seed = (Math.abs(Math.round(seed)) % 2147483000) + 11;
    const { g, w, h } = this;
    g.clearRect(0, 0, w, h);
    // A cloth's way over it, in a dozen fine streaks each: strongest in its middle, gone at its sides and where it lifts.
    for (let i = 0; i < 20; i++) {
      const [x, y, l, a] = [this.rnd() * w, this.rnd() * h, w * (0.4 + this.rnd() * 0.6), -0.3 + this.rnd() * 0.6];
      const [cos, sin, wide, bend, light] = [Math.cos(a), Math.sin(a), h * (0.06 + this.rnd() * 0.09), (this.rnd() - 0.5) * h * 0.12, 0.006 + this.rnd() * 0.009];
      const fade = g.createLinearGradient(x - (cos * l) / 2, y - (sin * l) / 2, x + (cos * l) / 2, y + (sin * l) / 2);
      for (const [at, k] of [[0, 0], [0.25, 1], [0.7, 0.8], [1, 0]]) fade.addColorStop(at, `rgba(226,228,222,${light * k})`);
      g.strokeStyle = fade;
      g.lineCap = 'butt';
      for (let j = 0; j < 12; j++) {
        const off = ((j + this.rnd()) / 12 - 0.5) * 2, [ox, oy] = [-sin * off * wide, cos * off * wide];
        g.globalAlpha = (1 - off * off) * (0.4 + 0.6 * this.rnd());
        g.lineWidth = (wide / 6) * (0.8 + this.rnd() * 1.6);
        g.beginPath();
        g.moveTo(x + ox - (cos * l) / 2, y + oy - (sin * l) / 2);
        g.quadraticCurveTo(x + ox, y + oy + bend, x + ox + (cos * l) / 2, y + oy + (sin * l) / 2);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    this.texture.needsUpdate = true;
  }

  /** One stroke of chalk through the points, `thick` wide: specks along it, thinner where the hand is quick. */
  stroke(pts: P[], thick: number, light = 1): void {
    const { g } = this;
    let length = 0;
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const steps = Math.max(8, Math.ceil(length / (thick * 0.16)));
    const [sx, sy] = [this.rnd() * 9, this.rnd() * 9];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [x, y] = along(pts, t);
      const wob = thick * 0.18;
      const [cx, cy] = [x + Math.sin(sx + t * 7) * wob, y + Math.sin(sy + t * 6) * wob];
      const press = light * (0.72 + 0.28 * Math.sin(sx + t * 11)) * Math.min(1, 0.55 + 4 * Math.min(t, 1 - t));
      for (let k = 0; k < 5; k++) {
        const [q, r] = [this.rnd() * Math.PI * 2, Math.sqrt(this.rnd()) * thick * 0.5];
        if (this.rnd() > press + 0.12) continue;
        const s = thick * (0.1 + this.rnd() * 0.2);
        g.fillStyle = `rgba(240,240,232,${(0.35 + this.rnd() * 0.5) * press})`;
        g.fillRect(cx + Math.cos(q) * r - s / 2, cy + Math.sin(q) * r - s / 2, s, s);
      }
    }
    this.texture.needsUpdate = true;
  }

  /** A number with its middle at (x, y), its figures `high` px high; `light`: how white. Returns how wide it is (px). */
  number(n: number, x: number, y: number, high: number, light = 1): number {
    const s = String(Math.round(n));
    const wide = high * 0.56;
    const gap = high * 0.2;
    const all = s.length * wide + (s.length - 1) * gap;
    [...s].forEach((c, i) => {
      const [ox, oy] = [x - all / 2 + i * (wide + gap) + (this.rnd() - 0.5) * high * 0.05, y - high / 2 + (this.rnd() - 0.5) * high * 0.07];
      const lean = (this.rnd() - 0.5) * 0.08 - 0.05;
      for (const line of FIGURES[Number(c)] ?? []) this.stroke(line.map(([px, py]): P => [ox + (px - (py - 0.75) * lean) * wide, oy + (py / 1.5) * high]), high * 0.12, light);
    });
    return all;
  }

  /** A dab of coloured chalk at (x, y). */
  dot(x: number, y: number, r: number, colour: string): void {
    const { g } = this;
    g.fillStyle = colour;
    for (let i = 0; i < 260; i++) {
      const [a, d] = [this.rnd() * Math.PI * 2, Math.sqrt(this.rnd()) * r];
      g.globalAlpha = 0.35 + this.rnd() * 0.45;
      g.fillRect(x + Math.cos(a) * d * 1.25 - 1, y + Math.sin(a) * d - 1, 2 + this.rnd(), 2 + this.rnd());
    }
    g.globalAlpha = 1;
    this.texture.needsUpdate = true;
  }

  /** Games won: strokes in fives, the fifth across the four. */
  tally(n: number, x: number, y: number, high: number): void {
    let at = x;
    for (let i = 0; i < Math.min(n, 15); i++) {
      if (i % 5 === 4) this.stroke([[at - high * 1.55, y + high * 0.42], [at - high * 0.1, y - high * 0.4]], high * 0.12, 0.9);
      else {
        this.stroke([[at + (this.rnd() - 0.5) * 3, y - high / 2], [at + (this.rnd() - 0.5) * 5, y + high / 2]], high * 0.12, 0.9);
      }
      at += i % 5 === 4 ? high * 0.45 : high * 0.36;
    }
  }

  dispose(): void {
    this.texture.dispose();
  }
}
