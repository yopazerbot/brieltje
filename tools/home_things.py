"""Furniture, lamps, plants and all that lies about in a modern home, a function a piece, for the homes' rooms (tools/home_rooms.py
`Home.put`). Nothing of a real home is in here: a home's own tool, in the private repository, says what stands where.

All our own design, from the sizes such things have: no brand, no lettering, nobody's belongings. Each piece stands on y 0 round
its middle with its front to -z; what stands or hangs against a wall has the wall at z 0 and reaches to -z. Metres.
The shapes: tools/sparrenhof_kit.py, and the few below; the materials: MATS of tools/home_rooms.py.
"""
import functools
import math
from pathlib import Path

import numpy as np

from sparrenhof_kit import circle, curve, round_rect, unit


# ---------------------------------------------------------------- shapes
def ripple(seed, short=0.18, long=0.9, n=7):
    """A soft wave over a plane, -1 to 1: the unevenness of cloth, a hand-cut edge."""
    rnd = np.random.default_rng(seed)
    a, L, ph = rnd.uniform(0, 2 * math.pi, n), np.exp(rnd.uniform(math.log(short), math.log(long), n)), rnd.uniform(0, 2 * math.pi, n)
    w = L / L.sum()
    return lambda x, z: float((w * np.sin((x * np.cos(a) + z * np.sin(a)) * 2 * math.pi / L + ph)).sum())


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def shellform(k, fn, nu, nv, thick, mat, out, back=None, color=None, soft=False):
    """A bent board, `thick` through, its edges closed: `fn(u, v)` the face that looks to the point `out`; `back`: another
    material for its other face. `soft`: upholstered, its rim round."""
    g = np.array([[fn(i / nu, j / nv) for j in range(nv + 1)] for i in range(nu + 1)], float)
    N = unit(np.cross(np.gradient(g, axis=0), np.gradient(g, axis=1)))
    if ((np.asarray(out, float) - g) * N).sum() < 0:
        N = -N
    far = g - N * thick
    lu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=2).mean(1))])
    lv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g, axis=1), axis=2).mean(0))])
    T = np.stack(np.meshgrid(lu, lv, indexing="ij"), -1).reshape(-1, 2)
    w = nv + 1
    F = [t for i in range(nu) for j in range(nv) for q in [i * w + j] for t in ((q, q + w, q + w + 1), (q, q + w + 1, q + 1))]
    loop = [(i, 0) for i in range(nu)] + [(nu, j) for j in range(nv)] + [(i, nv) for i in range(nu, 0, -1)] + [(0, j) for j in range(nv, 0, -1)]
    mid = lambda i, j: g[min(max(i, 1), nu - 1), min(max(j, 1), nv - 1)]
    P, M, S, G, run, was = [], [], [], [], 0.0, None
    near, back_n, w = N.copy(), -N, 3 if soft else 2
    for q in range(len(loop) + 1):
        i, j = loop[q % len(loop)]
        (a, b), (c, d) = loop[q % len(loop) - 1], loop[(q + 1) % len(loop)]
        t = unit(g[c, d] - g[a, b])
        m = unit(np.cross(t, N[i, j]))
        if (g[i, j] - mid(i, j)) @ m < 0:
            m = -m
        if q:
            run += float(np.linalg.norm(g[i, j] - was))
        was = g[i, j]
        if soft:
            near[i, j], back_n[i, j] = unit(N[i, j] + 0.8 * m), unit(0.8 * m - N[i, j])
            P += [g[i, j], (g[i, j] + far[i, j]) / 2 + m * thick * 0.3, far[i, j]]
            M += [near[i, j], m, back_n[i, j]]
            S += [(run, 0), (run, thick / 2), (run, thick)]
        else:
            P += [g[i, j], far[i, j]]
            M += [unit(m + N[i, j] * 0.5), unit(m - N[i, j] * 0.5)]
            S += [(run, 0), (run, thick)]
        if q:
            G += [f for e in range(w - 1) for b0 in [w * (q - 1) + e] for f in ((b0, b0 + 1, b0 + w + 1), (b0, b0 + w + 1, b0 + w))]
    k.add(P, M, S, G, mat, color)
    k.add(g.reshape(-1, 3), near.reshape(-1, 3), T, F, mat, color)
    k.add(far.reshape(-1, 3), back_n.reshape(-1, 3), T, F, back or mat, None if back else color)


def loft(k, rings, mat, color=None, ends=(True, True), inside=False):
    """A skin over closed rings of points, one after another (each as many, none twice); `inside`: seen from within."""
    g = np.asarray(rings, float)
    m, n = g.shape[:2]
    du = np.gradient(g, axis=0) if m > 2 else np.repeat((g[1:] - g[:1]), 2, axis=0)
    N = np.cross(du, (np.roll(g, -1, 1) - np.roll(g, 1, 1)) / 2)
    dead = np.linalg.norm(N, axis=2) < 1e-12
    N = unit(N)
    c = g.mean(axis=1, keepdims=True)
    if ((g - c) * N).sum() < 0:
        N = -N
    N[dead] = unit(g - c)[dead]
    if inside:
        N = -N
    w = lambda a: np.concatenate([a, a[:, :1]], axis=1)
    G, NN = w(g), w(N)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=2).mean(1))])
    around = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(G, axis=1), axis=2).mean(0))])
    T = np.stack(np.meshgrid(along, around, indexing="ij"), -1).reshape(-1, 2)
    F = [t for i in range(m - 1) for j in range(n) for q in [i * (n + 1) + j] for t in ((q, q + n + 1, q + n + 2), (q, q + n + 2, q + 1))]
    k.add(G.reshape(-1, 3), NN.reshape(-1, 3), T, F, mat, color)
    for e, i, j in ((0, 0, 1), (1, m - 1, m - 2)):
        if ends[e]:
            way = unit(c[i, 0] - c[j, 0]) * (-1 if inside else 1)
            p = np.concatenate([g[i], c[i]])
            s = max(range(3), key=lambda a: abs(way[a]))
            k.add(p, np.tile(way, (n + 1, 1)), p[:, [a for a in range(3) if a != s]], [(n, q, (q + 1) % n) for q in range(n)], mat, color)


def soft_ring(w, d, r, x=0.0, z=0.0, n=4, y=0.0):
    """A ring for `loft`: a rectangle with round corners, flat at height y."""
    return [(a, y, b) for a, b in round_rect(w, d, r, n, x, z)]


def cut_rings(rings, step=0.14):
    """Rings for `loft` with points along their long sides too, for the light."""
    g = np.asarray(rings, float)
    n = [max(1, math.ceil(float(np.linalg.norm(b - a)) / step)) for a, b in zip(g[0], np.roll(g[0], -1, axis=0))]
    return [[tuple(a + (b - a) * i / m) for a, b, m in zip(r, np.roll(r, -1, axis=0), n) for i in range(m)] for r in g]


def sink(k, w, d, y, deep=0.18, mat="steel", x=0.0, z=0.0):
    """The bowl of a sink under a worktop whose underside is at `y`: soft corners, its waste in the middle."""
    ring = lambda i, r, yy: soft_ring(w - 2 * i, d - 2 * i, r, x, z, 4, yy)
    b = y - deep
    loft(k, cut_rings([ring(0, 0.022, y), ring(0, 0.022, y - deep * 0.45), ring(0, 0.022, b + 0.022), ring(0.007, 0.024, b + 0.006), ring(0.026, 0.028, b), ring(0.1, 0.04, b - 0.001)]), mat, ends=(False, True), inside=True)
    with k.at(x, b - 0.001, z):
        k.lathe([(0, 0.0012), (0.03, 0.0012), (0.044, 0.003), (0.046, 0)], "chrome", 24)


def pillow(k, w, h, t, mat, n=10, seed=1, color=None, piped=True, square=9.0, full=2.3):
    """A loose cushion, upright round the origin, full to its seam. `square`: how square its outline is (5 soft corners, 9 a
    sewn square); `full`: how far its middle stays thick (2 a ball, 4 a box); `piped`: a cord along its seam."""
    f, g = ripple(seed, 0.1, 0.34), ripple(seed + 40, 0.03, 0.09)

    def out(u, v):
        r = max(abs(u), abs(v))
        if r < 1e-9:
            return 0.0, 0.0
        q = (abs(u / r) ** square + abs(v / r) ** square) ** (-1 / square)
        # Its sides are drawn in a little between the corners.
        return w / 2 * u * q * (1 - 0.03 * u * u * (1 - v * v)), h / 2 * v * q * (1 - 0.03 * v * v * (1 - u * u))

    def side(s):
        def at(a, b):
            u, v = math.sin(math.pi / 2 * (2 * a - 1)), math.sin(math.pi / 2 * (2 * b - 1))
            x, y = out(u, v)
            r = min(1.0, max(abs(u), abs(v)))
            body = max(0.0, 1 - r ** full) ** 0.52
            # Slow dents over its face, small puckers towards the seam.
            z = t / 2 * body + 0.012 * f(x + 3 * s, y) * min(1.0, body * 1.6) + 0.004 * g(x, y + 5 * s) * smooth(0.55, 0.9, r) * (1 - smooth(0.94, 1.0, r))
            return x, y, s * z
        k.sheet(at, n, n, mat, out=(0, 0, -s * 9), color=color)
    side(1)
    side(-1)
    if piped:
        q = np.sin(np.linspace(-math.pi / 2, math.pi / 2, n + 1))[:-1]
        seam = [out(a, -1) for a in q] + [out(1, a) for a in q] + [out(-a, 1) for a in q] + [out(-1, -a) for a in q]
        k.sweep([(x * 1.004, y * 1.004, 0.0) for x, y in seam], 0.0034, mat, sides=4, closed=True, color=color)


def dowel(k, a, b, r, mat, sides=7, r2=None):
    """A straight rod, thinner to its end if `r2`."""
    k.sweep([a, b], r, mat, sides=sides, scale=[1, (r2 or r) / r])


def bent(k, pts, r, mat, n=4, sides=8, **more):
    """A tube along a smooth line through `pts`."""
    k.sweep(curve(pts, n), r, mat, sides=sides, **more)


def disc(k, r, y0, y1, mat, sides=24, x=0.0, z=0.0, soft=0.003):
    k.lathe([(0, y0), (r, y0), (r, y1 - soft), (r - soft, y1), (0, y1)], mat, sides, x, z, hard=1.0)


# ---------------------------------------------------------------- seats
def _seat(u, v, seat=0.445, wide=0.225):
    """A moulded seat's face: u across (-1 to 1), v from its front lip over the seat and up its back."""
    vs = (0.0, 0.07, 0.24, 0.40, 0.5, 0.6, 0.74, 0.9, 1.0)
    z = float(np.interp(v, vs, (-0.235, -0.205, -0.075, 0.075, 0.155, 0.2, 0.232, 0.262, 0.272)))
    y = float(np.interp(v, vs, (-0.03, -0.003, -0.012, -0.008, 0.03, 0.115, 0.235, 0.375, 0.42)))
    half = wide * float(np.interp(v, (0, 0.05, 0.13, 0.4, 0.55, 0.8, 0.93, 1.0), (0.62, 0.83, 0.94, 1.0, 1.0, 0.94, 0.8, 0.55)))
    up = 1 - smooth(0.36, 0.62, v)
    a = abs(u) ** 2.5
    return half * u, seat + y + 0.03 * a * up, z - 0.052 * a * (1 - up) - 0.008 * a * up


def shell_chair(k, shell="ceramic_black", pad="linen_grey", legs="oak_light"):
    """A chair for at the table: one moulded shell on four tapered legs, a felt pad in it."""
    fn = lambda a, b: _seat(2 * a - 1, 0.02 + 0.98 * b)
    shellform(k, fn, 12, 18, 0.009, shell, out=(0, 0.9, -0.25))

    def cloth(a, b):
        u, v = 2 * a - 1, 2 * b - 1
        x, y, z = _seat(u * 0.84, 0.25 + 0.2 * v)
        e = max(0.0, (1 - u ** 6) * (1 - v ** 6)) ** 0.4
        return x, y - 0.002 + 0.016 * e, z - 0.004 * e
    k.sheet(cloth, 10, 8, pad, out=(0, -9, 0))
    for s in (-1, 1):
        for z0, z1 in ((-0.13, -0.215), (0.1, 0.235)):
            dowel(k, (s * 0.15, 0.415, z0), (s * 0.218, 0.0, z1), 0.0155, legs, 9, 0.0095)
            k.lathe([(0.017, 0.405), (0.017, 0.43)], "black_metal", 8, s * 0.149, z0)
        dowel(k, (s * 0.15, 0.418, -0.14), (s * 0.15, 0.418, 0.11), 0.008, "black_metal", 6)
    dowel(k, (-0.15, 0.418, -0.125), (0.15, 0.418, -0.125), 0.008, "black_metal", 6)
    dowel(k, (-0.15, 0.418, 0.095), (0.15, 0.418, 0.095), 0.008, "black_metal", 6)


def bar_stool(k, seat="leather", h=0.66):
    """A bar stool: a sledge of thin black steel, a leather seat with a low bent back."""
    m = "black_metal"

    def bend(p, q, r, t=0.045):
        """The tube's way round a corner at q, from p towards r."""
        a, b = q + t * unit(p - q), q + t * unit(r - q)
        return [a * (1 - v) ** 2 + 2 * q * v * (1 - v) + b * v * v for v in (0, 0.2, 0.4, 0.6, 0.8, 1)]
    for s in (-1, 1):                                                          # up into the seat, flat on the floor
        ends = [np.array(p, float) for p in ((s * 0.15, h - 0.001, -0.14), (s * 0.19, 0.0085, -0.19), (s * 0.19, 0.0085, 0.19), (s * 0.15, h + 0.024, 0.13))]
        k.sweep([ends[0], *bend(*ends[:3]), *bend(*ends[1:]), ends[3]], 0.0085, m, sides=8)
    dowel(k, (-0.178, 0.22, -0.177), (0.178, 0.22, -0.177), 0.0085, m)
    dowel(k, (-0.176, 0.24, 0.174), (0.176, 0.24, 0.174), 0.0085, m)
    def fn(a, b):                                                              # its bends run over into each other: one looks along it from close by
        return tuple(np.mean([_seat(min(1, max(-1, 2 * a - 1 + p)), 0.02 + 0.76 * min(1, max(0, b + q)), h + 0.012, 0.2) for p, q in ((0, -0.075), (0, -0.04), (-0.05, 0), (0.05, 0), (0, 0.04), (0, 0.075))], axis=0))
    shellform(k, fn, 16, 26, 0.024, seat, out=(0, h + 0.5, -0.25))


def lounge_chair(k, mat="boucle_blue", foot="oak_smoked"):
    """An easy chair: a round back that runs on into its arms, a deep seat cushion, four short legs."""
    rings = []
    for q in np.linspace(-118, 118, 27):
        a = math.radians(q)
        out, over = np.array([math.sin(a), 0, math.cos(a)]), 1 - (abs(q) / 118) ** 2.2
        r, top, t = 0.345 - 0.02 * over, 0.555 + 0.2 * over, 0.05 + 0.012 * over
        lean = 0.07 * over
        end = 1 - 0.42 * smooth(100, 118, abs(q))
        c = [(-t * end, 0.17), (-t * 0.9 * end, 0.4), (-t * 0.95 * end, top - 0.06), (-t * 0.55 * end, top - 0.012), (0, top), (t * 0.55 * end, top - 0.01), (t * 0.95 * end, top - 0.055), (t * end, 0.4), (t * 0.94 * end, 0.19), (0, 0.15)]
        rings.append([out * (r + e + lean * max(0, y - 0.35) / 0.4) * np.array([1.04, 0, 1.0]) + np.array([0, y, 0.0]) for e, y in c])
    loft(k, rings, mat)
    k.cushion(-0.3, 0.3, 0.17, 0.3, -0.33, 0.27, mat, r=0.05, mid=2, seg=3)
    k.cushion(-0.29, 0.29, 0.285, 0.45, -0.37, 0.24, mat, r=0.062, mid=3, puff=0.03, seg=3)
    for sx, sz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        dowel(k, (sx * 0.24, 0.19, sz * 0.23), (sx * 0.29, 0.0, sz * 0.28), 0.021, foot, 9, 0.013)
    with k.at(0.02, 0.6, 0.14, turn=4, tilt=16):
        pillow(k, 0.42, 0.34, 0.14, "linen_natural", seed=4)


