// The track in the woods: its two lines laid between the trees of the open data.
//
//   node tools/trail_line.mjs [--check]
//
// Writes web/shared/trailLine.mjs: a point every metre of the loop, of the narrower mountain bike line beside it, and of the
// boardwalk to the big ramp and the way back from it,
// in whole centimetres. The way it runs is drawn here by hand (GUIDE, SIDE); what the tool does is keep it clear: no
// trunk within CLEAR of the middle, a bend never tighter than BEND, neighbouring stretches APART. What is on it (jumps,
// banked turns, rollers) is web/shared/trail.mjs, which both the page and the server read.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeTerrain } from '../web/shared/terrain.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

/** Metres from the middle of the loop to a trunk's middle, at least; of the mountain bike line. */
const CLEAR = 3.3;
const CLEAR_SIDE = 1.7;
/** The tightest bend of the loop (metres, to its middle). A quad turns in 3.5 m, a banked turn is ridden at 7 to 9 m/s. */
const BEND = 7;
const BEND_SIDE = 4.5;
/** Metres between the middles of two stretches that pass each other. */
const APART = 10.5;

/** The loop as it was drawn on the map: down from the field track's side to the low west, and back up along the east. */
const GUIDE = [
  [-327.6, -109.4], [-350.2, -89.6], [-360.3, -111.8], [-398.8, -102.8], [-395.4, -84.5], [-392.6, -75.9], [-358.6, -72.5], [-359.5, -80.9],
  [-332.5, -75.9], [-334.5, -59.5], [-350.9, -58.6], [-352.9, -67.9], [-386.6, -58.3], [-391.5, -39.6], [-382, -26.2], [-368.3, -33.5],
  [-360.3, -17.4], [-351.9, -14.2], [-333.8, -9.8], [-332.4, -7.8], [-322.5, 14.8], [-319.2, 15.8], [-284.4, 27.6], [-277.4, 12.9], [-287.2, -2.9],
  [-298.2, -0.6], [-310.1, -7.9], [-330.2, -21], [-320.1, -37.3], [-300.9, -26.4], [-293, -30.7], [-285.3, -27.4], [-275.9, -36.5], [-288.8, -56.7],
  [-300.3, -55.3], [-307.1, -47.5], [-319.1, -51.1], [-318.8, -71.6], [-302.5, -69.1], [-299.2, -87.1], [-302.9, -102.2], [-305.7, -112.2],
  [-322.1, -117.1],
];
/** The mountain bike's own line: off the loop after the first bank, and back onto it before the second. */
const SIDE = [
  [-342.5, -59.7], [-346, -59.2], [-348.9, -54.5], [-348, -51.1], [-344.2, -42.3], [-345.4, -36.9], [-348.2, -32.3], [-348.5, -26.9],
  [-347.2, -22.9], [-345.7, -18.6], [-343.4, -14.4], [-340.4, -11.6], [-337, -9.8],
];

/**
 * The big ramp (web/shared/bigRamp.mjs). Its run goes straight: from the middle of the platform's back edge, `deg` degrees
 * from north, clockwise. The line was looked for among all that miss every trunk (2.1 m from its middle under the wood, 3 m
 * in the flight, 5 m on the landing) with the loop under the flight. The boardwalk up to it begins on the start's deck; the
 * way back begins under the landing and comes onto the loop just before the start.
 */
const RUN = { x: -363.87, z: -131.04, deg: 138 };
const CLIMB = [
  [-328.9, -116.1], [-330.5, -114.8], [-336.3, -114.4], [-339.6, -117.4], [-341, -122], [-340.8, -128.7], [-345.5, -134.3], [-351.6, -135.3],
  [-356.5, -139.6], [-363.1, -142.3], [-370.9, -142.9], [-379, -141.7], [-383.8, -136.1], [-381.7, -130.3], [-376.6, -126.5], [-373.2, -125.5],
  [-369.8, -126.3], [-366, -128.4], [-362.4, -129.3],
];
const BACK = [
  [-327, -90.2], [-323.1, -85.7], [-318.7, -78.4], [-314.4, -77.4], [-309.2, -80.5], [-309.7, -88.4], [-311.4, -96], [-312, -104.1], [-313.9, -111.3],
  [-318.4, -116], [-322.5, -115.6],
];
/** The start's deck stands this high over the relief there (web/shared/trail.mjs START_DECK.h). */
const DECK_H = 0.3;

/** A smooth line past the drawn points (a cubic B-spline: no kink, no sudden change of its bend), about `ds` metres a point. */
export function curve(guide, closed, ds = 0.5) {
  const n = guide.length;
  const at = (i) => (closed ? guide[(i + n) % n] : i < 0 ? guide[0].map((v, k) => 2 * v - guide[1][k]) : i >= n ? guide[n - 1].map((v, k) => 2 * v - guide[n - 2][k]) : guide[i]);
  const out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.round(Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) / ds));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
      out.push([0, 1].map((c) => p.reduce((sum, q, j) => sum + q[c] * w[j], 0)));
    }
  }
  if (!closed) out.push([...guide[n - 1]]);
  return out;
}

