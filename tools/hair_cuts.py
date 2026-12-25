"""Haircuts for the villagers near the eye (tools/crowd.py) and the players' man (tools/everyday.py), each grown on the head
that wears it.

The players' woman's (tools/hair_cards.py) was made on her own head. Here a cut is described once, on the players' man's, and
any other head is brought to that one by marks on its skin (`Frame`), so that the hairline, the parting and the
length come out right on a child as on a farmer.

Each lock goes its own way (`Cut.fall`): from its root as it is combed, over the head, and down by its own weight to where it
is cut, beside the neck and over the shoulders, the upper ones over those that grow lower down. Under them all lies the scalp
once more in the hair's colour, dark: what shows between the locks. Only each lock's middle line is written
(`hair_cards.Head.packed`); the page makes the strips from it (web/src/net/hairLocks.ts).
"""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

import hair_cards
from hair_cards import COMBED, LOOSE, THICK, Cropped, Head, Line, Surface, cropped, unit

MIDDLE = np.array([0.0, 1.69, 0.065])  # of the players' man's head, in the page's axes (y up, z ahead)
# Corners of MakeHuman's skin in its picture (u, v down), and where they are on the players' man and woman.
MARKS = (
    ((0.0360, 0.5912), (0.000, 1.780, 0.079), (0.000, 1.771, 0.033)),
    ((0.4458, 0.5005), (0.000, 1.562, 0.175), (0.000, 1.551, 0.139)),
    ((0.3506, 0.9700), (-0.007, 1.606, -0.010), (-0.008, 1.585, -0.030)),
    ((0.2922, 0.6522), (-0.072, 1.661, 0.106), (-0.074, 1.644, 0.072)),
    ((0.2922, 0.3488), (0.072, 1.661, 0.106), (0.074, 1.644, 0.072)),
    ((0.1597, 0.1846), (0.049, 1.716, -0.014), (0.053, 1.693, -0.050)),
    ((0.1630, 0.7721), (-0.064, 1.722, 0.006), (-0.067, 1.703, -0.028)),
    ((0.2306, 0.5005), (0.000, 1.719, 0.172), (0.000, 1.712, 0.137)),
    ((0.4625, 0.6687), (-0.050, 1.561, 0.084), (-0.049, 1.553, 0.056)),
    ((0.4500, 0.3141), (0.053, 1.566, 0.079), (0.053, 1.558, 0.050)),
    ((0.3336, 0.5347), (-0.021, 1.639, 0.167), (-0.022, 1.622, 0.134)),
    ((0.1801, 0.6167), (-0.059, 1.742, 0.114), (-0.063, 1.734, 0.075)),
    ((0.1801, 0.3843), (0.059, 1.742, 0.114), (0.063, 1.734, 0.075)),
    ((0.3572, 0.7803), (-0.067, 1.617, 0.039), (-0.065, 1.605, 0.007)),
    ((0.1747, 0.9197), (-0.013, 1.687, -0.037), (-0.013, 1.662, -0.069)),
    ((0.2616, 0.2261), (0.076, 1.663, 0.027), (0.077, 1.643, -0.004)),
    ((0.3621, 0.4260), (0.046, 1.617, 0.157), (0.049, 1.602, 0.124)),
    ((0.1218, 0.3058), (0.056, 1.760, 0.047), (0.057, 1.746, 0.007)),
    ((0.4070, 0.1643), (0.046, 1.583, 0.017), (0.045, 1.574, -0.005)),
    ((0.3865, 0.6107), (-0.057, 1.598, 0.135), (-0.061, 1.584, 0.101)),
    ((0.2737, 0.4271), (0.054, 1.681, 0.161), (0.055, 1.667, 0.125)),
    ((0.0475, 0.7600), (-0.021, 1.766, 0.008), (-0.020, 1.748, -0.031)),
    ((0.2646, 0.5776), (-0.055, 1.689, 0.157), (-0.055, 1.674, 0.120)),
    ((0.2494, 0.7355), (-0.080, 1.680, 0.046), (-0.082, 1.661, 0.015)),
    ((0.2614, 0.1046), (0.031, 1.653, -0.023), (0.037, 1.622, -0.049)),
    ((0.3506, 0.2689), (0.076, 1.616, 0.063), (0.076, 1.597, 0.032)),
    ((0.4298, 0.8448), (-0.047, 1.570, 0.015), (-0.044, 1.557, -0.005)),
    ((0.1533, 0.5005), (0.000, 1.764, 0.140), (0.000, 1.758, 0.098)),
)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def units(v):
    return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))


def dots(a, b):
    return (a * b).sum(-1, keepdims=True)


def ear(uv):
    """Whether a place in the skin's picture is on an ear."""
    return (uv[..., 0] > 0.272) & (uv[..., 0] < 0.35) & (abs(uv[..., 1] - 0.5) > 0.192) & (abs(uv[..., 1] - 0.5) < 0.25)


class Frame:
    """Where a head is, how big and how long: what takes its marks to those of the players' man (or woman), near enough."""

    def __init__(self, at, woman=False):
        """`at`: this head's marks, in their order; None for one that can't be seen."""
        here, there = np.array([p for p in at if p], float), np.array([m[2 if woman else 1] for p, m in zip(at, MARKS) if p])
        fit = np.linalg.lstsq(np.c_[here, np.ones(len(here))], there, rcond=None)[0]
        self.a, self.t = fit[:3], fit[3]
        self.b = np.linalg.inv(self.a)
        self.size = abs(np.linalg.det(self.b)) ** (1 / 3)  # how big it is against that one
        self.off = float(np.linalg.norm(here @ self.a + self.t - there, axis=1).mean())

    def there(self, p):
        return p @ self.a + self.t

    def here(self, p):
        return (p - self.t) @ self.b


