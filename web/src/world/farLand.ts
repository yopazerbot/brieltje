import * as THREE from 'three';
import { phone as PHONE } from '../device';
import { terrain, terrainTexture } from './terrain';
import { wind } from './wind';
import './airHaze'; // its haze function in the fog chunk (the far trees' own haze below uses it)

/**
 * The countryside beyond the data, as it looks from the air at the end of autumn round Lede: blocks of land between
 * tracks and lanes, each cut into long strips of a few dozen metres, pasture most of them, the others ploughed, in
 * stubble or green with winter cereal (with the tractor's tramlines), a hedgerow or a row of trees along some of their
 * edges, small woods turning brown, and the odd farmstead in its ring of trees.
 *
 * Painted once at the start on a canvas (nothing to download) as a tile of 2 km that repeats, turned a little against
 * the map so its repeats don't line up with the streets. The grass (world/houseMeshes.ts grassMaterial) shows it where
 * the data has nothing: outside the data's area (a soft mask of it, setArea below), and beyond the draw
 * distance, where the tiles' fields and houses are no longer drawn. Below that the ground is as before. Seen from the
 * street it lies in the haze; from the parachute or the helicopter the land runs on as farmland to the horizon instead
 * of one green carpet. The horizon's ring (world/horizon.ts) carries it on past the end of the ground.
 *
 * One mipmapped texture read per pixel of the grass where it shows, and one of the mask. Generic: no real fields,
 * farms or roads are copied; only the kind of land is Flanders'.
 */

/** Pixels across the tile. */
const S = 1024;
/** Metres a pixel. */
const M = 2;
/** Radians the tile is turned against the map. */
const TURN = 0.31;

type Pt = [number, number];
type Rgb = [number, number, number];

/** The kinds of land and how often each comes, with their colour (sRGB, the albedo the grass would have). */
const USES: { use: string; share: number; colour: Rgb }[] = [
  { use: 'pasture', share: 0.42, colour: [78, 88, 37] },
  { use: 'cereal', share: 0.15, colour: [86, 80, 50] },
  { use: 'ploughed', share: 0.13, colour: [86, 68, 47] },
  { use: 'stubble', share: 0.11, colour: [104, 90, 58] },
  { use: 'cover', share: 0.08, colour: [66, 84, 35] },
  { use: 'beet', share: 0.05, colour: [60, 76, 33] },
  { use: 'nursery', share: 0.06, colour: [72, 73, 43] },
];

/**
 * A row of trees in the far land, stood up as pictures (FarTrees; canvas pixels; `tall`: the crowns' tops, metres).
 * `inner`: the trees inside a wood, behind its edge. `real`: trees that stand there (world/farmland.ts): `x` and `y` are
 * metres in the world and every crown has its own height.
 */
interface TreeRow {
  crowns: { x: number; y: number; r: number; tall?: number }[];
  real?: boolean;
  tall: number;
  closed: boolean;
  inner?: boolean;
}

