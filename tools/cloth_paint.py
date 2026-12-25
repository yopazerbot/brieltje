"""The pictures of the clothes, a garment each, laid out as `PLACES` in tools/crowd_layout.py says: for tools/crowd_maps.py.

MakeHuman's pictures of its outfits (CC0) are where they begin: the photograph of the jeans, the stripes of the shirts, the folds
in their relief. The rest is drawn anew, three times as fine as it gets: a jacket's seams, narrow and stitched, where MakeHuman
painted dark bands of 2 cm, its worn edges and buttons; a jumper's ribs, and the lines where it is linked together. The threads
and the stitches of the cloth itself are not in here: the page lays them over all of it (web/src/net/figureFine.ts).

Lengths are millimetres of cloth, lines in the old picture's own places (x to the right, y down, 0 to 1).
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

import cloth_draped
from cloth_net import Net, mirror, place
from crowd_layout import CLOTH, FIXED, MIRROR, PLACES, SAME, TOP
from crowd_maps import cloud, lin, lum, only

FINER = 3
DEEP_SHADE = 0.5


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(x, wide):
    return np.exp(-((x / wide) ** 2))


def noise(x, seed):
    """Smooth noise along a line, -1 to 1, with a turn at about every whole number."""
    r = np.random.default_rng(seed).uniform(-1, 1, 4096).astype(np.float32)
    i = np.floor(x).astype(np.int32)
    f = x - i
    f = f * f * (3 - 2 * f)
    return r[i % 4096] * (1 - f) + r[(i + 1) % 4096] * f


def rounded(points, step=0.0015):
    """A line through these points without corners (Catmull-Rom), in small steps."""
    p = np.asarray(points, float)
    if len(p) < 3:
        return p
    q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        for t in np.linspace(0, 1, max(2, int(np.hypot(*(c - b)) / step)), endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    return np.array(out + [p[-1]])


class Sheet:
    """One garment's picture as it is painted: which piece of cloth is where in it, and what MakeHuman's pictures have there."""

    def __init__(self, pack, name, size):
        self.name, self.size, self.fine = name, size, size * FINER
        self.asset = "male_casualsuit03" if name == "jeans" else CLOTH[name][1]
        self.dir = Path(pack) / "clothes" / self.asset
        self.net = net = Net(pack, self.asset)
        self.mm = PLACES[name][0] * 1000 / self.fine  # a pixel
        twice = {**SAME.get(self.asset, {}), **MIRROR.get(self.asset, {})}
        where = {k: place(net, k) for k in range(len(net.pieces)) if k not in twice}
        self.to = {k: w[1:] for k, w in where.items() if w[0] == name}
        im = Image.new("L", (self.fine, self.fine))
        d = ImageDraw.Draw(im)
        for k in self.to:
            for c in net.pieces[k]:
                d.polygon([tuple(p) for p in self.px(k, net.vt[[a[1] for a in c]])], fill=k + 1, outline=k + 1)
        self.who = np.asarray(im).astype(np.int16) - 1
        self.mask = self.who >= 0
        self.box = {}
        for k in self.to:
            y, x = np.nonzero(self.who == k)
            self.box[k] = (slice(max(0, y.min() - 6), y.max() + 7), slice(max(0, x.min() - 6), x.max() + 7))
        self.yy, self.xx = (np.mgrid[0:self.fine, 0:self.fine].astype(np.float32) + 0.5) * self.mm

    def px(self, k, uv):
        """Places of the old net (v up) as pixels of this picture (y down)."""
        turn, move = self.to[k]
        p = np.asarray(uv, float) @ turn.T + move
        return np.stack([p[:, 0], 1 - p[:, 1]], 1) * self.fine

    def back(self, k):
        """And the other way, for one piece: old x and y (both down from the top left) = m @ (x, y) + b, in shares of a picture."""
        turn, move = self.to[k]
        inv = np.linalg.inv(turn)
        flip = np.diag([1.0, -1.0])
        return flip @ inv @ flip, flip @ inv @ (np.array([0, 1.0]) - move) + np.array([0, 1.0])

    def take(self, word, flat=0.0, other=None):
        """One of MakeHuman's pictures as it lies here (0 to 1, a third axis for its colours). `other` (a piece, its mirror on the body):
        that piece as the other one looks."""
        path = only(self.dir, word)
        im = Image.open(path)
        bands = [b.convert("F") for b in (im.split()[:3] if len(im.getbands()) >= 3 else im.split()[:1])]
        out = np.full((self.fine, self.fine, len(bands)), flat, np.float32)
        for k, (rows, cols) in self.box.items():
            m, b = self.back(k)
            if other and other[0] == k:
                a, move = mirror(self.net, *other)
                flip = np.diag([1.0, -1.0])
                a, move = flip @ a @ flip, flip @ (a @ np.array([0, 1.0]) + move) + np.array([0, 1.0])
                m, b = a @ m, a @ b + move
            m, b = m * im.width / self.fine, b * im.width
            b = b + m @ np.array([cols.start, rows.start])
            wide = (cols.stop - cols.start, rows.stop - rows.start)
            mine = self.who[rows, cols] == k
            for i, band in enumerate(bands):
                got = np.asarray(band.transform(wide, Image.Transform.AFFINE, (m[0, 0], m[0, 1], b[0], m[1, 0], m[1, 1], b[1]), Image.Resampling.BICUBIC)) / 255
                out[rows, cols, i][mine] = got[mine]
        return np.clip(out, 0, 1)

    def old(self):
        """Every point's place in the old picture (x, y down)."""
        x, y = np.zeros((2, self.fine, self.fine), np.float32)
        for k, (rows, cols) in self.box.items():
            m, b = self.back(k)
            yy, xx = np.mgrid[rows, cols] + 0.5
            mine = self.who[rows, cols] == k
            x[rows, cols][mine] = ((m[0, 0] * xx + m[0, 1] * yy) / self.fine + b[0])[mine]
            y[rows, cols][mine] = ((m[1, 0] * xx + m[1, 1] * yy) / self.fine + b[1])[mine]
        return x, y

    def lean(self, other=None):
        """MakeHuman's relief as how steep it is, to the right and up in this picture."""
        n = self.take("normal", 0.5, other) * 2 - 1
        n[~self.mask] = (0, 0, 1)
        g = -n[..., :2] / np.maximum(n[..., 2:], 0.25)
        for k, (rows, cols) in self.box.items():
            turn = self.to[k][0]
            if other and other[0] == k:
                turn = turn @ np.linalg.inv(mirror(self.net, *other)[0])
            turn = turn / math.sqrt(abs(np.linalg.det(turn)))
            mine = self.who[rows, cols] == k
            g[rows, cols][mine] = g[rows, cols][mine] @ turn.T.astype(np.float32)
        return g

    def steep(self, h):
        """How steep a height (mm) is, to the right and up."""
        gx = np.zeros_like(h)
        gy = np.zeros_like(h)
        gx[:, 1:-1] = (h[:, 2:] - h[:, :-2]) / (2 * self.mm)
        gy[1:-1] = (h[:-2] - h[2:]) / (2 * self.mm)
        for axis, g in ((1, gx), (0, gy)):  # not over a piece's edge
            for by in (-1, 1):
                g[np.roll(self.who, by, axis) != self.who] = 0
        return np.dstack([gx, gy])

    def blur(self, a, wide, weight=None):
        """Smoothed over `wide` mm, each piece within itself; with `weight`, what has none is filled in from round it."""
        a = np.asarray(a, np.float32)
        out = a.copy()
        for k, (rows, cols) in self.box.items():
            mine = self.who[rows, cols] == k
            w = mine.astype(np.float32) if weight is None else mine * weight[rows, cols]
            r = wide / self.mm
            pad = int(3 * r) + 2
            h, l = w.shape
            fy, fx = np.fft.fftfreq(h + pad)[:, None], np.fft.rfftfreq(l + pad)[None]
            g = np.exp(-2 * (math.pi * r) ** 2 * (fy * fy + fx * fx))

            def run(x):
                return np.fft.irfft2(np.fft.rfft2(x, (h + pad, l + pad)) * g, (h + pad, l + pad))[:h, :l]

            tot = np.maximum(run(w), 1e-5)
            part = a[rows, cols]
            for i in np.ndindex(part.shape[2:]):
                part_i = part[(slice(None), slice(None), *i)]
                got = (run(part_i * w) / tot).astype(np.float32)
                out[(rows, cols, *i)] = np.where(mine, got, out[(rows, cols, *i)])
        return out

    def edges(self):
        """The pieces' edges as lines: [(piece, what, to which piece, pixels, the points on the body)]. What: 'open', 'fold' where the
        cloth is turned in, 'sewn' to another piece (or to itself)."""
        net, at = self.net, {}
        for k, piece in enumerate(net.pieces):
            for c in piece:
                p = net.v[[a[0] for a in c]]
                n = sum(np.cross(p[i] - p[0], p[i + 1] - p[0]) for i in range(1, len(c) - 1))
                n = n / (np.linalg.norm(n) + 1e-12)
                for a, b in zip(c, c[1:] + c[:1]):
                    at.setdefault(frozenset((a[0], b[0])), []).append((k, a, b, n))
        links = {}
        for u in at.values():
            for i, (k, a, b, n) in enumerate(u):
                if k not in self.to:
                    continue
                rest = [x for j, x in enumerate(u) if j != i]
                if not rest:
                    links.setdefault((k, "open", k), []).append((a, b))
                    continue
                other = rest[0]
                mine, its = ({v: net.vt[t] for v, t in (x, y)} for x, y in ((a, b), other[1:3]))
                if k == other[0] and all(np.abs(mine[v] - its[v]).max() < 1e-3 for v in mine):  # the same cloth goes on
                    if n @ other[3] < 0.5 and i == 0:
                        links.setdefault((k, "fold", k), []).append((a, b))
                else:
                    links.setdefault((k, "sewn", other[0]), []).append((a, b))
        out = []
        for (k, what, to), pairs in links.items():
            nxt = {}
            for a, b in pairs:
                nxt.setdefault(a, []).append(b)
                nxt.setdefault(b, []).append(a)
            left = {frozenset(p) for p in pairs}
            while left:
                ends = [a for e in left for a in e if sum(frozenset((a, b)) in left for b in nxt[a]) == 1]
                line = [min(ends) if ends else min(min(e) for e in left)]
                while True:
                    on = [b for b in nxt[line[-1]] if frozenset((line[-1], b)) in left]
                    if not on:
                        break
                    left.discard(frozenset((line[-1], on[0])))
                    line.append(on[0])
                out.append((k, what, to, self.px(k, net.vt[[t for _, t in line]]), net.v[[v for v, _ in line]]))
        return out

    def line(self, k, points):
        """A line drawn in the old picture, as pixels here; on a piece that is another's mirror, `points` of that one."""
        p = rounded(points)
        return self.px(k, np.stack([p[:, 0], 1 - p[:, 1]], 1))

    def near(self, lines, reach):
        """For every point up to `reach` mm from one of these lines [(piece, pixels)]: how far from it (to its left less than 0; far
        off: 1e6), and how far along it."""
        far, along = np.full((self.fine, self.fine), 1e6, np.float32), np.zeros((self.fine, self.fine), np.float32)
        r = reach / self.mm
        run = 0.0
        for k, p in lines:
            for a, b in zip(p, p[1:]):
                d = b - a
                long = float(np.hypot(*d))
                if long < 1e-6:
                    continue
                x0, y0 = np.maximum(0, np.floor(np.minimum(a, b) - r)).astype(int)
                x1, y1 = np.minimum(self.fine, np.ceil(np.maximum(a, b) + r)).astype(int)
                if x0 < x1 and y0 < y1:
                    y, x = np.ogrid[y0:y1, x0:x1]
                    x, y = x + 0.5 - a[0], y + 0.5 - a[1]
                    t = np.clip((x * d[0] + y * d[1]) / long**2, 0, 1)
                    gone = np.hypot(x - t * d[0], y - t * d[1])
                    box = far[y0:y1, x0:x1]
                    new = (gone * self.mm < np.abs(box)) & (gone < r) & (self.who[y0:y1, x0:x1] == k)
                    box[new] = (gone * self.mm * np.where(d[0] * y - d[1] * x < 0, -1, 1))[new]
                    along[y0:y1, x0:x1][new] = (run + t * long * self.mm)[new]
                run += long * self.mm
            run += 50
        return far, along

    def down(self, a):
        """As large as the picture will be: what lies outside the pieces counts for nothing."""
        n, w = self.size, self.mask.astype(np.float32)
        a = a if a.ndim == 3 else a[..., None]
        part = lambda x: x.reshape(n, FINER, n, FINER, -1).sum((1, 3))  # noqa: E731
        tot = part(w)
        return part(a * w[..., None]) / np.maximum(tot, 1e-6), tot[..., 0] > 0


