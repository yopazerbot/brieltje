"""The furniture anyone can put down (web/shared/furniture.json) as Medium and up draw it: the same pieces in the same places and
sizes as the plain ones of web/src/world/furnishing.ts, with round edges, seams, folds and real materials.

  tools/.venv python tools/fine_furniture.py <work>                                       builds the pieces
  blender -b --python-exit-code 1 -P tools/fine_furniture.py -- <work>                     how much light comes to each corner, and to the floor round each piece
  tools/.venv python tools/fine_furniture.py <work> --pack web/public/models/furniture.bin the one file the page reads (web/src/world/fineFurniture.ts)
  blender -b --python-exit-code 1 -P tools/fine_furniture.py -- <work> --look a.png chair lsofa ...   pictures of them

All our own design from the sizes such things have: no brand, no lettering. Low and phones never fetch the file.

Axes (tools/sparrenhof_kit.py): x to its right, y up, its front to -z; the page turns them as in a mirror, so that the front is +z as in
furnishing.ts. A piece that stands against a wall has it at +z, half its depth from its middle. Screens, mirrors, printed pictures
and light strips stay furnishing.ts's own (its extras), so their places are kept here.
"""
import gzip
import io
import json
import math
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
try:
    import bpy
except ImportError:
    bpy = None

SEE = 0.025                       # metres a dot of the picture with the shade on the floor
ROUND = 0.4                       # how far round a piece that reaches

if not bpy:
    import home_things as T
    from home_rooms import KINDS, MATS
    from home_things import bent, disc, dowel, loft, pillow, ripple, shellform, smooth
    from sparrenhof_kit import Kit, Palette, circle, curve, grid, round_rect, unit

    # What only this furniture is made of, more than the homes' rooms (web/src/world/homeLook.ts): drawn in fineFurniture.ts.
    OWN = ["rug_arcs", "rug_fleck", "jute", "stripe", "quilt", "opal", "emperador", "melange", "joint", "grooved", "slotted"]
    MINE = {
        "walnut_top": ("#806b5c", "veneer", 0.38, 0), "walnut_groove": ("#806b5c", "grooved", 0.38, 0), "walnut_foot": ("#b18c78", "veneer", 0.46, 0), "walnut_box": ("#7d5a41", "oak", 0.48, 0), "walnut_slots": ("#7d5a41", "slotted", 0.48, 0), "ash": ("#d3b795", "oak", 0.52, 0), "oak_slat": ("#b0855a", "oak", 0.52, 0),
        "rose_oak": ("#c3a08a", "veneer", 0.5, 0), "acorn": ("#c39763", "oak", 0.5, 0),
        "boucle_cream": ("#efebe2", "melange", 0.98, 0), "boucle_sofa": ("#e6dccb", "boucle", 0.98, 0), "cloth_bark": ("#57493e", "linen", 0.97, 0), "cloth_dove": ("#a9a8a5", "linen", 0.95, 0), "cloth_mist": ("#c9c6bf", "linen", 0.95, 0),
        "joint_white": ("#a3a09a", "matt", 0.9, 0), "lacquer_joint": ("#efece6", "joint", 0.3, 0), "screen": ("#08090b", "matt", 0.13, 0), "cream_metal": ("#e6dfd2", "metal_paint", 0.42, 0), "olive_brass": ("#77692f", "metal", 0.42, 1), "white_lacquer": ("#efece6", "matt", 0.3, 0), "champagne_": ("#cdb489", "metal", 0.32, 1),
        "rug_arcs": ("#d2c4ae", "rug_arcs", 1.0, 0), "rug_fleck": ("#5b5d63", "rug_fleck", 1.0, 0), "rug_plum": ("#5d4a62", "rug_fleck", 1.0, 0), "jute": ("#c6ae86", "jute", 1.0, 0),
        "stripe": ("#f1eee7", "stripe", 0.95, 0), "quilt": ("#f0eef3", "quilt", 0.95, 0), "opal_bowl": ("#fff4e2", "opal", 0.22, 0), "emperador": ("#54382a", "emperador", 0.14, 0),
        "leaf_palm": ("#3e6b34", "matt", 0.42, 0), "stalk": ("#5f7f3f", "matt", 0.5, 0), "rubber": ("#1c1c1e", "matt", 0.62, 0), "keys": ("#303135", "matt", 0.6, 0), "felt": ("#33343a", "boucle", 1.0, 0),
        "toy_red": ("#cf4f3e", "matt", 0.4, 0), "toy_yellow": ("#e9b949", "matt", 0.4, 0), "toy_green": ("#4d9a63", "matt", 0.4, 0), "toy_blue": ("#3d6fc4", "matt", 0.4, 0), "toy_pink": ("#e7c8be", "matt", 0.45, 0), "mint": ("#83b392", "matt", 0.45, 0),
    }


# ---------------------------------------------------------------- shapes of its own
def milled(k, l, b, profile, mats, n=12, m=6, hard=0.6, color=None):
    """A board or a block in the shape of a running track (straight long sides, half-round ends), l by b: `profile` of (metres in
    from its edge, height), `mats` what each stretch of it is made of. The grain of what lies flat runs on along x."""
    a, r0 = (l - b) / 2, b / 2
    t = np.linspace(-math.pi / 2, math.pi / 2, n)
    way = [(math.cos(v), math.sin(v)) for v in t]
    side = np.linspace(-a, a, m + 1)
    at = [(a, c, s) for c, s in way] + [(x, 0.0, 1.0) for x in side[::-1][1:-1]] + [(-a, -c, -s) for c, s in way] + [(x, 0.0, -1.0) for x in side[1:-1]]
    at.append(at[0])
    pr = np.asarray(profile, float)
    seg = np.diff(pr, axis=0)
    parts = {}
    for i, d in enumerate(seg):
        # The outline is walked from below, outwards and up over its top: outside lies to the right (out, up).
        out = unit(np.array([d[1], d[0]]))
        ends = []
        for e in (0, 1):
            j = i - 1 if e == 0 else i + 1
            v = out
            if 0 <= j < len(seg):
                o = unit(np.array([seg[j][1], seg[j][0]]))
                if math.acos(float(np.clip(o @ out, -1, 1))) < hard:
                    v = unit(o + out)
            ends.append(v)
        flat = abs(out[1]) > 0.7
        P, N, S, run = [], [], [], 0.0
        for q, (x, c, z) in enumerate(at):
            if q:
                px, pc, pz = at[q - 1]
                run += math.hypot(x + c * r0 - px - pc * r0, z * r0 - pz * r0)
            for e in (0, 1):
                inn, y = pr[i + e]
                r = r0 - inn
                P.append((x + c * r, y, z * r))
                N.append((ends[e][0] * c, ends[e][1], ends[e][0] * z))
                S.append((P[-1][0] + 4, P[-1][2] + 4) if flat else (run + 1, y + 1))
        F = [t_ for q in range(len(at) - 1) for t_ in ((2 * q, 2 * q + 1, 2 * q + 3), (2 * q, 2 * q + 3, 2 * q + 2))]
        g = parts.setdefault(mats[i] if isinstance(mats, (list, tuple)) else mats, [[], [], [], [], 0])
        g[0] += P
        g[1] += N
        g[2] += S
        g[3] += [tuple(v + g[4] for v in f) for f in F]
        g[4] += len(P)
    for mat, (P, N, S, F, _) in parts.items():
        k.add(P, N, S, F, mat, color, raw=True)


def turned(k, profile, mat, sides=24, **more):
    k.lathe(profile, mat, sides, **more)


def front(k, x0, x1, y0, y1, z, mat, t=0.018, grain="x", r=0.002):
    """A drawer's or a door's face, its outside at -z `z`."""
    k.box(x0, x1, y0, y1, z, z + t, mat, r=r, grain=grain)


def jointed(k, x0, x1, y0, y1, z, lines="lrtb", s=0.014, grain="y"):
    """A white lacquered door's or drawer's face at -z `z`, up against what is beside it, along its edges `lines` (left, right, top, bottom)
    the joint drawn as a line (fineFurniture.ts): a gap of 3 mm is thinner than a dot from two metres on, and showed as dashes."""
    g = {q: s * (q in lines) for q in "lrtb"}
    xs, ys = [np.linspace(a, b, max(1, math.ceil((b - a) / k.cut)) + 1) for a, b in ((x0 + g["l"], x1 - g["r"]), (y0 + g["b"], y1 - g["t"]))]
    P = [(x, y, z) for x in xs for y in ys]
    k.add(P, [(0, 0, -1)] * len(P), [(y, x) if grain == "y" else (x, y) for x, y, _ in P], grid(np.arange(len(P)).reshape(len(xs), len(ys))), "white_lacquer")
    for q in lines:
        along, cut, ends = (1, ys, (y0, y1)) if q in "lr" else (0, xs, (x0, x1))
        out = {"l": x0, "r": x1, "b": y0, "t": y1}[q]
        inner = {"l": xs[0], "r": xs[-1], "b": ys[0], "t": ys[-1]}[q]
        P, S = [], []
        for i, v in enumerate(cut):
            for across, v_ in ((inner, v), (out, ends[0] if i == 0 else ends[1] if i == len(cut) - 1 else v)):      # mitred in the corners
                P.append((across, v_, z) if along else (v_, across, z))
                S.append((v_ + 3, 4 + abs(across - out)))
        k.add(P, [(0, 0, -1)] * len(P), S, grid(np.arange(len(P)).reshape(len(cut), 2)), "lacquer_joint", raw=True)


def lies(k, draw, x, y, z, turn=0.0, **more):
    with k.at(x, y, z, turn=turn):
        draw(k, **more)


def seam(k, pts, mat, r=0.004, closed=False):
    """A sewn edge: a thin cord along it."""
    k.sweep(pts, r, mat, sides=5, closed=closed)


def cushion_seam(k, x0, x1, z0, z1, y, mat, r=0.05, w=0.0035):
    k.sweep([(x, y, z) for x, z in round_rect(x1 - x0, z1 - z0, r, 4, (x0 + x1) / 2, (z0 + z1) / 2)], w, mat, sides=5, closed=True)


def leaf_strip(k, base, way, long, wide, mat, droop, up=(0, 1, 0), n=3, color=None):
    """A long leaf folded along its rib, hanging over to its tip; seen from both sides."""
    way, up = unit(np.asarray(way, float)), np.asarray(up, float)
    side = unit(np.cross(way, up) + np.array([1e-6, 0, 0]))
    P, N, S = [], [], []
    p, d = np.asarray(base, float), way.copy()
    for i in range(n + 1):
        t = i / n
        w = wide * (0.35 + 1.5 * t - 1.75 * t * t) if t < 1 else 0.0
        nor = unit(np.cross(side, d))
        nor = nor if nor[1] >= 0 else -nor
        for q in (-1, 0, 1):
            P.append(p + side * q * w * 0.5 - nor * abs(q) * w * 0.16)
            N.append(unit(nor + side * q * 0.45))
            S.append((t * long + 1, q * w * 0.5 + 1))
        p = p + d * long / n
        d = unit(d + np.array([0, -droop / n, 0]))
    F = [f for i in range(n) for j in (0, 1) for f in ((3 * i + j, 3 * i + j + 1, 3 * i + j + 4), (3 * i + j, 3 * i + j + 4, 3 * i + j + 3))]
    k.add(P, N, S, F, mat, color, raw=True)
    k.add(P, -np.array(N), S, F, mat, color, raw=True)


def cable(k, x, z, y0, y1, mat="linen_black", r=0.0028):
    dowel(k, (x, y0, z), (x, y1, z), r, mat, 6)


def rose(k, x, z, y, r=0.05, t=0.02, mat="matt_white"):
    """What a hanging lamp is fixed to the ceiling with."""
    k.lathe([(0, y - t), (r - 0.004, y - t), (r, y - t + 0.004), (r, y)], mat, 24, x, z, hard=0.9)


