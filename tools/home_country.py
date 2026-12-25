"""Things for the rooms of a country house: dark panelled doors in fluted frames, a wood stove on a long oak bench, honey oak, soft
suede, Roman blinds, an island to cook at, a bench to work at. Shapes as in tools/home_things.py, for any home whose tool
wants them (tools/home_fit.py); no home's data is in here.

Axes while building a piece (tools/sparrenhof_kit.py): x to its right, y up, its front to -z. What stands or hangs at a wall has
the wall at z 0 and reaches to -z. What hangs from a ceiling has the ceiling at y 0.
"""
import math

import corner_cafe_joinery as J
import numpy as np
import sparrenhof_things as S
from home_rooms import MATS
from home_things import bent, books_flat, books_row, candle, coat, door_stop, dowel, mug, pillow, ripple, shellform, smooth
from sparrenhof_kit import MATS as CAFE
from sparrenhof_kit import circle, curve, ears, round_rect, unit

MATS.update({n: CAFE[n] for n in ("log", "log_end", "porcelain")})
MATS.update({
    # joinery
    "door_dark": ("#3d291d", "wood", 0.47, 0), "oak_honey": ("#a77848", "oak", 0.42, 0), "oak_honey_up": ("#a77848", "oak_up", 0.42, 0), "oak_middle": ("#80603f", "oak", 0.42, 0),
    "oak_greyed": ("#8d857a", "oak", 0.6, 0), "greige": ("#b4a999", "matt", 0.44, 0), "black_wood2": ("#1e1c1b", "matt", 0.45, 0), "beam_washed": ("#e3dccf", "washed", 0.82, 0),
    # faces
    "plaster_old": ("#e6dfd1", "plaster", 0.9, 0), "plaster_grey": ("#d5cfc4", "plaster", 0.9, 0), "ceiling_warm": ("#efebe2", "plaster", 0.92, 0), "boards_white": ("#e8e5de", "boards_ceiling", 0.55, 0),
    "travertine": ("#cdc1ab", "travertine", 0.36, 0), "tile_cloudy": ("#aea595", "tile_cloudy", 0.38, 0), "tile_plank": ("#92836f", "tile_plank", 0.42, 0), "brick_white": ("#dcd8ce", "brick_painted", 0.8, 0),
    "marble_warm": ("#e8e4dc", "marble_warm", 0.13, 0),
    # soft
    "suede_brown": ("#6f4b34", "suede", 0.86, 0), "suede_ochre": ("#9c7541", "suede", 0.88, 0), "suede_blush": ("#c2aa9b", "suede", 0.92, 0),
    "blind_cream": ("#e9e0cd", "sheer", 0.95, 0), "blind_grey": ("#c2bdb2", "sheer", 0.95, 0), "check_red": ("#8a2f2a", "cloth", 0.95, 0),
    # metal, stone, glass
    "stone_blue": ("#6d7d86", "concrete", 0.6, 0), "white_enamel": ("#eae8e2", "metal_paint", 0.32, 0), "soot": ("#191613", "matt", 0.95, 0), "brass_old": ("#8a6937", "metal", 0.34, 1),
    "mirror_bronze": ("#a08c70", "metal", 0.05, 1), "etched": ("#dddcd5", "matt", 0.7, 0), "glass_smoked": ("#57504a", "glass", 0.04, 0), "steel_brushed": ("#a9abab", "metal", 0.36, 1),
    "cycle_green": ("#2b4136", "gloss", 0.3, 0), "cycle_blue": ("#33485f", "gloss", 0.3, 0), "machine_green": ("#2f5a35", "gloss", 0.38, 0), "hose": ("#3c6a38", "gloss", 0.5, 0),
    "aluminium": ("#b7b9ba", "metal", 0.42, 1), "wine_dark": ("#1d2a1c", "gloss", 0.08, 0), "foil_red": ("#5d1c1e", "metal", 0.4, 1), "ember": ("#ff6a26", "glow_soft", 0.4, 0),
})


# ---------------------------------------------------------------- faces of any outline
def cut_ring(ring, step=0.36):
    """A closed outline with points along its long sides too, for the light, turning left."""
    o = np.asarray(ring, float)
    if (o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1]).sum() < 0:
        o = o[::-1]
    out = []
    for a, b in zip(o, np.roll(o, -1, axis=0)):
        n = max(1, math.ceil(float(np.linalg.norm(b - a)) / step))
        out += [a + (b - a) * i / n for i in range(n)]
    return np.array(out)


def face(k, ring, z, way, mat, color=None, grain="y"):
    """A flat piece of any outline (x, y) in a face at z that looks to -z (`way` -1) or to +z (1)."""
    o = cut_ring(ring)
    k.add([(x, y, z) for x, y in o], [(0, 0, way)] * len(o), o[:, ::-1] if grain == "y" else o, ears(o), mat, color)


def arched(x0, x1, y0, y1, rise, n=10):
    """The outline of a panel whose head is a flat arch, `rise` over its springing at y1."""
    c = (x1 - x0) / 2
    R = (c * c + rise * rise) / (2 * rise)
    phi, m, yc = math.asin(c / R), (x0 + x1) / 2, y1 + rise - R
    return [(x0, y0), (x1, y0), *[(m + R * math.sin(phi - 2 * phi * i / n), yc + R * math.cos(phi - 2 * phi * i / n)) for i in range(n + 1)]]


def carved(k, ring, section, mat, z=0.0, way=-1, color=None):
    """A raised panel of any rounded outline in a face at z: `section` (in from its edge, out of the face), then its field."""
    p = cut_ring(ring)
    turn = lambda e: np.stack([-e[:, 1], e[:, 0]], 1)
    n1, n2 = turn(unit(p - np.roll(p, 1, axis=0))), turn(unit(np.roll(p, -1, axis=0) - p))
    soft = (n1 * n2).sum(1) > 0.8
    move = (n1 + n2) / (1 + (n1 * n2).sum(1, keepdims=True))
    mean = unit(n1 + n2)
    at = [p + move * d for d, _ in section]
    run, m = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1))]), len(p)
    for i, ((d0, h0), (d1, h1)) in enumerate(zip(section, section[1:])):
        ln = math.hypot(d1 - d0, h1 - h0)
        P, N, T, F = [], [], [], []
        for j in range(m):
            q = (j + 1) % m
            for e, (g, end) in enumerate(((j, n2[j] if not soft[j] else mean[j]), (q, n2[j] if not soft[q] else mean[q]))):
                for s, (r, h, d) in enumerate(((at[i], h0, 0.0), (at[i + 1], h1, ln))):
                    P.append((*r[g], z + way * h))
                    N.append((*(-(h1 - h0) / ln * end), way * (d1 - d0) / ln))
                    T.append((run[j + e], d))
            s = 4 * j
            F += [(s, s + 1, s + 3), (s, s + 3, s + 2)]
        k.add(P, N, T, F, mat, color)
    face(k, at[-1], z + way * section[-1][1], way, mat, color)


