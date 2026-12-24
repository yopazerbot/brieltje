/**
 * The café Sparrenhof's rooms out of their file (tools/sparrenhof_pack.py: sparrenhof_inside.bin, or _low for Low and
 * phones), unrolled into plain arrays: a bunch of triangles a room for the big things, the small ones, the greenery whose
 * outline the shader cuts, and the glassware; and each door's leaf by itself. No three.js in here: it runs in a worker
 * (world/cafeRoomsWorker.ts) and in the tests as it is.
 *
 * In the file a piece (a chair) is there once, its light once for every place it stands in. Everything comes out in the
 * café's model's own frame (its origin, the ground there), a leaf in its own: from its hinge along +x, up, its thickness
 * about z 0, as world/doors.ts stands its leaves.
 */

export interface PackHead {
  /** What a thing can be made of; a palette row's second number counts in it */
  kinds: string[];
  rooms: string[];
  /** Metres a step of a piece's points, and of its grain */
  step: number;
  grain: number;
  /** The brightest light at a corner: the lamps', the sky's, the flames', the sun's bounce */
  scale: [number, number, number, number];
  /** Colour, kind, roughness, metalness */
  palette: [string, number, number, number][];
  /** Its lowest corner, its groups [0 things | 1 cut | 2 glass, points, triangle corners], and whether it is a big one */
  pieces: [number, number, number, [number, number, number][], number][];
  /** Piece, room, u, height, d, turn, season (0 always, 1 at Christmas, 2 not then), and a door's leaf: its door and which */
  places: [number, number, number, number, number, number, number, string?, number?][];
  /**
   * The floors, walls and ceilings a room: points, normals, metres, the place on the light's pictures, made of, whether
   * the pictures' rows run along its own metres (else across), their four scales, triangles
   */
  shell: { p: number[]; n: number[]; t: number[]; l: number[]; m: number[]; a: number[]; s: number[]; i: number[] }[];
  /** Kind, room, x, y, z */
  lamps: [string, number, number, number, number][];
  /** Where each room is seen from for its reflections (u, over the floor, d), its box (u, u, d, d, height), and how bright it is all round by its lamps and by the sky */
  seen: [number, number, number, number, number, number, number, number, number, number][];
  /** The openings between two rooms (-1: outside): their ends (u, d), foot and head, the door in it, and whether it is seen through when shut */
  through: [number, number, number, number, number, number, number, number, string, 0 | 1][];
  bright: number;
  /** The rooms' own axes in the model's: their corner (x, z), u and d, and the floor's height */
  corner: [number, number];
  u: [number, number];
  d: [number, number];
  floor: number;
  /** A home of more than one storey: the height of each room's own floor (the café's are all 0) */
  floors?: number[];
}

/** Triangles with all a corner needs: 28 bytes each. */
export interface Bunch {
  position: Float32Array<ArrayBuffer>;
  /** Four a corner, the last unused */
  normal: Int8Array<ArrayBuffer>;
  /** Along and across the grain, in steps of `grain` metres */
  grain: Uint16Array<ArrayBuffer>;
  /** The lamps' red, green and blue and the sky's light, each the square root of its share of `scale` */
  lit: Uint8Array<ArrayBuffer>;
  /** The flames', the sun's bounce, its number in the palette, its room's */
  more: Uint8Array<ArrayBuffer>;
  index: Uint32Array<ArrayBuffer>;
  /** Its lowest corner and its highest */
  box: [number, number, number, number, number, number];
}
export type Part = 'big' | 'small' | 'cut' | 'glass';
export interface Unpacked {
  head: PackHead;
  rooms: Record<Part, Bunch | null>[];
  leaves: { door: string; panel: number; room: number; bunch: Bunch }[];
}

/** The file's numbers, a table at a time: its columns apart, each a step from the one before it, low bytes before high. */
class Numbers {
  private readonly bytes: Uint8Array;
  private at: number;

  constructor(bytes: Uint8Array, at: number) {
    this.bytes = bytes;
    this.at = at;
  }

