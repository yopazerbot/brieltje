"""The inside of the village church on the plan: its floors, walls, vaults, doors and windows, the stairs in the tower, and
where everything stands (Yoshi, 24 Dec 2026: "And make the church interior move the heli staircase").

Read by the tools that make the church, so what you see and what you walk into come from the same numbers:
- tools/church_access.py writes the blocks for walking, the doors and the rooms into web/shared/church.json, which the page
  and the server both read;
- tools/church.py, the outside: it hollows its brick and opens the west door for real;
- tools/church_rooms.py and tools/church_inside.py, the inside: what there is to see and its light;
- tools/church_glass.py, the pictures in the windows.

The plan follows the real church as public sources describe it (the heritage inventory, the parish plan's section): one nave
of four bays without aisles or columns, a transept with a crossing, a choir with a flat end, two sacristies, barrel vaults
with transverse arches and ribs over the crossing, an organ loft over the west door, and the tower half built into the nave.
The furniture is our own, after what stands in such a church. The stairs in the tower are made up: the way to the helicopters'
deck on the roof. No lettering, no people's names.

Axes, those of tools/church.py: u along the church towards the choir (its x), n to the north (its y), z above the model's
ground. Metres. Standard library only.
"""
import math
import random

ORIGIN, YAW = (521.51, -744.15), 2.525          # as web/shared/church.json places the model
_c, _s = math.cos(YAW), math.sin(YAW)
UVEC, NVEC = (_c, -_s), (-_s, -_c)


def P(u, n):
    """The game point (x, z) at u along the church and n to the north."""
    return (ORIGIN[0] + UVEC[0] * u + NVEC[0] * n, ORIGIN[1] + UVEC[1] * u + NVEC[1] * n)


def rect(u0, u1, n0, n1):
    return [(u0, n0), (u1, n0), (u1, n1), (u0, n1)]


# ---------------------------------------------------------------- floors
FL = 0.30                       # the porch, the nave and the transept: level with the west door's sill
STEP1, STEP2, CHOIR = 0.46, 0.62, 0.78
ALTAR1, ALTAR = 0.94, 1.10      # the high altar's two steps
LOFT = 3.40                     # the organ loft, and the tower's floor behind it
CHAMBER = 12.70                 # the bell chamber: level with the roof walk

# ---------------------------------------------------------------- the rooms' inner faces
TW = (-17.96, -13.90, -2.02, 2.02)              # the tower's hollow
PORCH_N = 1.07                                  # half the porch's width: the stair climbs behind its south partition
PART = 0.06                                     # a partition's thickness
WEST = -13.68                                   # the nave's west wall
NAVE = (WEST, 1.04, -4.775, 4.775)
TRANSEPT = (1.04, 7.82, -7.80, 7.80)
CROSS = 4.43                                    # the crossing's middle
CHOIR_R = (8.48, 13.83, -2.95, 2.95)
SAC = (8.48, 13.80, 3.67, 7.65)                 # a sacristy, north (the south one mirrored)
SAC_TOP = 3.80                                  # under the outer roof's foot (3.84), over the windows (3.60)
NICHE = dict(u0=-15.08, n0=2.95, n1=4.55, spring=4.55, top=5.35)    # the tall niches beside the tower, in the west wall
ARCH = dict(half=2.87, spring=6.50, top=9.37)                       # the choir's arch, in the wall u 7.82 to 8.48
PLATFORM_N = 2.87                               # half the width of the choir's floor before the arch
STEP_U = (5.95, 6.55, 6.95)                     # where the steps up to the choir start
ALTAR_U = (11.10, 11.45)
ALTAR_N = 2.30                                  # half the width of the high altar's steps


# ---------------------------------------------------------------- the vaults: segments of a circle
def segment(half, foot, top):
    """(radius, height of the centre) of the arc over +-half from `foot` up to `top`."""
    rise = top - foot
    r = (half * half + rise * rise) / (2 * rise)
    return r, top - r


NAVE_V = (4.775, 6.60, 9.70)
TR_V = (3.39, 6.60, 9.70)
CHOIR_V = (2.95, 7.55, 9.90)


def arc(v, t):
    """The height of the arc `v` (half, foot, top) at t from its middle; its foot beyond it."""
    half, foot, top = v
    if abs(t) >= half:
        return foot
    r, c = segment(half, foot, top)
    return c + math.sqrt(max(r * r - t * t, 0.0))


def nave_vault(n):
    return arc(NAVE_V, n)


def transept_vault(u):
    return arc(TR_V, u - CROSS)


def choir_vault(n):
    return arc(CHOIR_V, n)