def ribbon(k, pts, half, z, way, mat):
    """A flat line in a face at z, narrowing to its end."""
    p = np.asarray(pts, float)
    e = unit(np.gradient(p, axis=0))
    s = np.stack([-e[:, 1], e[:, 0]], 1) * (half * np.linspace(1, 0.35, len(p)))[:, None]
    P = [(*q, z) for a, b in zip(p - s, p + s) for q in (a, b)]
    k.add(P, [(0, 0, way)] * len(P), [(i // 2 * 0.02, i % 2 * 2 * half) for i in range(len(P))], [t for i in range(len(p) - 1) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], mat)


def petal(k, x, y, a, long, wide, z, way, mat):
    """A leaf or a petal in a face at z, from (x, y) along the angle `a`."""
    c, s = math.cos(a), math.sin(a)
    ring = [(t, wide * math.sin(math.pi * t ** 0.8)) for t in (0, 0.18, 0.42, 0.68, 1)] + [(t, -wide * math.sin(math.pi * t ** 0.8)) for t in (0.68, 0.42, 0.18)]
    face(k, [(x + long * t * c - w * s, y + long * t * s + w * c) for t, w in ring], z, way, mat)


def etching(k, x0, y0, x1, y1, z, way, mat="etched", stems=3, seed=3):
    """Stems with leaves and open flowers, etched into glass from its foot to its head."""
    rnd = np.random.default_rng(seed)
    w, h = x1 - x0, y1 - y0
    for i in range(stems):
        a = x0 + w * (0.22 + 0.5 * i / max(1, stems - 1))
        top = y0 + h * (0.93 - 0.2 * ((i + 1) % stems))
        bow = w * (0.2 if i % 2 else -0.16)
        line = np.array(curve([(a, y0 + 0.02 * h, 0), (a + bow, y0 + (top - y0) * 0.36, 0), (a - bow * 0.35, y0 + (top - y0) * 0.72, 0), (a + bow * 0.7, top, 0)], 6))[:, :2]
        ribbon(k, line, 0.0022, z, way, mat)
        for j in range(2, len(line) - 2, 2):
            t = line[j + 1] - line[j]
            ang = math.atan2(t[1], t[0])
            for g in (-1, 1):
                petal(k, *line[j], ang + g * rnd.uniform(0.55, 0.95), rnd.uniform(0.055, 0.085), rnd.uniform(0.008, 0.012), z, way, mat)
        r = 0.05 - 0.008 * i
        for q in range(6):
            petal(k, *line[-1], q * math.pi / 3 + 0.3 * i, r, r * 0.3, z, way, mat)
        c = [(line[-1][0] + 0.008 * math.cos(b), line[-1][1] + 0.008 * math.sin(b)) for b in np.linspace(0, 2 * math.pi, 9)[:-1]]
        face(k, c, z + way * 0.0004, way, "mirror_bronze")


# ---------------------------------------------------------------- doors
def plate_lever(k, x, y, s, m="brass_old", turn=-1):
    """An old lever on its long plate, on a door's face at `s` (its sign the way out)."""
    o = 1 if s > 0 else -1
    z0, z1 = sorted((s, s + o * 0.004))
    k.box(x - 0.019, x + 0.019, y - 0.135, y + 0.085, z0, z1, m, r=0.0018)
    for yy in (y - 0.12, y + 0.07):
        k.ball(0.0042, m, x, yy, s + o * 0.004, 7, 4)
    dowel(k, (x, y, s), (x, y, s + o * 0.046), 0.0085, m, 10)
    k.sweep(curve([(x, y, s + o * 0.043), (x + turn * 0.03, y + 0.004, s + o * 0.049), (x + turn * 0.08, y + 0.002, s + o * 0.047), (x + turn * 0.12, y - 0.013, s + o * 0.044)], 3), 0.0083, m, sides=8, scale=np.linspace(1, 0.72, 10))
    k.box(x - 0.003, x + 0.003, y - 0.09, y - 0.068, *sorted((s + o * 0.0035, s + o * 0.0046)), "gap", r=0)


def hinges(k, h, side, z, m="brass_old"):
    for yy in (0.24, h - 0.26):
        k.lathe([(0, -0.05), (0.0068, -0.05), (0.0068, 0.05), (0, 0.05)], m, 8, 0.0, side * (z + 0.003), yy, hard=0.6)


def panel_door(k, w=0.73, h=2.1, mat="door_dark", side=1, metal="brass_old"):
    """An inside door from its hinge (x 0) to its latch (x w), about z 0: dark wood, a square raised panel below and one with an
    arched head above, on both its faces."""
    t, x0, x1, y0, y1 = 0.02, 0.003, w - 0.003, 0.006, h - 0.003
    k.box(x0, x1, y0, y1, -t, t, mat, r=0, grain="y", skip="+z -z")
    s = min(0.115, w * 0.155)
    a, b, spring, rise = x0 + s, x1 - s, h - 0.265, 0.09
    for way in (-1, 1):
        z = way * t
        J.plane(k, x0, a, y0, y1, z, mat, "y", way=way)
        J.plane(k, b, x1, y0, y1, z, mat, "y", way=way)
        J.plane(k, a, b, y0, 0.235, z, mat, "x", way=way)
        J.plane(k, a, b, 0.83, 0.97, z, mat, "x", way=way)
        head = arched(a, b, 0.97, spring, rise)[2:]                       # from its right springing to its left one
        face(k, [*head[::-1], (b, y1), (a, y1)], z, way, mat, grain="x")
        J.inset(k, a, b, 0.235, 0.83, mat, z, J.FIELD, way=way)
        carved(k, arched(a, b, 0.97, spring, rise), J.FIELD, mat, z, way)
        plate_lever(k, w - 0.058, 1.03, z, metal)
    hinges(k, h, side, t, metal)


CASING = ((0, 0), (0, 0.012), (0.004, 0.016), (0.015, 0.016), (0.019, 0.0105), (0.026, 0.0105), (0.030, 0.0155), (0.036, 0.0165), (0.042, 0.0155), (0.046, 0.0105), (0.053, 0.0105),
          (0.057, 0.0155), (0.063, 0.0165), (0.069, 0.0155), (0.072, 0.0125), (0.082, 0.0125), (0.082, 0))


def country_lining(k, w, h, thick, mat="door_dark", stop=False, casing=True):
    """One room's half of an inside door's frame, from the leaf's middle (z 0) to -z: its lining, and on the wall a fluted
    moulding with mitred corners. `stop`: the strip the leaf closes against."""
    k.slim = True
    t, d = 0.018, thick / 2 + 0.008
    if casing and (stop or d > 0.045):
        door_stop(k, w, h, t, d, mat, stop)
    for x0, x1, f in ((-0.002, t - 0.002, "-x"), (w - t + 0.002, w + 0.002, "+x")):
        k.box(x0, x1, 0, h, -d, 0, mat, r=0.0015, grain="y", skip="+z " + f)
    k.box(t - 0.002, w - t + 0.002, h - t, h, -d, 0, mat, r=0.0015, skip="+z +y")
    if casing:
        J.around(k, 0, w, 0, h, CASING, mat, sides="lrt", z=-thick / 2, way=-1)
        for x0, x1 in ((-0.087, 0.0162), (w - 0.0162, w + 0.087)):              # it stands on a plain block, in which the skirting ends
            k.box(x0, x1, 0, 0.145, -thick / 2 - 0.022, -thick / 2 + 0.001, mat, r=0.0025, grain="y")


def etched_door(k, w=0.72, h=2.1, side=1, mat="door_dark", metal="brass_old"):
    """A narrow door: on the side it opens to a bronze mirror with flowers etched in it, dark panels on the other."""
    t, x0, x1, y0, y1, f = 0.02, 0.003, w - 0.003, 0.006, h - 0.003, 0.042
    k.box(x0, x1, y0, y1, -t, t, mat, r=0, grain="y", skip="+z -z")
    way = side
    for a, b, c, d, g in ((x0, x0 + f, y0, y1, "y"), (x1 - f, x1, y0, y1, "y"), (x0 + f, x1 - f, y0, y0 + f, "x"), (x0 + f, x1 - f, y1 - f, y1, "x")):
        J.plane(k, a, b, c, d, way * t, mat, g, way=way)
    J.around(k, x0 + f, x1 - f, y0 + f, y1 - f, ((0, 0), (0.004, 0.0024), (0.009, 0.0004), (0.0095, -0.001)), mat, sign=-1, z=way * t, way=way)
    J.plane(k, x0 + f + 0.009, x1 - f - 0.009, y0 + f + 0.009, y1 - f - 0.009, way * (t - 0.0008), "mirror_bronze", "y", way=way)
    etching(k, x0 + f + 0.03, y0 + 0.16, x1 - f - 0.03, y1 - 0.14, way * (t - 0.0003), way)
    J.framed(k, x0, x1, y0, y1, mat, n=1, stile=0.1, foot=0.2, head=0.12, mid=[0.95], z=-way * t, section=J.SUNK, way=-way)
    for s in (-1, 1):
        plate_lever(k, w - 0.07, 1.03, s * t, metal)
    hinges(k, h, side, t, metal)


BEAD = ((0, 0), (0.004, -0.0015), (0.011, -0.008), (0.014, -0.0135), (0.015, -0.0175))


def glazed_door(k, w=1.15, h=2.1, side=1, mat="door_dark", frame=0.11, foot=0.27, metal="brass_old", etched=True, pane=0.0062):
    """A door of glass in a dark frame: the game's own leaf (web/src/world/doors.ts) has the pane, `pane` thick to either side of
    its middle; this is the wood round it, and what is etched in the glass."""
    t, x0, x1, y0, y1 = 0.02, 0.003, w - 0.003, 0.006, h - 0.003
    a, b, top = x0 + frame, x1 - frame, y1 - frame
    k.box(x0, a, y0, y1, -t, t, mat, r=0.002, grain="y")
    k.box(b, x1, y0, y1, -t, t, mat, r=0.002, grain="y")
    k.box(a, b, y0, foot, -t, t, mat, r=0.001, grain="x")
    k.box(a, b, top, y1, -t, t, mat, r=0.001, grain="x")
    for way in (-1, 1):
        J.around(k, a, b, foot, top, BEAD, mat, sign=-1, z=way * t, way=way)
        plate_lever(k, w - 0.06, 1.03, way * t, metal)
    if etched:
        for way in (-1, 1):
            z = way * (pane + 0.0006)
            m = (a + b) / 2
            # A frame of two thin lines, a bunch of flowers in the middle.
            for g, half in ((0.055, 0.0032), (0.068, 0.0014)):
                for p, q in (((a + g, foot + g), (b - g, foot + g)), ((b - g, foot + g), (b - g, top - g)), ((b - g, top - g), (a + g, top - g)), ((a + g, top - g), (a + g, foot + g))):
                    e = unit(np.subtract(q, p))
                    s = np.array([-e[1], e[0]]) * half
                    face(k, [np.array(p) - s - e * half, np.array(q) - s + e * half, np.array(q) + s + e * half, np.array(p) + s - e * half], z, way, "etched")
            etching(k, m - 0.21, foot + 0.32, m + 0.21, top - 0.34, z, way, stems=3, seed=8)
    hinges(k, h, side, t, metal)


def house_door(k, w=0.9, h=2.2, t=0.06, n=2, mids=(0.84, 1.6), mat="door_white", metal="brass_old", flip=False):
    """The room's half of an outer door's leaf, a hair over the game's own (as tools/home_things.py outer_leaf): raised panels, a
    lever on its plate, a lock over it. `flip`: the room is at +z."""
    with k.at(s=(1, 1, -1 if flip else 1)):
        z, e = -(t / 2 + 0.0016), 0.002
        k.box(-e, w + e, 0, h, z, 0, mat, r=0, grain="y", skip="-z")
        J.framed(k, -e, w + e, 0, h, mat, n=n, stile=0.115, foot=0.2, head=0.125, mid=list(mids), z=z, way=-1)
        plate_lever(k, w - 0.065, 1.03, z, metal)
        with k.at(w - 0.065, 1.36, z, tilt=-90):
            k.lathe([(0, 0), (0.023, 0), (0.023, 0.004), (0.017, 0.009), (0, 0.009)], metal, 20, hard=0.8)
        for y in (0.22, h / 2, h - 0.24):
            k.lathe([(0, -0.055), (0.008, -0.055), (0.008, 0.055), (0, 0.055)], metal, 8, -0.002, z - 0.004, y, hard=0.6)


def garage_leaf(k, w=2.7, h=2.3, t=0.06, rows=5, mat="matt_white", flip=False):
    """The inner side of a garage door: ribbed panels one over the other, a steel strut across each, a bar to lift it by."""
    with k.at(s=(1, 1, -1 if flip else 1)):
        z = -(t / 2 + 0.0016)
        k.quad((0, 0, z + 0.004), (w, 0, 0), (0, h, 0), (0, 0, -1), "gap")
        for i in range(rows):
            y0, y1 = h * i / rows + 0.002, h * (i + 1) / rows - 0.002
            k.box(0, w, y0, y1, z, z + 0.004, mat, r=0, grain="x")
            for q in (0.3, 0.7):
                y = y0 + (y1 - y0) * q
                k.box(0.03, w - 0.03, y - 0.012, y + 0.012, z - 0.004, z, mat, r=0.0015)
            for x in (0.05, w / 2, w - 0.05):
                k.box(x - 0.03, x + 0.03, y1 - 0.05, y1 + 0.05 if i < rows - 1 else y1, z - 0.007, z - 0.0008, "steel", r=0.001)
        k.box(0, w, 0.0, 0.03, z - 0.012, z, "plastic_black", r=0.002)
        bent(k, [(w / 2 - 0.14, h * 0.45, z), (w / 2 - 0.14, h * 0.45, z - 0.05), (w / 2 + 0.14, h * 0.45, z - 0.05), (w / 2 + 0.14, h * 0.45, z)], 0.008, "black_metal", 3, 8)


def barn_door(k, w=1.0, h=2.14, side=1, cols=3, rows=5, face_=1):
    """A sliding door of glass in black steel, a grid of panes, hung on two wheels; the pane is the game's own leaf's. `face_`:
    the side (1: +z) its straps and its wheels are on, away from the wall it runs along."""
    m, f, t = "black_metal", 0.05, 0.02
    for x0, x1 in ((0, f), (w - f, w)):
        k.box(x0, x1, 0.008, h, -t, t, m, r=0.002)
    for y0, y1 in ((0.008, 0.008 + f), (h - f, h)):
        k.box(f, w - f, y0, y1, -t, t, m, r=0.001)
    for i in range(1, cols):
        x = f + (w - 2 * f) * i / cols
        k.box(x - 0.011, x + 0.011, 0.058, h - f, -0.014, 0.014, m, r=0.002)
    for j in range(1, rows):
        y = 0.058 + (h - f - 0.058) * j / rows
        k.box(f, w - f, y - 0.011, y + 0.011, -0.0145, 0.0145, m, r=0.002)
    o = face_
    for x in (0.17, w - 0.17):
        k.box(x - 0.021, x + 0.021, h - 0.24, h + 0.13, *sorted((o * t, o * (t + 0.006))), m, r=0.0015)
        for y in (h - 0.2, h - 0.08, h + 0.1):
            with k.at(x, y, o * (t + 0.006), tilt=90 * o):
                k.lathe([(0, 0), (0.011, 0), (0.011, 0.004), (0.007, 0.007), (0, 0.007)], "steel_dark", 8, hard=0.8)
        with k.at(x, h + 0.1, o * (t - 0.022), tilt=90 * o):                   # the wheel on its rail, behind the strap
            k.lathe([(0, 0), (0.046, 0), (0.046, 0.004), (0.04, 0.009), (0.046, 0.014), (0.046, 0.018), (0, 0.018)], m, 26, hard=0.8)
    for s in (-1, 1):                                                          # a grip either side
        z = s * (t + 0.03)
        bent(k, [(w - 0.027, 0.88, s * t), (w - 0.027, 0.885, z), (w - 0.027, 0.95, z), (w - 0.027, 1.15, z), (w - 0.027, 1.215, z), (w - 0.027, 1.22, s * t)], 0.0075, m, 3, 8)


def barn_rail(k, long=2.0, off=0.045):
    """The rail a barn door runs along: a flat bar on short posts, a stop at each end. Its middle over the wall at z 0."""
    m = "black_metal"
    k.box(-long / 2, long / 2, -0.02, 0.02, -off - 0.004, -off + 0.004, m, r=0.0015)
    for i in range(5):
        x = -long / 2 + 0.06 + (long - 0.12) * i / 4
        dowel(k, (x, 0, 0), (x, 0, -off + 0.004), 0.011, m, 10)
        with k.at(x, 0, -off - 0.004, tilt=-90):
            k.lathe([(0, 0), (0.012, 0), (0.012, 0.004), (0.007, 0.007), (0, 0.007)], "steel_dark", 8, hard=0.8)
    for s in (-1, 1):
        k.box(s * (long / 2 - 0.02) - 0.012, s * (long / 2 - 0.02) + 0.012, 0.018, 0.055, -off - 0.012, -off + 0.012, m, r=0.003)


def country_window(k, w, h, foot=0.18, band=None, middle=0.0, bars=(), depth=0.07, frame=0.065, mat="matt_white", handles=True):
    """A window seen from the room, its bars where the outside's are: from x 0 to w and up from y 0, its glass at z 0, `depth` deep
    to -z. `foot`: how high its lower board is; `middle`: half the width of the post where two casements meet (0: none); `band`:
    the heights of two bars across it, small uprights between them; `bars`: heights of thin bars across."""
    k.slim = True
    full = lambda x0, x1, y0, y1, g=None: k.box(x0, x1, y0, y1, -depth, 0.004, mat, r=0.0018, grain=g)
    full(0, frame, 0, h, "y")
    full(w - frame, w, 0, h, "y")
    full(frame, w - frame, 0, foot)
    full(frame, w - frame, h - frame, h)
    cuts = [(frame, w - frame)]
    if middle:
        m = w / 2
        full(m - middle, m + middle, foot, h - frame, "y")
        k.box(m - 0.018, m + 0.018, foot - 0.01, h - frame + 0.01, -depth - 0.008, -depth + 0.002, mat, r=0.002, grain="y")
        cuts = [(frame, m - middle), (m + middle, w - frame)]
        if handles:
            y = min(1.12, h * 0.52)
            k.box(m - 0.011, m + 0.011, y - 0.04, y + 0.04, -depth - 0.014, -depth - 0.006, "steel_dark", r=0.003)
            bent(k, [(m, y, -depth - 0.012), (m, y, -depth - 0.038), (m, y - 0.03, -depth - 0.045), (m, y - 0.115, -depth - 0.045)], 0.0065, "steel_dark", 3, 8)
    for a, b in cuts:
        for x0, x1, y0, y1 in ((a, a + 0.012, foot, h - frame), (b - 0.012, b, foot, h - frame), (a + 0.012, b - 0.012, foot, foot + 0.012), (a + 0.012, b - 0.012, h - frame - 0.012, h - frame)):
            k.box(x0, x1, y0, y1, -depth + 0.022, 0.002, mat, r=0.001)          # the bead that holds the pane
        if band:
            for y in band:
                k.box(a, b, y - 0.025, y + 0.025, -0.052, 0.003, mat, r=0.0018)
            for c in (1, 2):
                x = a + (b - a) * c / 3
                k.box(x - 0.014, x + 0.014, band[0] + 0.024, band[1] - 0.024, -0.047, 0.003, mat, r=0.0015)
        for y in bars:
            k.box(a, b, y - 0.014, y + 0.014, -0.047, 0.003, mat, r=0.0015)


def roman_blind(k, w=1.2, drop=0.7, mat="blind_cream", folds=4, stack=1):
    """A Roman blind in a window's head (its own height here: 0), let down `drop`: cloth in shallow folds, a thin rod behind each,
    the last ones gathered at its foot."""
    k.box(-w / 2, w / 2, -0.035, 0, -0.006, 0.03, "matt_white", r=0.002)
    f = ripple(int(w * 100), 0.2, 0.7)
    long = drop - 0.03
    each = long / folds

    def at(a, b):
        t = b * folds
        s = t - math.floor(t) if b < 1 else 1.0
        return (a - 0.5) * (w - 0.012), -0.03 - long * b, -0.010 - 0.016 * math.sin(math.pi * s) ** 0.8 * (0.8 + 0.2 * math.sin(7 * a)) - 0.004 * f(a * w, b * 3)
    k.sheet(at, 10, folds * 6, mat, both=True)
    for i in range(1, folds + 1):
        y = -0.03 - each * i
        dowel(k, (-w / 2 + 0.008, y, 0.0005), (w / 2 - 0.008, y, 0.0005), 0.0028, mat, 6)
    for i in range(stack):                                                     # what is pulled up lies in folds over its foot
        y = -0.03 - long + 0.012 + 0.018 * i
        k.sheet(lambda a, b, y=y, i=i: ((a - 0.5) * (w - 0.014), y + 0.05 - 0.062 * math.sin(math.pi * b), -0.014 - (0.028 + 0.008 * i) * math.sin(math.pi * b * 0.98) - 0.003 * f(a * w, i + 3)), 10, 6, mat, both=True)


# ---------------------------------------------------------------- warmth
def column_radiator(k, w=0.27, h=1.7, y=0.13):
    """A tall white radiator of round columns, two deep, a valve at its foot."""
    m = "white_enamel"
    n = max(3, round(w / 0.045))
    for i in range(n):
        x = -w / 2 + w * (i + 0.5) / n
        for z in (-0.052, -0.098):
            dowel(k, (x, y + 0.02, z), (x, y + h - 0.02, z), 0.0118, m, 8)
        for yy in (y, y + h - 0.045):
            k.box(x - 0.0185, x + 0.0185, yy, yy + 0.045, -0.117, -0.033, m, r=0.014)
    for x in (-w / 2 + 0.05, w / 2 - 0.05):
        for yy in (y + 0.25, y + h - 0.25):
            k.box(x - 0.01, x + 0.01, yy - 0.015, yy + 0.015, -0.046, 0, m, r=0.002)
    pipes(k, w / 2 + 0.018, y + 0.022, -0.075)


def pipes(k, x, y, z, m="white_enamel"):
    """A radiator's valve with its turning head, a pipe into the floor."""
    dowel(k, (x - 0.02, y, z), (x + 0.012, y, z), 0.011, "chrome", 10)
    k.lathe([(0, 0), (0.0175, 0), (0.0195, 0.004), (0.0195, 0.045), (0.015, 0.052), (0, 0.052)], "matt_white", 16, x + 0.012, z, y + 0.012, hard=0.8)
    dowel(k, (x + 0.012, y + 0.014, z), (x + 0.012, 0.0, z), 0.0075, m, 8)
    k.lathe([(0.0085, 0), (0.02, 0), (0.02, 0.004), (0.0085, 0.006)], m, 14, x + 0.012, z, hard=0.8)


def panel_radiator(k, w=0.9, h=0.6, y=0.13, d=0.1):
    """A white radiator with upright ribs, a grille on top."""
    m = "white_enamel"
    n = max(4, round((w - 0.03) / 0.0335))
    x0, x1 = -w / 2, w / 2

    def ribs(z, s):
        def at(a, b):
            q = 0.5 - 0.5 * math.cos(2 * math.pi * n * a)
            end = smooth(0.0, 0.03, b) * (1 - smooth(0.97, 1.0, b))
            return x0 + 0.015 + (w - 0.03) * a, y + 0.004 + (h - 0.008) * b, z + s * 0.0085 * (1 - smooth(0.25, 0.75, q)) * end
        return at
    k.sheet(ribs(-d + 0.0005, 1), n * 4, 4, m, out=(0, y + h / 2, 9))
    k.box(x0, x0 + 0.015, y, y + h, -d, -0.03, m, r=0.003)
    k.box(x1 - 0.015, x1, y, y + h, -d, -0.03, m, r=0.003)
    k.box(x0, x1, y, y + h, -0.036, -0.03, m, r=0.001)
    for z in np.linspace(-d + 0.008, -0.042, 6):
        k.box(x0 + 0.014, x1 - 0.014, y + h - 0.012, y + h - 0.002, z - 0.0024, z + 0.0024, m, r=0)
    for x in (x0 + 0.12, x1 - 0.12):
        k.box(x - 0.012, x + 0.012, y + 0.05, y + h - 0.05, -0.031, 0, m, r=0.002)
    pipes(k, x1 + 0.016, y + 0.05, -0.065)


def wood_stove(k, w=0.56, d=0.43, h=0.7, up=1.75):
    """A wood stove: blue-grey stone at its sides, a black front with a wide glass, a fire behind it, a black flue that goes up and
    bends back into the wall under the ceiling, `up` over its foot."""
    m, s = "iron", 0.045
    x, z0, z1 = w / 2, -d, -0.015
    k.box(-x, x, 0, 0.045, z0 + 0.012, z1, m, r=0.004)
    for a, b in ((-x, -x + s), (x - s, x)):
        k.box(a, b, 0.045, h - 0.045, z0 + 0.012, z1, "stone_blue", r=0.007, grain="y")
    k.box(-x - 0.006, x + 0.006, h - 0.045, h - 0.012, z0, z1 + 0.004, m, r=0.005)
    k.box(-x + 0.03, x - 0.03, h - 0.012, h, z0 + 0.03, z1 - 0.03, "stone_blue", r=0.004)
    k.box(-x + s, x - s, 0.045, h - 0.045, z1 - 0.02, z1, m, r=0)
    # The front: a frame, its glass, the grip at its side, a slide for the air under it.
    a, y0, y1, zf = x - s, 0.045, h - 0.045, z0 + 0.012
    for x0, x1, p, q in ((-a, -a + 0.032, y0, y1), (a - 0.032, a, y0, y1), (-a + 0.032, a - 0.032, y0, y0 + 0.075), (-a + 0.032, a - 0.032, y1 - 0.035, y1)):
        k.box(x0, x1, p, q, zf, zf + 0.026, m, r=0.002)
    gx, g0, g1 = a - 0.032, y0 + 0.075, y1 - 0.035
    with k.into("things:glass"):
        k.quad((-gx, g0, zf + 0.012), (2 * gx, 0, 0), (0, g1 - g0, 0), (0, 0, -1), "glass")
    dowel(k, (a - 0.016, 0.3, zf), (a - 0.016, 0.3, zf - 0.03), 0.006, "steel_brushed", 8)
    dowel(k, (a - 0.016, 0.42, zf), (a - 0.016, 0.42, zf - 0.03), 0.006, "steel_brushed", 8)
    dowel(k, (a - 0.016, 0.275, zf - 0.034), (a - 0.016, 0.445, zf - 0.034), 0.0085, "steel_brushed", 10)
    k.box(-0.07, 0.07, 0.066, 0.08, zf - 0.008, zf, "steel_brushed", r=0.002)
    # Within: a dark lining, the bed of embers, split logs, the flames.
    zb, zi = z1 - 0.03, zf + 0.026
    k.quad((-gx - 0.02, y0 + 0.055, zb), (2 * gx + 0.04, 0, 0), (0, y1 - y0 - 0.08, 0), (0, 0, -1), "soot")
    for sx in (-1, 1):
        k.quad((sx * (gx + 0.02), y0 + 0.055, zi), (0, 0, zb - zi), (0, y1 - y0 - 0.08, 0), (-sx, 0, 0), "soot")
    k.quad((-gx - 0.02, y0 + 0.055, zi), (2 * gx + 0.04, 0, 0), (0, 0, zb - zi), (0, 1, 0), "soot")
    k.quad((-gx - 0.02, y1 - 0.025, zi), (2 * gx + 0.04, 0, 0), (0, 0, zb - zi), (0, -1, 0), "soot")
    mid, foot = (zi + zb) / 2, y0 + 0.057
    k.sheet(lambda u, v: ((u - 0.5) * 2 * gx * 0.86, foot + 0.022 * math.sin(math.pi * u) * math.sin(math.pi * v), zi + 0.05 + (zb - zi - 0.08) * v), 8, 4, "ember", out=(0, -9, 0))
    for y, z, turn, tone in ((foot + 0.045, mid - 0.05, 8, "#2a1c13"), (foot + 0.045, mid + 0.055, -11, "#33231a"), (foot + 0.115, mid + 0.005, 24, "#3b2a1d")):
        with k.at(0.0, y, z, turn=turn):
            k.sweep([(-gx * 0.72, 0, 0), (gx * 0.72, 0, 0)], 0.037, "log", sides=7, color=tone)
    for x_, z, wide, tall, turn in ((-0.02, mid + 0.03, 0.31, 0.27, 0), (0.03, mid - 0.045, 0.27, 0.22, 14), (-0.03, mid - 0.005, 0.24, 0.3, -24)):
        with k.at(x_, foot + 0.05, z, turn=turn):
            k.quad((-wide / 2, 0, 0), (wide, 0, 0), (0, tall, 0), (0, 0, -1), "fire")
    k.lamp("fire", 0, foot + 0.16, zf - 0.02, way=(0, 0, -1), w=0.8)
    # The flue.
    zm = -d * 0.45
    k.lathe([(0.088, 0), (0.088, 0.016), (0.079, 0.022)], m, 26, 0, zm, h, hard=0.8)
    k.sweep(curve([(0, h, zm), (0, (h + up) / 2, zm), (0, up - 0.2, zm), (0, up - 0.075, zm + 0.045), (0, up, zm + 0.13), (0, up, 0.0)], 4), 0.075, m, sides=22, caps=False)
    for y in (h + (up - h) * 0.55,):
        k.lathe([(0.0755, 0), (0.079, 0.003), (0.079, 0.017), (0.0755, 0.02)], m, 26, 0, zm, y, hard=0.8)
    with k.at(0, up, 0, tilt=-90):
        k.lathe([(0.076, 0.012), (0.1, 0.01), (0.112, 0.004), (0.112, 0)], m, 28, hard=0.8)


def stove_bench(k, w=1.8, d=0.47, h=0.42, stove=0.55, right=True):
    """A long low bench of oak for a stove to stand on: a dark plate on top, an open shelf with books at one end, two drawers under
    the stove at the other (`stove`: how wide that end is; `right`: whether it is its right one)."""
    if not right:
        with k.at(s=(-1, 1, 1)):
            return stove_bench(k, w, d, h, stove)
    m, t = "oak_honey", 0.028
    x0, x1 = -w / 2, w / 2
    k.box(x0, x1, h - 0.035, h, -d, 0, "iron", r=0.003)
    k.box(x0 + 0.03, x1 - 0.03, 0, 0.06, -d + 0.04, -0.02, "gap", r=0)
    k.box(x0, x1, 0.06, 0.06 + t, -d + 0.004, 0, m, r=0.002)
    split = x1 - stove - 0.08
    for x in (x0, split, x1 - t):
        k.box(x, x + t, 0.06 + t, h - 0.035, -d + 0.004, 0, m, r=0.002, grain="y")
    k.box(x0 + t, split, 0.06 + t, h - 0.035, -0.012, -0.002, m, r=0)
    mid = (x0 + t + split) / 2
    k.box(mid - t / 2, mid + t / 2, 0.06 + t, h - 0.035, -d + 0.02, -0.01, m, r=0.002, grain="y")
    for a, b, seed in ((x0 + t + 0.01, mid - 0.09, 4), (mid + t, split - 0.2, 9)):
        with k.at(a, 0.06 + t, -0.06):
            books_row(k, b - a, 0.25, 0.24, seed=seed, lean=False)
    y0, y1 = 0.06 + t + 0.004, h - 0.039
    for i in range(2):
        a, b = y0 + (y1 - y0) * i / 2, y0 + (y1 - y0) * (i + 1) / 2
        k.box(split + t + 0.003, x1 - t - 0.003, a + 0.0015, b - 0.0015, -d + 0.004, -d + 0.024, m, r=0.002, grain="x")
        cup_pull(k, (split + x1) / 2 + t / 2 - 0.014, (a + b) / 2 + 0.02, -d + 0.004)


def cup_pull(k, x, y, z, m="black_metal", w=0.045):
    """A cup handle on a drawer's front at z: a quarter of a shell, open below."""
    def at(u, v):
        a, b = math.pi * u, math.pi / 2 * v
        return x + w * math.cos(a) * (0.55 + 0.45 * math.cos(b)), y + 0.017 * math.sin(a) * math.cos(b) + 0.004, z - 0.022 * math.sin(b) * math.sin(a) ** 0.6 - 0.0005
    k.sheet(at, 10, 5, m, both=True)
    k.box(x - w - 0.004, x + w + 0.004, y + 0.0, y + 0.004, z - 0.003, z, m, r=0.001)


def log_basket(k, r=0.21, h=0.5):
    """A tall round basket of thick wicker, split logs standing in it."""
    k.lathe([(0, 0), (r * 0.86, 0), (r * 0.9, 0.012), (r, h * 0.4), (r * 1.03, h * 0.75), (r * 0.99, h)], "wicker", 30, hard=1.2)
    k.lathe([(r * 0.975, h), (r * 1.0, h * 0.75), (r * 0.97, h * 0.45)], "wicker", 30, hard=1.2)
    for i in range(3):
        y = h - 0.008 + 0.012 * (i - 1)
        k.sweep([(x, y, z) for x, z in circle(r * (0.99 + 0.012 * (i % 2)), 30)], 0.009, "cane", sides=6, closed=True)
    for s in (-1, 1):
        bent(k, [(s * r * 0.98, h - 0.02, -0.07), (s * (r + 0.035), h + 0.045, -0.045), (s * (r + 0.035), h + 0.045, 0.045), (s * r * 0.98, h - 0.02, 0.07)], 0.0095, "cane", 4, 7)
    rnd = np.random.default_rng(5)
    for x, z in (((-0.09, -0.07), (0.02, -0.11), (0.115, -0.05), (0.09, 0.07), (-0.02, 0.1), (-0.12, 0.05), (0.0, 0.0))):
        rr, top = rnd.uniform(0.042, 0.056), h + rnd.uniform(0.02, 0.17)
        lean = (rnd.uniform(-0.03, 0.03), rnd.uniform(-0.03, 0.03))
        a, b = np.array([x * 0.9, h * 0.42, z * 0.9]), np.array([x + lean[0], top, z + lean[1]])
        k.sweep([a, b], rr, "log", sides=8, caps=False)
        way = unit(b - a)
        p = np.array([-1.0, 0, 0]) if abs(way[0]) < 0.9 else np.array([0, 0, 1.0])
        e = unit(np.cross(way, p))
        f = np.cross(way, e)
        ring = np.array([b + (e * math.cos(q) + f * math.sin(q)) * rr for q in np.linspace(0, 2 * math.pi, 9)[:-1]])
        k.add([b, *ring], [way] * 9, [(0, 0), *[(rr * math.cos(q), rr * math.sin(q)) for q in np.linspace(0, 2 * math.pi, 9)[:-1]]], [(0, 1 + j, 1 + (j + 1) % 8) for j in range(8)], "log_end")


# ---------------------------------------------------------------- seats
def suede_sofa(k, w=3.68, d=0.98, long=1.07, mat="suede_brown", chaise=0.98, arm=0.2):
    """A deep sofa of brown suede with three wide seats: its last one, at the right end (+x), runs on `long` to the front with a low
    arm along its outer side; loose back cushions, more in linen before them; thin black feet."""
    x0, x1, zb, zf = -w / 2, w / 2, d / 2, -d / 2
    for x, z in ((x0 + 0.1, zb - 0.1), (x1 - 0.1, zb - 0.1), (x0 + 0.1, zf + 0.1), (0, zb - 0.1), (0, zf + 0.1), (x1 - 0.1, zf - long + 0.1), (x1 - chaise + 0.1, zf - long + 0.1)):
        k.box(x - 0.011, x + 0.011, 0, 0.1, z - 0.03, z + 0.03, "black_metal", r=0.002)
    k.cushion(x0, x1, 0.095, 0.25, zf, zb, mat, r=0.03, mid=5, seg=2)
    k.cushion(x1 - chaise, x1, 0.095, 0.25, zf - long, zf + 0.06, mat, r=0.03, mid=2, seg=2)
    k.cushion(x0, x1, 0.22, 0.66, zb - 0.2, zb, mat, r=0.07, mid=6, seg=3)
    k.cushion(x1 - arm, x1, 0.22, 0.56, zf - long, zb - 0.18, mat, r=0.07, mid=4, seg=3, puff=0.008)
    front, back = zf - 0.012, zb - 0.18
    a, b = x0 + 0.004, x1 - chaise
    m = (a + b) / 2
    for p, q in ((a, m), (m, b)):
        k.cushion(p + 0.003, q - 0.003, 0.235, 0.445, front, back, mat, r=0.055, mid=5, puff=0.03, seg=3)
    k.cushion(b + 0.003, x1 - arm - 0.004, 0.235, 0.445, zf - long - 0.012, back, mat, r=0.055, mid=6, puff=0.03, seg=3)
    for i, (p, q) in enumerate(((a, m), (m, b), (b, x1 - 0.02))):
        with k.at((p + q) / 2, 0.665, back - 0.1, turn=(-1.5, 1.2, -1)[i], tilt=14):
            pillow(k, q - p - 0.04, 0.5, 0.25, mat, 12, seed=61 + i, square=5.0, full=3.6)
    for x, y, z, turn, tilt, roll, size, m2, s in ((a + 0.27, 0.645, back - 0.27, 12, 23, 5, 0.5, "linen_natural", 3), (a + 0.62, 0.62, back - 0.34, -8, 28, -7, 0.44, "linen_grey", 5),
                                                  (m + 0.12, 0.64, back - 0.26, 5, 22, -4, 0.48, "knit_cream", 9), (b + 0.34, 0.65, back - 0.27, -10, 22, 6, 0.5, "linen_white2", 7)):
        with k.at(x, y, z, turn=turn, tilt=tilt, roll=roll):
            pillow(k, size, size * 0.96, 0.18, m2, 10, seed=s)


def footstool(k, w=1.4, d=0.84, h=0.43, mat="suede_brown"):
    """A wide low seat without a back."""
    for x in (-w / 2 + 0.1, w / 2 - 0.1):
        for z in (-d / 2 + 0.1, d / 2 - 0.1):
            k.box(x - 0.011, x + 0.011, 0, 0.1, z - 0.03, z + 0.03, "black_metal", r=0.002)
    k.cushion(-w / 2, w / 2, 0.095, 0.25, -d / 2, d / 2, mat, r=0.03, mid=3, seg=2)
    k.cushion(-w / 2 - 0.004, w / 2 + 0.004, 0.235, h, -d / 2 - 0.004, d / 2 + 0.004, mat, r=0.055, mid=6, puff=0.03, seg=3)


def bucket_chair(k, mat="suede_ochre", leg="black_metal"):
    """A chair for at the table: seat, arms and back in one bent shell with a cord along its edge, on four splayed black legs."""
    A = math.radians(126)

    def rim(a):
        q = abs(a) / A
        return 0.808 - 0.168 * smooth(0.24, 0.88, q) - 0.055 * smooth(0.84, 1.0, q) ** 2

    def shell(u, v, grow=0.0):
        a = (2 * u - 1) * A
        r = 0.226 + 0.05 * v + 0.022 * v * v + grow
        y = 0.36 + (rim(a) - 0.36) * v
        # Squarer than a circle: wide at the back, its arms reaching forward.
        x, z = math.sin(a), math.cos(a)
        q = (abs(x) ** 2.3 + abs(z) ** 2.3) ** (-1 / 2.3)
        return r * x * q * 1.02, y, r * z * q * (1.0 if z > 0 else 0.92) + 0.02 * v
    shellform(k, lambda u, v: shell(u, v), 26, 6, 0.042, mat, out=(0, 0.6, -0.03), soft=True)
    k.sweep([shell(0, v, 0.02) for v in (0.12, 0.4, 0.7)] + [shell(i / 26, 1.0, 0.02) for i in range(27)] + [shell(1, v, 0.02) for v in (0.7, 0.4, 0.12)], 0.0052, mat, sides=6)
    k.sweep([shell(i / 26, 0.02, 0.043) for i in range(27)], 0.0045, mat, sides=5)
    k.cushion(-0.228, 0.228, 0.352, 0.478, -0.262, 0.2, mat, r=0.055, mid=4, puff=0.022, seg=3)
    k.lathe([(0, 0.318), (0.12, 0.318), (0.21, 0.336), (0.245, 0.366)], mat, 24, 0, 0.0)
    k.lathe([(0, 0.3), (0.085, 0.3), (0.085, 0.318), (0, 0.318)], leg, 18, hard=0.8)
    dowel(k, (0, 0.3, 0), (0, 0.17, 0), 0.02, leg, 12)
    k.lathe([(0, 0.145), (0.034, 0.15), (0.034, 0.185), (0.024, 0.2)], leg, 16, hard=0.8)
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.sweep(curve([(sx * 0.018, 0.172, sz * 0.018), (sx * 0.11, 0.128, sz * 0.11), (sx * 0.232, 0.008, sz * 0.232)], 3), (0.0135, 0.0095), leg, "rect", scale=np.linspace(1, 0.72, 7))
            k.lathe([(0, 0), (0.014, 0), (0.014, 0.008), (0, 0.008)], "plastic_black", 10, sx * 0.232, sz * 0.232)


def bean_bag(k, r=0.42, mat="suede_blush", seed=4):
    """A bag of beans someone sat in: wide and low, a hollow at its front, a seam over it."""
    f, g = ripple(seed, 0.5, 1.3), ripple(seed + 9, 0.12, 0.35)

    def at(u, v):
        a, b = 2 * math.pi * u, math.pi * (v - 0.5)
        c, s = math.cos(b), math.sin(b)
        q = r * (1 + 0.07 * f(math.cos(a) * 2, math.sin(a) * 2 + 3 * s) + 0.022 * g(a, 3 * v))
        x, z = q * max(0.0, c) ** 0.72 * math.cos(a), q * max(0.0, c) ** 0.72 * math.sin(a)
        y = 0.27 + (0.27 if s < 0 else 0.30 + 0.17 * smooth(-0.1, 0.3, z)) * s
        return x, max(0.004, y - 0.07 * smooth(0.3, 0.0, math.hypot(x, z + 0.12)) * (s > 0)), z
    k.sheet(at, 54, 28, mat, out=(0, 0.25, 0))
    for t in (0.0, 1 / 3, 2 / 3):
        k.sweep([np.array(at(t, v)) * (1.003, 1.0, 1.003) + (0, 0.001, 0) for v in np.linspace(3, 28, 26) / 28], 0.0036, mat, sides=5)


# ---------------------------------------------------------------- tables, cupboards
def hairpin_legs(k, w=0.6, l=1.1, h=0.4):
    """Four hairpin legs of black steel under a top w across x and l along z."""
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 - 0.075), sz * (l / 2 - 0.085)
            f = (x + sx * 0.026, 0.0065, z + sz * 0.026)
            bent(k, [(x - sx * 0.035, h, z + sz * 0.03), (f[0] - sx * 0.012, 0.06, f[2] + sz * 0.004), f, (f[0] + sx * 0.004, 0.06, f[2] - sz * 0.012), (x + sx * 0.03, h, z - sz * 0.035)], 0.0058, "black_metal", 4, 8)
            k.box(x - 0.045, x + 0.045, h - 0.004, h, z - 0.045, z + 0.045, "black_metal", r=0.001)


def oval(w, d, n=48, e=2.35):
    """The outline of an oval table top."""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        x, z = math.cos(a), math.sin(a)
        q = (abs(x) ** e + abs(z) ** e) ** (-1 / e)
        out.append((w / 2 * x * q, d / 2 * z * q))
    return out


def block_legs(k, w=2.1, d=1.1, h=0.72, mat="oak_greyed"):
    """Two heavy blocks of grey wood that carry a table top, a beam between them."""
    for s in (-1, 1):
        x = s * w * 0.27
        for i in range(3):                                                     # each glued up from three beams
            z = -d * 0.27 + d * 0.18 * i
            k.box(x - 0.06, x + 0.06, 0.05, h, z + 0.0012, z + d * 0.18 - 0.0012, mat, r=0.005, grain="y")
        k.box(x - 0.09, x + 0.09, 0, 0.055, -d * 0.31, d * 0.31, mat, r=0.005)
    k.box(-w * 0.27 + 0.06, w * 0.27 - 0.06, h - 0.2, h - 0.08, -0.035, 0.035, mat, r=0.004)


def oak_sideboard(k, w=2.9, d=0.5, h=0.95, mat="oak_honey", drawers=6, doors=4):
    """A long sideboard in honey oak: drawers with black cup handles above panelled doors, on a plinth."""
    x0, x1, f = -w / 2, w / 2, -d + 0.022
    k.box(x0 + 0.02, x1 - 0.02, 0, 0.09, f + 0.018, -0.002, mat, r=0.002)
    k.box(x0, x1, 0.09, h - 0.036, f, -0.002, mat, r=0.002, skip="-z")
    top = ((0, h - 0.036), (0.012, h - 0.036), (0.021, h - 0.028), (0.022, h - 0.012), (0.014, h), (0, h))
    J.run(k, x0 - 0.0, x1 + 0.0, [(-f + a, b) for a, b in top], mat, ends=True)
    k.box(x0, x1, h - 0.036, h, f, -0.002, mat, r=0.0, grain="x", skip="-z")
    y1 = h - 0.045
    y0 = y1 - 0.19
    J.plane(k, x0, x1, 0.09, h - 0.036, f + 0.004, "gap")
    # The frame between them, a step back from their fronts.
    stile = 0.03
    each = (w - stile) / drawers
    for i in range(drawers):
        a, b = x0 + stile + each * i, x0 + each * (i + 1)
        k.box(a + 0.002, b - 0.002, y0 + 0.002, y1 - 0.002, f - 0.02, f + 0.01, mat, r=0.004, grain="x")
        cup_pull(k, (a + b) / 2, (y0 + y1) / 2 - 0.004, f - 0.02)
    each = (w - stile) / doors
    for i in range(doors):
        a, b = x0 + stile + each * i, x0 + each * (i + 1)
        J.framed(k, a + 0.002, b - 0.002, 0.112, y0 - 0.03, mat, n=1, stile=0.075, foot=0.075, head=0.075, z=f - 0.02, way=-1)
        for p, q, u, v in ((a + 0.002, a + 0.002, 0.112, y0 - 0.03), (b - 0.002, b - 0.002, 0.112, y0 - 0.03)):
            k.quad((p, u, f - 0.02), (0, 0, 0.026), (0, v - u, 0), (-1 if p == a + 0.002 else 1, 0, 0), mat)
        for u, n in ((0.112, -1), (y0 - 0.03, 1)):
            k.quad((a + 0.002, u, f - 0.02), (b - a - 0.004, 0, 0), (0, 0, 0.026), (0, n, 0), mat)
        x = b - 0.036 if i % 2 == 0 else a + 0.036
        J.knob(k, x, (0.112 + y0) / 2 + 0.1, f - 0.02, 0.0125, "black_metal")
    for i in range(doors + 1):
        x = x0 + each * i
        k.box(x, x + stile, 0.09, h - 0.036, f, f + 0.012, mat, r=0.001, grain="y")
    k.box(x0, x1, y0 - 0.028, y0, f, f + 0.012, mat, r=0.001)


def low_cabinet(k, w=0.6, d=0.3, h=0.87, mat="black_wood2", doors=2, legs=0.1):
    """A small black cabinet on thin legs, plain panelled doors."""
    x0, x1 = -w / 2, w / 2
    for x in (x0 + 0.02, x1 - 0.02):
        for z in (-d + 0.02, -0.022):
            k.box(x - 0.012, x + 0.012, 0, legs, z - 0.012, z + 0.012, "black_metal", r=0.002)
    k.box(x0, x1, legs, h - 0.022, -d + 0.018, -0.001, mat, r=0.002)
    k.box(x0 - 0.01, x1 + 0.01, h - 0.022, h, -d - 0.004, 0, mat, r=0.004)
    n = doors
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n + 0.003, x0 + (x1 - x0) * (i + 1) / n - 0.003
        k.box(a, b, legs + 0.004, h - 0.028, -d, -d + 0.017, mat, r=0.002, grain="y")
        J.around(k, a + 0.045, b - 0.045, legs + 0.05, h - 0.075, ((0, 0), (0.003, 0.004), (0.009, 0.004), (0.012, 0)), mat, sign=-1, z=-d)
        J.knob(k, b - 0.022 if i % 2 == 0 else a + 0.022, (legs + h) / 2 + 0.05, -d, 0.011, "brass_old")


def glazed_cupboard(k, w=1.35, d=0.45, h=1.98, mat="door_dark", seed=3):
    """A tall dark cupboard: glass doors with dishes and books behind them above, panelled doors below, a cornice on top. What stands
    in it stands behind the glass of one door each, clear of the posts between them."""
    x0, x1, f, waist = -w / 2, w / 2, -d + 0.022, 0.86
    k.box(x0 + 0.02, x1 - 0.02, 0, 0.08, f + 0.02, -0.002, mat, r=0.002)
    k.box(x0, x1, 0.08, waist, f, -0.002, mat, r=0.002)
    for x in (x0, x1 - 0.028):
        k.box(x, x + 0.028, waist, h - 0.07, f, -0.002, mat, r=0.002, grain="y")
    k.box(x0 + 0.028, x1 - 0.028, waist, h - 0.07, -0.014, -0.002, mat, r=0, grain="y")
    k.box(x0, x1, h - 0.09, h - 0.07, f, -0.002, mat, r=0.001)
    J.run(k, x0, x1, [(-f, h - 0.07), (-f + 0.012, h - 0.066), (-f + 0.014, h - 0.045), (-f + 0.034, h - 0.018), (-f + 0.04, h), (0.002, h), (0.002, h - 0.07)], mat, ends=True)
    k.box(x0 - 0.012, x1 + 0.012, waist - 0.012, waist + 0.014, f - 0.016, -0.002, mat, r=0.004)
    n = 3
    rnd = np.random.default_rng(seed)
    each = w / n

    def dishes(what, x, y):
        if what == "books":
            with k.at(x - 0.16, y, -0.03):
                books_row(k, float(rnd.uniform(0.24, 0.32)), 0.24, 0.17, seed=int(rnd.integers(999)))
        elif what == "plates":                                                 # on end against its back, a bowl before them
            for dx, z in ((-0.045, -0.05), (0.045, -0.064)):
                with k.at(x + dx, y + 0.115, z, tilt=-100):
                    k.lathe([(0, 0), (0.075, 0), (0.112, 0.012), (0.114, 0.015), (0.072, 0.005), (0, 0.004)], "porcelain", 28, hard=1)
            k.lathe([(0, 0), (0.03, 0), (0.034, 0.006), (0.062, 0.034), (0.071, 0.056), (0.068, 0.056), (0.058, 0.035), (0, 0.012)], "porcelain", 24, x - 0.03, -0.26, y, hard=1)
        elif what == "pile":                                                   # plates and bowls, one in the other
            for q in range(5):
                k.lathe([(0, 0), (0.07, 0), (0.115, 0.012), (0.117, 0.015), (0.07, 0.006), (0, 0.005)], "porcelain", 26, x + 0.03, -0.19, y + 0.0075 * q, hard=1)
            for q in range(3):
                k.lathe([(0, 0), (0.03, 0), (0.034, 0.006), (0.062, 0.034), (0.071, 0.056), (0.068, 0.056), (0.058, 0.035), (0, 0.012)], "porcelain", 24, x + 0.03, -0.19, y + 0.038 + 0.016 * q, hard=1)
        elif what == "glasses":
            for q in range(5):
                k.lathe([(0, 0), (0.034, 0), (0.036, 0.004), (0.006, 0.012), (0.005, 0.075), (0.03, 0.095), (0.037, 0.13), (0.033, 0.17), (0.031, 0.17), (0.034, 0.13), (0, 0.095)], "glass", 14, x - 0.09 + 0.09 * (q % 3) + 0.045 * (q // 3), -0.23 + 0.085 * (q // 3), y, hard=1)
        elif what == "mugs":
            for q in range(3):
                with k.at(x - 0.105 + 0.105 * q, y, -0.2 - 0.02 * (q % 2), turn=(35, -20, 60)[q]):
                    mug(k)
        else:
            k.lathe([(0, 0), (0.05, 0), (0.085, 0.04), (0.09, 0.1), (0.05, 0.16), (0.04, 0.2), (0.048, 0.215), (0.04, 0.21), (0, 0.15)], "ceramic_sand", 26, x + 0.05, -0.2, y, hard=1.2)
            with k.at(x - 0.1, y, -0.17, turn=8):
                books_flat(k, 3, 0.15, 0.11, seed=int(rnd.integers(999)))
    for x in (x0 + each, x1 - each):                                           # the posts its doors shut against: nothing shines through between two
        k.box(x - 0.014, x + 0.014, waist + 0.014, h - 0.09, f + 0.004, f + 0.024, mat, r=0.001, grain="y")
    for j in range(3):                                                         # what stands behind the glass
        y = waist + 0.014 + (h - 0.09 - waist - 0.014) * j / 3
        if j:
            k.box(x0 + 0.028, x1 - 0.028, y - 0.02, y, f + 0.03, -0.014, mat, r=0.001)
        k.lamp("strip", 0, y + (h - 0.09 - waist - 0.014) / 3 - 0.026, f + 0.05, way=(0, -1, 0.3), long=w - 0.16, w=0.35)
        for i, what in enumerate((("vase", "books", "pile"), ("mugs", "plates", "books"), ("plates", "glasses", "pile"))[j]):
            dishes(what, x0 + each * (i + 0.5) + (0.008, 0, -0.008)[i], y)
    for i in range(n):
        a, b = x0 + each * i + 0.002, x0 + each * (i + 1) - 0.002
        J.framed(k, a, b, 0.1, waist - 0.02, mat, n=1, stile=0.07, foot=0.07, head=0.07, z=f - 0.018, way=-1)
        for p, s in ((a, -1), (b, 1)):
            k.quad((p, 0.1, f - 0.018), (0, 0, 0.02), (0, waist - 0.12, 0), (s, 0, 0), mat)
        y0, y1 = waist + 0.016, h - 0.092
        for p, q, u, v in ((a, a + 0.05, y0, y1), (b - 0.05, b, y0, y1), (a + 0.05, b - 0.05, y0, y0 + 0.055), (a + 0.05, b - 0.05, y1 - 0.055, y1)):
            k.box(p, q, u, v, f - 0.018, f + 0.002, mat, r=0.002)
        for q in (1, 2):
            y = y0 + (y1 - y0) * q / 3
            k.box(a + 0.05, b - 0.05, y - 0.009, y + 0.009, f - 0.015, f - 0.001, mat, r=0.002)
        with k.into("things:glass"):
            k.quad((a + 0.045, y0 + 0.05, f - 0.006), (b - a - 0.09, 0, 0), (0, y1 - y0 - 0.1, 0), (0, 0, -1), "glass")
        J.knob(k, b - 0.026, waist + 0.36, f - 0.018, 0.011, "brass_old")
        J.knob(k, b - 0.035, waist - 0.24, f - 0.018, 0.012, "brass_old")


def round_table(k, r=0.4, h=0.4, mat="oak_middle"):
    """A low round table on a wide drum of slats."""
    k.lathe([(0, h - 0.034), (r - 0.008, h - 0.034), (r, h - 0.026), (r, h - 0.006), (r - 0.006, h), (0, h)], mat, 44, hard=0.9)
    n = 26
    for i in range(n):
        a = 2 * math.pi * i / n
        with k.at(r * 0.72 * math.sin(a), 0, r * 0.72 * math.cos(a), turn=-math.degrees(a)):
            k.box(-0.013, 0.013, 0.02, h - 0.034, -0.011, 0.011, mat, r=0.003, grain="y")
    k.lathe([(r * 0.66, 0), (r * 0.77, 0), (r * 0.77, 0.022), (r * 0.66, 0.022)], mat, 36, hard=0.8)


# ---------------------------------------------------------------- light
def cord(k, a, b, r=0.0034):
    """A twisted cloth cord from a down to b, a slow turn in it."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    n = max(4, int(np.linalg.norm(b - a) / 0.02))
    for s in (0, math.pi):
        k.sweep([a + (b - a) * i / n + (0.0019 * math.cos(1.05 * i + s), 0, 0.0019 * math.sin(1.05 * i + s)) for i in range(n + 1)], 0.0021, "linen_black", sides=4, caps=False)


def amber_globes(k, drop=1.0, w=1.0):
    """Three clear globes of amber glass, each of its own size, on black cords from one rose."""
    k.lathe([(0, 0), (0.09, 0), (0.09, -0.02), (0.082, -0.026), (0, -0.026)][::-1], "black_metal", 28, hard=0.8)
    for i, (x, z, r, y) in enumerate(((-0.15, 0.05, 0.135, -drop), (0.13, 0.11, 0.1, -drop + 0.27), (0.1, -0.13, 0.115, -drop - 0.13))):
        s = 0.4
        cord(k, (x * s, -0.022, z * s), (x, y + r + 0.075, z))
        k.lathe([(0, 0.075), (0.012, 0.075), (0.021, 0.066), (0.0215, 0.004), (0.028, 0.0), (0, 0.0)][::-1], "black_metal", 18, x, z, y + r - 0.004, hard=0.8)
        a = np.linspace(-math.pi / 2, math.pi / 2 - 0.2, 15)
        with k.into("things:glass"):
            k.lathe([(max(0.0, r * math.cos(t)), r * math.sin(t)) for t in a], "glass_amber", 30, x, z, y, hard=2)
        k.lathe([(0, -0.052), (0.014, -0.049), (0.026, -0.034), (0.03, -0.012), (0.024, 0.014), (0.0125, 0.034), (0.0125, 0.052), (0, 0.052)], "bulb_warm", 14, x, z, y + r - 0.062, hard=2)
        k.lamp("bulb", x, y + r - 0.075, z, w=w)


def box_pendant(k, w=1.36, drop=1.02, n=5, light=1.0):
    """A long lamp over a table: a rail on the ceiling, two thin rods, an open box of black bars with a row of round bulbs in it."""
    m, h, d, y = "black_metal", 0.19, 0.2, -drop
    k.box(-0.55, 0.55, -0.026, 0, -0.03, 0.03, m, r=0.003)
    for s in (-1, 1):
        dowel(k, (s * 0.42, -0.026, 0), (s * 0.42, y + h, 0), 0.005, m, 8)
        k.lathe([(0, 0.012), (0.011, 0.01), (0.011, 0), (0, 0)][::-1], m, 12, s * 0.42, 0, y + h)
    t = 0.0085
    for sy in (y, y + h):
        for sz in (-1, 1):
            k.box(-w / 2, w / 2, sy - t, sy + t, sz * d / 2 - t, sz * d / 2 + t, m, r=0.0015)
        for sx in (-1, 1):
            k.box(sx * w / 2 - t, sx * w / 2 + t, sy - t, sy + t, -d / 2 + t, d / 2 - t, m, r=0.0015)
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.box(sx * w / 2 - t, sx * w / 2 + t, y + t, y + h - t, sz * d / 2 - t, sz * d / 2 + t, m, r=0.0015)
    k.box(-w / 2 + t, w / 2 - t, y + h - t, y + h + t, -0.014, 0.014, m, r=0.0015)
    for i in range(n):
        x = -w / 2 + w * (i + 0.5) / n
        k.lathe([(0, 0), (0.017, 0), (0.0185, 0.006), (0.0185, 0.05), (0, 0.05)], m, 16, x, 0, y + h - 0.057, hard=0.8)
        k.ball(0.046, "bulb_warm", x, y + h - 0.1, 0, 18, 11)
        k.lamp("bulb", x, y + h - 0.105, 0, w=light)


def globe_light(k, r=0.13, w=1.0):
    """A white glass globe close under the ceiling, on a brass ring."""
    k.lathe([(0, 0), (0.075, 0), (0.075, -0.018), (0.06, -0.032), (0.052, -0.04)][::-1], "brass_old", 26, hard=0.8)
    a = np.linspace(-math.pi / 2, math.pi / 2 - 0.42, 14)
    k.lathe([(max(0.0, r * math.cos(t)), -0.03 - r * 0.92 + r * math.sin(t)) for t in a], "opal", 30, hard=2)
    k.lamp("globe", 0, -0.03 - r * 0.92, 0, w=w, size=r * 0.8)


def batten(k, w=1.25, light=1.0, colour=(1.0, 0.93, 0.84)):
    """A plain tube light on a ceiling."""
    k.box(-w / 2, w / 2, -0.03, 0, -0.035, 0.035, "matt_white", r=0.004)
    k.box(-w / 2 + 0.02, w / 2 - 0.02, -0.058, -0.03, -0.028, 0.028, "strip_warm", r=0.012)
    k.lamp("strip", 0, -0.066, 0, long=w - 0.1, w=light, colour=colour)


# ---------------------------------------------------------------- the season's
def wreath(k, r=0.21):
    """A wreath of dark fir on a wall, a bow on it."""
    ring = [(r * math.cos(a), r * math.sin(a), -0.035) for a in np.linspace(0, 2 * math.pi, 37)]
    S.garland(k, ring, 0.052, lights=False, seed=21)
    S.garland(k, [(x * 0.86, y * 0.86, z - 0.015) for x, y, z in ring], 0.04, lights=False, seed=22)
    for s in (-1, 1):
        k.sheet(lambda u, v, s=s: (s * (0.012 + 0.078 * math.sin(math.pi * u * 0.96)), -r + 0.03 + (v - 0.5) * 0.034 * (0.6 + math.sin(math.pi * u)) + 0.026 * math.sin(2 * math.pi * u), -0.095 - 0.022 * math.cos(math.pi * u)), 9, 2, "check_red", both=True)
        k.sheet(lambda u, v, s=s: (s * (0.012 + 0.05 * u) + (v - 0.5) * 0.028, -r + 0.02 - 0.17 * u, -0.095 - 0.012 * math.sin(4 * u + s)), 6, 2, "check_red", both=True)
    k.ball(0.016, "check_red", 0, -r + 0.03, -0.1, 9, 6)


def xmas_tree(k, h=1.9):
    """The season's tree on a cloth, a few weak lights in it that also light what is by it."""
    s = h / 2.16
    f = ripple(3, 0.2, 0.5)
    k.sheet(lambda u, v: ((0.2 + 0.26 * v) * math.cos(2 * math.pi * u) * (1 + 0.04 * f(9 * u, v)), 0.052 * (1 - v) ** 2 + 0.006 + 0.012 * v * abs(math.sin(9 * math.pi * u)), (0.2 + 0.26 * v) * math.sin(2 * math.pi * u) * (1 + 0.04 * f(9 * u, v))), 44, 5, "wool_grey", both=True)
    with k.at(s=s):
        S.tree(k)
    for i, y in enumerate((0.55, 0.95, 1.35)):
        a = 2.2 * i
        k.lamp("string", 0.42 * (1.2 - y / 1.9) * math.cos(a), y, 0.42 * (1.2 - y / 1.9) * math.sin(a), w=1.0)


# ---------------------------------------------------------------- to cook with
def bar_pull(k, long=0.32, upright=False, m="black_metal"):
    """A slim bar handle on a front at z 0, its middle at the origin."""
    with k.at(roll=90 if upright else 0):
        k.box(-long / 2, long / 2, -0.005, 0.005, -0.034, -0.024, m, r=0.002)
        for s in (-1, 1):
            k.box(s * (long / 2 - 0.02) - 0.004, s * (long / 2 - 0.02) + 0.004, -0.004, 0.004, -0.025, 0, m, r=0.001)


def oven_pair(k, w=0.595):
    """A microwave over an oven in brushed steel, their fronts a little proud of the units' (z 0)."""
    x = w / 2
    for y0, y1, wide in ((0.0, 0.592, 0.055), (0.606, 0.984, 0.05)):
        k.box(-x, x, y0, y1, -0.022, 0.004, "steel_brushed", r=0.003)
        k.box(-x + wide, x - wide, y0 + 0.06, y1 - 0.15, -0.0238, -0.0215, "black_glass", r=0.002)
        k.box(-x + 0.012, x - 0.012, y1 - 0.092, y1 - 0.012, -0.0236, -0.0215, "black_glass", r=0.002)
        for s in (-1, 1):
            with k.at(s * 0.2, y1 - 0.052, -0.0236, tilt=-90):
                k.lathe([(0, 0), (0.02, 0), (0.019, 0.02), (0.017, 0.022), (0, 0.022)], "steel_brushed", 20, hard=0.8)
        k.box(-0.055, 0.055, y1 - 0.066, y1 - 0.038, -0.0242, -0.0235, "screen", r=0)
        dowel(k, (-x + 0.05, y1 - 0.12, -0.062), (x - 0.05, y1 - 0.12, -0.062), 0.0085, "steel_brushed", 10)
        for s in (-1, 1):
            dowel(k, (s * (x - 0.075), y1 - 0.12, -0.02), (s * (x - 0.075), y1 - 0.12, -0.062), 0.006, "steel_brushed", 8)


def ceiling_hood(k, w=0.7, d=0.45):
    """A flat hood let into a lowered ceiling (its own height here: 0): a dark panel in a steel edge, the air drawn in round it."""
    k.box(-w / 2, w / 2, -0.004, 0.01, -d / 2, d / 2, "steel_brushed", r=0.001)
    k.box(-w / 2 + 0.018, w / 2 - 0.018, -0.0045, -0.002, -d / 2 + 0.018, d / 2 - 0.018, "gap", r=0)
    k.box(-w / 2 + 0.04, w / 2 - 0.04, -0.016, -0.004, -d / 2 + 0.04, d / 2 - 0.04, "black_glass", r=0.003)
    for s in (-1, 1):
        k.lathe([(0, 0), (0.022, 0)], "bulb_warm", 14, s * (w / 2 - 0.09), -d / 2 + 0.09, -0.0165)


def wine_cooler(k, w=0.5, h=0.82, d=0.55, rows=5, across=4):
    """A cooler for wine under a worktop: a black frame, bottles on their shelves behind the glass, a dim light over them."""
    x = w / 2
    k.box(-x, x, 0, h, -d + 0.03, 0, "plastic_black", r=0.002, skip="-z")
    f = 0.045
    for a, b, p, q in ((-x, -x + f, 0.05, h), (x - f, x, 0.05, h), (-x + f, x - f, 0.05, 0.05 + f), (-x + f, x - f, h - f, h)):
        k.box(a, b, p, q, -d, -d + 0.03, "black_metal", r=0.002)
    k.box(-x, x, 0, 0.05, -d + 0.04, -d + 0.06, "gap", r=0)
    zi = -d + 0.34
    k.quad((-x + f, 0.05 + f, zi), (w - 2 * f, 0, 0), (0, h - 2 * f - 0.05, 0), (0, 0, -1), "soot")
    for s in (-1, 1):
        k.quad((s * (x - f), 0.05 + f, -d + 0.03), (0, 0, 0.31), (0, h - 2 * f - 0.05, 0), (-s, 0, 0), "soot")
    k.quad((-x + f, 0.05 + f, -d + 0.03), (w - 2 * f, 0, 0), (0, 0, 0.31), (0, 1, 0), "soot")
    step = (h - 0.05 - 2 * f) / rows
    for j in range(rows):
        y = 0.05 + f + step * j
        k.box(-x + f, x - f, y + 0.004, y + 0.012, -d + 0.045, -d + 0.057, "oak_light", r=0.001)
        for i in range(across):
            u = -x + f + (w - 2 * f) * (i + 0.5) / across
            with k.at(u, y + 0.05, -d + 0.06 + 0.012 * ((i * 7 + j * 3) % 3), tilt=90):
                k.lathe([(0, 0.0), (0.0145, 0.0), (0.0145, 0.075), (0.017, 0.085), (0.034, 0.12), (0.036, 0.135), (0.036, 0.27)], ("wine_dark", "bottle", "wine_dark")[(i + j) % 3], 12, hard=1)
                k.lathe([(0, -0.0008), (0.0152, -0.0008), (0.0152, 0.055)], ("foil_red", "brass_old", "plastic_black")[(i + 2 * j) % 3], 12, hard=1)
    with k.into("things:glass"):
        k.quad((-x + f - 0.004, 0.05 + f - 0.004, -d + 0.014), (w - 2 * f + 0.008, 0, 0), (0, h - 2 * f - 0.042, 0), (0, 0, -1), "glass_smoked")
    bent(k, [(x - 0.022, h * 0.34, -d), (x - 0.022, h * 0.345, -d - 0.03), (x - 0.022, h * 0.5, -d - 0.03), (x - 0.022, h * 0.655, -d - 0.03), (x - 0.022, h * 0.66, -d)], 0.0065, "steel_brushed", 3, 8)
    k.lamp("strip", 0, h - f - 0.012, -d + 0.08, long=w - 0.16, w=0.1)


def stand_mixer(k, mat="ceramic_sand"):
    """A mixer: a heavy foot, an arm over a steel bowl."""
    k.slab(round_rect(0.2, 0.33, 0.08, 5, 0, 0.0), 0, 0.03, mat, r=0.008)
    k.cushion(-0.05, 0.05, 0.02, 0.25, 0.045, 0.15, mat, r=0.035, mid=2, seg=3)
    k.cushion(-0.062, 0.062, 0.235, 0.35, -0.17, 0.165, mat, r=0.055, mid=3, seg=4)
    k.lathe([(0, 0.03), (0.055, 0.03), (0.075, 0.05), (0.103, 0.11), (0.108, 0.17), (0.111, 0.172), (0.105, 0.168), (0.1, 0.11), (0.07, 0.055), (0, 0.045)], "steel", 30, 0, -0.075, hard=1)
    dowel(k, (0, 0.24, -0.075), (0, 0.13, -0.075), 0.009, "steel", 10)
    k.lathe([(0, 0), (0.016, 0), (0.016, 0.012), (0, 0.012)], "steel", 14, 0.066, 0.02, 0.29)


def cake_stand(k, r=0.14, h=0.12, fruit=True, seed=6):
    """A stand of white china with fruit on it."""
    k.lathe([(0, 0), (0.07, 0), (0.072, 0.006), (0.03, 0.018), (0.018, 0.04), (0.02, h - 0.02), (0.05, h - 0.008), (r, h), (r + 0.004, h + 0.014), (r, h + 0.015), (r - 0.006, h + 0.006), (0, h + 0.005)], "porcelain", 34, hard=1)
    if fruit:
        rnd = np.random.default_rng(seed)
        for i, (a, q) in enumerate([(t, 0.0635) for t in np.linspace(0, 2 * math.pi, 6)[:-1]] + [(0.4, 0.0)]):
            s = rnd.uniform(0.032, 0.038)
            tone = ("#c4611c", "#a8b13c", "#a52a1f", "#cf7a1e", "#8d2a20", "#c96a22", "#b0b545")[i]
            k.ball(s, "bauble_white", q * math.cos(a), h + 0.005 + s + (0.031 if q == 0 else 0), q * math.sin(a), 14, 9, color=tone, squash=0.94)


def hob(k, w=0.78, d=0.52):
    """A glass hob let into a worktop (its top here: 0)."""
    k.box(-w / 2, w / 2, -0.0005, 0.005, -d / 2, d / 2, "black_glass", r=0.0015)
    for x, z, r in ((-0.23, -0.1, 0.09), (-0.23, 0.13, 0.075), (0.23, -0.1, 0.075), (0.23, 0.13, 0.1), (0, 0.02, 0.115)):
        k.lathe([(r - 0.0012, 0), (r + 0.0012, 0)], "steel_dark", 36, x, z, 0.0054)


# ---------------------------------------------------------------- to work with
def work_bench(k, w=2.0, d=0.62, h=0.89):
    """A workbench of thick boards on a steel frame, drawers under it, a vice at its end."""
    m = "steel_dark"
    for i in range(4):
        z = -d + d * i / 4
        k.box(-w / 2, w / 2, h - 0.042, h, z + 0.001, z + d / 4 - 0.001, "timber", r=0.003, grain="x")
    for x in (-w / 2 + 0.05, w / 2 - 0.05):
        for z in (-d + 0.05, -0.05):
            k.box(x - 0.02, x + 0.02, 0, h - 0.042, z - 0.02, z + 0.02, m, r=0.002)
        k.box(x - 0.018, x + 0.018, 0.14, 0.18, -d + 0.07, -0.07, m, r=0.002)
    k.box(-w / 2 + 0.05, w / 2 - 0.05, h - 0.09, h - 0.042, -d + 0.03, -d + 0.05, m, r=0.001)
    k.box(-w / 2 + 0.03, w / 2 - 0.03, 0.18, 0.2, -d + 0.05, -0.05, "timber", r=0.002)
    a, b = w / 2 - 0.62, w / 2 - 0.08
    k.box(a, b, 0.4, h - 0.045, -d + 0.03, -0.06, "iron", r=0.002)
    for i in range(3):
        y = 0.408 + i * 0.145
        k.box(a + 0.008, b - 0.008, y, y + 0.138, -d + 0.012, -d + 0.031, "enamel_blue", r=0.003)
        k.box(a + 0.16, b - 0.16, y + 0.098, y + 0.11, -d - 0.006, -d + 0.013, "steel", r=0.002)
    with k.at(-w / 2 + 0.22, h, -d + 0.1):                                       # the vice
        k.box(-0.06, 0.06, 0, 0.03, -0.05, 0.13, "enamel_blue", r=0.004)
        k.box(-0.055, 0.055, 0.03, 0.12, 0.0, 0.05, "enamel_blue", r=0.008)
        k.box(-0.055, 0.055, 0.03, 0.12, -0.1, -0.055, "enamel_blue", r=0.008)
        for z0, z1 in ((-0.055, -0.049), (-0.006, 0.0)):
            k.box(-0.05, 0.05, 0.085, 0.118, z0, z1, "steel", r=0.001)
        dowel(k, (0, 0.05, 0.02), (0, 0.05, -0.15), 0.011, "steel", 10)
        dowel(k, (-0.075, 0.05, -0.142), (0.075, 0.05, -0.142), 0.006, "steel", 8)
    for i, x in enumerate((-0.36, -0.22, -0.1)):                                 # tins of paint under it
        r, t = (0.082, 0.075, 0.09)[i], (0.19, 0.16, 0.2)[i]
        k.lathe([(0, 0), (r, 0), (r, t - 0.012), (r + 0.003, t - 0.01), (r + 0.003, t), (r - 0.012, t), (r - 0.014, t - 0.006), (0, t - 0.006)], "steel", 22, x * 2.0, -d * 0.45, 0.2, hard=0.8)
        k.lathe([(r + 0.0008, 0.03), (r + 0.0008, t - 0.04)], "matt_white", 22, x * 2.0, -d * 0.45, 0.2, color=("#d9d4c6", "#5f7480", "#8b9484")[i])


def tool_board(k, w=1.7, h=0.75):
    """A board on the wall with its tools on hooks."""
    k.box(-w / 2, w / 2, 0, h, -0.018, 0, "oak_light", r=0.002, grain="x")
    z = -0.019
    grip = ("#a5411f", "#c98a24", "#1f2b36", "#6f1f1c")
    x = -w / 2 + 0.12
    for i in range(3):                                                         # hammers
        k.box(x - 0.012, x + 0.012, 0.16, 0.45, z - 0.03, z - 0.008, "timber", r=0.006, grain="y")
        k.box(x - 0.06, x + 0.055, 0.44, 0.478, z - 0.036, z - 0.002, "steel_dark", r=0.006)
        k.sweep(curve([(x + 0.05, 0.466, z - 0.019), (x + 0.075, 0.462, z - 0.019), (x + 0.1, 0.442, z - 0.019)], 2), (0.004, 0.012), "steel_dark", "rect")
        x += 0.17
    for i in range(6):                                                         # screwdrivers, a row
        c = grip[i % 4]
        dowel(k, (x, 0.44, z - 0.02), (x, 0.55, z - 0.02), 0.0135, "plastic_red", 9)
        k.lathe([(0, 0), (0.013, 0.004), (0.0155, 0.03), (0.0115, 0.055), (0.015, 0.09), (0.011, 0.108), (0, 0.112)], "plastic_red", 10, x, z - 0.02, 0.44, color=c, hard=1)
        dowel(k, (x, 0.44, z - 0.02), (x, 0.30 + 0.02 * i, z - 0.02), 0.0035, "steel", 6)
        x += 0.052
    x += 0.04
    for i in range(7):                                                         # spanners, from long to short
        t = 0.27 - 0.025 * i
        k.box(x - 0.007, x + 0.007, 0.56 - t, 0.56, z - 0.009, z - 0.003, "steel", r=0.002, grain="y")
        for y in (0.56 - t, 0.56):
            with k.at(x, y, z - 0.002, tilt=-90):
                k.lathe([(0.0075, 0), (0.0165, 0), (0.0165, 0.008), (0.0075, 0.008), (0.0075, 0)], "steel", 12, hard=0.8)
        x += 0.05
    with k.at(w / 2 - 0.2, 0.2, z - 0.008, roll=-8):                              # a saw
        face(k, [(-0.02, 0.0), (0.07, 0.02), (0.015, 0.42), (-0.028, 0.42)], 0, -1, "steel")
        face(k, [(-0.02, 0.0), (0.07, 0.02), (0.015, 0.42), (-0.028, 0.42)], 0.0012, 1, "steel")
        k.box(-0.05, 0.075, -0.11, 0.012, -0.011, 0.011, "timber", r=0.01, grain="y")
        k.box(-0.022, 0.045, -0.08, -0.025, -0.0118, 0.0118, "gap", r=0.004)
    for i in range(int(w / 0.12)):
        dowel(k, (-w / 2 + 0.07 + 0.12 * i, 0.66, -0.018), (-w / 2 + 0.07 + 0.12 * i, 0.664, -0.05), 0.0025, "steel", 5)
    for i, x in enumerate((-w / 2 + 0.31, -w / 2 + 0.55)):                         # a coil of rope and one of cord
        r = 0.075 - 0.01 * i
        for q in range(4):
            k.sweep([(x + (r + 0.006 * (q % 2)) * math.cos(a), 0.6 - 0.02 * i + (r * 1.15) * math.sin(a) - 0.02, z - 0.012 - 0.009 * q) for a in np.linspace(0, 2 * math.pi, 23)[:-1]], 0.0055, "linen_natural", sides=5, closed=True, color=("#a58a5c", "#b5461f")[i])


def step_ladder(k, h=2.2, w=0.42):
    """An aluminium ladder leaning against the wall."""
    lean = 0.34
    at = lambda t: (t * h, -lean * (1 - t) - 0.03)
    for s in (-1, 1):
        (y0, z0), (y1, z1) = at(0), at(1)
        k.sweep([(s * w / 2, y0 + 0.02, z0), (s * w / 2, y1, z1)], (0.013, 0.033), "aluminium", "rect", up=(1, 0, 0), worn=0.002)
        k.box(s * w / 2 - 0.018, s * w / 2 + 0.018, 0, 0.03, z0 - 0.04, z0 + 0.04, "plastic_black", r=0.003)
    for i in range(1, 9):
        y, z = at(i / 8.6)
        k.box(-w / 2 + 0.012, w / 2 - 0.012, y - 0.013, y + 0.013, z - 0.02, z + 0.02, "aluminium", r=0.003)


def log_stack(k, w=1.3, h=1.0, d=0.34, seed=7):
    """Split logs stacked against a wall between two posts, their ends to the front."""
    rnd = np.random.default_rng(seed)
    for s in (-1, 1):
        k.box(s * (w / 2 + 0.02) - 0.02, s * (w / 2 + 0.02) + 0.02, 0, h + 0.1, -d * 0.7, -d * 0.4, "timber", r=0.003, grain="y")
    k.box(-w / 2 - 0.04, w / 2 + 0.04, 0, 0.05, -d, 0, "timber", r=0.003, grain="x")
    y, row = 0.05, 0
    while y < h - 0.05:
        x, r0 = -w / 2 + (0.02 if row % 2 else 0.06), 0.052
        while x < w / 2 - 0.05:
            r = float(rnd.uniform(0.042, 0.06))
            n, turn, half = 7, float(rnd.uniform(0, 6.3)), bool(rnd.random() < 0.45)
            q = np.linspace(0, math.pi if half else 2 * math.pi, n + (1 if half else 0))[: n + 1 if half else n] + turn
            ring = np.array([(math.cos(a), math.sin(a)) for a in (q if half else np.linspace(0, 2 * math.pi, n + 1)[:-1] + turn)]) * r
            ring[:, 1] -= ring[:, 1].mean() * 0.7
            c = np.array([x + r, y + r0 + rnd.uniform(-0.006, 0.006)])
            z1 = -d + rnd.uniform(0, 0.035)
            m = len(ring)
            P = [(*(c + e), z) for e in ring for z in (z1, -0.01)]
            nn = [(*unit(e + 1e-9), 0) for e in ring for _ in (0, 1)]
            k.add(P, nn, [(z, i * 0.04) for i in range(m) for z in (0, d)], [t for i in range(m) for a, b in ((2 * i, 2 * ((i + 1) % m)),) for t in ((a, a + 1, b + 1), (a, b + 1, b))], "log")
            k.add([(*(c + e), z1) for e in ring], [(0, 0, -1)] * m, ring, [(0, i, i + 1) for i in range(1, m - 1)], "log_end")
            x += 2 * r * 0.94
        y += 2 * r0 * 0.86
        row += 1


def spoked_wheel(k, x, r=0.345, tyre=0.017, spokes=16):
    """A cycle's wheel that stands on the floor, its axle along z."""
    ring = lambda q, n=40: [(x + q * math.cos(2 * math.pi * i / n), r + q * math.sin(2 * math.pi * i / n), 0.0) for i in range(n)]
    k.sweep(ring(r - tyre), tyre, "plastic_black", sides=7, closed=True)
    k.sweep(ring(r - 2 * tyre - 0.004), (0.0105, 0.006), "steel", shape="rect", closed=True, up=(0, 0, 1))
    dowel(k, (x, r, -0.045), (x, r, 0.045), 0.0145, "steel", 10)
    for i in range(spokes):
        a, z = 2 * math.pi * i / spokes, 0.027 * (1 if i % 2 else -1)
        q, s = r - 2 * tyre - 0.008, a + 0.35 * (1 if i % 4 < 2 else -1)
        dowel(k, (x + 0.014 * math.cos(s), r + 0.014 * math.sin(s), z), (x + q * math.cos(a), r + q * math.sin(a), 0), 0.0011, "steel", 3)


def bicycle(k, mat="cycle_green"):
    """A plain town cycle on its stand, along x with its front at +x: mudguards, a carrier, a closed chain."""
    k.slim = True
    for x, a0, a1 in ((-0.53, 8, 196), (0.53, 20, 168)):
        spoked_wheel(k, x)
        k.sweep([(x + 0.372 * math.cos(math.radians(a)), 0.345 + 0.372 * math.sin(math.radians(a)), 0) for a in np.linspace(a0, a1, 15)], (0.026, 0.0012), mat, shape="rect", up=(0, 0, 1))
    bb, top, low = (-0.09, 0.285), (-0.215, 0.80), (0.372, 0.73)
    for p, q, r in (((*bb, 0), (*top, 0), 0.0145), ((*bb, 0), (*low, 0), 0.0175), ((-0.172, 0.625, 0), (0.338, 0.85, 0), 0.0145), ((*low, 0), (0.32, 0.93, 0), 0.0185)):
        dowel(k, p, q, r, mat, 12)
    for s in (-1, 1):
        dowel(k, (bb[0], bb[1], 0.03 * s), (-0.53, 0.345, 0.052 * s), 0.008, mat, 8)
        dowel(k, (-0.2, 0.735, 0.012 * s), (-0.53, 0.345, 0.052 * s), 0.0068, mat, 8)
        bent(k, [(0.375, 0.735, 0), (0.388, 0.70, 0.04 * s), (0.44, 0.55, 0.045 * s), (0.53, 0.345, 0.05 * s)], 0.0095, mat, 4, 8)
        dowel(k, (0.168, 1.033, 0.3 * s), (0.236, 1.05, 0.236 * s), 0.0165, "plastic_black", 10)
        dowel(k, (bb[0], bb[1], 0.045 * s), (bb[0] + 0.115 * s, bb[1] - 0.12 * s, 0.072 * s), 0.0085, "steel", 8)
        with k.at(bb[0] + 0.115 * s, bb[1] - 0.12 * s, 0.115 * s):
            k.box(-0.045, 0.045, -0.011, 0.011, -0.04, 0.04, "plastic_black", r=0.004)
        dowel(k, (-0.53, 0.345, 0.054 * s), (-0.62, 0.765, 0.058 * s), 0.0045, "black_metal", 6)
    dowel(k, (bb[0], bb[1], -0.05), (bb[0], bb[1], 0.05), 0.021, mat, 12)
    dowel(k, (*top, 0), (-0.243, 0.945, 0), 0.0125, "steel", 10)
    k.cushion(-0.375, -0.2, 0.94, 0.99, -0.085, 0.085, "leather", r=0.022)
    k.cushion(-0.25, -0.095, 0.945, 0.985, -0.03, 0.03, "leather", r=0.018)
    dowel(k, (0.32, 0.92, 0), (0.302, 1.045, 0), 0.0125, "steel", 10)
    bent(k, [(0.165, 1.032, -0.302), (0.262, 1.055, -0.215), (0.302, 1.045, -0.06), (0.302, 1.045, 0.06), (0.262, 1.055, 0.215), (0.165, 1.032, 0.302)], 0.011, "steel", 5, 10)
    k.box(-0.52, -0.02, 0.268, 0.372, 0.052, 0.066, mat, r=0.006)                # over the chain
    for z in (-0.056, 0.0, 0.056):
        dowel(k, (-0.76, 0.77, z), (-0.3, 0.77, z), 0.005, "black_metal", 6)
    for x in (-0.76, -0.6, -0.4):
        dowel(k, (x, 0.77, -0.056), (x, 0.77, 0.056), 0.0045, "black_metal", 6)
    dowel(k, (-0.3, 0.77, 0), (-0.205, 0.755, 0), 0.0055, "black_metal", 6)
    k.box(-0.782, -0.765, 0.735, 0.785, -0.032, 0.032, "plastic_red", r=0.004)
    with k.at(0.40, 0.90, 0, roll=-90):
        k.lathe([(0, -0.052), (0.02, -0.046), (0.031, 0.0), (0.033, 0.012), (0.03, 0.016), (0, 0.014)], "chrome", 18, hard=0.9)
    dowel(k, (0.33, 0.895, 0), (0.37, 0.90, 0), 0.006, "black_metal", 6)
    bent(k, [(-0.40, 0.31, 0.045), (-0.36, 0.14, 0.10), (-0.33, 0.006, 0.155)], 0.0065, "steel", 3, 7)


def tyre_stack(k, n=4, r=0.315, w=0.2):
    """A car's other wheels, one on the other."""
    for i in range(n):
        with k.at(0.012 * math.sin(3.1 * i), i * (w + 0.001), 0.012 * math.cos(2.3 * i), turn=37 * i):
            side = [(0.205, 0.022), (0.23, 0.002), (0.288, 0.004), (0.308, 0.022), (r, 0.042)]
            groove = [p for y in (0.066, 0.096, 0.126) for p in ((r, y), (r - 0.007, y + 0.002), (r - 0.007, y + 0.008), (r, y + 0.01))]
            k.lathe([*side, *groove, *[(x, w - y) for x, y in side[::-1]], (0.2, w - 0.03), (0.2, 0.03), (0.205, 0.022)], "plastic_black", 40, hard=0.7)
            k.lathe([(0, 0.128), (0.045, 0.128), (0.056, 0.142), (0.085, 0.14), (0.155, 0.12), (0.188, 0.15), (0.206, w - 0.02), (0.2, w - 0.014)], "steel_dark", 32, hard=0.7)
            for j in range(5):
                a = 2 * math.pi * j / 5
                k.lathe([(0, 0.141), (0.009, 0.141), (0.009, 0.151), (0, 0.152)], "steel", 6, 0.07 * math.cos(a), 0.07 * math.sin(a), 0, hard=0.6)


def garden_tools(k, w=1.25):
    """A rake, a spade, a broom and a fork, their heads up, hung between the pegs of a board on the wall."""
    k.box(-w / 2, w / 2, 1.56, 1.64, -0.02, 0, "timber", r=0.003, grain="x")
    xs = [w * (i - 1.5) / 4 for i in range(4)]
    for x in xs:
        for s in (-1, 1):
            dowel(k, (x + 0.033 * s, 1.60, -0.018), (x + 0.033 * s, 1.612, -0.09), 0.006, "black_metal", 7)
        dowel(k, (x, 0.36 + 0.05 * math.sin(9 * x), -0.05), (x, 1.665, -0.05), 0.0145, "timber", 10)
        k.lathe([(0.0155, 0), (0.02, 0.004), (0.017, 0.085), (0.0145, 0.09)], "steel_dark", 12, x, -0.05, 1.615, hard=0.8)
    k.box(xs[0] - 0.17, xs[0] + 0.17, 1.70, 1.722, -0.062, -0.042, "steel_dark", r=0.003)
    for i in range(12):
        bent(k, [(xs[0] - 0.16 + 0.029 * i, 1.715, -0.052), (xs[0] - 0.16 + 0.029 * i, 1.72, -0.085), (xs[0] - 0.16 + 0.029 * i, 1.70, -0.115)], 0.0032, "steel_dark", 2, 5)
    k.sheet(lambda a, b: (xs[1] + (a - 0.5) * (0.19 - 0.05 * max(0.0, b - 0.7) / 0.3), 1.69 + 0.27 * b, -0.052 - 0.014 * math.cos(math.pi * (a - 0.5))), 8, 6, "steel", both=True)
    k.box(xs[2] - 0.19, xs[2] + 0.19, 1.70, 1.735, -0.08, -0.022, "timber", r=0.005, grain="x")
    k.box(xs[2] - 0.185, xs[2] + 0.185, 1.735, 1.82, -0.074, -0.028, "coir", r=0.004)
    k.box(xs[3] - 0.085, xs[3] + 0.085, 1.695, 1.712, -0.058, -0.042, "steel_dark", r=0.003)
    for i in range(4):
        x = xs[3] - 0.075 + 0.05 * i
        bent(k, [(x, 1.705, -0.05), (x, 1.80, -0.062), (x, 1.95, -0.045)], 0.0052, "steel", 3, 6)


def hose_reel(k, turns=6, r=0.19):
    """A garden hose hung in coils on a bracket on the wall, its middle at y 0."""
    k.box(-0.05, 0.05, r - 0.09, r + 0.05, -0.012, 0, "black_metal", r=0.003)
    k.sheet(lambda a, b: ((r - 0.014) * math.sin((a - 0.5) * 1.9), (r - 0.014) * math.cos((a - 0.5) * 1.9), -0.13 * b), 9, 1, "black_metal", both=True)
    path = []
    for i in range(turns * 24 + 1):
        t = i / 24
        a, q = 2 * math.pi * t, r + 0.0045 * math.sin(2.4 * t) + 0.012 * (t % 2 > 1)
        path.append((q * math.sin(a) * 0.94, q * math.cos(a) - 0.035 * (1 - math.cos(a)), -0.022 - 0.018 * t))
    k.sweep([*path, (0.09, -0.34, -0.09), (0.1, -0.52, -0.05)], 0.0085, "hose", sides=7)
    dowel(k, (0.1, -0.51, -0.05), (0.102, -0.58, -0.045), 0.012, "plastic_black", 10)


def wheelbarrow(k):
    """A steel barrow that stands on its legs, along x, its wheel at +x."""
    low, high, y0, y1 = (-0.3, 0.3, 0.19), (-0.42, 0.46, 0.31), 0.33, 0.6
    at = lambda x, z, y: (x, y, z)
    a = [at(low[0], -low[2], y0), at(low[1], -low[2], y0), at(low[1], low[2], y0), at(low[0], low[2], y0)]
    b = [at(high[0], -high[2], y1), at(high[1], -high[2], y1), at(high[1], high[2], y1), at(high[0], high[2], y1)]
    mix = lambda p, q, t: tuple(p[i] * (1 - t) + q[i] * t for i in range(3))
    for i in range(4):
        j = (i + 1) % 4
        k.sheet(lambda u, v, i=i, j=j: mix(mix(a[i], a[j], u), mix(b[i], b[j], u), v), 3, 2, "machine_green", both=True)
        dowel(k, b[i], b[j], 0.008, "machine_green", 8)
    k.sheet(lambda u, v: mix(mix(a[0], a[1], u), mix(a[3], a[2], u), v), 3, 2, "machine_green", both=True)
    for s in (-1, 1):
        bent(k, [(0.63, 0.18, 0.055 * s), (0.36, 0.3, 0.13 * s), (-0.3, 0.315, 0.2 * s), (-0.62, 0.47, 0.25 * s), (-0.9, 0.52, 0.27 * s)], 0.0145, "black_metal", 5, 10)
        dowel(k, (-0.78, 0.503, 0.264 * s), (-0.905, 0.521, 0.27 * s), 0.019, "plastic_black", 10)
        bent(k, [(-0.12, 0.31, 0.19 * s), (-0.24, 0.046, 0.2 * s), (-0.30, 0.0125, 0.2 * s), (-0.36, 0.046, 0.2 * s), (-0.40, 0.36, 0.215 * s)], 0.011, "black_metal", 4, 8)
    ring = [(0.63 + 0.14 * math.cos(2 * math.pi * i / 28), 0.18 + 0.14 * math.sin(2 * math.pi * i / 28), 0) for i in range(28)]
    k.sweep(ring, 0.04, "plastic_black", sides=10, closed=True)
    with k.at(0.63, 0.18, 0, tilt=90):
        k.lathe([(0, -0.045), (0.02, -0.045), (0.025, -0.02), (0.105, -0.016), (0.112, -0.03), (0.112, 0.03), (0.105, 0.016), (0.025, 0.02), (0.02, 0.045), (0, 0.045)], "steel", 24, hard=0.7)


def mower(k):
    """A small electric lawnmower along x, its front at +x: a hood on four wheels, a cloth box, a folding bar."""
    k.cushion(-0.27, 0.3, 0.075, 0.235, -0.22, 0.22, "machine_green", r=0.05, seg=3)
    k.cushion(-0.16, 0.18, 0.215, 0.315, -0.13, 0.13, "plastic_black", r=0.045, seg=3)
    for x, r in ((0.23, 0.075), (-0.24, 0.1)):
        for s in (-1, 1):
            with k.at(x, r, 0.243 * s, tilt=90 * s):
                k.lathe([(0, 0.02), (r * 0.5, 0.02), (r * 0.56, 0.024), (r * 0.8, 0.024), (r * 0.96, 0.02), (r, 0.01), (r, -0.02), (r * 0.94, -0.026), (0, -0.026)], "plastic_black", 24, hard=0.7)
                k.lathe([(0, 0.026), (r * 0.42, 0.026), (r * 0.44, 0.02)], "machine_green", 18, hard=0.8)
    k.cushion(-0.70, -0.27, 0.12, 0.44, -0.19, 0.19, "plastic_black", r=0.05, seg=2)
    bent(k, [(-0.2, 0.19, -0.205), (-0.66, 0.86, -0.205), (-0.70, 0.93, -0.16), (-0.70, 0.93, 0.16), (-0.66, 0.86, 0.205), (-0.2, 0.19, 0.205)], 0.0115, "black_metal", 5, 9)
    k.box(-0.725, -0.675, 0.905, 0.955, -0.07, 0.07, "plastic_black", r=0.012)


# ---------------------------------------------------------------- by a front door
def coat_rail(k, w=0.92, coats=2, seed=2, y=1.7, mat="door_dark"):
    """A dark rail with hooks over a wall, a coat or two and a scarf on it."""
    k.box(-w / 2, w / 2, y - 0.06, y + 0.06, -0.018, 0, mat, r=0.003, grain="x")
    J.around(k, -w / 2, w / 2, y - 0.06, y + 0.06, ((0, 0), (0.006, 0.003), (0.012, 0)), mat, sign=-1, z=-0.018)
    xs = [-w / 2 + w * (i + 0.5) / 4 for i in range(4)]
    for x in xs:
        k.sweep(curve([(x, y + 0.012, -0.018), (x, y + 0.004, -0.05), (x, y + 0.02, -0.078), (x, y + 0.045, -0.082)], 3), 0.0058, "brass_old", sides=7)
        k.ball(0.0095, "brass_old", x, y + 0.05, -0.082, 9, 6)
    for i in range(coats):
        x = xs[0] if i == 0 else xs[3]
        with k.at(x, y + 0.012, -0.022):
            coat(k, ("wool_grey", "linen_natural")[i], ("#4c4a4d", "#7f7258")[i], (0.96, 0.84)[i], seed=seed + i)


def rope_across(k, w=0.75, sag=0.08):
    """A cord between two rings, across the way: nobody goes up here. From x 0 to w at its own height."""
    line = [(w * t, -sag * 4 * t * (1 - t), 0) for t in np.linspace(0, 1, 15)]
    k.sweep(line, 0.009, "check_red", sides=8)
    for x in (0, w):
        k.ball(0.014, "brass_old", x, 0, 0, 10, 7)


def boots_mat(k, w=0.9, d=0.58):
    """A mat of coir inside a front door."""
    k.box(-w / 2, w / 2, 0, 0.012, -d / 2, d / 2, "coir", r=0.004)


# ---------------------------------------------------------------- the house's own: beams, a cornice, an arch, a stair's parts
def inward(ring, closed=True):
    """The points of an outline that turns left, or of a line with the room at its left, and at each the way that moves it in by one."""
    if closed:
        p = cut_ring(ring, 0.4)
    else:
        o, p = np.asarray(ring, float), []
        for a, b in zip(o, o[1:]):
            n = max(1, math.ceil(float(np.linalg.norm(b - a)) / 0.4))
            p += [a + (b - a) * i / n for i in range(n)]
        p = np.array([*p, o[-1]])
    turn = lambda e: np.stack([-e[:, 1], e[:, 0]], 1)
    e = np.roll(p, -1, axis=0) - p
    if not closed:
        e[-1] = e[-2]
    n2 = turn(unit(e))
    n1 = np.roll(n2, 1, axis=0)
    if not closed:
        n1[0] = n2[0]
    return p, n2, (n1 + n2) / (1 + (n1 * n2).sum(1, keepdims=True))


CORNICE = ((0, -0.085), (0.008, -0.085), (0.010, -0.074), (0.016, -0.066), (0.026, -0.058), (0.038, -0.044), (0.046, -0.028), (0.048, -0.018), (0.058, -0.014), (0.062, -0.004), (0.062, 0))


def cornice(k, ring, y, mat="white_paint", section=CORNICE, closed=True):
    """A moulding under a ceiling at y, all round a room's outline (x, z), or along a line with the room at its left, its corners
    mitred: `section` (out from the wall, over y)."""
    p, n, move = inward(ring, closed)
    m = len(p)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1))])
    P, N, T, F = [], [], [], []
    t = 0.0
    for (a, h0), (b, h1) in zip(section, section[1:]):
        ln = math.hypot(b - a, h1 - h0)
        for j in range(m if closed else m - 1):
            q, s = (j + 1) % m, len(P)
            for i, g in ((j, 0), (q, 1)):
                for o, h, w in ((a, h0, 0.0), (b, h1, ln)):
                    x, z = p[i] + move[i] * o
                    P.append((x, y + h, z))
                    N.append((n[j][0] * (h1 - h0), -(b - a), n[j][1] * (h1 - h0)))
                    T.append((run[j + g], t + w))
            F += [(s, s + 1, s + 3), (s, s + 3, s + 2)]
        t += ln
    k.add(P, N, T, F, mat)


