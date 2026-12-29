// How the figures walk, jog, run, crouch, set off and stop, measured as people are measured in a movement lab, on the figures as
// the game poses them. (28 Dec 2026: before, jogging the hips went straight as if on a rail and the hands never came behind the
// shoulders; crouched they hung 7 to 8 degrees to the right; a jog stopped with the foot only 11 cm ahead of the hips; and
// they jumped from standing without going down for it. The bounds lie round what the recorded people do: tools/player_rig.py
// CAPTURED.)
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../../tools/dev/pose_compare.mjs'; // the game's modules in node

const THREE = await import('three');
const { bodyReady, buildSwat } = await import('./swat.ts');
const { footStep, ownStep, stopsIn } = await import('../footMove.ts');
assert.ok((await bodyReady(0)) && (await bodyReady(1)), 'the models are in');

const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
const PLACES = ['Body', 'Neck', 'Head', ...['L', 'R'].flatMap((s) => ['UpperArm', 'LowerArm', 'Wrist', 'UpperLeg', 'LowerLeg', 'Foot', 'Toe'].map((n) => n + s))];
const DEG = 180 / Math.PI;
const WALK = 1.4, JOG = 2.45, SPRINT = 3.5;

/** A figure on the flat with the keys `keys(t)` (m/s to the right and ahead) for `secs`, seen as from behind (or `another`: a player who plays from their own eyes, seen by you): a row of bone places (x right, y up, z ahead; m) per picture. */
function takes(kind, secs, keys, more = {}, hz = 60, another = false, ground = null) {
  const real = Math.random;
  let seed = 5;
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  try {
    const body = buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), box, box, null, undefined, kind);
    const holder = new THREE.Group().add(body.root), bones = PLACES.map((n) => body.root.getObjectByName(n)), v = { x: 0, z: 0 }, p = new THREE.Vector3(), rows = [];
    let rest = { x: 0, z: 0 }, up = null, rises = 0; // off the ground: how fast up; and how fast another one is seen to go up
    for (let f = 0; f < secs * hz; f++) {
      const [right, ahead, jumps] = keys(f / hz), wish = { x: right, z: -ahead }, moves = Math.hypot(right, ahead) > 0;
      const went = Math.hypot(v.x, v.z);
      if (moves) rest = null;
      else rest ??= { x: holder.position.x + (v.x / went) * stopsIn(went, !another), z: holder.position.z + (v.z / went) * stopsIn(went, !another) };
      (another ? footStep : ownStep)(v, wish.x, wish.z, 1 / hz, 1);
      holder.position.x += v.x / hz;
      holder.position.z += v.z / hz;
      const floor = ground ? ground(holder.position.x, holder.position.z) : 0, was = holder.position.y, gap = floor - was;
      if (jumps) (up = 3.04), (holder.position.y = floor); // (from the tread they stand on, as the player's own feet do)
      if (up !== null) {
        // (down again, also on a higher tread that comes under them on the way up)
        holder.position.y += up / hz;
        up -= 9.81 / hz;
        if (holder.position.y <= floor) (holder.position.y = floor), (up = null);
      } else holder.position.y += Math.abs(gap) > 0.6 ? gap : gap * (1 - Math.exp(-21 / hz)); // (as the player's own feet go up a step)
      rises += ((holder.position.y - was) * hz - rises) * Math.min(1, 2 * (1 - Math.exp(-12 / hz))); // (avatars.ts)
      holder.updateMatrixWorld(true);
      const extra = typeof more === 'function' ? more(f / hz) : more;
      body.animate(1 / hz, { speed: Math.hypot(v.x, v.z), forward: -v.z, side: v.x, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: 0, air: up === null ? 0 : holder.position.y - floor, vy: another ? rises : up ?? 0, ground: ground ?? (() => 0), seat: null, far: 3, ...(another ? { look: null, rest: rest ?? undefined } : { look: { yaw: 0, pitch: 0 }, rest, wish }), ...extra });
      holder.updateMatrixWorld(true);
      rows.push(Object.fromEntries(bones.map((b, i) => (p.setFromMatrixPosition(b.matrixWorld), [PLACES[i], { x: p.x, y: p.y, z: -p.z }]))));
    }
    body.dispose?.();
    return rows;
  } finally {
    Math.random = real;
  }
}
const spread = (l) => Math.max(...l) - Math.min(...l);
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
/** 1: two rows go up and down together, -1: against each other. */
const alike = (a, b) => {
  const [p, q] = [a, b].map((l) => l.map((v) => v - mean(l)));
  return mean(p.map((v, i) => v * q[i])) / Math.sqrt(mean(p.map((v) => v * v)) * mean(q.map((v) => v * v)));
};
const angle = (a, b, c) => {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z], w = [c.x - b.x, c.y - b.y, c.z - b.z];
  return Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / Math.hypot(...u) / Math.hypot(...w)))) * DEG;
};
/** How far (degrees) a line from left to right is turned to the left, and how far the trunk leans ahead and to the right. */
const turned = (r, part) => Math.atan2(r[`${part}R`].z - r[`${part}L`].z, r[`${part}R`].x - r[`${part}L`].x) * DEG;
const ahead = (r) => Math.atan2(r.Neck.z - r.Body.z, r.Neck.y - r.Body.y) * DEG;
const aside = (r) => Math.atan2(r.Neck.x - r.Body.x, r.Neck.y - r.Body.y) * DEG;
/** The upper arm out from the body, degrees. */
const out = (r, s) => Math.asin(((s === 'R' ? 1 : -1) * (r[`LowerArm${s}`].x - r[`UpperArm${s}`].x)) / Math.hypot(...['x', 'y', 'z'].map((k) => r[`LowerArm${s}`][k] - r[`UpperArm${s}`][k]))) * DEG;

