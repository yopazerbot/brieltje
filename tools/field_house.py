"""The house on the field side: the modern flat-roofed house beside the main house (seen from the lane: on its left), a model
of its own.

  blender -b --python-exit-code 1 -P tools/field_house.py

It writes three files: web/public/models/field_house.glb (the house as every preset draws it), data/field_house.json (its frame,
its walls, its openings and its light, for tools/field_house_fine.py and tools/house_light.py), web/src/data/field_house.json
(what of its garden is there from the first picture on: the lawn in its stripes, the tree's trunk, the plants).

A two-storey house of pale greige render under flat roofs with thin black edges: a long ground floor whose roof runs on as a
canopy with one round corner over the terrace, glass from the floor to the soffit under it, two boxes of upright brown slats, and an
L of an upper floor. A long garden wall in the same render runs into the field; between it and the lane are a lawn, a low hedge
and a small tree with several stems, and warm fine gravel lies before the front. Its sizes were measured by eye in the
reference images (private source files, not in the repository); nothing of them is stored here but the numbers below. Nothing
personal is modelled: no number, no name, no view into a real home. What the images don't show is plain.

What only a computer draws (Medium and up: the slats one by one, clear glass before rooms, the picnic table's folded plates, lamps)
is a file of its own, tools/field_house_fine.py, whose pieces take the place of the plain ones here (`..._plain_small`).

The frame (every size below is in it): origin A, the front's far left corner seen from the lane (where the upper floor
ends); u runs along the front to the right, towards the main house, v into the garden (the lane lies at negative v); y is
metres over the terrace's slab, which is the ground floor too. A world point is A + u T + v N.

What a player walks against are blocks in the ring's own data (tools/homestreet/houses.py, field_side), as for the houses
that stood there before. Mesh names follow world/villageHouses.ts (glass, wet ground and snow know them).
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
sys.path.insert(0, str(ROOT / "tools"))
import field_garden as green  # noqa: E402
from light_places import lay, light_places  # noqa: E402

NAME = "field_house"
OUT = ROOT / f"web/public/models/{NAME}.glb"
DATA_OUT = ROOT / f"data/{NAME}.json"
GARDEN_OUT = ROOT / f"web/src/data/{NAME}.json"
SIZES = json.loads((ROOT / "web/public/textures/sizes.json").read_text(encoding="utf-8"))
GROUND = json.loads((ROOT / "web/src/data/house_shell.json").read_text(encoding="utf-8"))["ground"]  # the game's flat ground (-0.1)

# --- the looks: one constant each, so a colour changes in one line --------------------------------------------------
# (a tint lies over a picture with a colour of its own: the slats' is brown, the gravel's sand, the micro-cement's a warm grey)
SLAT = "#cadaf4"    # the upright slats, brown as in the reference images (black boards: "#4a5668")
SLATS = ["#9c7a5f", "#906e54", "#a58468", "#86644c"]  # one by one, in the finer file (black boards: "#2b2a29", "#262524", "#302f2d", "#232221")
RENDER = "#ebf0ee"  # the greige render, over the micro-cement's clouds; darker towards the sun (`rendered`)
BLACK = "#1c1c1e"   # window frames, panels, the roofs' edges
STEEL = "#2f2a27"   # the big pane's splayed steel frame at the front
DOOR = "#26272a"
SLABS = "#dededf"   # the terrace, one light grey slab
STRIP = "#75706e"   # the concrete along the lane, darker: a shade over the terrace's
DRIVE = "#a3a9b6"   # fine gravel, a brown beige
CHIPPINGS = "#8896ac"  # the flat roofs: dark grey
FOOT = "#201f1e"    # the dark line at the walls' feet

# --- the spot --------------------------------------------------------------------------------------------------------
A = Vector((-16.0, 11.9))
T = Vector((1.0, 0.0))
N = Vector((0.0, -1.0))
FT = .05            # the slab in the relief's heights: a hand's breadth over the grass, which lies level here
F = FT + GROUND     # the same in the game's heights
Z0 = FT             # the model's heights are over the ground at its origin (the relief is 0 there)
LAWN = -FT          # the grass

# --- sizes ------------------------------------------------------------------------------------------------------------
LEN, DEP = 10.0, 15.08       # the ground floor's right side (towards the main house) and its garden end
SOFFIT, BAND, EDGE = 2.75, 3.48, 3.51  # the canopy's underside, the band over it and its black edge
DECK = 3.36
HEAD = 6.29                  # the upper windows' heads
TOP, TOP1 = 6.37, 6.41       # the upper walls, their black edge
DECK1 = 6.2
STEP = .9                    # the recess with the front door lies this far behind the front
PANEW = 4.0                  # where the front's forward part begins
OVER = -.1                   # the band stands this far before the upper floor on the field side
ROUND = 1.3                  # the canopy's round corner
TER = (-1.3, 1.65, 15.3, -3.15)  # the terrace: its edge on the lawn, from there to its garden end; behind the garden wall it runs on
PITCH = .065                 # from slat to slat
SLAT_UV = .045 / PITCH       # the slats' picture has one every 45 mm

UPPER = [(0, STEP), (LEN, STEP), (LEN, 12.02), (2.2, 12.02), (2.2, 7.67), (0, 7.67)]


def arc(cu, cv, r, a0, a1, n):
    return [(cu + r * math.cos(a0 + (a1 - a0) * i / n), cv + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


ARC = arc(OVER + ROUND, DEP - ROUND, ROUND, math.pi / 2, math.pi, 14)  # from the garden end round to the field side
CANOPY = [(OVER, STEP), (PANEW, STEP), (PANEW, 0), (LEN, 0), (LEN, DEP), *ARC]
# The ground floor's walls and panes, as one walks round it from the front's right corner.
FLOOR = [(LEN, 0), (PANEW, 0), (PANEW, STEP), (0, STEP), (0, 7.33), (-.15, 7.33), (-.15, 7.78), (1.2, 7.78), (1.2, 12.0), (4.0, 12.0), (4.0, DEP), (LEN, DEP)]


def world(u, v):
    return A + T * u + N * v


def wpt(u, v, nd=3):
    p = world(u, v)
    return [round(p.x, nd), round(p.y, nd)]


# --- helpers ----------------------------------------------------------------------------------------------------------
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


def area(poly):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1])) / 2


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


def offset(ring, d):
    """A ring's corners moved d inwards (outwards where d is negative), mitred."""
    s = 1 if area(ring) > 0 else -1
    out = []
    for i, p in enumerate(ring):
        a, b = Vector(ring[i - 1]), Vector(ring[(i + 1) % len(ring)])
        t0, t1 = (Vector(p) - a).normalized(), (b - Vector(p)).normalized()
        n0, n1 = Vector((-t0.y, t0.x)) * s, Vector((-t1.y, t1.x)) * s
        q = Vector(p) + (n0 + n1) * (d / (1 + n0.dot(n1)))
        out.append((q.x, q.y))
    return out


def breaks(lo, hi, cuts, cell):
    """Where a length is cut: at `cuts`, and between them in pieces no longer than `cell`."""
    marks = sorted({lo, hi, *[c for c in cuts if lo < c < hi]})
    out = [lo]
    for a, b in zip(marks, marks[1:]):
        k = max(1, math.ceil((b - a) / cell - 1e-6))
        out += [a + (b - a) * i / k for i in range(1, k + 1)]
    return out


def _hash(i, j, k):
    h = math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453
    return h - math.floor(h)


