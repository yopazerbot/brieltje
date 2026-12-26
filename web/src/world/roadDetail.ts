import * as THREE from 'three';
import { phone } from '../device';
import data from '../data/roadDetail.json';
import type { Bed } from './roadFeel';
import type { Verged } from './roadVerges';
import type { Paved } from './seamStrips';
import { streetHeights } from './streetHeight';
import { pathSides } from './edgeStrips';
import type { Prism, Surroundings } from './houseData';
import type { GroundCutter } from './groundCutter';
import { gutterRows, gutterUv, leanGutters } from './gutter';
import { GroundLayers, groundLayers, RANK, runNow, runSoon, weightsIn, type Cuts, type Pt } from './groundLayers';
import { layTriangle, type Fit, type Laid } from './groundSheet';
import { blockMaterial, claimPrism, prismGeometry } from './houseMeshes';
import { solidNormals } from './normals';
import { slabJoints } from './slabJoints';
import { terrain } from './terrain';
import { tileKey, type Piece } from './tiles';

/**
 * The streets in detail (tools/road_detail.py measures them, from the GRB and a Street View tour): in place of the
 * village data's plain road surface, each street as it is. Kapellenhoek's concrete slabs with their sealed joints
 * and cracks, gutters of setts with cast-iron gullies, kerbs, pavers on the pavements, manholes and its dashed
 * centre line by the church square; Briel's narrow concrete widened with asphalt, its old lanes; Kerkhofstraat's
 * asphalt between light setts; gravel and earth shoulders where the grass comes up to the road; the footpaths in
 * concrete tiles, pavers or gravel; the school's plateau with its zebra crossing; the give-way line at Kapelleweg.
 *
 * Everything is built along each street's stations (every 2.5 m): the surfaces as strips across the street with
 * their texture running along it and their colour per vertex (darker wheel tracks and edges, each concrete slab a
 * shade of its own), the paint, joints, cracks and iron as flat shapes a few millimetres above. The pieces go into
 * the tiles like the rest of the surroundings (world/tiles.ts): one draw call per material for each set of tiles,
 * the paint among the small details. The surfaces share the village's materials (the pavers, concrete and gravel
 * with their tint per vertex), so they add no graphics memory but the concrete road's texture, and they replace
 * the road surface they cover pixel for pixel. The old road blocks stay for walking on; the pavements and the
 * school's plateau get blocks of their own, a few centimetres high (a kerb is no wall: the player steps up 50 cm,
 * a car rolls over 30).
 *
 * In Smetlede's centre, whose grey clinkers the village data draws: the parking bays on the church square in darker
 * clinkers edged with a row of light ones, and the chip shop's forecourt by the school in the square's clinkers
 * (`patches`, from data/smetlede.json), laid a few centimetres over the paving they lie on.
 */

interface Run {
  name: string;
  pf: string;
  /** Metres along the street at the first station */
  s0: number;
  /** The stations, x and z */
  p: number[];
  /** The carriageway's half width either side of each station (+ normal, then - normal) */
  w: number[];
  /** Per station: 1, 2 a kerb on the + or - side; 4, 8 lowered there (a drive) */
  k: number[];
  /** Per station and side: beyond a kerb the pavement's width, else the paved apron before the grass */
  q: number[];
}

interface Spot {
  x: number;
  z: number;
  /** Along the street (unit) */
  u: [number, number];
  /** Half widths across it */
  w: [number, number];
}

interface Detail {
  hide: string[];
  runs: Run[];
  fills: { m: string; r: number[][] }[];
  /** Clinkers laid over the village's paving in a tint of their own (the square's bays, the chip shop's forecourt) */
  patches?: { t: string; r: number[][] }[];
  school: { p: number[]; w: number[]; x: [number, number]; red: [number, number] };
  zebras: Spot[];
  teeth: Spot[];
}

const DETAIL = data as unknown as Detail;

type Surface = 'concrete' | 'asphalt' | 'pavers' | 'tiles' | 'gravel' | 'clinker';

/** How each kind of street looks (tools/road_detail.py's PROFILES say which street is which). */
interface Profile {
  road: Surface;
  tint: string;
  /** Concrete: metres between the joints across, a joint down the middle (wide roads), the share of slabs cracked */
  slab?: number;
  centreJoint?: boolean;
  cracks?: number;
  /** A concrete core this wide either side of the centre line, asphalt in this tint beyond it (Briel) */
  core?: number;
  edge?: string;
  /** Concrete: a strip of another surface down the middle of the carriageway, `w` either side of it */
  middle?: { w: number; m: Surface; tint: string };
  /**
   * Beside a kerb: the gutter of setts, the kerb, the pavement. `setts`: where there is no kerb, the setts lie just
   * outside the carriageway, and the road surface beyond them (the apron) is in `apron` (else the carriageway's).
   */
  gutter?: { w: number; tint: string };
  setts?: boolean;
  apron?: Surface;
  /** The apron's colour (else the pavements') */
  apronTint?: string;
  /** The apron on the run's - side where it differs from the + side's (`apron`, `apronTint`) */
  apronMinus?: { m: Surface; tint: string };
  kerb?: { h: number; tint: string };
  walk?: { m: Surface; tint: string };
  /** The pavement on the run's - side where it differs from the + side's (`walk`) */
  walkMinus?: { m: Surface; tint: string };
  /** Where no kerb: gravel or earth between the road and the grass, this wide */
  shoulder?: { w: number; tint: string };
  /** A dashed white centre line */
  dash?: boolean;
  /** Metres between the gullies in the gutters and between the manholes down the middle */
  gullies?: number;
  manholes?: number;
  /** How much darker the wheel tracks are (0 to 1) */
  wear: number;
  /** A footpath: just its surface, a little above the grass */
  path?: boolean;
}

const SETTS = '#8d8b86';
const KERB_TINT = '#b6b8b8';
const PAVERS = '#aaa8a3';
const EARTH = '#8c7f6a';
/** A rough verge of earth and gravel where the road surface of the open data runs on beside a lane in the fields. */
const VERGE_EARTH = '#7a725f';
/** The worn verge's colour where the earth at the road's edge runs out into the grass. */
const VERGE = new THREE.Color('#6d7148');
/** What gathers along a street's edges: silt and earth in the gutter, against the kerb and at the pavement's back. */
const SILT = new THREE.Color('#6a6253');
/** Metres: a kerbstone's length (the joints between them show). */
const KERBSTONE = 1;
const KH: Profile = {
  road: 'concrete', tint: '#a39c8e', slab: 5, centreJoint: true, cracks: 0.2, gutter: { w: 0.32, tint: SETTS }, kerb: { h: 0.11, tint: KERB_TINT },
  walk: { m: 'pavers', tint: PAVERS }, shoulder: { w: 0.4, tint: '#a19a8d' }, gullies: 24, manholes: 45, wear: 0.34,
};
/**
 * The outer streets in concrete (PROFILES.concrete). Mid grey slabs, as worn as Kapellenhoek's; the road surface
 * the open data has beyond the carriageway where there is no kerb (the apron: forecourts, the strip in front of the
 * gardens) in darker grey pavers, so the street reads as wide as its slabs and not as the whole apron; the
 * pavements in a darker grey than the road and the kerbs in a lighter one (the street-level pictures of 15 Nov 2026,
 * compared by eye; nothing taken from them).
 */
const OUTER: Profile = {
  road: 'concrete', tint: '#a0988a', slab: 5, centreJoint: true, cracks: 0.3, gutter: { w: 0.32, tint: SETTS }, kerb: { h: 0.1, tint: '#a3a5a5' },
  walk: { m: 'pavers', tint: '#8e8c88' }, apron: 'pavers', apronTint: '#8b8985', shoulder: { w: 0.4, tint: '#857f72' }, gullies: 25, manholes: 50, wear: 0.34,
};
const PROFILES: Record<string, Profile> = {
  // Kapellenhoek: pale worn concrete slabs, setts, kerbs and pavers where houses stand, gravel where they don't;
  // by the church square a dashed centre line. The pale concrete here, on Kapelleweg and in Briel is tinted so it
  // reads at about two thirds of white in the sun (19 Nov 2026: a tenth darker; it came out near white).
  kh: KH,
  kh_dash: { ...KH, dash: true },
  // Kapelleweg: a narrow concrete lane between grass and gravel.
  kw: { road: 'concrete', tint: '#a69f91', slab: 5, cracks: 0.3, shoulder: { w: 0.35, tint: EARTH }, wear: 0.2 },
  // Its last stretch, by the new terrace at Molenhoek's end: two pale concrete strips with dark clinkers between
  // them, the verge up to the gardens bare earth, not yet finished.
  kw_path: {
    road: 'concrete', tint: '#aba8a1', slab: 5, cracks: 0, middle: { w: 0.45, m: 'clinker', tint: '#4d4744' }, apron: 'gravel', apronTint: '#6f6a62',
    wear: 0.06,
  },
  // Briel: narrow concrete, widened with grey asphalt along both edges.
  briel: {
    road: 'concrete', tint: '#a49d90', slab: 5, cracks: 0.25, core: 1.75, edge: '#87837b', gutter: { w: 0.3, tint: SETTS }, kerb: { h: 0.1, tint: KERB_TINT },
    walk: { m: 'pavers', tint: PAVERS }, shoulder: { w: 0.35, tint: EARTH }, wear: 0.26,
  },
  // Briel's old lanes (the lane by the house): cracked concrete, three metres, grass up to it.
  lane: { road: 'concrete', tint: '#9f988a', slab: 7.5, cracks: 0.85, shoulder: { w: 0.3, tint: EARTH }, wear: 0.16 },
  // Kerkhofstraat: dark asphalt between light setts (with or without a kerb), low kerbs, pavers.
  kerkhof: {
    road: 'asphalt', tint: '#78756f', gutter: { w: 0.45, tint: '#a3a19b' }, setts: true, apron: 'pavers', kerb: { h: 0.06, tint: KERB_TINT }, walk: { m: 'pavers', tint: PAVERS },
    shoulder: { w: 0.3, tint: EARTH }, gullies: 22, manholes: 40, wear: 0.1,
  },
  // The outer streets in concrete (the second Street View walk, 8 Nov 2026: Schildekensstraat, Serskampstraat,
  // Oud-Smetlede, Blekte, Stefaan Glorieuxstraat): grey slabs with a joint across every five metres and one
  // down the middle, a little stained; setts in the gutter and a kerb where the GRB has a pavement, pavers on it or
  // the grass the photo shows; earth and gravel at the edge where the grass comes up to the slabs.
  concrete: OUTER,
  // The same with a footpath of red-brown pavers on one side, the run's + side (Schildekensstraat west of the junction
  // with its lane, Serskampstraat by its junction with Schildekensstraat; the pictures show grey pavers across the road).
  // A dull brick red as bright as the grey pavers: in the sun as light against the road as they are on the pictures.
  concrete_red: { ...OUTER, walk: { m: 'pavers', tint: '#ad877c' }, walkMinus: OUTER.walk },
  // The same past open fields on the run's + side (Oud-Smetlede's stretches with no house or drive on that side): the
  // road surface beside the slabs there is the rough verge of the lanes in the fields; the - side keeps its pavers.
  concrete_verge: { ...OUTER, apron: 'gravel', apronTint: VERGE_EARTH, apronMinus: { m: 'pavers', tint: OUTER.apronTint! } },
  // The same verge on the run's - side only, and on both sides (Blekte's stretches through the fields; tools/road_detail.py
  // open_sides tells them apart station by station).
  concrete_verge_minus: { ...OUTER, apronMinus: { m: 'gravel', tint: VERGE_EARTH } },
  concrete_verge_both: { ...OUTER, apron: 'gravel', apronTint: VERGE_EARTH },
  // The other streets: asphalt, setts and kerbs where the GRB has a pavement.
  asphalt: {
    road: 'asphalt', tint: '#7e7b74', gutter: { w: 0.3, tint: SETTS }, kerb: { h: 0.1, tint: KERB_TINT }, walk: { m: 'pavers', tint: PAVERS },
    shoulder: { w: 0.35, tint: EARTH }, gullies: 25, manholes: 50, wear: 0.1,
  },
  // Smetlededorp's west end (tools/road_detail.py AREAS): the centre's grey concrete pavers (houseMeshes pave_grey, in
  // its tint) on the carriageway too, the kerb straight against them, grey pavers on the pavements (pictures of Aug 2026).
  dorp_pavers: {
    road: 'clinker', tint: '#c2bdb1', kerb: { h: 0.1, tint: KERB_TINT }, walk: { m: 'pavers', tint: PAVERS }, apron: 'pavers',
    shoulder: { w: 0.35, tint: EARTH }, gullies: 25, manholes: 50, wear: 0.06,
  },
  // Diepestraat south of its field stretch: asphalt with the kerb straight against it (no setts), pavers on the pavements
  // and on the forecourts beside it.
  asphalt_pavers: {
    road: 'asphalt', tint: '#807d76', kerb: { h: 0.1, tint: KERB_TINT }, walk: { m: 'pavers', tint: '#a19e98' }, apron: 'pavers',
    apronTint: '#9a9790', shoulder: { w: 0.35, tint: EARTH }, gullies: 25, manholes: 50, wear: 0.1,
  },
  lane_asphalt: { road: 'asphalt', tint: '#827e76', shoulder: { w: 0.35, tint: EARTH }, wear: 0.08 },
  // The same lane out in the fields (Serskampstraat's south leg past its houses): the road surface the open data has
  // beside the asphalt is a rough verge of earth and gravel, so the lane reads as narrow as it is between the grass.
  lane_verge: { road: 'asphalt', tint: '#827e76', apron: 'gravel', apronTint: VERGE_EARTH, shoulder: { w: 0.35, tint: EARTH }, wear: 0.08 },
  lane_loose: { road: 'gravel', tint: '#b2a690', shoulder: { w: 0.3, tint: EARTH }, wear: 0.12 },
  // The footpaths.
  path_tiles: { road: 'tiles', tint: '#b3b0a8', wear: 0, path: true },
  path_pavers: { road: 'pavers', tint: '#a3a19c', wear: 0.05, path: true },
  path_gravel: { road: 'gravel', tint: '#bfb29a', wear: 0.15, path: true },
};

