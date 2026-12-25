// Pool: how the balls roll on the table in the church café, from the cue's tip to the last one lying still (web/src/toys/).
// The same shot always ends the same way, on every machine: fixed steps, and only + - * / and square roots, which every
// browser and the server work out alike (sines and such they don't). So the server can play a shot after a page and know
// what it did, without a word about where the balls ended up.
//
// All in metres and seconds, seen from above, the table's middle at 0: x along it, y across. A ball has its place (x, y),
// its speed (vx, vy) and how it turns over the cloth, as the speed that turning would roll it at (rx, ry): unlike, it
// slides and the cloth brings the two together; that is what makes the white stop dead, run on or come back.

/** A ball's radius; half the field along and across, between the cushions' noses. */
export const R = 0.028;
export const HALF = [0.96, 0.475];
/** The pockets' mouths: how far from the corner a cushion starts, and half as wide as the middle ones are. */
export const CORNER = 0.084;
export const MIDDLE = 0.068;
/** s a step lasts */
export const DT = 1 / 240;
/** The fastest a cue sends the white (m/s) */
export const FASTEST = 10;
/** Balls in the rack */
export const BALLS = 15;

const G = 9.81;
/** Sliding and rolling on the cloth; what a knock between balls and off a cushion keeps of the speed, and of the turning into it. */
const SLIDE = 0.2;
const ROLL = 0.01;
const KNOCK = 0.95;
const CUSHION = 0.84;
const ALONG = 0.96;
const TURNED = 0.2;
/** Slower than this it lies still (m/s) */
const STILL = 0.006;
/** The holes: [x, y, radius]. A ball whose middle is over one is gone. */
const [L, W] = HALF;
export const HOLES = [
  [-L - 0.012, -W - 0.012, 0.06], [0, -W - 0.05, 0.053], [L + 0.012, -W - 0.012, 0.06],
  [-L - 0.012, W + 0.012, 0.06], [0, W + 0.05, 0.053], [L + 0.012, W + 0.012, 0.06],
];

/** The cushions as lines [x0, y0, x1, y1, nx, ny]: n points into the field; the short ones lead into the pockets. */
export const WALLS = (() => {
  const out = [];
  const add = (x0, y0, x1, y1, nx, ny) => {
    const l = Math.sqrt(nx * nx + ny * ny);
    out.push([x0, y0, x1, y1, nx / l, ny / l]);
  };
  for (const s of [-1, 1]) {
    // Along the long sides, two pieces each, and across the short ones.
    for (const e of [-1, 1]) {
      add(e * MIDDLE, s * W, e * (L - CORNER), s * W, 0, -s);
      // Into the middle pocket, nearly straight; into the corner one, opening out.
      add(e * MIDDLE, s * W, e * (MIDDLE - 0.014), s * (W + 0.055), -e * 0.055, -s * 0.014);
      add(e * (L - CORNER), s * W, e * (L - CORNER + 0.043), s * (W + 0.055), e * 0.055, -s * 0.043);
    }
    add(s * L, -(W - CORNER), s * L, W - CORNER, -s, 0);
    for (const e of [-1, 1]) add(s * L, e * (W - CORNER), s * (L + 0.055), e * (W - CORNER + 0.043), -s * 0.043, e * 0.055);
  }
  return out;
})();

/**
 * The balls as they lie before the first shot: the white (0) and the fifteen in their triangle, its tip to the white. No two
 * racks are quite alike: each ball lies a hair off, by `seed` (0: exactly in place), so no two breaks are.
 */
export function rack(seed = 0) {
  let s = Math.abs(Math.round(seed)) % 2147483647;
  const off = () => (s ? ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.00012 : 0);
  const out = [{ x: -0.55, y: 0.05, on: true }];
  for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) out.push({ x: 0.5 + row * 0.0487 + off(), y: (i - row / 2) * 0.0562 + off(), on: true });
  return out;
}
/** Where the white comes back to after it went down: its spot, or the first free place behind it. */
export function spot(balls) {
  for (let i = 0; i < 60; i++) {
    const row = Math.floor(i / 6);
    const [x, y] = [-0.55 - (i % 6) * 0.055, (row % 2 ? 1 : -1) * Math.ceil(row / 2) * 0.06 || 0];
    if (balls.every((b, k) => k === 0 || !b.on || (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) > 4.2 * R * R)) return [x, y];
  }
  return [-0.55, 0];
}