# ---------------------------------------------------------------- to sit on and to eat at
def chair(k, w, d, h):
    """The chair for a table: a looped-wool shell wrapped round a loose round seat, on slim cream tubes."""
    m, c = "boucle_cream", "cream_metal"
    # The seat: rounder in front, full in its middle.
    def outline(inn, y, n=30):
        pts = []
        for t in np.linspace(0, 2 * math.pi, n, endpoint=False):
            x, z = math.cos(t), math.sin(t)
            p = 2.7 if z < 0 else 2.2
            q = (abs(x) ** p + abs(z) ** p) ** (-1 / p)
            pts.append(((0.232 - inn) * x * q * (1.0 if z < 0 else 1 - 0.06 * z), y, (0.222 - inn) * z * q - 0.03))
        return pts
    crown = lambda ring, lift: [(x, y + lift * (1 - ((z + 0.03) / 0.24) ** 2 * 0.5), z) for x, y, z in ring]
    loft(k, [outline(0.06, 0.404), outline(0.02, 0.41), outline(0.004, 0.42), outline(0.0, 0.43), outline(0.005, 0.44), outline(0.022, 0.4505), crown(outline(0.055, 0.459), 0.004), crown(outline(0.11, 0.465), 0.007), crown(outline(0.17, 0.468), 0.009)], m)
    # The shell: highest behind, its two ends round, leaning back a little.
    rings, most = [], 100
    for q in np.concatenate([[-1, -0.985, -0.95, -0.88], np.linspace(-0.78, 0.78, 19), [0.88, 0.95, 0.985, 1]]):
        a = math.radians(q * most)
        out = np.array([math.sin(a), 0, math.cos(a)])
        size = math.sqrt(max(0.0, 1 - abs(q) ** 2.5))
        mid, half, t = 0.628 + 0.008 * (1 - q * q), 0.172 * max(size, 0.05), 0.017 * (0.35 + 0.65 * min(1, size * 1.6))
        ring = []
        for v in np.linspace(0, 2 * math.pi, 18, endpoint=False):
            s, co = math.sin(v), math.cos(v)
            y = mid + half * math.copysign(abs(s) ** 0.8, s)
            r = 0.236 + 0.17 * (y - 0.47) * (0.45 + 0.55 * math.cos(a) ** 2 * (1 if math.cos(a) > 0 else 0)) + t * math.copysign(abs(co) ** 0.55, co) * min(1.0, 1.25 - abs(s) ** 6)
            ring.append(out * r * np.array([1.0, 0, 1.0]) + np.array([0, y, -0.02]))
        rings.append(ring)
    loft(k, rings, m)
    # The frame: a hoop under the seat into the front legs, the back legs on up behind the shell.
    for s in (-1, 1):
        bent(k, [(s * 0.222, 0.0, -0.262), (s * 0.2, 0.33, -0.212), (s * 0.19, 0.383, -0.19), (s * 0.184, 0.391, -0.14), (s * 0.19, 0.391, 0.08), (s * 0.196, 0.393, 0.176)], 0.0098, c, 5, 9)
        bent(k, [(s * 0.228, 0.0, 0.263), (s * 0.2, 0.36, 0.196), (s * 0.182, 0.5, 0.203), (s * 0.1545, 0.655, 0.2185)], 0.0098, c, 5, 9)
        k.ball(0.0098, c, s * 0.1545, 0.655, 0.2185, 9, 6)                                              # its end is screwed to the shell
        k.lathe([(0, 0), (0.0125, 0), (0.0125, 0.012), (0.009, 0.014)], "rubber", 9, s * 0.2215, -0.2612)
        k.lathe([(0, 0), (0.0125, 0), (0.0125, 0.012), (0.009, 0.014)], "rubber", 9, s * 0.2275, 0.2622)
    dowel(k, (-0.19, 0.391, -0.1), (0.19, 0.391, -0.1), 0.008, c, 7)
    dowel(k, (-0.194, 0.391, 0.12), (0.194, 0.391, 0.12), 0.008, c, 7)


def eucalyptus(k, y, n=6, long=0.42, seed=4):
    """Curving stems with round, blue-green leaves in pairs."""
    rnd = np.random.default_rng(seed)
    for i in range(n):
        a, out, L = i * 2.4 + rnd.uniform(-0.3, 0.3), rnd.uniform(0.3, 0.85), long * rnd.uniform(0.75, 1.12)
        c, s = math.cos(a), math.sin(a)
        pts = curve([(-0.02 * c, y - 0.17, -0.02 * s), (0.024 * c, y, 0.024 * s), (out * L * 0.42 * c, y + L * 0.55, out * L * 0.42 * s), (out * L * c, y + L * (1 - 0.34 * out), out * L * s)], 5)
        k.sweep(pts, 0.0019, "twig", sides=5, scale=np.linspace(1, 0.45, len(pts)))
        for j in range(5, len(pts)):
            b = a + j * 1.5 + rnd.uniform(-0.3, 0.3)
            for g in (0, math.pi):
                k.leaf(pts[j], (math.cos(b + g), rnd.uniform(0.05, 0.6), math.sin(b + g)), rnd.uniform(0.036, 0.058) * (1.1 - 0.4 * j / len(pts)), "leaf_pale", 0.25, 0.62, color=("#8aa08e", "#7c937f", "#97aa93")[(i + j) % 3])


def oval220(k, w, d, h):
    """An oval table: a dark walnut top, thin at its edge, a groove round in it (drawn by fineFurniture.ts for this table's size: cut in, it
    broke into dashes from across the room); its foot one long round column."""
    t, e = "walnut_top", h - 0.045
    prof = [(d / 2, e), (0.3, e), (0.2, e), (0.04, h - 0.021), (0.003, h - 0.0135), (0.0, h - 0.0105), (0.0, h - 0.004), (0.0032, h), (0.08, h), (0.18, h), (0.28, h), (0.4, h), (d / 2, h)]
    assert (w, d) == (2.2, 1.1)
    milled(k, w, d, prof, [t] * 8 + ["walnut_groove"] * 4, n=16, m=8)
    foot = [(0.02, 0.0), (0.02, 0.018), (0.0, 0.018), (0.0, 0.1), (0.0, 0.3), (0.0, 0.52), (0.0, e)]
    milled(k, w * 0.43, d * 0.4, foot, ["gap", "gap", *["walnut_foot"] * 4], n=16, m=4)
    # A tall glass with stems in it, a candle in another.
    with k.at(0.12, h, 0.02):
        with k.into(k.group + ":glass"):
            k.lathe([(0, 0.0), (0.05, 0.0), (0.054, 0.006), (0.047, 0.14), (0.043, 0.21), (0.047, 0.24), (0.0445, 0.24), (0.0405, 0.21), (0.0445, 0.14), (0.05, 0.012), (0, 0.01)], "glass", 26, hard=0.7)
        eucalyptus(k, 0.23)
    with k.at(-0.2, h, -0.1):
        with k.into(k.group + ":glass"):
            k.lathe([(0, 0), (0.036, 0), (0.038, 0.004), (0.038, 0.075), (0.0355, 0.075), (0.0355, 0.008), (0, 0.007)], "glass", 22, hard=0.7)
        k.lathe([(0, 0.008), (0.033, 0.008), (0.033, 0.045), (0.028, 0.0485), (0, 0.046)], "wax", 18, hard=0.9)
        dowel(k, (0, 0.046, 0), (0.001, 0.058, 0), 0.0008, "black_wood", 4)


def lsofa(k, w, d, h):
    """A low sofa of looped wool, all soft blocks: a back along the wall, a deep seat, at its right end a long seat beside a
    broad arm that runs its whole depth."""
    m = "boucle_sofa"
    arm, back, deep, chaise = 0.3, 0.27, 0.92, 0.77
    x0, x1, zb, zf = -w / 2, w / 2, d / 2, -d / 2
    k.box(x0 + 0.05, x1 - 0.05, 0.0, 0.05, zb - deep + 0.06, zb - 0.04, "gap", r=0)                       # stands on a dark plinth
    k.box(x1 - arm - chaise + 0.05, x1 - 0.05, 0.0, 0.05, zf + 0.06, zb - deep + 0.08, "gap", r=0)
    a = x1 - arm                                                                                       # where the arm starts
    k.cushion(x0, a - chaise - 0.002, 0.035, 0.27, zb - deep, zb - back + 0.02, m, r=0.045, mid=5, seg=3)     # the base
    k.cushion(a - chaise + 0.002, a - 0.002, 0.035, 0.27, zf, zb - back + 0.02, m, r=0.045, mid=5, seg=3)
    half = (x0 + a - chaise) / 2
    for p, q in ((x0, half), (half, a - chaise)):
        k.cushion(p + 0.003, q - 0.003, 0.262, 0.42, zb - deep - 0.006, zb - back + 0.01, m, r=0.058, mid=6, puff=0.014, seg=4)
        cushion_seam(k, p + 0.006, q - 0.006, zb - deep - 0.003, zb - back - 0.002, 0.341, m, 0.056)
    k.cushion(a - chaise + 0.003, a - 0.003, 0.262, 0.42, zf - 0.006, zb - back + 0.01, m, r=0.058, mid=7, puff=0.014, seg=4)
    cushion_seam(k, a - chaise + 0.006, a - 0.006, zf - 0.003, zb - back - 0.002, 0.341, m, 0.056)
    mid = (x0 + a) / 2
    for p, q in ((x0, mid), (mid, a)):
        k.cushion(p + 0.002, q - 0.002, 0.035, h - 0.05, zb - back, zb, m, r=0.075, mid=6, puff=0.01, seg=4)
    k.cushion(a + 0.002, x1, 0.035, 0.6, zf, zb, m, r=0.075, mid=7, puff=0.01, seg=4)
    # Loose ones: two against the back, one on the long seat; a knitted throw over it.
    for x, y, z, turn, tilt, roll, size, m2, s in ((x0 + 0.36, 0.625, zb - back - 0.1, 9, 21, 4, 0.48, "cloth_mist", 3), (x0 + 0.66, 0.6, zb - back - 0.15, -11, 26, -5, 0.42, "knit_sage", 5), (a - 0.33, 0.625, zb - back - 0.1, -7, 20, -3, 0.5, "cloth_mist", 7)):
        with k.at(x, y, z, turn=turn, tilt=tilt, roll=roll):
            pillow(k, size, size * 0.95, 0.17, m2, 10, seed=s)
    T.blanket(k, (a - chaise + 0.12, a - 0.16), (zf - 0.006, 0.447, 0.43), 0.6, "knit_grey", hang=0.24)


def pouf(k, w, d, h):
    """Four soft rolls of bark-brown cloth one on another, a button in the top."""
    n, r = 4, h / 4
    R = w / 2
    prof = [(0, 0.012), (R - 0.06, 0.008)]
    for i in range(n):
        for a in np.linspace(-1.12, 1.12, 8):
            prof.append((R - 0.052 + 0.052 * math.cos(a), r * (i + 0.5) + r * 0.5 * math.sin(a) / math.sin(1.12) * 0.97))
    prof += [(R - 0.075, h - 0.002), (R * 0.55, h + 0.004), (R * 0.2, h - 0.001), (0.02, h - 0.012), (0, h - 0.013)]
    k.lathe(prof, "cloth_bark", 40, hard=0.95)
    k.lathe([(0.02, h - 0.014), (0.017, h - 0.004), (0, h - 0.002)], "cloth_bark", 14, hard=2)


def roundcoffee(k, w, d, h):
    """A coffee table of thin black bars: a hoop with a brown marble top on one side of it, a black tray hung lower."""
    m, R = "black_metal", w / 2 - 0.012
    k.sweep([(x, h - 0.026, z) for x, z in circle(R, 56)], 0.0075, m, sides=9, closed=True)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        x, z = R * math.cos(a), R * math.sin(a)
        dowel(k, (x, 0, z), (x, h - 0.012, z), 0.0075, m, 10)
        k.ball(0.0078, m, x, h - 0.012, z, 10, 6)
        dowel(k, (x, 0.2, z), (x * 0.94, 0.2, z * 0.94), 0.005, m, 7)
    k.lathe([(0, 0.196), (R - 0.028, 0.196), (R - 0.02, 0.2), (R - 0.018, 0.222), (R - 0.0215, 0.222), (R - 0.025, 0.203), (0, 0.202)], m, 56, hard=0.7)
    # The top lies on the hoop at one side and on two bars from hoop to hoop.
    for z in (-0.095, 0.165):
        x = math.sqrt(R * R - z * z)
        dowel(k, (-x, h - 0.0242, z), (x, h - 0.0242, z), 0.0052, m, 8)
    with k.at(-0.098, 0, 0.0392):
        k.lathe([(0, h - 0.019), (0.276, h - 0.019), (0.28, h - 0.016), (0.28, h - 0.003), (0.277, h), (0, h)], "emperador", 56, hard=0.8)
    with k.at(-0.13, h, 0.06, turn=24):
        T.books_flat(k, 2, 0.27, 0.2, seed=12)
    with k.at(0.03, h, -0.07):
        T.bowl(k, 0.075, 0.045, "ceramic_sand")
    with k.at(0.17, 0.2045, -0.12, turn=-30):
        T.books_flat(k, 1, 0.28, 0.21, seed=3)


