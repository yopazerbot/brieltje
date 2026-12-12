// The overview's periods (server/statsRange.mjs): typed ranges checked, the presets' dates on the Belgian calendar
// (the clock changes, month, quarter and year ends, leap days), and the chart's buckets.
// Run: node --test server/statsRange.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_DAYS, PRESETS, chartOf, customRange, isDay, mondayOf, presetRange, span } from './statsRange.mjs';
import { beClock } from './stats.mjs';

const p = (name, today, first) => {
  const r = presetRange(name, today, first);
  return [r.from, r.to, r.prevFrom, r.prevTo];
};

test('a typed date is a real date', () => {
  for (const d of ['2026-12-12', '2024-02-29', '2000-01-01']) assert.ok(isDay(d), d);
  for (const d of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '26-12-12', '2026-1-1', '1999-12-31', '2026-12-12x', '', null, 20261212, '2026-12-12T00:00'])
    assert.ok(!isDay(d), String(d));
});

test('a custom range: real dates, in order, not in the future, at most five years', () => {
  const today = '2026-12-12';
  assert.deepEqual(customRange('2026-12-01', '2026-12-10', today), { from: '2026-12-01', to: '2026-12-10', prevFrom: '2026-11-21', prevTo: '2026-11-30' });
  assert.deepEqual(customRange('2026-12-12', '2026-12-12', today), { from: '2026-12-12', to: '2026-12-12', prevFrom: '2026-12-11', prevTo: '2026-12-11' });
  assert.equal(customRange('2026-02-30', '2026-03-01', today).error, 'badDate');
  assert.equal(customRange('2026-03-01', undefined, today).error, 'badDate');
  assert.equal(customRange("2026-01-01' or 1=1", '2026-03-01', today).error, 'badDate');
  assert.equal(customRange('2026-12-10', '2026-12-01', today).error, 'order');
  assert.equal(customRange('2026-12-01', '2026-12-13', today).error, 'future');
  assert.equal(customRange('2021-12-13', '2026-12-12', today).error, undefined); // 1826 days
  assert.equal(span('2021-12-12', '2026-12-12'), 1827);
  assert.equal(customRange('2021-12-12', '2026-12-12', today).error, undefined); // MAX_DAYS exactly
  assert.equal(customRange('2021-12-11', '2026-12-12', today).error, 'tooLong');
  assert.equal(MAX_DAYS, 1827);
});

test('rolling presets: today, yesterday, 7, 14 and 30 days, each against as many days before', () => {
  const t = '2026-12-12';
  assert.deepEqual(p('today', t), [t, t, '2026-12-11', '2026-12-11']);
  assert.equal(presetRange('today', t).until, true);
  assert.deepEqual(p('yesterday', t), ['2026-12-11', '2026-12-11', '2026-12-10', '2026-12-10']);
  assert.deepEqual(p('d7', t), ['2026-12-06', t, '2026-11-29', '2026-12-05']);
  assert.deepEqual(p('d14', t), ['2026-11-29', t, '2026-11-15', '2026-11-28']);
  assert.deepEqual(p('d30', t), ['2026-11-13', t, '2026-10-14', '2026-11-12']);
  // Across the year's end and a leap day.
  assert.deepEqual(p('d7', '2027-01-02'), ['2026-12-27', '2027-01-02', '2026-12-20', '2026-12-26']);
  assert.deepEqual(p('yesterday', '2028-03-01'), ['2028-02-29', '2028-02-29', '2028-02-28', '2028-02-28']);
  assert.equal(presetRange('nope', t), null);
  assert.ok(PRESETS.every((k) => presetRange(k, t, '2026-10-20')), 'every preset answers');
});

test('calendar presets: month, quarter and year, against the one before', () => {
  assert.deepEqual(p('month', '2026-12-12'), ['2026-12-01', '2026-12-12', '2026-11-01', '2026-11-12']);
  // This month so far on the 31st: last month is clipped to its own end.
  assert.deepEqual(p('month', '2027-03-31'), ['2027-03-01', '2027-03-31', '2027-02-01', '2027-02-28']);
  assert.deepEqual(p('month', '2027-01-05'), ['2027-01-01', '2027-01-05', '2026-12-01', '2026-12-05']);
  assert.deepEqual(p('lastMonth', '2026-12-12'), ['2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31']);
  assert.deepEqual(p('lastMonth', '2027-01-01'), ['2026-12-01', '2026-12-31', '2026-11-01', '2026-11-30']);
  assert.deepEqual(p('lastMonth', '2028-03-15'), ['2028-02-01', '2028-02-29', '2028-01-01', '2028-01-31']);
  assert.deepEqual(p('quarter', '2026-12-12'), ['2026-10-01', '2026-12-12', '2026-07-01', '2026-09-11']);
  assert.deepEqual(p('quarter', '2027-01-01'), ['2027-01-01', '2027-01-01', '2026-10-01', '2026-10-01']);
  // The 92nd day of Q3 against Q2, which has 91: clipped to its end.
  assert.deepEqual(p('quarter', '2026-09-30'), ['2026-07-01', '2026-09-30', '2026-04-01', '2026-06-30']);
  assert.deepEqual(p('lastQuarter', '2026-12-12'), ['2026-07-01', '2026-09-30', '2026-04-01', '2026-06-30']);
  assert.deepEqual(p('lastQuarter', '2027-02-10'), ['2026-10-01', '2026-12-31', '2026-07-01', '2026-09-30']);
  assert.deepEqual(p('lastQuarter', '2026-03-31'), ['2025-10-01', '2025-12-31', '2025-07-01', '2025-09-30']);
  assert.deepEqual(p('year', '2026-12-12'), ['2026-01-01', '2026-12-12', '2025-01-01', '2025-12-12']);
  assert.deepEqual(p('year', '2028-02-29'), ['2028-01-01', '2028-02-29', '2027-01-01', '2027-02-28']);
  assert.deepEqual(p('year', '2027-01-01'), ['2027-01-01', '2027-01-01', '2026-01-01', '2026-01-01']);
});

