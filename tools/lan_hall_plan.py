"""The inside of the hall "Veerleheem" beside the school, on the plan: ONE table of its walls, doors, windows, bar, stage and rows
of tables, with a LAN party in it (Yoshi, 26 Dec 2026: "Veerleheem is here next to the school. can we make a lanparty happen
there?").

The inside is OUR OWN DESIGN: no picture and no plan of it is published. Somebody may measure the real one some day: change the
numbers here, run the tools in the order below, and the blocks, the doors, the outside's openings, the furniture, the seats and the
people move with them. Only the front of the building is a hall here; what is behind it (from END on) is a closed block.

Read by all its tools:
- tools/lan_hall.py writes the blocks for walking, the doors and the panes into web/shared/lan_hall.json (the page and the server
  read it), and every place at the tables into web/src/data/lan_hall_places.json (the page only);
- tools/sparrenhof_ground.py --cafe lan_hall cuts the ground out from under the floor;
- tools/school.py makes the outside, with these openings in it (run its export and the outside's light again after a change);
- tools/lan_hall_rooms.py puts together what there is to see; tools/sparrenhof_inside.py and tools/sparrenhof_pack.py
  (`--cafe lan_hall`) light and pack it;
- tools/toy_seats.py takes the free places and the stools as seats.

Axes: u across from the playground's side to the lane's, d into the building from the street, metres; y above the ground at the
model's origin (tools/school.py ORIGIN), `FL` the floor. Standard library only.

The rows leave room as a real evening needs it: 1.2 m and more between the backs of a row's chairs and the table behind them, an
aisle of 1.3 m down the middle, a free way along the stage to the door on the playground, and nothing before either door.
"""
import math
import random

CORNER = (475.4, -796.68)                      # tools/school.py C2: the corner at the street, on the playground's side
_v = (481.64 - 475.4, -840.06 + 796.68)
L = math.hypot(*_v)                            # the whole block, to its far end
DVEC = (_v[0] / L, _v[1] / L)                  # into the building
UVEC = (-DVEC[1], DVEC[0])                     # across, towards the lane


def P(u, d):
    """The game point (x, z) at u across and d in from the street."""
    return (CORNER[0] + UVEC[0] * u + DVEC[0] * d, CORNER[1] + UVEC[1] * u + DVEC[1] * d)


ORIGIN = (470.0, -815.0)                       # tools/school.py's own: its model and these heights stand on the same spot
OUTSIDE = 0.0493                               # the outside's wall frames (its `base2`) over the ground there

FL = 0.08                                      # the floor
BASE = -0.8                                    # how far down the floors and the walls reach
W = 8.68                                       # across, outside to outside
OUTER, INNER = 0.30, 0.15                      # the walls
END = 27.9                                     # here the hall stops: the rest of the block stays shut
TOP, ROOF = 4.28, 4.48                         # the open data's block and the slab on it
TC = FL + 3.45                                 # the hall's ceiling
LOW = FL + 2.75                                # the small rooms'
DOOR = FL + 2.05                               # an inner door's head


def rect(u0, u1, d0, d1):
    return [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]


def out_y(y):
    """A height over the outside's wall frames, as tools/school.py measures its windows, over the ground at the origin."""
    return round(y + OUTSIDE, 4)


# ================================================================ THE TABLE: change the hall here
# ---- what divides it, along d
FRONT_ROOMS = 4.70                             # the entrance, the toilets and the kitchen end here
TOILETS = 1.75                                 # the toilets' back wall
SIDE = 4.45                                    # and the wall between them and the entrance
ARCH = 21.60                                   # the wall with the stage's opening in it
BACK = 24.20                                   # the wall behind the stage, the store behind it