/** The material behind each surface: the village's own families, tinted per vertex. */
const MATERIAL: Record<Surface, string> = { concrete: 'rd_concrete', asphalt: 'rd_asphalt', pavers: 'pave_walk', tiles: 'rd_tiles', gravel: 'gravel', clinker: 'pave_grey' };
/** What a bullet hitting each one looks and sounds like. */
const TAG: Record<Surface, string> = { concrete: 'road', asphalt: 'road', pavers: 'pave_light', tiles: 'pave_light', gravel: 'gravel', clinker: 'pave_grey' };

const KERB = 0.12; // m: the kerb's width (tools/road_detail.py measures the pavement from its back)
const LIFT = 0.006; // m: the paint, joints and iron above the surface they lie on
const ROAD_LIFT = 0.02; // m: the road over the lawn (tools/build_house.py)
/** m: how close the strips lie to the relief (world/groundSheet.ts); a carriageway lies 2 cm over the lawn */
const STREET: Fit = { rise: 0.01, fall: 0.02 };
const PATCH_LIFT = 0.03; // m: the bays and the forecourt above the village's paving (its blocks follow the relief more coarsely)
const COVER_ORDER = 0.5; // drawn with the other ground covers (world/surroundings.ts)
const SEAM = 100; // m: how far past the ring's edge the ring's set claims the village's strips (stripPiece)
/** Each part of a street's group (world/groundLayers.ts) by the street and the part: the same in the ring's set and the village's */
const STRIP_GROUPS = new Map<string, number>();
const PIECE = 10; // stations in one piece of a strip (25 m): each piece goes into the tile it lies in
const AREA = 540; // m round the plot's middle: the ring's (loaded at the start); beyond, the village's
const CX = 4.45;
const CZ = -3;

/** A hash of a few numbers, 0..1, the same every time (the slabs, cracks and wear don't change between visits). */
function hash(...v: number[]): number {
  let h = 2166136261;
  for (const x of v) {
    h ^= Math.round(x * 1000) | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return ((h >>> 0) % 100000) / 100000;
}

/** A smooth value along a street, 0..1, changing over about `scale` metres. */
function wave(s: number, scale: number, seed: number): number {
  const t = s / scale;
  const i = Math.floor(t);
  const f = t - i;
  const a = hash(i, seed);
  const b = hash(i + 1, seed);
  return a + (b - a) * f * f * (3 - 2 * f);
}

/** Geometry for one material in one tile, grown a strip at a time: positions, texture coordinates in metres, colours. */
class Mesh {
  pos: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  vertex(x: number, y: number, z: number, u: number, v: number, c: THREE.Color): number {
    this.pos.push(x, y, z);
    this.uv.push(u, v);
    this.col.push(Math.round(Math.min(1, c.r) * 255), Math.round(Math.min(1, c.g) * 255), Math.round(Math.min(1, c.b) * 255));
    return this.pos.length / 3 - 1;
  }

  /** A triangle turned to face `up` (y) or, for an upright face, away from the point (ox, oz). */
  tri(a: number, b: number, c: number, out?: [number, number]): void {
    const p = this.pos;
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const facing = out ? nx * out[0] + nz * out[1] : ny;
    if (facing >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }

  quad(a: number, b: number, c: number, d: number, out?: [number, number]): void {
    this.tri(a, b, c, out);
    this.tri(a, c, d, out);
  }

  /** A ground cover (world/houseMeshes.ts) in the tint `c`: the corners its triangles share, one vertex each. */
  cover(g: THREE.BufferGeometry, c: THREE.Color): void {
    const { position, uv } = g.attributes;
    const known = new Map<string, number>();
    for (let i = 0; i < position.count; i++) {
      const [x, z] = [position.getX(i), position.getZ(i)];
      const spot = `${x},${z}`;
      let id = known.get(spot);
      if (id === undefined) known.set(spot, (id = this.vertex(x, position.getY(i), z, uv.getX(i), uv.getY(i), c)));
      this.idx.push(id);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 3, true));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    solidNormals(g); // some of the strips' triangles have no area (world/normals.ts)
    leanGutters(this.pos, this.uv, this.idx, (i, x, y, z) => g.attributes.normal.setXYZ(i, x, y, z));
    // The upright faces (a kerb's, a step's, their ends) lit as turned 60 degrees up. Such a face is a hand high over
    // the street, and most of its light is what the sunlit street throws back and the open sky over it; the hemisphere
    // light gives an upright face neither, and on the side turned from the sun it drew black (a kerb's face 5 % of the
    // street's brightness, a hard black strip along the road). Turned up, it takes the sky's light as the street does,
    // and the sun only on the side the sun is on.
    const n = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < n.count; i++) {
      const h = Math.hypot(n.getX(i), n.getZ(i));
      if (Math.abs(n.getY(i)) < 0.2 && h > 0) n.setXYZ(i, (n.getX(i) / h) * 0.5, 0.866, (n.getZ(i) / h) * 0.5);
    }
    return g;
  }
}

/** A strip's corner before it is laid on the relief: x, z, lift above the relief, u, v, r, g, b. */
type Corner = [number, number, number, number, number, number, number, number];

/**
 * A strip's triangles with no two over each other. On a bend tighter than the strip is wide its inner edge runs back on
 * itself: the triangles there turn the other way round on the plan and lie over their neighbours. Those are left out,
 * and where the rest still lie over each other the later gives way (only in such a strip: it is rare).
 */
function unfolded(tris: [Corner, Corner, Corner][]): [Corner, Corner, Corner][] {
  const turn = ([p, q, t]: [Corner, Corner, Corner]) => (q[0] - p[0]) * (t[1] - p[1]) - (q[1] - p[1]) * (t[0] - p[0]);
  const way = tris.reduce((s, t) => s + turn(t), 0);
  if (tris.every((t) => turn(t) * way >= 0)) return tris;
  const kept = tris.filter((t) => turn(t) * way >= 0);
  const local = new GroundLayers();
  const plan = (t: [Corner, Corner, Corner]): Pt[] => t.map((c): Pt => [c[0], c[1]]);
  kept.forEach((t, i) => local.claim(plan(t), 1 + RANK.field, i));
  const out: [Corner, Corner, Corner][] = [];
  kept.forEach((tri, i) => {
    const t = plan(tri);
    for (const piece of local.cut(t, 1 + RANK.field, i)) {
      const cs = piece.map(([x, z]) => corner(tri[0], tri[1], tri[2], t, x, z));
      for (let k = 1; k + 1 < cs.length; k++) out.push([cs[0], cs[k], cs[k + 1]]);
    }
  });
  return out;
}

/** The corner at (x, z) in a strip's triangle a, b, c (t on the plan): one of them, or a new one between. */
function corner(a: Corner, b: Corner, c: Corner, t: Pt[], x: number, z: number): Corner {
  const [l1, l2, l3] = weightsIn(t, x, z);
  if (l1 > 1 - 1e-9) return a;
  if (l2 > 1 - 1e-9) return b;
  if (l3 > 1 - 1e-9) return c;
  const v = (i: number) => a[i] * l1 + b[i] * l2 + c[i] * l3;
  return [x, z, v(2), v(3), v(4), v(5), v(6), v(7)];
}

/** The pieces being built, by tile and material. */
class Parts {
  private meshes = new Map<string, { mesh: Mesh; material: THREE.Material; tag: string; order?: number; small?: boolean }>();
  readonly blocks: Prism[] = [];

  constructor(readonly village: boolean) {}

  /** Whether (x, z) belongs to this set (the ring round the plot, or the village beyond it). */
  mine(x: number, z: number): boolean {
    return Math.hypot(x - CX, z - CZ) > AREA === this.village;
  }

  get(x: number, z: number, material: THREE.Material, tag: string, order?: number, small?: boolean): Mesh {
    const key = `${tileKey(x, z)}|${material.uuid}`;
    let e = this.meshes.get(key);
    if (!e) this.meshes.set(key, (e = { mesh: new Mesh(), material, tag, order, small }));
    return e.mesh;
  }

