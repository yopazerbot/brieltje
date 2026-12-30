// What villagers carry, as they are drawn with it, whatever they do and whichever figure they are: node --test src/world/villagerHold.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MARKET_PEOPLE } from '../../shared/marketPeople.mjs';
import { buildVillagers, villagerPose } from '../../shared/villagers.mjs';

registerHooks({
  resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } },
  load(url, c, n) {
    if (url.endsWith('.json')) return { format: 'json', shortCircuit: true, source: readFileSync(new URL(url), 'utf8') };
    return url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }).replaceAll('import.meta.env', '({ BASE_URL: "/", DEV: false })') } : n(url, c);
  },
});
// The page, as far as the villagers' modules look at it while they load.
const thing = () => new Proxy(function () {}, { get: (t, k) => (k === 'style' || k === 'dataset' ? {} : k === 'getContext' ? () => null : k === Symbol.toPrimitive ? () => '' : k in t ? t[k] : () => thing()), set: () => true });
globalThis.window ??= globalThis, globalThis.self ??= globalThis, globalThis.addEventListener ??= () => {}, globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }, globalThis.location ??= { search: '', hash: '', href: 'http://localhost/', pathname: '/' };
globalThis.document ??= { hidden: false, documentElement: { lang: '', style: {}, dataset: {}, classList: { add() {}, toggle() {}, remove() {} } }, body: thing(), createElement: thing, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} };
const { Villagers } = await import('./villagers.ts'), { crowdGeometry } = await import('./crowd.ts'), { MarketPeople } = await import('./marketPeople.ts');

const read = (path) => readFileSync(new URL(path, import.meta.url));
/** A model without its pictures, which Node can't open. */
function model(path) {
  const b = read(path), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const k of ['images', 'textures', 'samplers', 'materials']) delete j[k];
  for (const m of j.meshes) for (const p of m.primitives) delete p.material;
  const head = Buffer.from(JSON.stringify(j)), pad = Buffer.concat([head, Buffer.alloc(-head.length & 3, 32)]), out = Buffer.concat([b.subarray(0, 20), pad, b.subarray(20 + n)]);
  out.writeUInt32LE(out.length, 8), out.writeUInt32LE(pad.length, 12);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.length), '');
}
/** The villagers and their picture of bones, made as the game does. */
const me = Object.assign(Object.create(Villagers.prototype), { kinds: [], fars: [], group: new THREE.Group(), downs: new Map(), paints: new Map(), world: { groundAt: () => 0 }, cheap: () => false, crowdBase: null, palTex: new THREE.DataTexture(new Uint8Array(4), 1, 1) });
me.build(await model('../../public/models/villagers.glb'), await model('../../public/models/dogs.glb'));
const crowd = await model('../../public/models/crowd.glb'), KINDS = [...me.crowdBase.kinds.keys()], { image } = me.boneTex, { wrap, rowW } = me.crowdBase;
const start = (row) => Math.floor(row / wrap) * image.width * 4 + (row % wrap) * rowW * 4;

