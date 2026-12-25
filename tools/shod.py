"""Shoes on a person: the forms of tools/shoe_form.py laid where MakeHuman's own pair was, the leg going into them and the
trousers' hems falling over them. For tools/crowd.py (`dress`), which tools/everyday.py uses too. Runs in Blender.
"""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import shoe_form

SIDES = ("L", "R")
FIT = 1.03  # a little longer than MakeHuman's own, which end at the toes


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Shoe:
    """One foot's: from the form's millimetres to the figure's metres, and back."""

    def __init__(self, old, T, s, style):
        self.style, self.s = style, s
        foot, toe = np.array(T["Foot" + s][:]), np.array(T["Toe" + s][:])
        out = 1.0 if foot[0] > 0 else -1.0
        pts = np.array([p[:] for p in old if p[0] * out > 0])
        d = (toe - foot)[:2] / np.linalg.norm((toe - foot)[:2])
        for _ in range(3):  # along its own middle: from the heel's to the ball's
            n = np.array([-d[1], d[0]])
            a, b = (pts[:, :2] - foot[:2]) @ d, (pts[:, :2] - foot[:2]) @ n
            t = (a - a.min()) / (a.max() - a.min())
            mid = [(b[k].min() + b[k].max()) / 2 for k in ((t < 0.2) & (pts[:, 2] < foot[2]), np.abs(t - 0.71) < 0.05)]
            turn = math.atan2(mid[1] - mid[0], (0.71 - 0.1) * (a.max() - a.min()))
            d = np.array([d[0] * math.cos(turn) - d[1] * math.sin(turn), d[0] * math.sin(turn) + d[1] * math.cos(turn)])
        n = np.array([-d[1], d[0]])
        a, b = (pts[:, :2] - foot[:2]) @ d, (pts[:, :2] - foot[:2]) @ n
        t = (a - a.min()) / (a.max() - a.min())
        mid = b[(t < 0.2) & (pts[:, 2] < foot[2])]
        long = (a.max() - a.min()) * FIT
        self.k = long / shoe_form.LONG  # metres to one of the form's
        self.d = np.array([d[0], d[1], 0.0])
        self.o = np.array([-d[1], d[0], 0.0]) * (1 if -d[1] * out > 0 else -1)
        self.at = np.array([*(foot[:2] + d * (a.min() - 0.3 * (FIT - 1) * long) + n * (mid.min() + mid.max()) / 2), 0.0])
        self.mirrored = np.linalg.det(np.stack([self.o, self.d, [0, 0, 1]])) < 0
        self.foot, self.ball = self.back(foot), self.back(toe)

    def out(self, P):
        P = np.asarray(P, float) * self.k
        return self.at + P[..., :1] * self.o + P[..., 1:2] * self.d + P[..., 2:3] * np.array([0, 0, 1.0])

    def back(self, p):
        q = np.asarray(p, float) - self.at
        return np.stack([q @ self.o, q @ self.d, q[..., 2]], -1) / self.k

    def shaft(self, P):
        """How much a point of it goes with the leg."""
        return smooth(self.foot[2] + 12, self.foot[2] + 62, P[:, 2]) * 0.85 * (P[:, 1] < 150)

    def weights(self, P):
        """By the form's millimetres: it bends at the ball, and a boot's shaft goes with the leg."""
        toe = smooth(self.ball[1] - 24, self.ball[1] + 24, P[:, 1])
        leg = self.shaft(P)
        out = []
        for t, l in zip(toe, leg):
            w = {"Foot" + self.s: (1 - t) * (1 - l)}
            if t > 0.004:
                w["Toe" + self.s] = float(t * (1 - l))
            if l > 0.004:
                w["LowerLeg" + self.s] = float(l)
            out.append({b: float(x) for b, x in w.items()})
        return out

    def turned(self, P, a, foot):
        """Its points with the foot `a` degrees down at the toes, each going along with the foot for its share `foot`."""
        P, a = np.asarray(P, float), math.radians(a)
        y, z = P[..., 1] - self.foot[1], P[..., 2] - self.foot[2]
        Q = P.copy()
        Q[..., 1] += foot * (y * math.cos(a) + z * math.sin(a) - y)
        Q[..., 2] += foot * (z * math.cos(a) - y * math.sin(a) - z)
        return Q

    def top(self):
        """How high its opening is, at the back and the sides (the form's millimetres)."""
        f = shoe_form.Form(self.style)
        return float(f.upper(np.linspace(0, f.column(3.5) / 2, 9), [1.0])[..., 2].min())


