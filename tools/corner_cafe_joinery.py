"""Joiner's work for the café on the corner, on top of tools/sparrenhof_kit.py: mouldings along a wall, framed panelling with
raised fields, frames with mitred corners, turned legs, cloth in folds; and what its things are made of besides the kit's own.

As in the kit: x to the right, y up, a wall's face at z 0 with the room before it at -z. Sections are given as (out of the
wall, height) or (in from an edge, out of the face), in metres.
"""
import math
from contextlib import contextmanager

import numpy as np

from sparrenhof_kit import MATS, curve, ears, unit

# name: (colour, what it is made of for the game's shader, roughness, metalness), as in tools/sparrenhof_kit.py
MATS.update({
    # wood: the panelling and the bar (varnished time and again, brown to nearly black), table tops, bent beech, boards
    "oak_brown": ("#644126", "wood", 0.33, 0), "oak_deep": ("#432b1a", "wood", 0.36, 0), "oak_dull": ("#644126", "wood", 0.66, 0), "oak_red": ("#6e4023", "wood", 0.24, 0),
    "beech_dark": ("#46261a", "wood", 0.27, 0), "seat_ply": ("#82522c", "wood", 0.36, 0), "pine": ("#b0824d", "wood", 0.5, 0), "crate": ("#9a7650", "wood", 0.8, 0),
    "ebony": ("#161210", "wood", 0.16, 0), "log": ("#5f4631", "wood", 0.92, 0), "log_end": ("#b8925f", "wood", 0.85, 0), "felt_pad": ("#2a2623", "cloth", 1.0, 0),
    "green_wood": ("#466051", "paint", 0.42, 0), "green_dark": ("#32483b", "paint", 0.42, 0), "brown_paint": ("#67432e", "paint", 0.4, 0), "cream_paint": ("#d8c8a2", "paint", 0.5, 0),
    # metal
    "brass_worn": ("#a67c3d", "metal", 0.28, 1), "brass_bright": ("#c0964c", "metal", 0.18, 1), "nickel": ("#c3beb3", "metal", 0.17, 1), "pewter": ("#8f908d", "metal", 0.38, 1),
    "copper": ("#a85f3b", "metal", 0.26, 1), "gilt": ("#a8843f", "metal", 0.28, 1), "zinc": ("#9a9d9d", "metal", 0.42, 1), "blacklead": ("#201f1f", "metal_paint", 0.34, 0), "cast_green": ("#22332a", "metal_paint", 0.45, 0),
    # enamel, porcelain, ivory, glass
    "enamel_cream": ("#e2d5b4", "gloss", 0.13, 0), "enamel_red": ("#8f2019", "gloss", 0.13, 0), "enamel_green": ("#235240", "gloss", 0.12, 0), "enamel_white": ("#e9e6dd", "gloss", 0.12, 0),
    "enamel_blue_deep": ("#24406a", "gloss", 0.12, 0), "porcelain": ("#efe9da", "gloss", 0.1, 0), "stoneware": ("#a59f90", "gloss", 0.28, 0), "stoneware_blue": ("#3d5478", "gloss", 0.28, 0),
    "ivory": ("#e6dcc0", "gloss", 0.2, 0), "ivory_red": ("#9c1f17", "gloss", 0.12, 0), "opal": ("#fff1d6", "opal", 0.5, 0), "opal_amber": ("#ffce86", "opal", 0.5, 0),
    "marble_top": ("#ddd6c8", "marble_worn", 0.13, 0), "mirror_old": ("#b6bbb4", "mirror", 0.05, 1), "coal": ("#17171a", "gloss", 0.5, 0), "nuts": ("#a06a35", "paint", 0.6, 0), "biscuit": ("#a4672f", "paint", 0.8, 0),
    # leather and cloth
    "leaf_broad": ("#345a33", "plain", 0.4, 0), "leather_red": ("#63291f", "leather", 0.38, 0), "cloth_green": ("#38634a", "cloth", 0.95, 0), "drape": ("#7d4037", "cloth", 0.95, 0), "drape_white": ("#e4dfd2", "cloth", 0.95, 0), "velour": ("#74302a", "cloth", 0.95, 0), "velour_green": ("#2c4334", "cloth", 0.95, 0),
    "tea_cloth": ("#d8d3c6", "cloth", 0.95, 0), "plaid": ("#6d3a2c", "cloth", 0.97, 0), "rush": ("#b5934f", "wicker", 0.8, 0), "fur": ("#a8703c", "cloth", 1.0, 0), "fur_pale": ("#e2d3b8", "cloth", 1.0, 0), "paper": ("#d9d2bf", "paint", 0.85, 0), "paper_grey": ("#a8a294", "paint", 0.85, 0),
    "lace": ("#ebe7dc", "lace", 0.95, 0), "plaster_part": ("#dfcfa6", "paint", 0.9, 0), "petal": ("#b3261f", "paint", 0.7, 0), "card_red": ("#8d2a24", "paint", 0.5, 0), "card_blue": ("#2c4468", "paint", 0.5, 0),
})
# What lets part of the light through, cloth before a window: tools/sparrenhof_inside.py lights it from both its sides.
THIN = {"drape", "drape_white", "velour", "velour_green", "lace"}


