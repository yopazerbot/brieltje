import type { Opening, Prism, RoofSpec, Surroundings } from './houseData';
import type { HouseIndex } from './houseIndex';
import { BlockGrid, inside, isBrick, stable, type Houses } from './houseKeys';
import { area, planReveals, type Downpipe, type GroundAt } from './housePlan';

/**
 * Windows on the walls the open data left bare. It tells where a house stands and how high, and its street side got
 * windows and a door; but some 13 km of side walls, back rooms, barns and sheds that stand free showed one sheet of
 * brick. Here each gets what such a wall has: a house's side wall one or two small windows and now and then one
 * upstairs, a back room one, a barn or a workshop a row of low wide ones high in the wall. Some stay bare, as they do.
 *
 * Made up, fixed by where the wall stands (stable): no real house's windows. Computers only (main.ts fetches this after
 * the gardens are planned, which go by the data's own openings): a phone never loads it and keeps the bare walls. They
 * are openings as the data's: set back in a hole in the wall, with their house's sill and lintel, and the sashes near the eye.
 */

type Pt = [number, number];

/** The shortest wall that gets one (m), and how far a window stays from the wall's ends. */
const LEAST = 3.4;
const CORNER = 0.75;
/** Nothing may stand this far in front of a window (m), looked at in these steps. */
const FREE = [0.3, 1, 1.9];
/** A block this big (m²) without a window of its own is a barn or a workshop. */
const BARN = 70;
/** Shares of the walls left bare: of the short ones; a long one hardly ever is. */
const BARE = { home: 0.28, room: 0.4, barn: 0.12 };

const near = (o: Opening): Pt => [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];

