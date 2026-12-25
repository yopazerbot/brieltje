"""The inside of the café on the corner by the church, on the plan: its rooms, the walls with their openings, the doors, the
panes, and where the furniture stands (Yoshi, 24 Dec 2026: "Also make cafe near the church we just made interior").

Read by all its tools, so what you see and what you walk into come from the same numbers:
- tools/corner_cafe.py writes the blocks for walking, the doors and the panes into web/shared/corner_cafe.json, which the
  page and the server both read, and the ground cut out from under the floor;
- tools/corner_cafe_rooms.py puts together what there is to see; tools/sparrenhof_inside.py and tools/sparrenhof_pack.py
  (`--cafe corner_cafe`) light and pack it, as they do the Sparrenhof's.

The outside is a house of the town model (tools/town/houses.json `corner-shop`, tools/town/town.py): the openings here are
the ones it has there. The rooms are our own design, fitted to that outside: a brown village café of between the wars. A
taproom with a bar and a stove, a front room to play cards in, a billiard room at the back with a door to the yard, a
passage with its own street door and a stair that is shut, two small rooms for the toilet. They join up all the way round
(taproom, front room, billiard room, taproom; street, passage, billiard room, yard), and the bar stands free at both its
ends: no dead ends but the toilet, for walking about and for Zombies alike. No lettering, numbers, brands or names inside.

Axes: u along the front on the square, d into the house, metres; y above the ground at the model's origin, `FL` the floor.
Standard library only.
"""
import math

# u starts at the house's corner (tools/town/houses.json: the volume's second point) and runs along the square to the
# right as seen from there; d runs from that front into the house. The main street's front is u = 0.
CORNER = (551.91, -759.56)
_u = (549.72 - 551.91, -746.76 + 759.56)
UVEC = (_u[0] / math.hypot(*_u), _u[1] / math.hypot(*_u))
DVEC = (UVEC[1], -UVEC[0])


def P(u, d):
    """The game point (x, z) at u along the front and d into the house."""
    return (CORNER[0] + UVEC[0] * u + DVEC[0] * d, CORNER[1] + UVEC[1] * u + DVEC[1] * d)


ORIGIN = (551.5, -755.0)       # the house's own `floor_at` in tools/town/houses.json: heights are over the ground here
HOUSE = 0.05                   # the house's floor in the town model over it (its heights are over that)

FL = 0.17                      # every room's floor: the corner porch's own step
BASE = -0.8                    # how far down the floors and the walls reach
L, W = 12.985, 9.77            # the house along the square, and along the main street
OUTER = 0.30                   # the outer walls' thickness
TOP = 5.98                     # the house's block, as the open data's it stands in for: the foot of its roof


def rect(u0, u1, d0, d1):
    return [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]


# ---------------------------------------------------------------- the corner porch (tools/town/town.py `porch`)
# Open on both fronts behind a pillar; its door stands aslant across the inner corner, from SP on the square's side to SQ
# on the street's, `SL` metres.
PORCH, PILLAR, PORCH_IN, PORCH_TOP = 1.30, 0.36, 0.42, 2.3 + HOUSE
SP, SQ = (PORCH, PORCH_IN), (PORCH_IN, PORCH)
SL = math.hypot(SQ[0] - SP[0], SQ[1] - SP[1])
ST = ((SQ[0] - SP[0]) / SL, (SQ[1] - SP[1]) / SL)             # along it
SN = (ST[1], -ST[0])                                          # and square to it, into the room
SLANT = 0.10                                                  # how thick it is
S0 = (SL - 0.98) * 0.35                                       # its door, from here ...
S1 = S0 + 0.98                                                # ... to here; the rest of it a narrow pane
S_HEAD = 2.2 + HOUSE                                          # the leaf's head


def slant(s, n=0.0):
    """The plan point s metres along the porch's slanting front and n metres behind it."""
    return (SP[0] + ST[0] * s + SN[0] * n, SP[1] + ST[1] * s + SN[1] * n)


CUT = PORCH + 0.12                                            # the porch's side walls' inner faces
EDGE = SP[0] + SP[1] + SLANT * math.sqrt(2) - CUT             # where the slanting front's inner face meets them

