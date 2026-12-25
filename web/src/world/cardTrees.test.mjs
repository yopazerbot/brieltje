import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({ // the modules import each other without extensions, as Vite has them: add .ts here
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { CAFE_WOOD, cardCrown, cardTrunk, columnConifer, COLUMN_HEIGHT, crownFit, FINE, HEIGHT, Kind, KINDS, splitWood, TRUNKS, treeKind, treeStands, VARIANTS } = await import('./cardTrees.ts');
const { Vector3 } = await import('three');

const finite = (g, name) => [...g.getAttribute(name).array].every(Number.isFinite);

test('every kind of crown is finite, within its triangle budget, its cards inside their atlas square', () => {
  for (let kind = 0; kind < KINDS; kind++) for (let v = 0; v < VARIANTS[kind]; v++) for (const far of [false, true]) {
    const { cards, branches } = cardCrown(kind, v, far);
    const triangles = cards.index.count / 3;
    assert.ok(triangles >= (far ? 40 : 150), `kind ${kind} ${far ? 'far' : 'near'}: ${triangles} triangles is too thin`);
    assert.ok(triangles <= (far ? 400 : 1000), `kind ${kind} ${far ? 'far' : 'near'}: ${triangles} triangles`);
    for (const name of ['position', 'normal', 'uv', 'color']) assert.ok(finite(cards, name), `${name} of kind ${kind}`);
    assert.ok([...cards.getAttribute('uv').array].every((u) => u >= 0 && u <= 1));
    const box = cards.boundingBox;
    // The crown stays within its design: 1 across (with lumps), HEIGHT up and down from its middle.
    assert.ok(box.max.y <= HEIGHT[kind] * 1.2 + 0.15 && box.min.y >= -HEIGHT[kind] * 1.3, `kind ${kind} height ${box.min.y}..${box.max.y}`);
    assert.ok(Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) <= 1.45, `kind ${kind} width`);
    // A near crown's wood down to its branchlets (drawn within some sixty metres); a far one's limbs only, or none. A magnolia
    // (a model's own tree, one or two in all) has real shoots with their buds where the others have cards of twigs.
    if (!far) assert.ok(branches, `kind ${kind} has branches`);
    if (branches) assert.ok(finite(branches, 'position') && branches.index.count / 3 <= (far ? 320 : kind === Kind.Magnolia ? 15000 : 5000), `kind ${kind} ${far ? 'far' : 'near'}: ${branches.index.count / 3} wood triangles`);
  }
});

test('a crown\'s wood in two: every triangle is drawn, the finest only as thin wood, on the same corners', () => {
  for (let kind = 0; kind < KINDS; kind++) for (const far of [false, true]) {
    const { branches } = cardCrown(kind, 0, far);
    if (!branches) continue;
    const { solid, fine } = splitWood(branches, far);
    if (kind === Kind.Spruce) {
      assert.equal(solid, branches, 'a spruce\'s few branches stay solid wood');
      continue;
    }
    const r = branches.getAttribute('woodR');
    const triangles = (g) => {
      const out = new Set();
      for (let i = 0; i < g.index.count; i += 3) out.add(`${g.index.getX(i)},${g.index.getX(i + 1)},${g.index.getX(i + 2)}`);
      return out;
    };
    const [all, s, f] = [branches, solid, fine].map(triangles);
    for (const t of all) assert.ok(s.has(t) || f.has(t), `kind ${kind}: a triangle in neither`);
    for (const t of s) assert.ok(Math.max(...t.split(',').map((i) => r.getX(Number(i)))) >= FINE);
    assert.equal(solid.getAttribute('position'), branches.getAttribute('position'), 'no second copy of the corners');
    if (far) assert.equal(f.size, all.size, 'far off any of it can be thinner than a pixel');
  }
});

test('every crown that loses its leaves has bare twig cards within its outline, few enough; a spruce none', () => {
  for (let kind = 0; kind < KINDS; kind++) for (let v = 0; v < VARIANTS[kind]; v++) for (const far of [false, true]) {
    const { cards, twigs } = cardCrown(kind, v, far);
    if (kind === Kind.Spruce) {
      assert.equal(twigs, null);
      continue;
    }
    const triangles = twigs.index.count / 3;
    assert.ok(triangles >= (far ? 40 : kind === Kind.Magnolia ? 60 : 100) && triangles <= (far ? 280 : 1000), `kind ${kind} ${far ? 'far' : 'near'}: ${triangles} twig triangles`);
    for (const name of ['position', 'normal', 'uv', 'color']) assert.ok(finite(twigs, name), `${name} of kind ${kind}`);
    assert.ok([...twigs.getAttribute('uv').array].every((u) => u >= 0 && u <= 1));
    // The bare crown keeps about the leafy one's size: not past it by more than a little, not shrunk to a third.
    const t = twigs.boundingBox;
    const c = cards.boundingBox;
    assert.ok(t.max.y <= c.max.y + Math.max(0.45, HEIGHT[kind] * 0.15) && t.min.y >= c.min.y - 0.35 && t.max.y - t.min.y > (c.max.y - c.min.y) * 0.6, `kind ${kind} twigs ${t.min.y}..${t.max.y}`);
    assert.ok(Math.max(-t.min.x, t.max.x, -t.min.z, t.max.z) <= 1.55, `kind ${kind} twigs width`);
  }
});

test("a garden's columnar conifer stands from its foot to its tip, narrow and finite", () => {
  const g = columnConifer();
  assert.ok(g.index.count / 3 <= 1000);
  for (const name of ['position', 'normal', 'uv', 'color']) assert.ok(finite(g, name));
  const box = g.boundingBox;
  assert.ok(box.min.y > -0.3 && box.max.y <= COLUMN_HEIGHT * 1.05 && box.max.y > COLUMN_HEIGHT * 0.9);
  assert.ok(Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) <= 1.4);
});

