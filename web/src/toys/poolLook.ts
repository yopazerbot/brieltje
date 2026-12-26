import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALLS, CORNER, HALF, HOLES, MIDDLE, R } from '../../shared/pool.mjs';

/**
 * How the pool table in the church café looks while you are near it (toys/pool.ts): the bed with its six holes, the rubber
 * cushions cut open at the pockets as the balls meet them (shared/pool.mjs WALLS), the oak rails, the balls and a cue. All
 * of it is lit by the long lamp over the table, worked out per pixel here (LAMP): its light on the cloth, the balls'
 * soft shadows in it, and the lamp itself mirrored in every ball. No light of three's is added for it: that would make
 * every shader in the village anew.
 *
 * In metres round the bed's middle, on the cloth: x along the table, y up, z across.
 */

const [L, W] = HALF;
/** The cushions' depth, the rails' outer edge and top, how far down the pockets go (m) */
const DEEP = 0.04;
const OUTER = [1.12, 0.635] as const;
const TOP = 0.052;
const DOWN = 0.095;
/** The cushion's nose over the cloth: at the balls' upper half, as it should be */
const NOSE = 0.036;
const CLOTH = '#3b5f49';
/** The balls' colours, as they lie in the rack: the white, then plain ones, the black one and the striped ones */
const PAINT = ['#f2ead8', '#e8b21c', '#1f4fa8', '#c23a2b', '#5b3a86', '#e07a26', '#1f7a48', '#7d2430', '#17171a', '#e8b21c', '#1f4fa8', '#c23a2b', '#5b3a86', '#e07a26', '#1f7a48', '#7d2430'];
/** Which ball lies where in the rack: the black one in its middle, plain and striped ones mixed */
export const ORDER = [0, 1, 10, 3, 13, 8, 6, 7, 12, 4, 9, 11, 2, 15, 5, 14];
const IVORY = '#f2ead8';

/** The lamp over it: half as long and wide, over the cloth, its light. */
const LAMP = { x: 0.68, z: 0.11, y: 1.09, light: new THREE.Color(1, 0.84, 0.6) };

/** Shared by all that is lit by the lamp: from the world to the table, the eye there, the balls, how bright the lamp is, and how much of the light round it the table gets, in the room's own hue. */
export interface Lit {
  from: { value: THREE.Matrix4 };
  eye: { value: THREE.Vector3 };
  balls: { value: THREE.Vector3[] };
  lamp: { value: number };
  room: { value: THREE.Color };
}
export const lit = (): Lit => ({
  from: { value: new THREE.Matrix4() },
  eye: { value: new THREE.Vector3() },
  balls: { value: Array.from({ length: BALLS + 1 }, () => new THREE.Vector3(9, 9, 0)) },
  lamp: { value: 1 },
  room: { value: new THREE.Color(1, 1, 1) },
});

const n = (v: number): string => v.toFixed(4);

