"""Beds, sofas, tables and rugs of tools/fine_furniture.py, drawn a second time and finer, and the cloth they are made with. Axes as
there: x to its right, y up, its front to -z.
"""
import math

import numpy as np
import shapely
import shapely.affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

import home_things as T
from home_rooms import polygons
from home_things import ripple, smooth
from sparrenhof_kit import grid, unit

WHOLE = box(0, 0, 1, 1)               # all of a cloth, for `pieced`
ROUNDED = (0.016, 0.0315, 0.047, 0.062, 0.077, 0.092, 0.107, 0.1215, 0.136, 0.18)          # where a cover that bends over an edge (`Laid`) has its lines


# ---------------------------------------------------------------- cloth
def pieced(k, at, parts, us, vs, size, out):
    """A cloth sewn or woven from several: `at` gives the place of each (u, v) from 0 to 1, `parts` are (shape in u and v, material,
    colour or None). It is cut along the lines `us` and `vs`, so that it bends, and along the shapes' own edges, so that those run
    smooth. `size`: its metres along u and v; `out`: a point it bulges away from."""
    e, out = 5e-4, np.asarray(out, float)

    def corner(a, b):
        p = [np.array(at(min(1.0, max(0.0, a + i)), min(1.0, max(0.0, b + j))), float) for i, j in ((0, 0), (e, 0), (-e, 0), (0, e), (0, -e))]
        n = np.cross(p[1] - p[2], p[3] - p[4])
        return p[0], n if n @ (p[0] - out) >= 0 else -n
    for shape, mat, color in parts:
        no, P, N, S, F = {}, [], [], [], []
        for a0, a1 in zip(us, us[1:]):
            strip = shape.intersection(box(a0, 0, a1, 1))
            for b0, b1 in zip(vs, vs[1:]):
                for q in polygons(strip.intersection(box(a0, b0, a1, b1)), 1e-8):
                    for t in shapely.constrained_delaunay_triangles(q).geoms:
                        f = []
                        for c in list(t.exterior.coords)[:3]:
                            c = (round(c[0], 6), round(c[1], 6))
                            if c not in no:
                                no[c] = len(P)
                                p, n = corner(*c)
                                P.append(p), N.append(n), S.append((c[0] * size[0] + 4, c[1] * size[1] + 4))
                            f.append(no[c])
                        F.append(f)
        k.add(P, N, S, F, mat, color, raw=True)


def sewn(k, w=0.46, h=0.45, t=0.17, mat="linen_grey", color=None, seed=3, soft=9.0, full=2.3, thin=0.34, net=13, arcs=0, cord=True, dent=1.0):
    """A cushion upright round the origin: two pieces of cloth sewn round and filled, thin at its corners, puckered along its seam. `soft`: how
    square its outline is (5 round corners, 9 sewn ones); `full`: how far its middle stays thick; `thin`: how much less its corners hold.
    `arcs`: wide arcs of ochre on white round its left (-1) or its right (1) lower corner."""
    f, g = ripple(seed, 0.13, 0.36), ripple(seed + 40, 0.03, 0.08)
    rim = [(math.copysign(abs(math.cos(a)) ** (2 / soft), math.cos(a)), math.copysign(abs(math.sin(a)) ** (2 / soft), math.sin(a))) for a in np.linspace(0, 2 * math.pi, 73)[:-1]]
    flat = lambda u, v: (w / 2 * u * (1 - 0.055 * (1 - v * v)), h / 2 * v * (1 - 0.055 * (1 - u * u)))

    def face(a, b, side):
        u, v = 2 * a - 1, 2 * b - 1
        s = min(1.0, (abs(u) ** soft + abs(v) ** soft) ** (1 / soft) / 0.993)           # shut a hair before its outline, which is cut straight from point to point
        x, y = flat(u, v)
        body = max(0.0, 1 - s ** full) ** 0.52 * (1 - thin * (u * v) ** 2)
        low = 0.012 * f(x + 3 * side, y) * min(1.0, body * 1.5) + 0.0042 * g(x, y + 5 * side) * smooth(0.5, 0.88, s) * (1 - smooth(0.93, 1.0, s))
        return x, y, side * (t / 2 * body + dent * low)
    whole = Polygon([(0.5 + 0.5 * a, 0.5 + 0.5 * b) for a, b in rim])
    parts = [(whole, mat, color)]
    if arcs:
        ring = lambda a, b: Point(0, 0).buffer(b, quad_segs=32).difference(Point(0, 0).buffer(a, quad_segs=32))
        ochre = unary_union([ring(r, r + 0.058) for r in (0.07, 0.195, 0.32, 0.445, 0.57)])
        ochre = shapely.affinity.translate(shapely.affinity.scale(ochre, 1 / w, 1 / h, origin=(0, 0)), 0 if arcs < 0 else 1, 0).intersection(whole)
        mat, color = "linen_white2", "#e9e4d8"
        parts = [(ochre, mat, "#c58f3c"), (whole.difference(ochre), mat, color)]
    at = 0.5 + 0.5 * np.sin(np.linspace(-math.pi / 2, math.pi / 2, net + 1))
    for side in (-1, 1):
        pieced(k, lambda a, b: face(a, b, side), parts, at, at, (w, h), (0, 0, -side * 0.08))
    if cord:
        k.sweep([(x * 1.004, y * 1.004, 0.0) for x, y in (flat(*p) for p in rim)], 0.0036, mat, sides=5, closed=True, color=color)


