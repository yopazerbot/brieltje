"""The outside of the hall "Veerleheem" behind the school, as a model of its own (Yoshi, 30 Dec 2026, on the game's own map: "Veerleheem is
where it is marked in red"):

  blender -b --python-exit-code 1 -P tools/lan_hall_outside.py -- web/public/models

writes web/public/models/lan_hall.glb with the toolkit of the hand-made village houses (tools/village_houses_kit.py), from the one table
of the hall, tools/lan_hall_plan.py: its openings lie where the rooms have theirs. Then give it its light again: tools/bake (lightmap_uv.py
lan_hall, and a bake). It stands in for the open data's two wall blocks of the building, whose outlines are the root's `replaces`; the
blocks for walking are the hall's own (web/shared/lan_hall.json). `clear`: the court before it, open ground.

What it follows, seen from the street and from the air (nothing copied, numbers and colours only): a long part under a low, pale grey roof
of corrugated sheet with its ridge along it, and on the court a lower wing whose roof leans on it; salmon to red-brown brick; along the wing
a broad white board under the roof's edge; a wide white door near the street, small high windows with a lintel of concrete, a white slatted
door; a black flue on the wing, a metal chimney further back; red paving in the corner between wing and long part. The windows and the
second door of the long part, the name over the door, the lamp, the tubs, the tables and the stand for bicycles are ours.

Meshes, one per material: hall_brick, hall_roof (the plaster's even colour with the slats' relief: web/src/world/modelTints.ts), hall_render
(white boards, soffits, panels), hall_stone (concrete and blue stone), with baked light; hall_pavers, hall_foliage, hall_fittings and
hall_glass (the closed rooms' panes) in the game's own light; hall_in_glass and hall_in_fittings: the panes and leaves of what one walks
into as seen from afar (`shut` in the extras: near by, the rooms' own are there, web/src/world/lanHall.ts).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lan_hall_plan as plan  # noqa: E402
from sign_letters import letters  # noqa: E402
from village_houses_kit import *  # noqa: E402,F403

HOUSE_GROUND = json.loads((ROOT / "web/src/data/house_shell.json").read_text(encoding="utf-8"))["ground"]  # noqa: F405
WHITE, FRAME, CONCRETE, BLUESTONE, ZINC, DARK = "#eceae2", "#e6e4dc", "#aeaba2", "#6d7175", "#9a9d9e", "#33373a"
SHEET = "#a3a5a1"                                                             # the roof
FL, FOOT = plan.FL, -1.05
R = plan.ROOF

MESHES = {
    "hall_brick": {"texture": "nb_brick", "tint": "#d59a83"},
    "hall_roof": {"texture": "plaster", "tint": SHEET, "stretch": (4, 1), "normalScale": 1.0},
    "hall_render": {"texture": "plaster", "tint": "#f0eee8", "normalScale": 0.4},
    "hall_stone": {"tint": "#ffffff", "rough": 0.9},
    "hall_pavers": {"texture": "street_pavers", "tint": "#c4775c"},
    "hall_foliage": {"texture": "hedge", "tint": "#a9b78e"},
    "hall_fittings": {"tint": "#ffffff", "rough": 0.62},
    "hall_glass": GLASS,  # noqa: F405
    "hall_in_glass": dict(GLASS, shut=True),  # noqa: F405
    "hall_in_fittings": {"tint": "#ffffff", "rough": 0.6, "shut": True, "dull": True},
}


class Building(House):  # noqa: F405
    """The kit's house in the plan's own frame: u across from the court, d in from the street, heights over the ground at ORIGIN."""

    def __init__(self):
        self.name, self.meshes = "lan_hall", MESHES
        self.origin, self.corner = Vector(plan.ORIGIN), Vector(plan.CORNER)  # noqa: F405
        self.along, self.depth = Vector(plan.UVEC), Vector(plan.DVEC)  # noqa: F405
        self.ground0 = terrain(*self.origin)  # noqa: F405
        self.faces, self.blocks = defaultdict(list), []  # noqa: F405
        self.ring = list(plan.OUTLINE)
        self.foot = FOOT
        self.rng = random.Random(self.name)  # noqa: F405
        # The open data's two blocks of the building, found by a corner each: hidden, and their roofs with them.
        self.replaces = []
        for corner in ((0.0, 0.0), (plan.W, plan.NOOK)):
            at = plan.P(*corner)
            block = min((p for p in VILLAGE["prisms"] if p.get("d") is None and p["m"].startswith("nb_") and p["m"] != "nb_roof"),  # noqa: F405
                        key=lambda p: min((q[0] - at[0]) ** 2 + (q[1] - at[1]) ** 2 for q in p["p"][0]))
            gap = min(math.dist(q, at) for q in block["p"][0])  # noqa: F405
            assert gap < 0.1, f"no wall block has the corner {corner}: the data changed, review the hall ({gap:.2f} m)"
            self.replaces.append(block["p"][0])
        assert self.replaces[0] is not self.replaces[1]

    def local(self, p):
        q = Vector(p) - self.corner  # noqa: F405
        return (round(q.dot(self.along), 4), round(q.dot(self.depth), 4))

    def world(self, u, d):
        return self.corner + self.along * u + self.depth * d

    def vertex(self, p):
        w = self.world(p[0], p[1]) - self.origin
        return (w.x, -w.y, p[2])

    def streaks(self, *a):
        """None: its high windows sit under the eaves."""

    def opening(self, *a):
        """Only the hole: what is in it is drawn below, by what it is (`pane`, `way`, `slats`)."""


h = Building()


# ---------------------------------------------------------------- roofs
WS = (R["wing_head"] - R["wing_foot"]) / (plan.WING + R["wing_out"])         # how steep the wing's is
east = lambda u: R["ridge"] - R["slope"] * (u - plan.MIDDLE)
west = lambda u: R["ridge"] - R["slope"] * (plan.MIDDLE - u)
wing = lambda u: R["wing_head"] - WS * (plan.WING - u)
THICK, BOARD, VERGE = 0.10, 0.20, 0.28
D0, D1 = plan.NOOK - VERGE, plan.END + VERGE                                  # the long part's roof, along d
UL, UR, UW = plan.LONG - R["out"], plan.W + R["out"], -R["wing_out"]         # the eaves


def roof(at, u0, u1, d0, d1, free, board=BOARD):
    """One slope over a rectangle, its soffit, and a white board on the sides named in `free` (u0, u1, d0, d1)."""
    p = [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]
    h.poly("hall_roof", [(u, d, at(u)) for u, d in p], (0, 0, 1))
    h.poly("hall_render", [(u, d, at(u) - THICK) for u, d in p], (0, 0, -1))
    for side, (a, b), out in (("d0", (0, 1), (0, -1, 0)), ("u1", (1, 2), (1, 0, 0)), ("d1", (2, 3), (0, 1, 0)), ("u0", (3, 0), (-1, 0, 0))):
        if side in free:
            (ua, da), (ub, db) = p[a], p[b]
            h.poly("hall_render", [(ua, da, at(ua) + 0.012), (ub, db, at(ub) + 0.012), (ub, db, at(ub) - board), (ua, da, at(ua) - board)], out)
            n = 0.022 if side.endswith("0") else -0.022                      # a board, not a sheet: its back and its foot
            qa, qb = ((ua + n, da), (ub + n, db)) if side[0] == "u" else ((ua, da + n), (ub, db + n))
            h.poly("hall_render", [(ua, da, at(ua) - board), (ub, db, at(ub) - board), (*qb, at(ub) - board), (*qa, at(ua) - board)], (0, 0, -1))
            h.poly("hall_render", [(*qa, at(ua) - THICK), (*qb, at(ub) - THICK), (*qb, at(ub) - board), (*qa, at(ua) - board)], tuple(-v for v in out))


roof(east, plan.MIDDLE, UR, D0, D1, ("d0", "d1"))
roof(west, plan.WING, plan.MIDDLE, D0, plan.WING_END, ("d0",))
roof(west, UL, plan.MIDDLE, plan.WING_END, D1, ("d1",))
roof(wing, UW, plan.WING, -VERGE, D0, ("d0", "u1"))
roof(wing, UW, plan.WING, D0, plan.WING_END + VERGE, ("d1",))
h.rod("hall_roof", (plan.MIDDLE, D0 - 0.02, R["ridge"] - 0.02), (plan.MIDDLE, D1 + 0.02, R["ridge"] - 0.02), 0.09, 8)          # the ridge's cap
for sgn in (-1, 1):                                                          # and its two wings
    at = east if sgn > 0 else west
    u = plan.MIDDLE + sgn * 0.26
    h.poly("hall_roof", [(plan.MIDDLE, D0 - 0.01, R["ridge"] + 0.03), (plan.MIDDLE, D1 + 0.01, R["ridge"] + 0.03), (u, D1 + 0.01, at(u) + 0.022), (u, D0 - 0.01, at(u) + 0.022)], (0, 0, 1))


# ---------------------------------------------------------------- walls
def opened(face, span, y0, y1, **more):
    """An opening of the plan in a wall that starts at `face` along its own measure and runs up it."""
    a, b = span
    return Opening(round((a + b) / 2 - face, 4), y0, round(b - a, 4), round(y1 - y0, 4), **more)  # noqa: F405


def wall(a, b, top, out, holes=(), bottom=None):
    """A brick wall from a to b with holes in it; its own measures: (W, N, T)."""
    return h.wall(a, b, top, holes, mesh="hall_brick", out=out, bottom=bottom)


def reveal(o, W, N, T, deep):
    """The sides, the head and the foot of a hole in the brick."""
    s0, s1, y0, y1 = o.s - o.w / 2, o.s + o.w / 2, o.y, o.y + o.h
    for s, way in ((s0, T), (s1, (-T[0], -T[1], 0))):
        h.poly("hall_brick", [W(s, y0, 0), W(s, y0, deep), W(s, y1, deep), W(s, y1, 0)], way)
    h.poly("hall_brick", [W(s0, y1, 0), W(s1, y1, 0), W(s1, y1, deep), W(s0, y1, deep)], (0, 0, -1))
    return s0, s1, y0, y1


def lintel(W, N, T, s0, s1, y):
    """A beam of concrete over a hole, a finger proud of the brick."""
    h.wbox(W, N, T, "hall_stone", s0 - 0.12, s1 + 0.12, y, y + 0.16, -0.012, 0.02, CONCRETE)


def pane(o, W, N, T, glass, lights=1, near=True):
    """A window in its hole: a white frame round the glass, a sill of blue stone. `glass`: which mesh its pane is of; `near`: the rooms
    behind bring frames of their own when one comes near, so the frame is among what goes then."""
    s0, s1, y0, y1 = reveal(o, W, N, T, 0.16)
    m, f = "hall_in_fittings" if near else "hall_fittings", 0.055
    h.poly(glass, [W(s0, y0, 0.15), W(s1, y0, 0.15), W(s1, y1, 0.15), W(s0, y1, 0.15)], N)
    bars = [(s0, s0 + f, y0, y1), (s1 - f, s1, y0, y1), (s0 + f, s1 - f, y0, y0 + f), (s0 + f, s1 - f, y1 - f, y1)]
    bars += [(s0 + (s1 - s0) * i / lights - 0.04, s0 + (s1 - s0) * i / lights + 0.04, y0 + f, y1 - f) for i in range(1, lights)]
    for a, b, lo, hi in bars:
        h.wbox(W, N, T, m, a, b, lo, hi, 0.10, 0.155, FRAME)
    h.wbox(W, N, T, "hall_stone", s0 - 0.04, s1 + 0.04, y0 - 0.055, y0 + 0.004, -0.045, 0.16, BLUESTONE)
    lintel(W, N, T, s0, s1, y1)


def way(o, W, N, T, leaves, color, glazed):
    """A door one goes through: its frame, its threshold, and its leaves as they are seen from afar."""
    s0, s1, y0, y1 = reveal(o, W, N, T, 0.11)
    f = 0.07
    for a, b, lo, hi in ((s0, s0 + f, y0, y1), (s1 - f, s1, y0, y1), (s0 + f, s1 - f, y1 - f, y1)):
        h.wbox(W, N, T, "hall_fittings", a, b, lo, hi, 0.085, 0.11, FRAME if glazed else color)
    h.wbox(W, N, T, "hall_stone", s0, s1, y0 - 0.2, y0 - 0.002, -0.03, 0.2, BLUESTONE)
    lintel(W, N, T, s0, s1, y1)
    a, b, top = s0 + f, s1 - f, y1 - f
    for i in range(leaves):
        p, q = a + (b - a) * i / leaves, a + (b - a) * (i + 1) / leaves
        if not glazed:
            h.poly("hall_in_fittings", [W(p, y0, 0.12), W(q, y0, 0.12), W(q, top, 0.12), W(p, top, 0.12)], N, color)
            continue
        h.poly("hall_in_glass", [W(p, y0, 0.14), W(q, y0, 0.14), W(q, top, 0.14), W(p, top, 0.14)], N)
        for r in ((p, p + 0.10, y0, top), (q - 0.10, q, y0, top), (p + 0.10, q - 0.10, top - 0.10, top), (p + 0.10, q - 0.10, y0, y0 + 0.22), (p + 0.10, q - 0.10, y0 + 0.98, y0 + 1.05)):
            h.wbox(W, N, T, "hall_in_fittings", *r, 0.115, 0.138, color)


def slats(o, W, N, T):
    """The store's door, always shut: white slats in a frame."""
    s0, s1, y0, y1 = reveal(o, W, N, T, 0.12)
    f = 0.06
    h.poly("hall_fittings", [W(s0, y0, 0.12), W(s1, y0, 0.12), W(s1, y1, 0.12), W(s0, y1, 0.12)], N, "#b9b7af")
    m = (s0 + s1) / 2
    for a, b in ((s0, m), (m, s1)):
        for r in ((a, a + f, y0, y1), (b - f, b, y0, y1), (a + f, b - f, y1 - f, y1), (a + f, b - f, y0, y0 + 0.12)):
            h.wbox(W, N, T, "hall_fittings", *r, 0.07, 0.12, WHITE)
        n = 19
        for i in range(n):
            y = y0 + 0.13 + (y1 - f - y0 - 0.14) * i / n
            p = [W(a + f, y, 0.082), W(b - f, y, 0.082), W(b - f, y + 0.088, 0.112), W(a + f, y + 0.088, 0.112)]
            h.poly("hall_fittings", p, tuple(N[k] * 0.9 + (0, 0, 0.4)[k] for k in range(3)), WHITE)
    h.wbox(W, N, T, "hall_fittings", m + 0.07, m + 0.10, y0 + 0.98, y0 + 1.12, 0.03, 0.07, "#8d9093")
    h.wbox(W, N, T, "hall_stone", s0, s1, y0 - 0.2, y0 - 0.002, -0.03, 0.12, BLUESTONE)
    lintel(W, N, T, s0, s1, y1)