/** `m` lit by the lamp too. `cloth`: with the balls' shadows; `gloss`: how much of the lamp it mirrors (0 to 1), `soft`: how blurred (m at the lamp). */
function underLamp<T extends THREE.MeshStandardMaterial>(m: T, u: Lit, o: { cloth?: boolean; gloss: number; soft: number }): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { poolFrom: u.from, poolEye: u.eye, poolBall: u.balls, poolLamp: u.lamp, poolRoom: u.room, poolGloss: { value: Number(n(o.gloss * 9)) } });
    s.uniforms.poolSoft = { value: new THREE.Vector4(...[LAMP.x - o.soft, LAMP.x + o.soft, LAMP.z - o.soft, LAMP.z + o.soft].map((v) => Number(n(v)))) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 poolFrom;\nvarying vec3 vPoolP;\nvarying vec3 vPoolN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPoolP = (poolFrom * modelMatrix * vec4(transformed, 1.0)).xyz;\nvPoolN = mat3(poolFrom) * mat3(modelMatrix) * objectNormal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 poolEye;
uniform vec3 poolBall[${BALLS + 1}];
uniform float poolLamp;
uniform vec4 poolSoft; // the mirrored lamp's edges, along and across
uniform float poolGloss;
uniform vec3 poolRoom;
varying vec3 vPoolP;
varying vec3 vPoolN;
${o.cloth ? `float poolHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float poolGrain(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(poolHash(i), poolHash(i + vec2(1.0, 0.0)), f.x), mix(poolHash(i + vec2(0.0, 1.0)), poolHash(i + vec2(1.0, 1.0)), f.x), f.y);
}` : ''}
/** The lamp's light at p on a surface facing n: five points along it, each hidden by the balls between. */
float poolLight(vec3 p, vec3 n) {
  float e = 0.0;
  for (int i = 0; i < 5; i++) {
    vec3 l = vec3(${n(-LAMP.x * 0.84)} + ${n(LAMP.x * 0.42)} * float(i), ${n(LAMP.y)}, 0.0) - p;
    float d2 = dot(l, l);
    l *= inversesqrt(d2);
    float s = 1.0;
    ${o.cloth ? `for (int k = 0; k < ${BALLS + 1}; k++) {
      vec3 c = vec3(poolBall[k].x, poolBall[k].z, poolBall[k].y) - p;
      float t = dot(c, l);
      if (t > 0.0 && t < 0.3) {
        vec3 o = c - l * t;
        s *= smoothstep(${n(R * 0.6)}, ${n(R * 1.22)}, length(o));
      }
    }` : ''}
    e += s * max(0.0, dot(n, l)) * l.y / d2;
  }
  return e * 0.2;
}
`)
      .replace('#include <opaque_fragment>', `{
  vec3 pn = normalize(vPoolN);
  vec3 pv = normalize(poolEye - vPoolP);
  vec3 lampC = vec3(${n(LAMP.light.r)}, ${n(LAMP.light.g)}, ${n(LAMP.light.b)}) * poolLamp;
  float e = poolLight(vPoolP, pn);
  // From below, what the cloth throws back; near it a ball is darker.
  float up = 0.5 - 0.5 * pn.y;
  vec3 back = vec3(0.012, 0.09, 0.04) * up * ${o.cloth ? '0.0' : '1.6'};
  float near = 1.0;
  ${o.cloth ? `for (int k = 0; k < ${BALLS + 1}; k++) {
    vec3 c = vec3(poolBall[k].x, poolBall[k].z, poolBall[k].y) - vPoolP;
    float d2 = max(dot(c, c), 1e-5);
    near *= 1.0 - clamp(${n(R * R)} / d2 * max(0.0, c.y) * inversesqrt(d2), 0.0, 0.92);
  }
  // In under the cushions.
  vec2 edge = vec2(${n(L + DEEP)}, ${n(W + DEEP)}) - abs(vPoolP.xz);
  near *= mix(0.45, 1.0, smoothstep(0.0, 0.075, min(edge.x, edge.y)));` : 'near = mix(0.45, 1.0, smoothstep(-1.0, 0.4, pn.y));'}
  ${o.cloth ? `// The cloth's fibres, a millimetre each; gone before they would shimmer.
  vec2 fq = vPoolP.xz * vec2(420.0, 1100.0);
  float fw = max(fwidth(fq.x), fwidth(fq.y));
  float fibre = poolGrain(fq) * 0.6 + poolGrain(fq * vec2(0.31, 0.5) + 7.3) * 0.4 - 0.5;
  near *= 1.0 + fibre * 0.26 * (1.0 - smoothstep(0.6, 2.2, fw));` : ''}
  outgoingLight *= near * poolRoom;
  outgoingLight += near * diffuseColor.rgb * (lampC * e * 0.85 + lampC * back);
  vec3 r = reflect(-pv, pn);
  if (r.y > 0.05) {
    vec2 q = abs(vPoolP.xz + r.xz * ((${n(LAMP.y)} - vPoolP.y) / r.y));
    float seen = (1.0 - smoothstep(poolSoft.x, poolSoft.y, q.x)) * (1.0 - smoothstep(poolSoft.z, poolSoft.w, q.y));
    float f = 0.045 + 0.955 * pow(1.0 - max(0.0, dot(pn, pv)), 5.0);
    outgoingLight += lampC * seen * f * poolGloss;
  }
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `pool ${o.cloth ? 1 : 0}`;
  return m;
}

/** The bed's cloth seen from above: brushed one way, and the wear where every game begins. (Its fibres are in the shader.) */
function clothPicture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [1024, 512];
  const g = c.getContext('2d')!;
  g.fillStyle = CLOTH;
  g.fillRect(0, 0, 1024, 512);
  let s = 77;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() < 0.5 ? `rgba(255,255,235,${0.006 + rnd() * 0.014})` : `rgba(0,30,12,${0.008 + rnd() * 0.02})`;
    g.fillRect(rnd() * 1024, rnd() * 512, 3 + rnd() * 14, 1 + rnd() * 3);
  }
  // Chalk from the hands and the cues, and the white's way to the rack a little paler.
  const at = (x: number, z: number): [number, number] => [512 + (x / (L + DEEP)) * 512, 256 + (z / (W + DEEP)) * 256];
  const smudge = (x: number, z: number, r: number, a: number) => {
    const [px, py] = at(x, z);
    const q = g.createRadialGradient(px, py, 0, px, py, r);
    q.addColorStop(0, `rgba(210,232,220,${a})`);
    q.addColorStop(1, 'rgba(210,232,220,0)');
    g.fillStyle = q;
    g.fillRect(px - r, py - r, r * 2, r * 2);
  };
  smudge(-0.55, 0, 54, 0.12);
  smudge(0.56, 0, 60, 0.1);
  // Round both spots: dabs of chalk, a hand's wipe through them, and the small pale dents of the balls that lay there.
  for (const [x, r] of [[-0.55, 0.075], [0.5, 0.06]]) {
    for (let i = 0; i < 70; i++) {
      const a = rnd() * 6.283, d = r * Math.sqrt(rnd()) * (0.3 + rnd()), [px, py] = at(x + Math.cos(a) * d, Math.sin(a) * d);
      g.fillStyle = `rgba(206,226,222,${0.08 + rnd() * 0.2})`;
      g.beginPath();
      g.ellipse(px, py, 0.7 + rnd() * 2.6, 0.5 + rnd() * 1.1, rnd() * 3.1, 0, 7);
      g.fill();
    }
  }
  g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const [px, py] = at(-0.57 + rnd() * 0.05, (rnd() - 0.5) * 0.09), bend = (rnd() - 0.5) * 16;
    g.strokeStyle = `rgba(200,222,214,${0.05 + rnd() * 0.08})`;
    g.lineWidth = 3 + rnd() * 5;
    g.beginPath();
    g.moveTo(px, py);
    g.quadraticCurveTo(px + 14, py + bend, px + 26 + rnd() * 16, py + bend * 0.6);
    g.stroke();
  }
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i <= row; i++) {
      for (let k = 0; k < 3; k++) {
        const [px, py] = at(0.5 + row * 0.0487 + (rnd() - 0.5) * 0.006, (i - row / 2) * 0.0562 + (rnd() - 0.5) * 0.006);
        g.fillStyle = `rgba(214,230,220,${0.1 + rnd() * 0.14})`;
        g.beginPath();
        g.arc(px, py, 1 + rnd() * 0.8, 0, 7);
        g.fill();
      }
    }
  }
  for (let i = 0; i < 12; i++) { // where the white went off, hard
    const [ax, ay] = at(-0.55 + rnd() * 0.05, (rnd() - 0.5) * 0.05), [bx, by] = at(-0.42 + rnd() * 0.5, (rnd() - 0.5) * 0.1);
    g.strokeStyle = `rgba(210,226,216,${0.03 + rnd() * 0.05})`;
    g.lineWidth = 0.8 + rnd();
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
  }
  for (let i = 0; i < 16; i++) smudge(-0.55 + rnd() * 1.05, (rnd() - 0.5) * 0.1, 14 + rnd() * 14, 0.03);
  for (let i = 0; i < 26; i++) smudge((rnd() - 0.5) * 1.8, (rnd() - 0.5) * 0.86, 4 + rnd() * 9, 0.03 + rnd() * 0.05);
  g.fillStyle = 'rgba(20,26,22,.75)'; // the rack's spot
  g.beginPath();
  g.arc(...at(0.5, 0), 3.2, 0, 7);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Points along the circle of a hole, from angle a to b (rad). */
