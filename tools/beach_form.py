"""What the beach crew wears and carries, as shapes (tools/crowd_beach.py puts them on). Runs in Blender.

Swimwear is no garment laid over a body here: it is the body's own surface from its edge on (`split`), ironed flat first
(`ironed`), in the cloth's colour, with a rolled edge along it (`rolled`). So there is nothing under it, in the file or out of it.
Clothes that hang free (shorts, a robe) have nothing under them either: what they cover is left out.
"""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))


def outside(P, line):
    """How far points of a plane lie outside a closed line, in metres; below 0: inside it."""
    a = np.asarray(line, float)
    b = np.roll(a, -1, 0)
    e = b - a
    d = P[:, None] - a[None]
    t = np.clip((d * e).sum(-1) / np.maximum(1e-12, (e * e).sum(-1)), 0, 1)
    far = np.linalg.norm(d - t[..., None] * e, axis=-1).min(1)
    inside = np.zeros(len(P), bool)
    for (x0, y0), (x1, y1) in zip(a, b):
        if y0 != y1:
            inside ^= ((y0 > P[:, 1]) != (y1 > P[:, 1])) & (P[:, 0] < (x1 - x0) * (P[:, 1] - y0) / (y1 - y0) + x0)
    return np.where(inside, -far, far)


def both_sides(half):
    """A line down one side of the body (x from 0 on, from the bottom to the top), closed by its mirror."""
    half = list(half)
    return half + [(-x, z) for x, z in half[::-1] if x > 0]


class Skin:
    """A surface: points with their bones' weights, faces with their corners' places in the picture, and marks on each face."""

    def __init__(self, co, w, faces, uv, marks=None):
        self.co, self.w, self.faces, self.uv = np.array(co, float), list(w), [list(f) for f in faces], [list(u) for u in uv]
        self.marks = marks or {}

    def of(self, which, **marks):
        """Some of its faces."""
        which = list(which)
        return Skin(self.co, self.w, [self.faces[i] for i in which], [self.uv[i] for i in which], {k: [v[i] for i in which] for k, v in self.marks.items()} | marks)

    def weight(self, *bones):
        return np.array([sum(w.get(b, 0.0) for b in bones) for w in self.w])

    def normals(self):
        """Every point's way out."""
        n = np.zeros_like(self.co)
        for f in self.faces:
            p = self.co[f]
            q = np.cross(p - p[0], np.roll(p, -1, 0) - p[0]).sum(0)
            n[f] += q
        return unit(n)

    def middle(self):
        """Every face's middle."""
        return np.array([self.co[f].mean(0) for f in self.faces]) if self.faces else np.zeros((0, 3))

    def tree(self):
        return BVHTree.FromPolygons([tuple(p) for p in self.co], self.faces)

    def rim(self):
        """The points along its open edges."""
        return {i for (a, b), of in self.edges().items() if len(of) == 1 for i in (a, b)}

    def edges(self):
        """Every edge, its points in order of their numbers, with the faces on it."""
        out = {}
        for n, f in enumerate(self.faces):
            for a, b in zip(f, f[1:] + f[:1]):
                out.setdefault((min(a, b), max(a, b)), []).append(n)
        return out


def ironed(s, how, rounds, full=False):
    """The surface made even: each point drawn to the middle of its neighbours, as much as `how` says (0 to 1). `full`: it keeps its
    size, every second round pushes back."""
    a = np.array(list(s.edges()))
    i, j = np.concatenate([a[:, 0], a[:, 1]]), np.concatenate([a[:, 1], a[:, 0]])
    many = np.maximum(1, np.bincount(i, minlength=len(s.co)))[:, None]
    co, k = s.co.copy(), 0.6 * np.asarray(how, float)[:, None]
    for n in range(rounds):
        mean = np.stack([np.bincount(i, co[j, c], len(co)) for c in range(3)], 1) / many
        co += k * (-1.04 if full and n % 2 else 1) * (mean - co)
    s.co = co


def roughly(s, *fields):
    """A surface without the faces that lie well outside a cut to come (each field below 0 is in): the triangles go to what stays."""
    out = np.max([f(s) for f in fields], 0)
    return packed(s.of(n for n, f in enumerate(s.faces) if out[f].min() < 0.02))


def evened(s, v, rounds):
    """A number for every point, drawn to the mean of its neighbours': an edge cut along it runs smoothly."""
    a = np.array(list(s.edges()))
    i, j = np.concatenate([a[:, 0], a[:, 1]]), np.concatenate([a[:, 1], a[:, 0]])
    many = np.maximum(1, np.bincount(i, minlength=len(s.co)))
    for _ in range(rounds):
        v = 0.4 * v + 0.6 * np.bincount(i, v[j], len(s.co)) / many
    return v


def levelled(s, which, how, r):
    """A front (`which` of the points) as one smooth swell, with nothing on it finer than `r` metres: each point's depth becomes the
    mean of what lies around it, as much as `how` says (0 to 1)."""
    i = np.flatnonzero(which)
    P = s.co[i]
    near = np.exp(-((P[:, None, [0, 2]] - P[None, :, [0, 2]]) ** 2).sum(-1) / (2 * r * r))
    near = near / near.sum(1)[None]  # where points lie close together each counts for less
    s.co[i, 1] += ((near * P[None, :, 1]).sum(1) / near.sum(1) - P[:, 1]) * how[i]


def traced(s, near):
    """The points (by number) of the open edge that comes nearest to a place, one after the other all the way round, from its lowest."""
    beside = {}
    for (a, b), of in s.edges().items():
        if len(of) == 1:
            beside.setdefault(a, []).append(b)
            beside.setdefault(b, []).append(a)
    out = [min(beside, key=lambda i: np.linalg.norm(s.co[i] - near))]
    seen = {out[0]}
    while True:
        go = [i for i in beside[out[-1]] if i not in seen]
        if not go:
            break
        out.append(go[0])
        seen.add(go[0])
    low = min(range(len(out)), key=lambda n: s.co[out[n]][2])
    return out[low:] + out[:low]


def spaced(P, many, closed=False):
    """A line's points anew, evenly far apart."""
    P = np.asarray(P, float)
    P = np.concatenate([P, P[:1]]) if closed else P
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    t = np.linspace(0, run[-1], many)
    return np.stack([np.interp(t, run, P[:, c]) for c in range(3)], 1)


