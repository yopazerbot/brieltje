import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// What lies and sounds in the snow: the prints' relief (world/printShapes.ts), where wheels and feet went (world/snowPaths.ts), a step's crunch (snowSteps.ts).
const { PRINTS, PRINT_KINDS, printHeight, printTiles } = await import('./printShapes.ts');
const { crossed, snowLines, snowStrips, Trails } = await import('./snowPaths.ts');
const { marketFeet } = await import('./marketFeet.ts');
const { crunch } = await import('../snowSteps.ts');

/** The same row of chances every time. */
function chances(seed) {
  let s = seed;
  return () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
}

test('a print goes as deep as it says, its rim stays low, and nothing of it reaches the edge of its tile', () => {
  for (const kind of PRINT_KINDS) {
    const { wide, long, deep, strip } = PRINTS[kind];
    let [low, high] = [0, 0];
    for (let i = 0; i <= 80; i++) {
      for (let j = 0; j <= 160; j++) {
        const [x, y] = [(i / 80 - 0.5) * wide, (j / 160 - 0.5) * long];
        const h = printHeight(kind, x, y);
        low = Math.min(low, h);
        high = Math.max(high, h);
        if (i === 0 || i === 80 || (!strip && (j === 0 || j === 160))) assert.ok(Math.abs(h) < 0.12 * deep, `${kind}: ${h} m at its tile's edge (${x}, ${y})`);
      }
    }
    assert.ok(low < -0.9 * deep && low > -1.001 * deep, `${kind} goes ${-low} m deep, not ${deep}`);
    assert.ok(high > 0.05 * deep && high < 0.45 * deep, `${kind}: a rim of ${high} m`);
  }
});

test("a wheel's strip goes on where its next piece begins", () => {
  for (const kind of PRINT_KINDS.filter((k) => PRINTS[k].strip)) {
    const { wide, long, deep } = PRINTS[kind];
    for (let i = 1; i < 40; i++) {
      const x = (i / 40 - 0.5) * wide;
      assert.ok(Math.abs(printHeight(kind, x, -long / 2) - printHeight(kind, x, long / 2)) < 0.25 * deep, `${kind}: a step at the seam, ${x} m from its middle`);
    }
  }
});

test('the tiles hold every kind, flat where there is no print', () => {
  const [w, h] = [32, 64];
  const bytes = printTiles(w, h);
  assert.equal(bytes.length, w * h * 4 * PRINT_KINDS.length);
  for (const kind of PRINT_KINDS) {
    const from = PRINTS[kind].layer * w * h * 4;
    let there = 0;
    for (let k = from; k < from + w * h * 4; k += 4) {
      if (bytes[k + 3] > 128) there++;
      if (bytes[k + 3] === 0) assert.ok(Math.abs(bytes[k] - 128) < 12 && Math.abs(bytes[k + 1] - 128) < 12, `${kind}: it leans where there is nothing`);
    }
    assert.ok(there > 0.12 * w * h && there < 0.95 * w * h, `${kind} fills ${there} of ${w * h}`);
  }
});

test('two ruts down a way that is driven, and none a second time down the street under it', () => {
  const along = (z, n = 13) => Array.from({ length: n }, (_, i) => [i * 4, z]).flat(); // (the traffic's ways have a point every few metres)
  const routes = [{ legs: [{ p: along(0) }] }];
  const wide = (a, b) => Array.from({ length: 13 }, () => [a, b]).flat();
  const lines = snowLines(routes, [{ p: along(1), w: wide(3, 3) }, { p: along(40), w: wide(2, 2) }]);
  assert.deepEqual(lines.map((l) => [l.p[0][1], l.side > 0, l.bare]), [[0, false, 1], [0, true, 1], [40, false, lines[2].bare], [40, true, lines[2].bare]]);
  assert.ok(lines[2].bare < 1 && lines[2].bare > 0.3, 'a quiet street keeps more of its snow');
  const s = snowStrips(lines);
  assert.ok(Math.max(...s.index) < s.at.length / 2);
  // Along x, so the two wheels lie to either side of z = 0, as far apart as a car's.
  const z = [...s.at].filter((_, i) => i % 2).slice(0, 4 * 13);
  assert.ok(Math.abs(Math.max(...z) - Math.min(...z) - 1.54) < 1e-5, `${Math.max(...z) - Math.min(...z)} m from wheel to wheel`);
});

