import type { Prism } from '../src/world/houseData';
import type { Area } from './zombies.mjs';
type Point = { x: number; y: number; z: number };
/** One of its doors, in the world (web/src/world/doors.ts takes it as it is) */
export interface ChurchDoor {
  id: string;
  name: string;
  open: boolean;
  y0: number;
  y1: number;
  panels: { a: [number, number]; b: [number, number]; offset: number; thickness: number; glass: boolean; swing: number; [k: string]: unknown }[];
}
export interface Church {
  /** Its walls, roofs, floors, stairs and furniture */
  prisms: Prism[];
  /** What stands there at Christmas only */
  seasonal: Prism[];
  area: Area;
  point(p: number[]): Point;
  /** Whether (x, z) lies inside its walls (on the plan) */
  contains(x: number, z: number): boolean;
  doors: ChurchDoor[];
  doorIds: Set<string>;
  /** Each floor's outline with its name, height and how high it counts */
  rooms: { name: string; y: number; top: number; p: [number, number][] }[];
  /** The nave's floor (the game's height) */
  floor: number;
  /** The inside as solid blocks */
  fill: Prism[];
  /** The plain walls nobody looks past, each closed from the ground to its top, the doorways left out */
  sight: Prism[];
  /** Boxes that keep the sun out of its rooms, with the openings it does come in by */
  sun: Prism[];
  anchors: { entry: Point; roof: Point; stairs: Point[]; pad: Point; padYaw: number; nave: Point; altar: Point; loft: Point; bells: Point;
    /** What hands reach for: the small candles on their stand, the bell's rope */
    stand: Point; rope: Point };
}
export const CHURCH_DOOR: RegExp;
export function makeChurch(data: unknown, ground: number): Church;
export function churchPrisms(prisms: Prism[], church: Church): Prism[];