class Hull:
    """The head as hair lies on it, without its ears: how far from its middle it reaches, each way."""

    AROUND, UP = 120, 60

    def __init__(self, h):
        own = np.flatnonzero(h.skin & (h.pos[h.tri].mean(1)[:, 1] > 1.5))
        ears = ear(h.tex[h.tri[own]].mean(1))
        tree = BVHTree.FromPolygons([Vector(p) for p in h.pos], [list(map(int, h.tri[f])) for f in own])
        r = np.zeros((self.UP + 1, self.AROUND))
        known = np.zeros(r.shape, bool)
        for j in range(self.UP + 1):
            e = math.pi * (j / self.UP - 0.5)
            for i in range(self.AROUND):
                a = 2 * math.pi * i / self.AROUND
                d = np.array([math.cos(e) * math.sin(a), math.sin(e), math.cos(e) * math.cos(a)])
                hit = tree.ray_cast(Vector(MIDDLE + d * 0.03), Vector(d), 0.2)
                if hit[0] is not None and hit[3] < 0.11:
                    r[j, i], known[j, i] = hit[3] + 0.03, not ears[hit[2]]
        r[~known] = r[known].mean()
        around = lambda x: (np.roll(x, 1, 1) + np.roll(x, -1, 1) + np.vstack([x[:1], x[:-1]]) + np.vstack([x[1:], x[-1:]])) / 4
        for _ in range(400):
            r[~known] = around(r)[~known]
        for _ in range(2):
            r = 0.5 * r + 0.5 * around(r)
        self.r = r

    def at(self, p):
        """How far `p` is from the middle, which way, and how far the head reaches there."""
        q = p - MIDDLE
        far = np.linalg.norm(q, axis=-1)
        d = q / np.maximum(1e-9, far)[..., None]
        return far, d, self.reach(d)

    def reach(self, d):
        x = np.arctan2(d[..., 0], d[..., 2]) / (2 * math.pi) * self.AROUND
        y = (np.arcsin(np.clip(d[..., 1], -1, 1)) / math.pi + 0.5) * self.UP
        i, j = np.floor(x).astype(int), np.clip(np.floor(y).astype(int), 0, self.UP - 1)
        u, v, n = x - i, y - j, self.AROUND
        return (self.r[j, i % n] * (1 - u) + self.r[j, (i + 1) % n] * u) * (1 - v) + (self.r[j + 1, i % n] * (1 - u) + self.r[j + 1, (i + 1) % n] * u) * v

    def out(self, d):
        """The surface's outward side there."""
        e1 = units(np.cross(d, np.where(abs(d[..., 1:2]) > 0.95, [1.0, 0, 0], [0, 1.0, 0])))
        e2 = np.cross(e1, d)
        at = lambda e, s: (lambda q: q * self.reach(q)[..., None])(units(d + e * s))
        n = units(np.cross(at(e1, 0.06) - at(e1, -0.06), at(e2, 0.06) - at(e2, -0.06)))
        return np.where(dots(n, d) > 0, n, -n)


# Down to the ear itself, whose place differs from head to head (`Short.grow`).
MAN = Line([(-0.03, 1.594), (0.02, 1.600), (0.040, 1.612), (0.046, 1.640), (0.052, 1.664), (0.064, 1.669), (0.077, 1.662), (0.083, 1.642), (0.088, 1.632),
            (0.101, 1.634), (0.107, 1.660), (0.116, 1.690), (0.127, 1.713), (0.141, 1.729), (0.153, 1.736), (0.166, 1.739)])
WOMAN = Line([(-0.03, 1.590), (0.015, 1.596), (0.036, 1.612), (0.046, 1.640), (0.051, 1.672), (0.064, 1.684), (0.080, 1.680), (0.090, 1.668), (0.099, 1.668),
              (0.108, 1.685), (0.119, 1.701), (0.130, 1.715), (0.143, 1.725), (0.155, 1.730), (0.166, 1.732)])


def noise(g, p, per):
    """hair_cards.Noise for many places at once."""
    q = np.asarray(p) / per + 100.0
    i = np.floor(q).astype(int)
    f = q - i
    f = f * f * (3 - 2 * f)
    s = 0.0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        k = (i + o) % 32
        s = s + g[k[..., 0], k[..., 1], k[..., 2]] * np.prod(np.where(o == 1, f, 1 - f), -1)
    return s


class Scalp:
    """The skin that hair grows from, cut off along any line within the hairline."""

    def __init__(self, h, far, ears=False):
        """`far`: how far inside the hairline a place is; `ears`: the skin of the ears too."""
        self.h = h
        mid = h.pos[h.tri].mean(1)
        self.faces = np.flatnonzero(h.skin & (mid[:, 1] > 1.55) & (ears | ~ear(h.tex[h.tri].mean(1))))
        self.tri = h.tri[self.faces]
        self.far = {int(v): float(far(h.pos[v])) for v in np.unique(self.tri)}

    def beyond(self, deep):
        """The faces past `deep`, cut there: corners as (point, point, how far from the first to the second); and the cuts."""
        out, rim = [], []
        for t in self.tri.tolist():
            d = [self.far[v] - deep for v in t]
            if max(d) <= 0:
                continue
            shape, cut = [], []
            for i in range(3):
                a, b, da, db = t[i], t[(i + 1) % 3], d[i], d[(i + 1) % 3]
                if da > 0:
                    shape.append((a, a, 0.0))
                if (da > 0) != (db > 0):
                    cut.append((a, b, da / (da - db)) if a < b else (b, a, db / (db - da)))
                    shape.append(cut[-1])
            out += [(shape[0], shape[i], shape[i + 1]) for i in range(1, len(shape) - 1)]
            if len(cut) == 2:
                rim.append(cut)
        return out, rim

    def at(self, c, what):
        a, b, t = c
        return what[a] * (1 - t) + what[b] * t

    def rim(self, n, deep, rnd, where=None):
        """`n` places evenly along the line `deep` inside the hairline (where `where` says so), a little uneven."""
        pos = self.h.pos
        ends = np.array([[self.at(a, pos), self.at(b, pos)] for a, b in self.beyond(deep)[1]])
        if where is not None:
            ends = ends[where(ends.mean(1))]
        order = np.cumsum(np.linalg.norm(ends[:, 1] - ends[:, 0], axis=1))
        t = (np.arange(n) + rnd.random(n)) / n * order[-1]
        i = np.searchsorted(order, t).clip(0, len(ends) - 1)
        k = rnd.random((n, 1))
        return ends[i, 0] * (1 - k) + ends[i, 1] * k

    def cap(self, way, deep, high=0.0012, light=0.6):
        """The scalp once more in the hair's colour, just over it (`high`: how far there); the skin it covers goes. `way`: how the hair lies there."""
        h, m = self.h, self.h.more
        first, own = len(h.pos) + len(m["pos"]), {}
        for face in self.beyond(deep)[0]:
            for c in face:
                if c not in own:
                    own[c] = first + len(own)
                    v = c[0] if c[2] < 0.5 else c[1]
                    n = units(self.at(c, h.nor))
                    p = self.at(c, h.pos)
                    m["pos"].append(p + n * (high(p) if callable(high) else high))
                    m["nor"].append(n)
                    m["tex"].append(hair_cards.SOLID[:2])
                    m["kind"].append((hair_cards.HAIR, hair_cards.STRANDS))
                    m["jo"].append(h.jo[v])
                    m["we"].append(h.we[v])
                    m["col"].append((int(255 * light), *hair_cards.octa(way(m["pos"][-1], n)), 127))
                m["idx"].append(own[c])
        h.drop[self.faces[[min(self.far[v] for v in t) > deep + 0.012 for t in self.tri.tolist()]]] = True


