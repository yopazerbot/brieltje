import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * What the Brook Spirit's fight does to the wood (world/spiritFx.ts drives it, world/spiritFight.ts decides when): the
 * ground that cracks where a blow will land, the roots that break out of it, the clod it tears loose and throws, the
 * wave from the brook, and the bark, earth, twigs and leaves that fly. No rules here.
 *
 * Every warning is a shape in the ground, so it reads without its colour: a lane of cracks (the club, a root, its
 * charge), a round patch that darkens (what falls there), water running along the ground (the wave).
 *
 * Draws: each mark one (at most six at once, only while something is coming), the bits one, the roots one, the clods one,
 * the wave one. All hidden when nothing happens. No render target, no light.
 */

type Ground = (x: number, z: number) => number;
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp = THREE.MathUtils.clamp;
const UP = new THREE.Vector3(0, 1, 0);
const smooth = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function quiet<T extends THREE.Object3D>(o: T): T {
  o.userData.ignoreRay = true;
  o.raycast = () => {};
  return o;
}

// ---- Marks in the ground

/**
 * Ground broken into plates, one tile of it: how far it is to the nearest crack (0 in it), and each plate's own number.
 * A distance reads sharp at any size, so 128 x 128 is enough for cracks right under your feet.
 */
function plates(): THREE.DataTexture {
  const n = 128, cells = 7;
  const data = new Uint8Array(n * n * 2);
  const at = (i: number, j: number, k: number) => 0.12 + 0.76 * hash(((i + cells) % cells) * 41.3 + ((j + cells) % cells) * 7.7 + k * 3.1);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const px = (x / n) * cells, py = (y / n) * cells, ci = Math.floor(px), cj = Math.floor(py);
    let best = 99, bx = 0, by = 0, own = 0;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const dx = i + at(i, j, 0) - px, dy = j + at(i, j, 1) - py, d = dx * dx + dy * dy;
      if (d < best) [best, bx, by, own] = [d, dx, dy, at(i, j, 2)];
    }
    let gap = 9;
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) {
      const dx = i + at(i, j, 0) - px, dy = j + at(i, j, 1) - py, ex = dx - bx, ey = dy - by, l = Math.hypot(ex, ey);
      if (l > 1e-4) gap = Math.min(gap, ((dx + bx) * ex + (dy + by) * ey) / (2 * l));
    }
    data[(y * n + x) * 2] = Math.round(clamp(gap * 2, 0, 1) * 255);
    data[(y * n + x) * 2 + 1] = Math.round(own * 255);
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** What lies on the ground takes the light the ground takes: the scene's own lights, its shadows and its fog. */
const MARK_HEAD = /* glsl */ `
uniform sampler2D uNoise;
uniform sampler2D uPlates;
uniform float uKind;
uniform float uP;
uniform float uAlpha;
uniform float uLen;
uniform float uHalf;
uniform float uSeed;
uniform float uTime;
uniform float uGlow;
uniform vec3 uTint;
varying vec2 vAt;
varying float vNear;
vec2 gTilt = vec2(0.0);
float n(vec2 p) { return texture2D(uNoise, p).r; }`;
const MARK_BODY = /* glsl */ `{
  bool disc = uKind == 1.0 || uKind == 3.0;
  // Metres on the ground, and how far across the mark (0 its middle, 1 its edge).
  vec2 m = disc ? vAt * uHalf : vec2(vAt.x * uLen, vAt.y * uHalf);
  float edge = disc ? length(vAt) : abs(vAt.y);
  vec2 q = m + uSeed * 7.3;
  float a = n(q * 0.11);
  float b = n(q * 0.29 + 0.37);
  float c = n(q * 0.83 + 0.71);
  float reach = clamp(0.34 / uHalf, 0.10, 0.4);
  // The plates it breaks into, about 60 cm, and the crumbs of them.
  vec2 bent = q + (vec2(b, c) - 0.5) * 0.3;
  vec2 plate = texture2D(uPlates, bent * 0.23).rg;
  vec2 crumb = texture2D(uPlates, bent * 0.71 + 0.37).rg;
  bool earthy = uKind < 1.5;
  float end = disc ? 0.0 : max(0.0, 1.0 - (1.0 - vAt.x) * uLen / uHalf);
  float ragged = max(edge, end) + (earthy ? (plate.g - 0.5) * 1.5 + (crumb.g - 0.5) * 0.5 : ((b - 0.5) + (c - 0.5) * 0.8) * (uKind == 3.0 ? 2.4 : 1.0)) * reach;
  float inside = smoothstep(1.02, 0.86, ragged);
  float come = disc ? 1.0 : smoothstep(uP * 1.6 + 0.02, uP * 1.6 - 0.1, vAt.x);
  inside *= smoothstep(1.0, 0.93, max(edge, end));
  if (inside * come * uAlpha < 0.004) discard;
  float rim = smoothstep(0.11, 0.02, abs(ragged - 0.86));
  vec3 earth = mix(vec3(0.030, 0.021, 0.014), vec3(0.105, 0.075, 0.05), c);
  vec3 col;
  vec3 own = vec3(0.0);
  float al;
  if (uKind == 2.0) {
    // Brook water running out over the ground in long streaks, a line of foam along either side: the way the wave takes.
    float s = n(vec2(m.x * 0.10 - uTime * 0.55, m.y * 0.33 + uSeed));
    float t = n(vec2(m.x * 0.31 - uTime * 1.1, m.y * 0.9));
    // The foam: small cells of it on large ones, in clumps, thickest at the very edge.
    vec2 run = vec2(m.x * 0.62 - uTime * 0.55, m.y * 0.85) + (vec2(b, c) - 0.5) * 0.5;
    float lace = smoothstep(0.34, 0.04, texture2D(uPlates, run).r) * 0.6 + smoothstep(0.40, 0.05, texture2D(uPlates, run * 2.3 + 0.4).r) * 0.55;
    float side = smoothstep(0.26, 0.03, abs(ragged - 0.86));
    float clump = smoothstep(0.30, 0.62, s * 0.5 + c * 0.5);
    float foam = max(smoothstep(0.60, 0.8, s * 0.6 + t * 0.4) * 0.5 * (0.4 + 0.6 * lace), side * (0.40 + 0.75 * lace) * (0.6 + 0.4 * clump));
    col = mix(vec3(0.026, 0.024, 0.016), vec3(0.60, 0.58, 0.51), clamp(foam, 0.0, 1.0));
    own = uTint * uGlow * 0.06 * side * lace; // (at night: the light that lives in the brook)
    al = (0.6 + 0.4 * foam) * smoothstep(0.0, 0.25, uP + 0.05);
  } else if (uKind == 3.0) {
    // Will-o'-the-wisp fire lying on the ground: tongues of it, brightest at the edge.
    float s = n(q * 0.23 + vec2(uTime * 0.09, -uTime * 0.05));
    float t = n(q * 0.6 - vec2(uTime * 0.13, uTime * 0.1));
    float f = smoothstep(0.46, 0.74, s * 0.55 + t * 0.45);
    float lick = rim * smoothstep(0.38, 0.62, t);
    col = earth * 0.35;
    own = uTint * uGlow * (0.04 + 1.1 * f * f * (0.35 + 0.65 * smoothstep(0.1, 0.9, edge)) + 0.85 * lick);
    al = 0.45 + 0.35 * f + 0.4 * lick;
  } else {
    // Broken earth: the plates part, tip and show their pale sides; what lives in it shows deep in the cracks and runs
    // outward.
    float wide = mix(0.05, 0.30, uP) * (0.35 + 1.3 * a) * smoothstep(1.05, 0.7, edge);
    float crack = smoothstep(wide, wide * 0.55, plate.r);
    float hair = smoothstep(0.16, 0.05, crumb.r) * (0.3 + 0.7 * uP);
    // (Its light comes from below: the middle of a wide crack is bright, its sides only catch some of it.)
    float deep = smoothstep(wide * 0.8, 0.0, plate.r);
    deep *= deep * smoothstep(0.02, 0.2, wide);
    float lip = smoothstep(wide + 0.16, wide, plate.r) * (1.0 - crack);
    float way = plate.g * 47.0;
    gTilt = vec2(cos(way), sin(way)) * 0.55 * uP * (1.0 - crack) + (vec2(b, c) - 0.5) * 0.5;
    float runs = disc ? 0.6 + 0.4 * sin(uTime * 7.0 - edge * 5.0) : 0.35 + 1.1 * smoothstep(0.55, 1.0, sin(vAt.x * uLen * 0.9 - uTime * 9.0) * 0.5 + 0.5);
    col = earth * (0.75 + 0.6 * plate.g + 0.8 * lip * c) * (1.0 - 0.45 * hair) * (1.0 - 0.9 * crack);
    own = uTint * mix(vec3(1.0), uTint, 0.5) * uGlow * deep * uP * (0.1 + 1.1 * c * c) * runs;
    al = (0.35 + 0.35 * c) * (0.4 + 0.6 * uP) + 0.7 * crack + 0.3 * lip * uP + 0.2 * hair;
    if (disc) {
      // What falls here throws its shadow, darker as it comes.
      float sh = smoothstep(1.0, 0.2, edge / mix(1.3, 0.75, uP)) * uP;
      col *= 1.0 - 0.8 * sh;
      al = max(al, 0.75 * sh);
    }
  }
  diffuseColor = vec4(col, clamp(al, 0.0, 0.95) * inside * come * uAlpha * vNear);
  totalEmissiveRadiance += own;
}`;

