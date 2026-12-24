import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrain } from './terrain';
import type { DipSpec, Opening, Prism, RoofSpec, Surroundings } from './houseData';
import { blockMaterial, paint, prismGeometry, tintedMaterial } from './houseMeshes';
import { solidNormals } from './normals';
import type { Piece, TileData } from './tiles';
import { fieldRows } from './fields';
import { hedgeKind, hedgeYear, sway } from './wind';
import { paneGeometry, paneLook, paneMaterial, porchPoolMaterial, COVER } from './windows';
import { brickLook, byteAttribute, frameColour, glazeable, Houses, isBrick, renderable, roofLook, stable } from './facadeLook';
import { brickSurface } from './brickSurface';
import { toneClayRoof } from './roofTone';
import { addWater, waterClock, waterLine, waterMaterial } from './water';
import { bankMesh, bankWater } from './banks';
import { leafy } from './leaves';
import { treeCrown, treeTrunk } from './vegetation';
import { spaceTrees } from './treeSpacing';
import { bakeStandIns } from './groundShade';
import { cardCrown, cardTrunk, crownFit, FORK, HEIGHT, Kind, KINDS, splitWood, spotHash, TOP, TRUNK_OF, TRUNKS, treeKind, VARIANTS } from './cardTrees';
import { hedgeCardMesh, hedgeCardPieces } from './hedgeCards';
import { potPieces, type DoorPot } from './doorPots';
import { hedgeMean } from './hedgeLeaves';
import { houseSpots, planeAt, type Light } from './houseOpenings';
import { barkMaterial, cardsBuilt, enlist, leafCardMaterial, plainForBake, switchTrees, twigCardMaterial } from './leafCards';
import { reflectionSkips } from './reflections';
import { houseIndex } from './houseIndex';
import { pointInside } from './houseKeys';
import { boardColour } from './outbuildings';
import { clearOfRoofs, flatEdgeSides, FRAME, RoofGrid, type Downpipe, type Hole } from './housePlan';
import { cutWall } from './wallCut';
import { bandedWalls, boxSides, chimney, COPING_DEEP, FASCIA_DEEP, flatEdge, flatRoofParts, flatStrip, openingTrim, roofEdges, roofExtras, roofFrame, type OpeningContext, type RoofEdges, type SolarArray } from './houseTrim';
import { doorColour, FLAT_STRIP_SHARE, GARAGE_MADE_UP, garageColour, houseStyle, roofTile } from './houseStyle';
import { roofRelief, TILE_BYTE } from './roofRelief';
import type { RoofField } from './roofField';
import { inHomes } from './modelRoofs';
import { snowy } from './snowCover';
import { wireGeometry, wireMaterial } from './thinWires';
import { sunOnWalls } from './wallSun';

/**
 * Around the plot, from Flemish open data (GRB footprints, DHM laser heights;
 * see tools/neighbours.py): the pitched roofs and gables of neighbouring
 * houses (their walls are ordinary blocks), and trees where the laser scan
 * found tall vegetation. Trees are made in code: a tapered, forked trunk and a connected
 * irregular crown, in three shapes, drawn as instances (a few draw
 * calls for all of them).
 *
 * The neighbours' roofs carry tiles in their own colour, their gables the
 * brick of the walls below (each house its own shade, render, roof covering and
 * frames: world/facadeLook.ts), and their walls windows, doors and garage doors
 * (made up in the style of the street by tools/facades.py): frames, doors
 * and sills are one draw call, the glass (mirroring the sky, with curtains,
 * nets and blinds behind it: world/windows.ts) another.
 * Fence posts along the garden fences are one more. Every pitched roof has gutters along its
 * eaves and downpipes to the ground (zinc grey unless the street survey says otherwise), all in
 * one draw call too. The street lamps on the poles, the cables between the poles and the solar
 * panels on the roofs (where the aerial photo shows them) are a few more.
 *
 * All of it is built per tile (world/tiles.ts), with materials shared by every tile; roof tiles
 * and the bricks of the gables carry their colour per vertex, so a tile is about twenty draw
 * calls whatever colours its roofs and walls have.
 */

const gableMat = new THREE.MeshStandardMaterial({ color: '#b98068', roughness: 0.9, side: THREE.DoubleSide });
const barkMat = new THREE.MeshStandardMaterial({ color: '#5b4a3a', roughness: 1, vertexColors: true });
const windowGlass = new THREE.MeshPhysicalMaterial({ color: '#dfeff5', roughness: 0.05, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide });
const skylightFrame = new THREE.MeshStandardMaterial({ color: '#3a3634', roughness: 0.6, side: THREE.DoubleSide });
const gableFrame = new THREE.MeshStandardMaterial({ color: '#f3f1ec', roughness: 0.5, side: THREE.DoubleSide });
const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
sway(leafMat, 0.03, 0.012, true); // the crowns move in the wind and are turning (world/wind.ts)
leafy(leafMat, 3, 0.7, 0.45, true); // and have leaves (world/leaves.ts), a tile of them 3 m across: clumps of about 40 cm; they fall by the date
// Medium and up: the trees by kind, of leaf cards round their branches (world/cardTrees.ts), barked trunks; the
// smooth crowns above and their trunks are then not drawn (setTreeDetail).
// The lighter crowns (the far trees, and the near ones' shadows) have no branches drawn; bare, their own twig cards
// keep their outline (before those, they kept some leaves for it: leafCardMaterial's `bareCap`).
const cardLeafMat = leafCardMaterial(0.03, 0.012, true, 0.6);
// The bare twigs' cards (world/cardTrees.ts CardCrown `twigs`), seen as the leaves fall: swaying with the leaves, less flutter.
const cardTwigMat = twigCardMaterial(0.03, 0.006);
// Conifers keep their colour in autumn and let less light through.
const cardNeedleMat = leafCardMaterial(0.02, 0.008, false, 0.25);
const cardBarkMat = barkMaterial();
// The same three for the near trees' full crowns and their branches (the same shaders): the reflections leave these out
// and show those trees' lighter crowns instead (world/reflections.ts).
const nearLeafMat = leafCardMaterial(0.03, 0.012, true, 0.6);
const nearNeedleMat = leafCardMaterial(0.02, 0.008, false, 0.25);
const branchMat = barkMaterial(0.03); // swaying as the sprays on them do
const fineWoodMat = barkMaterial(0.03, true); // the thin wood among them
const nearTwigMat = twigCardMaterial(0.03, 0.006);
for (const m of [nearLeafMat, nearNeedleMat, branchMat, fineWoodMat, nearTwigMat]) reflectionSkips.materials.add(m);
enlist([], [leafMat, barkMat]);
// The ground's baked shade (world/groundShade.ts) takes no cut-out shapes: the smooth crowns throw it for the cards.
bakeStandIns.add(plainForBake);
const gutterMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.55 });
// Snow lies on what faces up: sills, chimney caps, doorsteps (world/snowCover.ts).
const frameMat = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
// The box balls by the front doors (world/doorPots.ts): leaves have no sheen, and the frames' gloss made a grey, shiny
// globe of the ball under its sprigs. With the sprigs (Medium and up) it is their dark inside; without them (Low, a
// phone) it is the ball's own green, lighter. A colour, no other shader.
const potBallMat = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
enlist([], [], (full) => potBallMat.color.setScalar(full ? 0.45 : 3.5));
// The same for the houses' flat parts a few centimetres off a wall or roof (lintels, shutters, edge trims, roof-window
// frames: world/houseTrim.ts), drawn 2 depth steps nearer: with the view's near plane at 5 cm a step is 3 cm at 160 m
// and 5 cm at 220 m, and they fought with the wall behind from there. (Not the window frames: their panes lie 8 mm in
// front of them.) The same shader as the frames, one more draw call per set.
const trimMat = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 }));
// Opaque and glossy: from outside, windows mostly mirror the sky over what hangs behind them (world/windows.ts).
const paneMat = paneMaterial();
// The fences' posts (the Street View walk of 3 Dec 2026: no white posts anywhere): weathered concrete, green-coated
// steel by the gardens' mesh fences, round wooden posts along the meadows.
const postMat = new THREE.MeshStandardMaterial({ color: '#a29f97', roughness: 0.92 });
const steelPostMat = new THREE.MeshStandardMaterial({ color: '#2c4434', roughness: 0.5, metalness: 0.35 });
const woodPostMat = new THREE.MeshStandardMaterial({ color: '#6b5f50', roughness: 0.95 });
// The near posts' shadow (world/tiles.ts Piece `castOnly`): Medium and up only, as the trees' (setTreeDetail).
const postCastMat = new THREE.MeshStandardMaterial();
const lampMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.5 });
const CABLE = 0.028; // m across
const cableMat = wireMaterial(new THREE.MeshStandardMaterial({ color: '#1d1e20', roughness: 0.6 }), CABLE);
// Not in the ground's baked shade (world/groundShade.ts): a wire is thinner than a texel there, and its shadow came
// out as a row of dark smudges along the pavement under it.
cableMat.userData.noGroundShade = true;
const panelEdgeMat = new THREE.MeshStandardMaterial({ color: '#8f9398', roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide });
let panelMat: THREE.MeshStandardMaterial | null = null;
// The sun's shadow beyond the real-time maps, from the heights round them (world/wallSun.ts): on the houses' walls,
// gables, roofs and what sits on them, the posts and the lamps; not on the ground (its own bake) nor the trees.
for (const m of [gableMat, skylightFrame, gableFrame, gutterMat, frameMat, potBallMat, trimMat, paneMat, postMat, steelPostMat, woodPostMat, lampMat, panelEdgeMat]) sunOnWalls(m);
/** What stands on the ground among the blocks that are not brick walls: sheds, carports, garden walls, posts. */
const STANDING = new Set(['concrete', 'stone', 'bluestone', 'alu', 'old_wood', 'steel']);
/** A house's brick, its render and the sun's shadow beyond the maps. */
const wallMat = (m: THREE.Material) => sunOnWalls(m.userData.brick ? brickSurface(renderable(m), true) : renderable(m));
/** Materials made on first use and shared by every tile (the roof tiles, the bungalow's gables and ceilings). */
const mats = new Map<string, THREE.Material>();
const material = (key: string, make: () => THREE.Material) => {
  if (!mats.has(key)) mats.set(key, make());
  return mats.get(key)!;
};

interface RoofParts {
  /** Gutters and downpipes (vertex colours) */
  gutters?: THREE.BufferGeometry | null;
  roof: THREE.BufferGeometry;
  gables: THREE.BufferGeometry;
  glass: THREE.BufferGeometry | null;
  frames: THREE.BufferGeometry | null;
  gableFrames: THREE.BufferGeometry | null;
  panels: THREE.BufferGeometry | null;
  /** Verge boards (vertex colours, for the frames) and ridge tiles (for the roof tiles): world/houseTrim.ts */
  trim?: THREE.BufferGeometry | null;
  ridge?: THREE.BufferGeometry | null;
}

/**
 * Gable roof over a rectangle: ridge along the long sides, 30 cm overhang. Faces are wound to
 * point outwards, so the underside can have its own colour. Roof windows are holes in the
 * slopes, gable windows holes in the gables, each with glass and a frame.
 */
type V3 = THREE.Vector3;
type Tri = (out: number[], p: V3, q: V3, s: V3, up: boolean) => void;
type Quad = (out: number[], p: V3, q: V3, s: V3, t: V3, up?: boolean) => void;

/**
 * A hip roof (all four sides slope, the ridge shortened at both ends, 45 degrees in plan) or a
 * shed roof (one slope from the low side p[0]-p[1] to the high side, with the end walls and the
 * high wall up to it in the wall's brick). Same overhang as the gable roofs.
 */
