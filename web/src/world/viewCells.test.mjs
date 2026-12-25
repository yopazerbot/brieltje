import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (spec, ctx, next) => next(spec.startsWith('./') && !/\.\w+$/.test(spec) ? `${spec}.ts` : spec, ctx) });
const { lookUp, mergeInCells, plain, planesOf, runAt } = await import('./viewCells.ts');

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A tile's worth of loose boxes and a gridded field, as the open data's blocks come: no index, corners written out. */
function piece(cx, cz, boxes, grid = 0) {
  const pos = [];
  const nor = [];
  const row = [];
  const push = (p, n, r) => {
    pos.push(...p);
    nor.push(...n);
    row.push(...r);
  };
  for (let b = 0; b < boxes; b++) {
    const g = new THREE.BoxGeometry(1 + 4 * rnd(), 1 + 6 * rnd(), 1 + 4 * rnd()).translate(cx + (rnd() - 0.5) * 200, 2, cz + (rnd() - 0.5) * 200).toNonIndexed();
    for (let i = 0; i < 36; i++) push([g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)], [g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i)], [b % 100, 1, 2]);
  }
  for (let i = 0; i < grid * grid; i++) {
    const [x, z, s] = [cx - 100 + ((i % grid) * 200) / grid, cz - 100 + (Math.floor(i / grid) * 200) / grid, 200 / grid];
    for (const [a, c] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) push([x + a * s, 0, z + c * s], [0, 1, 0], [9, 9, 9]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('row', new THREE.BufferAttribute(Int8Array.from(row), 3, true)); // three bytes: not in whole words
  return g;
}

/** Each triangle between two places of the index (or of the loose corners), its corners written out with all they carry, sorted. */
function triangles(g, a = 0, b = Infinity) {
  const n = Math.min(b, g.index ? g.index.count : g.attributes.position.count);
  const out = [];
  for (let i = a; i < n; i += 3) {
    out.push([0, 1, 2].map((c) => {
      const k = g.index ? g.index.getX(i + c) : i + c;
      return Object.values(g.attributes).map((t) => Array.from({ length: t.itemSize }, (_, q) => t.array[k * t.itemSize + q]).join()).join('/');
    }).join(' '));
  }
  return out.sort();
}

const per = [[piece(0, 0, 300, 40)], [], [piece(200, 0, 40), piece(210, 5, 200)], [piece(400, 0, 3, 60)]];
const made = mergeInCells(per);

test('the merged mesh has every triangle of every tile, once, in its tile', () => {
  assert.equal(made.offsets.length, per.length + 1);
  per.forEach((pieces, i) => {
    const had = pieces.flatMap((g) => triangles(g)).sort();
    assert.deepEqual(triangles(made.geometry, made.offsets[i], made.offsets[i + 1]), had, `tile ${i}`);
  });
});

test('the bytes that are read as shares (normalized) stay so, and the index is as small as it can be', () => {
  assert.equal(made.geometry.attributes.row.normalized, true);
  assert.ok(made.geometry.attributes.row.array instanceof Int8Array);
  assert.equal(made.geometry.attributes.position.count > 65535, made.geometry.index.array instanceof Uint32Array);
});

test('equal corners are one: a box keeps 24 of its 36, a grid about one a square', () => {
  const loose = per.flat().reduce((s, g) => s + g.attributes.position.count, 0);
  const boxes = 543 * 24;
  const grid = 40 * 40 + 60 * 60;
  const kept = made.geometry.attributes.position.count;
  assert.ok(kept < boxes + grid * 1.35, `${kept} of ${loose} corners kept`);
});

test('the cells lie one after the other over the whole index, none over two tiles, few of them full', () => {
  const { starts, boxes } = made.cells;
  assert.equal(starts[0], 0);
  assert.equal(starts.at(-1), made.geometry.index.count);
  assert.equal(boxes.length, (starts.length - 1) * 6);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] > starts[i - 1]);
  for (const o of made.offsets) assert.ok(starts.includes(o));
  assert.ok(starts.length > 40, `${starts.length - 1} cells`);
});

/** The runs in view of `camera`, and whether each corner of the mesh in the picture is in one. */
function seen(camera, start = 0, end = made.geometry.index.count, sides = false) {
  camera.updateMatrixWorld();
  const clip = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const runs = Array.from({ length: lookUp(made.cells, start, end, planesOf(clip.elements), sides) }, (_, i) => runAt(i));
  const at = new THREE.Vector4();
  const p = made.geometry.attributes.position;
  let missed = 0;
  for (let i = start; i < end; i++) {
    if (runs.some(([s, n]) => i >= s && i < s + n)) continue;
    const k = made.geometry.index.getX(i);
    at.set(p.getX(k), p.getY(k), p.getZ(k), 1).applyMatrix4(clip);
    if (Math.abs(at.x) < at.w && Math.abs(at.y) < at.w && (sides || Math.abs(at.z) < at.w)) missed++;
  }
  return { runs, missed, drawn: runs.reduce((s, [, n]) => s + n, 0) };
}

test('nothing in the picture is left out, whichever way you look, and most of the rest is', () => {
  let drawn = 0;
  for (let i = 0; i < 24; i++) {
    const camera = new THREE.PerspectiveCamera(50, 1.78, 0.05, 2000);
    camera.position.set(100 + 60 * Math.sin(i), 2 + (i % 5) * 9, 20 * Math.cos(i * 2));
    camera.lookAt(camera.position.x + Math.sin(i * 0.9), camera.position.y - 0.1 * (i % 4), camera.position.z + Math.cos(i * 0.9));
    const s = seen(camera);
    assert.equal(s.missed, 0);
    drawn += s.drawn / made.geometry.index.count / 24;
  }
  assert.ok(drawn < 0.55, `${(drawn * 100).toFixed(0)} percent drawn on average, all round`);
});

test('through the sun a cell counts by the four sides alone: what stands before the near plane still throws its shadow', () => {
  const sun = new THREE.OrthographicCamera(-20, 20, 20, -20, 1, 5);
  sun.position.set(10, 60, 10);
  sun.lookAt(10, 0, 10.001);
  assert.equal(seen(sun, 0, undefined, true).missed, 0);
  assert.ok(seen(sun, 0, undefined, true).drawn > 0);
  assert.equal(seen(sun).drawn, 0);
});

test('only between the shown tiles, joined where two cells follow each other', () => {
  const all = new THREE.OrthographicCamera(-1000, 1000, 1000, -1000, 1, 5000);
  all.position.set(0, 1000, 0);
  all.lookAt(0, 0, 0.001);
  const [a, b] = [made.offsets[2], made.offsets[3]];
  assert.deepEqual(seen(all, a, b).runs, [[a, b - a]]);
  assert.deepEqual(seen(all, a, a).runs, []);
});

test('a piece with something of its own is left to three', () => {
  const a = piece(0, 0, 2);
  const b = piece(0, 0, 2);
  assert.ok(plain([a, b]));
  b.deleteAttribute('row');
  assert.ok(!plain([a, b]));
  assert.ok(!plain([]));
});
