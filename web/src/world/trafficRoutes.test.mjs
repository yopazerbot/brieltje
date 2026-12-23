// The traffic's routes (tools/roads.py --routes writes them to roads.json): node --test src/world/trafficRoutes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRoute, pointAt, scheduled } from '../../shared/streetCars.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const roads = read('../data/roads.json');
const walls = read('../../../data/neighbours.json').buildings.map((b) => (typeof b.p === 'string' ? JSON.parse(b.p) : b.p));
const legs = roads.routes.flatMap((r, i) => r.legs.map((l, k) => ({ name: `route ${i}, leg ${k}`, p: l.p })));

/** m from (x, z) to the side from a to b */
const toSide = (x, z, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};

test('no car of the traffic drives through a wall: 1.3 m at least from its middle (a car is under 2 m wide)', () => {
  const boxes = walls.map((w) => [Math.min(...w.map((q) => q[0])) - 2, Math.min(...w.map((q) => q[1])) - 2, Math.max(...w.map((q) => q[0])) + 2, Math.max(...w.map((q) => q[1])) + 2]);
  for (const { name, p } of legs) {
    for (let j = 0; j < p.length; j += 2) {
      const x = p[j], z = p[j + 1];
      walls.forEach((w, n) => {
        const b = boxes[n];
        if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) return;
        const d = Math.min(...w.map((q, i) => toSide(x, z, q, w[(i + 1) % w.length])));
        assert.ok(d > 1.3, `${name}: ${d.toFixed(2)} m from a wall at ${x}, ${z}`);
      });
    }
  }
});

test('nor into a sign: 1.15 m at least from its pole', () => {
  for (const { name, p } of legs) for (let j = 0; j < p.length; j += 2) for (const s of roads.signs) {
    assert.ok(Math.hypot(p[j] - s[0], p[j + 1] - s[1]) > 1.15, `${name}: a sign at ${s[0]}, ${s[1]}`);
  }
});

test('every street of the village sees a car within a few minutes', () => {
  const cars = roads.routes.flatMap((q) => q.cars.map((c) => [makeRoute(q), c[2]]));
  const at = { x: 0, z: 0 };
  for (const [name, x, z] of [['the west side', -256, -962], ['the street to the west', 230, -975], ['the north-east', 1230, -452], ['the far east', 1700, -340], ['the south-east', 800, 480], ['the junction in the south-east', 1290, 220], ['the church', 592, -757]]) {
    let last = 0, longest = 0;
    for (let t = 0; t < 3600; t++) {
      if (!cars.some(([r, phase]) => {
        const s = scheduled(r, phase, t);
        return s && (pointAt(r.legs[s.leg], s.s, at), Math.hypot(at.x - x, at.z - z) < 30);
      })) continue;
      longest = Math.max(longest, t - last);
      last = t;
    }
    assert.ok(longest > 0 && longest < 600, `${name}: ${longest} s without a car`);
  }
});