function sloped(r: RoofSpec, c: THREE.Vector2[], L: number, W: number, along: THREE.Vector2, across: THREE.Vector2, o: number,
  wall: (a: number, b: number, y: number) => V3, tri: Tri, quad: Quad): RoofParts {
  const roofPos: number[] = [];
  const roofUv: number[] = [];
  const wallPos: number[] = [];
  const wallUv: number[] = [];
  /** Positions added since `from`, with texture coordinates in metres: u along `dir`, v up the slope or the wall. */
  const uvs = (pos: number[], uv: number[], from: number, dir: THREE.Vector2, stretch: number) => {
    for (let i = from; i < pos.length; i += 3) {
      const x = pos[i] - c[0].x;
      const z = pos[i + 2] - c[0].y;
      uv.push(x * dir.x + z * dir.y, pos[i + 1] * stretch);
    }
  };
  if (r.shape === 'hip') {
    const edge = r.y - 0.15; // the overhang drops a little, as on the gable roofs
    const run = W / 2 + o;
    const stretch = Math.hypot(r.ridge - edge, run) / Math.max(0.01, r.ridge - edge);
    const half = Math.min(L, W) / 2;
    const r0 = wall(half, W / 2, r.ridge);
    const r1 = wall(Math.max(half, L - half), W / 2, r.ridge);
    const e = [wall(-o, -o, edge), wall(L + o, -o, edge), wall(L + o, W + o, edge), wall(-o, W + o, edge)];
    for (const [pts, dir] of [[[e[0], e[1], r1, r0], along], [[e[2], e[3], r0, r1], along], [[e[3], e[0], r0], across], [[e[1], e[2], r1], across]] as const) {
      const from = roofPos.length;
      if (pts.length === 4 && pts[2].distanceTo(pts[3]) > 0.01) quad(roofPos, pts[0], pts[1], pts[2], pts[3]);
      else tri(roofPos, pts[0], pts[1], pts[2], true);
      uvs(roofPos, roofUv, from, dir, stretch);
    }
  } else if (r.closed) {
    // A wedge closed (world/roofPlan.ts): the slope up to the ridge `at` across, a second slope down past the far wall
    // with the same overhang, the end walls up to both, and the far wall up to the far eaves.
    const { at, far } = r.closed;
    const k = (r.ridge - r.y) / Math.max(0.01, at);
    const kF = (r.ridge - far) / Math.max(0.01, W - at);
    for (const [p, q, s, t, slope] of [
      [wall(-o, -o, r.y - k * o), wall(L + o, -o, r.y - k * o), wall(L + o, at, r.ridge), wall(-o, at, r.ridge), k],
      [wall(-o, at, r.ridge), wall(L + o, at, r.ridge), wall(L + o, W + o, far - kF * o), wall(-o, W + o, far - kF * o), kF],
    ] as const) {
      const from = roofPos.length;
      quad(roofPos, p, q, s, t);
      uvs(roofPos, roofUv, from, along, Math.hypot(1, slope) / Math.max(0.01, slope));
    }
    for (const a of [0, L]) {
      const w0 = wallPos.length;
      tri(wallPos, wall(a, 0, r.y), wall(a, W, r.y), wall(a, at, r.ridge), false);
      if (far > r.y + 0.02) tri(wallPos, wall(a, W, r.y), wall(a, W, far), wall(a, at, r.ridge), false);
      uvs(wallPos, wallUv, w0, across, 1);
    }
    if (far > r.y + 0.02) {
      const w0 = wallPos.length;
      quad(wallPos, wall(0, W, r.y), wall(L, W, r.y), wall(L, W, far), wall(0, W, far), false);
      uvs(wallPos, wallUv, w0, along, 1);
    }
  } else {
    const k = (r.ridge - r.y) / Math.max(0.5, W); // rise per metre across
    const stretch = Math.hypot(1, k) / Math.max(0.01, k);
    const from = roofPos.length;
    // Against something as high (the other half of a pair, a taller wall: world/roofPlan.ts) it stops at its high edge.
    const end = r.tight ? 0 : o;
    quad(roofPos, wall(-o, -o, r.y - k * o), wall(L + o, -o, r.y - k * o), wall(L + o, W + end, r.ridge + k * end), wall(-o, W + end, r.ridge + k * end));
    uvs(roofPos, roofUv, from, along, stretch);
    // The walls under the slope: a triangle at each end, the high wall along the back. Against the other half of a pair
    // the ends reach 3 cm past the high edge, so no hairline shows the sky where the two halves' ends meet.
    const past = r.tight ? 0.03 : 0;
    for (const a of [0, L]) {
      const w0 = wallPos.length;
      tri(wallPos, wall(a, 0, r.y), wall(a, W + past, r.y), wall(a, W + past, r.ridge), false);
      uvs(wallPos, wallUv, w0, across, 1);
    }
    const w0 = wallPos.length;
    quad(wallPos, wall(0, W, r.y), wall(L, W, r.y), wall(L, W, r.ridge), wall(0, W, r.ridge), false);
    uvs(wallPos, wallUv, w0, along, 1);
  }
  const c0 = wallPos.length;
  closeUnder(r, wallPos, wall, quad, L, W);
  for (let i = c0; i < wallPos.length; i += 3) {
    const x = wallPos[i] - c[0].x;
    const z = wallPos[i + 2] - c[0].y;
    wallUv.push(x * along.x + z * along.y, x * across.x + z * across.y);
  }
  const make = (pos: number[], uv: number[]) => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return solidNormals(g); // a gable's triangles can have no area (world/normals.ts)
  };
  // An empty wall set still needs the attributes the merged gables have.
  return { roof: make(roofPos, roofUv), gables: make(wallPos, wallUv), glass: null, frames: null, gableFrames: null, panels: null };
}

/**
 * A ceiling under the roof at the eaves, facing down, in the gables' brick, over the roof's whole rectangle. The roof's
 * rectangle is drawn round the house's outline, so where the walls below are set back from it (a recessed front, a
 * notch in the outline, an L-shaped house) nothing closed the roof from below: from the street one looked up into it,
 * at the dark underside of its tiles, and through it under the far eaves to the sky (on Kapellenhoek, a dark band
 * with a light triangle in a house's gable end). A roof with a `ceiling` colour or `panels` keeps its underside as it
 * is. Returns the number of corners added (two triangles, or none).
 */
function closeUnder(r: RoofSpec, out: number[], wall: (a: number, b: number, y: number) => THREE.Vector3,
  quad: (out: number[], p: THREE.Vector3, q: THREE.Vector3, s: THREE.Vector3, t: THREE.Vector3, up?: boolean) => void, L: number, W: number): number {
  if (r.ceiling || r.panels?.length) return 0;
  quad(out, wall(0, 0, r.y), wall(L, 0, r.y), wall(L, W, r.y), wall(0, W, r.y), false);
  return 6;
}

/**
 * Gutters along a roof's eaves and a downpipe from each down to the ground, against the wall:
 * the eaves of both long sides of a gable roof, all four of a hip roof, the low side of a shed (and the far side of a
 * closed one).
 */
function gutters(r: RoofSpec, c: THREE.Vector2[], L: number, W: number, along: THREE.Vector2, across: THREE.Vector2, o: number, eaves: number): THREE.BufferGeometry | null {
  const color = new THREE.Color(r.gutter ?? '#8f9396');
  const foot = r.base ?? r.y - 2.7;
  const up = new THREE.Vector3(0, 1, 0);
  const box = (at: THREE.Vector3, d: THREE.Vector3, n: THREE.Vector3, w: number, h: number, t: number) => {
    if (d.clone().cross(up).dot(n) < 0) d = d.clone().negate(); // right-handed, so faces point out
    return slab(at, d, n, w, h, t, color);
  };
  const v3 = (v: THREE.Vector2, y = 0) => new THREE.Vector3(v.x, y, v.y);
  const corner = (a: number, b: number) => c[0].clone().addScaledVector(along, a).addScaledVector(across, b);
  // Each eave: from, to (with the overhang), outward, and whether it gets a downpipe.
  const lines: [THREE.Vector2, THREE.Vector2, THREE.Vector2][] = [[corner(-o, -o), corner(L + o, -o), across.clone().negate()]];
  if (r.shape !== 'shed' || r.closed) lines.push([corner(-o, W + o), corner(L + o, W + o), across.clone()]);
  if (r.shape === 'hip') lines.push([corner(-o, -o), corner(-o, W + o), along.clone().negate()], [corner(L + o, -o), corner(L + o, W + o), along.clone()]);
  const out: THREE.BufferGeometry[] = [];
  lines.forEach(([p, q, n], k) => {
    const d = v3(q.clone().sub(p).normalize());
    const nn = v3(n);
    const length = p.distanceTo(q);
    // A closed wedge's far eaves (world/roofPlan.ts): under the far slope's edge, its pipe down to what stands behind.
    const far = k === 1 && r.closed ? r.closed : null;
    const eave = far ? far.far - ((r.ridge - far.far) / Math.max(0.01, W - far.at)) * o : eaves;
    const base = far ? far.foot : foot;
    out.push(box(v3(p.clone().add(q).multiplyScalar(0.5).addScaledVector(n, 0.07), eave - 0.06), d, nn, length, 0.1, 0.13));
    if (cardsBuilt()) houseSpots.gutters.push({ a: [p.x + n.x * 0.07, p.y + n.y * 0.07], b: [q.x + n.x * 0.07, q.y + n.y * 0.07], y0: eave - 0.11, y1: eave - 0.01, half: 0.065, color: [color.r, color.g, color.b] });
    if (k > 1 || eave - base < 1.5) return; // downpipes on the two long sides only
    // Near one end (opposite ends on the two sides): along the wall, then a short bend out to the gutter.
    const at = k === 0 ? p.clone().addScaledVector(q.clone().sub(p).normalize(), o + 0.3) : q.clone().addScaledVector(p.clone().sub(q).normalize(), o + 0.3);
    const wall = at.clone().addScaledVector(n, -o + 0.06);
    out.push(box(v3(wall, (base + eave - 0.2) / 2), d, nn, 0.08, eave - 0.2 - base, 0.08));
    if (cardsBuilt()) houseSpots.pipes.push({ x: wall.x, z: wall.y, y0: base, y1: eave - 0.2, r: 0.0566, square: true, nx: n.x, nz: n.y, wall: 0.06, color: [color.r, color.g, color.b] });
    out.push(box(v3(wall.clone().addScaledVector(n, (o + 0.01) / 2), eave - 0.17), d, nn, 0.08, 0.07, o + 0.07));
  });
  const g = mergeGeometries(out);
  out.forEach((x) => x.dispose());
  return g;
}

