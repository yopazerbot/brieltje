"""The inside of the café Sparrenhof on the plan: its rooms, the walls with their openings, the doors, the panes, and
where the furniture stands (Yoshi, 24 Dec 2026: "Can we make sparrenhof interior enterable as well?").

Read by two tools, so what you see and what you walk into come from the same numbers:
- tools/sparrenhof.py, the outside: it opens the ground floor's doors and windows for real, and writes the blocks for
  walking, the doors and the panes into web/shared/sparrenhof.json, which the page and the server both read;
- tools/sparrenhof_inside.py, the inside: what there is to see.

The rooms are our own design, fitted to the building's outside to the centimetre: a brasserie with a bar, a dark lounge,
a dining room on the terrace's side, a hall for parties under an open roof, a kitchen, and a back passage with the
toilets. They join up all the way round (bar, lounge, dining room, hall, passage, bar), with the kitchen in the middle:
no dead ends, for walking about, for Zombies and for a team match alike. No lettering, brands or people's names inside.

Axes: u along the front, d into the building, metres; y above the ground at the model's origin. Standard library only.
"""
import math

# u starts at the front's south-east corner (the open data's outline has it at this game x, z) and runs to the right as seen
# from the forecourt; d runs from the main gable's front into the building (the forecourt is d < 0).
CORNER = (655.86, 948.38)
_u = (-0.0773, 0.9970)
UVEC = (_u[0] / math.hypot(*_u), _u[1] / math.hypot(*_u))
DVEC = (UVEC[1], -UVEC[0])


def P(u, d):
    """The game point (x, z) at u along the front and d into the building."""
    return (CORNER[0] + UVEC[0] * u + DVEC[0] * d, CORNER[1] + UVEC[1] * u + DVEC[1] * d)


ORIGIN = tuple(round(c, 2) for c in P(3.27, 0.0))   # the middle of the main gable's foot: both models' own origin

FL = 0.25                      # every room's floor: the entrance's own step (tools/sparrenhof.py)
BASE = -0.8                    # how far down the floors and the walls reach


def rect(u0, u1, d0, d1):
    return [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]


# ---------------------------------------------------------------- the building's outer faces (tools/sparrenhof.py)
A = (0.0, 6.54, 0.0, 9.3)
B = (-1.0, 0.0, 4.2, 9.3)
C = (6.54, 13.84, 1.61, 8.89)
D = (-1.0, 6.54, 9.3, 15.53)
E = (6.54, 13.84, 8.89, 15.53)
F = (-0.67, 15.15, 15.53, 26.95)
PARTS = [A, B, C, D, E, F]
PORCH = (4.74, 6.34, 0.0, 1.12)             # the arched entrance: outside
# Where one is inside, for the game: the parts, the main block round its porch.
INSIDE = [(0.0, 4.74, 0.0, 9.3), (4.74, 6.54, 1.32, 9.3), B, C, D, E, F]
E_HI, E_LO = 2.85, 2.55                     # the veranda's roof, top, at its two ends
F_EAVE0, F_RIDGE, F_EAVE1, F_RD = 2.9, 5.7, 2.4, 20.3
F_K0, F_K1 = (F_RIDGE - F_EAVE0) / (F_RD - F[2]), (F_RIDGE - F_EAVE1) / (F[3] - F_RD)


def hall_roof(d):
    """The underside of the hall's roof at d (tools/sparrenhof.py: its tiles lie 16 cm over it)."""
    return F_EAVE0 + (d - F[2]) * F_K0 if d <= F_RD else F_RIDGE - (d - F_RD) * F_K1


def veranda_roof(d):
    return E_HI + (E_LO - E_HI) * (d - E[2]) / (E[3] - E[2])


def veranda_ceiling(d):
    """The dining room's ceiling: a white lining under the light roof."""
    return veranda_roof(d) - 0.13


