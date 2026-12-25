// The house on the field side has every curtain drawn (Yoshi, 25 Dec 2026: privacy). From outside, through any of its panes and at
// any angle one can stand at, the first thing behind the glass is linen: no gap at an end, at a corner, over or under it
// (tools/field_house_fine.py DRAWN).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (p) => readFileSync(new URL(p, import.meta.url));
const { panes, floor } = JSON.parse(read('../../../data/field_house.json').toString());
/** How far (m) the linen hangs behind the glass at most, folds and all; and the rooms' ceiling upstairs: a black strip before the glass hides what is over it. */
const HANGS = 0.36, UPSTAIRS = 6.17;

/** The meshes of a .glb: their corners in its own space, their triangles, and which row of the palette each corner takes. */
function meshes(file) {
  const raw = read(file);
  const json = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString());
  const bin = raw.subarray(28 + raw.readUInt32LE(12));
  const list = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView];
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const [bytes, get] = { 5126: [4, 'readFloatLE'], 5125: [4, 'readUInt32LE'], 5123: [2, 'readUInt16LE'], 5122: [2, 'readInt16LE'], 5121: [1, 'readUInt8'], 5120: [1, 'readInt8'] }[a.componentType];
    const step = v.byteStride || size * bytes, at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const most = a.normalized ? { 5122: 32767, 5123: 65535, 5120: 127, 5121: 255 }[a.componentType] : 1;
    return { size, data: Float64Array.from({ length: a.count * size }, (_, k) => bin[get](at + Math.floor(k / size) * step + (k % size) * bytes) / most) };
  };
  return json.nodes.filter((n) => n.mesh !== undefined).map((n) => {
    const { attributes: t, indices } = json.meshes[n.mesh].primitives[0];
    const p = list(t.POSITION).data, [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0];
    assert.ok(!n.matrix && !n.rotation, `${n.name}: only moved and scaled`);
    for (let i = 0; i < p.length; i += 3) (p[i] = p[i] * sx + tx), (p[i + 1] = p[i + 1] * sy + ty), (p[i + 2] = p[i + 2] * sz + tz);
    const m = t._MAT === undefined ? null : list(t._MAT);
    return { name: n.name, p, f: list(indices).data, row: (i) => Math.round(m.data[i * m.size]) };
  });
}

test('nobody looks into the house on the field side: a drawn curtain behind every pane', () => {
  const file = '../../public/models/field_house_fine.glb';
  const raw = read(file);
  const json = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString());
  const { palette } = [json.scenes?.[0]?.extras, ...json.nodes.map((n) => n.extras)].find((e) => e?.palette);
  const linen = palette.findIndex(([colour]) => colour === '#cfc7b8');
  assert.ok(linen >= 0);
  const behind = meshes(file).filter((m) => m.name === 'hf_within' || m.name === 'hf_rooms');
  assert.equal(behind.length, 2);
  const tris = [];
  for (const m of behind) for (let i = 0; i < m.f.length; i += 3) {
    const [a, b, c] = [m.f[i], m.f[i + 1], m.f[i + 2]].map((k) => [m.p[3 * k], m.p[3 * k + 1], m.p[3 * k + 2]]);
    tris.push({ a, u: b.map((v, k) => v - a[k]), v: c.map((v, k) => v - a[k]), cloth: m.name === 'hf_within' && m.row(m.f[i]) === linen, box: [0, 1, 2].map((k) => [Math.min(a[k], b[k], c[k]), Math.max(a[k], b[k], c[k])]) });
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let seed = 11;
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  assert.equal(panes.length, 12);
  for (const pane of panes) {
    // The model's own axes: x along the front, y up from its floor, z against the way into the garden.
    const [au, av] = pane.a, [bu, bv] = pane.b, [ou, ov] = pane.out;
    const long = Math.hypot(bu - au, bv - av), along = [(bu - au) / long, 0, -(bv - av) / long], out = [ou, 0, -ov];
    const near = tris.filter(({ box }) => box[1][1] > pane.y0 - 0.4 + floor.model && box[1][0] < pane.y1 + 0.4 + floor.model);
    for (let n = 0; n < 160; n++) {
      const s = (0.03 + 0.94 * (n < 40 ? (n % 2) : chance())) * long, y = pane.y0 + 0.05 + ((pane.y0 > 3 ? UPSTAIRS : pane.y1 - 0.05) - pane.y0 - 0.05) * chance();
      const o = [au + along[0] * s - out[0] * (pane.depth + 0.004), y + floor.model, -av + along[2] * s - out[2] * (pane.depth + 0.004)];
      const side = Math.tan((chance() * 2 - 1) * 1.36), up = Math.tan((chance() * 1.5 - 0.7) * 0.9); // to 78 degrees aside; from above and from below
      const d = [along[0] * side - out[0], up, along[2] * side - out[2]];
      // Along the glass the terrace's own slab, which lies in the house's model, is the floor.
      let first = d[1] < 0 ? (floor.model - o[1]) / d[1] : Infinity, cloth = false;
      for (const t of near) {
        const h = cross(d, t.v), e = dot(t.u, h);
        if (Math.abs(e) < 1e-12) continue;
        const w = [o[0] - t.a[0], o[1] - t.a[1], o[2] - t.a[2]], p = dot(w, h) / e;
        if (p < -1e-6 || p > 1 + 1e-6) continue;
        const q = cross(w, t.u), r = dot(d, q) / e;
        if (r < -1e-6 || p + r > 1 + 1e-6) continue;
        const far = dot(t.v, q) / e;
        if (far > 1e-4 && far < first) (first = far), (cloth = t.cloth);
      }
      // At the glass corner one also looks in at one side and out at the other, before the curtains.
      const outside = panes.some((q) => {
        if (q === pane) return false;
        const flat = q.out[0] ? 0 : 2, sign = q.out[0] || -q.out[1], face = flat ? -q.a[1] : q.a[0];
        const far = (face - sign * q.depth - o[flat]) / d[flat];
        const other = o[2 - flat] + d[2 - flat] * far, [e, f] = flat ? [q.a[0], q.b[0]] : [-q.a[1], -q.b[1]];
        const high = o[1] + d[1] * far - floor.model;
        return far > 0 && far < first && other > Math.min(e, f) - 0.05 && other < Math.max(e, f) + 0.05 && high > q.y0 - 0.05 && high < q.y1 + 0.05;
      });
      if (outside) continue;
      // A wall, the floor or the ceiling between some glass and its linen is no gap either.
      const hit = o.map((v, k) => v + d[k] * first);
      const before = panes.some((q) => {
        const flat = q.out[0] ? 0 : 2, sign = q.out[0] || -q.out[1];
        const deep = sign * ((flat ? -q.a[1] : q.a[0]) - hit[flat]) - q.depth;
        const [e, f] = flat ? [q.a[0], q.b[0]] : [-q.a[1], -q.b[1]];
        return deep > -0.05 && deep < HANGS && hit[2 - flat] > Math.min(e, f) - HANGS && hit[2 - flat] < Math.max(e, f) + HANGS;
      });
      assert.ok(cloth || before, `${pane.id}: ${s.toFixed(2)} m along, ${y.toFixed(2)} m up, a look into the room as far as ${hit.map((v) => v.toFixed(2)).join(', ')}`);
    }
  }
});