def cloud(x, y, z):
    """Smooth noise, -1 to 1, one knot a metre."""
    i, j, k = math.floor(x), math.floor(y), math.floor(z)
    s = lambda t: t * t * (3 - 2 * t)
    fx, fy, fz = s(x - i), s(y - j), s(z - k)
    v = 0
    for di in (0, 1):
        for dj in (0, 1):
            for dk in (0, 1):
                v += _hash(i + di, j + dj, k + dk) * (fx if di else 1 - fx) * (fy if dj else 1 - fy) * (fz if dk else 1 - fz)
    return v * 2 - 1


def weather(p):
    """The render's own unevenness at a corner: large faint clouds, duller where the rain splashes up from the ground."""
    u, v, y = p
    c = .955 + .035 * cloud(u / 1.9 + 7, v / 1.9 + 3, y / 1.2) + .015 * cloud(u / .7, v / .7, y / .5 + 9)
    foot = max(0.0, 1 - (y - LAWN) / .55)
    c *= 1 - .11 * foot * foot
    return (c, c * (1 - .004 * foot), c * (1 - .02 * foot))


def rendered(p, n):
    """That on a wall facing `n`: one towards the sun (the lane, the side with the door) two tones deeper. With one colour all round it read as cream in full sun, or the shaded sides as mud."""
    sun = min(1.0, max(0.0, n[0] - n[1]))
    return tuple(c * (1 - k * sun) for c, k in zip(weather(p), (.34, .36, .325)))


