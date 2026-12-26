// The hall "Veerleheem" beside the school (Yoshi, 26 Dec 2026: "Veerleheem is here next to the school. can we make a lanparty
// happen there?"): the front of the school's long block, everyone walks in, without a code, as into the cafés. Its inside is our
// own design (tools/lan_hall_plan.py: nothing of the real one is published). Its data is public (tools/lan_hall.py writes
// lan_hall.json) and read the same on the page and on the server. It is no home: it is in no list of shared/homes.mjs, its door ids
// start with `veer-` and belong to no home, its panes have numbers of their own.
//
// The school grounds are a team's base and free of shooting: in Zombies and in every game of two teams the hall's outer doors are
// shut (server/game.mjs, main.ts), and its panes never break: their numbers lie over the server's limit (shared/homes.mjs
// PANE_LIMIT), so it refuses them all.
import { makeCafe } from './sparrenhof.mjs';

/** Its pane numbers: its windows from `glass` (lan_hall.json's `panes`, in order), its doors' glass from `doorGlass`. All over PANE_LIMIT. */
export const HALL_PANES = { glass: 15000, doorGlass: 15500, size: 500 };
/** One of its doors' id: `veer-` and a short name */
export const HALL_DOOR = /^veer-[a-z0-9]{1,12}$/;
/** What marks its blocks (`lm`), the name of its files too */
export const HALL = 'lan_hall';
/** What marks its piers, posts and roof's edge out of doors: solid at any time, also where the hall itself stays a plain block. */
export const HALL_OUT = 'lan_hall_out';

/** m over the floor: all its openings are lower, and a wall that is higher goes on up to the eaves */
const ROOM_HIGH = 3.3;
/**
 * The hall in the world, as shared/sparrenhof.mjs makeCafe gives one; `ground`: the game's height of the ground at its origin.
 * `sight`: what nobody looks past (web/src/world/hidden.ts `building`): its plain `walls`, each closed from the ground to its top; and
 * all round (`ring`), from over the openings (`heads`: how high they go in the side that ends in each corner) up to its `top`.
 */
export function makeLanHall(data, ground) {
  const hall = makeCafe(data, ground, null, { name: 'the hall', lm: HALL, panes: HALL_PANES, door: HALL_DOOR });
  const middle = (ring) => [0, 1].map((k) => ring.reduce((t, q) => t + q[k], 0) / ring.length);
  const outdoors = hall.prisms.filter((p) => !data.outlines.some((ring) => inside(ring, ...middle(p.p[0]))));
  // Its walls between and under the openings, and all that lies behind the hall. Over every wall lies the slab on the rooms' ceilings.
  const plain = hall.prisms.filter((p) => !outdoors.includes(p) && p.m === 'nb_white');
  const walls = plain.filter((p) => p.y0 < hall.floor && p.y1 > hall.floor + 0.5);
  const top = Math.max(...walls.map((p) => p.y1));
  const over = plain.filter((p) => p.y0 > hall.floor + 1.5 && p.y0 < hall.floor + ROOM_HIGH);
  const [ring] = data.outlines;
  const heads = ring.map((q, i) => over.reduce((h, p) => (off([ring.at(i - 1), q], ...middle(p.p[0])) < 0.3 ? Math.max(h, p.y0) : h), hall.floor));
  const sight = { ring, heads, top, walls: walls.map((p) => (p.y1 > hall.floor + ROOM_HIGH ? { ...p, y1: top } : p)) };
  return { ...hall, sight, outdoors: outdoors.map((p) => ({ ...p, lm: HALL_OUT })), outer: hall.doors.filter((d) => d.panels.some((p) => p.outside)).map((d) => d.id), gate: data.gate };
}

const inside = (ring, x, z) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
/** How far (x, z) lies from the outline `ring`. */
const off = (ring, x, z) => Math.min(...ring.map(([xi, zi], i) => {
  const [xj, zj] = ring[(i + 1) % ring.length];
  const dx = xj - xi, dz = zj - zi;
  const t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(xi + dx * t - x, zi + dz * t - z);
}));
/** m: the open data's roof slab sticks out so far past its walls */
const SLACK = 0.25;

/** Whether the hall's own blocks stand in for this one: the open data's block of the building and the slab on it (no paving, no fence). */
export function hallReplaces(p, hall) {
  return p.lm !== HALL && p.lm !== HALL_OUT && p.d === undefined && hall.outlines.some((ring) => p.p[0].every(([x, z]) => inside(ring, x, z) || off(ring, x, z) <= SLACK));
}

/** The garden's mesh fence that ran across the lane beside the hall, ending at its open gate now (lan_hall.json `gate`). */
const gated = (p, hall) => {
  const { ends: [a, b], p: ring } = hall.gate;
  const at = ([x, z]) => p.p[0].some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.15);
  return p.m === 'fence' && p.d !== undefined && at(a) && at(b) ? { ...p, p: ring } : p;
};

/** The village's blocks with the hall open: its own in place of the open data's block of the building, the lane's gate open. */
export function hallPrisms(prisms, hall) {
  return [...prisms.filter((p) => p.lm !== HALL && p.lm !== HALL_OUT && !hallReplaces(p, hall)).map((p) => gated(p, hall)), ...hall.prisms];
}

/**
 * The village's blocks with the hall shut: the building one solid block as the open data has it, what stands before it (its piers,
 * its posts) with it, the lane's gate open. What a Zombies game's grid takes, and the server for where things and players may be put
 * and what stops a shot: in those games its doors are shut, and at any other time nobody fights there.
 */
export function hallShutPrisms(prisms, hall) {
  return [...prisms.filter((p) => p.lm !== HALL && p.lm !== HALL_OUT).map((p) => gated(p, hall)), ...hall.outdoors];
}

/** Whether the hall's outer door `id` stays shut in the game that is on: `kind` of server/modes.mjs (also when its result shows). */
export const hallShutIn = (kind) => kind === 'zombies' || kind === 'teams' || kind === 'flag';
