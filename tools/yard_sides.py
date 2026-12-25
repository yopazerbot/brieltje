"""An outline drawn again with as few straight sides as still follow it: the steps for tools/tidy_yards.py.

The outline goes round corner by corner. Any run of sides may become one straight line that leaves as much ground on one
side as on the other; a run of steps may lie further from it than a side that is nearly straight already (LIMIT). Of all
the ways to divide the outline in such runs the cheapest is taken, where a corner costs CORNER and a line what it lies off
the old sides. Two lines meet where they cross, near the old corner and never in a point.
"""
import math

from shapely.geometry import LineString, Point, Polygon

CORNER = 6.0  # what a corner costs, in m3: for a line it is the distance to the old sides, squared, along their length
ALONG = 2.5  # and what a line gets off that runs on along the longest side of its run
LIMIT = {0: 0.2, 1: 0.6, 2: 1.0, 3: 1.7, 4: 2.0}  # m a line may lie from the old corners, by the turns to and fro in the run
STEPS, BUMP = 2.3, 1.5  # m: and from five turns on, and for a run that turns the same way twice (a bump, a notch)
RUN = 18  # sides one line stands for at most
REACH = 4.0  # m the corner between two lines may lie from the old one
SHARP = (60, 66, 78)  # degrees: no new corner sharper than the first; dearer than others below the second and the third
AT_WALL = 55  # degrees: the first of them for a corner at a wall or the street
SIDE = 0.4  # m: no new side shorter
WAYS = 4  # so many ways to reach a corner are followed on


def turning(r):
    """Twice the area, with a sign: which way round the outline goes."""
    return sum(x * r[(i + 1) % len(r)][1] - z * r[(i + 1) % len(r)][0] for i, (x, z) in enumerate(r))


def cm(p):
    return [round(p[0], 2), round(p[1], 2)]


def unit(a, b):
    d = math.dist(a, b) or 1
    return (b[0] - a[0]) / d, (b[1] - a[1]) / d


def bends(r):
    """Degrees the outline turns at each corner, more than 0 where it bends round its own ground."""
    way, out = math.copysign(1, turning(r)), []
    for k in range(len(r)):
        u, v = unit(r[k - 1], r[k]), unit(r[k], r[(k + 1) % len(r)])
        out.append(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * way)
    return out


def level(path, u):
    """The line of direction u with as much ground on one side of the path as on the other: where it lies along its
    normal, how far a corner is from it at most, and what it costs. None: the path turns back."""
    along = [p[0] * u[0] + p[1] * u[1] for p in path]
    beside = [p[1] * u[0] - p[0] * u[1] for p in path]
    sides = [math.dist(a, b) for a, b in zip(path, path[1:])]
    long = along[-1] - along[0]
    if long < 0.35 * sum(sides):
        return None
    y = sum((beside[k] + beside[k + 1]) / 2 * (along[k + 1] - along[k]) for k in range(len(sides))) / long
    d = [q - y for q in beside]
    return y, max(map(abs, d)), sum(s * (d[k] ** 2 + d[k] * d[k + 1] + d[k + 1] ** 2) / 3 for k, s in enumerate(sides))


def axis(path, sides):
    """The direction the path has as a whole."""
    whole = sum(sides)
    cx, cz = (sum(s * (a[k] + b[k]) / 2 for s, a, b in zip(sides, path, path[1:])) / whole for k in (0, 1))
    xx = zz = xz = 0
    for s, a, b in zip(sides, path, path[1:]):
        (px, pz), (qx, qz) = (a[0] - cx, a[1] - cz), (b[0] - cx, b[1] - cz)
        xx += s * (px * px + px * qx + qx * qx) / 3
        zz += s * (pz * pz + pz * qz + qz * qz) / 3
        xz += s * (2 * px * pz + 2 * qx * qz + px * qz + pz * qx) / 6
    t = math.atan2(2 * xz, xx - zz) / 2
    u = (math.cos(t), math.sin(t))
    back = (path[-1][0] - path[0][0]) * u[0] + (path[-1][1] - path[0][1]) * u[1] < 0
    return (-u[0], -u[1]) if back else u


