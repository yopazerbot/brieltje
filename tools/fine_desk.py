"""The desk with its one wide screen and the indoor bike, for tools/fine_furniture.py: the pieces one stands closest to, so the finest of
them. Sizes as such things have them (a screen of 40 inches bent a little round who sits before it, a flat keyboard, a laptop of 14 inches,
a bike with cranks of 170 mm), all our own design: no brand, no lettering. The desk is a calm one: oak, white and a few dark lines, one of
each thing it takes to work, the cables out of sight.

Axes as there: x to its right, y up, the front to -z; the page turns them as in a mirror. The pictures on the screens, the strips
of light and the printed picture are web/src/world/furnishing.ts's own (`extras`): their places are named here where they matter.
"""
import math
from contextlib import contextmanager

import numpy as np

import home_things as T
from home_things import bent, dowel, loft
from sparrenhof_kit import circle, curve, grid, round_rect, unit

WIDE = dict(x=0.0, y=0.318, z=0.17, w=0.946, h=0.41, bend=3.4)        # the screen: its face's middle (over the top), its size, the radius it is bent to


# ---------------------------------------------------------------- shapes
@contextmanager
def finer(k, cut):
    """Long faces cut more often: the light at their corners says more."""
    was, k.cut = k.cut, cut
    try:
        yield
    finally:
        k.cut = was


def spread(line, step):
    """Points every `step` along a closed line."""
    n = max(6, math.ceil(line.length / step))
    return [line.interpolate(i / n, normalized=True).coords[0][:2] for i in range(n)]


def face(k, outline, y, mat, near=(), step=0.07, color=None, turn=False):
    """A level face within `outline` ((x, z) round it, convex). Round each thing that stands on it (`near`: their outlines) its corners lie
    close together, so that each gives it a soft shade of its own where they touch (the light is worked out a corner)."""
    from shapely import MultiPoint, Point, Polygon, delaunay_triangles, prepare
    whole = Polygon(outline)
    pts = spread(whole.exterior, step)
    pts = [*[tuple(p) for p in np.asarray(outline, float)], *pts]
    inner = whole.buffer(-0.004)
    prepare(inner)
    busy = []
    for o in near:
        p = Polygon(o)
        busy.append(p.buffer(0.05))
        for off, gap in ((0.0005, 0.014), (0.008, 0.016), (0.021, 0.026), (0.046, 0.045)):
            pts += [q for q in spread(p.buffer(off).exterior, gap) if inner.contains(Point(q))]
    x0, z0, x1, z1 = whole.bounds
    for i, x in enumerate(np.arange(x0 + step / 2, x1, step)):
        for z in np.arange(z0 + (step / 2 if i % 2 else step / 4), z1, step):
            if inner.contains(Point(x, z)) and not any(b.contains(Point(x, z)) for b in busy):
                pts.append((float(x), float(z)))
    kept = np.empty((0, 2))
    for i, q in enumerate(np.round(np.asarray(pts, float), 5)):                  # none closer than 5 mm to one before it, but for the outline's own
        d = np.abs(kept - q).max(axis=1).min() if len(kept) else 1
        if d > (1e-4 if i < len(outline) else 0.005):
            kept = np.vstack([kept, q])
    at = {tuple(q): i for i, q in enumerate(kept)}
    F = []
    for t in delaunay_triangles(MultiPoint(kept)).geoms:
        a, b, c = (at[tuple(np.round(q[:2], 5))] for q in t.exterior.coords[:3])
        if t.area > 2e-7:
            F.append((a, b, c))
    k.add([(x, y, z) for x, z in kept], [(0, 1, 0)] * len(kept), [(z, x) if turn else (x, z) for x, z in kept], F, mat, color)


def rim(k, outline, y0, y1, mat, r=0.003, color=None):
    """The edge of a flat piece cut to `outline`, worn round above and below over `r`, and its underside."""
    o = np.asarray(outline, float)
    if (o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1]).sum() < 0:
        o = o[::-1]
    e = np.roll(o, -1, axis=0) - o
    en = unit(np.stack([e[:, 1], -e[:, 0]], 1))
    vn = unit(en + np.roll(en, 1, axis=0))
    give = 1 / np.maximum((vn * en).sum(1), 0.5)
    inn = o - vn * (r * give)[:, None]
    n, run = len(o), np.concatenate([[0], np.cumsum(np.linalg.norm(e, axis=1))])
    rings = [(inn, y0, (0, -1)), (o, y0 + r, (1, 0)), (o, y1 - r, (1, 0)), (inn, y1, (0, 1))]
    P, N, S = [], [], []
    for p, y, (out, up) in rings:
        for i in range(n + 1):
            j = i % n
            P.append((p[j][0], y, p[j][1]))
            N.append((vn[j][0] * out, up, vn[j][1] * out))
            S.append((run[i], y))
    w = n + 1
    F = [t for a in range(3) for i in range(n) for q in [a * w + i] for t in ((q, q + 1, q + w + 1), (q, q + w + 1, q + w))]
    k.add(P, N, S, F, mat, color)
    c = inn.mean(axis=0)
    k.add([(c[0], y0, c[1]), *[(a, y0, b) for a, b in inn]], [(0, -1, 0)] * (n + 1), [(c[0], c[1]), *[(a, b) for a, b in inn]], [(0, i + 1, (i + 1) % n + 1) for i in range(n)], mat, color)
    return inn


def board(k, outline, y0, y1, mat, near=(), r=0.003, color=None, step=0.07):
    """A flat piece whose face takes the shade of what stands on it."""
    face(k, rim(k, outline, y0, y1, mat, r, color), y1, mat, near, step, color)


def glued(k, w, d, y0, y1, mat, n, tones, near=(), r=0.003):
    """A top of `n` oak boards along x, glued side to side: each from another tree, none quite the same tone."""
    from shapely import Polygon, box
    o = round_rect(w, d, 0.006, 3)
    inn = Polygon(rim(k, o, y0, y1, mat, r, tones[0]))
    wide = np.array([1.0, 0.86, 1.1, 0.94, 1.06, 0.9])[:n]
    cut = -d / 2 + d * np.concatenate([[0], np.cumsum(wide) / wide.sum()])
    for i in range(n):
        part = inn.intersection(box(-w, cut[i], w, cut[i + 1]))
        face(k, np.asarray(part.exterior.coords)[:-1], y1, mat, near, color=tones[i % len(tones)])