# Where one is inside, for the game: the house's outline less its porch, in convex pieces.
INSIDE = [[(PORCH, 0.0), (L, 0.0), (L, PORCH_IN), (PORCH, PORCH_IN)],
          [(PORCH, PORCH_IN), (L, PORCH_IN), (L, PORCH), (PORCH_IN, PORCH)],
          [(0.0, PORCH), (L, PORCH), (L, W), (0.0, W)]]

# ---------------------------------------------------------------- the rooms: name, floor, inner faces, ceiling
# `n` is what the game calls the room (web/src/i18n.ts names it in both languages). A room of more than one rectangle has
# more than one row.
TC, PC, HC, BC, SC = FL + 2.95, FL + 2.75, FL + 2.75, FL + 2.62, FL + 2.4        # the ceilings
ROOMS = [
    dict(n="Taproom", floor="cement", r=(0.30, 6.55, CUT, 9.47), ceil=TC),
    dict(n="Taproom", floor="cement", r=(CUT, 6.55, 0.30, CUT), ceil=TC),
    dict(n="Card room", floor="pine", r=(6.75, 9.50, 0.30, 5.00), ceil=PC),
    dict(n="Café passage", floor="check", r=(9.65, 12.05, 0.62, 5.00), ceil=HC),
    dict(n="Billiard room", floor="quarry", r=(6.75, 10.75, 5.15, 9.47), ceil=BC),
    dict(n="Billiard room", floor="quarry", r=(10.75, 12.685, 7.90, 9.47), ceil=BC),
    dict(n="Toilet", floor="quarry", r=(10.90, 12.05, 5.15, 6.43), ceil=SC),
    dict(n="Toilet", floor="quarry", r=(10.90, 12.05, 6.55, 7.75), ceil=SC),
]
# The taproom's piece of floor behind the slanting door.
WEDGE = [(EDGE, CUT), (CUT, EDGE), (CUT, CUT)]


# ---------------------------------------------------------------- the walls (as in tools/sparrenhof_plan.py)
class Wall:
    """A box on the plan (u0, u1, d0, d1) from `y0` up to `y1`, with holes along its long side: (from, to, bottom, top),
    measured along u for a wall that runs along u, along d for one that runs along d. `outer`: one side is out of doors."""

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


DOOR = FL + 2.05               # an inner door's head
YARD = 0.36                    # the yard lies higher than the café: the foot of its door
SIDE_FOOT, SIDE_DEEP = 0.13, 0.53     # the passage's street door: its doorstep's top, and how far in its frame stands
# The windows, as the town model has them: from, to (along their front), sill, head.
DISPLAY, SMALL1, SMALL2, WIDE = (2.045, 4.425, 0.98, 2.39), (4.905, 5.425, 1.39, 2.41), (5.865, 6.385, 1.39, 2.41), (6.86, 9.31, 0.75, 2.39)
STREET1, STREET2 = (2.21, 3.89, 0.93, 2.41), (5.725, 8.475, 0.87, 2.41)
SIDE, SHUT = (9.85, 10.80), (11.37, 12.32)                    # the two street doors: into the passage, and the one kept shut
ARCH = (1.00, 2.80)                                           # the wide way from the taproom to the card room, along d
PORTIERE = (7.70, 8.90)                                       # the way to the billiard room, a curtain drawn aside in it
CHIMNEY = (2.45, 3.95, 9.12)                                  # the chimney breast: from, to, its front