def ceiling(u, n):
    """The vault over (u, n) in the nave, the transept, the crossing or the choir."""
    if u >= CHOIR_R[0]:
        return choir_vault(n)
    if u <= TRANSEPT[0]:
        return nave_vault(n)
    if abs(n) >= NAVE[3]:
        return transept_vault(u)
    return max(nave_vault(n), transept_vault(u))


BAYS = (-10.85, -7.45, -4.05)                   # the transverse arches between the nave's windows

# ---------------------------------------------------------------- the windows, as tools/church.py has them outside
# `side` is the wall ('n', 's', 'e', 'w'), `at` its middle along the wall, `glass` how far from the axis (or along u) the
# glass stands, `face` the wall's inner face; z0 the sill, w and h the opening, rise its arch.
WINDOWS = []


def window(kind, side, at, z0, w, h, rise, glass, face, splay):
    WINDOWS.append(dict(kind=kind, side=side, at=at, z0=z0, w=w, h=h, rise=rise, glass=glass, face=face, splay=splay))


for _side in ("n", "s"):
    for _u in (-12.55, -9.15, -5.75, -2.35):
        window("nave", _side, _u, 2.9, 1.45, 2.8, 0.22, 5.42 - 0.2, 4.775, 0.16)
for _side in ("n", "s"):
    window("transept", _side, CROSS, 3.6, 2.05, 3.7, 0.28, 8.49 - 0.2, 7.80, 0.16)
for _side in ("n", "s"):
    window("choir", _side, 12.0, 5.7, 1.0, 1.75, 0.16, 3.67 - 0.2, 2.95, 0.12)
for _side in ("n", "s"):
    for _u in (10.25, 12.45):
        window("sacristy", _side, _u, 1.95, 0.9, 1.65, 0.12, 8.0 - 0.2, 7.65, 0.05)
for _n in (5.85, -5.85):
    window("sacristy", "e", _n, 1.95, 0.9, 1.65, 0.12, 14.15 - 0.2, 13.80, 0.05)
for _n in (0.42, -0.42):
    window("tower", "w", _n, 5.6, 0.55, 1.55, 0.275, -18.18 + 0.2, TW[0], 0.0)

# Two slits in the tower's sides, open to the air, at the eye's height for who climbs past (treads 27 and 56): the village
# lies outside.
SLITS = [dict(side="n", at=-16.62, z0=6.15, z1=7.1, w=0.18), dict(side="s", at=-16.76, z0=11.12, z1=12.07, w=0.18)]
# The belfry's openings with their louvres (tools/church.py): two a side, but for the side of the roof walk.
BELFRY = [dict(side=_side, at=_m if _side == "w" else round(-15.93 + _m, 2), z0=13.3, z1=14.87, w=0.82) for _m in (-0.63, 0.63) for _side in ("w", "s", "n")]

