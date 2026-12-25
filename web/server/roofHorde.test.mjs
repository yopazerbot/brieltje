// The zombies up on the roofs (Yoshi, 25 Dec 2026: "Make sure the zombies also climb up on the roofs"): the floors up there and
// the ways to them (shared/lofts.mjs, climbs.mjs, out of tools/roofwalk.mjs) on the grids the server plays on, and what
// the horde does with them (shared/zombies.mjs Horde.mount, ride, letGo, queue, fieldBig).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Game, ZOMBIE_NAVS } from './game.mjs';
import { ARENAS, arenaOf } from '../shared/arenas.mjs';
import { BIG, Horde, navBase, navOn, ZOMBIE } from '../shared/zombies.mjs';
import { CLIMB, climbTime, courseOf, onCourse, wayClimbs } from '../shared/climbs.mjs';
import { packLofts, unpackLofts } from '../shared/lofts.mjs';
import { Loot } from '../shared/loot.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const LOFTS = read('../shared/lofts.json').places, CLIMBS = read('../shared/climbs.json').places, WAYS = read('../shared/roofways.json');
// The bungalow plays on home's grid. Without web/.private/ (a cloud clone) home has other floors than the data was made for.
const HAVE_PRIVATE = existsSync(new URL('../.private/house_inside.json', import.meta.url));
const PLACES = ARENAS.map((a) => a.id).filter((id) => id !== 'bungalow' && (HAVE_PRIVATE || id !== 'house'));
const game = new Game({ session: () => null }, []);
const grids = new Map();
const grid = (id) => grids.get(id) ?? grids.set(id, game.zombieGround(arenaOf(id))).get(id);
const cm = (v) => Math.round(v * 100);
const DT = 50;

/** A horde on a place's grid with nobody in it yet, in a wave. */
function hordeAt(id, seed = 1) {
  const g = grid(id);
  let a = seed;
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const h = new Horde(g.nav, g.spots, { home: g.home, doors: g.doors, doorOpen: () => true, rand });
  h.start(0);
  Object.assign(h, { phase: 'wave', wave: 6, toSpawn: 1, bigs: 0, nextSpawn: Infinity });
  return h;
}
let made = 0;
function put(h, x, y, z, more = {}) {
  let at = null;
  for (let r = 0; r < 8 && !at; r++) for (let a = 0; a < 8 && !at; a++) {
    const px = x + r * Math.sin(a * 0.785), pz = z + r * Math.cos(a * 0.785), q = h.nav.seed(px, r ? h.nav.ground(px, pz) + 0.3 : y, pz);
    if (q && h.spots.some((s) => h.nav.region(s.node) === h.nav.region(q.node))) at = q;
  }
  const id = ++made;
  assert.ok(at, `a floor by ${x}, ${y}, ${z}`);
  h.zombies.set(id, { id, kind: 0, x: at.x, y: h.nav.y(at.node, at.x, at.z), z: at.z, node: at.node, yaw: 0, speed: 0, top: 1.2, hp: 50, max: 50, damage: 10, act: 'walk', actAt: 0, until: 0, struck: false, next: 0, downAt: 0, target: null, lunger: false, ...more });
  return h.zombies.get(id);
}
const player = (x, y, z, name = 'p') => ({ name, x, y, z, alive: true, fighter: true, safe: false });
function run(h, players, s, each = () => {}, from = 0) {
  const all = [];
  for (let now = from; now < from + s * 1000; now += DT) {
    const ev = h.tick(now, DT / 1000, typeof players === 'function' ? players(now) : players);
    all.push(...ev.map((e) => ({ ...e, now })));
    if (each(now, ev) === false) break;
  }
  return all;
}
/** The way called `id` in a grid: its number and what it is. */
const wayOf = (nav, id) => {
  const w = nav.ways.findIndex((q) => q.c.spec.id === id);
  assert.ok(w >= 0, `${id} is a way`);
  return { w, ...nav.ways[w], spec: nav.ways[w].c.spec };
};

test('every Zombies place has its roofs in the grid, made for its own edge, and every way starts and ends on a floor', () => {
  for (const id of PLACES) {
    const { nav } = grid(id), specs = CLIMBS[id];
    assert.ok(nav.nodes - nav.roof > 100, `${id}: ${nav.nodes - nav.roof} squares of roof`);
    const have = new Set(nav.ways.map((w) => w.c.spec.id));
    assert.deepEqual(specs.filter((s) => s.kind !== 'rope' && !have.has(s.id)).map((s) => s.id), [], `${id}: ways with no floor at an end`);
    assert.ok(!nav.ways.some((w) => w.c.spec.kind === 'rope'), 'a single rope is no way for them');
  }
});