function markMaterial(u: Record<string, { value: unknown }>): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aAt;\nvarying vec2 vAt;\nvarying float vNear;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAt = aAt;\nvNear = smoothstep(0.3, 1.2, -mvPosition.z);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>${MARK_HEAD}`).replace('#include <color_fragment>', `#include <color_fragment>\n${MARK_BODY}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * vec3(gTilt.x, 0.0, gTilt.y));');
  };
  m.customProgramCacheKey = () => 'spirit-mark';
  return m;
}

export type MarkKind = 'lane' | 'disc' | 'water' | 'fire';
const KINDS: Record<MarkKind, number> = { lane: 0, disc: 1, water: 2, fire: 3 };

interface Mark {
  mesh: THREE.Mesh;
  u: Record<string, { value: unknown }>;
  key: string;
  used: boolean;
}

/** Patches lying on the ground, following it: lanes and discs. Asked for anew every frame; kept while the key is the same. */
export class Marks {
  readonly group = new THREE.Group();
  private readonly marks: Mark[] = [];
  /** Broken ground (plates), and the lace of foam behind the wave */
  readonly plates = plates();
  private readonly nu: number;
  private readonly nv: number;
  /** How bright what glows is */
  glow = 1;
  time = 0;
  /** The light's colour now (its anger turns it) */
  readonly tint: [number, number, number] = [0.45, 1, 0.62];

  constructor(noise: THREE.Texture, private readonly ground: Ground, low: boolean, most = 7) {
    this.nu = low ? 14 : 26;
    this.nv = low ? 4 : 8;
    for (let k = 0; k < most; k++) {
      const n = (this.nu + 1) * (this.nv + 1);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aAt', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
      const index: number[] = [];
      for (let i = 0; i < this.nu; i++) {
        for (let j = 0; j < this.nv; j++) {
          const a = i * (this.nv + 1) + j;
          index.push(a, a + 1, a + this.nv + 1, a + 1, a + this.nv + 2, a + this.nv + 1);
        }
      }
      geo.setIndex(index);
      const u: Mark['u'] = {
        uNoise: { value: noise }, uPlates: { value: this.plates }, uKind: { value: 0 }, uP: { value: 0 }, uAlpha: { value: 1 }, uLen: { value: 1 }, uHalf: { value: 1 },
        uSeed: { value: 0 }, uTime: { value: 0 }, uGlow: { value: 1 }, uTint: { value: new THREE.Vector3(0.45, 1, 0.62) },
      };
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, q) => (q % 3 === 1 ? 1 : 0)), 3));
      const mesh = quiet(new THREE.Mesh(geo, markMaterial(u)));
      mesh.receiveShadow = !low;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.marks.push({ mesh, u, key: '', used: false });
    }
  }

  begin(time: number, glow: number): void {
    this.time = time;
    this.glow = glow;
    for (const m of this.marks) m.used = false;
  }

  private take(key: string): { m: Mark; fresh: boolean } | null {
    const old = this.marks.find((m) => m.key === key);
    const m = old ?? this.marks.find((q) => !q.mesh.visible && !q.used);
    if (!m || m.used) return null;
    m.used = true;
    return { m, fresh: !old };
  }

  private set(m: Mark, kind: MarkKind, p: number, alpha: number, len: number, half: number, seed: number, tint?: [number, number, number]): void {
    const u = m.u;
    u.uKind.value = KINDS[kind];
    u.uP.value = clamp(p, 0, 1);
    u.uAlpha.value = clamp(alpha, 0, 1);
    u.uLen.value = len;
    u.uHalf.value = half;
    u.uSeed.value = seed;
    u.uTime.value = this.time;
    u.uGlow.value = this.glow;
    (u.uTint.value as THREE.Vector3).set(...(tint ?? this.tint));
  }

  /** From (x, z) along (ux, uz) for `len` m, `half(u)` m to either side at u m. */
  lane(kind: 'lane' | 'water', x: number, z: number, ux: number, uz: number, len: number, half: (u: number) => number, p: number, alpha = 1): void {
    if (alpha <= 0.01 || len < 0.3) return;
    const key = `${kind}${x.toFixed(1)},${z.toFixed(1)},${ux.toFixed(2)},${uz.toFixed(2)},${len.toFixed(1)}`;
    const t = this.take(key);
    if (!t) return;
    const widest = Math.max(half(0), half(len));
    if (t.fresh) this.lay(t.m, key, (i, j) => {
      const u = (i / this.nu) * len;
      const v = (j / this.nv) * 2 - 1;
      const w = half(u) * v;
      return [x + ux * u + uz * w, z + uz * u - ux * w, i / this.nu, v];
    });
    this.set(t.m, kind, p, alpha, len, widest, hash(x * 3.1 + z), undefined);
  }

  /** Round (x, z), `r` m. */
  disc(kind: 'disc' | 'fire', x: number, z: number, r: number, p: number, alpha = 1, tint?: [number, number, number]): void {
    if (alpha <= 0.01) return;
    const key = `${kind}${x.toFixed(1)},${z.toFixed(1)},${r.toFixed(1)}`;
    const t = this.take(key);
    if (!t) return;
    if (t.fresh) this.lay(t.m, key, (i, j) => {
      const u = (i / this.nu) * 2 - 1;
      const v = (j / this.nv) * 2 - 1;
      return [x + u * r, z + v * r, u, v];
    });
    this.set(t.m, kind, p, alpha, r, r, hash(x * 3.1 + z), tint);
  }

  private lay(m: Mark, key: string, at: (i: number, j: number) => [number, number, number, number]): void {
    m.key = key;
    const p = m.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const a = m.mesh.geometry.getAttribute('aAt') as THREE.BufferAttribute;
    let k = 0;
    for (let i = 0; i <= this.nu; i++) {
      for (let j = 0; j <= this.nv; j++) {
        const [x, z, u, v] = at(i, j);
        p.setXYZ(k, x, this.ground(x, z) + 0.05, z);
        a.setXY(k++, u, v);
      }
    }
    p.needsUpdate = true;
    a.needsUpdate = true;
  }

  end(): void {
    for (const m of this.marks) {
      m.mesh.visible = m.used;
      if (!m.used) m.key = '';
    }
  }

  dispose(): void {
    this.plates.dispose();
    for (const m of this.marks) {
      m.mesh.geometry.dispose();
      (m.mesh.material as THREE.Material).dispose();
    }
  }
}

