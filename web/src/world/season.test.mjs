import test from 'node:test';
import assert from 'node:assert/strict';
import { brusselsDay, duskSunHeight, fakeDay, firstAdvent, marketNow, noonSunHeight, offThePhotosSun, parseDay, seasonNow, seasonOn, sinterklaasArrives } from './season.ts';
import { marketAt, marketOn } from '../../shared/calendar.mjs';

const NONE = { sintMaarten: false, sintMaartenEve: false, sinterklaas: false, christmas: false, santa: false };

const on = (text) => seasonOn(parseDay(text));

test('Sinterklaas arrives on the first Saturday after 11 November', () => {
  assert.equal(sinterklaasArrives(2026), 14); // 11 November 2026 is a Wednesday
  assert.equal(sinterklaasArrives(2028), 18); // a Saturday itself: the next one
  assert.equal(sinterklaasArrives(2025), 15);
  for (let y = 2024; y < 2060; y++) {
    const d = sinterklaasArrives(y);
    assert.ok(d >= 12 && d <= 18);
    assert.equal(new Date(Date.UTC(y, 10, d)).getUTCDay(), 6);
  }
});

test('the first Sunday of Advent lies between 27 November and 3 December, four Sundays before Christmas', () => {
  assert.deepEqual(firstAdvent(2026), [11, 29]);
  assert.deepEqual(firstAdvent(2027), [11, 28]);
  assert.deepEqual(firstAdvent(2024), [12, 1]);
  assert.deepEqual(firstAdvent(2025), [11, 30]);
  for (let y = 2024; y < 2060; y++) {
    const [m, d] = firstAdvent(y);
    const date = new Date(Date.UTC(y, m - 1, d));
    assert.equal(date.getUTCDay(), 0);
    assert.ok((m === 11 && d >= 27) || (m === 12 && d <= 3));
    assert.equal((Date.UTC(y, 11, 25) - date) / 86400000 >= 22 && (Date.UTC(y, 11, 25) - date) / 86400000 <= 28, true);
  }
});

test('Sinterklaas from his arrival up to and with 6 December', () => {
  assert.equal(on('2026-11-13').sinterklaas, false);
  assert.equal(on('2026-11-14').sinterklaas, true);
  assert.equal(on('2026-11-30').sinterklaas, true);
  assert.equal(on('2026-12-06').sinterklaas, true);
  assert.equal(on('2026-12-07').sinterklaas, false);
  assert.equal(on('2026-10-20').sinterklaas, false);
  assert.equal(on('2027-01-02').sinterklaas, false);
});

test('Sint-Maarten from 4 November up to and with his feast on the 11th, his evenings up to and with the 10th', () => {
  assert.deepEqual(on('2026-11-01'), NONE);
  assert.deepEqual(on('2026-11-03'), NONE);
  assert.deepEqual(on('2026-11-04'), { ...NONE, sintMaarten: true, sintMaartenEve: true });
  assert.deepEqual(on('2026-11-10'), { ...NONE, sintMaarten: true, sintMaartenEve: true });
  assert.deepEqual(on('2026-11-11'), { ...NONE, sintMaarten: true });
  assert.deepEqual(on('2026-11-12'), NONE);
  assert.deepEqual(on('2026-11-20'), { ...NONE, sinterklaas: true });
  assert.equal(on('2026-10-08').sintMaarten, false);
  assert.equal(on('2026-12-08').sintMaarten, false);
  // Never on the square together: Sinterklaas comes after Sint-Maarten has gone, whatever the year.
  for (let y = 2024; y < 2060; y++) {
    for (let d = 1; d <= 30; d++) {
      const s = seasonOn({ y, m: 11, d });
      assert.ok(!(s.sintMaarten && s.sinterklaas), `${y}-11-${d}`);
      assert.ok(!s.sintMaartenEve || s.sintMaarten);
    }
  }
});

test('Christmas from the first Sunday of Advent up to and with 6 January', () => {
  assert.equal(on('2026-11-28').christmas, false);
  assert.equal(on('2026-11-29').christmas, true);
  assert.equal(on('2026-12-25').christmas, true);
  assert.equal(on('2026-12-31').christmas, true);
  assert.equal(on('2027-01-06').christmas, true);
  assert.equal(on('2027-01-07').christmas, false);
  assert.equal(on('2024-11-30').christmas, false); // Advent began on 1 December that year
  assert.equal(on('2024-12-01').christmas, true);
  assert.equal(on('2026-07-01').christmas, false);
  // Both at once in the days between
  assert.deepEqual(on('2026-12-02'), { ...NONE, sinterklaas: true, christmas: true });
});

