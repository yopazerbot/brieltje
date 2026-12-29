// Turning round, setting off and stopping at a run as a player sees it: the game's own player, camera and network track with real
// figures (tools/dev/figure_lab.mjs), with the recordings of people (net/moves.ts) and, as on Low, without; with and without a gun.
// No foot leaps, slides or goes into the ground, hips and head go evenly, and people go low and lean over. (SAY=1 prints the numbers; changes of mind: movesMind.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { another, hips, leaps, over, recordings, sinks, slides, you } from '../../../tools/dev/figure_lab.mjs';

const FEET = ['FootL', 'FootR', 'ToeL', 'ToeR'], RATES = [30, 60, 144];
const AHEAD = (sprint) => ({ moveY: 1, sprint }), BACK = (sprint) => ({ moveY: -1, sprint });
/** The scenes: what is held, and from when on it counts. */
const SCENES = {
  round: { from: 1.4, keys: (s, at) => (t) => (t < 0.3 ? {} : t < at ? AHEAD(s) : BACK(s)) },
  start: { from: 0.4, keys: (s, at) => (t) => (t < at - 1 ? {} : AHEAD(s)) },
  stop: { from: 1.4, keys: (s, at) => (t) => (t < 0.3 ? {} : t < at ? AHEAD(s) : {}) },
};
const most = (list) => Math.max(...list);
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** The scene over and over, at another moment of the stride each time, by the man and the woman, at a jog and at a sprint; `more`: with a gun in hand. */
function again(who, scene, hz, more = {}, runs = 3) {
  const got = { feet: [], hips: [], head: [], slides: [], deep: [], low: [], lean: [], plays: [] };
  for (const kind of [0, 1]) for (const sprint of [false, true]) for (let i = 0; i < runs; i++) {
    const at = 1.4 + i * 0.13, { from, keys } = SCENES[scene];
    const rows = who({ kind, hz, keys: keys(sprint, at), state: () => more, secs: at + 1.5, seed: 3 + i }), then = rows.filter((r) => r.t > from);
    got.feet.push(leaps(rows, FEET, hz, from)), got.hips.push(leaps(rows, ['Body'], hz, from)), got.head.push(leaps(rows, ['Head'], hz, from)), got.slides.push(slides(rows, hz, from)), got.deep.push(sinks(rows, from));
    got.low.push(Math.min(...then.map(hips))), got.lean.push(most(then.map(over))), got.plays.push(rows.filter((r) => r.plays).length / hz);
  }
  return got;
}
function within(what, got, limits) {
  if (process.env.SAY) console.log(what.padEnd(34), ['feet', 'hips', 'head', 'slides', 'deep'].map((k) => `${k} ${middle(got[k]).toFixed(1)}/${most(got[k]).toFixed(1)}`).join('  '), ` hips at ${Math.min(...got.low).toFixed(0)}-${most(got.low).toFixed(0)} cm, over ${Math.min(...got.lean).toFixed(0)}-${most(got.lean).toFixed(0)}, plays ${Math.min(...got.plays).toFixed(2)}-${most(got.plays).toFixed(2)} s`);
  for (const [k, limit] of Object.entries(limits)) assert.ok(most(got[k]) <= limit, `${what}: ${k} ${most(got[k]).toFixed(1)} cm, over ${limit}`);
}

/** What is let by, in cm as of 60 pictures a second: a foot, the hips and the head that leap, a foot on the ground that slides, or goes into it. */
const LIMITS = {
  with: { 30: { feet: 14, hips: 3.4, head: 6.2, slides: 3.4 }, 60: { feet: 8.5, hips: 2.2, head: 3.7, slides: 3.8 }, 144: { feet: 8, hips: 2.1, head: 3, slides: 2.6 } },
  without: { 30: { feet: 11, hips: 3.6, head: 5.2, slides: 4 }, 60: { feet: 11, hips: 3, head: 4.6, slides: 5 }, 144: { feet: 8.5, hips: 3, head: 4.2, slides: 4.2 } },
};
for (const mode of ['with', 'without']) {
  test(`${mode} the recordings: turning round, setting off and stopping, yours and another's: no foot leaps or slides, hips and head go evenly`, () => {
    recordings(mode === 'with');
    try {
      for (const hz of RATES) for (const [w, who] of [['yours', you], ["another's", another]]) for (const scene of Object.keys(SCENES)) {
        const got = again(who, scene, hz), what = `${mode}: ${scene}, ${w}, ${hz}/s`;
        within(what, got, { deep: 1, ...LIMITS[mode][hz] });
        // Turning round a person goes down on both legs and leans right over; setting off they lean into it (without a person's to go by, half as far).
        if (mode === 'with' && scene === 'round') assert.ok(most(got.low) < 80 && Math.min(...got.lean) > 25, `${what}: low and leaning`);
        if (mode === 'with' && scene === 'start') assert.ok(most(got.low) < 84 && Math.min(...got.lean) > 19, `${what}: leaning into it`);
        if (scene !== 'stop') assert.ok(mode === 'with' ? Math.min(...got.plays) > 0.35 : most(got.plays) === 0, `${what}: plays ${Math.min(...got.plays).toFixed(2)} s`);
      }
    } finally {
      recordings(true);
    }
  });
}

test('with a pistol, a rifle or the heaviest gun there is in their hands they do so just as evenly', () => {
  for (const weapon of ['pistol', 'rifle', 'bazooka']) for (const hz of RATES) for (const [w, who] of [['yours', you], ["another's", another]]) for (const scene of Object.keys(SCENES)) {
    const got = again(who, scene, hz, { armed: true, weapon }, 1), what = `${weapon}: ${scene}, ${w}, ${hz}/s`;
    within(what, got, { deep: 1, ...LIMITS.with[hz], hips: hz === 30 ? 3.6 : 3, head: hz === 30 ? 6.2 : 4, slides: 4 }); // (they look along it)
    if (scene !== 'stop') assert.ok(Math.min(...got.plays) > 0.35, `${what}: plays ${Math.min(...got.plays).toFixed(2)} s`);
  }
});

