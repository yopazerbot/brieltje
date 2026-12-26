"""The riding horse's tack, laid on its body in clay (tools/horse_shape.py), for tools/horse_fine.py: a jumping saddle with its
flaps, a quilted cloth, a girth, stirrups on leathers, and a bridle with a loose-ring bit. No maker's.

Every piece starts from the skin itself (the field is asked where it is and which way it faces), so nothing floats and
nothing cuts in. The seat, the irons and the bit's rings are where the first horse had them (tools/horse.py): who rides
sits, stands and holds the reins there. Modelled for its left side and mirrored.

Its points carry a place in metres along and across the piece (for stitches and quilting), and four numbers: which
material (KINDS), how far from the piece's edge (over EDGE), a shade of its own, and how open to the sky.
"""
import math

import numpy as np

from clay import spline, step, unit
from horse_shape import at, head_at

KINDS = {"leather": 0, "cloth": 1, "metal": 2, "rubber": 3, "seat": 4}
EDGE = 0.03  # m
UP = np.array((0.0, 1.0, 0.0))
X = np.array((1.0, 0.0, 0.0))
A_WAY, B_WAY = (unit(np.subtract(head_at(1, 0), head_at(0, 0))), unit(np.subtract(head_at(0, 1), head_at(0, 0))))
# The first horse's: the deepest line of the seat (u, h), the iron, the bit's ring.
SEAT = [(-0.21, 1.745), (-0.17, 1.718), (-0.11, 1.678), (-0.03, 1.650), (0.05, 1.643), (0.14, 1.66), (0.22, 1.69), (0.28, 1.725), (0.31, 1.738)]
IRON = np.array((0.326, 0.0, 0.1825))
RING = np.array((0.066, 1.467, 1.3604))


def keys(table):
    """A smooth curve through (where, how much)."""
    t = np.array(table, dtype=float)
    line = spline(t, 12)
    return lambda x: np.interp(x, line[:, 0], line[:, 1])