test('on a quiet street the wheels keep to the paving, and on a path or where no car fits there is one line of feet', () => {
  const p = Array.from({ length: 21 }, (_, i) => [i * 3, 0]).flat();
  const street = (a, b, feet) => snowLines([], [{ p, w: Array.from({ length: 21 }, (_, k) => [typeof a === 'function' ? a(k) : a, b]).flat(), feet }]);
  // Paved 1 m to one side of its line and 2.6 m to the other: the wheels go down the middle of the paving, 0.8 m aside.
  const lines = street(1, 2.6);
  assert.equal(lines.length, 2);
  for (const l of lines) for (const [, z] of l.p) assert.ok(z + l.side + l.half < 1 && z + l.side - l.half > -2.6, `a wheel at ${z + l.side} m`);
  const path = street(1.1, 1.1, false);
  assert.deepEqual(path.map((l) => [l.side, l.p.length]), [[0, 21]]);
  assert.ok(path[0].half < 1.1 && path[0].bare < 1);
  assert.deepEqual(street(3, 3, true).map((l) => l.side), [0], 'a footpath, however wide');
  // It narrows half way: wheels, then feet, with no gap between them.
  const both = street((k) => (k < 10 ? 2 : 0.5), 0.9);
  assert.deepEqual(both.map((l) => l.side === 0), [false, false, true]);
  assert.equal(both[0].p.at(-1)[0], both[2].p[0][0]);
});

test('a car on a narrow street leaves its tracks on the paving, and crossing one it goes straight on', () => {
  const row = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();
  const street = { p: row(21, (i) => [i * 3, 0]), w: row(21, () => [1.6, 1.6]), q: row(21, () => [0, 0]) };
  const by = (leg, s = street) => snowLines([{ legs: [{ p: leg }] }], [s]).filter((l) => l.bare === 1);
  for (const l of by(row(20, (i) => [i * 3 + 1, 1.2]))) for (const [, z] of l.p) assert.ok(Math.abs(z + l.side) + l.half < 1.6, `a wheel at ${z + l.side} m of 1.6`);
  // With a pavement of 1 m beside it there is room: it stays where the car goes.
  for (const l of by(row(20, (i) => [i * 3 + 1, 1.2]), { ...street, q: row(21, () => [1, 0]) })) for (const [, z] of l.p) assert.ok(Math.abs(z - 1.2) < 1e-9);
  for (const l of by(row(20, (i) => [30.4, i * 3 - 30]))) for (const [x] of l.p) assert.equal(x, 30.4);
});

