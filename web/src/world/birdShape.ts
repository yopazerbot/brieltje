import * as THREE from 'three';

/**
 * The shapes of the birds in the gardens and over the fields (world/birds.ts, world/fieldBirds.ts), made in code: a body and
 * head in one skin, a bill, eyes, a tail that fans, legs that fold away, and wings with a wrist. A bird is made level, looking
 * along +z with its feet at the origin, and every point of a wing has two places: closed on the flank and spread. The vertex
 * shader poses it (BIRD_POSE): how upright it stands, where it looks, a peck, the beat of its wings, the flare as it lands.
 */

type V3 = [number, number, number];
type Rgb = [number, number, number];
/** What is painted: which part, and where on it (body: `a` 0 at the rump to 1 at the bill, `b` 1 on top to -1 below; wing: `a` out to the tip, `b` 0 the front edge to 1 the back) */
export type Part = 'body' | 'bill' | 'eye' | 'tail' | 'wing' | 'leg';
type Paint = (part: Part, a: number, b: number) => string;

export interface Form {
  /** Against a sparrow: the whole body, how plump, the head and neck */
  size: number;
  plump: number;
  head: number;
  /** cm: how much further up and forward the head is held, on a neck of its own (a duck's) */
  neck?: [number, number];
  /** cm: length, depth and width of the bill (without one, a little less wide than deep); length, width and end of the tail (over 0 notched, under 0 its middle longest) */
  bill: [number, number, number?];
  tail: [number, number, number];
  /** cm: a wing from the shoulder to its tip, its depth, how far out the wrist is; the tip: 0 round to 1 pointed; feathers apart at the tip */
  wing: { long: number; deep: number; wrist: number; point: number; fingers: number };
  /** cm: how long the legs are; radians: how upright it stands */
  leg: number;
  upright: number;
  paint: Paint;
}

/** The body of a sparrow, level: depth along it, middle, half its width and height (cm), and how far each row goes along with the head. */
const ROWS: [number, number, number, number, number][] = [
  [-4.3, 0.42, 0.3, 0.28, 0],
  [-3.5, 0.3, 0.95, 0.85, 0],
  [-2, 0.08, 1.8, 1.7, 0],
  [-0.1, 0, 2.2, 2.15, 0],
  [1.6, 0.18, 2.1, 2.1, 0],
  [2.8, 0.65, 1.65, 1.68, 0.4],
  [3.7, 1.05, 1.5, 1.48, 1],
  [4.7, 1.2, 1.46, 1.38, 1],
  [5.55, 1.1, 1.05, 0.95, 1],
  [5.95, 0.95, 0.5, 0.5, 1],
];
const NECK = 5;