def cushion(k, w=0.46, h=None, lean=26, **more):
    """A full cushion on what it stands on, leaning back."""
    h = h or w * 0.97
    with k.at(0, h / 2 * math.cos(math.radians(lean)) - 0.01, 0, tilt=lean):
        sewn(k, w, h, **more)


class Laid:
    """How a thick cover lies over a mattress: `at(s, t, up)`: `s` metres across it from its middle, `t` metres from its head towards its
    foot, both along the cloth; `up`: so far over it. Over its sides and its foot it falls in folds, at the corners in a point."""

    def __init__(self, half, foot, top, r=0.085, seed=2):
        self.half, self.foot, self.top, self.r = half, foot, top, r
        self.f, self.g, self.h = ripple(seed, 0.3, 0.9), ripple(seed + 9, 0.2, 0.5), ripple(seed + 5, 0.24, 0.6)          # no fold narrower than its lines can follow

    def bare(self, s, t):
        r, a, far = self.r, self.half - self.r, self.foot - self.r
        p, q = max(0.0, abs(s) - a), max(0.0, t - far)
        rho, phi = (p ** 4 + q ** 4) ** 0.25, math.atan2(q, p)
        side = 1 if s > 0 else -1
        low = min(rho / r, math.pi / 2)
        rest = max(0.0, rho - r * math.pi / 2)
        over, drop = r * math.sin(low) + 0.045 * rest, r * (1 - math.cos(low)) + rest
        # Hanging down it falls in folds; the corner has cloth to spare.
        fall, fold = smooth(0.02, 0.22, rest), 0.0
        for run, much in ((t, math.cos(phi) ** 2), (3.1 + s, math.sin(phi) ** 2)):
            fold += fall * much * (0.013 * math.sin(run * 17 + 2 * self.h(run, side)) + 0.01 * self.h(run + 4, rho + side))
        spare = math.sin(2 * phi) if p and q else 0.0
        over += fold + rest * spare * (0.16 + 0.06 * math.sin(6 * phi + side))
        x = side * (min(abs(s), a) + over * math.cos(phi) * (p > 0))
        z = -(min(t, far) + over * math.sin(phi) * (q > 0))
        on = 1 - smooth(0.0, 0.12, rho)
        u = min(1.0, abs(s) / self.half)
        y = self.top + 0.032 * (1 - u ** 4) + 0.026 * self.f(s, t) * (0.3 + 0.7 * on) + 0.008 * self.g(s, t) * on - drop
        return np.array((x, y, z))

    def at(self, s, t, up=0.0):
        p = self.bare(s, t)
        if not up:
            return p
        e = 0.012
        n = np.cross(self.bare(s + e, t) - self.bare(s - e, t), self.bare(s, t + e) - self.bare(s, t - e))
        n = unit(n)
        return p + (n if n[1] > 0 or abs(n[1]) < 0.35 and n[0] * s + n[2] * (self.foot - 1) * -1 > 0 else -n) * up


def table_of(points):
    """Normals of a table of points, as the cloth runs through them."""
    g = np.asarray(points, float)
    return g, unit(np.cross(np.gradient(g, axis=0), np.gradient(g, axis=1)))


def spread(k, g, S, mat, out, color=None, strips=None):
    """A cloth through a table of points, each with its own place in the weave; `out`: a point under it. `strips`: (from, to, material,
    colour) for the rows of the table where it is woven in several."""
    g, n = table_of(g)
    if ((g - np.asarray(out, float)) * n).sum() < 0:
        n = -n
    S = np.asarray(S, float)
    for a, b, mat, color in strips or [(0, len(g) - 1, mat, color)]:
        p, m, t = (v[a:b + 1].reshape(-1, v.shape[-1]) for v in (g, n, S))
        F = np.asarray(grid(np.arange(len(p)).reshape(b + 1 - a, -1)))
        F = F[np.linalg.norm(np.cross(p[F[:, 1]] - p[F[:, 0]], p[F[:, 2]] - p[F[:, 0]]), axis=1) > 1e-10]
        kept, F = np.unique(F, return_inverse=True)                                  # where lines fall together, as in a corner's hem, there is no cloth
        k.add(p[kept], m[kept], t[kept], F.reshape(-1, 3), mat, color, raw=True)


