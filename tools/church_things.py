"""What stands, hangs and burns in the village church, each thing by itself: chairs, statues on their consoles, the way of the
cross, the organ, the pulpit, confessionals, altars, candles, the crib, the clock's works and the bells.

Built of the shapes in tools/sparrenhof_kit.py, all our own designs after what stands in such a church; the figures come from
tools/church_statues.py. tools/church_rooms.py puts each in its place (tools/church_plan.py THINGS).

Axes of a thing: x to its right, y up from its foot, its front to -z; what hangs or stands against a wall has the wall at z 0.
The pulpit and the tower's things are drawn where they stand, in the plan's own axes: x is u, z is n.
"""
import math
from pathlib import Path

import numpy as np

import church_plan as plan
import sparrenhof_things as inn
from sparrenhof_kit import MATS, curve

MATS.update({
    "beech": ("#a97b49", "wood", 0.42, 0), "rush": ("#a98a55", "wicker", 0.85, 0), "blue_cloth": ("#23355f", "cloth", 0.95, 0), "oak_church": ("#553d2a", "wood", 0.4, 0), "oak_red": ("#64442e", "wood", 0.42, 0), "oak_light": ("#866342", "wood", 0.45, 0),
    "oak_door": ("#553d2a", "wood", 0.6, 0), "oak_door_red": ("#64442e", "wood", 0.6, 0), "oak_stair": ("#77614b", "wood", 0.62, 0), "oak_tread": ("#8d7354", "wood", 0.66, 0), "beam": ("#5d4733", "wood", 0.8, 0), "altar_white": ("#dcd9d0", "paint", 0.45, 0), "altar_grey": ("#b9bab4", "paint", 0.5, 0), "altar_brown": ("#6c4c37", "paint", 0.4, 0),
    "gilt": ("#c99b3f", "metal", 0.3, 1), "copper": ("#a3623a", "metal", 0.34, 1), "pipe": ("#b4b6b6", "metal", 0.3, 1), "statue": ("#e3dbc9", "paint", 0.62, 0), "carved": ("#563d29", "wood", 0.45, 0),
    "bluestone": ("#71777b", "marble", 0.38, 0), "sandstone": ("#cfc2a5", "plaster", 0.85, 0), "marble_white": ("#dedbd4", "marble", 0.2, 0), "marble_red": ("#6f3429", "marble", 0.18, 0),
    "carpet_red": ("#7d1917", "cloth", 0.98, 0), "purple": ("#46204f", "cloth", 0.95, 0), "wine": ("#5b1420", "cloth", 0.95, 0), "green_cloth": ("#2f5a35", "cloth", 0.95, 0), "lace": ("#eeeae0", "cloth", 0.95, 0),
    "painted": ("#ffffff", "paint", 0.55, 0), "straw_loose": ("#b89c66", "wicker", 0.95, 0), "straw_ground": ("#a88f60", "straw", 0.98, 0), "wool": ("#d9d0bd", "wool", 0.95, 0), "bark": ("#5b4632", "wood", 0.9, 0), "rope": ("#a98d5e", "wicker", 0.95, 0), "iron_red": ("#7c2f22", "metal_paint", 0.5, 0),
    "enamel_green": ("#223a2e", "gloss", 0.22, 0), "enamel_white": ("#e6e2d6", "gloss", 0.3, 0),
    "red_glass": ("#b5150f", "glow_soft", 0.2, 0), "red_pane": ("#5d1712", "gloss", 0.15, 0), "wax_red": ("#a02018", "wax", 0.4, 0), "wax_violet": ("#5d3470", "wax", 0.4, 0), "wax_pink": ("#d794a4", "wax", 0.4, 0), "star": ("#ffdf9a", "glow", 0.4, 0), "paper": ("#e9e4d6", "paint", 0.9, 0),
    "petal": ("#b3211d", "leaves", 0.6, 0), "petal_white": ("#eae5d8", "leaves", 0.6, 0),
})