def shade(mat, f):
    """A material's colour, darker (`f` below 1)."""
    return "#" + "".join(f"{round(int(MATS[mat][0][i:i + 2], 16) * f):02x}" for i in (1, 3, 5))


@contextmanager
def finer(k, cut):
    """Flat faces cut smaller for a while: the light is worked out at their corners (tools/sparrenhof_inside.py), so where
    things lie on a face or throw a shadow over it, it takes more of them to look right."""
    was, k.cut = k.cut, k.cut if k.low else cut
    yield
    k.cut = was


def strip(k, line, cols, mat, side="x"):
    """Cloth or a board that goes on along `line` ((z, y) points), soft over its bends, as wide as `cols`: (from, to, colour)
    beside each other along x."""
    p = np.asarray(line, float)
    way = np.gradient(p, axis=0)
    n = unit(np.stack([-way[:, 1], way[:, 0]], 1))                             # its line goes away and up: out of it is up and back
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    m = len(p)
    for x0, x1, color in cols:
        P = [(x, q[1], q[0]) for x in (x0, x1) for q in p]
        N = [(0, e[1], e[0]) for _ in (0, 1) for e in n]
        F = [f for j in range(m - 1) for f in ((j, m + j, m + j + 1), (j, m + j + 1, j + 1))]
        k.add(P, N, [(x + 2.0, a) for x in (x0, x1) for a in t], F, mat, color)


def blade(k, root, way, long, wide, mat, droop=0.5, fold=0.28, color=None, edge=None, tip=2.4):
    """A long leaf from `root` along `way`: it bows over, folded along its rib. `edge`: a paler colour along its sides."""
    way = unit(np.asarray(way, float))
    side = unit(np.cross(way, (0, 1, 0)) + np.array([1e-6, 0, 0]))
    up = np.cross(side, way)
    root = np.asarray(root, float)

    def at(u, v):
        w = wide * 0.62 * (0.16 + v) ** 0.45 * max(1 - v ** tip, 0.0) ** 0.8
        q = 2 * u - 1
        c = root + way * long * v * (1 - 0.18 * droop * v * v) - np.array([0, droop * long * 0.55 * v ** 2.2, 0])
        return c + side * q * w + up * abs(q) * w * fold
    for a, b, c, n in ((0, 1, color, 2),) if edge is None else ((0, 0.16, edge, 1), (0.16, 0.84, color, 2), (0.84, 1, edge, 1)):
        k.sheet(lambda u, v: at(a + (b - a) * u, v), n, 7, mat, both=True, color=c)


