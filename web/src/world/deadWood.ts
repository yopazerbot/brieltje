import * as THREE from 'three';
import { BARK_U } from './cardTrees';

/**
 * The wood that lies about in the woods, on Medium and up (world/undergrowth.ts): a sawn log, a stump and a fallen branch in
 * the trees' own bark (the scans of world/leafCards.ts). The models of public/models/undergrowth.glb (Low and phones keep
 * them) make their bark of a ridge and a furrow per corner: from a few metres a corrugated pipe.
 *
 * What the scans don't have the shader draws (DEAD_WOOD): the sawn ends with their year rings and cracks, and the places
 * where the bark has come off and the grey wood shows.
 */
export type DeadWood = 'log' | 'branch' | 'stump';

type Rand = () => number;
const random = (seed: number): Rand => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};
const V = THREE.Vector3;
/** Metres along the wood per picture of bark, by how thick the wood is: a thin branch's bark is finer. */
const perPicture = (r: number) => Math.min(1.7, 0.3 + r * 8);
/** A dead one is darker than the standing trees' (cardTrees.ts BARK): damp from the ground. */
const BARK = new THREE.Color('#7d7266');

/** Corners being gathered. */
class Shape {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly uv: number[] = [];
  readonly idx: number[] = [];

  v(p: THREE.Vector3, n: THREE.Vector3, light: number, u: number, v: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(BARK.r * light, BARK.g * light, BARK.b * light);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }

  /**
   * Bark round rings of corners (all as many, each running the same way round as seen from the first ring's side); `far`: how
   * far along the wood each ring is (m), `r` how thick it is about. The last corner of a ring stands twice, for the picture.
   */
  bark(rings: THREE.Vector3[][], far: number[], r: number, light: (p: THREE.Vector3, n: THREE.Vector3) => number): void {
    const sides = rings[0].length;
    const first = this.pos.length / 3;
    const start = far[0] * 3.7;
    rings.forEach((ring, i) => {
      const [before, after] = [rings[Math.max(0, i - 1)], rings[Math.min(rings.length - 1, i + 1)]];
      for (let k = 0; k <= sides; k++) {
        const j = k % sides;
        const round = ring[(j + 1) % sides].clone().sub(ring[(j + sides - 1) % sides]);
        const n = round.cross(after[j].clone().sub(before[j])).normalize();
        const u = BARK_U.bark[0] + (BARK_U.bark[1] - BARK_U.bark[0]) * (k / sides);
        this.v(ring[j], n, light(ring[j], n), u, start + far[i] / perPicture(r));
      }
    });
    for (let i = 0; i < rings.length - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = first + i * (sides + 1) + k;
        const b = a + sides + 1;
        this.idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }

  /** A sawn end over a ring, looking `out`: its corners' picture place is -2 and on (DEAD_WOOD), 1 across from the middle to the rim. */
  end(ring: THREE.Vector3[], out: THREE.Vector3, light: number): void {
    const mid = ring.reduce((s, p) => s.add(p), new V()).divideScalar(ring.length);
    const c = this.v(mid, out, light, -2, 0);
    const ids = ring.map((p, k) => {
      const a = (k / ring.length) * Math.PI * 2;
      return this.v(p, out, light, -2 + 0.5 * Math.cos(a), 0.5 * Math.sin(a));
    });
    const turn = ring[1].clone().sub(ring[0]).cross(mid.clone().sub(ring[0])).dot(out) > 0;
    ids.forEach((a, k) => {
      const b = ids[(k + 1) % ids.length];
      if (turn) this.idx.push(a, b, c);
      else this.idx.push(b, a, c);
    });
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Darker towards the ground and on its underside. */
const damp = (p: THREE.Vector3, n: THREE.Vector3) => (0.62 + 0.38 * Math.min(1, Math.max(0, p.y / 0.16))) * (0.8 + 0.2 * n.y);

/** A stick along `line`, `thick` m at a share of its way (0 to 1), its corners round it. */
function stick(s: Shape, line: THREE.Vector3[], thick: (t: number) => number, sides: number, ends: [boolean, boolean], rough = 0): void {
  const side = new V();
  const over = new V();
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + line[i].distanceTo(line[i - 1]));
  const rings = line.map((p, i) => {
    const way = line[Math.min(line.length - 1, i + 1)].clone().sub(line[Math.max(0, i - 1)]).normalize();
    side.crossVectors(Math.abs(way.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0), way).normalize();
    over.crossVectors(way, side).normalize();
    const t = i / (line.length - 1);
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2;
      const r = thick(t) * (1 + rough * (0.6 * Math.sin(2 * a + 1 + 2.5 * t) + 0.4 * Math.sin(3 * a + 5 * t)));
      return p.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(over, Math.sin(a) * r);
    });
  });
  const out0 = line[0].clone().sub(line[1]).normalize();
  const out1 = line[line.length - 1].clone().sub(line[line.length - 2]).normalize();
  s.bark(rings, far, thick(0), damp);
  if (ends[0]) s.end(rings[0], out0, 0.95);
  if (ends[1]) s.end(rings[rings.length - 1], out1, 0.95);
}

