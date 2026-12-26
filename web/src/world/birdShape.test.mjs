import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (s, c, next) => next(/^\.\.?\//.test(s) && !/\.(m?js|ts|json)$/.test(s) ? `${s}.ts` : s, c) });
const { birdShape, BIRD_POSE } = await import('./birdShape.ts');
const { BIRD_FORMS } = await import('./birdKinds.ts');

/** The shader's own pose as a function here: it only uses single numbers. */
const js = BIRD_POSE.replace(/\bvec3 (bird\w+)\(([^)]*)\)/g, (_, name, args) => `function ${name}(${args.replace(/\b(vec3|vec4|float) /g, '')})`)
  .replace(/\bvec3 o;/, 'let o;').replace(/\bfloat (\w+) =/g, 'let $1 =').replace(/\bvec3\(/g, 'V(');
const pose = new Function('V', 'mix', 'step', 'smoothstep', 'sin', 'cos', 'abs', `${js}\nreturn birdPose;`)(
  (x, y, z) => ({ x, y, z }), (a, b, k) => a + (b - a) * k, (e, x) => (x < e ? 0 : 1),
  (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); }, Math.sin, Math.cos, Math.abs);
const V4 = ([x, y, z, w]) => ({ x, y, z, w });
/** Every point of a posed bird, with its part. */
function posed({ geometry, joints }, fly, { strong = 1, look = 0 } = {}) {
  const [p, o] = [geometry.attributes.position, geometry.attributes.aOpen];
  return Array.from({ length: p.count }, (_, i) => ({
    ...pose({ x: p.getX(i), y: p.getY(i), z: p.getZ(i) }, { x: o.getX(i), y: o.getY(i), z: o.getZ(i), w: o.getW(i) }, V4(joints.wing), V4(joints.turns), joints.upright, V4(fly), strong, look, 1),
    part: o.getW(i), share: o.getX(i),
  }));
}
const most = (list, f) => Math.max(...list.map(f));
const kinds = Object.keys(BIRD_FORMS);
const REAL = { sparrow: [15, 23], robin: [14, 21], blackbird: [25, 37], pigeon: [41, 77], starling: [21, 40], magpie: [46, 57], crow: [48, 95], gull: [37, 102] }; // cm: length, span

test('each bird has its real length and span, and few triangles', () => {
  for (const k of kinds) {
    const [near, far] = [birdShape(BIRD_FORMS[k], true), birdShape(BIRD_FORMS[k], false)];
    const sitting = near.geometry.attributes.position;
    const z = Array.from({ length: sitting.count }, (_, i) => sitting.getZ(i));
    const long = 100 * (Math.max(...z) - Math.min(...z));
    const span = 200 * most(posed(near, [1, 0.25, 0, 0], { strong: 0 }).filter((v) => Math.abs(v.part) === 1), (v) => v.x);
    assert.ok(Math.abs(long / REAL[k][0] - 1) < 0.09, `${k} is ${long.toFixed(1)} cm long`);
    assert.ok(Math.abs(span / REAL[k][1] - 1) < 0.09, `${k} is ${span.toFixed(1)} cm across`);
    assert.ok(near.geometry.index.count / 3 <= 380, `${k} ${near.geometry.index.count / 3}`);
    assert.ok(far.geometry.index.count / 3 <= 90, `${k} far ${far.geometry.index.count / 3}`);
    for (const a of ['position', 'normal', 'color', 'aOpen']) assert.ok(near.geometry.attributes[a].array.every(Number.isFinite), `${k} ${a}`);
  }
});

test('at rest it stands on the ground, its wings closed on its flanks', () => {
  for (const k of kinds) {
    const bird = birdShape(BIRD_FORMS[k], true);
    const at = posed(bird, [0, 0, 0, 0]);
    const low = (part) => -most(at.filter(part), (v) => -v.y);
    assert.ok(Math.abs(low((v) => v.part === 3)) < 0.006, `${k} stands ${low((v) => v.part === 3)}`);
    assert.ok(low((v) => v.part !== 3) > -0.012, `${k}'s tail and belly are over the ground: ${low((v) => v.part !== 3)}`);
    const body = most(at.filter((v) => v.part === 0), (v) => Math.abs(v.x));
    const wings = most(at.filter((v) => Math.abs(v.part) === 1), (v) => Math.abs(v.x));
    assert.ok(wings < body + 0.016 && wings > body * 0.95, `${k}: wings ${wings} body ${body}`);
  }
});

test('the wings beat about the shoulder, and fold at the wrist on the way up', () => {
  for (const k of kinds) {
    const bird = birdShape(BIRD_FORMS[k], true);
    const wing = (beat, strong = 1) => posed(bird, [1, beat, 0, 0], { strong }).filter((v) => v.part === 1);
    const tip = bird.geometry.attributes.aOpen;
    const far = Array.from({ length: tip.count }, (_, i) => i).filter((i) => tip.getW(i) === 1).reduce((b, i, j) => (tip.getX(i) > b[0] ? [tip.getX(i), j] : b), [0, 0])[1];
    const [up, level, down, rising] = [0, 0.25, 0.5, 0.75].map((b) => wing(b)[far]);
    assert.ok(up.y > level.y && level.y > down.y, `${k} beats`);
    assert.ok(rising.x < level.x * 0.86, `${k} pulls its hand in: ${rising.x} ${level.x}`);
    assert.ok(rising.z < level.z - 0.01, `${k}'s hand trails behind`);
    const [root0, root1] = [wing(0), wing(0.5)].map((w) => w.reduce((a, b) => (b.x < a.x ? b : a)));
    assert.ok(Math.hypot(root0.x - root1.x, root0.y - root1.y) < 0.05, `${k}'s shoulder stays`);
    const glide = [0, 0.5].map((b) => wing(b, 0)[far]);
    assert.ok(Math.abs(glide[0].y - glide[1].y) < 1e-6, `${k} glides with still wings`);
  }
});

test('it looks round, bows to the ground, and flares its tail to land', () => {
  for (const k of kinds) {
    const bird = birdShape(BIRD_FORMS[k], true);
    const p = bird.geometry.attributes.position;
    const tip = Array.from({ length: p.count }, (_, i) => i).reduce((a, i) => (p.getZ(i) > p.getZ(a) ? i : a), 0);
    const bill = (fly, more) => posed(bird, fly, more)[tip];
    const [still, left, bow] = [bill([0, 0, 0, 0]), bill([0, 0, 0, 0], { look: 0.8 }), bill([0, 0, 0, bird.joints.bow])];
    assert.ok(left.x > 0.005 && still.x === 0, `${k} turns its head`);
    assert.ok(Math.abs(bow.y - 0.003) < 0.002, `${k}'s bill touches the ground: ${bow.y}`);
    const tail = (flare) => most(posed(bird, [1, 0.25, flare, 0]).filter((v) => v.part === 2), (v) => v.x);
    assert.ok(tail(1) > 1.8 * tail(0), `${k} fans its tail`);
  }
});
