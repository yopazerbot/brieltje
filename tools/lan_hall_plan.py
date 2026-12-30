"""The hall "Veerleheem" behind the school, on the plan: ONE table of its walls, doors, windows, bar, stage and rows of tables, with a
LAN party in it (Yoshi, 26 Dec 2026: "Veerleheem is here next to the school. can we make a lanparty happen there?").

Where it is: the long low building across the paved court from the school's long block, at the end of the lane between that block and
the chip shop (Yoshi, 30 Dec 2026, on the game's own map: "Veerleheem is where it is marked in red"). Until that day it stood in the
school's block itself, because the white board with its name hangs on that block's end at the street (tools/school_block.py).

The outside follows the real one as far as it can be seen from the street and from the air: a long part under a low roof with a ridge,
and against its first half, on the court, a lower wing under a roof that leans on it, with a wide white door at the street's end. The
inside is OUR OWN DESIGN: no picture and no plan of it is published. Somebody may measure the real one some day: change the numbers
here, run the tools in the order below, and the blocks, the doors, the outside's openings, the furniture, the seats and the people move
with them.

Read by all its tools:
- tools/lan_hall.py writes the blocks for walking, the doors and the panes into web/shared/lan_hall.json (the page and the server
  read it), and every place at the tables into web/src/data/lan_hall_places.json (the page only);
- tools/sparrenhof_ground.py --cafe lan_hall cuts the ground out from under the floor;
- tools/lan_hall_outside.py makes the outside, with these openings in it (web/public/models/lan_hall.glb; its light after a change:
  tools/bake);
- tools/lan_hall_rooms.py puts together what there is to see; tools/sparrenhof_inside.py and tools/sparrenhof_pack.py
  (`--cafe lan_hall`) light and pack it;
- tools/toy_seats.py takes the free places, the stools and the watchers' chairs as seats.

Axes: u from the court (0) across to the gardens, d into the building from its end at the street, metres; y above the ground at
ORIGIN, `FL` the floor. Standard library only.

    d  0      3.53                    16.24                                     31.9  35    37.2
    u 0 +------------------------------+
        | entrance | toilets|st.|kitch.|
        +-----+----==-------=---==-----+-----------------------------------------+-----+-----+
              |   bar, high tables      four rows of tables, chairs to watch from |stage|shut |
        12.95 +-------------------------------------------------------------------+-----+-----+

The rows leave room as a real evening needs it: 1.2 m and more between the backs of a row's chairs and the table behind them, an
aisle of 1.25 m down the middle, a free way along the stage to the second door on the court, and nothing before either door.
"""
import math
import random

CORNER = (497.37, -803.02)                     # the wing's corner at the street's end, on the court
_v = (0.24301, -0.97002)
_l = math.hypot(*_v)
DVEC = (_v[0] / _l, _v[1] / _l)                # into the building
UVEC = (-DVEC[1], DVEC[0])                     # across, from the court to the gardens


def P(u, d):
    """The game point (x, z) at u across and d in from the street's end."""
    return (CORNER[0] + UVEC[0] * u + DVEC[0] * d, CORNER[1] + UVEC[1] * u + DVEC[1] * d)


ORIGIN = (507.42, -817.20)                     # its model and these heights stand on this spot: nearly the highest ground under it

FL = 0.12                                      # the floor: 21 cm over the court before the front door, 4 cm at the second one
BASE = -1.0                                    # how far down the floors and the walls reach (the gardens' far corner lies 66 cm lower)
WING = 6.28                                    # the wing's width, from the court to the long part's wall
WING_END = 16.24                               # and its length
NOOK = 3.53                                    # the long part begins so far behind the wing's front
LONG = 4.55                                    # past the wing, the long part's own wall on the court
W, END = 12.95, 37.20                          # the gardens' wall, the far end
OUTER, INNER, MID = 0.30, 0.15, 0.30           # the walls: outside, inside, and the one between the wing and the long part
OUTLINE = [(0.0, 0.0), (WING, 0.0), (WING, NOOK), (W, NOOK), (W, END), (LONG, END), (LONG, WING_END), (0.0, WING_END)]
TC = FL + 3.30                                 # the hall's ceiling
LOW = FL + 2.60                                # the wing's
DOOR = FL + 2.05                               # an inner door's head
EAVES, WING_EAVES = 3.50, 3.18                 # how high the walls go under the two roofs, on their low sides


def rect(u0, u1, d0, d1):
    return [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]


# ================================================================ THE TABLE: change the hall here
# ---- what divides it, along d
ENTRY_END = 6.20                               # the entrance ends here (its back wall, the toilets behind it: a closed block)
STORE = (10.95, 12.70)                         # the store, between the toilets and the kitchen
KITCHEN = 12.85                                # the kitchen, from here to the wing's end
ARCH = 31.90                                   # the wall with the stage's opening in it
BACK = 35.00                                   # the wall behind the stage; what is behind that stays shut

