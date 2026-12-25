"""The friends' house: a modern flat-roofed house on open ground by the country road west of Briel, a model of its own.

  blender -b -P tools/friends_house.py -- web/public/models/friends_house.glb

Not a house of the village (Yoshi, 20 Dec 2026: a friend's house, to stand somewhere on the map where it is in the way
of no real home). It stands on grass that the village's data leaves empty, 230 m from the nearest building: this tool
fails if a block, a roof, a tree or a cover of the village comes to lie in its plot, and the model's root says it
stands `alone` (it takes the place of no house of the data, as the cemetery).

A two-storey house of pale grey brick under a flat roof, 18.10 m along its front and 12.00 m deep: a long wing across the
back with three bays of glass to the garden, a deeper part on the right, and between them, in front, a recess under a
flat canopy for two cars and the way to the front door. Its sizes are from the reference images (private source
files, not in the repository); nothing of them is stored here but the numbers below, and nothing personal is modelled
(no number, name, letterbox or plate). The reference images give sizes and openings, the slim whitish brick with its
deep dark joints (tools/slim_brick.py), the slim posts in the long glass wall at the back, the canopy with its straight
steel edge on two round columns, the satin glass in the front door and the slats beside it. The anthracite frames and the
garden are this tool's own.
Materials are the game's own textures by name and tint, or flat colours per corner: no image is in the file.

This is the house as every preset draws it. What only a computer draws (Medium and up: rounded edges, garden furniture,
lamps, glass balustrades, the roof's panels) is a file of its own, tools/friends_house_fine.py, whose pieces take the
place of the plain ones here (`vh_plain_small`). The hedges, the lawn, the plants in the beds and the trees are the game's own
kinds, given as places in the root's extras (`hedges`, `lawn`, `plants`, `trees`).

It writes three files, with outside facts only: the model, data/friends_house.json (the frame, the floor, the storeys,
the outer walls and every opening: what a tool for an inside needs) and web/src/data/friends_house_shell.json (the
outside doors, the panes and the house as lumps, in the form of the brick house's shell).

The frame (every size below is in it): origin A, the front's left end seen from the road; u runs along the front to
the right, v into the house (the road lies at negative v); y is metres over the ground floor F. A world point is
A + u T + v N. The shell file uses world/walkIn.ts's frame: x = -u, z = v, turned by `a` round `o` = A. The house's own
sizes are given as on its plan, x from the left end of the front and y from the back (PLAN below turns them).

Mesh names follow world/villageHouses.ts (snow, wet ground and glass know them). The panes (`vh_glass`) and the
leaves of the outside doors (`vh_doors`) have `shut` in their material's extras, as the brick house's.
"""
import json
import math
import random
import sys
from collections import defaultdict
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = Path(args[0] if args else ROOT / "web/public/models/friends_house.glb").resolve()
DATA_OUT = ROOT / "data/friends_house.json"
SHELL_OUT = ROOT / "web/src/data/friends_house_shell.json"
VILLAGE = json.loads((ROOT / "web/src/data/village.json").read_text(encoding="utf-8"))
SIZES = json.loads((ROOT / "web/public/textures/sizes.json").read_text(encoding="utf-8"))
GROUND = json.loads((ROOT / "web/src/data/house_shell.json").read_text(encoding="utf-8"))["ground"]  # the game's flat ground (-0.1)

# --- the looks: one constant each, so a colour changes in one line --------------------------------------------------
BRICK = "#f4f1ea"  # the whitish facing brick's own texture, a breath warmer
BRICK_PHONE = "#d9d7d1"  # on a phone the neighbours' brick texture, tinted (one texture less to load)
FRAME = "#34383c"  # anthracite window and door frames, the doors
SILL = "#34383c"  # thin anthracite sills
COPING = "#383c40"  # the roof edge's coping
FASCIA = "#3a3e42"  # the canopy's edge: anthracite, as the coping
SOFFIT = "#d8c3a8"  # its underside: narrow timber boards (a tint over the slats' texture)
SLAT = "#9a7350"  # the slatted panel by the front door
STONE = "#8d8d88"  # thresholds
MEMBRANE = "#45474a"  # the roofs' membrane
STEEL = "#383c40"  # the canopy's columns
SLAB = "#c6c3bc"  # the terrace's and the path's large slabs
WOOD = "#6e4a32"
# The house is walked into: world/walkIn.ts takes the shell's solids (the lump while it is locked, the roof and its edge
# always), so the model carries no blocks of its own. True puts them back in the model (a house that is only looked at).
LUMPS_IN_MODEL = False

# --- the ground: the same centimetre grid and triangle diagonal as shared/terrain.mjs --------------------------------
GRID = json.loads((ROOT / "web/shared/terrain.json").read_text(encoding="utf-8"))
_DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
_H = []
_at = 0
for _j in range(GRID["nz"]):
    for _i in range(GRID["nx"]):
        if GRID["d"][_at] == "~":
            _r = sum(_DIGITS.index(GRID["d"][_at + k]) << (6 * (3 - k)) for k in (1, 2, 3)) - (1 << 17)
            _at += 4
        else:
            _r = _DIGITS.index(GRID["d"][_at]) - 32
            _at += 1
        _n, _nx = len(_H), GRID["nx"]
        _g = _H[_n - 1] + _H[_n - _nx] - _H[_n - _nx - 1] if _i and _j else _H[_n - 1] if _i else _H[_n - _nx] if _j else 0
        _H.append(_g + _r)


def terrain(x, z):
    gx = max(0, min((x - GRID["x0"]) / GRID["step"], GRID["nx"] - 1.000001))
    gz = max(0, min((z - GRID["z0"]) / GRID["step"], GRID["nz"] - 1.000001))
    i, j = int(gx), int(gz)
    u, v = gx - i, gz - j
    n, nx = j * GRID["nx"] + i, GRID["nx"]
    a, b = _H[n], _H[n + nx + 1]
    return (a + u * (_H[n + 1] - a) + v * (b - _H[n + 1]) if u >= v else a + v * (_H[n + nx] - a) + u * (b - _H[n + nx])) / 100


# --- the spot --------------------------------------------------------------------------------------------------------
# Open grass south of the country road west of Briel. The road's near edge runs 9 m in front of the house (v = -9).
A = Vector((-424.45, -397.09))
T = Vector((-0.9326, 0.3609)).normalized()  # along the front, to the right seen from the road
N = Vector((T.y, -T.x))  # into the house, away from the road
ROAD_V = -9.0

FT = 6.05  # the ground floor in the relief's heights: 12 to 26 cm over the grass under the house
F = FT + GROUND  # the same in the game's heights
Z0 = FT - terrain(*A)  # the model's heights are over the ground at its origin A


def world(u, v):
    return A + T * u + N * v


def g(u, v):
    """The relief at (u, v), over the floor."""
    return terrain(*world(u, v)) - FT


def wpt(u, v, nd=3):
    p = world(u, v)
    return [round(p.x, nd), round(p.y, nd)]


def shell_pt(u, v, nd=3):
    """walkIn.ts's frame: x = -u, z = v."""
    return [round(-u + 0.0, nd), round(v + 0.0, nd)]


# --- sizes (metres), as on the plan: x from the left end of the front, y from the back ---------------------------------
LEN, DEP = 18.10, 12.00
XW, YW = 12.60, 4.65  # the back wing: its right end, and its front left of the recess
XA, YA = 2.40, 7.00  # the recess's first step: the block with the side door
XB, YB = 7.20, 10.80  # its second step: the block with the front door
XR, YR = 11.95, 2.00  # the right part: its left side in front, and its back (2 m behind the wing's)
WALL = .40
STOREYS = {"ceiling": 2.70, "first": 3.10, "firstCeiling": 5.60}
DECK, TOP = 5.95, 6.25  # the flat roof and the top of its edge (6.45 over the ground)
HEAD = 2.40  # the ground floor's openings reach this high
SILL1 = STOREYS["first"] + .90  # the upper windows' sills
CAN0, CAN1 = 2.45, 2.80  # the canopy over the recess: its boards, its roof
CANF = 2.40  # its steel edge reaches this low
CANX = 1.00  # its left edge
BED_JOINT = .025  # a course of brick (62.5 mm) starts at the openings' heads (2.40 and 5.40): the wall's courses are counted from here
PAVE, TER = -.05, -.03  # the paving in front and the terrace behind, just under the floor


def PLAN(x, y):
    """A point of the plan in the frame."""
    return (x, DEP - y)


FOOT_PLAN = [(0, 0), (XW, 0), (XW, YR), (LEN, YR), (LEN, DEP), (XR, DEP), (XR, YB), (XB, YB), (XB, YA), (XA, YA), (XA, YW), (0, YW)]
FOOT = [PLAN(*q) for q in FOOT_PLAN]  # clockwise in (u, v): the outside lies on the left of each edge
OUTLINE = [wpt(u, v) for u, v in FOOT]
# The same in rectangles (x0, x1, y0, y1 on the plan), for the roof's deck.
BANDS = [(0, XW, 0, YR), (0, LEN, YR, YW), (XA, LEN, YW, YA), (XB, LEN, YA, YB), (XR, LEN, YB, DEP)]
# The canopy, in rectangles the same way.
CANOPY = [(CANX, XA, YW, DEP), (XA, XB, YA, DEP), (XB, XR, YB, DEP)]

_under = [terrain(*world(u + .5 * i, v + .5 * j)) for x0, x1, y0, y1 in BANDS for u, v in [PLAN(x0, y1)] for i in range(int((x1 - x0) * 2) + 1) for j in range(int((y1 - y0) * 2) + 1)]
if max(_under) > FT - .08 or min(_under) < FT - .4:
    raise ValueError(f"the ground under the friends' house is {min(_under):.2f} to {max(_under):.2f} now, its floor {FT}: the relief changed, review the house")

# --- geometry helpers ------------------------------------------------------------------------------------------------
def linear(hexcolor):
    h = hexcolor.lstrip("#")
    out = []
    for k in (0, 2, 4):
        c = int(h[k:k + 2], 16) / 255
        out.append(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)
    return tuple(out)