# ---------------------------------------------------------------- the wide bed
def bed180(k, w, d, h, under="linen_white2", throw="knit_cream", accent="linen_clay", head="cloth_dove"):
    """A wide low bed of oiled walnut boards: a head in soft upright channels, a full duvet woven in white, slate and taupe stripes
    and turned down at its top, a thick knitted throw over its foot."""
    hw, l = w / 2 - 0.02, d - 0.05
    with k.at(0, 0, d / 2):
        # The box it lies on, set back at the floor.
        k.box(-hw + 0.06, hw - 0.06, 0.0, 0.07, -l + 0.07, -0.09, "gap", r=0)
        for s in (-1, 1):
            k.box(s * (hw - 0.014) - 0.014, s * (hw - 0.014) + 0.014, 0.055, 0.3, -l + 0.0285, -0.09, "walnut_box", r=0.004, grain="z")
        k.box(-hw, hw, 0.055, 0.3, -l, -l + 0.028, "walnut_box", r=0.004, grain="x")
        k.cushion(-hw + 0.012, hw - 0.012, 0.285, 0.5, -l + 0.012, -0.095, under, r=0.055, mid=4, seg=3)

        # Its head: one padded board, sewn through from top to bottom.
        n, m, wide, tall = 11, 6, w + 0.06, 1.02
        up = [(0.06, 0.0), (0.3, 0.0), (0.62, 0.0), (0.86, 0.0), (0.95, 0.012), (0.99, 0.034), (1.01, 0.06), (tall, 0.092)]
        g = []
        for i in range(-2, n * m + 3):
            c, e = i / m % 1, min(max(i, 0), n * m)
            x = -wide / 2 + wide * e / (n * m)
            bulge = 0.032 * math.sin(math.pi * c) ** 0.55 if i == e else 0.0
            side = 0.03 * max(0.0, 1 - (wide / 2 - abs(x)) / 0.05) ** 2
            row = []
            for y, b in up:
                z = -0.062 - bulge * max(0.0, 1 - 10 * b) + b + side
                if i != e:                                                       # round its sides, back to the wall
                    x = math.copysign(wide / 2 + 0.004, x)
                    z = z * 0.5 if i in (-1, n * m + 1) else 0.0
                row.append((x * (1 - 0.02 * max(0.0, (y - 0.93) / 0.09) ** 2), y - 0.006 * (1 - math.sin(math.pi * c) ** 0.5) * (y > 0.9), min(0.0, z)))
            g.append(row)
        S = [[(p[0] + 4, p[1] + 4) for p in row] for row in g]
        spread(k, g, S, head, (0, 0.5, 1))

        lie = Laid(hw + 0.012, l + 0.012, 0.545)
        drop, t0 = 0.31, 0.6                                                     # how far it hangs, where it is turned down
        reach = hw + 0.012 + drop
        bands = ((under, "#eceae4"), ("linen_grey", "#747b86"), (under, "#eceae4"), ("linen_grey", "#8d7c69"))
        each = 0.0655

        def edge(a, top):
            """From one hem to the other: close together where it bends."""
            b = hw - 0.073
            way = [*np.linspace(0, b, a + 1), *(b + v for v in ROUNDED), *np.linspace(b + 0.235, top, 4)]
            return np.array([-v for v in way[::-1]] + way[1:])

        def hemmed(s, t, smax, tmax, r=0.016, cut=0.13):
            """A place on the cover, the lower corners of which are cut round; past its edge the cloth is turned in under it."""
            past, side = max(0.0, abs(s) - smax, t - tmax), math.copysign(1.0, s)
            sc, tc = min(abs(s), smax), min(t, tmax)
            a, b = max(0.0, (sc - smax) / cut + 1), max(0.0, (tc - tmax) / cut + 1)
            u, v = a * math.sqrt(1 - b * b / 2), b * math.sqrt(1 - a * a / 2)
            sc, tc = side * (sc + (u - a) * cut), tc + (v - b) * cut
            p = lie.at(sc, tc)
            if not past:
                return p
            e, a = 0.01, past / r
            way = unit(lie.at(sc + side * e * u, tc + e * v) - p)
            out = p - (min(max(p[0], 0.12 - hw), hw - 0.12), p[1], min(max(p[2], 0.12 - l), 0.0))           # straight away from the bed, whatever the fold there
            return p - unit(out) * r * (1 - math.cos(a)) + way * r * math.sin(a)
        tuck = [0.016 * v for v in (0.8, 1.57, 2.4, 3.1)]
        end = l + 0.012 + 0.2
        far = l + 0.012 - 0.085
        ss = np.concatenate([[-reach - v for v in tuck[::-1]], edge(11, reach), [reach + v for v in tuck]])
        ts = np.array([*np.linspace(t0, far, 22), *(far + v for v in ROUNDED), far + 0.225, end, *[end + v for v in tuck]])

        def woven(at, lo, hi, mid):
            """The lines of the table and the stripes between them: a stripe's two edges are lines of their own."""
            cuts = [mid + (j + 0.5) * each for j in range(-60, 60) if lo < mid + (j + 0.5) * each < hi]
            at = sorted([v for v in at if min(abs(v - c) for c in cuts) > 0.35 * each or v < lo or v > hi] + cuts)
            ends = [0, *[at.index(c) for c in cuts], len(at) - 1]
            return np.array(at), [(a, b, *bands[round((at[a] + at[b]) / 2 / each - mid / each) % 4 if 0 < a and b < len(at) - 1 else 0]) for a, b in zip(ends, ends[1:])]
        way, strips = woven(ts, t0 + 0.02, end - 0.02, t0)
        spread(k, [[hemmed(s, t, reach, end) for s in ss] for t in way], [[(s + 4, t + 4) for s in ss] for t in way], None, (0, 0.2, -l / 2), strips=strips)

        # Turned back at the top: its white side, as thick as the duvet is.
        back, thick = 0.27, 0.042
        prof = [(0.03, 0.0), (0.004, 0.003), (-0.013, 0.012), (-0.018, 0.022), (-0.012, 0.033), (0.006, 0.041), (0.05, thick), (0.11, thick), (0.17, thick - 0.002), (back - 0.035, thick - 0.005), (back - 0.012, 0.027), (back, 0.014), (back - 0.006, -0.002)]
        soft = ripple(8, 0.2, 0.6)
        rows = []
        for s in ss[4:-4]:
            thin = math.sqrt(max(0.0, 1 - max(0.0, (abs(s) - reach + 0.05) / 0.05) ** 2)) * 0.96 + 0.04
            wave = 0.012 * soft(s, 2.0)
            rows.append([lie.at(s, t0 + a * (1 if a < 0.1 else 1 + wave * 4) + wave, max(-0.002, b) * thin * (1 + 0.16 * soft(s, a + 5))) for a, b in prof])
        spread(k, rows, [[(s + 4, a + 4) for a, _ in prof] for s in ss[4:-4]], under, (0, 0.2, -l / 2))

        # Pillows: two to sleep on against the head, two of natural linen against those, a small one against these.
        def lay(x, y, z, turn, lean, size, mat, seed, color=None, **more):
            with k.at(x, y, z, turn=turn, tilt=lean):
                sewn(k, *size, mat, color, seed, soft=6.0, full=2.5, thin=0.42, net=11, cord=False, **more)
        for i, s in enumerate((-1, 1)):
            lay(s * hw / 2, 0.707, -0.202, (2, -3)[i], 17, (0.74, 0.5, 0.2), under, 21 + i)
            lay(s * hw / 2 + 0.015, 0.675, -0.392, (-3, 2)[i], 30, (0.68, 0.45, 0.18), under, 31 + i, "#cfc6b4")
        lay(0.05, 0.73, -0.51, 4, 38, (0.56, 0.32, 0.15), accent, 41)

        # The throw over its foot, pulled a little askew.
        a0, a1 = -hw - 0.24, hw + 0.38
        bunch = ripple(12, 0.5, 1.4)

        def knit(s, v):
            """`v` from 0, its edge towards the head, to 1."""
            t = l - 0.52 + 0.05 * math.sin(1.3 * s + 0.6) + 0.012 * bunch(s * 3, 1) + (0.4 + 0.035 * bunch(s * 2, 4)) * v
            ridge = sum(a * math.exp(-((v - c - 0.06 * bunch(s * 1.6, q)) / b) ** 2) * (0.65 + 0.5 * bunch(s * 2.2, q + 7)) for q, (c, a, b) in enumerate(((0.2, 0.022, 0.075), (0.47, 0.028, 0.09), (0.76, 0.019, 0.07))))
            return t, 0.018 + max(0.0, ridge)
        mid = np.linspace(0.0, 1.0, 17)
        vs = [(0.0, 0.0), (-0.012, 0.35), (-0.012, 0.75), *[(v, 1.0) for v in mid], (1.012, 0.75), (1.012, 0.35), (1.0, 0.0)]
        across = np.concatenate([[a0 + 0.1 * i for i in range(3)], edge(9, hw + 0.05)[3:-3], [a1 - 0.1 * i for i in range(3, -1, -1)]])
        across = np.unique(np.round(across[(across >= a0) & (across <= a1)], 4))
        rows = []
        for s in across:
            row = []
            for v, b in vs:
                t, over = knit(s, min(1.0, max(0.0, v)))
                row.append(lie.at(s, t + (v - min(1.0, max(0.0, v))) * 0.6, over * b))
            rows.append(row)
        spread(k, rows, [[(s + 4, v * 0.42 + 4) for v, _ in vs] for s in across], throw, (0, 0.2, -l / 2))
        rnd = np.random.default_rng(5)
        for s, way in ((a0, -1), (a1, 1)):
            for i in range(17):
                t, over = knit(s, (i + 0.5) / 17)
                a, b = lie.at(s, t, over - 0.003), lie.at(s + way * 0.03, t, over - 0.003)
                down = unit(b - a)
                lean = np.array((0, 0, rnd.uniform(-0.3, 0.3)))
                long = rnd.uniform(0.05, 0.065)
                k.sweep([a - down * 0.006, a + down * 0.012, a + (down + lean) * long * 0.6, a + (down + lean) * long], 0.0046, throw, sides=4, scale=[0.8, 1.0, 0.8, 1.1])