def wheel_shape(k, x, y, z, profile, mat, sides=40, color=None, hard=0.7):
    """A turned piece whose axle lies along x: `profile` of (radius, place along the axle)."""
    with k.at(x, y, z, roll=-90):
        k.lathe(profile, mat, sides, hard=hard, color=color)


# ---------------------------------------------------------------- on the desk
def caps(k, rows, pitch, tall, mat):
    """Flat keys row by row, from the back: each a thin tile with a soft edge. `rows`: how deep each row is and its keys' widths, in
    keys; round the origin, standing on y 0."""
    wide, deep = sum(rows[0][1]), sum(q for q, _ in rows)
    P, N, F, zb, e_, q_ = [], [], [], deep * pitch / 2, 0.0011, 0.0004
    for depth, row in rows:
        x = -wide * pitch / 2
        for w in row:
            a, b, c, d = x + e_, x + w * pitch - e_, zb - depth * pitch + e_, zb - e_
            lo = np.array([(a, 0, c), (b, 0, c), (b, 0, d), (a, 0, d)])
            hi = lo + (0, tall - q_, 0)
            mid = hi.mean(axis=0)
            s = len(P)
            for j in range(4):
                m = (j + 1) % 4
                nor = unit(np.array([(lo[j] + lo[m])[0] / 2 - mid[0], 0, (lo[j] + lo[m])[2] / 2 - mid[2]]))
                P += [lo[j], lo[m], hi[m], hi[j]]
                N += [nor] * 4
            P += [p + np.sign(mid - p) * (q_, 0, q_) + (0, q_, 0) for p in hi]
            N += [(0, 1, 0)] * 4
            for j in range(4):
                e, m = s + 4 * j, (j + 1) % 4
                F += [(e, e + 1, e + 2), (e, e + 2, e + 3), (e + 3, e + 2, s + 16 + m), (e + 3, s + 16 + m, s + 16 + j), (e + 2, s + 4 * m + 3, s + 16 + m)]
            F += [(s + 16, s + 17, s + 18), (s + 16, s + 18, s + 19)]
            x += w * pitch
        zb -= depth * pitch
    k.add(P, N, [(p[0] + 1, p[2] + 1) for p in P], F, mat, raw=True)


KEYS = [(0.6, [1] * 15), (1, [*[1] * 13, 2]), (1, [1.5, *[1] * 12, 1.5]), (1, [1.75, *[1] * 11, 2.25]), (1, [2.25, *[1] * 10, 2.75]), (1, [1.25, 1, 1.25, 6, 1.25, 1.25, 1, 1, 1])]


def keyboard(k):
    """Flat and narrow: white keys on a wedge of aluminium, no cable. 0.296 x 0.119."""
    with k.at(0, 0, 0, tilt=-2.6):
        board(k, round_rect(0.296, 0.119, 0.007, 4), 0.0032, 0.0075, "silver_", r=0.0013, step=0.1)
        with k.at(0, 0.0074, 0):
            caps(k, KEYS, 0.0191, 0.0019, "white_lacquer")
    dowel(k, (-0.128, 0.0048, 0.049), (0.128, 0.0048, 0.049), 0.0046, "silver_", 14)


def mouse(k):
    """A low one for either hand, 11 cm long: a single white shell, a line between its two keys, a thin wheel."""
    def shell(a, b):
        t = 0.5 - 0.5 * math.cos(math.pi * a)                                                    # 0 its nose (at +z), 1 under the heel of the hand
        end = (1 - abs(2 * t - 1) ** (9 if t < 0.5 else 6)) ** 0.5
        half = end * float(np.interp(t, (0, 0.25, 0.5, 0.75, 1), (0.0285, 0.0295, 0.0285, 0.03, 0.0285)))
        tall = end ** 1.1 * float(np.interp(t, (0, 0.2, 0.42, 0.62, 0.84, 1), (0.0125, 0.0195, 0.0262, 0.0285, 0.0245, 0.016)))
        g = math.pi * b
        c, s = math.cos(g), math.sin(g)
        return (-half * math.copysign(abs(c) ** 0.6, c), 0.002 + tall * s ** 0.66, 0.056 - 0.112 * t)
    k.sheet(shell, 24, 16, "white_lacquer", out=(0, 0.0, 0))
    k.sweep([(x, y - 0.0002, z) for x, y, z in (shell(t, 0.5) for t in np.linspace(0.14, 0.47, 9))], (0.0004, 0.0007), "gap", "rect", worn=0, caps=False)
    wheel_shape(k, -0.0025, 0.0152, 0.033, [(0, 0), (0.0082, 0), (0.0088, 0.0008), (0.0088, 0.0042), (0.0082, 0.005), (0, 0.005)], "silver_", 18)
    k.slab(round_rect(0.048, 0.094, 0.02, 3), 0, 0.003, "rubber", r=0.0005)


