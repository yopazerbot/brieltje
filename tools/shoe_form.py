"""Shoes, by numbers: the shape of a sneaker, a boot and a low leather shoe, for tools/crowd.py and tools/everyday.py (their
meshes, `shoe`) and tools/crowd_maps.py (their pictures, tools/shoe_paint.py). Only numpy, so that Blender and the picture
tool share it.

A shoe is a left one, 300 mm long, in millimetres: x out to the side of the little toe, y ahead from the back of the heel,
z up from the ground. The upper is one smooth surface through a net of points (FORMS): columns from the back of the heel
round both sides to the tip of the toe, rows from the sole's edge up to the top line, where the foot goes in and the laces
lie. Its place in its picture: across, how far round it is (0 the heel, 1 the toe, the same for both sides); up, how far from
the sole (0) to the top line (1).
"""
import numpy as np

LONG = 300.0
# Columns from the heel's back (0) to the toe's tip (13), each from the sole up: (y, x, z) of the outer side. The inner side
# has the same y and z; its x at the sole is INNER's, and like the outer one's at the top.
LOW = [
    [(3, 0, 30), (-0.5, 0, 48), (0, 0, 66), (3.5, 0, 83), (7, 0, 98)],
    [(9.5, 19, 29.7), (7, 20.5, 47), (7, 20.5, 64), (9.5, 18.5, 81), (12, 15.5, 95.5)],
    [(28, 30, 29), (26.5, 32.5, 45), (26, 32.5, 61), (27, 30, 76), (28, 26.5, 89)],
    [(53, 35, 28.5), (52, 37.5, 43), (50, 37.5, 57), (49, 35.5, 70), (48, 32.5, 81)],
    [(80, 36.5, 28), (79, 39, 42), (77, 39, 55), (75, 37, 67), (73, 34.5, 77)],
    [(106, 38, 27), (105, 40, 43), (102, 39, 61), (99, 36, 78), (96, 32, 90)],
    [(131, 42, 26), (130, 43, 43), (127, 40, 65), (122, 32.5, 87), (117, 20.5, 104)],
    [(158, 47.5, 25), (157, 48, 40), (154, 44, 60), (150, 34, 78), (145, 18, 92)],
    [(186, 52, 24), (185.5, 52.5, 37), (183, 47, 55), (178, 34, 70), (170, 16.5, 80)],
    [(212, 53, 23.5), (212, 54, 36), (209, 46.5, 53), (199, 31, 65.5), (182, 13, 73.5)],
    [(240, 48, 24.5), (241, 49.5, 36), (236, 41, 52), (217, 25, 62.5), (187, 9, 71.5)],
    [(268, 38.5, 27), (269.5, 40, 38), (259.5, 31.5, 53), (230.5, 17.5, 61.5), (189, 6, 71)],
    [(287, 22, 30.5), (289, 23, 41), (275.5, 17, 55), (238.5, 9, 62), (190, 3, 71)],
    [(296, -6, 33), (298, -6, 44), (284, -5, 57), (243, -3, 62.5), (190, 0, 71)],
]
HIGH = [
    [(3, 0, 37), (-1, 0, 60), (0, 0, 83), (5, 0, 107), (9, 0, 131), (9, 0, 154.5)],
    [(9.5, 19, 37), (6.5, 21, 59), (6.5, 21, 82), (11, 20, 106), (15, 20.5, 130), (15, 21.5, 154)],
    [(28, 30, 36.3), (26, 33, 58), (25.5, 33, 81), (28, 32, 105), (31, 32.5, 129), (31.5, 33.5, 153.5)],
    [(53, 35, 35.5), (52, 38, 57), (51, 38.5, 80), (52, 38, 104), (54, 38.5, 128), (55, 39, 153)],
    [(80, 36.5, 34), (79, 40, 56), (78, 41, 80), (78, 39.5, 104), (80, 38, 128), (81, 36.5, 152.5)],
    [(106, 38, 32), (105, 41, 54), (103, 41, 77), (102, 38, 101), (102, 32.5, 126), (102, 22, 151)],
    [(131, 42, 29), (130, 44, 49), (127, 42, 71), (123, 36.5, 92), (118.5, 28, 110), (115, 18.5, 123)],
    [(158, 47.5, 24), (157, 48.5, 42), (153, 45, 64), (149, 37.5, 83), (145, 27, 97), (141, 17.5, 106)],
    [(186, 52, 20), (185.5, 53, 37), (182, 48, 59), (177, 38, 76), (171, 26, 87), (165, 16, 93.5)],
    [(212, 53, 18.5), (212, 54.5, 35), (209, 48.5, 56), (201, 36, 71), (192, 22.5, 80), (182, 12.5, 85)],
    [(240, 48, 19.5), (241, 50, 34), (236, 43, 55), (220, 30, 69), (204, 17.5, 77), (188, 9, 81.5)],
    [(268, 38.5, 21.5), (270, 40.5, 36), (261.5, 33.5, 56), (236.5, 21.5, 68.5), (212, 12, 75), (190.5, 6, 80)],
    [(287, 22, 25), (289, 23.5, 40), (277, 16, 58), (246, 11, 69), (217, 6.5, 74), (192, 3, 79.5)],
    [(296, -6, 27), (298, -6, 42), (287, -5, 60), (252, -3.5, 69), (222, -2, 73), (193, 0, 79)],
]
INNER = (0, 18.5, 28.5, 32.5, 32, 31, 32.5, 37, 43, 47.5, 48, 43, 31, 6)
# Under the upper, along the shoe (y: z): the sole's top edge is the net's first row; its underside:
#   `under`: the ground side; `heel`: where a heel's block ends (None: a flat sole); `rings`: the sole's side from the
#   underside up, each how far out from the upper's foot, and how far up from the underside (+) or down from the top edge (-).
STYLES = {
    "sneaker": dict(net=[[(y, x, z - 3) for y, x, z in col] for col in LOW], heel=None, under=((0, 3.5), (22, 0.6), (45, 0), (205, 0), (240, 1.6), (270, 6), (300, 13.5)), laces=(5.75, 9.0, 7), lace=(7.0, 1.7), tongue=20, collar=4.0,
                    rings=((0.8, 0.0), (3.2, 2.0), (4.0, 8.0), (3.6, -4.0), (2.4, -0.4), (-3.0, -0.6)), bumper=5.0),
    "boot": dict(net=HIGH, heel=80, under=((0, 2.5), (18, 0), (79.4, 0), (80.6, 15), (110, 13), (150, 4.5), (178, 0.4), (205, 0), (240, 1.6), (270, 5), (300, 10.5)), laces=(5.15, 9.1, 9), lace=(4.4, 3.0), tongue=14, collar=2.6,
                 rings=((3.2, 0.0), (5.2, 1.8), (5.4, -6.4), (6.6, -5.0), (7.2, -2.4), (6.2, -0.2), (-3.0, -0.5)), bumper=0.0),
    "derby": dict(net=None, heel=74, under=((0, 1.5), (14, 0), (73.4, 0), (74.6, 17), (105, 14), (150, 4.5), (182, 0.3), (205, 0), (240, 1.4), (270, 4), (300, 8.5)), laces=(5.8, 8.4, 5), lace=(3.0, 2.2), tongue=10, collar=2.0,
                  rings=((2.2, 0.0), (3.4, 1.2), (3.8, -3.6), (5.2, -2.8), (5.2, -1.0), (4.2, -0.1), (-3.0, -0.4)), bumper=0.0),
}