function paint(): { pixels: Uint8Array; rows: TreeRow[] } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  let seed = 90917;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const vary = (c: Rgb, v: number): Rgb => {
    const k = 1 + (rand() - 0.5) * v;
    return [c[0] * k * (1 + (rand() - 0.5) * v * 0.4), c[1] * k, c[2] * k * (1 + (rand() - 0.5) * v * 0.4)];
  };
  const css = (c: Rgb, a = 1) => `rgba(${c.map((v) => Math.round(Math.min(255, Math.max(0, v)))).join(',')},${a})`;
  /**
   * Draw at the tile's place and wherever the shape spills over an edge, once more on the other side; each copy with
   * the same random numbers, so the copies match where they meet.
   */
  const wrapped = (pts: Pt[], pad: number, draw: () => void) => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad];
    const start = seed;
    let after = seed;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        if (x1 + ox < 0 || x0 + ox > S || y1 + oy < 0 || y0 + oy > S) continue;
        seed = start;
        g.save();
        g.translate(ox, oy);
        draw();
        g.restore();
        after = seed;
      }
    }
    seed = after;
  };
  const rows: TreeRow[] = [];
  const path = (pts: Pt[]) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) g.lineTo(p[0], p[1]);
    g.closePath();
  };
  const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const pickUse = () => {
    let r = rand();
    for (const u of USES) if ((r -= u.share) < 0) return u;
    return USES[0];
  };

  g.fillStyle = css(USES[0].colour);
  g.fillRect(0, 0, S, S);

  // The blocks between the lanes: a grid of about 400 m with its corners moved about, wrapping round the tile.
  const N = 5;
  const cell = S / N;
  const jitter = Array.from({ length: N * N }, () => [(rand() - 0.5) * cell * 0.5, (rand() - 0.5) * cell * 0.5] as Pt);
  const corner = (i: number, j: number): Pt => {
    const [dx, dy] = jitter[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
    return [i * cell + dx, j * cell + dy];
  };
  /** Edges where a hedgerow or a row of trees stands, drawn after the fields. */
  const hedges: { a: Pt; b: Pt; trees: boolean }[] = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const quad: Pt[] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
      // Some blocks in two, the halves' strips at right angles.
      const halves: Pt[][] = [];
      if (rand() < 0.45) {
        const t = 0.35 + rand() * 0.3;
        const m0 = lerp(quad[0], quad[3], t);
        const m1 = lerp(quad[1], quad[2], t);
        halves.push([quad[0], quad[1], m1, m0], [m0, m1, quad[2], quad[3]]);
        if (rand() < 0.4) hedges.push({ a: m0, b: m1, trees: rand() < 0.4 });
      } else halves.push(quad);
      for (const h of halves) {
        // The strips across one pair of sides, long along the other.
        const [a, b, c, d] = rand() < 0.5 ? h : [h[1], h[2], h[3], h[0]];
        const across = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let t = 0;
        while (t < 1) {
          const width = (rand() < 0.15 ? 40 + rand() * 30 : 12 + rand() * 26) / across;
          const t1 = 1 - t < width * 1.5 ? 1 : t + width;
          const strip: Pt[] = [lerp(a, b, t), lerp(a, b, t1), lerp(d, c, t1), lerp(d, c, t)];
          const use = pickUse();
          const colour = vary(use.colour, 0.22);
          // Along the strip: its long direction and the tractor's lines in it.
          const long: Pt = [strip[3][0] - strip[0][0], strip[3][1] - strip[0][1]];
          const len = Math.hypot(long[0], long[1]);
          const u: Pt = [long[0] / len, long[1] / len];
          const n: Pt = [-u[1], u[0]];
          const mid = lerp(lerp(strip[0], strip[2], 0.5), lerp(strip[1], strip[3], 0.5), 0.5);
          wrapped(strip, 2, () => {
            path(strip);
            g.fillStyle = css(colour);
            g.fill();
            g.save();
            path(strip);
            g.clip();
            const line = (o: number, w: number, c: string) => {
              g.strokeStyle = c;
              g.lineWidth = w;
              g.beginPath();
              g.moveTo(mid[0] + n[0] * o - u[0] * len, mid[1] + n[1] * o - u[1] * len);
              g.lineTo(mid[0] + n[0] * o + u[0] * len, mid[1] + n[1] * o + u[1] * len);
              g.stroke();
            };
            const reach = across * (t1 - t) + 40;
            if (use.use === 'cereal' || use.use === 'beet') {
              // Tramlines, a pair of wheel tracks every 18 to 24 m, bare soil in them.
              const step = 9 + Math.floor(rand() * 3);
              for (let o = -reach + rand() * step; o < reach; o += step) {
                line(o - 0.45, 0.6, css([92, 76, 52], 0.75));
                line(o + 0.45, 0.6, css([92, 76, 52], 0.75));
              }
            } else if (use.use === 'stubble') {
              // The combine's swaths, lighter and darker by turns.
              for (let o = -reach; o < reach; o += 6) line(o, 3, css([128, 112, 74], 0.35));
            } else if (use.use === 'ploughed') {
              // The plough's lands and their dead furrows.
              for (let o = -reach + rand() * 14; o < reach; o += 12 + rand() * 4) line(o, 0.8, css([58, 44, 30], 0.5));
            } else if (use.use === 'nursery') {
              for (let o = -reach; o < reach; o += 2) line(o, 0.9, css([40, 52, 26], 0.55));
            } else if (use.use === 'pasture' && rand() < 0.5) {
              // Mown or grazed in bands.
              for (let o = -reach; o < reach; o += 5) line(o, 2, css([98, 104, 48], 0.08));
            }
            // A grassy margin round every field that isn't grass.
            if (use.use !== 'pasture') {
              path(strip);
              g.strokeStyle = css(vary(USES[0].colour, 0.1), 0.8);
              g.lineWidth = 1.2;
              g.stroke();
            }
            g.restore();
          });
          if (t1 < 1 && rand() < 0.1) hedges.push({ a: strip[1], b: strip[2], trees: rand() < 0.3 });
          t = t1;
        }
      }
    }
  }
  // The lanes and tracks along the blocks' edges, some with a hedgerow.
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      for (const [a, b] of [[corner(i, j), corner(i + 1, j)], [corner(i, j), corner(i, j + 1)]] as [Pt, Pt][]) {
        const r = rand();
        if (r < 0.14) {
          wrapped([a, b], 4, () => {
            g.strokeStyle = css([72, 72, 74]);
            g.lineWidth = 2.2;
            g.beginPath();
            g.moveTo(...a);
            g.lineTo(...b);
            g.stroke();
          });
        } else if (r < 0.4) {
          wrapped([a, b], 4, () => {
            g.strokeStyle = css([126, 118, 98], 0.9);
            g.lineWidth = 1.6;
            g.beginPath();
            g.moveTo(...a);
            g.lineTo(...b);
            g.stroke();
          });
        }
        if (rand() < 0.5) hedges.push({ a: [a[0] + 2, a[1] + 2], b: [b[0] + 2, b[1] + 2], trees: rand() < 0.35 });
      }
    }
  }
  // Hedgerows: lumps along the edge, dark green and brown; a row of trees: bigger crowns, spaced (and stood up as
  // a strip, farTrees below).
  for (const { a, b, trees } of hedges) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const crowns: { x: number; y: number; r: number; c: Rgb }[] = [];
    for (let d = 0, k = 1; d < len; d += trees ? 3.5 + k * 2 : 1.3) {
      k = rand();
      if (!trees && rand() < 0.12) continue; // a gap
      const [x, y] = lerp(a, b, d / len);
      crowns.push({ x, y, r: trees ? 1.8 + k * 1.4 : 1 + k * 0.8, c: vary(rand() < 0.3 ? [62, 50, 30] : [42, 50, 27], 0.3) });
    }
    if (trees) rows.push({ crowns, tall: 11 + rand() * 7, closed: false });
    wrapped([a, b], 6, () => {
      for (const c of crowns) {
        g.fillStyle = css(c.c);
        g.beginPath();
        g.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        g.fill();
      }
    });
  }
  // Small woods: crowns packed in a rough oval, green, rust and brown.
  for (let k = 0; k < 7; k++) {
    const cx = rand() * S;
    const cy = rand() * S;
    const rx = 20 + rand() * 45;
    const ry = rx * (0.5 + rand() * 0.6);
    const turn = rand() * Math.PI;
    const outline: Pt[] = [[cx - rx, cy - rx], [cx + rx, cy + rx]];
    const crowns = Array.from({ length: Math.round(rx * ry * 0.12) }, () => {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand());
      const x = Math.cos(a) * d * rx;
      const y = Math.sin(a) * d * ry;
      const pick = rand();
      const colour: Rgb = pick < 0.45 ? [38, 42, 24] : pick < 0.75 ? [60, 46, 28] : pick < 0.9 ? [78, 54, 30] : [30, 34, 22];
      return { x: cx + x * Math.cos(turn) - y * Math.sin(turn), y: cy + x * Math.sin(turn) + y * Math.cos(turn), r: 2 + rand() * 3, c: vary(colour, 0.25) };
    });
    // Its edge stood up as a strip: a crown every 6 m or so round the oval.
    const round = Math.PI * (rx + ry);
    const count = Math.max(8, Math.round(round / 3));
    const edge = Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2;
      const x = Math.cos(a) * rx * 0.92;
      const y = Math.sin(a) * ry * 0.92;
      return { x: cx + x * Math.cos(turn) - y * Math.sin(turn), y: cy + x * Math.sin(turn) + y * Math.cos(turn), r: 2.5 };
    });
    const tall = 15 + rand() * 6;
    rows.push({ crowns: edge, tall, closed: true });
    // Some of the trees inside it too, behind the edge: one crown in five, the edge's height.
    rows.push({ crowns: crowns.filter((_, i) => i % 5 === 0), tall: tall * 0.95, closed: false, inner: true });
    wrapped(outline, 6, () => {
      for (const c of crowns) {
        g.fillStyle = css(c.c);
        g.beginPath();
        g.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        g.fill();
      }
    });
  }
  // Farmsteads: a yard, a house and its sheds and barns, trees round them.
  for (let k = 0; k < 14; k++) {
    const cx = rand() * S;
    const cy = rand() * S;
    const turn = rand() * Math.PI;
    const roofs: Rgb[] = [[112, 58, 42], [84, 84, 86], [60, 60, 63], [128, 74, 50]];
    const parts = [{ x: 0, y: 0, w: 16 + rand() * 8, h: 12 + rand() * 6, c: [118, 114, 102] as Rgb }];
    for (let b = 0; b < 2 + Math.floor(rand() * 3); b++) {
      parts.push({ x: (rand() - 0.5) * 14, y: (rand() - 0.5) * 10, w: 4 + rand() * 9, h: 3 + rand() * 4, c: roofs[Math.floor(rand() * roofs.length)] });
    }
    const trees = Array.from({ length: 8 + Math.floor(rand() * 10) }, () => {
      const a = rand() * Math.PI * 2;
      const d = 11 + rand() * 6;
      return { a, x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8, r: 1.6 + rand() * 1.6 };
    }).sort((p, q) => p.a - q.a);
    rows.push({
      crowns: trees.map((t) => ({ x: cx + t.x * Math.cos(turn) - t.y * Math.sin(turn), y: cy + t.x * Math.sin(turn) + t.y * Math.cos(turn), r: t.r })),
      tall: 10 + rand() * 4,
      closed: true,
    });
    wrapped([[cx - 20, cy - 20], [cx + 20, cy + 20]], 0, () => {
      g.save();
      g.translate(cx, cy);
      g.rotate(turn);
      for (const p of parts) {
        g.fillStyle = css(vary(p.c, 0.15));
        g.fillRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h);
      }
      for (const t of trees) {
        g.fillStyle = css(vary([42, 48, 26], 0.3));
        g.beginPath();
        g.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    });
  }
  return { pixels: new Uint8Array(g.getImageData(0, 0, S, S).data.buffer), rows };
}

