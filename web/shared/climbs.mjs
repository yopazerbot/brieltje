// The ways the zombies climb (Yoshi, 25 Dec 2026: "Make sure the zombies also climb up on the roofs"): up a ladder or iron
// rungs hand over hand, up over a gutter or a roof's edge, over crates, across a rope bridge. shared/climbs.json has them per
// place (tools/roofwalk.mjs). A way is a line gone along in time: the horde moves a zombie on it (shared/zombies.mjs), on
// the server or on the page of whoever plays alone, and every page works out from where a zombie is which way it is on and
// what its body does there (src/world/climbers.ts). So a zombie's entry in a message carries nothing new for it.
//
// A way's spec: { id, kind, a, b, e?, line?, rung?, first?, made?, big? }. `a` where one stands at its foot, `b` at its head
// ([x, y, z], feet); `e` the edge hauled over; `line` the feet's line on a ladder or a bridge; `rung` m between two rungs,
// `first` m the first is up, `made` 'wood' or 'steel'; `big`: the big ones fit on it too.
// Kinds: 'ladder' and 'rungs' (a head to climb over), 'gutter' (an edge higher than one reaches from the ground or just
// that: up by the wall, hands over the edge a while, up), 'hop' (a lower one), 'bridge'. And 'rope': one a player crosses
// and the horde doesn't (they go down and round).

export const CLIMB = {
  /** m/s: up and down hand over hand, over a bridge, and the steps to and from the foot */
  pace: 0.85,
  walk: 1.05,
  near: 1.1,
  /** m the feet hang under the edge with the hands over it */
  hang: 2.05,
  /** s the hands lie over the edge, heard and seen, before the rest comes: over an edge as high as one reaches, and over a low one */
  hold: 1.5,
  brief: 0.35,
  /** m: an edge lower than this is a low one */
  low: 1.35,
  /** s up over the edge, and down backwards over it */
  haul: 0.95,
  lower: 0.7,
  /** s to find their feet after a drop */
  land: 0.45,
  /** m the body is out from the edge or the rungs */
  out: 0.2,
  /** m between two on one way: a body with its arms up, and on a bridge */
  gap: 1.95,
  gapBridge: 1.3,
};

const GRAVITY = 9.81;
const far = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
const flat = (p, q) => Math.hypot(q[0] - p[0], q[2] - p[2]);
const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
/** The way a body looks going from p to q (the horde's yaw: sin is x, cos is z) */
const heading = (p, q) => Math.atan2(q[0] - p[0], q[2] - p[2]);

/** The players' own ways over the roofs round the church square (shared/roofways.json) as the horde climbs them. */
export function wayClimbs(data) {
  const out = [];
  for (const l of data.ladders) {
    const [fx, fy, fz] = l.foot, [ix, iz] = l.in;
    const at = (up, off) => [fx + ix * (l.slant * up - off), fy + up, fz + iz * (l.slant * up - off)];
    // The feet's line to where the hands reach over its head; from there up over the edge onto what it leads to.
    out.push({ id: l.id, kind: l.slant ? 'ladder' : 'rungs', a: at(0, 0.62), b: l.exit, e: [fx + ix * l.slant * l.rise, l.top, fz + iz * l.slant * l.rise], line: [at(0, 0.3), at(Math.max(0.4, l.rise - 1.25), 0.3)], rung: l.rung, first: l.made === 'wood' ? 0.857 * l.rung : l.slant ? l.rung : 0.4, made: l.made });
  }
  for (const l of data.ledges) {
    const ex = (l.a[0] + l.b[0]) / 2, ez = (l.a[2] + l.b[2]) / 2, [ix, iz] = l.in;
    out.push({ id: l.id, kind: 'gutter', a: [ex - ix * 0.42, l.feet, ez - iz * 0.42], b: [ex + ix * l.go, l.floor, ez + iz * l.go], e: [ex, l.a[1], ez] });
  }
  for (const r of data.ropes) {
    const length = flat(r.a, r.b), way = [(r.b[0] - r.a[0]) / length, (r.b[2] - r.a[2]) / length];
    const bump = (t) => 4 * t * (1 - t);
    // As roofs/rope.ts WayRope.under: the height someone's feet have on it.
    const n = Math.max(8, Math.round(length / 1.5)), line = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      line.push([r.a[0] + way[0] * length * t, r.a[1] + (r.b[1] - r.a[1]) * t - r.sag * bump(t) * 0.55 - r.dip * bump(t), r.a[2] + way[1] * length * t]);
    }
    const end = (p, deck, s) => [p[0] + way[0] * s, deck, p[2] + way[1] * s];
    out.push({ id: r.id, kind: r.kind === 'bridge' ? 'bridge' : 'rope', a: end(r.a, r.decks[0], -0.5), b: end(r.b, r.decks[1], 0.5), line });
  }
  for (const c of data.cables) out.push({ id: c.id, kind: 'rope', a: [c.a[0], c.deck, c.a[2]], b: [c.b[0], c.ground, c.b[2]], line: [[c.a[0], c.deck, c.a[2]], [c.b[0], c.ground, c.b[2]]] });
  return out;
}

