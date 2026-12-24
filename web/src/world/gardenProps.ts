import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GardenProp, GardenShed, PropKind } from './backGardens';
import { snowy } from './snowCover';

/**
 * The things in the village's back gardens that aren't blocks (world/backGardens.ts puts them): rotary washing lines,
 * trampolines, swing frames, small greenhouses and compost bins. Made here in code, each a few boxes and cylinders painted
 * per vertex, plain and a little weathered (understated, not toy-like). The gardens' props of each square of CHUNK metres
 * are one mesh (one draw call, culled as a whole), with the greenhouses' glass one more; drawn within DRAW metres, on
 * Medium and up only (a phone never builds them: world/villagePlots.ts `light`). They are not walked against.
 *
 * The sheds too, on every preset: boards or ribbed sheets on a darker backing (each board a quad of its own shade, the
 * gaps between them dark), a pent or low gable roof of felt or corrugated sheets with its overhang, a framed door (two on
 * some) and on some a small window. On a phone (`plain`) the same shed without the boards, the laps and the ribs.
 */

/** The squares the props are merged in (m), and how far they are drawn (m). */
const CHUNK = 120;
const DRAW = 320;

type V3 = [number, number, number];

/** A part's geometry with only its position, normal and a colour per vertex (one byte a channel). */
export function part(g: THREE.BufferGeometry, color: string, m?: THREE.Matrix4): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (m) g.applyMatrix4(m);
  const c = new THREE.Color(color);
  const rgb = [c.r, c.g, c.b].map((v) => Math.round(v * 255));
  const colors = new Uint8Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set(rgb, i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  return g.index ? g.toNonIndexed() : g;
}

/** A box w x h x d with its middle at (x, y, z). */
export function box(w: number, h: number, d: number, at: V3, color: string): THREE.BufferGeometry {
  return part(new THREE.BoxGeometry(w, h, d), color, new THREE.Matrix4().makeTranslation(...at));
}

/** A square bar `thick` thick from a to b. */
export function bar(a: V3, b: V3, thick: number, color: string, round = false): THREE.BufferGeometry {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const g = round ? new THREE.CylinderGeometry(thick / 2, thick / 2, len, 6, 1, true) : new THREE.BoxGeometry(thick, len, thick);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1));
  return part(g, color, m);
}

/** A trampoline's pad: a soft round cushion over its springs, in eight pieces, pinched in where they are sewn together. */
function cushion(): THREE.BufferGeometry {
  // Its section, from the mat outwards: radius, height (m) and how much of it a seam pulls in.
  const section: V3[] = [[1.33, 0.89, 0], [1.332, 0.912, 0.4], [1.36, 0.93, 1], [1.43, 0.937, 1], [1.5, 0.93, 1], [1.545, 0.912, 0.8], [1.56, 0.885, 0.5], [1.558, 0.83, 0.2]];
  const steps = [0, 0.025, 0.08, 0.35, 0.65, 0.92, 0.975]; // round each piece: close together at its seams
  const pos: number[] = [];
  const index: number[] = [];
  const rgb: number[] = [];
  const [green, seam] = [new THREE.Color('#3a5c44'), new THREE.Color('#1f3226')];
  const around = 8 * steps.length;
  for (let k = 0; k < around; k++) {
    const step = steps[k % steps.length];
    const angle = ((Math.floor(k / steps.length) + step) * Math.PI) / 4;
    const pinch = step === 0 ? 1 : step === 0.025 || step === 0.975 ? 0.35 : 0;
    const c = green.clone().lerp(seam, step === 0 ? 0.9 : 0);
    for (const [r, y, soft] of section) {
      const at = r - (r > 1.5 ? 0.012 * pinch * soft : 0);
      pos.push(Math.cos(angle) * at, y - 0.02 * pinch * soft, Math.sin(angle) * at);
      rgb.push(c.r * 255, c.g * 255, c.b * 255);
    }
    const [a, b] = [k * section.length, ((k + 1) % around) * section.length];
    for (let i = 0; i + 1 < section.length; i++) index.push(a + i, b + i, a + i + 1, a + i + 1, b + i, b + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(rgb), 3, true));
  return g.toNonIndexed();
}