def inlay(k, half, y, rings, mat, field, paints=(), cell=0.12, also=((), ())):
    """A carpet: a flat sheet `half` (x, z) big at y, in fields of colour beside each other (nothing lies on anything: what is
    covered would throw its dark on what is not). `rings`: (from its edge, to, colour); `field` the rest; `paints`: (where,
    colour) as in `skin`, the first over the others; `also`: more lines (x, z) of the net it is cut from, through what is small."""
    def lines(h, more):
        at = {round(s * (h - e), 5) for a, b, _ in rings for e in (a, b) for s in (-1, 1) if h - e > 0} | {round(h, 5), round(-h, 5)}
        at |= {round(float(v), 5) for v in more if min(abs(v - a) for a in at) > 0.004}
        at = sorted(at)
        out = [at[0]]
        for p, q in zip(at, at[1:]):
            n = max(1, math.ceil((q - p) / (0.6 if k.low else cell)))
            out += [p + (q - p) * i / n for i in range(1, n + 1)]
        return np.array(out)
    xs, zs = lines(half[0], also[0]), lines(half[1], also[1])
    P = np.array([(x, y, z) for x in xs for z in zs])
    m, sets = len(zs), {}
    for i in range(len(xs) - 1):
        for j in range(m - 1):
            e = min(half[0] - abs(xs[i] + xs[i + 1]) / 2, half[1] - abs(zs[j] + zs[j + 1]) / 2)
            c = next((c for a, b, c in rings if a < e < b), field)
            q = i * m + j
            sets.setdefault(c, []).extend(((q, q + m + 1, q + m), (q, q + 1, q + m + 1)))
    for c, F in sets.items():
        Q, N, done = P, np.tile([0.0, 1.0, 0.0], (len(P), 1)), []
        for where, color in paints:
            Q, N, mine, F = split(Q, N, F, where(Q))
            done.append((mine, color))
        for tri, color in (*done, (F, c)):
            if len(tri):
                used, at = np.unique(np.asarray(tri), return_inverse=True)
                k.add(Q[used], N[used], Q[used][:, [0, 2]] + half, at.reshape(-1, 3), mat, color)


def star(k, r, n, y, mat, color, long=0.95, wide=0.19):
    """A round sheet in a face that looks up, a star of `n` lozenges in another colour set into it: cut along the lozenges' own
    lines, so nothing lies on anything (relief as fine as this glitters from afar). `y` by the way out from its middle."""
    a = np.arange(n) * 2 * math.pi / n
    step = math.pi / n
    rings = [0.24 * r, 0.58 * r, long * r, r]
    at = lambda q, w: (q * math.cos(w), y(q), q * math.sin(w))
    faces = {None: [], color: []}
    for w in a:
        tip, foot = at(rings[2], w), at(rings[0], w)
        side = [at(rings[1], w - wide), at(rings[1], w + wide)]
        faces[color] += [(foot, side[1], side[0]), (side[0], side[1], tip)]
        for s, e in ((-1, side[0]), (1, side[1])):
            f0, f1, f2, f3 = (at(q, w + s * step) for q in rings)
            end = at(rings[3], w)
            new = [((0, y(0), 0), foot, f0), (foot, e, f1), (foot, f1, f0), (e, tip, f2), (e, f2, f1), (tip, end, f3), (tip, f3, f2)]
            faces[None] += new if s < 0 else [t[::-1] for t in new]
    for c, tris in faces.items():
        P = [p for t in tris for p in t]
        F = [(i, i + 1, i + 2) for i in range(0, len(P), 3)]
        if np.cross(np.subtract(P[1], P[0]), np.subtract(P[2], P[0]))[1] < 0:
            F = [t[::-1] for t in F]
        k.add(P, [(0, 1, 0)] * len(P), [(p[0] + r, p[2] + r) for p in P], F, mat, c)


# ---------------------------------------------------------------- sections
def slim(points, off):
    """A section with fewer points, none of those left out further than `off` from what is left (for the plain version)."""
    p = np.asarray(points, float)
    if len(p) < 3:
        return p
    a, b = p[0], p[-1]
    way = b - a
    ln = np.linalg.norm(way)
    d = np.linalg.norm(p - a, axis=1) if ln < 1e-9 else np.abs((p[:, 0] - a[0]) * way[1] - (p[:, 1] - a[1]) * way[0]) / ln
    i = int(np.argmax(d))
    if d[i] <= off:
        return np.array([a, b])
    return np.concatenate([slim(p[:i + 1], off)[:-1], slim(p[i:], off)])


def _ends(seg, hard):
    """The way out of each stretch of a section, at its start and its end: shared with the next where the bend is soft."""
    n = unit(np.stack([seg[:, 1], -seg[:, 0]], 1))
    first, last = n.copy(), n.copy()
    for i in range(1, len(seg)):
        if math.acos(float(np.clip(np.dot(n[i - 1], n[i]), -1, 1))) < hard:
            first[i] = last[i - 1] = unit(n[i - 1] + n[i])
    return first, last