/**
 * A spec's way up (`up`) or down as legs in time: { time, legs: [{ phase, t, p, q, yaw }] }, each `t` s from p to q.
 * Phases: 'go' and 'off' (on their feet at either end), 'climb' (hand over hand), 'hang' (hands over the edge), 'haul' (up
 * over it), 'lower' (backwards down over it), 'drop', 'land', 'cross' (a bridge).
 */
export function courseOf(c, up) {
  const legs = [];
  let at = up ? c.a : c.b;
  const leg = (phase, q, t, yaw) => {
    if (t > 1e-3) legs.push({ phase, t, p: at, q, yaw });
    at = q;
  };
  if (c.kind === 'bridge') {
    const line = up ? c.line : [...c.line].reverse(), to = up ? c.b : c.a;
    const yaw = heading(line[0], line[line.length - 1]);
    for (const p of [...line, to]) leg('cross', p, far(at, p) / CLIMB.walk, yaw);
  } else {
    const { a, b, e } = c;
    // Out from the wall: from the edge to the foot.
    const d = flat(e, a) || 1, ox = (a[0] - e[0]) / d, oz = (a[2] - e[2]) / d;
    const wall = heading(a, e), rise = e[1] - a[1];
    const hung = [e[0] + ox * CLIMB.out, Math.max(a[1], e[1] - CLIMB.hang), e[2] + oz * CLIMB.out];
    const [first, last] = c.line ?? [[hung[0], a[1], hung[2]], hung];
    const lip = [e[0] - ox * 0.12, Math.max(e[1], b[1] - 0.4), e[2] - oz * 0.12];
    if (up) {
      leg('go', first, flat(a, first) / CLIMB.near, wall);
      leg('climb', last, far(first, last) / CLIMB.pace, wall);
      if (!c.line) leg('hang', last, rise > CLIMB.low ? CLIMB.hold : CLIMB.brief, wall);
      leg('haul', b, CLIMB.haul * Math.min(1, 0.45 + (b[1] - last[1]) * 0.27), wall);
    } else {
      leg('off', lip, flat(b, lip) / CLIMB.near, heading(b, a));
      leg('lower', last, CLIMB.lower * Math.min(1, 0.4 + (lip[1] - last[1]) * 0.3), wall);
      if (c.line) leg('climb', first, far(last, first) / CLIMB.pace, wall);
      else {
        leg('drop', first, Math.sqrt((2 * Math.max(0, last[1] - a[1])) / GRAVITY), wall);
        if (last[1] - a[1] > 0.6) leg('land', first, CLIMB.land, wall);
      }
      leg('off', a, flat(first, a) / CLIMB.near, wall + Math.PI);
    }
  }
  return { time: legs.reduce((s, l) => s + l.t, 0), legs };
}

/** s from its foot to its head. */
export const climbTime = (c) => courseOf(c, true).time;

/** Where a body is `t` s along a course, into `out`: { x, y, z, yaw, phase, k (0 to 1 of that leg) }. */
export function onCourse(course, t, out) {
  let left = Math.max(0, t);
  const { legs } = course;
  for (let i = 0; i < legs.length; i++) {
    const l = legs[i];
    if (left > l.t && i < legs.length - 1) {
      left -= l.t;
      continue;
    }
    const k = Math.min(1, left / l.t);
    // Up first and then in over the edge; the other way round on the way down.
    let h = k, v = k;
    if (l.phase === 'haul') [h, v] = [ease((k - 0.42) / 0.58), ease(k / 0.72)];
    else if (l.phase === 'lower') [h, v] = [ease(k / 0.45), ease((k - 0.12) / 0.88)];
    else if (l.phase === 'drop') [h, v] = [k, k * k];
    out.x = l.p[0] + (l.q[0] - l.p[0]) * h;
    out.y = l.p[1] + (l.q[1] - l.p[1]) * v;
    out.z = l.p[2] + (l.q[2] - l.p[2]) * h;
    out.yaw = l.yaw;
    out.phase = l.phase;
    out.k = k;
    return out;
  }
  return out;
}

/** The point of a way's line nearest (x, y, z): how far off it is (m), for a player on a ladder, a bridge or a rope. */
export function offLine(c, x, y, z) {
  const line = c.line;
  if (!line) return Infinity;
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [p, q] = [line[i], line[i + 1]];
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
    const t = Math.max(0, Math.min(1, ((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / l2));
    best = Math.min(best, Math.hypot(p[0] + d[0] * t - x, p[1] + d[1] * t - y, p[2] + d[2] * t - z));
  }
  return best;
}
