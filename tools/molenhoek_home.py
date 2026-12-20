"""Home 6, a private home on Molenhoek: its outside as built.

  blender -b -P tools/molenhoek_home.py -- web/public/models/molenhoek_home.glb

writes the model and two public data files, both outside facts only:
- data/molenhoek_home.json: the frame, the floor, the storeys, the outer walls and every opening in them, so the
  inside (built elsewhere, sealed) fits the shell to the centimetre;
- web/src/data/molenhoek_home_shell.json: the public shell the page reads (the walk-in of world/walkIn.ts): the
  frame, the outside doors and the panes, its plot and `solids`, the house as lumps for walking into.

The house is found in web/src/data/village.json by one corner of its wall block and is keyed by model coordinates
only, never by an address. Its sizes and openings were measured on the reference images and a measured plan (private
source files, not in the repository); nothing of them is stored here but the numbers below, and nothing personal is
modelled (no number, name, letterbox or plate). Materials are the game's own textures by name and tint, or flat
colours per corner: no image is in the file.

What stands here: a long brick house of one and a half storeys under a steep clay tile roof, its ridge along the
street: a brick gable at the left end, a hip at the right. Two brick dormers in the front slope, either side of the
front door in its cream arched surround; French windows with a rail in their lower third. At the right end the
garage stands forward under a gable of its own, two sectional doors under segmental brick arches. Behind: a canopy on
posts along the rear wall, a glazed conservatory at the left end, a terrace of pale slabs.

The frame (every size below is in it): origin A, the front's left end seen from the street; u runs along the front
to the right, v into the house (the street lies at negative v); y is metres over the ground floor F. A world point
is A + u T + v N. The shell file uses world/walkIn.ts's frame: x = -u, z = v, turned by `a` round `o` = A.

Mesh names follow world/villageHouses.ts (snow, wet ground and glass know them). The panes (`vh_glass`) and the
leaves of the outside doors (`vh_doors`) have `shut` in their material's extras: near the house the walk-in shows its
own glass and doors in their place. The house as lumps is the shell's `solids`: the walk-in puts them in the world
and takes the lump that fills the house away once its inside has come (the roofs' stay).
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = Path(args[0] if args else ROOT / "web/public/models/molenhoek_home.glb").resolve()
DATA_OUT = ROOT / "data/molenhoek_home.json"
SHELL_OUT = ROOT / "web/src/data/molenhoek_home_shell.json"
VILLAGE = json.loads((ROOT / "web/src/data/village.json").read_text(encoding="utf-8"))
SIZES = json.loads((ROOT / "web/public/textures/sizes.json").read_text(encoding="utf-8"))
GROUND = json.loads((ROOT / "web/src/data/house_shell.json").read_text(encoding="utf-8"))["ground"]  # the game's flat ground (-0.1)
LUMPS_IN_MODEL = False  # the walk-in reads the shell's lumps (True: the model's own blocks, a house nobody walks into)

# --- the looks: one constant each, so a colour changes in one line --------------------------------------------------
BRICK = "#b78d7f"  # a calm rose-brown brick (nb_brick, the village houses' own), paler than the red ones of the street
SOLDIER = "#ad8274"  # the soldier courses and the garage's arches: the same brick on end, a little darker
ROOF = "#6f574d"  # weathered clay tiles, a dull brown (too grey for the village roofs' red toning, so drawn as it is)
CREAM = "#e8e1cf"  # the frames, the front door and its surround, the garage doors
FRAME = CREAM
SILL = "#6c7174"  # bluestone sills
GUTTER = "#3a3c3f"  # dark gutters along the eaves
STONE = "#787d80"  # bluestone: thresholds, the front step, the slabs along the front
WOOD = "#6e4a32"  # (a door in brown boards: none here, the helpers know it)
ZINC = "#8a8f92"  # downpipes
PANEL = "#d9d2bd"  # a door leaf's sunk panels
GRAVEL = "#a5a39d"  # the drive's grey gravel
EDGE = "#a9a7a1"  # the terrace's and the gravel's edge where the ground falls away
SOIL = "#4b3d31"  # a bed's bare soil
ALU = "#8b9186"  # the canopy's and the conservatory's grey-green aluminium
BLACK = "#1c1d1f"  # the sliding door's steel frame
VERGE = "#5a4038"  # the roofs' edges: the tiles' own dark red-brown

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
CORNER = (1290.19, -415.4)  # the front's left end seen from the street: a corner of its wall block in the village data
_blocks = [p for p in VILLAGE["prisms"] if p.get("d") is None and any(abs(q[0] - CORNER[0]) < .02 and abs(q[1] - CORNER[1]) < .02 for q in p["p"][0])]
if not _blocks:
    raise ValueError(f"no wall block has the corner {CORNER}; the data changed, review home 6")
OUTLINE = max((b["p"][0] for b in _blocks), key=len)
_i = next(i for i, q in enumerate(OUTLINE) if abs(q[0] - CORNER[0]) < .02 and abs(q[1] - CORNER[1]) < .02)
A = Vector(CORNER)
_next = Vector(OUTLINE[(_i + 1) % len(OUTLINE)])  # the front's other end, where the garage stands forward
if abs((_next - A).length - 14.48) > .06:
    raise ValueError(f"home 6's front is {(_next - A).length:.2f} m now; the data changed, review the house")
T = (_next - A).normalized()
N = Vector((T.y, -T.x))
if (Vector(tuple(sum(c) / len(c) for c in zip(*OUTLINE))) - A).dot(N) < 0:
    N = -N

FT = 11.8  # the ground floor in the relief's heights: a low step over the ground at the front door
F = FT + GROUND  # the same in the game's heights
Z0 = FT - terrain(*A)  # the model's heights are over the ground at its origin A
TER = -.03  # the terrace, a threshold below the floor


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


# --- sizes (metres) --------------------------------------------------------------------------------------------------
WALL = .35
UM = 14.45  # the main block's right end on the front: the wall between the house and the garage
UL = 21.45  # the garage's right wall
VM = 9.27  # the rear wall, of the house and the garage alike
VB = VM
VW = -1.45  # the garage's front, standing forward of the house's
EAVE, PITCH = 3.25, .92  # the main roof: eaves over the floor (on the walls' line), rise per metre
VR = VM / 2  # its ridge, along the front
RIDGE = EAVE + PITCH * VR
OVER = .3  # the eaves' overhang
VG = .08  # the tiles' edge beyond the left gable
UC, HS = (UM + UL) / 2, (UL - UM) / 2  # the garage's gable: its ridge runs back from the front, half its span
WP = .68  # its rise per metre: flatter than the main roof
WTOP = EAVE + WP * HS
FV = .06  # its tiles' edge beyond the gable
VE = (WTOP - EAVE) / PITCH  # where its ridge dies into the main roof's front slope
STOREYS = {"ceiling": 2.69, "first": 2.95, "firstCeiling": 5.35}
DOOR_S = 6.875  # the front door's middle
DORMERS = (4.33, 9.93)  # the two dormers' middles, either side of the door
CON = (.4, 8.4, 3.6)  # the conservatory: from, to along the rear wall, and its depth
CE, CR = 2.2, 2.64  # the conservatory's eaves and ridge, under the house's gutter


def main_h(u, v):
    """The main roof over (u, v): a slope from the front, one from the rear and the hip at the right end."""
    return EAVE + PITCH * min(v, VM - v, UL - u)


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


class Opening:
    """A hole in a wall: s its middle along the wall, y its bottom, w by h (over the floor).
    kind: window, door, garage, french (two glazed leaves that swing in), slide (sliding glass doors: leaf `move`
    slides, the others are fixed), glazing (fixed glass to the floor). leaf: a door's colour; WOOD gives brown boards,
    any other a smooth leaf (a garage door in sections).
    arch: the rise of a segmental arch over it (h is then the height at its springing); band: a rail in a window, as
    (where up the window, how tall): two bars with small uprights between them; sides: a front door's side lights,
    each this wide; surround: a front door's pilasters and arched head; lights: three small panes one over the other
    near a garage door's edge (-1 the left one, 1 the right one; drawn only)."""

    def __init__(self, name, s, y, w, h, kind="window", cols=2, rows=1, reveal=.16, sill=True, lintel=True, top=0.0, leaves=2, door=None, move=None,
                 leaf=WOOD, arch=0.0, band=None, sides=0.0, surround=False, lights=0):
        self.__dict__.update(locals())
        del self.__dict__["self"]


