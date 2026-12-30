// The music of the game night's reel, and the sounds of what is seen in it (reel.json `sounds`), all made in code (sound.mjs).
// 120 beats a minute, twenty bars: E minor while you play, G major once everybody is asked to come. Wind and a slow pulse as you
// fall; one wide chord as the canopy opens; four chords that climb, one for each weather; then the beat. It holds its breath
// twice: as you turn round in slow motion, and while the bike hangs in the air. Half as fast for the zombies. The tune comes
// back lighter for who wants to play or watch, over a bass that walks down to the last chord.
//
//   node tools/dev/film/reel-sound.mjs --out reel.wav [--film tools/dev/film/reel.json] [--only music|sounds]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { options } from '../cdp.mjs';
import * as make from './sound.mjs';

const { bass, bell, boom, chance, choir, clap, desk, hall, hat, kick, loudness, marimba, note, pad, piano, pluck, riser, shaker, snare, tom, whoosh, write } = make;
const o = options({ out: 'reel.wav', film: fileURLToPath(new URL('./reel.json', import.meta.url)), only: '' });
const film = JSON.parse(readFileSync(o.film, 'utf8')), BEAT = film.unit;
const beats = film.cuts.reduce((s, c) => s + c.for, 0), d = desk(beats * BEAT, { room: hall(2.6, { dark: 0.45 }) });
const N = (names) => names.split(' ').map(note), t = (beat) => beat * BEAT;

// Where each part begins (in beats): as reel.json cuts them. The bike leaves the ramp and comes down again inside its own shot.
const from = {};
film.cuts.reduce((at, c) => ((from[c.shot] ??= at), at + c.for), 0);
const OPENS = from.open, WEATHERS = from['weather-1'], RUNS = from.bridge, TURNS = from.turn, SEATS = from.seat, RAMP = from.ramp;
const JUMPS = from.horse, DEAD = from.zombies, COME = from.play, LAST = from.end, LIP = RAMP + film.marks.lip, LANDS = RAMP + film.marks.lands;

// The parts with the beat under them: from, for how long, the chord held, the bass, the tune (on the beats of TUNE), and what it asks for.
const TUNE = [0, 0.5, 1, 1.75, 2.5, 3.25];
const PARTS = [
  { at: RUNS, for: 4, pad: 'E3 B3 E4 G4', bass: 'E1', tune: 'E5 G5 B5 A5 G5 F#5', loud: 1.3 },
  { at: SEATS, for: 4, pad: 'E3 B3 E4 G4', bass: 'E1', tune: 'E5 G5 B5 A5 G5 F#5', loud: 1.15 },
  { at: SEATS + 4, for: 4, pad: 'C3 G3 C4 E4', bass: 'C1', tune: 'G5 E5 G5 C6 B5 G5', loud: 1.2 },
  { at: JUMPS, for: 4, pad: 'E3 B3 E4 G4', bass: 'E1', tune: 'E5 G5 B5 D6 B5 A5', high: true, loud: 1.1 },
  { at: JUMPS + 4, for: 2, pad: 'C3 G3 C4 E4', bass: 'C1', tune: 'G5 E5 G5', high: true },
  { at: JUMPS + 6, for: 2, pad: 'D3 A3 D4 F#4', bass: 'D1', tune: 'A5 F#5 A5', high: true },
  { at: COME, for: 4, pad: 'G3 B3 D4 G4', bass: 'G1', tune: 'B5 A5 G5 D5 G5 A5', warm: true },
  { at: COME + 4, for: 4, pad: 'F#3 A3 D4 F#4', bass: 'F#1', tune: 'A5 F#5 D5 A4 D5 F#5', warm: true },
  { at: COME + 8, for: 4, pad: 'E3 B3 D4 G4', bass: 'E1', tune: 'G5 F#5 E5 B4 E5 G5', warm: true, high: true },
  { at: COME + 12, for: 4, pad: 'D3 A3 D4 F#4', bass: 'D1', tune: 'F#5 E5 D5 A5 D6 B5', warm: true, high: true },
];