  tiles(): { key: string; pieces: Piece[] }[] {
    const by = new Map<string, Piece[]>();
    for (const [key, e] of this.meshes) {
      if (!e.mesh.idx.length) continue;
      const tile = key.split('|')[0];
      const list = by.get(tile) ?? [];
      list.push({ material: e.material, geometry: e.mesh.geometry(), tag: e.tag, shadow: false, order: e.order, small: e.small, source: 'road' });
      by.set(tile, list);
    }
    return [...by].map(([key, pieces]) => ({ key, pieces }));
  }
}

/**
 * A street's frame: its stations with their normals and metres along it, and where a point (s metres along, o
 * across, + to the normal's side) lies.
 */
class Frame {
  readonly n: number;
  readonly x: number[] = [];
  readonly z: number[] = [];
  readonly nx: number[] = [];
  readonly nz: number[] = [];
  readonly s: number[] = [];

  constructor(p: number[], s0: number) {
    this.n = p.length / 2;
    for (let k = 0; k < this.n; k++) {
      this.x.push(p[2 * k]);
      this.z.push(p[2 * k + 1]);
    }
    for (let k = 0; k < this.n; k++) {
      // As tools/road_detail.py's normals(): along the line from two stations back to two on.
      const a = Math.max(0, k - 2);
      const b = Math.min(this.n - 1, k + 2);
      const tx = this.x[b] - this.x[a];
      const tz = this.z[b] - this.z[a];
      const len = Math.hypot(tx, tz) || 1;
      this.nx.push(-tz / len);
      this.nz.push(tx / len);
      this.s.push(k === 0 ? s0 : this.s[k - 1] + Math.hypot(this.x[k] - this.x[k - 1], this.z[k] - this.z[k - 1]));
    }
  }

  /** Station k, offset o across. */
  at(k: number, o: number): [number, number] {
    return [this.x[k] + this.nx[k] * o, this.z[k] + this.nz[k] * o];
  }

  /** The point s metres along (between stations), o across. */
  point(s: number, o: number): [number, number] {
    let k = 0;
    while (k < this.n - 2 && this.s[k + 1] < s) k++;
    const t = Math.max(0, Math.min(1, (s - this.s[k]) / (this.s[k + 1] - this.s[k] || 1)));
    const x = this.x[k] + (this.x[k + 1] - this.x[k]) * t;
    const z = this.z[k] + (this.z[k + 1] - this.z[k]) * t;
    const nx = this.nx[k] + (this.nx[k + 1] - this.nx[k]) * t;
    const nz = this.nz[k] + (this.nz[k + 1] - this.nz[k]) * t;
    const len = Math.hypot(nx, nz) || 1;
    return [x + (nx / len) * o, z + (nz / len) * o];
  }
}

/** The tile set's builder: everything of the streets in the ring, or in the village. */
class Builder {
  readonly parts: Parts;
  private paint: THREE.MeshStandardMaterial;
  private mats = new Map<Surface | 'kerb', THREE.Material>();
  private c = new THREE.Color();
  /** Each strip corner's vertex, once made (a strip's corners belong to one mesh) */
  private corners = new WeakMap<Corner, number>();
  /** The vertices made between them, by place, of the strip being laid (lay) */
  private between = new Map<number, number>();
  /**
   * One surface per spot (world/groundLayers.ts): what the strips being built now are (their rank) and whose (a part of
   * a street, a fill, the plateau: its group). Every strip's triangles are claimed as they are made and laid only once
   * all are in (finishing), each cut to what no surface that beats it claims.
   */
  private rank: number = RANK.carriageway;
  private group = 0;
  /** The street (or part) being built: its strips' keys in STRIP_GROUPS */
  private runKey = '';
  private deferred: { mesh: Mesh; a: Corner; b: Corner; c: Corner; rank: number; group: number }[] = [];
  private later: (() => void)[] = [];
  /** The fills' and patches' blocks, built in finishing (their cuts can be worked out ahead: askCuts) */
  private laterBlocks: Prism[] = [];

  constructor(village: boolean, private renderer: THREE.WebGLRenderer, private ground: number, paint: THREE.MeshStandardMaterial) {
    this.parts = new Parts(village);
    this.paint = paint;
  }

  /** The old road surface's top above the relief. */
  get road(): number {
    return this.ground + ROAD_LIFT;
  }

  material(s: Surface | 'kerb'): THREE.Material {
    let m = this.mats.get(s);
    if (!m) {
      const name = s === 'kerb' ? 'concrete' : MATERIAL[s];
      m = blockMaterial(name, this.renderer).material;
      // The street's own surfaces lie at the old road's height over blocks triangulated differently: far off
      // the old (lighter) surface showed through in stripes. Pulled a little forward in depth, they always win.
      // Only these, which nothing else uses; less than the paint's, which stays on top (roadPaint).
      if (name.startsWith('rd_')) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      this.mats.set(s, m);
    }
    return m;
  }

  y(x: number, z: number, lift: number): number {
    return lift + terrain.height(x, z);
  }

  /**
   * A strip along stations k0..k1 between offsets o0(k) and o1(k) (o0 < o1), in columns at the fractions `cols`
   * across it, lifted lift(k, o) above the relief; its colour col(k, o) and texture u across, v along
   * (scaled, or as `scale` says from the metres along and the fraction across); asphalt's lies on the map's own axes (stripPiece).
   */
  strip(f: Frame, k0: number, k1: number, o0: (k: number) => number, o1: (k: number) => number, surface: Surface | 'kerb',
    lift: (k: number, o: number) => number, col: (k: number, o: number, out: THREE.Color) => THREE.Color, cols = [0, 1], scale: number | ((s: number, t: number) => [number, number]) = 1,
    tag?: string, order = COVER_ORDER): void {
    // A group for each part of a street (its carriageway, its gutters, kerbs, pavements, verges): where two of one rank
    // overlap (a gutter and the carriageway where a kerb starts, two streets at a junction) the one made first keeps the
    // spot. The parts of one kind along a street (its slabs) only touch: one group, so they don't test each other. The
    // same groups in the ring's set and the village's.
    const key = `${this.runKey}|${surface}|${tag ?? ''}|${this.rank}`;
    let group = STRIP_GROUPS.get(key);
    if (group === undefined) STRIP_GROUPS.set(key, (group = groundLayers.group()));
    this.group = group;
    if (k1 <= k0) return;
    // In pieces, each in the tile (and the set) where it lies.
    for (let a = k0; a < k1; a += PIECE) this.stripPiece(f, a, Math.min(k1, a + PIECE), o0, o1, surface, lift, col, cols, scale, tag, order);
  }

  /** A piece of a strip (strip): at most PIECE stations, in the tile where its middle lies. */
  stripPiece(f: Frame, k0: number, k1: number, o0: (k: number) => number, o1: (k: number) => number, surface: Surface | 'kerb',
    lift: (k: number, o: number) => number, col: (k: number, o: number, out: THREE.Color) => THREE.Color, cols: number[], scale: number | ((s: number, t: number) => [number, number]),
    tag: string | undefined, order: number): void {
    const mid = (k0 + k1) >> 1;
    const mine = this.parts.mine(f.x[mid], f.z[mid]);
    // The village's strips near the ring's edge are claimed from the ring already (not built there): the ring's covers
    // that reach over the edge give way to them as to the ring's own.
    if (!mine && (this.parts.village || Math.hypot(f.x[mid] - CX, f.z[mid] - CZ) > AREA + SEAM)) return;
    const mesh = mine ? this.parts.get(f.x[mid], f.z[mid], this.material(surface), tag ?? (surface === 'kerb' ? 'concrete' : TAG[surface]), order) : null;
    // The strip's corners: where they lie, how far above the relief, the texture and the colour.
    const vs: Corner[] = [];
    for (let k = k0; k <= k1; k++) {
      const a = o0(k);
      const b = o1(k);
      for (const t of cols) {
        const o = a + (b - a) * t;
        const [x, z] = f.at(k, o);
        const c = col(k, o, this.c);
        // Asphalt aggregate has no laying direction. Match the junction fills' world UVs,
        // including where a widening pinches out or a tight bend compresses the inside edge.
        const u = surface === 'asphalt' ? x : o;
        const v = surface === 'asphalt' ? -z : f.s[k];
        const [tu, tv] = typeof scale === 'number' ? [u * scale, v * scale] : scale(f.s[k], t);
        vs.push([x, z, lift(k, o), tu, tv, c.r, c.g, c.b]);
      }
    }
    const w = cols.length;
    const tris: [Corner, Corner, Corner][] = [];
    for (let r = 0; r < k1 - k0; r++) {
      for (let j = 0; j < w - 1; j++) {
        const a = r * w + j;
        tris.push([vs[a], vs[a + 1], vs[a + w + 1]], [vs[a], vs[a + w + 1], vs[a + w]]);
      }
    }
    if (!mesh) {
      for (const [p, q, t] of tris) groundLayers.claim([[p[0], p[1]], [q[0], q[1]], [t[0], t[1]]], this.rank, this.group);
      return;
    }
    for (const [p, q, t] of unfolded(tris)) this.drape(mesh, p, q, t);
  }

  /** A triangle of a strip: claimed now, laid once every surface is claimed (finishing). */
  drape(mesh: Mesh, a: Corner, b: Corner, c: Corner): void {
    groundLayers.claim([[a[0], a[1]], [b[0], b[1]], [c[0], c[1]]], this.rank, this.group);
    this.deferred.push({ mesh, a, b, c, rank: this.rank, group: this.group });
  }

  /** Strips of another rank: `draw` makes them, then the rank is as it was. */
  as(rank: number, draw: () => void): void {
    const was = this.rank;
    this.rank = rank;
    draw();
    this.rank = was;
  }

  /**
   * Once every strip is claimed: the cuts of the strips' triangles, and of the fills and patches (given to their blocks:
   * world/groundLayers.ts setCoverCuts), worked out by `cutter` (world/groundCutter.ts) while the page goes on.
   */
  askCuts(cutter: GroundCutter): Promise<[Cuts, unknown]> {
    const fills = cutter.coversOf(this.laterBlocks);
    // Packed as world/groundLayers.ts packAsks does (each a triangle without heights), with no object for each.
    const packed = new Float64Array(this.deferred.length * 10);
    let o = 0;
    for (const d of this.deferred) {
      packed[o++] = 3;
      packed[o++] = d.rank;
      packed[o++] = d.group;
      packed[o++] = 0;
      packed[o++] = d.a[0];
      packed[o++] = d.a[1];
      packed[o++] = d.b[0];
      packed[o++] = d.b[1];
      packed[o++] = d.c[0];
      packed[o++] = d.c[1];
    }
    const strips = cutter.cutPacked(packed);
    return Promise.all([strips, fills]);
  }