# ---- the openings outside: along their wall, foot and head over the ground at ORIGIN
FRONT_DOOR, FRONT_HEAD = (0.85, 2.65), FL + 2.20                       # the way in on the court, two leaves
ENTRY_WINDOW = (4.20, 5.50, 0.95, FRONT_HEAD)
KITCHEN_WINDOW = (13.10, 14.60, 1.95, 2.55)
LONG_WINDOWS = [(m - 1.0, m + 1.0, 0.95, 2.55) for m in (19.75, 22.35, 24.95, 27.55)]                  # on the court, between the rows
YARD_DOOR, YARD_HEAD = (29.65, 30.75), FL + 2.12                       # the second door, by the stage; it opens outwards
GARDEN_WINDOWS = [(m - 0.8, m + 0.8, 1.95, 2.85) for m in (7.0, 10.9, 14.8, 18.7, 22.6, 26.5)]         # high up: nobody looks into a garden
# Of the closed rooms, only drawn outside (tools/lan_hall_outside.py): the toilets' panes, the store's slatted door.
SHUT_WINDOWS = [(7.20, 8.30, 1.25, 2.55), (9.30, 10.70, 1.95, 2.55)]
SLAT_DOOR = (11.10, 12.40, FL, FRONT_HEAD)

# ---- the doors and ways inside, all but the stage's in the wall between the wing and the long part; along it
HALL_DOOR, STORE_DOOR, HATCH, KITCHEN_DOOR = (4.05, 5.65), (11.40, 12.25), (13.00, 14.30), (14.85, 15.70)
HATCH_Y = (FL + 1.05, FL + 2.05)
STAGE_OPEN, STAGE_HEAD = (5.65, 11.85), FL + 3.05
WC_DOOR = 1.40                                 # the toilets' door (it stays shut) in the entrance's back wall, along u

# ---- the stage, the bar, the rows
MIDDLE = (LONG + W) / 2                        # of the long part: the aisle, the stage, the big screen
STAGE = dict(u0=LONG + OUTER, u1=W - OUTER, d0=31.30, h=0.40)           # all across, from d0 to BACK, so high
STEPS = dict(u0=10.60, u1=11.70, d0=30.95, h=0.20)
SCREEN = dict(u=MIDDLE, d=34.42, w=4.0, h=2.25, y=0.70)                 # the big screen: its middle, size, its foot over the floor
BAR = dict(u0=8.18, u1=8.78, d0=6.70, d1=10.20, top=1.10)
BACK_BAR = dict(d0=6.75, d1=10.15, deep=0.55, top=0.86)                 # against the wall behind it
ROWS = (18.45, 21.05, 23.65, 26.25)            # the middle of each row's tables, along d
TABLE = dict(long=1.60, deep=0.75, h=0.74)
TABLES = (4.925, 6.525, 9.375, 10.975)         # where each of a row's four begins, along u: two, the aisle, two
CHAIR = 0.72                                   # a chair's middle, so far before its table's
WATCH = dict(d=(28.35, 29.20), u=(5.35, 5.92, 6.49, 7.06, 7.63, 9.87, 10.44, 11.01, 11.58, 12.15))      # chairs for who comes to look at the games
RACK = (W - OUTER, 27.50)                      # the switches: on the gardens' wall
VISIT = ((11.80, 11.40), (11.80, 14.60))       # two tables for who comes for a drink: their middles
# ================================================================

ROOMS = [
    dict(n="Village hall", floor="hall", r=(WING, W - OUTER, NOOK + OUTER, WING_END), ceil=TC),                  # with the bar
    dict(n="Village hall", floor="hall", r=(LONG + OUTER, W - OUTER, WING_END, ARCH), ceil=TC),                  # with the rows
    dict(n="Stage", floor="stage", r=(LONG + OUTER, W - OUTER, ARCH + 0.2, BACK), ceil=TC),
    dict(n="Hall entrance", floor="entrance", r=(OUTER, WING - MID, OUTER, ENTRY_END), ceil=LOW),
    dict(n="Hall kitchen", floor="kitchen", r=(OUTER, WING - MID, KITCHEN, WING_END - OUTER), ceil=LOW),
    dict(n="Hall store", floor="store", r=(OUTER, WING - MID, *STORE), ceil=LOW),
]
INSIDE = [(0.0, WING, 0.0, WING_END), (WING, W, NOOK, WING_END), (LONG, W, WING_END, END)]