def arch(k, w, spring, rise, thick, top, sides, mat="plaster_old"):
    """The rounded head of an opening w wide in a wall `thick` deep (from z 0 to -thick) that is cut out square. Over each face of
    the wall one skin of plaster, up to `top` and as wide as `sides` says (from x, to x; the face at z 0 first): lit as one, no
    seam where the square's corners are filled. Then its reveal, up the one side, round and down the other."""
    line = [(min(max(x, 0.002), w - 0.002), y) for x, y in arched(0, w, 0, spring, rise, 16)[2:][::-1]]    # from the left springing over to the right one
    m, low = math.ceil((top - spring) / 0.09), 14
    for z, way, (x0, x1) in ((0.002, 1, sides[0]), (-thick - 0.002, -1, sides[1])):
        # One net over all of it, its knots shared: a value of light at each, no stripe between two strips. Close together where
        # it meets what stands beside it and the ceiling: there the light falls off within a finger's breadth.
        left = [(x, spring) for x in (x0, x0 + 0.012, (x0 + 0.014) / 2)]
        right = [(x, spring) for x in ((x1 - 0.014 + w) / 2, x1 - 0.012, x1)]
        cols = [*left, *line, *right]
        ups = [*(j / m for j in range(m)), 1 - 0.012 / (top - spring), 1.0]
        P = [(x, foot + (top - foot) * s, z) for x, foot in cols for s in ups]
        n, F = len(ups), []
        F += [f for i in range(len(cols) - 1) for j in range(n - 1) for f in ((i * n + j, i * n + n + j, i * n + n + j + 1), (i * n + j, i * n + n + j + 1, i * n + j + 1))]
        for side in (range(len(left) + 1), range(len(cols) - len(right) - 1, len(cols))):         # beside the opening, down to the floor
            at = len(P)
            P += [(cols[i][0], spring * j / low, z) for i in side for j in range(low)]
            knot = lambda c, j: at + c * low + j if j < low else side[c] * n
            F += [f for c in range(len(side) - 1) for j in range(low) for f in ((knot(c, j), knot(c + 1, j), knot(c + 1, j + 1)), (knot(c, j), knot(c + 1, j + 1), knot(c, j + 1)))]
        k.add(P, [(0, 0, way)] * len(P), [(p[0], p[1]) for p in P], F, mat)
    P, N, T, F = [], [], [], []
    run = 0.0
    up = [spring * i / 8 for i in range(8)]
    line = [(0.002, y) for y in up] + [(min(max(x, 0.002), w - 0.002), y) for x, y in line] + [(w - 0.002, y) for y in up[::-1]]
    m = np.array([w / 2, spring - 0.6])
    for i, (x, y) in enumerate(line):
        run += math.dist((x, y), line[i - 1]) if i else 0.0
        n = unit(m - np.array([x, y])) if y >= spring else np.array([1.0 if x < w / 2 else -1.0, 0.0])
        for z in (0.002, -thick - 0.002):
            P.append((x, y, z))
            N.append((*n, 0))
            T.append((run, z))
        if i:
            F += [(2 * i - 2, 2 * i - 1, 2 * i + 1), (2 * i - 2, 2 * i + 1, 2 * i)]
    k.add(P, N, T, F, mat)