const STEEL = '#8f9499';
const LINE = '#cfcfc8';
const TIMBER = '#7d6149';
const ALU = '#b3b6b8';

/**
 * Each kind's shape, its foot's middle at the origin, its front +z: [solid parts, glass]. `still`: with the trampoline's mat
 * and the swing's seats; else those move and are drawn apart (toys/mats.ts, toys/seats.ts).
 */
function shape(kind: PropKind, still: boolean): [THREE.BufferGeometry, THREE.BufferGeometry | null] {
  const parts: THREE.BufferGeometry[] = [];
  let glass: THREE.BufferGeometry[] = [];
  if (kind === 'washing') {
    // A rotary dryer: a pole, four arms from its top sloping down a little, four squares of line between them.
    parts.push(bar([0, 0, 0], [0, 1.85, 0], 0.045, STEEL, true));
    const arm = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
    for (let i = 0; i < 4; i++) parts.push(bar(arm((i * Math.PI) / 2, 0.05, 1.82), arm((i * Math.PI) / 2, 1.45, 1.68), 0.025, STEEL, true));
    for (const r of [0.55, 0.9, 1.25]) {
      const y = 1.82 - (0.14 * r) / 1.4;
      for (let i = 0; i < 4; i++) parts.push(bar(arm((i * Math.PI) / 2, r, y), arm(((i + 1) * Math.PI) / 2, r, y), 0.008, LINE));
    }
  } else if (kind === 'trampoline') {
    // A round trampoline 3 m across on three W-shaped legs, its dark mat inside a green pad over the springs.
    const flat = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
    if (still) parts.push(part(new THREE.CircleGeometry(1.36, 28), '#1c1d1f', flat.clone().setPosition(0, 0.9, 0)));
    parts.push(cushion());
    parts.push(part(new THREE.RingGeometry(1.33, 1.56, 48), '#2b332d', new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.83, 0))); // its underside
    // The steel ring under it, and its legs: two uprights and a bar along the ground.
    parts.push(part(new THREE.TorusGeometry(1.49, 0.024, 6, 40), STEEL, flat.clone().setPosition(0, 0.82, 0)));
    for (let i = 0; i < 3; i++) {
      const at = (a: number, y: number): V3 => [Math.cos(a) * 1.49, y, Math.sin(a) * 1.49];
      const [a, b] = [(i * 2 * Math.PI) / 3 + 0.3, (i * 2 * Math.PI) / 3 + 1.35];
      parts.push(bar(at(a, 0.03), at(a, 0.82), 0.042, STEEL, true), bar(at(b, 0.03), at(b, 0.82), 0.042, STEEL, true), bar(at(a, 0.03), at(b, 0.03), 0.042, STEEL, true));
    }
  } else if (kind === 'swing') {
    // A timber swing frame: two A-frames, the beam over them, two seats on ropes.
    for (const x of [-1.25, 1.25]) {
      parts.push(bar([x, 0, -0.85], [x, 2.15, 0], 0.08, TIMBER), bar([x, 0, 0.85], [x, 2.15, 0], 0.08, TIMBER));
      parts.push(bar([x, 0.6, -0.62], [x, 0.6, 0.62], 0.05, TIMBER));
    }
    parts.push(bar([-1.4, 2.2, 0], [1.4, 2.2, 0], 0.1, TIMBER));
    for (const x of still ? [-0.55, 0.55] : []) {
      for (const dx of [-0.225, 0.225]) parts.push(bar([x + dx, 2.15, 0], [x + dx, 0.45, 0], 0.015, '#bdb29a', true));
      parts.push(box(0.51, 0.03, 0.17, [x, 0.44, 0], '#3a3b3d'));
    }
  } else if (kind === 'greenhouse') {
    // A small greenhouse 2.5 x 1.9 m: an aluminium frame on a low base, glass walls and a pitched glass roof.
    const [w, d, eave, ridge] = [2.5, 1.9, 1.55, 2.25];
    const [x0, x1, z0, z1] = [-w / 2, w / 2, -d / 2, d / 2];
    parts.push(box(w, 0.12, d, [0, 0.06, 0], '#8d8a84'));
    for (const x of [x0, -0.42, 0.42, x1]) for (const z of [z0, z1]) parts.push(bar([x, 0.12, z], [x, eave, z], 0.035, ALU));
    for (const z of [z0, z1]) parts.push(bar([x0, eave, z], [x1, eave, z], 0.04, ALU));
    for (const x of [x0, x1]) parts.push(bar([x, eave, z0], [x, ridge, 0], 0.035, ALU), bar([x, eave, z1], [x, ridge, 0], 0.035, ALU));
    parts.push(bar([x0, ridge, 0], [x1, ridge, 0], 0.045, ALU));
    const pane = (a: V3, b: V3, c: V3, e: V3) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...e], 3));
      g.computeVertexNormals();
      return part(g, '#ffffff');
    };
    glass = [
      pane([x0, 0.12, z1], [x1, 0.12, z1], [x1, eave, z1], [x0, eave, z1]),
      pane([x1, 0.12, z0], [x0, 0.12, z0], [x0, eave, z0], [x1, eave, z0]),
      pane([x1, 0.12, z1], [x1, 0.12, z0], [x1, eave, z0], [x1, eave, z1]),
      pane([x0, 0.12, z0], [x0, 0.12, z1], [x0, eave, z1], [x0, eave, z0]),
      pane([x0, eave, z1], [x1, eave, z1], [x1, ridge, 0], [x0, ridge, 0]),
      pane([x1, eave, z0], [x0, eave, z0], [x0, ridge, 0], [x1, ridge, 0]),
      pane([x1, eave, z1], [x1, eave, z0], [x1, ridge, 0], [x1, ridge, 0]),
      pane([x0, eave, z0], [x0, eave, z1], [x0, ridge, 0], [x0, ridge, 0]),
    ];
  } else {
    // A plastic compost bin, dark green, a little narrower at the top, with its lid.
    parts.push(part(new THREE.CylinderGeometry(0.33, 0.4, 0.82, 10), '#2c3a2e', new THREE.Matrix4().makeTranslation(0, 0.41, 0)));
    parts.push(part(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10), '#26322a', new THREE.Matrix4().makeTranslation(0, 0.85, 0)));
  }
  return [mergeGeometries(parts), glass.length ? mergeGeometries(glass) : null];
}