# Where each window lies on the picture of the glass (tools/church_glass.py): left, top, width and height in its dots, the sill
# at the bottom. The sacristies' windows share one, and the tower's.
GLASS_SIZE, GLASS_DENS = 2048, 240              # the picture's side, its dots a metre
_SLOTS = {"nave": [(4 + 352 * (i % 4), 4 + 676 * (i // 4)) for i in range(8)], "transept": [(1412, 4), (1412, 900)], "choir": [(4, 1360), (252, 1360)],
          "sacristy": [(500, 1360)] * 6, "tower": [(724, 1360)] * 2}
for _w in WINDOWS:
    _w["glass_at"] = (*_SLOTS[_w["kind"]].pop(0), round(_w["w"] * GLASS_DENS), round(_w["h"] * GLASS_DENS))

# ---------------------------------------------------------------- the openings between the rooms
FRONT = dict(n=1.08, top=2.95)                                  # the west door (tools/church_access.py opens the brick)
PORTAL = dict(n=0.90, top=2.75)                                 # from the porch into the nave
# Into the stairs, from the nave: high enough for a head on the third step, which is that near.
TOWER_DOOR = dict(n0=-1.98, n1=-1.12, top=2.65)
CLOSET_DOOR = dict(n0=1.12, n1=1.98, top=2.65)                  # its twin on the other side: drawn only, nothing behind it
LOFT_ARCH = dict(half=1.30, spring=5.30, top=6.60)              # from the tower to the loft
SAC_DOOR = dict(u0=10.10, u1=11.15, top=2.88)
ROOF_EXIT = dict(n=1.02, z0=CHAMBER, top=15.05)

# ---------------------------------------------------------------- the loft
LOFT_U, LOFT_N = -11.90, 2.95                                   # its edge over the nave, half its width
LOFT_UNDER = 3.12
LOFT_ROUND = 0.45                                               # its two corners' radius
ORGAN = dict(u0=-12.88, u1=-12.18, n=1.30, top=8.70)

# ---------------------------------------------------------------- the stairs in the tower
# Round an open well, clockwise as seen from above: up along the south wall from the nave, past the loft's floor, round and
# up past the clock's works to the bells, and level out onto the roof walk. 72 risers of 17.2 cm, treads of 24 cm.
WELL = (-17.01, -14.85, -1.07, 1.07)
RISERS = 72
RISE = (CHAMBER - FL) / RISERS
LANDING = 18                                                    # this tread is a landing, level with the loft


def tread_top(k):
    return FL + RISE * k


def _fan(corner, square, a0, a1, parts):
    """The winding treads round an inner corner: the square's part between two bearings (degrees), in `parts` wedges."""
    (cx, cy), (x0, x1, y0, y1) = corner, square

    def edge(a):
        dx, dy = math.cos(math.radians(a)), math.sin(math.radians(a))
        t = min([(b - o) / d for o, d, bs in ((cx, dx, (x0, x1)), (cy, dy, (y0, y1))) for b in bs if abs(d) > 1e-9 and (b - o) / d > 1e-6])
        return (cx + dx * t, cy + dy * t)

    out = []
    for i in range(parts):
        a, b = a0 + (a1 - a0) * i / parts, a0 + (a1 - a0) * (i + 1) / parts
        ring = [(cx, cy), edge(a)]
        # The square's own corner, when it lies between the two bearings.
        far = (x0 if abs(x0 - cx) > abs(x1 - cx) else x1, y0 if abs(y0 - cy) > abs(y1 - cy) else y1)
        c = math.degrees(math.atan2(far[1] - cy, far[0] - cx))
        lo, hi = sorted((a, b))
        while c < lo - 1e-6:
            c += 360
        if lo + 1e-6 < c < hi - 1e-6:
            ring.append(far)
        ring.append(edge(b))
        out.append(ring)
    return out


def treads():
    """Every tread: {k, top, ring, at (its middle to walk on), way (up it)}, the bell chamber's floor left out."""
    x0, x1, y0, y1 = TW
    wx0, wx1, wy0, wy1 = WELL
    out = []

    def add(ring, at, way):
        k = len(out) + 1
        out.append(dict(k=k, top=tread_top(k), ring=ring, at=at, way=way))

    def flight(axis, a, b, lo, hi, count):
        """`count` treads from a to b along u ('u') or n ('n'), between lo and hi across."""
        for i in range(count):
            p, q = a + (b - a) * i / count, a + (b - a) * (i + 1) / count
            m = (p + q) / 2
            if axis == "u":
                add(rect(min(p, q), max(p, q), lo, hi), (m, (lo + hi) / 2), (math.copysign(1, b - a), 0))
            else:
                add(rect(lo, hi, min(p, q), max(p, q)), ((lo + hi) / 2, m), (0, math.copysign(1, b - a)))

    def corner(at, square, a0, a1, parts=3):
        for i, ring in enumerate(_fan(at, square, a0, a1, parts)):
            a = math.radians(a0 + (a1 - a0) * (i + 0.5) / parts)
            add(ring, (at[0] + 0.5 * math.cos(a), at[1] + 0.5 * math.sin(a)), (math.sin(a), -math.cos(a)))

    sw, nw, ne, se = (wx0, wy0), (wx0, wy1), (wx1, wy1), (wx1, wy0)
    q_sw, q_nw, q_ne, q_se = (x0, wx0, y0, wy0), (x0, wx0, wy1, y1), (wx1, x1, wy1, y1), (wx1, x1, y0, wy0)
    flight("u", x1, wx0, y0, wy0, 13)                       # 1 to 13, west along the south wall
    corner(sw, q_sw, 270, 180)                              # 14 to 16
    flight("n", wy0, -0.83, x0, wx0, 1)                     # 17
    add(rect(x0, wx0, -0.83, 0.12), ((x0 + wx0) / 2, -0.355), (0, 1))   # 18: the landing
    flight("n", 0.12, wy1, x0, wx0, 4)                      # 19 to 22, north
    corner(nw, q_nw, 180, 90)                               # 23 to 25
    flight("u", wx0, wx1, wy1, y1, 9)                       # 26 to 34, east
    corner(ne, q_ne, 90, 0)                                 # 35 to 37
    flight("n", wy1, wy0, wx1, x1, 9)                       # 38 to 46, south, over the loft's arch
    corner(se, q_se, 0, -90)                                # 47 to 49
    flight("u", wx1, wx0, y0, wy0, 9)                       # 50 to 58, west
    corner(sw, q_sw, 270, 180)                              # 59 to 61
    flight("n", wy0, wy1, x0, wx0, 9)                       # 62 to 70, north
    add(rect(x0, wx0, wy1, y1), ((x0 + wx0) / 2, (wy1 + y1) / 2), (1, 0))   # 71: the last corner, one step under the floor
    assert len(out) == RISERS - 1
    return out


TREADS = treads()
# The tower's floor level with the loft: over the porch and under the well, open over the first flight. LOW_N: where the
# flight along the north wall is high enough to walk under. HEAD_U: where it begins over the first flight, 2.2 m over the
# tread there: a body on its way down doesn't meet it with its head.
LOW_N = -15.80
HEAD_U = -14.40
LOFT_FLOOR = [rect(WELL[0], TW[1], WELL[2], WELL[3]), rect(HEAD_U, TW[1], TW[2], WELL[2]), rect(LOW_N, TW[1], WELL[3], TW[3]),
              rect(TW[1], WEST, -LOFT_ARCH["half"], LOFT_ARCH["half"])]
CHAMBER_FLOOR = [rect(WELL[0], TW[1], WELL[3], TW[3]), rect(WELL[1], TW[1], WELL[2], WELL[3]), rect(WELL[0], TW[1], TW[2], WELL[2])]
# Where the open edges have a rail: (from, to, foot height from, foot height to). Along a flight it climbs with the treads.
_x0, _x1, _n0, _n1 = WELL
RAILS = [
    ((_x0, 0.36), (_x0, _n1), 20, 22), ((_x0, _n1), (_x1, _n1), 26, 34), ((_x1, _n1), (_x1, _n0), 38, 46),
    ((_x1, _n0), (_x0, _n0), 50, 58), ((_x0, _n0), (_x0, _n1), 62, 70),
]
LEVEL_RAILS = [
    ((_x0, _n0), (HEAD_U, _n0), LOFT), ((HEAD_U, _n0), (HEAD_U, TW[2]), LOFT),
    ((_x0, _n1), (_x1, _n1), CHAMBER), ((_x1, _n1), (_x1, _n0), CHAMBER), ((_x1, _n0), (_x0, _n0), CHAMBER), ((_x0, _n0), (_x0, TW[2]), CHAMBER),
]
POSTS = [(x, n) for x in (_x0, _x1) for n in (_n0, _n1)]       # the well's four oak posts, from the ground to the chamber's rail

# ---------------------------------------------------------------- the rooms as the game names them (web/src/i18n.ts)
# id, outline (u0, u1, n0, n1), floor, what it is made of (footsteps). The floors to walk on, each a block of its own.
ROOMS = [
    ("church-porch", (-18.02, WEST, -PORCH_N, PORCH_N), FL, "floor_tile"),
    ("church-tower", (TW[1], WEST, TOWER_DOOR["n0"], TOWER_DOOR["n1"]), FL, "floor_tile"),
    ("church-nave", (WEST, NAVE[1], NAVE[2], NAVE[3]), FL, "floor_tile"),
    ("church-nave", (NICHE["u0"], WEST, NICHE["n0"], NICHE["n1"]), FL, "floor_tile"),
    ("church-nave", (NICHE["u0"], WEST, -NICHE["n1"], -NICHE["n0"]), FL, "floor_tile"),
    ("church-transept", (NAVE[1], STEP_U[0], TRANSEPT[2], TRANSEPT[3]), FL, "floor_tile"),
    ("church-transept", (STEP_U[0], TRANSEPT[1], PLATFORM_N, TRANSEPT[3]), STEP1, "floor_tile"),
    ("church-transept", (STEP_U[0], TRANSEPT[1], TRANSEPT[2], -PLATFORM_N), STEP1, "floor_tile"),
    ("church-choir", (STEP_U[0], STEP_U[1], -PLATFORM_N, PLATFORM_N), STEP1, "floor_tile"),
    ("church-choir", (STEP_U[1], STEP_U[2], -PLATFORM_N, PLATFORM_N), STEP2, "carpet"),
    ("church-choir", (STEP_U[2], CHOIR_R[0], -PLATFORM_N, PLATFORM_N), CHOIR, "carpet"),
    ("church-choir", (CHOIR_R[0], CHOIR_R[1], CHOIR_R[2], CHOIR_R[3]), CHOIR, "carpet"),
    ("church-choir", (ALTAR_U[0], ALTAR_U[1], -ALTAR_N, ALTAR_N), ALTAR1, "carpet"),
    ("church-choir", (ALTAR_U[1], CHOIR_R[1], -ALTAR_N, ALTAR_N), ALTAR, "carpet"),
    ("church-sacristy", (SAC[0], SAC[1], SAC[2], SAC[3]), CHOIR, "floor_tile"),
    ("church-sacristy", (SAC[0], SAC[1], -SAC[3], -SAC[2]), CHOIR, "floor_tile"),
    ("church-sacristy", (SAC_DOOR["u0"], SAC_DOOR["u1"], CHOIR_R[3], SAC[2]), CHOIR, "floor_tile"),
    ("church-sacristy", (SAC_DOOR["u0"], SAC_DOOR["u1"], -SAC[2], CHOIR_R[2]), CHOIR, "floor_tile"),
]
# Where one is inside, for the game (light, sound, rain): the rooms' outlines, walls between them left out.
INSIDE = [
    (TW[0], TW[1], TW[2], TW[3]), (TW[1], WEST, -LOFT_ARCH["half"], LOFT_ARCH["half"]), (TW[1], WEST, TOWER_DOOR["n0"], TOWER_DOOR["n1"]),
    NAVE, (NICHE["u0"], WEST, NICHE["n0"], NICHE["n1"]), (NICHE["u0"], WEST, -NICHE["n1"], -NICHE["n0"]),
    TRANSEPT, (TRANSEPT[1], CHOIR_R[0], -ARCH["half"], ARCH["half"]), CHOIR_R,
    SAC, (SAC[0], SAC[1], -SAC[3], -SAC[2]),
    (SAC_DOOR["u0"], SAC_DOOR["u1"], CHOIR_R[3], SAC[2]), (SAC_DOOR["u0"], SAC_DOOR["u1"], -SAC[2], CHOIR_R[2]),
]

# ---------------------------------------------------------------- the doors
# id (`church-` and a short name: web/shared/church.mjs), what the game calls it, its height, and its leaves: hinge (u, n),
# latch (u, n), the way the leaf points when it stands open, its colour.
OAK_DARK, OAK_BROWN, WHITE = "#4b3a2b", "#664e3a", "#e9e5dc"
EAST, WESTWARD, NORTH, SOUTH = (1, 0), (-1, 0), (0, 1), (0, -1)


def leaf(a, b, to, color, thick=0.06, handle=True):
    return dict(a=a, b=b, to=to, color=color, thick=thick, handle=handle)


def swing(l):
    """How far a leaf turns when it opens, in radians as the game turns it: (u, n) is the mirror image of its (x, z)."""
    a = math.atan2(l["b"][1] - l["a"][1], l["b"][0] - l["a"][0])
    b = math.atan2(l["to"][1], l["to"][0])
    return -math.atan2(math.sin(b - a), math.cos(b - a))


DOORS = [
    dict(id="church-front", name="church door", y=(FL, FRONT["top"]), open=True, look="boards",
         leaves=[leaf((-18.02, 1.03), (-18.02, 0.0), EAST, WHITE, 0.07), leaf((-18.02, -1.03), (-18.02, 0.0), EAST, WHITE, 0.07)]),
    dict(id="church-porch", name="inner church door", y=(FL, PORTAL["top"]), open=True, look="panels",
         leaves=[leaf((-13.86, 0.90), (-13.86, 0.0), WESTWARD, OAK_BROWN), leaf((-13.86, -0.90), (-13.86, 0.0), WESTWARD, OAK_BROWN)]),
    dict(id="church-tower", name="door to the church tower", y=(FL, TOWER_DOOR["top"]), open=True, look="panels",
         leaves=[leaf((-13.72, TOWER_DOOR["n0"]), (-13.72, TOWER_DOOR["n1"]), EAST, OAK_DARK)]),
    dict(id="church-sacn", name="sacristy door", y=(CHOIR, SAC_DOOR["top"]), look="panels",
         leaves=[leaf((SAC_DOOR["u1"], 3.60), (SAC_DOOR["u0"], 3.60), NORTH, OAK_BROWN)]),
    dict(id="church-sacs", name="sacristy door", y=(CHOIR, SAC_DOOR["top"]), look="panels",
         leaves=[leaf((SAC_DOOR["u1"], -3.60), (SAC_DOOR["u0"], -3.60), SOUTH, OAK_BROWN)]),
]

# ---------------------------------------------------------------- what stands in the church
# Every thing by its kind, its middle (or the point on the wall it stands against), the height of its foot and its turn in
# degrees (0: its front to the south, 90 to the choir, 180 to the north, -90 to the tower). The kinds are drawn in
# tools/church_things.py; what you walk into is here: `solid` boxes in the thing's own axes (x0, x1, z0, z1, y0, y1): x to
# its side, z to its back (its front looks to -z), y over its foot.
THINGS = []


def thing(kind, u, n, y=FL, turn=0, solid=(), **more):
    THINGS.append(dict(kind=kind, u=u, n=n, y=y, turn=turn, solid=list(solid), **more))


# The chairs: two blocks beside the middle aisle, a way along the walls. They are moved for every feast and by everyone who sits
# down: each stands a little its own way, their wood is of three or four ages, the last row has gaps, and what is over stands
# upside down on others under the loft.
ROW_PITCH, ROW_FIRST, ROWS = 1.15, -10.20, 13
CHAIR_W, ROW_N0 = 0.4833, 0.75
CHAIR_D, CHAIR_H = 0.23, 0.86                   # half its depth, its back's height


def chair_rows():
    """(u, side, chairs in it): beside the pulpit two rows are shorter, for the way past it; the last one has room left."""
    out = []
    for i in range(ROWS):
        u = ROW_FIRST + ROW_PITCH * i
        for side in (1, -1):
            out.append((round(u, 3), side, (5 if side > 0 else 3) if i == 0 else 4 if side < 0 and -0.5 < u < 2.0 else 6))
    return out


_rnd = random.Random(24)
CUSHIONS = ((12, 1, 1), (12, 1, 2), (12, -1, 0), (11, -1, 2), (11, 1, 4), (10, -1, 1))       # row, side, chair: a few near the front
for _i, (_u, _side, _count) in enumerate(chair_rows()):
    for _k in range(_count):
        _t = _rnd.gauss(0, 1.3) if _rnd.random() > 0.09 else _rnd.choice((-1, 1)) * _rnd.uniform(4, 9)
        _a, _b = round(_u + _rnd.uniform(-0.014, 0.014), 3), round(_side * (ROW_N0 + CHAIR_W * (_k + 0.5)) + _rnd.uniform(-0.008, 0.008), 3)
        thing("chair", _a, _b, FL, round(90 + _t, 1), tone=_rnd.choice((0, 0, 0, 1, 1, 1, 2, 2, 3)))
        if (_i // 2, _side, _k) in CUSHIONS:
            thing("cushion", _a, _b, FL + 0.464, round(90 + _t + _rnd.uniform(-4, 4), 1), colour=_rnd.choice(("wine", "wine", "blue_cloth")))
for _u, _tone in ((-12.62, 1), (-12.12, 2)):
    thing("chair_stack", _u, NAVE[3] - 0.30, FL, 0, tone=_tone, solid=[(-0.23, 0.23, -0.28, 0.27, 0, 0.96)])

# The nave's walls: statues on consoles between the windows, the way of the cross under them, brackets with candles.
for _i, _u in enumerate(BAYS):
    for _side in (1, -1):
        thing("saint", _u, _side * NAVE[3], 3.05, 0 if _side > 0 else 180, who=_i * 2 + (0 if _side > 0 else 1))
        thing("bracket", _u, _side * NAVE[3], 2.25, 0 if _side > 0 else 180)
STATIONS = [("n", u) for u in (-2.35, -5.75, -9.15, -12.55)] + [("s", u) for u in (-12.55, -9.15, -5.75, -2.35)]
for _i, (_side, _u) in enumerate(STATIONS):
    thing("station", _u, NAVE[3] if _side == "n" else NAVE[2], 2.10, 0 if _side == "n" else 180, number=_i + 3)
for _i, _u in enumerate((6.75, 2.10)):
    thing("station", _u, TRANSEPT[3], 2.10, 0, number=_i)
thing("station", TRANSEPT[0], 7.10, 2.95, 90, number=2)
thing("station", TRANSEPT[0], -7.30, 2.10, 90, number=11)
for _i, _u in enumerate((2.10, 6.75)):
    thing("station", _u, TRANSEPT[2], 2.10, 180, number=12 + _i)
thing("crucifix", -0.55, NAVE[2], 2.05, 180)

# Under the loft: holy water at the door, the font in the north niche, the patron saint's corner in the south one.
for _side in (1, -1):
    thing("stoup", WEST, _side * 2.46, 1.05, 90)
thing("font", -14.38, 3.75, FL, 90, solid=[(-0.42, 0.42, -0.42, 0.42, 0, 1.12)])
thing("saint", NICHE["u0"], 3.75, 2.75, 90, who=6)
thing("saint", NICHE["u0"], -3.75, 2.75, 90, who=7)
thing("table_leaflets", -14.72, -3.75, FL, 90, solid=[(-0.60, 0.60, -0.30, 0.30, 0, 0.78)])

# The loft: the organ before the tower's arch, its console at its south side, a few chairs for the singers.
thing("organ", ORGAN["u0"], 0.0, LOFT, 90, solid=[(-ORGAN["n"], ORGAN["n"], -0.95, 0.0, 0, ORGAN["top"] - LOFT)])
thing("organ_bench", -12.55, -1.92, LOFT, 180, solid=[(-0.36, 0.36, -0.14, 0.14, 0, 0.55)])
for _u, _n in ((-12.35, 1.75), (-12.35, 2.35), (-13.05, 2.55)):
    thing("chair", _u, _n, LOFT, 90, tone=2, solid=[(-0.20, 0.20, -0.20, 0.20, 0, 0.86)])

# The pulpit, in the corner of the nave and the transept, its stairs along the transept's west wall.
PULPIT = dict(u=1.30, n=-4.08, r=0.60, floor=2.00, rim=3.02, n0=-4.58, n1=-6.74, w0=1.04, w1=1.94, steps=9)
PULPIT_OPEN = (5, 6)                            # the two of its eight sides (from the choir's side round by the north) open to its stairs
thing("pulpit", PULPIT["u"], PULPIT["n"], FL, 90)

# The transept: a confessional under each window, the crib in the north arm, the candles before Mary's altar.
for _side in (1, -1):
    thing("confessional", CROSS, _side * TRANSEPT[3], FL, 0 if _side > 0 else 180, solid=[(-1.45, 1.45, -0.95, 0, 0, 2.75)])
    thing("side_altar", TRANSEPT[1], _side * 5.48, STEP1 + 0.15, -90, side=_side, solid=[(-1.0, 1.0, -0.62, 0, 0, 1.0)])
    thing("rail", STEP_U[0] + 0.245, _side * 2.525, STEP1, -90, long=2.15, solid=[(-1.075, 1.075, -0.175, 0.175, 0, 0.78)])
    thing("saint", TRANSEPT[1], _side * 3.62, 3.05, -90, who=8 if _side > 0 else 9)
    thing("bracket", TRANSEPT[1], _side * 7.05, 2.25, -90)
thing("candle_stand", 5.35, 5.48, FL, -90, solid=[(-0.60, 0.60, -0.26, 0.26, 0, 1.0)])
thing("kneeler", 4.55, 5.48, FL, 90, solid=[(-0.32, 0.32, -0.30, 0.30, 0, 0.85)])

# The choir.
thing("lectern", 7.32, -2.18, CHOIR, -90, solid=[(-0.27, 0.27, -0.23, 0.23, 0, 1.15)])
thing("ambo", 7.32, 2.18, CHOIR, -90, solid=[(-0.30, 0.30, -0.25, 0.25, 0, 1.1)])
thing("altar_table", 9.30, 0.0, CHOIR, -90, solid=[(-0.95, 0.95, -0.40, 0.40, 0, 0.97)])
for _side in (1, -1):
    thing("stalls", 9.25, _side * CHOIR_R[3], CHOIR, 0 if _side > 0 else 180, long=1.42, solid=[(-0.71, 0.71, -0.55, 0, 0, 0.98)])
    thing("candle_angel", 12.50, _side * 2.36, ALTAR, -90, side=_side, solid=[(-0.24, 0.24, -0.24, 0.24, 0, 1.9)])
    thing("bracket", 8.95, _side * CHOIR_R[3], 3.05, 0 if _side > 0 else 180)
thing("high_altar", CHOIR_R[1], 0.0, ALTAR, -90, solid=[(-1.36, 1.36, -1.03, 0, 0, 1.0), (-1.6, 1.6, -0.42, 0, 1.0, 3.2)])
thing("sanctuary_lamp", 11.25, 1.75, 3.35, 0)
thing("paschal_candle", 7.62, 2.62, CHOIR, 0, solid=[(-0.16, 0.16, -0.16, 0.16, 0, 1.3)])
thing("choir_painting", CHOIR_R[1], 0.0, 5.75, -90)

# The sacristies: where the priest dresses (south), and the room for flowers, candles and what the feasts need (north).
thing("vestment_chest", 11.35, -SAC[3], CHOIR, 180, solid=[(-0.95, 0.95, -0.75, 0, 0, 1.0)])
thing("wardrobe", 9.10, -SAC[3], CHOIR, 180, solid=[(-0.55, 0.55, -0.6, 0, 0, 2.15)])
thing("table_plain", 12.55, -4.75, CHOIR, 0, solid=[(-0.65, 0.65, -0.38, 0.38, 0, 0.76)])
thing("chair", 12.55, -5.35, CHOIR, 180, tone=3, solid=[(-0.20, 0.20, -0.20, 0.20, 0, 0.86)])
thing("cupboard", SAC[0], 5.7, CHOIR, 90, solid=[(-0.95, 0.95, -0.45, 0, 0, 2.05)])
thing("table_plain", 11.35, SAC[3] - 0.42, CHOIR, 0, flowers=True, solid=[(-0.65, 0.65, -0.38, 0.38, 0, 0.76)])
thing("ladder", 13.62, 5.0, CHOIR, -90, solid=[(-0.24, 0.24, -0.30, 0, 0, 2.3)])

# The tower: the bell rope in the porch, a lantern at the stairs' foot, the clock's works in the well, the bells over it.
ROPE = (-15.35, 0.82)
thing("bell_rope", ROPE[0], ROPE[1], FL, 0)
CLOCK = dict(u=-15.18, n=0.0, z=6.95)
thing("clock_works", CLOCK["u"], CLOCK["n"], CLOCK["z"], 90)
BELLS = [dict(u=-16.38, n=0.0, r=0.56, mouth=13.42), dict(u=-15.32, n=0.0, r=0.42, mouth=13.62)]
thing("bells", (WELL[0] + WELL[1]) / 2, 0.0, CHAMBER, 0)
# What a church keeps in its tower, at the landing by the loft: the old boards for the hymns, empty; a chest, two lanterns on
# poles for the procession, a rolled runner; ropes on a hook at the first turn.
thing("hymn_board", TW[0], -0.56, LOFT + 0.72, 90)
thing("hymn_board", -16.42, WELL[3] - 0.10, LOFT, 0, lean=9)
thing("hymn_board", -16.16, WELL[3] - 0.20, LOFT, 4, lean=12)
thing("tower_store", TW[1] - 0.66, TW[3], LOFT, 0, solid=[(-0.42, 0.66, -0.50, 0, 0, 0.52)])
thing("rope_coil", TW[0], -1.52, 3.95, 90)

# Christmas: the crib with its stable, two trees by the choir's arch and one by the crib, the wreath over the crossing.
thing("crib", TRANSEPT[0], 6.12, FL, 90, season="christmas", solid=[(-1.30, 1.30, -1.35, 0, 0, 1.1)])
for _side in (1, -1):
    thing("tree", 7.18, _side * 3.55, STEP1, 0, high=2.7, season="christmas", solid=[(-0.42, 0.42, -0.42, 0.42, 0, 2.3)])
thing("tree", 1.62, 4.86, FL, 0, high=1.9, season="christmas", solid=[(-0.30, 0.30, -0.30, 0.30, 0, 1.6)])
thing("wreath", CROSS, 0.0, 4.65, 0, season="christmas")


def own(t, x, z):
    """A point (x, z) of a thing's own axes on the plan."""
    a = math.radians(t["turn"])
    c, s = math.cos(a), math.sin(a)
    return (t["u"] + x * c - z * s, t["n"] + x * s + z * c)


def octagon(u, n, r, turn=22.5):
    return [(u + r * math.cos(math.radians(turn + 45 * k)), n + r * math.sin(math.radians(turn + 45 * k))) for k in range(8)]


def furniture():
    """What you walk into of the furniture: (outline, y0, y1, material, name, season) over the model's ground."""
    out = []
    for u, side, count in chair_rows():
        n0, n1 = ROW_N0, ROW_N0 + CHAIR_W * count
        lo, hi = sorted((side * n0, side * n1))
        out.append((rect(u - CHAIR_D, u + CHAIR_D, lo, hi), FL, FL + CHAIR_H, "oak", "church-chairs", None))
    for t in THINGS:
        for x0, x1, z0, z1, y0, y1 in t["solid"]:
            ring = [own(t, x, z) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]
            out.append((ring, t["y"] + y0, t["y"] + y1, "oak", "church-furniture", t.get("season")))
    # The side altars' step, the pulpit's foot, tub and stairs.
    for side in (1, -1):
        lo, hi = sorted((side * 4.28, side * 6.68))
        out.append((rect(6.62, TRANSEPT[1], lo, hi), FL, STEP1 + 0.15, "old_floor", "church-floor", None))
    return out


def pulpit_blocks():
    """The pulpit for walking: its foot, its tub's floor and sides with the way in from the stairs, the steps, their rail."""
    p = PULPIT
    out = [(octagon(p["u"], p["n"], 0.22), FL, p["floor"] - 0.45, "oak", "church-furniture", None),
           (octagon(p["u"], p["n"], p["r"], 0), p["floor"] - 0.45, p["floor"], "oak", "church-pulpit", None)]
    ring = octagon(p["u"], p["n"], p["r"] + 0.05, 0)
    inner = octagon(p["u"], p["n"], p["r"] - 0.02, 0)
    for k in range(8):
        a, b, c, d = ring[k], ring[(k + 1) % 8], inner[(k + 1) % 8], inner[k]
        if k in PULPIT_OPEN:
            continue                            # open to the south: the stairs arrive here
        out.append(([a, b, c, d], p["floor"], p["rim"], "oak", "church-furniture", None))
    rise, going = (p["floor"] - FL) / p["steps"], (p["n0"] - p["n1"]) / p["steps"]
    for k in range(p["steps"]):                 # from the foot (south) up to the tub (north)
        lo = p["n1"] + going * k
        out.append((rect(p["w0"], p["w1"] - 0.06, lo, lo + going + (0.12 if k == p["steps"] - 1 else 0)), FL if k < 3 else FL + rise * (k + 1) - 0.4,
                    FL + rise * (k + 1), "stair", "church-pulpit", None))
        out.append((rect(p["w1"] - 0.06, p["w1"], lo, lo + going), FL + rise * k, FL + rise * (k + 1) + 0.95, "oak", "church-furniture", None))
    return out