def row(d, along, at, long=3.3, thread=0.5):
    """A row of stitches `at` mm from a line: 1 where the thread lies on top of the cloth."""
    on = np.abs((along / long) % 1 - 0.5)
    return bell(d - at, thread) * smooth(0.46, 0.34, on)


def seam(d, along, felled, seed):
    """Two pieces sewn together: how high the cloth lies there, and where its thread is. Felled (jeans, a work jacket): the
    seam's own cloth lies under a band 8 mm wide to the right, with two rows of stitches; else one row beside it. The thread
    draws the cloth together: small folds across the seam, further apart in one place than in another."""
    side = 1 if felled else -1
    pull = noise(along / 8.5 + 0.02 * d, seed) + 0.6 * noise(along / 4.7, seed + 1)
    pull = pull * (0.55 + 0.45 * noise(along / 90, seed + 2)) * np.exp(-np.abs(d - (4 if felled else 0)) / 6.5)
    rows = row(d, along, 1.6 * side) + (row(d, along + 1.4, 7.0) if felled else 0)
    groove = bell(d - 1.6 * side, 1.0) + (bell(d - 7.0, 1.0) if felled else 0)
    high = 0.32 * pull - 0.6 * bell(d, 0.8) - 0.26 * groove + 0.22 * rows
    if felled:
        high = high + 0.8 * smooth(0, 1.2, d) * smooth(9.4, 7.6, d)
    return np.where(np.abs(d) < 40, high, 0), np.where(np.abs(d) < 40, rows, 0)


