"""The ways over the roofs round the church square (Yoshi, 25 Dec 2026: "the home roofs around the church are walkable and
climbable, so they add some height dimensions to the game, and maybe a few ropes between them over which they can walk to
go from one to the other"): the ladders against a gutter, the scaffold round one house front, the iron rungs and the crates
by a flat roof, and the small stagings on the ridges with a frame of lashed poles, from which the ropes go to the next roof,
as our youth movements build them; from the church's roof walk one goes over its rail by a few steps.

  blender -b --python-exit-code 1 -P tools/roofways.py -- [--check]

writes
- web/public/models/roofways.glb: everything that stands still, a mesh for each kind (`ways_wood`, `ways_steel`, `ways_rope`,
  `ways_cloth`, `ways_jute`, `ways_straw`), `ladder_wood`, `ladder_steel`, the ladders that are taken away at times, and
  `trolley_*`, what runs down the cable;
- web/public/models/roofways_fine.glb: lashings, couplers and small things, a mesh per place and kind
  (`<place>_fine_<kind>`), fetched from Medium up and drawn from nearby only;
- web/shared/roofways.json: the same in numbers, for the page and the server: what is solid (`blocks`), the ladders, the
  edges you pull yourself up on, the ropes and the cable you slide down (`ladders`, `ledges`, `ropes`, `cables`:
  web/shared/roofways.mjs). Heights are the game's own, x east, z south.

The houses come from tools/town/houses.json; how high their tiles are drawn over those numbers is measured in the game
(LIFT, RIDGE). The ropes themselves are drawn by the page (web/src/roofs/ropeLook.ts), which bends them under whoever is on
them. No picture of its own: the page lays its wood grain over the colours here (the places are metres along the grain).

Sizes from what is sold and taught: scaffold tubes of 48 mm, planks of 225 by 38 mm with steel ends, guard rails at half a
metre and a metre with a toe board; a rope bridge between two pairs of upright poles, its foot rope over the pole across
them and the hand ropes a good metre over it round their tops, square lashings of three turns.
"""
import json
import math
import random
import sys
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import glb_out  # noqa: E402

CHECK = "--check" in sys.argv
HOUSES = {h["id"]: h for h in json.loads((ROOT / "tools/town/houses.json").read_text(encoding="utf-8"))["houses"]}
UP = np.array([0.0, 1.0, 0.0])


def v3(*a):
    return np.array(a, float)


def unit(a):
    a = np.asarray(a, float)
    return a / max(1e-9, np.linalg.norm(a))


def cross(a, b):
    return np.cross(a, b)


def lin(hex_, k=1.0):
    """'#rrggbb' as linear light, times k."""
    out = []
    for i in (1, 3, 5):
        c = int(hex_[i:i + 2], 16) / 255
        out.append((c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) * k)
    return np.array(out)