test('the players\' ladders, scaffolds, bridges and ropes in it are the ones they have now (else run tools/roofwalk.mjs again)', () => {
  const mine = wayClimbs(WAYS), at = new Map(CLIMBS.church.map((c) => [c.id, c]));
  assert.ok(mine.length > 6);
  for (const c of mine) {
    const l = at.get(c.id);
    assert.ok(l, `${c.id} is in climbs.json`);
    for (const end of ['a', 'b']) c[end].forEach((v, i) => assert.ok(Math.abs(v - l[end][i]) < (i === 1 && c.kind !== 'bridge' && c.kind !== 'rope' ? 0.65 : 0.002), `${c.id} ${end}: ${l[end]}, now ${c[end]}`));
    assert.equal(c.line?.length, l.line?.length, `${c.id}'s line`);
    c.line?.forEach((p, n) => p.forEach((v, i) => assert.ok(Math.abs(v - l.line[n][i]) < 0.002, `${c.id}'s line: ${l.line[n]}, now ${p}`)));
  }
});

test('the floors go into lofts.json and come out as they were, to the centimetre', () => {
  const cells = [[3, 4, 1.234, 1, 0], [3, 5, 1.5, 1, 9], [3, 5, 4, 0, 0], [3, 7, 2, 1, 4], [4, 5, -0.4, 0, 1], [4, 6, -0.41, 0, 0]].map(([i, j, y, d, shut]) => ({ i, j, y, drawn: !!d, shut }));
  const l = unpackLofts(packLofts(cells, 10, 20));
  const out = [...l.I].map((i, q) => [i, l.J[q], cm(l.Y[q]), l.D[q], l.S[q]].join());
  assert.deepEqual(out.sort(), cells.map((c) => [c.i, c.j, cm(c.y), +c.drawn, c.shut].join()).sort());
  const said = [], was = console.error;
  console.error = (s) => said.push(s);
  try {
    const nav = navOn(navBase({ ...ZOMBIE_NAVS.optsOf(arenaOf('church')), lofts: { ...l, climbs: [] } }), []);
    assert.equal(nav.nodes, nav.roof, 'floors made for another edge are left out');
    assert.match(said.join(), /roofwalk/);
  } finally {
    console.error = was;
  }
});

/** How many ways up region `r` has that share nothing (`links`: [region, region] a way), at most two. */
function twoWays(r, root, links) {
  const used = new Int8Array(links.length);
  for (let found = 0; found < 2; found++) {
    const from = new Map([[r, null]]), queue = [r];
    for (let h = 0; h < queue.length && !from.has(root); h++) links.forEach(([a, b], i) => {
      for (const [p, to, dir] of [[a, b, 1], [b, a, -1]]) if (p === queue[h] && used[i] !== dir && !from.has(to)) from.set(to, [p, i, dir]), queue.push(to);
    });
    if (!from.has(root)) return found;
    for (let q = root; from.get(q); q = from.get(q)[0]) {
      const [, i, dir] = from.get(q);
      used[i] = used[i] === -dir ? 0 : dir;
    }
  }
  return 2;
}

test('no roof is a base: they get at every square a player can stand on up there, by two ways that share nothing and lie apart', (t) => {
  for (const id of PLACES) {
    const { nav, spots } = grid(id);
    const bare = navOn(navBase({ ...ZOMBIE_NAVS.optsOf(arenaOf(id)), lofts: { ...unpackLofts(LOFTS[id]), climbs: [] } }), []);
    assert.equal(bare.nodes, nav.nodes);
    // The ground most of them come out on.
    const out0 = new Map();
    for (const s of spots) out0.set(bare.region(s.node), (out0.get(bare.region(s.node)) ?? 0) + 1);
    const ground = [...out0].sort((a, b) => b[1] - a[1])[0][0];
    const reg = (k) => (bare.region(k) === ground ? 'ground' : bare.region(k));
    // Two ways between the same two roofs within a metre of each other are one.
    const list = [];
    for (const w of nav.ways) {
      const e = w.c.spec.e ?? w.c.spec.b, twin = list.some((o) => o.a === reg(w.a) && o.b === reg(w.b) && Math.hypot(o.e[0] - e[0], o.e[2] - e[2]) < 1);
      if (!twin) list.push({ a: reg(w.a), b: reg(w.b), e });
    }
    const links = list.map((l) => [l.a, l.b]), many = new Map(), horde = new Horde(nav, spots), sure = new Horde(bare, spots);
    const ledges = new Map(); // with one way only: squares by roof
    let out = 0, squares = 0;
    for (let k = nav.roof; k < nav.nodes; k++) {
      const p = { name: 'p', x: nav.px(k), y: nav.y(k), z: nav.pz(k) };
      if (p.y - nav.ground(p.x, p.z) < 1) continue;
      squares++;
      if (!horde.reachOf(p)?.ok) out++;
      const r = reg(k);
      if (!many.has(r)) many.set(r, r === 'ground' ? 2 : twoWays(r, 'ground', links));
      if (many.get(r) < 2 && !sure.reachOf(p)?.ok) ledges.set(r, (ledges.get(r) ?? 0) + 1);
    }
    const one = [...ledges.values()].reduce((n, v) => n + v, 0), widest = Math.max(0, ...ledges.values());
    t.diagnostic(`${id}: ${squares / 4} m2 of roof, ${out / 4} m2 out of reach, ${one / 4} m2 with one way only (ledges of ${widest / 4} m2 at most), ${nav.ways.length} ways`);
    assert.ok(out / 4 <= 0.5, `${id}: ${out / 4} m2 out of reach`); // a ledge on the church a foot wide
    assert.ok(widest <= 12 && one < squares * 0.01, `${id}: ${one / 4} m2 with one way only, ${widest / 4} m2 of it on one roof`);
  }
});

