import { CHALETS } from '../../shared/christmasMarket.mjs';
import { MARKET_PEOPLE } from '../../shared/marketPeople.mjs';

/**
 * Where the guests of the Christmas market go and stand (shared/marketPeople.mjs), for the snow they tread down there
 * (world/snowPaths.ts Trails): each round as a line, and from the counters, the tables, the bins and the tree the spots
 * where somebody stays a while. The sellers stand under their own roofs. `worn`: along the counters, where the queue has
 * stood all day, down to the wet stones.
 */
export function marketFeet(): { ways: number[][]; spots: number[][]; worn: number[][] } {
  const ways: number[][] = [];
  const spots: number[][] = [];
  for (const m of MARKET_PEOPLE) {
    const stops = m.stops ?? [];
    if (m.sells !== undefined) continue;
    if (stops.length > 1) ways.push([...stops, stops[0]].flatMap((p) => [p.x, p.z]));
    // (a villager's face looks along (sin, cos), a camera's yaw along (-sin, -cos))
    for (const p of stops) if (p.act !== 'via') spots.push([p.x, p.z, (p.face ?? 0) + Math.PI]);
  }
  const [first, last] = [CHALETS[0], CHALETS[CHALETS.length - 1]];
  return { ways, spots, worn: [[first.x + 0.85, first.z + 1.1, first.x + 0.95, (first.z + last.z) / 2, last.x + 0.85, last.z - 1.1]] };
}