def worn(s, h, light, dark, wide=3.0):
    """How the cloth looks where it stands up and where it lies deep: rubbed lighter, and in its own shade."""
    out = h - s.blur(h, wide)
    return 1 + light * smooth(0.04, 0.6, out) - dark * smooth(0.05, 0.7, -out)


# ---- The garments. Each gives its colour (half of how much lighter than its own it is, or the colour itself), what of it is no
# thread or metal of another colour, and how steep it is.
# The felled seams of the jacket, on its back, its left front and its left sleeve (the right ones are their mirror).
JACKET_SEAMS = {
    2: (((0.0452, 0.3255), (0.08, 0.3262), (0.12, 0.3264), (0.16, 0.3262), (0.1948, 0.3255)),
        ((0.0640, 0.3285), (0.0676, 0.3608), (0.0709, 0.3828), (0.0731, 0.4026), (0.0736, 0.4224), (0.0716, 0.4422), (0.0676, 0.4587), (0.0628, 0.4730), (0.0598, 0.4928), (0.0590, 0.5126), (0.0590, 0.5300)),
        ((0.1834, 0.5300), (0.1836, 0.5126), (0.1832, 0.4928), (0.1794, 0.4730), (0.1753, 0.4587), (0.1713, 0.4422), (0.1693, 0.4224), (0.1698, 0.4026), (0.1720, 0.3828), (0.1753, 0.3608), (0.1788, 0.3285)),
        ((0.0430, 0.2440), (0.0467, 0.2706), (0.0474, 0.2904), (0.0458, 0.3080), (0.0438, 0.3215), (0.0380, 0.3344), (0.0281, 0.3454), (0.0140, 0.3600)),
        ((0.2262, 0.3640), (0.2115, 0.3498), (0.2016, 0.3366), (0.1957, 0.3212), (0.1933, 0.3080), (0.1917, 0.2904), (0.1924, 0.2706), (0.1965, 0.2440))),
    3: (((0.7620, 0.8060), (0.7366, 0.8032), (0.7189, 0.7999), (0.7035, 0.7922), (0.6936, 0.7845), (0.6870, 0.7713), (0.6830, 0.7603), (0.6837, 0.7449), (0.6833, 0.7273), (0.6819, 0.7096), (0.6826, 0.6900)),
        ((0.6370, 0.7735), (0.6500, 0.7718), (0.6595, 0.7713), (0.6859, 0.7731))),
    6: (((0.4555, 0.2930), (0.4644, 0.3136), (0.4775, 0.3379), (0.4887, 0.3566), (0.5018, 0.3753), (0.5149, 0.3968), (0.5242, 0.4164), (0.5317, 0.4351), (0.5364, 0.4519), (0.5392, 0.4706), (0.5388, 0.4840)),),
}
# And where MakeHuman's relief has more of its own: no folds are taken from there.
JACKET_WELTS = {3: (((0.6617, 0.6843), (0.6815, 0.6927)), ((0.6231, 0.8220), (0.6264, 0.8639), (0.6352, 0.9123), (0.6452, 0.9652), (0.6480, 0.9780)), ((0.6480, 0.9780), (0.6925, 0.9750), (0.7784, 0.9773)),
                    ((0.6855, 0.8617), (0.6888, 0.8947)), ((0.6530, 0.9013), (0.7080, 0.8958)), ((0.6848, 0.8035), (0.7250, 0.8035)))}