  table(rows: number, columns: number, bits: 8 | 16 | 24): Int32Array {
    const out = new Int32Array(rows * columns);
    const { bytes } = this;
    const mask = bits === 24 ? 0xffffff : (1 << bits) - 1;
    for (let c = 0; c < columns; c++) {
      const low = this.at, mid = low + rows, high = mid + rows;
      let v = 0;
      for (let i = 0, o = c; i < rows; i++, o += columns) {
        let step = bytes[low + i];
        if (bits > 8) step |= bytes[mid + i] << 8;
        if (bits > 16) step |= bytes[high + i] << 16;
        out[o] = v = (v + step) & mask;
      }
      this.at += (rows * bits) / 8;
    }
    return out;
  }

  get done(): boolean {
    return this.at === this.bytes.length;
  }
}

interface Group { kind: number; n: number; q: Int32Array; way: Int32Array; grain: Int32Array; made: Int32Array; tri: Int32Array }

/** A direction from two numbers of 0 to 254 (an octahedron laid flat). */
function way(a: number, b: number, out: number[]): void {
  let x = a / 127 - 1, z = b / 127 - 1;
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) {
    const was = x;
    x = (1 - Math.abs(z)) * (x < 0 ? -1 : 1);
    z = (1 - Math.abs(was)) * (z < 0 ? -1 : 1);
  }
  const l = Math.hypot(x, y, z);
  out[0] = x / l;
  out[1] = y / l;
  out[2] = z / l;
}

const bunch = (points: number, corners: number): Bunch => ({
  position: new Float32Array(points * 3), normal: new Int8Array(points * 4), grain: new Uint16Array(points * 2), lit: new Uint8Array(points * 4), more: new Uint8Array(points * 4),
  index: new Uint32Array(corners), box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity],
});