/** Everything a kind is drawn as: the light figure near and far, and each photoreal one near and further off. */
function figures(kind) {
  const of = me.crowdBase.kinds.get(kind), k = KINDS.indexOf(kind), all = [['light', me.kinds[k].mesh.geometry, 'uv'], ['light, far', me.fars[k].mesh.geometry, 'uv']];
  crowd.scene.traverse((o) => {
    if (!o.isMesh || o.userData.kind !== kind) return;
    delete o.userData.joints; // the limbs, for the folds in their clothes: not needed here
    all.push([o.name, (o.userData.made ??= crowdGeometry(o, (b) => of.bones.indexOf(`${kind}_${b}`), of.hold)), 'cWhat']);
  });
  return all.map(([name, geo, what]) => {
    const { position, skinIndex, skinWeight } = geo.attributes, u = geo.attributes[what], points = Array.from({ length: position.count }, (_, i) => i);
    const group = points.map((i) => (what === 'cWhat' && u.getX(i) > 30.5 && u.getX(i) < 31.5 ? 0 : Math.floor(u.getX(i) / 16))), slot = points.map((i) => Math.floor(u.getX(i)) % 16);
    const share = (i, bones) => [0, 1, 2, 3].reduce((w, c) => w + (bones.includes(of.bones[skinIndex.getComponent(i, c)]?.slice(kind.length + 1)) ? skinWeight.getComponent(i, c) : 0), 0);
    /** Where points are in row `row` of the picture. */
    const now = (ids, row) => {
      const o = start(row), m = Array.from({ length: rowW * 4 }, (_, i) => THREE.DataUtils.fromHalfFloat(image.data[o + i]));
      return ids.map((i) => {
        const p = new THREE.Vector3(), [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        for (let c = 0; c < 4; c++) {
          const w = skinWeight.getComponent(i, c), b = skinIndex.getComponent(i, c) * 12;
          if (w) p.x += w * (m[b] * x + m[b + 1] * y + m[b + 2] * z + m[b + 3]), p.y += w * (m[b + 4] * x + m[b + 5] * y + m[b + 6] * z + m[b + 7]), p.z += w * (m[b + 8] * x + m[b + 9] * y + m[b + 10] * z + m[b + 11]);
        }
        return p;
      });
    };
    const faces = Array.from({ length: geo.index.count / 3 }, (_, t) => [0, 1, 2].map((c) => geo.index.getX(t * 3 + c)));
    return { name, points, faces, group, slot, share, now, at: points.map((i) => new THREE.Vector3().fromBufferAttribute(position, i)) };
  });
}
/** The clip they have for `name` with something in the hand, and `n` rows of it. */
function rowsOf(kind, name, n) {
  const { clips } = me.crowdBase.kinds.get(kind), own = [`${name}Bg`, `${name.replace(/\d$/, '')}Bg`].find((c) => clips.has(c)) ?? name, c = clips.get(own);
  return { ...c, rows: Array.from({ length: n ?? c.frames }, (_, i) => c.row + Math.floor((i * c.frames) / (n ?? c.frames))) };
}
const middle = (list) => list.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(list.length), cm = (m) => `${(m * 100).toFixed(1)} cm`;
/** How far a point is from the skin of faces of three points each. */
const skinTo = (p, list) => { const t = new THREE.Triangle(), q = new THREE.Vector3(); let d = Infinity; for (let i = 0; i < list.length; i += 3) d = Math.min(d, t.set(list[i], list[i + 1], list[i + 2]).closestPointToPoint(p, q).distanceTo(p)); return d; };
const stickOf = (f) => f.points.filter((i) => f.slot[i] === 13 && f.share(i, ['HandR', 'HeldR']) > 0.5);
/** What they hold: its lowest points and its highest at rest, and the hand's skin round it. */
function heldBy(f, hand, mine) {
  const ys = mine.map((i) => f.at[i].y), [low, high] = [Math.min(...ys), Math.max(...ys)];
  return { low: mine.filter((i) => f.at[i].y < low + 0.02), high: mine.filter((i) => f.at[i].y > high - 0.03), skin: f.faces.filter((t) => t.every((i) => !f.group[i] && !mine.includes(i) && f.share(i, [hand]) > 0.5)).flat() };
}

test('a handbag hangs straight down from the fingers, and stands on the ground when both hands are needed', () => {
  const { clips } = me.crowdBase.kinds.get('woman');
  for (const f of figures('woman')) {
    const mine = f.points.filter((i) => f.group[i] === 2), { low, high, skin } = heldBy(f, 'HandL', mine);
    assert.ok(mine.length > 10);
    for (const name of clips.keys()) for (const row of rowsOf('woman', name, 8).rows) {
      const foot = middle(f.now(low, row)), top = middle(f.now(high, row)), up = top.clone().sub(foot).normalize(), least = Math.min(...f.now(low, row).map((p) => p.y));
      if (/^(Sit|Duck|Cheer)/.test(name)) assert.ok(Math.abs(least) < 0.03 && up.y > 0.99, `${f.name}, ${name}: ${cm(least)} over the ground`);
      else {
        assert.ok(up.angleTo(new THREE.Vector3(0, 1, 0)) < 0.25, `${f.name}, ${name}: ${(up.angleTo(new THREE.Vector3(0, 1, 0)) * 57.3).toFixed(0)} degrees off`);
        const off = skinTo(top, f.now(skin, row)); // (a light figure's fingers are straight: in a run, the hand level, the bag hangs beside them)
        assert.ok(off < (/^light/.test(f.name) && /^(Run|Jog|Trot)/.test(name) ? 0.075 : 0.035), `${f.name}, ${name}: ${cm(off)} from the hand`);
      }
    }
  }
});

test('an old one’s stick stands on the ground: still where they stand and sit, put down at each step where they walk', () => {
  const { clips } = me.crowdBase.kinds.get('elder');
  for (const f of figures('elder')) {
    const mine = stickOf(f), { low, high, skin } = heldBy(f, 'HandR', mine);
    assert.ok(mine.length > 6);
    let long = 0;
    for (const name of clips.keys()) {
      if (name.endsWith('Bg')) continue;
      const { rows, dist, frames } = rowsOf('elder', name), feet = rows.map((r) => f.now(low, r)), ends = feet.map(middle), up = feet.map((l) => Math.min(...l.map((p) => p.y))), what = `${f.name}, ${name}`;
      rows.forEach((r, i) => {
        if (i % 6) return;
        const top = middle(f.now(high, r)), l = top.distanceTo(ends[i]);
        long ||= l;
        assert.ok(Math.abs(l / long - 1) < 0.03, `${what}: ${cm(l)} long, it was ${cm(long)}`);
        assert.ok(skinTo(top, f.now(skin, r)) < 0.035, `${what}: ${cm(skinTo(top, f.now(skin, r)))} from the hand`);
      });
      assert.ok(Math.min(...up) > -0.012, `${what}: ${cm(Math.min(...up))} under the ground`);
      const down = up.map((y) => y < 0.012), step = dist / frames;
      const least = name === 'Idle3' ? 0.045 : 0.02; // (looking round behind them, an arm is a little short)
      if (!dist) assert.ok(Math.max(...up) < least && ends.every((p) => p.distanceTo(ends[0]) < least), `${what}: ${cm(Math.max(...up))} up, it stays where it is`);
      else {
        assert.ok(down.filter(Boolean).length > frames * 0.45 && Math.max(...up) > 0.03, `${what}: down for ${down.filter(Boolean).length} of ${frames}, up to ${cm(Math.max(...up))}`);
        ends.forEach((p, i) => { if (up[i] < 0.007 && up[(i + 1) % frames] < 0.007) assert.ok(Math.abs(p.z - ends[(i + 1) % frames].z - step) < 0.008, `${what}: it slides ${cm(p.z - ends[(i + 1) % frames].z - step)}`); });
      }
    }
  }
});

test('at the market their hand stays on the stick while they lean over a counter', () => {
  const set = buildVillagers(JSON.parse(read('../data/villagers.json'))), { lines, at, skins } = me.forHands;
  const market = new MarketPeople(set, { tex: me.boneTex, at }, lines, skins, KINDS, [1.79, 1.67, 1.66, 1.71, 1.18, 1.75, 0.6]), all = figures('elder'), pose = { x: 0, z: 0, yaw: 0, hx: 0, hz: 1, speed: 0, here: true, road: false, sit: false, talk: false };
  let seen = 0;
  for (const def of set.list.filter((d) => d.what === 'market' && MARKET_PEOPLE[d.market].kind === 2)) for (let T = 100600; T < 100720; T += 4.3) {
    const p = villagerPose(set, def.id, T, { ...pose }), from = rowsOf('elder', 'Idle').row, inst = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, 5, p.z);
    if (p.speed) continue;
    for (const f of [all[0], all[2]]) {
      market.begin(T, 1, null);
      const row = market.person({ id: def.id, def, kind: 2, x: p.x, y: 5, z: p.z, yaw: p.yaw, scale: 1, speed: 0, stop: p.stop, since: p.since }, false, true, from, from, 0, inst, 5, f !== all[0]);
      market.end();
      if (row < 0) continue;
      const { low, high, skin } = heldBy(f, 'HandR', stickOf(f));
      const foot = Math.min(...f.now(low, row).map((q) => q.y)), top = middle(f.now(high, row)), was = middle(f.now(high, from));
      assert.ok(Math.abs(foot) < 0.012, `${f.name} at ${T}: ${cm(foot)} over the ground`);
      assert.ok(skinTo(top, f.now(skin, row)) < 0.035 && top.distanceTo(was) < 0.01, `${f.name} at ${T}: ${cm(skinTo(top, f.now(skin, row)))} from the hand`);
      seen++;
    }
  }
  assert.ok(seen > 5, `${seen}`);
});

