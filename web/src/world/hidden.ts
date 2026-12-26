import * as THREE from 'three';
import type { Prism } from './houseData';
import type { RoofField } from './roofField';
import { behind, Horizon, type Outlook } from './behindWalls';
import { solidBlock } from '../../shared/solidBlocks.mjs';

/**
 * What the houses hide isn't drawn (world/behindWalls.ts has the sum).
 *
 * The houses' blocks are the walls: closed from the ground up to their eaves. Over them, under the drawn roof
 * (world/roofField.ts), a house gets two more: one along its ridge and one across it, in short pieces, each as high as
 * the roof over it. They are made the first time a house is near, two a frame, so the start doesn't wait for them; a
 * house one of our models stands for counts once the model's roofs are in (`roofsIn`).
 *
 * Just before the scene is drawn through an eye (yours, a window's reflections, the puddles' mirror), `look` works out
 * the walls round that eye. What lies wholly behind them is then left out: objects (their box, before three.js lists
 * them), cells of the merged meshes (world/viewCells.ts), squares of grass (world/scatterCells.ts). The sun's maps keep
 * everything: what you can't see still throws a shadow you can.
 *
 * Homes you can walk into hide nothing, as you see through their windows, nor does a house you stand in or against. But an
 * eye in the rooms of one whose openings are known (`indoors`) sees out only through those it can see from there: of a
 * street behind closed walls nothing is drawn, up to nine in ten triangles of a picture indoors. One
 * whose walls are known one by one (the church) gives them as they are (`walls`), and its doors' leaves (`leaf`): it
 * hides from the street and from its own rooms alike. So does a `building` one looks into, but for what shows through its windows,
 * under their heads: the hall beside the school. Too far off for its rooms to be drawn it is one shut block.
 *
 * Two more are left out (`leaveOut`): what is smaller on the screen than one of its dots, as big games do (in the
 * Sparrenhof's hall 246 of a picture's 634 parts were horses, guards and guns up to two kilometres off, measured on 26 Dec
 * 2026), and what has nothing in it: a splash nobody made yet was drawn all the same, with its own shader.
 */

/** Metres round the eye within which houses hide what is behind them. */
const REACH = 130;
/** Metres: the houses round an eye are looked up anew once it is this far from where they last were. */
const STEP = 4;
/**
 * Metres: a head that breathes moves some 0.2 mm a picture. Out of doors the walls round it stay until it went this far:
 * past a wall a metre before you that shifts what lies 100 m off by no more than ROOM, which is kept clear anyway.
 */
const STILL = 0.003;
/** Metres over the ground a block has to reach to hide anything worth it. */
const TALL = 1.9;
/** Metres: a block may start this much over the ground (a slope under it). */
const FOOT = 0.3;
/** Metres kept clear on every side of what is asked about: what sways, a wire widened to a pixel. */
const ROOM = 0.3;
/** Metres: a house nearer than this hides nothing (the picture's near side may cut into its wall). */
const TOUCH = 0.2;
/** Metres: an eye this deep under the ground is a mirror's of one high up: a puddle may lie behind a house it looks over. */
const DEEP = 4;
/** Dots of the picture: what is less than this across isn't drawn. That small it only flickers. */
const DOT = 0.9;
/** Houses whose ridge is worked out in one go. */
const EACH = 2;
/** Milliseconds after which what has nothing in it goes through once more: the light or the graphics may have changed. */
const AGAIN = 10000;
/** Metres a square of the map is wide in which an upper part looks for what it stands on. */
const SQUARE = 16;

const WALLS = /^nb_(red|brown|yellow|white|grey|dark)$/;

interface House {
  /** Its outline: x and z of each corner */
  ring: number[];
  /** 1 or -1: which way round the outline goes */
  turn: number;
  top: number;
  x: number;
  z: number;
  r: number;
  /** The walls under its roof: ax, az, bx, bz, top of each; null until they are worked out */
  under: number[] | null;
  /** The box round it on the plan: x0, z0, x1, z1, and with its ridge the height it hides to */
  box: number[];
  /** One of our models stands for it */
  modelled: boolean;
  /** It hides nothing now: a door's leaf that isn't shut */
  away?: boolean;
}