def round_leaves(k, seed=4, r=0.056, h=0.088):
    """A plant of round leaves, each on a stalk of its own, like so many coins held up to the light; its pot glazed in sage."""
    k.lathe([(0, 0), (r * 0.78, 0), (r * 0.84, 0.004), (r, h * 0.72), (r, h - 0.003), (r - 0.0025, h), (r - 0.006, h - 0.003), (r - 0.007, h - 0.016), (0, h - 0.014)], "stoneware", 36, hard=0.75)
    k.lathe([(r - 0.007, h - 0.0155), (r * 0.5, h - 0.01), (0, h - 0.007)], "soil", 20)
    k.lathe([(0, 0.0), (r * 1.06, 0.0), (r * 1.12, 0.006), (r * 1.1, 0.0075), (r * 0.9, 0.004), (0, 0.004)], "stoneware", 32, hard=0.8)
    rnd = np.random.default_rng(seed)
    n = 24
    for i in range(n):
        a, t = i * 2.39996, (i + 0.5) / n
        out, tall = 0.02 + 0.092 * math.sqrt(t) * rnd.uniform(0.85, 1.1), h + 0.15 * (1 - 0.72 * t ** 1.3) * rnd.uniform(0.86, 1.08)
        c, s = math.cos(a), math.sin(a)
        end = np.array([out * c, tall, out * s])
        k.sweep(curve([(0.007 * c, h - 0.01, 0.007 * s), (0.35 * end[0], h + (tall - h) * 0.55, 0.35 * end[2]), end], 3), 0.0011, "stalk", sides=4)
        nor = unit(np.array([c * (0.35 + 0.65 * t), 1.0 - 0.45 * t, s * (0.35 + 0.65 * t)]) + rnd.uniform(-0.12, 0.12, 3))
        u = unit(np.cross(nor, (0.3, 0.1, 1)))
        v = np.cross(nor, u)
        size = rnd.uniform(0.019, 0.0315) * (1.0 if i > 5 else 0.62)
        tone = ("#4d7a42", "#5d8b4c", "#426c3b", "#6d9a58")[i % 4]
        m = 14
        ring = [end + size * (u * math.cos(q) + v * math.sin(q)) - nor * size * (0.1 + 0.05 * math.cos(2 * q + i)) for q in np.linspace(0, 2 * math.pi, m, endpoint=False)]
        P = [end, *ring]
        out_ = [nor, *[unit(nor + 0.34 * unit(p - end)) for p in ring]]
        F = [(0, j + 1, (j + 1) % m + 1) for j in range(m)]
        S = [(1.0, 1.0), *[(1 + size * math.cos(q), 1 + size * math.sin(q)) for q in np.linspace(0, 2 * math.pi, m, endpoint=False)]]
        k.add(P, out_, S, F, "leaf_palm", tone, raw=True)
        k.add([p - nor * 0.0007 for p in P], [-q for q in out_], S, F, "leaf_palm", "#7c9c68", raw=True)


LAMP = dict(x=-0.745, z=0.262, turn=20, y=0.436, a=-0.47, b=-0.11)        # its foot, where its arm points, how high the arm lies, from where to where it gives light


def task_lamp(k, s=LAMP):
    """A lamp of two lines: a thin upright on a round foot, a level arm with a strip of light let in under it. The arm reaches to -z."""
    m, y = "anthracite", s["y"]
    k.lathe([(0, 0), (0.0735, 0), (0.076, 0.0018), (0.076, 0.0095), (0.0742, 0.0118), (0, 0.0126)], m, 48, hard=0.8)
    dowel(k, (0, 0.012, 0), (0, y, 0), 0.005, m, 16)
    k.lathe([(0, y - 0.0125), (0.0092, y - 0.0125), (0.0098, y - 0.0119), (0.0098, y + 0.0071), (0.0092, y + 0.0077), (0, y + 0.0077)], m, 24, hard=0.8)
    k.box(-0.0078, 0.0078, y - 0.0042, y + 0.0042, s["a"] - 0.014, 0.042, m, r=0.0014, grain="x")
    k.quad((-0.0046, y - 0.0043, s["a"]), (0.0092, 0, 0), (0, 0, s["b"] - s["a"]), (0, -1, 0), "strip_warm")


def laptop(k):
    """A thin one of bare aluminium, shut."""
    for y0, y1, w, d in ((0.0015, 0.0095, 0.312, 0.221), (0.0102, 0.0152, 0.312, 0.221)):
        o = round_rect(w, d, 0.011, 5)
        board(k, o, y0, y1, "silver_", r=0.0013, step=0.11)
    k.box(-0.026, 0.026, 0.0084, 0.0099, -0.1112, -0.106, "gap", r=0)
    for sx in (-1, 1):
        for sz in (-1, 1):
            with k.at(sx * 0.13, 0.0016, sz * 0.085, tilt=180):
                k.lathe([(0.006, 0), (0.0055, 0.0016), (0, 0.0016)], "rubber", 12)


def docked(k):
    """The laptop, shut, standing on its long side in the slot of a low block: 0.06 x 0.11, the laptop along z."""
    k.slab(round_rect(0.058, 0.112, 0.012, 5), 0, 0.03, "silver_", r=0.0022)
    k.box(-0.0092, 0.0092, 0.0296, 0.0304, -0.053, 0.053, "gap", r=0)
    with k.at(0.0084, 0.01 + 0.1105, 0.02, roll=90):                                              # its lid to the left, where one sits
        with k.at(0, 0, 0, turn=90):
            laptop(k)


def notebook(k, cover="#4a4d52"):
    """Bound in cloth, a band round it, a pen beside the band, along its back."""
    w, d = 0.136, 0.205
    near = [np.array([(-0.045, -0.071), (-0.035, -0.071), (-0.035, 0.071), (-0.045, 0.071)])]
    o = round_rect(w, d, 0.006, 3)
    board(k, o, 0.0112, 0.0132, "linen_sage", near, r=0.0008, color=cover, step=0.06)
    rim(k, o, 0.0, 0.002, "linen_sage", 0.0006, cover)
    k.box(-w / 2, -w / 2 + 0.003, 0.0, 0.013, -d / 2 + 0.002, d / 2 - 0.002, "linen_sage", r=0.0014, color=cover)
    k.box(-w / 2 + 0.003, w / 2 - 0.003, 0.002, 0.0113, -d / 2 + 0.003, d / 2 - 0.003, "paper", r=0, grain="x")
    x = w / 2 - 0.016
    k.box(x - 0.0025, x + 0.0025, -0.0002, 0.0137, -d / 2 - 0.0005, d / 2 + 0.0005, "gap", r=0.0004, color="#2b2d30")
    with k.at(-0.04, 0.0132 + 0.0043, 0, turn=90):
        for a, b, r, mat in ((-0.07, -0.062, 0.003, "silver_"), (-0.062, 0.066, 0.0042, "silver_"), (0.066, 0.0695, 0.0036, "gunmetal")):
            dowel(k, (a, 0, 0), (b, 0, 0), r, mat, 14)
        k.sweep([(-0.07, 0, 0), (-0.0765, 0, 0)], 0.0028, "gunmetal", sides=10, scale=[1, 0.25])
        k.box(0.026, 0.064, 0.004, 0.0054, -0.0014, 0.0014, "gunmetal", r=0.0005)