# ---- the openings outside: along their wall, foot and head as tools/school.py has them (over its frames)
STREET_WINDOWS = {"toilets": (1.90, 2.70, 0.95, 2.75), "entrance": (6.10, 6.90, 0.95, 2.75)}           # two tall narrow ones, along u
YARD_WINDOWS = [(m - 1.2, m + 1.2, 0.90, 2.60) for m in (3.30, 7.00, 10.40, 13.80, 17.20, 23.00)]      # along d; the last is the stage's
LANE_WINDOWS = [(m - 0.8, m + 0.8, 1.30, 2.50) for m in (9.80, 14.30, 18.80)]
FRONT_DOOR = (1.90, 3.70)                      # the way in, two leaves, on the lane; along d
YARD_DOOR = (19.55, 20.65)                     # the way out to the playground, by the stage; along d
FRONT_HEAD, YARD_HEAD = FL + 2.20, FL + 2.12

# ---- the doors and ways inside, along their wall
KITCHEN_DOOR, HATCH, HALL_DOOR = (0.90, 1.75), (2.95, 4.25), (5.60, 7.00)
HATCH_Y = (FL + 1.05, FL + 2.05)
STAGE_OPEN, STAGE_HEAD = (1.00, 6.90), FL + 3.20
WC_DOOR = 1.27                                 # the toilets' door (it stays shut) in the entrance, along d
WINGS = (7.40, 8.25)                           # the narrow way beside the stage, and the store's door behind it

# ---- the stage, the bar, the rows
STAGE = dict(u1=7.20, d0=21.00, h=0.40)        # from the playground's wall to u1, from d0 to BACK, so high
STEPS = dict(u0=5.75, u1=6.85, d0=20.68, h=0.20)
SCREEN = dict(u=3.95, d=23.62, w=4.0, h=2.25, y=0.93)                    # the big screen: its middle, size, its foot over the floor
BAR = dict(u0=2.20, u1=2.80, d0=5.40, d1=8.90, top=1.10)
BACK_BAR = dict(d0=5.45, d1=8.85, deep=0.55, top=0.86)                  # under the window behind it
ROWS = (11.10, 13.65, 16.20, 18.75)            # the middle of each row's tables, along d
TABLE = dict(long=1.60, deep=0.75, h=0.74)
TABLES = (0.49, 2.09, 4.99, 6.59)              # where each of a row's four begins, along u: two, the aisle, two
CHAIR = 0.72                                   # a chair's middle, so far before its table's
RACK = (8.38, 20.28)                           # the switches: on the lane's wall
# ================================================================

ROOMS = [
    dict(n="Village hall", floor="hall", r=(OUTER, W - OUTER, FRONT_ROOMS + INNER, ARCH), ceil=TC),
    dict(n="Stage", floor="stage", r=(OUTER, W - OUTER, ARCH + 0.2, BACK), ceil=TC),
    dict(n="Hall entrance", floor="entrance", r=(SIDE + INNER, W - OUTER, OUTER, FRONT_ROOMS), ceil=LOW),
    dict(n="Hall entrance", floor="toilets", r=(OUTER, SIDE, OUTER, TOILETS), ceil=LOW),                    # seen through its window only
    dict(n="Hall kitchen", floor="kitchen", r=(OUTER, SIDE, TOILETS + INNER, FRONT_ROOMS), ceil=LOW),
    dict(n="Hall store", floor="store", r=(OUTER, W - OUTER, BACK + INNER, END - OUTER), ceil=LOW),
]
INSIDE = [(0.0, W, 0.0, END)]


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


def _window(w):
    return (w[0], w[1], out_y(w[2]), out_y(w[3]))


