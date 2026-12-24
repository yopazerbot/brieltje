"""The pictures of the shoes of tools/shoe_form.py: seams, stitches, creases, grain, soles and dirt, all worked out on the shoe's
own surface in millimetres (so a stitch is as long on the heel as on the toe). For tools/crowd_maps.py; only numpy.

`paint(style, size)` gives the style's part of the stack's picture, twice as wide as high: its colour (linear; what the shoe's
own colour goes over has 0.5 for that colour as it is) with how matt it is, and its normals, in the frame web/src/world/crowd.ts
makes for them.
"""
import numpy as np

import shoe_form
from shoe_form import LONG, WAIST, ZONES, Form


def soft(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(x, y, seed=0):
    """Smooth noise, about -1 to 1."""
    i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    f, g = x - i, y - j
    u, v = f * f * f * (f * (f * 6 - 15) + 10), g * g * g * (g * (g * 6 - 15) + 10)

    def grad(a, b, dx, dy):
        h = (a * 374761393 + b * 668265263 + seed * 974711) & 0xFFFFFFFF
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
        t = ((h ^ (h >> 16)) & 1023) * (2 * np.pi / 1024)
        return np.cos(t) * dx + np.sin(t) * dy

    a = grad(i, j, f, g) * (1 - u) + grad(i + 1, j, f - 1, g) * u
    b = grad(i, j + 1, f, g - 1) * (1 - u) + grad(i + 1, j + 1, f - 1, g - 1) * u
    return (a * (1 - v) + b * v) * 1.5


def clouds(x, y, octaves, seed=0):
    out, amp = 0, 1.0
    for o in range(octaves):
        out = out + amp * noise(x * 2**o, y * 2**o, seed + o * 17)
        amp *= 0.5
    return out / (2 - 2.0 ** (1 - octaves))


def cells(x, y, seed=0):
    """Leather's grain: 0 in the creases between small uneven pebbles, up to about 1 on them."""
    i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    d1, d2 = np.full(x.shape, 9.0), np.full(x.shape, 9.0)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            h = ((i + a) * 374761393 + (j + b) * 668265263 + seed * 974711) & 0xFFFFFFFF
            h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
            px, py = i + a + (h & 1023) / 1024, j + b + ((h >> 10) & 1023) / 1024
            d = np.hypot(x - px, y - py)
            d2 = np.where(d < d1, d1, np.minimum(d2, d))
            d1 = np.minimum(d1, d)
    return np.clip((d2 - d1) * 1.6, 0, 1)


class Part:
    """One place of the picture: its height (mm), its colour, and where each of its points is on the shoe."""

    def __init__(self, zone, size, at):
        x0, y0, x1, y1 = ZONES[zone]
        self.px = [int(round(v)) for v in (x0 * size, (1 - y1) * size / 2, x1 * size, (1 - y0) * size / 2)]
        w, h = self.px[2] - self.px[0], self.px[3] - self.px[1]
        fine = 3  # a little over its edge, so that a smaller copy of the picture doesn't take in what lies beside it
        self.a = ((np.arange(-fine, w + fine) + 0.5 + self.px[0]) / size - x0) / (x1 - x0)
        self.b = (1 - (np.arange(-fine, h + fine) + 0.5 + self.px[1]) / (size / 2) - y0) / (y1 - y0)
        self.over = fine
        ca, cb = np.linspace(0, 1, 257), np.linspace(0, 1, 49)
        P = at(ca, cb)  # (257, 49, 3)
        ia, ib = np.clip(self.a, 0, 1) * 256, np.clip(self.b, 0, 1) * 48
        i, j = np.minimum(ia.astype(int), 255), np.minimum(ib.astype(int), 47)
        f, g = (ia - i)[None, :, None], (ib - j)[:, None, None]
        J, I = j[:, None], i[None]
        self.P = (P[I, J] * (1 - f) + P[I + 1, J] * f) * (1 - g) + (P[I, J + 1] * (1 - f) + P[I + 1, J + 1] * f) * g
        A, B = np.gradient(self.P, axis=1), -np.gradient(self.P, axis=0)  # a pixel to the right, a pixel up, in mm
        self.ma, self.mb = np.maximum(1e-3, np.linalg.norm(A, axis=2)), np.maximum(1e-3, np.linalg.norm(B, axis=2))
        self.s = np.cumsum(self.ma, 1)  # how far along, how far up, in mm
        self.t = np.cumsum(self.mb[::-1], 0)[::-1]
        self.A, self.B = np.broadcast_to(self.a[None], self.ma.shape), np.broadcast_to(self.b[:, None], self.ma.shape)
        self.h = np.zeros(self.ma.shape)
        self.c = np.ones(self.ma.shape + (3,)) * 0.5
        self.r = np.full(self.ma.shape, 0.8)  # its roughness
        self.at = at

    x = property(lambda self: self.P[..., 0])
    y = property(lambda self: self.P[..., 1])
    z = property(lambda self: self.P[..., 2])

    def dark(self, k):
        self.c = self.c * np.asarray(k)[..., None]

    def tint(self, colour, k):
        k = np.asarray(k)[..., None]
        self.c = self.c * (1 - k) + np.asarray(colour) * k

    def line(self, pts, reach=9.0):
        """From a line through places (a, b): how far off (mm), how far along it (mm), and on which side (+1 to its left)."""
        pts = np.asarray(pts, float)
        t = np.linspace(0, 1, len(pts))
        fine = shoe_form.spline(t, pts, np.linspace(0, 1, 260)) if len(pts) > 2 else pts[0] + (pts[-1] - pts[0]) * np.linspace(0, 1, 260)[:, None]
        Q = np.concatenate([self.at(np.clip(a, 0, 1)[None], np.clip(b, 0, 1)[None])[0] for a, b in fine]).reshape(-1, 3)
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))])
        d, s, side = np.full(self.h.shape, 99.0), np.zeros(self.h.shape), np.ones(self.h.shape)
        lo, hi = Q.min(0) - reach, Q.max(0) + reach
        near = np.all((self.P > lo) & (self.P < hi), -1)
        k = np.flatnonzero(near)
        P, ab = self.P.reshape(-1, 3)[k], np.stack([self.A.reshape(-1)[k], self.B.reshape(-1)[k]], 1)
        way = np.gradient(fine, axis=0)
        for c in range(0, len(k), 20000):
            p = P[c:c + 20000]
            D = ((p[:, None] - Q[None]) ** 2).sum(-1)
            m = D.argmin(1)
            m0, m1 = np.maximum(m - 1, 0), np.minimum(m + 1, len(Q) - 1)
            seg = Q[m1] - Q[m0]
            f = np.clip(((p - Q[m0]) * seg).sum(1) / np.maximum(1e-9, (seg**2).sum(1)), 0, 1)
            near_ = Q[m0] + seg * f[:, None]
            kk = k[c:c + 20000]
            d.reshape(-1)[kk] = np.linalg.norm(p - near_, axis=1)
            s.reshape(-1)[kk] = run[m0] + (run[m1] - run[m0]) * f
            o = ab[c:c + 20000] - fine[m]
            side.reshape(-1)[kk] = np.where(way[m, 0] * o[:, 1] - way[m, 1] * o[:, 0] >= 0, 1, -1)
        end = (s <= 0.01) | (s >= run[-1] - 0.01)
        return d, s, side, end

    def stitches(self, d, s, off, pitch=3.6, long=2.6, wide=0.55, high=0.28, thread=1.25, side=None):
        """A row of stitches `off` mm beside a line, with the small dents between them."""
        e = np.abs(d - off) if side is None else np.where(side > 0, np.abs(d - off), 9)
        p = (s % pitch) - pitch / 2
        body = np.exp(-((e / wide) ** 2)) * soft(long / 2 + 0.35, long / 2 - 0.35, np.abs(p))
        hole = np.exp(-((e / (wide * 1.2)) ** 2)) * soft(long / 2 - 0.2, pitch / 2, np.abs(p))
        self.h += high * body - 0.3 * hole - 0.12 * np.exp(-((e / (wide * 2.6)) ** 2))
        self.dark(1 - 0.42 * hole - 0.12 * np.exp(-((e / (wide * 2.2)) ** 2)))
        if np.ndim(thread):
            self.tint(thread, 0.9 * body)
        else:
            self.dark(1 + (thread - 1) * body)

    def over_edge(self, d, side, high=0.9, wide=0.45):
        """A piece of leather on top of another, on the line's `side`."""
        e = d * side
        self.h += high * soft(-wide, wide, e) * soft(22, 3, d)  # it lies flat again a little further on
        self.dark(1 - 0.42 * np.exp(-(((e + 0.55) / 0.7) ** 2)) + 0.12 * np.exp(-(((e - 0.8) / 0.6) ** 2)))

    def finish(self):
        """Its colour and normals, without the rim."""
        o = self.over
        ha, hb = np.gradient(self.h, axis=1), -np.gradient(self.h, axis=0)
        n = np.dstack([-ha, -hb, np.minimum(self.ma, self.mb)])
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        return np.dstack([self.c, np.clip(self.r, 0.05, 1)]), n, o