  /**
   * Lay every strip's triangle (drape) cut to what no surface that beats it claims, then the fills and patches: in steps.
   * `ahead`: the strips' cuts worked out ahead (askCuts), in their order.
   */
  *finishing(ahead?: Cuts): Generator<void, void> {
    for (let n = 0; n < this.deferred.length; n++) {
      const d = this.deferred[n];
      if (n % 1000 === 999) yield;
      const before = this.deferred[n - 1];
      if (before?.mesh !== d.mesh || before.group !== d.group) this.between.clear();
      const t: Pt[] = [[d.a[0], d.a[1]], [d.b[0], d.b[1]], [d.c[0], d.c[1]]];
      const pieces = ahead ? ahead.next(t) : groundLayers.cut(t, d.rank, d.group);
      if (pieces.length === 1 && pieces[0] === t) {
        this.lay(d.mesh, d.a, d.b, d.c);
        continue;
      }
      for (const piece of pieces) {
        const cs = piece.map(([x, z]) => corner(d.a, d.b, d.c, t, x, z));
        for (let i = 1; i + 1 < cs.length; i++) this.lay(d.mesh, cs[0], cs[i], cs[i + 1]);
      }
    }
    ahead?.done();
    this.deferred = [];
    for (let n = 0; n < this.later.length; n++) {
      this.later[n]();
      if (n % 50 === 49) yield;
    }
    this.later = [];
  }

  /**
   * A triangle of a strip laid on the relief (world/groundSheet.ts), with a corner more wherever the ground under it isn't
   * flat enough: along a side it shares, the same ones as its neighbour. A strip lifted only at its own corners, every
   * 2.5 m along and a few times across, cut through the ground's creases: on a bump the grass rose through the road in
   * long green lenses.
   */
  lay(mesh: Mesh, a: Corner, b: Corner, c: Corner): void {
    const t: Pt[] = [[a[0], a[1]], [b[0], b[1]], [c[0], c[1]]];
    const vertex = ({ x, y, z }: Laid): number => {
      // A corner of the strip itself, or one on a side: one vertex, shared with the triangles round it.
      const own = [a, b, c].find((q) => q[0] === x && q[1] === z);
      const spot = Math.round(x * 1024) * 8388608 + Math.round(z * 1024);
      const known = own ? this.corners.get(own) : this.between.get(spot);
      if (known !== undefined) return known;
      const [l1, l2, l3] = own ? [0, 0, 0] : weightsIn(t, x, z);
      const v = (i: number) => (own ? own[i] : a[i] * l1 + b[i] * l2 + c[i] * l3);
      const id = mesh.vertex(x, y, z, v(3), v(4), this.c.setRGB(v(5), v(6), v(7)));
      if (own) this.corners.set(own, id);
      else this.between.set(spot, id);
      return id;
    };
    layTriangle(t, [a[2], b[2], c[2]], STREET, (p, q, r) => mesh.tri(vertex(p), vertex(q), vertex(r)));
  }

  /** An upright face along stations k0..k1 at offset o(k), from lift lo(k) to hi(k), facing away from the centre line (out) or towards it. */
  riser(f: Frame, k0: number, k1: number, o: (k: number) => number, lo: (k: number) => number, hi: (k: number) => number, tint: string, outward: boolean, foot = 1): void {
    if (k1 <= k0) return;
    if (k1 - k0 > PIECE) {
      for (let a = k0; a < k1; a += PIECE) this.riser(f, a, Math.min(k1, a + PIECE), o, lo, hi, tint, outward, foot);
      return;
    }
    const mid = (k0 + k1) >> 1;
    if (!this.parts.mine(f.x[mid], f.z[mid])) return;
    const mesh = this.parts.get(f.x[mid], f.z[mid], this.material('kerb'), 'concrete');
    const c = this.c.set(tint);
    const dark = foot === 1 ? c : new THREE.Color(tint).multiplyScalar(foot).lerp(SILT, 0.3); // the foot, where the dirt lies against it
    for (let k = k0; k < k1; k++) {
      const [ax, az] = f.at(k, o(k));
      const [bx, bz] = f.at(k + 1, o(k + 1));
      const side = Math.sign(o(k)) || 1;
      const out: [number, number] = [f.nx[k] * side * (outward ? 1 : -1), f.nz[k] * side * (outward ? 1 : -1)];
      const v0 = mesh.vertex(ax, this.y(ax, az, lo(k)), az, f.s[k], lo(k), dark);
      const v1 = mesh.vertex(bx, this.y(bx, bz, lo(k + 1)), bz, f.s[k + 1], lo(k + 1), dark);
      const v2 = mesh.vertex(bx, this.y(bx, bz, hi(k + 1)), bz, f.s[k + 1], hi(k + 1), c);
      const v3 = mesh.vertex(ax, this.y(ax, az, hi(k)), az, f.s[k], hi(k), c);
      mesh.quad(v0, v1, v2, v3, out);
    }
  }

  /**
   * The end of a kerb (and the pavement behind it) where it stops: an upright face across the street at station k,
   * from offset o0 to o1, from lift lo to hi, facing along the street (dir +1: the way the stations run).
   */
  cap(f: Frame, k: number, o0: number, o1: number, lo: number, hi: number, tint: string, dir: number): void {
    if (!this.parts.mine(f.x[k], f.z[k])) return;
    const mesh = this.parts.get(f.x[k], f.z[k], this.material('kerb'), 'concrete');
    const c = this.c.set(tint);
    const [ax, az] = f.at(k, o0);
    const [bx, bz] = f.at(k, o1);
    const out: [number, number] = [f.nz[k] * dir, -f.nx[k] * dir];
    const v0 = mesh.vertex(ax, this.y(ax, az, lo), az, o0, lo, c);
    const v1 = mesh.vertex(bx, this.y(bx, bz, lo), bz, o1, lo, c);
    const v2 = mesh.vertex(bx, this.y(bx, bz, hi), bz, o1, hi, c);
    const v3 = mesh.vertex(ax, this.y(ax, az, hi), az, o0, hi, c);
    mesh.quad(v0, v1, v2, v3, out);
  }

  /** Paint or iron: a flat shape on the street (points as [s, o]), lift above the relief at each point. */
  flat(f: Frame, pts: [number, number][], tint: string, lift: (s: number, o: number) => number): void {
    const [mx, mz] = f.point(pts[0][0], pts[0][1]);
    if (!this.parts.mine(mx, mz)) return;
    const mesh = this.parts.get(mx, mz, this.paint, 'road', COVER_ORDER + 0.05, true);
    const c = this.c.set(tint);
    // Its corners: x, z, the lift, s and o.
    const vs = pts.map(([s, o]) => {
      const [x, z] = f.point(s, o);
      return [x, z, lift(s, o) + LIFT, s, o];
    });
    for (let i = 1; i + 1 < vs.length; i++) {
      const tri = [vs[0], vs[i], vs[i + 1]];
      const t = tri.map((v): Pt => [v[0], v[1]]);
      // Not on the ground our models lay over the street (it would float over theirs where theirs lies lower).
      for (const piece of groundLayers.cut(t, RANK.paint, Infinity)) {
        const ids = piece.map(([x, z]) => {
          const w = weightsIn(t, x, z);
          const v = (k: number) => tri[0][k] * w[0] + tri[1][k] * w[1] + tri[2][k] * w[2];
          return mesh.vertex(x, this.y(x, z, v(2)), z, v(3), v(4), c);
        });
        for (let k = 1; k + 1 < ids.length; k++) mesh.tri(ids[0], ids[k], ids[k + 1]);
      }
    }
  }

  /**
   * A line of paint along the street from (s0, o0) to (s1, o1), `width` wide: in pieces of under a metre, each
   * lifted onto the relief at its corners (one long piece would dip under the surface between them).
   */
  line(f: Frame, s0: number, o0: number, s1: number, o1: number, width: number, tint: string, lift: (s: number, o: number) => number): void {
    const ds = s1 - s0;
    const dO = o1 - o0;
    const len = Math.hypot(ds, dO) || 1;
    const ps = (-dO / len) * (width / 2);
    const po = (ds / len) * (width / 2);
    const n = Math.ceil(len / 0.8);
    for (let i = 0; i < n; i++) {
      const [a, b] = [i / n, (i + 1) / n];
      const sa = s0 + ds * a, oa = o0 + dO * a, sb = s0 + ds * b, ob = o0 + dO * b;
      this.flat(f, [[sa - ps, oa - po], [sb - ps, ob - po], [sb + ps, ob + po], [sa + ps, oa + po]], tint, lift);
    }
  }

  /**
   * A joint or a seam filled with tar by hand, from (s0, o0) to (s1, o1), about `width` wide: it wanders a centimetre or
   * so, swells and thins, and is worn off here and there (`gaps`, the share missing). One even line read as drawn with a
   * ruler.
   */
  tar(f: Frame, s0: number, o0: number, s1: number, o1: number, width: number, tint: string, lift: (s: number, o: number) => number, gaps = 0): void {
    const len = Math.hypot(s1 - s0, o1 - o0) || 1;
    const n = Math.max(1, Math.round(len / 0.6));
    const at = (i: number): [number, number, number] => {
      const s = s0 + ((s1 - s0) * i) / n;
      const o = o0 + ((o1 - o0) * i) / n;
      const off = i === 0 || i === n ? 0 : (hash(s, o, 31) - 0.5) * 0.026;
      const half = (width / 2) * (0.55 + 0.95 * hash(s, o, 32));
      return [s - ((o1 - o0) / len) * off, o + ((s1 - s0) / len) * off, half];
    };
    const ps = -(o1 - o0) / len;
    const po = (s1 - s0) / len;
    for (let i = 0; i < n; i++) {
      const [sa, oa, ha] = at(i);
      if (gaps && hash(sa, oa, 33) < gaps) continue;
      const [sb, ob, hb] = at(i + 1);
      this.flat(f, [[sa - ps * ha, oa - po * ha], [sb - ps * hb, ob - po * hb], [sb + ps * hb, ob + po * hb], [sa + ps * ha, oa + po * ha]], tint, lift);
    }
  }