def both(s, lines):
    """Lines of the left pieces, and of the right ones as their mirror: [(piece, pixels)]."""
    left = {3: 9, 6: 12}
    out = []
    for k, mine in lines.items():
        for p in mine:
            out.append((k, s.line(k, p)))
            if k in left:
                m, b = mirror(s.net, k, left[k])
                q = np.array(p) @ np.diag([1, -1]) + [0, 1]
                q = (q @ m.T + b) @ np.diag([1, -1]) + [0, 1]
                out.append((left[k], s.line(left[k], q)[::-1]))
    return out


def jacket(s):
    edges = s.edges()
    shirt = np.isin(s.who, (15, 16, 17, 18))
    pockets, flaps = (7, 8), (4, 5)
    n = s.fine
    # What the relief has of folds, without its welts, its weave and the smeared rim of every piece.
    outline, _ = s.near([(k, p) for k, what, to, p, _ in edges if what != "fold"], 30)
    welts, _ = s.near(both(s, JACKET_SEAMS) + both(s, JACKET_WELTS), 30)
    clean = smooth(12, 17, np.abs(outline)) * smooth(9, 15, np.abs(welts))
    clean = np.where(np.isin(s.who, pockets + flaps), smooth(20, 28, np.abs(outline)), clean)
    lean = s.lean()
    clean = np.where(shirt, smooth(3, 6, np.abs(outline)), clean)
    lean = np.where(shirt[..., None], lean * clean[..., None], s.blur(s.blur(lean, 7, clean) * (1 - clean[..., None]) + lean * clean[..., None], 1.6))

    h = np.zeros((n, n), np.float32)
    thread = np.zeros_like(h)
    # The long seams.
    d, along = s.near(both(s, JACKET_SEAMS), 45)
    a, b = seam(d, along, True, 5)
    h, thread = h + a, thread + b
    # Where two pieces meet with no seam in the old picture: the sides and under the sleeves.
    d, along = s.near([(k, p) for k, what, to, p, _ in edges if what == "sewn" and ({k, to} <= {2, 3, 9} or (k == to and k in (6, 12)))], 45)
    a, b = seam(-np.abs(d), along, False, 9)
    h, thread = h + a, thread + b
    # Hems, cuffs, the front's edges, the collar's: turned in and stitched down, a hand's or a finger's width from the edge.
    rim = np.zeros_like(h)
    for pieces, what, rows in (((2, 3, 9), ("open", "fold"), (7, 27)), ((6, 12), ("open", "fold"), (8, 38)), ((0,), ("open", "sewn"), (6,))):
        mine = [(k, p) for k, w, to, p, v in edges if k in pieces and w in what and not (k != 0 and w == "fold" and v[:, 1].mean() > 0.4) and not (k == 2 and v[:, 1].mean() > 0.4)]
        d, along = s.near(mine, 70)
        d = np.abs(d)
        for at in rows:
            pull = (noise(along / 9, 31 + at) + 0.6 * noise(along / 5, 37 + at)) * np.exp(-np.abs(d - at) / 6)
            on = row(d, along, at)
            h += np.where(d < 65, 0.24 * pull - 0.24 * bell(d - at, 1.0) + 0.2 * on, 0)
            thread += np.where(d < 65, on, 0)
        h += np.where(d < 65, 0.5 * smooth(rows[-1] + 2.5, rows[-1] + 0.5, d), 0)  # two layers thick
        rim = np.maximum(rim, np.where(d < 65, bell(d - 1.5, 3.5), 0))
    # Pockets and their flaps: sewn on along their edge, folds in the cloth between.
    mine = [(k, p) for k, w, to, p, _ in edges if k in pockets + flaps and w != "fold"]
    d, along = s.near(mine, 45)
    d = np.abs(d)
    for at in (13.0, 19.0):
        on = row(d, along + at, at)
        pull = noise(along / 8, 53) * np.exp(-np.abs(d - 16) / 7)
        h += np.where(d < 40, 0.2 * pull - 0.24 * bell(d - at, 1.0) + 0.2 * on, 0)
        thread += np.where(d < 40, on, 0)
    rim = np.maximum(rim, np.where(d < 40, 0.8 * bell(d - 9, 3.0), 0))
    # A button on each flap.
    for k in flaps:
        rows, cols = s.box[k]
        x, y = (cols.start + cols.stop) / 2 * s.mm, (rows.start + rows.stop) / 2 * s.mm
        r = np.hypot(s.xx - x, s.yy - y)
        h += 2.0 * smooth(8.6, 7.6, r) - 0.5 * smooth(6.4, 5.2, r)
        for i in range(4):
            q = np.hypot(s.xx - x - 1.7 * math.cos(math.pi * (0.25 + i / 2)), s.yy - y - 1.7 * math.sin(math.pi * (0.25 + i / 2)))
            h -= 1.2 * smooth(1.0, 0.5, q)
        rim = np.where(r < 9, 0, rim)

    even = 1 + 0.10 * (cloud(n, 22, 4, 3) - 0.5) + 0.05 * (cloud(n, 170, 2, 4) - 0.5)
    c = even * worn(s, h, 0.22, 0.42) * (1 + 0.10 * np.clip(thread, 0, 1)) * (1 + 0.16 * rim * (0.6 + 0.8 * cloud(n, 90, 3, 6)))
    out = np.repeat((0.5 * np.clip(c, 0, 1.9))[..., None], 3, 2)
    # The shirt under it: off-white with its soft grey stripes, whatever the jacket's colour.
    L = lum(lin(s.take("diffuse")))
    rel = np.clip(L / L[shirt].mean(), 0, 4)
    out[shirt] = ((0.36 * rel[..., None] ** 0.4) * np.array([1.0, 0.97, 0.9], np.float32))[shirt]
    h[shirt] = 0
    return out, np.ones_like(h), lean + s.steep(h)


