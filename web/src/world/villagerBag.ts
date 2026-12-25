import * as THREE from 'three';

/**
 * A man's shoulder bag (world/villagers.ts), made anew over the points and triangles of the one in the files, never more of
 * them. That one hung at his side, where the arm swings (tools/villagers.py), on the photoreal men crumpled round the sleeve,
 * with half a strap that ended in the air. This one lies behind the right hip, and its strap goes from there over the left
 * shoulder and the chest and back, laid on what he wears and moving with it. Once, as a figure comes in.
 */
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type V = THREE.Vector3;
/** A figure's points: `what` their colour and 16 times their group, `joint` and `weight` four bones to each, `sky` how much sky they see */
export interface Shape { position: Attr; normal: Attr; what: Attr; joint: Attr; weight: Attr; sky?: Attr }
interface Hit { at: V; joint: number[]; weight: number[] }

const GROUP = 2, ACC = 5, METAL = 11;
/** The bag's size and how high its top is (m); how far round from his side it lies (rad), and its strap's width */
const SIZE = { wide: 0.22, deep: 0.075, low: 0.9, top: 1.11 }, ROUND = 1.52, STRAP = 0.036;
/** The strap's way: from inside the body (m) outwards, first behind the bag, up the back, over the left shoulder, down the chest, round the right side and behind the bag again */
const WAY = [
  [0.05, 1.06, -0.02, 0, 0, -1], [0.06, 1.2, -0.02, 0, 0, -1], [0.08, 1.37, -0.01, 0.1, 0.5, -0.87], [0.085, 1.4, 0, 0.12, 1, 0], [0.065, 1.37, 0.01, 0, 0.5, 0.87],
  [-0.01, 1.26, 0.02, -0.05, 0, 1], [-0.07, 1.17, 0.02, -0.4, 0, 0.92], [-0.07, 1.11, 0, -1, 0, 0], [-0.05, 1.07, -0.01, -0.7, 0, -0.71],
];
const TRUNK = /^(Hips|Spine|Chest|Neck|Clavicle[LR]|UpperLeg[LR])$/;

const v = (x = 0, y = 0, z = 0): V => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);

/** What is worn on the trunk, to feel for from the inside: `names` the bones `joint` counts by. */
function trunkOf(s: Shape, index: THREE.BufferAttribute, names: readonly string[]) {
  const on = names.map((n) => TRUNK.test(n)), count = s.position.count, worn = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const u = s.what.getX(i);
    if (s.position.getY(i) < 0.85 || (u > 15.99 && (u < 30.5 || u > 31.5))) continue;
    let w = 0;
    for (let c = 0; c < 4; c++) if (on[s.joint.getComponent(i, c)]) w += s.weight.getComponent(i, c);
    worn[i] = w > 0.3 ? 1 : 0;
  }
  // A triangle's points, and a ball round it to pass most of them by.
  const faces: [number, number, number][] = [], balls: number[] = [], o = v(), h = v(), q = v(), a = v(), e = v(), f = v();
  for (let t = 0; t < index.count; t += 3) {
    const i = index.getX(t), j = index.getX(t + 1), k = index.getX(t + 2);
    if (!worn[i] || !worn[j] || !worn[k]) continue;
    a.fromBufferAttribute(s.position, i), e.fromBufferAttribute(s.position, j), f.fromBufferAttribute(s.position, k);
    o.copy(a).add(e).add(f).divideScalar(3);
    faces.push([i, j, k]), balls.push(o.x, o.y, o.z, Math.max(o.distanceTo(a), o.distanceTo(e), o.distanceTo(f)));
  }
  /** The outermost of it from `from` along `way`, and the bones that move it there. */
  return (from: V, way: V): Hit | null => {
    let far = 0, best: Hit | null = null;
    for (let n = 0; n < faces.length; n++) {
      const x0 = balls[n * 4] - from.x, y0 = balls[n * 4 + 1] - from.y, z0 = balls[n * 4 + 2] - from.z, r = balls[n * 4 + 3], along = x0 * way.x + y0 * way.y + z0 * way.z;
      if (along + r < far || x0 * x0 + y0 * y0 + z0 * z0 - along * along > r * r) continue;
      const p = faces[n];
      a.fromBufferAttribute(s.position, p[0]), e.fromBufferAttribute(s.position, p[1]).sub(a), f.fromBufferAttribute(s.position, p[2]).sub(a);
      h.crossVectors(way, f);
      const det = e.dot(h);
      if (Math.abs(det) < 1e-12) continue;
      o.subVectors(from, a);
      const x = o.dot(h) / det, y = way.dot(q.crossVectors(o, e)) / det, d = f.dot(q) / det;
      if (x < -1e-4 || y < -1e-4 || x + y > 1.0001 || d < far || d > 0.4) continue;
      const much = new Map<number, number>();
      [1 - x - y, x, y].forEach((w, k) => { for (let c = 0; c < 4; c++) { const j = s.joint.getComponent(p[k], c); much.set(j, (much.get(j) ?? 0) + w * s.weight.getComponent(p[k], c)); } });
      const most = [...much].sort((m, n) => n[1] - m[1]).slice(0, 4), all = most.reduce((m, [, w]) => m + w, 0);
      far = d;
      best = { at: from.clone().addScaledVector(way, d), joint: [0, 1, 2, 3].map((c) => most[c]?.[0] ?? 0), weight: [0, 1, 2, 3].map((c) => (most[c]?.[1] ?? 0) / all) };
    }
    return best;
  };
}