/**
 * The drawn points moved a little at a time, whatever makes the line clearer kept (`--tune`: prints them, to be written
 * down as the new GUIDE or SIDE): off the trunks, no bend tighter than `bend`, stretches apart, near where they were drawn.
 */
export function tune(guide, { closed, trunks, clear, bend, apart, hold = [], tries = 40000, reach = 4 }) {
  let seed = 11;
  const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const near = new Map(); // the trunks by the square of 8 m round them
  for (const t of trunks) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
    const key = `${Math.round(t[0] / 8) + i},${Math.round(t[1] / 8) + j}`;
    near.get(key)?.push(t) ?? near.set(key, [t]);
  }
  const cost = (g) => {
    const pts = curve(g, closed, 1);
    let sum = 0;
    for (const p of pts) {
      for (const t of near.get(`${Math.round(p[0] / 8)},${Math.round(p[1] / 8)}`) ?? []) {
        const dx = t[0] - p[0], dz = t[1] - p[1];
        if (Math.abs(dx) > clear || Math.abs(dz) > clear) continue;
        const d = clear - Math.hypot(dx, dz);
        if (d > 0) sum += 5 * d * d + 2 * d;
      }
    }
    for (const r of radii(pts, closed, 2)) {
      const over = 1 / Math.abs(r) - 1 / bend;
      if (over > 0) sum += (over * 30) ** 2 + over * 8;
      sum += 0.6 / (r * r); // and no more bends than it needs
    }
    if (apart) for (let i = 0; i < pts.length; i += 3) for (let j = i + Math.round(apart * 2.4); j < pts.length; j += 3) {
      if (closed && i + pts.length - j < apart * 2.4) continue;
      const d = apart - Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
      if (d > 0) sum += d * d;
    }
    g.forEach((p, i) => { sum += 0.012 * Math.hypot(p[0] - guide[i][0], p[1] - guide[i][1]) ** 2; });
    return sum;
  };
  let best = guide.map((p) => [...p]);
  let least = cost(best);
  let [here, now] = [best, least];
  for (let k = 0; k < tries; k++) {
    const i = Math.floor(random() * best.length);
    if (hold.includes(i) || (!closed && (i < 2 || i > best.length - 3))) continue;
    const far = reach * (1 - k / tries) ** 1.5 + 0.1;
    const next = here.map((p) => p);
    next[i] = [here[i][0] + (random() - 0.5) * 2 * far, here[i][1] + (random() - 0.5) * 2 * far];
    // (Now and then a step back is taken, less often as it goes on: a line caught between two trunks gets out.)
    const c = cost(next);
    if (c < now || random() < Math.exp((now - c) / (0.4 * reach * (1 - k / tries) ** 2 + 1e-6))) [here, now] = [next, c];
    if (now < least) [best, least] = [here, now];
  }
  return best.map((p) => p.map((v) => Math.round(v * 10) / 10));
}

/** A point every `ds` metres along a line. */
export function even(line, ds, closed) {
  const src = closed ? [...line, line[0]] : line;
  const far = [0];
  for (let i = 1; i < src.length; i++) far.push(far[i - 1] + Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]));
  const L = far[far.length - 1];
  const n = Math.round(L / ds);
  const out = [];
  let k = 1;
  for (let i = 0; i < (closed ? n : n + 1); i++) {
    const s = (i * L) / n;
    while (k < far.length - 1 && far[k] < s) k++;
    const t = (s - far[k - 1]) / (far[k] - far[k - 1] || 1);
    out.push([src[k - 1][0] + (src[k][0] - src[k - 1][0]) * t, src[k - 1][1] + (src[k][1] - src[k - 1][1]) * t]);
  }
  return out;
}

/** The radius of the bend at every point, over `d` points either way (+: turning left as it goes, seen from above). */
export function radii(pts, closed, d = 3) {
  const n = pts.length;
  const at = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  return pts.map((p, i) => {
    const [a, b] = [at(i - d), at(i + d)];
    const cross = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]);
    const l = Math.hypot(p[0] - a[0], p[1] - a[1]) * Math.hypot(b[0] - p[0], b[1] - p[1]) * Math.hypot(b[0] - a[0], b[1] - a[1]);
    return Math.abs(cross) < 1e-6 ? Infinity : -l / (2 * cross);
  });
}

/** The field track along the wood's north-east side, which the loop keeps off as it keeps off a trunk. */
const FIELD_TRACK = [[-332, -137], [-326, -128], [-313, -119.5], [-305, -113.5], [-298, -106], [-294, -96], [-289, -84], [-285, -70], [-278, -52], [-270, -35]];

export function trunksOf() {
  const shell = json('web/src/data/house_shell.json');
  const village = json('web/src/data/village.json');
  return [...shell.surroundings.trees, ...village.trees].map((t) => [t.x, t.z]).filter(([x, z]) => x > -450 && x < -230 && z > -160 && z < 70).concat(even(FIELD_TRACK, 1, false));
}

