"""The friends' house on Molenhoek: its outside as built.

  blender -b --python-exit-code 1 -P tools/molenhoek_home.py -- web/public/models/molenhoek_home.glb

writes the model and two public data files, with outside facts only:
- data/molenhoek_home.json: the frame, the floor, the storeys, the outer walls and every opening in them, so the
  inside (built elsewhere, sealed) fits the shell to the centimetre, and what its light tool needs (tools/house_light.py);
- web/src/data/molenhoek_home_shell.json: the public shell the page reads (the walk-in of world/walkIn.ts): the
  frame, the outside doors and the panes, its plot and `solids`, the house as lumps for walking into.

The house is found in web/src/data/village.json by one corner of its wall block and is keyed by model coordinates
only, never by an address. Its sizes and openings were measured on the reference images and a measured plan (private
source files, not in the repository); nothing of them is stored here but the numbers below, and nothing personal is
modelled (no number, name, letterbox or plate). Materials are the game's own textures by name and tint, or flat
colours per corner: no image is in the file.

What stands here: a long house of one and a half storeys in hand-moulded brick (tools/moulded_brick.py) under a roof of
clay pantiles (world/pantiles.ts), its ridge along the street: a gable at the left end, a hip at the right that flattens
towards its eaves. Two dormers in the front slope, either side of the front door in its cream arched surround; windows to
the floor with a band of small panes in their lower part, a course of bricks on end over each. At the right end the garage
stands forward under a gable of its own, two ribbed doors under flat brick arches. Behind: a long canopy of pale sheets on
four posts, a glass room at the left end under a gable of its own, a terrace of pale slabs in one repeating pattern
(world/laidSlabs.ts) on a low concrete wall. In front a gravel drive and a bed under dead leaves with a magnolia in it.

This is the house as every preset draws it. What only a computer draws (Medium and up: the roof's ridge and edge tiles,
gutters, hooks, the ribs of the garage's doors, furniture, lamps) is a file of its own, tools/molenhoek_home_fine.py, whose
pieces take the place of the plain ones here (`vh_plain_small`). The plants and the trees are the game's own kinds, given as
places in the root's extras.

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
import random
import sys
from pathlib import Path

from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from shell_kit import area, Frame, Home, offset, shell_file, shell_pt, VILLAGE  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = Path(args[0] if args else ROOT / "web/public/models/molenhoek_home.glb").resolve()
DATA_OUT = ROOT / "data/molenhoek_home.json"
SHELL_OUT = ROOT / "web/src/data/molenhoek_home_shell.json"
BOND = json.loads((ROOT / "web/src/data/moulded_bond.json").read_text(encoding="utf-8"))

# --- the looks: one constant each, so a colour changes in one line --------------------------------------------------
BRICK = "#fcfbf6"  # the brick's own picture, as it is
BRICK_PHONE = "#b78d7f"  # on a phone the neighbours' brick, tinted (one texture less to load)
ROOF = "#7f736a"  # weathered clay pantiles, a greyed brown
RIDGE_C = "#6f685c"  # the ridge and hip tiles, greyer, moss on them
VERGE = "#6d6058"  # the edge tiles along the gables
UNDER = "#2b2725"  # the roof's underside in the shadow of the eaves
LEAD = "#918e87"  # lead at the dormers' and chimneys' feet, in the valley beside the garage
CREAM = "#f3ecdb"  # the front door's surround, its door, the garage's doors
FRAME = "#ebe6da"  # the window frames
STONE = "#bdbbb4"  # bluestone: sills, thresholds, the front step
GUTTER = "#3d3c3a"  # dark zinc gutters
ZINC = "#85847e"  # downpipes
ALU = "#76766d"  # the canopy's and the glass room's grey-green aluminium
BLACK = "#1c1d1f"  # the sliding door's steel frame
CHEEK = "#5e463c"  # the dormers' cheeks: brown boards
CONCRETE = "#a39d91"  # the terrace's edge wall, the kerbs
EDGING = "#7d766a"  # the low edging of the gravel, weathered
SLAB = "#ffffff"  # the terrace's pale slabs
SLAB_EDGE = "#d3cfc4"  # their edges over the lawn
LOOSE = (212, 207, 196)  # the loose slabs in the gravel, each a little lighter or darker
GRAVEL = "#939fb2"  # the drive's grey chippings: the picture's gravel is a warm one
SHEET = "#dfe5e2"  # the pale sheets of the canopy and the glass room's roof
STEEL = "#98948c"  # the lamps by the front door, the stove's flue
DARK_STEEL = "#2f2b2a"  # the chimneys' caps

# --- the spot --------------------------------------------------------------------------------------------------------
CORNER = (1290.19, -415.4)  # the front's left end seen from the street: a corner of its wall block in the village data
_blocks = [p for p in VILLAGE["prisms"] if p.get("d") is None and any(abs(q[0] - CORNER[0]) < .02 and abs(q[1] - CORNER[1]) < .02 for q in p["p"][0])]
if not _blocks:
    raise ValueError(f"no wall block has the corner {CORNER}; the data changed, review the friends' house on Molenhoek")
OUTLINE = max((b["p"][0] for b in _blocks), key=len)
_i = next(i for i, q in enumerate(OUTLINE) if abs(q[0] - CORNER[0]) < .02 and abs(q[1] - CORNER[1]) < .02)
A = Vector(CORNER)
_next = Vector(OUTLINE[(_i + 1) % len(OUTLINE)])  # the front's other end, where the garage stands forward
if abs((_next - A).length - 14.48) > .06:
    raise ValueError(f"the house's front is {(_next - A).length:.2f} m now; the data changed, review the house")
T = (_next - A).normalized()
N = Vector((T.y, -T.x))
centre = Vector(tuple(sum(c) / len(c) for c in zip(*OUTLINE)))
if (centre - A).dot(N) < 0:
    N = -N
OUTLINE = [[round(q[0], 3), round(q[1], 3)] for q in OUTLINE]

FT = 11.8  # the ground floor in the relief's heights: a low step over the ground at the front door
frame = Frame(A, T, N, FT)
F, Z0 = frame.F, frame.Z0  # the floor in the game's heights, and over the model's origin
g, wpt = frame.g, frame.wpt

# --- sizes (metres) --------------------------------------------------------------------------------------------------
WALL = .35
UM = 14.45  # the main block's right end on the front: the wall between the house and the garage
UL = 21.45  # the garage's right wall
VM = 9.27  # the rear wall, of the house and the garage alike
VW = -1.45  # the garage's front, standing forward of the house's
UC, HS = (UM + UL) / 2, (UL - UM) / 2  # the garage's gable: its ridge runs back from the front, half its span
STOREYS = {"ceiling": 2.69, "first": 2.95, "firstCeiling": 5.35}

# The roof is given by its tiles' tops.
P, PR, PL = .865, .8877, .52  # rise a metre: front and rear, the garage's gable, and its last stretch, flatter
Y0 = 3.46  # the tiles over the walls' line, front and rear
VR = VM / 2
RIDGE = Y0 + P * VR
OVER = .30  # how far the front and rear eaves stand out
VG, VF = .12, VW - .06  # the tiles' edge beyond the left gable, and before the garage's
WING = 5.738  # the garage's ridge
UB = 19.81  # where its slopes flatten
YB = WING - PR * (UB - UC)
UE = UB + (YB - Y0 + P * OVER) / PL  # their eaves, as low as the others
UR = 16.25  # the main ridge's right end: a straight hip runs from it to the rear corner of the eaves
THICK = .14  # tiles and battens
STEEP, SIDE_STEEP, FLAT = math.hypot(1, P), math.hypot(1, PR), math.hypot(1, PL)  # metres of slope a metre on the plan
TILE = [.23, round((VR + OVER) * STEEP / 22, 4)]  # a tile's width and the length of it that shows: 22 courses from the eaves to the ridge

front_h = lambda u, v: Y0 + P * v
rear_h = lambda u, v: Y0 + P * (VM - v)
wing_h = lambda u, v=0: WING - PR * abs(u - UC) if abs(u - UC) <= UB - UC else YB - PL * (abs(u - UC) - UB + UC)  # the garage's two slopes
EAVES = front_h(0, -OVER)  # the tiles' edge over the gutters, the same all round
BRICK_TOP = Y0 - THICK - .02  # the walls' tops under the eaves

# The brick: a course starts at the heads of the front's windows. (The model file counts a texture's height down from 1 m.)
JOINT = .017778
COURSE = BOND["tile"] / BOND["courses"]
course = lambda y: round(1 + JOINT + round((y - 1 - JOINT) / COURSE) * COURSE, 4)  # the course's foot nearest to y
HEAD = course(2.20)
SOLDIER = 4 * COURSE  # a row of bricks on end over an opening
FOOTROW = (course(.21), course(.21) + 2 * COURSE)  # a row of half ones near the front wall's foot

DOOR_S = 6.76  # the front door's middle
DORMERS = (4.19, 9.79)  # the two dormers' middles, either side of it
DV, DW, DE, DP = .345, .89, 1.02, .97  # a dormer: its face in from the front wall, half its width, half its roof's, its roof's rise a metre
DT, DS = 6.22, .08  # its roof's ridge and how thick that is
dorm_h = lambda du: DT - DP * abs(du)

TER, LEVEL = -.05, -.13  # the terrace, a threshold below the floor; the gravel before the house
GARAGE_JOINTS = (.634, 1.258, 1.882)  # where the four sections of a garage door meet
GARAGE_LIGHTS = (.953, 1.571, 2.115)  # the middles of its small panes


class Opening:
    """A hole in a wall: s its middle along the wall, y its bottom, w by h (over the floor).
    kind: window, door (the front door in its surround, or a smooth leaf), garage (a ribbed door that rolls up), french (two
    glazed leaves that swing in), slide (sliding glass doors: leaf `move` slides, the other is fixed). leaf: a door's colour. arch:
    the rise of a flat arch over it (h is then the height at its springing); over: the row of bricks on end over that arch;
    band: the heights of two bars in a window with small uprights between them; foot: a white board under its frame, this high;
    split: a window of one pane number with a post in its middle; sides: a front door's side lights, each this wide; lights: small
    panes near a garage door's edge (-1 the left one, 1 the right one); lintel: a row of bricks on end over it."""

    def __init__(self, name, s, y, w, h, kind="window", cols=2, rows=1, reveal=.10, sill=True, lintel=True, leaves=2, door=None, move=None,
                 leaf=CREAM, arch=0.0, over=0.0, band=None, foot=0.0, split=False, sides=0.0, lights=0):
        self.__dict__.update(locals())
        del self.__dict__["self"]


def arc(s0, s1, y1, rise, k):
    """A flat arch over s0 to s1, springing at y1: its (s, y) points, its radius and its circle's middle."""
    c = (s1 - s0) / 2
    R = (c * c + rise * rise) / (2 * rise)
    phi = math.asin(c / R)
    sm, yc = (s0 + s1) / 2, y1 + rise - R
    return [(sm + R * math.sin(-phi + 2 * phi * i / k), yc + R * math.cos(-phi + 2 * phi * i / k)) for i in range(k + 1)], R, yc


