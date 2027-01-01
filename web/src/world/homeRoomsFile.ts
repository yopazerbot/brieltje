import { unpack, type PackHead, type Unpacked } from './cafeRoomsPack';

/**
 * The one private file with a home's rooms and their light (tools/home_pack.py; world/homeRooms.ts draws it): a line that
 * says how long each part is, then the parts. No three.js in here: it runs in a worker (world/homeRoomsWorker.ts), on the
 * page where there is none, and in the tests.
 */

/** What a home's rooms say more than the café's (cafeRoomsPack.ts). Everything lies in the home's own frame: from `origin` (x, z) in the world, its ground floor's finish at `ground`. */
export interface HomeHead extends PackHead {
  origin: [number, number];
  ground: number;
  /** Each room's floor height, over the ground floor's */
  floors: number[];
  /** Each room's outlines in plan (u, d, u, d ...), to the middle of its walls */
  areas: number[][][];
  /** The light in the air: a grid of points (u, height, d), its first point and its steps (u, d), its heights, and the brightest of the lamps, the sky, the flames and the sun's bounce */
  volume: { size: [number, number, number]; lo: [number, number]; step: [number, number]; ys: number[]; scale: [number, number, number, number] };
  /** Rooms that run into each other: what shines there mirrors both, half and half between them */
  zones: [number, number, number][];
  /** How far the eye keeps open for the daylight in there (1: as in the café; less in a pale house full of glass) */
  open: number;
  /** The small bright lamps (room, where it hangs from the home's middle, how wide it is from its own; below 0: flat in the ceiling), which a window mirrors sharp */
  shine?: [number, number, number, number, number][];
  /** Where the strips of light hang that are in the rooms' own light (x, y, z from `corner` on the ground floor) */
  strips?: [number, number, number][];
}

/** The pictures in the file, as webp: the lamps' light on the faces, the day's, which way it comes from, and what each room mirrors. */
export const PICTURES = ['lamps', 'day', 'way', 'seen'] as const;
export type Picture = (typeof PICTURES)[number];

export interface HomeRoomsFile {
  got: Omit<Unpacked, 'head'> & { head: HomeHead };
  pictures: Record<Picture, Blob>;
  /** Two boxes of four bytes a point, six ways each: see world/homeAir.ts */
  volume: Uint8Array<ArrayBuffer>;
}

const NEWLINE = 10;
/** No part is anywhere near as large; a wrong number in the first line would otherwise ask for it all. */
const MOST = 64 * 1024 * 1024;

/** The parts by their names. Throws when the file isn't one, is for another home or is cut short. */
export function partsOf(all: Uint8Array<ArrayBuffer>, home: string): Map<string, Uint8Array<ArrayBuffer>> {
  const end = all.subarray(0, 4096).indexOf(NEWLINE);
  if (end < 0) throw new Error('a home: not its file');
  const line = JSON.parse(new TextDecoder().decode(all.subarray(0, end))) as { home?: string; version?: number; parts?: [string, number][] };
  if (line.home !== home || line.version !== 1 || !Array.isArray(line.parts)) throw new Error('a home: another file');
  const out = new Map<string, Uint8Array<ArrayBuffer>>();
  let at = end + 1;
  for (const [name, size] of line.parts) {
    if (!Number.isInteger(size) || size < 0 || size > MOST || at + size > all.length) throw new Error('a home: its file is cut short');
    out.set(name, all.subarray(at, at + size));
    at += size;
  }
  if (at !== all.length) throw new Error('a home: its file has another size');
  return out;
}

/** The file unrolled. */
export async function openRooms(all: Uint8Array<ArrayBuffer>, home: string, christmas: boolean): Promise<HomeRoomsFile> {
  const parts = partsOf(all, home);
  const part = (name: string) => {
    const p = parts.get(name);
    if (!p) throw new Error(`a home: no ${name}`);
    return p;
  };
  const inside = new Blob([part('inside')]).stream().pipeThrough(new DecompressionStream('gzip'));
  const got = unpack(new Uint8Array(await new Response(inside).arrayBuffer()), christmas) as HomeRoomsFile['got'];
  const { size } = got.head.volume;
  const volume = part('volume').slice();
  if (volume.length !== size[0] * size[1] * size[2] * 6 * 4 * 2) throw new Error("a home: its air has another size");
  return { got, pictures: Object.fromEntries(PICTURES.map((k) => [k, new Blob([part(k)], { type: 'image/webp' })])) as Record<Picture, Blob>, volume };
}