/**
 * The two timed routes on it (web/shared/routes.json), by metres along the loop from the gate: one ring by each bend, so
 * that no bend can be cut. The mountain bikes' has none where their own line runs beside the loop (171 to 297 m): that
 * is the faster way. `splits`: the points (from 0) that tell your time so far.
 */
const TIMED = {
  mtb: { at: [40, 82, 130, 162, 300, 340, 378, 430, 446, 492, 520, 548, 592, 616], splits: [3, 6, 11], colour: '#ffab40' },
  quad: { at: [40, 82, 130, 162, 190, 232, 262, 300, 340, 378, 430, 446, 492, 520, 548, 592, 616], splits: [3, 9, 14], colour: '#e040fb' },
};
function routes(main) {
  const file = join(root, 'web/shared/routes.json');
  const text = readFileSync(file, 'utf8');
  const put = (s) => {
    const [a, b] = [main[Math.floor(s) % main.length], main[(Math.floor(s) + 1) % main.length]];
    return `[${[0, 1].map((k) => +(a[k] + (b[k] - a[k]) * (s % 1)).toFixed(1)).join(', ')}]`;
  };
  const rows = Object.entries(TIMED).map(([id, r]) => `    {
      "id": "${id}", "rev": 1, "by": "${id}", "radius": 4, "colour": "${r.colour}", "trail": true, "splits": [${r.splits.join(', ')}],
      "gate": ${put(0)},
      "checkpoints": [${r.at.map(put).join(', ')}]
    }`);
  const kept = text.slice(0, text.search(/,\n    \{\n      "id": "mtb"|\n  \]\n\}/));
  writeFileSync(file, `${kept},\n${rows.join(',\n')}\n  ]\n}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  const trunks = trunksOf();
  if (process.argv.includes('--tune')) {
    console.log(JSON.stringify(tune(GUIDE, { closed: true, trunks, clear: CLEAR + 0.2, bend: BEND + 1, apart: APART, tries: 24000, reach: 1.5 })));
    if (SIDE.length) console.log(JSON.stringify(tune(SIDE, { closed: false, trunks, clear: CLEAR_SIDE + 0.2, bend: BEND_SIDE + 0.5, apart: 0 })));
    process.exit();
  }
  const main = even(curve(GUIDE, true), 1, true);
  const side = SIDE.length ? even(curve(SIDE, false), 1, false) : [];
  const least = (pts) => Math.min(...pts.map((p) => Math.min(...trunks.map((t) => Math.hypot(t[0] - p[0], t[1] - p[1])))));
  const tight = (pts, closed) => Math.min(...radii(pts, closed).map(Math.abs));
  let gap = Infinity;
  main.forEach((p, i) => main.forEach((q, j) => { const g = Math.min((j - i + main.length) % main.length, (i - j + main.length) % main.length); if (g > 26) gap = Math.min(gap, Math.hypot(p[0] - q[0], p[1] - q[1])); }));
  console.log(`loop ${main.length} m, nearest trunk ${least(main).toFixed(2)} m, tightest bend ${tight(main, true).toFixed(1)} m, stretches ${gap.toFixed(1)} m apart`);
  if (side.length) console.log(`side line ${side.length - 1} m, nearest trunk ${least(side).toFixed(2)} m, tightest bend ${tight(side, false).toFixed(1)} m`);
  const climb = even(curve(CLIMB, false), 1, false);
  const back = even(curve(BACK, false), 1, false);
  for (const [name, line] of [['boardwalk', climb], ['way back', back]]) console.log(`${name} ${line.length - 1} m, nearest trunk ${least(line).toFixed(2)} m, tightest bend ${tight(line, false).toFixed(1)} m`);
  const terrain = makeTerrain(json('web/shared/terrain.json'));
  const a = (RUN.deg * Math.PI) / 180;
  const run = { x: RUN.x, z: RUN.z, dx: +Math.sin(a).toFixed(6), dz: +(-Math.cos(a)).toFixed(6), foot: +(terrain.bare(...climb[0]) + DECK_H).toFixed(3) };
  const cm = (pts) => pts.map(([x, z]) => `${Math.round(x * 100)},${Math.round(z * 100)}`).join(' ');
  if (!process.argv.includes('--check')) {
    routes(main);
    writeFileSync(join(root, 'web/shared/trailLine.mjs'), `// Made by tools/trail_line.mjs: a point every metre of the track in the woods, x,z in whole centimetres.\nexport const LOOP =\n  '${cm(main)}';\nexport const SIDE =\n  '${cm(side)}';\n/** The way back from the big ramp to the start; the boardwalk up to it; its run (bigRamp.mjs): where it begins, its way, and how high the boardwalk's foot lies. */\nexport const BACK =\n  '${cm(back)}';\nexport const CLIMB =\n  '${cm(climb)}';\nexport const RUN = { x: ${run.x}, z: ${run.z}, dx: ${run.dx}, dz: ${run.dz}, foot: ${run.foot} };\n`);
  }
}