court = [("way", opened(0, plan.FRONT_DOOR, FL, plan.FRONT_HEAD)), ("pane", opened(0, plan.ENTRY_WINDOW[:2], *plan.ENTRY_WINDOW[2:])), ("pane", opened(0, plan.KITCHEN_WINDOW[:2], *plan.KITCHEN_WINDOW[2:])),
         *[("shut", opened(0, w[:2], *w[2:])) for w in plan.SHUT_WINDOWS], ("slats", opened(0, plan.SLAT_DOOR[:2], *plan.SLAT_DOOR[2:]))]
M = wall((0, 0), (0, plan.WING_END), plan.FASCIA["y0"] + 0.02, (-1, 0), [o for _, o in court])
for kind, o in court:
    if kind == "way":
        way(o, *M, 2, WHITE, True)
    elif kind == "slats":
        slats(o, *M)
    else:
        pane(o, *M, "hall_glass" if kind == "shut" else "hall_in_glass", 2 if o.w > 1.0 else 1, near=kind == "pane")

panels = [opened(0, p, 0.95, 2.55) for p in plan.PANELS]
under = lambda at, a, b, n=0.03: [(0.0, at(a) - THICK - n + 0.05), (abs(b - a), at(b) - THICK - n + 0.05)]           # a wall's top: into the roof's thickness
M = wall((0, 0), (plan.WING, 0), under(wing, 0, plan.WING), (0, -1), panels)
for o in panels:
    s0, s1, y0, y1 = reveal(o, *M, 0.06)
    W, N, T = M
    h.poly("hall_render", [W(s0, y0, 0.06), W(s1, y0, 0.06), W(s1, y1, 0.06), W(s0, y1, 0.06)], N)
    h.wbox(*M, "hall_stone", s0 - 0.03, s1 + 0.03, y0 - 0.05, y0 + 0.003, -0.035, 0.06, BLUESTONE)