class House:
    def __init__(self, meshes):
        self.meshes = meshes
        self.faces = defaultdict(list)
        self.walls = []
        self.openings = []
        self.run = 0.0

    # --- faces -----------------------------------------------------------------------------------------------------
    def poly(self, mesh, pts, facing=None, color=None, uv=None, normals=None):
        """A flat face. `color`: one for all of it (hex), or a corner each (linear); `uv`: its texture places in metres (else
        from the face's own axes); `normals`: a corner each, where it is part of a round shape."""
        if len(pts) < 3:
            return
        n = newell(pts)
        if n[0] ** 2 + n[1] ** 2 + n[2] ** 2 < 1e-10:
            return
        if facing is not None and n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] < 0:
            pts = pts[::-1]
            uv, normals = uv and uv[::-1], normals and normals[::-1]
            if color and not isinstance(color, str):
                color = color[::-1]
        self.faces[mesh].append(([tuple(p) for p in pts], color, uv, normals))

    def prism(self, mesh, ring, y0, y1, color=None, top=True, bottom=False, sides=None):
        ring = list(ring)
        if area(ring) < 0:
            ring.reverse()
        for i, a in enumerate(ring):
            b = ring[(i + 1) % len(ring)]
            out = (b[1] - a[1], -(b[0] - a[0]), 0)
            if sides and not sides(out):
                continue
            self.poly(mesh, [(a[0], a[1], y0), (b[0], b[1], y0), (b[0], b[1], y1), (a[0], a[1], y1)], out, color)
        if top:
            self.poly(mesh, [(u, v, y1) for u, v in ring], (0, 0, 1), color)
        if bottom:
            self.poly(mesh, [(u, v, y0) for u, v in ring], (0, 0, -1), color)

    def box(self, mesh, u0, u1, v0, v1, y0, y1, color=None, top=True, bottom=False, sides=None):
        self.prism(mesh, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], y0, y1, color, top, bottom, sides)

    def tube(self, mesh, u, v, r, y0, y1, sides=12, color=None, top=False):
        way = [(math.cos(i * math.tau / sides), math.sin(i * math.tau / sides)) for i in range(sides + 1)]
        for a, b in zip(way, way[1:]):
            self.poly(mesh, [(u + r * a[0], v + r * a[1], y0), (u + r * b[0], v + r * b[1], y0), (u + r * b[0], v + r * b[1], y1), (u + r * a[0], v + r * a[1], y1)],
                      (a[0] + b[0], a[1] + b[1], 0), color, normals=[(*a, 0), (*b, 0), (*b, 0), (*a, 0)])
        if top:
            self.poly(mesh, [(u + r * a[0], v + r * a[1], y1) for a in way[:-1]], (0, 0, 1), color)

    def surface(self, mesh, ring, height, up=1, cell=.6, color=None, shade=None):
        """A lying surface over a ring, in cells clipped to it; `up` -1: seen from below; `shade`: a colour a corner."""
        us, vs = [p[0] for p in ring], [p[1] for p in ring]
        u0, v0 = math.floor(min(us) / cell) * cell, math.floor(min(vs) / cell) * cell
        for i in range(int(math.ceil((max(us) - u0) / cell)) + 1):
            for j in range(int(math.ceil((max(vs) - v0) / cell)) + 1):
                a, b = u0 + i * cell, v0 + j * cell
                poly = list(ring)
                for f in (lambda p: p[0] - a, lambda p: a + cell - p[0], lambda p: p[1] - b, lambda p: b + cell - p[1]):
                    poly = clip_half(poly, f) if poly else poly
                if len(poly) >= 3 and abs(area(poly)) > 1e-4:
                    pts = [(u, v, height) for u, v in poly]
                    self.poly(mesh, pts, (0, 0, up), [shade(p) for p in pts] if shade else color)

    # --- walls -----------------------------------------------------------------------------------------------------
    def frame(self, a, b, out):
        """A wall's own measures: W(s, y, d) is s along it from a, y up, d into it (negative: before it)."""
        a, b = Vector(a), Vector(b)
        L = (b - a).length
        t = (b - a) / L
        n = Vector((t.y, -t.x))
        if n.dot(Vector(out)) < 0:
            n = -n
        return L, (lambda s, y, d=0.0: (a.x + t.x * s - n.x * d, a.y + t.y * s - n.y * d, y)), (n.x, n.y, 0), (t.x, t.y, 0)

    def bar(self, wall, mesh, s0, s1, y0, y1, d0, d1, color=None, back=False, ends="ab", lie="tb"):
        """A box in a wall's own measures. `ends`, `lie`: which of its ends and of its top and bottom show."""
        _, W, N3, T3 = wall
        inn, less = (-N3[0], -N3[1], 0), (-T3[0], -T3[1], 0)
        self.poly(mesh, [W(s0, y0, d0), W(s1, y0, d0), W(s1, y1, d0), W(s0, y1, d0)], N3, color)
        if back:
            self.poly(mesh, [W(s0, y0, d1), W(s1, y0, d1), W(s1, y1, d1), W(s0, y1, d1)], inn, color)
        if "t" in lie:
            self.poly(mesh, [W(s0, y1, d0), W(s1, y1, d0), W(s1, y1, d1), W(s0, y1, d1)], (0, 0, 1), color)
        if "b" in lie:
            self.poly(mesh, [W(s0, y0, d0), W(s1, y0, d0), W(s1, y0, d1), W(s0, y0, d1)], (0, 0, -1), color)
        if "a" in ends:
            self.poly(mesh, [W(s0, y0, d0), W(s0, y1, d0), W(s0, y1, d1), W(s0, y0, d1)], less, color)
        if "b" in ends:
            self.poly(mesh, [W(s1, y0, d0), W(s1, y1, d0), W(s1, y1, d1), W(s1, y0, d1)], T3, color)

    def named(self, name, a, b, N3):
        self.walls.append({"name": name, "a": [round(a[0], 3), round(a[1], 3)], "b": [round(b[0], 3), round(b[1], 3)], "out": [round(N3[0], 3), round(N3[1], 3)]})

    def opened(self, name, wall, kind, W, s0, s1, y0, y1, depth):
        p, q = W(s0, 0), W(s1, 0)
        self.openings.append({"id": name, "wall": wall, "kind": kind, "a": [round(p[0], 3), round(p[1], 3)], "b": [round(q[0], 3), round(q[1], 3)],
                              "y0": round(y0, 3), "y1": round(y1, 3), "depth": depth})

    def render(self, name, a, b, out, y0, y1, holes=(), cell=.95):
        """A rendered wall from a to b with its holes [(s0, s1, y0, y1, depth), ...] and their reveals."""
        wall = self.frame(a, b, out)
        L, W, N3, T3 = wall
        run = self.run
        self.run += L
        U = lambda s, y: ((run + s) * .42, y * 1.9)  # the micro-cement's clouds drawn out along the wall and low, as a trowel leaves them
        for s0, s1 in zip(*(lambda m: (m, m[1:]))(breaks(0, L, [h[k] for h in holes for k in (0, 1)], cell))):
            for ya, yb in zip(*(lambda m: (m, m[1:]))(breaks(y0, y1, [h[k] for h in holes for k in (2, 3)], cell))):
                sm, ym = (s0 + s1) / 2, (ya + yb) / 2
                if any(h[0] < sm < h[1] and h[2] < ym < h[3] for h in holes):
                    continue
                q = [(s0, ya), (s1, ya), (s1, yb), (s0, yb)]
                pts = [W(*c) for c in q]
                self.poly("vh_render", pts, N3, [rendered(p, N3) for p in pts], uv=[U(*c) for c in q])
        for s0, s1, ya, yb, r in holes:
            for q, facing in (([(s0, ya, 0), (s0, ya, r), (s0, yb, r), (s0, yb, 0)], T3), ([(s1, ya, 0), (s1, ya, r), (s1, yb, r), (s1, yb, 0)], (-T3[0], -T3[1], 0)),
                              ([(s0, yb, 0), (s1, yb, 0), (s1, yb, r), (s0, yb, r)], (0, 0, -1))):
                pts = [W(*c) for c in q]
                self.poly("vh_render", pts, facing, [rendered(p, facing) for p in pts], uv=[U(c[0] + c[2], c[1]) for c in q])
        if name:
            self.named(name, a, b, N3)
        return wall

    def foot(self, a, b, out, y1=.02):
        """The dark line at a rendered wall's foot, a finger's breadth behind its face."""
        wall = self.frame(a, b, out)
        self.poly("vh_trim", [wall[1](s, y, .015) for s, y in ((0, LAWN - .1), (wall[0], LAWN - .1), (wall[0], y1), (0, y1))], wall[2], FOOT)

    def slats(self, a, b, out, y0=.04, y1=SOFFIT - .015, phase=0.0):
        """A run of upright slats as a flat picture (the finer file has them one by one: `runs`)."""
        wall = self.frame(a, b, out)
        L, W, N3, _ = wall
        q = [(0, y0), (L, y0), (L, y1), (0, y1)]
        self.poly("vh_wood_plain_small", [W(*c) for c in q], N3, uv=[((c[0] + phase) * SLAT_UV, c[1]) for c in q])
        self.poly("vh_trim", [W(s, y, .012) for s, y in ((0, LAWN - .1), (L, LAWN - .1), (L, y0 + .01), (0, y0 + .01))], N3, FOOT)
        self.poly("vh_trim", [W(s, y, .012) for s, y in ((0, y1 - .01), (L, y1 - .01), (L, SOFFIT + .01), (0, SOFFIT + .01))], N3, FOOT)
        runs.append({"a": [round(c, 3) for c in a], "b": [round(c, 3) for c in b], "out": [round(N3[0]), round(N3[1])], "y0": y0, "y1": y1})

    def glass(self, name, wall_name, a, b, out, y0, y1, splits=(), door=None, foot=.06, head=.055, end=(.05, .05), depth=.03, mesh="vh_glass_plain_small", kind="glazing"):
        """A run of fixed panes from the floor to the soffit in a thin black frame. `splits`: where its uprights stand (s from
        a); `door`: (s0, s1), a hinged leaf in it with its own frame; `end`: how broad the frame is at a and at b."""
        wall = self.frame(a, b, out)
        L, W, N3, _ = wall
        self.poly(mesh, [W(0, y0 + .01, depth), W(L, y0 + .01, depth), W(L, y1 - .01, depth), W(0, y1 - .01, depth)], N3)
        d0, d1 = depth - .025, depth + .04
        self.bar(wall, "vh_trim", 0, L, y0, y0 + foot, d0, d1, BLACK, back=True, ends="")
        self.bar(wall, "vh_trim", 0, L, y1 - head, y1, d0, d1, BLACK, back=True, ends="", lie="b")
        for s0, s1 in ((0, end[0]), (L - end[1], L)):
            if s1 - s0 > 1e-3:
                self.bar(wall, "vh_trim", s0, s1, y0 + foot, y1 - head, d0, d1, BLACK, back=True, lie="")
        for s in splits:
            self.bar(wall, "vh_trim", s - .02, s + .02, y0 + foot, y1 - head, d0, d1, BLACK, back=True, lie="")
        if door:
            s0, s1 = door
            for p, q, ya, yb in ((s0, s0 + .05, y0 + foot, y1 - head), (s1 - .05, s1, y0 + foot, y1 - head), (s0 + .05, s1 - .05, y0 + foot, y0 + foot + .05), (s0 + .05, s1 - .05, y1 - head - .05, y1 - head)):
                self.bar(wall, "vh_trim", p, q, ya, yb, d0 - .008, d1, BLACK, back=True)
        if wall_name:
            self.named(wall_name, a, b, N3)
        self.opened(name, wall_name or name, kind, W, 0, L, y0, y1, depth)
        panes.append({"id": name, "a": [round(c, 3) for c in a], "b": [round(c, 3) for c in b], "out": [round(N3[0]), round(N3[1])], "y0": y0 + .01, "y1": y1 - .01, "depth": depth})
        return wall

    def window(self, name, wall_name, wall, s0, s1, y0, y1, depth, panel=None, lined=False):
        """An upper window in its hole: glass and a thin black frame at the hole's back; `panel`: (s0, s1), the part of it that is
        a ribbed black panel; `lined`: the hole is lined with black metal, a hair before the wall."""
        L, W, N3, T3 = wall
        g0, g1 = s0, s1
        if panel:
            self.poly("vh_trim", [W(panel[0], y0, depth - .03), W(panel[1], y0, depth - .03), W(panel[1], y1, depth - .03), W(panel[0], y1, depth - .03)], N3, BLACK)
            g0, g1 = (panel[1], s1) if panel[0] <= s0 + 1e-6 else (s0, panel[0])
            ribs.append({"wall": wall_name, "p": [round(c, 3) for c in W(panel[0], y0, depth - .03)], "q": [round(c, 3) for c in W(panel[1], y1, depth - .03)], "out": [round(N3[0]), round(N3[1])]})
        self.poly("vh_glass_plain_small", [W(g0, y0, depth), W(g1, y0, depth), W(g1, y1, depth), W(g0, y1, depth)], N3)
        p, q = W(g0, 0), W(g1, 0)
        panes.append({"id": name, "a": [round(c, 3) for c in p[:2]], "b": [round(c, 3) for c in q[:2]], "out": [round(N3[0]), round(N3[1])], "y0": y0, "y1": y1, "depth": depth})
        f = .045
        for p, q, ya, yb in ((g0, g0 + f, y0, y1), (g1 - f, g1, y0, y1), (g0 + f, g1 - f, y0, y0 + f), (g0 + f, g1 - f, y1 - f, y1)):
            self.bar(wall, "vh_trim", p, q, ya, yb, depth - .045, depth, BLACK)
        if lined:
            e = .018
            for p, q, ya, yb in ((s0 - .002, s0 + e, y0, y1), (s1 - e, s1 + .002, y0, y1), (s0 + e, s1 - e, y1 - e, y1 + .002)):
                self.bar(wall, "vh_trim", p, q, ya, yb, -.012, depth - .04, BLACK)
        self.opened(name, wall_name, "window", W, g0, g1, y0, y1, depth)

    # --- out -------------------------------------------------------------------------------------------------------
    def material(self, name, spec):
        """One material a look: two meshes that share theirs (the panes and the roof light) get the same one."""
        if name in bpy.data.materials:
            return bpy.data.materials[name]
        mat = bpy.data.materials.new(name)
        rgb = linear(spec.get("tint", "#ffffff"))
        mat.diffuse_color = (*rgb, 1)
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (*rgb, 1)
        shader.inputs["Roughness"].default_value = spec.get("rough", .88)
        shader.inputs["Metallic"].default_value = spec.get("metal", 0)
        if "texture" in spec:
            assert spec["texture"] in SIZES
            mat["texture"], mat["tint"] = spec["texture"], spec.get("tint", "#ffffff")
            for key in ("normalScale", "phone", "shades", "matte"):
                if key in spec:
                    mat[key] = spec[key]
        return mat

    def mesh(self, root, name, mat, place):
        polygons, spec = self.faces[name], self.meshes[name]
        texture, tint = spec.get("texture"), spec.get("tint", "#ffffff")
        mesh = bpy.data.meshes.new(name)
        verts, idx = [], []
        for pts, *_ in polygons:
            idx.append(list(range(len(verts), len(verts) + len(pts))))
            verts.extend((p[0], p[1], p[2] + Z0) for p in pts)  # Blender's axes: x, -z, up; u runs along x, v against z
        mesh.from_pydata(verts, [], idx)
        mesh.update()
        mesh.materials.append(mat)
        if texture:
            uv = mesh.uv_layers.new(name="UVMap")
            for poly, (_, _, own, _) in zip(mesh.polygons, polygons):
                if own:
                    for k, q in zip(poly.loop_indices, own):
                        uv.data[k].uv = (round(q[0], 4), round(q[1], 4))
                    continue
                nrm = poly.normal
                u = Vector((1, 0, 0)) if abs(nrm.z) > .97 else Vector((0, 0, 1)).cross(nrm).normalized()
                v = nrm.cross(u)
                for k in poly.loop_indices:
                    p = mesh.vertices[mesh.loops[k].vertex_index].co
                    uv.data[k].uv = (round(p.dot(u), 4), round(p.dot(v), 4))
        if place:
            lay(mesh, place)
        if (not texture or spec.get("shades")) and any(c for _, c, *_ in polygons):
            colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="CORNER")
            node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
            node.layer_name = "Color"
            mat.node_tree.links.new(node.outputs["Color"], mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
            for poly, (_, c, *_) in zip(mesh.polygons, polygons):
                own = c if c and not isinstance(c, str) else [linear(c or ("#ffffff" if texture else tint))] * len(poly.loop_indices)
                for k, col in zip(poly.loop_indices, own):
                    colors.data[k].color = (*col, 1)
        if any(q[3] for q in polygons):  # round shapes: their corners' own normals, the flat faces' elsewhere
            own = []
            for poly, (*_, ns) in zip(mesh.polygons, polygons):
                for i in range(len(poly.loop_indices)):
                    own.append(tuple(Vector(ns[i]).normalized()) if ns else tuple(poly.normal))
            mesh.normals_split_custom_set(own)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = root
        mesh.calc_loop_triangles()
        return len(mesh.loop_triangles)

    def export(self, places, extras):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        root = bpy.data.objects.new(NAME, None)
        bpy.context.collection.objects.link(root)
        root["origin"] = [round(A.x, 4), round(A.y, 4)]
        for k, v in extras.items():
            root[k] = v
        count = 0
        report = []
        for name in sorted(self.faces):
            n = self.mesh(root, name, self.material(self.meshes[name].get("as", name), self.meshes[name]), places.get(name))
            count += n
            report.append(f"{name} {n}")
        bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_extras=True, export_yup=True,
                                  export_vertex_color="MATERIAL", export_cameras=False, export_lights=False)
        print(f"{NAME}: {count} triangles, {len(self.faces)} meshes, {OUT.stat().st_size} bytes; " + ", ".join(report))