/** `edges`: verge boards and ridge tiles in the house's trim (world/houseTrim.ts); none without. */
function roof(r: RoofSpec, edges?: RoofEdges): RoofParts {
  const frame = roofFrame(r); // c[0]-c[1] a long side (unless windows are measured from the corners as given)
  const { c, L, W, along, across } = frame;
  const o = 0.3;
  const eave = r.y - 0.15; // the overhang drops a little
  const gutter = gutters(r, c, L, W, along, across, o, eave);
  const { trim, ridge } = edges ? roofEdges(r, frame, edges) : { trim: null, ridge: null };
  const mid = new THREE.Vector3(c[0].x + (c[2].x - c[0].x) / 2, (r.y + r.ridge) / 2, c[0].y + (c[2].y - c[0].y) / 2);
  /** The roof surface at (a along, b across), and a point of a gable at (b across, height y). */
  const at = (a: number, b: number, lift = 0): THREE.Vector3 => {
    const q = c[0].clone().addScaledVector(along, a).addScaledVector(across, b);
    const t = b <= W / 2 ? (b + o) / (W / 2 + o) : (W + o - b) / (W / 2 + o);
    return new THREE.Vector3(q.x, eave + t * (r.ridge - eave) + lift, q.y);
  };
  const wall = (a: number, b: number, y: number) => {
    const q = c[0].clone().addScaledVector(along, a).addScaledVector(across, b);
    return new THREE.Vector3(q.x, y, q.y);
  };
  /** A triangle, wound so that its face points away from `inside` (or up, for the slopes). */
  const tri = (out: number[], p: THREE.Vector3, q: THREE.Vector3, s: THREE.Vector3, up: boolean) => {
    const n = q.clone().sub(p).cross(s.clone().sub(p));
    const outward = up ? n.y > 0 : n.dot(p.clone().add(q).add(s).divideScalar(3).sub(mid)) > 0;
    const [b2, b3] = outward ? [q, s] : [s, q];
    out.push(...p.toArray(), ...b2.toArray(), ...b3.toArray());
  };
  const quad = (out: number[], p: THREE.Vector3, q: THREE.Vector3, s: THREE.Vector3, t: THREE.Vector3, up = true) => {
    tri(out, p, q, s, up);
    tri(out, p, s, t, up);
  };
  const geo = (pos: number[]) => {
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return solidNormals(g); // a gable round its windows is cut into triangles, some with no area (world/normals.ts)
  };
  if (r.shape === 'hip' || r.shape === 'shed') return { ...sloped(r, c, L, W, along, across, o, wall, tri, quad), gutters: gutter, trim, ridge };

  // Slopes: one each side of the ridge, cut into strips around the roof windows.
  const roofPos: number[] = [];
  const glassPos: number[] = [];
  const framePos: number[] = [];
  const holes = r.windows ?? [];
  for (const [b0, b1] of [[-o, W / 2], [W / 2, W + o]]) {
    const own = holes.filter((h) => h.b[0] >= b0 - 1e-6 && h.b[1] <= b1 + 1e-6);
    const cuts = [-o, L + o, ...own.flatMap((h) => h.a)].sort((x, y) => x - y);
    for (let i = 0; i < cuts.length - 1; i++) {
      const [a0, a1] = [cuts[i], cuts[i + 1]];
      if (a1 - a0 < 1e-6) continue;
      const m = (a0 + a1) / 2;
      let b = b0;
      for (const h of own.filter((h) => h.a[0] <= m && m <= h.a[1]).sort((x, y) => x.b[0] - y.b[0])) {
        if (h.b[0] > b) quad(roofPos, at(a0, b), at(a1, b), at(a1, h.b[0]), at(a0, h.b[0]));
        b = h.b[1];
      }
      if (b1 > b) quad(roofPos, at(a0, b), at(a1, b), at(a1, b1), at(a0, b1));
    }
    for (const h of own) {
      const [ha0, ha1] = h.a;
      const [hb0, hb1] = h.b;
      quad(glassPos, at(ha0, hb0), at(ha1, hb0), at(ha1, hb1), at(ha0, hb1));
      const f = 0.06; // frame: four strips just above the slope
      quad(framePos, at(ha0, hb0, 0.03), at(ha1, hb0, 0.03), at(ha1, hb0 + f, 0.03), at(ha0, hb0 + f, 0.03));
      quad(framePos, at(ha0, hb1 - f, 0.03), at(ha1, hb1 - f, 0.03), at(ha1, hb1, 0.03), at(ha0, hb1, 0.03));
      quad(framePos, at(ha0, hb0, 0.03), at(ha0 + f, hb0, 0.03), at(ha0 + f, hb1, 0.03), at(ha0, hb1, 0.03));
      quad(framePos, at(ha1 - f, hb0, 0.03), at(ha1, hb0, 0.03), at(ha1, hb1, 0.03), at(ha1 - f, hb1, 0.03));
    }
  }

  // Gables: a triangle at each end, with holes for gable windows.
  const gablePos: number[] = [];
  const gableFramePos: number[] = [];
  for (const end of [0, 1] as const) {
    const a = end === 0 ? 0 : L;
    const shape = new THREE.Shape([new THREE.Vector2(0, r.y), new THREE.Vector2(W, r.y), new THREE.Vector2(W / 2, r.ridge - 0.1)]);
    const own = (r.gableWindows ?? []).filter((g) => g.end === end);
    for (const g of own) {
      shape.holes.push(new THREE.Path([new THREE.Vector2(g.b[0], g.y[0]), new THREE.Vector2(g.b[1], g.y[0]), new THREE.Vector2(g.b[1], g.y[1]), new THREE.Vector2(g.b[0], g.y[1])]));
      const n = end === 0 ? -0.02 : 0.02; // glass and frame just outside the gable
      quad(glassPos, wall(a + n, g.b[0], g.y[0]), wall(a + n, g.b[1], g.y[0]), wall(a + n, g.b[1], g.y[1]), wall(a + n, g.b[0], g.y[1]), false);
      const f = 0.06;
      for (const [x0, x1, y0, y1] of [[g.b[0], g.b[1], g.y[0], g.y[0] + f], [g.b[0], g.b[1], g.y[1] - f, g.y[1]], [g.b[0], g.b[0] + f, g.y[0], g.y[1]], [g.b[1] - f, g.b[1], g.y[0], g.y[1]]]) {
        quad(gableFramePos, wall(a + 2 * n, x0, y0), wall(a + 2 * n, x1, y0), wall(a + 2 * n, x1, y1), wall(a + 2 * n, x0, y1), false);
      }
    }
    const flat = new THREE.ShapeGeometry(shape);
    const p = flat.attributes.position;
    const idx = flat.index!;
    for (let i = 0; i < idx.count; i += 3) {
      const v = [0, 1, 2].map((k) => wall(a, p.getX(idx.getX(i + k)), p.getY(idx.getX(i + k))));
      tri(gablePos, v[0], v[1], v[2], false);
    }
    flat.dispose();
  }
  const shut = closeUnder(r, gablePos, wall, quad, L, W);

  // Panels: upright quads with a sloping top (sides of roof-window wells, walls up to the roof).
  const panelPos: number[] = [];
  for (const q of r.panels ?? []) {
    const [ax, az] = q.a;
    const [bx, bz] = q.b;
    const v = [new THREE.Vector3(ax, q.y0, az), new THREE.Vector3(bx, q.y0, bz), new THREE.Vector3(bx, q.yb, bz), new THREE.Vector3(ax, q.ya, az)];
    panelPos.push(...v[0].toArray(), ...v[1].toArray(), ...v[2].toArray(), ...v[0].toArray(), ...v[2].toArray(), ...v[3].toArray());
  }
  // Texture coordinates in metres: tiles run along the ridge with their rows parallel to the
  // eaves (v up the slope); gables run across with v the height, so brick courses line up
  // with the walls below.
  const slope = Math.hypot(r.ridge - eave, W / 2 + o) / Math.max(0.01, r.ridge - eave);
  const roofGeo = geo(roofPos)!;
  const gableGeo = geo(gablePos)!;
  for (const [g, uvOf] of [
    [roofGeo, (x: number, y: number, z: number) => [(x - c[0].x) * along.x + (z - c[0].y) * along.y, (y - eave) * slope]],
    [gableGeo, (x: number, y: number, z: number) => [(x - c[0].x) * across.x + (z - c[0].y) * across.y, y]],
  ] as const) {
    const p = g.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) uv.set(uvOf(p.getX(i), p.getY(i), p.getZ(i)), i * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  // The ceiling's last corners: its texture laid flat (along, across), not up the wall.
  const gp = gableGeo.attributes.position;
  const guv = gableGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = gp.count - shut; i < gp.count; i++) {
    const x = gp.getX(i) - c[0].x;
    const z = gp.getZ(i) - c[0].y;
    guv.setXY(i, x * along.x + z * along.y, x * across.x + z * across.y);
  }
  return { roof: roofGeo, gables: gableGeo, glass: geo(glassPos), frames: geo(framePos), gableFrames: geo(gableFramePos), panels: geo(panelPos), gutters: gutter, trim, ridge };
}

