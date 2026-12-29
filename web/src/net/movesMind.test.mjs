// The recorded turns and starts (net/moves.ts) when somebody does something else than one whole: walks, runs on, plays from their own
// eyes, changes their mind half way, is made again in other clothes or put elsewhere. With the game's own player, camera and network
// track and real figures (tools/dev/figure_lab.mjs); one whole: movesPlayed.test.mjs. (SAY=1 prints the numbers.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { another, leaps, recordings, sinks, slides, whirls, you } from '../../../tools/dev/figure_lab.mjs';

const FEET = ['FootL', 'FootR', 'ToeL', 'ToeR'], RATES = [30, 60, 144];
const eyes = (o) => another({ ...o, eyes: true });
const AHEAD = (sprint) => ({ moveY: 1, sprint }), BACK = (sprint) => ({ moveY: -1, sprint }), ASIDE = (sprint, way) => ({ moveX: way, sprint });
/** On at a sprint, and right round at 1.4 s. */
const ROUND = (t) => (t < 0.3 ? {} : t < 1.4 ? AHEAD(true) : BACK(true));
const most = (list) => Math.max(...list);
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

test('a walk plays none of it, nor somebody who plays from their own eyes', () => {
  const plays = (rows) => rows.some((r) => r.plays), walk = { moveY: 1, walk: true };
  for (const hz of [30, 60, 75, 144]) for (let i = 0; i < 6; i++) {
    const at = 0.4 + i * 0.03;
    for (const who of [you, another, eyes]) assert.ok(!plays(who({ hz, kind: i % 2, seed: 2 + i, secs: 2.6, keys: (t) => (t < at ? {} : t < 1.5 ? walk : { moveY: -1, walk: true }) })), `walking there and back at ${hz}/s`);
    if (i < 2) assert.ok(!plays(eyes({ hz, seed: 2 + i, secs: 2.4, keys: ROUND })), `from their own eyes at ${hz}/s`);
  }
});

test('on at a run, straight and weaving: nothing begins by itself', () => {
  const ways = {
    jog: () => AHEAD(false), sprint: () => AHEAD(true),
    weaving: (t) => ({ moveY: 1, moveX: Math.sin(t * 2.4) * 0.8, sprint: true }),
    corners: (t) => (Math.floor(t / 1.1) % 2 ? ASIDE(false, 1) : AHEAD(false)),
  };
  for (const [what, keys] of Object.entries(ways)) for (const who of [you, another]) for (const hz of RATES) {
    const rows = who({ keys, hz, secs: 6 }), late = rows.filter((r) => r.t > 1.4);
    assert.ok(!late.some((r) => r.plays), `${what} at ${hz}/s`);
    assert.ok(leaps(rows, ['Body', 'Head'], hz, 1.4) < 5, `${what} at ${hz}/s: ${leaps(rows, ['Body', 'Head'], hz, 1.4).toFixed(1)} cm`);
  }
});

/** On and at `at` right round, or from standing at `at` on; at `cut` something else: the keys. */
const mind = (turns, sprint, at, cut, then) => {
  const first = turns ? AHEAD(sprint) : {}, second = turns ? BACK(sprint) : AHEAD(sprint);
  const third = { on: AHEAD(sprint), back: BACK(sprint), stop: {}, right: ASIDE(sprint, 1), left: ASIDE(sprint, -1) }[then];
  return (t) => (t < 0.3 ? {} : t < at ? first : t < cut ? second : third);
};
/**
 * Moments that once went wrong, by what did (29 Dec 2026): round (or off) and something else, the man or the woman, whose, pictures a
 * second; and what is let by where that is less than for all of them.
 */
