import FC from '../../shared/football.json';

/**
 * What the football ground's pictures are painted from (world/footballGround.ts lays them on the ground): the pitch and
 * the car park, each on a canvas once somebody is near.
 *
 * The pitch is a village club's natural grass in December (Yoshi, 22 Dec 2026: "improve the area around soccer field"):
 * a dull olive green in patches, the mower's stripes only just there, and the wear real pitches get: a long diamond
 * from goal to goal, bare round the penalty spots and in the goalmouths, where the mud has several browns. Its lines are
 * limed by hand, thinner where the play goes over them.
 *
 * The car park is asphalt that has been driven on: old repairs with tarred seams, two polished tracks, cracks, oil in
 * the bays, gravel carried onto the road, and the grass and the leaves creeping in from its edges.
 */

const S = FC;
type Ctx = CanvasRenderingContext2D;

/** The same numbers each time, so the ground looks the same on every visit. */
function numbers(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return [c, c.getContext('2d')!];
}

/** An uneven soft blot in one colour, to stamp at any size: dabs round a middle. */
function blot(rgb: string, seed: number): HTMLCanvasElement {
  const [c, g] = canvas(96, 96);
  const rnd = numbers(seed);
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * 26;
    const r = 7 + rnd() * 13;
    const x = 48 + Math.cos(a) * d;
    const y = 48 + Math.sin(a) * d;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${rgb}, 0.3)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return c;
}

/** Fine grain in two tones over the whole canvas: blades and clods, not a flat colour. */
function grain(g: Ctx, size: number, dark: string, light: string, seed: number, scale: number): void {
  const [tile, t] = canvas(size, size);
  const rnd = numbers(seed);
  for (let i = 0; i < size * size * 0.28; i++) {
    t.fillStyle = rnd() < 0.55 ? dark : light;
    t.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 2));
  }
  g.save();
  g.scale(scale, scale);
  g.fillStyle = g.createPattern(tile, 'repeat')!;
  g.fillRect(0, 0, g.canvas.width / scale, g.canvas.height / scale);
  g.restore();
}

