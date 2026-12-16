// The village's everyday cars as cars you can take (world/traffic.ts draws them, server/streetCars.mjs decides): the ones
// parked along the streets and on the drives, and the ones driving round. One someone takes becomes a car of the game like
// a spawned Tesla (shared/car.json), with a kind made of its model and its paint ('hatch-1f3555'); left alone for a while
// it is back where it was. The timetable the traffic drives by is here too, so that the server knows where a car may be.

/** Each model: its size (tools/traffic_cars.py writes the same into traffic.glb), top speed (m/s), how it pulls away (m/s2). */
export const STREET_KINDS = {
  hatch: { name: 'the hatchback', length: 4.25, width: 1.79, height: 1.46, maxSpeed: 47, accel: 3.6 },
  estate: { name: 'the estate car', length: 4.69, width: 1.83, height: 1.47, maxSpeed: 52, accel: 3.9 },
  van: { name: 'the van', length: 5.53, width: 2, height: 2.5, maxSpeed: 42, accel: 2.6 },
};
/** In the order of roads.json's parked cars, and their paints. */
export const STREET_ORDER = ['hatch', 'estate', 'van'];
export const STREET_PAINTS = ['#2b2d31', '#e8e9eb', '#8b8f94', '#4a4e54', '#1f3555', '#b5b8bc', '#7b1d1d', '#2f3d33', '#5b6470', '#eceeef'];

export const STREET = {
  /** Taken and not yet back, at most */
  max: 24,
  /** m from a driving car's outline within which you can stop it and pull its driver out; its speed at most (m/s) */
  jackReach: 2.6,
  jackSpeed: 7,
  /** How hard the driver brakes when you do (m/s2) */
  jackBrake: 7,
  /** ms: running to the door (m/s beside it), the door, the driver out, you in. */
  runSpeed: 5,
  open: 350,
  pull: 950,
  getIn: 750,
  /** Left empty: back after this long (ms) with nobody within `clear` m; parked on its own spot, sooner. */
  idle: 60_000,
  home: 8_000,
  clear: 45,
  /** Left empty this long it goes back unless somebody stands right by it (m) */
  late: 240_000,
  by: 8,
  /** Left where the traffic drives: back after this long (ms) with nobody within `laneClear` m, after twice that unless somebody is right by it */
  lane: 45_000,
  laneClear: 25,
};

/** A parked car (n of roads.json's list) or one of the traffic (n counted through its routes): its id as a car of the game. */
export const streetId = (what, n) => `${what === 'parked' ? 'sp' : 'st'}${n}`;
export function streetOf(id) {
  const m = typeof id === 'string' ? /^s([pt])(0|[1-9]\d{0,3})$/.exec(id) : null;
  return m ? { what: m[1] === 'p' ? 'parked' : 'traffic', n: Number(m[2]) } : null;
}

export const streetKind = (model, paint) => `${model}-${paint.slice(1).toLowerCase()}`;
/** A street car's size, speeds and paint from its kind; null for any other kind. */
export function streetSpec(kind) {
  const m = typeof kind === 'string' ? /^(hatch|estate|van)-([0-9a-f]{6})$/.exec(kind) : null;
  if (!m) return null;
  const k = STREET_KINDS[m[1]];
  return { ...k, model: `proc:street-${m[1]}`, paint: `#${m[2]}`, metal: 0.5, reverseSpeed: 6 };
}

/**
 * Whether a taken car left empty for `left` ms goes back: the nearest player `d` m away, `there`: it stands on its own
 * parking place, `lane`: it stands where the traffic drives (pushed or left there: sooner, so the road is never shut for long).
 */
export function goesBack(left, d, there, lane = false) {
  if (left < STREET.home) return false;
  if (there) return d > 3;
  if (lane && ((left > STREET.lane && d > STREET.laneClear) || (left > 2 * STREET.lane && d > STREET.by))) return true;
  return (left > STREET.idle && d > STREET.clear) || (left > STREET.late && d > STREET.by);
}

// ------------------------------------------------------------------ the traffic's timetable

const ACCEL = 1.5; // m/s2, a calm driver
const DECEL = 2.2; // m/s2 for bends and junctions on the timetable

/** The leg's timetable: the fastest it may go at each point, braking ahead of bends in time. */
export function makeLeg(p, kmh, loop) {
  const n = kmh.length + (loop ? 1 : 0);
  const x = new Float64Array(n);
  const z = new Float64Array(n);
  const cap = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const k = i % kmh.length;
    x[i] = p[k * 2];
    z[i] = p[k * 2 + 1];
    cap[i] = kmh[k] / 3.6;
  }
  const s = new Float64Array(n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
  const v = Float64Array.from(cap);
  for (let round = 0; round < (loop ? 2 : 1); round++) {
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * ACCEL * (s[i] - s[i - 1])));
    if (loop) v[0] = v[n - 1] = Math.min(v[0], v[n - 1]);
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * DECEL * (s[i + 1] - s[i])));
    if (loop) v[0] = v[n - 1] = Math.min(v[0], v[n - 1]);
  }
  const t = new Float64Array(n);
  for (let i = 1; i < n; i++) t[i] = t[i - 1] + (2 * (s[i] - s[i - 1])) / Math.max(0.5, v[i - 1] + v[i]);
  return { x, z, s, v, t, loop, length: s[n - 1], time: t[n - 1] };
}