# ---------------------------------------------------------------- the rooms: name, floor, inner faces, ceiling
# `n` is what the game calls the room (web/src/i18n.ts names it in both languages). A room of more than one rectangle has
# more than one row. The ceiling: a height, or "veranda" / "roof" (sloping).
ROOMS = [
    dict(n="Bar", floor="cream", r=(0.3, 4.54, 0.3, 1.32), ceil=2.95),
    dict(n="Bar", floor="cream", r=(0.3, 6.24, 1.32, 9.0), ceil=2.95),
    dict(n="Bar", floor="cream", r=(-0.7, 0.3, 4.5, 9.0), ceil=2.95, nook=True),
    dict(n="Lounge", floor="cream", r=(6.54, 13.54, 1.91, 8.59), ceil=2.85),
    dict(n="Restaurant", floor="marbled", r=(6.54, 13.69, 8.89, 15.43), ceil="veranda"),
    dict(n="Party hall", floor="boards", r=(-0.42, 14.9, 15.68, 26.7), ceil="roof"),
    dict(n="Back passage", floor="quarry", r=(-0.75, 0.55, 9.3, 15.43), ceil=2.5),
    dict(n="Toilet", floor="quarry", r=(0.67, 2.15, 9.3, 10.95), ceil=2.5),
    dict(n="Toilet", floor="quarry", r=(0.67, 2.15, 11.07, 12.7), ceil=2.5),
    dict(n="Café kitchen", floor="quarry", r=(2.27, 6.34, 9.3, 15.43), ceil=2.5),
    dict(n="Café kitchen", floor="quarry", r=(0.67, 2.27, 12.82, 15.43), ceil=2.5),
]


# ---------------------------------------------------------------- the walls
# Each wall is a box on the plan (u0, u1, d0, d1) from `y0` up to `y1`, with holes along its long side: (from, to, bottom,
# top), measured along u for a wall that runs along u, along d for one that runs along d.
class Wall:
    def __init__(self, name, box, y1, holes=(), y0=BASE, outer=False):
        self.name, self.box, self.y0, self.y1, self.holes, self.outer = name, box, y0, y1, list(holes), outer
        u0, u1, d0, d1 = box
        self.along = "u" if u1 - u0 >= d1 - d0 else "d"

    def pieces(self):
        """The wall as boxes round its holes: (u0, u1, d0, d1, y0, y1)."""
        u0, u1, d0, d1 = self.box
        a0, a1 = (u0, u1) if self.along == "u" else (d0, d1)
        cuts = sorted({a0, a1, *[c for h in self.holes for c in h[:2] if a0 < c < a1]})
        out = []
        for a, b in zip(cuts, cuts[1:]):
            mid = (a + b) / 2
            y = self.y0
            spans = []
            for h in sorted(h for h in self.holes if h[0] < mid < h[1]):
                if h[2] > y:
                    spans.append((y, h[2]))
                y = max(y, h[3])
            if self.y1 > y:
                spans.append((y, self.y1))
            for lo, hi in spans:
                out.append(((a, b, d0, d1) if self.along == "u" else (u0, u1, a, b)) + (lo, hi))
        # Pieces side by side of the same height are one.
        joined = []
        for p in out:
            q = joined[-1] if joined else None
            i = 0 if self.along == "u" else 2
            if q and abs(q[i + 1] - p[i]) < 1e-6 and q[4:] == p[4:]:
                joined[-1] = (q[:i] + (q[i], p[i + 1]) + q[i + 2:])
            else:
                joined.append(p)
        return joined


DOOR = FL + 2.05               # an inner door's head
AC, CC, DC = 2.95, 2.85, 2.5   # the ceilings of the bar, the lounge and the back

