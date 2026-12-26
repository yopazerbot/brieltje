import assert from 'node:assert/strict';
import test from 'node:test';
import { Spring } from '../src/toys/spring.ts';
import { FALL, FallWatch, fallCost, softness } from './falls.mjs';

// What a fall costs and how the server tells one from a walk down (shared/falls.mjs). The page is a small model of the
// game's own: pictures at any rate, no picture longer than 50 ms for what moves (main.ts), a position at most every 50 ms.

/** A dice that throws the same every time. */
const dice = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const G = 9.81;

/**
 * A page at `fps`, its pictures `uneven` (a share) longer or shorter: `move(dt, s)` moves `s` ({ y, vy }) on by a picture.
 * Gives the positions it sends: { t, y }. `slow(n)`: picture n takes this many ms instead. `keep(n)`: message n is sent.
 * `through`: a page of today, on which a way down goes on through a slow picture (player.ts LATE).
 */
function page(move, { fps = 60, uneven = 0, seconds = 8, seed = 7, slow = () => 0, keep = () => true, y = 0, through = false } = {}) {
  const rand = dice(seed);
  const s = { y, vy: 0, done: false };
  const out = [];
  let now = 1000 + rand() * 40, at = 0, was = null, moved = false, sent = 0;
  for (let n = 0; now < 1000 + seconds * 1000; n++) {
    const ms = slow(n) || (1000 / fps) * (1 + uneven * (rand() * 2 - 1));
    now += ms;
    move(Math.min(ms / 1000, 0.05), s);
    if (through) for (let rest = ms / 1000 - 0.05; rest > 1e-6 && rest <= 0.2 && s.vy < 0; rest -= 0.05) move(Math.min(rest, 0.05), s);
    const key = Math.round(s.y * 100) / 100;
    const changed = key !== was;
    const every = changed || moved ? 50 : 300;
    if (now - at >= every - 4) {
      at = Math.max(at + every, now - 25);
      moved = changed;
      was = key;
      if (keep(sent++)) out.push({ t: Math.round(now), y: key });
    }
  }
  return out;
}

/** As the player's own way down (player.ts vertical): faster by gravity, never past FALL.top; on the ground at `floor(s)`. */
const drops = (dt, s, floor = 0) => {
  s.vy = Math.max(-FALL.top, s.vy - G * dt);
  s.y += s.vy * dt;
  if (s.y > floor || s.vy > 0) return false;
  s.y = floor;
  s.vy = 0;
  return true;
};
/** Standing `wait` s at `from` m, then off the edge (`up` m/s: a jump), down to the ground and still there. */
const off = (from, up = 0, wait = 0.6) => {
  let t = 0, how = 'stands';
  return (dt, s) => {
    t += dt;
    if (how === 'stands') {
      s.y = from;
      if (t >= wait) (how = 'falls'), (s.vy = up);
    } else if (how === 'falls' && drops(dt, s)) how = 'down';
  };
};
/** Every fall a watch sees in `list`. */
const seen = (list, w = new FallWatch()) => list.map(({ t, y }) => w.feed(t, y)).filter(Boolean).map((f) => Math.round(f.height * 100) / 100);

test('nothing up to 3 m, then in a straight line; soft ground takes a half, water and a trampoline all of it', () => {
  assert.deepEqual([0.5, 2.9, 3, 5, 6, 9, 12].map((m) => fallCost(m)), [0, 0, 0, 22, 33, 66, 99]);
  assert.ok(fallCost(12.1) >= 100);
  assert.equal(fallCost(9, softness('hedge')), 33);
  assert.equal(fallCost(20, softness('swim')), 0);
  assert.equal(fallCost(20, softness('trampoline')), 0);
  assert.equal(softness('brick'), 1);
  assert.equal(softness(undefined), 1);
});

