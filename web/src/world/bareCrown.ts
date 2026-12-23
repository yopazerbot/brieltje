import * as THREE from 'three';

/**
 * The bare crowns of Low and the phones. Their crowns are smooth shells without branches (world/surroundings.ts
 * buildTrees), and with the leaves gone a tree was a pole with loose specks round it. Now a bare shell is a window onto
 * a drawn tree: where the eye's line through a point of the shell meets three upright planes through the trunk, fixed to
 * the tree, it reads a small picture of limbs and twigs, and what no plane has is sky. The planes stand still as you
 * walk round, so the branches shift against each other as real ones do.
 *
 * No geometry: the shell's own triangles, three reads of one small picture where the leaves took three. The picture is
 * drawn once at the start (no download): three trees, one in each channel, 256 px. Its smaller copies are made by hand so
 * that as much of them passes the cut as of the first (or a tree a hundred metres off would thin out to nothing).
 */

const SIZE = 256;
/** GLSL: the picture's copy for this pixel, worked out outside any branch (it takes derivatives). */
export const BARE_LOD = `log2(max(length(dFdx(vBareAt)), length(dFdy(vBareAt))) * ${(SIZE / 2).toFixed(1)} + 1e-6)`;
/** Where the cut lies in the picture. */
export const BARE_CUT = 0.42;
/** The trunk's top in a crown's own units (its middle 0, its radius 1): world/surroundings.ts buildTrees. */
const TRUNK_TOP = -0.08;

let picture: THREE.DataTexture | null = null;

/** Draws one bare tree into `out` (0..1 each, row 0 at the crown's foot): limbs off the trunk, forking down to twigs, all inside the crown's round. */
export function drawBare(seed: number, size = SIZE): Float32Array {
  const out = new Float32Array(size * size);
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const half = size / 2;
  /** A straight piece from (x0, y0) to (x1, y1) in crown units, `w0` to `w1` px across, soft at its sides. */
  const piece = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number) => {
    const [ax, ay, bx, by] = [x0, y0, x1, y1].map((v) => (v + 1) * half);
    const dx = bx - ax;
    const dy = by - ay;
    const long = dx * dx + dy * dy || 1;
    const pad = w0 / 2 + 1.5;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - pad)); y <= Math.min(size - 1, Math.max(ay, by) + pad); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - pad)); x <= Math.min(size - 1, Math.max(ax, bx) + pad); x++) {
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / long));
        const d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
        const cover = Math.min(1, Math.max(0, (w0 + (w1 - w0) * t) / 2 + 0.5 - d));
        const k = y * size + x;
        if (cover > out[k]) out[k] = cover;
      }
    }
  };
  /** A shoot and what forks off it: `angle` from upright, bending up towards the light, ending at the crown's edge. */
  const shoot = (x: number, y: number, angle: number, length: number, width: number, depth: number): void => {
    const steps = depth > 1 ? 6 : 4;
    let side = rand() < 0.5 ? 1 : -1;
    for (let i = 0; i < steps; i++) {
      angle += (rand() - 0.5) * 0.34 - angle * 0.05;
      const step = length / steps;
      const nx = x + Math.sin(angle) * step;
      const ny = y + Math.cos(angle) * step;
      if (Math.hypot(nx, ny) > 0.96) return;
      const w = Math.max(1.05, width * (1 - (i / steps) * 0.75));
      piece(x, y, nx, ny, w, Math.max(1.05, width * (1 - ((i + 1) / steps) * 0.75)));
      [x, y] = [nx, ny];
      if (depth > 0) {
        // Not a twig at every joint: three trees stand behind each other, and sky has to show through all of them.
        const kids = depth > 2 ? 1 : rand() < (depth > 1 ? 0.62 : 0.5) ? 1 : 0;
        for (let k = 0; k < kids; k++) {
          shoot(x, y, angle + side * (0.45 + rand() * 0.5), length * (0.42 + rand() * 0.22), w * 0.62, depth - 1);
          side = -side;
        }
      }
    }
  };
  // The leader on from the trunk, and the limbs off it, the lowest ones longest and furthest out.
  shoot(0, TRUNK_TOP - 0.06, (rand() - 0.5) * 0.3, 0.95, 5, 3);
  const limbs = 5;
  for (let i = 0; i < limbs; i++) {
    const at = -0.72 + (i / (limbs - 1)) * 0.6;
    shoot(0, at, (i % 2 ? 1 : -1) * (0.95 - i * 0.07 + rand() * 0.2), 0.95 - 0.05 * i, 4.6, 3);
  }
  return out;
}