/** A box `w` wide (along `d`), `h` high and `t` deep (along `n`), centred at `at`, in one colour. */
function slab(at: THREE.Vector3, d: THREE.Vector3, n: THREE.Vector3, w: number, h: number, t: number, color: THREE.Color): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, t).toNonIndexed();
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().makeBasis(d, new THREE.Vector3(0, 1, 0), n).setPosition(at));
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([color.r, color.g, color.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** A slab's face turned to `n`, lit as if turned `angle` radians up (only its normals change). */
function facingUp(g: THREE.BufferGeometry, n: THREE.Vector3, angle: number): THREE.BufferGeometry {
  const a = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) if (a.getX(i) * n.x + a.getZ(i) * n.z > 0.99) a.setXYZ(i, n.x * Math.cos(angle), Math.sin(angle), n.z * Math.cos(angle));
  return g;
}

/**
 * Windows, doors and garage doors on the neighbours' walls: a frame, glass (or a door panel) in it, a centre bar on wide
 * windows, a transom under a top light on some houses and a sill in the house's stone under each window; round them the
 * house's lintels, doorsteps and shutters (world/houseTrim.ts). Most sit back in a hole in their wall (`holes`: world/housePlan.ts `planReveals`, the hole
 * itself world/wallCut.ts), their frame's face 10 to 16 cm behind the wall's, the sill reaching from the frame to 5 cm
 * out of the wall and a stone threshold under a door; the rest stand a few centimetres proud of the brick, as they did.
 * `ground`: the flat ground's height, to tell the ground floor's windows from those above. `pitched`: the keys of the
 * houses with a pitched roof.
 */
function buildOpenings(list: Opening[], ground: number, houses: Houses, pitched: Set<number>, holes: Map<Opening, Hole>): Piece[] {
  const solid: THREE.BufferGeometry[] = [];
  const flat: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const pools: THREE.BufferGeometry[] = [];
  const pots: DoorPot[] = [];
  const sill = new THREE.Color('#d8d3c7');
  const trim: OpeningContext = { houses, groundAt: (x, z) => ground + terrain.height(x, z), pitched, list };
  list.forEach((o, i) => {
    const a = new THREE.Vector3(o.a[0], 0, o.a[1]);
    const b = new THREE.Vector3(o.b[0], 0, o.b[1]);
    let w = a.distanceTo(b);
    const d = b.clone().sub(a).normalize();
    const n = new THREE.Vector3(o.n[0], 0, o.n[1]).normalize();
    // Keep the box's frame right-handed (d x up = n) whichever way the wall runs, so faces point out.
    if (d.clone().cross(new THREE.Vector3(0, 1, 0)).dot(n) < 0) d.negate();
    const [y0, y1] = o.y;
    const h = y1 - y0;
    const mid = a.clone().add(b).multiplyScalar(0.5).setY((y0 + y1) / 2);
    const hole = holes.get(o);
    if (hole) {
      // Square in its hole: on the wall face's plane, along it.
      d.set(hole.d[0], 0, hole.d[1]);
      n.set(hole.n[0], 0, hole.n[1]);
      mid.set(hole.at[0], mid.y, hole.at[1]);
      w = hole.s1 - hole.s0 - 2 * FRAME;
    }
    // In a hole everything that stood on the wall's face moves back, the frame's face to the hole's depth.
    const back = hole ? hole.depth + 0.045 : 0;
    const out = (k: number) => mid.clone().addScaledVector(n, k - back);
    const home = houses.at(mid.x - n.x * 0.3, mid.z - n.z * 0.3); // the house the wall belongs to
    const frame = frameColour(o.f, home);
    solid.push(slab(out(0.02), d, n, w + 0.1, h + 0.1, 0.05, frame));
    const round = openingTrim(o, d, n, w, mid, trim, back);
    // For the sashes and the doors' mouldings near the eye (world/houseDetail.ts), in the measures of the parts below.
    const spot = (k: number) => {
      const at = out(k);
      return planeAt(at.x, at.z, n.x, n.z);
    };
    const light = (s0: number, s1: number, b: number, t: number, sides: number[]): Light => ({ s0, s1, y0: b, y1: t, sides: sides.map((e) => ({ w: e, d: -0.008 })) as Light['sides'] });
    solid.push(...round.solid);
    flat.push(...round.flat);
    if (round.glass) glass.push(...round.glass); // a porch lamp's (world/houseTrim.ts)
    if (round.pots) pots.push(...round.pots); // beside a front door (world/doorPots.ts)
    if (round.pool) pools.push(round.pool);
    // A stone threshold in the hole under a door (bluestone, as the steps; concrete under a garage door), level with its
    // foot and reaching 2 cm out of the wall.
    const threshold = (colour: string) => {
      if (hole) solid.push(slab(mid.clone().addScaledVector(n, (0.02 - hole.depth) / 2).setY(y0 - FRAME / 2), d, n, w + 2 * FRAME, FRAME, hole.depth + 0.02, new THREE.Color(colour)));
    };
    if (o.k === 'w') {
      const upper = y0 - (ground + terrain.height(mid.x, mid.z)) > 2;
      glass.push(paneGeometry(out(0.053), d, n, w, h, { ...paneLook(mid.x, mid.z, n.x, n.z, upper, i, h >= 1.9), home, ...(o.shed && { cell: COVER.none, home: 0 }) }, mid.x + mid.y + mid.z * 1.7));
      if (w > 1.3) solid.push(slab(out(0.056), d, n, 0.06, h, 0.02, frame));
      if (cardsBuilt()) {
        const q = spot(0.053);
        const bar = round.style?.transom && h >= 1.25 && h < 1.9 && w >= 0.45 ? y1 - Math.min(0.5, 0.3 * h) : 0;
        const across = w > 1.3 ? [[q.s - w / 2, q.s - 0.03, 0.05, 0.03], [q.s + 0.03, q.s + w / 2, 0.03, 0.05]] : [[q.s - w / 2, q.s + w / 2, 0.05, 0.05]];
        const up = bar ? [[y0, bar - 0.03, 0.05, 0.03], [bar + 0.03, y1, 0.03, 0.05]] : [[y0, y1, 0.05, 0.05]];
        houseSpots.windows.push({
          ...q, s0: q.s - w / 2 - 0.05, s1: q.s + w / 2 + 0.05, y0: y0 - 0.05, y1: y1 + 0.05, color: [frame.r, frame.g, frame.b], rise: 0.036,
          lights: across.flatMap(([a, c, l, r]) => up.map(([e, f, u, v]) => light(a, c, e, f, [l, r, u, v]))),
        });
      }
      // On some houses a transom under a top light in the taller windows (world/houseStyle.ts).
      // Not in a garden door (1.9 m or more: world/windows.ts paneLook), where it would cross at chest height.
      if (round.style?.transom && h >= 1.25 && h < 1.9 && w >= 0.45) {
        // All but its back, which lies against the glass.
        solid.push(boxSides(slab(out(0.056).setY(y1 - Math.min(0.5, 0.3 * h)), d, n, w, 0.06, 0.02, frame), [0, 1, 2, 3, 4]));
      }
      // The sill in the house's stone: bluestone, a pale stone or anthracite aluminium.
      const stone = round.style ? new THREE.Color(round.style.sill) : sill;
      if (h >= 1.9) threshold('#6b7177'); // a garden door: no sill
      else if (hole) solid.push(slab(mid.clone().addScaledVector(n, (0.05 - hole.depth) / 2).setY(y0 - 0.075), d, n, w + 0.2, 0.05, hole.depth + 0.05, stone)); // from the frame to 5 cm out
      else solid.push(slab(out(0.06).setY(y0 - 0.075), d, n, w + 0.2, 0.05, 0.14, stone));
    } else if (o.k === 'd' && o.shed) {
      // A shed's: upright boards with a dark line between them, two strap hinges and a latch.
      threshold('#8d8a83');
      const board = new THREE.Color(boardColour(mid.x, mid.z));
      solid.push(slab(out(0.045), d, n, w, h, 0.01, board.clone().multiplyScalar(0.3)));
      const count = Math.max(4, Math.round(w / 0.16));
      for (let s = 0; s < count; s++) {
        const shade = 0.86 + 0.28 * stable(mid.x, mid.z, s);
        solid.push(slab(out(0.055).addScaledVector(d, ((s + 0.5) / count - 0.5) * w), d, n, w / count - 0.012, h, 0.014, board.clone().multiplyScalar(shade)));
      }
      const iron = new THREE.Color('#2a2a2b');
      for (const y of [y0 + 0.28, y1 - 0.28]) solid.push(slab(out(0.066).addScaledVector(d, -w * 0.13).setY(y), d, n, w * 0.74, 0.045, 0.008, iron));
      solid.push(slab(out(0.072).addScaledVector(d, w * 0.39).setY(y0 + 1.02), d, n, 0.035, 0.17, 0.02, iron));
    } else if (o.k === 'd') {
      threshold('#6b7177');
      const panel = new THREE.Color(doorColour(o.c ?? '#6b4a32'));
      solid.push(slab(out(0.05), d, n, w, h, 0.02, panel));
      glass.push(paneGeometry(out(0.067).setY(y0 + h * 0.72), d, n, w * 0.3, h * 0.35, { ...paneLook(mid.x, mid.z, n.x, n.z, false, i), cell: COVER.none, sill: h * 0.545, home }, mid.x + mid.z * 1.7));
      solid.push(slab(out(0.07).addScaledVector(d, w * 0.38).setY(y0 + 1.05), d, n, 0.03, 0.18, 0.03, new THREE.Color('#9a9a96')));
      if (cardsBuilt()) {
        const [q, g] = [spot(0.06), spot(0.067)];
        const hand = q.s + (d.x * q.ax + d.z * q.az) * w * 0.38;
        const [pane, top] = [[g.s - w * 0.15, g.s + w * 0.15, y0 + h * 0.545, y0 + h * 0.895], [panel.r, panel.g, panel.b] as [number, number, number]];
        houseSpots.doors.push({
          door: { ...q, s0: q.s - w / 2, s1: q.s + w / 2, y0, y1, color: top, on: [[hand - 0.015, hand + 0.015, y0 + 0.96, y0 + 1.14, 0.025]] },
          panes: [{ ...g, s0: pane[0], s1: pane[1], y0: pane[2], y1: pane[3], color: top, inDoor: true, lights: [light(pane[0], pane[1], pane[2], pane[3], [0, 0, 0, 0])] }],
        });
      }
    } else {
      // Garage door: horizontal sections with a groove between them.
      threshold('#9d9a94');
      // A made-up colour (an outbuilding's door, world/houseStyle.ts) agrees with its frame; none darker than anthracite.
      const madeUp = h < 2.18 && GARAGE_MADE_UP.includes(o.c ?? '');
      const panel = new THREE.Color(doorColour(madeUp ? garageColour(`#${frame.getHexString()}`) : o.c ?? '#ece8df'));
      // Behind the sections, so the grooves between them are the door's own colour in shadow, not the white frame.
      solid.push(slab(out(0.048), d, n, w, h, 0.004, panel.clone().multiplyScalar(0.35)));
      // Each section with the lip along its top, which leans out and catches the sky over it (lit as turned 45 degrees
      // up): a light line on every section, in the sun and in the shade, where a dark door was one black plane.
      const k = 5;
      const lip = 0.06;
      for (let s = 0; s < k; s++) {
        const top = y0 + (h * (s + 1)) / k - 0.01;
        const face = h / k - 0.02 - lip;
        solid.push(slab(out(0.05).setY(top - lip - face / 2), d, n, w, face, 0.02, panel));
        solid.push(facingUp(slab(out(0.05).setY(top - lip / 2), d, n, w, lip, 0.02, panel), n, 0.8));
      }
    }
  });
  const out: Piece[] = [];
  const add = (geos: THREE.BufferGeometry[], material: THREE.Material, tag: string) => {
    if (!geos.length) return;
    out.push({ material, geometry: mergeGeometries(geos), tag, shadow: false, small: true });
    geos.forEach((g) => g.dispose());
  };
  add(solid, frameMat, 'alu');
  add(flat, trimMat, 'alu');
  add(glass, paneMat, 'black_glass');
  out.push(...potPieces(pots, frameMat, potBallMat));
  // The porch lamps' light round them at night (world/windows.ts): after the glass, added to what is there.
  if (pools.length) {
    out.push({ material: porchPoolMaterial(), geometry: mergeGeometries(pools), tag: 'glass', shadow: false, small: true, order: 2 });
    pools.forEach((g) => g.dispose());
  }
  return out;
}

/**
 * A flat roof's downpipe (world/housePlan.ts `planDownpipes`), with the gutters: a spout out through the roof's edge into
 * a hopper head, and the pipe from it down to the ground, in zinc grey.
 */
function downpipe(p: Downpipe): THREE.BufferGeometry {
  const zinc = new THREE.Color('#8f9396');
  const n = new THREE.Vector3(p.n[0], 0, p.n[1]);
  const d = new THREE.Vector3(p.d[0], 0, p.d[1]);
  if (d.clone().cross(new THREE.Vector3(0, 1, 0)).dot(n) < 0) d.negate(); // right-handed, so faces point out
  const at = (out: number, y: number) => new THREE.Vector3(p.x + n.x * out, y, p.z + n.z * out);
  if (cardsBuilt()) houseSpots.pipes.push({ x: p.x, z: p.z, y0: p.bottom, y1: p.top - 0.18, r: 0.0566, square: true, nx: n.x, nz: n.z, wall: 0.07, color: [zinc.r, zinc.g, zinc.b] });
  const parts = [
    slab(at(0, (p.bottom + p.top - 0.18) / 2), d, n, 0.08, p.top - 0.18 - p.bottom, 0.08, zinc),
    slab(at(0, p.top - 0.1), d, n, 0.16, 0.16, 0.14, zinc),
  ];
  if (p.spout) parts.push(slab(at(-0.05, p.top + 0.03), d, n, 0.06, 0.06, 0.12, zinc));
  const g = mergeGeometries(parts);
  parts.forEach((x) => x.dispose());
  return g;
}

const postGeo = new THREE.BoxGeometry(0.1, 1, 0.1).translate(0, 0.5, 0);
const steelPostGeo = new THREE.BoxGeometry(0.05, 1, 0.05).translate(0, 0.5, 0);
const woodPostGeo = new THREE.CylinderGeometry(0.05, 0.06, 1, 7, 1).translate(0, 0.5, 0);
// Found by world/breakage.ts among the tiles' instanced shapes (a fence's posts snapped where a car went through), by kind.
postGeo.userData.fencePost = 'concrete';
steelPostGeo.userData.fencePost = 'steel';
woodPostGeo.userData.fencePost = 'wood';
/** A post within this of a house's wall (m) stands in a garden: green steel; further out a meadow's, wood or concrete. */
const GARDEN_POST = 25;
/** Of the meadows' posts, the share of old concrete ones (the rest wooden). */
const CONCRETE_POSTS = 0.3;
/** The houses' walls in cells of GARDEN_POST metres, per set of blocks (a tile's whole set, with the houses our models stand for). */
const wallCells = new WeakMap<object, Map<number, [number, number][][]>>();
function gardenTest(prisms: Prism[]): (x: number, z: number) => boolean {
  let cells = wallCells.get(prisms);
  if (!cells) {
    const made = new Map<number, [number, number][][]>();
    for (const p of prisms) {
      if (!isBrick(p.m) || p.d !== undefined) continue;
      const ring = p.p[0];
      const keys = new Set(ring.map(([x, z]) => (Math.floor(x / GARDEN_POST) + 4096) * 8192 + Math.floor(z / GARDEN_POST) + 4096));
      for (const k of keys) (made.get(k) ?? made.set(k, []).get(k)!).push(ring);
    }
    wallCells.set(prisms, (cells = made));
  }
  const c = cells;
  // Within GARDEN_POST of a wall's edge (or inside one): its cell and the eight round it hold every such wall.
  const near = (ring: [number, number][], x: number, z: number) => {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j];
      const [dx, dz] = [ring[i][0] - ax, ring[i][1] - az];
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < GARDEN_POST) return true;
    }
    return false;
  };
  return (x, z) => {
    const [cx, cz] = [Math.floor(x / GARDEN_POST) + 4096, Math.floor(z / GARDEN_POST) + 4096];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const ring of c.get((cx + i) * 8192 + cz + j) ?? []) if (near(ring, x, z)) return true;
    return false;
  };
}

/**
 * The posts along the fences: [x, z, height] each, standing on the ground. By a house green steel, out by the meadows
 * wood or now and then old concrete, chosen by where each stands (the same on every page). Those in the tiles round the
 * eye throw the sun's shadow by a copy drawn only into its map (a post more costs the shadow pass a box, not the view).
 */
function buildPosts(list: [number, number, number][], ground: number, inGarden: (x: number, z: number) => boolean): Piece[] {
  const kinds = [
    { material: steelPostMat, geometry: steelPostGeo, at: [] as THREE.Matrix4[] },
    { material: woodPostMat, geometry: woodPostGeo, at: [] as THREE.Matrix4[] },
    { material: postMat, geometry: postGeo, at: [] as THREE.Matrix4[] },
  ];
  for (const [x, z, h] of list) {
    const kind = inGarden(x, z) ? 0 : stable(Math.round(x), Math.round(z), 59) < CONCRETE_POSTS ? 2 : 1;
    // A wooden post a little off upright and of its own height, as a meadow's are.
    const m = new THREE.Matrix4().makeScale(1, h, 1);
    if (kind === 1) m.premultiply(new THREE.Matrix4().makeRotationZ((stable(x, z, 61) - 0.5) * 0.08)).premultiply(new THREE.Matrix4().makeRotationY(stable(x, z, 62) * 6.28));
    kinds[kind].at.push(m.setPosition(x, ground + terrain.height(x, z) - 0.05, z));
  }
  return kinds.filter((k) => k.at.length).flatMap(({ material, geometry, at }) => [
    { material, geometry, tag: material === woodPostMat ? 'old_wood' : material === steelPostMat ? 'steel' : 'concrete', shadow: false, at, small: true },
    { material: postCastMat, geometry, tag: 'concrete', shadow: true, at, lod: 'near' as const, castOnly: true },
  ]);
}

