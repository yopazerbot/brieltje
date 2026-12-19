// Types for look.mjs.
export interface Look {
  body: number;
  skin: number;
  outfit: number;
  suit: number;
  hair: number;
}
export const BODIES: string[];
export const SKINS: string[];
export const OUTFITS: string[];
export const SUITS: { main: string; dark: string }[];
export const HAIRS: string[];
export const FIRST: Look;
export function parseLook(code: unknown): Look | null;
export function lookCode(l: Look): string;