class Wall:
    """A box on the plan (u0, u1, d0, d1) from `y0` up to `y1`, with holes along its long side: (from, to, bottom, top), measured
    along u for a wall that runs along u, along d for one that runs along d. `outer`: one side is out of doors."""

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
            mid, y, spans = (a + b) / 2, self.y0, []
            for h in sorted(h for h in self.holes if h[0] < mid < h[1]):
                if h[2] > y:
                    spans.append((y, h[2]))
                y = max(y, h[3])
            if self.y1 > y:
                spans.append((y, self.y1))
            for lo, hi in spans:
                out.append(((a, b, d0, d1) if self.along == "u" else (u0, u1, a, b)) + (lo, hi))
        return out


_in0, _in1 = OUTER, WING - MID                                             # the wing's rooms, across
WALLS = [
    Wall("street", (0.0, WING, 0.0, OUTER), WING_EAVES, outer=True),
    Wall("court", (0.0, OUTER, OUTER, WING_END), WING_EAVES, [(*FRONT_DOOR, FL, FRONT_HEAD), ENTRY_WINDOW, KITCHEN_WINDOW], outer=True),
    Wall("wing_end", (OUTER, WING - MID, WING_END - OUTER, WING_END), WING_EAVES, outer=True),
    Wall("mid", (WING - MID, WING, OUTER, WING_END), EAVES, [(*HALL_DOOR, FL, FL + 2.10), (*STORE_DOOR, FL, DOOR), (*HATCH, *HATCH_Y), (*KITCHEN_DOOR, FL, DOOR)]),
    Wall("nook", (WING, W, NOOK, NOOK + OUTER), EAVES, outer=True),
    Wall("garden", (W - OUTER, W, NOOK + OUTER, BACK), EAVES, GARDEN_WINDOWS, outer=True),
    Wall("long", (LONG, LONG + OUTER, WING_END, BACK), EAVES, [*LONG_WINDOWS, (*YARD_DOOR, FL, YARD_HEAD)], outer=True),
    Wall("entry_end", (_in0, _in1, ENTRY_END, ENTRY_END + INNER), LOW),
    Wall("store_front", (_in0, _in1, STORE[0] - INNER, STORE[0]), LOW),
    Wall("store_back", (_in0, _in1, STORE[1], KITCHEN), LOW),
    Wall("arch", (LONG + OUTER, W - OUTER, ARCH, ARCH + 0.2), TC, [(*STAGE_OPEN, FL + STAGE["h"], STAGE_HEAD)]),
    Wall("back", (LONG + OUTER, W - OUTER, BACK, BACK + INNER), TC),
]
BY_NAME = {w.name: w for w in WALLS}

# ---------------------------------------------------------------- out of doors (tools/lan_hall_outside.py draws it all, tools/lan_hall.py makes blocks of it)
# The roofs: the long part's ridge, how high, and its two slopes' feet; the wing's roof leans on the long part's from the court up.
ROOF = dict(ridge=4.75, foot=3.52, out=0.30, wing_foot=3.22, wing_out=0.35)
ROOF["slope"] = (ROOF["ridge"] - ROOF["foot"]) / (W + ROOF["out"] - MIDDLE)
ROOF["wing_head"] = ROOF["ridge"] - ROOF["slope"] * (MIDDLE - WING)
FASCIA = dict(y0=2.93, y1=3.25, out=0.35)                                 # the broad white board under the wing's roof on the court, so far out
DOORSTEP = dict(u0=-1.25, d0=0.55, d1=2.95, top=0.02)                     # a slab of blue stone before the front door, half way up
YARD_STEP = dict(u0=LONG - 1.35, d0=29.35, d1=31.05, top=0.115)           # and one before the second door, level with the floor
FLUE = dict(u=3.10, d=14.40, r=0.09, top=4.60)                            # the kitchen's, on the wing
CHIMNEY = dict(u=7.60, d=20.40, half=0.24, top=5.40)                      # further back, on the long part
# Only drawn (tools/lan_hall_outside.py): white panels between piers of brick in the end at the street, (from, to) along u; the lamp beside
# the front door; the name over that door, along d; where the rain comes down.
PANELS = [(0.55, 1.00), (1.35, 1.80), (2.15, 2.60)]
LAMP = dict(d=0.46, y=2.02)
NAME = (2.75, 0.75)                            # its left first, as one reads it from the court
PIPES = dict(court=3.86, long=36.75, garden=(4.0, 36.75))
# What stands on the court: two tubs beside the front door, tables with their benches along the long part, a stand for bicycles.
TUBS = [(-0.42, 0.28, 0.24), (-0.42, 3.22, 0.24)]                         # (u, d), half as wide
PICNIC = [(1.75, 22.35), (1.75, 25.55)]                                   # their middles; long along d
BIKES = dict(u=0.95, d0=16.95, n=5, step=0.62)                            # hoops in the corner on the red paving
RED = (0.0, LONG, WING_END, 20.40)                                        # the red paving in the corner
# Where lights hang at Christmas (tools/christmas_lights.mjs), from and to, (u, d, how high): under the white board over the front door, and
# under the long part's gutter on the court.
_AT, _HIGH = LONG - ROOF["out"] - 0.16, round(ROOF["ridge"] - ROOF["slope"] * (MIDDLE - LONG + ROOF["out"]) - 0.20, 3)
FESTIVE = [[(-FASCIA["out"] - 0.05, -0.20, FASCIA["y0"] - 0.05), (-FASCIA["out"] - 0.05, WING_END + 0.20, FASCIA["y0"] - 0.05)],
           [(_AT, WING_END + 0.40, _HIGH), (_AT, END + 0.20, _HIGH)]]