test('the short search for them (few houses, few roofs) finds everyone the whole one does, nearly always as near', () => {
  const empty = navOn(navBase(ZOMBIE_NAVS.optsOf(arenaOf('house'))), []), some = empty.spawnSpots()[0].node;
  for (const big of [false, true]) assert.equal(empty.distance(some, big), Infinity, 'before the first search nothing is in reach');
  let a = 5;
  const dice = (l) => l[Math.floor((a = (a * 16807) % 2147483647) / 2147483647 * l.length)];
  for (const id of PLACES) {
    const { nav, spots } = grid(id), count = new Map(), kinds = [[], [], [], []]; // squares outdoors, in houses, on roofs, on what only a climb leads to
    for (const s of spots) count.set(nav.region(s.node), (count.get(nav.region(s.node)) ?? 0) + 1);
    const main = [...count].sort((p, q) => q[1] - p[1])[0][0];
    for (let k = 0; k < nav.nodes; k++) if (nav.open(k) && nav.region(k) === main) kinds[k >= nav.roof ? 2 : nav.aloft(k) ? 3 : k >= nav.outdoor ? 1 : 0].push(k);
    const [ground, inside, roofs, high] = kinds, house = inside.length ? inside : ground, pile = high.length ? high : roofs;
    let all = 0, same = 0;
    for (let round = 0; round < 12; round++) {
      const from = [dice(roofs), dice(ground), dice(round % 4 === 3 ? house : ground), dice(round % 3 === 2 ? pile : ground)];
      const to = Array.from({ length: 45 }, (_, i) => dice(i % 4 === 0 ? roofs : i % 9 === 1 ? house : i % 9 === 2 ? pile : ground));
      nav.field(from, to);
      const whole = to.map((k) => nav.distance(k));
      nav.field(from, to, false, to.length);
      to.forEach((k, i) => {
        const d = nav.distance(k);
        assert.ok(whole[i] === Infinity || (d < Infinity && d >= whole[i]), `${id}: ${whole[i]} m by the whole search, ${d} by the short one`);
        all++;
        if (d === whole[i]) same++;
      });
    }
    assert.ok(same > all * 0.85, `${id}: ${same} of ${all} as near`);
    // The same with twelve in line at the climb one of them takes: the way round it, which can lead over other roofs. With somebody on a
    // garage's flat roof or on crates that is always the shortest there is.
    const busy = new Float32Array(nav.ways.length), starts = spots.filter((s) => !nav.aloft(s.node) && nav.region(s.node) === main).map((s) => s.node);
    let round = 0, lined = 0, near = 0;
    for (; round < 24; round++) {
      const flat = round % 2 === 1 && high.length > 0, k = dice(flat ? high : roofs), by = starts.filter((g) => Math.hypot(nav.px(g) - nav.px(k), nav.pz(g) - nav.pz(k)) < 40);
      if (!by.length) continue;
      let q = dice(by), w = -1;
      nav.measure();
      nav.field([k], [q], false, 1);
      for (let n = 0; q >= 0 && q !== k && w < 0 && n < 4000; n++) {
        w = nav.way(q)?.w ?? -1;
        q = nav.next(q);
      }
      if (w < 0) continue;
      busy.fill(0);
      busy[w] = 12 * nav.ways[w].each;
      nav.measure(busy);
      const foot = nav.ways[w].a;
      nav.field([k], [foot]);
      const whole = nav.distance(foot);
      nav.field([k], [foot], false, 1);
      const short = nav.distance(foot);
      assert.ok(short < Infinity || whole === Infinity, `${id}: a way round ${nav.ways[w].c.spec.id}`);
      if (flat) assert.equal(short, whole, `${id}: round ${nav.ways[w].c.spec.id} to the flat roof at ${nav.px(k)}, ${nav.pz(k)}`);
      lined++;
      if (short === whole) near++;
    }
    nav.measure();
    assert.ok(lined > 12 && near > lined * 0.8, `${id}: ${near} of ${lined} as near past a line`);
  }
});

