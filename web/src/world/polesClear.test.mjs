// No pole of the data stands on a street's carriageway, its gutter or its kerb (tools/clear_poles.py puts it beside them), and
// every pole still has its block at its foot: what is walked against, and what stops a shot, is where the pole is seen.
// Run: node --test src/world/polesClear.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const sets = { village: read('village.json'), ring: read('house_shell.json').surroundings };
const { runs } = read('roadDetail.json');
const KERB = 0.12;

/** How far (x, z) lies outside a street's carriageway with its kerb, in metres; under 0: on it. */
function outside(run, x, z) {
  const n = run.p.length / 2;
  let best = Infinity;
  let off = 9;
  for (let k = 0; k < n - 1; k++) {
    const [ax, az, bx, bz] = run.p.slice(2 * k, 2 * k + 4);
    const [dx, dz] = [bx - ax, bz - az];
    const l = Math.hypot(dx, dz) || 1;
    const t = ((x - ax) * dx + (z - az) * dz) / (l * l);
    if (t < 0 || t > 1) continue; // beyond its ends there is no street
    const across = ((z - az) * dx - (x - ax) * dz) / l; // + on the normal's side (-dz, dx), as world/roadDetail.ts
    if (Math.abs(across) >= best) continue;
    best = Math.abs(across);
    const side = across > 0 ? 0 : 1;
    const wide = (i) => run.w[2 * i + side] + (run.k[i] & (1 << side) ? KERB : 0);
    off = best - (wide(k) + (wide(k + 1) - wide(k)) * t);
  }
  return off;
}

/** Molenhoek's rebuilt stretch (its model's own line): the poles there become lamp posts behind the new pavement when the game starts (world/streetModel.ts). */
const glb = readFileSync(new URL('../../public/models/molenhoek.glb', import.meta.url));
const { line, reach } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).nodes.find((q) => q.extras?.poles).extras.poles;
const rebuilt = (x, z) => line.slice(1).some(([bx, bz], i) => {
  const [ax, az] = line[i];
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
  return Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) <= reach;
});

test('no pole stands on a carriageway, a gutter or a kerb', () => {
  const bad = [];
  let count = 0;
  for (const [name, { poles }] of Object.entries(sets)) {
    for (const p of poles) {
      if (rebuilt(p.x, p.z)) continue;
      count++;
      const off = Math.min(...runs.map((r) => outside(r, p.x, p.z)));
      if (off < 0.05) bad.push([name, p.x, p.z, off.toFixed(2)]);
    }
  }
  assert.ok(count > 250, `${count} poles`);
  assert.deepEqual(bad, []);
});

test('every pole has its block at its foot', () => {
  for (const [name, { poles, prisms }] of Object.entries(sets)) {
    const feet = prisms.filter((p) => p.m === 'pole').map((p) => {
      const r = p.p[0];
      return [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length];
    });
    const lost = poles.filter((p) => !p.k && !feet.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 0.15)).map((p) => [name, p.x, p.z]);
    assert.deepEqual(lost, []);
  }
});