test('the Christmas market from the first Sunday of Advent up to and with 4 January, never without the tree', () => {
  const market = (text) => marketOn(parseDay(text));
  assert.equal(market('2026-11-28'), false);
  assert.equal(market('2026-11-29'), true);
  assert.equal(market('2026-12-25'), true);
  assert.equal(market('2026-12-31'), true);
  assert.equal(market('2027-01-01'), true);
  assert.equal(market('2027-01-04'), true); // Yoshi: until then
  assert.equal(market('2027-01-05'), false); // the tree stays until the 6th
  assert.equal(market('2024-11-30'), false);
  assert.equal(market('2024-12-01'), true);
  for (let y = 2024; y < 2060; y++) for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) if (marketOn({ y, m, d })) assert.ok(seasonOn({ y, m, d }).christmas, `${y}-${m}-${d}`);
  // The server's own clock: packed up at midnight in Brussels, an hour ahead of Greenwich in winter.
  assert.equal(marketAt(Date.UTC(2027, 0, 4, 22, 59)), true);
  assert.equal(marketAt(Date.UTC(2027, 0, 4, 23, 0)), false);
  assert.equal(marketAt(Date.UTC(2026, 10, 28, 22, 59)), false);
  assert.equal(marketAt(Date.UTC(2026, 10, 28, 23, 0)), true);
  fakeDay('2027-01-04');
  assert.equal(marketNow(), true);
  fakeDay('2027-01-05');
  assert.equal(marketNow(), false);
  assert.equal(seasonNow().christmas, true);
  fakeDay(null);
});

test('Santa from 7 December up to and with 6 January, never on the same day as Sinterklaas', () => {
  assert.equal(on('2026-12-06').santa, false);
  assert.deepEqual(on('2026-12-07'), { ...NONE, christmas: true, santa: true });
  assert.equal(on('2026-12-25').santa, true);
  assert.equal(on('2026-12-31').santa, true);
  assert.equal(on('2027-01-01').santa, true);
  assert.equal(on('2027-01-06').santa, true);
  assert.equal(on('2027-01-07').santa, false);
  assert.equal(on('2026-11-30').santa, false);
  assert.equal(on('2026-07-15').santa, false);
  for (let y = 2024; y < 2060; y++) {
    for (const [m, days] of [[11, 30], [12, 31], [1, 31]]) {
      for (let d = 1; d <= days; d++) {
        const s = seasonOn({ y, m, d });
        assert.ok(!(s.santa && s.sinterklaas), `${y}-${m}-${d}`);
        assert.ok(!s.santa || s.christmas, `${y}-${m}-${d}: Santa only with the tree`);
      }
    }
  }
});

test('the day is the one in Brussels', () => {
  // 23:30 UTC on 6 December is already the 7th in Brussels (UTC+1 in winter)
  assert.deepEqual(brusselsDay(new Date(Date.UTC(2026, 11, 6, 23, 30))), { y: 2026, m: 12, d: 7 });
  assert.deepEqual(brusselsDay(new Date(Date.UTC(2026, 11, 6, 22, 30))), { y: 2026, m: 12, d: 6 });
});

test('a pretended day, and back to today', () => {
  assert.deepEqual(fakeDay('2026-12-01'), { ...NONE, sinterklaas: true, christmas: true });
  assert.deepEqual(fakeDay('2026-08-01'), NONE);
  assert.deepEqual(fakeDay('2027-01-05T10:00'), { ...NONE, christmas: true, santa: true });
  assert.deepEqual(fakeDay('2026-11-08'), { ...NONE, sintMaarten: true, sintMaartenEve: true });
  fakeDay(null);
  assert.deepEqual(seasonNow(), seasonOn(brusselsDay(new Date())));
  assert.equal(parseDay('nonsense'), null);
  assert.equal(parseDay('2026-13-01'), null);
});

