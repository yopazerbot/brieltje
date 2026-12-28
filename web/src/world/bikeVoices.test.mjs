// How loud a bike's sounds are against each other (world/bikeVoices.ts), as a loudness of the bands of noise they are cut from:
// what the rider does is heard over the tyres, and none of it is there while nothing is done.
import test from 'node:test';
import assert from 'node:assert/strict';
import './bikeTestBed.mjs';

const { silent, voices, VOICES } = await import('./bikeVoices.ts');
const { rolling } = await import('./roadFeel.ts');
/** About how loud a band of white noise is to the ear (dB, only against each other): its share of the noise, less for low ones. */
const db = ({ hz, q, gain }) => 20 * Math.log10(Math.max(1e-9, gain * Math.sqrt(Math.min(hz / q, 24000) / 24000))) - 10 * Math.log10(1 + (700 / hz) ** 2);
/** The tyres' own rush, as bikeSound.ts has it. */
const tyres = (tread, v, wet = 0, snow = 0) => { const r = rolling(tread, v, wet, snow); const cut = (240 + 1.5 * r.cut) * (1 + 0.6 * wet); return db({ hz: cut / 2, q: 0.5, gain: Math.min(0.09, r.rush) }); };
const none = { slips: 0, scrapes: 0, brakes: 0, push: 0, own: false };
const at = (r, v, tread = 'asphalt', wet = 0, snow = 0) => voices(silent(), { ...none, ...r }, v, tread, wet, snow);

test('rolling along with nothing else going on, there is nothing else', () => {
  for (const tread of ['asphalt', 'clinker', 'gravel', 'soft']) for (const v of [0, 3, 7, 12]) for (const name of VOICES) assert.equal(at({}, v, tread)[name].gain, 0);
});

test('a skid is well over the tyres on every ground, higher on a road than on grass, and duller in the wet', () => {
  for (const tread of ['asphalt', 'pavers', 'clinker', 'gravel', 'soft']) for (const v of [4, 7, 11]) {
    const loud = db(at({ slips: 1 }, v, tread).rub) - tyres(tread, v);
    assert.ok(loud > 4 && loud < 26, `${tread} at ${v} m/s: ${loud.toFixed(0)} dB over the tyres`);
  }
  assert.ok(at({ slips: 1 }, 7).rub.hz > 2 * at({ slips: 1 }, 7, 'soft').rub.hz);
  assert.ok(at({ slips: 1 }, 7, 'asphalt', 1).rub.gain < 0.6 * at({ slips: 1 }, 7).rub.gain);
  assert.ok(at({ slips: 1 }, 7, 'asphalt', 0, 1).rub.gain < at({ slips: 1 }, 7).rub.gain);
});

test('a wall rubbed along is heard; with a skid at once, the louder of the two', () => {
  assert.ok(db(at({ scrapes: 0.6 }, 4).rub) > tyres('asphalt', 4) + 4);
  assert.equal(at({ scrapes: 0.2, slips: 1 }, 7).rub.hz, at({ slips: 1 }, 7).rub.hz);
});

test('the brakes and the chain stay soft, the wind comes with speed and only on your own', () => {
  for (const v of [3, 7, 11]) {
    const n = at({ brakes: 1, push: 1 }, v), over = [db(n.pads) - tyres('asphalt', v), db(n.chain) - tyres('asphalt', v)];
    assert.ok(over.every((o) => o > -18 && o < 9), `${v} m/s: ${over.map((o) => o.toFixed(0))} dB against the tyres`);
  }
  const wind = [5, 7, 11, 14].map((v) => at({ own: true }, v).wind.gain);
  assert.ok(wind[0] === 0 && wind[1] < 0.01 && wind[2] > 0.045 && wind[3] <= 0.12, `${wind.map((w) => w.toFixed(3))}`);
  assert.equal(at({}, 14).wind.gain, 0);
});
