// The beach crew (world/beach.ts, beachLow.ts), for the part of a game night for 16 and older. Yoshi: not sexual, and not naked. So:
// where swimwear covers a body there is no skin at all, in no shape, in no picture and in no file, not even under the cloth. All of
// them are adults: the runner, a teenager, isn't in these files. And how the game plays stays as it is: the usual zombies' skeletons,
// and no more triangles than they have.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const here = (path) => new URL(path, import.meta.url);
const bytes = (path) => readFileSync(here(`../../public/${path}`));

/** A .glb file's figures by name: what the file says of each, its points' numbers by attribute, its triangles. */
function figures(path) {
  const file = bytes(path), json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12))), start = 28 + file.readUInt32LE(12);
  const kinds = { 5120: ['readInt8', 1, 127], 5121: ['readUInt8', 1, 255], 5122: ['readInt16LE', 2, 32767], 5123: ['readUInt16LE', 2, 65535], 5125: ['readUInt32LE', 4, 1], 5126: ['readFloatLE', 4, 1] };
  const read = (n) => {
    const a = json.accessors[n], v = json.bufferViews[a.bufferView], wide = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], [get, size, most] = kinds[a.componentType];
    const at = start + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? wide * size;
    return Array.from({ length: a.count }, (_, i) => Array.from({ length: wide }, (_, c) => file[get](at + i * step + c * size) / (a.normalized ? most : 1)));
  };
  return new Map(json.nodes.filter((n) => n.mesh !== undefined).map((n) => {
    const p = json.meshes[n.mesh].primitives[0], idx = p.indices === undefined ? [] : read(p.indices).flat();
    return [n.name, { ...n.extras, at: Object.fromEntries(Object.entries(p.attributes).map(([k, i]) => [k, read(i)])), faces: Array.from({ length: idx.length / 3 }, (_, i) => idx.slice(i * 3, i * 3 + 3)) }];
  }));
}
const FILES = ['models/crowd_beach.glb', 'models/crowd_beach_low.glb'];
const crew = FILES.flatMap((file) => [...figures(file)].map(([name, f]) => ({ file, name, kind: name.split('_')[1], far: name.endsWith('_mid'), low: file.endsWith('_low.glb'), ...f })));
const usual = figures('models/horde.glb');

// The numbers of tools/crowd_layout.py and tools/beach_layout.py: what a face is, whose it is, which picture it has.
const SKIN = 0, [SKIN_W, BIKINI, SUIT, SKIN_M, WET] = [0, 1, 2, 3, 4];
/** What a triangle is on its kind's first or second look: 'skin', 'cloth' (anything else), or null where that look doesn't show it. */
function seen(f, t, second) {
  const i = f.faces[t][0];
  if (f.low) { // each point says it: whose it is, and whether it is skin on the first look (4) and on the second (8)
    const flag = Math.round(f.at._SECOND[i][3] * 255);
    return flag % 4 === (second ? 1 : 2) ? null : flag & (second ? 8 : 4) ? 'skin' : 'cloth';
  }
  const what = f.at.TEXCOORD_1[i][0], slot = what % 16, who = Math.floor(what / 16) - (slot > 14.5 ? 1 : 0);
  return who === (second ? 1 : 2) ? null : slot === SKIN && !(who === 3 && second) ? 'skin' : 'cloth';
}
/** Which of the pictures of their own a triangle has (-1: none of them). */
const own = (f, t) => (f.low ? -1 : Math.floor((f.at.TEXCOORD_1[f.faces[t][0]][1] + 2) / 64) - 1);
/** Points spread over a triangle: its place (or its place in a picture) at each. */
const SPREAD = [];
for (let a = 0; a <= 6; a++) for (let b = 0; a + b <= 6; b++) SPREAD.push([a / 6, b / 6, 1 - (a + b) / 6]);
const over = (f, t, key, w) => f.at[key][0].map((_, c) => f.faces[t].reduce((s, i, k) => s + f.at[key][i][c] * w[k], 0));
/** How far a triangle hangs on the arms (0 to 1). */
function arms(f, t) {
  const arm = f.bones.map((b) => /^(UpperArm|LowerArm|Hand)/.test(b));
  return Math.max(...f.faces[t].map((i) => f.at.JOINTS_0[i].reduce((s, b, c) => s + (arm[b] ? f.at.WEIGHTS_0[i][c] : 0), 0)));
}