/** The sheds' stains and paints, by GardenShed.colour: timber (brown, grey-green, black, natural), metal. */
const STAIN = ['#6a4b34', '#5c6655', '#2e2c2a', '#a5845e'];
const PAINT = ['#6f7a6b', '#4d5154', '#b8b2a2', '#5d6b5c'];
const FELT = '#2f2f31';
const SHEETS = ['#7b7e80', '#44503f', '#3b3d40', '#6e3b32'];

/** Triangles with a colour per vertex, collected as plain arrays. */
class Mesher {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  /** A quad a, b, c, e (counter-clockwise seen from outside) facing `n`. */
  quad(a: V3, b: V3, c: V3, e: V3, n: V3, color: THREE.Color): void {
    for (const v of [a, b, c, a, c, e]) {
      this.pos.push(...v);
      this.nor.push(...n);
      this.col.push(Math.round(color.r * 255), Math.round(color.g * 255), Math.round(color.b * 255));
    }
  }
  /** A box between two corners, its six sides. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: THREE.Color): void {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], color);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], color);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], color);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], color);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], color);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 3, true));
    return g;
  }
}

/** A number in [0, 1) from two, the same every time (a board's shade). */
const jitter = (a: number, b: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** A shed, its foot's middle at the origin, its front (the door's side) +z. */
function shedShape(s: GardenShed, plain: boolean): THREE.BufferGeometry {
  const m = new Mesher();
  const [hw, hd] = [s.w / 2, s.d / 2];
  const pent = s.roof === 'pent';
  // The walls' top along each side, at t across it (x on the front and back, z on the sides).
  const top = (side: number, t: number) =>
    pent ? (side === 0 ? s.eave + s.rise : side === 1 ? s.eave : s.eave + (s.rise * (t + hd)) / s.d) : side <= 1 ? s.eave + s.rise * (1 - Math.abs(t) / hw) : s.eave;
  // The four sides: front, back, right, left; the point at (t, y) a little `out` of each, and its normal.
  const sides: { n: V3; span: number; at: (t: number, y: number, out: number) => V3 }[] = [
    { n: [0, 0, 1], span: hw, at: (t, y, o) => [t, y, hd + o] },
    { n: [0, 0, -1], span: hw, at: (t, y, o) => [-t, y, -hd - o] },
    { n: [1, 0, 0], span: hd, at: (t, y, o) => [hw + o, y, -t] },
    { n: [-1, 0, 0], span: hd, at: (t, y, o) => [-hw - o, y, t] },
  ];
  // The back and the right run t the other way round; their tops by the t of the front's and the left's.
  const topOf = (i: number, t: number) => top(i, i === 1 || i === 2 ? -t : t);
  const timber = s.walls !== 'metal';
  const base = new THREE.Color(timber ? STAIN[s.colour] : PAINT[s.colour]);
  const dark = base.clone().multiplyScalar(0.45);
  const shade = (k: number) => base.clone().multiplyScalar(0.86 + 0.24 * k);
  const foot = -0.2;
  const from = s.walls === 'brick' ? s.eave - 0.02 : foot; // brick to the eave: timber above (a pent's sides, a gable's ends)
  sides.forEach((side, i) => {
    // The backing, in strips with a break at the middle (a gable's apex).
    const cuts = [-side.span, ...(i <= 1 && !pent ? [0] : []), side.span];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const [t0, t1] = [cuts[k], cuts[k + 1]];
      const [y0, y1] = [topOf(i, t0), topOf(i, t1)];
      if (Math.max(y0, y1) <= from + 0.01) continue;
      m.quad(side.at(t0, from, 0), side.at(t1, from, 0), side.at(t1, Math.max(from, y1), 0), side.at(t0, Math.max(from, y0), 0), side.n, plain ? base : dark);
    }
    if (plain) return;
    if (s.boards === 'up' || !timber) {
      // Boards (or the sheets' ribs) up and down, each its own shade, a dark gap between them.
      const width = timber ? 0.145 : 0.1;
      const gap = timber ? 0.012 : 0;
      for (let t = -side.span; t < side.span - 0.02; t += width) {
        const [t0, t1] = [t + gap / 2, Math.min(side.span, t + width) - gap / 2];
        const [y0, y1] = [topOf(i, t0), topOf(i, t1)];
        if (Math.max(y0, y1) <= from + 0.01) continue;
        const k = timber ? jitter(t * 7 + i, s.x + s.z) : Math.round((t + side.span) / width) % 2;
        const out = timber ? 0.015 : 0.008 + 0.012 * k;
        m.quad(side.at(t0, from, out), side.at(t1, from, out), side.at(t1, Math.max(from, y1), out), side.at(t0, Math.max(from, y0), out), side.n, timber ? shade(k) : base.clone().multiplyScalar(0.9 + 0.14 * k));
      }
    } else {
      // Boards across, each lapping the one below (a lighter top edge), cut along the top.
      for (let y = from; y < s.eave + s.rise; y += 0.15) {
        const k = jitter(y * 13 + i, s.x - s.z);
        const [ya, yb] = [y + 0.01, y + 0.15];
        // Cut at the top's line: in each half (the top is straight in each), from where it crosses the board's foot and
        // head, so none reaches past a gable's or a pent's edge.
        for (const [h0, h1] of [[-side.span, 0], [0, side.span]]) {
          const [y0, y1] = [topOf(i, h0), topOf(i, h1)];
          const ts = [h0, h1];
          for (const y of [ya, yb]) if ((y0 - y) * (y1 - y) < 0) ts.push(h0 + ((y - y0) / (y1 - y0)) * (h1 - h0));
          ts.sort((p, q) => p - q);
          const head = (t: number) => Math.min(yb, y0 + ((t - h0) / (h1 - h0)) * (y1 - y0));
          for (let j = 0; j + 1 < ts.length; j++) {
            const [p, q] = [ts[j], ts[j + 1]];
            if (q - p < 1e-4 || head((p + q) / 2) <= ya + 1e-4) continue;
            m.quad(side.at(p, ya, 0.015), side.at(q, ya, 0.015), side.at(q, Math.max(ya, head(q)), 0.015), side.at(p, Math.max(ya, head(p)), 0.015), side.n, shade(k));
          }
        }
      }
    }
  });
  // The corner posts of a timber shed, a little lighter.
  if (timber && !plain) {
    const post = base.clone().multiplyScalar(1.12);
    for (const [x, z] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
      m.box(x - 0.04, foot, z - 0.04, x + 0.04, Math.min(top(0, x), top(1, x), top(2, z), top(3, z)) - 0.02, z + 0.04, post);
    }
  }