def split(s, field, mark, near=0.24):
    """The surface cut along where `field` (a number for every point, metres) is 0. The faces get a mark: True where it is below 0.
    Points of the cut are shared by both sides, so nothing gapes there. One that lies closer to it than `near` of an edge is moved
    onto it instead, or the cut would leave slivers."""
    val = np.asarray(field, float).copy()
    co, w, new = [p for p in s.co], [dict(x) for x in s.w], {}
    at, where = {}, {}  # each point's places in the picture; each edge's, by a face it is in
    for f, u in zip(s.faces, s.uv):
        for k, i in enumerate(f):
            j = (k + 1) % len(f)
            at.setdefault(i, set()).add((round(u[k][0], 5), round(u[k][1], 5)))
            where[i, f[j]], where[f[j], i] = (u[k], u[j]), (u[j], u[k])
    best = {}
    for i, j in s.edges():
        if val[i] * val[j] < 0:
            t, long = val[i] / (val[i] - val[j]), np.linalg.norm(s.co[i] - s.co[j])
            for a, b, q in ((i, j, t), (j, i, 1 - t)):
                if q < near and len(at[a]) == 1 and q * long < best.get(a, (9,))[0]:
                    best[a] = q * long, b, q
    onto = {}
    for i, (_, j, q) in best.items():
        a, b = where[i, j]
        co[i] = s.co[i] + (s.co[j] - s.co[i]) * q
        w[i] = {b_: s.w[i].get(b_, 0) * (1 - q) + s.w[j].get(b_, 0) * q for b_ in sorted({*s.w[i], *s.w[j]})}
        onto[i] = tuple(x + (y - x) * q for x, y in zip(a, b))
        val[i] = 0.0
    s = Skin(s.co, s.w, s.faces, [[onto.get(i, c) for i, c in zip(f, u)] for f, u in zip(s.faces, s.uv)], s.marks)
    val = np.where(np.abs(val) < 1e-7, 0.0, val).tolist()
    faces, uv, marks, side = [], [], {k: [] for k in s.marks}, []

    def put(f, u, n, inside):
        faces.append(f)
        uv.append(u)
        side.append(inside)
        for k in marks:
            marks[k].append(s.marks[k][n])

    for n, (f, u) in enumerate(zip(s.faces, s.uv)):
        v = [val[i] for i in f]
        if max(v) <= 0 or min(v) >= 0:
            put(f, u, n, max(v) <= 0)
            continue
        two = ([], []), ([], [])  # below 0, above
        for k, i in enumerate(f):
            m = (k + 1) % len(f)
            j = f[m]
            for (g, gu), mine in zip(two, (val[i] <= 0, val[i] >= 0)):
                if mine:
                    g.append(i)
                    gu.append(u[k])
            if val[i] * val[j] < 0:
                t = val[i] / (val[i] - val[j])
                key = (min(i, j), max(i, j))
                if key not in new:
                    new[key] = len(co)
                    co.append(co[i] + (co[j] - co[i]) * t)
                    w.append({b: w[i].get(b, 0) * (1 - t) + w[j].get(b, 0) * t for b in sorted({*w[i], *w[j]})})
                    val.append(0.0)
                for g, gu in two:
                    g.append(new[key])
                    gu.append(tuple(a + (b - a) * t for a, b in zip(u[k], u[m])))
        for (g, gu), inside in zip(two, (True, False)):
            if len(g) > 2:
                put(g, gu, n, inside)
    out = Skin(co, w, faces, uv, marks)
    out.marks[mark] = side
    return out


def rolled(s, inside=None, wide=0.009, high=0.0028, rows=3, where=None):
    """A rolled edge along the rim of some of its faces (`inside`: True or False for each; all, if left out), lying on them.
    `where`: which of its points may have one. Points, weights, faces."""
    inside = [True] * len(s.faces) if inside is None else inside
    nor, at = s.normals(), {}
    rim = []
    for (a, b), of in s.edges().items():
        mine = [n for n in of if inside[n]]
        if len(mine) == 1 and (where is None or where[a] and where[b]):
            rim.append((a, b))
            way = s.co[s.faces[mine[0]]].mean(0) - (s.co[a] + s.co[b]) / 2
            along = unit(s.co[b] - s.co[a])
            way = way - along * (way @ along)
            for i in (a, b):
                at.setdefault(i, []).append(unit(way))
    ids = {i: k for k, i in enumerate(at)}
    co, w = [], []
    line = ((wide, 0.0004), (wide * 0.45, high), (-0.0005, high * 0.85), (-0.0022, -0.002)) if rows == 3 else ((wide, 0.0003), (wide * 0.3, high), (-0.002, -0.002))
    for i, ways in at.items():
        t = np.sum(ways, 0)
        t = unit(t - nor[i] * (t @ nor[i]))
        for a, b in line:
            co.append(s.co[i] + t * a + nor[i] * b)
            w.append(s.w[i])
    m, faces = len(line), []
    # Where the cloth bulges between its points, or rises towards its middle, the edge lies on that.
    tree, lift = s.tree(), np.zeros(len(co))
    for a, b in rim:
        p, q = ids[a] * m, ids[b] * m
        n = unit(nor[a] + nor[b])
        for r in range(m - 1):
            for t in (0.0, 0.25, 0.5, 0.75, 1.0):
                for u in (0.0, 0.5):
                    o = [co[x + r] * (1 - u) + co[x + r + 1] * u for x in (p, q)]
                    hit = tree.ray_cast(Vector(o[0] * (1 - t) + o[1] * t + n * 0.007), Vector(-n), 0.007)
                    if hit[0] is not None:
                        for x in (p, q):
                            lift[x + r] = max(lift[x + r], 0.0076 - hit[3])
    co = [c + nor[i] * up for (i, c), up in zip(((i, co[ids[i] * m + r]) for i in at for r in range(m)), lift)]
    for a, b in rim:
        p, q = ids[a] * m, ids[b] * m
        for r in range(m - 1):
            f = [p + r, q + r, q + r + 1, p + r + 1]
            c = [co[i] for i in f]
            if np.cross(c[1] - c[0], c[2] - c[0]) @ (nor[a] + nor[b]) < 0:
                f = f[::-1]
            faces.append(f)
    return co, w, faces


def outward(co, faces, middle):
    """The faces turned so that they look away from a middle (a point, or for each face its own)."""
    out = []
    co = np.asarray(co, float)
    for n, f in enumerate(faces):
        p = co[f]
        m = middle(p.mean(0)) if callable(middle) else np.asarray(middle, float)
        out.append(f if np.cross(p[1] - p[0], p[2] - p[0]) @ (p.mean(0) - m) >= 0 else f[::-1])
    return out


def grid(rows, across, loop):
    """Faces between `rows` rows of `across` points."""
    out = []
    for r in range(rows - 1):
        for c in range(across if loop else across - 1):
            d = (c + 1) % across
            out.append([r * across + c, r * across + d, (r + 1) * across + d, (r + 1) * across + c])
    return out


def tube(pts, radius, seg=8, closed=False, squash=1.0, ends=True):
    """A round tube along a line; `radius` one for all or one for each point."""
    pts = np.asarray(pts, float)
    n, co = len(pts), []
    u = None
    for i, p in enumerate(pts):
        a, b = pts[(i - 1) % n] if closed or i else p, pts[(i + 1) % n] if closed or i < n - 1 else p
        t = unit(b - a)
        if u is None:
            u = np.cross(t, (0, 0, 1.0))
            u = unit(u) if np.linalg.norm(u) > 1e-3 else np.array([1.0, 0, 0])
        u = unit(u - t * (u @ t))  # carried along, so that it doesn't twist
        v = np.cross(u, t)
        r = radius[i] if hasattr(radius, "__len__") else radius
        co += [p + (u * math.cos(k * 2 * math.pi / seg) * squash + v * math.sin(k * 2 * math.pi / seg)) * r for k in range(seg)]
    faces = grid(n + (1 if closed else 0), seg, True)
    if closed:
        faces = [[i % (n * seg) for i in f] for f in faces]
    elif ends:
        faces += [list(range(seg)), [(n - 1) * seg + k for k in range(seg)][::-1]]
    mid = lambda p: pts[np.linalg.norm(pts - p, axis=1).argmin()]
    return co, outward(co, faces, mid)


