// Another player on a stair is on its treads in every picture, never for a moment in the air. (29 Dec 2026: the server tells
// a place to the centimetre. Right at the edge of a tread that lies a few mm past it, a whole step over the ground there: the
// figure was taken for jumping, for a picture or two, and let its feet go. Sprinting up, a foot went 40 cm in one picture.)
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../../tools/dev/pose_compare.mjs'; // the game's modules in node

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const THREE = await import('three');
const { bodyReady } = await import('./swat.ts');
const { gunsReady } = await import('../weapon.ts');
const { Avatars } = await import('./avatars.ts');
const { netClock } = await import('./track.ts');
assert.ok((await bodyReady(0)) && (await gunsReady), 'the models are in');

/** Treads of 28 cm, 17.5 cm high, along -z from z = 0 on; no ground more than half a step over the feet. */
const stair = (x, z, feet) => {
  const y = 0.175 * Math.max(0, Math.floor(-z / 0.28) + 1);
  return y > feet + 0.5 ? 0 : y;
};

test('sprinting up a stair and down it, another player is never in the air', async (t) => {
  let clock = 5000;
  performance.now = () => clock;
  t.after(() => delete performance.now);
  const eye = new THREE.Vector3(3, 1.6, 0), cm = (v) => Math.round(v * 100) / 100;
  for (const [way, pace] of [[1, 3.5], [-1, 3.5], [1, 1.4]]) for (const past of [-4, -2, 2, 4]) {
    const all = new Avatars();
    await new Promise((r) => setImmediate(r)); // "the models are in", said to a new page
    all.groundAt = stair;
    all.add('kid', '#f2b33d');
    // Its twelfth state is told `past` mm from an edge.
    let z = -0.28 * (way > 0 ? 6 : 12) + past / 1000 + way * pace * 0.05 * 12, flown = 0, pictures = 0;
    for (let f = 0; f < 80; f++, clock += 1000 / 60) {
      netClock.tick(clock, clock);
      // As the server tells it: the feet on the tread under the place itself, both to the centimetre.
      if (f % 3 === 0) all.receive([{ name: 'kid', x: 0, y: cm(stair(0, z, 99)), z: cm(z), yaw: way > 0 ? 0 : Math.PI, pitch: 0, fy: null, age: 0, warp: 0, armed: true, alive: true, safe: false, w: 'rifle', c: false, flying: false, d: 0, aim: false, rl: false, gs: 0, tr: 0, chute: false }], clock, 'me');
      netClock.frame(clock);
      const { body } = all.avatars.get('kid'), animate = body.animate;
      body.animate = (dt, pose) => ((pictures += f > 15 ? 1 : 0), (flown += f > 15 && pose.air > 0.03 ? 1 : 0), animate.call(body, dt, pose));
      all.tick(1 / 60, eye);
      body.animate = animate;
      z -= (way * pace) / 60;
    }
    assert.ok(pictures > 40, `${pictures} pictures`);
    assert.equal(flown, 0, `${way > 0 ? 'up' : 'down'} at ${pace} m/s, ${past} mm from an edge: in the air in ${flown} of ${pictures} pictures`);
  }
});
