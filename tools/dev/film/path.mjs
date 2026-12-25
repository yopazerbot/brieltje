// The camera's way through a shot, as data: a few points with what is looked at from each, a lens, and how it starts and
// stops. Plain sums, no browser and no three.js: tools/dev/film/film.mjs uses it to look a way over before anything is
// drawn, and the page (stage.mjs) to hold the camera. Tests: film.test.mjs.
//
//   keys      [{ at: [x, y, z], look: [x, y, z] (or yaw, pitch in radians), lens: 35 (mm), roll: 0 (degrees), focus: 3 (m), t: 2 (s) }]
//             A key without a lens, a roll or a focus keeps the one before it. With `t` on some keys the camera is there at
//             that second; without, it keeps one pace all the way (a turn counts as a way too, so it slows where it turns).
//   seconds   how long the shot is
//   ease      [in, out]: the part of the shot in which it sets off and comes to rest (0: it is under way already, as a shot
//             that is cut on both sides should be; 0.3 is a dolly that starts and stops)
//   soft      seconds over which every change of pace or of direction is spread (0.35)
//   sway      metres a hand would let it drift (0: on rails; 0.01 is a calm hand)

const RATE = 240; // how often a second the way is worked out
const TURN = 1.6; // metres of way that one radian of turning counts for
const TAU = Math.PI * 2;

/** Upright angle of view (degrees) of a lens of `mm` on a picture of w by h: 36 mm of film along its longer side. */
export function fovOf(mm, w, h) {
  const long = 2 * Math.atan(18 / mm);
  return ((h >= w ? long : 2 * Math.atan((Math.tan(long / 2) * h) / w)) * 180) / Math.PI;
}

/** The yaw and pitch (radians) from one point to another: yaw 0 looks along -z, as the game's camera does. */
export function aim(from, to) {
  const x = to[0] - from[0], y = to[1] - from[1], z = to[2] - from[2];
  return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) };
}

/** A curve through `points` at rising `knots` whose bend changes evenly (a natural cubic spline), for every number of a point. */
export function curve(knots, points) {
  const n = knots.length, size = points[0].length;
  if (n === 1) return () => [...points[0]];
  const h = Array.from({ length: n - 1 }, (_, i) => knots[i + 1] - knots[i]);
  const bend = points.map(() => new Array(size).fill(0));
  for (let c = 0; c < size && n > 2; c++) {
    const diag = [], right = [];
    for (let i = 1; i < n - 1; i++) {
      const slope = (points[i + 1][c] - points[i][c]) / h[i] - (points[i][c] - points[i - 1][c]) / h[i - 1];
      const w = i > 1 ? h[i - 1] / diag[i - 2] : 0;
      diag.push(2 * (h[i - 1] + h[i]) - (i > 1 ? w * h[i - 1] : 0));
      right.push(6 * slope - (i > 1 ? w * right[i - 2] : 0));
    }
    for (let i = n - 2; i > 0; i--) bend[i][c] = (right[i - 1] - (i < n - 2 ? h[i] * bend[i + 1][c] : 0)) / diag[i - 1];
  }
  return (u) => {
    let i = 0;
    while (i < n - 2 && u > knots[i + 1]) i++;
    const a = (knots[i + 1] - u) / h[i], b = 1 - a, k = (h[i] * h[i]) / 6;
    return points[i].map((p, c) => a * p + b * points[i + 1][c] + ((a * a * a - a) * bend[i][c] + (b * b * b - b) * bend[i + 1][c]) * k);
  };
}

/** A rising line through (xs, ys) that never swings back between two of them (Fritsch and Carlson). */
export function rising(xs, ys) {
  const n = xs.length;
  if (n === 1) return () => ys[0];
  const d = Array.from({ length: n - 1 }, (_, i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = xs.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = Math.min(1, Math.max(0, (x - xs[i]) / h)), q = t * t, c = q * t;
    return (2 * c - 3 * q + 1) * ys[i] + (c - 2 * q + t) * h * m[i] + (3 * q - 2 * c) * ys[i + 1] + (c - q) * h * m[i + 1];
  };
}

/** How far along (0 to 1) at every part k (0 to 1) of the shot, setting off over its first `a` and stopping over its last `b`. */
export function eased(a, b, steps = 2000) {
  const over = Math.max(1, a + b), up = a / over, down = b / over;
  const ramp = (x) => x * x * (3 - 2 * x);
  const pace = (k) => (up && k < up ? ramp(k / up) : 1) * (down && k > 1 - down ? ramp((1 - k) / down) : 1);
  const way = [0];
  for (let i = 1; i <= steps; i++) way.push(way[i - 1] + (pace((i - 1) / steps) + pace(i / steps)) / 2);
  return (k) => {
    const x = Math.min(1, Math.max(0, k)) * steps, i = Math.min(steps - 1, Math.floor(x));
    return (way[i] + (way[i + 1] - way[i]) * (x - i)) / way[steps];
  };
}

/** `rows` (one array of numbers a sample) spread over `by` samples to either side; past its ends the way goes on as it came in. */
function spread(rows, by) {
  if (by < 0.5) return rows;
  const reach = Math.ceil(by * 3), n = rows.length, last = n - 1;
  const part = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-(((i - reach) / by) ** 2) / 2));
  const whole = part.reduce((s, v) => s + v, 0);
  const row = (i, c) => {
    if (i < 0) return 2 * rows[0][c] - rows[Math.min(last, -i)][c];
    if (i > last) return 2 * rows[last][c] - rows[Math.max(0, 2 * last - i)][c];
    return rows[i][c];
  };
  return rows.map((r, i) => r.map((_, c) => {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += part[k + reach] * row(i + k, c);
    return sum / whole;
  }));
}