def lines(path, turns):
    """The straight lines that may stand for a path: [(cost, a point on it, its direction)]. `turns`: at the corners inside it."""
    if len(path) == 2:
        return [(0.0, path[0], unit(*path))]
    real = [t for t in turns if abs(t) > 20]
    steps = all(a * b < 0 for a, b in zip(real, real[1:]))
    most = LIMIT.get(len(real), STEPS) if steps else BUMP
    sides = [math.dist(a, b) for a, b in zip(path, path[1:])]
    k = max(range(len(sides)), key=sides.__getitem__)
    out = []
    # Its own direction, or that of its longest side: the better one when that lies along a wall already.
    for u, more in ((axis(path, sides), 0.0), (unit(path[k], path[k + 1]), -ALONG if sides[k] > 0.4 * sum(sides) else 0.0)):
        got = level(path, u)
        if got and got[1] <= most:
            y, _, cost = got
            out.append((cost / (2.5 if steps and len(real) > 3 else 1) + more, (-u[1] * y, u[0] * y), u))
    return out


def runs(ring, held):
    """For each side the runs that start with it: [(sides, cost, a point, a direction)]. `held[k]`: side k keeps its line."""
    n, turn = len(ring), bends(ring)
    out = []
    for i in range(n):
        mine = []
        for m in range(1, min(RUN, n - 2) + 1):
            if m > 1 and (held[(i + m - 1) % n] or held[i]):
                break
            mine += [(m, cost + CORNER, p, u) for cost, p, u in lines([ring[(i + k) % n] for k in range(m + 1)], [turn[(i + k) % n] for k in range(1, m)])]
        out.append(mine)
    return out


def cross(p, u, q, v):
    """Where two lines meet, or None when they run the same way."""
    d = u[0] * v[1] - u[1] * v[0]
    if abs(d) < math.sin(math.radians(10)):
        return None
    t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / d
    return p[0] + u[0] * t, p[1] + u[1] * t


def off(p, q, u):
    """m from p to the line through q."""
    return abs((p[0] - q[0]) * u[1] - (p[1] - q[1]) * u[0])


def redraw(ring, held, of, most):
    """The cheapest outline: [(corner, the first old side after it, how many of them)]. `of`: its `runs`; `most[k]`: the
    sides a run from side k may have."""
    n = len(ring)
    turn = bends(ring)

    def meet(a, b, k):
        """The corner between two runs, at the old corner k, and what it costs; None: they don't meet there."""
        v = ring[k % n]
        if a[0] == b[0] == 1:
            return v, 0.0  # as it was
        x = cross(a[2], a[3], b[2], b[3])
        if x is None:
            straight = a[3][0] * b[3][0] + a[3][1] * b[3][1] > 0 and off(v, a[2], a[3]) < 0.3 and off(v, b[2], b[3]) < 0.3
            return (v, 0.0) if straight else None
        if math.dist(x, v) > REACH:
            return None
        wall = False
        for r, s, sign in ((a, (k - 1) % n, 1), (b, k % n, -1)):
            if held[s]:  # it goes on a little past where it did, or stops a little short of it
                wall = True
                on = ((x[0] - v[0]) * r[3][0] + (x[1] - v[1]) * r[3][1]) * sign
                if on > 0.6 or on < -min(1.5, 0.4 * math.dist(ring[s], ring[(s + 1) % n])):
                    return None
        inside = math.degrees(math.acos(max(-1, min(1, -(a[3][0] * b[3][0] + a[3][1] * b[3][1])))))
        if inside < (AT_WALL if wall else SHARP[0]):
            return None
        return x, 8.0 if inside < SHARP[1] else 3.0 if inside < SHARP[2] else 0.0

    def room(r, k, a, b):
        """Whether run r, which began at the old corner k, is long enough from a to b."""
        least = min(SIDE, 0.9 * math.dist(ring[k % n], ring[(k + 1) % n])) if r[0] == 1 else SIDE
        return (b[0] - a[0]) * r[3][0] + (b[1] - a[1]) * r[3][1] >= least

    # Round once from a corner that surely stays: the end of a side that is held, else the one between the longest sides.
    start = max(range(n), key=lambda k: (held[k] or held[k - 1], abs(turn[k]) > 45, min(math.dist(ring[k - 1], ring[k]), math.dist(ring[k], ring[(k + 1) % n]))))
    best = None
    for first in of[start]:
        if first[0] > most[start]:
            continue
        table = {first[0]: [(first[1], first, None, None)]}  # by corner: (cost, the last run, where that began, the way before it)
        for at in range(1, n):
            for run in of[(start + at) % n] if at in table else ():
                if at + run[0] > n or run[0] > most[(start + at) % n]:
                    continue
                ways = []
                for before in table[at]:
                    got = meet(before[1], run, start + at)
                    if got and (before[2] is None or room(before[1], start + at - before[1][0], before[2], got[0])):
                        ways.append((before[0] + run[1] + got[1], run, got[0], before))
                # The cheapest few that begin at different places, for the cheapest may leave the next side no room; and
                # the one from the old corner, from which one can always go on.
                ways.sort(key=lambda w: w[0])
                some = [w for w in ways if w[2] is ring[(start + at) % n]][:1]
                for w in ways:
                    if len(some) < WAYS and all(math.dist(w[2], o[2]) > 0.05 for o in some):
                        some.append(w)
                table.setdefault(at + run[0], []).extend(some)
        for last in table.get(n, []):
            got = last[2] is not None and meet(last[1], first, start)
            if not got or not room(last[1], start - last[1][0], last[2], got[0]) or (best and last[0] + got[1] >= best[0]):
                continue
            path, w = [], last
            while w:
                path.append((w[2] or got[0], w[1][0]))
                w = w[3]
            path.reverse()
            if room(first, start, path[0][0], path[1][0]):
                best = (last[0] + got[1], path)
    out, k = [], start
    for x, m in best[1] if best else ():
        out.append((x, k % n, m))
        k += m
    return out