def newell(pts):
    n = [0.0, 0.0, 0.0]
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        n[0] += (a[1] - b[1]) * (a[2] + b[2])
        n[1] += (a[2] - b[2]) * (a[0] + b[0])
        n[2] += (a[0] - b[0]) * (a[1] + b[1])
    return n


def clip_half(poly, f):
    """The part of a polygon (2D points) where f(p) >= 0, f linear."""
    out = []
    for i, a in enumerate(poly):
        b = poly[(i + 1) % len(poly)]
        fa, fb = f(a), f(b)
        if fa >= 0:
            out.append(a)
        if (fa >= 0) != (fb >= 0):
            t = fa / (fa - fb)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def area(poly):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1])) / 2


def profile(points):
    """A piecewise linear function of s through (s, y) points (constant beyond the ends)."""
    if isinstance(points, (int, float)):
        return lambda s: points, []
    pts = sorted(points)

    def f(s):
        if s <= pts[0][0]:
            return pts[0][1]
        for (s0, y0), (s1, y1) in zip(pts, pts[1:]):
            if s <= s1:
                return y0 if s1 - s0 < 1e-9 else y0 + (y1 - y0) * (s - s0) / (s1 - s0)
        return pts[-1][1]
    return f, [s for s, _ in pts]



def offset(ring, d):
    """A ring's corners moved d to the right of each edge (for FOOT: inwards), mitred."""
    out = []
    for i, p in enumerate(ring):
        a, b = Vector(ring[i - 1]), Vector(ring[(i + 1) % len(ring)])
        t0, t1 = (Vector(p) - a).normalized(), (b - Vector(p)).normalized()
        n0, n1 = Vector((t0.y, -t0.x)), Vector((t1.y, -t1.x))
        q = Vector(p) + (n0 + n1) * (d / (1 + n0.dot(n1)))
        out.append((q.x, q.y))
    return out


class Opening:
    """A hole in a wall: s its middle along the wall, y its bottom, w by h (over the floor).
    kind: window, glazing (fixed glass to the floor), door (a smooth leaf; `satin`: a broad frame round satin glass), slide
    (sliding glass doors: leaf `move` slides, the others are fixed), glassdoor (one hinged glass leaf). splits: where its uprights stand, as parts of its
    width (else `cols` equal panes); joined: 'a' or 'b', the end where the next opening joins it (no reveal there)."""

    def __init__(self, name, s, y, w, h, kind="window", cols=1, rows=1, reveal=.16, sill=True, leaves=2, door=None, move=None, leaf=FRAME, splits=(), joined="", satin=False):
        self.__dict__.update(locals())
        del self.__dict__["self"]