// ---- Bits that fly

export type BitKind = 'drop' | 'bark' | 'pale' | 'earth' | 'leaf' | 'twig';
const BITS: Record<BitKind, { size: [number, number, number]; color: [number, number, number][]; drag: number; life: number; bounce: number }> = {
  bark: { size: [0.16, 0.035, 0.08], color: [[0.055, 0.043, 0.032], [0.095, 0.075, 0.056], [0.036, 0.03, 0.024]], drag: 0.5, life: 3.2, bounce: 0.3 },
  pale: { size: [0.19, 0.025, 0.04], color: [[0.32, 0.23, 0.125], [0.23, 0.16, 0.085]], drag: 0.6, life: 3.0, bounce: 0.3 },
  earth: { size: [0.075, 0.055, 0.068], color: [[0.032, 0.021, 0.0135], [0.045, 0.030, 0.019], [0.022, 0.0155, 0.011]], drag: 0.2, life: 2.6, bounce: 0.15 },
  leaf: { size: [0.10, 0.006, 0.05], color: [[0.20, 0.125, 0.026], [0.125, 0.062, 0.02], [0.062, 0.062, 0.018]], drag: 3.2, life: 6, bounce: 0 },
  drop: { size: [0.013, 0.05, 0.013], color: [[0.20, 0.215, 0.205], [0.32, 0.33, 0.31]], drag: 0.25, life: 1.1, bounce: 0 },
  twig: { size: [0.34, 0.018, 0.018], color: [[0.10, 0.08, 0.06], [0.17, 0.12, 0.05]], drag: 0.7, life: 4.5, bounce: 0.25 },
};