/** The pitch over the rail's rectangle, `k` pixels a metre. */
export function pitchCanvas(k: number): HTMLCanvasElement {
  const { rail, length: L, width: Wd } = S;
  const [c, g] = canvas((rail.u1 - rail.u0) * k, (rail.w1 - rail.w0) * k);
  const X = (u: number) => (u - rail.u0) * k;
  const Y = (w: number) => (w - rail.w0) * k;
  const rnd = numbers(17);
  const stamp = (b: HTMLCanvasElement, u: number, w: number, ru: number, rw: number, a: number) => {
    g.save();
    g.globalAlpha = a;
    g.translate(X(u), Y(w));
    g.rotate((rnd() - 0.5) * 0.9);
    g.drawImage(b, -ru * k, -rw * k, ru * 2 * k, rw * 2 * k);
    g.restore();
  };
  // The grass of a wet December: olive, not the stadium's green.
  g.fillStyle = 'rgba(78, 90, 42, 0.8)';
  g.fillRect(0, 0, c.width, c.height);
  // The mower's stripes across, faint and not quite straight-edged.
  const stripe = L / 18;
  for (let i = 0; i < 18; i++) {
    g.fillStyle = i % 2 ? 'rgba(196, 206, 136, 0.10)' : 'rgba(16, 32, 6, 0.13)';
    g.fillRect(X(-L / 2 + i * stripe), Y(-Wd / 2 - 1.5), stripe * k, (Wd + 3) * k);
  }
  // Patches: yellowed, darker and mossy ones, metres across.
  const pale = blot('150, 142, 84', 3);
  const dark = blot('40, 54, 22', 5);
  const moss = blot('84, 104, 40', 7);
  for (let i = 0; i < 210; i++) {
    const r = 1.2 + rnd() * 5;
    stamp([pale, dark, moss][i % 3], rail.u0 + rnd() * (rail.u1 - rail.u0), rail.w0 + rnd() * (rail.w1 - rail.w0), r, r * (0.5 + rnd() * 0.6), 0.3 + rnd() * 0.35);
  }
  // Mud is no one brown: clay, wet earth, sand, and grass left standing in it.
  const muds = [blot('96, 78, 52', 11), blot('70, 56, 38', 13), blot('128, 106, 72', 19), blot('106, 84, 50', 23)];
  // The diamond between the goals: trodden thin in the middle, less to the wings and the corners.
  for (let i = 0; i < 760; i++) {
    const u = (rnd() * 2 - 1) * (L / 2 - 3);
    const half = 3.5 + 14 * (1 - Math.abs(u) / (L / 2)) ** 0.8;
    const w = (rnd() + rnd() + rnd() - 1.5) * 0.9 * half;
    const r = 0.5 + rnd() * 1.9;
    stamp(muds[i % 4], u, w, r, r * (0.45 + rnd() * 0.5), 0.2 + rnd() * 0.34);
  }
  for (const s of [-1, 1]) {
    const line = (s * L) / 2;
    // The goalmouth: bare from post to post, dark and wet where the keeper stands.
    for (let i = 0; i < 320; i++) {
      const out = rnd() * rnd() * 9.5;
      const r = 0.4 + rnd() * 1.1;
      stamp(muds[i % 4], line - s * (out + 0.2), (rnd() + rnd() - 1) * (5.4 + out * 0.4), r, r * (0.5 + rnd() * 0.5), 0.5 + rnd() * 0.45);
    }
    for (let i = 0; i < 46; i++) stamp(muds[1], line - s * (0.8 + rnd() * 2.2), (rnd() * 2 - 1) * 2.6, 0.7, 0.5, 0.55);
    for (let i = 0; i < 9; i++) stamp(muds[i % 4], line - s * (11 + rnd() * 0.8 - 0.4), rnd() * 1.4 - 0.7, 0.6, 0.45, 0.55);
    // The linesmen's run, and where the players come on by the dugouts.
    for (let i = 0; i < 70; i++) stamp(muds[i % 4], (rnd() * 2 - 1) * 40, s * (Wd / 2 + 0.9 + rnd() * 0.5), 0.9, 0.3, 0.14 + rnd() * 0.16);
  }
  for (let i = 0; i < 60; i++) stamp(muds[i % 4], 9 + (rnd() + rnd() - 1) * 9, Wd / 2 + 0.5 + rnd() * 1.4, 0.8, 0.45, 0.3);
  grain(g, 256, 'rgba(18, 28, 6, 0.20)', 'rgba(176, 178, 112, 0.13)', 29, Math.max(1, k / 14));
  grain(g, 193, 'rgba(30, 30, 10, 0.11)', 'rgba(150, 160, 90, 0.09)', 31, Math.max(1, k / 7));

  // The lines: 12 cm of lime, over the grass.
  g.strokeStyle = 'rgba(232, 232, 222, 0.80)';
  g.fillStyle = 'rgba(232, 232, 222, 0.80)';
  g.lineWidth = Math.max(1.6, 0.12 * k);
  const rect = (u0: number, u1: number, w0: number, w1: number) => g.strokeRect(X(u0), Y(w0), (u1 - u0) * k, (w1 - w0) * k);
  const arc = (u: number, w: number, r: number, a0: number, a1: number) => {
    g.beginPath();
    g.arc(X(u), Y(w), r * k, a0, a1);
    g.stroke();
  };
  rect(-L / 2, L / 2, -Wd / 2, Wd / 2);
  g.beginPath();
  g.moveTo(X(0), Y(-Wd / 2));
  g.lineTo(X(0), Y(Wd / 2));
  g.stroke();
  arc(0, 0, 9.15, 0, Math.PI * 2);
  const spot = (u: number) => {
    g.beginPath();
    g.arc(X(u), Y(0), Math.max(1.5, 0.12 * k), 0, Math.PI * 2);
    g.fill();
  };
  spot(0);
  for (const s of [-1, 1]) {
    const gl = (s * L) / 2;
    rect(Math.min(gl, gl - s * 16.5), Math.max(gl, gl - s * 16.5), -20.16, 20.16);
    rect(Math.min(gl, gl - s * 5.5), Math.max(gl, gl - s * 5.5), -9.16, 9.16);
    spot(gl - s * 11);
    // The arc outside the box: the part of the 9.15 m circle round the spot beyond 16.5 m.
    const a = Math.acos(5.5 / 9.15);
    if (s < 0) arc(gl + 11, 0, 9.15, -a, a);
    else arc(gl - 11, 0, 9.15, Math.PI - a, Math.PI + a);
    for (const t of [-1, 1]) {
      const cw = (t * Wd) / 2;
      const start = s < 0 ? (t < 0 ? 0 : -Math.PI / 2) : t < 0 ? Math.PI / 2 : Math.PI;
      arc(gl, cw, 1, start, start + Math.PI / 2);
    }
    // Trodden over in front of goal.
    for (let i = 0; i < 40; i++) stamp(muds[i % 4], gl - s * rnd() * 6, (rnd() * 2 - 1) * 6, 0.5, 0.3, 0.3);
  }
  for (let i = 0; i < 90; i++) stamp([dark, moss, muds[0]][i % 3], (rnd() * 2 - 1) * 14, (rnd() * 2 - 1) * 14, 0.6, 0.4, 0.3);
  return c;
}