class Home:
    def __init__(self, meshes):
        self.meshes = meshes
        self.faces = defaultdict(list)
        self.blocks = []
        self.walls = []
        self.openings = []
        self.run = 0.0  # metres of wall so far
        self.panes = []
        self.doors = []
        lows = [g(u, v) for u in (0, 4, 8, 12, 16, LEN) for v in (0, 4, 8, DEP)]
        self.foot = min(lows) - .35

    def vertex(self, p):
        w = T * p[0] + N * p[1]
        return (w.x, -w.y, p[2] + Z0)

    def way(self, n):
        w = T * n[0] + N * n[1]
        return Vector((w.x, -w.y, n[2])).normalized()

    # --- faces -----------------------------------------------------------------------------------------------------
    def poly(self, mesh, pts, facing=None, color=None, uv=None, normals=None):
        """A flat face. `uv`: its texture places in metres (else from the face's own axes); `normals`: a corner each, where it is part of a round shape."""
        if len(pts) < 3:
            return
        n = newell(pts)
        if n[0] ** 2 + n[1] ** 2 + n[2] ** 2 < 1e-10:
            return
        if facing is not None and n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] < 0:
            pts = pts[::-1]
            uv, normals = uv and uv[::-1], normals and normals[::-1]
        self.faces[mesh].append(([tuple(p) for p in pts], color, uv, normals))

    def box(self, mesh, u0, u1, d0, d1, y0, y1, color=None, bottom=False):
        self.prism(mesh, [(u0, d0), (u1, d0), (u1, d1), (u0, d1)], y0, y1, color, bottom=bottom)

    def prism(self, mesh, ring, y0, y1, color=None, top=True, bottom=False):
        ring = list(ring)
        if area(ring) < 0:
            ring.reverse()
        for i, a in enumerate(ring):
            b = ring[(i + 1) % len(ring)]
            self.poly(mesh, [(a[0], a[1], y0), (b[0], b[1], y0), (b[0], b[1], y1), (a[0], a[1], y1)], (b[1] - a[1], -(b[0] - a[0]), 0), color)
        if top:
            self.poly(mesh, [(u, d, y1) for u, d in ring], (0, 0, 1), color)
        if bottom:
            self.poly(mesh, [(u, d, y0) for u, d in ring], (0, 0, -1), color)

    def seg(self, mesh, a, b, width, y0, y1, color=None):
        t = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        n = Vector((t.y, -t.x)) * (width / 2)
        self.prism(mesh, [(a[0] + n.x, a[1] + n.y), (b[0] + n.x, b[1] + n.y), (b[0] - n.x, b[1] - n.y), (a[0] - n.x, a[1] - n.y)], y0, y1, color)

    def rod(self, mesh, a, b, r, sides=6, color=None, caps=True):
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        u = axis.cross(Vector((0, 0, 1)))
        if u.length < .01:
            u = axis.cross(Vector((1, 0, 0)))
        u.normalize()
        v = axis.cross(u)
        ring = lambda c: [c + r * (math.cos(i * math.tau / sides) * u + math.sin(i * math.tau / sides) * v) for i in range(sides)]
        ra, rb = ring(a), ring(b)
        for i in range(sides):
            j = (i + 1) % sides
            self.poly(mesh, [ra[i], ra[j], rb[j], rb[i]], (ra[i] + ra[j]) / 2 - a, color)
        if caps:
            self.poly(mesh, ra, -axis, color)
            self.poly(mesh, rb, axis, color)

    def tube(self, mesh, u, v, r, y0, y1, sides=20, color=None):
        """An upright round column with smooth sides (no ends)."""
        way = [(math.cos(i * math.tau / sides), math.sin(i * math.tau / sides)) for i in range(sides + 1)]
        for a, b in zip(way, way[1:]):
            self.poly(mesh, [(u + r * a[0], v + r * a[1], y0), (u + r * b[0], v + r * b[1], y0), (u + r * b[0], v + r * b[1], y1), (u + r * a[0], v + r * a[1], y1)],
                      (a[0] + b[0], a[1] + b[1], 0), color, normals=[(*a, 0), (*b, 0), (*b, 0), (*a, 0)])

    # --- walls -----------------------------------------------------------------------------------------------------
    def wall(self, name, a, b, out, top, openings=(), bottom=None, mesh="vh_brick", color=None):
        """The outer face of a wall on the plan line a to b, facing `out`, cut round its openings. `top`, `bottom`:
        metres over the floor, or (s, y) points along it (s from a)."""
        a, b = Vector(a), Vector(b)
        L = (b - a).length
        t = (b - a) / L
        n = Vector((t.y, -t.x))
        if n.dot(Vector(out)) < 0:
            n = -n
        N3, T3 = (n.x, n.y, 0), (t.x, t.y, 0)
        W = lambda s, y, dep=0.0: (a.x + t.x * s - n.x * dep, a.y + t.y * s - n.y * dep, y)
        # The brick runs on round the house's corners and into its reveals: one length along all walls, counted against
        # the way they go (from outside that is to the right), the courses from one height.
        run0 = self.run
        self.run += L
        U = lambda s, y: (-(run0 + s), y - BED_JOINT)
        topf, tops = profile(top)
        botf, bots = profile(self.foot if bottom is None else bottom)
        holes = [(o.s - o.w / 2, o.s + o.w / 2, o.y, o.y + o.h) for o in openings]
        xs = sorted({0.0, L, *[s for s in tops + bots if 0 < s < L], *[x for h in holes for x in h[:2] if 0 < x < L]})
        ys = sorted({y for h in holes for y in h[2:]})
        for x0, x1 in zip(xs, xs[1:]):
            if x1 - x0 < 1e-6:
                continue
            xm = (x0 + x1) / 2
            lo, hi = botf(xm), topf(xm)
            if hi <= lo + 1e-6:
                continue
            cuts = [lo] + [y for y in ys if lo < y < hi] + [hi]
            for y0, y1 in zip(cuts, cuts[1:]):
                ym = (y0 + y1) / 2
                if any(h[0] <= xm <= h[1] and h[2] <= ym <= h[3] for h in holes):
                    continue
                first, last = y0 == cuts[0], y1 == cuts[-1]
                rect = [(x0, y0 if not first else min(y0, botf(x0), botf(x1)) - 1), (x1, y0 if not first else min(y0, botf(x0), botf(x1)) - 1),
                        (x1, y1 if not last else max(y1, topf(x0), topf(x1)) + 1), (x0, y1 if not last else max(y1, topf(x0), topf(x1)) + 1)]
                if first:
                    ya, yb = botf(x0), botf(x1)
                    rect = clip_half(rect, lambda p: p[1] - (ya + (yb - ya) * (p[0] - x0) / (x1 - x0)))
                if last:
                    ya, yb = topf(x0), topf(x1)
                    rect = clip_half(rect, lambda p: (ya + (yb - ya) * (p[0] - x0) / (x1 - x0)) - p[1])
                if not first:
                    rect = clip_half(rect, lambda p: p[1] - y0)
                if not last:
                    rect = clip_half(rect, lambda p: y1 - p[1])
                if len(rect) >= 3 and abs(area(rect)) > 1e-5:
                    self.poly(mesh, [W(x, y) for x, y in rect], N3, color, uv=[U(x, y) for x, y in rect])
        self.walls.append({"name": name, "a": [round(a.x, 3), round(a.y, 3)], "b": [round(b.x, 3), round(b.y, 3)], "out": [round(n.x, 3), round(n.y, 3)]})
        for o in openings:
            self.opening(name, o, a, t, n, W, N3, T3, mesh, color, U)

    def wbox(self, W, N3, T3, mesh, s0, s1, y0, y1, d0, d1, color=None, back=False):
        """A box in a wall's own measures: s along it, y up, d into it (negative: in front of it)."""
        inn = (-N3[0], -N3[1], 0)
        self.poly(mesh, [W(s0, y0, d0), W(s1, y0, d0), W(s1, y1, d0), W(s0, y1, d0)], N3, color)
        if back:
            self.poly(mesh, [W(s0, y0, d1), W(s1, y0, d1), W(s1, y1, d1), W(s0, y1, d1)], inn, color)
        self.poly(mesh, [W(s0, y1, d0), W(s1, y1, d0), W(s1, y1, d1), W(s0, y1, d1)], (0, 0, 1), color)
        self.poly(mesh, [W(s0, y0, d0), W(s1, y0, d0), W(s1, y0, d1), W(s0, y0, d1)], (0, 0, -1), color)
        self.poly(mesh, [W(s0, y0, d0), W(s0, y1, d0), W(s0, y1, d1), W(s0, y0, d1)], (-T3[0], -T3[1], 0), color)
        self.poly(mesh, [W(s1, y0, d0), W(s1, y1, d0), W(s1, y1, d1), W(s1, y0, d1)], T3, color)


    def opening(self, wall, o, a, t, n, W, N3, T3, mesh, color, U):
        s0, s1, y0, y1, r = o.s - o.w / 2, o.s + o.w / 2, o.y, o.y + o.h, o.reveal
        fw, fr = .055, "vh_frames_small"
        plan = lambda s, d: (a.x + t.x * s - n.x * d, a.y + t.y * s - n.y * d)
        self.openings.append({"id": o.name, "wall": wall, "kind": o.kind, "a": [round(x, 3) for x in plan(s0, 0)], "b": [round(x, 3) for x in plan(s1, 0)],
                              "y0": round(y0, 3), "y1": round(y1, 3), "depth": r})
        # The reveal, in the wall's own stuff (none at an end where the next opening joins it)
        if "a" not in o.joined:
            self.poly(mesh, [W(s0, y0, 0), W(s0, y0, r), W(s0, y1, r), W(s0, y1, 0)], T3, color, uv=[U(s0, y0), U(s0 + r, y0), U(s0 + r, y1), U(s0, y1)])
        if "b" not in o.joined:
            self.poly(mesh, [W(s1, y0, 0), W(s1, y0, r), W(s1, y1, r), W(s1, y1, 0)], (-T3[0], -T3[1], 0), color, uv=[U(s1, y0), U(s1 - r, y0), U(s1 - r, y1), U(s1, y1)])
        self.poly(mesh, [W(s0, y1, 0), W(s1, y1, 0), W(s1, y1, r), W(s0, y1, r)], (0, 0, -1), color, uv=[U(s0, y1), U(s1, y1), U(s1, y1 - r), U(s0, y1 - r)])
        if not (o.sill and o.kind == "window"):
            self.poly(mesh, [W(s0, y0, 0), W(s1, y0, 0), W(s1, y0, r), W(s0, y0, r)], (0, 0, 1), color)

        def pane(sa, sb, ya, yb, depth=r):
            """A window's glass: drawn (shut) and listed for the shell, 2 cm thick just inside it."""
            self.poly("vh_glass", [W(sa, ya, depth), W(sb, ya, depth), W(sb, yb, depth), W(sa, yb, depth)], N3)
            self.panes.append({"p": [[plan(sa, depth - .02), plan(sb, depth - .02), plan(sb, depth), plan(sa, depth)]], "y0": round(ya, 3), "y1": round(yb, 3)})

        def frame(sa, sb, ya, yb, mesh_=fr, col=FRAME, d0=r - .07, d1=r):
            self.wbox(W, N3, T3, mesh_, sa, sa + fw, ya, yb, d0, d1, col)
            self.wbox(W, N3, T3, mesh_, sb - fw, sb, ya, yb, d0, d1, col)
            self.wbox(W, N3, T3, mesh_, sa + fw, sb - fw, ya, ya + fw, d0, d1, col)
            self.wbox(W, N3, T3, mesh_, sa + fw, sb - fw, yb - fw, yb, d0, d1, col)

        def leaf(sa, sb, depth, glass, swing=0.0, slide=0.0, color_=FRAME, satin=False):
            """An outside door's leaf for the shell (walkIn.ts's frame, heights over the floor)."""
            pa, pb = plan(sa, depth), plan(sb, depth)
            # Which face is outside: the normal of a-b (doors.ts: (-dz, dx)) against the wall's outward one.
            dx, dz = (-pb[0]) - (-pa[0]), pb[1] - pa[1]
            nx, nz = -dz, dx
            outward = nx * (-n.x) + nz * n.y > 0
            panel = {"a": shell_pt(*pa), "b": shell_pt(*pb), "offset": 0, "thickness": .05 if glass else .06, "glass": glass,
                     "outside": 1 if outward else -1, "color": color_}
            if swing:
                panel["swing"] = -swing if outward else swing  # inwards
            if slide:  # along the wall, in the shell's frame
                panel["slide"] = [round(-(t.x * slide), 3), round(t.y * slide, 3)]
            if satin:  # one satin pane in a broad frame, a long bar on both faces
                panel["frost"], panel["matte"], panel["colorOut"] = 1, True, color_
            elif glass:
                panel["frame"] = .07
                panel["colorOut"] = color_
                if not (swing or slide):
                    panel["handle"] = False  # a fixed leaf: no handle
            else:
                panel["handle"] = swing != 0
            return panel

        def glass_leaf(sa, sb, d):
            """A glass leaf's rails and glass, as drawn from afar."""
            self.wbox(W, N3, T3, "vh_doors", sa, sb, y0, y0 + .09, d - .05, d, FRAME)
            self.wbox(W, N3, T3, "vh_doors", sa, sb, y1 - fw - .07, y1 - fw, d - .05, d, FRAME)
            self.wbox(W, N3, T3, "vh_doors", sa, sa + .07, y0 + .09, y1 - fw - .07, d - .05, d, FRAME)
            self.wbox(W, N3, T3, "vh_doors", sb - .07, sb, y0 + .09, y1 - fw - .07, d - .05, d, FRAME)
            self.poly("vh_glass", [W(sa + .07, y0 + .09, d - .025), W(sb - .07, y0 + .09, d - .025), W(sb - .07, y1 - fw - .07, d - .025), W(sa + .07, y1 - fw - .07, d - .025)], N3)

        if o.kind in ("window", "glazing"):
            cuts = [0.0, *o.splits, 1.0] if o.splits else [c / o.cols for c in range(o.cols + 1)]
            for c0, c1 in zip(cuts, cuts[1:]):
                pane(s0 + o.w * c0, s0 + o.w * c1, y0, y1)
            frame(s0, s1, y0, y1)
            for c in cuts[1:-1]:
                x = s0 + o.w * c
                self.wbox(W, N3, T3, fr, x - .03, x + .03, y0 + fw, y1 - fw, r - .065, r, FRAME)
            for y in [y0 + o.h * c / o.rows for c in range(1, o.rows)]:
                self.wbox(W, N3, T3, fr, s0 + fw, s1 - fw, y - .02, y + .02, r - .06, r, FRAME)
            if o.sill:
                self.wbox(W, N3, T3, "vh_stone", s0 - .05, s1 + .05, y0 - .05, y0, -.03, r, SILL)
        elif o.kind == "door":
            frame(s0, s1, y0 - fw, y1, d0=r - .06)
            d = r + .02
            if o.satin:
                lo, hi = (s0 + fw, y0), (s1 - fw, y1 - fw)
                for sa, sb, ya, yb in ((lo[0], lo[0] + .1, lo[1], hi[1]), (hi[0] - .1, hi[0], lo[1], hi[1]), (lo[0] + .1, hi[0] - .1, lo[1], lo[1] + .13), (lo[0] + .1, hi[0] - .1, hi[1] - .11, hi[1])):
                    self.wbox(W, N3, T3, "vh_doors", sa, sb, ya, yb, d - .05, d, o.leaf)
                self.poly("vh_doors", [W(lo[0] + .1, lo[1] + .13, d - .025), W(hi[0] - .1, lo[1] + .13, d - .025), W(hi[0] - .1, hi[1] - .11, d - .025), W(lo[0] + .1, hi[1] - .11, d - .025)], N3, "#aeb4b2")
            else:
                self.wbox(W, N3, T3, "vh_doors", s0 + fw, s1 - fw, y0, y1 - fw, d - .05, d, o.leaf)
            hb = s1 - fw - .14  # an upright bar handle on two posts
            self.wbox(W, N3, T3, "vh_doors", hb - .015, hb + .015, y0 + .75, y0 + 1.55, d - .1, d - .075, "#8a8d90")
            for y in (y0 + .82, y0 + 1.48):
                self.wbox(W, N3, T3, "vh_doors", hb - .012, hb + .012, y - .012, y + .012, d - .075, d - .05, "#8a8d90")
            self.wbox(W, N3, T3, "vh_stone", s0 - .03, s1 + .03, y0 - .04, y0, -.04, r, STONE)
            self.doors.append({"id": o.door[0], "name": o.door[1], "level": "gf", "y0": round(y0, 3), "y1": round(y1 - fw, 3),
                               "panels": [leaf(s0 + fw, s1 - fw, d - .025, o.satin, swing=1.6, color_=o.leaf, satin=o.satin)]})
        elif o.kind == "glassdoor":
            frame(s0, s1, y0 - fw, y1, d0=r - .1)
            d = r - .02
            glass_leaf(s0 + fw, s1 - fw, d)
            self.wbox(W, N3, T3, "vh_stone", s0 - .03, s1 + .03, y0 - .04, y0, -.04, r, STONE)
            self.doors.append({"id": o.door[0], "name": o.door[1], "level": "gf", "y0": round(y0, 3), "y1": round(y1 - fw, 3),
                               "panels": [leaf(s0 + fw, s1 - fw, d - .025, True, swing=1.6)]})
        elif o.kind == "slide":
            frame(s0, s1, y0 - fw, y1, d0=r - .14)
            k = o.leaves
            lw = (o.w - 2 * fw) / k
            panels = []
            for c in range(k):
                sa = s0 + fw + lw * c - (.03 if c else 0)
                sb = s0 + fw + lw * (c + 1) + (.03 if c < k - 1 else 0)
                moving = c == (o.move if o.move is not None else k - 1)
                d = r - .03 if moving else r - .1  # the moving leaf runs in front of the fixed one(s)
                glass_leaf(sa, sb, d)
                panels.append(leaf(sa, sb, d - .025, True, slide=(-(lw - .06) if c else lw - .06) if moving else 0))
            self.doors.append({"id": o.door[0], "name": o.door[1], "level": "gf", "y0": round(y0, 3), "y1": round(y1 - fw, 3), "panels": panels})
            if o.sill:
                self.wbox(W, N3, T3, "vh_stone", s0 - .03, s1 + .03, y0 - .04, y0, -.04, r, STONE)

    # --- the plot --------------------------------------------------------------------------------------------------
    def surface(self, mesh, ring, height, cell=.5, color=None):
        """A surface over a plan ring at height(u, v), in cells (clipped to the ring)."""
        us, vs = [p[0] for p in ring], [p[1] for p in ring]
        u0, v0 = math.floor(min(us) / cell) * cell, math.floor(min(vs) / cell) * cell
        for i in range(int(math.ceil((max(us) - u0) / cell)) + 1):
            for j in range(int(math.ceil((max(vs) - v0) / cell)) + 1):
                a, b = u0 + i * cell, v0 + j * cell
                poly = list(ring)
                for f in (lambda p: p[0] - a, lambda p: a + cell - p[0], lambda p: p[1] - b, lambda p: b + cell - p[1]):
                    poly = clip_half(poly, f) if poly else poly
                if len(poly) >= 3 and abs(area(poly)) > 1e-4:
                    self.poly(mesh, [(u, v, height(u, v)) for u, v in poly], (0, 0, 1), color)

    def edge_faces(self, mesh, a, b, height, out, color=None, step=.5):
        """A face down from height(u, v) to below the ground along a to b, where the surface stands over the ground."""
        a, b = Vector(a), Vector(b)
        L = (b - a).length
        k = max(1, math.ceil(L / step))
        for i in range(k):
            p, q = a + (b - a) * (i / k), a + (b - a) * ((i + 1) / k)
            hp, hq = height(*p), height(*q)
            gp, gq = g(*p) - .12, g(*q) - .12
            if hp - gp < .13 and hq - gq < .13:
                continue
            self.poly(mesh, [(p.x, p.y, hp), (q.x, q.y, hq), (q.x, q.y, min(gq, hq - .05)), (p.x, p.y, min(gp, hp - .05))], (out[0], out[1], 0), color)

    def block(self, m, ring, y0, y1):
        """Something drawn here that stops a player, heights over the floor: in the model's `blocks` (over its origin's ground)."""
        self.blocks.append({"m": m, "p": [[wpt(u, v) for u, v in ring]], "y0": round(y0 + Z0, 3), "y1": round(y1 + Z0, 3)})

    def light_places(self):
        """Where each face lies in the picture of the evening's light (tools/friends_house_light.py): what lies in one plane together,
        the ground's parts as seen from above. Per mesh a place (0 to 1, the first row at the top) for each corner of each face."""
        groups = defaultdict(list)
        for name in LIT:
            for i, (pts, *_) in enumerate(self.faces.get(name, ())):
                n = Vector(newell(pts)).normalized()
                if min(p[2] for p in pts) > DECK - .1 or (name == "vh_stone" and n.z > .7 and abs(area([(p[0], p[1]) for p in pts])) > 1.5):
                    continue  # the roof, the bed under the slabs: nothing shines there
                if abs(n.z) > .7:
                    flat = [(p[0], p[1]) for p in pts]
                    key = (name, n.z > 0, 0 if name in ("vh_paving", "vh_soil", "vh_gravel", "vh_slabs") else round(pts[0][2], 1))
                else:
                    t = Vector((-n.y, n.x)).normalized()
                    flat = [(p[0] * t.x + p[1] * t.y, -p[2]) for p in pts]
                    key = (name, round(n.x, 1), round(n.y, 1), round(pts[0][0] * n.x + pts[0][1] * n.y, 2))
                groups[key].append((i, flat))
        charts = []
        for (name, *_), faces in groups.items():  # what lies apart in a plane goes apart
            boxes = [[min(q[0] for q in f), min(q[1] for q in f), max(q[0] for q in f), max(q[1] for q in f)] for _, f in faces]
            home = list(range(len(faces)))

            def root(i):
                while home[i] != i:
                    home[i] = home[home[i]]
                    i = home[i]
                return i
            for i in range(len(faces)):
                for j in range(i):
                    a, b = boxes[i], boxes[j]
                    if a[0] < b[2] + .3 and b[0] < a[2] + .3 and a[1] < b[3] + .3 and b[1] < a[3] + .3:
                        home[root(i)] = root(j)
            sets = defaultdict(list)
            for i in range(len(faces)):
                sets[root(i)].append(i)
            for s in sets.values():
                box = [min(boxes[i][0] for i in s), min(boxes[i][1] for i in s), max(boxes[i][2] for i in s), max(boxes[i][3] for i in s)]
                charts.append((name, box, [faces[i] for i in s]))
        W, H = LIGHT_SIZE
        scale = .7
        while True:  # the finest that fits
            size = lambda c: [math.ceil((c[1][q + 2] - c[1][q]) / (LIT[c[0]] * scale)) + 3 for q in (0, 1)]
            at, x, y, row = {}, 4, 0, 0
            for k in sorted(range(len(charts)), key=lambda k: -size(charts[k])[1]):
                w, hh = size(charts[k])
                if x + w > W:
                    x, y, row = 0, y + row, 0
                if y + hh > H or w > W:
                    break
                at[k] = (x, y)
                x, row = x + w, max(row, hh)
            if len(at) == len(charts):
                break
            scale *= 1.02
        places = defaultdict(dict)
        for k, (name, box, faces) in enumerate(charts):
            px = LIT[name] * scale
            for i, flat in faces:
                places[name][i] = [((at[k][0] + 1.5 + (a - box[0]) / px) / W, (at[k][1] + 1.5 + (b - box[1]) / px) / H) for a, b in flat]
        print(f"light: {len(charts)} pieces, {LIT['vh_brick'] * scale * 100:.1f} cm a texel on the brick")
        return places

    # --- out -------------------------------------------------------------------------------------------------------
    def export(self, extras):
        places = self.light_places()
        bpy.ops.wm.read_factory_settings(use_empty=True)
        root = bpy.data.objects.new("friends_house", None)
        bpy.context.collection.objects.link(root)
        root["origin"] = [round(A.x, 4), round(A.y, 4)]
        for k, v in extras.items():
            root[k] = v
        triangles = 0
        report = []
        for name in sorted(self.faces):
            polygons = self.faces[name]
            spec = self.meshes[name]
            texture, tint = spec.get("texture"), spec.get("tint", "#ffffff")
            mat = bpy.data.materials.new(name)
            rgb = linear(tint)
            mat.diffuse_color = (*rgb, 1)
            mat.use_nodes = True
            shader = mat.node_tree.nodes.get("Principled BSDF")
            shader.inputs["Base Color"].default_value = (*rgb, 1)
            shader.inputs["Roughness"].default_value = spec.get("rough", .88)
            shader.inputs["Metallic"].default_value = spec.get("metal", 0)
            if spec.get("shut"):
                mat["shut"] = 1  # world/walkIn.ts shows it only from afar
            if texture:
                mat["texture"], mat["tint"] = texture, tint
                for key in ("normalScale", "phone", "shades", "matte"):
                    if key in spec:
                        mat[key] = spec[key]
            mesh = bpy.data.meshes.new(name)
            verts, idx = [], []
            for pts, *_ in polygons:
                idx.append(list(range(len(verts), len(verts) + len(pts))))
                verts.extend(self.vertex(p) for p in pts)
            mesh.from_pydata(verts, [], idx)
            mesh.update()
            mesh.materials.append(mat)
            if texture:
                uv = mesh.uv_layers.new(name="UVMap")
                assert texture in SIZES
                for poly, (_, _, own, _) in zip(mesh.polygons, polygons):
                    if own:
                        for k, q in zip(poly.loop_indices, own):
                            uv.data[k].uv = (round(q[0], 4), round(q[1], 4))
                        continue
                    nrm = poly.normal
                    u = Vector((T.x, -T.y, 0)) if abs(nrm.z) > .97 else Vector((0, 0, 1)).cross(nrm).normalized()  # lying faces along the house
                    v = nrm.cross(u)
                    for k in poly.loop_indices:
                        p = mesh.vertices[mesh.loops[k].vertex_index].co
                        uv.data[k].uv = (round(p.dot(v), 4), round(p.dot(u), 4)) if spec.get("turn") else (round(p.dot(u), 4), round(p.dot(v), 4))
            if name in LIT:  # a second layer: where each corner lies in the evening light's picture
                if not texture:
                    mesh.uv_layers.new(name="UVMap")
                layer = mesh.uv_layers.new(name="Light")
                for i, poly in enumerate(mesh.polygons):
                    for k, q in zip(poly.loop_indices, places[name].get(i, ((0, 0),) * len(poly.loop_indices))):
                        layer.data[k].uv = (round(q[0], 5), round(1 - q[1], 5))
            if (not texture or spec.get("shades")) and any(c for _, c, *_ in polygons):
                colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="CORNER")
                node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
                node.layer_name = "Color"
                mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
                for poly, (_, c, *_) in zip(mesh.polygons, polygons):
                    col = (*linear(c or ("#ffffff" if texture else tint)), 1)
                    for k in poly.loop_indices:
                        colors.data[k].color = col
            if any(q[3] for q in polygons):  # round shapes: their corners' own normals, the flat faces' elsewhere
                own = []
                for poly, (*_, ns) in zip(mesh.polygons, polygons):
                    for i in range(len(poly.loop_indices)):
                        own.append(tuple(self.way(ns[i])) if ns else tuple(poly.normal))
                mesh.normals_split_custom_set(own)
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.collection.objects.link(obj)
            obj.parent = root
            mesh.calc_loop_triangles()
            triangles += len(mesh.loop_triangles)
            report.append(f"{name} {len(mesh.loop_triangles)}")
        OUT.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_extras=True, export_yup=True,
                                  export_vertex_color="MATERIAL", export_cameras=False, export_lights=False)
        print(f"friends_house: {triangles} triangles, {len(self.faces)} meshes, {OUT.stat().st_size} bytes; " + ", ".join(report))



