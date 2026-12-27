// The music of the game night's reel, and the sounds of what is seen in it (reel.json `sounds`), all made in code (sound.mjs).
// 120 beats a minute, nineteen bars in D: the tower's bell and a held chord; the church, wide and almost still; up the stairs
// to a first full beat over the village, in the cafés, with a horse over its fence and into the woods; a mountain bike off the
// big ramp, with only a piano; the beat again under the parachute; a roll down into one dark bar for the zombies; the tune
// once more, as everybody is asked to come; and the bell under the last words, from where it can start again.
//
//   node tools/dev/film/reel-sound.mjs --out reel.wav [--film tools/dev/film/reel.json] [--only music|sounds]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { options } from '../cdp.mjs';
import * as make from './sound.mjs';

const { bass, bell, boom, chance, choir, clap, desk, hall, hat, kick, loudness, marimba, note, pad, piano, pluck, riser, shaker, snare, tom, whoosh, write } = make;
const o = options({ out: 'reel.wav', film: fileURLToPath(new URL('./reel.json', import.meta.url)), only: '' });
const film = JSON.parse(readFileSync(o.film, 'utf8')), BEAT = film.unit, BAR = 4 * BEAT;
const beats = film.cuts.reduce((s, c) => s + c.for, 0), d = desk(beats * BEAT, { room: hall(2.6, { dark: 0.45 }) });
const N = (...names) => names.map(note);
const at = (bar, beat = 0) => (bar - 1) * BAR + beat * BEAT;

// Bar by bar: the chord held, the bass, and the tune over it (beat, note).
const TUNE = [0, 0.75, 1.5, 2, 2.75, 3.5];
const BARS = [
  , { pad: N('B2', 'F#3', 'D4', 'A4'), bass: 'B1' }, { pad: N('G2', 'D3', 'B3', 'F#4'), bass: 'G1' }, { pad: N('F#2', 'D3', 'A3', 'F#4'), bass: 'F#1' }, { pad: N('A2', 'E3', 'B3', 'E4'), bass: 'A1' },
  { pad: N('G2', 'D3', 'B3', 'D4'), bass: 'G1', tune: N('D5', 'B4', 'D5', 'G5', 'F#5', 'E5') }, { pad: N('A2', 'E3', 'C#4', 'E4'), bass: 'A1', tune: N('E5', 'C#5', 'E5', 'A5', 'G5', 'F#5') },
  { pad: N('B2', 'F#3', 'D4', 'F#4'), bass: 'B1', tune: N('F#5', 'D5', 'F#5', 'B5', 'A5', 'F#5') }, { pad: N('D3', 'A3', 'D4', 'F#4'), bass: 'D2', tune: N('F#5', 'E5', 'D5', 'A5', 'F#5', 'D5') },
  { pad: N('A2', 'E3', 'C#4', 'E4'), bass: 'A1', tune: N('A4', 'C#5', 'E5', 'A5', 'B5', 'C#6') }, { pad: N('E2', 'B2', 'G3', 'D4'), bass: 'E1' },
  { pad: N('G2', 'D3', 'B3', 'D4'), bass: 'G1', tune: N('D5', 'B4', 'D5', 'G5', 'F#5', 'G5') }, { pad: N('A2', 'E3', 'C#4', 'E4'), bass: 'A1', tune: N('E5', 'C#5', 'E5', 'A5', 'G5', 'A5') },
  { pad: N('F#2', 'C#3', 'A#3', 'E4'), bass: 'F#1' },
  { pad: N('G2', 'D3', 'B3', 'F#4'), bass: 'G1' }, { pad: N('D2', 'A2', 'F#3', 'E4', 'A4'), bass: 'D1' },
];
BARS.splice(14, 0, BARS[11], BARS[12], { pad: N('B2', 'F#3', 'D4', 'F#4'), bass: 'B1', tune: N('F#5', 'D5', 'F#5', 'B5', 'A5', 'B5') }, BARS[8]); // who comes along
const LAST = 18, full = (b) => (b >= 5 && b <= 9) || b === 11 || b === 12 || (b >= 14 && b < LAST);