MESHES = {
    "vh_render": {"texture": "microcement", "tint": RENDER, "shades": True, "normalScale": .55},
    "vh_slabs": {"texture": "plaster", "tint": SLABS, "shades": True, "normalScale": .2},
    "vh_gravel": {"texture": "gravel", "tint": "#ffffff", "shades": True, "matte": True},
    "vh_wood_plain_small": {"texture": "cladding", "tint": SLAT},
    "vh_roof": {"texture": "gravel", "tint": "#ffffff", "shades": True, "matte": True},
    "vh_trim": {"tint": "#ffffff", "rough": .72},  # powder-coated: matt
    "vh_edge": {"tint": "#ffffff", "rough": .5},  # what the snow lies on: the roofs' edges, the garden wall's top
    "vh_glass": {"tint": "#3f4a4b", "rough": .2, "metal": .2},
    "vh_glass_plain_small": {"tint": "#3f4a4b", "rough": .2, "metal": .2, "as": "vh_glass"},
    "vh_plain_small": {"tint": "#ffffff", "rough": .6},
    "vh_leaves_plain_small": {"tint": "#ffffff", "rough": .75},
    "vh_hedge_plain_small": {"texture": "hedge", "tint": "#8cb874"},
}
# What the lamps and the windows shine on in the evening, and the metres a texel of the picture of their light
# (tools/house_light.py) covers there, before it is fitted; the picture's size (its right half has the daylight).
LIT = {"vh_render": .06, "vh_slabs": .05, "vh_gravel": .07, "vh_roof": .16}
LIGHT_SIZE = (1024, 1024)  # the house's own walls in its upper half, the rooms behind the panes in the lower (tools/field_house_fine.py)
# How much light each of them throws back (linear red, green, blue).
TONES = {"vh_render": (.38, .365, .33), "vh_slabs": (.55, .55, .55), "vh_gravel": (.195, .183, .165), "vh_roof": (.1, .1, .1), "hf_rooms": (.55, .52, .47), "strips": (.45, .42, .38)}


def unlit(name, pts, n):
    """The high roof and the tops of the walls: nothing shines there. On the low roof the upper rooms' light lies."""
    return n.z > .7 and min(p[2] for p in pts) > (DECK + .05 if name == "vh_roof" else DECK - .05)


h = House(MESHES)
runs, panes, ribs = [], [], []  # for the finer file: the runs of slats, the clear panes, the ribbed panels

# --- the ground floor, round it from the front's right corner --------------------------------------------------------------
# The front's forward part: a large pane in a splayed steel frame on a black foot, then slats up to the corner.
front = h.frame((LEN, 0), (PANEW, 0), (0, -1))
P0, P1 = LEN - 7.8, LEN - PANEW  # along the wall from the right corner
W = front[1]
h.slats((LEN, 0), (7.8, 0), (0, -1))
inner = (P0 + .13, P1 - .18, .3, 2.66)
DP = .14
corners = [(P0, .12), (P1, .12), (P1, SOFFIT), (P0, SOFFIT)]
deep = [(inner[0], inner[2]), (inner[1], inner[2]), (inner[1], inner[3]), (inner[0], inner[3])]
for i in range(4):
    j = (i + 1) % 4
    mid = ((corners[i][0] + corners[j][0]) / 2, (corners[i][1] + corners[j][1]) / 2)
    h.poly("vh_trim", [W(*corners[i], 0), W(*corners[j], 0), W(*deep[j], DP), W(*deep[i], DP)], (0, -1, 0), STEEL)