# ---------------------------------------------------------------- the corner sofa
def draped(k, lie, half, back, drop, mat, color=None, seed=2, askew=0.045, t=0.012, under=(0, 0, 0)):
    """A thick throw pulled lengthwise over the front of a seat and gathered in soft ridges. `lie(x, q)`: the place `q` metres over the
    edge along the cloth (less than 0: back on the seat) and which way is out there. It runs from `back` to `drop`, `half` to each side."""
    bunch = ripple(seed, 0.3, 1.0)
    ridges = ((-0.68, 0.013, 0.16), (-0.24, 0.021, 0.2), (0.27, 0.017, 0.17), (0.71, 0.015, 0.15))

    def at(v, b, q):
        e = min(1.0, max(-1.0, v))
        x = askew * math.sin(2.4 * q + 0.5) + half * (1 + 0.07 * bunch(q * 1.3, 3)) * v
        high = sum(a * math.exp(-((e - c - 0.13 * bunch(q * 1.5, i)) / s) ** 2) * (0.65 + 0.5 * bunch(q * 1.8, i + 7)) for i, (c, a, s) in enumerate(ridges))
        p, n = lie(x, q)
        return p + n * (t + max(0.0, high) * (1 + 0.5 * max(0.0, q / drop))) * b
    vs = [(-1, 0.0), (-1.02, 0.35), (-1.02, 0.78), *[(v, 1.0) for v in np.linspace(-0.985, 0.985, 19)], (1.02, 0.78), (1.02, 0.35), (1, 0.0)]
    qs = np.concatenate([np.linspace(back, 0.0, 9), np.linspace(0.0, 0.1, 7)[1:], np.linspace(0.1, drop, 7)[1:]])
    spread(k, [[at(v, b, q) for v, b in vs] for q in qs], [[(q + 4, v * half + 4) for v, _ in vs] for q in qs], mat, under, color)
    rnd = np.random.default_rng(seed)
    for q, way in ((back, -1), (drop, 1)):
        for v in np.linspace(-0.95, 0.95, 19):
            a, b = at(v, 0.6, q), at(v, 0.6, q - way * 0.03)
            on, long = unit(a - b), rnd.uniform(0.05, 0.065)
            side = np.array((rnd.uniform(-0.25, 0.25), 0, 0))
            end = a + (on + side) * long
            if way < 0:
                end[1] = lie(end[0], q - long)[0][1] + 0.0045                     # those on the seat lie down
            k.sweep([a - on * 0.006, a + on * 0.012, (a + end) / 2 + (0, 0.001, 0), end], 0.0044, mat, sides=4, scale=[0.8, 1.0, 0.8, 1.1], color=color)