/**
 * A ball of leaves of radius `r`, lumpy but smooth: an icosphere with its points pushed in and out by
 * a wave over it, and indexed: every corner is worked out once instead of once per triangle. No
 * texture coordinates: the leaves (world/leaves.ts) are laid on from the sides.
 */
function leafBall(r: number, detail: number, rand: () => number, lumpy = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('uv');
  g.rotateX(rand() * Math.PI).rotateY(rand() * Math.PI * 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const w = rand() * 6;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k) / r, y = pos.getY(k) / r, z = pos.getZ(k) / r;
    const f = 1 + lumpy * (0.11 * Math.sin(x * 4.1 + w) * Math.sin(z * 3.7 + w * 2) + 0.07 * Math.sin(y * 5.3 + w * 3));
    pos.setXYZ(k, x * r * f, y * r * f, z * r * f);
    nor.setXYZ(k, x, y, z);
  }
  const out = mergeVertices(g);
  g.dispose();
  return out;
}

/**
 * Drawing order (opaque things go by material otherwise): walls and roofs first, then trees,
 * then the ground covers, then the lawn (main.ts). What a house hides is then not worked out first:
 * the graphics chip skips pixels behind what is already drawn.
 */
const TREE_ORDER = 0.4;
/** The trees' branches: blended where they are thinner than a pixel (world/leafCards.ts barkMaterial), so before the window panes and the twigs over them. */
const WOOD_ORDER = -0.5;
const COVER_ORDER = 0.5;
const GROUND_COVERS = new Set(['road', 'bed_soil', 'field_soil', 'field_dark', 'field_crop', 'forest', 'pave_light', 'pave_warm', 'pave_grey', 'pave_walk', 'gravel', 'track']);

/**
 * Three connected crowns in full and simplified forms, and a forked trunk; made once. `full` and `trunk` are the shapes
 * the near trees' crowns and all trunks are drawn with: they hold the corners of `rich` and `bark`, or on Low and
 * phones those of `simple` and `stick` (setTreeDetail).
 */
let treeShapes: {
  full: THREE.BufferGeometry[];
  rich: THREE.BufferGeometry[];
  simple: THREE.BufferGeometry[];
  trunk: THREE.BufferGeometry;
  bark: THREE.BufferGeometry;
  stick: THREE.BufferGeometry;
} | null = null;
let fullTrees = true;

/** Give a shape the corners (points, normals, colours, texture places and triangles) of another one. */
function shapeFrom(into: THREE.BufferGeometry, from: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const name of Object.keys(into.attributes)) if (!from.getAttribute(name)) into.deleteAttribute(name);
  for (const [name, attribute] of Object.entries(from.attributes)) into.setAttribute(name, attribute);
  into.setIndex(from.getIndex());
  from.boundingSphere ?? from.computeBoundingSphere();
  into.boundingSphere = from.boundingSphere;
  into.boundingBox = null;
  return into;
}

/**
 * The trees in full, or coarser on Low and on phones (Yoshi, 7 Nov 2026), where the triangles, not the pixels, set
 * the frame time: the near trees' crowns (round the house and the church) take the simple shape the far ones have
 * (180 triangles instead of 980), and the trunks lose their forks (20 instead of 60). The hedges' leafy lumps stay:
 * leaving out every other one saved 20k triangles and dotted the hedges' sides.
 */
/**
 * The trees left out round the house and the church (world/treeSpacing.ts), as "x,z": the cars' and bikes' trunk list
 * (main.ts) drops them, so nothing stops against a trunk that isn't there. `onTreesLeftOut` hears of new ones.
 */
export const treesLeftOut = new Set<string>();
export const onTreesLeftOut = new Set<() => void>();
export const treeKey = (x: number, z: number) => `${x},${z}`;

export function setTreeDetail(full: boolean): void {
  fullTrees = full;
  // The trees of leaf cards in full, today's smooth crowns on Low and phones (both are built; one of them is drawn).
  switchTrees(full);
  postCastMat.visible = full; // the near posts' shadow: not on Low and phones, whose map stays on the house
  const s = treeShapes;
  if (s) {
    s.full.forEach((g, k) => shapeFrom(g, full ? s.rich[k] : s.simple[k]));
    shapeFrom(s.trunk, full ? s.bark : s.stick);
  }
}

type Pole = NonNullable<Surroundings['poles']>[number];

/**
 * One tile of the surroundings, as pieces for the batches (world/tiles.ts): its blocks (walls,
 * ground covers, hedges, fences) merged per material, and its roofs, windows, posts, lamps,
 * panels and trees. `poles` is the whole list of poles (a tile's cables reach poles in the next
 * one); `detail` says where trees get their full crowns (round the house and the church). Each roof's slopes and
 * chimney top, as drawn, go to `roofs` (world/roofField.ts: a floor from above, solid down to its eaves); not the
 * bungalow's (its own blocks and inside) nor a landmark's (the church's roof walk is hand-made).
 */