def corner_sofa(k, w=3.0, d=1.65, mat="linen_natural", arm=0.17, deep=0.98, long=0.98):
    """A corner sofa: loose seat and back cushions on a low base, the long seat at its right end (+x) reaching forward."""
    x0, x1, zb = -w / 2, w / 2, d / 2
    for x, z in ((x0 + 0.12, zb - 0.1), (x1 - 0.12, zb - 0.1), (x0 + 0.12, zb - deep + 0.1), (x1 - 0.12, -d / 2 + 0.12), (x1 - long + 0.08, -d / 2 + 0.12), (0, zb - 0.1), (0, zb - deep + 0.1)):
        k.box(x - 0.02, x + 0.02, 0, 0.07, z - 0.02, z + 0.02, "black_metal", r=0.002)
    k.cushion(x0, x1, 0.065, 0.235, zb - deep, zb, mat, r=0.03, mid=4, seg=2)                       # the base
    k.cushion(x1 - long, x1, 0.065, 0.235, -d / 2, zb - deep + 0.06, mat, r=0.03, mid=2, seg=2)
    k.cushion(x0, x0 + arm, 0.2, 0.545, zb - deep, zb, mat, r=0.055, mid=3, seg=3, puff=0.006)       # the arm
    k.cushion(x0 + arm - 0.02, x1, 0.2, 0.62, zb - 0.19, zb, mat, r=0.06, mid=5, seg=3)             # the back
    k.cushion(x1 - arm, x1, 0.2, 0.62, zb - deep, zb - 0.17, mat, r=0.06, mid=3, seg=3)             # and round the corner
    front, back = zb - deep - 0.012, zb - 0.17
    a, b = x0 + arm + 0.004, x1 - long
    m = (a + b) / 2
    for p, q in ((a, m), (m, b)):
        k.cushion(p + 0.003, q - 0.003, 0.225, 0.43, front, back, mat, r=0.05, mid=4, puff=0.026, seg=3)
    k.cushion(b + 0.003, x1 - arm - 0.004, 0.225, 0.43, -d / 2 - 0.012, back, mat, r=0.05, mid=5, puff=0.026, seg=3)
    for i, (x, wide) in enumerate((((a + m) / 2, m - a - 0.03), ((m + b) / 2, b - m - 0.03), ((b + x1 - arm) / 2 + 0.01, long - arm - 0.05))):
        with k.at(x, 0.645, back - 0.085, turn=(-2, 1.5, -1)[i], tilt=13):
            pillow(k, wide, 0.47, 0.22, mat, 11, seed=11 + i, square=5.5, full=3.4)
    with k.at(x1 - arm - 0.09, 0.63, zb - 0.72, turn=-88, tilt=12):
        pillow(k, 0.62, 0.42, 0.2, mat, 11, seed=17, square=5.5, full=3.4)
    # Loose ones in other cloths, a blanket over the long end.
    for x, y, z, turn, tilt, roll, size, m2, s in ((a + 0.23, 0.63, back - 0.24, 13, 22, 5, 0.47, "linen_sage", 3), (a + 0.5, 0.6, back - 0.31, -9, 27, -6, 0.4, "knit_cream", 5), (b + 0.2, 0.63, back - 0.24, -7, 21, -4, 0.46, "linen_rust", 7)):
        with k.at(x, y, z, turn=turn, tilt=tilt, roll=roll):
            pillow(k, size, size * 0.96, 0.18, m2, 10, seed=s)
    blanket(k, (b + 0.12, x1 - arm - 0.2), (-d / 2 - 0.012, 0.455, 0.43), 0.62, "knit_grey")


def sofa(k, w=2.2, d=0.9, mat="boucle_grey", arm=0.15, seats=2, loose=("linen_ochre", "knit_cream")):
    """A straight sofa: a low base on thin legs, slim arms, loose cushions."""
    x0, x1, z0, z1 = -w / 2, w / 2, -d / 2, d / 2
    for x in (x0 + 0.1, x1 - 0.1):
        for z in (z0 + 0.1, z1 - 0.1):
            k.box(x - 0.012, x + 0.012, 0, 0.12, z - 0.012, z + 0.012, "black_metal", r=0.002)
    k.cushion(x0, x1, 0.115, 0.265, z0, z1, mat, r=0.028, mid=4, seg=2)
    for a in (x0, x1 - arm):
        k.cushion(a, a + arm, 0.24, 0.57, z0, z1, mat, r=0.05, mid=3, seg=3, puff=0.005)
    k.cushion(x0 + arm - 0.02, x1 - arm + 0.02, 0.24, 0.66, z1 - 0.19, z1, mat, r=0.06, mid=5, seg=3)
    a, b = x0 + arm + 0.004, x1 - arm - 0.004
    for i in range(seats):
        p, q = a + (b - a) * i / seats, a + (b - a) * (i + 1) / seats
        k.cushion(p + 0.003, q - 0.003, 0.25, 0.44, z0 - 0.012, z1 - 0.17, mat, r=0.05, mid=4, puff=0.026, seg=3)
        with k.at((p + q) / 2, 0.66, z1 - 0.255, turn=(-1.5, 1.2, -0.8)[i % 3], tilt=13):
            pillow(k, q - p - 0.03, 0.47, 0.21, mat, 11, seed=21 + i, square=5.5, full=3.4)
    for i, (m, x, turn, roll) in enumerate(zip(loose, (a + 0.24, b - 0.27), (14, -12), (5, -6))):
        with k.at(x, 0.63, z1 - 0.4, turn=turn, tilt=23, roll=roll):
            pillow(k, 0.46, 0.44, 0.17, m, 10, seed=31 + i)


def blanket(k, xs, edge, long, mat, hang=0.27, seed=3):
    """A throw over a seat's front edge: `xs` its sides, `edge` = (z of the edge, height of the seat, the height it was sewn for); it runs `long` back over the seat."""
    z0, top, _ = edge
    f, n = ripple(seed, 0.16, 0.5), 22

    def at(u, v):
        x = xs[0] + (xs[1] - xs[0]) * u
        s = (1 - v) * long - v * hang                            # metres over the edge: back on the seat, then down
        skew = 0.05 * math.sin(3 * u + 1)
        s += skew * (1 if v > 0.5 else -0.4)
        lift = 0.012 + 0.012 * f(x, s) + 0.009 * math.sin(u * 19 + 1.5 * s)
        if s <= 0.05:
            lift = max(0.007, lift)                             # over the edge it stays before the seat's front, which came through it
        if s > 0.05:
            return x, top + lift + 0.012 * math.sin(math.pi * min(1, s / 0.9)), z0 + s
        if s > -0.05:
            a = (0.05 - s) / 0.1 * math.pi / 2
            return x, top - 0.055 + (0.055 + lift) * math.cos(a), z0 + 0.055 - (0.055 + lift) * math.sin(a)
        return x, top - 0.055 + s + 0.05, z0 - max(0.007, lift + 0.006 * math.sin(u * 23))
    k.sheet(at, 16, n, mat, both=True)


def desk_chair(k, mat="linen_grey"):
    """A desk's chair on castors: a star foot, a slim upholstered shell, bent arms."""
    m = "black_metal"
    for i in range(5):
        a = i * 2 * math.pi / 5 + 0.3
        c, s = math.cos(a), math.sin(a)
        k.sweep([(0.03 * c, 0.1, 0.03 * s), (0.16 * c, 0.095, 0.16 * s), (0.29 * c, 0.066, 0.29 * s)], (0.013, 0.02), m, "rect", scale=[1.15, 1, 0.7])
        with k.at(0.29 * c, 0.028, 0.29 * s, turn=90 - math.degrees(a) + 40, roll=90):
            k.lathe([(0, -0.024), (0.022, -0.024), (0.028, -0.018), (0.028, 0.018), (0.022, 0.024), (0, 0.024)], "plastic_black", 12)
    k.lathe([(0.03, 0.08), (0.03, 0.27), (0.019, 0.275), (0.019, 0.42)], m, 12)
    k.box(-0.1, 0.1, 0.405, 0.43, -0.1, 0.1, m)

    def shell(a, b):                                                   # its back ends in an arch: a straight top with its corners bent in stood up like two ears
        u, v = 2 * a - 1, 0.03 + 0.97 * b
        _, y, z = _seat(u, v, 0.475, 0.245)
        wide = float(np.interp(v, (0, 0.05, 0.13, 0.4, 0.55, 0.75, 0.9, 1.0), (0.62, 0.83, 0.94, 1.0, 1.0, 0.97, 0.91, 0.84)))
        return 0.245 * wide * u, y + 0.05 * smooth(0.55, 1.0, v) - 0.13 * abs(u) ** 3 * smooth(0.6, 1.0, v), z
    shellform(k, shell, 14, 20, 0.034, mat, out=(0, 1.0, -0.25), soft=True)
    for s in (-1, 1):
        bent(k, [(s * 0.1, 0.42, 0.02), (s * 0.27, 0.43, 0.02), (s * 0.295, 0.52, 0.0), (s * 0.29, 0.64, -0.02), (s * 0.27, 0.665, 0.1)], 0.0095, m, 5, 7)
        k.cushion(s * 0.275 - 0.028, s * 0.275 + 0.028, 0.658, 0.684, -0.09, 0.15, "leather_black", r=0.012)


def hall_bench(k, w=1.7, d=0.42):
    """An oak bench with a thin cushion, three pairs of shoes under it."""
    k.box(-w / 2, w / 2, 0.395, 0.43, -d, 0, "oak_light", r=0.004)
    for s in (-1, 1):
        k.box(s * (w / 2 - 0.09) - 0.0175, s * (w / 2 - 0.09) + 0.0175, 0, 0.395, -d + 0.02, -0.02, "oak_light", grain="y")
    k.box(-w / 2 + 0.11, w / 2 - 0.11, 0.1, 0.125, -d + 0.04, -0.04, "oak_light")
    k.cushion(-w / 2 + 0.02, w / 2 - 0.02, 0.43, 0.472, -d + 0.02, -0.015, "linen_grey", r=0.018, mid=6, puff=0.006)
    for x, m, boot in ((-0.5, "leather_dark", 0), (-0.13, "leather_black", 1), (0.42, "linen_natural", 0)):
        for s in (-1, 1):
            with k.at(x + s * 0.058, 0.125, -d / 2 - 0.02 + s * 0.006, turn=s * 4):
                shoe(k, m, boot)


def shoe(k, mat, boot=0, long=0.275):
    """A shoe, or a boot: its toe to -z."""
    z = np.linspace(-long / 2, long / 2, 9)
    wide = np.interp(z / long, (-0.5, -0.42, -0.2, 0.05, 0.3, 0.46, 0.5), (0.018, 0.034, 0.048, 0.037, 0.034, 0.03, 0.016))
    tall = np.interp(z / long, (-0.5, -0.42, -0.2, 0.0, 0.15, 0.5), (0.03, 0.042, 0.055, 0.082, 0.1, 0.105))
    rings = [[(w * math.cos(a), 0.012 + max(0.0, h * (0.5 + 0.5 * math.sin(a)) ** 0.8), q) for a in np.linspace(0, 2 * math.pi, 11)[:-1]] for q, w, h in zip(z, wide, tall)]
    loft(k, rings, mat)
    loft(k, [[(w * 1.06 * math.cos(a), y, q) for a in (0, math.pi)] + [(-w * 1.06, y + 0.013, q), (w * 1.06, y + 0.013, q)] for q, w, y in zip(z, wide, [0.0] * 9)], "white" if mat.startswith("linen") else "plastic_black")
    if boot:
        loft(k, [soft_ring(0.07 + 0.012 * t, 0.095 + 0.015 * t, 0.032, 0, long / 2 - 0.056 + 0.004 * t, 2, 0.08 + 0.1 * t) for t in (0, 0.5, 1)], mat, ends=(False, False))


def pouf(k, mat="knit_grey", r=0.25, h=0.38):
    side = curve([(q, y, 0) for q, y in ((0, 0.0), (r * 0.7, 0.002), (r * 0.95, 0.05), (r * 1.03, h * 0.42), (r * 0.99, h * 0.72), (r * 0.78, h * 0.935), (r * 0.4, h), (0, h * 0.992))], 3)
    k.lathe([(max(0.0, q), max(0.0, y)) for q, y, _ in side], mat, 48, hard=2)


# ---------------------------------------------------------------- tables
def live_edge(w, d, seed=5, n=46):
    """The outline of a board sawn along the tree: its long sides wander, its ends are cut nearly straight."""
    f, g = ripple(seed, 0.35, 1.9), ripple(seed + 1, 0.07, 0.25)
    xs = np.linspace(-w / 2, w / 2, n)
    lip = lambda x: 0.028 * f(x, 0) + 0.004 * g(x, 0)
    near = [(x, -d / 2 + 0.018 + lip(x) - 0.012 * (abs(2 * x / w) > 0.985)) for x in xs]
    far = [(x, d / 2 - 0.018 + lip(x + 5.0)) for x in xs[::-1]]
    return near + [(w / 2 + 0.004, 0.0)] + far + [(-w / 2 - 0.004, 0.0)]


LIVE = [(0.034, 0.0), (0.012, 0.016), (0.002, 0.03), (0.004, 0.042), (0.012, 0.05)]        # its edge from below, for Home.slab `edge`


def steel_trestles(k, w=3.0, d=1.0, h=0.7):
    """Two feet for a long table: flat black steel bent into a leaning frame, a beam between them."""
    for s in (-1, 1):
        x = s * (w / 2 - 0.42)
        for a, b in (((-0.33, 0.0), (-0.24, h)), ((0.33, 0.0), (0.24, h))):
            k.sweep([(x, a[1], a[0] * d), (x, b[1], b[0] * d)], (0.045, 0.006), "black_metal", "rect", up=(1, 0, 0))
        k.box(x - 0.045, x + 0.045, 0, 0.012, -0.335 * d, 0.335 * d, "black_metal", r=0.002)
        k.box(x - 0.045, x + 0.045, h - 0.012, h, -0.245 * d, 0.245 * d, "black_metal", r=0.002)
    k.box(-w / 2 + 0.42, w / 2 - 0.42, h - 0.07, h - 0.012, -0.012, 0.012, "black_metal", r=0.002)


def coffee_tables(k):
    """Two round tables, one half under the other: a dark tray on thin legs and a drum of oak staves."""
    k.lathe([(0, 0.0), (0.33, 0.0), (0.335, 0.004), (0.335, 0.3), (0.33, 0.305), (0, 0.305)], "oak_light", 40, 0.2, 0.06, hard=0.9)
    for i in range(40):  # the staves' grooves
        with k.at(0.2, 0, 0.06, turn=i * 9):
            k.box(-0.0011, 0.0011, 0.008, 0.298, -0.3354, -0.33, "gap", r=0)
    cx, cz, h = -0.24, -0.07, 0.385
    k.lathe([(0, h - 0.012), (0.365, h - 0.012), (0.372, h - 0.006), (0.372, h + 0.014), (0.366, h + 0.014), (0.362, h), (0, h)], "black_metal", 44, cx, cz, hard=0.9)
    for i in range(3):
        a = i * 2 * math.pi / 3 + 0.5
        dowel(k, (cx + 0.3 * math.cos(a), h - 0.012, cz + 0.3 * math.sin(a)), (cx + 0.33 * math.cos(a), 0, cz + 0.33 * math.sin(a)), 0.009, "black_metal", 7)
    with k.at(cx - 0.1, h, cz - 0.05, turn=24):
        books_flat(k, 2, 0.27, 0.2, seed=6)
        with k.at(0.02, 0.052, 0.0):
            bowl(k, 0.075, 0.045, "ceramic_sand")
    with k.at(cx + 0.17, h, cz + 0.12):
        candle(k, 0.07, "ceramic_black")
    with k.at(0.33, 0.305, 0.1):
        vase(k, 0.19, "ceramic_sand", 2)
        stems(k, 0.16, 7, 0.34, seed=8)


def desk(k, w=1.6, d=0.7, h=0.745, top="oak_light", side=1):
    """A desk: an oak top on two black frames, a slim drawer unit, a shelf of cables under it."""
    k.box(-w / 2, w / 2, h - 0.028, h, -d / 2, d / 2, top, r=0.004)
    for s in (-1, 1):
        x = s * (w / 2 - 0.09)
        for z in (-d / 2 + 0.05, d / 2 - 0.05):
            k.box(x - 0.015, x + 0.015, 0, h - 0.028, z - 0.015, z + 0.015, "black_metal", r=0.002)
        for y in (0.0, h - 0.058):
            k.box(x - 0.015, x + 0.015, y, y + 0.03, -d / 2 + 0.065, d / 2 - 0.065, "black_metal", r=0.002)
    x = side * (w / 2 - 0.33)
    k.box(x - 0.2, x + 0.2, 0.06, h - 0.06, -d / 2 + 0.08, d / 2 - 0.06, "matt_white", r=0.003)
    k.box(x - 0.17, x + 0.17, h - 0.062, h - 0.027, -d / 2 + 0.12, d / 2 - 0.1, "black_metal", r=0.001)  # it hangs from the top
    for i in range(3):
        y = 0.07 + i * 0.205
        k.box(x - 0.196, x + 0.196, y, y + 0.198, -d / 2 + 0.06, -d / 2 + 0.079, "matt_white", r=0.002)
        k.box(x - 0.05, x + 0.05, y + 0.176, y + 0.184, -d / 2 + 0.045, -d / 2 + 0.06, "black_metal", r=0.001)


def nightstand(k, w=0.45, d=0.38, h=0.46, mat="oak_light"):
    """A bedside cabinet: an oak box on a dark foot, one drawer, an open shelf."""
    k.box(-w / 2 + 0.03, w / 2 - 0.03, 0, 0.06, -d + 0.03, -0.03, "gap", r=0)
    t = 0.018
    k.box(-w / 2, w / 2, h - t, h, -d, 0, mat)
    k.box(-w / 2, w / 2, 0.06, 0.06 + t, -d, 0, mat)
    for s in (-1, 1):
        k.box(s * (w / 2 - t / 2) - t / 2, s * (w / 2 - t / 2) + t / 2, 0.06 + t, h - t, -d, 0, mat, grain="y")
    k.box(-w / 2 + t, w / 2 - t, 0.06 + t, h - t, -0.012, 0, mat, r=0)
    k.box(-w / 2 + t + 0.002, w / 2 - t - 0.002, h - t - 0.165, h - t - 0.004, -d + 0.002, -d + 0.02, mat, grain="x")
    k.box(-w / 2 + t, w / 2 - t, h - t - 0.185, h - t - 0.168, -d + 0.01, -0.01, mat)
    k.box(-0.055, 0.055, h - t - 0.026, h - t - 0.012, -d - 0.008, -d + 0.004, "black_metal", r=0.002)
    with k.at(0.0, 0.06 + t, -d / 2, turn=5):
        books_flat(k, 3, 0.2, 0.15, seed=9)