def run(k, x0, x1, section, mat, color=None, ends=True, z=0.0, hard=0.75, mitre=(0, 0)):
    """A moulding from x0 to x1: `section` (out of the wall, height), from its foot at the wall over its front to its top.
    `mitre`: how its two ends run on with the way out: 1 round an outer corner, -1 into an inner one, 0 cut straight."""
    if x1 - x0 < 1e-4:
        return
    pr = slim(section, 0.009) if k.low else np.asarray(section, float)
    seg = np.diff(pr, axis=0)
    first, last = _ends(seg, hard)
    xs = np.linspace(x0, x1, max(1, math.ceil((x1 - x0) / k.cut)) + 1)
    m = len(xs)
    P, N, T, F, across = [], [], [], [], 0.0
    for i, (a, b) in enumerate(zip(pr, pr[1:])):
        ln = float(np.linalg.norm(b - a))
        if ln < 1e-9:
            continue
        s = len(P)
        for q, n, t in ((a, first[i], across), (b, last[i], across + ln)):
            out = q[0] - z
            for j, x in enumerate(xs):
                x = x - mitre[0] * out if j == 0 else x + mitre[1] * out if j == m - 1 else x
                P.append((x, q[1], z - q[0]))
                N.append((0, n[1], -n[0]))
                T.append((x, t))
        F += [t for j in range(m - 1) for t in ((s + j, s + j + 1, s + m + j + 1), (s + j, s + m + j + 1, s + m + j))]
        across += ln
    k.add(P, N, T, F, mat, color)
    if ends:
        ring = pr[::-1] if (pr[:, 0] * np.roll(pr[:, 1], -1) - np.roll(pr[:, 0], -1) * pr[:, 1]).sum() < 0 else pr
        tri = ears(ring)
        for x, s in ((x0, -1), (x1, 1)):
            k.add([(x, p[1], z - p[0]) for p in ring], [(s, 0, 0)] * len(ring), ring[:, ::-1], tri, mat, color)


def plane(k, x0, x1, y0, y1, z, mat, grain="x", color=None, way=-1):
    """A flat piece in a face at z that looks to -z (or, `way` 1, to +z), its grain along x or y."""
    if x1 - x0 < 1e-4 or y1 - y0 < 1e-4:
        return
    a, b = (x1 - x0, 0, 0), (0, y1 - y0, 0)
    if grain == "y":
        a, b = b, a
    k.quad((x0, y0, z), a, b, (0, 0, way), mat, color)


def around(k, x0, x1, y0, y1, section, mat, color=None, sign=1, sides="lrtb", z=0.0, way=-1, hard=0.75):
    """A moulding round a rectangle in a face at z, its corners mitred. `section`: (away from the rectangle's edge, out of
    the face), from its edge on; `sign` -1: into the rectangle instead of away from it. `sides` left out run on straight."""
    pr = slim(section, 0.007) if k.low else np.asarray(section, float)
    seg = np.diff(pr, axis=0)
    # Seen from the front the way out of each stretch: up the slope of the section.
    up = unit(np.stack([-seg[:, 1], seg[:, 0]], 1))
    first, last = up.copy(), up.copy()
    for i in range(1, len(seg)):
        if math.acos(float(np.clip(np.dot(up[i - 1], up[i]), -1, 1))) < hard:
            first[i] = last[i - 1] = unit(up[i - 1] + up[i])
    has = {s: s in sides for s in "lrtb"}

    def corner(i, sx, sy):
        """The rectangle's corner (sx, sy: -1 or 1), moved out by the section's i."""
        o = sign * pr[i][0]
        x = (x0 - o * has["l"]) if sx < 0 else (x1 + o * has["r"])
        y = (y0 - o * has["b"]) if sy < 0 else (y1 + o * has["t"])
        return x, y
    for side, (c0, c1, e) in {"b": ((-1, -1), (1, -1), (0, -1)), "t": ((-1, 1), (1, 1), (0, 1)), "l": ((-1, -1), (-1, 1), (-1, 0)), "r": ((1, -1), (1, 1), (1, 0))}.items():
        if not has[side]:
            continue
        P, N, T, F, across = [], [], [], [], 0.0
        for i in range(len(seg)):
            ln = float(np.linalg.norm(seg[i]))
            if ln < 1e-9:
                continue
            a0, a1, b0, b1 = corner(i, *c0), corner(i, *c1), corner(i + 1, *c0), corner(i + 1, *c1)
            long = max(math.dist(a0, a1), math.dist(b0, b1))
            m = max(1, math.ceil(long / k.cut)) + 1
            s = len(P)
            for (p, q), n, out, t in (((a0, a1), first[i], pr[i][1], across), ((b0, b1), last[i], pr[i + 1][1], across + ln)):
                for f in np.linspace(0, 1, m):
                    x, y = p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f
                    P.append((x, y, z + way * out))
                    N.append((e[0] * sign * n[0], e[1] * sign * n[0], way * n[1]))
                    T.append((x if side in "tb" else y, t))
            F += [t for j in range(m - 1) for t in ((s + j, s + j + 1, s + m + j + 1), (s + j, s + m + j + 1, s + m + j))]
            across += ln
        k.add(P, N, T, F, mat, color)


