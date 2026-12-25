import * as THREE from 'three';
import type { HomeHead } from './homeRoomsFile';

/**
 * What a home's windows mirror of the room before them (world/homeRooms.ts). By day, with so much more light outside, one
 * hardly sees it (`evening`); in the evening, with
 * the dark outside, the lamps, the walls and the furniture stand in the glass. It lies over what is seen through a pane and is
 * read from the pictures of the rooms seen all round (cafeRoomsLook.ts spMirror), so nothing is drawn a second time.
 *
 * The small lamps, a few texels in those pictures, would run out to a smudge there: they are taken out of the picture and
 * worked out one by one.
 *
 * From inside only: a pane's outer face mirrors the street (world/glassLook.ts). A sheet of glass that stands in a room has
 * the room on both its sides, or another one on each: it mirrors them by day as by night.
 */

/** Metres from the wall's outer face: behind the frames as one sees them from inside, never in the wall's own plane */
const IN = 0.03;
/** How much of it is left by day: the rooms are drawn brighter against the street than an eye would have them */
const BY_DAY = 0.22;
/** What comes straight at it that a window sends back (two panes with a coating), and a single sheet indoors */
const WINDOW = 0.14;
const SHEET = 0.08;
/** Satin glass: what its etched face throws back of the room, run together; and how far before the pane (metres) that lies */
const SATIN = 0.1;
const BEFORE = 0.0015;