def sideboard(k, w=1.9, d=0.45, h=0.78, mat="oak_light", doors=4):
    """A sideboard on thin black legs, its doors ribbed."""
    y0, t = 0.17, 0.022
    for x in (-w / 2 + 0.12, w / 2 - 0.12):
        for z in (-d + 0.05, -0.05):
            k.box(x - 0.011, x + 0.011, 0, y0, z - 0.011, z + 0.011, "black_metal", r=0.002)
        k.box(x - 0.011, x + 0.011, y0 - 0.022, y0, -d + 0.06, -0.06, "black_metal", r=0.002)
    k.box(-w / 2, w / 2, h - t, h, -d, 0, mat)
    k.box(-w / 2, w / 2, y0, y0 + t, -d, 0, mat)
    for s in (-1, 1):
        k.box(s * (w / 2 - t / 2) - t / 2, s * (w / 2 - t / 2) + t / 2, y0 + t, h - t, -d, 0, mat, grain="y")
    k.box(-w / 2 + t, w / 2 - t, y0 + t, h - t, -d + 0.035, -d + 0.04, "gap", r=0)
    x0, x1 = -w / 2 + t + 0.002, w / 2 - t - 0.002
    for i in range(doors):
        a, b = x0 + (x1 - x0) * i / doors + 0.0015, x0 + (x1 - x0) * (i + 1) / doors - 0.0015
        ribbed(k, a, b, y0 + t + 0.002, h - t - 0.002, -d + 0.022, mat)


def ribbed(k, x0, x1, y0, y1, z, mat, pitch=0.021, deep=0.009):
    """A front of upright half-round ribs, `z` its ground: it reaches `deep` to -z."""
    n = max(2, round((x1 - x0) / pitch))
    half = (x1 - x0) / n / 2
    P, N, T, F, rows = [], [], [], [], max(1, math.ceil((y1 - y0) / k.cut))
    for i in range(n):
        c = x0 + (2 * i + 1) * half
        for j, a in enumerate(np.linspace(-1.25, 1.25, 5)):
            for r in range(rows + 1):
                P.append((c + half * math.sin(a) / math.sin(1.25), y0 + (y1 - y0) * r / rows, z - deep * (math.cos(a) - math.cos(1.25)) / (1 - math.cos(1.25))))
                N.append((math.sin(a) * 0.8, 0, -math.cos(a)))
                T.append((P[-1][1], (i * 5 + j) * 0.0053))
        b = i * 5 * (rows + 1)
        F += [t for j in range(4) for r in range(rows) for q in [b + j * (rows + 1) + r] for t in ((q, q + rows + 1, q + rows + 2), (q, q + rows + 2, q + 1))]
    k.add(P, N, T, F, mat)


def wall_unit(k, w=2.0, d=0.38, y=0.22, h=0.26, mat="oak_light"):
    """A low cabinet hung on the wall under a screen, its front ribbed."""
    k.box(-w / 2, w / 2, y + h - 0.02, y + h, -d, 0, mat)
    k.box(-w / 2, w / 2, y, y + 0.02, -d, 0, mat)
    for s in (-1, 1):
        k.box(s * (w / 2 - 0.01) - 0.01, s * (w / 2 - 0.01) + 0.01, y + 0.02, y + h - 0.02, -d, 0, mat, grain="y")
    n = 3
    for i in range(n):
        a, b = -w / 2 + 0.021 + (w - 0.042) * i / n + 0.0015, -w / 2 + 0.021 + (w - 0.042) * (i + 1) / n - 0.0015
        ribbed(k, a, b, y + 0.022, y + h - 0.022, -d + 0.018, mat)
    k.box(-w / 2 + 0.02, w / 2 - 0.02, y + 0.02, y + h - 0.02, -d + 0.03, -d + 0.035, "gap", r=0)


# ---------------------------------------------------------------- lamps
def dome_pendant(k, drop=1.0, r=0.2, w=1.0):
    """A black metal shade over a worktop, gold inside, on a cloth cord; `drop`: from the ceiling (its own height here: 0) to its rim."""
    k.lathe([(0, 0), (0.05, 0), (0.05, -0.022), (0.02, -0.03), (0, -0.03)][::-1], "black_metal", 18, hard=1)
    dowel(k, (0, -0.02, 0), (0, -drop + 0.2, 0), 0.0032, "linen_black", 6)
    y = -drop
    pr = [(r, y), (r * 0.985, y + 0.045), (r * 0.9, y + 0.09), (r * 0.7, y + 0.13), (r * 0.4, y + 0.155), (0.036, y + 0.165), (0.03, y + 0.205), (0.012, y + 0.215), (0, y + 0.215)]
    k.lathe(pr, "black_metal", 36, hard=1.2)
    k.lathe([(0, y + 0.158), (0.034, y + 0.158), (r * 0.39, y + 0.149), (r * 0.68, y + 0.125), (r * 0.88, y + 0.087), (r * 0.965, y + 0.044), (r * 0.985, y + 0.001), (r, y)], "gold_in", 36, hard=1.2)
    k.ball(0.032, "bulb_warm", 0, y + 0.085, 0, 12, 8)
    k.lathe([(0.012, y + 0.112), (0.0175, y + 0.114), (0.0175, y + 0.158), (0.012, y + 0.16)], "black_metal", 14, hard=0.8)
    k.lamp("dome", 0, y + 0.07, 0, w=w)


def cage_pendants(k, w=1.8, n=5, drop=0.95, light=1.0):
    """A black rail under the ceiling with a row of wire-cage lamps, each at its own height."""
    k.box(-w / 2, w / 2, -0.035, 0, -0.02, 0.02, "black_metal", r=0.003)
    for i in range(n):
        x = -w / 2 + w * (i + 0.5) / n
        y = -drop + (0.0, 0.13, 0.05, 0.17, 0.02, 0.1)[i % 6]
        dowel(k, (x, -0.03, 0), (x, y + 0.27, 0), 0.0028, "linen_black", 6)
        k.lathe([(0, 0.285), (0.012, 0.285), (0.018, 0.27), (0.018, 0.215), (0, 0.215)][::-1], "black_metal", 12, x, 0, y)
        ring = [(0.02, 0.232), (0.066, 0.205), (0.102, 0.13), (0.1, 0.06), (0.066, 0.0)]
        for q in range(8):
            a = q * math.pi / 4 + i
            k.sweep(curve([(x + r * math.cos(a), y + h, r * math.sin(a)) for r, h in ring], 3), 0.0019, "black_metal", sides=4)
        for r, h in (ring[1], ring[2], ring[4]):
            k.sweep([(x + a, y + h, b) for a, b in circle(r, 20)], 0.0019, "black_metal", sides=4, closed=True)
        k.lathe([(0, 0.075), (0.02, 0.08), (0.036, 0.105), (0.037, 0.13), (0.024, 0.165), (0.013, 0.19), (0.013, 0.215), (0, 0.215)], "bulb_warm", 14, x, 0, y, hard=2)
        k.lamp("bulb", x, y + 0.12, 0, w=light)


def floor_lamp(k, h=1.62, w=1.0):
    """A reading lamp: a slim black stand that leans over, a linen shade."""
    k.lathe([(0, 0), (0.14, 0), (0.14, 0.012), (0.132, 0.018), (0, 0.018)], "black_metal", 28, 0, 0.12)
    bent(k, [(0, 0.015, 0.12), (0, 0.7, 0.13), (0, h - 0.12, 0.1), (0, h, 0.0), (0, h - 0.03, -0.05)], 0.0085, "black_metal", 7, 8)
    dowel(k, (0, h - 0.028, -0.05), (0, h - 0.13, -0.06), 0.006, "black_metal", 8)
    shade(k, 0.0, h - 0.3, -0.06, 0.13, 0.19, 0.24)
    k.lamp("shade", 0, h - 0.17, -0.06, w=w)


def shade(k, x, y, z, r0, r1, h, mat="shade_linen"):
    """A lampshade: `r0` its upper, `r1` its lower radius, seen from within too."""
    k.lathe([(r1, 0), (r0, h)], mat, 30, x, z, y)
    k.lathe([(r0 - 0.002, h), (r1 - 0.002, 0)], mat, 30, x, z, y)
    for r, yy in ((r1, 0.0), (r0, h)):
        k.sweep([(x + a, y + yy, z + b) for a, b in circle(r, 30)], 0.0022, "linen_natural", sides=5, closed=True)
    for q in range(3):
        a = q * 2 * math.pi / 3
        dowel(k, (x, y + h - 0.02, z), (x + r0 * math.cos(a), y + h - 0.005, z + r0 * math.sin(a)), 0.0014, "steel", 4)


def table_lamp(k, mat="ceramic_sand", h=0.46, w=1.0):
    """A table lamp: a turned clay foot, a linen shade."""
    side = curve([(0.052, 0.0, 0), (0.078, 0.032, 0), (0.088, 0.08, 0), (0.073, 0.14, 0), (0.036, 0.19, 0), (0.017, 0.215, 0), (0.012, 0.25, 0)], 4)
    k.lathe([(0, 0), *[(x, y) for x, y, _ in side], (0, 0.25)], mat, 32, hard=1.0)
    dowel(k, (0, 0.245, 0), (0, h - 0.018, 0), 0.0042, "brass", 8)
    shade(k, 0, h - 0.2, 0, 0.09, 0.145, 0.2)
    k.lamp("shade", 0, h - 0.1, 0, w=0.6 * w)


def bed_lamp(k, w=0.45):
    """A little lamp on the wall over a bedside: a black arm, an opal globe."""
    k.box(-0.022, 0.022, -0.05, 0.05, -0.012, 0, "black_metal", r=0.004)
    dowel(k, (0, 0, -0.01), (0, 0, -0.1), 0.006, "black_metal", 8)
    k.ball(0.055, "opal", 0, 0.0, -0.15, 20, 12)
    k.lamp("globe", 0, 0, -0.15, w=w)


def spot(k, w=1.0, beam=None, colour=None):
    """A light let into the ceiling (its own height here: 0); `w` 0: one that isn't on; `beam`: how wide it shines (degrees),
    for a pool on the floor under it and not an even light; `colour`: its light's, where it isn't a warm one."""
    k.lathe([(0.03, -0.001), (0.043, -0.004), (0.046, -0.003), (0.046, 0.0)], "white", 24, hard=0.8)
    k.lathe([(0.0, 0.0), (0.031, 0.0)], "bulb_warm" if w else "linen_white2", 18, y=-0.0015)
    if w:
        k.lamp("spot", 0, -0.02, 0, w=w, **{n: v for n, v in (("beam", beam), ("colour", colour)) if v})


def ceiling_disc(k, r=0.2, w=1.3, colour=None):
    """A flat round light under the ceiling (0): opal glass in a thin dark ring."""
    k.lathe([(0, -0.05), (r * 0.86, -0.05), (r * 0.97, -0.044), (r, -0.034), (r, -0.004)], "opal", 36, hard=0.8)
    k.lathe([(r + 0.006, -0.03), (r + 0.006, 0.0)], "black_metal", 36)
    k.lathe([(r, -0.03), (r + 0.006, -0.03)], "black_metal", 36)
    k.lamp("globe", 0, -0.09, 0, w=w, size=r * 0.8, **({"colour": colour} if colour else {}))


def paper_lamp(k, drop=0.7, r=0.26, w=1.5):
    """A round paper lamp with its thin hoops."""
    neck, rim_ = -drop + 0.92 * r * math.sin(0.44 * math.pi), r * math.cos(0.44 * math.pi)
    dowel(k, (0, 0, 0), (0, neck - 0.03, 0), 0.0028, "linen_natural", 6)
    k.lathe([(0, neck - 0.075), (0.017, neck - 0.075), (0.017, neck - 0.028), (0, neck - 0.024)], "matt_white", 12, hard=0.8)
    for q in range(3):
        a = q * 2 * math.pi / 3
        dowel(k, (0, neck - 0.03, 0), (rim_ * math.cos(a), neck, rim_ * math.sin(a)), 0.0013, "steel", 4)
    k.lathe([(0, 0), (0.05, 0), (0.05, -0.02), (0, -0.02)][::-1], "matt_white", 18)
    a = np.linspace(-0.44 * math.pi, 0.44 * math.pi, 41)
    pr = [(r * math.cos(t) * (1 + (0.004 if i % 2 else 0)), -drop + 0.92 * r * math.sin(t)) for i, t in enumerate(a)]
    k.lathe([(max(0.0, x), y) for x, y in pr], "opal", 60, hard=2)
    k.lamp("globe", 0, -drop, 0, w=w, size=r * 0.7)


def clock_face(k, x=0.0, y=0.0, z=0.0, high=0.014):
    """The time on dark glass, its figures `high` metres high about (x, y) in the plane z, read from -z. The game draws them, with
    the time it is (web/src/world/homeLook.ts K_CLOCK): their places are told in heights of a figure, the middle at (4, 4)."""
    w, h = 1.55, 0.7
    at_ = [(-w, -h), (w, -h), (w, h), (-w, h)]
    k.add([(x + a * high, y + b * high, z) for a, b in at_], [(0, 0, -1)] * 4, [(a + 4, b + 4) for a, b in at_], [(0, 1, 2), (0, 2, 3)], "clock_glass", raw=True)


def light_line(k, long, way=(0, -1, 0), w=1.0, seen=True):
    """A line of light, let into a shelf or behind a board (along x)."""
    if seen:
        k.box(-long / 2, long / 2, -0.004, 0.004, -0.006, 0.006, "strip_warm", r=0)
    k.lamp("strip", 0, -0.012 * (way[1] < 0) + 0.012 * (way[1] > 0), 0, way=way, long=long, w=w)


# ---------------------------------------------------------------- cloth
def curtain(k, w=0.9, h=2.6, mat="linen_natural", folds=8, deep=0.045, seed=1):
    """A curtain drawn to one side, hung from `h` over the floor to just above it, w wide along x."""
    rnd = np.random.default_rng(seed)
    ph, am = rnd.uniform(-0.5, 0.5, folds + 2), rnd.uniform(0.72, 1.15, folds + 2)
    f = ripple(seed + 3, 0.5, 1.6)

    def at(a, b):
        y = h - (h - 0.012) * b
        s = a * folds
        i = min(int(s), folds - 1)
        t = s - i
        wave = math.sin((s + 0.12 * (ph[i] * (1 - t) + ph[i + 1] * t)) * 2 * math.pi)
        size = deep * (am[i] * (1 - t) + am[i + 1] * t) * (0.62 + 0.5 * b)
        tight = 0.94 + 0.06 * b
        return (a - 0.5) * w * tight + 0.014 * f(a * w, y) * b, y, size * wave + 0.02 * f(y, a * w + 4) * b
    k.sheet(at, folds * 8, 7, mat, both=True)


def blind(k, w=1.0, drop=0.3, mat="linen_white2"):
    """A roller blind in a window's head (its own height here: 0), let down `drop`: its cloth runs down at z 0."""
    with k.at(0, -0.032, 0.02, roll=90):
        k.lathe([(0, -w / 2), (0.024, -w / 2), (0.024, w / 2), (0, w / 2)], mat, 14, hard=0.6)
    for s in (-1, 1):
        k.box(s * (w / 2 + 0.004) - 0.004, s * (w / 2 + 0.004) + 0.004, -0.062, 0, -0.01, 0.05, "matt_white", r=0.002)
    k.sheet(lambda a, b: ((a - 0.5) * (w - 0.02), -0.035 - (drop - 0.035) * b, -0.003 - 0.002 * math.sin(a * 9 + 2 * b)), 8, 3, mat, both=True)
    k.box(-w / 2 + 0.01, w / 2 - 0.01, -drop - 0.018, -drop, -0.009, 0.004, "matt_white", r=0.002)


def curtain_rail(k, w, mat="black_metal"):
    k.box(-w / 2, w / 2, -0.028, 0, -0.012, 0.012, mat, r=0.002)


def towel_bar(k, w=0.5, out=0.04, mat="black_metal"):
    """A bar for a towel, along x at the origin, `out` from the wall behind it."""
    dowel(k, (-w / 2, 0, 0), (w / 2, 0, 0), 0.008, mat, 10)
    for s in (-1, 1):
        dowel(k, (s * (w / 2 - 0.012), 0, 0), (s * (w / 2 - 0.012), 0, out + 0.002), 0.008, mat, 10)
        dowel(k, (s * (w / 2 - 0.012), 0, out - 0.005), (s * (w / 2 - 0.012), 0, out + 0.002), 0.02, mat, 16)