export function buildTile(data: TileData, poles: Pole[], renderer: THREE.WebGLRenderer, ground: number, detail: (x: number, z: number) => boolean, roofs?: RoofField): Piece[] {
  // Geometry per material, merged at the end: blocks, roofs and gables together.
  const parts = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; tag: string; shadow: boolean; order?: number; small?: boolean }>();
  const put = (mat: THREE.Material, g: THREE.BufferGeometry, tag: string, shadow = true, order?: number, small?: boolean) => {
    const e = parts.get(mat);
    if (e) e.geos.push(g);
    else parts.set(mat, { geos: [g], tag, shadow, order, small });
  };
  const coloured = (m: THREE.Material) => (m as THREE.MeshStandardMaterial).vertexColors;
  // Each house its own shade of brick, render or not, roof covering and frames (world/facadeLook.ts), the same in every
  // tile it stands in: the houses are worked out once for the whole set (world/houseIndex.ts).
  const groundAt = (x: number, z: number) => ground + terrain.height(x, z);
  const index = houseIndex(data.whole ?? data, groundAt);
  const houses = index.houses;
  const walls = (m: string, key: number, g: THREE.BufferGeometry) => {
    const look = brickLook(m, key);
    return byteAttribute(paint(g, look.tint), 'facade', look.render);
  };
  // The whole set's roofs as drawn, found by place (a flat roof's edge keeps clear of a pitched roof's eaves beside it).
  let grid: RoofGrid | null = null;
  const roofGrid = () => (grid ??= new RoofGrid((data.whole ?? data).roofs.map((r) => index.drawn.get(r) ?? r)));
  // Gutters and downpipes, from the roofs and the flat roofs' lids.
  const gutterGeos: THREE.BufferGeometry[] = [];
  // The flat roofs' lids: gravel's texture, the covering's colour per vertex (taking the snow, as nb_roof's).
  const flatMat = material('flat', () => sunOnWalls(snowy(Object.assign(tintedMaterial('gravel', '#ffffff', renderer), { vertexColors: true }))));
  for (const p of data.prisms ?? []) {
    const { material: mat, tint, tag } = blockMaterial(p.m, renderer);
    // A house wall's base: a plinth following the ground, where the house has one (world/housePlan.ts, world/houseTrim.ts).
    const base = index.bases.get(p);
    const g = base ? bandedWalls(p, base, houses.keyOf(p), groundAt) : prismGeometry(p);
    fieldRows(g, p); // the fields' rows (world/fields.ts)
    if (isBrick(p.m)) {
      // Holes in its faces for the windows and doors that sit back in it (world/wallCut.ts).
      const faces = index.reveals.faces.get(p);
      const wall = base ? g : walls(p.m, houses.keyOf(p), g);
      put(wallMat(mat), faces ? cutWall(wall, faces) : wall, tag);
    } else if (p.m !== 'nb_roof' || p.lm) put(STANDING.has(p.m) ? sunOnWalls(mat) : mat, coloured(mat) ? paint(g, tint) : g, tag, true, GROUND_COVERS.has(p.m) ? COVER_ORDER : undefined);
    if (p.m === 'nb_roof' && !p.lm) {
      // A flat roof: its house, found from a point inside the lid (the middle of an L-shaped one is outside it) and the
      // walls under it.
      const at = pointInside(p.p[0]);
      const house = at && houses.wallAt(at[0], at[1], p.y0 - 0.3);
      const style = house && houseStyle(house.key, house.m, brickLook(house.m, house.key).render === 1);
      const own = style && !p.p[0].some(([x, z]) => inHomes(x, z)); // a private home's as on main
      // Its covering seen from above: gravel, bitumen with its grit or a grey membrane, by the house.
      put(flatMat, paint(g, new THREE.Color(own ? style.flat.finish : '#45403c')), tag);
      const sides = style ? flatEdgeSides(p, index.lids, houses) : [];
      const parapet = !!own && style.flat.parapet && isBrick(house!.m);
      // Its free edges finished on every house: a deep fascia board or a slim coping, by the house (world/houseTrim.ts).
      // A private home's keeps the thin trim it had on some (as on main).
      if (own && !parapet) {
        const colour = new THREE.Color(style.flatEdge === 'fascia' ? style.trim : style.coping);
        const free = clearOfRoofs(p, sides, roofGrid(), style.flatEdge === 'fascia' ? FASCIA_DEEP : COPING_DEEP);
        for (const e of flatEdge(p, colour, free, style.flatEdge)) put(trimMat, e, 'alu', false, undefined, true);
      } else if (style && !own && stable(house!.key, 73) < FLAT_STRIP_SHARE) {
        for (const e of flatStrip(p, new THREE.Color(style.trim), sides)) put(trimMat, e, 'alu', false, undefined, true);
      }
      if (own) {
        // A low brick parapet round its free sides on some, a dome rooflight on some (world/houseTrim.ts).
        const wall = house!;
        const { blocks, parts: bits } = flatRoofParts(p, wall.m, sides, parapet, style.flat.dome);
        const { material: brick, tag: brickTag } = blockMaterial(wall.m, renderer);
        for (const b of blocks) put(wallMat(brick), walls(wall.m, wall.key, prismGeometry(b)), brickTag);
        for (const b of bits) put(frameMat, b, 'alu', false, undefined, true);
      }
      const pipe = index.downpipes.get(p);
      if (pipe) gutterGeos.push(downpipe(pipe));
    }
  }

  // Roofs: the tiles in their colour per vertex, the gables in the brick of the walls below. A roof
  // over a room (the bungalow's) has a ceiling colour: then the outside (front faces) and the
  // underside (back faces) differ.
  const tiles = material('tiles', () => sunOnWalls(roofRelief(glazeable(Object.assign(tintedMaterial('roof_tiles', '#ffffff', renderer, THREE.DoubleSide), { vertexColors: true })))));
  // The house under a roof; each house's chimney on its largest roof that can carry one; the houses with a gable or hip
  // roof (leaf shutters go only on those): all for the whole set (world/houseIndex.ts).
  const { chimneys, pitched, keyOf } = index;
  // Solar panels the data has (the ring's, from the aerial photo): a roof with some gets no made-up ones.
  const surveyedSolar = (data.solar ?? []).map((s) => [s.q.reduce((t, q) => t + q[0], 0) / s.q.length, s.q.reduce((t, q) => t + q[2], 0) / s.q.length]);
  const madeSolar: SolarArray[] = [];
  for (const r0 of data.roofs) {
    const r = index.drawn.get(r0) ?? r0; // a single slope as it is drawn: halves joined, ramps turned, wedges closed (world/roofPlan.ts)
    const side = r.ceiling ? THREE.FrontSide : THREE.DoubleSide;
    const tint = r.tiles ?? '#4a3f3a';
    const key = keyOf(r);
    const style = houseStyle(key, r.wall ?? '', !!r.wall && isBrick(r.wall) && brickLook(r.wall, key).render === 1);
    // Verge boards and ridge tiles in the house's trim; not on a roof over a room (the bungalow's) or a landmark's. An
    // edge where walls (any of the blocks stacked there) stand above our eaves less 1.5 m (a terraced row, the other
    // half of a house) keeps none.
    const edges: RoofEdges | undefined = r.ceiling || r.lm ? undefined : {
      trim: new THREE.Color(style.trim),
      free: (x, z) => !houses.wallsAt(x, z).some((w) => w.p.y1 > r.y - 1.5),
      // Boxed eaves (fascia and soffit), not on a custom roof (its own wells and walls under it) nor at a private home.
      eaves: r.panels?.length || r.p.some(([x, z]) => inHomes(x, z)) ? null : index.openingTop,
    };
    const g = roof(r, edges);
    const solid = roofs && !r.ceiling && !r.lm && !r.p.some(([x, z]) => inHomes(x, z)); // a private home's as on main
    if (solid) roofs.add(g.roof.attributes.position.array, r.y, g.roof.index?.array);
    if (g.gutters) gutterGeos.push(g.gutters);
    // A roof with a ceiling under it keeps its own colour, a clay red toned as the others (world/roofTone.ts), keyed by
    // that colour so roofs of one colour still share one material.
    const clay = () => `#${toneClayRoof(new THREE.Color(tint), parseInt(tint.slice(1, 7), 16) / 0xffffff || 0).getHexString()}`;
    if (r.ceiling) put(material(`tiles|${clay()}|${side}`, () => tintedMaterial('roof_tiles', clay(), renderer, side)), g.roof, 'nb_roof');
    else {
      const look = roofLook(tint, key);
      // The tiles' kind for their relief near the eye (world/roofRelief.ts): by the covering's look and the house.
      const kind = roofTile(key, look.gloss, look.color.r > look.color.b * 1.6);
      put(tiles, byteAttribute(byteAttribute(paint(g.roof, look.color), 'gloss', look.gloss), 'tile', TILE_BYTE[kind]), 'nb_roof');
      if (g.ridge) put(tiles, byteAttribute(byteAttribute(paint(g.ridge, look.color.clone().multiplyScalar(0.85)), 'gloss', look.gloss), 'tile', TILE_BYTE.plain), 'nb_roof');
    }
    if (g.trim) put(frameMat, g.trim, 'alu', false, undefined, true);
    // Solar panels on the slope facing south and roof windows, by the house's style (world/houseTrim.ts).
    const frame = roofFrame(r);
    const taken = surveyedSolar.some(([x, z]) => {
      const a = (x - frame.c[0].x) * frame.along.x + (z - frame.c[0].y) * frame.along.y;
      const b = (x - frame.c[0].x) * frame.across.x + (z - frame.c[0].y) * frame.across.y;
      return a >= -0.5 && a <= frame.L + 0.5 && b >= -0.5 && b <= frame.W + 0.5;
    });
    const extras = roofExtras(r, frame, style, taken);
    madeSolar.push(...extras.solar);
    for (const w of extras.frames) put(trimMat, w, 'alu', false, undefined, true);
    for (const w of extras.glass) put(paneMat, w, 'black_glass', false, undefined, true); // with the windows' panes
    const ch = chimneys.has(r) ? style.chimney : null;
    if (ch) {
      // The stack in the walls' brick and shade, as a wall; its cap and pots with the frames.
      const { stack, parts: cap } = chimney(r, roofFrame(r), ch, { aerial: style.aerial, dish: style.dish });
      if (solid) {
        // Its top: solid down to the eaves, a small column on the ridge.
        const [a, b, c, d] = stack.p[0];
        roofs.add([a[0], stack.y1, a[1], b[0], stack.y1, b[1], c[0], stack.y1, c[1], a[0], stack.y1, a[1], c[0], stack.y1, c[1], d[0], stack.y1, d[1]], r.y, null, true);
      }
      const { material: mat, tag } = blockMaterial(r.wall!, renderer);
      put(wallMat(mat), walls(r.wall!, key, prismGeometry(stack)), tag);
      for (const part of cap) put(frameMat, part, 'alu', false, undefined, true);
    }
    if (r.wall) {
      const { material: mat, tint: brick, tag } = blockMaterial(r.wall, renderer);
      if (isBrick(r.wall)) put(wallMat(mat), walls(r.wall, key, g.gables), tag);
      else put(STANDING.has(r.wall) ? sunOnWalls(mat) : mat, coloured(mat) ? paint(g.gables, brick) : g.gables, tag);
    } else {
      put(r.gable || r.ceiling ? material(`gable|${r.gable}|${side}`, () => sunOnWalls(new THREE.MeshStandardMaterial({ color: r.gable ?? '#b98068', roughness: 0.9, side }))) : gableMat, g.gables, 'nb_roof');
    }
    if (r.ceiling) {
      const under = material(`under|${r.ceiling}`, () => new THREE.MeshStandardMaterial({ color: r.ceiling, roughness: 0.95, side: THREE.BackSide }));
      put(under, g.roof.clone(), 'nb_roof', false);
      put(under, g.gables.clone(), 'nb_roof', false);
    }
    const inside = r.ceiling ? material(`inside|${r.ceiling}`, () => new THREE.MeshStandardMaterial({ color: r.ceiling, roughness: 0.9, side: THREE.DoubleSide })) : gableMat;
    if (g.glass) put(windowGlass, g.glass, 'glass', false, 1);
    if (g.frames) put(skylightFrame, g.frames, 'nb_roof');
    if (g.gableFrames) put(gableFrame, g.gableFrames, 'nb_roof');
    if (g.panels) put(inside, g.panels, 'nb_roof');
  }
  if (gutterGeos.length) put(gutterMat, mergeGeometries(gutterGeos), 'steel', true, undefined, true);
  gutterGeos.forEach((g) => g.dispose());
  const out: Piece[] = [];
  for (const [mat, { geos, tag, shadow, order, small }] of parts) {
    out.push({ material: mat, geometry: geos.length > 1 ? mergeGeometries(geos) : geos[0], tag, shadow, order, small });
    if (geos.length > 1) geos.forEach((g) => g.dispose());
  }
  // Not those that would stand out of their house, over its walls and roof (world/housePlan.ts `planFloating`).
  const openings = (data.openings ?? []).filter((o) => !index.floating.has(o));
  if (index.made) for (const p of data.prisms ?? []) openings.push(...(index.made.get(p) ?? [])); // with their wall's block, whose hole they fill
  if (openings.length) out.push(...buildOpenings(openings, ground, houses, pitched, index.reveals.holes));
  if (data.poleIds.length || data.wires?.length) out.push(...buildLamps(poles, data.poleIds, data.wires ?? [], ground));
  if (data.solar?.length || madeSolar.length) out.push(...buildSolar([...(data.solar ?? []), ...madeSolar]));
  // With the houses our models stand for (`unfiltered`): a post by one is a garden's too.
  if (data.posts?.length) {
    const whole = data.whole ?? data;
    out.push(...buildPosts(data.posts, ground, gardenTest((whole as Surroundings & { unfiltered?: Surroundings }).unfiltered?.prisms ?? whole.prisms ?? [])));
  }
  if (data.trees.length) out.push(...buildTrees(data.trees, detail, data.prisms ?? []));
  // Medium and up: sprigs of leaves out of the hedges' sides and tops, in the tiles round the eye (world/hedgeCards.ts).
  if (cardsBuilt()) for (const h of hedgeCardPieces(data.prisms ?? [])) out.push({ ...h, tag: 'hedge', shadow: false, order: TREE_ORDER, lod: 'near' });
  return out;
}

/**
 * Trees: three crown shapes and a trunk, each tree a copy of one. Round the house and the church
 * full crowns that cast shadows; elsewhere (the woods and tree rows further out) simpler crowns
 * (180 triangles instead of 980) that cast none. Lower branches belong to the same crown,
 * so they keep its colour and never look like separate floating balls.
 */
function buildTrees(allTrees: Surroundings['trees'], detail: (x: number, z: number) => boolean, prisms: NonNullable<Surroundings['prisms']>): Piece[] {
  if (!treeShapes) {
    const rich = [0, 1, 2].map((k) => treeCrown(1234 + k * 999));
    const simple = [0, 1, 2].map((k) => treeCrown(1234 + k * 999, true));
    const bark = treeTrunk();
    const stick = treeTrunk(true);
    const full = rich.map((g, k) => shapeFrom(new THREE.BufferGeometry(), fullTrees ? g : simple[k]));
    treeShapes = { full, rich, simple, trunk: shapeFrom(new THREE.BufferGeometry(), fullTrees ? bark : stick), bark, stick };
  }
  const shapes = treeShapes;
  // Round the house and the church no crown grows into another crown, a hedge or a wall: it shrinks
  // to fit, or the tree is left out (world/treeSpacing.ts). The woods further out stay as they are.
  const wholeR = (t: { r: number; h: number }) => Math.min(7, Math.max(t.r, t.h * 0.26));
  const near = allTrees.filter((t) => detail(t.x, t.z));
  const share = new Map<Surroundings['trees'][number], number>();
  if (near.length) {
    const solid = prisms.filter((p) => p.m === 'hedge' || (!GROUND_COVERS.has(p.m) && p.y1 - p.y0 >= 1.5));
    const kept = spaceTrees(
      near,
      solid.map((p) => ({ ring: p.p[0] as [number, number][], height: p.y1 - p.y0 })),
      wholeR,
      (t) => t.h - Math.min(t.h * 0.75, Math.max(wholeR(t) * 2.2, t.h * 0.6)) * 1.18,
    );
    near.forEach((t, i) => share.set(t, kept[i]));
    const before = treesLeftOut.size;
    near.forEach((t, i) => kept[i] === 0 && treesLeftOut.add(treeKey(t.x, t.z)));
    if (treesLeftOut.size > before) for (const f of onTreesLeftOut) f();
  }
  const trees = allTrees.filter((t) => share.get(t) !== 0);
  const crowns: THREE.Matrix4[][] = [[], [], [], [], [], []];
  const trunks: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  for (const t of trees) {
    // The shape by position, so a tree looks the same whichever tile or file it comes in.
    const k = (Math.abs(Math.round(t.x * 7 + t.z * 13)) % 3) + (detail(t.x, t.z) ? 0 : 3);
    // A tall tree's crown is most of its height and wide (the woods' oaks, beeches and poplars of
    // 20 to 25 m start branching at a third of it); the laser scan's crown radius stops at 4.5 m, so a
    // tall tree was a small ball on a long bare pole. Trees up to about 15 m hardly change.
    const crownR = wholeR(t) * (share.get(t) ?? 1);
    const crownH = Math.min(t.h * 0.75, Math.max(crownR * 2.2, t.h * 0.6));
    const trunkH = t.h - crownH * 0.6;
    const turn = (t.x * 7.3 + t.z * 3.1) % (Math.PI * 2);
    q.setFromAxisAngle(up, turn);
    // Each crown its own: a little wider one way than the other, taller or flatter, leaning a few
    // degrees, all from its place (three shapes turned and stretched read as many).
    const h = (n: number) => {
      const v = Math.sin(t.x * (12.9898 + n) + t.z * (78.233 - n)) * 43758.5453;
      return v - Math.floor(v);
    };
    const tilt = (h(3) - 0.5) * 0.14;
    lean.setFromAxisAngle(axis.set(Math.cos(h(4) * 6.283), 0, Math.sin(h(4) * 6.283)), tilt).multiply(q);
    const size = new THREE.Vector3(crownR * (0.88 + 0.24 * h(1)), crownH * 0.6 * (0.9 + 0.2 * h(5)), crownR * (0.88 + 0.24 * h(2)));
    crowns[k].push(new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y + t.h - crownH * 0.55, t.z), lean, size));
    const girth = Math.max(1, t.h / 6.5); // a 25 m trunk about 75 cm across at the foot
    trunks.push(new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(girth, trunkH, girth)));
  }
  const out: Piece[] = crowns.flatMap((at, k) =>
    at.length ? [{ material: leafMat, geometry: k < 3 ? shapes.full[k] : shapes.simple[k - 3], tag: 'hedge', shadow: k < 3, at, order: TREE_ORDER }] : [],
  );
  out.push({ material: barkMat, geometry: shapes.trunk, tag: 'hedge', shadow: false, at: trunks, order: TREE_ORDER });
  if (cardsBuilt()) out.push(...buildCardTrees(trees, share, prisms)); // never on a phone
  return out;
}

