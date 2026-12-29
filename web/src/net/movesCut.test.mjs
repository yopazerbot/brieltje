// Something happens in the middle of a recorded turn, start or stop (net/moves.ts): a portal, a picture that takes long, a look out of
// your own eyes, a shot, the last one, other clothes. Each of these went wrong once (29 Dec 2026). With the game's own player, camera
// and network track and real figures (tools/dev/figure_lab.mjs); one whole: movesPlayed.test.mjs, another way half way:
// movesMind.test.mjs. (SAY=1 prints the numbers.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { another, fastest, highest, leaps, over, recordings, strays, whirls, you } from '../../../tools/dev/figure_lab.mjs';
import { Pivot } from './pivot.ts';

const FEET = ['FootL', 'FootR', 'ToeL', 'ToeR'], RATES = [30, 60, 144], WHO = [['you', you], ['another', another]];
const AHEAD = { moveY: 1, sprint: true }, BACK = { moveY: -1, sprint: true }, JOG = { moveY: 1 };
/** At `at` right round at a sprint, off at one, or to a stand from one. */
const SCENES = {
  'turning round': (at) => (t) => (t < 0.3 ? {} : t < at ? AHEAD : BACK),
  'setting off': (at) => (t) => (t < at ? {} : AHEAD),
  'coming to a stand': (at) => (t) => (t < 0.3 || t > at ? {} : AHEAD),
};
const MOVES = Object.entries(SCENES).slice(0, 2);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), say = (...a) => process.env.SAY && console.log(...a);

test('through a portal in the middle of one: at the other side both feet are under them at once', () => {
  for (const [w, who] of WHO) for (const [name, keys] of MOVES) for (const hz of RATES) for (const after of [0.15, 0.3, 0.45]) {
    const at = 1.4, put = at + after + (who === another ? 0.22 : 0), rows = who({ hz, kind: hz === 60 ? 1 : 0, keys: keys(at), state: (t) => ({ put: t > put ? 8 : 0 }), secs: put + 1.3 });
    const there = rows.findIndex((r, i) => i && Math.abs(r.root.x - rows[i - 1].root.x) > 4), then = rows.slice(there), off = strays(then), high = highest(then), what = `${w}, ${name}, ${after} s in, ${hz}/s`;
    say(what.padEnd(46), `a foot ${off.toFixed(2)} m from under them, ${high.toFixed(2)} m up`);
    assert.ok(there > 0 && rows[there - 1].plays, `${what}: in the middle of it`);
    assert.ok(off < 0.8 && high < 0.62, `${what}: a foot ${off.toFixed(2)} m from under them, ${high.toFixed(2)} m up`);
  }
});

test('through a portal that turns them as well, in the middle of a turn: no foot flips over', () => {
  for (const [w, who] of WHO) for (const hz of [60, 144]) for (const stands of [false, true]) {
    let most = 0;
    for (let i = 0; i < 12; i++) {
      const at = 1.4, put = at + 0.12 + (i % 6) * 0.06 + (who === another ? 0.22 : 0), look = [Math.PI / 2, -Math.PI / 2, Math.PI][i % 3], keys = SCENES['turning round'](at);
      const rows = who({ hz, kind: i % 2, seed: 3 + i, keys: (t) => (stands && t > put ? {} : keys(t)), state: (t) => (t > put ? { put: 8, look } : {}), secs: put + 0.7 });
      const then = rows.slice(rows.findIndex((r, j) => j && Math.abs(r.root.x - rows[j - 1].root.x) > 4));
      for (const s of ['L', 'R']) {
        const foot = then.map((r) => r[`Toe${s}`].clone().sub(r[`Foot${s}`]));
        for (let j = 1; j < foot.length; j++) most = Math.max(most, (foot[j].angleTo(foot[j - 1]) * 57.3 * hz) / 60);
      }
      assert.ok(most < 32, `${w}, ${(put - at).toFixed(2)} s in, ${hz}/s: a foot turns ${most.toFixed(0)} degrees (as of 60 pictures a second)`); // (up to 167, 29 Dec 2026)
    }
    say(`${w}, ${stands ? 'stands' : 'runs on'}, ${hz}/s: a foot turns ${most.toFixed(1)} degrees`);
  }
});