/** A slow drift between -1 and 1 that never comes round the same: a hand's. */
const drift = (t, a) => (Math.sin(t * 0.9 + a) + Math.sin(t * 1.57 + a * 2.3) * 0.6 + Math.sin(t * 2.71 + a * 4.1) * 0.25) / 1.85;

/**
 * The way of a shot: at(t) gives, `t` seconds in, { x, y, z, yaw, pitch, roll (radians), lens (mm), focus (m) }.
 * `seconds`: its length; `rows`: the samples it is made of, RATE a second.
 */
export function cameraWay({ keys, seconds, ease = [0, 0], soft = 0.35, sway = 0 }) {
  if (!keys?.length) throw new Error('a shot needs at least one key: { at, look }');
  let lens = 35, roll = 0;
  const all = keys.map((k) => {
    if (!Array.isArray(k.at) || k.at.length !== 3) throw new Error(`a key's at is [x, y, z], not ${JSON.stringify(k.at)}`);
    if (k.lens) lens = k.lens;
    if (k.roll !== undefined) roll = k.roll;
    const look = k.look ?? [k.at[0] - Math.sin(k.yaw ?? 0) * Math.cos(k.pitch ?? 0) * 6, k.at[1] + Math.sin(k.pitch ?? 0) * 6, k.at[2] - Math.cos(k.yaw ?? 0) * Math.cos(k.pitch ?? 0) * 6];
    return { at: k.at, look, lens, roll, focus: k.focus ?? Math.hypot(look[0] - k.at[0], look[1] - k.at[1], look[2] - k.at[2]), t: k.t };
  });
  const numbers = (k) => [...k.at, ...k.look, 1 / k.lens, k.roll, Math.log(Math.max(0.05, k.focus))];
  // From key to key: the metres, and the turn as metres.
  const step = (a, b) => {
    const p = aim(a.at, a.look), q = aim(b.at, b.look);
    const turn = Math.hypot(Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw)), q.pitch - p.pitch);
    return Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]) + turn * TURN + 1e-3;
  };
  const knots = [0];
  for (let i = 1; i < all.length; i++) knots.push(knots[i - 1] + step(all[i - 1], all[i]));
  const along = curve(knots, all.map(numbers));
  const end = knots.at(-1);
  // The same measure along the curve itself, so the pace is even on it and not only from key to key.
  const FINE = Math.max(400, all.length * 120), us = [0], way = [0];
  const pose = (u) => {
    const v = along(u), at = v.slice(0, 3), look = v.slice(3, 6);
    return { at, look };
  };
  if (all.length > 1) {
    for (let i = 1, was = pose(0); i <= FINE; i++) {
      const u = (end * i) / FINE, now = pose(u);
      us.push(u);
      way.push(way[i - 1] + step(was, now) - 1e-3 + 1e-9);
      was = now;
    }
  }
  const total = way.at(-1) || 1;
  const uAt = all.length > 1 ? rising(way, us) : () => 0;
  const go = eased(ease[0], ease[1]);
  let placed = null;
  if (all.length > 1 && all.some((k) => k.t !== undefined)) {
    const wayAt = rising(us, way), ts = [], ws = [];
    all.forEach((k, i) => {
      const t = k.t ?? (i === 0 ? 0 : i === all.length - 1 ? seconds : null);
      if (t === null) return;
      if (ts.length && t <= ts.at(-1)) throw new Error(`the keys' t must rise: ${t} after ${ts.at(-1)}`);
      ts.push(t);
      ws.push(wayAt(knots[i]));
    });
    placed = rising(ts, ws);
  }
  const n = Math.max(2, Math.round(seconds * RATE) + 1);
  let yaw = null;
  let rows = Array.from({ length: n }, (_, i) => {
    const k = i / (n - 1);
    const u = placed ? uAt(placed(k * seconds)) : uAt(go(k) * total);
    const v = along(u), a = aim(v, v.slice(3, 6));
    if (yaw !== null) a.yaw = yaw + Math.atan2(Math.sin(a.yaw - yaw), Math.cos(a.yaw - yaw)); // no leap from half a turn left to half a turn right
    yaw = a.yaw;
    return [v[0], v[1], v[2], a.yaw, a.pitch, v[7], v[6], v[8]];
  });
  rows = spread(rows, all.length > 1 ? soft * RATE * 0.5 : 0);
  const at = (t) => {
    const x = Math.min(n - 1, Math.max(0, (t / seconds) * (n - 1))), i = Math.min(n - 2, Math.floor(x)), f = x - i;
    const [p, q, r, s] = [rows[Math.max(0, i - 1)], rows[i], rows[i + 1], rows[Math.min(n - 1, i + 2)]];
    const v = q.map((_, c) => q[c] + 0.5 * f * (r[c] - p[c] + f * (2 * p[c] - 5 * q[c] + 4 * r[c] - s[c] + f * (3 * (q[c] - r[c]) + s[c] - p[c]))));
    const out = { x: v[0], y: v[1], z: v[2], yaw: v[3], pitch: v[4], roll: (v[5] * Math.PI) / 180, lens: 1 / v[6], focus: Math.exp(v[7]) };
    if (sway) {
      const side = drift(t, 1) * sway;
      out.x += Math.cos(out.yaw) * side;
      out.z -= Math.sin(out.yaw) * side;
      out.y += drift(t, 5) * sway * 0.7;
      out.yaw += drift(t, 9) * sway * 0.25;
      out.pitch += drift(t, 13) * sway * 0.2;
      out.roll += drift(t, 17) * sway * 0.12;
    }
    return out;
  };
  return { seconds, at, rows, rate: RATE };
}

