// The ground covers on the relief (world/groundSheet.ts): close to it everywhere, no slit between two triangles or two
// pieces, nothing lost of a cover and nothing over it, facing up, in few triangles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import * as THREE from 'three';

// The modules import each other without extensions, and data without saying so, as Vite has them.
registerHooks({
  resolve: (name, context, next) =>
    /\.json$/.test(name) ? next(name, { ...context, importAttributes: { type: 'json' } }) : next(/^\.\.?\//.test(name) && !/\.\w+$/.test(name) ? `${name}.ts` : name, context),
  load: (url, context, next) => next(url, /\.json$/.test(url) ? { ...context, importAttributes: { type: 'json' } } : context),
});
const { layPieces, layTriangle, pushNormal } = await import('./groundSheet.ts');
const { terrain, groundNormal } = await import('./terrain.ts');

/** Every eighth ground cover of the village, its outline in triangles. */
const village = JSON.parse(readFileSync(new URL('../data/village.json', import.meta.url), 'utf8'));
const covers = village.prisms.filter((p) => p.d !== undefined && !p.w && p.y1 - p.y0 <= 0.15).filter((_, i) => i % 8 === 0);
const triangles = (p) => {
  const [contour, ...holes] = p.p.map((ring) => ring.map(([x, z]) => new THREE.Vector2(x, z)));
  const all = [contour, ...holes].flat();
  return THREE.ShapeUtils.triangulateShape(contour, holes).map((face) => face.map((i) => [all[i].x, all[i].y]));
};
const lay = (pieces, lift, fit) => {
  const out = [];
  layPieces(pieces, lift, fit, (...corners) => out.push(corners));
  return out;
};
const area = ([a, b, c]) => ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)) / 2;

/** The most the relief rises over a triangle (with its lift taken off) and falls away under it. */
function strays([a, b, c]) {
  let [rise, fall] = [0, 0];
  const n = Math.min(24, 2 + Math.ceil(Math.max(Math.hypot(a.x - b.x, a.z - b.z), Math.hypot(b.x - c.x, b.z - c.z), Math.hypot(c.x - a.x, c.z - a.z)) * 2));
  for (let i = 0; i <= n; i++) {
    for (let j = 0; i + j <= n; j++) {
      const [u, v, w] = [i / n, j / n, (n - i - j) / n];
      const at = (k) => a[k] * u + b[k] * v + c[k] * w;
      const d = terrain.height(at('x'), at('z')) + at('lift') - at('y');
      rise = Math.max(rise, d);
      fall = Math.max(fall, -d);
    }
  }
  return [rise, fall];
}

const FIT = { rise: 0.01, fall: 0.02 };

test('a cover lies as close to the relief as asked, faces up, and nothing of it is lost', () => {
  assert.ok(covers.length > 200, `${covers.length} covers`);
  let [count, plan, off] = [0, 0, 0];
  for (const p of covers) {
    const tris = triangles(p);
    const laid = lay(tris, 0.025, FIT);
    const whole = tris.reduce((s, t) => s + Math.abs(area(t.map(([x, z]) => ({ x, z })))), 0);
    const sum = laid.reduce((s, t) => s + area(t), 0);
    assert.ok(Math.abs(sum - whole) < 0.02 + whole * 1e-3, `${p.m} at ${p.p[0][0]}: ${sum} m2 of ${whole}`);
    for (const t of laid) {
      assert.ok(area(t) > 0, 'faces up');
      const [rise, fall] = strays(t);
      // A needle a few millimetres wide may lie off it: its neighbours don't, and it is too narrow to see.
      if (rise > FIT.rise * 1.02 || fall > FIT.fall * 1.02) off += area(t);
    }
    count += laid.length;
    plan += whole;
  }
  assert.ok(off < 0.05, `${off} m2 lie off the relief`);
  // 2.9 m2 each. Cut into the relief's half squares (until 25 Dec 2026) it was 1.1.
  assert.ok(count < plan / 2.5, `${count} triangles for ${Math.round(plan)} m2`);
});