test('out of a home nobody may look into, and out of a portal, another faces the way they go: nobody spins there', () => {
  // (29 Dec 2026: what their figure was in the middle of as it went out of sight was still on as it came back: it spun, two and a half times round.)
  for (const hz of [60, 144]) for (const portal of [false, true]) {
    let off = 0, fast = 0, mid = 0;
    for (let i = 0; i < 12; i++) {
      const go = 1.4, gone = go + 0.25 + (i % 6) * 0.07, turn = gone + 0.5, back = turn + 0.7, what = `${portal ? 'a portal' : 'a home'} ${(gone - go).toFixed(2)} s after they set off, ${hz}/s`;
      const keys = (t) => (t < go ? {} : t < turn || portal ? AHEAD : BACK), state = (t) => (portal ? { put: t > gone ? 20 : 0 } : { away: t > gone && t < back });
      const rows = another({ hz, kind: i % 2, seed: 3 + i, keys, state, secs: (portal ? gone : back) + 0.9 });
      const there = rows.findIndex((r, j) => j && (r.t - rows[j - 1].t > 0.3 || Math.abs(r.root.x - rows[j - 1].root.x) > 4));
      assert.ok(there > 0, `${what}: they are there`);
      if (rows[there - 1].plays) mid++;
      for (let j = there; j < rows.length; j++) {
        off = Math.max(off, Math.abs(wrap(rows[j].face - (portal ? 0 : Math.PI))));
        if (j > there) fast = Math.max(fast, Math.abs(wrap(rows[j].face - rows[j - 1].face)) * hz);
      }
      assert.ok(off < 0.9 && fast < 9, `${what}: ${off.toFixed(2)} rad off the way they go, turning at ${fast.toFixed(0)} rad/s`);
    }
    say(`${portal ? 'a portal' : 'a home'}, ${hz}/s: at most ${off.toFixed(2)} rad off, ${fast.toFixed(1)} rad/s; ${mid} of 12 in the middle of one`);
    assert.ok(mid > 6, `in the middle of one ${mid} times`);
  }
});

test('onto a ladder in the middle of a turn, or just after one, another turns to it in steps', () => {
  for (const hz of [60, 144]) for (let i = 0; i < 12; i++) {
    const on = 1.6 + i * 0.06, rows = another({ hz, kind: i % 2, seed: 3 + i, keys: SCENES['turning round'](1.4), state: (t) => (t > on ? { ladder: Math.PI } : {}), secs: on + 0.8 }).filter((r) => r.t > on - 0.03);
    const fast = Math.max(...rows.map((r, j) => (j ? Math.abs(wrap(r.face - rows[j - 1].face)) * hz : 0)));
    assert.ok(fast < 20, `${hz}/s, ${(on - 1.4).toFixed(2)} s after they turned: ${fast.toFixed(0)} rad/s`); // (30 to 66, 29 Dec 2026)
    assert.ok(Math.abs(wrap(rows.at(-1).face - Math.PI)) < 0.03, 'and faces it');
  }
});

test('a picture that takes seven times as long, just as one begins, throws no foot', () => {
  for (const [w, who] of WHO) for (const [name, keys] of MOVES) {
    let fast = 0, high = 0;
    for (let n = 0; n < 26; n++) {
      const at = 1.4, rows = who({ keys: keys(at), secs: at + 0.9, lasts: (i) => (i === 200 + n ? 0.05 : 1 / 144) });
      fast = Math.max(fast, fastest(rows, FEET, at)), (high = Math.max(high, highest(rows, at)));
    }
    say(`${w}, ${name}: at most ${fast.toFixed(1)} m/s, ${high.toFixed(2)} m up`);
    assert.ok(fast < 16 && high < 0.65, `${w}, ${name}: a foot goes ${fast.toFixed(1)} m/s, ${high.toFixed(2)} m up`);
  }
});

test('out of your own eyes in the middle of a turn, and behind you again when you stand: you face where you look', () => {
  for (let i = 0; i < 12; i++) {
    const from = 1.41 + (i % 6) * 0.05, look = [0, Math.PI / 2, -Math.PI / 2, Math.PI][i % 4], back = 3 + i * 0.02;
    const rows = you({ kind: i % 2, secs: back + 0.5, keys: (t) => (t < 0.3 ? {} : t < 1.4 ? AHEAD : t < 2 ? BACK : {}), state: (t) => ({ eyes: t > from && t < back, look: t > 2.3 ? look : 0 }) }).filter((r) => r.t >= back);
    const off = Math.abs(wrap(rows[0].face - look));
    assert.ok(off < 0.35, `own eyes from ${from.toFixed(2)} s on: ${((off * 180) / Math.PI).toFixed(0)} degrees off the way you look`);
  }
});

