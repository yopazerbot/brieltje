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

import type { Cells } from './viewCells';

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
  /** Piece, room, u, height, d, turn, season (0 always, 1 at Christmas, 2 not then), and a door's leaf: its door and which, and the rooms its two sides look into as it stands shut (-z, z in its own axes) */
  places: [number, number, number, number, number, number, number, string?, number?, number?, number?][];
  /**
   * The floors, walls and ceilings a room: points, normals, metres, the place on the light's pictures, made of, whether
   * the pictures' rows run along its own metres (else across), their four scales, triangles; `j` where a home has fronts in
   * it: how far across and up its own door a corner lies (0 to 255; world/homeLook.ts draws the joint round it)
   */
  shell: { p: number[]; n: number[]; t: number[]; l: number[]; m: number[]; a: number[]; s: number[]; i: number[]; j?: number[] }[];
  /** Kind, room, x, y, z */
  lamps: [string, number, number, number, number][];
  /** Where each room is seen from for its reflections (u, over the floor, d), its box (u, u, d, d, height), and how bright it is all round by its lamps and by the sky */
  seen: [number, number, number, number, number, number, number, number, number, number][];
  /** The openings between two rooms (-1: outside): their ends (u, d), foot and head, the door in it, whether it is seen through when shut, and for satin glass, which only mirrors the room, how far in (metres) from the outside its inner face lies */
  through: [number, number, number, number, number, number, number, number, string, 0 | 1, number?][];
  bright: number;
  /** How the lamps' light is kept in the pictures' charts whose top is below nought (cafeRoomsLook.ts SP_KNEE), if there are such */
  knee?: number;
  /** The rooms' own axes in the model's: their corner (x, z), u and d, and the floor's height */
  corner: [number, number];
  u: [number, number];
  d: [number, number];
  floor: number;
  /** Where not all lies at one height (a home of more storeys, the church): each room's own floor (the café's are all 0) */
  floors?: number[];
  /** A home: how far each room's lamps are on by day (0 to 1), hardly where the windows light it (tools/home_pack.py by_day) */
  byDay?: number[];
  /** Which of `through` the sun never comes in by, a canopy or the next house before them: left out of its light */
  sunless?: number[];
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
  /** The things in it one by one, to draw only those in view (world/viewCells.ts) */
  cells: Cells;
}
export type Part = 'big' | 'small' | 'cut' | 'glass' | 'net';
export interface Unpacked {
  head: PackHead;
  rooms: Record<Part, Bunch | null>[];
  /** The doors' leaves; `street`: as seen from there */
  leaves: { door: string; panel: number; room: number; bunch: Bunch; street: Bunch | null }[];
  /** What stands in each room as it is seen from the street: Low's things in the full ones' colours and light. Null without Low's file */
  street: Record<'big' | 'small', Bunch | null>[] | null;
}

/** What a shot finds a thing to be (world/effects.ts), by what it is drawn as (PackHead.kinds); the rest is wood. */
const HIT: Record<string, string> = {
  metal: 'steel', metal_paint: 'steel', mirror: 'mirror', mirror_dim: 'mirror', gloss: 'ceramic', opal: 'ceramic', marble: 'stone', marble_worn: 'stone', tile_wall: 'ceramic', plaster: 'plaster', plaster_rough: 'plaster', brick_painted: 'brick',
  cloth: 'curtain', lace: 'curtain', leather: 'cloth', wax: 'cloth', plain: 'cloth', leaves: 'cloth', needles: 'cloth', wool: 'cloth', straw: 'cloth',
};