test('a man’s shoulder bag is clear of his arms, and its strap goes over the shoulder, the chest and the back', () => {
  for (const f of figures('man')) {
    const mine = f.points.filter((i) => f.group[i] === 2), solid = mine.filter((i) => f.share(i, ['Hips']) > 0.99), strap = mine.filter((i) => !solid.includes(i)), box = new THREE.Box3().setFromPoints(solid.map((i) => f.at[i]));
    const arms = f.points.filter((i) => !f.group[i] && f.share(i, ['UpperArmL', 'LowerArmL', 'HandL', 'UpperArmR', 'LowerArmR', 'HandR']) > 0.5), hips = f.points.find((i) => solid.includes(i)), size = box.getSize(new THREE.Vector3());
    assert.ok(size.x > 0.15 && size.y > 0.15 && Math.min(size.x, size.z) > 0.05, `${f.name}: a bag`);
    // What goes with the hips keeps its place beside the bag: from there where the arms are.
    const { rows: [rest] } = rowsOf('man', 'Idle'), bone = me.crowdBase.kinds.get('man').bones.indexOf('man_Hips') * 12, hip = (row) => new THREE.Matrix4().set(...Array.from({ length: 12 }, (_, i) => THREE.DataUtils.fromHalfFloat(image.data[start(row) + bone + i])), 0, 0, 0, 1).invert();
    assert.ok(hips !== undefined && Number.isFinite(rest));
    for (const name of ['Idle', 'Idle2', 'Idle3', 'Talk', 'Talk2', 'Wave', 'Walk', 'Walk2', 'Walk3', 'Stroll', 'Stroll2']) for (const row of rowsOf('man', name, 12).rows) {
      const back = hip(row);
      let in_ = 0;
      for (const p of f.now(arms, row)) if (box.containsPoint(p.applyMatrix4(back))) in_ = Math.max(in_, Math.min(p.x - box.min.x, box.max.x - p.x, p.y - box.min.y, box.max.y - p.y, p.z - box.min.z, box.max.z - p.z));
      assert.ok(in_ < 0.018, `${f.name}, ${name}: an arm ${cm(in_)} in the bag`);
    }
    const at = strap.map((i) => f.at[i]), on = f.points.map((i) => !f.group[i] && f.share(i, ['Hips', 'Spine', 'Chest', 'ClavicleL', 'ClavicleR', 'Neck', 'UpperLegL', 'UpperLegR']) > 0.3);
    const worn = f.faces.filter((t) => t.every((i) => on[i])).map((t) => new THREE.Triangle(...t.map((i) => f.at[i]))), q = new THREE.Vector3(), far = (p) => worn.reduce((d, t) => Math.min(d, t.closestPointToPoint(p, q).distanceTo(p)), Infinity);
    assert.ok(Math.max(...at.map((p) => p.y)) > 1.45 && at.some((p) => p.x > 0.05 && p.y > 1.45), `${f.name}: over the left shoulder`);
    assert.ok(at.some((p) => p.z > 0.12 && p.y > 1.2) && at.some((p) => p.z < -0.08 && p.y > 1.2), `${f.name}: in front and behind`);
    for (const p of at) assert.ok(far(p) < 0.05, `${f.name}: the strap ${cm(far(p))} from what he wears, at ${p.toArray().map((x) => x.toFixed(2))}`);
  }
});