# ======================================================================================================================
MESHES = {
    "vh_brick": {"texture": "slim_brick", "tint": BRICK, "normalScale": 1.0, "phone": ["nb_brick", BRICK_PHONE]},
    "vh_paving": {"texture": "street_pavers", "tint": "#8f8c86"},  # the drive's concrete pavers
    "vh_slabs": {"texture": "microcement", "tint": SLAB, "shades": True, "normalScale": .5},  # large slabs, each its own shade
    "vh_gravel": {"texture": "gravel", "tint": "#8f949c", "matte": True},  # grey chippings along the walls and on the roof
    "vh_soil": {"texture": "gravel", "tint": "#756f6d", "matte": True},  # the bark on the beds: times its brown texture about .085, .06, .042
    "vh_soffit": {"texture": "cladding", "tint": SOFFIT},
    "vh_trim": {"tint": "#ffffff", "rough": .82},
    "vh_stone": {"tint": "#ffffff", "rough": .9},
    "vh_glass": {"tint": "#3f4a4b", "rough": .2, "metal": .2, "shut": True},
    "vh_doors": {"tint": "#ffffff", "rough": .6, "shut": True},
    "vh_frames_small": {"tint": "#ffffff", "rough": .6},
    "vh_metal_small": {"tint": "#ffffff", "rough": .45, "metal": .4},
    "vh_wood_small": {"tint": "#ffffff", "rough": .75},
    "vh_plain_small": {"tint": "#ffffff", "rough": .8},  # the garden's furniture in plain shapes, where the finer file isn't drawn
}