def towel(k, w=0.42, h=0.62, mat="towel", seed=2, over=0.0, lean=0.0, thick=0.008):
    """A towel over a rail that runs along x at the origin, folded so that it is `thick` through: soft round edges, and near its
    ends the flat border it is woven with. `over`: over something this wide instead, whose top is at the origin; `lean`: how much
    its back half slants away, a metre down."""
    f = ripple(seed, 0.12, 0.4)
    r = 0.01 + thick                                                       # its outer face, round the rail
    flat = max(0.0, over / 2 + 0.004 - 0.01)
    lift = 0.001 - 0.01 if over else 0.0
    half = flat + r * math.pi / 2
    back, front = 0.42 * h * 1.7 + half * 0.3, 0.58 * h * 1.7 + half * 0.3
    # Along it: close together round the rail and at the border, whose pile is let out. (Always further down: a short one had
    # corners past its border and folded back over itself there.)
    down = lambda long_: [half + (long_ - 0.071 - half) * t for t in (0.2, 0.45, 0.7, 0.9)] + [long_ - e for e in (0.071, 0.067, 0.037, 0.033, 0.0)]
    bow = [half * t for t in ((-1, -0.62, -0.3, 0, 0.3, 0.62, 1) if not over else (-1, -0.8, -0.55, 0, 0.55, 0.8, 1))]
    line = [-s for s in down(back)[::-1]] + bow + down(front)
    border = lambda s: 0.0018 if any(long_ - 0.0675 < abs(s) < long_ - 0.0365 for long_ in ((back,) if s < 0 else (front,))) else 0.0

    def at(a, b):
        s, x = line[round(b * (len(line) - 1))], (a - 0.5) * w
        q = abs(s) - flat
        if q < 0:
            return x, r + lift, -s
        if q < r * math.pi / 2:
            return x, lift + r * math.cos(q / r), -math.copysign(flat + r * math.sin(q / r), s)
        d = q - r * math.pi / 2
        fall = smooth(0.0, 0.22, d)
        wave = fall * (0.0035 * f(x, 0.4 * d) + 0.003 * math.sin(x * 21 + seed))
        return x * (1 - 0.03 * fall) + 0.003 * f(s, x) * fall, lift - d, -math.copysign(flat + r + 0.003 * fall + wave - border(s) + (lean * d if s < 0 else 0), s)
    shellform(k, at, 8, len(line) - 1, thick, mat, out=(0, 50, 0), soft=True)


def bed(k, w=1.8, l=2.05, cover="linen_natural", under="linen_white2", head="boucle_grey", throw="knit_rust", pillows=2, seed=2, base=None):
    """A made bed, its head at the wall (z 0), its foot to -z: an upholstered head in upright channels (`head` None: none), a
    turned-down duvet. `base`: a wood for the box it lies on, which is of the head's cloth without it."""
    hw = w / 2
    n = max(3, round((w + 0.1) / 0.24))
    for i in range(n if head else 0):
        a, b = -hw - 0.05 + (w + 0.1) * i / n, -hw - 0.05 + (w + 0.1) * (i + 1) / n
        k.cushion(a + 0.001, b - 0.001, 0.06, 1.06, -0.1, 0.0, head, r=0.035, mid=3, seg=2)
    for x in (-hw + 0.1, hw - 0.1):
        for z in (-l + 0.1, -0.2):
            k.box(x - 0.025, x + 0.025, 0, 0.08, z - 0.025, z + 0.025, "oak_smoked", r=0.003)
    z0, z1 = -l, -0.095 if head else -0.03
    if base:
        k.box(-hw + 0.05, hw - 0.05, 0.0, 0.06, z0 + 0.06, z1, "gap", r=0)
        for s in (-1, 1):
            k.box(s * (hw - 0.012) - 0.014, s * (hw - 0.012) + 0.014, 0.05, 0.31, z0, z1, base, r=0.004, grain="z")
        for z in (z0, z1 - 0.028):
            k.box(-hw + 0.0025, hw - 0.0025, 0.05, 0.31, z, z + 0.028, base, r=0.004, grain="x")
    else:
        k.cushion(-hw, hw, 0.08, 0.3, z0, z1, head, r=0.03, mid=3)
    k.cushion(-hw + 0.005, hw - 0.005, 0.295, 0.5, z0 + 0.005, z1, under, r=0.05, mid=3, seg=3)
    f, g = ripple(seed, 0.22, 0.8), ripple(seed + 9, 0.09, 0.22)
    top, drop, r = 0.545, 0.3, 0.055
    turn_at = z1 - 0.52                                           # where the duvet is turned down

    def over(s, half):
        """How far out and down a cloth lies at `s` from the middle of something `half` wide."""
        e = half + 0.015
        a = abs(s)
        if a < e - r:
            return s, 0.0
        q = min((a - e + r) / r, math.pi / 2)
        rest = max(0.0, a - e + r - r * math.pi / 2)
        return math.copysign(e - r + r * math.sin(q) + 0.05 * rest, s), r * (1 - math.cos(q)) + rest

    def lie(s, t, out=0.0):
        """Where the duvet lies: `s` across the bed from its middle, `t` along it; `out`: that far over it."""
        x, dx = over(s, hw + out)
        far = max(0.0, z0 - 0.01 - out + r - t)
        q = min(far / r, math.pi / 2)
        dz = r * (1 - math.cos(q)) + max(0.0, far - r * math.pi / 2)
        z = t if far == 0 else z0 - 0.01 - out + r - r * math.sin(q) - 0.03 * dz
        flat = 1 - smooth(0.0, 0.1, dx + dz)
        full = 0.028 * (1 - (min(1, abs(s) / hw)) ** 4) + 0.024 * f(s, t) * (0.35 + 0.65 * flat) + 0.007 * g(s, t)
        hang = 0.018 * math.sin(t * 11 + f(s, t) * 2) * smooth(0.06, 0.2, dx) * (1 if s > 0 else -1)
        return x + hang, top + out + full - max(dx, dz) - 0.35 * min(dx, dz) * (dx > 0.02 and dz > 0.02), z
    k.sheet(lambda a, b: lie((2 * a - 1) * (hw + drop), turn_at + (z0 - 0.17 - turn_at) * b), 30, 26, cover, out=(0, -4, z0 / 2))

    def fold(a, b):
        s = (2 * a - 1) * (hw + drop * 0.86)
        x, y, z = lie(s, turn_at + 0.045 - 0.27 * b, 0.012)
        return x, y + 0.03 * math.sin(math.pi * b) ** 0.6 * (1 - smooth(hw - 0.05, hw + 0.1, abs(s))) - 0.004, z
    k.sheet(fold, 30, 8, under, out=(0, -4, z0 / 2))
    each = w / pillows if pillows > 1 else min(w, 0.75)
    for i in range(pillows):
        x = 0 if pillows == 1 else -hw + each * (i + 0.5)
        with k.at(x, 0.575, z1 - 0.23, turn=(-2, 3)[i % 2], tilt=64):
            pillow(k, min(0.7, each - 0.06), 0.47, 0.18, under, 11, seed=21 + i, piped=False, square=6.5)
        with k.at(x + 0.02, 0.66, z1 - 0.13, turn=(3, -2)[i % 2], tilt=26):
            pillow(k, min(0.66, each - 0.1), 0.45, 0.17, cover, 11, seed=31 + i, piped=False, square=6.5)
    if throw:
        def plaid(a, b):
            s = (2 * a - 1) * (hw + drop * 0.8)
            return lie(s, z0 + 0.62 - 0.42 * b + 0.03 * math.sin(2.2 * s + 1), 0.015 + 0.004 * math.sin(math.pi * b))
        k.sheet(plaid, 28, 9, throw, out=(0, -4, z0 / 2))


# ---------------------------------------------------------------- what lies about
BOOKS = ("#8c3b2e", "#d8cfbd", "#2f4858", "#c08a3e", "#5d6b57", "#1f2326", "#b7a894", "#e8e3d8", "#7a4a58", "#4c6a78", "#c96f4a", "#3d3a36")


def books_row(k, w, tall=0.24, deep=0.17, seed=1, lean=True):
    """A row of books along x from 0 to w, their backs to -z (the shelf's front)."""
    rnd = np.random.default_rng(seed)
    x = 0.0
    while x < w - 0.03:
        t, h = rnd.uniform(0.012, 0.042), tall * rnd.uniform(0.76, 1.0)
        if x + t > w:
            break
        c = BOOKS[int(rnd.integers(len(BOOKS)))]
        tip = 0
        if lean and rnd.random() < 0.06 and x > 0.1:
            tip = -9
        with k.at(x, 0, 0, roll=tip):
            dz = deep * rnd.uniform(0.82, 1.0)
            k.box(0, t, 0, h, -dz, 0, "matt_sand", r=0.0018, color=c, grain="y")
        x += t + (0.0008 if not tip else h * 0.16)


def books_flat(k, n, w=0.24, d=0.17, seed=2):
    """A pile of books lying down."""
    rnd = np.random.default_rng(seed)
    y = 0.0
    for i in range(n):
        t, s = rnd.uniform(0.015, 0.032), 1 - 0.06 * i
        with k.at(0, y, 0, turn=float(rnd.uniform(-7, 7))):
            c = BOOKS[int(rnd.integers(len(BOOKS)))]
            a, b = w * s / 2, d * s / 2
            k.box(-a, a, 0, 0.0025, -b, b, "matt_sand", r=0.001, color=c)
            k.box(-a, a, t - 0.0025, t, -b, b, "matt_sand", r=0.001, color=c)
            k.box(-a, -a + 0.003, 0.002, t - 0.002, -b, b, "matt_sand", r=0, color=c)
            k.box(-a + 0.003, a - 0.004, 0.0025, t - 0.0025, -b + 0.004, b - 0.004, "paper", r=0, grain="x")
        y += t


def bowl(k, r=0.12, h=0.07, mat="ceramic", inside=None):
    k.lathe([(0, 0), (r * 0.42, 0), (r * 0.46, 0.006), (r * 0.82, h * 0.5), (r, h), (r - 0.004, h + 0.002), (r * 0.78, h * 0.52), (r * 0.4, 0.012), (0, 0.01)], inside or mat, 28, hard=1.0)


def fruit(k, r=0.13, h=0.075, kind="lemon"):
    """A bowl of fruit."""
    bowl(k, r, h, "ceramic_black")
    rnd = np.random.default_rng(5)
    c = {"lemon": ("#d8b22e", "#cfa524", "#dcbd4a"), "apple": ("#a5372c", "#7f8f3a", "#b5532f")}[kind]
    for i, (a, d, y) in enumerate(((0, 0.055, 0.052), (1.3, 0.058, 0.05), (2.6, 0.054, 0.055), (3.9, 0.057, 0.051), (5.1, 0.055, 0.053), (0.6, 0.02, 0.1), (3.2, 0.028, 0.098))):
        with k.at(d * math.cos(a), y, d * math.sin(a), turn=float(rnd.uniform(0, 360)), tilt=float(rnd.uniform(0, 90))):
            if kind == "lemon":
                k.lathe([(0, -0.043), (0.007, -0.04), (0.012, -0.034), (0.026, -0.018), (0.029, 0), (0.025, 0.018), (0.011, 0.033), (0.006, 0.038), (0, 0.04)], "wax", 14, color=c[i % 3], hard=2)
            else:
                k.lathe([(0, -0.028), (0.014, -0.032), (0.03, -0.018), (0.036, 0.004), (0.031, 0.024), (0.014, 0.031), (0.004, 0.024), (0, 0.022)], "wax", 16, color=c[i % 3], hard=2)


def candle(k, h=0.08, holder=None):
    if holder:
        k.lathe([(0, 0), (0.045, 0), (0.045, 0.006), (0.024, 0.012), (0.024, 0.03), (0, 0.03)], holder, 20, hard=1)
    y = 0.024 if holder else 0
    k.lathe([(0, y), (0.0195, y), (0.0195, y + h - 0.003), (0.015, y + h), (0, y + h - 0.004)], "wax", 16, hard=0.9)
    dowel(k, (0, y + h - 0.005, 0), (0.001, y + h + 0.007, 0), 0.0008, "black_wood", 4)


def vase(k, h=0.24, mat="ceramic_sand", kind=0):
    s = h / 0.24
    pr = [[(0, 0), (0.05, 0), (0.078, 0.05), (0.086, 0.1), (0.07, 0.155), (0.034, 0.19), (0.03, 0.215), (0.038, 0.24), (0.033, 0.238), (0.025, 0.212), (0.029, 0.187), (0, 0.18)],
          [(0, 0), (0.042, 0), (0.046, 0.01), (0.05, 0.13), (0.044, 0.2), (0.046, 0.24), (0.041, 0.24), (0.038, 0.2), (0, 0.19)],
          [(0, 0), (0.06, 0), (0.1, 0.04), (0.112, 0.09), (0.1, 0.14), (0.058, 0.175), (0.045, 0.185), (0.04, 0.183), (0.052, 0.168), (0, 0.16)]][kind]
    k.lathe([(a * s, b * s) for a, b in pr], mat, 28, hard=1.1)


def stems(k, y=0.2, n=7, long=0.4, mat="twig", leaves="leaf_pale", seed=3, spread=0.5):
    """Leafy stems out of a vase, from height y."""
    rnd = np.random.default_rng(seed)
    for i in range(n):
        a, out, L = i * 2.4 + rnd.uniform(-0.3, 0.3), rnd.uniform(0.35, 1.0) * spread, long * rnd.uniform(0.75, 1.1)
        c, s = math.cos(a), math.sin(a)
        pts = curve([(0.01 * c, y - 0.06, 0.01 * s), (0.02 * c, y, 0.02 * s), (out * L * 0.4 * c, y + L * 0.6, out * L * 0.4 * s), (out * L * c, y + L * (1 - 0.3 * out), out * L * s)], 4)
        k.sweep(pts, 0.0022, mat, sides=4, scale=np.linspace(1, 0.5, len(pts)))
        for j in range(3, len(pts)):
            for g in (-1, 1):
                b = a + g * rnd.uniform(0.7, 1.5)
                k.leaf(pts[j], (math.cos(b), rnd.uniform(0.1, 0.8), math.sin(b)), rnd.uniform(0.045, 0.08), leaves, 0.4, 0.46)


def pot(k, r=0.15, h=0.28, mat="ceramic_sand", feet=0.0):
    k.lathe([(0, feet), (r * 0.74, feet), (r * 0.8, feet + 0.01), (r, feet + h - 0.012), (r, feet + h), (r - 0.012, feet + h), (r - 0.016, feet + h - 0.035), (0, feet + h - 0.035)], mat, 30, hard=0.8)
    k.lathe([(r - 0.014, feet + h - 0.034), (r * 0.5, feet + h - 0.028), (0, feet + h - 0.022)], "soil", 16)


def fig(k, h=1.8, seed=4, mat="ceramic_sand"):
    """A fiddle-leaf fig: two or three stems, large leaves all along them."""
    pot(k, 0.17, 0.32, mat)
    rnd = np.random.default_rng(seed)
    for i in range(3):
        a = i * 2.1 + 0.4
        tall = h * (1.0, 0.82, 0.66)[i]
        pts = curve([(0.03 * math.cos(a), 0.28, 0.03 * math.sin(a)), (0.05 * math.cos(a), 0.28 + (tall - 0.28) * 0.5, 0.06 * math.sin(a)), (0.13 * math.cos(a), tall - 0.05, 0.13 * math.sin(a))], 9)
        k.sweep(pts, 0.0125, "twig", sides=7, scale=np.linspace(1, 0.42, len(pts)))
        for j in range(5, len(pts)):
            for q in range(2):
                b = j * 2.4 + q * 2.9 + rnd.uniform(-0.4, 0.4)
                up = 0.15 + 0.75 * (j / len(pts)) ** 3 + rnd.uniform(-0.15, 0.2)
                k.leaf(pts[j], (math.cos(b), up, math.sin(b)), rnd.uniform(0.17, 0.27), "leaf", 0.55, 0.5)
        k.leaf(pts[-1], (0.2, 1, 0.1), 0.15, "leaf_pale", 0.2, 0.4)


def olive(k, h=1.7, seed=6, mat="clay"):
    """A young olive tree in a clay pot: a clean stem, an airy head of small grey-green leaves."""
    pot(k, 0.19, 0.34, mat)
    rnd = np.random.default_rng(seed)
    fork = 0.3 + (h - 0.3) * 0.42
    k.sweep(curve([(0, 0.3, 0), (0.02, 0.3 + (fork - 0.3) * 0.5, -0.01), (0.0, fork, 0.01)], 5), 0.017, "twig", sides=8, scale=np.linspace(1, 0.7, 11))
    for i in range(9):
        a, r = i * 2.4 + rnd.uniform(-0.3, 0.3), rnd.uniform(0.16, 0.36)
        tip = np.array([r * math.cos(a), fork + (h - fork) * rnd.uniform(0.5, 1.0), r * math.sin(a)])
        pts = curve([(0, fork - 0.05, 0.01), tip * np.array([0.45, 0, 0.45]) + np.array([0, fork + (tip[1] - fork) * 0.55, 0]), tip], 4)
        k.sweep(pts, 0.007, "twig", sides=5, scale=np.linspace(1, 0.35, len(pts)))
        for j in range(3, len(pts)):
            for q in range(4):
                b, g = rnd.uniform(0, 6.3), rnd.uniform(0.06, 0.13)
                way = np.array([math.cos(b), rnd.uniform(-0.1, 0.8), math.sin(b)])
                end = pts[j] + unit(way) * g
                k.sweep([pts[j], end], 0.002, "twig", sides=3)
                for m in range(5):
                    c = rnd.uniform(0, 6.3)
                    k.leaf(pts[j] + (end - pts[j]) * (0.3 + 0.17 * m), way + 0.9 * np.array([math.cos(c), rnd.uniform(-0.2, 0.7), math.sin(c)]), rnd.uniform(0.04, 0.06), "leaf_pale", 0.2, 0.2, color="#7f8d6c" if m % 2 else "#62744f")