  /** A walking block over stations k0..k1 between offsets o0 and o1, its top `top` above the old road. */
  block(f: Frame, k0: number, k1: number, o0: (k: number) => number, o1: (k: number) => number, top: number, m = 'pave_light'): void {
    const mid = (k0 + k1) >> 1;
    if (k1 <= k0 || !this.parts.mine(f.x[mid], f.z[mid])) return;
    const ring: [number, number][] = [];
    for (let k = k0; k <= k1; k++) ring.push(f.at(k, o0(k)));
    for (let k = k1; k >= k0; k--) ring.push(f.at(k, o1(k)));
    this.parts.blocks.push({ m, y0: this.ground - 0.2, y1: this.road + top, p: [ring.map(([x, z]) => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000] as [number, number])], d: 4, n: 'street' });
  }

  // ---------------------------------------------------------------- a street

  run(r: Run): void {
    this.runKey = `run ${DETAIL.runs.indexOf(r)}`;
    const pf = PROFILES[r.pf] ?? PROFILES.asphalt;
    const f = new Frame(r.p, r.s0);
    const n = f.n;
    const wa = (k: number) => r.w[2 * k];
    const wb = (k: number) => r.w[2 * k + 1];
    const kerb = (k: number, side: 0 | 1) => !!(r.k[k] & (1 << side)) && !!pf.kerb;
    const low = (k: number, side: 0 | 1) => !!(r.k[k] & (4 << side));
    const qa = (k: number) => r.q[2 * k];
    const qb = (k: number) => r.q[2 * k + 1];
    const road = this.road;
    this.rank = RANK.carriageway;
    if (pf.path) {
      this.as(RANK.footpath, () => this.path(f, r, pf));
      return;
    }
    // The gutter is part of the carriageway: the slabs or the asphalt stop at it.
    const gw = pf.gutter?.w ?? 0;
    const inA = (k: number) => wa(k) - (kerb(k, 0) ? gw : 0);
    const inB = (k: number) => -(wb(k) - (kerb(k, 1) ? gw : 0));
    // Wheel tracks: one lane down the middle on a narrow road, two lanes on a wide one.
    const widths = Array.from({ length: n }, (_, k) => wa(k) + wb(k)).sort((a, b) => a - b);
    const wide = widths[n >> 1] >= 4.8;
    const base = new THREE.Color(pf.tint);
    const edgeTint = new THREE.Color(pf.edge ?? pf.tint);
    /** A sealed crack in the slabs: half as light as the concrete (it was near black, and read as drawn on). */
    const crackTint = `#${base.clone().multiplyScalar(0.5).getHexString()}`;
    const seed = hash(r.p[0], r.p[1]);
    // Broad, overlapping passes. Drivers follow the lane through a bend and drift a little
    // within it. Keep the two wheel paths paired and the shade continuous across slab cuts.
    const wear = f.s.map((s, k) => {
      const drift = (wave(s, 17, seed + 2) - 0.5) * 0.44;
      return {
        left: (wide ? -wb(k) / 2 : (wa(k) - wb(k)) / 2) + drift,
        right: wa(k) / 2 - drift,
        tone: 0.92 + 0.13 * wave(s, 11, seed),
        strength: pf.wear * (0.55 + 0.4 * wave(s, 23, seed + 7)),
      };
    });
    /** The carriageway's colour at (k, o): its tint, darker in the wheel tracks and towards the edges, slowly changing along. */
    const shade = (tint: THREE.Color, slab: number) => (k: number, o: number, out: THREE.Color) => {
      const lane = wear[k];
      let distance = Math.abs(Math.abs(o - lane.left) - 0.85);
      if (wide) distance = Math.min(distance, Math.abs(Math.abs(o - lane.right) - 0.85));
      const track = Math.exp(-((distance / 0.48) ** 2));
      const edge = Math.max(0, Math.min(o - inB(k), inA(k) - o));
      // Silt against the gutter or the verge: an earthy band a hand or two wide, heavier along some stretches than others.
      const silt = Math.exp(-((edge / 0.3) ** 2)) * (0.3 + 0.7 * wave(f.s[k], 7, seed + (o > 0 ? 3 : 5)));
      const dirt = (edge < 0.5 ? 0.94 + 0.12 * edge : 1) * (1 - 0.34 * silt);
      return out.copy(tint).multiplyScalar((1 - lane.strength * track) * dirt * lane.tone * slab).lerp(SILT, 0.38 * silt);
    };
    const flatLift = () => road;
    const surface = pf.road;
    // Columns across the carriageway (fractions of its width, the wheel tracks between them): enough to shade them.
    const COLS = [0, 0.06, 0.16, 0.24, 0.32, 0.4, 0.5, 0.6, 0.68, 0.76, 0.84, 0.94, 1];

    if (surface === 'concrete') {
      // Slabs: a joint across every `slab` metres (at a station), down the middle on a wide road; each slab its
      // own shade; a core of concrete with asphalt beyond on Briel.
      const every = Math.max(1, Math.round((pf.slab ?? 5) / 2.5));
      const core = pf.core;
      const lo = (k: number) => (core ? Math.max(inB(k), -core) : inB(k));
      const hi = (k: number) => (core ? Math.min(inA(k), core) : inA(k));
      const mid = pf.middle;
      const centre = (k: number) => (lo(k) + hi(k)) / 2;
      const halves: [(k: number) => number, (k: number) => number][] = mid
        ? [[lo, (k) => centre(k) - mid.w], [(k) => centre(k) + mid.w, hi]]
        : pf.centreJoint && wide ? [[lo, () => 0], [() => 0, hi]] : [[lo, hi]];
      for (let k0 = 0; k0 < n - 1; k0 += every) {
        const k1 = Math.min(n - 1, k0 + every);
        const sAt = Math.round(f.s[k0]);
        halves.forEach(([a, b], h) => {
          const tone = 0.93 + 0.14 * hash(sAt, h, seed);
          this.strip(f, k0, k1, a, b, 'concrete', flatLift, shade(base, tone), halves.length > 1 ? [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1] : COLS);
        });
        // The joint across, sealed dark (across each concrete strip where the middle is another surface), and now
        // and then a crack sealed in black.
        if (k0 > 0) for (const [a, b] of mid ? halves : [[lo, hi]]) this.tar(f, f.s[k0], a(k0), f.s[k0], b(k0), 0.04, '#5d5a53', flatLift, 0.06);
        if (hash(sAt, 7, seed) < (pf.cracks ?? 0)) this.crack(f, f.s[k0], f.s[k1], lo(k0), hi(k0), hash(sAt, 9, seed), crackTint);
      }
      if (!mid && !core) this.asphaltWear(f, lo, hi, false, new THREE.Color('#55575a'), seed, true);
      if (halves.length > 1 && !mid) {
        for (let k = 0; k < n - 1; k++) this.tar(f, f.s[k], 0, f.s[k + 1], 0, 0.034, '#5a5750', flatLift, 0.05);
      }
      if (mid) {
        // The middle strip, each piece of it a shade of its own.
        const tint = new THREE.Color(mid.tint);
        for (let k0 = 0; k0 < n - 1; k0 += 8) {
          this.strip(f, k0, Math.min(n - 1, k0 + 8), (k) => centre(k) - mid.w, (k) => centre(k) + mid.w, mid.m, flatLift,
            (k, o, out) => out.copy(tint).multiplyScalar(0.92 + 0.12 * hash(k, Math.round(o * 3), seed)), [0, 0.5, 1]);
        }
      }
      if (core) {
        // The asphalt widening either side of the core.
        const ea = (k: number) => Math.max(hi(k), inA(k));
        const eb = (k: number) => Math.min(lo(k), inB(k));
        this.strip(f, 0, n - 1, hi, ea, 'asphalt', flatLift, shade(edgeTint, 1), [0, 0.5, 1]);
        this.strip(f, 0, n - 1, eb, lo, 'asphalt', flatLift, shade(edgeTint, 1), [0, 0.5, 1]);
      }
    } else {
      for (let k0 = 0; k0 < n - 1; k0 += 8) this.strip(f, k0, Math.min(n - 1, k0 + 8), inB, inA, surface, flatLift, shade(base, 1), COLS);
      if (surface === 'asphalt') this.asphaltWear(f, inB, inA, wide, base, seed);
    }

    // Either side: the gutter, the kerb and the pavement, or the apron and the shoulder.
    for (const side of [0, 1] as const) {
      const sign = side === 0 ? 1 : -1;
      const w = side === 0 ? wa : wb;
      const q = side === 0 ? qa : qb;
      // Runs of stations with a kerb (and without), each drawn as one strip.
      for (const [k0, k1, kerbed] of spans(n, (k) => kerb(k, side))) {
        if (kerbed && pf.kerb) {
          const h = (k: number) => (low(k, side) ? 0.025 : pf.kerb!.h);
          const g0 = (k: number) => sign * (w(k) - gw);
          const g1 = (k: number) => sign * w(k);
          // The gutter: rows of stones along the kerb, leaning to it; dark with what the rain leaves there, darkest in the
          // joint at the kerb's foot, and a dark joint against the road.
          // Without one (dorp_pavers, asphalt_pavers) the kerb stands straight against the carriageway.
          if (pf.gutter) {
            const setts = new THREE.Color(pf.gutter.tint);
            const rows = gutterRows(gw);
            const across = [0, 0.045, 0.4, 0.75, 0.94, 1];
            this.strip(f, k0, k1, side === 0 ? g0 : g1, side === 0 ? g1 : g0, 'pavers', flatLift, (k, o, out) => {
              const atKerb = Math.min(1, Math.max(0, (Math.abs(o) - (w(k) - gw)) / (gw || 1)));
              const muck = atKerb * atKerb * (0.45 + 0.55 * wave(f.s[k], 5, seed + side * 13));
              const joint = atKerb > 0.97 ? 0.6 : atKerb < 0.02 ? 0.62 : 1;
              return out.copy(setts).multiplyScalar((0.94 + 0.12 * hash(k, side, seed)) * (1 - 0.36 * muck) * joint).lerp(SILT, 0.42 * muck);
            }, side === 0 ? across : across.map((t) => 1 - t).reverse(),
            (s, t) => gutterUv(s, side === 0 ? t : 1 - t, rows), 'concrete');
          }
          // The kerb: its face to the road, darker at its foot, and its top, every stretch a shade of its own.
          const kerbTint = new THREE.Color(pf.kerb.tint);
          this.riser(f, k0, k1, (k) => sign * w(k), () => road, (k) => road + h(k), pf.kerb.tint, false, 0.55);
          const t0 = (k: number) => sign * w(k);
          const t1 = (k: number) => sign * (w(k) + KERB);
          this.strip(f, k0, k1, side === 0 ? t0 : t1, side === 0 ? t1 : t0, 'kerb', (k) => road + h(k), (k, _o, out) => out.copy(kerbTint).multiplyScalar(0.9 + 0.14 * hash(k, side + 11, seed)), [0, 1], 1, 'concrete', 0);
          // The joints between the kerbstones.
          for (let s = Math.ceil(f.s[k0] / KERBSTONE + 0.5) * KERBSTONE; s < f.s[k1] - 0.3; s += KERBSTONE) {
            let k = k0;
            while (k < k1 - 1 && f.s[k + 1] <= s) k++;
            const t = (s - f.s[k]) / (f.s[k + 1] - f.s[k] || 1);
            const top = road + h(k) + (h(k + 1) - h(k)) * t;
            const edge = w(k) + (w(k + 1) - w(k)) * t;
            this.line(f, s, sign * (edge + 0.004), s, sign * (edge + KERB - 0.004), 0.014, '#6c6b66', () => top);
          }
          // The pavement: sloping a little towards the road, down to the drive or the grass at its back.
          const p0 = (k: number) => sign * (w(k) + KERB);
          const p1 = (k: number) => sign * (w(k) + KERB + Math.max(0, q(k)));
          const walk = (side === 1 && pf.walkMinus) || pf.walk!;
          const walkTint = new THREE.Color(walk.tint);
          const inner = (k: number) => road + h(k) - 0.005;
          const outer = (k: number) => road + Math.max(0.025, h(k) - 0.04);
          const walkLift = (k: number, o: number) => inner(k) + (outer(k) - inner(k)) * Math.min(1, Math.max(0, (Math.abs(o) - (w(k) + KERB)) / Math.max(0.05, q(k))));
          for (const [a, b, paved] of spans(k1 - k0 + 1, (i) => q(k0 + i) > 0)) {
            const ka = k0 + a;
            const kb = k0 + b;
            if (!paved) {
              this.riser(f, ka, kb, t1, () => this.ground, (k) => road + h(k), pf.kerb.tint, true);
              continue;
            }
            // Its pavers a little different every few steps, and dirty along its back, where the gardens' earth washes on.
            this.as(RANK.pavement, () => this.strip(f, ka, kb, side === 0 ? p0 : p1, side === 0 ? p1 : p0, walk.m, walkLift, (k, o, out) => {
              const back = Math.max(0, q(k) - (Math.abs(o) - (w(k) + KERB)));
              const muck = Math.exp(-((back / 0.22) ** 2)) * (0.4 + 0.6 * wave(f.s[k], 4, seed + side * 17 + 2));
              return out.copy(walkTint).multiplyScalar((0.93 + 0.1 * wave(f.s[k], 6, seed + side)) * (0.96 + 0.08 * hash(k, Math.round(o * 3), seed)) * (1 - 0.24 * muck)).lerp(SILT, 0.3 * muck);
            }, [0, 0.18, 0.82, 1], 1, 'pave_light'));
            this.riser(f, ka, kb, p1, () => this.ground, outer, walk.tint, true);
            for (let c = ka; c < kb; c += 8) this.block(f, c, Math.min(kb, c + 8), side === 0 ? t0 : p1, side === 0 ? p1 : t0, h(c) - 0.02);
          }
          // Cast-iron gullies in the gutter.
          // Without a gutter, in the carriageway against the kerb.
          if (pf.gullies) this.gullies(f, k0, k1, sign, w, gw || 0.4, pf.gullies, seed + side);
          // Where the kerb stops, its end (and the pavement's) closed off, down to the grass beside it.
          for (const [k, dir] of [[k0, -1], [k1, 1]] as const) {
            if (dir < 0 ? k === 0 : k === n - 1) continue;
            const o0 = sign * w(k);
            const o1 = sign * (w(k) + KERB + Math.max(0, q(k)));
            this.cap(f, k, Math.min(o0, o1), Math.max(o0, o1), this.ground - 0.02, road + h(k), pf.kerb.tint, dir);
          }
        } else {
          // Setts just outside the carriageway where the street has them without a kerb (Kerkhofstraat).
          const st = pf.setts && pf.gutter ? gw : 0;
          if (st) {
            const g0 = (k: number) => sign * w(k);
            const g1 = (k: number) => sign * (w(k) + st);
            const setts = new THREE.Color(pf.gutter!.tint);
            this.strip(f, k0, k1, side === 0 ? g0 : g1, side === 0 ? g1 : g0, 'pavers', flatLift, (k, _o, out) => out.copy(setts).multiplyScalar(0.94 + 0.12 * hash(k, side, seed)), [0, 1],
              (s, t) => gutterUv(s, t, gutterRows(st), true), 'concrete');
          }
          // No kerb: the paved apron the road surface has beyond the carriageway, then gravel or earth to the grass.
          // A rough verge out in the fields (VERGE_EARTH) is grass up to the slabs, as on Street View (3 Dec 2026): the
          // open data's road surface is wider than the lane there; only the worn edge (the shoulder) is drawn.
          const grassVerge = grassVergeSide(pf, side);
          const minus = side === 1 ? pf.apronMinus : undefined;
          const reach = (k: number) => (grassVerge ? st : Math.max(st, q(k)));
          const e0 = (k: number) => sign * (w(k) + st);
          const e1 = (k: number) => sign * (w(k) + reach(k));
          const apronSurface: Surface = minus?.m ?? pf.apron ?? (pf.core ? 'asphalt' : surface);
          const apron = minus
            ? new THREE.Color(minus.tint)
            : pf.apron
              ? new THREE.Color(pf.apronTint ?? pf.walk?.tint ?? PAVERS)
              : (pf.core ? edgeTint : base).clone().multiplyScalar(0.94);
          // A driveway can open and close entirely between the ends of an unkerbed stretch.
          for (let a = k0; !grassVerge && a < k1;) {
            const start = a;
            while (a < k1 && (q(a) > st || q(a + 1) > st)) a++;
            if (a > start) this.strip(f, start, a, side === 0 ? e0 : e1, side === 0 ? e1 : e0, apronSurface, flatLift,
              (k, o, out) => {
                const blend = Math.min(1, Math.max(0, (Math.abs(o) - Math.abs(e0(k))) / Math.max(0.1, reach(k) - st)));
                return out.copy(apron).multiplyScalar(0.98 + 0.06 * wave(f.s[k], 6, seed + side)).lerp(SILT, 0.16 * blend);
              }, [0, 1]);
            else a++;
          }
          if (pf.shoulder) {
            // The verge: under any paving the open data has there (a drive comes out on the road).
            this.rank = RANK.verge;
            const sh = pf.shoulder;
            const s0 = (k: number) => sign * (w(k) + reach(k));
            const s1 = (k: number) => sign * (w(k) + reach(k) + sh.w * (0.75 + 0.5 * hash(k, side, seed)));
            const tint = new THREE.Color(sh.tint);
            // Meets the slabs at their height and the field softly: down to just over the grass at its outer edge.
            const shLift = (k: number, o: number) => (Math.abs(Math.abs(o) - Math.abs(s0(k))) < 0.01 ? road : this.ground + 0.012);
            this.strip(f, k0, k1, side === 0 ? s0 : s1, side === 0 ? s1 : s0, 'gravel', shLift, (k, _o, out) => out.copy(tint).multiplyScalar(0.9 + 0.2 * hash(k, side + 3, seed)), [0, 1], 1, 'gravel');
            // Its worn edge into the grass: a ragged fringe of earth gone green, its width wandering along the road,
            // so the verge doesn't end on a ruled line.
            const f1 = (k: number) => sign * (Math.abs(s1(k)) + 0.12 + 0.3 * wave(f.s[k], 3.5, seed + side * 7) * (0.6 + 0.4 * hash(k, side + 5, seed)));
            const fringeLift = (k: number, o: number) => this.ground + (Math.abs(Math.abs(o) - Math.abs(s1(k))) < 0.01 ? 0.012 : 0.004);
            this.strip(f, k0, k1, side === 0 ? s1 : f1, side === 0 ? f1 : s1, 'gravel', fringeLift, (k, o, out) => {
              const t = Math.min(1, Math.abs(Math.abs(o) - Math.abs(s1(k))) / 0.3);
              return out.copy(tint).lerp(VERGE, 0.45 + 0.55 * t).multiplyScalar(0.92 + 0.12 * hash(k, side + 9, seed));
            }, [0, 1], 1, 'gravel');
            this.rank = RANK.carriageway;
          }
        }
      }
    }

    // Down the middle: manholes on the sewered streets, a dashed line by the church square.
    if (pf.manholes) {
      for (let s = Math.ceil((f.s[0] + 8) / pf.manholes) * pf.manholes; s < f.s[n - 1] - 4; s += pf.manholes) this.manhole(f, s, 0.2 * (hash(s, seed) - 0.5));
    }
    if (pf.dash) {
      for (let s = Math.ceil(f.s[0] / 9) * 9; s + 3 < f.s[n - 1]; s += 9) this.line(f, s, 0, s + 3, 0, 0.1, '#dddcd5', flatLift);
    }
  }

  /** A footpath: its surface, a little over the grass, in the profile's material. */
  path(f: Frame, r: Run, pf: Profile): void {
    const lift = () => this.ground + 0.015;
    const tint = new THREE.Color(pf.tint);
    const seed = hash(r.p[0], r.p[1]);
    const half = (k: number) => r.w[2 * k];
    for (let k0 = 0; k0 < f.n - 1; k0 += 10) {
      this.strip(f, k0, Math.min(f.n - 1, k0 + 10), (k) => -half(k), half, pf.road, lift, (k, o, out) => {
        const worn = pf.wear * Math.exp(-((o / 0.35) ** 2));
        return out.copy(tint).multiplyScalar((0.94 + 0.12 * wave(f.s[k], 6, seed)) * (1 - worn));
      }, [0, 0.5, 1]);
    }
  }

  /**
   * Asphalt after some years, between offsets lo(k) and hi(k): the seam down the middle where two lanes were laid
   * (wide roads), a trench now and then sawn across for a pipe or a cable and filled with newer, darker (or older,
   * paler) asphalt with tar along its edges, long cracks sealed with a wandering line of tar, and a crack across.
   * By the street's own seed: the same on every visit. Not surveyed street by street. `inConcrete`: only the
   * trenches, fewer of them, filled with asphalt in a concrete street.
   */
  asphaltWear(f: Frame, lo: (k: number) => number, hi: (k: number) => number, wide: boolean, tint: THREE.Color, seed: number, inConcrete = false): void {
    const lift = () => this.road;
    const n = f.n;
    const [from, to] = [f.s[0], f.s[n - 1]];
    const kAt = (s: number) => {
      let k = 0;
      while (k < n - 2 && f.s[k + 1] <= s) k++;
      return k;
    };
    const tone = (m: number) => `#${new THREE.Color().copy(tint).multiplyScalar(m).getHexString()}`;
    // The tar along a trench's cuts: darker than the asphalt, but weathered grey, not black (a black line in the paint
    // read as drawn on).
    const TAR = tone(0.28);
    // The seam, away from the street's ends (the junctions).
    if (wide && !inConcrete) {
      const seam = tone(0.5);
      for (let k = 0; k < n - 1; k++) if (f.s[k] > from + 5 && f.s[k + 1] < to - 5) this.tar(f, f.s[k], 0, f.s[k + 1], 0, 0.02, seam, lift, 0.4);
    }
    // Trenches across: from one edge to past the middle, or right across.
    for (let s = from + 7 + 30 * hash(seed, 1); s < to - 10; s += (18 + 36 * hash(s, 2, seed)) * (inConcrete ? 2.2 : 1)) {
      const k = kAt(s);
      const a = Math.max(lo(k), lo(k + 1)) + 0.1;
      const b = Math.min(hi(k), hi(k + 1)) - 0.1;
      if (b - a < 2) continue;
      const len = 1.1 + 1.4 * hash(s, 4, seed);
      const reach = hash(s, 3, seed) < 0.35 ? 1 : 0.45 + 0.35 * hash(s, 5, seed);
      const fromA = hash(s, 6, seed) < 0.5;
      const o0 = fromA ? b - (b - a) * reach : a;
      const o1 = fromA ? b : a + (b - a) * reach;
      const m = inConcrete ? 0.9 + 0.25 * hash(s, 8, seed) : hash(s, 7, seed) < 0.65 ? 0.66 + 0.1 * hash(s, 8, seed) : 1.16;
      // Asphalt of its own, laid in the carriageway's place (a rank over it: the road under it is cut away), along
      // a short frame of its own on the street's centre line.
      const at = [0, 0.5, 1].flatMap((t) => f.point(s + len * t, 0));
      const g = new Frame(at, s);
      const shade = new THREE.Color().copy(tint).multiplyScalar(m);
      this.as(RANK.carriageway + 0.2, () => this.strip(g, 0, 2, () => o0, () => o1, 'asphalt', lift,
        (k, o, out) => out.copy(shade).multiplyScalar(0.97 + 0.06 * hash(k, Math.round(o * 3), s)), [0, 0.5, 1]));
      const up = () => lift() + 0.002;
      this.line(g, s, o0, s, o1, 0.022, TAR, up);
      this.line(g, s + len, o0, s + len, o1, 0.022, TAR, up);
      if (reach < 1) this.line(g, s, fromA ? o0 : o1, s + len, fromA ? o0 : o1, 0.022, TAR, up);
    }
    if (inConcrete) return;
    // Long cracks along the street, sealed with tar: from a hairline to two centimetres wide, wandering in short kinks,
    // a little darker than the asphalt (the sealant weathers grey), broken where it has worn off, a short branch now
    // and then. Not one even black line: that read as painted on.
    for (let s = from + 6 + 20 * hash(seed, 11); s < to - 20; s += 14 + 30 * hash(s, 12, seed)) {
      const len = 4 + 10 * hash(s, 14, seed);
      const shade = tone(0.3 + 0.08 * hash(s, 17, seed));
      let o = 0;
      let at = s;
      for (let i = 0; at < s + len; i++) {
        const k = kAt(at);
        const [a, b] = [lo(k) + 0.3, hi(k) - 0.3];
        if (b - a < 1) break;
        if (i === 0) o = a + (b - a) * hash(s, 13, seed);
        const next = at + 0.18 + 0.3 * hash(at, 15, seed);
        const no = Math.max(a, Math.min(b, o + (hash(at, 16, seed) - 0.5) * 0.14));
        if (hash(at, 19, seed) > 0.12) this.line(f, at, o, next, no, 0.007 + 0.014 * hash(at, 18, seed) ** 2, shade, lift);
        if (hash(at, 20, seed) < 0.07) {
          const side = hash(at, 23, seed) < 0.5 ? -1 : 1;
          this.line(f, at, o, at + 0.12 + 0.25 * hash(at, 24, seed), Math.max(a, Math.min(b, o + side * (0.1 + 0.25 * hash(at, 25, seed)))), 0.006, shade, lift);
        }
        at = next;
        o = no;
      }
    }
    // And one across, here and there.
    for (let s = from + 9; s < to - 9; s += 11) {
      if (hash(s, 21, seed) > 0.3) continue;
      const k = kAt(s);
      this.crack(f, s, s + 2.4, lo(k), hi(k), hash(s, 22, seed), tone(0.3 + 0.08 * hash(s, 26, seed)));
    }
  }

  /**
   * A crack across part of a slab, sealed: a wandering line of short kinks, from a hairline to a centimetre and a half
   * wide, in `tint` (a shade darker than the surface it lies on).
   */
  crack(f: Frame, s0: number, s1: number, o0: number, o1: number, r: number, tint: string): void {
    const lift = () => this.road;
    let s = s0 + (s1 - s0) * (0.2 + 0.6 * r);
    let o = o0 + 0.1;
    const steps = 12;
    const run = (o1 - o0 - 0.2) / steps;
    for (let i = 0; i < steps; i++) {
      const ns = Math.max(s0 + 0.2, Math.min(s1 - 0.2, s + (hash(r, i) - 0.5) * 0.4));
      const no = o + run * (0.6 + 0.8 * hash(i, r));
      if (hash(r, i, 3) > 0.1) this.line(f, s, o, ns, Math.min(o1 - 0.1, no), 0.006 + 0.01 * hash(r, i, 5) ** 2, tint, lift);
      s = ns;
      o = no;
      if (o > o1 - 0.15) break;
    }
  }

  /** Gullies in the gutter on one side, every `every` metres: an iron grate in a concrete frame. */
  gullies(f: Frame, k0: number, k1: number, sign: number, w: (k: number) => number, gw: number, every: number, seed: number): void {
    const lift = () => this.road;
    for (let s = Math.ceil((f.s[k0] + 3 + 6 * hash(seed)) / every) * every; s < f.s[k1] - 1; s += every) {
      const k = Math.min(f.n - 1, Math.max(0, f.s.findIndex((v) => v >= s)));
      const o = sign * (w(k) - gw / 2);
      const rect = (hs: number, ho: number): [number, number][] => [[s - hs, o - ho], [s + hs, o - ho], [s + hs, o + ho], [s - hs, o + ho]];
      this.flat(f, rect(0.3, Math.min(0.2, gw / 2 + 0.03)), '#777570', lift);
      // Cast iron left out in the rain: rust brown, as the tour showed them.
      this.flat(f, rect(0.25, Math.min(0.16, gw / 2 - 0.01)), '#2a211c', () => lift() + 0.002);
      for (let i = -2; i <= 2; i++) this.line(f, s + i * 0.09, o - 0.12, s + i * 0.09, o + 0.12, 0.025, '#4a372d', () => lift() + 0.003);
    }
  }

  /** A round manhole cover in the middle of the road. */
  manhole(f: Frame, s: number, o: number): void {
    const lift = () => this.road;
    const disc = (r: number): [number, number][] => Array.from({ length: 12 }, (_, i) => [s + Math.cos((i / 12) * Math.PI * 2) * r, o + Math.sin((i / 12) * Math.PI * 2) * r]);
    this.flat(f, disc(0.36), '#5c5c5a', lift);
    this.flat(f, disc(0.31), '#3d3e40', () => lift() + 0.002);
  }

  // ---------------------------------------------------------------- the rest of the road surface, the school, the signs on the road

  fill(m: string, rings: number[][]): void {
    const r0 = rings[0];
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < r0.length; i += 2) {
      cx += r0[i];
      cz += r0[i + 1];
    }
    cx /= r0.length / 2;
    cz /= r0.length / 2;
    if (!this.parts.mine(cx, cz)) return;
    const p: [number, number][][] = rings.map((r) => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]] as [number, number]));
    // Claimed now with the streets, built once all are in (finishing): under the streets that cross it.
    const block: Prism = { m, y0: this.road - 0.06, y1: this.road, p, d: 4 };
    claimPrism(block, RANK.carriageway);
    this.laterBlocks.push(block);
    this.later.push(() => this.fillMesh(m, block, cx, cz));
    if (m === 'road') this.later.push(() => this.slabs(p[0]));
  }

  /** An old concrete lane's joints across, sealed with tar as the streets' are; none where a street runs over its end. */
  slabs(ring: Pt[]): void {
    const plan = { point: (x: number, z: number) => [x, z] } as Frame; // here along and across are the map's x and z
    const on = (x: number, z: number) => DETAIL.runs.some(({ p, w }) => {
      for (let k = 0; k < p.length / 2; k++) if (Math.hypot(p[2 * k] - x, p[2 * k + 1] - z) < Math.max(w[2 * k], w[2 * k + 1]) + 0.3) return true;
      return false;
    });
    for (const [a, b] of slabJoints(ring)) {
      if ([0, 0.5, 1].some((t) => on(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))) continue;
      this.tar(plan, a[0], a[1], b[0], b[1], 0.022, '#4e4a43', () => this.road, 0.06);
    }
  }

  fillMesh(m: string, block: Prism, cx: number, cz: number): void {
    const g = prismGeometry(block);
    let material: THREE.Material;
    let tag = 'road';
    let tint: THREE.Color;
    if (m === 'road') {
      material = this.material('concrete'); // Molenhoek's old lanes: the streets' concrete (it was a floor's, and looked like ice)
      tint = new THREE.Color('#a19a8c');
    } else if (m === 'forecourt') {
      material = this.material('pavers');
      tag = 'pave_light';
      tint = new THREE.Color('#b9b5ad');
    } else {
      const pf = PROFILES[m.slice(3)] ?? PROFILES.asphalt;
      // Beside Briel's core the widening is asphalt.
      const surface: Surface = pf.core ? 'asphalt' : pf.road;
      material = this.material(surface);
      tint = new THREE.Color(pf.core ? pf.edge! : pf.tint).multiplyScalar(0.97);
    }
    this.parts.get(cx, cz, material, tag, COVER_ORDER).cover(g, tint);
    g.dispose();
  }

  /** Clinkers in the tint `t` over the village's paving: a parking bay's dark fill or light edging, a forecourt. */
  patch(t: string, rings: number[][]): void {
    const r0 = rings[0];
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < r0.length; i += 2) {
      cx += r0[i];
      cz += r0[i + 1];
    }
    cx /= r0.length / 2;
    cz /= r0.length / 2;
    if (!this.parts.mine(cx, cz)) return;
    const p: [number, number][][] = rings.map((r) => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]] as [number, number]));
    // Over the paving it lies on, which gives way under it (world/groundLayers.ts); built in finishing.
    const block: Prism = { m: 'pave_grey', y0: this.road + PATCH_LIFT - 0.01, y1: this.road + PATCH_LIFT, p, d: 4 };
    claimPrism(block, RANK.plateau);
    this.laterBlocks.push(block);
    this.later.push(() => this.patchMesh(t, block, cx, cz));
  }

  patchMesh(t: string, block: Prism, cx: number, cz: number): void {
    const g = prismGeometry(block);
    const tint = new THREE.Color(t);
    this.parts.get(cx, cz, this.material('clinker'), 'pave_grey', COVER_ORDER).cover(g, tint);
    g.dispose();
  }

  /**
   * The school's plateau on Smetlededorp: the carriageway raised 6 cm with a ramp at either end, grey pavers as
   * the street, red-brown ones where the crossing is, and the zebra on it.
   */
  school(s: Detail['school'], zebras: Spot[]): void {
    const f = new Frame(s.p, 0);
    const TOP = 0.06;
    const RAMP = 1.2;
    const end = f.s[f.n - 1];
    const lift = (k: number) => this.road + TOP * Math.min(1, f.s[k] / RAMP, (end - f.s[k]) / RAMP);
    const wa = (k: number) => s.w[2 * k];
    const wb = (k: number) => -s.w[2 * k + 1];
    const grey = new THREE.Color('#8e8d8a');
    const red = new THREE.Color('#94564a');
    const isRed = (k: number) => f.x[k] >= s.red[0] && f.x[k] <= s.red[1];
    this.runKey = 'school';
    this.rank = RANK.plateau; // over the street's carriageway, which gives way under it
    for (const [k0, k1, r] of spans(f.n, isRed)) {
      const tint = r ? red : grey;
      this.strip(f, k0, k1, wb, wa, 'clinker', (k) => lift(k), (k, _o, out) => out.copy(tint).multiplyScalar(0.96 + 0.08 * hash(k, 5)), [0, 0.5, 1], 1, 'pave_grey', COVER_ORDER - 0.05);
    }
    // Its sides: the step down to the street's pavers.
    this.riser(f, 0, f.n - 1, wa, () => this.road - 0.02, lift, '#7d7c79', true);
    this.riser(f, 0, f.n - 1, wb, () => this.road - 0.02, lift, '#7d7c79', true);
    const inner = (k: number) => f.s[k] > RAMP && end - f.s[k] > RAMP;
    for (const [k0, k1, top] of spans(f.n, inner)) if (top) this.block(f, k0, k1, wb, wa, TOP - 0.01, 'pave_grey');
    this.rank = RANK.carriageway;
    for (const z of zebras) {
      // Bands along the street, half a metre wide and as far apart, three metres long, across the whole carriageway.
      let best = 0;
      for (let k = 0; k < f.n; k++) if (Math.hypot(f.x[k] - z.x, f.z[k] - z.z) < Math.hypot(f.x[best] - z.x, f.z[best] - z.z)) best = k;
      const sm = f.s[best];
      const topLift = () => this.road + TOP;
      for (let o = -z.w[1] + 0.45; o < z.w[0] - 0.4; o += 1.0) this.flat(f, [[sm - 1.5, o], [sm + 1.5, o], [sm + 1.5, o + 0.5], [sm - 1.5, o + 0.5]], '#e4e3dd', topLift);
    }
  }

  /** Shark's teeth across the carriageway where a street gives way: white triangles pointing at the drivers. */
  teeth(t: Spot): void {
    // The street's frame near the spot: a short one from the spot back along the street.
    const back = 3;
    const f = new Frame([t.x, t.z, t.x - t.u[0] * back, t.z - t.u[1] * back], 0);
    const lift = () => this.road;
    // Half a metre wide, 0.75 m apart, as many as fit 0.25 m in from either edge, the row centred between them.
    const lo = -t.w[1] + 0.25;
    const hi = t.w[0] - 0.25;
    const n = Math.max(1, Math.floor((hi - lo - 0.5) / 0.75) + 1);
    const first = (lo + hi) / 2 - ((n - 1) * 0.75 + 0.5) / 2;
    for (let i = 0; i < n; i++) {
      const o = first + i * 0.75;
      // The base along the give-way line, the point 0.6 m back towards the driver.
      this.flat(f, [[0.4, -o], [0.4, -(o + 0.5)], [1.0, -(o + 0.25)]], '#e2e1db', lift);
    }
  }
}

