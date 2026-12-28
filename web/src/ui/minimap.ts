import type * as THREE from 'three';
import type { Level, Prism, Room } from '../world/houseData';
import { cameraHeading } from './viewHeading';
import { dist, placeName } from '../i18n';
import { compactHud } from './compact';
import { flagMark } from './flagHud';
import { gameMark, type GameMark } from './gameMarks';
import { easeScale, INDOORS, NORTH, pieceFor, roomScale, roomsShown, scaleFor, slackOf, type Piece } from './mapView';
import { rackMark } from '../world/flagRack';

/**
 * Minimap, top right: the big map's streets, buildings and gardens round you in the menus' evening blue, turning with
 * your view, N on its edge where north is. It shows more the faster you go and the higher you are, and close up indoors
 * the floor you are on, cut at 1.2 m above it (ui/mapView.ts). Other players are coloured dots (a ring when they are on
 * another floor), cats small orange dots and weapons lying around yellow diamonds. A portal is a ring in its
 * colour; the nearest one off the map is an arrow on the edge with how far it is. A waypoint set on
 * the big map is a yellow pin, or a yellow arrow on the edge with its distance, and the way to it
 * along the roads a blue line; a timed race's way a magenta one, its next checkpoint a disc or an arrow on the
 * edge. The floor's name shows under it indoors only (outside it would say
 * "Ground floor" on the church square), and its words have a dark edge.
 */

const FULL = 180; // px on screen
/** In a small view (ui/compact.ts): smaller, at the same scale, so it shows less around you and its words stay as big. */
const SMALL = 124;
const CUT = 1.2; // m above the floor
/** The floors' pictures: px a metre (times the screen's own), and m kept free round them */
const PLAN = INDOORS;
const PAD = 1.5;
/** The next piece of ground is begun at this share of the way this one lasts, and drawn so many layers a frame */
const AHEAD = 0.65;
const LAYERS = 2;
/** Further than you can go between two draws (m, and so many a second): you were put there */
const JUMP = [3, 90];

const FLOOR = '#465279';
const WALL = '#b3bee9';
const PANE = '#6fc3f2';
const FURNITURE = 'rgba(148, 160, 204, 0.55)';
const THINGS = { ride: '#cfd8f6', car: 'rgba(20, 28, 60, 0.62)', stall: '#b5533f', tree: '#3f9166' };
/** Further up or down than this (m) and a mark lies on another floor, a roof or a bridge: it is drawn faint */
const STOREY = 2.4;
/** Round the map, and behind its marks on the edge */
const DUSK = '13, 20, 48';
/** The ground where the map has nothing drawn */
const BEYOND = '#18213f';
/** A mark that shows only close by (Blip.near): m */
const NEAR = 13;

/** A timed race's way (world/goals.ts nav): the line ahead from you, the next point, the ones after it, how far the next is (m). */
export interface RaceWay {
  line: [number, number][];
  next: [number, number];
  later: [number, number][];
  toNext: number;
}
/** A race's line on the maps: magenta, apart from the roads (white), the waypoint's line (blue) and the other marks */
export const RACE_LINE = '#e6178c';
/** Its dark edge, so it reads on the light ground and the white roads */
export const RACE_EDGE = 'rgba(40, 6, 28, 0.9)';

/** A teammate down in Zombies, waiting to be helped up: a white cross on red, the same on both maps. */
export function downMark(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = '#d43d34';
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = r * 0.3;
  g.stroke();
  g.fillStyle = '#fff';
  const [a, b] = [r * 0.6, r * 0.22];
  g.fillRect(x - a, y - b, a * 2, b * 2);
  g.fillRect(x - b, y - a, b * 2, a * 2);
}

/** A heart to find (src/hearts.ts): small and red with a light edge, faint on another floor or a roof. */
function heartMark(g: CanvasRenderingContext2D, r: number, faint: boolean): void {
  g.beginPath();
  g.moveTo(0, r);
  g.bezierCurveTo(-r * 1.7, -r * 0.1, -r * 1.05, -r * 1.35, 0, -r * 0.45);
  g.bezierCurveTo(r * 1.05, -r * 1.35, r * 1.7, -r * 0.1, 0, r);
  g.closePath();
  g.fillStyle = faint ? 'rgba(208, 34, 58, 0.55)' : '#d0223a';
  g.strokeStyle = faint ? 'rgba(255, 246, 240, 0.6)' : '#fff6f0';
  g.lineWidth = 1.4;
  g.stroke();
  g.fill();
}