test('all time starts at the first counted day, has nothing before it, and stays within five years', () => {
  assert.deepEqual(p('all', '2026-12-12', '2026-10-20'), ['2026-10-20', '2026-12-12', null, null]);
  assert.deepEqual(p('all', '2026-12-12', null), ['2026-12-12', '2026-12-12', null, null]);
  assert.equal(presetRange('all', '2032-12-12', '2026-10-20').from, '2027-12-13');
  assert.equal(span('2027-12-13', '2032-12-12'), MAX_DAYS);
});

test('the presets follow the Belgian calendar at the clock changes and at midnight', () => {
  // 29 March 2026 02:00 CET to 03:00 CEST; 25 October 2026 03:00 CEST back to 02:00 CET.
  assert.equal(beClock(Date.UTC(2026, 2, 28, 23, 0)).day, '2026-03-29'); // 00:00 CET
  assert.equal(beClock(Date.UTC(2026, 2, 29, 21, 59)).day, '2026-03-29'); // 23:59 CEST
  assert.equal(beClock(Date.UTC(2026, 2, 29, 22, 0)).day, '2026-03-30');
  assert.equal(beClock(Date.UTC(2026, 9, 24, 22, 0)).day, '2026-10-25'); // 00:00 CEST
  assert.equal(beClock(Date.UTC(2026, 9, 25, 22, 59)).day, '2026-10-25'); // 23:59 CET, the 25-hour day
  assert.equal(beClock(Date.UTC(2026, 9, 25, 23, 0)).day, '2026-10-26');
  // New Year's Eve in UTC is already the new year in Belgium.
  const ny = beClock(Date.UTC(2026, 11, 31, 23, 30)).day;
  assert.equal(ny, '2027-01-01');
  assert.deepEqual(p('year', ny), ['2027-01-01', '2027-01-01', '2026-01-01', '2026-01-01']);
  assert.deepEqual(p('lastQuarter', ny), ['2026-10-01', '2026-12-31', '2026-07-01', '2026-09-30']);
  // Seven days over the short and the long day are seven dates.
  assert.deepEqual(p('d7', '2026-03-31'), ['2026-03-25', '2026-03-31', '2026-03-18', '2026-03-24']);
  assert.deepEqual(p('d7', '2026-10-27'), ['2026-10-21', '2026-10-27', '2026-10-14', '2026-10-20']);
});

test('the chart: 30 days for a short period, then days, weeks from Monday or months, clipped to the range', () => {
  const short = chartOf('2026-12-06', '2026-12-12');
  assert.equal(short.by, 'day');
  assert.equal(short.from, '2026-11-13');
  assert.equal(short.buckets.length, 30);
  const q = chartOf('2026-07-01', '2026-09-30');
  assert.equal(q.by, 'day');
  assert.equal(q.buckets.length, 92);
  const y = chartOf('2026-01-01', '2026-12-12');
  assert.equal(y.by, 'week');
  assert.equal(y.buckets[0].key, '2025-12-29'); // the Monday of 1 January's week
  assert.equal(y.buckets[0].from, '2026-01-01');
  assert.equal(y.buckets[0].to, '2026-01-04');
  assert.equal(y.buckets.at(-1).key, mondayOf('2026-12-12'));
  assert.equal(y.buckets.at(-1).to, '2026-12-12');
  const five = chartOf('2021-12-13', '2026-12-12');
  assert.equal(five.by, 'month');
  assert.equal(five.buckets.length, 61);
  assert.deepEqual(five.buckets[0], { key: '2021-12-01', from: '2021-12-13', to: '2021-12-31' });
  assert.deepEqual(five.buckets.at(-1), { key: '2026-12-01', from: '2026-12-01', to: '2026-12-12' });
  // Every day of the window is in exactly one bucket.
  for (const c of [short, q, y, five]) assert.equal(c.buckets.reduce((a, b) => a + span(b.from, b.to), 0), span(c.from, c.to));
  assert.equal(mondayOf('2026-12-12'), '2026-12-07');
  assert.equal(mondayOf('2026-12-07'), '2026-12-07');
  assert.equal(mondayOf('2027-01-03'), '2026-12-28');
});