def lsofa(k, seam, w, d, h):
    """A low sofa of looped wool, all soft blocks: a back along the wall, a deep seat, at its right end a long seat beside a broad arm
    that runs its whole depth. Two cushions in each corner, a knitted throw over the long seat's end. `seam`: draws a seat's piping."""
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
        seam(k, p + 0.006, q - 0.006, zb - deep - 0.003, zb - back - 0.002, 0.341, m, 0.056)
    k.cushion(a - chaise + 0.003, a - 0.003, 0.262, 0.42, zf - 0.006, zb - back + 0.01, m, r=0.058, mid=7, puff=0.014, seg=4)
    seam(k, a - chaise + 0.006, a - 0.006, zf - 0.003, zb - back - 0.002, 0.341, m, 0.056)
    mid = (x0 + a) / 2
    for p, q in ((x0, mid), (mid, a)):
        k.cushion(p + 0.002, q - 0.002, 0.035, h - 0.05, zb - back, zb, m, r=0.075, mid=5, puff=0.01, seg=3)
    k.cushion(a + 0.002, x1, 0.035, 0.6, zf, zb, m, r=0.075, mid=5, puff=0.01, seg=3)
    # Loose ones: a large one of linen in each corner, a smaller one leaning against it.
    for x, y, z, turn, lean, roll, size, mat, color, seed, soft in (
            (x0 + 0.36, 0.654, 0.478, 8, 17, 3, (0.5, 0.48, 0.18), "linen_natural", "#cfc6b4", 3, 9), (x0 + 0.68, 0.605, 0.356, -10, 25, -4, (0.42, 0.4, 0.17), "knit_sage", None, 5, 7),
            (a - 0.3, 0.651, 0.479, -6, 17, -2, (0.5, 0.48, 0.18), "cloth_mist", None, 7, 9), (a - 0.42, 0.555, 0.299, 7, 30, 3, (0.5, 0.3, 0.145), "linen_clay", None, 9, 7)):
        with k.at(x, y, z + zb - 0.825, turn=turn, tilt=lean, roll=roll):
            sewn(k, *size, mat, color, seed, soft=soft, net=12)
    # The throw, over the front of the long seat.
    cx, hx, ze, r, cz, hz = a - chaise / 2, chaise / 2 - 0.003, zf - 0.006, 0.058, (zf + zb - back + 0.004) / 2, (zb - back + 0.016 - zf) / 2

    def lie(x, q):
        u = min(max(q, 0.0) / r, math.pi / 2)
        z = ze + r - min(q, 0.0) - r * math.sin(u)
        puff = 0.014 * max(0.0, 1 - (x / hx) ** 2) * max(0.0, 1 - ((z - cz) / hz) ** 2)
        y = 0.42 + puff - r * (1 - math.cos(u)) - max(0.0, q - r * math.pi / 2)
        return np.array((x, y, z)), np.array((0, math.cos(u), -math.sin(u)))
    with k.at(cx - 0.05, 0, 0):
        draped(k, lie, 0.215, -0.6, 0.33, "knit_grey", under=(0, 0.1, zf + 0.5))


