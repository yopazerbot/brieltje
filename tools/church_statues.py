"""The figures in the village church: the saints on their consoles, the high altar's, the angels, the crib with its animals.

  blender -b --python-exit-code 1 -P tools/church_statues.py -- [--only name,name | --share 0/5 --to <work dir>]
  python tools/church_statues.py --join <work dir>

All our own, after no work of art: people in long robes known by what they hold, as in any village church. Each is a list of
simple shapes (rods, eggs, a robe with folds) melted into one skin here in numbers, then thinned to few triangles by Blender.
Writes tools/church_statues.npz, which tools/church_things.py sets on its consoles: per figure and version (full, light) its
points (metres for a figure 1 m high, y up, its front to -z), normals, triangles, and what each triangle is made of.
"""
import math
import sys
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parent / "church_statues.npz"
PARTS = ["skin", "hair", "robe", "cloak", "veil", "gold", "wood", "white", "flower", "leaf", "fur", "dark", "iron", "straw", "eye"]
A = np.array


MARKS = {"eye", "head", "hand"}      # no shapes but places (middle, way, radius): an eye, and where the triangles are to be finer


# ---------------------------------------------------------------- shapes: how far points (n, 3) are from each
def rod(a, b, ra, rb=None):
    a, b = A(a, float), A(b, float)
    rb = ra if rb is None else rb
    ab = b - a
    ll = max(float(ab @ ab), 1e-12)

    def f(p):
        t = np.clip((p - a) @ ab / ll, 0, 1)
        return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)
    return f