class Home:
    def __init__(self, meshes):
        self.meshes = meshes
        self.faces = defaultdict(list)
        self.blocks = []
        self.walls = []
        self.openings = []
        self.panes = []
        self.doors = []
        lows = [g(u, v) for u in (0, 4, 8, 12, 16, 20, UL) for v in (VW, 0, 4, 8, VM)]
        self.foot = min(lows) - .35  # the walls' feet: under the lowest ground at the house

    def vertex(self, p):
        w = T * p[0] + N * p[1]
        return (w.x, -w.y, p[2] + Z0)

    # --- faces -----------------------------------------------------------------------------------------------------
    def poly(self, mesh, pts, facing=None, color=None):
        if len(pts) < 3:
            return
        n = newell(pts)
        if n[0] ** 2 + n[1] ** 2 + n[2] ** 2 < 1e-10:
            return
        if facing is not None and n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] < 0:
            pts = pts[::-1]
        self.faces[mesh].append(([tuple(p) for p in pts], color))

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
        topf, tops = profile(top)
        botf, bots = profile(self.foot if bottom is None else bottom)
        holes = [(o.s - o.w / 2, o.s + o.w / 2, o.y, o.y + o.h + o.arch) for o in openings]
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
                    self.poly(mesh, [W(x, y) for x, y in rect], N3, color)
        self.walls.append({"name": name, "a": [round(a.x, 3), round(a.y, 3)], "b": [round(b.x, 3), round(b.y, 3)], "out": [round(n.x, 3), round(n.y, 3)]})
        for o in openings:
            self.opening(name, o, a, t, n, W, N3, T3, mesh, color)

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

    @staticmethod
    def arc(s0, s1, y1, rise, k=10):
        """A segmental arch over s0 to s1, springing at y1: its (s, y) points and its circle's middle."""
        c = (s1 - s0) / 2
        R = (c * c + rise * rise) / (2 * rise)
        phi = math.asin(c / R)
        sm, yc = (s0 + s1) / 2, y1 + rise - R
        return [(sm + R * math.sin(-phi + 2 * phi * i / k), yc + R * math.cos(-phi + 2 * phi * i / k)) for i in range(k + 1)], (sm, yc)

    def opening(self, wall, o, a, t, n, W, N3, T3, mesh, color):
        s0, s1, y0, y1, r = o.s - o.w / 2, o.s + o.w / 2, o.y, o.y + o.h, o.reveal
        fw, fr = .065, "vh_frames_small"
        plan = lambda s, d: (a.x + t.x * s - n.x * d, a.y + t.y * s - n.y * d)
        entry = {"id": o.name, "wall": wall, "kind": o.kind, "a": [round(x, 3) for x in plan(s0, 0)], "b": [round(x, 3) for x in plan(s1, 0)],
                 "y0": round(y0, 3), "y1": round(y1, 3), "depth": r}
        if o.arch:
            entry["arch"] = o.arch
        self.openings.append(entry)
        pts, mid = self.arc(s0, s1, y1, o.arch) if o.arch else (None, None)
        crown = y1 + o.arch
        # The reveal, in the wall's own stuff
        for s, facing in ((s0, T3), (s1, (-T3[0], -T3[1], 0))):
            self.poly(mesh, [W(s, y0, 0), W(s, y0, r), W(s, y1, r), W(s, y1, 0)], facing, color)
        if pts:  # under an arch: the wall between it and the hole's square top, and the arch's underside
            for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
                self.poly(mesh, [W(xa, ya, 0), W(xb, yb, 0), W(xb, crown, 0), W(xa, crown, 0)], N3, color)
                self.poly(mesh, [W(xa, ya, 0), W(xb, yb, 0), W(xb, yb, r), W(xa, ya, r)], (0, 0, -1), color)
        else:
            self.poly(mesh, [W(s0, y1, 0), W(s1, y1, 0), W(s1, y1, r), W(s0, y1, r)], (0, 0, -1), color)
        if not (o.sill and o.kind == "window"):
            self.poly(mesh, [W(s0, y0, 0), W(s1, y0, 0), W(s1, y0, r), W(s0, y0, r)], (0, 0, 1), color)

        def head(depth, col):
            """What fills an arch over its springing: a panel in the frame's colour (drawn from afar too)."""
            for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
                self.poly("vh_trim", [W(xa, y1 - fw, depth), W(xb, y1 - fw, depth), W(xb, yb, depth), W(xa, ya, depth)], N3, col)

        def ring(mesh_, thick, proud, col=None):
            """A band along an arch, `thick` outside it and `proud` of the wall: soldiers, or a door's moulded head."""
            out = lambda x, y: (x + (x - mid[0]) / math.hypot(x - mid[0], y - mid[1]) * thick, y + (y - mid[1]) / math.hypot(x - mid[0], y - mid[1]) * thick)
            for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
                (xc, yc), (xd, yd) = out(xb, yb), out(xa, ya)
                self.poly(mesh_, [W(xa, ya, -proud), W(xb, yb, -proud), W(xc, yc, -proud), W(xd, yd, -proud)], N3, col)
                if proud > .02:  # its outer and inner edges
                    self.poly(mesh_, [W(xd, yd, -proud), W(xc, yc, -proud), W(xc, yc, 0), W(xd, yd, 0)], (0, 0, 1), col)
                    self.poly(mesh_, [W(xa, ya, -proud), W(xb, yb, -proud), W(xb, yb, 0), W(xa, ya, 0)], (0, 0, -1), col)

        def pane(sa, sb, ya, yb, depth=r):
            """A window's glass: drawn (shut) and listed for the shell, 2 cm thick just inside it."""
            self.poly("vh_glass", [W(sa, ya, depth), W(sb, ya, depth), W(sb, yb, depth), W(sa, yb, depth)], N3)
            self.panes.append({"p": [[plan(sa, depth - .02), plan(sb, depth - .02), plan(sb, depth), plan(sa, depth)]], "y0": round(ya, 3), "y1": round(yb, 3)})

        def frame(sa, sb, ya, yb, mesh_=fr, col=FRAME, d0=r - .07, d1=r):
            self.wbox(W, N3, T3, mesh_, sa, sa + fw, ya, yb, d0, d1, col)
            self.wbox(W, N3, T3, mesh_, sb - fw, sb, ya, yb, d0, d1, col)
            self.wbox(W, N3, T3, mesh_, sa + fw, sb - fw, ya, ya + fw, d0, d1, col)
            self.wbox(W, N3, T3, mesh_, sa + fw, sb - fw, yb - fw, yb, d0, d1, col)

        def leaf(sa, sb, depth, glass, swing=0.0, slide=0.0, color_=WOOD):
            """An outside door's leaf for the shell (walkIn.ts's frame, heights over the floor): hinged at sa."""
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
            if glass:
                panel["frame"] = .07
                panel["colorOut"] = color_
                if not slide and not swing:
                    panel["handle"] = False  # a fixed leaf: no handle
            else:
                panel["handle"] = swing != 0
            return panel

        def glazed(sa, sb, ya, yb, d, col):
            """A glazed leaf as drawn from afar: its stiles and rails and its glass."""
            self.wbox(W, N3, T3, "vh_doors", sa, sb, ya, ya + .09, d - .05, d, col)
            self.wbox(W, N3, T3, "vh_doors", sa, sb, yb - .07, yb, d - .05, d, col)
            self.wbox(W, N3, T3, "vh_doors", sa, sa + .07, ya + .09, yb - .07, d - .05, d, col)
            self.wbox(W, N3, T3, "vh_doors", sb - .07, sb, ya + .09, yb - .07, d - .05, d, col)
            self.poly("vh_glass", [W(sa + .07, ya + .09, d - .025), W(sb - .07, ya + .09, d - .025), W(sb - .07, yb - .07, d - .025), W(sa + .07, yb - .07, d - .025)], N3)

        if o.kind in ("window", "glazing"):
            k = o.cols
            for c in range(k):
                pane(s0 + o.w * c / k, s0 + o.w * (c + 1) / k, y0, y1)
            frame(s0, s1, y0, y1)
            for c in range(1, k):
                x = s0 + o.w * c / k
                self.wbox(W, N3, T3, fr, x - .03, x + .03, y0 + fw, y1 - fw, r - .065, r, FRAME)
            for c in range(1, o.rows):
                y = y0 + o.h * c / o.rows
                self.wbox(W, N3, T3, fr, s0 + fw, s1 - fw, y - .02, y + .02, r - .06, r, FRAME)
            if o.band:
                ya = y0 + o.h * o.band[0]
                yb = ya + o.band[1]
                for y in (ya, yb):
                    self.wbox(W, N3, T3, fr, s0 + fw, s1 - fw, y - .02, y + .02, r - .06, r, FRAME)
                x = s0 + fw + .16
                while x < s1 - fw - .08:
                    self.wbox(W, N3, T3, fr, x - .012, x + .012, ya + .02, yb - .02, r - .055, r, FRAME)
                    x += .16
            if o.sill and o.kind == "window":
                self.wbox(W, N3, T3, "vh_stone", s0 - .04, s1 + .04, y0 - .045, y0, -.045, r, SILL)
        elif o.kind == "door":
            ylo, yhi = y0, y1 - o.top
            l0, l1 = (s0 + o.sides + fw / 2, s1 - o.sides - fw / 2) if o.sides else (s0 + fw, s1 - fw)  # the leaf
            if o.top:  # a glazed top light in three panes
                for c in range(3):
                    pane(l0 + (l1 - l0) * c / 3, l0 + (l1 - l0) * (c + 1) / 3, yhi, y1)
                for c in (1, 2):
                    x = l0 + (l1 - l0) * c / 3
                    self.wbox(W, N3, T3, fr, x - .025, x + .025, yhi, y1 - fw, r - .065, r, FRAME)
                self.wbox(W, N3, T3, fr, l0, l1, yhi - .03, yhi + .03, r - .07, r, FRAME)
            frame(s0, s1, y0 - fw, y1, d0=r - .06)
            d = r + .02
            if o.sides:  # a side light either side: a panel below, glass over it
                for x in (s0 + o.sides, s1 - o.sides):
                    self.wbox(W, N3, T3, fr, x - fw / 2, x + fw / 2, y0, y1 - fw, r - .07, r, FRAME)
                for sa, sb in ((s0 + fw, s0 + o.sides - fw / 2), (s1 - o.sides + fw / 2, s1 - fw)):
                    self.wbox(W, N3, T3, "vh_trim", sa, sb, y0, y0 + .3, r - .05, r, o.leaf)
                    pane(sa, sb, y0 + .3, y1 - fw)
            if pts:
                head(r, o.leaf)
            self.wbox(W, N3, T3, "vh_doors", l0, l1, ylo, yhi - .03, d - .05, d, o.leaf)
            if o.leaf == WOOD:
                x = l0 + .12
                while x < l1 - .05:  # the boards' joints
                    self.poly("vh_doors", [W(x - .006, ylo + .03, d - .052), W(x + .006, ylo + .03, d - .052), W(x + .006, yhi - .06, d - .052), W(x - .006, yhi - .06, d - .052)], N3, "#3e2a1d")
                    x += .12
                self.wbox(W, N3, T3, "vh_metal_small", l1 - .14, l1 - .1, ylo + .95, ylo + 1.15, d - .1, d - .05, "#2a2b2c")
            else:  # a smooth leaf with two sunk panels and a long bar handle on two posts
                for pa, pb in ((ylo + .16, ylo + .86), (ylo + 1.0, yhi - .2)):
                    self.poly("vh_doors", [W(l0 + .14, pa, d - .054), W(l1 - .14, pa, d - .054), W(l1 - .14, pb, d - .054), W(l0 + .14, pb, d - .054)], N3, PANEL)
                hb0, hb1 = l1 - .48, l1 - .1
                self.wbox(W, N3, T3, "vh_doors", hb0, hb1, ylo + .98, ylo + 1.01, d - .1, d - .075, "#8a8d90")
                for x in (hb0 + .03, hb1 - .03):
                    self.wbox(W, N3, T3, "vh_doors", x - .012, x + .012, ylo + .983, ylo + 1.007, d - .075, d - .05, "#8a8d90")
            self.wbox(W, N3, T3, "vh_stone", s0 - .03, s1 + .03, y0 - .04, y0, -.04, r, STONE)
            if o.surround:  # pilasters either side, a moulded head along the arch, a block where they meet
                for sa, sb in ((s0 - .16, s0), (s1, s1 + .16)):
                    self.wbox(W, N3, T3, "vh_trim", sa, sb, y0, y1, -.045, 0, o.leaf)
                    self.wbox(W, N3, T3, "vh_trim", sa - .03, sb + .03, y1 - .07, y1 + .03, -.065, 0, o.leaf)
                if pts:
                    ring("vh_trim", .16, .045, o.leaf)
            self.doors.append({"id": o.door[0], "name": o.door[1], "level": "gf", "y0": round(ylo, 3), "y1": round(yhi, 3),
                               "panels": [leaf(l0, l1, d - .025, False, swing=1.6, color_=o.leaf)]})
        elif o.kind == "garage":
            frame(s0, s1, y0 - fw, y1, d0=r - .06)
            d = r + .02
            if pts:
                head(r, o.leaf)
            self.wbox(W, N3, T3, "vh_doors", s0 + fw, s1 - fw, y0, y1 - fw, d - .05, d, o.leaf)
            if o.leaf == WOOD:  # boards
                x = s0 + fw + .15
                while x < s1 - fw - .05:
                    self.poly("vh_doors", [W(x - .007, y0 + .03, d - .052), W(x + .007, y0 + .03, d - .052), W(x + .007, y1 - fw - .03, d - .052), W(x - .007, y1 - fw - .03, d - .052)], N3, "#3e2a1d")
                    x += .15
            else:  # a sectional door: four smooth sections with a fine dark joint between them
                for k in (1, 2, 3):
                    y = y0 + (y1 - fw - y0) * k / 4
                    self.poly("vh_doors", [W(s0 + fw + .02, y - .008, d - .052), W(s1 - fw - .02, y - .008, d - .052), W(s1 - fw - .02, y + .008, d - .052), W(s0 + fw + .02, y + .008, d - .052)], N3, "#1f2225")
            if o.lights:
                x0 = s0 + fw + .22 if o.lights < 0 else s1 - fw - .22 - .5
                for k in range(3):
                    y = y0 + (y1 - fw - y0) * (1.9 + .85 * k) / 4
                    self.poly("vh_doors", [W(x0, y - .1, d - .054), W(x0 + .5, y - .1, d - .054), W(x0 + .5, y + .1, d - .054), W(x0, y + .1, d - .054)], N3, "#2b3236")
            p = leaf(s0 + fw, s1 - fw, d - .025, False, color_=o.leaf)
            p["handle"] = False
            p["lift"] = 2.05  # it rolls up into its head (doors.ts lift): room to walk under it, nothing above the roof
            self.doors.append({"id": o.door[0], "name": o.door[1], "level": "gf", "y0": round(y0, 3), "y1": round(y1 - fw, 3), "panels": [p]})
        elif o.kind == "french":
            frame(s0, s1, y0 - fw, y1, d0=r - .06)
            d = r + .02
            sm = (s0 + s1) / 2
            glazed(s0 + fw, sm, y0, y1 - fw, d, o.leaf)
            glazed(sm, s1 - fw, y0, y1 - fw, d, o.leaf)
            self.doors.append({"id": o.door[0], "name": o.door[1], "level": "gf", "y0": round(y0, 3), "y1": round(y1 - fw, 3),
                               "panels": [leaf(s0 + fw, sm, d - .025, True, swing=1.5, color_=o.leaf), leaf(s1 - fw, sm, d - .025, True, swing=1.5, color_=o.leaf)]})
            self.wbox(W, N3, T3, "vh_stone", s0 - .03, s1 + .03, y0 - .04, y0, -.04, r, STONE)
        elif o.kind == "slide":
            col = FRAME if o.leaf == WOOD else o.leaf
            frame(s0, s1, y0 - fw, y1, col=col, d0=r - .14)
            k = o.leaves
            lw = (o.w - 2 * fw) / k
            panels = []
            for c in range(k):
                sa = s0 + fw + lw * c - (.03 if c else 0)
                sb = s0 + fw + lw * (c + 1) + (.03 if c < k - 1 else 0)
                moving = c == o.move if o.move is not None else (c == k // 2 if k > 2 else c == k - 1)
                d = r - .03 if moving else r - .1  # the moving leaf runs in front of the fixed one(s)
                glazed(sa, sb, y0, y1 - fw, d, col)
                panels.append(leaf(sa, sb, d - .025, True, slide=-(lw - .06) if moving else 0, color_=col))
            self.doors.append({"id": o.door[0], "name": o.door[1], "level": "gf", "y0": round(y0, 3), "y1": round(y1 - fw, 3), "panels": panels})
            if o.sill:
                self.wbox(W, N3, T3, "vh_stone", s0 - .03, s1 + .03, y0 - .04, y0, -.04, r, STONE)
        if o.lintel:
            if pts:  # an arch of soldiers, a centimetre proud, and its keystone
                ring("vh_soldier", .215, .01)
                self.wbox(W, N3, T3, "vh_trim", o.s - .1, o.s + .1, crown - .02, crown + .27, -.035, 0, CREAM)
            else:  # a soldier course: the wall's brick on end over the opening, a centimetre proud
                self.wbox(W, N3, T3, "vh_soldier", s0 - .06, s1 + .06, y1, y1 + .215, -.01, 0)

    # --- roofs -----------------------------------------------------------------------------------------------------
    def roof(self, pts, free=(), under="#3a3937", edge="#2c2b29", thick=.14, board=None):
        """A roof plane of tiles (3D points), its underside and, on its free edges (i: pts[i] to pts[i+1]), a board."""
        if newell(pts)[2] < 0:
            pts = pts[::-1]
            k = len(pts)
            free = [(k - 2 - i) % k for i in free]
        self.poly("vh_roof", pts, (0, 0, 1))
        self.poly("vh_trim", [(u, d, y - thick) for u, d, y in pts], (0, 0, -1), under)
        cx = sum(p[0] for p in pts) / len(pts)
        cd = sum(p[1] for p in pts) / len(pts)
        for i in free:
            a, b = pts[i], pts[(i + 1) % len(pts)]
            deep = board or thick
            self.poly("vh_trim", [a, b, (b[0], b[1], b[2] - deep), (a[0], a[1], a[2] - deep)], ((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cd, 0), edge)

    def gutter(self, a, b, out, down=()):
        """A gutter under an eaves edge (a to b, 3D at the board's foot), and downpipes at (u, v, foot) points."""
        o = Vector((out[0], out[1])).normalized()
        a2, b2 = Vector((a[0], a[1])) + o * .07, Vector((b[0], b[1])) + o * .07
        y = min(a[2], b[2])
        self.seg("vh_frames_small", tuple(a2), tuple(b2), .13, y - .11, y + .02, GUTTER)
        for u, d, foot in down:
            p = Vector((u, d))
            t = (b2 - a2).normalized()
            q = a2 + t * max(0, min((b2 - a2).length, (p - a2).dot(t)))
            self.box("vh_frames_small", q.x - .04, q.x + .04, q.y - .04, q.y + .04, y - .4, y - .1, ZINC)
            if (q - p).length > .05:
                self.seg("vh_frames_small", tuple(q), tuple(p), .08, y - .46, y - .38, ZINC)
            self.box("vh_frames_small", p.x - .045, p.x + .045, p.y - .045, p.y + .045, foot - .05, y - .4, ZINC)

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

    # --- out -------------------------------------------------------------------------------------------------------
    def export(self, extras):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        root = bpy.data.objects.new("molenhoek_home", None)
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
            if "alpha" in spec:  # see-through glass
                shader.inputs["Alpha"].default_value = spec["alpha"]
                mat.diffuse_color = (*rgb, spec["alpha"])
                mat.surface_render_method = "BLENDED"
            if spec.get("shut"):
                mat["shut"] = 1  # world/walkIn.ts shows it only from afar
            if texture:
                mat["texture"], mat["tint"] = texture, tint
                if "normalScale" in spec:
                    mat["normalScale"] = spec["normalScale"]
            mesh = bpy.data.meshes.new(name)
            verts, idx = [], []
            for pts, _ in polygons:
                idx.append(list(range(len(verts), len(verts) + len(pts))))
                verts.extend(self.vertex(p) for p in pts)
            mesh.from_pydata(verts, [], idx)
            mesh.update()
            mesh.materials.append(mat)
            if texture:
                uv = mesh.uv_layers.new(name="UVMap")
                assert texture in SIZES
                for poly in mesh.polygons:
                    nrm = poly.normal
                    u = Vector((1, 0, 0)) if abs(nrm.z) > .99 else Vector((0, 0, 1)).cross(nrm).normalized()
                    v = nrm.cross(u)
                    for k in poly.loop_indices:
                        p = mesh.vertices[mesh.loops[k].vertex_index].co
                        uv.data[k].uv = (round(p.dot(v), 4), round(p.dot(u), 4)) if spec.get("turn") else (round(p.dot(u), 4), round(p.dot(v), 4))
            elif any(c for _, c in polygons):
                colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="CORNER")
                node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
                node.layer_name = "Color"
                mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
                for poly, (_, c) in zip(mesh.polygons, polygons):
                    col = (*linear(c or tint), 1)
                    for k in poly.loop_indices:
                        colors.data[k].color = col
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.collection.objects.link(obj)
            obj.parent = root
            mesh.calc_loop_triangles()
            triangles += len(mesh.loop_triangles)
            report.append(f"{name} {len(mesh.loop_triangles)}")
        OUT.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_extras=True, export_yup=True,
                                  export_vertex_color="MATERIAL", export_cameras=False, export_lights=False)
        print(f"molenhoek_home: {triangles} triangles, {len(self.faces)} meshes, {OUT.stat().st_size} bytes; " + ", ".join(report))