/** Bark, splinters, earth, leaves and twigs: thrown, falling, lying a moment, gone. One instanced draw. */
export class Bits {
  readonly mesh: THREE.InstancedMesh;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly spin: Float32Array;
  private readonly left: Float32Array;
  private readonly kind: BitKind[];
  private readonly size: Float32Array;
  private readonly floor: Float32Array;
  private next = 0;
  private live = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private a = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(readonly most: number, private readonly ground: Ground) {
    const g = new THREE.IcosahedronGeometry(0.58, 0);
    // A crumb, not a ball: its corners pushed about.
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const k = Math.round(pos.getX(i) * 30) * 3 + Math.round(pos.getY(i) * 30) * 5 + Math.round(pos.getZ(i) * 30) * 7;
      const w = 0.6 + 0.75 * hash(k);
      pos.setXYZ(i, pos.getX(i) * w, pos.getY(i) * w, pos.getZ(i) * w);
    }
    g.computeVertexNormals();
    g.deleteAttribute('uv');
    this.mesh = quiet(new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ flatShading: true }), most));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.p = new Float32Array(most * 3);
    this.v = new Float32Array(most * 3);
    this.spin = new Float32Array(most * 6);
    this.left = new Float32Array(most);
    this.size = new Float32Array(most);
    this.floor = new Float32Array(most);
    this.kind = Array.from({ length: most }, () => 'bark' as const);
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < most; i++) this.mesh.setMatrixAt(i, this.m);
  }

  /** `n` bits of `kind` from round (x, y, z) (`r` m), at `speed` m/s along (dx, dy, dz), spread `wide` (0 straight, 1 all round). */
  fling(kind: BitKind, n: number, x: number, y: number, z: number, r: number, speed: number, dx: number, dy: number, dz: number, wide: number, size = 1): void {
    const K = BITS[kind];
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.most;
      const R = Math.random;
      const j = i * 3;
      const a = R() * Math.PI * 2;
      const up = R() * 2 - 1;
      const h = Math.sqrt(1 - up * up);
      this.p[j] = x + Math.cos(a) * h * r * R();
      this.p[j + 1] = y + up * r * R();
      this.p[j + 2] = z + Math.sin(a) * h * r * R();
      const sp = speed * (0.35 + 0.8 * R());
      this.v[j] = (dx * (1 - wide) + Math.cos(a) * h * wide) * sp;
      this.v[j + 1] = (dy * (1 - wide) + Math.abs(up) * wide) * sp;
      this.v[j + 2] = (dz * (1 - wide) + Math.sin(a) * h * wide) * sp;
      for (let q = 0; q < 3; q++) {
        this.spin[i * 6 + q] = R() * 6.28;
        this.spin[i * 6 + 3 + q] = (R() - 0.5) * (kind === 'leaf' ? 7 : 22);
      }
      this.left[i] = K.life * (0.7 + 0.5 * R());
      this.size[i] = size * (0.55 + 0.9 * R());
      this.kind[i] = kind;
      this.floor[i] = this.ground(this.p[j], this.p[j + 2]);
      const c = K.color[Math.floor(R() * K.color.length)];
      const w = 0.8 + 0.4 * R();
      this.mesh.setColorAt(i, this.c.setRGB(c[0] * w, c[1] * w, c[2] * w));
    }
    this.mesh.instanceColor!.needsUpdate = true;
    this.live = Math.max(this.live, 1);
  }

  /** `eye`: the camera; what flies right past it shrinks away. */
  update(dt: number, eye: THREE.Vector3): void {
    if (!this.live) return;
    let live = 0;
    const step = Math.min(dt, 0.05);
    for (let i = 0; i < this.most; i++) {
      if (this.left[i] <= 0) continue;
      this.left[i] -= step;
      const K = BITS[this.kind[i]];
      const j = i * 3;
      const fall = Math.exp(-K.drag * step);
      this.v[j] *= fall;
      this.v[j + 1] = this.v[j + 1] * fall - 9.8 * step;
      this.v[j + 2] *= fall;
      for (let q = 0; q < 3; q++) this.p[j + q] += this.v[j + q] * step;
      const lies = this.p[j + 1] <= this.floor[i] + 0.03;
      const drop = this.kind[i] === 'drop';
      if (lies && drop) this.left[i] = 0;
      else if (lies) {
        this.floor[i] = this.ground(this.p[j], this.p[j + 2]);
        this.p[j + 1] = this.floor[i] + 0.03;
        const hard = -this.v[j + 1] > 1.5;
        this.v[j + 1] = hard ? -this.v[j + 1] * K.bounce : 0;
        this.v[j] *= hard ? 0.6 : 0.1;
        this.v[j + 2] *= hard ? 0.6 : 0.1;
        for (let q = 3; q < 6; q++) this.spin[i * 6 + q] *= hard ? 0.5 : 0;
      }
      for (let q = 0; q < 3; q++) this.spin[i * 6 + q] += this.spin[i * 6 + 3 + q] * step;
      const close = Math.hypot(this.p[j] - eye.x, this.p[j + 1] - eye.y, this.p[j + 2] - eye.z);
      const s = this.size[i] * smooth(this.left[i], 0, 0.5) * smooth(close, 0.5, 1.8);
      if (this.left[i] <= 0) this.m.makeScale(0, 0, 0);
      else if (drop) {
        // Water in the air: a streak along its way, longer as it is faster.
        const fast = Math.hypot(this.v[j], this.v[j + 1], this.v[j + 2]);
        this.q.setFromUnitVectors(UP, this.a.set(this.v[j], this.v[j + 1], this.v[j + 2]).divideScalar(fast || 1));
        this.m.compose(this.a.fromArray(this.p, j), this.q, this.s.set(K.size[0] * s, (K.size[1] + 0.022 * fast) * s, K.size[2] * s));
        live++;
      } else {
        this.m.compose(
          this.a.fromArray(this.p, j),
          this.q.setFromEuler(this.e.set(this.spin[i * 6], this.spin[i * 6 + 1], this.spin[i * 6 + 2])),
          this.s.set(K.size[0] * s, K.size[1] * s, K.size[2] * s),
        );
        live++;
      }
      this.mesh.setMatrixAt(i, this.m);
    }
    this.live = live;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = live > 0;
  }

  clear(): void {
    this.left.fill(0);
    this.live = 0;
    this.mesh.visible = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < this.most; i++) this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

// ---- Roots and clods