wall((plan.WING, 0), (plan.WING, plan.NOOK), wing(plan.WING) - THICK + 0.02, (1, 0))
wall((0, plan.WING_END), (plan.LONG, plan.WING_END), under(wing, 0, plan.LONG), (0, 1))
wall((plan.LONG, plan.WING_END), (plan.WING, plan.WING_END), under(wing, plan.LONG, plan.WING), (0, 1), bottom=[(0.0, west(plan.LONG) - THICK - 0.05), (plan.WING - plan.LONG, west(plan.WING) - THICK - 0.05)])

long = [("pane", opened(plan.WING_END, w[:2], *w[2:])) for w in plan.LONG_WINDOWS] + [("way", opened(plan.WING_END, plan.YARD_DOOR, FL, plan.YARD_HEAD))]
M = wall((plan.LONG, plan.WING_END), (plan.LONG, plan.END), west(plan.LONG) - THICK + 0.02, (-1, 0), [o for _, o in long])
for kind, o in long:
    if kind == "way":
        way(o, *M, 1, plan.BLUE, False)
    else:
        pane(o, *M, "hall_in_glass", 2)

garden = [opened(plan.NOOK, w[:2], *w[2:]) for w in plan.GARDEN_WINDOWS]
M = wall((plan.W, plan.NOOK), (plan.W, plan.END), east(plan.W) - THICK + 0.02, (1, 0), garden)
for o in garden:
    pane(o, *M, "hall_in_glass", 2)