const inRing = (x: number, z: number, ring: ArrayLike<number>): boolean => {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, zi, xj, zj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};

/** The square of the distance from (x, z) to the outline. */
const toRing = (x: number, z: number, ring: ArrayLike<number>): number => {
  let best = Infinity;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [ax, az] = [ring[j], ring[j + 1]];
    const [ex, ez] = [ring[i] - ax, ring[i + 1] - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, (x - ax - t * ex) ** 2 + (z - az - t * ez) ** 2);
  }
  return best;
};

export class Hidden {
  private houses: House[] = [];
  /** The buildings one looks into, while `shown` says so. */
  private buildings: { ring: number[]; heads: number[]; top: number; wall: House; shown: () => boolean }[] = [];
  /** The doors' leaves among them (and what else isn't always shut), and whether each stands ajar. */
  private leaves: { wall: House; ajar: () => boolean }[] = [];
  private eyes = [new Horizon(), new Horizon(), new Horizon()];
  private used = [0, 0, 0];
  private made = 0;
  private looks = 0;
  private roofed = false;
  /** The houses round an eye, the nearest first, and where that was. */
  private near: { house: House; d: number }[] = [];
  private nearAt = { x: NaN, z: NaN, made: -1 };
  /** The eyes of the pictures being made, one inside the other (a mirror's in yours). */
  private stack: (Horizon | null)[] = [];
  /** Off: everything is drawn (the start's own rounds, and the checks, which compare with and without). */
  off = false;
  /** Dots across under which nothing is drawn (tools/dev/hidden_check.mjs sets it to 0: the walls alone). */
  dot = DOT;
  /** What an eye in a home's rooms sees of out of doors (world/insides.ts), or null. */
  indoors: ((x: number, y: number, z: number) => Outlook | null) | null = null;
  private readonly roofs: RoofField;
  private readonly ground: (x: number, z: number) => number;

  constructor(roofs: RoofField, ground: (x: number, z: number) => number) {
    this.roofs = roofs;
    this.ground = ground;
  }

