import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Horizon } from './behindWalls.ts';

let seed = 7;
const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 48271) % 2147483647) / 2147483647);

/** A street's worth of houses round the origin: turned boxes and corners, some of them in a row, walls from ring to ring. */
function town(houses) {
  const walls = [];
  const rings = [];
  for (let i = 0; i < houses; i++) {
    const [x, z, turn, top] = [rnd(-60, 60), rnd(-60, 60), rnd(0, 6.3), rnd(2, 8)];
    const [w, d] = [rnd(5, 14), rnd(5, 11)];
    const shape = i % 3 ? [[0, 0], [w, 0], [w, d], [0, d]] : [[0, 0], [w, 0], [w, d / 2], [w / 2, d / 2], [w / 2, d], [0, d]];
    const at = ([a, b]) => [x + a * Math.cos(turn) - b * Math.sin(turn), z + a * Math.sin(turn) + b * Math.cos(turn)];
    const row = i % 4 ? 1 : 3; // houses wall to wall
    for (let r = 0; r < row; r++) {
      const ring = shape.map(([a, b]) => at([a + r * w, b]));
      rings.push(ring);
      ring.forEach((p, k) => walls.push([...p, ...ring[(k + 1) % ring.length], top + r * 0.4]));
    }
  }
  return { walls, rings };
}
const inside = (x, z, ring) => ring.reduce((hit, [ax, az], i) => {
  const [bx, bz] = ring[(i + 1) % ring.length];
  return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !hit : hit;
}, false);

/** Whether the line from the eye to a point passes through a wall, by the plain sum. */
function blocked(eye, p, walls) {
  const [dx, dy, dz] = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
  return walls.some(([ax, az, bx, bz, top]) => {
    const [ex, ez] = [bx - ax, bz - az];
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-12) return false;
    const [qx, qz] = [ax - eye[0], az - eye[2]];
    const s = (qx * ez - qz * ex) / det; // along the line
    const t = (qx * dz - qz * dx) / det; // along the wall
    return s > 0 && s < 1 && t >= -1e-3 && t <= 1 + 1e-3 && eye[1] + dy * s <= top + 1e-6;
  });
}

test('what it calls hidden can nowhere be seen, and it finds most of what is hidden', () => {
  let [hidden, found, seen] = [0, 0, 0];
  for (let round = 0; round < 40; round++) {
    const { walls, rings } = town(14);
    let eye;
    do eye = [rnd(-50, 50), round % 5 === 4 ? rnd(5, 25) : rnd(1.2, 2.2), rnd(-50, 50)]; while (rings.some((r) => inside(eye[0], eye[2], r)));
    const h = new Horizon();
    h.begin(...eye);
    const by = walls.map((w) => [w, Math.hypot((w[0] + w[2]) / 2 - eye[0], (w[1] + w[3]) / 2 - eye[2])]).sort((a, b) => a[1] - b[1]);
    for (const [w] of by) h.wall(...w);
    for (let i = 0; i < 250; i++) {
      const [x, z, wide, deep, tall] = [rnd(-100, 100), rnd(-100, 100), rnd(0.3, 9), rnd(0.3, 9), rnd(0.2, 9)];
      const says = h.hides(x, z, x + wide, z + deep, tall);
      let every = true;
      for (let k = 0; k < 60 && every; k++) {
        const p = k < 8 ? [x + (k & 1) * wide, k & 2 ? tall : 0, z + (k >> 2) * deep] : [x + rnd() * wide, k % 2 ? tall : rnd() * tall, z + rnd() * deep];
        every = blocked(eye, p, walls);
      }
      if (says) assert.ok(every, `a box at (${x.toFixed(1)}, ${z.toFixed(1)}) can be seen from ${eye.map((v) => v.toFixed(1))}`);
      if (every) hidden++;
      else seen++;
      if (says) found++;
    }
  }
  console.log(`hidden ${hidden}, of which found ${found}; in sight ${seen}`);
  assert.ok(hidden > 2000 && found > 0.8 * hidden, `${found} of ${hidden}`);
});

test('nothing is hidden without walls, over a wall, before it, or round its end', () => {
  const h = new Horizon();
  h.begin(0, 1.6, 0);
  assert.equal(h.hides(10, -1, 12, 1, 0.5), false);
  h.wall(8, -4, 8, 4, 3);
  assert.equal(h.hides(10, -1, 12, 1, 0.5), true);
  assert.equal(h.hides(10, -1, 12, 1, 3.2), true, 'under the line over the wall');
  assert.equal(h.hides(10, -1, 12, 1, 3.5), false, 'over it');
  assert.equal(h.hides(5, -1, 7, 1, 0.5), false, 'before it');
  assert.equal(h.hides(10, 3, 12, 6.5, 0.5), false, 'round its end');
  assert.equal(h.hides(-1, -1, 1, 1, 0.5), false, 'where you stand');
});

test('two walls end to end hide as one, two with a gap between them do not', () => {
  for (const [gap, hidden] of [[0, true], [0.004, true], [0.3, false]]) {
    const h = new Horizon();
    h.begin(0, 1.6, 0);
    h.wall(20, -7.01, 20, 0.013, 3);
    h.wall(20, 0.013 + gap, 20, 7.02, 4);
    assert.equal(h.hides(30, -2, 32, 2, 1), hidden, `a gap of ${gap} m`);
  }
});

test('all round: the same whichever way the wall and the box lie', () => {
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const h = new Horizon();
    h.begin(100, 1.6, -300);
    const at = (x, z) => [100 + x * c - z * s, -300 + x * s + z * c];
    h.wall(...at(10, -6), ...at(10, 6), 4);
    const [x, z] = at(20, 0);
    assert.equal(h.hides(x - 1, z - 1, x + 1, z + 1, 1), true, `${k}`);
    const [px, pz] = at(20, 16);
    assert.equal(h.hides(px - 1, pz - 1, px + 1, pz + 1, 1), false, `${k}`);
  }
});
