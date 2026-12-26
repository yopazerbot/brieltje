import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// The modules name each other without `.ts`, as the bundler wants them.
registerHooks({ resolve: (name, context, next) => next(name.startsWith('./') && !/\.\w+$/.test(name) ? `${name}.ts` : name, context) });
const THREE = await import('three');
const { Hidden, leaveOut } = await import('./hidden.ts');
const { behind, Horizon } = await import('./behindWalls.ts');

const flat = () => 0;
/** A house 10 m long and 8 m deep round (x, z), its eaves at 3 m, its ridge along it at 6 m. */
const house = (x, z, more = {}) => ({ p: [[[x - 5, z - 4], [x + 5, z - 4], [x + 5, z + 4], [x - 5, z + 4]]], y0: 0, y1: 3, m: 'nb_red', ...more });
/** The roofs drawn over those houses, solid down to the eaves (world/roofField.ts, as far as Hidden asks it). */
const roofs = (houses) => ({
  top: 0, bottom: 0,
  sample(x, z) {
    const h = houses.find((o) => Math.abs(x - o.x) <= 5.4 && Math.abs(z - o.z) <= 4.4);
    if (h) [this.top, this.bottom] = [6 - (3 * Math.abs(z - h.z)) / 4, Math.min(3, 6 - (3 * Math.abs(z - h.z)) / 4)];
    return !!h;
  },
});
const seen = (hidden, eye) => {
  for (let i = 0; i < 4; i++) hidden.from(...eye); // the ridges, two houses at a time
  return hidden.from(...eye);
};

test('hidden: a house hides what stands low behind it, its ridge more than its eaves, and nothing beside it', () => {
  const hidden = new Hidden(roofs([{ x: 0, z: 0 }]), flat);
  hidden.add([house(0, 0)]);
  const from = seen(hidden, [0, 1.65, -14]);
  assert.equal(from.hides(-2, 10, 2, 12, 3), true, 'a shed right behind it');
  // Over the ridge (6 m, 14 m off) the line of sight stands at 1.65 + 4.35 / 14 * 26 = 9.7 m where the tree does.
  assert.equal(from.hides(-1, 12, 1, 14, 9), true, 'a tree under the line over the ridge');
  assert.equal(from.hides(-1, 12, 1, 14, 10.5), false, 'a tree over it');
  assert.equal(from.hides(-1, -8, 1, -6, 1), false, 'what stands in front of it');
  assert.equal(from.hides(20, 10, 22, 12, 1), false, 'what stands beside it');
  assert.equal(seen(hidden, [0, 1.65, 0]).hides(-2, 10, 2, 12, 1), false, 'from inside it');
});

test('hidden: an upper part counts only over a block closed down to the ground', () => {
  const over = (z, more) => house(0, z, { y0: 3, y1: 6, ...more });
  const none = { top: 0, bottom: 0, sample: () => false };
  const behind = [-1, 12, 1, 14, 4];
  const passage = new Hidden(none, flat);
  passage.add([over(0)]);
  assert.equal(seen(passage, [0, 1.65, -14]).hides(...behind), false, 'a room over a passage: you see under it');
  const whole = new Hidden(none, flat);
  whole.add([house(0, 0), over(0)]);
  assert.equal(whole.count, 2);
  assert.equal(seen(whole, [0, 1.65, -14]).hides(...behind), true, 'a house of two storeys');
});

test('hidden: homes you look into, low things and loose blocks hide nothing; a model of ours only once its roofs are in', () => {
  const none = { top: 0, bottom: 0, sample: () => false };
  const hidden = new Hidden(none, flat);
  const open = house(0, 0);
  hidden.add([open, house(30, 0, { y1: 1.2 }), house(60, 0, { m: 'hedge' })], undefined, (p) => p === open);
  assert.equal(hidden.count, 0);
  const model = new Hidden(roofs([{ x: 0, z: 0 }]), flat);
  model.add([house(0, 0)], () => true);
  const shed = [-2, 10, 2, 12, 2];
  assert.equal(seen(model, [0, 1.65, -14]).hides(...shed), false, 'its model may not be there yet');
  model.roofsIn();
  assert.equal(seen(model, [0, 1.65, -14]).hides(...shed), true);
});

