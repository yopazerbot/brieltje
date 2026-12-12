import test from 'node:test';
import assert from 'node:assert/strict';
import { clippedHedge } from './clippedHedge.ts';

const outline = [[0, 0], [6, 0], [6, 0.65], [0, 0.65]];
const hedge = { m: 'nb_hedge', y0: -0.15, y1: 1.55, p: [outline], d: 2 };
const slope = (x, z) => 0.03 * x - 0.01 * z;

test('a hedge faces out from either side and both ends, whichever corner the map starts from', () => {
  for (let start = 0; start < 4; start++) {
    const ring = outline.map((_, i) => outline[(start + i) % 4]);
    for (const order of [ring, ring.toReversed()]) {
      const geometry = clippedHedge({ ...hedge, p: [order] }, hedge.d, slope);
      const { position, normal } = geometry.attributes;
      let startCap = false, endCap = false;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
        assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-5, 'triangle has area');
        if (ny > 0.4) assert.ok(y - slope(x, z) > 1.3, 'shoulders and top follow the slope');
        else assert.ok((x - 3) * nx + (z - 0.325) * nz > 0, 'wall faces away from the centre');
        if (x === 0 && nx < -0.99) startCap = true;
        if (x === 6 && nx > 0.99) endCap = true;
      }
      assert.ok(startCap && endCap);
      geometry.dispose();
    }
  }
});

test('junction slivers, holes and flattened hedge pieces keep their ordinary mesh', () => {
  const crossed = [[0, 0], [6, 0], [6, -0.65], [0, 0.65]];
  for (const block of [{ ...hedge, p: [crossed] }, { ...hedge, p: [outline, outline] }, { ...hedge, y1: 0.1 }]) {
    assert.equal(clippedHedge(block, hedge.d, slope), undefined);
  }
});