class House(Home):
    def opening(self, wall, o, a, t, n, W, N3, T3, mesh, color, U):
        s0, s1, y0, y1, r = o.s - o.w / 2, o.s + o.w / 2, o.y, o.y + o.h, o.reveal
        fw, fr = .065, "vh_frames_small"
        left, down = (-T3[0], -T3[1], 0), (0, 0, -1)
        plan = lambda s, d: (a.x + t.x * s - n.x * d, a.y + t.y * s - n.y * d)
        entry = {"id": o.name, "wall": wall, "kind": o.kind, "a": [round(x, 3) for x in plan(s0, 0)], "b": [round(x, 3) for x in plan(s1, 0)],
                 "y0": round(y0, 3), "y1": round(y1, 3), "depth": r}
        if o.arch:
            entry["arch"] = o.arch
        self.openings.append(entry)
        along = lambda s: U(s, 0)[0]
        if not o.sides:  # the reveal, in the wall's own brick that runs on round the edge (the front door's: its surround's own)
            sgn = 1 if along(1) > along(0) else -1
            for s, facing, way in ((s0, T3, sgn), (s1, left, -sgn)):
                x = along(s)
                self.poly(mesh, [W(s, y0, 0), W(s, y0, r), W(s, y1, r), W(s, y1, 0)], facing, color,
                          uv=[(x, U(s, y0)[1]), (x + way * r, U(s, y0)[1]), (x + way * r, U(s, y1)[1]), (x, U(s, y1)[1])])
            if o.arch:  # a flat arch: its row of bricks on end, the wall over it, its underside
                pts, _, _ = arc(s0, s1, y1, o.arch, 10)
                for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
                    self.poly(mesh, [W(xa, ya), W(xb, yb), W(xb, yb + o.over), W(xa, ya + o.over)], N3, color,
                              uv=[self.on_end(along(xa), 0), self.on_end(along(xb), 0), self.on_end(along(xb), 1), self.on_end(along(xa), 1)])
                    self.poly(mesh, [W(xa, ya, 0), W(xb, yb, 0), W(xb, yb, r), W(xa, ya, r)], down, color,
                              uv=[self.on_end(along(xa), 0), self.on_end(along(xb), 0), self.on_end(along(xb), .6), self.on_end(along(xa), .6)])
                crown = y1 + o.arch + o.over
                over = [(s0, crown), (s1, crown), *[(x, y + o.over) for x, y in reversed(pts)]]
                self.poly(mesh, [W(x, y) for x, y in over], N3, color, uv=[U(x, y) for x, y in over])
            else:
                self.poly(mesh, [W(s0, y1, 0), W(s1, y1, 0), W(s1, y1, r), W(s0, y1, r)], down, color,
                          uv=[self.on_end(along(s0), 0), self.on_end(along(s1), 0), self.on_end(along(s1), .5), self.on_end(along(s0), .5)])

        def bar(mesh_, sa, sb, ya, yb, d0, d1, col, butts=""):
            self.wbox(W, N3, T3, mesh_, sa, sb, ya, yb, d0, d1, col, butts=butts)

        def pane(sa, sb, ya, yb, depth=r):
            """A window's glass: drawn (shut) and listed for the shell, 2 cm thick just inside it."""
            self.poly("vh_glass", [W(sa, ya, depth), W(sb, ya, depth), W(sb, yb, depth), W(sa, yb, depth)], N3)
            self.panes.append({"p": [[plan(sa, depth - .02), plan(sb, depth - .02), plan(sb, depth), plan(sa, depth)]], "y0": round(ya, 3), "y1": round(yb, 3)})

        def around(sa, sb, ya, yb, col=FRAME, d0=r - .07, d1=r, low=fw):
            bar(fr, sa, sa + fw, ya, yb, d0, d1, col, "y")
            bar(fr, sb - fw, sb, ya, yb, d0, d1, col, "y")
            bar(fr, sa + fw, sb - fw, ya, ya + low, d0, d1, col, "s")
            bar(fr, sa + fw, sb - fw, yb - fw, yb, d0, d1, col, "s")

        def leaf(sa, sb, depth, glass, swing=0.0, slide=0.0, color_=CREAM):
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

        def glazed(sa, sb, ya, yb, d, col, rail=0.0):
            """A glazed leaf as drawn from afar: its stiles and rails and its glass; `rail`: one more across it, up to this height."""
            bar("vh_doors", sa, sb, ya, ya + .09, d - .05, d, col)
            bar("vh_doors", sa, sb, yb - .07, yb, d - .05, d, col)
            bar("vh_doors", sa, sa + .07, ya + .09, yb - .07, d - .05, d, col)
            bar("vh_doors", sb - .07, sb, ya + .09, yb - .07, d - .05, d, col)
            if rail:
                bar("vh_doors", sa + .07, sb - .07, ya + .09, ya + rail, d - .045, d - .005, col)
            self.poly("vh_glass", [W(sa + .07, ya + .09, d - .025), W(sb - .07, ya + .09, d - .025), W(sb - .07, yb - .07, d - .025), W(sa + .07, yb - .07, d - .025)], N3)

        def door(panels, top, bottom=y0):
            self.doors.append({"id": o.door[0], "name": o.door[1], "level": "gf", "y0": round(bottom, 3), "y1": round(top, 3), "panels": panels})

        if o.kind == "window":
            for c in range(o.cols):
                pane(s0 + o.w * c / o.cols, s0 + o.w * (c + 1) / o.cols, y0, y1)
            low = o.foot + .105 if o.foot else .08
            around(s0, s1, y0, y1, low=low)
            if o.foot:  # the white board under the frame, a little proud of it
                bar(fr, s0, s1, y0, y0 + o.foot, r - .085, r - .07, FRAME, "s")
            k = 2 if o.split else o.cols
            for c in range(1, k):  # where two casements meet
                x = s0 + o.w * c / k
                bar(fr, x - .065, x + .065, y0 + low, y1 - fw, r - .07, r, FRAME, "y")
            sashes = [(s0 + fw if c == 0 else s0 + o.w * c / k + .065, s1 - fw if c == k - 1 else s0 + o.w * (c + 1) / k - .065) for c in range(k)]
            for sa, sb in sashes:
                for c in range(1, o.rows):
                    y = y0 + o.h * c / o.rows
                    bar(fr, sa, sb, y - .014, y + .014, r - .05, r, FRAME, "s")
                if o.band:
                    for y in o.band:
                        bar(fr, sa, sb, y - .025, y + .025, r - .055, r, FRAME, "s")
                    for c in (1, 2):
                        x = sa + (sb - sa) * c / 3
                        bar(fr, x - .014, x + .014, o.band[0] + .025, o.band[1] - .025, r - .05, r, FRAME, "y")
            if o.sill:
                bar("vh_stone", s0 - .05, s1 + .05, y0 - .075, y0, -.05, r, STONE)
        elif o.sides:
            self.front_door(o, W, N3, T3, bar, pane, leaf, door)
        elif o.kind == "door":
            l0, l1, d = s0 + fw, s1 - fw, r + .02
            around(s0, s1, y0 - fw, y1, d0=r - .06)
            bar("vh_doors", l0, l1, y0, y1 - fw, d - .05, d, o.leaf)
            bar("vh_doors", l1 - .14, l1 - .1, y0 + .95, y0 + 1.15, d - .1, d - .05, "#8a8d90")
            bar("vh_stone", s0 - .03, s1 + .03, y0 - .04, y0, -.04, r, STONE)
            door([leaf(l0, l1, d - .025, False, swing=1.6, color_=o.leaf)], y1 - fw)
        elif o.kind == "garage":
            crown, d, gap = y1 + o.arch, r + .02, .03
            for sa, sb in ((s0, s0 + gap), (s1 - gap, s1)):  # a dark gap either side of the door
                bar(fr, sa, sb, y0, y1, r - .02, r, "#1b1b1c")
            l0, l1 = s0 + gap, s1 - gap
            bar("vh_doors", l0, l1, y0 + .015, crown, d - .05, d, o.leaf)
            for y in GARAGE_JOINTS:
                self.poly("vh_doors", [W(l0, y - .006, d - .052), W(l1, y - .006, d - .052), W(l1, y + .006, d - .052), W(l0, y + .006, d - .052)], N3, "#3a3631")
            x0 = s0 + .13 if o.lights < 0 else s1 - .668
            for y in GARAGE_LIGHTS:
                self.poly("vh_doors", [W(x0 - .043, y - .17, d - .054), W(x0 + .555, y - .17, d - .054), W(x0 + .555, y + .17, d - .054), W(x0 - .043, y + .17, d - .054)], N3, "#f1ece0")
                self.poly("vh_doors", [W(x0, y - .127, d - .056), W(x0 + .512, y - .127, d - .056), W(x0 + .512, y + .127, d - .056), W(x0, y + .127, d - .056)], N3, "#4b5859")
            # The arch's keystone, wider at its top, and the bluestone sill the gravel runs up to
            ks = [(o.s - .083, crown - .02), (o.s + .083, crown - .02), (o.s + .105, crown + o.over + .015), (o.s - .105, crown + o.over + .015)]
            self.poly("vh_trim", [W(x, y, -.045) for x, y in ks], N3, CREAM)
            for (xa, ya), (xb, yb), facing in ((ks[0], ks[1], down), (ks[1], ks[2], T3), (ks[2], ks[3], (0, 0, 1)), (ks[3], ks[0], left)):
                self.poly("vh_trim", [W(xa, ya, -.045), W(xb, yb, -.045), W(xb, yb, 0), W(xa, ya, 0)], facing, CREAM)
            bar("vh_stone", s0 - .1, s1 + .1, y0 - .07, y0, -.06, r, STONE)
            p = leaf(l0, l1, d - .025, False, color_=o.leaf)
            p["handle"] = False
            p["lift"] = 2.05  # it rolls up into its head (doors.ts lift): room to walk under it, nothing above the roof
            door([p], crown)
        elif o.kind == "french":
            d, sm = r + .02, o.s
            around(s0, s1, y0 - fw, y1, d0=r - .06)
            glazed(s0 + fw, sm, y0, y1 - fw, d, o.leaf, .26)
            glazed(sm, s1 - fw, y0, y1 - fw, d, o.leaf, .26)
            bar("vh_stone", s0 - .03, s1 + .03, y0 - .04, y0, -.04, r, STONE)
            door([leaf(s0 + fw, sm, d - .025, True, swing=1.5, color_=o.leaf), leaf(s1 - fw, sm, d - .025, True, swing=1.5, color_=o.leaf)], y1 - fw)
        elif o.kind == "slide":
            around(s0, s1, y0 - fw, y1, col=o.leaf, d0=r - .14)
            bar("vh_stone", s0, s1, y0 - .04, y0, -.02, r - .14, STONE)
            lw = (o.w - 2 * fw) / o.leaves
            panels = []
            for c in range(o.leaves):
                sa = s0 + fw + lw * c - (.03 if c else 0)
                sb = s0 + fw + lw * (c + 1) + (.03 if c < o.leaves - 1 else 0)
                moving = c == (o.leaves - 1 if o.move is None else o.move)
                d = r - .03 if moving else r - .1  # the moving leaf runs in front of the fixed one(s)
                glazed(sa, sb, y0, y1 - fw, d, o.leaf)
                panels.append(leaf(sa, sb, d - .025, True, slide=-(lw - .06) if moving else 0, color_=o.leaf))
            door(panels, y1 - fw)

    def front_door(self, o, W, N3, T3, bar, pane, leaf, door):
        """The front door between its two side lights, in a cream surround: a pilaster either side, over them a moulded head
        that rises in a flat arch from two straight ears, a keystone in it; a bluestone step."""
        c, half, y1, r = o.s, o.w / 2, o.y + o.h, o.reveal
        left, down = (-T3[0], -T3[1], 0), (0, 0, -1)
        fr, d0 = "vh_frames_small", r - .05
        K = 14
        _, R, yc = arc(c - half, c + half, y1, o.arch, K)

        def head(dy):
            """The arch's line moved `dy` outwards, from springing to springing."""
            rr = R + dy
            phi = math.asin(math.sqrt(rr * rr - (y1 + dy - yc) ** 2) / rr)
            return [(c + rr * math.sin(-phi + 2 * phi * i / K), yc + rr * math.cos(-phi + 2 * phi * i / K)) for i in range(K + 1)]
        under = lambda s, dy: yc + math.sqrt((R + dy) ** 2 - (s - c) ** 2)  # the arch's line over a place along the wall
        inwards = lambda x, y: (-T3[0] * (x - c) / R, -T3[1] * (x - c) / R, -(y - yc) / R)

        # The pilasters, and the reveal behind them and under the arch
        for sa, sb in ((c - half - .175, c - half), (c + half, c + half + .175)):
            bar("vh_trim", sa, sb, 0, y1, -.12, 0, CREAM)
        for s, facing in ((c - half, T3), (c + half, left)):
            self.poly("vh_trim", [W(s, 0, 0), W(s, 0, r), W(s, y1, r), W(s, y1, 0)], facing, CREAM)
        line = head(0)
        for (xa, ya), (xb, yb) in zip(line, line[1:]):
            self.poly("vh_trim", [W(xa, ya, -.13), W(xb, yb, -.13), W(xb, yb, r), W(xa, ya, r)], down, CREAM, normals=[inwards(xa, ya), inwards(xb, yb), inwards(xb, yb), inwards(xa, ya)])
        # The head's moulding from its lower edge up: (how far over it, how far proud of the wall)
        EAR = 1.405
        MOULD = [(0, .13), (.02, .13), (.09, .142), (.165, .205), (.172, .225), (.262, .225), (.262, 0)]
        lines = [[(c - EAR, y1 + dy), *head(dy), (c + EAR, y1 + dy)] for dy, _ in MOULD]
        for sa, sb in ((c - EAR, c - half), (c + half, c + EAR)):
            self.poly("vh_trim", [W(sa, y1, 0), W(sb, y1, 0), W(sb, y1, -.13), W(sa, y1, -.13)], down, CREAM)
        for j, ((ha, pa), (hb, pb)) in enumerate(zip(MOULD, MOULD[1:])):
            tilt = math.atan2(pb - pa, hb - ha)  # 0: upright; more: it leans out as it rises
            for i in range(K + 2):
                ring = [(*lines[j][i], pa), (*lines[j][i + 1], pa), (*lines[j + 1][i + 1], pb), (*lines[j + 1][i], pb)]
                normals = []
                for x, y, _ in ring:
                    e = ((x - c) / R, (y - yc) / R) if 0 < i < K + 1 else (0, 1)
                    m = math.hypot(*e)
                    normals.append((N3[0] * math.cos(tilt) - T3[0] * e[0] / m * math.sin(tilt), N3[1] * math.cos(tilt) - T3[1] * e[0] / m * math.sin(tilt), -e[1] / m * math.sin(tilt)))
                self.poly("vh_trim", [W(x, y, -p) for x, y, p in ring], [sum(q[k] for q in normals) for k in range(3)], CREAM, normals=normals)
        for s, facing in ((c - EAR, left), (c + EAR, T3)):
            self.poly("vh_trim", [W(s, y1, 0)] + [W(s, y1 + dy, -p) for dy, p in MOULD], facing, CREAM)
        top = y1 + o.arch
        bar("vh_trim", c - .105, c + .105, top + .166, top + .292, -.245, 0, CREAM)
        # The frame: a post either side of the leaf, the outer ones, a board under each side light, and the head cut to the arch
        lw = .44  # half the leaf
        for sa, sb, yb in ((c - half, c - half + .135, y1 + .02), (c - lw - .134, c - lw, top - .06), (c + lw, c + lw + .134, top - .06), (c + half - .135, c + half, y1 + .02)):
            bar(fr, sa, sb, 0, yb, d0, r, FRAME)
        low = [(s, under(s, -.075)) for s, _ in line]
        for (xa, ya), (xb, yb), (_, la), (_, lb) in zip(line, line[1:], low, low[1:]):
            df = d0 - .006  # a hair before the posts, which run up behind it
            self.poly("vh_trim", [W(xa, la, df), W(xb, lb, df), W(xb, yb, df), W(xa, ya, df)], N3, FRAME)
            self.poly("vh_trim", [W(xa, la, df), W(xb, lb, df), W(xb, lb, r), W(xa, la, r)], down, FRAME)
        for sa, sb in ((c - half + .135, c - lw - .134), (c + lw + .134, c + half - .135)):
            bar(fr, sa, sb, 0, .225, d0, r, FRAME)
            pane(sa, sb, .225, under(c + min(abs(sa - c), abs(sb - c)), -.05))
        # The leaf: seen from afar here, its carving in the fine file
        d, l0, l1, ytop = r + .02, c - lw, c + lw, round(top - .075, 3)
        bar("vh_doors", l0, l1, 0, ytop, d - .05, d, o.leaf)
        for ya, yb in ((.13, .86), (1.16, 2.12)):
            self.poly("vh_doors", [W(l0 + .06, ya, d - .054), W(l1 - .06, ya, d - .054), W(l1 - .06, yb, d - .054), W(l0 + .06, yb, d - .054)], N3, "#dcd5c1")
        bar("vh_doors", c - .19, c + .19, 1.0, 1.012, d - .1, d - .08, "#6d7072")
        p = leaf(l0, l1, d - .025, False, swing=1.6, color_=o.leaf)
        p["bar"] = -.4  # a slim bar across its middle (doors.ts)
        door([p], ytop)
        bar("vh_stone", c - 1.245, c + 1.245, LEVEL - .1, 0, -.20, r, STONE)


