import * as THREE from 'three';

/**
 * The bracken in the woods as it really is, on Medium and up (world/undergrowth.ts): a frond cut three times over, its side
 * leaves (pinnae) each with some twenty leaflets a side and those cut into lobes of a few millimetres. As triangles that is
 * tens of thousands a plant; the models of public/models/undergrowth.glb (Low and phones keep them) make do with nine flat
 * polygons a side, paper cut-outs from a few metres off.
 *
 * So the leaflets are a picture, as the big games do their ferns, and the frond's own shape stays geometry: near, every
 * pinna is a small strip that hangs and curls its own way; further off a frond is two half blades. The pictures are painted
 * here in code (one atlas, 1024 px square): how light a leaflet is and how brown, the colour itself comes per corner.
 */

/** The atlas's side (px), and the light its pictures average to: the corners' colours make up for it. */
const SIZE = 1024;
const MEAN = 0.72;
/** Where the pictures are cut: the material's alphaTest, and what the smaller copies are kept to. */
export const FROND_CUT = 0.5;
/** Of the pictures, x, y, width and height (px). A pinna: its root in the middle of the left side, its tip at the right. */
type Rect = readonly [number, number, number, number];
const pinnaAt = (k: number): Rect => [0, k * 170 + 2, 512, 164];
const PINNAE = { live: [pinnaAt(0), pinnaAt(1)], dead: [pinnaAt(2), pinnaAt(3)], tip: [pinnaAt(4)], deadTip: [pinnaAt(5)] };
/** Half a blade: its midrib along the lower side from the left, its pinnae up from it. */
const HALVES = { live: [[514, 2, 508, 252], [514, 258, 508, 252]] as Rect[], dead: [[514, 514, 508, 252], [514, 770, 508, 252]] as Rect[] };
/** Pairs of pinnae on a blade, and where along it each stands (0 at its foot): closer together towards the tip. */
const PAIRS = 9;
const pairAt = (i: number) => 0.02 + 0.9 * (1 - (1 - i / PAIRS) ** 1.35);
/** A pinna's length at a share `u` of the blade (in blades), and its angle from the midrib (radians). */
const pinnaLength = (u: number) => 0.5 * (1 - u) ** 1.05 + 0.05;
const pinnaAngle = (u: number) => ((64 - 20 * u) * Math.PI) / 180;

type Rand = () => number;
const random = (seed: number): Rand => {
  let s = (seed % 2147483646) + 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

// ---------------------------------------------------------------------------------------------------- the pictures

/** A leaflet's light (0 to 1) and how brown (> 0) or grey-green (< 0) it is, as a colour. */
const tone = (light: number, warm: number) => {
  const b = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
  return `rgb(${b(light * (1 + warm))},${b(light)},${b(light * (1 - warm * 1.3))})`;
};

/** One leaflet from (x, y) at angle `a`: a long one cut into lobes nearly to its vein, a short one whole with a wavy edge. */
function leaflet(g: CanvasRenderingContext2D, rand: Rand, x: number, y: number, a: number, len: number, wide: number, light: number, warm: number, dead: boolean): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.lineCap = 'round';
  const lobes = Math.round(len / 7.5);
  if (lobes < 4) {
    for (const [grow, l] of [[1, 0.62], [0.72, 1]] as const) {
      g.fillStyle = tone(light * l, warm);
      g.beginPath();
      g.moveTo(0, (-wide / 2) * 0.8 * grow);
      g.quadraticCurveTo(len * 0.62, (-wide / 2) * 1.05 * grow, len * (0.9 + 0.1 * grow), 0);
      g.quadraticCurveTo(len * 0.62, (wide / 2) * 1.05 * grow, 0, (wide / 2) * 0.8 * grow);
      g.fill();
    }
  } else {
    const step = len / lobes;
    /** Its half width at a share of its length: broad to two thirds, then to a blunt point. */
    const half = (t: number) => (wide / 2) * (t < 0.55 ? 0.9 + 0.1 * Math.sin((t / 0.55) * Math.PI) : 0.9 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.5) ** 2)));
    for (const pass of [0, 1]) {
      for (let k = lobes - 1; k >= 0; k--) {
        const t = (k + 0.5) / lobes;
        for (const side of [-1, 1]) {
          const reach = Math.max(1.2, half(t) - step * 0.35);
          // The dark pass a little wider: the line of shade between a lobe and the next. The upper row takes more light.
          g.strokeStyle = tone(light * (pass ? (side < 0 ? 1.08 : 0.84) * (0.9 + 0.18 * rand()) * (0.8 + 0.26 * t) : 0.45), warm + (dead ? (rand() - 0.5) * 0.1 : 0));
          g.lineWidth = step * (pass ? 0.72 : 1.02);
          g.beginPath();
          g.moveTo(k * step, 0);
          g.lineTo(k * step + reach * 0.42, side * reach * (dead ? 0.8 + 0.25 * rand() : 1));
          g.stroke();
        }
      }
    }
    g.strokeStyle = tone(light * 1.12, warm + 0.05);
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(len * 0.94, 0);
    g.stroke();
  }
  g.restore();
}