ends = lambda a: [(0.0, west(a) - THICK + 0.02), (plan.MIDDLE - a, R["ridge"] - THICK + 0.02), (plan.W - a, east(plan.W) - THICK + 0.02)]
vent = Opening(plan.MIDDLE - plan.WING, 3.72, 0.7, 0.42, kind="vent")  # noqa: F405
M = wall((plan.WING, plan.NOOK), (plan.W, plan.NOOK), ends(plan.WING), (0, -1), [vent])
s0, s1, y0, y1 = reveal(vent, *M, 0.08)
h.poly("hall_fittings", [M[0](s0, y0, 0.08), M[0](s1, y0, 0.08), M[0](s1, y1, 0.08), M[0](s0, y1, 0.08)], M[1], "#26282a")
for i in range(5):                                                           # its louvres
    y = y0 + 0.02 + i * 0.08
    h.wbox(*M, "hall_fittings", s0, s1, y, y + 0.045, 0.03, 0.075, ZINC)
wall((plan.LONG, plan.END), (plan.W, plan.END), ends(plan.LONG), (0, 1))


# ---------------------------------------------------------------- the boards under the wing's roof on the court, gutters, pipes
f = plan.FASCIA
u0, d0, d1 = -f["out"], -VERGE, plan.WING_END + VERGE
h.box("hall_render", u0 - 0.022, u0, d0, d1, f["y0"], f["y1"] - 0.02, bottom=True)
h.poly("hall_render", [(u0, d0, f["y0"] + 0.03), (0.02, d0, f["y0"] + 0.03), (0.02, d1, f["y0"] + 0.03), (u0, d1, f["y0"] + 0.03)], (0, 0, -1))          # the soffit
for d, way_out in ((d0, (0, -1, 0)), (d1, (0, 1, 0))):                        # its ends, up to the roof
    h.poly("hall_render", [(u0, d, f["y0"]), (0.0, d, f["y0"]), (0.0, d, wing(0.0) - 0.02), (u0, d, wing(u0) - 0.02)], way_out)
