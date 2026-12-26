// A locked home asks for its code at every outside door. Until its inside comes, a lump the size of the house stands in for it
// (world/walkIn.ts); a door set back in its wall lies inside that lump, and doors.ts looks through it that deep and no deeper.
// Run: node --test src/world/lockedDoors.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const RECESS = Number(/^const RECESS = ([\d.]+);/m.exec(readFileSync(new URL('./doors.ts', import.meta.url), 'utf8'))?.[1]);
const data = new URL('../data/', import.meta.url);
const inside = (x, z, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
};

test('before every outside door of a home with a stand-in the way is clear up to RECESS from the leaf', () => {
  let doors = 0, deep = 0;
  for (const file of readdirSync(data).filter((f) => f.endsWith('_shell.json'))) {
    const shell = JSON.parse(readFileSync(new URL(file, data), 'utf8'));
    if (!shell.solids?.length) continue;
    const { o, a, floor } = shell.frame, c = Math.cos(a), s = Math.sin(a);
    const world = (x, z) => [o[0] + x * c + z * s, o[1] - x * s + z * c];
    for (const d of shell.doors) {
      const p = d.panels.find((q) => q.outside);
      if (!p) continue;
      doors++;
      const eye = floor + d.y0 + 1.6, lumps = shell.solids.filter((b) => b.y0 < eye && b.y1 > eye);
      const w = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]), n = [(-(p.b[1] - p.a[1]) / w) * p.outside, ((p.b[0] - p.a[0]) / w) * p.outside];
      let far = 0; // how far out of the leaf the lump still is
      for (let k = 0; k < 2; k += 0.01) {
        const q = world((p.a[0] + p.b[0]) / 2 + n[0] * k, (p.a[1] + p.b[1]) / 2 + n[1] * k);
        if (lumps.some((b) => inside(...q, b.p[0]) && !b.p.slice(1).some((r) => inside(...q, r)))) far = k;
      }
      assert.ok(far < RECESS - 0.05, `${file} ${d.id}: ${far.toFixed(2)} m of the stand-in before the leaf, RECESS is ${RECESS}`);
      deep = Math.max(deep, far);
    }
  }
  assert.ok(doors >= 12 && deep > 0.08, `${doors} doors, the deepest ${deep.toFixed(2)} m: the lumps no longer reach out of the doors?`);
});