test('a fall is told to a few centimetres, whatever the page can draw a second', () => {
  for (const fps of [240, 144, 90, 60, 50, 40, 30, 25, 20, 16, 12, 10]) {
    for (const from of [3.5, 5, 6.4, 9, 12, 18, 30]) {
      for (const seed of [3, 14, 159]) {
        const got = seen(page(off(from), { fps, seed, seconds: 12 }));
        assert.equal(got.length, 1, `${from} m at ${fps} a second: ${got}`);
        assert.ok(Math.abs(got[0] - from) < 0.12, `${from} m at ${fps} a second: ${got[0]}`);
      }
    }
  }
});

test('a jump off the edge counts from its highest point', () => {
  const up = Math.sqrt(2 * G * 0.5);
  for (const fps of [144, 60, 30, 16]) {
    const [got] = seen(page(off(6, up), { fps }));
    assert.ok(Math.abs(got - 6.5) < 0.12, `${fps}: ${got}`);
  }
});

test('uneven pictures, and a slow one in the middle of the fall', () => {
  let short = 0;
  for (const fps of [120, 60, 40, 30, 22, 18, 14]) {
    for (let seed = 1; seed <= 12; seed++) {
      const got = seen(page(off(7), { fps, seed, uneven: 0.25, slow: (n) => (n === Math.round(fps * 1.1) ? 180 : 0), seconds: 10 }));
      assert.ok(got.length <= 1, `${fps}, ${seed}: ${got}`);
      const m = got[0] ?? 0;
      assert.ok(m < 7.3, `never more than it was: ${fps}, ${seed}: ${m}`);
      if (m < 6.7) short++;
    }
  }
  assert.ok(short <= 8, `told short ${short} times of 84`);
});

test('few messages: a fall is still one', () => {
  for (const every of [2, 3, 4]) {
    for (const from of [6, 9]) {
      const got = seen(page(off(from), { fps: 60, keep: (n) => n % every === 0 }));
      assert.equal(got.length, 1, `one in ${every}, ${from} m: ${got}`);
      assert.ok(Math.abs(got[0] - from) < 0.35, `one in ${every}: ${got[0]}`);
    }
  }
});

test('walking down is never a fall: roofs to 60 degrees at a sprint, stairs, ladders, few or late messages', () => {
  const walks = {
    'a roof of 30': (d) => d * Math.tan(Math.PI / 6), 'a roof of 45': (d) => d, 'a roof of 60': (d) => d * Math.tan(Math.PI / 3),
    'a stair': (d) => Math.floor(d / 0.25) * 0.18, 'a steep stair': (d) => Math.floor(d / 0.2) * 0.22,
    'a mansard': (d) => (d < 3 ? d * 0.45 : 1.35 + (d - 3) * 1.7),
  };
  for (const [name, down] of Object.entries(walks)) {
    for (const pace of [1.4, 3.4, 4.55]) {
      for (const fps of [144, 60, 30, 20, 13]) {
        for (const every of [1, 2, 4, 7]) {
          for (const seed of [2, 5]) {
            let d = 0, t = 0;
            const walk = (dt, s) => {
              t += dt;
              if (t > 0.5 && s.y > -11.9) d += pace * dt; // and stops dead at the bottom
              s.y = Math.max(-12, -down(d));
            };
            const got = seen(page(walk, { fps, seed, seconds: 9, uneven: 0.15, keep: (n) => n % every === 0 }));
            assert.ok(got.every((m) => m <= FALL.free), `${name}, ${pace} m/s, ${fps} a second, one in ${every}: ${got}`);
          }
        }
      }
    }
  }
});

test('down a roof and off its edge: from the edge, not from the ridge', () => {
  for (const fps of [144, 60, 30, 16]) {
    let d = 0, falls = false;
    const way = (dt, s) => {
      if (falls) return void drops(dt, s);
      d += 3.4 * dt;
      s.y = 10 - d * Math.tan(Math.PI / 4.5); // 40 degrees
      if (s.y < 6) (falls = true), (s.vy = 0);
    };
    const [got] = seen(page(way, { fps, y: 10 }));
    assert.ok(Math.abs(got - 6) < 0.5, `${fps}: ${got}`);
  }
});