/** A foot that bears the body keeps its place: how far (m) its ball goes from where it came down, as long as it is down. */
function slides(rows) {
  let most = 0;
  for (const s of ['L', 'R']) {
    const low = rows.map((r) => r[`Toe${s}`].y).sort((a, b) => a - b)[Math.floor(rows.length * 0.02)];
    let from = null, n = 0;
    for (const r of rows) {
      const t = r[`Toe${s}`];
      if (t.y > low + 0.012) { from = null; n = 0; continue; }
      if (++n === 3) from = t; // (it has come to rest)
      if (from) most = Math.max(most, Math.hypot(t.x - from.x, t.z - from.z));
    }
  }
  return most;
}

/** A place that leaps: how much further (m) it goes in one picture than it was going, at the most; and a foot that tips over: how many degrees so. */
const leaps = (rows, places) => Math.max(...places.flatMap((n) => rows.slice(2).map((r, i) => Math.hypot(...['x', 'y', 'z'].map((k) => r[n][k] - 2 * rows[i + 1][n][k] + rows[i][n][k])))));
const tips = (rows) => {
  const points = (r, s) => Math.atan2(r[`Toe${s}`].y - r[`Foot${s}`].y, Math.hypot(r[`Toe${s}`].x - r[`Foot${s}`].x, r[`Toe${s}`].z - r[`Foot${s}`].z)) * DEG;
  return Math.max(...['L', 'R'].flatMap((s) => rows.slice(2).map((r, i) => Math.abs(points(r, s) - 2 * points(rows[i + 1], s) + points(rows[i], s)))));
};
/** Treads of 28 cm, `rise` m each, from 1.2 m ahead on. */
const flight = (rise) => (x, z) => rise * Math.max(0, Math.min(40, Math.floor((-z - 1.2) / 0.28) + 1));

/** What a movement lab writes down of someone going straight ahead. */
function lab(rows) {
  const pelvis = rows.map((r) => turned(r, 'UpperLeg')), chest = rows.map((r) => turned(r, 'UpperArm'));
  const arms = rows.map((r) => r.WristL.z - r.WristR.z), legs = rows.map((r) => r.FootL.z - r.FootR.z);
  const hands = ['L', 'R'].flatMap((s) => rows.map((r) => r[`Wrist${s}`].z - r[`UpperArm${s}`].z)), elbows = ['L', 'R'].flatMap((s) => rows.map((r) => angle(r[`UpperArm${s}`], r[`LowerArm${s}`], r[`Wrist${s}`])));
  return {
    'hips aside': spread(rows.map((r) => r.Body.x)) * 100, 'hips up and down': spread(rows.map((r) => r.Body.y)) * 100,
    'pelvis turns': spread(pelvis), 'chest turns': spread(chest), 'arms with legs': alike(arms, legs),
    'hand behind': -Math.min(...hands) * 100, 'hand ahead': Math.max(...hands) * 100, 'elbow bent to': Math.min(...elbows), 'elbow open to': Math.max(...elbows),
    'elbows out': Math.max(mean(rows.map((r) => out(r, 'L'))), mean(rows.map((r) => out(r, 'R')))), 'trunk ahead': mean(rows.map(ahead)), 'trunk aside': Math.abs(mean(rows.map(aside))), 'foot slides': slides(rows) * 100,
  };
}
const said = (o) => Object.entries(o).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ');
const within = (what, got, bounds) => {
  if (process.env.SAY) console.log(`${what}: ${said(got)}`);
  for (const [k, [least, most]] of Object.entries(bounds)) assert.ok(got[k] >= least && got[k] <= most, `${what}: ${k} ${got[k].toFixed(1)} is not within ${least} and ${most} (${said(got)})`);
};
const WHO = ['a man', 'a woman'];
const FREE = { 'arms with legs': [-1, -0.7], 'foot slides': [0, 3], 'trunk aside': [0, 3] };