def leather(p, seed, grain, fold, crumple=1.0):
    """Skin: its grain, the creases over the ball of the foot, soft unevenness."""
    g = cells(p.s / 1.7, p.t / 1.7, seed) * 0.6 + cells(p.s / 0.95 + 7, p.t / 0.95, seed + 3) * 0.4
    p.h += grain * soft(0.05, 0.5, g)
    p.dark(0.93 + 0.09 * soft(0.05, 0.5, g))
    p.h += 0.35 * crumple * clouds(p.s / 26, p.t / 26, 3, seed + 5)
    tone = clouds(p.s / 34, p.t / 30, 4, seed + 9)
    p.dark(1 + 0.1 * tone)
    # Creases: across the shoe where the toes bend, deeper on top than at the side.
    wave = p.y + 7 * noise(p.x / 24, p.y / 60, seed + 2) + 0.06 * np.abs(p.x) ** 1.35 * 0.35
    zone = np.exp(-(((p.y - 212) / 19) ** 2)) * soft(28, 48, p.z)
    cut = 0
    for k, (step, deep) in enumerate(((9.5, 0.62), (5.3, 0.3))):
        v = np.abs(((wave / step + 0.35 * noise(p.x / 17, p.y / 21, seed + 20 + k)) % 1) - 0.5) * 2  # 1 in the crease
        cut = cut + deep * soft(0.7, 1.0, v) * soft(-0.75, 0.3, noise(p.x / 15 + 3, p.y / step, seed + 40 + k))
    p.h -= fold * cut * zone
    p.dark(1 - 0.3 * np.clip(cut * zone, 0, 1))
    p.r += 0.05 * tone + 0.06 * (1 - soft(0.05, 0.5, g)) + 0.12 * np.clip(cut * zone, 0, 1)


