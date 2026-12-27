import * as THREE from 'three';
import type { Ring, VillageData } from './houseData';

/**
 * The village without the blocks, roofs and windows of the landmarks named (a model stands there instead),
 * nor those of the houses inside the outlines `houses` (the town's model): a wall, plinth or chimney block
 * whose every corner lies in or within 0.4 m of such an outline, as does its middle; a roof whose middle does;
 * a window inside an outline, or on a hidden block or roof with no drawn one under it.
 */
export function withoutLandmarks(data: VillageData, names: string[], houses: Ring[] = []): VillageData {
  const outlines = [...(data.landmarks ?? []).filter((l) => names.includes(l.name)).map((l) => l.p), ...houses];
  // The outlines' boxes: a point outside one (with the margin) is neither in nor near that outline.
  const boxes = new Map(outlines.map((ring) => [ring, new THREE.Box2().setFromPoints(ring.map(([x, z]) => new THREE.Vector2(x, z)))]));
  const within = (rings: Ring[], x: number, z: number, margin: number) =>
    rings.some((ring) => {
      const b = boxes.get(ring);
      if (b && (x < b.min.x - margin || x > b.max.x + margin || z < b.min.y - margin || z > b.max.y + margin)) return false;
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i];
        const [xj, zj] = ring[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
        const dx = xj - xi;
        const dz = zj - zi;
        const t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / (dx * dx + dz * dz || 1)));
        if (margin > 0 && Math.hypot(xi + dx * t - x, zi + dz * t - z) < margin) return true;
      }
      return hit;
    });
  const inside = (x: number, z: number) => within(outlines, x, z, 0);
  const middle = (ring: Ring | [number, number][]): [number, number] => [ring.reduce((s, q) => s + q[0], 0) / ring.length, ring.reduce((s, q) => s + q[1], 0) / ring.length];
  // A point inside a block's own outline (the middle of a diagonal that lies inside it): an L-shaped house's
  // average corner can lie outside it. Strictly inside the house, so a neighbour's chimney by a shared wall stays.
  // A ring a little larger than the outline (a roof cap with its eaves) has its first such point just outside the
  // outline, so every such point is tried.
  const inners = (ring: Ring): [number, number][] => {
    const found: [number, number][] = [];
    for (let i = 0; i < ring.length; i++) {
      for (const k of [2, 3]) {
        const a = ring[i];
        const b = ring[(i + k) % ring.length];
        const m: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (within([ring], m[0], m[1], 0)) found.push(m);
      }
    }
    return found.length ? found : [middle(ring)];
  };
  const housePart = (ring: Ring) => houses.length > 0 && ring.every(([x, z]) => within(houses, x, z, 0.4)) && inners(ring).some(([x, z]) => within(houses, x, z, 0));
  const prisms = (data.prisms ?? []).filter((p) => (!p.lm || !names.includes(p.lm)) && (p.d !== undefined || !housePart(p.p[0])));
  const roofs = data.roofs.filter((r) => (!r.lm || !names.includes(r.lm)) && !(houses.length > 0 && within(houses, ...middle(r.p), 0)));
  // A window stands on a wall or a gable. The village's blocks can be a little larger than the model's outline,
  // so a window on a hidden block or roof can lie just outside the outline; with no drawn wall or gable under
  // it, it would float in the air.
  type Carrier = { ring: Ring; y0: number; y1: number; box: [number, number, number, number] };
  const carrier = (ring: Ring, y0: number, y1: number): Carrier => {
    const xs = ring.map((q) => q[0]);
    const zs = ring.map((q) => q[1]);
    return { ring, y0, y1, box: [Math.min(...xs) - 0.3, Math.max(...xs) + 0.3, Math.min(...zs) - 0.3, Math.max(...zs) + 0.3] };
  };
  const keptPrisms = new Set(prisms);
  const keptRoofs = new Set(roofs);
  const hidden: Carrier[] = [];
  const drawn: Carrier[] = [];
  for (const p of data.prisms ?? []) if (p.d === undefined) (keptPrisms.has(p) ? drawn : hidden).push(carrier(p.p[0], p.y0, p.y1));
  for (const r of data.roofs) (keptRoofs.has(r) ? drawn : hidden).push(carrier(r.p, r.base ?? r.y, r.ridge));
  // Found by 16 m squares (each carrier in every square its box touches): tried one by one, every window against every
  // block took a tenth of a second of the loading, half a second on a phone's processor. The same test.
  const bySquare = (list: Carrier[]) => {
    const cells = new Map<string, Carrier[]>();
    for (const c of list) {
      for (let i = Math.floor(c.box[0] / 16); i <= Math.floor(c.box[1] / 16); i++) {
        for (let j = Math.floor(c.box[2] / 16); j <= Math.floor(c.box[3] / 16); j++) {
          const k = `${i},${j}`;
          const cell = cells.get(k);
          if (cell) cell.push(c);
          else cells.set(k, [c]);
        }
      }
    }
    return cells;
  };
  const hiddenCells = bySquare(hidden);
  const drawnCells = bySquare(drawn);
  const on = (cells: Map<string, Carrier[]>, x: number, z: number, y: number) =>
    (cells.get(`${Math.floor(x / 16)},${Math.floor(z / 16)}`) ?? []).some((c) => x > c.box[0] && x < c.box[1] && z > c.box[2] && z < c.box[3] && y > c.y0 - 0.3 && y < c.y1 + 0.3 && within([c.ring], x, z, 0.3));
  return {
    ...data,
    prisms,
    roofs,
    openings: (data.openings ?? []).filter((o) => {
      const x = (o.a[0] + o.b[0]) / 2;
      const z = (o.a[1] + o.b[1]) / 2;
      const y = (o.y[0] + o.y[1]) / 2;
      return !inside(x - o.n[0] * 0.3, z - o.n[1] * 0.3) && !(on(hiddenCells, x, z, y) && !on(drawnCells, x, z, y));
    }),
  };
}