test('the steps of who went before: near their ways, foot after foot, the same every time and never a trampled square', () => {
  const { walks } = JSON.parse(readFileSync(new URL('../data/villagers.json', import.meta.url)));
  const [x, z] = [1000, -590];
  const first = new Trails(walks).near(x, z, 40, 900);
  const trails = new Trails(walks);
  trails.near(x + 300, z + 300, 40, 900);
  const again = trails.near(x, z, 40, 900);
  assert.ok(first.length > 100, `${first.length} steps in forty metres of street`);
  assert.deepEqual(again, first);
  assert.ok(new Trails(walks).near(x, z, 40, 60).length === 60);
  const squares = new Map();
  for (const s of first) {
    const key = `${Math.floor(s.x / 4)},${Math.floor(s.z / 4)}`;
    squares.set(key, (squares.get(key) ?? 0) + 1);
    let near = Infinity;
    for (const w of walks) {
      for (let k = 0; k + 3 < w.length; k += 2) {
        const [ax, az, bx, bz] = [w[k], w[k + 1], w[k + 2], w[k + 3]];
        const t = Math.max(0, Math.min(1, ((s.x - ax) * (bx - ax) + (s.z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
        near = Math.min(near, Math.hypot(s.x - ax - (bx - ax) * t, s.z - az - (bz - az) * t));
      }
    }
    assert.ok(near < 1.9, `a step ${near} m from any way`);
    assert.ok(s.size > 0.5 && s.size < 1.1 && s.deep > 0.3 && s.deep <= 0.86);
  }
  assert.ok(Math.max(...squares.values()) <= 9);
  const feet = first.filter((s) => !s.paw);
  const left = feet.filter((s) => s.left).length / feet.length;
  assert.ok(left > 0.4 && left < 0.6, `${left} of them left feet`);
});

test('at the market the snow is trodden down where the guests go and stand, and nowhere else', () => {
  const { walks } = JSON.parse(readFileSync(new URL('../data/villagers.json', import.meta.url)));
  const feet = marketFeet();
  assert.ok(feet.ways.length >= 4 && feet.spots.length >= 20, `${feet.ways.length} ways, ${feet.spots.length} spots`);
  const at = (t, x, z, r) => t.near(x, z, 60, 5000).filter((s) => Math.hypot(s.x - x, s.z - z) < r).length;
  const [quiet, busy] = [new Trails(walks), new Trails(walks, feet)];
  for (const [x, z] of feet.spots) assert.ok(at(busy, x, z, 1) >= 5, `${at(busy, x, z, 1)} steps where someone stands at ${x}, ${z}`);
  assert.ok(at(busy, 521, -765, 6) > 4 * Math.max(10, at(quiet, 521, -765, 6)));
  assert.equal(at(busy, 1000, -590, 30), at(quiet, 1000, -590, 30));
});

test('a step crunches twice, heel and ball, and has died away at its end', () => {
  const rate = 48000;
  const a = crunch(rate, chances(1));
  const b = crunch(rate, chances(2));
  const loud = (d, from, to) => Math.sqrt(d.slice(Math.round(from * rate), Math.round(to * rate)).reduce((s, v) => s + v * v, 0) / ((to - from) * rate));
  for (const d of [a, b]) {
    assert.ok(d.every(Number.isFinite));
    assert.ok(Math.abs(Math.max(...d.map(Math.abs)) - 1) < 1e-6);
    assert.ok(loud(d, 0, 0.01) < 0.01, 'nothing before the heel is down');
    assert.ok(loud(d, 0.012, 0.09) > 0.05 && loud(d, 0.14, 0.24) > 0.02, `${loud(d, 0.012, 0.09)} and ${loud(d, 0.14, 0.24)}`);
    assert.ok(loud(d, 0.345, 0.36) < 0.01, `${loud(d, 0.345, 0.36)} at its end`);
  }
  assert.notDeepEqual(a.slice(1000, 1100), b.slice(1000, 1100));
});

test('at a crossing the snow between the wheels is trodden away, over the whole street and its three metres', () => {
  const lines = crossed([{ x: 10, z: 5, u: [1, 0], w: [3, 2.5] }]);
  for (const l of lines) for (const [x, z] of l.p) assert.ok(Math.abs(x - 10) < 1e-9 && z >= 2.5 && z <= 8, `${x}, ${z}`);
  // How bare it is at so many metres along the street from its middle (world/snowTracks.ts: a soft hill, one and a half half widths to its foot).
  const bare = (d) => Math.max(...lines.map((l) => { const k = Math.min(1, Math.abs(d - l.side) / (l.half * 1.5)); return l.bare * (1 - k * k * (3 - 2 * k)); }));
  for (let d = -1.4; d <= 1.4; d += 0.1) assert.ok(bare(d) > 0.6, `${bare(d)} at ${d} m`);
  assert.ok(bare(2.2) < 0.05);
});
