import * as THREE from 'three';
import { CHURCH_AT, CHURCH_SWITCH, DECKS } from '../../shared/churchParty.mjs';
import type { ChurchLight } from './churchLight';
import { BALL, LAMPS, RADIUS, ROWS, VAULT } from './churchShade';
import { inRow } from './partyShade';
import { fed, lathe, LightRound, ours, palette, plainOf, Shape, toward, type Stuff, type Uniforms } from './roomMade';

/**
 * What the church's hidden party has that a church hasn't (toys/churchParty.ts), made here and drawn with the church's own
 * material (toys/roomMade.ts): the small old iron lever on the back of the altar, the only thing of it that is always there;
 * two decks and a mixer on a board between the altar's candles; the mirror ball on its steel wire; the lamps, and on Medium
 * and up their beams in the air.
 */

/** The kinds in the church's palette, by number (tools/church_kit.py) */
const NUMBERS: Record<Stuff[1], number> = { wood: 1, paint: 2, metal: 4, gloss: 5, leather: 6, cloth: 7, mirror: 10, glow: 15, lamp: 16 };
const MADE: readonly Stuff[] = [
  ['#3b3029', 'metal', 0.62, 0.35], ['#5a3823', 'paint', 0.92, 0], ['#6f665c', 'metal', 0.42, 0.8], ['#1a1a1c', 'paint', 0.55, 0], ['#a9adb2', 'metal', 0.3, 1], ['#0b0b0c', 'gloss', 0.2, 0],
  ['#d8a13a', 'paint', 0.5, 0], ['#ccd3d6', 'mirror', 0.05, 1], ['#26282b', 'metal', 0.5, 1], ['#4bd2ff', 'lamp', 0.4, 0], ['#ff8a3c', 'lamp', 0.4, 0], ['#e9e6dc', 'paint', 0.5, 0], ['#2a2b2e', 'metal', 0.35, 0.6],
];
const [IRON, RUST, WORN, BLACK, STEEL, VINYL, LABEL, MIRROR, CORE, BLUE, ORANGE, PALE, CASE] = MADE.map((_, i) => i);

/** The lever: where it turns, how long it is, and how it stands up (off) and over (on), rad up from straight out */
const PIVOT = [0, -0.005, 0.026] as const;
const LONG = 0.15;
const KNOB = 0.0165;
const angleOf = (k: number): number => 1.02 - 1.72 * k;
/** Where its end is, `k` over, on its own plan (x to the right, y up, z out of the altar's leg). */
export const knobAt = (k: number, out: THREE.Vector3): THREE.Vector3 => out.set(PIVOT[0], PIVOT[1] + LONG * Math.sin(angleOf(k)), PIVOT[2] + LONG * Math.cos(angleOf(k)));

const RECORD = 0.142;
/** The altar's top, and how high a deck stands on its board */
const TOP = 1.7412;
const BOARD = 0.02;

/** A plate of cast iron with a slot for the lever, held by four old screws. */
function plate(): Shape {
  const s = new Shape(), [w, h, d] = [0.043, 0.082, 0.012];
  s.box([-w, -h, 0], [w, h, d], IRON);
  s.box([-w + 0.007, -h + 0.007, d], [w - 0.007, h - 0.007, d + 0.003], RUST, 0.9, '-z');
  s.box([-0.0085, -0.058, d + 0.003], [0.0085, 0.058, d + 0.0042], BLACK, 0.4, '-z');
  for (const x of [-1, 1]) {
    s.box([x * 0.016 - 0.0045, -0.03, d], [x * 0.016 + 0.0045, 0.022, PIVOT[2] + 0.012], IRON, 0.9);
    for (const y of [-1, 1]) {
      const screw = new Shape();
      lathe(screw, [[0, 0.0058], [0.0022, 0.005], [0.0034, 0]], 9, WORN);
      s.take(screw, x * (w - 0.012), y * (h - 0.012), d + 0.003);
    }
  }
  const pin = new Shape();
  lathe(pin, [[-0.026, 0], [-0.026, 0.006], [0.026, 0.006], [0.026, 0]], 10, WORN);
  s.put(pin, toward([0, PIVOT[1], PIVOT[2]], [1, PIVOT[1], PIVOT[2]]));
  return s;
}

function handle(): Shape {
  const s = new Shape();
  lathe(s, [[-0.012, 0], [-0.011, 0.0085], [0.012, 0.0085], [0.03, 0.0062], [LONG - 0.05, 0.0052], [LONG - 0.045, 0.0075], [LONG - 0.04, 0.0055]], 10, IRON);
  lathe(s, Array.from({ length: 8 }, (_, i): [number, number] => [LONG - 0.012 - KNOB * 1.5 * Math.cos((i / 7) * Math.PI), Math.max(0.0001, KNOB * Math.sin((i / 7) * Math.PI))]), 14, WORN);
  return s;
}