# ======================================================================================================================
MESHES = {
    "vh_brick": {"texture": "nb_brick", "tint": BRICK, "normalScale": .6},
    "vh_soldier": {"texture": "nb_brick", "tint": SOLDIER, "normalScale": .6, "turn": True},  # its bricks on end
    "vh_roof": {"texture": "roof_tiles", "tint": ROOF, "normalScale": .9},
    "vh_paving": {"texture": "gravel", "tint": GRAVEL},  # the drive's and the front strip's gravel (wet and snow as paving)
    "vh_gravel": {"texture": "terrace", "tint": "#d2d0ca"},  # the terrace's large pale slabs (wet and snow as gravel)
    "vh_trim": {"tint": "#ffffff", "rough": .82},
    "vh_stone": {"tint": "#ffffff", "rough": .9},
    "vh_glass": {"tint": "#46514f", "rough": .2, "metal": .2, "shut": True},
    "vh_roof_glass": {"tint": "#ffffff", "rough": .08, "metal": .5},  # the roof windows' glass: drawn, not one of the panes
    "vh_clear": {"tint": "#b7c6c2", "rough": .08, "metal": .3, "alpha": .3},  # the conservatory's glass: one looks through it
    "vh_doors": {"tint": "#ffffff", "rough": .6, "shut": True},
    "vh_frames_small": {"tint": "#ffffff", "rough": .6},
    "vh_metal_small": {"tint": "#ffffff", "rough": .45, "metal": .4},
}

