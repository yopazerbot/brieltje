/**
 * Who is at the Christmas market on the church square (shared/christmasMarket.mjs) while it stands: a seller in each
 * chalet, a few who stand at the tables, and guests who go round, from a counter to a table with what they were given,
 * and on to the bin and the next counter. Part of the villagers' list (shared/villagers.mjs), so on the shared clock the
 * page and the server find everyone in the same place. What their hands do meanwhile only the page knows
 * (src/world/marketPeople.ts), from what `marketDoing` says here. A test walks them all round (marketPeople.test.mjs).
 */
import { BINS, CHALET, CHALETS, TABLES } from './christmasMarket.mjs';

const MAN = 0, WOMAN = 1, ELDER = 2, TEEN = 3, CHILD = 4;

/**
 * What the stalls give, by number; 0 is nothing in hand. `stall`: which chalet; `n`: how many sips or bites are in it
 * (0: carried, not eaten).
 */
export const TREATS = [
  null,
  { id: 'choco', stall: 0, n: 6 },
  { id: 'waffle', stall: 1, n: 5 },
  { id: 'bollen', stall: 2, n: 6 },
  { id: 'candle', stall: 3, n: 0 },
  { id: 'bauble', stall: 3, n: 0 },
];
const CHOCO = 1, WAFFLE = 2, BOLLEN = 3;

/** A place in a chalet's own frame: `u` m along its front, `v` m out of it. */
export function atStall(c, u, v) {
  const fx = Math.sin(c.face), fz = Math.cos(c.face);
  return [c.x + fz * u + fx * v, c.z - fx * u + fz * v];
}

/** m from the front wall: a seller's middle, inside, and a guest's before the counter. */
export const INSIDE = -0.52;
export const BEFORE = CHALET.counter + 0.44;
/** m from a table's or a bin's middle to that of someone at it. */
const BY_TABLE = 0.72;
const BY_BIN = 0.7;

const r2 = (v) => Math.round(v * 100) / 100;
/** Before counter `i`, `u` m along it, facing it. */
const counter = (i, u) => {
  const [x, z] = atStall(CHALETS[i], u, BEFORE);
  return { x: r2(x), z: r2(z), face: CHALETS[i].face - Math.PI };
};
/** At table `i`, from its middle in the direction `a`, facing it. */
const table = (i, a) => ({ x: r2(TABLES[i].x + Math.sin(a) * BY_TABLE), z: r2(TABLES[i].z + Math.cos(a) * BY_TABLE), face: a - Math.PI });
/** At bin `i`, east (1) or west (-1) of it, facing it. */
const bin = (i, side) => ({ x: r2(BINS[i].x + side * BY_BIN), z: r2(BINS[i].z), face: (-side * Math.PI) / 2 });
const via = (x, z) => ({ x, z, act: 'via', s: 0 });
/** Facing the tree (src/world/christmas.ts TREE_AT). */
const tree = (x, z) => ({ x, z, face: Math.atan2(529 - x, -765.5 - z) });
const SOUTH = { x: 526.4, z: -760.7, face: Math.PI / 2 };

/** Every round takes this long (s), and `at` says how far into it someone is at the clock's zero: chosen so that nobody is ever in another's place. */
export const ROUND_S = 300;
/** s someone waits at a counter: from `gives` on the seller holds it out, at `takes` it changes hands. */
export const ORDER = { s: 13, gives: 8.4, takes: 9.7 };
/** s from one sip or bite to the next, and how long one takes. */
export const BITE = { every: 8.5, s: 2.8 };

/**
 * Everyone, in order; a new one goes at the end. `kind` as the villagers have them; `stops`: one, and they stay there, or
 * a round of them: where, the way they face, what they do there (`act`) and for how long (`s`), and `item`, what they are
 * given at a counter. `item` of their own: held all the time. `with`: beside the one that many places before them, `side`
 * m to the right. `few`: there on the setting Low too; `wet`: in the rain too, under an umbrella.
 */