# What the lamps and the windows shine on in the evening, and the metres a texel of the picture of their light
# (tools/friends_house_light.py) covers there, before it is fitted; the picture's size (its right half has the daylight).
LIT = {"vh_brick": .045, "vh_slabs": .045, "vh_paving": .06, "vh_soil": .07, "vh_gravel": .07, "vh_soffit": .045, "vh_trim": .05, "vh_wood_small": .04, "vh_stone": .05}
LIGHT_SIZE = (1024, 512)

h = Home(MESHES)


def wall(name, pa, pb, openings=()):
    """An outer wall on the plan line pa to pb, the house on the right hand; `openings`: (opening, lo, hi), lo to hi its
    span along the wall in the plan's own x or y."""
    a, b = Vector(PLAN(*pa)), Vector(PLAN(*pb))
    t = (b - a).normalized()
    k = 0 if abs(pb[0] - pa[0]) > abs(pb[1] - pa[1]) else 1
    placed = []
    for o, lo, hi in openings:
        s0, s1 = sorted((abs(lo - pa[k]), abs(hi - pa[k])))
        o.s, o.w = (s0 + s1) / 2, s1 - s0
        placed.append(o)
    h.wall(name, tuple(a), tuple(b), (-t.y, t.x), TOP, placed)


win = lambda name, cols=1, y=SILL1, height=1.40, **kw: Opening(name, 0, y, 0, height, cols=cols, **kw)
glass = lambda name, height=HEAD, **kw: Opening(name, 0, 0, 0, height, "glazing", **kw)

# --- the walls, round the house from its back left corner -------------------------------------------------------------
# The back wing: three bays of glass to the garden, the middle one sliding (its leaf on the left, seen from the garden,
# runs to the right); three windows upstairs.
wall("back", (0, 0), (XW, 0), [
    (glass("back-glass-1"), 1.80, 4.73),
    (Opening("back-door", 0, 0, 0, HEAD, "slide", leaves=2, move=1, door=("fh-back", "sliding door")), 4.87, 7.73),
    (glass("back-glass-2"), 7.87, 10.80),
    (win("back-f1-1", 2), 1.80, 3.80), (win("back-f1-2", 2), 5.30, 7.30), (win("back-f1-3", 2), 8.80, 10.80),
])
for x in (4.80, 7.80):  # between the bays: slim posts, anthracite as the frames (brick shows only above the glass)
    pu, pv = PLAN(x, 0)
    h.box("vh_metal_small", pu - .075, pu + .075, pv, pv + .015, 0, HEAD, FRAME)
wall("wing-end", (XW, 0), (XW, YR))
# The right part's back: a glass door beside the wing and two fixed panes; a long window upstairs.
wall("back-right", (XW, YR), (LEN, YR), [
    (Opening("garden-door", 0, 0, 0, HEAD, "glassdoor", door=("fh-garden", "garden door"), joined="b"), XW + .03, 13.60),
    (glass("garden-glass", cols=2, joined="a"), 13.60, 17.65),
    (win("back-f1-4", 4), XW + .05, 16.60),
])
# The right side: a pane to the floor by the back corner, another in two unequal parts further on; a slim window upstairs.
wall("right", (LEN, YR), (LEN, DEP), [
    (glass("right-gf-1"), 2.45, 4.45),
    (glass("right-gf-2", splits=(.25,)), 8.50, 10.50),
    (win("right-f1"), 7.00, 7.50),
])
# The front of the right part: blind below, three slim windows from the floor upstairs (a sheet of clear glass in front
# of each guards the fall: tools/friends_house_fine.py).
wall("front-right", (LEN, DEP), (XR, DEP), [(win(f"front-f1-{i + 1}", y=STOREYS["first"], height=2.30), x, x + .50) for i, x in enumerate((16.40, 15.40, 14.40))])
wall("recess-right", (XR, DEP), (XR, YB))
wall("front-door-wall", (XR, YB), (XB, YB), [(Opening("front-door", 0, 0, 0, HEAD, "door", reveal=.18, door=("fh-front", "front door"), satin=True), 10.35, 11.35)])
wall("recess-mid", (XB, YB), (XB, YA), [(win("mid-f1"), 7.05, 7.55)])
wall("side-door-wall", (XB, YA), (XA, YA), [(Opening("side-door", 0, 0, 0, HEAD, "door", reveal=.18, door=("fh-side", "side door")), 4.00, 5.00)])
wall("recess-left", (XA, YA), (XA, YW), [(win("left-f1", y=STOREYS["first"], height=2.30), 4.70, 5.40)])
wall("wing-front", (XA, YW), (0, YW))
wall("left", (0, YW), (0, 0), [(glass("left-gf", height=2.30), 1.20, 3.45)])

# The posts between the back's bays and the corner where the right part's two panes meet: anthracite, as the frames.
for x0, x1 in ((4.60, 4.90), (7.70, 8.00)):
    h.box("vh_trim", x0 - .005, x1 + .005, DEP - .16, DEP + .012, 0, HEAD, FRAME)
h.box("vh_trim", 17.645, LEN + .012, DEP - YR - .455, DEP - YR + .012, 0, HEAD, FRAME)
# Beside the front door a panel of upright timber slats on a dark ground.
vd = DEP - YB
h.box("vh_trim", 11.35, XR, vd - .008, vd, -.3, CAN0, "#1d1f20")
for i in range(8):
    x = 11.362 + i * .0745
    h.box("vh_wood_small", x, x + .045, vd - .055, vd - .012, -.3, CAN0, SLAT)
# A slim light on the wall left of the front door (its glass glows at night: world/uplights.ts).
LU = 10.12
h.box("vh_metal_small", LU - .04, LU + .04, vd - .06, vd, 1.75, 2.05, FRAME)
h.box("vh_frames_small", LU - .03, LU + .03, vd - .075, vd - .06, 1.78, 2.02, "#e9e2cf")
# The downpipe of the high roof beside the side door's block, from a small box under the roof's edge into the canopy.
h.tube("vh_metal_small", XA - .065, 5.5, .04, CAN1, 5.72, 12, FASCIA)
h.box("vh_metal_small", XA - .15, XA, 5.4, 5.6, 5.72, 5.95, FASCIA, bottom=True)

# --- the roof: grey chippings inside a brick edge under a thin anthracite coping ----------------------------------------------
for x0, x1, y0, y1 in BANDS:
    (u0, v1), (u1, v0) = PLAN(x0, y0), PLAN(x1, y1)
    h.poly("vh_gravel", [(u0, v0, DECK), (u1, v0, DECK), (u1, v1, DECK), (u0, v1, DECK)], (0, 0, 1))
INNER, OUTER, LIP = offset(FOOT, .30), offset(FOOT, -.025), offset(FOOT, .31)
for i in range(len(FOOT)):
    j = (i + 1) % len(FOOT)
    t = (Vector(FOOT[j]) - Vector(FOOT[i])).normalized()
    h.poly("vh_stone", [(*INNER[i], DECK), (*INNER[j], DECK), (*INNER[j], TOP - .04), (*INNER[i], TOP - .04)], (t.y, -t.x, 0), MEMBRANE)
    h.prism("vh_trim", [OUTER[i], OUTER[j], LIP[j], LIP[i]], TOP - .04, TOP + .02, COPING, bottom=True)

# --- the canopy over the recess: a straight steel edge round it, boards under it, two round steel columns ---------------------
for x0, x1, y0, y1 in CANOPY:
    (u0, v1), (u1, v0) = PLAN(x0, y0), PLAN(x1, y1)
    h.poly("vh_stone", [(u0, v0, CAN1), (u1, v0, CAN1), (u1, v1, CAN1), (u0, v1, CAN1)], (0, 0, 1), MEMBRANE)
    h.poly("vh_soffit", [(u0, v0, CAN0), (u1, v0, CAN0), (u1, v1, CAN0), (u0, v1, CAN0)], (0, 0, -1))
    h.block("concrete", [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], CAN0, CAN1)