def rings():
    """The rest of the building and its two steps as blocks: (outline in (u, d), bottom, top, what it is of)."""
    s, y = DOORSTEP, YARD_STEP
    return [(rect(0.0, WING, 0.0, WING_END), LOW, WING_EAVES, None),              # over the wing's ceilings
            (rect(WING, W, NOOK, WING_END), TC, EAVES, None), (rect(LONG, W, WING_END, END), TC, EAVES, None),
            (rect(_in0, _in1, ENTRY_END + INNER, STORE[0] - INNER), BASE, LOW, None),         # the toilets: shut
            (rect(LONG, W, BACK, END), BASE, EAVES, None),                         # behind the stage: shut
            (rect(0.0, OUTER, *FRONT_DOOR), BASE, FL, "stone"), (rect(LONG, LONG + OUTER, *YARD_DOOR), BASE, FL, "stone"),
            (rect(s["u0"], 0.0, s["d0"], s["d1"]), BASE, s["top"], "stone"), (rect(y["u0"], LONG, y["d0"], y["d1"]), BASE, y["top"], "stone")]


def yard(ground):
    """What stands on the court, as `rings`; `ground(u, d)`: how high the ground lies there, over the ground at ORIGIN."""
    out = [(rect(u - h, u + h, d - h, d + h), ground(u, d) - 0.3, ground(u, d) + 0.45, "stone") for u, d, h in TUBS]
    for u, d in PICNIC:                                                    # the top, and a bench on either side
        g = ground(u, d)
        out.append((rect(u - 0.37, u + 0.37, d - 0.9, d + 0.9), g - 0.3, g + 0.74, "wood"))
        out += [(rect(u + s * 0.66 - 0.14, u + s * 0.66 + 0.14, d - 0.9, d + 0.9), g - 0.3, g + 0.44, "wood") for s in (-1, 1)]
    b = BIKES
    for i in range(b["n"]):
        d = b["d0"] + i * b["step"]
        g = ground(b["u"], d)
        out.append((rect(b["u"] - 0.38, b["u"] + 0.38, d - 0.03, d + 0.03), g - 0.3, g + 0.75, "steel"))
    return out


# ---------------------------------------------------------------- the doors
# id (`veer-` and a short name: shared/lanHall.mjs), what the game calls it, and its leaves: hinge (u, d), latch (u, d), the way it
# swings (+1 / -1) and how far, glass or not, its colours in and out.
WHITE, OAKEN, BLUE = "#eceae2", "#9b7448", "#4c6672"
OUT = {"street": (0, -1), "court": (-1, 0), "wing_end": (0, 1), "nook": (0, -1), "garden": (1, 0), "long": (-1, 0)}          # each outer wall's way out


def leaf(a, b, swing, glass=False, color=OAKEN, color_out=None, handle=True, thick=0.05, wide=1.6):
    return dict(a=a, b=b, swing=swing, glass=glass, color=color, color_out=color_out, handle=handle, thick=thick, wide=wide)


_f, _c, _y = 0.07, 0.14, LONG + 0.14                                       # a frame's width; how deep the outer leaves hang in their walls
_h, _r = WING - 0.04, WING - MID + 0.04                                    # and the inner ones, at the side they open to: the hall, the wing's rooms
_fm, _hm = sum(FRONT_DOOR) / 2, sum(HALL_DOOR) / 2
DOORS = [
    # The way in: two glazed leaves that open into the entrance.
    dict(id="veer-front", name="front door of the hall", y=(FL, FRONT_HEAD - _f), wall="court",
         leaves=[leaf((_c, FRONT_DOOR[0] + _f), (_c, _fm), -1, True, WHITE, WHITE, wide=1.5), leaf((_c, FRONT_DOOR[1] - _f), (_c, _fm), 1, True, WHITE, WHITE, wide=1.5)]),
    # From the entrance to the hall: both leaves stand open for the evening.
    dict(id="veer-hall", name="door to the hall", y=(FL, FL + 2.10), wall="mid", open=True,
         leaves=[leaf((_h, HALL_DOOR[0]), (_h, _hm), -1, True, OAKEN, wide=1.62), leaf((_h, HALL_DOOR[1]), (_h, _hm), 1, True, OAKEN, wide=1.62)]),
    # The way out to the court by the stage, with a bar to push; it opens outwards.
    dict(id="veer-yard", name="door to the court", y=(FL, YARD_HEAD - _f), wall="long", leaves=[leaf((_y, YARD_DOOR[1] - _f), (_y, YARD_DOOR[0] + _f), -1, False, BLUE, BLUE)]),
    dict(id="veer-kitchen", name="kitchen door", y=(FL, DOOR), wall="mid", leaves=[leaf((_r, KITCHEN_DOOR[0]), (_r, KITCHEN_DOOR[1]), 1)]),
    dict(id="veer-store", name="store door", y=(FL, DOOR), wall="mid", leaves=[leaf((_r, STORE_DOOR[0]), (_r, STORE_DOOR[1]), 1)]),
]

