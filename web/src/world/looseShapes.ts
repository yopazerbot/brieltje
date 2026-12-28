import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bar, box, part } from './gardenProps';

/**
 * The shapes of the loose things that stand about (world/looseThings.ts): a crate of bottles, a traffic cone, a bucket, a
 * watering can, a pot of heather, a ball, a child's scooter, a folding chair, a bale of straw, an empty tin. Made here from a few
 * hundred triangles each, coloured per corner, no pictures: nothing is written on any of them. Each stands on y 0, its
 * middle over the origin, its front to +z. What each one's own colour (Place.color) is to tint is painted near white.
 */

type V3 = [number, number, number];
const TAU = Math.PI * 2;
const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);

/** Turned round the upright from its profile (radius, height), in one colour. */
const turned = (profile: [number, number][], n: number, color: string, m?: THREE.Matrix4) =>
  part(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), n), color, m);

/** A round rod through the points. */
function wire(points: V3[], r: number, color: string, along = 14, round = 5): THREE.BufferGeometry {
  return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), along, r, round), color);
}

/** The same rolls each time: every page has the same crate. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const CRATE = { w: 0.4, h: 0.28, d: 0.3 };

/** A drinks crate, 40 x 30 x 28 cm: ribbed sides, a hand hole at each end, four by six bottles in it, a few taken. */
export function crate(): THREE.BufferGeometry {
  const { w, h, d } = CRATE;
  const [SKIN, EDGE, RIB, DARK] = ['#f4f4f4', '#ffffff', '#d9d9d9', '#17150f'];
  const out: THREE.BufferGeometry[] = [];
  const t = 0.012;
  out.push(box(w - 0.03, 0.012, d - 0.03, [0, 0.012, 0], RIB)); // the floor
  for (const s of [-1, 1]) {
    out.push(box(w - 0.02, h - 0.03, t, [0, h / 2, s * (d / 2 - 0.012)], SKIN));
    for (const y of [0.018, h - 0.02]) out.push(box(w, 0.036, 0.02, [0, y, s * (d / 2 - 0.01)], EDGE)); // the bands round its foot and rim
    for (const x of [-0.12, -0.04, 0.04, 0.12]) out.push(box(0.014, h - 0.07, 0.008, [x, h / 2, s * (d / 2 - 0.004)], RIB));
    // The ends, with the hole you lift it by.
    const x = s * (w / 2 - 0.012);
    out.push(box(t, 0.15, d - 0.02, [x, 0.09, 0], SKIN), box(t, 0.04, d - 0.02, [x, h - 0.03, 0], SKIN));
    for (const z of [-1, 1]) out.push(box(t, 0.09, 0.08, [x, 0.2, z * 0.1], SKIN));
    out.push(box(0.004, 0.085, 0.13, [s * (w / 2 - 0.024), 0.2, 0], DARK));
    for (const y of [0.018, h - 0.012]) out.push(box(0.02, y < 0.1 ? 0.036 : 0.024, d - 0.03, [s * (w / 2 - 0.01), y, 0], EDGE));
    for (const z of [-1, 1]) out.push(box(0.026, h, 0.026, [s * (w / 2 - 0.013), h / 2, z * (d / 2 - 0.013)], EDGE)); // the corners
  }
  out.push(box(w - 0.05, 0.004, d - 0.05, [0, 0.17, 0], DARK)); // down between the bottles: dark
  const roll = dice(7);
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 4; k++) {
      if (roll() < 0.17) continue;
      const [x, z] = [(i - 2.5) * 0.061, (k - 1.5) * 0.064];
      out.push(turned([[0.029, 0.17], [0.026, 0.205], [0.013, 0.236], [0.0125, 0.258]], 6, '#6a4526', at(x, 0, z)));
      out.push(turned([[0.0155, 0.255], [0.0155, 0.264], [0, 0.265]], 6, '#e8e2d2', at(x, 0, z)));
    }
  }
  return mergeGeometries(out);
}