h.box("hall_fittings", u0 - 0.10, u0 - 0.022, d0 + 0.02, d1 - 0.02, f["y1"] - 0.10, f["y1"] - 0.02, ZINC, bottom=True)                              # a shallow gutter on it


def pipe(u, d, out, top, foot):
    """A downpipe on a wall, with its brackets; `out`: the wall's way out."""
    r = 0.045
    x, y = u + out[0] * 0.075, d + out[1] * 0.075
    h.rod("hall_fittings", (x, y, foot), (x, y, top), r, 8, ZINC, caps=False)
    for z in (foot + 0.7, (foot + top) / 2 + 0.2, top - 0.35):
        h.rod("hall_fittings", (x, y, z), (x, y, z + 0.035), r + 0.012, 8, "#83878a")
    return x, y


def low(u, d):
    return h.ground(u, d) - 0.05


d = plan.PIPES["court"]
pipe(0.0, d, (-1, 0), f["y0"] + 0.03, low(-0.1, d))
for u, out, at, ds, a, b in ((UL, (-1, 0), west, (plan.PIPES["long"],), plan.WING_END + VERGE + 0.02, D1), (UR, (1, 0), east, plan.PIPES["garden"], D0, D1)):
    y = at(u) - 0.02
    x0, x1 = sorted((u + out[0] * 0.015, u + out[0] * 0.13))
    h.box("hall_fittings", x0, x1, a, b, y - 0.11, y, ZINC, bottom=True)
    h.box("hall_render", *sorted((u, u - out[0] * 0.022)), a, b, y - 0.18, y + 0.02, bottom=True)
    face = plan.LONG if out[0] < 0 else plan.W
    for d in ds:
        x, _ = pipe(face, d, out, y - 0.42, low(face + out[0] * 0.1, d))
        h.rod("hall_fittings", (x, d, y - 0.43), (u + out[0] * 0.07, d, y - 0.10), 0.045, 8, ZINC)
    # the soffit's own board from the eaves back to the wall
    h.poly("hall_render", [(u, a, y - 0.17), (face, a, y - 0.17), (face, b, y - 0.17), (u, b, y - 0.17)], (0, 0, -1))