def jumper(s):
    edges = s.edges()
    n = s.fine
    h, c = np.zeros((n, n), np.float32), 1 + 0.10 * (cloud(n, 30, 4, 13) - 0.5) + 0.12 * (cloud(n, 260, 2, 14) - 0.5)
    ribs = np.zeros_like(h)

    # The welt below, the cuffs and the collar: ribs, 7 mm from one to the next, drawn in at their upper end.
    for pieces, low, high, wide, by_line in (((2, 3), 0.0, 0.3, 58, False), ((4, 5), 0.0, 0.5, 60, False), ((2, 3), 0.55, 0.9, 24, True)):
        mine = [(k, p) for k, what, _, p, v in edges if k in pieces and what == ("fold" if by_line else "open") and low < v[:, 1].mean() < high]
        d, along = s.near(mine, wide + 60)
        d = np.abs(d)
        across = (along if by_line else s.xx) * 2 * math.pi / 7.0
        in_ = smooth(wide + 1.5, wide - 1.5, d)
        up = (0.5 + 0.5 * np.cos(across)) ** 0.75
        ribs = np.maximum(ribs, in_)
        h += in_ * 1.25 * up * smooth(-0.5, 4, d)
        c *= 1 - in_ * 0.34 * (1 - up)
        above = smooth(wide - 2, wide + 3, d) * np.exp(-np.maximum(0, d - wide) / 16) * (d < 1e5)
        h += above * (0.7 * noise((along if by_line else s.xx) / 10, 61) + 0.5 * noise((along if by_line else s.xx) / 21, 67))
        c *= 1 - 0.16 * bell(d - wide - 0.8, 1.6)
    # Linked together at the shoulders, the sleeves and the sides: a groove with a small ridge on either side.
    d, along = s.near([(k, p) for k, what, _, p, _ in edges if what == "sewn"], 30)
    d = np.abs(d)
    pull = noise(along / 10, 71) * np.exp(-d / 9)
    h += np.where(d < 28, 0.8 * bell(d - 3.2, 1.8) - 1.0 * bell(d, 1.2) + 0.35 * pull, 0)
    c *= 1 - np.where(d < 28, 0.35 * bell(d, 1.5), 0)
    return np.repeat((0.5 * np.clip(c, 0, 1.9))[..., None], 3, 2), np.ones_like(h), s.steep(h)