def wide_screen(k, s=WIDE):
    """The wide screen, bent a little round who sits before it: its face's middle at the origin, looking to -z."""
    w, h, R = s["w"] / 2, s["h"] / 2, s["bend"]
    at = lambda x: -(R - math.sqrt(R * R - x * x))
    xs, m, t = np.linspace(-w, w, 29), "shell_black", 0.009
    face_n = lambda x: unit(np.array([-x, 0.0, -(R + at(x))]))
    P, N = [(x, y, at(x)) for x in xs for y in (-h, h)], [face_n(x) for x in xs for _ in (0, 1)]
    k.add(P, N, [(p[0] + 1, p[1] + 1) for p in P], grid(np.arange(len(P)).reshape(len(xs), 2)), "screen", raw=True)
    for y, up in ((-h, -1), (h, 1)):                                                             # its thin edge
        P = [(x, y, at(x) + d) for x in xs for d in (0, t)]
        k.add(P, [(0, up, 0)] * len(P), [(p[0] + 1, p[2] + 1) for p in P], grid(np.arange(len(P)).reshape(len(xs), 2)), m, raw=True)
    for x in (-w, w):
        out = np.array([math.copysign(1, x), 0, 0])
        P = [(x, y, at(x) + d) for y in np.linspace(-h, h, 4) for d in (0, t)]
        k.add(P, [out] * len(P), [(p[1] + 1, p[2] + 1) for p in P], grid(np.arange(len(P)).reshape(4, 2)), m, raw=True)
    full = lambda q, a, b: 1 - T.smooth(a, b, q)
    k.sheet(lambda a, b: (w * (2 * a - 1), h * (2 * b - 1), at(w * (2 * a - 1)) + t + 0.03 * full(abs(2 * a - 1), 0.5, 0.96) * full(abs(2 * b - 1), 0.45, 0.97)), 26, 12, "silver_", out=(0, 0, -2))


def stand(k, x, z, y0, y1, back):
    """What carries the screen: a thin plate on the desk, a flat neck on it, a round hinge from there to the screen's back (at z `back`)."""
    m, zn = "silver_", z + 0.058
    board(k, round_rect(0.27, 0.18, 0.014, 5, x, z), y0, y0 + 0.006, m, [round_rect(0.072, 0.012, 0.002, 1, x, zn)], r=0.0014, step=0.07)
    with finer(k, 0.1):
        k.box(x - 0.036, x + 0.036, y0 + 0.005, y1 + 0.034, zn - 0.0055, zn + 0.0055, m, r=0.002, grain="y")
    dowel(k, (x, y1, back - 0.006), (x, y1, zn), 0.019, m, 24)


# ---------------------------------------------------------------- under it
def bin_(k, r=0.11, h=0.3):
    """For paper: a plain bucket of grey felt."""
    side = [(r * 0.86, 0.0), (r * 0.88, 0.004), (r, h - 0.004)]
    k.lathe([(0, 0.0), *side, (r - 0.0015, h), (r - 0.005, h), (r - 0.0065, h - 0.004), (r * 0.84, 0.008), (0, 0.007)], "felt_grey", 40, hard=0.7)


def loop_leg(k, x, top, d=0.67, wide=0.05, thick=0.014):
    """A leg like a picture frame on its side: a band of white steel bent into a loop from front to back."""
    ring = round_rect(d - thick, top - 0.004 - thick, 0.012, 3)
    k.sweep([(x, 0.004 + (top - 0.004) / 2 + b, a) for a, b in ring], (wide / 2, thick / 2), "matt_white", "rect", up=(1, 0, 0), closed=True, worn=0.0014)
    for z in (-d / 2 + 0.05, d / 2 - 0.05):
        k.lathe([(0.011, 0), (0.0115, 0.0045), (0, 0.0045)], "rubber", 14, x, z)


def pedestal(k, x0, x1, z0, z1, top):
    """Three drawers from the floor up to the board they carry: white, no handles, a slot of shadow over each front to pull it by."""
    m = "matt_white"
    with finer(k, 0.11):
        k.box(x0, x1, 0.046, top, z0 + 0.021, z1, m, r=0.0014)
        edges = (0.048, 0.335, 0.54, top - 0.001)
        for a, b in zip(edges, edges[1:]):
            k.box(x0 + 0.0012, x1 - 0.0012, a, b - 0.016, z0, z0 + 0.0195, m, r=0.0014)
            k.box(x0 + 0.003, x1 - 0.003, b - 0.0165, b - 0.0005, z0 + 0.0203, z0 + 0.0212, "gap", r=0)
    k.box(x0 + 0.02, x1 - 0.02, 0, 0.047, z0 + 0.05, z1 - 0.01, "graphite", r=0)


def channel(k, top):
    """A closed channel under the back of the top. Every cable lies in it and comes up through the foot of what it belongs to: none shows."""
    with finer(k, 0.16):
        k.box(-0.78, 0.47, top - 0.094, top - 0.0283, 0.24, 0.328, "matt_white", r=0.002)


def desksetup(k, w, d, h):
    """A desk to think at: a top of glued oak on a white leg and white drawers, one wide screen over its middle, a flat keyboard with its
    mouse, a lamp of two lines, the laptop in its dock, a notebook, one plant. Nothing more, all of it square to the edge."""
    top, foot, dock, plant_ = h, (0.0, 0.208), (0.6, 0.19), (0.785, 0.22)
    keys, mouse_, note = (-0.02, -0.135), (0.212, -0.14), (0.47, -0.135)
    disc = lambda p, r: circle(r, 26, *p)
    near = [disc((LAMP["x"], LAMP["z"]), 0.076), disc(plant_, 0.06), round_rect(0.27, 0.18, 0.014, 4, *foot), round_rect(0.058, 0.112, 0.012, 3, *dock), round_rect(0.296, 0.119, 0.007, 2, *keys),
            round_rect(0.06, 0.112, 0.028, 5, *mouse_), round_rect(0.136, 0.205, 0.006, 2, *note)]
    glued(k, w, d, top - 0.028, top, "oak_desk", 5, ("#cdb390", "#d1b896", "#c8ad89", "#cfb692", "#cab08d"), near)
    loop_leg(k, -0.82, top - 0.028)
    pedestal(k, 0.47, 0.882, -0.358, 0.33, top - 0.0283)
    channel(k, top)
    with k.at(-0.64, 0, 0.17):
        bin_(k)
    with k.at(WIDE["x"], top + WIDE["y"], WIDE["z"]):
        wide_screen(k)
    stand(k, *foot, top, top + WIDE["y"], WIDE["z"] + 0.039)
    for draw, (x, z), turn in ((keyboard, keys, 0), (mouse, mouse_, 0), (notebook, note, 0), (docked, dock, 0), (round_leaves, plant_, 0), (task_lamp, (LAMP["x"], LAMP["z"]), LAMP["turn"])):
        with k.at(x, top, z, turn=turn):
            draw(k)