export interface Blip {
  x: number;
  z: number;
  y: number;
  color: string;
  kind: 'player' | 'cat' | 'item' | 'coin' | 'zombie' | 'stall' | 'flag' | 'rack' | 'down' | 'heart';
  /** A flag (Steal the flag) carried by someone: a white ring behind it */
  carried?: boolean;
  /** Your team's bazooka rack (Steal the flag) while its launcher is out: faint */
  away?: boolean;
  /** Someone who may shoot you: on the map only when close (NEAR), however much of the street it shows */
  near?: boolean;
}

/** A thing's outline on the ground: furniture on a floor, one of the own cars or a helicopter, a car of the village, the Christmas market's */
export interface Shape {
  ring: [number, number][];
  y: number;
  kind?: 'ride' | 'car' | 'stall' | 'tree';
}

/** A place you walk into: a picture of each of its floors, lowest first (`y` their height in the world), where they lie and how large it shows (px a metre) */
interface Inside {
  scale: number;
  floors: { y: number; image: HTMLCanvasElement }[];
  minX: number;
  minZ: number;
  w: number;
  h: number;
  contains: (x: number, z: number) => boolean;
}

/** The Zombies stall on a map (here and ui/bigmap.ts): a small awning, red and cream stripes over a dark table, `s` px wide. */
export function stallMark(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  const w = s, h = s * 0.8;
  g.fillStyle = 'rgba(30, 20, 10, 0.9)';
  g.fillRect(x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2);
  g.fillStyle = '#8a6a45';
  g.fillRect(x - w / 2, y, w, h / 2);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? '#efe6d0' : '#d0382e';
    g.fillRect(x - w / 2 + (w / 4) * i, y - h / 2, w / 4, h / 2);
  }
}

export class Minimap {
  private canvas = document.getElementById('minimap') as HTMLCanvasElement;
  private ctx = this.canvas.getContext('2d')!;
  /** The places with their floors on the map: homes (world/insides.ts), the cafés, the church, the Sparrenhof */
  private readonly insides: Inside[] = [];
  /** The floor you were on last: it fades out as you walk out of the door */
  private floor: { place: Inside; image: HTMLCanvasElement } | null = null;
  private ground: { paint: GroundPaint; version: () => number } | null = null;
  /** The ground as it shows now, the next picture of it in the making, and the canvas neither uses */
  private piece: Ground | null = null;
  private coming: Ground | null = null;
  private spare: HTMLCanvasElement | null = null;
  private rim: HTMLCanvasElement | null = null;

  /** A timed race's way, set before each draw (main.ts from world/goals.ts), or null */
  race: RaceWay | null = null;
  /**
   * Which way the car, bike or horse you are on points (a yaw, as draw's `yaw`), set before each draw, or
   * null on foot: your arrow then points up. Looking round from a car, the plan turns with the view and
   * the arrow shows the car's way on it.
   */
  facing: number | null = null;
  private drawnYaw = NaN;
  /** The display font: its figures stand on the line, as the HUD's do */
  private readonly font = getComputedStyle(document.documentElement).getPropertyValue('--brand-display') || 'sans-serif';

  /** What lies on the map now (set), drawn each frame where you are then (draw) */
  /** The games in the cafés, marked on the floor you are on (toys/play.ts; none on a phone, which has none) */
  games: readonly GameMark[] = [];
  private now: { feet: number; blips: Blip[]; shapes: Shape[]; portals: { x: number; z: number; color: string }[]; waypoint: { x: number; z: number } | null; route: { line: [number, number][]; length: number } | null; indoors: boolean } | null = null;
  /** px a metre as drawn; your pace, evened out; where and when it was drawn last */
  private scale = 0;
  private pace = 0;
  private last = { x: NaN, z: NaN, t: 0 };