/** Both edges of the strap on what he wears: `n` places along it, each `lift` off, and the way outwards there. */
function strapOn(feel: (from: V, way: V) => Hit | null, n: number, lift: number): { edges: [V, V]; out: V; hit: Hit }[] {
  const M = 36, path = (k: number) => new THREE.CatmullRomCurve3(WAY.map((w) => v(w[k], w[k + 1], w[k + 2])));
  const from = path(0).getPoints(M), way = path(3).getPoints(M).map((d) => d.normalize());
  let last = 0.12;
  const hits = from.map((f, i): Hit => feel(f, way[i]) ?? { at: f.clone().addScaledVector(way[i], last), joint: [0, 0, 0, 0], weight: [1, 0, 0, 0] });
  const [one, other, core] = [-0.5, 0.5, 0].map((side) => hits.map((h, i) => {
    const along = v().subVectors(hits[Math.min(M, i + 1)].at, hits[Math.max(0, i - 1)].at).normalize(), over = v().crossVectors(along, way[i]).normalize().multiplyScalar(STRAP * side);
    const at = feel(from[i].clone().add(over), way[i])?.at ?? h.at.clone().add(over);
    return at.addScaledVector(way[i], lift);
  })), line = [one, other];
  const mid = v();
  core.forEach((p, i) => { // nor may a fold come through its middle
    const more = mid.addVectors(one[i], other[i]).multiplyScalar(-0.5).add(p).dot(way[i]);
    if (more > 0) line.forEach((l) => l[i].addScaledVector(way[i], more));
  });
  // It is pulled tight: over a hollow it goes straight.
  for (let t = 0; t < 60; t++) for (const l of line) for (let i = 1; i < M; i++) {
    mid.addVectors(l[i - 1], l[i + 1]).multiplyScalar(0.5).sub(l[i]);
    if (mid.dot(way[i]) > 0) l[i].add(mid);
  }
  const long = [0];
  for (let i = 1; i <= M; i++) long.push(long[i - 1] + line[0][i].distanceTo(line[0][i - 1]) + line[1][i].distanceTo(line[1][i - 1]));
  const step = long[M] / (n - 1), rings = Array.from({ length: n }, (_, k) => {
    const i = Math.max(1, long.findIndex((d) => d >= k * step - 1e-9)), u = (k * step - long[i - 1]) / (long[i] - long[i - 1]);
    return { edges: line.map((l) => l[i - 1].clone().lerp(l[i], u)) as [V, V], out: way[i - 1].clone().lerp(way[i], u).normalize(), hit: hits[u > 0.5 ? i : i - 1] };
  });
  // From ring to ring it is straight: both ends up by what would come through between them.
  const low = rings.map(() => 0);
  long.forEach((d, i) => {
    const k = Math.min(n - 2, Math.floor(d / step)), u = d / step - k;
    line.forEach((l, e) => {
      const more = mid.copy(rings[k].edges[e]).lerp(rings[k + 1].edges[e], u).sub(l[i]).dot(way[i]);
      if (more < 0) (low[k] = Math.min(low[k], more)), (low[k + 1] = Math.min(low[k + 1], more));
    });
  });
  rings.forEach((r, k) => r.edges.forEach((p) => p.addScaledVector(r.out, -low[k])));
  return rings;
}