  // The roof: a slab 6 cm thick, out 15 cm all round.
  const over = 0.15;
  const thick = 0.06;
  const sheetColour = new THREE.Color(s.sheet === 'felt' ? FELT : SHEETS[s.colour]);
  const under = sheetColour.clone().multiplyScalar(0.6);
  /** One plane of roof from its high edge (hx, hy, hz) down to its low edge, `across` along x or z. */
  const plane = (lo: V3, hi: V3, half: number, alongX: boolean) => {
    // lo and hi: the middles of the low and the high edge; half: half its length along the edge.
    const e: V3 = alongX ? [half, 0, 0] : [0, 0, half];
    const add = (p: V3, q: V3, f = 1): V3 => [p[0] + q[0] * f, p[1] + q[1] * f, p[2] + q[2] * f];
    const down: V3 = [lo[0] - hi[0], lo[1] - hi[1], lo[2] - hi[2]];
    const len = Math.hypot(...down);
    const nUp: V3 = alongX ? [0, Math.abs(down[2]) / len, (-down[1] * Math.sign(down[2])) / len] : [(-down[1] * Math.sign(down[0])) / len, Math.abs(down[0]) / len, 0];
    const lift = (p: V3, f: number): V3 => add(p, nUp, f);
    const [a, b, c, d] = [add(lo, e, -1), add(lo, e), add(hi, e), add(hi, e, -1)];
    // Ordered counter-clockwise from above.
    const up = (p: V3[]) => {
      const cross = (p[1][0] - p[0][0]) * (p[2][2] - p[0][2]) - (p[1][2] - p[0][2]) * (p[2][0] - p[0][0]);
      return cross > 0 ? [p[0], p[3], p[2], p[1]] : p;
    };
    const [p0, p1, p2, p3] = up([a, b, c, d]);
    m.quad(lift(p0, thick), lift(p1, thick), lift(p2, thick), lift(p3, thick), nUp, sheetColour);
    m.quad(p3, p2, p1, p0, [-nUp[0], -nUp[1], -nUp[2]], under);
    // Its edges (the fascia).
    const ring = [p0, p1, p2, p3];
    for (let k = 0; k < 4; k++) {
      const [q0, q1] = [ring[k], ring[(k + 1) % 4]];
      const out: V3 = [q1[2] - q0[2], 0, -(q1[0] - q0[0])];
      const l = Math.hypot(out[0], out[2]) || 1;
      m.quad(q0, q1, lift(q1, thick), lift(q0, thick), [-out[0] / l, 0, -out[2] / l], under);
    }
    if (plain) return;
    if (s.sheet === 'felt') {
      // The felt's rolls lap across the slope about every 0.9 m: a lighter line.
      const lap = sheetColour.clone().multiplyScalar(1.35);
      for (let f = 0.9; f < len - 0.1; f += 0.9) {
        const g = f / len;
        const q = add(hi, down, g);
        const strip = (o: number): V3 => add(lift(q, thick + 0.004), down, o / len);
        const [s0, s1] = [strip(0), strip(0.04)];
        const pts = up([add(s1, e, -1), add(s1, e), add(s0, e), add(s0, e, -1)]);
        m.quad(pts[0], pts[1], pts[2], pts[3], nUp, lap);
      }
    } else {
      // The sheets' ribs down the slope, every 15 cm.
      const rib = sheetColour.clone().multiplyScalar(1.25);
      const across: V3 = alongX ? [1, 0, 0] : [0, 0, 1];
      for (let t = -half + 0.05; t < half - 0.03; t += 0.15) {
        const h0 = lift(add(hi, across, t), thick + 0.012);
        const l0 = lift(add(lo, across, t), thick + 0.012);
        const pts = up([l0, add(l0, across, 0.04), add(h0, across, 0.04), h0]);
        m.quad(pts[0], pts[1], pts[2], pts[3], nUp, rib);
      }
    }
  };
  if (pent) {
    const slope = s.rise / s.d;
    plane([0, s.eave - slope * over, -hd - over], [0, s.eave + s.rise + slope * over, hd + over], hw + over, true);
  } else {
    const slope = s.rise / hw;
    for (const side of [-1, 1]) plane([side * (hw + over), s.eave - slope * over, 0], [0, s.eave + s.rise, 0], hd + over, false);
  }