test('another player lets go for a moment while they shoot, or aims on the run, and goes on: on their feet', () => {
  const shoots = (long, late = 0) => [(at) => (t) => (t < 0.3 || (t > at && t < at + long) ? {} : JOG), 'firing', late];
  // (Shooting a moment after they let go: the brake had begun, and what they do next is no longer known.)
  for (const [name, [keys, does, late = 0]] of Object.entries({ 'lets go for 0.12 s, shooting': shoots(0.12), 'lets go for 0.2 s, shooting': shoots(0.2), 'lets go for 0.2 s, shooting after 0.12 s': shoots(0.2, 0.12), 'aims': [() => (t) => (t < 0.3 ? {} : JOG), 'aiming'] })) for (const weapon of ['pistol', 'rifle', 'bazooka']) {
    for (let i = 0; i < 6; i++) {
      const at = 1.4 + i * 0.17, rows = another({ kind: i % 2, seed: 3 + i * 7, keys: keys(at), secs: at + 1.6, state: (t) => ({ armed: true, weapon, [does]: t >= at + late }) });
      const glides = rows.filter((r) => r.t > at && Math.min(r.FootL.y, r.FootR.y) - r.root.y > 0.33 && r.v > 0.8).length / 60;
      assert.ok(glides < 0.1, `${name}, ${weapon}, at ${at.toFixed(2)} s: both feet off the ground for ${glides.toFixed(2)} s`);
    }
  }
});

test('another player who runs towards their own camera and shoots faces where they look: that is no turning round', () => {
  for (const sprint of [false, true]) for (const [way, keys] of Object.entries({ 'towards it': { moveY: -1, sprint }, 'to the side': { moveX: -1, sprint } })) for (let i = 0; i < 6; i++) {
    const at = 1.6 + i * 0.029, rows = another({ kind: i % 2, seed: 3 + i, secs: at + 0.8, keys: (t) => (t < 0.3 ? {} : keys), state: (t) => ({ armed: true, firing: t > at }) });
    const plays = rows.filter((r) => r.t > at && r.plays).length / 60;
    assert.ok(plays < 0.04, `${way}, ${sprint ? 'sprint' : 'jog'}, at ${at.toFixed(2)} s: ${plays.toFixed(2)} s of a recorded turn`);
  }
});

test('killed in the middle of one the feet follow the fall, and the figure stays as it was turned', () => {
  for (const [w, who] of WHO) for (const [name, keys] of Object.entries(SCENES)) {
    let feet = 0, body = 0, turns = 0;
    for (let i = 0; i < 20; i++) {
      const at = 1.45 + i * 0.05, rows = who({ kind: i % 2, seed: 3 + i, keys: (t) => (t >= at ? {} : keys(1.4)(t)), state: (t) => ({ dead: t >= at }), secs: at + 0.7 }), falls = rows.filter((r) => r.t >= at);
      feet = Math.max(feet, leaps(rows, FEET, 60, at - 0.03)), (body = Math.max(body, leaps(rows, ['Body', 'Head'], 60, at - 0.03)));
      if (who === another) turns = Math.max(turns, ...falls.map((r) => Math.abs(wrap(r.face - falls[0].face))));
    }
    say(`killed, ${w}, ${name}: feet ${feet.toFixed(1)}, hips or head ${body.toFixed(1)} cm, round by ${turns.toFixed(2)} rad`);
    assert.ok(feet < 17 && body < 8, `${w}, ${name}: a foot leaps ${feet.toFixed(1)} cm, hips or head ${body.toFixed(1)}`);
    assert.ok(turns < 0.01, `${w}, ${name}: round by ${turns.toFixed(2)} rad as they fall`);
  }
  // Just after they went back the way they came: the legs went round to that way at once.
  let round = 0;
  for (let i = 0; i < 24; i++) {
    const cut = 1.5 + (i % 6) * 0.06, at = cut + 0.05 + (i >> 2) * 0.05;
    round = Math.max(round, whirls(you({ kind: i % 2, keys: (t) => (t < 0.3 || t >= at ? {} : t < 1.4 || t > cut ? AHEAD : BACK), state: (t) => ({ dead: t >= at }), secs: at + 0.5 }), 60, at - 0.01));
  }
  say(`killed after a turn that was broken off: the hips come round at ${round.toFixed(1)} rad/s`);
  assert.ok(round < 14, `killed after a turn that was broken off: the hips come round at ${round.toFixed(1)} rad/s`);
});