# A raised panel: from the frame's front a round edge down, a flat margin, a slope up to the field.
FIELD = ((0.0, 0.0), (0.006, -0.0015), (0.011, -0.006), (0.013, -0.013), (0.026, -0.015), (0.056, -0.0055), (0.059, -0.0045))
# A plain sunk one, and a deep one for doors.
SUNK = ((0.0, 0.0), (0.008, -0.004), (0.013, -0.012), (0.014, -0.012))


def inset(k, x0, x1, y0, y1, mat, z=0.0, section=FIELD, color=None, way=-1, field=None, grain="y"):
    """A panel in a frame whose front is at z: `section` in from the frame's edge, then the field."""
    room = min(x1 - x0, y1 - y0) / 2
    f = min(1.0, room * 0.7 / section[-1][0])
    section = [(a * f, b) for a, b in section]
    around(k, x0, x1, y0, y1, section, mat, color, sign=-1, z=z, way=way)
    a, b = section[-1]
    plane(k, x0 + a, x1 - a, y0 + a, y1 - a, z + way * b, field or mat, grain, color, way)


def framed(k, x0, x1, y0, y1, mat, n=None, each=0.48, stile=0.085, foot=0.1, head=0.085, mid=None, z=0.0, section=FIELD, color=None, way=-1, field=None):
    """Panelling: a frame whose front is at z, with `n` raised panels side by side (or as many as fit, `each` wide). `mid`: the
    heights of the rails across it."""
    n = n or max(1, round((x1 - x0 - stile) / each))
    w = (x1 - x0 - stile) / n
    cuts = [y0 + foot, *[c for m in (mid or []) for c in (m - 0.04, m + 0.04)], y1 - head]
    plane(k, x0, x1, y0, y0 + foot, z, mat, "x", color, way)
    plane(k, x0, x1, y1 - head, y1, z, mat, "x", color, way)
    for m in mid or []:
        plane(k, x0, x1, m - 0.04, m + 0.04, z, mat, "x", color, way)
    for lo, hi in zip(cuts[::2], cuts[1::2]):
        for i in range(n + 1):
            plane(k, x0 + i * w, x0 + i * w + stile, lo, hi, z, mat, "y", color, way)
        for i in range(n):
            inset(k, x0 + i * w + stile, x0 + (i + 1) * w, lo, hi, mat, z, section, color, way, field)


# ---------------------------------------------------------------- turned
LEG = ((0.5, 0.0), (0.62, 0.012), (0.62, 0.035), (0.42, 0.06), (0.5, 0.1), (0.62, 0.3), (0.84, 0.52), (0.96, 0.6), (0.9, 0.655), (0.55, 0.69), (0.8, 0.705), (0.8, 0.725), (0.55, 0.74), (0.9, 0.765), (1.0, 0.79), (1.0, 1.0))
COLUMN = ((1.35, 0.0), (1.35, 0.03), (1.15, 0.045), (1.3, 0.06), (1.0, 0.085), (1.05, 0.3), (0.98, 0.7), (0.84, 0.9), (1.05, 0.915), (0.9, 0.93), (1.3, 0.965), (1.35, 0.975), (1.35, 1.0))
BALUSTER = ((0.8, 0.0), (0.8, 0.12), (0.5, 0.15), (0.75, 0.17), (0.5, 0.19), (0.62, 0.24), (1.0, 0.36), (0.85, 0.48), (0.5, 0.62), (0.45, 0.8), (0.7, 0.83), (0.45, 0.86), (0.8, 0.89), (0.8, 1.0))