# ---- On a head.
class Head:
    """A head without its ears: how far out it is in any direction from its middle."""

    def __init__(self, s, eyes, where):
        """`s`: the body; `eyes`: the points of its eyes; `where`: for each face its corners' places in MakeHuman's picture."""
        of, own = s.weight("Head"), s.weight("Head", "Neck")
        self.eye = np.array([abs(eyes[:, 0]).mean(), eyes[:, 1].min(), eyes[:, 2].mean()])
        head = [n for n, f in enumerate(s.faces) if min(of[i] for i in f) > 0.6]
        co = s.co[[i for n in head for i in s.faces[n]]]
        self.front, self.back, self.top = co[:, 1].min(), co[:, 1].max(), co[:, 2].max()
        self.c = np.array([0.0, (self.front + self.back) / 2 + 0.012, self.eye[2] + 0.028])
        self.ear = [n for n in head if self.is_ear(where[n])]
        ears = set(self.ear)
        self.whole = BVHTree.FromPolygons([tuple(p) for p in s.co], s.faces)
        self.bald = BVHTree.FromPolygons([tuple(p) for p in s.co], [f for n, f in enumerate(s.faces) if n not in ears and min(own[i] for i in f) > 0.5])
        e = s.co[[i for n in self.ear for i in s.faces[n]]]
        self.ear_low, self.ear_top, self.ear_y = e[:, 2].min(), e[:, 2].max(), e[:, 1].mean()
        self.wide = s.co[[i for n in head for i in s.faces[n]], 0].max()

    @staticmethod
    def is_ear(uv):
        """MakeHuman's own picture has the ears apart from the face: round these two places."""
        u, v = np.mean(uv, 0)
        return 0.82 < u < 0.872 and 0.13 < abs(v - 0.4832) < 0.169

    def reach(self, ways, off=0.0, tree=None, far=0.4):
        """How far out the head is in these directions, and `off` more; a hole (an ear) is bridged by what lies beside it."""
        shape = ways.shape[:-1]
        out = np.full(shape, np.nan)
        for k in np.ndindex(shape):
            d = Vector(ways[k])
            hit = (tree or self.bald).ray_cast(Vector(self.c) + d * far, -d, far)
            if hit[0] is not None:
                out[k] = far - hit[3]
        while np.isnan(out).any():
            a = np.pad(out, ((1, 1), (0, 0)), "edge")
            near = np.stack([np.roll(out, 1, 1), np.roll(out, -1, 1), a[:-2], a[2:]])
            if np.isnan(near).all():
                raise ValueError("no head there")
            with np.errstate(invalid="ignore"):
                many = (~np.isnan(near)).sum(0)
                mean = np.nansum(near, 0) / np.maximum(1, many)
            out = np.where(np.isnan(out) & (many > 0), mean, out)
        return out + off

    def ways(self, low, across, rows, top=0.5 * math.pi):
        """Directions: `rows` from a rim up to the crown, `across` round it from the back. `low`: how high the rim is by the way
        round (0 at the front, pi at the back), as an angle."""
        a = np.arange(across) * 2 * math.pi / across + math.pi  # from the back, round by its left
        b = np.array([low(abs((x + math.pi) % (2 * math.pi) - math.pi)) for x in a])
        t = np.linspace(0, 1, rows)[:, None]
        up = b[None] + (top - b[None]) * t
        return np.stack([np.cos(up) * np.sin(a), -np.cos(up) * np.cos(a), np.sin(up)], -1), a

    def rise(self, z, y):
        """The angle at which a point of the head's outside at a height and a depth lies from its middle."""
        return math.atan2(z - self.c[2], abs(y - self.c[1]) + 1e-6)


def cap(h, across=26, rows=9, thick=0.0045, crown=False):
    """A bathing cap: from the middle of the brow over the ears to the nape; or only the crown of a hood, above the ears. Points,
    faces, and the way to ask how far (an angle from the head's middle) a point of the head lies above its rim."""
    ear = max(0.02, h.wide)
    brow, side, nape = h.rise(h.eye[2] + 0.044, h.front), math.atan2(h.ear_low - 0.015 - h.c[2], ear), h.rise(h.ear_low - 0.02, h.back)
    if crown:
        brow, side, nape = h.rise(h.eye[2] + 0.076, h.front), math.atan2(h.ear_top + 0.012 - h.c[2], ear), h.rise(h.ear_top - 0.012, h.back)

    def low(a):  # 0 at the front to pi
        if crown:
            return np.interp(a, (0, 0.6, 1.4, 2.0, math.pi), (brow, brow - 0.03, side, side - 0.02, nape))
        turn = [math.pi - np.abs(math.pi - np.abs(a + d)) for d in (-0.3, -0.15, 0, 0.15, 0.3)]  # no corner in it
        return np.mean([np.interp(q, (0, 0.55, 1.1, 1.4, 1.95, 2.4, math.pi), (brow, brow - 0.02, side + 0.13, side - 0.03, side - 0.04, side - 0.04, nape)) for q in turn], 0)

    ways, a = h.ways(low, across, rows)
    r = h.reach(ways, thick)
    if not crown:
        lies = np.exp(-(((np.abs((a + math.pi) % (2 * math.pi) - math.pi) - 1.72) / 0.34) ** 2))[None] * np.exp(-(((np.linspace(0, 1, rows)[:, None] - 0.16) / 0.2) ** 2))
        r = r + 0.0085 * lies  # the ears, flat under it
    for _ in range(2):
        p = np.pad(r, ((1, 1), (0, 0)), "edge")
        r = np.maximum(r, 0.5 * r + 0.125 * (np.roll(r, 1, 1) + np.roll(r, -1, 1) + p[:-2] + p[2:]))
    r[-1] = r[-1].mean()
    co = h.c + ways * r[..., None]
    rim = h.c + ways[0] * (r[0] - thick - 0.002)[:, None]
    all_ = np.concatenate([rim[None], co[:1] + 0.0, co[1:-1]]).reshape(-1, 3)
    many = len(all_)
    all_ = np.concatenate([all_, co[-1, :1]])
    faces = grid(rows, across, True) + [[(rows - 1) * across + c, (rows - 1) * across + (c + 1) % across, many] for c in range(across)]

    def over(p):
        d = np.asarray(p, float) - h.c
        return math.atan2(d[2], math.hypot(d[0], d[1])) - low(abs(math.atan2(d[0], -d[1])))

    return all_, outward(all_, faces, h.c), over