def monstera(k, seed=7, mat="ceramic_black", s=1.0):
    """A low, wide plant of large leaves on long stalks."""
    pot(k, 0.16 * s, 0.26 * s, mat)
    rnd = np.random.default_rng(seed)
    for i in range(13):
        a, r, y = i * 2.4 + rnd.uniform(-0.25, 0.25), rnd.uniform(0.14, 0.36) * s, rnd.uniform(0.45, 0.95) * s
        end = np.array([r * math.cos(a), y, r * math.sin(a)])
        k.sweep(curve([(0.02 * math.cos(a), 0.22 * s, 0.02 * math.sin(a)), (0.25 * end[0], 0.75 * y, 0.25 * end[2]), end], 4), 0.0045 * s, "leaf", sides=5)
        k.leaf(end, (math.cos(a), rnd.uniform(-0.15, 0.25), math.sin(a)), rnd.uniform(0.2, 0.3) * s, "leaf", 0.7, 0.52)


def snake_plant(k, h=0.7, seed=8, mat="ceramic_sand"):
    """A pot of stiff upright leaves."""
    pot(k, 0.11, 0.2, mat)
    rnd = np.random.default_rng(seed)
    for i in range(11):
        a, L = i * 2.4, h * rnd.uniform(0.55, 1.0)
        r = 0.02 + 0.045 * (i / 11)
        k.leaf((r * math.cos(a), 0.15, r * math.sin(a)), (0.16 * math.cos(a), 1.0, 0.16 * math.sin(a)), L, "leaf" if i % 3 else "leaf_pale", 0.04, 0.085)


def trailing_pot(k, drop=0.5, vines=8, seed=1, mat="ceramic", r=0.07, edge=None):
    """A small pot on a shelf with vines hanging over its edge. `edge`: how far before its middle the board it stands on ends: there
    they go over, and hang before it (`drop`: down from the board)."""
    pot(k, r, r * 1.5, mat)
    rnd = np.random.default_rng(seed)
    top = r * 1.5
    for i in range(vines):
        a, L = -math.pi / 2 + rnd.uniform(-1.5, 1.5), drop * rnd.uniform(0.45, 1.0)
        c, s = math.cos(a), math.sin(a)
        pts = [(0.3 * r * c, top, 0.3 * r * s), (1.15 * r * c, top + 0.02, 1.15 * r * s), (1.5 * r * c, top - 0.12, 1.5 * r * s), (1.45 * r * c + rnd.uniform(-0.03, 0.03), top - L, 1.5 * r * s)]
        if edge:
            x, z = 1.9 * r * c + rnd.uniform(-0.015, 0.015), -edge - rnd.uniform(0.008, 0.016)
            pts = [pts[0], (1.12 * r * c, top + 0.016, 1.12 * r * s), (1.45 * r * c, 0.45 * top, min(1.3 * r * s, -0.5 * edge)), (x, 0.012, z + 0.004), (x + rnd.uniform(-0.01, 0.01), -0.45 * L, z), (x + rnd.uniform(-0.025, 0.025), -L, z)]
        pts = curve(pts, 5 if not edge else 4)
        k.sweep(pts, 0.0014, "leaf", sides=3)
        for j in range(1, len(pts)):
            b = rnd.uniform(0, 6.3)
            z = math.sin(b) if not edge else -abs(math.sin(b))                 # before a board none grows back into it
            k.leaf(pts[j], (math.cos(b), 0.1, z), rnd.uniform(0.03, 0.05), "leaf_pale" if j % 3 else "leaf", 0.4, 0.62)
    for i in range(12):
        b = i * 2.4
        k.leaf((0.4 * r * math.cos(b), top - 0.01, 0.4 * r * math.sin(b)), (math.cos(b), 0.7, math.sin(b)), 0.05, "leaf_pale", 0.4, 0.62)


def herbs(k, seed=2, mat="terracotta", tone="leaf"):
    """A little pot of herbs."""
    pot(k, 0.055, 0.095, mat)
    rnd = np.random.default_rng(seed)
    for i in range(26):
        a, r, y = rnd.uniform(0, 6.3), 0.05 * math.sqrt(rnd.random()), 0.07 + rnd.uniform(0.02, 0.12)
        k.sweep([(0.35 * r * math.cos(a), 0.08, 0.35 * r * math.sin(a)), (r * math.cos(a), y, r * math.sin(a))], 0.0011, tone, sides=3)
        k.leaf((r * math.cos(a), y, r * math.sin(a)), (math.cos(a), rnd.uniform(0.2, 1.2), math.sin(a)), rnd.uniform(0.03, 0.05), tone, 0.35, 0.55)


def paper(k, w, h, z, mat="matt_white", color=None, x=0.0, y=0.0, n=4):
    """A flat sheet round (x, y), z before the wall, with corners enough within its frame: the light there is not the light in it."""
    k.sheet(lambda a, b: (x + w * (a - 0.5), y + h * (b - 0.5), z), n, n, mat, out=(x, y, z + 1.0), color=color)


def print_abstract(k, w=0.7, h=0.95, seed=1, frame="oak_light", tones=("#b5795a", "#2f3d46", "#c9b48f", "#7c8a78")):
    """A framed print: paper with a few cut shapes on it, one lying over the other."""
    f, t = 0.018, 0.026
    for x0, x1, y0, y1 in ((-w / 2, w / 2, -h / 2, -h / 2 + f), (-w / 2, w / 2, h / 2 - f, h / 2), (-w / 2, -w / 2 + f, -h / 2 + f, h / 2 - f), (w / 2 - f, w / 2, -h / 2 + f, h / 2 - f)):
        k.box(x0, x1, y0, y1, -t, 0, frame, r=0.0015)
    a, b = w / 2 - f, h / 2 - f
    paper(k, 2 * a, 2 * b, -0.012, color="#e9e4d9", n=5)
    rnd, z = np.random.default_rng(seed), -0.0122

    def shape(pts, tone):
        nonlocal z
        z -= 0.0005
        p = [(min(a * 0.86, max(-a * 0.86, x)), min(b * 0.86, max(-b * 0.86, y)), z) for x, y in pts]
        c = (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p), z)
        k.add([c, *p], [(0, 0, -1)] * (len(p) + 1), [(q[0], q[1]) for q in [c, *p]], [(0, i + 1, (i + 1) % len(p) + 1) for i in range(len(p))], "matt_sand", tone)
    arch = lambda x, y, r, tall: [(x + r * math.cos(q), y + r * math.sin(q)) for q in np.linspace(0, math.pi, 41)] + [(x - r, y - tall), (x + r, y - tall)]
    disc_ = lambda x, y, r: [(x + r * math.cos(q), y + r * math.sin(q)) for q in np.linspace(0, 2 * math.pi, 73)[:-1]]
    if seed % 3 == 0:
        shape(arch(-0.1 * a, 0.05 * b, 0.5 * a, 0.75 * b), tones[1])
        shape(arch(0.02 * a, -0.12 * b, 0.32 * a, 0.58 * b), tones[2])
        shape(disc_(0.45 * a, 0.52 * b, 0.2 * a), tones[0])
    elif seed % 3 == 1:
        shape(disc_(0.12 * a, 0.3 * b, 0.42 * a), tones[0])
        shape([(-0.8 * a, -0.2 * b), (-0.3 * a, 0.05 * b), (0.2 * a, -0.1 * b), (0.8 * a, 0.02 * b), (0.8 * a, -0.8 * b), (-0.8 * a, -0.8 * b)], tones[1])
        shape([(-0.8 * a, -0.5 * b), (-0.1 * a, -0.32 * b), (0.5 * a, -0.48 * b), (0.8 * a, -0.4 * b), (0.8 * a, -0.8 * b), (-0.8 * a, -0.8 * b)], tones[2])
    else:
        for i in range(5):
            y = b * (0.6 - 0.32 * i)
            shape([(-0.6 * a, y), (0.6 * a, y + 0.03 * b * math.sin(i)), (0.6 * a, y - 0.2 * b), (-0.6 * a, y - 0.2 * b + 0.02 * b)], tones[i % 4])


def round_mirror(k, r=0.3, light=True, w=0.8):
    """A round mirror on the wall in a thin black ring, light round its edge."""
    with k.at(0, 0, 0, tilt=-90):
        k.lathe([(0, 0.02), (r - 0.004, 0.02), (r - 0.004, 0.026), (0, 0.026)], "mirror", 44, hard=0.5)
        k.lathe([(r - 0.004, 0.0), (r + 0.004, 0.0), (r + 0.004, 0.03), (r - 0.004, 0.03)], "black_metal", 44, hard=0.5)
    if light:
        for x, y, way in ((0, r, (0, 1, -0.6)), (0, -r, (0, -1, -0.6))):
            k.lamp("strip", x, y, -0.03, way=way, long=r * 1.3, w=w)


def tall_mirror(k, w=0.6, h=1.8):
    """A tall mirror that leans on the wall in an oak frame."""
    with k.at(0, 0, -0.14, tilt=-4.5):
        f = 0.022
        for x0, x1, y0, y1 in ((-w / 2, w / 2, 0, f), (-w / 2, w / 2, h - f, h), (-w / 2, -w / 2 + f, f, h - f), (w / 2 - f, w / 2, f, h - f)):
            k.box(x0, x1, y0, y1, -0.02, 0.012, "oak_light")
        k.quad((-w / 2 + f, f, -0.008), (w - 2 * f, 0, 0), (0, h - 2 * f, 0), (0, 0, -1), "mirror")
        k.box(-w / 2 + f, w / 2 - f, f, h - f, -0.004, 0.008, "gap", r=0)


def screen(k, w=1.44, h=0.82):
    """A flat screen on the wall, dark."""
    k.box(-w / 2, w / 2, -h / 2, h / 2, -0.045, -0.02, "plastic_black", r=0.004)
    k.quad((-w / 2 + 0.006, -h / 2 + 0.01, -0.0453), (w - 0.012, 0, 0), (0, h - 0.016, 0), (0, 0, -1), "black_glass")
    k.box(-0.25, 0.25, -0.2, 0.2, -0.021, 0, "black_metal", r=0)


def desk_things(k, seed=1, w=0.3):
    """A screen, a keyboard, a mouse, a lamp, a mug and paper on a desk: from the middle of its top, its user at -z."""
    m = "black_metal"
    k.box(-0.12, 0.12, 0, 0.008, 0.06, 0.24, m, r=0.002)
    k.box(-0.025, 0.025, 0.005, 0.32, 0.17, 0.182, m, r=0.002)
    k.box(-0.31, 0.31, 0.12, 0.48, 0.135, 0.16, "plastic_black", r=0.004)
    k.quad((-0.303, 0.13, 0.1347), (0.606, 0, 0), (0, 0.343, 0), (0, 0, -1), "black_glass")
    k.box(-0.21, 0.21, 0.002, 0.014, -0.16, -0.045, "plastic_white", r=0.003)
    for i in range(4):
        for j in range(13):
            k.box(-0.203 + j * 0.0313, -0.203 + j * 0.0313 + 0.0275, 0.014, 0.0175, -0.152 + i * 0.0265, -0.152 + i * 0.0265 + 0.0235, "matt_white", r=0, skip="-y")
    with k.at(0.29, 0.0, -0.1):
        loft(k, [soft_ring(0.058 * a, 0.1 * a, 0.026 * a, 0, 0, 3, y) for a, y in ((0.96, 0.002), (1.0, 0.012), (0.86, 0.027), (0.4, 0.034))], "plastic_white")
    with k.at(-0.42, 0, 0.02, turn=12):
        books_flat(k, 2, 0.21, 0.15, seed=seed + 3)
    with k.at(0.44, 0, 0.12):
        mug(k)
    with k.at(-0.58 if seed % 2 else 0.6, 0, 0.17):
        k.lathe([(0, 0), (0.075, 0), (0.075, 0.012), (0, 0.016)], m, 22)
        bent(k, [(0, 0.01, 0), (0, 0.3, 0.05), (0.0, 0.42, 0.0), (0.0, 0.44, -0.1)], 0.005, m, 4, 6)
        with k.at(0, 0.425, -0.13, tilt=18):
            k.lathe([(0.055, -0.035), (0.05, 0.0), (0.03, 0.022), (0, 0.026)], m, 20, hard=1.2)
            k.lathe([(0, 0.02), (0.028, 0.017), (0.047, -0.002), (0.053, -0.035)], "gold_in", 20, hard=1.2)
            k.ball(0.014, "bulb_warm", 0, 0, 0, 8, 5)
        k.lamp("dome", 0, 0.41, -0.13, way=(0, -1, -0.2), w=w)


def mug(k, mat="ceramic_sand"):
    k.lathe([(0, 0), (0.034, 0), (0.038, 0.006), (0.04, 0.085), (0.036, 0.085), (0.034, 0.012), (0, 0.009)], mat, 20, hard=0.8)
    bent(k, [(0.036, 0.068, 0), (0.06, 0.066, 0), (0.063, 0.04, 0), (0.036, 0.02, 0)], 0.0045, mat, 4, 6)


# ---------------------------------------------------------------- for cooking
def tap(k, h=0.34, reach=0.21, mat="black_metal"):
    """A tall tap, its spout to -z, its lever at the right."""
    k.lathe([(0, 0), (0.026, 0), (0.026, 0.008), (0.018, 0.012), (0.018, 0.075), (0.0125, 0.08)], mat, 18, hard=0.9)
    r = reach / 2
    pts = [(0, 0.07, 0), (0, h - r, 0)] + [(0, h - r + r * math.sin(a), -r + r * math.cos(a)) for a in np.linspace(0.25, math.pi, 9)] + [(0, h - r - 0.07, -reach)]
    k.sweep(pts, 0.0115, mat, sides=12)
    k.lathe([(0.0135, 0), (0.0135, 0.04)], mat, 12, 0, -reach, h - r - 0.1)
    dowel(k, (0.012, 0.05, 0), (0.045, 0.052, 0), 0.0095, mat, 10)
    dowel(k, (0.043, 0.052, 0), (0.05, 0.13, -0.006), 0.0045, mat, 7)


def kettle(k, mat="graphite"):
    k.lathe([(0, 0), (0.08, 0), (0.08, 0.018), (0, 0.018)], "plastic_black", 26)
    k.lathe([(0, 0.02), (0.076, 0.02), (0.079, 0.05), (0.066, 0.15), (0.058, 0.185), (0.045, 0.195), (0, 0.2)], mat, 28, hard=0.8)
    k.ball(0.011, "oak_light", 0, 0.21, 0, 10, 6)
    bent(k, [(0.066, 0.165, 0), (0.12, 0.18, 0), (0.125, 0.1, 0), (0.078, 0.06, 0)], 0.0085, "oak_light", 5, 8)
    bent(k, [(-0.072, 0.07, 0), (-0.115, 0.11, 0), (-0.13, 0.17, 0)], 0.009, mat, 4, 9)


def coffee_maker(k, mat="steel"):
    """An espresso maker with its filter holder and drip tray."""
    k.box(-0.14, 0.14, 0, 0.36, 0.02, 0.2, mat, r=0.012)
    k.box(-0.14, 0.14, 0.24, 0.36, -0.14, 0.03, mat, r=0.012)
    k.box(-0.135, 0.135, 0, 0.045, -0.15, 0.03, "steel_dark", r=0.004)
    for i in range(9):
        k.box(-0.12 + i * 0.029, -0.112 + i * 0.029, 0.045, 0.049, -0.14, 0.01, "steel", r=0)
    k.lathe([(0.035, 0.2), (0.035, 0.24)], "chrome", 18, 0, -0.07)
    k.lathe([(0, 0.18), (0.028, 0.18), (0.034, 0.2), (0.034, 0.215), (0, 0.215)], "chrome", 18, 0, -0.07)
    dowel(k, (0, 0.2, -0.1), (0, 0.185, -0.21), 0.011, "plastic_black", 10, 0.014)
    for x in (-0.09, 0.0, 0.09):
        with k.at(x, 0.305, -0.14, tilt=-90):
            k.lathe([(0, 0), (0.016, 0), (0.016, 0.012), (0, 0.014)][::1], "plastic_black", 14)
    bent(k, [(0.115, 0.25, -0.1), (0.135, 0.22, -0.11), (0.13, 0.1, -0.13)], 0.0045, "chrome", 4, 7)
    with k.at(0.0, 0.049, -0.07):
        mug(k, "ceramic")


def boards_leaning(k):
    """Wooden boards leaning on the wall (z 0)."""
    with k.at(-0.05, 0, -0.075, tilt=-9):
        k.slab(round_rect(0.3, 0.018, 0.004, 2), 0, 0.42, "oak_smoked", r=0.002)
    with k.at(0.1, 0, -0.105, tilt=-11):
        k.slab(round_rect(0.22, 0.016, 0.004, 2), 0, 0.33, "oak_light", r=0.002)


