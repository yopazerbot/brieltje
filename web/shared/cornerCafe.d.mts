// Types for cornerCafe.mjs (the café on the corner by the church: its blocks, rooms, doors and panes).
import type { Prism } from '../src/world/houseData';
import type { Cafe } from './sparrenhof.mjs';

export const CORNER_PANES: { glass: number; doorGlass: number; size: number };
export const CORNER_DOOR: RegExp;
/** What marks its blocks (`lm`), the name of its files too */
export const CORNER: 'corner_cafe';
export function makeCornerCafe(data: unknown, ground: number): Cafe;
/** Whether the café's own blocks stand in for this one */
export function cornerReplaces(p: Prism, cafe: Cafe): boolean;
export function cornerPrisms(prisms: Prism[], cafe: Cafe): Prism[];
/** The blocks as the zombies' grid takes them with the café's rooms open */
export function cornerGround(prisms: Prism[], cafe: Cafe): Prism[];