/** The far land's texture, the area's mask and where it lies: shared by the grass and the horizon's ring. */
export const farLandUniforms = {
  farLand: { value: null as THREE.Texture | null },
  farMask: { value: null as THREE.Texture | null },
  /** The mask's corner (x, z) and size (x, z), in metres */
  farMaskBox: { value: new THREE.Vector4(-1e6, -1e6, 2e6, 2e6) },
};

/** The far land's albedo at a point of the ground (world x, z). Needs the uniforms above. */
export const FAR_LAND_GLSL = /* glsl */ `
  uniform sampler2D farLand;
  uniform sampler2D farMask;
  uniform vec4 farMaskBox;
  vec3 farLandAt(vec2 xz) {
    vec2 uv = mat2(${Math.cos(TURN).toFixed(5)}, ${Math.sin(TURN).toFixed(5)}, ${(-Math.sin(TURN)).toFixed(5)}, ${Math.cos(TURN).toFixed(5)}) * xz / ${(S * M).toFixed(1)};
    return texture2D(farLand, uv).rgb;
  }
  /** 1 outside the data's area, 0 inside it (soft over a few dozen metres). */
  float farLandOutside(vec2 xz) {
    vec2 uv = (xz - farMaskBox.xy) / farMaskBox.zw;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
    return 1.0 - texture2D(farMask, uv).r;
  }
`;