def utensils(k, mat="ceramic_sand"):
    """A jar of wooden spoons and spatulas."""
    k.lathe([(0, 0), (0.052, 0), (0.056, 0.01), (0.056, 0.15), (0.051, 0.15), (0.05, 0.012), (0, 0.01)], mat, 22, hard=0.8)
    for i, (a, tip, m) in enumerate(((0.3, 9, "oak_light"), (1.7, 11, "oak_smoked"), (2.9, 8, "oak_light"), (4.0, 12, "plastic_black"), (5.2, 9, "steel"))):
        with k.at(0.018 * math.cos(a), 0.02, 0.018 * math.sin(a), turn=math.degrees(a), tilt=tip):
            dowel(k, (0, 0, 0), (0, 0.24, 0), 0.0052, m, 7)
            if i % 2 == 0:
                k.ball(0.026, m, 0, 0.265, 0, 12, 7, squash=1.35) if i != 4 else k.lathe([(0.004, 0.24), (0.026, 0.27), (0.03, 0.3), (0.02, 0.33), (0, 0.336)], m, 12, hard=2)
            else:
                k.box(-0.022, 0.022, 0.235, 0.32, -0.003, 0.003, m, r=0.002)


def jar(k, h=0.16, r=0.045, fill="#c8a06a", lid="oak_light"):
    """A glass storage jar with a wooden lid."""
    with k.into("things:glass"):
        k.lathe([(0, 0), (r, 0), (r, h - 0.01), (r * 0.92, h)], "glass", 20, hard=0.8)
    k.lathe([(0, 0.004), (r - 0.003, 0.004), (r - 0.003, h * 0.66), (0, h * 0.69)], "matt_sand", 18, color=fill)
    k.lathe([(0, h - 0.004), (r * 0.97, h - 0.004), (r * 0.97, h + 0.018), (0, h + 0.018)], lid, 20, hard=0.8)


def flask(k, h=0.29, color="#39431f", label=False, cap="black_metal"):
    """A bottle for oil or vinegar, without a label."""
    k.lathe([(0, 0), (0.031, 0), (0.033, 0.004), (0.033, h * 0.6), (0.026, h * 0.7), (0.0125, h * 0.8), (0.0125, h * 0.95)], "bottle", 16, color=color, hard=0.7)
    k.lathe([(0.0135, h * 0.94), (0.0135, h), (0, h)], cap, 12, hard=0.8)


def plates(k, n=6, r=0.13, mat="ceramic"):
    for i in range(n):
        y = i * 0.0085
        k.lathe([(0, y), (r * 0.6, y), (r * 0.97, y + 0.014), (r, y + 0.0165), (r * 0.97, y + 0.018), (r * 0.62, y + 0.006), (0, y + 0.005)], mat, 26, hard=0.7)


def pan_(k, r=0.13, h=0.09, mat="black_metal", lid=True):
    k.lathe([(0, 0), (r * 0.95, 0), (r, 0.008), (r, h), (r - 0.004, h), (r - 0.005, 0.008), (0, 0.006)], mat, 30, hard=0.7)
    if lid:
        k.lathe([(r + 0.002, h), (r + 0.002, h + 0.006), (r * 0.6, h + 0.02), (0, h + 0.026)], mat, 30, hard=0.7)
        k.lathe([(0, 0.02), (0.018, 0.02), (0.02, 0.042), (0, 0.045)], "oak_light", 14, y=h)
    for s in (-1, 1):
        bent(k, [(s * r, h - 0.02, -0.035), (s * (r + 0.035), h - 0.012, -0.025), (s * (r + 0.035), h - 0.012, 0.025), (s * r, h - 0.02, 0.035)], 0.006, mat, 4, 7)


# ---------------------------------------------------------------- for washing
def tub(k, w=0.68, l=1.65, h=0.56, mat="ceramic", clad=None):
    """A bath, its long way along z: a straight skirt, a soft rim, its hollow with a sloping back at +z. `clad`: what its skirt is made of."""
    ring = lambda a, b, r, y, z=0.0: soft_ring(a, b, r, 0, z, 5, y)
    loft(k, cut_rings([ring(w - 0.02, l - 0.02, 0.02, 0.0), ring(w - 0.02, l - 0.02, 0.02, h * 0.5), ring(w - 0.02, l - 0.02, 0.02, h - 0.03)], 0.25), clad or mat, ends=(False, False))
    loft(k, cut_rings([ring(w - 0.02, l - 0.02, 0.02, h - 0.032), ring(w, l, 0.03, h - 0.03), ring(w, l, 0.03, h - 0.007), ring(w - 0.014, l - 0.014, 0.025, h)], 0.25), mat, ends=(False, False))
    loft(k, cut_rings([ring(w - 0.014, l - 0.014, 0.025, h), ring(w - 0.1, l - 0.12, 0.09, h), ring(w - 0.118, l - 0.14, 0.09, h - 0.014), ring(w - 0.15, l - 0.24, 0.1, h * 0.6, -0.03), ring(w - 0.2, l - 0.4, 0.11, 0.17, -0.06),
                       ring(w - 0.27, l - 0.52, 0.1, 0.125, -0.07)], 0.2), mat, ends=(False, True), inside=True)
    with k.at(0, 0.126, -l / 2 + 0.34):
        k.lathe([(0.028, 0.0), (0.024, 0.006), (0, 0.006)], "black_metal", 20, hard=0.8)


def basin_bowl(k, r=0.19, h=0.115, mat="ceramic"):
    """A round basin that stands on its worktop."""
    k.lathe([(0, 0), (r * 0.62, 0), (r * 0.7, 0.006), (r * 0.93, h * 0.6), (r, h - 0.004), (r - 0.003, h), (r - 0.008, h - 0.003), (r * 0.88, h * 0.6), (r * 0.6, 0.026), (0.022, 0.02), (0.022, 0.012), (0, 0.012)], mat, 40, hard=0.8)
    k.lathe([(0.02, 0.0165), (0.018, 0.0185), (0, 0.019)], "gunmetal", 16)


def basin_tap(k, h=0.27, reach=0.15, mat="black_metal"):
    """A tall tap beside a basin that stands on its worktop."""
    k.lathe([(0, 0), (0.024, 0), (0.024, 0.006), (0.0155, 0.01), (0.0155, h), (0.013, h + 0.004), (0, h + 0.004)], mat, 18, hard=0.8)
    k.box(-0.0125, 0.0125, h - 0.05, h - 0.032, -reach, 0, mat, r=0.004)
    k.box(-0.0065, 0.0065, h + 0.004, h + 0.012, -0.055, 0.01, mat, r=0.003)


def wall_basin(k, w=0.4, d=0.22):
    """A small wash basin on the wall with its tap."""
    y = 0.8
    k.slab(round_rect(w, d, 0.03, 4, 0, -d / 2), y, y + 0.012, "ceramic", r=0)
    outer = [soft_ring(w * a, d * b, 0.03, 0, -d / 2, 4, yy) for a, b, yy in ((0.9, 0.86, y), (1, 1, y + 0.03), (1, 1, y + 0.115))]
    inner = [soft_ring(w - 0.024, d - 0.024, 0.024, 0, -d / 2, 4, y + 0.115), soft_ring(w - 0.03, d - 0.03, 0.024, 0, -d / 2, 4, y + 0.06), soft_ring(w * 0.7, d * 0.6, 0.03, 0, -d / 2, 4, y + 0.028)]
    loft(k, outer, "ceramic", ends=(True, False))
    loft(k, inner, "ceramic", ends=(False, True), inside=True)
    loft(k, [outer[-1], inner[0]], "ceramic", ends=(False, False))
    with k.at(0, y + 0.13, 0):
        dowel(k, (0, 0.05, 0), (0, 0.05, -0.006), 0.022, "black_metal", 18)
        dowel(k, (0, 0.05, 0), (0, 0.05, -0.12), 0.011, "black_metal", 12)
        dowel(k, (0, 0.05, -0.115), (0, 0.032, -0.115), 0.009, "black_metal", 10)
        dowel(k, (0.06, 0.05, 0), (0.06, 0.05, -0.035), 0.013, "black_metal", 12)


def wc_wall(k, plate="black_metal"):
    """A toilet hung on the wall, its flush plate over it."""
    z = lambda d: -d
    rows = ((0.1, 0.16, 0.2, 0.17), (0.17, 0.25, 0.34, 0.2), (0.28, 0.325, 0.46, 0.255), (0.36, 0.355, 0.515, 0.26), (0.395, 0.36, 0.52, 0.26))
    rings = []
    for y, w, d, c in rows:
        ring = []
        for a in np.linspace(0, 2 * math.pi, 49)[:-1]:
            x, q = math.cos(a), math.sin(a)
            front = q < 0
            ring.append((w / 2 * abs(x) ** 0.9 * math.copysign(1, x), y, z(d * 0.46) + (d * 0.54 if front else d * 0.46) * abs(q) ** (0.95 if front else 0.35) * math.copysign(1, q)))
        rings.append(ring)
    loft(k, rings, "ceramic")
    top = rings[-1]
    scale = lambda s, y, back=0.0: [(p[0] * s, y, z(0.24) + (p[2] - z(0.24)) * s - back) for p in top]
    loft(k, [scale(1.0, 0.397), scale(1.01, 0.403), scale(1.01, 0.417), scale(0.99, 0.425), scale(0.6, 0.428)], "plastic_white")
    k.box(-0.12, 0.12, 0.95, 1.11, -0.012, 0, plate, r=0.003)
    k.box(-0.0008, 0.0008, 0.96, 1.1, -0.0125, -0.011, "gap", r=0)


def paper_holder(k):
    with k.at(tilt=-90):
        k.lathe([(0, 0), (0.02, 0), (0.02, 0.008), (0, 0.008)], "black_metal", 14)
    dowel(k, (0, 0, 0), (0, 0, -0.05), 0.006, "black_metal", 7)
    dowel(k, (0, 0, -0.05), (0.13, 0, -0.05), 0.006, "black_metal", 7)
    with k.at(0.065, -0.04, -0.05, roll=90):
        k.lathe([(0.02, -0.048), (0.052, -0.048), (0.052, 0.048), (0.02, 0.048)], "linen_white2", 20, hard=0.6)


def towel_radiator(k, w=0.5, h=1.2, y=0.55, mat="black_metal", cloth="towel"):
    """A ladder of flat black bars on the wall, a towel over one of them; over a narrow one it hangs folded lengthwise."""
    for s in (-1, 1):
        k.box(s * (w / 2 - 0.015) - 0.015, s * (w / 2 - 0.015) + 0.015, y, y + h, -0.075, -0.045, mat, r=0.003)
        for yy in (y + 0.1, y + h - 0.1):
            dowel(k, (s * (w / 2 - 0.015), yy, -0.05), (s * (w / 2 - 0.015), yy, 0), 0.009, mat, 8)
    n = 11
    for i in range(n):
        yy = y + 0.05 + (h - 0.1) * i / (n - 1) + (0.0 if i < 6 else 0.03)
        k.box(-w / 2 + 0.03, w / 2 - 0.03, yy - 0.012, yy + 0.012, -0.068, -0.052, mat, r=0.002)
    if w > 0.44:
        with k.at(0.02, y + h * 0.78, -0.06):
            towel(k, 0.38, 0.55, cloth)
    else:
        with k.at(0.004, y + h * 0.78, -0.06):
            towel(k, w - 0.075, 0.5, cloth, seed=5, thick=0.019)


def rain_shower(k, h=2.12, reach=0.36, mat="black_metal"):
    """A rain shower on the wall: mixer, riser, a wide flat head, a hand shower on its hose."""
    k.box(-0.14, 0.14, 1.08, 1.125, -0.05, -0.005, mat, r=0.006)
    for s in (-1, 1):
        with k.at(s * 0.155, 1.1025, -0.028, roll=90 * s):
            k.lathe([(0, -0.03), (0.021, -0.03), (0.021, 0.018), (0, 0.02)], mat, 16)
        dowel(k, (s * 0.075, 1.1, -0.02), (s * 0.075, 1.1, 0), 0.013, mat, 10)
    bent(k, [(0, 1.12, -0.028), (0, 1.8, -0.028), (0, h - 0.02, -0.03), (0, h + 0.02, -0.07), (0, h + 0.02, -reach)], 0.0105, mat, 5, 10)
    k.lathe([(0, h - 0.004), (0.13, h - 0.004), (0.133, h), (0.13, h + 0.006), (0.02, h + 0.012), (0, h + 0.02)], mat, 32, 0, -reach, hard=0.8)
    dowel(k, (0, 1.72, -0.028), (0, 1.72, 0), 0.009, mat, 8)
    with k.at(0.05, 1.5, -0.065, tilt=20):
        dowel(k, (0, -0.1, 0), (0, 0.06, 0), 0.0105, mat, 10)
        k.lathe([(0, -0.008), (0.042, -0.008), (0.045, 0.0), (0.02, 0.014), (0, 0.016)], mat, 20, 0, -0.012, 0.075)
    bent(k, [(0.05, 1.41, -0.03), (0.075, 1.2, -0.045), (0.09, 0.85, -0.05), (0.03, 0.75, -0.05), (0.0, 0.95, -0.04), (0.0, 1.08, -0.03)], 0.006, "gunmetal", 6, 7)


def glass_screen(k, w, h=2.05, mat="black_metal"):
    """A fixed sheet of glass along x from 0 to w, thin black profiles along the wall (x 0), the floor and its head."""
    k.box(0, 0.018, 0, h, -0.011, 0.011, mat, r=0.001)
    k.box(0.018, w, 0, 0.014, -0.011, 0.011, mat, r=0.001)
    k.box(0.018, w, h - 0.014, h, -0.011, 0.011, mat, r=0.001)
    with k.into("things:glass"):
        k.box(0.018, w, 0.014, h - 0.014, -0.004, 0.004, "glass", r=0)


def soap(k, color="#5a4a36", h=0.17):
    """A pump bottle for soap."""
    k.lathe([(0, 0), (0.032, 0), (0.034, 0.004), (0.034, h * 0.62), (0.026, h * 0.7), (0.012, h * 0.74), (0.012, h * 0.82), (0, h * 0.82)], "plastic_black", 18, color=color, hard=0.8)
    dowel(k, (0, h * 0.8, 0), (0, h, 0), 0.0035, "black_metal", 6)
    k.box(-0.007, 0.007, h - 0.006, h + 0.004, -0.04, 0.008, "black_metal", r=0.002)


def folded(k, n=4, w=0.32, d=0.26, mats=("towel", "towel_grey"), t=0.045, seed=1):
    """A pile of folded towels or jumpers."""
    rnd = np.random.default_rng(seed)
    y = 0.0
    for i in range(n):
        h = t * rnd.uniform(0.85, 1.15)
        dx, dz = rnd.uniform(-0.008, 0.008, 2)
        k.cushion(-w / 2 + dx, w / 2 + dx, y, y + h, -d / 2 + dz, d / 2 + dz, mats[i % len(mats)], r=0.019, mid=2, puff=0.004)
        y += h - 0.004