/** The car park's rectangle in the ground's frame, and its picture at `k` pixels a metre (see-through where nothing lies). */
export const PARK_BOX = { u0: 54, u1: 87, w0: -36, w1: 42 };
export function parkCanvas(k: number): HTMLCanvasElement {
  const B = PARK_BOX;
  const [c, g] = canvas((B.u1 - B.u0) * k, (B.w1 - B.w0) * k);
  const rnd = numbers(41);
  const [ux, uz] = S.u;
  const [wx, wz] = S.w;
  const X = (u: number) => (u - B.u0) * k;
  const Y = (w: number) => (w - B.w0) * k;
  const rings = S.surfaces.asphalt.map((r) => r.map(([x, z]) => {
    const dx = x - S.centre[0];
    const dz = z - S.centre[1];
    return [dx * ux + dz * uz, dx * wx + dz * wz];
  }));
  const trace = () => {
    g.beginPath();
    for (const r of rings) {
      r.forEach(([u, w], i) => (i ? g.lineTo(X(u), Y(w)) : g.moveTo(X(u), Y(w))));
      g.closePath();
    }
  };
  const stamp = (b: HTMLCanvasElement, u: number, w: number, ru: number, rw: number, a: number, turn = rnd() * 6.28) => {
    g.save();
    g.globalAlpha = a;
    g.translate(X(u), Y(w));
    g.rotate(turn);
    g.drawImage(b, -ru * k, -rw * k, ru * 2 * k, rw * 2 * k);
    g.restore();
  };
  const black = blot('18, 17, 16', 43);
  const dust = blot('150, 140, 122', 47);
  const mud = blot('84, 70, 50', 53);
  const grass = blot('66, 72, 34', 59);
  const straw = blot('112, 100, 62', 61);
  const inBay = (u: number, w: number) => S.parking.bays.some((b) => u > b.u0 && u < b.u1 && w > b.w0 && w < b.w1);
  g.save();
  trace();
  g.clip();
  // Large lighter and darker fields: years of sun, rain and salt.
  for (let i = 0; i < 90; i++) stamp(i % 2 ? black : dust, B.u0 + rnd() * 33, B.w0 + rnd() * 78, 2.5 + rnd() * 5, 1.6 + rnd() * 4, 0.10 + rnd() * 0.12);
  // Old repairs, darker and square, their seams tarred.
  for (const [u, w, a, b] of [[66.2, 14.2, 3.4, 1.5], [73.4, -6.6, 1.6, 4.2], [70.6, 30.4, 5.2, 1.3], [64.6, -13.2, 1.5, 2.6], [78.6, 21.4, 2.4, 2.1], [67.8, -25.6, 3.1, 1.9]]) {
    g.fillStyle = 'rgba(30, 30, 32, 0.24)';
    g.fillRect(X(u), Y(w), a * k, b * k);
    g.strokeStyle = 'rgba(14, 14, 15, 0.38)';
    g.lineWidth = 0.05 * k;
    g.strokeRect(X(u), Y(w), a * k, b * k);
  }
  // Where every car drives: in from the lane, down the middle and back, two tracks polished paler.
  for (const off of [-0.75, 0.75]) {
    for (const [width, a] of [[0.95, 0.018], [0.7, 0.02], [0.45, 0.022], [0.25, 0.02]]) {
      g.strokeStyle = `rgba(196, 190, 176, ${a})`;
      g.lineWidth = width * k;
      for (const lane of [68.2, 71.4]) {
        g.beginPath();
        g.moveTo(X(87), Y(36.6 + off));
        g.bezierCurveTo(X(77), Y(36.6 + off), X(lane + off), Y(33), X(lane + off), Y(22));
        g.lineTo(X(lane + off), Y(-18));
        g.bezierCurveTo(X(lane + off), Y(-26), X(66), Y(-29 + off), X(61), Y(-29.5 + off));
        g.stroke();
      }
    }
  }
  // Cracks, wandering.
  g.strokeStyle = 'rgba(14, 13, 12, 0.5)';
  for (let i = 0; i < 34; i++) {
    let u = B.u0 + 3 + rnd() * 28;
    let w = B.w0 + 3 + rnd() * 72;
    if (inBay(u, w)) continue;
    let a = rnd() * 6.28;
    g.lineWidth = (0.012 + rnd() * 0.02) * k;
    g.beginPath();
    g.moveTo(X(u), Y(w));
    for (let j = 0; j < 14; j++) {
      a += (rnd() - 0.5) * 1.1;
      u += Math.cos(a) * 0.32;
      w += Math.sin(a) * 0.32;
      g.lineTo(X(u), Y(w));
    }
    g.stroke();
  }
  for (const b of S.parking.bays) {
    const n = Math.round((b.w1 - b.w0) / S.parking.step);
    const lane = b.nose < 0 ? b.u1 : b.u0;
    for (let i = 0; i < n; i++) {
      const w = b.w1 - S.parking.step * (i + 0.5);
      const mid = (b.u0 + b.u1) / 2;
      // Two ruts, an engine's drips, and what the wheels carry out onto the asphalt.
      for (const s of [-0.75, 0.75]) for (let j = 0; j < 8; j++) stamp(j % 2 ? mud : black, b.u0 + 0.4 + rnd() * (b.u1 - b.u0 - 0.2), w + s + rnd() * 0.2 - 0.1, 0.7, 0.2, 0.3, 0);
      stamp(black, mid + b.nose * 1.5 + rnd() * 0.5, w + rnd() * 0.5 - 0.25, 0.4, 0.3, 0.75);
      for (let j = 0; j < 5; j++) stamp(j % 2 ? mud : dust, lane - b.nose * rnd() * 1.6, w + (rnd() - 0.5) * 2.2, 0.9, 0.35, 0.28, 0);
    }
    for (let i = 0; i < 1500; i++) {
      const v = 96 + Math.floor(rnd() * 54);
      g.fillStyle = `rgba(${v}, ${v - 6}, ${v - 16}, 0.3)`;
      g.fillRect(X(lane - b.nose * rnd() * rnd() * 1.8), Y(b.w0 + rnd() * (b.w1 - b.w0)), 1 + rnd(), 1 + rnd());
    }
  }
  g.restore();
  // The edges: grass and moss creep over them, so none is a straight cut; leaves lie along them.
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const [ua, wa] = r[i];
      const [ub, wb] = r[(i + 1) % r.length];
      const len = Math.hypot(ub - ua, wb - wa);
      const lane = ua > 84 && ub > 84; // open to the lane
      if (lane) continue;
      for (let d = 0; d < len; d += 0.16) {
        const t = d / len;
        const u = ua + (ub - ua) * t + (rnd() - 0.5) * 0.5;
        const w = wa + (wb - wa) * t + (rnd() - 0.5) * 0.5;
        const s = 0.16 + rnd() * rnd() * 0.75;
        stamp(rnd() < 0.62 ? grass : rnd() < 0.5 ? mud : straw, u, w, s, s * 0.7, 0.75);
        if (rnd() < 0.4) {
          const v = rnd();
          g.fillStyle = `rgba(${96 + 60 * v}, ${66 + 34 * v}, ${30 + 14 * v}, 0.85)`;
          g.fillRect(X(u + (rnd() - 0.5) * 2.4), Y(w + (rnd() - 0.5) * 2.4), 0.07 * k, 0.045 * k);
        }
      }
    }
  }
  return c;
}