def lane(form, c0, c1, q0, q1, n=9):
    """Places from column c0 at height q0 to column c1 at q1."""
    t = np.linspace(0, 1, n)
    return np.stack([[form.column(c0 + (c1 - c0) * k) for k in t], q0 + (q1 - q0) * t], 1)


def edge_line(form, c0, c1, off, n=25):
    """Along the top line, `off` mm under it."""
    c = np.linspace(c0, c1, n)
    u = np.array([form.column(k) for k in c])
    return np.stack([u, 1 - off / form.tall(u / 2)], 1)


def upper(form, size):
    st = form.style
    p = Part("upper", size, lambda a, b: form.upper(np.clip(a, 0, 1) / 2, b))
    c0, c1, rows = form.s["laces"]
    boot, sneaker = st == "boot", st == "sneaker"
    p.r[:] = 0.6 if sneaker else 0.48 if boot else 0.33
    leather(p, {"sneaker": 1, "boot": 2, "derby": 3}[st], {"sneaker": 0.05, "boot": 0.11, "derby": 0.03}[st], {"sneaker": 0.8, "boot": 1.25, "derby": 0.7}[st], 1.4 if boot else 0.8)
    thread = {"sneaker": 1.1, "boot": 1.9, "derby": 1.15}[st]
    if sneaker:
        # The toe's own piece: over the tip, its edge curving back at the sides; small holes in it.
        d, s, side, _ = p.line([(1.0, 0.44), (0.93, 0.42), (0.86, 0.33), (0.8, 0.17), (0.765, 0.0)], 30)
        away = d * side
        p.over_edge(d, side, 0.8)
        for off in (2.2, 4.6):
            p.stitches(d, s, off, side=side, thread=thread)
        X, Y = p.x + 5, p.y - 262
        i, j = X / 7.0, Y / 7.0
        holes = soft(1.15, 0.8, np.hypot((i - np.round(i)) * 7, (j - np.round(j)) * 7)) * (np.abs(X) < 17) * (np.abs(Y) < 14.5) * (p.z > 44)
        p.h -= 0.8 * holes
        p.dark(1 - 0.75 * holes)
        # The heel's piece.
        d, s, side, _ = p.line([(form.column(2.55), 0.0), (form.column(2.5), 0.35), (form.column(2.0), 0.7), (form.column(1.25), 0.86), (0.0, 0.88)], 30)
        p.over_edge(d, side, 0.8)
        p.stitches(d, s, 2.2, side=side, thread=thread)
        p.stitches(d, s, 4.6, side=side, thread=thread)
        # Up the heel's back a tab of dark suede.
        up = p.t - p.t[-1 - p.over][None]
        d = np.hypot(np.clip(np.abs(p.x) - 11.5 + 0.06 * up, 0, None), np.clip(16 - up, 0, None)) - 5.0 + 99 * (p.y > 60)
        p.over_edge(np.abs(d), np.where(d < 0, 1, -1), 0.9)
        p.stitches(np.where(d < 0, -d, 99), p.x + p.t, 2.0, thread=thread)
        tab, nap = soft(0.3, -0.3, d)[..., None], clouds(p.s / 2.2, p.t / 2.2, 3, 83)
        p.c += (np.array((0.034, 0.058, 0.098)) * (1 + 0.35 * nap[..., None]) * (p.c / 0.5) - p.c) * tab
        p.r += (0.88 - p.r) * tab[..., 0]
        # The side's seam, from the laces down to the sole.
        d, s, side, _ = p.line(lane(form, 6.7, 5.4, 0.86, 0.0), 20)
        p.over_edge(d, side, 0.6)
        p.stitches(d, s, 2.0, side=side, thread=thread)
    else:
        # A toe cap with its double seam (the boot), and the quarters laid over the vamp.
        if boot:
            d, s, side, _ = p.line([(1.0, 0.36), (0.94, 0.35), (0.88, 0.27), (0.83, 0.13), (0.8, 0.0)], 30)
            p.over_edge(d, side, 1.0)
            for off in (2.0, 3.9, 8.5):
                p.stitches(d, s, off, side=side, thread=thread, pitch=3.4)
        low = c1 + 0.25
        d, s, side, _ = p.line([(form.column(low), 0.97), (form.column(low - 0.6), 0.6 if boot else 0.55), (form.column(low - 1.7), 0.36), (form.column(low - 2.9), 0.17), (form.column(low - 3.6), 0.0)], 30)
        p.over_edge(d, side, 0.9 if boot else 0.6)
        for off in (2.0, 4.0) + ((11.0,) if boot else ()):
            p.stitches(d, s, off, side=side, thread=thread, pitch=3.4)
        # The strip up the heel's back.
        d = np.abs(p.x) - (11.5 - 2.5 * p.B)
        s = p.t
        p.over_edge(np.abs(d), np.where(d < 0, 1, -1), 0.8)
        p.stitches(np.where(d < 0, -d, 99), s, 2.0, thread=thread)
    # The strip with the holes for the laces, and the band round the top.
    d, s, side, _ = p.line(edge_line(form, c0 - 0.35, c1 + 0.1, 17.0), 25)
    p.over_edge(d, side, 0.55)
    p.stitches(d, s, 1.9, side=side, thread=thread)
    d, s, side, _ = p.line(edge_line(form, c0 - 0.1, c1 + 0.5, 2.4), 14)
    p.stitches(d, s, 0.0, thread=thread)
    d, s, side, _ = p.line(edge_line(form, 0.0, c0 - 0.2, 7.5 if not boot else 15.0), 25)
    if sneaker:  # padded
        up = (1 - p.B) * np.interp(p.A, np.linspace(0, 1, 40), form.tall(np.linspace(0, 0.5, 40)))
        pad = soft(form.column(c0) + 0.0, form.column(c0) - 0.08, p.A) * soft(22, 6, up)
        p.h += 2.2 * pad
        d, s, side, _ = p.line(edge_line(form, 0.0, c0 - 0.2, 21.0), 25)
        p.h -= 0.7 * np.exp(-((d / 1.4) ** 2))
        p.dark(1 - 0.22 * np.exp(-((d / 1.3) ** 2)))
    p.stitches(d, s, 0.0 if sneaker else 1.8, thread=thread)
    # The holes: a dent round each, a ring where there is no metal one.
    _, u, q, _ = form.eyelets()
    for a, b in zip(u, q):
        H = form.upper([a / 2], [b])[0, 0]
        r = np.linalg.norm(p.P - H, axis=-1)
        p.h += 0.35 * np.exp(-(((r - 3.4) / 0.9) ** 2)) - 1.2 * soft(2.4, 1.5, r)
        p.dark(1 - 0.85 * soft(2.6, 1.7, r) - 0.18 * np.exp(-(((r - 5.2) / 1.3) ** 2)))
    # Where it goes into the sole: shade and dirt; the toe and the heel scuffed.
    up = p.t - p.t[-1 - p.over][None]
    p.dark(1 - 0.5 * np.exp(-np.clip(up, 0, None) / 1.6) - 0.16 * np.exp(-np.clip(up, 0, None) / 9))
    dust = np.exp(-np.clip(up, 0, None) / 11) * soft(-0.2, 0.7, clouds(p.s / 11, p.t / 9, 3, 31)) * (0.4 if sneaker else 0.3)
    p.tint((0.4, 0.35, 0.28) if sneaker else (0.62, 0.56, 0.47), dust)
    scuff = soft(0.35, 0.8, clouds(p.s / 13, p.t / 5, 4, 57)) * (soft(0.86, 1.0, p.A) * soft(0.6, 0.1, p.B) + soft(0.14, 0.0, p.A) * soft(0.6, 0.2, p.B))
    p.dark(1 + (0.22 if not sneaker else -0.16) * scuff)
    p.r += 0.3 * dust + 0.22 * scuff - (0.07 * soft(0.8, 0.95, p.A) if not sneaker else 0)
    p.h += 0.08 * scuff * clouds(p.s / 1.4, p.t / 0.8, 2, 3)
    return p