/** What a calm shot stays under: metres a second, degrees a second, and how fast either may change (a second). */
export const CALM = { speed: 1.6, gain: 1.6, turn: 26, turnGain: 34 };

/**
 * How a way moves: its highest speed (m/s), turn (degrees/s) and how fast these change, and the moments over `limits`:
 * [{ what, t, value, limit }], one for each thing that is too much (its worst moment).
 */
export function motion(way, limits = CALM) {
  const dt = 1 / 60, n = Math.max(3, Math.round(way.seconds / dt)), deg = 180 / Math.PI;
  const most = { speed: [0, 0], gain: [0, 0], turn: [0, 0], turnGain: [0, 0] };
  const see = (what, value, t) => {
    if (value > most[what][0]) most[what] = [value, t];
  };
  let was = null;
  for (let i = 0; i < n; i++) {
    const a = way.at(i * dt), b = way.at((i + 1) * dt), t = i * dt;
    const level = Math.cos((a.pitch + b.pitch) / 2);
    const v = [(b.x - a.x) / dt, (b.y - a.y) / dt, (b.z - a.z) / dt], w = [((b.yaw - a.yaw) / dt) * deg * level, ((b.pitch - a.pitch) / dt) * deg];
    see('speed', Math.hypot(...v), t);
    see('turn', Math.hypot(...w), t);
    if (was) {
      see('gain', Math.hypot(...v.map((x, c) => x - was.v[c])) / dt, t);
      see('turnGain', Math.hypot(...w.map((x, c) => x - was.w[c])) / dt, t);
    }
    was = { v, w };
  }
  const trouble = [];
  for (const [what, [value, t]] of Object.entries(most)) if (value > (limits[what] ?? Infinity)) trouble.push({ what, t: +t.toFixed(2), value: +value.toFixed(2), limit: limits[what] });
  return { ...Object.fromEntries(Object.entries(most).map(([k, [v]]) => [k, +v.toFixed(2)])), trouble };
}

/** A number that may change during a shot: 2, or [[0, 1], [2.5, 1], [4, 0.25]] (seconds, value), eased from one to the next. */
export function track(value, t) {
  if (!Array.isArray(value)) return value;
  if (t <= value[0][0]) return value[0][1];
  for (let i = 1; i < value.length; i++) {
    const [a, from] = value[i - 1], [b, to] = value[i];
    if (t < b) {
      const k = (t - a) / (b - a);
      return from + (to - from) * k * k * (3 - 2 * k);
    }
  }
  return value.at(-1)[1];
}

/** The moments of one picture: `n` of them spread over the part `shutter` of the `1 / fps` it stands for (0.5: half a turn of a film camera's shutter). */
export function moments(i, fps, n, shutter) {
  return Array.from({ length: n }, (_, k) => (i + (shutter * (k + 0.5)) / n) / fps);
}

/** The k-th of `n` places within a pixel (-0.5 to 0.5 both ways), evenly strewn: what the moments of a picture are drawn aside by. */
export function strewn(k) {
  const part = (i, b) => {
    let f = 1, r = 0;
    for (; i > 0; i = Math.floor(i / b)) r += (f /= b) * (i % b);
    return r;
  };
  return [part(k + 1, 2) - 0.5, part(k + 1, 3) - 0.5];
}

/** The k-th of `n` places on a lens of radius 1, evenly strewn, in an order that is even from the first few on. */
export function onLens(k, n) {
  let leap = Math.max(1, Math.round(n * 0.618));
  const shared = (a, b) => (b ? shared(b, a % b) : a);
  while (shared(leap, n) > 1) leap++;
  const i = (k * leap) % n; // the rings in turn, not from the middle outward
  const r = Math.sqrt((i + 0.5) / n), a = i * TAU * 0.381966;
  return [r * Math.cos(a), r * Math.sin(a)];
}
