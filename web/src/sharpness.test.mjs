// How sharp the picture is drawn in play (src/sharpness.ts), tried out on computers made of numbers: how long the page's
// own work takes, how long the chip needs at a size, and what a player would see of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from './graphics.ts';
import { chipMost, grown, holder, Sharpness, sizesFor } from './sharpness.ts';

const LAPTOP = { width: 1536, height: 730, ratio: 1.25, most: 2.4e6, resamples: true, falls: false };
const frame = (q, more = {}) => ({ ...LAPTOP, own: { scale: PRESETS[q].scale, samples: PRESETS[q].samples }, ...more });
const name = ({ scale, samples }) => `${+scale.toFixed(2)}${samples ? '+' + samples : ''}`;

/** The same dice every time. */
function dice(seed) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/**
 * A computer. `page` ms of the page's own work a picture, `chip(size)` ms of the chip's; both may follow from the seconds
 * played. `clock`: the browser shows the chip's time (it reads some of the page's too: measured). `hz`: the screen, or
 * what the browser holds itself to.
 */
function computer({ page, chip, clock = true, hz = 60, seed = 7, stops = 0, frame: f, from = null, lower = null }) {
  const roll = dice(seed), log = [], kept = [];
  let t = 0, eased = 0, size = null;
  const sharp = new Sharpness({
    draw: (s) => { if (!size || name(s) !== name(size)) log.push([+(t / 1000).toFixed(1), name(s)]); size = s; },
    ease: () => (eased < 1 ? ((eased = 1), true) : false),
    unease: () => (eased ? ((eased = 0), true) : false),
    lower: () => lower?.(sharp),
    keep: (s) => kept.push(name(s)),
  });
  sharp.set(f, from);
  const paces = [];
  let [gap, work, seen] = [16.7, 8, null];
  return {
    sharp, log, kept,
    get size() { return name(size); },
    /** Pictures a second in the last `secs`. */
    rate: (secs = 5) => { let [s, n] = [0, 0]; for (let i = paces.length - 1; i >= 0 && s < secs * 1000; i--, n++) s += paces[i]; return (n * 1000) / s; },
    play(secs) {
      for (const until = t + secs * 1000; t < until;) {
        sharp.tick(gap, work, seen);
        const at = t / 1000;
        work = (typeof page === 'function' ? page(at) : page) * (0.85 + 0.3 * roll());
        const real = chip(size, at) * (0.93 + 0.14 * roll()) * (eased ? 0.95 : 1);
        gap = Math.max(work * 1.05 + 0.6, real / 0.92, 1000 / hz);
        if (stops && roll() < gap / 1000 / stops) gap += 300; // something loads
        seen = clock && roll() < 0.25 ? real + work * 0.19 : null;
        t += gap;
        paces.push(gap);
      }
      return this;
    },
  };
}
/** A chip that needs `at055` ms for Low's own size: half of it for what doesn't follow from the dots (this PC's weak one: 7.8 on the church square). */
const chipOf = (at055) => ({ scale, samples }) => at055 * (0.77 + 0.76 * scale * scale) * (samples ? 1.28 : 1);