# Holes of the outside: the same numbers as the fronts in tools/sparrenhof.py.
WALLS = [
    # A: the bar
    Wall("a_front", (0.0, 4.74, 0.0, 0.3), AC, [(1.28, 3.67, 1.06, 2.66)], outer=True),
    Wall("a_porch_side", (4.54, 4.74, 0.3, 1.32), AC, outer=True),
    Wall("a_porch_back", (4.74, 6.34, 1.12, 1.32), AC, [(5.04, 6.04, FL, 2.3)], outer=True),
    Wall("a_pier", (6.34, 6.54, 0.0, 1.61), AC, outer=True),
    Wall("a_side", (0.0, 0.3, 0.3, 4.2), AC, [(0.22, 0.58, 1.0, 2.55), (2.55, 3.45, FL, 2.25)], outer=True),
    Wall("b_flank", (-1.0, 0.3, 4.2, 4.5), AC, outer=True),
    Wall("b_side", (-1.0, -0.7, 4.5, 9.3), AC, [(5.025, 5.975, 1.0, 2.2)], outer=True),
    Wall("a_back", (-0.7, 6.54, 9.0, 9.3), AC, [(-0.62, 0.28, FL, DOOR), (5.15, 5.95, FL, DOOR)]),
    Wall("a_c", (6.24, 6.54, 1.32, 9.0), AC, [(3.2, 5.9, FL, 2.45)]),
    # C: the lounge
    Wall("c_front", (6.54, 13.84, 1.61, 1.91), CC, [(7.3, 9.3, 1.55, 2.85)], outer=True),
    Wall("c_gable", (13.54, 13.84, 1.91, 8.89), CC, [(2.61, 3.61, FL, 2.25), (5.56, 6.86, 1.0, 2.3)], outer=True),
    Wall("c_e", (6.54, 13.54, 8.59, 8.89), CC, [(8.6, 12.2, FL, 2.45)]),
    # D: the back passage, the toilets, the kitchen
    Wall("d_side", (-1.0, -0.75, 9.3, 15.53), DC, [(11.2, 12.2, 1.05, 2.05), (13.9, 14.8, FL, 2.2)], outer=True),
    Wall("d_part", (0.55, 0.67, 9.3, 15.43), DC, [(10.1, 10.85, FL, DOOR), (11.17, 11.92, FL, DOOR)]),
    Wall("d_wc", (0.67, 2.15, 10.95, 11.07), DC),
    Wall("d_wc_end", (0.67, 2.15, 12.7, 12.82), DC),
    Wall("d_kitchen", (2.15, 2.27, 9.3, 12.82), DC),
    Wall("d_e", (6.34, 6.54, 9.3, 15.43), DC, [(10.7, 11.6, FL, DOOR)]),
    # E: the dining room's side on the terrace
    Wall("e_side", (13.69, 13.84, 8.89, 15.43), 2.55, [(9.49, 11.69, FL, 2.3), (12.39, 14.59, FL, 2.3)], outer=True),
    # F: the hall
    Wall("f_front", (-0.67, 15.15, 15.43, 15.68), 2.75, [(-0.35, 0.55, FL, DOOR), (3.2, 4.1, FL, DOOR), (8.0, 9.2, 1.05, 2.3),
                                                         (9.4, 11.2, FL, 2.3), (11.4, 12.6, 1.05, 2.3)]),
    Wall("f_side", (14.9, 15.15, 15.68, 26.95), 2.4, [(17.53, 19.33, FL, 2.3), (20.23, 21.63, 1.0, 2.2), (22.53, 24.33, FL, 2.3), (25.03, 26.03, 1.0, 2.0)], outer=True),
    Wall("f_other", (-0.67, -0.42, 15.68, 26.95), 2.4, outer=True),
    Wall("f_back", (-0.42, 14.9, 26.7, 26.95), 2.4, [(7.55, 9.15, FL, 2.15)], outer=True),
]
BY_NAME = {w.name: w for w in WALLS}


def over():
    """What closes the rooms above their ceilings: boxes (u0, u1, d0, d1, y0, y1), up to the roofs' own blocks."""
    out = [(*A, AC, 3.9), (4.54, 6.54, 0.0, 1.32, 2.75, AC), (*B, AC, 3.9), (*C, CC, 3.15), (*D, DC, 2.83)]
    for k in range(4):         # the veranda's roof falls to the back: four strips, each at its own height
        a, b = E[2] + (E[3] - E[2]) * k / 4, E[2] + (E[3] - E[2]) * (k + 1) / 4
        top = veranda_roof((a + b) / 2)
        out.append((E[0], E[1], a, b, top - 0.13, top))
    # The hall's roof in strips more than a step apart, so nobody walks up it, with its gable walls under them.
    strips = []
    n0, n1 = 5, 6
    for k in range(n0):
        strips.append((F[2] + (F_RD - F[2]) * k / n0, F[2] + (F_RD - F[2]) * (k + 1) / n0))
    for k in range(n1):
        strips.append((F_RD + (F[3] - F_RD) * k / n1, F_RD + (F[3] - F_RD) * (k + 1) / n1))
    for a, b in strips:
        y = hall_roof((a + b) / 2)
        out.append((F[0], F[1], a, b, y - 0.08, y + 0.16))
        for u0, u1 in ((-0.67, -0.42), (14.9, 15.15)):
            if y - 0.08 > 2.4:
                out.append((u0, u1, a, b, 2.4, y - 0.08))
    return out


