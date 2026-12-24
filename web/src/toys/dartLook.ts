import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DARTS, RINGS } from '../../shared/darts.mjs';
import { drawDartboard } from '../world/dartboard';

/** How darts looks (toys/darts.ts): the dart, the board's face while someone plays and its wires, the mark you aim with. */

/** A dart from its point (z 0) back to its flight's end (m), along +z. */
export const DART = { point: 0.032, barrel: 0.05, shaft: 0.036, flight: 0.04 };
export const DART_LONG = DART.point + DART.barrel + DART.shaft + DART.flight - 0.012;
/** The players' flights: the first at the board, the second, and the ones that hang there when nobody plays */
export const FLIGHTS = ['#c22f2c', '#2f62b8', '#e7e2d6'];

const paint = (g: THREE.BufferGeometry, c: THREE.ColorRepresentation): THREE.BufferGeometry => {
  const k = new THREE.Color(c);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
/** Turned on a lathe round z: [z, radius]. */
const turned = (line: [number, number][], n: number): THREE.BufferGeometry =>
  new THREE.LatheGeometry(line.map(([z, r]) => new THREE.Vector2(Math.max(r, 1e-5), z)), n).rotateX(Math.PI / 2);

/** The dart's metal: its steel point and the knurled barrel. */
function metal(): THREE.BufferGeometry {
  const p = DART.point;
  const b: [number, number][] = [[p - 0.002, 0.0012], [p, 0.0024], [p + 0.004, 0.0031]];
  // Rings cut into it for the grip.
  for (let i = 0; i < 9; i++) {
    const z = p + 0.007 + i * 0.0038;
    b.push([z, 0.0035], [z + 0.0011, 0.0035], [z + 0.0014, 0.0029], [z + 0.0026, 0.0029], [z + 0.0029, 0.0035]);
  }
  b.push([p + DART.barrel - 0.006, 0.0034], [p + DART.barrel - 0.001, 0.0026], [p + DART.barrel, 0.001]);
  return mergeGeometries([
    paint(turned([[0, 0], [0.004, 0.0007], [0.01, 0.0011], [p, 0.0011]], 7), '#c9ced2'),
    paint(turned(b, 12), '#b9a06a'),
  ])!;
}

/** Its shaft and the four vanes of its flight, white where the player's colour comes. */
function tail(): THREE.BufferGeometry {
  const z0 = DART.point + DART.barrel;
  const shaft = paint(turned([[z0 - 0.001, 0.0022], [z0 + 0.004, 0.0027], [z0 + 0.03, 0.0019], [z0 + DART.shaft, 0.0022], [z0 + DART.shaft + 0.002, 0]], 8), '#1d1d20');
  const a = z0 + DART.shaft - 0.012;
  const vane = new THREE.Shape([[0, a], [0.006, a + 0.004], [0.018, a + 0.02], [0.0182, a + 0.034], [0.013, a + DART.flight], [0, a + DART.flight]].map(([x, z]) => new THREE.Vector2(x, z)));
  const parts = [shaft];
  for (let i = 0; i < 4; i++) {
    for (const back of [false, true]) {
      const g = new THREE.ShapeGeometry(vane);
      if (back) g.index!.array.reverse();
      g.rotateX(Math.PI / 2); // (x, z) from (x, y): the shape's y along the dart
      g.computeVertexNormals();
      const p = g.attributes.position;
      const c = new Float32Array(p.count * 3);
      for (let k = 0; k < p.count; k++) c.fill(p.getX(k) > 0.0165 || p.getZ(k) > a + DART.flight - 0.001 ? 0.78 : 1, k * 3, k * 3 + 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      g.rotateZ(Math.PI / 4 + (i * Math.PI) / 2);
      parts.push(g.index ? g.toNonIndexed() : g);
    }
  }
  parts[0] = shaft.toNonIndexed();
  return mergeGeometries(parts)!;
}

/** Every dart there is, drawn in two calls. */
export class DartSet {
  readonly group = new THREE.Group();
  private readonly body: THREE.InstancedMesh;
  private readonly tails: THREE.InstancedMesh;
  private n = 0;

  constructor(most: number) {
    this.body = new THREE.InstancedMesh(metal(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.9, roughness: 0.34 }), most);
    this.tails = new THREE.InstancedMesh(tail(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }), most);
    this.tails.setColorAt(0, new THREE.Color(1, 1, 1));
    for (const m of [this.body, this.tails]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.userData.ignoreRay = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      this.group.add(m);
    }
  }

  begin(): void {
    this.n = 0;
  }

  /** One dart: `m` puts its point at the origin, its flight along +z. */
  add(m: THREE.Matrix4, colour: THREE.Color): void {
    if (this.n >= this.body.instanceMatrix.count) return;
    this.body.setMatrixAt(this.n, m);
    this.tails.setMatrixAt(this.n, m);
    this.tails.setColorAt(this.n++, colour);
  }

  end(): void {
    for (const m of [this.body, this.tails]) {
      m.count = this.n;
      m.visible = this.n > 0;
      m.instanceMatrix.needsUpdate = true;
    }
    this.tails.instanceColor!.needsUpdate = true;
  }
}