def side(form, size):
    st = form.style
    ref = form.side([0.2])[0]
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ref, axis=0), axis=1))])
    run /= run[-1]

    def at(a, b):
        S = form.side(np.clip(a, 0, 1) / 2)
        i = np.clip(np.searchsorted(run, b, "right") - 1, 0, len(run) - 2)
        f = ((b - run[i]) / (run[i + 1] - run[i]))[None, :, None]
        return S[:, i] * (1 - f) + S[:, i + 1] * f

    p = Part("side", size, at)
    foot = form.foot(np.clip(p.a, 0, 1) / 2)[0]
    down = foot[:, 2][None] - p.z  # under its top edge
    up = p.z - form.under(p.y)  # over the ground side
    top = p.B > run[-3] if st != "sneaker" else p.B > run[-3]
    s = np.cumsum(np.concatenate([[0], np.linalg.norm(np.diff(foot, axis=0), axis=1)]))[None] + 0 * p.h
    spots = clouds(s / 9, p.z / 5, 4, 71)
    p.r[:] = 0.72 + 0.12 * spots
    if st == "sneaker":
        p.c[:] = (0.60, 0.575, 0.52)
        toe = soft(0.86, 0.9, p.A)
        groove = np.exp(-(((up - 6.2) / 0.55) ** 2))
        p.h -= 0.7 * groove
        p.dark(1 - 0.35 * groove)
        # A row of stitches in a groove under the edge; fine ribs on the toe.
        e = down - 4.6
        p.h -= 0.65 * np.exp(-((e / 1.0) ** 2))
        p.dark(1 - 0.22 * np.exp(-((e / 1.0) ** 2)))
        k = np.abs((s % 5.6) - 2.8)
        stitch = np.exp(-((e / 0.55) ** 2)) * soft(2.2, 1.7, k)
        p.h += 0.75 * stitch
        p.dark(1 + 0.22 * stitch)
        rib = toe * soft(7.2, 8.0, up) * soft(8.2, 9.4, down)
        p.h += 0.5 * rib * np.sin(s * 2 * np.pi / 3.2) * np.sin(p.z * 2 * np.pi / 3.2)
        p.h += 0.03 * noise(s / 0.9, p.z / 0.9, 5)
        # What the street leaves on it.
        p.tint((0.16, 0.135, 0.105), 0.75 * np.exp(-np.clip(up, 0, None) / 2.4) + 0.3 * soft(0.1, 0.9, spots) * soft(20, 3, up))
        mark = soft(0.45, 0.7, clouds(s / 16, p.z / 1.6, 3, 90)) * soft(16, 6, up)
        p.tint((0.12, 0.11, 0.1), 0.35 * mark)
    else:
        boot = st == "boot"
        wall = 5.2 if boot else 3.0  # the welt under the upper's edge
        rubber = np.array((0.032, 0.029, 0.027)) if boot else np.array((0.022, 0.016, 0.013))
        welt = np.array((0.24, 0.135, 0.065)) if boot else np.array((0.045, 0.028, 0.02))
        p.c[:] = rubber
        isw = soft(wall + 0.4, wall - 0.2, down)
        p.tint(welt, isw)
        p.h -= 0.6 * np.exp(-(((down - wall) / 0.5) ** 2))
        if boot:
            # The profile at the sole's edge, and a line round the block of the heel.
            y = p.y
            heel = y < form.s["heel"]
            cut = soft(2.3, 2.9, np.abs((s % 13.0) - 6.5)) * soft(5.6, 4.8, up) * np.where(heel, soft(12, 16, y), soft(130, 145, y))
            cut = 1 - (1 - soft(4.0, 4.6, np.abs((s % 13.0) - 6.5)) * soft(6.0, 5.2, up) * np.where(heel, soft(8, 12, y), soft(150, 160, y)))
            p.h -= 2.6 * cut
            p.dark(1 - 0.75 * cut)
            line = np.exp(-(((up - 9.0) / 0.5) ** 2)) + np.where(heel, np.exp(-(((up - 17.0) / 0.5) ** 2)), 0)
            p.h -= 0.5 * line
            p.dark(1 - 0.4 * np.clip(line, 0, 1))
        else:
            heel = p.y < form.s["heel"]
            line = np.where(heel, np.exp(-((((up % 5.0) - 2.5) / 0.35) ** 2)) * soft(20, 17, up), 0)
            p.h -= 0.25 * line
            p.dark(1 - 0.3 * line)
        # The stitches on top of the welt, and the wheel's marks at its rim.
        flat = p.B > run[-3]
        P, out = form.foot(np.clip(p.a, 0, 1) / 2)
        off = ((p.P - P[None]) * out[None]).sum(-1)
        e = np.abs(off - (3.4 if boot else 2.4))
        pitch, long = (6.2, 4.6) if boot else (3.4, 2.5)
        k = np.abs((s % pitch) - pitch / 2)
        w = 0.85 if boot else 0.5
        stitch = np.where(flat, np.exp(-((e / w) ** 2)) * soft(long / 2 + 0.3, long / 2 - 0.3, k), 0)
        p.h += 0.5 * stitch
        p.tint((0.56, 0.47, 0.32) if boot else (0.09, 0.06, 0.045), 0.95 * stitch)
        p.dark(np.where(flat, 1 - 0.6 * soft(1.6, 0.0, off) - 0.2 * np.exp(-((e / 1.6) ** 2)) * (1 - stitch / 1.01), 1))
        rim = np.exp(-(((off - (5.7 if boot else 4.2)) / 0.6) ** 2)) * flat
        p.h += 0.2 * rim * np.sin(s * 2 * np.pi / 1.5)
        p.h += 0.05 * clouds(s / 1.3, p.z / 1.3, 3, 6)
        p.tint((0.2, 0.175, 0.14), 0.45 * np.exp(-np.clip(up, 0, None) / 3.0) * soft(-0.4, 0.6, spots) + 0.22 * soft(0.0, 0.8, spots) * soft(26, 6, up))
        p.tint((0.26, 0.23, 0.18), 0.3 * flat * soft(3.5, 0.5, off) * soft(-0.2, 0.7, spots))
    return p