test('landing on a slope and running on, and jumping again as you land, count as well', () => {
  for (const fps of [144, 60, 30]) {
    let falls = true, d = 0;
    const slope = (dt, s) => {
      if (falls) {
        if (drops(dt, s, 8)) falls = false;
      } else (d += 3.4 * dt), (s.y = Math.max(0, 8 - d * 0.7));
    };
    const [a] = seen(page(slope, { fps, y: 14 }));
    assert.ok(Math.abs(a - 6) < 0.3, `onto a slope, ${fps}: ${a}`);
    let jumps = 2;
    const again = (dt, s) => {
      if (s.y === 0 && s.vy === 0 && jumps < 1) return;
      if (drops(dt, s) && jumps-- > 0) s.vy = 3.13;
    };
    const [b] = seen(page(again, { fps, y: 6 }));
    assert.ok(Math.abs(b - 6) < 0.15, `jumping again, ${fps}: ${b}`);
    // Onto a roof that goes up before them, and up it in little jumps, one begun some pictures after the landing.
    for (const late of [0, 1, 2, 3]) {
      let n = -1, x = 0;
      const hop = (dt, s) => {
        x += n < 0 ? 0 : 1.4 * dt;
        if (!drops(dt, s, x * 1.2)) return;
        if (n++ >= late) s.vy = 3.13;
      };
      const [c] = seen(page(hop, { fps, y: 6, seconds: 4 }));
      assert.ok(Math.abs(c - 6) < 0.3, `up a slope in jumps, ${fps}, ${late}: ${c}`);
    }
  }
});

test('a moment on the spot, then on down a slope or a stair: the fall before it counts', () => {
  for (const fps of [30, 60, 144]) for (const rest of [50, 90, 200]) for (const down of [1.5, 2.5, 3.5]) for (const stair of [false, true]) {
    let since = -1; // s since they landed
    const way = (dt, s) => {
      if (since < 0 && !drops(dt, s, 8)) return;
      since = Math.max(0, since) + dt;
      const on = Math.max(0, since - rest / 1000) * down;
      s.y = Math.max(0, 8 - (stair ? Math.floor(on / 0.18) * 0.18 : on));
    };
    const got = seen(page(way, { fps, y: 14, seconds: 6 }));
    assert.ok(got.length === 1 && Math.abs(got[0] - 6) < 0.4, `${fps}, ${rest} ms, ${down} m/s, ${stair}: ${got}`);
  }
});

test('a silence never counts: neither a walk behind it nor what a fall hid in it', () => {
  // Down 5 m of stairs while nothing came for a second and a half.
  const w = new FallWatch();
  assert.equal([[0, 10], [50, 10], [100, 9.9], [1600, 5], [1650, 5], [1700, 5]].map(([t, y]) => w.feed(t, y)).filter(Boolean).length, 0);
  // A fall of 9 m whose first half never came: only what was seen of it.
  const list = page(off(9), { fps: 60 });
  const from = list.findIndex((p) => p.y < 8.9), to = list.findIndex((p) => p.y < 5);
  const got = seen([...list.slice(0, from), ...list.slice(to)]);
  assert.ok(got.every((m) => m < 5.6), `${got}`);
});

test('messages that come in one heap, by the time they came: no fall out of a walk', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const rand = dice(seed);
    const w = new FallWatch();
    let t = 0, y = 12;
    for (let k = 0; k < 200; k++) {
      t += rand() < 0.1 ? 400 : 1 + Math.floor(rand() * 4);
      y = Math.max(0, y - 0.12 - rand() * 0.1);
      const f = w.feed(t, y);
      assert.ok(!f || f.height <= FALL.free, `${JSON.stringify(f)}`);
    }
  }
});