# ---------------------------------------------------------------- the doors
# id (`spar-` and a short name: shared/sparrenhof.mjs), what the game calls it, and its leaves: hinge (u, d), latch (u, d),
# the way it swings (+1 / -1), glass or not, its colours. `out`: which side of the leaf is outside (the sign of the leaf's
# own normal), for an outside door. `both`: swings either way.
WHITE, BLACK, ANTHRACITE, OAK, GREY = "#ecebe6", "#1d1e20", "#2b2d30", "#a9835a", "#7b8790"


# Which way out is, by wall: (u, d).
OUT = {"a_porch_back": (0, -1), "a_side": (-1, 0), "c_gable": (1, 0), "e_side": (1, 0), "f_side": (1, 0), "f_back": (0, 1), "d_side": (-1, 0)}


def leaf(a, b, swing, glass=False, color=WHITE, color_out=None, handle=True, thick=0.05):
    return dict(a=a, b=b, swing=swing, glass=glass, color=color, color_out=color_out, handle=handle, thick=thick)


DOORS = [
    dict(id="spar-front", name="front door", y=(FL, 2.3), wall="a_porch_back", open=True,
         leaves=[leaf((6.04, 1.2), (5.04, 1.2), 1, True, ANTHRACITE, ANTHRACITE)]),
    dict(id="spar-side", name="side door", y=(FL, 2.25), wall="a_side",
         leaves=[leaf((0.13, 2.55), (0.13, 3.45), 1, True, ANTHRACITE, ANTHRACITE)]),
    dict(id="spar-lounge", name="door to the terrace", y=(FL, 2.25), wall="c_gable",
         leaves=[leaf((13.71, 3.61), (13.71, 2.61), 1, True, ANTHRACITE, ANTHRACITE)]),
    dict(id="spar-ter1", name="door to the terrace", y=(FL, 2.3), wall="e_side",
         leaves=[leaf((13.74, 9.49), (13.74, 10.59), -1, True, ANTHRACITE, ANTHRACITE), leaf((13.74, 11.69), (13.74, 10.59), 1, True, ANTHRACITE, ANTHRACITE)]),
    dict(id="spar-ter2", name="door to the terrace", y=(FL, 2.3), wall="e_side",
         leaves=[leaf((13.74, 12.39), (13.74, 13.49), -1, True, ANTHRACITE, ANTHRACITE), leaf((13.74, 14.59), (13.74, 13.49), 1, True, ANTHRACITE, ANTHRACITE)]),
    dict(id="spar-hall1", name="hall door", y=(FL, 2.3), wall="f_side",
         leaves=[leaf((15.03, 17.53), (15.03, 18.43), -1, True, ANTHRACITE, ANTHRACITE), leaf((15.03, 19.33), (15.03, 18.43), 1, True, ANTHRACITE, ANTHRACITE)]),
    dict(id="spar-hall2", name="hall door", y=(FL, 2.3), wall="f_side",
         leaves=[leaf((15.03, 22.53), (15.03, 23.43), -1, True, ANTHRACITE, ANTHRACITE), leaf((15.03, 24.33), (15.03, 23.43), 1, True, ANTHRACITE, ANTHRACITE)]),
    dict(id="spar-back", name="back door", y=(FL, 2.15), wall="f_back",
         leaves=[leaf((7.55, 26.85), (8.35, 26.85), 1, False, "#dedcd5", "#4a4d50"), leaf((9.15, 26.85), (8.35, 26.85), -1, False, "#dedcd5", "#4a4d50")]),
    dict(id="spar-yard", name="door to the yard", y=(FL, 2.2), wall="d_side",
         leaves=[leaf((-0.9, 14.8), (-0.9, 13.9), -1, False, WHITE, "#e9e7e2")]),
    # inside
    dict(id="spar-passage", name="door to the back passage", y=(FL, DOOR), wall="a_back", leaves=[leaf((-0.62, 9.15), (0.28, 9.15), -1)]),
    dict(id="spar-service", name="door to the café kitchen", y=(FL, DOOR), wall="a_back", both=True, leaves=[leaf((5.95, 9.15), (5.15, 9.15), 1, handle=False)]),
    dict(id="spar-kitchen", name="door to the café kitchen", y=(FL, DOOR), wall="d_e", both=True, leaves=[leaf((6.44, 10.7), (6.44, 11.6), 1, handle=False)]),
    dict(id="spar-catering", name="door to the café kitchen", y=(FL, DOOR), wall="f_front", both=True, leaves=[leaf((3.2, 15.555), (4.1, 15.555), 1, handle=False)]),
    dict(id="spar-toilet1", name="toilet door", y=(FL, DOOR), wall="d_part", leaves=[leaf((0.61, 10.85), (0.61, 10.1), 1)]),
    dict(id="spar-toilet2", name="toilet door", y=(FL, DOOR), wall="d_part", leaves=[leaf((0.61, 11.17), (0.61, 11.92), -1)]),
    dict(id="spar-stage", name="door to the party hall", y=(FL, DOOR), wall="f_front", leaves=[leaf((0.55, 15.555), (-0.35, 15.555), 1)]),
    dict(id="spar-party", name="door to the party hall", y=(FL, 2.3), wall="f_front", open=True,
         leaves=[leaf((9.4, 15.555), (10.3, 15.555), 1, True, WHITE), leaf((11.2, 15.555), (10.3, 15.555), -1, True, WHITE)]),
]