test('the trees and grass follow the year', async () => {
  const { leafYear } = await import('./season.ts');
  const y = (text) => leafYear(parseDay(text));
  const trees = ({ turn, late, bare, dull }) => ({ turn, late, bare, dull });
  const summer = y('2026-07-15');
  assert.deepEqual(trees(summer), { turn: 0, late: 0, bare: 0, dull: 0 });
  // 20 November is the look the trees were made for (world/leafCards.ts: 0.62 of the leaves gone).
  const nov = y('2026-11-28');
  assert.equal(nov.turn, 1);
  assert.equal(nov.late, 1);
  assert.ok(Math.abs(y('2026-11-20').bare - 0.62) < 1e-9);
  assert.ok(nov.bare > 0.62 && nov.bare < 1);
  const winter = y('2027-01-20');
  assert.deepEqual(trees(winter), { turn: 1, late: 1, bare: 1, dull: 1 });
  // Spring: leafing out in green, the grass green again.
  const spring = y('2027-04-25');
  assert.equal(spring.turn, 0);
  assert.ok(spring.bare > 0.4 && spring.bare < 0.6);
  assert.equal(spring.dull, 0);
  // Mid-October: turning, the first leaves down.
  const oct = y('2026-10-15');
  assert.ok(oct.turn > 0.5 && oct.turn < 0.7 && oct.bare > 0 && oct.bare < 0.1);
  // Every value stays between 0 and 1 all year.
  for (let m = 1; m <= 12; m++) for (const d of [1, 10, 20, 28]) {
    for (const v of Object.values(y(`2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`))) assert.ok(v >= 0 && v <= 1);
  }
});

test('the fields and the low plants follow the year', async () => {
  const { leafYear } = await import('./season.ts');
  const y = (text) => leafYear(parseDay(text));
  // High summer: the maize grown and green, the beet closed, the cereal gold and its cutting begun, the bracken green.
  const july = y('2026-07-15');
  assert.equal(july.maize, 1);
  assert.equal(july.maizeCut, 0);
  assert.equal(july.maizeRipe, 0);
  assert.equal(july.beet, 1);
  assert.equal(july.beetCut, 0);
  assert.equal(july.ripe, 1);
  assert.ok(july.harvest > 0 && july.harvest < 0.2);
  assert.equal(july.dead, 0);
  assert.ok(july.bloom === 0 && july.tagetes === 1);
  // Mid-August: the cereal all cut.
  assert.equal(y('2026-08-16').harvest, 1);
  // Late October, the look the fields were made for: maize cut to stubble, none ploughed, beet partly lifted, the
  // winter cereal drilled and just up, the tagetes with its last flowers, the bracken dead.
  const oct = y('2026-10-31');
  assert.equal(oct.maizeCut, 1);
  assert.equal(oct.plough, 0);
  assert.ok(oct.beetCut > 0.3 && oct.beetCut < 0.5);
  assert.ok(oct.cereal > 0 && oct.cereal < 0.2);
  assert.equal(oct.harvest, 0);
  assert.ok(oct.bloom > 0.3 && oct.bloom < 0.5);
  assert.ok(oct.dead > 0.9);
  // Early December: some stubble ploughed, most beet lifted, the cereal in fine lines, the tagetes going.
  const dec = y('2026-12-03');
  assert.ok(dec.plough > 0.2 && dec.plough < 0.4);
  assert.ok(dec.beetCut > 0.7 && dec.beetCut < 0.9);
  assert.ok(dec.cereal > 0.19 && dec.cereal < 0.22);
  assert.ok(dec.tagetes > 0 && dec.tagetes < 0.6);
  assert.equal(dec.dead, 1);
  // The depth of winter: all ploughed or lifted, the winter leeks still in, the cereal barely grown.
  const jan = y('2027-01-20');
  assert.ok(jan.plough > 0.6 && jan.plough < 0.8);
  assert.equal(jan.beetCut, 1);
  assert.equal(jan.maizeCut, 1);
  assert.ok(jan.leek > 0.9); // the first of them being lifted
  assert.equal(jan.tagetes, 0);
  assert.ok(jan.cereal > 0.2 && jan.cereal < 0.3);
  // Late April: the cereal filling its rows, the maize and beet just sown (the old stubble gone), the leeks lifted.
  const apr = y('2027-04-25');
  assert.ok(apr.cereal > 0.8 && apr.cereal < 0.9);
  assert.equal(apr.plough, 1);
  assert.equal(apr.maizeCut, 1); // the maize goes in the next day
  assert.equal(y('2027-04-27').maizeCut, 0);
  assert.ok(apr.beet < 0.05 && apr.beetCut === 0);
  assert.equal(apr.leek, 0);
  assert.equal(apr.dead, 1);
  // Each new number stays between 0 and 1 all year, every day.
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) {
    for (const v of Object.values(y(`2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`))) assert.ok(v >= 0 && v <= 1);
  }
});