test('put somewhere, out of a seat: anew from there; after flying the first way down is free', () => {
  const list = page(off(8), { fps: 60 });
  const half = list.findIndex((p) => p.y < 5);
  const w = new FallWatch();
  let got = list.map(({ t, y }, i) => (i === half && w.reset(), w.feed(t, y))).filter(Boolean);
  assert.ok(got.every((f) => f.height < 5.1), 'from where they were put');
  const f = new FallWatch();
  got = list.map(({ t, y }, i) => (i === half && f.reset(true), f.feed(t, y))).filter(Boolean);
  assert.equal(got.length, 0, 'let go of flying');
  const next = page(off(8), { fps: 60 }).map((p) => ({ t: p.t + 20000, y: p.y }));
  assert.equal(seen(next, f).length, 1, 'and the next one counts again');
});

test('no clock of a page makes the list grow: steps of a thousandth of a ms, of less than one, of one', () => {
  // Resource exhaustion: the list is the server's memory, and only the page's own times let go of what was in it.
  for (const step of [0.001, 0.4, 1]) {
    const w = new FallWatch();
    let most = 0;
    for (let k = 0; k < 100_000; k++) {
      w.feed(5000 + k * step, 20 - (k % 400) * 0.05);
      most = Math.max(most, w.s.length);
    }
    assert.ok(most <= 256, `${step} ms apart: ${most} kept`);
  }
  // Standing still, one a ms: the most there can be, and it stays there.
  const w = new FallWatch();
  for (let k = 0; k < 5000; k++) w.feed(k, 9);
  assert.equal(w.s.length, 256);
  // A landing it still waits to be sure of goes along as the list moves on: no fall is lost by a full one.
  const list = page(off(9), { fps: 60 });
  for (const { t, y } of list) for (const k of [0, 1, 2]) if (w.feed(6000 + t + k * 0.2, y)) w.fell = true;
  assert.ok(w.fell);
});

test('a fall of more than seven seconds costs as well: what is kept holds only its end, all at the fastest there is', () => {
  // From 119 m and more it was none at all: its beginning let go of, and no more of a curve in what was left (26 Dec 2026).
  for (const from of [105, 119, 160, 400]) {
    for (const fps of [20, 60, 144]) {
      const falls = seen(page(off(from), { fps, seconds: 4 + from / 14 }));
      assert.equal(falls.length, 1, `${from} m at ${fps}: one fall`);
      assert.ok(falls[0] > 90 && falls[0] <= from + 0.1, `${from} m at ${fps}: ${falls[0]}`);
    }
  }
});

test('older than seven seconds by when the server got it: let go, whatever the page calls the time', () => {
  const w = new FallWatch();
  for (let k = 0; k < 2000; k++) w.feed(5000 + k, 9, { t: 1e12 + k * 50 });
  assert.ok(w.s.length <= 141, `${w.s.length}`);
  assert.ok(w.s[0].mark.t >= 1e12 + 1999 * 50 - 7000);
});

test('a time that is no number is none: nothing kept, nothing lost', () => {
  const w = new FallWatch();
  const list = page(off(9), { fps: 60 });
  const got = list.flatMap(({ t, y }) => [NaN, Infinity, -Infinity, '5000', undefined, null, {}].map((no) => w.feed(no, 0)).concat(w.feed(t, y))).filter(Boolean);
  assert.equal(got.length, 1);
  assert.equal(fallCost(got[0].height), 66);
});

test('9 m costs 66 at 20, 60 and 144 pictures a second, with and without the time the server got it', () => {
  for (const fps of [20, 60, 144]) {
    for (const mark of [() => null, (t) => ({ t: 1e12 + t })]) {
      const w = new FallWatch();
      const got = page(off(9), { fps }).map(({ t, y }) => w.feed(t, y, mark(t))).filter(Boolean);
      assert.deepEqual(got.map((f) => fallCost(f.height)), [66], `${fps} a second`);
    }
  }
});

test('what was kept with the positions comes along, from the edge to the ground', () => {
  const w = new FallWatch();
  const list = page(off(6), { fps: 60 });
  const got = list.map(({ t, y }, i) => w.feed(t, y, i)).find(Boolean);
  const first = list.findIndex((p) => p.y < 6), last = list.findIndex((p) => p.y === 0);
  assert.ok(got.marks[0] <= first && got.marks.at(-1) >= last - 1, `${got.marks[0]}..${got.marks.at(-1)} for ${first}..${last}`);
});