  /**
   * The houses among these blocks (world/collision.ts takes them too), or `all` of them that stand tall. `modelled`: those
   * a model of ours stands for; `not`: homes you look into.
   */
  add(prisms: Prism[], modelled: (p: Prism) => boolean = () => false, not: (p: Prism) => boolean = () => false, all = false): void {
    const standing = prisms.filter((p) => (all || WALLS.test(p.m)) && !p.d).map((p) => {
      const heights = p.p[0].map(([x, z]) => this.ground(x, z));
      return { p, high: Math.max(...heights), under: p.y0 <= Math.min(...heights) + FOOT };
    });
    /** The blocks closed down to the ground, in squares of the map: an upper part asks those round it, not the whole village. */
    const down = new Map<string, { p: Prism; ring: number[] }[]>();
    const squares = (ring: number[], each: (key: string) => void): void => {
      const [xs, zs] = [0, 1].map((k) => ring.filter((_, i) => i % 2 === k).map((v) => Math.floor(v / SQUARE)));
      for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let z = Math.min(...zs); z <= Math.max(...zs); z++) each(`${x},${z}`);
    };
    for (const { p, under } of standing) {
      if (!under) continue;
      const one = { p, ring: p.p[0].flat() };
      squares(one.ring, (key) => down.get(key)?.push(one) ?? down.set(key, [one]));
    }
    for (const one of standing) {
      if (not(one.p)) continue;
      const own = modelled(one.p);
      const p = own ? solidBlock(one.p) : one.p;
      const ring = p.p[0].flatMap(([x, z]) => [x, z]);
      const high = own ? Math.max(...p.p[0].map(([x, z]) => this.ground(x, z))) : one.high;
      if (p.y1 < high + TALL || p.p[0].length < 3) continue;
      if (!one.under) {
        // An upper part: only over another block that is closed down to the ground all the way under it.
        const on = new Set<{ p: Prism; ring: number[] }>();
        squares(ring, (key) => down.get(key)?.forEach((o) => o.p.y1 >= p.y0 - 0.1 && on.add(o)));
        const below = [...on];
        const [cx, cz] = [ring.filter((_, i) => i % 2 === 0), ring.filter((_, i) => i % 2)].map((v) => v.reduce((s, n) => s + n, 0) / v.length);
        if (![0.97, 0.5, 0].every((k) => p.p[0].every(([x, z]) => {
          const [sx, sz] = [cx + (x - cx) * k, cz + (z - cz) * k];
          return !inRing(sx, sz, ring) || below.some((o) => inRing(sx, sz, o.ring));
        }))) continue;
      }
      let [x0, z0, x1, z1, area] = [Infinity, Infinity, -Infinity, -Infinity, 0];
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        x0 = Math.min(x0, ring[i]);
        x1 = Math.max(x1, ring[i]);
        z0 = Math.min(z0, ring[i + 1]);
        z1 = Math.max(z1, ring[i + 1]);
        area += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
      }
      if (Math.abs(area) < 4) continue; // under 2 m2: a chimney, a sliver
      this.houses.push({ ring, turn: Math.sign(area), top: p.y1, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2, under: null, box: [x0, z0, x1, z1, p.y1], modelled: own });
    }
    this.made++;
  }

  /** Plain walls, each closed from the ground up to its block's top, with nothing said of a roof. Drawn from now on. */
  walls(prisms: Prism[]): void {
    for (const p of prisms) this.plain(p.p[0].flatMap(([x, z]) => [x, z]), p.y1);
  }

  /** A door's leaf without glass, shut from (ax, az) to (bx, bz) and closed up to `top` as long as `ajar` says no. */
  leaf(ax: number, az: number, bx: number, bz: number, top: number, ajar: () => boolean): void {
    this.leaves.push({ wall: this.plain([ax, az, bx, bz], top, true), ajar });
  }

  /**
   * A building one looks into for as long as `shown` says so, and else one shut block. `walls`: its plain ones, inside and out, as
   * `walls` has them; `ring`, `heads` and `top` as Horizon.over (world/behindWalls.ts) has them.
   */
  building({ ring, heads, top, walls }: { ring: [number, number][]; heads: number[]; top: number; walls: Prism[] }, shown: () => boolean): void {
    this.walls(walls);
    const wall = this.plain(ring.flat(), top, true);
    this.leaves.push({ wall, ajar: shown });
    this.buildings.push({ ring: wall.ring, heads, top, wall, shown });
  }

  /** `away`: until its turn comes to be asked. */
  private plain(ring: number[], top: number, away = false): House {
    let [x0, z0, x1, z1, area] = [Infinity, Infinity, -Infinity, -Infinity, 0];
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      x0 = Math.min(x0, ring[i]);
      x1 = Math.max(x1, ring[i]);
      z0 = Math.min(z0, ring[i + 1]);
      z1 = Math.max(z1, ring[i + 1]);
      area += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
    }
    const wall: House = { ring, turn: Math.sign(area) || 1, top, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2, under: [], box: [x0, z0, x1, z1, top], modelled: false, away };
    this.houses.push(wall);
    this.made++;
    return wall;
  }

  /** The models' roofs are drawn and known: their houses hide from now on. */
  roofsIn(): void {
    this.roofed = true;
    this.made++;
  }

  get count(): number {
    return this.houses.length;
  }

  /** The scene is about to be drawn through `camera`, `high` dots high. */
  look(camera: THREE.Camera, high = 0): void {
    this.stack.push(behind.walls);
    const e = camera.matrixWorld.elements;
    for (const { wall, ajar } of this.leaves) {
      if (wall.away === ajar()) continue;
      wall.away = !wall.away;
      this.made++;
    }
    const on = !this.off && !camera.userData?.behindGlass && this.houses.length > 0 && (camera as THREE.PerspectiveCamera).isPerspectiveCamera && this.ground(e[12], e[14]) - e[13] < DEEP;
    behind.walls = on ? this.from(e[12], e[13], e[14]) : null;
    behind.all = this.off;
    behind.listing = !this.off;
    [behind.x, behind.y, behind.z] = [e[12], e[13], e[14]];
    behind.least = high > 0 && (camera as THREE.PerspectiveCamera).isPerspectiveCamera ? (2 * this.dot) / (high * camera.projectionMatrix.elements[5]) : 0;
  }

  /** It is drawn. */
  done(): void {
    behind.walls = this.stack.pop() ?? null;
    behind.listing = false;
  }

  /** The walls round an eye: those of an earlier picture while it stands still. */
  private from(x: number, y: number, z: number): Horizon {
    let oldest = 0;
    this.looks++;
    const home = this.indoors?.(x, y, z) ?? null;
    const doors = home ? home.doors : NaN;
    for (let i = 0; i < this.eyes.length; i++) {
      const h = this.eyes[i];
      if (Math.hypot(h.x - x, h.y - y, h.z - z) <= (home ? 0 : STILL) && this.madeFor[i] === this.made && Object.is(this.doorsFor[i], doors)) {
        this.used[i] = this.looks;
        return h;
      }
      if (this.used[i] < this.used[oldest]) oldest = i;
    }
    this.used[oldest] = this.looks;
    const h = this.eyes[oldest];
    this.madeFor[oldest] = this.made;
    h.begin(x, y, z);
    this.doorsFor[oldest] = doors;
    if (home) h.within(home);
    for (const { ring, heads, top, wall, shown } of this.buildings) {
      if (shown() && Math.hypot(wall.x - x, wall.z - z) - wall.r < REACH && toRing(x, z, ring) >= TOUCH * TOUCH) h.over(ring, heads, top, inRing(x, z, ring));
    }
    const { near, nearAt } = this;
    if (nearAt.made !== this.made || !(Math.hypot(nearAt.x - x, nearAt.z - z) < STEP)) {
      nearAt.x = x;
      nearAt.z = z;
      nearAt.made = this.made;
      near.length = 0;
      for (const house of this.houses) {
        const d = Math.hypot(house.x - x, house.z - z) - house.r;
        if (d < REACH + STEP && (this.roofed || !house.modelled) && !house.away) near.push({ house, d });
      }
      near.sort((a, b) => a.d - b.d);
    }
    let fresh = 0;
    for (const { house } of near) {
      const { ring, box } = house;
      const d = Math.hypot(house.x - x, house.z - z) - house.r;
      if (d >= REACH) continue;
      // Itself behind the walls so far: whatever its own walls hide, they hide. In a village that is most of them.
      if (house.under && h.hides(box[0], box[1], box[2], box[3], box[4])) continue;
      if (d < TOUCH && (inRing(x, z, ring) || toRing(x, z, ring) < TOUCH * TOUCH)) continue;
      if (!house.under && fresh < EACH) {
        this.ridge(house);
        if (++fresh === EACH) this.made++; // the rest next time
      }
      if (!house.under || house.top === -Infinity) continue; // its top isn't sure yet, or its model has no roof all over it
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const [ax, az, bx, bz] = [ring[j], ring[j + 1], ring[i], ring[i + 1]];
        if (((ax - x) * (bz - z) - (az - z) * (bx - x)) * house.turn < 0) h.wall(ax, az, bx, bz, house.top);
      }
      for (let i = 0; i < house.under.length; i += 5) h.wall(house.under[i], house.under[i + 1], house.under[i + 2], house.under[i + 3], house.under[i + 4]);
    }
    return h;
  }

  private madeFor = [-1, -1, -1];
  /** How the doors stood of the home that eye was in; not a number: in none. */
  private doorsFor = [NaN, NaN, NaN];

  /** How high the house is closed at (x, z): its drawn roof, or its own block's top where none is drawn. */
  private roofAt(house: House, x: number, z: number): number {
    if (!this.roofs.sample(x, z, house.top - 3)) return house.modelled ? -Infinity : house.top;
    // A roof high over the block with air between them (a canopy, a barn's shelter) closes nothing.
    if (!house.modelled && this.roofs.bottom > house.top + 0.3) return house.top;
    return this.roofs.top;
  }

  /** The walls under a house's roof: along it where the roof is highest, and across it. */
  private ridge(house: House): void {
    const { ring } = house;
    let [long, dx, dz] = [0, 1, 0];
    let low = house.top;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [ex, ez] = [ring[i] - ring[j], ring[i + 1] - ring[j + 1]];
      const l = Math.hypot(ex, ez);
      if (l > long) [long, dx, dz] = [l, ex / l, ez / l];
      // The wall itself no higher than the roof just inside it.
      const [nx, nz] = [(-ez / (l || 1)) * house.turn * 0.25, (ex / (l || 1)) * house.turn * 0.25];
      for (let s = 0.25; s < l; s += 0.5) {
        const [px, pz] = [ring[j] + (ex * s) / l + nx, ring[j + 1] + (ez * s) / l + nz];
        if (inRing(px, pz, ring)) low = Math.min(low, this.roofAt(house, px, pz));
      }
    }
    house.top = low;
    const under: number[] = [];
    if (low > -Infinity) for (const [ux, uz] of [[dx, dz], [-dz, dx]]) {
      // The outline along (u) and across (v) this way.
      let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < ring.length; i += 2) {
        const [u, v] = [ring[i] * ux + ring[i + 1] * uz, -ring[i] * uz + ring[i + 1] * ux];
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
        v0 = Math.min(v0, v);
        v1 = Math.max(v1, v);
      }
      const at = (u: number, v: number) => [u * ux - v * uz, u * uz + v * ux];
      const height = (u: number, v: number): number => {
        const [x, z] = at(u, v);
        return inRing(x, z, ring) ? this.roofAt(house, x, z) : -Infinity;
      };
      // The line along which the roof stands highest over the eaves, summed.
      let [best, line] = [0, (v0 + v1) / 2];
      for (let k = 1; k < 16; k++) {
        const v = v0 + ((v1 - v0) * k) / 16;
        let sum = 0;
        for (let s = 0.5; s < 10; s++) sum += Math.max(0, height(u0 + ((u1 - u0) * s) / 10, v) - low);
        if (sum > best + 0.01) [best, line] = [sum, v];
      }
      if (best <= 0) continue; // a flat roof: the outline says it all
      const pieces = Math.max(1, Math.round((u1 - u0) / 1.5));
      const step = (u1 - u0) / pieces;
      for (let k = 0; k < pieces; k++) {
        let top = Infinity;
        for (let s = 0; s <= 6; s++) top = Math.min(top, height(u0 + step * (k + 0.004 + (s * 0.992) / 6), line));
        if (top < low + 0.2) continue;
        under.push(...at(u0 + step * k, line), ...at(u0 + step * (k + 1), line), top - 0.05);
      }
    }
    house.under = under;
    house.box[4] = Math.max(low, ...under.filter((_, i) => i % 5 === 4));
  }
}

