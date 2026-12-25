// The village church, shared by the page and the server: its blocks for walking into (tools/church_access.py writes
// church.json, heights above the model's own ground), with its inside open since 24 Dec 2026 (Yoshi: "And make the church
// interior move the heli staircase"): the nave, the transept, the choir, two sacristies, the organ loft, and in the tower
// the stairs past the clock's works and the bells to the roof walk and the helicopters' deck.
//
// Public, as the two cafés (shared/keet.mjs, shared/sparrenhof.mjs): no home's, no code. Its door ids start with
// `church-`, so none of them can be taken for a home's (shared/homes.mjs). None of its windows break.

/** One of the church's doors: `church-` and a short name */
export const CHURCH_DOOR = /^church-[a-z0-9]{1,12}$/;
/** m over the floor: how high a room counts as that room (under the vaults), and a low one (the porch, the sacristies) */
const HIGH = 9.6, LOWER = 2.7;

/**
 * The church placed on the ground (`ground`: the game's height at its origin). `prisms`: its walls, roofs, floors, stairs
 * and furniture; `seasonal`: what stands there at Christmas only (the crib, the trees); `doors` as world/doors.ts takes
 * them; `rooms`: each floor's outline with its name, height and how high it counts; `contains(x, z)`: whether one is
 * inside its walls on the plan; `fill`: the inside as solid blocks, for what is put down out of doors (a parked car, a
 * bike) and until the page has its inside; `sight`: the plain walls nobody looks past, each closed from the ground to its
 * top, the doorways left out (the tower's end under its first opening); `sun`: boxes that keep the sun out of its rooms,
 * with its real openings, for the page's shadow maps. Throws when a door id is not one of its own.
 */
export function makeChurch(data, ground) {
  const [ox, oz] = data.origin;
  const c = Math.cos(data.yaw), s = Math.sin(data.yaw);
  const point = ([x, north, y = 0]) => ({ x: ox+c*x-s*north, z: oz-s*x-c*north, y: ground+y });
  const flat = (q) => { const p = point(q); return [p.x, p.z]; };
  const place = (p) => ({ ...p, y0: p.y0+ground, y1: p.y1+ground, p: p.p.map((r) => r.map(flat)) });
  const inside = (data.inside ?? []).map(place);
  const prisms = [...data.body, ...data.visible].map(place).concat(inside.filter((p) => !p.season));
  const [x0, z0, x1, z1] = data.area;
  const corners = [[x0,z0],[x0,z1],[x1,z0],[x1,z1]].map(point);
  const area = { minX: Math.min(...corners.map((p) => p.x)), maxX: Math.max(...corners.map((p) => p.x)),
    minZ: Math.min(...corners.map((p) => p.z)), maxZ: Math.max(...corners.map((p) => p.z)) };
  // The landing deck's middle and the way a machine parked there faces (across the church's axis, nose to the square).
  const padYaw = Math.atan2(Math.sin(data.yaw - Math.PI), Math.cos(data.yaw - Math.PI));
  const doors = (data.doors ?? []).map((d) => {
    if (typeof d.id !== 'string' || !CHURCH_DOOR.test(d.id)) throw new Error(`the church has a door that is not one of its own: ${d.id}`);
    return { ...d, open: !!d.open, y0: d.y0 + ground, y1: d.y1 + ground, panels: d.panels.map((p) => ({ ...p, a: flat(p.a), b: flat(p.b) })) };
  });
  const box = ([u0, u1, n0, n1]) => [[u0, n0], [u1, n0], [u1, n1], [u0, n1]].map(flat);
  const low = new Set(['church-porch', 'church-tower', 'church-sacristy']);
  const rooms = (data.floors ?? []).map((r) => ({ name: r.n, y: r.y + ground, top: r.y + ground + (low.has(r.n) ? LOWER : HIGH), p: box(r.r) }));
  // Whether a point lies in one of the inside's rectangles, asked for often (light, sound, rain): in the church's own axes.
  const outlines = data.outlines ?? [];
  const contains = (x, z) => {
    const dx = x - ox, dz = z - oz;
    const u = c * dx - s * dz, n = -s * dx - c * dz;
    return outlines.some(([u0, u1, n0, n1]) => u >= u0 && u <= u1 && n >= n0 && n <= n1);
  };
  const a = data.anchors;
  const plain = ([u0, u1, n0, n1, from, to]) => ({ m: 'brick', y0: ground + from, y1: ground + to, p: [box([u0, u1, n0, n1])] });
  return { prisms, seasonal: inside.filter((p) => p.season), area, point, contains, doors, doorIds: new Set(doors.map((d) => d.id)), rooms,
    floor: ground + (data.floors?.[0]?.y ?? 0),
    fill: outlines.map((r) => ({ m: 'brick', y0: ground - 1, y1: ground + 7, p: [box(r)] })),
    sight: (data.sight ?? []).map(([u0, u1, n0, n1, top]) => plain([u0, u1, n0, n1, -1, top])), sun: (data.sun ?? []).map(plain),
    anchors: { entry: point(a.entry), roof: point(a.roof), stairs: a.stairs.map(point), pad: point(a.pad), padYaw,
      ...Object.fromEntries(['nave', 'altar', 'loft', 'bells', 'stand', 'rope'].filter((k) => a[k]).map((k) => [k, point(a[k])])) } };
}

/** The solid open-data church is replaced as a whole, for walking, shots and zombie navigation. */
export function churchPrisms(prisms, church) {
  return [...prisms.filter((p) => p.lm !== 'church'), ...church.prisms];
}