  /** The plan's turn for this draw: the way `camera` (the one that draws the frame) looks, flat on the ground (ui/viewHeading.ts). */
  heading(camera: THREE.Camera): number {
    return (this.drawnYaw = cameraHeading(camera, this.drawnYaw));
  }

  /** `prisms`: the blocks of the houses that stand there from the start; the walls of one show on the map once its rooms are in. */
  constructor(private readonly prisms: Prism[], private readonly levels: Level[], rooms: Room[]) {
    if (rooms.length) this.addInside([], rooms);
  }

  /** A home's inside has come (world/insides.ts): a floor for each of its levels, its own walls and those of the shell round it. */
  addInside(prisms: Prism[], rooms: Room[]): void {
    if (!rooms.length) return;
    const xs = rooms.flatMap((r) => r.p[0].map((v) => v[0]));
    const zs = rooms.flatMap((r) => r.p[0].map((v) => v[1]));
    const box = { minX: Math.min(...xs) - PAD, minZ: Math.min(...zs) - PAD, maxX: Math.max(...xs) + PAD, maxZ: Math.max(...zs) + PAD };
    const near = [...this.prisms, ...prisms].filter((p) => !SOFT.has(p.m) && p.p[0].some(([x, z]) => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ));
    const floors = this.levels.flatMap((lv) => {
      const own = rooms.filter((r) => r.level === lv.id);
      return own.length ? [{ y: lv.floor, image: floorPicture(box, own.map((r) => r.p), near, lv.floor + CUT) }] : [];
    });
    this.insides.push({ ...placed(box), floors, contains: (x, z) => x > box.minX + PAD && x < box.maxX - PAD && z > box.minZ + PAD && z < box.maxZ - PAD });
  }

  /**
   * A building of its own (a café, the church, a friends' home): a picture of each of its floors, from its blocks in the
   * world (`heights` the floors', lowest first), cut 1.2 m above that floor as a level of the house is. Its rooms' floors
   * and its walls and glass; doors are gaps, furniture (`c`) is left out. Drawn while you are in it (`contains`).
   */
  addBuilding(prisms: Prism[], heights: number[], contains: (x: number, z: number) => boolean): void {
    const xs = prisms.flatMap((p) => p.p[0].map((v) => v[0]));
    const zs = prisms.flatMap((p) => p.p[0].map((v) => v[1]));
    const box = { minX: Math.min(...xs) - PAD, minZ: Math.min(...zs) - PAD, maxX: Math.max(...xs) + PAD, maxZ: Math.max(...zs) + PAD };
    const blocks = prisms.filter((p) => p.m !== 'c');
    // A floor may lie some steps up or down from the rest (a choir, a back hall).
    const floors = heights.map((y) => ({ y, image: floorPicture(box, blocks.filter((p) => p.n && Math.abs(p.y1 - y) < 0.9).map((p) => p.p), blocks, y + CUT) }));
    this.insides.push({ ...placed(box), floors, contains });
  }

  /** The floor you stand on in one of those places, or null: not from its roof, nor from the air over it. */
  private floorUnder(x: number, y: number, z: number): { place: Inside; image: HTMLCanvasElement } | null {
    for (const place of this.insides) {
      if (!place.contains(x, z)) continue;
      const on = place.floors.filter((f) => y > f.y - 0.6);
      if (on.length && y < on[on.length - 1].y + CUT + 1.3) return { place, image: on[on.length - 1].image };
    }
    return null;
  }

  /**
   * The big map's ground (src/ui/bigmap.ts) under the plan: the minimap shows the fields, roads and
   * buildings wherever you are, the village too. Drawn into a piece round you (ui/mapView.ts), again only
   * after moving on, so most frames cost one image copy.
   */
  setGround(paint: GroundPaint, version: () => number): void {
    this.ground = { paint, version };
  }