def hull(h, P, across=16, rows=6):
    """One smooth piece over all the strands of a head's hair (their points): from its lower edge up to the crown."""
    d = P - h.c
    r = np.linalg.norm(d, axis=1)
    round_, up = np.arctan2(d[:, 0], -d[:, 1]), np.arcsin(np.clip(d[:, 2] / r, -1, 1))
    a = np.arange(across) * 2 * math.pi / across
    away = np.abs((round_[None] - a[:, None] + math.pi) % (2 * math.pi) - math.pi)
    low = np.array([np.quantile(up[away[i] < 1.2 * math.pi / across], 0.04) if (away[i] < 1.2 * math.pi / across).any() else 0.9 for i in range(across)])
    t = np.linspace(0, 1, rows)[:, None]
    b = low[None] + (0.5 * math.pi - low[None]) * t
    ways = np.stack([np.cos(b) * np.sin(a), -np.cos(b) * np.cos(a), np.sin(b)], -1)
    near = (ways @ unit(d).T) > math.cos(0.3)
    head = h.reach(ways, 0.004)
    far = np.array([[max(head[i, j], np.quantile(r[near[i, j]], 0.9) if near[i, j].any() else 0) for j in range(across)] for i in range(rows)])
    p = np.pad(far, ((1, 1), (0, 0)), "edge")
    far = 0.5 * far + 0.125 * (np.roll(far, 1, 1) + np.roll(far, -1, 1) + p[:-2] + p[2:])
    far[-1] = far[-1].mean()
    co = (h.c + ways * far[..., None])[:-1].reshape(-1, 3)
    rim = h.c + ways[0] * np.minimum(far[0] - 0.012, head[0] + 0.004)[:, None]
    co = np.concatenate([rim, co, [h.c + np.array([0, 0, far[-1, 0]])]])
    n = len(co) - 1
    faces = grid(rows, across, True) + [[n - across + i, n - across + (i + 1) % across, n] for i in range(across)]
    return co, outward(co, faces, h.c)


def beyond(c, tree, P):
    """How far each point lies outside a shell round `c`, in metres: below 0 inside it, -1 where the shell isn't."""
    out = []
    for p in P:
        d = np.asarray(p, float) - c
        far = np.linalg.norm(d)
        hit = tree.ray_cast(Vector(c), Vector(d / far), 1.0)
        out.append(far - hit[3] if hit[0] is not None else -1.0)
    return np.array(out)


def lens(h, side, wide=0.0275, tall=0.0185, deep=0.012, across=12, face=None):
    """One glass of a pair of swimming goggles over an eye: its cup, and the glass. Points and the faces of both."""
    x, z = h.eye[0] * side + 0.002 * side, h.eye[2] + 0.001
    a = np.arange(across) * 2 * math.pi / across
    ring = np.stack([x + wide * np.cos(a) * (1 - 0.06 * np.sin(a)), z + tall * np.sin(a) - 0.0015 * side * np.cos(a)], 1)
    skin = []
    for px, pz in ring:
        hit = h.whole.ray_cast(Vector((px, h.front - 0.1, pz)), Vector((0, 1, 0)), 0.3)
        skin.append(hit[0].y if hit[0] is not None else h.eye[1])
    skin = np.array(skin)
    skin = 0.5 * skin + 0.25 * (np.roll(skin, 1) + np.roll(skin, -1))
    lean = np.polyfit(ring[:, 0], skin, 1)  # the glass goes back with the face
    front = np.minimum(np.polyval(lean, ring[:, 0]).min() * 0.35 + np.polyval(lean, ring[:, 0]) * 0.65, skin) - deep * 0.55
    mid = np.array([x, z])
    rows = [np.column_stack([ring[:, 0], skin + 0.001, ring[:, 1]]), np.column_stack([ring[:, 0], front, ring[:, 1]]),
            np.column_stack([mid[0] + (ring[:, 0] - mid[0]) * 0.84, front - 0.0016, mid[1] + (ring[:, 1] - mid[1]) * 0.82])]
    co = np.concatenate(rows + [[(mid[0], rows[2][:, 1].mean() - 0.0035, mid[1])]])
    cup = grid(3, across, True)
    glass = [[2 * across + c, 2 * across + (c + 1) % across, 3 * across] for c in range(across)]
    inner = np.array([mid[0], skin.mean() + 0.02, mid[1]])
    return co, outward(co, cup, inner), outward(co, glass, inner)


def strap(points, ways, wide, thick=0.0018):
    """A flat band along a line that lies on something: `ways` out of it at each point. Points, faces."""
    P, N = np.asarray(points, float), unit(ways)
    along = unit(np.gradient(P, axis=0))
    side = unit(np.cross(along, N))
    co = np.concatenate([P + side * wide / 2 - N * 0.001, P + side * wide / 2 + N * thick, P - side * wide / 2 + N * thick, P - side * wide / 2 - N * 0.001])
    n = len(P)
    faces = [[r * n + i, r * n + i + 1, (r + 1) * n + i + 1, (r + 1) * n + i] for r in range(3) for i in range(n - 1)]
    out = []
    for f in faces:
        p = co[f]
        i = min(j % n for j in f)
        q = np.cross(p[1] - p[0], p[2] - p[0]) @ (N[i] * 0.3 + unit(p.mean(0) - (P[i] + P[i + 1]) / 2 + N[i] * 0.0005))
        out.append(f if q >= 0 else f[::-1])
    return co, out


def laid_on(points, ways, tree, wide, off=0.002, reach=0.09):
    """A band's line and ways so that it lies on a surface with its whole width: turned as the surface lies there, and lifted where a
    part of it would go in. Pulled straight over a hollow it stays as it is."""
    P, N = np.array(points, float), unit(ways)

    def meets(o, n):
        hit = tree.ray_cast(Vector(o + n * reach), Vector(-n), 2 * reach)
        return hit if hit[0] is not None else None
    M = []
    for p, n in zip(P, N):
        hit = meets(p, n)
        m = np.array(hit[1][:]) if hit else n
        M.append(unit((m if m @ n > 0 else -m) + n * 0.4))
    M = np.array(M)
    for _ in range(3):
        M[1:-1] = unit(M[:-2] + 2 * M[1:-1] + M[2:])
    side = unit(np.cross(unit(np.gradient(P, axis=0)), M))
    N = unit(np.cross(side, unit(np.gradient(P, axis=0))))
    up = np.zeros(len(P))
    for q in np.linspace(-0.5, 0.5, 7):
        for i, (p, n, s) in enumerate(zip(P, N, side)):
            hit = meets(p + s * wide * q, n)
            up[i] = max(up[i], reach - hit[3] if hit else 0)
    p = np.pad(up, 1, mode="edge")
    up = np.maximum(up, 0.5 * up + 0.25 * (p[:-2] + p[2:]))
    for t in (0.5, 0.25, 0.75):  # and nowhere between two of its points
        for i in range(len(P) - 1):
            o, n, s = (a[i] * (1 - t) + a[i + 1] * t for a in (P + N * up[:, None], N, side))
            hits = [meets(o + s * wide * q, unit(n)) for q in (-0.5, -0.25, 0.0, 0.25, 0.5)]
            up[i:i + 2] += max([0.0] + [reach - h[3] for h in hits if h])
    return P + N * (up + off)[:, None], N


def round_the_head(h, trees, z, from_, to, many, off=0.001):
    """Points on a head (and what is on it) from one way round to another (0 in front, by its left), at the heights `z` gives. Also
    their ways out."""
    P, N = [], []
    for t in np.linspace(0, 1, many):
        a = from_ + (to - from_) * t
        way = np.array([math.sin(a), -math.cos(a), 0.0])
        c = np.array([0.0, h.c[1], z(t)])
        far = 0.0
        for tree in trees:
            hit = tree.ray_cast(Vector(c + way * 0.4), Vector(-way), 0.4)
            if hit[0] is not None:
                far = max(far, 0.4 - hit[3])
        P.append(c + way * (far + off))
        N.append(way)
    P = np.array(P)
    for _ in range(2):  # pulled straight over hollows
        P[1:-1] = np.where(np.linalg.norm((P[:-2] + P[2:]) / 2 - np.array([0, h.c[1], 0]), axis=1, keepdims=True) > np.linalg.norm(P[1:-1] - np.array([0, h.c[1], 0]), axis=1, keepdims=True), (P[:-2] + P[2:]) / 2, P[1:-1])
    return P, np.array(N)