def turned(k, x, z, y0, y1, r, mat, shape=LEG, sides=14, color=None):
    """A turned leg, column or baluster from y0 to y1, `r` its thickest. Low's have every other ring only."""
    if k.low and len(shape) > 8:
        shape = shape[:-1:2] + shape[-1:]
    k.lathe([(0, y0), *[(a * r, y0 + (y1 - y0) * b) for a, b in shape], (0, y1)], mat, sides, x, z, color=color, hard=0.9)


def knob(k, x, y, z, r, mat, way=-1):
    """A round knob on a face at z."""
    with k.at(x, y, z, tilt=90 * way):
        k.lathe([(r * 0.9, 0), (r * 0.9, r * 0.12), (r * 0.42, r * 0.3), (r * 0.4, r * 0.8), (r * 0.95, r * 1.25), (r, r * 1.55), (r * 0.75, r * 1.95), (0, r * 2.05)], mat, 10, hard=1)


# ---------------------------------------------------------------- cloth
def cloth(k, path, y0, y1, mat, folds, deep=0.028, both=True, gather=1.0, tie=None, seed=0, rows=8, color=None, a_fold=6):
    """Cloth hanging in folds from a rail along `path` ((x, z) points), from y1 down to y0. `gather`: how much of the path it
    takes at its foot (drawn together towards its first end); `tie`: (height, share): caught there with a band."""
    p = np.asarray(path, float)
    at = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    long = at[-1]
    rnd = np.random.default_rng(seed)
    ph = rnd.uniform(0, 6.28, 4)

    def share(v):
        """How far along the path its other end hangs, by the way down (0 to 1)."""
        if tie is None:
            return 1 + (gather - 1) * v
        t, s = (y1 - tie[0]) / (y1 - y0), tie[1]
        if v < t:
            f = v / t
            return 1 + (s - 1) * (f * f * (3 - 2 * f))
        f = (v - t) / (1 - t)
        return s + (s * 0.45) * math.sin(f * math.pi / 2)

    def point(u, v):
        s = u * long * share(v)
        x, z = np.interp(s, at, p[:, 0]), np.interp(s, at, p[:, 1])
        e = 0.01
        dx = np.interp(min(long, s + e), at, p[:, 0]) - np.interp(max(0.0, s - e), at, p[:, 0])
        dz = np.interp(min(long, s + e), at, p[:, 1]) - np.interp(max(0.0, s - e), at, p[:, 1])
        ln = math.hypot(dx, dz) or 1
        a = u * folds * 2 * math.pi + 0.6 * math.sin(u * 9 + ph[0]) + 0.25 * v * math.sin(u * 5 + ph[1])
        d = deep * (0.45 + 0.55 * min(1.0, v * 2.5)) * (0.75 + 0.35 * math.sin(u * 13 + ph[2]))
        if tie is not None:
            d *= 0.55 + 0.45 * abs(share(v) - tie[1]) / max(1e-6, 1 - tie[1])
        off, along = d * math.sin(a), 0.35 * d * math.sin(2 * a)
        return x + (-dz * off + dx * along) / ln, y1 + (y0 - y1) * v + 0.006 * v * math.sin(a + ph[3]), z + (dx * off + dz * along) / ln
    k.sheet(point, max(2, int(folds * a_fold)), rows, mat, both=both, color=color)
    return point


def hung(x0, x1, y0, y1, z, folds, seed=0, deep=0.034):
    """How cloth hangs straight down from rings on a rod, from y1 to y0 about z: its points for `u` along it and `v` down it.
    Each fold is as wide and as deep as it likes: drawn up small and stiff at the rod, round and loose further down. Between two
    rings (one where each fold starts) its edge sags."""
    rnd = np.random.default_rng(seed)
    wide = rnd.uniform(0.8, 1.2, folds)
    at = x0 + (x1 - x0) * np.concatenate([[0], np.cumsum(wide)]) / wide.sum()
    each = np.stack([rnd.uniform(0.72, 1.12, folds + 1), rnd.uniform(-1, 1, folds + 1), rnd.uniform(0, 6.28, folds + 1)], 1)

    def point(u, v):
        i = min(int(u * folds + 1e-9), folds - 1)
        f = u * folds - i
        e = f * f * (3 - 2 * f)
        size, lean, turn = each[i] + (each[i + 1] - each[i]) * e
        loose = min(1.0, v / 0.45)
        loose = loose * loose * (3 - 2 * loose)
        a, d = f * 2 * math.pi, deep * size * (0.42 + 0.58 * loose) * (1 + 0.15 * math.sin(v * 5 + turn))
        x = at[i] + (at[i + 1] - at[i]) * f + d * (0.08 + 0.26 * loose) * math.sin(2 * a) + 0.011 * lean * v ** 1.5
        return x, y1 + (y0 - y1) * v - 0.004 * (1 - math.cos(a)) * (1 - v), z + d * math.cos(a)
    return point, at