  /**
   * The piece that shows the ground round you. The next one is begun before you are at the end of this one and drawn a
   * few layers a frame: in one go it held a frame up (8 to 20 ms on a fast PC). Only where this one doesn't reach (you
   * were put elsewhere) it is drawn at once.
   */
  private groundPiece(x: number, z: number, size: number): Ground | null {
    if (!this.ground) return null;
    const version = this.ground.version();
    const p = pieceFor(this.scale, size, this.coming ?? this.piece);
    const slack = slackOf(size / 2 / (p.least * 0.94)) - 1;
    const off = (k: Ground) => Math.max(Math.abs(x - k.x), Math.abs(z - k.z));
    const fits = (k: Ground | null, way: number) => !!k && k.res === p.res && k.half === p.half && k.version === version && off(k) < way;
    if (this.coming && !fits(this.coming, slack)) [this.spare, this.coming] = [this.coming.image, null];
    if (!this.coming && !fits(this.piece, slack * AHEAD)) {
      const k = p.res * Math.min(devicePixelRatio, 2) * 1.15; // a little finer than the screen: it is drawn turned
      const image = this.spare ?? document.createElement('canvas');
      image.width = image.height = Math.ceil(p.half * 2 * k);
      const g = image.getContext('2d')!;
      g.setTransform(k, 0, 0, k, k * (p.half - x), k * (p.half - z));
      g.fillStyle = BEYOND;
      g.fillRect(x - p.half, z - p.half, p.half * 2, p.half * 2);
      this.coming = { ...p, image, x, z, version, layers: this.ground.paint(g, p.res, x, z, p.half) };
      this.spare = null;
    }
    if (this.coming) {
      const reaches = !!this.piece && off(this.piece) + size / 2 / this.scale <= this.piece.half;
      let ready = false;
      for (let i = 0; !ready && (i < LAYERS || !reaches); i++) ready = !!this.coming.layers.next().done;
      if (ready) [this.spare, this.piece, this.coming] = [this.piece?.image ?? null, this.coming, null];
    }
    return this.piece;
  }

  /** The level whose floor you stand on (or above). */
  private levelAt(feet: number): Level {
    let lv = this.levels[0];
    for (const l of this.levels) if (feet >= l.floor - 0.3) lv = l;
    return lv;
  }

  /** What there is to see on it now, some twenty times a second. `feet`: yours over the ground there; `indoors`: in a room. */
  set(feet: number, blips: Blip[], shapes: Shape[] = [], portals: { x: number; z: number; color: string }[] = [], waypoint: { x: number; z: number } | null = null, route: { line: [number, number][]; length: number } | null = null, indoors = false): void {
    this.now = { feet, blips, shapes, portals, waypoint, route, indoors };
  }