  // The door (two on some): a framed panel, darker, in the front; a ledged and braced one on a timber shed.
  const doorW = s.doors === 2 ? 1.5 : 0.82;
  const doorH = Math.min(1.85, s.eave - 0.12);
  const x0 = s.doorAt - doorW / 2;
  const x1 = s.doorAt + doorW / 2;
  const z = hd + (plain ? 0.01 : 0.022);
  const panel = timber ? base.clone().multiplyScalar(0.72) : base.clone().multiplyScalar(0.8);
  const frame = timber ? base.clone().multiplyScalar(1.25) : new THREE.Color(ALU);
  m.quad([x0, -0.02, z], [x1, -0.02, z], [x1, doorH, z], [x0, doorH, z], [0, 0, 1], plain ? dark : panel);
  if (!plain) {
    m.box(x0 - 0.06, -0.02, hd, x0, doorH + 0.06, z + 0.03, frame);
    m.box(x1, -0.02, hd, x1 + 0.06, doorH + 0.06, z + 0.03, frame);
    m.box(x0, doorH, hd, x1, doorH + 0.06, z + 0.03, frame);
    if (s.doors === 2) m.box(s.doorAt - 0.01, 0, z, s.doorAt + 0.01, doorH, z + 0.012, dark);
    if (timber) {
      // Ledges top and bottom, a brace between them, on each leaf.
      for (const [l0, l1] of s.doors === 2 ? [[x0, s.doorAt], [s.doorAt, x1]] : [[x0, x1]]) {
        m.box(l0 + 0.04, 0.22, z, l1 - 0.04, 0.33, z + 0.025, frame);
        m.box(l0 + 0.04, doorH - 0.36, z, l1 - 0.04, doorH - 0.25, z + 0.025, frame);
        const g = bar([l0 + 0.1, 0.33, z + 0.012], [l1 - 0.1, doorH - 0.36, z + 0.012], 0.09, '#000');
        const p = g.attributes.position;
        for (let k = 0; k < p.count; k++) {
          m.pos.push(p.getX(k), p.getY(k), p.getZ(k));
          m.nor.push(g.attributes.normal.getX(k), g.attributes.normal.getY(k), g.attributes.normal.getZ(k));
          m.col.push(Math.round(frame.r * 255), Math.round(frame.g * 255), Math.round(frame.b * 255));
        }
        g.dispose();
      }
    }
    // A handle.
    const hx = s.doors === 2 ? s.doorAt + 0.1 : s.doorAt + (s.doorAt > 0 ? -1 : 1) * (doorW / 2 - 0.1);
    m.box(hx - 0.02, 1.0, z + 0.02, hx + 0.02, 1.12, z + 0.06, new THREE.Color('#1d1d1f'));
  }
  // A small window in a side, its frame and its dark glass.
  if (s.window) {
    const x = hw + (plain ? 0.01 : 0.03);
    const [y0, y1, z0, z1] = [1.2, 1.7, -0.35, 0.35];
    m.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], [1, 0, 0], new THREE.Color('#202830'));
    if (!plain) {
      const white = new THREE.Color('#d9d6cc');
      m.box(hw, y0 - 0.05, z0 - 0.05, x + 0.02, y0, z1 + 0.05, white);
      m.box(hw, y1, z0 - 0.05, x + 0.02, y1 + 0.05, z1 + 0.05, white);
      m.box(hw, y0, z0 - 0.05, x + 0.02, y1, z0, white);
      m.box(hw, y0, z1, x + 0.02, y1, z1 + 0.05, white);
      m.box(hw, y0, -0.015, x + 0.015, y1, 0.015, white);
    }
  }
  return m.geometry();
}