def curtain(k, x0, x1, y0, y1, z, mat, folds, seed=0, deep=0.034):
    """A curtain hung like that, a hem stitched up along its foot. Gives where its rings go."""
    point, at = hung(x0, x1, y0, y1, z, folds, seed, deep)
    hem = 1 - 0.058 / (y1 - y0)
    parts = [(0, 1, 6, None)] if k.low else [(0, hem, 9, None), (hem, hem + 0.004 / (y1 - y0), 1, 0.62), (hem + 0.004 / (y1 - y0), 1, 2, 0.88)]
    for a, b, rows, dark in parts:
        k.sheet(lambda u, v: point(u, a + (b - a) * (v ** 1.35 if rows > 2 else v)), folds * 8, rows, mat, both=True, color=dark and shade(mat, dark))
    return at


def rings(k, xs, y, z, r=0.0165, mat="brass_worn"):
    """The rings cloth hangs by, on a rod at y and z: each a little aslant."""
    for i, x in enumerate(() if k.low else xs):
        t = 0.3 * math.sin(i * 2.7)
        k.sweep([(x + t * r * math.cos(q), y - 0.004 + r * math.cos(q), z + r * math.sin(q)) for q in np.linspace(0, 2 * math.pi, 13)[:-1]], 0.0019, mat, sides=4, closed=True)


def rod(k, x0, x1, y, z, r=0.008, mat="brass_worn", ends="balls"):
    """A curtain rod: `ends` "balls" on two brackets to the wall at z 0, "cups" on the sides of the hole it goes across, or none."""
    k.sweep([(x0, y, z), (x1, y, z)], r, mat, sides=8, caps=False)
    if ends == "balls":
        for x in (x0, x1):
            k.ball(r * 1.9, mat, x, y, z, 10, 6)
        for x in (x0 + 0.06, x1 - 0.06):
            k.sweep([(x, y, z), (x, y, 0)], r * 0.75, mat, sides=5, caps=False)
    elif ends == "cups":
        for x, roll in ((x0, -90), (x1, 90)):
            with k.at(x, y, z, roll=roll):
                k.lathe([(r * 2.4, 0), (r * 2.4, 0.003), (r * 1.6, 0.006), (r * 1.5, 0.015), (r * 0.9, 0.0155)], mat, 14, hard=1)


# ---------------------------------------------------------------- what has no edges
def bones(rows):
    """How far a point lies outside a chain of balls and the cones between them: rows (x, y, z, r)."""
    q = np.asarray(rows, float)

    def f(P):
        d = np.full(len(P), 1e9)
        for a, b in zip(q, q[1:]) if len(q) > 1 else ((q[0], q[0]),):
            way = b[:3] - a[:3]
            t = np.clip((P - a[:3]) @ way / max(way @ way, 1e-12), 0, 1)
            d = np.minimum(d, np.linalg.norm(P - a[:3] - t[:, None] * way, axis=1) - a[3] - t * (b[3] - a[3]))
        return d
    return f


def melted(parts):
    """Several of those as one body: each (field, how far it flows into the ones before it)."""
    def f(P):
        d = parts[0][0](P)
        for g, soft in parts[1:]:
            e = g(P)
            h = np.clip(0.5 + 0.5 * (d - e) / soft, 0, 1)
            d = d * (1 - h) + e * h - soft * h * (1 - h)
        return d
    return f