/** The puddles left in the low spots: (u, w, half length, half width, turn). */
export const PUDDLES: [number, number, number, number, number][] = [
  [70.2, -9.4, 1.9, 0.8, 1.4], [66.3, -21.6, 2.3, 1.0, 0.5], [74.6, 11.4, 1.1, 0.6, 0.9], [66.4, 34.6, 1.5, 0.6, 0.1], [79.4, 32.6, 1.9, 0.7, -0.1], [69.3, 17.2, 0.9, 0.5, 1.2],
];

/** A pollard willow's shoots in winter, seen from the side: `n` pixels square, its head at the bottom's middle. */
export function twigCanvas(n: number): HTMLCanvasElement {
  const [c, g] = canvas(n, n);
  const rnd = numbers(71);
  // Faintly the shoots' colour everywhere, so the smaller copies don't pull a black edge in.
  g.fillStyle = 'rgba(104, 88, 52, 0.004)';
  g.fillRect(0, 0, n, n);
  g.lineCap = 'round';
  const tones = ['#6d5b34', '#7d6a3c', '#5a4b2e', '#8a7542', '#4c402a'];
  for (let i = 0; i < 88; i++) {
    const lean = (rnd() + rnd() - 1) * 1.05;
    const len = (0.55 + rnd() * 0.42) * (1 - 0.32 * Math.abs(lean)) * n;
    const x0 = (0.5 + lean * 0.13 + (rnd() - 0.5) * 0.08) * n;
    const bend = (rnd() - 0.5) * 0.10 * n;
    const x1 = x0 + Math.sin(lean * 0.72) * len;
    const y1 = n - Math.cos(lean * 0.72) * len;
    g.strokeStyle = tones[i % 5];
    // Thinner towards the tip: three strokes one over the other.
    for (const [t, w] of [[1, 0.0022], [0.72, 0.0036], [0.4, 0.0052]]) {
      g.lineWidth = Math.max(0.7, w * n);
      g.beginPath();
      g.moveTo(x0, n);
      g.quadraticCurveTo((x0 + x1) / 2 - bend * t, n + ((y1 - n) / 2) * t, x0 + (x1 - x0) * t, n + (y1 - n) * t);
      g.stroke();
    }
  }
  return c;
}