if (o.only !== 'sounds') {
  const K = kick(), KS = kick(0.7), C = clap(0.8), S = snare(0.8), H = hat(0.8), HO = hat(0.62, 1), SH = shaker(0.6), rnd = chance(9);
  BARS.forEach((b, i) => {
    if (!b) return;
    const quiet = [1, 10].includes(i), wide = i === 2 || i === 3;
    if (i < LAST) d.put(at(i), pad(b.pad, BAR, full(i) ? { from: 1800, to: 4200, rise: 0.05, fall: 0.25, gain: 0.5 } : i === 4 ? { from: 500, to: 3200, rise: 0.2, fall: 0.1, gain: 0.62 } : i === 13 ? { from: 260, to: 620, rise: 0.1, fall: 0.2, gain: 0.8 } : { from: 380, to: wide ? 1300 : 620, rise: 0.35, fall: 0.7, gain: quiet ? 0.5 : 0.62 }), { soft: full(i), hall: wide ? 0.55 : 0.25, gain: wide || quiet ? 0.34 : 0.55 });
    if (wide) d.put(at(i), choir(b.pad.slice(1).map((n) => n + 12), BAR, { rise: i === 2 ? 0.9 : 0.4, fall: 0.8 }), { gain: 0.55, hall: 0.7 });
    if (full(i)) {
      for (let k = 0; k < 4; k++) {
        d.put(at(i, k), K, { gain: 0.72 }), d.beat(at(i, k));
        if (k % 2) d.put(at(i, k), C, { gain: 0.8, hall: 0.14 });
        d.put(at(i, k + 0.5), i >= 11 ? HO : H, { gain: 1.5, pan: 0.2 });
        for (let q = 0; q < 4; q++) d.put(at(i, k + q / 4) + rnd() * 0.004, SH, { gain: q === 2 ? 0.95 : 0.5, pan: -0.35 });
        for (const e of [0.5, 0.75]) d.put(at(i, k + e), bass(note(b.bass) + 12, BEAT * (e === 0.5 ? 0.24 : 0.22), { edge: 0.5 }), { gain: e === 0.5 ? 0.85 : 0.6, soft: true });
        d.put(at(i, k), bass(note(b.bass) + 12, BEAT * 0.42, { edge: 0.25 }), { gain: 0.6, soft: true });
      }
      b.tune.forEach((n, k) => {
        d.put(at(i, TUNE[k]), marimba(n, k % 3 ? 0.7 : 0.9), { gain: 0.62, pan: 0.12, hall: 0.22 });
        d.put(at(i, TUNE[k]), marimba(n - 12, 0.55), { gain: 0.42, pan: -0.2, hall: 0.2 });
        d.put(at(i, TUNE[k]), pluck(n, k % 3 ? 0.6 : 0.8), { gain: 0.95, hall: 0.24 });
        if (i >= 11) d.put(at(i, TUNE[k]), piano(n + 12, 0.8, BEAT * 1.5, 0.1), { gain: 0.36, pan: 0.25, hall: 0.25 });
      });
      // Its chord, off the beat.
      for (const k of [0.5, 1.5, 2.5, 3.25]) for (const [j, n] of b.pad.slice(1).entries()) d.put(at(i, k), pluck(n + 12, 0.42, 0.3), { gain: 0.42, pan: (j - 1) * 0.5, hall: 0.15, soft: true });
    }
  });
  // The bell that opens it, and a clock going faster under the falling evening.
  d.put(at(1), bell(note('D5'), 0.8, 6), { gain: 0.85, hall: 0.35 });
  for (let t = 0, gap = 0.5; t < BAR - 0.1; t += gap * BEAT, gap = Math.max(0.125, gap * 0.93)) d.put(t, H, { gain: 0.18 + 0.3 * (t / BAR), pan: Math.sin(t * 9) * 0.5, hall: 0.1 });
  d.put(at(1, 2), riser(BAR / 2, 0.55), { hall: 0.2 });
  // The church: a boom as its doors go, the tune once, slowly, and a soft step towards the beat.
  d.put(at(2), boom(0.75), { hall: 0.3 }), d.put(at(2), bell(note('G4'), 0.45, 6), { gain: 0.6, hall: 0.5 });
  [['D5', 0], ['B4', 1], ['D5', 2], ['F#5', 3], ['A5', 4], ['F#5', 5], ['E5', 6], ['D5', 7]].forEach(([n, k]) => d.put(at(2, k), piano(note(n), 0.5, BEAT * 3, 0.45), { gain: 0.8, hall: 0.6, pan: k % 2 ? 0.25 : -0.2 }));
  [['G2', 0], ['D3', 0.5], ['B3', 1], ['F#2', 4], ['D3', 4.5], ['A3', 5]].forEach(([n, k]) => d.put(at(2, k), piano(note(n), 0.42, BEAT * 3.6, 0.6), { gain: 0.75, hall: 0.45 }));
  for (let k = 0; k < 4; k++) d.put(at(3, k), KS, { gain: 0.3 });
  // Up the stairs: a note a step, a roll that fills, and out.
  N('A3', 'C#4', 'E4', 'A4', 'C#5', 'E5', 'A5', 'C#6').forEach((n, k) => (d.put(at(4, k * 0.5), marimba(n, 0.75), { gain: 0.9, hall: 0.3, pan: (k % 2 ? 1 : -1) * 0.25 }), d.put(at(4, k * 0.5), piano(n - 12, 0.4, BEAT, 0.3), { gain: 0.5, hall: 0.3 })));
  for (let k = 0; k < 4; k++) d.put(at(4, k), KS, { gain: 0.45 });
  for (let k = 0; k < 16; k++) if (k < 8 ? k % 2 === 0 : true) d.put(at(4, k / 4), S, { gain: 0.08 + 0.24 * (k / 16) ** 1.5, hall: 0.12 });
  d.put(at(4), riser(BAR, 0.8), { hall: 0.15 });
  d.put(at(5), boom(0.8), { hall: 0.2 });
  // Over the edge of the big ramp: a roll and a breath in. Then nothing under the wheels: the piano alone, with the bass under it.
  for (let k = 8; k < 16; k++) d.put(at(9, k / 4), S, { gain: 0.06 + 0.2 * ((k - 8) / 8) ** 1.5, hall: 0.12 });
  d.put(at(9, 2), riser(BAR / 2, 0.85), { hall: 0.15 }), d.put(at(10), boom(0.9), { hall: 0.35 });
  [['E3', 0], ['B3', 0.5], ['G4', 1], ['D5', 1.5], ['B4', 2.25], ['A4', 2.75], ['G4', 3.25]].forEach(([n, k]) => d.put(at(10, k), piano(note(n), 0.5, BEAT * 3, 0.5), { gain: 1, hall: 0.4, pan: k % 1 ? 0.2 : -0.15 }));
  d.put(at(10), bass(note('E2'), BAR * 0.9, { edge: 0.05 }), { gain: 0.6 });
  d.put(at(10, 2), riser(BAR / 2, 0.7), { hall: 0.15 }), d.put(at(10, 3.5), whoosh(0.25, true, 0.6), {});
  d.put(at(11), boom(0.8), { hall: 0.2 });
  for (const [k, n] of [[3, 45], [3.25, 43], [3.5, 40], [3.75, 38]]) d.put(at(12, k), tom(n), { gain: 0.6, hall: 0.15, pan: (k - 3.4) * 0.8 });
  // The zombies: half as fast, low, something ticking.
  d.put(at(13), boom(0.95), { hall: 0.3 }), d.put(at(13), K, { gain: 0.8 }), d.put(at(13, 2), S, { gain: 0.62, hall: 0.5 }), d.put(at(13, 1.5), K, { gain: 0.5 }), d.put(at(13, 2.75), K, { gain: 0.5 });
  for (let k = 0; k < 8; k++) d.put(at(13, k / 2), H, { gain: 0.3, pan: k % 2 ? 0.4 : -0.4, hall: 0.2 });
  d.put(at(13), bass(note('F#1'), BAR * 0.96, { edge: 0.7 }), { gain: 0.85 });
  for (const [n, k] of [['F#4', 0], ['G4', 0.5], ['F#4', 1], ['C#5', 2], ['D5', 2.5], ['C#5', 3]]) d.put(at(13, k), piano(note(n), 0.45, BEAT, 0.7), { gain: 0.6, hall: 0.5 });
  d.put(at(13, 2), riser(BAR / 2, 0.8), { hall: 0.1 });
  d.put(at(14), boom(0.7), { hall: 0.25 });
  // The last words: a wide chord, the bell, the tune's end; all of it rings out.
  d.put(at(LAST), pad(BARS[LAST].pad, BAR, { from: 1400, to: 900, rise: 0.02, fall: 0.6, gain: 0.7 }), { gain: 0.7, hall: 0.4 });
  d.put(at(LAST + 1), pad(BARS[LAST + 1].pad, BAR * 0.6, { from: 1000, to: 400, rise: 0.1, fall: 0.8, gain: 0.7 }), { gain: 0.7, hall: 0.4 });
  d.put(at(LAST), boom(0.9), { hall: 0.3 }), d.put(at(LAST), bell(note('D5'), 0.8, 4), { gain: 0.8, hall: 0.35 }), d.put(at(LAST + 1), bell(note('D4'), 0.55, 2), { gain: 0.6, hall: 0.4 });
  d.put(at(LAST), bass(note('G2'), BAR, { edge: 0.15 }), { gain: 0.62 }), d.put(at(LAST + 1), bass(note('D2'), BAR * 0.8, { edge: 0.1 }), { gain: 0.62 });
  [['D5', 0], ['G5', 0.5], ['B5', 1], ['A5', 2], ['F#5', 3], ['D5', 4], ['A4', 4.5], ['D4', 5]].forEach(([n, k]) => (d.put(at(LAST, k), marimba(note(n), 0.7), { gain: 0.8, hall: 0.35, pan: k % 1 ? 0.2 : -0.2 }), d.put(at(LAST, k), piano(note(n), 0.5, BEAT * 3, 0.35), { gain: 0.6, hall: 0.4 })));
}

// What is seen is heard: { at (beat), sound (its name in sound.mjs), with: [its own arguments], gain, pan, hall }.
if (o.only !== 'music') for (const s of film.sounds ?? []) {
  if (!make[s.sound]) throw new Error(`no sound called ${s.sound} in sound.mjs`);
  d.put(s.at * BEAT, make[s.sound](...(s.with ?? [])), { gain: s.gain ?? 1, pan: s.pan ?? 0, hall: s.hall ?? 0.1 });
}
const out = d.mix({ lufs: -14, fadeOut: 0.5 });
write(o.out, out);
let peak = 0;
for (const c of out) for (const v of c) peak = Math.max(peak, Math.abs(v));
console.log(`${o.out}: ${(beats * BEAT).toFixed(1)} s, ${loudness(...out).toFixed(1)} LUFS, peak ${(20 * Math.log10(peak)).toFixed(1)} dB`);