WALLS = [
    Wall("street", (0.0, 0.30, PORCH, W), TC, [STREET1, STREET2], outer=True),
    Wall("front", (PORCH, 9.50, 0.0, 0.30), TC, [DISPLAY, SMALL1, SMALL2, WIDE], outer=True),
    Wall("porch_a", (PORCH, CUT, 0.30, EDGE), TC, outer=True),
    Wall("porch_b", (0.30, EDGE, PORCH, CUT), TC, outer=True),
    Wall("side_front", (9.50, 11.20, 0.0, 0.62), TC, [(*SIDE, FL, PORCH_TOP)], outer=True),
    Wall("shut_front", (11.20, L, 0.0, 0.53), TC, [(*SHUT, BASE, PORCH_TOP)], outer=True),
    Wall("shut_back", (11.20, L, 0.53, 0.62), TC, outer=True),
    Wall("flank", (12.05, L, 0.62, 7.90), TC, outer=True),
    Wall("yard", (12.685, L, 7.90, 9.47), TC, [(8.20, 9.15, YARD, YARD + 2.05)], outer=True),
    Wall("party_a", (0.0, CHIMNEY[0], 9.47, W), TC, outer=True),
    Wall("chimney", (CHIMNEY[0], CHIMNEY[1], CHIMNEY[2], W), TC),
    Wall("party_b", (CHIMNEY[1], L, 9.47, W), TC, outer=True),
    # inside
    Wall("bar_wall", (6.55, 6.75, 0.30, 9.47), TC, [(*ARCH, FL, FL + 2.3), (*PORTIERE, FL, FL + 2.15)]),
    Wall("card_side", (9.50, 9.65, 0.62, 5.00), TC),
    Wall("middle", (6.75, 12.05, 5.00, 5.15), TC, [(8.15, 9.10, FL, FL + 2.1), (9.80, 10.60, FL, DOOR)]),
    Wall("wc_side", (10.75, 10.90, 5.15, 7.90), TC),
    Wall("wc_mid", (10.90, 12.05, 6.43, 6.55), TC, [(11.00, 11.70, FL, FL + 2.0)]),
    Wall("wc_end", (10.90, 12.05, 7.75, 7.90), TC, [(11.00, 11.75, FL, FL + 2.0)]),
]
BY_NAME = {w.name: w for w in WALLS}


def rings():
    """The rest of the house, as blocks (outline in (u, d), bottom, top, what it is of): the porch with its slanting front,
    and what closes the rooms above their ceilings, up to the foot of the roof."""
    a = [(0.0, 0.0), (PORCH, 0.0), SP, SQ, (0.0, PORCH)]
    out = [
        ([(CUT, -0.28), (-0.28, -0.28), (-0.28, CUT), (0.0, CUT), (0.0, PORCH), SQ, SP, (PORCH, 0.0), (CUT, 0.0)], BASE, FL, "stone"),     # its step
        (rect(0.0, PILLAR, 0.0, PILLAR), BASE, PORCH_TOP, None),
        (a, PORCH_TOP, TC, None),
        (rect(PORCH, CUT, 0.30, PORCH_IN), BASE, TC, None), (rect(0.30, PORCH_IN, PORCH, CUT), BASE, TC, None),
    ]
    for s0, s1, y0 in ((0.0, S0, BASE), (S1, SL, BASE), (S0, S1, S_HEAD)):
        out.append(([slant(s0), slant(s1), slant(s1, SLANT), slant(s0, SLANT)], y0, TC, None))
    # The threshold under its leaf, the two street doorsteps, the yard's step and the floor of its doorway.
    out.append(([slant(0), slant(SL), slant(SL, SLANT), slant(0, SLANT)], BASE, FL, "stone"))
    for a0, a1 in (SIDE, SHUT):
        out.append((rect(a0 - 0.08, a1 + 0.08, -0.28, SIDE_DEEP), BASE, SIDE_FOOT, "stone"))
    out.append((rect(*SIDE, SIDE_DEEP, 0.62), BASE, FL, "stone"))
    out.append((rect(12.685, L + 0.28, 8.12, 9.23), BASE, YARD, "stone"))
    out.append((rect(0.0, L, 0.0, W), TC, TOP, None))
    out += [(rect(6.75, 9.50, 0.30, 5.00), PC, TC, None), (rect(9.65, 12.05, 0.62, 5.00), HC, TC, None),
            (rect(6.75, 10.75, 5.15, 9.47), BC, TC, None), (rect(10.75, 12.685, 7.90, 9.47), BC, TC, None), (rect(10.90, 12.05, 5.15, 7.75), SC, TC, None)]
    return out