/** A log of 1.3 m, some 32 cm thick, lying along x, sunk a little into the leaves; with the stub of a branch near by. */
function log(near: boolean): Shape {
  const s = new Shape();
  const rows = near ? 7 : 2;
  const line = Array.from({ length: rows }, (_, i) => {
    const t = i / (rows - 1);
    return new V(-0.65 + 1.3 * t, 0.135 + 0.014 * Math.sin(t * Math.PI), 0.022 * Math.sin(t * 2.6));
  });
  stick(s, line, (t) => 0.163 - 0.014 * t, near ? 22 : 8, [true, true], near ? 0.045 : 0);
  if (near) stick(s, [new V(0.2, 0.2, 0.04), new V(0.235, 0.315, 0.1), new V(0.25, 0.36, 0.125)], (t) => 0.05 - 0.016 * t, 8, [false, true], 0.05);
  return s;
}

/** A stump, sawn at 38 cm, its foot spread into five roots. */
function stump(near: boolean): Shape {
  const s = new Shape();
  const rows = near ? [-0.06, 0, 0.035, 0.08, 0.15, 0.26, 0.38] : [-0.06, 0.1, 0.38];
  const sides = near ? 24 : 9;
  const rings = rows.map((y) =>
    Array.from({ length: sides }, (_, k) => {
      const a = -(k / sides) * Math.PI * 2;
      const root = Math.pow(0.5 + 0.5 * Math.cos(5 * a + 0.7 + 0.8 * Math.sin(a)), 1.4);
      const flare = 0.2 * Math.exp(-Math.max(0, y) / 0.075) * (0.35 + 0.95 * root) + 0.02 * Math.exp(-Math.max(0, y) / 0.2);
      const r = 0.2 + flare + 0.006 * Math.sin(2 * a + 1) + 0.005 * Math.sin(3 * a + 9 * y);
      // The saw went in a little askew.
      const top = y === rows[rows.length - 1] ? 0.022 * Math.cos(a - 0.6) : 0;
      return new V(Math.cos(a) * r, y + top, Math.sin(a) * r);
    }),
  );
  s.bark(rings, rows, 0.2, (p, n) => (0.55 + 0.45 * Math.min(1, Math.max(0, p.y / 0.2))) * (0.85 + 0.15 * n.y));
  s.end(rings[rings.length - 1], new V(-0.09, 1, -0.06).normalize(), 0.92);
  return s;
}

/** A fallen branch of some 1.9 m, its thick end torn off, with side branches and their twigs. */
function branch(near: boolean): Shape {
  const s = new Shape();
  const rand = random(4711);
  const stem = (t: number) => new V(-0.95 + 1.88 * t, 0.035 + 0.075 * Math.sin(t * Math.PI * 0.95) + 0.012 * Math.sin(t * 11), -0.12 + 0.3 * t + 0.07 * Math.sin(t * 5.2));
  const thick = (t: number) => 0.036 * (1 - 0.82 * t);
  const rows = near ? 11 : 4;
  stick(s, Array.from({ length: rows }, (_, i) => stem(i / (rows - 1))), thick, near ? 9 : 4, [true, false], near ? 0.07 : 0);
  for (const [t, turn, rise, length] of [[0.24, 1, 0.55, 0.5], [0.43, -1, 0.35, 0.62], [0.6, 1, 0.8, 0.42], [0.75, -1, 0.5, 0.36]]) {
    const from = stem(t);
    const way = stem(t + 0.05).sub(stem(t - 0.05)).normalize();
    const out = new V(-way.z, 0, way.x).multiplyScalar(turn).multiplyScalar(0.75).addScaledVector(way, 0.7).setY(rise).normalize();
    const n = near ? 5 : 2;
    const at = (u: number) => from.clone().addScaledVector(out, length * u).add(new V(0, -0.1 * length * u * u, 0)).addScaledVector(way, 0.12 * length * Math.sin(u * 3 + t * 9));
    stick(s, Array.from({ length: n }, (_, i) => at(i / (n - 1))), (u) => thick(t) * 0.55 * (1 - 0.8 * u), near ? 5 : 3, [false, false]);
    if (!near) continue;
    for (const u of [0.45, 0.72]) {
      const tw = out.clone().applyAxisAngle(way, (rand() - 0.5) * 2.2).addScaledVector(way, 0.5 * (rand() - 0.2)).normalize();
      const l = length * (0.28 + 0.2 * rand());
      const a = at(u);
      stick(s, [a, a.clone().addScaledVector(tw, l * 0.5).add(new V(0, 0.012, 0)), a.clone().addScaledVector(tw, l)], (k) => thick(t) * 0.24 * (1 - 0.75 * k), 3, [false, false]);
    }
  }
  return s;
}