const arc = (x: number, z: number, r: number, a: number, b: number, k = 10): THREE.Vector2[] =>
  Array.from({ length: k + 1 }, (_, i) => new THREE.Vector2(x + Math.cos(a + ((b - a) * i) / k) * r, z + Math.sin(a + ((b - a) * i) / k) * r));

/** The field's edge at `X`, `Z` from the middle with the six holes `r` m wider bitten out of it (`out` 1) or let into what is round it (-1). */
function outline(X: number, Z: number, wider: number, out: 1 | -1): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  const hole = (sx: number, sz: number): [number, number, number] => {
    const [x, z, r] = HOLES.find(([hx, hz]) => Math.sign(hx) === sx && Math.sign(hz) === sz)!;
    return [x, z, r + wider];
  };
  // Round: along the far side to the right, down the right one, back along the near one, up the left one.
  const corner = (sx: number, sz: number, fromX: boolean) => {
    const [x, z, r] = hole(sx, sz);
    const onZ = Math.sqrt(Math.max(0, r * r - (Z - Math.abs(z)) ** 2)); // where the circle meets the long side
    const onX = Math.sqrt(Math.max(0, r * r - (X - Math.abs(x)) ** 2)); // and the short one
    const a = Math.atan2(sz * (Z - Math.abs(z)), -sx * onZ);
    const b = Math.atan2(-sz * onX, sx * (X - Math.abs(x)));
    let [p, q] = fromX ? [a, b] : [b, a];
    // The inner way round (over the field) for a bite, the outer one for what is round it.
    const inner = Math.atan2(-sz, -sx);
    const mid = (p0: number, q0: number) => Math.atan2(Math.sin((p0 + q0) / 2), Math.cos((p0 + q0) / 2));
    const near = (u: number, v: number) => Math.cos(u - v) > 0;
    while (q - p > Math.PI * 2) q -= Math.PI * 2;
    for (const add of [0, Math.PI * 2, -Math.PI * 2]) if (Math.abs(q + add - p) < Math.PI * 2 && near(mid(p, q + add), inner) === (out === 1)) {
      q += add;
      break;
    }
    pts.push(...arc(x, z, r, p, q));
  };
  const middle = (sz: number, dir: number) => {
    const [x, z, r] = hole(0, sz);
    const dz = Z - Math.abs(z);
    const on = Math.sqrt(Math.max(0, r * r - dz * dz));
    const a = Math.atan2(sz * dz, -dir * on);
    let b = Math.atan2(sz * dz, dir * on);
    const inner = -sz * (Math.PI / 2);
    for (const add of [0, Math.PI * 2, -Math.PI * 2]) if (Math.abs(b + add - a) < Math.PI * 2 && Math.cos((a + b + add) / 2 - inner) > 0 === (out === 1)) {
      b += add;
      break;
    }
    pts.push(...arc(x, z, r, a, b));
  };
  corner(-1, -1, false);
  middle(-1, 1);
  corner(1, -1, true);
  corner(1, 1, false);
  middle(1, -1);
  corner(-1, 1, true);
  return pts;
}