/** Runs of consecutive indices 0..n-1 where `test` is the same: [first, last, value], each sharing its last with the next's first. */
function spans(n: number, test: (k: number) => boolean): [number, number, boolean][] {
  const out: [number, number, boolean][] = [];
  let start = 0;
  for (let k = 1; k <= n; k++) {
    if (k === n || test(k) !== test(start)) {
      // A kerb running out at k ends there: the strip reaches the station where it stops.
      out.push([start, Math.min(n - 1, k), test(start)]);
      start = k;
    }
  }
  return out.filter(([a, b]) => b > a);
}

const hidden = new Set(DETAIL.hide);
/** Development only: ?noroads leaves the village's plain road surface, for comparing looks and cost. */
const OFF = import.meta.env.DEV && new URLSearchParams(location.search).has('noroads');

/**
 * Whether a profile's side without a kerb is the fields' rough verge (VERGE_EARTH): grass up to the carriageway there, as
 * on Street View (3 Dec 2026); the open data's road surface beyond it is not drawn.
 */
function grassVergeSide(pf: Profile, side: 0 | 1): boolean {
  const minus = side === 1 ? pf.apronMinus : undefined;
  return (minus ? minus.tint : pf.apron ? pf.apronTint : undefined) === VERGE_EARTH;
}