/** Where the joints of a made bird are, for the pose (m): a shoulder (x, y, z) and the wrist out from it; the neck and the hips (y, z); how upright it stands, and how far it bows for its bill to touch the ground (radians). */
export interface Joints {
  wing: [number, number, number, number];
  turns: [number, number, number, number];
  upright: number;
  bow: number;
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const ease = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/**
 * A species' shape. `fine`: for close by; otherwise a quarter of the triangles, for flocks far off. Lengths in metres.
 * Attributes: `position` and `normal` (wings closed), `color`, and `aOpen`: a wing's place when spread, or how far a point of
 * the body goes along with the head (x), or where the tail grows from (y, z); its fourth number is the part: 0 body, -1 and 1
 * the wings, 2 the tail, 3 a leg.
 */
export function birdShape(form: Form, fine: boolean): { geometry: THREE.BufferGeometry; joints: Joints } {
  const pos: number[] = [];
  const open: number[] = [];
  const rgb: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  const color = (part: Part, a: number, b: number): Rgb => {
    c.set(form.paint(part, a, b));
    return [c.r, c.g, c.b];
  };
  const put = (p: V3, o: [number, number, number, number], col: Rgb): number => {
    pos.push(p[0] / 100, p[1] / 100, p[2] / 100);
    open.push(o[3] === 1 || o[3] === -1 ? o[0] / 100 : o[0], o[1] / 100, o[2] / 100, o[3]);
    rgb.push(...col);
    return pos.length / 3 - 1;
  };
  const quad = (a: number, b: number, d: number, e: number) => index.push(a, b, d, a, d, e);

  const { size } = form;
  const middle = form.leg + 2 * size * form.plump; // the body's middle over the ground
  const rows = (fine ? ROWS : ROWS.filter((_, i) => [0, 3, 5, 7, 9].includes(i))).map(([z, y, w, h, along]) => {
    const wide = along >= 1 ? form.head : along > 0 ? (form.neck ? form.head * 0.95 : (form.head + form.plump) / 2) : form.plump;
    const neck = ROWS[NECK][0];
    const [up, ahead] = (form.neck ?? [0, 0]).map((v) => v * along);
    return { z: (along >= 1 ? neck + (z - neck) * form.head : z) * size + ahead, y: middle + y * size * (along > 0 ? form.head : 1) + up, w: w * size * wide, h: h * size * wide, along, a: (z - ROWS[0][0]) / (ROWS[ROWS.length - 1][0] - ROWS[0][0]) };
  });
  if (form.neck && fine) {
    // Two rings more on a long neck, for what is painted round it.
    const [p, q] = [rows[NECK], rows[NECK + 1]];
    const at = (k: number, a: number) => ({ z: lerp(p.z, q.z, k), y: lerp(p.y, q.y, k), w: lerp(p.w, q.w, k), h: lerp(p.h, q.h, k), along: lerp(p.along, q.along, k), a });
    rows.splice(NECK + 1, 0, at(0.45, 0.72), at(0.6, 0.76));
  }
  const [tailEnd, front] = [rows[0], rows[rows.length - 1]];

  // The skin.
  const round = fine ? 10 : 5;
  const ring = rows.map((r) => Array.from({ length: round }, (_, j) => {
    const t = ((j + 0.5) / round) * Math.PI * 2;
    const [x, y] = [Math.sin(t), Math.cos(t)];
    return put([x * r.w, r.y + y * r.h, r.z], [r.along, 0, 0, 0], color('body', r.a, y));
  }));
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < round; j++) quad(ring[i][j], ring[i + 1][j], ring[i + 1][(j + 1) % round], ring[i][(j + 1) % round]);

  // The bill, from the front of the head.
  const [long, deep, broad = 0.84 * form.bill[1]] = form.bill;
  const tip = put([0, front.y - deep * 0.32, front.z + long], [1, 0, 0, 0], color('bill', 1, 0));
  const root = ([[0, 0.5], [0.5, -0.05], [0, -0.55], [-0.5, -0.05]] as const).map(([x, y]) => put([x * broad, front.y + y * deep, front.z - 0.15 * size], [1, 0, 0, 0], color('bill', 0, y)));
  root.forEach((r, k) => index.push(r, tip, root[(k + 1) % 4]));
  if (fine) {
    const at = rows[rows.length - 3];
    const r = 0.21 * Math.sqrt(size) * form.head;
    for (const s of [-1, 1]) {
      const [y, z] = [at.y + 0.22 * at.h, at.z + 0.18 * size * form.head];
      const x = s * (at.w * 0.955 + 0.02);
      const p = [[0, r], [r, 0], [0, -r], [-r, 0]].map(([dy, dz]) => put([x, y + dy, z + dz], [1, 0, 0, 0], color('eye', 0, 0)));
      if (s > 0) quad(p[0], p[1], p[2], p[3]);
      else quad(p[3], p[2], p[1], p[0]);
    }
  }

  // The tail, its feathers' ends along an arc or a notch.
  const [length, wide, notch] = form.tail;
  const back = tailEnd.z + 0.7 * size;
  const cols = fine ? 6 : 2;
  const ends = Array.from({ length: cols + 1 }, (_, k) => {
    const u = (k / cols) * 2 - 1;
    const end = length - (notch > 0 ? notch * (1 - Math.abs(u)) : -notch * u * u);
    return [
      put([u * wide * 0.3, tailEnd.y + 0.06 * size, back], [0, tailEnd.y, back, 2], color('tail', 0, u)),
      put([u * wide * 0.44, tailEnd.y + 0.02 * size, back - end * 0.72], [0, tailEnd.y, back, 2], color('tail', 0.72, u)),
      put([u * wide * 0.5, tailEnd.y - 0.02 * size, back - end], [0, tailEnd.y, back, 2], color('tail', 1, u)),
    ];
  });
  for (let k = 0; k < cols; k++) {
    if (fine) for (let r = 0; r < 2; r++) quad(ends[k][r], ends[k + 1][r], ends[k + 1][r + 1], ends[k][r + 1]);
    else quad(ends[k][0], ends[k + 1][0], ends[k + 1][2], ends[k][2]);
  }