test('the fields never show a crop vanish or come back unharvested', async () => {
  const { leafYear } = await import('./season.ts');
  // Every day of two years, the 29th to the 31st included, against the day before.
  const days = [];
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += 86400000) {
    const d = new Date(t);
    days.push({ text: d.toISOString().slice(0, 10), y: leafYear({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }) });
  }
  assert.equal(days.length, 730);
  assert.ok(days.some((d) => d.text.endsWith('-31')) && days.some((d) => d.text === '2027-02-28'));
  const drop = (a, b, k) => b.y[k] < a.y[k] - 1e-9;
  for (let i = 1; i < days.length; i++) {
    const [a, b] = [days[i - 1], days[i]];
    for (const v of Object.values(b.y)) assert.ok(v >= 0 && v <= 1, b.text);
    // A crop falls back (to sow it again) only where every field of it has been cut or lifted.
    if (drop(a, b, 'maize') || drop(a, b, 'maizeRipe')) assert.ok(a.y.maizeCut === 1 && b.y.maizeCut === 1, `maize ${b.text}`);
    if (drop(a, b, 'beet')) assert.ok(a.y.beetCut === 1 && b.y.beetCut === 1, `beet ${b.text}`);
    if (drop(a, b, 'cereal') || drop(a, b, 'ripe')) assert.ok(a.y.harvest === 1 && b.y.harvest === 1, `cereal ${b.text}`);
    // The ploughing starts again only where no stubble or lifted field shows it.
    if (drop(a, b, 'plough')) assert.ok(b.y.maizeCut === 0 && b.y.beetCut === 0, `plough ${b.text}`);
    // The stubble and the lifted fields give way only to a crop just sown.
    if (drop(a, b, 'maizeCut')) assert.equal(b.y.maize, 0, `maizeCut ${b.text}`);
    if (drop(a, b, 'beetCut')) assert.equal(b.y.beet, 0, `beetCut ${b.text}`);
  }
  // Fresh tagetes in June is green: its browning has its own window, from late August.
  const june = leafYear({ y: 2027, m: 6, d: 1 });
  assert.equal(june.tagetesDead, 0);
  assert.equal(leafYear({ y: 2026, m: 10, d: 31 }).tagetesDead, 1);
});

test('the noon sun over Smetlede: low at midwinter, high at midsummer, in between at the equinoxes', () => {
  const deg = (text) => (noonSunHeight(parseDay(text)) * 180) / Math.PI;
  assert.ok(Math.abs(deg('2026-12-21') - 15.6) < 0.5, String(deg('2026-12-21')));
  assert.ok(Math.abs(deg('2027-06-21') - 62.5) < 0.5, String(deg('2027-06-21')));
  assert.ok(Math.abs(deg('2027-03-20') - 39) < 1.5, String(deg('2027-03-20')));
  assert.ok(Math.abs(deg('2026-11-05') - 23.3) < 1, String(deg('2026-11-05')));
});

test("dusk's sun: 15 degrees, a little under the noon sun around midwinter, never under 14", () => {
  const deg = Math.PI / 180;
  assert.ok(Math.abs(duskSunHeight(48 * deg) / deg - 15) < 1e-9);
  assert.ok(Math.abs(duskSunHeight(17.5 * deg) / deg - 14.5) < 1e-9);
  assert.ok(Math.abs(duskSunHeight(15.6 * deg) / deg - 14) < 1e-9);
  for (let d = new Date(Date.UTC(2026, 0, 1)); d < new Date(Date.UTC(2027, 0, 1)); d = new Date(d.getTime() + 86_400_000)) {
    const noon = noonSunHeight({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
    const dusk = duskSunHeight(noon);
    assert.ok(dusk >= 14 * deg - 1e-9 && dusk <= 15 * deg + 1e-9 && dusk < noon);
  }
});

test("the baked walls keep their own noon shadows within half a degree of the photo's sun", () => {
  const deg = Math.PI / 180;
  assert.equal(offThePhotosSun(0), false);
  assert.equal(offThePhotosSun(0.4 * deg), false);
  assert.equal(offThePhotosSun(0.6 * deg), true);
  assert.equal(offThePhotosSun(30 * deg), true);
});