def flat_rug(k, w, d, mat, t=0.013, r=0.012, color=None):
    """A rug: its pile rounded off at its edge, lying a little uneven; its pattern counts from its middle (4, 4)."""
    f = ripple(5, 0.5, 1.6)
    nu, nv = max(6, round(w / 0.16)), max(6, round(d / 0.16))
    xs, zs = np.linspace(-w / 2 + r, w / 2 - r, nu + 1), np.linspace(-d / 2 + r, d / 2 - r, nv + 1)
    top = lambda x, z: t + 0.0012 * f(x, z)
    P = [(x, top(x, z), z) for x in xs for z in zs]
    S = [(x + 4, z + 4) for x in xs for z in zs]
    F = [q for i in range(nu) for j in range(nv) for b in [i * (nv + 1) + j] for q in ((b, b + nv + 1, b + nv + 2), (b, b + nv + 2, b + 1))]
    k.add(P, [(0, 1, 0)] * len(P), S, F, mat, color, raw=True)
    ring = [(x, -1) for x in range(nu + 1)] + [(nu, z) for z in range(nv + 1)] + [(x, nv) for x in range(nu, -1, -1)] + [(0, z) for z in range(nv, -1, -1)]
    P, N, S, F = [], [], [], []
    for i, j in ring:
        j = max(j, 0)
        x, z = xs[i], zs[j]
        out = unit(np.array([(i == nu) - (i == 0), 0, (j == nv) - (j == 0)], float))
        for a in (0, 0.55, 1.1, 1.57):
            P.append((x + out[0] * r * math.sin(a), top(x, z) - r * (1 - math.cos(a)), z + out[2] * r * math.sin(a)))
            N.append(unit(out * math.sin(a) + np.array([0, math.cos(a), 0])))
            S.append((P[-1][0] + 4, P[-1][2] + 4))
    m = len(ring)
    for q in range(m):
        for e in range(3):
            a, b = q * 4 + e, (q + 1) % m * 4 + e
            F += [(a, b, b + 1), (a, b + 1, a + 1)]
    k.add(P, N, S, F, mat, color, raw=True)