test('hidden: plain walls hide from the street and from inside; a door only while it is shut', () => {
  const none = { top: 0, bottom: 0, sample: () => false };
  const hidden = new Hidden(none, flat);
  // A hall of 20 by 10 m with walls 0.5 m thick and 8 m high, a doorway of 2 m in the middle of its front.
  const wall = (x0, z0, x1, z1) => ({ p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]], y0: -1, y1: 8, m: 'brick' });
  hidden.walls([wall(-10, 0, -1, 0.5), wall(1, 0, 10, 0.5), wall(-10, 9.5, 10, 10), wall(-10, 0.5, -9.5, 9.5), wall(9.5, 0.5, 10, 9.5)]);
  let ajar = true;
  hidden.leaf(-1, 0.25, 1, 0.25, 8, () => ajar);
  const camera = (x, z) => ({ isPerspectiveCamera: true, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 1.65, z, 1] } });
  const from = (x, z, ...what) => {
    hidden.look(camera(x, z));
    const it = behind.walls.hides(...what);
    hidden.done();
    return it;
  };
  const altar = [-0.4, 8, 0.4, 9, 1.5], bench = [5, 3, 7, 4, 1], street = [-0.4, -20, 0.4, -19, 1.5];
  assert.equal(from(0, -12, ...altar), false, 'through the open door');
  assert.equal(from(0, -12, ...bench), true, 'behind the front beside it');
  assert.equal(from(0, 5, ...street), false, 'out through the door');
  assert.equal(from(-6, 5, 5, -20, 7, -19, 1.5), true, 'from inside, the street beside the door');
  assert.equal(from(0, 5, ...bench), false, 'in the same room');
  ajar = false;
  assert.equal(from(0, -12, ...altar), true, 'the door is shut');
  assert.equal(from(0, 5, ...street), true);
  ajar = true;
  assert.equal(from(0, -12, ...altar), false, 'and open again');
});

test('hidden: a building one looks into hides all but what shows under its windows\' heads; far off it is one block', () => {
  const none = { top: 0, bottom: 0, sample: () => false };
  const wall = (x0, z0, x1, z1, y1 = 4) => ({ p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]], y0: -1, y1, m: 'nb_white' });
  // A hall of 20 by 10 m, 4 m high, with windows from 1 to 2.5 m up: at x -6 to -2 and 2 to 6 in its front (z 0), at 2 to 6 in its back.
  const ring = [[-10, 0], [10, 0], [10, 10], [-10, 10]];
  const walls = [wall(-10, 0, -6, 0.3), wall(-2, 0, 2, 0.3), wall(6, 0, 10, 0.3), wall(-10, 9.7, 2, 10), wall(6, 9.7, 10, 10), wall(-10, 0, -9.7, 10), wall(9.7, 0, 10, 10), ...[[-6, 0, -2, 0.3], [2, 0, 6, 0.3], [2, 9.7, 6, 10]].map((w) => wall(...w, 1))];
  const make = (shown, ...more) => {
    const hidden = new Hidden(none, flat);
    hidden.building({ ring, heads: [0, 2.5, 0, 2.5], top: 4, walls }, shown);
    hidden.walls(more);
    return hidden;
  };
  const from = (hidden, [x, z, y = 1.65], ...what) => {
    hidden.look({ isPerspectiveCamera: true, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] } });
    const it = behind.walls.hides(...what);
    hidden.done();
    return it;
  };
  const tree = (x, top) => [x - 0.4, 29, x + 0.4, 30, top], hall = make(() => true);
  // 10 m before it, by its left window: the eaves (4 m, 10 m off) hide up to 1.65 + 0.235 * 39 = 10.8 m where the tree stands.
  assert.equal(from(hall, [-4, -10], ...tree(-4, 9)), true, 'behind the back wall and the roof');
  assert.equal(from(hall, [-4, -10], ...tree(-4, 12)), false, 'over the roof');
  assert.equal(from(hall, [4, -10], ...tree(4, 3)), false, 'through both windows');
  assert.equal(from(hall, [4, -10], ...tree(4, 0)), true, 'low on the ground, under the sills');
  // A shed right behind it shuts what shows through both windows (up to 1.65 + 0.0425 * 25 = 2.71 m at 25 m).
  assert.equal(from(make(() => true, wall(1, 14.5, 7, 15, 3)), [4, -10], ...tree(4, 9)), true, 'the shed, the windows\' heads and the roof');
  assert.equal(from(make(() => true, wall(1, 14.5, 7, 15, 2.6)), [4, -10], ...tree(4, 9)), false, 'a lower one');
  assert.equal(from(make(() => true, wall(1, 14.5, 7, 15, 3)), [4, -10], 3.6, 11, 4.4, 12, 2), false, 'and before the shed');
  // From inside: over the back window's head nothing shows, however high.
  assert.equal(from(hall, [4, 5], ...tree(4, 3)), false, 'out by the window');
  assert.equal(from(make(() => true, wall(1, 14.5, 7, 15, 4)), [4, 5], ...tree(4, 40)), true, 'behind the shed');
  assert.equal(from(hall, [4, 5], ...tree(-20, 40)), true, 'behind the closed wall');
  assert.equal(from(hall, [4, 5], 3, 6, 5, 7, 1), false, 'what stands in the room');
  // Nothing to look into: one block. And from over the roof as ever.
  let near = false;
  const far = make(() => near);
  assert.equal(from(far, [4, -10], ...tree(4, 3)), true);
  near = true;
  assert.equal(from(far, [4, -10], ...tree(4, 3)), false);
  assert.equal(from(hall, [4, -10, 9], 3.6, 12, 4.4, 13, 3), false);
});