vw = DEP - YW
for u0, u1, v0, v1 in ((CANX, XR, 0, .05), (CANX, CANX + .05, .05, vw)):  # its edge, front and left, and the coping on it
    h.box("vh_trim", u0, u1, v0, v1, CANF, CAN1 + .015, FASCIA, bottom=True)
h.box("vh_trim", CANX - .015, XR, -.015, .12, CAN1 + .015, CAN1 + .035, COPING, bottom=True)
h.box("vh_trim", CANX - .015, CANX + .12, .12, vw, CAN1 + .015, CAN1 + .035, COPING, bottom=True)
POSTS = [(1.15, .45), (1.15, 5.10)]
POST_R = .085
for u, v in POSTS:
    h.tube("vh_trim", u, v, POST_R, g(u, v) - .15, CAN0, 20, STEEL)
    s = POST_R * .9
    h.block("steel", [(u - s, v - s), (u + s, v - s), (u + s, v + s), (u - s, v + s)], g(u, v) - .15, CAN0)

# --- the plot -------------------------------------------------------------------------------------------------------
PLOT = [(-5.5, ROAD_V + .1), (23.6, ROAD_V + .1), (23.6, 25.0), (-5.5, 25.0)]  # the house's plot: the village's trees in it give way


def in_ring(p, ring):
    hit = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > p[1]) != (y1 > p[1]) and p[0] < (x1 - x0) * (p[1] - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


_plot = [tuple(wpt(u, v)) for u, v in PLOT]
_rings = [(p["m"], p["p"][0]) for p in VILLAGE["prisms"]] + [("roof", r["p"][0] if isinstance(r["p"][0][0], list) else r["p"]) for r in VILLAGE["roofs"]]
_taken = [m for m, ring in _rings if any(in_ring(q, _plot) for q in ring)] + ["tree" for t in VILLAGE["trees"] if in_ring((t["x"], t["z"]), _plot)]
if _taken:
    raise ValueError(f"the village has {sorted(set(_taken))} in the friends' house's plot now: the data changed, review its spot")


def paved_h(u, v):
    """The paving: from the road's edge up to just under the floor over its first four metres, then level."""
    edge = g(u, ROAD_V) + .03
    k = max(0.0, min(1.0, (v - ROAD_V) / 4.0))
    return max(edge + (PAVE - edge) * k, g(u, v) + .035)


def shade_of(rng, lo=.86, hi=1.0):
    """A slab's own shade of grey: a colour that dims its texture."""
    k = lo + (hi - lo) * rng.random()
    return "#" + "".join(f"{round(255 * min(1, k * w)):02x}" for w in (1, .995 + .01 * rng.random(), .985 + .02 * rng.random()))


def slab(ring, tops, thick, rng, sides=(0, 1, 2, 3), foot=.03):
    """A large slab, its corners at the heights `tops`: its faces with a place of their own in the texture, and under its
    outer edges (`sides`) a dark step back to the ground, so that it seems to float."""
    col, du, dv = shade_of(rng), rng.random() * 2, rng.random() * 2
    P = [(*q, y) for q, y in zip(ring, tops)]
    h.poly("vh_slabs", P, (0, 0, 1), col, uv=[(q[0] + du, q[1] + dv) for q in ring])
    cu, cv = sum(q[0] for q in ring) / 4, sum(q[1] for q in ring) / 4
    for i in sides:
        a, b = P[i], P[(i + 1) % 4]
        out = (b[1] - a[1], -(b[0] - a[0]), 0)
        if out[0] * ((a[0] + b[0]) / 2 - cu) + out[1] * ((a[1] + b[1]) / 2 - cv) < 0:
            out = (-out[0], -out[1], 0)
        ln = math.hypot(out[0], out[1])
        h.poly("vh_slabs", [a, b, (*b[:2], b[2] - thick), (*a[:2], a[2] - thick)], out, col, uv=[(du, a[2]), (du + ln, b[2]), (du + ln, b[2] - thick), (du, a[2] - thick)])
        ia, ib = ((p[0] - out[0] / ln * foot, p[1] - out[1] / ln * foot) for p in (a, b))
        h.poly("vh_stone", [(*ia, a[2] - thick), (*ib, b[2] - thick), (*ib, min(g(*ib) - .1, b[2] - thick - .02)), (*ia, min(g(*ia) - .1, a[2] - thick - .02))], out, "#3b3a37")


def strip(u0, u1, v0, v1, mesh="vh_gravel", lift=.035, cell=.5, bump=0.0):
    """A strip of chippings or a bed on the relief; `bump`: how far its middle stands over its edge."""
    ring = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    wide = min(u1 - u0, v1 - v0) / 2
    h.surface(mesh, ring, lambda u, v: g(u, v) + lift + bump * min(1.0, min(u - u0, u1 - u, v - v0, v1 - v) / wide * 1.6), cell=cell)


def steel_edge(a, b, high=.045):
    """A thin steel edge between chippings or a bed and the lawn, along the relief."""
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    k = max(1, math.ceil(L / 1.5))
    for i in range(k):
        p, q = ((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for f in (i / k, (i + 1) / k))
        y = (g(*p) + g(*q)) / 2
        h.seg("vh_metal_small", p, q, .008, y - .06, y + high, "#3f3a36")


LAP = .2  # onto the road's edge, which does not run quite straight
# Concrete pavers from the road to the two places under the canopy, and under it along to the front door; a flush kerb on
# both sides of the drive.
DRIVE1 = 7.6
PAVED = [(CANX, ROAD_V - LAP), (DRIVE1, ROAD_V - LAP), (DRIVE1, -.15), (XR, -.15), (XR, DEP - YB), (XB, DEP - YB), (XB, DEP - YA), (XA, DEP - YA), (XA, DEP - YW), (CANX, DEP - YW)]
h.surface("vh_paving", PAVED, paved_h, cell=1.0)
KERB = .1
for u0, u1, v0, v1 in ((CANX - KERB, CANX, ROAD_V - LAP, DEP - YW), (DRIVE1, DRIVE1 + KERB, ROAD_V - LAP, -.15), (DRIVE1, XR, -.15 - KERB, -.15)):
    h.surface("vh_stone", [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], lambda u, v: paved_h(u, v) + .008, cell=1.0, color="#8f8d88")
for a, b, out in (((CANX - KERB, ROAD_V - LAP), (CANX - KERB, DEP - YW), (-1, 0)), ((DRIVE1 + KERB, ROAD_V - LAP), (DRIVE1 + KERB, -.15 - KERB), (1, 0)), ((DRIVE1 + KERB, -.15 - KERB), (XR, -.15 - KERB), (0, -1))):
    h.edge_faces("vh_stone", a, b, lambda u, v: paved_h(u, v) + .008, out, "#8f8d88")
# A slot drain across the drive before the canopy.
h.box("vh_metal_small", CANX, DRIVE1, -.36, -.24, PAVE - .03, PAVE + .004, "#3a3c3e")
# Its blocks for walking and driving on: strips half a metre deep up the rise, then the level parts.
for k in range(-1, 8):
    v0 = ROAD_V + k * .5
    for u0, u1 in ((CANX, 4.3), (4.3, DRIVE1)):
        um, vm = (u0 + u1) / 2, v0 + .25
        h.block("pave_grey", [(u0, v0), (u1, v0), (u1, v0 + .5), (u0, v0 + .5)], min(g(um, vm), paved_h(um, vm)) - .4, paved_h(um, vm))
for u0, u1, v0, v1 in ((CANX, DRIVE1, ROAD_V + 4, 0), (DRIVE1, XR, -.15, 0), (XB, XR, 0, DEP - YB), (XA, XB, 0, DEP - YA), (CANX, XA, 0, DEP - YW)):
    h.block("pave_grey", [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], PAVE - .7, PAVE)

# A path of large slabs from the road to the front door, a hand's width of lawn between them.
PATH_U, PATH_W, PATH_L, PATH_GAP = 10.85, 1.6, 1.0, .1
rng = random.Random("path")
path_h = lambda v: (g(PATH_U, ROAD_V) + .06) + (PAVE + .005 - g(PATH_U, ROAD_V) - .06) * max(0.0, min(1.0, (v - ROAD_V) / 7.0))
v = -.15 - KERB - .03
while v - PATH_L > ROAD_V + .15:
    lo, hi = v - PATH_L, v
    u0, u1 = PATH_U - PATH_W / 2, PATH_U + PATH_W / 2
    top = [max(path_h(q), g(p, q) + .04) for p, q in ((u0, lo), (u1, lo), (u1, hi), (u0, hi))]
    slab([(u0, lo), (u1, lo), (u1, hi), (u0, hi)], top, .07, rng)
    h.block("pave_light", [(u0, lo), (u1, lo), (u1, hi), (u0, hi)], min(top) - .4, sum(top) / 4)
    v = lo - PATH_GAP

# Large pale slabs behind the house, about 90 cm square with open joints: 3.5 m deep behind the wing, to the same line
# behind the right part.
TV = DEP + 3.5
TILE_U, TILE_V, GAP = LEN / 20, 3.5 / 4, .006
rng = random.Random("terrace")
for u0, u1, v0, v1 in ((0, XW, DEP, TV), (XW, LEN, DEP - YR, TV)):  # what shows in the joints
    h.poly("vh_stone", [(u0 + .04, v0, TER - .012), (u1 - .04, v0, TER - .012), (u1 - .04, v1 - .04, TER - .012), (u0 + .04, v1 - .04, TER - .012)], (0, 0, 1), "#2b2a28")
row_v = [DEP - YR, DEP - 2 * TILE_V, DEP - TILE_V, *[DEP + TILE_V * k for k in range(5)]]
for v0, v1 in zip(row_v, row_v[1:]):
    for k in range(20):
        u0, u1 = k * TILE_U, (k + 1) * TILE_U
        if v1 <= DEP + 1e-6:  # behind the right part only, from the wing's end on
            if u1 <= XW + .02:
                continue
            u0 = max(u0, XW)
        ring = [(u0 + (GAP / 2 if u0 > .01 else 0), v0 + GAP / 2), (u1 - (GAP / 2 if k < 19 else 0), v0 + GAP / 2), (u1 - (GAP / 2 if k < 19 else 0), v1 - (GAP / 2 if v1 < TV - .01 else 0)), (u0 + (GAP / 2 if u0 > .01 else 0), v1 - (GAP / 2 if v1 < TV - .01 else 0))]
        sides = [i for i, edge in enumerate((False, k == 19, v1 > TV - .01, u0 < .01)) if edge]
        slab(ring, [TER] * 4, .04, rng, sides)
for u0, u1, v0, v1 in ((0, XW, DEP, TV), (XW, LEN, DEP - YR, TV)):
    h.block("pave_light", [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], TER - .7, TER)

# Grey chippings along the walls that stand in the garden, behind a steel edge.
for u0, u1, v0, v1 in ((-.42, 0, DEP - YW - .42, DEP), (0, CANX - KERB, DEP - YW - .42, DEP - YW), (LEN, LEN + .42, 0, DEP - YR)):
    strip(u0, u1, v0, v1)
for a, b in (((-.42, DEP), (-.42, DEP - YW - .42)), ((-.42, DEP - YW - .42), (CANX - KERB, DEP - YW - .42)), ((LEN + .42, 0), (LEN + .42, DEP - YR))):
    steel_edge(a, b)

# The beds, under bark, and what grows in them (kinds of world/frontGardens.ts Plant: 0 a clipped box ball, 1 a leafy
# evergreen, 2 a low mound, 3 a dry ornamental grass, 4 a columnar conifer). Each bed drawn from the same few kinds: grasses
# in drifts with box balls between them and heather along the edge.
BEDS = {
    "front": (7.95, 9.8, -8.2, -.55),
    "wall": (XR + .02, LEN + .42, -1.55, 0),
    "terrace": (.0, 4.4, TV + .12, TV + 1.35),
    "side": (LEN + .12, LEN + 1.3, DEP - YR + .4, TV - .1),
    "corner": (-4.75, -1.6, 18.2, 22.2),
}
plants = []


def grow(kind, u, v, tall, wide, rng, tone=None):
    x, z = wpt(u, v)
    plants.append({"kind": kind, "x": x, "z": z, "h": round(tall, 2), "w": round(wide, 2), "turn": round(rng.random() * math.tau, 2), "tone": round(rng.random() if tone is None else tone, 2)})


for name, (u0, u1, v0, v1) in BEDS.items():
    strip(u0, u1, v0, v1, "vh_soil", .03, .45, .05)
    rng = random.Random(name)
    long_u = u1 - u0 > v1 - v0
    L, W = (u1 - u0, v1 - v0) if long_u else (v1 - v0, u1 - u0)
    at = lambda s, t: (u0 + s, v0 + t) if long_u else (u0 + t, v0 + s)
    low = {"wall": .62, "terrace": .75}.get(name, .95)  # grasses this tall at most: under the windows, before the view
    taken = []
    free = lambda s, t, r: all((s - a) ** 2 + (t - b) ** 2 > (r + c) ** 2 for a, b, c in taken)
    for _ in range(max(2, round(L * W / 2.6))):  # box balls, three sizes, in loose groups
        for _ in range(30):
            r = rng.choice((.2, .27, .36))
            s, t = r + .12 + rng.random() * (L - 2 * r - .24), r + .08 + rng.random() * (W - 2 * r - .16)
            if free(s, t, r + .06):
                taken.append((s, t, r))
                grow(0, *at(s, t), r * 2, r * 2, rng, .2 + .4 * rng.random())
                break
    drift = rng.random() * 9
    for _ in range(round(L * W * 9)):  # grasses where the drift is, heather along the edges
        s, t = .14 + rng.random() * (L - .28), .12 + rng.random() * (W - .24)
        edge = min(t, W - t) if name != "wall" else t
        if edge < .3:
            if free(s, t, .13) and rng.random() < .55:
                taken.append((s, t, .15))
                grow(2, *at(s, t), .2 + .1 * rng.random(), .42 + .16 * rng.random(), rng)
        elif math.sin(s * 1.15 + drift) + .4 * rng.random() > -.35 and free(s, t, .17):
            taken.append((s, t, .19))
            k = .72 + .28 * rng.random()
            grow(3, *at(s, t), low * k, .5 * k + .12, rng)
for a, b in (((7.95, -8.2), (9.8, -8.2)), ((9.8, -8.2), (9.8, -.55)), ((9.8, -.55), (7.95, -.55)), ((XR, -1.55), (LEN + .42, -1.55)), ((LEN + .42, -1.55), (LEN + .42, 0)),
             ((.0, TV + 1.35), (4.4, TV + 1.35)), ((4.4, TV + 1.35), (4.4, TV + .12)), ((.0, TV + 1.35), (.0, TV + .12)),
             ((LEN + 1.3, DEP - YR + .4), (LEN + 1.3, TV - .1)), ((LEN + .12, DEP - YR + .4), (LEN + 1.3, DEP - YR + .4)), ((LEN + .12, TV - .1), (LEN + 1.3, TV - .1)),
             ((-1.6, 18.2), (-1.6, 22.2)), ((-4.75, 18.2), (-1.6, 18.2)), ((-4.75, 22.2), (-1.6, 22.2))):
    steel_edge(a, b)

hedges = []


def hedge(a, b, out, height=1.7, thick=.7):
    """A clipped hedge from a to b, in lengths the game draws as its own hedges (`hedges`), and as blocks on the relief."""
    a, b, o = Vector(a), Vector(b), Vector(out)
    L = (b - a).length
    runs = max(1, round(L / 11))
    for i in range(runs):
        p, q = a + (b - a) * (i / runs), a + (b - a) * ((i + 1) / runs)
        ring = [tuple(p), tuple(q), tuple(q + o * thick), tuple(p + o * thick)]
        if area([tuple(world(*c)) for c in ring]) > 0:
            ring.reverse()
        hedges.append({"m": "nb_hedge", "y0": -.15, "y1": height, "d": 4, "p": [[wpt(*c) for c in ring]]})
    k = max(1, math.ceil(L / 1.5))
    for i in range(k):
        p, q = a + (b - a) * (i / k), a + (b - a) * ((i + 1) / k)
        m = (p + q) / 2 + o * (thick / 2)
        ring = [tuple(p), tuple(q), tuple(q + o * thick), tuple(p + o * thick)]
        h.block("nb_hedge", ring, min(g(*p), g(*q), g(*m)) - .15, g(*m) + height)


# A hedge down each side from 3 m behind the road, and along the back; a low one before the front lawn. No beds under them:
# the lawn runs up to their feet (the low one's fallen leaves: tools/friends_house_fine.py).
LOW_HEDGE = (13.35, 22.65, -8.25, -7.65)
hedge((-5.5, ROAD_V + 3), (-5.5, 25.0), (1, 0))
hedge((23.6, ROAD_V + 3), (23.6, 25.0), (-1, 0))
hedge((-4.8, 25.0), (22.9, 25.0), (0, -1))
hedge((LOW_HEDGE[0], LOW_HEDGE[3]), (LOW_HEDGE[1], LOW_HEDGE[3]), (0, -1), .75, LOW_HEDGE[3] - LOW_HEDGE[2])

# Airy trees at the garden's corners, off the view from the glass, and one before the blind wall in front (the game draws
# them as its own: `trees`, game heights), a small dark spotlight in the grass before each (`uplights`), and the door
# light's glass for its glow (`lantern`).
YOUNG = [(-3.1, 20.3, 5.2, 1.7), (.8, 22.6, 4.2, 1.35), (20.9, 21.2, 5.6, 1.9), (21.3, 13.6, 3.6, 1.2), (15.6, -4.7, 4.6, 1.55), (-3.4, 2.5, 4.4, 1.4)]
young_trees, uplights = [], []
for u, v, tall, r in YOUNG:
    x, z = wpt(u, v)
    young_trees.append({"x": x, "z": z, "y": round(F + g(u, v), 3), "h": tall, "r": r, "k": 1})
    su, sv = u + .05, v - .42
    foot = g(su, sv)
    h.prism("vh_metal_small", [(su + .075 * math.cos(k * math.pi / 4), sv + .075 * math.sin(k * math.pi / 4)) for k in range(8)], foot - .02, foot + .055, "#2a2d30")
    sx, sz = wpt(su, sv)
    uplights.append({"at": [sx, round(F + foot + .06, 3), sz], "tree": [x, z], "h": tall, "r": round(r * .65, 2), "k": .4})
lx, lz = wpt(LU, vd - .07)
lantern = [lx, round(F + 1.9, 3), lz]

# What stands on the terrace and by the door, in plain shapes (`vh_plain_small`): the finer file has them with every edge
# rounded. (u, v): the middle. The blocks are what a player walks against, on every preset.
FURNITURE = {"table": (2.55, DEP + 1.95), "sofa": (15.7, DEP + 1.55), "fire": (10.6, DEP + 2.35), "grill": (.92, DEP + .34),
             "pot_door": (9.62, .72), "pot_corner": (12.2, DEP + .45), "pot_end": (17.55, TV - .55), "logs": (1.72, DEP - YW - .2)}
grey, teak, cloth, dark = "#3a3d40", "#a58a6a", "#8d8a84", "#2b2d2f"
plain = lambda *q: h.box("vh_plain_small", *q)


def solid(u0, u1, v0, v1, y0, y1, m="old_wood"):
    h.block(m, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], y0, y1)


CU, CV = FURNITURE["table"]  # a table for eight, 2.4 m long
plain(CU - 1.2, CU + 1.2, CV - .48, CV + .48, TER + .71, TER + .75, teak)
for du in (-.95, .95):
    plain(CU + du - .04, CU + du + .04, CV - .4, CV + .4, TER, TER + .71, grey)
solid(CU - 1.2, CU + 1.2, CV - .48, CV + .48, TER + .55, TER + .75)  # its top: one walks into it, not under it
for du in (-.78, 0, .78):
    for side in (-1, 1):
        cv = CV + side * .74
        b0, b1 = sorted((cv + side * .2, cv + side * .25))
        plain(CU + du - .25, CU + du + .25, cv - .24, cv + .24, TER + .41, TER + .46, grey)
        plain(CU + du - .25, CU + du + .25, b0, b1, TER + .46, TER + .8, grey)
        solid(CU + du - .25, CU + du + .25, cv - .24, cv + .24, TER + .38, TER + .46)
        solid(CU + du - .25, CU + du + .25, b0, b1, TER + .46, TER + .8)
for side in (-1, 1):
    cu = CU + side * 1.5
    b0, b1 = sorted((cu + side * .2, cu + side * .25))
    plain(cu - .24, cu + .24, CV - .25, CV + .25, TER + .41, TER + .46, grey)
    plain(b0, b1, CV - .25, CV + .25, TER + .46, TER + .8, grey)
    solid(cu - .24, cu + .24, CV - .25, CV + .25, TER + .38, TER + .46)
    solid(b0, b1, CV - .25, CV + .25, TER + .46, TER + .8)
SU, SV = FURNITURE["sofa"]  # a corner sofa open to the garden, its back to the house and to the right, and a low table
for q in ((SU - 1.5, SU + 1.6, SV - 1.05, SV - .2), (SU + .75, SU + 1.6, SV - .2, SV + 1.2)):
    plain(*q, TER + .1, TER + .42, cloth)
    solid(*q, TER, TER + .42)
for q in ((SU - 1.5, SU + 1.6, SV - 1.2, SV - 1.0), (SU + 1.5, SU + 1.7, SV - 1.05, SV + 1.2)):
    plain(*q, TER + .1, TER + .7, cloth)
    solid(*q, TER, TER + .7)
plain(SU - .95, SU + .05, SV + .25, SV + 1.0, TER + .3, TER + .34, teak)
solid(SU - .95, SU + .05, SV + .25, SV + 1.0, TER, TER + .34)
BU, BV = FURNITURE["fire"]  # a steel fire bowl
h.prism("vh_plain_small", [(BU + .4 * math.cos(k * math.pi / 4), BV + .4 * math.sin(k * math.pi / 4)) for k in range(8)], TER, TER + .36, "#5a3b2a")
solid(BU - .34, BU + .34, BV - .34, BV + .34, TER, TER + .36, "steel")
KU, KV = FURNITURE["grill"]  # a counter against the brick pier with a round grill in it
plain(KU - .75, KU + .75, KV - .32, KV + .3, TER, TER + .9, dark)
solid(KU - .75, KU + .75, KV - .32, KV + .3, TER, TER + .9, "steel")
for name, (r, tall) in {"pot_door": (.24, .55), "pot_corner": (.3, .62), "pot_end": (.32, .5)}.items():
    pu, pv = FURNITURE[name]
    y = PAVE if name == "pot_door" else TER
    h.prism("vh_plain_small", [(pu + r * math.cos(k * math.pi / 4), pv + r * math.sin(k * math.pi / 4)) for k in range(8)], y, y + tall, dark)
    solid(pu - r * .8, pu + r * .8, pv - r * .8, pv + r * .8, y, y + tall, "steel")
WU, WV = FURNITURE["logs"]  # a rack of logs under the canopy, against the wing
plain(WU - .55, WU + .55, WV - .17, WV + .17, PAVE + .05, PAVE + 1.9, "#7a5f45")
solid(WU - .55, WU + .55, WV - .17, WV + .17, PAVE, PAVE + 1.9)

# The lamps, for the light worked out beforehand (tools/friends_house_light.py): kind, place in the frame, the way it
# shines. "spot": in the canopy's boards; "wall": up and down along the brick; "post": low along the path; "window": the rooms' glow.
LAMPS = [{"kind": "spot", "at": [u, v, CAN0]} for u, v in ((2.35, 1.5), (4.3, 1.5), (6.3, 1.5), (2.0, 4.1), (4.6, 3.9), (8.3, .55), (9.75, .55), (11.0, .5))]
LAMPS += [{"kind": "wall", "at": [u, v, 1.95], "way": [0, w]} for u, v, w in ((12.95, 0, -1), (17.1, 0, -1), (.9, DEP, 1), (11.7, DEP, 1))]
LAMPS += [{"kind": "wall", "at": [LU, vd, 1.9], "way": [0, -1]}]
LAMPS += [{"kind": "post", "at": [9.93, v, .45]} for v in (-7.6, -4.9, -2.2)]
# Their light on what comes near (people, cars, the grass): a few lamps that stand for them all (x, y, z, and the light on the
# ground under each in street lamps', times its height squared; world/lampLight.ts).
OWN = [[*wpt(u, v), y, s] for u, v, y, s in ((4.3, 1.6, 2.35, 4.2), (9.7, .7, 2.35, 3.4), (3.3, DEP + .5, 2.1, 2.4), (9.3, DEP + .5, 2.1, 2.4), (15.0, DEP - YR + .6, 2.1, 2.4))]
OWN = [[x, round(F + y, 3), z, s] for x, z, y, s in OWN]
# The windows upstairs behind which a lamp burns in the evening (downstairs they all do; world/curtains.ts names the dark ones).
LIT_UP = ["back-f1-2", "back-f1-4", "front-f1-1", "front-f1-2", "front-f1-3", "mid-f1"]

# --- the house as lumps for walking into: one under its ceiling slab, the slab and the roof's edge over it ------------------
EDGE = [[OUTLINE[i], OUTLINE[(i + 1) % len(FOOT)], wpt(*INNER[(i + 1) % len(FOOT)]), wpt(*INNER[i])] for i in range(len(FOOT))]
solids = [{"m": "nb_white", "y0": round(F - 1, 3), "y1": round(F + STOREYS["firstCeiling"], 3), "p": [OUTLINE]},
          {"m": "nb_roof", "y0": round(F + STOREYS["firstCeiling"], 3), "y1": round(F + DECK, 3), "p": [OUTLINE]}]
solids += [{"m": "nb_white", "y0": round(F + DECK, 3), "y1": round(F + TOP, 3), "p": [ring]} for ring in EDGE]
if LUMPS_IN_MODEL:
    h.block("nb_white", FOOT, -1, DECK)
    for i in range(len(FOOT)):
        j = (i + 1) % len(FOOT)
        h.block("nb_white", [FOOT[i], FOOT[j], INNER[j], INNER[i]], DECK, TOP)

# --- the files -------------------------------------------------------------------------------------------------------
centre = Vector(tuple(sum(c) / len(c) for c in zip(*OUTLINE)))
# walkIn.ts's x axis is (cos a, -sin a), its z axis (sin a, cos a): x = -u along -T, z = v along N.
a_shell = math.atan2(T.y, -T.x)
panes = [{"p": [[shell_pt(*q) for q in p["p"][0]]], "y0": p["y0"], "y1": p["y1"]} for p in h.panes]
shell = {
    "key": "friends_house",
    "frame": {"o": [round(A.x, 3), round(A.y, 3)], "a": round(a_shell, 6), "floor": round(F, 3)},
    "centre": [round(centre.x, 3), round(centre.y, 3)],
    "outline": OUTLINE,
    "levels": [{"id": "gf", "name": "Ground floor", "floor": 0}, {"id": "f1", "name": "1st floor", "floor": STOREYS["first"]}],
    "doors": h.doors,
    "panes": panes,
    "groundCuts": {"cells": [], "tris": []},  # the garden lies on the relief, the floor over it: nothing is cut out
    "plot": [wpt(u, v) for u, v in PLOT],
    "solids": solids,
}
# Check the frame: walkIn.ts's toWorld([x, z]) = o + x (cos a, -sin a) + z (sin a, cos a) must give world(u, v).
ca, sa = math.cos(a_shell), math.sin(a_shell)
for u, v in ((0, 0), (LEN, 0), (0, DEP), (8, 5)):
    x, z = -u, v
    p = (A.x + x * ca + z * sa, A.y - x * sa + z * ca)
    assert (Vector(p) - world(u, v)).length < 1e-3, "the shell's frame does not match"  # mathutils keeps 32-bit floats: a millimetre

data = {
    "home": "friends_house",
    "frame": {"A": [round(A.x, 4), round(A.y, 4)], "T": [round(T.x, 6), round(T.y, 6)], "N": [round(N.x, 6), round(N.y, 6)],
              "note": "world = A + u T + v N; u along the front to the right seen from the road, v into the house; y over the floor"},
    "floor": {"relief": FT, "game": round(F, 3), "model": round(Z0, 4)},
    "wall": WALL,
    "storeys": STOREYS,
    "size": [LEN, DEP],
    "footprint": [[round(u, 3), round(v, 3)] for u, v in FOOT],
    "roof": {"deck": DECK, "top": TOP},
    "canopy": {"under": CAN0, "top": CAN1, "parts": [[list(PLAN(x0, y1)), list(PLAN(x1, y0))] for x0, x1, y0, y1 in CANOPY]},
    "walls": h.walls,
    "openings": h.openings,
    "paving": PAVE,
    "terrace": TER,
    "site": {"furniture": {k: [round(q[0], 3), round(q[1], 3)] for k, q in FURNITURE.items()}, "lamps": LAMPS, "posts": [[u, v, POST_R] for u, v in POSTS],
             "path": [PATH_U, PATH_W], "beds": {k: list(q) for k, q in BEDS.items()}, "low_hedge": list(LOW_HEDGE), "back": TV, "trees": [list(q) for q in YOUNG], "lit": LIT_UP},
}
DATA_OUT.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8", newline="\n")
SHELL_OUT.write_text(json.dumps(shell, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(f"shell: {len(h.doors)} doors, {len(panes)} panes, {len(solids)} solids")
print(f"blocks: {len(h.blocks)}")

h.export({
    "landmark": "friends_house",
    "alone": True,
    "blocks": h.blocks,
    "blocksOnGround": True,
    "clear": [[wpt(u, v) for u, v in PLOT]],
    "trees": young_trees,
    "uplights": uplights,
    "lantern": lantern,
    "ownLamps": OWN,
    "hedges": hedges,
    "lawn": [wpt(u, v) for u, v in PLOT],
    "plants": plants,
})
print(f"{len(plants)} plants, {len(hedges)} lengths of hedge, {len(LAMPS)} lamps")