# ---------------------------------------------------------------- the panes: breakable, each a thin sheet in its hole
# (u0, u1, d0, d1, y0, y1). `inner`: between two rooms.
PANES = [
    (1.28, 1.86, 0.14, 0.16, 1.06, 2.66), (1.86, 3.09, 0.14, 0.16, 1.06, 2.66), (3.09, 3.67, 0.14, 0.16, 1.06, 2.66),   # the display window
    (0.14, 0.16, 0.22, 0.58, 1.0, 2.55),
    (-0.86, -0.84, 5.025, 5.5, 1.0, 2.2), (-0.86, -0.84, 5.5, 5.975, 1.0, 2.2),
    (7.3, 8.3, 1.75, 1.77, 1.55, 2.85), (8.3, 9.3, 1.75, 1.77, 1.55, 2.85),
    (13.68, 13.7, 5.56, 6.21, 1.0, 2.3), (13.68, 13.7, 6.21, 6.86, 1.0, 2.3),
    (-0.86, -0.84, 11.2, 11.7, 1.05, 2.05), (-0.86, -0.84, 11.7, 12.2, 1.05, 2.05),
    (14.99, 15.01, 20.23, 20.93, 1.0, 2.2), (14.99, 15.01, 20.93, 21.63, 1.0, 2.2), (14.99, 15.01, 25.03, 26.03, 1.0, 2.0),
    (8.0, 9.2, 15.545, 15.565, 1.05, 2.3), (11.4, 12.6, 15.545, 15.565, 1.05, 2.3),
]

# ---------------------------------------------------------------- what stands in the rooms
# Every thing by its kind, its middle and its turn in quarters or degrees (0: its front to -d, the street). The kinds are
# drawn in tools/sparrenhof_things.py; what you walk into is here: `solid` boxes (half width along its own u, half depth,
# bottom and top over the floor), turned with it.
BAR_TOP = 1.1
THINGS = []


def thing(kind, u, d, turn=0, solid=None, y=0.0, **more):
    THINGS.append(dict(kind=kind, u=u, d=d, turn=turn, y=y, solid=solid or [], **more))


# The bar room: two tables at the window, a high table, the counter with its stools, the hearth in the nook.
for u in (1.55, 3.4):
    thing("table_small", u, 1.12, solid=[(0.8, 0.36, 0, 0.75)])
    thing("chair", u - 0.6, 1.12, 90)
    thing("chair", u + 0.6, 1.12, -90)
thing("high_table", 2.0, 4.35, solid=[(0.36, 0.36, 0, 1.1)])
for turn in (35, 160, 275):
    thing("stool", 2.0, 4.35, turn, out=0.62)
COUNTER = dict(u0=1.5, u1=6.24, d0=6.95, d1=7.55, back=8.25, wide=0.6)
thing("counter", 0, 0, solid=[])
for u in (2.55, 3.35, 4.15, 4.95, 5.7):
    thing("stool", u, 6.52, 180)
thing("back_bar", 3.6, 8.775, 180, solid=[(1.35, 0.225, 0, 0.95), (1.35, 0.13, 1.25, 2.2)])
thing("hearth", -0.7, 7.05, 90, solid=[(0.72, 0.2, 0, 1.15)])
thing("armchair", 0.35, 5.35, 115, solid=[(0.38, 0.38, 0, 0.78)])
thing("floor_vase", 0.62, 0.62, 0, solid=[(0.17, 0.17, 0, 0.6)])
thing("coat_stand", 4.2, 1.95, 0, solid=[(0.12, 0.12, 0, 1.75)])