/** s until two balls touch, moving at (vx, vy) to each other from (dx, dy) apart; Infinity: they don't. */
function meet(dx, dy, vx, vy, reach) {
  const b = dx * vx + dy * vy;
  if (b >= 0) return Infinity;
  const a = vx * vx + vy * vy;
  const c = dx * dx + dy * dy - reach * reach;
  if (c <= 0) return 0;
  const d = b * b - a * c;
  return d < 0 ? Infinity : (-b - Math.sqrt(d)) / a;
}

/**
 * One shot, step by step. `balls`: how they lie (changed as they roll); `shot`: { x, y } the way it goes (any length),
 * `v` m/s, `top` -1 (struck low: it comes back) to 1 (high: it runs on).
 */
export class Shot {
  constructor(balls, shot) {
    this.balls = balls.map((b) => ({ x: b.x, y: b.y, on: b.on, vx: 0, vy: 0, rx: 0, ry: 0 }));
    const l = Math.sqrt(shot.x * shot.x + shot.y * shot.y) || 1;
    const v = Math.min(FASTEST, Math.max(0, shot.v));
    const w = this.balls[0];
    [w.vx, w.vy] = [(shot.x / l) * v, (shot.y / l) * v];
    const top = Math.max(-1, Math.min(1, shot.top ?? 0)) * 1.1;
    [w.rx, w.ry] = [w.vx * top, w.vy * top];
    this.t = 0;
    /** What happened since it was last asked: { k: 'ball' | 'wall' | 'hole', a, b, v, x, y } */
    this.heard = [];
    /** The balls gone down, in their order (0: the white) */
    this.down = [];
    /** The first ball the white touched; 0: none yet */
    this.first = 0;
    this.moving = v > 0;
  }

  /** One step of DT. False once every ball lies still. */
  step() {
    if (!this.moving) return false;
    let left = DT;
    for (let n = 0; n < 40 && left > 1e-9; n++) {
      const e = this.next(left);
      const go = e ? e.t : left;
      for (const b of this.balls) if (b.on) {
        b.x += b.vx * go;
        b.y += b.vy * go;
      }
      left -= go;
      if (!e) break;
      if (e.b >= 0) this.knock(e.a, e.b);
      else this.bounce(e.a, e.nx, e.ny);
    }
    this.moving = false;
    this.balls.forEach((b, i) => {
      if (!b.on) return;
      this.cloth(b);
      if (b.vx || b.vy || b.rx || b.ry) this.moving = true;
      this.hole(b, i);
    });
    this.t += DT;
    if (this.t > 40) this.stop();
    return this.moving;
  }

