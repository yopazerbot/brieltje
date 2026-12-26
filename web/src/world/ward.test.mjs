// The night shift (world/ward.ts, wardLow.ts), in some waves of every Zombies game. All of them are dressed: closed at the
// neck, to the knee, with stockings or trousers under it. So what clothes cover is cloth: no skin in the shapes, in the files or in the
// pictures but on a head, a neck, an arm out of its sleeve and a hand. All are adults: the runner, a teenager, isn't in these files. And
// how the game plays stays as it is: the usual zombies' skeletons, and no more triangles than they have.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { arms, figures, here, over, pictures, SPREAD } from './crewFiles.mjs';

const FILES = ['models/crowd_ward.glb', 'models/crowd_ward_low.glb'];
const crew = FILES.flatMap((file) => [...figures(file)].map(([name, f]) => ({ file, name, kind: name.split('_')[1], far: name.endsWith('_mid'), low: file.endsWith('_low.glb'), ...f })));
const usual = figures('models/horde.glb');
const sets = JSON.parse(readFileSync(here('./wardSets.json'), 'utf8'));

// The numbers of tools/crowd_layout.py and tools/ward_layout.py: what a face is, whose it is, which picture it has.
const SKIN = 0, GLOVED = 3, [ARMS_W, ARMS_M, STAINS] = [2, 3, 8];
/** What a triangle is on its kind's first or second look: 'skin', 'cloth' (anything else), or null where that look doesn't show it. */
function seen(f, t, second) {
  const i = f.faces[t][0];
  if (f.low) { // each point says it: whose it is, and whether it is skin on the first look (4) and on the second (8)
    const flag = Math.round(f.at._SECOND[i][3] * 255);
    return flag % 4 === (second ? 1 : 2) ? null : flag & (second ? 8 : 4) ? 'skin' : 'cloth';
  }
  const what = f.at.TEXCOORD_1[i][0], slot = what % 16, who = Math.floor(what / 16) - (slot > 14.5 ? 1 : 0);
  return who === (second ? 1 : 2) ? null : slot === SKIN && !(who === GLOVED && !second) ? 'skin' : 'cloth';
}
const own = (f, t) => Math.floor((f.at.TEXCOORD_1[f.faces[t][0]][1] + 2) / 64) - 1;

/** How far down an arm a place is, by the joints: 0 at the shoulder, 1 at the elbow, 2 at the wrist. */
function down(f, p) {
  const [a, b, c] = f.joints.slice(p[0] > 0 ? 0 : 3), sub = (q, r) => q.map((v, i) => v - r[i]), dot = (q, r) => q.reduce((s, v, i) => s + v * r[i], 0);
  const [one, two] = [[a, b], [b, c]].map(([from, to]) => {
    const way = sub(to, from), t = dot(sub(p, from), way) / dot(way, way), k = Math.min(1, Math.max(0, t));
    return { t, far: Math.hypot(...sub(p, from.map((v, i) => v + way[i] * k))) };
  });
  return one.far <= two.far ? Math.min(1, one.t) : 1 + Math.max(0, two.t);
}
/**
 * From where down the arm there may be skin, on the first look and on the second: a little way inside a short sleeve (all of them end
 * at the elbow or just above it); the elbow between the rolled up sleeve and the plaster; the wrist out of the doctor's coat.
 */
const BARE_FROM = { overall: [0.22, 0.22], shirt: [0.3, 0.3], farmer: [0.4, 0.86], big: [1.65, 1.65] };

test('they are the usual zombies in other clothes, all but the runner: the same skeletons, no more triangles, no taller', () => {
  const plain = figures('models/zombies.glb');
  const top = (f) => f.at.POSITION.reduce((m, p) => Math.max(m, p[1]), 0);
  for (const file of FILES) assert.deepEqual(crew.filter((f) => f.file === file).map((f) => f.name), ['overall', 'shirt', 'farmer', 'big'].flatMap((k) => [`zombie_${k}`, `zombie_${k}_mid`]), file);
  for (const f of crew) {
    const same = usual.get(f.name);
    assert.deepEqual([f.bones, f.joints], [same.bones, same.joints], `${f.file} ${f.name}: another skeleton`);
    const all = (g) => g.faces.length + (g.locks ? 2 * (g.locks.r - g.locks.n) : 0); // its hair with it
    const most = all(f.low ? plain.get(f.name.replace('_mid', '_lod1')) : same);
    assert.ok(all(f) <= most, `${f.file} ${f.name}: ${all(f)} triangles, more than ${most}`);
    assert.ok(top(f) < top(same) + 0.095, `${f.file} ${f.name}: ${top(f).toFixed(2)} m tall, the usual one ${top(same).toFixed(2)}`); // (a nurse's cap)
  }
});

