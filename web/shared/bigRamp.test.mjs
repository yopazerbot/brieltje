// The big ramp of the track in the woods (bigRamp.mjs): its wood without a step, clear of the trunks and of the loop under
// it, nothing solid in a rider's way, and a landing where the flight ends.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { climbLine, climbTop, guided, HALF_CLIMB, HALF_RUN, landLift, landTop, LAND_TO, LANDING, legs, LIP, onRun, PLATFORM, POSTS, rails, raisedAt, rampBlocks, runSlope, runTop, runWay } from './bigRamp.mjs';
import { makeTerrain } from './terrain.mjs';
import { START_DECK, startDeck, trailAt, trailLift, trailLine } from './trail.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const terrain = makeTerrain(json('./terrain.json'));
const bare = (x, z) => terrain.bare(x, z);
const trunks = [...json('../src/data/house_shell.json').surroundings.trees, ...json('../src/data/village.json').trees].filter((t) => t.x > -400 && t.x < -290 && t.z > -160 && t.z < -60);
const climb = climbLine();
const loop = trailLine('loop');
const [DX, DZ] = runWay();

test('up the boardwalk and down the run without a step, no steeper than a bike rides', () => {
  assert.ok(climb.long > 80 && climb.long < 120, `${climb.long} m`);
  for (let s = 0; s < climb.long; s += 0.1) {
    const up = (climbTop(s + 0.1) - climbTop(s)) / 0.1;
    assert.ok(up > -1e-9 && up < 0.15, `${up.toFixed(3)} at ${s.toFixed(1)} m`);
  }
  assert.ok(Math.abs(climbTop(climb.long) - PLATFORM.y) < 1e-9);
  for (let u = 0; u < LIP; u += 0.05) {
    assert.ok(Math.abs(runTop(u + 0.05) - runTop(u)) < 0.62 * 0.05 + 1e-6, `${u.toFixed(2)} m`);
    assert.ok(Math.abs((runTop(u + 0.001) - runTop(u)) / 0.001 - runSlope(u)) < 2e-3, `its slope at ${u.toFixed(2)} m`);
  }
  // It really is a big one: over 11 m down and a lip five metres over the woods.
  const drop = PLATFORM.y - Math.min(...Array.from({ length: 300 }, (_, i) => runTop(i / 10)));
  assert.ok(drop > 9, `${drop} m down`);
  assert.ok(PLATFORM.y - bare(...onRun(2)) > 11 && runTop(LIP) - bare(...onRun(LIP)) > 4.5);
});

test('its foot is on the start\'s own deck, at the deck\'s height, clear of where the bikes stand', () => {
  const d = startDeck();
  const [x, z] = climb.at(0);
  const [u, v] = [(x - d.x) * d.dx + (z - d.z) * d.dz, -(x - d.x) * d.dz + (z - d.z) * d.dx];
  assert.ok(Math.abs(u) < START_DECK.long / 2 && Math.abs(v) < START_DECK.wide / 2, `${u}, ${v}`);
  assert.ok(Math.abs(climbTop(0) - terrain.height(x, z)) < 0.05);
  for (const k of Object.values(json('./bike.json').bikes)) if (k.kind === 'mtb') assert.ok(!(raisedAt(k.park.x, k.park.z)), 'a bike stands on the way up');
});