/** A pinna from (0, 0) along x: `n` leaflets a side, the longest `half` px; a dead one's shrivelled unevenly, the odd one gone. */
function pinnaPicture(g: CanvasRenderingContext2D, rand: Rand, length: number, half: number, n: number, dead: boolean, lit = 1, full = 1): void {
  for (let k = n - 1; k >= 0; k--) {
    const t = (k + 0.55) / (n + 0.3);
    const reach = Math.min(1, 0.7 + 2.4 * t) * (1 - t) ** 0.72 + 0.05;
    for (const side of [-1, 1]) {
      if (dead && rand() < 0.05) continue;
      const len = half * reach * (dead ? 0.68 + 0.34 * rand() : 0.9 + 0.1 * rand());
      const a = side * (1.38 - 0.46 * t + (rand() - 0.5) * (dead ? 0.34 : 0.1));
      const wide = (length / n) * (1 - 0.18 * t) * (dead ? 0.66 + 0.34 * rand() : 0.98) * full;
      // A dead leaflet is ginger, straw or greyed by the weather; a live one yellows from its tip.
      const light = lit * (dead ? 0.55 + 0.45 * rand() : 0.72 + 0.28 * rand());
      leaflet(g, rand, length * t, 0, a, len, wide, light, dead ? -0.02 + 0.2 * rand() ** 1.5 : (rand() - 0.5) * 0.05 + 0.06 * t, dead);
    }
  }
  // The rib they stand on, over them: straw-coloured, a line of shade under it.
  for (const [dy, w, l] of [[1, 5.5, 0.42], [0, 3.6, 0.95]] as const) {
    g.strokeStyle = tone(lit * l, 0.1);
    g.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      g.lineWidth = Math.max(0.8, w * (1 - k / 6.5) * (length / 500));
      g.beginPath();
      g.moveTo((length * 0.98 * k) / 6, dy);
      g.lineTo((length * 0.98 * (k + 1)) / 6, dy);
      g.stroke();
    }
  }
}

/** Half a blade, its midrib along x. */
function halfPicture(g: CanvasRenderingContext2D, rand: Rand, [x, y, w, h]: Rect, dead: boolean): void {
  g.save();
  g.translate(x + 3, y + h - 4);
  const blade = w - 8;
  for (let i = PAIRS - 1; i >= 0; i--) {
    const u = pairAt(i);
    const length = blade * pinnaLength(u) * (0.92 + 0.1 * rand());
    g.save();
    g.translate(blade * u, 0);
    g.rotate(-pinnaAngle(u) + (rand() - 0.5) * 0.12);
    // Fuller than close by: what is a leaflet's lobe there is under a pixel here.
    pinnaPicture(g, rand, length, length * 0.19, Math.max(6, Math.round(21 * (length / (blade * 0.55)) ** 0.6)), dead, dead ? 0.8 + 0.25 * rand() : 1, 1.25);
    g.restore();
  }
  // The blade's tip, and the midrib.
  g.save();
  g.translate(blade * 0.88, 0);
  pinnaPicture(g, rand, blade * 0.115, blade * 0.03, 6, dead);
  g.restore();
  g.strokeStyle = tone(0.9, 0.1);
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 1);
  g.lineTo(blade * 0.9, 1);
  g.stroke();
  g.restore();
}

/** Every picture of the atlas, with what is cut out of each kept the same share in the smaller copies. */
const ALL: Rect[] = [...PINNAE.live, ...PINNAE.dead, ...PINNAE.tip, ...PINNAE.deadTip, ...HALVES.live, ...HALVES.dead];