  /** What touches first within `left` s: two balls, or a ball and a cushion (its line or its end). */
  next(left) {
    let best = null;
    const { balls } = this;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (!a.on) continue;
      const moves = a.vx || a.vy;
      for (let k = i + 1; k < balls.length; k++) {
        const b = balls[k];
        if (!b.on || (!moves && !b.vx && !b.vy)) continue;
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        // Too far apart to meet in this step.
        if (dx * dx + dy * dy > 0.02) continue;
        const t = meet(dx, dy, b.vx - a.vx, b.vy - a.vy, 2 * R);
        if (t < (best ? best.t : left)) best = { t, a: i, b: k };
      }
      if (!moves || (Math.abs(a.x) < L - R - 0.04 && Math.abs(a.y) < W - R - 0.04)) continue;
      for (const [x0, y0, x1, y1, nx, ny] of WALLS) {
        const into = a.vx * nx + a.vy * ny;
        const far = (a.x - x0) * nx + (a.y - y0) * ny;
        if (into < 0 && far > -R) {
          const t = Math.max(0, (R - far) / into);
          const [px, py] = [a.x + a.vx * t - nx * R, a.y + a.vy * t - ny * R];
          const u = ((px - x0) * (x1 - x0) + (py - y0) * (y1 - y0)) / ((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
          if (u >= 0 && u <= 1 && far > R * 0.2 && t < (best ? best.t : left)) best = { t, a: i, b: -1, nx, ny };
        }
        // The cushion's nose, where it starts at a pocket.
        const t = meet(x0 - a.x, y0 - a.y, -a.vx, -a.vy, R);
        if (t < (best ? best.t : left)) {
          const [px, py] = [a.x + a.vx * t - x0, a.y + a.vy * t - y0];
          const l = Math.sqrt(px * px + py * py) || 1;
          best = { t, a: i, b: -1, nx: px / l, ny: py / l };
        }
      }
    }
    return best;
  }

  knock(i, k) {
    const [a, b] = [this.balls[i], this.balls[k]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const l = Math.sqrt(dx * dx + dy * dy) || 1;
    const [nx, ny] = [dx / l, dy / l];
    const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (v <= 0) return;
    const j = ((1 + KNOCK) / 2) * v;
    a.vx -= j * nx;
    a.vy -= j * ny;
    b.vx += j * nx;
    b.vy += j * ny;
    if (i === 0 && !this.first) this.first = k;
    this.heard.push({ k: 'ball', a: i, b: k, v, x: a.x + nx * R, y: a.y + ny * R });
  }

  bounce(i, nx, ny) {
    const b = this.balls[i];
    const v = b.vx * nx + b.vy * ny;
    if (v >= 0) return;
    const [tx, ty] = [b.vx - v * nx, b.vy - v * ny];
    [b.vx, b.vy] = [tx * ALONG - v * CUSHION * nx, ty * ALONG - v * CUSHION * ny];
    // The turning into the cushion is mostly rubbed off; along it, it stays.
    const r = b.rx * nx + b.ry * ny;
    [b.rx, b.ry] = [b.rx - r * nx * (1 - TURNED), b.ry - r * ny * (1 - TURNED)];
    this.heard.push({ k: 'wall', a: i, b: -1, v: -v, x: b.x - nx * R, y: b.y - ny * R });
  }

  /** What the cloth does to a ball in one step: sliding, it brings speed and turning together; then it rolls out. */
  cloth(b) {
    const [ux, uy] = [b.vx - b.rx, b.vy - b.ry];
    const slip = Math.sqrt(ux * ux + uy * uy);
    const most = 3.5 * SLIDE * G * DT;
    if (slip > most) {
      const k = (SLIDE * G * DT) / slip;
      b.vx -= ux * k;
      b.vy -= uy * k;
      b.rx += ux * k * 2.5;
      b.ry += uy * k * 2.5;
      return;
    }
    b.vx -= (ux * 2) / 7;
    b.vy -= (uy * 2) / 7;
    const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    const k = v < STILL ? 0 : Math.max(0, 1 - (ROLL * G * DT) / v);
    b.rx = b.vx *= k;
    b.ry = b.vy *= k;
  }

  hole(b, i) {
    const out = Math.abs(b.x) > L + 0.05 || Math.abs(b.y) > W + 0.06;
    for (const [x, y, r] of HOLES) {
      const d = (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y);
      if (d > r * r && !(out && d < 0.04)) continue;
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      Object.assign(b, { on: false, vx: 0, vy: 0, rx: 0, ry: 0 });
      this.down.push(i);
      this.heard.push({ k: 'hole', a: i, b: -1, v, x, y });
      return;
    }
  }

  stop() {
    for (const b of this.balls) Object.assign(b, { vx: 0, vy: 0, rx: 0, ry: 0 });
    this.moving = false;
  }

  /** How they lie now, to a hundredth of a millimetre. */
  lie() {
    return this.balls.map((b) => ({ x: Math.round(b.x * 1e5) / 1e5, y: Math.round(b.y * 1e5) / 1e5, on: b.on }));
  }
}

/** A whole shot at once: how the balls lie after it, and which went down. */
export function play(balls, shot) {
  const s = new Shot(balls, shot);
  while (s.step());
  return { balls: s.lie(), down: s.down, first: s.first, t: s.t };
}

/**
 * What the white meets first, sent off the way (dx, dy): where its middle is then, and what that is: a ball (`ball` its
 * number, (nx, ny) the way it will go) or a cushion (`ball` -1). For the line you aim along.
 */
export function ahead(balls, dx, dy) {
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  const [ux, uy] = [dx / l, dy / l];
  const w = balls[0];
  let best = { t: Infinity, ball: -1, nx: 0, ny: 0 };
  balls.forEach((b, i) => {
    if (!i || !b.on) return;
    const t = meet(b.x - w.x, b.y - w.y, -ux, -uy, 2 * R);
    if (t < best.t) best = { t, ball: i, nx: (b.x - w.x - ux * t) / (2 * R), ny: (b.y - w.y - uy * t) / (2 * R) };
  });
  const side = Math.min(ux ? ((ux > 0 ? L - R : R - L) - w.x) / ux : Infinity, uy ? ((uy > 0 ? W - R : R - W) - w.y) / uy : Infinity);
  if (side < best.t) best = { t: Math.max(0, side), ball: -1, nx: 0, ny: 0 };
  return { x: w.x + ux * best.t, y: w.y + uy * best.t, ball: best.ball, nx: best.nx, ny: best.ny, far: best.t };
}