def under(form, size):
    """The ground side: seen when a foot lifts."""
    st = form.style

    def at(a, b):
        X, Y = (b[None] - 0.5) * 2 * WAIST + 0 * a[:, None], a[:, None] * LONG + 0 * b[None]
        return np.stack([X, Y, form.under(Y)], -1)

    p = Part("under", size, at)
    w = np.linspace(0, 0.5, 300)
    ro, ri = form.side(w)[:, 0], form.side(1 - w)[:, 0]
    out = np.interp(p.y, ro[:, 1], ro[:, 0])
    inn = np.interp(p.y, ri[:, 1], ri[:, 0])
    rim = np.minimum(np.minimum(out - p.x, p.x - inn), np.minimum(p.y - ro[:, 1].min(), ro[:, 1].max() - p.y) * 1.3)  # from the edge, mm
    bend = np.exp(-(((p.y - 205) / 34) ** 2))
    worn = soft(0.0, 0.9, clouds(p.x / 26, p.y / 30, 3, 12) + 1.1 * np.exp(-((np.hypot(p.x - 8, p.y - 214) / 26) ** 2)) + 1.2 * np.exp(-((np.hypot(p.x - 14, p.y - 10) / 22) ** 2)) - 0.1)
    if st == "sneaker":
        p.c[:] = (0.30, 0.175, 0.075)  # crude rubber
        zig = p.y + 3.2 * np.abs(((p.x / 9.0) % 2) - 1) * 2
        k = np.abs((zig % 7.0) - 3.5)
        inside = soft(6.0, 7.0, rim)
        deep = soft(1.35, 0.85, k) * inside
        ball, heel = np.hypot(p.x - 2, p.y - 214), np.hypot(p.x, p.y - 42)
        for r, R in ((ball, 24), (heel, 17)):  # rings to turn on
            ring = soft(1.35, 0.85, np.abs((r % 6.0) - 3.0))
            deep = np.where(r < R, ring, deep) * np.where((r > R) & (r < R + 2.5), 0, 1) + soft(1.4, 0.8, np.abs(r - R - 1.6))
        deep = np.clip(deep, 0, 1) * inside
        deep = np.maximum(deep, soft(0.9, 0.5, np.abs(rim - 5.2)))
        p.h -= 1.6 * deep * (1 - 0.55 * worn)
        p.dark(1 - 0.5 * deep)
        p.tint((0.13, 0.105, 0.08), 0.55 * worn * (1 - deep) + 0.3 * deep)
    elif st == "boot":
        p.c[:] = (0.034, 0.031, 0.029)
        shank = soft(76, 84, p.y) * soft(158, 146, p.y)
        long = np.abs(p.x + 2) < 1.6
        bar = np.abs(((p.y + 0.18 * np.abs(p.x)) % 17.0) - 8.5)
        rimcut = (np.abs(((p.y + 4) % 13.0) - 6.5) < 2.1) & (rim < 13)
        deep = np.where(rim < 13, rimcut * 1.0, soft(3.4, 2.7, bar))
        deep = np.maximum(deep, soft(1.7, 1.2, np.abs(rim - 13.5)))
        deep = np.maximum(deep, long * 0.9) * (1 - shank)
        p.h -= 3.0 * deep * (1 - 0.35 * worn)
        p.dark(1 - 0.45 * deep)
        p.tint((0.2, 0.175, 0.14), 0.5 * deep * soft(-0.6, 0.6, clouds(p.x / 12, p.y / 12, 3, 21)) + 0.28 * worn)
    else:
        heel = p.y < form.s["heel"]
        p.c[:] = np.where(heel[..., None], (0.03, 0.027, 0.025), (0.16, 0.095, 0.05))
        channel = soft(1.0, 0.5, np.abs(rim - 6.0)) * ~heel
        p.h -= 0.7 * channel
        p.dark(1 - 0.45 * channel)
        dots = soft(1.5, 1.0, np.hypot((p.x % 6.0) - 3, (p.y % 6.0) - 3)) * heel * (rim > 5)
        p.h += 0.6 * dots
        streak = clouds(p.x / 3, p.y / 26, 4, 8)
        p.h += 0.12 * streak
        p.tint((0.075, 0.055, 0.04), (0.55 * worn + 0.25 * soft(0, 0.8, streak)) * ~heel)
        p.tint((0.12, 0.1, 0.08), 0.3 * worn * heel)
    p.h -= 0.25 * bend * soft(0.75, 1.0, np.abs((((p.y + 4 * noise(p.x / 30, p.y / 30, 3)) / 8.0) % 1) - 0.5) * 2)
    p.dark(1 - 0.35 * np.exp(-np.clip(rim, 0, None) / 1.2))
    return p