# Where the drive is worn (world/wornGravel.ts): the wheels' tracks from the street to the two garage doors, moss before the first
# of them and in the corner by the front, dirt and leaves along the bed and the walls. Places in the house's frame.
COARSE = 1.6  # the picture's pebbles drawn this much larger: chippings of two or three centimetres
WORN = {"size": 2.25 * COARSE, "tracks": [[15.5, -16.8, 15.6, -4.6, .4, .5], [19.2, -16.8, 19.6, -2.7, 1.75, .95]],
        "pale": [[0, -.7, 12.4, -.7, .95, 1.2]],
        "moss": [[14.9, -3.4, .95], [15.6, -2.35, .55], [13.6, -1.2, .7], [21.3, -6.5, .9], [14.75, -11.5, .8], [2.2, -1.1, .6], [18.0, -14.6, .5]],
        "dirt": [[12.5, -1.9, 14.2, -3.6, .55], [14.2, -3.6, 14.5, -7.0, .6], [14.4, -7.0, 14.35, -16.8, .45], [21.8, -2.0, 21.8, -16.8, .5], [14.5, -1.6, 21.4, -1.6, .22], [0, -1.3, 11.2, -1.3, .16]]}

# ======================================================================================================================
MESHES = {
    "vh_brick": {"texture": "moulded_brick", "tint": BRICK, "normalScale": 1.0, "phone": ["nb_brick", BRICK_PHONE]},
    "vh_roof": {"texture": "roof_tiles", "tint": ROOF, "normalScale": .9, "tiles": TILE},
    "vh_gravel": {"texture": "gravel", "tint": GRAVEL, "matte": True, "worn": WORN},
    "vh_slabs": {"texture": "microcement", "tint": SLAB, "normalScale": .5, "laid": 1, "phone": ["terrace", "#d2d0ca"]},
    "vh_soil": {"texture": "litter", "tint": "#9a7659", "matte": True, "phone": ["gravel", "#756f6d"]},  # the bed under its dead leaves
    "vh_trim": {"tint": "#ffffff", "rough": .82},
    "vh_stone": {"tint": "#ffffff", "rough": .9},
    "vh_glass": {"tint": "#46514f", "rough": .2, "metal": .2, "shut": True},
    "vh_roof_glass": {"tint": "#ffffff", "rough": .08, "metal": .5},  # glass that is only drawn, none of the panes
    "vh_clear_plain_small": {"tint": "#b7c6c2", "rough": .08, "metal": .3, "alpha": .3},  # the glass room's: one looks through it (clearer still in the fine file)
    "vh_sheet": {"tint": SHEET, "rough": .5, "alpha": .8},  # the pale sheets over it and over the canopy: light comes through
    "vh_doors": {"tint": "#ffffff", "rough": .6, "shut": True},
    "vh_frames_small": {"tint": "#ffffff", "rough": .6},
    "vh_metal_small": {"tint": "#ffffff", "rough": .5, "metal": .25},
    "vh_plain_small": {"tint": "#ffffff", "rough": .8},  # what the finer file draws in its place, in plain shapes
}

h = House(MESHES, frame, [(u, v) for u in (0, 4, 8, 12, 16, 20, UL) for v in (VW, 0, 4, 8, VM)], JOINT, BOND)
alu = lambda u0, u1, v0, v1, y0, y1: h.box("vh_trim", u0, u1, v0, v1, y0, y1, ALU, bottom=True)
plain = lambda *q: h.box("vh_plain_small", *q)


def wall(name, a, b, out, top, openings=(), run=None, rows=(), bottom=None):
    """An outer wall with a row of bricks on end over each opening that has one."""
    over = [(o.s - o.w / 2, o.s + o.w / 2, o.y + o.h, o.y + o.h + SOLDIER, 1) for o in openings if o.lintel and not o.arch]
    h.wall(name, a, b, out, top, openings, bottom=bottom, run=run, rows=[*rows, *over])


def between(openings, end):
    """The stretches of a wall from 0 to `end` between its openings."""
    at = [0, *[x for o in sorted(openings, key=lambda o: o.s) for x in (o.s - o.w / 2, o.s + o.w / 2)], end]
    return list(zip(at[::2], at[1::2]))


# --- the main block ---------------------------------------------------------------------------------------------------
# The front: four windows to the floor, the front door between them in its surround. The brick runs on round the house's
# corners: each wall says where its length starts and which way it goes.
front = [Opening(f"front-{i + 1}", s, .04, 1.405, HEAD - .04, band=(.678, .847), foot=.075) for i, s in enumerate((1.82, 4.23, 9.78, 12.52))]
front.append(Opening("front-door", DOOR_S, 0, 2.094, 2.09, "door", reveal=.12, lintel=False, arch=.29, sides=.55, door=("mh-home-front", "front door")))
wall("front", (0, 0), (UM, 0), (0, -1), BRICK_TOP, front, run=(0, -1), rows=[(p, q, *FOOTROW, 2) for p, q in between(front, UM)])
wall("left", (0, 0), (0, VM), (-1, 0), [(0, BRICK_TOP), (VR, RIDGE - THICK - .02), (VM, BRICK_TOP)],
     [Opening("left-window", 2.96, .65, 1.27, course(2.26) - .65, reveal=.12)], run=(0, 1))
# A window high in the gable: drawn only, no room behind it is open.
h.poly("vh_roof_glass", [(-.004, VR - .38, 3.57), (-.004, VR + .38, 3.57), (-.004, VR + .38, 4.88), (-.004, VR - .38, 4.88)], (-1, 0, 0), "#1f2629")
for q in ((VR - .45, VR - .38, 3.5, 4.95), (VR + .38, VR + .45, 3.5, 4.95), (VR - .38, VR + .38, 3.5, 3.57), (VR - .38, VR + .38, 4.88, 4.95), (VR - .04, VR + .04, 3.57, 4.88)):
    h.box("vh_frames_small", -.03, 0, *q, FRAME, bottom=True)
h.box("vh_stone", -.05, 0, VR - .5, VR + .5, 3.43, 3.5, STONE, bottom=True)
# The back, of the house and the garage in one line: the sliding door and the back door (both inside the glass room), two
# high windows, the garage's glazed double door and its wide window. The names say where an opening is, never what lies behind it.
back = [Opening("terrace-door", 2.92, 0, 4.0, 2.19, "slide", reveal=.16, sill=False, lintel=False, door=("mh-home-terrace", "sliding door"), leaf=BLACK),
        Opening("back-door", 6.27, 0, 1.15, course(2.26), "door", reveal=.18, door=("mh-home-back", "back door")),
        Opening("back-window-1", 9.135, course(1.11), 1.24, HEAD - course(1.11), reveal=.12),
        Opening("back-window-2", 11.465, course(1.01), 1.0, HEAD - course(1.01), cols=1, reveal=.12),
        Opening("garage-glass-door", 16.75, 0, 1.85, course(2.14), "french", reveal=.16, door=("mh-home-garage-back", "glass door")),
        Opening("garage-window", 19.5, course(1.11), 1.9, HEAD - course(1.11), cols=1, reveal=.12, split=True)]
wall("back", (0, VM), (UL, VM), (0, 1), BRICK_TOP, back, run=(VM, 1))