for (const kind of [0, 1]) {
  test(`${WHO[kind]} walking: the weight goes over from foot to foot, pelvis and chest turn with the steps, the arms hang and swing against the legs`, () => {
    within('walking', lab(takes(kind, 5, () => [0, WALK]).slice(120)), { ...FREE, 'hips aside': [1, 6], 'pelvis turns': [6, 32], 'chest turns': [6, 30], 'hand behind': [5, 35], 'hand ahead': [15, 45], 'elbow open to': [150, 180], 'elbows out': [0, 25], 'trunk ahead': [-6, 6] });
  });
  test(`${WHO[kind]} jogging and at a sprint: the elbows go back past the body, close to it, and the trunk leans a little`, () => {
    for (const [name, pace] of [['jogging', JOG], ['at a sprint', SPRINT]]) within(name, lab(takes(kind, 5, () => [0, pace]).slice(120)), { ...FREE, 'hips aside': [0.8, 8], 'hips up and down': [4, 15], 'pelvis turns': [6, 32], 'chest turns': [20, 65], 'hand behind': [2, 45], 'hand ahead': [10, 45], 'elbow bent to': [30, 85], 'elbow open to': [70, 160], 'elbows out': [0, 30], 'trunk ahead': [1, 15] });
  });
  test(`${WHO[kind]} jogging with a pistol in hand: that elbow stays by the body too`, () => {
    const rows = takes(kind, 4, () => [0, JOG], { armed: true }).slice(120), right = mean(rows.map((r) => out(r, 'R'))), left = mean(rows.map((r) => out(r, 'L')));
    assert.ok(Math.abs(right) < 32 && Math.abs(left) < 32, `the elbows ${right.toFixed(0)} and ${left.toFixed(0)} degrees out`);
  });
  test(`${WHO[kind]} going crouched, ahead or backwards, doesn't hang over to one side`, () => {
    for (const pace of [0.63, -0.63]) {
      const lean = mean(takes(kind, 6, () => [0, pace], { crouch: true }).slice(120).map(aside));
      assert.ok(Math.abs(lean) < 4, `${pace} m/s: ${lean.toFixed(1)} degrees`);
    }
  });
  test(`${WHO[kind]} setting off leans into it and pushes off, at any frame rate; stopping, a foot goes ahead of the body`, () => {
    const off = {};
    for (const hz of [30, 60, 144]) {
      const rows = takes(kind, 3, (t) => (t < 0.5 ? [0, 0] : [0, JOG]), {}, hz), at = (a, b) => rows.slice(Math.round(a * hz), Math.round(b * hz));
      const line = (r) => Math.atan2(r.Neck.z - Math.min(r.ToeL.z, r.ToeR.z), r.Neck.y) * DEG; // from the foot that pushes to the neck
      off[hz] = Math.max(...at(0.5, 0.95).map(ahead));
      const push = Math.max(...at(0.6, 1).map(line)), then = mean(at(2, 3).map(ahead));
      if (process.env.SAY) console.log(`setting off at ${hz} Hz: the trunk ${off[hz].toFixed(1)} ahead, the line from the foot ${push.toFixed(1)}; jogging then ${then.toFixed(1)}`);
      assert.ok(off[hz] > then + 4 && off[hz] < 28, `${hz} Hz: the trunk leans ${off[hz].toFixed(1)} degrees as they set off, ${then.toFixed(1)} going on`);
      assert.ok(push > 14, `${hz} Hz: from the foot that pushes to the neck ${push.toFixed(1)} degrees`);
    }
    assert.ok(Math.abs(off[30] - off[144]) < 4, `${said(off)} degrees`);
    for (const pace of [JOG, SPRINT]) {
      const rows = takes(kind, 4, (t) => (t < 2 ? [0, pace] : [0, 0])), after = rows.slice(120);
      const front = Math.max(...after.slice(0, 40).map((r) => Math.max(r.FootL.z, r.FootR.z) - r.Body.z)) * 100;
      const still = after.slice(100), moves = Math.max(...PLACES.flatMap((n) => still.slice(1).map((r, i) => Math.hypot(r[n].x - still[i][n].x, r[n].y - still[i][n].y, r[n].z - still[i][n].z) * 60)));
      if (process.env.SAY) console.log(`stopping from ${pace}: a foot ${front.toFixed(0)} cm ahead of the hips; after 1.7 s the fastest bone ${moves.toFixed(2)} m/s`);
      assert.ok(front > 25 && front < 70, `from ${pace} m/s: the foot that brakes ${front.toFixed(0)} cm ahead of the hips`);
      assert.ok(moves < 0.35, `from ${pace} m/s: after 1.7 s something still goes at ${moves.toFixed(2)} m/s`);
    }
  });
  // (28 Dec 2026: the last foot of a stop scraped along the ground for up to 47 cm, its toes hanging as the stride had them, and
  // turned on the spot by 28 degrees as it stood; other players' figures, who stop quicker, did it at every other stop.)
  for (const another of [false, true]) test(`${WHO[kind]}${another ? ' as another player sees them' : ''} coming to a stand sets the feet down where they stay, with a rifle and without`, () => {
    for (const armed of [false, true]) for (const pace of [WALK, JOG, SPRINT]) {
      // Going for 1.5 to 2.1 s at a time, so that the key comes up at every moment of the stride.
      const goes = [1.5, 1.98, 1.78, 1.63, 2.05, 1.87, 1.56], turns = goes.map((g, i) => goes.slice(0, i).reduce((a, b) => a + b + 1.2, 0));
      const going = (t) => { const i = turns.findLastIndex((at) => t >= at); return t - turns[i] < goes[i]; };
      const rows = takes(kind, turns.at(-1) + goes.at(-1) + 1.2, (t) => (going(t) ? [0, pace] : [0, 0]), { armed, weapon: 'rifle' }, 60, another);
      const slid = slides(rows.slice(60)) * 100, neck = Math.max(...rows.slice(61).map((r, i) => Math.hypot(r.Neck.x - rows[i + 60].Neck.x, r.Neck.y - rows[i + 60].Neck.y, r.Neck.z - rows[i + 60].Neck.z) * 60)), bends = Math.max(...rows.slice(60).map((r) => Math.abs(ahead(r))));
      const what = `${armed ? 'with a rifle ' : ''}from ${pace} m/s`;
      if (process.env.SAY) console.log(`stopping ${another ? '(another) ' : ''}${what}: a foot on the ground slides ${slid.toFixed(1)} cm; the neck ${neck.toFixed(1)} m/s at most, the trunk ${bends.toFixed(0)} degrees`);
      assert.ok(slid < 5, `${what}: a foot on the ground slides ${slid.toFixed(1)} cm`); // (the most is a small last step that skims the ground as it comes down)
      assert.ok(neck < pace + 1.5, `${what}: the neck goes ${neck.toFixed(1)} m/s`);
      assert.ok(bends < 28, `${what}: the trunk leans ${bends.toFixed(0)} degrees`);
    }
  });
  // (29 Dec 2026: the last step of a stop began with the heel, up from pushing off, down on the ground in one picture; and the key
  // pressed again at once, the foot on its way to a stand dropped 20 to 36 cm in one. On a stair the hips went a whole tread up or
  // down in one picture as well.)
  const THEN = { 'and stand': () => [0, 0], 'and go on': (pace) => [0, pace], 'and turn back': (pace) => [0, -pace], 'and go aside': (pace) => [pace, 0] };
  for (const [where, rise] of [['on the flat', 0], ['up a stair', 0.175], ['down a stair', -0.175]]) test(`${WHO[kind]} stopping ${where}, to stand, to go on or to turn: no foot leaps, nor the hips`, () => {
    for (const [what, then] of Object.entries(THEN)) {
      const got = { feet: [], hips: [], tips: [] };
      for (let i = 0; i < 9; i++) {
        const pace = [SPRINT, WALK, JOG][i % 3], goes = 1.5 + 0.083 * i, waits = 0.08 + ((i * 0.19) % 0.45);
        const rows = takes(kind, goes + waits + 0.9, (t) => (t < goes ? [0, pace] : t < goes + waits ? [0, 0] : then(pace)), { armed: i % 2 > 0, weapon: 'rifle' }, 60, false, rise ? flight(rise) : null).slice(Math.round(goes * 60) - 3);
        got.feet.push(leaps(rows, ['FootL', 'FootR', 'ToeL', 'ToeR']) * 100), got.hips.push(leaps(rows, ['Body']) * 100), got.tips.push(tips(rows));
      }
      // (Before: on the flat a foot 13 to 25 cm and tips of 57 degrees; on a stair 9 to 20 cm on average, 36 at the most, and tips of 60.)
      const most = Object.fromEntries(Object.entries(got).flatMap(([k, l]) => [[k, Math.max(...l)], [`${k} on average`, mean(l)]]));
      within(`stopping ${where} ${what}`, most, rise ? { feet: [0, 25], 'feet on average': [0, what === 'and stand' ? 8.6 : 13.5], hips: [0, 10], tips: [0, 38] } : { feet: [0, 12.5], 'feet on average': [0, 8.5], hips: [0, 5], tips: [0, 32] });
    }
  });
  // (29 Dec 2026: off a stair the feet let go of their treads all at once, 30 to 70 cm in one picture and 106 at the most; and one who
  // came past the edge of a tread, going up or down, was on the ground for that picture: the hips went 27 cm down and up again.)
  const WAYS = { 'and go on': (pace) => [0, pace], 'and stand': () => [0, 0], 'and turn back': (pace) => [0, -pace] };
  for (const [where, rise] of [['up a stair', 0.175], ['down a stair', -0.175]]) test(`${WHO[kind]} jumping ${where}: no foot leaps off its tread, nor the hips`, () => {
    for (const another of [false, true]) for (const [what, then] of Object.entries(WAYS)) {
      const got = { feet: [], hips: [] };
      for (let i = 0; i < 9; i++) {
        const pace = [SPRINT, WALK, JOG][i % 3], goes = 1.5 + 0.083 * i, off = Math.round((goes + [0, 0.1, 0.22][Math.floor(i / 3)]) * 60);
        const rows = takes(kind, goes + 1.3, (t) => [...(t < goes ? [0, pace] : then(pace)), Math.round(t * 60) === off], { armed: i % 2 > 0, weapon: 'rifle' }, 60, another, flight(rise)).slice(Math.round(goes * 60) - 3);
        got.feet.push(leaps(rows, ['FootL', 'FootR', 'ToeL', 'ToeR']) * 100), got.hips.push(leaps(rows, ['Body']) * 100);
      }
      const most = Object.fromEntries(Object.entries(got).flatMap(([k, l]) => [[k, Math.max(...l)], [`${k} on average`, mean(l)]]));
      within(`jumping ${where} ${what}${another ? ' (another)' : ''}`, most, { feet: [0, 33], 'feet on average': [0, 17.5], hips: [0, 13], 'hips on average': [0, 8.5] });
    }
  });
  test(`${WHO[kind]}, another player, who hops on a stair and sprints on up it is on its treads again as they come down`, () => {
    const all = [];
    for (let i = 0; i < 12; i++) {
      // Off the ground for five pictures, the next tread comes under them; and on they go, up at 2.1 m/s.
      const off = 1.5 + 0.03 * i, rise = flight(0.175);
      const rows = takes(kind, off + 0.8, () => [0, SPRINT], (t) => (t >= off && t < off + 0.08 ? { air: 0.12, vy: 3 } : {}), 60, true, rise).slice(-36);
      const down = rows.filter((r) => ['L', 'R'].some((s) => Math.abs(r[`Toe${s}`].y - rise(r[`Toe${s}`].x, -r[`Toe${s}`].z)) < 0.045)).length / rows.length;
      all.push(down * 100);
    }
    if (process.env.SAY) console.log(`on up the stair: a foot on its tread in ${all.map((v) => v.toFixed(0)).join(', ')} % of the pictures`);
    assert.ok(mean(all) > 22, `a foot on its tread in ${mean(all).toFixed(0)} % of the pictures`); // (one whose figure stays in its jump for as long as it goes up: 0 to 11)
  });
  // (29 Dec 2026: the hips hung from the stair they had been on, four to nine pictures long, and a foot reached for its old tread and
  // came down 1.2 m in one picture.)
  test(`${WHO[kind]} put on another floor of the same place, on a stair, is there whole at once`, () => {
    for (const by of [-3, -1.1, 1.1, 3]) for (const pace of [WALK, JOG, SPRINT]) {
      let floor = 0;
      const rows = takes(kind, 2.2, (t) => ((floor = t < 1.7 ? 0 : by), [0, pace]), {}, 60, false, (x, z) => flight(0.175)(x, z) + floor), at = Math.round(1.7 * 60);
      const went = rows[at].Body.y - rows[at - 1].Body.y, leap = leaps(rows.slice(at), ['FootL', 'FootR', 'Body']) * 100;
      if (process.env.SAY) console.log(`${by} m up at ${pace} m/s: the hips ${went.toFixed(2)} m with it; after that a leap of ${leap.toFixed(1)} cm at the most`);
      assert.ok(Math.abs(went - by) < 0.15, `${by} m up at ${pace} m/s: the hips went ${went.toFixed(2)} m with it`);
      assert.ok(leap < 16, `${by} m up at ${pace} m/s: a leap of ${leap.toFixed(0)} cm after it`);
    }
  });
  test(`${WHO[kind]} jumping from standing goes down in the knees first, the hands back`, () => {
    const rows = takes(kind, 1.2, () => [0, 0], (t) => ({ coil: t >= 1 && t < 1.11 })), before = rows[58], down = rows[66];
    const by = (before.Body.y - down.Body.y) * 100, hands = mean(['L', 'R'].map((s) => before[`Wrist${s}`].z - down[`Wrist${s}`].z)) * 100;
    if (process.env.SAY) console.log(`before a jump: the hips ${by.toFixed(1)} cm down, the hands ${hands.toFixed(1)} cm back`);
    assert.ok(by > 6 && by < 25, `the hips ${by.toFixed(1)} cm down`);
    assert.ok(hands > 4, `the hands ${hands.toFixed(1)} cm back`);
  });
}