def round_rug(k, w, mat, t=0.013, r=0.012, color=None):
    f, R, n = ripple(8, 0.4, 1.2), w / 2, 48
    P, N, S, F = [(0, t, 0)], [(0, 1, 0)], [(4, 4)], []
    rows = [(R * q, 0.0) for q in (0.25, 0.5, 0.72, 0.9)] + [(R - r + r * math.sin(a), a) for a in (0, 0.5, 1.05, 1.57)]
    for q, a in rows:
        for i in range(n):
            c, s = math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)
            P.append((q * c, t + 0.0012 * f(q * c, q * s) - r * (1 - math.cos(a)), q * s))
            N.append((c * math.sin(a), math.cos(a), s * math.sin(a)))
            S.append((q * c + 4, q * s + 4))
    F += [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    for e in range(len(rows) - 1):
        for i in range(n):
            a, b = 1 + e * n + i, 1 + e * n + (i + 1) % n
            F += [(a, a + n, b + n), (a, b + n, b)]
    k.add(P, N, S, F, mat, color, raw=True)


def tvunit(k, w, d, h):
    """A white handle-less lowboard, a wide flat screen on the wall over it, a bar of sound between them."""
    m, wall, zf = "white_lacquer", d / 2 + 0.029, -d / 2
    for x in (-w / 2 + 0.12, w / 2 - 0.12):
        k.box(x - 0.02, x + 0.02, 0, 0.06, zf + 0.05, d / 2 - 0.05, "black_metal", r=0.002)
    k.box(-w / 2, w / 2, 0.06, 0.082, zf + 0.004, d / 2, m, r=0.002)
    k.box(-w / 2, w / 2, 0.44, 0.46, zf, d / 2, m, r=0.002)
    for s in (-1, 1):
        k.box(s * (w / 2 - 0.009) - 0.009, s * (w / 2 - 0.009) + 0.009, 0.082, 0.44, zf + 0.004, d / 2, m, r=0.001)
    k.box(-w / 2 + 0.018, w / 2 - 0.018, 0.42, 0.437, zf + 0.022, zf + 0.026, "gap", r=0)
    for i in range(3):
        a, b = [-w / 2 + 0.018 + q * (w - 0.036) / 3 for q in (i, i + 1)]
        jointed(k, a, b, 0.082, 0.421, zf + 0.006, "lrb", grain="x")
        k.box(a, b, 0.41, 0.421, zf + 0.006, zf + 0.024, m, skip="-z")
    z = wall - 0.06
    k.box(-0.8325, 0.8325, 0.72, 1.68, z, z + 0.022, "plastic_black", r=0.003)
    k.quad((-0.8265, 0.7285, z - 0.0005), (1.653, 0, 0), (0, 0.9455, 0), (0, 0, -1), "screen")
    k.box(-0.42, 0.42, 0.8, 1.3, z + 0.022, z + 0.05, "plastic_black", r=0.004)
    k.box(-0.2, 0.2, 1.0, 1.3, z + 0.045, wall, "black_metal", r=0)
    with k.at(0, 0.632, wall - 0.058):                                                                # the bar of sound
        for rx, mat_, x0, x1 in ((0.0, "cloth_mist", -0.545, 0.545),):
            k.sweep([(x0, 0, 0), (x1, 0, 0)], (0.05, 0.05), mat_, "rect", worn=0.03, caps=False)
        for s in (-1, 1):
            k.sweep([(s * 0.545, 0, 0), (s * 0.57, 0, 0)], (0.0502, 0.0502), m, "rect", worn=0.03)
    k.box(-0.3, 0.3, 0.61, 0.65, wall - 0.01, wall, "black_metal", r=0)
    with k.at(-0.62, 0.46, 0.0):
        T.vase(k, 0.27, "ceramic_sand", 0)
        rnd = np.random.default_rng(3)
        for i in range(13):
            a, out, L = i * 2.4, rnd.uniform(0.05, 0.16), rnd.uniform(0.3, 0.46)
            tip = (out * math.cos(a), 0.24 + L, out * math.sin(a))
            pts = curve([(0, 0.2, 0), (0.35 * tip[0], 0.24 + 0.5 * L, 0.35 * tip[2]), tip], 4)
            k.sweep(pts, 0.0011, "straw_stalk" if "straw_stalk" in k.palette.mats else "twig", sides=3, color="#a98f63")
            k.sweep([pts[-1], np.array(pts[-1]) + unit(np.array(pts[-1]) - np.array(pts[-3])) * 0.07], 0.007, "linen_natural", sides=6, scale=[1, 0.25], color="#cdb588")
    with k.at(0.6, 0.46, 0.02, turn=6):
        T.books_flat(k, 3, 0.27, 0.2, seed=21)
    with k.at(0.6, 0.531, 0.02):
        T.bowl(k, 0.06, 0.035, "ceramic_black")
    k.box(0.27, 0.315, 0.46, 0.474, -0.09, 0.07, "plastic_black", r=0.004)


def palm(k, w, d, h):
    """A kentia palm: arching fronds of long hanging leaflets, in a ribbed pot of dull brass."""
    pr = [(0, 0.0), (0.12, 0.0)]
    n = 26
    for i in range(n):
        y = 0.004 + 0.312 * i / n
        r = 0.125 + 0.052 * math.sin(math.pi * (0.12 + 0.62 * y / 0.316))
        pr += [(r, y), (r + 0.0042, y + 0.003), (r + 0.0042, y + 0.0085), (r, y + 0.0118)]
    pr += [(pr[-1][0], 0.32), (pr[-1][0] - 0.012, 0.32), (pr[-1][0] - 0.014, 0.285), (0, 0.29)]
    k.lathe(pr[:-1], "olive_brass", 40, hard=0.5)
    k.lathe([(0.158, 0.284), (0.08, 0.292), (0, 0.296)], "soil", 20)
    rnd = np.random.default_rng(14)
    for i in range(9):
        a = i * 2.4 + rnd.uniform(-0.25, 0.25)
        tall = h - 0.05 - 0.085 * i + rnd.uniform(-0.03, 0.03)
        out = 0.14 + 0.024 * i + rnd.uniform(-0.02, 0.02)
        c, s = math.cos(a), math.sin(a)
        foot = 0.028 + 0.004 * i
        pts = curve([(foot * c, 0.28, foot * s), (0.055 * c, 0.28 + (tall - 0.28) * 0.45, 0.055 * s), (out * 0.62 * c, tall - 0.06, out * 0.62 * s), (out * 1.35 * c, tall - 0.045, out * 1.35 * s), (out * 1.95 * c, tall - 0.24, out * 1.95 * s)], 7)
        k.sweep(pts, 0.0058, "stalk", sides=6, scale=np.linspace(1, 0.22, len(pts)))
        P = np.array(pts)
        first = int(len(P) * 0.42)
        steps = max(8, round((len(P) - 1 - first) * 1.3))
        for e in range(steps):
            s_ = first + e * (len(P) - 1 - first) / steps
            j = int(s_)
            q, t = P[j] + (P[j + 1] - P[j]) * (s_ - j), e / steps
            along = unit(P[j + 1] - P[j])
            side = unit(np.cross(along, (0, 1, 0)) + np.array([1e-6, 0, 0]))
            long = 0.235 * (0.55 + 1.5 * t - 1.72 * t * t) * rnd.uniform(0.9, 1.08)
            for g in (-1, 1):
                way = unit(side * g * 0.82 + along * (0.5 + 0.5 * t) + np.array([0, 0.28, 0]))
                leaf_strip(k, q, way, max(0.07, long), 0.034, "leaf_palm", 1.7, color=("#3c6a33", "#477a3a", "#33602e")[(i + e) % 3])
        leaf_strip(k, P[-1], P[-1] - P[-2], 0.1, 0.022, "leaf_palm", 0.6, color="#477a3a")


ACORNS = ((-0.46, 0.08, 1.45, 0.115), (-0.22, -0.1, 1.86, 0.075), (0.02, 0.1, 1.62, 0.1), (0.25, -0.08, 1.98, 0.07), (0.47, 0.05, 1.52, 0.105))
GLOBES = ((-0.22, 0.05, 1.72, 0.12), (0.04, -0.14, 1.9, 0.12), (0.24, 0.12, 1.62, 0.12))


def pendants(k, w, d, h):
    """Five acorns on cords: a turned wooden cap drawn to a tip, an opal glass bowl under it; two of them slim, three wide."""
    for x, z, y, r in ACORNS:
        z = -z
        slim = r < 0.08
        W, cap, bowl = (r * 1.0, r * 2.3, r * 0.98) if slim else (r * 1.34, r * 1.42, r * 1.02)
        prof = [(W * 1.012, -0.006), (W * 1.016, 0.008)] + [(W * q, cap * p) for q, p in ((1.0, 0.075), (0.985, 0.2), (0.935, 0.36), (0.84, 0.52), (0.68, 0.67), (0.47, 0.79), (0.27, 0.87), (0.14, 0.92), (0.085, 0.96), (0.07, 1.02), (0, 1.03))]
        k.lathe([(W * 0.95, -0.004), *prof], "acorn", 40, x, z, y, hard=0.9)
        under = [(0, -bowl)] + [(W * 0.955 * math.sin(a) ** 0.8, -bowl * math.cos(a) ** 0.92) for a in np.linspace(0.16, 1.5, 11)] + [(W * 0.955, 0.0)]
        k.lathe(under, "opal_bowl", 36, x, z, y - 0.003, hard=1.2)
        cable(k, x, z, y + cap, h - 0.02, "linen_grey", 0.0022)
        rose(k, x, z, h, 0.034, 0.022)


def globes(k, w, d, h):
    """Three clear glass globes a little squarer than a ball, each under a black cone, a long bulb inside."""
    for x, z, y, r in GLOBES:
        z = -z
        def side(a):
            c, s = math.cos(a), math.sin(a)
            q = 1 + 0.8 * ((abs(c) ** 3 + abs(s) ** 3) ** (-1 / 3) - 1)
            return r * c * q, r * s * q * 0.9
        ring = [side(a) for a in np.linspace(-math.pi / 2, 1.3, 20)]
        with k.into(k.group + ":glass"):
            k.lathe([(max(0.0, p), q) for p, q in ring], "glass", 34, x, z, y, hard=2)
            k.lathe([(max(0.0, p - 0.0035), q * 0.972) for p, q in ring][::-1], "glass", 34, x, z, y, hard=2)
        top = r * 0.895
        k.lathe([(0.037, top - 0.004), (0.037, top + 0.004), (0.03, top + 0.012), (0.014, top + 0.04), (0.008, top + 0.062), (0.0, top + 0.063)], "black_metal", 22, x, z, y, hard=0.8)
        k.lathe([(0.0, top - 0.045), (0.0165, top - 0.045), (0.0175, top - 0.002)], "brass", 16, x, z, y, hard=0.9)
        with k.into(k.group + ":glass"):
            k.lathe([(0, top - 0.155), (0.012, top - 0.152), (0.02, top - 0.135), (0.021, top - 0.1), (0.015, top - 0.06), (0.012, top - 0.046)], "glass_amber", 18, x, z, y, hard=2, color="#e9c891")
        for q in range(4):                                                                       # the thread that glows
            a = q * math.pi / 2
            dowel(k, (x + 0.006 * math.cos(a), y + top - 0.055, z + 0.006 * math.sin(a)), (x + 0.007 * math.cos(a + 0.6), y + top - 0.14, z + 0.007 * math.sin(a + 0.6)), 0.0011, "bulb_warm", 4)
        cable(k, x, z, y + top + 0.06, h - 0.02, "linen_black")
        rose(k, x, z, h, 0.036, 0.022, "black_metal")


def rattandome(k, w, d, h):
    """A wide shallow dome of split rattan: ribs crossing each other from its crown to its rim, hoops round them."""
    r, drop = w / 2, 0.55
    rose(k, 0, 0, h)
    cable(k, 0, 0, h - drop + 0.2, h - 0.018)
    up = lambda q: h - drop + 0.2 * math.sqrt(max(0.0, 1 - (q / r) ** 2)) * (1 - 0.1 * (q / r))
    n = 34
    for i in range(n):
        a = i * 2 * math.pi / n
        qs = (0.05, 0.13, 0.21, 0.29, 0.355, r)
        for s in (1, -1):
            k.sweep([(q * math.cos(a + s * 0.55 * q / r), up(q) - (0.003 if s < 0 else 0), q * math.sin(a + s * 0.55 * q / r)) for q in qs], (0.0011, 0.003), "rattan_", shape="rect", worn=0)
    for q in (0.05, 0.1, 0.165, 0.23, 0.295, 0.35, r):
        k.sweep([(x, up(q) + 0.002, z) for x, z in circle(q, 34)], 0.0044 if q in (0.05, r) else 0.0026, "rattan_", sides=5, closed=True)
    k.lathe([(0, up(0) + 0.012), (0.05, up(0) + 0.006), (0.052, up(0) - 0.01), (0, up(0) - 0.01)][::-1], "rattan_", 18)
    dowel(k, (0, up(0), 0), (0, h - drop + 0.13, 0), 0.016, "matt_white", 12)
    k.ball(0.047, "opal_bowl", 0, h - drop + 0.085, 0, 18, 12)


def tracklight(k, w, d, h):
    """A black rail on the ceiling with three small round spots, each turned its own way."""
    m = "black_metal"
    k.box(-w / 2, w / 2, h - 0.024, h, -0.0175, 0.0175, m, r=0.0015)
    k.box(-w / 2 + 0.01, w / 2 - 0.01, h - 0.0246, h - 0.02, -0.004, 0.004, "gap", r=0)
    for x, tilt in ((-0.5, 0.5), (0.05, -0.4), (0.55, 0.45)):
        k.box(x - 0.045, x + 0.045, h - 0.046, h - 0.022, -0.015, 0.015, m, r=0.002)
        dowel(k, (x, h - 0.046, 0), (x, h - 0.078, 0), 0.006, m, 10)
        with k.at(x, h - 0.128, 0, tilt=-math.degrees(tilt) + 0.0):
            k.lathe([(0, 0.058), (0.026, 0.058), (0.0325, 0.05), (0.0325, -0.058), (0.029, -0.058), (0.027, -0.03), (0, -0.028)], m, 26, hard=0.8)
            for s in (-1, 1):
                k.box(s * 0.0345 - 0.0025, s * 0.0345 + 0.0025, -0.01, 0.052, -0.006, 0.006, m, r=0.001)
            k.lathe([(0.0265, -0.031), (0, -0.0305)], "opal_bowl", 20)
        k.box(x - 0.037, x + 0.037, h - 0.0815, h - 0.077, -0.006, 0.006, m, r=0.001)


# ---------------------------------------------------------------- beds and chests
def bed180(k, w, d, h):
    """A wide low bed of oiled walnut boards, a cloth head, a duvet in white, slate and taupe stripes."""
    with k.at(0, 0, d / 2):
        T.bed(k, w - 0.04, d - 0.05, cover="stripe", under="linen_white2", head="cloth_dove", throw="knit_grey", pillows=2, seed=2, base="walnut_box")


def bed90(k, w, d, h):
    """A child's bed: a low walnut box, a white quilted cover, a grey pillow."""
    with k.at(0, 0, d / 2):
        T.bed(k, w - 0.04, d - 0.05, cover="quilt", under="cloth_dove", head=None, throw=None, pillows=1, seed=5, base="walnut_box")


def nightstand(k, w, d, h):
    """A walnut bedside chest, a small clay lamp and a book on it."""
    with k.at(0, 0, d / 2):
        T.nightstand(k, w, d, h, "walnut_box")
    with k.at(-0.07, h, 0.05):
        T.table_lamp(k, "ceramic_sand", 0.36)
    with k.at(0.12, h, -0.07, turn=14):
        T.books_flat(k, 1, 0.19, 0.13, seed=8)


def wardrobe(k, w, d, h, tall=2.2):
    """A white wardrobe up to the ceiling's height: a door every half metre, a slot to pull each by."""
    m, zf = "white_lacquer", -d / 2
    n = max(1, round(w / 0.5))
    k.box(-w / 2 + 0.01, w / 2 - 0.01, 0, 0.08, zf + 0.05, d / 2, "gap", r=0)
    for s in (-1, 1):
        k.box(s * (w / 2 - 0.009) - 0.009, s * (w / 2 - 0.009) + 0.009, 0.0, h, zf + 0.001, d / 2, m, r=0.0015, grain="y")
    k.box(-w / 2 + 0.018, w / 2 - 0.018, h - 0.018, h, zf + 0.001, d / 2, m, r=0.0015)
    lo, hi = 0.95, 1.25
    k.box(-w / 2 + 0.018, w / 2 - 0.018, lo, hi, zf + 0.026, d / 2 - 0.01, "gap", r=0)
    left, right, top = -w / 2 + 0.018, w / 2 - 0.018, h - 0.018
    each = (right - left) / n
    for i in range(n):
        a, b = left + i * each, left + (i + 1) * each
        s = 1 if i % 2 == 0 else -1                                                  # the slot is beside the next door's
        e = b if s > 0 else a
        jointed(k, a, b, 0.083, lo, zf, "lr")
        jointed(k, a, b, hi, top, zf, "lrt")
        jointed(k, a if s > 0 else a + 0.03, b - 0.03 if s > 0 else b, lo, hi, zf, "l" if s > 0 else "r")
        k.box(a, b, 0.083, 0.095, zf, zf + 0.02, m, skip="-z")
        x = e - s * 0.03                                                             # the slot's own sides, in the thickness of the door
        k.quad((x, lo, zf), (0, 0, 0.0195), (0, hi - lo, 0), (s, 0, 0), m)
        for y, up in ((lo, 1), (hi, -1)):
            k.quad((min(e, x), y, zf), (0.03, 0, 0), (0, 0, 0.0195), (0, up, 0), m)
        k.box(min(e, x), max(e, x), lo, hi, zf + 0.017, zf + 0.0195, "champagne_", r=0)


def dresser(k, w, d, h):
    """A white chest of three drawers whose faces swell a little, an egg of a mirror on the wall over it."""
    m, zf = "white_lacquer", -d / 2
    k.box(-w / 2 + 0.03, w / 2 - 0.03, 0, 0.05, zf + 0.04, d / 2 - 0.02, "gap", r=0)
    k.box(-w / 2, w / 2, 0.05, h - 0.02, zf + 0.03, d / 2, m, r=0.004)
    k.box(-w / 2 - 0.004, w / 2 + 0.004, h - 0.022, h, zf - 0.004, d / 2, m, r=0.005)
    step = (h - 0.075) / 3
    for i in range(3):
        y0 = 0.053 + i * step
        ys = [0.0, 0.014 / step, *np.linspace(0, 1, 9)[1:-1], 1 - 0.014 / step, 1.0]
        rows = [(zf + 0.022 - 0.022 * math.sin(math.pi * min(1, 0.06 + 0.94 * q)) ** 0.5, y0 + step * q) for q in ys]
        n, long = len(rows), np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(rows), axis=0).T))])
        # The first and the last stretch hold the joint between two drawers, a line (see `jointed`).
        for v0, v1, edge in ((1, n - 2, None), (0, 1, 0), (n - 2, n - 1, n - 1)):
            P, N, S = [], [], []
            for x in np.linspace(-w / 2 + 0.002, w / 2 - 0.002, 7):
                for j in range(v0, v1 + 1):
                    a, b, (z, y) = rows[max(j - 1, 0)], rows[min(j + 1, n - 1)], rows[j]
                    P.append((x, y, z))
                    N.append(unit(np.array([0, a[0] - b[0], -(b[1] - a[1])]) * np.array([1, -1, 1])))
                    S.append((x + 2, y if edge is None else 4 + abs(long[j] - long[edge])))
            k.add(P, N, S, grid(np.arange(len(P)).reshape(7, -1)), m if edge is None else "lacquer_joint", raw=edge is not None)
        k.quad((-w / 2 + 0.002, y0, zf + 0.0125), (w - 0.004, 0, 0), (0, 0, 0.0095), (0, -1, 0), "joint_white")
        for s in (-1, 1):
            e = [(s * (w / 2 - 0.002), y, z) for z, y in rows]
            k.add(e + [(s * (w / 2 - 0.002), y0 + step * 0.5, zf + 0.03)], [(s, 0, 0)] * (n + 1), [(z + 1, y) for _, y, z in e] + [(zf + 1.03, y0 + step * 0.5)], [(n, q, q + 1) for q in range(n - 1)], m)
    pebble = lambda rx, ry: [(rx * math.cos(t) * (1 - 0.13 * math.sin(t)) + 0.012 * math.sin(2 * t), ry * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 56, endpoint=False)]
    k.sweep([(-0.18 + x, 1.5 + y, d / 2 - 0.009) for x, y in pebble(0.284, 0.444)], 0.0075, "champagne_", sides=8, closed=True)
    with k.at(0.27, h, -0.02):
        k.slab(round_rect(0.32, 0.18, 0.03, 4), 0, 0.012, "ceramic", r=0.003)
        with k.at(0.08, 0.012, 0.0):
            with k.into(k.group + ":glass"):
                k.lathe([(0, 0), (0.027, 0), (0.03, 0.004), (0.03, 0.075), (0.012, 0.092), (0.011, 0.105), (0, 0.106)], "glass", 20, hard=0.7, color="#5c97bd")
            k.lathe([(0.013, 0.104), (0.013, 0.128), (0, 0.13)], "champagne_", 16, hard=0.8)
        with k.at(-0.03, 0.012, 0.01):
            k.lathe([(0, 0), (0.033, 0), (0.036, 0.004), (0.036, 0.042), (0, 0.046)], "ceramic_sand", 22, hard=0.8)
        with k.at(-0.11, 0.012, 0.0):
            k.box(-0.022, 0.022, 0, 0.075, -0.022, 0.022, "ceramic_black", r=0.004)
    with k.at(-0.4, h, 0.0, turn=-8):
        T.books_flat(k, 2, 0.23, 0.17, seed=17)
    with k.at(-0.4, h + 0.047, 0.0):
        T.candle(k, 0.06)