let treeRows: TreeRow[] = [];

/** Paint the far land and an empty mask (everything counts as inside until the area comes: setArea). Once. */
function make(renderer: THREE.WebGLRenderer): void {
  if (farLandUniforms.farLand.value) return;
  const { pixels, rows } = paint();
  treeRows = rows;
  const land = new THREE.DataTexture(pixels, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  land.colorSpace = THREE.SRGBColorSpace;
  land.wrapS = land.wrapT = THREE.RepeatWrapping;
  land.magFilter = THREE.LinearFilter;
  land.minFilter = THREE.LinearMipmapLinearFilter;
  land.generateMipmaps = true;
  land.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  land.needsUpdate = true;
  farLandUniforms.farLand.value = land;
  const mask = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  farLandUniforms.farMask.value = mask;
}

/** Pixels across the area's mask (about 6 m each). */
const MASK = 512;

/**
 * The data's area (the village data's outline, which takes in the ring round the house): inside it the grass stays
 * as it is (meadows, lawns: the data says what is there), outside it the far land shows. Drawn into a small mask with
 * a soft edge of some 40 m, so the two meet without a line.
 */
export function setArea(area: [number, number][] | undefined): void {
  if (!area || area.length < 3 || !farLandUniforms.farMask.value) return;
  const pad = 200;
  const xs = area.map((p) => p[0]);
  const zs = area.map((p) => p[1]);
  const x0 = Math.min(...xs) - pad;
  const z0 = Math.min(...zs) - pad;
  const w = Math.max(...xs) + pad - x0;
  const h = Math.max(...zs) + pad - z0;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = MASK;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, MASK, MASK);
  g.fillStyle = '#fff';
  g.beginPath();
  area.forEach(([x, z], i) => {
    const px = ((x - x0) / w) * MASK;
    const py = ((z - z0) / h) * MASK;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  });
  g.closePath();
  g.fill();
  // Softened: a box blur three times over (nearly a Gaussian), along x and then z.
  const src = g.getImageData(0, 0, MASK, MASK).data;
  let a = new Float32Array(MASK * MASK);
  for (let i = 0; i < a.length; i++) a[i] = src[i * 4] / 255;
  let b = new Float32Array(MASK * MASK);
  const R = 3;
  for (let pass = 0; pass < 6; pass++) {
    // A running sum along each row (x) or column (z): the edges count their own value again.
    const [step, line] = pass % 2 === 0 ? [1, MASK] : [MASK, 1];
    for (let l = 0; l < MASK; l++) {
      const start = l * line;
      const at = (k: number) => a[start + Math.min(MASK - 1, Math.max(0, k)) * step];
      let sum = 0;
      for (let k = -R; k <= R; k++) sum += at(k);
      for (let k = 0; k < MASK; k++) {
        b[start + k * step] = sum / (2 * R + 1);
        sum += at(k + R + 1) - at(k - R);
      }
    }
    [a, b] = [b, a];
  }
  const data = new Uint8Array(MASK * MASK * 4);
  for (let i = 0; i < a.length; i++) {
    // A little inside the outline before the far land begins: the data's own edge fields and meadows keep their look.
    const v = Math.round(Math.min(1, a[i] * 1.6) * 255);
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const old = farLandUniforms.farMask.value;
  const mask = new THREE.DataTexture(data, MASK, MASK);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  farLandUniforms.farMask.value = mask;
  farLandUniforms.farMaskBox.value.set(x0, z0, w, h);
  old?.dispose();
}

/**
 * The grass shows the far land outside the data's area and beyond `reach` (the tiles' draw distance, read each time
 * the shader's uniforms go up). Chained after what the material already has (the ground's shading).
 */
export function patchFarLand(material: THREE.MeshStandardMaterial, renderer: THREE.WebGLRenderer, reach: () => number): void {
  make(renderer);
  const farReach = {
    get value() {
      return reach();
    },
  };
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, r) => {
    before.call(material, shader, r);
    Object.assign(shader.uniforms, farLandUniforms, { farReach });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFarXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float farReach;\nvarying vec2 vFarXZ;\n${FAR_LAND_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float farW = max(farLandOutside(vFarXZ), smoothstep(farReach, farReach + 150.0, length(vFarXZ - cameraPosition.xz)));
        if (farW > 0.002) diffuseColor.rgb = mix(diffuseColor.rgb, farLandAt(vFarXZ) * mix(0.9, 1.08, gs.b), farW);`,
      );
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|farLand`;
  material.needsUpdate = true;
}

/** A point of the tile (canvas pixels) in the world (metres), the tile's turn undone. */
function toWorld(x: number, y: number): [number, number] {
  const u = (x / S) * S * M;
  const v = (y / S) * S * M;
  return [Math.cos(TURN) * u + Math.sin(TURN) * v, -Math.sin(TURN) * u + Math.cos(TURN) * v];
}

/** The kinds of tree in the far tree lines (a broad-leaved one bare by the date: treeCards). */
const BROAD = 0;
const CONIFER = 2;
const POPLAR = 3;
const POLLARD = 4;

/**
 * The cells of the trees' picture sheet (tools/far_trees.py renders it: 5 x 5, row by row from the top) for each kind:
 * broad crowns turning (dull green, olive, ochre, ochre and rust, rust, brown, two thinning), spruces, poplars, then in
 * winter broad ones, poplars and pollard willows, and a pollard willow in leaf.
 */
const CELLS = { broad: [0, 1, 2, 3, 4, 5, 6, 7], conifer: [8, 9, 10], poplar: [11, 12], bare: [13, 14, 15, 16, 17, 18, 19], barePoplar: [20, 21], barePollard: [22, 23], pollard: 24 };
const GRID = 5;
/**
 * What is blended far off, the furthest first: the horizon's ring (world/horizon.ts), the far land's trees, the ones that stand
 * round the village. All in one order, three.js took them by how far ahead of you each one's own middle lay: as you turned round,
 * or crossed the edge of a tile of the far land (one runs through the main house), another came first, and in a wood's edge the
 * pale twigs of trees a kilometre on lay over the near ones, or the near ones were gone under the ring.
 */
export const FAR_ORDER = { ring: -5, land: -4, village: -3 };
/** How much of its cell a tree's height takes (tools/far_trees.py). */
const FILL = 0.92;
const SHEET = '/textures/far_trees_color.webp';
const SHEET_NORMAL = '/textures/far_trees_normal.webp';

/**
 * The far tree lines as pictures (impostors, as big games draw trees far off): one upright picture of a tree for every
 * crown in the rows, the woods' edges and the farmsteads' rings, and some inside the woods. Every tree has its kind
 * (a wood's edge has its spruces here and there, a farmstead the odd conifer, one hedgerow in eight is a row of
 * poplars), its height and is mirrored or not. A broad-leaved tree has three pictures, its green one, its autumn one
 * (a row keeps to a colour, as one farm's trees or one wood's edge turn alike) and its bare one, and a number of its
 * own (`pick` w, 0 to 1) that says when it turns and when it stands bare: the vertex shader picks the picture by the
 * date (FarTrees). A spruce's w is 2 (never bare); a poplar's is 4 plus its number (its leafy picture tinted by the date).
 *
 * Each tree is a square of four corners with the tree's foot at `centre` (its picture's bottom middle), `corner` (x
 * from -0.5 to 0.5, y from 0 up to 1) and `size` (its width and height, metres); `uv` is the place in its picture's
 * cell (the shader adds the cell's corner).
 */
function treeCards(rows: TreeRow[]): THREE.BufferGeometry {
  const centre: number[] = [];
  const corner: number[] = [];
  const size: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const pick: number[] = [];
  const index: number[] = [];
  // The layout's numbers as the rows have always stood (the pictures were picked once, at the end of November's
  // numbers), and a stream of their own for each tree's green and bare pictures and the day it turns.
  let seed = 5309;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let seed2 = 7919;
  const rand2 = () => ((seed2 = (seed2 * 16807) % 2147483647) / 2147483647);
  let seed3 = 4231; // and one for the rows of pollard willows
  const rand3 = () => ((seed3 = (seed3 * 16807) % 2147483647) / 2147483647);
  const pickGreen = (): number => CELLS.broad[rand2() < 0.55 ? 0 : 1];
  const pickAutumn = (r: number): number =>
    CELLS.broad[r < 0.18 ? 0 : r < 0.32 ? 1 : r < 0.52 ? 2 : r < 0.66 ? 3 : r < 0.75 ? 4 : r < 0.84 ? 5 : r < 0.92 ? 6 : 7];
  // At the end of November three in ten broad crowns stand bare (the same trees then as the shader's: `own` below 0.3).
  const NOVEMBER_BARE = 0.3;
  for (const row of rows) {
    // Each row's own run of colour, most of its broad crowns that picture or the next one.
    const rowAutumn = pickAutumn(rand());
    const rowGreen = pickGreen();
    const poplars = !row.closed && !row.inner && rand() < (row.real && row.tall > 18 ? 0.4 : 0.12);
    const wood = (row.closed && row.tall >= 15) || !!row.inner;
    const pollards = !poplars && !row.closed && !row.inner && rand3() < 0.2 && !(row.real && row.tall > 8);
    for (const c of row.crowns) {
      if (!row.closed && !row.inner && !row.real && rand() < 0.08) continue; // a gap in the row
      let kind: number;
      let own = 0; // when it turns and stands bare, 0 to 1 (the earliest bare first)
      let novemberBare = false;
      if (poplars) kind = POPLAR;
      else {
        const r = rand();
        const conifer = wood ? 0.14 : row.closed ? 0.08 : 0.02;
        kind = r < conifer ? CONIFER : BROAD;
        novemberBare = kind === BROAD && r < NOVEMBER_BARE;
        own = novemberBare ? ((r - conifer) / (NOVEMBER_BARE - conifer)) * NOVEMBER_BARE : r;
      }
      let tall = row.tall * (kind === POPLAR ? 1.55 : kind === CONIFER ? 1.1 : 1) * (rand() < 0.2 ? 0.5 + rand() * 0.3 : 0.75 + rand() * 0.45);
      const cells = kind === CONIFER ? CELLS.conifer : kind === POPLAR ? CELLS.poplar : novemberBare ? CELLS.bare : null;
      const first = cells ? cells[Math.floor(rand() * cells.length)] : rand() < 0.65 ? rowAutumn : pickAutumn(rand());
      const leafy = kind === CONIFER || kind === POPLAR;
      let green = leafy ? first : rand2() < 0.65 ? rowGreen : pickGreen();
      let autumn = leafy || !novemberBare ? first : rand2() < 0.65 ? rowAutumn : pickAutumn(rand2());
      let bare = kind === POPLAR ? CELLS.barePoplar[Math.floor(rand3() * CELLS.barePoplar.length)] : leafy ? first : CELLS.bare[Math.floor(rand2() * CELLS.bare.length)];
      if (kind === POPLAR) own = rand2();
      if (pollards) {
        kind = POLLARD;
        tall = 4.6 + rand3() * 1.6;
        green = autumn = CELLS.pollard;
        bare = CELLS.barePollard[Math.floor(rand3() * CELLS.barePollard.length)];
        own = rand3();
      }
      if (c.tall) tall = c.tall;
      const w0 = kind === CONIFER ? 2 : kind === POPLAR ? 4 + own : own;
      // The picture is a square as tall as the tree; a broad crown's width a little over its height (an oak in a field).
      const w = kind === BROAD && !novemberBare ? tall * (1.05 + rand() * 0.2) : tall;
      const [x, z] = row.real ? [c.x, c.y] : toWorld(c.x, c.y);
      const flip = rand() < 0.5;
      const k = 0.85 + rand() * 0.3;
      const base = centre.length / 3;
      for (const [sx, sy] of [[-0.5, -0.03], [0.5, -0.03], [0.5, 1], [-0.5, 1]] as const) {
        centre.push(x, row.real ? -1 : 0, z); // under 0: it stands whatever the mask says
        corner.push(sx, sy);
        size.push(w / FILL, tall / FILL);
        const u = flip ? 0.5 - sx : sx + 0.5;
        uv.push(u / GRID, Math.max(0, sy) / GRID);
        col.push(k, k, k);
        pick.push(green, autumn, bare, w0);
      }
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(centre, 3)); // the foot: bounds only, the shader builds the rest
  geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
  geometry.setAttribute('size', new THREE.Float32BufferAttribute(size, 2));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geometry.setAttribute('pick', new THREE.Float32BufferAttribute(pick, 4));
  geometry.setIndex(index);
  return geometry;
}

/**
 * The far land's rows of trees, its woods' edges (and some trees inside them) and its farmsteads' rings: a picture of
 * a tree rendered in Blender for each (tools/far_trees.py: its colour with its own shade, and its normals, so the sun
 * lights one side of every crown), turned to the eye about the upright, on the ground's relief. What a tree
 * covers whole is cut out (alpha tested); what it covers partly, its fine twigs and its outline, is laid over what is
 * behind it as far as it covers it (`veil`): a row of bare trees is a haze the sky shows through, not a row of brown
 * lumps. Two draw calls: one tile of them, copied (instanced) to where the tile repeats round the
 * eye. Only outside the data's area: inside it the vertex shader shrinks them to nothing, as the mask says, so they
 * never stand among the real hedges and trees. The pictures are fetched when the tree lines first show (show).
 */
export class FarTrees {
  readonly mesh: THREE.InstancedMesh;
  /** The trees that really stand on the land round the village (plant); null without them */
  private real: THREE.InstancedMesh | null = null;
  private materials: THREE.MeshStandardMaterial[];
  private wanted = false;
  private loaded: 'no' | 'loading' | 'yes' = 'no';

  constructor(renderer: THREE.WebGLRenderer, ground: number) {
    make(renderer);
    // The relief's heights (world/terrain.ts), each texel's centre on its grid point; past the grid its edge, as the skirt.
    const terrainMap = terrainTexture();
    const terrainBox = new THREE.Vector4(terrain.x0 - terrain.step / 2, terrain.z0 - terrain.step / 2, terrain.nx * terrain.step, terrain.nz * terrain.step);
    const geometry = treeCards(treeRows);
    const patch = (shader: THREE.WebGLProgramParametersWithUniforms, veil: boolean) => {
      Object.assign(shader.uniforms, farLandUniforms, { ftTerrain: { value: terrainMap }, ftBox: { value: terrainBox }, ftAutumn: wind.autumn, ftLeafBare: wind.bare, ftVeil: { value: veil ? 1 : 0 } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
uniform sampler2D ftTerrain;
uniform vec4 ftBox;
attribute vec2 corner;
attribute vec2 size;
attribute vec4 pick;
uniform float ftAutumn;
uniform float ftLeafBare;
varying float vFtPoplar;
varying float vFtTurn;
varying float vFtBare;
varying float vFtOak;
${FAR_LAND_GLSL}`)
        // The picture by the date (world/season.ts leafYear, through world/wind.ts): each broad-leaved tree turns from
        // its green picture to its autumn one by its own number as the crowns turn (late September to the end of
        // October), and stands bare (its bare picture) by the same number as the leaves fall: three in ten by the end
        // of November, all but the odd oak with its dead leaves in the winter. The leaves come back green. A spruce
        // keeps its picture; a poplar's is tinted (below). Read live, so the pictures follow a date set later.
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          {
            float ftOwn = fract(pick.w);
            bool ftConifer = pick.w > 1.5 && pick.w < 3.0;
            float ftBareTop = ftLeafBare <= 0.62 ? 0.3 * ftLeafBare / 0.62 : 0.3 + 0.67 * (ftLeafBare - 0.62) / 0.38;
            vFtTurn = step(fract(ftOwn * 91.7 + 0.37), ftAutumn - 0.001);
            vFtBare = !ftConifer && ftOwn < ftBareTop ? 1.0 : 0.0;
            vFtPoplar = pick.w > 3.0 ? 1.0 : 0.0;
            vFtOak = pick.w < 1.5 ? 1.0 - vFtBare : 0.0;
            float ftCellIndex = vFtBare > 0.5 ? pick.z : vFtTurn > 0.5 ? pick.y : pick.x;
            vec2 ftCell = vec2(mod(ftCellIndex, ${GRID.toFixed(1)}), ${(GRID - 1).toFixed(1)} - floor(ftCellIndex / ${GRID.toFixed(1)})) / ${GRID.toFixed(1)};
            #ifdef USE_MAP
            vMapUv += ftCell;
            #endif
            #ifdef USE_NORMALMAP
            vNormalMapUv += ftCell;
            #endif
          }`,
        )
        // The tree's foot in the world, and the way to the eye along the ground: the picture faces it, its normal too.
        .replace(
          '#include <beginnormal_vertex>',
          `vec3 ftFoot = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
          vec2 ftTo = cameraPosition.xz - ftFoot.xz;
          ftTo /= max(length(ftTo), 1e-3);
          // Shrunk to nothing inside the data's area; on the relief's ground outside it.
          float ftOn = position.y < -0.5 ? 1.0 : step(0.5, farLandOutside(ftFoot.xz));
          vec3 objectNormal = vec3(ftTo.x, 0.0, ftTo.y);
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(ftTo.y, 0.0, -ftTo.x);
          #endif`,
        )
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3(position.x, 0.0, position.z) + (vec3(ftTo.y, 0.0, -ftTo.x) * corner.x * size.x + vec3(0.0, corner.y * size.y, 0.0)) * ftOn;
          transformed.y += texture2D(ftTerrain, clamp((ftFoot.xz - ftBox.xy) / ftBox.zw, 0.0, 1.0)).r;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFtPoplar;\nvarying float vFtTurn;\nvarying float vFtBare;\nvarying float vFtOak;\nuniform float ftLeafBare;\nuniform float ftVeil;')
        // The poplars' pictures are of the end of November, yellow: green before they turn. A bare tree's crown is cut
        // out only where wood fills the picture; the rest is the veil's.
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          #ifdef USE_MAP
          float ftWhole = vFtBare > 0.5 ? 0.85 : 0.55;
          if (ftVeil > 0.5 ? diffuseColor.a >= ftWhole || diffuseColor.a < 0.02 : diffuseColor.a < ftWhole) discard;
          if (ftVeil < 0.5) diffuseColor.a = 1.0;
          // The odd oak that keeps its leaves into the winter: dead ones, a dull brown.
          if (vFtOak > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * vec3(1.35, 0.92, 0.6), smoothstep(0.62, 0.85, ftLeafBare));
          if (vFtBare < 0.5 && vFtPoplar > 0.5) {
            float ftLum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
            diffuseColor.rgb = mix(ftLum * vec3(0.72, 1.16, 0.48), diffuseColor.rgb, vFtTurn);
          }
          #endif`,
        )
        // A crown is a mass of leaves, most in the shade of others: the sun and the sky reach a part of it only (its
        // own shade is in the picture), so a wood's edge facing a low sun isn't paler than the fields before it; and
        // leaves scatter the sky's sheen.
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // Bare, the picture is all wood facing the eye: a real crown's twigs stand every way and in each other's shade.
          reflectedLight.directDiffuse *= mix(0.95, 0.42, vFtBare);
          reflectedLight.indirectDiffuse *= mix(1.0, 0.75, vFtBare);
          reflectedLight.directSpecular *= 0.1;
          reflectedLight.indirectSpecular *= 0.1;`,
        )
        // The haze over them a quarter less than over the ground at their distance (the ground haze is thick enough
        // to hide the tiles' end): a tree line a few hundred metres off keeps its colour instead of a pale ghost of
        // it. Further out the haze takes them over more, to nearly all of it at a kilometre and a half: line behind
        // line, each paler, as tree lines go in autumn haze.
        .replace(
          '#include <fog_fragment>',
          `#ifdef USE_FOG
            #ifdef FOG_EXP2
              float fogFactor = 1.0 - airHaze(vFogDepth, fogDensity);
            #else
              float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            #endif
            gl_FragColor.rgb = mix(gl_FragColor.rgb, ${PHONE ? 'fogColor' : 'airTone(fogColor, vFogWay)'}, fogFactor * mix(0.75, 0.95, smoothstep(500.0, 1500.0, vFogDepth)));
          #endif`,
        );
    };
    const lay = (veil: boolean) => {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: veil, depthWrite: !veil });
      m.onBeforeCompile = (shader) => patch(shader, veil);
      m.customProgramCacheKey = () => 'farTrees';
      return m;
    };
    this.materials = [lay(false), lay(true)];
    this.mesh = new THREE.InstancedMesh(geometry, this.materials[0], 9);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 9; i++) {
      const [x, z] = toWorld((Math.floor(i / 3) - 1) * S, ((i % 3) - 1) * S);
      this.mesh.setMatrixAt(i, m.makeTranslation(x, 0, z));
    }
    this.mesh.position.y = ground;
    this.mesh.frustumCulled = false; // its copies move with the eye
    this.mesh.visible = false; // until the pictures are in (show)
    this.mesh.userData.ignoreRay = true;
    this.mesh.raycast = () => {};
    this.mesh.onBeforeRender = (_r, _s, camera) => this.follow(camera.position);
    // The veil: the same copies, before what is blended nearer by.
    const veil = new THREE.InstancedMesh(geometry, this.materials[1], 9);
    veil.instanceMatrix = this.mesh.instanceMatrix;
    veil.frustumCulled = false;
    veil.renderOrder = FAR_ORDER.land;
    veil.userData.ignoreRay = true;
    veil.raycast = () => {};
    this.mesh.add(veil);
  }

  /**
   * The trees on the land round the village as they stand there (tools/farmland.py, from the laser scan: x, z and height
   * in metres, one after the other): the same pictures, in place. A few neighbours together turn and thin out alike.
   */
  plant(trees: number[]): void {
    const groups = new Map<string, TreeRow>();
    for (let i = 0; i < trees.length; i += 3) {
      const [x, y, tall] = [trees[i], trees[i + 1], trees[i + 2]];
      const key = `${Math.floor(x / 45)},${Math.floor(y / 45)}`;
      let row = groups.get(key);
      if (!row) groups.set(key, (row = { crowns: [], tall: 0, closed: false, real: true }));
      row.crowns.push({ x, y, r: 0, tall });
    }
    for (const row of groups.values()) {
      row.tall = row.crowns.reduce((s, c) => s + c.tall!, 0) / row.crowns.length;
      row.closed = row.crowns.length > 12;
    }
    this.real = new THREE.InstancedMesh(treeCards([...groups.values()]), this.materials[0], 1);
    this.real.setMatrixAt(0, new THREE.Matrix4());
    this.real.position.y = this.mesh.position.y;
    const veil = new THREE.InstancedMesh(this.real.geometry, this.materials[1], 1);
    veil.instanceMatrix = this.real.instanceMatrix;
    veil.renderOrder = FAR_ORDER.village;
    for (const m of [this.real, veil]) {
      m.frustumCulled = false; // all round the village
      m.userData.ignoreRay = true;
      m.raycast = () => {};
    }
    this.real.add(veil);
    this.real.visible = this.mesh.visible;
    this.mesh.parent?.add(this.real);
  }

  /** Whether the tree lines show (Medium and up, not on a phone: applyQuality); the pictures are fetched the first time. */
  show(on: boolean): void {
    this.wanted = on;
    this.mesh.visible = on && this.loaded === 'yes';
    if (this.real) this.real.visible = this.mesh.visible;
    if (!on || this.loaded !== 'no') return;
    this.loaded = 'loading';
    const loader = new THREE.TextureLoader();
    void Promise.all([loader.loadAsync(SHEET), loader.loadAsync(SHEET_NORMAL)]).then(([map, normal]) => {
      map.colorSpace = THREE.SRGBColorSpace;
      for (const t of [map, normal]) t.anisotropy = 4;
      for (const m of this.materials) {
        m.map = map;
        m.normalMap = normal;
        m.needsUpdate = true;
      }
      this.loaded = 'yes';
      this.mesh.visible = this.wanted;
      if (this.real) this.real.visible = this.wanted;
    }, () => {
      this.loaded = 'no'; // tried again the next time they are to show
    });
  }

  /**
   * The copies sit at the eye's tile and the eight round it (the camera's far plane, 2 km, reaches about one tile);
   * only the whole set moves, through its own place, set while it is drawn: right for every camera at once (the
   * split screen's two too), with no instance data to send again.
   */
  private follow(eye: THREE.Vector3): void {
    const tile = S * M;
    const cu = Math.floor((Math.cos(TURN) * eye.x - Math.sin(TURN) * eye.z) / tile);
    const cv = Math.floor((Math.sin(TURN) * eye.x + Math.cos(TURN) * eye.z) / tile);
    const [x, z] = toWorld(cu * S, cv * S);
    if (this.mesh.position.x !== x || this.mesh.position.z !== z) {
      this.mesh.position.x = x;
      this.mesh.position.z = z;
      this.mesh.updateMatrixWorld();
    }
  }
}
