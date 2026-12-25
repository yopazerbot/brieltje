import * as THREE from 'three';
import { plantSprigs } from './hedgeCards';
import { dayNow } from './season';

/**
 * What the plants of the beds are drawn with (world/frontPlants.ts says where): each kind a shape or two of its own, built as
 * the plant grows. Stalks come up out of the earth and fork, the leaves sit on them every way (some inwards, some straight up,
 * those deep inside darker), and between them you see wood and earth, not a black ball. As the day has it (Europe/Brussels):
 * box, the evergreens and the heather stay green all year; soft leaves and flowers are there from April to October, and in
 * the winter their red-brown twigs, their straw or their brown seed heads, left standing as gardeners do now.
 */

type V = [number, number, number];

/** What a plant looks like today: more looks than kinds, for a kind that loses its leaves. */
export const Look = { Ball: 0, Evergreen: 1, Leafy: 2, Heather: 3, Lavender: 4, Grass: 5, Column: 6, Flower: 7, Fern: 8, Hydrangea: 9 } as const;
export type Look = (typeof Look)[keyof typeof Look];
export const LOOKS = 10;

const randoms = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const colours = (...list: string[]) => list.map((c) => new THREE.Color(c));

/** Triangles with a colour and a number of their own a leaf (`own`, 0 to 1: which go first with the distance). */
class Leaves {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private own: number[] = [];

  tri(p: V[], c: THREE.Color[], n: V, own: number): void {
    for (let i = 0; i < 3; i++) {
      this.pos.push(...p[i]);
      this.nor.push(...n);
      this.col.push(c[i].r, c[i].g, c[i].b);
      this.own.push(own);
    }
  }

  /**
   * A narrow leaf or a stalk through `at(0)` to `at(1)` in `n` pieces, `wide(t)` half its width, turned `side` across;
   * `shade(t)` its colour, `lit` the way it takes the light from.
   */
  blade(at: (t: number) => V, n: number, wide: (t: number) => number, side: V, shade: (t: number) => THREE.Color, lit: V, own: number): void {
    for (let k = 0; k < n; k++) {
      const [s, t] = [k / n, (k + 1) / n];
      const [p, q, a, b] = [at(s), at(t), wide(s), wide(t)];
      const [cp, cq] = [shade(s), shade(t)];
      const [p0, p1]: V[] = [[p[0] - side[0] * a, p[1] - side[1] * a, p[2] - side[2] * a], [p[0] + side[0] * a, p[1] + side[1] * a, p[2] + side[2] * a]];
      const [q0, q1]: V[] = [[q[0] - side[0] * b, q[1] - side[1] * b, q[2] - side[2] * b], [q[0] + side[0] * b, q[1] + side[1] * b, q[2] + side[2] * b]];
      if (a > 0) this.tri([p0, p1, q1], [cp, cp, cq], lit, own);
      if (b > 0) this.tri([p0, q1, q0], [cp, cq, cq], lit, own);
    }
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('own', new THREE.Float32BufferAttribute(this.own, 1));
    return g;
  }
}

/** The dense inside of a clipped ball or a cushion: twigs and shaded leaves, mottled, nowhere black. */
function inside(r: number, tall: number, seed: number, list: string[]): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 18, 12).toNonIndexed();
  const rand = randoms(seed), c = colours(...list);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3), own = new Float32Array(p.count);
  for (let i = 0; i < p.count; i += 3) {
    const pick = c[Math.floor(rand() * c.length)], tone = 0.75 + 0.5 * rand();
    for (let k = 0; k < 3; k++) {
      const up = 0.62 + 0.38 * Math.max(0, p.getY(i + k) / r);
      col.set([pick.r * tone * up, pick.g * tone * up, pick.b * tone * up], (i + k) * 3);
      p.setY(i + k, p.getY(i + k) * tall);
    }
  }
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('own', new THREE.BufferAttribute(own, 1));
  return g;
}