test('no slit: every side inside a cover belongs to two triangles with the same two corners', () => {
  for (const p of covers) {
    const tris = triangles(p);
    const sides = new Map();
    const name = (c) => `${c.x},${c.y},${c.z}`;
    for (const t of lay(tris, 0, FIT)) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [t[k], t[(k + 1) % 3]];
        const [m, n] = [name(a), name(b)];
        const key = m < n ? `${m}|${n}` : `${n}|${m}`;
        const side = sides.get(key) ?? { n: 0, length: Math.hypot(a.x - b.x, a.z - b.z) };
        side.n++;
        sides.set(key, side);
      }
    }
    // What belongs to one triangle only is the cover's outline.
    let once = 0;
    for (const { n, length } of sides.values()) if (n === 1) once += length;
    let outline = 0;
    const seen = new Map();
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const [a, b] = [t[k], t[(k + 1) % 3]];
      const key = [`${a}`, `${b}`].sort().join('|');
      seen.set(key, [(seen.get(key)?.[0] ?? 0) + 1, Math.hypot(a[0] - b[0], a[1] - b[1])]);
    }
    for (const [n, length] of seen.values()) if (n === 1) outline += length;
    assert.ok(once < outline + 0.05 + outline * 0.002, `${p.m} at ${p.p[0][0]}: ${once.toFixed(2)} m of loose sides, its outline is ${outline.toFixed(2)} m`);
  }
});

test('two triangles of a street meet along the side they share, and keep their lift', () => {
  let bent = 0;
  /** The height at `at` on the line through the corners `on`, sorted along it: [where, height]. */
  const lineAt = (on, at) => {
    const k = Math.max(1, on.findIndex(([s]) => s >= at));
    const [[s0, y0], [s1, y1]] = [on[k - 1], on[k]];
    return y0 + ((y1 - y0) * (at - s0)) / (s1 - s0);
  };
  for (let n = 0; n < 400; n++) {
    const [x, z] = [-400 + ((n * 137) % 1800), -900 + ((n * 211) % 1500)];
    const [a, b, c, d] = [[x, z], [x + 6.3, z + 11.7], [x + 1.1, z + 9.2], [x + 9.4, z + 2.6]];
    const lifts = [0.02, 0.07, 0.05, 0.03];
    const side = (t, l) => {
      const on = new Map();
      layTriangle(t, l, FIT, (...corners) => {
        for (const q of corners) {
          const across = ((q.x - a[0]) * (b[1] - a[1]) - (q.z - a[1]) * (b[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (Math.abs(across) < 1e-6) on.set(Math.hypot(q.x - a[0], q.z - a[1]), q.y);
        }
        assert.ok(area(corners) * area(t.map(([px, pz]) => ({ x: px, z: pz }))) > 0, 'faces as it did');
        const [rise, fall] = strays(corners);
        assert.ok(rise < FIT.rise * 1.02 && fall < FIT.fall * 1.02, `${rise} over, ${fall} under`);
      });
      return [...on].sort((p, q) => p[0] - q[0]);
    };
    // One of them may have a corner more, on the straight line between two that both have: no slit there.
    const one = side([a, b, c], [lifts[0], lifts[1], lifts[2]]);
    const two = side([b, a, d], [lifts[1], lifts[0], lifts[3]]);
    for (const [s] of [...one, ...two]) {
      const gap = Math.abs(lineAt(one, s) - lineAt(two, s));
      assert.ok(gap < 1e-6, `${gap} m between them ${s.toFixed(2)} m along, at ${x}, ${z}`);
    }
    if (one.length > 2) bent++;
  }
  assert.ok(bent > 40, `${bent} of them bent`);
});

test("a corner's normal is the lawn's own", () => {
  const { x0, z0, step, nx, nz } = terrain;
  for (let n = 0; n < 500; n++) {
    const [x, z] = [x0 + step + ((n * 173.37) % ((nx - 3) * step)), z0 + step + ((n * 97.13) % ((nz - 3) * step))];
    const got = [];
    pushNormal(got, x, z);
    assert.ok(Math.abs(Math.hypot(...got) - 1) < 1e-12, 'one long');
    groundNormal(x, z).forEach((v, k) => assert.ok(Math.abs(v - got[k]) < 1e-9, `at ${x}, ${z}: ${got} is not ${groundNormal(x, z)}`));
  }
});