def _derby():
    """The low net on a thinner sole, slimmer and with a longer toe."""
    was, now = ((0, 30), (80, 28), (150, 25), (212, 23.5), (266, 27), (300, 33)), ((0, 30), (80, 27.5), (150, 16.5), (212, 9.5), (266, 11.5), (300, 15.5))
    out = []
    for col in LOW:
        row = []
        for y, x, z in col:
            up = z - np.interp(y, *zip(*was))
            toe = np.clip((y - 215) / 80, 0, 1)
            row.append((y + 5 * toe, x * (0.95 - 0.07 * toe) - (1.0 * toe if x else 0), np.interp(y, *zip(*now)) + up * (0.99 - 0.1 * toe)))
        out.append(row)
    return out


STYLES["derby"]["net"] = _derby()


# ---- Smooth lines and surfaces through points.
def _second(t, y, loop):
    """Second derivatives of the cubic spline through y (..., n, k) at t (..., n); natural ends, or closed (y[0] == y[-1])."""
    n = t.shape[-1]
    h = np.diff(t, axis=-1)
    A, b = np.zeros(t.shape[:-1] + (n, n)), np.zeros(y.shape)
    d = np.diff(y, axis=-2) / h[..., None]
    i = np.arange(1, n - 1)
    A[..., i, i - 1], A[..., i, i], A[..., i, i + 1] = h[..., :-1], 2 * (h[..., :-1] + h[..., 1:]), h[..., 1:]
    b[..., 1:-1, :] = 6 * (d[..., 1:, :] - d[..., :-1, :])
    if loop:
        A[..., 0, 0], A[..., 0, 1], A[..., 0, n - 2] = 2 * (h[..., 0] + h[..., -1]), h[..., 0], h[..., -1]
        b[..., 0, :] = 6 * (d[..., 0, :] - d[..., -1, :])
        A[..., n - 1, 0], A[..., n - 1, n - 1] = 1, -1
    else:
        A[..., 0, 0] = A[..., n - 1, n - 1] = 1
    return np.linalg.solve(A, b)


