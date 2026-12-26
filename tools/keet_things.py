"""The furniture of the café at the church (code id `keet`), for tools/keet_rooms.py: an old village pub nobody ever did up. A
room in front for pool and darts, a long narrow one with the bar behind it.

Each piece is built as in tools/corner_cafe_things.py, whose small parts, lamps, curtains and crockery are used again here: on
the floor (or at its own foot), x to its right, y up, its front to -z; what hangs on a wall has the wall at z 0. `k.low`: the
version for Low, with a part of the triangles. No lettering, no numbers, no marks: slates are wiped, papers are grey lines.
"""
import math

import numpy as np

import corner_cafe_things as C
import keet_plan as plan
import sparrenhof_things as S
from corner_cafe_joinery import COLUMN, MATS, SUNK, around, curve, finer, framed, knob, plane, run, shade, turned
from corner_cafe_things import BOTTLES, beer_mat, candle, cards, coffee, face_out, glass_of
from sparrenhof_kit import circle, grid, round_rect

MATS.update({
    "pub_wood": ("#6d4e36", "wood", 0.47, 0), "pub_deep": ("#523b2a", "wood", 0.44, 0), "pub_worn": ("#947149", "wood", 0.28, 0), "pub_chair": ("#7b573a", "wood", 0.34, 0),
    "pub_planks": ("#664a33", "planks", 0.42, 0), "pub_painted": ("#56705f", "paint_old", 0.4, 0), "beam_old": ("#4a3b2f", "wood", 0.94, 0), "pub_green": ("#4d6650", "metal_paint", 0.4, 0), "till_dark": ("#5a3f1f", "metal", 0.46, 1),
    "bulb_opal": ("#ffe0ae", "opal", 0.4, 0), "school_opal": ("#f6e3bd", "opal", 0.2, 0), "dome_lining": ("#57493a", "cloth", 0.8, 0), "copper_lining": ("#57493a", "cloth", 0.7, 0),
    "shade_cloth": ("#d08c48", "shade", 0.8, 0), "shade_woven": ("#c98a4a", "shade_woven", 0.8, 0), "shade_lining": ("#e8d2a4", "cloth", 0.9, 0), "fringe": ("#a8772f", "cloth", 0.8, 0),
    "mirror_bar": ("#aeb0a6", "mirror_dim", 0.045, 1), "tile_stove": ("#4a7a5c", "gloss", 0.09, 0), "tile_edge": ("#cdc3a2", "gloss", 0.12, 0), "tile_joint": ("#4a463c", "paint", 0.9, 0), "mirror_blind": ("#a3a89f", "mirror", 0.24, 1), "radiator": ("#b9aa86", "metal_paint", 0.42, 0),
    "mica": ("#ff8a2c", "fire", 0.4, 0), "dial_lit": ("#ffb95e", "glow_soft", 0.4, 0), "enamel_black": ("#1d1c1b", "gloss", 0.2, 0), "bakelite": ("#2a1712", "gloss", 0.2, 0),
    "cooler_light": ("#dfe9ff", "glow_soft", 0.4, 0), "felt_cap": ("#5a5347", "cloth", 0.95, 0), "sisal": ("#86694a", "cloth", 0.97, 0), "sisal_red": ("#6b2c25", "cloth", 0.97, 0),
})
PUB, DEEP, WORN, CHAIR = "pub_wood", "pub_deep", "pub_worn", "pub_chair"
BRASS = "brass_worn"
CLAY = ("#8c7253", "#9d876a", "#75614b")                                       # the gin's crocks behind the bar
HALF = (plan.spots.COUNTER[3] - plan.spots.COUNTER[1]) / 2          # the bar's half length


# ---------------------------------------------------------------- along the walls
def boards(k, x0, x1, y0, y1, z, mat=PUB, each=0.118):
    """Upright boards side by side, a groove and a bead between them. Low has one flat piece: the shader draws its boards."""
    if x1 - x0 < 1e-3:
        return
    if k.low:
        k.quad((x0, y0, z), (0, y1 - y0, 0), (x1 - x0, 0, 0), (0, 0, -1), "pub_planks", None if mat == PUB else shade(mat, 0.92))
        return
    each_own = (0.9, 1.06, 0.97, 1.12, 0.84, 1.02) if mat == PUB else (0.97, 1.02, 1.0, 1.04, 0.95, 1.01)
    n = max(1, round((x1 - x0) / each))
    w = (x1 - x0) / n
    line = [(0.0, 0.0065), (0.0045, 0.0), (w - 0.018, 0.0), (w - 0.0145, 0.005), (w - 0.0085, -0.0012), (w - 0.003, 0.005), (w, 0.0065)]
    ys = np.linspace(y0, y1, max(2, math.ceil((y1 - y0) / 0.2) + 1))
    for i in range(n):
        P, N, T, F = [], [], [], []
        for (a, p), (b, q) in zip(line, line[1:]):
            ln = math.hypot(b - a, q - p)
            nx, nz = (q - p) / ln, -(b - a) / ln
            s = len(P)
            for x, o in ((a, p), (b, q)):
                for y in ys:
                    P.append((x0 + i * w + x, y, z + o))
                    N.append((-nx if nz > 0 else nx, 0, -abs(nz)))
                    T.append((y, x))
            m = len(ys)
            F += [f for j in range(m - 1) for f in ((s + j, s + j + 1, s + m + j + 1), (s + j, s + m + j + 1, s + m + j))]
        k.add(P, N, T, F, mat, shade(mat, each_own[k.rnd.randrange(6)]))


def adzed(k, x0, x1, y0, y1, half, seed=0):
    """An old beam along x: its faces cut with an adze, no edge straight, black of age and smoke."""
    if k.low:
        k.box(x0, x1, y0, y1, -half, half, "beam_old", r=0, skip="+y -x +x")
        return
    rnd = np.random.default_rng(seed)
    m = max(4, round((x1 - x0) / 0.17))
    c, ym = 0.013, (y0 + y1) / 2
    ring = np.array([(-half, y1), (-half, ym), (-half, y0 + c), (-half + c, y0), (half - c, y0), (half, y0 + c), (half, ym), (half, y1)])
    xs = np.linspace(x0, x1, m + 1) + np.r_[0, rnd.uniform(-0.035, 0.035, m - 1), 0]
    push = rnd.normal(0, 1, (m + 1, 8, 2)) * np.array([0.0022, 0.0028])
    push[:, (0, 7), 1] = 0
    P, N, T, F = [], [], [], []
    at = np.array([[(xs[a], ring[b][1] + push[a, b, 1], ring[b][0] + push[a, b, 0]) for b in range(8)] for a in range(m + 1)])
    face = np.cross(at[1:, 1:] - at[:-1, :-1], at[:-1, 1:] - at[1:, :-1])
    out = np.stack([np.zeros(7), (ring[:-1, 1] + ring[1:, 1]) / 2 - ym - 0.02, (ring[:-1, 0] + ring[1:, 0]) / 2], 1)
    face *= np.sign((face * out).sum(2))[..., None]
    flat = [(0, 1), (0, 1), (2,), (3,), (4,), (5, 6), (5, 6)]                      # which of its seven strips lie on one side of it
    for j in range(7):
        s = len(P)
        for a in range(m + 1):
            for b in (j, j + 1):
                n = sum(face[i, q] for i in (a - 1, a) if 0 <= i < m for q in flat[j] if q in (b - 1, b))
                P.append(at[a, b])
                N.append(n)
                T.append((xs[a], b * 0.07))
        F += [t for i in range(m) for t in ((s + 2 * i, s + 2 * i + 2, s + 2 * i + 3), (s + 2 * i, s + 2 * i + 3, s + 2 * i + 1))]
    k.add(P, N, T, F, "beam_old")
    for x in (x0 + 0.9, x1 - 1.1):                                             # an iron hook or two that never held anything lately
        k.sweep(curve([(x, y0 + 0.01, 0), (x, y0 - 0.03, 0), (x + 0.012, y0 - 0.048, 0), (x + 0.028, y0 - 0.034, 0)], 2), 0.0028, "iron", sides=5)


def hops(k, pts, seed=8, r=0.07):
    """Last summer's hops along a line, dry by now: their stems twisted together, leaves that curled up, bunches of cones."""
    rnd = np.random.default_rng(seed)
    pts = np.asarray(pts, float)
    ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    at = lambda s: np.array([np.interp(s, ln, pts[:, c]) for c in range(3)])
    greens, stem = ("#8a7d48", "#77763f", "#a08d57", "#6b6d3d"), ("#6a5333", "#7b6540", "#5b482e")
    for i in range(1 if k.low else 3):                                         # the stems, wound round each other
        turn, wave = rnd.uniform(0, 6.3), rnd.uniform(6.5, 9.5)
        path = []
        for s in np.linspace(0, ln[-1], 14 if k.low else 64):
            a, out = turn + s * wave, 0.016 + 0.014 * math.sin(s * 3.1 + i * 2)
            path.append(at(s) + np.array([0, out * math.sin(a) - 0.012, out * math.cos(a)]))
        k.sweep(path, 0.0042 - 0.0007 * i, "twig", sides=4, caps=False, color=stem[i])
    for i in range(int(ln[-1] / (0.05 if k.low else 0.0125))):
        s = ln[-1] * rnd.random()
        thick = math.sin(s * 4.1 + seed) ** 2                                     # thick and thin along it: nobody hung it even
        if rnd.random() > 0.55 + 0.45 * thick:
            continue
        a, q = rnd.uniform(0, 6.3), abs(rnd.normal(0, 0.55)) * r * (0.7 + 0.45 * thick)
        p = at(s) + np.array([rnd.normal(0, 0.01), q * math.sin(a) - 0.25 * r, q * math.cos(a)])
        k.leaf(p, (rnd.normal(0, 0.6), rnd.uniform(-1.0, 0.25), math.cos(a) * 1.1), rnd.uniform(0.034, 0.07), "leaf_pale", rnd.uniform(0.8, 1.6), rnd.uniform(0.42, 0.56), greens[i % 4])
    for i in range(0 if k.low else int(ln[-1] / 0.3)):                         # an end that hangs out of it, a leaf and two cones on it
        s, way = ln[-1] * rnd.random(), rnd.choice((-1, 1))
        p, long = at(s), rnd.uniform(0.07, 0.15)
        path = curve([p, p + np.array([0.02 * way, -0.35 * long, 0.03 * way]), p + np.array([0.05 * way, -long, 0.035 * way])], 3)
        k.sweep(path, 0.0017, "twig", sides=4, caps=False, color=stem[i % 3])
        k.leaf(path[-1], (0.3 * way, -1, 0.2 * way), 0.05, "leaf_pale", 0.9, 0.5, greens[i % 4])
    for i in range(0 if k.low else int(ln[-1] / 0.045)):
        s = ln[-1] * rnd.random()
        a = rnd.uniform(0, 6.3)
        p = at(s) + np.array([0, -0.045 - 0.05 * rnd.random(), 0]) + r * 0.75 * np.array([0, 0.3 * math.sin(a), math.cos(a)])
        z = rnd.uniform(0.8, 1.2)
        k.lathe([(0, 0), (0.0115, 0.012 * z), (0.0145, 0.026 * z), (0.0105, 0.041 * z), (0.002, 0.05 * z)], "leaf_pale", 6, p[0], p[2], p[1] - 0.02, ("#b0a068", "#bdab74")[i % 2], hard=2)


# ---------------------------------------------------------------- seats and tables
def _leg(k, a, b, r, mat, waist=0.72, sides=9):
    """A turned leg from its head `a` to its foot `b`: a swelling, a ring, a foot."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    if k.low:
        k.sweep([tuple(a), tuple(b)], r * 0.9, mat, sides=6, scale=[1.0, 0.8], caps=False)
        return
    f = np.array([0, 0.1, 0.13, 0.16, 0.2, 0.42, 0.66, 0.7, 0.735, 0.78, 0.92, 1.0])
    s = np.array([0.95, 0.8, 1.05, 1.05, 0.78, 1.12, waist, 1.0, 1.0, waist, 0.85, 0.72])
    k.sweep([tuple(a + (b - a) * q) for q in f], r, mat, sides=sides, scale=s)


def pub_chair(k, t=None):
    """The café's chair: a thick seat worn hollow, five spindles under a bent rail, turned legs with their stretchers."""
    h = plan.spots.SEAT
    n = 8 if k.low else 26
    seat = []
    for i in range(n):
        a = i / n * 2 * math.pi + 0.2
        c, s = math.cos(a), math.sin(a)
        seat.append((0.203 * math.copysign(abs(c) ** 0.5, c) * (1 - 0.08 * s), 0.195 * math.copysign(abs(s) ** 0.5, s) - 0.003))
    k.slab(seat, h - 0.036, h, CHAIR, r=0.009)
    if not k.low:                                                             # where people sat for fifty years
        k.sheet(lambda u, v: ((u - 0.5) * 0.3 * (1 - 0.25 * (2 * v - 1) ** 2), h + 0.0006 + 0.0012 * math.sin(math.pi * u) * math.sin(math.pi * v), (v - 0.5) * 0.27 - 0.005), 6, 6, CHAIR, out=(0, 0, 0), color=shade(CHAIR, 1.22))
    for s in (-1, 1):
        _leg(k, (s * 0.15, h - 0.03, -0.14), (s * 0.182, 0, -0.182), 0.0175, CHAIR)
        _leg(k, (s * 0.135, h - 0.03, 0.14), (s * 0.165, 0, 0.196), 0.0165, CHAIR)
        if not k.low:
            k.sweep([(s * 0.169, 0.17, -0.165), (s * 0.165, 0.175, 0.0), (s * 0.155, 0.17, 0.171)], 0.0095, CHAIR, sides=7, scale=[0.7, 1.15, 0.7])
        post = curve([(s * 0.165, h - 0.01, 0.155), (s * 0.174, 0.62, 0.178), (s * 0.183, 0.78, 0.216), (s * 0.186, 0.875, 0.243)], 1 if k.low else 3)
        k.sweep([post[0], post[-1]] if k.low else post, 0.0135, CHAIR, sides=6 if k.low else 9, caps=not k.low, scale=None if k.low else [1.0, 0.8, 1.0, 1.15, 0.85, 0.95, 1.05, 1.0, 0.9, 0.8][:len(post)])
    if not k.low:
        k.sweep([(-0.166, 0.173, -0.01), (0, 0.178, -0.01), (0.166, 0.173, -0.01)], 0.0095, CHAIR, sides=7, scale=[0.7, 1.2, 0.7])
    bend = lambda x: 0.262 - 0.55 * x * x
    top = [(x, 0.868 + 0.012 * math.cos(x * 7), bend(x)) for x in np.linspace(-0.205, 0.205, 3 if k.low else 9)]
    k.sweep(top, (0.042, 0.0095), CHAIR, "rect", worn=0.0 if k.low else 0.006)
    for x in ((-0.09, 0.0, 0.09) if k.low else (-0.108, -0.054, 0.0, 0.054, 0.108)):
        a, b = (x * 0.92, h - 0.005, 0.16), (x * 1.05, 0.842, bend(x) - 0.004)
        if k.low:
            k.sweep([a, b], 0.0085, CHAIR, sides=6, caps=False)
        else:
            q = [tuple(np.array(a) + (np.array(b) - np.array(a)) * f) for f in (0, 0.3, 0.45, 0.6, 1.0)]
            k.sweep(q, 0.0072, CHAIR, sides=6, scale=[0.8, 1.05, 1.5, 1.05, 0.75], caps=False)


def pub_stool(k, t=None):
    """A bar stool: four turned legs, a brass-shod ring for the feet, a round seat polished by trousers."""
    h = plan.spots.HIGH
    for q in range(4):
        a = q * math.pi / 2 + math.pi / 4
        c, s = math.cos(a), math.sin(a)
        _leg(k, (c * 0.115, h - 0.035, s * 0.115), (c * 0.215, 0, s * 0.215), 0.0185, CHAIR)
    for y, r, half, mat in ((0.25, 0.186, 0.0105, BRASS), (0.5, 0.154, 0.0095, CHAIR)):
        k.sweep([(x, y, z) for x, z in circle(r, 8 if k.low else 26)], half, mat, sides=6 if k.low else 7, closed=True)
    k.lathe([(0, h - 0.042), (0.15, h - 0.042), (0.168, h - 0.032), (0.172, h - 0.015), (0.165, h - 0.002), (0.14, h - 0.0005), (0, h - 0.008)], CHAIR, 26, hard=0.9, color=shade(CHAIR, 0.78))
    if not k.low:
        # Its hollowed top, sawn from one board: the grain runs straight across it.
        P, N, T, F, n, r, dish = [(0, h - 0.0065, 0)], [(0, 1, 0)], [(0, 0)], [], 24, 0.139, 0.007
        for j, q in enumerate((0.36, 0.7, 0.9, 1.0)):
            for i in range(n):
                c, s = math.cos(i / n * 2 * math.pi), math.sin(i / n * 2 * math.pi)
                P.append((q * r * c, h + 0.0005 - dish * (1 - q * q), q * r * s))
                N.append((-2 * dish * q / r * c, 1, -2 * dish * q / r * s))
                T.append((q * r * c, q * r * s))
                a, b = 1 + j * n + i, 1 + j * n + (i + 1) % n
                F += [(a - n, a, b), (a - n, b, b - n)] if j else [(0, a, b)]
        k.add(P, N, T, F, CHAIR, shade(CHAIR, 0.95))