h = Home(MESHES)
ye = EAVE - OVER * PITCH  # the main roof's edge over the eaves
wye = EAVE - OVER * WP  # the garage roof's
front_h = lambda u, v: EAVE + PITCH * v
rear_h = lambda u, v: EAVE + PITCH * (VM - v)
hip_h = lambda u, v: EAVE + PITCH * (UL - u)
wl_h = lambda u, v: EAVE + WP * (u - UM)
wr_h = lambda u, v: EAVE + WP * (UL - u)

# --- the main block ---------------------------------------------------------------------------------------------------
# The front: four French windows with a rail in their lower third, the front door between them in its surround.
BAND = (.27, .13)
fwin = lambda name, s, y, w, top: Opening(name, s, y, w, top - y, band=BAND)
front = [fwin("front-1", 1.98, .36, 1.37, 2.25), fwin("front-2", 4.30, .05, 1.50, 2.25), fwin("front-3", 9.83, .05, 1.32, 2.28), fwin("front-4", 12.5, .05, 1.1, 2.28),
         Opening("front-door", DOOR_S, 0, 1.96, 2.2, "door", reveal=.2, lintel=False, arch=.34, sides=.5, surround=True, door=("mh-home-front", "front door"), leaf=CREAM)]
h.wall("front", (0, 0), (UM, 0), (0, -1), EAVE - .02, front)
# Under the eaves a band of bricks on end, a little proud, front and back.
h.box("vh_soldier", 0, UM, -.015, 0, EAVE - .3, EAVE - .08)
h.box("vh_soldier", 0, UL, VM, VM + .015, EAVE - .3, EAVE - .08)
# A wall lantern either side of the front door; the right one's glass glows at night (world/uplights.ts).
for s in (DOOR_S - 1.25, DOOR_S + 1.52):
    h.box("vh_metal_small", s - .05, s + .05, -.09, 0, 1.95, 2.0, "#2a2c2e")
    h.box("vh_frames_small", s - .06, s + .06, -.2, -.08, 1.78, 2.0, "#e9e2cf")
    h.box("vh_metal_small", s - .08, s + .08, -.22, -.06, 2.0, 2.04, "#2a2c2e")