def spline(t, y, at, loop=False):
    """The smooth line through the points y (n, k) at t (n), at `at`."""
    t, y, at = np.asarray(t, float), np.asarray(y, float), np.asarray(at, float)
    m = _second(t, y, loop)
    i = np.clip(np.searchsorted(t, at, "right") - 1, 0, len(t) - 2)
    h = t[i + 1] - t[i]
    a, b = ((t[i + 1] - at) / h)[..., None], ((at - t[i]) / h)[..., None]
    h2 = (h * h / 6)[..., None]
    return a * y[i] + b * y[i + 1] + ((a**3 - a) * m[i] + (b**3 - b) * m[i + 1]) * h2


def _batch(t, y, at):
    """The same for many lines at once: t (m, n), y (m, n, k), at (m, s)."""
    m = _second(t, y, False)
    i = np.clip((at[:, :, None] >= t[:, None, :]).sum(-1) - 1, 0, t.shape[1] - 2)
    r = np.arange(len(t))[:, None]
    h = t[r, i + 1] - t[r, i]
    a, b = ((t[r, i + 1] - at) / h)[..., None], ((at - t[r, i]) / h)[..., None]
    h2 = (h * h / 6)[..., None]
    return a * y[r, i] + b * y[r, i + 1] + ((a**3 - a) * m[r, i] + (b**3 - b) * m[r, i + 1]) * h2