/** What a shot at a thing drawn with palette row `row` hits: splinters, sparks or chips; a curtain lets the bullet through (weapon.ts). */
export function hitOf(head: Pick<PackHead, 'kinds' | 'palette'>, row: number): string {
  return HIT[head.kinds[head.palette[row]?.[1]]] ?? 'oak';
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

/** A file read: its pieces, the light at their corners, and each place's first row in it. */
interface File { head: PackHead; pieces: Group[][]; light: Int32Array; rows: number[] }

function read(all: Uint8Array): File {
  const end = all.indexOf(10);
  if (end < 0) throw new Error('the Sparrenhof: not its file');
  const head = JSON.parse(new TextDecoder().decode(all.subarray(0, end))) as PackHead;
  const numbers = new Numbers(all, end + 1);
  const pieces: Group[][] = head.pieces.map((p) => p[3].map(([kind, n, corners]) => ({
    kind, n, q: numbers.table(n, 3, 16), way: numbers.table(n, 2, 8), grain: numbers.table(n, 2, 16), made: numbers.table(n, 1, 8), tri: numbers.table(corners, 1, 24),
  })));
  let row = 0;
  const rows = head.places.map((p) => {
    const first = row;
    for (const g of pieces[p[0]]) if (g.kind !== 2) row += g.n;
    return first;
  });
  const light = numbers.table(row, 6, 8);
  if (!numbers.done) throw new Error('the Sparrenhof: its file has another size');
  return { head, pieces, light, rows };
}

/** What a file's own numbers are in another's: its rows in that palette, how many of that one's steps of light one of its own is, and its places in that one's list. */
interface Turned { made: Uint8Array; gain: number[]; at: number[] }

/** The row of a palette nearest to `row`: of the same kind, if it has any, and as like it in colour and roughness as can be. */
function nearest(palette: PackHead['palette'], row: PackHead['palette'][number]): number {
  const rgb = ([hex]: PackHead['palette'][number]) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mine = rgb(row);
  let best = 0, least = Infinity;
  palette.forEach((other, i) => {
    const off = rgb(other).reduce((s, v, k) => s + (v - mine[k]) ** 2, 0) + 0.1 * (other[2] - row[2]) ** 2 + (other[1] === row[1] ? 0 : 10);
    if (off < least) [best, least] = [i, off];
  });
  return best;
}

/**
 * Low's numbers as the full file's. The kinds and the colours `head` hasn't got are added to it; where its 256 rows are full, a
 * colour is the nearest of its kind there. Low may leave things out. Null where the two are not of one café.
 */
function turned(low: PackHead, head: PackHead): Turned | null {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  // A kind has a name in the file of a café that has things of it (tools/sparrenhof_pack.py), and the same number in both.
  if (!same([low.rooms, low.step, low.grain, low.kinds.length], [head.rooms, head.step, head.grain, head.kinds.length]) || low.kinds.some((k, i) => k && head.kinds[i] && k !== head.kinds[i])) return null;
  const at: number[] = [];
  let next = 0;
  for (const place of low.places) {
    while (next < head.places.length && !same(place.slice(1), head.places[next].slice(1))) next++;
    if (next === head.places.length) return null;
    at.push(next++);
  }
  const has = new Map(head.palette.map((row, i) => [row.join(), i]));
  const made = new Uint8Array(low.palette.length);
  const alone = (i: number) => (head.kinds[low.palette[i][1]] ? 1 : 0); // of a kind the full file has nothing of: these first
  for (const i of [...low.palette.keys()].sort((a, b) => alone(a) - alone(b))) {
    const row = low.palette[i];
    let to = has.get(row.join());
    if (to === undefined && head.palette.length < 256) has.set(row.join(), (to = head.palette.push(row) - 1));
    made[i] = to ?? nearest(head.palette, row);
  }
  low.kinds.forEach((k, i) => (head.kinds[i] ||= k));
  // A corner's light is the square root of its share of the brightest there is.
  const [lamps, sky, flames, bounce] = low.scale.map((v, i) => Math.sqrt(v / head.scale[i]));
  return { made, gain: [lamps, lamps, lamps, sky, flames, bounce], at };
}

/** The surface of a piece's things, in steps by steps. */
function surface(groups: Group[]): number {
  let sum = 0;
  for (const { kind, q, tri } of groups) {
    for (let i = 0; kind === 0 && i < tri.length; i += 3) {
      const a = tri[i] * 3, b = tri[i + 1] * 3, c = tri[i + 2] * 3;
      const x = q[b] - q[a], y = q[b + 1] - q[a + 1], z = q[b + 2] - q[a + 2], u = q[c] - q[a], v = q[c + 1] - q[a + 1], w = q[c + 2] - q[a + 2];
      sum += Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u) / 2;
    }
  }
  return sum;
}

/** Of a thing Low may have no more than a sketch: less than this share of its surface (the plants on the window sills). From the street it is the full one, unless that has more triangles than this. */
const SKETCH = 0.5;
const DEAR = 4000;

/** In the place of a panel's number: what stands by an outside door before its leaf (the outer half of its step). It doesn't swing, and it is lit as the street is. */
export const STILL = -1;

/** One group of a piece where it stands: the place's number, and the group's first row in the light. */
interface Item { file: File; place: number; g: Group; row: number; as: Turned | null }

const n = [0, 0, 0];
const at = [0, 0, 0];
const mean = new Float64Array(6);