/** Where the clothes of each look must cover (metres, a finger inside their edges): by the joints and the middle of the body. */
function covered(f, second) {
  const [shoulder, , , , , , hip, knee, foot] = f.joints.map((p) => p[1]), k = f.kind === 'big' ? 1.49 : 1;
  const mid = f.at.POSITION.filter((p) => Math.abs(p[0]) < 0.012 * k && p[1] > knee && p[1] < hip + 0.05);
  const crotch = Math.min(...mid.map((p) => p[1]));
  const between = (a, b) => ([, y]) => y > a && y < b;
  if (f.kind === 'overall') {
    // Below: from the legs' lines, which rise outward, to the waist. Above: a hand's breadth on either side of the chest.
    const legs = (x) => crotch - 0.012 + Math.max(0, Math.abs(x) - 0.06) * 0.95;
    const pants = ([x, y]) => Math.abs(x) < 0.2 && y > legs(x) && y < hip + 0.135;
    const top = ([x, y, z]) => z > 0.04 && Math.hypot(Math.abs(x) - 0.075, y - shoulder + 0.165) < 0.055;
    const suit = ([x, y]) => Math.abs(x) < 0.2 && y > legs(x) && y < shoulder - 0.2;
    return { zone: second ? (p) => suit(p) || top(p) : (p) => pants(p) || top(p), crotch };
  }
  if (f.kind === 'shirt') return { zone: second ? between(foot + 0.09, shoulder + 0.04) : between(hip + (knee - hip) * 0.33, hip + 0.04), crotch }; // the thigh goes a little way up into the trunks' leg
  // A shirt or a vest with shorts; the bathrobe, open in front above its belt.
  return { zone: second && f.kind === 'farmer' ? between(knee, hip + 0.26) : between(hip + (knee - hip) * 0.45, f.kind === 'big' ? hip + 0.23 : shoulder - 0.2), crotch }; // (round a vest's neck and armholes a row of the skin goes on under it)
}

test('they are the usual zombies in other clothes, all but the runner: the same skeletons, no more triangles', () => {
  const plain = figures('models/zombies.glb');
  for (const file of FILES) assert.deepEqual(crew.filter((f) => f.file === file).map((f) => f.name), ['overall', 'shirt', 'farmer', 'big'].flatMap((k) => [`zombie_${k}`, `zombie_${k}_mid`]), file);
  for (const f of crew) {
    const same = usual.get(f.name);
    assert.deepEqual([f.bones, f.joints], [same.bones, same.joints], `${f.file} ${f.name}: another skeleton`);
    const all = (g) => g.faces.length + (g.locks ? 2 * (g.locks.r - g.locks.n) : 0); // its hair with it
    const most = all(f.low ? plain.get(f.name.replace('_mid', '_lod1')) : same);
    assert.ok(all(f) <= most, `${f.file} ${f.name}: ${all(f)} triangles, more than ${most}`);
  }
});

test('where swimwear covers a body there is no skin in the shapes, not even under the cloth', () => {
  for (const f of crew) {
    for (const second of [false, true]) {
      const { zone } = covered(f, second);
      let cloth = 0;
      f.faces.forEach((_, t) => {
        const what = seen(f, t, second);
        if (!what || arms(f, t) > 0.3) return;
        const inside = SPREAD.map((w) => over(f, t, 'POSITION', w)).filter(zone);
        if (what === 'cloth') cloth += inside.length;
        else assert.equal(inside.length, 0, `${f.file} ${f.name}, its ${second ? 'second' : 'first'} look: skin at ${inside[0]?.map((v) => v.toFixed(3))}`);
      });
      assert.ok(cloth > 200, `${f.file} ${f.name}: hardly any cloth there (${cloth})`);
    }
  }
});