/** The leaf-card trees' shapes (world/cardTrees.ts), made once: per kind and shape, near and far, and the trunks. */
/** Each crown's wood in its two parts, made once. */
const woodParts = new Map<THREE.BufferGeometry, ReturnType<typeof splitWood>>();
let cardShapes: { near: ReturnType<typeof cardCrown>[][]; far: ReturnType<typeof cardCrown>[][]; trunks: THREE.BufferGeometry[]; nearTrunks: THREE.BufferGeometry[] } | null = null;

/**
 * The same trees as leaf-card trees, for Medium and up (setTreeDetail shows these or the smooth ones): each its kind
 * (world/cardTrees.ts treeKind: in a wood of the open data or not, its height, its place), its crown fitted to the
 * tree and turned about the top of its trunk, so crown and trunk meet whichever way it leans. Each tree twice: in
 * the tiles round the eye the full crown, with its branches, throwing the lighter crown's cut-out shadow (world/tiles.ts
 * Piece `shadowOnly`) and the trunk's; in the other tiles shown the lighter one, without a shadow
 * (world/tiles.ts Piece `lod`): there the ground's bake has the smooth crowns' shadows.
 */
function buildCardTrees(trees: Surroundings['trees'], share: Map<Surroundings['trees'][number], number>, prisms: NonNullable<Surroundings['prisms']>): Piece[] {
  cardShapes ??= {
    near: Array.from({ length: KINDS }, (_, k) => Array.from({ length: VARIANTS[k] }, (_, v) => cardCrown(k as Kind, v, false))),
    far: Array.from({ length: KINDS }, (_, k) => Array.from({ length: VARIANTS[k] }, (_, v) => cardCrown(k as Kind, v, true))),
    trunks: Array.from({ length: TRUNKS }, (_, k) => cardTrunk(k)),
    nearTrunks: Array.from({ length: TRUNKS }, (_, k) => cardTrunk(k, true)),
  };
  const shapes = cardShapes;
  // The woods of the open data in this tile, with their boxes for a quick first test.
  const woods = prisms.filter((p) => p.m === 'forest').map((p) => {
    const ring = p.p[0] as [number, number][];
    const xs = ring.map((q) => q[0]);
    const zs = ring.map((q) => q[1]);
    return { ring, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
  });
  const inWood = (x: number, z: number) => woods.some(({ ring, box }) => {
    if (x < box[0] || z < box[1] || x > box[2] || z > box[3]) return false;
    let odd = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
    }
    return odd;
  });
  const crownsAt = (list: Map<string, THREE.Matrix4[]>, key: string, m: THREE.Matrix4) => {
    const at = list.get(key);
    if (at) at.push(m);
    else list.set(key, [m]);
  };
  const crowns = new Map<string, THREE.Matrix4[]>();
  const trunkAt: THREE.Matrix4[][] = Array.from({ length: TRUNKS }, () => []);
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const middle = new THREE.Vector3();
  for (const t of trees) {
    const wood = inWood(t.x, t.z);
    const kind = treeKind(t, wood);
    const variant = Math.floor(spotHash(t.x, t.z, 5) * VARIANTS[kind]) % VARIANTS[kind];
    const crownR = Math.min(7, Math.max(t.r, t.h * 0.26)) * (share.get(t) ?? 1);
    const fit = crownFit(kind, t, crownR, wood);
    const stretch = fit.half / HEIGHT[kind];
    turn.setFromAxisAngle(up, (t.x * 7.3 + t.z * 3.1) % (Math.PI * 2));
    // Upright kinds (spruce, poplar) lean less than the spreading ones.
    const tilt = (spotHash(t.x, t.z, 3) - 0.5) * (kind === Kind.Spruce || kind === Kind.Poplar ? 0.05 : 0.14);
    lean.setFromAxisAngle(axis.set(Math.cos(spotHash(t.x, t.z, 4) * 6.283), 0, Math.sin(spotHash(t.x, t.z, 4) * 6.283)), tilt).multiply(turn);
    const fork = fit.middle + FORK[kind] * stretch;
    // The crown turns about the top of the trunk.
    middle.set(0, -FORK[kind] * stretch, 0).applyQuaternion(lean).add(new THREE.Vector3(t.x, t.y + fork, t.z));
    const size = new THREE.Vector3(fit.radius * (0.9 + 0.2 * spotHash(t.x, t.z, 1)), stretch * (0.94 + 0.12 * spotHash(t.x, t.z, 6)), fit.radius * (0.9 + 0.2 * spotHash(t.x, t.z, 2)));
    crownsAt(crowns, `${kind}|${variant}`, new THREE.Matrix4().compose(middle.clone(), lean.clone(), size));
    // The trunk as thick at its top as the stem that carries on in the crown (world/cardTrees.ts TOP; a trunk is 0.065
    // there), so the two meet without a step; a spruce's as it was, which the tree huts are built round (tools/tree_huts.py).
    const usual = Math.max(1, t.h / 6.5) * (kind === Kind.Birch ? 0.7 : kind === Kind.Broad || kind === Kind.Fruit ? 1 : 0.85);
    const girth = kind === Kind.Spruce ? usual : (fit.radius * TOP[kind]) / 0.065;
    trunkAt[TRUNK_OF[kind]].push(new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), turn.clone(), new THREE.Vector3(girth, Math.max(0.5, fork + 0.05), girth)));
  }
  const out: Piece[] = [];
  /** A crown's wood, the thick and the thin each as it is drawn (world/cardTrees.ts splitWood). */
  const woodPieces = (whole: THREE.BufferGeometry | null, lod: 'near' | 'far', at: THREE.Matrix4[]) => {
    if (!whole) return;
    let parts = woodParts.get(whole);
    if (!parts) woodParts.set(whole, (parts = splitWood(whole, lod === 'far')));
    if (parts.solid) out.push({ material: branchMat, geometry: parts.solid, tag: 'hedge', shadow: false, at, order: WOOD_ORDER, lod });
    if (parts.fine) out.push({ material: fineWoodMat, geometry: parts.fine, tag: 'hedge', shadow: false, at, order: WOOD_ORDER, lod });
  };
  for (const [key, at] of crowns) {
    const [kind, variant] = key.split('|').map(Number);
    const near = shapes.near[kind][variant];
    const leaves = kind === Kind.Spruce ? cardNeedleMat : cardLeafMat;
    out.push({ material: kind === Kind.Spruce ? nearNeedleMat : nearLeafMat, geometry: near.cards, tag: 'hedge', shadow: false, at, order: TREE_ORDER, lod: 'near' });
    // Their shadow from the lighter crown: a quarter of the cards to cut out in the shadow pass, the same shape.
    out.push({ material: leaves, geometry: shapes.far[kind][variant].cards, tag: 'hedge', shadow: true, at, order: TREE_ORDER, lod: 'near', shadowOnly: true });
    woodPieces(near.branches, 'near', at);
    if (near.twigs) out.push({ material: nearTwigMat, geometry: near.twigs, tag: 'hedge', shadow: false, at, order: TREE_ORDER, lod: 'near' });
    const { cards: farCards, twigs: farTwigs, branches: farWood } = shapes.far[kind][variant];
    out.push({ material: leaves, geometry: farCards, tag: 'hedge', shadow: false, at, order: TREE_ORDER, lod: 'far' });
    // The far crown's limbs, of the same skeleton as the near one's: the tree keeps its shape where one takes over from
    // the other. And the near ones' limbs into the sun's shadow.
    if (farWood) {
      woodPieces(farWood, 'far', at);
      out.push({ material: branchMat, geometry: farWood, tag: 'hedge', shadow: true, at, lod: 'near', castOnly: true });
    }
    if (farTwigs) out.push({ material: cardTwigMat, geometry: farTwigs, tag: 'hedge', shadow: false, at, order: TREE_ORDER, lod: 'far' });
    // And the lighter crown's bare twigs into the shadow, cut as the leaves fall (folded away in full leaf): a bare
    // crown throws a lacy shadow of twigs instead of none, a crown in leaf its leaves' (world/leafCards.ts cardDepth).
    if (farTwigs) out.push({ material: cardTwigMat, geometry: farTwigs, tag: 'hedge', shadow: true, at, order: TREE_ORDER, lod: 'near', shadowOnly: true });
  }
  // The trunks near the eye round and with their roots, throwing their shadow; further off a plain one without.
  trunkAt.forEach((at, k) => {
    if (!at.length) return;
    out.push({ material: cardBarkMat, geometry: shapes.nearTrunks[k], tag: 'hedge', shadow: true, at, order: TREE_ORDER, lod: 'near' });
    out.push({ material: cardBarkMat, geometry: shapes.trunks[k], tag: 'hedge', shadow: false, at, order: TREE_ORDER, lod: 'far' });
  });
  return out;
}

/**
 * What hangs on the concrete poles along the road (the poles are prisms, 9.2 m tall): a street
 * lamp on a short arm towards the road (arm and head each in its colour per vertex), and the
 * low-voltage cables from pole to pole, two of them, sagging about 1 % of the span. `ids`: the
 * poles in this tile; `wires`: its cables.
 */
let lampGeo: THREE.BufferGeometry | null = null;
const centreLamps: Partial<Record<'post' | 'striped' | 'lantern', THREE.BufferGeometry>> = {};

/**
 * The street lamps round Smetlede's church square (Street View), from the foot of the post, the arm along
 * +x: a grey steel post with a flat LED head on a short arm (the prism is the post), the same on a post
 * striped yellow and black (the one at the school's gate), or a dark green lantern post. Each round tube
 * stands round the prism that is the post for walking and driving into.
 */
function centreLamp(kind: 'post' | 'striped' | 'lantern'): THREE.BufferGeometry {
  const c = (hex: string) => new THREE.Color(hex);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string) =>
    paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(), c(hex));
  const tube = (r0: number, r1: number, y0: number, y1: number, hex: string, sides = 8) =>
    paint(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides, 1, false).translate(0, (y0 + y1) / 2, 0).toNonIndexed(), c(hex));
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'lantern') {
    const green = '#1f3529';
    parts.push(tube(0.16, 0.12, 0, 0.55, green), tube(0.075, 0.065, 0.55, 3.3, green), tube(0.1, 0.1, 3.3, 3.38, green));
    parts.push(tube(0.17, 0.24, 3.38, 3.95, '#efe9d2', 4), tube(0.27, 0.02, 3.95, 4.25, green, 4), tube(0.03, 0.01, 4.25, 4.4, green));
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      parts.push(box(0.025, 0.6, 0.025, Math.cos(a + Math.PI / 4) * 0.2, 3.66, Math.sin(a + Math.PI / 4) * 0.2, green)); // the corner bars
    }
  } else {
    const top = kind === 'striped' ? 6.5 : 6.0;
    if (kind === 'striped') {
      for (let k = 0, y = 0; y < top; k++, y += 0.5) parts.push(tube(0.085, 0.085, y, Math.min(top, y + 0.5), k % 2 ? '#1c1c1c' : '#e2b320'));
      // The crossing arm reaches out over the road from the school gate.
      parts.push(box(4.3, 0.13, 0.12, 2.1, top, 0, '#e2b320'), box(0.66, 0.08, 0.19, 3.88, top - 0.1, 0, '#414348'));
    } else {
      parts.push(tube(0.1, 0.1, 0, 0.6, '#9a9c9c'), tube(0.08, 0.07, 0.6, top, '#a3a5a5'));
      parts.push(box(0.62, 0.05, 0.05, 0.31, top, 0, '#8d9196'), box(0.56, 0.08, 0.24, 0.62 + 0.24, top - 0.02, 0, '#3b3e42'));
    }
  }
  return mergeGeometries(parts);
}
function buildLamps(poles: Pole[], ids: number[], wires: [number, number][], ground: number): Piece[] {
  const out: Piece[] = [];
  const ARM_Y = 7.4;
  lampGeo ??= mergeGeometries([
    paint(new THREE.BoxGeometry(1.5, 0.07, 0.07).translate(0.75, 0, 0).toNonIndexed(), new THREE.Color('#8d9196')),
    paint(new THREE.BoxGeometry(0.62, 0.11, 0.26).translate(0.31 + 1.45, -0.04, 0).toNonIndexed(), new THREE.Color('#3b3e42')),
  ]);
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.12); // the arm rises a little
  const concrete = ids.filter((id) => !poles[id].k);
  if (concrete.length) {
    const at = concrete.map((id) => {
      const p = poles[id];
      const q = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-p.arm[1], p.arm[0])).multiply(tilt);
      const foot = p.y ?? ground; // the ground at the pole (on the relief)
      return new THREE.Matrix4().compose(new THREE.Vector3(p.x + p.arm[0] * 0.1, foot + ARM_Y, p.z + p.arm[1] * 0.1), q, one);
    });
    out.push({ material: lampMat, geometry: lampGeo, tag: 'steel', shadow: true, at, small: true });
  }
  // Smetlede's centre: street lamps on steel posts, turned towards the road.
  for (const kind of ['post', 'striped', 'lantern'] as const) {
    const own = ids.filter((id) => poles[id].k === kind);
    if (!own.length) continue;
    const at = own.map((id) => {
      const p = poles[id];
      const q = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-p.arm[1], p.arm[0]));
      return new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y ?? ground, p.z), q, one);
    });
    out.push({ material: lampMat, geometry: (centreLamps[kind] ??= centreLamp(kind)), tag: 'steel', shadow: true, at, small: true });
  }
  // Cables: thin boxes along a sagging curve, ten pieces a span, merged.
  const cables: THREE.BufferGeometry[] = [];
  for (const [i, j] of wires) {
    const a = poles[i];
    const b = poles[j];
    if (!a || !b) continue;
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    for (const [h, side] of [[8.85, 0.13], [8.35, -0.13]] as const) {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        // Hooked on the road side of each pole, the second cable a little lower on the other side.
        const off = (p: typeof a) => [p.arm[0] * side, p.arm[1] * side];
        const [ax, az] = off(a);
        const [bx, bz] = off(b);
        const ya = (a.y ?? ground) + h;
        const yb = (b.y ?? ground) + h;
        pts.push(new THREE.Vector3(a.x + ax + (b.x + bx - a.x - ax) * t, ya + (yb - ya) * t - span * 0.012 * 4 * t * (1 - t), a.z + az + (b.z + bz - a.z - az) * t));
      }
      cables.push(wireGeometry(pts, CABLE));
    }
  }
  if (cables.length) {
    out.push({ material: cableMat, geometry: mergeGeometries(cables), tag: 'steel', shadow: false, small: true });
    cables.forEach((g) => g.dispose());
  }
  return out;
}