lx, lz = wpt(DOOR_S + 1.52, -.14)
lantern = [lx, round(F + 1.89, 3), lz]
# The left end: a brick gable, one window downstairs; on it a small flat canopy.
h.wall("left", (0, 0), (0, VM), (-1, 0), [(0, EAVE - .03), (VR, RIDGE - .03), (VM, EAVE - .03)], [Opening("left-window", 2.96, .65, 1.27, 1.62)])
h.box("vh_trim", -1.6, 0, .4, 4.4, 2.5, 2.58, ALU, bottom=True)
h.block("steel", [(-1.6, .4), (0, .4), (0, 4.4), (-1.6, 4.4)], 2.5, 2.58)
# The back, of the house and the garage in one line: the sliding door and the back door (both inside the
# conservatory), two high windows, the garage's glazed double door and its narrow window. The names say where an
# opening is, never what lies behind it.
back = [Opening("terrace-door", 2.92, 0, 4.0, 2.19, "slide", leaves=2, sill=False, lintel=False, door=("mh-home-terrace", "sliding door"), leaf=BLACK),
        Opening("back-door", 6.27, 0, 1.15, 2.26, "door", reveal=.18, door=("mh-home-back", "back door"), leaf=CREAM),
        Opening("back-window-1", 9.11, 1.18, 1.38, 1.13),
        Opening("back-window-2", 11.36, 1.11, .96, 1.14, cols=1),
        Opening("garage-glass-door", 16.4, 0, 1.7, 2.2, "french", reveal=.18, door=("mh-home-garage-back", "glass door"), leaf=CREAM),
        Opening("garage-window", 19.5, 1.0, .6, 1.2, cols=1)]
h.wall("back", (0, VM), (UL, VM), (0, 1), EAVE - .02, back)

# --- the garage, standing forward under its own gable ----------------------------------------------------------------
gdoor = lambda i, s, side: Opening(f"garage-door-{i}", s, 0, 2.85, 2.1, "garage", reveal=.18, arch=.16, door=(f"mh-home-garage-{i}", "garage door"), leaf=CREAM, lights=side)
h.wall("wing-front", (UM, VW), (UL, VW), (0, -1), [(0, EAVE - .03), (HS, WTOP - .03), (2 * HS, EAVE - .03)], [gdoor(1, 1.875, -1), gdoor(2, 5.125, 1)])
h.wall("wing-left", (UM, VW), (UM, 0), (-1, 0), EAVE - .02)
h.wall("wing-right", (UL, VW), (UL, VM), (1, 0), EAVE - .02)
vy = WTOP - .85  # a small diamond vent high in the gable
h.poly("vh_metal_small", [(UC, VW - .012, vy - .16), (UC + .16, VW - .012, vy), (UC, VW - .012, vy + .16), (UC - .16, VW - .012, vy)], (0, -1, 0), "#2b2523")