/** The board's face with its numbers, on the wires' own mesh; its middle at the origin, facing +z. Metres. `pale`: how light its colours are (under a lamp of its own: less). */
export function boardFace(pale: number): THREE.Group {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  drawDartboard(g);
  // The sisal's fibres, and the holes of the years, thickest where everybody aims.
  let s = 4242;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const k = 512 / RINGS.edge;
  for (let i = 0; i < 9000; i++) {
    const [r, a] = [Math.sqrt(rnd()) * RINGS.double[1] * k, rnd() * 6.2832];
    g.fillStyle = rnd() < 0.5 ? `rgba(255,248,228,${0.03 + rnd() * 0.06})` : `rgba(20,14,8,${0.04 + rnd() * 0.09})`;
    g.fillRect(512 + Math.cos(a) * r, 512 + Math.sin(a) * r, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
  }
  for (let i = 0; i < 420; i++) {
    const treble = rnd() < 0.55;
    const [mx, my, w] = treble ? [0, 103, 16] : rnd() < 0.4 ? [0, 0, 30] : [(rnd() - 0.5) * 300, (rnd() - 0.5) * 300, 26];
    const [x, y] = [mx + (rnd() + rnd() + rnd() - 1.5) * w, my + (rnd() + rnd() + rnd() - 1.5) * w];
    if (Math.hypot(x, y) > RINGS.double[1]) continue;
    g.fillStyle = `rgba(12,8,4,${0.3 + rnd() * 0.3})`;
    g.beginPath();
    g.arc(512 + x * k, 512 - y * k, 1.1 + rnd() * 0.8, 0, 6.2832);
    g.fill();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const face = new THREE.Mesh(new THREE.CircleGeometry(RINGS.edge / 1000, 64), new THREE.MeshStandardMaterial({ map, color: new THREE.Color(pale, pale, pale), roughness: 0.94 }));
  const wire: THREE.BufferGeometry[] = [];
  const t = 0.00062;
  for (const r of [RINGS.bull, RINGS.outer, ...RINGS.treble, ...RINGS.double]) wire.push(new THREE.TorusGeometry(r / 1000, t, 4, r < 20 ? 24 : 72).translate(0, 0, 0.0012));
  for (let i = 0; i < 20; i++) {
    const a = ((i + 0.5) * Math.PI) / 10;
    const [r0, r1] = [RINGS.outer / 1000, RINGS.double[1] / 1000 + 0.006];
    wire.push(new THREE.CylinderGeometry(t, t, r1 - r0, 4, 1).translate(0, (r0 + r1) / 2, 0.0012).rotateZ(-a));
  }
  const wires = new THREE.Mesh(mergeGeometries(wire)!, new THREE.MeshStandardMaterial({ color: '#cfd3d8', metalness: 0.85, roughness: 0.32 }));
  const out = new THREE.Group();
  out.add(face, wires);
  for (const m of [face, wires]) {
    m.receiveShadow = true;
    m.userData.ignoreRay = true;
  }
  return out;
}

/** The lamp over the board while someone plays: how much brighter what it lights straight on gets (by day; that much more at night, in a darker room), its colour, its bulb's radius (m) */
const LAMP = { gain: 1.45, night: 2.6, light: new THREE.Color(1, 0.87, 0.68), bulb: 0.016, wide: 1.9, high: 1.9 };

/**
 * The board's own lamp, on while someone plays: the wall, the board and the slate get as much brighter as its light falls on
 * them, the darts' shadows in it. Drawn over them as what the picture there is multiplied by, no light of three's: one more
 * of those would make every shader in the village anew. In the board's frame, `up` over the bull and `out` from the face.
 */
export class BoardLamp {
  readonly mesh: THREE.Mesh;
  private readonly u = {
    on: { value: 0 }, at: { value: new THREE.Vector3() }, n: { value: 0 },
    from: { value: Array.from({ length: DARTS }, () => new THREE.Vector3()) }, to: { value: Array.from({ length: DARTS }, () => new THREE.Vector3()) },
  };

  constructor(up: number, out: number) {
    this.u.at.value.set(0, up, out);
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, toneMapped: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'varying vec2 vP;\nvoid main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `
uniform float on;
uniform vec3 at;
uniform int n;
uniform vec3 from[ ${DARTS} ];
uniform vec3 to[ ${DARTS} ];
varying vec2 vP;
void main() {
  vec3 p = vec3( vP, 0.0 );
  vec3 l = at - p;
  float d = length( l );
  l /= d;
  float e = smoothstep( 0.5, 0.95, dot( l, normalize( at ) ) ) * l.z / normalize( at ).z * dot( at, at ) / ( d * d );
  e = e / ( 1.0 + 0.55 * max( 0.0, e - 1.0 ) );
  for ( int i = 0; i < ${DARTS}; i ++ ) {
    if ( i >= n ) break;
    // Where the way to the lamp passes closest by the dart, and how much of the bulb the dart hides there.
    vec3 v = to[ i ] - from[ i ];
    vec3 w = p - from[ i ];
    float b = dot( l, v ), c = dot( v, v ), dd = dot( l, w ), ee = dot( v, w );
    float k = clamp( ( ee - b * dd ) / max( c - b * b, 1e-7 ), 0.0, 1.0 );
    vec3 q = from[ i ] + v * k;
    float t = dot( q - p, l );
    if ( t < 0.0004 ) continue;
    float r = k < 0.2 ? 0.0012 : k < 0.52 ? 0.0036 : k < 0.72 ? 0.0024 : 0.014;
    float soft = 0.0006 + ${LAMP.bulb.toFixed(3)} * t / max( d - t, 0.05 );
    float by = length( p + l * t - q );
    e *= 1.0 - ( 1.0 - smoothstep( r - min( r, soft ), r + soft, by ) ) * min( 1.0, r / soft ) * ( k < 0.72 ? 0.92 : 0.8 );
  }
  // No edge where the pool ends.
  vec2 g = smoothstep( vec2( ${(LAMP.wide / 2).toFixed(3)}, ${(LAMP.high / 2).toFixed(3)} ), vec2( ${(LAMP.wide / 2 - 0.35).toFixed(3)}, ${(LAMP.high / 2 - 0.35).toFixed(3)} ), abs( vP - vec2( 0.0, -0.25 ) ) );
  gl_FragColor = vec4( vec3( ${LAMP.light.r.toFixed(3)}, ${LAMP.light.g.toFixed(3)}, ${LAMP.light.b.toFixed(3)} ) * e * g.x * g.y * on, 1.0 );
}`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(LAMP.wide, LAMP.high).translate(0, -0.25, 0), m);
    this.mesh.position.z = 0.0068;
    this.mesh.renderOrder = 6; // over the chalk, under the mark you aim with
    this.mesh.userData.ignoreRay = true;
    this.mesh.visible = false;
  }

  /** `on` (0 to 1), how much it is night (0 to 1), and the darts in the board: their points and their ends, in its frame. */
  set(on: number, night: number, darts: readonly (readonly [THREE.Vector3, THREE.Vector3])[]): void {
    this.mesh.visible = on > 0.004;
    this.u.on.value = on * (LAMP.gain + LAMP.night * night);
    this.u.n.value = Math.min(DARTS, darts.length);
    for (let i = 0; i < this.u.n.value; i++) {
      this.u.from.value[i].copy(darts[i][0]);
      this.u.to.value[i].copy(darts[i][1]);
    }
  }
}

/** What you aim with: a light dot with a dark edge and a ring that closes as your hand steadies. On the board, facing +z. */
export class AimMark {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly rim: THREE.Mesh;
  private readonly dot = new THREE.Group();
  private readonly mats: THREE.MeshBasicMaterial[] = [];

  constructor() {
    const mat = (color: string, opacity: number) => {
      const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
      m.userData.full = opacity;
      this.mats.push(m);
      return m;
    };
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0034, 20), mat('#ffffff', 0.95));
    const edge = new THREE.Mesh(new THREE.RingGeometry(0.0034, 0.0048, 20), mat('#101010', 0.7));
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48), mat('#ffffff', 0.8));
    this.rim = new THREE.Mesh(new THREE.RingGeometry(1, 1.05, 48), mat('#101010', 0.45));
    this.dot.add(dot, edge);
    this.group.add(this.dot, this.ring, this.rim);
    this.group.traverse((o) => {
      o.renderOrder = 8;
      o.userData.ignoreRay = true;
    });
  }

  /** At (x, y) on the board (m), the ring `r` m wide, `on` (0..1) how clear; the dot (dx, dy) from there, where the hand is now. */
  set(x: number, y: number, r: number, on: number, dx = 0, dy = 0): void {
    this.group.visible = on > 0.01;
    this.group.position.set(x, y, 0.0075);
    this.dot.position.set(dx, dy, 0);
    this.ring.scale.setScalar(r);
    this.rim.scale.setScalar(r);
    for (const m of this.mats) m.opacity = (m.userData.full as number) * on;
  }
}