  /** The ground round (x, z) and the way to go, for a screen in a car (world/carScreens.ts): `scale` pixels a metre, `yaw` up, you a third up from its foot. False: no map here yet. */
  chart(g: CanvasRenderingContext2D, w: number, h: number, x: number, z: number, yaw: number, scale: number): boolean {
    const ground = this.piece;
    if (!ground) return false;
    g.fillStyle = BEYOND;
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w / 2, h * 0.68);
    g.rotate(yaw);
    g.drawImage(ground.image, (ground.x - x - ground.half) * scale, (ground.z - z - ground.half) * scale, ground.half * 2 * scale, ground.half * 2 * scale);
    const { waypoint, route } = this.now ?? {};
    if (waypoint && route && route.line.length > 1) {
      g.beginPath();
      route.line.forEach(([rx, rz], i) => (i ? g.lineTo : g.moveTo).call(g, (rx - x) * scale, (rz - z) * scale));
      g.lineJoin = g.lineCap = 'round';
      g.strokeStyle = '#4aa3ff';
      g.lineWidth = 9;
      g.stroke();
    }
    g.restore();
    return true;
  }

  /** The map as you stand at (x, y, z) and look (`yaw`: the view's heading, ui/viewHeading.ts) in this frame. */
  draw(x: number, y: number, z: number, yaw: number): void {
    if (!this.now || this.canvas.classList.contains('hidden')) return;
    const { feet, blips, shapes, portals, waypoint, route } = this.now;
    const g = this.ctx;
    const s = Math.min(devicePixelRatio, 2);
    const SIZE = compactHud() ? SMALL : FULL;
    if (this.canvas.width !== Math.floor(SIZE * s)) this.canvas.width = this.canvas.height = Math.floor(SIZE * s);
    const floor = this.floorUnder(x, y, z);
    const room = floor?.place.scale ?? (this.now.indoors ? INDOORS : 0);

    // How much it shows: by your pace since the last draw, evened out, and your height.
    const t = performance.now() / 1000;
    const dt = Math.min(0.25, t - this.last.t);
    const went = Math.hypot(x - this.last.x, z - this.last.z);
    const walked = went < JUMP[0] + JUMP[1] * dt; // (not so before the first draw)
    if (walked && dt > 0) this.pace += (went / dt - this.pace) * (1 - Math.exp(-dt / 0.4));
    const goal = scaleFor(room, this.pace, feet);
    this.scale = walked ? easeScale(this.scale, goal, dt) : goal; // put elsewhere: at once
    this.last = { x, z, t };
    const SCALE = this.scale;

    g.setTransform(s, 0, 0, s, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    g.save();
    g.beginPath();
    g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = BEYOND;
    g.fillRect(0, 0, SIZE, SIZE);
    // Turn the plan so that where you look is up.
    g.translate(SIZE / 2, SIZE / 2);
    g.rotate(yaw);
    const ground = this.groundPiece(x, z, SIZE);
    if (ground) g.drawImage(ground.image, (ground.x - x - ground.half) * SCALE, (ground.z - z - ground.half) * SCALE, ground.half * 2 * SCALE, ground.half * 2 * SCALE);
    if (floor) this.floor = floor;
    const rooms = this.floor ? roomsShown(SCALE, this.floor.place.scale) : 0;
    if (!rooms) this.floor = null;
    else if (this.floor) {
      const { place, image } = this.floor;
      g.globalAlpha = rooms;
      g.drawImage(image, (place.minX - x) * SCALE, (place.minZ - z) * SCALE, place.w * SCALE, place.h * SCALE);
      g.globalAlpha = 1;
    }
    // Furniture on this floor in the rooms; cars, helicopters and the market's chalets outside.
    for (const o of shapes) {
      if (Math.abs(o.y - y) > STOREY || (!o.kind && !rooms)) continue;
      g.globalAlpha = o.kind ? 1 : rooms;
      g.fillStyle = o.kind ? THINGS[o.kind] : FURNITURE;
      g.beginPath();
      o.ring.forEach(([sx, sz], i) => (i ? g.lineTo : g.moveTo).call(g, (sx - x) * SCALE, (sz - z) * SCALE));
      g.closePath();
      g.fill();
    }
    if (rooms) for (const m of this.games) {
      if (Math.abs(m.y - y) > STOREY / 2) continue;
      g.save();
      g.globalAlpha = rooms;
      g.translate((m.x - x) * SCALE, (m.z - z) * SCALE);
      g.rotate(-yaw);
      gameMark(g, m.kind, 0, 0, 9);
      g.restore();
    }
    g.globalAlpha = 1;
    for (const b of blips) {
      let bx = (b.x - x) * SCALE;
      let bz = (b.z - z) * SCALE;
      const other = Math.abs(b.y - y) > STOREY;
      if (b.near && Math.hypot(b.x - x, b.z - z) > NEAR) continue;
      if (b.kind === 'flag' || b.kind === 'down' || b.kind === 'heart') {
        // Steal the flag's flags (and in Zombies a teammate who is down, and a heart near you) always show: one beyond the minimap's edge sits on its rim, in its direction.
        const d = Math.hypot(bx, bz);
        const rim = SIZE / 2 - 12;
        if (d > rim) [bx, bz] = [(bx / d) * rim, (bz / d) * rim];
      }
      g.save();
      g.translate(bx, bz);
      g.rotate(-yaw);
      if (b.kind === 'flag') flagMark(g, 0, 5, 12, b.color, !!b.carried);
      else if (b.kind === 'down') downMark(g, 0, 0, 6);
      else if (b.kind === 'heart') heartMark(g, 5, other);
      else if (b.kind === 'rack') rackMark(g, 0, 0, 12, b.color, !!b.away); // Steal the flag: your team's bazooka (world/flagRack.ts)
      else if (b.kind === 'item') {
        g.fillStyle = other ? 'rgba(242, 179, 61, 0.35)' : '#f2b33d';
        g.beginPath();
        g.moveTo(0, -4);
        g.lineTo(4, 0);
        g.lineTo(0, 4);
        g.lineTo(-4, 0);
        g.closePath();
        g.fill();
      } else if (b.kind === 'zombie') {
        // A zombie of the Zombies game: a small green dot with a dark edge, readable on grass and street.
        g.beginPath();
        g.arc(0, 0, 3, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(10, 16, 20, 0.9)';
        g.lineWidth = 2;
        g.stroke();
        g.fillStyle = b.color;
        g.fill();
      } else if (b.kind === 'stall') {
        stallMark(g, 0, 0, 10); // the Zombies stall: where to buy (ui/stall.ts)
      } else if (b.kind === 'coin') {
        // A treasure hunt's coin: gold with a dark edge, faint on another floor.
        g.beginPath();
        g.arc(0, 0, 3.5, 0, Math.PI * 2);
        g.fillStyle = other ? 'rgba(242, 193, 78, 0.35)' : b.color;
        g.fill();
        g.strokeStyle = 'rgba(60, 40, 0, 0.8)';
        g.lineWidth = 1.2;
        g.stroke();
      } else {
        g.beginPath();
        g.arc(0, 0, b.kind === 'cat' ? 2.5 : 4.5, 0, Math.PI * 2);
        if (other) {
          g.strokeStyle = b.color;
          g.lineWidth = 2;
          g.stroke();
        } else {
          g.strokeStyle = `rgba(${DUSK}, 0.9)`;
          g.lineWidth = 2;
          g.stroke();
          g.fillStyle = b.color;
          g.fill();
        }
      }
      g.restore();
    }
    this.edge(g, SIZE, s, yaw);
    const rim = SIZE / 2 - 9;
    const arrows: number[] = []; // which ways the arrows on the rim point: N gives way to them
    let nearest: { bx: number; bz: number; d: number; color: string } | null = null;
    for (const p of portals) {
      const bx = (p.x - x) * SCALE;
      const bz = (p.z - z) * SCALE;
      const d = Math.hypot(bx, bz);
      if (d < rim) {
        g.strokeStyle = p.color;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(bx, bz, 6, 0, Math.PI * 2);
        g.stroke();
      } else if (!nearest || d < nearest.d) nearest = { bx, bz, d, color: p.color };
    }
    // A timed race's way, as a car's navigation draws it.
    const race = this.race;
    if (race && race.line.length > 1) {
      g.beginPath();
      race.line.forEach(([rx, rz], i) => (i ? g.lineTo : g.moveTo).call(g, (rx - x) * SCALE, (rz - z) * SCALE));
      g.lineJoin = g.lineCap = 'round';
      g.strokeStyle = RACE_EDGE;
      g.lineWidth = 7;
      g.stroke();
      g.strokeStyle = RACE_LINE;
      g.lineWidth = 4;
      g.stroke();
      // The points after the next: small rings; the next: a disc with a light edge, or an arrow on the rim with how far.
      for (const [px, pz] of race.later) {
        const bx = (px - x) * SCALE;
        const bz = (pz - z) * SCALE;
        if (Math.hypot(bx, bz) >= rim) continue;
        g.beginPath();
        g.arc(bx, bz, 4, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255, 255, 255, 0.9)';
        g.fill();
        g.strokeStyle = RACE_LINE;
        g.lineWidth = 2;
        g.stroke();
      }
      const bx = (race.next[0] - x) * SCALE;
      const bz = (race.next[1] - z) * SCALE;
      const d = Math.hypot(bx, bz);
      g.save();
      g.fillStyle = RACE_LINE;
      if (d < rim) {
        g.beginPath();
        g.arc(bx, bz, 6, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2;
        g.stroke();
      } else {
        const a = Math.atan2(bz, bx);
        arrows.push(a);
        g.translate(Math.cos(a) * rim, Math.sin(a) * rim);
        g.rotate(a);
        g.beginPath();
        g.moveTo(8, 0);
        g.lineTo(-4, -6);
        g.lineTo(-1, 0);
        g.lineTo(-4, 6);
        g.closePath();
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.5;
        g.fill();
        g.stroke();
        g.rotate(-a);
        g.translate(-Math.cos(a) * 30, -Math.sin(a) * 30); // further in than a portal's distance (16) and a waypoint's (18)
        g.rotate(-yaw);
        g.font = `600 10.5px ${this.font}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        label(g, dist(race.toNext));
      }
      g.restore();
    }
    if (waypoint && route && route.line.length > 1) {
      // The way to it, as a car's navigation draws it.
      g.beginPath();
      route.line.forEach(([rx, rz], i) => (i ? g.lineTo : g.moveTo).call(g, (rx - x) * SCALE, (rz - z) * SCALE));
      g.lineJoin = g.lineCap = 'round';
      g.strokeStyle = `rgba(${DUSK}, 0.85)`;
      g.lineWidth = 6.5;
      g.stroke();
      g.strokeStyle = '#4aa3ff';
      g.lineWidth = 3.5;
      g.stroke();
    }
    if (waypoint) {
      const bx = (waypoint.x - x) * SCALE;
      const bz = (waypoint.z - z) * SCALE;
      const d = Math.hypot(bx, bz);
      const a = Math.atan2(bz, bx);
      g.save();
      g.fillStyle = '#f2b33d';
      g.strokeStyle = '#11151b';
      g.lineWidth = 1.5;
      if (d < rim) {
        g.translate(bx, bz);
        g.rotate(-yaw);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(-5, -9);
        g.arc(0, -10, 5, Math.PI, 0);
        g.closePath();
        g.fill();
        g.stroke();
      } else {
        arrows.push(a);
        g.translate(Math.cos(a) * rim, Math.sin(a) * rim);
        g.rotate(a);
        g.beginPath();
        g.moveTo(8, 0);
        g.lineTo(-4, -6);
        g.lineTo(-1, 0);
        g.lineTo(-4, 6);
        g.closePath();
        g.fill();
        g.stroke();
        g.rotate(-a);
        g.translate(-Math.cos(a) * 18, -Math.sin(a) * 18);
        g.rotate(-yaw);
        g.font = `600 10.5px ${this.font}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const m = route ? route.length : d / SCALE;
        label(g, dist(m));
      }
      g.restore();
    }
    if (nearest) {
      const a = Math.atan2(nearest.bz, nearest.bx);
      arrows.push(a);
      g.save();
      g.translate(Math.cos(a) * rim, Math.sin(a) * rim);
      g.rotate(a);
      g.fillStyle = nearest.color;
      g.beginPath();
      g.moveTo(7, 0);
      g.lineTo(-4, -5.5);
      g.lineTo(-4, 5.5);
      g.closePath();
      g.fill();
      g.restore();
      g.save();
      g.translate(Math.cos(a) * (rim - 16), Math.sin(a) * (rim - 16));
      g.rotate(-yaw);
      g.fillStyle = 'rgba(244, 239, 230, 0.95)';
      g.font = `600 10.5px ${this.font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const m = nearest.d / SCALE;
      label(g, dist(m));
      g.restore();
    }
    const north = Math.atan2(NORTH.z, NORTH.x);
    if (!arrows.some((a) => Math.cos(a - north) > 0.95)) {
      g.save();
      g.translate(NORTH.x * (SIZE / 2 - 10), NORTH.z * (SIZE / 2 - 10));
      g.rotate(-yaw);
      g.fillStyle = 'rgba(236, 240, 255, 0.92)';
      g.font = `600 11px ${this.font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      label(g, 'N');
      g.restore();
    }
    g.restore();
    // You: an arrow in the middle, pointing up (where you look), or the way your car, bike or horse points, with a dark edge.
    g.save();
    g.translate(SIZE / 2, SIZE / 2);
    if (this.facing !== null) g.rotate(yaw - this.facing);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(5, 5);
    g.lineTo(0, 2);
    g.lineTo(-5, 5);
    g.closePath();
    g.strokeStyle = 'rgba(12, 14, 18, 0.9)';
    g.lineWidth = 2.5;
    g.lineJoin = 'round';
    g.stroke();
    g.fill();
    g.restore();
    if (!floor || floor.place.floors.length < 2) return; // a café and the church have one floor: nothing to tell
    g.fillStyle = 'rgba(244, 239, 230, 0.95)';
    g.font = `600 10.5px ${this.font}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    label(g, placeName(this.levelAt(feet).name).toUpperCase(), SIZE / 2, SIZE - 12);
  }

  /** The map's edge, over the ground and under the marks on it: darker towards the rim, a thin light line round it. */
  private edge(g: CanvasRenderingContext2D, SIZE: number, s: number, yaw: number): void {
    if (this.rim?.width !== Math.floor(SIZE * s)) {
      const c = (this.rim = document.createElement('canvas'));
      c.width = c.height = Math.floor(SIZE * s);
      const e = c.getContext('2d')!;
      e.setTransform(s, 0, 0, s, (SIZE * s) / 2, (SIZE * s) / 2);
      const r = SIZE / 2 - 2;
      const dark = e.createRadialGradient(0, 0, r - 26, 0, 0, r);
      dark.addColorStop(0, `rgba(${DUSK}, 0)`);
      dark.addColorStop(1, `rgba(${DUSK}, 0.72)`);
      e.fillStyle = dark;
      e.arc(0, 0, r, 0, Math.PI * 2);
      e.fill();
      e.beginPath();
      e.arc(0, 0, r - 0.75, 0, Math.PI * 2);
      e.strokeStyle = 'rgba(220, 228, 255, 0.5)';
      e.lineWidth = 1.5;
      e.stroke();
    }
    g.save();
    g.rotate(-yaw);
    g.drawImage(this.rim, -SIZE / 2, -SIZE / 2, SIZE, SIZE);
    g.restore();
  }
}

/** Draws the ground for `pxPerM`, as far as `half` m round (x, z), into `g` in the game's metres, a layer at each step (ui/bigmap.ts paintGroundGame). */
type GroundPaint = (g: CanvasRenderingContext2D, pxPerM: number, x: number, z: number, half: number) => Iterator<void>;

/** A picture of the ground round (x, z), and what is still to be drawn on it */
interface Ground extends Piece {
  image: HTMLCanvasElement;
  x: number;
  z: number;
  version: number;
  layers: Iterator<void>;
}

/** Growing and stone things a floor's picture leaves out: the ground under it has them. */
const SOFT = new Set(['hedge', 'nb_hedge', 'paving', 'road', 'terrace', 'pave_light', 'pave_warm', 'gravel', 'grass']);

/** Where a place lies, and its scale. */
function placed(box: { minX: number; minZ: number; maxX: number; maxZ: number }): Omit<Inside, 'floors' | 'contains'> {
  const [w, h] = [box.maxX - box.minX, box.maxZ - box.minZ];
  return { minX: box.minX, minZ: box.minZ, w, h, scale: roomScale(Math.max(w, h)) };
}

/** One floor from above: `rooms` their outlines, `blocks` cut through at height `cut` (walls, windows), over the box (m). */
function floorPicture(box: { minX: number; minZ: number; maxX: number; maxZ: number }, rooms: [number, number][][][], blocks: Prism[], cut: number): HTMLCanvasElement {
  const k = PLAN * Math.min(devicePixelRatio, 2);
  const c = document.createElement('canvas');
  c.width = Math.ceil((box.maxX - box.minX) * k);
  c.height = Math.ceil((box.maxZ - box.minZ) * k);
  const g = c.getContext('2d')!;
  g.setTransform(k, 0, 0, k, -box.minX * k, -box.minZ * k);
  const fill = (rings: [number, number][][]) => {
    g.beginPath();
    for (const r of rings) {
      r.forEach(([x, z], i) => (i ? g.lineTo : g.moveTo).call(g, x, z));
      g.closePath();
    }
    g.fill('evenodd');
  };
  g.fillStyle = FLOOR;
  for (const r of rooms) fill(r);
  for (const p of blocks) {
    if (p.y0 > cut || p.y1 < cut) continue;
    g.fillStyle = p.m === 'glass' ? PANE : WALL;
    fill(p.p);
  }
  return c;
}

/** Words on the map in the current fill colour, with a dark edge so they read on light ground too. */
function label(g: CanvasRenderingContext2D, text: string, x = 0, y = 0): void {
  g.save();
  g.strokeStyle = 'rgba(12, 14, 18, 0.85)';
  g.lineWidth = 3;
  g.lineJoin = 'round';
  g.strokeText(text, x, y);
  g.restore();
  g.fillText(text, x, y);
}