# ---------------------------------------------------------------- the bike
# Side on: f ahead of its middle, y up. The saddle stands 0.7 m from the cranks along a tube of 73.5 degrees, as for a rider of 1.80 m.
CRANKS, WHEEL = (-0.31, 0.325), (0.19, 0.305)
UP_SEAT = (-0.284, 0.959)


def side(x, f, y):
    return (x, y, -f)


def tube(k, pts, tall, wide, mat, worn=0.012, scale=None):
    """A frame tube through (f, y) points in the middle of the bike, `tall` by `wide`."""
    k.sweep([side(0, f, y) for f, y in pts], (wide / 2, tall / 2), mat, "rect", worn=worn, up=(1, 0, 0), scale=scale)


def pill(k, a, b, ra, rb, x0, x1, mat, n=16, r=0.004):
    """A flat cover round two wheels, side on: from x0 to x1."""
    (fa, ya), (fb, yb) = a, b
    far, way = math.hypot(fb - fa, yb - ya), math.atan2(yb - ya, fb - fa)
    lean = math.acos((ra - rb) / far)
    o = [(fa + ra * math.cos(way + t), ya + ra * math.sin(way + t)) for t in np.linspace(lean, 2 * math.pi - lean, n)] + [(fb + rb * math.cos(way + t), yb + rb * math.sin(way + t)) for t in np.linspace(-lean, lean, n)]
    c = np.mean(o, axis=0)
    out = math.copysign(1, x1 - x0)
    ring = lambda x, inn: [side(x, *(np.array(p) + (c - p) / np.linalg.norm(c - p) * inn)) for p in o]
    loft(k, [ring(x0, 0), ring(x1 - out * r, 0), ring(x1 - out * r * 0.3, r * 0.3), ring(x1, r)], mat, ends=(True, False))
    P = [side(x1, *c), *ring(x1, r)]
    k.add(P, [(out, 0, 0)] * len(P), [(p[2] + 2, p[1] + 1) for p in P], [(0, i + 1, (i + 1) % len(o) + 1) for i in range(len(o))], mat)


def saddle(k, at, mat="cognac"):
    """27 cm long, 14.5 wide, a hollow down its middle, on two steel rails."""
    f0, y0 = at                                                                                  # where the rider's weight comes down
    def top(a, b):
        u, v = a, 2 * b - 1                                                                      # from its nose to its tail, from side to side
        half = float(np.interp(u, (0, 0.03, 0.12, 0.42, 0.62, 0.84, 0.95, 1), (0.004, 0.014, 0.0195, 0.0245, 0.043, 0.0715, 0.069, 0.052)))
        y = y0 + float(np.interp(u, (0, 0.06, 0.3, 0.62, 0.9, 1), (-0.016, -0.005, -0.001, -0.002, 0.008, 0.005)))
        g = v * math.pi / 2 * 1.12
        x, drop = half * math.sin(min(max(g, -1.57), 1.57)), 0.03 * (1 - math.cos(g)) ** 1.25
        y -= drop * (0.72 + 0.3 * T.smooth(0.0, 0.3, u)) + 0.0055 * math.exp(-(x / 0.0075) ** 2) * T.smooth(0.16, 0.34, u) * (1 - T.smooth(0.86, 0.97, u))
        return side(x, f0 + 0.15 - 0.272 * u, y)
    k.sheet(top, 26, 20, mat, out=side(0, f0, y0 - 1))
    under = [[side(s * float(np.interp(u, (0, 0.12, 0.42, 0.62, 0.84, 1), (0.003, 0.0185, 0.0235, 0.041, 0.069, 0.049))), f0 + 0.15 - 0.272 * u, y0 - 0.0285 + 0.004 * math.sin(3 * u)) for s in (-1, -0.33, 0.33, 1)] for u in np.linspace(0.02, 1, 12)]
    P = np.array(under).reshape(-1, 3)
    k.add(P, [(0, -1, 0)] * len(P), [(p[2] + 2, p[0] + 1) for p in P], grid(np.arange(len(P)).reshape(12, 4)), "shell_black", raw=True)
    for s in (-1, 1):
        k.sweep([side(s * x, f0 + f, y0 + y) for x, f, y in ((0.01, 0.12, -0.03), (0.018, 0.075, -0.045), (0.0215, 0.04, -0.05), (0.0215, -0.035, -0.05), (0.027, -0.075, -0.036), (0.034, -0.095, -0.028))], 0.0035, "steel", sides=8)
        k.box(s * 0.0215 - 0.006, s * 0.0215 + 0.006, y0 - 0.0575, y0 - 0.043, -(f0 + 0.021), -(f0 - 0.019), "gunmetal", r=0.002)
    dowel(k, side(-0.03, f0, y0 - 0.05), side(0.03, f0, y0 - 0.05), 0.0042, "steel", 8)