WALLS = [
    Wall("street", (0.0, W, 0.0, OUTER), TC, [_window(w) for w in STREET_WINDOWS.values()], outer=True),
    Wall("yard", (0.0, OUTER, OUTER, END - OUTER), TC, [*[_window(w) for w in YARD_WINDOWS], (*YARD_DOOR, FL, YARD_HEAD)], outer=True),
    Wall("lane", (W - OUTER, W, OUTER, END - OUTER), TC, [(*FRONT_DOOR, FL, FRONT_HEAD), *[_window(w) for w in LANE_WINDOWS]], outer=True),
    Wall("end", (0.0, W, END - OUTER, END), TC, outer=True),
    Wall("toilets", (OUTER, SIDE, TOILETS, TOILETS + INNER), TC),
    Wall("side", (SIDE, SIDE + INNER, OUTER, FRONT_ROOMS), TC),
    Wall("front", (OUTER, W - OUTER, FRONT_ROOMS, FRONT_ROOMS + INNER), TC, [(*KITCHEN_DOOR, FL, DOOR), (*HATCH, *HATCH_Y), (*HALL_DOOR, FL, FL + 2.10)]),
    Wall("arch", (OUTER, W - OUTER, ARCH, ARCH + 0.2), TC, [(*STAGE_OPEN, FL + STAGE["h"], STAGE_HEAD), (*WINGS, FL, DOOR)]),
    Wall("back", (OUTER, W - OUTER, BACK, BACK + INNER), TC, [(*WINGS, FL, DOOR)]),
]
BY_NAME = {w.name: w for w in WALLS}


# ---------------------------------------------------------------- the outside (tools/school.py draws it, tools/lan_hall.py makes blocks of it)
OVER = dict(yard=1.38, lane=0.35, street=0.35, far=0.35, y0=3.95, y1=4.50)        # the pale roof's edge: how far out of each wall
# Under it on the playground's side, beside the windows and clear of the way in to the playground: across, half its size (along u, d), where.
PIERS = dict(u=-1.10, half=(0.09, 0.15), d=[1.9, 5.3, 8.7, 12.1, 15.5, 18.9, 22.3, 24.7, 27.1, 30.5, 33.9, 37.3, 39.5, 43.2])
CANOPY = dict(d0=1.55, d1=4.05, out=1.05, y0=2.42, y1=2.54)                      # over the front door
LANE_POSTS = [(11.35, d) for d in (6.9, 9.3, 11.7)]                  # wooden posts between the hall and the chip shop: (u, d)
CHIMNEY = dict(u0=5.10, u1=5.80, d0=0.75, d1=1.45, top=5.75)
SIGN = dict(u0=4.90, u1=8.08, y0=3.06, y1=3.64)                                  # the white board on the street's end, high at the right
LAMP_OUT = dict(u=3.72, y=3.30)                                                  # the small flood light, left of the middle


def rings():
    """The rest of the building as blocks: (outline in (u, d), bottom, top, what it is of)."""
    o, p = OVER, PIERS
    out = [(rect(0.0, W, 0.0, END), TC, TOP, None),                              # over the ceilings, up to the roof
           (rect(0.0, W, END, L), BASE, TOP, None),                              # the rest of the block: shut
           (rect(-0.2, W + 0.2, -0.2, L + 0.2), TOP, ROOF, "nb_roof"),
           (rect(-o["yard"], -0.2, -o["street"], L + o["far"]), out_y(o["y0"]), out_y(o["y1"]), None),
           (rect(CHIMNEY["u0"], CHIMNEY["u1"], CHIMNEY["d0"], CHIMNEY["d1"]), ROOF, out_y(CHIMNEY["top"]), None),
           (rect(W, W + CANOPY["out"], CANOPY["d0"], CANOPY["d1"]), out_y(CANOPY["y0"]), out_y(CANOPY["y1"]), None),
           (rect(W - OUTER, W, *FRONT_DOOR), BASE, FL, "stone"), (rect(0.0, OUTER, *YARD_DOOR), BASE, FL, "stone")]
    out += [(rect(p["u"] - p["half"][0], p["u"] + p["half"][0], d - p["half"][1], d + p["half"][1]), BASE, out_y(o["y0"]), None) for d in p["d"]]
    out += [(rect(u - 0.06, u + 0.06, d - 0.06, d + 0.06), BASE, 1.0, "wood") for u, d in LANE_POSTS]
    for r in ROOMS:
        if r["ceil"] < TC:
            out.append((rect(*r["r"]), r["ceil"], TC, None))
    return out