def lowdresser(k, w, d, h):
    """A long low walnut chest, two times three drawers, a slot of shadow between them to pull them by. Its front is one sheet, with
    the slots and the joints beside the uprights drawn on it (fineFurniture.ts, for a chest of this size): cut in, the drawer under
    each slot hid most of the dark in it from where one stands, and what was left broke into dots and dashes, as each joint did."""
    m, zf = "walnut_box", -d / 2
    k.box(-w / 2 + 0.03, w / 2 - 0.03, 0, 0.05, zf + 0.04, d / 2 - 0.02, "gap", r=0)
    k.box(-w / 2, w / 2, h - 0.022, h, zf, d / 2, m, r=0.003, grain="x")
    k.box(-w / 2, w / 2, 0.05, 0.07, zf + 0.005, d / 2, m, r=0.002, grain="x")
    for x in (-w / 2 + 0.01, 0, w / 2 - 0.01):
        k.box(x - 0.01, x + 0.01, 0.07, h - 0.022, zf + 0.0022, d / 2, m, r=0, grain="y")
    assert (w, h) == (1.6, 0.6)
    k.box(-w / 2 + 0.018, w / 2 - 0.018, 0.068, h - 0.022, zf + 0.0022, zf + 0.02, m, r=0, skip="-z", grain="x")
    xs, ys = np.array([-0.8, -0.79, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.79, 0.8]), np.array([*np.linspace(0.068, h - 0.0225, 7), h - 0.02])        # on up behind the top's rounded edge
    n = len(xs) * len(ys)
    k.add([(x, y, zf + 0.002) for x in xs for y in ys], [(0, 0, -1)] * n, [(x + 3, y - 0.07 + 0.00725 + 4) for x in xs for y in ys], grid(np.arange(n).reshape(len(xs), len(ys))), "walnut_slots", raw=True)
    with k.at(-0.55, h, 0.02, turn=5):
        T.books_flat(k, 3, 0.24, 0.17, seed=31)
    with k.at(0.0, h, 0.03):
        k.lathe([(0, 0), (0.05, 0), (0.054, 0.005), (0.054, 0.1), (0.05, 0.106), (0, 0.106)], "cloth_dove", 26, hard=0.8)              # a small speaker
        k.lathe([(0, 0.1063), (0.045, 0.1063), (0.045, 0.108), (0, 0.108)], "plastic_white", 24, hard=0.8)
    with k.at(0.2, h, 0.02):
        T.vase(k, 0.16, "enamel_blue", 1)
    with k.at(0.58, h, 0.02, turn=-7):
        T.books_flat(k, 2, 0.24, 0.17, seed=37)


# ---------------------------------------------------------------- desks and shelves
def desk(k, w, d, h):
    """A walnut desk on two bent steel runners, a board between them at the back, a drawer under its top."""
    k.box(-w / 2, w / 2, h - 0.03, h, -d / 2, d / 2, "walnut_box", r=0.003, grain="x")
    for s in (-1, 1):
        x = s * (w / 2 - 0.11)
        r, lo, z = 0.024, 0.0065, d / 2 - 0.07                                      # one flat bar: down, over the floor, up again
        bend = [(r - r * math.cos(a), lo + r - r * math.sin(a)) for a in np.linspace(0, math.pi / 2, 6)]
        k.sweep([(x, h - 0.031, -z), *[(x, y, -z + q) for q, y in bend], *[(x, y, z - q) for q, y in bend[::-1]], (x, h - 0.031, z)], (0.016, 0.006), "chrome", "rect", worn=0.002, up=(1, 0, 0))
    k.box(-w / 2 + 0.13, w / 2 - 0.13, h - 0.36, h - 0.0302, d / 2 - 0.078, d / 2 - 0.062, "walnut_box", r=0.002, grain="x")
    k.box(-0.3, 0.3, h - 0.09, h - 0.031, -d / 2 + 0.06, d / 2 - 0.1, "walnut_box", r=0.002)
    k.box(-0.3, 0.3, h - 0.092, h - 0.031, -d / 2 + 0.04, -d / 2 + 0.058, "walnut_box", r=0.002)
    # A laptop half open, a notebook, a cup of pencils.
    with k.at(0.02, h, -0.02):
        k.box(-0.155, 0.155, 0.002, 0.012, -0.11, 0.11, "steel", r=0.003)
        k.box(-0.135, 0.135, 0.0118, 0.0126, -0.02, 0.085, "keys", r=0)
        k.box(-0.045, 0.045, 0.0118, 0.0124, -0.095, -0.035, "steel_dark", r=0)
        with k.at(0, 0.012, 0.108, tilt=-18):
            k.box(-0.155, 0.155, 0, 0.21, -0.004, 0.002, "steel", r=0.002)
            k.quad((-0.149, 0.008, -0.0045), (0.298, 0, 0), (0, 0.194, 0), (0, 0, -1), "black_glass")
    with k.at(0.44, h, -0.05, turn=9):
        T.books_flat(k, 2, 0.21, 0.15, seed=41)
    pencils(k, -0.5, h, 0.18)


def pencils(k, x, y, z, seed=1):
    k.lathe([(0, 0), (0.034, 0), (0.036, 0.004), (0.036, 0.095), (0.0325, 0.095), (0.0325, 0.006), (0, 0.006)], "ceramic", 22, x, z, y, hard=0.7)
    for i, c in enumerate(("#cf4f3e", "#3d6fc4", "#e9b949", "#4d9a63", "#d9803f", "#3a3a3d")):
        a = i * 1.05 + seed
        lean = (0.017 * math.cos(a), 0.017 * math.sin(a))
        tall = 0.15 + 0.02 * ((i * 7 + seed) % 3)
        dowel(k, (x - lean[0], y + 0.007, z - lean[1]), (x + lean[0] * 1.6, y + tall, z + lean[1] * 1.6), 0.0036, "toy_red", 6)
        dowel(k, (x + lean[0] * 1.6, y + tall, z + lean[1] * 1.6), (x + lean[0] * 1.75, y + tall + 0.014, z + lean[1] * 1.75), 0.0036, "ash", 6, 0.0006)


def desksetup(k, w, d, h):
    """An oak desk on a black frame, a drawer unit under it, two screens and all that lies on a desk in use."""
    m, top = "black_metal", h
    k.box(-w / 2, w / 2, top - 0.028, top, -d / 2, d / 2, "oak_table", r=0.003, grain="x")
    for x in (-w / 2 + 0.12, w / 2 - 0.5):
        k.box(x - 0.03, x + 0.03, 0.02, top - 0.066, 0.015, 0.075, m, r=0.003)
        k.box(x - 0.025, x + 0.025, 0.3, top - 0.068, 0.02, 0.07, "gunmetal", r=0.002)
        k.box(x - 0.035, x + 0.035, 0, 0.022, -d / 2 + 0.06, d / 2 - 0.02, m, r=0.004)
        k.box(x - 0.03, x + 0.03, top - 0.066, top - 0.028, -d / 2 + 0.09, d / 2 - 0.05, m, r=0.002)
    k.box(-w / 2 + 0.12, w / 2 - 0.5, top - 0.075, top - 0.034, 0.05, 0.09, m, r=0.002)
    x = w / 2 - 0.24                                                                     # the drawer unit
    k.box(x - 0.21, x + 0.21, 0.035, 0.63, -d / 2 + 0.17, d / 2 - 0.05, "graphite", r=0.003)
    for i, (y0, y1) in enumerate(((0.04, 0.29), (0.294, 0.455), (0.459, 0.62))):
        front(k, x - 0.208, x + 0.208, y0, y1, -d / 2 + 0.15, "graphite")
        k.box(x - 0.208, x + 0.208, y1 - 0.0005, y1 + 0.0036, -d / 2 + 0.16, -d / 2 + 0.17, "gap", r=0)
    for sx in (-1, 1):
        for z in (-d / 2 + 0.21, d / 2 - 0.09):
            with k.at(x + sx * 0.17, 0.02, z, roll=90):
                k.lathe([(0, -0.008), (0.019, -0.008), (0.02, 0), (0.019, 0.008), (0, 0.008)], "rubber", 12)
    k.slab(round_rect(0.9, 0.4, 0.012, 3, -0.12, -0.1), top, top + 0.003, "felt", r=0.001)
    # The keyboard: its keys row by row.
    kx, kz, ky = -0.12, -0.1, top + 0.003
    k.box(kx - 0.22, kx + 0.22, ky, ky + 0.011, kz - 0.068, kz + 0.068, "graphite", r=0.004)
    for r in range(5):
        x0 = kx - 0.213
        wide = ((1.5,) + (1,) * 12 + (1.6,) if r == 1 else (1.8,) + (1,) * 11 + (2.3,) if r == 2 else (2.3,) + (1,) * 10 + (2.8,) if r == 3 else (1.3, 1.3, 1.3, 6.2, 1.3, 1.3, 1.2, 1.2) if r == 4 else (1,) * 13 + (2.1,))
        unit_ = 0.426 / sum(wide)
        for q in wide:
            k.box(x0 + 0.0012, x0 + q * unit_ - 0.0012, ky + 0.011, ky + 0.0165, kz + 0.062 - r * 0.0252 - 0.0225, kz + 0.062 - r * 0.0252, "keys", r=0.0012, skip="")
            x0 += q * unit_
    with k.at(0.3, ky, -0.12, turn=6):
        loft(k, [T.soft_ring(0.06 * a, 0.108 * a, 0.028 * a, 0, 0, 3, y) for a, y in ((0.94, 0.0), (1.0, 0.008), (0.93, 0.022), (0.7, 0.032), (0.3, 0.036))], "graphite")
        k.box(-0.004, 0.004, 0.03, 0.0385, -0.04, -0.022, "gunmetal", r=0.002)
    # The wide screen on its stand, a bar of light on it; the tall one turned in beside it.
    k.box(-0.12 - 0.13, -0.12 + 0.13, top, top + 0.012, 0.11, 0.29, m, r=0.004)
    k.box(-0.12 - 0.024, -0.12 + 0.024, top + 0.01, top + 0.36, 0.232, 0.246, m, r=0.004)
    k.box(-0.12 - 0.41, -0.12 + 0.41, top + 0.152, top + 0.518, 0.1905, 0.214, "plastic_black", r=0.004)
    k.box(-0.12 - 0.2, -0.12 + 0.2, top + 0.22, top + 0.42, 0.212, 0.234, "plastic_black", r=0.004)
    k.sweep([(-0.12 - 0.23, top + 0.533, 0.217), (-0.12 + 0.23, top + 0.533, 0.217)], 0.0105, m, sides=12)
    k.box(0.55 - 0.09, 0.55 + 0.09, top, top + 0.012, 0.11, 0.25, m, r=0.004)
    k.box(0.55 - 0.02, 0.55 + 0.02, top + 0.01, top + 0.45, 0.19, 0.204, m, r=0.003)
    with k.at(0.55, top + 0.43, 0.17, turn=-math.degrees(0.35)):
        k.box(-0.185, 0.185, -0.31, 0.31, -0.0165, 0.006, "plastic_black", r=0.004)
        k.box(-0.08, 0.08, -0.12, 0.12, 0.004, 0.03, "plastic_black", r=0.004)
    with k.at(0.4, top, 0.02):
        T.mug(k, "ceramic")
    pencils(k, -0.78, top, 0.2, 3)
    with k.at(-0.6, top, 0.24):                                                             # a speaker
        k.box(-0.055, 0.055, 0, 0.18, -0.06, 0.05, "plastic_black", r=0.006)
        for y, r in ((0.062, 0.038), (0.135, 0.017)):
            with k.at(0, y, -0.0605, tilt=-90):
                k.lathe([(r, 0), (r * 0.96, 0.0025), (r * 0.8, -0.003), (r * 0.3, -0.001), (0, 0.003)], "rubber", 24, hard=0.9)
    with k.at(0.78, top, -0.14, turn=8):
        T.books_flat(k, 3, 0.22, 0.16, seed=51)
    with k.at(0.82, top, 0.25):                                                             # headphones on their stand
        k.lathe([(0, 0), (0.06, 0), (0.06, 0.006), (0.008, 0.012), (0.006, 0.02), (0.006, 0.25), (0, 0.25)], m, 24, hard=0.8)
        k.box(-0.02, 0.02, 0.246, 0.262, -0.018, 0.018, m, r=0.004)
        k.sweep([(0.088 * math.cos(a), 0.18 + 0.092 * math.sin(a), 0) for a in np.linspace(-0.1, math.pi + 0.1, 15)], (0.006, 0.014), "rubber", "rect", worn=0.003, up=(1, 0, 0))
        for s in (-1, 1):
            k.cushion(s * 0.088 - 0.017, s * 0.088 + 0.017, 0.118, 0.205, -0.036, 0.036, "leather_black", r=0.016, seg=2)
    with k.at(-0.83, top, -0.18):
        T.herbs(k, 2, "terracotta", "leaf")


