"""Where the furniture stands in the café at the church (code id `keet`), and what of it one walks into.

tools/keet.py calls `fittings(api)` and writes the blocks with the rooms into web/src/data/keet_rooms.json, which the page
and the server both read: walkers, shots and zombies stop at them. What it all looks like is tools/keet_rooms.py's and
tools/keet_things.py's, in the places given here. The seats (tools/cafe_people.py), the darts and the pool
(tools/toy_seats.py) lean on the same places.

The frame: u along the front from the west corner (0 to 5.73 m), v into the building (0 to 17.44 m), heights over the
floor. In the frame's own words west is u = 0 and south is the back (v grows). The doors' leaves and their sweeps are kept
free (tools/keet.py checks the doorways). Nothing whose top is over 0.95 m can be stood on: under the 2.75 m ceiling
a body of 1.8 m has no room there (tools/keet.py checks it too).
"""
import math

COUNTER = (2.20, 7.67, 2.80, 10.85)                    # the bar: its top reaches 5 cm further, over the guests' side
BAR_TOP, CANOPY = 1.14, (2.0, 2.75)                     # and what hangs over it (nobody stands on the bar)
STOOLS = [(3.10, 8.40), (3.10, 9.25), (3.10, 10.10)]    # their seats .76 high
BACK_BAR = (.30, 7.80, .90, 11.60, .94)
TAPS, TILL = (2.52, 9.0), (2.48, 10.4)
POOL = (1.38, 3.765, 3.62, 5.035, .80)                  # the pool table's rail; its cloth .745 high
STOVE, SCUTTLE = 2.30, (2.95, 7.25)                     # the stove's middle along the dividing wall
FRONT_TABLES = [(1.40, .68), (3.30, .68)]               # .6 square, a chair on either side of each
WALL_TABLES, WALL_TABLE = [11.30, 13.85], (4.63, 5.41, .6)      # along the lane's wall: from, to, half their length
WALL_CHAIRS = (4.83, 5.21)
ROUND = (3.95, 16.05)                                   # the regulars' round table, .475 all round, five chairs at .72
PANS, BASINS = [(2.125, 2.70), (.875, .30)], 15.9       # each toilet: its pan's middle, the side its basin hangs on
CRATES = (1.2, 12.9, 1.6, 13.2, .56)
SEAT, HIGH = .46, .76


def round_chairs():
    """The five chairs round the regulars' table: their place, and the way each looks."""
    out = []
    for k in range(5):
        t = math.pi / 2 + k * 2 * math.pi / 5
        out.append((ROUND[0] + .72 * math.cos(t), ROUND[1] + .72 * math.sin(t), -math.cos(t), -math.sin(t)))
    return out


def _away(room, u, v):
    """How far (u, v) lies outside a room's rectangle (0 inside)."""
    u0, v0, u1, v1 = room
    return math.hypot(max(u0 - u, 0, u - u1), max(v0 - v, 0, v - v1))


def fittings(api):
    def solid(u0, v0, u1, v1, y0, y1):
        um, vm = (u0 + u1) / 2, (v0 + v1) / 2
        api.solid(u0, v0, u1, v1, y0, y1, min(api.rooms, key=lambda n: _away(api.rooms[n], um, vm)))

    def seat(u, v, half, high):
        solid(u - half, v - half, u + half, v + half, 0, high)
    # --- the bar
    u0, v0, u1, v1 = COUNTER
    solid(u0, v0, u1 + .05, v1, 0, BAR_TOP)
    solid(u0, v0, u1 + .05, v1, *CANOPY)
    for u, v in STOOLS:
        seat(u, v, .18, HIGH)
    u0, v0, u1, v1, h = BACK_BAR
    solid(u0, v0, u1 + .02, v1, 0, h)
    # --- the front room
    u0, v0, u1, v1, h = POOL
    solid(u0, v0, u1, v1, 0, h)
    solid(STOVE - .3, 6.75, STOVE + .3, 7.55, 0, .9)
    solid(STOVE - .08, 7.28, STOVE + .08, 7.55, .9, 2.75)               # the pipe, up to the ceiling: no top to stand on
    solid(SCUTTLE[0] - .15, SCUTTLE[1] - .15, SCUTTLE[0] + .15, SCUTTLE[1] + .15, 0, .34)
    for u, v in FRONT_TABLES:
        solid(u - .3, v - .3, u + .3, v + .3, 0, .74)
        for s in (-1, 1):
            seat(u + s * .5, v, .21, SEAT)
    # --- the bar room's tables
    for v in WALL_TABLES:
        solid(WALL_TABLE[0], v - WALL_TABLE[2], 5.43, v + WALL_TABLE[2], 0, .74)
        for s in (-1, 1):
            for u in WALL_CHAIRS:
                seat(u, v + s * .76, .21, SEAT)
    u, v = ROUND
    solid(u - .34, v - .34, u + .34, v + .34, 0, .75)
    solid(u - .475, v - .2, u + .475, v + .2, 0, .75)
    solid(u - .2, v - .475, u + .2, v + .475, 0, .75)
    for u, v, _, _ in round_chairs():
        seat(u, v, .21, SEAT)
    # --- the toilets: each pan from wall to wall (no slot of 0.37 m beside it), and the basin's solid as far as the pan's:
    # the nook between them by the wall (0.47 m) would hold a player fast
    vb = 17.13
    for u, side in PANS:
        r = min(api.rooms.values(), key=lambda r: _away(r, u, 16.5))
        solid(r[0], vb - .56, r[2], vb + .01, 0, .83)
        out = side + .3 * (-1 if side > 2 else 1)
        solid(min(side, out), BASINS - .2, max(side, out), vb - .56, 0, .86)
    solid(*CRATES[:4], 0, CRATES[4])
