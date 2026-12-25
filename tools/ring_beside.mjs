// What of the village stands and lies near the houses round the start: its blocks, trees and front doors within NEAR m of
// one of their roofs, a pitched one or a flat one. The page lays out the gardens round the start before the village has come in (web/src/world/ringPlots.ts),
// and they have to end at the village's walls, hedges, yards and roads all the same. Writes web/src/data/ringBeside.json.
//
//   node tools/ring_beside.mjs
//
// Run it again after any change to web/src/data/village.json or to the houses in house_shell.json: the last step of the
// chain that ends with tools/drive_cars.mjs and tools/farmland.py (web/src/world/ringSet.test.mjs fails when it is behind).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'src', 'data');

/** m: no garden, path or drive round the start reaches further than this from its house */
export const NEAR = 45;

const box = (ring) => ring.reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [Infinity, Infinity, -Infinity, -Infinity]);

/** Metres from (x, z) to a ring's edge, 0 inside it. */
function away(x, z, ring) {
  let best = Infinity, within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i], [dx, dz] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) within = !within;
  }
  return within ? 0 : best;
}

/** `village` (village.json) as the houses of `ring` (house_shell.json's surroundings) have it beside them. */
export function besideOf(village, ring) {
  const roofs = [...ring.roofs.map((r) => r.p), ...ring.prisms.filter((p) => p.m === 'nb_roof').map((p) => p.p[0])].map((p) => ({ p, b: box(p) }));
  const near = (pts) => {
    const b = box(pts);
    return roofs.some((r) => b[0] < r.b[2] + NEAR && b[2] > r.b[0] - NEAR && b[1] < r.b[3] + NEAR && b[3] > r.b[1] - NEAR
      && (pts.some(([x, z]) => away(x, z, r.p) < NEAR) || r.p.some(([x, z]) => away(x, z, pts) < NEAR)));
  };
  return {
    _source: 'tools/ring_beside.mjs, from village.json and house_shell.json',
    prisms: village.prisms.filter((p) => near(p.p[0])).map(({ m, y0, y1, d, p }) => ({ m, y0, y1, ...(d === undefined ? {} : { d }), p })),
    trees: village.trees.filter((t) => near([[t.x, t.z]])).map((t) => [t.x, t.z, t.r]),
    doors: village.openings.filter((o) => (o.k === 'd' || o.k === 'g') && near([o.a, o.b])).map((o) => [...o.a, ...o.b, ...o.n, o.k]),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = (file) => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));
  const out = besideOf(read('village.json'), read('house_shell.json').surroundings);
  fs.writeFileSync(path.join(DATA, 'ringBeside.json'), JSON.stringify(out) + '\n');
  console.log(`ringBeside.json: ${out.prisms.length} blocks, ${out.trees.length} trees, ${out.doors.length} doors`);
}