/** A traffic cone, half a metre: a black foot, orange with two white bands. */
export function cone(): THREE.BufferGeometry {
  const [ORANGE, WHITE, FOOT] = ['#e0480f', '#e6e7e4', '#24262a'];
  const r = (y: number) => 0.1 - (y / 0.5) * 0.074;
  const out = [box(0.3, 0.028, 0.3, [0, 0.014, 0], FOOT), box(0.24, 0.016, 0.24, [0, 0.034, 0], FOOT)];
  const ys = [0.036, 0.15, 0.25, 0.32, 0.4, 0.5];
  for (let i = 0; i + 1 < ys.length; i++) {
    const c = i % 2 ? WHITE : ORANGE;
    const grow = i % 2 ? 0.002 : 0;
    out.push(turned([[r(ys[i]) + grow, ys[i]], [r(ys[i + 1]) + grow, ys[i + 1]]], 14, c));
  }
  out.push(turned([[0.026, 0.5], [0.02, 0.506], [0.014, 0.5], [0.012, 0.46]], 10, ORANGE), turned([[0.013, 0.462], [0, 0.462]], 10, '#1a1a1a'));
  return mergeGeometries(out);
}

/** A builder's bucket, its bail lying on the rim. */
export function bucket(): THREE.BufferGeometry {
  const [OUT, IN, WIRE] = ['#f2f2f2', '#8c8c8c', '#5f6468'];
  const bail: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    bail.push([Math.cos(a) * 0.155, 0.27 - Math.sin(a) * 0.03, Math.sin(a) * 0.166]);
  }
  return mergeGeometries([
    turned([[0, 0.004], [0.105, 0.004], [0.108, 0], [0.112, 0.012], [0.14, 0.25], [0.152, 0.254], [0.153, 0.278], [0.145, 0.28]], 18, OUT),
    turned([[0.145, 0.28], [0.137, 0.262], [0.108, 0.016], [0, 0.014]], 18, IN),
    wire(bail, 0.0035, WIRE, 12, 4),
    box(0.012, 0.03, 0.024, [0.153, 0.262, 0], OUT), box(0.012, 0.03, 0.024, [-0.153, 0.262, 0], OUT),
  ]);
}

/** A watering can: an oval body half covered, its long spout with a rose to +z, a hoop to carry it by. */
export function wateringCan(): THREE.BufferGeometry {
  const [SKIN, SHADE, DARK] = ['#f4f4f4', '#cfcfcf', '#2a2c2c'];
  const oval = new THREE.Matrix4().makeScale(0.82, 1, 1);
  const out = [
    turned([[0, 0], [0.118, 0], [0.122, 0.006], [0.118, 0.2], [0.121, 0.206], [0.113, 0.21]], 16, SKIN, oval.clone()),
    turned([[0.113, 0.206], [0.108, 0.15], [0, 0.15]], 16, DARK, oval.clone()),
    part(new THREE.CylinderGeometry(0.118, 0.118, 0.008, 12, 1, false, -Math.PI / 2, Math.PI), SKIN, new THREE.Matrix4().makeScale(0.82, 1, 1).setPosition(0, 0.206, 0)), // the half lid
    wire([[0, 0.05, 0.1], [0, 0.1, 0.18], [0, 0.2, 0.27], [0, 0.29, 0.34]], 0.015, SKIN, 8, 7),
    part(new THREE.CylinderGeometry(0.034, 0.015, 0.05, 10), SHADE, new THREE.Matrix4().makeRotationX(0.75).setPosition(0, 0.305, 0.355)),
    bar([0, 0.2, 0.09], [0, 0.23, 0.27], 0.009, SHADE), // the stay of the spout
    wire([[0, 0.205, 0.07], [0, 0.33, 0.03], [0, 0.345, -0.06], [0, 0.26, -0.15], [0, 0.1, -0.165], [0, 0.05, -0.115]], 0.0095, SHADE, 18, 6),
  ];
  return mergeGeometries(out);
}

/** A clay pot with winter heather in it: sprigs of dark green, each with its flowers up its end. */
export function pot(): THREE.BufferGeometry {
  const [CLAY, RIM, SOIL] = ['#b4603c', '#c06c46', '#241a13'];
  const out = [
    turned([[0, 0], [0.085, 0], [0.088, 0.004], [0.115, 0.17]], 16, CLAY),
    turned([[0.115, 0.165], [0.13, 0.168], [0.134, 0.21], [0.128, 0.216], [0.119, 0.21], [0.116, 0.185]], 16, RIM),
    turned([[0.119, 0.192], [0, 0.2]], 16, SOIL),
  ];
  const roll = dice(23);
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 64; i++) {
    const a = roll() * TAU;
    const lean = Math.sqrt(roll());
    const dir = new THREE.Vector3(Math.cos(a) * lean * 0.85, 1 - lean * 0.45, Math.sin(a) * lean * 0.85).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
    const h = 0.12 + roll() * 0.06;
    const foot = new THREE.Vector3(Math.cos(a) * lean * 0.075, 0.19, Math.sin(a) * lean * 0.075);
    const green = roll() < 0.5 ? '#2f3d20' : '#3d4b28';
    out.push(part(new THREE.ConeGeometry(0.013, h, 4, 1, true), green, new THREE.Matrix4().compose(foot.clone().addScaledVector(dir, h / 2), q, new THREE.Vector3(1, 1, 1))));
    const pink = ['#b05a86', '#c9799f', '#8f4470', '#d9a3bd'][Math.floor(roll() * 4)];
    out.push(part(new THREE.ConeGeometry(0.015, h * 0.62, 4, 1, true), pink, new THREE.Matrix4().compose(foot.clone().addScaledVector(dir, h * 0.8), q, new THREE.Vector3(1, 1, 1))));
  }
  return mergeGeometries(out);
}