def pair(got, T, style):
    old = got["shoes"]["co"]
    return [Shoe(old, T, s, style) for s in SIDES]


def add(F, shoes, fine, place, own, fixed, under=None):
    """The two in the mesh `F`. `place`: (its picture, x, y) of the style's part of the pictures; `own`: the slot of the shoe's
    colour, `fixed` that of the picture's own. `under`: the trousers (points, faces), for a copy seen from further off: what
    they hide of the shoes is left out, for once thinned they would let it through."""
    layer, x0, y0 = place
    cloth = under and BVHTree.FromPolygons([p[:] for p in under[0]], under[1])
    for what, co, faces, uv in shoe_form.mesh(shoes[0].style, fine):
        at = [[(x0 + u, y0 + v / 2) for u, v in q] for q in uv]
        for s in shoes:
            P, w = [Vector(p) for p in s.out(co)], s.weights(co)
            f, t = ([tuple(reversed(x)) for x in faces], [list(reversed(x)) for x in at]) if s.mirrored else (faces, at)
            if cloth and what not in ("side", "under"):
                mid = Vector(s.out(np.array([0.0, 60.0, 0.0])))
                hid = []
                for p in P:
                    d = Vector((p.x - mid.x, p.y - mid.y, 0)).normalized()
                    hid.append(any(cloth.ray_cast(p, (d + Vector((0, 0, up))).normalized(), 0.09)[0] for up in (0, 1.5)))
                seen = [n for n, x in enumerate(f) if not all(hid[i] for i in x)]
                ids = {i: n for n, i in enumerate(sorted({i for n in seen for i in f[n]}))}
                P, w, f, t = [P[i] for i in ids], [w[i] for i in ids], [[ids[i] for i in f[n]] for n in seen], [t[n] for n in seen]
            F.add(P, w, f, t, own if what in ("upper", "tongue") else fixed, layer)


def leg(shoes, p, w):
    """Which shoe a point of the body belongs to, and its place in that one's millimetres; (None, None) for no leg's."""
    for s in shoes:
        if sum(w.get(b + s.s, 0) for b in ("LowerLeg", "Foot", "Toe")) > 0.5:
            return s, s.back(np.array(p[:]))
    return None, None


def in_shoe(got, shoes, faces):
    """Which faces of the body are inside a shoe for good; what goes into it is drawn in, so that it stays clear of the rim."""
    b = got["body"]
    top = shoes[0].top()
    room = np.array([31.0, 46.0] if shoes[0].style == "boot" else [26.0, 44.0])  # half the opening
    m = np.array([0.0, 60.0])
    deep = {}
    for i in sorted({i for f in faces for i in f}):
        s, q = leg(shoes, b["co"][i], b["w"][i])
        if s is None:
            continue
        deep[i] = q[2] < top - 16
        if q[2] < top + 26:
            far = float(np.hypot(*((q[:2] - m) / room)))
            q[:2] = m + (q[:2] - m) * (1 - (1 - min(1.0, 1 / max(far, 1e-6))) * float(smooth(top + 26, top + 2, q[2])))
            b["co"][i] = Vector(s.out(q))
    return [all(deep.get(i, False) for i in f) for f in faces]