def shelves(k, w, d, h):
    """Two oak shelves that float on the wall, books, small plants and a few loved things on them."""
    wall = d / 2
    for y in (1.4, 1.8):
        k.box(-w / 2, w / 2, y, y + 0.035, -d / 2, wall, "oak_table", r=0.003, grain="x")
        k.box(-w / 2 + 0.02, w / 2 - 0.02, y - 0.001, y + 0.004, -d / 2 + 0.022, -d / 2 + 0.036, "champagne_", r=0)
    with k.at(-w / 2 + 0.05, 1.835, wall - 0.02):
        T.books_row(k, 0.4, 0.25, 0.17, seed=61)
    with k.at(0.05, 1.835, 0.0, turn=9):
        T.books_flat(k, 2, 0.2, 0.15, seed=64)
    with k.at(0.05, 1.878, 0.0):
        T.bowl(k, 0.045, 0.035, "ceramic_sand")
    with k.at(w / 2 - 0.13, 1.835, 0.01):
        T.vase(k, 0.2, "ceramic_black", 0)
    with k.at(-w / 2 + 0.16, 1.435, 0.01):
        T.trailing_pot(k, 0.42, 9, 3, "ceramic")
    with k.at(0.0, 1.435, 0.07, tilt=-9):                                                   # a small framed drawing leaning on the wall
        k.box(-0.08, 0.08, 0, 0.21, -0.006, 0.006, "black_wood", r=0.002)
        k.quad((-0.07, 0.01, -0.0065), (0.14, 0, 0), (0, 0.19, 0), (0, 0, -1), "paper", color="#ece7dc")
        with k.at(0.0, 0.1, -0.0068, tilt=-90):
            k.lathe([(0.042, 0), (0, 0)], "matt_sand", 28, color="#b5795a")
    with k.at(0.17, 1.435, 0.0):
        T.flask(k, 0.23, "#2b3130")
    with k.at(w / 2 - 0.14, 1.435, 0.0):
        T.herbs(k, 5, "ceramic", "leaf_pale")


def slatwall(k, w, d, h):
    """Upright oak slats on dark felt, from floor to ceiling."""
    z = d / 2
    k.box(-w / 2, w / 2, 0, h, z - 0.012, z, "felt", r=0)
    n = round(w / 0.05)
    for i in range(n):
        x = -w / 2 + (i + 0.5) * w / n
        k.box(x - 0.0145, x + 0.0145, 0, h, z - 0.036, z - 0.011, "oak_slat", r=0.0016, grain="y")


def print_(k, w, d, h):
    """A slim black wooden frame round a picture (the picture itself is furnishing.ts's)."""
    y0, z = 1.25, -d / 2
    for a, b, c, e in ((-w / 2, w / 2, y0, y0 + 0.017), (-w / 2, w / 2, h - 0.017, h), (-w / 2, -w / 2 + 0.017, y0 + 0.017, h - 0.017), (w / 2 - 0.017, w / 2, y0 + 0.017, h - 0.017)):
        k.box(a, b, c, e, z - 0.006, d / 2, "black_wood", r=0.0015)
    k.box(-w / 2 + 0.015, w / 2 - 0.015, y0 + 0.015, h - 0.015, z, d / 2, "matt_white", r=0)


def gymball(k, w, d, h):
    """A large ball of black rubber, ribbed, a little flat where it rests."""
    r, prof = w / 2, []
    for a in np.linspace(-math.pi / 2, math.pi / 2, 61):
        rib = 0.0022 * max(0.0, math.cos(a * 22)) * (abs(a) < 1.25)
        prof.append((max(0.0, (r + rib) * math.cos(a)), max(0.002, h / 2 + (r + rib) * math.sin(a))))
    with k.at(0, h / 2, 0, tilt=14, roll=20):
        with k.at(0, -h / 2, 0):
            k.lathe(prof, "rubber", 44, hard=2)
    k.lathe([(0, 0.0015), (0.09, 0.0015), (0.11, 0.004)], "rubber", 24, hard=1)


def smartbike(k, w, d, h):
    """An indoor bike on its mat, a wide screen on a stand before the rider."""
    m, g = "graphite", "gunmetal"
    k.slab(round_rect(w, 1.4, 0.03, 4, 0, 0.25), 0, 0.008, "rubber", r=0.003)
    Z = lambda z: -z                                                                       # the rider looks to the front (-z)
    for z in (-0.75, 0.3):
        k.box(-0.27, 0.27, 0.008, 0.045, Z(z) - 0.035, Z(z) + 0.035, g, r=0.012)
        for s in (-1, 1):
            k.lathe([(0, 0.008), (0.02, 0.008), (0.022, 0.02), (0, 0.022)], "rubber", 14, s * 0.25, Z(z))
    # One long beam, two posts, the wheel in its shell between them.
    k.sweep(curve([(0, 0.075, Z(-0.75)), (0, 0.12, Z(-0.45)), (0, 0.13, Z(-0.1)), (0, 0.075, Z(0.3))], 5), (0.045, 0.04), m, "rect", worn=0.015)
    k.sweep([(0, 0.12, Z(-0.38)), (0, 0.6, Z(-0.47))], (0.045, 0.034), m, "rect", worn=0.014)
    k.sweep([(0, 0.55, Z(-0.46)), (0, 0.84, Z(-0.515))], (0.021, 0.017), "steel", "rect", worn=0.006)
    k.sweep([(0, 0.12, Z(0.02)), (0, 0.62, Z(0.17))], (0.05, 0.036), m, "rect", worn=0.014)
    k.sweep([(0, 0.58, Z(0.158)), (0, 0.93, Z(0.262))], (0.021, 0.017), "steel", "rect", worn=0.006)
    with k.at(0, 0.36, Z(-0.12), roll=90):
        k.lathe([(0, -0.05), (0.19, -0.05), (0.225, -0.035), (0.232, 0), (0.225, 0.035), (0.19, 0.05), (0, 0.05)], m, 44, hard=0.7)
        for s in (-1, 1):
            k.lathe([(0.15, s * 0.0505), (0.153, s * 0.053), (0.17, s * 0.053), (0.173, s * 0.0505)][::s], "champagne_", 40, hard=0.8)
    with k.at(0, 0.3, Z(-0.2), roll=90):
        k.lathe([(0, -0.085), (0.03, -0.085), (0.03, 0.085), (0, 0.085)], g, 20, hard=0.8)
    for s in (-1, 1):                                                                       # cranks and pedals
        k.box(s * 0.09 - 0.009, s * 0.09 + 0.009, 0.3 - 0.185 * (s > 0), 0.3 + 0.185 * (s < 0), Z(-0.2) - 0.014, Z(-0.2) + 0.014, g, r=0.005)
        k.box(min(s * 0.1, s * 0.2), max(s * 0.1, s * 0.2), 0.3 - s * 0.172 - 0.012, 0.3 - s * 0.172 + 0.012, Z(-0.2) - 0.045, Z(-0.2) + 0.045, "rubber", r=0.006)
    # The saddle: narrow in front, wide behind.
    rings = []
    for t in np.linspace(0, 1, 11):
        z, half, tall = Z(-0.38 - 0.27 * t), float(np.interp(t, (0, 0.1, 0.45, 0.8, 0.95, 1), (0.008, 0.02, 0.03, 0.07, 0.072, 0.045))), 0.03
        y = 0.885 + 0.012 * math.cos(t * 5) + 0.012 * t
        rings.append([(half * math.cos(a), y + (tall * 0.55 if math.sin(a) > 0 else tall * 0.75) * math.sin(a) * (1 - 0.25 * math.cos(a) ** 2), z) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)])
    loft(k, rings, "leather_black")
    k.box(-0.018, 0.018, 0.83, 0.868, Z(-0.515) - 0.05, Z(-0.515) + 0.05, g, r=0.006)
    # The bars: a cross bar, two that drop, hoods to rest on, a bottle, a towel over it.
    k.box(-0.02, 0.02, 0.915, 0.955, Z(0.31), Z(0.2), g, r=0.008)
    dowel(k, (-0.21, 0.955, Z(0.29)), (0.21, 0.955, Z(0.29)), 0.0155, "rubber", 14)
    for s in (-1, 1):
        bent(k, [(s * 0.205, 0.955, Z(0.29)), (s * 0.214, 0.956, Z(0.34)), (s * 0.217, 0.94, Z(0.385)), (s * 0.219, 0.895, Z(0.385)), (s * 0.221, 0.862, Z(0.34)), (s * 0.222, 0.856, Z(0.27))], 0.0155, "rubber", 5, 12)
        k.cushion(s * 0.217 - 0.017, s * 0.217 + 0.017, 0.95, 0.99, Z(0.43), Z(0.35), "rubber", r=0.014)
    with k.at(0, 0.44, Z(0.06), tilt=16):
        k.lathe([(0, 0), (0.034, 0), (0.0365, 0.006), (0.0365, 0.13), (0.03, 0.15), (0.033, 0.165), (0.02, 0.185), (0, 0.188)], "plastic_white", 22, z=-0.085, hard=0.8)
    # The screen's stand (its picture is furnishing.ts's, at z 0.761).
    z = Z(0.78)
    k.slab(round_rect(0.5, 0.36, 0.03, 4, 0, z), 0, 0.012, "black_metal", r=0.004)
    k.box(-0.025, 0.025, 0.012, 1.15, z - 0.0125, z + 0.0125, "black_metal", r=0.006)
    k.box(-0.488, 0.488, 0.952, 1.527, z - 0.014, z + 0.0175, "plastic_black", r=0.004)
    k.box(-0.2, 0.2, 1.08, 1.4, z - 0.028, z - 0.012, "plastic_black", r=0.004)


def washer(k, w, d, h):
    with k.at(0, 0, d / 2):
        T.washing_machine(k, False, h, w, d)