test('it goes between the trunks, and its legs stand beside the loop', () => {
  assert.ok(trunks.length > 60, `${trunks.length} trunks read`);
  const clear = (x, z, half, what) => { for (const t of trunks) assert.ok(Math.hypot(t.x - x, t.z - z) > half + 0.45, `${what} at ${x.toFixed(1)}, ${z.toFixed(1)}: a trunk`); };
  for (let s = 0; s < climb.long; s += 0.5) clear(...climb.at(s).slice(0, 2), HALF_CLIMB, 'the boardwalk');
  for (let u = 0; u <= PLATFORM.long; u += 0.5) for (const t of [-PLATFORM.half, 0, PLATFORM.half]) clear(...onRun(u, t), 0, 'the platform');
  for (let u = PLATFORM.long; u < LAND_TO; u += 0.5) clear(...onRun(u), u < LIP ? HALF_RUN : LANDING.half, 'the run and the flight');
  const all = legs(bare);
  assert.ok(all.length > 60);
  for (const [x, z, top, r] of all) {
    clear(x, z, r, 'a leg');
    assert.ok(top > bare(x, z), 'a leg in the ground');
    for (let s = 0; s < loop.long; s += 0.5) assert.ok(Math.hypot(loop.at(s)[0] - x, loop.at(s)[1] - z) > loop.half + 0.8, `a leg on the loop at ${s} m`);
  }
  // The loop goes through under the flight, with room for a quad and its rider: nothing of the ramp stands or hangs there.
  for (let s = 0; s < 20; s += 0.25) for (const t of [-1.4, 0, 1.4]) {
    const [x, z, dx, dz] = loop.at(s);
    assert.equal(raisedAt(x - dz * t, z + dx * t), null);
    assert.equal(landLift(x - dz * t, z + dx * t), 0);
  }
});

test('nothing solid of it reaches into a rider on it, and what is under it can be walked under', () => {
  const blocks = rampBlocks(0, bare);
  const body = blocks.filter((b) => b.n === 'ramp');
  const middle = (b) => b.p[0].reduce((a, p) => [a[0] + p[0] / b.p[0].length, a[1] + p[1] / b.p[0].length], [0, 0]);
  const at = (x, z, y, what) => {
    for (const b of body) {
      const [bx, bz] = middle(b);
      if (Math.hypot(bx - x, bz - z) > 1.1 || b.y1 <= y + 0.2 || b.y0 > y + 1.75) continue;
      if (b.p[0].some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.92)) assert.fail(`${what} at ${x.toFixed(1)}, ${z.toFixed(1)}: a block up to ${(b.y1 - y).toFixed(2)} m over its wheels`);
    }
  };
  for (let s = 0; s < climb.long - 3; s += 0.25) at(...climb.at(s).slice(0, 2), climbTop(s), 'the boardwalk');
  for (let u = 0.9; u < LIP; u += 0.25) at(...onRun(u), runTop(u), 'the run');
  // The server's have no rails: those stop who walks and no shot.
  const server = rampBlocks(0, bare, false);
  assert.ok(server.length < blocks.length && !server.some((b) => b.n === 'ramprail'));
  for (const b of blocks) assert.ok(b.y1 > b.y0 && b.p[0].every((p) => p.every(Number.isFinite)));
  // Between the posts at its foot a bike fits and a quad doesn't.
  const quad = Object.values(json('./car.json').cars).find((c) => c.quad);
  assert.ok(2 * (POSTS.t - POSTS.r) < quad.width && 2 * (POSTS.t - POSTS.r) > json('./bike.json').width + 0.4);
});

test('its rails run along every edge up there, open where one rides on and off', () => {
  const rows = rails();
  const posts = rows.flat();
  const near = (x, z) => Math.min(...posts.map((p) => Math.hypot(p[0] - x, p[1] - z)));
  for (let s = POSTS.s + 1; s < climb.long - 4; s += 1) {
    const [x, z, dx, dz] = climb.at(s);
    for (const t of [-HALF_CLIMB, HALF_CLIMB]) assert.ok(near(x - dz * t, z + dx * t) < 0.8, `the boardwalk's edge at ${s} m`);
  }
  for (const t of [-0.5, 0, 0.5]) assert.ok(near(...onRun(PLATFORM.long, t)) > 0.4, 'the way down is shut');
  for (const [x, z, y] of posts) assert.ok(y > -0.4 && y <= PLATFORM.y + 1e-9, `${x}, ${z}: ${y}`);
});