# The lounge: a leather bench under the window with three tables, a high table, table football, the dart corner, a screen.
thing("bench", 9.6, 2.18, 180, solid=[(2.65, 0.27, 0, 0.46), (2.65, 0.07, 0.46, 0.95)], long=5.3)
for u in (7.7, 9.6, 11.5):
    thing("table_square", u, 2.92, solid=[(0.33, 0.33, 0, 0.75)])
    thing("chair", u, 3.55, 0, solid=[(0.23, 0.24, 0, 0.88)])
thing("high_table_long", 9.4, 5.55, 0, solid=[(0.75, 0.33, 0, 1.08)])
for u in (9.02, 9.78):
    thing("high_chair", u, 5.02, 180, solid=[(0.2, 0.2, 0, 1.05)])
    thing("high_chair", u, 6.08, 0, solid=[(0.2, 0.2, 0, 1.05)])
thing("football_table", 12.0, 5.7, 90, solid=[(0.72, 0.39, 0, 0.92)])
thing("dartboard", 6.54, 7.45, 90)
thing("screen", 13.54, 4.6, -90)
thing("wall_lamp", 13.54, 3.92, -90, y=1.75)
thing("wall_lamp", 13.54, 5.3, -90, y=1.75)
thing("floor_vase", 13.2, 8.25, 0, solid=[(0.17, 0.17, 0, 0.6)])

# The dining room: tables with their chairs pushed in, a way through the middle and to each door.
for u, d, seats in ((8.45, 12.2, 6), (8.45, 14.36, 6)):
    thing("table_long", u, d, solid=[(0.9, 0.82, 0, 0.75)], seats=seats)
    for k in (-0.6, 0.0, 0.6):
        thing("chair", u + k, d - 0.6, 180)
        thing("chair", u + k, d + 0.6, 0)
for u, d in ((12.0, 12.05), (7.95, 9.72)):
    thing("table_dining", u, d, solid=[(0.6, 0.8, 0, 0.75)])
    for k in (-0.3, 0.3):
        thing("chair", u + k, d - 0.58, 180)
        thing("chair", u + k, d + 0.58, 0)
for u, d in ((12.55, 9.35), (12.55, 14.88)):
    thing("table_square", u, d, solid=[(0.78, 0.33, 0, 0.75)])
    thing("chair", u - 0.55, d, 90)
    thing("chair", u + 0.55, d, -90)
thing("sideboard", 6.54, 13.9, 90, solid=[(0.7, 0.22, 0, 0.9)])

# The party hall: a low stage at the end with the band's things, four round tables, the buffet, room to dance.
STAGE = (-0.42, 2.15, 18.2, 24.4, 0.3)
thing("stage", 0, 0, solid=[])
thing("drums", 0.55, 21.3, 90, y=0.3, solid=[(0.75, 0.55, 0, 0.95)])
thing("speaker", 1.75, 18.6, 90, y=0.3, solid=[(0.2, 0.2, 0, 1.35)])
thing("speaker", 1.75, 24.0, 90, y=0.3, solid=[(0.2, 0.2, 0, 1.35)])
thing("amp", 0.1, 19.4, 90, y=0.3, solid=[(0.33, 0.16, 0, 0.55)])
thing("guitar", 0.35, 19.95, 90, y=0.3)
thing("keyboard", 0.75, 23.1, 90, y=0.3, solid=[(0.6, 0.18, 0, 0.85)])
thing("microphone", 1.7, 21.3, 90, y=0.3)
for u, d in ((11.6, 20.9), (7.7, 18.75), (11.6, 24.6), (5.4, 24.9)):
    thing("table_round", u, d, solid=[(0.75, 0.75, 0, 0.75)])
    for k in range(6):
        thing("chair_white", u, d, k * 60 + 15, out=0.92)
thing("buffet", 5.75, 16.1, 180, solid=[(1.15, 0.36, 0, 0.78)])
thing("tree", 13.85, 25.75, 0, solid=[(0.45, 0.45, 0, 2.2)], season="christmas")