/** `all`: the file, unzipped. `christmas`: whether the Christmas greens are up. */
export function unpack(all: Uint8Array, christmas: boolean): Unpacked {
  const end = all.indexOf(10);
  if (end < 0) throw new Error('the Sparrenhof: not its file');
  const head = JSON.parse(new TextDecoder().decode(all.subarray(0, end))) as PackHead;
  const numbers = new Numbers(all, end + 1);
  const pieces: Group[][] = head.pieces.map((p) => p[3].map(([kind, n, corners]) => ({
    kind, n, q: numbers.table(n, 3, 16), way: numbers.table(n, 2, 8), grain: numbers.table(n, 2, 16), made: numbers.table(n, 1, 8), tri: numbers.table(corners, 1, 24),
  })));
  const rows = head.places.reduce((s, p) => s + pieces[p[0]].reduce((t, g) => t + (g.kind === 2 ? 0 : g.n), 0), 0);
  const light = numbers.table(rows, 6, 8);
  if (!numbers.done) throw new Error('the Sparrenhof: its file has another size');

  const here = (season: number) => season === 0 || (season === 1) === christmas;
  const partOf = (piece: number, g: Group): Part => (g.kind === 1 ? 'cut' : g.kind === 2 ? 'glass' : head.pieces[piece][4] ? 'big' : 'small');
  // How much goes into each bunch, then the bunches.
  const counts = head.rooms.map(() => ({ big: [0, 0], small: [0, 0], cut: [0, 0], glass: [0, 0] }));
  for (const [piece, room, , , , , season, door] of head.places) {
    if (!here(season) || door) continue;
    for (const g of pieces[piece]) {
      const c = counts[room][partOf(piece, g)];
      c[0] += g.n;
      c[1] += g.tri.length;
    }
  }
  const rooms = counts.map((c) => {
    const make = (k: Part) => (c[k][0] ? bunch(c[k][0], c[k][1]) : null);
    return { big: make('big'), small: make('small'), cut: make('cut'), glass: make('glass') };
  });
  const filled = counts.map(() => ({ big: [0, 0], small: [0, 0], cut: [0, 0], glass: [0, 0] }));
  const leaves: Unpacked['leaves'] = [];

  const n = [0, 0, 0];
  const mean = new Float64Array(6);
  const fill = (to: Bunch, start: number[], piece: number, room: number, g: Group, from: number, put: (x: number, y: number, z: number, out: number[], at: number) => void) => {
    const [first, corner] = start;
    const lo = head.pieces[piece];
    const p = [0, 0, 0];
    for (let i = 0; i < g.n; i++) {
      const o = first + i;
      put(lo[0] + g.q[i * 3] * head.step, lo[1] + g.q[i * 3 + 1] * head.step, lo[2] + g.q[i * 3 + 2] * head.step, p, 1);
      for (let k = 0; k < 3; k++) {
        to.position[o * 3 + k] = p[k];
        if (p[k] < to.box[k]) to.box[k] = p[k];
        if (p[k] > to.box[k + 3]) to.box[k + 3] = p[k];
      }
      way(g.way[i * 2], g.way[i * 2 + 1], n);
      put(n[0], n[1], n[2], n, 0);
      for (let k = 0; k < 3; k++) to.normal[o * 4 + k] = Math.round(n[k] * 127);
      to.grain[o * 2] = g.grain[i * 2];
      to.grain[o * 2 + 1] = g.grain[i * 2 + 1];
      for (let k = 0; k < 4; k++) to.lit[o * 4 + k] = from < 0 ? mean[k] : light[(from + i) * 6 + k];
      to.more[o * 4] = from < 0 ? mean[4] : light[(from + i) * 6 + 4];
      to.more[o * 4 + 1] = from < 0 ? mean[5] : light[(from + i) * 6 + 5];
      to.more[o * 4 + 2] = g.made[i];
      to.more[o * 4 + 3] = room;
    }
    // The rooms lie in the model as in a mirror (a leaf in its own frame too): every triangle turns round.
    for (let i = 0; i < g.tri.length; i += 3) {
      to.index[corner + i] = first + g.tri[i];
      to.index[corner + i + 1] = first + g.tri[i + 2];
      to.index[corner + i + 2] = first + g.tri[i + 1];
    }
    start[0] += g.n;
    start[1] += g.tri.length;
  };

  let row = 0;
  for (const [piece, room, u, y, d, turn, season, door, panel] of head.places) {
    const groups = pieces[piece];
    const lit = groups.reduce((s, g) => s + (g.kind === 2 ? 0 : g.n), 0);
    const from = row;
    row += lit;
    if (!here(season)) continue;
    const a = (turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const [ux, uz] = head.u, [dx, dz] = head.d;
    const place = door
      ? (px: number, py: number, pz: number, out: number[]) => {
          out[0] = px;
          out[1] = py;
          out[2] = -pz;
        }
      : (px: number, py: number, pz: number, out: number[], at: number) => {
          const pu = c * px - s * pz + u * at, pd = s * px + c * pz + d * at;
          out[0] = head.corner[0] * at + pu * ux + pd * dx;
          out[1] = py + (y + head.floor) * at;
          out[2] = head.corner[1] * at + pu * uz + pd * dz;
        };
    // Glass has no light of its own in the file: it takes the average of the thing it belongs to.
    mean.fill(0);
    if (lit && groups.some((g) => g.kind === 2)) {
      for (let i = from; i < from + lit; i++) for (let k = 0; k < 6; k++) mean[k] += light[i * 6 + k] / lit;
    }
    let leaf: Bunch | null = null;
    const at = [0, 0];
    if (door) {
      leaf = bunch(lit, groups.reduce((t, g) => t + (g.kind === 2 ? 0 : g.tri.length), 0));
      leaves.push({ door, panel: panel ?? 0, room, bunch: leaf });
    }
    let of = from;
    for (const g of groups) {
      const part = partOf(piece, g);
      if (!door) fill(rooms[room][part]!, filled[room][part], piece, room, g, g.kind === 2 ? -1 : of, place);
      else if (g.kind !== 2) fill(leaf!, at, piece, room, g, of, place);
      if (g.kind !== 2) of += g.n;
    }
  }
  return { head, rooms, leaves };
}

/** Every array of it, to hand over from the worker without a copy. */
export function buffers(got: Unpacked): ArrayBuffer[] {
  const all = [...got.rooms.flatMap((r) => Object.values(r)), ...got.leaves.map((l) => l.bunch)].filter((b): b is Bunch => !!b);
  return all.flatMap((b) => [b.position.buffer, b.normal.buffer, b.grain.buffer, b.lit.buffer, b.more.buffer, b.index.buffer]);
}