def turned(yaw=0.0, pitch=0.0, roll=0.0):
    """A turn in degrees: `yaw` to its left, `pitch` nodding forward (to -z), `roll` to its side."""
    y, p, r = (math.radians(v) for v in (yaw, pitch, roll))
    ry = A([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    rx = A([[1, 0, 0], [0, math.cos(p), math.sin(p)], [0, -math.sin(p), math.cos(p)]])
    rz = A([[math.cos(r), -math.sin(r), 0], [math.sin(r), math.cos(r), 0], [0, 0, 1]])
    return ry @ rx @ rz


def egg(c, r, R=None):
    c, r = A(c, float), A(r, float)

    def f(p):
        q = p - c
        if R is not None:
            q = q @ R
        k0, k1 = np.linalg.norm(q / r, axis=1), np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
    return f


def block(c, half, R=None, worn=0.004):
    c, half = A(c, float), A(half, float) - worn

    def f(p):
        q = p - c
        if R is not None:
            q = q @ R
        q = np.abs(q) - half
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - worn
    return f


def robe(rows, folds=(), back=0.0, floor=None):
    """Cloth hanging round an upright line: `rows` of (height, half its width, half its depth, middle x, middle z) from the hem
    up; `folds` of (how many round it, their depth at the hem and at the top, a start, a twist a metre)."""
    rows = A([list(r) + [0.0] * (5 - len(r)) for r in rows], float)
    y0, y1 = rows[0, 0], rows[-1, 0]

    def f(p):
        y = np.clip(p[:, 1], y0, y1)
        rx, rz, cx, cz = (np.interp(y, rows[:, 0], rows[:, k]) for k in (1, 2, 3, 4))
        x, z = (p[:, 0] - cx) / rx, (p[:, 2] - cz) / rz
        rr, a = np.hypot(x, z), np.arctan2(x, -z)
        s = (y - y0) / max(y1 - y0, 1e-6)
        wave = np.zeros(len(p))
        for n, low, high, start, twist in folds:
            wave += (low + (high - low) * s ** 0.7) * (np.abs(np.cos(a * n / 2 + start + twist * y)) ** 0.8 - 0.62) * 1.5
        d = (rr - 1 - wave) * np.minimum(rx, rz) * 0.75
        return np.maximum(d, np.maximum(y0 - p[:, 1], p[:, 1] - y1) * 0.9)
    return f


def minus(f, g):
    return lambda p: np.maximum(f(p), -g(p))


def within(f, g):
    return lambda p: np.maximum(f(p), g(p))


def melt(*fk):
    """Several shapes run together: (shape, over how many metres)."""
    def f(p):
        total = None
        for g, k in fk:
            d = g(p)
            if total is None:
                total = d
                continue
            h = np.clip(0.5 + 0.5 * (total - d) / k, 0, 1)
            total = total * (1 - h) + d * h - k * h * (1 - h)
        return total
    return f


def carved(f, g, k):
    """A shape with another pressed into it, its rim soft over k."""
    def out(p):
        a, b = f(p), -g(p)
        h = np.clip(0.5 - 0.5 * (a - b) / k, 0, 1)
        return a * (1 - h) + b * h + k * h * (1 - h)
    return out


def moved(f, by=(0, 0, 0), R=None, s=1.0):
    by = A(by, float)
    R = np.eye(3) if R is None else R
    return lambda p: f(((p - by) @ R) / s) * s


def place(parts, by=(0, 0, 0), yaw=0.0, s=1.0, pitch=0.0, roll=0.0):
    R = turned(yaw, pitch, roll)
    mark = lambda e: (R @ e[0] * s + A(by, float), R @ e[1], e[2] * s)
    return [(m, mark(f) if m in MARKS else moved(f, by, R, s), k * s) for m, f, k in parts]


# ---------------------------------------------------------------- people, 1 m high, looking to -z
def head(at=(0, 0.925, 0), look=(0, 0, 0), hair="short", beard=0.0, child=False):
    """A head round `at`. `hair`: short, long, tonsure, veil, hood, mitre, crown (over long hair), bare."""
    R = turned(*look)
    out = [("head", (A(at, float) + R @ A((0, 0.012, 0)), R @ A((0, 0, -1.0)), 0.082), 0)]

    def put(mat, f, k=0.008):
        out.append((mat, moved(f, at, R), k))
    w = 1.12 if child else 1.0
    fat = 1.25 if child else 1.0
    face = melt((egg((0, 0.006, 0.004), (0.042 * w, 0.053, 0.05)), 0.01), (egg((0, -0.026, -0.011), (0.031 * w, 0.032, 0.035)), 0.016), (egg((0, -0.043, -0.032), (0.0125, 0.0095, 0.0115)), 0.012),
                (egg((0, 0.0165, -0.039), (0.032, 0.0065, 0.0095)), 0.01), *[(egg((q * 0.022, -0.0125, -0.0335), (0.0135 * fat, 0.0125, 0.0135)), 0.012) for q in (-1, 1)])
    for q in (-1, 1):                                                                       # the eyes lie deep, their lids over them
        face = carved(face, egg((q * 0.0185, 0.0045, -0.0505), (0.0125, 0.0078, 0.0095)), 0.006)
        face = melt((face, 0.0), (egg((q * 0.0185, 0.0035, -0.0395), (0.0092, 0.0068, 0.0072)), 0.003))
    face = melt((face, 0.0), (rod((0, 0.008, -0.0425), (0, -0.0135, -0.0535), 0.0042, 0.0066), 0.005), (egg((0, -0.0155, -0.0485), (0.0098, 0.0042, 0.0062)), 0.004),
                (egg((0, -0.0275, -0.0445), (0.0125, 0.0032, 0.0052)), 0.003), (egg((0, -0.0335, -0.0435), (0.0105, 0.0032, 0.0052)), 0.003))
    put("skin", face, 0.01)
    for q in (-1, 1):
        put("skin", egg((q * 0.043 * w, 0.0, 0.004), (0.006, 0.014, 0.009)), 0.004)          # the ears
        out.append(("eye", (A(at, float) + R @ A((q * 0.0186, 0.0030, -0.0468)), R @ A((q * 0.18, -0.05, -1.0)), 0.0043), 0))
    if hair in ("short", "long", "tonsure", "crown", "bare"):
        cap = egg((0, 0.014, 0.012), (0.0485 * w, 0.052, 0.054))
        cap = minus(cap, block((0, -0.022, -0.052), (0.034, 0.045, 0.045), worn=0.02))
        if hair == "tonsure":
            cap = minus(cap, block((0, 0.075, 0.012), (0.033, 0.032, 0.036), worn=0.014))
        if hair != "bare":
            put("hair", cap, 0.004)
        if hair in ("long", "crown"):
            for s in (-1, 1):
                put("hair", rod((s * 0.038, 0.01, 0.016), (s * 0.047, -0.085, 0.012), 0.017, 0.013), 0.012)
            put("hair", rod((0, 0.0, 0.036), (0, -0.1, 0.036), 0.034, 0.03), 0.014)
    if beard:
        put("hair", egg((0, -0.047 - 0.02 * beard, -0.029), (0.031, 0.021 + 0.03 * beard, 0.0245)), 0.006)
        put("hair", rod((-0.017, -0.0235, -0.045), (0.017, -0.0235, -0.045), 0.0055), 0.004)
        for s in (-1, 1):
            put("hair", rod((s * 0.036, 0.0, -0.008), (s * 0.028, -0.04, -0.018), 0.011, 0.014), 0.008)
    if hair in ("veil", "hood"):
        shell = egg((0, 0.008, 0.012), (0.057, 0.062, 0.062))
        shell = minus(shell, egg((0, -0.012, -0.05), (0.0365, 0.052, 0.055)))
        put("veil" if hair == "veil" else "cloak", shell, 0.004)
        put("veil" if hair == "veil" else "cloak", rod((0, -0.02, 0.03), (0, -0.1, 0.034), 0.05, 0.062), 0.02)
        for s in (-1, 1):
            put("veil" if hair == "veil" else "cloak", rod((s * 0.045, 0.0, 0.004), (s * 0.06, -0.095, -0.012), 0.014, 0.02), 0.014)
    if hair == "mitre":
        put("white", egg((0, 0.02, 0.008), (0.05, 0.036, 0.054)), 0.004)
        two = within(egg((0, 0.05, 0.0), (0.053, 0.096, 0.036)), block((0, 0.085, 0), (0.06, 0.066, 0.05)))
        put("white", minus(two, block((0, 0.14, 0), (0.07, 0.045, 0.008))), 0.004)
        for q in (-1, 1):
            put("gold", rod((q * 0.018, 0.02, 0.05), (q * 0.024, -0.12, 0.066), 0.0085), 0.003)
        put("gold", within(egg((0, 0.022, 0.008), (0.0575, 0.06, 0.061)), block((0, 0.032, 0.008), (0.08, 0.0095, 0.08), worn=0.002)), 0.002)
        put("gold", block((0, 0.08, -0.032), (0.0045, 0.05, 0.006)), 0.002)
    if hair == "crown":
        ring = minus(within(rod((0, 0.0, 0.006), (0, 0.1, 0.006), 0.049), block((0, 0.05, 0.006), (0.1, 0.0115, 0.1), worn=0.002)), rod((0, 0.056, 0.006), (0, 0.2, 0.006), 0.036))
        put("gold", ring, 0.002)
        for i in range(6):
            a = i * math.pi / 3
            put("gold", rod((0.039 * math.sin(a), 0.058, 0.006 - 0.039 * math.cos(a)), (0.042 * math.sin(a), 0.082, 0.006 - 0.042 * math.cos(a)), 0.006, 0.003), 0.003)
    return out


def hand(at, way, flat=(1, 0, 0), child=False):
    """A hand at the wrist `at`, its fingers along `way`; `flat`: across the palm."""
    way, flat = A(way, float), A(flat, float)
    way /= np.linalg.norm(way)
    flat = flat - way * (flat @ way)
    flat /= np.linalg.norm(flat)
    R = np.stack([flat, way, np.cross(flat, way)], 1)
    at = A(at, float)
    s = 0.8 if child else 1.0
    out = [("hand", (at + way * 0.03 * s, way, 0.036 * s), 0), ("skin", egg(at + way * 0.016 * s, (0.0155 * s, 0.021 * s, 0.0085 * s), R), 0.006)]
    for i, q in enumerate((-0.011, -0.0036, 0.0036, 0.011)):
        out.append(("skin", rod(at + way * 0.026 * s + flat * q * s, at + way * (0.05 - 0.004 * abs(i - 1.4)) * s + flat * q * 1.05 * s, 0.0046 * s, 0.0038 * s), 0.002))
    out.append(("skin", rod(at + way * 0.012 * s + flat * 0.013 * s, at + way * 0.034 * s + flat * 0.021 * s, 0.0052 * s, 0.0042 * s), 0.003))
    return out


def person(right=((-0.13, 0.62, -0.02), (-0.06, 0.6, -0.12)), left=((0.13, 0.62, -0.02), (0.06, 0.6, -0.12)), way=((0.3, 0.2, -1), (-0.3, 0.2, -1)), look=(0, 6, 0), hair="short",
           beard=0.0, cloak=True, wide=1.0, folds=1.0, kneel=False, sleeve=1.0, hands=True, lean=0.0, belt=True):
    """Someone in a long robe. `right`, `left`: elbow and wrist (its own right is at -x); `way`: where the fingers point."""
    down = 0.29 if kneel else 0.0
    out = []

    def y(v):
        return v - down
    if kneel:                                          # on both knees: the robe runs out behind over the feet
        rows = [(0.0, 0.118 * wide, 0.2, 0, 0.07), (0.05, 0.112 * wide, 0.185, 0, 0.06), (0.12, 0.105 * wide, 0.13, 0, 0.025), (0.2, 0.1 * wide, 0.092, 0, 0.002), (y(0.56), 0.092 * wide, 0.076, 0, 0),
                (y(0.7), 0.105 * wide, 0.075, 0, lean), (y(0.79), 0.088 * wide, 0.058, 0, lean), (y(0.835), 0.045, 0.045, 0, lean)]
        out.append(("robe", egg((0, 0.045, 0.2), (0.085, 0.045, 0.085)), 0.03))
    else:
        rows = [(0.0, 0.142 * wide, 0.118, 0, 0.01), (0.03, 0.136 * wide, 0.115, 0, 0.01), (0.2, 0.118 * wide, 0.1), (0.42, 0.106 * wide, 0.088), (0.56, 0.092 * wide, 0.075), (0.7, 0.105 * wide, 0.075, 0, lean),
                (0.79, 0.088 * wide, 0.058, 0, lean), (0.835, 0.045, 0.045, 0, lean)]
        for s in (-1, 1):                              # the feet under the hem
            out.append(("skin", egg((s * 0.045, 0.012, -0.112), (0.021, 0.014, 0.04), turned(-s * 9)), 0.004))
    pleats = [(9, 0.1 * folds, 0.016, 0.4, 1.7), (15, 0.045 * folds, 0.01, 1.3, -3.0), (4, 0.035 * folds, 0.012, 2.0, 0.8)]
    out.append(("robe", robe(rows, pleats), 0.02))
    if belt:                                           # a band round the waist, its end hanging down in front
        round_it = within(robe([(r[0], r[1] + 0.009, r[2] + 0.009, *r[3:]) for r in rows], pleats), block((0, y(0.568), 0), (0.3, 0.0125, 0.3)))
        out.append((belt if belt == "gold" else "cloak", round_it, 0.003))
    sh = 0.086 * wide
    out.append(("robe", rod((-sh, y(0.782), lean), (sh, y(0.782), lean), 0.041), 0.025))
    out.append(("skin", rod((0, y(0.82), lean), (0, y(0.89), lean * 1.4 - 0.002), 0.026, 0.025), 0.012))
    for s, (elbow, wrist), w in ((-1, right, way[0]), (1, left, way[1])):
        e, h = A(elbow, float) - [0, down, 0], A(wrist, float) - [0, down, 0]
        out.append(("robe", rod((s * sh * 1.05, y(0.775), lean), e, 0.037, 0.033), 0.02))
        t = h - e
        t /= np.linalg.norm(t)
        out.append(("robe", rod(e, h - t * 0.012, 0.031, 0.034 * sleeve), 0.016))
        drop = h - t * 0.05 - A([0, 0.045 * sleeve, 0])                                     # the sleeve hangs open under the wrist
        out.append(("robe", rod(h - t * 0.03, drop, 0.026 * sleeve, 0.012), 0.02))
        if hands:
            out += hand(h, w, (1, 0, 0) if abs(A(w, float)[0]) < 0.9 else (0, 1, 0))
    if cloak:                                          # over the shoulders, open in front, falling behind
        rows = [(0.02, 0.168 * wide, 0.135, 0, 0.028), (0.3, 0.145 * wide, 0.118, 0, 0.022), (0.6, 0.132 * wide, 0.098, 0, 0.014), (0.75, 0.128 * wide, 0.08, 0, 0.006 + lean), (0.8, 0.1 * wide, 0.066, 0, 0.004 + lean),
                (0.845, 0.05, 0.05, 0, 0.004 + lean)]
        if kneel:
            rows = [(0.0, 0.14 * wide, 0.225, 0, 0.09), (0.12, 0.13 * wide, 0.17, 0, 0.06), (y(0.6), 0.125 * wide, 0.1, 0, 0.018), (y(0.75), 0.122 * wide, 0.08, 0, 0.006 + lean), (y(0.8), 0.1 * wide, 0.066, 0, 0.004 + lean),
                    (y(0.845), 0.05, 0.05, 0, 0.004 + lean)]
        if cloak == "over":                            # from its left shoulder across to its right hip, gathered over the arm
            cape = robe([(r[0], r[1] * 0.94, r[2] * 1.06, *r[3:]) for r in rows], [(11, 0.085 * folds, 0.05, 1.0, 9.0), (17, 0.035 * folds, 0.02, 0.2, 13.0)])
            above, below = (lambda p: -(p[:, 1] - y(0.665) - 1.5 * p[:, 0]) / 1.8), (lambda p: (p[:, 1] - max(0.0, y(0.2)) - 0.55 * p[:, 0]) / 1.14)
            out.append(("cloak", minus(cape, lambda p: np.maximum(p[:, 2] - 0.012, np.minimum(above(p), below(p)))), 0.008))
        else:
            cape = robe(rows, [(8, 0.085 * folds, 0.012, 1.0, 1.2), (13, 0.045 * folds, 0.008, 0.2, -2.2)])
            opening = lambda more: robe([(0.0 - 0.02, 0.085 + more, 0.3, 0, -0.27), (y(0.5), 0.06 + more, 0.3, 0, -0.3), (y(0.72), 0.02 + more, 0.3, 0, -0.32), (y(0.79), 0.004 + more, 0.3, 0, -0.34)])
            out.append(("cloak", minus(cape, opening(0.0)), 0.008))
            if cloak == "cope":
                rim = robe([(r[0], r[1] + 0.004, r[2] + 0.004, *r[3:]) for r in rows], [(8, 0.085 * folds, 0.012, 1.0, 1.2), (13, 0.045 * folds, 0.008, 0.2, -2.2)])
                out.append(("gold", minus(within(rim, opening(0.016)), opening(0.0)), 0.003))
    out += head((0, y(0.925), lean * 1.8), look, hair, beard)
    return out


def staff(x, z, y0, y1, top="plain", mat="wood"):
    out = [(mat, rod((x, y0, z), (x, y1, z), 0.0075), 0.002)]
    if top == "crook":
        pts = [(0, 0), (0.012, 0.03), (0.035, 0.05), (0.062, 0.043), (0.07, 0.017), (0.055, -0.004), (0.036, 0.004)]
        out += [("gold", rod((x + a[0], y1 + a[1], z), (x + b[0], y1 + b[1], z), 0.0085, 0.007), 0.004) for a, b in zip(pts, pts[1:])]
        out.append(("gold", egg((x, y1 - 0.004, z), (0.014, 0.01, 0.014)), 0.003))
    if top == "cross":
        out += [(mat, rod((x, y1 - 0.01, z), (x, y1 + 0.09, z), 0.006), 0.002), (mat, rod((x - 0.032, y1 + 0.05, z), (x + 0.032, y1 + 0.05, z), 0.006), 0.002)]
    if top == "tau":
        out.append((mat, rod((x - 0.045, y1, z), (x + 0.045, y1, z), 0.0095), 0.003))
    if top == "lily":
        for i, (dx, dy, dz) in enumerate(((0, 0.045, 0), (-0.025, 0.02, -0.008), (0.024, 0.012, -0.01), (0.004, -0.012, -0.022))):
            c = A((x + dx, y1 + dy, z + dz))
            out.append(("leaf", rod((x, y1 - 0.03, z), c, 0.004), 0.002))
            for j in range(5):
                a = j * 2 * math.pi / 5 + i
                out.append(("white", rod(c, c + A((0.017 * math.cos(a), 0.017, 0.017 * math.sin(a))), 0.0055, 0.003), 0.002))
        out += [("leaf", rod((x, y1 - 0.12 - 0.07 * j, z), (x + (-1) ** j * 0.03, y1 - 0.06 - 0.07 * j, z - 0.012), 0.005, 0.002), 0.002) for j in range(3)]
    return out


def book(at, R=None, s=1.0):
    return [("dark", block(at, (0.034 * s, 0.045 * s, 0.013 * s), R), 0.002), ("white", block(at, (0.036 * s, 0.041 * s, 0.0085 * s), R, 0.002), 0.001)]


def palm(a, b, n=7):
    a, b = A(a, float), A(b, float)
    side = np.cross(b - a, (0, 0, 1.0))
    side /= np.linalg.norm(side)
    up = (b - a) / np.linalg.norm(b - a)
    out = [("leaf", rod(a, b, 0.006, 0.003), 0.002)]
    for i in range(n):
        p = a + (b - a) * (0.35 + 0.65 * i / n)
        for s in (-1, 1):
            out.append(("leaf", rod(p, p + (side * s * 0.8 + up * 0.8) * 0.05 * (1.15 - i / n), 0.006, 0.0025), 0.003))
    return out


def wings(y=0.72, s=1.0, spread=0.15, up=0.2):
    """A pair of half-folded wings: three rows of flat feathers from a round bow, the long ones underneath."""
    out = []
    for g in (-1, 1):
        root = A((g * 0.03, y, 0.075))
        bow = lambda t, g=g, root=root: root + A((g * spread * s * math.sin(t * 1.75), up * s * (1.05 * t ** 0.8 if t < 0.75 else 0.835 - (t - 0.75) * 0.7), 0.02 * t))
        for row, (n, long, wide, back) in enumerate(((9, 0.40, 0.030, 0.016), (8, 0.24, 0.029, 0.006), (7, 0.125, 0.027, -0.004))):
            for i in range(n):
                t = i / (n - 1)
                a = math.radians(-86 + 44 * t ** 1.5)
                way = A((g * math.cos(a), math.sin(a), 0.02))
                way /= np.linalg.norm(way)
                ln = long * s * (0.62 + 0.38 * math.sin(math.pi * (0.25 + 0.6 * t)))
                across = np.cross(way, (0, 0, 1.0))
                R = np.stack([across / np.linalg.norm(across), way, np.cross(across, way)], 1)
                out.append(("white", egg(bow(t) + way * ln * 0.46 + A((0, 0, back)), (wide * s, ln * 0.54, 0.0085 * s), R), 0.0025))
        for i in range(7):
            out.append(("white", rod(bow(i / 7), bow((i + 1) / 7), 0.024 * s, 0.022 * s), 0.01))
    return out


# ---------------------------------------------------------------- animals, in metres of a figure 1 m high
def goose(s=1.0):
    p = [("white", egg((0, 0.115, 0.01), (0.052, 0.05, 0.095), turned(0, -12)), 0.02), ("white", rod((0, 0.13, 0.085), (0, 0.15, 0.13), 0.028, 0.008), 0.015),
         ("white", rod((0, 0.14, -0.06), (0, 0.21, -0.085), 0.026, 0.017), 0.02), ("white", rod((0, 0.21, -0.085), (0, 0.262, -0.075), 0.017, 0.0165), 0.01), ("white", egg((0, 0.275, -0.085), (0.0165, 0.018, 0.026)), 0.008),
         ("gold", rod((0, 0.273, -0.105), (0, 0.264, -0.142), 0.0105, 0.006), 0.003)]
    for g in (-1, 1):
        p += [("white", egg((g * 0.046, 0.125, 0.025), (0.014, 0.034, 0.08), turned(g * 5, -14)), 0.006), ("gold", rod((g * 0.022, 0.075, 0.005), (g * 0.024, 0.008, -0.005), 0.007), 0.004),
              ("gold", egg((g * 0.026, 0.006, -0.022), (0.02, 0.006, 0.026)), 0.003)]
    return [(m, moved(f, s=s), k * s) for m, f, k in p]


def beast(long, tall, girth, head_at, head_r, muzzle, legs=0.03, mat="fur", horns=0.0, ears=0.05, lying=False, tail=0.2, neck=0.06, dark=None, upright=False):
    """An animal on four legs looking to -z: its body's length, its back's height, its thickness; `head_at` (y, z)."""
    y, h = (tall - girth) * (0.42 if lying else 1.0), girth
    out = [(mat, egg((0, y, -long * 0.22), (h * 0.92, h, long * 0.32)), h * 0.5), (mat, egg((0, y - h * 0.03, long * 0.2), (h * 0.95, h * 0.98, long * 0.33)), h * 0.5)]
    hy, hz = head_at
    out.append((mat, rod((0, y + h * 0.35, -long * 0.42), (0, hy, hz + head_r), neck * 1.25, neck), 0.05))
    out.append((mat, egg((0, hy, hz), (head_r * 0.8, head_r, head_r * 1.15)), 0.03))
    out.append((dark or mat, rod((0, hy - head_r * 0.25, hz - head_r * 0.6), (0, hy - head_r * 0.75, hz - head_r * 0.7 - muzzle), head_r * 0.62, head_r * 0.45), 0.03))
    for s in (-1, 1):
        way = A((s * (0.45 if upright else 1.0), 0.9 if upright else 0.05, 0.12))                # its ears: leaves, up or out to the side
        way /= np.linalg.norm(way)
        face = np.cross(way, (s * 1.0, 0.0, 0.0) if upright else (0, 1.0, 0))
        face /= np.linalg.norm(face)
        out.append((mat, egg(A((s * head_r * 0.55, hy + head_r * 0.7, hz + head_r * 0.35)) + way * ears * 0.55, (ears * 0.2, ears * 0.62, ears * 0.1), np.stack([np.cross(way, face), way, face], 1)), head_r * 0.12))
        if horns:
            out += [("straw", rod((s * head_r * 0.4, hy + head_r * 0.8, hz + 0.01), (s * (head_r * 0.6 + horns * 0.8), hy + head_r * 0.95 + horns * 0.12, hz - 0.01), 0.021, 0.017), 0.008),
                    ("straw", rod((s * (head_r * 0.6 + horns * 0.8), hy + head_r * 0.95 + horns * 0.12, hz - 0.01), (s * (head_r * 0.6 + horns * 1.0), hy + head_r + horns * 0.6, hz - 0.05), 0.017, 0.005), 0.006)]
        for z, back in ((-long * 0.36, 0), (long * 0.38, 1)):
            if lying:
                out += [(mat, egg((s * h * 0.8, y * 0.6, z), (h * 0.35, h * 0.6, h * 0.62)), h * 0.12), (mat, rod((s * h * 0.95, legs, z + 0.03 * long), (s * h * 0.8, legs * 0.9, z - (0.17 if not back else 0.14) * long), legs, legs * 0.8), h * 0.05)]
            else:
                out += [(mat, rod((s * h * 0.6, y - h * 0.35, z), (s * h * 0.62, (y - h) * 0.55, z + 0.012), legs * 1.7, legs), 0.04), (mat, rod((s * h * 0.62, (y - h) * 0.55, z + 0.012), (s * h * 0.62, 0.03, z), legs, legs * 0.78), 0.01),
                        ("dark", rod((s * h * 0.62, 0.0, z - 0.004), (s * h * 0.62, 0.028, z), legs * 1.05, legs * 0.85), 0.004)]
    out.append((mat, rod((0, y + h * 0.55, long * 0.5), (0.01, y + h * 0.55 - tail, long * 0.56), 0.013, 0.02), 0.02))
    return out


# ---------------------------------------------------------------- the figures
def figures():
    f = {}
    holding = ((-0.135, 0.6, -0.01), (-0.115, 0.66, -0.115))
    # The consoles in the nave: known by what they hold.
    f["bishop"] = person(right=((-0.15, 0.63, -0.02), (-0.125, 0.74, -0.11)), left=((0.14, 0.61, 0.0), (0.135, 0.665, -0.105)), way=((0.1, 1, -0.15), (0, 0.6, -0.5)), hair="mitre", beard=0.55, cloak="cope", belt="gold") + staff(0.142, -0.13, 0.0, 0.99, "crook", "gold")
    f["monk"] = person(right=((-0.135, 0.6, -0.01), (-0.085, 0.645, -0.12)), left=((0.13, 0.6, 0.0), (0.045, 0.6, -0.125)), way=((0.3, 0.9, -0.2), (-1, 0.2, -0.1)), hair="tonsure", cloak=False) + \
        staff(-0.082, -0.142, 0.52, 0.83, "lily", "leaf") + book((0.035, 0.63, -0.128), turned(-12, -14)) + [("wood", rod((0.03, 0.56, -0.08), (0.045, 0.2, -0.118), 0.005), 0.002)]
    f["martyr"] = person(right=((-0.135, 0.6, -0.01), (-0.075, 0.665, -0.115)), left=((0.135, 0.595, 0.0), (0.115, 0.5, -0.1)), way=((0.2, 0.9, -0.2), (0.1, -0.7, -0.6)), hair="crown", wide=0.94) + \
        palm((-0.072, 0.6, -0.13), (-0.105, 0.93, -0.1)) + [("wood", minus(rod((0.13, 0.2, -0.126), (0.13, 0.2, -0.1), 0.115), rod((0.13, 0.2, -0.4), (0.13, 0.2, 0.2), 0.09)), 0.004)] + \
        [("wood", rod((0.13, 0.2, -0.113), (0.13 + 0.1 * math.cos(a), 0.2 + 0.1 * math.sin(a), -0.113), 0.0075), 0.003) for a in np.arange(8) * math.pi / 4]
    f["joseph"] = person(right=holding, left=((0.135, 0.595, 0.0), (0.075, 0.545, -0.12)), way=((0.2, 0.7, -0.5), (-0.4, 0.0, -0.8)), hair="short", beard=0.75, cloak="over") + staff(-0.117, -0.142, 0.0, 0.88, "lily") + \
        [("wood", block((0.06, 0.53, -0.155), (0.008, 0.085, 0.004)), 0.001), ("wood", block((0.09, 0.45, -0.155), (0.036, 0.008, 0.004)), 0.001)]
    f["hermit"] = person(right=((-0.14, 0.61, -0.01), (-0.125, 0.665, -0.105)), left=((0.13, 0.6, 0.0), (0.05, 0.61, -0.125)), way=((0.1, 0.7, -0.5), (-1, 0.1, -0.2)), hair="hood", beard=1.0) + staff(-0.128, -0.132, 0.0, 0.86, "tau") + \
        book((0.045, 0.645, -0.135), turned(-10, -15)) + place(beast(0.3, 0.165, 0.052, (0.105, -0.185), 0.036, 0.024, 0.014, "skin", ears=0.03, tail=0.03, neck=0.036), (0.14, 0.0, -0.13), 62)
    f["roses"] = person(right=((-0.13, 0.59, -0.02), (-0.045, 0.6, -0.125)), left=((0.13, 0.59, -0.02), (0.045, 0.575, -0.13)), way=((1, 0.3, -0.2), (-1, 0.3, -0.2)), hair="veil") + \
        [("flower", egg((x, y, z), (0.018, 0.016, 0.018)), 0.003) for x, y, z in ((-0.03, 0.635, -0.15), (0.0, 0.655, -0.155), (0.03, 0.635, -0.153), (-0.012, 0.625, -0.17), (0.018, 0.618, -0.168), (0.045, 0.655, -0.135), (-0.045, 0.662, -0.135))] + \
        [("leaf", egg((x, y, z), (0.02, 0.008, 0.012)), 0.003) for x, y, z in ((-0.05, 0.625, -0.15), (0.052, 0.622, -0.15), (0.005, 0.605, -0.165))] + [("wood", rod((0.0, 0.65, -0.142), (0.002, 0.79, -0.095), 0.006), 0.002), ("wood", rod((-0.03, 0.74, -0.112), (0.034, 0.74, -0.112), 0.006), 0.002)]
    f["baptist"] = person(right=((-0.14, 0.62, 0.0), (-0.135, 0.7, -0.105)), left=((0.13, 0.6, -0.01), (0.05, 0.58, -0.125)), way=((0.1, 0.8, -0.4), (-0.9, 0.0, -0.4)), hair="long", beard=0.7, sleeve=0.7, cloak="over", belt=True) + staff(-0.135, -0.13, 0.0, 0.92, "cross") + \
        place(beast(0.17, 0.12, 0.042, (0.115, -0.105), 0.024, 0.014, 0.0105, "white", ears=0.024, tail=0.03, neck=0.024, lying=True), (0.065, 0.585, -0.15), 78)
    f["patron"] = person(right=((-0.135, 0.595, -0.01), (-0.07, 0.62, -0.12)), left=((0.135, 0.59, 0.0), (0.12, 0.485, -0.105)), way=((0.7, 0.5, -0.3), (0.1, -0.6, -0.7)), hair="veil", look=(-8, 12, 3)) + \
        [("straw", egg((x, y, z), (0.03, 0.021, 0.022)), 0.003) for x, y, z in ((-0.045, 0.665, -0.145), (-0.09, 0.668, -0.135), (-0.066, 0.698, -0.138))] + place(goose(0.95), (0.135, 0.0, -0.13), 24) + place(goose(0.8), (-0.155, 0.0, -0.1), -38)
    f["mary"] = person(right=((-0.14, 0.61, 0.0), (-0.07, 0.6, -0.12)), left=((0.14, 0.6, -0.01), (0.06, 0.575, -0.13)), way=((0.8, 0.5, -0.2), (-0.8, 0.2, -0.3)), hair="veil", look=(-14, 10, -4)) + child((0.055, 0.6, -0.125), 0.4) + \
        [("gold", minus(within(rod((0, 0.9, 0.006), (0, 1.1, 0.006), 0.043), block((0, 0.995, 0.006), (0.1, 0.012, 0.1), worn=0.002)), rod((0, 0.996, 0.006), (0, 1.1, 0.006), 0.029)), 0.002)] + \
        [("gold", rod((0.035 * math.sin(a), 1.0, 0.006 - 0.035 * math.cos(a)), (0.039 * math.sin(a), 1.024, 0.006 - 0.039 * math.cos(a)), 0.0065, 0.004), 0.003) for a in np.arange(6) * math.pi / 3]
    f["christ"] = person(right=((-0.165, 0.63, -0.02), (-0.215, 0.6, -0.13)), left=((0.165, 0.63, -0.02), (0.215, 0.6, -0.13)), way=((-0.35, -0.45, -0.8), (0.35, -0.45, -0.8)), hair="long", beard=0.45, look=(0, 9, 0), cloak="over")
    f["john"] = person(right=((-0.125, 0.6, -0.02), (-0.03, 0.665, -0.105)), left=((0.13, 0.595, -0.01), (0.07, 0.6, -0.125)), way=((0.7, 0.6, 0.1), (-0.5, 0.6, -0.4)), hair="long", look=(10, -8, 4), cloak="over") + book((0.075, 0.655, -0.125), turned(-14, -16))
    f["mourner"] = person(right=((-0.115, 0.6, -0.03), (-0.012, 0.675, -0.11)), left=((0.115, 0.6, -0.03), (0.012, 0.675, -0.11)), way=((0.35, 0.95, -0.1), (-0.35, 0.95, -0.1)), hair="veil", look=(-10, 14, 5))
    f["praying"] = person(right=((-0.115, 0.6, -0.03), (-0.01, 0.68, -0.11)), left=((0.115, 0.6, -0.03), (0.01, 0.68, -0.11)), way=((0.12, 1, -0.2), (-0.12, 1, -0.2)), hair="short", cloak=False)
    f["angel"] = person(right=((-0.13, 0.63, -0.04), (-0.06, 0.66, -0.15)), left=((0.13, 0.63, -0.04), (0.06, 0.66, -0.15)), way=((0.4, 0.3, -0.8), (-0.4, 0.3, -0.8)), hair="long", cloak=False, belt="gold") + wings()
    f["angel_kneel"] = person(right=((-0.115, 0.6, -0.03), (-0.01, 0.69, -0.11)), left=((0.115, 0.6, -0.03), (0.01, 0.69, -0.11)), way=((0.12, 1, -0.2), (-0.12, 1, -0.2)), hair="long", cloak=False, kneel=True, look=(0, 14, 0)) + wings(0.44)
    # The crucified: a man at rest, arms along the beam, a cloth round the hips. No wounds.
    out = [("skin", rod((0, 0.5, 0), (0, 0.6, -0.004), 0.066, 0.058), 0.03), ("skin", egg((0, 0.71, -0.004), (0.088, 0.11, 0.055)), 0.03), ("skin", rod((0, 0.79, 0.0), (0, 0.86, -0.012), 0.027), 0.016), ("skin", rod((-0.1, 0.79, 0.0), (0.1, 0.79, 0.0), 0.034), 0.025)]
    for s in (-1, 1):
        out += [("skin", rod((s * 0.105, 0.795, 0.002), (s * 0.25, 0.845, 0.012), 0.031, 0.024), 0.016), ("skin", rod((s * 0.25, 0.845, 0.012), (s * 0.4, 0.885, 0.018), 0.024, 0.017), 0.012)] + hand((s * 0.4, 0.885, 0.016), (s, 0.3, 0), (0, 1, 0))
        out += [("skin", rod((s * 0.035, 0.47, 0.0), (s * 0.03 + 0.012, 0.27, -0.045), 0.046, 0.033), 0.02), ("skin", rod((s * 0.03 + 0.012, 0.27, -0.045), (s * 0.014, 0.055, 0.0), 0.031, 0.019), 0.014), ("skin", egg((s * 0.012, 0.02, -0.022), (0.018, 0.036, 0.016), turned(0, 24)), 0.01)]
        out.append(("skin", egg((s * 0.04, 0.735, -0.045), (0.04, 0.03, 0.016)), 0.018))
    out.append(("white", robe([(0.385, 0.09, 0.072, 0.004, -0.012), (0.47, 0.082, 0.066), (0.52, 0.075, 0.062)], [(9, 0.08, 0.05, 0.4, 5.0), (15, 0.04, 0.02, 1.0, -4.0)]), 0.008))
    out.append(("white", rod((0.075, 0.5, -0.01), (0.1, 0.37, -0.012), 0.022, 0.012), 0.012))
    f["corpus"] = out + head((0.012, 0.915, -0.03), (-12, 26, 14), "long", 0.5)
    # The crib.
    f["crib_mary"] = person(right=((-0.11, 0.6, -0.05), (-0.012, 0.665, -0.13)), left=((0.11, 0.6, -0.05), (0.012, 0.665, -0.13)), way=((0.12, 1, -0.3), (-0.12, 1, -0.3)), hair="veil", kneel=True, look=(0, 24, 0), lean=-0.012)
    f["crib_joseph"] = person(right=((-0.14, 0.62, 0.0), (-0.13, 0.7, -0.105)), left=((0.13, 0.6, -0.01), (0.09, 0.58, -0.13)), way=((0.1, 0.8, -0.4), (-0.4, -0.2, -0.8)), hair="short", beard=0.8, look=(8, 18, 0), cloak="over") + staff(-0.132, -0.13, 0.0, 0.97)
    f["crib_child"] = [("white", egg((0, 0.045, 0.02), (0.05, 0.035, 0.115)), 0.02), ("white", rod((0, 0.055, 0.0), (0, 0.05, 0.12), 0.036, 0.025), 0.016)] + place(head((0, 0, 0), (0, 0, 0), "bare", child=True), (0, 0.075, -0.115), 0, 0.92, -78) + \
        [("skin", rod((s * 0.04, 0.07, -0.05), (s * 0.085, 0.1, -0.085), 0.0145, 0.011), 0.008) for s in (-1, 1)] + [("skin", egg((s * 0.09, 0.108, -0.092), (0.011, 0.014, 0.011)), 0.004) for s in (-1, 1)]
    f["shepherd"] = person(right=((-0.15, 0.67, -0.02), (-0.085, 0.76, -0.085)), left=((0.15, 0.67, -0.02), (0.085, 0.76, -0.085)), way=((0.3, 0.8, -0.2), (-0.3, 0.8, -0.2)), hair="short", beard=0.4, cloak=False, sleeve=0.7) + \
        place(beast(0.2, 0.13, 0.045, (0.09, -0.135), 0.025, 0.016, 0.01, "white", ears=0.024, tail=0.03, neck=0.026, lying=True), (0.0, 0.8, 0.045), 90) + [("cloak", egg((0, 0.965, 0.006), (0.062, 0.022, 0.066)), 0.006), ("cloak", egg((0, 0.985, 0.012), (0.04, 0.026, 0.044)), 0.01)]
    f["shepherd_kneel"] = person(right=((-0.125, 0.6, -0.04), (-0.04, 0.63, -0.14)), left=((0.125, 0.6, -0.04), (0.04, 0.63, -0.14)), way=((0.5, 0.5, -0.6), (-0.5, 0.5, -0.6)), hair="short", kneel=True, look=(0, 16, 0), sleeve=0.7) + \
        [("straw", egg((0, 0.35, -0.165), (0.055, 0.02, 0.045)), 0.004)]
    casket = [("gold", block((0, 0.635, -0.165), (0.04, 0.026, 0.028)), 0.002), ("gold", egg((0, 0.662, -0.165), (0.038, 0.02, 0.026)), 0.003)]
    both = dict(right=((-0.13, 0.6, -0.03), (-0.045, 0.61, -0.145)), left=((0.13, 0.6, -0.03), (0.045, 0.61, -0.145)), way=((0.7, 0.3, -0.5), (-0.7, 0.3, -0.5)))
    f["king_old"] = place(person(**both, hair="crown", beard=1.0, kneel=True, belt="gold", look=(0, 14, 0)), (0, 0, 0)) + [(m, moved(g, (0, -0.29, 0)), k) for m, g, k in casket]
    f["king_young"] = person(**both, hair="crown", belt="gold", cloak="cope") + casket
    jar = [("gold", egg((0, 0.65, -0.16), (0.034, 0.036, 0.034)), 0.003), ("gold", rod((0, 0.68, -0.16), (0, 0.72, -0.16), 0.014, 0.007), 0.006), ("gold", rod((0, 0.6, -0.16), (0, 0.615, -0.16), 0.026, 0.014), 0.006)]
    f["king_dark"] = person(**both, hair="crown", beard=0.3, belt="gold", look=(6, 6, 0), cloak="over") + jar
    f["ox"] = beast(1.15, 0.92, 0.28, (0.62, -0.93), 0.145, 0.165, 0.05, "fur", horns=0.19, ears=0.13, lying=True, tail=0.35, neck=0.185, dark="white")
    f["donkey"] = beast(0.84, 0.82, 0.19, (0.93, -0.63), 0.108, 0.155, 0.036, "fur", ears=0.23, tail=0.4, neck=0.092, dark="white", upright=True) + [("dark", rod((0, 0.9, -0.34), (0, 1.05, -0.56), 0.022, 0.02), 0.02)]
    f["sheep"] = beast(0.66, 0.56, 0.185, (0.53, -0.41), 0.062, 0.055, 0.021, "white", ears=0.06, tail=0.11, neck=0.08, dark="skin")
    f["sheep_lying"] = beast(0.66, 0.62, 0.185, (0.40, -0.41), 0.062, 0.055, 0.021, "white", ears=0.06, tail=0.06, neck=0.08, dark="skin", lying=True)
    f["goose"] = goose(1.0)
    # The pulpit's dove, wings out, seen from below; a winged head.
    f["dove"] = [("gold", egg((0, 0.0, 0.0), (0.055, 0.045, 0.13)), 0.02), ("gold", egg((0, 0.01, -0.145), (0.03, 0.03, 0.04)), 0.02), ("gold", rod((0, 0.004, -0.18), (0, -0.002, -0.2), 0.009, 0.003), 0.004)] + \
        [("gold", rod((s * 0.03, 0.01, -0.04 + 0.03 * i), (s * (0.36 - 0.035 * i), 0.05, -0.1 + 0.075 * i), 0.02, 0.012), 0.008) for s in (-1, 1) for i in range(6)] + [("gold", rod((0, 0, 0.1), (0.05 * i, 0.0, 0.26), 0.02, 0.014), 0.008) for i in (-1.4, -0.7, 0, 0.7, 1.4)]
    f["cherub"] = place(head((0, 0, 0), (0, 0, 0), "short", child=True), (0, 0.0, 0.0), 0, 1.0) + [("white", rod((s * 0.03, -0.045 - 0.012 * i, 0.012), (s * (0.17 - 0.028 * i), 0.012 - 0.036 * i, 0.02), 0.016, 0.01), 0.006) for s in (-1, 1) for i in range(4)]
    return f


def child(at, s):
    """A small child sitting on an arm, looking out, a hand up."""
    p = person(right=((-0.13, 0.66, -0.04), (-0.11, 0.78, -0.11)), left=((0.13, 0.6, -0.02), (0.07, 0.56, -0.13)), way=((0.0, 1, -0.2), (-0.4, 0.2, -0.8)), hair="short", cloak=False, kneel=True, look=(0, 0, 0), belt=False)
    return [(("white" if m == "robe" else m), g, k) for m, g, k in place(p, at, 14, s)]


# ---------------------------------------------------------------- from shapes to a skin
def field(parts, p):
    """How far points are from the melted whole, and which part is nearest to each."""
    total, best, near = None, None, None
    for i, (m, f, k) in enumerate(parts):
        if m in MARKS:
            continue
        d = f(p)
        if total is None:
            total, best, near = d.copy(), d.copy(), np.full(len(p), i)
            continue
        h = np.clip(0.5 + 0.5 * (total - d) / k, 0, 1)
        total = total * (1 - h) + d * h - k * h * (1 - h)
        closer = d < best
        best[closer], near[closer] = d[closer], i
    return total, near


def stuffs(parts, p):
    """How far points are from each of the stuffs in the figure: a row a point, a column a name of `PARTS`."""
    out = np.full((len(p), len(PARTS)), 9.0)
    for m, f, _ in parts:
        if m not in MARKS:
            c = PARTS.index(m)
            out[:, c] = np.minimum(out[:, c], f(p))
    return out


def bordered(parts, p, t):
    """The triangles cut where one stuff goes over into another, so its edge is a clean line: points, triangles, their stuff."""
    d = stuffs(parts, p)
    of = d.argmin(axis=1)
    edges = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1), axis=0)
    edges = edges[of[edges[:, 0]] != of[edges[:, 1]]]
    lo, hi = np.zeros(len(edges)), np.ones(len(edges))
    a, b, row = of[edges[:, 0]], of[edges[:, 1]], np.arange(len(edges))
    for _ in range(9):                                                  # where both are as far
        mid = (lo + hi) / 2
        q = stuffs(parts, p[edges[:, 0]] * (1 - mid)[:, None] + p[edges[:, 1]] * mid[:, None])
        first = q[row, a] < q[row, b]
        lo, hi = np.where(first, mid, lo), np.where(first, hi, mid)
    f = np.clip((lo + hi) / 2, 0.06, 0.94)[:, None]
    new = p[edges[:, 0]] * (1 - f) + p[edges[:, 1]] * f
    at = {tuple(e): len(p) + i for i, e in enumerate(edges.tolist())}
    cut = lambda i, j: at[(i, j) if i < j else (j, i)]
    P, F, M = [*p, *new], [], []
    for tri in t.tolist():
        m = of[tri]
        if m[0] == m[1] == m[2]:
            F.append(tri), M.append(m[0])
        elif len(set(m.tolist())) == 2:
            k = next(k for k in range(3) if m[(k + 1) % 3] == m[(k + 2) % 3])       # the corner that is alone
            i, j, l = tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]
            F += [(i, cut(i, j), cut(i, l)), (cut(i, j), j, l), (cut(i, j), l, cut(i, l))]
            M += [m[k], m[(k + 1) % 3], m[(k + 1) % 3]]
        else:
            c = len(P)
            P.append(p[tri].mean(axis=0))
            for k in range(3):
                i, j, l = tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]
                F += [(i, cut(i, j), c), (i, c, cut(i, l))]
                M += [m[k], m[k]]
    return np.array(P), np.array(F), np.array(M)