/** A flat shape in (x, z) laid on the table at height y, `deep` down from there. */
function slab(shape: THREE.Shape, y: number, deep: number, bevel = 0): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 8 });
  return g.rotateX(Math.PI / 2).translate(0, y - bevel, 0); // the shape's y becomes z, its depth goes down
}

/** One cushion from (x0) to (x1) along x, its nose at z 0 facing -z, its ends cut back by `c0` and `c1` m per m of depth. */
function cushion(x0: number, x1: number, c0: number, c1: number): THREE.BufferGeometry {
  // The rubber's section, from under the nose up and over to the rail: [depth, height].
  const line: [number, number][] = [[DEEP, 0], [0.021, 0.002], [0.004, NOSE - 0.0095], [0, NOSE - 0.004], [0.0004, NOSE + 0.0005], [0.004, NOSE + 0.004], [0.02, NOSE + 0.0095], [DEEP, NOSE + 0.013]];
  const pos: number[] = [];
  const at = (x: number, c: number, [d, h]: [number, number]): [number, number, number] => [x + c * d, h, d];
  const tri = (a: number[], b: number[], c: number[]) => pos.push(...a, ...b, ...c);
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b, c, d] = [at(x0, c0, line[i]), at(x1, c1, line[i]), at(x1, c1, line[i + 1]), at(x0, c0, line[i + 1])];
    tri(a, c, b);
    tri(a, d, c);
  }
  // The cut faces at the pockets.
  for (let i = 1; i + 1 < line.length; i++) {
    tri(at(x0, c0, line[0]), at(x0, c0, line[i]), at(x0, c0, line[i + 1]));
    tri(at(x1, c1, line[0]), at(x1, c1, line[i + 1]), at(x1, c1, line[i]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

const bare = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  const out = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(k)) out.deleteAttribute(k);
  return out;
};

/** The table's top: everything over its legs and apron. */
export function tableTop(u: Lit): THREE.Group {
  const out = new THREE.Group();
  const add = (list: THREE.BufferGeometry[], m: THREE.Material, cast = true) => {
    const mesh = new THREE.Mesh(mergeGeometries(list.map(bare))!, m);
    mesh.receiveShadow = true;
    mesh.castShadow = cast;
    out.add(mesh);
    return mesh;
  };
  // The cloth, with the six holes bitten out of its edge.
  const bed = new THREE.ShapeGeometry(new THREE.Shape(outline(L + DEEP, W + DEEP, 0, 1)), 1).rotateX(Math.PI / 2);
  const p = bed.attributes.position;
  const uv = bed.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (2 * (L + DEEP)), 0.5 - p.getZ(i) / (2 * (W + DEEP)));
  // Laid with its face up.
  const ix = bed.index!;
  for (let i = 0; i < ix.count; i += 3) {
    const [a, b] = [ix.getX(i), ix.getX(i + 1)];
    ix.setX(i, b);
    ix.setX(i + 1, a);
  }
  bed.computeVertexNormals();
  add([bed], underLamp(new THREE.MeshStandardMaterial({ map: clothPicture(), roughness: 0.96, envMapIntensity: 0.4 }), u, { cloth: true, gloss: 0, soft: 0.1 }), false);

  // The cushions: two along each long side, one across each short one.
  const cs: THREE.BufferGeometry[] = [];
  const [cut, straight] = [0.043 / 0.055, 0.014 / 0.055];
  for (const s of [0, 1]) {
    for (const [a, b, ca, cb] of [[-(L - CORNER), -MIDDLE, -cut, straight], [MIDDLE, L - CORNER, -straight, cut]]) cs.push(cushion(a, b, ca, cb).translate(0, 0, W).rotateY(s * Math.PI));
    cs.push(cushion(-(W - CORNER), W - CORNER, -cut, cut).translate(0, 0, L).rotateY(Math.PI / 2 + s * Math.PI));
  }
  add(cs, underLamp(new THREE.MeshStandardMaterial({ color: '#30523f', roughness: 0.94, envMapIntensity: 0.4 }), u, { gloss: 0, soft: 0.1 }));

  // The rails: oak, round the cushions and the pockets' leather.
  const [ox, oz] = OUTER;
  const round = 0.05;
  const rim = new THREE.Shape();
  rim.moveTo(-ox + round, -oz).lineTo(ox - round, -oz).quadraticCurveTo(ox, -oz, ox, -oz + round).lineTo(ox, oz - round).quadraticCurveTo(ox, oz, ox - round, oz).lineTo(-ox + round, oz).quadraticCurveTo(-ox, oz, -ox, oz - round).lineTo(-ox, -oz + round).quadraticCurveTo(-ox, -oz, -ox + round, -oz);
  rim.holes.push(new THREE.Path(outline(L + DEEP - 0.001, W + DEEP - 0.001, 0.007, -1)));
  const wood = slab(rim, TOP, 0.06, 0.005);
  const wp = wood.attributes.position;
  const wuv = wood.attributes.uv;
  for (let i = 0; i < wp.count; i++) {
    // The grain runs along each rail.
    const long = Math.abs(wp.getZ(i)) > oz - 0.125 && Math.abs(wp.getX(i)) < ox - 0.1;
    wuv.setXY(i, (long ? wp.getX(i) : wp.getZ(i)) * 0.9, (long ? wp.getZ(i) : wp.getX(i)) * 6 + wp.getY(i) * 6);
  }
  add([wood], underLamp(new THREE.MeshStandardMaterial({ map: grain(), roughness: 0.5, envMapIntensity: 0.45 }), u, { gloss: 0.3, soft: 0.06 }));

  // The pockets: leather round their backs, dark inside, a floor where the balls come to lie.
  const leather: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const inside = (g: THREE.BufferGeometry) => {
    g.index!.array.reverse(); // seen from inside
    g.computeVertexNormals();
    return g;
  };
  for (const [x, z, r] of HOLES) {
    dark.push(inside(new THREE.CylinderGeometry(r + 0.001, r - 0.006, DOWN, 28, 1, true).translate(x, -DOWN / 2, z)), new THREE.CircleGeometry(r, 24).rotateX(-Math.PI / 2).translate(x, -DOWN, z),
      new THREE.RingGeometry(r - 0.001, r + 0.024, 28).rotateX(-Math.PI / 2).translate(x, -0.003, z)); // under the gap round the hole
    const away = Math.atan2(z, x);
    const open = x ? 1.94 : 1.75;
    // Round its back, up to the rail: from the cushion's end to the other's.
    leather.push(inside(new THREE.CylinderGeometry(r + 0.0058, r + 0.002, TOP + 0.006, 26, 1, true, Math.PI / 2 - away - open, open * 2).translate(x, TOP / 2 - 0.004, z)),
      new THREE.TorusGeometry(r + 0.003, 0.0075, 8, 24, open * 2).rotateZ(away - open).rotateX(Math.PI / 2).translate(x, TOP - 0.002, z));
  }
  add(leather, underLamp(new THREE.MeshStandardMaterial({ color: '#1c1512', roughness: 0.55, envMapIntensity: 0.4 }), u, { gloss: 0.4, soft: 0.07 }));
  add(dark, new THREE.MeshStandardMaterial({ color: '#0b0908', roughness: 1, envMapIntensity: 0.1 }), false);

  // The rails' marks: small discs of mother-of-pearl.
  const marks: THREE.BufferGeometry[] = [];
  const mark = (x: number, z: number) => marks.push(new THREE.CircleGeometry(0.0055, 14).rotateX(-Math.PI / 2).translate(x, TOP + 0.0004, z));
  for (const s of [-1, 1]) {
    for (const k of [1, 2, 3]) for (const e of [-1, 1]) mark(e * k * 0.24, s * (oz - 0.052));
    for (const k of [-1, 0, 1]) mark(s * (ox - 0.052), k * 0.2375);
  }
  add(marks, underLamp(new THREE.MeshStandardMaterial({ color: '#e9e2cf', roughness: 0.3, envMapIntensity: 0.6 }), u, { gloss: 0.8, soft: 0.04 }), false);
  return out;
}