test('on a rope between two roofs nobody turns round, sets off or stops as on the ground', () => {
  const play = { yaw: 0, hands: [null, null], lean: [0, 0], twist: 0, feet: null };
  for (const [name, keys] of Object.entries(SCENES)) for (const kind of [0, 1]) {
    const rows = you({ kind, keys: keys(1.4), secs: 2.6, state: () => ({ play }) }).filter((r) => r.t > 0.25);
    const off = Math.max(...rows.map((r) => Math.abs(wrap(r.hips - r.face)))), lean = Math.max(...rows.map(over));
    say(`on a rope, ${name}: hips ${((off * 180) / Math.PI).toFixed(0)} degrees off, trunk ${lean.toFixed(0)} degrees over`);
    assert.ok(!rows.some((r) => r.plays), `${name}: none of it plays`);
    assert.ok(off < 0.5, `${name}: the hips ${((off * 180) / Math.PI).toFixed(0)} degrees off the way they face`);
    assert.ok(lean < 14, `${name}: the trunk ${lean.toFixed(0)} degrees over`);
  }
});

test('made again in the middle of one, in other clothes: hands, hips and head go on from where they are, with a gun too', () => {
  // (29 Dec 2026: with a pistol the arms fell back into the strides, the hands 1.5 m in one picture; and the hips out of a stop, 35 cm.)
  for (const [w, who] of WHO) for (const [name, keys] of Object.entries(SCENES)) for (const weapon of [null, 'pistol', 'rifle']) {
    let hands = 0, body = 0;
    for (let i = 0; i < 12; i++) {
      const at = 1.45 + i * 0.067, rows = who({ kind: i % 2, seed: 3 + i, keys: keys(1.4), secs: at + 0.2, state: (t) => ({ ...(weapon && { armed: true, weapon }), again: t > at ? 1 : 0 }) });
      hands = Math.max(hands, leaps(rows, ['WristL', 'WristR'], 60, at - 0.02)), (body = Math.max(body, leaps(rows, ['Body', 'Head'], 60, at - 0.02)));
    }
    say(`made again, ${w}, ${name}, ${weapon ?? 'no gun'}: hands ${hands.toFixed(1)}, hips or head ${body.toFixed(1)} cm`);
    assert.ok(hands < 22 && body < 17, `${w}, ${name}, ${weapon ?? 'no gun'}: a hand leaps ${hands.toFixed(0)} cm, hips or head ${body.toFixed(0)}`);
  }
});

test('made again as one goes over into the strides, the hips stay where they are', () => {
  const aims = (at) => (t) => (t < 0.3 ? {} : t < at ? { moveY: 1 } : { moveY: -1 });
  for (const [w, who] of WHO) for (const [name, keys, state] of [...MOVES.map(([n, k]) => [n, k(1.4), {}]), ['aiming, on and then back', aims(1.4), { armed: true, aiming: true }]]) {
    let high = 0, when = 0;
    for (let i = 0; i < 24; i++) {
      const at = (state.aiming ? 1.42 : 2.12) + i / 60 + 1e-6, rows = who({ kind: i % 2, seed: 3, keys, secs: at + 0.3, state: (t) => ({ ...state, again: t >= at ? 1 : 0 }) });
      const up = Math.max(...rows.filter((r) => r.t > at - 0.02).map((r) => r.Body.y - r.root.y));
      if (up > high) (high = up), (when = at);
    }
    say(`made again, ${w}, ${name}: hips at most ${high.toFixed(2)} m up`);
    assert.ok(high < 1.05, `${w}, ${name}, made again at ${when.toFixed(2)} s: the hips ${high.toFixed(2)} m up`);
  }
});

test('without the recordings another player with a heavy gun is seen to turn round too, and one who walks is not', () => {
  const { step } = Pivot.prototype;
  let began = 0;
  Pivot.prototype.step = function (...a) {
    const now = step.apply(this, a);
    began += now;
    return now;
  };
  recordings(false);
  try {
    for (const [w, who] of WHO) for (const hz of RATES) {
      for (const weapon of ['rifle', 'sniper', 'bazooka']) for (let i = 0; i < 4; i++) {
        began = 0;
        who({ kind: i % 2, seed: 3 + i, hz, secs: 2.5, keys: (t) => (t < 0.3 ? {} : { moveY: t < 1.5 + i * 0.09 ? 1 : -1 }), state: () => ({ armed: true, weapon }) });
        assert.equal(began, who === another ? 2 : 1, `${w}, ${weapon}, ${hz}/s: ${began} times`); // (another turns on their own screen too)
      }
      began = 0;
      for (let i = 0; i < 6; i++) who({ kind: i % 2, seed: 3 + i, hz, secs: 3, keys: (t) => (t < 0.3 ? {} : { walk: true, moveY: t < 1.5 + i * 0.09 ? 1 : -1 }) });
      assert.equal(began, 0, `${w}, walking there and back, ${hz}/s: ${began} times`);
    }
  } finally {
    Pivot.prototype.step = step;
    recordings(true);
  }
});