# --- the garage, standing forward under its own gable ----------------------------------------------------------------
wing_top = lambda u: wing_h(u) - THICK - .02  # the brick under them
ROUND = VM + UL  # the brick's length from the front's left corner round the back to the garage's far rear corner
deep = VM - VW
gdoors = [Opening(f"garage-door-{i + 1}", s, 0, 2.735, 2.28, "garage", reveal=.15, lintel=False, arch=.095, over=SOLDIER, door=(f"mh-home-garage-{i + 1}", "garage door"), lights=side)
          for i, (s, side) in enumerate(((1.884, -1), (5.146, 1)))]
wall("wing-front", (UM, VW), (UL, VW), (0, -1), [(s, wing_top(UM + s)) for s in (0, 2 * UC - UB - UM, HS, UB - UM, 2 * HS)], gdoors,
     run=(ROUND + deep + 2 * HS, -1), rows=[(p, q, *FOOTROW, 2) for p, q in between(gdoors, 2 * HS)])
wall("wing-left", (UM, VW), (UM, 0), (-1, 0), wing_top(UM), run=(ROUND + deep + 2 * HS, 1), rows=[(0, -VW, *FOOTROW, 2)])
wall("wing-right", (UL, VW), (UL, VM), (1, 0), wing_top(UL), run=(ROUND + deep, -1))
VENT = 4.89  # a small vent high in the gable: two dark slots, bricks on the slant round them (the fine file)
for du in (-.036, .036):
    h.poly("vh_metal_small", [(UC + du - .012, VW - .006, VENT - .045), (UC + du + .012, VW - .006, VENT - .045), (UC + du + .012, VW - .006, VENT + .045), (UC + du - .012, VW - .006, VENT + .045)], (0, -1, 0), "#1d1816")

# --- roofs ---------------------------------------------------------------------------------------------------------------
# Each plane with its tiles' places: metres along its eaves and up its slope from the eaves' edge (a model file counts them
# down from 1), the underside of tiles and battens below it.


def tiles(ring, height, place, thick=THICK, normals=None):
    pts = [(u, v, height(u, v)) for u, v in ring]
    h.poly("vh_roof", pts, (0, 0, 1), uv=[(q[0], 1 - q[1]) for q in (place(u, v) for u, v in ring)], normals=normals)
    h.poly("vh_trim", [(u, v, y - thick) for u, v, y in pts], (0, 0, -1), UNDER)


def rim(a, b, out, down=THICK, color=VERGE):
    """A roof's edge from a to b (its tiles' tops), `down` deep."""
    h.poly("vh_trim", [a, b, (b[0], b[1], b[2] - down), (a[0], a[1], a[2] - down)], (*out, 0), color)


UN = 2 * UC - UE  # the garage's left eaves
UBL = 2 * UC - UB  # where its left slope flattens
VV = (WING - Y0) / P  # where its ridge dies into the front slope
VBL = (YB - Y0) / P  # the same for its flattening
LOW_RISE = (UE - UB) * FLAT  # metres of slope below the flattening
rise_f = lambda u, v: (u, (v + OVER) * STEEP)
rise_b = lambda u, v: (-u, (VM + OVER - v) * STEEP)
rise_l = lambda u, v: (-v, (u - UN) * FLAT if u <= UBL else LOW_RISE + (u - UBL) * SIDE_STEEP)
tiles([(-VG, -OVER), (UN, -OVER), (UBL, VBL), (UC, VV), (UR, VR), (-VG, VR)], front_h, rise_f)
tiles([(-VG, VM + OVER), (UE, VM + OVER), (UR, VR), (-VG, VR)], rear_h, rise_b)
tiles([(UBL, VF), (UC, VF), (UC, VV), (UBL, VBL)], wing_h, rise_l)
tiles([(UN, VF), (UBL, VF), (UBL, VBL), (UN, -OVER)], wing_h, rise_l)
# The right side is one bent sheet: over the garage's gable it flattens towards its eaves, at the back it runs straight down
# from the hip. Its corners: (u, v, height, metres up the slope, how steep it is there along u and v).
FAR = {"top": (UR, VR, RIDGE, LOW_RISE + (UB - UR) * SIDE_STEEP, -.90, .09), "back": (UC, VV, WING, LOW_RISE + (UB - UC) * SIDE_STEEP, -.88, .03),
       "gable": (UC, VF, WING, LOW_RISE + (UB - UC) * SIDE_STEEP, -PR, 0), "bend": (UB, VF, YB, LOW_RISE, -.69, .01),
       "foot": (UE, VF, EAVES, 0, -PL, 0), "corner": (UE, VM + OVER, EAVES, 0, -.80, .03)}
for ring in (("top", "back", "corner"), ("back", "gable", "bend"), ("back", "bend", "corner"), ("bend", "foot", "corner")):
    at = [FAR[k] for k in ring]
    tall, up = {q[:2]: q[2] for q in at}, {q[:2]: q[3] for q in at}
    tiles([q[:2] for q in at], lambda u, v: tall[u, v], lambda u, v: (v, up[u, v]), normals=[(-q[4], -q[5], 1) for q in at])
# The edges: edge tiles along the gables, a dark board behind the gutters.
rim((-VG, -OVER, EAVES), (-VG, VR, RIDGE), (-1, 0), .17)
rim((-VG, VR, RIDGE), (-VG, VM + OVER, EAVES), (-1, 0), .17)
for ua, ub in ((UN, UBL), (UBL, UC), (UC, UB), (UB, UE)):
    rim((ua, VF, wing_h(ua)), (ub, VF, wing_h(ub)), (0, -1), .17)
for a, b, out in (((-VG, -OVER), (UN, -OVER), (0, -1)), ((UN, -OVER), (UN, VF), (-1, 0)), ((UE, VF), (UE, VM + OVER), (1, 0)), ((UE, VM + OVER), (-VG, VM + OVER), (0, 1))):
    rim((*a, EAVES), (*b, EAVES), out, color=UNDER)
# Its ridges and hips, in plain lengths (their tiles are in the fine file).
RIDGES = [((-VG, VR, RIDGE), (UR, VR, RIDGE)), ((UR, VR, RIDGE), (UC, VV, WING)), ((UC, VV, WING), (UC, VF, WING)), ((UR, VR, RIDGE), (UE, VM + OVER, EAVES))]
for a, b in RIDGES:
    h.rod("vh_plain_small", (a[0], a[1], a[2] + .01), (b[0], b[1], b[2] + .01), .1, 6, RIDGE_C)
# Lead in the valley beside the garage: a pale strip a hand and a half wide.
VALLEY = [(UN, -OVER, EAVES), (UBL, VBL, YB), (UC, VV, WING)]
for k, ((ua, va, ya), (ub, vb, yb)) in enumerate(zip(VALLEY, VALLEY[1:])):
    w, rise = .085, (PL, PR)[k]
    we = (w, 0)[k]  # on the garage's side it runs out where the ridge meets the slope
    h.poly("vh_stone", [(ua - w, va, ya + .012), (ua, va, ya + .004), (ub, vb, yb + .004), (ub - w, vb, yb + .012)], (0, 0, 1), LEAD)
    h.poly("vh_stone", [(ua, va, ya + .004), (ua + w, va, ya + rise * w + .012), (ub + we, vb, yb + rise * we + .012), (ub, vb, yb + .004)], (0, 0, 1), LEAD)

# Gutters along the eaves, dark zinc (half round on black hooks in the fine file), and their downpipes.
GUTTERS = [((-VG - .02, -OVER), (UN - .02, -OVER), (0, -1)), ((UN, -OVER - .02), (UN, VF), (-1, 0)), ((UE, VF), (UE, VM + OVER + .1), (1, 0)),
           ((UE + .1, VM + OVER), (6.5, VM + OVER), (0, 1)), ((1.85, VM + OVER), (-VG - .02, VM + OVER), (0, 1))]
GY, GW = EAVES - .02, .13  # their upper edge and how wide they are
for (ua, va), (ub, vb), (ou, ov) in GUTTERS:
    us, vs = sorted((ua, ub, ua + ou * GW, ub + ou * GW)), sorted((va, vb, va + ov * GW, vb + ov * GW))
    h.box("vh_plain_small", us[0], us[-1], vs[0], vs[-1], GY - .1, GY, GUTTER, bottom=True)