test('nor in the pictures: a skin has a flat blue grey in its place there', async () => {
  const module = { exports: {} };
  new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(here('../../public/basis/basis_transcoder.js'), 'utf8'))(module, module.exports, createRequire(import.meta.url), '', '');
  const basis = await module.exports({ wasmBinary: bytes('basis/basis_transcoder.wasm') });
  basis.initializeBasis();
  const file = new basis.KTX2File(new Uint8Array(bytes('models/crowd/beach.ktx2')));
  assert.ok(file.isValid() && file.startTranscoding(), 'beach.ktx2 reads');
  const side = file.getWidth(), RGBA = 13;
  const picture = (layer) => {
    const out = new Uint8Array(file.getImageTranscodedSizeInBytes(0, layer, 0, RGBA));
    assert.ok(file.transcodeImage(out, 0, layer, 0, RGBA, 0, -1, -1), `picture ${layer}`);
    return (u, v) => { // a place in the picture, from its first row down as in every .glb file
      const x = Math.floor((((u % 1) + 1) % 1) * side), y = Math.floor((((v % 1) + 1) % 1) * side);
      return out.subarray((y * side + x) * 4, (y * side + x) * 4 + 3);
    };
  };
  const skins = new Map([[SKIN_W, picture(SKIN_W)], [SKIN_M, picture(SKIN_M)]]);
  const deep = (zone, [x, y, z]) => [-0.025, 0, 0.025].every((d) => zone([x, y + d, z])); // a skin's picture goes on a little under an edge
  let looked = 0;
  for (const f of crew.filter((c) => !c.low)) {
    const zones = [covered(f, false).zone, covered(f, true).zone];
    f.faces.forEach((_, t) => {
      const mine = own(f, t);
      // A cloth that is cut from the body lies in its picture where the skin of that place would be.
      const body = [BIKINI, SUIT].includes(mine) ? SKIN_W : mine === WET ? SKIN_M : null;
      if (body === null || arms(f, t) > 0.3) return;
      for (const w of SPREAD.filter((s) => Math.min(...s) > 0.1)) {
        const p = over(f, t, 'POSITION', w);
        if (!(f.kind === 'overall' ? deep(zones[0], p) : deep(zones[0], p) && deep(zones[1], p))) continue;
        const [u, v] = over(f, t, 'TEXCOORD_0', w), [r, , b] = skins.get(body)(u, v);
        looked++;
        assert.ok(b > r, `${f.name}: the skin's picture has skin at ${u.toFixed(3)}, ${v.toFixed(3)}, which swimwear covers`);
      }
    });
  }
  assert.ok(looked > 2000, `only ${looked} places looked at`);
  file.close();
  file.delete();
});

test('what the page changes in the shaders is still there to change', () => {
  const text = (name) => readFileSync(here(`./${name}.ts`), 'utf8');
  const where = { beach: ['horde', 'crowd', 'clothFolds'], beachLow: ['zombies'] };
  for (const [name, from] of Object.entries(where)) {
    const all = [...from.map(text), '#include <common>', '#include <color_vertex>'].join('\n').replaceAll('\\n', '\n');
    const asked = [...text(name).matchAll(/inShader\([\w.]+, '((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replaceAll('\\n', '\n'));
    assert.ok(asked.length > 1, `${name}.ts changes nothing`);
    for (const a of asked) assert.ok(all.includes(a), `${name}.ts looks for ${JSON.stringify(a)}: in none of ${from.join(', ')}`);
  }
});

test('and gives nothing a name in there that is taken', () => {
  const text = (name) => readFileSync(here(`./${name}.ts`), 'utf8').replaceAll('\r', '');
  const glsl = (file, name) => new RegExp(`const ${name} = /\\* glsl \\*/ \`([^\`]*)\``).exec(text(file))[1];
  /** What a piece of shader declares in main() itself: float a = f(x, y), b = 2.0; */
  const names = (piece) => piece.split('\n').flatMap((line) => {
    let rest = /^(?:bool|int|float|vec[234]|mat[34]) (.*?);/.exec(line)?.[1] ?? '';
    while (/\([^()]*\)/.test(rest)) rest = rest.replace(/\([^()]*\)/g, '');
    return rest.split(',').map((one) => one.trim().split(/\W/)[0]).filter(Boolean);
  });
  const mine = names(glsl('beach', 'SAND')), theirs = ['VEST', 'PAINT'].flatMap((n) => names(glsl('zombies', n)));
  assert.ok(mine.includes('zMud') && theirs.includes('zShine'), `${mine} | ${theirs}`);
  assert.deepEqual(mine.filter((n, i) => theirs.includes(n) || mine.indexOf(n) !== i), []);
});