/**
 * Where a mesh last stood, its box there (x0, z0, x1, z1 and the top, with room round it), and its ball's middle and size.
 * `gone`: whether the walls numbered `by` hid it.
 */
interface Placed { at: Float64Array; shape: THREE.BufferGeometry; box: [number, number, number, number, number]; ball: [number, number, number, number]; by: number; gone: boolean }
const placed = new WeakMap<THREE.Mesh, Placed>();
const box = new THREE.Box3();
const ball = new THREE.Sphere();

/** Less than a dot of the picture across, and no light: a lamp shows however far it is. */
const tiny = (x: number, y: number, z: number, r: number, mesh: THREE.Mesh): boolean => {
  const [dx, dy, dz] = [x - behind.x, y - behind.y, z - behind.z];
  if (4 * r * r >= behind.least * behind.least * (dx * dx + dy * dy + dz * dz)) return false;
  const lit = (m: THREE.Material): boolean => {
    const { emissive, emissiveIntensity: k = 0 } = m as THREE.MeshStandardMaterial;
    return m.blending === THREE.AdditiveBlending || (!!emissive && k * Math.max(emissive.r, emissive.g, emissive.b) > 0.3);
  };
  return !(Array.isArray(mesh.material) ? mesh.material.some(lit) : lit(mesh.material));
};