/**
 * The atlas as painted, and its smaller copies: averaged, the colour by how much of a texel is leaf, and each picture's
 * alpha lifted until as much of it passes the cut as at full size. Left to the graphics chip, a frond thins out to nothing
 * a few metres off.
 */
export function copiesOf(px: Uint8ClampedArray, size: number, rects: Rect[], cut: number, mean: number): { data: Uint8Array; width: number; height: number }[] {
  let sum = 0;
  let n = 0;
  for (let k = 0; k < px.length; k += 4) if (px[k + 3] > 128) (sum += px[k + 1]), n++;
  const lift = n ? (mean * 255) / (sum / n) : 1;
  const plain = Math.round(mean * 255);
  const first = new Uint8Array(px.length);
  for (let k = 0; k < px.length; k += 4) {
    // Round the outline the average light, so a leaflet's edge doesn't darken into what isn't there.
    const on = px[k + 3] > 24;
    for (let c = 0; c < 3; c++) first[k + c] = on ? Math.min(255, px[k + c] * lift) : plain;
    first[k + 3] = px[k + 3];
  }
  const edge = Math.round(cut * 255);
  const share = (data: Uint8Array, s: number, [x, y, w, h]: Rect, by: number): number => {
    const f = s / size;
    let on = 0;
    let all = 0;
    for (let j = Math.floor(y * f); j < Math.max(Math.floor(y * f) + 1, Math.floor((y + h) * f)); j++) {
      for (let i = Math.floor(x * f); i < Math.max(Math.floor(x * f) + 1, Math.floor((x + w) * f)); i++) {
        all++;
        if (data[(j * s + i) * 4 + 3] * by >= edge) on++;
      }
    }
    return on / all;
  };
  const target = rects.map((r) => share(first, size, r, 1));
  const out = [{ data: first, width: size, height: size }];
  let from = first;
  for (let s = size >> 1; s >= 1; s >>= 1) {
    const d = new Uint8Array(s * s * 4);
    const up = s * 2;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const o = (y * s + x) * 4;
        const at = [(2 * y * up + 2 * x) * 4, (2 * y * up + 2 * x + 1) * 4, ((2 * y + 1) * up + 2 * x) * 4, ((2 * y + 1) * up + 2 * x + 1) * 4];
        let w = 0;
        let a = 0;
        const rgb = [0, 0, 0];
        for (const p of at) {
          const k = from[p + 3] + 4;
          w += k;
          a += from[p + 3];
          for (let c = 0; c < 3; c++) rgb[c] += from[p + c] * k;
        }
        for (let c = 0; c < 3; c++) d[o + c] = Math.round(rgb[c] / w);
        d[o + 3] = Math.round(a / 4);
      }
    }
    from = d;
    // The next copy is averaged from this one as it is; what the chip gets has its alpha lifted.
    const lifted = d.slice();
    const f = s / size;
    rects.forEach((r, k) => {
      let lo = 1;
      let hi = 6;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (share(d, s, r, mid) < target[k]) lo = mid;
        else hi = mid;
      }
      if (s < 8) return;
      for (let j = Math.floor(r[1] * f); j < Math.floor((r[1] + r[3]) * f); j++) {
        for (let i = Math.floor(r[0] * f); i < Math.floor((r[0] + r[2]) * f); i++) {
          const o = (j * s + i) * 4 + 3;
          lifted[o] = Math.min(255, Math.round(d[o] * hi));
        }
      }
    });
    out.push({ data: lifted, width: s, height: s });
  }
  return out;
}

let atlas: THREE.DataTexture | null = null;