/** A clipped box ball, 1 in radius: small sprigs close together all round, a fifth of them deeper and every way. */
function ball(): THREE.BufferGeometry {
  const n = 300;
  return plantSprigs(n, 2203, (r, i) => {
    const deep = i % 5 === 4;
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + r() * 0.5, s = Math.sqrt(1 - y * y);
    const out = new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s);
    const way = new THREE.Vector3(r() - 0.5, r() - (deep ? 0.1 : 0.3), r() - 0.5).multiplyScalar(1.6);
    if (!deep) way.addScaledVector(out, 0.35 + 0.35 * r() - way.dot(out)); // lying over the ball, its tip a little off it
    const size = 0.24 + 0.13 * r();
    return {
      foot: out.clone().multiplyScalar(deep ? 0.8 : 0.93 + 0.08 * r()).addScaledVector(way.clone().normalize(), -size * 0.4),
      along: way, size, out, light: deep ? 0.12 + 0.2 * r() : 0.35 + 0.4 * (y + 1) * 0.5 + 0.25 * r(),
    };
  });
}

/** Where a shrub's twigs end: up its stems, from low on them to their tips, in a loose dome 1 high and 1 across. */
function stems(seed: number, n: number, twigs: number): { stem: (t: number) => V; ends: { from: V; to: V; t: number }[] }[] {
  const rand = randoms(seed);
  return Array.from({ length: n }, (_, i) => {
    const a = i * 2.39996 + 0.5 * rand(), out = Math.sqrt((i + 0.4) / n), h = (0.97 - 0.34 * out * out) * (0.86 + 0.18 * rand());
    const reach = 0.4 * out, bend = 0.1 * (rand() - 0.5), foot = 0.05 * out;
    const stem = (t: number): V => [Math.cos(a) * (foot + (reach - foot) * t ** 1.4) + Math.sin(a) * bend * t, h * t, Math.sin(a) * (foot + (reach - foot) * t ** 1.4) - Math.cos(a) * bend * t];
    const ends = Array.from({ length: twigs }, (_, k) => {
      const t = 0.3 + (0.68 * (k + rand())) / twigs, from = stem(t), turn = k * 2.1 + 6 * rand(), long = (0.2 - 0.1 * t) * (0.8 + 0.5 * rand());
      const to: V = [from[0] + Math.cos(turn) * long, from[1] + long * (0.35 + 0.6 * rand()), from[2] + Math.sin(turn) * long];
      return { from, to, t };
    });
    return { stem, ends };
  });
}

const STEMS = 13, TWIGS = 6;

/** A shrub's sprigs, 1 high and 1 across: some round every twig's end and along it, those inside in the shade, the topmost upright. */
function shrubLeaves(seed: number, each: number, big: number): THREE.BufferGeometry {
  const ends = stems(seed, STEMS, TWIGS).flatMap((s) => s.ends);
  return plantSprigs(ends.length * each, seed + 7, (r, i) => {
    const e = ends[i % ends.length], k = Math.floor(i / ends.length) / each;
    const t = 0.35 + 0.65 * (1 - k * 0.8);
    const foot = new THREE.Vector3(...e.from).lerp(new THREE.Vector3(...e.to), t);
    const out = new THREE.Vector3(foot.x * 2.2, (foot.y - 0.42) * 1.5, foot.z * 2.2);
    const far = Math.min(1, out.length()); // 0 in the middle to 1 at the outside
    out.setY(out.y + 0.35).normalize();
    const inwards = r() < 0.24;
    const along = new THREE.Vector3(r() - 0.5, 0.15 + 0.7 * r(), r() - 0.5).multiplyScalar(1.3).addScaledVector(out, inwards ? -0.6 : 0.55);
    const size = big * (0.7 + 0.6 * r());
    foot.addScaledVector(along.clone().normalize(), -size * 0.25);
    return { foot, along, size, out, light: Math.min(1, Math.max(0.08, far * 0.95 - 0.1 + 0.25 * (foot.y - 0.4) + 0.2 * (r() - 0.5)) * (inwards ? 0.7 : 1)) };
  });
}