# ------------------------------------------------------------------------------------------------ the houses
class Roof:
    """One gable roof of the town (houses.json's first volume): s along its front from p0, t across from front to back (m).
    `lift`: the drawn tiles over the plain planes, front and back; `ridge`: the drawn ridge's height (both in the game)."""

    def __init__(self, hid, lift, ridge):
        v = HOUSES[hid]["vols"][0]
        self.p = [v3(x, 0, z) for x, z in v["p"]]
        self.L, self.W = np.linalg.norm(self.p[1] - self.p[0]), np.linalg.norm(self.p[2] - self.p[1])
        self.e, self.r, self.lift, self.ridge = v["eaves"], v["ridge"], lift, ridge
        self.along = unit(self.p[1] - self.p[0])
        self.back = unit(self.p[3] - self.p[0])

    def at(self, s, t):
        """On the plan, s and t in metres."""
        a, b = s / self.L, t / self.W
        w = [(1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b]
        return sum(w[i] * self.p[i] for i in range(4))

    def st(self, q):
        """(s, t) in metres of a point on the plan (the outlines are near enough rectangles)."""
        d = np.array([q[0], 0, q[2]]) - self.p[0]
        c = float(self.along @ self.back)
        a, b = float(d @ self.along), float(d @ self.back)
        k = 1 - c * c
        return (a - b * c) / k, (b - a * c) / k

    def y(self, q):
        """The tiles' height under a point."""
        _, t = self.st(q)
        f = self.e + (self.r - self.e) * (1 - abs(2 * t / self.W - 1))
        return min(self.ridge, f + (self.lift[0] if t < self.W / 2 else self.lift[1]))

    def ridge_at(self, s):
        q = self.at(s, self.W / 2)
        return v3(q[0], self.ridge, q[2])

    def slope(self, q):
        """The tiles' normal under a point."""
        _, t = self.st(q)
        k = (self.r - self.e) / (self.W / 2) * (1 if t < self.W / 2 else -1)
        return unit(UP - self.back * k)


class Hip:
    """A roof that slopes on all four sides (the corner café's): the ridge runs from its south end (s = 0) north, `L` m.
    `lifts`: the drawn tiles over the plain planes, for each side from p[i] to p[i + 1]."""

    def __init__(self, hid, lifts, ridge):
        v = HOUSES[hid]["vols"][0]
        self.p = [v3(x, 0, z) for x, z in v["p"]]
        self.e, self.r, self.ridge = v["eaves"], v["ridge"], ridge
        half = float(np.linalg.norm(self.p[2] - self.p[1])) / 2
        self.k = (self.r - self.e) / half
        self.along = unit(self.p[1] - self.p[0])
        self.start = (self.p[3] + self.p[0]) / 2 + self.along * half
        self.L = float(np.linalg.norm(self.p[1] - self.p[0])) - 2 * half
        mid = sum(self.p) / 4
        self.sides = []
        for i, lift in enumerate(lifts):
            n = cross(UP, unit(self.p[(i + 1) % 4] - self.p[i]))
            self.sides.append((self.p[i], n if float(n @ (mid - self.p[i])) > 0 else -n, lift))

    def plane(self, q, side):
        a, n, lift = side
        return self.e + self.k * float(n @ (v3(q[0], 0, q[2]) - a)) + lift

    def y(self, q):
        return min(self.ridge, min(self.plane(q, s) for s in self.sides))

    def ridge_at(self, s):
        q = self.start + self.along * s
        return v3(q[0], self.ridge, q[2])

    def slope(self, q):
        return unit(UP - min(self.sides, key=lambda s: self.plane(q, s))[1] * self.k)


# (the drawn tiles over the houses' numbers and the ridges' heights, measured in the game on 25 Dec 2026)
LONG = Roof("long-house", (4.707, 4.794), 13.13)
ARCHED = Roof("arched-house", (4.671, 4.835), 13.63)
YELLOW = Roof("yellow-pair", (4.761, 4.921), 14.42)
SMALL = Roof("small-white-house", (4.786, 4.936), 13.95)
WHITE = Roof("white-corner", (4.835, 4.972), 14.49)
GREY = Roof("grey-house", (4.915, 5.096), 13.69)
CAFE = Hip("corner-shop", (5.6, 5.57, 5.404, 5.432), 14.88)
ANNEX = [v3(x, 8.12, z) for x, z in HOUSES["white-corner"]["vols"][1]["p"]]   # the flat roof behind the white corner house
GARAGE = [v3(x, 8.9, z) for x, z in HOUSES["lane-cottage"]["vols"][1]["p"]]   # and the garage's, beside the café
EDGE = 0.21  # m: a flat roof's rim over its roofing

CHURCH = json.loads((ROOT / "web/shared/church.json").read_text(encoding="utf-8"))
WALK = 18.59  # the floor of its roof walk


def church(u, n, y=0.0):
    """A place on the church's own plan (metres along and across it), `y` m over its roof walk."""
    c, s = math.cos(CHURCH["yaw"]), math.sin(CHURCH["yaw"])
    x0, z0 = CHURCH["origin"]
    return v3(x0 + c * u - s * n, WALK + y, z0 - s * u - c * n)



# ------------------------------------------------------------------------------------------------ meshes
PARTS = {}
BLOCKS, LADDERS, LEDGES, ROPES, CABLES = [], [], [], [], []
rnd = random.Random(25)


class Part:
    def __init__(self):
        self.P, self.N, self.T, self.C, self.F, self.n = [], [], [], [], [], 0

    def add(self, P, N, T, C, F):
        P = np.asarray(P, float).reshape(-1, 3)
        C = np.asarray(C, float)
        self.P.append(P)
        self.N.append(np.asarray(N, float).reshape(-1, 3))
        self.T.append(np.asarray(T, float).reshape(-1, 2))
        self.C.append(np.broadcast_to(C, P.shape) if C.ndim == 1 else C.reshape(-1, 3))
        self.F.append(np.asarray(F, int).reshape(-1, 3) + self.n)
        self.n += len(P)


SITE = "site"


def part(kind):
    place = SITE if kind.startswith("fine_") or SITE in ("ladder", "trolley") else "ways"
    return PARTS.setdefault(f"{place}_{kind}", Part())


def frame(d, hint=UP):
    """Two directions square to d."""
    d = unit(d)
    if abs(float(d @ hint)) > 0.95:
        hint = v3(1, 0, 0)
    a = unit(cross(hint, d))
    return a, cross(d, a)


def loft(kind, rings, colours, closed_caps=None, seam=None):
    """A round thing: rings of [centre, a, b, radii (n)], the texture's places metres round and along. `colours`: one per
    ring; `closed_caps`: the ends' colour."""
    n = len(rings[0][3])
    ang = np.arange(n + 1) * 2 * math.pi / n
    cos, sin = np.cos(ang), np.sin(ang)
    P, N, T, C = [], [], [], []
    along = seam[1] if seam else 0.0
    off = seam[0] if seam else 0.0
    last = None
    for (c, a, b, rad), col in zip(rings, colours):
        rad = np.append(rad, rad[0])
        dirs = cos[:, None] * a + sin[:, None] * b
        ring = c + dirs * rad[:, None]
        if last is not None:
            along += float(np.linalg.norm(c - last))
        last = c
        P.append(ring)
        N.append(dirs)
        T.append(np.stack([off + ang * rad.mean(), np.full(n + 1, along)], 1))
        C.append(np.broadcast_to(col, ring.shape))
    F = []
    for r in range(len(rings) - 1):
        for i in range(n):
            q, w = r * (n + 1) + i, (r + 1) * (n + 1) + i
            F += [(q, q + 1, w + 1), (q, w + 1, w)]
    part(kind).add(np.concatenate(P), np.concatenate(N), np.concatenate(T), np.concatenate(C), F)
    if closed_caps is not None:
        for end, sign in ((0, -1), (-1, 1)):
            c, a, b, rad = rings[end]
            d = unit(cross(a, b)) * sign
            ring = c + (cos[:n, None] * a + sin[:n, None] * b) * np.asarray(rad)[:, None]
            pts = np.vstack([c[None], ring])
            uv = np.vstack([[0, 0], np.stack([cos[:n], sin[:n]], 1) * np.mean(rad)]) + [off, 0]
            tri = [(0, 1 + i, 1 + (i + 1) % n) if sign > 0 else (0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
            part(kind).add(pts, np.broadcast_to(d, pts.shape), uv, closed_caps, tri)


def pole(a, b, r0, r1=None, tone=1.0, sides=9, kind="wood", colour="#9d8c74"):
    """A peeled spruce pole from a to b: not quite straight, not quite round, its sawn ends paler."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    r1 = r0 * 0.88 if r1 is None else r1
    d = b - a
    L = float(np.linalg.norm(d))
    n = max(3, int(L / 0.38) + 1)
    u, w = frame(d)
    bend, way = rnd.uniform(0.004, 0.011) * L, rnd.uniform(0, 6.28)
    wob = [rnd.uniform(0.95, 1.05) for _ in range(sides)]
    base = lin(colour, tone * rnd.uniform(0.86, 1.1))
    rings, cols = [], []
    for i in range(n):
        t = i / (n - 1)
        c = a + d * t + (u * math.cos(way) + w * math.sin(way)) * bend * math.sin(math.pi * t)
        k = rnd.uniform(0.97, 1.03)
        rings.append((c, u, w, np.array([(r0 + (r1 - r0) * t) * k * q for q in wob])))
        cols.append(base * rnd.uniform(0.9, 1.08) * (0.86 if i in (0, n - 1) else 1.0))
    loft(kind, rings, cols, closed_caps=lin("#c7ab80", 0.9 * tone), seam=(rnd.uniform(0, 1.5), rnd.uniform(0, 1.5)))


def tube(a, b, r=0.0242, kind="steel", colour="#9da2a4", sides=10, cap="#5b5e60"):
    """A straight steel tube."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    u, w = frame(b - a)
    L = float(np.linalg.norm(b - a))
    n = max(2, int(L / 0.8) + 1)
    base = lin(colour, rnd.uniform(0.88, 1.08))
    rings = [(a + (b - a) * i / (n - 1), u, w, np.full(sides, r)) for i in range(n)]
    loft(kind, rings, [base * rnd.uniform(0.9, 1.1) for _ in rings], closed_caps=lin(cap), seam=(rnd.uniform(0, 2), rnd.uniform(0, 2)))


def section(kind, a, b, up, half_w, half_h, bevel, colour, cap=None, twist=0.0, bow=0.0, rings=2):
    """A sawn timber (or a flat bar) from a to b: `half_w` to the side, `half_h` along `up`, its edges broken; each face flat."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = unit(b - a)
    side = unit(cross(up, d))
    up = cross(d, side)
    w, h, e = half_w, half_h, min(bevel, half_w * 0.45, half_h * 0.45)
    ring = [(w, -h + e), (w, h - e), (w - e, h), (-w + e, h), (-w, h - e), (-w, -h + e), (-w + e, -h), (w - e, -h)]
    L = float(np.linalg.norm(b - a))
    off, start = rnd.uniform(0, 1.5), rnd.uniform(0, 1.5)
    P, N, T, C, F = [], [], [], [], []
    tones = [rnd.uniform(0.93, 1.06) for _ in range(rings)]
    girth = 0.0
    for i in range(8):
        (x0, y0), (x1, y1) = ring[i], ring[(i + 1) % 8]
        wide = math.hypot(x1 - x0, y1 - y0)
        n = unit(side * (y1 - y0) - up * (x1 - x0))
        base = len(P)
        for r in range(rings):
            t = r / (rings - 1)
            c = a + (b - a) * t + up * bow * math.sin(math.pi * t)
            for (x, y, g) in ((x0, y0, girth), (x1, y1, girth + wide)):
                P.append(c + side * x + up * y)
                N.append(n)
                T.append((off + g, start + L * t))
                C.append(colour * tones[r] * (1.12 if wide < 2 * e else 1.0))
        for r in range(rings - 1):
            q = base + r * 2
            F += [(q, q + 1, q + 3), (q, q + 3, q + 2)]
        girth += wide
    part(kind).add(P, N, T, np.array(C), F)
    cap = colour * 1.15 if cap is None else cap
    for end, sg in ((a, -1), (b, 1)):
        pts = [end + side * x + up * y for x, y in ring]
        tri = [(0, i, i + 1) if sg > 0 else (0, i + 1, i) for i in range(1, 7)]
        part(kind).add(pts, np.broadcast_to(d * sg, (8, 3)), [(off + x, y) for x, y in ring], cap, tri)


def fix_winding(p):
    """Every triangle turned to face the way its corners' normals do."""
    P, N, F = np.concatenate(p.P), np.concatenate(p.N), np.concatenate(p.F)
    g = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    bad = (g * N[F].sum(1)).sum(1) < 0
    F[bad] = F[bad][:, [0, 2, 1]]
    return P, N, np.concatenate(p.T), np.concatenate(p.C), F


def plank(a, b, up, wide=0.225, thick=0.038, bands=True, tone=1.0, colour="#948b80"):
    """A scaffold plank from a to b, its top at `up` from the line's middle; steel round its ends."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = unit(b - a)
    col = lin(colour, tone * rnd.uniform(0.82, 1.14))
    section("wood", a, b, up, wide / 2, thick / 2, 0.004, col, bow=rnd.uniform(-0.004, 0.003), rings=4)
    if bands:
        for q, s in ((a, 1), (b, -1)):
            section("fine_steel", q + d * s * 0.02, q + d * s * 0.055, up, wide / 2 + 0.0015, thick / 2 + 0.0015, 0.004, lin("#8b8d8e", rnd.uniform(0.85, 1.05)))


def rope_path(pts, r, kind="fine_rope", sides=5, colour="#a98f63", closed=False, ends=True):
    """A rope along points: the places are turns round it (0 to 1) and its lay along (a turn of a strand is 7 radii)."""
    pts = [np.asarray(q, float) for q in pts]
    n = len(pts)
    tang = []
    for i in range(n):
        q0 = pts[(i - 1) % n] if closed else pts[max(0, i - 1)]
        q1 = pts[(i + 1) % n] if closed else pts[min(n - 1, i + 1)]
        tang.append(unit(q1 - q0))
    a, _ = frame(tang[0])
    base = lin(colour, rnd.uniform(0.88, 1.1))
    P, N, T, C, F = [], [], [], [], []
    along, start = 0.0, rnd.uniform(0, 1)
    m = n + 1 if closed else n
    ang = np.arange(sides + 1) * 2 * math.pi / sides
    for k in range(m):
        i = k % n
        if k:
            a = unit(a - tang[i] * float(a @ tang[i]))
            along += float(np.linalg.norm(pts[i] - pts[(k - 1) % n]))
        b = cross(tang[i], a)
        dirs = np.cos(ang)[:, None] * a + np.sin(ang)[:, None] * b
        P.append(pts[i] + dirs * r)
        N.append(dirs)
        T.append(np.stack([ang / (2 * math.pi), np.full(sides + 1, start + along / (7 * r))], 1))
        C.append(np.broadcast_to(base * rnd.uniform(0.92, 1.06), (sides + 1, 3)))
        if k:
            q, w = (k - 1) * (sides + 1), k * (sides + 1)
            for j in range(sides):
                F += [(q + j, q + j + 1, w + j + 1), (q + j, w + j + 1, w + j)]
    part(kind).add(np.concatenate(P), np.concatenate(N), np.concatenate(T), np.concatenate(C), F)
    if ends and not closed:
        for q, d in ((pts[0], -tang[0]), (pts[-1], tang[-1])):
            section(kind, q - d * 0.002, q + d * 0.012, UP if abs(d[1]) < 0.9 else v3(1, 0, 0), r * 1.25, r * 1.25, r * 0.5, lin("#7d6846"))


def lashing(at, da, db, ra, rb, r=0.0065, turns=3, tail=True):
    """A square lashing where two poles cross at `at` (between them): da is the front one (on the side of `front`), db the
    one behind it. Three turns over the front pole either side of the back one, two turns between them."""
    da, db = unit(da), unit(db)
    n = unit(cross(da, db))
    loops = []
    for k in range(turns):
        e = (2 * k + 1) * r * 1.05
        Ra, Rb = ra + r, rb + r
        pts = []
        half = np.linspace(0, math.pi, 5)
        for sx, order in ((-1, 1), (1, -1)):
            for h in half:  # over the front pole
                pts.append(da * sx * (rb + e) + db * order * math.cos(h) * Ra + n * (ra + math.sin(h) * Ra))
            for h in half:  # behind the back one
                pts.append(db * -order * (ra + e) + da * sx * math.cos(h) * Rb - n * (rb + math.sin(h) * Rb))
        loops.append(pts)
    for pts in loops:
        rope_path([at + q for q in pts], r, sides=4, closed=True)
    for k in range(2):  # the turns between the poles, that draw it tight
        R = max(ra, rb) + r * (2 + 1.6 * k)
        rope_path([at + (da * math.cos(q) + db * math.sin(q)) * R + n * r * (k - 0.5) * 2 for q in np.linspace(0, 2 * math.pi, 11)[:-1]], r, sides=4, closed=True)
    if tail:
        q = at + da * (rb + r * 5) + n * (ra * 2 + r)
        rope_path([q, q + n * 0.012 - UP * 0.05, q + n * 0.004 - UP * 0.13 + da * 0.01, q - UP * 0.2 + da * 0.03], r)


def coil(at, axis, R, r, turns, kind="fine_rope"):
    """A rope wound round a pole."""
    a, b = frame(axis)
    d = unit(axis)
    m = int(turns * 12) + 1
    rope_path([at + (a * math.cos(i / 12 * 2 * math.pi) + b * math.sin(i / 12 * 2 * math.pi)) * (R + r) + d * (i / 12 - turns / 2) * r * 2.1 for i in range(m)], r, kind=kind)


def coupler(at, d1, d2):
    """Where two scaffold tubes cross: the forged clamp with its two bolts."""
    d1, d2 = unit(d1), unit(d2)
    n = unit(cross(d1, d2))
    col = lin("#7f7a70", rnd.uniform(0.8, 1.1))
    for d, s in ((d1, 1), (d2, -1)):
        c = at + n * s * 0.0245
        a, b = frame(d)
        loft("fine_steel", [(c + d * q, a, b, np.full(8, rad)) for q, rad in ((-0.026, 0.028), (-0.024, 0.0325), (0.024, 0.0325), (0.026, 0.028))], [col] * 4)
        o = c + cross(d, n) * 0.04
        section("fine_steel", o - d * 0.014, o + d * 0.014, n, 0.012, 0.022, 0.003, col)
        tube(o + n * 0.02 - n * 0.045, o + n * 0.05, 0.006, "fine_steel", "#b8a36a", 6)


def block(m, n, y0, y1, ring, **more):
    BLOCKS.append({"m": m, "n": n, "y0": round(float(y0), 3), "y1": round(float(y1), 3), "p": [[[round(float(q[0]), 3), round(float(q[2] if len(q) > 2 else q[1]), 3)] for q in ring]], **more})


def rect(c, a, b, ha, hb):
    """The corners of a rectangle on the plan."""
    return [c + a * sa * ha + b * sb * hb for sa, sb in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def r3(q):
    return [round(float(x), 3) for x in q]


# ------------------------------------------------------------------------------------------------ a staging on a ridge
DECK = 0.17   # m: the boards' top over the ridge
HAND = 1.07   # m: the hand ropes over the foot rope, at the frames
APART = 0.52  # m: the hand ropes from the middle


def staging(site, roof, s, to, half_along=0.82, half_across=0.72, bridge=True):
    """A small staging astride a ridge at `s` metres along it with a gate towards `to`. Returns the rope's end and the
    deck's height."""
    return frame_at(site, roof, deck(site, roof, s, half_along, half_across), to, half_along, half_across, bridge)


def deck(site, roof, s, half_along, half_across):
    """Its boards, on cross poles with short legs to the tiles. Returns the ridge under its middle."""
    global SITE
    SITE = site
    mid = roof.ridge_at(s)
    al, ac = roof.along, unit(cross(UP, roof.along))
    top = roof.ridge + DECK
    # Cross poles, their ends on short upright legs; a pole along the legs under either edge, so it reads as a floor from below.
    n = 1 if half_along < 1 else 2
    out = half_across - 0.13  # the legs from the ridge
    for k in np.linspace(-1, 1, 2 * n + 1):
        c = mid + al * k * (half_along - 0.16) + UP * (DECK - 0.083)
        pole(c - ac * (half_across + 0.05), c + ac * (half_across + 0.05), 0.045, 0.042, tone=0.92)
        for sg in (-1, 1):
            f = c + ac * sg * out + al * 0.085
            foot = v3(f[0], roof.y(f), f[2])
            pole(foot + UP * 0.02, f + UP * 0.03, 0.04, 0.038, tone=0.95, sides=8)
            lashing(f - al * 0.043, ac * -sg, UP, 0.043, 0.04, r=0.008, turns=3, tail=False)
            nrm = roof.slope(foot)  # a bit of board under it, on the tiles
            down = unit(cross(cross(UP, nrm), nrm))
            section("wood", foot + nrm * 0.018 - down * 0.14, foot + nrm * 0.018 + down * 0.14, nrm, 0.09, 0.017, 0.004, lin("#8d7f6a", rnd.uniform(0.8, 1.05)))
    for sg in (-1, 1):
        e = mid + ac * sg * (out + 0.076) + UP * (DECK - 0.166)
        pole(e - al * (half_along + 0.03), e + al * (half_along + 0.03), 0.038, 0.036, tone=0.98)
        for k in np.linspace(-1, 1, 2 * n + 1):
            q = e + al * (k * (half_along - 0.16) + 0.085) - ac * sg * 0.037
            lashing(q, al * sg, UP, 0.037, 0.039, r=0.008, turns=3, tail=k == 0)
    # The boards along the ridge.
    n = 6
    wide = (2 * half_across) / n
    for i in range(n):
        o = mid + ac * (-half_across + wide * (i + 0.5)) + UP * (DECK - 0.018 + rnd.uniform(-0.002, 0.002))
        k = rnd.uniform(-0.03, 0.03)
        plank(o - al * (half_along + k), o + al * (half_along - k * 0.5 + 0.02), UP, wide - 0.012, 0.036, bands=False, colour="#9b8d7a")
    block("oak", "roof staging", roof.ridge - 0.05, top, rect(mid, al, ac, half_along + 0.02, half_across + 0.01))
    return mid


def gate(x, way, foot, high, floor):
    """Two upright poles either side of a rope's end `x`, a cross pole lashed to them for the foot rope to lie over and a
    strut behind each. `foot(p)`: how high the ground of the one at p is; `floor`: the boards' height. A bridge's hand ropes
    go round their tops."""
    side = unit(cross(way, UP))
    sill = x + way * 0.1 - UP * 0.062
    pole(sill - side * (APART + 0.17), sill + side * (APART + 0.17), 0.046, 0.044, tone=0.95)
    for sg in (-1, 1):
        p = x + side * sg * APART
        f = foot(p)
        pole(v3(p[0], f, p[2]), p + UP * high, 0.052, 0.047)
        lashing(p + way * 0.052 - UP * 0.062, -side, UP, 0.046, 0.051, r=0.009, turns=4, tail=sg > 0)
        if f < floor - 0.3:  # on the tiles, on a bit of board
            section("wood", v3(p[0], f, p[2]) - side * 0.15, v3(p[0], f, p[2]) + side * 0.15, UP, 0.09, 0.018, 0.004, lin("#8d7f6a"))
        o = side * sg * 0.084
        a = p + o + way * 0.05 + UP * 0.72
        b = p + o - way * 0.5
        b[1] = floor + 0.005
        pole(b, a, 0.035, 0.033, tone=0.97, sides=8)
        d = unit(b - a)
        k = 0.05 / max(1e-3, abs(float(d @ way)))
        lashing(a + d * k - side * sg * 0.034, d * -sg, UP, 0.034, 0.05, r=0.008, turns=3, tail=False)
        block("pole", "roof staging", floor, floor + high, rect(p, side, way, 0.05, 0.05))


def frame_at(site, roof, mid, to, half_along, half_across, bridge):
    """At a staging's edge towards `to` (a point) two upright poles: the foot rope lies over the pole across them, a bridge's
    hand ropes go round their tops; all of it goes on down the far side of the roof to a log."""
    global SITE
    SITE = site
    al, ac = roof.along, unit(cross(UP, roof.along))
    top = roof.ridge + DECK
    way = np.asarray(to, float) - mid
    way = unit(v3(way[0], 0, way[2]))
    out = min(half_along / max(1e-3, abs(float(way @ al))), half_across / max(1e-3, abs(float(way @ ac))))
    x = mid + way * (out + 0.09)
    x = v3(x[0], top + 0.03, x[2])
    side = unit(cross(way, UP))

    def foot(p):  # on the boards where it stands over them, else on the tiles
        q = p - mid
        return top if abs(float(q @ al)) < half_along + 0.03 and abs(float(q @ ac)) < half_across + 0.03 else roof.y(p) + 0.03

    gate(x, way, foot, HAND + 0.12 if bridge else 0.98, top)
    if bridge:
        for sg in (-1, 1):  # the hand ropes' turns round the poles' tops
            coil(x + side * sg * APART + UP * HAND, UP, 0.048, 0.012, 3)
    # The foot rope goes on over the boards' edge and down the far side of the roof to a log behind the ridge.
    back = -way
    over = mid + back * (out + 0.22)
    log = mid + back * (out + 0.8)
    log = v3(log[0], roof.y(log), log[2])
    nrm = roof.slope(log)
    pole(log + nrm * 0.055 - side * 0.62, log + nrm * 0.055 + side * 0.62, 0.052, 0.05, tone=0.85)
    y = lambda q, h: v3(q[0], roof.y(q) + h, q[2])  # noqa: E731
    for off in ((-0.03, 0.03) if bridge else (0.0,)):
        rope_path([x + UP * 0.02 - way * 0.02 + side * off * 0.3, x - way * 0.25 + UP * 0.012 + side * off, mid + way * 0.2 + v3(0, DECK + 0.016, 0) + side * off, mid - way * (out - 0.05) + UP * (DECK + 0.016) + side * off,
                   y(over, 0.14) + side * off, y(over + back * 0.2, 0.07) + side * off, log + nrm * 0.115 + side * off], 0.0165 if not bridge else 0.013, kind="rope", sides=7)
        coil(log + nrm * 0.055 + side * off * 2, side, 0.052, 0.0165 if not bridge else 0.013, 2.5)
    if bridge and out < 1.2:
        for sg in (-1, 1):  # the hand ropes, stayed back to the same log
            q = x + side * sg * APART + UP * HAND
            e = log + nrm * 0.06 + side * sg * 0.48
            rope_path([q, q + (e - q) * 0.5 - UP * 0.03, e + nrm * 0.05], 0.0115, kind="rope", sides=6)
            coil(e, side, 0.052, 0.0115, 2)
    return x, top


def rope(rid, kind, a, b, sag, dip, decks, **more):
    """A rope between two stagings."""
    ROPES.append({"id": rid, "kind": kind, "a": r3(a), "b": r3(b), "sag": sag, "dip": dip, "decks": [round(float(q), 3) for q in decks], **({"hand": HAND, "apart": APART} if kind == "bridge" else {}), **more})


# ------------------------------------------------------------------------------------------------ a ladder against a gutter
def wooden_ladder(foot, head, inward, half=0.2, step=0.28):
    """An old wooden ladder from foot to head (the rails' middle line), its rungs round."""
    d = unit(head - foot)
    side = unit(cross(UP, inward))
    front = cross(side, d)
    L = float(np.linalg.norm(head - foot))
    for sg in (-1, 1):
        section("wood", foot + side * sg * (half + 0.02), head + side * sg * half, front, 0.016, 0.036, 0.006, lin("#8f7a5b", rnd.uniform(0.92, 1.05)), rings=9)
    n = int((L - 0.3) / step)
    for i in range(n + 1):
        c = foot + d * (0.24 + i * step)
        w = half + 0.02 * (1 - (0.24 + i * step) / L)
        pole(c - side * (w + 0.012), c + side * (w + 0.012), 0.0165, 0.0165, tone=1.15, sides=7, colour="#a99470")
    return d, n


def ladder(lid, foot, inward, slant, rise, step, top_y, exit_at, half, **more):
    """A ladder in numbers: its foot, the heading into the wall, how far it goes in for each metre up, its rungs' distance
    (upright), where the feet leave it and where you stand then."""
    LADDERS.append({"id": lid, "foot": r3(foot), "in": [round(float(inward[0]), 5), round(float(inward[2]), 5)], "slant": round(float(slant), 4), "rise": round(float(rise), 3),
                    "rung": round(float(step), 4), "top": round(float(top_y), 3), "exit": r3(exit_at), "half": half, **more})


def leaning_ladder(lid, roof, wall, out, ground, gutter):
    """A wooden ladder against a gutter (its edge at the height `gutter`) from `ground`, before the point `wall` of the wall's line."""
    global SITE
    inward = -out
    slant = 1 / math.tan(math.radians(75))
    lean = wall + out * 0.45  # where it touches the gutter's edge
    foot = lean + out * (gutter - ground) * slant
    foot = v3(foot[0], ground, foot[2])
    tall = gutter - ground + 1.05
    head = foot + inward * slant * tall + UP * tall
    SITE = "ladder"
    d, _ = wooden_ladder(foot + UP * 0.03, head, inward)
    side = unit(cross(UP, inward))
    SITE = "foot"
    # Its foot on a board with a batten behind it; a rope round a rung and the gutter's bracket.
    section("wood", foot - side * 0.45 + UP * 0.016, foot + side * 0.45 + UP * 0.016, UP, 0.11, 0.016, 0.004, lin("#8d7f6a"))
    section("wood", foot - side * 0.4 + UP * 0.045 + out * 0.055, foot + side * 0.4 + UP * 0.045 + out * 0.055, UP, 0.02, 0.018, 0.003, lin("#8d7f6a", 0.9))
    q = foot + d * (gutter - ground + 0.1)
    SITE = "ladder"
    for sg in (-1, 1):
        rope_path([q + side * sg * 0.2 + out * 0.045, q + side * sg * 0.24, q + side * sg * 0.22 + inward * 0.06, q + side * sg * 0.16 + inward * 0.1 - UP * 0.05, q + side * sg * 0.15 + inward * 0.16 - UP * 0.08], 0.006)
        coil(q + side * sg * 0.21, d, 0.032, 0.006, 3)
    inside = wall + inward * 0.42
    ladder(lid, foot, inward, slant, gutter - ground + 0.12, 0.28 * math.sin(math.radians(75)), gutter + 0.12, v3(inside[0], roof.y(inside), inside[2]), 0.21, made="wood")


def ladders():
    # Against the long house's gutter, between two windows on the street.
    r = LONG
    out = unit(cross(r.along, UP))
    out = out if float(out @ r.back) > 0 else -out
    leaning_ladder("long", r, r.at(r.L - 4.55, r.W), out, 4.625, 4.707 + 3.55 - 0.3 * (r.r - r.e) / (r.W / 2) + 0.02)
    # From the garage's flat roof to the café's.
    a, n, lift = CAFE.sides[3]
    wall = CAFE.p[0] + unit(CAFE.p[3] - CAFE.p[0]) * 4.6
    leaning_ladder("cafe", CAFE, wall, -n, GARAGE[0][1], CAFE.e + lift - 0.3 * CAFE.k + 0.03)


# ------------------------------------------------------------------------------------------------ rungs, crates, an edge to pull up on
def grid_cloth(kind, P, T, colour):
    """A piece of cloth from a grid of points (rows, columns, xyz), its shading from its own folds."""
    nv, nu = P.shape[0] - 1, P.shape[1] - 1
    N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
    N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-12
    F = []
    for j in range(nv):
        for i in range(nu):
            q, w = j * (nu + 1) + i, (j + 1) * (nu + 1) + i
            F += [(q, q + 1, w + 1), (q, w + 1, w)]
    part(kind).add(P.reshape(-1, 3), N.reshape(-1, 3), T, colour, F)


def ledge(lid, a, b, inward, feet, floor, go, slope=0.0):
    """An edge you pull yourself up on, from a to b (its top), `inward` the way in; the floor you do it from, the one you
    come onto `go` m in from it. A jute sack hangs over its middle, as over a gutter somebody climbs over."""
    global SITE
    SITE = lid
    LEDGES.append({"id": lid, "a": r3(a), "b": r3(b), "in": [round(float(inward[0]), 5), round(float(inward[2]), 5)], "feet": round(float(feet), 3), "floor": round(float(floor), 3), "go": go})
    side = unit(b - a)
    c = (a + b) / 2
    hang = [(-0.03, -0.47), (-0.045, -0.36), (-0.05, -0.24), (-0.048, -0.12), (-0.042, -0.035), (-0.022, 0.008), (0.02, 0.014)]
    if floor < c[1]:  # over a rim, down to the roofing behind it
        hang += [(0.1, 0.016), (0.19, 0.014), (0.235, -0.03), (0.25, (floor - c[1]) * 0.6), (0.3, floor - c[1] + 0.025), (0.42, floor - c[1] + 0.016)]
    else:  # over a gutter, up the tiles
        tiles = lambda d: floor - c[1] - (go - d) * slope + 0.035  # noqa: E731
        hang += [(0.075, max(0.0, tiles(0.075) * 0.6))] + [(d, tiles(d)) for d in (0.14, 0.24, 0.36, 0.5)]
    nu, nv = 14, len(hang) - 1
    ph = rnd.uniform(0, 6)
    base = lin("#9a8768")
    P, T, C, run = np.zeros((nv + 1, nu + 1, 3)), [], [], 0.0
    for j, (d, h) in enumerate(hang):
        loose = max(0.0, min(1.0, (-0.02 - h) / 0.4)) if j < 5 else 0.0  # (folds deeper the lower it hangs)
        if j:
            run += math.hypot(d - hang[j - 1][0], h - hang[j - 1][1])
        for i in range(nu + 1):
            u = i / nu - 0.5
            w = 0.31 + 0.015 * math.sin(j * 0.9 + ph) - 0.03 * loose
            fold = (0.006 + 0.026 * loose) * (math.sin(u * 21 + ph + j * 0.12) + 0.45 * math.sin(u * 43 + ph * 2))
            hem = 0.022 * math.sin(u * 6 + ph) + 0.01 * math.sin(u * 17) if j in (0, nv) else 0
            P[j, i] = c + side * u * 2 * w + inward * (d - (fold if j < 5 else 0) + (hem if j == nv else 0)) + UP * (h + (hem if j == 0 else 0) + (abs(fold) * 0.8 if j >= 5 else 0))
            T.append((u * 0.62, run))
            C.append(base * (0.94 + 0.1 * math.sin(u * 5 + j * 0.7 + ph) - (0.12 if abs(u) > 0.47 or j in (0, nv) else 0)))
    grid_cloth("jute", P, T, np.array(C))


def rungs(lid, wall, out, ground, top, roof_y):
    """Iron rungs in a wall up to a flat roof's rim at `top`, two grips over it."""
    global SITE
    SITE = lid
    side = unit(cross(UP, -out))
    off, half, step = 0.15, 0.18, 0.29
    n = int((top - 0.12 - ground - 0.4) / step) + 1
    for i in range(n):
        y = ground + 0.4 + i * step
        c = v3(wall[0], y, wall[2])
        rust = rnd.uniform(0.75, 1.15)
        col = "#5a4a3f" if rnd.random() < 0.5 else "#54504c"
        tube(c + out * off - side * half, c + out * off + side * half, 0.0115, colour=col, sides=8)
        for sg in (-1, 1):
            q = c + side * sg * half
            tube(q - out * 0.02, q + out * (off + 0.006), 0.0115, colour=col, sides=8)
            section("fine_steel", q + out * 0.001, q + out * 0.006, UP, 0.03, 0.03, 0.004, lin("#4b443d", rust))
    for sg in (-1, 1):  # the grips: up out of the wall, over the rim, down onto the roof
        q = v3(wall[0], top, wall[2]) + side * sg * (half + 0.09)
        pts = [q + out * 0.0 - UP * 0.42, q + out * off - UP * 0.4, q + out * off + UP * 0.72, q + out * (off - 0.1) + UP * 0.86, q - out * 0.3 + UP * 0.88, q - out * 0.42 + UP * 0.8, v3(q[0], roof_y, q[2]) - out * 0.44]
        for a, b in zip(pts, pts[1:]):
            tube(a, b, 0.0145, colour="#6b655d", sides=8)
    inside = wall - out * 0.55
    foot = v3(wall[0], ground, wall[2]) + out * off
    ladder(lid, foot, -out, 0.0, top + 0.04 - ground, step, top + 0.04, v3(inside[0], roof_y, inside[2]), half + 0.02, made="steel")


def crate(c, a, turn=0.0, tone=1.0):
    """A wooden fruit crate of 60 by 40 by 30 cm on the point c, its long side along a."""
    a = unit(a * math.cos(turn) + cross(UP, a) * math.sin(turn))
    b = cross(UP, a)
    col = lambda: lin("#a39378", tone * rnd.uniform(0.75, 1.1))  # noqa: E731
    L, D, H = 0.3, 0.2, 0.3
    for sa in (-1, 1):
        for sb in (-1, 1):
            q = c + a * sa * (L - 0.03) + b * sb * (D - 0.024)
            section("wood", q + UP * 0.004, q + UP * (H - 0.003), a, 0.016, 0.018, 0.003, col())
    for k in range(3):
        y = 0.052 + k * 0.098
        for s in (-1, 1):
            section("wood", c - a * L + b * s * D + UP * y, c + a * L + b * s * D + UP * y, UP, 0.0055, 0.04, 0.002, col())
            section("wood", c - b * (D - 0.004) + a * s * (L - 0.006) + UP * y, c + b * (D - 0.004) + a * s * (L - 0.006) + UP * y, UP, 0.0055, 0.04, 0.002, col())
    for k in range(4):  # its bottom, seen from above in the topmost one
        q = c + b * (-0.142 + 0.0945 * k) + UP * (H - 0.012)
        section("wood", q - a * (L - 0.012), q + a * (L - 0.012), UP, 0.043, 0.006, 0.002, col())


def flat_roofs():
    global SITE
    # The rungs up the white corner house's flat roof, in the wall on the drive between two windows; from it on up over the
    # house's back gutter.
    p = ANNEX
    d = unit(p[3] - p[2])
    out = unit(cross(d, UP))
    out = out if float(out @ (p[2] - p[1])) > 0 else -out
    wall = p[2] + d * 5.4
    rungs("annex", wall, out, 4.93, p[0][1] + EDGE, p[0][1])
    w = WHITE
    e = w.at(w.L - 2.75, w.W)
    north = unit(cross(w.along, UP))
    north = north if float(north @ w.back) > 0 else -north
    side = unit(cross(UP, north))
    rim = e + north * 0.32
    rim[1] = w.y(rim) + 0.03
    ledge("gutter", rim - side * 0.62, rim + side * 0.62, -north, p[0][1], w.y(e - north * 0.3), 0.62, (w.y(e - north * 0.6) - w.y(e - north * 0.2)) / 0.4)
    # Crates in the lane by the garage, clear of its door and its window, and the roof's rim over them.
    g = GARAGE
    d = unit(g[3] - g[0])
    out = unit(cross(UP, d))
    out = out if float(out @ (g[0] - g[1])) > 0 else -out
    SITE = "crates"
    c = g[0] + d * 3.55
    lane = 5.655
    for k in range(4):
        crate(v3(c[0], lane + 0.3 * k, c[2]) + out * (0.27 + rnd.uniform(-0.01, 0.012)) + d * rnd.uniform(-0.02, 0.02), d, rnd.uniform(-0.05, 0.05), tone=0.95)
    for k in range(2):
        crate(v3(c[0], lane + 0.3 * k, c[2]) + out * (0.7 + rnd.uniform(-0.01, 0.01)) - d * 0.05, d, rnd.uniform(-0.07, 0.07))
    block("oak", "crates", lane - 0.05, lane + 1.2, rect(c + out * 0.27, d, out, 0.31, 0.21))
    block("oak", "crates", lane - 0.05, lane + 0.6, rect(c + out * 0.7 - d * 0.05, d, out, 0.31, 0.21))
    rim = c + UP * EDGE
    ledge("garage", rim - d * 0.42, rim + d * 0.42, -out, lane + 1.2, g[0][1], 0.55)


def stile():
    """Over the rail of the church's roof walk, in its bay on the square's side: three steps and a floor at the rail's height,
    two upright poles at its edge, stayed to the rail's foot. Nothing is cut or screwed: it stands there and is tied.
    Returns, given where the rope goes, its end and the floor's height."""
    global SITE
    SITE = "stile"
    au, an = unit(church(1, 0) - church(0, 0)), unit(church(0, 1) - church(0, 0))
    U0, U1, N0, N1 = -6.75, -5.85, -1.33, -0.6
    top, tread, steps = 1.17, 0.3, 3
    # Four posts, poles round them under the boards, a brace.
    for u in (U0 + 0.06, U1 - 0.06):
        for n in (N0 + 0.05, N1 - 0.05):
            pole(church(u, n, 0.0), church(u, n, top - 0.045), 0.043, 0.04, tone=0.95)
        pole(church(u + 0.075, N0 - 0.06, top - 0.085), church(u + 0.075, N1 + 0.06, top - 0.085), 0.037, 0.036)
        for n in (N0 + 0.05, N1 - 0.05):
            lashing(church(u + 0.036, n, top - 0.085), an, UP, 0.037, 0.041, turns=2, tail=n < -1)
    pole(church(U0 - 0.05, N1 + 0.03, 0.42), church(U1 + 0.05, N1 + 0.03, 0.42), 0.036, 0.034)
    for u in (U0 + 0.06, U1 - 0.06):
        lashing(church(u, N1 - 0.005, 0.42), au, UP, 0.036, 0.042, turns=2, tail=False)
    for i in range(4):
        w = (N1 - N0) / 4
        n = N0 + w * (i + 0.5)
        plank(church(U0 - 0.02, n, top - 0.018), church(U1 + 0.02 + rnd.uniform(-0.02, 0.02), n, top - 0.018), UP, w - 0.012, 0.036, bands=False, colour="#9b8d7a")
    block("oak", "roof staging", WALK + top - 0.08, WALK + top, rect(church((U0 + U1) / 2, (N0 + N1) / 2), au, an, (U1 - U0) / 2 + 0.02, (N1 - N0) / 2))
    # The steps, on two sloping boards.
    run = (steps + 0.35) * tread
    for n in (N0 + 0.04, N1 - 0.04):
        section("wood", church(U0 + 0.02, n, top - 0.13), church(U0 - run, n, top - 0.13 - (top / (steps + 1)) * (run + 0.02) / tread), cross(an, unit(church(1, 0, top / (steps + 1) / tread) - church(0, 0))), 0.019, 0.075, 0.004, lin("#8d7f6a", rnd.uniform(0.9, 1.05)))
    for k in range(steps):
        h = top * (steps - k) / (steps + 1)
        u = U0 - tread * (k + 0.5)
        for q in (-0.075, 0.075):
            section("wood", church(u + q, N0 - 0.02, h - 0.016), church(u + q, N1 + 0.02, h - 0.016), UP, 0.07, 0.016, 0.004, lin("#9b8d7a", rnd.uniform(0.85, 1.08)))
        block("oak", "roof staging", WALK + h - 0.1, WALK + h, rect(church(u, (N0 + N1) / 2), au, an, tread / 2, (N1 - N0) / 2))

    def gate_to(to):
        mid = church((U0 + U1) / 2, (N0 + N1) / 2)
        way = np.asarray(to, float) - mid
        way = unit(v3(way[0], 0, way[2]))
        x = mid + way * ((N1 - N0) / 2 / abs(float(way @ an)) + 0.09)
        x = v3(x[0], WALK + top + 0.03, x[2])
        side = unit(cross(way, UP))
        gate(x, way, lambda p: WALK + 0.01, HAND + 0.12, WALK + top)
        low = x + way * 0.1 - UP * 0.78
        pole(low - side * (APART + 0.14), low + side * (APART + 0.14), 0.04, 0.038, tone=0.95)
        for sg in (-1, 1):
            lashing(low - way * 0.044 + side * sg * APART, -side, UP, 0.04, 0.051, r=0.008, turns=3, tail=False)
            q = x + side * sg * APART + UP * HAND
            coil(q, UP, 0.048, 0.012, 3)
            # Stayed along the rail to the foot of its posts.
            u = -5.62 if float(side @ au) * sg > 0 else -8.36
            e = church(u, -1.5, 0.12)
            rope_path([q, q + (e - q) * 0.5 - UP * 0.04, e], 0.0115, kind="rope", sides=6)
            coil(church(u, -1.52, 0.12), UP, 0.05, 0.0115, 2)
        for off in (-0.03, 0.03):  # the foot ropes, down to the floor behind the gate
            rope_path([x + UP * 0.02 - way * 0.02 + side * off * 0.3, x - way * 0.12 + UP * 0.01 + side * off, x - way * 0.2 - UP * 0.1 + side * off, church(-6.3, -1.2, 0.1) + side * off], 0.013, kind="rope", sides=7)
        return x, WALK + top
    return gate_to


# ------------------------------------------------------------------------------------------------ the scaffold
def scaffold():
    """Two bays of tube scaffold before the west half of one front (its brown strip is being pointed): boards at 2.55 and
    5.1 m, a ladder inside each lift, guard rails, toe boards, a brace, a net on the street side. It stands clear of the door
    and of the street lamp, its uprights either side of the window behind it."""
    global SITE
    SITE = "scaffold"
    r = YELLOW
    out = -r.back
    al = r.along
    S = [5.5, 7.95, 10.4]
    IN, OUT = 0.22, 1.14
    LOW, HIGH = 2.55, 5.1

    def ground(q):
        return 4.74 + (q[0] - 519.95) * 0.0115

    base = 4.74

    def at(s, d, y):
        q = r.at(s, 0) + out * d
        return v3(q[0], base + y, q[2])

    for s in S:
        for d, top in ((IN, HIGH - 0.09), (OUT, HIGH + 1.12)):
            foot = at(s, d, 0)
            g = ground(foot)
            tube(v3(foot[0], g + 0.045, foot[2]), at(s, d, top))
            section("fine_steel", v3(foot[0], g + 0.036, foot[2]), v3(foot[0], g + 0.044, foot[2]), al, 0.075, 0.075, 0.002, lin("#8b8d8e"))
            tube(v3(foot[0], g + 0.04, foot[2]), v3(foot[0], g + 0.2, foot[2]), 0.018, "fine_steel", "#8a8570")
            block("pole", "scaffold", g - 0.3, base + top, rect(foot, al, out, 0.035, 0.035))
        a, b = at(s, IN - 0.18, 0), at(s, OUT + 0.2, 0)
        section("wood", v3(a[0], ground(a) + 0.018, a[2]), v3(b[0], ground(b) + 0.018, b[2]), UP, 0.11, 0.018, 0.004, lin("#83735c", rnd.uniform(0.85, 1.05)))
    E0, E1 = S[0] - 0.16, S[2] + 0.14
    # Tubes along it under each lift, across it at the uprights and half way, the rails, the brace.
    for lift, y in ((LOW, LOW - 0.125), (HIGH, HIGH - 0.125)):
        for d in (IN, OUT):
            o = 0.049 if d == OUT else -0.049
            tube(at(E0, d - o, y), at(E1, d - o, y))
            for s in S:
                coupler(at(s, d - o / 2, y), al, UP)
        for s in (S[0] + 0.06, (S[0] + S[1]) / 2, S[1] + 0.06, (S[1] + S[2]) / 2, S[2] + 0.06):
            tube(at(s, IN - 0.12, y + 0.049), at(s, OUT + 0.14, y + 0.049))
            for d in (IN, OUT):
                coupler(at(s, d - (0.049 if d == OUT else -0.049), y + 0.0245), out, al)
        for h in (0.5, 1.0):
            tube(at(E0, OUT - 0.049, lift + h), at(E1, OUT - 0.049, lift + h))
            for s in S:
                coupler(at(s, OUT - 0.0245, lift + h), al, UP)
            for s, sg in ((S[0], -1), (S[2], 1)):
                tube(at(s + sg * 0.049, IN - 0.1 if lift == LOW else OUT - 0.52, lift + h - 0.055), at(s + sg * 0.049, OUT + 0.12, lift + h - 0.055))
                coupler(at(s + sg * 0.0245, OUT, lift + h - 0.055), out, UP)
    for a, b in ((at(S[1] + 0.1, OUT + 0.049, 0.35), at(S[0] + 0.05, OUT + 0.049, LOW - 0.25)), (at(S[0] + 0.1, OUT + 0.049, LOW + 0.05), at(S[1] - 0.05, OUT + 0.049, HIGH - 0.3))):
        tube(a, b)
        for q in (a + (b - a) * 0.04, a + (b - a) * 0.96):
            coupler(q - out * 0.0245, b - a, UP)
    # The boards: the lower lift open at its west end, the upper one at its east end, where a ladder comes through.
    holes = {LOW: (S[2] - 1.22, S[2] + 0.2), HIGH: (S[0] - 0.2, S[0] + 1.25)}
    for lift, (h0, h1) in holes.items():
        s0, s1 = (E0, h0) if lift == LOW else (h1, E1)
        cut = S[1] + (0.12 if lift == LOW else -0.1)
        for i in range(4):
            d = IN - 0.03 + 0.117 + i * 0.232
            k = rnd.uniform(-0.04, 0.04)
            for a, b, z in ((s0 + k, cut + 0.1, 0.0), (cut - 0.1, s1 + k * 0.6, 0.0)):
                plank(at(a, d, lift - 0.019 + z), at(b, d, lift - 0.019 + z), UP)
        block("oak", "scaffold", base + lift - 0.05, base + lift, rect((at(s0, 0, 0) + at(s1, 0, 0)) / 2 + out * (IN + OUT + 0.06) / 2, al, out, (s1 - s0) / 2, (OUT - IN + 0.02) / 2))
        # Toe boards on edge.
        section("wood", at(E0 + 0.05, OUT - 0.085, lift + 0.075), at(E1 - 0.05, OUT - 0.085, lift + 0.075), out, 0.075, 0.014, 0.003, lin("#b08d4a", 0.9), rings=6)
        # Solid: the rail with its toe board along the street, and the two ends.
        block("pole", "scaffold", base + lift - 0.05, base + lift + 1.03, rect((at(E0, OUT, 0) + at(E1, OUT, 0)) / 2, al, out, (E1 - E0) / 2, 0.05))
        for s in (S[0] - 0.05, S[2] + 0.05):
            c = at(s, (IN + OUT) / 2 if lift == LOW else OUT - 0.27, 0)
            block("pole", "scaffold", base + lift - 0.05, base + lift + 1.0, rect(c, al, out, 0.03, (OUT - IN) / 2 + 0.05 if lift == LOW else 0.3))
    # The ladders inside: up to the west end's opening and on from the east end.
    for lid, s0, y0, y1, sg in (("scaffold1", S[2] - 0.36, 0.02, LOW, -1), ("scaffold2", S[0] + 0.36, LOW, HIGH, 1)):
        run = 0.333
        mid_d = (IN + OUT) / 2 - 0.02
        foot = at(s0, mid_d, y0)
        if y0 < 1:
            foot[1] = ground(foot) + 0.02
        way = al * sg
        tall = base + y1 - foot[1] + 0.92
        head = foot + way * run * tall + UP * tall
        d = unit(head - foot)
        side = unit(cross(UP, way))
        front = cross(side, d)
        SITE = "ladder" if y0 < 1 else "scaffold"  # (the lowest one is taken away at times)
        for q in (-1, 1):
            section("steel", foot + side * q * 0.19, head + side * q * 0.19, front, 0.0125, 0.03, 0.004, lin("#a9adb0"), rings=8)
        step = 0.28
        for i in range(int((tall / d[1] - 0.33) / step) + 1):
            c = foot + d * (1 + i) * step
            tube(c - side * 0.185, c + side * 0.185, 0.0135, colour="#a4a8ab", sides=8)
        leave = at(s0 + sg * (run * (y1 - y0) + 0.55), mid_d, y1)
        ladder(lid, foot, way, run, base + y1 - foot[1], step * d[1], base + y1, leave, 0.19, made="steel")
    SITE = "scaffold"
    # On the boards: a tub of mortar, a bucket, a few bricks, a pointing iron on them.
    c = at(8.35, 0.5, LOW)
    ring = lambda y, rad: (c + UP * y, al, out, np.full(12, rad))  # noqa: E731
    loft("fine_paint", [ring(0.0, 0.14), ring(0.28, 0.185), ring(0.285, 0.195), ring(0.27, 0.178), ring(0.12, 0.155)], [lin("#22252a")] * 5)
    loft("fine_paint", [ring(0.19, 0.166), ring(0.2, 0.05)], [lin("#8b857a"), lin("#9a9488")], closed_caps=lin("#99938a"))
    for i, (s, d, y, t) in enumerate(((7.1, 0.42, 0, 0.1), (7.1, 0.53, 0, -0.06), (7.32, 0.47, 0, 0.04), (7.2, 0.47, 0.062, 0.3), (7.12, 0.44, 0.124, -0.2))):
        q = at(s, d, LOW + 0.031 + y)
        a = unit(al * math.cos(t) + out * math.sin(t))
        section("fine_paint", q - a * 0.1, q + a * 0.1, UP, 0.047, 0.03, 0.003, lin("#7a4a36", rnd.uniform(0.8, 1.2)))
    c2 = at(9.0, 0.45, HIGH)
    ring2 = lambda y, rad: (c2 + UP * y, al, out, np.full(12, rad))  # noqa: E731
    loft("fine_paint", [ring2(0.0, 0.105), ring2(0.24, 0.135), ring2(0.245, 0.142), ring2(0.23, 0.13), ring2(0.05, 0.1)], [lin("#2c5fa0")] * 5)
    # The net on the street side and round the west end, tied at the rails: it hangs a little slack between the ties.
    for (s0, d0), (s1, d1) in (((E0, OUT + 0.075), (E1 + 0.03, OUT + 0.075)), ((E1 + 0.03, OUT + 0.075), (E1 + 0.03, IN - 0.05))):
        wide = math.hypot(s1 - s0, d1 - d0)
        y0, y1 = LOW - 0.2, HIGH + 1.05
        nrm = out if abs(d1 - d0) < 1e-6 else al
        ph = rnd.uniform(0, 6)
        rails = [(LOW - 0.17 - y0) / (y1 - y0), (LOW + 1.0 - y0) / (y1 - y0), (HIGH - 0.17 - y0) / (y1 - y0), (HIGH + 1.0 - y0) / (y1 - y0)]

        def hang(u, w):
            # Tied at the rails every 0.8 m: between them it bellies a little, in upright folds that run out from the ties.
            free = min(1.0, min(abs(w - q) for q in rails) * (y1 - y0) / 0.55)
            x = u * wide
            fold = 0.5 + 0.5 * math.sin(2 * math.pi * x / 0.8 + 0.5 * math.sin(x * 1.7 + ph))
            q = 0.05 * free * (0.55 + 0.45 * math.sin(x * 1.3 + w * 5 + ph)) + (0.03 - 0.014 * free) * fold + 0.011 * math.sin(x * 11 + ph + w * 3)
            return at(s0 + (s1 - s0) * u, d0 + (d1 - d0) * u, y0 + (y1 - y0) * w) + nrm * q

        def sheet(u0, u1, w0, w1, off, tone):
            nu, nv = max(1, int((u1 - u0) * wide / 0.13)), max(1, int((w1 - w0) * (y1 - y0) / 0.24))
            P, T = np.zeros((nv + 1, nu + 1, 3)), []
            for j in range(nv + 1):
                for i in range(nu + 1):
                    u, w = u0 + (u1 - u0) * i / nu, w0 + (w1 - w0) * j / nv
                    P[j, i] = hang(u, w) + nrm * off
                    T.append((u * wide, (y1 - y0) * w))
            grid_cloth("cloth", P, T, lin("#5f8f73", tone))

        sheet(0, 1, 0, 1, 0.0, 1.0)
        hem = 0.06 / (y1 - y0)
        for w in (0.0, 0.5 - hem / 2, 1 - hem):  # its bands, with the net under them twice as thick to look through
            sheet(0, 1, w, w + hem, 0.004, 0.8)
        for u in ((0.0, 0.05 / wide), (0.48, 0.48 + 0.14 / wide), (1 - 0.05 / wide, 1.0)) if wide > 2 else ((0.0, 0.05 / wide),):
            sheet(u[0], u[1], 0, 1, 0.004, 0.85)
        for w in rails:  # the cords it is tied with
            for i in range(int(wide / 0.8) + 1):
                q = hang(min(1.0, (0.2 + i * 0.8) / wide), w)
                section("fine_paint", q - UP * 0.03 + nrm * 0.006, q + UP * 0.035 + nrm * 0.004, nrm, 0.004, 0.003, 0.001, lin("#d9d6cb"))


# ------------------------------------------------------------------------------------------------ the places
def places():
    # The bridge over the street: from the long house's ridge to the arched house's, square enough to both.
    ls, as_ = 0.66 * LONG.L, 0.417 * ARCHED.L
    a, b = LONG.ridge_at(ls), ARCHED.ridge_at(as_)
    xa, ta = staging("long", LONG, ls, b)
    xb, tb = staging("arched", ARCHED, as_, a)
    rope("street", "bridge", xa, xb, 0.8, 0.6, (ta, tb))
    # The single rope over the drive: between two gable ends, along both ridges.
    ss, ws = SMALL.L - 0.95, WHITE.L - 0.95
    a, b = SMALL.ridge_at(ss), WHITE.ridge_at(ws)
    xa, ta = staging("small", SMALL, ss, b, half_along=0.75, half_across=0.68, bridge=False)
    xb, tb = staging("white", WHITE, ws, a, half_along=0.75, half_across=0.68, bridge=False)
    rope("drive", "single", xa, xb, 0.22, 0.4, (ta, tb))
    # The café's ridge, one floor for two ropes: the long bridge up to the church's roof walk, and a single rope high over
    # the street to the grey house.
    along, across = 1.55, 0.72
    mid = deck("cafe", CAFE, CAFE.L / 2, along, across)
    gate_to = stile()
    xb, tb = frame_at("cafe", CAFE, mid, church(-6.3, -0.95), along, across, True)
    xa, ta = gate_to(mid)
    rope("church", "bridge", xa, xb, 1.15, 0.85, (ta, tb))
    ge = GREY.ridge_at(3.9)
    xa, ta = staging("grey", GREY, 3.9, mid, half_along=0.8, half_across=0.68, bridge=False)
    xb, tb = frame_at("cafe", CAFE, mid, ge, along, across, False)
    rope("square", "single", xa, xb, 0.75, 0.85, (ta, tb))
    gangway()
    cable()
    ladders()
    flat_roofs()
    scaffold()


def bale(c, a, y, turn=0.0, long=0.92):
    """A bale of straw, two strings round it: its middle at c on the plan, along a, lying at height y."""
    a = unit(a * math.cos(turn) + cross(UP, a) * math.sin(turn))
    b = unit(cross(UP, a))
    m = v3(c[0], y + 0.18, c[2])
    section("straw", m - a * long / 2, m + a * long / 2, UP, 0.215, 0.175, 0.05, lin("#b39a5c", rnd.uniform(0.85, 1.1)), cap=lin("#a58b50"), rings=3)
    for k in (-0.21, 0.21):  # its strings pull it in a little
        rope_path([m + a * k + b * p + UP * q for p, q in ((-0.16, 0.176), (0.16, 0.176), (0.205, 0.165), (0.217, 0.12), (0.217, -0.12), (0.205, -0.165), (0.0, -0.17), (-0.205, -0.165), (-0.217, -0.12), (-0.217, 0.12), (-0.205, 0.165), (-0.16, 0.176))], 0.0035, sides=4, colour="#c96a3a")
    return a, b


DROP = 2.28  # m: from the cable to the feet of who hangs from the trolley's bar
HANGS = 0.7   # m the cable hangs under a straight line halfway


def cable():
    """A slide down a cable, as youth movements hang one: from a floor on the long house's ridge at its gable on the
    square, past its chimney by a walk of boards, to the end of the parking bays by the church, clear of the way out of the
    cars that stand there. A gate of poles carries it, stayed back along both slopes; at the bottom it goes over a tripod to
    a block of concrete, bales of straw before it. The trolley (parts of its own, it moves) waits at the top."""
    global SITE
    SITE = "cable"
    r = LONG
    al, ac = r.along, r.back  # along the ridge away from the gable, and across it to the street's side
    top = r.ridge + DECK
    deck("cable", r, 0.67, 0.78, 0.72)
    SITE = "cable"
    at = lambda s, t, h=0.0: v3(*(r.ridge_at(s) + ac * t + UP * (DECK + h)))  # noqa: E731  (on the floor)

    def tiles(s, t):
        q = r.ridge_at(s) + ac * t
        return v3(q[0], r.y(q), q[2])

    # The walk past the chimney on the street's side: three boards, and a landing behind it over the ridge.
    for s, t0, t1 in ((1.62, 0.36, 1.06), (2.66, -0.38, 1.06), (3.42, -0.38, 1.06)):
        a, b = at(s, t0 - 0.05, -0.085), at(s, t1 + 0.05, -0.085)
        pole(a, b, 0.045, 0.042, tone=0.92)
        for t in ((0.98,) if t0 > 0 else (0.98, -0.3)):
            foot = tiles(s + 0.085, t)
            pole(foot + UP * 0.02, at(s + 0.085, t, -0.05), 0.04, 0.038, tone=0.95, sides=8)
            lashing(at(s + 0.043, t, -0.085), ac, UP, 0.043, 0.04, turns=2, tail=t > 0)
            n = r.slope(foot)
            down = unit(cross(cross(UP, n), n))
            section("wood", foot + n * 0.018 - down * 0.14, foot + n * 0.018 + down * 0.14, n, 0.09, 0.017, 0.004, lin("#8d7f6a", rnd.uniform(0.8, 1.05)))
    for i in range(3):
        plank(at(1.36 + rnd.uniform(-0.02, 0.02), 0.52 + i * 0.217, -0.018), at(3.56 + rnd.uniform(-0.03, 0.03), 0.52 + i * 0.217, -0.018), UP, 0.205, 0.036, bands=False, colour="#9b8d7a")
    for i in range(4):
        plank(at(2.52 + rnd.uniform(-0.02, 0.02), -0.28 + i * 0.19, -0.018), at(3.56 + rnd.uniform(-0.03, 0.03), -0.28 + i * 0.19, -0.018), UP, 0.18, 0.036, bands=False, colour="#9b8d7a")
    block("oak", "cable slide", top - 0.22, top, rect(at(2.0, 0.735), al, ac, 0.64, 0.33))
    block("oak", "cable slide", top - 0.22, top, rect(at(3.04, 0.345), al, ac, 0.53, 0.72))
    # The gate: two poles, a bar over them, braces in its corners.
    gate, high, half = -0.12, 2.4, 0.79
    feet = []
    for sg in (-1, 1):
        foot = tiles(0.1, sg * half)
        pole(foot + UP * 0.02, at(gate, sg * half, high + 0.16), 0.058, 0.05)
        feet.append(at(gate, sg * half, 0))
        lashing(at(gate + 0.05, sg * half, -0.1), al, UP, 0.04, 0.055, turns=2, tail=False)
    bar = high + 0.02
    pole(at(gate - 0.1, -half - 0.26, bar), at(gate - 0.1, half + 0.26, bar), 0.056, 0.053, tone=0.95)
    for sg in (-1, 1):
        lashing(at(gate - 0.05, sg * half, bar), ac, UP, 0.054, 0.051, r=0.0075, turns=4, tail=sg > 0)
        a, b = at(gate + 0.075, sg * half * 1.0, high - 0.62), at(gate - 0.02, sg * half * 0.24, bar + 0.04)
        pole(a, b, 0.036, 0.034, tone=0.95, sides=8)
        lashing(a + (b - a) * 0.06, b - a, UP, 0.036, 0.052, turns=2, tail=False)
        lashing(a + (b - a) * 0.94, b - a, ac, 0.036, 0.054, turns=2, tail=False)
    # Where it goes: the end of the bays before the church; the ground at its landing, the bales, the tripod and the block.
    A = at(gate - 0.1, 0, bar - 0.075)
    g0, g1, g2, g3 = 5.23, 5.25, 5.27, 5.295
    land = v3(527.0, g0, -757.4)
    way = unit(v3(land[0] - A[0], 0, land[2] - A[2]))
    side = unit(cross(way, UP))
    run = float((land - A) @ way)
    B = v3(land[0] + way[0] * 2.55, g2 + 1.5, land[2] + way[2] * 2.55)
    CABLES.append({"id": "slide", "a": r3(A), "b": r3(B), "sag": HANGS, "dip": 0.4, "drop": DROP, "deck": round(top, 3), "end": round(run, 3), "ground": g0})
    length = float((B - A) @ way)
    coil(A + UP * 0.075, ac, 0.057, 0.0075, 4, kind="fine_steel")
    # Stayed back along both slopes to a log across each, clear of the chimney.
    for sg in (-1, 1):
        q = at(gate - 0.1, sg * (half + 0.12), bar)
        log = tiles(4.7, sg * 1.35)
        n = r.slope(log)
        down = unit(cross(cross(UP, n), n))
        pole(log + n * 0.055 - down * 0.5, log + n * 0.055 + down * 0.5, 0.05, 0.048, tone=0.85)
        e = log + n * 0.06
        rope_path([q, q + (e - q) * 0.33 - UP * 0.03, q + (e - q) * 0.66 - UP * 0.03, e + n * 0.05], 0.0125, kind="rope", sides=6)
        coil(q, ac, 0.056, 0.0125, 3)
        coil(e, down, 0.05, 0.0125, 3)
    a, b = tiles(4.7, -1.2), tiles(4.7, 1.2)  # the two logs hold each other over the ridge
    ridge = v3(*(r.ridge_at(4.7) + UP * 0.05))
    rope_path([a + UP * 0.12, a + (ridge - a) * 0.5 + UP * 0.05, ridge, b + (ridge - b) * 0.5 + UP * 0.05, b + UP * 0.12], 0.0125, kind="rope", sides=6)
    # Below: a tripod with the cable over its crossing, and on down to the block.
    legs = [unit(way * math.cos(t) + side * math.sin(t)) for t in (math.radians(8), math.radians(128), math.radians(248))]
    for i, d in enumerate(legs):
        foot = B + d * 1.02
        foot[1] = g2 + 0.02
        o = unit(cross(UP, d)) * 0.055
        head = B - d * 0.3 + UP * ((B[1] - g2 - 0.02) * 0.3)
        pole(foot + o, head + o - UP * 0.055, 0.058, 0.05)
        block("pole", "cable slide", 5.1, g2 + 1.1, rect(foot - d * 0.2, d, unit(cross(UP, d)), 0.22, 0.07))
    lashing(B - UP * 0.07, unit(legs[0] * -1 + UP * 1.6), unit(legs[1] * -1 + UP * 1.6), 0.055, 0.055, r=0.008, turns=5)
    lashing(B - UP * 0.1, unit(legs[2] * -1 + UP * 1.6), side, 0.055, 0.05, r=0.008, turns=3, tail=False)
    for i in range(3):  # its feet are tied together, a hand over the ground
        p, q = B + legs[i] * 0.93, B + legs[(i + 1) % 3] * 0.93
        rope_path([v3(p[0], g2 + 0.23, p[2]), v3((p[0] + q[0]) / 2, g2 + 0.18, (p[2] + q[2]) / 2), v3(q[0], g2 + 0.23, q[2])], 0.0115, kind="rope", sides=6)
        coil(v3(p[0], g2 + 0.23, p[2]), UP, 0.057, 0.0115, 2)
    c = B + way * 2.05
    gy = g3
    f = v3(c[0], gy + 0.3, c[2])
    section("paint", f - side * 0.6, f + side * 0.6, UP, 0.3, 0.3, 0.035, lin("#8f8d88"), rings=3)
    for s_ in (-0.3, 0.3):  # its two knobs, and the lifting eye the cable is shackled to
        q = v3(c[0], gy + 0.6, c[2]) + side * s_
        loft("paint", [(q - UP * 0.01, way, side, np.full(12, 0.12)), (q + UP * 0.07, way, side, np.full(12, 0.1))], [lin("#8f8d88")] * 2, closed_caps=lin("#96948f"))
    eye = v3(c[0], gy + 0.62, c[2])
    coil(eye + UP * 0.05, side, 0.045, 0.009, 1.0, kind="fine_steel")
    rope_path([B, B + (eye + UP * 0.09 - B) * 0.5 - UP * 0.015, eye + UP * 0.09], 0.007, kind="steel", sides=6, colour="#8d9296")
    block("cement", "cable slide", 5.1, gy + 0.6, rect(c, side, way, 0.6, 0.3))
    # The bales you run into: two before the tripod, one over them.
    front = B - way * 1.28
    for sg in (-1, 1):
        bale(front + side * sg * 0.475, side, g1, turn=rnd.uniform(-0.05, 0.05))
    bale(front + way * 0.05, side, g1 + 0.36, turn=rnd.uniform(-0.09, 0.09))
    block("hedge", "straw bales", 5.1, g1 + 0.355, rect(front, side, way, 0.95, 0.23))
    block("hedge", "straw bales", g1 + 0.3, g1 + 0.715, rect(front + way * 0.05, side, way, 0.46, 0.22))
    # The trolley: two wheels between plates, a rope either side down to a bar of ash. It hangs where it waits.
    SITE = "trolley"
    d0 = 0.3
    t = d0 / length
    w = v3(A[0] + way[0] * d0, A[1] + (B[1] - A[1]) * t - 4 * HANGS * t * (1 - t), A[2] + way[2] * d0)
    slope = unit(way + UP * ((B[1] - A[1]) / length - 4 * HANGS * (1 - 2 * t) / length))
    square = unit(cross(side, slope)) if float(cross(side, slope)[1]) > 0 else -unit(cross(side, slope))
    for k in (-0.06, 0.06):  # the wheels run on it
        q = w + slope * k + square * 0.026
        rings = [(q + side * o, slope, square, np.full(14, rad)) for o, rad in ((-0.013, 0.03), (-0.009, 0.03), (-0.004, 0.021), (0.004, 0.021), (0.009, 0.03), (0.013, 0.03))]
        loft("steel", rings, [lin("#c9a24a")] * 6, closed_caps=lin("#b8933f"))
    for sg in (-1, 1):
        section("steel", w + side * sg * 0.018 - slope * 0.1 - square * 0.004, w + side * sg * 0.018 + slope * 0.1 - square * 0.004, side, 0.052, 0.0025, 0.001, lin("#b4483a"))
    ring_ = w - square * 0.075
    tube(ring_ - side * 0.028, ring_ + side * 0.028, 0.007, "steel", "#c4c7c9", sides=8)
    grip = v3(w[0], w[1] - (DROP - 2.02), w[2])
    pole(grip - side * 0.27, grip + side * 0.27, 0.0175, 0.0175, tone=1.15, sides=10, colour="#c0a375")
    for sg in (-1, 1):
        rope_path([ring_ + side * sg * 0.006, grip + side * sg * 0.17 + UP * 0.03, grip + side * sg * 0.2 + UP * 0.018], 0.007, kind="rope", sides=6)
        coil(grip + side * sg * 0.2, side, 0.0185, 0.007, 3, kind="rope")
    SITE = "site"


def gangway():
    """Two boards lashed side by side over the alley, from one gable end to the next, with a rope to hold on to."""
    global SITE
    SITE = "gangway"
    a, b = ARCHED.ridge_at(ARCHED.L), YELLOW.ridge_at(YELLOW.L)
    d = unit(v3(b[0] - a[0], 0, b[2] - a[2]))
    side = unit(cross(UP, d))
    p0, p1 = a - d * 0.85 + UP * 0.1, b + d * 0.75 + UP * 0.1
    p0[1], p1[1] = ARCHED.ridge + 0.075, YELLOW.ridge + 0.075
    for k in (-1, 0, 1):
        plank(p0 + side * k * 0.232, p1 + side * k * 0.232 + d * rnd.uniform(-0.05, 0.05), UP, 0.222, 0.045)
    L = float(np.linalg.norm(p1 - p0))
    dd = (p1 - p0) / L
    for i in range(int(L / 0.42)):  # battens to step on
        c = p0 + dd * (0.3 + i * 0.42) + UP * 0.034
        section("wood", c - side * 0.33, c + side * 0.33, UP, 0.02, 0.011, 0.003, lin("#8a7a62", rnd.uniform(0.85, 1.1)))
    for f in (0.17, 0.83):  # under it, where it lies on the ridges
        c = p0 + dd * L * f - UP * 0.045
        pole(c - side * 0.42, c + side * 0.42, 0.03, 0.03)
    posts = []
    for end, q in ((0, p0 + dd * 0.4), (1, p1 - dd * 0.35)):
        roof = (ARCHED, YELLOW)[end]
        f = q - side * 0.4
        foot = v3(f[0], roof.y(f), f[2])
        top = f + UP * 1.0
        pole(foot, top, 0.036, 0.033)
        lashing(f - side * -0.03 - UP * 0.02, dd, UP, 0.03, 0.036, turns=2)
        posts.append(top - UP * 0.07)
        coil(posts[-1], UP, 0.035, 0.011, 3)
    a, b = posts
    rope_path([a + (b - a) * t - UP * 0.16 * 4 * t * (1 - t) for t in np.linspace(0, 1, 11)], 0.0115, kind="rope", sides=6)
    # Walked on as steps of less than a hand's height.
    n = 8
    for i in range(n):
        c = p0 + dd * L * (i + 0.5) / n
        y = c[1] + 0.024
        block("oak", "gangway", y - 0.12, y, rect(v3(c[0], 0, c[2]), d, side, L / n / 2 + 0.01, 0.35))


# ------------------------------------------------------------------------------------------------ the shade where things meet
def occluders():
    """The roofs, walls and ground round all this, as plain planes: what stands on them is darker at its foot."""
    P, F = [], []

    def quad(*q):
        k = len(P)
        P.extend(q)
        F.extend(((k, k + 1, k + 2), (k, k + 2, k + 3)))
    for r in (LONG, ARCHED, YELLOW, SMALL, WHITE, GREY):
        lo, hi = r.at(0, 0), r.at(r.L, 0)
        for t0, t1 in ((-0.25, r.W / 2), (r.W + 0.25, r.W / 2)):
            c = [r.at(-0.15, t0), r.at(r.L + 0.15, t0), r.at(r.L + 0.15, t1), r.at(-0.15, t1)]
            quad(*[v3(q[0], r.y(q) if abs(t - r.W / 2) > 1e-6 else r.ridge, q[2]) for q, t in zip(c, (t0, t0, t1, t1))])
        for t in (0, r.W):
            a, b = r.at(0, t), r.at(r.L, t)
            quad(v3(a[0], 4, a[2]), v3(b[0], 4, b[2]), v3(b[0], r.e + 4.9, b[2]), v3(a[0], r.e + 4.9, a[2]))
    quad(v3(490, 4.66, -800), v3(560, 4.66, -800), v3(560, 4.66, -750), v3(490, 4.66, -750))
    for i in range(4):  # the café's four slopes
        a, b = CAFE.p[i], CAFE.p[(i + 1) % 4]
        s0, s1 = CAFE.ridge_at(0), CAFE.ridge_at(CAFE.L)
        t0, t1 = (s0, s1) if i == 0 else (s1, s1) if i == 1 else (s1, s0) if i == 2 else (s0, s0)
        quad(v3(a[0], CAFE.e + CAFE.sides[i][2], a[2]), v3(b[0], CAFE.e + CAFE.sides[i][2], b[2]), t1, t0)
        quad(v3(a[0], 5, a[2]), v3(b[0], 5, b[2]), v3(b[0], CAFE.e + 5.4, b[2]), v3(a[0], CAFE.e + 5.4, a[2]))
    for flat in (ANNEX, GARAGE):
        quad(*flat)
        for i in range(4):
            a, b = flat[i], flat[(i + 1) % 4]
            quad(v3(a[0], 4.8, a[2]), v3(b[0], 4.8, b[2]), b + UP * EDGE, a + UP * EDGE)
    quad(v3(525, 5.23, -759.6), v3(533.5, 5.26, -759.6), v3(533.5, 5.31, -753.8), v3(525, 5.27, -753.8))
    quad(v3(546, 5.65, -748), v3(549.8, 5.65, -748), v3(549.8, 5.65, -740), v3(546, 5.65, -740))
    quad(church(-13, -1.6), church(0, -1.6), church(0, 1.6), church(-13, 1.6))
    quad(church(-8.5, -1.62), church(-5.5, -1.62), church(-5.5, -1.62, 0.6), church(-8.5, -1.62, 0.6))
    return P, F


def shade(done):
    """Each corner's share of open sky within 0.7 m, from rays at everything here and the houses' planes."""
    P, F = occluders()
    k = len(P)
    P = [Vector(q) for q in P]
    F = [tuple(int(i) for i in f) for f in F]
    for name, (p, n, t, c, f) in done.items():
        if name.endswith(("_cloth", "_jute")):
            continue
        P += [Vector(q) for q in p]
        F += [tuple(int(i) + k for i in q) for q in f]
        k += len(p)
    tree = BVHTree.FromPolygons(P, F)
    rays = []
    m = 26
    for i in range(m):  # spread over the half sphere, more of them near its middle
        r, a = math.sqrt((i + 0.5) / m), i * 2.399963
        rays.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    out = {}
    for name, (p, n, t, c, f) in done.items():
        open_ = np.ones(len(p))
        if not name.endswith(("_cloth", "_jute")):
            key = np.round(np.concatenate([p * 200, n * 8], 1)).astype(int)
            _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
            got = np.empty(len(first))
            for j, i in enumerate(first):
                nn = Vector(n[i])
                a = nn.orthogonal().normalized()
                b = nn.cross(a)
                o = Vector(p[i]) + nn * 0.004
                hit = 0.0
                for x, y, z in rays:
                    h = tree.ray_cast(o, a * x + b * y + nn * z, 0.7)
                    if h[0] is not None:
                        hit += 1 - (h[3] / 0.7) ** 0.8
                got[j] = 1 - hit / m
            open_ = got[back.reshape(-1)]
        out[name] = open_
    return out


places()
DONE = {name: fix_winding(p) for name, p in PARTS.items()}
SHADE = shade(DONE)
parts = []
for name in sorted(DONE):
    P, N, T, C, F = DONE[name]
    o = SHADE[name][:, None]
    col = np.clip(C * (0.2 + 0.8 * o ** 1.2), 0, 1)
    T = T - np.floor(T.min(0))
    parts.append(dict(name=name, P=P, N=N, T=T, C=np.round(col * 255).astype(int), F=F))
data = {
    "_source": "tools/roofways.py (its docstring says what is what); heights are the game's own",
    "ladders": LADDERS, "ledges": LEDGES, "ropes": ROPES, "cables": CABLES, "blocks": BLOCKS,
}
text = json.dumps(data, separators=(",", ":")).replace('{"id"', '\n {"id"').replace('{"m"', '\n {"m"').replace('"ladders"', '\n"ladders"').replace('"ledges"', '\n"ledges"').replace('"ropes"', '\n"ropes"').replace('"cables"', '\n"cables"').replace('"blocks"', '\n"blocks"') + "\n"
if CHECK:
    for q in LADDERS + LEDGES + ROPES + CABLES:
        print(json.dumps(q))
tris, size = glb_out.write(str(ROOT / "web/public/models/roofways.glb"), [p for p in parts if "_fine_" not in p["name"]])
more, fine = glb_out.write(str(ROOT / "web/public/models/roofways_fine.glb"), [p for p in parts if "_fine_" in p["name"]])
tris.update(more)
(ROOT / "web/shared/roofways.json").write_text(text, encoding="utf-8", newline="\n")
print("roofways:", sum(tris.values()), "triangles,", size, "+", fine, "bytes;", len(BLOCKS), "blocks")
for k in sorted(tris):
    print(f"  {k}: {tris[k]}")
