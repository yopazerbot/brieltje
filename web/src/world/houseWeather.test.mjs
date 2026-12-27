// Snow and rain on the ground of the hand-made houses (world/snowCover.ts, world/wetGround.ts): they have a second set of texture
// places for their own light in the evening (world/houseLight.ts), and were taken for baked ones, whose bake brings the snow.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve: (s, ctx, next) => next(/^\.\.?\//.test(s) && !/\.\w+$/.test(s) ? `${s}.ts` : s, ctx),
  load: (url, ctx, next) => {
    if (!/\.(ts|json)$/.test(url)) return next(url, ctx);
    const text = readFileSync(new URL(url), 'utf8');
    return { format: 'module', shortCircuit: true, source: url.endsWith('.ts') ? stripTypeScriptTypes(text, { mode: 'transform' }).replaceAll('import.meta.env', '({ DEV: true })') : `export default ${text}` };
  },
});
const nothing = () => new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : nothing()), set: () => true, apply: nothing, construct: nothing,
});
Object.assign(globalThis, { window: globalThis, document: nothing(), location: { search: '', pathname: '/', href: 'http://game/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: { getItem: () => null, setItem() {} } });
const THREE = await import('three');
const { snowOnModel, snowy } = await import('./snowCover.ts');
const { wetOnModel, wetty } = await import('./wetGround.ts');
const { laidSlabs } = await import('./laidSlabs.ts');
const { wornGravel } = await import('./wornGravel.ts');
const { houseBrick } = await import('./houseBrick.ts');

/** The names of a model's parts, and which of them have a second set of texture places without a bake to go with it. */
function parts(file) {
  const b = readFileSync(new URL(`../../public/models/${file}.glb`, import.meta.url));
  const { nodes, meshes } = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
  return nodes.filter((n) => n.mesh !== undefined).map((n) => ({
    name: n.name, uv1: meshes[n.mesh].primitives[0].attributes.TEXCOORD_1 !== undefined, userData: { ...meshes[n.mesh].extras, ...n.extras },
  }));
}

function model(list) {
  const root = new THREE.Group();
  for (const { name, uv1, userData } of list) {
    const g = new THREE.BufferGeometry();
    if (uv1) g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(6), 2));
    const m = Object.assign(new THREE.Mesh(g, new THREE.MeshStandardMaterial()), { name });
    Object.assign(m.userData, userData);
    root.add(m);
  }
  return root;
}

/** A material's shader as three hands it over, with the lines in it. */
function built(material) {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader, null);
  return shader;
}

test('the paving, drives and gravel roofs of the houses with a light of their own take the snow, and the rain where it falls on the ground', () => {
  const ground = {
    friends_house: { snow: ['vh_gravel', 'vh_paving', 'vh_slabs', 'vh_soil', 'vh_stone'], wet: ['vh_gravel', 'vh_paving', 'vh_slabs'] },
    molenhoek_home: { snow: ['vh_gravel', 'vh_slabs', 'vh_soil', 'vh_stone', 'vh_roof'], wet: ['vh_gravel', 'vh_slabs'] },
    field_house: { snow: ['vh_gravel', 'vh_roof', 'vh_slabs'], wet: ['vh_gravel', 'vh_slabs'] },
  };
  for (const [file, { snow, wet }] of Object.entries(ground)) {
    const list = parts(file);
    assert.ok(list.some((p) => p.uv1), `${file} has its own light's places`);
    const root = model(list);
    snowOnModel(root);
    wetOnModel(root);
    for (const name of snow) assert.ok(built(root.getObjectByName(name).material).uniforms.snowCover, `${file}: snow on ${name}`);
    for (const name of wet) assert.ok(built(root.getObjectByName(name).material).uniforms.wetAmount, `${file}: rain on ${name}`);
  }
});

test('a part with a bake is left to its bake, also before that is in', () => {
  const root = model([{ name: 'mh_asphalt', uv1: true, userData: { lmModel: 'molenhoek', lm: 0 } }, { name: 'mh_pavers', uv1: false, userData: {} }]);
  snowOnModel(root);
  wetOnModel(root);
  const [baked, plain] = root.children.map((m) => built(m.material).uniforms);
  assert.ok(!baked.snowCover && !baked.wetAmount);
  assert.ok(plain.snowCover && plain.wetAmount);
});

const picture = () => {
  const map = new THREE.Texture();
  map.repeat.set(1 / 2.4, 1 / 2.4);
  return new THREE.MeshStandardMaterial({ map, normalMap: map });
};
const surfaces = {
  'slabs laid one by one': (m) => laidSlabs(m),
  'a worn drive': (m) => wornGravel(m, { size: 3.6, tracks: [[0, 0, 1, 1, 0.4, 0.5]], thin: [[0, 0, 1]], dirt: [[0, 0, 1, 1, 0.5]] }),
  "the house's own brick": (m) => houseBrick(m, true),
};
for (const [name, own] of Object.entries(surfaces)) {
  test(`${name}: the wet and the snow lie on it whether its code comes in before or after them`, () => {
    // (the house's brick has one wall only: its second one here is a plain picture)
    for (const first of name === "the house's own brick" ? [true] : [true, false]) {
      const m = picture();
      if (first) own(m);
      snowy(m);
      wetty(m);
      if (!first) own(m);
      const { fragmentShader: f } = built(m);
      const at = (text) => f.indexOf(text, f.indexOf('void main() {'));
      const [normal, wet, snow] = [at('// the normal is done'), at('wetK = 0.0;'), at('float snowLay = 0.0;')];
      assert.ok(normal > 0 && wet > normal && snow > wet, `${first ? 'before' : 'after'}: normal ${normal}, wet ${wet}, snow ${snow}`);
      assert.ok(at('reflectedLight.directSpecular *= mix( wetMatte') > snow);
    }
  });
}