# ---------------------------------------------------------------- the doors
# id (`hoek-` and a short name: shared/cornerCafe.mjs), what the game calls it, and its leaves: hinge (u, d), latch (u, d),
# the way it swings (+1 / -1) and how far, glass or not, its colours in and out.
BROWN, WHITE, GREEN, PALE = "#4b3120", "#eef0f0", "#2e4437", "#c9d1d6"
# Which way out is, by wall: (u, d).
OUT = {"porch": (-1, -1), "side_front": (0, -1), "yard": (1, 0)}


def leaf(a, b, swing, glass=False, color=BROWN, color_out=None, handle=True, thick=0.05, wide=1.6):
    return dict(a=a, b=b, swing=swing, glass=glass, color=color, color_out=color_out, handle=handle, thick=thick, wide=wide)


DOORS = [
    # The corner door: its hinges on the main street's side, open it stands along that wall.
    dict(id="hoek-front", name="café door", y=(FL, S_HEAD), wall="porch", open=True, leaves=[leaf(slant(S1, 0.05), slant(S0, 0.05), 1, True, BROWN, WHITE, wide=2.3)]),
    dict(id="hoek-side", name="side door", y=(FL, PORCH_TOP - 0.07), wall="side_front", leaves=[leaf((SIDE[0] + 0.07, 0.585), (SIDE[1] - 0.07, 0.585), 1, True, BROWN, PALE)]),
    dict(id="hoek-yard", name="door to the yard", y=(YARD, YARD + 1.98), wall="yard", leaves=[leaf((12.81, 9.08), (12.81, 8.27), -1, False, BROWN, GREEN)]),
    dict(id="hoek-back", name="door to the billiard room", y=(FL, DOOR), wall="middle", leaves=[leaf((10.60, 5.075), (9.80, 5.075), -1, True)]),
    dict(id="hoek-toilet1", name="toilet door", y=(FL, FL + 2.0), wall="wc_end", leaves=[leaf((11.00, 7.825), (11.75, 7.825), -1)]),
    dict(id="hoek-toilet2", name="toilet door", y=(FL, FL + 2.0), wall="wc_mid", leaves=[leaf((11.00, 6.49), (11.70, 6.49), -1)]),
]

# ---------------------------------------------------------------- the panes: breakable, each a thin sheet in its hole
# (u0, u1, d0, d1, y0, y1), where the town model has its glass (its frames have a bar in the middle of the wide ones).
Z0, Z1 = 0.14, 0.16


def _panes():
    out = []
    for (a, b, y0, y1), n, front in ((DISPLAY, 2, "u"), (SMALL1, 1, "u"), (SMALL2, 1, "u"), (WIDE, 2, "u"), (STREET1, 2, "d"), (STREET2, 2, "d")):
        for i in range(n):
            p, q = round(a + (b - a) * i / n, 4), round(a + (b - a) * (i + 1) / n, 4)
            out.append((p, q, Z0, Z1, y0, y1) if front == "u" else (Z0, Z1, p, q, y0, y1))
    return out


PANES = _panes()

# ---------------------------------------------------------------- what stands in the rooms
# Every thing by its kind, its middle and its turn in degrees (0: its front to -d, the square; 90: to +u). The kinds are
# drawn in tools/corner_cafe_things.py and tools/sparrenhof_things.py; what you walk into is here: `solid` boxes (half
# width along its own x, half depth, bottom and top over the floor), turned with it.
THINGS = []


def thing(kind, u, d, turn=0, solid=None, y=0.0, **more):
    THINGS.append(dict(kind=kind, u=u, d=d, turn=turn, y=y, solid=solid or [], **more))


# The bar: a long side before the back bar, a short one at the end that looks to the door; free at both ends.
BAR = dict(u0=4.62, u1=5.20, d0=3.10, d1=7.20, end=5.74, short=3.66, top=1.12)
thing("bar", 0, 0)
thing("back_bar", 6.55, 5.475, -90, solid=[(1.675, 0.21, 0, 0.94), (1.675, 0.12, 0.94, 2.6)])
for d in (3.78, 4.56, 5.34, 6.12, 6.90):
    thing("bar_stool", 4.24, d, 90)