/** Its wood: the stems out of the earth, forking to the twigs; `bark` from the foot to the tip. */
function shrubWood(seed: number, bark: [string, string], thick: number, bare: boolean): THREE.BufferGeometry {
  const g = new Leaves(), rand = randoms(seed + 3);
  const [low, high] = colours(...bark);
  for (const { stem, ends } of stems(seed, STEMS, TWIGS)) {
    const tone = 0.8 + 0.4 * rand(), shade = (t: number) => low.clone().lerp(high, t).multiplyScalar(tone * (0.55 + 0.45 * Math.min(1, t * 2)));
    const top = stem(1), flat = Math.hypot(top[0], top[2]) || 1, lit: V = [(top[0] / flat) * 0.7, 0.7, (top[2] / flat) * 0.7];
    // Two strips across each other, so it is as thick from every side.
    for (const side of [[-top[2] / flat, 0, top[0] / flat], [top[0] / flat, 0, top[2] / flat]] as V[]) g.blade(stem, 4, (t) => thick * (1 - 0.75 * t), side, shade, lit, 0);
    for (const e of ends) {
      const own = 0.2 + 0.8 * rand(), way: V = [e.to[2] - e.from[2], 0, e.from[0] - e.to[0]], w = Math.hypot(way[0], way[2]) || 1;
      const at = (t: number): V => [e.from[0] + (e.to[0] - e.from[0]) * t, e.from[1] + (e.to[1] - e.from[1]) * t, e.from[2] + (e.to[2] - e.from[2]) * t];
      g.blade(at, 1, (t) => thick * 0.42 * (1 - 0.7 * t), [way[0] / w, 0, way[2] / w], (t) => shade(0.5 + 0.5 * t), lit, own);
      if (!bare) continue;
      for (let k = 0; k < 2; k++) {
        const from = at(0.4 + 0.5 * rand()), turn = 6.3 * rand(), long = 0.09 + 0.07 * rand(), [x, z] = [Math.cos(turn), Math.sin(turn)];
        g.blade((t) => [from[0] + x * long * t * 0.7, from[1] + long * t, from[2] + z * long * t * 0.7], 1, (t) => thick * 0.3 * (1 - 0.8 * t), [-z, 0, x], () => shade(1), lit, 0.3 + 0.7 * rand());
      }
    }
  }
  return g.done();
}

/**
 * A cushion of fine upright shoots, 1 high and 1 across: heather, each shoot green below with its bells up its top, or
 * lavender, grey-green, in the summer with its spikes on long stalks.
 */