# The passage and the toilets.
thing("coat_rack", -0.75, 13.05, 90)
for d, wall in ((10.2, 9.3), (11.85, 12.7)):
    thing("wc", 2.15, d, -90, solid=[(0.2, 0.34, 0, 0.42)])
    thing("basin", 1.05, wall, 180 if wall < d else 0, solid=[(0.2, 0.16, 0.55, 0.85)])

# The kitchen: the cooking line under its hood, a work table, the sinks, the fridges.
thing("range", 2.27, 11.3, 90, solid=[(1.38, 0.4, 0, 0.92)])
thing("work_table", 4.35, 12.35, 90, solid=[(1.1, 0.38, 0, 0.92)])
thing("sink_line", 6.34, 13.5, -90, solid=[(1.6, 0.35, 0, 0.92)])
thing("fridges", 1.35, 15.43, 0, solid=[(0.62, 0.38, 0, 2.0)])
thing("shelf_line", 3.6, 9.3, 180, solid=[(1.33, 0.3, 0, 0.92)])

# Who is there (tools/cafe_people.py): the seats taken (u, d, the seat's turn and height over the floor) and who stands at
# work (u, d, turn). Two at the window, one at the bar, two in the lounge, five at table; one behind the bar, one cooking.
CHAIR, STOOL = 0.485, 0.83
GUESTS = [
    (0.95, 1.12, 90, CHAIR), (2.15, 1.12, -90, CHAIR),
    (4.15, 6.5, 180, STOOL),
    (9.35, 2.16, 180, 0.46), (9.6, 3.55, 0, CHAIR),
    (7.85, 11.6, 180, CHAIR), (7.85, 12.8, 0, CHAIR), (9.05, 12.8, 0, CHAIR),
    (11.7, 11.47, 180, CHAIR), (11.7, 12.63, 0, CHAIR),
]
STAFF = [(3.3, 7.98, 0, 0), (3.5, 11.6, -90, 1)]  # the last: 1 for a cook, in white
# The children at two of the tables, with their parents.
KIDS = [(9.05, 11.6, 180, CHAIR), (12.3, 11.47, 180, CHAIR), (12.3, 12.63, 0, CHAIR)]