/** The fronds' pictures, painted on first use (some 0.1 s). */
export function frondAtlas(): THREE.DataTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d', { willReadFrequently: true })!; // in memory: read back from the chip it stops the page
  const rand = random(8121);
  const pinna = (r: Rect, n: number, dead: boolean) => {
    g.save();
    g.translate(r[0] + 2, r[1] + r[3] / 2);
    pinnaPicture(g, rand, r[2] - 8, r[3] / 2 - 3, n, dead);
    g.restore();
  };
  for (const r of PINNAE.live) pinna(r, 21, false);
  for (const r of PINNAE.dead) pinna(r, 20, true);
  for (const r of PINNAE.tip) pinna(r, 12, false);
  for (const r of PINNAE.deadTip) pinna(r, 11, true);
  for (const r of HALVES.live) halfPicture(g, rand, r, false);
  for (const r of HALVES.dead) halfPicture(g, rand, r, true);
  const mipmaps = copiesOf(g.getImageData(0, 0, SIZE, SIZE).data, SIZE, ALL, FROND_CUT, MEAN);
  canvas.width = canvas.height = 1;
  atlas = new THREE.DataTexture(mipmaps[0].data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  atlas.mipmaps = mipmaps;
  atlas.generateMipmaps = false;
  atlas.magFilter = THREE.LinearFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.anisotropy = 4;
  atlas.colorSpace = THREE.NoColorSpace; // what the corners' colours are multiplied by
  atlas.needsUpdate = true;
  return atlas;
}

/** In the material's shader after its picture is read: a stalk has no picture (its corners' u is under 0). */
export const FROND_STALK = `if (vMapUv.x < -0.5) diffuseColor = vec4(vColor.rgb, 1.0) * vec4(diffuse, opacity);`;

// ---------------------------------------------------------------------------------------------------- the plants

/** `green`: alive, on its stalk; `stand`: the same, dead but still up; `arch`: bent over; `flat`: collapsed on the floor. */
export type FrondLook = 'green' | 'stand' | 'arch' | 'flat';
type Rgb = [number, number, number];
const lin = (hex: string): Rgb => new THREE.Color(hex).toArray() as Rgb;
/** Colours of a leaf, its end, a turned one and the stalk (sRGB, as the models'): live and yellowing; dead, russet to straw; collapsed and wet. */
const LOOKS: Record<FrondLook, { leaf: string; tip: string; turn: string; stalk: string }> = {
  green: { leaf: '#5f6a38', tip: '#8a8450', turn: '#7c653e', stalk: '#62603e' },
  stand: { leaf: '#735844', tip: '#94806c', turn: '#5e4838', stalk: '#6b5843' },
  arch: { leaf: '#6a5140', tip: '#8a7462', turn: '#574234', stalk: '#4a3c30' },
  flat: { leaf: '#554236', tip: '#736255', turn: '#45362c', stalk: '#392e26' },
};
const UP = new THREE.Vector3(0, 1, 0);

/** Corners being gathered into a plant's shape. */
class Shape {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  readonly uv: number[] = [];
  readonly idx: number[] = [];

  v(p: THREE.Vector3, c: Rgb, light: number, u: number, v: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.col.push(c[0] * light, c[1] * light, c[2] * light);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }

  /** Rows of corners as a strip, `across` corners a row. */
  strip(first: number, rows: number, across: number, round = false): void {
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < (round ? across : across - 1); c++) {
        const [a, b] = [first + r * across + c, first + r * across + ((c + 1) % across)];
        this.idx.push(a, a + across, b, b, a + across, b + across);
      }
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/** Points along a stalk that climbs and bends in the upright plane through `heading`: [length, pitch at its start, at its end (degrees), steps]. */
function spine(start: THREE.Vector3, heading: THREE.Vector3, length: number, from: number, to: number, steps: number): THREE.Vector3[] {
  const out = [start.clone()];
  for (let i = 0; i < steps; i++) {
    const a = ((from + ((to - from) * (i + 0.5)) / steps) * Math.PI) / 180;
    out.push(out[i].clone().addScaledVector(heading, (Math.cos(a) * length) / steps).addScaledVector(UP, (Math.sin(a) * length) / steps));
  }
  return out;
}

/** The point and the way it runs at a share `u` of a line of even steps. */
function along(line: THREE.Vector3[], u: number): { p: THREE.Vector3; t: THREE.Vector3 } {
  const f = Math.min(0.9999, Math.max(0, u)) * (line.length - 1);
  const i = Math.floor(f);
  return { p: line[i].clone().lerp(line[i + 1], f - i), t: line[i + 1].clone().sub(line[i]).normalize() };
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** A colour a little lighter or darker, warmer or cooler. */
const vary = (c: Rgb, rand: Rand, by: number): Rgb => {
  const [k, w] = [1 + (rand() * 2 - 1) * by, (rand() * 2 - 1) * by * 0.5];
  return [c[0] * k * (1 + w), c[1] * k, c[2] * k * (1 - w)];
};

/** One frond on its stalk. */
function frond(s: Shape, rand: Rand, near: boolean, look: FrondLook, dead: boolean, base: THREE.Vector3, heading: THREE.Vector3, o: { stipe: number; blade: number; pitch: number[]; droop: number; roll: number }): void {
  const flat = look === 'flat';
  const own = LOOKS[look];
  const [leafC, tipC, stalkC] = [vary(lin(own.leaf), rand, 0.14), vary(lin(own.tip), rand, 0.12), lin(own.stalk)];
  /** A collapsed frond lies on the leaves, crumpled. */
  const down = (p: THREE.Vector3, y: number) => (flat ? p.clone().setY(y + 0.02 * Math.sin(p.x * 23 + p.z * 31)) : p);
  const stalk = spine(base, heading, o.stipe, o.pitch[0], o.pitch[1], near ? 4 : 2).map((p, i) => down(p, 0.012 + 0.012 * i));
  const mid = spine(stalk[stalk.length - 1], heading, o.blade, o.pitch[2], o.pitch[3], near ? 6 : 3).map((p) => down(p, 0.05));
  const side0 = new THREE.Vector3(heading.z, 0, -heading.x);

  // The stalk, dark at its foot and straw-coloured up to the blade; the midrib with it.
  const rib = near ? [...stalk, ...mid.slice(1)] : stalk;
  const sides = near ? 3 : 2;
  const first = s.pos.length / 3;
  rib.forEach((p, i) => {
    const t = i / (rib.length - 1);
    const r = (near ? 0.0062 : 0.0075) * (1 - 0.78 * t * (near ? 1 : 0.3));
    const way = (rib[i + 1] ?? p).clone().sub(rib[i - 1] ?? p).normalize();
    const over = side0.clone().cross(way).normalize();
    const c = mix(stalkC, tipC, 0.75 * Math.min(1, t * 1.6));
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const q = near ? p.clone().addScaledVector(side0, Math.cos(a) * r).addScaledVector(over, Math.sin(a) * r) : p.clone().addScaledVector(side0, k ? r : -r);
      s.v(q, c, 0.75 + 0.3 * t, -2, 0);
    }
  });
  s.strip(first, rib.length, sides, near);

  /** The way out from the midrib (tilted by the blade's roll) and the blade's upper side, at a spot on it. */
  const frame = (t: THREE.Vector3, wobble: number) => {
    const out = side0.clone().applyAxisAngle(t, o.roll + wobble);
    out.addScaledVector(t, -out.dot(t)).normalize();
    const over = t.clone().cross(out).normalize();
    return { out, over: over.y < 0 ? over.negate() : over };
  };
  const at = ([x, y, w, h]: Rect, u: number, v: number): [number, number] => [(x + w * u) / SIZE, (y + h * v) / SIZE];

  if (!near) {
    // Two half blades from the midrib out, narrowing with the pinnae, drooping at their ends.
    for (const sign of [-1, 1]) {
      const pick = (dead ? HALVES.dead : HALVES.live)[rand() < 0.5 ? 0 : 1];
      const i0 = s.pos.length / 3;
      const c = vary(leafC, rand, 0.08);
      for (let i = 0; i < mid.length; i++) {
        const u = i / (mid.length - 1);
        const { p, t } = along(mid, u);
        const { out, over } = frame(t, 0);
        const w = Math.min(1, 1.06 - 0.86 * u);
        const reach = 0.5 * o.blade * w;
        s.v(p, c, 0.82 / MEAN, ...at(pick, u, 1));
        s.v(down(p.clone().addScaledVector(out, sign * reach).addScaledVector(over, -o.droop * reach), 0.03), mix(c, tipC, 0.6), 1.05 / MEAN, ...at(pick, u, 1 - w));
      }
      s.strip(i0, mid.length, 2);
    }
    return;
  }

  /** A pinna: a strip three corners across, hanging along its length and curled under at its sides. */
  const pinna = (p: THREE.Vector3, fwd: THREE.Vector3, over: THREE.Vector3, length: number, hang: number, curl: number, c: Rgb, end: Rgb, pick: Rect) => {
    const rows = length > 0.16 ? 4 : length > 0.07 ? 3 : 2;
    const half = (length * pick[3]) / pick[2] / 2;
    const cross = over.clone().cross(fwd).normalize();
    const i0 = s.pos.length / 3;
    const twist = (rand() - 0.5) * (dead ? 0.7 : 0.2);
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const m = down(p.clone().addScaledVector(fwd, length * v).addScaledVector(over, -hang * length * v * v), 0.035);
      const tilt = cross.clone().applyAxisAngle(fwd, twist * v);
      const c1 = mix(c, end, v * 0.85);
      for (const k of [-1, 0, 1]) {
        const q = m.clone().addScaledVector(tilt, k * half * Math.cos(curl)).addScaledVector(over, -Math.abs(k) * half * Math.sin(curl) * (flat ? 0.25 : 1));
        if (flat) q.y = Math.max(0.012, q.y);
        s.v(q, c1, (k ? 1.06 : 0.84) / MEAN, ...at(pick, v, 0.5 + k / 2));
      }
    }
    s.strip(i0, rows, 3);
  };