/** Whether nothing shows of a mesh in the picture's angle: too small, or wholly behind the houses. */
function unseen(mesh: THREE.Mesh): boolean {
  if (mesh.userData.cells) return false; // cell by cell, as it is drawn (world/viewCells.ts)
  const { walls } = behind;
  const own = (mesh as THREE.InstancedMesh).boundingSphere as THREE.Sphere | null | undefined;
  if (own) { // copies, or a body that moves: the ball three.js itself goes by
    ball.copy(own).applyMatrix4(mesh.matrixWorld);
    if (tiny(ball.center.x, ball.center.y, ball.center.z, ball.radius, mesh)) return true;
    const r = ball.radius + ROOM;
    return !!walls && walls.hides(ball.center.x - r, ball.center.z - r, ball.center.x + r, ball.center.z + r, ball.center.y + r);
  }
  const shape = mesh.geometry;
  const m = mesh.matrixWorld.elements;
  let p = placed.get(mesh);
  let same = !!p && p.shape === shape;
  for (let i = 0; same && i < 16; i++) same = p!.at[i] === m[i];
  if (!same) {
    if (!shape.boundingBox) shape.computeBoundingBox();
    box.copy(shape.boundingBox!).applyMatrix4(mesh.matrixWorld);
    if (!p) placed.set(mesh, (p = { at: new Float64Array(16), shape, box: [0, 0, 0, 0, 0], ball: [0, 0, 0, 0], by: 0, gone: false }));
    p.at.set(m);
    p.shape = shape;
    p.box = [box.min.x - ROOM, box.min.z - ROOM, box.max.x + ROOM, box.max.z + ROOM, box.max.y + ROOM];
    ball.copy(shape.boundingSphere!).applyMatrix4(mesh.matrixWorld); // there: three.js asked for it just before
    p.ball = [ball.center.x, ball.center.y, ball.center.z, ball.radius];
    p.by = 0;
  }
  const { ball: o, box: b } = p!;
  if (tiny(o[0], o[1], o[2], o[3], mesh)) return true;
  if (!walls) return false;
  if (p!.by !== walls.made) {
    p!.by = walls.made;
    p!.gone = walls.hides(b[0], b[1], b[2], b[3], b[4]);
  }
  return p!.gone;
}

