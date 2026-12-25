// The walls a claimed hit is weighed against (server/hitCheck.mjs), as a page has them: the blocks the server walks and
// places cars on (game.mjs SOLID_PRISMS), with the walked-into houses opened as the page opens them.
//
// - The café at the church (shared/keet.mjs): its plain block goes and its own walls come in, for everyone (keetPrisms,
//   as the zombies' grid there does). Its open door is a gap in them.
// - The walk-in homes (world/walkIn.ts): once a page has the home's inside, the village's plain block of the house
//   (a standing block whose middle lies in the shell's outline) goes and the inside's walls come in; the roof slabs of
//   the brick house, the friends' house and home 6 (their shells' solids from ROOF_SLABS over the floor) stay. The friends' house
//   has no block in the village: its shell's lump is in `solid` (game.mjs ALONE_SOLIDS) and goes the same way. Without
//   the inside on this server nobody walks in (the home stays locked), and the plain block stays, as on every page.
// - The Christmas market's chalets (MARKET_PRISMS), only while they stand: game.mjs hitCheck asks for them apart.
import { CHALET, chaletRing, CHALETS } from '../shared/christmasMarket.mjs';
import { keetPrisms } from '../shared/keet.mjs';

/** m over the floor from which a shell's solids are its roofs' slabs (world/walkIn.ts ROOF_SLABS) */
const ROOF_SLABS = 3.3;

const middle = (r) => [r.reduce((t, q) => t + q[0], 0) / r.length, r.reduce((t, q) => t + q[1], 0) / r.length];

/** Whether (x, z) lies inside the ring. */
function inside(x, z, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/**
 * One walk-in home's blocks in the world, in place of its plain block: `shell` its public shell (frame, outline, solids),
 * `pack` its inside (prisms in the house's own frame), or null. Returns `prisms` with the swap made.
 */
export function walkInPrisms(prisms, shell, pack) {
  if (!pack?.prisms?.length) return prisms;
  const { o, a, floor } = shell.frame;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const toWorld = ([x, z]) => [o[0] + x * c + z * s, o[1] - x * s + z * c]; // world/walkIn.ts loadWalkIn's toWorld
  const world = (b, m) => ({ m, y0: b.y0 + floor, y1: b.y1 + floor, p: b.p.map((r) => r.map(toWorld)) });
  const theirs = (p) => {
    const [x, z] = middle(p.p[0]);
    return p.d === undefined && inside(x, z, shell.outline);
  };
  const walls = pack.prisms.filter((b) => b.s !== 0).map((b) => world(b, b.m === 'glassfix' ? 'glass' : b.m));
  const roofs = (shell.solids ?? []).filter((b) => b.y0 >= floor + ROOF_SLABS).map((b) => ({ m: 'nb_red', y0: b.y0, y1: b.y1, p: b.p }));
  return [...prisms.filter((p) => !theirs(p)), ...walls, ...roofs];
}

/**
 * The Christmas market's chalets as walls: boards at the back and the sides up to the eaves, so whatever comes in by the
 * open front or goes out by it meets one of them (src/world/christmasMarket.ts `shots`, what a page's own shot meets).
 * Each its walls' outline without the counter, up to just under the eaves: never more than on a page. The standing
 * tables are left out: beside one or over it some of a body always shows.
 */
export const MARKET_PRISMS = CHALETS.map((c) => {
  const [a, b, ...back] = chaletRing(c);
  const wall = ([x, z]) => [x - Math.sin(c.face) * CHALET.counter, z - Math.cos(c.face) * CHALET.counter];
  return { m: 'cladding', d: 1, y0: -0.3, y1: 2.3, p: [[wall(a), wall(b), ...back]] };
});

/**
 * The sight list: `solid` (game.mjs SOLID_PRISMS) with the café (`keet`, shared/keet.mjs makeKeet) and the walk-in homes
 * (`walkIns`: [{ shell, pack }]) as the page has them.
 */
export function sightPrisms(solid, keet, walkIns) {
  let out = keetPrisms(solid, keet);
  for (const { shell, pack } of walkIns) out = walkInPrisms(out, shell, pack);
  return out;
}