/** The board with the decks' bodies, their arms and the mixer; on the church's plan (x along it, z to the south). */
function desk(): Shape {
  const s = new Shape(), { u, n, apart } = DECKS, z = -n, y0 = TOP + BOARD, y1 = y0 + 0.076;
  s.box([u - 0.24, TOP, z - 0.535], [u + 0.23, y0, z + 0.535], BLACK);
  // A line of light along its front, for the nave.
  s.box([u - 0.243, TOP + 0.006, z - 0.52], [u - 0.24, TOP + 0.013, z + 0.52], BLUE, 1, '+x');
  for (const k of [-1, 1]) {
    const c = z + k * apart;
    s.box([u - 0.17, y0 + 0.012, c - 0.195], [u + 0.18, y1, c + 0.195], CASE);
    for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const foot = new Shape();
      lathe(foot, [[0, 0.018], [0.013, 0.018]], 12, BLACK);
      s.put(foot, toward([u + 0.005 + a * 0.14, y0, c + b * 0.16], [u + 0.005 + a * 0.14, 9, c + b * 0.16]));
    }
    // The arm: from its pivot at the back right corner over the record; the slider beside it, the button at the front.
    const p = [u - 0.12, y1, c + 0.155] as const, post = new Shape();
    lathe(post, [[0, 0.021], [0.012, 0.021], [0.014, 0.012], [0.03, 0.012], [0.03, 0]], 14, STEEL);
    s.put(post, toward(p, [p[0], 9, p[2]]));
    const rod = (a: readonly [number, number, number], b: readonly [number, number, number], r: number, of: number) => {
      const bar = new Shape();
      lathe(bar, [[0, r], [Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), r]], 8, of);
      s.put(bar, toward(a, b));
    };
    rod([p[0] - 0.05, y1 + 0.03, p[2] + 0.012], [p[0] - 0.012, y1 + 0.03, p[2] + 0.003], 0.011, BLACK);
    rod([p[0], y1 + 0.03, p[2]], [p[0] + 0.15, y1 + 0.028, p[2] - 0.022], 0.0042, STEEL);
    rod([p[0] + 0.15, y1 + 0.028, p[2] - 0.022], [p[0] + 0.2, y1 + 0.026, p[2] - 0.058], 0.0042, STEEL);
    s.box([p[0] + 0.193, y1 + 0.017, p[2] - 0.069], [p[0] + 0.217, y1 + 0.03, p[2] - 0.053], BLACK);
    s.box([u + 0.02, y1, c + 0.172], [u + 0.15, y1 + 0.002, c + 0.184], BLACK);
    s.box([u + 0.078, y1, c + 0.17], [u + 0.09, y1 + 0.011, c + 0.186], STEEL);
    s.box([u + 0.145, y1, c - 0.185], [u + 0.172, y1 + 0.005, c - 0.155], STEEL);
    s.box([u + 0.128, y1, c - 0.183], [u + 0.134, y1 + 0.004, c - 0.177], ORANGE);
  }
  // The mixer between them: knobs in three rows, three faders, a row of small lights.
  s.box([u - 0.17, y0, z - 0.115], [u + 0.18, y1 + 0.012, z + 0.115], BLACK);
  const top = y1 + 0.012;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const knob = new Shape(), at = [u - 0.14 + i * 0.043, top, z - 0.082 + j * 0.0547] as const;
      lathe(knob, [[0, 0.0088], [0.013, 0.0076], [0.0145, 0]], 10, i % 2 ? STEEL : PALE);
      s.put(knob, toward(at, [at[0], 9, at[2]]));
    }
  }
  for (const k of [-1, 0, 1]) {
    s.box([u + 0.05, top, z + k * 0.062 - 0.0022], [u + 0.118, top + 0.0012, z + k * 0.062 + 0.0022], CASE);
    s.box([u + 0.07 + 0.016 * k, top, z + k * 0.062 - 0.009], [u + 0.081 + 0.016 * k, top + 0.012, z + k * 0.062 + 0.009], PALE);
  }
  s.box([u + 0.15, top, z - 0.05], [u + 0.154, top + 0.0012, z + 0.05], CASE);
  s.box([u + 0.143, top, z - 0.008], [u + 0.161, top + 0.012, z + 0.008], PALE);
  for (let i = 0; i < 9; i++) for (const k of [-1, 1]) s.box([u - 0.13 + i * 0.013, top, z + k * 0.0035 - 0.0022], [u - 0.121 + i * 0.013, top + 0.0018, z + k * 0.0035 + 0.0022], i < 3 ? ORANGE : BLUE, 1, '-y');
  return s;
}