test('standing, one leg bears the weight and both soles are on the ground; they breathe and look round, and never stand like a statue', () => {
  for (const kind of [0, 1]) {
    const rows = takes(kind, 14, () => [0, 0]).slice(60), knee = (r, s) => angle(r[`UpperLeg${s}`], r[`LowerLeg${s}`], r[`Foot${s}`]);
    const knees = ['L', 'R'].map((s) => mean(rows.map((r) => knee(r, s)))).sort((a, b) => a - b), feet = Math.max(...['L', 'R'].map((s) => spread(rows.map((r) => r[`Foot${s}`].y)))) * 100;
    const head = Math.hypot(spread(rows.map((r) => r.Head.x)), spread(rows.map((r) => r.Head.z))) * 100;
    if (process.env.SAY) console.log(`standing: knees ${knees.map((k) => k.toFixed(0))}, the feet go ${feet.toFixed(1)} cm up, the head ${head.toFixed(1)} cm about`);
    assert.ok(knees[1] > 160 && knees[1] < 178 && knees[0] > 145, `the knees ${knees.map((k) => k.toFixed(0))} degrees`);
    assert.ok(feet < 2.5, `the feet go ${feet.toFixed(1)} cm up and down`);
    assert.ok(head > 1, `the head goes about by ${head.toFixed(1)} cm`);
  }
});