/** The index of the last entry of a sorted array at or below `value`. */
export function below(a, value) {
  let lo = 0;
  let hi = a.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (a[mid] <= value) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Where on a leg a point `s` metres along lies. */
export function pointAt(leg, s, out) {
  if (leg.loop) s = ((s % leg.length) + leg.length) % leg.length;
  else s = Math.min(Math.max(s, 0), leg.length);
  const i = below(leg.s, s);
  const f = (s - leg.s[i]) / Math.max(1e-6, leg.s[i + 1] - leg.s[i]);
  out.x = leg.x[i] + (leg.x[i + 1] - leg.x[i]) * f;
  out.z = leg.z[i] + (leg.z[i + 1] - leg.z[i]) * f;
  return out;
}

/** The timetable's speed `s` metres along a leg. */
export function speedAt(leg, s) {
  if (leg.loop) s = ((s % leg.length) + leg.length) % leg.length;
  const i = below(leg.s, Math.min(Math.max(s, 0), leg.length));
  const f = (s - leg.s[i]) / Math.max(1e-6, leg.s[i + 1] - leg.s[i]);
  return leg.v[i] + (leg.v[i + 1] - leg.v[i]) * Math.min(1, Math.max(0, f));
}

/** Whether (x, z) lies within `d` m of where one of `routes` drives. */
export function onRoute(routes, x, z, d = 2.4) {
  for (const { legs } of routes) {
    for (const leg of legs) {
      for (let i = 1; i < leg.x.length; i++) {
        const ax = leg.x[i - 1], az = leg.z[i - 1], dx = leg.x[i] - ax, dz = leg.z[i] - az;
        if (Math.min(Math.abs(x - ax), Math.abs(x - leg.x[i])) > d + Math.abs(dx) || Math.min(Math.abs(z - az), Math.abs(z - leg.z[i])) > d + Math.abs(dz)) continue;
        const f = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(ax + dx * f - x, az + dz * f - z) < d) return true;
      }
    }
  }
  return false;
}

/** A route of roads.json with its legs' timetables. */
export function makeRoute(r) {
  const legs = r.legs.map((l) => makeLeg(l.p, l.v, r.loop));
  return { legs, gap: r.gap, period: legs.reduce((a, l) => a + l.time + r.gap, 0) };
}

/** Where a car's route has it at `now` (s on the shared clock): the leg and how far along, its speed; null between legs. */
export function scheduled(route, phase, now) {
  let t = (((now + phase * route.period) % route.period) + route.period) % route.period;
  for (let k = 0; k < route.legs.length; k++) {
    const leg = route.legs[k];
    if (t < leg.time) {
      const i = below(leg.t, t);
      const f = (t - leg.t[i]) / Math.max(1e-6, leg.t[i + 1] - leg.t[i]);
      return { leg: k, s: leg.s[i] + (leg.s[i + 1] - leg.s[i]) * f, v: leg.v[i] + (leg.v[i + 1] - leg.v[i]) * f };
    }
    t -= leg.time;
    if (t < route.gap) return null;
    t -= route.gap;
  }
  return null;
}

/** Where `s` metres along a leg a car stands and which way it faces, as world/traffic.ts draws it. */
export function poseAt(leg, s) {
  const a = pointAt(leg, s - 1.6, { x: 0, z: 0 });
  const b = pointAt(leg, s + 1.6, { x: 0, z: 0 });
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) };
}

/**
 * Whether a car of the traffic can be `s` metres along leg `leg` at `now`: on its timetable or behind it (it waits for who
 * stands in its way and catches up, world/traffic.ts), never more than a few metres ahead.
 */
export function mayBe(route, phase, now, leg, s) {
  if (!Number.isInteger(leg) || !route.legs[leg] || !Number.isFinite(s)) return false;
  const l = route.legs[leg];
  if (s < 0 || s > l.length) return false;
  const plan = scheduled(route, phase, now);
  if (!plan || plan.leg !== leg) return false;
  let behind = plan.s - s;
  if (l.loop) behind = ((((behind + 15) % l.length) + l.length) % l.length) - 15;
  return behind >= -15 && behind <= 420;
}

/** How a hijack goes, from the car's speed (m/s) and how far you are from its driver's door (m): when each part ends (ms). */
export function jackTimes(v, door) {
  const stop = Math.round(Math.max((Math.max(0, v) / STREET.jackBrake) * 1000, (Math.min(8, door) / STREET.runSpeed) * 1000, 250));
  const open = stop + STREET.open;
  const out = open + STREET.pull;
  return { stop, open, out, in: out + STREET.getIn };
}

/** How far a car at `v` m/s still rolls when its driver brakes hard (m). */
export const jackRoll = (v) => (Math.max(0, v) * Math.max(0, v)) / (2 * STREET.jackBrake);