def socks(got, shoes, faces):
    """Which faces of the body are the socks', a hand over the shoe; they are made a little thicker than the leg."""
    b = got["body"]
    top = shoes[0].top()
    mine = {}
    for i in {i for f in faces for i in f}:
        s, q = leg(shoes, b["co"][i], b["w"][i])
        if s is not None and q[2] < top + 105:
            mine[i] = (s, q)
    out = [n for n, f in enumerate(faces) if all(i in mine for i in f)]
    for i in {i for n in out for i in faces[n]}:
        s, q = mine[i]
        d = q[:2] - np.array([0.0, 60.0])
        q[:2] += d / max(1e-6, np.hypot(*d)) * 2.5 * float(smooth(top, top + 30, q[2]))
        b["co"][i] = Vector(s.out(q))
    return out


BENDS = (40, 20, -22)  # degrees the toes go down (or up) at a step
HEM = ((1.6, -1.2), (3.4, 0.6), (4.6, 18.0))  # the turned-in edge: how far in and how far up, mm


def hems(got, T, shoes):
    """The trousers' legs down over the shoes: longer at the back than MakeHuman's, in front lying on the instep with a break
    above it, clear of the shoe all round, and with a turned-in edge. That edge comes back as points, weights, faces and places
    in the picture; None where there are no trousers."""
    c = got["cloth"]
    edges, near = {}, {}
    for f, u in zip(c["faces"], c["uv"]):
        for k in range(len(f)):
            m = (k + 1) % len(f)
            a, b = f[k], f[m]
            e = (min(a, b), max(a, b))
            edges[e] = None if e in edges else (a, b, tuple(u[k]), tuple(u[m]))
            near.setdefault(a, set()).add(b)
            near.setdefault(b, set()).add(a)
    co, w, faces, uv = [], [], [], []
    for s in shoes:
        knee = s.back(np.array(T["LowerLeg" + s.s][:]))
        ids = [i for i, x in enumerate(c["w"]) if sum(x.get(b + s.s, 0) for b in ("LowerLeg", "Foot", "Toe")) > 0.5 and s.back(np.array(c["co"][i][:]))[2] < knee[2] * 0.72]
        index = {i: n for n, i in enumerate(ids)}
        edge = [e for e in edges.values() if e and e[0] in index and e[1] in index]
        ring = {i for e in edge for i in e[:2]}
        if not ring:
            continue
        P = s.back(np.array([c["co"][i][:] for i in ids]))
        z0, z1 = float(np.mean([P[index[i], 2] for i in ring])), float(knee[2]) * 0.72
        # Round the leg's middle at its height: which way each point lies, 1 ahead to -1 behind.
        M = s.foot[:2] + (knee[:2] - s.foot[:2]) * np.clip((P[:, 2] - s.foot[2]) / (knee[2] - s.foot[2]), -0.3, 1)[:, None]
        r = P[:, :2] - M
        far = np.maximum(1e-6, np.hypot(*r.T))
        a, way = r[:, 1] / far, r / far[:, None]
        t = np.clip((z1 - P[:, 2]) / (z1 - z0), 0, 1)
        P[:, 2] += (50 - (5 if s.style == "sneaker" else 12) * smooth(0.1, -0.9, a) + 38 * smooth(0.15, 0.95, a) - z0) * t**1.6
        P[:, :2] = M + r * (1 + (0.13 if s.style == "boot" else 0.1) * smooth(0.35, 0.95, t)[:, None])
        # Straight down from the calf: MakeHuman's go in with the leg above the ankle, and over a boot that was a bell.
        turn = np.arctan2(*(P[:, :2] - M).T)
        wide = np.hypot(*(P[:, :2] - M).T)
        ends = [_round(turn[k], wide[k]) for k in (t > 0.93, (t > 0.02) & (t < 0.2))]
        low, high = (np.interp(turn, _WAYS, e, period=2 * math.pi) for e in ends)
        want = low + (high - low) * (1 - t)
        P[:, :2] = M + (P[:, :2] - M) * (1 + 0.8 * np.maximum(0, want / np.maximum(1e-6, wide) - 1) * smooth(0, 0.15, t))[:, None]
        # The break: in front the cloth is longer than its way down, so it folds over the instep; softer folds behind.
        x, z = r[:, 0] / 50, P[:, 2]
        fold = 7.5 * np.exp(-(((z - 128 - 6 * x) / 15) ** 2)) - 4.0 * np.exp(-(((z - 162) / 15) ** 2)) + 2.6 * np.exp(-(((z - 200 + 8 * x) / 17) ** 2))
        behind = 3.2 * np.exp(-(((z - 95 + 10 * x) / 14) ** 2)) - 2.0 * np.exp(-(((z - 128) / 14) ** 2))
        P[:, :2] += way * (fold * smooth(-0.1, 0.7, a) + behind * smooth(0.1, -0.7, a))[:, None]
        # Clear of the shoe by a few millimetres; what moves takes its neighbours along.
        # Also with the toes down, as the heel comes up behind at every step (it stuck out through the cloth), and with them up.
        pts, sides = _form(s.style)
        solid, links = BVHTree.FromPolygons(pts, sides), [[index[j] for j in near[i] if j in index] for i in ids]
        bends = [(x, BVHTree.FromPolygons(s.turned(pts, x, 1 - s.shaft(pts)).tolist(), sides)) for x in BENDS]
        P0, low = P.copy(), np.flatnonzero(P[:, 2] < 190)
        spans = [q for q in [[index[i] for i in f] for f in c["faces"] if all(i in index for i in f)] + [[index[e[0]], index[e[1]]] for e in edge] if P[q, 2].min() < 150 and a[q].max() < 0.2]
        for turn in range(9):
            if turn:
                D = P - P0
                P = P0 + np.array([D[n] * 0.55 + D[l].mean(0) * 0.45 if l else D[n] for n, l in enumerate(links)])
            for n in low:
                P[n] = _clear(solid, P[n], 4.5)
                for tilt, tree in bends:
                    q = s.turned(P[n], tilt, _along(P[n, 2], a[n]))
                    P[n, :2] += np.clip(_clear(tree, q, 1.5) - q, -9, 9)[:2]
            for f in spans:  # between its points it is flat, and the heel is round
                m = P[f].mean(0)
                P[f, :2] += (_clear(solid, m, 3.4) - m)[:2]
        for n, i in enumerate(ids):
            c["co"][i] = Vector(s.out(P[n]))
            if P[n, 2] < 135:
                f = float(_along(P[n, 2], a[n]))
                c["w"][i] = {"LowerLeg" + s.s: 1 - f, "Foot" + s.s: f}
        # The edge, its turned-in part along the cloth as that goes up from there (not along the edge, which climbs too), no
        # higher than the next points: above those the cloth may go another way, and the edge came out through it.
        at_edge = [index[i] for i in sorted(ring)]
        up = [[j for j in links[n] if j not in at_edge and P[j, 2] > P[n, 2]] for n in at_edge]
        rise = np.array([[*(np.clip((P[k, :2] - P[n, :2]) / np.maximum(6.0, P[k, 2:] - P[n, 2]), -0.6, 0.6).mean(0) if k else (0, 0)), 1.0] for n, k in zip(at_edge, up)])
        room = np.array([0.85 * min(P[j, 2] for j in k) - 0.85 * P[n, 2] if k else 3.0 for n, k in zip(at_edge, up)])
        ids = sorted(ring)
        at, base, n = {i: k for k, i in enumerate(ids)}, len(co), len(ids)
        P = s.back(np.array([c["co"][i][:] for i in ids]))
        # Outward from the edge as it runs there, dents and all.
        way = np.array([[at[e[0]], at[e[1]]] for e in edge])
        go = P[way[:, 1], :2] - P[way[:, 0], :2]
        round_ = np.sign((P[way[:, 0], 0] * P[way[:, 1], 1] - P[way[:, 1], 0] * P[way[:, 0], 1]).sum())
        d = np.zeros((n, 2))
        for k in (0, 1):
            np.add.at(d, way[:, k], np.stack([go[:, 1], -go[:, 0]], 1) * round_)
        d /= np.maximum(1e-6, np.hypot(*d.T))[:, None]
        for deep, high in ((0.0, 0.0),) + HEM:
            Q = P + rise * np.minimum(high, room)[:, None]
            Q[:, :2] -= d * deep
            co += [Vector(p) for p in s.out(Q)]
            w += [dict(c["w"][i]) for i in ids]
        for k in range(len(HEM)):
            for i, j, ui, uj in edge:
                faces.append([base + k * n + at[j], base + k * n + at[i], base + (k + 1) * n + at[i], base + (k + 1) * n + at[j]])
                uv.append([uj, ui, ui, uj])
    return (co, w, faces, uv) if faces else None