# ---------------------------------------------------------------- rugs
def fans(k, flat, w, d):
    """A large flat rug of wool in sand with three wide fans of thin broken arcs over it, tufted a hair higher in taupe. `flat`: draws a
    plain rug."""
    wool, rnd = "rug_sand", np.random.default_rng(12)
    flat(k, w, d, wool, color="#c4b8a5")
    f, g = ripple(5, 0.5, 1.6), ripple(3, 0.3, 0.9)                                 # the first as in the plain rug, which they lie on
    inside, taken, step = box(-w / 2 + 0.03, -d / 2 + 0.03, w / 2 - 0.03, d / 2 - 0.03), Polygon(), 0.074
    for x, z, r0, r1, a0, a1 in ((-0.98, 0.3, 0.26, 1.12, -2.0, 1.45), (1.1, -0.75, 0.26, 1.06, 1.75, 4.5), (0.72, 1.62, 0.3, 1.14, -3.05, -0.35)):
        for r in np.arange(r0, r1, step):
            a = a0 + rnd.uniform(0.0, 0.25) / r
            while a < a1:
                b = min(a + (rnd.uniform(0.06, 0.16) if rnd.random() < 0.3 else rnd.uniform(0.22, 0.62)) / r, a1)
                long = (b - a) * r
                path = np.array([(x + e * math.cos(q), z + e * math.sin(q)) for q in np.linspace(a, b, max(4, round(long / 0.035) + 1)) for e in [r + 0.006 * g(r * 3, q * r)]])
                room = LineString(path).buffer(0.016)
                if long > 0.05 and inside.contains(room) and not taken.intersects(room):
                    on = unit(np.gradient(path, axis=0))
                    s = np.linspace(0.02, 0.98, len(path))
                    half = rnd.uniform(0.0052, 0.0078) * np.sin(np.pi * s) ** 0.16 * np.array([1 + 0.3 * g(*(p * 3)) for p in path])
                    sides = np.array([(p[0] - n[1] * h * m, p[1] + n[0] * h * m) for p, n, h in zip(path, on, half) for m in (-1, 1)])
                    k.add([(u, 0.0149 + 0.0012 * f(u, v), v) for u, v in sides], [(0, 1, 0)] * len(sides), sides + 4, grid(np.arange(len(sides)).reshape(-1, 2)), wool, "#877b6e" if rnd.random() < 0.3 else "#9a8d7e", raw=True)
                a = b + rnd.uniform(0.02, 0.06) / r
        taken = taken.union(Polygon([(x, z)] + [(x + (r1 + 0.05) * math.cos(a), z + (r1 + 0.05) * math.sin(a)) for a in np.linspace(a0, a1, 40)]))