const VERT = /* glsl */ `
attribute float room;
uniform vec3 spAt; uniform vec4 spAxes;
varying vec3 vRoom; varying vec3 vLook; varying vec3 vFacing; flat varying float vOf;
vec3 along( vec3 v ) { return vec3( dot( v.xz, spAxes.xy ), v.y, dot( v.xz, spAxes.zw ) ); }
void main() {
  vec4 w = modelMatrix * vec4( position, 1.0 );
  vRoom = along( w.xyz - spAt );
  vLook = along( w.xyz - cameraPosition );
  vFacing = along( mat3( modelMatrix ) * normal );
  vOf = room;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/** `pmFlat` of what comes straight at it, most of what comes along it; `pmRough`: how far it runs together. */
const FRAG = /* glsl */ `
varying vec3 vLook; varying vec3 vFacing; flat varying float vOf;
uniform float pmStrong; uniform float pmFlat; uniform float pmRough;
void main() {
  vec3 look = normalize( vLook ), n = normalize( vFacing );
  int of = int( abs( vOf ) + 0.5 ) - 1;
  float c = - dot( look, n ), fine = length( fwidth( look ) );
  if ( c < 0.0 ) {
    if ( vOf > 0.0 ) discard; // the outside of a window
    c = - c; n = - n;         // a door's leaf swings: the room is on either side of it
  }
  vec3 ray = reflect( look, n ), seen = spMirror( of, vRoom, ray, pmRough );
  #ifdef PM_LAMPS
  if ( pmRough < 0.5 ) {
    // The picture gives the room, up to a wall beside a lamp; the bulbs and the spots stand in the glass sharp, where they hang.
    vec3 lo = spLo[ of ], hi = spHi[ of ], p = clamp( vRoom, lo + 0.01, hi - 0.01 );
    vec3 wall = ( mix( lo, hi, step( 0.0, ray ) ) - p ) / ( abs( ray ) + 1e-4 ) * sign( ray + 1e-6 );
    vec3 from = normalize( p + ray * max( min( wall.x, min( wall.y, wall.z ) ), 0.0 ) - spEye[ of ] ); // where spMirror looks in the picture
    float own = 0.0, sharp = 0.0;
    for ( int i = int( pmOf[ of ].x ); i < int( pmOf[ of ].y ); i ++ ) {
      vec4 lamp = pmLamps[ i ];
      vec3 to = lamp.xyz - vRoom, there = lamp.xyz - spEye[ of ];
      float t = lamp.w > 0.0 ? dot( to, ray ) : to.y / max( ray.y, 1e-4 ); // one in the ceiling is flat, and looks down
      float soft = fine * ( length( vLook ) + t ), off = length( to - ray * t ) - abs( lamp.w );
      if ( t > 0.0 ) sharp += 1.0 - smoothstep( - soft, soft, off );
      own = max( own, 1.0 - smoothstep( 1.0, 1.7, length( from * length( there ) - there ) / ( abs( lamp.w ) + 0.03 * length( there ) ) ) );
    }
    seen = mix( min( seen, SP_LAMPS_SEEN( of ) * 0.7 + spDaySeen * SP_BRIGHT ), SP_LAMPS_SEEN( of ) * spMean[ of ].x + spDaySeen * spMean[ of ].y, own );
    seen += SP_LAMPS_SEEN( of ) * vec3( 14.0, 9.5, 5.1 ) * ( sharp * spPower );
  }
  #endif
  gl_FragColor = vec4( seen * ( pmStrong * ( pmFlat + 0.8 * ( 1.0 - pmRough ) * pow( max( 1.0 - c, 0.0 ), 4.0 ) ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The small bright lamps (head.shine), room by room: each one's place in the rooms' own axes and how wide it is, and for every
 * room where its own begin and end in that list.
 */
export function shining(head: Pick<HomeHead, 'corner' | 'u' | 'd' | 'rooms' | 'shine'>): { lamps: THREE.Vector4[]; of: THREE.Vector2[] } {
  const rows = [...(head.shine ?? [])].sort((a, b) => a[0] - b[0]);
  const lamps = rows.map(([, x, y, z, wide]) => {
    const [dx, dz] = [x - head.corner[0], z - head.corner[1]];
    return new THREE.Vector4(dx * head.u[0] + dz * head.u[1], y, dx * head.d[0] + dz * head.d[1], wide);
  });
  const of = head.rooms.map((_, room) => {
    const from = rows.findIndex((r) => r[0] === room);
    return from < 0 ? new THREE.Vector2(0, 0) : new THREE.Vector2(from, from + rows.filter((r) => r[0] === room).length);
  });
  return { lamps, of };
}

/** Upright sheets, four corners each, with the number of the room they mirror (from 1; less than 0: from both sides). */
class Sheets {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly r: number[] = [];

  add(corners: THREE.Vector3[], normal: THREE.Vector3, room: number): void {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(...corners[i].toArray());
      this.n.push(...normal.toArray());
      this.r.push(room);
    }
  }

  get geometry(): THREE.BufferGeometry | null {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('room', new THREE.Float32BufferAttribute(this.r, 1));
    return g;
  }
}

/** The sheet in the middle of a thin block of glass: its corners, the way it faces, and how thick the block is. */
export function middleSheet(box: THREE.Box3): { corners: THREE.Vector3[]; normal: THREE.Vector3; thick: number } {
  const size = box.getSize(new THREE.Vector3()).toArray(), mid = box.getCenter(new THREE.Vector3()).toArray();
  const thin = size.indexOf(Math.min(...size)), [a, b] = [0, 1, 2].filter((i) => i !== thin);
  const corner = (i: number, j: number) => {
    const v = [...mid];
    v[a] += (i * size[a]) / 2;
    v[b] += (j * size[b]) / 2;
    return new THREE.Vector3(...v);
  };
  return { thick: size[thin], corners: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], normal: new THREE.Vector3(...[0, 1, 2].map((i) => (i === thin ? 1 : 0))) };
}

export interface PaneMirrors {
  /** The windows' (the clear ones', the satin ones'), in the rooms' own model */
  windows: THREE.Mesh[];
  /** The glass doors', each in its leaf */
  doors: { mesh: THREE.Mesh; leaf: THREE.Object3D }[];
  /** Those of the sheets that stand in the rooms, each in its sheet */
  sheets: { mesh: THREE.Mesh; leaf: THREE.Object3D }[];
  /** 0 by day to 1 in the evening */
  evening(share: number): void;
  /** Whether the eye is in the rooms: only then do they mirror them */
  inside(on: boolean): void;
  dispose(): void;
}

/**
 * `mirror`: the look's (cafeRoomsLook.ts); `leaf`: the door system's leaf of a door, or null; `upright`: the sheets of glass
 * that stand in the rooms, `roomOf`: the room a place in the world lies in, or -1; `satinGlass`: that of every home (world/satinGlass.ts).
 */
export function paneMirrors(
  head: HomeHead, mirror: { pars: string; uniforms: Record<string, { value: unknown }> }, leaf: (door: string, panel: number) => THREE.Object3D | null,
  upright: THREE.Mesh[] = [], roomOf: (at: THREE.Vector3) => number = () => -1, satinGlass: THREE.Material | null = null,
): PaneMirrors {
  const { lamps, of } = shining(head);
  const lit = lamps.length ? `#define PM_LAMPS\nuniform vec4 pmLamps[ ${lamps.length} ]; uniform vec2 pmOf[ SP_ROOMS ];\n` : '';
  const glassy = (flat: number, strong: { value: number }, rough = 0) => {
    const m = new THREE.ShaderMaterial({
      name: 'home panes', vertexShader: VERT, fragmentShader: `#define SP_SMOOTH\n${mirror.pars}${lit}${FRAG}`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
    });
    m.uniforms = { ...mirror.uniforms, spDaySeen: sky, pmStrong: strong, pmFlat: { value: flat }, pmRough: { value: rough }, pmLamps: { value: lamps }, pmOf: { value: of } } as typeof m.uniforms; // the rooms' own values: they follow the lamps and the day
    return m;
  };
  const strong = { value: 1 }, sky = { value: new THREE.Color() };
  const material = glassy(WINDOW, strong), indoors = glassy(SHEET, { value: 1 }), etched = glassy(SATIN, { value: 1 }, 0.8);
  const make = (g: THREE.BufferGeometry, look = material) => {
    const m = new THREE.Mesh(g, look);
    m.userData.ignoreRay = true;
    m.raycast = () => {};
    m.visible = false;
    return m;
  };
  const wall = new Sheets(), soft = new Sheets();
  const doors: PaneMirrors['doors'] = [];
  // A satin pane in a door that has a glass of its own for the street (world/doors.ts): from inside, that let a lit path stand sharp in it.
  const satins: [pane: THREE.Mesh, own: THREE.Material][] = [];
  // From the rooms' own axes to the model's.
  const at = (u: number, y: number, d: number) => new THREE.Vector3(head.corner[0] + u * head.u[0] + d * head.d[0], y, head.corner[1] + u * head.u[1] + d * head.d[1]);
  for (const [a, b, u0, d0, u1, d1, y0, y1, door, glass, satin] of head.through) {
    if (!(glass || satin) || (a >= 0 && b >= 0)) continue;
    const room = a >= 0 ? a : b;
    if (door) {
      for (let i = 0; ; i++) {
        const o = leaf(door, i);
        if (!o) break;
        const own = new Sheets();
        o.updateWorldMatrix(true, true);
        const back = o.matrixWorld.clone().invert();
        o.traverse((c) => {
          const m = c as THREE.Mesh;
          if (!m.isMesh || !(m.material as THREE.Material).transparent) return;
          m.geometry.computeBoundingBox();
          const { corners, normal, thick } = middleSheet(m.geometry.boundingBox!);
          const to = back.clone().multiply(m.matrixWorld);
          if (!satin) return own.add(corners.map((v) => v.applyMatrix4(to)), normal.transformDirection(to), -(room + 1));
          if (satinGlass && m.material !== satinGlass) satins.push([m, m.material as THREE.Material]);
          // One sees no sheet in the middle of a satin pane: one before each of its faces.
          for (const side of [1, -1]) {
            const out = normal.clone().multiplyScalar(side);
            own.add(corners.map((v) => v.clone().addScaledVector(out, thick / 2 + BEFORE).applyMatrix4(to)), out.transformDirection(to), room + 1);
          }
        });
        const g = own.geometry;
        if (g) doors.push({ mesh: make(g, satin ? etched : material), leaf: o });
      }
      continue;
    }
    // Into the room: towards the middle of it.
    const [eu, , ed] = head.seen[room];
    const wide = Math.hypot(u1 - u0, d1 - d0);
    let [nu, nd] = [-(d1 - d0) / wide, (u1 - u0) / wide];
    if ((eu - u0) * nu + (ed - d0) * nd < 0) [nu, nd] = [-nu, -nd];
    const deep = satin && satin < 1 ? satin + BEFORE : IN; // (1: a file from before it said how deep)
    const [iu, id] = [nu * deep, nd * deep];
    const normal = new THREE.Vector3(nu * head.u[0] + nd * head.d[0], 0, nu * head.u[1] + nd * head.d[1]);
    (satin ? soft : wall).add([at(u0 + iu, y0, d0 + id), at(u1 + iu, y0, d1 + id), at(u1 + iu, y1, d1 + id), at(u0 + iu, y1, d0 + id)], normal, room + 1);
  }
  const sheets: PaneMirrors['sheets'] = [];
  for (const o of upright) {
    o.updateWorldMatrix(true, false);
    o.geometry.computeBoundingBox();
    const { corners, normal } = middleSheet(o.geometry.boundingBox!);
    const mid = corners[0].clone().add(corners[2]).multiplyScalar(0.5);
    const own = new Sheets();
    // Each side the room before it.
    for (const side of [1, -1]) {
      const out = normal.clone().multiplyScalar(side);
      const room = roomOf(mid.clone().addScaledVector(out, 0.2).applyMatrix4(o.matrixWorld));
      if (room >= 0) own.add(corners, out, room + 1);
    }
    const g = own.geometry;
    if (g) sheets.push({ mesh: make(g, indoors), leaf: o });
  }
  const satinSeen = (inside: boolean) => satins.forEach(([pane, own]) => (pane.material = inside ? satinGlass! : own));
  const windows = [[wall, material], [soft, etched]].flatMap(([s, look]) => ((s as Sheets).geometry ? [make((s as Sheets).geometry!, look as THREE.ShaderMaterial)] : []));
  return {
    windows, doors, sheets,
    evening(share) {
      strong.value = BY_DAY + (1 - BY_DAY) * share;
      sky.value.copy(mirror.uniforms.spDaySeen.value as THREE.Color).multiplyScalar(1 - 0.92 * share); // the windows in the picture are as dark as the street by then
    },
    inside(on) {
      for (const m of [...windows, ...[...doors, ...sheets].map((d) => d.mesh)]) m.visible = on;
      satinSeen(on);
    },
    dispose() {
      satinSeen(false);
      for (const w of windows) w.geometry.dispose();
      for (const d of [...doors, ...sheets]) {
        d.mesh.removeFromParent();
        d.mesh.geometry.dispose();
      }
      for (const m of [material, indoors, etched]) m.dispose();
    },
  };
}