# --- roofs ---------------------------------------------------------------------------------------------------------------
# Five planes: the main roof's front and rear slopes and its hip over the garage's far wall; the garage gable's two
# slopes, which meet the front slope in two valleys from the eaves up to where the gable's ridge dies into it.
VAL = OVER * WP / PITCH  # how far before the front wall the valleys reach the roofs' edge
up = lambda ring, f: [(u, v, f(u, v)) for u, v in ring]
h.roof(up([(-VG, -OVER), (UM - OVER, -OVER), (UM - OVER, -VAL), (UC, VE), (UL, 0), (UL - VR, VR), (-VG, VR)], front_h), free=(0, 1, 6), edge=VERGE, board=.22)
h.roof(up([(-VG, VM + OVER), (UL + OVER, VM + OVER), (UL - VR, VR), (-VG, VR)], rear_h), free=(0, 3), edge=VERGE, board=.22)
h.roof(up([(UL + OVER, VM + OVER), (UL - VR, VR), (UL, 0), (UL + OVER, -VAL)], hip_h), free=(3,), edge=VERGE, board=.22)
h.roof(up([(UM - OVER, VW - FV), (UC, VW - FV), (UC, VE), (UM - OVER, -VAL)], wl_h), free=(0, 3), edge=VERGE, board=.22)
h.roof(up([(UC, VW - FV), (UL + OVER, VW - FV), (UL + OVER, -VAL), (UC, VE)], wr_h), free=(0, 1), edge=VERGE, board=.22)
h.rod("vh_roof", (-VG - .01, VR, RIDGE + .02), (UL - VR, VR, RIDGE + .02), .1, 6)  # the ridge
h.rod("vh_roof", (UL - VR, VR, RIDGE + .02), (UL + OVER, VM + OVER, ye + .02), .09, 6)  # the two hips
h.rod("vh_roof", (UL - VR, VR, RIDGE + .02), (UL, 0, EAVE + .02), .09, 6)
h.rod("vh_roof", (UC, VW - FV - .01, WTOP + .02), (UC, VE, WTOP + .02), .09, 6)  # the garage gable's ridge
# Gutters along the eaves, dark; grey downpipes at the front's two ends and at the garage's far rear corner.
gy = ye - .2
h.gutter((-VG, -OVER, gy), (UM - OVER, -OVER, gy), (0, -1), down=[(.14, -.06, g(.14, -.06) - .1), (UM - .16, -.06, -.3)])
h.gutter((-VG, VM + OVER, gy), (UL + OVER, VM + OVER, gy), (0, 1), down=[(UL - .16, VM + .06, g(UL - .16, VM + .06) - .1)])
h.gutter((UL + OVER, VW - FV, gy), (UL + OVER, VM + OVER, gy), (1, 0))
h.gutter((UM - OVER, VW - FV, wye - .2), (UM - OVER, -VAL, wye - .2), (-1, 0))

# Two brick dormers in the front slope, each over a window: a brick face with a cross window under a small tiled
# gable, its cheeks hung with tiles.
DV, DW, DE, DT = .95, .75, 5.45, 6.2  # the face's distance in from the front wall, half its width, its eaves and its top
for i, c in enumerate(DORMERS):
    base = front_h(c, DV)
    h.wall(f"dormer-{i + 1}", (c - DW, DV), (c + DW, DV), (0, -1), [(0, DE - .02), (DW, DT - .02), (2 * DW, DE - .02)],
           [Opening(f"dormer-window-{i + 1}", DW, base + .16, .8, 1.02, rows=2, reveal=.1)], bottom=base - .08)
    for s in (-1, 1):
        u = c + s * DW
        h.poly("vh_roof", [(u, DV, base), (u, (DE - EAVE) / PITCH, DE), (u, DV, DE)], (s, 0, 0))
        ue, e = c + s * (DW + .12), DE - .12  # its roof's edge, a hand beyond the cheek
        h.roof([(ue, DV - .14, e), (c, DV - .14, DT), (c, (DT - EAVE) / PITCH, DT), (ue, (e - EAVE) / PITCH, e)], free=(0, 3), edge=VERGE, thick=.08)
    h.rod("vh_roof", (c, DV - .15, DT + .02), (c, (DT - EAVE) / PITCH, DT + .02), .07, 6)

# Two brick chimneys on the ridge, each under a stone slab and a small dark cowl.
CHIMNEYS = (5.0, 14.0)
CH = RIDGE + 1.05
for c in CHIMNEYS:
    h.prism("vh_brick", [(c - .3, VR - .38), (c + .3, VR - .38), (c + .3, VR + .38), (c - .3, VR + .38)], RIDGE - .45, CH)
    h.box("vh_stone", c - .36, c + .36, VR - .44, VR + .44, CH, CH + .07, "#8f8c86", bottom=True)
    for du in (-.2, .2):
        for dv in (-.26, .26):
            h.box("vh_metal_small", c + du - .025, c + du + .025, VR + dv - .025, VR + dv + .025, CH + .07, CH + .25, "#3a3531")
    h.box("vh_metal_small", c - .3, c + .3, VR - .36, VR + .36, CH + .25, CH + .29, "#3a3531", bottom=True)

# Three roof windows in the rear slope, drawn on the tiles only (no opening): a grey frame 7 cm proud, the glass below it.
SL = math.hypot(1, PITCH)  # metres of slope per metre of v
off = lambda u, v, d: (u, v + d * PITCH / SL, rear_h(u, v) + d / SL)  # d: off the slope
for c in (5.1, 8.8, 13.2):
    u0, u1, va = c - .47, c + .47, VM - 1.7
    vb = va - 1.18 / SL
    rw = [(u0, va), (u1, va), (u1, vb), (u0, vb)]
    rin = [(u0 + .07, va - .07 / SL), (u1 - .07, va - .07 / SL), (u1 - .07, vb + .07 / SL), (u0 + .07, vb + .07 / SL)]
    for k in range(4):
        (ua, wa), (ub, wb) = rw[k], rw[(k + 1) % 4]
        (ia, ja), (ib, jb) = rin[k], rin[(k + 1) % 4]
        side = ((ua + ub) / 2 - c, (wa + wb) / 2 - (va + vb) / 2, 0)
        h.poly("vh_frames_small", [off(ua, wa, 0), off(ub, wb, 0), off(ub, wb, .07), off(ua, wa, .07)], side, "#4a4d50")
        h.poly("vh_frames_small", [off(ua, wa, .07), off(ub, wb, .07), off(ib, jb, .07), off(ia, ja, .07)], (0, PITCH, 1), "#4a4d50")
        h.poly("vh_frames_small", [off(ia, ja, .04), off(ib, jb, .04), off(ib, jb, .07), off(ia, ja, .07)], (-side[0], -side[1], 0), "#4a4d50")
    h.poly("vh_roof_glass", [off(u, v, .04) for u, v in rin], (0, PITCH, 1), "#1b2125")

# --- behind the house: the canopy, the conservatory, the terrace -------------------------------------------------------
# The canopy: a thin flat roof of grey-green aluminium under the eaves, from the conservatory to the garage's end, on
# three posts.
K0, K1, KD, KU, KT = CON[1], UL - .25, 3.5, 2.54, 2.64  # from, to, its depth, its underside and its top
h.box("vh_trim", K0, K1, VM, VM + KD, KU, KT, ALU, bottom=True)
h.box("vh_trim", K0, K1, VM + KD - .06, VM + KD + .04, KU - .08, KT + .03, ALU, bottom=True)
h.block("steel", [(K0, VM), (K1, VM), (K1, VM + KD + .04), (K0, VM + KD + .04)], KU - .08, KT + .03)
for u in (10.45, 15.0, K1 - .15):
    ring = [(u - .05, VM + KD - .11), (u + .05, VM + KD - .11), (u + .05, VM + KD - .01), (u - .05, VM + KD - .01)]
    h.prism("vh_trim", ring, TER, KU, ALU)
    h.block("steel", ring, TER, KU)