function shoots(seed: number, n: number, o: { foot: string; leaf: string[]; bells?: string[]; share?: number; from?: number; wide: number; spikes?: number }): THREE.BufferGeometry {
  const g = new Leaves(), rand = randoms(seed);
  const foot = new THREE.Color(o.foot), leaf = colours(...o.leaf), bells = colours(...(o.bells ?? o.leaf));
  const cushion = o.spikes ? 0.62 : 1;
  const shoot = (i: number, of: number, tall: number, spike: boolean) => {
    const a = i * 2.39996, out = Math.sqrt((i + 0.5) / of), own = rand();
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const h = tall * (1 - 0.55 * out * out) * (0.84 + 0.26 * rand()), low = spike ? 0.2 : 0.18 * rand();
    const at = (t: number): V => [dx * (0.3 * out + 0.2 * out * t), low + (h - low) * t, dz * (0.3 * out + 0.2 * out * t)];
    const turn = 6.3 * rand(), side: V = [Math.cos(turn), 0, Math.sin(turn)];
    const lit: V = [dx * out * 0.75, 0.75, dz * out * 0.75];
    const body = leaf[Math.floor(rand() * leaf.length)].clone().multiplyScalar(0.8 + 0.4 * rand());
    if (spike) {
      const flower = bells[Math.floor(rand() * bells.length)].clone().multiplyScalar(0.8 + 0.4 * rand());
      g.blade(at, 1, () => 0.0035, side, (t) => body.clone().multiplyScalar(0.6 + 0.4 * t), lit, own);
      for (const s of [side, [-side[2], 0, side[0]] as V]) g.blade((t) => at(0.74 + 0.3 * t), 2, (t) => (t === 0.5 ? 0.017 : 0.004), s, () => flower, lit, own);
      return;
    }
    const blooms = o.bells && rand() < (o.share ?? 1), tip = blooms ? bells[Math.floor(rand() * bells.length)].clone().multiplyScalar(0.75 + 0.5 * rand()) : body;
    const from = o.from ?? 0.5;
    const shade = (t: number) => (t <= 0 ? foot.clone().lerp(body, 0.25) : t < from ? foot.clone().lerp(body, 0.4 + 0.6 * (t / from)) : t < from + 0.02 ? body : tip);
    for (const s of [side, [-side[2], 0, side[0]] as V]) {
      g.blade((t) => at(t * from), 1, (t) => o.wide * (0.45 + 0.55 * t), s, (t) => shade(t * from), lit, own);
      g.blade((t) => at(from + (1 - from) * t), 2, (t) => (t === 0 ? o.wide : t === 1 ? 0 : o.wide * 0.85), s, (t) => (blooms ? tip.clone().multiplyScalar(0.85 + 0.25 * t) : body.clone().multiplyScalar(1 + 0.15 * t)), lit, own);
    }
  };
  for (let i = 0; i < n; i++) shoot(i, n, cushion, false);
  for (let i = 0; i < (o.spikes ?? 0); i++) shoot(i, o.spikes!, 1, true);
  return g.done();
}

/** A tuft of ornamental grass, 1 high and about 1 across: thin blades arching out and over, some stalks with a feathered head. */
function tuft(summer: boolean, plumes: boolean): THREE.BufferGeometry {
  const g = new Leaves(), rand = randoms(91);
  const foot = new THREE.Color(summer ? '#4a4f28' : '#5b4a2e'), tips = summer ? colours('#7d8f4e', '#8e9a5a', '#a09a5e') : colours('#b39a68', '#a68a58', '#c4ae80', '#97805a');
  const heads = colours('#cbb998', '#bfa988', '#d6c8ab');
  for (let i = 0; i < 130; i++) {
    const a = rand() * 6.2832, lean = 0.1 + 0.44 * rand(), h = 0.5 + 0.42 * rand(), w = 0.0035 + 0.0035 * rand(), own = rand();
    const [dx, dz] = [Math.cos(a), Math.sin(a)], tip = tips[Math.floor(rand() * tips.length)].clone().multiplyScalar(0.8 + 0.35 * rand());
    const at = (t: number): V => [dx * (0.045 + lean * t * t), h * (t * 1.18 - (0.18 + 0.5 * lean) * t * t * t), dz * (0.045 + lean * t * t)];
    g.blade(at, 3, (t) => w * (1 - 0.92 * t * t), [-dz, 0, dx], (t) => foot.clone().lerp(tip, Math.min(1, t * 1.25)).multiplyScalar(0.5 + 0.5 * t), [dx * 0.45, 0.85, dz * 0.45], own);
  }
  for (let i = 0; plumes && i < 11; i++) {
    const a = rand() * 6.2832, lean = 0.05 + 0.26 * rand(), h = 0.86 + 0.14 * rand(), [dx, dz] = [Math.cos(a), Math.sin(a)], own = rand() * 0.5;
    const head = heads[Math.floor(rand() * heads.length)].clone().multiplyScalar(0.8 + 0.3 * rand());
    const at = (t: number): V => [dx * (0.02 + lean * t * t), h * (t - 0.06 * t * t), dz * (0.02 + lean * t * t)];
    g.blade(at, 2, () => 0.0026, [-dz, 0, dx], () => tips[0], [dx * 0.4, 0.9, dz * 0.4], own);
    for (let k = 0; k < 12; k++) {
      // The head: fine hairs up both sides of the stalk's top, hanging a little.
      const p = at(0.74 + 0.02 * k), turn = k * 2.4 + rand(), long = 0.075 * Math.sin(Math.PI * (0.18 + 0.066 * k)), [x, z] = [Math.cos(turn), Math.sin(turn)];
      g.blade((t) => [p[0] + (x * 0.6 + dx * 0.5) * long * t, p[1] + long * (0.95 * t - 0.35 * t * t), p[2] + (z * 0.6 + dz * 0.5) * long * t], 1, (t) => 0.006 * (1 - 0.6 * t), [-z, 0, x], () => head, [x * 0.3, 0.9, z * 0.3], own);
    }
  }
  return g.done();
}