# ---------------------------------------------------------------- the doors
# id (`veer-` and a short name: shared/lanHall.mjs), what the game calls it, and its leaves: hinge (u, d), latch (u, d), the way it
# swings (+1 / -1) and how far, glass or not, its colours in and out.
DARK, GREY, WHITE, OAKEN, BLUE = "#33383b", "#c9ccc8", "#eceae2", "#9b7448", "#4c6672"
OUT = {"lane": (1, 0), "yard": (-1, 0), "street": (0, -1)}


def leaf(a, b, swing, glass=False, color=OAKEN, color_out=None, handle=True, thick=0.05, wide=1.6):
    return dict(a=a, b=b, swing=swing, glass=glass, color=color, color_out=color_out, handle=handle, thick=thick, wide=wide)


_f, _y, _fm, _hm, _lane, _in = 0.07, 0.07, sum(FRONT_DOOR) / 2, sum(HALL_DOOR) / 2, W - 0.14, FRONT_ROOMS + INNER / 2
DOORS = [
    # The way in: two glazed leaves that open into the entrance.
    dict(id="veer-front", name="front door of the hall", y=(FL, FRONT_HEAD - _f), wall="lane",
         leaves=[leaf((_lane, FRONT_DOOR[0] + _f), (_lane, _fm), 1, True, DARK, DARK, wide=1.5), leaf((_lane, FRONT_DOOR[1] - _f), (_lane, _fm), -1, True, DARK, DARK, wide=1.5)]),
    # From the entrance to the hall: both leaves stand open for the evening.
    dict(id="veer-hall", name="door to the hall", y=(FL, FL + 2.10), wall="front", open=True,
         leaves=[leaf((HALL_DOOR[0], _in), (_hm, _in), 1, True, OAKEN, wide=1.62), leaf((HALL_DOOR[1], _in), (_hm, _in), -1, True, OAKEN, wide=1.62)]),
    # The way out to the playground, with a bar to push; it opens outwards.
    dict(id="veer-yard", name="door to the playground", y=(FL, YARD_HEAD - _y), wall="yard", leaves=[leaf((0.14, YARD_DOOR[1] - _y), (0.14, YARD_DOOR[0] + _y), -1, False, BLUE, BLUE)]),
    dict(id="veer-kitchen", name="kitchen door", y=(FL, DOOR), wall="front", leaves=[leaf((KITCHEN_DOOR[0], _in), (KITCHEN_DOOR[1], _in), -1)]),
    dict(id="veer-store", name="store door", y=(FL, DOOR), wall="back", leaves=[leaf((WINGS[1], BACK + INNER / 2), (WINGS[0], BACK + INNER / 2), -1)]),
]

# ---------------------------------------------------------------- the panes, each a thin sheet in its hole where the outside has its frame
Z0, Z1 = 0.146, 0.162


def _panes():
    out = []
    for w in STREET_WINDOWS.values():
        out.append((w[0], w[1], Z0, Z1, out_y(w[2]), out_y(w[3])))
    for w in YARD_WINDOWS:
        m = (w[0] + w[1]) / 2
        out += [(Z0, Z1, a, b, out_y(w[2]), out_y(w[3])) for a, b in ((w[0], m), (m, w[1]))]
    for w in LANE_WINDOWS:
        m = (w[0] + w[1]) / 2
        out += [(W - Z1, W - Z0, a, b, out_y(w[2]), out_y(w[3])) for a, b in ((w[0], m), (m, w[1]))]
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
# Every thing by its kind, its middle and its turn in degrees (0: its front to -d, the street; 90: to +u). Drawn in tools/lan_hall_things.py,
# tools/corner_cafe_things.py and tools/sparrenhof_things.py; what one walks into is here: `solid` boxes (half its width along its own x,
# half its depth, bottom and top over the floor), turned with it.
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