def bars(k, at):
    """Bars that drop, wound with tape, rubber hoods to rest on with their levers; what the ride says between them."""
    f, y = at
    k.sweep([side(-0.06, f, y), side(0.06, f, y)], 0.0159, "cap_graphite", sides=18)
    for s in (-1, 1):
        line = curve([side(s * 0.056, f, y), side(s * 0.13, f - 0.002, y), side(s * 0.19, f + 0.004, y), side(s * 0.211, f + 0.032, y - 0.001), side(s * 0.214, f + 0.072, y - 0.008), side(s * 0.216, f + 0.094, y - 0.032),
                      side(s * 0.218, f + 0.096, y - 0.07), side(s * 0.221, f + 0.075, y - 0.109), side(s * 0.2245, f + 0.03, y - 0.127), side(s * 0.227, f - 0.04, y - 0.129)], 12)
        far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        at_ = np.arange(0, far[-1], 0.0056)
        path = np.stack([np.interp(at_, far, line[:, c]) for c in range(3)], 1)
        k.sweep(path, 0.0148, "cognac", sides=12, scale=1 + 0.07 * ((at_ / 0.0224) % 1.0))         # each turn of the tape lies over the one before it
        k.sweep([path[-1], path[-1] + unit(path[-1] - path[-2]) * 0.004], 0.0162, "cap_graphite", sides=14, scale=[1, 0.8])
        k.sweep([side(s * 0.05, f, y), side(s * 0.057, f, y)], 0.0168, "cap_graphite", sides=16)
        # The hood, its horn up, and the lever before it.
        cx = s * 0.2145
        rings = []
        for (a, b), (ru, rx), lean in (((f + 0.05, y - 0.001), (0.0165, 0.0165), 0.0), ((f + 0.085, y + 0.006), (0.0205, 0.0165), 0.1), ((f + 0.118, y + 0.014), (0.0215, 0.016), 0.3), ((f + 0.14, y + 0.027), (0.0195, 0.015), 0.75), ((f + 0.15, y + 0.044), (0.015, 0.0125), 1.2), ((f + 0.152, y + 0.056), (0.006, 0.006), 1.5)):
            c_, s_ = math.cos(lean), math.sin(lean)
            rings.append([side(cx + rx * math.cos(t), a - s_ * ru * math.sin(t), b + c_ * ru * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 14, endpoint=False)])
        loft(k, rings, "rubber")
        k.sweep([side(cx, f + 0.139, y + 0.012), side(cx + s * 0.002, f + 0.147, y - 0.02), side(cx + s * 0.006, f + 0.137, y - 0.062), side(cx + s * 0.012, f + 0.116, y - 0.1)], (0.0032, 0.0085), "shell_black", "rect", worn=0.003, up=(0, 0, 1), scale=[1.1, 1.1, 0.95, 0.6])
        k.sweep([side(cx - s * 0.002, f + 0.128, y - 0.012), side(cx - s * 0.006, f + 0.126, y - 0.04), side(cx - s * 0.011, f + 0.112, y - 0.062)], (0.0016, 0.008), "gunmetal", "rect", worn=0.0015, up=(0, 0, 1), scale=[1, 1, 0.7])
    with k.at(0, y + 0.02, -(f + 0.052), tilt=-22):
        k.box(-0.0275, 0.0275, -0.0085, 0.0085, -0.045, 0.045, "shell_black", r=0.006)
        k.quad((-0.0235, 0.00875, -0.035), (0.047, 0, 0), (0, 0, 0.073), (0, 1, 0), "screen")
    k.sweep([side(0, f + 0.012, y + 0.006), side(0, f + 0.05, y + 0.01)], (0.005, 0.01), "cap_graphite", "rect", worn=0.003)


def bottle(k, r=0.0362, h=0.19):
    """A drinking bottle of pale plastic, a band round it, in a cage of bent rod."""
    k.lathe([(0, 0), (r - 0.004, 0), (r, 0.004), (r, 0.088), (r - 0.0035, 0.094), (r - 0.0035, 0.108), (r, 0.114), (r, h - 0.044), (r - 0.002, h - 0.038)], "plastic_white", 28, hard=0.7)
    k.lathe([(r + 0.0003, 0.03), (r + 0.0003, 0.066)], "stoneware", 28)
    k.lathe([(r - 0.002, h - 0.04), (r + 0.0012, h - 0.038), (r + 0.0012, h - 0.02), (r - 0.004, h - 0.011), (0.016, h - 0.002), (0.0125, h + 0.004), (0.0125, h + 0.012), (0.0095, h + 0.014), (0.0095, h + 0.024), (0.006, h + 0.027), (0, h + 0.027)], "cap_graphite", 24, hard=0.8)
    for s in (-1, 1):
        a = [math.radians(v) for v in (90, 60, 25, -5, -32, -48)]
        bent(k, [((r + 0.0028) * math.cos(t) * s, 0.018 + q, (r + 0.0028) * math.sin(t)) for t, q in zip(a, (0.0, 0.006, 0.03, 0.062, 0.088, 0.098))], 0.0024, "aluminium", 4, 7)
        bent(k, [((r + 0.0028) * math.cos(t) * s, 0.018 + q, (r + 0.0028) * math.sin(t)) for t, q in zip(a, (0.1, 0.106, 0.11, 0.108, 0.103, 0.098))], 0.0024, "aluminium", 4, 7)
    k.box(-0.007, 0.007, 0.01, 0.13, r + 0.001, r + 0.005, "aluminium", r=0.0015)


def draped(k, x0, x1, at, r, front, back, mat="towel", seed=3):
    """A towel over a bar: down in front of it and behind."""
    f, y = at
    wave = T.ripple(seed, 0.05, 0.16)
    def cloth(a, b):
        x = x0 + (x1 - x0) * b
        run = -back + (front + back) * a
        bow = math.pi * r / 2
        if abs(run) < bow:
            g = run / r
            df, dy = r * math.sin(g), r * math.cos(g)
        else:
            df, dy = math.copysign(r + 0.004, run), -(abs(run) - bow)
        fold = 0.0065 * wave(x * 1.0, run * 0.25) * min(1.0, abs(run) / 0.06) + 0.003 * math.sin(x * 120) * min(1.0, abs(run) / 0.1)
        return side(x + 0.004 * wave(run, 3.0) * abs(run) / 0.2, f + df + fold * (1 if run > 0 else -1), y + dy)
    k.sheet(cloth, 34, 10, mat, out=side((x0 + x1) / 2, f, y - 0.3), both=True)