/**
 * A hydrangea, 1 high and about 1 across: straight stems from one foot, on each a round head of small four-leaved florets.
 * White, pink and pale blue from June to September; the heads dry on the plant to brown and stay till March, when it is cut
 * back: until its buds open it stands in fresh leaf.
 */
function hydrangea(m: number): THREE.BufferGeometry {
  const g = new Leaves(), rand = randoms(613);
  const leafy = m >= 4 && m <= 10, heads = m >= 6 || m <= 3, fresh = m >= 6 && m <= 9;
  const [low, high] = colours('#6f6048', '#a28d6b'), green = colours('#3f5a2c', '#54723a', '#6b8a48');
  const petals = fresh ? colours('#e9e6dc', '#dcc9d3', '#cdd3e6', '#e2e8d6') : colours('#8b603f', '#a37d55', '#7b5139', '#b3906a', '#95704f');
  for (let i = 0; i < 21; i++) {
    const a = i * 2.39996 + 0.4 * rand(), out = Math.sqrt((i + 0.4) / 21), h = (0.92 - 0.36 * out * out) * (0.86 + 0.16 * rand()), own = rand();
    const [dx, dz] = [Math.cos(a), Math.sin(a)], lit: V = [dx * 0.6, 0.75, dz * 0.6];
    const at = (t: number): V => [dx * (0.05 * out + 0.4 * out * t ** 1.3), h * t, dz * (0.05 * out + 0.4 * out * t ** 1.3)];
    for (const side of [[-dz, 0, dx], [dx, 0, dz]] as V[]) g.blade(at, 3, (t) => 0.0062 * (1 - 0.35 * t), side, (t) => low.clone().lerp(high, t).multiplyScalar(0.6 + 0.4 * t), lit, own * 0.4);
    for (let k = 0; leafy && k < 9; k++) {
      const p = at(0.2 + 0.08 * k), turn = a + k * 1.75 + rand(), long = 0.14 + 0.05 * rand(), [x, z] = [Math.cos(turn), Math.sin(turn)];
      const c = green[Math.floor(rand() * 3)].clone().multiplyScalar(0.7 + 0.45 * (0.2 + 0.08 * k));
      g.blade((t) => [p[0] + x * long * t, p[1] + long * (0.45 * t - 0.6 * t * t), p[2] + z * long * t], 3, (t) => 0.045 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * t)), [-z, 0, x], () => c, [x * 0.3, 0.9, z * 0.3], rand());
    }
    if (!heads) continue;
    // The head: florets all round but for its foot, each four small leaves that lie on it a little askew.
    const top = at(1), r = 0.074 + 0.026 * rand(), tone = petals[Math.floor(rand() * petals.length)], N = 44;
    for (let k = 0; k < N; k++) {
      const y = 1 - (1.62 * (k + 0.5)) / N, b = k * 2.39996 + rand(), s = Math.sqrt(1 - y * y), n: V = [Math.cos(b) * s, y, Math.sin(b) * s];
      const c: V = [top[0] + n[0] * r, top[1] + r * 0.55 + n[1] * r * 0.86, top[2] + n[2] * r];
      const u = new THREE.Vector3(-n[2], 0.3 * (rand() - 0.5), n[0] + 1e-3).normalize(), v = new THREE.Vector3(...n).cross(u).normalize();
      const turn = 1.6 * rand(), w = 0.021 + 0.007 * rand(), petal = tone.clone().lerp(petals[Math.floor(rand() * petals.length)], 0.45).multiplyScalar(0.72 + 0.3 * rand() + 0.12 * y);
      const corner = (q: number): V => {
        const [cu, cv, up] = [Math.cos(turn + q * 1.5708) * w, Math.sin(turn + q * 1.5708) * w, 0.004 * (rand() - 0.3)];
        return [c[0] + u.x * cu + v.x * cv + n[0] * up, c[1] + u.y * cu + v.y * cv + n[1] * up, c[2] + u.z * cu + v.z * cv + n[2] * up];
      };
      const [p0, p1, p2, p3] = [corner(0), corner(1), corner(2), corner(3)], edge = petal.clone().multiplyScalar(1.12);
      const face: V = [n[0] * 0.8 + dx * 0.1, n[1] * 0.8 + 0.35, n[2] * 0.8 + dz * 0.1], first = own * 0.3 + 0.7 * rand();
      g.tri([p0, p1, p2], [edge, petal, edge], face, first);
      g.tri([p0, p2, p3], [edge, edge, petal], face, first);
    }
  }
  return g.done();
}