class Form:
    """One style's shape. A place on the upper: `w` round it (0 the heel's back, 0.5 the toe's tip by the outer side, on to 1
    by the inner side), `q` up it."""

    def __init__(self, style):
        s = self.s = STYLES[style]
        self.style = style
        net = np.array(s["net"], float)  # (columns, rows, (y, x, z))
        cols, rows = net.shape[:2]
        inner = net.copy()
        k = np.array([INNER[c] / max(1e-6, net[c, 0, 1]) if 0 < c < cols - 1 else 1 for c in range(cols)])
        if style == "derby":
            k = 1 + (k - 1) * 0.9
        up = (np.arange(rows) / (rows - 1)) ** 0.8
        inner[1:-1, :, 1] *= -(k[1:-1, None] * (1 - up) + up)
        loop = np.concatenate([net, inner[-2:0:-1], net[:1]])[:, :, [1, 0, 2]]  # x, y, z
        half = (np.linalg.norm(np.diff(net[:, 1], axis=0), axis=1) + np.linalg.norm(np.diff(inner[:, 1], axis=0), axis=1)) / 2
        self.at = np.concatenate([[0], np.cumsum(half)]) / half.sum()  # each column's place round, 0 to 1
        self.t = np.concatenate([self.at / 2, 1 - self.at[-2::-1] / 2])
        self.net, self.rows = loop, rows

    def column(self, c):
        """The place round (0 to 1) of column `c` of the net, which may lie between two."""
        return float(np.interp(c, np.arange(len(self.at)), self.at))

    def upper(self, w, q):
        """Points (len(w), len(q), 3)."""
        w, q = np.atleast_1d(np.asarray(w, float)), np.atleast_1d(np.asarray(q, float))
        P = np.stack([spline(self.t, self.net[:, r], w, True) for r in range(self.rows)], 1)  # (w, rows, 3)
        chord = np.concatenate([np.zeros((len(w), 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), 1)], 1)
        fine = np.linspace(0, 1, 49)
        F = _batch(chord, P, fine[None] * chord[:, -1:])
        run = np.concatenate([np.zeros((len(w), 1)), np.cumsum(np.linalg.norm(np.diff(F, axis=1), axis=2), 1)], 1)
        at = np.stack([np.interp(q * r[-1], r, fine * c[-1]) for r, c in zip(run, chord)])
        return _batch(chord, P, at)

    def tall(self, w):
        """How long the way up is there."""
        P = self.upper(w, np.linspace(0, 1, 25))
        return np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1)

    def under(self, y):
        return np.interp(y, *zip(*self.s["under"]))

    def foot(self, w):
        """The upper's lower edge and the way out from it, level."""
        w = np.atleast_1d(np.asarray(w, float))
        P = self.upper(w, [0.0])[:, 0]
        e = 1e-3
        d = self.upper((w + e) % 1, [0.0])[:, 0] - self.upper((w - e) % 1, [0.0])[:, 0]
        out = np.stack([d[:, 1], -d[:, 0], np.zeros(len(w))], 1)
        return P, out / np.linalg.norm(out, axis=1, keepdims=True)

    def side(self, w):
        """The sole's side: (len(w), rings, 3), from the underside up."""
        P, out = self.foot(w)
        low = self.under(P[:, 1])
        lift = self.s["bumper"] * np.clip((P[:, 1] - 252) / 40, 0, 1) ** 2 * (3 - 2 * np.clip((P[:, 1] - 252) / 40, 0, 1))
        rings = []
        for off, z in self.s["rings"]:
            r = P + out * off
            r[:, 2] = low + z if z >= 0 and off != -3.0 else P[:, 2] + z + (lift if off != -3.0 else lift * 0.8)
            rings.append(r)
        return np.stack(rings, 1)

    def normal(self, w, q, e=2e-3):
        """The way out of the upper."""
        w, q = np.atleast_1d(np.asarray(w, float)), np.atleast_1d(np.asarray(q, float))
        dw = self.upper((w + e) % 1, q) - self.upper((w - e) % 1, q)
        dq = self.upper(w, np.clip(q + 5 * e, 0, 1)) - self.upper(w, np.clip(q - 5 * e, 0, 1))
        n = np.cross(dw, dq)
        return n / np.maximum(1e-9, np.linalg.norm(n, axis=-1, keepdims=True))

    # ---- The tongue and the laces, between the two edges where the laces lie.
    def gap(self, b):
        """At `b` (0 the lowest lace, 1 the highest): both edges, the middle between them on the instep, the way up out of it and the way along."""
        c0, c1, _ = self.s["laces"]
        b = np.atleast_1d(np.asarray(b, float))
        u = np.interp(b, [0, 1], [self.column(c1), self.column(c0)])
        A, B = self.upper(u / 2, [1.0])[:, 0], self.upper(1 - u / 2, [1.0])[:, 0]
        nA, nB = self.normal(u / 2, [0.97])[:, 0], self.normal(1 - u / 2, [0.97])[:, 0]
        n = nA + nB
        n[:, 0] = 0
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        wide = np.linalg.norm(A - B, axis=1, keepdims=True)
        mid = (A + B) / 2 + n * wide * 0.16
        return A, B, mid, n

    def eyelets(self):
        """The holes: per row its place (b), its distance from the edge as `q`, and the points on both sides with their way out."""
        c0, c1, rows = self.s["laces"]
        b = np.linspace(0.04, 0.96, rows)
        u = np.interp(b, [0, 1], [self.column(c1), self.column(c0)])
        q = 1 - 8.0 / self.tall(u / 2)
        out = []
        for i in range(rows):
            for w in (u[i] / 2, 1 - u[i] / 2):
                out.append((self.upper([w], [q[i]])[0, 0], self.normal([w], [q[i]])[0, 0]))
        return b, u, q, [(out[2 * i], out[2 * i + 1]) for i in range(rows)]