/** A tube along `path` ([x, y, z, radius]), `sides` round, ridged like bark; uv: once round, m along. */
function limbGeometry(path: [number, number, number, number][], sides: number, seed: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  let along = 0;
  path.forEach((p, i) => {
    const q = path[Math.min(i + 1, path.length - 1)];
    const o = path[Math.max(i - 1, 0)];
    a.set(q[0] - o[0], q[1] - o[1], q[2] - o[2]).normalize();
    u.set(0, 0, 1).cross(a).normalize();
    v.crossVectors(a, u);
    if (i > 0) along += b.distanceTo(a.set(p[0], p[1], p[2]));
    b.set(p[0], p[1], p[2]);
    for (let j = 0; j <= sides; j++) {
      const w = (j / sides) * Math.PI * 2;
      const r = p[3] * (1 + 0.17 * Math.sin(w * 3 + seed + along * 3) + 0.10 * Math.sin(w * 5 - seed * 2 + along * 7));
      const [c, s] = [Math.cos(w) * r, Math.sin(w) * r];
      pos.push(p[0] + u.x * c + v.x * s, p[1] + u.y * c + v.y * s, p[2] + u.z * c + v.z * s);
      uv.push(j / sides, along);
      if (i < path.length - 1 && j < sides) {
        const k = i * (sides + 1) + j;
        index.push(k, k + 1, k + sides + 1, k + 1, k + sides + 2, k + sides + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A root breaking out, 1 m high, its foot at 0: kinked at its knots, forked, its ends torn off. */
function rootGeometry(low: boolean): THREE.BufferGeometry {
  const arm = (x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, r: number, n: number, seed: number): [number, number, number, number][] => {
    const out: [number, number, number, number][] = [];
    const d = new THREE.Vector3(dx, dy, dz).normalize();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const knot = i % 3 === 1 ? 1.28 : 1;
      out.push([x, y, z, r * (1 - 0.72 * t) * knot * (i === n ? 0.35 : 1)]);
      if (i % 3 === 1) d.x += (hash(seed + i) - 0.35) * 0.9, d.z += (hash(seed + i * 3) - 0.5) * 1.0, d.y += (hash(seed + i * 5) - 0.6) * 0.5;
      d.normalize();
      x += (d.x * len) / n;
      y += (d.y * len) / n;
      z += (d.z * len) / n;
    }
    return out;
  };
  const n = low ? 4 : 11;
  const trunk = arm(0, -0.2, 0, 0.12, 1, 0.05, 1.32, 0.155, n, 3);
  const parts = [limbGeometry(trunk, low ? 5 : 9, 1)];
  const fork = (at: number, dx: number, dy: number, dz: number, len: number, seed: number): void => {
    const p = trunk[Math.round(at * n)];
    parts.push(limbGeometry(arm(p[0], p[1], p[2], dx, dy, dz, len, p[3] * 0.62, low ? 2 : 6, seed), low ? 3 : 6, seed));
  };
  fork(0.45, 0.9, 0.5, -0.5, 0.55, 11);
  if (!low) fork(0.62, -0.7, 0.8, 0.6, 0.4, 23), fork(0.25, -0.5, 0.35, -0.8, 0.45, 37);
  const g = mergeGeometries(parts)!;
  for (const q of parts) q.dispose();
  return g;
}

/** The light catching a height the shader made (`h`, `k` m high), fading out before it gets finer than the pixels. */
const BUMP = (h: string, k: string): string => `#include <normal_fragment_maps>
        {
          vec3 sx = -dFdx(vViewPosition);
          vec3 sy = -dFdy(vViewPosition);
          vec3 r1 = cross(sy, normal);
          vec3 r2 = cross(normal, sx);
          float det = dot(sx, r1);
          float hold = 1.0 - smoothstep(0.004, 0.03, length(sx) + length(sy));
          vec3 grad = sign(det) * (dFdx(${h}) * r1 + dFdy(${h}) * r2) * ${k} * hold;
          normal = normalize(abs(det) * normal - grad);
        }`;

/** Bark for what it tears up and what it sends: long furrows from the noise, wet earth still on the foot. */
function rootMaterial(noise: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoot = vec3(uv, position.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoot;\nuniform sampler2D uNoise;\nfloat spiritBark = 0.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float g1 = texture2D(uNoise, vec2(vRoot.x * 1.0 + 0.12 * sin(vRoot.y * 5.0), vRoot.y * 0.16)).r;
          float g2 = texture2D(uNoise, vec2(vRoot.x * 3.0, vRoot.y * 0.42 + 0.3)).r;
          float g3 = texture2D(uNoise, vec2(vRoot.x * 5.0, vRoot.y * 2.3)).r;
          spiritBark = g1 * 0.4 + g2 * 0.42 + g3 * 0.18;
          float ridge = smoothstep(0.38, 0.64, spiritBark);
          diffuseColor.rgb = mix(vec3(0.014, 0.010, 0.007), vec3(0.105, 0.078, 0.052), ridge);
          // Torn where the bark came off, and earth on what was in the ground a moment ago.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.19, 0.105), smoothstep(0.60, 0.72, g1) * 0.7);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.030, 0.021, 0.014), smoothstep(0.45, 0.05, vRoot.z + (g3 - 0.5) * 0.5) * 0.8);
        }`)
      .replace('#include <normal_fragment_maps>', BUMP('spiritBark', '0.10'));
  };
  m.customProgramCacheKey = () => 'spirit-root';
  return m;
}

/** Wet earth, crumbly close by (it comes straight at you). */
function earthMaterial(noise: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vClod;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClod = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vClod;
        uniform sampler2D uNoise;
        float spiritCrumb(vec3 p) {
          return (texture2D(uNoise, p.xy).r + texture2D(uNoise, p.yz + 0.37).r + texture2D(uNoise, p.zx + 0.71).r) / 3.0;
        }
        float spiritClod = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float g1 = spiritCrumb(vClod * 0.55);
          float g2 = spiritCrumb(vClod * 1.9);
          spiritClod = g1 * 0.55 + g2 * 0.45;
          diffuseColor.rgb *= 0.4 + 1.5 * smoothstep(0.34, 0.68, spiritClod);
          // Small stones in it.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.07, 0.063), smoothstep(0.665, 0.685, spiritCrumb(vClod * 0.9 + 0.2)) * 0.6);
        }`)
      .replace('#include <normal_fragment_maps>', BUMP('spiritClod', '0.12'));
  };
  m.customProgramCacheKey = () => 'spirit-clod';
  return m;
}

/** What it tears out of the bank: a lump of earth with broken roots in it, about 1.1 m across. */
function clodGeometry(low: boolean): THREE.BufferGeometry {
  const ball = new THREE.IcosahedronGeometry(0.54, low ? 1 : 7);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  const lump = mergeVertices(ball); // (smooth, not faceted)
  ball.dispose();
  const p = lump.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const w = Math.sin(n.x * 5 + 1) * Math.sin(n.y * 4 + 2) * Math.sin(n.z * 6) * 0.14 + Math.sin(n.x * 13 + n.y * 11) * Math.sin(n.z * 14) * 0.045 + (low ? 0 : 0.05 * (hash(Math.round(n.x * 21) + Math.round(n.y * 21) * 3 + Math.round(n.z * 21) * 7) - 0.5));
    v.addScaledVector(n, w);
    v.y *= 0.82;
    p.setXYZ(i, v.x, v.y, v.z);
    const k = 0.6 + 0.8 * hash(Math.round(n.x * 9) + Math.round(n.y * 9) * 3 + Math.round(n.z * 9) * 7);
    // Earth, darker where it is wet, with a cap of rough grass and leaves on what was its top.
    const grass = smooth(n.y + 0.25 * (hash(Math.round(n.x * 14) + Math.round(n.z * 14) * 5) - 0.5), 0.62, 0.8);
    col.set([(0.036 - 0.004 * grass) * k, (0.0245 + 0.012 * grass) * k, (0.016 - 0.005 * grass) * k], i * 3);
  }
  lump.setAttribute('color', new THREE.BufferAttribute(col, 3));
  lump.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [lump.toNonIndexed()];
  lump.dispose();
  for (let i = 0; i < (low ? 4 : 9); i++) {
    const bent = (k: number): number => 0.16 * Math.sin(k * 5 + i);
    const tube = limbGeometry([0, 0.4, 0.7, 1].map((k) => [bent(k), k, 0.12 * Math.sin(k * 4 + i * 2), 0.075 * (1.05 - k)] as [number, number, number, number]), low ? 3 : 5, i * 1.7);
    const h = tube.toNonIndexed();
    tube.dispose();
    h.deleteAttribute('uv');
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(hash(i * 3) - 0.5, hash(i * 5) - 0.65, hash(i * 7) - 0.5).normalize());
    const s = 0.6 + 0.4 * hash(i * 11);
    h.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(), q, new THREE.Vector3(s, s, s)));
    const n = h.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) c.set([0.085, 0.06, 0.036], k * 3);
    h.setAttribute('color', new THREE.BufferAttribute(c, 3));
    parts.push(h);
  }
  const g = mergeGeometries(parts)!;
  for (const q of parts) q.dispose();
  return g;
}

interface Row {
  x: number;
  z: number;
  ux: number;
  uz: number;
  len: number;
  t0: number;
  seed: number;
  /** How many of its roots have broken out (for the bits and the sound) */
  out: number;
}

/** s a root stands after it broke out, and takes to sink back */
const STANDS = 1.5;
const SINKS = 0.9;

/** Roots breaking out of the ground one after another along a line, standing a moment, drawn back in. One instanced draw. */
export class Roots {
  readonly mesh: THREE.InstancedMesh;
  private rows: Row[] = [];
  private readonly gap: number;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private a = new THREE.Vector3();
  private s = new THREE.Vector3();
  /** One broke out at (x, z): bits, dust, sound */
  onOut: (x: number, y: number, z: number, big: number) => void = () => {};

  constructor(noise: THREE.Texture, private readonly most: number, low: boolean, private readonly ground: Ground, readonly speed: number) {
    this.gap = low ? 1.5 : 0.8;
    this.mesh = quiet(new THREE.InstancedMesh(rootGeometry(low), rootMaterial(noise), most));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !low;
    this.mesh.visible = false;
    this.mesh.count = 0;
  }

