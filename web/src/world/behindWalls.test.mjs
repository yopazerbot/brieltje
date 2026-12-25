import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Horizon } from './behindWalls.ts';
import { roomsSeen, wider } from './cafeRoomsSight.ts';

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

/** Two rooms with a door between them, three windows and a front door: rows of [room, room or -1, x, z, x, z, foot, head, door, clear]. */
const OPENINGS = [
  [0, 1, 5, 1, 5, 2, 0, 2.1, 'between', 0],
  [0, -1, 1, 0, 2.5, 0, 0.9, 2.2, '', 1],
  [1, -1, 9, 1, 9, 3, 0.5, 2.3, '', 1],
  [1, -1, 6, 4, 7, 4, 0, 2.2, 'front', 0],
  [0, -1, 0, 1.5, 0, 2, 1.6, 2.1, '', 1],
];
const WALLS = [[0, 0, 9, 0], [9, 0, 9, 4], [9, 4, 0, 4], [0, 4, 0, 0], [5, 0, 5, 4]];

/** Whether the line from an eye in those rooms to a point out of doors goes through an opening in every wall it meets. */
function outBy(eye, p, open) {
  const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
  return WALLS.every(([ax, az, bx, bz]) => {
    const [ex, ez] = [bx - ax, bz - az], det = d[0] * ez - d[2] * ex;
    if (Math.abs(det) < 1e-9) return true;
    const s = ((ax - eye[0]) * ez - (az - eye[2]) * ex) / det, t = ((ax - eye[0]) * d[2] - (az - eye[2]) * d[0]) / det;
    if (s <= 0 || s >= 1 || t < 0 || t > 1) return true;
    const [x, y, z] = [eye[0] + d[0] * s, eye[1] + d[1] * s, eye[2] + d[2] * s];
    return OPENINGS.some((o) => (o[9] || open(o[8])) && Math.abs((x - o[2]) * (o[5] - o[3]) - (z - o[3]) * (o[4] - o[2])) < 1e-6
      && x >= Math.min(o[2], o[4]) - 1e-6 && x <= Math.max(o[2], o[4]) + 1e-6 && z >= Math.min(o[3], o[5]) - 1e-6 && z <= Math.max(o[3], o[5]) + 1e-6 && y >= o[6] && y <= o[7]);
  });
}

test('an eye in a home sees out by its windows and open doors only, and never loses what stands in the home', () => {
  let [hidden, found, shown, grown, gone, right] = [0, 0, 0, 0, 0, 0];
  for (let round = 0; round < 120; round++) {
    const at = [rnd(0.4, 8.6), rnd(0.5, 2.3), rnd(0.4, 3.6)], wide = new Set(['between', 'front'].filter(() => rnd() < 0.5));
    if (round % 2) {
      // Right before a window or the front door, or beside it along the wall.
      const [, , x0, z0, x1, z1] = OPENINGS[1 + (round >> 1) % 4], t = rnd(-0.4, 1.4), off = rnd(0.13, 0.7), upright = x0 === x1;
      at[0] = Math.max(0.05, Math.min(8.95, upright ? (x0 ? x0 - off : off) : x0 + (x1 - x0) * t));
      at[2] = Math.max(0.05, Math.min(3.95, upright ? z0 + (z1 - z0) * t : z0 ? z0 - off : off));
    }
    const room = at[0] < 5 ? 0 : 1, ways = [];
    let all = false;
    roomsSeen(OPENINGS, [[2.5, 2], [7, 2]], room, at[0], at[2], (id) => wide.has(id), at[1], (start, w, low) => {
      all ||= w > 6.2;
      ways.push([Math.cos(start), Math.sin(start), Math.cos(start + w), Math.sin(start + w), low]);
    });
    if (all) { // in the opening itself it sees all there is
      right++;
      continue;
    }
    const h = new Horizon();
    h.begin(...at);
    h.within({ ways, corners: [0, 0, 9, 0, 9, 4, 0, 4], doors: 0 });
    for (let i = 0; i < 300; i++) {
      const [w, d, tall] = [rnd(0.2, 6), rnd(0.2, 6), rnd(0.1, 9)];
      let [x, z] = [rnd(-30, 35), rnd(-30, 30)];
      if (x + w > 0 && x < 9 && z + d > 0 && z < 4) x = 9.01 + rnd(0, 10); // out of doors
      const says = h.hides(x, z, x + w, z + d, tall);
      let none = true;
      for (let k = 0; k < 80 && none; k++) none = !outBy(at, [x + rnd() * w, k % 2 ? tall : rnd() * tall, z + rnd() * d], (id) => wide.has(id));
      if (says) assert.ok(none, `seen after all: eye ${at.map((v) => v.toFixed(2))}, box ${[x, z, x + w, z + d, tall].map((v) => v.toFixed(2))}, doors ${[...wide]}`);
      if (none) hidden++;
      else shown++;
      if (none && says) found++;
    }
    for (let i = 0; i < 60; i++) {
      const [x, z] = [rnd(0.1, 8.6), rnd(0.1, 3.6)];
      assert.equal(h.hides(x, z, x + 0.3, z + 0.3, rnd(0.1, 2.5)), false, 'what stands in the home');
    }
    // What grows out of doors, up to the very walls.
    for (let i = 0; i < 150; i++) {
      const [w, d, tall] = [rnd(0.2, 2), rnd(0.2, 2), rnd(0.1, 1.5)], along = rnd(-2, 10), near = rnd(0.01, 2.5);
      const [x, z] = [[along, 4 + near], [along, -d - near], [9 + near, along / 2], [-w - near, along / 2]][i % 4];
      const says = h.hides(x, z, x + w, z + d, tall, true);
      let none = true;
      for (let k = 0; k < 80 && none; k++) none = !outBy(at, [x + rnd() * w, k % 2 ? tall : rnd() * tall, z + rnd() * d], (id) => wide.has(id));
      if (says) assert.ok(none, `grass seen after all: eye ${at.map((v) => v.toFixed(2))}, box ${[x, z, x + w, z + d, tall].map((v) => v.toFixed(2))}, doors ${[...wide]}`);
      if (none) grown++;
      if (none && says) gone++;
    }
  }
  assert.ok(shown > 1500 && found / hidden > 0.8, `${found} of ${hidden} found, ${shown} shown`);
  assert.ok(gone / grown > 0.9, `${gone} of ${grown} out of doors right by the walls`);
  assert.ok(right < 6, `${right} of 120 eyes see all round`);
});