/** One solar panel, drawn once: dark blue cells in a 6 x 10 grid with thin light lines, an aluminium frame. */
function panelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b8bcc0';
  g.fillRect(0, 0, 96, 160);
  g.fillStyle = '#5d6672';
  g.fillRect(3, 3, 90, 154);
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 10; j++) {
      g.fillStyle = (i * 7 + j * 3) % 5 ? '#18202d' : '#1b2433';
      g.fillRect(4 + i * 15, 4 + j * 15.2, 14, 14.2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/**
 * Solar panel arrays on the roofs: each a quad `n` panels across and up (texture repeated per
 * panel), 12 cm above the tiles, with an aluminium edge down to the roof.
 */
function buildSolar(list: NonNullable<Surroundings['solar']>): Piece[] {
  const top: number[] = [];
  const uv: number[] = [];
  const edge: number[] = [];
  for (const s of list) {
    const [a, b, c, d] = s.q.map((p) => new THREE.Vector3(...p));
    const [cols, rows] = s.n;
    // Two triangles, facing up.
    const n = b.clone().sub(a).cross(d.clone().sub(a));
    const quad = n.y >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    const uvOf = (p: THREE.Vector3) => (p === a ? [0, 0] : p === b ? [cols, 0] : p === c ? [cols, rows] : [0, rows]);
    for (const p of quad) {
      top.push(p.x, p.y, p.z);
      uv.push(...uvOf(p));
    }
    // The edge: down to the roof (12 cm), or for a tilted row on a flat roof, down to the roof under it.
    const floor = Math.min(a.y, b.y, c.y, d.y) - (s.flat ? 0.05 : 0.12);
    const corners = [a, b, c, d];
    for (let k = 0; k < 4; k++) {
      const p = corners[k];
      const q = corners[(k + 1) % 4];
      const drop = (v: THREE.Vector3) => new THREE.Vector3(v.x, s.flat ? floor : v.y - 0.12, v.z);
      const pd = drop(p);
      const qd = drop(q);
      edge.push(...p.toArray(), ...q.toArray(), ...qd.toArray(), ...p.toArray(), ...qd.toArray(), ...pd.toArray());
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(top, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  panelMat ??= sunOnWalls(new THREE.MeshStandardMaterial({ map: panelTexture(), roughness: 0.22, metalness: 0.35 }));
  const e = new THREE.BufferGeometry();
  e.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3));
  e.computeVertexNormals();
  return [
    { material: panelMat, geometry: g, tag: 'glass', shadow: true, small: true },
    { material: panelEdgeMat, geometry: e, tag: 'steel', shadow: false, small: true },
  ];
}

/** The water in a pond or ditch: a flat surface where the banks reach its level. */
export function waterMesh(d: DipSpec, ground: number): THREE.Mesh | null {
  const banked = bankWater(d, ground); // on its banks, its level following the land (world/banks.ts)
  if (banked) return banked;
  const line = waterLine(d, ground);
  if (!line) return null;
  addWater(d, line.ring, line.level); // to wade and swim in (world/water.ts)
  const ring = line.ring.map(([x, z]) => new THREE.Vector2(x, -z));
  const g = new THREE.ShapeGeometry(new THREE.Shape(ring)).rotateX(-Math.PI / 2).translate(0, line.level, 0);
  const mesh = new THREE.Mesh(g, waterMaterial()); // rippling in the wind (world/water.ts)
  mesh.onBeforeRender = waterClock;
  mesh.receiveShadow = true;
  mesh.userData.material = 'water'; // a shot splashes (world/effects.ts)
  mesh.name = `${d.name} water`;
  return mesh;
}

/**
 * A dip in the lawn (the garden's wadi): its flat bottom and the sloping sides up to the rim,
 * in the lawn's own material with UVs in metres like the grass round it (which has the rim cut out).
 */
export function dipMesh(d: DipSpec, ground: number, material: THREE.Material): THREE.Mesh {
  const banked = bankMesh(d, ground, material); // a pond's or ditch's banks (world/banks.ts)
  if (banked) return banked;
  const low = ground + (d.low ?? 0) - d.depth; // on the relief: below the lowest ground round its rim
  const pos: number[] = [];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    // Face up: swap two corners if the triangle came out the wrong way round.
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    pos.push(...a, ...(up >= 0 ? [...b, ...c] : [...c, ...b]));
  };
  const n = d.rim.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const r0: [number, number, number] = [d.rim[i][0], ground + terrain.height(d.rim[i][0], d.rim[i][1]), d.rim[i][1]];
    const r1: [number, number, number] = [d.rim[j][0], ground + terrain.height(d.rim[j][0], d.rim[j][1]), d.rim[j][1]];
    const b0: [number, number, number] = [d.bottom[i][0], low, d.bottom[i][1]];
    const b1: [number, number, number] = [d.bottom[j][0], low, d.bottom[j][1]];
    tri(r0, b0, r1);
    tri(r1, b0, b1);
  }
  const sides = new THREE.BufferGeometry();
  sides.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let k = 0; k < pos.length / 3; k++) uv.set([pos[k * 3], -pos[k * 3 + 2]], k * 2);
  sides.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  sides.computeVertexNormals();
  const floor = new THREE.ShapeGeometry(new THREE.Shape(d.bottom.map(([x, z]) => new THREE.Vector2(x, -z))))
    .rotateX(-Math.PI / 2)
    .translate(0, low, 0)
    .toNonIndexed();
  const mesh = new THREE.Mesh(mergeGeometries([floor, sides]), material);
  floor.dispose();
  sides.dispose();
  mesh.receiveShadow = true;
  mesh.userData.material = 'grass';
  mesh.name = d.name;
  return mesh;
}

/**
 * Hedges: the textured blocks get leafy lumps along the top and both sides,
 * so they read as clipped beech or privet instead of a box. One instanced
 * mesh for all lumps: balls of 20 triangles, smooth, with leaves (world/leaves.ts) that
 * give them a ragged outline.
 */
export function buildHedges(prisms: Prism[]): THREE.Object3D {
  const LUMP = new THREE.Color('#7fa06a').multiply(new THREE.Color().setRGB(...hedgeMean()));
  let shape = 11;
  const lump = leafBall(1, 0, () => ((shape = (shape * 16807) % 2147483647) / 2147483647), 0.6);
  const spots: THREE.Matrix4[] = [];
  const colors: THREE.Color[] = [];
  const kinds: number[] = []; // each lump its block's kind (world/wind.ts hedgeKind)
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const q = new THREE.Quaternion();
  for (const p of prisms) {
    if (p.m !== 'hedge') continue;
    const ring = p.p[0].map(([x, z]) => new THREE.Vector2(x, z));
    // The long side of the (rectangular) hedge block and its width.
    let best = 0;
    for (let i = 0; i < ring.length; i++) if (ring[i].distanceTo(ring[(i + 1) % ring.length]) > ring[best].distanceTo(ring[(best + 1) % ring.length])) best = i;
    const a = ring[best];
    const b = ring[(best + 1) % ring.length];
    const c = ring[(best + 2) % ring.length];
    const dir = b.clone().sub(a);
    const length = dir.length();
    dir.normalize();
    const across = c.clone().sub(b);
    const width = across.length();
    across.normalize();
    const mid = (t: number, side: number) => a.clone().addScaledVector(dir, t).addScaledVector(across, width / 2 + side * (width / 2 - 0.02));
    for (let t = 0.1; t < length - 0.05; t += 0.3) {
      // Half sunk into the block: the texture still shows between them.
      const places: [THREE.Vector2, number][] = [];
      for (const off of [-0.5, 0.5]) places.push([mid(t + (rand() - 0.5) * 0.1, off), p.y1 - 0.05 + (rand() - 0.5) * 0.04]);
      // Three on each side, anywhere up it (one in each third, so none bare), and anywhere along this step: at three
      // fixed heights they stood in three neat rows the whole length of a hedge.
      for (const side of [-1, 1]) for (const third of [0, 1, 2]) places.push([mid(t + (rand() - 0.5) * 0.3, side), p.y0 + (p.y1 - p.y0) * (0.14 + (third + rand()) * 0.28)]);
      for (const [pt, y] of places) {
        const r = 0.075 + rand() * rand() * 0.15; // many small, a few big
        q.setFromEuler(new THREE.Euler(rand() * 3, rand() * 3, rand() * 3));
        spots.push(new THREE.Matrix4().compose(new THREE.Vector3(pt.x, y, pt.y), q, new THREE.Vector3(r, r * 0.85, r)));
        // The green of the hedge's face behind it (world/hedgeLeaves.ts), a little lighter (it stands out into the light).
        const patch = 0.5 + 0.5 * Math.sin(pt.x * 0.23 + pt.y * 0.19);
        colors.push(LUMP.clone().multiplyScalar(1.05 + patch * 0.3 + rand() * 0.2));
        kinds.push(hedgeKind(p));
      }
    }
  }
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  sway(mat, 0.06, 0.05);
  leafy(mat, 1, 0.6); // a tile of leaves 1 m across: clumps of about 14 cm, a clipped hedge's small leaves
  hedgeYear(mat); // through the year as the hedge's face (world/wind.ts), by its block's kind
  lump.setAttribute('hedgeKind', new THREE.InstancedBufferAttribute(new Float32Array(kinds.length ? kinds : [0]), 1));
  const mesh = new THREE.InstancedMesh(lump, mat, Math.max(1, spots.length));
  spots.forEach((m, i) => {
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, colors[i]);
  });
  mesh.count = spots.length;
  mesh.receiveShadow = true; // the hedge block itself casts the shadow
  mesh.userData.material = 'hedge';
  mesh.userData.ignoreRay = false;
  mesh.computeBoundingSphere();
  // Medium and up, sprigs of leaves out of their sides and tops too (world/hedgeCards.ts).
  const group = new THREE.Group();
  group.add(mesh, hedgeCardMesh(prisms.filter((p) => p.m === 'hedge')));
  return group;
}