test('a flat roof or a pile of crates in the houses\' own grid is found over a climb too, with everybody else on the ground', () => {
  for (const id of PLACES) {
    const { nav, spots } = grid(id), ground = spots.filter((s) => !nav.aloft(s.node)), pieces = new Map();
    for (let k = nav.outdoor; k < nav.roof; k++) if (nav.open(k) && nav.aloft(k) && nav.joined(k, ground[0].node)) pieces.set(nav.piece(k), k);
    for (const k of pieces.values()) {
      const off = (s) => Math.hypot(s.x - nav.px(k), s.z - nav.pz(k)), near = ground.reduce((a, b) => (off(b) < off(a) ? b : a)).node;
      nav.field([k], [near], false, 1);
      assert.ok(nav.distance(near) < Infinity, `${id}: a way to ${nav.px(k)}, ${nav.y(k)}, ${nav.pz(k)}`);
    }
  }
  // Somebody on the garage by the crates, three on the drive before it.
  const h = hordeAt('church'), way = wayOf(h.nav, 'garage'), [x, y, z] = way.head;
  const who = [[-2.2, 0.6], [-3, -0.4], [-2.6, 1.6]].map(([dx, dz]) => put(h, way.foot[0] + dx, h.nav.ground(way.foot[0] + dx, way.foot[2] + dz), way.foot[2] + dz));
  let by = new Set(), hit = Infinity;
  run(h, [player(x + 0.6, y, z)], 40, (now, ev) => {
    for (const q of who) if (q.on) by.add(h.nav.ways[q.on.w].c.spec.id);
    if (hit === Infinity && ev.some((e) => e.type === 'swipe')) hit = now;
  });
  assert.ok(hit < 25000, `the first swipe after ${hit / 1000} s`);
  assert.ok(by.has('garage'), `by the crates: ${[...by].join()}`);
});

test('a closed garden is no base: they come over the roof beside it, or the rule for a place out of reach goes off', () => {
  for (const id of PLACES) {
    const { nav, spots } = grid(id), count = new Map(), closed = new Map();
    for (const s of spots) count.set(nav.region(s.node), (count.get(nav.region(s.node)) ?? 0) + 1);
    const main = [...count].sort((a, b) => b[1] - a[1])[0][0], h = hordeAt(id);
    // Also with a place to come out in it: with the others elsewhere nobody ever comes out there.
    for (let k = 0; k < nav.outdoor; k++) if (nav.open(k) && nav.region(k) !== main) closed.set(nav.region(k), [...(closed.get(nav.region(k)) ?? []), k]);
    for (const l of closed.values()) {
      const k = l[l.length >> 1], p = player(nav.px(k), nav.y(k), nav.pz(k));
      if (l.length < 40 || nav.seed(p.x, p.y, p.z, (q) => nav.region(q) === main)) continue; // (a swipe reaches into a narrow one)
      assert.equal(h.reachOf(p).ok, false, `${id}: ${l.length / 4} m2 at ${p.x}, ${p.z}`);
      const far = spots.find((s) => nav.region(s.node) === main), q = player(far.x, nav.y(far.node), far.z, 'q');
      assert.ok(run(hordeAt(id), [p, q], 4).some((e) => e.type === 'perch' && e.name === 'p'), `${id}: a warning at ${p.x}, ${p.z}`);
    }
  }
  // The two behind the houses at the church: over a roof and down its gutter.
  const { nav, spots } = grid('church');
  for (const [x, z] of [[579.75, -739.75], [502.25, -757.25]]) {
    const k = nav.seed(x, nav.ground(x, z), z).node;
    assert.ok(nav.aloft(k) && nav.joined(k, spots.find((s) => !nav.aloft(s.node)).node), `a way into the garden at ${x}, ${z}`);
  }
});