h.poly("vh_glass_plain_small", [W(s, y, DP) for s, y in deep], (0, -1, 0))
h.poly("vh_trim", [W(P0, LAWN - .1, .012), W(P1, LAWN - .1, .012), W(P1, .12, .012), W(P0, .12, .012)], (0, -1, 0), BLACK)
h.named("front", (LEN, 0), (PANEW, 0), (0, -1, 0))
h.opened("front-pane", "front", "glazing", W, inner[0], inner[1], inner[2], inner[3], DP)
panes.append({"id": "front-pane", "a": [round(c, 3) for c in W(inner[0], 0)[:2]], "b": [round(c, 3) for c in W(inner[1], 0)[:2]], "out": [0, -1], "y0": inner[2], "y1": inner[3], "depth": DP})
# Its side towards the front door: black.
side = h.frame((PANEW, 0), (PANEW, STEP), (-1, 0))
h.poly("vh_trim", [side[1](s, y) for s, y in ((0, LAWN - .1), (STEP, LAWN - .1), (STEP, SOFFIT), (0, SOFFIT))], (-1, 0, 0), BLACK)
h.named("front-side", (PANEW, 0), (PANEW, STEP), (-1, 0, 0))
# The recess: slats, the front door hidden among them.
h.slats((PANEW, STEP), (-.07, STEP), (0, -1))
h.named("recess", (PANEW, STEP), (0, STEP), (0, -1, 0))
# The field side from the garden wall on: a black door, a slim pane, a black post, a long pane.
field = h.frame((0, 1.45), (0, 7.33), (-1, 0))
W = field[1]
h.bar(field, "vh_trim", 0, 1.02, LAWN - .1, SOFFIT, .0, .06, BLACK, ends="b", lie="")
h.named("field", (0, 1.45), (0, 7.33), (-1, 0, 0))
h.glass("field-slim", None, (0, 2.47), (0, 3.05), (-1, 0), 0, SOFFIT)
h.openings[-1]["wall"] = "field"
h.bar(field, "vh_trim", 1.6, 1.96, LAWN - .1, SOFFIT, -.005, .06, BLACK, lie="")
h.glass("field-pane", None, (0, 3.41), (0, 7.33), (-1, 0), 0, SOFFIT)
h.openings[-1]["wall"] = "field"
# The slatted box between the long pane and the terrace's.
h.slats((-.15, 7.33), (-.15, 7.78), (-1, 0))
h.slats((-.15, 7.78), (1.2, 7.78), (0, 1))
h.poly("vh_trim", [(-.15, 7.33, LAWN - .1), (0, 7.33, LAWN - .1), (0, 7.33, SOFFIT), (-.15, 7.33, SOFFIT)], (0, -1, 0), "#241a15")
# The terrace's panes: the long one, the glass corner, the door beside the inner corner, the last one to the pier.
h.glass("terrace-long", "terrace-long", (1.2, 7.78), (1.2, 12.0), (-1, 0), 0, SOFFIT, end=(.05, 0))
h.glass("terrace-end", "terrace-end", (1.2, 12.0), (4.0, 12.0), (0, 1), 0, SOFFIT, door=(1.85, 2.8), end=(0, .02))
h.glass("terrace-side", "terrace-side", (4.0, 12.0), (4.0, 14.63), (-1, 0), 0, SOFFIT, end=(.02, .05))
h.box("vh_trim", 1.235, 1.275, 11.925, 11.965, .05, SOFFIT - .05, BLACK, top=False)  # a slim post behind the glass corner
# The pier and the garden's end, with its one upright joint.
h.render("pier", (4.0, 14.63), (4.0, DEP), (-1, 0), .02, SOFFIT)
h.foot((4.0, 14.63), (4.0, DEP), (-1, 0))
JOINT = 5.8
h.render("garden-end-a", (4.0, DEP), (JOINT - .02, DEP), (0, 1), .02, SOFFIT)
h.render("garden-end-b", (JOINT + .02, DEP), (LEN, DEP), (0, 1), .02, SOFFIT)
h.foot((4.0, DEP), (LEN, DEP), (0, 1))
h.poly("vh_trim", [(JOINT - .02, DEP - .03, .02), (JOINT + .02, DEP - .03, .02), (JOINT + .02, DEP - .03, SOFFIT), (JOINT - .02, DEP - .03, SOFFIT)], (0, 1, 0), FOOT)
for s, way in ((JOINT - .02, 1), (JOINT + .02, -1)):
    h.poly("vh_trim", [(s, DEP, .02), (s, DEP - .03, .02), (s, DEP - .03, SOFFIT), (s, DEP, SOFFIT)], (way, 0, 0), FOOT)
# Towards the main house: a wide pane to the floor and a flush dark door beside it, for the rest plain.
home = h.render("home-side", (LEN, DEP), (LEN, 0), (1, 0), .02, SOFFIT, [(DEP - 9.93, DEP - 5.77, .02, SOFFIT, .08)])
h.foot((LEN, DEP), (LEN, 9.93), (1, 0))
h.foot((LEN, 5.77), (LEN, 0), (1, 0))
h.glass("home-pane", None, (LEN - .08, 8.63), (LEN - .08, 5.77), (1, 0), 0, SOFFIT, end=(.05, .05), depth=.02)
h.openings[-1]["wall"] = "home-side"
h.bar(home, "vh_trim", DEP - 9.93, DEP - 8.63, LAWN - .1, SOFFIT, .05, .09, DOOR, ends="b", lie="")

# --- the band and the canopy -----------------------------------------------------------------------------------------------
def band(a, b, out):
    h.render(None, a, b, out, SOFFIT, BAND + .01)


for a, b, out in ((LEN, 0), (PANEW, 0), (0, -1)), ((PANEW, 0), (PANEW, STEP), (-1, 0)), ((PANEW, STEP), (OVER, STEP), (0, -1)), ((OVER, STEP), (OVER, DEP - ROUND), (-1, 0)):
    band(a, b, out)
for i, (p, q) in enumerate(zip(ARC, ARC[1:])):  # the round corner, smooth: the render's clouds go on over it from the one side to the other
    way = lambda c: ((c[0] - OVER - ROUND) / ROUND, (c[1] - DEP + ROUND) / ROUND, 0)
    step = ROUND * math.pi / 2 / (len(ARC) - 1)
    pts = [(*p, SOFFIT), (*q, SOFFIT), (*q, BAND + .01), (*p, BAND + .01)]
    h.poly("vh_render", pts, way(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)), [rendered(c, way(c)) for c in pts],
           uv=[((h.run + (len(ARC) - 1 - i - k) * step) * .42, y * 1.9) for k, y in ((0, SOFFIT), (1, SOFFIT), (1, BAND + .01), (0, BAND + .01))], normals=[way(p), way(q), way(q), way(p)])
h.run += ROUND * math.pi / 2
for a, b, out in ((OVER + ROUND, DEP), (LEN, DEP), (0, 1)), ((LEN, DEP), (LEN, 0), (1, 0)):
    band(a, b, out)


def under(p):
    """The canopy's underside, a breath darker towards the glass (on the presets without the worked-out daylight)."""
    c = weather((p[0], p[1], 2))
    return tuple(k * .93 for k in c)


COVER = [(OVER, 7.6), (1.2, 7.6), (1.2, 12.0), (4.0, 12.0), (4.0, DEP), *ARC]
h.surface("vh_render", COVER, SOFFIT, -1, .7, shade=under)
h.surface("vh_render", [(OVER, STEP), (0.02, STEP), (0.02, 7.6), (OVER, 7.6)], SOFFIT, -1, 1.4, shade=under)