const RIFLE = { armed: true, weapon: 'rifle', carry: 1 }, LET = { feet: 12.5, body: 3.6, slides: 6.5, deep: 1, turns: 20 };
const ONCE = [
  ['the foot that stood was lifted, going on the old way again', [true, true, 1.404, 1.662, 'on'], 0, 7, you, 60],
  ['going on the old way again it stepped off with the foot that stood', [true, true, 1.793246, 2.003081, 'on'], 0, 9, you, 30, { feet: 10, body: 5.5 }],
  ['the foot that stood far ahead was let go and dragged along', [true, true, 1.505109, 1.674461, 'on'], 0, 7, you, 144],
  ['the hips leapt as the strides took over', [true, true, 1.404, 1.662, 'on'], 0, 7, you, 144, { body: 3 }],
  ['the hips leapt as the strides took over', [true, true, 1.562, 1.802, 'on'], 0, 11, you, 60],
  ['the legs whirled round', [true, false, 1.574, 1.753, 'right'], 0, 23, another, 60, { turns: 15 }],
  ['the toes went into the ground, the foot still pointing down', [true, true, 1.468, 1.552, 'left'], 0, 17, you, 60],
  ['a step went on down into the ground', [false, false, 0.812, 1.348, 'back'], 0, 9, another, 144],
  ['a foot kicked up behind was swung half round', [true, false, 1.756, 1.896, 'stop'], 1, 18, you, 60, { slides: 2.4 }, RIFLE],
  ['toes that still pointed down went into the ground as the braking foot stood', [true, false, 1.863465, 1.863465, 'stop'], 0, 9, another, 60, {}, RIFLE],
  ['a step got so fast that its foot went on past its place', [false, true, 0.414965, 0.414965, 'on'], 0, 9, you, 60, { slides: 2.5 }, { armed: true, weapon: 'pistol', carry: 1 }],
  ['and so fast that it slid on as it came down', [true, true, 1.639, 2.106, 'left'], 1, 10, another, 60, { slides: 1.5 }, { armed: true, weapon: 'rifle' }],
  ['a foot had to stand where the leg could not reach', [true, false, 1.663911, 1.663911, 'back'], 0, 23, another, 30, { slides: 3 }],
  ['a heel that was up went up as much again as the turn began', [true, true, 1.729, 1.729, 'back'], 1, 10, you, 144, { feet: 8 }, { armed: true, weapon: 'bazooka' }],
  ['the toes were still on their way as the foot came down again', [true, true, 1.930335, 2.19767, 'left'], 1, 12, another, 144, {}, RIFLE],
  ['the foot it turned on swung back past half round', [true, false, 1.966617, 2.17962, 'left'], 1, 24, you, 144, {}, {}, 'without'],
  ['a step turned the other way past half round', [true, true, 1.941, 2.223, 'left'], 1, 18, you, 144, { feet: 16 }, {}, 'without'],
  ['the foot that stood, half a metre off, was let go as they went back', [true, false, 1.995, 2.33, 'stop'], 1, 38, you, 144, { feet: 6 }],
  ['a foot stood on where that person no longer had one', [true, false, 1.931, 2.074, 'stop'], 1, 6, another, 144, { slides: 3 }],
  ['the toes were held at once as the foot came down', [true, true, 1.793, 2.122, 'right'], 1, 12, you, 144],
  ['broken off, the legs went round as fast as they liked', [true, false, 1.416, 1.514, 'left'], 0, 11, another, 144, { feet: 10, turns: 12 }],
  ['the toes were held at once as the foot came down', [true, false, 1.809, 2.186, 'left'], 1, 20, another, 144, { feet: 10 }],
  ['let go far from where the strides had it, a foot went home along the ground', [true, true, 1.926, 2.354, 'left'], 0, 41, another, 144, { slides: 3 }],
  ['broken off, the foot that stood was let go for five pictures', [true, true, 1.979, 2.266, 'right'], 1, 30, another, 144, { feet: 9, slides: 2 }],
  ['a tap back and nothing more: a turn began as they stood, and the hips hopped half a second later', [true, false, 1.4, 1.45, 'stop'], 0, 3, you, 144, { feet: 7, body: 2 }],
  ['a braking foot was lifted at once, as over a higher tread', [true, false, 2.085, 2.085, 'stop'], 1, 8, you, 144, { feet: 3 }],
  ['the strides fell back to their pace at once', [true, false, 1.691, 2.078, 'on'], 1, 26, another, 144, {}, {}, 'without'],
  ['a tap back and nothing more: a turn began as they stood', [true, false, 1.416, 1.514, 'stop'], 0, 11, you, 144, { feet: 6, body: 2.5 }, RIFLE, 'without'],
  ['its ball held no more, what was left of that hold threw the foot as it came down again', [true, true, 1.931, 2.074, 'right'], 1, 6, another, 144],
  ['its ball held no more, what was left of that hold threw the foot as it came down again', [true, true, 1.432, 1.578, 'left'], 0, 19, another, 144, {}, RIFLE],
  ['a stop just after a turn: its pace was gone at once, and the hips hopped', [true, false, 1.432, 1.578, 'stop'], 0, 19, you, 144, { feet: 6, body: 2.5 }, {}, 'without'],
];
test('moments that once went wrong', () => {
  for (const [what, scene, kind, seed, who, hz, lets = {}, state = {}, mode = 'with'] of ONCE) {
    recordings(mode === 'with');
    try {
      const [, , at, cut] = scene, rows = who({ keys: mind(...scene), kind, seed, hz, secs: cut + 1.2, state: () => state });
      const got = { feet: leaps(rows, FEET, hz, at), body: leaps(rows, ['Body', 'Head'], hz, at), slides: slides(rows, hz, at), deep: sinks(rows, at), turns: whirls(rows, hz, at) };
      if (process.env.SAY) console.log(what.padEnd(72), Object.entries(got).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  '));
      for (const [k, most] of Object.entries({ ...LET, ...lets })) assert.ok(got[k] <= most, `${what}, ${hz}/s: ${k} ${got[k].toFixed(1)}, over ${most}`);
    } finally {
      recordings(true);
    }
  }
});

test('they change their mind half way, at any moment: no foot is thrown, hips and head go evenly', () => {
  let seed = 7;
  const dice = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const worst = {};
  for (let i = 0; i < 9; i++) for (const sprint of [false, true]) for (const turns of [true, false]) {
    const from = turns ? 1.4 + dice() * 0.6 : 0.4 + dice() * 0.5, cut = from + 0.05 + dice() * 0.6, k = Math.floor(dice() * 4);
    const keys = mind(turns, sprint, from, cut, [turns ? 'on' : 'back', 'stop', 'right', 'left'][k]);
    for (const hz of RATES) for (const [w, who] of [['yours', you], ["another's", another]]) {
      const rows = who({ keys, hz, kind: i % 2, seed: i + 3, secs: cut + 1.1 }), foot = leaps(rows, FEET, hz, from), body = leaps(rows, ['Body', 'Head'], hz, from), slide = slides(rows, hz, from), deep = sinks(rows, from);
      const what = `${w}, ${turns ? 'turning round' : 'setting off'} at ${from.toFixed(2)} s ${sprint ? '(sprint)' : '(jog)'}, after ${(cut - from).toFixed(2)} s ${['the other way', 'stop', 'right', 'left'][k]}, ${hz}/s`;
      assert.ok(foot < (hz === 30 ? 19 : 17), `${what}: a foot leaps ${foot.toFixed(1)} cm`);
      assert.ok(body < (hz === 30 ? 7 : 5), `${what}: hips or head leap ${body.toFixed(1)} cm`);
      assert.ok(slide < 10, `${what}: a foot on the ground slides ${slide.toFixed(1)} cm`);
      assert.ok(deep < 1.2, `${what}: a foot goes ${deep.toFixed(1)} cm into the ground`);
      (worst[hz] ??= []).push(foot);
    }
  }
  if (process.env.SAY) for (const hz of RATES) console.log(`changes of mind, ${hz}/s: a foot ${middle(worst[hz]).toFixed(1)}/${most(worst[hz]).toFixed(1)}, over 12 cm ${worst[hz].filter((x) => x > 12).length} of ${worst[hz].length}`);
});

test('a figure made again half way round goes on with it, one put elsewhere stands there on its feet', () => {
  for (const hz of RATES) for (const [w, who] of [['yours', you], ["another's", another]]) for (const kind of [0, 1]) {
    // Other clothes or another team in the middle of a turn: on with it from that very picture, no leg left behind.
    const rows = who({ kind, hz, keys: ROUND, state: (t) => ({ again: t > 1.7 ? 1 : 0 }), secs: 3 });
    const foot = leaps(rows, FEET, hz, 1.69), body = leaps(rows, ['Body', 'Head'], hz, 1.69);
    if (process.env.SAY) console.log(`made again, ${w}, ${hz}/s: ${foot.toFixed(1)} ${body.toFixed(1)}`);
    // (Another's lean begins anew: at 144 pictures a second that is an inch and a half of these, half an inch on your screen.)
    assert.ok(foot < 16 && body < (hz === 144 && who === another ? 9 : 6), `${w}, ${hz}/s: made again a foot leaps ${foot.toFixed(1)} cm, hips or head ${body.toFixed(1)}`);
    for (const r of rows) for (const n of ['FootL', 'FootR']) assert.ok(Math.hypot(r[n].x - r.root.x, r[n].z - r.root.z) < 0.8, `${w}, ${hz}/s: a foot ${Math.hypot(r[n].x - r.root.x, r[n].z - r.root.z).toFixed(2)} m from them at ${r.t.toFixed(2)} s`);
    // A teleport.
    const put = who({ kind, hz, keys: ROUND, state: (t) => ({ put: t > 1.7 ? 8 : 0 }), secs: 3 });
    // A message that came late has them a metre on in one picture: that is no foot at 60 m/s (it flew up a metre).
    for (const [name, aside, more] of [['standing', 1, {}], ['at a run', 1.4, { moveY: 1, sprint: true }]]) {
      const late = who({ kind, hz, keys: () => more, state: (t) => ({ put: t > 1.7 ? aside : 0 }), secs: 2.5 }), at = late.findIndex((r, i) => i && Math.abs(r.root.x - late[i - 1].root.x) > aside / 2);
      const after = late.slice(at), leap = leaps(after, FEET, hz, 0), high = Math.max(...after.flatMap((r) => [r.FootL.y, r.FootR.y].map((y) => y - r.root.y)));
      if (process.env.SAY) console.log(`${aside} m on, ${name}, ${w}, ${hz}/s: leaps ${leap.toFixed(1)} high ${high.toFixed(2)}`);
      assert.ok(at > 0 && leap < 32 && high < 0.8, `${w}, ${hz}/s, ${name}, put ${aside} m on: a foot leaps ${leap.toFixed(1)} cm, ${high.toFixed(2)} m high`);
    }
    for (const r of put) for (const n of ['FootL', 'FootR', 'Head']) assert.ok(Math.hypot(r[n].x - r.root.x, r[n].z - r.root.z) < 0.8, `${w}, ${hz}/s: put elsewhere, ${n} ${Math.hypot(r[n].x - r.root.x, r[n].z - r.root.z).toFixed(2)} m from them at ${r.t.toFixed(2)} s`);
  }
});