/** Dark oak: long grain, a few pores. */
function grain(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4e3524';
  g.fillRect(0, 0, 512, 512);
  let s = 191;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 420; i++) {
    const y = rnd() * 512;
    g.strokeStyle = rnd() < 0.5 ? `rgba(20,10,5,${0.05 + rnd() * 0.16})` : `rgba(150,98,62,${0.03 + rnd() * 0.1})`;
    g.lineWidth = 0.6 + rnd() * 2.4;
    g.beginPath();
    g.moveTo(-10, y);
    g.bezierCurveTo(170, y + (rnd() - 0.5) * 14, 340, y + (rnd() - 0.5) * 14, 522, y + (rnd() - 0.5) * 8);
    g.stroke();
  }
  for (let i = 0; i < 700; i++) {
    g.fillStyle = `rgba(16,8,4,${0.12 + rnd() * 0.2})`;
    g.fillRect(rnd() * 512, rnd() * 512, 5 + rnd() * 16, 0.8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** The balls, one mesh each (`ORDER`: which lies where): plain or with a coloured band, polished. */
export function ballSet(u: Lit): THREE.Mesh[] {
  const m = underLamp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, envMapIntensity: 0.55 }), u, { gloss: 1, soft: 0.012 });
  return ORDER.map((k) => {
    const g = new THREE.SphereGeometry(R, 40, 28);
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    const [paint, pale] = [new THREE.Color(PAINT[k]), new THREE.Color(IVORY)];
    for (let i = 0; i < p.count; i++) {
      const q = k > 8 && Math.abs(p.getY(i)) > R * 0.56 ? pale : paint;
      c.set([q.r, q.g, q.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

/** How long a cue is (m) */
export const CUE = 1.42;
/** A cue: its tip at z 0, its butt along +z. */
export function cueStick(u: Lit): THREE.Mesh {
  const parts: [number, number, number, number, string][] = [
    // from, to (m), the radii there, the colour
    [0, 0.004, 0.0055, 0.006, '#3c6f9e'], [0.004, 0.024, 0.006, 0.0061, '#efe9dc'], [0.024, 0.74, 0.0061, 0.0105, '#d6b57c'],
    [0.74, 0.752, 0.0107, 0.0107, '#c9a24a'], [0.752, 0.99, 0.0106, 0.0126, '#5a2c1c'], [0.99, 1.33, 0.0128, 0.0144, '#1d1b1c'], [1.33, 1.41, 0.0144, 0.0148, '#5a2c1c'], [1.41, CUE, 0.0146, 0.0125, '#161514'],
  ];
  const list = parts.map(([a, b, r0, r1, colour]) => {
    const g = bare(new THREE.CylinderGeometry(r1, r0, b - a, 14, 1, a > 0 && b < CUE).rotateX(Math.PI / 2).translate(0, 0, (a + b) / 2));
    const k = new THREE.Color(colour);
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) c.set([k.r, k.g, k.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  });
  const mesh = new THREE.Mesh(mergeGeometries(list)!, underLamp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, envMapIntensity: 0.5 }), u, { gloss: 0.7, soft: 0.03 }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * What you aim by, drawn on the cloth in one transparent sheet: the white's way to what it meets first, a ring where it
 * will be then, which way it and the ball go from there, how hard you draw (an arc round the white) and, struck high or
 * low, where on the white (a small disc beside it).
 */
export class Aids {
  readonly mesh: THREE.Mesh;
  private readonly u = {
    white: { value: new THREE.Vector4(0, 0, 1, 0) },
    hit: { value: new THREE.Vector4(0, 0, 0, 0) },
    ball: { value: new THREE.Vector4(0, 0, 0, 0) },
    ways: { value: new THREE.Vector4(1, 0, 0, 0) },
    state: { value: new THREE.Vector4(0, 0, 0, 0) },
  };

  constructor() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: this.u,
      vertexShader: `varying vec2 vAt;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vAt = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`,
      fragmentShader: `varying vec2 vAt;
uniform vec4 white; // where it lies, the way it goes
uniform vec4 hit; // where its middle is when it meets something; 1: a ball, 0: a cushion
uniform vec4 ball; // that ball, the way it goes
uniform vec4 ways; // the white's way from there; how far it and the ball are drawn (m)
uniform vec4 state; // how hard, how clear, how high it is struck, how clear that is
#include <common>
#include <logdepthbuf_pars_fragment>
// A stroke w m wide either side of where off is 0, on the screen never thinner than a pixel and a bit.
float stroke(float off, float w) {
  float px = fwidth(off);
  w = max(w, px);
  return 1.0 - smoothstep(w - px * 0.5, w + px * 0.5, abs(off));
}
float line(vec2 a, vec2 d, float l, float w) {
  vec2 p = vAt - a;
  float t = dot(p, d);
  return stroke(p.x * d.y - p.y * d.x, w) * step(0.0, t) * (1.0 - smoothstep(l * 0.6, max(l, 1e-4), t)) * step(1e-3, l);
}
void main() {
  #include <logdepthbuf_fragment>
  vec2 d = white.zw;
  float far = distance(hit.xy, white.xy);
  // To what it meets: from its edge to the ring.
  vec2 p = vAt - white.xy;
  float t = dot(p, d);
  float on = stroke(p.x * d.y - p.y * d.x, 0.0011) * smoothstep(${n(R * 1.2)}, ${n(R * 1.6)}, t) * step(t, far - ${n(R)});
  vec4 c = vec4(vec3(1.0, 0.98, 0.92), on * 0.62);
  float ghost = stroke(length(vAt - hit.xy) - ${n(R - 0.001)}, 0.0011) * step(${n(R * 2)}, far);
  c = mix(c, vec4(1.0, 0.98, 0.92, 0.8), ghost);
  c = mix(c, vec4(1.0, 0.98, 0.92, 0.5), line(hit.xy, ways.xy, ways.z, 0.0011) * step(${n(R)}, distance(vAt, hit.xy)));
  c = mix(c, vec4(1.0, 0.78, 0.3, 0.9), line(ball.xy, ball.zw, ways.w, 0.0016) * step(${n(R * 1.05)}, distance(vAt, ball.xy)) * hit.w);
  // How hard: round the white, from behind it both ways to the front.
  float a = acos(clamp(dot(normalize(p + 1e-6), -d), -1.0, 1.0)) / PI;
  float round = stroke(length(p) - ${n(R * 1.62)}, 0.0026);
  vec3 heat = mix(vec3(0.95, 0.93, 0.85), mix(vec3(1.0, 0.72, 0.2), vec3(0.95, 0.27, 0.12), smoothstep(0.55, 1.0, state.x)), smoothstep(0.1, 0.55, state.x));
  c = mix(c, vec4(0.0, 0.0, 0.0, 0.3), round * step(0.001, state.x));
  c = mix(c, vec4(heat, 0.95), round * step(a, state.x) * step(0.001, state.x));
  // Where on the white: its own small picture on the cloth, to the left of it, up being up.
  vec2 left = vec2(d.y, -d.x);
  vec2 q = vec2(dot(p - left * 0.088, -left), dot(p, d)) / 0.017;
  float px = fwidth(length(q));
  float disc = 1.0 - smoothstep(1.0 - px, 1.0, length(q));
  float dot_ = 1.0 - smoothstep(0.28, 0.28 + px, length(q - vec2(0.0, state.z * 0.62)));
  c = mix(c, vec4(mix(vec3(0.93, 0.9, 0.82), vec3(0.12, 0.3, 0.55), dot_), 0.95), disc * state.w);
  c.a *= state.y;
  if (c.a < 0.004) discard;
  gl_FragColor = c;
}`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * (L + DEEP), 2 * (W + DEEP)).rotateX(-Math.PI / 2).translate(0, 0.0012, 0), m);
    this.mesh.renderOrder = 8;
    this.mesh.userData.ignoreRay = true;
    this.mesh.visible = false;
  }

  /** The white at (x, y) sent off along (dx, dy); `hit`: what it meets (shared/pool.mjs ahead); `k`: how hard (0 to 1); `on`: how clear; `top`: how high it is struck, `told`: how clear that is. */
  set(x: number, y: number, dx: number, dy: number, hit: { x: number; y: number; ball: number; nx: number; ny: number }, k: number, on: number, top: number, told: number): void {
    const { u } = this;
    this.mesh.visible = on > 0.01;
    u.white.value.set(x, y, dx, dy);
    u.hit.value.set(hit.x, hit.y, 0, hit.ball > 0 ? 1 : 0);
    if (hit.ball > 0) {
      // Full on, the ball takes it all; thin, the white keeps most.
      const full = dx * hit.nx + dy * hit.ny;
      u.ball.value.set(hit.x + hit.nx * 2 * R, hit.y + hit.ny * 2 * R, hit.nx, hit.ny);
      const [tx, ty] = [dx - hit.nx * full, dy - hit.ny * full];
      const l = Math.hypot(tx, ty);
      u.ways.value.set(l > 1e-3 ? tx / l : 1, l > 1e-3 ? ty / l : 0, l > 0.05 ? 0.06 + 0.2 * l : 0, 0.12 + 0.3 * full);
    } else {
      // Off the cushion.
      const long = Math.abs(hit.y) > W - R - 0.002;
      u.ways.value.set(long ? dx : -dx, long ? -dy : dy, 0.16, 0);
    }
    u.state.value.set(k, on, top, told);
  }

  off(): void {
    this.mesh.visible = false;
  }
}