if (o.only !== 'sounds') {
  const K = kick(), KS = kick(0.7), C = clap(0.8), S = snare(0.8), H = hat(0.8), HO = hat(0.62, 1), SH = shaker(0.6), rnd = chance(17);
  /** A key of the piano, far away or near. */
  const key = (beat, name, vel = 0.5, long = 3, { felt = 0.5, ...how } = {}) => d.put(t(beat), piano(note(name), vel, long * BEAT, felt), { gain: 0.9, hall: 0.5, ...how });

  // ---- The beat, and the tune over it ----
  for (const p of PARTS) {
    const put = (at, what, how) => d.put(at, what, { ...how, gain: (how.gain ?? 1) * (p.loud ?? 1) });
    const chord = N(p.pad), low = note(p.bass) + 12, all = p.for;
    put(t(p.at), pad(chord, all * BEAT, { from: 1500, to: p.warm ? 4600 : 3600, rise: 0.04, fall: 0.22, gain: 0.5 }), { soft: true, hall: 0.25, gain: 0.55 });
    for (let k = 0; k < all; k++) {
      // Pushed along: the kick on one, just before three and after it; the clap on two and four.
      if (k % 4 === 0) for (const q of [0, 1.75, 2.5]) if (q < all) put(t(p.at + q), K, { gain: q ? 0.66 : 0.76 }), d.beat(t(p.at + q));
      if (p.warm && k % 4 === 3) put(t(p.at + k + 0.5), KS, { gain: 0.5 });
      if (k % 2) put(t(p.at + k), C, { gain: 0.82, hall: 0.14 }), put(t(p.at + k), S, { gain: 0.3, hall: 0.1 });
      put(t(p.at + k), H, { gain: 0.8, pan: 0.2 }), put(t(p.at + k + 0.5), p.warm || p.high ? HO : H, { gain: 1.35, pan: 0.2 });
      for (let q = 0; q < 4; q++) put(t(p.at + k + q / 4) + rnd() * 0.004, SH, { gain: q === 2 ? 0.9 : 0.45, pan: -0.35 });
      // A small quick run through the chord, all the time, that drives it on.
      for (let q = 0; q < 4; q++) {
        const n = chord[[1, 2, 3, 2][q]] + 12 + (k % 2 && q === 3 ? 12 : 0);
        put(t(p.at + k + q / 4), pluck(n, 0.34, 0.24), { gain: q % 2 ? 0.34 : 0.44, pan: q % 2 ? 0.45 : -0.45, hall: 0.2, soft: true });
      }
    }
    for (const [q, long, up, g] of [[0, 0.66, 0, 0.8], [0.75, 0.24, 0, 0.6], [1.75, 0.42, 0, 0.75], [2.5, 0.42, 0, 0.75], [3, 0.22, 12, 0.5], [3.25, 0.22, 7, 0.55], [3.5, 0.3, 12, 0.6]])
      if (q < all) put(t(p.at + q), bass(low + up, BEAT * long, { edge: up ? 0.55 : 0.4 }), { gain: g, soft: true });
    N(p.tune).forEach((n, k) => {
      const at = t(p.at + TUNE[k]), vel = k % 3 === 2 ? 0.92 : 0.74;
      put(at, pluck(n, vel * 0.9, 0.6), { gain: 0.95, hall: 0.26 });
      put(at, marimba(n, vel), { gain: 0.6, pan: 0.12, hall: 0.22 });
      put(at, marimba(n - 12, 0.55), { gain: 0.42, pan: -0.2, hall: 0.2 });
      if (p.high) put(at, piano(n + 12, 0.8, BEAT * 1.4, 0.1), { gain: 0.34, pan: 0.25, hall: 0.3 });
    });
    if (p.warm) put(t(p.at), choir(chord.slice(1).map((n) => n + 12), all * BEAT, { rise: 0.25, fall: 0.5 }), { gain: p.high ? 0.3 : 0.2, hall: 0.6, soft: true });
  }

  // ---- Falling: a low chord, a heart, a few far keys ----
  d.put(0, boom(0.8), { hall: 0.35 });
  d.put(0, pad(N('E2 B2 F#3 G3 B3'), 4 * BEAT, { from: 260, to: 900, rise: 0.15, fall: 0.5, gain: 0.8 }), { gain: 0.5, hall: 0.35 });
  d.put(t(4), pad(N('C2 G2 E3 G3 B3'), 2 * BEAT, { from: 700, to: 2600, rise: 0.2, fall: 0.06, gain: 0.8 }), { gain: 0.55, hall: 0.3 });
  d.put(t(2), choir(N('B3 E4 G4 B4'), 4 * BEAT, { rise: 1.1, fall: 0.08 }), { gain: 0.55, hall: 0.6 });
  for (let k = 0; k < 6; k++) d.put(t(k), KS, { gain: 0.5 }), k < 4 && d.put(t(k + 0.75), KS, { gain: 0.26 });
  for (const [k, n] of [[0, 'B5'], [1.5, 'G5'], [2.5, 'E5'], [3.5, 'F#5'], [4, 'G5'], [5, 'B5']]) key(k, n, 0.42, 3, { hall: 0.8, pan: k % 1 ? 0.3 : -0.25 });
  for (let k = 0; k < 24; k++) d.put(t(k / 4), H, { gain: 0.1 + 0.32 * (k / 24) ** 1.6, pan: Math.sin(k * 1.7) * 0.5, hall: 0.12 });
  d.put(t(3), riser(3 * BEAT, 0.7), { hall: 0.2 });

  // ---- It opens: everything wide, and still ----
  d.put(t(OPENS), boom(0.9), { hall: 0.4 });
  d.put(t(OPENS), pad(N('G2 D3 G3 B3 D4'), 4 * BEAT, { from: 2400, to: 900, rise: 0.03, fall: 0.5, gain: 0.8 }), { gain: 0.55, hall: 0.45 });
  d.put(t(OPENS), choir(N('G4 B4 D5'), 4 * BEAT, { rise: 0.08, fall: 0.7 }), { gain: 0.65, hall: 0.7 });
  d.put(t(OPENS + 4), pad(N('F#2 D3 A3 D4 F#4'), 2 * BEAT, { from: 900, to: 2000, rise: 0.2, fall: 0.2, gain: 0.8 }), { gain: 0.5, hall: 0.4 });
  d.put(t(OPENS + 4), choir(N('F#4 A4 D5'), 2 * BEAT, { rise: 0.3, fall: 0.3 }), { gain: 0.5, hall: 0.6 });
  // The tune for once, slowly, on the piano.
  for (const [k, n, v] of [[0, 'B4', 0.55], [0.5, 'D5', 0.5], [1, 'G5', 0.6], [2, 'A5', 0.55], [2.5, 'B5', 0.6], [3.25, 'D6', 0.6], [4, 'A5', 0.55], [5, 'F#5', 0.5]]) key(OPENS + k, n, v, 3, { pan: k % 1 ? 0.25 : -0.2 });
  for (const [k, n] of [[0, 'G2'], [0.5, 'D3'], [1, 'B3'], [2, 'G2'], [2.5, 'D3'], [4, 'F#2'], [4.5, 'D3'], [5, 'A3']]) key(OPENS + k, n, 0.42, 3.4, { felt: 0.6, gain: 0.75, hall: 0.4 });
  for (let k = 2; k < 6; k++) d.put(t(OPENS + k), KS, { gain: 0.34 });

  // ---- Four weathers: a step up for each ----
  ['A2 E3 C4 E4 A4', 'B2 F#3 D4 F#4 B4', 'C3 G3 E4 G4 C5', 'D3 A3 F#4 A4 D5'].forEach((names, k) => {
    const c = N(names), at = t(WEATHERS + k);
    const up = 0.62 + 0.07 * k;
    d.put(at, pad(c, 0.85 * BEAT, { from: 3000, to: 1200, rise: 0.01, fall: 0.08, gain: 0.7 }), { gain: 0.7 * up, hall: 0.3 });
    for (const [j, n] of c.entries()) d.put(at, pluck(n + 12, 0.8, 0.5), { gain: 0.55 * up, pan: (j - 2) * 0.25, hall: 0.3 }), d.put(at, piano(n, 0.75, BEAT * 0.9, 0.2), { gain: 0.42 * up, pan: (j - 2) * 0.2, hall: 0.3 });
    d.put(at, bass(c[0], BEAT * 0.8, { edge: 0.45 }), { gain: 0.8 * up });
    d.put(at, K, { gain: 0.66 }), d.put(at, tom([43, 45, 48, 50][k]), { gain: 0.34, hall: 0.15 });
    d.put(at + t(0.5), C, { gain: 0.3 + 0.1 * k, hall: 0.15 });
  });
  for (let k = 0; k < 16; k++) if (k >= 8 || k % 2 === 0) d.put(t(WEATHERS + k / 4), S, { gain: 0.05 + 0.3 * (k / 16) ** 1.7, hall: 0.12 });
  d.put(t(WEATHERS + 1), riser(3 * BEAT, 0.8), { hall: 0.15 });
  d.put(t(RUNS), boom(0.85), { hall: 0.2 });

  // ---- You turn round and time goes slow: a heart, a held chord that opens, three high keys ----
  d.put(t(TURNS), boom(0.95), { hall: 0.45 });
  d.put(t(TURNS), pad(N('C2 G2 E3 B3 D4'), 4 * BEAT, { from: 320, to: 4200, rise: 0.05, fall: 0.05, gain: 0.8 }), { gain: 0.6, hall: 0.4 });
  d.put(t(TURNS), bass(note('C2'), 3.6 * BEAT, { edge: 0.08 }), { gain: 0.7 });
  for (const [k, g] of [[0, 0.7], [0.4, 0.4], [1.5, 0.6], [1.9, 0.36], [3, 0.5]]) d.put(t(TURNS + k), KS, { gain: g });
  for (const [k, n] of [[0.5, 'B5'], [1.25, 'D6'], [2, 'G5'], [2.75, 'E6']]) key(TURNS + k, n, 0.5, 3, { hall: 0.9, pan: k % 1 ? 0.3 : -0.3 });
  d.put(t(TURNS + 1.5), riser(2.5 * BEAT, 0.8), { hall: 0.15 }), d.put(t(TURNS + 3.2), whoosh(0.8 * BEAT, true, 0.6), {});
  for (const [k, n] of [[3.25, 38], [3.5, 43], [3.75, 47]]) d.put(t(TURNS + k), tom(n), { gain: 0.6, hall: 0.15, pan: (k - 3.4) * 0.8 });
  d.put(t(SEATS), boom(0.9), { hall: 0.2 });

  // ---- Down the big ramp: faster and faster, then nothing at all under the wheels ----
  d.put(t(RAMP), pad(N('G2 D3 G3 B3 D4'), 2 * BEAT, { from: 500, to: 1500, rise: 0.05, fall: 0.1, gain: 0.8 }), { gain: 0.55, hall: 0.25 });
  d.put(t(RAMP + 2), pad(N('A2 E3 A3 C4 E4'), (LIP - RAMP - 2) * BEAT, { from: 1200, to: 4800, rise: 0.05, fall: 0.03, gain: 0.8 }), { gain: 0.55, hall: 0.25 });
  for (let k = RAMP; k < LIP - 0.2; k += k < RAMP + 2 ? 1 : 0.5) d.put(t(k), K, { gain: 0.55 + 0.05 * (k - RAMP) }), d.beat(t(k));
  for (let k = 0; k < (LIP - RAMP) * 4; k++) d.put(t(RAMP + k / 4), k < 6 ? SH : S, { gain: k < 6 ? 0.8 : 0.05 + 0.3 * ((k - 6) / 12) ** 1.5, hall: 0.12 });
  for (let k = 0; k < (LIP - RAMP) * 2; k++) d.put(t(RAMP + k / 2), bass(note(k < 4 ? 'G1' : 'A1') + 12, BEAT * 0.3, { edge: 0.3 + k * 0.05 }), { gain: 0.6, soft: true });
  d.put(t(RAMP + 1), riser((LIP - RAMP - 1) * BEAT, 0.95), { hall: 0.12 });
  d.put(t(LIP), choir(N('D4 G4 A4 D5'), (LANDS - LIP) * BEAT, { rise: 0.15, fall: 0.1 }), { gain: 0.6, hall: 0.8 });
  for (const [k, n] of [[0, 'D6'], [0.75, 'A5'], [1.5, 'G5']]) key(LIP + k, n, 0.5, 3, { hall: 0.9, pan: k % 1 ? 0.3 : -0.2 });
  d.put(t(LANDS - 1), whoosh(BEAT, true, 0.6), {});
  d.put(t(LANDS), boom(1.05), { hall: 0.3 }), d.put(t(LANDS), K, { gain: 0.9 }), d.put(t(LANDS), C, { gain: 0.6, hall: 0.3 });
  for (const [k, n] of [[0.25, 50], [0.5, 47], [0.75, 43]]) d.put(t(LANDS + k), tom(n), { gain: 0.6, hall: 0.15, pan: (0.5 - k) * 0.8 });
  d.put(t(JUMPS), boom(0.8), { hall: 0.2 });
  for (const [k, n] of [[3, 45], [3.25, 43], [3.5, 40], [3.75, 38]]) d.put(t(JUMPS + 4 + k), tom(n), { gain: 0.6, hall: 0.15, pan: (k - 3.4) * 0.8 });

  // ---- The zombies: half as fast, low, a note that does not belong ----
  d.put(t(DEAD), boom(1), { hall: 0.35 });
  d.put(t(DEAD), pad(N('E2 B2 E3 F3 B3'), 4 * BEAT, { from: 240, to: 700, rise: 0.08, fall: 0.15, gain: 0.8 }), { gain: 0.6, hall: 0.3 });
  d.put(t(DEAD), bass(note('E1'), BEAT * 3.8, { edge: 0.75 }), { gain: 0.85 });
  for (const [k, g] of [[0, 0.8], [1.5, 0.5], [2.75, 0.5]]) d.put(t(DEAD + k), K, { gain: g });
  d.put(t(DEAD + 2), S, { gain: 0.62, hall: 0.5 });
  for (let k = 0; k < 8; k++) d.put(t(DEAD + k / 2), H, { gain: 0.3, pan: k % 2 ? 0.4 : -0.4, hall: 0.2 });
  for (const [k, n] of [[0, 'E4'], [0.5, 'F4'], [1, 'E4'], [2, 'B4'], [2.5, 'C5'], [3, 'B4']]) key(DEAD + k, n, 0.45, 1, { felt: 0.7, gain: 0.65 });
  d.put(t(DEAD + 2), riser(2 * BEAT, 0.8), { hall: 0.1 });

  // ---- The last words: the tune comes home, and the tower's bell ----
  d.put(t(COME), boom(0.75), { hall: 0.25 }), d.put(t(COME), bell(note('G5'), 0.4, 4), { gain: 0.45, hall: 0.4 });
  for (let k = 8; k < 16; k++) d.put(t(LAST - 4 + k / 4), S, { gain: 0.05 + 0.2 * ((k - 8) / 8) ** 1.5, hall: 0.12 });
  d.put(t(LAST - 2), riser(2 * BEAT, 0.6), { hall: 0.15 });
  d.put(t(LAST), boom(0.95), { hall: 0.3 }), d.put(t(LAST), bell(note('G4'), 0.7, 5), { gain: 0.75, hall: 0.4 });
  d.put(t(LAST), pad(N('C3 G3 D4 E4 G4'), 4 * BEAT, { from: 1700, to: 1100, rise: 0.02, fall: 0.5, gain: 0.7 }), { gain: 0.7, hall: 0.4 });
  d.put(t(LAST + 4), pad(N('G2 D3 G3 B3 D4'), 8 * BEAT, { from: 1300, to: 450, rise: 0.06, fall: 1.2, gain: 0.7 }), { gain: 0.8, hall: 0.45 });
  d.put(t(LAST + 4), choir(N('G4 B4 D5'), 7.4 * BEAT, { rise: 0.3, fall: 1.6 }), { gain: 0.45, hall: 0.7 });
  d.put(t(LAST), bass(note('C2'), 3.9 * BEAT, { edge: 0.15 }), { gain: 0.62 }), d.put(t(LAST + 4), bass(note('G1'), 7.4 * BEAT, { edge: 0.12 }), { gain: 0.7 });
  d.put(t(LAST + 4), bell(note('D5'), 0.6, 3), { gain: 0.6, hall: 0.45 }), d.put(t(LAST + 4), KS, { gain: 0.5 }), d.put(t(LAST + 8), bell(note('G5'), 0.5, 3), { gain: 0.5, hall: 0.5 });
  for (const [k, n] of [[0, 'G5'], [0.5, 'E5'], [1, 'D5'], [1.75, 'G5'], [2.5, 'B5'], [3.25, 'A5'], [4, 'B5'], [4.5, 'G5'], [5, 'D5'], [6, 'G5'], [7, 'B5'], [8, 'D6']])
    d.put(t(LAST + k), marimba(note(n), 0.7), { gain: 0.8, hall: 0.35, pan: k % 1 ? 0.2 : -0.2 }), key(LAST + k, n, 0.5, 3, { felt: 0.35, gain: 0.6, hall: 0.4 });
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