test('and their hands swing on as evenly: with a pistol carried in one, and with a rifle in both', () => {
  // (As the strides took over, an arm leapt from one side of the swing to the other, up to 7 cm in a picture at 144 a second
  // with a pistol; with a rifle the left hand, which came past its reach as another's gun turned ahead of their body.)
  const LIMITS = { pistol: { WristL: 7, WristR: 7.5 }, rifle: { WristL: 9, WristR: 4.2 } };
  const keys = {
    round: (s, at) => (t) => (t < 0.3 ? {} : t < at ? AHEAD(s) : BACK(s)),
    start: (s, at) => (t) => (t < at ? {} : AHEAD(s)),
    'round and on again': (s, at) => (t) => (t < 0.3 ? {} : t < at || t > at + 0.3 ? AHEAD(s) : BACK(s)),
  };
  for (const [weapon, limits] of Object.entries(LIMITS)) for (const [w, who] of [['yours', you], ["another's", another]]) for (const scene of Object.keys(keys)) {
    const top = { WristL: 0, WristR: 0 }, what = `${weapon}: ${scene}, ${w}`;
    for (let i = 0; i < 6; i++) for (const sprint of [false, true]) {
      const at = 1.4 + i * 0.067, rows = who({ kind: i % 2, hz: 144, keys: keys[scene](sprint, at), state: () => ({ armed: true, weapon }), secs: at + 1.4, seed: 3 + i });
      for (const hand of Object.keys(top)) top[hand] = Math.max(top[hand], leaps(rows, [hand], 144, at));
    }
    if (process.env.SAY) console.log(what.padEnd(40), Object.entries(top).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  '));
    for (const [hand, limit] of Object.entries(limits)) assert.ok(top[hand] <= limit, `${what}: ${hand} ${top[hand].toFixed(1)} cm, over ${limit}`);
  }
});

test('another player goes round once: also when they stop a moment later, or their messages hang', () => {
  // (29 Dec 2026: still coming round to the way they went as they stopped, one in two began a second turn; and with messages that
  // hung for a quarter of a second three in four went over half a radian too far and back.)
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const round = (what, o, at) => {
    const rows = another(o).filter((r) => r.t > at);
    let sum = 0;
    for (let i = 1; i < rows.length; i++) sum += Math.abs(wrap(rows[i].face - rows[i - 1].face));
    assert.ok(sum < Math.PI + 0.6, `${what}: round by ${sum.toFixed(2)} rad in all`);
    return sum;
  };
  const got = { stops: [], hangs: [] };
  for (const after of [0.5, 0.8, 1]) for (let i = 0; i < 12; i++) {
    const at = 1.4 + i * 0.031, stop = at + after, keys = (t) => (t < 0.3 || t > stop ? {} : t < at ? AHEAD(i % 2 > 0) : BACK(i % 2 > 0));
    got.stops.push(round(`stops ${after} s after a turn at ${at.toFixed(2)} s`, { kind: (i >> 1) % 2, seed: 3 + i, keys, secs: stop + 1 }, at));
  }
  for (const long of [0.2, 0.25, 0.3]) for (let i = 0; i < 12; i++) {
    const at = 1.4 + i * 0.074, from = at + (i % 6) * 0.06;
    got.hangs.push(round(`messages that hang ${long} s, ${(from - at).toFixed(2)} s into a turn at ${at.toFixed(2)} s`, { kind: (i >> 1) % 2, seed: 3 + i, keys: SCENES.round.keys(i % 2 > 0, at), stuck: (t) => t > from && t < from + long, secs: at + 1.6 }, at));
  }
  if (process.env.SAY) for (const [k, list] of Object.entries(got)) console.log(`round in all, ${k}: ${middle(list).toFixed(2)}, at most ${most(list).toFixed(2)} rad`);
});

test('turning round, the way you face goes with your legs, once round and no further, and so does another\'s', () => {
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  for (const hz of RATES) for (const [w, who] of [['yours', you], ["another's", another]]) for (const kind of [0, 1]) for (const sprint of [false, true]) for (const at of [1.4, 1.6]) {
    const rows = who({ kind, hz, keys: SCENES.round.keys(sprint, at), secs: at + 1.4 }), what = `${w}, ${hz}/s ${sprint ? 'sprint' : 'jog'}`;
    let sum = 0, fastest = 0, off = 0;
    rows.forEach((r, i) => {
      if (r.t < at || !i) return;
      const by = wrap(r.face - rows[i - 1].face);
      (sum += by), (fastest = Math.max(fastest, Math.abs(by) * hz));
      if (r.plays && rows[i - 1].plays && who === you) off = Math.max(off, Math.abs(wrap(r.face - rows[i - 1].legs))); // (a picture later)
    });
    if (process.env.SAY) console.log(`${what}: round ${sum.toFixed(2)}, at most ${fastest.toFixed(1)} rad/s, ${off.toFixed(3)} off the legs`);
    assert.ok(Math.abs(Math.abs(sum) - Math.PI) < 0.2, `${what}: round by ${sum.toFixed(2)} rad`);
    assert.ok(fastest < 22, `${what}: ${fastest.toFixed(0)} rad/s`);
    assert.ok(off < 0.02, `${what}: ${off.toFixed(2)} rad off the legs`);
  }
});