# ---------------------------------------------------------------- the name, the lamp
W = lambda s, y, dep=0.0: (u0 - 0.022 - dep, s, y)
for ring in letters("Veerleheem", *plan.NAME, f["y0"] + 0.045, 0.2):
    h.poly("hall_fittings", [W(s, y, 0.104) for s, y in ring], (-1, 0, 0), "#1c1e20")
h.box("hall_fittings", u0 - 0.125, u0 - 0.10, plan.NAME[1] + 0.08, plan.NAME[0] - 0.08, f["y0"] - 0.005, f["y1"] - 0.005, "#f3f1ea", bottom=True)
lamp_ = plan.LAMP
d, y = lamp_["d"], lamp_["y"]
h.box("hall_fittings", -0.05, 0.0, d - 0.05, d + 0.05, y + 0.02, y + 0.16, DARK, bottom=True)
h.box("hall_fittings", -0.15, -0.05, d - 0.012, d + 0.012, y + 0.16, y + 0.185, DARK, bottom=True)
h.rod("hall_fittings", (-0.15, d, y - 0.02), (-0.15, d, y + 0.15), 0.052, 10, "#e9e4d6")
h.rod("hall_fittings", (-0.15, d, y + 0.15), (-0.15, d, y + 0.2), 0.075, 10, DARK)
h.rod("hall_fittings", (-0.15, d, y - 0.045), (-0.15, d, y - 0.02), 0.06, 10, DARK)