export const BALL = 0.11;

/** A ball, 22 cm: white with twelve dark patches, or its own colour with darker ones. */
export function ball(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(BALL, 7);
  const p = g.attributes.position;
  const twelve: THREE.Vector3[] = [];
  const k = (1 + Math.sqrt(5)) / 2;
  for (const s of [-1, 1]) for (const t of [-k, k]) twelve.push(new THREE.Vector3(s, t, 0), new THREE.Vector3(0, s, t), new THREE.Vector3(t, 0, s));
  for (const v of twelve) v.normalize();
  const colors = new Uint8Array(p.count * 3);
  const normals = new Float32Array(p.count * 3);
  const v = new THREE.Vector3();
  const mid = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    mid.set(0, 0, 0);
    for (let j = 0; j < 3; j++) mid.add(v.fromBufferAttribute(p, i + j));
    mid.normalize();
    const near = Math.max(...twelve.map((n) => n.dot(mid)));
    const c = near > 0.935 ? 14 : near > 0.922 ? 120 : 226; // (a patch, the seam round it, the rest)
    for (let j = 0; j < 3; j++) {
      colors.fill(c, (i + j) * 3, (i + j) * 3 + 3);
      v.fromBufferAttribute(p, i + j).normalize().toArray(normals, (i + j) * 3);
    }
  }
  g.deleteAttribute('uv');
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  return g.translate(0, BALL, 0);
}

/** A child's scooter along x, upright on its wheels. */
export function scooter(): THREE.BufferGeometry {
  const [OWN, STEEL, TYRE] = ['#ffffff', '#8f9498', '#1d1e20'];
  const wheel = (x: number) => [
    part(new THREE.TorusGeometry(0.075, 0.022, 8, 18), TYRE, at(x, 0.097, 0)),
    part(new THREE.CylinderGeometry(0.056, 0.056, 0.022, 14), OWN, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, 0.097, 0)),
  ];
  return mergeGeometries([
    ...wheel(-0.33), ...wheel(0.33),
    box(0.44, 0.03, 0.11, [-0.05, 0.1, 0], OWN),
    box(0.4, 0.004, 0.09, [-0.05, 0.117, 0], '#26282a'), // the grip
    bar([-0.27, 0.1, 0.028], [-0.33, 0.097, 0.03], 0.016, STEEL), bar([-0.27, 0.1, -0.028], [-0.33, 0.097, -0.03], 0.016, STEEL),
    bar([-0.38, 0.19, 0], [-0.25, 0.16, 0], 0.03, OWN), // the mudguard you brake with
    bar([0.17, 0.1, 0], [0.29, 0.2, 0], 0.035, OWN),
    bar([0.33, 0.1, 0.03], [0.31, 0.2, 0.03], 0.014, STEEL), bar([0.33, 0.1, -0.03], [0.31, 0.2, -0.03], 0.014, STEEL), bar([0.31, 0.2, -0.036], [0.31, 0.2, 0.036], 0.018, STEEL),
    bar([0.31, 0.19, 0], [0.24, 0.74, 0], 0.03, STEEL, true),
    bar([0.24, 0.74, -0.17], [0.24, 0.74, 0.17], 0.026, STEEL, true),
    bar([0.24, 0.74, -0.18], [0.24, 0.74, -0.1], 0.036, OWN, true),
    bar([0.24, 0.74, 0.1], [0.24, 0.74, 0.18], 0.036, OWN, true),
  ]);
}

export const BALE = { w: 0.9, h: 0.36, d: 0.45 };