test('its rails lead a bike: never past an edge, to the middle on the run, and not at all beside or under it', () => {
  const yaw = Math.atan2(-DX, -DZ);
  for (let s = POSTS.s; s < climb.long - 3; s += 0.7) {
    const [x, z, dx, dz] = climb.at(s);
    for (const t of [-0.8, 0.8]) {
      const led = guided(x - dz * t, z + dx * t, climbTop(s), Math.atan2(-dx, -dz), 1 / 60);
      assert.ok(led && !led.run, `${s} m`);
      assert.ok(Math.abs(raisedAt(led.x, led.z).t) < HALF_CLIMB - 0.3);
      assert.equal(guided(x - dz * t, z + dx * t, climbTop(s) - 3, yaw, 1 / 60), null, 'under it');
    }
  }
  let [x, z] = onRun(12, 0.5);
  for (let i = 0; i < 120; i++) ({ x, z } = guided(x, z, runTop(12), yaw, 1 / 60));
  assert.ok(Math.abs(raisedAt(x, z).t) < 0.05, 'led to the middle');
  assert.equal(guided(...onRun(12, 3), runTop(12), yaw, 1 / 60), null);
  // Turned round, it is led back up, not spun about.
  const back = guided(...onRun(12, 0.3), runTop(12), yaw + Math.PI, 1 / 60);
  assert.ok(Math.cos(back.way - yaw - Math.PI) > 0.999);
});

test('who comes off the lip lands on the landing, slow or fast', () => {
  const base = bare(...onRun(LIP + LANDING.at));
  assert.ok(runTop(LIP) > base + LANDING.h + 0.7, 'the lip is higher than the landing\'s front');
  for (let v = 9.8; v <= 12.4; v += 0.2) {
    // (the bike's own way up off a slope: v times the slope, world/mtb.ts)
    let [u, y, up] = [LIP, runTop(LIP), Math.min(7, v * 0.6) - 0.3];
    while (u < LAND_TO + 10) {
      u += v / 240;
      up -= 9.81 / 240;
      y += up / 240;
      if (y <= terrain.height(...onRun(u))) break;
    }
    assert.ok(u > LIP + LANDING.at && u < LAND_TO, `${v.toFixed(1)} m/s: down at ${u.toFixed(1)} m`);
  }
});

test('the landing is ground like the track\'s: its height, its soil, nothing beside it; and from it there is a way back to the start', () => {
  for (let d = 0.05; d < LAND_TO - LIP - LANDING.at; d += 0.4) {
    const [x, z] = onRun(LIP + LANDING.at + d);
    assert.ok(Math.abs(trailLift(x, z) - landTop(d)) < 0.35, `${d.toFixed(1)} m`);
    assert.equal(trailAt(x, z)?.on, 'earth');
    if (d > 0.3) assert.ok(landTop(d - 0.3) - landTop(d) < 0.15);
  }
  for (const [u, t] of [[LIP + 1, 0], [LIP + LANDING.at - 0.2, 0], [LIP + LANDING.at + 3, 2.6], [LIP + LANDING.at + 3, -2.6]]) assert.equal(landLift(...onRun(u, t)), 0);
  const back = trailLine('back');
  const [sx, sz] = back.at(0);
  assert.ok(trailAt(sx, sz)?.on, 'it begins under the landing\'s end');
  const [ex, ez] = back.at(back.long);
  let near = Infinity;
  for (let s = 0; s < loop.long; s += 0.5) near = Math.min(near, Math.hypot(loop.at(s)[0] - ex, loop.at(s)[1] - ez));
  assert.ok(near < 1.2, `it ends ${near.toFixed(2)} m from the loop's middle`);
  const d = startDeck();
  assert.ok(Math.hypot(ex - d.x, ez - d.z) < 9);
  for (let s = 0; s < back.long; s += 0.5) {
    const [x, z] = back.at(s);
    for (const t of trunks) assert.ok(Math.hypot(t.x - x, t.z - z) > back.half + 0.7, `a trunk on the way back at ${s} m`);
  }
});