test('into the slope of a roof on a slow page, and lifted out of it onto the roof: the fall counts', () => {
  // Off the church's roof walk onto the roof under it, as the server got it (26 Dec 2026, about 20 pictures a second): ms and m.
  const way = [
    [0, 22.14], [83, 21.94], [1532, 21.9], [1566, 21.88], [1632, 21.83], [1682, 21.76], [1732, 21.66], [1765, 21.59], [1815, 21.45], [1865, 21.3], [1932, 21.05],
    [1982, 20.83], [2032, 20.59], [2065, 20.42], [2115, 20.14], [2182, 19.72], [2215, 19.5], [2265, 19.14], [2331, 18.63], [2382, 18.21], [2415, 17.93], [2481, 17.32],
    [2515, 17], [2581, 16.32], [2615, 15.97], [2665, 15.42], [2731, 14.65], [2764, 14.24], [2831, 13.4], [2864, 12.97], [2914, 12.3], [2981, 11.36], [3014, 10.88],
    [3081, 9.88], [3131, 9.11], [3164, 8.59], [3231, 8.37], [3281, 8.55], [3331, 8.62], [3364, 8.65], [3414, 8.68], [3464, 8.7], [3514, 8.7], [3564, 8.7], [3614, 8.7],
  ].map(([t, y]) => ({ t, y }));
  const [m, ...more] = seen(way);
  assert.ok(m > 13 && m < 14 && !more.length, `${m} ${more}`);
  // And lifted out of what a picture's way across can have gone in, at 4 m/s (player.ts RISE), wherever the pictures fall.
  for (const fps of [20, 25, 30, 60, 144]) for (const deep of [0.1, 0.2, 0.3]) for (let seed = 1; seed <= 12; seed++) {
    let into = false;
    const [a, ...rest] = seen(page((dt, s) => {
      if (into) s.y = Math.min(0, s.y + 4 * dt);
      else into = drops(dt, s, -deep);
    }, { fps, seed, y: 9 }));
    assert.ok(Math.abs(a - 9) < 0.5 && !rest.length, `${deep} m deep, ${fps}, ${seed}: ${a} ${rest}`);
  }
});

test('a trampoline takes any fall, and throws you up again: nothing', () => {
  for (const from of [5, 7, 9, 12]) {
    for (const fps of [144, 60, 45, 30, 20]) {
      for (const held of [false, true]) {
        for (let seed = 1; seed <= 8; seed++) {
          const mat = new Spring();
          let t = 0, on = false;
          const bounce = (dt, s) => {
            t += dt;
            if (t < 0.4 + seed * 0.013) return;
            if (!on) {
              const v = Math.max(-FALL.top, s.vy - G * dt);
              if (!drops(dt, s, 0.9)) return;
              on = true;
              return mat.land(-v);
            }
            const out = mat.step(dt, held, false);
            s.y = 0.9 - mat.y;
            if (out > 0) (on = false), (s.y = 0.9), (s.vy = out);
          };
          const got = seen(page(bounce, { fps, seed, y: from, seconds: 5 }));
          assert.ok(got.every((m) => m <= FALL.free), `${from} m, ${fps} a second, ${held}: ${got}`);
        }
      }
    }
  }
});

// Slow pages with uneven pictures: with the screen's rhythm 20 to 24 a second is a mix of 33, 50 and 67 ms, and a picture over
// 50 ms moves nobody further than one of 50 does. Both kinds of page: of before (`through` false) and of today.

/** Down along `ground(x)` at `pace` m/s, on their feet up to half a metre down, further down they fall (player.ts), and never so far that it counts. `jump`: off with a jump at this x. */
const walks = (ground, pace, jump = Infinity) => {
  let t = 0, x = 0, air = false, leap = jump, top = -Infinity;
  return (dt, s) => {
    t += dt;
    if (t < 0.5) return void (s.y = ground(0));
    x += pace * dt;
    if (!air && x >= leap) (leap = Infinity), (air = true), (s.vy = 3.13);
    if (!air && s.y - ground(x) > 0.5) air = true;
    if (!air) return void (top = s.y = ground(x));
    air = !drops(dt, s, ground(x));
    top = Math.max(top, s.y);
    assert.ok(top - s.y < FALL.free, `no fall that counts in this way down: ${top - s.y}`);
  };
};
/** The furthest down a watch says they fell, in one page after another. */
const furthest = (list) => Math.max(0, ...seen(list));