# ---------------------------------------------------------------- the panes, each a thin sheet in its hole where the outside has its frame
Z0, Z1 = 0.146, 0.162


def _panes():
    """Every window's glass, a wide one's in two."""
    out = []
    for name in ("court", "long", "garden"):
        wall, outwards = BY_NAME[name], OUT[name][0]
        face = wall.box[0] if outwards < 0 else wall.box[1]                 # its outer face
        a, b = sorted((face - outwards * Z0, face - outwards * Z1))
        for w in wall.holes:
            if w[2] > FL + 0.4:
                m = (w[0] + w[1]) / 2
                out += [(a, b, p, q, w[2], w[3]) for p, q in ([(w[0], m), (m, w[1])] if w[1] - w[0] > 1.0 else [w[:2]])]
    return [tuple(round(v, 4) for v in p) for p in out]


PANES = _panes()

# ---------------------------------------------------------------- the places at the tables
# Thirty-two, eight in a row, all looking to the stage: `at` its middle across, `row`. What is on each, worked out once from one
# seed, so the drawing, the light, the people's hands, the pictures on the screens and the seats all mean the same thing:
# `kind` (laptop, pc, or none: a place still to be taken), `screen` its picture (middle u, y over the floor, d; width, height; how far
# it leans back and is turned, degrees), `keys` and `mouse` (u, y, d) where hands go, `who` sits there (0: free), its small things.
MARGIN = 0.4                                   # a place's middle from its table's end
LIDS = ("#2b2d30", "#9ea2a6", "#3c4148", "#c9cbc9", "#51565c", "#7d8790")
GLOWS = ("#6fb8ff", "#8fd98a", "#ffb56b", "#b9a2ff", "#7fe0dc", "#ff9a8c", "#9ec4ff", "#e6d37a")            # the light a screen throws on its table
# Who plays: the row and the place in it. The rest is free, for whoever comes in; the last three wait for their machine.
SITTING = [(0, 1), (0, 2), (0, 5), (1, 0), (1, 1), (1, 3), (1, 6), (2, 2), (2, 4), (2, 5), (2, 7), (3, 1), (3, 3), (3, 4), (3, 6)]
EMPTY = [(0, 7), (2, 0), (3, 7)]


HINGE = -0.055                                 # a laptop's hinge, so far before its table's middle


def own(p, x, z):
    """A place's own (x to the right hand of who sits there, z away from them) as (u, d): they look along +d, and +u is on their right."""
    a = math.radians(p["turn"])
    return p["u"] + x * math.cos(a) - z * math.sin(a), p["d"] + p["back"] + x * math.sin(a) + z * math.cos(a)