test('the sizes: from the smallest up to the screen\'s own dots, the preset\'s own among them', () => {
  const names = (f) => { const { sizes, own } = sizesFor(f); return sizes.map((s, i) => (i === own ? `[${name(s)}]` : name(s))).join(' '); };
  assert.equal(names(frame('low')), '0.33 0.39 0.44 0.5 [0.55] 0.65 0.75 0.87 1 1+4 1.15+4 1.25+4');
  assert.equal(names(frame('low', { ratio: 1 })), '0.33 0.39 0.44 0.5 [0.55] 0.65 0.75 0.87 1 1+4');
  assert.equal(names(frame('medium')), '0.6 0.64 0.72 0.8 [0.8+4] 0.87+4 1+4 1.15+4 1.25+4');
  assert.equal(names(frame('high')), '0.75 0.8 0.9 1 [1+4] 1.15+4 1.25+4');
  assert.equal(names(frame('high', { ratio: 1 })), '0.75 0.8 0.9 1 [1+4]', 'nothing finer than the screen');
  assert.equal(names(frame('low', { resamples: false })), '0.33 0.39 0.44 0.5 [0.55] 0.65 0.75 0.87 1 1.15 1.25', 'no samples where they would have every shader built again');
  // A big window: no more dots than the chip's memory is meant to hold.
  const big = sizesFor(frame('high', { width: 2560, height: 1300, ratio: 1.5, most: 3.8e6 }));
  for (const { scale } of big.sizes) assert.ok(2560 * 1300 * scale * scale <= 3.8e6 * 1.001, `${scale}`);
  // Each step is worth taking, and none is a leap of more than twice the dots.
  for (const q of ['low', 'medium', 'high']) for (const ratio of [1, 1.25, 1.5, 2]) {
    const { sizes } = sizesFor(frame(q, { ratio }));
    for (let i = 1; i < sizes.length; i++) {
      const [a, b] = [sizes[i - 1], sizes[i]], dots = (b.scale / a.scale) ** 2;
      assert.ok(b.samples > a.samples ? dots === 1 : dots > 1.05 && dots < 2, `${q} at ${ratio}: ${name(a)} to ${name(b)}`);
    }
  }
});

test('a laptop whose processor is the limit: the picture keeps its dots and grows to the screen\'s own, for nothing', () => {
  const pc = computer({ page: 23, chip: chipOf(3.2), frame: frame('low') });
  const before = 1000 / (23 * 1.05 + 0.6);
  pc.play(40);
  assert.equal(pc.size, '1.25+4', JSON.stringify(pc.log));
  assert.ok(Math.abs(pc.rate() - before) < 2, `${pc.rate()} pictures a second, ${before} before`);
  const changes = pc.log.length;
  assert.ok(changes <= 7, `it got there in ${changes - 1} steps`);
  assert.ok(pc.log.every(([, s]) => parseFloat(s) >= 0.55), 'never below the preset\'s own');
  pc.play(600);
  assert.equal(pc.log.length, changes, 'and it stays there: ten minutes without a change');
  assert.equal(pc.kept.at(-1), '1.25+4', 'the next start begins with it');
});

test('the weak built-in chip of this PC: as sharp as leaves 60 pictures a second', () => {
  const pc = computer({ page: 9, chip: chipOf(7.8), frame: frame('low') });
  pc.play(60);
  assert.ok(['0.87', '1'].includes(pc.size), `${pc.size}: ${JSON.stringify(pc.log)}`);
  assert.ok(pc.rate(30) > 58, `${pc.rate(30)}`);
  // The same chip with the processor held to half its speed.
  const slow = computer({ page: 23, chip: chipOf(7.8), frame: frame('low') });
  slow.play(60);
  assert.ok(['0.87', '1', '1+4'].includes(slow.size), `${slow.size}: ${JSON.stringify(slow.log)}`);
  assert.ok(slow.rate(30) > 38, `${slow.rate(30)}`);
});

test('a chip that is too slow: dots go at once, as they always did, and stay away', () => {
  const pc = computer({ page: 9, chip: chipOf(26), frame: frame('low') });
  pc.play(6);
  assert.equal(pc.size, '0.33', `after six seconds: ${JSON.stringify(pc.log)}`);
  const was = pc.log.length;
  pc.play(600);
  assert.ok(pc.log.length - was <= 12, `ten minutes on: ${pc.log.length - was} changes`);
  assert.equal(pc.size, '0.33');
});

test('no clock for the chip (Firefox, Safari): dots that bring nothing come back, and those that cost nothing are added', () => {
  const laptop = computer({ page: 23, chip: chipOf(3.2), clock: false, frame: frame('low') });
  laptop.play(5);
  assert.ok(laptop.log.length <= 4, JSON.stringify(laptop.log));
  laptop.play(60);
  assert.ok(parseFloat(laptop.size) >= 1, `${laptop.size}: ${JSON.stringify(laptop.log)}`);
  assert.ok(laptop.rate(20) > 38, `${laptop.rate(20)}`);
  const weak = computer({ page: 9, chip: chipOf(26), clock: false, frame: frame('low') });
  weak.play(10);
  assert.equal(weak.size, '0.33', JSON.stringify(weak.log));
  const strong = computer({ page: 6, chip: chipOf(1.5), clock: false, frame: frame('high') });
  strong.play(40);
  assert.equal(strong.size, '1.25+4', JSON.stringify(strong.log));
});