/** A trampoline or a swing where it stands (`y`: the ground's height there), for the things to play with (src/toys/). */
export interface PlacedProp {
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  open?: boolean;
}

/** One of these; `open`: in a public place, there on Low too; `tiles`: on rubber tiles, as on a school yard. */
export interface PublicProp extends GardenProp {
  open?: boolean;
  tiles?: boolean;
}

/** Rubber tiles of half a metre under a swing, 7 by 10, on the paving under them: `at` gives a point of the ground there. */
function rubberTiles(at: (x: number, z: number) => V3): THREE.BufferGeometry {
  const pos: number[] = [];
  const rgb: number[] = [];
  const quad = (c: V3[], k: number[]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const t = new THREE.Color('#6f4036').multiplyScalar(k[i]);
      pos.push(...c[i]);
      rgb.push(t.r * 255, t.g * 255, t.b * 255);
    }
  };
  const TOP = 0.055;
  const [w, d] = [7, 10];
  const up = (x: number, z: number, y: number): V3 => {
    const p = at(x, z);
    return [p[0], p[1] + y, p[2]];
  };
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < d; j++) {
      const [x, z] = [(i - w / 2) * 0.5, (j - d / 2) * 0.5];
      const k = 0.86 + 0.24 * jitter(i * 3 + 1, j * 7 + 2);
      // Its face, and round it the bevel down to the joint, darker.
      const ring = (e: number, y: number): V3[] => [[e, 0.5 - e], [0.5 - e, 0.5 - e], [0.5 - e, e], [e, e]].map(([a, b]) => up(x + a, z + b, y));
      const [face, joint] = [ring(0.014, TOP), ring(0, TOP - 0.008)];
      quad(face, [k, k, k, k]);
      for (let s = 0; s < 4; s++) {
        const n = (s + 1) % 4;
        quad([joint[s], joint[n], face[n], face[s]], [k * 0.4, k * 0.4, k * 0.8, k * 0.8]);
      }
    }
  }
  // Its edge, all round.
  const corners = [[-w / 4, d / 4], [w / 4, d / 4], [w / 4, -d / 4], [-w / 4, -d / 4]];
  corners.forEach(([x0, z0], s) => {
    const [x1, z1] = corners[(s + 1) % 4];
    const n = s % 2 ? d : w;
    for (let i = 0; i < n; i++) {
      const p = (f: number): [number, number] => [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f];
      const [a, b] = [p(i / n), p((i + 1) / n)];
      quad([up(...a, 0), up(...b, 0), up(...b, TOP - 0.008), up(...a, TOP - 0.008)], [0.4, 0.4, 0.55, 0.55]);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(rgb), 3, true));
  return g;
}