# The conservatory: grey-green aluminium and glass against the rear wall, over the sliding door and the back
# door; a low glass roof in two slopes, its ridge square to the house. Its glass is see-through and does not break;
# its two side doors are drawn shut.
C0, C1, CD = CON
CV, CM, PS = VM + CD, (CON[0] + CON[1]) / 2, .09  # its front, its middle, its posts' width
con_h = lambda u: CE + (CR - CE) * (1 - abs(u - CM) / (CM - C0))
bar = lambda u0, u1, v0, v1, y0, y1: h.box("vh_trim", u0, u1, v0, v1, y0, y1, ALU, bottom=True)
for k in range(5):  # the front's posts, up to the gable's rake
    u = C0 + (C1 - C0) * k / 4
    bar(u - PS / 2, u + PS / 2, CV - PS / 2, CV + PS / 2, TER, con_h(u))
bar(C0, C1, CV - .03, CV + .03, TER, TER + .09)
bar(C0, C1, CV - .03, CV + .03, 2.0, 2.06)
for u, s in ((C0, -1), (C1, 1)):  # the two sides: posts, rails, the eaves' beam, a door at the garden end
    for v in (VM + PS / 2, VM + CD / 2):
        bar(u - PS / 2, u + PS / 2, v - PS / 2, v + PS / 2, TER, CE)
    bar(u - .03, u + .03, VM, CV, TER, TER + .09)
    bar(u - .03, u + .03, VM, CV, 2.0, 2.06)
    bar(u - .04, u + .04, VM, CV, CE - .09, CE)
    for v in (CV - 1.05, CV - .12):
        bar(u - .035, u + .035, v - .03, v + .03, TER + .09, 2.0)
    bar(u - .035, u + .035, CV - 1.05, CV - .12, .95, 1.01)
    h.box("vh_metal_small", u + s * .035, u + s * .075, CV - .95, CV - .83, 1.02, 1.05, "#2a2c2e")
    h.rod("vh_trim", (u, CV, CE), (CM, CV, CR), .04, 4, ALU)  # the gable's rake
    for k in range(5):  # the roof's rafters
        v = VM + .04 + (CD - .04) * k / 4
        h.rod("vh_trim", (u, v, CE), (CM, v, CR), .028, 4, ALU, caps=False)
    h.poly("vh_clear", [(u, VM, TER + .09), (u, CV, TER + .09), (u, CV, CE), (u, VM, CE)], (s, 0, 0))
    h.poly("vh_clear", [(u, VM, CE), (u, CV, CE), (CM, CV, CR), (CM, VM, CR)], (s * (CR - CE), 0, CM - C0))
bar(CM - .05, CM + .05, VM, CV + .04, CR - .07, CR + .03)  # the ridge
h.poly("vh_clear", [(C0, CV, TER + .09), (C1, CV, TER + .09), (C1, CV, CE), (CM, CV, CR), (C0, CV, CE)], (0, 1, 0))
for ring in ([(C0, CV - .04), (C1, CV - .04), (C1, CV + .04), (C0, CV + .04)], [(C0 - .04, VM), (C0 + .04, VM), (C0 + .04, CV), (C0 - .04, CV)],
             [(C1 - .04, VM), (C1 + .04, VM), (C1 + .04, CV), (C1 - .04, CV)]):
    h.block("steel", ring, TER, CE)
h.block("steel", [(C0, VM), (C1, VM), (C1, CV), (C0, CV)], CE, CR)
# The stove's flue: a stainless pipe up the rear wall beside the conservatory, to over the ridge's height.
h.rod("vh_metal_small", (.19, VM + .16, .3), (.19, VM + .16, RIDGE - .4), .075, 8, "#b9bbb8")

# The terrace: large pale slabs a threshold below the floor, behind the whole house and in a strip along its left
# end, as far back as the ground stays level. Where the ground falls away from it, it stands on a low wall of the
# house's brick. Three steps down to the lawn behind.
TU0, TU1, TV1 = -1.7, 20.0, 14.6  # its left edge, its right edge and its rear edge
TERR = [(TU0, -1.3), (0, -1.3), (0, VM), (TU1, VM), (TU1, TV1), (TU0, TV1)]
ter_h = lambda u, v: TER
h.surface("vh_gravel", TERR, ter_h, cell=1.0)
for a, b, out in (((TU0, -1.3), (0, -1.3), (0, -1)), ((0, -1.3), (0, 0), (1, 0)), ((TU0, TV1), (TU0, -1.3), (-1, 0)), ((TU0, TV1), (TU1, TV1), (0, 1)), ((TU1, VM), (TU1, TV1), (1, 0))):
    h.edge_faces("vh_stone", a, b, ter_h, out, EDGE)
    low = min(g(a[0] + (b[0] - a[0]) * t / 8, a[1] + (b[1] - a[1]) * t / 8) for t in range(9)) - .3
    if TER - low > .5:
        h.seg("vh_brick", a, b, .22, low, TER - .02)
LOW = min(g(u, v) for u in (TU0, 8, UL + .4) for v in (-16.8, 0, TV1)) - .6  # under every built-up surface
h.block("pave_grey", TERR, LOW, TER)
SU0, SU1 = 9.0, 10.8
for k in (1, 2, 3):
    top, v0 = TER - .15 * k, TV1 + .3 * (k - 1)
    h.box("vh_stone", SU0, SU1, v0, v0 + .3, min(g(SU0, v0 + .3), g(SU1, v0 + .3)) - .3, top, EDGE)
    h.block("concrete", [(SU0, v0), (SU1, v0), (SU1, v0 + .3), (SU0, v0 + .3)], LOW, top)

# --- before the house: the gravel ---------------------------------------------------------------------------------------
# Grey gravel in a strip along the front and as the drive from the two garage doors to the street. The house stands on
# level ground; where the relief dips under that level (by the garage's far side) the gravel is built up to it.
LEVEL = -.13
GV = -16.8  # the street's edge
grav_h = lambda u, v: max(LEVEL, g(u, v) + .05)
GRAV = [(0, 0), (0, -1.3), (13.0, -1.3), (13.0, GV), (UL + .4, GV), (UL + .4, VW), (UM, VW), (UM, 0)]
h.surface("vh_paving", GRAV, grav_h)
for a, b, out in (((0, -1.3), (13.0, -1.3), (0, -1)), ((13.0, -1.3), (13.0, GV), (-1, 0)), ((UL + .4, GV), (UL + .4, VW), (1, 0)), ((UL, VW), (UL + .4, VW), (0, 1))):
    h.edge_faces("vh_stone", a, b, grav_h, out, EDGE, step=.35)
h.block("pave_grey", GRAV, LOW, LEVEL)
for k in range(11):  # bluestone slabs in the gravel along the wall, two before the door
    u = 1.0 + 1.2 * k
    if abs(u - DOOR_S) > 1.3:
        top = grav_h(u, -.6) + .02
        h.box("vh_stone", u - .25, u + .25, -.85, -.35, top - .06, top, STONE)
for u in (DOOR_S - .52, DOOR_S + .52):
    top = grav_h(u, -.55) + .025
    h.box("vh_stone", u - .5, u + .5, -1.05, -.05, top - .06, top, STONE)
# A round bed with a brick edge in the lawn before the garage, a magnolia in it: a low tree, wide, its limbs from low
# on the stem (Yoshi, 20 Dec 2026). Drawn as the village's trees, in the shape of their fruit trees, the nearest to it.
BU, BV, BR = 11.2, -6.4, 1.5
bed = g(BU, BV)
round_ = [(BU + BR * math.cos(k * math.tau / 14), BV + BR * math.sin(k * math.tau / 14)) for k in range(14)]
h.prism("vh_trim", round_, bed - .1, bed + .07, SOIL)
for k in range(14):
    h.seg("vh_brick", round_[k], round_[(k + 1) % 14], .11, bed - .12, bed + .15)