_WAYS = np.linspace(-math.pi, math.pi, 24, endpoint=False)


def _round(turn, wide):
    """How wide a leg of the trousers is each way round (`_WAYS`), from some of its points."""
    d = np.angle(np.exp(1j * (turn[None] - _WAYS[:, None])))
    w = np.exp(-((d / 0.28) ** 2)) + 1e-9
    return (w * wide).sum(1) / w.sum(1)


def _along(z, a):
    """How much of the foot's turn the trousers take along `z` mm up, `a` ahead (1) or behind (-1): they hang from the leg, but
    their edge lies on the shoe, and behind it goes up with the heel."""
    return 0.3 * smooth(120, 60, z) + 0.5 * smooth(0.1, -0.7, a) * smooth(132, 66, z)


_made = {}


def _form(style):
    """The left form as one closed thing for the cloth to lie on: its upper, its sole's side and a leg that fills its opening."""
    if style not in _made:
        f = shoe_form.Form(style)
        w = np.concatenate([np.linspace(0, 1, 60, endpoint=False)])
        U, S = f.upper(w, np.linspace(0, 1, 8)), f.side(w)
        rim = U[:, -1]
        c0 = f.s["laces"][0]
        hole = np.array([f.column(0) <= min(x, 1 - x) * 2 <= f.column(c0) for x in w])
        m = np.array([rim[hole, 0].mean(), (rim[hole, 1].min() + rim[hole, 1].max()) / 2])
        rows = [S[:, k] for k in range(S.shape[1] - 1)] + [U[:, k] for k in range(1, 8)]
        up = rim.copy()
        up[:, :2] = m + (rim[:, :2] - m) * 0.9
        up[:, 2] = np.maximum(rim[:, 2], rim[hole, 2].max())
        rows += [up * [1, 1, 0] + [0, 0, 260.0]] if style == "boot" else []
        G = np.stack(rows, 1)
        n, k = G.shape[:2]
        faces = [(i * k + r, ((i + 1) % n) * k + r, ((i + 1) % n) * k + r + 1, i * k + r + 1) for i in range(n) for r in range(k - 1)]
        pts = [tuple(p) for p in G.reshape(-1, 3)]
        pts.append((0, 100, 300.0 if style == "boot" else float(rim[:, 2].mean())))
        faces += [(i * k + k - 1, ((i + 1) % n) * k + k - 1, len(pts) - 1) for i in range(n)]
        _made[style] = np.array(pts, float), faces
    return _made[style]


def _clear(tree, p, by):
    """The point at least `by` outside of it: straight out from the nearest place."""
    at, n, _, far = tree.find_nearest(Vector(p))
    if at is None or far > 60:
        return p
    d = (Vector(p) - at).dot(n)
    if d >= by:
        return p
    q = np.array((at + n * by)[:])
    return q if d < 0 else p + np.array(n[:]) * (by - d)
