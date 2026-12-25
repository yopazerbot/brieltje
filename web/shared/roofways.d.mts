/** A ladder: its foot, the way into the wall (x, z), m in for each m up, how high the feet go on it, m between two rungs (upright), the floor it leads to, where you stand then, half its width, and what it is made of. */
export interface LadderSpec {
  id: string;
  foot: [number, number, number];
  in: [number, number];
  slant: number;
  rise: number;
  rung: number;
  top: number;
  exit: [number, number, number];
  half: number;
  made: 'wood' | 'steel';
}

/** An edge to pull yourself up on (its top, from a to b), the way in over it (x, z), the floor you do it from, the one you come onto `go` m in from it. */
export interface LedgeSpec {
  id: string;
  a: [number, number, number];
  b: [number, number, number];
  in: [number, number];
  feet: number;
  floor: number;
  go: number;
}

/** A rope from one frame's crossing to the next: how far it hangs by itself, and how far more under someone (m, halfway); the floors at its ends; the hand ropes over it and from its middle. */
export interface RopeSpec {
  id: string;
  kind: 'bridge' | 'single';
  a: [number, number, number];
  b: [number, number, number];
  sag: number;
  dip: number;
  decks: [number, number];
  hand?: number;
  apart?: number;
}

export interface RoofwayBlock {
  m: string;
  n: string;
  y0: number;
  y1: number;
  p: [number, number][][];
}

export interface RoofwayData {
  ladders: LadderSpec[];
  ledges: LedgeSpec[];
  ropes: RopeSpec[];
  blocks: RoofwayBlock[];
}

export function roofwayPrisms(data: RoofwayData): RoofwayBlock[];