test('Auto: a slow processor on Medium goes to Low, not to a sharper Medium', () => {
  let q = 'medium';
  const pc = computer({
    page: () => (q === 'medium' ? 31 : 20), chip: (s) => chipOf(q === 'medium' ? 6 : 3)(s), frame: frame('medium', { falls: true }),
    lower: (sharp) => { q = 'low'; sharp.set(frame('low'), sharp.size); },
  });
  pc.play(6);
  assert.equal(q, 'low', JSON.stringify(pc.log));
  assert.deepEqual(pc.log.map(([, s]) => s).slice(0, 2), ['0.8+4', '0.75'], 'and begins about as sharp as Medium was');
  pc.play(40);
  assert.equal(pc.size, '1.25+4', 'and there it is as sharp as the screen');
  // Chosen by hand it stays, with all its dots.
  const own = computer({ page: 31, chip: chipOf(6), frame: frame('medium') });
  own.play(60);
  assert.ok(own.log.every(([, s]) => parseFloat(s) >= 0.8 && s.endsWith('+4')), JSON.stringify(own.log));
});

test('Auto: a slow chip gives its samples and dots first, then the preset', () => {
  let q = 'medium';
  const pc = computer({
    page: 8, chip: (s) => chipOf(q === 'medium' ? 22 : 9)(s), frame: frame('medium', { falls: true }),
    lower: (sharp) => { q = 'low'; sharp.set(frame('low'), sharp.size); },
  });
  pc.play(12);
  assert.equal(q, 'low', JSON.stringify(pc.log));
  assert.deepEqual(pc.log.map(([, s]) => s).slice(0, 5), ['0.8+4', '0.8', '0.72', '0.64', '0.6']);
});

test('a browser that saves the battery, or a screen of 30 a second: nothing is taken away for that', () => {
  let lowered = 0;
  const pc = computer({ page: 8, chip: chipOf(5), hz: 30, frame: frame('medium', { falls: true }), lower: () => lowered++ });
  pc.play(300);
  assert.equal(lowered, 0);
  assert.ok(pc.log.every(([, s]) => parseFloat(s) >= 0.8 && s.endsWith('+4')), JSON.stringify(pc.log));
});

test('a heavy moment: the preset\'s own dots are back soon after it, and what is sharper within two minutes', () => {
  const pc = computer({ page: 9, chip: (s, t) => chipOf(7)(s) * (t > 60 && t < 70 ? 3 : 1), frame: frame('low') });
  pc.play(59);
  const best = pc.size;
  assert.ok(parseFloat(best) >= 0.87, `${best}`);
  pc.play(10);
  assert.ok(parseFloat(pc.size) <= 0.5, `in it: ${pc.size}`);
  pc.play(21);
  assert.ok(parseFloat(pc.size) >= 0.55, `20 s after it: ${pc.size} ${JSON.stringify(pc.log)}`);
  pc.play(100);
  assert.equal(pc.size, best, JSON.stringify(pc.log));
});

test('a stop now and then is no slow computer', () => {
  const pc = computer({ page: 8, chip: chipOf(2.5), stops: 4, frame: frame('high'), seed: 11 });
  pc.play(300);
  assert.ok(pc.log.every(([, s]) => parseFloat(s) >= 1 && s.endsWith('+4')), JSON.stringify(pc.log));
});

test('a screen of 144 a second: no picture is lost to a sharper one', () => {
  const pc = computer({ page: 4, chip: chipOf(4.4), hz: 144, frame: frame('high') });
  const before = Math.min(144, 920 / chipOf(4.4)({ scale: 1, samples: 4 }));
  pc.play(60);
  assert.ok(pc.rate(20) > before * 0.97, `${pc.rate(20)} of ${before}: ${JSON.stringify(pc.log)}`);
  const fast = computer({ page: 4, chip: chipOf(1.6), hz: 144, frame: frame('high') });
  fast.play(60);
  assert.equal(fast.size, '1.25+4', JSON.stringify(fast.log));
  assert.ok(fast.rate(20) > 140, `${fast.rate(20)}`);
});

