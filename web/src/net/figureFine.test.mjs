import assert from 'node:assert/strict';
import test from 'node:test';
import { FINE, FINE_LAYERS, FINE_SIZE, finePixels } from './figureFine.ts';

const px = finePixels();
const N = FINE_SIZE;
const at = (layer, x, y, c) => px[(layer * N * N + ((y + N) % N) * N + ((x + N) % N)) * 4 + c];

test('the pores and the threads repeat without a seam', () => {
  for (let l = 0; l < FINE_LAYERS; l++) {
    let seam = 0, inside = 0;
    for (let y = 0; y < N; y++) {
      seam = Math.max(seam, Math.abs(at(l, N - 1, y, 3) - at(l, 0, y, 3)), Math.abs(at(l, y, N - 1, 3) - at(l, y, 0, 3)));
      for (let x = 1; x < N; x++) inside = Math.max(inside, Math.abs(at(l, x - 1, y, 3) - at(l, x, y, 3)));
    }
    assert.ok(seam <= inside, `layer ${l}: ${seam} at the seam, ${inside} inside`);
  }
});

test('from afar the surface lies flat, and how much it leaned is still there', () => {
  for (let l = 0; l < FINE_LAYERS; l++) {
    const sum = [0, 0, 0];
    for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) sum[c] += px[(l * N * N + i) * 4 + c] / (N * N);
    assert.ok(Math.abs(sum[0] - 127.5) < 1.5 && Math.abs(sum[1] - 127.5) < 1.5, `layer ${l} leans ${sum[0]}, ${sum[1]}`);
    if (l !== FINE.yarn) assert.ok(sum[2] > 1, `layer ${l}: ${sum[2]}`); // of the yarn only how light it is counts
  }
});

test('it is the same on every page', () => {
  assert.deepEqual(finePixels(), px);
});