# ---------------------------------------------------------------- for children
def kidsdesk(k, w, d, h):
    """A long low desk of pale ash: open shelves at one end, a box on them, two places to draw along the rest."""
    m, t = "rose_oak", 0.024
    x0, x1, zf, zb = -w / 2, -w / 2 + 0.75, -d / 2, d / 2
    k.box(x0, w / 2, h - t, h, zf, zb, m, r=0.0025, grain="x")
    for x in (x0 + t / 2, x1 - t / 2, 0.25, w / 2 - t / 2):
        k.box(x - t / 2, x + t / 2, 0, h - t, zf + 0.004, zb, m, r=0.002, grain="y")
    k.box(x0 + t, x1 - t, 0.0, t, zf + 0.004, zb, m, r=0.0015, grain="x")
    k.box(x0 + t, x1 - t, (h - t) / 2, (h - t) / 2 + t * 0.8, zf + 0.012, zb, m, r=0.0015, grain="x")
    k.box(x0 + t, x1 - t, t, h - t, zb - 0.008, zb, m, r=0, grain="x")
    k.box(x1, w / 2 - t, h - 0.12, h - t, zb - 0.03, zb - 0.012, m, r=0.002, grain="x")
    for x in (x0 + t / 2, x0 + 0.45 - t / 2):
        k.box(x - t / 2, x + t / 2, h, h + 0.4 - t, zf + 0.004, zb, m, r=0.002, grain="y")
    k.box(x0, x0 + 0.45, h + 0.4 - t, h + 0.4, zf + 0.004, zb, m, r=0.0025, grain="x")
    for x, s in ((-0.36, 1), (0.72, 4)):
        pencils(k, x, h, 0.12, s)
    with k.at(0.1, h, -0.05, turn=7):
        k.box(-0.15, 0.15, 0, 0.0012, -0.105, 0.105, "paper", r=0, color="#fbf8f0")
        for i, (a, b, c) in enumerate((("#e9b949", 0.055, 0.03), ("#4d9a63", -0.07, -0.05), ("#cf4f3e", 0.0, -0.03), ("#3d6fc4", -0.05, 0.035))):         # a child's drawing
            k.lathe([(0.021 + 0.004 * (i % 2), 0.0016), (0, 0.0016)], "matt_sand", 16, b, c, color=a)
    with k.at(0.19, h + 0.0045, -0.09):
        dowel(k, (0, 0, 0), (0.14, 0, 0.03), 0.0038, "toy_blue", 6)
    with k.at(0.82, h, -0.06, turn=-12):
        k.box(-0.15, 0.15, 0, 0.0012, -0.105, 0.105, "paper", r=0, color="#fbf8f0")
        dowel(k, (-0.08, 0.005, 0.03), (0.05, 0.005, -0.04), 0.0038, "toy_green", 6)
    with k.at(x0 + 0.2, t, 0.0, turn=4):
        T.books_flat(k, 4, 0.28, 0.2, seed=71)
    with k.at(x0 + 0.54, t, 0.02, turn=-5):
        T.books_flat(k, 2, 0.29, 0.21, seed=74)
    with k.at(x0 + 0.05, (h - t) / 2 + t * 0.8, zb - 0.02):
        T.books_row(k, 0.52, 0.215, 0.16, seed=77)
    with k.at(x0 + 0.05, h, zb - 0.02):
        T.books_row(k, 0.24, 0.3, 0.19, seed=79)
    with k.at(x0 + 0.225, h + 0.4, 0.0, turn=5):
        T.books_flat(k, 2, 0.24, 0.17, seed=81)
    with k.at(x0 + 0.36, h, -0.03):                                                         # a wooden bear's worth of blocks
        blocks(k)


def blocks(k):
    for x, y, z, turn, m in ((0, 0, 0, 8, "toy_red"), (0.05, 0, 0.02, -6, "toy_yellow"), (0.022, 0.042, 0.01, 20, "toy_blue")):
        with k.at(x, y, z, turn=turn):
            k.box(-0.02, 0.02, 0, 0.04, -0.02, 0.02, m, r=0.003)


def kidstable(k, w, d, h):
    """A play table in pink and mint: rings on a peg, blocks, a bead run."""
    k.slab(round_rect(w, d, 0.09, 6), h - 0.022, h, "toy_pink", r=0.005)
    k.slab(round_rect(w + 0.016, d + 0.016, 0.095, 6), h - 0.05, h - 0.02, "mint", r=0.006)
    for sx in (-1, 1):
        for sz in (-1, 1):
            dowel(k, (sx * (w / 2 - 0.075), h - 0.05, sz * (d / 2 - 0.075)), (sx * (w / 2 - 0.04), 0, sz * (d / 2 - 0.04)), 0.021, "mint", 14, 0.015)
    for s in (-1, 1):
        dowel(k, (s * (w / 2 - 0.054), 0.18, -(d / 2 - 0.054)), (s * (w / 2 - 0.054), 0.18, d / 2 - 0.054), 0.0095, "ash", 10)
    with k.at(-0.15, h, -0.12):
        dowel(k, (0, 0, 0), (0, 0.105, 0), 0.006, "ash", 10)
        k.ball(0.011, "ash", 0, 0.108, 0, 12, 8)
        for i, (c, r) in enumerate((("toy_red", 0.05), ("toy_yellow", 0.043), ("toy_green", 0.036), ("toy_blue", 0.029))):
            k.sweep([(x, 0.012 + i * 0.022, z) for x, z in circle(r - 0.011, 24)], 0.011, c, sides=10, closed=True)
    with k.at(0.1, h, -0.09, turn=15):
        blocks(k)
    with k.at(0.05, h, 0.12):                                                               # beads on bent wires
        k.box(-0.16, 0.16, 0, 0.014, -0.045, 0.045, "ash", r=0.004)
        for m, pts, at in (("toy_red", [(-0.14, 0.01, -0.02), (-0.12, 0.13, -0.02), (-0.03, 0.17, -0.02), (0.02, 0.06, -0.02), (0.08, 0.14, -0.02), (0.14, 0.01, -0.02)], (4, 6, 7)), ("toy_blue", [(-0.13, 0.01, 0.025), (-0.09, 0.09, 0.025), (0.0, 0.12, 0.025), (0.09, 0.09, 0.025), (0.13, 0.01, 0.025)], (5, 7, 11))):
            line = curve(pts, 4)
            k.sweep(line, 0.0024, m, sides=6)
            for j, q in enumerate(at):
                k.ball(0.0125, ("toy_yellow", "toy_green", "toy_pink")[j], *line[q], 12, 8)


def kidschair(k, w, d, h):
    """A little chair of pale wood: turned legs, a hollowed seat, five spindles up to a bent rail."""
    m, seat = "ash", 0.3
    k.slab(round_rect(w - 0.01, d - 0.03, 0.055, 6, 0, -0.008), seat - 0.022, seat, m, r=0.006)
    for sx in (-1, 1):
        for sz in (-1, 1):
            top, foot = (sx * (w / 2 - 0.055), seat - 0.02, sz * (d / 2 - 0.062) - 0.008), (sx * (w / 2 - 0.014), 0, sz * (d / 2 - 0.014))
            k.sweep([top, (top[0] * 0.75 + foot[0] * 0.25, seat * 0.72, top[2] * 0.75 + foot[2] * 0.25), (top[0] * 0.45 + foot[0] * 0.55, seat * 0.42, top[2] * 0.45 + foot[2] * 0.55), foot], 0.0125, m, sides=12, scale=[0.8, 1.05, 1.12, 0.72])
    for s in (-1, 1):
        dowel(k, (s * (w / 2 - 0.034), 0.135, -(d / 2 - 0.04)), (s * (w / 2 - 0.034), 0.135, d / 2 - 0.04), 0.0068, m, 9)
    dowel(k, (-(w / 2 - 0.034), 0.135, 0), (w / 2 - 0.034, 0.135, 0), 0.0068, m, 9)
    arc = lambda x: d / 2 - 0.028 - 0.22 * x * x
    k.sweep([(x, h - 0.024, arc(x) + 0.004) for x in np.linspace(-w / 2 + 0.008, w / 2 - 0.008, 9)], (0.024, 0.0085), m, "rect", worn=0.007)
    for i in range(5):
        x = (i - 2) * 0.056
        k.sweep([(x * 0.93, seat - 0.004, arc(x) - 0.018), (x * 0.97, seat + 0.1, arc(x) - 0.008), (x, h - 0.03, arc(x) + 0.004)], 0.0068 if abs(i - 2) < 2 else 0.0088, m, sides=9, scale=[0.85, 1.15, 0.8])


# id: (what draws it, whether it stands on a floor, the wall behind it: metres from its middle or None)
PIECES = {
    "chair": (chair, 1, None), "oval220": (oval220, 1, None), "lsofa": (lsofa, 1, None), "pouf": (pouf, 1, None), "roundcoffee": (roundcoffee, 1, None),
    "rug200": (lambda k, w, d, h: flat_rug(k, w, d, "rug_arcs"), 1, None), "rug160": (lambda k, w, d, h: flat_rug(k, w, d, "rug_fleck", 0.018, 0.016), 1, None),
    "ruground": (lambda k, w, d, h: round_rug(k, w, "rug_plum", 0.018, 0.016), 1, None), "rugjute": (lambda k, w, d, h: round_rug(k, w, "jute", 0.012, 0.007), 1, None),
    "tvunit": (tvunit, 1, 0.229), "plant": (palm, 1, None), "pendants": (pendants, 0, None), "globes": (globes, 0, None), "rattandome": (rattandome, 0, None), "tracklight": (tracklight, 0, None),
    "bed180": (bed180, 1, 1.05), "bed90": (bed90, 1, 1.025), "nightstand": (nightstand, 1, 0.2), "wardrobe200": (wardrobe, 1, 0.3), "wardrobe100": (wardrobe, 1, 0.3), "dresser": (dresser, 1, 0.225), "lowdresser": (lowdresser, 1, 0.225),
    "desk": (desk, 1, None), "desksetup": (desksetup, 1, None), "shelves": (shelves, 0, 0.12), "slatwall": (slatwall, 0, 0.02), "print": (print_, 0, 0.015), "gymball": (gymball, 1, None), "smartbike": (smartbike, 1, None), "washer": (washer, 1, 0.3),
    "kidsdesk": (kidsdesk, 1, 0.225), "kidstable": (kidstable, 1, None), "kidschair": (kidschair, 1, None),
}