# ---------------------------------------------------------------- coats, storage, washing
def coat(k, mat="wool_grey", color=None, long=0.95, seed=1):
    """A coat hung by its loop (at the origin, the wall at z 0): sloping shoulders, folds that open towards the hem, one front
    laid over the other with its buttons, a collar turned down over two lapels, a flap on each pocket, limp sleeves."""
    f = ripple(seed, 0.5, 1.6)
    rnd = np.random.default_rng(seed)
    ph = rnd.uniform(0, 2 * math.pi, 3)
    edge = -math.pi / 2 - 0.16                                         # where its front closes, just off the middle

    def at(a, t, out=0.0):
        """Its cloth at angle `a` (its front at -90 degrees), a share `t` down from its collar; `out`: so far off it."""
        w = float(np.interp(t, (0, 0.04, 0.1, 0.17, 0.3, 0.65, 1), (0.05, 0.078, 0.132, 0.168, 0.186, 0.196, 0.215)))
        d = float(np.interp(t, (0, 0.04, 0.12, 0.3, 0.7, 1), (0.034, 0.045, 0.054, 0.062, 0.07, 0.082)))
        deep = 0.015 + 0.19 * t ** 1.2
        fold = deep * (0.55 * math.sin(7 * a + ph[0] + 0.7 * math.sin(3 * t)) + 0.35 * math.sin(11 * a + ph[1] - t) + 0.35 * f(2.2 * a, 1.4 * t))
        past = (a - edge) % (2 * math.pi)
        lap = 0.0085 * max(0.0, 1 - past / 1.3) * smooth(0.0, 0.06, t)  # the front that lies on top: a step at its edge, none further round
        c, s = math.cos(a), math.sin(a)
        q = 1 + fold * (0.4 + 0.6 * smooth(0.5, -0.4, s) if s > -0.4 else 1.0)
        n = unit(np.array([c / w, s / d]))
        return np.array([w * c * q + n[0] * (lap + out), -0.02 - long * t + 0.012 * t * f(1.5 * a, 3), min(-0.004, -d - 0.006 + d * s * q + n[1] * (lap + out))])
    around = np.sort(np.concatenate([np.linspace(0, 2 * math.pi, 45)[:-1], [(edge + e) % (2 * math.pi) for e in (-0.004, 0.004)]]))
    loft(k, [[at(a, t) for a in around] for t in (0, 0.03, 0.07, 0.12, 0.17, 0.25, 0.36, 0.48, 0.6, 0.72, 0.84, 0.93, 1)], mat, color)
    # Two lapels, each from the collar to where the front closes, a notch under the collar's point.
    inside = (0, -0.3, -0.05)
    for s in (-1, 1):
        wide = lambda v: float(np.interp(v, (0, 0.1, 0.22, 0.3, 0.6, 1), (0.42, 0.4, 0.38, 0.36, 0.2, 0.02)))
        k.sheet(lambda u, v, s=s: at(edge + s * (0.02 + wide(v) * u), 0.045 + 0.26 * v - 0.012 * u * (1 - v), 0.003 + 0.007 * math.sin(math.pi * min(1.0, 0.75 * u + 0.05)) * (1 - 0.6 * v)), 5, 10, mat, out=inside, color=color)
    # Its collar: a band round the neck, folded outwards and down, longest at its two points.
    def band(u, v):
        a = edge + 0.16 + (2 * math.pi - 0.32) * u
        point = abs(2 * u - 1) ** 6
        return at(a, 0.004 + v * (0.052 + 0.028 * point), 0.008 + 0.016 * math.sin(math.pi * min(1.0, 0.18 + 0.7 * v))) + np.array([0, 0.03 * (1 - v) ** 2, 0])
    k.sheet(band, 26, 5, mat, out=inside, color=color)
    for t in (0.36, 0.48, 0.6):                                        # its buttons, on the front that lies on top
        with k.at(*at(edge + 0.13, t, 0.001), tilt=-90):
            k.lathe([(0, 0), (0.0105, 0), (0.0105, 0.003), (0.008, 0.0042), (0, 0.0036)], "plastic_black", 12)
    for s in (-1, 1):
        k.sheet(lambda u, v, s=s: at(-math.pi / 2 + s * (0.5 + 0.55 * u), 0.565 + 0.05 * v - 0.02 * u, 0.003 + 0.006 * math.sin(math.pi * (0.1 + 0.6 * v))), 6, 3, mat, out=inside, color=color)
        # A sleeve: set into the shoulder at a seam, from there limp down its side, creased at the elbow, its cuff turned a little in.
        rings = []
        for q in (0, 0.02, 0.05, 0.09, 0.13, 0.17, 0.21, 0.26, 0.31, 0.36, *np.linspace(0.36, 1, 9)[1:]):
            x = s * float(np.interp(q, (0, 0.12, 0.3, 0.6, 1), (0.13, 0.17, 0.2, 0.212, 0.196)))
            z = -float(np.interp(q, (0, 0.2, 0.6, 1), (0.064, 0.076, 0.1, 0.112)))
            r = float(np.interp(q, (0, 0.1, 0.35, 0.92, 0.94, 1), (0.05, 0.053, 0.054, 0.043, 0.046, 0.045)))
            crease = 0.13 * math.exp(-((q - 0.5) / 0.2) ** 2)
            off, limp = float(np.interp(q, (0, 0.02, 0.05, 0.3), (-0.014, 0.005, 0.011, 0.02))), smooth(0.02, 0.33, q)
            ring = []
            for p in np.linspace(0, 2 * math.pi, 19)[:-1] * s:                    # 0: its upper side, which becomes its outer one
                e = p if s > 0 else math.pi - p
                hung = np.array([x + r * 0.86 * math.cos(e) * (1 + crease * math.sin(26 * q + 2 * e + ph[2])), -0.108 - 0.567 * q - 0.02 * math.cos(p) * (1 - q), z + r * math.sin(e) * (1 + crease * math.cos(23 * q + e + ph[1]))])
                sewn = at((0 if s > 0 else math.pi) + s * 0.82 * math.sin(p), 0.212 - 0.108 * math.cos(p), off)
                ring.append(tuple(sewn * (1 - limp) + hung * limp))
            rings.append(ring)
        loft(k, rings, mat, color)


def coat_hooks(k, w=1.7, n=5):
    """An oak rail with black hooks at 1.72 m over the floor, coats and a scarf on it."""
    y = 1.72
    k.box(-w / 2, w / 2, y - 0.05, y + 0.05, -0.02, 0, "oak_light", r=0.003)
    xs = [-w / 2 + w * (i + 0.5) / n for i in range(n)]
    for x in xs:
        dowel(k, (x, y, -0.02), (x, y, -0.075), 0.008, "black_metal", 9)
        with k.at(x, y, -0.075, tilt=-90):
            k.lathe([(0, 0), (0.014, 0), (0.014, 0.008), (0, 0.009)], "black_metal", 14)
    # One hook left free between two coats: they are wider than the hooks stand apart.
    for i, m, c, long in ((0, "wool_grey", "#565a60", 0.98), (2, "linen_natural", "#8a7a5c", 0.8), (4, "wool_grey", "#39424f", 1.02)) if n == 5 else ():
        with k.at(xs[i], y + 0.012, -0.022):
            coat(k, m, c, long, seed=i + 2)
    if n == 5:
        with k.at(xs[1], y + 0.015, -0.07):
            f = ripple(8, 0.1, 0.4)

            def scarf(a, b):
                t = b * 1.3 - 0.58                                             # along it, 0 where it lies over the hook
                out = min(1.0, abs(t) / 0.3)
                return (a - 0.5) * (0.035 + 0.06 * out) + 0.034 * math.tanh(t / 0.07) + 0.008 * f(a, t * 2) * out, 0.012 - math.sqrt(t * t + 0.0004) + 0.02 - 0.012 * abs(a - 0.5) * (1 - out), \
                    -0.012 - 0.016 * math.tanh(t / 0.05) - 0.012 * math.sin(a * 6 + b) * out
            k.sheet(scarf, 6, 26, "knit_rust", both=True)


def basket(k, w=0.36, d=0.26, h=0.2, mat="wicker", fill=None):
    """A woven basket with two grips, washing in it if `fill`."""
    rings = [soft_ring(w * a, d * a, 0.05, 0, 0, 4, y) for a, y in ((0.88, 0.0), (0.95, h * 0.4), (1.0, h))]
    loft(k, rings, mat, ends=(True, False))
    loft(k, [[(x * 0.94, max(y, 0.006), z * 0.92) for x, y, z in r] for r in rings[::-1]], mat, ends=(False, True), inside=True)
    k.sweep([(x, h, z) for x, _, z in rings[-1]], 0.009, mat, sides=7, closed=True)
    for s in (-1, 1):
        bent(k, [(s * w / 2, h, -0.05), (s * (w / 2 + 0.02), h + 0.035, -0.03), (s * (w / 2 + 0.02), h + 0.035, 0.03), (s * w / 2, h, 0.05)], 0.007, mat, 4, 7)
    if fill:
        f = ripple(5, 0.09, 0.3)
        for i, m in enumerate(fill):
            c, s, q = math.cos(math.radians(50 * i)), math.sin(math.radians(50 * i)), i * 2.4

            def heap(a, b, i=i, c=c, s=s, q=q):
                x, z, e, g = (a - 0.5) * w * 0.8, (b - 0.5) * d * 0.85, (2 * a - 1) ** 4, (2 * b - 1) ** 4
                y = h * (0.8 + 0.06 * i) + 0.05 * (1 - e) * (1 - g) + 0.03 * f(a * w + i, b * d) - 0.03 * (e + g)
                x, z = 0.05 * w * math.cos(q) + c * x - s * z, 0.05 * d * math.sin(q) + s * x + c * z
                over = max(1.0, ((x / (0.43 * w)) ** 4 + (z / (0.42 * d)) ** 4) ** 0.25)          # against the basket's side it goes down
                return x / over, y - 0.3 * min(w, d) * (over - 1), z / over
            k.sheet(heap, 14, 12, m, out=(0, -5, 0))


def washing_machine(k, dryer=False, h=0.85, w=0.6, d=0.6):
    """A washing machine against the wall: a round door, a dial, a drawer."""
    k.box(-w / 2 + 0.002, w / 2 - 0.002, 0.012, h, -d, -0.01, "matt_white", r=0.006)
    for x in (-w / 2 + 0.06, w / 2 - 0.06):
        for z in (-d + 0.06, -0.07):
            k.lathe([(0, 0), (0.022, 0), (0.022, 0.008), (0.014, 0.0125), (0, 0.0125)], "plastic_black", 14, x, z, hard=0.7)      # its feet
    z = -d
    k.box(-w / 2 + 0.004, w / 2 - 0.004, h - 0.125, h - 0.122, z - 0.0006, z + 0.002, "gap", r=0)
    if not dryer:
        k.box(-w / 2 + 0.02, -w / 2 + 0.2, h - 0.108, h - 0.02, z - 0.003, z + 0.004, "matt_white", r=0.002)
    with k.at(0.03, h - 0.064, z, tilt=-90):
        k.lathe([(0, 0), (0.03, 0), (0.028, 0.02), (0, 0.022)], "plastic_white", 22, hard=0.8)
    k.quad((0.1, h - 0.095, z - 0.0008), (0.16, 0, 0), (0, 0.06, 0), (0, 0, -1), "black_glass")
    with k.at(0, 0.4, z, tilt=-90):
        k.lathe([(0.145, -0.002), (0.21, 0.0), (0.215, 0.012), (0.2, 0.026), (0.16, 0.03), (0.148, 0.022), (0.145, 0.008)], "plastic_black" if dryer else "chrome", 44, hard=0.7)
        k.lathe([(0, 0.004), (0.06, 0.008), (0.12, 0.012), (0.15, 0.016)][::-1], "black_glass", 36, hard=1.5)


def drying_rack(k):
    """A folding rack with washing on it."""
    m = "steel"
    for z in (-0.28, 0.28):
        for s in (-1, 1):
            dowel(k, (-0.62 * s, 0.0, z), (0.52 * s, 0.92, z), 0.0075, m, 6)
    for z in (-0.3, 0.3):
        dowel(k, (-0.525, 0.92, z), (0.525, 0.92, z), 0.0065, m, 6)
        for s in (-1, 1):
            dowel(k, (-0.62 * s, 0.006, -abs(z)), (-0.62 * s, 0.006, abs(z)), 0.0065, m, 6) if z > 0 else None
    for i in range(9):
        dowel(k, (-0.52 + i * 0.13, 0.92, -0.3), (-0.52 + i * 0.13, 0.92, 0.3), 0.004, m, 5)
    for x, w, h, mm, s in ((-0.39, 0.42, 0.5, "towel", 3), (-0.13, 0.36, 0.36, "linen_sage", 4), (0.13, 0.44, 0.6, "linen_white2", 5), (0.39, 0.4, 0.44, "towel_grey", 6)):
        with k.at(x, 0.922, 0.0, turn=90):
            towel(k, w, h, mm, seed=s)


def crate(k, w=0.4, d=0.3, h=0.24, mat="oak_light", color=None):
    """A slatted wooden box."""
    t = 0.012
    for s in (-1, 1):
        for i in range(3):
            y = 0.012 + i * (h - 0.012) / 3
            k.box(-w / 2, w / 2, y, y + (h - 0.012) / 3 - 0.012, s * (d / 2) - t / 2, s * (d / 2) + t / 2, mat, r=0.002, color=color)
            k.box(s * (w / 2 - t / 2) - t / 2, s * (w / 2 - t / 2) + t / 2, y, y + (h - 0.012) / 3 - 0.012, -d / 2 + t / 2, d / 2 - t / 2, mat, r=0.002, color=color)
        for q in (-1, 1):                                                    # nailed to a post in each corner
            x, z = s * (w / 2 - t), q * (d / 2 - t / 2)
            k.box(min(x, x - s * 0.018), max(x, x - s * 0.018), 0.012, h - 0.008, min(z, z - q * 0.018), max(z, z - q * 0.018), mat, r=0, grain="y", color=color)
    k.box(-w / 2 + 0.006, w / 2 - 0.006, 0, 0.012, -d / 2 + 0.006, d / 2 - 0.006, mat, r=0.001, color=color)


def carton(k, w=0.4, d=0.3, h=0.26, color="#b58d5e"):
    """A cardboard box, taped shut."""
    k.box(-w / 2, w / 2, 0, h, -d / 2, d / 2, "matt_sand", r=0.002, color=color)
    k.box(-w / 2 - 0.0008, w / 2 + 0.0008, h - 0.05, h + 0.0008, -0.025, 0.025, "matt_sand", r=0, color="#a37a49")


def shelving(k, w=0.9, h=1.9, d=0.28, levels=5, mat="oak_light", seed=1, full=0.75, metal=True):
    """An open shelf against the wall, with books and things in it."""
    m = "black_metal" if metal else mat
    s_ = 0.012 if metal else 0.018
    for s in (-1, 1):
        if metal:
            for z in (-d + 0.012, -0.012):
                k.box(s * (w / 2 - s_) - s_, s * (w / 2 - s_) + s_, 0, h, z - s_, z + s_, m, r=0.002)
        else:
            k.box(s * (w / 2 - s_ / 2) - s_ / 2, s * (w / 2 - s_ / 2) + s_ / 2, 0, h, -d, 0, mat, grain="y")
    rnd = np.random.default_rng(seed)
    step = (h - 0.06) / (levels - 1)
    a, b = -w / 2 + 2 * s_ + 0.004, w / 2 - 2 * s_ - 0.004
    for i in range(levels):
        y = 0.05 + step * i - (0.0 if i < levels - 1 else 0.02)
        k.box(-w / 2 + (0 if metal else s_), w / 2 - (0 if metal else s_), y - 0.022, y, -d, 0, mat)
        shelf_fill(k, a, b, y, -0.02, d - 0.05, step - 0.06 if i < levels - 1 else 0.4, int(rnd.integers(1000)), full)


def shelf_fill(k, x0, x1, y, z, deep, room, seed, full=0.75):
    """Books and things along a shelf from x0 to x1: rows of books, a pile, a pot, a bowl, a box, some of it empty."""
    rnd = np.random.default_rng(seed)
    x = x0
    kinds = ["row", "row", "pile", "vase", "plant", "box", "bowl", "row"]
    while x < x1 - 0.12:
        what = kinds[int(rnd.integers(len(kinds)))]
        left = x1 - x
        if rnd.random() > full:
            x += rnd.uniform(0.06, 0.16)
            continue
        if what == "row":
            w = min(left, rnd.uniform(0.16, 0.42))
            with k.at(x, y, z):
                books_row(k, w, min(0.25, room - 0.02), min(0.18, deep), seed=int(rnd.integers(999)))
            x += w + 0.02
        elif what == "pile" and left > 0.26:
            with k.at(x + 0.13, y, z - deep / 2):
                books_flat(k, int(rnd.integers(2, 5)), 0.23, min(0.17, deep), seed=int(rnd.integers(999)))
            x += 0.29
        elif what == "vase":
            h = min(room - 0.04, rnd.uniform(0.14, 0.26))
            with k.at(x + 0.09, y, z - deep / 2):
                vase(k, h, ("ceramic_sand", "ceramic_black", "ceramic", "clay")[int(rnd.integers(4))], int(rnd.integers(3)))
            x += 0.2
        elif what == "plant" and room > 0.2:
            with k.at(x + 0.09, y, z - deep / 2):
                trailing_pot(k, min(0.42, room, max(0.04, y - 0.03)), 6, seed=int(rnd.integers(999)), mat=("ceramic", "ceramic_black", "clay")[int(rnd.integers(3))], edge=deep / 2 + 0.03)
            x += 0.2
        elif what == "box" and left > 0.3 and room > 0.2:
            with k.at(x + 0.15, y, z - deep / 2):
                basket(k, 0.27, min(0.2, deep), min(0.17, room - 0.04))
            x += 0.33
        elif what == "bowl" and left > 0.2:
            with k.at(x + 0.1, y, z - deep / 2):
                bowl(k, 0.085, 0.06, ("ceramic_sand", "ceramic_black", "ceramic")[int(rnd.integers(3))])
            x += 0.22
        else:
            x += 0.05


RAIL = 0.0125                                                      # a clothes rail's radius (tools/cloth_hang.py has the same)
_clothes = {}


def clothes(kind, size):
    """A garment of tools/clothes.npz, as tools/cloth_hang.py let it hang from a hanger: from the rail's middle, its width along
    x, its front to -z."""
    if not _clothes:
        with np.load(Path(__file__).resolve().parent / "clothes.npz") as f:
            _clothes.update({k: f[k] for k in f.files})
    return {k: _clothes[f"{kind}.{size}.{k}"] for k in "PNTFM"}


def _hook(k, foot):
    """A hanger's hook over the rail, down to `foot`."""
    r = RAIL + 0.0017
    k.sweep([(r * math.cos(a), r * math.sin(a), 0) for a in np.linspace(3.75, -0.62, 12)] + [(0.0062, -0.0225, 0), (0.0008, -0.035, 0), (0, -0.05, 0), (0, foot, 0)], 0.0017, "steel", sides=6)


def hanger(k, x, turn=0.0, y=0.0, half=0.212, mat="oak_light", bar=True, shown=1.0):
    """A wooden hanger over a rail along x: its hook, its two arms (as far as they are `shown`: the rest is in a garment) and, with
    `bar`, the rod between them."""
    with k.at(x, y, 0, turn=90 + turn):
        _hook(k, -0.078)
        arms = [(s * half * t, -0.082 + 0.012 - 0.2 * half * t - 0.55 * (half * t) ** 2 - 0.016 * max(0.0, (t - 0.86) / 0.14) ** 2, -0.012 * t * t) for s, t in [(-1, v) for v in np.linspace(shown, 0, 8 if shown == 1 else 4)] + [(1, v) for v in np.linspace(0, shown, 8 if shown == 1 else 4)[1:]]]
        k.sweep(arms, (0.0055, 0.0062), mat, sides=8)
        if bar:
            a, b = np.array(arms[1]), np.array(arms[-2])
            dowel(k, a - (0, 0.004, 0), a - (-0.012, 0.032, 0), 0.0016, "steel", 6)
            dowel(k, b - (0, 0.004, 0), b - (0.012, 0.032, 0), 0.0016, "steel", 6)
            dowel(k, a - (-0.012, 0.032, 0), b - (0.012, 0.032, 0), 0.0042, mat, 8)


