"""The riding horse's long hair, for tools/horse_fine.py: mane, forelock, tail, the tufts behind its fetlocks, lashes, whiskers.

Strips with a picture of strands on them (tools/horse_maps.py draws it). Each begins on the skin and falls as hair does:
it leaves the crest, bends down and lies on the neck, over what lies there already. The mane falls to the right. In the
page they move with the gait and the wind (web/src/world/horseHair.ts): each point says how free it hangs.

A strip's points: place, normal, the way its strands run and how free (0 at the root), a place in the picture, and four
numbers: what it is (KINDS), a number of its own, how open to the sky, how far down the strip.
"""
import math

import numpy as np

from clay import spline, step, unit
from horse_shape import FORE_X, HIND_X, at, eye_axes, head_at

KINDS = {"mane": 0, "forelock": 1, "tail": 2, "tuft": 3, "lash": 4}
# The picture: eight cells across and two down. Above the locks of the mane, full to sparse; below six of the tail and two of fine loose hairs.
CELLS = (8, 2)
DOWN = np.array((0.0, -1.0, 0.0))


class Strips:
    def __init__(self, seed=7):
        self.rnd = np.random.default_rng(seed)
        self.co, self.n, self.way, self.uv, self.look, self.tri, self.root, self.bone = [], [], [], [], [], [], [], []
        self.count = 0

    def lay(self, line, out, wide, cell, kind, bones, sky, free=1.5, arch=0.003, tone=None):
        """One strip along `line` (rows of places, root first), its face `out`, `wide` across at each row, with the picture's cell."""
        m = len(line)
        t = unit(np.gradient(line, axis=0))
        side = unit(np.cross(t, out))
        o = unit(np.cross(side, t))
        far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        f = far / far[-1]
        cols = (-0.5, 0.0, 0.5)
        co = np.concatenate([line + side * (c * wide)[:, None] + o * (arch * (1 - 4 * c * c)) for c in cols])
        nn = np.concatenate([unit(o + side * c * 0.7) for c in cols])
        cx, cy = cell % CELLS[0], cell // CELLS[0]
        u = [(cx + 0.03 + 0.94 * (c + 0.5)) / CELLS[0] for c in cols]
        v = 1 - (cy + 0.012 + 0.976 * f) / CELLS[1]  # the roots at the top of a cell
        tone = self.rnd.random() if tone is None else tone
        self.uv.append(np.concatenate([np.stack([np.full(m, a), v], axis=1) for a in u]))
        self.co.append(co)
        self.n.append(nn)
        self.way.append(np.concatenate([np.concatenate([t, (f ** free)[:, None]], axis=1)] * 3))
        sky = np.broadcast_to(sky, m)
        self.look.append(np.concatenate([np.stack([np.full(m, float(KINDS[kind])), np.full(m, tone), sky, f], axis=1)] * 3))
        tri = []
        for c in range(2):
            for i in range(m - 1):
                a, b = self.count + c * m + i, self.count + (c + 1) * m + i
                tri += [(a, a + 1, b + 1), (a, b + 1, b)]
        self.tri.append(np.array(tri))
        self.root.append(np.tile(line[0], (3 * m, 1)))
        self.bone += (bones if isinstance(bones, list) else [bones] * m) * 3
        self.count += 3 * m

    def done(self):
        return tuple(np.concatenate(v) for v in (self.co, self.n, self.way, self.uv, self.look, self.tri, self.root)) + (self.bone,)


def fall(clay, p, v, seg, count, off, stiff, pull=0.35, own=None):
    """Locks from their roots `p` on, setting off `v`: each step bends towards the ground and stays `off` (m) from the skin."""
    line, faces = [p], []
    own = np.zeros_like(p) if own is None else own
    n = clay.slope(p, 0.01)
    faces.append(n)
    for i in range(count):
        v = unit(v * stiff + (DOWN + own) * (1 - stiff))
        q = p + v * seg[:, None]
        for _ in range(2):
            d, n = clay.at(q), clay.slope(q, 0.012)
            want = off * min(1.0, 0.35 + 0.65 * (i + 1) / 3)
            q = q + n * np.where(d < want, want - d, -np.minimum(d - want, pull * seg))[:, None]
        v = unit(q - p)
        p = q
        line.append(p)
        faces.append(n)
    return np.stack(line, axis=1), np.stack(faces, axis=1)


def crest(clay, z, x):
    """On top of the neck."""
    top = np.interp(z, (0.30, 0.46, 0.80, 1.10), (1.80, 1.85, 2.05, 2.15))
    return clay.land(np.stack([x, top, z], axis=1), np.tile(DOWN, (len(z), 1)))