def edge(ring, y0, y1, deck, out=.012, wide=.28):
    """A flat roof's thin black edge: its face, its top, and down to the roof behind it."""
    outer, inner_, lip = offset(ring, -out), offset(ring, wide), offset(ring, wide)
    n = len(ring)
    for i in range(n):
        j = (i + 1) % n
        a, b = outer[i], outer[j]
        s = 1 if area(ring) > 0 else -1
        way = ((b[1] - a[1]) * s, -(b[0] - a[0]) * s, 0)
        h.poly("vh_edge", [(*a, y0), (*b, y0), (*b, y1), (*a, y1)], way, BLACK)
        h.poly("vh_edge", [(*a, y1), (*b, y1), (*lip[j], y1), (*lip[i], y1)], (0, 0, 1), BLACK)
        h.poly("vh_edge", [(*a, y0), (*b, y0), (*ring[j], y0), (*ring[i], y0)], (0, 0, -1), BLACK)
        h.poly("vh_edge", [(*inner_[i], deck), (*inner_[j], deck), (*inner_[j], y1), (*inner_[i], y1)], (-way[0], -way[1], 0), "#2a2a2b")


edge(CANOPY, BAND, EDGE, DECK)

# --- the upper floor ------------------------------------------------------------------------------------------------------
Y0 = EDGE - .01
# To the lane: one plane with a single slot, lined with black metal.
lane = h.render("up-lane", (LEN, STEP), (0, STEP), (0, -1), Y0, TOP, [(LEN - 8.51, LEN - 7.55, Y0, HEAD, .16)])
h.window("up-lane-slot", "up-lane", lane, LEN - 8.51, LEN - 7.55, Y0, HEAD, .16, lined=True)
# To the field: a tall window with a ribbed panel beside it, in the front part and again in the part behind.
west = h.render("up-field", (0, STEP), (0, 7.67), (-1, 0), Y0, TOP, [(1.51 - STEP, 4.0 - STEP, Y0, HEAD, .1)])
h.window("up-field-1", "up-field", west, 1.51 - STEP, 4.0 - STEP, Y0, HEAD, .1, panel=(1.51 - STEP, 2.08 - STEP))
step = h.render("up-step", (0, 7.67), (2.2, 7.67), (0, 1), Y0, TOP, [(1.07, 1.93, Y0, HEAD, .1)])
h.window("up-step-slit", "up-step", step, 1.07, 1.93, Y0, HEAD, .1, panel=(1.07, 1.5))
back = h.render("up-back", (2.2, 7.67), (2.2, 12.02), (-1, 0), Y0, TOP, [(9.05 - 7.67, 11.55 - 7.67, Y0, HEAD, .1)])
h.window("up-back-1", "up-back", back, 9.05 - 7.67, 11.55 - 7.67, Y0, HEAD, .1, panel=(11.0 - 7.67, 11.55 - 7.67))
end = h.render("up-garden", (2.2, 12.02), (LEN, 12.02), (0, 1), Y0, TOP, [(6.35 - 2.2, 8.31 - 2.2, Y0, HEAD, .2)])
h.window("up-garden-1", "up-garden", end, 6.35 - 2.2, 8.31 - 2.2, Y0, HEAD, .2)
h.render("up-home", (LEN, 12.02), (LEN, STEP), (1, 0), Y0, TOP)
edge(UPPER, TOP, TOP1, DECK1, .015, .3)

# --- the flat roofs: dark chippings ------------------------------------------------------------------------------------------
chip = linear(CHIPPINGS)


def roof_tone(p):
    k = 1 + .12 * cloud(p[0] / 1.3, p[1] / 1.3, 4)
    return tuple(c * k for c in chip)


h.surface("vh_roof", UPPER, DECK1, 1, 2.0, shade=roof_tone)
for ring in ([(PANEW, 0), (LEN, 0), (LEN, STEP), (PANEW, STEP)], [(OVER, 7.67), (2.2, 7.67), (2.2, 12.02), (OVER, 12.02)], [(OVER, 12.02), (LEN, 12.02), (LEN, DEP), *ARC]):
    h.surface("vh_roof", ring, DECK, 1, 2.0, shade=roof_tone)
# On the high roof: a flat light over the stairs and two pipes.
h.box("vh_edge", 5.6, 6.8, 6.2, 7.4, DECK1, DECK1 + .22, "#3a3b3d")
h.poly("vh_glass", [(5.68, 6.28, DECK1 + .224), (6.72, 6.28, DECK1 + .224), (6.72, 7.32, DECK1 + .224), (5.68, 7.32, DECK1 + .224)], (0, 0, 1))
for u, v, r, tall in ((3.4, 9.2, .06, .4), (8.2, 4.4, .08, .5)):
    h.tube("vh_edge", u, v, r, DECK1, DECK1 + tall, 10, "#4a4b4d", top=True)

# --- the garden wall, the slatted box beside it --------------------------------------------------------------------------------
WU0, WU1, WV0, WV1, WALL = -5.55, 1.45, .1, .4, 2.74
for a, b, out in (((WU0, WV0), (WU1, WV0), (0, -1)), ((WU1, WV0), (WU1, WV1), (1, 0)), ((WU1, WV1), (WU0, WV1), (0, 1)), ((WU0, WV1), (WU0, WV0), (-1, 0))):
    h.render(None, a, b, out, .02, WALL)
    h.foot(a, b, out)
edge([(WU0, WV0), (WU1, WV0), (WU1, WV1), (WU0, WV1)], WALL, WALL + .035, WALL, .015, .14)
# A slatted screen stands a metre behind it, from the house out: between the two is a nook, open to the garden.
SCREEN = (-1.27, 0, 1.42, 1.5)
h.slats((SCREEN[0], SCREEN[3]), (SCREEN[1], SCREEN[3]), (0, 1))
h.slats((SCREEN[1], SCREEN[2]), (SCREEN[0], SCREEN[2]), (0, -1))
h.poly("vh_trim", [(SCREEN[0], v, y) for v, y in ((SCREEN[2], LAWN - .1), (SCREEN[3], LAWN - .1), (SCREEN[3], SOFFIT), (SCREEN[2], SOFFIT))], (-1, 0, 0), BLACK)
h.box("vh_edge", SCREEN[0] - .01, SCREEN[1], SCREEN[2] - .01, SCREEN[3] + .01, SOFFIT, SOFFIT + .03, BLACK, bottom=True)
h.poly("vh_trim", [(0, v, y) for v, y in ((STEP, LAWN - .1), (1.45, LAWN - .1), (1.45, SOFFIT), (STEP, SOFFIT))], (-1, 0, 0), BLACK)

# --- small things on the walls -------------------------------------------------------------------------------------------------
h.box("vh_trim", LEN, LEN + .07, 10.12, 10.2, 1.4, 1.56, BLACK, bottom=True)  # by the side door
RECESS = (1.0, 3.0)
for u in RECESS:  # and two that shine down the slats beside the front door
    h.box("vh_trim", u - .036, u + .036, STEP - .112, STEP, 2.9, 3.05, BLACK, bottom=True)
h.box("vh_trim", LEN, LEN + .05, 1.55, 1.67, 5.7, 5.82, BLACK, bottom=True)
# The heat pump against that wall, on two feet.
h.box("vh_trim", LEN + .15, LEN + .5, 12.8, 13.8, .1, .86, "#cfcfcb", bottom=True)
h.box("vh_trim", LEN + .5, LEN + .505, 13.05, 13.55, .2, .7, "#6d6e6f")
for v in (12.95, 13.6):
    h.box("vh_trim", LEN + .12, LEN + .53, v, v + .06, LAWN - .05, .1, "#55565a")

# --- the ground ------------------------------------------------------------------------------------------------------------------
def slab_tone(p):
    k = .97 + .03 * cloud(p[0] / 1.6 + 31, p[1] / 1.6, 2)
    return (k, k, k)