test('hidden: from a home one sees out by its windows only, also while standing still as a door opens', () => {
  const hidden = new Hidden({ top: 0, bottom: 0, sample: () => false }, flat);
  // A room of 6 by 4 m, the eye in its middle: a window to the right with its sill below the eye, a door behind you.
  const [side, back] = [[1, -0.2, 1, 0.2, -0.3], [0.3, 1, -0.3, 1, -0.8]];
  let [open, asked] = [false, 0];
  hidden.indoors = (x, y, z) => {
    asked++;
    return Math.abs(x) < 3 && Math.abs(z) < 2 && y < 3 ? { ways: open ? [side, back] : [side], corners: [-3, -2, 3, -2, 3, 2, -3, 2], doors: open ? 1 : 0 } : null;
  };
  const eye = [0, 1.6, 0], right = [20, -1, 22, 1, 1], ditch = [6, -1, 7, 1, -3], left = [-22, -1, -20, 1, 30], street = [-1, 20, 1, 22, 1], chair = [-2.9, -1.9, -2.4, -1.4, 0.9];
  assert.equal(hidden.from(...eye).hides(...right), false, 'past the window');
  assert.equal(hidden.from(...eye).hides(...ditch), true, 'under its sill');
  assert.equal(hidden.from(...eye).hides(...left), true, 'behind a wall, however high');
  assert.equal(hidden.from(...eye).hides(...chair), false, 'in the home itself');
  assert.equal(hidden.from(...eye).hides(...street), true, 'behind the shut door');
  open = true;
  assert.equal(hidden.from(...eye).hides(...street), false, 'and now it stands open');
  assert.equal(hidden.from(0, 1.6, 9).hides(...left), false, 'from out of doors');
  assert.ok(asked > 5);
});

test('hidden: a village of 300 houses hides all it did with every wall of every house put in, for a part of the work', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const at = Array.from({ length: 300 }, () => ({ x: (rnd() - 0.5) * 240, z: (rnd() - 0.5) * 240 })).filter((o) => Math.hypot(o.x, o.z) > 9);
  const hidden = new Hidden(roofs(at), flat);
  hidden.add(at.map((o) => house(o.x, o.z)));
  const eyes = [[0, 1.65, 0], [2.5, 1.7, -1], [0.6, 12, 0.4]];
  for (const eye of eyes) for (let i = 0; i < at.length; i++) hidden.from(...eye); // the ridges
  const { wall } = Horizon.prototype;
  let walls = 0;
  Horizon.prototype.wall = function (...a) { walls++; wall.apply(this, a); };
  try {
    for (const eye of eyes) {
      hidden.made++; // begun anew
      walls = 0;
      const quick = hidden.from(...eye), few = walls;
      // The same with nothing passed over.
      const all = new Horizon();
      all.begin(...eye);
      for (const h of [...hidden.houses].sort((a, b) => Math.hypot(a.x - eye[0], a.z - eye[2]) - Math.hypot(b.x - eye[0], b.z - eye[2]))) {
        if (Math.hypot(h.x - eye[0], h.z - eye[2]) - h.r >= 130) continue;
        const { ring } = h;
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
          const [ax, az, bx, bz] = [ring[j], ring[j + 1], ring[i], ring[i + 1]];
          if (((ax - eye[0]) * (bz - eye[2]) - (az - eye[2]) * (bx - eye[0])) * h.turn < 0) all.wall(ax, az, bx, bz, h.top);
        }
        for (let i = 0; i < h.under.length; i += 5) all.wall(...h.under.slice(i, i + 5));
      }
      let [hid, lost] = [0, 0];
      for (let i = 0; i < 20000; i++) {
        const [x, z, w] = [(rnd() - 0.5) * 300, (rnd() - 0.5) * 300, 0.3 + rnd() * 6];
        const box = [x, z, x + w, z + w, rnd() * 7];
        if (!all.hides(...box)) continue;
        hid++;
        if (!quick.hides(...box)) lost++;
      }
      assert.ok(hid > 1000, `${hid} hidden`);
      assert.equal(lost, 0, `${lost} of ${hid} lost from ${eye}`);
      if (eye[1] < 3) assert.ok(few * 3 < walls - few, `${few} walls instead of ${walls - few}`);
    }
  } finally {
    Horizon.prototype.wall = wall;
  }
});