test('gone on far off and back near you, their feet are under them: none comes from where it was drawn before', () => {
  for (const kind of [0, 1]) for (const another of [false, true]) {
    let most = 0, leap = 0;
    for (let i = 0; i < 6; i++) {
      // Near you for a second, then further off (poseTurns.ts FAR: posed without holding the ground) as they stand and set off again the other way; and near again.
      const back = 4 + 0.11 * i, away = (t) => t > 1 && t < back;
      const rows = takes(kind, back + 0.7, (t) => (t < 1.5 ? [0, JOG] : t < 3 ? [0, 0] : [0, -JOG]), (t) => (away(t) ? { far: 40, ground: null } : {}), 60, another);
      for (const r of rows) for (const s of ['L', 'R']) most = Math.max(most, Math.hypot(...['x', 'y', 'z'].map((k) => r[`Foot${s}`][k] - r.Body[k])));
      leap = Math.max(leap, leaps(rows.slice(Math.round(back * 60) - 3), ['FootL', 'FootR']));
    }
    if (process.env.SAY) console.log(`back from far off (${WHO[kind]}${another ? ', another' : ''}): the feet at most ${most.toFixed(2)} m from the hips, a leap of ${(leap * 100).toFixed(1)} cm`);
    assert.ok(most < 1, `a foot ${most.toFixed(2)} m from the hips`);
    assert.ok(leap < 0.16, `a foot leaps ${(leap * 100).toFixed(0)} cm`); // (106 cm, going on from where it was drawn three seconds before)
  }
});