export const MARKET_PEOPLE = [
  ...CHALETS.map((c, i) => {
    const [x, z] = atStall(c, 0, INSIDE);
    return { kind: [WOMAN, MAN, ELDER, WOMAN][i], sells: i, few: true, wet: true, stops: [{ x: r2(x), z: r2(z), face: c.face, act: 'sell' }] };
  }),
  // Two friends at the first table with their mugs.
  { kind: WOMAN, item: CHOCO, talks: true, few: true, stops: [{ ...table(0, -2.3), act: 'eat' }] },
  { kind: MAN, item: CHOCO, talks: true, few: true, stops: [{ ...table(0, 0.45), act: 'eat' }] },
  // Two older people at the third.
  { kind: ELDER, item: CHOCO, talks: true, stops: [{ ...table(2, 2.5), act: 'eat' }] },
  { kind: ELDER, item: CHOCO, talks: true, stops: [{ ...table(2, -2.4), act: 'eat' }] },
  // Hot chocolate at the second table, the mug back to its counter, and a waffle by the tree.
  {
    kind: WOMAN, few: true, wet: true, at: 0,
    stops: [
      { ...counter(0, 0.42), act: 'order', item: CHOCO }, via(520.35, -764.4), { ...table(1, -0.5), act: 'eat', s: 58 }, via(520.6, -764.6), { ...counter(0, 0.42), act: 'back', s: 3 },
      { ...counter(1, 0.5), act: 'order', item: WAFFLE }, via(520.5, -764.9), via(522.7, -764.66), { ...tree(525.9, -763.3), act: 'eat', s: 52 }, { ...bin(0, 1), act: 'bin', s: 2.6 },
    ],
  },
  // A mug at the third table, a look at the candles, and smoutebollen at that same table.
  {
    kind: MAN, wet: true, at: 35,
    stops: [
      { ...counter(0, 0.42), act: 'order', item: CHOCO }, via(520.4, -765.4), { ...table(2, -0.75), act: 'eat', s: 58 }, via(520.4, -765.4), { ...counter(0, 0.42), act: 'back', s: 3 },
      via(520.2, -765.6), { ...counter(3, 0.55), act: 'look', s: 14 }, { ...counter(2, 0.5), act: 'order', item: BOLLEN }, { ...table(2, -0.75), act: 'eat', s: 54 }, via(521.9, -766.8), via(523, -766.85), { ...bin(1, -1), act: 'bin', s: 2.6 },
      via(523, -766.85), via(520.4, -765.4),
    ],
  },
  // Two friends with smoutebollen, then with a waffle, where the square opens south of the tables.
  {
    kind: TEEN, at: 175, mate: 0.8,
    stops: [
      { ...counter(2, 0.1), act: 'order', item: BOLLEN }, via(520.4, -765), via(520.4, -762.2), { ...SOUTH, act: 'talk', s: 62 }, { ...bin(0, 1), act: 'bin', s: 2.6 },
      via(520.4, -762.2), { ...counter(1, -0.1), act: 'order', item: WAFFLE }, via(520.4, -762.2), { ...SOUTH, act: 'talk', s: 54 }, { ...bin(0, 1), act: 'bin', s: 2.6 }, via(520.4, -762.2), via(520.4, -765),
    ],
  },
  { kind: TEEN, with: 1, side: 0.8 },
  // Someone with a child: the baubles, a waffle each, the tree.
  {
    kind: WOMAN, guards: true, at: 17.5,
    stops: [
      { ...counter(3, -0.55), act: 'look', s: 34 }, via(520.3, -767.6), { ...counter(1, -0.3), act: 'order', item: WAFFLE }, via(520.6, -766.4), via(522.9, -766.95), via(523.9, -767), { ...table(1, 2.35), act: 'eat', s: 60 },
      { ...bin(1, -1), act: 'bin', s: 2.6 }, via(524.2, -766.95), { ...tree(525.6, -765.9), act: 'look', s: 24 }, via(524.2, -766.95), via(522.9, -766.95), via(520.6, -767.2),
    ],
  },
  { kind: CHILD, with: 1, side: 0.62 },
];

const far = (a, b) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));

/** A round's corners back to the first, and how long someone going at `pace` m/s stands at each: the longest a little longer, so that it takes ROUND_S. */
export function roundOf(m, pace) {
  const n = m.stops.length;
  const pts = [], pause = [];
  let s = 0;
  m.stops.forEach((p, i) => {
    pts.push(p.x, p.z);
    pause.push(p.act === 'order' ? ORDER.s : p.s);
    s += pause[i] + far(p, m.stops[(i + 1) % n]) / pace;
  });
  pts.push(m.stops[0].x, m.stops[0].z);
  pause[pause.indexOf(Math.max(...pause))] += ROUND_S - s;
  pause.push(0);
  return { pts, pause };
}

/**
 * What person `m` is about, `s` s after they came to stop `a`, where they stay `pause` s (then they are on their way to the
 * next), into `out`: `act`; `item` in hand (0 none), `left` of it (1 full to 0), and `bite`, how far they are in a sip or a
 * bite (0 to 1; -1: not now). Someone who stays has the same mug all day; `seed`: not everyone sips at once.
 */
export function marketDoing(m, a, s, pause, seed, out) {
  const stop = m.stops[a];
  out.act = m.stops.length > 1 && s > pause ? 'via' : stop.act;
  out.bite = -1;
  if (m.stops.length < 2) {
    const u = (s + (seed % 97) * 0.7) % (BITE.every * 1.9);
    out.item = m.item ?? 0;
    out.left = 0.6;
    if (out.item && u < BITE.s) out.bite = u / BITE.s;
    return out;
  }
  // What they were given last on the way here, and how long they have been at it.
  let item = 0, at = 0;
  for (let k = 0; k < m.stops.length; k++) {
    const i = (a - k + m.stops.length) % m.stops.length;
    const p = m.stops[i];
    if (p.act === 'order') {
      if (k || s >= ORDER.takes) item = p.item;
      break;
    }
    if ((p.act === 'bin' || p.act === 'back') && (k || s > pause * 0.55)) break;
    if (p.act === 'eat' || p.act === 'talk') at += k ? ROUND_S : Math.min(s, pause);
  }
  const n = TREATS[item]?.n ?? 0;
  const gone = Math.min(n, Math.floor(at / BITE.every));
  out.item = item;
  out.left = n ? 1 - gone / n : 1;
  const u = at - gone * BITE.every - (BITE.every - BITE.s);
  if (gone < n && u >= 0) out.bite = u / BITE.s;
  return out;
}