/** The next smaller copy of `from`: each point the mean of four. */
function smaller(from: Float32Array, size: number): Float32Array {
  const n = size / 2;
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = y * 2 * size + x * 2;
      out[y * n + x] = (from[k] + from[k + 1] + from[k + size] + from[k + size + 1]) / 4;
    }
  }
  return out;
}

/** How many times lighter `values` must be for `share` of them to pass the cut. */
function lift(values: Float32Array, share: number): number {
  const sorted = [...values].sort((a, b) => b - a);
  const at = sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(share * sorted.length) - 1))];
  return at > 0 ? Math.min(12, BARE_CUT / at) : 1;
}

/** The picture's copies, each RGBA with a tree of its own in every channel: [size, bytes]. */
export function bareCopies(size = SIZE): [number, Uint8Array][] {
  let trees = [1201, 7717, 40009].map((seed) => drawBare(seed, size));
  // Further off a crown fills in: twigs too fine for the picture add up behind each other.
  const shares = trees.map((t) => t.reduce((n, v) => n + (v >= BARE_CUT ? 1 : 0), 0) / t.length);
  const out: [number, Uint8Array][] = [];
  for (let n = size, level = 0; n >= 1; n /= 2, level++) {
    const bytes = new Uint8Array(n * n * 4);
    trees.forEach((t, c) => {
      const k = level ? lift(t, Math.min(0.3, shares[c] * (1 + 0.05 * level))) : 1;
      for (let i = 0; i < t.length; i++) bytes[i * 4 + c] = Math.round(Math.min(1, t[i] * k) * 255);
    });
    out.push([n, bytes]);
    if (n > 1) trees = trees.map((t) => smaller(t, n));
  }
  return out;
}

export function bareCrownTexture(): THREE.DataTexture {
  if (picture) return picture;
  const copies = bareCopies();
  picture = new THREE.DataTexture(copies[0][1], SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  picture.mipmaps = copies.map(([n, data]) => ({ data, width: n, height: n }));
  picture.generateMipmaps = false;
  picture.wrapS = picture.wrapT = THREE.ClampToEdgeWrapping;
  picture.magFilter = THREE.LinearFilter;
  picture.minFilter = THREE.LinearMipmapLinearFilter;
  picture.colorSpace = THREE.NoColorSpace;
  picture.needsUpdate = true;
  return picture;
}

/** GLSL before main in the vertex shader, and in it (after begin_vertex, in an instanced material): the eye in the crown's own units. */
export const BARE_VERTEX_PARS = 'varying vec3 vBareAt;\nvarying vec3 vBareEye;';
export const BARE_VERTEX = `vBareAt = position;
      vBareEye = vec3(0.0, 0.0, 9.0);
      #ifdef USE_INSTANCING
      {
        mat4 bcM = modelMatrix * instanceMatrix;
        vec3 bcD = cameraPosition - bcM[3].xyz;
        vBareEye = vec3(dot(bcD, bcM[0].xyz), dot(bcD, bcM[1].xyz), dot(bcD, bcM[2].xyz)) / vec3(dot(bcM[0].xyz, bcM[0].xyz), dot(bcM[1].xyz, bcM[1].xyz), dot(bcM[2].xyz, bcM[2].xyz));
      }
      #endif`;

/**
 * GLSL before main in the fragment shader: how much wood the eye's line through this point of the shell meets. Three
 * upright planes through the trunk, a third of a half turn apart, a tree of its own on each. The copy each read takes goes
 * by the shell's own size on screen (BARE_LOD): by the planes' derivatives, a plane seen nearly edge on would fall to the smallest.
 */
export const BARE_FRAGMENT_PARS = `varying vec3 vBareAt;
uniform sampler2D bareMap;
varying vec3 vBareEye;
float bareWood(float bcLod) {
  vec3 bcDir = vBareAt - vBareEye;
  float bcMost = 0.0;
  for (int i = 0; i < 3; i++) {
    float bcA = float(i) * 1.0472 + 0.35;
    vec2 bcN = vec2(cos(bcA), sin(bcA));
    float bcFace = dot(bcDir.xz, bcN);
    if (abs(bcFace) < 0.12 * length(bcDir)) continue; // nearly edge on
    vec3 bcHit = vBareEye - bcDir * (dot(vBareEye.xz, bcN) / bcFace);
    vec2 bcUv = vec2(dot(bcHit.xz, vec2(-bcN.y, bcN.x)), bcHit.y);
    if (dot(bcUv, bcUv) > 1.0) continue;
    vec4 bcTree = textureLod(bareMap, bcUv * 0.5 + 0.5, bcLod);
    bcMost = max(bcMost, i == 0 ? bcTree.r : i == 1 ? bcTree.g : bcTree.b);
  }
  return bcMost;
}`;
