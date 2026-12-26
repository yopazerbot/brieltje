// The new horse's coat, hair and tack (world/horseCoat.ts, horseHair.ts, horseTack.ts): each of their pieces of shader
// lands in three's own, and the numbers tools/horse_fine.py writes down arrive under the names the shaders read.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve: (s, ctx, next) => next(/^\.\.?\//.test(s) && !/\.\w+$/.test(s) ? `${s}.ts` : s, ctx),
  load: (url, ctx, next) => {
    if (!/\.(ts|json)$/.test(url)) return next(url, ctx);
    const text = readFileSync(new URL(url), 'utf8');
    return { format: 'module', shortCircuit: true, source: url.endsWith('.ts') ? stripTypeScriptTypes(text, { mode: 'transform' }) : `export default ${text}` };
  },
});
// No page here: whatever these ask of one is there and does nothing.
const nothing = () => new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : nothing()), set: () => true, apply: nothing, construct: nothing,
});
Object.assign(globalThis, { window: globalThis, document: nothing(), location: { search: '', pathname: '/', href: 'http://game/' }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } });
const THREE = await import('three');
const { horseCoat, horseGeometry } = await import('./horseCoat.ts');
const { horseHair, hairGeometry } = await import('./horseHair.ts');
const { horseTack, tackGeometry } = await import('./horseTack.ts');

const LOOK = {
  coat: '#5e3520', belly: '#86593a', points: '#120d0b', mane: '#120e0c', tail: '#120e0c', dark: 1, dapple: 0, face: [0.03, 0, 0, 0.012], socks: [0, 0, 0.17, 0], gloss: 1, seed: 1,
};
const block = new THREE.Data3DTexture(new Uint8Array(2), 1, 1, 1);
const pictures = { normal: new THREE.Texture(), coat: new THREE.Texture(), hair: new THREE.Texture() };

/** The material's shader as three hands it over, and every line three's own had that is still there. */
function built(material) {
  const from = THREE.ShaderLib.physical;
  const shader = { uniforms: {}, vertexShader: from.vertexShader, fragmentShader: from.fragmentShader };
  let missed = [];
  const replace = String.prototype.replace;
  // A chunk three has renamed would leave the horse a plain white one, without a word.
  String.prototype.replace = function (what, by) {
    if (typeof what === 'string' && what.startsWith('#include') && !this.includes(what)) missed.push(what);
    return replace.call(this, what, by);
  };
  try {
    material.onBeforeCompile(shader, null);
  } finally {
    String.prototype.replace = replace;
  }
  return { shader, missed };
}

/** The uniforms a piece of shader asks for, and does not get. */
function lacking({ uniforms, vertexShader, fragmentShader }, also) {
  const known = new Set([...Object.keys(uniforms), ...also]);
  const asked = [...`${vertexShader}\n${fragmentShader}`.matchAll(/^\s*uniform\s+(?:(?:low|medium|high)p\s+)?\w+\s+([^;]+);/gm)].flatMap((m) => m[1].split(',').map((n) => n.trim().replace(/\[.*/, '')));
  return asked.filter((n) => !known.has(n));
}

const shared = { uShells: { value: 6 }, uLong: { value: 1 } };
const blown = { uSwing: { value: new THREE.Vector3() }, uGust: { value: new THREE.Vector3() }, uTime: { value: 0 } };
const TACK = { leather: '#4a2a17', seat: '#3c2214', cloth: '#1d2b44', edge: '#cfc6b0', metal: '#bdbcb8' };
const all = {
  'the coat from close by': () => horseCoat(LOOK, shared, block, pictures, false),
  'the coat in shells': () => horseCoat(LOOK, shared, block, pictures, true),
  'the coat from further off': () => horseCoat(LOOK, shared, block, null, false),
  'mane and tail': () => horseHair(LOOK, blown, pictures),
  tack: () => horseTack(TACK, block),
};

for (const [name, make] of Object.entries(all)) {
  test(`${name}: its shader fits three's`, () => {
    const { shader, missed } = built(make());
    assert.deepEqual(missed, [], 'three has these no more');
    const own = Object.keys(THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms));
    // (what the renderer itself fills in)
    const by = ['isOrthographic', 'viewMatrix', 'cameraPosition', 'opacity'];
    assert.deepEqual(lacking(shader, [...own, ...by]), []);
  });
}

test('three kinds of coat are three programs, two horses of a kind one', () => {
  const key = (m) => m.customProgramCacheKey();
  const [near, fur, mid] = [all['the coat from close by'](), all['the coat in shells'](), all['the coat from further off']()];
  assert.equal(new Set([key(near), key(fur), key(mid)]).size, 3);
  assert.equal(key(near), key(horseCoat({ ...LOOK, coat: '#703e21', seed: 2 }, shared, block, pictures, false)));
});

test("the model's numbers get the names the shaders read", () => {
  const b = readFileSync(new URL('../../public/models/horse_fine.glb', import.meta.url));
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  const size = { VEC2: 2, VEC3: 3, VEC4: 4, SCALAR: 1 };
  const loaded = (name) => {
    const geo = new THREE.BufferGeometry();
    const own = { POSITION: 'position', TEXCOORD_0: 'uv', JOINTS_0: 'skinIndex', WEIGHTS_0: 'skinWeight' }; // as three's loader names them
    for (const [k, i] of Object.entries(json.meshes.find((m) => m.name === name).primitives[0].attributes)) {
      geo.setAttribute(own[k] ?? k.toLowerCase(), new THREE.BufferAttribute(new Float32Array(3 * size[json.accessors[i].type]), size[json.accessors[i].type]));
    }
    geo.setIndex([0, 1, 2]);
    return geo;
  };
  const reads = (m) => [...built(m).shader.vertexShader.matchAll(/^\s*attribute\s+\w+\s+(\w+);/gm)].map((x) => x[1]);
  for (const [what, geo, material] of [
    ['near', horseGeometry(loaded('horse_near'), false), all['the coat from close by']()],
    ['fur', horseGeometry(loaded('horse_near'), true), all['the coat in shells']()],
    ['mid', horseGeometry(loaded('horse_mid'), false), all['the coat from further off']()],
    ['hair', hairGeometry(loaded('horse_hair')), all['mane and tail']()],
    ['tack', tackGeometry(loaded('horse_tack')), all.tack()],
  ]) {
    const near = 'HORSE_NEAR' in (material.defines ?? {});
    for (const n of reads(material)) if (n !== 'hUv' || near) assert.ok(geo.getAttribute(n), `${what}: no ${n}`);
    for (const n of ['position', 'normal', 'skinIndex', 'skinWeight']) assert.ok(geo.getAttribute(n), `${what}: no ${n}`);
  }
});