def tongue(form, size):
    """Upright in its picture: a goes up along the shoe, b across it."""
    s = form.s
    A, B, mid, nn = form.gap(np.linspace(0, 1, 40))
    long = np.linalg.norm(np.diff(mid, axis=0), axis=1).sum()
    total = long * 1.3 + s["tongue"] + 4.0
    wide = 2 * 8 + np.linalg.norm(A - B, axis=1).mean()

    def at(a, b):
        return np.stack([(b[None] - 0.5) * wide + 0 * a[:, None], a[:, None] * total + 0 * b[None], 0 * a[:, None] * b[None]], -1)

    p = Part("tongue", size, at)
    leather(p, 9, 0.05, 0.0, 0.7)
    out = np.abs(p.x)
    if form.style == "sneaker":
        p.h += 1.6 * soft(wide * 0.36, wide * 0.18, out) * soft(0, 0.2, p.A)
        d = np.abs(out - wide * 0.38)
        p.stitches(np.abs(p.x - np.sign(p.x) * wide * 0.38), p.y, 0.0, thread=1.1)
        p.dark(1 - 0.1 * np.exp(-((d / 1.2) ** 2)))
    top = total - 4.0 - p.y
    p.stitches(np.abs(top - 4.0), p.x + 40, 0.0, thread=1.2)
    # Under the edges and the laces it is dark.
    p.dark(0.55 + 0.45 * soft(long * 1.16, long * 1.32, p.y))
    p.dark(1 - 0.5 * soft(wide / 2 - 9, wide / 2 - 4, out))
    p.dark(0.3 + 0.7 * soft(long * 0.2, long * 0.45, p.y))
    b, _, _, _ = form.eyelets()
    for k in b:
        p.dark(1 - 0.28 * np.exp(-(((p.y - long * (0.3 + k)) / 3.6) ** 2)))
    return p