test('nobody stays standing against the edge of a deck or a chimney on its way to a climb', (t) => {
  const { nav } = grid('church'), slow = [];
  let tried = 0;
  nav.ways.forEach((way, w) => {
    for (const up of [true, false]) {
      const [fx, fy, fz] = up ? way.foot : way.head, [tx, ty, tz] = up ? way.c.spec.b : way.c.spec.a;
      // The first square beside it on whose way there the straight line is shut.
      nav.field([up ? way.b : way.a]);
      let from = null;
      for (let r = 3; r < 12 && !from; r++) for (let q = 0; q < 16 && !from; q++) {
        const x = fx + (r / 4) * Math.sin(q * 0.3927), z = fz + (r / 4) * Math.cos(q * 0.3927), k = nav.locate(x, fy + 0.3, z);
        if (k < 0 || !nav.open(k) || nav.distance(k) === Infinity || Math.abs(nav.y(k, x, z) - fy) >= 1) continue;
        let on = null;
        for (let n = 0, c = k; c >= 0 && n < 7 && !on; n++) [on, c] = [nav.way(c), nav.next(c)];
        if (on?.w === w && on.up === up && nav.walk(k, x, z, fx, fz) < 0) from = [x, nav.y(k, x, z), z];
      }
      if (!from) continue;
      tried++;
      const h = hordeAt('church'), z = put(h, ...from);
      let on = Infinity;
      run(h, [player(tx, ty, tz)], 12, (now) => {
        if (z.on || z.act === 'attack' || Math.hypot(z.x - tx, z.y - ty, z.z - tz) < 1.6) on = now; // on it, or at them from below
        return on === Infinity;
      });
      if (on === Infinity) slow.push(`${way.c.spec.id} ${up ? 'up' : 'down'} from ${from.map((v) => v.toFixed(2)).join(', ')}, now at ${[z.x, z.y, z.z].map((v) => v.toFixed(2)).join(', ')}`);
    }
  });
  t.diagnostic(`${tried} ends of ways tried`);
  assert.ok(tried > 30, `${tried} tried`);
  assert.deepEqual(slow, []);
});

test('a way in time: no jump in it, hands over the edge long enough to hear and see, as long up as its pace says', () => {
  for (const [id, specs] of Object.entries(CLIMBS)) for (const spec of specs) {
    if (spec.kind === 'rope') continue;
    for (const up of [true, false]) {
      const c = courseOf(spec, up), o = {};
      let was = null, hang = 0;
      for (let s = 0; s <= c.time + 1e-6; s += 0.05) {
        onCourse(c, Math.min(s, c.time), o);
        if (was) assert.ok(Math.hypot(o.x - was.x, o.y - was.y, o.z - was.z) < 0.55, `${id} ${spec.id} ${up ? 'up' : 'down'}: ${JSON.stringify(was)} to ${JSON.stringify(o)}`);
        was = { ...o };
        if (o.phase === 'hang') hang += 0.05;
      }
      const [from, to] = up ? [spec.a, spec.b] : [spec.b, spec.a];
      onCourse(c, 0, o);
      assert.ok(Math.hypot(o.x - from[0], o.z - from[2]) < 0.05, `${id} ${spec.id} starts where it stands`);
      onCourse(c, c.time, o);
      assert.ok(Math.hypot(o.x - to[0], o.y - to[1], o.z - to[2]) < 0.05, `${id} ${spec.id} ends where it stands`);
      if (up && spec.kind === 'gutter') assert.ok(hang >= CLIMB.hold - 0.1, `${id} ${spec.id}: its hands lie on the edge ${hang.toFixed(2)} s`);
      assert.ok(climbTime(spec) < (spec.kind === 'bridge' ? 35 : 15), `${id} ${spec.id}: ${climbTime(spec).toFixed(1)} s`);
    }
  }
});