def iron_foot(k, x, z, r, y1, n=4, mat="blacklead", turn=45):
    """A cast-iron foot: a fluted column on four paws."""
    k.lathe([(0.045, 0.06), (0.05, 0.09), (0.032, 0.13), (0.026, 0.3), (0.03, y1 * 0.55), (0.036, y1 * 0.56), (0.036, y1 * 0.6), (0.026, y1 * 0.62), (0.024, y1 - 0.1), (0.06, y1 - 0.02), (0.07, y1)], mat, 14, x, z, hard=0.9)
    for i in range(n):
        a = math.radians(turn) + i * 2 * math.pi / n
        c, s = math.cos(a), math.sin(a)
        p = [(0.03, 0.115), (r * 0.45, 0.09), (r * 0.8, 0.035), (r, 0.012)]
        k.sweep(curve([(x + c * q, y, z + s * q) for q, y in p], 1 if k.low else 3), (0.013, 0.017), mat, "rect", scale=None if k.low else np.linspace(1.35, 0.8, 10))
        if not k.low:
            k.lathe([(0, 0), (0.02, 0), (0.022, 0.01), (0.012, 0.024), (0, 0.026)], mat, 8, x + c * r, z + s * r)
    if not k.low:
        for a in np.arange(4) * math.pi / 2 + 0.4:                          # ribs under the top
            k.sweep([(x + 0.03 * math.cos(a), y1 - 0.12, z + 0.03 * math.sin(a)), (x + 0.15 * math.cos(a), y1 - 0.012, z + 0.15 * math.sin(a))], (0.008, 0.006), mat, "rect")


def small_table(k, t=None):
    """The two by the window: a square top of worn oak with a brass edge on an iron foot."""
    h, a = 0.74, 0.3
    ring = round_rect(2 * a, 2 * a, 0.035, 2 if k.low else 5)
    k.slab(ring, h - 0.026, h, WORN, r=0.004)
    if not k.low:
        k.sweep([(x * 1.0, h - 0.014, z * 1.0) for x, z in ring], (0.009, 0.0022), BRASS, "rect", closed=True)
    iron_foot(k, 0, 0, 0.23, h - 0.026)


def wall_table(k, t=None):
    """A long table with its end at the wall (along x), on two iron feet."""
    h, a, b = 0.74, plan.spots.WALL_TABLE[2], (plan.spots.WALL_TABLE[1] - plan.spots.WALL_TABLE[0]) / 2
    with finer(k, 0.12):
        k.slab(round_rect(2 * a, 2 * b, 0.03, 2 if k.low else 4), h - 0.034, h, WORN, r=0.007)
    for s in (-1, 1):
        k.box(-a + 0.06, a - 0.06, h - 0.09, h - 0.034, s * (b - 0.07) - 0.011, s * (b - 0.07) + 0.011, CHAIR, r=0.003)
        iron_foot(k, s * (a - 0.24), 0, 0.27, h - 0.034, 2 if k.low else 4, turn=45 if not k.low else 90)


def regulars(k, t=None):
    """The regulars' round table: green cloth let into its top, a turned pillar on three feet; their cards, their slate, their bell."""
    h, r = 0.75, 0.475
    k.lathe([(0, h - 0.034), (r - 0.012, h - 0.034), (r, h - 0.022), (r, h - 0.008), (r - 0.01, h), (r - 0.075, h)], WORN, 48 if not k.low else 28, hard=0.9)
    k.lathe([(r - 0.074, h), (r - 0.078, h - 0.0018), (0, h - 0.0018)], "cloth_green", 48 if not k.low else 28)
    turned(k, 0, 0, 0.1, h - 0.034, 0.075, CHAIR, COLUMN, 20)
    for i in range(3):
        a = math.pi / 2 + i * 2 * math.pi / 3
        c, s = math.cos(a), math.sin(a)
        k.sweep(curve([(c * q, y, s * q) for q, y in ((0.03, 0.2), (0.13, 0.19), (0.25, 0.08), (0.34, 0.03))], 1 if k.low else 3), (0.026, 0.021), CHAIR, "rect", scale=None if k.low else np.linspace(1.25, 0.75, 10))
        k.ball(0.022, BRASS, c * 0.34, 0.02, s * 0.34, 8, 5)
    if k.low:
        return
    y = h - 0.0018
    cards(k, [(0.02, 0.02, 15, True, True), (-0.03, -0.02, -34, True, False), (0.03, -0.045, 63, True, True), (-0.045, 0.045, 100, True, False), (0.27, 0.08, 78, False, 0), (0.262, 0.1, 92, False, 0), (0.255, 0.12, 107, False, 0),
              (-0.24, 0.16, 40, False, 0), (-0.255, 0.145, 52, False, 0), (-0.05, -0.29, 5, False, 0), (-0.028, -0.29, -8, False, 0), (0.12, 0.3, 170, False, 0), (0.145, 0.295, 183, False, 0)], y)
    for i, (x, z) in enumerate(((0.36, -0.13), (-0.37, 0.03), (-0.2, -0.33), (0.22, 0.34))):
        beer_mat(k, x, z, h, i * 37, ("#c9b894", "#b7c2a8")[i % 2])
        glass_of(k, x, z, h + 0.002, "amber" if i != 2 else "tea", (0.9, 0.45, 0.8, 0.65)[i])
    with k.at(0.1, y, -0.2, turn=24):                                           # the slate they keep score on, wiped
        k.box(-0.085, 0.085, 0, 0.009, -0.12, 0.12, WORN, r=0.003)
        k.box(-0.068, 0.068, 0.0088, 0.0096, -0.103, 0.103, "chalkboard", r=0)
        k.sweep([(-0.02, 0.0135, 0.06), (0.028, 0.0135, 0.048)], 0.004, "chalk", sides=6)
        k.cushion(0.02, 0.062, 0.0096, 0.03, -0.09, -0.05, "tea_cloth", r=0.008, color="#c9a552")
    k.lathe([(0.032, y), (0.033, y + 0.007), (0.026, y + 0.011)], "ebony", 14, -0.13, 0.27)
    k.lathe([(0.03, y + 0.013), (0.029, y + 0.022), (0.02, y + 0.034), (0.007, y + 0.04), (0.005, y + 0.049), (0, y + 0.05)], "brass_bright", 16, -0.13, 0.27, hard=1)


# ---------------------------------------------------------------- the bar
def towel(k, x, z, w, d, y, stripe):
    """A tea towel spread to dry glasses on: greyed linen with a band of stripes along each short side."""
    k.slab(round_rect(w, d, 0.008, 2, x, z), y, y + 0.003, "tea_cloth", r=0.001, under=False, color="#9d9786")
    for s in (-1, 1):
        for off, half in ((0.034, 0.0065), (0.054, 0.0025), (0.066, 0.0025)):
            c = x + s * (w / 2 - off)
            k.quad((c - half, y + 0.0033, z - d / 2 + 0.002), (0, 0, d - 0.004), (2 * half, 0, 0), (0, 1, 0), "tea_cloth", stripe)