def light(u, d, y, strength=None):
    """A lamp's place in the game's heights, y over the hall's origin: for its glow, or with how strong it is for what stands near it."""
    at = h.world(u, d)
    return [round(at.x, 3), round(HOUSE_GROUND + h.ground0 + y, 3), round(at.y, 3), *([strength] if strength else [])]


lantern = light(-0.15, d, y + 0.065)
# What lights the wall, the court and who stands there at night (world/lampLight.ts): that lamp, and the lit rooms behind the front door
# and behind the long part's windows, each as one lamp a little way in.
near = [(a + b) / 2 for a, b, *_ in plan.LONG_WINDOWS]
own = [light(-0.24, d, y + 0.065, 4.2), light(0.7, sum(plan.FRONT_DOOR) / 2, FL + 2.0, 2.6),
       *(light(plan.LONG + 0.7, sum(two) / 2, FL + 1.75, 3.2) for two in (near[:2], near[2:]))]

# ---------------------------------------------------------------- steps, flue, chimney
s = plan.DOORSTEP
h.box("hall_stone", s["u0"], 0.0, s["d0"], s["d1"], -0.6, s["top"], BLUESTONE)
s = plan.YARD_STEP
h.box("hall_stone", s["u0"], plan.LONG, s["d0"], s["d1"], -0.6, s["top"], BLUESTONE)
q = plan.FLUE
h.rod("hall_fittings", (q["u"], q["d"], wing(q["u"]) - 0.1), (q["u"], q["d"], q["top"]), q["r"], 10, "#232527")
h.rod("hall_fittings", (q["u"], q["d"], wing(q["u"]) - 0.05), (q["u"], q["d"], wing(q["u"]) + 0.09), q["r"] + 0.05, 10, "#3a3d40")
h.rod("hall_fittings", (q["u"], q["d"], q["top"] + 0.05), (q["u"], q["d"], q["top"] + 0.08), q["r"] + 0.06, 10, "#232527")
for a in (0, 2.1, 4.2):
    x, y = q["u"] + 0.075 * math.cos(a), q["d"] + 0.075 * math.sin(a)  # noqa: F405
    h.rod("hall_fittings", (x, y, q["top"] - 0.02), (x, y, q["top"] + 0.06), 0.008, 4, "#232527")
q = plan.CHIMNEY
g = q["half"]
h.box("hall_render", q["u"] - g, q["u"] + g, q["d"] - g, q["d"] + g, west(q["u"] - g) - 0.1, R["ridge"] + 0.06)
h.rod("hall_fittings", (q["u"], q["d"], R["ridge"] + 0.05), (q["u"], q["d"], q["top"]), 0.13, 12, "#a9adaf")
h.rod("hall_fittings", (q["u"], q["d"], q["top"] + 0.07), (q["u"], q["d"], q["top"] + 0.10), 0.19, 12, "#8f9395")
for a in (0.5, 2.6, 4.7):
    x, y = q["u"] + 0.12 * math.cos(a), q["d"] + 0.12 * math.sin(a)  # noqa: F405
    h.rod("hall_fittings", (x, y, q["top"] - 0.02), (x, y, q["top"] + 0.08), 0.01, 4, "#8f9395")