def lace(form, size):
    lw = form.s["lace"][0]

    def at(a, b):
        return np.stack([a[:, None] * 62.0 + 0 * b[None], b[None] * lw + 0 * a[:, None], 0 * a[:, None] * b[None]], -1)

    p = Part("lace", size, at)
    p.c[:] = {"sneaker": (0.60, 0.585, 0.54), "boot": (0.085, 0.055, 0.032), "derby": (0.03, 0.024, 0.02)}[form.style]
    p.r[:] = 0.88
    e = np.abs(p.b[:, None] - 0.5) * 2 + 0 * p.h
    v = (p.x / 1.55 + 0.8 * e * lw / 3) % 1  # plaited: the threads run to its edges
    knot = np.sqrt(np.clip(1 - ((v - 0.5) / 0.55) ** 2, 0, 1))
    p.h += 0.28 * knot
    p.dark(0.55 + 0.52 * knot)
    p.dark(1 - 0.35 * soft(0.72, 1.0, e))
    if form.style == "boot":
        fleck = ((p.x / 1.55 + 0.8 * e * lw / 3) % 4 < 1) & (e < 0.8)
        p.tint((0.34, 0.24, 0.12), 0.75 * fleck * knot)
    p.dark(1 + 0.1 * clouds(p.x / 6, p.y / 3, 3, 4))
    return p