# The long bench under the street's windows, four marble tables before it.
BENCH = (2.36, 8.76)
thing("wall_bench", 0.30, (BENCH[0] + BENCH[1]) / 2, 90, solid=[((BENCH[1] - BENCH[0]) / 2, 0.235, 0, 0.47)], long=round(BENCH[1] - BENCH[0], 3))
TABLES = (3.10, 4.70, 6.30, 7.90)
for i, d in enumerate(TABLES):
    thing("marble_table", 1.07, d, 90, solid=[(0.55, 0.30, 0, 0.75)], long=1.1, wide=0.6)
    for k, (dd, du, turn) in enumerate((((-0.27, 0.0, -90), (0.28, 0.05, -84)), ((-0.27, 0.06, -97), (0.27, 0.0, -90)), ((-0.25, 0.22, -78), (0.29, 0.02, -92)), ((-0.27, 0.0, -90),))[i]):
        thing("bentwood_chair", 1.70 + du, d + dd, turn)

# The stove before the chimney breast, somebody's own chair beside it, coal and wood at hand.
STOVE = 3.20
thing("chimney", STOVE, CHIMNEY[2])
thing("leuven_stove", STOVE, 8.42, 0, solid=[(0.25, 0.62, 0, 0.78)])
thing("rush_chair", 2.22, 8.20, 118, solid=[(0.28, 0.27, 0, 0.9)])
thing("bentwood_chair", 4.12, 8.10, -128, cushion=True)
thing("coal_scuttle", 2.62, 8.88, 20)
thing("log_basket", 3.80, 8.86, 0)

# By the display window: a round table; by the small windows: a short bench with a table to play cards at.
thing("round_table", 3.22, 1.34, 0, solid=[(0.36, 0.36, 0, 0.75)])
for turn in (62, 184, 300):
    thing("bentwood_chair", 3.22, 1.34, turn, out=0.62)
thing("wall_bench", 5.60, 0.30, 180, solid=[(0.88, 0.235, 0, 0.47)], long=1.76, back=False)
thing("marble_table", 5.62, 1.06, 0, solid=[(0.45, 0.29, 0, 0.75)], long=0.9, wide=0.58)
thing("bentwood_chair", 5.36, 1.66, 4)
thing("bentwood_chair", 5.92, 1.70, -9)
thing("umbrella_stand", 1.74, 0.50, 0, solid=[(0.12, 0.12, 0, 0.6)])

# Along the back wall: the nut machine, the frog game (a brass frog with an open mouth to throw discs at), the tall clock.
thing("nut_machine", 4.24, 9.30, 0, solid=[(0.14, 0.14, 0, 1.25)])
thing("frog_game", 5.10, 9.47, 0, solid=[(0.31, 0.27, 0, 0.9)])
thing("tall_clock", 6.12, 9.47, 0, solid=[(0.24, 0.13, 0, 2.15)])

# The card room: the table with its green cloth, the piano, the vogelpik (the village's own darts) with room before it to throw.
CARDS = (8.55, 1.62)
thing("card_table", *CARDS, 0, solid=[(0.42, 0.42, 0, 0.75)])
for turn in (0, 90, 180, 270):
    thing("bentwood_chair", *CARDS, turn + 4, out=0.68)
thing("piano", 9.50, 3.52, -90, solid=[(0.74, 0.31, 0, 1.28)])
thing("piano_stool", 8.62, 3.50, 0, solid=[(0.17, 0.17, 0, 0.5)])
thing("vogelpik", 7.42, 5.00, 0)
thing("small_tree", 7.10, 0.70, 0, solid=[(0.3, 0.3, 0, 1.7)], season="christmas")

# The passage: the stair behind its gate (nobody goes up), crates by the shut door, hooks and a mirror.
STAIR = dict(u0=11.15, u1=12.05, d0=1.55, going=0.215, rise=0.184, n=17)
thing("stair", 0, 0)
thing("crates", 11.72, 1.00, 90, solid=[(0.2, 0.29, 0, 0.93)], n=3)
thing("hat_stand", 9.65, 3.05, 90)

