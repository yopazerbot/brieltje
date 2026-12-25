import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The outlines of the yards and drives (tools/tidy_yards.py), in the village and round home: as somebody lays them.
const read = (file) => JSON.parse(fs.readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const sets = [read('village.json'), read('house_shell.json').surroundings];
const prisms = sets.flatMap((s) => s.prisms);
const LAID = /^(pave_light|pave_warm|gravel)$/;
const yards = prisms.filter((p) => LAID.test(p.m) && p.y1 === -0.075 && p.d === 8 && p.lm === undefined);
const garages = [
  ...sets.flatMap((s) => s.openings).filter((o) => o.k === 'g').map((o) => [...o.a, ...o.b, ...o.n]),
  ...Object.values(read('modelDoors.json').models).flatMap((m) => m.doors.flat()).filter((d) => d[6] === 'g'),
];

const wayRound = (r) => Math.sign(r.reduce((a, [x, z], i) => a + x * r[(i + 1) % r.length][1] - z * r[(i + 1) % r.length][0], 0));
/** m from a spot to an outline, 0 inside it. */
const away = (r, x, z) => {
  let best = Infinity, within = false;
  r.forEach(([ax, az], i) => {
    const [bx, bz] = r[(i + 1) % r.length], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
    if (az > z !== bz > z && x < (dx * (z - az)) / dz + ax) within = !within;
  });
  return within ? 0 : best;
};
/** What a corner may lie against, and how near (m): walls, roads and other paving, each with its box. */
const beside = prisms.filter((p) => p.y1 - p.y0 > 1.5 || (p.y1 <= 0 && /^(pave_|gravel|road|concrete)/.test(p.m))).map((p) => {
  const xs = p.p[0].map((q) => q[0]), zs = p.p[0].map((q) => q[1]);
  return { p, m: p.y1 - p.y0 > 1.5 ? 1.25 : p.m === 'road' ? 0.55 : 0.4, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
});
const lies = (yard, x, z, near) => beside.some(({ p, m: own, box: [x0, z0, x1, z1] }) => {
  const m = near ?? own;
  return p !== yard && x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m && away(p.p[0], x, z) < m;
});
const against = (yard, x, z) => lies(yard, x, z)
  || garages.some(([ax, az, bx, bz, nx, nz]) => {
    const [dx, dz] = [x - (ax + bx) / 2, z - (az + bz) / 2], out = dx * nx + dz * nz; // before it: the way in stays paved
    return out > 0 && out < 6 && Math.abs(dz * nx - dx * nz) < Math.hypot(bx - ax, bz - az) / 2 + 0.8;
  });

test('no yard or drive runs out into a lawn in a point (else run tools/tidy_yards.py)', () => {
  assert.ok(yards.length > 1900, `${yards.length} yards`);
  const points = [];
  for (const p of yards) {
    const r = p.p[0], way = wayRound(r);
    r.forEach((b, i) => {
      const [a, c] = [r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]], u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
      const [lu, lv] = [Math.hypot(...u), Math.hypot(...v)];
      if (lu < 0.9 || lv < 0.9 || Math.sign(v[0] * u[1] - v[1] * u[0]) !== way) return;
      if ((u[0] * v[0] + u[1] * v[1]) / lu / lv > Math.cos((50 * Math.PI) / 180) && !against(p, ...b)) points.push(`(${b})`);
    });
  }
  assert.deepEqual(points, []);
});

/** The most turns to and fro one after the other, over sides of 0.4 to 6 m that lie against nothing. */
function stairs(yard, r) {
  const n = r.length, way = wayRound(r);
  const turn = r.map((b, i) => {
    const [a, c] = [r[(i + n - 1) % n], r[(i + 1) % n]], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
    return (Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180 * way) / Math.PI;
  });
  const step = r.map((a, i) => {
    const b = r[(i + 1) % n], [t, next] = [turn[i], turn[(i + 1) % n]], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (Math.abs(t) < 35 || Math.abs(next) < 35 || t * next > 0 || long < 0.4 || long > 6) return false;
    return [0.25, 0.5, 0.75].filter((f) => lies(yard, a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 0.32)).length < 2;
  });
  let most = 0, run = 0;
  for (const is of [...step, ...step]) most = Math.max(most, (run = is ? run + 1 : 0));
  return most ? Math.min(most, n) + 1 : 0;
}

test('the sides of the yards run straight, not in steps (else run tools/tidy_yards.py)', () => {
  // Blocks of 2 to 5 m, as from big pixels, were the first thing one saw from the parachute. A few yards really have five
  // corners to and fro in a row: 51 had them before, 17 after.
  const found = yards.filter((p) => p.p.some((r) => stairs(p, r) >= 5)).map((p) => `(${p.p[0][0]})`);
  assert.ok(found.length <= 22, `${found.length} yards with a staircase: ${found.join(' ')}`);
});