test('in the street what grows is hidden by the houses like the rest', () => {
  const h = new Horizon();
  h.begin(0, 1.6, 0);
  h.within({ ways: [], corners: [-3, -3, 3, -3, 3, 3, -3, 3], doors: 0 });
  assert.equal(h.hides(1, 1, 2, 2, 0.5, true), true, 'a room without a window: no grass at all');
  assert.equal(h.hides(-2, -2, 2, 2, 0.5, true), true, 'nor in the square the home stands in');
  assert.equal(h.hides(-2, -2, 2, 2, 1.8, true), true);
  assert.equal(h.hides(1, 1, 2, 2, 0.5), false);
  assert.equal(h.hides(-2, -2, 2, 2, 0.5), false);
  h.begin(0, 1.6, 0);
  h.within({ ways: [[1, -0.2, 1, 0.2, -0.3]], corners: [-3, -3, 3, -3, 3, 3, -3, 3], doors: 0 }); // a window over a sill
  assert.equal(h.hides(-2, -2, 2, 2, 0.5, true), true, 'under its sill');
  assert.equal(h.hides(-6, -6, 6, 6, 0.5, true), false, 'over it, further off');
  h.begin(0, 1.6, 0);
  h.wall(8, -4, 8, 4, 3);
  assert.equal(h.hides(5, -1, 7, 1, 0.5, true), false, 'the next eye is out of doors again');
  assert.equal(h.hides(10, -1, 12, 1, 0.5, true), true);
});

test('each way out is found once, also where two rooms have a wall full of doors between them', () => {
  const between = Array.from({ length: 6 }, (_, i) => [0, 1, 5, 0.2 + i * 0.6, 5, 0.6 + i * 0.6, 0, 2.1, '', 1]);
  const windows = [[1, -1, 9, 1, 9, 3, 0.5, 2.3, '', 1], [0, -1, 1, 0, 2.5, 0, 0.9, 2.2, '', 1]];
  for (const u of [4.8, 3, 1]) {
    let ways = 0;
    assert.deepEqual(roomsSeen([...between, ...windows], [[2.5, 2], [7, 2]], 0, u, 2, () => false, 1.6, () => ways++), [0, 1]);
    assert.ok(ways >= 2 && ways <= 7, `${ways} ways out from ${u}`);
  }
});

test('two windows either side of a corner are one: the glass round it is a way out too', () => {
  const side = [0, -1, 3, 11.6, 3, 10.4, 3, 5.3, '', 1], front = [0, -1, 3.3, 12, 4.8, 12, 3, 5.3, '', 1], next = [0, -1, 4.8, 12, 6.6, 12, 3, 5.3, 'slider', 1];
  const other = [1, -1, 3.2, 11.7, 3.2, 10.6, 0, 2.6, '', 1], shut = [0, -1, 6.7, 11.8, 6.7, 10.9, 3, 5.3, 'solid', 0];
  const more = wider([side, front, next, other, shut]).slice(5);
  assert.deepEqual(more.map((o) => o.slice(0, 6)), [[0, -1, 3, 11.6, 3.3, 12]], 'not along one wall, not to another room, not to a closed door');
  // From inside, past the post that isn't there.
  const ways = (list) => { let hit = false; roomsSeen(list, [[6, 6]], 0, 6, 9, () => false, 4.6, (start, wide) => { const a = Math.atan2(11.8 - 9, 3.15 - 6); if ((((a - start) % 6.2832) + 6.2832) % 6.2832 < wide) hit = true; }); return hit; };
  assert.ok(ways(wider([side, front])));
  // Satin glass: as clear as the rest at the doorstep, nothing through it once one has been in for a moment, and no corner of its own either.
  const satin = [...side.slice(0, 9), 1, 1], out = (list) => { let n = 0; roomsSeen(list, [[6, 6]], 0, 6, 9, () => false, 4.6, () => n++); return n; };
  assert.equal(wider([satin])[0][9], 1);
  assert.equal(wider([satin], true)[0][9], 0);
  assert.ok(out(wider([satin])) > 0);
  assert.equal(out(wider([satin], true)), 0);
});