# The billiard room: the small Flemish billiard table with two pockets, a bench to watch from, cues, the counting frame.
BILLIARD = (8.62, 7.32)
thing("billiard", *BILLIARD, 0, solid=[(0.62, 1.15, 0, 0.86)])
thing("wall_bench", 6.75, 6.40, 90, solid=[(0.85, 0.21, 0, 0.47)], long=1.7, plain=True)
thing("cue_rack", 10.75, 6.55, -90)
thing("counting_frame", 10.75, 7.42, -90)
thing("crates", 11.35, 9.27, 0, solid=[(0.3, 0.2, 0, 0.62)], n=2)

# The toilet: a basin before, a pan with a cistern on high behind.
thing("wash_basin", 12.05, 7.18, -90, solid=[(0.2, 0.16, 0.55, 0.85)])
thing("wc_high", 11.55, 5.15, 180, solid=[(0.19, 0.3, 0, 0.42)])

# Who is there all the time (tools/cafe_people.py): on which seats, (u, d), the way they look (degrees, a chair's front to -d at
# 0) and how high the seat is; and who stands: behind the bar, and at the head of the billiard. Three play cards, their fourth
# chair is yours.
def _round(at, turn, out=0.68):
    a = math.radians(turn)
    return at[0] - out * math.sin(a), at[1] + out * math.cos(a), turn


GUESTS = [
    *[(*_round(CARDS, turn), 0.465) for turn in (4, 184, 274)],
    (0.62, 4.55, 90, 0.49), (1.70, 4.97, -90, 0.465),                  # over coffee at the second table
    (4.24, 5.34, 90, 0.84), (4.12, 8.10, -128, 0.48),                  # at the bar, and warm by the stove
]
STAFF = [(5.62, 5.05, -90, 0), (8.36, 8.93, 8, 0)]             # the last: 1 for a cook, in white

# What one walks into in the yard behind it, drawn by the town model (tools/town/houses.json `fittings`: kegs, crates, a wood
# stack, a cask under the downpipe, two tubs): rectangles on the plan, how high they are over the yard, what they are of. The
# yard ends at u 17.6, at the neighbour's annex (as drawn: the map data has it open), and goes on behind that, from d 11.4.
YARD_THINGS = [((13.32, 14.18, 7.86, 8.36), 0.52, "metal"), ((14.4, 16.0, 7.95, 8.46), 0.82, "oak"), ((16.25, 17.6, 8.1, 8.58), 1.3, "oak"),
               ((13.04, 13.54, 9.18, 9.68), 0.84, "oak"), ((20.9, 21.44, 11.43, 11.97), 0.75, "oak"), ((18.98, 19.52, 11.23, 11.77), 0.75, "oak")]

# Things whose `u, d` is the point on the wall they stand against; their front looks into the room.
AGAINST = {"back_bar", "wall_bench", "frog_game", "tall_clock", "piano", "vogelpik", "hat_stand", "cue_rack", "counting_frame", "wash_basin", "wc_high"}


def solids():
    """What you walk into of the furniture: outlines in (u, d), heights above the origin's ground."""
    out = []
    for t in THINGS:
        a = math.radians(t["turn"])
        c, s = math.cos(a), math.sin(a)
        for w, h, y0, y1 in t["solid"]:
            off = h if t["kind"] in AGAINST else 0.0         # from the wall into the room
            ring = [(t["u"] + x * c - z * s, t["d"] + x * s + z * c) for x, z in ((-w, -h - off), (w, -h - off), (w, h - off), (-w, h - off))]
            out.append((ring, FL + t["y"] + y0, FL + t["y"] + y1))
    b, s = BAR, STAIR
    out.append((rect(b["u0"], b["u1"], b["d0"], b["d1"]), FL, FL + b["top"]))
    out.append((rect(b["u1"], b["end"], b["d0"], b["short"]), FL, FL + b["top"]))
    out.append((rect(CHIMNEY[0] - 0.06, CHIMNEY[1] + 0.06, CHIMNEY[2] - 0.2, CHIMNEY[2]), FL + 1.36, FL + 1.45))     # the mantelshelf
    out.append((rect(s["u0"], s["u1"], s["d0"], 5.0), FL, HC))         # the stair behind its gate, up to the ceiling
    return out