test('hidden: what fills less than a dot of the picture isn\'t drawn, a light is; what has nothing in it goes to the chip once in a while', (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const calls = [];
  const renderer = { shadowMap: { render() {} }, renderBufferDirect: (...a) => void calls.push(a[4].name) };
  leaveOut(renderer);
  const hidden = new Hidden(roofs([]), flat);
  const eye = new THREE.PerspectiveCamera(60, 1.5, 0.1, 3000);
  eye.position.set(0, 1.65, 0);
  eye.updateMatrixWorld();
  const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
  const ball = (m, away) => {
    m.position.set(0, 1.65, -away);
    m.updateMatrixWorld();
    return m.intersectsFrustum(view);
  };
  const plain = () => new THREE.MeshStandardMaterial();
  const one = new THREE.Mesh(new THREE.SphereGeometry(0.1), plain());
  const lamp = new THREE.Mesh(one.geometry, new THREE.MeshStandardMaterial({ emissive: '#ffffff', emissiveIntensity: 3 }));
  const copies = new THREE.InstancedMesh(one.geometry, plain(), 1);
  copies.computeBoundingSphere();
  assert.equal(ball(one, 2000), true, 'before you play everything');
  hidden.look(eye, 700);
  // 20 cm across, 700 dots high over 60 degrees: a dot at 121 m.
  for (const [m, away, seen] of [[one, 100, true], [one, 150, false], [copies, 100, true], [copies, 150, false], [lamp, 150, true], [one, -5, false]]) assert.equal(ball(m, away), seen, `${m.type} ${away} m`);
  hidden.look(eye, 1400);
  assert.equal(ball(one, 150), true, 'a finer picture');
  const put = (name, m, material = m.material) => renderer.renderBufferDirect(eye, null, m.geometry, material, Object.assign(m, { name }), null);
  const took = () => calls.splice(0).join(' ');
  const none = new THREE.InstancedMesh(one.geometry, plain(), 4), shadow = new THREE.MeshDepthMaterial();
  none.count = 0;
  for (let i = 0; i < 3; i++) put('one', one), put('none', none);
  assert.equal(took(), 'one none one one');
  for (let i = 0; i < 3; i++) put('shade', none, shadow), put('none', none);
  assert.equal(took(), 'shade');
  now += 11000;
  for (let i = 0; i < 3; i++) put('shade', none, shadow), put('none', none);
  assert.equal(took(), 'shade none', 'and again: the light may have changed');
  none.count = 2;
  for (let i = 0; i < 3; i++) put('two', none);
  assert.equal(took(), 'two two two');
  hidden.done();
  hidden.off = true;
  hidden.look(eye, 700);
  assert.equal(ball(one, 2000), true, 'off: everything');
  none.count = 0;
  for (let i = 0; i < 3; i++) put('none', none);
  assert.equal(took(), 'none none none');
});

test('hidden: standing, the walls round a head that breathes are those of the picture before', () => {
  const hidden = new Hidden(roofs([{ x: 0, z: 0 }]), flat);
  hidden.add([house(0, 0)]);
  const was = seen(hidden, [0, 1.65, -14]).made;
  assert.equal(hidden.from(0.002, 1.65, -14.001).made, was);
  assert.notEqual(hidden.from(0.004, 1.65, -14).made, was);
});