test('a slow page with uneven pictures: the whole fall counts, and never a metre more', () => {
  for (const through of [false, true]) {
    for (const [uneven, slowest, most] of [[0.25, 12, 0.002], [0.5, 12, 0.002], [0.8, 20, 0.005], [0.8, 12, 0.02]]) {
      for (const fps of [60, 45, 30, 24, 20, 16, 12].filter((n) => n >= slowest)) {
        let short = 0, n = 0;
        for (const from of [4, 6, 8, 10, 13]) {
          for (let seed = 1; seed <= 200; seed++) {
            const got = seen(page(off(from), { fps, uneven, seed, seconds: 5.5, through }));
            assert.ok(got.length <= 1 && got.every((m) => m <= from + 0.02), `${from} m, ${fps} a second, uneven ${uneven}: ${got}`);
            n++;
            if (!(got[0] > from - 0.5)) short++;
          }
        }
        assert.ok(short <= n * most, `${fps} a second, uneven ${uneven}, ${through}: ${short} of ${n} too little`);
      }
    }
  }
});

test('uneven pictures, and down on foot: slopes, stairs, a hop onto either and a chute cost nothing', () => {
  const ways = {
    'a slope': () => walks((x) => Math.max(-14, -1.2 * x), 4.4),
    'a steep one': () => walks((x) => Math.max(-14, -1.7 * x), 3.4),
    'a stair': () => walks((x) => Math.max(-14, -0.2 * Math.floor(x / 0.25)), 4),
    'a steep stair': () => walks((x) => Math.max(-14, -0.4 * Math.floor(x / 0.3)), 3.2),
    'a drop, then a slope': () => walks((x) => (x < 1 ? 0 : Math.max(-14, -0.8 - 0.9 * (x - 1))), 2.6),
    'a jump, then a slope': () => walks((x) => (x < 1 ? 0 : Math.max(-14, -0.4 - 0.6 * (x - 1))), 2.4, 0.8),
    'a round roof': () => walks((x) => (x < 6 ? Math.sqrt(49 - x * x) - 7 : Math.max(-14, -3.4 - 1.7 * (x - 6))), 3.6),
    'a chute': () => {
      let t = 0, v = 0;
      return (dt, s) => {
        t += dt;
        if (t < 0.5 || s.y <= -7) return;
        v = Math.min(6, v + 4.5 * dt);
        s.y = Math.max(-7, s.y - v * dt);
      };
    },
  };
  for (const [name, way] of Object.entries(ways)) {
    for (const through of [false, true]) for (const every of [1, 2]) for (const uneven of [0.25, 0.5, 0.8]) for (const fps of [60, 30, 24, 20, 16]) for (let seed = 1; seed <= 40; seed++) {
      const got = furthest(page(way(), { fps, uneven, seed, seconds: 7, through, keep: (n) => n % every === 0 }));
      assert.ok(got <= FALL.free, `${name}, ${fps} a second, uneven ${uneven}, one message in ${every}, seed ${seed}: ${got}`);
    }
  }
});