  // The wings: columns out from the shoulder, points from the front edge to the back.
  const { long: reach, deep: chord, wrist, point, fingers } = form.wing;
  const shoulder: V3 = [1.35 * size * form.plump, middle + 0.95 * size * form.plump, 1.5 * size];
  const w = wrist / reach;
  const hand = fine ? [0.25, 0.5, 0.75, 1] : [0.5, 1];
  const out = [0, ...(fine ? [0.5 * w] : []), w, ...hand.map((h) => w + (1 - w) * h)].map((s) => (fingers && s > w ? w + (s - w) * 0.62 : s));
  const across = fine ? [0, 0.3, 0.62, 1] : [0, 1];
  /** Where a wing's point is when spread: `s` out along it, `t` from its front edge to its back. */
  const spread = (s: number, t: number): V3 => {
    const h = Math.max(0, (s - w) / (1 - w));
    const end = lerp(-0.02, -0.6, point);
    const lead = lerp(lerp(0.4, 0.52, Math.min(1, s / w)), end, h ** lerp(3, 1.5, point));
    const trail = lerp(lerp(-0.6, -0.52, Math.min(1, s / w)), end, h ** lerp(4.5, 1.15, point));
    return [s * reach, chord * 0.1 * Math.sin(Math.PI * t) * (1 - 0.7 * s), lerp(lead, trail, t) * chord];
  };
  /** The flank's half width at a height and depth. */
  const flank = (y: number, z: number): number => {
    let i = 0;
    while (i + 2 < rows.length && rows[i + 1].z < z) i++;
    const k = Math.max(0, Math.min(1, (z - rows[i].z) / (rows[i + 1].z - rows[i].z)));
    const [my, mw, mh] = [lerp(rows[i].y, rows[i + 1].y, k), lerp(rows[i].w, rows[i + 1].w, k), lerp(rows[i].h, rows[i + 1].h, k)];
    return mw * Math.sqrt(Math.max(0, 1 - ((y - my) / mh) ** 2));
  };
  const tipBack = Math.min(tailEnd.z - 0.12 * reach, back - length * 0.35 - 0.35 * point * length); // a closed wing's tip lies on the tail
  /** The same point with the wing closed: the front edge runs low along the flank, the back edge lies up by the spine. */
  const closed = (s: number, t: number): V3 => {
    const u = s ** 0.85;
    const z = lerp(shoulder[2] + 0.75 * size, tipBack, u);
    const body = 1 - ease(0.45, 0.95, u);
    const high = 1.35 * size * form.plump * Math.min(1, (u + 0.05) / 0.22) ** 0.6 * (1 - 0.8 * u ** 1.4);
    const y = lerp(tailEnd.y + 0.32 * size, middle + 0.42 * size * form.plump, body) + (t - 0.42) * 2 * high * 0.8;
    const zz = z + (0.5 - t) * high * 0.5;
    const over = (0.26 + 0.2 * Math.sin(Math.PI * t)) * Math.sqrt(size);
    return [Math.max(lerp(0.35, 0.8, body) * size * (1 - 0.55 * t), flank(y, zz) + (u < 0.02 ? -0.12 * size : over)), y, zz];
  };
  for (const side of [-1, 1]) {
    const point3 = (s: number, t: number, o = spread(s, t), a = s): number => {
      const p = a > 0.99 ? closed(1, 0.45) : closed(s, t); // the long feathers' ends lie on one another
      return put([side * p[0], p[1], p[2]], [side * o[0], o[1], o[2], side], color('wing', a, t));
    };
    const face = (a: number, b: number, d: number, e: number) => (side > 0 ? quad(a, e, d, b) : quad(a, b, d, e));
    const grid = out.map((s) => across.map((t) => point3(s, t)));
    for (let i = 0; i + 1 < grid.length; i++) for (let j = 0; j + 1 < across.length; j++) face(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
    // A crow's or rook's long feathers stand apart at the tip like fingers.
    const from = out[out.length - 1];
    for (let k = 0; k < fingers; k++) {
      const f = fingers > 1 ? k / (fingers - 1) : 0;
      const [q0, q1] = [spread(from, f * 0.86), spread(from, Math.min(1, f * 0.86 + 0.16))];
      const turn = lerp(0.12, 1.05, f);
      const far = (1 - from) * reach * lerp(1, 0.72, f) * (k === 0 ? 0.8 : 1);
      const end: V3 = [(q0[0] + q1[0]) / 2 + Math.cos(turn) * far, q0[1], (q0[2] + q1[2]) / 2 - Math.sin(turn) * far];
      const half = chord * 0.035;
      const [a, b] = [point3(from, f * 0.86, q0, 0.9), point3(from, Math.min(1, f * 0.86 + 0.16), q1, 0.9)];
      const [d, e] = [point3(1, f, [end[0] - half * Math.sin(turn), end[1], end[2] - half * Math.cos(turn)], 1), point3(1, f, [end[0] + half * Math.sin(turn), end[1], end[2] + half * Math.cos(turn)], 1)];
      face(a, e, d, b);
    }
  }

  // The legs: from under the belly to the toes, three ahead and one behind.
  const hip: [number, number] = [middle - 1.1 * size * form.plump, -0.35 * size];
  for (const s of fine ? [-1, 1] : []) {
    const leg = color('leg', 0, 0);
    const [x, foot] = [0.85 * size * s, 0.35 * size];
    const thick = 0.1 * size ** 0.75;
    const at = (y: number, z: number, r: number) => [0, 1, 2].map((k) => put([x + r * Math.sin((k * 2 * Math.PI) / 3), y, z + r * Math.cos((k * 2 * Math.PI) / 3)], [0, 0, 0, 3], leg));
    const [top, low] = [at(hip[0], hip[1], thick * 1.8), at(0.12 * size ** 0.5, foot, thick)];
    for (let k = 0; k < 3; k++) quad(top[k], low[k], low[(k + 1) % 3], top[(k + 1) % 3]);
    for (const q of [-0.6, 0, 0.6, Math.PI]) {
      const reachTo = (q === Math.PI ? 0.75 : 1.15) * size ** 0.85;
      const [dx, dz] = [Math.sin(q), Math.cos(q)];
      const up = 0.05 * size;
      index.push(
        put([x - dz * thick, up, foot + dx * thick], [0, 0, 0, 3], leg),
        put([x + dz * thick, up, foot - dx * thick], [0, 0, 0, 3], leg),
        put([x + dx * reachTo, up * 0.6, foot + dz * reachTo], [0, 0, 0, 3], leg),
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setAttribute('aOpen', new THREE.Float32BufferAttribute(open, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const neck = rows[rows.findIndex((r) => r.along > 0)];
  const m = (cm: number) => cm / 100;
  /** How high the bill's tip comes when it bows by `a` (as BIRD_POSE turns it: the head about the neck, all of it about the hips). */
  const bill = (a: number): number => {
    const tip2 = ([y, z]: number[], [cy, cz]: number[], by: number) => [cy + (y - cy) * Math.cos(by) - (z - cz) * Math.sin(by), cz + (y - cy) * Math.sin(by) + (z - cz) * Math.cos(by)];
    return tip2(tip2([front.y - deep * 0.32, front.z + long], [neck.y, neck.z], form.upright + 0.5 * a), hip, a - form.upright)[0];
  };
  let [bow, more] = [0.8, 0.8];
  for (let k = 0; k < 12; k++) bow += (more /= 2) * (bill(bow) > 0.3 ? 1 : -1);
  return { geometry, joints: { wing: [m(shoulder[0]), m(shoulder[1]), m(shoulder[2]), m(wrist)], turns: [m(neck.y), m(neck.z), m(hip[0]), m(hip[1])], upright: form.upright, bow } };
}

/**
 * The pose, for a vertex shader. `birdPose` takes a point (way 1) or a normal (way 0) of a bird as it was made, its `aOpen`, its
 * joints (Joints), and `fly`: how far the wings are out (0 closed, 1 spread), where the beat is (in
 * turns: 0 the wings up, a quarter level and coming down, 0.5 down), how hard it brakes to land, and how far it bows to
 * the ground (radians); `strong`: how deep it beats (0: it glides); `look`: which way it turns its head (radians).
 *
 * On the way down a wing is flat and stiff; on the way up it folds at the wrist and the hand trails behind, bent back, as real
 * wings do. Written with single numbers only, so the test can run it as it stands (world/birdShape.test.mjs).
 */
export const BIRD_POSE = /* glsl */ `
vec3 birdTip(vec3 p, float y, float z, float a) { // nose down by a, about the axis across it at (y, z)
  float c = cos(a);
  float s = sin(a);
  return vec3(p.x, y + (p.y - y) * c - (p.z - z) * s, z + (p.y - y) * s + (p.z - z) * c);
}
vec3 birdPose(vec3 p, vec4 made, vec4 wing, vec4 turns, float upright, vec4 fly, float strong, float look, float way) {
  if (made.w > 2.5) { // the legs, drawn up under the tail
    float close = 1.0 - 0.55 * fly.x * way;
    return birdTip(vec3(p.x * close, mix(turns.z, p.y, close), mix(turns.w, p.z, close)), turns.z * way, turns.w * way, 1.35 * fly.x);
  }
  if (made.w > 1.5) { // the tail: it fans and drops as the bird brakes
    p = birdTip(vec3(p.x * (1.0 + (1.5 * fly.z + 0.3 * fly.x) * way), p.y, p.z), made.y * way, made.z * way, 0.4 * upright * (1.0 - fly.x) - 0.5 * fly.z);
  } else if (abs(made.w) > 0.5) {
    float side = made.w;
    float turn = 6.2832 * fly.y;
    float rise = strong * smoothstep(0.0, 0.75, -sin(turn));
    float arm = 0.1 + strong * (0.62 + 0.3 * fly.z) * cos(turn);
    float bent = arm + mix(0.07, -0.95, rise);
    float back = mix(0.06, 0.75, rise);
    float x = made.x * side;
    float hand = step(wing.w + 0.0001, x);
    float ca = cos(arm);
    float sa = sin(arm);
    float cb = cos(bent);
    float sb = sin(bent);
    vec3 o;
    if (way > 0.5) {
      float hx = (x - wing.w) * cos(back) + made.z * sin(back);
      float hz = made.z * cos(back) - (x - wing.w) * sin(back);
      o = hand > 0.5 ? vec3(wing.w * ca + hx * cb - made.y * sb, wing.w * sa + hx * sb + made.y * cb, hz) : vec3(x * ca - made.y * sa, x * sa + made.y * ca, made.z);
      o = vec3((o.x + wing.x) * side, o.y + wing.y, o.z + wing.z);
    } else {
      o = vec3(-side * mix(sa, sb, hand), mix(ca, cb, hand), 0.0);
    }
    p = vec3(mix(p.x, o.x, fly.x), mix(p.y, o.y, fly.x), mix(p.z, o.z, fly.x));
  } else if (made.x > 0.0) { // the head turns, and stays level however the body stands
    float a = look * made.x * (1.0 - fly.x);
    float dz = p.z - turns.y * way;
    p = vec3(p.x * cos(a) + dz * sin(a), p.y, turns.y * way + dz * cos(a) - p.x * sin(a));
    p = birdTip(p, turns.x * way, turns.y * way, made.x * (upright * (1.0 - fly.x) + 0.5 * fly.z + 0.5 * fly.w));
  }
  return birdTip(p, turns.z * way, turns.w * way, fly.w - upright * (1.0 - fly.x) - 0.6 * fly.z);
}`;