def corners(p):
    """A place's screen: its lower left, lower right, upper right and upper left as its player sees them, (u, over the floor, d)."""
    (u, y, d, w, h), a, l = p["screen"], math.radians(p["turn"]), math.radians(p["lean"])
    r = (math.cos(a) * w / 2, 0.0, math.sin(a) * w / 2)
    t = (-math.sin(a) * math.sin(l) * h / 2, math.cos(l) * h / 2, math.cos(a) * math.sin(l) * h / 2)
    return [tuple(c + i * e + j * f for c, e, f in zip((u, y, d), r, t)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def _places():
    r = random.Random(20270220)
    out = []
    for row, d in enumerate(ROWS):
        for s in range(8):
            u = TABLES[s // 2] + (MARGIN if s % 2 == 0 else TABLE["long"] - MARGIN)
            kind = "none" if (row, s) in EMPTY else "pc" if (row, s) in ((0, 2), (0, 6), (1, 1), (1, 4), (2, 5), (2, 3), (3, 3), (3, 0), (3, 5)) else "laptop"
            turn = round(r.uniform(-7, 7), 1)
            shift = round(r.uniform(-0.03, 0.03), 3)
            back = round(r.uniform(-0.025, 0.02), 3)
            p = dict(row=row, s=s, u=round(u + shift, 3), d=d, kind=kind, turn=turn, back=back, who=SITTING.index((row, s)) + 1 if (row, s) in SITTING else 0,
                     lid=r.choice(LIDS), glow=r.choice(GLOWS), pic=r.randrange(16), lean=round(r.uniform(14, 24), 1) if kind == "laptop" else round(r.uniform(3, 8), 1),
                     cup=r.choice(("mug", "can", "glass", "bottle", "")), snack=r.choice(("crisps", "", "bowl", "", "bar")), bag=r.choice(("pack", "", "pack", "sleeve")),
                     head=r.choice(("table", "on", "", "on")), lamp=r.random() < 0.12, seed=r.randrange(1000), chair=[round(r.uniform(-0.04, 0.04), 3), round(r.uniform(-0.05, 0.05), 3), round(r.uniform(-9, 9), 1)])
            if not p["who"]:
                p["head"] = "table" if p["head"] == "on" else p["head"]
                p["chair"] = [p["chair"][0], round(p["chair"][1] + (0.12 if kind != "none" else 0.22), 3), round(p["chair"][2] * 2, 1)]
            out.append(p)
    for p in out:
        h = TABLE["h"]
        put = lambda x, z, p=p: tuple(round(v, 4) for v in own(p, x, z))
        if p["kind"] == "laptop":
            up, lean = 0.118, math.radians(p["lean"])                             # its screen's middle, so far up the lid
            u, d = put(0.0, HINGE + math.sin(lean) * up)
            p["screen"] = [u, round(h + 0.02 + math.cos(lean) * up, 4), d, 0.305, 0.186]
            p["keys"] = [(*put(x, -0.185), round(h + 0.028, 3)) for x in (-0.06, 0.06)]
            p["mouse"] = (*put(0.27, -0.17), round(h + 0.022, 3))
        elif p["kind"] == "pc":
            u, d = put(0.0, 0.135)
            p["screen"] = [u, round(h + 0.285, 4), d, 0.525, 0.296]
            p["keys"] = [(*put(x, -0.235), round(h + 0.03, 3)) for x in (-0.07, 0.05)]
            p["mouse"] = (*put(0.30, -0.22), round(h + 0.022, 3))
    return out


PLACES = _places()

# ---------------------------------------------------------------- what stands in the rooms
# Every thing by its kind, its middle and its turn in degrees (0: its front to -d, the street; 90: to +u, the gardens). Drawn in
# tools/lan_hall_things.py, tools/corner_cafe_things.py and tools/sparrenhof_things.py; what one walks into is here: `solid` boxes (half
# its width along its own x, half its depth, bottom and top over the floor), turned with it.
THINGS = []


def thing(kind, u, d, turn=0, solid=None, y=0.0, **more):
    THINGS.append(dict(kind=kind, u=u, d=d, turn=turn, y=y, solid=solid or [], **more))


# The rows: tables, chairs, what is on them and under them.
for i, d in enumerate(ROWS):
    for j, u in enumerate(TABLES):
        thing("folding_table", round(u + TABLE["long"] / 2, 3), d, 0, solid=[(TABLE["long"] / 2, TABLE["deep"] / 2, 0, TABLE["h"])], seed=i * 4 + j)
for p in PLACES:
    if p["kind"] != "none" or p["s"] != 0:
        thing("stack_chair", round(p["u"] + p["chair"][0], 3), round(p["d"] - CHAIR - p["chair"][1], 3), round(180 + p["chair"][2], 1), seat=p["seed"] % 3)
    thing("place", p["u"], p["d"], 0, i=PLACES.index(p))

# Behind the last row: chairs for who comes to look at the big screen. `SEATS`: where they are sat down on (tools/toy_seats.py), the
# way one looks from them (u, d).
_r = random.Random(20270129)
SEATS = []
for i, d in enumerate(WATCH["d"]):
    for u in WATCH["u"]:
        at = (round(u + _r.uniform(-0.03, 0.03), 3), round(d + _r.uniform(-0.035, 0.035), 3))
        thing("stack_chair", *at, 180 + round(_r.uniform(-5, 5)), seat=_r.randrange(3))
        SEATS.append((*at, (0, 1)))

# The bar with its taps, the back bar with its fridges under the shelves, stools before it, two high tables.
thing("hall_bar", (BAR["u0"] + BAR["u1"]) / 2, (BAR["d0"] + BAR["d1"]) / 2, 90, solid=[((BAR["d1"] - BAR["d0"]) / 2, (BAR["u1"] - BAR["u0"]) / 2, 0, BAR["top"])])
thing("back_counter", WING, (BACK_BAR["d0"] + BACK_BAR["d1"]) / 2, 90, solid=[((BACK_BAR["d1"] - BACK_BAR["d0"]) / 2, BACK_BAR["deep"] / 2, 0, BACK_BAR["top"])])
STOOL_U = round(BAR["u1"] + 0.34, 3)
STOOLS = (7.30, 8.15, 9.00, 9.80)
for d in STOOLS:
    thing("hall_stool", STOOL_U, d, 90, solid=[(0.15, 0.15, 0, 0.6)])
STANDING = ((11.75, 6.55), (11.75, 8.80))
for u, d in STANDING:
    thing("high_table", u, d, 0, solid=[(0.30, 0.30, 0, 1.1)], seed=int(d * 10))
# Two tables for who comes for a drink, four chairs to each.
for i, (u, d) in enumerate(VISIT):
    thing("folding_table", u, d, 0, solid=[(TABLE["long"] / 2, TABLE["deep"] / 2, 0, TABLE["h"])], seed=60 + i)
    thing("drinks", u, d, 0, y=TABLE["h"], seed=3 + 4 * i)
    for x in (-0.42, 0.40):
        for s in (-1, 1):
            at = (round(u + x + _r.uniform(-0.03, 0.03), 3), round(d + s * (CHAIR - 0.03) + _r.uniform(-0.05, 0.05), 3))
            thing("stack_chair", *at, (180 if s < 0 else 0) + round(_r.uniform(-9, 9)), seat=_r.randrange(3))
            SEATS.append((*at, (0, -s)))

# Along the wall at the street's end: chairs in stacks on their trolley, folded tables; by the rows the rack with the switches, spares.
_w = NOOK + OUTER
thing("chair_stack", 12.28, _w + 0.36, 180, solid=[(0.27, 0.30, 0, 1.45)], n=9)
thing("chair_stack", 11.62, _w + 0.36, 180, solid=[(0.27, 0.30, 0, 1.2)], n=6)
thing("folded_tables", 10.30, _w, 180, solid=[(0.80, 0.09, 0, 0.78)], n=3)
thing("rack", *RACK, -90, solid=[(0.29, 0.26, 0, 1.02)])
thing("cable_box", RACK[0] - 0.28, RACK[1] - 0.64, -84, solid=[(0.22, 0.17, 0, 0.3)])

# The stage: its boards, its steps, the big screen before the back curtain, a desk for who runs the evening; a loudspeaker on either
# side before its opening.
_s = STAGE
thing("hall_stage", 0, 0, solid=[])
thing("big_screen", SCREEN["u"], SCREEN["d"], 0, y=SCREEN["y"], solid=[(SCREEN["w"] / 2, 0.05, _s["h"] - SCREEN["y"], SCREEN["h"])])
for u in (_s["u0"] + 0.36, _s["u1"] - 0.36):
    thing("hall_speaker", u, 31.58, 0, y=_s["h"], solid=[(0.2, 0.2, 0, 1.4)])
thing("folding_table", MIDDLE + 1.95, 32.75, 14, y=_s["h"], solid=[(0.6, TABLE["deep"] / 2, 0, TABLE["h"])], long=1.2, seed=40, desk=True)

# The entrance: coat racks on wheels full of winter coats along the street's end, an umbrella stand, a small table for the welcome, a plant.
thing("coat_rail", 2.75, 0.62, 0, solid=[(0.72, 0.24, 0, 1.65)], seed=3, n=8)
thing("coat_rail", 4.60, 0.62, 0, solid=[(0.72, 0.24, 0, 1.65)], seed=8, n=8)
thing("coat_rail", 5.66, 2.45, 90, solid=[(0.38, 0.24, 0, 1.65)], seed=21, n=4, long=0.76)
thing("umbrella_stand", 0.52, 3.05, 0, solid=[(0.12, 0.12, 0, 0.6)])
thing("pot_plant", 0.62, 5.72, 0, solid=[(0.2, 0.2, 0, 1.0)])
WELCOME = (3.55, 5.55)                         # who sits behind it has the wall at their back
thing("folding_table", *WELCOME, 0, solid=[(0.6, TABLE["deep"] / 2, 0, TABLE["h"])], long=1.2, seed=70)
thing("welcome", *WELCOME, 0, y=TABLE["h"])

# The kitchen and the store.
thing("range", 2.30, KITCHEN, 180, solid=[(0.45, 0.31, 0, 0.92)])
thing("kitchen_units", 2.30, WING_END - OUTER, 0, solid=[(1.5, 0.31, 0, 0.92)])
thing("hatch_counter", WING - MID, sum(HATCH) / 2, -90, solid=[((HATCH[1] - HATCH[0]) / 2 + 0.1, 0.27, 0, 0.92)])
thing("store_shelf", 3.10, STORE[1], 0, solid=[(1.5, 0.26, 0, 2.0)], long=3.0, seed=4)
thing("folded_tables", 3.10, STORE[0], 180, solid=[(0.8, 0.13, 0, 0.78)], n=5)
thing("chair_stack", 0.66, 11.32, 90, solid=[(0.27, 0.30, 0, 1.45)], n=8)
thing("crates", 0.62, 12.25, 90, solid=[(0.3, 0.2, 0, 0.62)], n=2)

# Who else is there (web/src/world/lanCrowd.ts): at the bar on a stool (by its number), behind the bar, and the round of whoever
# brings drinks: corners it walks along, in the aisles.
AT_BAR = (1, 2)
BARKEEP = (BAR["u0"] - 0.65, 8.30, 90)
_g = [a + 0.98 for a in ROWS]                  # behind each row's tables, before the next row's chairs
ROUND = [(BAR["u1"] + 0.72, 10.90), (MIDDLE, 11.30), (MIDDLE, _g[0]), (6.75, _g[0] + 0.02), (MIDDLE, _g[0] + 0.04), (MIDDLE, _g[1]), (10.75, _g[1] + 0.02), (MIDDLE, _g[1] + 0.04), (MIDDLE, _g[2]),
         (6.95, _g[2] + 0.02), (MIDDLE, _g[2] + 0.04), (MIDDLE, _g[3]), (10.85, _g[3] + 0.05), (MIDDLE, _g[3] + 0.02), (MIDDLE, 11.30)]

# What the page draws itself (web/src/world/lanScreens.ts): the big screen's picture, the poster outside beside the door and the one in
# the entrance, the rack's lights: the middle (u, over the floor, d), which way it looks (u, d), width and height.
FLATS = {
    "big": ((SCREEN["u"], SCREEN["y"] + SCREEN["h"] / 2, SCREEN["d"] - 0.052), (0, -1), SCREEN["w"] - 0.08, SCREEN["h"] - 0.08),
    "poster": ((-0.024, 1.52, 3.42), (-1, 0), 0.62, 0.88),
    "poster_in": ((5.02, 2.03, ENTRY_END - 0.012), (0, -1), 0.55, 0.78),                 # over the wooden rail, by the way into the hall
}
RACK_LIGHTS = dict(u=RACK[0] - 0.532, d0=RACK[1] - 0.205, step=0.0172, n=24, y=(0.655, 0.745, 0.835))        # three switches with a row of lights each

# Things whose `u, d` is the point on the wall they stand against; their front looks into the room.
AGAINST = {"back_counter", "folded_tables", "rack", "range", "kitchen_units", "hatch_counter", "store_shelf"}


def solids():
    """What you walk into of the furniture: outlines in (u, d), heights above the origin's ground, what it is of."""
    out = []
    for t in THINGS:
        a = math.radians(t["turn"])
        c, s = math.cos(a), math.sin(a)
        for w, h, y0, y1 in t["solid"]:
            off = h if t["kind"] in AGAINST else 0.0         # from the wall into the room
            ring = [(t["u"] + x * c - z * s, t["d"] + x * s + z * c) for x, z in ((-w, -h - off), (w, -h - off), (w, h - off), (-w, h - off))]
            out.append((ring, FL + t["y"] + y0, FL + t["y"] + y1, "oak"))
    out.append((rect(_s["u0"], _s["u1"], _s["d0"], ARCH), FL, FL + _s["h"], "floor_wood"))           # the stage, before its opening and behind it
    out.append((rect(_s["u0"], _s["u1"], ARCH + 0.2, BACK), FL, FL + _s["h"], "floor_wood"))
    out.append((rect(STEPS["u0"], STEPS["u1"], STEPS["d0"], _s["d0"]), FL, FL + STEPS["h"], "floor_wood"))
    return out


def free_ways():
    """The room there is, for whoever changes the table above: between a row's chairs and the table behind them, the aisle, behind the
    first row, before the watchers' chairs, the way along the stage, between the visitors' tables."""
    half, back = TABLE["deep"] / 2, CHAIR + 0.25
    rows = [b - back - (a + half) for a, b in zip(ROWS, ROWS[1:])]
    return dict(rows=[round(r, 2) for r in rows], aisle=round(TABLES[2] - TABLES[1] - TABLE["long"], 2), first=round(ROWS[0] - back - WING_END, 2),
                watch=round(WATCH["d"][0] - 0.25 - ROWS[-1] - half, 2), stage=round(STEPS["d0"] - WATCH["d"][-1] - 0.22, 2),
                bar=round(STANDING[0][0] - 0.3 - STOOL_U - 0.15, 2), visit=round(VISIT[1][1] - VISIT[0][1] - 2 * (CHAIR + 0.22), 2))


_free = free_ways()
assert min(_free["rows"]) >= 1.2 and all(v >= 1.2 for k, v in _free.items() if k != "rows"), _free
if __name__ == "__main__":
    print(_free, len(PLACES), "places,", sum(1 for p in PLACES if p["who"]), "taken,", len(SEATS), "chairs to sit down on,", len(THINGS), "things,", len(PANES), "panes")
