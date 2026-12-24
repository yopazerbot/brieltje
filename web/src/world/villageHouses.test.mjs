import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The hand-made houses among the generated ones (world/villageHouses.ts, tools/village_houses_b1.py): every listed
// model is there, holds no image, stands in for a real wall block of the data, and hides every data roof over it.
const { VILLAGE_HOUSES } = await import('./villageHouses.ts');

const village = JSON.parse(fs.readFileSync(new URL('../data/village.json', import.meta.url), 'utf8'));
const modelFile = (name) => new URL(`../../public/models/${name}.glb`, import.meta.url);

/** The glTF's JSON chunk of a .glb, and whether it carries a binary chunk with an image in it. */
function readGlb(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF', `${file.pathname} is not a .glb`);
  const length = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + length));
}

const inside = (ring, [x, z]) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
const middle = (ring) => [ring.reduce((s, q) => s + q[0], 0) / ring.length, ring.reduce((s, q) => s + q[1], 0) / ring.length];
const same = (a, b) => a.length === b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) < 1e-3 && Math.abs(p[1] - b[i][1]) < 1e-3);
const roofRing = (r) => (Array.isArray(r.p[0][0]) ? r.p[0] : r.p);

/** The box round a house's roof tiles on the plan, in the game's x and z. */
function roofBox(name) {
  const gltf = readGlb(modelFile(name));
  const root = [...gltf.nodes, ...(gltf.scenes ?? [])].find((n) => n.extras?.origin);
  const [ox, oz] = root ? root.extras.origin : [0, 0];
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const node of gltf.nodes) {
    if (node.mesh === undefined || !/roof|tile|slate/.test(node.name ?? '')) continue;
    const t = node.translation ?? [0, 0, 0];
    for (const p of gltf.meshes[node.mesh].primitives) {
      const { min, max } = gltf.accessors[p.attributes.POSITION];
      box[0] = Math.min(box[0], min[0] + t[0] + ox);
      box[1] = Math.min(box[1], min[2] + t[2] + oz);
      box[2] = Math.max(box[2], max[0] + t[0] + ox);
      box[3] = Math.max(box[3], max[2] + t[2] + oz);
    }
  }
  return box;
}

test('no house is there twice', () => {
  // Two models of one house stood in each other for three weeks: every wall flickered between them.
  const boxes = VILLAGE_HOUSES.map(([name]) => [name, roofBox(name)]).filter(([, b]) => b[2] > b[0]);
  assert.ok(boxes.length > 150, `${boxes.length} houses with a roof`);
  const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const twice = [];
  boxes.forEach(([a, p], i) => {
    for (const [b, q] of boxes.slice(i + 1)) {
      const both = area([Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.min(p[2], q[2]), Math.min(p[3], q[3])]);
      if (both > 0.7 * Math.max(area(p), area(q))) twice.push(`${a} and ${b}`);
    }
  });
  assert.deepEqual(twice, []);
});

for (const [name] of VILLAGE_HOUSES) {
  test(`${name}: its model is there, without images`, () => {
    assert.ok(fs.existsSync(modelFile(name)), `web/public/models/${name}.glb is missing: a name is listed in the commit that adds its file`);
    const gltf = readGlb(modelFile(name));
    assert.equal((gltf.images ?? []).length, 0, 'no image in the file: materials name the game\'s own textures');
    assert.equal((gltf.textures ?? []).length, 0);
  });

  test(`${name}: it stands in for a wall block of the data and hides every data roof over it`, () => {
    const gltf = readGlb(modelFile(name));
    const root = gltf.nodes.find((n) => n.extras?.landmark === name);
    assert.ok(root, 'its root names it as its landmark');
    const replaces = root.extras.replaces;
    // A place that stands in for no house (`alone`: the cemetery, tools/cemetery.py) hides nothing of the data.
    if (root.extras.alone) return assert.deepEqual(replaces ?? [], [], 'a model standing alone replaces nothing');
    assert.ok(Array.isArray(replaces) && replaces.length > 0, 'its root has `replaces`');
    const outline = replaces[0];
    assert.ok((village.prisms ?? []).some((p) => same(p.p[0], outline)), 'its first `replaces` ring is the outline of a wall block in village.json');
    // Every `replaces` ring is a house's wall block (`nb_*`) or a data roof. A house's front corner can be a corner of
    // the street's paving too: found by it, a ring of the road would hide the street.
    const walls = [];
    for (const ring of replaces) {
      const block = (village.prisms ?? []).find((p) => same(p.p[0], ring));
      if (block) {
        assert.match(block.m, /^nb_/, `a \`replaces\` ring is a ${block.m} block, not a house's wall block`);
        walls.push(ring);
      } else assert.ok(village.roofs.some((r) => same(roofRing(r), ring)), 'a `replaces` ring is neither a wall block nor a roof of the data');
    }
    // main.ts withoutLandmarks hides a data roof when the average of its corners lies inside a `replaces` ring. Any
    // roof with a corner more than 5 cm inside one of the house's wall blocks, or its middle within 1 m of one, belongs
    // to the house: it must go. A corner that only touches the block's outline (a neighbour's roof sharing a corner)
    // does not: naming that roof would hide the neighbour's whole wall block in main.ts too.
    for (const wall of walls) {
      const edge = (p) => Math.min(...wall.map((q, i) => {
        const r = wall[(i + 1) % wall.length];
        const dx = r[0] - q[0], dz = r[1] - q[1];
        const t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(q[0] + dx * t - p[0], q[1] + dz * t - p[1]);
      }));
      const near = (p) => inside(wall, p) || edge(p) < 1;
      const left = village.roofs.filter((r) => {
        const ring = roofRing(r);
        const over = ring.some((p) => inside(wall, p) && edge(p) > 0.05) || near(middle(ring));
        return over && !replaces.some((rep) => inside(rep, middle(ring)));
      });
      assert.deepEqual(left.map((r) => roofRing(r)[0]), [], 'a data roof over the house would still be drawn');
    }
  });

  test(`${name}: its blocks are rings on the plan with a height`, () => {
    const root = readGlb(modelFile(name)).nodes.find((n) => n.extras?.landmark === name);
    for (const b of root.extras.blocks ?? []) {
      assert.ok(b.p[0].length >= 3 && b.y1 > b.y0, `block ${JSON.stringify(b).slice(0, 80)}`);
      assert.equal(root.extras.blocksOnGround, true, 'its blocks are measured from the ground at its origin');
    }
    // A model that switches its data block off (`blocksOff`: not solid either) has blocks of its own for its walls.
    if (root.extras.blocksOff) assert.ok((root.extras.blocks ?? []).some((b) => b.y1 - b.y0 > 2 && b.m !== 'steel'), 'its data block is off: its own walls stop a player');
  });
}