/** A piece of lying wood, near or far. */
export function deadWood(kind: DeadWood, near: boolean): THREE.BufferGeometry {
  return (kind === 'log' ? log(near) : kind === 'stump' ? stump(near) : branch(near)).geometry();
}

/** For the material's shader: a number of the piece's own (`own`, 0 to 1, by where it lies), a soft noise and the wood's looks. */
export const DEAD_WOOD_HEAD = /* glsl */ `
  float dwHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float dwNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(dwHash(i), dwHash(i + vec2(1.0, 0.0)), f.x), mix(dwHash(i + vec2(0.0, 1.0)), dwHash(i + vec2(1.0)), f.x), f.y);
  }
  float dwBare = 0.0;`;

/** After the bark's picture and the corners' colours are in (`color_fragment`): the bark's tone, the places without it, the sawn ends. */
export const deadWoodColour = (own: string): string => /* glsl */ `
  float dwLight = dot(vColor.rgb, vec3(1.975)); // the corners' light alone, without the bark's brown
  if (vMapUv.x < -1.0) {
    // A sawn end: year rings round a heart off the middle, cracks from it, darker and greyer outward, the bark round it.
    vec2 q = vec2(vMapUv.x + 2.0, vMapUv.y) * 2.0;
    float rim = length(q);
    q -= 0.22 * vec2(cos(${own} * 6.283), sin(${own} * 6.283)) * (1.0 - rim);
    float r = length(q), a = atan(q.y, q.x);
    float rings = (r + 0.03 * sin(a * 2.0 + ${own} * 9.0) + 0.012 * sin(a * 7.0 + 2.0)) * 17.0;
    float late = smoothstep(0.35, 0.95, fract(rings + 0.35 * dwNoise(q * 5.0))) * (1.0 - smoothstep(0.3, 0.8, fwidth(rings)));
    vec3 cut = mix(vec3(0.4, 0.245, 0.125), vec3(0.2, 0.15, 0.1), 0.3 + 0.45 * dwNoise(q * 2.3 + ${own} * 7.0) + 0.25 * rim * rim);
    cut *= (1.0 - 0.42 * late) * (0.84 + 0.3 * dwNoise(vec2(a * 9.0, r * 3.0)));
    // One crack from the heart nearly to the bark, not quite straight; short ones round the rim, where it dried first.
    float to = abs(mod(a - ${own} * 17.0 - 0.16 * sin(r * 8.0) + 3.1416, 6.2832) - 3.1416) * r;
    float wide = 0.026 * smoothstep(0.92, 0.5, r) * smoothstep(0.0, 0.12, r);
    cut *= 1.0 - 0.72 * (1.0 - smoothstep(wide * 0.5, wide + fwidth(to), to)) * step(0.004, wide);
    float at11 = a * 3.6 + 12.0;
    vec2 which = vec2(floor(at11), floor(${own} * 97.0));
    float reach = 0.42 * dwHash(which);
    float side11 = abs(fract(at11) - 0.25 - 0.5 * dwHash(which + 7.0)) / 3.6 * r;
    cut *= 1.0 - 0.6 * (1.0 - smoothstep(0.004, 0.012 + fwidth(side11), side11)) * smoothstep(1.0 - reach, 1.03 - reach, r) * step(0.2, reach);
    cut *= mix(1.0, 0.24, smoothstep(0.9, 0.95, rim));
    diffuseColor.rgb = cut * dwLight;
    dwBare = 1.0;
  } else {
    float slow = dot(texture2D(map, vec2(vMapUv.x, vMapUv.y * 0.31 + 0.43), 3.0).rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb *= 0.72 + 0.8 * slow;
    // Where the bark has come off: smooth grey-brown wood, its grain along it, a dark step at the bark's edge.
    vec2 at = vec2(vMapUv.x * 11.0, vMapUv.y * 4.0) + ${own} * 31.0;
    float off = dwNoise(at) * 0.65 + dwNoise(at * 2.7 + 5.0) * 0.35 + 0.12 * slow + 0.09 * (dwNoise(at * 11.0) - 0.5);
    off *= smoothstep(0.5, 0.85, dwLight); // off its dry upper side, not where it lies in the damp
    dwBare = smoothstep(0.66, 0.685, off);
    float grain = dwNoise(vec2(vMapUv.x * 260.0, vMapUv.y * 9.0)) * 0.6 + dwNoise(vec2(vMapUv.x * 90.0, vMapUv.y * 4.0)) * 0.4;
    vec3 wood = vec3(0.19, 0.135, 0.082) * (0.35 + 1.05 * grain) * dwLight;
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.55 * smoothstep(0.6, 0.66, off)), wood, dwBare);
  }`;

/** Round the relief's own part (`normal_fragment_maps`): none of the bark's relief where there is no bark. */
export const DEAD_WOOD_RELIEF = /* glsl */ `
  vec3 dwPlain = normal;
  #include <normal_fragment_maps>
  normal = normalize(mix(normal, dwPlain, dwBare * 0.9));`;