# ---------------------------------------------------------------- the pictures (tools/church_art.py): (x, y, width, height) on a sheet of 2048
SHEET = 2048
ART = {f"station{i}": (i % 7 * 292, i // 7 * 388, 288, 384) for i in range(14)}
ART.update(painting=(0, 780, 1180, 800), altar_front=(1190, 780, 640, 330), blue=(1190, 1120, 260, 520), red=(1460, 1120, 260, 520), medallion=(1730, 1120, 256, 256), angel=(1730, 1386, 256, 256),
           hymn=(1190, 1650, 200, 300), page=(1400, 1650, 256, 190), leaflet=(1400, 1850, 256, 180), night=(0, 1590, 1100, 440))


def art(k, name, x0, x1, y0, y1, z=0.0, nx=3, ny=3, flat=False):
    """A picture of the sheet, looking to -z (or up, if `flat`: y0, y1 are then the z of its foot and its head). The plan is a mirror
    image of the game, so who looks along z has x to the right: its left is at x0. Who reads it from the other side, at x1."""
    a, b, w, h = ART[name]
    if k.low:
        nx, ny = max(1, nx // 2), max(1, ny // 2)
    P, T = [], []
    if flat and y0 > y1:
        x0, x1 = x1, x0
    for i in range(nx + 1):
        for j in range(ny + 1):
            s, t = i / nx, j / ny
            x, y = x0 + (x1 - x0) * s, y1 + (y0 - y1) * t
            P.append((x, z, y) if flat else (x, y, z))
            T.append(((a + 1 + (w - 2) * s) / SHEET, (b + 1 + (h - 2) * t) / SHEET))
    F = [t for i in range(nx) for j in range(ny) for q in [i * (ny + 1) + j] for t in ((q, q + 1, q + ny + 2), (q, q + ny + 2, q + ny + 1))]
    k.add(P, [(0, 1, 0) if flat else (0, 0, -1)] * len(P), T, F, "canvas", raw=True)


# ---------------------------------------------------------------- the figures
_FILE = Path(__file__).resolve().parent / "church_statues.npz"
_DATA = {}
PARTS = ["skin", "hair", "robe", "cloak", "veil", "gold", "wood", "white", "flower", "leaf", "fur", "dark", "iron", "straw", "eye"]
PALE = {"skin": ("statue", "#e6decd"), "hair": ("statue", "#d8cfba"), "robe": ("statue", "#e2dac8"), "cloak": ("statue", "#dcd3bf"), "veil": ("statue", "#e6dfd0"), "gold": ("gilt", None), "wood": ("statue", "#cfc4ac"),
        "white": ("statue", "#e9e3d5"), "flower": ("statue", "#e6d8cb"), "leaf": ("statue", "#d3cdb4"), "fur": ("statue", "#d5cbb5"), "dark": ("statue", "#cbbfa6"), "iron": ("statue", "#cbbfa6"), "straw": ("statue", "#d8cba8"), "eye": ("statue", "#b5a88e")}
DARK = {n: ("carved", None) for n in PARTS} | {"gold": ("gilt", None)}


def coloured(robe, cloak, veil="#e9e4d8", hair="#5a3d26", skin="#d9ab88"):
    """Painted plaster: a robe and a cloak of their own colours."""
    return {"skin": ("painted", skin), "hair": ("painted", hair), "robe": ("painted", robe), "cloak": ("painted", cloak), "veil": ("painted", veil), "gold": ("gilt", None), "wood": ("painted", "#6b4a2d"), "white": ("painted", "#e8e3d6"),
            "flower": ("painted", "#b8443c"), "leaf": ("painted", "#4d6b38"), "fur": ("painted", "#7c5a3a"), "dark": ("painted", "#3a2a20"), "iron": ("painted", "#33312f"), "straw": ("painted", "#c7a864"), "eye": ("painted", "#241a14")}


def figure(k, name, high, mats=PALE, x=0.0, y=0.0, z=0.0, turn=0.0, few=False):
    """A figure of tools/church_statues.py `high` metres high (a person's height standing). `few`: its light version always."""
    if not _DATA:
        _DATA.update(np.load(_FILE))
    v = "light" if k.low or few else "full"
    P, N, M, F = (_DATA[f"{name}/{v}/{c}"] for c in "PNMF")
    P, N, F = P / 20000.0 * high, N / 127.0, F.astype(int)
    looks = [mats[PARTS[i]] for i in range(len(PARTS))]
    first = np.array([looks.index(looks[i]) for i in range(len(PARTS))])[M]                # the same look counts as one
    with k.at(x, y, z, turn):
        for i in np.unique(first):
            f = F[first == i]
            used, f = np.unique(f, return_inverse=True)
            k.add(P[used], N[used], np.stack([P[used][:, 0] + P[used][:, 2], P[used][:, 1]], 1), f.reshape(-1, 3), looks[i][0], looks[i][1])


# ---------------------------------------------------------------- small parts
def flame(k, x, y, z, s=1.0, w=1.0, lit=True):
    k.lathe([(0, 0), (0.0052 * s, 0.006 * s), (0.0066 * s, 0.013 * s), (0.0036 * s, 0.024 * s), (0, 0.034 * s)], "flame", 6, x, z, y, hard=2)
    if lit:
        k.lamp("candle", x, y + 0.02 * s, z, w=w)


def candle(k, x, y, z, h=0.3, r=0.017, mat="wax", s=1.2, w=1.0, burning=True):
    """A candle on its pan: `h` its own height."""
    k.lathe([(r, 0), (r, h - 0.004), (r * 0.72, h), (0, h - 0.002)], mat, 9, x, z, y, hard=1)
    if not k.low:
        k.lathe([(0.0012, 0), (0.0012, 0.008), (0, 0.009)], "stage_black", 4, x, z, y + h - 0.002)
    if burning:
        flame(k, x, y + h + 0.004, z, s, w)


def candlestick(k, x, y, z, h=0.42, r=0.075, mat="brass", c=0.3, w=1.0):
    """An altar's tall brass candlestick on a round foot, `h` to its pan, with a candle."""
    k.lathe([(0, 0), (r, 0), (r, 0.012), (r * 0.72, 0.026), (r * 0.36, 0.05), (r * 0.2, 0.075), (r * 0.34, h * 0.3), (r * 0.16, h * 0.36), (r * 0.24, h * 0.58), (r * 0.4, h * 0.66), (r * 0.2, h * 0.72), (r * 0.17, h * 0.9), (r * 0.62, h * 0.97), (r * 0.62, h),
             (0, h)], mat, 12, x, z, y, hard=0.75)
    candle(k, x, y + h, z, c, 0.0165, w=w)


def turned(k, x, z, y0, y1, r=0.03, mat="oak_church", sides=8):
    """A turned baluster."""
    if k.low:
        k.sweep([(x, y0, z), (x, y1, z)], (r * 0.55, r * 0.55), mat, "rect", caps=False)
        return
    h = y1 - y0
    k.lathe([(r * a, h * b) for a, b in ((0.8, 0), (0.8, 0.1), (0.42, 0.13), (0.62, 0.2), (1.0, 0.34), (0.8, 0.46), (0.42, 0.62), (0.4, 0.78), (0.62, 0.83), (0.42, 0.87), (0.8, 0.9), (0.8, 1.0))], mat, sides, x, z, y0, hard=0.8)


def panelled(k, x0, x1, y0, y1, z, mat, cols=1, rows=1, frame=0.07, deep=0.016, field=None, splits=None):
    """A framed board looking to -z, its front at z: rails and stiles with raised fields between them. `splits`: the rows' heights."""
    back = z + deep
    k.box(x0, x1, y0, y1, back, back + 0.012, field or mat, r=0, skip="+z")
    ys = [y0, *(splits or [y0 + (y1 - y0) * i / rows for i in range(1, rows)]), y1]
    for i, y in enumerate(ys):
        a, b = (y, y + frame) if i == 0 else (y - frame, y) if i == len(ys) - 1 else (y - frame / 2, y + frame / 2)
        k.box(x0, x1, a, b, z, back, mat, r=0.005, skip="+z")
    for i in range(cols + 1):
        x = x0 + (x1 - x0) * i / cols
        a, b = (x, x + frame) if i == 0 else (x - frame, x) if i == cols else (x - frame / 2, x + frame / 2)
        for lo, hi in zip(ys, ys[1:]):
            k.box(a, b, lo + frame * (1 if lo == y0 else 0.5), hi - frame * (1 if hi == y1 else 0.5), z, back, mat, r=0.005, skip="+z")
    if k.low:
        return
    for i in range(cols):
        for lo, hi in zip(ys, ys[1:]):
            m = frame * 0.5 + 0.03
            a, b = x0 + (x1 - x0) * i / cols + m + (frame * 0.5 if i == 0 else 0), x0 + (x1 - x0) * (i + 1) / cols - m - (frame * 0.5 if i == cols - 1 else 0)
            c, d = lo + m + (frame * 0.5 if lo == y0 else 0), hi - m - (frame * 0.5 if hi == y1 else 0)
            if b - a > 0.03 and d - c > 0.03:
                k.box(a, b, c, d, z + deep * 0.35, back, field or mat, r=0.011, skip="+z")


def moulded(k, x0, x1, y, z0, mat, steps, z1=0.0, ends=True, back=False):
    """A cornice in steps: (height, how far it stands out) one on the other, from y up, before the face z0. `back`: on a thing one
    can walk behind."""
    for h, out in steps:
        o = out if ends else 0
        k.box(x0 - o, x1 + o, y, y + h, z0 - out, z1, mat, r=min(0.012, h * 0.35), skip="" if back else "+z")
        y += h
    return y


def arch_line(half, spring, top, n=14, x=0.0, z=0.0, foot=None):
    """The line up one side, over a round or flat arch and down the other."""
    r = (half * half + (top - spring) ** 2) / (2 * (top - spring))
    a = math.asin(min(1.0, half / r)) if top - spring < half else math.pi - math.asin(min(1.0, half / r))
    pts = [(x + r * math.sin(t), top - r + r * math.cos(t), z) for t in np.linspace(-a, a, n + 1)]
    return ([(x - half, foot, z)] if foot is not None else []) + pts + ([(x + half, foot, z)] if foot is not None else [])


def curtain(k, x0, x1, y0, y1, z, mat, waves=5, deep=0.03, both=False):
    k.sheet(lambda s, t: (x0 + (x1 - x0) * s, y1 + (y0 - y1) * t, z + deep * (0.4 + 0.6 * t) * math.sin(s * waves * 2 * math.pi) + 0.012 * math.sin(s * 9 + t * 3)), waves * 8, 5, mat, out=(0, (y0 + y1) / 2, z + 9), both=both)


def scroll(k, x, y, z, r, mat, way=1, half=(0.02, 0.012), turns=1.35):
    """A volute in the plane before the wall."""
    n = 10 if k.low else 26
    pts = [(x + way * r * (1 - 0.72 * t) * math.cos(t * turns * 2 * math.pi), y + r * (1 - 0.72 * t) * math.sin(t * turns * 2 * math.pi), z) for t in np.linspace(0, 1, n)]
    k.sweep(pts, half, mat, "rect", up=(0, 0, 1), scale=np.linspace(1, 0.55, n))


def corbel(k, w, h, mat, deep=None, y=0.0):
    """A moulded half-round console on the wall, its top at y, `w` wide."""
    r = w / 2
    k.lathe([(0, -h), (r * 0.16, -h), (r * 0.3, -h * 0.9), (r * 0.22, -h * 0.8), (r * 0.34, -h * 0.62), (r * 0.62, -h * 0.4), (r * 0.86, -h * 0.3), (r * 0.8, -h * 0.24), (r, -h * 0.17), (r, 0), (0, 0)], mat, 14, y=y, part=(0.5, 1.0), hard=0.7)


def lace(k, x0, x1, y1, drop, z, n=None):
    """An altar cloth's hanging edge, scalloped."""
    n = n or max(4, round((x1 - x0) / 0.09))
    m = n * (2 if k.low else 6)
    P = [p for i in range(m + 1) for x in [x0 + (x1 - x0) * i / m] for d in [drop * (0.8 + 0.2 * abs(math.sin(i / m * n * math.pi)))] for p in ((x, y1, z), (x, y1 - d, z - 0.004 * math.sin(i * 1.3)))]
    F = [t for i in range(m) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))]
    for s in (-1, 1):
        k.add(P, [(0, 0, s)] * len(P), [(p[0], p[1]) for p in P], F, "lace")


def poinsettia(k, x, y, z, s=1.0, seed=1, mat="petal"):
    rnd = np.random.default_rng(seed)
    k.lathe([(0, 0), (0.055 * s, 0), (0.075 * s, 0.11 * s), (0.066 * s, 0.11 * s), (0, 0.1 * s)], "terracotta", 10, x, z, y, hard=1)
    for i in range(4 if k.low else 9):
        a, up = rnd.uniform(0, 6.3), rnd.uniform(0.16, 0.3) * s
        c = np.array([x + 0.085 * s * math.cos(a) * (i > 0), y + up, z + 0.085 * s * math.sin(a) * (i > 0)])
        for j in range(5 if k.low else 9):
            b = j * 2.4 + a
            k.leaf(c, (math.cos(b), 0.35 if j > 4 else -0.05, math.sin(b)), 0.075 * s, mat, 0.6, 0.34)
        for j in range(3):
            b = j * 2.1 + a
            k.leaf(c - np.array([0, 0.03 * s, 0]), (math.cos(b), -0.25, math.sin(b)), 0.085 * s, "leaf", 0.5, 0.36)


def flowers(k, x, y, z, s=1.0, seed=2, colours=("#e9e4d4", "#d7c56a", "#e6dfd2")):
    """A vase with white flowers and green."""
    rnd = np.random.default_rng(seed)
    k.lathe([(0, 0), (0.045 * s, 0), (0.055 * s, 0.05 * s), (0.04 * s, 0.14 * s), (0.055 * s, 0.17 * s), (0.045 * s, 0.17 * s), (0.03 * s, 0.13 * s), (0, 0.13 * s)], "ceramic", 12, x, z, y, hard=1.2)
    for i in range(9 if k.low else 26):
        a, r = rnd.uniform(0, 6.3), rnd.uniform(0.02, 0.17) * s
        c = np.array([x + r * math.cos(a), y + (0.42 - r * 0.9) * s * rnd.uniform(0.85, 1.1), z + r * math.sin(a) * 0.8])
        if i % 3 == 2:
            k.leaf((x, y + 0.17 * s, z), c - (x, y + 0.15 * s, z), 0.2 * s, "leaf", 0.4, 0.2)
        else:
            k.ball(0.024 * s * rnd.uniform(0.8, 1.2), "painted", *c, 6, 4, color=colours[int(rnd.integers(3))], squash=0.75)
            if not k.low:
                k.sweep([(x, y + 0.15 * s, z), c - (0, 0.02 * s, 0)], 0.0028 * s, "leaf", sides=3, caps=False)


# ---------------------------------------------------------------- the nave
# The church's chairs by age: oiled every few years, so the oldest are the darkest, and the replaced ones pale. Wood and rush.
CHAIR_TONES = [("#a27343", "#a5864f"), ("#8f6338", "#957748"), ("#7c5430", "#8a6d43"), ("#b08a58", "#b4985f")]


def chair(k, t):
    """A beech church chair: a rush seat, two slats, a ledge on the back for the book of the one behind."""
    w, m, (c, rush) = 0.2, "beech", CHAIR_TONES[t["tone"]]
    for s in (-1, 1):
        k.sweep([(s * w * 0.95, 0, -0.185), (s * w * 0.97, 0.452, -0.18)], (0.0165, 0.0165), m, "rect", scale=[0.8, 1], color=c)
        k.sweep([(s * w * 0.9, 0, 0.21), (s * w * 0.9, 0.43, 0.178), (s * w * 0.93, 0.845, 0.226)], (0.018, 0.0145), m, "rect", up=(0, 0, 1), scale=[0.85, 1, 0.8], color=c)
        if not k.low:
            for y in (0.13, 0.27):
                k.sweep([(s * w * 0.95, y, -0.183), (s * w * 0.9, y, 0.196)], 0.0095, m, sides=5, caps=False, color=c)
    if not k.low:
        k.sweep([(-w * 0.95, 0.2, -0.184), (w * 0.95, 0.2, -0.184)], 0.0105, m, sides=5, caps=False, color=c)
        k.sweep([(-w * 0.9, 0.17, 0.2), (w * 0.9, 0.17, 0.2)], 0.0095, m, sides=5, caps=False, color=c)
    k.box(-w - 0.012, w + 0.012, 0.432, 0.456, -0.205, 0.165, m, r=0.006, color=c)
    k.cushion(-w + 0.012, w - 0.012, 0.44, 0.466, -0.19, 0.15, "rush", r=0.012, seg=1, puff=0.004, color=rush)
    for y, h, z in (((0.75, 0.036, 0.212),) if k.low else ((0.585, 0.02, 0.196), (0.685, 0.02, 0.206), (0.795, 0.034, 0.218))):
        k.sweep([(-w * 0.92, y, z), (0, y, z + 0.018), (w * 0.92, y, z)] if not k.low else [(-w * 0.92, y, z), (w * 0.92, y, z)], (h, 0.0065), m, "rect", caps=False, color=c)
    k.box(-w * 0.99, w * 0.99, 0.842, 0.858, 0.2, 0.262, m, r=0.005, color=c)


def chair_stack(k, t):
    """Two chairs over: one stands on the other upside down, seat on seat."""
    chair(k, t)
    with k.at(0.012, 0.934, -0.02, 3, 180):
        chair(k, dict(tone=(t["tone"] + 2) % 4))


def cushion(k, t):
    """A flat velvet cushion on a chair's seat."""
    k.cushion(-0.185, 0.185, 0.0, 0.042, -0.175, 0.135, t["colour"], r=0.018, seg=1 if k.low else 2, puff=0.012)


# Who stands on the nave's consoles, by number (tools/church_plan.py): three a side, the niches, the choir's arch.
WHO = ["bishop", "monk", "joseph", "martyr", "hermit", "roses", "baptist", "patron", "mary", "christ"]


def saint(k, t):
    """A pale statue on a moulded console."""
    who = WHO[t["who"]]
    tall = 1.28 if t["who"] in (6, 7) else 1.12
    corbel(k, 0.5, 0.34, "statue")
    k.box(-0.2, 0.2, 0, 0.045, -0.36, -0.012, "statue", r=0.01)
    figure(k, who, tall, z=-0.19, y=0.045)


def bracket(k, t=None):
    """A brass arm with two candles that are lamps: each a warm bulb over its pan."""
    k.box(-0.035, 0.035, -0.12, 0.12, -0.012, 0, "brass", r=0.005)
    if not k.low:
        for y in (-0.12, 0.12):
            k.ball(0.022, "brass", 0, y, -0.01, 8, 5)
    for s in (-1, 1):
        k.sweep(curve([(0, -0.04, -0.012), (s * 0.05, -0.075, -0.07), (s * 0.12, -0.05, -0.12), (s * 0.135, 0.02, -0.13)], 2 if k.low else 5), 0.0075, "brass", sides=6)
        k.lathe([(0, 0), (0.012, 0.0), (0.034, 0.012), (0.034, 0.017), (0.012, 0.012), (0.012, 0.028), (0, 0.028)], "brass", 10, s * 0.135, -0.13, 0.015, hard=0.8)
        k.lathe([(0.011, 0), (0.011, 0.095), (0, 0.097)], "ceramic", 8, s * 0.135, -0.13, 0.043)
        k.lathe([(0, 0), (0.0085, 0.004), (0.0125, 0.02), (0.008, 0.04), (0, 0.056)], "bulb", 7, s * 0.135, -0.13, 0.139, hard=2)
        k.lamp("bracket", s * 0.135, 0.165, -0.13)


def station(k, t):
    """One of the way of the cross's fourteen reliefs, in a dark frame with a small cross on top."""
    w, h, m = 0.29, 0.385, "oak_church"
    art(k, f"station{t['number']}", -w, w, -h, h, -0.02, 3, 4)
    f = 0.055
    for box in ((-w - f, -w, -h - f, h + f), (w, w + f, -h - f, h + f), (-w, w, -h - f, -h), (-w, w, h, h + f)):
        k.box(*box, -0.05, 0, m, r=0.008, skip="+z")
    if not k.low:
        for box in ((-w - 0.004, -w + 0.01, -h, h), (w - 0.01, w + 0.004, -h, h), (-w, w, -h - 0.004, -h + 0.01), (-w, w, h - 0.01, h + 0.004)):
            k.box(*box, -0.041, -0.015, "gilt", r=0.004, skip="+z")
    moulded(k, -w - f, w + f, h + f, -0.045, m, [(0.022, 0.012), (0.016, 0.026)])
    k.box(-w - f, w + f, -h - f - 0.03, -h - f, -0.06, 0, m, r=0.01, skip="+z")
    k.box(-0.012, 0.012, h + f + 0.03, h + f + 0.2, -0.04, -0.018, m, r=0.004)
    k.box(-0.052, 0.052, h + f + 0.12, h + f + 0.144, -0.04, -0.018, m, r=0.004)


def crucifix(k, t):
    """The large cross on the nave's wall."""
    m = "oak_church"
    k.box(-0.055, 0.055, -0.85, 0.95, -0.085, -0.03, m, r=0.008)
    k.box(-0.56, 0.56, 0.44, 0.55, -0.0855, -0.0295, m, r=0.008)
    for x, y in ((0, 0.95), (-0.56, 0.495), (0.56, 0.495)):
        for a in ((0, 0.052), (-0.05, 0), (0.05, 0)) if x == 0 else ((math.copysign(0.052, x), 0), (0, 0.05), (0, -0.05)):
            with k.at(x + a[0], y + a[1], -0.03, 0, -90):
                k.lathe([(0, 0), (0.042, 0), (0.042, 0.03), (0.026, 0.045), (0, 0.05)], "gilt", 10, hard=0.8)
    k.box(-0.09, 0.09, -0.85, -0.79, -0.12, 0, m, r=0.01)
    figure(k, "corpus", 1.12, {n: ("statue", "#d9c3a4") for n in PARTS} | {"hair": ("statue", "#6d4c33"), "white": ("statue", "#e6e0d2")}, z=-0.115, y=-0.45)


def stoup(k, t=None):
    """A holy water basin on the wall."""
    k.lathe([(0, -0.2), (0.05, -0.19), (0.075, -0.13), (0.15, -0.05), (0.19, -0.03), (0.19, 0.0), (0.16, 0.0), (0.13, -0.045), (0, -0.05)], "marble_white", 16, part=(0.5, 1.0), hard=0.8)
    k.lathe([(0.135, -0.03), (0, -0.03)], "screen", 12, part=(0.5, 1.0))
    k.box(-0.13, 0.13, 0.0, 0.24, -0.02, 0, "marble_white", r=0.008, skip="+z")
    k.box(-0.01, 0.01, 0.07, 0.19, -0.032, -0.018, "brass", r=0.003)
    k.box(-0.036, 0.036, 0.125, 0.145, -0.032, -0.018, "brass", r=0.003)


def font(k, t=None):
    """The baptismal font: an eight-sided bluestone cup under a copper lid with a cross."""
    def eight(r, y0, y1, r1=None, mat="bluestone"):
        o0, o1 = (np.array([(q * math.cos(math.radians(22.5 + 45 * i)), q * math.sin(math.radians(22.5 + 45 * i))) for i in range(8)]) for q in (r, r1 or r))
        for i in range(8):
            j = (i + 1) % 8
            n = np.array([o0[i][0] + o0[j][0], (r - (r1 or r)) / max(y1 - y0, 1e-3) * r * 1.8, o0[i][1] + o0[j][1]])
            k.add([(*[o0[i][0], y0, o0[i][1]],), (o0[j][0], y0, o0[j][1]), (o1[j][0], y1, o1[j][1]), (o1[i][0], y1, o1[i][1])], [n] * 4, [(0, y0), (0.3, y0), (0.3, y1), (0, y1)], [(0, 1, 2), (0, 2, 3)], mat)
        k.add([(p[0], y1, p[1]) for p in o1], [(0, 1, 0)] * 8, o1, [(0, i, i + 1) for i in range(1, 7)], mat)
    k.slab([(0.52 * math.cos(math.radians(22.5 + 45 * i)), 0.52 * math.sin(math.radians(22.5 + 45 * i))) for i in range(8)], 0, 0.1, "bluestone", r=0.01, under=False)
    for a in ((0.32, 0.1, 0.18), (0.32, 0.18, 0.24, 0.2), (0.17, 0.24, 0.56), (0.17, 0.56, 0.72, 0.4), (0.4, 0.72, 0.9), (0.42, 0.9, 0.95)):
        eight(*a)
    k.lathe([(0.4, 0.95), (0.4, 0.98), (0.37, 1.0), (0.3, 1.11), (0.16, 1.2), (0.06, 1.23), (0.05, 1.27), (0, 1.28)], "copper", 20, hard=0.7)
    k.box(-0.009, 0.009, 1.27, 1.42, -0.009, 0.009, "brass", r=0.002)
    k.box(-0.042, 0.042, 1.35, 1.368, -0.009, 0.009, "brass", r=0.002)


def table_leaflets(k, t=None):
    """A table under the patron saint: papers, a book to write in, a vase, a tray of small candles."""
    m = "oak_church"
    k.box(-0.6, 0.6, 0.74, 0.775, -0.3, 0.3, m, r=0.006)
    k.box(-0.54, 0.54, 0.64, 0.74, -0.25, 0.25, m, r=0.004)
    for x in (-0.53, 0.53):
        for z in (-0.23, 0.23):
            turned(k, x, z, 0, 0.66, 0.04, m)
    k.box(-0.6, 0.6, 0.776, 0.779, -0.2, 0.3, "lace", r=0)
    for i, (x, z, a) in enumerate(((0.42, -0.1, 4), (0.22, -0.12, -6), (0.42, 0.13, -3))):
        with k.at(x, 0.779, z, a):
            k.box(-0.074, 0.074, 0, 0.018, -0.105, 0.105, "paper", r=0)
            art(k, "leaflet", -0.072, 0.072, -0.103, 0.103, 0.0195, 1, 1, flat=True)
    with k.at(-0.12, 0.779, -0.06, 3):
        k.box(-0.16, 0.16, 0, 0.02, -0.11, 0.11, "wine", r=0.004)
        for s in (-1, 1):
            art(k, "page", *sorted((s * 0.002, s * 0.15)), 0.1, -0.1, 0.026, 1, 1, flat=True)
        k.sweep([(0.06, 0.03, 0.02), (0.13, 0.034, 0.08)], 0.004, "plastic_black", sides=5)
    flowers(k, -0.44, 0.779, 0.08, 0.8, 5)


# ---------------------------------------------------------------- the loft
def organ(k, t=None):
    """The organ: a panelled foot with the keys at its south side, over it a tall round tower of pipes between two flat fields and
    two lower towers, crowns and carved leaves in gold."""
    m, W, D = "oak_red", 1.3, 0.7
    panelled(k, -W, W, 0, 1.95, -D, m, 5, 2, 0.075, splits=[0.62])
    for s in (-1, 1):
        with k.at(s * W, 0, 0, 90 * s):
            panelled(k, *((0.0, D) if s < 0 else (-D, 0.0)), 0, 1.95, 0, m, 1, 2, 0.075, splits=[0.62])
    k.box(-W, W, 0, 5.0, -0.06, 0, m, r=0, skip="-y")
    moulded(k, -W, W, 1.95, -D, m, [(0.03, 0.015), (0.05, 0.045), (0.022, 0.06)], back=True)
    y0 = 2.07
    k.box(-W, W, y0 - 0.02, y0 + 0.02, -D, 0, m, r=0)
    towers = ((0.0, 0.36, 4.62), (-1.0, 0.27, 3.95), (1.0, 0.27, 3.95))
    for x, r, top in towers:
        # its foot: a carved bowl that hangs before the case
        k.lathe([(0.02, -0.3), (0.05, -0.29), (r * 0.5, -0.16), (r * 0.95, -0.04), (r * 1.1, 0.0), (r * 1.1, 0.05), (0, 0.05)], m, 14, x, -D + 0.08, y0 + 0.02, part=(0.5, 1.0), hard=0.7)
        n = 5 if r < 0.3 else 7
        for i in range(n):
            a = math.pi + math.pi * (i + 0.5) / n
            px, pz = x + r * 0.86 * math.cos(a), -D + 0.08 + r * 0.86 * math.sin(a)
            pipe(k, px, y0 + 0.07, pz, top - 0.42 - y0 + 0.12 * abs(i - (n - 1) / 2) * -0.6, r * 0.86 * math.sin(math.pi / n / 2) * 1.86)
        # its crown
        rr = r * 1.12
        k.lathe([(0, 0), (rr * 0.97, 0), (rr, 0.03), (rr, 0.12), (rr * 1.1, 0.16), (rr * 1.2, 0.2), (rr * 1.2, 0.235), (rr * 0.8, 0.27), (0, 0.29)], m, 16, x, -D + 0.08, top - 0.3, part=(0.46, 1.04), hard=0.7)
        k.box(x - rr * 1.15, x + rr * 1.15, top - 0.3, top - 0.03, -D + 0.08, 0, m, r=0.006)
        k.lathe([(0, 0), (0.05, 0), (0.03, 0.04), (0.075, 0.1), (0.085, 0.16), (0.05, 0.22), (0.02, 0.25), (0.035, 0.29), (0, 0.36)], "gilt", 12, x, -D + 0.12, top - 0.04, hard=0.8)
        if not k.low:
            for i in range(9 if r > 0.3 else 7):                             # leaves that hang between the pipes' mouths and the crown
                a = math.pi + math.pi * (i + 0.5) / (9 if r > 0.3 else 7)
                k.ball(0.036, "gilt", x + r * 1.02 * math.cos(a), top - 0.34 - 0.028 * (i % 2), -D + 0.08 + r * 1.02 * math.sin(a), 6, 4, squash=1.5)
    for s in (-1, 1):                                                       # the flat fields between the towers
        a, b = sorted((s * 0.4, s * 0.72))
        n = 7
        for i in range(n):
            x = a + (b - a) * (i + 0.5) / n
            f = i if s > 0 else n - 1 - i
            pipe(k, x, y0 + 0.05 + 0.035 * f, -D + 0.05, 1.62 - 0.12 * f, (b - a) / n * 0.47)
        k.box(a - 0.02, b + 0.02, 3.92, 4.06, -D, 0, m, r=0.006)
        moulded(k, a - 0.02, b + 0.02, 4.06, -D + 0.02, m, [(0.03, 0.02), (0.025, 0.04)], ends=False)
        scroll(k, s * 0.56, 4.24, -D + 0.05, 0.13, "gilt", s)
        for e in (a - 0.035, b + 0.0):
            k.box(e, e + 0.035, y0, 3.95, -D - 0.012, -D + 0.1, m, r=0.005)
        if not k.low:
            for i in range(5):
                scroll(k, a + (b - a) * (i + 0.5) / 5, 3.84 - 0.02 * (i % 2), -D + 0.02, 0.042, "gilt", (-1) ** i, (0.009, 0.007), 1.1)
        k.box(*sorted((s * 1.26, s * W)), y0, 3.7, -D + 0.06, 0, m, r=0.006)
    k.box(-W, W, y0, 3.9, -0.4, -0.38, "stage_black", r=0)                   # the dark behind the pipes
    # the keys, at the side where one sits looking along the front: two rows and the pedals, the stops beside them
    with k.at(-W, 0, -0.38, 90):
        k.box(-0.34, 0.34, 0.72, 0.78, -0.34, 0, m, r=0.006)
        for i in range(2):
            y, z = 0.79 + 0.075 * i, -0.3 + 0.11 * i
            k.box(-0.28, 0.28, y - 0.012, y, z, z + 0.13, "ceramic", r=0.002, color="#d9d2c0")
            if not k.low:
                for j in range(24):
                    if j % 7 not in (2, 6):
                        x = -0.27 + 0.54 * (j + 0.95) / 24
                        k.box(x - 0.006, x + 0.006, y, y + 0.009, z + 0.045, z + 0.13, "stage_black", r=0.001, skip="-y")
        k.box(-0.3, 0.3, 1.0, 1.3, -0.1, 0, m, r=0.006)
        art(k, "page", -0.15, 0.15, 1.05, 1.25, -0.104, 1, 1)
        for s in (-1, 1):
            for i in range(4):
                with k.at(s * 0.345, 0.86 + 0.09 * i, -0.02, 0, -90):
                    k.lathe([(0.008, 0), (0.008, 0.03), (0.017, 0.034), (0.017, 0.044), (0, 0.048)], "ceramic", 7)
        for j in range(5 if k.low else 13):
            x = -0.36 + 0.72 * j / (4 if k.low else 12)
            k.box(x - 0.012, x + 0.012, 0.05, 0.075, -0.62, -0.02, "oak_pale", r=0.003)
        k.box(-0.42, 0.42, 0.0, 0.045, -0.64, 0, m, r=0.004)
    k.lamp("console", -W - 0.25, 1.42, -0.38, (0, -1, 0))
    k.sweep(curve([(-W, 1.32, -0.38), (-W - 0.12, 1.46, -0.38), (-W - 0.24, 1.45, -0.38)], 3), 0.006, "brass", sides=5)
    k.lathe([(0, 0.02), (0.04, -0.012), (0.045, -0.012), (0.012, 0.03)], "brass", 9, -W - 0.25, -0.38, 1.43)


def pipe(k, x, y, z, h, r):
    """An organ pipe on its foot, its gilded mouth a hand above it."""
    foot = min(0.24, h * 0.18)
    k.lathe([(r * 0.3, 0), (r, foot), (r, h), (r * 0.9, h), (r * 0.9, h - 0.05)], "pipe", 9, x, z, y, hard=0.3)
    mouth = foot + 0.012
    w = r * 0.62
    k.add([(x - w, y + mouth, z - r * 1.0), (x + w, y + mouth, z - r * 1.0), (x + w * 0.9, y + mouth + r * 0.9, z - r * 0.96), (x, y + mouth + r * 2.6, z - r * 1.015), (x - w * 0.9, y + mouth + r * 0.9, z - r * 0.96)],
          [(0, 0.1, -1)] * 5, [(0, 0), (0.02, 0), (0.02, 0.03), (0.01, 0.06), (0, 0.03)], [(0, 1, 2), (0, 2, 3), (0, 3, 4)], "gilt")
    if not k.low:
        k.box(x - w, x + w, y + mouth - 0.004, y + mouth + r * 0.22, z - r * 1.01, z - r * 0.9, "stage_black", r=0)


def organ_bench(k, t=None):
    m = "oak_red"
    k.box(-0.36, 0.36, 0.51, 0.55, -0.14, 0.14, m, r=0.008)
    for s in (-1, 1):
        k.box(*sorted((s * 0.27, s * 0.32)), 0, 0.51, -0.12, 0.12, m, r=0.006)
    k.box(-0.27, 0.27, 0.16, 0.2, -0.015, 0.015, m, r=0.004)


# ---------------------------------------------------------------- the pulpit, drawn in the plan's axes (x is u, z is n)
def pulpit(k):
    p, m = plan.PULPIT, "oak_church"
    u, n, r, f, rim = p["u"], p["n"], p["r"], p["floor"], p["rim"]

    def side(i, rr):
        a = math.radians(45 * i)
        return np.array([u + rr * math.cos(a), 0, n + rr * math.sin(a)])

    def face(i, rr):
        """A kit's place on side `i` of the eight: its middle, turned to look out."""
        a, b = side(i, rr), side(i + 1, rr)
        mid = (a + b) / 2
        way = math.degrees(math.atan2(mid[0] - u, -(mid[2] - n)))
        return mid, way, float(np.linalg.norm(b - a))
    # the foot: a turned post out of a moulded base, opening like a cup under the tub
    k.lathe([(0, 0), (0.3, 0), (0.3, 0.09), (0.24, 0.13), (0.16, 0.19), (0.13, 0.3), (0.17, 0.46), (0.12, 0.62), (0.105, 0.86), (0.15, 0.92), (0.15, 0.97), (0.12, 1.02), (0.2, 1.16), (0.4, 1.32), (r * 0.94, 1.42), (r * 0.98, f - plan.FL - 0.24)],
            m, 20, u, n, plan.FL, hard=0.62)
    k.slab([side(i, r + 0.03)[[0, 2]] for i in range(8)], f - 0.25, f - 0.18, m, r=0.012)
    k.slab([side(i, r + 0.055)[[0, 2]] for i in range(8)], f - 0.18, f - 0.13, m, r=0.012)
    k.slab([side(i, r)[[0, 2]] for i in range(8)], f - 0.13, f, m, r=0.004)
    for i in range(8):
        if i in plan.PULPIT_OPEN:
            continue
        mid, way, w = face(i, r)
        with k.at(mid[0], f, mid[2], way):
            h = rim - f
            k.box(-w / 2, w / 2, 0, h - 0.05, 0.0, 0.035, m, r=0)                                 # the tub's side
            panelled(k, -w / 2 + 0.02, w / 2 - 0.02, 0.0, h - 0.05, -0.018, m, 1, 1, 0.055)
            with k.at(0, h * 0.47, -0.012, 0, -90):                                               # an oval field with a carved head
                k.lathe([(0.125, 0), (0.15, 0.006), (0.155, 0.018), (0.142, 0.026), (0.128, 0.014), (0, 0.012)], m, 20, hard=0.8)
            if not k.low:
                figure(k, "cherub", 0.9, DARK, y=h * 0.47, z=-0.022, few=True)
                for s in (-1, 1):
                    scroll(k, s * 0.1, h * 0.8, -0.022, 0.05, m, s, (0.01, 0.007))
                    scroll(k, s * 0.1, h * 0.13, -0.022, 0.05, m, -s, (0.01, 0.007))
        c = side(i, r + 0.012)
        k.sweep([(c[0], f - 0.12, c[2]), (c[0], rim - 0.05, c[2])], 0.026, m, sides=8)
        c = side(i + 1, r + 0.012)
        if (i + 1) % 8 in plan.PULPIT_OPEN:
            k.sweep([(c[0], f - 0.12, c[2]), (c[0], rim - 0.05, c[2])], 0.026, m, sides=8)
        a, b = side(i, r + 0.02), side(i + 1, r + 0.02)
        a[1] = b[1] = rim - 0.03
        k.sweep([a, b], (0.028, 0.06), m, "rect", worn=0.012)
        a[1] = b[1] = rim - 0.07
        k.sweep([a, b], (0.014, 0.036), m, "rect", worn=0.006)
    mid, way, w = face(2, r)                                                                      # a book rest over the nave, with a cloth
    mid0, way0, _ = face(1, r)
    with k.at((mid[0] + mid0[0]) / 2, rim, (mid[2] + mid0[2]) / 2, (way + way0) / 2):
        with k.at(0, 0.075, 0.03, 0, -24):
            k.box(-0.24, 0.24, -0.012, 0.012, -0.17, 0.17, m, r=0.005)
            k.box(-0.245, 0.245, 0.012, 0.016, -0.175, 0.175, "wine", r=0)
            art(k, "page", -0.16, -0.002, 0.11, -0.11, 0.032, 1, 1, flat=True)
            art(k, "page", 0.002, 0.16, 0.11, -0.11, 0.032, 1, 1, flat=True)
            k.box(-0.165, 0.165, 0.016, 0.031, -0.115, 0.115, "paper", r=0.003)
        k.sheet(lambda s, t: (-0.245 + 0.49 * s, 0.005 - 0.34 * t, -0.155 - 0.012 * math.sin(s * 12) * t - 0.02 * t), 12, 3, "wine", out=(0, 0, 1))
        k.box(-0.245, 0.245, -0.365, -0.335, -0.185, -0.176, "gilt", r=0.002)
    # the back board, up from the tub's east side to the sounding board
    top = f + 2.18
    with k.at(u + r * 0.9, f, n, -90):
        panelled(k, -0.3, 0.3, 0.0, 2.1, 0.0, m, 1, 1, 0.06)
        k.box(-0.3, 0.3, 0, 2.1, 0.028, 0.06, m, r=0.004)
        with k.at(0, 1.45, -0.02, 0):
            for s in (-1, 1):                                                                     # carved cloth, held up at the corners
                k.sheet(lambda a, b, s=s: (s * (0.02 + 0.2 * a), 0.3 - 0.16 * math.sin(a * math.pi * 0.5) * (1 - b) - (0.12 + 0.32 * a) * b, -0.012 - 0.02 * math.sin(b * 9 + a * 5) ** 2), 6, 8, m, out=(0, 0, 2))
            figure(k, "cherub", 1.0, DARK, y=0.32, z=-0.03, few=True)
    # the sounding board over it, a gilded dove under it, hung from the vault on three irons
    for rr, a, b in ((0.86, 0, 0.05), (0.92, 0.05, 0.1), (0.84, 0.1, 0.19), (0.9, 0.19, 0.24)):
        k.slab([side(i, rr)[[0, 2]] for i in range(8)], top + a, top + b, m, r=0.012)
    k.slab([side(i, 0.6)[[0, 2]] for i in range(8)], top - 0.02, top, "oak_red", r=0.008)
    for i in range(6 if k.low else 16):
        a = i * math.pi * 2 / (6 if k.low else 16)
        k.sweep([(u + 0.12 * math.cos(a), top - 0.03, n + 0.12 * math.sin(a)), (u + (0.4 + 0.07 * (i % 2)) * math.cos(a), top - 0.026, n + (0.4 + 0.07 * (i % 2)) * math.sin(a))], (0.004, 0.014), "gilt", "rect", scale=[1, 0.2])
    figure(k, "dove", 1.0, x=u, y=top - 0.1, z=n, turn=0)
    for i in range(8):
        c = side(i, 0.8)
        k.lathe([(0, 0), (0.04, 0), (0.025, 0.03), (0.05, 0.08), (0.02, 0.14), (0, 0.18)], m, 8, c[0], c[2], top + 0.24)
        a, b = side(i, 0.74), np.array([u, top + 0.72, n])
        a[1] = top + 0.24
        k.sweep(curve([a, a * 0.72 + b * 0.28 + (0, 0.1, 0), b], 4), (0.026, 0.02), m, "rect")
    k.lathe([(0, 0), (0.1, 0), (0.06, 0.06), (0.1, 0.13), (0.03, 0.2), (0, 0.24)], "gilt", 12, u, n, top + 0.68, hard=0.8)
    for i in range(3):
        a = i * 2.09 + 0.5
        hi = np.array([u + 0.75 * math.cos(a), 0, n + 0.55 * math.sin(a)])
        hi[2] = max(hi[2], -4.6)
        k.sweep([(u + 0.5 * math.cos(a), top + 0.24, n + 0.5 * math.sin(a)), (hi[0], plan.ceiling(hi[0], hi[2]) - 0.02, hi[2])], 0.008, "iron", sides=5)
    # its stairs up along the transept's west wall
    rise, going = (f - plan.FL) / p["steps"], (p["n0"] - p["n1"]) / p["steps"]
    w0, w1 = p["w0"], p["w1"] - 0.06
    for i in range(p["steps"]):
        lo, y = p["n1"] + going * i, plan.FL + rise * (i + 1)
        k.box(w0, w1, y - 0.035, y, lo - 0.02, lo + going + (0.1 if i == p["steps"] - 1 else 0), m, r=0.006)
        k.box(w0, w1, y - rise, y - 0.035, lo + 0.012, lo + 0.03, m, r=0)
    foot, head_ = (p["n1"] - 0.02, plan.FL), (p["n0"], f)
    slope = (f - plan.FL) / (p["n0"] - p["n1"])
    line = lambda z, up: (w1 + 0.03, plan.FL + (z - p["n1"]) * slope + up, z)
    k.sweep([line(foot[0], 0.06), line(head_[0], 0.06)], (0.15, 0.022), m, "rect", worn=0.006)        # the string
    k.sweep([line(foot[0], 0.98), line(head_[0], 0.98)], (0.026, 0.034), m, "rect", worn=0.012)       # the hand rail
    for i in range(p["steps"] * 2 - 1):
        z = p["n1"] + going * (i + 0.75) / 2
        turned(k, w1 + 0.03, z, line(z, 0.17)[1], line(z, 0.96)[1], 0.026, m, 7)
    k.box(w1 - 0.02, w1 + 0.08, plan.FL, plan.FL + 1.16, p["n1"] - 0.07, p["n1"] + 0.03, m, r=0.01)
    k.lathe([(0.05, 0), (0.03, 0.02), (0.065, 0.08), (0.05, 0.14), (0, 0.17)], m, 12, w1 + 0.03, p["n1"] - 0.02, plan.FL + 1.16, hard=0.9)


# ---------------------------------------------------------------- the transept
def confessional(k, t=None):
    """Three parts in pale oak: the priest's in the middle behind a half door and a curtain, an open kneeling place on each side."""
    m, D, H = "oak_light", 0.82, 2.18
    k.box(-1.45, 1.45, 0, 0.14, -0.95, 0, m, r=0.01, skip="+z")
    k.box(-1.42, 1.42, 0.14, H, -0.04, 0, m, r=0, skip="+z")
    for x in (-1.38, -0.44, 0.44, 1.38):
        k.box(x - 0.055, x + 0.055, 0.14, H, -D, 0, m, r=0.008, skip="+z")
        k.box(x - 0.07, x + 0.07, 0.14, 0.34, -D - 0.02, -D + 0.1, m, r=0.008)
        k.box(x - 0.038, x + 0.038, 0.42, H - 0.22, -D - 0.014, -D, m, r=0.006, skip="+z")
        k.box(x - 0.068, x + 0.068, H - 0.16, H - 0.06, -D - 0.022, -D + 0.1, m, r=0.01)
        if not k.low:
            for y in np.linspace(0.6, H - 0.36, 5):
                k.ball(0.024, m, x, y, -D - 0.016, 7, 5, squash=1.7)
            scroll(k, x, H - 0.24, -D - 0.018, 0.04, m, 1, (0.01, 0.008))
    k.box(-1.44, 1.44, H, H + 0.1, -D - 0.01, 0, m, r=0.006, skip="+z")
    moulded(k, -1.44, 1.44, H + 0.1, -D - 0.01, m, [(0.03, 0.02), (0.05, 0.055), (0.022, 0.075)])
    k.box(-1.42, 1.42, H - 0.02, H, -D, 0, m, r=0)
    # the round pediment over the middle with a winged head, scrolls beside it
    y = H + 0.2
    pts = arch_line(0.56, y, y + 0.34, 14, 0, -D - 0.02)
    k.sweep(pts, (0.05, 0.034), m, "rect", up=(0, 0, 1), worn=0.012)
    k.add([(q[0], q[1], -D + 0.03) for q in pts], [(0, 0, -1)] * len(pts), [(q[0], q[1]) for q in pts], [(0, i, i + 1) for i in range(1, len(pts) - 1)], m)
    k.add([(q[0], q[1], -D + 0.05) for q in pts], [(0, 0.3, 1)] * len(pts), [(q[0], q[1]) for q in pts], [(0, i, i + 1) for i in range(1, len(pts) - 1)], m)
    figure(k, "cherub", 1.25, {n: (m, None) for n in PARTS}, y=y + 0.15, z=-D + 0.005)
    k.box(-0.012, 0.012, y + 0.36, y + 0.6, -D - 0.03, -D - 0.006, m, r=0.004)
    k.box(-0.06, 0.06, y + 0.49, y + 0.514, -D - 0.03, -D - 0.006, m, r=0.004)
    for s in (-1, 1):
        scroll(k, s * 0.76, y + 0.09, -D - 0.005, 0.13, m, s, (0.026, 0.016))
        k.lathe([(0, 0), (0.06, 0), (0.035, 0.04), (0.075, 0.11), (0.03, 0.19), (0.04, 0.22), (0, 0.27)], m, 12, s * 1.36, -D + 0.06, y - 0.0, hard=0.8)
        # the side: arched, a kneeler, a lattice to the priest
        a, b = sorted((s * 0.495, s * 1.325))
        mid = (a + b) / 2
        arch = arch_line((b - a) / 2, 1.72, 2.02, 10, mid, -D + 0.05)
        k.sweep(arch, (0.03, 0.03), m, "rect", up=(0, 0, 1))
        top = [(q[0], H, -D + 0.05) for q in arch]
        P = [p for q, w in zip(arch, top) for p in (q, w)]
        k.add(P, [(0, 0, -1)] * len(P), [(q[0], q[1]) for q in P], [f for i in range(len(arch) - 1) for f in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], m)
        k.box(a, b, 0.24, 0.29, -0.5, -0.22, m, r=0.006)
        k.cushion(a + 0.05, b - 0.05, 0.29, 0.335, -0.49, -0.24, "purple", r=0.018)
        k.box(*sorted((s * 0.5, s * 0.52)), 1.0, 1.04, -0.6, -0.08, m, r=0.004)
        k.box(a, b, 0.96, 1.0, -0.2, -0.04, m, r=0.005)
        curtain(k, *sorted((s * 1.3, s * 1.12)), 0.3, 1.9, -D + 0.1, "purple", 2)
        k.sweep([(a, 1.92, -D + 0.1), (b, 1.92, -D + 0.1)], 0.008, "brass", sides=5)
        with k.at(s * 0.44, 1.36, -0.36, 90 * s):
            for i in range(-3, 4):
                k.box(i * 0.034 - 0.005, i * 0.034 + 0.005, -0.12, 0.12, -0.07, -0.056, "oak_church", r=0.001)
                k.box(-0.12, 0.12, i * 0.034 - 0.005, i * 0.034 + 0.005, -0.0705, -0.0565, "oak_church", r=0.001)
        # a figure beside the middle
        figure(k, ("mourner", "john")[s > 0], 0.86, {n: (m, None) for n in PARTS}, x=s * 0.44, y=0.94, z=-D - 0.075)
        k.box(*sorted((s * 0.35, s * 0.53)), 0.86, 0.94, -D - 0.16, -D, m, r=0.012)
    panelled(k, -0.385, 0.385, 0.16, 0.98, -D + 0.03, m, 1, 1, 0.075)                          # the priest's half door
    k.box(-0.385, 0.385, 0.98, 1.02, -D + 0.0, -D + 0.075, m, r=0.008)
    curtain(k, -0.38, 0.38, 1.0, 2.02, -D + 0.11, "purple", 6)
    k.sweep([(-0.385, 2.03, -D + 0.11), (0.385, 2.03, -D + 0.11)], 0.009, "brass", sides=5)
    k.box(-0.385, 0.385, 2.0, H, -D + 0.02, -D + 0.05, m, r=0.004)


def side_altar(k, t):
    """A side altar: a white table with brown fields and a round cross, two steps with candles, over it a statue in a painted niche
    between two pillars."""
    mary = t["side"] > 0
    w, b = "altar_white", "altar_brown"
    k.box(-0.92, 0.92, 0, 0.92, -0.56, 0, w, r=0.006, skip="+z -y")
    k.box(-0.98, 0.98, 0, 0.09, -0.61, 0, w, r=0.01, skip="+z -y")
    for x0, x1 in ((-0.84, -0.34), (0.34, 0.84)):
        k.box(x0, x1, 0.18, 0.8, -0.568, -0.55, b, r=0.004, skip="+z")
        if not k.low:
            for q in ((x0, x1, 0.18, 0.2), (x0, x1, 0.78, 0.8), (x0, x0 + 0.02, 0.18, 0.8), (x1 - 0.02, x1, 0.18, 0.8)):
                k.box(*q, -0.576, -0.56, "gilt", r=0.004, skip="+z")
            with k.at((x0 + x1) / 2, 0.49, -0.568, 0, -90):
                k.lathe([(0.1, 0), (0.125, 0.006), (0.12, 0.014), (0.1, 0.01)], "gilt", 18, hard=0.9)
    with k.at(0, 0.49, -0.566, 0, -90):
        k.lathe([(0.24, 0), (0.27, 0.01), (0.265, 0.024), (0.235, 0.02), (0.235, 0.012)], "gilt", 24, hard=0.9)
    art(k, "medallion", -0.235, 0.235, 0.255, 0.725, -0.575, 2, 2)
    k.box(-1.0, 1.0, 0.92, 1.0, -0.62, 0, "marble_white", r=0.012, skip="+z")
    k.box(-0.96, 0.96, 1.0, 1.004, -0.61, -0.16, "lace", r=0)
    lace(k, -0.96, 0.96, 1.002, 0.16, -0.626)
    y = 1.0
    k.box(-0.95, 0.95, y, y + 0.2, -0.2, 0, w, r=0.006, skip="+z")                              # the step behind, small angels on it
    for i in range(4):
        x = -0.72 + 0.48 * i
        art(k, "angel", x - 0.08, x + 0.08, y + 0.02, y + 0.18, -0.204, 1, 1)
        k.box(x - 0.095, x + 0.095, y + 0.005, y + 0.195, -0.203, -0.19, "gilt", r=0.004, skip="+z")
    k.box(-0.97, 0.97, y + 0.2, y + 0.235, -0.23, 0, "marble_white", r=0.008, skip="+z")
    for s in (-1, 1):
        for i in range(2):
            candlestick(k, s * (0.62 + 0.24 * i), y + 0.235, -0.12, 0.34, 0.06, c=0.3)
    flowers(k, -0.34, y + 0.004, -0.36, 0.85, 3 + t["side"])
    flowers(k, 0.34, y + 0.004, -0.36, 0.85, 7 + t["side"])
    # the niche: a painted field under a round arch, two pillars, a straight cornice with a low gable
    y1, hw = 1.235, 0.44
    k.box(-0.82, 0.82, y1, 3.32, -0.06, 0, w, r=0.004, skip="+z")
    art(k, "blue" if mary else "red", -hw, hw, y1 + 0.24, 3.0, -0.066, 2, 5)
    line = arch_line(hw, 2.62, 3.0, 12, 0, -0.075, foot=y1 + 0.24)
    k.sweep(line, (0.02, 0.03), "gilt", "rect", up=(0, 0, 1))
    spandrel = arch_line(hw, 2.62, 3.0, 12, 0, -0.071)
    P = [p for q in spandrel for p in (q, (q[0], 3.04, -0.071))]
    k.add(P, [(0, 0, -1)] * len(P), [(q[0], q[1]) for q in P], [f for i in range(12) for f in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], w)
    for s in (-1, 1):
        k.box(*sorted((s * 0.55, s * 0.79)), y1, y1 + 0.16, -0.24, 0, w, r=0.01, skip="+z")
        k.lathe([(0.092, 0), (0.092, 0.03), (0.075, 0.05), (0.07, 0.07), (0.07, 0.9), (0.06, 1.64), (0.072, 1.66), (0.06, 1.68), (0.095, 1.76), (0.095, 1.8)], "marble_red" if not mary else "altar_grey", 14, s * 0.67, -0.13, y1 + 0.16, hard=0.7)
        if not k.low:
            for a in range(8):
                q = a * math.pi / 4
                k.ball(0.026, "gilt", s * 0.67 + 0.078 * math.cos(q), y1 + 1.86, -0.13 + 0.078 * math.sin(q), 6, 4, squash=1.6)
    k.box(-0.82, 0.82, 3.19, 3.3, -0.22, 0, w, r=0.006, skip="+z")
    top = moulded(k, -0.82, 0.82, 3.3, -0.22, w, [(0.03, 0.02), (0.045, 0.06), (0.02, 0.075)])
    for s in (-1, 1):
        k.sweep([(s * 0.9, top + 0.01, -0.14), (0, top + 0.34, -0.14)], (0.035, 0.12), w, "rect", worn=0.01)
    k.add([(-0.86, top, -0.18), (0.86, top, -0.18), (0, top + 0.31, -0.18)], [(0, 0, -1)] * 3, [(0, 0), (1.7, 0), (0.85, 0.31)], [(0, 1, 2)], w)
    k.box(-0.014, 0.014, top + 0.33, top + 0.62, -0.16, -0.13, "gilt", r=0.004)
    k.box(-0.075, 0.075, top + 0.48, top + 0.51, -0.16, -0.13, "gilt", r=0.004)
    with k.at(0, 1.6, -0.06):
        corbel(k, 0.44, 0.24, "gilt")
    figure(k, "mary" if mary else "patron", 1.18, DARK, y=1.6, z=-0.21)


def rail(k, t):
    """Half of the communion rail: fluted posts, between them openwork of vines with grapes, a broad rail with a white cloth."""
    m, L = "oak_red", t["long"] / 2
    k.box(-L, L, 0, 0.07, -0.1, 0.1, m, r=0.008)
    k.box(-L - 0.01, L + 0.01, 0.72, 0.775, -0.165, 0.165, m, r=0.014)
    k.box(-L, L, 0.665, 0.72, -0.08, 0.08, m, r=0.008)
    n = 4
    for i in range(n + 1):
        x = -L + 0.045 + (2 * L - 0.09) * i / n
        # On Low in two halves: its ends stand in the boards, where no light comes, so it needs corners between them.
        for lo, hi in ((0.07, 0.37), (0.37, 0.665)) if k.low else ((0.07, 0.665),):
            k.box(x - 0.045, x + 0.045, lo, hi, -0.055, 0.055, m, r=0.006)
        if not k.low:
            for q in (-0.022, 0, 0.022):
                for z in (-1, 1):
                    k.box(x + q - 0.006, x + q + 0.006, 0.14, 0.6, *sorted((z * 0.055, z * 0.063)), m, r=0.004, skip="-z" if z > 0 else "+z")
    for i in range(n):
        a, b = -L + 0.09 + (2 * L - 0.09) * i / n, -L + (2 * L - 0.09) * (i + 1) / n
        c, w = (a + b) / 2, (b - a) / 2
        k.box(a, b, 0.07, 0.115, -0.03, 0.03, m, r=0.004)
        if k.low:
            k.box(a, b, 0.2, 0.55, -0.012, 0.012, m)
            continue
        vine = curve([(a, 0.14, 0), (c - w * 0.4, 0.3, 0.01), (c + w * 0.45, 0.42, -0.01), (c, 0.55, 0.01), (c - w * 0.6, 0.6, 0), (a, 0.66, 0)], 6)
        k.sweep(vine, 0.011, m, sides=6)
        k.sweep(np.stack([2 * c - vine[:, 0], vine[:, 1], -vine[:, 2]], 1), 0.011, m, sides=6)
        for s in (-1, 1):
            scroll(k, c + s * w * 0.55, 0.22, 0, 0.075, m, s, (0.012, 0.012), 1.2)
            scroll(k, c + s * w * 0.5, 0.5, 0, 0.07, m, -s, (0.012, 0.012), 1.2)
            for q in range(5):                                                # leaves
                p = np.array([c + s * w * (0.2 + 0.16 * q), 0.2 + 0.085 * q, 0.0])
                k.ball(0.03, m, *p, 6, 4, squash=0.6)
        for r_ in range(4):                                                   # the grapes in the middle
            for q in range(4 - r_):
                k.ball(0.019, m, c + (q - (3 - r_) / 2) * 0.033, 0.42 - r_ * 0.03, 0.012 * (-1) ** q, 7, 5)
        k.box(c - w, c + w, 0.62, 0.665, -0.025, 0.025, m, r=0.004)
    k.box(-L + 0.02, L - 0.02, 0.775, 0.779, -0.15, 0.15, "lace", r=0)
    lace(k, -L + 0.02, L - 0.02, 0.777, 0.1, -0.17)


# The candle stand's three rows: where each small candle stands, in the stand's own axes (x, y, z).
CANDLES = [(round(-0.48 + 0.16 * i, 3), round(0.80 + 0.1 * r, 3), round(-0.14 + 0.15 * r, 3)) for r in range(3) for i in range(7)]


def candle_stand(k, t=None):
    """A wrought iron stand with three rows of small candles one may light (their flames are the game's), a box of new ones."""
    m = "iron"
    for x in (-0.54, 0.54):
        for z in (-0.2, 0.2):
            k.sweep(curve([(x * 1.05, 0, z * 1.25), (x, 0.06, z), (x, 0.5, z), (x, 0.74 + (0.2 if z > 0 else 0), z)], 3), 0.011, m, sides=6)
        k.sweep([(x, 0.3, -0.2), (x, 0.3, 0.2)], 0.008, m, sides=5)
        for s in (-1, 1):
            scroll(k, x - math.copysign(0.0, x), 0.52, s * 0.1, 0.06, m, s, (0.006, 0.006))
    k.box(-0.56, 0.56, 0.28, 0.3, -0.2, 0.2, m, r=0.003)
    for r in range(3):
        y, z = 0.80 + 0.1 * r, -0.14 + 0.15 * r
        k.box(-0.58, 0.58, y - 0.045, y - 0.03, z - 0.07, z + 0.07, m, r=0.003)
        for box in ((-0.58, 0.58, z - 0.07, z - 0.064), (-0.58, 0.58, z + 0.064, z + 0.07)):
            k.box(box[0], box[1], y - 0.03, y - 0.01, box[2], box[3], m, r=0.002)
    for x, y, z in CANDLES:
        k.lathe([(0, -0.03), (0.027, -0.03), (0.029, -0.008), (0.0255, -0.008), (0, -0.01)], "steel", 8, x, z, y)
        k.lathe([(0.0225, -0.01), (0.0225, 0.045), (0, 0.044)], "wax", 9, x, z, y)
        if not k.low:
            k.lathe([(0.0012, 0), (0.0012, 0.01), (0, 0.011)], "stage_black", 4, x, z, y + 0.043)
    k.box(-0.52, -0.2, 0.3, 0.42, -0.16, 0.1, "oak_church", r=0.006)
    for i in range(6 if k.low else 14):
        k.lathe([(0.021, 0), (0.021, 0.05), (0, 0.05)], "wax", 7, -0.48 + 0.045 * (i % 6), -0.1 + 0.05 * (i // 6), 0.39)
    k.box(0.3, 0.46, 0.3, 0.52, -0.1, 0.06, m, r=0.006)
    k.box(0.35, 0.41, 0.52, 0.524, -0.03, -0.02, "stage_black", r=0)


def kneeler(k, t=None):
    m = "oak_church"
    for s in (-1, 1):
        k.box(*sorted((s * 0.27, s * 0.3)), 0.06, 0.8, 0.14, 0.24, m, r=0.006)
        k.sweep(curve([(s * 0.285, 0.8, 0.2), (s * 0.285, 0.5, 0.12), (s * 0.285, 0.18, -0.1), (s * 0.285, 0.1, -0.26)], 3), (0.03, 0.014), m, "rect", up=(0, 1, 0))
        k.box(*sorted((s * 0.26, s * 0.31)), 0, 0.06, -0.3, 0.28, m, r=0.006)
    with k.at(0, 0.82, 0.16, 0, -16):
        k.box(-0.32, 0.32, -0.015, 0.015, -0.13, 0.13, m, r=0.006)
    k.box(-0.27, 0.27, 0.14, 0.17, -0.28, 0.0, m, r=0.006)
    k.cushion(-0.26, 0.26, 0.17, 0.215, -0.27, -0.02, "wine", r=0.018)
    k.box(-0.27, 0.27, 0.3, 0.72, 0.17, 0.19, m, r=0.004)


# ---------------------------------------------------------------- the choir
def lectern(k, t=None):
    m = "oak_church"
    k.box(-0.25, 0.25, 0, 0.05, -0.2, 0.2, m, r=0.01)
    k.lathe([(0.12, 0), (0.09, 0.05), (0.05, 0.1), (0.045, 0.5), (0.065, 0.56), (0.045, 0.62), (0.04, 0.95), (0.08, 1.02), (0, 1.03)], m, 14, y=0.05, hard=0.8)
    with k.at(0, 1.12, 0, 0, -28):
        k.box(-0.26, 0.26, -0.014, 0.014, -0.19, 0.19, m, r=0.006)
        k.box(-0.26, 0.26, 0.014, 0.04, 0.17, 0.19, m, r=0.004)
        k.box(-0.21, 0.21, 0.014, 0.05, -0.15, 0.15, "wine", r=0.005)
        for s in (-1, 1):
            k.cushion(*sorted((s * 0.002, s * 0.2)), 0.045, 0.07, -0.142, 0.142, "paper", r=0.012, seg=1)
            art(k, "page", *sorted((s * 0.012, s * 0.19)), 0.13, -0.13, 0.0715, 1, 1, flat=True)
        k.box(-0.004, 0.004, 0.07, 0.074, -0.15, 0.2, "wax_red", r=0, color="#a02018")


def ambo(k, t=None):
    """A small reading stand with a green front, a microphone on it."""
    m = "oak_church"
    for s in (-1, 1):
        k.box(*sorted((s * 0.25, s * 0.29)), 0, 1.0, -0.18, 0.2, m, r=0.006)
    k.box(-0.25, 0.25, 0.12, 0.98, -0.17, -0.15, m, r=0.004)
    k.sheet(lambda a, b: (-0.235 + 0.47 * a, 0.99 - 0.72 * b, -0.182 - 0.006 * math.sin(a * 21) * b), 8, 3, "green_cloth", out=(0, 0, 1))
    k.box(-0.014, 0.014, 0.45, 0.85, -0.196, -0.186, "gilt", r=0.003)
    k.box(-0.1, 0.1, 0.68, 0.708, -0.196, -0.186, "gilt", r=0.003)
    with k.at(0, 1.06, 0, 0, -20):
        k.box(-0.3, 0.3, -0.014, 0.014, -0.2, 0.2, m, r=0.006)
        k.box(-0.15, 0.15, 0.014, 0.03, -0.11, 0.11, "paper", r=0.003)
        art(k, "page", -0.145, 0.145, 0.105, -0.105, 0.0305, 1, 1, flat=True)
    k.sweep(curve([(0.22, 1.08, -0.1), (0.2, 1.24, -0.08), (0.1, 1.36, 0.02)], 4), 0.004, "black_metal", sides=5)
    k.ball(0.017, "black_metal", 0.095, 1.365, 0.026, 8, 6, squash=1.2)


def altar_table(k, t=None):
    """The altar towards the people: a white cloth with a lace edge, a green front with wheat and grapes."""
    m = "oak_church"
    k.box(-0.95, 0.95, 0.9, 0.955, -0.4, 0.4, m, r=0.006)
    for s in (-1, 1):
        k.box(*sorted((s * 0.72, s * 0.84)), 0, 0.9, -0.3, 0.3, m, r=0.008)
        k.box(*sorted((s * 0.68, s * 0.88)), 0, 0.07, -0.36, 0.36, m, r=0.01)
    k.box(-0.72, 0.72, 0.5, 0.62, -0.03, 0.03, m, r=0.006)
    art(k, "altar_front", -0.56, 0.56, 0.2, 0.86, -0.408, 4, 3)
    k.box(-0.56, 0.56, 0.2, 0.89, -0.406, -0.4, "green_cloth", r=0)
    k.box(-0.565, 0.565, 0.17, 0.2, -0.41, -0.402, "gilt", r=0.002)
    k.box(-0.955, 0.955, 0.955, 0.961, -0.405, 0.405, "lace", r=0.002)
    lace(k, -0.95, 0.95, 0.96, 0.2, -0.413)
    with k.at(turn=180):
        lace(k, -0.95, 0.95, 0.96, 0.2, -0.409)
    for s in (-1, 1):
        with k.at(s * 0.955, 0, 0, 90 * s):
            lace(k, -0.4, 0.4, 0.96, 0.32, 0.0 - 0.004)
        candlestick(k, s * 0.76, 0.961, 0.0, 0.16, 0.06, c=0.24)
    with k.at(0.32, 0.975, 0.14, 180, -14):
        k.box(-0.17, 0.17, 0, 0.012, -0.12, 0.12, m, r=0.004)
        k.box(-0.15, 0.15, 0.012, 0.034, -0.1, 0.1, "paper", r=0.004)
        art(k, "page", -0.145, 0.145, 0.095, -0.095, 0.0345, 1, 1, flat=True)
    flowers(k, -0.5, 0.961, -0.05, 0.75, 9)
    # the cup and its plate, under a white cloth
    k.lathe([(0, 0), (0.05, 0), (0.045, 0.012), (0.014, 0.03), (0.02, 0.07), (0.012, 0.09), (0.04, 0.12), (0.045, 0.17), (0.041, 0.17), (0, 0.13)], "gilt", 14, -0.02, 0.05, 0.961, hard=0.8)
    k.lathe([(0, 0), (0.05, 0.002), (0.075, 0.012), (0.072, 0.014), (0, 0.006)], "gilt", 16, -0.2, 0.08, 0.961)


def stalls(k, t):
    """Two choir stalls against the wall: carved ends, folding seats, a panelled back."""
    m, L = "oak_church", t["long"] / 2
    panelled(k, -L, L, 0.0, 1.75, -0.035, m, 2, 2, 0.07, splits=[0.98])
    k.box(-L, L, 0, 1.75, -0.008, 0, m, r=0, skip="+z")
    moulded(k, -L, L, 1.75, -0.04, m, [(0.03, 0.02), (0.05, 0.06), (0.022, 0.08)], ends=False)
    for x in (-L + 0.03, 0, L - 0.03):
        k.box(x - 0.03, x + 0.03, 0, 0.46, -0.52, -0.02, m, r=0.008)
        k.box(x - 0.026, x + 0.026, 0.46, 0.94, -0.3, -0.02, m, r=0.008)
        k.sweep(curve([(x, 0.95, -0.03), (x, 0.96, -0.24), (x, 0.95, -0.42), (x, 0.86, -0.5)], 4), (0.022, 0.045), m, "rect", worn=0.012)
        k.ball(0.05, m, x, 0.86, -0.5, 9, 7)
    for s in (-1, 1):
        a, b = sorted((s * 0.035, s * (L - 0.065)))
        k.box(a, b, 0.42, 0.455, -0.45, -0.04, m, r=0.008)
        k.box(a, b, 0.06, 0.42, -0.07, -0.05, m, r=0.004)
        k.cushion(a + 0.02, b - 0.02, 0.455, 0.495, -0.43, -0.07, "wine", r=0.018)


def candle_angel(k, t):
    """An angel on a white pedestal holding up a branched candlestick."""
    w = "altar_white"
    k.box(-0.23, 0.23, 0, 0.1, -0.23, 0.23, w, r=0.01)
    k.box(-0.18, 0.18, 0.1, 0.62, -0.18, 0.18, w, r=0.008)
    if not k.low:
        for a in (0, 90, 180, 270):
            with k.at(turn=a):
                k.box(-0.11, 0.11, 0.18, 0.54, -0.187, -0.178, "marble_white", r=0.006, skip="+z")
    k.box(-0.22, 0.22, 0.62, 0.7, -0.22, 0.22, w, r=0.014)
    figure(k, "angel", 0.98, y=0.7, z=0.03)
    y, z = 1.32, -0.16
    k.lathe([(0, 0), (0.012, 0.01), (0.012, 0.2), (0.022, 0.23), (0.01, 0.26), (0.01, 0.42), (0, 0.43)], "brass", 8, 0, z, y, hard=0.8)
    for i in range(5):
        x = (i - 2) * 0.115
        h = 0.42 - 0.035 * abs(i - 2)
        if x:
            k.sweep(curve([(0, y + 0.23, z), (x * 0.5, y + 0.2, z), (x, y + 0.29, z), (x, y + h, z)], 4), 0.006, "brass", sides=5)
        k.lathe([(0, 0), (0.026, 0.008), (0.026, 0.012), (0, 0.012)], "brass", 9, x, z, y + h)
        candle(k, x, y + h + 0.012, z, 0.16, 0.01, s=1.0)


def high_altar(k, t=None):
    """The high altar: a white table on three round arches, the golden door in the middle, over it seven niches with coloured figures
    under round arches, the middle one tall under a gable with the crucified between two who mourn, a cross on top."""
    w, g = "altar_white", "gilt"
    k.box(-1.36, 1.36, 0, 0.1, -1.02, 0, w, r=0.01, skip="+z -y")
    k.box(-1.26, 1.26, 0.1, 0.9, -0.86, 0, w, r=0.004, skip="+z -y")
    k.box(-1.36, 1.36, 0.9, 1.0, -1.03, 0, "marble_white", r=0.014, skip="+z")
    for i in range(3):                                                                    # its front: three arches on small red pillars, a painted field in each
        c = -0.82 + 0.82 * i
        art(k, "blue" if i != 1 else "red", c - 0.29, c + 0.29, 0.18, 0.78, -0.866, 2, 2)
        k.sweep(arch_line(0.3, 0.6, 0.79, 10, c, -0.885, foot=0.17), (0.02, 0.022), g, "rect", up=(0, 0, 1))
    for i in range(4):
        c = -1.23 + 0.82 * i
        k.lathe([(0.055, 0), (0.055, 0.04), (0.038, 0.07), (0.034, 0.56), (0.05, 0.66), (0.062, 0.7), (0.062, 0.8)], "marble_red", 12, c, -0.93, 0.1, hard=0.7)
    k.box(-1.3, 1.3, 1.0, 1.005, -1.02, -0.45, "lace", r=0)
    lace(k, -1.3, 1.3, 1.002, 0.17, -1.036)
    for s in (-1, 1):
        k.box(*sorted((s * 0.36, s * 1.5)), 1.0, 1.2, -0.5, 0, w, r=0.006, skip="+z")
        k.box(*sorted((s * 0.36, s * 1.52)), 1.2, 1.235, -0.53, 0, "marble_white", r=0.008, skip="+z")
        for i in range(3):
            candlestick(k, s * (0.52 + 0.36 * i), 1.235, -0.41, 0.46, 0.075, c=0.34, w=1.4)
            if not k.low:
                k.box(*sorted((s * (0.4 + 0.36 * i), s * (0.66 + 0.36 * i))), 1.04, 1.16, -0.508, -0.5, g, r=0.004, skip="+z")
    # the golden door
    k.box(-0.34, 0.34, 1.0, 1.72, -0.56, 0, w, r=0.006, skip="+z")
    k.box(-0.21, 0.21, 1.06, 1.6, -0.575, -0.55, g, r=0.006, skip="+z")
    k.sweep(arch_line(0.19, 1.44, 1.6, 10, 0, -0.585, foot=1.08), (0.012, 0.016), g, "rect", up=(0, 0, 1))
    k.box(-0.012, 0.012, 1.2, 1.46, -0.592, -0.574, "brass", r=0.004)
    k.box(-0.07, 0.07, 1.34, 1.366, -0.592, -0.574, "brass", r=0.004)
    for s in (-1, 1):
        k.lathe([(0.04, 0), (0.026, 0.03), (0.024, 0.5), (0.045, 0.56), (0.045, 0.6)], "marble_red", 10, s * 0.28, -0.585, 1.06, hard=0.7)
    moulded(k, -0.34, 0.34, 1.72, -0.56, w, [(0.025, 0.02), (0.035, 0.05)])
    # the row of niches
    base, D = 1.235, -0.36
    k.box(-1.6, 1.6, base, 3.05, -0.04, 0, w, r=0.004, skip="+z")
    k.box(-1.6, 1.6, base, base + 0.16, D, 0, w, r=0.006, skip="+z")
    tints = [("#7b2f2a", "#c4a15a"), ("#3f5f86", "#8c3b2f"), ("#5e7a4c", "#7a5a9a"), ("#6a4a86", "#c9b070"), ("#8a5a2c", "#3e6a5a"), ("#38506e", "#a8453a")]
    who = ["bishop", "martyr", "joseph", "john", "roses", "monk"]
    for i in range(6):
        c = (0.56 + 0.4 * (i % 3)) * (1 if i > 2 else -1)
        lo, hi = c - 0.2, c + 0.2
        k.box(lo + 0.03, hi - 0.03, base + 0.16, 2.6, -0.05, -0.035, "painted", r=0, color="#31435c", skip="+z")
        arch = arch_line(0.16, 2.42, 2.58, 10, c, D + 0.03)
        k.sweep(arch, (0.018, 0.03), g, "rect", up=(0, 0, 1))
        P = [p for q in arch for p in (q, (q[0], 2.72, D + 0.03))]
        k.add(P, [(0, 0, -1)] * len(P), [(q[0], q[1]) for q in P], [f for j in range(10) for f in ((2 * j, 2 * j + 1, 2 * j + 3), (2 * j, 2 * j + 3, 2 * j + 2))], w)
        P = [p for q in arch for p in (q, (q[0], q[1], -0.04))]
        k.add(P, [(c - p[0], 2.42 - p[1], 0) for p in P], [(q[0], q[2]) for q in P], [f for j in range(10) for f in ((2 * j, 2 * j + 1, 2 * j + 3), (2 * j, 2 * j + 3, 2 * j + 2))], w)
        figure(k, who[i], 0.92, coloured(*tints[i], hair=("#5a3d26", "#8a6a45", "#4a3120")[i % 3]), x=c, y=base + 0.18, z=-0.2, few=False)
        k.box(lo + 0.03, hi - 0.03, 2.86, 2.92, D - 0.006, D + 0.02, g, r=0.004)
    for c in [s * (0.36 + 0.4 * i) for s in (-1, 1) for i in range(4)]:
        k.lathe([(0.04, 0), (0.04, 0.03), (0.024, 0.05), (0.022, 0.9), (0.03, 0.92), (0.045, 1.0), (0.045, 1.03)], "marble_red", 10, c, D + 0.02, base + 0.16, hard=0.7)
        k.box(c - 0.03, c + 0.03, base + 0.16, 2.72, -0.3, -0.03, w, r=0.004)
        k.box(c - 0.05, c + 0.05, 2.42, 2.72, D - 0.02, -0.03, w, r=0.006)
        k.lathe([(0, 0), (0.035, 0), (0.025, 0.05), (0.03, 0.09), (0.008, 0.2), (0.014, 0.23), (0, 0.27)], g, 8, c, D + 0.02, 3.02 + (0.62 if abs(c) < 0.4 else 0), hard=0.8)
    for s in (-1, 1):
        a, b = sorted((s * 0.36, s * 1.6))
        k.box(a, b, 2.72, 2.95, D + 0.01, 0, w, r=0.004, skip="+z")
        moulded(k, a, b, 2.95, D + 0.01, w, [(0.025, 0.015), (0.04, 0.045), (0.015, 0.06)], ends=False)
        if not k.low:
            for i in range(9):                                                             # leaves along the edge
                k.lathe([(0, 0), (0.022, 0.012), (0.034, 0.05), (0.012, 0.085), (0, 0.11)], g, 6, s * (0.46 + 0.13 * i), D + 0.02, 3.03)
        # two small angels on pillars at the ends
        k.lathe([(0.07, 0), (0.07, 0.04), (0.045, 0.07), (0.04, 0.8), (0.07, 0.88), (0.07, 0.92)], w, 12, s * 1.72, -0.22, 1.235 - 0.24, hard=0.7)
        k.box(*sorted((s * 1.63, s * 1.81)), 0, 1.0, -0.31, -0.13, w, r=0.008)
        figure(k, "angel_kneel", 0.62, x=s * 1.72, y=1.915, z=-0.2, turn=-28 * s, few=not k.low)
    # the middle: deeper, taller, under a gable
    k.box(-0.33, 0.33, 1.78, 3.6, -0.05, -0.035, "painted", r=0, color="#27384f", skip="+z")
    k.box(-0.36, 0.36, 1.78, 1.86, D - 0.1, 0, w, r=0.008, skip="+z")
    for s in (-1, 1):
        k.box(*sorted((s * 0.32, s * 0.4)), 1.86, 3.35, D - 0.02, 0, w, r=0.006, skip="+z")
        k.lathe([(0.045, 0), (0.028, 0.04), (0.026, 1.2), (0.05, 1.3), (0.05, 1.34)], "marble_red", 10, s * 0.36, D - 0.06, 1.86, hard=0.7)
    arch = arch_line(0.32, 3.2, 3.5, 12, 0, D - 0.04)
    k.sweep(arch, (0.02, 0.03), g, "rect", up=(0, 0, 1))
    k.add([(q[0], q[1], D - 0.035) for q in arch] + [(0.44, 3.2, D - 0.035), (0.44, 3.34, D - 0.035), (0, 3.92, D - 0.035), (-0.44, 3.34, D - 0.035), (-0.44, 3.2, D - 0.035)], [(0, 0, -1)] * 18, [(q[0], q[1]) for q in arch] + [(0.44, 3.2), (0.44, 3.34), (0, 3.92), (-0.44, 3.34), (-0.44, 3.2)],
          [(i, i + 1, 15) for i in range(6, 12)] + [(i, i + 1, 15) for i in range(0, 6)] + [(12, 13, 14), (12, 14, 15), (0, 15, 16), (0, 16, 17)], w)
    for s in (-1, 1):
        k.sweep([(s * 0.5, 3.3, D * 0.55), (0, 3.96, D * 0.55)], (0.03, 0.24), w, "rect", worn=0.01)
        k.sweep([(s * 0.52, 3.33, D - 0.05), (0, 4.01, D - 0.05)], (0.014, 0.02), g, "rect")
        if not k.low:
            for i in range(5):
                q = (i + 0.7) / 5.4
                k.ball(0.026, g, s * 0.52 * (1 - q), 3.36 + 0.68 * q, D - 0.05, 7, 5, squash=1.4)
    k.lathe([(0, 0), (0.05, 0), (0.03, 0.05), (0.04, 0.08), (0, 0.1)], g, 10, 0, D - 0.04, 3.98)
    k.box(-0.016, 0.016, 4.06, 4.5, D - 0.056, D - 0.024, g, r=0.005)
    k.box(-0.13, 0.13, 4.29, 4.322, D - 0.056, D - 0.024, g, r=0.005)
    k.box(-0.026, 0.026, 1.86, 3.12, -0.2, -0.15, "oak_church", r=0.005)
    k.box(-0.27, 0.27, 2.92, 2.972, -0.2, -0.15, "oak_church", r=0.005)
    skin = {"skin": ("painted", "#d6ab8a"), "hair": ("painted", "#4d3422"), "white": ("painted", "#e4ddcd"), "eye": ("painted", "#3a2a20")}
    figure(k, "corpus", 0.62, {n: skin.get(n, ("painted", "#d6ab8a")) for n in PARTS}, y=2.44, z=-0.22, few=False)
    figure(k, "mourner", 0.72, coloured("#8d2f2c", "#2f5086"), x=0.2, y=1.86, z=-0.26, turn=28, few=not k.low)
    figure(k, "john", 0.72, coloured("#3f7050", "#a83a30", hair="#7a5430"), x=-0.2, y=1.86, z=-0.26, turn=-28, few=not k.low)


def sanctuary_lamp(k, t):
    """The small red light that always burns, on three chains from the vault."""
    k.lathe([(0, -0.13), (0.012, -0.12), (0.02, -0.09), (0.06, -0.05), (0.085, 0.0), (0.07, 0.03), (0.05, 0.035), (0.05, 0.05)], "brass", 16, hard=0.9)
    k.lathe([(0.042, 0.03), (0.05, 0.06), (0.05, 0.15), (0.044, 0.15), (0.044, 0.05)], "red_glass", 14, hard=1)
    flame(k, 0, 0.075, 0, 1.0, lit=False)
    k.lamp("ruby", 0, 0.11, 0)
    top = t["up"]
    for i in range(3):
        a = i * 2.094 + 0.4
        k.sweep([(0.078 * math.cos(a), 0.02, 0.078 * math.sin(a)), (0.03 * math.cos(a), 0.7, 0.03 * math.sin(a)), (0, 0.95, 0)], 0.0035, "brass", sides=4, caps=False)
    k.ball(0.022, "brass", 0, 0.96, 0, 8, 6)
    k.sweep([(0, 0.96, 0), (0, top, 0)], 0.0045, "brass", sides=4, caps=False)


def paschal_candle(k, t=None):
    k.lathe([(0, 0), (0.16, 0), (0.16, 0.03), (0.1, 0.06), (0.04, 0.12), (0.03, 0.4), (0.05, 0.44), (0.03, 0.48), (0.03, 0.62), (0.075, 0.68), (0.075, 0.7), (0, 0.7)], "brass", 16, hard=0.8)
    candle(k, 0, 0.7, 0, 0.62, 0.034, s=1.6, w=1.6)
    k.box(-0.004, 0.004, 0.95, 1.14, -0.038, -0.03, "wax_red", r=0.001)
    k.box(-0.024, 0.024, 1.06, 1.068, -0.038, -0.03, "wax_red", r=0.001)


def choir_painting(k, t=None):
    """The painted field over the high altar, in a gilded moulding."""
    w, h = 1.62, 1.1
    art(k, "painting", -w, w, -h, h, -0.012, 8, 6)
    for box in ((-w - 0.07, -w, -h - 0.07, h + 0.07), (w, w + 0.07, -h - 0.07, h + 0.07), (-w, w, -h - 0.07, -h), (-w, w, h, h + 0.07)):
        k.box(*box, -0.035, 0, "altar_grey", r=0.01, skip="+z")
    for box in ((-w, -w + 0.02, -h, h), (w - 0.02, w, -h, h), (-w, w, -h, -h + 0.02), (-w, w, h - 0.02, h)):
        k.box(*box, -0.028, 0, "gilt", r=0.005, skip="+z")


# ---------------------------------------------------------------- the sacristies
def chest(k, w, h, d, cols, rows, mat, drawers=True):
    k.box(-w, w, 0, 0.08, -d + 0.03, 0, mat, r=0.004, skip="+z")
    k.box(-w, w, 0.08, h - 0.03, -d + 0.02, 0, mat, r=0.004, skip="+z")
    k.box(-w - 0.02, w + 0.02, h - 0.03, h, -d, 0, mat, r=0.008, skip="+z")
    for i in range(cols):
        for j in range(rows):
            a, b = -w + 0.03 + (2 * w - 0.06) * i / cols + 0.008, -w + 0.03 + (2 * w - 0.06) * (i + 1) / cols - 0.008
            lo, hi = 0.1 + (h - 0.15) * j / rows + 0.008, 0.1 + (h - 0.15) * (j + 1) / rows - 0.008
            if drawers:
                k.box(a, b, lo, hi, -d + 0.004, -d + 0.02, mat, r=0.006, skip="+z")
                for s in ((-1, 1) if b - a > 0.6 else (0,)):
                    with k.at((a + b) / 2 + s * (b - a) * 0.3, (lo + hi) / 2, -d + 0.004, 0, -90):
                        k.lathe([(0.02, 0), (0.02, 0.004), (0.008, 0.01), (0.014, 0.022), (0, 0.03)], "brass", 8)
            else:
                panelled(k, a, b, lo, hi, -d + 0.002, mat, 1, 2, 0.06, splits=[lo + (hi - lo) * 0.45])
                with k.at(a + 0.03 if i % 2 else b - 0.03, (lo + hi) / 2, -d + 0.002, 0, -90):
                    k.ball(0.014, "brass", 0, 0.016, 0, 8, 6)


def vestment_chest(k, t=None):
    """The wide chest of shallow drawers where the robes lie flat, one laid out on it, a small cross and two candles over it."""
    chest(k, 0.95, 0.98, 0.72, 1, 5, "oak_church")
    k.cushion(-0.62, 0.42, 0.98, 1.02, -0.6, -0.1, "lace", r=0.015)
    k.cushion(-0.5, 0.3, 1.015, 1.05, -0.56, -0.14, "green_cloth", r=0.014)
    k.box(-0.13, -0.07, 1.05, 1.054, -0.56, -0.14, "gilt", r=0)
    k.box(0.52, 0.56, 0.98, 1.36, -0.1, -0.06, "oak_church", r=0.004)
    k.box(0.44, 0.64, 1.2, 1.24, -0.1, -0.06, "oak_church", r=0.004)
    candlestick(k, 0.78, 0.98, -0.22, 0.22, 0.055, c=0.2)


def wardrobe(k, t=None):
    chest(k, 0.55, 2.12, 0.6, 2, 1, "oak_church", False)
    moulded(k, -0.55, 0.55, 2.12, -0.6, "oak_church", [(0.03, 0.03), (0.04, 0.06)])


def table_plain(k, t):
    m = "oak"
    k.box(-0.65, 0.65, 0.73, 0.76, -0.38, 0.38, m, r=0.006)
    k.box(-0.58, 0.58, 0.63, 0.73, -0.32, 0.32, m, r=0.004)
    for x in (-0.56, 0.56):
        for z in (-0.3, 0.3):
            k.sweep([(x, 0.63, z), (x, 0, z)], (0.03, 0.03), m, "rect", scale=[1, 0.7])
    if t.get("flowers"):
        flowers(k, 0.3, 0.76, 0.05, 1.0, 21)
        poinsettia(k, -0.3, 0.76, 0.1, 1.0, 3)
        k.lathe([(0, 0), (0.09, 0), (0.12, 0.2), (0.115, 0.2), (0, 0.02)], "steel", 14, -0.02, -0.12, 0.76)
        for i in range(5):
            k.lathe([(0.012, 0), (0.012, 0.3), (0, 0.3)], "wax", 7, 0.05 + 0.03 * i, -0.24, 0.772)
    else:
        with k.at(-0.2, 0.76, 0, 8):
            k.box(-0.16, 0.16, 0, 0.03, -0.11, 0.11, "wine", r=0.004)
        k.box(0.1, 0.32, 0.76, 0.765, -0.15, 0.15, "paper", r=0)
        art(k, "page", 0.1, 0.32, 0.15, -0.15, 0.7665, 1, 1, flat=True)
        k.lathe([(0.0, 0), (0.05, 0), (0.05, 0.01), (0.01, 0.02), (0.01, 0.26), (0, 0.26)], "brass", 10, 0.45, 0.2, 0.76)
        k.lathe([(0.09, 0.0), (0.05, 0.13), (0.045, 0.13), (0.085, 0.0)], "green_cloth", 14, 0.45, 0.2, 0.96)
        k.lamp("shade", 0.45, 1.0, 0.2)


def cupboard(k, t=None):
    chest(k, 0.95, 2.02, 0.45, 4, 1, "oak_church", False)
    moulded(k, -0.95, 0.95, 2.02, -0.45, "oak_church", [(0.03, 0.03), (0.04, 0.06)])
    for i, x in enumerate((-0.6, -0.2, 0.25, 0.6)):
        tall = 0.24 + 0.05 * (i % 2)
        k.lathe([(0, 0), (0.05, 0), (0.02, 0.03), (0.018, tall), (0.04, tall + 0.02), (0, tall + 0.02)], "brass", 10, x, -0.22, 2.09)


def ladder(k, t=None):
    for s in (-1, 1):
        k.sweep([(s * 0.21, 0, -0.29), (s * 0.18, 2.3, -0.04)], (0.032, 0.013), "oak_pale", "rect", up=(0, 0, 1))
    for i in range(8):
        f = (i + 0.7) / 8.4
        k.sweep([(-0.205 + 0.03 * f, 2.3 * f, -0.29 + 0.25 * f), (0.205 - 0.03 * f, 2.3 * f, -0.29 + 0.25 * f)], 0.014, "oak_pale", sides=6)


# ---------------------------------------------------------------- the tower: what moves is drawn about its own hinge
def hymn_board(k, t):
    """A board that told which hymns to sing: a carved head over three rows of grooves for loose figures, all empty. On the wall,
    or standing on the floor and leaning on it (`lean`, degrees)."""
    with k.at(0, 0, 0, 0, -t.get("lean", 0)):
        k.box(-0.21, 0.21, 0.02, 0.74, -0.028, -0.006, "oak_church", r=0.004)
        for x in (-0.215, 0.215):
            k.box(x - 0.022, x + 0.022, 0, 0.76, -0.042, 0, "oak_church", r=0.006)
        k.box(-0.25, 0.25, -0.012, 0.03, -0.05, 0, "oak_church", r=0.008)
        for y in (0.115, 0.325, 0.535):
            for z, dy in ((-0.046, 0.0), (-0.046, 0.172)):
                k.box(-0.193, 0.193, y + dy - 0.012, y + dy + 0.012, z, -0.026, "oak_light", r=0.004)
        k.slab([(-0.25, 0.0), (0.25, 0.0), (0.25, -0.052), (-0.25, -0.052)], 0.755, 0.785, "oak_church", r=0.006)
        k.sweep([(-0.23, 0.79, -0.024), (0, 0.90, -0.024), (0.23, 0.79, -0.024)], (0.016, 0.02), "oak_church", "rect", up=(0, 1, 0))
        if not k.low:
            k.ball(0.026, "gilt", 0, 0.835, -0.036, 10, 7)


def rope_coil(k, t=None):
    """Spare bell rope in a coil on an iron hook."""
    k.sweep(curve([(0, 0.03, 0), (0, 0.035, -0.06), (0, 0.0, -0.1), (0, 0.045, -0.125)], 2 if k.low else 4), 0.007, "iron", sides=5)
    for i in range(2 if k.low else 5):
        r, z = 0.15 + 0.012 * (i % 3), -0.05 - 0.013 * i
        n = 10 if k.low else 22
        k.sweep([(r * math.sin(2 * math.pi * j / n), -0.17 - r * 1.25 * math.cos(2 * math.pi * j / n), z) for j in range(n)], 0.0125, "rope", sides=5, closed=True, caps=False)


def tower_store(k, t=None):
    """An old chest against the wall with a rolled runner on it, two procession lanterns on their poles beside it, leaning on the wall."""
    k.box(-0.40, 0.42, 0.05, 0.40, -0.48, -0.03, "oak_church", r=0.008)
    k.box(-0.42, 0.44, 0.40, 0.44, -0.50, -0.01, "oak_church", r=0.01)
    for x in (-0.36, 0.38):
        k.box(x - 0.03, x + 0.03, 0, 0.05, -0.46, -0.05, "oak_church", r=0.004)
    for x in (-0.2, 0.22):
        k.box(x - 0.022, x + 0.022, 0.07, 0.445, -0.488, -0.478, "iron", r=0.002)
    k.box(-0.025, 0.045, 0.30, 0.39, -0.492, -0.478, "iron", r=0.003)
    k.sweep([(-0.34, 0.52, -0.26), (0.36, 0.52, -0.25)], 0.082, "carpet_red", sides=8 if k.low else 14)
    if not k.low:
        for x in (-0.18, 0.2):
            k.sweep([(x, 0.52 + 0.085 * math.cos(a), -0.255 + 0.085 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 13)[:-1]], 0.005, "rope", sides=4, closed=True, caps=False)
    for x, off, turn in ((0.51, -0.13, 18), (0.585, -0.19, -14)):
        with k.at(x, 0, off, turn, math.degrees(math.asin((-0.075 - off) / 1.9))):
            k.sweep([(0, 0, 0), (0, 1.62, 0)], 0.014, "oak_light", sides=6)
            k.lathe([(0, 0), (0.05, 0.02), (0.062, 0.05), (0.05, 0.055)], "brass", 6, 0, 0, 1.62, hard=0.95)
            k.lathe([(0.05, 0), (0.058, 0.2)], "red_pane", 6, 0, 0, 1.675, hard=0.95)
            k.lathe([(0.072, 0), (0.05, 0.04), (0.02, 0.085), (0, 0.10)], "brass", 6, 0, 0, 1.875, hard=0.95)


def bell_rope(k, t=None):
    """The rope down from the bell, with a woollen grip: from where it comes through the ceiling (y 0) downwards, and on up through
    the floor over it, for when it is pulled."""
    k.sweep([(0, 0.42, 0), (0, -1.9, 0)], 0.0125, "rope", sides=7)
    k.lathe([(0.0125, -1.55), (0.026, -1.5), (0.029, -1.3), (0.029, -0.98), (0.026, -0.8), (0.0125, -0.75)], "wool_red", 12, hard=1.5)
    k.ball(0.03, "rope", 0, -1.93, 0, 8, 6)


def pendulum(k, t=None):
    """The clock's pendulum, hanging from y 0."""
    k.sweep([(0, 0, 0), (0, -1.5, 0)], (0.012, 0.004), "oak_red", "rect", up=(1, 0, 0))
    with k.at(0, -1.42, 0, 0, 90):
        k.lathe([(0, -0.022), (0.1, -0.02), (0.135, 0), (0.1, 0.02), (0, 0.022)], "brass", 24, hard=1)
    k.box(-0.005, 0.005, -1.62, -1.5, -0.005, 0.005, "steel", r=0.001)


def gear(k, r, teeth, mat="brass", thick=0.016, spokes=5):
    """A wheel in the plane of x and y about z 0, with teeth and spokes."""
    n = teeth * (2 if k.low else 4)
    outer = []
    for i in range(n):
        a = i / n * 2 * math.pi
        q = i % 4 if not k.low else (i % 2) * 2
        rr = r * (1.0 if q < 2 else 0.9)
        outer.append((rr * math.cos(a), rr * math.sin(a)))
    outer = np.array(outer)
    inner = np.array([(r * 0.74 * math.cos(i / n * 2 * math.pi), r * 0.74 * math.sin(i / n * 2 * math.pi)) for i in range(n)])
    for z, nz in ((-thick / 2, -1), (thick / 2, 1)):
        P = [(*p, z) for p in outer] + [(*p, z) for p in inner]
        k.add(P, [(0, 0, nz)] * (2 * n), [(p[0], p[1]) for p in P], [f for i in range(n) for j in [(i + 1) % n] for f in ((i, j, n + j), (i, n + j, n + i))], mat)
    for ring, s in ((outer, 1), (inner, -1)):
        P, N, F = [], [], []
        for i in range(n):
            j = (i + 1) % n
            e = ring[j] - ring[i]
            nn = np.array([e[1], -e[0], 0]) * s
            q = len(P)
            P += [(*ring[i], -thick / 2), (*ring[j], -thick / 2), (*ring[j], thick / 2), (*ring[i], thick / 2)]
            N += [nn] * 4
            F += [(q, q + 1, q + 2), (q, q + 2, q + 3)]
        k.add(P, N, [(p[0], p[2]) for p in P], F, mat)
    for i in range(spokes):
        a = i * 2 * math.pi / spokes
        k.sweep([(0, 0, 0), (r * 0.76 * math.cos(a), r * 0.76 * math.sin(a), 0)], (thick * 0.35, r * 0.055), mat, "rect", up=(0, 0, 1))
    with k.at(0, 0, 0, 0, 90):
        k.lathe([(0, -thick), (r * 0.13, -thick), (r * 0.13, thick), (0, thick)], mat, 12)


def clock_frame(k, t=None):
    """The clock's works in their iron frame, but for the wheels and the pendulum (which turn): the frame on two beams across the
    well, the drums with their cords, the weights."""
    m = "iron_red"
    W, H, D = 0.42, 0.62, 0.17
    for z in (-D, D):
        for x in (-W, W):
            k.sweep([(x, -H, z), (x, H, z)], (0.018, 0.012), m, "rect", up=(1, 0, 0))
            k.ball(0.028, "brass", x, H + 0.02, z, 8, 6)
        for y in (-H + 0.05, 0.0, H - 0.05):
            k.sweep([(-W, y, z), (W, y, z)], (0.016, 0.01), m, "rect")
        for s in (-1, 1):
            k.sweep(curve([(s * W, H - 0.06, z), (s * 0.2, H + 0.1, z), (0, H + 0.2, z)], 4), (0.012, 0.01), m, "rect", up=(0, 0, 1))
    for x in (-W, W):
        for y in (-H, H - 0.05):
            k.sweep([(x, y, -D), (x, y, D)], (0.014, 0.012), m, "rect")
    for x, y, r, long in ((-0.2, -0.28, 0.085, 0.3), (0.22, -0.28, 0.085, 0.3)):                 # drums wound with cord
        with k.at(x, y, 0, 0, 90):
            k.lathe([(0, -long / 2), (r * 1.15, -long / 2), (r * 1.15, -long / 2 + 0.012), (r, -long / 2 + 0.014), (r, long / 2 - 0.014), (r * 1.15, long / 2 - 0.012), (r * 1.15, long / 2), (0, long / 2)], "oak_church", 16, hard=0.5)
            if not k.low:
                for i in range(9):
                    k.sweep([((r + 0.004) * math.cos(a), -long / 2 + 0.03 + 0.026 * (i + a / 6.283), (r + 0.004) * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 13)], 0.006, "rope", sides=4, caps=False)
        k.sweep([(x + r, y, 0.02), (x + r, y - 1.6, 0.02)], 0.005, "rope", sides=4, caps=False)
        k.lathe([(0, 0), (0.075, 0), (0.08, 0.02), (0.08, 0.3), (0.06, 0.33), (0.012, 0.35), (0, 0.4)], "iron", 14, x + r, 0.02, y - 1.95, hard=0.8)
    for y in (-0.28, 0.06, 0.3):                                                                 # the wheels' axles
        for x in ((-0.2, 0.22) if y < 0 else (0.02,)):
            k.sweep([(x, y, -D - 0.03), (x, y, D + 0.03)], 0.011, "steel", sides=7)
    for z in (-D - 0.08, D + 0.08):
        k.box(-1.2, 1.2, -H - 0.16, -H, z - 0.06, z + 0.06, "beam", r=0.01)
    k.sweep([(0.02, 0.3, D + 0.03), (0.02, 0.3, D + 0.3), (0.02, 2.4, D + 0.3)], 0.008, "steel", sides=5)       # the rod that would drive hands: up to the bells' hammer


CLOCK_WHEELS = [(-0.2, -0.28, 0.2, 36, "brass", 0.11), (0.22, -0.28, 0.19, 34, "brass", 0.11), (0.02, 0.06, 0.145, 28, "brass", 0.085), (0.02, 0.3, 0.095, 18, "steel", -0.06)]
"""The wheels: x, y, radius, teeth, of what, z."""


def bell(k, t):
    """A bronze bell with its yoke and its wheel, swinging about y 0: its mouth `drop` under that."""
    r, drop = t["r"], t["drop"]
    h = r * 1.55
    top = -drop + h
    pr = [(0, h), (0.3 * r, h * 0.995), (0.46 * r, h * 0.95), (0.53 * r, h * 0.86), (0.55 * r, h * 0.7), (0.6 * r, h * 0.45), (0.7 * r, h * 0.25), (0.86 * r, h * 0.09), (r, 0.0), (0.93 * r, 0.0), (0.8 * r, h * 0.09), (0.63 * r, h * 0.27), (0.53 * r, h * 0.5), (0.47 * r, h * 0.8), (0, h * 0.9)]
    k.lathe(pr[::-1], "bronze", 28, y=-drop, hard=0.75)
    if not k.low:
        for q, y in ((0.545, 0.82), (0.54, 0.78), (0.69, 0.27), (0.72, 0.22)):
            k.sweep([(q * 1.012 * r * math.cos(a), -drop + h * y, q * 1.012 * r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 29)][:-1], 0.007, "bronze", sides=5, closed=True)
    k.box(-0.05, 0.05, top - 0.01, 0.08, -0.06, 0.06, "iron", r=0.006)
    k.box(-0.09, 0.09, -0.02, 0.15, -r * 1.05, r * 1.05, "beam", r=0.015)
    with k.at(0, 0.06, 0, 0, 90):                                                                # the pins it swings on
        e, c = r * 1.45, 0.006
        k.lathe([(0, -e), (0.02 - c, -e), (0.02, -e + c), (0.02, e - c), (0.02 - c, e), (0, e)], "iron", 8 if k.low else 16, hard=0.8)
    for s in (-1, 1):
        k.box(-0.095, 0.095, -0.03, 0.16, *sorted((s * r * 0.7, s * (r * 0.7 + 0.04))), "iron", r=0.003)
    # the wheel the rope runs over
    n = 14 if k.low else 28
    R, z = r * 1.5, r * 1.22
    ring = [(R * math.cos(a), 0.06 + R * math.sin(a), z) for a in np.linspace(0, 2 * math.pi, n + 1)][:-1]
    k.sweep(ring, (0.014, 0.03), "beam", "rect", up=(1, 0, 0), closed=True)
    for i in range(4):
        a = i * math.pi / 4
        k.sweep([(-R * math.cos(a), 0.06 - R * math.sin(a), z), (R * math.cos(a), 0.06 + R * math.sin(a), z)], (0.022, 0.012), "beam", "rect", up=(0, 0, 1))


def clapper(k, t):
    r, drop = t["r"], t["drop"]
    k.sweep([(0, -drop + r * 1.38, 0), (0, -drop + 0.06, 0)], 0.016, "iron", sides=7, scale=[0.8, 1.2])
    k.ball(r * 0.17, "iron", 0, -drop + 0.05, 0, 10, 8)


# ---------------------------------------------------------------- Christmas
def crib(k, t=None):
    """The stable: a thatched roof on rough posts, the child in the manger, his parents, shepherds with their sheep, the three
    kings, the ox and the donkey, a star over it."""
    rnd = np.random.default_rng(4)
    m = "bark"
    k.box(-1.3, 1.3, 0, 0.42, -1.35, 0, "oak_church", r=0.008, skip="+z")
    k.sheet(lambda a, b: (-1.3 + 2.6 * a, 0.438 + 0.012 * math.sin(a * 23) * math.sin(b * 17), -1.35 + 1.35 * b), 18, 10, "straw_ground", out=(0, -5, 0))
    for i in range(30 if k.low else 260):                                             # loose straws
        a, x, z = rnd.uniform(0, 6.3), rnd.uniform(-1.25, 1.25), rnd.uniform(-1.32, -0.05)
        ln = rnd.uniform(0.05, 0.11)
        k.sweep([(x, 0.447, z), (x + ln * math.cos(a), 0.451 + rnd.uniform(0, 0.02), z + ln * math.sin(a))], (0.0016, 0.0035), "straw_loose", "rect", caps=False, color=("#c9b27c", "#ae925a", "#d6c390")[i % 3])
    for i in range(3):
        x = -1.3 + 1.3 * i
        k.box(x - 0.04 if i else x, x + 0.04 if i < 2 else x, 0.0, 0.42, -1.375, -1.35, "oak_red", r=0.004)
    # the stable
    base = 0.43
    for x, z, h in ((-0.95, -0.75, 1.12), (0.95, -0.75, 1.12), (-0.95, -0.1, 1.0), (0.95, -0.1, 1.0)):
        k.sweep(curve([(x, base, z), (x + 0.02, base + h * 0.5, z + 0.01), (x, base + h, z)], 3), 0.045, m, sides=8, scale=np.linspace(1.1, 0.85, 7))
    for z, h in ((-0.75, 1.12), (-0.1, 1.0)):
        k.sweep([(-1.12, base + h, z), (1.12, base + h, z)], 0.042, m, sides=8)
        for s in (-1, 1):
            k.sweep([(s * 1.12, base + h, z), (0, base + h + 0.52, z)], 0.036, m, sides=7)
            k.sweep([(s * 0.95, base + h * 0.7, z), (s * 0.66, base + h, z)], 0.024, m, sides=6)
    k.box(-0.95, 0.95, base, base + 1.0, -0.06, -0.04, m, r=0)
    for i in range(12):
        x = -0.95 + 1.9 * (i + 0.5) / 12
        k.box(x - 0.078, x + 0.078, base, base + 1.13 + 0.56 * (1 - (abs(x) + 0.078) / 1.26), -0.085, -0.06, m, r=0.006, skip="+z")      # up to the roof
    def thatch(s, j, a, b):
        """Its layer `j` from the ridge down, `a` along the ridge and `b` down the slope: its lower end lies thick on the next one's head."""
        f = (j + 1.35 * b) / 5
        return s * 1.24 * f, base + 1.14 + 0.56 * (1 - f) + 0.035 + 0.035 * b + 0.012 * math.sin(a * 40 + b * 3), -1.0 + 1.0 * a

    for s in (-1, 1):                                                                 # the thatch, in layers
        for j in range(5):
            k.sheet(lambda a, b, s=s, j=j: thatch(s, j, a, b), 12, 2, "straw_loose", out=(0, 0, -0.5))
            low, drop = (lambda a, s=s, j=j: thatch(s, j, a, 1.0)), 0.085 if j == 4 else 0.04
            k.sheet(lambda a, b, low=low, s=s, drop=drop: (low(a)[0] - s * 0.012 * b, low(a)[1] - drop * b, low(a)[2]), 12, 1, "straw_loose", out=(0, base + 1.2, -0.5), color="#a88d58")      # its cut end
            b0 = 0.0 if j == 0 else 0.35 / 1.35                                       # and the straws' ends over the front, down to the boards
            k.sheet(lambda a, b, s=s, j=j, b0=b0: (lambda q: (q[0], q[1] - a * (q[1] - (base + 1.135 + 0.56 * (1 - abs(q[0]) / 1.26))), -1.001))(thatch(s, j, 0.0, b0 + (1 - b0) * b)), 1, 4, "straw_loose", out=(0, base + 1.4, 3), color="#a88d58")
        k.sheet(lambda a, b, s=s: (s * (1.25 + 0.065 * b), base + 1.139 - 0.048 * b, -1.0 + 1.0 * a), 4, 1, "straw_loose", out=(s * 1.28, 5, -0.5), color="#8d774c")      # the eaves from below
        k.sheet(lambda a, b, s=s: (s * 1.26 * b, base + 1.14 + 0.56 * (1 - b), -1.0 + 1.0 * a), 2, 4, "bark", out=(0, 3, -0.5))
    k.sweep([(0, base + 1.78, -1.02), (0, base + 1.78, 0)], 0.05, "straw_loose", sides=8)
    # the manger
    with k.at(0, base, -0.52):
        for s in (-1, 1):
            k.sweep([(s * 0.05, 0.0, -0.13), (-s * 0.1, 0.2, -0.13)], 0.013, m, sides=6)
            k.sweep([(s * 0.05, 0.0, 0.13), (-s * 0.1, 0.2, 0.13)], 0.013, m, sides=6)
            with k.at(s * 0.075, 0.15, 0, 0, 0, -s * 28):
                k.box(-0.008, 0.008, -0.07, 0.07, -0.18, 0.18, m, r=0.003)
        k.cushion(-0.075, 0.075, 0.1, 0.165, -0.17, 0.17, "straw_loose", r=0.03)
        figure(k, "crib_child", 0.9, coloured("#e8e3d6", "#e8e3d6", hair="#c09a5a", skin="#e2b796"), y=0.145, z=0.0, turn=0)
    P = 0.56
    figure(k, "crib_mary", P, coloured("#d7d9e0", "#31548c", veil="#3a5f97"), x=0.3, y=base, z=-0.5, turn=78)
    figure(k, "crib_joseph", P, coloured("#7a5b3a", "#8d6a2e", hair="#5b4331"), x=-0.33, y=base, z=-0.44, turn=-72)
    lamp = (-0.52, base + 0.42, -0.6)
    k.lathe([(0.0, -0.05), (0.025, -0.05), (0.028, -0.035), (0.028, 0.03), (0.018, 0.045), (0, 0.055)], "bulb", 8, lamp[0], lamp[2], lamp[1])
    k.sweep([(lamp[0], lamp[1] + 0.05, lamp[2]), (lamp[0], base + 0.98, -0.6)], 0.004, "iron", sides=4)
    k.lamp("lantern", *lamp)
    k.lamp("lantern", 0.0, base + 1.0, -0.5, w=1.3)
    figure(k, "ox", 0.5, coloured("#8a6242", "#8a6242") | {"fur": ("painted", "#8b5f3d")}, x=0.62, y=base, z=-0.3, turn=66)
    figure(k, "donkey", 0.5, coloured("#8a8178", "#8a8178") | {"fur": ("painted", "#857c74")}, x=-0.66, y=base, z=-0.28, turn=-58)
    figure(k, "shepherd", P, coloured("#77604a", "#5a4a38", hair="#4b3524"), x=-0.78, y=base, z=-0.98, turn=-128)
    figure(k, "shepherd_kneel", P, coloured("#8f7b55", "#6e5b3d", hair="#3c2a1d"), x=-0.32, y=base, z=-0.95, turn=-158)
    figure(k, "king_old", P, coloured("#7b1f24", "#b08a35", hair="#d8d3c8"), x=0.28, y=base, z=-1.0, turn=160)
    figure(k, "king_young", P, coloured("#1f5140", "#7c2f6a", hair="#4a3220"), x=0.68, y=base, z=-1.02, turn=140)
    figure(k, "king_dark", P, coloured("#d9c48a", "#23407a", hair="#1d1512", skin="#5a3a28"), x=1.04, y=base, z=-0.95, turn=124)
    for i, (n, x, z, a) in enumerate((("sheep", -1.06, -1.12, -120), ("sheep_lying", -0.58, -1.2, -200), ("sheep_lying", -0.06, -1.18, 170), ("goose", 1.14, -1.2, 80), ("goose", 1.0, -1.24, 60))):
        figure(k, n, 0.42 if n != "goose" else 0.62, coloured("#e4dccb", "#e4dccb", skin="#cdb59a") | {"white": ("painted" if n == "goose" else "wool", ("#ddd5c4", "#cfc5b1")[i % 2])}, x=x, y=base, z=z, turn=a, few=i > 1)
    star = (0, base + 1.98, -1.02)                                                    # the star over it, with its tail
    for i in range(8):
        a = i * math.pi / 4
        r = 0.2 if i % 2 == 0 else 0.11
        k.sweep([star, (r * math.cos(a), star[1] + r * math.sin(a), star[2])], (0.004, 0.017), "star", "rect", up=(0, 0, 1), scale=[1, 0.1])
    k.sweep([star, (0.36, star[1] + 0.2, star[2] + 0.02)], (0.003, 0.03), "star", "rect", up=(0, 0, 1), scale=[1, 0.25])
    k.lamp("star", *star)
    for s in (-1, 1):
        inn.garland(k, [(s * 1.28 * (1 - f), base + 1.14 + 0.6 * f + 0.06, -1.03) for f in np.linspace(0, 1, 9)], 0.05, seed=31 + s)


def tree(k, t):
    s = t["high"] / 2.16
    with k.at(s=s):
        inn.tree(k)
    for i in range(3 if k.low else 6):                                                # lamps for its light on the walls and floor
        a, f = i * 2.4, (i + 0.5) / 6
        k.lamp("string", 0.4 * s * (1 - f) * math.cos(a), t["high"] * (0.25 + 0.65 * f), 0.4 * s * (1 - f) * math.sin(a), w=4)


def wreath(k, t=None):
    """The Advent wreath over the crossing: spruce round a hoop, four candles, hung on red ribbons."""
    R = 0.62
    ring = lambda a: (R * math.cos(a), 0.0, R * math.sin(a))
    k.sweep([ring(a) for a in np.linspace(0, 2 * math.pi, 25)][:-1], 0.05, "twig", sides=7, closed=True)
    inn.garland(k, [ring(a) for a in np.linspace(0, 2 * math.pi, 49)], 0.095, lights=False, seed=51)
    for i, m in enumerate(("wax_violet", "wax_violet", "wax_pink", "wax_violet")):
        a = i * math.pi / 2 + math.pi / 4
        x, _, z = ring(a)
        k.lathe([(0, 0.05), (0.06, 0.055), (0.062, 0.065), (0, 0.065)], "brass", 12, x, z)
        candle(k, x, 0.065, z, 0.3 + 0.03 * i, 0.034, m, s=1.6, w=1.5)
        b = i * math.pi / 2
        x, _, z = ring(b)
        k.sweep([(x, 0.05, z), (0.0, 1.6, 0.0)], (0.002, 0.022), "wine", "rect", up=(-z, 0, x), caps=False)
        k.ball(0.05, "wine", x * 1.02, 0.07, z * 1.02, 8, 5, squash=0.6)
    k.sweep([(0, 1.6, 0), (0, t["up"], 0)], 0.005, "iron", sides=4, caps=False)


def door_leaf(k, t):
    """The church's doors: boards (the west door's, white outside) or panels, from the hinge (x 0) to the latch."""
    w, h, z = t["w"], t["h"], t["thick"] / 2
    x0, x1, y0, y1 = 0.004, w - 0.003, 0.008, h - 0.006
    m, c = t["mat"], t["color"]
    if t["style"] == "boards":
        n = 7
        for i in range(n):
            a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n - 0.004
            k.box(a, b, y0, y1, -z, z * 0.45, m, r=0.004, color=c)
        for y in (0.28, h * 0.5, h - 0.36):                                           # the ledges and strap hinges inside
            k.box(x0 + 0.02, x1 - 0.02, y, y + 0.14, z * 0.45, z, "oak_church", r=0.006)
            k.box(x0, w * 0.72, y + 0.05, y + 0.09, z, z + 0.006, "iron", r=0.002)
        k.box(x1 - 0.2, x1 - 0.02, 1.0, 1.16, z * 0.45, z + 0.012, "iron", r=0.004)
        for s in (-1, 1):
            k.sweep(curve([(x1 - 0.07, 1.02, s * z), (x1 - 0.07, 1.06, s * (z + 0.05)), (x1 - 0.07, 1.16, s * (z + 0.05)), (x1 - 0.07, 1.2, s * z)], 3), 0.009, "iron", sides=6)
        return
    k.box(x0, x1, y0, y1, -0.01, 0.01, m, r=0, color=c)
    st = 0.1 if w > 0.7 else 0.085
    rows = ((0.2, h * 0.36), (h * 0.36 + 0.1, h * 0.7), (h * 0.7 + 0.1, h - 0.13))
    for s in (-1, 1):
        for box in ((x0, st, y0, y1), (w - st, x1, y0, y1), (st, w - st, y0, 0.2), (st, w - st, h - 0.13, y1), (st, w - st, rows[0][1], rows[1][0]), (st, w - st, rows[1][1], rows[2][0])):
            k.box(*box, *sorted((s * 0.01, s * z)), m, r=0.005, color=c, skip="-z" if s > 0 else "+z")
        for lo, hi in rows:
            k.box(st + 0.035, w - st - 0.035, lo + 0.035, hi - 0.035, *sorted((s * 0.01, s * z * 0.75)), m, r=0.012, grain="y", color=c, skip="-z" if s > 0 else "+z")
        if t.get("handle", True):
            k.box(w - st * 0.66, w - st * 0.3, 0.98, 1.16, *sorted((s * z, s * (z + 0.006))), "brass", r=0.002)
            k.sweep(curve([(w - st * 0.5, 1.09, s * z), (w - st * 0.5, 1.09, s * (z + 0.045)), (w - st * 0.5 - 0.1, 1.085, s * (z + 0.05))], 3), 0.008, "brass", sides=6)


DRAW = {
    "hymn_board": hymn_board, "rope_coil": rope_coil, "tower_store": tower_store, "chair": chair, "chair_stack": chair_stack, "cushion": cushion, "saint": saint, "bracket": bracket, "station": station, "crucifix": crucifix, "stoup": stoup, "font": font, "table_leaflets": table_leaflets, "organ": organ, "organ_bench": organ_bench,
    "confessional": confessional, "side_altar": side_altar, "rail": rail, "candle_stand": candle_stand, "kneeler": kneeler, "lectern": lectern, "ambo": ambo, "altar_table": altar_table, "stalls": stalls,
    "candle_angel": candle_angel, "high_altar": high_altar, "sanctuary_lamp": sanctuary_lamp, "paschal_candle": paschal_candle, "choir_painting": choir_painting, "vestment_chest": vestment_chest, "wardrobe": wardrobe,
    "table_plain": table_plain, "cupboard": cupboard, "ladder": ladder, "crib": crib, "tree": tree, "wreath": wreath, "door_leaf": door_leaf,
    "bell_rope": bell_rope, "pendulum": pendulum, "clock_frame": clock_frame, "bell": bell, "clapper": clapper,
}