/** These things in one bunch, one after the other, a cell each. */
function gather(items: Item[]): Bunch | null {
  if (!items.length) return null;
  const points = items.reduce((s, i) => s + i.g.n, 0), corners = items.reduce((s, i) => s + i.g.tri.length, 0);
  const to: Bunch = {
    position: new Float32Array(points * 3), normal: new Int8Array(points * 4), grain: new Uint16Array(points * 2), lit: new Uint8Array(points * 4), more: new Uint8Array(points * 4),
    index: new Uint32Array(corners), box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], cells: { starts: new Uint32Array(items.length + 1), boxes: new Float32Array(items.length * 6) },
  };
  let first = 0, corner = 0;
  items.forEach(({ file: { head, pieces, light }, place, g, row, as }, item) => {
    const [piece, room, u, y, d, turn, , door, panel, back, front] = head.places[place];
    const swings = !!door && panel !== STILL;
    const sides = swings ? [back ?? room, front ?? room] : null; // each side of a leaf has the light of its own room
    const a = (turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const [ux, uz] = head.u, [dx, dz] = head.d;
    const put = swings
      ? (px: number, py: number, pz: number, out: number[]) => {
          out[0] = px;
          out[1] = py;
          out[2] = -pz;
        }
      : (px: number, py: number, pz: number, out: number[], moved: number) => {
          const pu = c * px - s * pz + u * moved, pd = s * px + c * pz + d * moved;
          out[0] = head.corner[0] * moved + pu * ux + pd * dx;
          out[1] = py + (y + head.floor) * moved;
          out[2] = head.corner[1] * moved + pu * uz + pd * dz;
        };
    // Glass has no light of its own in the file: it takes the average of the thing it belongs to.
    const glass = g.kind === 2;
    if (glass) {
      mean.fill(0);
      const rows = pieces[piece].reduce((t, q) => t + (q.kind === 2 ? 0 : q.n), 0);
      for (let i = row; i < row + rows; i++) for (let k = 0; k < 6; k++) mean[k] += light[i * 6 + k] / rows;
    }
    const lit = (i: number, k: number) => (glass ? mean[k] : as ? Math.min(255, light[(row + i) * 6 + k] * as.gain[k] + 0.5) : light[(row + i) * 6 + k]);
    const lo = head.pieces[piece];
    const box = to.cells.boxes.subarray(item * 6, item * 6 + 6);
    box.fill(Infinity, 0, 3).fill(-Infinity, 3);
    for (let i = 0; i < g.n; i++) {
      const o = first + i;
      put(lo[0] + g.q[i * 3] * head.step, lo[1] + g.q[i * 3 + 1] * head.step, lo[2] + g.q[i * 3 + 2] * head.step, at, 1);
      for (let k = 0; k < 3; k++) {
        to.position[o * 3 + k] = at[k];
        if (at[k] < box[k]) box[k] = at[k];
        if (at[k] > box[k + 3]) box[k + 3] = at[k];
      }
      way(g.way[i * 2], g.way[i * 2 + 1], n);
      const of = sides && Math.abs(n[2]) > 0.5 ? sides[n[2] > 0 ? 1 : 0] : room;
      put(n[0], n[1], n[2], n, 0);
      for (let k = 0; k < 3; k++) to.normal[o * 4 + k] = Math.round(n[k] * 127);
      to.grain[o * 2] = g.grain[i * 2];
      to.grain[o * 2 + 1] = g.grain[i * 2 + 1];
      for (let k = 0; k < 4; k++) to.lit[o * 4 + k] = lit(i, k);
      to.more[o * 4] = lit(i, 4);
      to.more[o * 4 + 1] = lit(i, 5);
      to.more[o * 4 + 2] = as ? as.made[g.made[i]] : g.made[i];
      to.more[o * 4 + 3] = of;
    }
    for (let k = 0; k < 3; k++) {
      to.box[k] = Math.min(to.box[k], box[k]);
      to.box[k + 3] = Math.max(to.box[k + 3], box[k + 3]);
    }
    // The rooms lie in the model as in a mirror (a leaf in its own frame too): every triangle turns round.
    to.cells.starts[item] = corner;
    for (let i = 0; i < g.tri.length; i += 3) {
      to.index[corner + i] = first + g.tri[i];
      to.index[corner + i + 1] = first + g.tri[i + 2];
      to.index[corner + i + 2] = first + g.tri[i + 1];
    }
    first += g.n;
    corner += g.tri.length;
  });
  to.cells.starts[items.length] = corner;
  return to;
}

/** Every group of a file's pieces where it stands this season, with its first row in the light. */
function* standing(file: File, christmas: boolean): Generator<Item> {
  const { head, pieces, rows } = file;
  for (const [place, [piece, , , , , , season]] of head.places.entries()) {
    if (season !== 0 && (season === 1) !== christmas) continue;
    let row = rows[place];
    for (const g of pieces[piece]) {
      yield { file, place, g, row: g.kind === 2 ? rows[place] : row, as: null };
      if (g.kind !== 2) row += g.n;
    }
  }
}