def clip_hanger(k, x, turn=0.0, y=0.0, half=0.165):
    """A steel hanger with two clips, for trousers and skirts."""
    with k.at(x, y, 0, turn=90 + turn):
        _hook(k, -0.088)
        dowel(k, (-half - 0.03, -0.09, 0), (half + 0.03, -0.09, 0), 0.0032, "steel", 8)
        for s in (-1, 1):
            k.box(s * half - 0.013, s * half + 0.013, -0.13, -0.088, -0.0075, 0.0075, "plastic_black", r=0.002)


def garment(k, x, kind, mat, color, turn=0.0, y=0.0, size="fine", button=None, bar=False):
    """One thing on its hanger, over a rail along x (y, z 0): `kind` as tools/cloth_hang.py CLOTHES, its front to where x grows less;
    `turn`: how far it is turned on the rail."""
    g = clothes(kind, size)
    if kind == "trousers":
        clip_hanger(k, x, turn, y)
    else:
        half, neck = dict(shirt=(0.212, 0.074), blouse=(0.198, 0.078), tee=(0.206, 0.085), child=(0.14, 0.068), jumper=(0.212, 0.092), dress=(0.185, 0.095)).get(kind, (0.222, 0.084))
        hanger(k, x, turn, y, half, bar=bar, shown=(neck + 0.008) / half)
    with k.at(x, y, 0, turn=90 + turn):
        _sewn(k, g, mat, color, button or ("#2b2723" if "wool" in mat else "#d9d4c8"))


def _sewn(k, g, mat, color, button):
    """A garment's faces: its cloth and its buttons."""
    for what in np.unique(g["M"]):
        F = g["F"][g["M"] == what].astype(int)
        used, at = np.unique(F, return_inverse=True)
        k.add(g["P"][used], g["N"][used] / 127.0, g["T"][used], at.reshape(-1, 3), "plastic_white" if what else mat, button if what else color)


def on_a_hook(k, kind, mat, color=None, size="fine", button="#2b2723"):
    """One thing hung by the loop in its neck (coat, work, child, robe: tools/cloth_hang.py), its hook at the origin where that comes
    out of the wall (z 0), its front to the room."""
    _sewn(k, clothes(kind + "_hook", size), mat, color, button)
    k.sweep([(-0.011, -0.02, -0.0185), (-0.008, 0.004, -0.0205), (0, 0.0085, -0.021), (0.008, 0.004, -0.0205), (0.011, -0.02, -0.0185)], 0.0018, "linen_black", sides=5)


@functools.lru_cache(None)
def _room_on_rail(kind, size, turn):
    """How far a garment reaches along its rail, to both sides of its hook, in every 2 cm of its width and its height."""
    g = clothes(kind, size)
    P, F = g["P"], g["F"].astype(int)
    a, b = (np.array(q) for q in zip(*[(i / 7, j / 7) for i in range(8) for j in range(8 - i)]))
    P = (P[F[:, 0]][:, None] * (1 - a - b)[None, :, None] + P[F[:, 1]][:, None] * a[None, :, None] + P[F[:, 2]][:, None] * b[None, :, None]).reshape(-1, 3)
    t = math.radians(90 + turn)                                            # as Kit.at turns it
    along, across = P[:, 0] * math.cos(t) - P[:, 2] * math.sin(t), P[:, 0] * math.sin(t) + P[:, 2] * math.cos(t)
    lo, hi = np.full((40, 80), 9.0), np.full((40, 80), -9.0)
    at = (np.clip((across / 0.02 + 20).astype(int), 0, 39), np.clip((-P[:, 1] / 0.02).astype(int), 0, 79))
    np.minimum.at(lo, at, along)
    np.maximum.at(hi, at, along)
    return lo, hi


def side_by_side(things, size="far"):
    """How far apart two hooks have to be on a rail for (kind, turn) and the next one just to touch."""
    (a, s), (b, t) = things
    return max(0.03, float((_room_on_rail(a, size, round(s, 1))[1] - _room_on_rail(b, size, round(t, 1))[0]).max()))


def rail_of_clothes(k, w=1.0, seed=1, long=0.95):
    """Clothes on hangers under a rail along x, sorted as people sort them: what is light, what is warm, trousers, what is long
    (`long` under one: a rail too low for dresses and coats). Each hangs a little turned and where it just touches the one beside
    it, or a little off it."""
    rnd = np.random.default_rng(seed)
    dowel(k, (-w / 2, 0, 0), (w / 2, 0, 0), RAIL, "black_metal", 10)
    sorts = [(("shirt", "blouse", "tee"), 0.36, "linen_natural", ("#e9e6df", "#c5d0da", "#f0ede6", "#8d9dac", "#dcdfe0", "#b4beb0")),
             (("jumper",), 0.56, "knit_cream", ("#b7a68f", "#6f7468", "#dcd4c6", "#4c525b")),
             (("jacket",), 0.7, "wool_grey", ("#3a424d", "#5a5750", "#2b2f36")),
             (("trousers",), 0.84, "linen_natural", ("#3a4657", "#8f856f", "#33353a", "#5d6470")),
             (("dress", "coat"), 1.0, "linen_natural", ("#7d8b84", "#303a49", "#a98e80", "#cfc6b8"))]
    if long < 0.95:
        sorts = [s if s[1] < 0.8 else (("trousers", "tee"), 1.0, *s[2:]) for s in sorts[:4]]
    x, was, tone = -w / 2 + 0.07, None, None
    while True:
        kinds, _, mat, tones = next(s for s in sorts if (x + w / 2) / w <= s[1])
        kind, turn = kinds[int(rnd.integers(len(kinds)))], round(float(rnd.uniform(-5, 5)), 1)
        x += side_by_side((was, (kind, turn))) + rnd.choice((0.0, 0.004, 0.02)) if was else 0.0
        if x > w / 2 - 0.07:
            break
        tone = [t for t in tones if t != tone][int(rnd.integers(len(tones) - (tone in tones)))]
        garment(k, x, kind, "wool_grey" if kind == "coat" else mat, tone, turn, size="far")
        was = kind, turn


# ---------------------------------------------------------------- doors, windows
def flush_door(k, w=0.94, h=2.1, mat="door_white", side=1, turn=False):
    """An inside door's leaf from its hinge (x 0) to its latch (x w), about z 0: smooth, a black lever on a round rose at each side.
    Its foot goes down to the floor: a slit under it was a row of dots from a few steps off."""
    z = 0.02
    k.box(0.003, w - 0.003, -0.003, h - 0.003, -z, z, mat, r=0.0025, grain="y")
    y, x = 1.03, w - 0.062
    for s in (-1, 1):
        with k.at(x, y, s * z, tilt=90 * s):
            k.lathe([(0, 0), (0.0255, 0), (0.0255, 0.007), (0.02, 0.009), (0, 0.009)], "black_metal", 24, hard=0.8)
        with k.at(x, y - 0.085, s * z, tilt=90 * s):
            k.lathe([(0, 0), (0.0255, 0), (0.0255, 0.006), (0.02, 0.008), (0, 0.008)], "black_metal", 24, hard=0.8)
        dowel(k, (x, y, s * z), (x, y, s * (z + 0.047)), 0.0085, "black_metal", 10)
        bent(k, [(x, y, s * (z + 0.043)), (x - 0.012, y, s * (z + 0.05)), (x - 0.05, y, s * (z + 0.05)), (x - 0.125, y, s * (z + 0.05))], 0.0085, "black_metal", 3, 10)
    for yy in (0.23, h / 2 + 0.12, h - 0.25):
        k.lathe([(0, -0.045), (0.0065, -0.045), (0.0065, 0.045), (0, 0.045)], "black_metal", 8, 0.0, side * (z + 0.003), yy, hard=0.6)


def outer_leaf(k, w, h, t, face=(0.07, 0.07, 0.07), pull="", mat="anthracite"):
    """The room's half of an outer door's leaf, a hair over the game's own (web/src/world/doors.ts), which has the light out of
    doors alone: its hinge at x 0, its latch at x w, up from y 0, the room at -z. `t`: how thick the leaf is; `face`: how wide
    its stiles, its head and its foot are round the glass, () for a closed one; `pull`: "bar", "grip" (a sliding door's) or "lever"."""
    z, e = -(t / 2 + 0.0016), 0.002
    if face:
        s, top, foot = face
        for x0, x1, y0, y1 in ((-e, s + e, 0, h), (w - s - e, w + e, 0, h), (s, w - s, 0, foot + e), (s, w - s, h - top - e, h)):
            k.box(x0, x1, y0, y1, z, 0, mat, r=0)
        b = 0.012                                                      # the bead that holds the pane, a step back
        for x0, x1, y0, y1 in ((s, s + b, foot, h - top), (w - s - b, w - s, foot, h - top), (s + b, w - s - b, foot, foot + b), (s + b, w - s - b, h - top - b, h - top)):
            k.box(x0, x1, y0, y1, z + 0.009, -0.0066, mat, r=0)
    else:
        k.box(-e, w + e, 0, h, z, 0, mat, r=0)
    if pull == "bar":                                                  # long and upright, on two feet
        x = w - 0.12
        k.box(x - 0.0172, x + 0.0172, 0.7485, 1.4515, z - 0.0505, z - 0.0175, "black_metal", r=0.004)
        for y in (0.88, 1.32):
            dowel(k, (x, y, z), (x, y, z - 0.03), 0.0085, "black_metal", 10)
    elif pull == "grip":
        x = w - 0.12
        k.box(x - 0.0162, x + 0.0162, 0.7985, 1.3015, z - 0.0196, z, "black_metal", r=0.004)
    elif pull == "lever":
        x = w - (0.08 if face else 0.09)
        k.box(x - 0.0662, x + 0.0662, 1.0362, 1.0638, z - 0.0352, z - 0.006, "black_metal", r=0.005)
        k.box(x + 0.021, x + 0.0665, 0.93, 1.13, z - 0.0065, z, "black_metal", r=0.002)


def door_lining(k, w, h, thick, mat="door_white", face=0.055):
    """A door's frame round an opening from x 0 to w, h high, in a wall `thick` through (about z 0): its lining, a thin edge on
    the wall at each side."""
    t, d = 0.018, thick / 2 + 0.008
    for x0, x1 in ((-0.002, t - 0.002), (w - t + 0.002, w + 0.002)):
        k.box(x0, x1, 0, h, -d, d, mat, r=0.0015, grain="y")
    k.box(t - 0.002, w - t + 0.002, h - t, h, -d, d, mat, r=0.0015)
    for s in (-1, 1):
        z0, z1 = sorted((s * (thick / 2), s * (thick / 2 + 0.01)))
        for x0, x1 in ((-face, 0.0), (w, w + face)):
            k.box(x0, x1, 0, h + face, z0, z1, mat, r=0.0015, grain="y")
        k.box(0.0, w, h, h + face, z0, z1, mat, r=0.0015)


def door_stop(k, w, h, t, d, mat, stop):
    """What makes one half of an inside door's frame (`t` thick, `d` deep from the leaf's middle) shut tight by itself: the room
    behind a shut door is not drawn, and past any gap one would see out of doors. The strip the leaf closes against, in this
    half (`stop`) or, a hair smaller, once more on the leaf's other side; the frame on past the middle up to there, a hair
    behind the other half's own face; and a thin metal strip on the floor under the leaf."""
    out, z0, z1 = (0.013, -min(d - 0.001, 0.046), -0.0215) if stop else (0.012, 0.0225, min(d - 0.002, 0.045))
    for x0, x1 in ((t - 0.003, t - 0.002 + out), (w - t + 0.002 - out, w - t + 0.003)):
        k.box(x0, x1, 0, h - t, z0, z1, mat, r=0.0015, grain="y")
    k.box(t - 0.002 + out, w - t + 0.002 - out, h - t - out, h - t + 0.001, z0, z1, mat, r=0.0015)
    far = min(d - 0.001, 0.0235)
    for x0, x1, f in ((-0.002, t - 0.0024, "-x"), (w - t + 0.0024, w + 0.002, "+x")):
        k.box(x0, x1, 0, h, -0.001, far, mat, r=0, grain="y", skip="-z -y +y " + f)
    k.box(t - 0.0024, w - t + 0.0024, h - t + 0.0004, h, -0.001, far, mat, r=0, skip="-z +y")
    k.box(t - 0.0024, w - t + 0.0024, -0.002, 0.0046, 0, 0.0195, "gunmetal", r=0.001)


def half_lining(k, w, h, thick, mat="door_white", face=0.055, stop=False):
    """One room's half of `door_lining`: from the leaf's middle (z 0) to -z, for a frame that is seen from two rooms. `stop`: the
    strip the leaf closes against, on the side it does not open to: the next room does not shine round a shut door."""
    k.slim = True
    t, d = 0.018, thick / 2 + 0.0095
    if stop or d > 0.045:
        door_stop(k, w, h, t, d, mat, stop)
    for x0, x1, f in ((-0.002, t - 0.002, "-x"), (w - t + 0.002, w + 0.002, "+x")):
        k.box(x0, x1, 0, h, -d, 0, mat, r=0.0015, grain="y", skip="+z " + f)
    k.box(t - 0.002, w - t + 0.002, h - t, h, -d, 0, mat, r=0.0015, skip="+z +y")
    z0, z1 = -d - 0.0003, -thick / 2                                   # as good as one plane with the lining: a step of two millimetres was a row of dashes
    for x0, x1 in ((-face, 0.0), (w, w + face)):
        k.box(x0, x1, 0, h + face, z0, z1, mat, r=0.0015, grain="y", skip="+z")
    k.box(0.0, w, h, h + face, z0, z1, mat, r=0.0015, skip="+z")


def window_frame(k, w, h, splits=(), bars=(), depth=0.07, face=0.058, mat="anthracite", handle=(), door=False):
    """A window's frame seen from the room: from x 0 to w and up from y 0, its glass at z 0, `depth` deep to -z (the room).
    `splits`: where uprights stand (metres); `bars`: heights where one crosses; `handle`: the lights that open have one."""
    bead, step = 0.012, 0.02
    k.slim = True

    def bar(x0, x1, y0, y1):
        k.box(x0, x1, y0, y1, -depth, 0.004, mat, r=0.0018, skip="")
    bar(0, face, 0, h)
    bar(w - face, w, 0, h)
    bar(face, w - face, 0, face)
    bar(face, w - face, h - face, h)
    xs = [0.0, *splits, w]
    for x in splits:
        bar(x - face * 0.55, x + face * 0.55, face, h - face)
    for y in bars:
        bar(face, w - face, y - 0.02, y + 0.02)
    for i, (a, b) in enumerate(zip(xs, xs[1:])):                  # the bead that holds the pane, a step back
        l, r = a + (face if i == 0 else face * 0.55), b - (face if i == len(xs) - 2 else face * 0.55)
        for x0, x1, y0, y1 in ((l, l + bead, face, h - face), (r - bead, r, face, h - face), (l + bead, r - bead, face, face + bead), (l + bead, r - bead, h - face - bead, h - face)):
            k.box(x0, x1, y0, y1, -depth + step, 0.002, mat, r=0.001, skip="+z")
        if i in handle:
            x = r + face * 0.27
            y = min(1.05, h / 2)
            k.box(x - 0.012, x + 0.012, y - 0.035, y + 0.035, -depth - 0.008, -depth, "black_metal", r=0.003)
            bent(k, [(x, y, -depth - 0.006), (x, y, -depth - 0.036), (x, y - 0.03, -depth - 0.042), (x, y - 0.125, -depth - 0.042)], 0.0068, "black_metal", 3, 8)


def slats(k, w, h, mat="oak_light", wide=0.03, gap=0.015, deep=0.022, ground="gap"):
    """A wall clad with upright slats on a dark ground, along x from 0 to w (the wall at z 0)."""
    k.quad((0, 0, -0.004), (w, 0, 0), (0, h, 0), (0, 0, -1), ground)
    n = int((w + gap) / (wide + gap))
    off = (w - n * (wide + gap) + gap) / 2
    for i in range(n):
        x = off + i * (wide + gap)
        k.box(x, x + wide, 0, h, -deep - 0.004, -0.004, mat, r=0.0015, grain="y")


def vent(k, w=0.3, h=0.12):
    """A slotted cover in a wall."""
    k.box(-w / 2, w / 2, -h / 2, h / 2, -0.006, 0, "matt_white", r=0.002)
    for i in range(5):
        y = -h / 2 + h * (i + 1) / 6
        k.box(-w / 2 + 0.015, w / 2 - 0.015, y - 0.0025, y + 0.0025, -0.0066, -0.005, "gap", r=0)


def switch(k, n=1):
    """Light switches in a white frame (1.1 m over the floor at y 0 here)."""
    k.box(-0.041 * n, 0.041 * n, -0.041, 0.041, -0.009, 0, "matt_white", r=0.002)
    for i in range(n):
        x = -0.041 * n + 0.082 * (i + 0.5)
        k.box(x - 0.028, x + 0.028, -0.028, 0.028, -0.0115, -0.008, "matt_white", r=0.0015)