/** `s`: his points, `index` his triangles; `names`: the bones that `s.joint` counts by. */
export function shoulderBag(s: Shape, index: THREE.BufferAttribute, names: readonly string[]): void {
  const mine: number[] = [], own: number[] = [], isMine = (i: number) => { const u = s.what.getX(i); return Math.floor(u / 16) === GROUP; };
  for (let i = 0; i < s.position.count; i++) if (isMine(i)) mine.push(i);
  for (let t = 0; t < index.count; t += 3) if (isMine(index.getX(t))) own.push(t);
  if (mine.length < 24) return;
  const rich = mine.length > 200, feel = trunkOf(s, index, names), hips = names.indexOf('Hips'), colour = s.what.getX(mine[0]) - (Math.floor(s.what.getX(mine[0])) % 16);
  const points: { at: V; out: V; slot: number; joint: number[]; weight: number[]; sky: number }[] = [], tris: number[] = [];
  /** A sheet of points, row by row, that looks to where `out` says. */
  const sheet = (grid: V[][], out: (r: number, c: number) => V, bones: (r: number) => Pick<Hit, 'joint' | 'weight'>, slot: number, sky: number) => {
    const first = points.length, wide = grid[0].length, a = v(), b = v();
    grid.forEach((row, r) => row.forEach((at) => points.push({ ...bones(r), at, out: v(), slot, sky })));
    for (let r = 0; r + 1 < grid.length; r++) for (let c = 0; c + 1 < wide; c++) {
      const [p, q, m, n] = [r * wide + c, r * wide + c + 1, (r + 1) * wide + c, (r + 1) * wide + c + 1].map((k) => k + first);
      for (const t of [[p, q, n], [p, n, m]]) {
        a.subVectors(points[t[1]].at, points[t[0]].at).cross(b.subVectors(points[t[2]].at, points[t[0]].at));
        if (a.lengthSq() < 1e-16) continue;
        if (a.dot(out(r, c)) < 0) a.negate(), t.reverse();
        t.forEach((k) => points[k].out.add(a));
        tris.push(...t);
      }
    }
  };
  // The bag, as deep in as what he wears lets it: `at` across (to his left), out from him, and up.
  const n = v(-Math.cos(ROUND), 0, -Math.sin(ROUND)), across = v(Math.sin(ROUND), 0, -Math.cos(ROUND)), on = { joint: [hips, hips, hips, hips], weight: [1, 0, 0, 0] };
  let near = 0;
  for (const y of [0.94, 1, 1.06]) for (const x of [-0.1, 0, 0.1]) near = Math.max(near, feel(v(0, y, 0).addScaledVector(across, x), n)?.at.dot(n) ?? 0);
  const at = (x: number, d: number, y: number) => v(0, y, 0).addScaledVector(across, x).addScaledVector(n, near - 0.008 + d), { deep, low, top } = SIZE, half = SIZE.wide / 2, middle = at(0, deep / 2, (low + top) / 2);
  const box = (grid: V[][], sky: number, slot = ACC) => sheet(grid, (r, c) => grid[r][c].clone().add(grid[r + 1][c + 1]).multiplyScalar(0.5).sub(middle), () => on, slot, sky);
  if (rich) {
    const ring = (x: number, d: number, y: number) => [[-half, 0], [-half, 0.66], [-half * 0.84, 1], [half * 0.84, 1], [half, 0.66], [half, 0]].map(([a, b]) => at(a * x, b * d * deep, y));
    const [b0, b1, b2, b3] = [ring(0.93, 0.78, low), ring(1, 1, low + 0.02), ring(0.98, 0.9, top - 0.025), ring(0.93, 0.7, top)], cap = (r: V[]) => [r.slice(0, 3), [r[5], r[4], r[3]]].map((l) => l.map((p) => p.clone()));
    box([b0, b1, b2, b3], 0.85);
    box(cap(b0), 0.35), box(cap(b3), 0.9);
    // The flap over it, and a clip.
    const fold = [[0, top + 0.004, 0.9], [0.62, top + 0.004, 0.95], [0.97, top - 0.022, 1], [1.07, top - 0.13, 1], [0.98, top - 0.132, 1]];
    box(fold.map(([d, y, x]) => [-half * 0.95, -half * 0.8, half * 0.8, half * 0.95].map((a, c) => at(a * x, (c % 3 ? d : d * 0.78) * deep, y))), 0.9);
    box([[-0.02, top - 0.105], [-0.02, top - 0.15]].map(([x, y]) => [at(x, deep * 1.1, y), at(-x, deep * 1.1, y)]), 0.9, METAL);
  } else {
    const [a, b] = [low, top].map((y) => [at(-half, 0, y), at(-half * 0.95, deep, y), at(half * 0.95, deep, y), at(half, 0, y)]);
    box([a, b], 0.85);
    const first = points.length - 8;
    tris.push(...[4, 7, 6, 4, 6, 5, 0, 1, 2, 0, 2, 3].map((k) => first + k));
  }
  // And its strap.
  const width = rich ? 4 : 2, rings = Math.min(rich ? 40 : 24, Math.floor((mine.length - points.length - (rich ? 4 : 0)) / width), Math.floor((own.length - tris.length / 3 - (rich ? 2 : 0)) / (width - 1) / 2) + 1);
  const strap = strapOn(feel, rings, 0.005), hold = (r: number) => strap[r].hit;
  sheet(strap.map(({ edges: [a, b], out }) => (rich ? [a.clone().addScaledVector(out, -0.006), a, b, b.clone().addScaledVector(out, -0.006)] : [a, b])), (r, c) => (rich && c !== 1 ? v().subVectors(strap[r].edges[c >> 1], strap[r].edges[1 - (c >> 1)]) : strap[r].out), hold, ACC, 0.85);
  if (rich) {
    const k = Math.round(rings * 0.62), over = (r: number) => strap[r].edges.map((p, e) => p.clone().lerp(strap[r].edges[1 - e], -0.12).addScaledVector(strap[r].out, 0.003));
    sheet([over(k), over(k + 1)], () => strap[k].out, () => strap[k].hit, METAL, 0.9);
  }
  // Over the old one: what is left of that lies in one place.
  mine.forEach((i, k) => {
    const p = points[Math.min(k, points.length - 1)], out = p.out.lengthSq() > 0 ? p.out.clone().normalize() : UP;
    s.position.setXYZ(i, p.at.x, p.at.y, p.at.z);
    s.normal.setXYZ(i, out.x, out.y, out.z);
    s.what.setX(i, colour + p.slot);
    s.sky?.setX(i, p.sky);
    p.joint.forEach((j, c) => { s.joint.setComponent(i, c, j), s.weight.setComponent(i, c, p.weight[c]); });
  });
  own.forEach((t, k) => [0, 1, 2].forEach((c) => index.setX(t + c, mine[k * 3 < tris.length ? tris[k * 3 + c] : 0])));
}