def mane(s, clay):
    for layer, (count, x0, off, reach) in enumerate(((60, -0.016, 0.004, 1.0), (66, -0.004, 0.010, 1.0), (66, 0.007, 0.017, 0.95))):
        f = (np.arange(count) + s.rnd.uniform(0.1, 0.9, count)) / count
        z = 0.455 + (1.072 - 0.455) * f
        p = crest(clay, z, np.full(count, x0) + s.rnd.normal(0, 0.002, count))
        long = np.interp(f, (0, 0.12, 0.45, 0.85, 1.0), (0.19, 0.285, 0.375, 0.345, 0.25)) * reach * s.rnd.uniform(0.74, 1.12, count)
        v = unit(np.stack([s.rnd.uniform(-1.05, -0.75, count), s.rnd.uniform(0.35, 0.75, count), s.rnd.uniform(-0.30, 0.06, count)], axis=1))
        own = np.stack([np.zeros(count), np.zeros(count), s.rnd.normal(-0.10, 0.12, count)], axis=1)
        line, face = fall(clay, p, v, long / 7, 7, off + s.rnd.uniform(0, 0.006, count), 0.48, own=own)
        for i in range(count):
            tilt = np.array((0, 0, s.rnd.normal(0, 0.12)))
            w = 0.043 * s.rnd.uniform(0.7, 1.3) * np.interp(np.arange(8) / 7, (0, 0.25, 0.7, 1.0), (0.85, 1.05, 1.0, 0.62))
            sky = np.interp(np.arange(8) / 7, (0, 0.2, 0.6, 1), (0.72, 0.90, 1.0, 1.0)) * (0.50, 0.80, 1.0)[layer]
            s.lay(line[i], unit(face[i] + tilt), w, int(s.rnd.integers(0, 3)) if layer < 2 else int(s.rnd.integers(2, 7)), "mane", None, sky)


def other_side(s, clay):
    """A few short locks that have fallen to the left, as they do on any horse out in the wind."""
    count = 26
    f = np.sort(s.rnd.uniform(0.02, 0.98, count))
    z = 0.47 + (1.06 - 0.47) * f
    p = crest(clay, z, np.full(count, 0.008) + s.rnd.normal(0, 0.003, count))
    long = np.interp(f, (0, 0.2, 0.6, 1.0), (0.09, 0.13, 0.15, 0.12)) * s.rnd.uniform(0.55, 1.35, count)
    v = unit(np.stack([s.rnd.uniform(0.7, 1.05, count), s.rnd.uniform(0.35, 0.8, count), s.rnd.uniform(-0.30, 0.06, count)], axis=1))
    own = np.stack([np.zeros(count), np.zeros(count), s.rnd.normal(-0.10, 0.14, count)], axis=1)
    line, face = fall(clay, p, v, long / 6, 6, 0.005 + s.rnd.uniform(0, 0.008, count), 0.5, own=own)
    for i in range(count):
        w = 0.034 * s.rnd.uniform(0.6, 1.25) * np.interp(np.arange(7) / 6, (0, 0.25, 0.7, 1.0), (0.8, 1.0, 0.9, 0.5))
        s.lay(line[i], unit(face[i] + (0, 0, s.rnd.normal(0, 0.15))), w, int(s.rnd.integers(2, 7)), "mane", None, np.interp(np.arange(7) / 6, (0, 0.3, 1), (0.7, 0.95, 1.0)))


def forelock(s, clay):
    a_way, b_way = unit(np.subtract(head_at(1, 0), head_at(0, 0))), unit(np.subtract(head_at(0, 1), head_at(0, 0)))
    for layer, (count, off) in enumerate(((9, 0.004), (9, 0.010))):
        x = np.linspace(-0.026, 0.026, count) + s.rnd.normal(0, 0.003, count)
        a = 0.004 + 0.016 * layer + s.rnd.uniform(-0.006, 0.006, count)
        p = clay.land(np.array([head_at(q, 0.12, h) for q, h in zip(a, x)]), np.tile(-b_way, (count, 1)))
        long = s.rnd.uniform(0.15, 0.20, count) * (1 - 5 * np.abs(x))
        v = unit(np.tile(a_way * 0.5 + b_way * 0.8, (count, 1)) + np.stack([x * 6, 0 * x, 0 * x], axis=1))
        own = np.tile(a_way * 0.5, (count, 1)) + np.stack([-x * 5 + s.rnd.normal(0, 0.12, count), 0 * x, 0 * x], axis=1)
        line, face = fall(clay, p, v, long / 6, 6, off + s.rnd.uniform(0, 0.005, count), 0.45, own=own)
        for i in range(count):
            w = 0.034 * np.interp(np.arange(7) / 6, (0, 0.3, 0.7, 1.0), (0.8, 1.05, 0.95, 0.55))
            s.lay(line[i], unit(face[i] + (s.rnd.normal(0, 0.25), 0, 0)), w, int(s.rnd.integers(1, 7)), "forelock", "Head", np.interp(np.arange(7) / 6, (0, 0.3, 1), (0.6, 0.95, 1.0)) * (0.65, 1.0)[layer])