# The bar with its taps, the back bar with its fridges under the window, stools before it, two high tables.
thing("hall_bar", (BAR["u0"] + BAR["u1"]) / 2, (BAR["d0"] + BAR["d1"]) / 2, 90, solid=[((BAR["d1"] - BAR["d0"]) / 2, (BAR["u1"] - BAR["u0"]) / 2, 0, BAR["top"])])
thing("back_counter", OUTER, (BACK_BAR["d0"] + BACK_BAR["d1"]) / 2, 90, solid=[((BACK_BAR["d1"] - BACK_BAR["d0"]) / 2, BACK_BAR["deep"] / 2, 0, BACK_BAR["top"])])
STOOLS = (6.0, 6.85, 7.7, 8.5)
for d in STOOLS:
    thing("hall_stool", 3.14, d, 90, solid=[(0.15, 0.15, 0, 0.6)])
STANDING = ((5.15, 8.55), (6.95, 8.75))
for u, d in STANDING:
    thing("high_table", u, d, 0, solid=[(0.30, 0.30, 0, 1.1)], seed=int(d * 10))

# Along the lane's wall: chairs in stacks on their trolley, folded tables, the board with notices; the rack with the switches, spares.
thing("chair_stack", 8.02, 6.05, -90, solid=[(0.27, 0.30, 0, 1.45)], n=9)
thing("chair_stack", 8.02, 6.72, -90, solid=[(0.27, 0.30, 0, 1.2)], n=6)
thing("folded_tables", W - OUTER, 7.75, -90, solid=[(0.80, 0.09, 0, 0.78)], n=3)
thing("rack", *RACK, -90, solid=[(0.29, 0.26, 0, 1.02)])
thing("cable_box", 8.10, 19.60, -84, solid=[(0.22, 0.17, 0, 0.3)])

# The stage: its boards, its steps, the big screen before the back curtain, loudspeakers, a desk for who runs the evening.
_s = STAGE
thing("hall_stage", 0, 0, solid=[])
thing("big_screen", SCREEN["u"], SCREEN["d"], 0, y=SCREEN["y"], solid=[(SCREEN["w"] / 2, 0.05, -0.4, SCREEN["h"])])
for u in (1.28, 6.62):
    thing("hall_speaker", u, 22.15, 0, y=_s["h"], solid=[(0.2, 0.2, 0, 1.4)])
thing("folding_table", 5.35, 22.35, 14, y=_s["h"], solid=[(0.6, TABLE["deep"] / 2, 0, TABLE["h"])], long=1.2, seed=40, desk=True)

# The entrance: coat racks on wheels full of winter coats, an umbrella stand, a small table for the welcome, a plant.
thing("coat_rail", 4.90, 3.35, 90, solid=[(0.72, 0.24, 0, 1.65)], seed=3, n=11)
thing("coat_rail", 5.46, 0.62, 0, solid=[(0.38, 0.24, 0, 1.65)], seed=8, n=5, long=0.76)
thing("umbrella_stand", 7.62, 0.52, 0, solid=[(0.12, 0.12, 0, 0.6)])
thing("pot_plant", 8.05, 0.62, 0, solid=[(0.2, 0.2, 0, 1.0)])

# The kitchen and the store.
thing("range", SIDE, 3.2, -90, solid=[(0.45, 0.31, 0, 0.92)])
thing("kitchen_units", 2.62, TOILETS + INNER, 180, solid=[(1.5, 0.31, 0, 0.92)])
thing("hatch_counter", (HATCH[0] + HATCH[1]) / 2, FRONT_ROOMS, 0, solid=[((HATCH[1] - HATCH[0]) / 2 + 0.1, 0.27, 0, 0.92)])
thing("store_shelf", 2.2, END - OUTER, 0, solid=[(1.5, 0.26, 0, 2.0)], long=3.0, seed=4)
thing("store_shelf", 5.6, END - OUTER, 0, solid=[(1.3, 0.26, 0, 2.0)], long=2.6, seed=9)
thing("folded_tables", OUTER, 25.55, 90, solid=[(0.8, 0.13, 0, 0.78)], n=5)
thing("chair_stack", 3.4, 24.75, 180, solid=[(0.27, 0.30, 0, 1.45)], n=8)
thing("chair_stack", 4.1, 24.78, 184, solid=[(0.27, 0.30, 0, 1.3)], n=7)
thing("crates", 8.05, 26.6, -90, solid=[(0.3, 0.2, 0, 0.62)], n=2)