/**
 * The streets' runs (their stations, half widths and aprons) as drawn, for the plots' ways to the street and the front
 * gardens (world/plots.ts): no apron where a side without a kerb is grass up to the carriageway.
 */
let drawnRuns: Run[] | null = null;
/** The streets as a wheel feels them (world/roadFeel.ts Roads): what they are laid in, and the slabs' joints as they are drawn (`run`). */
const TREADS: Record<Surface, Bed['tread']> = { concrete: 'concrete', asphalt: 'asphalt', pavers: 'pavers', tiles: 'pavers', gravel: 'gravel', clinker: 'clinker' };
export const streetBeds = (): Bed[] =>
  streetRuns().map((r) => {
    const pf = PROFILES[r.pf] ?? PROFILES.asphalt;
    return { p: r.p, w: r.w, tread: TREADS[pf.road], ...(pf.road === 'concrete' ? { every: Math.max(1, Math.round((pf.slab ?? 5) / 2.5)), core: pf.core } : {}) };
  });

export const streetRuns = (): readonly Run[] =>
  (drawnRuns ??= DETAIL.runs.map((r) => {
    const pf = PROFILES[r.pf] ?? PROFILES.asphalt;
    const sides = ([0, 1] as const).filter((side) => grassVergeSide(pf, side));
    if (!sides.length) return r;
    const q = [...r.q];
    for (let k = 0; k < r.p.length / 2; k++) for (const side of sides) if (!(pf.kerb && r.k[k] & (1 << side))) q[2 * k + side] = 0;
    return { ...r, q };
  }));