/** The windows to add, by the wall block they are in. `roofs`: as drawn; `pipes`: the flat roofs' downpipes. */
export function planWallWindows(prisms: Prism[], openings: Opening[], roofs: RoofSpec[], houses: Houses, pipes: Iterable<Downpipe>, groundAt: GroundAt): Map<Prism, Opening[]> {
  // What there is already: the openings by their block and their house, and round a point.
  const of = new Map<Prism, Opening[]>();
  const frames = new Map<number, string>();
  const there = new BlockGrid();
  for (const o of openings) {
    const [x, z] = near(o);
    const l = Math.hypot(o.n[0], o.n[1]) || 1;
    const hit = houses.wallAt(x - (o.n[0] / l) * 0.3, z - (o.n[1] / l) * 0.3, (o.y[0] + o.y[1]) / 2);
    if (hit) {
      const list = of.get(hit.p);
      if (list) list.push(o);
      else of.set(hit.p, [o]);
      if (o.k === 'w' && !frames.has(hit.key)) frames.set(hit.key, o.f);
    }
    there.add({ m: 'opening', y0: o.y[0], y1: o.y[1], p: [[o.a, o.b, [o.a[0] + 1e-3, o.a[1] + 1e-3]]] });
  }
  for (const p of pipes) there.add({ m: 'pipe', y0: p.bottom, y1: p.top, p: [[[p.x - 0.1, p.z - 0.1], [p.x + 0.1, p.z - 0.1], [p.x, p.z + 0.1]]] });
  const over = new BlockGrid();
  for (const r of roofs) over.add({ m: 'roof', y0: r.y - 0.3, y1: r.ridge, p: [r.p] });
  for (const p of prisms) if (p.m === 'nb_roof') over.add(p);

  const out = new Map<Prism, Opening[]>();
  for (const p of prisms) {
    if (!isBrick(p.m) || p.lm || p.d || p.y1 - p.y0 < 2.1) continue;
    const ring = p.p[0];
    const size = area(ring);
    if (size < 9) continue;
    const key = houses.keyOf(p);
    const own = of.has(p);
    const barn = !own && (size >= BARN || !frames.has(key));
    const made: Opening[] = [];
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < LEAST) continue;
      const [dx, dz] = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const n: Pt = inside(ring, mx + dz * 0.05, mz - dx * 0.05) ? [-dz, dx] : [dz, -dx];
      const pick = stable(mx, mz, 97);
      const type = barn ? 'barn' : size < 45 && p.y1 - p.y0 < 3.8 ? 'room' : 'home';
      if (pick < BARE[type] * Math.max(0, Math.min(1, (13 - L) / 6))) continue;
      // A wall with an opening of its own has what the data gave it.
      const box: [number, number, number, number] = [Math.min(a[0], b[0]) - 0.3, Math.min(a[1], b[1]) - 0.3, Math.max(a[0], b[0]) + 0.3, Math.max(a[1], b[1]) + 0.3];
      const used = there.inBox(box).some((q) => {
        if (q.m !== 'opening' || q.y1 < p.y0 || q.y0 > p.y1) return false;
        const [x, z] = [(q.p[0][0][0] + q.p[0][1][0]) / 2, (q.p[0][0][1] + q.p[0][1][1]) / 2];
        const s = (x - a[0]) * dx + (z - a[1]) * dz;
        return s > 0 && s < L && Math.abs((x - a[0]) * n[0] + (z - a[1]) * n[1]) < 0.35;
      });
      if (used) continue;
      const ground = Math.max(groundAt(a[0], a[1]), groundAt(b[0], b[1]), groundAt(mx, mz));
      const upper = p.y0 > ground + 1.2; // a block standing on another: its own floor
      const floor = upper ? p.y0 : Math.max(p.y0, ground);
      const top = p.y1 - 0.42;
      const v = stable(mx, mz, 101);
      const f = frames.get(key) ?? (v < 0.5 ? '#e9e7e1' : v < 0.8 ? '#5a4a3c' : '#3a3c3f');
      const put = (s: number, sill: number, w: number, h: number): boolean => {
        // Under a low roof it sits lower, and is lower.
        const y1 = Math.min(top, sill + h);
        const y0 = Math.min(sill, Math.max(y1 - h, floor + 0.85));
        if (s - w / 2 < CORNER || s + w / 2 > L - CORNER || y1 - y0 < 0.5) return false;
        const at = (t: number, k: number): Pt => [a[0] + dx * t + n[0] * k, a[1] + dz * t + n[1] * k];
        for (const t of [s - w / 2, s, s + w / 2]) {
          if (!houses.wallsAt(...at(t, -0.3)).some((q) => q.p === p)) return false;
          if (houses.wallsAt(...at(t, 0.04)).some((q) => q.p.y1 > y0 - 0.2 && q.p.y0 < y1 + 0.2)) return false;
          for (const k of FREE) if (houses.wallsAt(...at(t, k)).some((q) => q.p.y1 > y0 && q.p.y0 < y1)) return false;
          if (over.at(...at(t, 0.5)).some((q) => q.y1 > y0 - 0.15 && q.y0 < y1 + 0.05)) return false;
        }
        const [e0, e1] = [at(s - w / 2, 0), at(s + w / 2, 0)];
        const clear: [number, number, number, number] = [Math.min(e0[0], e1[0]) - 0.35, Math.min(e0[1], e1[1]) - 0.35, Math.max(e0[0], e1[0]) + 0.35, Math.max(e0[1], e1[1]) + 0.35];
        if (there.inBox(clear).some((q) => q.y1 > y0 - 0.3 && q.y0 < y1 + 0.3)) return false;
        made.push({ a: e0, b: e1, n, y: [y0, y1], k: 'w', f, ...(barn && { shed: true }) });
        return true;
      };
      if (type === 'barn') {
        // A row of low wide windows, high in the wall as a stable's or a workshop's.
        const small = size < 30;
        const h = small ? 0.55 : 0.62 + 0.2 * v;
        const w = small ? 0.7 : 1 + 0.35 * v;
        const y0 = Math.min(top - h, floor + 1.75 + 0.9 * v);
        const count = small ? 1 : Math.max(1, Math.min(9, Math.floor((L - 1.5) / (size > 300 ? 5.6 : 3.9))));
        for (let k = 0; k < count; k++) put(((k + 0.5) * L) / count, y0, w, h);
        continue;
      }
      // A house's side: small windows a little off the middle; one above now and then, over one below.
      const w = [0.55, 0.7, 0.9, 1.05][Math.floor(v * 4)];
      const h = w < 0.6 ? 0.9 : 1.05 + 0.2 * v;
      const sill = floor + (upper ? 0.95 : w < 0.6 ? 1.3 : 1.05);
      const count = L < 8.5 ? 1 : L < 12 ? (pick > 0.6 ? 2 : 1) : Math.min(6, Math.round(L / 5.5));
      const spots = count === 1 ? [0.32 + 0.36 * v] : Array.from({ length: count }, (_, k) => (k + 0.42 + 0.16 * stable(mx, mz, k)) / count);
      const second = !upper && p.y1 > floor + 4.7;
      spots.forEach((t, k) => {
        put(t * L, sill, w, h);
        if (second && stable(mx, mz, 103, k) < (count > 2 ? 0.8 : 0.55)) put(t * L, floor + 3.65, Math.min(w, 0.8), 0.95);
      });
    }
    if (made.length) out.set(p, made);
  }
  return out;
}

/** Add them to a set's houses: into the index (their holes in the walls), before the set's tiles are built. Returns how many. */
export function addWallWindows(set: Pick<Surroundings, 'roofs' | 'prisms' | 'openings'>, index: HouseIndex, groundAt: GroundAt): number {
  const openings = (set.openings ?? []).filter((o) => !index.floating.has(o));
  index.made = planWallWindows(set.prisms ?? [], openings, set.roofs.map((r) => index.drawn.get(r) ?? r), index.houses, index.downpipes.values(), groundAt);
  // Their holes, with the ones their blocks have already.
  const all = [...index.made].flatMap(([p, made]) => [...(index.reveals.faces.get(p) ?? []).flatMap((f) => f.holes.map((h) => h.o)), ...made]);
  const { faces, holes } = planReveals(all, index.houses, index.bases, groundAt);
  for (const [p, list] of faces) index.reveals.faces.set(p, list);
  for (const [o, hole] of holes) index.reveals.holes.set(o, hole);
  return [...index.made.values()].reduce((n, l) => n + l.length, 0);
}
