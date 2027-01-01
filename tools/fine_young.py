"""A bed, a round rug and a low chest of tools/fine_furniture.py, drawn a second time and finer. Axes as there: x to its right, y up, its front to -z."""
import math

import numpy as np

import home_things as T
from home_things import ripple, smooth

SEAMS = 0.19                       # the quilt's diamonds (fineFurniture.ts draws their seams from the same number)


def lying_pillow(k, w, l, t, mat, seed=1, n=18):
    """A pillow as it lies on a bed, round the origin on y 0: plump, its seam a little over the sheet, a dent where the head was."""
    f, g = ripple(seed, 0.12, 0.4), ripple(seed + 7, 0.04, 0.1)

    def out(u, v):
        r = max(abs(u), abs(v))
        if r < 1e-9:
            return 0.0, 0.0
        q = (abs(u / r) ** 7 + abs(v / r) ** 7) ** (-1 / 7)
        ear = 1 + 0.035 * (u * v) ** 2 * (abs(u) + abs(v) > 1.6)                # its corners stand out a little
        return w / 2 * u * q * (1 - 0.045 * u * u * (1 - v * v)) * ear, l / 2 * v * q * (1 - 0.05 * v * v * (1 - u * u)) * ear
    seam = 0.3 * t

    def face(up):
        def at(a, b):
            u, v = math.sin(math.pi / 2 * (2 * a - 1)), math.sin(math.pi / 2 * (2 * b - 1))
            x, z = out(u, v)
            r = min(1.0, max(abs(u), abs(v)))
            body = max(0.0, 1 - r ** 2.5) ** 0.55
            if not up:
                return x, seam * (1 - min(1.0, 2.2 * body)) - 0.001, z
            dent = 0.2 * t * math.exp(-((x - 0.02) / 0.15) ** 2 - ((z + 0.02) / 0.11) ** 2)
            pull = 0.006 * smooth(0.45, 0.85, r) * (1 - smooth(0.93, 1.0, r)) * math.sin(13 * math.atan2(v, u) + 2 * f(x, z))      # drawn together at its seam
            return x, seam + 0.7 * t * body - dent + (0.01 * f(x, z) * body + 0.003 * g(x, z)) * (r < 1) + pull, z
        return at
    k.sheet(face(True), n, n, mat, out=(0, -9, 0))
    k.sheet(face(False), n // 2, n // 2, mat, out=(0, 9, 0))
    s = np.sin(np.linspace(-math.pi / 2, math.pi / 2, n + 1))[:-1]
    ring = [out(a, -1) for a in s] + [out(1, a) for a in s] + [out(-a, 1) for a in s] + [out(-1, -a) for a in s]
    k.sweep([(x * 1.003, seam, z * 1.003) for x, z in ring], 0.003, mat, sides=4, closed=True)


def bed90(k, w, d, h):
    """A child's bed: a low walnut box, a grey pillow, a white quilt stitched in diamonds, turned down at the pillow and hanging over
    its sides in soft folds, a knitted throw over the foot."""
    hw, z0, z1 = w / 2 - 0.038, -d / 2 + 0.05, d / 2 - 0.03
    k.box(-hw + 0.05, hw - 0.05, 0.0, 0.06, z0 + 0.06, z1, "gap", r=0)
    for s in (-1, 1):
        k.box(s * (hw - 0.012) - 0.014, s * (hw - 0.012) + 0.014, 0.05, 0.31, z0 + 0.0285, z1 - 0.0285, "walnut_box", r=0.003, grain="z")
    for z in (z0, z1 - 0.028):
        k.box(-hw - 0.002, hw + 0.002, 0.05, 0.31, z, z + 0.028, "walnut_box", r=0.003, grain="x")
    sheet = 0.485
    k.cushion(-hw + 0.027, hw - 0.027, 0.2, sheet, z0 + 0.0295, z1 - 0.0295, "cloth_mist", r=0.05, mid=5, seg=3)
    top, r = 0.498, 0.055
    f, g, m = ripple(5, 0.25, 0.9), ripple(14, 0.1, 0.24), ripple(23, 0.5, 1.4)

    def swell(s, t):
        """How much the quilt's filling lifts it, full in its middle and thin at its edges."""
        e = max(0.0, 1 - min(1.0, abs(s) / hw) ** 4)
        return 0.032 * e * (1 - 0.6 * smooth(z0 + 0.16, z0 - 0.02, t)) + 0.016 * f(s, t) * (0.3 + 0.7 * e)

    def puff(s, t):
        a, b = (((s + t) / SEAMS) % 1.0) - 0.5, (((s - t) / SEAMS) % 1.0) - 0.5
        return 0.011 * ((1 - abs(2 * a) ** 2.2) * (1 - abs(2 * b) ** 2.2)) ** 0.6

    def lie(s, t, over):
        """Where a cloth lies that is `s` across the bed from its middle and `t` along it, `over` what is under it: flat on it, then
        round its edge and down; at the two corners of the foot it falls in one wide fold."""
        e, b = hw + 0.007 + 0.5 * max(0.0, over) - r, z0 - 0.007 - 0.5 * max(0.0, over) + r
        a, c = max(0.0, abs(s) - e), max(0.0, b - t)
        L = math.hypot(a, c)
        y = top + over
        if L < 1e-9:
            return np.array([s, y, t])
        q = min(L / r, math.pi / 2)
        rest = max(0.0, L - r * math.pi / 2)
        go, down = r * math.sin(q) + 0.03 * rest, r * (1 - math.cos(q)) + rest
        ca, cc = a / L, c / L
        fold = 0.17 * rest * (2 * ca * cc) ** 2                                                    # the corner's
        side = t if ca > cc else s
        wave = 0.5 * (1 + math.sin(side * 13.5 + 2.4 * m(side, s > 0))) * 0.017 * smooth(0.03, 0.22, rest) * (1 - (2 * ca * cc) ** 2)
        go += fold + wave
        return np.array([math.copysign(min(abs(s), e) + ca * go, s), y - down * (1 - 0.1 * (2 * ca * cc) ** 2), max(t, b) - cc * go])
    half, foot, turn_at = hw + 0.285, z0 - 0.2, z1 - 0.53

    # the quilt: its grain begins at (4, 4), so that what is full stands between the seams that are drawn
    nu, nv = 42, 54
    grid_ = np.empty((nu + 1, nv + 1, 3))
    S = np.linspace(-half, half, nu + 1)
    Z = np.linspace(turn_at, foot, nv + 1)
    for i, s in enumerate(S):
        for j, t in enumerate(Z):
            a, c = max(0.0, abs(s) - hw + 0.04), max(0.0, z0 + 0.04 - t)
            p, flat = lie(s, t, swell(s, t)), 1 - smooth(0.0, 0.1, math.hypot(a, c))
            q = puff(s, t)
            way = np.array([0, 1.0, 0]) * flat + (1 - flat) * np.array([math.copysign(a, s), 0, -c]) / max(1e-6, math.hypot(a, c))
            grid_[i, j] = p + way * q * (0.6 + 0.4 * flat) + np.array([0, 0.004 * g(s, t) * flat, 0])
    N = np.cross(np.gradient(grid_, axis=0), np.gradient(grid_, axis=1)).reshape(-1, 3)
    if N[:, 1].sum() < 0:
        N = -N
    UV = np.stack(np.meshgrid(S, Z, indexing="ij"), -1).reshape(-1, 2) + 4
    at = np.arange((nu + 1) * (nv + 1)).reshape(nu + 1, nv + 1)
    F = [t for a, b, c, e in zip(at[:-1, :-1].ravel(), at[1:, :-1].ravel(), at[1:, 1:].ravel(), at[:-1, 1:].ravel()) for t in ((a, b, c), (a, c, e))]
    k.add(grid_.reshape(-1, 3), N, UV, F, "quilt", raw=True)
    # its edge, a narrow hem all round
    rim_ = [grid_[0, j] for j in range(0, nv + 1)] + [grid_[i, nv] for i in range(1, nu + 1)] + [grid_[nu, j] for j in range(nv - 1, -1, -1)]
    k.sweep(rim_, 0.0055, "cloth_mist", sides=4)

    # turned down: the sheet over it in one round fold
    rows = ((-0.05, -0.012), (0.0, -0.009), (0.018, -0.002), (0.028, 0.012), (0.026, 0.027), (0.012, 0.038), (-0.02, 0.04), (-0.07, 0.036), (-0.12, 0.034), (-0.17, 0.034), (-0.212, 0.032), (-0.226, 0.026), (-0.229, 0.012))

    def band(a, b):
        s = (2 * a - 1) * (half - 0.012)
        t, over = rows[round(b * (len(rows) - 1))]
        t += 0.012 * f(s * 1.3, 3.0) + 0.006 * g(s, 1.0)
        return lie(s, turn_at + t, swell(s, turn_at + min(t, 0.0)) * smooth(0.03, -0.04, t) + over + 0.005 * g(s, t) * (over > 0.02))
    k.sheet(band, 36, len(rows) - 1, "cloth_mist", out=(0, -4, 0))
    with k.at(0.012, sheet - 0.004, z1 - 0.245, turn=2.5, tilt=-3.5):
        lying_pillow(k, 0.64, 0.41, 0.155, "cloth_dove", 3)

    # the throw, folded in two across the foot
    t0, wide, long = z0 + 0.13, 0.43, hw + 0.235
    loop = [(0.0, 0.016), (0.012, 0.022)] + [(q / 26, 0.024) for q in range(1, 13)] + [(0.488, 0.022), (0.5, 0.016)]
    ring = [(q * 2 * wide, o) for q, o in loop] + [(q * 2 * wide, 0.007) for q in (0.49, 0.35, 0.18, 0.01)] + [(0.0, 0.016)]

    def throw(a, b):
        s = (2 * a - 1) * long
        t, over = ring[round(b * (len(ring) - 1))]
        end = smooth(0.985, 1.0, abs(2 * a - 1))
        t += 0.016 * math.sin(3.1 * s + 0.8) + 0.02 * f(s, 9.0) + 0.018 * s
        crease = sum(h * math.exp(-((t - 0.3 * s * way - at) / wd) ** 2) for at, way, wd, h in ((0.12, 1.0, 0.022, 0.011), (0.29, -0.8, 0.03, 0.012), (0.37, 0.5, 0.018, 0.008)))
        return lie(s, t0 + t, swell(s, t0 + t) + 0.008 + over * (1 - end) + 0.014 * end + (0.005 * g(s + 2, t) + crease * smooth(0.0, 0.04, t) * smooth(wide, wide - 0.05, t)) * (over > 0.01))
    k.sheet(throw, 42, len(ring) - 1, "throw_wool", out=(0, 0.3, 0))
    rnd = np.random.default_rng(4)
    for s in (-1, 1):                                                                            # its fringe
        for i in range(21):
            t = t0 + 0.012 + (wide - 0.024) * (i + rnd.uniform(-0.2, 0.2)) / 20 + 0.016 * math.sin(3.1 * s * long + 0.8) + 0.02 * f(s * long, 9.0) + 0.018 * s * long
            a = lie(s * (long - 0.004), t, swell(s * long, t) + 0.02)
            k.sweep([a, a + (rnd.uniform(-0.002, 0.002), -0.022, rnd.uniform(-0.004, 0.004)), a + (rnd.uniform(-0.004, 0.002) * s, -0.045, rnd.uniform(-0.009, 0.009))], 0.0024, "throw_wool", sides=3, scale=[1, 1, 0.7])


def ruground(k, w, d, h):
    """A round rug of wool braids sewn ring to ring, three of them in a second tone. The plait itself is drawn by fineFurniture.ts, in
    rings of 19 mm round (4, 4) of its grain: the braids lie in the same rings."""
    wide, t, rise = 0.019, 0.0125, 0.0042
    n, f, g = int((w / 2 - 0.003) / wide), ripple(8, 0.35, 1.1), ripple(9, 0.1, 0.3)
    sides = lambda i: (24, 40, 56, 76)[min(3, i // 8)]

    def at(r, a, y):
        x, z = r * math.cos(a), r * math.sin(a)
        o = 1 + 0.0016 * g(x, z) * min(1.0, r / 0.1) / max(r, 1e-6)
        return np.array([x * o, y + 0.0009 * f(x, z) * (y > 0.005), z * o])

    for i in range(n):
        m = sides(i)
        rows = [(q, t - rise * (1 - math.sin(math.pi * q)), rise * math.pi * math.cos(math.pi * q) / wide if 0 < q < 1 else 0.0) for q in (0.0, 0.28, 0.72, 1.0)]
        rows = [(q, y, -e, 1.0) for q, y, e in rows]
        if i == n - 1:                                                     # the outermost goes round down to the floor
            rows = rows[:2] + [(0.66, t - 0.0006, 0.35, 1.0), (0.88, t * 0.74, 0.8, 0.6), (1.0, t * 0.4, 1.0, 0.05), (0.985, 0.0008, 1.0, -0.1)]
        P, N, S = [], [], []
        for q, y, out, up in rows:
            for j in range(m + 1):
                c, s, r = math.cos(2 * math.pi * j / m), math.sin(2 * math.pi * j / m), (i + q) * wide
                was = sides(i - 1) if i and not q else m                   # where it begins on a ring of fewer corners, on that one's straight sides
                e, part = divmod(j / m * was, 1)
                P.append(at(r, 2 * math.pi * e / was, y) * (1 - part) + at(r, 2 * math.pi * (e + 1) / was, y) * part)
                N.append((out * c, up, out * s))
                S.append((r * c + 4, r * s + 4))
        F = [v for e in range(len(rows) - 1) for j in range(m) for a in [e * (m + 1) + j] for v in ((a, a + m + 1, a + m + 2), (a, a + m + 2, a + 1))]
        k.add(P, N, S, F, "jute", "#b79fa3" if n - 9 <= i < n - 6 else "#dcd2bf", raw=True)


def lowdresser(k, w, d, h):
    """A long low walnut chest: two times three drawers set in a frame, a hollow for a finger in the upper edge of each, a thin top that
    stands out over them. Their edges are as dark as what is behind them: lit, the drawer under a gap filled it with its own edge."""
    m, zf = "walnut_box", -d / 2
    front, side, post, low, high = zf + 0.011, w / 2 - 0.006, 0.02, 0.068, h - 0.016
    k.box(-w / 2 + 0.04, w / 2 - 0.04, 0, 0.051, zf + 0.05, d / 2 - 0.02, "gap", r=0)
    k.box(-w / 2, w / 2, high, h, zf, d / 2, m, r=0.003, grain="x")
    k.box(-side, side, 0.05, low, front, d / 2, m, r=0.0015, grain="x")
    for x in (post / 2 - side, 0, side - post / 2):
        k.box(x - post / 2, x + post / 2, low - 0.0005, high + 0.0005, front + 0.0004, d / 2 - 0.0005, m, r=0.0015, grain="y")
    k.box(-side + post, side - post, low, high, front + 0.022, front + 0.026, "gap", r=0, skip="+z")
    gap = 0.0036
    tall, wide = (high - low - 4 * gap) / 3, side - 1.5 * post - 2 * gap
    hollow = [(0.055 * math.cos(a), tall - 0.021 * math.sin(a) ** 0.8) for a in np.linspace(0, math.pi, 15)]
    face = [(-wide / 2, 0), (wide / 2, 0), (wide / 2, tall), *hollow, (-wide / 2, tall)]
    for i, tone in enumerate(("#7d5a41", "#84614a", "#775540", "#805d44", "#775540", "#84614a")):
        with k.at((1 if i % 2 else -1) * (post / 2 + gap + wide / 2), low + gap + (i // 2) * (tall + gap), front + 0.018, tilt=-90):
            k.slab(face, 0, 0.0172, m, r=0, side="gap", under=False)
            k.slab(face, 0.0172, 0.0184, m, r=0.0012, color=tone, under=False)
    with k.at(-0.55, h, 0.02, turn=5):
        T.books_flat(k, 3, 0.24, 0.17, seed=31)
    with k.at(0.0, h, 0.03):
        k.lathe([(0, 0), (0.05, 0), (0.054, 0.005), (0.054, 0.1), (0.05, 0.106), (0, 0.106)], "cloth_dove", 26, hard=0.8)              # a small speaker
        k.lathe([(0, 0.1063), (0.045, 0.1063), (0.045, 0.108), (0, 0.108)], "plastic_white", 24, hard=0.8)
    with k.at(0.2, h, 0.02):
        T.vase(k, 0.16, "enamel_blue", 1)
    with k.at(0.58, h, 0.02, turn=-7):
        T.books_flat(k, 2, 0.24, 0.17, seed=37)
