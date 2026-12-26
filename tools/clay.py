"""Clay for the big animals' tools (tools/horse_fine.py): a body as a field of distances, half of it, mirrored.

As tools/village_dogs.py has it, round pieces melt into each other as a sculptor adds clay. New here: a piece only
counts in its own box, so a body can have hundreds of them; `loft` runs through sections drawn in the side view, so an
outline is where it was drawn; and `draw` lays strokes on the skin (a muscle, the groove between two, a vein), given
as they are seen from the side, the front, above or behind. The field can be asked at any point, not only on a grid:
what is finer than the grid (normals, a picture of the skin) comes straight from it.

Axes as in the GLB: x its left, y up, z ahead. Everything is worked out for x >= 0.
"""
import math
from concurrent.futures import ThreadPoolExecutor

import numpy as np

FAR = 1.0  # m: what the field says where nothing is near


def step(a, b, x):
    t = np.clip((np.asarray(x) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    v = np.asarray(v, dtype=float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def rot(axis, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    x, y, z = unit(axis)
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
                     [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                     [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])


def spline(keys, per=6):
    """A smooth line through the keys (rows of numbers), `per` steps from one to the next."""
    k = np.asarray(keys, dtype=float)
    n = len(k) - 1
    if n == 1:
        return k
    out = []
    for i in range(n):
        p1, p2 = k[i], k[i + 1]
        p0 = k[i - 1] if i else 2 * p1 - p2
        p3 = k[i + 2] if i + 2 <= n else 2 * p2 - p1
        for t in np.arange(per) / per:
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return np.array([*out, k[-1]])


def join(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


class Clay:
    def __init__(self):
        self.ops = []  # (how, its field, low corner, high corner, how soft)

    def put(self, how, fn, lo, hi, k):
        room = k + 0.03 if how == "join" else k + 0.004 if how == "cut" else 0.0
        self.ops.append((how, fn, np.asarray(lo, dtype=float) - room, np.asarray(hi, dtype=float) + room, k))

    # ---- pieces: `k` (m) is how softly each goes over into what is there; `how`: "join", or "cut" to take it away
    def ball(self, c, r, k, R=None, how="join", e=2.0):
        """An ellipsoid (e over 2: blockier) with half sizes r along its own axes, the columns of R."""
        c, r = np.asarray(c, dtype=float), np.asarray(r, dtype=float) * np.ones(3)
        Q = np.eye(3) if R is None else np.asarray(R, dtype=float)

        def fn(x, y, z):
            dx, dy, dz = x - c[0], y - c[1], z - c[2]
            q = [np.abs(dx * Q[0, i] + dy * Q[1, i] + dz * Q[2, i]) / r[i] for i in range(3)]
            if e == 2.0:
                k0 = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2)
                k1 = np.sqrt((q[0] / r[0]) ** 2 + (q[1] / r[1]) ** 2 + (q[2] / r[2]) ** 2)
                return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
            k0 = (q[0] ** e + q[1] ** e + q[2] ** e) ** (1 / e)
            far = np.sqrt(dx * dx + dy * dy + dz * dz)
            return np.where(k0 < 1e-3, -r.min(), far * (1 - 1 / np.maximum(k0, 1e-3)))

        half = np.abs(Q) @ r + (k + 0.02 if how == "join" else 0)  # (its field runs behind the true distance: it is felt further out)
        self.put(how, fn, c - half, c + half, k)

    def tube(self, keys, k, flat=None, how="join", per=5):
        """A limb through keys (x, y, z, how thick); `flat`: (a way, how many times as thick that way)."""
        line = spline(keys, per)
        way, f = (unit(flat[0]), flat[1]) if flat else (np.zeros(3), 1.0)
        m = np.eye(3) + np.outer(way, way) * (1 / f - 1)
        q = line[:, :3] @ m.T

        def fn(x, y, z):
            if flat:
                x, y, z = (m[i, 0] * x + m[i, 1] * y + m[i, 2] * z for i in range(3))
            best = None
            for a, b, ra, rb in zip(q, q[1:], line[:, 3], line[1:, 3]):
                v = b - a
                px, py, pz = x - a[0], y - a[1], z - a[2]
                t = np.clip((px * v[0] + py * v[1] + pz * v[2]) / max(1e-12, v @ v), 0, 1)
                d = np.sqrt((px - t * v[0]) ** 2 + (py - t * v[1]) ** 2 + (pz - t * v[2]) ** 2) - (ra + (rb - ra) * t)
                best = d if best is None else np.minimum(best, d)
            return best * min(1.0, f)

        r = line[:, 3:4] * max(1.0, f) + (k * (1 / f - 1) if f < 1 else 0)
        self.put(how, fn, (line[:, :3] - r).min(axis=0), (line[:, :3] + r).max(axis=0), k)

    def loft(self, rows, k, how="join", per=14):
        """Through sections across a limb. A row: the two ends of the section in the side view (z, y of its front or top,
        z, y of its back or underside), half its width, its middle (x), how square it is (2: an ellipse), and how many
        times as wide it is at the underside, halfway down, in the middle, halfway up and at the top."""
        s = spline(rows, per)
        T, B = s[:, 0:2], s[:, 2:4]
        C, up = (T + B) / 2, T - B
        a = np.linalg.norm(up, axis=1) / 2
        U = up / (2 * a[:, None])
        N = np.stack([U[:, 1], -U[:, 0]], axis=1)
        if np.sum(np.einsum("ij,ij->i", C[1:] - C[:-1], N[:-1])) < 0:
            N = -N
        knots = np.array([-1, -0.5, 0, 0.5, 1.0])
        poly = np.linalg.solve(np.vander(knots, 5, increasing=True), s[:, 7:12].T).T  # the width over the height as a curve
        P = np.concatenate([C, U, a[:, None], s[:, 4:7], poly], axis=1)

        def section(x, y, z, p):
            v = ((z - p[0]) * p[2] + (y - p[1]) * p[3]) / p[4]
            t = np.clip(v, -1.15, 1.15)
            wide = p[5] * (p[8] + t * (p[9] + t * (p[10] + t * (p[11] + t * p[12]))))
            h = np.abs(x - p[6])
            e = p[7]
            q = ((h / np.maximum(wide, 1e-4)) ** e + np.abs(v) ** e) ** (1 / e)
            r = np.sqrt(h * h + (p[4] * v) ** 2)
            return np.where(q < 1e-3, -np.minimum(p[4], p[5]), r * (1 - 1 / np.maximum(q, 1e-3)))

        def fn(x, y, z):
            x, y, z = np.broadcast_arrays(x, y, z)
            out = np.full(x.shape, FAR, dtype=x.dtype)
            g = [(z - c[0]) * n[0] + (y - c[1]) * n[1] for c, n in ((C[0], N[0]), (C[-1], N[-1]))]
            for m, p, far in ((g[0] < 0, P[0], -g[0]), (g[1] >= 0, P[-1], g[1])):
                if m.any():
                    d = section(x[m], y[m], z[m], p)
                    out[m] = np.where(d > 0, np.sqrt(np.maximum(d, 0) ** 2 + far[m] ** 2), far[m])
            was = g[0]
            for i in range(len(C) - 1):
                now = (z - C[i + 1][0]) * N[i + 1][0] + (y - C[i + 1][1]) * N[i + 1][1]
                m = (was >= 0) & (now < 0)
                if m.any():
                    t = (was[m] / (was[m] - now[m]))[None]
                    p = P[i][:, None] * (1 - t) + P[i + 1][:, None] * t
                    out[m] = np.minimum(out[m], section(x[m], y[m], z[m], p))
                was = now
            return out

        w = (s[:, 4] * s[:, 7:12].max(axis=1)).max()
        lo = [s[:, 5].min() - w, min(T[:, 1].min(), B[:, 1].min()), min(T[:, 0].min(), B[:, 0].min())]
        hi = [s[:, 5].max() + w, max(T[:, 1].max(), B[:, 1].max()), max(T[:, 0].max(), B[:, 0].max())]
        self.put(how, fn, lo, hi, k)

    def add(self, other, k, how="join"):
        """Another piece of clay as one lump: a head is melted together by itself, and then onto the neck."""
        lo, hi = np.min([o[2] for o in other.ops], axis=0), np.max([o[3] for o in other.ops], axis=0)
        self.put(how, other.over, lo, hi, k)

    def draw(self, strokes):
        """Strokes on the skin as it is now: (how it is seen, its line, how far it reaches (m), how much it rises (m; less
        than 0: a groove)). Seen from "side", "in" (a leg's inside, from between the legs), "front", "back", "top" or "low",
        its line's points are the two numbers that view shows, in the order (z, y), (z, y), (x, y), (x, y), (z, x), (z, x),
        with a third where it needs help to find its leg: where along the view to start looking. With `ends` false after
        those four it doesn't fade towards its ends."""
        VIEWS = {"side": (lambda p: (0.5, p[1], p[0]), (-1, 0, 0), 0), "in": (lambda p: (0.0, p[1], p[0]), (1, 0, 0), 0),
                 "front": (lambda p: (p[0], p[1], 1.7), (0, 0, -1), 2), "back": (lambda p: (p[0], p[1], -1.1), (0, 0, 1), 2),
                 "top": (lambda p: (p[1], 2.3, p[0]), (0, -1, 0), 1), "low": (lambda p: (p[1], -0.1, p[0]), (0, 1, 0), 1)}
        lines, at, way = [], [], []
        for s in strokes:
            line = spline([(*p[:2], p[2] if len(p) > 2 else np.nan) for p in s[1]], 5)
            place, w, axis = VIEWS[s[0]]
            for p in line:
                q = np.array(place(p), dtype=float)
                if not np.isnan(p[2]):
                    q[axis] = p[2]
                at.append(q)
                way.append(w)
            lines.append(len(line))
        on = self.land(np.array(at), np.array(way, dtype=float))
        i = 0
        for s, n in zip(strokes, lines):
            q, i = on[i:i + n], i + n
            self.swell(q, s[2], s[3], ends=len(s) < 5 or s[4])

    def swell(self, q, reach, much, ends=True):
        """The skin rises by `much` along a line through space, over `reach` to each side."""
        far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        full = far[-1] > 1e-6
        u = far / far[-1] if full else np.zeros(len(q))
        h = much * (np.sin(np.pi * np.clip(0.06 + 0.88 * u, 0, 1)) ** 0.8 if ends and full else np.ones(len(q)))

        def fn(x, y, z):
            best = at = None
            for a, b, ha, hb in zip(q, q[1:], h, h[1:]) if full else [(q[0], q[0], h[0], h[0])]:
                v = b - a
                px, py, pz = x - a[0], y - a[1], z - a[2]
                t = np.clip((px * v[0] + py * v[1] + pz * v[2]) / max(1e-12, v @ v), 0, 1)
                d = (px - t * v[0]) ** 2 + (py - t * v[1]) ** 2 + (pz - t * v[2]) ** 2
                g = ha + (hb - ha) * t
                if best is None:
                    best, at = d, g
                else:
                    at = np.where(d < best, g, at)
                    best = np.minimum(d, best)
            return at * np.exp(-best / (reach * reach))

        self.put("swell", fn, q.min(axis=0) - 3.3 * reach, q.max(axis=0) + 3.3 * reach, 0)

    # ---- asking it
    @staticmethod
    def mix(how, d, b, k):
        return join(d, b, k) if how == "join" else -join(-d, b, k) if how == "cut" else d - b

    def over(self, x, y, z):
        """The field over arrays of any shape."""
        x, y, z = np.broadcast_arrays(x, y, z)
        d = np.full(x.shape, FAR, dtype=x.dtype)
        for how, fn, lo, hi, k in self.ops:
            m = (x >= lo[0]) & (x <= hi[0]) & (y >= lo[1]) & (y <= hi[1]) & (z >= lo[2]) & (z <= hi[2])
            if m.any():
                d[m] = self.mix(how, d[m], fn(x[m], y[m], z[m]), k)
        return d

    def at(self, p):
        """The field at points, on both sides."""
        p = np.asarray(p, dtype=np.float64)
        return self.over(np.abs(p[:, 0]), p[:, 1], p[:, 2])

    def slope(self, p, e=0.002):
        n = np.stack([self.at(p + np.eye(3)[i] * e) - self.at(p - np.eye(3)[i] * e) for i in range(3)], axis=1)
        return unit(n)

    def land(self, p, way):
        """From points outside along a way each: where they meet the skin (or the nearest they come to it)."""
        far = np.zeros(len(p))
        best, near = np.full(len(p), np.inf), np.zeros(len(p))
        for _ in range(160):
            d = self.at(p + way * far[:, None])
            better = d < best
            best, near = np.where(better, d, best), np.where(better, far, near)
            if (d < 2e-4).all():
                break
            far = far + np.where(d > 2e-4, np.clip(0.6 * d, 5e-4, 0.018), 0)  # (outside every piece's box the field only says: far)
            far = np.minimum(far, 1.2)
        return p + way * near[:, None]

    def grid(self, lo, shape, vox, workers=12):
        """The field on a grid."""
        lo = np.asarray(lo, dtype=float)
        ax = [(lo[i] + vox * np.arange(shape[i])).astype(np.float32) for i in range(3)]
        d = np.full(shape, FAR, dtype=np.float32)

        def slab(k0, k1):
            for how, fn, a, b, k in self.ops:
                i0 = np.maximum(0, np.floor((a - lo) / vox).astype(int))
                i1 = np.minimum(shape, np.ceil((b - lo) / vox).astype(int) + 1)
                i0[2], i1[2] = max(i0[2], k0), min(i1[2], k1)
                if (i1 <= i0).any():
                    continue
                s = tuple(slice(p, q) for p, q in zip(i0, i1))
                d[s] = self.mix(how, d[s], fn(ax[0][s[0]][:, None, None], ax[1][s[1]][None, :, None], ax[2][s[2]][None, None, :]), k)

        step_ = 12
        with ThreadPoolExecutor(workers) as pool:
            list(pool.map(lambda k: slab(k, min(shape[2], k + step_)), range(0, shape[2], step_)))
        return d