# ---- What lies close on a body but has a shape of its own.
def shell(s, out, how, rounds, field):
    """A part of a surface, ironed (`how` much, for each point) and moved `out` (metres, one or for each point): where `field`
    (a function of the new surface) is below 0."""
    t = Skin(s.co.copy(), s.w, s.faces, s.uv)
    ironed(t, how, rounds)
    t.co = t.co + t.normals() * np.reshape(out, (-1, 1))
    t = split(t, field(t), "in")
    return t.of(n for n, i in enumerate(t.marks["in"]) if i)


def spanned(r, a, most=9.0):
    """How far a thing pulled tight round these reaches (`r` in each of the ways `a`, once round) comes in every way: their hull."""
    d = np.stack([np.cos(a), np.sin(a)], 1)
    turn = np.arange(180) * 2 * math.pi / 180
    n = np.stack([np.cos(turn), np.sin(turn)], 1)
    far = ((d * r[:, None]) @ n.T).max(0)
    k = d @ n.T
    return np.minimum(most, np.min(np.where(k > 0.05, far[None] / np.maximum(0.05, k), 9), 1))


def of_nearest(s, P, tree=None):
    """The weights of the surface nearest to each of these points."""
    tree, out = tree or s.tree(), []
    for p in P:
        at, _, n, _ = tree.find_nearest(Vector(p))
        near = [(s.w[i], 1 / (np.linalg.norm(s.co[i] - at) + 1e-4)) for i in s.faces[n]]
        of = sum(x for _, x in near)
        out.append({b: sum(w.get(b, 0) * x for w, x in near) / of for b in sorted({b for w, _ in near for b in w})})
    return out