# One slab from the garden's end to the nook behind the screen, a hand's breadth on under the walls and the panes.
UNDER = .1
TERRACE = [(TER[0], TER[2]), (4.0 + UNDER, TER[2]), (4.0 + UNDER, 12.0 - UNDER), (1.2 + UNDER, 12.0 - UNDER), (1.2 + UNDER, 7.6), (UNDER, 7.6), (UNDER, WV1 - .02), (TER[3], WV1 - .02), (TER[3], TER[1]), (TER[0], TER[1])]
h.surface("vh_slabs", TERRACE, 0, 1, 1.6, shade=slab_tone)
for a, b, out in ((TERRACE[-1], TERRACE[0], (-1, 0)), (TERRACE[0], TERRACE[1], (0, 1)), ((4.0, TER[2]), (4.0, DEP), (1, 0)), (TERRACE[-2], TERRACE[-1], (0, 1)), (TERRACE[-3], TERRACE[-2], (-1, 0))):
    pts = [(*a, LAWN - .1), (*b, LAWN - .1), (*b, 0), (*a, 0)]
    h.poly("vh_slabs", pts, (*out, 0), [tuple(c * .9 for c in slab_tone(p)) for p in pts])


def from_world(points):
    return [(x - A.x, A.y - z) for x, z in points]


def bent(points, n=4):
    """A line in one curve through `points` (Catmull-Rom), `n` pieces between each two."""
    P = [points[0], *points, points[-1]]
    out = []
    for a, b, c, d in zip(P, P[1:], P[2:], P[3:]):
        out += [tuple(.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) for k in (0, 1)) for t in (i / n for i in range(n))]
    return out + [points[-1]]


# Warm fine gravel before the front, its edge on the lawn in one long curve, and on past the side door as a narrow strip.
DRIVE_RING = from_world([(-18.0, 11.86), (-17.41, 12.2), (-16.38, 12.44), (-15.15, 12.87), (-14.04, 13.4), (-13.08, 13.94), (-12.44, 14.35), (-12.09, 14.74), (-11.95, 15.13), (-11.93, 15.42), (-11.99, 15.74),
                         *bent([(-5.0, 15.74), (-5.02, 14.0), (-4.95, 12.5), (-4.75, 11.2), (-4.58, 10.05), (-4.65, 9.0), (-5.0, 8.0), (-5.35, 7.1), (-5.5, 6.0)]), (-5.5, -3.18), (-6.0, -3.18), (-6.0, 11.9), (-12.0, 11.9), (-12.0, 11.0),
                         (-16.05, 11.0), (-16.05, 11.5), (-14.55, 11.5), (-14.55, 11.8), (-18.0, 11.8)])
warm = linear(DRIVE)


def drive_tone(p):
    k = .93 + .07 * cloud(p[0] / 1.8 + 5, p[1] / 1.8, 7)
    return tuple(c * k for c in warm)


h.surface("vh_gravel", DRIVE_RING, -.015, 1, 1.2, shade=drive_tone)
# Concrete slabs along the lane, three metres long, and a darker band along its edge.
KERB, LANE, GAP = 16.62, 16.96, .007
JOINTS = [-12.64 + 3.04 * k for k in range(-4, 4)]
marks = [-24.6, *[x for x in JOINTS if -24.4 < x < -3.4], -3.06]
rng = random.Random("strip")
strip_rgb = linear(STRIP)
for x0, x1 in zip(marks, marks[1:]):
    k = .95 + .07 * rng.random()
    for z0, z1, dark in ((15.74, KERB, 1.0), (KERB, LANE, .55)):
        ring = from_world([(x0 + GAP, z0), (x1 - GAP, z0), (x1 - GAP, z1), (x0 + GAP, z1)])
        h.poly("vh_slabs", [(*q, -.012) for q in ring], (0, 0, 1), [tuple(c * k * dark for c in strip_rgb)] * 4)
    if x1 < marks[-1]:  # the joint, filled to the top
        h.poly("vh_slabs", [(*q, -.012) for q in from_world([(x1 - GAP, 15.74), (x1 + GAP, 15.74), (x1 + GAP, LANE), (x1 - GAP, LANE)])], (0, 0, 1), [tuple(c * .16 for c in strip_rgb)] * 4)
STRIP_RING = from_world([(marks[0], 15.74), (marks[-1], 15.74), (marks[-1], LANE), (marks[0], LANE)])
for a, b, out in ((STRIP_RING[0], STRIP_RING[1], (0, 1)), (STRIP_RING[1], STRIP_RING[2], (1, 0)), (STRIP_RING[3], STRIP_RING[0], (-1, 0))):
    h.poly("vh_trim", [(*a, LAWN - .05), (*b, LAWN - .05), (*b, -.013), (*a, -.013)], (*out, 0), "#8d8a85")

# --- the picnic table in plain shapes: a wooden top and two benches on folded plates (its published size: 2.38 x 1.63 x 0.74 m) --
TU, TV = 2.05, 14.15
TABLE = {"at": [TU, TV], "size": [2.38, 1.63, .74], "bench": .45}
TIMBER, PLATE = "#c79c78", "#b9bcbf"
plain = lambda *q: h.box("vh_plain_small", *q, bottom=True)
plain(TU - 1.19, TU + 1.19, TV - .4, TV + .4, .70, .74, TIMBER)
for s in (-1, 1):
    v0, v1 = sorted((TV + s * .47, TV + s * .815))
    plain(TU - 1.19, TU + 1.19, v0, v1, .41, .45, TIMBER)
    for e in (-1, 1):  # each end is one folded plate: two broad legs slanting out to the ground, the benches' own beside them
        u = TU + e * 1.17
        for (fold, foot), color in ((((.10, .40), (.62, .36)), PLATE), (((.50, .815), (.73, .62)), "#d3d6d8")):
            y = .70 if fold[1] < .45 else .41
            pts = [(u, TV + s * fold[0], y), (u, TV + s * fold[1], y), (u, TV + s * foot[0], 0), (u, TV + s * foot[1], 0)]
            for way in (-1, 1):
                h.poly("vh_plain_small", pts, (way, 0, 0), color)

# --- the garden --------------------------------------------------------------------------------------------------------------------
# The lawn, mown in stripes along the house, up to the main house's hedge and to the lane's slabs; nothing of the meadow grows in it.
LAWN_RING = [(-25.0, 15.74), (-3.05, 15.74), (-3.05, -15.5), (-25.0, -15.5)]
# The hedge and the small tree in plain shapes: a box of leaves with loose ones round it, pale stems, a crown of clusters.
LEAVES = {"tree": ("#4a5a37", "#93a274"), "hedge": ("#3a5524", "#8a9c4e")}


def mix(kind, t):
    a, b = (linear(c) for c in LEAVES[kind])
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def leaf(p, way, size, color, face, wide=.55):
    """One flat leaf (or a cluster of them, seen from afar) from p along `way`; `face`: the way the green it is part of looks."""
    p, way, face = Vector(p), Vector(way), Vector(face)
    side = way.cross(face)
    side = side.normalized() * size * wide / 2 if side.length > 1e-3 else Vector((size * wide / 2, 0, 0))
    mid = p + way * size * .45
    pts = [tuple(p), tuple(mid + side), tuple(p + way * size), tuple(mid - side)]
    h.poly("vh_leaves_plain_small", pts, face, [color] * 4, normals=[tuple(face)] * 4)


hu0, hu1, hv0, hv1, htop = green.HEDGE
h.box("vh_hedge_plain_small", hu0, hu1, hv0, hv1, LAWN - .1, htop - .03)
for p, way, size, tone, face in green.hedge_leaves(620, .1):
    leaf(p, way, size, mix("hedge", tone), Vector(face) + Vector((0, 0, .35)), .62)