test('from a light place to a heavy one and back, for a quarter of an hour: no swinging', () => {
  for (const clock of [true, false]) {
    // Every 12 seconds the chip has 60 % more to do: at the size that is right for the light place it is too slow then.
    const pc = computer({ page: 9, chip: (s, t) => chipOf(6.6)(s) * (Math.floor(t / 12) % 2 ? 1.6 : 1), clock, frame: frame('low') });
    pc.play(900);
    assert.ok(pc.log.length <= 30, `${pc.log.length} changes in 15 minutes: ${JSON.stringify(pc.log)}`);
    assert.ok(pc.rate(120) > 50, `${pc.rate(120)}`);
  }
});

test('a start begins with what the last one found right', () => {
  const pc = computer({ page: 23, chip: chipOf(3.2), frame: frame('low'), from: { scale: 1.25, samples: 4 } });
  assert.equal(pc.size, '1.25+4');
  assert.equal(computer({ page: 23, chip: chipOf(3.2), frame: frame('low', { ratio: 1 }), from: { scale: 1.25, samples: 4 } }).size, '1+4', 'on another screen: as near as it comes');
  assert.equal(computer({ page: 23, chip: chipOf(3.2), frame: frame('low'), from: { scale: 1, samples: 0 } }).size, '1');
  assert.equal(computer({ page: 23, chip: chipOf(3.2), frame: frame('medium'), from: { scale: 0.8, samples: 0 } }).size, '0.8+4', 'the preset\'s own samples come back');
  // Too much today (a hot laptop, on its battery): taken back within a few seconds.
  const hot = computer({ page: 9, chip: chipOf(16), frame: frame('low'), from: { scale: 1.25, samples: 4 } });
  hot.play(6);
  assert.ok(parseFloat(hot.size) <= 0.65, `${hot.size}: ${JSON.stringify(hot.log)}`);
});

test('the start\'s test found no time for the preset\'s samples: begun without', () => {
  const pc = computer({ page: 8, chip: chipOf(9), frame: frame('medium') });
  pc.sharp.without();
  assert.equal(pc.size, '0.8');
  pc.play(30);
  assert.equal(pc.size, '0.8', 'and not asked for again at once');
  const low = computer({ page: 8, chip: chipOf(9), frame: frame('low') });
  low.sharp.without();
  assert.equal(low.size, '0.55');
});

test('paused, nothing is judged', () => {
  const pc = computer({ page: 9, chip: chipOf(30), frame: frame('low') });
  const { sharp } = pc;
  for (let i = 0; i < 500; i++) { sharp.tick(40, 9, 36); if (i % 5 === 4) sharp.pause(); }
  assert.equal(pc.size, '0.55');
});

test('what the chip may take, and who holds up slow pictures', () => {
  assert.ok(Math.abs(chipMost(1000 / 60, 9) - 14.2) < 0.1);
  assert.ok(chipMost(1000 / 144, 4) < 6, 'a fast screen keeps its pace');
  assert.ok(chipMost(26, 24) > 17 && chipMost(26, 24) < 19, 'its clock runs on while it waits for the page');
  assert.equal(grown({ scale: 1, samples: 0 }, { scale: 1, samples: 4 }), 1.3);
  // Measured on this PC's weak chip at the church square, a frame's ms: from picture to picture, the page's work, the chip's clock.
  assert.equal(holder(24.3, 22.7, 12.4), 'page');
  assert.equal(holder(26.2, 24.9, 23.8), 'page');
  assert.equal(holder(21.9, 8.6, 20.1), 'chip');
  assert.equal(holder(33.3, 9, 8), 'else');
  assert.equal(holder(33.3, 9, 18), null, 'a chip just too slow for 60, on a screen that then shows every second picture');
  assert.equal(holder(24.3, 22.7, null), null);
});