/** A small bale of straw, two strings round it, wisps sticking out. */
export function bale(): THREE.BufferGeometry {
  const { w, h, d } = BALE;
  const roll = dice(41);
  const body = new THREE.BoxGeometry(w - 0.02, h - 0.01, d - 0.02, 12, 5, 6).toNonIndexed();
  body.deleteAttribute('uv');
  const p = body.attributes.position;
  const noise = (x: number, y: number, z: number) => Math.sin(x * 61 + y * 23) * Math.sin(y * 71 - z * 37) * Math.sin(z * 53 + x * 29);
  const colors = new Uint8Array(p.count * 3);
  const straw = ['#a8935f', '#988350', '#b5a270', '#8a7546'].map((c) => new THREE.Color(c));
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // Drawn in where the strings run, its edges rounded, the rest uneven.
    const string = 1 - 0.05 * Math.exp(-(((Math.abs(x) - 0.2) / 0.035) ** 2));
    const edge = (Math.abs(y) / (h / 2)) ** 6 * (Math.abs(z) / (d / 2)) ** 6 * 0.05;
    const n = 0.012 * noise(x, y, z);
    p.setXYZ(i, x + (Math.abs(x) > w / 2 - 0.03 ? n : 0), y * (string - edge) + (Math.abs(y) > h / 2 - 0.02 ? n * 0.6 : 0), z * (string - edge) + (Math.abs(z) > d / 2 - 0.03 ? n : 0));
    if (i % 3 === 0) {
      const c = straw[Math.floor(roll() * 4)];
      for (let j = 0; j < 3; j++) colors.set([c.r * 255, c.g * 255, c.b * 255], (i + j) * 3);
    }
  }
  body.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  body.computeVertexNormals();
  const out: THREE.BufferGeometry[] = [body.translate(0, h / 2, 0)];
  for (const x of [-0.2, 0.2]) {
    const [y, z] = [h / 2 - 0.012, d / 2 - 0.016];
    for (const s of [-1, 1]) out.push(bar([x, h / 2 + s * y, -z], [x, h / 2 + s * y, z], 0.007, '#c8641f'), bar([x, h / 2 - y, s * z], [x, h / 2 + y, s * z], 0.007, '#c8641f'));
  }
  for (let i = 0; i < 70; i++) {
    const side = Math.floor(roll() * 5);
    const [a, b] = [roll() - 0.5, roll() - 0.5];
    const from = [[a * w, h, b * d], [a * w, (b + 0.5) * h, d / 2], [a * w, (b + 0.5) * h, -d / 2], [w / 2, (a + 0.5) * h, b * d], [-w / 2, (a + 0.5) * h, b * d]][side] as V3;
    const out3 = [[0, 1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]][side];
    const dir = new THREE.Vector3(out3[0] * 0.5 + (roll() - 0.5) * 1.6, out3[1] * 0.5 + (roll() - 0.5) * 0.9, out3[2] * 0.5 + (roll() - 0.5) * 1.6).normalize();
    const len = 0.04 + roll() * 0.06;
    out.push(bar([from[0] - dir.x * 0.02, Math.max(0.004, from[1] - dir.y * 0.02), from[2] - dir.z * 0.02], [from[0] + dir.x * len, Math.max(0.004, from[1] + dir.y * len), from[2] + dir.z * len], 0.0045, ['#d9c079', '#c5a14d', '#e3cf90'][i % 3]));
  }
  return mergeGeometries(out);
}

export const TIN = { r: 0.0425, h: 0.115 };

/** An empty tin without its label: ribs round its middle, open at the top. */
export function tin(): THREE.BufferGeometry {
  const { r, h } = TIN;
  const [SKIN, DARK, RIM] = ['#d6d9da', '#4a4e50', '#ffffff'];
  const side: [number, number][] = [[0, 0.002], [r - 0.002, 0.002], [r, 0.004], [r - 0.0015, 0.012]];
  for (let y = 0.03; y < h - 0.025; y += 0.0085) side.push([r - 0.0035, y], [r - 0.0012, y + 0.00425]);
  side.push([r - 0.0015, h - 0.012]);
  return mergeGeometries([turned(side, 16, SKIN), turned([[r - 0.0015, h - 0.012], [r, h - 0.004], [r, h], [r - 0.003, h]], 16, RIM), turned([[r - 0.003, h], [r - 0.004, 0.01], [0, 0.01]], 16, DARK)]);
}