def split(ring, solid, short=0.6):
    """The outline with a corner more wherever a side starts or stops lying against `solid`, and which sides do."""
    out, held = [], []
    for a, b in zip(ring, ring[1:] + ring[:1]):
        d = math.dist(a, b)
        if d < 1e-6:
            continue
        side, spans = LineString([a, b]), []
        on = side.intersection(solid)
        for g in sorted((g for g in getattr(on, "geoms", [on]) if g.geom_type == "LineString" and g.length > 0.05), key=lambda g: side.project(Point(g.coords[0]))):
            s, e = sorted(side.project(Point(q)) for q in (g.coords[0], g.coords[-1]))
            if spans and s - spans[-1][1] < short:
                spans[-1][1] = max(spans[-1][1], e)
            else:
                spans.append([s, e])
        spans = [(0.0 if s < 0.5 else s, d if e > d - 0.5 else e) for s, e in spans if e - s > min(short, 0.6 * d)]
        cuts = sorted({0.0, d, *(t for sp in spans for t in sp)})
        for s, e in zip(cuts, cuts[1:]):
            out.append([a[0] + (b[0] - a[0]) * s / d, a[1] + (b[1] - a[1]) * s / d])
            held.append(any(sp[0] <= s + 1e-6 and e <= sp[1] + 1e-6 for sp in spans))
    return out, held


def clean(ring):
    """Whole centimetres, and no corner where the outline goes straight on."""
    r = [cm(p) for p in ring]
    r = [p for k, p in enumerate(r) if math.dist(p, r[k - 1]) > 0.03]
    k = 0
    while k < len(r) and len(r) > 3:
        if LineString([r[k - 1], r[(k + 1) % len(r)]]).distance(Point(r[k])) < 0.03:
            r.pop(k)
            k = max(0, k - 1)
        else:
            k += 1
    return r


def straighter(ring, solid, wrong):
    """The outline with fewer corners, or the same one when nothing better fits. A side that lies against `solid` keeps its
    line; `wrong(new)` gives the pieces of ground that may not come or go."""
    if len(ring) < 5:
        return ring
    pts, held = split(ring, solid)
    n = len(pts)
    of, most = runs(pts, held), [n] * n
    for _ in range(60):
        got = redraw(pts, held, of, most)
        new = clean([x for x, _, _ in got])
        if len(new) < 3 or len(new) >= len(ring):
            return ring
        sides = [LineString([x, got[(k + 1) % len(got)][0]]) for k, (x, _, _) in enumerate(got)]
        merged = [k for k, g in enumerate(got) if g[2] > 1]
        if Polygon(new).is_valid:
            pieces = wrong(new)
            if not pieces or not merged:
                return ring if pieces else new
            old = {k: LineString([pts[(got[k][1] + j) % n] for j in range(got[k][2] + 1)]) for k in merged}
            hit = {k for q in pieces for k in merged if sides[k].distance(q) < 0.12 and old[k].distance(q) < 0.12}
            hit = hit or {min(merged, key=lambda k: min(sides[k].distance(q) for q in pieces))}
        else:  # sides that cross: one of the lines there
            pairs = [(i, j) for i, a in enumerate(sides) for j in range(i + 2, len(sides)) if (i, j) != (0, len(sides) - 1) and a.intersects(sides[j])]
            near = {(k + d) % len(got) for pair in pairs for k in pair for d in (-1, 0, 1)}
            hit = [k for k in merged if k in near] or merged
        # A run that didn't fit: neither does one it is part of.
        for k in hit:
            _, first, m = got[k]
            for i in range(n):
                most[i] = min(most[i], max(1, (first - i) % n + m - 1))
    return ring