def eyelet(form, size):
    def at(a, b):
        return np.stack([(a[:, None] - 0.5) * 7 + 0 * b[None], (b[None] - 0.5) * 7 + 0 * a[:, None], 0 * a[:, None] * b[None]], -1)

    p = Part("eyelet", size, at)
    r = np.hypot(p.x, p.y)
    p.c[:] = (0.40, 0.27, 0.105) if form.style == "boot" else (0.52, 0.51, 0.49)
    p.r[:] = 0.3
    p.h += 0.9 * np.sqrt(np.clip(1 - ((r - 2.55) / 1.0) ** 2, 0, 1))
    p.dark(1 - 0.35 * soft(3.0, 3.6, r))
    p.tint((0.008, 0.008, 0.008), soft(1.95, 1.55, r))
    return p


def lining(form, size):
    """The inside: the light goes with the depth."""
    def at(a, b):
        return np.stack([a[:, None] * 125.0 + 0 * b[None], (b[None] - 0.1) * 40 + 0 * a[:, None], 0 * a[:, None] * b[None]], -1)

    p = Part("lining", size, at)
    p.c[:] = {"sneaker": (0.17, 0.17, 0.18), "boot": (0.21, 0.125, 0.065), "derby": (0.24, 0.17, 0.11)}[form.style]
    if form.style == "sneaker":
        k = 0.5 + 0.5 * np.sin(p.x * 2 * np.pi / 1.6) * np.sin(p.y * 2 * np.pi / 1.6)
        p.h += 0.25 * k
        p.dark(0.75 + 0.35 * k)
    else:
        leather(p, 5, 0.05, 0.0, 0.5)
    p.dark(0.12 + 0.88 * soft(0.15, 0.95, p.B) ** 1.4)
    return p


def paint(style, size=1024):
    """(size / 2, size, 4): colour and roughness; (size / 2, size, 3): normals."""
    form = Form(style)
    h = size // 2
    col, nor = np.full((h, size, 4), 0.1), np.zeros((h, size, 3))
    col[..., 3] = 0.8
    nor[..., 2] = 1
    for make in (lining, lace, eyelet, tongue, under, side, upper):
        p = make(form, size)
        c, n, o = p.finish()
        x0, y0, x1, y1 = p.px
        X0, Y0, X1, Y1 = max(0, x0 - o), max(0, y0 - o), min(size, x1 + o), min(h, y1 + o)
        cut = (slice(Y0 - y0 + o, Y1 - y0 + o), slice(X0 - x0 + o, X1 - x0 + o))
        col[Y0:Y1, X0:X1], nor[Y0:Y1, X0:X1] = c[cut], n[cut]
    return np.clip(col, 0, 1).astype(np.float32), nor.astype(np.float32)