def shag(k, w, d, t=0.019, color="#7b7d82"):
    """A rug of thick loose wool, all in one grey: yarns a little lighter and a little darker than each other (drawn by fineFurniture.ts),
    the outermost of them sticking out along its edge, so that it doesn't end in a ruled line."""
    f, g = ripple(5, 0.5, 1.6), ripple(6, 0.12, 0.3)
    rnd = np.random.default_rng(4)
    nu, nv = round(w / 0.1), round(d / 0.1)
    top = lambda x, z: t + 0.0014 * f(x, z) + 0.0016 * g(x, z)
    lines = lambda n, e: np.concatenate([[-e / 2, -e / 2 + 0.003, -e / 2 + 0.012], np.linspace(-e / 2 + 0.05, e / 2 - 0.05, n - 1), [e / 2 - 0.012, e / 2 - 0.003, e / 2]])
    xs, zs = lines(nu, w), lines(nv, d)

    def at(x, z):
        inside = min(w / 2 - abs(x), d / 2 - abs(z))                                # rounded off to its edge, which wanders a little
        wave = 0.004 * g(x * 1.3 + 2, z * 1.3)
        return x + wave * (abs(x) > w / 2 - 0.02), -0.001 + top(x, z) * math.sqrt(max(0.0, 1 - max(0.0, 1 - inside / 0.014) ** 2)), z + wave * (abs(z) > d / 2 - 0.02)
    spread(k, [[at(x, z) for z in zs] for x in xs], [[(x + 4, z + 4) for z in zs] for x in xs], "rug_fleck", (0, -3, 0), color)
    tones = ("#74767b", "#808288", "#827f79")
    yarns = {c: ([], [], [], []) for c in tones}
    for side, long in ((0, d), (1, w), (2, d), (3, w)):                              # ends of wool out of its side, at every height
        for i in range(round(long / 0.008)):
            a, out = -long / 2 + 0.006 + (i + rnd.random()) * (long - 0.012) / round(long / 0.008), side * math.pi / 2
            e = ((w if side % 2 == 0 else d) / 2) - 0.0035
            x, z, turn = math.cos(out) * e - math.sin(out) * a, math.sin(out) * e + math.cos(out) * a, out + rnd.normal(0, 0.55)
            P, N, S, F = yarns[tones[rnd.choice(3, p=(0.4, 0.38, 0.22))]]
            c, s, far, half, y = math.cos(turn), math.sin(turn), rnd.uniform(0.007, 0.0135), rnd.uniform(0.0011, 0.0016), t * rnd.uniform(0.2, 0.78)
            b = len(P)
            for q, fall in ((0.0, 0.0), (0.55, 0.0005), (1.0, rnd.uniform(0.002, 0.005))):
                for m in (-1, 1):
                    P.append((x + c * far * q - s * half * m, max(0.0009, y - fall), z + s * far * q + c * half * m)), N.append((c * 0.3 - s * 0.5 * m, 1, s * 0.3 + c * 0.5 * m)), S.append((q * far, m * half + half))
            F += [(b, b + 1, b + 3), (b, b + 3, b + 2), (b + 2, b + 3, b + 5), (b + 2, b + 5, b + 4)]
    for c, (P, N, S, F) in yarns.items():
        k.add(P, N, S, F, "felt", c)


# ---------------------------------------------------------------- what stands on a table
def thrown_bowl(k, r=0.15, h=0.066, mat="ceramic_sand", color=None, seed=3):
    """A low wide bowl thrown by hand: its wall a little uneven, its rim not quite round nor quite level."""
    f = ripple(seed, 0.1, 0.3)
    out = [(0.0, 0.0), (0.36, 0.0), (0.4, 0.003), (0.42, 0.06), (0.62, 0.2), (0.82, 0.48), (0.95, 0.8), (1.0, 0.97), (0.995, 1.0), (0.975, 1.0), (0.955, 0.965), (0.9, 0.78), (0.77, 0.47), (0.56, 0.22), (0.3, 0.12), (0.0, 0.1)]
    n = 40
    g = []
    for i in range(n + 1):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        g.append([(r * q * c * (1 + 0.022 * f(c * 0.2, s * 0.2) * y), h * y * (1 + 0.07 * f(c * 0.2 + 1, s * 0.2) * y), r * q * s * (1 + 0.022 * f(c * 0.2, s * 0.2) * y)) for q, y in out])
    g, N = np.array(g), None
    N = unit(np.cross(np.gradient(g, axis=0), np.gradient(g, axis=1)))
    N[0] = N[-1] = unit(N[0] + N[-1])
    N[:, 0], N[:, -1] = (0, -1, 0), (0, 1, 0)
    if (N[:, 5] * g[:, 5]).sum() < 0:
        N[:, 1:-1] *= -1
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(out) * (r, h), axis=0).T))])
    S = [[(a * r * 2 * math.pi / n, v) for v in run] for a in range(n + 1)]
    k.add(g.reshape(-1, 3), N.reshape(-1, 3), np.array(S).reshape(-1, 2), grid(np.arange(g.shape[0] * g.shape[1]).reshape(g.shape[:2])), mat, color)