/** What a look is drawn with: `leaves` in the sprigs of the hedges or else in the colours of its corners, `inside` the wood or the dense middle. */
export interface PlantShape { leaves: THREE.BufferGeometry | null; sprigs: boolean; inside: THREE.BufferGeometry | null }

/** The month the plants are drawn for. */
export function growing(): { soft: boolean; heath: boolean; lavender: boolean } {
  const { m } = dayNow();
  return { soft: m >= 4 && m <= 10, heath: m >= 8 || m <= 4, lavender: m >= 6 && m <= 9 };
}

/** The shapes by look; those without an entry are drawn by world/frontPlants.ts itself. */
export function plantShapes(): Partial<Record<Look, PlantShape>> {
  const { soft, heath, lavender } = growing();
  return {
    [Look.Ball]: { leaves: ball(), sprigs: true, inside: inside(0.8, 1, 17, ['#3c4524', '#343c20', '#4a4a2a', '#4b4029', '#2e3820']) },
    [Look.Evergreen]: { leaves: shrubLeaves(311, 5, 0.17), sprigs: true, inside: shrubWood(311, ['#4b3a29', '#6b5a3c'], 0.012, false) },
    [Look.Leafy]: { leaves: soft ? shrubLeaves(977, 4, 0.2) : null, sprigs: true, inside: shrubWood(977, soft ? ['#5a4632', '#7a6246'] : ['#5b2f25', '#9a4a33'], 0.0085, !soft) },
    [Look.Heather]: {
      leaves: shoots(431, 190, { foot: '#4a3826', leaf: ['#55683a', '#63703f', '#4c5f38', '#6d7444'], ...(heath ? { bells: ['#b86a94', '#c987ab', '#a4567f', '#d5a3bd'], share: 0.72 } : {}), from: 0.52, wide: 0.0115 }),
      sprigs: false, inside: inside(0.4, 0.95, 23, ['#4a3b28', '#3f4427', '#54452e', '#46502c']),
    },
    [Look.Lavender]: {
      leaves: shoots(733, 200, { foot: '#4d4636', leaf: soft ? ['#8b9a78', '#7f9070', '#97a386'] : ['#868a70', '#7a7f66', '#92917a', '#8a8068'], from: 0.55, wide: 0.0095, bells: undefined, spikes: lavender ? 62 : 0 }),
      sprigs: false, inside: inside(0.38, 0.9, 29, ['#5a523e', '#54573f', '#4c4433', '#666049']),
    },
    [Look.Grass]: { leaves: tuft(soft, true), sprigs: false, inside: null },
    [Look.Hydrangea]: { leaves: hydrangea(dayNow().m), sprigs: false, inside: null },
  };
}