  for (let i = 0; i < PAIRS; i++) {
    const u = pairAt(i);
    const { p, t } = along(mid, u);
    const { out, over } = frame(t, (rand() - 0.5) * 0.24);
    const a = pinnaAngle(u);
    // Late in the year a few pinnae on a live frond have turned already.
    const turned = !dead && rand() < 0.22;
    for (const sign of [-1, 1]) {
      const fwd = t.clone().multiplyScalar(Math.cos(a)).addScaledVector(out, sign * Math.sin(a)).normalize();
      const length = o.blade * pinnaLength(u) * (0.88 + 0.22 * rand());
      const brown = dead || turned;
      const picks = length < 0.13 ? (brown ? PINNAE.deadTip : PINNAE.tip) : brown ? PINNAE.dead : PINNAE.live;
      const hang = o.droop * (dead ? 0.5 + 1.1 * rand() : 0.7 + 0.6 * rand());
      pinna(p, fwd, over, length, hang, dead ? 0.35 + 0.6 * rand() : 0.12, vary(turned ? lin(own.turn) : leafC, rand, dead ? 0.16 : 0.08), vary(tipC, rand, 0.1), picks[Math.floor(rand() * picks.length)]);
    }
  }
  const { p, t } = along(mid, 0.87);
  pinna(p, t, frame(t, 0).over, o.blade * 0.15, o.droop * 0.4, 0.2, leafC, tipC, (dead ? PINNAE.deadTip : PINNAE.tip)[0]);
}

/** A plant of bracken: a few fronds out of one foot, near or far, the same ones in both. `dead`: its leaflets shrivelled. */
export function bracken(look: FrondLook, seed: number, near: boolean, dead = look !== 'green'): THREE.BufferGeometry {
  const s = new Shape();
  const plant = random(seed * 7919);
  const fronds = 4;
  for (let f = 0; f < fronds; f++) {
    const a = (2 * Math.PI * (f + plant() * 0.7)) / fronds;
    const r = 0.05 + 0.2 * plant();
    const turn = a + (plant() - 0.5) * 1.1;
    const heading = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
    const k = 0.78 + 0.4 * plant();
    const roll = (plant() - 0.5) * 0.7;
    const own = random(Math.floor(plant() * 1e9)); // near and far draw different numbers: a frond of its own each
    const base = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    if (look === 'green') frond(s, own, near, look, dead, base, heading, { stipe: 0.74 * k, blade: 0.64 * k, pitch: [86, 68, 16, -22], droop: 0.16, roll });
    // Dead and still up: the blade hanging from the stalk's top, some more than others.
    else if (look === 'stand') frond(s, own, near, look, dead, base, heading, { stipe: 0.72 * k, blade: 0.6 * k, pitch: [86, 60, 2 - 20 * plant(), -40 - 20 * plant()], droop: 0.35, roll: roll * 1.4 });
    // Dead, the stalk bent over, the blade hanging down towards the ground.
    else if (look === 'arch') frond(s, own, near, look, dead, base, heading, { stipe: 0.66 * k, blade: 0.64 * k, pitch: [80 - 16 * plant(), 30 + 20 * plant(), 4, -46 - 22 * plant()], droop: 0.4, roll: roll * 1.5 });
    // Collapsed: lying on the floor, its pinnae flattened and crumpled.
    else frond(s, own, near, look, dead, base, heading, { stipe: 0.4 * k, blade: 0.62 * k, pitch: [30, 6, 0, -4], droop: 0.3, roll });
  }
  return s.geometry();
}