test('up the long house\'s ladder after a player on its roof: hand over hand, one at a time a good way apart, and on to them', () => {
  const h = hordeAt('church'), { nav } = h, { w, spec, b } = wayOf(nav, 'long');
  const on = player(spec.b[0], nav.y(b), spec.b[2]);
  const three = [0, 1, 2].map((i) => put(h, spec.a[0] + 0.4 * i, spec.a[1] + 0.2, spec.a[2] + 0.5 + 0.7 * i));
  let high = 0, near = Infinity, both = 0;
  const saw = new Set();
  const ev = run(h, [on], 60, () => {
    const l = three.filter((z) => z.on);
    for (const z of l) saw.add(z.on.phase), high = Math.max(high, z.y);
    if (l.length > 1) both++;
    for (const p of l) for (const q of l) if (p !== q && p.on.w === q.on.w && p.on.phase === 'climb' && q.on.phase === 'climb') near = Math.min(near, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
    return !three.every((z) => !z.on && z.y > spec.b[1] - 1);
  });
  assert.ok(saw.has('climb') && saw.has('haul'), [...saw].join());
  assert.ok(three.every((z) => z.y > spec.b[1] - 1), 'all three are up');
  assert.ok(near > 0.8, `never nearer than ${near.toFixed(2)} m on it`);
  assert.ok(both > 0 || h.busy, 'more than one on it at a time, or another way');
  assert.ok(ev.some((e) => e.type === 'swipe') || run(h, [on], 20, (n, e) => !e.some((q) => q.type === 'swipe'), 60000).some((e) => e.type === 'swipe'), 'and get at them');
});

/** Up way `w` from its foot after `on`: the seconds in all, and those its hands lie over the edge. */
function upWay(h, { w, c }, on = []) {
  const z = put(h, c.spec.a[0], c.spec.a[1] + 0.2, c.spec.a[2]);
  h.mount(z, { w, up: true }, on);
  let t = 0, hang = 0;
  for (; z.on && t < 30; t += DT / 1000) {
    h.ride(z, t * 1000, DT / 1000, [], []);
    if (z.on?.phase === 'hang') hang += DT / 1000;
  }
  const up = !z.on && Math.abs(z.y - c.spec.b[1]) < 0.45;
  h.zombies.delete(z.id);
  return { t, hang, up };
}

test('a gutter: heard and seen a second and a half before one stands on the roof, wherever the player up there is', () => {
  for (const id of PLACES) {
    const h = hordeAt(id), { nav } = h;
    const ways = nav.ways.map((q, w) => ({ ...q, w })).filter((q) => q.c.spec.kind === 'gutter' && q.c.spec.e[1] - q.c.spec.a[1] > CLIMB.low);
    for (const way of ways.slice(0, 6)) {
      const { t, hang, up } = upWay(h, way);
      assert.ok(up, `${id} ${way.c.spec.id}: up after ${t.toFixed(1)} s`);
      assert.ok(hang >= 1.4, `${id} ${way.c.spec.id}: hands over the edge ${hang.toFixed(2)} s`);
    }
  }
});

test('over a low edge one is up at once, but not beside a player up there: then its hands lie there as long', () => {
  let n = 0;
  for (const id of PLACES) {
    const h = hordeAt(id), { nav } = h;
    const ways = nav.ways.map((q, w) => ({ ...q, w })).filter(({ c: { spec: q } }) => q.e && !q.line && q.e[1] - q.a[1] <= CLIMB.low);
    for (const way of ways.slice(0, 6)) {
      const [x, y, z] = way.c.spec.b;
      const far = upWay(h, way, [player(x + ZOMBIE.mountNear + 3, y, z)]), near = upWay(h, way, [player(x + 2, y, z)]);
      assert.ok(far.up && near.up, `${id} ${way.c.spec.id}: up`);
      assert.ok(far.hang < 0.6, `${id} ${way.c.spec.id}: up at once, hands there ${far.hang.toFixed(2)} s`);
      assert.ok(near.hang >= 1.4, `${id} ${way.c.spec.id}: beside a player its hands lie there ${near.hang.toFixed(2)} s`);
      n++;
    }
  }
  assert.ok(n > 6, `${n} low edges tried`);
});

test('shot on a ladder it lets go and falls straight down; then it gets up again, or stays down when that was its last', () => {
  for (const last of [false, true]) for (const high of [false, true]) {
    const h = hordeAt('church'), { nav } = h, { w, spec, a, b } = wayOf(nav, 'long');
    const z = put(h, spec.a[0], spec.a[1] + 0.2, spec.a[2]);
    const on = player(spec.b[0], nav.y(b), spec.b[2]);
    h.mount(z, { w, up: true });
    let now = 0;
    run(h, [on], 20, (n) => ((now = n), !(z.on && (high ? z.y > spec.e[1] - 0.2 : z.y > spec.a[1] + 1.7))));
    assert.ok(z.on, high ? 'half over the edge' : 'halfway up');
    if (high) {
      // Its arms are over the edge: it holds on, or stays lying there.
      h.hit(z.id, last ? 99 : 20, 'p', now);
      run(h, [on], 6, () => true, now + DT);
      if (last) assert.ok(z.act === 'down' && z.y > spec.a[1] + 2.5, 'it stays lying there');
      else assert.ok(!z.on && z.y > spec.b[1] - 1.2 && h.nav.step(z.node, z.x, z.z) >= 0, 'over it all the same');
      continue;
    }
    const top = z.y, x = z.x, zz = z.z;
    assert.equal(h.hit(z.id, last ? 99 : 20, 'p', now), last ? 'down' : 'hurt');
    assert.equal(z.on, null);
    assert.equal(h.riders[w].length, 0, 'the ladder is free again');
    const t0 = now;
    let landed = 0, off = 0, up = 0;
    run(h, [on], 4, (n) => {
      off = Math.max(off, Math.hypot(z.x - x, z.z - zz));
      if (!landed && z.y < spec.a[1] + 0.25) landed = n - t0;
      if (!last && !up && z.act === 'walk') up = n - t0;
    }, now + DT);
    const free = Math.sqrt((2 * (top - spec.a[1])) / 9.81) * 1000;
    assert.ok(Math.abs(landed - free) < 260, `down after ${landed} ms, as anything falls: ${free.toFixed(0)} ms`);
    assert.ok(off < 1.1 || up, `beside the foot: ${off.toFixed(2)} m off`);
    if (last) assert.equal(z.act, 'down');
    else assert.ok(up > landed + 300, `it lies a moment and gets up: down after ${landed} ms, up after ${up} ms`);
  }
});

test('what one beaten on a ladder leaves lies on the ground below; a big one\'s stakes and turret lie on the slope of its roof', () => {
  const h = hordeAt('church'), { nav } = h, { w, spec } = wayOf(nav, 'long'), loot = new Loot(nav, () => 0);
  const z = put(h, spec.a[0], spec.a[1] + 0.2, spec.a[2]);
  h.mount(z, { w, up: true });
  let now = 0;
  run(h, [player(...spec.b)], 20, (n) => ((now = n), !(z.on && z.y > spec.a[1] + 1.7)));
  const high = z.y;
  h.hit(z.id, 999, 'p', now);
  const [item] = loot.drop(z, now);
  assert.ok(item && high - item.y > 1.5 && Math.abs(item.y - nav.ground(item.x, item.z)) < 0.3, `${(high - item.y).toFixed(2)} m under it`);
  let n = 0;
  for (let k = nav.roof; k < nav.nodes && n < 60; k += 97) {
    const big = put(h, nav.px(k), nav.y(k) + 0.1, nav.pz(k), { kind: BIG });
    h.hit(big.id, 9999, 'p', now);
    for (const i of loot.drop(big, now)) {
      const q = nav.locate(i.x, i.y + 0.3, i.z, 0.3);
      if (q >= nav.roof && Math.abs(nav.y(q, i.x, i.z) - i.y) < 1) assert.ok(Math.abs(nav.y(q, i.x, i.z) - i.y) < 0.02, `${i.kind} ${(i.y - nav.y(q, i.x, i.z)).toFixed(2)} m over the roof`), n++;
    }
    h.zombies.delete(big.id);
  }
  assert.ok(n >= 30, `${n} tried`);
});

test('nobody hangs on a rope for long, and a ladder is no base: they come after one there', () => {
  const h = hordeAt('church'), { nav } = h;
  const rope = CLIMBS.church.find((c) => c.kind === 'rope'), mid = (p, q, k) => p.map((v, i) => v + (q[i] - v) * k);
  const line = rope.line ?? [rope.a, rope.b], i = line.length >> 1;
  const onRope = player(...mid(line[i - 1], line[i], 0.5));
  const s = h.reachOf(onRope);
  assert.ok(s && !s.ok && s.rope, 'on a single rope: out of their reach');
  put(h, WAYS.ladders[0].foot[0] + 3, WAYS.ladders[0].foot[1] + 0.3, WAYS.ladders[0].foot[2] + 3);
  const ev = run(h, [onRope], (ZOMBIE.ropeWarn + ZOMBIE.perchMs) / 1000 + 2, (n, e) => !e.some((q) => q.type === 'perchOut'));
  assert.ok(ev.some((e) => e.type === 'perch') && ev.some((e) => e.type === 'perchOut'), 'warned, and out of the wave when they stay');
  const { spec } = wayOf(nav, 'long'), half = player(...mid(spec.line[0], spec.line.at(-1), 0.5));
  assert.equal(h.reachOf(half)?.ok, true, 'on a ladder: in their reach');
});

test('where a big one fits on no way up it waits below, near where they come down; over a low edge it climbs', () => {
  const { nav, spots } = grid('church'), main = new Set(spots.map((s) => nav.region(s.node, true)));
  // The highest roof the big ones have no way to, and the largest they have one to.
  const up = (k) => nav.y(k) - nav.ground(nav.px(k), nav.pz(k));
  const lone = new Map(), low = [];
  for (let k = nav.roof; k < nav.nodes; k++) {
    if (up(k) < 3) continue;
    if (main.has(nav.region(k, true))) low.push(k);
    else lone.set(nav.region(k, true), [...(lone.get(nav.region(k, true)) ?? []), k]);
  }
  const alone = [...lone.values()].sort((p, q) => q.length - p.length)[0];
  assert.ok(alone?.length > 20 && low.length > 100, `${alone?.length} squares they can't get to, ${low.length} they can`);
  const send = (k) => {
    const h = hordeAt('church'), on = player(nav.px(k), nav.y(k), nav.pz(k)), z = put(h, on.x + 6, nav.ground(on.x + 6, on.z + 6) + 0.3, on.z + 6, { kind: BIG, hp: 900, max: 900, top: 1, damage: 30 });
    let still = 0, was = { ...z };
    const ev = run(h, [on], 160, (now, e) => {
      still = Math.hypot(z.x - was.x, z.z - was.z) < 0.02 ? still + DT : 0;
      was = { ...z };
      return !e.some((q) => q.type === 'swipe' && q.id === z.id) && still < 6000;
    });
    return { on, z, got: ev.some((e) => e.type === 'swipe' && e.id === z.id), still };
  };
  const a = send(alone[alone.length >> 1]);
  assert.ok(!a.got && a.still >= 6000 && a.z.speed < 0.2, 'it stands still');
  assert.ok(a.z.y < a.on.y - 1.5, 'below');
  assert.ok(Math.min(...nav.ways.flatMap((q) => [q.c.spec.a, q.c.spec.b]).map((p) => Math.hypot(p[0] - a.z.x, p[2] - a.z.z))) < 3, 'by the foot of a way');
  const b = send(low[low.length >> 1]);
  assert.ok(b.got, `over what it fits on it gets at them (it ended at ${b.z.x.toFixed(1)}, ${b.z.y.toFixed(1)}, ${b.z.z.toFixed(1)}, they stood at ${b.on.x}, ${b.on.y.toFixed(1)}, ${b.on.z})`);
  for (const q of nav.ways) if (q.c.big && q.c.spec.e) assert.ok(q.c.spec.e[1] - q.c.spec.a[1] <= 3.25, `${q.c.spec.id}: a big one gets over`);
});

test('a crowd below one roof takes more than one way up it', () => {
  // Below the long house's ladder, and before the crates that lead to the garage's roof. (Of those there only one at a time gets on, as
  // the first one's gutter above them has to be free: the line before them goes no faster than that.)
  for (const [id, dx, dz, least] of [['long', 0, 1.5, 80], ['garage', -4, -0.4, 60]]) {
    const h = hordeAt('church'), { nav } = h, { spec, a, b, foot } = wayOf(nav, id);
    const on = id === 'long' ? player(spec.b[0], nav.y(b), spec.b[2]) : player(spec.b[0] + 3.8, nav.y(b), spec.b[2] - 1.4);
    if (id === 'garage') {
      const onto = nav.ways.filter((q) => nav.piece(q.b) === nav.piece(a));
      assert.ok(onto.length && onto.every((q) => q.each >= wayOf(nav, id).each - 1e-6), `onto the crates: ${onto.map((q) => q.each)} s each`);
    }
    for (let i = 0; i < 16; i++) {
      const x = foot[0] + dx + (i % 4) * 0.8 * (dx ? -1 : 1), z = foot[2] + dz + Math.floor(i / 4) * 0.8;
      put(h, x, id === 'long' ? spec.a[1] + 0.3 : nav.ground(x, z), z);
    }
    const ways = new Set(), mount = h.mount.bind(h);
    h.mount = (z, c) => (c.up && nav.y(nav.ways[c.w].b) > spec.b[1] - 1.5 && ways.add(c.w), mount(z, c));
    let last = 0;
    run(h, [on], 90, (n) => ((last = n), [...h.zombies.values()].some((z) => z.on || z.y < spec.b[1] - 1.5)));
    assert.ok(ways.size >= 2, `${id}: ${ways.size} ways`);
    assert.ok(last < least * 1000, `${id}: all sixteen up within ${(last / 1000).toFixed(0)} s`);
  }
});

test('a player on the roofs is got at, wherever they stand: a wave sent at eight of them, spread over the place', (t) => {
  const { nav, spots, home, doors, doorOpen } = grid('church');
  const floors = [];
  for (let k = nav.outdoor; k < nav.nodes; k++) if (nav.open(k) && nav.aloft(k) && nav.joined(k, spots[spots.length >> 1].node) && nav.y(k) - nav.ground(nav.px(k), nav.pz(k)) > 2.2) floors.push(k);
  const times = [];
  for (let i = 0; i < 8; i++) {
    const k = floors[Math.floor(((i + 0.5) / 8) * floors.length)], p = player(nav.px(k), nav.y(k), nav.pz(k));
    const h = new Horde(nav, spots, { home, doors, doorOpen, rand: () => 0.37 + 0.07 * (i % 7) });
    h.start(0);
    h.selectWave(0, 6, 1);
    let hit = Infinity;
    run(h, [p], 90, (now, ev) => (ev.some((e) => e.type === 'swipe') ? ((hit = now), false) : true));
    times.push(hit / 1000);
  }
  t.diagnostic(`the first swipe after ${times.map((v) => v.toFixed(0)).join(', ')} s`);
  assert.ok(times.every((v) => v < 90), times.join());
  assert.ok(ZOMBIE.perchMs > 0);
});