# ---- The mesh.
# Where its parts lie in a style's picture (which is twice as wide as high): left, bottom, right, top, 0 to 1.
ZONES = {"upper": (0.0, 0.43, 1.0, 0.995), "side": (0.0, 0.29, 1.0, 0.415), "under": (0.004, 0.006, 0.555, 0.275), "tongue": (0.575, 0.006, 0.735, 0.275),
         "lining": (0.75, 0.006, 0.995, 0.175), "lace": (0.75, 0.195, 0.925, 0.275), "eyelet": (0.94, 0.19, 0.996, 0.28)}
WAIST = 58.0  # half as wide as its underside's place in the picture is, mm


def place(zone, a, b):
    x0, y0, x1, y1 = ZONES[zone]
    return x0 + (x1 - x0) * np.clip(a, 0, 1), y0 + (y1 - y0) * np.clip(b, 0, 1)


def _bezier(a, c, b, n):
    t = np.linspace(0, 1, n)[:, None]
    return a * (1 - t) ** 2 + 2 * c * t * (1 - t) + b * t**2


def mesh(style, fine=2):
    """The left shoe in parts: (what, points, faces, places in its picture per corner). `fine`: 2 near the eye, 1 for the
    villagers, 0 from further off. What: 'upper' in the shoe's colour, everything else in the picture's own."""
    f = Form(style)
    s = f.s
    parts = []
    half = {2: 21, 1: 13, 0: 8}[fine]
    # The columns: closer where the edge turns.
    w = np.linspace(0, 0.5, 401)
    P, out = f.foot(w)
    ds = np.concatenate([[0], np.linalg.norm(np.diff(P, axis=0), axis=1)])
    turn = np.concatenate([[0], np.arccos(np.clip((out[1:] * out[:-1]).sum(1), -1, 1))])
    run = np.cumsum(ds) / ds.sum() + 1.1 * np.cumsum(turn) / turn.sum()
    u = 2 * np.interp(np.linspace(0, run[-1], half + 1), run, w)
    if s["heel"]:
        two = 2 * np.interp([s["heel"] - 0.6, s["heel"] + 0.6], P[:, 1], w)
        near = np.argsort(np.abs(u - two.mean()))[0]
        u = np.sort(np.concatenate([np.delete(u, near), two]))
    W = np.concatenate([u / 2, 1 - u[-2:0:-1] / 2])  # all the way round
    U = np.concatenate([u, u[-2:0:-1]])  # its place across the picture
    n = len(W)

    def grid(P, across, up, zone, loop=True):
        """Faces of the points P (columns, rows, 3)."""
        m, k = P.shape[:2]
        faces, uv = [], []
        for i in range(m if loop else m - 1):
            j = (i + 1) % m
            for r in range(k - 1):
                faces.append((i * k + r, j * k + r, j * k + r + 1, i * k + r + 1))
                uv.append([(across[i], up[r]), (across[j], up[r]), (across[j], up[r + 1]), (across[i], up[r + 1])])
        uv = [[tuple(float(x) for x in place(zone, *c)) for c in q] for q in uv]
        return P.reshape(-1, 3), faces, uv

    # The upper, its rolled edge and what one sees of its inside.
    q = {2: (0, 0.1, 0.22, 0.36, 0.52, 0.7, 0.87, 1), 1: (0, 0.16, 0.36, 0.62, 1), 0: (0, 0.3, 1)}[fine]
    co = f.upper(W, q)
    parts.append(("upper", *grid(co, U, q, "upper")))
    top, n1 = co[:, -1], f.normal(W, [0.985])[:, 0]
    up = f.upper(W, [1.0])[:, 0] - f.upper(W, [0.93])[:, 0]
    up /= np.linalg.norm(up, axis=1, keepdims=True)
    lace0, lace1 = f.column(s["laces"][0]), f.column(s["laces"][1])
    thick = np.interp(U, [0, lace0 - 0.05, lace0 + 0.02, 1], [s["collar"], s["collar"], 1.6, 1.2])[:, None]
    roll = [(0, 0), (0.55, -0.35), (0.6, -1.0), (-1.0, -1.5), (-9.0, -1.8)] if fine == 2 else [(0, 0), (0.6, -0.8), (-7.0, -1.8)] if fine else [(0, 0), (-4.0, -1.8)]
    edge = np.stack([top + up * a * thick + n1 * b * thick for a, b in roll], 1)
    over = max(1, len(roll) - 2)  # as far as here it is the upper's own leather, turned in
    if fine:
        parts.append(("upper", *grid(edge[:, :over + 1], U, np.linspace(1, 0.985, over + 1), "upper")))
        edge = edge[:, over:]
    parts.append(("lining", *grid(edge, U, np.linspace(1, 0.1, edge.shape[1]), "lining")))

    # The sole: its side, then its underside (in pieces where a heel's block ends, so that the light breaks there).
    side = f.side(W)
    keep = list(range(side.shape[1])) if fine == 2 else [0, 1, side.shape[1] - 3, side.shape[1] - 2, side.shape[1] - 1] if fine else [0, side.shape[1] - 2, side.shape[1] - 1]
    side = side[:, keep]
    lengths = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(f.side([0.2])[0], axis=0), axis=1))])
    parts.append(("side", *grid(side, U, (lengths / lengths[-1])[keep], "side")))
    ring = side[:, 0]
    pairs = [(i, (n - i) % n) for i in range(len(u))]
    cuts = [0] + ([int(np.searchsorted(u, two.mean()))] if s["heel"] else []) + [len(u) - 1]
    spans = [(0, cuts[1] - 1), (cuts[1] - 1, cuts[1]), (cuts[1], cuts[2])] if s["heel"] else [(0, cuts[1])]
    for a, b in spans:
        co, faces, uv = [], [], []
        rows = []
        for i, j in pairs[a:b + 1]:
            L, R = ring[i], ring[j]
            ids = [len(co) + k for k in range(3)] if i != j else [len(co)] * 3
            co += [L, (L + R) / 2, R] if i != j else [L]
            rows.append(ids)
        co = np.array(co)
        at = [tuple(float(x) for x in place("under", p[1] / LONG, 0.5 + p[0] / WAIST / 2)) for p in co]
        for r0, r1 in zip(rows, rows[1:]):
            for k in (0, 1):
                face = [r0[k], r0[k + 1], r1[k + 1], r1[k]]
                face = [x for m, x in enumerate(face) if x not in face[:m]]
                if len(face) > 2:
                    faces.append(tuple(face))
                    uv.append([at[x] for x in face])
        parts.append(("under", co, faces, uv))

    # The tongue: under the laces, out of the top; double there, for its thickness.
    b = np.concatenate([[-0.3], np.linspace(-0.08, 1.0, {2: 7, 1: 4, 0: 3}[fine])])
    A, B, mid, nn = f.gap(np.clip(b, 0, 1))
    d = f.gap([0.0, 0.08, 0.92, 1.0])
    ahead = d[2][1] - d[2][0]  # along the instep at its lower end, per 0.08
    for k in np.flatnonzero(b < 0):
        for X in (A, B, mid):
            X[k] += ahead / 0.08 * b[k] - nn[k] * (1.5 + 12 * max(0.0, -0.1 - b[k]))
    on = d[2][3] - d[2][2]
    on /= np.linalg.norm(on)
    tip = [0.5, 1.0, 1.0, 0.4] if fine else [1.0]
    lean = [0.0, 0.1, 0.1, 0.0] if fine else [0.1]
    back = [0.0, 0.0, -4.0, -4.5] if fine else [0.0]
    for k, l, t in zip(tip, lean, back):
        A, B, mid = (np.vstack([X, X[len(b) - 1] + on * s["tongue"] * k + nn[len(b) - 1] * (s["tongue"] * l + t)]) for X in (A, B, mid))
        nn = np.vstack([nn, nn[-1]])
    across = {2: (-1, -0.55, 0, 0.55, 1), 1: (-1, 0, 1), 0: (-1, 0, 1)}[fine]
    wide = (A - B) / np.linalg.norm(A - B, axis=1, keepdims=True)
    A1, B1, M1 = A + wide * 8 - nn * 4.0, B - wide * 8 - nn * 4.0, mid - nn * 1.2
    T = np.stack([(M1 + (A1 - B1) / 2 * a + ((A1 + B1) / 2 - M1) * a * a) for a in across], 1)  # (rows, across, 3)
    long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(M1, axis=0), axis=1))])
    co, faces, uv = grid(T, long / long[-1], [(a + 1) / 2 for a in across], "tongue", loop=False)
    uv = [[_turned(p) for p in q] for q in uv]
    parts.append(("tongue", co, faces, uv))

    # The laces: straight over the first pair of holes, then crossing up.
    if fine:
        b, _, _, holes = f.eyelets()
        lw, lt = s["lace"]
        runs = [(0, 0, 0)] + ([(i, i, 0) for i in range(1, len(b))] if style == "derby" else [(i, i + 1, k) for i in range(len(b) - 1) for k in (1, 2)])
        co, faces, uv = [], [], []
        steps = 6 if fine == 2 else 4
        cross = ((-0.5, -0.5), (-0.4, 0.3), (0, 0.5), (0.4, 0.3), (0.5, -0.5)) if fine == 2 else ((-0.5, -0.4), (0, 0.5), (0.5, -0.4))
        for i, j, k in runs:
            (P0, n0), (P1, n1) = holes[i][0 if k < 2 else 1], holes[j][1 if k < 2 else 0]
            _, _, m, nm = f.gap([(b[i] + b[j]) / 2])
            m, nm = m[0] + nm[0] * (1.0 + lt * (0.5 if k < 2 else 1.35)), nm[0]
            P0, P1 = P0 + n0 * lt * 0.35, P1 + n1 * lt * 0.35
            path = _bezier(P0, 2 * m - (P0 + P1) / 2, P1, steps)
            nor = _bezier(n0, 2 * nm - (n0 + n1) / 2, n1, steps)
            t = np.gradient(path, axis=0)
            t /= np.linalg.norm(t, axis=1, keepdims=True)
            nor -= t * (nor * t).sum(1, keepdims=True)
            nor /= np.linalg.norm(nor, axis=1, keepdims=True)
            sd = np.cross(t, nor)
            path[0] -= n0 * lt * 0.9  # its ends go into the holes
            path[-1] -= n1 * lt * 0.9
            ring = np.stack([path + sd * a * lw + nor * h * lt for a, h in cross], 1)
            far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]) / 62.0
            c, fc, tx = grid(ring, far, np.linspace(0, 1, len(cross)), "lace", loop=False)
            faces += [tuple(len(co) + x for x in g) for g in fc]
            co += list(c)
            uv += tx
        parts.append(("lace", np.array(co), faces, uv))
    if fine == 2 and style != "derby":  # metal rings round the holes
        co, faces, uv = [], [], []
        r = 3.6 if style == "boot" else 3.2
        for pair in holes:
            for P0, n0 in pair:
                a = np.cross(n0, [1.0, 0.2, 0.1])
                a /= np.linalg.norm(a)
                c = np.cross(n0, a)
                ang = np.arange(8) * np.pi / 4
                k = len(co)
                co += [P0 + n0 * 0.5 + (a * np.cos(x) + c * np.sin(x)) * r for x in ang]
                faces.append(tuple(k + x for x in range(8)))
                uv.append([tuple(float(y) for y in place("eyelet", 0.5 + 0.5 * np.cos(x), 0.5 + 0.5 * np.sin(x))) for x in ang])
        parts.append(("eyelet", np.array(co), faces, uv))
    return parts


def _turned(p):
    """The tongue lies upright in its picture: along it is up."""
    x0, y0, x1, y1 = ZONES["tongue"]
    a, b = (p[0] - x0) / (x1 - x0), (p[1] - y0) / (y1 - y0)
    return x0 + (x1 - x0) * b, y0 + (y1 - y0) * a