/** Nothing would come of drawing it: no copies, or no corners. */
const empty = (shape: THREE.BufferGeometry, mesh: THREE.Object3D): boolean =>
  (mesh as THREE.InstancedMesh).count === 0 || (shape as THREE.InstancedBufferGeometry).instanceCount === 0 || shape.drawRange.count === 0 || shape.index?.count === 0;

/**
 * Put it before three.js: a mesh hidden by the houses or too small to see isn't listed for the picture. The sun's maps,
 * drawn between the listing and the drawing, take everything. Once you play, what has nothing in it goes through once in
 * AGAIN with each of its materials (its own, and its shadow's), so that its shader is ready when it is wanted.
 */
export function leaveOut(renderer: THREE.WebGLRenderer): void {
  const inView = THREE.Mesh.prototype.intersectsFrustum;
  THREE.Mesh.prototype.intersectsFrustum = function (this: THREE.Mesh, frustum) {
    return inView.call(this, frustum) && !(behind.listing && unseen(this));
  };
  const ready = new WeakMap<THREE.Object3D, { until: number; by: THREE.Material[] }>();
  const one = renderer.renderBufferDirect;
  renderer.renderBufferDirect = (camera, scene, shape, material, mesh, group) => {
    if (!behind.all && empty(shape, mesh)) {
      const now = performance.now(), had = ready.get(mesh);
      if (!had || now > had.until) ready.set(mesh, { until: now + AGAIN, by: [material] });
      else if (had.by.includes(material)) return;
      else had.by.push(material);
    }
    one.call(renderer, camera, scene, shape, material, mesh, group);
  };
  const maps = renderer.shadowMap;
  const draw = maps.render;
  maps.render = function (...args: Parameters<typeof draw>) {
    const { walls } = behind;
    behind.listing = false;
    behind.walls = null;
    draw.apply(maps, args);
    behind.walls = walls;
  };
}