const PARTS: Part[] = ['big', 'small', 'cut', 'glass', 'net'];

/**
 * `all`: the file, unzipped. `christmas`: whether the Christmas greens are up. `low`: Low's file too, for what is seen from
 * the street (`street`): its things, with some fifth of the triangles, in the full file's colours and light.
 */
export function unpack(all: Uint8Array, christmas: boolean, low?: Uint8Array): Unpacked {
  const file = read(all);
  const { head, pieces } = file;
  const light = low && read(low);
  const as = light && turned(light.head, head);
  /** A thing's place in the full file's list, whichever of the two files it comes from */
  const placed = (i: Item) => head.places[i.file === file ? i.place : as!.at[i.place]];
  const big = (i: Item) => !!head.pieces[placed(i)[0]][4];
  const lists = head.rooms.map(() => Object.fromEntries(PARTS.map((k) => [k, []])) as unknown as Record<Part, Item[]>);
  const leaves = new Map<string, Item[]>();
  const hung = new Map<string, Item[]>();
  const hang = (on: Map<string, Item[]>, i: Item) => {
    const [, , , , , , , door, panel] = placed(i);
    const key = `${door}/${panel ?? 0}`;
    if (i.g.kind !== 2) on.set(key, [...(on.get(key) ?? []), i]);
  };
  for (const i of standing(file, christmas)) {
    const [, room, , , , , , door] = head.places[i.place];
    if (door) hang(leaves, i);
    else lists[room][i.g.kind === 1 ? 'cut' : i.g.kind === 2 ? 'glass' : i.g.kind === 3 ? 'net' : big(i) ? 'big' : 'small'].push(i);
  }
  const out: Unpacked = {
    head,
    rooms: lists.map((l) => Object.fromEntries(PARTS.map((k) => [k, gather(l[k])])) as Record<Part, Bunch | null>),
    leaves: [...leaves.values()].map((l) => {
      const [, room, , , , , , door, panel] = head.places[l[0].place];
      return { door: door!, panel: panel ?? 0, room, bunch: gather(l)!, street: null };
    }),
    street: null,
  };
  if (light && as) {
    // What Low only has a sketch of stays the full one: the pictures on the walls, and what lacks half its surface there.
    const picture = head.kinds.indexOf('picture');
    const its = new Map(as.at.map((to, i) => [to, light.pieces[light.head.places[i][0]]])); // what Low has in a place of the full file's
    const whole = pieces.map((p, i) => {
      if (p.some((g) => g.made.some((row) => head.palette[row][1] === picture))) return true;
      const place = head.places.findIndex((at) => at[0] === i);
      return p.reduce((s, g) => s + g.tri.length / 3, 0) < DEAR && surface(its.get(place) ?? []) < SKETCH * surface(p);
    });
    const street = head.rooms.map(() => ({ big: [] as Item[], small: [] as Item[] }));
    const own = (i: Item) => whole[placed(i)[0]];
    for (const from of [standing(light, christmas), standing(file, christmas)]) {
      for (const i of from) {
        const [, room, , , , , , door] = placed(i);
        const turned = i.file === file ? i : { ...i, as };
        if (door) {
          if (i.file !== file) hang(hung, turned);
        } else if (i.g.kind === 0 && (i.file === file) === own(i)) street[room][big(i) ? 'big' : 'small'].push(turned);
      }
    }
    out.street = street.map((l) => ({ big: gather(l.big), small: gather(l.small) }));
    for (const l of out.leaves) l.street = gather(hung.get(`${l.door}/${l.panel}`) ?? []);
  }
  return out;
}

async function unzipped(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
  return new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** A café's rooms, fetched and unrolled; `low`: Low's file as well, for the street (should that one fail, the full things are drawn from there too). */
export async function openCafe({ url, low, christmas }: CafeFiles): Promise<Unpacked> {
  const [all, light] = await Promise.all([unzipped(url), low ? unzipped(low).catch(() => undefined) : undefined]);
  return unpack(all, christmas, light);
}
export interface CafeFiles { url: string; low?: string; christmas: boolean }

/** Every array of it, to hand over from the worker without a copy. */
export function buffers(got: Unpacked): ArrayBuffer[] {
  const all = [...got.rooms.flatMap((r) => Object.values(r)), ...(got.street ?? []).flatMap((r) => Object.values(r)), ...got.leaves.flatMap((l) => [l.bunch, l.street])].filter((b): b is Bunch => !!b);
  return all.flatMap((b) => [b.position, b.normal, b.grain, b.lit, b.more, b.index, b.cells.starts, b.cells.boxes].map((a) => a.buffer as ArrayBuffer));
}
