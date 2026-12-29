// A player's figure made again (another team, another look, a model that came in): it stays the same player. What the
// server says only once is still known, and what was under way goes on. (27 Dec 2026: who had gone into a locked home was
// told of once, `away`; the figure made again as a team game began stood outside it, drawn, on the map and to be hit.)
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../../tools/dev/pose_compare.mjs'; // the game's modules in node

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const THREE = await import('three');
const { bodyReady, buildSwat } = await import('./swat.ts');
const { gunsReady } = await import('../weapon.ts');
const { Avatars } = await import('./avatars.ts');
const { netClock } = await import('./track.ts');
assert.ok((await bodyReady(0)) && (await gunsReady), 'the models are in');

/** A page with one other player in it, 20 states a second; `play` runs so many of them. */
async function page(t) {
  let clock = 5000, n = 0;
  performance.now = () => clock;
  t.after(() => delete performance.now);
  const all = new Avatars(), heard = [];
  await new Promise((r) => setImmediate(r)); // "the models are in", said to a new page
  all.onHands = (_at, what) => heard.push(what);
  all.add('kid', '#f2b33d');
  const eye = new THREE.Vector3(0, 1.6, 5);
  const tick = (times, more, told = true) => {
    for (let i = 0; i < times; i++, clock += 50) {
      netClock.tick(clock, clock);
      if (told) all.receive([{ name: 'kid', x: 0.1 * n++, y: 0, z: 0, yaw: 0, pitch: 0, fy: null, age: 0, warp: 0, armed: true, alive: true, safe: false, w: 'rifle', c: false, flying: false, d: 0, aim: false, rl: false, gs: 0, tr: 0, chute: false, ...more }], clock, 'me');
      netClock.frame(clock);
      all.tick(0.05, eye);
    }
  };
  const kid = () => all.avatars.get('kid');
  const again = () => {
    const was = kid().body;
    all.setTeams({ kid: 'blue' });
    tick(1, {}, false);
    assert.notEqual(kid().body, was, 'the figure is another one');
  };
  return { all, kid, heard, tick, again, seen: () => [kid().root.visible, all.canBeHit('kid'), all.blips().length] };
}

test('gone into a locked home, a player stays out of sight when the figure is made again', async (t) => {
  const { all, tick, again, seen } = await page(t);
  tick(10);
  assert.deepEqual(seen(), [true, true, 1], 'outside: drawn, to be hit, on the map');
  all.outOfSight(['kid']);
  tick(2, {}, false);
  assert.deepEqual(seen(), [false, false, 0]);
  again();
  tick(3, {}, false);
  assert.deepEqual(seen(), [false, false, 0], 'still inside');
  tick(3);
  assert.deepEqual(seen(), [true, true, 1], 'out again');
});

test('a reload and the pace they go at are those of before', async (t) => {
  const { all, kid, heard, tick } = await page(t);
  tick(10);
  tick(10, { rl: true });
  const { reloadAt, speed } = kid();
  assert.ok(reloadAt > 0 && speed > 1.5, `${reloadAt}, ${speed}`);
  const was = kid().body;
  all.setTeams({ kid: 'blue' });
  tick(1, { rl: true });
  assert.notEqual(kid().body, was, 'the figure is another one');
  assert.equal(kid().reloadAt, reloadAt, 'the reload goes on from where it was');
  assert.deepEqual(heard, ['reload'], 'and is heard once');
  assert.ok(kid().speed > 1.5, `${kid().speed.toFixed(2)} m/s: no start from a stand`);
});

// (28 Dec 2026: in the picture in which their clothes came in a runner stood upright, both feet on the ground, and set off again.)
test('on the way it goes on with its stride, instead of from a stand', async (t) => {
  const { all, kid, tick } = await page(t);
  tick(20);
  for (const teams of [{ kid: 'blue' }, {}, { kid: 'blue' }]) {
    const was = kid().body, { phase } = was.stride;
    all.setTeams(teams);
    tick(1);
    assert.notEqual(kid().body, was, 'the figure is another one');
    const { phase: now, go } = kid().body.stride, on = (((now - phase) % 1) + 1) % 1;
    assert.ok(go > 0.9 && on > 0 && on < 0.2, `the stride ${go.toFixed(2)} of it, from ${phase.toFixed(2)} on to ${now.toFixed(2)}`);
    tick(7);
  }
  // Its pose is that of the figure it was, had it stayed, whichever way they go. (29 Dec 2026: backwards the feet leapt 60 cm, and who went crouched stood up.)
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), made = () => { const b = buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), box, box); new THREE.Group().add(b.root); return b; };
  const joints = (b) => (b.root.parent.updateMatrixWorld(true), ['Body', 'Neck', 'WristL', 'WristR', 'LowerLegL', 'LowerLegR', 'FootL', 'FootR'].map((n) => b.root.getObjectByName(n).getWorldPosition(new THREE.Vector3())));
  const jog = { speed: 2.45, forward: 2.45, side: 0, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'rifle', yaw: 0, air: 0, vy: 0, seat: null, far: 5 };
  for (const [way, how] of Object.entries({
    ahead: {}, 'with a rifle': { armed: true }, 'back with a rifle': { forward: -2.45, armed: true }, aside: { forward: 0, side: 2.45 }, crouched: { crouch: true, speed: 1.2, forward: 1.2 },
  })) {
    const a = made(), pose = { ...jog, ...how };
    const goes = (b) => { b.root.parent.position.x += pose.side / 60; b.root.parent.position.z -= pose.forward / 60; b.root.parent.updateMatrixWorld(true); b.animate(1 / 60, pose); };
    for (let i = 0; i < 100; i++) goes(a);
    for (let i = 0; i < 12; i++) {
      for (let k = 0; k < 7; k++) goes(a);
      const b = made();
      b.root.parent.position.copy(a.root.parent.position);
      b.goesOn(a);
      goes(a), goes(b);
      const [p, q] = [a, b].map(joints), off = Math.max(...p.map((v, n) => v.distanceTo(q[n])));
      assert.ok(off < 0.12, `${way}: ${(off * 100).toFixed(0)} cm from where it was`);
    }
  }
});

test('who lies dead stays lying when the figure is made again, and gets up when they are back', async (t) => {
  const { kid, tick, again } = await page(t);
  const head = () => { kid().root.updateMatrixWorld(true); return kid().root.getObjectByName('Head').getWorldPosition(new THREE.Vector3()).y; };
  tick(10);
  assert.ok(head() > 1.3, `standing: ${head().toFixed(2)} m`);
  tick(60, { alive: false });
  const lies = head();
  assert.ok(lies < 0.6, `down: ${lies.toFixed(2)} m`);
  again();
  for (let i = 0; i < 10; i++) {
    tick(1, { alive: false });
    assert.ok(Math.abs(head() - lies) < 0.05, `${i}: the head at ${head().toFixed(2)} m, it lay at ${lies.toFixed(2)}`);
  }
  tick(40, { warp: 1 });
  assert.ok(head() > 1.3, `back in the game: ${head().toFixed(2)} m`);
});