def split(P, N, F, v):
    """Triangles cut along the line where `v` (a number a point) is 0: the points and their normals with the new ones on that
    line, the triangles above it and those below."""
    P, N, v, new, above, below = list(P), list(N), list(v), {}, [], []

    def on_line(a, b):
        key = (min(a, b), max(a, b))
        if key not in new:
            t = v[a] / (v[a] - v[b])
            new[key] = len(P)
            P.append(P[a] + (P[b] - P[a]) * t), N.append(N[a] + (N[b] - N[a]) * t)
        return new[key]
    for tri in F:
        up = [v[i] > 0 for i in tri]
        if len(set(up)) == 1:
            (above if up[0] else below).append(tuple(tri))
            continue
        j = next(j for j in range(3) if up.count(up[j]) == 1)
        a, b, c = (tri[(j + q) % 3] for q in range(3))
        p, q = on_line(a, b), on_line(a, c)
        one, two = (above, below) if up[j] else (below, above)
        one.append((a, p, q))
        two.extend(((p, b, c), (p, c, q)))
    return np.array(P), np.array(N), above, below


def skin(k, f, lo, hi, cell, mat, paints=()):
    """One smooth skin of `mat` where `f` (points to how far outside they lie) is 0, in the box `lo` to `hi`, a point a `cell`.
    `paints`: (where, material, colour), the first over the others: painted where `where` of its points is over 0, up to a
    clean line."""
    lo = np.asarray(lo, float) - cell
    n = np.ceil((np.asarray(hi, float) - lo) / cell).astype(int) + 2
    grid = np.stack(np.meshgrid(*[lo[i] + cell * np.arange(n[i]) for i in range(3)], indexing="ij"), -1)
    v = f(grid.reshape(-1, 3)).reshape(n)
    corner = [np.array([i >> 2 & 1, i >> 1 & 1, i & 1]) for i in range(8)]
    part = lambda c: tuple(slice(o, m - 1 + o) for o, m in zip(c, n))
    total, count = np.zeros((*(n - 1), 3)), np.zeros(n - 1)
    for i in range(8):                                                   # each cell's point: the middle of where its edges are cut
        for ax in (4, 2, 1):
            if i & ax:
                continue
            a, b = v[part(corner[i])], v[part(corner[i | ax])]
            cut = (a < 0) != (b < 0)
            t = np.where(cut, a / np.where(cut, a - b, 1), 0)
            total += np.where(cut[..., None], corner[i] + t[..., None] * (corner[i | ax] - corner[i]), 0)
            count += cut
    has = count > 0
    name = np.full(n - 1, -1)
    name[has] = np.arange(has.sum())
    P = lo + cell * (np.argwhere(has) + total[has] / count[has][:, None])

    def out(P):
        e = 1e-4
        return unit(np.stack([f(P + e * np.eye(3)[i]) - f(P - e * np.eye(3)[i]) for i in range(3)], 1))
    for _ in range(3):
        P = P - 0.8 * f(P)[:, None] * out(P)
    N, F = out(P), []
    for ax in range(3):                                                  # a face across each edge that is cut
        b, c = (ax + 1) % 3, (ax + 2) % 3
        a = np.argwhere((v < 0) != np.roll(v < 0, -1, axis=ax))
        a = a[(a[:, ax] < n[ax] - 1) & (a[:, b] > 0) & (a[:, c] > 0) & (a[:, b] < n[b] - 1) & (a[:, c] < n[c] - 1)]
        eb, ec = np.eye(3, dtype=int)[b], np.eye(3, dtype=int)[c]
        q = [name[tuple((a - eb * i - ec * j).T)] for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))]
        F += [np.stack([q[0], q[1], q[2]], 1), np.stack([q[0], q[2], q[3]], 1)]
    F, done = np.concatenate(F), []
    for where, *paint in paints:
        P, N, mine, F = split(P, N, F, where(P))
        done.append((mine, *paint))
    T = np.stack([P[:, 0] + P[:, 1] * 0.5, P[:, 2] + P[:, 1] * 0.5], 1)
    for mine, m, color in (*done, (F, mat, None)):
        if len(mine):
            used, at = np.unique(np.asarray(mine), return_inverse=True)
            k.add(P[used], N[used], T[used], at.reshape(-1, 3), m, color)


def arch(cx, cy, rx, ry, n, a0=0.0, a1=math.pi):
    """Points over an arch from its right foot to its left."""
    return [(cx + rx * math.cos(a), cy + ry * math.sin(a)) for a in np.linspace(a0, a1, n)]


__all__ = ["MATS", "THIN", "FIELD", "SUNK", "LEG", "COLUMN", "BALUSTER", "slim", "run", "plane", "around", "inset", "framed", "turned", "knob", "cloth", "hung", "curtain", "rings", "rod", "shade", "bones", "melted", "skin", "arch", "curve"]