def pear(k, s=1.0, color="#a3a05c"):
    """A pear standing on its foot, its stalk bent."""
    prof = [(0, 0.003), (0.014, 0.0), (0.027, 0.006), (0.0345, 0.02), (0.036, 0.034), (0.0325, 0.05), (0.0245, 0.066), (0.0175, 0.079), (0.0135, 0.089), (0.009, 0.096), (0, 0.0975)]
    k.lathe([(a * s, b * s) for a, b in prof], "leaf_pale", 20, hard=2.0, color=color)
    T.bent(k, [(0, 0.094 * s, 0), (0.0015, 0.106 * s, 0.001), (0.007, 0.118 * s, 0.003)], 0.0014, "twig", 3, 5)


def oval220(k, milled, eucalyptus, w, d, h):
    """An oval table: a dark walnut top, thin at its edge, a groove round in it (drawn by fineFurniture.ts for this table's size: cut in, it
    broke into dashes from across the room); its foot one long round column. Along it a runner of natural linen, on that stems in a tall
    glass, a candle in another and a low bowl with pears."""
    t, e = "walnut_top", h - 0.045
    assert (w, d) == (2.2, 1.1)
    prof = [(d / 2, e), (0.3, e), (0.2, e), (0.04, h - 0.021), (0.003, h - 0.0135), (0.0, h - 0.0105), (0.0, h - 0.004), (0.0032, h), (0.08, h), (0.18, h), (0.28, h), (0.4, h), (d / 2, h)]
    milled(k, w, d, prof, [t] * 8 + ["walnut_groove"] * 4, n=40, m=8)
    foot = [(0.02, 0.0), (0.02, 0.018), (0.0, 0.018), (0.0, 0.1), (0.0, 0.3), (0.0, 0.52), (0.0, e)]
    milled(k, w * 0.43, d * 0.4, foot, ["gap", "gap", *["walnut_foot"] * 4], n=26, m=4)
    with k.at(0.12, h + 0.0012, 0.02):
        with k.into(k.group + ":glass"):
            k.lathe([(0, 0.0), (0.05, 0.0), (0.054, 0.006), (0.047, 0.14), (0.043, 0.21), (0.047, 0.24), (0.0445, 0.24), (0.0405, 0.21), (0.0445, 0.14), (0.05, 0.012), (0, 0.01)], "glass", 32, hard=0.7)
        eucalyptus(k, 0.23)
    with k.at(-0.2, h + 0.0012, -0.1):
        with k.into(k.group + ":glass"):
            k.lathe([(0, 0), (0.036, 0), (0.038, 0.004), (0.038, 0.075), (0.0355, 0.075), (0.0355, 0.008), (0, 0.007)], "glass", 28, hard=0.7)
        k.lathe([(0, 0.008), (0.033, 0.008), (0.033, 0.045), (0.028, 0.0485), (0, 0.046)], "wax", 24, hard=0.9)
        T.dowel(k, (0, 0.046, 0), (0.001, 0.058, 0), 0.0008, "black_wood", 4)
    l, b = 1.34, 0.36
    f = ripple(7, 0.16, 0.6)
    at = lambda u, v: ((u - 0.5) * l, h + 0.0016 + 0.0011 * f((u - 0.5) * l, v * b) * min(1.0, 12 * min(u, 1 - u), 6 * min(v, 1 - v)), (v - 0.5) * b + 0.002 * f(u * 2, 3))
    lines = [box(x / l, 0, y / l, 1) for a, c in ((0.045, 0.052), (0.06, 0.078)) for x, y in ((a, c), (l - c, l - a))]
    parts = [(q, "linen_clay", None) for q in lines] + [(WHOLE.difference(unary_union(lines)), "linen_natural", "#d8c9b2")]
    pieced(k, at, parts, np.linspace(0, 1, 17), np.linspace(0, 1, 6), (l, b), (0, h - 9, 0))
    for v in (0.0, 1.0):                                                             # its thickness, seen from a chair
        edge = [at(u, v) for u in np.linspace(0, 1, 17)]
        k.sheet(lambda a, c: (edge[round(a * 16)][0], h + (edge[round(a * 16)][1] - h) * c, edge[round(a * 16)][2]), 16, 1, "linen_natural", out=(0, h, 0), color="#d8c9b2")
    for u in (0.0, 1.0):
        edge = [at(u, v) for v in np.linspace(0, 1, 6)]
        k.sheet(lambda a, c: (edge[round(a * 5)][0], h + (edge[round(a * 5)][1] - h) * c, edge[round(a * 5)][2]), 5, 1, "linen_natural", out=(0, h, 0), color="#d8c9b2")
    with k.at(0.47, h + 0.0012, -0.015):
        thrown_bowl(k)
        for x, z, lean, turn, s in ((-0.036, 0.022, 8, 20, 1.0), (0.041, 0.03, -12, 140, 0.95), (0.008, -0.043, 15, 260, 1.04)):
            with k.at(x, 0.011, z, turn=turn, tilt=lean):
                pear(k, s)