test('uneven pictures: down onto a slope that faces them and on up it at a run, or jumping: the fall counts', () => {
  for (const through of [false, true]) for (const jumping of [false, true]) {
    let missed = 0, n = 0;
    for (const from of [4.5, 7, 11]) for (const pace of [1.2, 2, 3]) for (const uneven of [0, 0.25, 0.5, 0.8]) for (const fps of [60, 30, 20, 16]) for (let seed = 1; seed <= 20; seed++) {
      let t = 0, down = false, up = 0;
      const got = furthest(page((dt, s) => {
        t += dt;
        if (t < 0.5) return;
        if (!down) return void (down = drops(dt, s));
        up = Math.min(3, up + pace * dt);
        if (!jumping) s.y = up;
        else if (drops(dt, s, up) && up < 3) s.vy = 3.13;
      }, { fps, uneven, seed, y: from, seconds: 4.5, through }));
      assert.ok(got <= from + 0.02, `${from} m: ${got}`);
      n++;
      if (got < from - 0.5) missed++;
    }
    assert.ok(missed <= n * 0.02, `${jumping ? 'jumping' : 'running'}, ${through}: ${missed} of ${n}`);
  }
});

test('down, off with a jump at once and down from the next edge: two falls, with few messages as well', () => {
  // (Half the messages of a page of before, lost: a few of those falls still go unseen.)
  for (const [through, every] of [[false, 1], [true, 1], [true, 2]]) {
    let missed = 0, n = 0;
    for (const first of [4, 6]) for (const then of [4, 7]) for (const [fps, uneven] of [[60, 0], [60, 0.5], [30, 0], [30, 0.5], [20, 0.25]]) for (let seed = 1; seed <= 12; seed++) {
      let t = 0, at = 0;
      const got = seen(page((dt, s) => {
        t += dt;
        if (t < 0.5 || at === 2) return;
        if (drops(dt, s, at ? 0 : then) && ++at === 1) s.vy = 3.13;
      }, { fps, uneven, seed, y: then + first, seconds: 7, through, keep: (k) => k % every === 0 }));
      n += 2;
      missed += 2 - got.filter((m) => m > 3.4).length;
    }
    assert.ok(missed <= n * 0.02, `one message in ${every}, ${through}: ${missed} of ${n}`);
  }
});

test('a trampoline on a slow page: nothing with even pictures, and hardly ever anything with uneven ones', () => {
  for (const through of [false, true]) for (const [uneven, most] of [[0, 0], [0.25, 0.03], [0.5, 0.05], [0.8, 0.08]]) {
    let hurt = 0, n = 0;
    for (const from of [4, 5, 7, 9, 12]) for (const fps of [60, 30, 24, 20, 16, 12]) for (const held of [false, true]) for (let seed = 1; seed <= 30; seed++) {
      const mat = new Spring();
      let t = 0, on = false;
      n++;
      if (furthest(page((dt, s) => {
        t += dt;
        if (t < 0.4 + (seed % 9) * 0.013) return;
        if (!on) {
          const v = Math.max(-FALL.top, s.vy - G * dt);
          if (!drops(dt, s, 0.9)) return;
          on = true;
          return void mat.land(-v);
        }
        const out = mat.step(dt, held, false);
        s.y = 0.9 - mat.y;
        if (out > 0) (on = false), (s.y = 0.9), (s.vy = out);
      }, { fps, uneven, seed, y: from, seconds: 5, through })) > FALL.free) hurt++;
    }
    assert.ok(hurt <= n * most, `uneven ${uneven}, ${through}: ${hurt} of ${n}`);
  }
});

test('the work for a position stays within bounds, however many a page has sent', () => {
  const root = Math.sqrt;
  let roots = 0, most = 0, falls = 0;
  Math.sqrt = (x) => (roots++, root(x));
  try {
    // As many positions as are ever kept, 6 ms apart: from as high as anyone comes, at the fastest there is, down and still.
    for (const ms of [6, 12, 23]) for (const from of [20, 60, 110]) {
      const watch = new FallWatch(), v = { y: from, vy: 0 };
      for (let k = 0; k < 900; k++) {
        if (k > 9) drops(ms / 1000, v);
        roots = 0;
        if (watch.feed(k * ms, Math.round(v.y * 100) / 100)) falls++;
        most = Math.max(most, roots);
      }
    }
  } finally {
    Math.sqrt = root;
  }
  assert.ok(falls > 0, 'a fall among them');
  assert.ok(most > 0 && most <= 6 * 256 * 4, `${most} square roots for one position`);
});