PIPES = [(.17, -.06, (0, -1)), (UM - .06, VW + .13, (-1, 0)), (15.27, VM + .06, (0, 1)), (.1, VM + .06, (0, 1)), (UL + .06, VM - .3, (1, 0))]  # square ones: (u, v), the way from the wall
for u, v, (pu, pv) in PIPES:
    a, b = (.046, .036) if pv else (.036, .046)
    h.box("vh_metal_small", u - a, u + a, v - b, v + b, max(g(u, v), LEVEL if v < 0 else -9) - .1, 2.62, ZINC)
    # and its bend out to the gutter
    out, y0, y1 = .29, 2.60, 2.89
    ring = lambda du, dv, y: [(u + du + s * a, v + dv + t * b, y) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    low, high, top = ring(0, 0, y0), ring(pu * out, pv * out, y1), ring(pu * out, pv * out, GY - .06)
    for ra, rb in ((low, high), (high, top)):
        for k in range(4):
            m = (k + 1) % 4
            h.poly("vh_metal_small", [ra[k], ra[m], rb[m], rb[k]], ((ra[k][0] + ra[m][0]) / 2 - sum(q[0] for q in ra) / 4, (ra[k][1] + ra[m][1]) / 2 - sum(q[1] for q in ra) / 4, 0), ZINC)

# Two brick dormers in the front slope, each over a window: a brick face with a cross window under a small tiled gable,
# its cheeks of brown boards behind a pale strip, lead at its foot.
DHEAD = course(5.0)
under_d = lambda du: dorm_h(du) - DS - .02  # the brick under its roof
CE = (under_d(DW) - Y0) / P  # where a cheek's top meets the slope
for i, c in enumerate(DORMERS):
    base = front_h(c, DV)
    start = 2 * ROUND + 4 * i  # each its own stretch of brick
    wall(f"dormer-{i + 1}", (c - DW, DV), (c + DW, DV), (0, -1), [(0, under_d(DW)), (DW, under_d(0)), (2 * DW, under_d(DW))],
         [Opening(f"dormer-window-{i + 1}", DW, 3.96, .76, DHEAD - 3.96, rows=2, reveal=.09)], run=(start, -1), bottom=base - .05)
    for s in (-1, 1):
        u, side, yt = c + s * DW, (s, 0, 0), under_d(DW)
        x0 = start if s < 0 else start - 2 * DW
        y1, y2 = front_h(u, DV + .1) - .05, front_h(u, DV + .15) - .05
        h.poly("vh_brick", [(u, DV, base - .05), (u, DV + .1, y1), (u, DV + .1, yt), (u, DV, yt)], side,
               uv=[(x0, base - .05 - JOINT), (x0 - s * .1, y1 - JOINT), (x0 - s * .1, yt - JOINT), (x0, yt - JOINT)])
        x = u + s * .012
        h.poly("vh_trim", [(x, DV + .1, y1), (x, DV + .15, y2), (x, DV + .15, yt), (x, DV + .1, yt)], side, "#a9a8a2")
        h.poly("vh_trim", [(x, DV + .1, y1), (u, DV + .1, y1), (u, DV + .1, yt), (x, DV + .1, yt)], (0, -1, 0), "#a9a8a2")
        h.poly("vh_trim", [(u, DV + .15, y2), (u, CE, yt), (u, DV + .15, yt)], side, CHEEK)
        ue, e = c + s * DE, dorm_h(DE)  # its roof's edge, a hand beyond the cheek
        slope = math.hypot(1, DP)
        tiles([(ue, DV - .12), (c, DV - .12), (c, (DT - Y0) / P), (ue, (e - Y0) / P)], lambda uu, v: dorm_h(uu - c), lambda uu, v: (s * v, (DE - abs(uu - c)) * slope), thick=DS)
        rim((ue, DV - .12, e), (c, DV - .12, DT), (0, -1), .12)
        rim((ue, DV - .12, e), (ue, (e - Y0) / P, e), (s, 0), DS, UNDER)
        # lead beside it on the tiles
        h.poly("vh_stone", [(q, v, front_h(q, v) + .014) for q, v in ((u, DV - .2), (u + s * .13, DV - .2), (u + s * .13, CE - .1), (u, CE - .1))], (0, 0, 1), LEAD)
    # and before it: over the tiles, then a hand up its face
    h.poly("vh_stone", [(c - DW, DV - .2, front_h(0, DV - .2) + .015), (c + DW, DV - .2, front_h(0, DV - .2) + .015), (c + DW, DV - .006, base + .012), (c - DW, DV - .006, base + .012)], (0, 0, 1), LEAD)
    h.poly("vh_stone", [(c - DW, DV - .006, base - .02), (c + DW, DV - .006, base - .02), (c + DW, DV - .006, base + .07), (c - DW, DV - .006, base + .07)], (0, -1, 0), LEAD)
    h.rod("vh_plain_small", (c, DV - .13, DT + .01), (c, (DT - Y0) / P, DT + .01), .08, 6, RIDGE_C)
DORMER_RIDGES = [((c, DV - .12, DT), (c, (DT - Y0) / P, DT)) for c in DORMERS]


def bricks(ring, y0, y1, start=0.0):
    """Four walls of brick round a small ring, the brick running on round its corners, courses as the house's."""
    ring = list(ring)
    if area(ring) < 0:
        ring.reverse()
    at = start
    for a, b in zip(ring, ring[1:] + ring[:1]):
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        h.poly("vh_brick", [(*a, y0), (*b, y0), (*b, y1), (*a, y1)], (b[1] - a[1], -(b[0] - a[0]), 0), uv=[(-at, y0 - JOINT), (-at - L, y0 - JOINT), (-at - L, y1 - JOINT), (-at, y1 - JOINT)])
        at += L


# Two brick chimneys, one in each slope: corbelled out at the top under a stone slab, over it a dark sheet of steel on four
# rods, bent like a gull's wings; lead at their feet.
CHIMNEYS = [(4.62, 5.37, 2.90, 3.56, 7.9, front_h), (14.28, 15.0, 5.89, 6.55, 7.9, rear_h)]  # u0, u1, v0, v1, the slab's top, its slope
CAP = [(-1, .42), (-.93, .32), (-.8, .295), (-.6, .305), (-.3, .377), (0, .41), (.3, .377), (.6, .305), (.8, .295), (.93, .32), (1, .42)]
for k, (u0, u1, v0, v1, yt, slope) in enumerate(CHIMNEYS):
    out = lambda m: [(u0 - m, v0 - m), (u1 + m, v0 - m), (u1 + m, v1 + m), (u0 - m, v1 + m)]
    c0, c1 = course(yt - .38), course(yt - .2)
    bricks(out(0), min(slope(0, v0), slope(0, v1)) - .1, c0, 60 + 3 * k)
    bricks(out(.03), c0, c1, 61 + 3 * k)
    bricks(out(.055), c1, yt - .06, 62 + 3 * k)
    for m, y in ((.03, c0), (.055, c1)):
        h.poly("vh_brick", [(u, v, y) for u, v in out(m)], (0, 0, -1))
    h.prism("vh_stone", out(.08), yt - .06, yt, "#8f8c86", bottom=True)
    cu, cv, hu, hv = (u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2 + .105, (v1 - v0) / 2 + .17
    for (qa, ya), (qb, yb) in zip(CAP, CAP[1:]):
        h.poly("vh_metal_small", [(cu + qa * hu, cv - hv, yt + ya), (cu + qb * hu, cv - hv, yt + yb), (cu + qb * hu, cv + hv, yt + yb), (cu + qa * hu, cv + hv, yt + ya)], (0, 0, 1), DARK_STEEL)
    for du in (-.24, .24):
        for dv in (-.22, .22):
            h.rod("vh_metal_small", (cu + du, cv + dv, yt), (cu + du, cv + dv, yt + .34), .012, 4, DARK_STEEL, caps=False)
    w = .11
    for ring in ([(u0 - w, v0 - w), (u1 + w, v0 - w), (u1 + w, v0), (u0 - w, v0)], [(u0 - w, v1), (u1 + w, v1), (u1 + w, v1 + w), (u0 - w, v1 + w)],
                 [(u0 - w, v0), (u0, v0), (u0, v1), (u0 - w, v1)], [(u1, v0), (u1 + w, v0), (u1 + w, v1), (u1, v1)]):
        h.poly("vh_stone", [(u, v, slope(0, v) + .014) for u, v in ring], (0, 0, 1), LEAD)

# Three roof windows in the rear slope, drawn on the tiles only (no opening): a dark frame 7 cm proud, the glass below it, lead under it.
off = lambda u, v, d: (u, v + d * P / STEEP, rear_h(u, v) + d / STEEP)  # d: off the slope
ROOFLIGHTS = [(1.92, 3.33), (7.20, 8.61), (12.66, 14.07)]
RV0, RV1 = 7.42, 8.22  # their upper and lower edges
for u0, u1 in ROOFLIGHTS:
    c, e = (u0 + u1) / 2, .075 / STEEP
    rim_o = [(u0, RV1), (u1, RV1), (u1, RV0), (u0, RV0)]
    rim_i = [(u0 + .075, RV1 - e), (u1 - .075, RV1 - e), (u1 - .075, RV0 + e), (u0 + .075, RV0 + e)]
    for k in range(4):
        (ua, wa), (ub, wb) = rim_o[k], rim_o[(k + 1) % 4]
        (ia, ja), (ib, jb) = rim_i[k], rim_i[(k + 1) % 4]
        side = ((ua + ub) / 2 - c, (wa + wb) / 2 - (RV0 + RV1) / 2, 0)
        h.poly("vh_frames_small", [off(ua, wa, 0), off(ub, wb, 0), off(ub, wb, .07), off(ua, wa, .07)], side, "#33363a")
        h.poly("vh_frames_small", [off(ua, wa, .07), off(ub, wb, .07), off(ib, jb, .07), off(ia, ja, .07)], (0, P, 1), "#33363a")
        h.poly("vh_frames_small", [off(ia, ja, .04), off(ib, jb, .04), off(ib, jb, .07), off(ia, ja, .07)], (-side[0], -side[1], 0), "#33363a")
    h.poly("vh_roof_glass", [off(u, v, .04) for u, v in rim_i], (0, P, 1), "#a9afb0")  # a pale blind let down behind the glass
    h.poly("vh_stone", [off(u, v, .016) for u, v in ((u0 - .06, RV1), (u1 + .06, RV1), (u1 + .06, RV1 + .13), (u0 - .06, RV1 + .13))], (0, P, 1), LEAD)

# --- at the left end: a sloping canopy along the whole gable, of ribbed sheets on slim brackets -------------------------------
SIDE = (.2, 8.9, -1.33, 2.76, 2.43)  # from, to along the gable; its outer edge; its height at the wall and there
v0, v1, uo, ya, yb = SIDE
for y, col, up in ((0, "#9ba19c", 1), (-.045, "#b4b8b2", -1)):
    h.poly("vh_trim", [(0, v0, ya + y), (uo, v0, yb + y), (uo, v1, yb + y), (0, v1, ya + y)], (0, 0, up), col)
h.box("vh_trim", uo - .02, uo + .03, v0, v1, yb - .09, yb + .02, "#8d938e", bottom=True)
for v, way in ((v0, -1), (v1, 1)):
    h.poly("vh_trim", [(0, v, ya), (uo, v, yb), (uo, v, yb - .06), (0, v, ya - .06)], (0, way, 0), "#8d938e")
for k in range(3):  # its lump in three strips, each at its own height
    a, b = uo * k / 3, uo * (k + 1) / 3
    y = ya + (yb - ya) * (k + .5) / 3
    h.block("steel", [(b, v0), (a, v0), (a, v1), (b, v1)], y - .1, y + .03)

# --- behind the house: the canopy --------------------------------------------------------------------------------------------
# Pale sheets on aluminium rafters from the glass room to the garage's end, a gutter along their front, on four posts.
C0, C1, CV = .25, 8.06, 13.47  # the glass room: its two sides and its front
K0, K1, KV = C1, 21.2, 11.6  # the canopy: from, to and its front
canopy_h = lambda v: 3.03 - .33 * (v - VM) / (KV - VM)  # its sheets
POSTS = [(11.35, 11.40), (14.67, 11.40), (17.99, 11.40), (20.96, 11.40)]
h.poly("vh_sheet", [(K0, VM, canopy_h(VM)), (K1, VM, canopy_h(VM)), (K1, KV - .1, canopy_h(KV - .1)), (K0, KV - .1, canopy_h(KV - .1))], (0, 0, -1))
BEAM = (2.555, 2.705)  # its front beam with the gutter in it
alu(K0, K1, KV - .15, KV, *BEAM)
alu(K0, K1, VM, VM + .06, 2.88, 3.0)
for x, s in ((K1 - .05, -1), (K1, 1)):  # its end rafter
    a, b = VM + .06, KV - .15
    h.poly("vh_trim", [(x, a, canopy_h(a) + .01), (x, b, canopy_h(b) + .01), (x, b, canopy_h(b) - .13), (x, a, canopy_h(a) - .13)], (s, 0, 0), ALU)
RAFTERS = [round(K0 + (K1 - K0) * k / 15, 3) for k in range(1, 15)]
for u in RAFTERS:
    a, b = VM + .06, KV - .15
    for s in (-1, 1):
        x = u + s * .025
        h.poly("vh_trim", [(x, a, canopy_h(a) - .02), (x, b, canopy_h(b) - .02), (x, b, canopy_h(b) - .11), (x, a, canopy_h(a) - .11)], (s, 0, 0), ALU)
    h.poly("vh_trim", [(u - .025, a, canopy_h(a) - .11), (u + .025, a, canopy_h(a) - .11), (u + .025, b, canopy_h(b) - .11), (u - .025, b, canopy_h(b) - .11)], (0, 0, -1), ALU)
for a, b in ((VM, VM + .8), (VM + .8, VM + 1.6), (VM + 1.6, KV)):  # its lump in three strips, each at its own height
    y = canopy_h((a + b) / 2)
    h.block("steel", [(K0, a), (K1, a), (K1, b), (K0, b)], y - .12, y + .04)
for u, v in POSTS:
    ring = [(u - .053, v - .053), (u + .053, v - .053), (u + .053, v + .053), (u - .053, v + .053)]
    h.prism("vh_trim", ring, TER, BEAM[0], ALU, top=False)
    h.block("steel", ring, TER, BEAM[0])

# --- the glass room: aluminium and glass against the rear wall, over the sliding door and the back door ------------------------
# Tall panes, over them a band of small ones between two rails, and a gable of glass over those; a roof of pale sheets that runs
# up over the house's gutter to its tiles. Its glass is see-through and does not break. A door in its front (drawn shut); in the
# side towards the canopy the doorway stands open.
CM, CRY, CP = 4.15, 3.655, .273  # its ridge and its rise a metre
glass_h = lambda u: CRY - CP * abs(u - CM)
FOOT_RAIL, RAIL0, RAIL1 = (TER, TER + .09), (1.905, 1.99), (2.37, 2.5)
CF = CV - .1  # its front's inner face
FRONT = [(C0, .45), (1.19, 1.34), (2.17, 2.33), (4.12, 4.31), (6.0, 6.12), (7.88, C1)]  # its front's posts
GAP = (10.02, 10.94)  # the open doorway in its side
SIDE_R = [(VM, 9.34), (9.94, GAP[0]), (GAP[1], 11.17), (13.26, CF)]  # the posts of its side towards the canopy
SIDE_L = [(VM, 9.34), (10.56, 10.62), (11.30, 11.45), (13.26, CF)]  # and of the far one
PANEL = (9.34, 10.56)  # a closed panel in that one, beside the house: the stove's flue goes out through it
for u0, u1 in FRONT:
    h.prism("vh_trim", [(u0, CF), (u1, CF), (u1, CV), (u0, CV)], TER, min(glass_h(u0), glass_h(u1)) - .06, ALU, top=False)
for (_, a), (b, _) in zip(FRONT, FRONT[1:]):
    for rail, dv in ((FOOT_RAIL, 0), (RAIL0, .02), (RAIL1, .01)):
        alu(a, b, CF + dv, CV - dv, *rail)
for ua in (C0, C1):  # the two raking beams of its gable
    ya, yb = glass_h(ua), CRY
    for v, out in ((CV + .02, 1), (CF, -1)):
        h.poly("vh_trim", [(ua, v, ya + .012), (CM, v, yb + .012), (CM, v, yb - .2), (ua, v, ya - .2)], (0, out, 0), ALU)
    h.poly("vh_trim", [(ua, CF, ya - .2), (CM, CF, yb - .2), (CM, CV + .02, yb - .2), (ua, CV + .02, ya - .2)], (0, 0, -1), ALU)
    h.poly("vh_trim", [(ua, CF, ya + .012), (CM, CF, yb + .012), (CM, CV + .02, yb + .012), (ua, CV + .02, ya + .012)], (0, 0, 1), ALU)
for u0, u1 in ((2.235, 2.32), (4.11, 4.19), (6.02, 6.1)):  # its uprights
    alu(u0, u1, CF + .02, CV - .01, RAIL1[1], glass_h((u0 + u1) / 2) - .1)
upright = lambda *q: h.poly("vh_trim", [(q[0], q[1], RAIL0[1]), (q[2], q[3], RAIL0[1]), (q[2], q[3], RAIL1[0]), (q[0], q[1], RAIL1[0])], None, ALU)
for u, out, posts in ((C0, -1, SIDE_L), (C1, 1, SIDE_R)):
    ua, ub = sorted((u, u - out * .1))
    x = u - out * .05  # its glass
    for a, b in posts:
        alu(ua, ub, a, b, TER, RAIL1[0])
    alu(ua + .01, ub - .01, VM, CF, RAIL1[0], glass_h(u) - .02)
    for (_, a), (b, _) in zip(posts, posts[1:]):
        if (a, b) == PANEL:
            alu(ua + .03, ub - .03, a, b, TER, RAIL1[0])
            continue
        if (a, b) != GAP:
            alu(ua, ub, a, b, *FOOT_RAIL)
        alu(ua + .02, ub - .02, a, b, *RAIL0)
        low = RAIL0[1] if (a, b) == GAP else FOOT_RAIL[1]
        h.poly("vh_clear_plain_small", [(x, a, low), (x, b, low), (x, b, RAIL1[0]), (x, a, RAIL1[0])], (out, 0, 0))
        k = max(1, round((b - a) / .36))  # the band of small panes
        for i in range(1, k):
            v = a + (b - a) * i / k
            upright(x + out * .012, v - .012, x + out * .012, v + .012)
    # its gutter along the side
    g0, g1 = sorted((u, u + out * .11))
    h.box("vh_trim", g0, g1, VM + (.32 if out < 0 else .1), CV + .04, 2.47, 2.58, ALU, bottom=True)
h.poly("vh_clear_plain_small", [(C0 + .1, CV - .05, FOOT_RAIL[1]), (C1 - .1, CV - .05, FOOT_RAIL[1]), (C1 - .1, CV - .05, glass_h(C1) - .1), (CM, CV - .05, CRY - .1), (C0 + .1, CV - .05, glass_h(C0) - .1)], (0, 1, 0))
for (_, a), (b, _) in zip(FRONT, FRONT[1:]):
    k = max(1, round((b - a) / .36))
    for i in range(1, k):
        u = a + (b - a) * i / k
        upright(u - .012, CV - .038, u + .012, CV - .038)
# The door in its front, and the open one in its side.
for a, b, y0, y1 in ((.53, 1.11, .03, .13), (.53, 1.11, 1.84, 1.91), (.45, .53, .03, 1.91), (1.11, 1.19, .03, 1.91), (.53, 1.11, .78, .86)):
    alu(a, b, CV - .03, CV + .015, y0, y1)
LV = GAP[1] + .035  # it stands open inwards, square to the side
for a, b, y0, y1 in ((7.05, 7.13, .0, 1.9), (7.86, 7.94, .0, 1.9), (7.13, 7.86, .0, .11), (7.13, 7.86, 1.82, 1.9), (7.13, 7.86, .8, .87)):
    alu(a, b, LV - .02, LV + .02, y0, y1)
h.poly("vh_clear_plain_small", [(7.13, LV, .11), (7.86, LV, .11), (7.86, LV, 1.82), (7.13, LV, 1.82)], (0, -1, 0))
h.block("steel", [(7.05, LV - .03), (7.94, LV - .03), (7.94, LV + .03), (7.05, LV + .03)], TER, 1.9)
# Its roof: two slopes of pale sheets on rafters, back to the wall under the house's eaves and in the middle up to its tiles.
meets = lambda u: VM - (glass_h(u) - Y0) / P  # where it runs into the tiles
for s, uo in ((-1, C0), (1, C1)):
    e = CM + s * (CRY - EAVES) / CP  # as high as the house's eaves here
    h.poly("vh_sheet", [(u, v, glass_h(u)) for u, v in ((CM, CV), (uo, CV), (uo, VM + .02), (e + s * .43, VM + .02), (e, VM + OVER), (CM, meets(CM)))], (0, 0, -1))
    a = uo - s * .1
    for k in range(6):
        v = VM + .45 + (CV - 1.0 - VM) * k / 5
        for w in (-.03, .03):
            h.poly("vh_trim", [(a, v + w, glass_h(a) - .02), (CM, v + w, CRY - .02), (CM, v + w, CRY - .13), (a, v + w, glass_h(a) - .13)], (0, w, 0), ALU)
        h.poly("vh_trim", [(a, v - .03, glass_h(a) - .13), (a, v + .03, glass_h(a) - .13), (CM, v + .03, CRY - .13), (CM, v - .03, CRY - .13)], (0, 0, -1), ALU)
    # lead where it meets the tiles
    h.poly("vh_stone", [(CM, meets(CM) - .12, rear_h(0, meets(CM) - .12) + .016), (e, VM + OVER - .1, rear_h(0, VM + OVER - .1) + .016), (e, VM + OVER + .02, glass_h(e) + .01), (CM, meets(CM) + .06, CRY + .01)], (0, 0, 1), LEAD)
    for k in range(3):  # its lump in three strips a slope, each at its own height
        a, b = uo + (CM - uo) * k / 3, uo + (CM - uo) * (k + 1) / 3
        y = glass_h((a + b) / 2)
        h.block("steel", [(a, VM), (b, VM), (b, CV + .02), (a, CV + .02)], y - .16, y + .08)
alu(CM - .05, CM + .05, meets(CM), CV + .03, CRY - .13, CRY + .03)  # the ridge
for ring in ([(C0, CF), (C1, CF), (C1, CV), (C0, CV)], [(C0, VM), (C0 + .1, VM), (C0 + .1, CV), (C0, CV)], [(C1 - .1, VM), (C1, VM), (C1, GAP[0]), (C1 - .1, GAP[0])], [(C1 - .1, GAP[1]), (C1, GAP[1]), (C1, CV), (C1 - .1, CV)]):
    h.block("steel", ring, TER, 2.5)
h.block("steel", [(C1 - .1, GAP[0]), (C1, GAP[0]), (C1, GAP[1]), (C1 - .1, GAP[1])], RAIL0[0], 2.5)
# The stove's flue: a stainless pipe on the glass room's far side, up past the house's eaves.
FLUE = (.12, 10.12)
h.rod("vh_metal_small", (*FLUE, .40), (*FLUE, 7.05), .095, 10, STEEL)
h.rod("vh_metal_small", (*FLUE, 7.08), (*FLUE, 7.2), .13, 10, STEEL)
h.rod("vh_metal_small", (*FLUE, .62), (.5, FLUE[1], .62), .06, 8, STEEL, caps=False)
h.box("vh_metal_small", FLUE[0] - .13, C0, FLUE[1] - .13, FLUE[1] + .13, .30, .33, STEEL, bottom=True)
h.block("steel", [(FLUE[0] - .1, FLUE[1] - .1), (FLUE[0] + .1, FLUE[1] - .1), (FLUE[0] + .1, FLUE[1] + .1), (FLUE[0] - .1, FLUE[1] + .1)], .3, 7.2)

# --- the terrace: pale slabs in one repeating pattern, squares to the house, a threshold below the floor -----------------------------
# Behind the whole house and in a strip along its left end; at the right its slabs are cut off along a slanting line. Where the
# ground falls away it stands on a rough concrete wall. Two steps down to the lawn behind.
TU0, TV1 = -.96, 15.9  # its left and rear edges
TERR = [(TU0, -.6), (0, -.6), (0, VM), (21.06, VM), (21.06, 12.05), (19.10, 13.55), (16.26, 15.73), (10.6, 15.73), (10.6, 15.58), (9.9, 15.58), (9.9, TV1), (TU0, TV1)]
h.surface("vh_slabs", TERR, lambda u, v: TER, cell=4.0, place=lambda u, v: (u, 1 - v))
along = lambda a, b: a[0] == b[0] == 0 or a[1] == b[1] == VM  # an edge at the house
back = offset(TERR, .045 if area(TERR) < 0 else -.045)  # the wall stands a hand back under the slabs' edge
for i, (a, b) in enumerate(zip(TERR, TERR[1:] + TERR[:1])):
    if along(a, b):
        continue
    t = (Vector(b) - Vector(a)).normalized()
    out = (-t.y, t.x) if area(TERR) < 0 else (t.y, -t.x)
    h.poly("vh_stone", [(*a, TER), (*b, TER), (*b, TER - .035), (*a, TER - .035)], (*out, 0), SLAB_EDGE)
    pa, pb = ((q[0] - out[0] * .045, q[1] - out[1] * .045) for q in (a, b))  # up to the house itself
    pa, pb = pa if along(TERR[i - 1], a) else back[i], pb if along(b, TERR[(i + 2) % len(TERR)]) else back[(i + 1) % len(TERR)]
    h.edge_faces("vh_stone", pa, pb, lambda u, v: TER - .035, out, CONCRETE, step=2.0)
LOW = min(g(u, v) for u in (TU0, 8, UL + .4) for v in (-16.8, 0, TV1)) - .6  # under every built-up surface
h.block("pave_grey", TERR, LOW, TER)
STEPS = (7.6, 9.4)
for k in (1, 2):
    top, v0 = TER - .16 * k, TV1 + .34 * (k - 1)
    h.box("vh_stone", *STEPS, v0, v0 + .34, min(g(u, v0 + .34) for u in STEPS) - .3, top, "#979286")
    h.block("concrete", [(STEPS[0], v0), (STEPS[1], v0), (STEPS[1], v0 + .34), (STEPS[0], v0 + .34)], LOW, top)

# --- before the house: the gravel ---------------------------------------------------------------------------------------
# Grey chippings in a strip along the front and as the drive from the two garage doors to the street. The house stands on
# level ground; where the relief dips under that level the gravel is built up to it.
GV = -16.8  # the street's edge
lean = lambda u, v: .3 * max(0, 1 - u / 2.2) * max(0, min(1, -v / 1.36))  # the front's strip settles towards the lawn where that lies lower
up_to = lambda u, v: .07 * max(0, min(1, (v + 3.4) / 1.7)) * max(0, min(1, (u - 14.1) / .5))  # and rises to the garage's sill
grav_h = lambda u, v: max(LEVEL - lean(u, v) + up_to(u, v), g(u, v) + .05)
KERB = [(0, -1.36), (11.25, -1.36), (12.45, -1.82)]  # a low concrete kerb between the front's strip and the lawn
BED = [(12.45, -1.82), (13.5, -2.7), (14.15, -3.5), (14.4, -4.6), (14.55, -5.75), (14.45, -7.0), (13.4, -6.75), (12.1, -5.6), (11.0, -4.3), (10.6, -3.2), (11.0, -2.1)]
DRIVE = [(14.45, -7.0), (14.33, -9.1), (14.3, GV)]  # its kerb beyond the bed
GRAV = [(0, 0), *KERB, *BED[1:5], *DRIVE, (UL + .4, GV), (UL + .4, VW), (UM, VW), (UM, 0)]
h.surface("vh_gravel", GRAV, grav_h, cell=1.6, place=lambda u, v: (u / COARSE, 1 - v / COARSE))
for a, b, out in ((KERB[0], KERB[1], (0, -1)), ((0, 0), KERB[0], (-1, 0)), (DRIVE[0], DRIVE[1], (-1, 0)), (DRIVE[1], DRIVE[2], (-1, 0)), ((UL + .4, GV), (UL + .4, VW), (1, 0)), ((UL, VW), (UL + .4, VW), (0, 1))):
    h.edge_faces("vh_stone", a, b, grav_h, out, EDGING, step=.8)
h.block("pave_grey", [(2.2, 0), (2.2, -1.36), *GRAV[2:]], LOW, LEVEL)
for i in range(3):  # the strip's leaning end, in pieces
    for j in range(2):
        a, b, p, q = 2.2 * i / 3, 2.2 * (i + 1) / 3, -.68 * j, -.68 * j - .68
        h.block("pave_grey", [(a, p), (a, q), (b, q), (b, p)], LOW, round(grav_h((a + b) / 2, (p + q) / 2), 3))
for a, b in [*zip(KERB, KERB[1:]), *zip(DRIVE, DRIVE[1:])]:
    k = max(1, round(math.dist(a, b) / 2.8))
    for i in range(k):
        p, q = ((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for f in (i / k, (i + 1) / k))
        y = max(grav_h(*p), grav_h(*q))
        h.seg("vh_stone", p, q, .06, y - .15, y + .04, EDGING)
# Loose slabs in the gravel: under the windows, before the step, one by one along the front.
rng = random.Random("flags")
FLAGS = [(u, u + .40, -.40, -.02) for u in (1.13, 1.54, 1.95, 2.36, 3.36, 3.77, 4.18, 4.59)]
FLAGS += [(u, u + .42, -.42, -.03) for u in (5.60, 6.03, 6.46, 6.89, 7.32, 7.75)] + [(u, u + .41, -.80, -.45) for u in (6.48, 6.90)]
FLAGS += [(u, u + .40, -.92, -.52) for u in (8.40, 9.12, 9.85, 10.55)] + [(u, u + .42, -.42, -.02) for u in (9.30, 9.73, 10.16, 11.9, 12.33, 12.76)]
for u0, u1, v0, v1 in FLAGS:
    top, tone = grav_h((u0 + u1) / 2, (v0 + v1) / 2) + .012 + .012 * rng.random(), .86 + .2 * rng.random()
    col = "#" + "".join(f"{min(255, round(q * tone)):02x}" for q in LOOSE)
    h.poly("vh_stone", [(u0, v0, top), (u1, v0, top), (u1, v1, top), (u0, v1, top)], (0, 0, 1), col)
    h.poly("vh_stone", [(u0, v0, top - .04), (u1, v0, top - .04), (u1, v0, top), (u0, v0, top)], (0, -1, 0), col)


# --- the bed between the lawn and the drive, under brown dead leaves -------------------------------------------------------------
def bed_h(u, v):
    """The bed on the relief, a hand higher in its middle."""
    near = min(abs((b[0] - a[0]) * (a[1] - v) - (a[0] - u) * (b[1] - a[1])) / math.dist(a, b) for a, b in zip(BED, BED[1:] + BED[:1]))
    return max(g(u, v) + .035, -.2) + .09 * min(1, near / .8)


h.surface("vh_soil", BED, bed_h, cell=.8)
for a, b in zip(BED[5:], BED[6:] + BED[:1]):  # towards the lawn
    h.edge_faces("vh_soil", a, b, bed_h, (b[1] - a[1], -(b[0] - a[0])), step=.8)
plants, trees = [], []


def grow(kind, u, v, tall, wide, rng, tone=None):
    """One of the garden plants the game knows (world/frontGardens.ts Plant): 0 a clipped box ball, 1 a leafy evergreen, 2 a low mound,
    3 a dry ornamental grass, 4 a columnar conifer."""
    x, z = wpt(u, v)
    plants.append({"kind": kind, "x": x, "z": z, "h": round(tall, 2), "w": round(wide, 2), "turn": round(rng.random() * math.tau, 2), "tone": round(rng.random() if tone is None else tone, 2)})


def tree(u, v, tall, wide, kind):
    x, z = wpt(u, v)
    trees.append({"x": x, "z": z, "y": round(F + g(u, v) + .03, 3), "h": tall, "r": wide, "k": kind})


# The magnolia: big, wide, its limbs from low on the stem (Yoshi, 20 Dec 2026), and a taller, slender tree behind it.
MAGNOLIA = (13.55, -5.45)
tree(*MAGNOLIA, 5.8, 4.1, 5)
tree(12.05, -3.6, 8.4, 1.4, 0)
rng = random.Random("bed")
for kind, u, v, tall, wide in ((1, 11.55, -3.35, 1.7, 1.4), (1, 11.75, -4.75, 1.2, 1.1)):  # on the lawn's side, bare in winter
    grow(kind, u, v, tall, wide, rng, .62 if tall > 1.5 else .74)
# Shrubs against the low fence along the drive's far side.
rng = random.Random("side")
v = -2.4
while v > -14:
    grow(1, UL + .8 + .25 * rng.random(), v, .85 + .45 * rng.random(), 1.0 + .5 * rng.random(), rng, .6 + .35 * rng.random() if rng.random() < .75 else .08)
    v -= .7 + .4 * rng.random()
# Two concrete pots with heather in the corner by the garage.
POTS = [(13.42, -.36, .19, .34), (13.92, -.40, .20, .32)]
octagon = lambda u, v, r, s=None: [(u + r * math.cos(k * math.pi / 4), v + (s or r) * math.sin(k * math.pi / 4)) for k in range(8)]
for u, v, r, tall in POTS:
    y = grav_h(u, v)
    h.prism("vh_plain_small", octagon(u, v, r), y, y + tall, "#6d6c68")
    h.block("concrete", octagon(u, v, r * .85), y - .1, y + tall)

# --- a lamp either side of the front door: a slim wedge of steel, its light up the brick ------------------------------------------------
LAMP_U = (DOOR_S - 1.30, DOOR_S + 1.41)
for u in LAMP_U:
    ring = [(u - .055, 0), (u + .055, 0), (u + .035, -.085), (u - .035, -.085)]
    tip = [(u + (a - u) * .15, b * .25) for a, b in ring]
    for i in (1, 2, 3):
        (a, b), (c, d), (e, f), (p, q) = ring[i], ring[(i + 1) % 4], tip[(i + 1) % 4], tip[i]
        h.poly("vh_metal_small", [(a, b, 1.99), (c, d, 1.99), (e, f, 1.36), (p, q, 1.36)], ((a + c) / 2 - u, (b + d) / 2 + .02, 0), STEEL)
    h.poly("vh_frames_small", [(a, b, 1.975) for a, b in ring], (0, 0, 1), "#efe6cf")
lx, lz = wpt(LAMP_U[1], -.05)
lantern = [lx, round(F + 1.99, 3), lz]

# --- what stands on the terrace and in the glass room, in plain shapes: the finer file has them with every edge rounded --------------------
# (u, v): the middle. The blocks are what a player walks against, on every preset.


def solid(u0, u1, v0, v1, y0, y1, m="old_wood"):
    h.block(m, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], y0, y1)


FURNITURE = {"lounge": (14.2, 10.55), "low_table": (15.1, 11.62), "round_chair": (12.75, 10.35), "screen": (17.745, 11.2), "pot_plant": (17.5, 10.35), "pot_olive": (18.85, 13.05),
             "table_out": (10.0, 12.2), "parasol": (14.55, 13.7), "table_in": (6.75, 12.15), "table_in2": (3.2, 11.0), "stove": (.72, 10.12),
             "planter": (6.3, 13.98), "side_table": (7.7, 13.86)}
WHITE, WICKER, PALE_WOOD, OLD_WOOD, DARK = "#e6e5e0", "#8d8069", "#c9b592", "#7d7466", "#2f3133"
u, v = FURNITURE["lounge"]  # a slatted white corner sofa, its back to the wall and to the left
for q in ((u - 1.25, u + 1.25, v - .75, v + .05), (u - 1.25, u - .45, v + .05, v + .85)):
    plain(*q, TER + .22, TER + .32, WHITE)
    solid(*q, TER, TER + .36)
for q in ((u - 1.25, u + 1.25, v - .82, v - .75), (u - 1.32, u - 1.25, v - .82, v + .85)):
    plain(*q, TER + .1, TER + .72, WHITE)
    solid(*q, TER, TER + .72)
u, v = FURNITURE["low_table"]
plain(u - .38, u + .38, v - .38, v + .38, TER + .3, TER + .35, WHITE)
solid(u - .38, u + .38, v - .38, v + .38, TER, TER + .35)
u, v = FURNITURE["round_chair"]
plain(u - .34, u + .34, v - .3, v + .3, TER + .34, TER + .42, WICKER)
plain(u - .34, u + .34, v - .34, v - .28, TER + .42, TER + .82, WICKER)
solid(u - .33, u + .33, v - .32, v + .32, TER, TER + .42)
SCREEN = ((17.67, 11.52), (17.85, 10.66))  # a screen of weathered slats from the third post inwards
h.seg("vh_plain_small", *SCREEN, .05, TER, 2.45, OLD_WOOD)
_t = (Vector(SCREEN[1]) - Vector(SCREEN[0])).normalized()
_n = Vector((_t.y, -_t.x)) * .05
h.block("old_wood", [tuple(Vector(q) + _n * s) for q, s in ((SCREEN[0], 1), (SCREEN[1], 1), (SCREEN[1], -1), (SCREEN[0], -1))], TER, 2.45)
for name, r, tall, col in (("pot_plant", .27, .5, "#b9ab97"), ("pot_olive", .36, .52, "#b7aa98")):
    u, v = FURNITURE[name]
    h.prism("vh_plain_small", octagon(u, v, r), TER, TER + tall, col)
    solid(u - r * .8, u + r * .8, v - r * .8, v + r * .8, TER, TER + tall, "concrete")
u, v = FURNITURE["parasol"]  # a parasol's foot of pebble concrete
h.prism("vh_plain_small", octagon(u, v, .42, .32), TER, TER + .11, "#8b7c62")
h.rod("vh_plain_small", (u, v, TER + .1), (u, v, TER + .5), .026, 6, "#8e9090")
solid(u - .3, u + .3, v - .24, v + .24, TER, TER + .11, "concrete")
TABLES = {"table_out": (1.1, .5), "table_in": (.45, .95), "table_in2": (.95, .45)}  # half their sizes along u and v
for name, (hu, hv) in TABLES.items():
    u, v = FURNITURE[name]
    plain(u - hu, u + hu, v - hv, v + hv, TER + .71, TER + .75, PALE_WOOD if name != "table_out" else OLD_WOOD)
    for du in (-1, 1):
        for dv in (-1, 1):
            x, y = u + du * (hu - .07), v + dv * (hv - .07)
            plain(x - .025, x + .025, y - .025, y + .025, TER, TER + .71, DARK)
    solid(u - hu, u + hu, v - hv, v + hv, TER + .55, TER + .75)
CHAIRS = [(round(6.75 + s * .72, 3), round(12.15 + dv, 3), -s) for s in (-1, 1) for dv in (-.42, .42)]  # shell chairs at the inner table: (u, v), the way they look along u
for u, v, w in CHAIRS:
    plain(u - .23, u + .23, v - .22, v + .22, TER + .40, TER + .46, "#d9d5ca")
    b0, b1 = sorted((u - w * .23, u - w * .18))
    plain(b0, b1, v - .22, v + .22, TER + .46, TER + .8, "#d9d5ca")
    solid(u - .23, u + .23, v - .22, v + .22, TER + .36, TER + .46)
for name, hu, hv, tall, col in (("planter", .42, .2, .78, "#54575a"), ("side_table", .27, .21, .66, "#a88a63")):  # a trough on legs and a small wooden table, before the glass room
    u, v = FURNITURE[name]
    plain(u - hu, u + hu, v - hv, v + hv, TER + tall - .3, TER + tall, col)
    for du in (-1, 1):
        plain(*sorted((u + du * hu, u + du * (hu - .05))), v - hv + .03, v + hv - .03, TER, TER + tall - .3, col)
    solid(u - hu, u + hu, v - hv, v + hv, TER, TER + tall)
u, v = FURNITURE["stove"]  # a dark stove in the glass room, its pipe through the side
plain(u - .26, u + .26, v - .28, v + .28, TER, TER + 1.02, DARK)
solid(u - .26, u + .26, v - .28, v + .28, TER, TER + 1.02, "steel")

# --- its lamps, for the light worked out beforehand (tools/house_light.py) ------------------------------------------------------------
BULBS = []  # a string of white bulbs under the canopy, from the glass room along two posts and back to the wall
STRINGS = [((8.02, 13.3, 2.66), (11.35, 11.52, 2.66), 6, .26), ((11.35, 11.52, 2.66), (14.67, 11.52, 2.66), 6, .24), ((11.35, 11.3, 2.7), (14.0, 9.42, 2.74), 5, .22)]
for (ua, va, ya), (ub, vb, yb), n, sag in STRINGS:
    for k in range(n):
        f = (k + .5) / n
        BULBS.append((round(ua + (ub - ua) * f, 3), round(va + (vb - va) * f, 3), round(ya + (yb - ya) * f - sag * 4 * f * (1 - f) - .09, 3)))
LAMPS = [{"kind": "wall", "at": [round(u, 3), 0, 2.0], "way": [0, -1]} for u in LAMP_U]
LAMPS += [{"kind": "lantern", "at": list(q), "strength": .22} for q in BULBS]
LAMPS += [{"kind": "lantern", "at": [u, 11.5, 2.5], "strength": .9} for u in (2.6, 5.7)]  # in the glass room, under its rafters
LAMPS += [{"kind": "spot", "at": [16.75, 10.4, 2.72], "strength": 2.6}]
LAMPS += [{"kind": "post", "at": [14.45, -8.5, .12], "strength": .5}]
STREET = [[22.45, -19.24, 7.2, 55.0], [-14.07, -15.64, 7.14, 55.0]]  # the heads of the two street lamps before the plot (world/streetLights.ts) and how strong they shine
OWN = []  # the lamps that light what moves near them: x, height, z, strength
for u, v, y, s in ((LAMP_U[0], -.35, 1.9, 1.2), (LAMP_U[1], -.35, 1.9, 1.2), (4.15, 11.6, 2.4, 2.2), (9.6, 12.3, 2.3, 1.2), (12.9, 11.2, 2.3, 1.6), (16.75, 10.6, 2.5, 2.0)):
    x, z = wpt(u, v)
    OWN.append([x, round(F + y, 3), z, s])
LIT = {"vh_brick": .06, "vh_slabs": .06, "vh_gravel": .08, "vh_soil": .1, "vh_trim": .06, "vh_stone": .06, "vh_sheet": .08}
LIGHT_SIZE = (1024, 1024)
TONES = {"vh_brick": (.30, .21, .165), "vh_slabs": (.56, .54, .50), "vh_gravel": (.26, .27, .28), "vh_soil": (.085, .06, .042), "vh_trim": (.34, .34, .31), "vh_stone": (.2, .2, .2), "vh_sheet": (.7, .72, .7)}


def unlit(name, pts, n):
    """The roof, its leads, the chimneys and the gables' tops: nothing shines there."""
    ys = [p[2] for p in pts]
    return min(ys) > 3.1 or (name == "vh_trim" and max(ys) > 4)


# --- the house as lumps for walking into (heights over the floor) --------------------------------------------------------
FOOT = [(0, 0), (UM, 0), (UM, VW), (UL, VW), (UL, VM), (0, VM)]
EAVE = 3.25
lumps = [("nb_red", FOOT, LOW, EAVE)]
SLAB_Y = 3.31  # the roofs' lumps start here: from 3.3 m over the floor a lump stays when the inside comes (world/walkIn.ts ROOF_SLABS)
# The roofs in bands, each at its middle's height: within a third of a metre of the tiles wherever one lands.
BANDS = 6  # a slope of the main roof
bw = VR / BANDS
hip_u = lambda y: UR + (RIDGE - y) / (RIDGE - EAVES) * (UE - UR)  # the hip at a height
edge_u = lambda y: UR + (RIDGE - y) / (RIDGE - WING) * (UC - UR) if y >= WING else UC + (WING - y) / PR if y >= YB else UB + (YB - y) / PL  # and before the ridge
slope_h = lambda v: min(front_h(0, v), rear_h(0, v))
for k in range(2 * BANDS):
    v0 = k * bw
    end = (edge_u if k < BANDS else hip_u)(min(slope_h(v0), slope_h(v0 + bw)))
    lumps.append(("nb_roof", [(-VG, v0), (end, v0), (end, v0 + bw), (-VG, v0 + bw)], SLAB_Y, max(slope_h(v0 + bw / 2), SLAB_Y + .05)))
for ua, ub in ((UL, UB), (UB, (UB + UC) / 2), ((UB + UC) / 2, UC)):  # the garage's gable, in from its two eaves
    top, half = wing_h((ua + ub) / 2), ua - UC
    back_v = (top - Y0) / P + .2
    lumps.append(("nb_roof", [(UC - half, VW), (UC + half, VW), (UC + half, back_v), (UC - half, back_v)], SLAB_Y, max(top, SLAB_Y + .05)))
for c in DORMERS:
    lumps.append(("nb_red", [(c - DW, DV), (c + DW, DV), (c + DW, CE), (c - DW, CE)], SLAB_Y, dorm_h(DW / 2)))
for u0, u1, v0, v1, yt, _ in CHIMNEYS:
    lumps.append(("nb_red", [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], 5.4, yt))
solids = [{"m": m, "y0": round(F + y0, 3), "y1": round(F + y1, 3), "p": [[wpt(u, v) for u, v in ring]]} for m, ring, y0, y1 in lumps]

# --- the plot -------------------------------------------------------------------------------------------------------------
# What the house draws itself: its terrace, its strip and its drive. The village's trees within reach of it give way
# (`clear`), and the village's own ground covers there are not drawn (`coversGone`); the lawn's tree stays.
PLOT = [(TU0 - .2, -1.5), (12.9, -1.5), (12.9, GV), (UL + .6, GV), (UL + .6, TV1 + .3), (TU0 - .2, TV1 + .3)]
COVERS = [(TU0 - .2, -2.7), (10.4, -2.7), (10.4, GV - .3), (UL + 1.6, GV - .3), (UL + 1.6, 18.2), (TU0 - .2, 18.2)]

# --- where its lights hang in the weeks round Christmas (tools/christmas_lights.mjs): under the front's gutter and up the garage's gable ----
gv, gy = -OVER - GW - .02, GY - .1
fv = VF - .06
XMAS = [((-VG, gv, gy), (UN - GW - .02, gv, gy)), ((UN - .05, fv, EAVES - .16), (UBL, fv, YB - .2)), ((UBL, fv, YB - .2), (UC, fv, WING - .22)), ((UC, fv, WING - .22), (UB, fv, YB - .2)), ((UB, fv, YB - .2), (UE + .05, fv, EAVES - .16))]

DARK = ("garage-glass-door", "garage-window")  # no lamp burns behind these (web/src/world/curtains.ts)

# --- the files ------------------------------------------------------------------------------------------------------------
near3 = lambda q: [near3(p) for p in q] if isinstance(q, (list, tuple)) else round(q, 3)
shell_file(SHELL_OUT, "molenhoek_home", frame, h, centre, OUTLINE, STOREYS["first"], [wpt(u, v) for u, v in PLOT], solids)
data = {
    "home": "molenhoek_home",
    "frame": {"A": [round(A.x, 4), round(A.y, 4)], "T": [round(T.x, 6), round(T.y, 6)], "N": [round(N.x, 6), round(N.y, 6)],
              "note": "world = A + u T + v N; u along the front to the right seen from the street, v into the house; y over the floor"},
    "floor": {"relief": FT, "game": round(F, 3), "model": round(Z0, 4)},
    "wall": WALL,
    "storeys": STOREYS,
    "blocks": {"main": [[0, 0], [UM, VM]], "garage": [[UM, VW], [UL, VM]], "conservatory": [[C0, VM], [C1, CV]], "canopy": [[K0, VM], [K1, KV]]},
    "roof": {"eaves": round(EAVES, 4), "ridge": round(RIDGE, 3), "ridgeV": VR, "pitch": P, "low": PL, "over": OVER, "hipFrom": UR, "thick": THICK, "garageTop": round(WING, 3), "tile": TILE,
             "ridges": near3(RIDGES + DORMER_RIDGES), "gutters": near3(GUTTERS), "gutter": near3([GY, GW]), "valley": near3(VALLEY), "break": near3([UBL, UB, YB]), "side": near3([UN, UE]),
             "front": round(VF, 3), "left": -VG, "dormers": {"at": list(DORMERS), "face": DV, "halfWidth": DW, "halfRoof": DE, "pitch": DP, "top": DT, "thick": DS, "cheek": round(CE, 3)},
             "chimneys": [list(q[:5]) for q in CHIMNEYS], "windows": [[*q, RV0, RV1] for q in ROOFLIGHTS]},
    "walls": h.walls,
    "openings": h.openings,
    "terrace": {"y": TER, "ring": near3(TERR)},
    "gravel": {"level": LEVEL, "ring": near3(GRAV)},
    "site": {"furniture": {k: list(q) for k, q in FURNITURE.items()}, "tables": {k: list(q) for k, q in TABLES.items()}, "chairs": [list(q) for q in CHAIRS],
             "screen": [list(q) for q in SCREEN], "bed": near3(BED), "pots": [list(q) for q in POTS], "lamps": near3(LAMP_U), "bulbs": [list(q) for q in BULBS], "posts": [list(q) for q in POSTS],
             "rafters": RAFTERS, "pipes": near3(PIPES), "flue": list(FLUE), "side": list(SIDE), "vent": [UC, VW, VENT], "canopy": {"u": [K0, K1], "front": KV},
             "glass": {"u": [C0, C1], "front": CV, "ridge": [CM, CRY, CP], "gap": list(GAP)}, "magnolia": list(MAGNOLIA), "kerb": near3(KERB),
             "strings": near3(STRINGS), "panes": near3([q[0] for q in h.faces["vh_clear_plain_small"]]), "steps": list(STEPS), "dentils": [2.72, 2.84]},
    "christmas": near3(XMAS),
    "light": {"size": list(LIGHT_SIZE), "tones": TONES, "out": ["vh_glass", "vh_clear_plain_small", "vh_plain_small"], "lamps": LAMPS, "street": STREET, "windows": {k: 0 for k in DARK}, "sky": "grey"},
}
DATA_OUT.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8", newline="\n")
print(f"blocks: {len(h.blocks)}; floor {FT} (relief), ground under the house {min(g(u, v) for u in (0, 7, 14, UL) for v in (VW, 0, VM)):.2f} to {max(g(u, v) for u in (0, 7, 14, UL) for v in (VW, 0, VM)):.2f} over it")

h.export("molenhoek_home", OUT, {
    "landmark": "molenhoek_home",
    "replaces": [OUTLINE],
    "blocks": h.blocks,
    "blocksOnGround": True,
    "clear": [[wpt(u, v) for u, v in PLOT]],
    "coversGone": [[wpt(u, v) for u, v in COVERS]],
    "trees": trees,
    "lantern": lantern,
    "ownLamps": OWN,
    "plants": plants,
}, LIT, LIGHT_SIZE, unlit=unlit)
print(f"{len(plants)} plants, {len(LAMPS)} lamps")