# ---------------------------------------------------------------- on the court
r = plan.RED
h.pave([(r[0], r[2]), (r[1], r[2]), (r[1], r[3]), (r[0], r[3])], "hall_pavers", lift=0.05)
WOOD = ("#8a6a4b", "#7f6145", "#937354", "#86664a")
for u, d, w in plan.TUBS:                                                     # a tub of zinc with a ball of box in it
    y = h.ground(u, d)
    h.box("hall_fittings", u - w, u + w, d - w, d + w, y - 0.15, y + 0.45, "#565b5f")
    h.box("hall_fittings", u - w - 0.012, u + w + 0.012, d - w - 0.012, d + w + 0.012, y + 0.40, y + 0.462, "#686e72")
    h.box("hall_fittings", u - w + 0.03, u + w - 0.03, d - w + 0.03, d + w - 0.03, y + 0.44, y + 0.466, "#3b3027")
    h.blob("hall_foliage", u, d, y + 0.72, (0.27, 0.27, 0.27), 8, 12)
for u, d in plan.PICNIC:
    y = h.ground(u, d)
    for i in range(5):
        a = u - 0.37 + i * 0.15
        h.box("hall_fittings", a, a + 0.14, d - 0.9, d + 0.9, y + 0.70, y + 0.74, WOOD[i % 4], bottom=True)
    for s in (-1, 1):
        for i in (0, 1):
            a = u + s * 0.66 - 0.14 + i * 0.145
            h.box("hall_fittings", a, a + 0.135, d - 0.9, d + 0.9, y + 0.40, y + 0.44, WOOD[(i + 2 * s) % 4], bottom=True)
    for e in (-0.62, 0.62):                                                   # its frames: two legs that lean, a bar for the benches
        for s in (-1, 1):
            a, b = (u + s * 0.60, y - 0.05), (u + s * 0.22, y + 0.70)
            t = 0.045
            ring = [(a[0] - t, a[1]), (a[0] + t, a[1]), (b[0] + t, b[1]), (b[0] - t, b[1])]
            for v, way_out in ((d + e - 0.02, (0, -1, 0)), (d + e + 0.02, (0, 1, 0))):
                h.poly("hall_fittings", [(p, v, z) for p, z in ring], way_out, WOOD[1])
            for (p, z), (p2, z2), way_out in ((ring[0], ring[3], (-1, 0, 0)), (ring[1], ring[2], (1, 0, 0))):
                h.poly("hall_fittings", [(p, d + e - 0.02, z), (p, d + e + 0.02, z), (p2, d + e + 0.02, z2), (p2, d + e - 0.02, z2)], way_out, WOOD[1])
        h.box("hall_fittings", u - 0.80, u + 0.80, d + e + 0.02, d + e + 0.055, y + 0.31, y + 0.40, WOOD[3], bottom=True)
b = plan.BIKES
for i in range(b["n"]):                                                       # hoops of steel tube
    d = b["d0"] + i * b["step"]
    y, a, e, top, t = h.ground(b["u"], d), b["u"] - 0.36, b["u"] + 0.36, 0.75, 0.021
    n = 5
    way_ = [(a, y - 0.1), *[(a + 0.14 - 0.14 * math.cos(math.pi / 2 * k / n), y + top - 0.14 + 0.14 * math.sin(math.pi / 2 * k / n)) for k in range(n + 1)],  # noqa: F405
            *[(e - 0.14 + 0.14 * math.sin(math.pi / 2 * k / n), y + top - 0.14 + 0.14 * math.cos(math.pi / 2 * k / n)) for k in range(n + 1)], (e, y - 0.1)]  # noqa: F405
    for (p, z), (p2, z2) in zip(way_, way_[1:]):
        h.rod("hall_fittings", (p, d, z), (p2, d, z2), t, 7, "#8f979b", caps=False)

# ---------------------------------------------------------------- out
COURT = [(-9.6, -9.9), (-8.6, -9.9), (-8.6, -3.7), (-0.6, -3.0), (-0.2, 0.0), (-0.2, plan.WING_END + 0.2), (plan.LONG - 0.2, plan.WING_END + 0.2), (plan.LONG - 0.2, 35.6), (-15.6, 35.6), (-15.4, 32.0), (-11.2, -9.9)]
extra = {"clear": [[[round(c, 2) for c in plan.P(*q)] for q in COURT]], "lantern": lantern, "ownLamps": own}
h.export(extra)