  /** A row from (x, z) along (ux, uz) for `len` m, its edge running from `t0` s. */
  run(x: number, z: number, ux: number, uz: number, len: number, t0: number): void {
    this.rows.push({ x, z, ux, uz, len, t0, seed: this.rows.length * 17 + Math.round(x * 7 + z * 3), out: 0 });
    if (this.rows.length > 6) this.rows.shift();
  }

  update(time: number): void {
    this.rows = this.rows.filter((r) => time - r.t0 < r.len / this.speed + STANDS + SINKS + 0.4 && time >= r.t0 - 0.1);
    let n = 0;
    for (const r of this.rows) {
      const k = Math.floor((r.len - 1.2) / this.gap);
      for (let i = 0; i <= k && n < this.most; i++) {
        const u = 1.4 + i * this.gap;
        const age = time - r.t0 - u / this.speed;
        if (age < 0) break;
        const h = (q: number) => hash(r.seed + i * 3.7 + q);
        const side = (h(1) - 0.5) * 1.0;
        const x = r.x + r.ux * u + r.uz * side;
        const z = r.z + r.uz * u - r.ux * side;
        const y = this.ground(x, z);
        const tall = 0.75 + 0.95 * h(2);
        if (i >= r.out) {
          r.out = i + 1;
          this.onOut(x, y, z, tall);
        }
        // Out in a tenth of a second and a little too far; then it stands, shivering; then it is drawn in.
        const up = age < 0.12 ? 1.18 * smooth(age, 0, 0.12) : 1.18 - 0.18 * smooth(age, 0.12, 0.3);
        const f = up * (1 - smooth(age, STANDS + 0.5 * h(3), STANDS + 0.5 * h(3) + SINKS));
        if (f <= 0.01) continue;
        const yaw = Math.atan2(-r.uz, r.ux) + (h(4) - 0.5) * 1.6;
        this.e.set((h(5) - 0.5) * 0.7, yaw, -0.25 - 0.35 * h(6) + 0.03 * Math.sin(time * 21 + i) * (1 - smooth(age, 0.2, 0.9)));
        const w = tall * (0.75 + 0.5 * h(7));
        this.m.compose(this.a.set(x, y - (1 - f) * tall * 1.05, z), this.q.setFromEuler(this.e), this.s.set(w, tall, w));
        this.mesh.setMatrixAt(n++, this.m);
      }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.rows = [];
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

export interface Flight {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t0: number;
  t1: number;
  seed: number;
}

/** The clods it throws: one in its hand, up to three on their way. One instanced draw. */
export class Clods {
  readonly mesh: THREE.InstancedMesh;
  readonly flights: Flight[] = [];
  /** In its hand: where, and how much of it is out of the ground (0: none) */
  readonly held = new THREE.Vector3();
  holding = 0;
  onLand: (at: THREE.Vector3) => void = () => {};
  /** Behind one on its way: earth coming off */
  onTrail: (at: THREE.Vector3) => void = () => {};
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private a = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(noise: THREE.Texture, low: boolean) {
    this.mesh = quiet(new THREE.InstancedMesh(clodGeometry(low), earthMaterial(noise), 4));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !low;
    this.mesh.visible = false;
    this.mesh.count = 0;
  }

  fly(from: THREE.Vector3, to: { x: number; y: number; z: number }, t0: number, t1: number): void {
    this.flights.push({ from: from.clone(), to: new THREE.Vector3(to.x, to.y, to.z), t0, t1, seed: Math.random() * 9 });
    if (this.flights.length > 3) this.flights.shift();
    this.holding = 0;
  }

  update(time: number): void {
    let n = 0;
    if (this.holding > 0.01) {
      this.m.compose(this.held, this.q.setFromEuler(this.e.set(0.4, 1.1, 0.2)), this.s.setScalar(this.holding));
      this.mesh.setMatrixAt(n++, this.m);
    }
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      const p = (time - f.t0) / Math.max(0.05, f.t1 - f.t0);
      if (p >= 1) {
        this.flights.splice(i, 1);
        this.onLand(f.to);
        continue;
      }
      if (p < 0) continue;
      const high = 1.1 + 0.075 * Math.hypot(f.to.x - f.from.x, f.to.z - f.from.z);
      this.a.lerpVectors(f.from, f.to, p);
      this.a.y += 0.3 * p + 4 * high * p * (1 - p);
      this.onTrail(this.a);
      this.m.compose(this.a, this.q.setFromEuler(this.e.set(0.4 + p * 7, 1.1 + f.seed, 0.2 + p * 4)), this.s.setScalar(1.05));
      if (n < 4) this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.flights.length = 0;
    this.holding = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

// ---- The wave

/** The brook's own water, brown-green, lit as everything else is: foam tumbling down its front, light through its lip, torn strings of foam behind. */
function waveMaterial(u: Record<string, { value: unknown }>): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ transparent: true, side: THREE.DoubleSide, roughness: 0.16, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aAt;\nvarying vec3 vAt;\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = aAt;\nvW = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uNoise;
        uniform sampler2D uPlates;
        uniform float uTime;
        uniform float uFade;
        uniform vec2 uAcross;
        // Across the wave, how high on it, and from its tail (0) over its lip (about 0.55) to its foot (1).
        varying vec3 vAt;
        varying vec3 vW;
        vec3 spiritRipple = vec3(0.0);
        float spiritFoam = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // Metres across it and round its section: it comes over the lip and tumbles down the front.
          vec2 at = vec2(dot(vW.xz, uAcross) * 0.36, vAt.z * 0.62 - uTime * 0.40);
          float a = texture2D(uNoise, at).r;
          float b = texture2D(uNoise, at * 2.7 + 0.31).r;
          float c = texture2D(uNoise, at * 6.1 + 0.77).r;
          spiritRipple = vec3(a - 0.5, 0.2 * (c - 0.5), b - 0.5) + 0.5 * vec3(c - 0.5, 0.0, texture2D(uNoise, at * 5.3).r - 0.5);
          float high = vAt.y;
          float front = smoothstep(0.50, 0.62, vAt.z);
          // Down the front it falls in tongues, brown water between them under the lip; at its foot it boils.
          float tongue = texture2D(uNoise, vec2(at.x * 2.9 + 0.1 * b, at.y * 0.55)).r * 0.6 + texture2D(uNoise, vec2(at.x * 6.3, at.y * 1.1 + 0.37)).r * 0.4;
          float face = smoothstep(0.22, 0.5, high) * smoothstep(1.02, 0.86, high);
          float tumble = smoothstep(0.34 + 0.13 * face, 0.62 + 0.06 * face, mix(a * 0.4 + b * 0.35 + c * 0.25, tongue, 0.8 * face) + 0.05 * high);
          // Behind it foam lies in a lace, its holes stretched along the way it runs.
          vec2 lace = at * vec2(1.0, 0.8) + (vec2(b, c) - 0.5) * 0.12;
          float web = smoothstep(0.34, 0.06, texture2D(uPlates, lace).r) * (0.35 + 0.9 * b) + 0.5 * smoothstep(0.3, 0.05, texture2D(uPlates, lace * 2.6 + 0.4).r) * c;
          float behind = web * smoothstep(0.02, 0.45, vAt.z);
          spiritFoam = clamp(mix(behind, tumble, front), 0.0, 1.0);
          // Thin at the lip: the light comes through.
          float lip = smoothstep(0.6, 1.0, high);
          diffuseColor.rgb = mix(vec3(0.085, 0.078, 0.046), vec3(0.150, 0.150, 0.080), lip);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.17, 0.15, 0.11), vec3(0.50, 0.485, 0.43), smoothstep(0.25, 0.75, c * 0.6 + b * 0.4)), spiritFoam * 0.92);
          diffuseColor.rgb *= 1.0 - 0.42 * front * face; // (in the shade of its own lip)
          float ends = smoothstep(0.0, 0.16, vAt.x) * smoothstep(1.0, 0.84, vAt.x);
          float thin = smoothstep(0.0, 0.3, high + (a - 0.5) * 0.45);
          diffuseColor.a = clamp((0.66 + 0.26 * thin + 0.3 * spiritFoam) * (0.25 + 0.75 * thin), 0.0, 0.96) * ends * uFade;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.9, spiritFoam);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(spiritRipple * mix(0.8, 1.5, spiritFoam), 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'spirit-wave';
  return m;
}

/** m of its cross-section ahead of the edge, and up: a long back, a lip that leans over, a tumbling foot. */
const SECTION: [number, number][] = [[-2.6, 0.0], [-1.7, 0.22], [-0.9, 0.58], [-0.35, 0.92], [0.02, 1.06], [0.3, 0.98], [0.42, 0.78], [0.42, 0.55], [0.5, 0.3], [0.8, 0.0]];
const CREST: [number, number][] = (() => {
  const c = new THREE.CatmullRomCurve3(SECTION.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  return c.getPoints(18).map((p) => [p.x, Math.max(0, p.y)]);
})();

/** The wave out of the brook: one curling front running over the ground, lower as it goes. */
export class Wave {
  readonly mesh: THREE.Mesh;
  private readonly u = { uNoise: { value: null as THREE.Texture | null }, uPlates: { value: null as THREE.Texture | null }, uTime: { value: 0 }, uFade: { value: 1 }, uAcross: { value: new THREE.Vector2(1, 0) } };
  private readonly across: number;
  private run: { x: number; z: number; ux: number; uz: number; len: number; t0: number; half: (u: number) => number } | null = null;
  /** Its front now: m out, and how high; for spray and sound */
  onFront: (x: number, y: number, z: number, high: number, half: number) => void = () => {};

  constructor(noise: THREE.Texture, broken: THREE.Texture, private readonly ground: Ground, low: boolean, readonly speed: number) {
    this.across = low ? 12 : 56;
    this.u.uNoise.value = noise;
    this.u.uPlates.value = broken;
    const n = (this.across + 1) * CREST.length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const at = new Float32Array(n * 3);
    const index: number[] = [];
    for (let i = 0; i <= this.across; i++) {
      for (let j = 0; j < CREST.length; j++) {
        const k = i * CREST.length + j;
        at.set([i / this.across, CREST[j][1] / 1.06, j / (CREST.length - 1)], k * 3);
        if (i < this.across && j < CREST.length - 1) index.push(k, k + 1, k + CREST.length, k + 1, k + CREST.length + 1, k + CREST.length);
      }
    }
    geo.setAttribute('aAt', new THREE.BufferAttribute(at, 3));
    geo.setIndex(index);
    this.mesh = quiet(new THREE.Mesh(geo, waveMaterial(this.u)));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
  }

  start(x: number, z: number, ux: number, uz: number, len: number, half: (u: number) => number, t0: number): void {
    this.run = { x, z, ux, uz, len, half, t0 };
  }

  /** s since it started (null: none), for the wet lane it leaves. */
  age(time: number): number | null {
    return this.run ? time - this.run.t0 : null;
  }
  get lane(): Wave['run'] {
    return this.run;
  }

  update(time: number): void {
    const r = this.run;
    if (!r) return;
    const age = time - r.t0;
    const u = age * this.speed;
    if (age < 0 || u > r.len + 26) {
      this.run = null; // (its wet lane has dried)
      this.mesh.visible = false;
      return;
    }
    if (u > r.len + 1) {
      this.mesh.visible = false;
      return;
    }
    const f = clamp(u / r.len, 0, 1);
    const high = (1.55 - 1.0 * f) * smooth(u, 0, 1.2);
    const half = r.half(u);
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i <= this.across; i++) {
      const v = (i / this.across) * 2 - 1;
      // Its ends hang back and are lower; no two spots the same height.
      const back = v * v * 1.1 + 0.25 * Math.sin(v * 5 + time * 3);
      const h = high * (1 - 0.55 * v * v) * (0.9 + 0.14 * Math.sin(v * 5 + time * 4) + 0.07 * Math.sin(v * 13 - time * 7));
      const cx = r.x + r.ux * (u - back) + r.uz * v * half;
      const cz = r.z + r.uz * (u - back) - r.ux * v * half;
      const g = this.ground(cx, cz) - 0.05;
      for (let j = 0; j < CREST.length; j++) {
        const [a, up] = CREST[j];
        // Its lip runs ahead here and hangs back there, and the wall is lumpy.
        const d = a * (0.55 + 0.5 * h) + up * h * 0.2 * Math.sin(v * 9 + time * 4 + j * 0.2) + 0.04 * Math.sin(v * 23 + j * 0.8 - time * 9);
        const y = up * h * (1 + 0.04 * Math.sin(v * 21 + j * 0.6 + time * 11));
        pos.setXYZ(i * CREST.length + j, cx + r.ux * d, g + y, cz + r.uz * d);
      }
    }
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.u.uTime.value = time;
    this.u.uAcross.value.set(r.uz, -r.ux);
    this.u.uFade.value = 1 - smooth(u, r.len - 2.5, r.len + 1);
    this.mesh.visible = true;
    for (let i = 0; i < 2; i++) {
      const v = Math.random() * 2 - 1;
      const x = r.x + r.ux * u + r.uz * v * half;
      const z = r.z + r.uz * u - r.ux * v * half;
      this.onFront(x, this.ground(x, z), z, high, half);
    }
  }

  clear(): void {
    this.run = null;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

function treadMaterial(noise: THREE.Texture): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAge;\nvarying vec2 vFoot;\nvarying float vAge;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoot = uv * 2.0 - 1.0;\nvAge = aAge;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise;\nvarying vec2 vFoot;\nvarying float vAge;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float a = atan(vFoot.y, vFoot.x);
          float r = length(vFoot);
          float n = texture2D(uNoise, vFoot * 0.33).r;
          // Five toes gripping forward, a heel; leaves and earth pushed up along the edge.
          float toes = 0.62 + 0.20 * cos(a * 5.0 + 0.6) + 0.22 * (n - 0.5);
          float pit = smoothstep(toes, toes - 0.14, r);
          float rim = smoothstep(0.15, 0.0, abs(r - toes - 0.06)) * smoothstep(0.35, 0.65, n);
          diffuseColor.rgb = mix(vec3(0.022, 0.016, 0.011), vec3(0.13, 0.085, 0.045), rim);
          diffuseColor.a = max(pit * 0.72, rim * 0.6) * (1.0 - vAge);
          if (diffuseColor.a < 0.01) discard;
        }`);
  };
  m.customProgramCacheKey = () => 'spirit-tread';
  return m;
}
/** s a trodden spot stays. */
const TREAD_S = 45;

/** Where it stepped: trodden earth with leaves pushed aside, for a while. One instanced draw. */
export class Treads {
  readonly mesh: THREE.InstancedMesh;
  private readonly at: number[];
  private readonly age: THREE.InstancedBufferAttribute;
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private n = new THREE.Vector3();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private turn = new THREE.Quaternion();

  constructor(noise: THREE.Texture, private readonly ground: Ground, readonly most = 28) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.age = new THREE.InstancedBufferAttribute(new Float32Array(most).fill(1), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAge', this.age);
    this.mesh = quiet(new THREE.InstancedMesh(g, treadMaterial(noise), most));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    this.at = Array.from({ length: most }, () => -Infinity);
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < most; i++) this.mesh.setMatrixAt(i, this.m);
  }

  /** It put `r` m of foot down at (x, z), pointing along `yaw`. */
  put(x: number, z: number, yaw: number, r: number, time: number): void {
    const i = this.next;
    this.next = (i + 1) % this.most;
    const g = this.ground;
    this.n.set(g(x - r, z) - g(x + r, z), 2 * r, g(x, z - r) - g(x, z + r)).normalize();
    this.q.setFromUnitVectors(this.up, this.n).multiply(this.turn.setFromAxisAngle(this.up, yaw));
    this.m.compose(this.p.set(x, g(x, z) + 0.03, z), this.q, this.s.set(r, 1, r));
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.at[i] = time;
  }

  update(time: number): void {
    let on = false;
    for (let i = 0; i < this.most; i++) {
      const a = clamp((time - this.at[i]) / TREAD_S, 0, 1);
      this.age.setX(i, a * a);
      on ||= a < 1;
    }
    this.age.needsUpdate = true;
    this.mesh.visible = on;
  }

  clear(): void {
    this.at.fill(-Infinity);
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

/** A ball of willow twigs about 40 cm across, woven round nothing, on the rod it hangs from and the bough 1.3 m up, whose trunk is 1 m off towards +z: one of its lights. */
function nest(low: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rod = (points: THREE.Vector3[], steps: number, r: number) => parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, r, low ? 3 : 5));
  const u = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < (low ? 9 : 24); i++) {
    const h = (k: number) => hash(i * 7.3 + k);
    n.set(h(1) - 0.5, (h(2) - 0.5) * 1.3, h(3) - 0.5).normalize();
    u.set(n.z, 0.3, -n.x).cross(n).normalize();
    v.crossVectors(n, u);
    const r = 0.15 + 0.06 * h(4), from = h(5) * 6.28, long = 3 + 1.8 * h(6);
    rod(Array.from({ length: 7 }, (_, k) => {
      const a = from + (long * k) / 6, out = r * (1 + 0.16 * (h(10 + k) - 0.5) + (k === 6 ? 0.55 * h(7) : 0));
      return new THREE.Vector3().addScaledVector(u, Math.cos(a) * out).addScaledVector(v, Math.sin(a) * out).addScaledVector(n, 0.05 * (h(8) - 0.5));
    }), low ? 5 : 12, (low ? 0.011 : 0.0065) + 0.006 * h(9));
  }
  rod([new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0.03, 0.45, 0.02), new THREE.Vector3(-0.02, 0.9, 0), new THREE.Vector3(0, 1.3, 0)], low ? 3 : 8, 0.012);
  rod([new THREE.Vector3(-0.05, 1.2, -0.34), new THREE.Vector3(0, 1.31, 0), new THREE.Vector3(0.04, 1.36, 0.4), new THREE.Vector3(0, 1.22, 0.95)], low ? 3 : 9, 0.021);
  for (let i = 0; i < (low ? 0 : 5); i++) {
    const h = (k: number) => hash(i * 3.7 + k + 90), a = i * 1.26 + h(1), down = 0.24 + 0.3 * h(2);
    rod([0, 0.5, 1].map((k) => new THREE.Vector3(Math.cos(a) * (0.1 + 0.05 * k), -0.12 - down * k, Math.sin(a) * (0.1 + 0.05 * k))), 4, 0.005);
  }
  const all = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return all;
}

/** All of it, for one spirit (world/spiritFx.ts drives it). */
export class Fray {
  static readonly nest = nest;
  readonly group = new THREE.Group();
  readonly marks: Marks;
  readonly bits: Bits;
  readonly roots: Roots;
  readonly clods: Clods;
  readonly wave: Wave;
  readonly treads: Treads | null;

  constructor(noise: THREE.Texture, ground: Ground, low: boolean, rootSpeed: number, waveSpeed: number) {
    this.marks = new Marks(noise, ground, low, 10);
    this.bits = new Bits(low ? 60 : 260, ground);
    this.roots = new Roots(noise, low ? 36 : 84, low, ground, rootSpeed);
    this.clods = new Clods(noise, low);
    this.wave = new Wave(noise, this.marks.plates, ground, low, waveSpeed);
    this.treads = low ? null : new Treads(noise, ground);
    this.group.add(this.marks.group, this.bits.mesh, this.roots.mesh, this.clods.mesh, this.wave.mesh);
    if (this.treads) this.group.add(this.treads.mesh);
  }

  /** (The bits and the marks are stepped by their owner.) */
  update(time: number): void {
    this.roots.update(time);
    this.clods.update(time);
    this.wave.update(time);
    this.treads?.update(time);
  }

  hide(): void {
    this.marks.begin(this.marks.time, 1);
    this.marks.end();
    this.roots.mesh.visible = this.clods.mesh.visible = this.wave.mesh.visible = false;
    if (this.treads) this.treads.mesh.visible = false;
  }

  clear(): void {
    this.bits.clear();
    this.roots.clear();
    this.clods.clear();
    this.wave.clear();
    this.treads?.clear();
  }

  dispose(): void {
    for (const p of [this.marks, this.bits, this.roots, this.clods, this.wave]) p.dispose();
    this.treads?.dispose();
  }
}