class Fall:
    """Hair long enough to hang. What such cuts have in common; each says for itself how it is combed and where it is cut."""

    line = WOMAN
    many, rows, soft, comb, turn, stray, gathered, eased = 300, 9, 0.055, 0.05, 0.0, 0.006, 0.0, 1
    wide, wave = (0.015, 0.022), (0.0, 0.06)
    ragged = 0.004  # by how much one lock ends before another (m)

    def __init__(self, h):
        self.h, self.rnd, self.hull, self.g = h, h.rnd, Hull(h), h.noise.g
        # It hangs over the ears: they lie flat under it, so that skin and not a hole is what shows between the locks.
        flat = np.unique(h.tri[ear(h.tex[h.tri].mean(1)) & h.skin])
        far, d, reach = self.hull.at(h.pos[flat])
        press = far > reach
        h.pos[flat[press]] = (MIDDLE + d * (reach + 0.0015)[:, None])[press]
        h.nor[flat[press]] = self.hull.out(d)[press]
        self.scalp = Scalp(h, self.line, True)
        slot, mid = h.kind[h.tri[:, 0], 0], h.pos[h.tri].mean(1)
        body = (slot < 16) | (slot == 31)
        self.body = Surface(h.pos, h.nor, h.tri[body & ~h.hair & (h.skin | (mid[:, 1] < 1.62)) & (mid[:, 1] > 1.0) & (mid[:, 1] < 1.64)])
        self.solid = BVHTree.FromPolygons([Vector(p) for p in h.pos], [list(map(int, t)) for t in h.tri[body & ~h.hair]])

    def noise(self, p, per):
        return noise(self.g, p, per)

    # ---- What a cut says for itself, for many places at once.
    def way(self, s, n):
        """Which way the hair is combed at `s` on the head (`n`: outward there)."""
        raise NotImplementedError

    def full(self, d):
        """How far off the head its outermost lies, by the side of the head (a direction from its middle)."""
        return 0.011 + 0.010 * step(0.15, 0.85, d[:, 1])

    def end(self, p):
        """How far above where it is cut (m): under 0 there it ends."""
        raise NotImplementedError

    def pull(self, p, s, way):
        """How it is drawn aside on its way down, beside its weight."""
        return 0.0

    def order(self, s):
        """0 for what grows lowest, 1 for what comes to lie over the rest."""
        return np.clip(0.6 * step(1.60, 1.75, s[:, 1]) + 0.4 * self.rnd.random(len(s)), 0, 1)

    # ----
    def turned(self, f, n, s, by):
        """`f` along the head, turned a little to and fro, neighbours alike."""
        f = units(f - n * dots(f, n) + 1e-9)
        a = (by * self.noise(s, 0.03) + 0.5 * by * self.noise(s + 7, 0.011))[:, None]
        return units(f * np.cos(a) + np.cross(n, f) * np.sin(a))

    def roots(self, many, dense=None, deep=0.0):
        """`many` places over the scalp, evenly (more where `dense` is more), the first so many of them as even as all of them."""
        pos, faces = self.h.pos, self.scalp.beyond(deep)[0]
        a, b, c = (np.array([self.scalp.at(f[i], pos) for f in faces]) for i in range(3))
        size, n = np.linalg.norm(np.cross(b - a, c - a), axis=1), many * 8
        t = np.searchsorted(np.cumsum(size) / size.sum(), (np.arange(n) + self.rnd.random(n)) / n).clip(0, len(size) - 1)
        u, v = self.rnd.random((2, n, 1))
        u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
        p = a[t] + (b[t] - a[t]) * u + (c[t] - a[t]) * v
        k = np.sqrt(np.maximum(1e-3, dense(p))) if dense else np.ones(len(p))
        pick, far = [], np.full(len(p), 1.0)
        i = int(self.rnd.integers(len(p)))
        for _ in range(min(many, len(p))):
            pick.append(i)
            far = np.minimum(far, np.linalg.norm(p - p[i], axis=1))
            i = int(np.argmax(far * k))
        return p[pick]

    def fall(self, s, depth, long=0.6, soft=None, ds=0.006):
        """Each lock's way from its root `s`, as a list of places: as it is combed, then down by its own weight (`soft`: over
        how much of its length that bends it), off the head by its `depth` in the hair, over the neck, the shoulders and the
        clothes."""
        hull, n, soft = self.hull, len(s), soft or self.soft
        _, d, reach = hull.at(s)
        p = d * reach[:, None] + MIDDLE
        out = hull.out(d)
        low = step(1.665, 1.625, s[:, 1])[:, None]  # what grows in the neck just hangs
        way = units((self.way(p, out) + out * 0.25 * depth[:, None]) * (1 - low) + np.array([0, -1.0, 0]) * low)
        soft = soft * (1 - 0.8 * low)
        gone, live, lines = np.zeros(n), np.ones(n, bool), [[q] for q in p]
        lift = lambda d: (0.0012 + depth * self.full(d)) * (1 - np.exp(-(gone / 0.026) ** 1.2))
        for _ in range(int(math.ceil(long / ds))):
            r, d, reach = hull.at(p)
            on = np.clip(1.4 - (r - reach - lift(d)) / 0.012, 0, 1) * step(-0.75, -0.45, d[:, 1])
            f = self.way(d * reach[:, None] + MIDDLE, hull.out(d)) * (np.exp(-gone / self.comb) * on * 0.6)[:, None] * (1 - low)
            way = units(way + f + np.array([0, -ds, 0]) / soft + self.pull(p, s, way))
            if self.turn:  # its end turns in to the neck
                left = self.end(p)
                axis = np.stack([np.zeros(n), p[:, 1], np.full(n, 0.03)], 1)
                way = units(way + units(axis - p) * (self.turn * step(0.055, 0.0, left) * step(1.67, 1.63, p[:, 1]))[:, None])
            way[:, 2] -= np.maximum(0, way[:, 2] + 0.12) * step(0.095, 0.120, p[:, 2]) * step(1.690, 1.710, p[:, 1])  # not down over the forehead
            way = units(way)
            q = p + way * ds
            # Out of the face.
            face = 0.069 * step(0.100, 0.118, q[:, 2]) * step(1.722, 1.705, q[:, 1])
            live &= face - abs(q[:, 0]) < 0.014
            q[:, 0] = np.where(face > abs(q[:, 0]), np.sign(q[:, 0]) * face, q[:, 0])
            gone = gone + ds
            r, d, reach = hull.at(q)
            r = np.maximum(r, (reach + lift(d)) * step(-0.8, -0.55, d[:, 1]))  # under the skull the neck is what it meets
            q = MIDDLE + d * r[:, None]
            self.clear(q, s, depth, live)
            live &= np.linalg.norm(q - p, axis=1) > 0.3 * ds  # it lies where it can't go on
            way, p, out = units(q - p), q, hull.out(d)
            way = units(way - out * np.maximum(0, dots(way, out) - 0.2) * np.maximum(low, step(1.62, 1.66, p[:, 1])[:, None]))  # pushed off the head is not thrown off it
            live &= (self.end(p) > 0) & (np.linalg.norm(way, axis=1) > 0.5)
            for i in np.flatnonzero(live):
                lines[i].append(p[i].copy())
            if not live.any():
                break
        out = []
        for x, less in zip(lines, self.rnd.uniform(0, self.ragged / ds, n)):
            x = np.array(x)
            for _ in range(self.eased):  # hair bends, it has no corners
                x[1:-1] = (x[:-2] + 2 * x[1:-1] + x[2:]) / 4
            out.append(x[:len(x) - int(less)] if len(x) > 30 else x)
        return out

    def clear(self, q, s, depth, live):
        """Out of the neck and the collar."""
        for i in np.flatnonzero(live & (q[:, 1] < 1.635)):
            at, nor, _, _ = self.body(q[i])
            far, off, need = np.linalg.norm(q[i] - at), (q[i] - at) @ nor, 0.002 + 0.011 * depth[i]
            if far < need or (far < 0.03 and off < -0.7 * far):  # too close, or in it
                q[i] = at + nor * need

    def outward(self, p):
        """The outer side of the whole head of hair at each place: the head's own above, away from the neck's middle below."""
        _, d, _ = self.hull.at(p)
        axis = np.stack([np.zeros(len(p)), p[:, 1], np.interp(p[:, 1], (1.40, 1.55, 1.68), (-0.01, 0.025, 0.05))], 1)
        k = step(1.60, 1.68, p[:, 1])[:, None]
        return units(self.hull.out(d) * k + units(p - axis) * (1 - k))

    def seen(self, p, n):
        """How much of the sky a lock sees past the head and the shoulders."""
        dirs = []
        for i in range(18):
            y, a = 1 - 1.25 * (i + 0.5) / 18, i * 2.399963
            r = math.sqrt(max(0, 1 - y * y))
            dirs.append(np.array([r * math.cos(a), y, r * math.sin(a)]))
        out = []
        for q, m in zip(p, n):
            tot = got = 0.0
            for d in dirs:
                w = float(d @ m) + 0.25
                if w > 0:
                    tot += w
                    hit = self.solid.ray_cast(Vector(q + m * 0.004), Vector(d), 0.3)
                    got += w * (1 if hit[0] is None else 0.6 * min(1, hit[3] / 0.3))
            out.append(got / max(1e-6, tot))
        return np.array(out)

    def lay(self, lines, depth, wide, cells, rows=None, full=0.4, root=0.22, tones=(55, 200), end=0.9, roll=0.12, stray=None, shortest=0.025, tip=0.0):
        """The locks along those lines, `rows` points each, closer together where a lock bends. `tip`: how much of it is the
        thin end in its picture (0: as the picture has it)."""
        rnd, rows, stray = self.rnd, rows or self.rows, self.stray if stray is None else stray
        rows = max(4, int(round(rows * (0.62 if self.h.share < 0.6 else 1))))
        known = [np.r_[0, np.cumsum(np.linalg.norm(np.diff(x, axis=0), axis=1))] for x in lines]
        usual = np.median([a[-1] for a in known])
        ready = []
        for i, (line, along) in enumerate(zip(lines, known)):
            if along[-1] < shortest or len(line) < 3 or abs(line[:, 0]).max() > 0.122:  # too short to lie anywhere, or down an arm
                continue
            k = max(3, int(round(rows * min(1.15, 0.4 + 0.6 * along[-1] / usual))))
            f = units(np.diff(line, axis=0))
            bend = np.r_[0, np.arccos(np.clip((f[1:] * f[:-1]).sum(1), -1, 1)), 0]
            cost = np.r_[0, np.cumsum(np.diff(along) + 0.05 * (bend[1:] + bend[:-1]) / 2)]
            t = np.interp(np.linspace(0, cost[-1], k), cost, along)
            ready.append((i, t / along[-1], np.stack([np.interp(t, along, line[:, c]) for c in range(3)], 1), along[-1]))
        if self.gathered:  # locks of one place hold together further down
            mid = np.array([p[len(p) * 2 // 3] for _, _, p, _ in ready])
            lead = self.few(mid, max(4, len(ready) // 6))
            to = [int(lead[np.linalg.norm(mid[lead] - m, axis=1).argmin()]) for m in mid]
            whole = [(q, p) for _, q, p, _ in ready]
            for j, (i, q, p, long) in enumerate(ready):
                q2, p2 = whole[to[j]]
                other = np.stack([np.interp(q, q2, p2[:, c]) for c in range(3)], 1)
                off = other - p
                far = np.linalg.norm(off, axis=1, keepdims=True)
                p = p + off * (self.gathered * step(0.25, 0.95, q))[:, None] * step(0.06, 0.03, far)
                ready[j] = (i, q, p, long)
        amp, per = self.wave
        for i, q, p, long in ready:
            k = len(p)
            n = self.outward(p)
            f = units(np.gradient(p, axis=0))
            w = units(np.cross(n, f))
            if stray:  # locks part and come together again, those next to each other alike
                a = self.noise(p[0] + 3, 0.028) * stray + rnd.normal(0, 0.25) * stray
                p = p + w * (a * q ** 1.4)[:, None] + n * (abs(rnd.normal(0, 0.3)) * stray * q ** 2)[:, None]
            if amp:
                a = 2 * math.pi * q * long / per + 4 * self.noise(p[0] + 9, 0.035) + rnd.normal(0, 0.35)
                b = amp * step(0.0, 0.03, q * long)
                p = p + w * (b * np.sin(a))[:, None] + n * (b * 0.7 * (1 + np.cos(a)))[:, None]
            a = rnd.normal(0, roll)
            w = units(w * math.cos(a) + n * math.sin(a))
            # Down its picture: the roots, which thin out there, are short on it however long it is.
            down = np.interp(q * long, (0, 0.008, long), (0, 0.13, 1)) if not tip else np.interp(q * long, (0, 0.008, long * (1 - tip), long), (0, 0.1, 0.36, 0.97))
            self.h.lock([(p[r], n[r], w[r]) for r in range(k)], float(wide[i]) * self.h.wider, int(cells[i]), [self.bones(y) for y in p[:, 1]], float(depth[i]), full, end,
                        list(self.seen(p, n)), root, tones, list(down))

    def few(self, p, n):
        """`n` of those places, as far from each other as can be."""
        pick, far = [0], np.linalg.norm(p - p[0], axis=1)
        while len(pick) < min(n, len(p)):
            pick.append(int(far.argmax()))
            far = np.minimum(far, np.linalg.norm(p - p[pick[-1]], axis=1))
        return np.array(pick)

    def bones(self, y):
        """What a lock moves with: the head, and further down more and more the neck and the chest."""
        num, (neck, head) = self.h.bones, self.h.joints
        k = float(step(head + 0.03, neck - 0.01, y))
        c = float(step(neck + 0.05, neck - 0.09, y))
        w = np.round(np.array([1 - k, k * (1 - c), k * c]) * 15) / 15
        w = np.round(w / w.sum() * 255)
        w[int(w.argmax())] += 255 - w.sum()
        return np.array([[num["Head"], num["Neck"], num["Chest"], 0], [*w, 0]]).astype(np.uint8)

    def combed(self, n):
        return COMBED + self.rnd.integers(0, 4, n)

    def grow(self):
        h, rnd, share = self.h, self.rnd, self.h.share
        one = lambda f: lambda p, n: f(p[None], n[None])[0]
        self.scalp.cap(one(self.way), 0.0025)
        # All over the head.
        s = self.roots(int(self.many * share), lambda p: 0.5 + 0.9 * step(1.70, 1.76, p[:, 1]), 0.003)
        depth = self.order(s)
        top = (depth > 0.66) & (rnd.random(len(s)) < 0.5)
        lines = self.fall(s, depth)
        self.lay(lines, depth, rnd.uniform(*self.wide, len(s)), np.where(top, THICK + rnd.integers(0, 6, len(s)), self.combed(len(s))), end=1.0, tip=0.0)
        # Out of the hairline round the face, close together: what makes its edge.
        round_ = lambda p: (p[:, 2] > 0.085) & (p[:, 1] > 1.675)
        k = int(self.many * 0.26 * share)
        s = np.concatenate([self.scalp.rim(k // 2, 0.0015, rnd, round_), self.scalp.rim(k - k // 2, 0.006, rnd, round_)])
        depth = rnd.uniform(0.35, 1.0, len(s))
        self.lay(self.fall(s, depth), depth, rnd.uniform(self.wide[0] * 0.7, self.wide[1] * 0.75, len(s)), COMBED + rnd.integers(2, 7, len(s)), root=0.08, end=1.0)
        # Baby hairs before it, and a few that got away.
        k = int(46 * share)
        s = self.scalp.rim(k, 0.0008, rnd, lambda p: (p[:, 2] > 0.08) & (p[:, 1] > 1.665))
        self.short(s, rnd.uniform(0.012, 0.026, k), LOOSE + rnd.integers(2, 8, k), rnd.uniform(0.005, 0.009, k))
        s = self.roots(int(self.many * 0.10 * share), lambda p: 0.2 + step(1.71, 1.76, p[:, 1]), 0.004)
        depth = rnd.uniform(1.02, 1.22, len(s))
        self.lay(self.fall(s, depth, soft=self.soft * 1.15), np.ones(len(s)), rnd.uniform(0.010, 0.015, len(s)), LOOSE + rnd.integers(0, 6, len(s)), full=0.6, root=0.1, tones=(90, 215), end=1.0, roll=0.25, stray=self.stray * 1.5, shortest=0.05, tip=0.3)

    def short(self, s, long, cells, wide):
        """Short single hairs that lie nearly flat on the skin, along the way the rest goes."""
        _, d, reach = self.hull.at(s)
        p = d * reach[:, None] + MIDDLE
        lines = [[q] for q in p]
        turn = self.rnd.normal(0, 0.45, len(s))[:, None]
        for r in range(1, 4):
            _, d, reach = self.hull.at(p)
            n = self.hull.out(d)
            p = d * (reach + 0.0008 + 0.0008 * r)[:, None] + MIDDLE
            f = self.way(p, n)
            p = p + (f * np.cos(turn) + np.cross(n, f) * np.sin(turn)) * (long / 3)[:, None]
            for i, q in enumerate(p):
                lines[i].append(q)
        n = self.outward(p)
        for i, x in enumerate(lines):
            x = np.array(x)
            f = units(np.gradient(x, axis=0))
            self.h.lock([(x[r], n[i], units(np.cross(n[i], f[r]))) for r in range(4)], float(wide[i]) * self.h.wider, int(cells[i]), self.bones(1.8), 1.0, 0.2, 1.0, 0.8, 0.0, (90, 165))


class Bob(Fall):
    """To the jaw, parted at the side, its ends turned in."""

    part, turn = 0.026, 0.12

    def way(self, s, n):
        # To either side of the parting; from the crown on more and more to the back.
        far, off = step(0.055, -0.01, s[:, 2]), s[:, 0] - self.part
        side = np.where(off > 0, 1.0, -1.0) * (1 - far) + np.clip(off / 0.035, -1, 1) * far
        back = 0.22 + 0.7 * step(0.105, 0.150, s[:, 2]) * step(1.69, 1.72, s[:, 1]) + 0.7 * far
        return self.turned(np.stack([side, -np.hypot(n[:, 0], np.minimum(0, n[:, 2])), -back], 1), n, s, 0.16)

    def end(self, p):
        return p[:, 1] - (1.561 + 0.016 * step(0.11, 0.0, p[:, 2]) + 0.004 * self.noise(p * [1, 0, 1] + 5, 0.03))


class Long(Bob):
    """Over the shoulders, parted in the middle: what grows at the face comes to the front, the rest hangs down the back."""

    part = 0.003
    many, rows, soft, turn, stray, gathered, wide, ragged, eased = 330, 11, 0.06, 0.0, 0.010, 0.22, (0.013, 0.019), 0.035, 8

    def __init__(self, h):
        super().__init__(h)
        # How far the shoulders, the chest and the back come out, seen from the front and from behind, a cell a centimetre.
        # A lock makes room for what is lower down before it gets there.
        z = np.full((2, 40, 33), np.nan)
        for k, sd in enumerate((1, -1)):
            for j in range(40):
                for i in range(33):
                    hit = self.body.tree.ray_cast(Vector((i * 0.01 - 0.16, 1.25 + j * 0.01, 0.6 * sd)), Vector((0, 0, -sd)), 1.0)
                    if hit[0] is not None and j < 33:
                        z[k, j, i] = hit[0][2] * sd
            for j in range(1, 40):
                z[k, j] = np.fmax(z[k, j], z[k, j - 1] - 0.0085)
        self.room = np.where(np.isnan(z), -1.0, z)

    def front(self, s):
        """Whether what grows at `s` comes to hang before the shoulder."""
        return s[:, 2] + 0.008 * self.noise(s + 4, 0.03) > 0.062

    def clear(self, q, s, depth, live):
        super().clear(q, s, depth, live & (q[:, 1] > 1.60))
        x, y, front = (q[:, 0] + 0.16) * 100, (q[:, 1] - 1.25) * 100, self.front(s)
        i, j = np.clip(x.astype(int), 0, 31), np.clip(np.floor(y).astype(int), 0, 38)
        u, v, k = np.clip(x - i, 0, 1), np.clip(y - j, 0, 1), np.where(front, 0, 1)
        at = lambda a, b: self.room[k, j + b, i + a]
        out = (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v + 0.003 + 0.012 * depth
        sd = np.where(front, 1, -1)
        q[:, 2] = np.where(q[:, 1] < 1.63, sd * np.maximum(q[:, 2] * sd, out), q[:, 2])

    def end(self, p):
        return p[:, 1] - (1.36 + 0.035 * self.noise(p * [1, 0, 1] + 5, 0.03) + 0.02 * step(0.02, 0.10, p[:, 2]))

    def pull(self, p, s, way):
        front = self.front(s)
        z = np.where(front, 0.095 + 0.5 * np.clip(s[:, 2] - 0.09, -0.03, 0.05), np.minimum(p[:, 2], -0.020))
        low = np.where(front, step(1.66, 1.58, p[:, 1]), step(1.70, 1.60, p[:, 1]))
        x = -np.sign(p[:, 0]) * step(0.092, 0.120, abs(p[:, 0])) * 0.3
        side = (x - way[:, 0]) * 0.2 * step(1.64, 1.58, p[:, 1])
        return np.stack([side, np.zeros(len(p)), (np.clip((z - p[:, 2]) / 0.04, -1, 1) * 0.65 - way[:, 2]) * 0.2 * low], 1)


class Wavy(Long):
    """The same in waves, parted at the side."""

    part, wave, rows, many, gathered, ragged, wide = 0.022, (0.0062, 0.135), 15, 235, 0.08, 0.05, (0.015, 0.021)

    def full(self, d):
        return 0.015 + 0.010 * step(0.15, 0.85, d[:, 1])


class Temples:
    """A man's hairline from the front: a finger's breadth higher at the corners of the forehead."""

    def __init__(self, line, by=0.008):
        self.line, self.by = line, by

    def __call__(self, s):
        return self.line(s) - self.by * math.exp(-(((abs(s[0]) - 0.050) / 0.016) ** 2)) * step(0.095, 0.125, s[2])


class Short(Cropped):
    """Short hair: how it grows, on whoever wears it. Shorter and shorter toward the nape and the ears, as a barber leaves it."""

    line, under, lining, tapered = Temples(MAN), 0.009, 1.2, 1.0

    def taper(self, s):
        return self.tapered * step(0.102, 0.080, s[2]) * step(1.712, 1.668, s[1])

    def level(self, s):
        return self.line(s) - self.under - 0.022 * self.taper(s) + 0.005 * self.top(s)

    def high(self, s):
        """How far over the skin the cap is that all of it lies on."""
        return 0.002

    def grow(self, h):
        mid = h.pos[h.tri].mean(1)
        far, _, reach = Hull(h).at(mid)
        h.bald = ear(h.tex[h.tri].mean(1)) & ((far > reach + 0.003) | (mid[:, 1] < 1.670))  # the ear itself; the skin over it has hair
        Scalp(h, self.level).cap(lambda p, n: self.way(p, n, 0), 0.0, self.high, 0.58)
        cropped(h, self)


class Brushed(Short):
    """The players' man's: longer on top, forward out of the crown and at the front over to one side, up off the forehead."""

    rows, settle, many, loose = 7, 0.30, 1.1, 0.14

    def top(self, s):
        return step(1.712, 1.766, s[1] + 0.10 * max(0.0, s[2] - 0.12))

    def thick(self, s):
        d = self.line(s)
        aside = 1 - 0.55 * step(0.025, 0.062, abs(s[0] - 0.008))
        return 0.0009 + 0.0022 * step(0, 0.025, d) + 0.0032 * step(0.012, 0.055, d) + (0.0085 + 0.0115 * step(0.06, 0.14, s[2])) * self.top(s) * aside

    def long(self, s):
        return 0.022 + 0.024 * self.top(s)

    def way(self, s, n, wild=1.0):
        r = s - self.whorl
        far = np.linalg.norm(r)
        r = unit(r - n * (r @ n) + 1e-6)
        top = self.top(s)
        front = step(0.070, 0.135, s[2]) * max(top, step(0.072, 0.052, abs(s[0])))  # its lowest hairs too
        side = step(0.055, 0.080, abs(s[0])) * (1 - top)
        f = r + np.cross(n, r) * 1.1 * math.exp(-far / 0.028) + np.array([0.4 + 0.4 * self.noise(s + 3, 0.03), 0.0, 0.0]) * top
        f = f + np.array([0.0, -0.8, -0.35]) * side + np.array([0.0, -0.5, 0.0]) * (1 - top)
        f = f * (1 - front) + np.array([1.0 + 0.3 * self.noise(s + 3, 0.03), 0.55 * step(0.030, 0.004, self.line(s)), -0.35]) * front
        a = wild * (0.36 * self.noise(s, 0.021) + 0.2 * self.noise(s + 7, 0.009))
        f = f - n * (f @ n)
        return unit(f * math.cos(a) + np.cross(n, f) * math.sin(a))


class Crew(Short):
    """Short all over."""

    rows = 5

    def top(self, s):
        return 0.7 * step(1.722, 1.766, s[1])

    def thick(self, s):
        d = self.line(s)
        return 0.0009 + 0.0026 * step(0, 0.025, d) + 0.0035 * step(0.012, 0.055, d) + 0.006 * self.top(s)

    def long(self, s):
        return 0.020 + 0.008 * self.top(s)


class Parted(Short):
    """A side parting, combed over; short at the sides."""

    part, rows, settle, many = 0.036, 7, 0.45, 1.15

    def top(self, s):
        return step(1.708, 1.746, s[1] + 0.10 * max(0.0, s[2] - 0.12))

    def thick(self, s):
        d = self.line(s)
        away = 0.35 + 0.65 * step(0.0, 0.022, abs(s[0] - self.part))
        return 0.0009 + 0.0026 * step(0, 0.025, d) + 0.004 * step(0.012, 0.055, d) + (0.009 + 0.010 * step(0.06, 0.14, s[2])) * self.top(s) * away

    def long(self, s):
        return 0.024 + 0.046 * self.top(s)

    def dense(self, s):
        return 1.0

    def way(self, s, n, wild=1.0):
        top, back = self.top(s), step(0.035, -0.005, s[2])
        over = np.array([math.tanh((s[0] - self.part) / 0.005), 0.0, -0.32 - 0.5 * step(0.13, 0.155, s[2])])
        f = over * top + np.array([0.0, -0.9, -0.45]) * (1 - top)
        r = s - self.whorl
        f = f * (1 - back) + (unit(r + 1e-6) + np.array([0, -0.4, 0])) * back
        f = unit(f - n * (f @ n))
        a = wild * (0.22 * self.noise(s, 0.03) + 0.08 * self.noise(s + 7, 0.011))
        return unit(f * math.cos(a) + np.cross(n, f) * math.sin(a))


class Swept(Parted):
    """Brushed back from the forehead, highest there."""

    def thick(self, s):
        d = self.line(s)
        return 0.0009 + 0.0026 * step(0, 0.025, d) + 0.004 * step(0.012, 0.055, d) + (0.009 + 0.013 * step(0.07, 0.135, s[2])) * self.top(s)

    def way(self, s, n, wild=1.0):
        top = self.top(s)
        f = np.array([s[0] * 2.0 + 0.12, 0.0, -1.0]) * top + np.array([0.0, -0.55, -0.9]) * (1 - top)
        low = step(0.03, -0.02, s[2]) * (1 - top)
        f = f + np.array([0.0, -1.0, 0.0]) * low
        f = unit(f - n * (f @ n))
        a = wild * (0.22 * self.noise(s, 0.03) + 0.08 * self.noise(s + 7, 0.011))
        return unit(f * math.cos(a) + np.cross(n, f) * math.sin(a))


class Mop(Short):
    """A child's or a teenager's, longer and tousled, falling over the forehead."""

    many, rows, curl, line, tapered = 1.0, 6, 0.0054, MAN, 0.4

    def dense(self, s):
        return 1 + 2.6 * math.exp(-(np.linalg.norm(s - self.whorl) / 0.034) ** 2)

    def top(self, s):
        return step(1.672, 1.712, s[1])

    def thick(self, s):
        d = self.line(s)
        return 0.0012 + 0.004 * step(-0.01, 0.025, d) + 0.005 * step(0.012, 0.055, d) + 0.010 * self.top(s)

    def long(self, s):
        return 0.030 + 0.022 * self.top(s)

    def way(self, s, n, wild=1.0):
        r = s - self.whorl
        far = np.linalg.norm(r)
        r = unit(r - n * (r @ n) + 1e-6)
        f = r + np.cross(n, r) * 1.1 * math.exp(-far / 0.028)
        f = f + np.array([0.35 + 0.8 * self.noise(s + 3, 0.035), 0.0, 0.0]) * step(0.06, 0.12, s[2]) + np.array([0.0, -0.6, -0.1]) * (1 - self.top(s))
        a = wild * (0.75 * self.noise(s, 0.026) + 0.35 * self.noise(s + 7, 0.011))
        f = f - n * (f @ n)
        return unit(f * math.cos(a) + np.cross(n, f) * math.sin(a))


class Ring:
    """A hairline round a bald crown: an old man's hair ends at its upper edge as it does at the temples, and more gradually."""

    def __init__(self, line):
        self.line = line

    def crown(self, s):
        """How high over that edge a place lies (m): it is lower at the back than at the sides."""
        return s[1] - (1.729 + 0.010 * step(-0.030, 0.030, s[2]) - 0.012 * step(0.060, 0.100, s[2]))

    def __call__(self, s):
        return min(self.line(s), 0.009 - 0.42 * self.crown(s))


class Thin(Swept):
    """An old man's: a ring of short hair round the head, thinner and thinner up to a bald crown with some down on it."""

    line = Ring(Line([(-0.03, 1.594), (0.02, 1.600), (0.040, 1.612), (0.046, 1.640), (0.052, 1.664), (0.064, 1.669), (0.077, 1.662), (0.083, 1.645), (0.088, 1.636),
                      (0.097, 1.640), (0.099, 1.668), (0.096, 1.690), (0.088, 1.708), (0.078, 1.724), (0.076, 1.80)]))
    settle, lining, fine, tapered = 0.6, 0.0, 0.35, 0.6
    down = 0.6

    def top(self, s):
        return 0.0

    def bare(self, s):
        """1 on the crown, where the skin shows."""
        return step(0.004, 0.022, self.line.crown(s))

    def downy(self, s):
        up = self.line.crown(s)
        return step(0.000, 0.010, up) * step(0.032, 0.014, up) * step(0.070, 0.045, s[2])

    def taper(self, s):
        """Toward the bald crown as well."""
        return max(super().taper(s), 0.8 * step(-0.050, -0.015, self.line.crown(s)))

    def thick(self, s):
        d = self.line(s)
        return 0.0009 + 0.0022 * step(0, 0.022, d) + 0.0045 * step(0.012, 0.050, d)

    def high(self, s):
        """Under the lowest of it: where these flat hairs came out of a cap as high as another's, there was a dark line."""
        return 0.0004 + 0.2 * self.thick(s)

    def long(self, s):
        return 0.024


class Set(Mop):
    """An older woman's: short soft curls all over, off the face, with volume."""

    line, many, curl, settle, loose, lining, tapered = WOMAN, 1.1, 0.010, 0.35, 0.10, 2.2, 0.0

    def top(self, s):
        """Short fine hair along the hairline, or the bare cap under the curls shows there."""
        return step(1.640, 1.672, s[1]) * step(0.004, 0.022, self.line(s))

    def thick(self, s):
        d = self.line(s)
        return 0.0015 + 0.006 * step(-0.006, 0.02, d) + 0.008 * step(0.010, 0.045, d) * self.top(s) + 0.005 * step(1.70, 1.76, s[1])

    def long(self, s):
        return 0.030 + 0.016 * self.top(s)

    def way(self, s, n, wild=1.0):
        r = s - self.whorl
        front, low = step(0.03, 0.10, s[2]), 1 - step(1.640, 1.672, s[1])
        f = unit(r - n * (r @ n) + 1e-6) * (1 - front) + np.array([14.0 * (s[0] - 0.02), 0.0, -0.8]) * front + np.array([0.0, -0.7, -0.3]) * low
        over = step(0.036, 0.052, s[2]) * step(1.700, 1.680, s[1]) * step(0.045, 0.062, abs(s[0]))  # past the ear and over it, not into it
        f = f * (1 - over) + np.array([0.0, -0.1, -1.0]) * over
        a = wild * (0.7 * self.noise(s, 0.024) + 0.3 * self.noise(s + 7, 0.011))
        f = unit(f - n * (f @ n))
        return unit(f * math.cos(a) + np.cross(n, f) * math.sin(a))


HAT, GONE, PRESS = 3, 9, 0.006  # tools/crowd.py's groups: a hat's faces; hair that isn't there while it is worn; from 10 on pressed down by it, 6 mm more each


def under_hat(h):
    """What of the locks lies under the hat (tools/crowd.py `things`): a lock wholly under it goes while it is worn, one that
    comes out from under it is pressed down there, and less and less further on."""
    slot = h.kind[h.tri[:, 0], 0].astype(int)
    hat = h.tri[(slot // 16 == HAT) & (slot != 31)]
    if not len(hat):
        return
    tree = BVHTree.FromPolygons([Vector(p) for p in h.pos], [list(map(int, t)) for t in hat])

    def over(p):
        """How far it has to be pressed down to lie under the hat; None beside it."""
        d = p - MIDDLE
        far = float(np.linalg.norm(d))
        hit = tree.ray_cast(Vector(MIDDLE), Vector(d / far), 0.4)
        return None if hit[0] is None else max(0.0, far - hit[3] + 0.007)

    for i, (*lock, rows) in enumerate(h.locks):
        need = [over(r[0]) for r in rows]
        if None not in need:
            groups = [GONE] * len(rows)
        elif any(need):
            at = np.r_[0, np.cumsum([np.linalg.norm(b[0] - a[0]) for a, b in zip(rows, rows[1:])])]
            inside = [k for k, x in enumerate(need) if x is not None]
            press = [max(need[k] or 0, max(need[j] * np.clip(1.25 - abs(at[k] - at[j]) / 0.09, 0, 1) for j in inside)) for k in range(len(rows))]
            groups = [GONE + int(np.clip(math.ceil(x / PRESS - 0.2), 1, 6)) if x > 0.001 else 0 for x in press]
        else:
            continue
        h.locks[i] = (*lock, [(*r[:6], g) for r, g in zip(rows, groups)])
    # A tail's elastic too.
    tie = [k for k, (slot, layer) in enumerate(h.more["kind"]) if slot == hair_cards.DARK]
    if tie and None not in [over(h.more["pos"][k]) for k in tie[::6]]:
        for k in tie:
            h.more["kind"][k] = (hair_cards.DARK + 16 * GONE, h.more["kind"][k][1])


CUTS = {"crew": Crew, "cropped": Brushed, "parted": Parted, "swept": Swept, "mop": Mop, "thin": Thin, "bob": Bob, "long": Long, "wavy": Wavy, "set": Set, "pony": None}
ASSETS = {"pony": "ponytail01"}  # the hair of MakeHuman's that a cut begins with


def shaded(h, cut):
    """The skin at the hairline in a shade of the hair's colour, gone a finger's breadth further: the finest hairs, too small
    for a lock. And where nothing grows any more, no stubble either, which the skin's picture has all over the scalp."""
    roots = KDTree(len(h.locks))
    for i, k in enumerate(h.locks):
        roots.insert(Vector(k[-1][0][0]), i)
    roots.balance()
    for v in np.unique(h.tri[h.skin & (h.pos[h.tri[:, 0], 1] > 1.55)]):
        if not ear(h.tex[v]):
            dark = getattr(cut, "fine", 0.5) * (1 - step(0.002, 0.014, roots.find(Vector(h.pos[v]))[2]))
            if isinstance(cut, Short):  # and gradually darker up to where the cap begins, where it is shorter and shorter
                dark = max(dark, 0.9 * cut.taper(h.pos[v]) * step(-0.008, 0.030, cut.line(h.pos[v])))
            h.col[v, 1] = int(255 * (1 - dark))
        if hasattr(cut, "bare"):
            hit = cut.skull(h.pos[v])
            if hit:
                h.col[v, 2] = int(255 * (1 - max(cut.bare(hit[0]), step(0.004, -0.006, cut.line(hit[0])))))


def grow(cut, mesh, bones, where, share=1.0, most=None, shabby=False, seed=3):
    """A mesh (tools/crowd.py `arrays`) with that haircut; `where` its head and its joints are (`figures` there); `most`: how
    many triangles it may have with it. `shabby`: in tufts, gone in places."""
    h = Head(mesh, share, seed)
    h.frame = frame = Frame(where["marks"], cut in ASSETS)
    h.pos = frame.there(h.pos).astype(np.float32)
    h.nor = units(h.nor @ frame.b.T).astype(np.float32)
    h.bones = {b: bones.index(b) for b in ("Head", "Neck", "Chest")}
    h.joints = [float(frame.there(np.array(p))[1]) for p in where["joints"]]
    if cut == "pony":
        hair_cards.pony(h)
    else:
        how = CUTS[cut](h)
        how.grow(h) if isinstance(how, Short) else how.grow()
        shaded(h, how)
    if shabby:
        root = np.array([k[-1][0][0] for k in h.locks])
        keep = noise(h.noise.g, root + 11, 0.026) + 0.35 * noise(h.noise.g, root + 12, 0.009) > -0.22
        h.locks = [k for k, on in zip(h.locks, keep) if on]
    under_hat(h)
    body, full = int((~h.drop).sum()) + len(h.more["idx"]) // 3, sum(2 * len(k[-1]) - 2 for k in h.locks)
    least = 2 * h.made
    if most and body + least > most:
        raise SystemExit(f"{cut}: {body} triangles without its hair and {h.made} locks: more than {most} however few places they have")
    print(f"  {cut}: {h.made} locks, {h.slim(most - body) if most else full} triangles (of {full}) and {body} without; its head {frame.size:.3f} of that one's, off by {frame.off * 1000:.1f} mm")
    return h


# How many of the players' locks (near the eye, further off); a hanging cut is counted in its own.
SHARE = {Short: (0.42, 0.075), Fall: (1.0, 0.20), None: (0.55, 0.09)}


def cut(name, two, where, most, shabby=False):
    """A look's two meshes with their hair, as `crowd.write` takes them; `most`: how many triangles each may have."""
    if name not in CUTS:
        return two
    share = next(v for k, v in SHARE.items() if (CUTS[name] is None if k is None else CUTS[name] and issubclass(CUTS[name], k)))
    return [(n, extras, *grow(name, mesh, extras["bones"], where, k, m, shabby).packed()) for (n, extras, mesh), k, m in zip(two, share, most)]