def fluted_post(k, h, w=0.13, mat="oak_honey_up"):
    """A square post of a stair with flutes in its faces, a stepped cap."""
    s = w / 2
    k.box(-s, s, 0, 0.16, -s, s, mat, r=0.004, grain="y")
    e, f = s - 0.006, w / 0.13                                                  # its shaft: four flutes cut into each face
    cut = [(-e, 0.0), *((((x + a) * f), b * f) for x in (-0.033, -0.011, 0.011, 0.033) for a, b in ((-0.0078, 0.0), (-0.0055, 0.0042), (0.0, 0.006), (0.0055, 0.0042), (0.0078, 0.0))), (e, 0.0)]
    at = lambda u, i: float(np.interp(u * (len(cut) - 1), range(len(cut)), [c[i] for c in cut]))
    k.box(-s, s, h - 0.16, h - 0.05, -s, s, mat, r=0.004, grain="y")
    for turn in (0, 90, 180, 270):
        with k.at(turn=turn):
            k.sheet(lambda u, v: (at(u, 0), 0.16 + (h - 0.32) * v, -e + at(u, 1)), len(cut) - 1, max(4, round(h / 0.25)), mat, out=(0, h / 2, 9))
    k.box(-s - 0.012, s + 0.012, h - 0.05, h - 0.034, -s - 0.012, s + 0.012, mat, r=0.004, grain="x")
    k.box(-s + 0.004, s - 0.004, h - 0.034, h - 0.016, -s + 0.004, s - 0.004, mat, r=0.004, grain="x")
    k.box(-s + 0.022, s - 0.022, h - 0.016, h, -s + 0.022, s - 0.022, mat, r=0.006, grain="x")


