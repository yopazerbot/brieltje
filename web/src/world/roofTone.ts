import * as THREE from 'three';
import { stable } from './houseKeys';

/**
 * Red tile roofs in the colours they have on the street: darker and browner than the aerial photo's orange, and not
 * all alike. A clay roof in the sun came out a bright, even orange (the photo's own colour, lit again by the game),
 * where real ones are a red-brown: new ones a deep red-brown, older ones weathered towards a dull brown, a few a dark
 * red. Each roof picks one of those by its key, a little lighter or darker; the hue, saturation and lightness of its
 * colour change, so a roof that was darker than its neighbour stays darker. Grey and black roofs are left alone.
 *
 * All of it on the CPU, once, on colours the roofs already carry (the open-data roofs' look, world/facadeLook.ts; the
 * model roofs' colours per corner or their material's colour): no texture, no shader, the same on every preset.
 */

const hsl = { h: 0, s: 0, l: 0 };

/** Whether an sRGB hue, saturation and lightness are a clay red, orange or red-brown. */
function clay(h: number, s: number, l: number): boolean {
  return (h < 0.1 || h > 0.97) && s > 0.2 && l > 0.03;
}

/** Whether a colour (linear, as THREE.Color holds it) is a clay red tile's. */
export function isClayRed(c: THREE.Color): boolean {
  c.getHSL(hsl, THREE.SRGBColorSpace);
  return clay(hsl.h, hsl.s, hsl.l);
}

/**
 * A clay roof's colour as it reads on the street (changes `c` and returns it; other colours unchanged). `key`: the
 * roof's own stable number, 0 to 1. About 45 % new red-brown, 35 % weathered brown, 20 % dark red.
 */
export function toneClayRoof(c: THREE.Color, key: number): THREE.Color {
  c.getHSL(hsl, THREE.SRGBColorSpace);
  if (!clay(hsl.h, hsl.s, hsl.l)) return c;
  const k = stable(key, 41);
  // Hues past red (0.97 and up) stay where they are; the rest move a little from orange towards red.
  const hue = (f: number, add = 0) => (hsl.h > 0.5 ? hsl.h : Math.max(0, hsl.h * f + add));
  let h: number, s: number, l: number;
  if (k < 0.45) [h, s, l] = [hue(0.78), hsl.s * 0.9, hsl.l * 0.82]; // new red-brown
  else if (k < 0.8) [h, s, l] = [hue(0.8, 0.008), hsl.s * 0.62, hsl.l * 0.85]; // weathered: duller, browner
  else [h, s, l] = [hue(0.6), hsl.s * 0.85, hsl.l * 0.68]; // dark red
  // Fired clay is never as strong a colour as the photo's lit orange: what lies over this is mostly taken back, as on
  // the brick walls (world/brickTone.ts).
  if (s > 0.22) s = 0.22 + (s - 0.22) * 0.3;
  l *= 0.94 + 0.12 * stable(key, 43);
  return c.setHSL(h, Math.min(1, s), Math.min(1, l), THREE.SRGBColorSpace);
}

/**
 * A model's roof tiles coloured per corner (the town's, the street models'): each clay red roof toned as above. A roof
 * is found as the corners that touch (the same place to a centimetre, so its faces cut for the baked light count as
 * one), and keyed by its lowest corner, so every player sees the same. Each corner also a few per cent lighter or darker
 * by where it lies (patches about a metre and a half across: tiles of other batches, weather). Returns how many
 * corners changed.
 */
export function toneRoofGeometry(g: THREE.BufferGeometry, place?: THREE.Matrix4): number {
  const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!col || !pos) return 0;
  const n = pos.count;
  // Corners in metres (a model's positions may be packed and scaled by its node: `place`).
  const P = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i);
    if (place) v.applyMatrix4(place);
    P.set([v.x, v.y, v.z], i * 3);
  }
  const X = (i: number) => P[i * 3];
  const Y = (i: number) => P[i * 3 + 1];
  const Z = (i: number) => P[i * 3 + 2];
  // Corners in the same place are one corner.
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const join = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  const at = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(X(i) * 100)},${Math.round(Y(i) * 100)},${Math.round(Z(i) * 100)}`;
    const j = at.get(k);
    if (j === undefined) at.set(k, i);
    else join(i, j);
  }
  // And the corners of each triangle.
  const index = g.getIndex();
  const tri = (t: number) => (index ? index.getX(t) : t);
  const count = index ? index.count : n;
  for (let t = 0; t + 2 < count; t += 3) {
    join(tri(t), tri(t + 1));
    join(tri(t), tri(t + 2));
  }
  // Each roof's key from one of its outer corners (the furthest one way: the same corner in a model's near and far
  // copies, so a roof keeps its colour when the copies change), to half a metre.
  const corner = new Map<number, number>();
  const far = (i: number) => X(i) + 1.3 * Z(i) + 0.7 * Y(i);
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const j = corner.get(r);
    if (j === undefined || far(i) < far(j)) corner.set(r, i);
  }
  const c = new THREE.Color();
  let changed = 0;
  for (let i = 0; i < n; i++) {
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i));
    if (!isClayRed(c)) continue;
    const r = corner.get(find(i))!;
    const half = (v: number) => Math.round(v * 2) / 2;
    const key = stable(half(X(r)), half(Y(r)), half(Z(r)));
    toneClayRoof(c, key);
    c.multiplyScalar(0.96 + 0.08 * stable(Math.floor(X(i) / 1.5), Math.floor(Y(i) / 1.5), Math.floor(Z(i) / 1.5), 7));
    col.setXYZ(i, c.r, c.g, c.b);
    changed++;
  }
  if (changed) col.needsUpdate = true;
  return changed;
}