tx, tz = wpt(BU, BV)
trees = [{"x": tx, "z": tz, "y": round(F + bed + .07, 3), "h": 6.5, "r": 4.0, "k": 4}]

# --- the house as lumps for walking into (heights over the floor) --------------------------------------------------------
FOOT = [(0, 0), (UM, 0), (UM, VW), (UL, VW), (UL, VM), (0, VM)]
lumps = [("nb_red", FOOT, LOW, EAVE)]
SLAB = max(EAVE, 3.31)  # the roofs' lumps start here: from 3.3 m over the floor a lump stays when the inside comes (world/walkIn.ts ROOF_SLABS)
# The roofs in bands, each at its middle's height: within a third of a metre of the tiles wherever one lands.
BANDS = 6  # a slope of the main roof
bw = VR / BANDS
for k in range(2 * BANDS):
    v0 = k * bw
    top = main_h(0, v0 + bw / 2)
    end = UL - (min(main_h(0, v0), main_h(0, v0 + bw)) - EAVE) / PITCH  # the hip, at the band's low edge
    lumps.append(("nb_roof", [(-VG, v0), (end, v0), (end, v0 + bw), (-VG, v0 + bw)], SLAB, max(top, SLAB + .05)))
WBANDS = 5  # the garage's gable, in from its two eaves
ws = HS / WBANDS
for j in range(WBANDS):
    half, top = HS - j * ws, EAVE + WP * (j + .5) * ws
    back = (top - EAVE) / PITCH + .2
    lumps.append(("nb_roof", [(UC - half, VW), (UC + half, VW), (UC + half, back), (UC - half, back)], SLAB, max(top, SLAB + .05)))
for c in DORMERS:
    lumps.append(("nb_red", [(c - DW, DV), (c + DW, DV), (c + DW, (DE - EAVE) / PITCH), (c - DW, (DE - EAVE) / PITCH)], SLAB, DE + .35))
for c in CHIMNEYS:
    lumps.append(("nb_red", [(c - .3, VR - .38), (c + .3, VR - .38), (c + .3, VR + .38), (c - .3, VR + .38)], RIDGE - .45, CH + .07))
solids = [{"m": m, "y0": round(F + y0, 3), "y1": round(F + y1, 3), "p": [[wpt(u, v) for u, v in ring]]} for m, ring, y0, y1 in lumps]
if LUMPS_IN_MODEL:
    for m, ring, y0, y1 in lumps:
        h.block(m, ring, y0, y1)

# --- the plot -------------------------------------------------------------------------------------------------------------
# What the house draws itself: its terrace, its strip and its drive. The village's trees within reach of it give way
# (`clear`), and the village's own ground covers there are not drawn (`coversGone`); the lawn's tree stays.
PLOT = [(TU0 - .2, -1.5), (12.9, -1.5), (12.9, GV), (UL + .6, GV), (UL + .6, TV1 + .3), (TU0 - .2, TV1 + .3)]
COVERS = [(TU0 - .2, -2.7), (12.6, -2.7), (12.6, GV - .3), (UL + 1.6, GV - .3), (UL + 1.6, TV1 + .3), (TU0 - .2, TV1 + .3)]

# --- the files ------------------------------------------------------------------------------------------------------------
centre = Vector(tuple(sum(c) / len(c) for c in zip(*OUTLINE)))
# walkIn.ts's x axis is (cos a, -sin a), its z axis (sin a, cos a): x = -u along -T, z = v along N.
a_shell = math.atan2(T.y, -T.x)
panes = [{"p": [[shell_pt(*q) for q in p["p"][0]]], "y0": p["y0"], "y1": p["y1"]} for p in h.panes]
shell = {
    "key": "molenhoek_home",
    "frame": {"o": [round(A.x, 3), round(A.y, 3)], "a": round(a_shell, 6), "floor": round(F, 3)},
    "centre": [round(centre.x, 3), round(centre.y, 3)],
    "outline": [[round(q[0], 3), round(q[1], 3)] for q in OUTLINE],
    "levels": [{"id": "gf", "name": "Ground floor", "floor": 0}, {"id": "f1", "name": "1st floor", "floor": STOREYS["first"]}],
    "doors": h.doors,
    "panes": panes,
    "groundCuts": {"cells": [], "tris": []},  # the house's own surfaces lie over the relief: nothing is cut out
    "plot": [wpt(u, v) for u, v in PLOT],
    "solids": solids,
}
# Check the frame: walkIn.ts's toWorld([x, z]) = o + x (cos a, -sin a) + z (sin a, cos a) must give world(u, v).
ca, sa = math.cos(a_shell), math.sin(a_shell)
for u, v in ((0, 0), (UL, 0), (0, VM), (8, 5)):
    x, z = -u, v
    p = (A.x + x * ca + z * sa, A.y - x * sa + z * ca)
    assert (Vector(p) - world(u, v)).length < 1e-3, "the shell's frame does not match"  # mathutils keeps 32-bit floats: a millimetre

data = {
    "home": "molenhoek_home",
    "frame": {"A": [round(A.x, 4), round(A.y, 4)], "T": [round(T.x, 6), round(T.y, 6)], "N": [round(N.x, 6), round(N.y, 6)],
              "note": "world = A + u T + v N; u along the front to the right seen from the street, v into the house; y over the floor"},
    "floor": {"relief": FT, "game": round(F, 3)},
    "wall": WALL,
    "storeys": STOREYS,
    "blocks": {"main": [[0, 0], [UM, VM]], "garage": [[UM, VW], [UL, VM]], "conservatory": [[C0, VM], [C1, CV]], "canopy": [[K0, VM], [K1, VM + KD]]},
    "roof": {"eaves": EAVE, "ridge": round(RIDGE, 3), "ridgeV": VR, "pitch": PITCH, "overhang": OVER, "hipFrom": UL, "garageTop": round(WTOP, 3), "garagePitch": WP,
             "dormers": {"at": list(DORMERS), "face": DV, "halfWidth": DW, "eaves": DE, "top": DT}, "chimneys": list(CHIMNEYS)},
    "walls": h.walls,
    "openings": h.openings,
    "terrace": {"y": TER, "ring": [list(p) for p in TERR]},
    "gravel": {"level": LEVEL, "ring": [list(p) for p in GRAV]},
}
DATA_OUT.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8", newline="\n")
SHELL_OUT.write_text(json.dumps(shell, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(f"shell: {len(h.doors)} doors, {len(panes)} panes, {len(solids)} solids")
print(f"blocks: {len(h.blocks)}; floor {FT} (relief), ground under the house {min(g(u, v) for u in (0, 7, 14, UL) for v in (VW, 0, VM)):.2f} to {max(g(u, v) for u in (0, 7, 14, UL) for v in (VW, 0, VM)):.2f} over it")

extras = {
    "landmark": "molenhoek_home",
    "replaces": [[[round(q[0], 3), round(q[1], 3)] for q in OUTLINE]],
    "blocks": h.blocks,
    "blocksOnGround": True,
    "clear": [[wpt(u, v) for u, v in PLOT]],
    "coversGone": [[wpt(u, v) for u, v in COVERS]],
    "trees": trees,
    "lantern": lantern,
}
if LUMPS_IN_MODEL:
    extras["blocksOff"] = True  # the village's plain block here is not solid: the lumps above stand for the house
h.export(extras)