tu, tv = green.TREE
for points, r0, r1 in green.STEMS:
    n = len(points) - 1
    keep = [points[0], *points[1:-1:2], points[-1]] if n > 2 else points
    for (a, b), (ra, rb) in zip(zip(keep, keep[1:]), ((r0 + (r1 - r0) * i / (len(keep) - 1), r0 + (r1 - r0) * (i + 1) / (len(keep) - 1)) for i in range(len(keep) - 1))):
        way = (Vector(b) - Vector(a)).normalized()
        one = way.cross(Vector((.31, .95, .05))).normalized()
        two = way.cross(one)
        ring = [one * math.cos(k * math.tau / 4) + two * math.sin(k * math.tau / 4) for k in range(5)]
        for q, w in zip(ring, ring[1:]):
            o = Vector((tu, tv, 0))
            h.poly("vh_leaves_plain_small", [tuple(o + Vector(a) + q * ra), tuple(o + Vector(a) + w * ra), tuple(o + Vector(b) + w * rb), tuple(o + Vector(b) + q * rb)], tuple(q + w), [linear("#b9ab95")] * 4,
                   normals=[tuple(q), tuple(w), tuple(w), tuple(q)])
for a, _, c in green.twigs()[::2]:  # half of its twigs, a flat strip each: what is left of the crown in winter
    o, way = Vector((tu, tv, 0)), (Vector(c) - Vector(a)).normalized()
    side = way.cross(Vector(green.outwards(c))).normalized() * .006
    h.poly("vh_leaves_plain_small", [tuple(o + Vector(a) + side), tuple(o + Vector(c) + side * .4), tuple(o + Vector(c) - side * .4), tuple(o + Vector(a) - side)], green.outwards(c), [linear("#8f8069")] * 4)
crown = green.tree_leaves(5, .115)  # the last in their mesh: the game leaves out as many as the date has let fall
for p, way, size, tone in crown:
    leaf((p[0] + tu, p[1] + tv, p[2]), way, size, mix("tree", tone), green.outwards(p), .5)
garden = {
    "floor": [list(wpt(*p)) for p in FLOOR],  # indoors: no fallen leaves there
    "crown": 2 * len(crown),  # triangles, the last ones of vh_leaves_plain_small
    "lawns": [{"a": 90, "w": .525, "p": [LAWN_RING]}],  # the way its stripes run (degrees from the x axis) and how broad one is
    "trunk": {"x": wpt(*green.TREE)[0], "z": wpt(*green.TREE)[1], "h": 2.9, "r": 1.15},
    "plants": [{"kind": 1, "x": -19.7, "z": 10.85, "h": .82, "w": 1.25, "turn": .4, "tone": .5}, {"kind": 1, "x": -20.75, "z": 10.95, "h": .74, "w": 1.15, "turn": 2.1, "tone": .35},
               {"kind": 1, "x": -21.35, "z": 11.15, "h": .6, "w": .8, "turn": 4.0, "tone": .6}],
}

# --- the light ------------------------------------------------------------------------------------------------------------------------
LAMPS = [{"kind": "spot", "at": [u, v, SOFFIT]} for u, v in ((.55, 8.9), (.55, 11.2), (1.2, 13.4), (2.9, 13.4))]
LAMPS += [{"kind": "down", "at": [u, STEP, 2.98], "way": [0, -1]} for u in RECESS]  # over the slats beside the front door
LAMPS += [{"kind": "wall", "at": [LEN, 10.16, 1.48], "way": [1, 0]}]
OWN = [[*wpt(u, v), y, s] for u, v, y, s in ((.6, 10.0, 2.5, 5.8), (2.2, 13.2, 2.5, 6.2), (2.4, .2, 2.5, 3.6), (6.0, -.8, 2.2, 2.6), (LEN + .4, 7.2, 2.2, 2.0))]
OWN = [[x, round(F + y, 3), z, s] for x, z, y, s in OWN]
# In the rooms: spots in the ceilings, a lamp over the counter and the table, one standing, one over the desk, four upstairs.
CEIL = 2.688
LAMPS += [{"kind": "spot", "at": [u, v, CEIL], "strength": 5.5, "room": 1} for u, v in ((1.5, 4.5), (1.5, 6.5), (4.8, 4.4), (4.8, 6.5), (5.2, 8.9), (5.0, 11.2), (8.3, 10.6), (5.0, 13.6), (8.6, 13.4), (5.3, 1.0), (8.4, 1.0), (1.2, 2.0), (3.1, 2.0), (8.4, 4.6), (8.4, 7.9))]
LAMPS += [{"kind": "lantern", "at": [u, v, y], "strength": s, "room": 1} for u, v, y, s in ((3.22, 4.5, 1.7, .9), (3.22, 5.25, 1.7, .9), (3.22, 6.0, 1.7, .9), (3.35, 9.3, 1.56, 1.3), (3.35, 10.2, 1.56, 1.3), (9.1, 11.2, 1.34, 1.1), (6.35, 1.6, 1.96, 1.8),
                                                                                         (2.4, 3.0, 5.5, 2.0), (4.1, 9.8, 5.5, 1.0), (7.9, 9.9, 5.5, 1.8), (8.2, 2.8, 5.5, 2.0))]
STREET = []
WINDOWS = {p["id"]: None for p in panes}  # nothing stands behind them: the light comes out of the rooms themselves

places = light_places(h.faces, LIT, (LIGHT_SIZE[0], LIGHT_SIZE[1] // 2), ("vh_slabs", "vh_gravel"), unlit)
places = {name: {i: [(x, y / 2) for x, y in at] for i, at in own.items()} for name, own in places.items()}
data = {
    "home": NAME,
    "frame": {"A": [A.x, A.y], "T": [T.x, T.y], "N": [N.x, N.y], "note": "world = A + u T + v N; u along the front to the right seen from the lane, v into the garden; y over the terrace's slab"},
    "floor": {"relief": FT, "game": round(F, 3), "model": Z0},
    "storeys": {"soffit": SOFFIT, "deck": DECK, "first": EDGE, "firstCeiling": HEAD, "roof": DECK1},
    "colours": {"slats": SLATS, "black": BLACK, "steel": STEEL, "timber": TIMBER, "plate": PLATE, "door": DOOR},
    "pitch": PITCH,
    "footprint": [list(p) for p in FLOOR],
    "canopy": [[round(c, 3) for c in p] for p in CANOPY],
    "upper": [list(p) for p in UPPER],
    "walls": h.walls,
    "openings": h.openings,
    "slats": runs,
    "panes": panes,
    "ribs": ribs,
    "site": {"table": TABLE, "wall": [WU0, WU1, WV0, WV1, WALL], "screen": list(SCREEN), "pump": [LEN + .15, LEN + .5, 12.8, 13.8, .86], "terrace": list(TER),
             "drive": [[round(c, 3) for c in p] for p in DRIVE_RING], "strip": [[round(c, 3) for c in p] for p in STRIP_RING], "hedge": list(green.HEDGE), "tree": list(green.TREE)},
    "light": {"size": list(LIGHT_SIZE), "skyRoot": True, "tones": TONES, "fine": ["hf_rooms"], "out": ["vh_glass", "vh_glass_plain_small", "vh_plain_small", "vh_wood_plain_small", "vh_hedge_plain_small", "vh_leaves_plain_small"], "lamps": LAMPS, "street": STREET, "windows": WINDOWS},
}
DATA_OUT.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8", newline="\n")
GARDEN_OUT.write_text(json.dumps(garden, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
h.export(places, {"landmark": NAME, "alone": True, "ownLamps": OWN})