# ---------------------------------------------------------------- building, shade, file
def build(work):
    mats = {**MATS, **MINE, "rattan_": ("#bd9a68", "wicker", 0.75, 0)}
    palette = Palette(mats)
    sizes = {i["id"]: i["size"] for i in json.loads((HERE.parent / "web/shared/furniture.json").read_text(encoding="utf-8"))["items"]}
    out, head = {}, dict(kinds=KINDS + OWN, pieces=[])
    for n, (key, (draw, stands, wall)) in enumerate(PIECES.items()):
        k = Kit(False, 31 + n, palette)
        draw(k, *sizes[key])
        groups = []
        for name, g in k.groups.items():
            i = len(groups)
            for c in "PNTMF":
                out[f"{key}_{i}_{c}"] = np.concatenate(g[c])
            groups.append(1 if name.endswith(":cut") else 2 if name.endswith(":glass") else 0)
        P = np.concatenate([out[f"{key}_{i}_P"] for i in range(len(groups))])
        tri = sum(len(out[f"{key}_{i}_F"]) for i in range(len(groups)))
        head["pieces"].append(dict(id=key, groups=groups, stands=stands, wall=wall, size=sizes[key]))
        lo, hi = P.min(axis=0), P.max(axis=0)
        w, d, h = sizes[key]
        over = [f"{a} {b:+.3f}" for a, b in (("left", -w / 2 - lo[0]), ("right", hi[0] - w / 2), ("front", -d / 2 - lo[2]), ("back", hi[2] - d / 2), ("top", hi[1] - h), ("foot", -lo[1])) if b > 0.012]
        print(f"{key:12s} {tri:6d} triangles {len(P):6d} corners  {'; '.join(over)}")
    lin = lambda hexa: [((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in (int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5))]
    head["palette"] = [dict(r, linear=lin(r["color"])) for r in palette.rows]
    work.mkdir(parents=True, exist_ok=True)
    np.savez(work / "pieces.npz", **out)
    (work / "pieces.json").write_text(json.dumps(head), encoding="utf-8", newline="")
    print(len(PIECES), "pieces,", sum(len(v) for q, v in out.items() if q.endswith("_F")), "triangles,", len(palette.rows), "colours")


GLOWS = {"glow", "glow_soft", "fire", "flame", "shade"}


def shade(work):
    """How much of the light round it comes to each corner of a piece, and to the floor it stands on, by rays (in Blender)."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    head = json.loads((work / "pieces.json").read_text(encoding="utf-8"))
    data = np.load(work / "pieces.npz")
    rnd = np.random.default_rng(7)
    n = 56
    i = np.arange(n)
    u, v = (i + 0.5) / n, (i * 0.6180339887) % 1.0
    up = np.stack([np.sqrt(u) * np.cos(2 * np.pi * v), np.sqrt(1 - u), np.sqrt(u) * np.sin(2 * np.pi * v)], 1)          # more of them along the normal
    out = {}

    def light(tree, P, N, stands, wall, own):
        got = np.empty(len(P), np.float32)
        spin = rnd.uniform(0, 2 * np.pi, len(P))
        for q in range(len(P)):
            nor = N[q]
            a = np.array([0.0, 0, 1]) if abs(nor[2]) < 0.9 else np.array([1.0, 0, 0])
            t = np.cross(nor, a)
            t /= np.linalg.norm(t)
            b = np.cross(nor, t)
            c, s = math.cos(spin[q]), math.sin(spin[q])
            x, z = up[:, 0] * c - up[:, 2] * s, up[:, 0] * s + up[:, 2] * c
            way = x[:, None] * t + up[:, 1:2] * nor + z[:, None] * b
            p = P[q] + nor * 0.0035
            o, total = Vector(p), 0.0
            for w in way:
                hit = tree.ray_cast(o, Vector(w), 1.5)[3]
                far = 1.5 if hit is None else hit
                val = 1.0 if hit is None else (0.16 if own else 0.06) + 0.8 * min(1.0, far / 1.1) ** 0.75
                if own and stands and w[1] < -1e-3 and -p[1] / w[1] < far:
                    val = 0.3 + 0.7 * min(1.0, max(0.0, -p[1] / w[1]) / 0.7)
                    far = -p[1] / w[1]
                if own and wall is not None and w[2] > 1e-3 and (wall - p[2]) / w[2] < far:
                    val = 0.45 + 0.55 * min(1.0, max(0.0, (wall - p[2]) / w[2]) / 0.6)
                total += val
            got[q] = total / n
        return got
    for piece in head["pieces"]:
        key, V, F, base = piece["id"], [], [], 0
        for g, kind in enumerate(piece["groups"]):
            if kind == 2:
                continue
            P = data[f"{key}_{g}_P"]
            f = data[f"{key}_{g}_F"]
            if kind == 1:                                                        # half of a leaf's strip is no leaf
                f = f[::2]
            V.append(P)
            F.append(f + base)
            base += len(P)
        V, F = np.concatenate(V), np.concatenate(F)
        tree = BVHTree.FromPolygons([Vector(p) for p in V], [tuple(int(c) for c in f) for f in F])
        for g, kind in enumerate(piece["groups"]):
            if kind != 2:
                out[f"{key}_{g}"] = light(tree, data[f"{key}_{g}_P"], data[f"{key}_{g}_N"], piece["stands"], piece["wall"], True)
        flat = V[:, 1].max() < 0.03
        if piece["stands"] and not flat:
            low = V[V[:, 1] < 1.2]
            x0, x1, z0, z1 = low[:, 0].min() - ROUND, low[:, 0].max() + ROUND, low[:, 2].min() - ROUND, low[:, 2].max() + ROUND
            nx, nz = math.ceil((x1 - x0) / SEE), math.ceil((z1 - z0) / SEE)
            xs, zs = x0 + (np.arange(nx) + 0.5) * SEE, z0 + (np.arange(nz) + 0.5) * SEE
            P = np.array([(x, 0.001, z) for z in zs for x in xs])
            got = light(tree, P, np.tile([0.0, 1.0, 0.0], (len(P), 1)), False, None, False).reshape(nz, nx)
            out[f"{key}_floor"] = got
            out[f"{key}_at"] = np.array([x0, z0, SEE])
        print(key, len(V), "corners", flush=True)
    np.savez(work / "shade.npz", **out)


def pack(work, path):
    from home_pack import GRAIN, STEP, Out, eased, evened, octa
    from PIL import Image
    head = json.loads((work / "pieces.json").read_text(encoding="utf-8"))
    data, dark = np.load(work / "pieces.npz"), np.load(work / "shade.npz")
    kinds = head["kinds"]
    out, pieces, rows, rooms, floors = Out(), [], [], [], {}
    for piece in head["pieces"]:
        key, groups = piece["id"], []
        mine = [[data[f"{key}_{i}_{c}"] for c in "PNTMF"] for i in range(len(piece["groups"]))]
        lo = np.min([g[0].min(axis=0) for g in mine], axis=0)
        for i, (kind, (P, N, S, M, F)) in enumerate(zip(piece["groups"], mine)):
            q, t = np.round((P - lo) / STEP).astype(int), np.round(S / GRAIN).astype(int)
            assert q.max() < 65536 and 0 <= t.min() and t.max() < 65536, (key, q.max(), t.min(), t.max())
            out.put(q, 16)
            out.put(octa(N), 8)
            out.put(t, 16)
            out.put(M, 8)
            out.put(F.ravel(), 24)
            groups.append([kind, len(P), len(F) * 3])
            if kind != 2:
                a = dark[f"{key}_{i}"].astype(float)[:, None]
                a = evened(eased(a, F), P, N, F)
                rows.append(np.concatenate([np.zeros((len(P), 3)), np.sqrt(np.clip(a, 0, 1)), np.zeros((len(P), 2))], axis=1))
        pieces.append([*[round(float(v), 5) for v in lo], groups, 1])
        rooms.append(key)
        if f"{key}_floor" in dark:
            floors[key] = dark[f"{key}_floor"]
    out.put(np.round(np.concatenate(rows) * 255), 8)
    # The shade on the floor of all of them on one picture, the tallest first.
    wide, x, y, tall, at = 512, 0, 0, 0, {}
    for key in sorted(floors, key=lambda q: -floors[q].shape[0]):
        h, w = floors[key].shape
        if x + w + 2 > wide:
            x, y, tall = 0, y + tall, 0
        at[key] = (x + 1, y + 1, w, h)
        x, tall = x + w + 2, max(tall, h + 2)
    sheet = np.zeros((math.ceil((y + tall) / 4) * 4, wide))
    for key, (x, y, w, h) in at.items():
        a = np.clip(1 - floors[key], 0, 1)
        far = np.minimum.outer(np.minimum(np.arange(h), np.arange(h)[::-1]), np.full(w, 1e9)).clip(0, 8) / 8
        far = np.minimum(far, np.minimum.outer(np.full(h, 1e9), np.minimum(np.arange(w), np.arange(w)[::-1])).clip(0, 8) / 8)          # nothing is left at its edge
        for _ in range(2):
            p = np.pad(a, 1, "edge")
            a = (p[1:-1, 1:-1] * 4 + p[:-2, 1:-1] * 2 + p[2:, 1:-1] * 2 + p[1:-1, :-2] * 2 + p[1:-1, 2:] * 2 + p[:-2, :-2] + p[2:, 2:] + p[:-2, 2:] + p[2:, :-2]) / 16
        sheet[y:y + h, x:x + w] = np.maximum(0, a - 0.02) * far
    im = Image.fromarray(np.round(np.clip(sheet, 0, 1) * 255).astype(np.uint8))
    pic = io.BytesIO()
    im.save(pic, "WEBP", quality=82, method=6)
    floor = {key: [*at[key], *[round(float(v), 4) for v in dark[f"{key}_at"]]] for key in at}
    line = dict(kinds=kinds, rooms=rooms, step=STEP, grain=GRAIN, scale=[1, 1, 1, 1], palette=[[r["color"], kinds.index(r["kind"]), r["rough"], r["metal"]] for r in head["palette"]], pieces=pieces,
                places=[[i, i, 0, 0, 0, 0, 0] for i in range(len(pieces))], shell=[], lamps=[], seen=[[0, 1, 0, -1, 1, -1, 1, 2, 1, 1]], through=[[-1, 0, 0, 0, 1, 0, 0, 1, "", 1]], bright=1, corner=[0, 0], u=[1, 0], d=[0, -1], floor=0,
                shade=dict(size=[wide, sheet.shape[0]], at=floor))
    raw = json.dumps(line, separators=(",", ":")).encode() + b"\n" + b"".join(out.parts)
    parts = dict(inside=gzip.compress(raw, 9, mtime=0), shade=pic.getvalue())
    first = json.dumps(dict(home="furniture", version=1, parts=[[q, len(v)] for q, v in parts.items()]), separators=(",", ":")).encode() + b"\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(first + b"".join(parts.values()))
    print(f"{path.name}: {len(pieces)} pieces, {sum(len(r) for r in rows)} corners, {len(raw) / 1e6:.2f} MB unpacked, shade {im.size}, {path.stat().st_size / 1e6:.2f} MB")


def look(work, path, names):
    """A picture of some of them side by side, near enough as the game will draw them."""
    head = json.loads((work / "pieces.json").read_text(encoding="utf-8"))
    data = np.load(work / "pieces.npz")
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    mats = []
    for i, r in enumerate(head["palette"]):
        m = bpy.data.materials.new(str(i))
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*r["linear"], 1)
        b.inputs["Roughness"].default_value = r["rough"]
        b.inputs["Metallic"].default_value = r["metal"]
        if r["kind"] in ("glow", "opal", "shade"):
            b.inputs["Emission Color"].default_value = (*r["linear"], 1)
            b.inputs["Emission Strength"].default_value = 6 if r["kind"] == "glow" else 0.8
        if r["kind"] == "glass":
            b.inputs["Transmission Weight"].default_value = 1
        mats.append(m)
    x = 0.0
    top = 0.0
    for piece in head["pieces"]:
        if piece["id"] not in names:
            continue
        w, d, h = piece["size"]
        x += w / 2 + 0.25
        for g, kind in enumerate(piece["groups"]):
            P, F, M = (data[f"{piece['id']}_{g}_{c}"] for c in "PFM")
            me = bpy.data.meshes.new("m")
            me.from_pydata([(float(p[0]), float(p[2]), float(p[1])) for p in P], [], [tuple(int(c) for c in f[::-1]) for f in F])
            for m in mats:
                me.materials.append(m)
            me.polygons.foreach_set("material_index", M[F[:, 0]].astype(np.int32))
            N = data[f"{piece['id']}_{g}_N"]
            me.normals_split_custom_set_from_vertices([(float(n[0]), float(n[2]), float(n[1])) for n in N])
            o = bpy.data.objects.new("o", me)
            o.location.x = x
            bpy.context.scene.collection.objects.link(o)
        x += w / 2 + 0.25
        top = max(top, h)
    s = bpy.context.scene
    me = bpy.data.meshes.new("floor")
    me.from_pydata([(-20, -20, 0), (30, -20, 0), (30, 4, 0), (-20, 4, 0), (-20, 4, 8), (30, 4, 8)], [], [(0, 1, 2, 3), (3, 2, 5, 4)])
    f = bpy.data.materials.new("f")
    f.use_nodes = True
    f.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.5, 0.49, 0.47, 1)
    me.materials.append(f)
    s.collection.objects.link(bpy.data.objects.new("floor", me))
    s.world = s.world or bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.95, 0.97, 1, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 0.7
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 2.2, 0.05, (0.75, 0.25, 0.5)
    s.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    long = x
    cam.data.lens = 50
    far = max(long * 1.45, top * 2.7)
    cam.location = (long / 2 - far * 0.32, -far * 0.92, top * 0.5 + far * 0.3)
    from mathutils import Vector
    way = Vector((long / 2, 0, top * 0.42)) - cam.location
    cam.rotation_euler = way.to_track_quat("-Z", "Y").to_euler()
    s.render.engine = "CYCLES"
    s.cycles.samples = 48
    s.cycles.use_denoising = True
    p = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            p.compute_device_type = kind
            p.get_devices()
            for v in p.devices:
                v.use = True
            s.cycles.device = "GPU"
            break
        except TypeError:
            continue
    s.render.resolution_x, s.render.resolution_y = 1500, 844
    s.view_settings.view_transform = "AgX"
    s.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    where = Path(args[0]).resolve()
    if bpy and "--look" in args:
        i = args.index("--look")
        look(where, Path(args[i + 1]).resolve(), args[i + 2:])
    elif bpy:
        shade(where)
    elif "--pack" in args:
        pack(where, Path(args[args.index("--pack") + 1]))
    else:
        build(where)