/** A platter with a record on it, lying at nought. */
function record(): Shape {
  const s = new Shape(), up = toward([0, 0, 0], [0, 1, 0]), d = new Shape();
  lathe(d, [[-0.018, 0.146], [-0.004, 0.148], [-0.002, 0.146]], 40, STEEL);
  lathe(d, [[-0.0025, RECORD], [0, RECORD], [0.0003, RECORD - 0.004], [0, 0.052]], 40, VINYL);
  lathe(d, [[0.0004, 0.052], [0.0006, 0.004]], 30, LABEL);
  lathe(d, [[0, 0.0036], [0.012, 0.003], [0.013, 0]], 8, STEEL);
  s.put(d, up);
  // What shows that it turns: a stripe over the label and a sticker near the rim.
  s.box([0.012, 0.0006, -0.004], [0.049, 0.0011, 0.004], BLACK, 1, '-y');
  s.box([-0.118, 0.0003, -0.006], [-0.09, 0.0009, 0.006], PALE, 1, '-y');
  return s;
}

/** The mirror ball about its middle, with the wire it hangs from. */
function ball(fine: boolean): Shape {
  const s = new Shape(), rows = fine ? ROWS : 14;
  const p = (lat: number, a: number, r: number): [number, number, number] => [r * Math.cos(lat) * Math.cos(a), r * Math.sin(lat), r * Math.cos(lat) * Math.sin(a)];
  for (let i = 0; i < rows; i++) {
    const [lo, hi] = [i, i + 1].map((k) => (k / rows - 0.5) * Math.PI + (k === i ? 0.005 : -0.005));
    const n = fine ? inRow(i) : Math.max(4, Math.round(2 * rows * Math.cos((lo + hi) / 2)));
    for (let j = 0; j < n; j++) {
      const [b0, b1] = [(j + 0.04) / n, (j + 0.96) / n].map((k) => k * 2 * Math.PI);
      s.face([p(lo, b1, RADIUS), p(lo, b0, RADIUS), p(hi, b0, RADIUS), p(hi, b1, RADIUS)], p((lo + hi) / 2, (b0 + b1) / 2, 1), MIRROR);
    }
  }
  const core = new Shape();
  lathe(core, Array.from({ length: 13 }, (_, i): [number, number] => [-(RADIUS - 0.008) * Math.cos((i / 12) * Math.PI), Math.max(0.0001, (RADIUS - 0.008) * Math.sin((i / 12) * Math.PI))]), 20, CORE);
  lathe(core, [[RADIUS - 0.02, 0.05], [RADIUS + 0.02, 0.05], [RADIUS + 0.03, 0.02], [RADIUS + 0.06, 0.02], [RADIUS + 0.06, 0]], 16, STEEL);
  lathe(core, [[RADIUS + 0.05, 0.0045], [6, 0.0045]], 6, STEEL);
  s.put(core, toward([0, 0, 0], [0, 1, 0]));
  return s;
}

/** A lamp: a black can, its lens at nought, shining along z. */
function can(): Shape {
  const s = new Shape();
  lathe(s, [[-0.3, 0], [-0.3, 0.05], [-0.27, 0.075], [-0.06, 0.09], [0, 0.098], [0.004, 0.09], [-0.03, 0.082]], 16, BLACK);
  lathe(s, [[-0.03, 0.083], [-0.028, 0.0001]], 16, PALE);
  return s;
}

/** The bar under the arch with the three lamps on it, and the brackets of the others. */
function bars(): Shape {
  const s = new Shape(), rod = (a: readonly [number, number, number], b: readonly [number, number, number], r: number) => {
    const bar = new Shape();
    lathe(bar, [[0, r], [Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), r]], 8, BLACK);
    s.put(bar, toward(a, b));
  };
  rod([0.75, 8.28, -1.3], [0.75, 8.28, 1.3], 0.024);
  for (const z of [-1.1, 1.1]) rod([0.75, 8.28, z], [0.75, 9.9, z], 0.004);
  LAMPS.forEach(([u, y, n], i) => (i < 6 ? rod([u, y + 0.13, -n], [u, y + 0.13, -Math.sign(n) * 4.78], 0.014) : rod([u, y + 0.1, -n], [u, y + 0.18, -n], 0.012)));
  return s;
}