def round_a_foot(s, T, g, top, out, many=14, fine=1, front=None, low=0.0015):
    """What a foot wears as one even tube, from the shin round the heel to the toes and shut there: a sock, a bootie. `top`: how high
    it comes; `front`: only what lies so far before the ankle, a slipper. Its places in a picture are metres round and along."""
    A, B, k = T["Foot" + g], T["Toe" + g], T["Head"][2] / 1.55
    f, up = unit((B - A) * [1, 1, 0]), np.array([0, 0, 1.0])
    u = np.cross(up, f)
    tree, foot = s.tree(), s.co[s.weight("Foot" + g) > 0.5]
    crease = np.array(tree.ray_cast(Vector(A + f * 0.3 * k + up * 0.022 * k), Vector(-f), 0.6 * k)[0][:])
    long = ((foot - crease) @ f).max()
    rings = []  # (its middle, the way that is up in it)
    if front is None:
        for z in np.linspace(top, crease[2] + 0.012 * k, (4 if top > 0.2 * k else 3) if fine else 2):
            Q = s.co[np.abs(s.co[:, 2] - z) < 0.02 * k]
            rings.append((np.array([*(Q[:, :2].min(0) + Q[:, :2].max(0)) / 2, z]), f))
        for t in np.radians((24, 48, 70) if fine else (45,)):
            v = math.cos(t) * f + math.sin(t) * up
            rings.append((crease - v * 0.045 * k, v))
    for q in ((0.06, 0.3, 0.52, 0.7, 0.84, 0.94) if fine else (0.1, 0.55, 0.88)):
        if front is not None and q * long < front:
            continue
        Q = foot[np.abs((foot - crease) @ f - q * long) < 0.012 * k]
        x = (Q @ u).min() / 2 + (Q @ u).max() / 2
        c = crease + f * q * long
        c = c + u * (x - c @ u)
        hit = tree.ray_cast(Vector((c[0], c[1], 0.3 * k)), Vector((0, 0, -1)), 0.5 * k)
        rings.append((np.array([c[0], c[1], 0.45 * hit[0].z if hit[0] is not None else 0.015]), up))
    a = np.arange(many) * 2 * math.pi / many
    co, uv, run, last = [], [], 0.0, None
    for c, v in rings:
        d = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
        r = []
        for w in d:
            hit = tree.ray_cast(Vector(c + w * 0.16 * k), Vector(-w), 0.16 * k)
            r.append(0.16 * k - hit[3] if hit[0] is not None else 0.008)
        r = spanned(np.array(r), a, 0.13 * k) + out
        co.append(c + d * r[:, None])
    n = len(rings)
    co = np.array(co)
    line = np.array([c for c, _ in rings])[:, None]
    far = np.linalg.norm(co - line, axis=2)
    even = far.copy()
    even[1:-1] = np.maximum(0.6 * far[1:-1] + 0.2 * (far[:-2] + far[2:]), far[1:-1] - 0.004)  # cloth doesn't show every toe
    co = line + (co - line) * (even / far)[..., None]
    co[..., 2] = np.maximum(low, co[..., 2])
    co = list(co)
    for P in co:
        run += 0 if last is None else np.linalg.norm(P - last, axis=1).mean()
        last = P
        uv.append(np.column_stack([np.append(a, 2 * math.pi) * np.linalg.norm(P - P.mean(0), axis=1).mean(), np.full(many + 1, run)]))
    tip = crease + f * (long + out)
    tip = tip + u * (co[-1].mean(0) @ u - tip @ u)
    tip[2] = co[-1][:, 2].mean()
    co = np.concatenate(co + [[tip]])
    faces = grid(n, many, True) + [[(n - 1) * many + i, (n - 1) * many + (i + 1) % many, n * many] for i in range(many)]
    places = [[tuple(uv[i // many][i % many if (i % many, q) != (0, 1) and (i % many, q) != (0, 2) else many]) for q, i in enumerate(f)] for f in faces[:(n - 1) * many]]
    places += [[tuple(uv[-1][i]), tuple(uv[-1][i + 1]), (uv[-1][i][0], uv[-1][i][1] + 0.02)] for i in range(many)]
    mids = np.array([c for c, _ in rings])
    turned_ = outward(co, faces, lambda p: mids[np.linalg.norm(mids - p, axis=1).argmin()])
    places = [q if t[0] == f_[0] else q[::-1] for q, t, f_ in zip(places, turned_, faces)]
    return Skin(co, of_nearest(s, co, tree), turned_, places)


def trees(*several):
    """Several surfaces as one to look for."""
    co, faces, n = [], [], 0
    for s in several:
        co += [tuple(p) for p in s.co]
        faces += [[n + i for i in f] for f in s.faces]
        n += len(s.co)
    return BVHTree.FromPolygons(co, faces)


def largest(s):
    """Only its largest piece."""
    to = list(range(len(s.co)))

    def root(i):
        while to[i] != i:
            to[i] = to[to[i]]
            i = to[i]
        return i
    for f in s.faces:
        for i in f[1:]:
            to[root(i)] = root(f[0])
    of = [root(f[0]) for f in s.faces]
    most = max(set(of), key=of.count)
    return packed(s.of(n for n, r in enumerate(of) if r == most))


def packed(s):
    """Only the points it uses."""
    ids = {}
    faces = [[ids.setdefault(i, len(ids)) for i in f] for f in s.faces]
    return Skin(s.co[list(ids)], [s.w[i] for i in ids], faces, s.uv, s.marks)


def footprint(P, grow, many):
    """The line round the points of a foot on the ground, `grow` wider: x, y, all the way round."""
    c = P[:, :2].mean(0)
    a = np.arange(many) * 2 * math.pi / many
    d = np.stack([np.cos(a), np.sin(a)], 1)
    turn = np.arange(180) * 2 * math.pi / 180
    n = np.stack([np.cos(turn), np.sin(turn)], 1)
    far = ((P[:, :2] - c) @ n.T).max(0) + grow  # how far it comes in every direction: from that its hull
    r = np.min(np.where(d @ n.T > 0.05, far[None] / np.maximum(0.05, d @ n.T), 9), 1)
    return c + d * r[:, None]


def sole(P, grow=0.006, low=0.0, high=0.014, many=16):
    """A sole under a foot: its side, its top and what one sees of it when the foot is lifted."""
    line = footprint(P, grow, many)
    c = line.mean(0)
    co = [(x, y, low) for x, y in line] + [(x, y, high) for x, y in line] + [(*c, low), (*(c + (line[0] - line[0])), high - 0.003)]
    n = many
    faces = grid(2, n, True) + [[(i + 1) % n, i, 2 * n] for i in range(n)] + [[n + i, n + (i + 1) % n, 2 * n + 1] for i in range(n)]
    return np.array(co, float), outward(co, faces, (*c, (low + high) / 2))


def over_the_foot(tree, y, reach, wide, thick, lean=0.0, many=9, from_=-1.0, to=1.0, x0=0.0, z0=0.03, twist=0.0):
    """A band over the instep: across at `y`, from one side of the sole to the other. `lean`: how far the way it looks for the foot
    tips back."""
    P, N = [], []
    for t in np.linspace(from_, to, many):
        a = t * 1.75
        d = np.array([math.sin(a), -math.sin(lean) * max(0, math.cos(a)), math.cos(a) * math.cos(lean)])
        d /= np.linalg.norm(d)
        c = np.array([x0, y + twist * math.sin(a), z0])
        hit = tree.ray_cast(Vector(c + d * reach), Vector(-d), reach)
        P.append((c, a, reach - hit[3] if hit[0] is not None else 0.04))
        N.append(d)
    N = np.array(N)
    far = spanned(np.array([r for _, _, r in P]), np.array([a for _, a, _ in P]), reach) + 0.0026
    P = np.array([c for c, _, _ in P]) + N * far[:, None]
    P[:, 2] = np.maximum(P[:, 2], 0.006)
    return strap(P, N, wide, thick)


# ---- Things of their own.
def ball(c, r, seg=10, rings=6, turn=None):
    """A ball, or an egg: `r` one or three."""
    r = np.broadcast_to(np.asarray(r, float), (3,))
    co = [(0, 0, 1.0)]
    for k in range(1, rings):
        b = k * math.pi / rings
        co += [(math.sin(b) * math.cos(a), math.sin(b) * math.sin(a), math.cos(b)) for a in np.arange(seg) * 2 * math.pi / seg]
    co = np.array(co + [(0, 0, -1.0)]) * r
    if turn is not None:
        co = co @ np.asarray(turn, float).T
    co = co + np.asarray(c, float)
    n = len(co)
    faces = [[0, 1 + i, 1 + (i + 1) % seg] for i in range(seg)] + [[1 + v for v in f] for f in grid(rings - 1, seg, True)] + [[n - 1, n - 1 - seg + (i + 1) % seg, n - 1 - seg + i] for i in range(seg)]
    return co, outward(co, faces, c)


def turned(x=0.0, y=0.0, z=0.0):
    """A turn about x, then y, then z, in radians."""
    (a, b), (c, d), (e, f) = ((math.cos(t), math.sin(t)) for t in (x, y, z))
    return np.array([[e, -f, 0], [f, e, 0], [0, 0, 1]]) @ np.array([[c, 0, d], [0, 1, 0], [-d, 0, c]]) @ np.array([[1, 0, 0], [0, a, -b], [0, b, a]])


def lathe(rows, across, shape=lambda a: 1.0, c=(0, 0, 0)):
    """What a line (radius, height) sweeps round the upright; `shape`: how much wider it is each way round."""
    a = np.arange(across) * 2 * math.pi / across
    k = np.array([shape(x) for x in a])
    co = np.concatenate([np.stack([np.sin(a) * k * r, -np.cos(a) * k * r, np.full(across, z)], 1) for r, z in rows]) + np.asarray(c, float)
    return co, grid(len(rows), across, True)


def joined(*shapes):
    """Several shapes in one: points and faces."""
    co, faces, n = [], [], 0
    for p, f in shapes:
        co.append(np.asarray(p, float))
        faces += [[n + i for i in q] for q in f]
        n += len(p)
    return np.concatenate(co), faces


def rubber_ring(c, r, thick, seg, around, tip=0.0):
    """A swimming ring round the waist, a little tipped: its points, its faces and which way round each face is (0 in front)."""
    a = np.arange(seg) * 2 * math.pi / seg
    line = np.stack([np.sin(a) * r, -np.cos(a) * r, np.zeros(seg)], 1) @ turned(x=tip).T + np.asarray(c, float)
    co, faces = tube(line, thick, around, closed=True)
    return np.array(co), faces, [((min(f) // around) + 0.5) * 2 * math.pi / seg for f in faces]


def duck(c, size, fine=1):
    """The duck's neck and head on the ring's front, looking ahead (-y): body, beak, eyes, each points and faces."""
    c = np.asarray(c, float)
    s = size
    neck = tube([c + np.array(p) * s for p in ((0, 0.05, -0.02), (0, -0.02, 0.05), (0, -0.037, 0.12), (0, -0.048, 0.17), (0, -0.056, 0.21))], [0.062 * s, 0.054 * s, 0.047 * s, 0.043 * s, 0.024 * s], 9 if fine else 6, ends=False)
    head = ball(c + np.array((0, -0.055, 0.215)) * s, np.array((0.06, 0.07, 0.06)) * s, 10 if fine else 7, 7 if fine else 5)
    top, low = (ball(c + np.array((0, -0.132, z)) * s, np.array((0.036, 0.038, 0.011)) * s, 8 if fine else 6, 4, turned(x=t)) for z, t in ((0.209, 0.25), (0.192, -0.1)))
    eyes = [ball(c + np.array((g * 0.041, -0.095, 0.24)) * s, np.array((0.012, 0.012, 0.015)) * s, 6, 4) for g in (1, -1)]
    return joined(neck, head), joined(top, low) if fine else top, joined(*eyes)


def hat(h, across=30, crown=0.095, brim=0.125, over=0.012, wave=0.012, tilt=0.0, lift=0.0, fine=1):
    """A straw hat with a wide brim: its crown and brim, the ribbon round it."""
    rim = h.eye[2] + 0.055 + lift
    a = np.arange(across) * 2 * math.pi / across
    ways = np.stack([np.sin(a), -np.cos(a), np.zeros(across)], 1)
    r = np.array([max((0.35 - hit[3]) if hit[0] is not None else 0.0 for hit in (h.bald.ray_cast(Vector(np.array([0, h.c[1], rim]) + w * 0.35), Vector(-w), 0.35),)) for w in ways]) + over
    r = 0.5 * r + 0.25 * (np.roll(r, 1) + np.roll(r, -1))
    top = max(h.top + 0.012, rim + crown)
    wavy = lambda k: wave * k * np.sin(2 * a + 0.6) - 0.02 * k * k + 0.008 * k * np.sin(3 * a)
    rows = [(r + brim, rim + wavy(1.0)), (r + brim * 0.5, rim + wavy(0.5) + 0.002), (r, rim), (r * 0.98, rim + 0.03), (r * 0.93, rim + (top - rim) * 0.75), (r * 0.72, top - 0.004), (r * 0.36, top - 0.012)]
    if not fine:
        rows = [rows[i] for i in (0, 2, 4, 5)]
    co = np.concatenate([np.stack([ways[:, 0] * q, h.c[1] + ways[:, 1] * q, np.broadcast_to(z, (across,))], 1) for q, z in rows] + [[(0, h.c[1], rows[-1][1] if np.isscalar(rows[-1][1]) else top)]])
    n = len(co) - 1
    faces = grid(len(rows), across, True) + [[n - across + i, n - across + (i + 1) % across, n] for i in range(across)]
    band = np.concatenate([np.stack([ways[:, 0] * (r * k + 0.002), h.c[1] + ways[:, 1] * (r * k + 0.002), np.full(across, rim + z)], 1) for k, z in ((1.0, 0.002), (0.965, 0.03))])
    T = turned(x=tilt)
    pivot = np.array([0, h.c[1], rim])
    up = lambda p: (np.asarray(p) - pivot) @ T.T + pivot
    co, band = up(co), up(band)
    under = np.array([0, h.c[1], rim + 0.02])

    def way(m):  # the brim's faces look up, the crown's out
        return m - np.array([0, 0, 0.1]) if np.linalg.norm((m - under)[:2]) > r.max() * 1.02 else under
    return (co, outward(co, faces, way)), (band, outward(band, grid(2, across, True), under))


def peaked_cap(h, across=26, rows=7, fine=1):
    """A cap with a peak: the crown over the ears' tops, the peak in front, the button on top."""
    brow, side, nape = h.rise(h.eye[2] + 0.054, h.front), math.atan2(h.ear_top - 0.004 - h.c[2], max(0.02, h.wide)), h.rise(h.ear_top - 0.02, h.back)

    def low(a):
        return np.interp(a, (0, 0.6, 1.3, 1.9, math.pi), (brow, brow - 0.02, side, side - 0.03, nape))
    ways, a = h.ways(low, across, rows)
    k = np.linspace(0, 1, rows)[:, None]
    r = h.reach(ways, 0.009) + 0.012 * np.sin(np.pi * np.clip(k, 0, 1)) + 0.012 * np.clip(1 - np.abs((a + math.pi) % (2 * math.pi) - math.pi) / 0.9, 0, 1)[None] * np.clip(1 - k * 1.4, 0, 1)
    for _ in range(2):
        p = np.pad(r, ((1, 1), (0, 0)), "edge")
        r = np.maximum(r, 0.5 * r + 0.125 * (np.roll(r, 1, 1) + np.roll(r, -1, 1) + p[:-2] + p[2:]))
    r[-1] = r[-1].mean()
    co = (h.c + ways * r[..., None])[:-1].reshape(-1, 3)
    n = len(co)
    co = np.concatenate([co, h.c + ways[-1, :1] * r[-1, 0]])
    faces = grid(rows - 1, across, True) + [[n - across + i, n - across + (i + 1) % across, n] for i in range(across)]
    # The peak: out of the front of the rim, bent down at its sides.
    m, deep = 11 if fine else 7, 3 if fine else 2
    peak = []
    for j in range(deep):
        q = j / (deep - 1)
        for i in range(m):
            t = (i / (m - 1) * 2 - 1) * 1.02
            b = low(abs(t))
            w = np.array([math.cos(b) * math.sin(t), -math.cos(b) * math.cos(t), math.sin(b)])
            hit = h.bald.ray_cast(Vector(h.c + w * 0.4), Vector(-w), 0.4)
            p = h.c + w * ((0.4 - hit[3] if hit[0] is not None else 0.1) + 0.02)
            far = q * math.sqrt(max(0, 1 - (t / 1.02) ** 2))  # none at its two ends
            peak.append(p + np.array([0, -0.08 * far, (0.006 - 0.03 * t * t) * far]))
    peak = np.array(peak)
    low_side = peak - np.array([0, 0, 0.004])
    pf = grid(deep, m, False)
    both = np.concatenate([peak, low_side])
    N = len(peak)
    rim = [[(deep - 1) * m + i, (deep - 1) * m + i + 1, N + (deep - 1) * m + i + 1, N + (deep - 1) * m + i] for i in range(m - 1)]
    middle = peak.mean(0) - np.array([0, 0, 0.002])
    pf = outward(both, pf, lambda p: p - np.array([0, 0, 0.1])) + outward(both, [[N + i for i in f] for f in pf], lambda p: p + np.array([0, 0, 0.1])) + outward(both, rim, middle)
    return (co, outward(co, faces, h.c)), (both, pf), ball(co[n] + np.array([0, 0, 0.002]), (0.011, 0.011, 0.006), 7, 4)


def mask(h, across=20, half=(0.074, 0.047), deep=0.026):
    """A diver's mask over eyes and nose, without its glass: the skirt round it and the frame in front. Points and faces of both,
    and the middle of its front."""
    x, z = 0.0, h.eye[2] - 0.008
    a = np.arange(across) * 2 * math.pi / across
    c, s = np.cos(a), np.sin(a)
    form_ = np.stack([np.sign(c) * np.abs(c) ** 0.62 * half[0], np.sign(s) * np.abs(s) ** 0.7 * half[1]], 1)
    form_[:, 1] += np.where(s > 0, 0.006 * np.abs(c), 0) - np.where(s < 0, 0.012 * np.exp(-((form_[:, 0] / 0.022) ** 2)), 0)  # room for a nose
    y = []
    for px, pz in form_:
        hit = h.whole.ray_cast(Vector((px, h.front - 0.1, z + pz)), Vector((0, 1, 0)), 0.3)
        y.append(min(hit[0].y, h.eye[1] + 0.045) if hit[0] is not None else h.eye[1] + 0.04)
    y = np.array(y)
    for _ in range(3):
        y = 0.5 * y + 0.25 * (np.roll(y, 1) + np.roll(y, -1))
    front = np.minimum(h.front - 0.004, y - 0.012) * 0.5 + 0.5 * (h.front - 0.004) + (np.abs(form_[:, 0]) / half[0]) ** 2 * 0.006
    at = lambda k, yy: np.column_stack([form_[:, 0] * k, yy, z + form_[:, 1] * k])
    rows = [at(1.0, y + 0.002), at(1.0, front + 0.004), at(1.07, front + 0.002), at(1.07, front - 0.006), at(0.9, front - 0.007), at(0.88, front + 0.002)]
    co = np.concatenate(rows)
    mid = np.array([0, h.front + 0.03, z])
    skirt = [f for f in grid(2, across, True)]
    ring = [[across + i for i in f] for f in grid(5, across, True)]
    tube_mid = lambda p: np.array([p[0] * 0.98 / max(1e-6, 1), front.mean() - 0.002, z + (p[2] - z) * 0.98])
    return (co, outward(co, skirt, mid)), (co, outward(co, ring, tube_mid)), np.array([half[0] * 1.05, front.mean(), z])


def buoy(c, long, thick, turn, seg=10, fine=1):
    """A lifeguard's rescue can: a long float with pinched ends, and three grips along it."""
    rows = [(0.35, -0.5), (0.72, -0.46), (0.98, -0.36), (1.0, 0.2), (0.86, 0.36), (0.6, 0.45), (0.28, 0.5)] if fine else [(0.4, -0.5), (1.0, -0.36), (0.95, 0.25), (0.35, 0.5)]
    co, faces = lathe([(r * thick, z * long) for r, z in rows], seg)
    n = len(co)
    co = np.concatenate([co, [(0, 0, rows[0][1] * long - 0.004), (0, 0, rows[-1][1] * long + 0.004)]])
    faces = faces + [[(i + 1) % seg, i, n] for i in range(seg)] + [[n - seg + i, n - seg + (i + 1) % seg, n + 1] for i in range(seg)]
    grips = []
    for a, z0, z1 in ((0.0, 0.0, 0.3), (2.2, -0.3, 0.0), (-2.2, -0.3, 0.0)) if fine else ():
        d = np.array([math.sin(a), -math.cos(a), 0])
        grips.append(tube([d * thick * 0.95 + (0, 0, z0 * long), d * thick * 1.3 + (0, 0, (z0 * 0.8 + z1 * 0.2) * long), d * thick * 1.3 + (0, 0, (z0 * 0.2 + z1 * 0.8) * long), d * thick * 0.95 + (0, 0, z1 * long)], thick * 0.13, 5, ends=False))
    T = np.asarray(turn, float)
    place = lambda p: np.asarray(p) @ T.T + np.asarray(c, float)
    body = (place(co), faces)
    return (body[0], outward(body[0], faces, lambda p: np.asarray(c) + (T @ np.array([0, 0, 1.0])) * ((p - np.asarray(c)) @ (T @ np.array([0, 0, 1.0])))),), [(place(p), f) for p, f in grips]


def weed(points, ways, wide, seed, leaves=5):
    """Seaweed: a crinkled ribbon along a line that lies on something, with leaves of its own. Points, faces (the page draws both
    sides)."""
    rnd = np.random.default_rng(seed)
    P, N = np.asarray(points, float), unit(ways)
    along = unit(np.gradient(P, axis=0))
    side = unit(np.cross(along, N))
    n = len(P)
    i = np.arange(n)
    t = i[:, None] / (n - 1)
    w = wide * (0.3 + 0.7 * np.sin(np.pi * np.clip(t * 0.86 + 0.1, 0, 1))) * (1 + 0.28 * np.sin(i * 2.3)[:, None])
    lift = 0.004 + 0.004 * np.sin(i * 1.9 + rnd.random() * 6)[:, None]
    co = np.concatenate([P + side * w / 2 + N * lift, P + N * 0.003, P - side * w / 2 + N * (0.010 - lift)])
    faces = [[r * n + q, r * n + q + 1, (r + 1) * n + q + 1, (r + 1) * n + q] for r in range(2) for q in range(n - 1)]
    shapes = [(co, [f if np.cross(co[f[1]] - co[f[0]], co[f[2]] - co[f[0]]) @ N[min(q % n for q in f)] >= 0 else f[::-1] for f in faces])]
    for m in range(leaves):
        q = int((m + rnd.uniform(0.2, 0.8)) / leaves * (n - 1))
        g = 1 if m % 2 else -1
        a = P[q] + N[q] * 0.004
        d = unit(side[q] * g + along[q] * rnd.uniform(0.3, 0.9))
        c = np.cross(d, N[q])
        long = wide * rnd.uniform(1.0, 1.7)
        leaf = np.array([a - c * wide * 0.14, a + c * wide * 0.14, a + d * long * 0.55 + c * wide * 0.26 + N[q] * 0.006, a + d * long * 0.55 - c * wide * 0.26 + N[q] * 0.002, a + d * long - N[q] * 0.001])
        shapes.append((leaf, [[0, 1, 2, 3], [3, 2, 4]]))
    return joined(*shapes)


def starfish(at, way, r, turn=0.0):
    """A starfish that has got hold of something: on `at`, looking `way`."""
    n = unit(way)
    u = unit(np.cross(n, (0.3, 0.1, 1.0)))
    v = np.cross(n, u)
    c = np.asarray(at, float)
    co, faces = [c + n * r * 0.26], []
    for k in range(5):
        a = turn + k * 2 * math.pi / 5
        for q, out, high in ((0.0, 0.62, 0.16), (0.0, 1.0, 0.03), (math.pi / 5, 0.4, 0.02)):
            co.append(c + (u * math.cos(a + q) + v * math.sin(a + q)) * r * out + n * r * high)
    for k in range(5):
        ridge, tip, pit, before = 1 + 3 * k, 2 + 3 * k, 3 + 3 * k, 3 + 3 * ((k - 1) % 5)
        faces += [[0, ridge, pit], [ridge, tip, pit], [0, before, ridge], [before, tip, ridge]]
    return np.array(co), outward(co, faces, c - n * r)


def crab(at, way, ahead, size, fine=1):
    """A crab that sits on something: its shell and legs, and its claws' tips and eyes. `way`: up from what it sits on."""
    n = unit(way)
    f = np.asarray(ahead, float)
    f = unit(f - n * (f @ n))
    u = np.cross(f, n)
    T = np.stack([u, f, n], 1) * size
    put = lambda p: np.asarray(p, float) @ T.T + np.asarray(at, float)
    shell_ = ball((0, 0, 0.26), (0.5, 0.36, 0.2), 9 if fine else 7, 5 if fine else 4)
    legs = []
    for g in (1, -1):
        for k, y in enumerate((-0.28, -0.12, 0.05, 0.2)) if fine else ():
            legs.append(tube([(g * 0.36, y, 0.24), (g * (0.72 - 0.05 * k), y * 1.6 - 0.05, 0.4), (g * (0.95 - 0.08 * k), y * 2.0 - 0.1, 0.0)], [0.05, 0.042, 0.012], 4, ends=False))
        legs.append(tube([(g * 0.34, 0.24, 0.26), (g * 0.66, 0.42, 0.34), (g * 0.52, 0.7, 0.34)], [0.055, 0.06, 0.075], 5 if fine else 4, ends=False))
    claws = [ball((g * 0.48, 0.84, 0.36), (0.1, 0.19, 0.085), 7 if fine else 5, 4, turned(z=g * (0.25 + q))) for g in (1, -1) for q in ((-0.28, 0.34) if fine else (0,))]
    eyes = [ball((g * 0.13, 0.34, 0.5), 0.055, 5, 4) for g in (1, -1)] if fine else []
    body, tips = joined(shell_, *legs), joined(*claws)
    return (put(body[0]), body[1]), (put(tips[0]), tips[1]), (put(joined(*eyes)[0]), joined(*eyes)[1]) if eyes else None