// (30 Dec 2026: at the LAN party's tables the jeans came out through a jumper's back, 52 cm2 of them, and further off also of who
// walks; tools/crowd.py `goes_along` and `stays_under`. `SAY=1` tells how much there is.)
test('their trousers stay under a jumper or a jacket when they sit down, crouch, walk and run', () => {
  const ray = new THREE.Ray(), hit = new THREE.Vector3();
  let seen = 0;
  for (const kind of KINDS.filter((k) => k !== 'dog' && k !== 'cyclist')) for (const f of figures(kind)) {
    if (!/_(jumper|jacket)/.test(f.name)) continue;
    const [top, legs] = [2, 3].map((s) => f.faces.filter((t) => f.slot[t[0]] === s && !f.group[t[0]])); // tools/crowd_layout.py
    const look = (at, t) => { const [a, b, c] = t.map((i) => at[i]), n = b.clone().sub(a).cross(c.clone().sub(a)); return { p: middle([a, b, c]), cm2: (n.length() / 2) * 1e4, n: n.normalize() }; };
    const meets = (at, p, way, far) => (ray.set(p, way), top.some((t) => at[t[0]].distanceToSquared(p) < 0.0169 && ray.intersectTriangle(...t.map((i) => at[i]), false, hit) && hit.distanceTo(p) < far));
    const under = legs.filter((t) => { const { p, n } = look(f.at, t); return meets(f.at, p, n, 0.06); });
    assert.ok(under.length > 2, `${f.name}: ${under.length} faces of the trousers lie under it`);
    for (const name of ['Sit', 'Sit2', 'Duck', 'Walk', 'Run'].filter((n) => me.crowdBase.kinds.get(kind).clips.has(n))) { // (nobody old crouches)
      const most = Math.max(...rowsOf(kind, name, 3).rows.map((row) => {
        const at = f.now(f.points, row);
        return under.reduce((sum, t) => { const { p, cm2, n } = look(at, t); return sum + (!meets(at, p, n, 0.08) && meets(at, p, n.negate(), 0.05) ? cm2 : 0); }, 0);
      }));
      if (process.env.SAY) console.log(`${f.name}, ${name}: ${most.toFixed(1)} cm2`);
      assert.ok(most < (/jacket/.test(f.name) ? 26 : 10), `${f.name}, ${name}: ${most.toFixed(1)} cm2 of the trousers came through`);
      seen++;
    }
  }
  assert.ok(seen > 60);
});
