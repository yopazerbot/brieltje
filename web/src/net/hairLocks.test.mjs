import assert from 'node:assert/strict';
import test from 'node:test';
import { bytesOf, stripsOf, wayOf } from './hairLocks.ts';

const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);

/** Packs locks as tools/hair_cards.py `Head.packed` does. */
function pack(locks) {
  const n = locks.length, r = locks.reduce((s, l) => s + l.rows.length, 0);
  const raw = new ArrayBuffer(n * 7 + r * 15), binds = [];
  const wide = new Uint16Array(raw, 0, n), step = new Int16Array(raw, n * 2, r * 3), own = new Uint8Array(raw, n * 2 + r * 6, n * 5), each = new Uint8Array(raw, n * 7 + r * 6, r * 9);
  let q = 0;
  locks.forEach((l, i) => {
    wide[i] = Math.round(l.wide * 40000);
    [l.rows.length, l.cell + (l.mirrored ? 32 : 0), l.tone, Math.round(l.full * 255), Math.round(l.end * 255)].forEach((x, c) => (own[c * n + i] = x));
    let p = [0, 0, 0], b = new Array(9).fill(0);
    for (const row of l.rows) {
      const at = row.at.map((x) => Math.round(x * 8192)), key = JSON.stringify(row.bind);
      if (!binds.includes(key)) binds.push(key);
      const now = [...bytesOf(row.out), ...bytesOf(row.across), Math.round((row.long ?? 1) * 160), row.light, Math.round(row.down * 255), binds.indexOf(key), row.group ?? 0];
      at.forEach((x, c) => (step[c * r + q] = x - p[c]));
      now.forEach((x, c) => (each[c * r + q] = x - b[c])); // a byte holds it modulo 256
      [p, b] = [at, now];
      q++;
    }
  });
  return [raw, { n, r, binds: binds.map((b) => JSON.parse(b)) }];
}

const head = [5, 0, 0, 0, 255, 0, 0, 0], neck = [5, 4, 0, 0, 130, 125, 0, 0];
const hanging = {
  wide: 0.02, cell: 10, mirrored: false, tone: 120, full: 0.4, end: 0.5,
  rows: [0, 1, 2, 3, 4, 5].map((i) => ({ at: [0.08, 1.7 - 0.05 * i, 0.01], out: [1, 0, 0], across: [0, 0, 1], light: 200 - 20 * i, down: i / 5, bind: i < 3 ? head : neck, group: i ? 0 : 10 })),
};
const lying = {
  wide: 0.01, cell: 31, mirrored: true, tone: 66, full: 0, end: 1,
  rows: [0, 1, 2].map((i) => ({ at: [-0.02 - 0.02 * i, 1.8, -0.03], out: [0, 1, 0], across: [0, 0, -1], long: 0.8, light: 255, down: i / 2, bind: head, group: 9 })),
};

test('a way keeps its direction in two bytes', () => {
  for (const v of [[1, 0, 0], [0, -1, 0], [0, 0, -1], [0.3, -0.5, 0.81], [-0.6, 0.2, -0.77], [-0.01, -0.99, -0.1]]) {
    const l = Math.hypot(...v), back = wayOf(...bytesOf(v));
    assert.ok(back.reduce((s, x, c) => s + (x * v[c]) / l, 0) > 0.9995, `${v} came back as ${back}`);
  }
});

test('each lock becomes a strip along its line', () => {
  const [raw, locks] = pack([hanging, lying]);
  const s = stripsOf(raw, locks);
  assert.equal(s.position.length / 3, 18);
  assert.equal(s.index.length / 3, 5 * 2 + 2 * 2);
  let i = 0;
  for (const l of [hanging, lying]) {
    for (const [r, row] of l.rows.entries()) {
      const a = [...s.position.subarray(i * 3, i * 3 + 3)], b = [...s.position.subarray(i * 3 + 3, i * 3 + 6)];
      for (let c = 0; c < 3; c++) near((a[c] + b[c]) / 2, row.at[c], 1e-4, `row ${r}, the middle`);
      const wide = l.wide * (row.long ?? 1) * (r / (l.rows.length - 1) < 0.8 ? 1 : l.end);
      near(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), wide, 1e-4, `row ${r}, its width`);
      for (const k of [i, i + 1]) {
        assert.ok(row.out.reduce((q, x, c) => q + (x * s.normal[k * 4 + c]) / 127, 0) > 0.85, `row ${r} faces outward`);
        assert.deepEqual([...s.joints.subarray(k * 4, k * 4 + 4), ...s.weights.subarray(k * 4, k * 4 + 4)], row.bind);
        assert.deepEqual([...s.what.subarray(k * 2, k * 2 + 2)], [1 + 16 * (row.group ?? 0), 20]);
        assert.deepEqual([s.lock[k * 4], s.lock[k * 4 + 3]], [row.light, l.tone]);
      }
      i += 2;
    }
  }
});

test('its picture: the right cell, root at the top, mirrored where asked', () => {
  const [raw, locks] = pack([hanging, lying]);
  const { at } = stripsOf(raw, locks);
  for (let i = 0; i < 12; i++) assert.ok(at[i * 2] > 2 / 8 && at[i * 2] < 3 / 8 && at[i * 2 + 1] > 1 / 4 && at[i * 2 + 1] < 2 / 4, `point ${i} of the first at ${at[i * 2]}, ${at[i * 2 + 1]}`);
  for (let i = 12; i < 18; i++) assert.ok(at[i * 2] > 7 / 8 && at[i * 2 + 1] > 3 / 4, `point ${i} of the second at ${at[i * 2]}, ${at[i * 2 + 1]}`);
  assert.ok(at[0] < at[2], 'left, then right');
  assert.ok(at[24] > at[26], 'the other way round');
  assert.ok(at[1] < at[11 * 2 + 1], 'from the root down');
});

test('no triangle joins two locks', () => {
  const [raw, locks] = pack([lying, hanging, lying]);
  const { index } = stripsOf(raw, locks);
  const of = (i) => (i < 6 ? 0 : i < 18 ? 1 : 2);
  for (let t = 0; t < index.length; t += 3) assert.ok(of(index[t]) === of(index[t + 1]) && of(index[t]) === of(index[t + 2]), `triangle ${t / 3}`);
});