def smartbike(k, w, d, h):
    """An indoor bike as the good ones are: a frame like a racing bike's over a heavy wheel, saddle and tape of leather, on a mat of rubber
    crumbs; a wide screen on a slim stand before the rider."""
    m, a = "frame", "aluminium"
    board(k, round_rect(0.62, 1.42, 0.02, 5, 0, 0.28), 0.0, 0.006, "speckle", [round_rect(0.55, 0.06, 0.02, 3, 0, 0.86), round_rect(0.55, 0.06, 0.02, 3, 0, -0.24), round_rect(0.05, 1.0, 0.02, 2, 0, 0.3)], r=0.0025, step=0.09)
    for f in (-0.86, 0.24):                                                                      # it stands on two cross bars, a screw at each end to level it
        k.sweep([(x, 0.043 + 0.006 * (1 - (x / 0.27) ** 2), -f) for x in np.linspace(-0.27, 0.27, 9)], (0.015, 0.026), m, "rect", worn=0.011)
        for s in (-1, 1):
            k.lathe([(0, 0.006), (0.019, 0.006), (0.021, 0.009), (0.021, 0.016), (0.008, 0.02), (0.008, 0.03), (0, 0.03)], "rubber", 18, s * 0.235, -f, hard=0.8)
            k.cushion(s * 0.277 - 0.012, s * 0.277 + 0.012, 0.0265, 0.0595, -f - 0.0275, -f + 0.0275, "rubber", r=0.01)
    for s in (-1, 1):                                                                            # little wheels in front to roll it away on
        wheel_shape(k, s * 0.2 - 0.011, 0.045, -0.287, [(0, 0), (0.02, 0), (0.026, 0.003), (0.026, 0.019), (0.02, 0.022), (0, 0.022)], "rubber", 20, hard=0.6)
    tube(k, curve([(-0.86, 0.056), (-0.79, 0.083), (-0.5, 0.108), (-0.18, 0.112), (0.1, 0.09), (0.235, 0.052)], 4), 0.05, 0.058, m, 0.016)
    (cf, cy), (wf, wy) = CRANKS, WHEEL
    up = lambda t: (cf + UP_SEAT[0] * t, cy + UP_SEAT[1] * t)
    tube(k, [up(-0.215), up(0.0), up(0.43)], 0.056, 0.036, m, 0.016)
    tube(k, [up(0.4), up(0.665)], 0.034, 0.022, a, 0.007)
    head = lambda t: (0.11 - 0.285 * t, 0.56 + 0.9586 * t)                                        # the steering tube, t metres up
    tube(k, curve([(cf + 0.01, cy + 0.01), (-0.12, 0.487), head(0.062)], 5), 0.066, 0.046, m, 0.018)
    tube(k, curve([up(0.345), (-0.18, 0.676), head(0.15)], 5), 0.04, 0.032, m, 0.013)
    k.sweep([side(0, *head(-0.02)), side(0, *head(0.2))], 0.0275, m, sides=22)
    for t in (-0.02, 0.194):
        k.sweep([side(0, *head(t)), side(0, *head(t + 0.007))], 0.0292, "champagne_", sides=22)
    tube(k, [head(0.19), head(0.395)], 0.034, 0.022, a, 0.007)
    for at, way in ((up, [0.44 + 0.014 * i for i in range(14)]), (head, [0.215 + 0.014 * i for i in range(11)])):      # a scale on both posts
        for i, t in enumerate(way):
            f, y = at(t)
            wide = 0.006 if i % 5 else 0.01
            for s in (-1, 1):
                k.box(s * 0.01095, s * 0.0113, y - 0.0005, y + 0.0005, -f - wide, -f + wide, "gap", r=0)
    for at, t in ((up, 0.418), (head, 0.178)):                                                    # what clamps them
        f, y = at(t)
        with k.at(0.018 if at is up else 0.027, y, -f, roll=-90):
            k.lathe([(0, 0), (0.007, 0), (0.007, 0.012), (0.019, 0.014), (0.0215, 0.018), (0.0215, 0.03), (0.019, 0.034), (0, 0.035)], "shell_black", 9, hard=0.3)
            k.lathe([(0.008, 0.0352), (0.0075, 0.0365), (0, 0.0366)], "champagne_", 14)
    # The wheel: a rim of turned steel, five pairs of spokes, its guard; the fork on either side runs on down to the foot.
    wheel_shape(k, 0, wy, -wf, [(0.176, -0.015), (0.2215, -0.015), (0.225, -0.0115), (0.225, 0.0115), (0.2215, 0.015), (0.176, 0.015), (0.173, 0.011), (0.173, -0.011), (0.176, -0.015)], "cap_graphite", 56, hard=0.6)
    wheel_shape(k, 0, wy, -wf, [(0.2254, -0.0095), (0.2254, 0.0095)], "aluminium", 56)
    for s in (-1, 1):
        wheel_shape(k, 0, wy, -wf, [(0.2, s * 0.01525), (0.2035, s * 0.01525)][::s], "champagne_", 56)
        wheel_shape(k, 0, wy, -wf, [(0, s * 0.03), (0.016, s * 0.03), (0.0185, s * 0.027), (0.034, s * 0.012), (0.036, s * 0.006), (0.036, 0)][::s], "cap_graphite", 28, hard=0.7)
    for i in range(5):
        for s in (-1, 1):
            g = math.radians(72 * i + 20)
            p, q = (wf + 0.03 * math.cos(g + s * 0.5), wy + 0.03 * math.sin(g + s * 0.5)), (wf + 0.178 * math.cos(g + s * 0.13), wy + 0.178 * math.sin(g + s * 0.13))
            k.sweep([side(0, *p), side(0, *q)], (0.006, 0.0085), "cap_graphite", "rect", worn=0.003, up=(1, 0, 0), scale=[1.15, 0.85])
    k.sweep([side(0, wf + 0.242 * math.cos(t), wy + 0.242 * math.sin(t)) for t in np.linspace(math.radians(52), math.radians(176), 18)], (0.0016, 0.026), m, "rect", worn=0.0014, up=(0, 1, 0))
    for s in (-1, 1):
        k.sweep([side(s * 0.028, *head(-0.012)), side(s * 0.052, 0.128, 0.515), side(s * 0.064, 0.155, 0.43), side(s * 0.066, wf, wy), side(s * 0.068, 0.226, 0.13), side(s * 0.07, 0.24, 0.05)], (0.009, 0.0185), m, "rect", worn=0.007, up=(1, 0, 0))
        wheel_shape(k, s * 0.075 - 0.004, wy, -wf, [(0, 0), (0.012, 0), (0.013, 0.001), (0.013, 0.007), (0.012, 0.008), (0, 0.008)], "steel", 6, hard=0.3)
    k.box(-0.04, 0.04, 0.546, 0.572, -0.135, -0.083, m, r=0.01)
    dowel(k, side(-0.07, wf, wy), side(0.07, wf, wy), 0.008, "steel", 12)
    k.box(-0.03, 0.03, 0.41, 0.462, 0.045, 0.085, "shell_black", r=0.008)                         # the brake
    # The belt under its cover, the cranks, pedals to click into.
    pill(k, CRANKS, WHEEL, 0.112, 0.062, 0.024, 0.05, m)
    pill(k, CRANKS, WHEEL, 0.094, 0.046, 0.0495, 0.0515, "shell_black", r=0.0012)
    wheel_shape(k, 0.0, cy, -cf, [(0.046, 0.0517), (0.05, 0.0522), (0.0535, 0.0522), (0.0575, 0.0517)], "champagne_", 44, hard=0.8)
    wheel_shape(k, 0.0, cy, -cf, [(0, -0.05), (0.04, -0.05), (0.043, -0.046), (0.043, 0.02), (0, 0.02)], m, 30, hard=0.8)
    wheel_shape(k, 0.0, cy, -cf, [(0, -0.082), (0.0125, -0.082), (0.0125, 0.082), (0, 0.082)], "steel", 16, hard=0.8)
    for s in (-1, 1):
        g = math.radians(-35 if s > 0 else 145)
        ef, ey, x = cf + 0.17 * math.cos(g), cy + 0.17 * math.sin(g), s * 0.083
        k.sweep([side(x, cf - 0.006 * math.cos(g), cy - 0.006 * math.sin(g)), side(x + s * 0.003, (cf + ef) / 2, (cy + ey) / 2), side(x + s * 0.006, ef, ey)], (0.0068, 0.0165), "gunmetal", "rect", worn=0.005, up=(1, 0, 0), scale=[1.08, 0.86, 0.74])
        for r, p in ((0.0205, (cf, cy)), (0.0128, (ef, ey))):
            wheel_shape(k, x + (s * 0.003 if p[0] != cf else 0) - 0.008, p[1], -p[0], [(0, 0), (r - 0.002, 0), (r, 0.002), (r, 0.014), (r - 0.002, 0.016), (0, 0.016)], "gunmetal", 22, hard=0.9)
        wheel_shape(k, x + s * 0.0083 - 0.0006, cy, -cf, [(0, 0), (0.008, 0), (0.008, 0.0012), (0, 0.0012)], "steel", 16, hard=0.9)
        dowel(k, side(x + s * 0.008, ef, ey), side(x + s * 0.03, ef, ey), 0.0062, "steel", 10)
        c = x + s * 0.06
        k.sweep([side(c, ef + 0.046, ey + 0.002), side(c, ef + 0.02, ey), side(c, ef - 0.022, ey - 0.001), side(c, ef - 0.042, ey + 0.004)], (0.0078, 0.03), "shell_black", "rect", worn=0.005, scale=[0.42, 1.0, 1.0, 0.55])
        k.box(c - 0.021, c + 0.021, ey + 0.0068, ey + 0.0085, -ef - 0.014, -ef + 0.016, "steel", r=0.0006)
    sf, sy = up(0.705)
    saddle(k, (sf, sy))
    k.box(-0.016, 0.016, sy - 0.078, sy - 0.045, -sf - 0.02, -sf + 0.018, "gunmetal", r=0.006)
    # The bars slide on a rail over the front post.
    pf, py = head(0.395)
    k.box(-0.0175, 0.0175, py - 0.004, py + 0.019, -(pf + 0.155), -(pf - 0.055), a, r=0.004)
    k.box(-0.021, 0.021, py - 0.02, py + 0.0, -pf - 0.03, -pf + 0.03, m, r=0.006)
    B = (pf + 0.142, py + 0.034)
    k.box(-0.0235, 0.0235, B[1] - 0.0225, B[1] + 0.021, -B[0] - 0.0205, -B[0] + 0.0225, "gunmetal", r=0.008)
    bars(k, B)
    draped(k, -0.185, -0.07, B, 0.0195, 0.2, 0.235)
    with k.at(0, cy + 0.0725 + 0.0519 - 0.002, 0.273 - 0.0, tilt=-math.degrees(math.atan2(0.752, 0.659))):
        bottle(k)
    # The screen on its stand: a round foot, a slim post (its picture is furnishing.ts's, at 0.761 ahead).
    z = -0.812
    k.lathe([(0, 0), (0.205, 0), (0.21, 0.003), (0.21, 0.009), (0.206, 0.012), (0.03, 0.0135), (0.0265, 0.016), (0.0265, 0.03), (0.0185, 0.034)], "black_metal", 56, 0, z, hard=0.8)
    dowel(k, (0, 0.03, z), (0, 1.3, z), 0.0175, "black_metal", 22)
    k.sweep([(0, 1.3, z), (0, 1.304, z)], 0.0175, "black_metal", sides=22, scale=[1, 0.8])
    with finer(k, 0.16):
        k.box(-0.478, 0.478, 0.9605, 1.5195, -0.7745, -0.7625, "shell_black", r=0.002)
        k.box(-0.33, 0.33, 0.985, 1.3, -0.796, -0.773, "shell_black", r=0.006)
    k.quad((-0.4765, 0.962, -0.7624), (0.953, 0, 0), (0, 0.556, 0), (0, 0, 1), "screen")
    k.box(-0.11, 0.11, 1.15, 1.27, z + 0.0155, z + 0.021, "black_metal", r=0.002)
    for y in (1.17, 1.25):
        k.sweep([(0, y - 0.012, z), (0, y + 0.012, z)], 0.0215, "black_metal", sides=20)
    board(k, round_rect(0.26, 0.15, 0.02, 5, 0, z + 0.02), 0.815, 0.827, "oak_desk", [round_rect(0.1, 0.1, 0.02, 3, 0.05, z + 0.03)], r=0.0018, step=0.06)      # a little shelf for what one wants at hand
    k.sweep([(0, 0.797, z), (0, 0.815, z)], 0.0225, "black_metal", sides=20)
    k.slab(round_rect(0.1, 0.1, 0.018, 5, 0.05, z + 0.03), 0.8272, 0.848, "shell_black", r=0.003)
    k.box(0.046, 0.05, 0.836, 0.8375, z + 0.0799, z + 0.0804, "led", r=0)
    with k.at(-0.075, 0.8272, z + 0.03, turn=12):
        k.cushion(-0.0185, 0.0185, 0, 0.013, -0.062, 0.062, "cap_graphite", r=0.005)
        for zz in (-0.035, -0.02):
            k.lathe([(0.006, 0), (0.0055, 0.0012), (0, 0.0014)], "cap_mid", 12, 0, zz, 0.013)
