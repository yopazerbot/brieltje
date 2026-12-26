import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENING } from './evening.ts';

// The rules are shader text; `eveningRoom` uses plain numbers only, so it runs here as it does there.
const js = EVENING.slice(0, EVENING.indexOf('// How much of the lamps')).replace(/^(?:float|vec4) (\w+)\( ([^)]*) \) \{/gm, (_, name, args) => `function ${name}(${args.replace(/float /g, '')}) {`).replace(/\bfloat (\w+) =/g, 'let $1 =');
const eveningRoom = new Function(`
  const { floor, pow, max } = Math;
  const fract = (x) => x - Math.floor(x), step = (e, x) => (x < e ? 0 : 1), mix = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), vec4 = (...v) => v;
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  ${js}
  return eveningRoom;`)();

const N = 4000;
let s = 7;
const chance = () => (s = (s * 48271) % 2147483647) / 2147483647;
const rooms = Array.from({ length: N }, () => ({ seed: chance(), home: chance() }));
const street = (upper, night, power = 1, time = 0) => rooms.map(({ seed, home }) => eveningRoom(seed, home, upper, night, power, time));
const share = (list, f) => list.filter(f).length / list.length;

test('by day no room is lit and no curtain drawn', () => {
  for (const upper of [0, 1]) for (const [, , , drawn] of street(upper, 0)) assert.equal(drawn, 0);
});

test('it comes on room by room: a few at the golden hour, most downstairs by night, one upstairs in three', () => {
  const lit = (upper, night) => share(street(upper, night), ([burn]) => burn > 0);
  const down = [0.1, 0.25, 0.6, 1].map((n) => lit(0, n));
  const up = [0.1, 0.25, 0.6, 1].map((n) => lit(1, n));
  for (const list of [down, up]) for (let i = 1; i < list.length; i++) assert.ok(list[i] >= list[i - 1], `${list}`);
  assert.ok(down[0] > 0.08 && down[0] < 0.25, `${down}`);
  assert.ok(down[3] > 0.5 && down[3] < 0.66, `${down}`);
  assert.ok(up[0] < 0.06 && up[3] > 0.2 && up[3] < 0.36, `${up}`);
});

test('no two rooms alike: small lamps, a few lamps and bright ones, ten times apart', () => {
  const burns = street(0, 1).map(([b]) => b).filter((b) => b > 0);
  assert.ok(share(burns, (b) => b < 0.5) > 0.2);
  assert.ok(share(burns, (b) => b > 1.3) > 0.15);
  assert.ok(Math.max(...burns) / Math.min(...burns) > 10);
});

test('a television in some lit rooms downstairs, none upstairs or in a dark room', () => {
  const down = street(0, 1);
  const on = share(down.filter(([b]) => b > 0), ([, , tv]) => tv > 0);
  assert.ok(on > 0.1 && on < 0.25, `${on}`);
  assert.ok(down.every(([b, , tv]) => b > 0 || tv === 0));
  assert.ok(street(1, 1).every(([, , tv]) => tv === 0));
});

test('curtains are drawn one by one in the blue hour, more of them upstairs', () => {
  const shut = (upper, night) => share(street(upper, night), ([, , , d]) => d === 1);
  assert.equal(shut(0, 0.25), 0); // at the golden hour nobody has yet
  assert.ok(shut(1, 0.6) > 0.2 && shut(1, 0.6) < shut(1, 1));
  assert.ok(shut(0, 1) > 0.22 && shut(0, 1) < 0.38);
  assert.ok(shut(1, 1) > 0.48);
});

test('a household that is out stays dark, and so does everyone on a horror night once the power is gone', () => {
  for (const { seed } of rooms) assert.equal(eveningRoom(seed, 0.1, 0, 1, 1, 0)[0], 0);
  const left = [1, 0.6, 0.3, 0].map((p) => share(street(0, 1, p), ([b]) => b > 0));
  for (let i = 1; i < left.length; i++) assert.ok(left[i] < left[i - 1], `${left}`);
  assert.equal(left[3], 0);
});

test('rooms change now and then, never all at once, not even when the clock starts again', () => {
  const at = (t) => street(0, 1, 1, t).map(([b]) => b > 0);
  const changed = (a, b) => a.filter((v, i) => v !== b[i]).length / N;
  assert.ok(changed(at(0), at(1200)) > 0.05);
  for (const [a, b] of [[100, 110], [2000, 2010], [3595, 5]]) assert.ok(changed(at(a), at(b)) < 0.01, `${a} to ${b}: ${changed(at(a), at(b))}`);
});

test('every lamp is warm: red over green over blue', () => {
  const body = EVENING.slice(EVENING.indexOf('vec3 eveningLamp'), EVENING.indexOf('vec3 eveningScreen'));
  const colours = [...body.matchAll(/vec3\( ([\d.]+), ([\d.]+), ([\d.]+) \)/g)].map((m) => m.slice(1).map(Number));
  assert.equal(colours.length, 4);
  for (const [r, g, b] of colours) assert.ok(r > 1.4 * g && g > 1.7 * b, `${r}, ${g}, ${b}`);
});