test('there is no skin under their clothes: a head, a neck, an arm out of its sleeve, a hand, and that is all', () => {
  for (const f of crew) {
    const shoulder = f.joints[0][1], k = f.kind === 'big' ? 1.49 : 1;
    for (const second of [false, true]) {
      let skin = 0, legs = 0;
      const from = BARE_FROM[f.kind][Number(second)];
      f.faces.forEach((_, t) => {
        const what = seen(f, t, second);
        if (!what) return;
        const places = SPREAD.map((w) => over(f, t, 'POSITION', w)), say = (p) => `${f.file} ${f.name}, its ${second ? 'second' : 'first'} look: skin at ${p.map((v) => v.toFixed(3))}`;
        if (what === 'cloth') return void (legs += places[0][1] < shoulder - 0.4 ? 1 : 0);
        skin++;
        if (arms(f, t) > 0.5) {
          const low = places.find((p) => down(f, p) < from);
          assert.ok(!low, low && `${say(low)}, ${down(f, low).toFixed(2)} down its arm`);
        } else for (const p of places) assert.ok(p[1] > shoulder - 0.055 * k && (p[1] > shoulder + 0.12 * k || Math.hypot(p[0], p[2]) < 0.145 * k), say(p)); // the neck in its collar, and up
      });
      assert.ok(skin > 60 && legs > 100, `${f.file} ${f.name}: ${skin} of skin, ${legs} of cloth below`);
    }
  }
});

test('nor in the pictures: a flat blue grey but where a neck or an arm is bare; and the stains have no colour of their own', async () => {
  const { side, picture, close } = await pictures('models/crowd/ward.ktx2');
  const cell = 16, many = side / cell;
  for (const layer of [ARMS_W, ARMS_M]) {
    const bare = new Uint8Array(many * many), at = picture(layer);
    const near = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [a, b]));
    for (const f of crew.filter((c) => !c.low)) f.faces.forEach((_, t) => {
      if (own(f, t) !== layer) return;
      for (const w of SPREAD) {
        const [u, v] = over(f, t, 'TEXCOORD_0', w).map((x) => Math.floor((x - Math.floor(x)) * many));
        for (const [a, b] of near) if (u + a >= 0 && v + b >= 0 && u + a < many && v + b < many) bare[(v + b) * many + u + a] = 1;
      }
    });
    let none = 0;
    for (let y = 0; y < many; y++) for (let x = 0; x < many; x++) {
      if (bare[y * many + x]) continue;
      const [r, , b] = at((x + 0.5) / many, (y + 0.5) / many);
      assert.ok(b > r, `picture ${layer} has skin at ${x}, ${y} of ${many}, where no arm and no neck is`);
      none++;
    }
    assert.ok(none > many * many * 0.6, `picture ${layer}: only ${none} of ${many * many} are flat`);
  }
  const stain = picture(STAINS);
  for (let i = 0; i < 4096; i++) {
    const [r, g, b] = stain((i % 64) / 64, Math.floor(i / 64) / 64);
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 24, `the stains say how much, not which colour: ${[r, g, b]}`);
  }
  close();
});

test('every look has its colours, and all their names are slots', () => {
  for (const kind of ['overall', 'shirt', 'farmer', 'big']) {
    assert.equal(sets.sets[kind].length, 4, kind);
    for (const s of [...sets.sets[kind], sets.rest]) for (const [slot, colour] of Object.entries(s)) assert.ok(sets.slots.includes(slot) && /^#[0-9a-f]{6}$/.test(colour), `${kind}: ${slot} ${colour}`);
  }
  assert.deepEqual(sets.slots.filter((s) => !(s in sets.rest)), []);
});

test('what the page changes in the shaders is still there to change', () => {
  const text = (name) => readFileSync(here(`./${name}.ts`), 'utf8');
  const where = { ward: ['horde', 'crowd', 'clothFolds'], wardLow: ['zombies'] };
  for (const [name, from] of Object.entries(where)) {
    const all = [...from.map(text), '#include <common>', '#include <color_vertex>', '#include <emissivemap_fragment>'].join('\n').replaceAll('\\n', '\n');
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
  const mine = names(glsl('ward', 'STAINS')), theirs = [...['VEST', 'PAINT'].flatMap((n) => names(glsl('zombies', n))), ...names(glsl('horde', 'EARTH')), ...['CROWD_COLOUR', 'CROWD_ROUGH', 'CROWD_NORMAL', 'CROWD_SKY'].flatMap((n) => names(glsl('crowd', n)))];
  assert.ok(mine.includes('nStain') && theirs.includes('zShine') && theirs.includes('cSlot'), `${mine} | ${theirs}`);
  assert.deepEqual(mine.filter((n, i) => theirs.includes(n) || mine.indexOf(n) !== i), []);
});