test('trunks are small and finite', () => {
  for (let k = 0; k < TRUNKS; k++) {
    const g = cardTrunk(k);
    assert.ok(g.index.count / 3 <= 100);
    for (const name of ['position', 'normal', 'uv', 'color']) assert.ok(finite(g, name));
  }
});

test('kinds: the Sparrenhof wood is mostly spruce but round the café, other woods mostly broad-leaved, and the same tree is always the same kind', () => {
  const count = (spots, wood) => {
    const n = new Array(KINDS).fill(0);
    for (const t of spots) n[treeKind(t, wood)]++;
    return n;
  };
  const near = Array.from({ length: 400 }, (_, i) => ({ x: 760 + (i % 20) * 3.1, z: 1040 + Math.floor(i / 20) * 2.9, h: 25, r: 4 }));
  const spruce = count(near, true);
  assert.ok(spruce[Kind.Spruce] > 300, `spruces in the Sparrenhof's wood: ${spruce}`);
  // Right round the café the wood is broad-leaved, as Yoshi's photos show: about 70 % broad, 15 % birch, 15 % spruce.
  const cafe = Array.from({ length: 400 }, (_, i) => ({ x: CAFE_WOOD[0] - 31 + (i % 20) * 3.1, z: CAFE_WOOD[1] - 29 + Math.floor(i / 20) * 2.9, h: 25, r: 4 }));
  const round = count(cafe, true);
  assert.ok(round[Kind.Broad] > 240 && round[Kind.Birch] > 30 && round[Kind.Spruce] > 30 && round[Kind.Spruce] < 100, `round the café: ${round}`);
  const other = Array.from({ length: 400 }, (_, i) => ({ x: -200 + (i % 20) * 3.1, z: 100 + Math.floor(i / 20) * 2.9, h: 22, r: 4 }));
  const mixed = count(other, true);
  assert.ok(mixed[Kind.Broad] > 200 && mixed[Kind.Spruce] < 60, `other woods: ${mixed}`);
  const t = { x: 12.3, z: -45.6, h: 9, r: 3 };
  assert.equal(treeKind(t, false), treeKind({ ...t }, false));
});

test('a crown fits its tree: its top near the tree top, a poplar narrow, a spruce in a wood bare below', () => {
  for (let kind = 0; kind < KINDS; kind++) {
    const t = { x: 1, z: 2, h: 20, r: 4 };
    const fit = crownFit(kind, t, 5.2, false);
    assert.ok(Math.abs(fit.middle + fit.half - t.h) < 0.01);
    assert.ok(fit.radius > 0 && fit.half > 0);
  }
  assert.ok(crownFit(Kind.Poplar, { x: 0, z: 0, h: 25, r: 4.5 }, 6.5, false).radius < 3.3);
  const spruce = crownFit(Kind.Spruce, { x: 0, z: 0, h: 25, r: 4.5 }, 6.5, true);
  assert.ok(spruce.middle - spruce.half > 8, 'a spruce in a wood loses its low branches');
});

test('the crown\'s stem starts inside its trunk, whatever the tree: never sky between the two', () => {
  // How far down the stem reaches in each crown, near and far, and how far the trunk's top bends off its middle.
  const down = Array.from({ length: KINDS }, (_, kind) => Math.max(...Array.from({ length: VARIANTS[kind] }, (_, v) => [false, true].map((far) => {
    const at = cardCrown(kind, v, far).branches?.getAttribute('position');
    let low = Infinity;
    for (let i = 0; i < (at?.count ?? 0); i++) if (Math.hypot(at.getX(i), at.getZ(i)) < 0.12) low = Math.min(low, at.getY(i));
    return Number.isFinite(low) ? low : -Infinity;
  })).flat()));
  assert.ok(down.every(Number.isFinite), String(down));
  const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
  const trees = [...read('village.json').trees, ...read('house_shell.json').surroundings.trees];
  const open = [];
  const [stem, top] = [new Vector3(), new Vector3()];
  for (const t of trees) for (const wood of [false, true]) {
    const kind = treeKind(t, wood);
    const { crown, trunk } = treeStands(t, kind, crownFit(kind, t, Math.min(7, Math.max(t.r, t.h * 0.26)), wood));
    stem.set(0, down[kind], 0).applyMatrix4(crown);
    top.set(0, 1, 0).applyMatrix4(trunk);
    const girth = 0.065 * trunk.elements[0] / Math.cos(Math.atan2(trunk.elements[2], trunk.elements[0]));
    if (stem.y > top.y - 0.03 || Math.hypot(stem.x - top.x, stem.z - top.z) > Math.abs(girth)) open.push([kind, t.x, t.z, +(stem.y - top.y).toFixed(2)]);
  }
  assert.ok(trees.length > 4000, `${trees.length} trees`);
  assert.deepEqual(open.slice(0, 5), [], `${open.length} trees in two pieces`);
});