class Part:
    def __init__(self):
        self.co, self.n, self.tri, self.uv, self.look, self.bone = [], [], [], [], [], []
        self.count = 0

    def put(self, co, n, tri, uv, kind, edge, bone, shade=0.5):
        k = len(co)
        self.tri.append(np.asarray(tri) + self.count)
        self.co.append(np.asarray(co, dtype=float))
        self.n.append(unit(n))
        self.uv.append(np.asarray(uv, dtype=float))
        self.look.append(np.stack([np.full(k, float(KINDS[kind])), np.clip(np.broadcast_to(edge, k) / EDGE, 0, 1), np.full(k, shade)], axis=1))
        self.bone += [bone] * k if isinstance(bone, (str, type(None))) else list(bone)
        self.count += k

    def sheet(self, base, way, thick, kind, bone, rim=(1, 1, 1, 1), shade=0.5, wrap=False):
        """A piece of leather or cloth: rows of places on what it lies on, the way out of there, how thick; `rim`: which of
        its first row, last row, first column and last column are edges one sees (the others meet its mirrored half)."""
        base, way = np.asarray(base, dtype=float), unit(way)
        r, c = base.shape[:2]
        top = base + way * (np.asarray(thick)[..., None] if np.ndim(thick) else thick)
        for on, row in zip(rim, (top[0], top[-1], top[:, 0], top[:, -1])):
            if not on and np.abs(row[:, 0]).max() < 0.012 and not wrap:
                row[:, 0] = 0  # where it meets its mirrored half
        if wrap:
            d0 = np.roll(top, -1, 0) - np.roll(top, 1, 0)
        else:
            d0 = np.gradient(top, axis=0)
        d1 = np.gradient(top, axis=1)
        n = unit(np.cross(d0, d1))
        flip = np.einsum("ijk,ijk->", n, way) < 0
        n = -n if flip else n
        n[np.abs(top[..., 0]) < 1e-5, 0] = 0
        run = lambda a, ax: np.concatenate([np.zeros_like(np.take(a, [0], ax))[..., 0], np.cumsum(np.linalg.norm(np.diff(a, axis=ax), axis=-1), axis=ax)], axis=ax)
        s, t = run(top, 0), run(top, 1)
        far = np.full((r, c), 1.0)
        for on, d in zip(rim, (s, s[-1:] - s, t, t[:, -1:] - t)):
            if on:
                far = np.minimum(far, d)
        idx = np.arange(r * c).reshape(r, c)
        quads = []
        for i in range(r if wrap else r - 1):
            i2 = (i + 1) % r
            for j in range(c - 1):
                quads.append((idx[i, j], idx[i2, j], idx[i2, j + 1], idx[i, j + 1]))
        q = np.array(quads)
        tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
        tri = tri[:, ::-1] if flip else tri
        uv = np.stack([s, t - t[:, -1:] / 2], axis=-1).reshape(-1, 2)
        bones = bone if isinstance(bone, (str, type(None))) else [b for b in bone for _ in range(c)]
        T = np.broadcast_to(np.asarray(thick, dtype=float), (r, c))
        self.put(top.reshape(-1, 3), n.reshape(-1, 3), tri, uv, kind, far.reshape(-1), bones, shade)
        # Its rounded edges.
        sides = [(idx[0, :], idx[1, :], rim[0]), (idx[-1, :], idx[-2, :], rim[1]), (idx[:, 0], idx[:, 1], rim[2]), (idx[:, -1], idx[:, -2], rim[3])]
        for k, (line, inner, on) in enumerate(sides):
            if not on or (wrap and k < 2):
                continue
            p, m = top.reshape(-1, 3)[line], n.reshape(-1, 3)[line]
            o = p - top.reshape(-1, 3)[inner]
            o = unit(o - m * np.einsum("ij,ij->i", o, m)[:, None])
            th = T.reshape(-1)[line][:, None]
            rings = [(p, m), (p - m * th * 0.45 + o * np.minimum(th * 0.40, 0.004), o), (p - m * (th + 0.001) + o * np.minimum(th * 0.15, 0.002), unit(o - m * 0.4))]
            e = len(line)
            tr = []
            for a in range(2):
                for i in range(e if wrap else e - 1):
                    i2 = (i + 1) % e
                    tr += [(a * e + i, a * e + i2, (a + 1) * e + i2), (a * e + i, (a + 1) * e + i2, (a + 1) * e + i)]
            tr = np.array(tr)
            co = np.concatenate([x[0] for x in rings])
            nn = np.concatenate([x[1] for x in rings])
            f = np.cross(co[tr[:, 1]] - co[tr[:, 0]], co[tr[:, 2]] - co[tr[:, 0]])
            if np.einsum("ij,ij->", f, nn[tr].sum(axis=1)) < 0:
                tr = tr[:, ::-1]
            b = bones if isinstance(bones, (str, type(None))) else [bones[i] for i in line] * 3
            self.put(co, nn, tr, np.tile(uv[line], (3, 1)), kind, 0.0, b, shade)

    def strap(self, line, out, wide, thick, kind="leather", bone="Head", ends=(1, 1), wrap=False, shade=0.5, off=0.0):
        """A strap along places on the skin (rows), lying the way `out` says."""
        line, out = np.asarray(line, dtype=float), unit(out)
        t = unit(np.roll(line, -1, 0) - np.roll(line, 1, 0)) if wrap else unit(np.gradient(line, axis=0))
        side = unit(np.cross(t, out))
        out = np.cross(side, t)
        w = np.broadcast_to(np.asarray(wide, dtype=float), len(line))
        cols = np.array((-0.5, 0.0, 0.5))
        base = line[:, None] + side[:, None] * (w[:, None, None] * cols[None, :, None]) + out[:, None] * off
        self.sheet(base, np.repeat(out[:, None], 3, axis=1), thick, kind, bone, rim=(ends[0], ends[1], 1, 1), shade=shade, wrap=wrap)

    def tube(self, line, r, kind="metal", bone="Head", sides=6, wrap=False, flat=None, shade=0.5):
        line = np.asarray(line, dtype=float)
        t = unit(np.roll(line, -1, 0) - np.roll(line, 1, 0)) if wrap else unit(np.gradient(line, axis=0))
        ref = unit(np.cross(t[0], UP if abs(t[0] @ UP) < 0.9 else X))
        co, n = [], []
        R = np.broadcast_to(np.asarray(r, dtype=float), len(line))
        for p, w, rr in zip(line, t, R):
            ref = unit(ref - w * (ref @ w))
            b = np.cross(w, ref)
            for k in range(sides):
                a = k / sides * math.tau
                d = ref * math.cos(a) + b * math.sin(a)
                co.append(p + d * rr)
                n.append(d)
        m = len(line)
        tri = []
        for i in range(m if wrap else m - 1):
            for k in range(sides):
                a, b_, c, d = i * sides + k, i * sides + (k + 1) % sides, ((i + 1) % m) * sides + (k + 1) % sides, ((i + 1) % m) * sides + k
                tri += [(a, b_, c), (a, c, d)]
        co, n, tri = np.array(co), np.array(n), np.array(tri)
        f = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]])
        if np.einsum("ij,ij->", f, n[tri].sum(axis=1)) < 0:
            tri = tri[:, ::-1]
        self.put(co, n, tri, np.zeros((len(co), 2)), kind, EDGE, bone, shade)

    def buckle(self, p, out, along, w, h, bone="Head"):
        """A small metal frame with its tongue, on a strap."""
        out, along = unit(out), unit(along)
        side = np.cross(along, out)
        ring = [p + side * a * w + along * b * h + out * 0.0035 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        ring = [q for a, b in zip(ring, ring[1:] + ring[:1]) for q in (a * 0.85 + b * 0.15, a * 0.15 + b * 0.85)]
        self.tube(ring, 0.0016, "metal", bone, 4, wrap=True)
        self.tube([p - along * h + out * 0.004, p + out * 0.0052, p + along * h + out * 0.0045], 0.0011, "metal", bone, 4)

    def done(self):
        """Both sides: (places, normals, triangles, metres, look, bones)."""
        co, n, tri, uv, look = (np.concatenate(v) for v in (self.co, self.n, self.tri, self.uv, self.look))
        s = np.array((-1.0, 1, 1))
        other = [None if b is None else tuple((k[:-1] + "R" if k.endswith("L") else k, w) for k, w in b) if isinstance(b, tuple) else b[:-1] + "R" if b.endswith("L") else b for b in self.bone]
        return (np.concatenate([co, co * s]), np.concatenate([n, n * s]), np.concatenate([tri, tri[:, ::-1] + len(co)]), np.concatenate([uv, uv]),
                np.concatenate([look, look]), self.bone + other)


class Round:
    """The trunk's skin as rings round its middle: a place by how far ahead it is, and how far down its side or how high."""

    def __init__(self, clay, u0=-0.36, u1=0.56, nu=47, na=72, mid=1.25):
        self.clay = clay
        self.u, a = np.linspace(u0, u1, nu), np.linspace(0, math.pi, na)
        d = np.stack([np.sin(a), np.cos(a), 0 * a], axis=1)
        c = np.array([at(u, mid) for u in self.u])
        start = (c[:, None] + d[None] * 0.62).reshape(-1, 3)
        self.p = clay.land(start, np.tile(-d, (nu, 1))).reshape(nu, na, 3)
        self.p[:, 0, 0] = 0
        self.s = np.concatenate([np.zeros((nu, 1)), np.cumsum(np.linalg.norm(np.diff(self.p, axis=1), axis=2), axis=1)], axis=1)

    def far(self, u, s):
        """At `u` ahead, `s` metres down from the spine."""
        u, s = np.broadcast_arrays(np.asarray(u, dtype=float), np.asarray(s, dtype=float))
        out = np.zeros((*u.shape, 3))
        for i in np.ndindex(u.shape):
            f = np.clip((u[i] - self.u[0]) / (self.u[1] - self.u[0]), 0, len(self.u) - 1.001)
            k, f = int(f), f % 1
            q = [np.array([np.interp(s[i], self.s[m], self.p[m, :, x]) for x in range(3)]) for m in (k, k + 1)]
            out[i] = q[0] * (1 - f) + q[1] * f
        return out

    def down(self, u, h):
        """How far down from the spine its side is `h` high there."""
        u, h = np.broadcast_arrays(np.asarray(u, dtype=float), np.asarray(h, dtype=float))
        out = np.zeros(u.shape)
        for i in np.ndindex(u.shape):
            f = np.clip((u[i] - self.u[0]) / (self.u[1] - self.u[0]), 0, len(self.u) - 1.001)
            k, f = int(f), f % 1
            q = [np.interp(-h[i], -np.minimum.accumulate(self.p[m, :, 1]), self.s[m]) for m in (k, k + 1)]
            out[i] = q[0] * (1 - f) + q[1] * f
        return out

    def out(self, p, e=0.012):
        q = p.reshape(-1, 3)
        n = self.clay.slope(q, e)
        n[np.abs(q[:, 0]) < 1e-4, 0] = 0
        return unit(n).reshape(p.shape)


PAD, UNDER = 0.013, 0.004  # the cloth's thickness, and how far off the skin it begins


def edges(n, near):
    """Steps from 0 to 1 with one close to each end: `near` as a part of the whole."""
    return np.concatenate([[0, near], np.linspace(near, 1 - near, n)[1:-1], [1 - near, 1]])


# The cloth: how far down its lower edge is, and its front and back edge (u) by how far down that way.
LOW = 1.085
FRONT, BACK = keys([(0, 0.372), (0.25, 0.392), (0.5, 0.424), (0.75, 0.438), (0.9, 0.420), (1.0, 0.360)]), keys([(0, -0.272), (0.3, -0.283), (0.7, -0.272), (0.88, -0.255), (0.96, -0.225), (1.0, -0.170)])


def cloth(part, body):
    low, front, back = LOW, FRONT, BACK
    T, C = np.concatenate([[0, 0.03, 0.07, 0.12], np.linspace(0.18, 0.93, 9), [0.975, 1.0]]), edges(12, 0.02)
    u = np.array([[front(t) + (back(t) - front(t)) * c for c in C] for t in T])
    s = body.down(u, np.full(u.shape, low)) * T[:, None]
    p = body.far(u, s)
    n = body.out(p)
    lift = 0.020 * np.exp(-((s / 0.045) ** 2)) * (0.6 + 0.4 * step(0.15, 0.35, u))
    part.sheet(p + n * UNDER + UP * lift[..., None], n, PAD, "cloth", "Back", rim=(0, 1, 1, 1))


def flap(part, body):
    front = keys([(0, 0.262), (0.2, 0.330), (0.42, 0.398), (0.62, 0.412), (0.80, 0.385), (0.93, 0.330), (1.0, 0.272)])
    back = keys([(0, -0.055), (0.25, -0.010), (0.5, 0.030), (0.75, 0.062), (0.90, 0.092), (1.0, 0.150)])
    T, C = np.concatenate([np.linspace(0, 0.9, 11), [0.955, 1.0]]), edges(11, 0.045)
    u = np.array([[front(t) + (back(t) - front(t)) * c for c in C] for t in T])
    h = 1.515 - T[:, None] * (1.515 - 1.132) * np.ones_like(u)
    p = body.far(u, body.down(u, h))
    n = body.out(p, 0.03)
    # Under it a roll before the knee, and a block behind the thigh.
    wide = np.array([front(t) - back(t) for t in T])[:, None]
    a = (1 - C)[None] * wide
    roll = 0.020 * np.exp(-(((wide - a) - 0.040) / 0.026) ** 2) * step(0.12, 0.30, T)[:, None] * step(0.97, 0.80, T)[:, None]
    block = 0.012 * np.exp(-((a - 0.034) / 0.022) ** 2) * step(0.45, 0.60, T)[:, None] * step(0.97, 0.85, T)[:, None]
    # It hangs like leather: it doesn't follow every dip.
    off = UNDER + PAD + 0.007 + roll + block
    part.sheet(p + n * off[..., None], n, 0.0055, "leather", "Back", rim=(0, 1, 1, 1), shade=0.45)


def skirt(part, body, line):
    """The small flap over the leather's bar: sewn on under the seat's edge (`line`: places there, by how far ahead), lying on the big one."""
    front, back = keys([(0, 0.262), (0.4, 0.306), (0.8, 0.290), (1.0, 0.235)]), keys([(0, -0.030), (0.4, 0.030), (0.8, 0.092), (1.0, 0.155)])
    T, C = np.array((0, 0.12, 0.3, 0.5, 0.7, 0.88, 1.0)), edges(9, 0.04)
    u = np.array([[front(t) + (back(t) - front(t)) * c for c in C] for t in T])
    sewn = np.stack([np.interp(u[0], line[:, 2] + 0.04, line[:, k]) for k in range(3)], axis=1)
    h = sewn[None, :, 1] - T[:, None] * (sewn[None, :, 1] - 1.452)
    p = body.far(u, body.down(u, h))
    n = body.out(p, 0.03)
    q = p + n * (UNDER + PAD + 0.0165)
    f = step(0.0, 0.42, T)[:, None, None]
    q = q * f + (sewn[None] + (q - q[:1])) * (1 - f)
    part.sheet(q, n, 0.0045, "leather", "Back", rim=(0, 1, 1, 1), shade=0.55)


def seat(part, body):
    mid = keys(SEAT)
    W = keys([(-0.222, 0.050), (-0.205, 0.094), (-0.18, 0.130), (-0.13, 0.156), (-0.08, 0.152), (-0.03, 0.136), (0.03, 0.112), (0.09, 0.096), (0.15, 0.091), (0.21, 0.090), (0.25, 0.082), (0.285, 0.064), (0.305, 0.040), (0.318, 0.018)])
    D = keys([(-0.222, 0.004), (-0.19, 0.020), (-0.13, 0.030), (-0.04, 0.036), (0.06, 0.044), (0.16, 0.048), (0.25, 0.044), (0.30, 0.026), (0.318, 0.010)])
    low = keys([(-0.23, 1.590), (-0.16, 1.560), (-0.08, 1.535), (0.0, 1.520), (0.10, 1.515), (0.22, 1.530), (0.30, 1.560), (0.33, 1.590)])
    U = np.array((-0.222, -0.212, -0.198, -0.178, -0.15, -0.115, -0.075, -0.03, 0.02, 0.07, 0.12, 0.17, 0.215, 0.25, 0.277, 0.297, 0.311, 0.318))
    V = np.array((0, 0.16, 0.33, 0.5, 0.67, 0.82, 0.93, 1.0))
    rows, outs = [], []
    for u in U:
        row = [np.array(at(u, mid(np.clip(u, -0.21, 0.31)) - D(u) * v ** 2.6 - 0.010 * step(0.31, 0.318, u) - 0.008 * step(-0.212, -0.222, u), W(u) * v)) for v in V]
        rows.append(row)
    p = np.array(rows)
    part.sheet(p, np.broadcast_to(UP, p.shape), 0.0, "seat", "Back", rim=(0, 0, 0, 0), shade=0.5)
    # From its edge down to the cloth: a welt, then the cushions it stands on, all round.
    ring = np.concatenate([p[0, :0:-1][::-1][:0], p[0], p[1:-1, -1], p[-1, ::-1]])
    out = unit(np.stack([np.concatenate([p[0, :, 0] / 0.05, np.full(len(U) - 2, 2.2), p[-1, ::-1, 0] / 0.018]), np.zeros(len(ring)), np.concatenate([np.full(len(V), -1.4), np.gradient(-W(U), U)[1:-1] * 2.2, np.full(len(V), 1.4)])], axis=1))
    out[[0, -1], 0] = 0
    uu = ring[:, 2] + 0.04
    foot = body.far(uu, body.down(uu, low(uu)))
    top = body.far(uu, np.zeros(len(uu)))
    behind = uu < 0.05
    foot[behind, 0] = np.minimum(foot[behind, 0], ring[behind, 0] + 0.03)
    foot[behind, 1] = np.maximum(foot[behind, 1], np.interp(foot[behind, 0], (0, 0.03, 0.08), (0.045, 0.030, 0.0)) + np.where(foot[behind, 0] < 0.08, top[behind, 1], 0))
    # In front it stands on both sides of the withers: an arch, high enough for a hand.
    k, f = len(V), np.linspace(0, 1, len(V))
    arch = body.far(np.full(k, 0.300), body.down(np.full(k, 0.300), 1.545) * (1 - f ** 1.15))
    arch[:, 1] = np.maximum(arch[:, 1], arch[-1, 1] + 0.050 * np.sqrt(np.clip(1 - (arch[:, 0] / 0.085) ** 2, 0, 1)) - 0.006)
    foot[-k:] = arch
    side = len(uu) - k - 4  # the last points of its side go over into that
    for i in range(side, len(uu) - k):
        g = (i - side + 1) / 5
        foot[i] = foot[i] * (1 - g) + arch[0] * g
    fn = body.out(foot, 0.03)
    foot = foot + fn * (UNDER + PAD + 0.002)
    grid = [ring, ring + out * 0.005 - UP * 0.006, ring + out * 0.004 - UP * 0.015, ring - out * 0.003 - UP * 0.021]
    bulge = np.where(behind, 0.014, 0.010)[:, None]
    grid += [grid[-1] * (1 - f) + foot * f + out * bulge * math.sin(math.pi * f) for f in (0.2, 0.45, 0.72, 1.0)]
    grid = np.array(grid)
    for i in range(4, len(grid)):  # over the cloth, not through it
        n = body.clay.slope(grid[i], 0.03)
        want = UNDER + PAD + 0.003 + 0.020 * np.exp(-((grid[i][:, 0] / 0.05) ** 2))
        d = body.clay.at(grid[i])
        grid[i, k:-k] += (n * np.maximum(0, want - d)[:, None])[k:-k]
    grid[:, [0, -1], 0] = 0
    part.sheet(grid, np.broadcast_to(out, grid.shape), 0.0, "leather", "Back", rim=(0, 0, 0, 0), shade=0.4)
    # What one sees looking in under the arch: its lining, going back.
    rim_ = grid[-1, -k:]
    inner = np.stack([rim_, rim_ * (0.80, 1, 1) - (0, 0.005, 0.030), rim_ * (0.50, 1, 1) - (0, 0.016, 0.085)])
    inner[:, -1, 0] = 0
    part.sheet(inner, np.broadcast_to(np.stack([-0.8 * f, -f - 0.2, 0 * f + 0.1], axis=1), inner.shape), 0.0, "cloth", "Back", rim=(0, 0, 0, 0), shade=0.1)
    edge = slice(k, len(uu) - k)
    skirt(part, body, grid[4, edge] + out[edge] * 0.0015)


GIRTH_TOP = 1.235


def girth_at(f):
    """Its middle and its width, `f` of the way down from under the flap to the breastbone."""
    return 0.268 + 0.040 * step(0, 0.8, f), 0.078 + 0.030 * step(0.2, 0.8, f)


def girth(part, body):
    a = np.linspace(0, 1, 15)
    end = body.s[:, -1]
    rows = []
    C = np.array((-0.5, -0.36, 0.0, 0.36, 0.5))
    for f in a:
        u, w = girth_at(f)
        uu = u - C * w
        s0 = body.down(uu, np.full(5, GIRTH_TOP))
        s1 = np.interp(uu, body.u, end)
        rows.append(body.far(uu, s0 + (s1 - s0) * f))
    p = np.array(rows)
    p[-1, :, 0] = 0
    n = body.out(p)
    part.sheet(p - n * 0.002, n, 0.009, "leather", None,  # done up: its edges press into the coat
               rim=(1, 0, 1, 1), shade=0.35)


def stirrup(part, body):
    """The leather down over the flap, and the iron it carries: that has a bone of its own (it turns across the foot)."""
    H = np.array((1.485, 1.44, 1.38, 1.32, 1.26, 1.20, 1.16))
    u = np.interp(H, (1.16, 1.485), (0.2225, 0.208))
    p = body.far(u, body.down(u, H))
    n = body.out(p, 0.05)
    p = p + n * (UNDER + PAD + 0.0165)
    p[:, 0] = np.maximum.accumulate(p[:, 0])
    eye = np.array((IRON[0], 1.090, IRON[2]))
    p = np.concatenate([p, [p[-1] * 0.45 + eye * 0.55, eye + (0, 0.012, 0), eye]])
    n = np.concatenate([n, np.tile(X, (3, 1))])
    bone = ["Back"] * 7 + [(("Back", 0.55), ("IronL", 0.45))] + ["IronL"] * 2
    for o in (0.0, 0.0045):  # it is double
        part.strap(p, n, 0.026, 0.0035, bone=bone, off=o, shade=0.5 + 20 * o)
    # The iron: a bow over the foot, a tread with a rubber on it. Hanging, it lies along the horse's side.
    bow = [(0.058, 0.984), (0.0615, 1.012), (0.058, 1.044), (0.044, 1.072), (0.020, 1.088), (0.0, 1.0915)]
    bow = bow + [(-a, h) for a, h in bow[-2::-1]]
    line = spline([(IRON[0], h, IRON[2] + a) for a, h in bow], 2)
    part.tube(line, 0.0050, "metal", "IronL", 6)
    side = np.linspace(-0.060, 0.060, 5)
    base = np.array([[(IRON[0] + x, 0.968, IRON[2] + a) for x in (-0.024, -0.012, 0.012, 0.024)] for a in side])
    part.sheet(base, np.broadcast_to(UP, base.shape), 0.008, "metal", "IronL")
    part.sheet(base * (1, 1, 1) + (0, 0.007, 0), np.broadcast_to(UP, base.shape), 0.0035, "rubber", "IronL")
    part.sheet(base[::-1] + (0, 0.001, 0), -np.broadcast_to(UP, base.shape), 0.001, "metal", "IronL", rim=(0, 0, 0, 0))


def bridle(part, clay):
    def around(rows):
        """Places round the head: (a, how far round from the middle of the face to the middle under the jaw (degrees), from which b)."""
        q = np.array([[*r, 0.0][:3] for r in rows], dtype=float)
        ang = np.radians(q[:, 1])
        d = B_WAY[None] * np.cos(ang)[:, None] + X[None] * np.sin(ang)[:, None]
        c = np.array([head_at(a, b) for a, _, b in q])
        p = clay.land(c + d * 0.24, -d)
        p[(q[:, 1] == 0) | (q[:, 1] == 180), 0] = 0
        n = clay.slope(p, 0.006)
        n[np.abs(p[:, 0]) < 1e-6, 0] = 0
        return p, unit(n)

    def beside(rows):
        """Places on the side of the head: (a, b)."""
        r = spline(rows, 5)
        p = clay.land(np.array([head_at(a, b, 0.24) for a, b in r]), np.tile(-X, (len(r), 1)))
        return p, clay.slope(p, 0.008)

    OFF = 0.0025
    # Over the poll behind the ears, down to where the brow band meets it.
    g = np.radians((0, 12, 24, 36, 48, 60, 70))
    d = np.stack([np.sin(g), np.cos(g), 0 * g], axis=1)
    c = np.stack([0 * g, np.full(7, 1.845), 1.078 + 0.020 * step(0.6, 1.2, g)], axis=1)
    p = clay.land(c + d * 0.24, -d)
    n = clay.slope(p, 0.008)
    p[0, 0] = n[0, 0] = 0
    part.strap(p, n, np.interp(np.arange(7), (0, 3, 6), (0.034, 0.032, 0.024)), 0.0045, off=OFF, ends=(0, 1), shade=0.45)
    # The brow band, before the ears.
    p, n = around([(0.083 - 0.030 * step(0, 78, g), g, -0.095) for g in (0, 13, 26, 39, 52, 65, 76)])
    part.strap(p, n, 0.021, 0.0045, off=OFF + 0.001, ends=(0, 1), shade=0.6)
    # The cheek piece, down behind the eye to the bit's ring; two buckles on it.
    p, n = beside([(0.022, -0.074), (0.090, -0.098), (0.170, -0.120), (0.250, -0.122), (0.340, -0.113), (0.430, -0.108), (0.482, -0.106)])
    p, n = np.concatenate([p, [RING + (0.002, 0.036, -0.002)]]), np.concatenate([n, [X]])
    part.strap(p, n, 0.017, 0.0042, off=OFF, ends=(0, 1), shade=0.5)
    for k, w in ((8, 0.0115), (24, 0.0110)):
        part.buckle(p[k] + n[k] * (OFF + 0.0042), n[k], p[k + 1] - p[k - 1], w, 0.010)
    # The nose band, all the way round, wide over the nose; the strap that carries it lies under the cheek piece.
    p, n = around([(0.385 - 0.012 * step(60, 180, g), g, -0.080) for g in (0, 12, 24, 37, 50, 64, 78, 92, 106, 120, 134, 148, 162, 172, 180)])
    part.strap(p, n, np.interp(np.arange(15), (0, 4, 9, 14), (0.031, 0.029, 0.022, 0.022)), 0.0058, off=OFF, ends=(0, 0), shade=0.5)
    p, n = beside([(0.030, -0.088), (0.110, -0.114), (0.200, -0.136), (0.290, -0.128), (0.372, -0.118)])
    part.strap(p, n, 0.012, 0.0030, off=OFF, ends=(0, 0), shade=0.42)
    # The throat lash, with room for a hand.
    rows = spline([(*np.array(clay.land(np.array([head_at(0.030, -0.092, 0.24)]), -X[None]))[0], 0), (*head_at(0.048, -0.170, 0.102), 0), (*head_at(0.062, -0.245, 0.088), 0), (*head_at(0.088, -0.305, 0.050), 0), (*head_at(0.100, -0.325, 0.0), 0)], 5)[:, :3]
    p = np.where(clay.at(rows)[:, None] < 0.003, rows + clay.slope(rows, 0.01) * (0.003 - clay.at(rows))[:, None], rows)
    p[-1, 0] = 0
    mid = np.array(head_at(0.07, -0.16))
    n = unit((p - mid) - np.outer((p - mid) @ A_WAY, A_WAY))
    n[-1, 0] = 0
    part.strap(p, n, 0.0115, 0.0032, off=0.0005, ends=(0, 0), shade=0.5)
    # The bit: a ring at the corner of the mouth and the mouthpiece that goes in.
    ring = [RING + (0.0, 0.0345 * math.cos(g), 0.0345 * math.sin(g)) for g in np.arange(22) / 22 * math.tau]
    part.tube(ring, 0.0036, "metal", "Head", 6, wrap=True)
    corner = np.array(head_at(0.494, -0.1055, 0.046))
    part.tube([RING + (0.004, 0.030, 0.012), RING + (-0.004, 0.029, 0.010), corner, corner * (0.4, 1, 1)], (0.0075, 0.0085, 0.0075, 0.006), "metal", "Head", 6)


def covered(co, clay):
    """How far (0..1) a place on the skin lies under the cloth (a finger's breadth and more inside its edges) or the girth: there the coat is pressed flat."""
    u, y = co[:, 2] + 0.04, co[:, 1]
    body, pad = Round(clay), np.zeros(len(co))
    on = np.nonzero((u > -0.30) & (u < 0.45) & (y > LOW))[0]
    t = body.down(u[on], y[on]) / body.down(u[on], np.full(len(on), LOW))
    pad[on] = step(0.012, 0.030, FRONT(t) - u[on]) * step(0.012, 0.030, u[on] - BACK(t)) * step(0.012, 0.030, y[on] - LOW)
    # The girth: the skin is left out only well inside its edges; the coat beside it is pressed down a little too.
    by, near = np.zeros(len(co)), np.nonzero((u > 0.18) & (u < 0.42) & (y > 0.70) & (y < 1.20))[0]
    top, end = body.down(u[near], np.full(len(near), GIRTH_TOP)), np.interp(u[near], body.u, body.s[:, -1])
    mid, wide = girth_at(np.clip((body.down(u[near], y[near]) - top) / (end - top), 0, 1))
    inside = wide / 2 - np.abs(u[near] - mid)
    by[near] = np.maximum(step(0.010, 0.018, inside), 0.9 * step(-0.012, 0.006, inside)) * step(1.20, 1.17, y[near])
    return np.maximum(pad, by)


def tack(clay):
    part, body = Part(), Round(clay)
    cloth(part, body)
    flap(part, body)
    seat(part, body)
    girth(part, body)
    stirrup(part, body)
    bridle(part, clay)
    return part.done()