# A party in the hall (web/shared/partyGuests.mjs): who comes to dance when somebody pulls the switch, everyone but whoever sits
# at the bar. `seat`: which of GUESTS, then of KIDS; `start`: s into the party that they get up; `side`: where they stand
# then, on the free side of their chair; `way`: round the tables and through the hall's double door; `at`: their place, in
# one of three loose rings (RINGS: the middles, which they face); `pace`: m/s. web/shared/partyGuests.test.mjs walks them
# all: clear of the furniture and of each other, whenever the party starts or stops.
RINGS = [(4.3, 18.9), (4.45, 22.2), (8.6, 22.3)]
DANCERS = [
    dict(seat=5, start=5.9, pace=1.2, ring=0, side=(7.2, 11.6), at=(3.96, 17.96),
         way=[(7.3, 10.9), (9.2, 10.84), (9.9, 11.1), (10.1, 13), (10.1, 15.55), (9.75, 16.35), (8.6, 16.8), (7, 16.95), (5.6, 17.67)]),
    dict(seat=6, start=8.7, pace=1.15, ring=0, side=(7.2, 12.8), at=(5.14, 18.51),
         way=[(7.2, 11.66), (7.35, 11.04), (9.2, 10.98), (10.26, 11.1), (10.46, 13), (10.46, 15.55), (10.11, 16.35), (8.6, 17.16), (7, 17.31), (5.9, 17.86)]),
    dict(seat=7, start=7.1, pace=1.2, ring=0, side=(9.7, 12.8), at=(3.31, 19.26),
         way=[(10.2, 13.8), (10.35, 15.55), (10, 16.35), (8.6, 17.05), (7, 17.2), (5.5, 17.72)]),
    dict(seat=10, start=3.4, pace=1.45, ring=0, side=(9.7, 11.6), at=(4.61, 19.75),
         way=[(10.08, 12.8), (10.18, 15.55), (9.83, 16.35), (8.6, 16.88), (7, 17.03), (5.6, 17.95)]),
    dict(seat=8, start=4.5, pace=1.25, ring=1, side=(11.06, 11.47), at=(3.45, 21.84),
         way=[(10.8, 12.6), (10.5, 15.55), (10.4, 16.4), (10.1, 18), (9.45, 19.78), (8.1, 20.83), (6, 21.28)]),
    dict(seat=9, start=11.2, pace=1.15, ring=1, side=(11.06, 12.63), at=(4.77, 21.31),
         way=[(10.55, 13.7), (10.25, 15.55), (10.15, 16.4), (9.85, 18), (9.45, 19.68), (8.1, 20.73), (6.1, 20.98)]),
    dict(seat=11, start=2, pace=1.5, ring=1, side=(12.94, 11.47), at=(4.14, 23.06),
         way=[(12.95, 13.14), (12.2, 13.64), (10.9, 14.2), (10.4, 15.55), (10.3, 16.4), (10, 18), (9.45, 19.74), (8.1, 20.79), (6.2, 21.44)]),
    dict(seat=12, start=7.6, pace=1.45, ring=1, side=(12.94, 12.63), at=(5.28, 22.5),
         way=[(12.8, 13.23), (12, 13.58), (10.62, 14.3), (10.12, 15.55), (10.02, 16.4), (9.72, 18), (9.45, 19.63), (8.1, 20.68), (6.2, 21.23)]),
    dict(seat=3, start=11.9, pace=1.2, ring=2, side=(8.72, 2.68), at=(7.64, 21.95),
         way=[(8.72, 3.46), (9.3, 4.24), (10.44, 4.45), (10.69, 6), (10.89, 8.75), (10.35, 10.3), (10.25, 13), (10.2, 15.55), (10.1, 16.4), (9.8, 18), (9.5, 19.96)]),
    dict(seat=4, start=14, pace=1.15, ring=2, side=(10.2, 3.55), at=(8.92, 21.42),
         way=[(10.6, 4.45), (10.82, 6), (11.02, 8.75), (10.57, 10.3), (10.47, 13), (10.42, 15.55), (10.32, 16.4), (10.02, 18), (9.72, 20)]),
    dict(seat=0, start=2.3, pace=1.3, ring=2, side=(0.95, 1.75), at=(8.24, 23.3),
         way=[(1.4, 2.71), (3, 3.21), (5.2, 4.01), (7.2, 4.29), (9.3, 4.31), (10.51, 4.5), (10.76, 6), (10.96, 8.75), (10.47, 10.3), (10.37, 13), (10.32, 15.55), (10.22, 16.4), (9.92, 18), (9.62, 20)]),
    dict(seat=1, start=4, pace=1.3, ring=2, side=(2.15, 1.75), at=(9.5, 22.63),
         way=[(2.9, 2.98), (5.2, 4.08), (7.2, 4.36), (9.3, 4.38), (10.62, 4.5), (10.87, 6), (11.07, 8.75), (10.65, 10.3), (10.55, 13), (10.5, 15.55), (10.4, 16.4), (10.1, 18), (9.9, 20.4)]),
]
# Where one dances: the hall's open floor, before the stage and between the round tables.
FLOOR = [(2.35, 16.7), (14.3, 16.7), (14.3, 26.2), (2.35, 26.2)]


def solids():
    """What you walk into of the furniture: outlines in (u, d), heights above the origin's ground."""
    import math
    out = []
    for t in THINGS:
        a = math.radians(t["turn"])
        c, s = math.cos(a), math.sin(a)
        for w, h, y0, y1 in t["solid"]:
            # A thing hung or stood against a wall (its middle on the wall's face) reaches from the wall into the room.
            off = h if t["kind"] in AGAINST else 0.0
            ring = []
            for x, z in ((-w, -h - off), (w, -h - off), (w, h - off), (-w, h - off)):
                ring.append((t["u"] + x * c - z * s, t["d"] + x * s + z * c))
            out.append((ring, FL + t["y"] + y0, FL + t["y"] + y1))
    k = COUNTER
    out.append((rect(k["u0"], k["u1"], k["d0"], k["d1"]), FL, FL + BAR_TOP))
    out.append((rect(k["u0"], k["u0"] + k["wide"], k["d1"], k["back"]), FL, FL + BAR_TOP))
    out.append((rect(*STAGE[:4]), FL, FL + STAGE[4]))
    out.append((rect(10.3, 10.5, 8.6, 8.88), FL, 2.45))       # the post in the lounge's wide opening
    return out


# Things whose `u, d` is the point on the wall they stand against; their front looks into the room.
AGAINST = {"hearth", "dartboard", "screen", "wall_lamp", "coat_rack", "wc", "basin", "range", "sink_line", "fridges", "shelf_line", "sideboard"}