def reach(parts):
    """A box round the figure: coarse points close to it."""
    g = np.linspace(-1.6, 1.6, 81)
    x, y, z = np.meshgrid(g, g + 0.8, g, indexing="ij")
    p = np.stack([x.ravel(), y.ravel(), z.ravel()], 1)
    d, _ = field(parts, p)
    q = p[d < 0.045]
    return q.min(axis=0) - 0.05, q.max(axis=0) + 0.05


def skin(parts, h):
    """The surface where the field is 0: a point in every cell it passes through, four round every edge it crosses."""
    lo, hi = reach(parts)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    axes = [lo[a] + np.arange(n[a]) * h for a in range(3)]
    wide = 4                                                            # first a look at every fourth point
    rough = [np.arange(0, n[a] + wide, wide) for a in range(3)]
    p = lo + np.stack(np.meshgrid(*rough, indexing="ij"), -1).reshape(-1, 3) * h
    r = field(parts, p)[0].reshape([len(q) for q in rough])
    close = np.abs(r) < wide * h * 2.4
    for a in range(3):                                                  # and its neighbours
        close = close | np.roll(close, 1, a) | np.roll(close, -1, a)
    pick = tuple(np.minimum((np.arange(n[a]) + wide // 2) // wide, len(rough[a]) - 1) for a in range(3))
    d, near = r[np.ix_(*pick)], close[np.ix_(*pick)]
    at = np.argwhere(near)
    d[near] = np.concatenate([field(parts, q)[0] for q in np.array_split(lo + at * h, max(1, len(at) // 300000))])
    inside = d < 0
    c = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cut = lambda a, o: a[tuple(slice(o[q], n[q] - 1 + o[q]) for q in range(3))]
    count = sum(cut(inside, o).astype(int) for o in c)
    mixed = (count > 0) & (count < 8)
    at, total, number = np.argwhere(mixed), np.zeros((int(mixed.sum()), 3)), np.zeros(int(mixed.sum()))
    for a in c:
        for q in range(3):
            if a[q]:
                continue
            b = tuple(1 if r == q else a[r] for r in range(3))
            da, db = cut(d, a)[mixed], cut(d, b)[mixed]
            x = (da < 0) != (db < 0)
            t = np.where(x, da / np.where(x, da - db, 1), 0)
            v = A(a, float)[None] + t[:, None] * (A(b, float) - A(a, float))[None]
            total[x] += v[x]
            number[x] += 1
    P = lo + (at + total / number[:, None]) * h
    name = np.full(mixed.shape, -1)
    name[mixed] = np.arange(len(at))
    F = []
    for q in range(3):
        r, s = (q + 1) % 3, (q + 2) % 3
        a = [slice(0, n[t] - 1) for t in range(3)]
        b = list(a)
        a[q], b[q] = slice(0, n[q] - 1), slice(1, n[q])
        ia, ib = inside[tuple(a)], inside[tuple(b)]
        e = np.argwhere(ia != ib)
        e = e[(e[:, r] > 0) & (e[:, s] > 0)]
        flip = ia[tuple(e.T)]
        o = np.eye(3, dtype=int)
        quad = [name[tuple((e - i * o[r] - j * o[s]).T)] for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))]
        quad = np.stack(quad, 1)
        quad[~flip] = quad[~flip][:, ::-1]
        F.append(quad)
    return P, np.concatenate(F)


def slope(parts, p, e=0.004):
    g = np.stack([field(parts, p + e * o)[0] - field(parts, p - e * o)[0] for o in np.eye(3)], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


# How many triangles each gets for its body (full, light), the rest these; and every head and every hand.
MANY, FEW = 1500, 300
SIZES = {"corpus": (1500, 360), "mary": (1900, 400), "patron": (2100, 420), "bishop": (1700, 340), "hermit": (1900, 360), "baptist": (1800, 340), "angel": (1900, 380), "angel_kneel": (1600, 320), "ox": (1500, 280), "donkey": (1300, 260),
         "sheep": (900, 200), "sheep_lying": (800, 180), "goose": (500, 120), "dove": (700, 160), "cherub": (300, 60), "crib_child": (260, 60), "crib_mary": (1300, 260), "crib_joseph": (1500, 300), "shepherd": (1600, 320)}
FINER = {"head": (620, 90), "hand": (110, 14)}


def thinned(P, Q, balls, body, fine):
    """The skin with fewer triangles: `body` outside the balls (middle, radius), `fine` in all of them together. Blender's own
    tool in two goes, each keeping its hands off the other's part."""
    import bpy
    for own, count in ((False, body), (True, fine)):
        inside = np.zeros(len(P), bool)
        for c, r in balls:
            inside |= ((P - c) ** 2).sum(axis=1) < r * r
        if own and not inside.any():
            continue
        mine = inside if own else ~inside
        many = len(Q) * (2 if Q.shape[1] == 4 else 1)
        here = int(mine[Q].any(axis=1).sum()) * (2 if Q.shape[1] == 4 else 1)
        me = bpy.data.meshes.new("skin")
        me.from_pydata(P.tolist(), [], Q.tolist())
        ob = bpy.data.objects.new("skin", me)
        bpy.context.scene.collection.objects.link(ob)
        g = ob.vertex_groups.new(name="mine")
        g.add(np.flatnonzero(mine).tolist(), 1.0, "REPLACE")
        m = ob.modifiers.new("fewer", "DECIMATE")
        m.vertex_group, m.vertex_group_factor = "mine", 1.0
        m.ratio = min(1.0, (many - here + count) / many)
        m.use_collapse_triangulate = True
        got = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        got.calc_loop_triangles()
        P, Q = np.empty(len(got.vertices) * 3), np.empty(len(got.loop_triangles) * 3, int)
        got.vertices.foreach_get("co", P)
        got.loop_triangles.foreach_get("vertices", Q)
        P, Q = P.reshape(-1, 3), Q.reshape(-1, 3)
        bpy.data.objects.remove(ob)
    return P, Q


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    if "--join" in argv:                                                # the shares of several runs beside each other
        kept = {}
        for f in sorted(Path(argv[argv.index("--join") + 1]).glob("share*.npz")):
            kept.update(np.load(f))
        assert {k.split("/")[0] for k in kept} == set(figures()), "a share is missing"
        np.savez_compressed(OUT, **kept)
        print(f"{OUT.name}: {OUT.stat().st_size / 1e3:.0f} KB, {len(kept) // 8} figures")
        return
    only = argv[argv.index("--only") + 1].split(",") if "--only" in argv else None
    kept, to = dict(np.load(OUT)) if only and OUT.exists() else {}, OUT
    names = list(figures())
    if "--share" in argv:
        i, n = (int(v) for v in argv[argv.index("--share") + 1].split("/"))
        only, kept, to = names[i::n], {}, Path(argv[argv.index("--to") + 1]) / f"share{i}.npz"
    for name, parts in figures().items():
        if only and name not in only:
            continue
        P, Q = skin(parts, 0.0085 if name in ("ox", "donkey") else 0.0048)
        marks = [(m, *e) for m, e, _ in parts if m in FINER]
        for v, version in enumerate(("full", "light")):
            p, t = thinned(P, Q, [(c, r) for _, c, _, r in marks], SIZES.get(name, (MANY, FEW))[v], sum(FINER[m][v] for m, *_ in marks))
            p, t, made = bordered(parts, p, t)
            flat = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
            if (flat * p[t].mean(axis=1)).sum() < 0:                    # inside out as a whole
                t, flat = t[:, ::-1], -flat
            nor, mean = slope(parts, p), np.zeros_like(p)
            for k in range(3):
                np.add.at(mean, t[:, k], flat)
            mean /= np.maximum(np.linalg.norm(mean, axis=1, keepdims=True), 1e-12)
            off = (nor * mean).sum(axis=1) < 0.45                       # where the thinned skin has left the shape, its own way counts
            nor[off] = mean[off]
            if version == "full":                                       # the eyes: small dark domes
                for _, (c, way, r), _ in (q for q in parts if q[0] == "eye"):
                    way = way / np.linalg.norm(way)
                    side = np.cross((0, 1.0, 0), way)
                    side /= np.linalg.norm(side)
                    ring = [c + (side * math.cos(q) * 1.35 + np.cross(way, side) * math.sin(q) * 0.85) * r for q in np.arange(6) * math.pi / 3]
                    k = len(p)
                    p = np.concatenate([p, [c + way * r * 0.55], ring])
                    nor = np.concatenate([nor, [way], *[[way * 0.6 + (q - c) / r * 0.5] for q in ring]])
                    tri = np.array([(k, k + 1 + i, k + 1 + (i + 1) % 6) for i in range(6)])
                    if np.cross(p[tri[0, 1]] - p[tri[0, 0]], p[tri[0, 2]] - p[tri[0, 0]]) @ way < 0:
                        tri = tri[:, ::-1]
                    t, made = np.concatenate([t, tri]), np.concatenate([made, np.full(6, PARTS.index("eye"))])
            nor = nor / np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
            kept[f"{name}/{version}/P"] = np.round(p * 20000).astype(np.int32).clip(-32767, 32767).astype(np.int16)
            kept[f"{name}/{version}/N"] = np.round(nor * 127).astype(np.int8)
            kept[f"{name}/{version}/M"] = made.astype(np.uint8)
            kept[f"{name}/{version}/F"] = t.astype(np.uint16)
            heads = sum(int((((p[t].mean(axis=1) - c) ** 2).sum(axis=1) < r * r).sum()) for m, c, _, r in marks if m == "head")
            print(f"{name} {version}: {len(t)} triangles ({heads} in the head) of {len(Q) * 2}, {int(off.sum())} ways set right, {np.round(p.max(axis=0) - p.min(axis=0), 2)}", flush=True)
    np.savez_compressed(to, **kept)
    print(f"{to.name}: {to.stat().st_size / 1e3:.0f} KB")


if __name__ == "__main__":
    main()