/** The streets as snow keeps the tracks of wheels and feet on them (world/snowPaths.ts): stations, half widths, the paving beside, and which are footpaths. */
export const trackedRuns = (): { p: number[]; w: number[]; q: number[]; feet: boolean }[] =>
  streetRuns().map((r) => ({ p: r.p, w: r.w, q: r.q, feet: !!(PROFILES[r.pf] ?? PROFILES.asphalt).path }));

/** The crossings, where feet clear the snow from the street (world/snowPaths.ts). */
export const zebraCrossings = (): { x: number; z: number; u: [number, number]; w: [number, number] }[] => DETAIL.zebras;

/** The pieces of road beside the runs as drawn (forecourts, junctions, the old road before a street model): outline and holes each. */
export const streetFills = (): [number, number][][][] =>
  DETAIL.fills.map((f) => f.r.map((r) => Array.from({ length: r.length / 2 }, (_, i): [number, number] => [r[2 * i], r[2 * i + 1]])));

/** The streets with an earth verge where they have no kerb, for the grass that grows over it (world/roadVerges.ts); footpaths have none. */
export const vergedRuns = (): Verged[] =>
  OFF ? [] : streetRuns().flatMap((r) => {
    const pf = PROFILES[r.pf] ?? PROFILES.asphalt;
    const st = pf.setts && pf.gutter ? pf.gutter.w : 0; // the setts outside the carriageway
    return pf.path || !pf.shoulder ? [] : [{ p: r.p, w: r.w, k: r.k, q: r.q.map((q) => Math.max(st, q)), verge: pf.shoulder.w, kerbs: !!pf.kerb, loose: pf.road === 'gravel' }];
  });

/**
 * Where the streets' hard paving ends at the grass (world/pavingSeams.ts): the pavements' backs, the kerbs with none behind
 * them and the footpaths, each with its height over the lawn. A side with an earth verge has none (vergedRuns).
 */
export const pavedEdges = (): Paved[] =>
  OFF ? [] : streetRuns().flatMap((r) => {
    const pf = PROFILES[r.pf] ?? PROFILES.asphalt;
    if (pf.road === 'gravel') return [];
    const n = r.p.length / 2;
    return ([0, 1] as const).flatMap((side) => {
      const kerb = (k: number) => !!pf.kerb && !!(r.k[k] & (1 << side));
      if (!pf.kerb && !pf.path) return [];
      return spans(n, kerb).filter(([, , kerbed]) => kerbed || pf.path).map(([a, b, kerbed]): Paved => {
        const wide = (k: number) => r.w[2 * k + side] + Math.max(0, r.q[2 * k + side]) + (kerbed ? KERB : 0);
        const up = (k: number) => {
          const h = kerbed ? (r.k[k] & (4 << side) ? 0.025 : pf.kerb!.h) : 0;
          return ROAD_LIFT + (kerbed && r.q[2 * k + side] > 0 ? Math.max(0.025, h - 0.04) : h); // as the pavement's back lies
        };
        const line = pathSides(r.p.slice(2 * a, 2 * b + 2), (k) => wide(a + k))[side];
        const lift = Array.from({ length: b - a + 1 }, (_, k) => up(a + k));
        return { line, closed: false, lift: side === 0 ? lift.reverse() : lift }; // the + side runs back (world/edgeStrips.ts)
      });
    });
  });

let heights: ((x: number, z: number) => number) | null = null;
/** How high a street's paving lies over the lawn at (x, z), 0 beside it (world/streetHeight.ts). */
export const streetHeight = (x: number, z: number): number =>
  OFF ? 0 : (heights ??= streetHeights(streetRuns().map((r) => {
    const { kerb } = PROFILES[r.pf] ?? PROFILES.asphalt;
    return { p: r.p, w: r.w, q: r.q, road: ROAD_LIFT, kerb: (k, side) => (kerb && r.k[k] & (1 << side) ? (r.k[k] & (4 << side) ? 0.025 : kerb.h) : 0) };
  })))(x, z);

/** The surroundings without the road blocks (and footpaths' gravel) drawn here instead; they stay for walking on. */
export function withRoadDetail<T extends Surroundings>(s: T): T {
  if (!s.prisms || OFF) return s;
  return { ...s, prisms: s.prisms.filter((p) => !hidden.has(`${p.m}|${p.p[0][0][0]}|${p.p[0][0][1]}|${p.p[0].length}`)) };
}

/** A metre of paint and sealant picking up the grain of the aggregate underneath.
 * The flat details already carry UVs in metres. Mipmaps average the flecks back to a solid line at driving distance. */
function markingGrain(): THREE.DataTexture {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const grit = hash(i / 4, 17);
    const value = Math.round(252 - 9 * grit - 90 * grit ** 8);
    pixels.set([value, value, value, 255], i);
  }
  const tile = new THREE.DataTexture(pixels, size, size);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

/**
 * The paint, joints and iron: matte (a glossy dark line catches the sky at a low angle), a few
 * millimetres up and pulled forward in depth so the surface under them never shows through, even far off. The
 * ground's shading darkens them in the shade of the houses and trees, as it does the road (main.ts).
 */
export const roadPaint = new THREE.MeshStandardMaterial({ map: phone ? null : markingGrain(), vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });

/**
 * The streets' pieces for the tiles, and their blocks for walking on: the ring's (round the plot, at the start) or
 * the village's (when it loads). `ground`: the lawn's height over the relief.
 */
export function buildRoadDetail(village: boolean, renderer: THREE.WebGLRenderer, ground: number): { tiles: { key: string; pieces: Piece[] }[]; blocks: Prism[] } {
  return runNow(building(village, renderer, ground));
}

/**
 * The same between frames (runSoon): the village's, built while play goes on, its cuts worked out by `cutter`
 * (world/groundCutter.ts). `claimed` is called once every strip is claimed (the last of the village's claims), before
 * the streets ask for their own cuts: the asks made in it are cut first.
 */
export function buildRoadDetailSoon(village: boolean, renderer: THREE.WebGLRenderer, ground: number, between: () => Promise<unknown>, cutter: GroundCutter, claimed: () => void): Promise<{ tiles: { key: string; pieces: Piece[] }[]; blocks: Prism[] }> {
  return runSoon(building(village, renderer, ground, cutter, claimed), between);
}

function* building(village: boolean, renderer: THREE.WebGLRenderer, ground: number, cutter?: GroundCutter, claimed?: () => void): Generator<void | Promise<unknown>, { tiles: { key: string; pieces: Piece[] }[]; blocks: Prism[] }> {
  if (OFF) return { tiles: [], blocks: [] };
  const b = new Builder(village, renderer, ground, roadPaint);
  for (const r of DETAIL.runs) {
    b.run(r);
    yield;
  }
  for (const fl of DETAIL.fills) b.fill(fl.m, fl.r);
  if (village) b.school(DETAIL.school, DETAIL.zebras);
  for (const p of DETAIL.patches ?? []) b.patch(p.t, p.r);
  for (const t of DETAIL.teeth) b.teeth(t);
  if (cutter) {
    claimed?.();
    let ahead: Cuts | undefined;
    yield b.askCuts(cutter).then(([strips]) => {
      ahead = strips;
    });
    yield* b.finishing(ahead);
  } else yield* b.finishing();
  return { tiles: b.parts.tiles(), blocks: b.parts.blocks };
}