# The tail: its middle (u, h), and half its width across and fore and aft, from the dock's root to the tip.
TAIL = np.array([(-0.735, 1.512, 0.034, 0.030), (-0.795, 1.500, 0.038, 0.032), (-0.850, 1.440, 0.046, 0.036), (-0.884, 1.330, 0.058, 0.042), (-0.898, 1.180, 0.074, 0.050),
                 (-0.902, 1.00, 0.084, 0.056), (-0.902, 0.82, 0.082, 0.056), (-0.898, 0.65, 0.068, 0.048), (-0.892, 0.50, 0.042, 0.034), (-0.888, 0.40, 0.020, 0.018)])
TAIL_BONES = (0.0, 0.142, 0.372, 0.622, 0.872)  # m down its middle: where each of the five begins


def tail(s, clay):
    line = spline(TAIL, 8)
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line[:, :2], axis=0), axis=1))])
    way = unit(np.gradient(line[:, :2], axis=0))
    on = lambda d, k: np.interp(d, far, line[:, k])
    for layer, (count, share) in enumerate(((22, 0.45), (30, 0.78), (34, 1.0))):
        for i in range(count):
            # Round the dock: over its back and its sides, and under it further down.
            g = (i + s.rnd.uniform(0.2, 0.8)) / count * math.tau
            root = abs(s.rnd.uniform(0.0, 1.0)) ** 0.8 * 0.36 * (0.45 + 0.55 * (0.5 - 0.5 * math.cos(g))) if layer else s.rnd.uniform(0.08, 0.36)
            end = far[-1] * (1.0 - 0.36 * s.rnd.random() ** 1.6) - 0.04 * (2 - layer) * s.rnd.random()  # one after the other: it runs to a point
            d = root + (end - root) * (np.arange(11) / 10) ** 0.92
            c = np.stack([0 * d, on(d, 1), on(d, 0) - 0.04], axis=1)
            w2 = np.stack([np.interp(d, far, way[:, k]) for k in (0, 1)], axis=1)
            back = unit(np.stack([0 * d, -w2[:, 0], w2[:, 1]], axis=1))  # out of the tail's outer side
            back = np.where((back[:, 2:] > 0), -back, back)
            f = np.arange(11) / 10
            r = share * np.interp(f, (0, 0.12, 1), (0.8, 1.0, 1.0)) * (1 + 0.10 * np.sin(f * 5 + g * 3))
            gg = g + 0.35 * np.sin(f * 3.0 + 5 * s.rnd.random()) * f
            across, deep = np.sin(gg) * on(d, 2) * r, -np.cos(gg) * on(d, 3) * r
            p = c + np.array((1.0, 0, 0)) * across[:, None] - back * deep[:, None]
            out = unit(np.array((1.0, 0, 0)) * (np.sin(gg) / np.maximum(on(d, 2), 0.02))[:, None] - back * (-np.cos(gg) / np.maximum(on(d, 3), 0.02))[:, None])
            wide = 0.050 * s.rnd.uniform(0.85, 1.2) * np.interp(f, (0, 0.15, 0.6, 1.0), (0.55, 0.95, 0.95, 0.34))
            bones = []
            for q in d:
                k = np.interp(q, TAIL_BONES, range(5))
                a, t = int(min(3, k)), float(np.clip((k - min(3, int(k)) - 0.55) / 0.45, 0, 1))
                bones.append(((f"Tail{a + 1}", 1 - t), (f"Tail{a + 2}", t)))
            s.lay(p, out, wide, 8 + int(s.rnd.integers(0, 6)), "tail", bones, np.interp(f, (0, 0.2, 1), (0.7, 0.95, 1.0)) * (0.35, 0.70, 1.0)[layer], free=1.3)


def tufts(s, clay):
    """Behind each fetlock: the left ones, which tools/horse_fine.py mirrors."""
    for x0, u0, bones in ((FORE_X, 0.470, "FFet"), (HIND_X, -0.788, "HFet")):
        for i in range(11):
            g = math.radians(np.linspace(-68, 68, 11)[i] + s.rnd.normal(0, 4))
            h = 0.196 - 0.030 * s.rnd.random() - 0.014 * abs(math.sin(g))
            c = np.array(at(u0 + 0.045, h, x0))
            d = np.array((math.sin(g), 0, -math.cos(g)))
            p = clay.land((c + d * 0.10)[None], -d[None])
            long = 0.060 * math.cos(g * 0.8) * s.rnd.uniform(0.85, 1.15)
            line, face = fall(clay, p, unit(d[None] * 0.7 + DOWN * 0.6), np.array([long / 4]), 4, np.array([0.006]), 0.45, pull=0.1)
            w = 0.026 * np.interp(np.arange(5) / 4, (0, 0.4, 1), (0.8, 1.0, 0.5))
            s.lay(line[0], unit(face[0] + d * 0.5), w, int(s.rnd.integers(1, 5)), "tuft", bones + "L", np.interp(np.arange(5) / 4, (0, 1), (0.6, 1.0)), free=1.0, arch=0.002)