# In the photograph of the jeans: the maker's leather label at the back of the waist (piece, x0, y0, x1, y1), where the other leg's
# waist goes over it; the line stitched on the back pockets, that they go without; and the unwashed band along the pockets' top, a
# dark bar from behind, which gets as light as the pocket under it.
LABEL = (1, 0.531, 0.0, 0.609, 0.050)
POCKETS = ((0.516, 0.084, 0.640, 0.126), (0.258, 0.092, 0.364, 0.134))
BANDS = (((0.520, 0.056, 0.636, 0.082), (0.535, 0.100, 0.620, 0.112)), ((0.255, 0.066, 0.362, 0.096), (0.275, 0.104, 0.345, 0.116)))


def within(x, y, box, soft=0.004):
    """1 inside a box in the old picture, 0 outside, over `soft` of it."""
    return smooth(0, soft, np.minimum(np.minimum(x - box[0], box[2] - x), np.minimum(y - box[1], box[3] - y)))


def jeans(s):
    x, y = s.old()
    legs = sorted(s.to)
    from_, over_ = legs[1 - LABEL[0]], legs[LABEL[0]]
    label = within(x, y, LABEL[1:], 0.003) * (s.who == over_)
    c, lean = lin(s.take("diffuse")), s.lean()
    c = c * (1 - label[..., None]) + lin(s.take("diffuse", other=(over_, from_))) * label[..., None]
    lean = lean * (1 - label[..., None]) + s.lean(other=(over_, from_)) * label[..., None]
    L = lum(c)
    waist, _ = s.near([(k, p) for k, what, _, p, v in s.edges() if what == "open" and v[:, 1].mean() > 0], 20)
    orange = smooth(0.02, 0.20, (c[..., 0] - c[..., 2]) / np.maximum(L, 0.01)) * smooth(8, 12, np.abs(waist))
    line = np.maximum(*(within(x, y, box) for box in POCKETS)) * smooth(0.05, 0.3, s.blur(orange, 1.2) * 2)
    even = s.blur(L, 2.5)
    for band, under in BANDS:
        want = float(np.median(L[within(x, y, under) > 0.9]))
        dark = within(x, y, band) * smooth(0.62, 0.40, even / want)
        L = L * (1 + dark * (0.92 * want / np.maximum(even, 0.02) - 1))
    grain = 1 + 0.30 * (cloud(s.fine, 300, 2, 21) - 0.5)
    L = L * (1 - line) + s.blur(L, 5, 1 - line) * grain * line
    lean = lean * (1 - line[..., None]) + s.blur(lean, 5, 1 - line) * line[..., None]
    orange = orange * (1 - line)
    ref = float(np.median(L[s.mask]))
    over = np.clip((L - ref) / (0.6 - ref), 0, 1)
    v = np.where(L < ref, 0.5 * (np.maximum(L, 0) / ref) ** 0.9, 0.5 + 0.5 * over)
    return np.repeat(v[..., None], 3, 2).astype(np.float32), 1 - orange, lean