/** The lamps' beams in the air: a cone each, brightest through its middle, fainter the further it goes. */
function beams(light: ChurchLight): THREE.Mesh {
  const SIDES = 20, P: number[] = [], I: number[] = [];
  LAMPS.forEach((_, i) => {
    for (let k = 0; k < 2; k++) for (let a = 0; a <= SIDES; a++) P.push((a / SIDES) * 2 * Math.PI, k, i);
    const o = i * 2 * (SIDES + 1);
    for (let a = 0; a < SIDES; a++) I.push(o + a, o + a + 1, o + a + SIDES + 2, o + a, o + a + SIDES + 2, o + a + SIDES + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    name: 'church party beams', transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { ...light.air },
    vertexShader: /* glsl */ `
      uniform vec3 cpUp[ ${LAMPS.length} ]; uniform vec3 cpTo[ ${LAMPS.length} ]; uniform vec4 cpCan[ ${LAMPS.length} ];
      varying vec3 vP; flat varying vec3 vFrom; flat varying vec3 vAxis; flat varying vec3 vColour; flat varying float vWide;
      void main() {
        int i = int( position.z + 0.5 );
        vec3 from = cpCan[ i ].xyz * vec3( 1.0, 1.0, - 1.0 ), axis = cpTo[ i ] * vec3( 1.0, 1.0, - 1.0 );
        vec3 s = normalize( cross( axis, abs( axis.y ) > 0.9 ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 1.0, 0.0 ) ) ), t = cross( axis, s );
        float far = position.y * 21.0;
        vec3 p = from + axis * far + ( s * cos( position.x ) + t * sin( position.x ) ) * ( 0.08 + far * cpCan[ i ].w );
        vFrom = ( modelMatrix * vec4( from, 1.0 ) ).xyz; vAxis = normalize( mat3( modelMatrix ) * axis ); vWide = cpCan[ i ].w;
        // From inside it, it would lie over all of the picture: hardly any of it then.
        vec3 eye = cameraPosition - vFrom;
        float deep = dot( eye, vAxis );
        vColour = cpUp[ i ] * ( deep < 0.0 ? 1.0 : mix( 0.1, 1.0, smoothstep( 0.7, 1.7, length( eye - vAxis * deep ) / ( 0.08 + deep * vWide ) ) ) );
        vec4 w = modelMatrix * vec4( p, 1.0 );
        vP = w.xyz;
        gl_Position = cpUp[ i ].g > 0.0 ? projectionMatrix * viewMatrix * w : vec4( 2.0, 2.0, 2.0, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP; flat varying vec3 vFrom; flat varying vec3 vAxis; flat varying vec3 vColour; flat varying float vWide;
      void main() {
        // The line of sight, and how near it comes to the beam's middle.
        vec3 d = normalize( vP - cameraPosition ), o = cameraPosition - vFrom;
        float b = dot( d, vAxis ), e = dot( o, vAxis ), c = dot( o, d ), k = max( 1.0 - b * b, 0.03 );
        float t = max( ( b * e - c ) / k, 0.0 ), along = e + t * b;
        if ( along < 0.02 ) discard;
        vec3 near = o + d * t - vAxis * along;
        float r = 0.08 + along * vWide, off = length( near ) / r;
        if ( off > 1.0 ) discard;
        float mid = 1.0 - off * off;
        float through = 2.0 * r * mid * mid / sqrt( k );
        vec3 c_ = vColour * through / ( 1.2 + along * along ) * 0.0062;
        gl_FragColor = vec4( min( c_, vec3( 8.0 ) ), 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.name = 'church party beams';
  m.frustumCulled = false;
  m.userData.ignoreRay = m.userData.noAO = true;
  m.renderOrder = 4;
  return m;
}

/** Of the church's rooms, which one the nave and the choir are (tools/church_plan.py). */
const NAVE = 0;
const CHOIR = 2;
const room = (m: THREE.Mesh): number => (m.geometry.attributes.more as THREE.BufferAttribute).array[3];

export class ChurchThings {
  /** On the church's plan: x along it, y over the ground, z to the south */
  readonly root = new THREE.Group();
  /** On the lever's own */
  readonly lever = new THREE.Group();
  readonly all = new THREE.Group();
  readonly records: THREE.Mesh[] = [];
  readonly ball: THREE.Mesh;
  private readonly party = new THREE.Group();
  private readonly cans: THREE.Mesh[] = [];
  private readonly stick: THREE.Mesh;
  private readonly made: { dispose(): void }[] = [];

  /** Made for the church's rooms as they are drawn now; null: they aren't there. */
  static on(light: ChurchLight): ChurchThings | null {
    const of = (r: number) => light.meshes.find((m) => (m.material as THREE.Material).name === 'church things' && !m.userData.ours && m.geometry.attributes.lit && room(m) === r);
    const [choir, nave] = [of(CHOIR), of(NAVE)], u = choir && fed(plainOf(choir.material as THREE.Material));
    return choir && nave && u ? new ChurchThings(choir, nave, u, light) : null;
  }

  private constructor(choir: THREE.Mesh, nave: THREE.Mesh, u: Uniforms, light: ChurchLight) {
    const own = plainOf(choir.material as THREE.Material), fine = !(own as THREE.MeshBasicMaterial).isMeshBasicMaterial;
    const colours = palette(u, MADE, NUMBERS), material = Object.assign(ours(own, colours), { userData: { ...own.userData, ours: true } }), grain = (u.spGrain.value as number) || 0.001;
    this.made.push(colours, material);
    this.root.position.set(CHURCH_AT.x, CHURCH_AT.ground, CHURCH_AT.z);
    this.root.rotation.y = CHURCH_AT.yaw;
    this.lever.position.set(CHURCH_SWITCH.x, CHURCH_SWITCH.y, CHURCH_SWITCH.z);
    this.lever.rotation.y = CHURCH_SWITCH.yaw;
    this.all.add(this.root, this.lever);
    this.all.updateMatrixWorld(true);
    const round = (on: THREE.Object3D, from: THREE.Mesh, at: readonly [number, number, number], reach: number) => {
      from.updateWorldMatrix(true, false);
      return new LightRound(from.geometry, new THREE.Matrix4().copy(on.matrixWorld).invert().multiply(from.matrixWorld), at, reach);
    };
    const mesh = (s: Shape, l: LightRound, on: THREE.Object3D): THREE.Mesh => {
      const g = l.dress(s, grain), m = new THREE.Mesh(g, material);
      m.receiveShadow = fine;
      m.userData.ignoreRay = m.userData.ours = true;
      this.made.push(g);
      on.add(m);
      return m;
    };
    const back = round(this.lever, choir, [0, 0, 0.05], 0.7);
    mesh(plate(), back, this.lever);
    this.stick = mesh(handle(), back, this.lever);
    this.stick.position.set(...PIVOT);
    this.pull(0);
    const top = round(this.root, choir, [DECKS.u - 0.15, TOP + 0.1, -DECKS.n], 0.9);
    this.root.add(this.party);
    mesh(desk(), top, this.party);
    const disc = record();
    for (const k of [-1, 1]) {
      const r = mesh(disc, top, this.party);
      r.position.set(DECKS.u, DECKS.y, -DECKS.n + k * DECKS.apart);
      this.records.push(r);
    }
    const high = round(this.root, nave, [BALL[0], BALL[1], -BALL[2]], 7);
    this.ball = mesh(ball(fine), high, this.party);
    if (fine) {
      const vault = round(this.root, nave, [-4, 6, 0], 6);
      mesh(bars(), vault, this.party);
      const one = can();
      LAMPS.forEach(([x, y, n]) => {
        const m = mesh(one, vault, this.party);
        m.position.set(x, y, -n);
        this.cans.push(m);
      });
      const air = beams(light);
      this.made.push(air.geometry, air.material as THREE.Material);
      this.party.add(air);
    }
  }

  /** The lever: 0 up (off) to 1 over (on). */
  pull(k: number): void {
    this.stick.rotation.x = -angleOf(k);
  }

  /** `turn`: the ball's (rad); `down`: how far it has come; `spun`: how far each record has gone round. */
  show(light: ChurchLight, turn: number, spun: readonly [number, number]): void {
    const { show } = light;
    this.party.visible = show.decks || show.ball > 0;
    if (!this.party.visible) return;
    this.party.children.forEach((c) => (c.visible = c === this.ball ? show.ball > 0.01 : show.decks || show.ball > 0));
    this.ball.position.set(BALL[0], VAULT + (BALL[1] - VAULT) * show.ball, -BALL[2]);
    this.ball.rotation.y = turn;
    this.records.forEach((r, i) => (r.rotation.y = -spun[i]));
    this.cans.forEach((c, i) => {
      const to = light.to.value[i];
      c.quaternion.setFromUnitVectors(_z, _v.set(to.x, to.y, -to.z));
    });
  }

  dispose(): void {
    for (const m of this.made) m.dispose();
    this.root.removeFromParent();
    this.lever.removeFromParent();
  }
}

const [_v, _z] = [new THREE.Vector3(), new THREE.Vector3(0, 0, 1)];