def small(s, clay):
    """Lashes, the hair in the ears, whiskers: the left side; mirrored as the tufts are."""
    c, out, long, up = eye_axes()
    up = -up if up[1] < 0 else up
    R = 0.0265 * 1.04 + 0.0035
    q = np.linspace(-0.86, 0.80, 9)
    lid = np.maximum(0, 1 - np.abs(q) ** 2.2)
    edge = np.stack([c + long * (0.001 + a * 0.0272) + up * (0.0165 * l ** 0.8) for a, l in zip(q, lid)])
    k = edge - c
    edge = edge + out * np.sqrt(np.maximum(R * R - (k ** 2).sum(axis=1), 1e-6))[:, None]
    # The strip runs along the lid; its strands across it, so it is laid row by row the other way about.
    for part in (0, 1):
        idx = np.arange(5) + 4 * part
        for j in range(4):
            a = edge[idx[j]] * 0.5 + edge[idx[j + 1]] * 0.5
            along = edge[idx[j + 1]] - edge[idx[j]]
            w = np.linalg.norm(along) * 2.0
            d = unit(out * 0.95 + up * 0.10 + long * (0.30 * q[idx[j]] + 0.10) + DOWN * 0.25)
            n = unit(np.cross(d, along))
            n = n if n @ up > 0 else -n
            L = 0.021 * (0.75 + 0.45 * float(step(-0.9, 0.3, q[idx[j]])))
            line = np.stack([a + d * L * f + DOWN * 0.004 * math.sin(f * 1.6) + up * 0.0045 * f * f for f in (0, 0.33, 0.67, 1.0)])
            s.lay(line, np.tile(n, (4, 1)), np.full(4, w), 14 + j % 2, "lash", "LidL", 1.0, free=3.0, arch=0.0)
    root = np.array(head_at(0.020, -0.046, 0.046))
    e_up = unit((0.24, 1.0, 0.10))
    look = np.array((0.55, 0.0, 1.0))
    look = unit(look - e_up * (look @ e_up))
    across = np.cross(e_up, look)
    for i in range(16):  # fine and thin: a few hairs each, the skin of the ear between them
        a, b = s.rnd.uniform(-1, 1), s.rnd.uniform(0.026, 0.098)
        p = root + e_up * b + look * 0.003 + across * a * 0.016
        d = unit(look * 0.75 + e_up * 0.75 + across * a * 0.35)
        L = s.rnd.uniform(0.022, 0.036)
        line = np.stack([p + d * L * f + e_up * 0.006 * f * f for f in (0, 0.35, 0.7, 1.0)])
        s.lay(line, np.tile(unit(across * (1 if a < 0 else -1) + look * 0.3), (4, 1)), np.interp((0, 0.35, 0.7, 1), (0, 0.5, 1), (0.013, 0.015, 0.012)), 14 + int(s.rnd.integers(0, 2)), "tuft", "EarL", (0.55, 0.8, 1, 1), free=3.0, arch=0.001)
    for a, b, x in ((0.560, -0.155, 0.020), (0.545, -0.160, 0.012), (0.585, -0.140, 0.022), (0.520, -0.150, 0.030), (0.600, -0.095, 0.034), (0.575, -0.105, 0.044)):
        p = np.array(head_at(a, b - 0.05, x))
        p = clay.land(p[None], unit(np.subtract(head_at(a, b + 0.05, x), p))[None])[0]
        n = clay.slope(p[None], 0.006)[0]
        d = unit(n + DOWN * 0.25)
        line = np.stack([p + d * 0.045 * f + DOWN * 0.008 * f * f for f in (0, 0.33, 0.67, 1.0)])
        s.lay(line, np.tile(unit(np.cross(d, (1, 0, 0.3))), (4, 1)), np.full(4, 0.022), 14 + s.rnd.integers(0, 2), "lash", "Head", 1.0, free=3.0, arch=0.0)


def hair(clay):
    """(what is not mirrored: mane, forelock, tail), (the left side's small ones)."""
    one, two = Strips(7), Strips(11)
    mane(one, clay)
    other_side(one, clay)
    forelock(one, clay)
    tail(one, clay)
    tufts(two, clay)
    small(two, clay)
    return one.done(), two.done()