def dyed(s):
    """A garment as MakeHuman has it: its stripes, folds and shadows, in the palette's colour; what keeps its own is as it is."""
    rule = CLOTH[s.name][2]
    c = s.take("diffuse")
    x, y = s.old()
    slot = np.full(s.mask.shape, TOP) if s.name == "stripes" else rule(x, y, c if s.name == "suit" else s.blur(c, 21))
    light = lin(c)
    if only(s.dir, "_ao"):  # its shade in the small: the rest of it is the figure's (tools/crowd.py `shade`)
        ao = s.take("_ao")[..., 0]
        light = light * np.clip((0.2 + ao) / (0.2 + s.blur(ao, 45)), 0.4, 1.1)[..., None]
    L = lum(light)
    out = light.copy()
    for k in np.unique(slot[s.mask]):
        m = (slot == k) & s.mask
        if k in (-1, FIXED):
            continue
        rel = np.clip(L[m] / L[m].mean(), 0, 4)
        # The two-tone shirts' stripes are softened: any colour of the palette goes with them then.
        out[m] = (rel ** (0.35 if s.name in ("stripes", "skirt") and k == TOP else 0.8) * 0.5)[:, None]
    lean = s.lean() if only(s.dir, "normal") else s.steep(s.blur(L / L[s.mask].mean(), 1.2) * 1.4)
    return out, np.ones(s.mask.shape, np.float32), lean


def paint(pack, name, size):
    """A garment's picture (colour and alpha) and its relief, `size` pixels wide, and which of them it uses."""
    s = Sheet(pack, name, size)
    rgb, alpha, lean = {"jacket": jacket, "jumper": jumper, "jeans": jeans}.get(name, dyed)(s)
    (col, used), (g, _) = s.down(np.dstack([rgb, alpha])), s.down(lean)
    hangs = cloth_draped.folds(name, size)
    if hangs:  # how it falls (tools/cloth_drape.py): its folds, and the shade in them and under a collar
        g = g + hangs[0]
        col[..., :3] *= (1 - DEEP_SHADE + DEEP_SHADE * hangs[1])[..., None]
    n = np.dstack([-g, np.ones(g.shape[:2])])
    return col, n / np.linalg.norm(n, axis=-1, keepdims=True), used
