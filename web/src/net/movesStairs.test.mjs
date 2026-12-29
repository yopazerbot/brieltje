// The recorded turns, starts and stops (net/moves.ts) and a flight of stairs: they were made on a flat floor. On a flight, and a
// metre before one, the strides look for the treads themselves (net/stairs.ts), and what plays when a flight comes near lets
// go of the feet bit by bit. (Measured 29 Dec 2026: a start that ran on up the stairs let a foot leap 53 cm as it was over,
// another player's foot turned right over, and one who turned round halfway stood still first; the hips dropped 3 cm at once
// as somebody stopped, and jerked up as they set off again. In 1,248 stops and turns a foot was in a step 41 times.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { you, another, leaps, treads } from '../../../tools/dev/figure_lab.mjs';

const START = 14, SAY = !!process.env.SAY;
const KEYS = {
  go: (t, sprint) => (t > 0.4 ? { moveY: 1, sprint } : {}),
  round: (t, sprint, at) => (t < 0.4 ? {} : { moveY: t < at ? 1 : -1, sprint }),
  stop: (t, sprint, at) => (t > 0.4 && t < at ? { moveY: 1, sprint } : {}),
  again: (t, sprint, at) => (t > 0.4 && (t < at || t > at + 0.3) ? { moveY: 1, sprint } : {}),
};
/** The most a foot turns in one picture (degrees), as of 60 pictures a second. */
function turned(rows, hz) {
  let most = 0;
  for (const s of ['L', 'R']) {
    const foot = rows.map((r) => r[`Toe${s}`].clone().sub(r[`Foot${s}`]));
    for (let i = 1; i < foot.length; i++) most = Math.max(most, foot[i].angleTo(foot[i - 1]));
  }
  return (most * 180 * hz) / Math.PI / 60;
}
const scene = (who, name, i, hz, down) => {
  const at = 1.3 + ((i * 0.377) % 1.1), from = 0.4 + ((i * 0.83) % 2.6), stairs = { from, down };
  return { from, stairs, rows: who({ kind: i % 2, hz, secs: name === 'go' ? 2.6 : at + 1.4, seed: i + 3, stairs, keys: (t) => KEYS[name](t, i % 3 > 0, at) }) };
};
/** Its feet: how far one leaps, how far it turns (as of 60 pictures a second), how deep one is in a tread (cm) and for how long (in sixtieths of a second). */
const feet = ({ rows, stairs }, hz) => {
  const { most, long } = treads(rows, stairs, 0.1);
  return { foot: leaps(rows, ['FootL', 'FootR', 'ToeL', 'ToeR'], hz, 0.1), turns: turned(rows, hz), deep: most, long: (long * 60) / hz };
};

test('on a flight of stairs, and a metre before one, no recorded turn or start plays', () => {
  let before = 0;
  for (const who of [you, another]) for (const down of [false, true]) for (const name of ['go', 'round']) for (let i = 0; i < 6; i++) {
    const { rows, from } = scene(who, name, i, 60, down), edge = START - from;
    before += rows.filter((r) => r.plays && r.root.z > edge + 1).length;
    const there = rows.filter((r) => r.plays && r.root.z < edge + 0.85);
    assert.ok(there.length <= 1, `${who.name} ${name} ${i}, ${down ? 'down' : 'up'} from ${from.toFixed(2)} m on: ${there.length} pictures of it on the stairs`);
  }
  assert.ok(before > 300, `on the way there they do (${before} pictures)`);
});

test('there no foot leaps, turns over or stands in a step, and the hips and the head go evenly', () => {
  const LIMITS = { 60: { foot: 19, body: 6.2, turns: 30, long: 2.5 }, 144: { foot: 23, body: 7, turns: 32, long: 2.5 } };
  for (const who of [you, another]) for (const down of [false, true]) for (const hz of [60, 144]) {
    const most = { foot: 0, body: 0, turns: 0, long: 0 }, limits = LIMITS[hz];
    for (const name of Object.keys(KEYS)) for (let i = 0; i < 8; i++) {
      const one = scene(who, name, i, hz, down), got = { ...feet(one, hz), body: leaps(one.rows, ['Body', 'Head'], hz, 0.1) };
      for (const k of Object.keys(limits)) {
        most[k] = Math.max(most[k], got[k]);
        assert.ok(got[k] < limits[k], `${who.name} ${name} ${i}, ${down ? 'down' : 'up'}, ${hz}/s: ${k} ${got[k].toFixed(1)}, over ${limits[k]}`);
      }
    }
    if (SAY) console.log(who.name.padEnd(8), down ? 'down' : 'up  ', `${hz}/s`.padEnd(6), Object.entries(most).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  '));
  }
});

/** Moments that once went wrong there, by what did: whose, what they do, which of them, down it, pictures a second; and what is let by. */
const ONCE = [
  ['a recorded stop on a flight: the second foot came down with its toes in a riser', you, 'stop', 21, true, 60],
  ['braking, a foot that stood sank to the tread below', another, 'stop', 13, true, 60],
  ['braking, a foot that stood sank to the tread below', you, 'stop', 30, true, 144],
  ['a step to the floor where they will stand began in the ground', you, 'stop', 28, false, 60],
  ['the last step went through the edge it came to', you, 'stop', 45, false, 144],
  ['short of its tread, as the leg did not reach yet, a foot stayed there: its heel in the step above', another, 'stop', 8, true, 144],
  ['turning round, the foot they turn on sank to the tread below', another, 'round', 42, true, 144],
  ['turning round, the foot they turn on sank to the tread below', you, 'round', 28, true, 60, { deep: 4 }],
  ['one who turned round halfway was taken for one who stops', another, 'round', 14, true, 144, { turns: 22 }],
  ['a foot on its way was as low at once as another tread asked for', another, 'again', 28, false, 60, { foot: 12 }],
];
test('moments on a flight that once went wrong', () => {
  for (const [what, who, name, i, down, hz, lets = {}] of ONCE) {
    const got = feet(scene(who, name, i, hz, down), hz);
    if (SAY) console.log(what.padEnd(96), Object.entries(got).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  '));
    for (const [k, most] of Object.entries({ deep: 3, ...lets })) assert.ok(got[k] < most, `${what} (${who.name} ${name} ${i}, ${hz}/s): ${k} ${got[k].toFixed(1)}, over ${most}`);
  }
});