def bar(k, t=None):
    """The bar: panels between flat pillars, a black foot, a brass rail for the feet, a thick top of worn wood. Its back has the
    barkeeper's shelves. x runs along it, away from the front room to the left."""
    w, D, top = HALF, 0.60, plan.spots.BAR_TOP
    under = top - 0.052
    n = 3 if k.low else 6
    framed(k, -w, w, 0.17, under - 0.09, PUB, n=n, stile=0.1, foot=0.07, head=0.07, z=-D, color=shade(PUB, 1.22))
    k.box(-w, w, 0, 0.17, -D - 0.006, -D + 0.02, "stage_black", r=0.002)
    run(k, -w, w, [(0, 0.155), (0.022, 0.158), (0.024, 0.172), (0.012, 0.19), (0.002, 0.2)], DEEP, z=-D)
    run(k, -w, w, [(0, under - 0.1), (0.012, under - 0.096), (0.016, under - 0.08), (0.008, under - 0.068), (0.014, under - 0.05), (0.034, under - 0.026), (0.044, under - 0.008), (0.044, under), (0, under)], PUB, z=-D)
    for i in range(n + 1):
        p = -w + 0.05 + i * (2 * w - 0.1) / n
        k.box(p - 0.034, p + 0.034, 0.2, under - 0.1, -D - 0.02, -D, PUB, r=0.004)
        if not k.low:
            k.box(p - 0.044, p + 0.044, 0.2, 0.275, -D - 0.028, -D, PUB, r=0.005)
            k.box(p - 0.044, p + 0.044, under - 0.165, under - 0.1, -D - 0.03, -D, PUB, r=0.006)
            for s in (-1, 1):                                                   # two flutes down each
                k.sweep([(p + s * 0.012, 0.31, -D - 0.0205), (p + s * 0.012, under - 0.2, -D - 0.0205)], (0.0035, 0.0016), DEEP, "rect", caps=False)
    with finer(k, 0.1):
        k.slab([(-w, 0.012), (-w, -D - 0.05), (w, -D - 0.05), (w, 0.012)], under, top, WORN, r=0.013)
    if not k.low:
        k.sweep([(-w + 0.02, top + 0.0003, -D + 0.055), (w - 0.02, top + 0.0003, -D + 0.055)], (0.0007, 0.004), BRASS, "rect")
    with k.at(-w, 0, -D / 2, turn=-90):
        framed(k, -D / 2, D / 2, 0.0, under, PUB, n=1, stile=0.09, foot=0.17)
    # the barkeeper's side: shelves with trays, a towel on its rail
    k.quad((-w, 0, -0.42), (2 * w, 0, 0), (0, under, 0), (0, 0, 1), DEEP)
    for y in (0.1, 0.48, 0.82):
        k.box(-w, w, y - 0.024, y, -0.42, -0.02, PUB, r=0.003, skip="-z")
    for i in range(5):
        x = -w + 0.018 + i * (2 * w - 0.036) / 4
        k.box(x - 0.018, x + 0.018, 0, under, -0.42, -0.012, PUB, r=0.003, skip="-y -z +y")
    k.quad((-w, 0, -0.03), (2 * w, 0, 0), (0, 0.078, 0), (0, 0, 1), "stage_black")
    if not k.low:
        for i in range(26):                                                     # clean glasses on the shelves
            S.tumbler(k, -1.45 + (i % 13) * 0.085 + 0.9 * (i % 13 > 6), -0.12 - 0.1 * (i // 13), 0.482, r=0.031, h=0.11)
        pub_bottles(k, -0.72, -0.05, 0.1, -0.2, 21)
    # the rail for the feet
    y, z = 0.21, -D - 0.13
    k.sweep([(-w + 0.03, y, z), (w - 0.03, y, z)], 0.019, BRASS, sides=10)
    for s in (-1, 1):
        k.ball(0.027, BRASS, s * (w - 0.03), y, z, 12, 7)
    for i in range(3 if k.low else 6):
        x = -w + 0.14 + i * (2 * w - 0.28) / (2 if k.low else 5)
        k.sweep(curve([(x, 0.15, -D), (x, 0.14, -D - 0.05), (x, 0.16, -D - 0.11), (x, y - 0.018, z)], 1 if k.low else 2), (0.012, 0.009), "blacklead", "rect")
    # what stands on it
    with k.at(0.26, top, -0.3, turn=180):
        C.taps(k)
    with k.at(-1.14, top, -0.27, turn=180):
        till(k)
    if k.low:
        return
    for i, (x, turn) in enumerate(((1.26, 8), (0.71, -12), (-0.29, 20), (-0.74, 5))):
        beer_mat(k, x, -0.51, top, turn, ("#c9b894", "#b7c2a8")[i % 2])
    glass_of(k, 0.71, -0.51, top + 0.002, "amber", 0.85)
    glass_of(k, -0.74, -0.51, top + 0.002, "tea", 0.7)
    coffee(k, 1.26, -0.5, top + 0.002, 30)
    for i in range(11):
        beer_mat(k, 0.98 + 0.002 * math.sin(i * 5), -0.42 + 0.002 * math.cos(i * 3), top + i * 0.0018, 5 * math.sin(i * 2.3))
    k.lathe([(0, 0), (0.045, 0), (0.07, 0.028), (0.073, 0.036), (0.067, 0.036), (0.042, 0.01), (0, 0.008)], "stoneware", 18, -0.5, -0.47, top)
    for i in range(24):
        a, r = i * 2.4, 0.048 * math.sqrt(i / 24)
        k.ball(0.009, "nuts", -0.5 + r * math.cos(a), top + 0.024 + 0.012 * (1 - r / 0.05), -0.47 + r * math.sin(a), 6, 4, color=("#a06a35", "#8a5629")[i % 2], squash=0.8)
    towel(k, -0.12, -0.16, 0.4, 0.26, top, "#7a3a34")
    for i in range(11):                                                         # glasses drying on a cloth
        x, z = -0.27 + (i % 4) * 0.1 + 0.006 * math.sin(i * 7), -0.24 + (i // 4) * 0.08
        with k.into("things:glass"):
            k.lathe([(0.035, 0.0045), (0.032, 0.12), (0.029, 0.125), (0, 0.124)], "glass", 12, x, z, top)
    with k.at(0.52, top, -0.2):                                                 # biscuits under glass
        k.lathe([(0.085, 0), (0.09, 0.004), (0.09, 0.012), (0, 0.012)], WORN, 22)
        for i in range(12):
            a, r = i * 2.4, 0.048 * (i % 3 != 0)
            with k.at(r * math.cos(a), 0.012 + 0.0125 * (i // 3), r * math.sin(a), turn=i * 47):
                k.box(-0.026, 0.026, 0, 0.011, -0.017, 0.017, "biscuit", r=0.003)
        with k.into("things:glass"):
            k.lathe([(0.08, 0.012), (0.08, 0.1), (0.066, 0.135), (0.03, 0.155), (0, 0.158)], "glass", 20, hard=1)
        k.lathe([(0.008, 0.157), (0.006, 0.166), (0.013, 0.178), (0, 0.19)], BRASS, 10)
    with k.at(1.44, top, -0.2):                                                 # a candle in a bottle, last winter's wax down its neck
        S.bottle(k, 0, 0, 0, 0.27, "#1f3b22", 0.36, 0.037)
        candle(k, 0, 0, 0.262, 0.1, 0.0125)
        for i in range(8):
            a, h = i * 0.83, 0.06 + 0.06 * ((i * 3) % 4) / 3
            k.sweep([(0.0145 * math.cos(a), 0.27, 0.0145 * math.sin(a)), (0.0165 * math.cos(a), 0.262 - h * 0.6, 0.0165 * math.sin(a)), (0.021 * math.cos(a), 0.262 - h, 0.021 * math.sin(a))], 0.0038, "wax", sides=5, scale=[0.8, 1.0, 1.35])


def pub_dome(k, t):
    """A small dome on a brass rod (y 0: its rim), a frosted bulb in it. `inner`: its lining, dark enough to show its hollow
    round the bulb instead of one white disc."""
    r, up, m = t.get("r", 0.16), t["up"], t.get("mat", "enamel_green")
    out = [(r, 0.0), (r * 0.985, 0.014), (r * 0.92, 0.046), (r * 0.72, 0.09), (r * 0.46, 0.12), (r * 0.31, 0.132), (r * 0.27, 0.15), (r * 0.26, 0.176)]
    if k.low:
        out = [out[0], out[2], out[4], out[7]]
    else:
        k.lathe([(r + 0.0035, -0.004), (r + 0.0065, 0.0), (r + 0.003, 0.006)], BRASS, 30, hard=2)
    k.lathe(out, m, 30, hard=0.9)
    k.lathe([(a * 0.985, b - 0.002) for a, b in out[-2::-1]], t.get("inner", "dome_lining"), 30, hard=0.9)
    k.ball(0.031, "bulb_opal", 0, 0.05, 0, 14, 9)
    k.lathe([(0.017, 0.075), (0.017, 0.115), (0.03, 0.125)], BRASS, 12)
    k.lathe([(r * 0.28, 0.172), (r * 0.29, 0.186), (0.016, 0.212), (0.009, 0.222)], BRASS, 18, hard=1)
    k.sweep([(0, 0.21, 0), (0, up - 0.02, 0)], 0.0065, BRASS, sides=7, caps=False)
    k.lathe([(0.011, up - 0.05), (0.038, up - 0.02), (0.043, up), (0, up)], BRASS, 18, hard=1)
    k.lamp("pendant", 0, 0.045, 0, r=r, w=t.get("w", 1))


def school_lamp(k, t):
    """A stepped shade of opal glass close under a beam, as schools and village cafés hung them between the wars (y 0: its foot)."""
    up, s = t["up"], t.get("r", 0.16) / 0.16
    pr = [(0.0, 0.0), (0.05, 0.004), (0.088, 0.018), (0.108, 0.04), (0.112, 0.05), (0.132, 0.056), (0.152, 0.074), (0.16, 0.098), (0.156, 0.116), (0.132, 0.134), (0.1, 0.15), (0.094, 0.162), (0.092, 0.178), (0.074, 0.19), (0.07, 0.2)]
    k.lathe([(a * s, b * s) for a, b in (pr if not k.low else pr[::3] + pr[-1:])], "school_opal", 34, hard=1.2)
    y = 0.2 * s
    k.lathe([(0.074 * s, y - 0.012), (0.078 * s, y - 0.006), (0.078 * s, y + 0.02), (0.05, y + 0.036), (0.02, y + 0.044), (0.012, y + 0.06)], BRASS, 22, hard=1)
    k.sweep([(0, y + 0.05, 0), (0, up - 0.02, 0)], 0.0075, BRASS, sides=8, caps=False)
    k.lathe([(0.013, up - 0.045), (0.04, up - 0.028), (0.052, up - 0.006), (0.052, up), (0, up)], BRASS, 20, hard=1)
    k.lamp("globe", 0, 0.09 * s, 0, w=t.get("w", 1.4))


def picture_lamp(k, t):
    """A brass tube on two arms from the wall (y 0: the tube), open below: its light falls down what hangs under it."""
    l, z, r = t["long"] / 2, -0.17, 0.021
    n = 4 if k.low else 9
    pts = [(z + r * math.cos(a), r * math.sin(a)) for a in np.linspace(-0.35, math.pi + 0.35, n + 1)]
    for q, mat, s in ((1.0, BRASS, 1), (0.93, "dome_lining", -1)):
        P, N, T, F = [], [], [], []
        for i, (pz, py) in enumerate(pts):
            c = np.array([0, py, pz - z]) / r
            for x in (-l, l):
                P.append((x, py * q, z + (pz - z) * q))
                N.append(tuple(s * c))
                T.append((x, i * 0.008))
        for i in range(n):
            F += [(2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2)]
        k.add(P, N, T, F, mat)
    for x in (-l, l):
        k.sweep([(x - 0.003, 0, z), (x + 0.003, 0, z)], r, BRASS, sides=14)
    k.sweep([(-l + 0.01, -0.001, z), (l - 0.01, -0.001, z)], 0.0085, "bulb_opal", sides=8)
    for x in (-l * 0.55, l * 0.55):
        k.sweep(curve([(x, -0.03, 0), (x, 0.03, -0.03), (x, 0.045, -0.1), (x, 0.02, z)], 1 if k.low else 3), 0.0045, BRASS, sides=6)
    if not k.low:
        for x in (-l * 0.55, l * 0.55):
            with face_out(k, x, -0.03, 0):
                k.lathe([(0.016, 0), (0.015, 0.004), (0.006, 0.008), (0, 0.009)], BRASS, 14, hard=1)
    k.lamp("strip", 0, -0.012, z, way=(0, -1, 0.55), long=2 * l - 0.02, w=t.get("w", 1.7))


def till(k):
    """The corner café's old till; guests see its back, so that has the maker's pride on it: a frame of beads, scrolls round a rose,
    four flags behind glass over it. No price on them."""
    C.till(k)
    z = 0.15
    with k.at(0, 0, z, turn=180):                                                  # its back, looking to the guests
        plane(k, -0.165, 0.165, 0.05, 0.29, -0.0012, "till_dark")
        around(k, -0.165, 0.165, 0.05, 0.29, ((0, 0.0005), (0.003, 0.008), (0.009, 0.0115), (0.016, 0.008), (0.021, 0.001)), "brass_bright")
        k.box(-0.16, 0.16, 0.315, 0.385, -0.0025, 0.0, "ebony", r=0)
        around(k, -0.16, 0.16, 0.315, 0.385, ((0, 0), (0.004, 0.007), (0.012, 0.007), (0.017, 0)), "brass_bright")
        for x in (-0.108, -0.036, 0.036, 0.108):
            k.box(x - 0.026, x + 0.026, 0.327, 0.374, -0.004, -0.0025, "ivory", r=0)
        if k.low:
            return
        c = (0.0, 0.17)
        with face_out(k, *c, -0.001):                                                # the rose in the middle, in rings of beads
            k.lathe([(0.062, 0), (0.06, 0.006), (0.053, 0.0085), (0.047, 0.005), (0.043, 0.004), (0, 0.004)], "brass_bright", 30, hard=1)
            k.lathe([(0.013, 0.004), (0.012, 0.011), (0.006, 0.014), (0, 0.0145)], "brass_bright", 14, hard=1.2)
        for i in range(8):
            a = i * math.pi / 4
            k.sweep(curve([(c[0] + 0.012 * math.cos(a), c[1] + 0.012 * math.sin(a), -0.006), (c[0] + 0.026 * math.cos(a + 0.1), c[1] + 0.026 * math.sin(a + 0.1), -0.0115), (c[0] + 0.04 * math.cos(a), c[1] + 0.04 * math.sin(a), -0.0055)], 2), 0.0078, "brass_worn", sides=6, scale=[0.5, 0.95, 1.05, 0.9, 0.35])
        for i in range(24):
            a = i / 24 * 2 * math.pi
            k.ball(0.0033, "brass_bright", c[0] + 0.0685 * math.cos(a), c[1] + 0.0685 * math.sin(a), -0.002, 6, 4)
        for sx in (-1, 1):
            for sy in (-1, 1):                                                      # a scroll out to each corner, a small one back from it
                def coil(x0, y0, r0, turn, way, n=15, lap=1.6):
                    return [(x0 + sx * r0 * (1 - 0.86 * i / n) * math.cos(turn + way * i / n * lap * 2 * math.pi), y0 + sy * r0 * (1 - 0.86 * i / n) * math.sin(turn + way * i / n * lap * 2 * math.pi), -0.0035) for i in range(n + 1)]
                big = coil(0.118, 0.074, 0.03, -2.2, 1)
                k.sweep([(sx * 0.072, c[1] + sy * 0.018, -0.0035), *[(x, c[1] + (y - 0.0), p) for x, y, p in big]], 0.0042, "brass_worn", sides=6, scale=np.r_[0.7, np.linspace(1.15, 0.55, len(big))])
                small = coil(0.078, 0.092, 0.016, 0.6, -1, 10, 1.3)
                k.sweep([(x, c[1] + y, p) for x, y, p in small], 0.0034, "brass_worn", sides=5, scale=np.linspace(1.1, 0.6, len(small)))
            k.sweep(curve([(sx * 0.075, c[1], -0.004), (sx * 0.105, c[1] + 0.004, -0.007), (sx * 0.15, c[1], -0.0035)], 3), 0.0052, "brass_worn", sides=6, scale=[0.6, 0.9, 1.1, 1.2, 1.0, 0.6, 0.2])


def basin(k, t=None):
    """The corner café's basin; over it a plain mirror on four clips, clear of the tiles' green edge."""
    C.wash_basin(k, {"mirror": False})
    k.box(-0.19, 0.19, 1.2, 1.76, -0.03, -0.026, "steel_dark", r=0)
    plane(k, -0.19, 0.19, 1.2, 1.76, -0.0305, "mirror_blind")
    for x in (-0.12, 0.12):
        for y in (1.2, 1.76):
            k.box(x - 0.011, x + 0.011, y - 0.012, y + 0.012, -0.034, 0, "nickel", r=0.002)


def canopy(k, t=None):
    """The wooden canopy over the bar: panelled boards on two turned posts, a rack of glasses under it, three copper lamps."""
    w, z0, z1, y0, y1 = HALF, -0.62, -0.05, 2.28, 2.6
    front = [(0, y0), (0.02, y0), (0.022, y0 + 0.012), (0.012, y0 + 0.024), (0.012, y0 + 0.04), (0, y0 + 0.045)]
    crown = [(0, y1 - 0.085), (0.008, y1 - 0.08), (0.012, y1 - 0.062), (0.03, y1 - 0.04), (0.036, y1 - 0.022), (0.036, y1), (0, y1)]
    for z, turn in ((z0, 0), (z1, 180)):
        with k.at(0, 0, z, turn=turn):
            framed(k, -w, w, y0, y1, PUB, n=2 if k.low else 6, stile=0.06, foot=0.06, head=0.09, section=SUNK)
            if not k.low:
                run(k, -w, w, front, PUB)
            run(k, -w, w, crown, PUB)
    with k.at(-w, 0, (z0 + z1) / 2, turn=-90):
        h = (z1 - z0) / 2
        framed(k, -h, h, y0, y1, PUB, n=1, stile=0.06, foot=0.06, head=0.09, section=SUNK)
        run(k, -h, h, crown, PUB)
    k.quad((-w, y0 + 0.03, z0), (2 * w, 0, 0), (0, 0, z1 - z0), (0, -1, 0), PUB)
    k.quad((-w, y1 - 0.004, z0), (2 * w, 0, 0), (0, 0, z1 - z0), (0, 1, 0), DEEP)
    for s in (-1, 1):                                                          # the posts, standing on the bar
        x, z, y = s * (w - 0.075), -0.53, plan.spots.BAR_TOP
        k.box(x - 0.05, x + 0.05, y, y + 0.09, z - 0.05, z + 0.05, PUB, r=0.006)
        turned(k, x, z, y + 0.09, y0 - 0.06, 0.036, PUB, COLUMN, 18)
        k.box(x - 0.05, x + 0.05, y0 - 0.06, y0 + 0.03, z - 0.05, z + 0.05, PUB, r=0.006)
        if k.low:
            continue
        with k.at(x - s * 0.05, y0 + 0.02, z - 0.018, tilt=-90):                  # a bracket to the board over it
            ring = [(0, 0), (-s * 0.24, 0), (-s * 0.24, -0.02), *[(-s * (0.24 - 0.21 * math.sin(q)), -0.02 - 0.2 * (1 - math.cos(q))) for q in np.linspace(0.15, math.pi / 2, 3 if k.low else 9)], (0, -0.25)]
            k.slab(ring, 0, 0.034, PUB, r=0.004)
    if not k.low:                                                              # glasses by their feet in the rack
        for x0 in (-0.78, 0.18):
            for i in range(7):
                x = x0 + i * 0.1
                k.box(x - 0.056, x - 0.044, y0 - 0.012, y0 + 0.03, z0 + 0.1, z1 - 0.06, PUB, r=0.002)
                if i < 6:
                    for j in range(4):
                        S.wine_glass(k, x, z0 + 0.15 + j * 0.095, y0 - 0.002, 0.95, up=-1)
    for x in (0.96, 0.01, -0.94):
        with k.at(x, 2.055, -0.3):
            pub_dome(k, dict(r=0.125, up=y0 + 0.03 - 2.055, mat="copper", inner="copper_lining", w=2.0))


def fridge_door(k, x0, x1, y0, y1, z, left):
    """A door of an old ice chest: thick wood, a raised panel, a chromed lever and two strap hinges."""
    k.box(x0, x1, y0, y1, z - 0.03, z, PUB, r=0.011)
    if k.low:
        k.box(*((x0 + 0.02, x0 + 0.05) if left else (x1 - 0.05, x1 - 0.02)), (y0 + y1) / 2 - 0.05, (y0 + y1) / 2 + 0.05, z - 0.045, z - 0.03, "chrome", r=0)
        return
    around(k, x0 + 0.05, x1 - 0.05, y0 + 0.05, y1 - 0.05, ((0, 0), (0.004, 0.006), (0.014, 0.007), (0.022, 0.0)), PUB, sign=-1, z=z - 0.03)
    s = 1 if left else -1
    x, y = (x0 + 0.032, (y0 + y1) / 2 + 0.05) if left else (x1 - 0.032, (y0 + y1) / 2 + 0.05)
    k.box(x - 0.02, x + 0.02, y - 0.055, y + 0.055, z - 0.042, z - 0.03, "chrome", r=0.004)
    k.sweep(curve([(x, y + 0.02, z - 0.045), (x + s * 0.01, y + 0.01, z - 0.066), (x + s * 0.05, y - 0.03, z - 0.07), (x + s * 0.075, y - 0.075, z - 0.062)], 3), (0.0085, 0.006), "chrome", "rect", worn=0.003)
    for q in (y0 + 0.13, y1 - 0.13):
        e = x1 if left else x0
        k.box(*sorted((e - s * 0.13, e + s * 0.004)), q - 0.016, q + 0.016, z - 0.036, z - 0.03, "chrome", r=0.003)
        k.sweep([(e, q - 0.03, z - 0.034), (e, q + 0.03, z - 0.034)], 0.008, "chrome", sides=8)
        for j in (0.03, 0.09):
            k.ball(0.0045, "nickel", e - s * j, q, z - 0.036, 6, 4)


def wireless(k):
    """An old wireless set: walnut with round shoulders, cloth before its speaker, a warm dial, two knobs. No names on the dial."""
    w, h = 0.21, 0.29
    ring = [(-w, 0), (w, 0), (w, h - 0.07), *[(w - 0.07 + 0.07 * math.cos(a), h - 0.07 + 0.07 * math.sin(a)) for a in np.linspace(0.3, math.pi / 2, 5)], *[(-w + 0.07 + 0.07 * math.cos(a), h - 0.07 + 0.07 * math.sin(a)) for a in np.linspace(math.pi / 2, math.pi - 0.3, 5)], (-w, h - 0.07)]
    with k.at(0, 0, -0.1, tilt=-90):
        k.slab(ring[::3] if k.low else ring, -0.1, 0.1, "oak_red", r=0.012)
    z = -0.2005
    k.quad((-0.165, 0.115, z), (0.33, 0, 0), (0, 0.135, 0), (0, 0, -1), "grille", color="#8a6d42")
    k.quad((-0.16, 0.05, z - 0.001), (0.32, 0, 0), (0, 0.045, 0), (0, 0, -1), "dial_lit")
    if k.low:
        return
    around(k, -0.165, 0.165, 0.115, 0.25, ((0, 0), (0.002, 0.006), (0.012, 0.006), (0.016, 0)), "oak_red", z=z)
    around(k, -0.16, 0.16, 0.05, 0.095, ((0, 0.001), (0.002, 0.005), (0.007, 0.005), (0.009, 0)), "brass_bright", z=z)
    for x in (-0.1, -0.05, 0.0, 0.05, 0.1):
        k.box(x - 0.003, x + 0.003, 0.115, 0.25, z - 0.006, z, "oak_red", r=0.0015)
    k.box(0.031, 0.033, 0.052, 0.093, z - 0.003, z - 0.001, "ivory_red", r=0)
    for x in (-0.14, 0.14):
        knob(k, x, 0.024, z, 0.014, "bakelite")


def telephone(k, t=None):
    """A black wall telephone, its receiver across it, a curled cord."""
    k.box(-0.085, 0.085, -0.13, 0.09, -0.055, 0, "bakelite", r=0.014)
    with face_out(k, 0, -0.03, -0.055):
        k.lathe([(0.058, 0), (0.058, 0.008), (0.05, 0.014), (0.02, 0.016), (0, 0.016)], "enamel_black" if k.low else "nickel", 20, hard=0.9)
        for i in range(0 if k.low else 10):
            a = 0.6 + i * 0.5
            k.lathe([(0.0075, 0.0165), (0, 0.0165)], "bakelite", 8, 0.037 * math.cos(a), 0.037 * math.sin(a))
    k.sweep(curve([(-0.105, 0.085, -0.075), (-0.08, 0.12, -0.085), (0, 0.13, -0.088), (0.08, 0.12, -0.085), (0.105, 0.085, -0.075)], 1 if k.low else 3), 0.0135, "bakelite", sides=8)
    for s in (-1, 1):
        with k.at(s * 0.105, 0.1, -0.078, tilt=0):
            k.lathe([(0, -0.04), (0.024, -0.038), (0.03, -0.028), (0.026, -0.012), (0.012, 0.0), (0, 0.004)], "bakelite", 12, hard=1)
    if not k.low:
        k.sweep([(-0.1 + 0.012 * math.cos(i * 1.3) - 0.03 * math.sin(i / 60 * math.pi), 0.05 - 0.36 * math.sin(i / 60 * math.pi) + 0.03 * (i / 60), -0.06 + 0.012 * math.sin(i * 1.3)) for i in range(61)], 0.0022, "bakelite", sides=4)


DRINKS = (("#1c3420", "#2c4a30"), ("#1c3420", "#2c4a30"), ("#40200e", "#6b4326"), ("#7c4014", "#98a096"), ("#8e5a1c", "#98a096"), ("#5a1212", "#98a096"), ("#87918b", "#98a096"), ("#77762a", "#98a096"), ("#26343a", "#3d4f56"))
LABELS = ("#c9b894", "#cfc7b2", "#d9ccae", "#e4d6a8", "#ad8538", "#9c3a2a", "#3c5a48", "#2b3a4a", "#24211f")


def pub_bottles(k, x0, x1, y, z, seed):
    """What this barkeeper pours from, as it came to stand there: no row of one kind, one nearly empty beside a new one (paler
    glass over what is left in it), a label turned aside or soaked off, a gap where one is in use. Labels without a word."""
    rnd = np.random.default_rng(seed)
    pick = lambda q: q[int(rnd.integers(len(q)))]
    x, last = x0 + float(rnd.uniform(0.0, 0.03)), ""
    while True:
        kind = last if last and rnd.random() < 0.2 else pick(("wine", "tall", "tall", "round", "square", "square", "crock"))
        shape, h, r = BOTTLES[kind]
        h, r, last = h * float(rnd.uniform(0.86, 1.09)), r * float(rnd.uniform(0.9, 1.04)), kind
        wide = r * max(q for _, q in shape)
        if x + 2 * wide > x1:
            return
        x, zz = x + wide, z + float(rnd.uniform(-0.018, 0.014))
        (full, bare), at = pick(DRINKS), float(rnd.choice((0.9, 0.78, 0.62, 0.45, 0.3, 0.14), p=(0.32, 0.18, 0.16, 0.14, 0.12, 0.08))) * h
        turn, side = float(rnd.normal(0, 0.3)) if rnd.random() < 0.8 else float(rnd.uniform(-2.6, 2.6)), pick((-1, 1))
        tag, trim, none = pick(LABELS), pick(LABELS), rnd.random() < 0.14
        lo, hi = {"wine": (0.12, 0.46), "tall": (0.08, 0.36), "round": (0.06, 0.3), "square": (0.12, 0.56), "crock": (0.26, 0.5)}[kind]
        lo, hi = h * (lo + float(rnd.uniform(0, 0.05))), h * (hi - float(rnd.uniform(0, 0.08)))
        half, stop = float(rnd.uniform(0.85, 1.35)), pick(("cork", "cork", "foil", "foil", "spout"))
        if kind == "crock":
            fired = pick(CLAY)
            k.lathe([(r * q, h * p) for p, q in (shape[1:-3:2] + shape[-1:] if k.low else ((0, 0), *shape))] + [(0, h)], "stoneware", 14, x, zz, y, fired, hard=0.9)
            if not k.low:
                a = float(rnd.uniform(-1.4, 1.4)) - math.pi / 2
                ear = lambda out, up: (x + r * out * math.cos(a), y + h * up, zz + r * out * math.sin(a))
                k.sweep(curve([ear(0.5, 0.9), ear(1.05, 0.9), ear(1.3, 0.8), ear(0.98, 0.68)], 2), 0.0045, "stoneware", sides=6, color=fired)
        elif k.low:
            k.lathe([(r * q, h * p) for p, q in shape[1:-3:2] + shape[-1:]] + [(0, h)], "bottle", 14, x, zz, y, full, hard=0.9)
        else:
            pr = [(r * q, h * p) for p, q in shape]
            line = (float(np.interp(at, [b for _, b in pr], [a for a, _ in pr])), at)
            k.lathe([(0, 0), *[q for q in pr if q[1] < at - 1e-6], line], "bottle", 14, x, zz, y, full, hard=0.9)
            k.lathe([line, *[q for q in pr if q[1] > at + 1e-6], (0, h)], "bottle", 14, x, zz, y, bare, hard=0.9)
            neck = r * shape[-1][1]
            if stop == "foil":
                k.lathe([(neck * 1.12, h * 0.89), (neck * 1.14, h * 1.003), (0, h * 1.005)], "enamel_black", 12, x, zz, y, pick(("#6b1f1a", "#1d1c1b", "#8a7030", "#8d8d86")), hard=0.6)
            else:
                k.lathe([(neck * 0.7, h - 0.001), (neck * 0.8, h + 0.013), (0, h + 0.014)], "paper", 9, x, zz, y, "#8f6d47", hard=0.6)
                if stop == "spout":
                    k.sweep(curve([(x, y + h + 0.01, zz), (x, y + h + 0.03, zz), (x + side * 0.016, y + h + 0.046, zz - 0.006)], 2), 0.003, "nickel", sides=5)
        if not none:
            rr = r * (1.215 if kind == "round" else 1.014)
            for c, a0, a1, up0, up1, more in ((tag, turn - half, turn + half, lo, hi, 0.0), (trim, turn - half * 0.98, turn + half * 0.98, lo + (hi - lo) * 0.12, lo + (hi - lo) * 0.2, 0.0004))[:1 if k.low else 2]:
                k.sheet(lambda u, v: ((rr + more) * math.sin(a0 + (a1 - a0) * u) + x, y + up0 + (up1 - up0) * v, zz - (rr + more) * math.cos(a0 + (a1 - a0) * u)), 6, 1, "paper", out=(x, y + (up0 + up1) / 2, zz), color=c)
        x += wide + (float(rnd.uniform(0.05, 0.1)) if rnd.random() < 0.16 else float(rnd.uniform(0.004, 0.022)))


def back_bar(k, t=None):
    """Behind the bar: an old ice chest with three wooden doors, a cupboard with small drawers, a zinc basin; over them mirrors
    between turned posts, two shelves of bottles, a cornice with a spindle rail."""
    u0, v0, u1, v1, H = plan.spots.BACK_BAR
    w, D = (v1 - v0) / 2, u1 - u0 + 0.02
    k.box(-w + 0.01, w - 0.01, 0, 0.09, -D + 0.06, 0, "stage_black", r=0)
    # its body: what shows between the doors
    plane(k, -w, w, 0.09, H - 0.04, -D, PUB)
    for s in (-1, 1):
        with k.at(s * w, 0, -D / 2, turn=s * 90):
            framed(k, -D / 2, D / 2, 0.09, H - 0.04, PUB, n=1, stile=0.07)
    for i in range(3):
        fridge_door(k, 0.11 + i * 0.6, 0.67 + i * 0.6, 0.14, 0.86, -D, i % 2 == 0)
    for i in range(3):                                                          # the cupboard: a drawer over a door
        x0, x1 = -1.31 + i * 0.46, -0.87 + i * 0.46
        k.box(x0, x1, 0.715, 0.865, -D - 0.018, -D, PUB, r=0.005)
        framed(k, x0, x1, 0.14, 0.69, PUB, n=1, stile=0.065, foot=0.065, head=0.065, z=-D - 0.014)
        if not k.low:
            k.box(x0, x1, 0.14, 0.69, -D - 0.0138, -D, PUB, r=0.0, skip="-z +z")
            c = (x0 + x1) / 2                                                       # a cup of brass to pull it by
            k.sheet(lambda u, v: (c + 0.042 * math.cos(math.pi * u), 0.8 - 0.026 * math.sin(math.pi * u) * math.sin(v * math.pi / 2), -D - 0.018 - 0.022 * math.sin(math.pi * u) * math.cos(v * math.pi / 2)), 8, 4, BRASS, out=(c, 0.8, -D), both=True)
            knob(k, x1 - 0.035, 0.44, -D - 0.014, 0.012, BRASS)
    framed(k, -w + 0.01, -1.33, 0.09, H - 0.04, PUB, n=1, stile=0.07, z=-D - 0.012)
    with finer(k, 0.1):
        k.slab([(-w - 0.01, 0), (-w - 0.01, -D - 0.022), (w, -D - 0.022), (w, 0)], H - 0.04, H, "marble_top", r=0.007)
    # the basin, let into its top
    k.box(-1.83, -1.37, H, H + 0.008, -0.5, -0.14, "zinc", r=0.003)
    k.box(-1.805, -1.395, H + 0.0081, H + 0.009, -0.475, -0.165, "steel_dark", r=0)
    k.sweep(curve([(-1.6, H, -0.09), (-1.6, H + 0.2, -0.09), (-1.6, H + 0.26, -0.14), (-1.6, H + 0.24, -0.2), (-1.6, H + 0.2, -0.21)], 1 if k.low else 3), 0.0095, BRASS, sides=8)
    # over it: the back, posts, mirrors, shelves
    y0, y1, z, posts = H, 2.12, -0.035, (-w + 0.045, -0.62, 0.62, w - 0.045)
    k.box(-w, w, y1, y1 + 0.03, -0.225, 0, PUB, r=0.004)
    for x in posts:
        k.box(x - 0.045, x + 0.045, y0, y0 + 0.08, -0.215, 0, PUB, r=0.005)
        turned(k, x, -0.165, y0 + 0.08, y1 - 0.05, 0.031, PUB, COLUMN, 16)
        k.box(x - 0.045, x + 0.045, y1 - 0.05, y1, -0.215, 0, PUB, r=0.005)
        plane(k, x - 0.045, x + 0.045, y0 + 0.08, y1 - 0.05, z, PUB, "y")
    for a, b in zip(posts, posts[1:]):
        a, b, lo, hi = a + 0.045, b - 0.045, y0 + 0.13, y1 - 0.045
        plane(k, a, b, y0, lo, z, PUB)
        plane(k, a, b, hi, y1, z, PUB)
        around(k, a, b, lo, hi, ((0, 0), (0.0, 0.012), (0.012, 0.018), (0.024, 0.012), (0.03, 0.002)), PUB, sign=-1, z=z)
        plane(k, a + 0.028, b - 0.028, lo + 0.028, hi - 0.028, z - 0.001, "mirror_bar")
        for j, y in enumerate((1.34, 1.7)):
            k.box(a, b, y, y + 0.02, -0.17, z, WORN, r=0.004)
            if not k.low:
                k.sweep([(a, y + 0.055, -0.166), (b, y + 0.055, -0.166)], 0.0035, BRASS, sides=5, caps=False)
            pub_bottles(k, a + 0.03, b - 0.03, y + 0.02, -0.11, 43 + j * 5 + round(a * 7))
        k.lamp("strip", (a + b) / 2, y1 - 0.012, -0.19, way=(0, -1, 0.3), long=b - a - 0.1, w=1.15)
        k.box(a + 0.02, b - 0.02, y1 - 0.014, y1 - 0.004, -0.2, -0.185, "strip", r=0)
        k.box(a, b, y1 - 0.045, y1, -0.222, -0.208, PUB, r=0.003)                     # the board it hides behind
    run(k, -w, w, [(0, y1 + 0.03), (0.225, y1 + 0.03), (0.23, y1 + 0.05), (0.222, y1 + 0.06), (0.222, y1 + 0.1), (0.24, y1 + 0.125), (0.262, y1 + 0.14), (0.262, y1 + 0.16), (0, y1 + 0.165)], PUB)
    for s in (-1, 1):
        k.ball(0.026, PUB, s * (w - 0.03), y1 + 0.27, -0.23, 10, 6)
    k.sweep([(-w + 0.03, y1 + 0.245, -0.23), (w - 0.03, y1 + 0.245, -0.23)], (0.009, 0.011), PUB, "rect")
    for i in range(12 if k.low else 47):
        x = -w + 0.03 + i * (2 * w - 0.06) / (11 if k.low else 46)
        if k.low:
            k.box(x - 0.007, x + 0.007, y1 + 0.163, y1 + 0.24, -0.237, -0.223, PUB, r=0, skip="-y +y +z")
        else:
            k.lathe([(0.004, 0), (0.0065, 0.012), (0.0045, 0.024), (0.008, 0.042), (0.004, 0.06), (0.0055, 0.075)], PUB, 6, x, -0.23, y1 + 0.163, hard=2)
    # on its top
    with k.at(-0.38, H, -0.24, turn=8):
        wireless(k)
    if k.low:
        return
    for i in range(4):                                                            # on the cornice: jugs nobody uses, a copper kettle
        with k.at(-1.5 + i * 0.95, y1 + 0.163, -0.12):
            C.jug(k, 0.21 - 0.02 * (i % 3), i % 2 == 0) if i != 2 else C.kettle(k, "copper")
    for i in range(12):
        S.wine_glass(k, 0.82 + (i % 6) * 0.085, -0.34 - 0.09 * (i // 6), H, 0.92)
    towel(k, 1.03, -0.385, 0.56, 0.24, H, "#3f5872")
    with k.at(0.36, H, -0.36):                                                   # the coffee mill
        k.box(-0.055, 0.055, 0, 0.115, -0.055, 0.055, "oak_red", r=0.004)
        knob(k, 0, 0.045, -0.055, 0.008, BRASS)
        k.lathe([(0.052, 0.115), (0.05, 0.13), (0.03, 0.165), (0.008, 0.175), (0.006, 0.2), (0, 0.2)], BRASS, 18, hard=1)
        k.sweep(curve([(0, 0.196, 0), (0.05, 0.2, 0.0), (0.1, 0.2, 0.02)], 2), 0.0045, "blacklead", sides=6)
        k.lathe([(0.008, 0.2), (0.012, 0.225), (0, 0.235)], "ebony", 8, 0.1, 0.02)
    for i, x in enumerate((-0.95, -0.83, -0.73)):
        k.lathe([(0, 0), (0.045, 0), (0.05, 0.02), (0.05, 0.11 + 0.03 * i), (0.04, 0.13 + 0.03 * i), (0, 0.13 + 0.03 * i)], "stoneware" if i != 1 else "stoneware_blue", 14, x, -0.3, H, hard=0.9)
    with k.at(1.6, H, -0.33, turn=-14):                                           # a tray with small glasses
        k.lathe([(0, 0), (0.15, 0), (0.165, 0.014), (0.16, 0.014), (0.148, 0.004), (0, 0.004)], "nickel", 26)
        for i in range(6):
            S.tumbler(k, 0.085 * math.cos(i * 1.05), 0.085 * math.sin(i * 1.05), 0.004, r=0.024, h=0.06)
    k.cushion(-1.35, -1.2, H, H + 0.035, -0.42, -0.24, "tea_cloth", r=0.014, mid=2, color="#b9c0b8")


# ---------------------------------------------------------------- the front room
def pool_table(k, t=None):
    """The pool table: a dark cabinet with brass at its corners, four square legs, a window its balls run back behind. Its cloth,
    rails and balls make way for the game's own once somebody is near (web/src/toys/pool.ts): they lie in the box it takes over."""
    a, b, y, rail = 1.12, 0.635, 0.745, 0.797
    # the cabinet, under what the game draws itself
    lo, hi = 0.4, 0.728
    for x, z, turn, half in ((0, -b, 0, a), (0, b, 180, a), (a, 0, 90, b), (-a, 0, -90, b)):
        with k.at(x, 0, z, turn=turn):
            framed(k, -half, half, lo, hi, DEEP, n=3 if half > 1 else 1, stile=0.13, foot=0.055, head=0.055, section=SUNK)
            run(k, -half, half, [(0, hi - 0.03), (0.01, hi - 0.026), (0.014, hi - 0.01), (0.014, hi), (0, hi)], PUB, ends=False, mitre=(1, 1))
            run(k, -half, half, [(0, lo - 0.006), (0.012, lo - 0.002), (0.014, lo + 0.014), (0.006, lo + 0.024), (0, lo + 0.028)], PUB, ends=False, mitre=(1, 1))
    k.quad((-a, lo, -b), (2 * a, 0, 0), (0, 0, 2 * b), (0, -1, 0), "stage_black")
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (a - 0.1), sz * (b - 0.1)
            k.box(x - 0.062, x + 0.062, 0.05, lo, z - 0.062, z + 0.062, DEEP, r=0.008)
            k.box(x - 0.05, x + 0.05, 0.0, 0.05, z - 0.05, z + 0.05, "blacklead", r=0.004)
            if not k.low:
                around_ = ((-0.07, 0.07, 0.3, 0.32), (-0.07, 0.07, 0.36, 0.375))
                for x0, x1, y0, y1 in around_:
                    k.box(x + x0, x + x1, y0, y1, z - 0.07, z + 0.07, DEEP, r=0.004)
                for y in (lo + 0.045, hi - 0.05):                                      # brass shoes at its corners, top and foot, screwed on
                    k.box(*sorted((sx * (a - 0.05), sx * (a + 0.0045))), y - 0.02, y + 0.02, *sorted((sz * (b - 0.05), sz * (b + 0.0045))), BRASS, r=0.003)
                    for q in (0.012, 0.038):
                        k.ball(0.0035, "brass_bright", sx * (a - q), y, sz * (b + 0.0045), 6, 4)
                        k.ball(0.0035, "brass_bright", sx * (a + 0.0045), y, sz * (b - q), 6, 4)
    # the window its balls run back behind, and where they are let out
    k.box(-0.36, 0.36, 0.47, 0.56, -b - 0.004, -b + 0.02, "stage_black", r=0)
    around(k, -0.36, 0.36, 0.47, 0.56, ((0, 0.004), (0.003, 0.012), (0.016, 0.012), (0.021, 0)), BRASS, z=-b)
    if not k.low:
        for i in range(5):
            k.ball(0.0255, "gloss_ball", -0.32 + i * 0.054, 0.4985, -b - 0.0035, 12, 7, color=("#b8312a", "#d9a321", "#ece6d6", "#1f4f8f", "#2f6d3f")[i])
        k.box(0.62, 0.86, 0.45, 0.63, -b - 0.009, -b, "steel", r=0.004)
        k.box(0.7, 0.703, 0.52, 0.56, -b - 0.0095, -b - 0.009, "stage_black", r=0)
        knob(k, 0.79, 0.54, -b - 0.009, 0.016, "chrome")
    # what the game takes over: rails, cloth, cushions, six holes, the balls
    e = 0.105
    for s in (-1, 1):
        k.box(-a, a, y - 0.008, rail, s * (b - e / 2) - e / 2, s * (b - e / 2) + e / 2, PUB, r=0.007)
        k.box(s * (a - e / 2) - e / 2, s * (a - e / 2) + e / 2, y - 0.008, rail, -b + e, b - e, PUB, r=0.007, grain="z")
        k.box(-a + e, a - e, y, y + 0.036, s * (b - e - 0.02) - 0.02, s * (b - e - 0.02) + 0.02, "cloth_green", r=0.006)
        k.box(s * (a - e - 0.02) - 0.02, s * (a - e - 0.02) + 0.02, y, y + 0.036, -b + e, b - e, "cloth_green", r=0.006)
    k.quad((-a + e, y, -b + e), (2 * (a - e), 0, 0), (0, 0, 2 * (b - e)), (0, 1, 0), "cloth_green")
    for x in (-a + 0.09, 0, a - 0.09):
        for s in (-1, 1):
            k.lathe([(0.052, rail + 0.001), (0, rail + 0.001)], "stage_black", 14, x, s * (b - 0.09))
    if not k.low:
        for i, (x, z) in enumerate(((-0.6, 0.02), (0.3, 0.0), (0.349, -0.029), (0.349, 0.029), (0.398, -0.058), (0.398, 0.0), (0.398, 0.058), (0.447, -0.087), (0.447, -0.029), (0.447, 0.029), (0.447, 0.087), (0.496, -0.116), (0.496, -0.058), (0.496, 0), (0.496, 0.058), (0.496, 0.116))):
            k.ball(0.0275, "gloss_ball", x, y + 0.0275, z, 10, 6, color=("#efe8d8", "#d9a321", "#1f4f8f", "#b8312a", "#5b3a86", "#d06c26", "#2f6d3f", "#7d2430", "#1b1b1d")[i % 9])


MATS.setdefault("gloss_ball", ("#d9d2c2", "gloss", 0.06, 0))


THREAD = 0.0055                                                               # from one thread of a fringe to the next


def threads(k, at, n, long, color=None, round=False):
    """A fringe: `n` threads side by side and a second row behind their gaps, so nobody looks between them at the bulb. `at(q)`:
    where thread q hangs, which way it looks and which way the next one is. `round`: it closes on itself."""
    P, N, T, F = [], [], [], []
    for half, back, m in ((0.0, 0.0, n), (0.5, 0.0035, n if round else n - 1)):
        for i in range(m):
            q = i + half
            p, out, way = at(q)
            p, h, lean = p - out * back, long * (1 + 0.1 * math.sin(q * 5.1) + 0.05 * math.sin(q * 1.3)), 0.0018 * math.sin(q * 2.7)
            s, down = len(P), np.array([0, h, 0])
            P += [p - way * 0.0024, p + way * 0.0024, p + way * (0.0017 + lean) - down, p + way * (lean - 0.0017) - down]
            N += [out] * 4
            T += [(q * THREAD, 0), (q * THREAD + 0.0048, 0), (q * THREAD + 0.0048, h), (q * THREAD, h)]
            F += [(s, s + 1, s + 2), (s, s + 2, s + 3)]
    for w in (1, -1):
        k.add(P, [tuple(w * v) for v in N], T, F, "fringe", color)


def pool_lamp(k, t):
    """The long lamp over the pool table (along x, y 0 its rim): green enamel with a gold fringe, brass at its edge, two chains."""
    a, b, up = 0.7, 0.175, t["up"]
    sec = [(b, 0.0), (b * 0.98, 0.022), (b * 0.6, 0.105), (b * 0.42, 0.13)]
    for s in (-1, 1):
        for (p, y), (q, z) in zip(sec, sec[1:]):
            n = np.array([0, p - q, z - y]) / math.hypot(p - q, z - y)
            ap, aq = a - (b - p), a - (b - q)
            for way, mat, off in ((1, "enamel_green", 0.0), (-1, "enamel_white", 0.003)):
                k.add([(-ap, y, s * (p - off)), (ap, y, s * (p - off)), (aq, z, s * (q - off)), (-aq, z, s * (q - off))], [(0, way * n[1], way * s * n[2])] * 4, [(-ap, y), (ap, y), (aq, z), (-aq, z)], [(0, 1, 2), (0, 2, 3)], mat)
                k.add([(s * (ap - off), y, -p), (s * (ap - off), y, p), (s * (aq - off), z, q), (s * (aq - off), z, -q)], [(way * s * n[2], way * n[1], 0)] * 4, [(-p, y), (p, y), (q, z), (-q, z)], [(0, 1, 2), (0, 2, 3)], mat)
    t0, t1 = b * 0.42, a - b * 0.58
    k.box(-t1, t1, 0.128, 0.137, -t0, t0, "enamel_green", r=0.003)
    k.sweep([(-a, 0, -b), (a, 0, -b), (a, 0, b), (-a, 0, b)], 0.0055, BRASS, sides=6, closed=True)
    k.sweep([(-t1, 0.136, 0), (t1, 0.136, 0)], (0.006, 0.02), BRASS, "rect")
    rim = [(-a, -b), (a, -b), (a, b), (-a, b), (-a, -b)]
    for (x0, z0), (x1, z1) in zip(rim, rim[1:]):                                    # the fringe: threads under a band
        ln = math.hypot(x1 - x0, z1 - z0)
        way, out = np.array([(x1 - x0) / ln, 0, (z1 - z0) / ln]), np.array([(z1 - z0) / ln, 0, -(x1 - x0) / ln])
        if k.low:
            k.quad((x0, -0.05, z0), tuple(way * ln), (0, 0.05, 0), tuple(out), "fringe")
            k.quad((x0, -0.05, z0), tuple(way * ln), (0, 0.05, 0), tuple(-out), "fringe")
            continue
        n = int(ln / THREAD)
        threads(k, lambda q: (np.array([x0, 0, z0]) + way * (q + 0.5) * ln / n + out * 0.004, out, way), n, 0.047)
    for s in (-1, 1):
        x = s * 0.44
        k.lathe([(0.03, 0.136), (0.03, 0.142), (0.012, 0.15), (0.01, 0.17), (0, 0.172)], BRASS, 12, x)
        if k.low:
            k.sweep([(x, 0.17, 0), (x, up, 0)], 0.006, BRASS, sides=6, caps=False)
        else:
            m = int((up - 0.18) / 0.028)
            for i in range(m):
                with k.at(x, 0.182 + (i + 0.5) * (up - 0.19) / m, 0, turn=90 * (i % 2)):
                    k.sweep([(0.007 * math.cos(q), 0.018 * math.sin(q), 0) for q in np.arange(8) * math.pi / 4], 0.0021, BRASS, sides=4, closed=True)
        k.lathe([(0.011, up - 0.04), (0.035, up - 0.014), (0.04, up), (0, up)], BRASS, 14, x, hard=1)
    for x in (-0.44, 0, 0.44):
        k.ball(0.029, "bulb", x, 0.052, 0, 12, 8)
        k.lathe([(0.016, 0.075), (0.016, 0.128)], BRASS, 10, x)
        k.lamp("pendant", x, 0.045, 0, r=0.175, w=1.45)


def dart_corner(k, t=None):
    """The dart board in its square of cork and oak, a lamp on an arm over it, a runner with a brass line to throw from. (Its
    slate hangs beside it, `slate`.)"""
    y, f = 1.73, -0.074                                                             # its face, where the game has its darts stick
    k.box(-0.3, 0.3, y - 0.3, y + 0.3, -0.045, -0.018, "oak_dull", r=0.004, color="#8a6a45")
    around(k, -0.3, 0.3, y - 0.3, y + 0.3, ((0, 0.018), (0, 0.055), (0.006, 0.062), (0.026, 0.062), (0.034, 0.054), (0.036, 0.0)), DEEP)
    with k.at(0, y, f + 0.0361, tilt=-90):                                          # the board's face up while it is turned
        k.lathe([(0.226, -0.016), (0.226, 0.03), (0.22, 0.036), (0.17, 0.036)], "board", 40)
        n = 20
        k.lathe([(0.0064, 0.0362), (0, 0.0362)], "bauble_red", 12)
        for s in range(n):
            a0, a1 = (s - 0.5) / n * 2 * math.pi, (s + 0.5) / n * 2 * math.pi
            for r0, r1, kind in ((0.0064, 0.0159, 1), (0.0159, 0.099, 0), (0.099, 0.107, 2), (0.107, 0.162, 0), (0.162, 0.17, 2)):
                c = {0: ("#1d1c1b", "#cdbb92")[s % 2], 1: "#1f6b45", 2: ("#8f1713", "#1f6b45")[s % 2]}[kind]
                m = 1 if k.low else 2
                pts, F = [], []
                for i in range(m + 1):
                    a = a0 + (a1 - a0) * i / m
                    pts += [(r0 * math.sin(a), 0.0361, r0 * math.cos(a)), (r1 * math.sin(a), 0.0361, r1 * math.cos(a))]
                for i in range(m):
                    F += [(2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2)]
                k.add(pts, [(0, 1, 0)] * len(pts), [(p[0], p[2]) for p in pts], F, "board", c)
        if not k.low:
            for r in (0.0159, 0.099, 0.107, 0.162, 0.17):
                k.sweep([(x, 0.0368, z) for x, z in circle(r, 40)], 0.0007, "chrome", sides=3, closed=True)
            for s in range(n):
                a = (s + 0.5) / n * 2 * math.pi
                k.sweep([(0.016 * math.sin(a), 0.0368, 0.016 * math.cos(a)), (0.17 * math.sin(a), 0.0368, 0.17 * math.cos(a))], 0.0007, "chrome", sides=3, caps=False)
    k.sweep(curve([(0, y + 0.42, -0.02), (0, y + 0.52, -0.12), (0, y + 0.5, -0.34)], 1 if k.low else 3), 0.007, BRASS, sides=7)
    with face_out(k, 0, y + 0.42, 0):
        k.lathe([(0.04, 0), (0.036, 0.012), (0.012, 0.02), (0, 0.024)], BRASS, 14, hard=1)
    k.lathe([(0, 0.03), (0.066, 0.005), (0.078, -0.05), (0.082, -0.05), (0.07, 0.01), (0.02, 0.05), (0, 0.052)], "enamel_green", 18, 0, -0.35, y + 0.47)
    k.ball(0.02, "bulb", 0, y + 0.462, -0.35, 8, 5)
    k.lamp("spot", 0, y + 0.45, -0.35, way=(0, -0.82, 0.57), w=1.1)
    with finer(k, 0.24):
        k.box(-0.36, 0.36, 0, 0.006, -2.62, -0.12, "sisal", r=0.003, grain="z")
        for x0, x1, z0, z1 in ((-0.325, -0.27, -2.585, -0.155), (0.27, 0.325, -2.585, -0.155), (-0.27, 0.27, -2.585, -2.53), (-0.27, 0.27, -0.21, -0.155)):
            k.quad((x0, 0.0064, z0), (0, 0, z1 - z0), (x1 - x0, 0, 0), (0, 1, 0), "sisal_red")
    k.box(-0.36, 0.36, 0.0055, 0.0085, -2.395, -2.37, "brass_bright", r=0)


def slate(k, t=None):
    """A slate in its frame (y 0 its foot), wiped, a ledge with a stub of chalk, a sponge on a string."""
    w, h = 0.21, 0.5
    plane(k, -w + 0.02, w - 0.02, 0.02, h - 0.02, -0.0405, "chalkboard")                    # where the game chalks up the scores
    around(k, -w + 0.022, w - 0.022, 0.022, h - 0.022, ((0, 0.0405), (0.002, 0.048), (0.018, 0.05), (0.022, 0.046), (0.022, 0)), PUB)
    k.box(-0.13, 0.13, -0.012, 0.0, -0.075, 0, PUB, r=0.003)
    if k.low:
        return
    k.sweep([(-0.07, 0.006, -0.06), (-0.03, 0.006, -0.057)], 0.0045, "chalk", sides=6)
    k.sweep([(0.02, 0.006, -0.056), (0.05, 0.006, -0.062)], 0.0045, "chalk", sides=6)
    k.sweep([(0.17, 0.0, -0.035), (0.172, -0.12, -0.03)], 0.0012, "paper", sides=4)
    k.cushion(0.145, 0.2, -0.165, -0.12, -0.05, -0.012, "tea_cloth", r=0.012, color="#c9a552")


def stove(k, t=None):
    """The pot-bellied stove on its zinc plate: cast iron blackened with stove polish, nickel rings, mica windows the fire shows
    behind, its pipe up the wall and in."""
    c, z = "blacklead", -0.42
    k.box(-0.34, 0.34, 0, 0.007, -0.84, -0.02, "zinc", r=0.002)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        p = [(0.13, 0.13), (0.19, 0.115), (0.215, 0.06), (0.235, 0.008)]
        k.sweep(curve([(q * math.cos(a), y, z + q * math.sin(a)) for q, y in p], 1 if k.low else 3), (0.013, 0.017), c, "rect", scale=None if k.low else np.linspace(1.3, 0.8, 10))
    k.lathe([(0, 0.11), (0.15, 0.11), (0.19, 0.125), (0.196, 0.15), (0.18, 0.168), (0.176, 0.18)], c, 30, 0, z, hard=0.9)
    k.lathe([(0.176, 0.18), (0.205, 0.215), (0.236, 0.3), (0.246, 0.385), (0.24, 0.46), (0.214, 0.545), (0.182, 0.61)], c, 34, 0, z, hard=2)
    for y, r in ((0.175, 0.19), (0.612, 0.194)):
        k.lathe([(r - 0.018, y - 0.004), (r - 0.002, y - 0.002), (r + 0.002, y + 0.008), (r - 0.002, y + 0.018), (r - 0.018, y + 0.02)], "nickel", 32, 0, z, hard=2)
    k.lathe([(0.18, 0.63), (0.17, 0.67), (0.172, 0.71), (0.19, 0.735), (0.226, 0.745), (0.232, 0.757), (0.226, 0.769), (0.0, 0.769)], c, 32, 0, z, hard=0.9)
    if not k.low:
        for r in (0.055, 0.105, 0.155):
            k.lathe([(r - 0.003, 0.7692), (r, 0.7715), (r + 0.003, 0.7692)], c, 30, 0, z)
        for i in range(12):                                                          # ribs cast in the belly
            a = (i + 0.5) / 12 * 2 * math.pi
            if abs((a - 1.5 * math.pi + math.pi) % (2 * math.pi) - math.pi) < 0.5:
                continue
            k.sweep([((r + 0.001) * math.cos(a), y, z + (r + 0.001) * math.sin(a)) for r, y in ((0.186, 0.195), (0.208, 0.22), (0.237, 0.3), (0.247, 0.385), (0.241, 0.46), (0.216, 0.54), (0.19, 0.595))], 0.0045, c, sides=5)
    # the door: a frame with four panes of mica, the fire behind them
    f = z - 0.262
    k.box(-0.105, 0.105, 0.255, 0.515, f, z - 0.17, c, r=0.009)
    for x in (-0.078, 0.004):
        for y in (0.285, 0.39):
            k.quad((x, y, f - 0.0008), (0.074, 0, 0), (0, 0.095, 0), (0, 0, -1), "mica")
    for box in ((-0.09, 0.09, 0.27, 0.284), (-0.09, 0.09, 0.485, 0.499), (-0.09, -0.078, 0.284, 0.485), (0.078, 0.09, 0.284, 0.485), (-0.004, 0.004, 0.284, 0.485), (-0.078, 0.078, 0.38, 0.39)):
        k.box(*box, f - 0.006, f, "nickel", r=0 if k.low else 0.002)
    k.lamp("fire", 0, 0.385, f - 0.02, way=(0, -0.12, -1), w=1.3)
    k.box(-0.085, 0.085, 0.13, 0.17, z - 0.232, z - 0.15, c, r=0.005)
    if not k.low:
        k.sweep(curve([(0.1, 0.4, f - 0.004), (0.118, 0.4, f - 0.02), (0.13, 0.36, f - 0.026), (0.132, 0.32, f - 0.022)], 3), 0.0055, "nickel", sides=7)
        knob(k, 0, 0.15, z - 0.232, 0.012, "nickel")
        for y in (0.3, 0.47):
            k.sweep([(-0.112, y - 0.02, f + 0.012), (-0.112, y + 0.02, f + 0.012)], 0.008, c, sides=7)
        with k.at(0.055, 0.7715, z + 0.02, turn=-35):
            C.kettle(k, "enamel_blue_deep")
    # the pipe
    p, r = -0.19, 0.06
    line = [(0, 0.69, z + 0.1), (0, 0.69, p - 0.05), (0, 0.715, p - 0.012), (0, 0.76, p), (0, 2.08, p), (0, 2.145, p + 0.022), (0, 2.17, p + 0.075), (0, 2.17, 0.0)]
    k.sweep(line if not k.low else [line[0], line[2], line[4], line[6], line[7]], r, "stove_pipe", sides=14, caps=False)
    with k.at(0, 2.17, 0, tilt=-90):
        k.lathe([(0.11, 0), (0.108, 0.007), (0.075, 0.016), (0.061, 0.026)], BRASS, 22, hard=1)
    if not k.low:
        for y in (0.98, 1.52, 2.03):
            k.lathe([(0.0603, y - 0.018), (0.0635, y - 0.012), (0.0635, y + 0.012), (0.0603, y + 0.018)], "stove_pipe", 20, 0, p, hard=1)
        k.sweep([(-0.05, 1.2, p - 0.035), (-0.085, 1.2, p - 0.06)], 0.004, "iron", sides=5)
        k.sweep([(-0.085, 1.175, p - 0.06), (-0.085, 1.225, p - 0.06)], 0.006, "nickel", sides=6)


MATS.setdefault("stove_pipe", ("#26262a", "metal_paint", 0.5, 0))


def stove_wall(k, t=None):
    """The tiles behind the stove, bottle green with a cream edge, set by hand, in a frame of wood with a shelf over them: plates, a
    jug, two candlesticks."""
    w, h, nx, ny = 0.55, 1.5, 8, 11
    with finer(k, 0.3):
        plane(k, -w, w, 0.0, h, -0.007, "tile_joint")
    a, b, e, up = 2 * w / nx, h / ny, 0.0016, 0.0075
    for i in range(nx):
        for j in range(ny):
            edge = i in (0, nx - 1) or j == ny - 1
            m = "tile_edge" if edge else "tile_stove"
            tone = shade(m, (0.96, 1.03)[k.rnd.randrange(2)] if edge else (0.82, 1.0, 1.14, 0.91)[k.rnd.randrange(4)])
            x0, x1, y0, y1 = -w + i * a + e, -w + (i + 1) * a - e, j * b + e, (j + 1) * b - e
            if k.low:
                plane(k, x0, x1, y0, y1, -0.012, m, color=tone)
                continue
            dx, dy = k.rnd.uniform(-0.0007, 0.0007), k.rnd.uniform(-0.0007, 0.0007)       # none lies quite flat
            z = lambda x, y: -0.0155 + dx * (x - x0) / a + dy * (y - y0) / b
            tilt = np.array([dx / a, dy / b, -1.0])
            inner = [(x0 + up, y0 + up), (x1 - up, y0 + up), (x1 - up, y1 - up), (x0 + up, y1 - up)]
            outer = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
            k.add([(x, y, z(x, y)) for x, y in inner], [tuple(tilt / np.linalg.norm(tilt))] * 4, inner, [(0, 1, 2), (0, 2, 3)], m, tone)
            for q, n in enumerate(((0, -1), (1, 0), (0, 1), (-1, 0))):              # its rounded edge
                p0, p1 = outer[q], outer[(q + 1) % 4]
                i0, i1 = inner[q], inner[(q + 1) % 4]
                far, close = np.array([n[0], n[1], -0.55]), np.array([0.25 * n[0], 0.25 * n[1], -1.0])
                k.add([(*p0, -0.007), (*p1, -0.007), (*i1, z(*i1)), (*i0, z(*i0))], [tuple(far / np.linalg.norm(far))] * 2 + [tuple(close / np.linalg.norm(close))] * 2, [p0, p1, i1, i0], [(0, 1, 2), (0, 2, 3)], m, tone)
    around(k, -w, w, 0.0, h, ((0, 0.012), (0.002, 0.026), (0.012, 0.03), (0.034, 0.03), (0.042, 0.022), (0.044, 0)), PUB, sides="lrt")
    k.box(-w - 0.07, w + 0.07, h + 0.04, h + 0.066, -0.115, 0, PUB, r=0.006)
    for s in (-1, 1):
        k.box(s * (w - 0.08) - 0.015, s * (w - 0.08) + 0.015, h - 0.06, h + 0.04, -0.075, -0.03, PUB, r=0.004)
    y = h + 0.066
    for x, m, r in ((-0.36, "enamel_blue_deep", 0.09), (0.34, "stoneware", 0.095)):
        with k.at(x, y + r, -0.03, tilt=-80):
            k.lathe([(0, 0.004), (r * 0.6, 0.006), (r, 0.018), (r, 0.022), (r * 0.62, 0.012), (0, 0.01)], "porcelain", 22)
            k.lathe([(r * 0.62, 0.0125), (r * 0.93, 0.0205)], m, 22)
    if k.low:
        return
    for x in (-0.52, 0.55):
        k.lathe([(0.034, 0), (0.036, 0.006), (0.012, 0.018), (0.009, 0.05), (0.015, 0.062), (0.008, 0.075), (0.014, 0.1), (0.022, 0.104), (0.012, 0.112), (0, 0.112)], BRASS, 16, x, -0.06, y, hard=1)
        candle(k, x, -0.06, y + 0.11, 0.1, 0.0095)
    with k.at(-0.16, y, -0.06):
        C.jug(k, 0.17, True)
    with k.at(0.15, y, -0.06, turn=20):
        k.box(-0.05, 0.05, 0, 0.1, -0.03, 0.03, "enamel_red", r=0.006)
        k.box(-0.052, 0.052, 0.09, 0.106, -0.032, 0.032, "enamel_cream", r=0.004)


def savings_box(k, t=None):
    """The savings club's box: a slot and a little door for every member. Nobody's number is on them."""
    n, m, a, b, D = 8, 6, 0.078, 0.084, 0.115
    w, y = n * a / 2, 0.055
    k.box(-w - 0.035, w + 0.035, 0, y + m * b + 0.05, -D, 0, PUB, r=0.006, skip="+z")
    around(k, -w, w, y, y + m * b, ((0, 0), (0, 0.012), (0.01, 0.017), (0.022, 0.013), (0.03, 0)), PUB, z=-D)
    crest = [(-w - 0.03, 0), (w + 0.03, 0), (w + 0.02, 0.03), (0.17, 0.045), (0.12, 0.085), (0.05, 0.12), (0, 0.126), (-0.05, 0.12), (-0.12, 0.085), (-0.17, 0.045), (-w - 0.02, 0.03)]
    with k.at(0, y + m * b + 0.05, -0.05, tilt=-90):
        k.slab(crest, 0, 0.028, PUB, r=0.005)
    if k.low:
        plane(k, -w, w, y, y + m * b, -D - 0.004, "pub_green")
    for j in range(m):
        for i in range(n):
            x, q = -w + (i + 0.5) * a, y + (j + 0.5) * b
            if k.low:
                k.quad((x - 0.024, q + 0.012, -D - 0.006), (0.048, 0, 0), (0, 0.007, 0), (0, 0, -1), "stage_black")
                continue
            c = shade("pub_green", (1.0, 0.92, 1.1, 0.97)[(i * 3 + j * 5) % 4])
            k.box(x - a / 2 + 0.0022, x + a / 2 - 0.0022, q - b / 2 + 0.0022, q + b / 2 - 0.0022, -D - 0.008, -D, "pub_green", r=0.0022, color=c)
            k.box(x - 0.026, x + 0.026, q + 0.008, q + 0.021, -D - 0.0102, -D - 0.008, "brass_bright", r=0.001)
            k.box(x - 0.021, x + 0.021, q + 0.0128, q + 0.0163, -D - 0.0106, -D - 0.0102, "stage_black", r=0)
            k.ball(0.0052, BRASS, x, q - 0.017, -D - 0.011, 7, 4)
    if not k.low:
        for x in (-0.14, 0.14):
            with face_out(k, x, y + m * b + 0.027, -D):
                k.lathe([(0.012, 0), (0.011, 0.004), (0, 0.005)], "brass_bright", 12)


def trophies(k, t=None):
    """A shelf with what the club won: cups, a pigeon clock, pennants pinned under it."""
    w = 0.58
    k.box(-w, w, 0, 0.022, -0.17, 0, PUB, r=0.005)
    for s in (-1, 1):
        k.sweep(curve([(s * (w - 0.12), -0.16, -0.005), (s * (w - 0.12), -0.09, -0.03), (s * (w - 0.12), -0.005, -0.14)], 1 if k.low else 3), (0.012, 0.01), PUB, "rect")
    for i, (x, h, m) in enumerate(((-0.46, 0.27, "nickel"), (-0.27, 0.19, "brass_bright"), (0.27, 0.23, "nickel"), (0.45, 0.31, "brass_bright"))):
        if k.low and i % 3:
            continue
        with k.at(x, 0.022, -0.09, turn=12 * (i - 1)):
            C.cup_prize(k, h, m)
    if not k.low:
        with k.at(0.0, 0.022, -0.085):
            C.pigeon_clock(k)
    for i in range(6):                                                                 # pennants on a cord
        x = -0.43 + i * 0.172
        c = ("#7a2420", "#c9ae6e", "#2f4a3a", "#c9ae6e", "#27405f", "#7a2420")[i]
        y = -0.05 - 0.02 * math.sin((i + 0.5) / 6 * math.pi)
        for s in (-1, 1):
            k.add([(x - 0.06, y, -0.021), (x + 0.06, y, -0.021), (x + 0.004, y - 0.21, -0.018)], [(0, 0, s)] * 3, [(0, 0), (0.12, 0), (0.06, 0.2)], [(0, 1, 2)], "wool_red", c)
        if not k.low:
            k.box(x - 0.062, x + 0.062, y - 0.003, y + 0.005, -0.0245, -0.0185, "fringe", r=0.001)


def pin_board(k, t=None):
    """The cork board: slips and folded sheets under pins (grey lines, nothing to read), in a dark frame. y 0 its middle."""
    w, h = 0.45, 0.35
    plane(k, -w, w, -h, h, -0.02, "oak_dull", color="#a07a4d")
    around(k, -w, w, -h, h, ((0, 0.019), (0.002, 0.028), (0.012, 0.032), (0.034, 0.03), (0.04, 0.02), (0.04, 0)), PUB)
    rnd = np.random.default_rng(5)
    for i, (x, y, a, b) in enumerate(((-0.29, 0.13, 0.105, 0.15), (-0.05, 0.16, 0.1, 0.12), (0.2, 0.12, 0.15, 0.105), (0.37, 0.19, 0.055, 0.08), (-0.33, -0.17, 0.075, 0.105), (-0.13, -0.14, 0.09, 0.13), (0.1, -0.17, 0.075, 0.075), (0.31, -0.13, 0.095, 0.14))):
        c = ("#e9e2cf", "#e4d6a8", "#dfe3e0", "#e2b9a0", "#cfdcc4", "#ece6d8", "#e4d6a8", "#e9e2cf")[i]
        with k.at(x, y, -0.021, roll=float(rnd.uniform(-5, 5))):
            if k.low:
                k.quad((-a, -b, -0.002), (2 * a, 0, 0), (0, 2 * b, 0), (0, 0, -1), "paper", color=c)
                continue
            curl = float(rnd.uniform(0.004, 0.016))
            k.sheet(lambda u, v: ((2 * u - 1) * a, b - 2 * b * v, -0.0015 - curl * v ** 3 * (0.4 + 0.6 * u)), 3, 4, "paper", out=(0, 0, 0.3), color=c)
            for j in range(int(b * 2 / 0.018) - 3):
                wide = a * (1.5 if j % 4 != 3 else 0.8)
                k.box(-a * 0.8, -a * 0.8 + wide, b - 0.035 - j * 0.017, b - 0.03 - j * 0.017, -0.0026 - curl * ((0.035 + j * 0.017) / (2 * b)) ** 3, -0.0016, "paper_grey", r=0)
            k.ball(0.0055, ("plastic_red", "brass_bright", "plastic_blue")[i % 3], 0, b - 0.013, -0.007, 7, 4)


def pub_coat(k, color, long, seed, scarf=None):
    """A coat that has hung there all evening, by its loop on a hook (at the origin): shoulders that droop, deep folds down from
    them, the front buttoned over, a collar and lapels, pockets with flaps, sleeves creased at the elbow."""
    rnd = np.random.default_rng(seed)
    p = rnd.uniform(0, 6.28, 8)
    falls = [(s * (a + float(rnd.uniform(-0.09, 0.09))), y0, d) for s in (-1, 1) for a, y0, d in ((1.5, 0.12, 0.028), (2.08, 0.2, 0.036), (2.6, 0.53, 0.028))]   # where the cloth falls in
    mat, dark = "wool_grey", "#" + "".join(f"{round(int(color[i:i + 2], 16) * 0.72):02x}" for i in (1, 3, 5))

    def ease(x):
        x = min(1.0, max(0.0, x))
        return x * x * (3 - 2 * x)

    def fold(a, y):                                                             # they start at the shoulders and open towards the hem
        s = ease((y - 0.1) / 0.45)
        deep = sum(d * ease((y - y0) / 0.32) * math.exp(-((a - at * (1 + 0.05 * (y - y0))) / 0.13) ** 2) for at, y0, d in falls)
        return -deep + s * (0.013 * math.sin(a * 4 + p[0] + 0.5 * y) + 0.009 * math.sin(a * 7 + p[1] - 1.1 * y)) + (0.35 + 0.65 * s) * 0.0045 * math.sin(a * 15 + p[2] + 4 * y) \
            + 0.004 * math.sin(y * 21 + a * 3 + p[3]) * ease((y - 0.05) / 0.1) * (1 - ease((y - 0.3) / 0.3))

    about = 2 * math.pi * (1.0 if k.low else 0.97)                              # Low has no lapels: its front is shut, or you see the wall through it

    def body(u, v):
        a = (u - 0.5) * about                                                   # 0 at its back's middle, the front's edges at both ends
        y = v * long
        w = 0.05 + 0.115 * ease(y / 0.13) + 0.045 * v
        z = 0.03 + 0.036 * ease(y / 0.14) + 0.016 * v
        f = fold(a, y)
        fall = 0.075 * abs(math.sin(a)) ** 1.4 * ease(y / 0.12)
        side = 1 if a > 0 else -1
        near = ease((abs(a) - 2.55) / 0.4)
        x = math.sin(a) * (w + f) - side * near * 0.016 * ease((y - 0.2) / 0.06)
        q = -0.054 - 0.7 * f + math.cos(a) * z * (0.45 if math.cos(a) > 0 else 1.0) - near * (0.008 if side > 0 else 0.0)
        return x, -0.018 - y - fall + 0.009 * math.sin(a * 3 + p[4]) * v, min(-0.008, q)
    k.sheet(body, 34 if k.low else 54, 16, mat, out=(0, -long / 2, 0.6), both=not k.low, color=color)

    def on(a, y, off):                                                          # a point on its cloth, `off` before it
        x, h, z = body(a / about + 0.5, y / long)
        return x, h, z - off
    for s in (-1, 1):
        # a sleeve: out of the shoulder and down along its slope, then straight down before the side, creased in the bend
        # (Low's few corners must not lie in the shoulder, where it is dark: there it begins on it)
        first = [(0.082, -0.125, -0.05), (0.136, -0.2, -0.066), (0.174, -0.31, -0.08)] if k.low else [(0.058, -0.15, -0.048), (0.112, -0.228, -0.058), (0.158, -0.33, -0.074)]
        path = np.array(curve([(s * x, y, z) for x, y, z in [*first, (0.185, -0.45, -0.096), (0.19, -0.57, -0.108), (0.184, -0.69, -0.106)]], 5))
        at = lambda v: np.array([np.interp(v * (len(path) - 1), range(len(path)), path[:, c]) for c in range(3)])

        def sleeve(u, v, s=s):
            v = v ** 1.25                                                        # more rows in its head than below
            a, c = (u + 0.25) * 2 * math.pi, at(v)                              # its seam to the wall
            way = at(min(1.0, v + 0.03)) - at(max(0.0, v - 0.03))
            way = way / np.linalg.norm(way)
            bend, head = math.exp(-((v - 0.52) / 0.17) ** 2), math.sqrt(max(0.0, 1 - max(0.0, 1 - v / 0.12) ** 2))
            r = (0.054 - 0.012 * v) * head
            r *= 1 + 0.08 * math.sin(a * 2 + p[5] + s) + 0.04 * math.sin(a * 3 + v * 7 + p[6]) - 0.1 * bend + bend * 0.13 * math.sin(v * 36 + 2.3 * math.sin(a + s + p[7]))
            for a0, turn, d in ((2.7 + 0.3 * s, 1.7, 0.16), (4.3 + 0.2 * p[5] / 6, -1.3, 0.2), (6.0, 1.2, 0.17)):   # folds that wind down it
                r *= 1 - d * ease((v - 0.04) / 0.16) * (1 - 0.6 * ease((v - 0.75) / 0.2)) * math.exp(9 * (math.cos(a - a0 - turn * v) - 1))
            x, z = r * 0.9 * math.cos(a), r * 1.05 * math.sin(a)                 # across it: out of its side and to the wall
            return c[0] - s * way[1] * x, c[1] + s * way[0] * x + 0.014 * math.sin(a) * bend, c[2] + z
        k.sheet(sleeve, 20 if k.low else 26, 26 if k.low else 32, mat, out=tuple(at(0.5)), color=color)
        if k.low:
            continue
        e = at(1.0)
        for (r0, y0), (r1, y1), c in (((0.0425, 0.052), (0.0435, -0.002), color), ((0.0435, -0.002), (0.034, -0.002), color), ((0.034, -0.002), (0.02, 0.03), "#15130f")):
            ring = [(math.cos(a), math.sin(a)) for a in np.linspace(0, 2 * math.pi, 17)]
            k.sheet(lambda u, v: (e[0] + (r0 + (r1 - r0) * v) * 0.9 * ring[round(u * 16)][0], e[1] + y0 + (y1 - y0) * v, e[2] + (r0 + (r1 - r0) * v) * 1.05 * ring[round(u * 16)][1]), 16, 1, mat,
                    out=(e[0], e[1] + (0.02 if c == color else 0.2), e[2]), both=c != color, color=c)

        def collar(u, v, s=s):
            a = u * 2.35
            x = s * (0.056 + 0.022 * v) * math.sin(a)
            z = -0.05 + 0.034 * math.cos(a) * (1.0 if a < 1.57 else 1.45) - 0.014 * v * (1 if a > 1.57 else -0.2)
            return x, 0.014 - 0.058 * v * (1 + 0.45 * max(0.0, a - 1.4)) - 0.025 * u * u, min(-0.006, z)
        k.sheet(collar, 10, 3, mat, out=(0, -0.02, 0.4), both=True, color=dark if seed % 2 else color)
        lapel = lambda u, v, s=s: on(s * (0.968 * math.pi - (0.56 - 0.45 * v) * u), 0.05 + 0.27 * v - 0.03 * u * (1 - v), 0.005 + 0.005 * math.sin(math.pi * u))
        k.sheet(lapel, 5, 8, mat, out=(0, -0.2, 0.4), both=True, color=color)
        # a pocket's flap, its edge a finger's breadth off the cloth
        k.sheet(lambda u, v, s=s: on(s * (math.pi - 0.3 - 0.5 * u), 0.44 + 0.05 * v + 0.012 * u, 0.004 + 0.006 * v), 6, 2, mat, out=(0, -0.4, 0.4), both=True, color=color)
    if k.low:
        return
    k.quad((-0.044, -0.25, -0.062), (0, 0.238, 0), (0.088, 0, 0), (0, 0, -1), mat, "#1c1a1a")    # its lining, dark in the neck
    for i in range(3):
        with k.at(0.008, -0.33 - i * 0.12, on(0.955 * math.pi, 0.31 + i * 0.12, 0.003)[2], tilt=-90):
            k.lathe([(0, 0), (0.0105, 0), (0.0115, 0.002), (0.0095, 0.004), (0, 0.003)], "plastic_black", 10, hard=1)
    if scarf:
        for s in (-1, 1):
            hang = 0.62 if s > 0 else 0.5

            def over(u, v, s=s, hang=hang):                                     # it lies on the coat and its lapels
                x, y = s * (0.05 + 0.02 * v) + (u - 0.5) * (0.08 + 0.02 * v) + 0.006 * math.sin(v * 9 + s), hang * v
                there = on(math.copysign(math.pi - math.asin(min(0.9, abs(x) / (0.05 + 0.115 * ease(y / 0.13)))), x), max(0.02, y - 0.03), 0.02)[2]
                return x, 0.02 - y - 0.012 * (u - 0.5) ** 2, min(-0.122 - 0.02 * min(1, v * 3), there) - 0.009 * math.sin(u * 7 + v * 6)
            k.sheet(over, 8, 16, "wool_red", out=(0, -0.3, 0.4), both=True, color=scarf)
            for i in range(9):                                                  # its fringe
                x = s * 0.07 + (i / 8 - 0.5) * 0.098 + 0.006 * math.sin(9 + s)
                k.sweep([(x, 0.022 - hang, -0.142), (x + 0.004 * math.sin(i * 3), -0.03 - hang, -0.14)], 0.0022, "wool_red", sides=4, color=scarf)


def coat_rail(k, t=None):
    """A board of brass hooks with a shelf on top: three coats that are not alike, a scarf, a cap and a hat."""
    w = 0.6
    k.box(-w, w, -0.055, 0.055, -0.022, 0, PUB, r=0.006)
    k.box(-w - 0.02, w + 0.02, 0.42, 0.442, -0.21, 0, PUB, r=0.005)            # over the camera behind a player who walks past
    for s in (-1, 1):
        k.sweep(curve([(s * (w - 0.08), 0.25, -0.01), (s * (w - 0.08), 0.33, -0.045), (s * (w - 0.08), 0.415, -0.165)], 1 if k.low else 3), (0.013, 0.01), PUB, "rect")
    xs = np.linspace(-w + 0.11, w - 0.11, 5)
    for x in xs:
        k.sweep(curve([(x, -0.02, -0.022), (x, -0.045, -0.055), (x, -0.025, -0.09), (x, 0.005, -0.092)], 1 if k.low else 3), 0.0055, BRASS, sides=6)
        if not k.low:
            k.ball(0.0095, BRASS, x, 0.01, -0.092, 8, 5)
    for i, x, turn, c, long, scarf in ((0, xs[0], -7, "#4d5b41", 0.86, None), (1, xs[2], 5, "#34465e", 0.78, "#8e372b"), (2, xs[4], 8, "#8a6a45", 0.92, None)):
        if k.low and i == 1:
            continue
        with k.at(x, -0.01, -0.035, turn=turn):
            pub_coat(k, c, long, 40 + i, scarf)
    if k.low:
        return
    with k.at(-0.3, 0.442, -0.115, turn=30):                                            # a flat cap
        k.lathe([(0.096, 0.0), (0.098, 0.004), (0.112, 0.012), (0.122, 0.028), (0.1, 0.045), (0.05, 0.054), (0.0, 0.055)], "felt_cap", 22, hard=2)
        k.sheet(lambda u, v: (0.1 * math.cos(math.pi * (0.2 + 0.6 * u)) * (1 + 0.45 * v), 0.013 - 0.008 * v - 0.012 * v * math.cos(math.pi * (u - 0.5)) ** 2 * 0.4, -0.1 * math.sin(math.pi * (0.2 + 0.6 * u)) * (1 + 0.45 * v)), 8, 2, "felt_cap", both=True)
    with k.at(0.22, 0.442, -0.12, turn=-20):                                          # and a felt hat
        k.lathe([(0.165, 0.012), (0.16, 0.004), (0.1, 0.0), (0.098, 0.03), (0.092, 0.08), (0.075, 0.1), (0.03, 0.092), (0, 0.088)], "felt_cap", 26, color="#3b332c", hard=1)
        k.lathe([(0.0995, 0.004), (0.0985, 0.03), (0.0975, 0.034)], "drape", 26, color="#231c19")


def hook_rail(k, t):
    """The corner café's board of hooks, on one of them a coat as those in the front room."""
    C.hook_rail(k, {**t, "coats": ()})
    n = max(2, round(t["long"] / 0.2))
    for i in t.get("coats", ()):
        with k.at(-t["long"] / 2 + (i + 0.5) * t["long"] / n, -0.01, -0.03):
            pub_coat(k, "#837862", 0.84, 47)


def old_mirror(k, t):
    """A big mirror in a dark frame with a gilt slip, its glass gone grey at the edges (y 0 its middle)."""
    w, h = t["w"] / 2, t["h"] / 2
    plane(k, -w, w, -h, h, -0.012, "mirror_old")
    around(k, -w, w, -h, h, ((0, 0.012), (0.003, 0.018), (0.012, 0.018), (0.014, 0.014)), "gilt", z=0)
    around(k, -w - 0.014, w + 0.014, -h - 0.014, h + 0.014, ((0, 0.014), (0.004, 0.026), (0.02, 0.036), (0.045, 0.034), (0.06, 0.02), (0.072, 0.024), (0.08, 0.018), (0.08, 0)), t.get("mat", DEEP))


def paper_rack(k, t=None):
    """Newspapers on wooden sticks, hung by the door as every café had them. Columns of grey."""
    k.box(-0.3, 0.3, 0.0, 0.07, -0.018, 0, PUB, r=0.005)
    for i, x in enumerate((-0.2, 0.0, 0.2)):
        k.sweep([(x, 0.035, -0.018), (x, 0.03, -0.045), (x, 0.045, -0.05)], 0.0045, BRASS, sides=6)
        z = -0.034 - 0.006 * i
        k.sweep([(x, 0.03, z), (x, -0.62, z)], (0.0085, 0.0085), WORN, "rect")
        c = ("#d8d2c2", "#cfc7b2", "#dcd7ca")[i]
        P = lambda u, v, x=x, z=z, i=i: (x + 0.006 + 0.17 * u, -0.05 - 0.5 * v - 0.012 * u, z - 0.006 + 0.012 * math.sin(u * 3 + v * 4 + i) * u)
        k.sheet(P, 6, 8, "paper", both=True, color=c)
        if k.low:
            continue
        for col in range(3):
            for r in range(17):
                if (col == 1 and 3 < r < 9) or (col > 0 and r < 2):
                    continue
                u0, v = 0.07 + col * 0.31, 0.05 + r * 0.054
                q = [np.array(P(u, w)) for u, w in ((u0, v + 0.028), (u0 + 0.26, v + 0.028), (u0 + 0.26, v), (u0, v))]
                k.add([tuple(p + (0, 0, -0.0012)) for p in q], [(0, 0, -1)] * 4, [(0, 0), (0.04, 0), (0.04, 0.01), (0, 0.01)], [(0, 1, 2), (0, 2, 3)], "paper_grey")


def jug_shelf(k, t=None):
    """A long shelf on brackets with jugs, cups on hooks, a coffee pot, a copper kettle."""
    w = t["long"] / 2
    k.box(-w, w, 0, 0.024, -0.2, 0, PUB, r=0.005)
    run(k, -w, w, [(0, -0.07), (0.012, -0.066), (0.012, 0.0), (0, 0.0)], PUB)
    for x in np.linspace(-w + 0.12, w - 0.12, 3):
        k.sweep(curve([(x, -0.17, -0.006), (x, -0.1, -0.03), (x, -0.006, -0.17)], 1 if k.low else 3), (0.013, 0.011), PUB, "rect")
    rnd = np.random.default_rng(4)
    n = 5 if k.low else 12
    for i in range(n):
        x = -w + 0.11 + i * (2 * w - 0.22) / (n - 1)
        with k.at(x, 0.024, -0.1, turn=float(rnd.uniform(-40, 40))):
            if i % 5 == 2 and not k.low:
                C.kettle(k, "copper")
            elif i % 5 == 4:
                k.lathe([(0, 0), (0.05, 0), (0.055, 0.02), (0.047, 0.15), (0.04, 0.17), (0.03, 0.19), (0.008, 0.2), (0.012, 0.215), (0, 0.22)], "enamel_blue_deep" if i % 2 else "enamel_red", 16, hard=1)
            else:
                C.jug(k, 0.15 + 0.03 * (i % 4), i % 2 == 0)
    for i in range(0 if k.low else 9):                                                     # cups by their ears
        x = -w + 0.2 + i * (2 * w - 0.4) / 8
        with k.at(x, -0.085, -0.09, tilt=70, turn=12 * math.sin(i * 3)):
            k.lathe([(0.0, 0.0), (0.024, 0.002), (0.038, 0.03), (0.04, 0.062), (0.037, 0.062), (0.034, 0.03), (0, 0.008)], "porcelain", 14)
            k.sweep(curve([(0.037, 0.05, 0), (0.06, 0.05, 0), (0.06, 0.026, 0), (0.033, 0.022, 0)], 2), 0.0045, "porcelain", sides=5)


def iron_radiator(k, t):
    """A cast-iron radiator, section by section, painted too often; its pipe and its valve."""
    w, h, c = t["long"] / 2, t.get("h", 0.62), "radiator"
    n = round(t["long"] / (0.2 if k.low else 0.064))
    for i in range(n):
        x = -w + (i + 0.5) * 2 * w / n
        if k.low:
            k.box(x - 0.075, x + 0.075, 0.1, h, -0.15, -0.05, c, r=0, skip="-y +z")
            continue
        up = [(x, 0.12, -0.07), (x, h - 0.05, -0.07), (x, h - 0.012, -0.083), (x, h, -0.105), (x, h - 0.012, -0.127), (x, h - 0.05, -0.14), (x, 0.12, -0.14), (x, 0.1, -0.105)]
        k.sweep(up, (0.017, 0.0235), c, sides=7, closed=True)
    for y in ((0.13, h - 0.06) if not k.low else ()):
        k.sweep([(-w, y, -0.105), (w, y, -0.105)], 0.02, c, sides=8)
    for s in (-1, 1):
        k.box(s * (w - 0.05) - 0.017, s * (w - 0.05) + 0.017, 0, 0.13, -0.15, -0.06, c, r=0.004)
    k.sweep([(w, 0.13, -0.105), (w + 0.09, 0.13, -0.105), (w + 0.09, 0.0, -0.105)], 0.0105, c, sides=8)
    if not k.low:
        k.lathe([(0.014, 0.13), (0.018, 0.15), (0.012, 0.165), (0.024, 0.172), (0.024, 0.19), (0, 0.195)], BRASS, 12, w + 0.09, -0.105)


# ---------------------------------------------------------------- lamps
def ribbed(k, out, color, n=8):
    """Cloth sewn over `n` wire ribs of the shape `out`, drawn in between them. T is (ribs passed, 0 at the rim to 1 at the top):
    the shader lights it by them (web/src/world/keetLook.ts)."""
    each, rows = (1, 3) if k.low else (6, 9)
    p = np.asarray(out, float)
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    P, T = [], []
    for i in range(n * each + 1):
        a, f = 2 * math.pi * i / (n * each), (i % each) / each
        for j in range(rows + 1):
            v = j / rows
            r, y = np.interp(v * far[-1], far, p[:, 0]), np.interp(v * far[-1], far, p[:, 1])
            r *= 1 - 0.05 * math.sin(math.pi * f) * min(1.0, 4 * v, 4 * (1 - v))
            P.append((r * math.cos(a), y, r * math.sin(a)))
            T.append((i / each, v))
    g = np.array(P).reshape(n * each + 1, rows + 1, 3)
    N = np.cross(np.gradient(g, axis=1), np.gradient(g, axis=0))
    N[0] = N[-1] = N[0] + N[-1]
    k.add(P, N.reshape(-1, 3), T, grid(np.arange(len(P)).reshape(n * each + 1, rows + 1)), "shade_woven", color, raw=True)


def fringe_lamp(k, t):
    """A cloth shade with a fringe on a cord (y 0: the fringe's end). Lined, so its light falls out under it and over it."""
    r, up, c = t.get("r", 0.2), t["up"], t.get("color", "#c98a4a")
    y0, y1 = 0.042, 0.042 + r * 0.78
    out = [(r, y0), (r * 0.965, y0 + 0.018), (r * 0.78, y0 + (y1 - y0) * 0.5), (r * 0.5, y1 - 0.012), (r * 0.42, y1)]
    ribbed(k, out, c)
    k.lathe([(a * 0.955, b) for a, b in out[::-1]], "shade_lining", 24, hard=2)
    trim = shade("fringe", 1.0)
    k.lathe([(r + 0.0005, y0 - 0.008), (r + 0.004, y0), (r * 0.985 + 0.003, y0 + 0.012), (r * 0.975, y0 + 0.016)], "fringe", 24 if k.low else 28, color=trim, hard=2)
    if k.low:                                                                   # eight sides each, as its cloth: none shows through another
        k.lathe([(r * 0.99, 0.0), (r, y0 - 0.006)], "fringe", 24, color=trim)
        k.lathe([(r, y0 - 0.006), (r * 0.99, 0.0)], "fringe", 24, color=trim)
    else:
        n = int(2 * math.pi * r / THREAD)

        def at(q):
            a = q / n * 2 * math.pi
            return np.array([r * math.cos(a), y0 - 0.004, r * math.sin(a)]), np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
        threads(k, at, n, 0.036, trim, round=True)
        k.lathe([(r * 0.44, y1 - 0.01), (r * 0.44 + 0.003, y1 - 0.004), (r * 0.42, y1 + 0.003)], "fringe", 22, color=trim, hard=2)
    k.ball(0.028, "bulb", 0, y0 + 0.045, 0, 12, 7)
    k.lathe([(0.015, y0 + 0.065), (0.015, y1 + 0.012), (0.006, y1 + 0.03)], BRASS, 10)
    for a in (0.3, 0.3 + 2.094, 0.3 + 4.189) if not k.low else ():
        k.sweep([(0.012 * math.cos(a), y1 + 0.005, 0.012 * math.sin(a)), (r * 0.42 * math.cos(a), y1, r * 0.42 * math.sin(a))], 0.0018, BRASS, sides=4)
    k.sweep([(0, y1 + 0.02, 0), (0, up - 0.02, 0)], 0.0045 if k.low else 0.0038, "fringe", sides=6, caps=False, color="#4a3a24")
    k.lathe([(0.011, up - 0.05), (0.036, up - 0.018), (0.04, up), (0, up)], BRASS, 14, hard=1)
    k.lamp("pendant", 0, y0 + 0.04, 0, r=r, w=t.get("w", 0.8))


def sconce(k, t=None):
    """Two small pleated shades on a brass arm from a turned rose on the wall (y 0). Lined: the light goes up the wall and down it."""
    with face_out(k, 0, -0.03, 0):
        k.lathe([(0.05, 0), (0.046, 0.009), (0, 0.024)] if k.low else [(0.05, 0), (0.053, 0.003), (0.051, 0.008), (0.042, 0.011), (0.039, 0.009), (0.034, 0.012), (0.026, 0.02), (0.012, 0.025), (0, 0.026)], BRASS, 26, hard=1)
    w = (t or {}).get("w", 0.5)
    if k.low:
        k.sweep([(-0.092, 0.0, -0.15), (-0.07, -0.06, -0.12), (0, -0.03, -0.012), (0.07, -0.06, -0.12), (0.092, 0.0, -0.15)], 0.005, BRASS, sides=6, caps=False)
        for x in (-0.092, 0.092):
            k.lathe([(0.056, 0.03), (0.03, 0.135)], "shade_cloth", 21, x, -0.15)
            k.lathe([(0.029, 0.134), (0.054, 0.031)], "shade_lining", 21, x, -0.15)
            k.lamp("shade", x, 0.08, -0.15, w=w)
        return
    k.ball(0.014, BRASS, 0, -0.02, -0.02, 8, 5)
    for s in (-1, 1):
        x, z = s * 0.092, -0.15
        k.sweep(curve([(0, -0.03, -0.014), (s * 0.03, -0.07, -0.06), (s * 0.08, -0.07, -0.13), (x, -0.02, z), (x, 0.012, z)], 1 if k.low else 3), 0.005, BRASS, sides=6)
        k.lathe([(0.004, 0.0), (0.017, 0.004), (0.015, 0.012), (0.009, 0.014), (0.009, 0.05)], BRASS, 10, x, z, hard=1)
        n = 12 if k.low else 24
        out = [(0.056, 0.03), (0.03, 0.135)]
        if k.low:
            k.lathe(out, "shade_cloth", n, x, z)
        else:                                                                           # pleats
            P, N, T, F = [], [], [], []
            m = 36
            for i in range(m):
                a, b = i / m * 2 * math.pi, (i + 1) / m * 2 * math.pi
                q = 1.0 if i % 2 else 0.94
                r = 0.94 if i % 2 else 1.0
                v = [(x + 0.056 * q * math.cos(a), 0.03, z + 0.056 * q * math.sin(a)), (x + 0.056 * r * math.cos(b), 0.03, z + 0.056 * r * math.sin(b)), (x + 0.03 * r * math.cos(b), 0.135, z + 0.03 * r * math.sin(b)), (x + 0.03 * q * math.cos(a), 0.135, z + 0.03 * q * math.sin(a))]
                o = np.array([math.cos((a + b) / 2 + (0.5 if i % 2 else -0.5)), 0.25, math.sin((a + b) / 2 + (0.5 if i % 2 else -0.5))])
                e = len(P)
                P, N, T, F = P + v, N + [tuple(o / np.linalg.norm(o))] * 4, T + [(i * 0.01, 0), (i * 0.01 + 0.01, 0), (i * 0.01 + 0.01, 0.1), (i * 0.01, 0.1)], F + [(e, e + 1, e + 2), (e, e + 2, e + 3)]
            k.add(P, N, T, F, "shade_cloth")
            k.lathe([(0.057, 0.027), (0.0585, 0.031), (0.055, 0.036)], "fringe", 20, x, z, hard=2)
            k.lathe([(0.0305, 0.13), (0.032, 0.134), (0.0295, 0.138)], "fringe", 16, x, z, hard=2)
        k.lathe([(0.0285, 0.135), (0.0535, 0.03)], "shade_lining", n, x, z)
        k.ball(0.013, "bulb", x, 0.075, z, 7, 5)
        k.lamp("shade", x, 0.08, z, w=w)


def cage_lamp(k, t=None):
    """A bulkhead lamp on the ceiling (y 0): ribbed glass in a wire cage."""
    k.lathe([(0, -0.032), (0.078, -0.032), (0.09, -0.02), (0.09, 0)], "enamel_cream", 20)
    k.lathe([(0, -0.107), (0.02, -0.105), (0.05, -0.09), (0.068, -0.06), (0.07, -0.032)], "opal", 18, hard=2)
    for i in range(0 if k.low else 4):
        a = i * math.pi / 4
        k.sweep(curve([(0.08 * math.cos(a), -0.03, 0.08 * math.sin(a)), (0.076 * math.cos(a), -0.075, 0.076 * math.sin(a)), (0.0, -0.118, 0.0), (-0.076 * math.cos(a), -0.075, -0.076 * math.sin(a)), (-0.08 * math.cos(a), -0.03, -0.08 * math.sin(a))], 3), 0.0022, "iron", sides=5)
    k.lamp("globe", 0, -0.13, 0, w=(t or {}).get("w", 0.8))


# ---------------------------------------------------------------- the hall and the toilets
def beer_crates(k, t=None):
    """Two crates of returned bottles, one on the other."""
    for n in range(2):
        y0, c = n * 0.28, ("#7a4a2a", "#6a4027")[n]
        for s in (-1, 1):
            for y in (0.02, 0.105, 0.19):
                k.box(-0.2, 0.2, y0 + y, y0 + y + 0.072, s * 0.143 - 0.007, s * 0.143 + 0.007, "crate", r=0 if k.low else 0.002, color=c)
                if y != 0.19 or k.low:
                    k.box(s * 0.193 - 0.007, s * 0.193 + 0.007, y0 + y, y0 + y + 0.072, -0.136, 0.136, "crate", r=0 if k.low else 0.002, color=c, grain="z")
        k.box(-0.19, 0.19, y0 + 0.012, y0 + 0.022, -0.14, 0.14, "crate", r=0, color=c)
        for i in range(0 if k.low else 24):
            if n == 0 and 0 < i // 6 < 3 and 0 < i % 6 < 5:
                continue
            S.bottle(k, -0.155 + (i % 6) * 0.062, -0.1 + (i // 6) * 0.067, y0 + 0.022, 0.235 if (i * 7) % 11 else 0.2, ("#3a2112", "#2c3a1c")[(i * 5) % 7 == 0], 0.36, 0.028, None)
        if k.low:
            k.quad((-0.18, y0 + 0.2, -0.13), (0.36, 0, 0), (0, 0, 0.26), (0, 1, 0), "bottle", color="#2a1a10")


def broom(k, t=None):
    """A broom and a mop against the wall."""
    k.sweep([(-0.05, 0.1, -0.1), (0.02, 1.36, -0.025)], 0.0125, WORN, sides=8)
    k.box(-0.21, 0.11, 0.05, 0.095, -0.14, -0.075, CHAIR, r=0.006)
    for i in range(0 if k.low else 90):
        x, z = -0.2 + (i % 30) * 0.0103, -0.13 + (i // 30) * 0.022
        k.spray([(x, 0.055, z), (x + 0.006 * math.sin(i), 0.0, z + 0.006 * math.cos(i * 3))], 0.007, "straw", (1, 0, 0) if i % 2 else (0, 0, 1))
    if k.low:
        k.box(-0.2, 0.1, 0.0, 0.05, -0.135, -0.08, "straw", r=0)


def fuse_board(k, t=None):
    """The meter and its fuses on a board: porcelain, black iron, two pipes up."""
    k.box(-0.24, 0.24, -0.3, 0.3, -0.022, 0, CHAIR, r=0.004)
    k.box(-0.11, 0.11, 0.0, 0.26, -0.13, -0.022, "enamel_black", r=0.012)
    if not k.low:
        plane(k, -0.075, 0.075, 0.13, 0.21, -0.1308, "enamel_white")
        k.box(-0.05, 0.05, 0.155, 0.185, -0.132, -0.1308, "stage_black", r=0)
        for i in range(6):
            with face_out(k, -0.175 + i * 0.07, -0.12, -0.022):
                k.box(-0.028, 0.028, 0, 0.03, -0.05, 0.05, "porcelain", r=0.004)
                k.lathe([(0.022, 0.03), (0.022, 0.05), (0.018, 0.056), (0, 0.056)], "porcelain", 14, 0, 0.012)
    else:
        k.box(-0.2, 0.2, -0.17, -0.07, -0.07, -0.022, "porcelain", r=0)
    for x in (-0.07, 0.07):
        k.sweep([(x, 0.26, -0.05), (x, 1.0, -0.05)], 0.0105, "radiator", sides=8, caps=False)


def pipes(k, t):
    """Water pipes along a wall, `long` metres (x), on brackets, painted with the wall."""
    w = t["long"] / 2
    for i, y in enumerate((0.0, 0.055)):
        k.sweep([(-w, y, -0.035), (w, y, -0.035)], 0.0095, "radiator" if i else BRASS, sides=8)
    for x in np.linspace(-w + 0.1, w - 0.1, 2 if k.low else 4):
        k.box(x - 0.012, x + 0.012, -0.018, 0.073, -0.026, 0, "iron", r=0)


def step(k, t):
    """The stone step up to the back door."""
    k.box(-t["w"] / 2, t["w"] / 2, -0.02, t["h"], -t["deep"], 0, "sill_stone", r=0.009)


MATS.setdefault("sill_stone", ("#77766f", "paint", 0.62, 0))


def apron_hooks(k, t=None):
    """Behind the bar: a row of hooks with an apron, a towel and the keys."""
    k.box(-0.32, 0.32, -0.035, 0.035, -0.018, 0, PUB, r=0.005)
    for x in (-0.24, 0.0, 0.24):
        k.sweep(curve([(x, -0.01, -0.018), (x, -0.03, -0.045), (x, -0.005, -0.06)], 1 if k.low else 2), 0.0045, BRASS, sides=6)
    k.sheet(lambda u, v: (-0.24 + (u - 0.5) * (0.07 + 0.25 * min(1.0, v * 2.2)), -0.02 - 0.72 * v, -0.052 - 0.04 * min(1.0, v * 2.3) - 0.02 * math.sin(u * 9 + v * 2) * min(1, v * 3)), 14, 12, "linen_white", both=True, color="#c9c2ae")
    k.sheet(lambda u, v: (0.0 + (u - 0.5) * (0.05 + 0.14 * min(1.0, v * 3)), -0.02 - 0.42 * v, -0.052 - 0.042 * min(1.0, v * 1.4) - 0.014 * math.sin(u * 8 + 1) * min(1, v * 3)), 10, 9, "tea_cloth", both=True)
    if not k.low:
        k.sweep([(0.24 + 0.03 * math.cos(a), -0.045 + 0.03 * math.sin(a), -0.052) for a in np.linspace(0, 2 * math.pi, 15)[:-1]], 0.002, "nickel", sides=4, closed=True)
        for i in range(4):
            with k.at(0.24 + 0.012 * (i - 1.5), -0.075, -0.05, roll=9 * (i - 1.5)):
                k.box(-0.0035, 0.0035, -0.065, 0.0, -0.002, 0.002, "nickel" if i % 2 else BRASS, r=0)
                k.box(-0.0035, 0.011, -0.063, -0.048, -0.002, 0.002, "nickel" if i % 2 else BRASS, r=0)


def wall_clock(k, t=None):
    """The clock on the wall between the rooms: a round case of dark wood, strokes instead of hours (y 0 its middle)."""
    with face_out(k, 0, 0, 0):
        k.lathe([(0.2, 0), (0.205, 0.03), (0.2, 0.052), (0.185, 0.062), (0.168, 0.06), (0.16, 0.048)], PUB, 40, hard=0.9)
    with k.at(0, 0, -0.045):
        C.dial(k, 0.162)


def barometer(k, t=None):
    """It has said "change" since the war, without a word on it: a round glass with its needles, a thermometer in the neck (y 0 the dial's middle)."""
    with face_out(k, 0, 0, 0):
        neck = [(0.036, 0.07), (0.028, 0.13), (0.03, 0.2), (0.042, 0.27), (0.04, 0.32), (0.026, 0.345), (0.008, 0.352)]
        k.slab([*neck, *[(-x, z) for x, z in neck[::-1]]], 0, 0.016, PUB, r=0.003)
        tail = [(0.05, -0.08), (0.034, -0.108), (0.022, -0.132), (0.006, -0.14)]
        k.slab([*tail, *[(-x, z) for x, z in tail[::-1]]], 0, 0.014, PUB, r=0.003)
        k.lathe([(0.106, 0), (0.111, 0.012), (0.105, 0.024), (0.094, 0.027), (0.09, 0.022)], PUB, 32, hard=0.9)
        if not k.low:
            k.lathe([(0.093, 0.022), (0.094, 0.03), (0.089, 0.034), (0.083, 0.026)], BRASS, 30, hard=1.2)
        k.lathe([(0.084, 0.0262), (0, 0.0262)], "ivory", 26)
        k.quad((-0.013, 0.0168, 0.14), (0.026, 0, 0), (0, 0, 0.17), (0, 1, 0), "ivory")
        if k.low:
            return
        k.quad((-0.0012, 0.0175, 0.15), (0.0024, 0, 0), (0, 0, 0.088), (0, 1, 0), "ivory_red")
        k.ball(0.0042, "ivory_red", 0, 0.0185, 0.149, 8, 5)

        def stroke(a, r0, r1, wide, y, mat):
            e, f = np.array([math.sin(a), 0, math.cos(a)]), np.array([math.cos(a), 0, -math.sin(a)])
            k.quad(e * r0 - f * wide / 2 + (0, y, 0), e * (r1 - r0), f * wide, (0, 1, 0), mat)
        for i in range(25):
            stroke(math.radians(-144 + 12 * i), 0.066 if i % 4 else 0.06, 0.075, 0.0013 if i % 4 else 0.0024, 0.0266, "ebony")
        stroke(0.62, -0.018, 0.066, 0.0026, 0.0285, "steel_dark")
        stroke(-0.35, -0.014, 0.058, 0.0022, 0.0298, BRASS)
        k.lathe([(0.0055, 0.0262), (0.0055, 0.032), (0, 0.033)], BRASS, 10)
        for i in range(12):
            k.quad((0.004, 0.0174, 0.152 + 0.0125 * i), (0.006 if i % 3 else 0.008, 0, 0), (0, 0, 0.0009), (0, 1, 0), "ebony")


def loose_cue(k, t):
    """A cue leaning in a corner (its foot at 0, the wall behind it)."""
    a = t["lean"]
    k.sweep([(0, 0.0, -0.17), (a * 0.2, 0.36, -0.13), (a * 0.21, 0.37, -0.128), (a, t["long"], -0.035)], 0.0143, "oak_red", sides=8, scale=[1.0, 0.86, 0.84, 0.42])


def grating(k, t):
    """A wooden grating on the tiles behind the bar."""
    a, b = t["long"] / 2, t["wide"] / 2
    n = 5 if k.low else 11
    for i in range(n):
        z = -b + (i + 0.5) * 2 * b / n
        w = b / n * 0.72
        k.box(-a, a, 0.012, 0.03, z - w, z + w, WORN, r=0 if k.low else 0.002, color=shade(WORN, (0.72, 0.8, 0.68)[i % 3]))
    for x in (-a + 0.1, 0, a - 0.1) if not k.low else ():
        k.box(x - 0.02, x + 0.02, 0, 0.012, -b, b, PUB, r=0)


# ---------------------------------------------------------------- doors
def lip(k, t):
    """The rim of an outer door that lies over its frame, on the side of the room: no daylight round it."""
    if not t.get("out"):
        return
    s, (m, c) = -t["out"], t["far"] if t["out"] < 0 else t["near"]
    z, w, h = t.get("thick", 0.05) / 2, t["w"], t["h"]
    for box in ((-0.001, 0.034, 0.006, h), (w - 0.034, w + 0.001, 0.006, h), (0.034, w - 0.034, h - 0.036, h)):
        k.box(*box, *sorted((s * (z - 0.002), s * (z + 0.011))), m, r=0 if k.low else 0.004, color=c)
    k.box(0.002, w - 0.002, 0.0015, 0.034, *sorted((s * (z - 0.002), s * (z + 0.013))), m, r=0 if k.low else 0.003, color=c)       # and none under it


def door_leaf(k, t):
    """The corner café's leaves, a finger narrower than their hole (tools/keet.py's fill it), and the low gate beside the bar."""
    if k.low and t["style"] in ("panel", "yard"):                                  # a board with its panels drawn darker, a handle
        w, h, z = t["w"] - 0.021, t["h"] - 0.02, t.get("thick", 0.05) / 2
        for s, (m, c) in ((-1, t["near"]), (1, t["far"])):
            plane(k, 0.021, w, 0.008, h, s * z, m, "y", c, s)
            for a, b in ((0.16, 0.86), (1.0, h - 0.12)):
                for p, q in ((0.11, w / 2 - 0.035), (w / 2 + 0.045, w - 0.09)):
                    plane(k, p, q, a, b, s * (z + 0.0015), m, "y", shade(m, 0.72) if not c else "#%02x%02x%02x" % tuple(int(int(c[i:i + 2], 16) * 0.8) for i in (1, 3, 5)), s)
            if t.get("handle", True):
                k.box(w - 0.065, w - 0.025, 0.92, 1.14, *sorted((s * z, s * (z + 0.008))), BRASS, r=0, skip="-y")
                k.box(w - 0.15, w - 0.035, 1.05, 1.07, *sorted((s * (z + 0.03), s * (z + 0.045))), BRASS, r=0)
        m, c = t["near"]
        for x, out in ((0.021, -1), (w, 1)):
            k.quad((x, 0.008, -z), (0, h - 0.008, 0), (0, 0, 2 * z), (out, 0, 0), m, c)
        k.quad((0.021, h, -z), (w - 0.021, 0, 0), (0, 0, 2 * z), (0, 1, 0), m, c)
        lip(k, t)
        return
    if t["style"] != "gate":
        m = 0.017
        with k.at(m, 0.006, 0):
            C.door_leaf(k, {**t, "w": round(t["w"] - 2 * m, 3), "h": round(t["h"] - 0.022, 3)})
            for s in ((-1, 1) if t["style"] in ("panel", "yard") else ()):               # a dark core: no daylight in the hairlines between its pieces
                k.quad((0.012, 0.014, s * 0.001), (t["w"] - 2 * m - 0.024, 0, 0), (0, t["h"] - 0.044, 0), (0, 0, s), PUB, shade(PUB, 0.6))
        lip(k, t)
        return
    w, h, z = t["w"], t["h"], 0.02
    k.box(0.008, w - 0.008, 0.02, h - 0.03, -z, z, PUB, r=0, skip="-z +z")
    framed(k, 0.008, w - 0.008, 0.02, h - 0.03, PUB, n=2, stile=0.08, foot=0.1, head=0.09, z=-z)
    framed(k, 0.008, w - 0.008, 0.02, h - 0.03, PUB, n=2, stile=0.08, foot=0.1, head=0.09, z=z, way=1)
    k.box(0.004, w - 0.004, h - 0.032, h, -0.034, 0.034, WORN, r=0.008)
    if not k.low:
        for s in (-1, 1):
            k.box(w - 0.075, w - 0.03, 0.62, 0.8, *sorted((s * z, s * (z + 0.003))), "brass_bright", r=0.001)


DRAW = {
    **C.DRAW,
    "pub_chair": pub_chair, "pub_stool": pub_stool, "small_table": small_table, "wall_table": wall_table, "regulars": regulars, "bar": bar, "canopy": canopy, "back_bar": back_bar, "telephone": telephone,
    "pool_table": pool_table, "pool_lamp": pool_lamp, "dart_corner": dart_corner, "slate": slate, "stove": stove, "stove_wall": stove_wall, "savings_box": savings_box, "trophies": trophies, "pin_board": pin_board,
    "coat_rail": coat_rail, "hook_rail": hook_rail, "old_mirror": old_mirror, "paper_rack": paper_rack, "jug_shelf": jug_shelf, "iron_radiator": iron_radiator, "fringe_lamp": fringe_lamp, "sconce": sconce, "cage_lamp": cage_lamp,
    "beer_crates": beer_crates, "broom": broom, "fuse_board": fuse_board, "pipes": pipes, "step": step, "apron_hooks": apron_hooks, "door_leaf": door_leaf,
    "wall_clock": wall_clock, "barometer": barometer, "loose_cue": loose_cue, "grating": grating, "pub_dome": pub_dome, "school_lamp": school_lamp, "picture_lamp": picture_lamp, "basin": basin,
}