# Who else is there (web/src/world/lanCrowd.ts): at the bar on a stool (by its number), behind the bar, and the round of whoever
# brings drinks: corners it walks along, in the aisles.
AT_BAR = (1, 2)
BARKEEP = (1.55, 6.9, 90)
ROUND = [(3.55, 9.55), (4.34, 9.85), (4.34, 12.10), (2.4, 12.12), (4.34, 12.14), (4.34, 14.62), (6.2, 14.64), (4.34, 14.66), (4.34, 17.18), (2.6, 17.2), (4.34, 17.22), (4.34, 19.9), (6.4, 19.95), (4.34, 19.92), (4.34, 9.85)]

# What the page draws itself (web/src/world/lanScreens.ts): the big screen's picture, the poster outside beside the door and the one in
# the entrance, the rack's lights: the middle (u, over the floor, d), which way it looks (u, d), width and height.
FLATS = {
    "big": ((SCREEN["u"], SCREEN["y"] + SCREEN["h"] / 2, SCREEN["d"] - 0.052), (0, -1), SCREEN["w"] - 0.08, SCREEN["h"] - 0.08),
    "poster": ((W + 0.024, 1.52, 4.72), (1, 0), 0.62, 0.88),
    "poster_in": ((SIDE + INNER + 0.012, 2.03, 2.12), (1, 0), 0.55, 0.78),                 # over the wooden rail
}
RACK_LIGHTS = dict(u=RACK[0] - 0.532, d0=RACK[1] - 0.205, step=0.0172, n=24, y=(0.655, 0.745, 0.835))        # three switches with a row of lights each
# The garden's mesh fence at the chip shop's corner (data/smetlede.json `barriers`, the third) ran right across the lane: it stops here,
# along d, its gate leaf back against it.
LANE_GATE = dict(fence=2, stop=-2.55)

# Things whose `u, d` is the point on the wall they stand against; their front looks into the room.
AGAINST = {"back_counter", "folded_tables", "rack", "range", "kitchen_units", "hatch_counter", "store_shelf"}
YARD_THINGS = []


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
    out.append((rect(OUTER, _s["u1"], _s["d0"], ARCH), FL, FL + _s["h"], "floor_wood"))           # the stage, before its opening and behind it
    out.append((rect(OUTER, _s["u1"], ARCH + 0.2, BACK), FL, FL + _s["h"], "floor_wood"))
    out.append((rect(STEPS["u0"], STEPS["u1"], STEPS["d0"], _s["d0"]), FL, FL + STEPS["h"], "floor_wood"))
    return out


def free_ways():
    """The room there is, for whoever changes the table above: between a row's chairs and the table behind them, the aisle, the way along the stage."""
    half, back = TABLE["deep"] / 2, CHAIR + 0.25
    rows = [b - back - (a + half) for a, b in zip(ROWS, ROWS[1:])]
    return dict(rows=[round(r, 2) for r in rows], aisle=round(TABLES[2] - TABLES[1] - TABLE["long"], 2), stage=round(STEPS["d0"] - ROWS[-1] - half, 2),
                bar=round(ROWS[0] - back - BAR["d1"], 2))


_free = free_ways()
assert min(_free["rows"]) >= 1.2 and _free["aisle"] >= 1.2 and _free["stage"] >= 1.2 and _free["bar"] >= 1.2, _free
if __name__ == "__main__":
    print(_free, len(PLACES), "places,", sum(1 for p in PLACES if p["who"]), "taken,", len(THINGS), "things")