export class GardenProps {
  readonly group = new THREE.Group();
  /** The trampolines and swings, once built */
  readonly placed: PlacedProp[] = [];
  private chunks: { mesh: THREE.Object3D; at: THREE.Vector3; kind: 'garden' | 'public' | 'shed' }[] = [];

  constructor() {
    this.group.name = 'gardenProps';
  }

  /**
   * Builds the props (once): `groundAt` gives the ground's height at a point. `still`: the trampolines and swings with
   * their mats and seats, as nothing moves those (toys/toys.ts).
   */
  build(props: PublicProp[], groundAt: (x: number, z: number) => number, still = true): void {
    if (!props.length) return;
    const shapes = new Map<PropKind, [THREE.BufferGeometry, THREE.BufferGeometry | null]>();
    const cells = new Map<string, PublicProp[]>();
    for (const p of props) {
      const k = `${Math.floor(p.x / CHUNK)}|${Math.floor(p.z / CHUNK)}|${p.open ? 1 : 0}`;
      const c = cells.get(k);
      if (c) c.push(p);
      else cells.set(k, [p]);
    }
    const solid = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    const glass = new THREE.MeshStandardMaterial({ color: '#e3ece8', roughness: 0.08, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Matrix4();
    for (const list of cells.values()) {
      const parts: THREE.BufferGeometry[] = [];
      const panes: THREE.BufferGeometry[] = [];
      const centre = new THREE.Vector3();
      for (const p of list) {
        let s = shapes.get(p.kind);
        if (!s) shapes.set(p.kind, (s = shape(p.kind, still)));
        const y = groundAt(p.x, p.z);
        m.makeRotationY(p.yaw).setPosition(p.x, y, p.z);
        if (p.kind === 'trampoline' || p.kind === 'swing') this.placed.push({ kind: p.kind, x: p.x, y, z: p.z, yaw: p.yaw, open: p.open });
        parts.push(s[0].clone().applyMatrix4(m));
        if (p.tiles) {
          const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
          parts.push(rubberTiles((tx, tz) => {
            const [wx, wz] = [p.x + cos * tx + sin * tz, p.z - sin * tx + cos * tz];
            return [wx, groundAt(wx, wz), wz];
          }));
        }
        if (s[1]) panes.push(s[1].clone().applyMatrix4(m));
        centre.x += p.x / list.length;
        centre.z += p.z / list.length;
      }
      const mesh = new THREE.Mesh(mergeGeometries(parts), solid);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.material = 'old_wood'; // what a shot at it throws up: wood is most of it
      const holder = new THREE.Group().add(mesh);
      if (panes.length) {
        const g = new THREE.Mesh(mergeGeometries(panes), glass);
        g.renderOrder = 2;
        holder.add(g);
      }
      centre.y = mesh.geometry.boundingSphere?.center.y ?? 0;
      this.chunks.push({ mesh: holder, at: centre, kind: list[0].open ? 'public' : 'garden' });
      this.group.add(holder);
    }
    for (const s of shapes.values()) for (const g of s) g?.dispose();
  }

  /**
   * Builds the sheds (once), on every preset: one mesh per square of CHUNK metres. `plain` (a phone): without the boards,
   * the laps, the ribs and the door's frame.
   */
  buildSheds(sheds: GardenShed[], groundAt: (x: number, z: number) => number, plain: boolean): void {
    if (!sheds.length) return;
    const cells = new Map<string, GardenShed[]>();
    for (const s of sheds) {
      const k = `${Math.floor(s.x / CHUNK)}|${Math.floor(s.z / CHUNK)}`;
      const c = cells.get(k);
      if (c) c.push(s);
      else cells.set(k, [s]);
    }
    const material = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    const m = new THREE.Matrix4();
    for (const list of cells.values()) {
      const parts: THREE.BufferGeometry[] = [];
      const centre = new THREE.Vector3();
      for (const s of list) {
        // On the lowest corner's ground: the backing reaches 20 cm under it.
        const y = Math.min(...[-1, 1].flatMap((a) => [-1, 1].map((b) => groundAt(s.x + (a * s.w) / 2, s.z + (b * s.d) / 2))), groundAt(s.x, s.z) + 0.1);
        parts.push(shedShape(s, plain).applyMatrix4(m.makeRotationY(s.yaw).setPosition(s.x, y, s.z)));
        centre.x += s.x / list.length;
        centre.z += s.z / list.length;
      }
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      for (const g of parts) g.dispose();
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.material = 'old_wood';
      centre.y = mesh.geometry.boundingSphere?.center.y ?? 0;
      this.chunks.push({ mesh, at: centre, kind: 'shed' });
      this.group.add(mesh);
    }
  }

  /**
   * Each square drawn within DRAW metres of the camera; on Low (`low`) without the gardens' props. `cleared`: a game is fought
   * where the public ones stand (Zombies, Steal the flag): gone while it lasts.
   */
  update(camera: THREE.Camera, low: boolean, cleared = false): void {
    const c = camera.position;
    for (const { mesh, at, kind } of this.chunks) mesh.visible = !(kind === 'garden' ? low : kind === 'public' && cleared) && Math.hypot(at.x - c.x, at.z - c.z) < DRAW + CHUNK * 0.71;
  }
}

export const gardenProps = new GardenProps();
