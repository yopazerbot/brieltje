// Types for lanHall.mjs (the hall "Veerleheem" beside the school: its blocks, rooms, doors and panes).
import type { Prism } from '../src/world/houseData';
import type { Cafe } from './sparrenhof.mjs';

export interface LanHall extends Cafe {
  /** Its piers, its posts, its roof's edge and what else stands out of doors: solid at any time */
  outdoors: Prism[];
  /** What nobody looks past: its plain walls, and all round from over its openings (`heads`, a side each) up to its `top` */
  sight: { ring: [number, number][]; heads: number[]; top: number; walls: Prism[] };
  /** The ids of its two doors to outside */
  outer: string[];
  gate: { ends: [number, number][]; p: [number, number][] };
}
export const HALL_PANES: { glass: number; doorGlass: number; size: number };
export const HALL_DOOR: RegExp;
/** What marks its blocks (`lm`), the name of its files too */
export const HALL: 'lan_hall';
export const HALL_OUT: 'lan_hall_out';
export function makeLanHall(data: unknown, ground: number): LanHall;
/** Whether the hall's own blocks stand in for this one */
export function hallReplaces(p: Prism, hall: LanHall): boolean;
/** The village's blocks with the hall open: the page's */
export function hallPrisms(prisms: Prism[], hall: LanHall): Prism[];
/** And with the hall shut: a zombies' grid's, and the server's */
export function hallShutPrisms(prisms: Prism[], hall: LanHall): Prism[];
/** Whether its outer doors stay shut in the game that is on (`kind` of server/modes.mjs) */
export function hallShutIn(kind: string): boolean;