def board(k, a, b, foot, high, thick, mat="oak_honey"):
    """A straight board that climbs: a stair's string or a rail, from a to b (x, y, z), its lower edge `foot` under that line and
    `high` in all, `thick` across the way it runs. Its ends stand upright."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    way = b - a
    flat = unit(np.array([way[0], 0, way[2]]))
    side = np.array([-flat[2], 0, flat[0]]) * thick / 2
    ln = float(np.linalg.norm(way))
    n = max(1, math.ceil(ln / 0.3))
    up = np.array([0, 1.0, 0])
    lo, hi = -foot * up, (high - foot) * up
    rise = unit(np.cross(way, side))
    rise = rise if rise[1] > 0 else -rise
    for p, q, m, wide in ((side + lo, side + hi, unit(side), high), (-side + hi, -side + lo, -unit(side), high), (side + hi, -side + hi, rise, thick), (-side + lo, side + lo, -rise, thick)):
        P = [a + way * i / n + e for i in range(n + 1) for e in (p, q)]
        k.add(P, [m] * len(P), [(ln * i / n, e) for i in range(n + 1) for e in (0.0, wide)], [t for i in range(n) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], mat)
    for e, m in ((a, -flat), (b, flat)):
        k.add([e + side + lo, e - side + lo, e - side + hi, e + side + hi], [m] * 4, [(0, 0), (0, thick), (high, thick), (high, 0)], [(0, 1, 2), (0, 2, 3)], mat)


def climbing_glass(k, a, b, foot, high, mat="glass_smoked"):
    """A pane that climbs with a stair, from a to b, from `foot` over that line and `high` tall, seen from both sides."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    way = b - a
    side = unit(np.array([-way[2], 0, way[0]]))
    n = max(1, math.ceil(float(np.linalg.norm(way)) / 0.4))
    with k.into("things:glass"):
        P = [a + way * i / n + np.array([0, e, 0]) for i in range(n + 1) for e in (foot, foot + high)]
        k.add(P, [side] * len(P), [(i * 0.4, e) for i in range(n + 1) for e in (0.0, high)], [t for i in range(n) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], mat)


def toilet_shelf(k, w=0.5):
    """A small oak shelf on the wall with two rolls and a candle."""
    k.box(-w / 2, w / 2, 0, 0.022, -0.13, 0, "oak_honey", r=0.003)
    for i, x in enumerate((-w / 2 + 0.08, -w / 2 + 0.19)):
        k.lathe([(0.02, 0), (0.052, 0), (0.054, 0.004), (0.054, 0.096), (0.052, 0.1), (0.02, 0.1), (0.02, 0)], "paper", 24, x, -0.066, 0.022)
    with k.at(w / 2 - 0.085, 0.022, -0.066):
        candle(k, 0.07, "ceramic_black")
