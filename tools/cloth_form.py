"""The form of the clothes near by: rounder where a few faces made corners, and edges as thick as the cloth is.

MakeHuman's garments are sheets with a face every two or three centimetres. From two metres away, which is where players
see their own back from all the time, a shoulder was a row of corners against the sky, and a collar and a jumper's hem ended as
thin as paper. Here the faces that bend most are parted along a curve through their points, as big games' near figures are
finer where their outline is; and along an open edge the cloth is rolled over, a narrow bead as wide as cloth, hem or rib
there is.

Works on `Mesh` of tools/crowd.py, in metres with z up, before Blender has it.
"""
import math

import numpy as np

from crowd_layout import BOTTOM, FIXED, JEANS, TOP

# A curve through two points of a sheet leaves it by at most so much of their distance; and where two faces meet at more than
# such an angle, that is a fold and stays one.
MOST_BULGE = 0.12
FOLD = math.cos(math.radians(58))


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


class Sheet:
    """Some faces of a figure as triangles in arrays, to be put back into it."""

    def __init__(self, F, which):
        self.F = F
        self.P = np.array([p[:] for p in F.co], float)
        self.w = list(F.w)
        T, U, self.of = [], [], []
        for i in which:
            f, u = F.faces[i], F.uv[i]
            if len(f) == 4 and np.linalg.norm(self.P[f[1]] - self.P[f[3]]) < np.linalg.norm(self.P[f[0]] - self.P[f[2]]):
                f, u = [*f[1:], f[0]], [*u[1:], u[0]]
            for k in range(1, len(f) - 1):
                T.append((f[0], f[k], f[k + 1]))
                U.append((u[0], u[k], u[k + 1]))
                self.of.append((F.slot[i], F.layer[i]))
        self.T, self.U = np.array(T), np.array(U, float)
        self.gone = set(which)

    def normals(self):
        """Every point's, by its faces' size."""
        p = self.P[self.T]
        n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        out = np.zeros_like(self.P)
        for k in range(3):
            np.add.at(out, self.T[:, k], n)
        return unit(out)

    def smooth(self):
        """The same for each corner of each triangle, only of the faces that don't lie round a fold from it. And the triangles' own."""
        p = self.P[self.T]
        n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        flat = unit(n)
        at = [[] for _ in self.P]
        for t, f in enumerate(self.T):
            for v in f:
                at[v].append(t)
        out = np.zeros((len(self.T), 3, 3))
        for v, ts in enumerate(at):
            if not ts:
                continue
            like = flat[ts] @ flat[ts].T > FOLD
            sums = unit(like @ n[ts])
            for t, m in zip(ts, sums):
                out[t, self.T[t] == v] = m
        return out, flat

    def edges(self):
        """Every edge once (its two points, the lower number first), how many triangles it has, and for each triangle its three."""
        e = np.sort(np.stack([self.T, np.roll(self.T, -1, 1)], -1).reshape(-1, 2), 1)
        e, back, many = np.unique(e, axis=0, return_inverse=True, return_counts=True)
        return e, many, back.reshape(-1, 3)

    def rims(self):
        """The open edges in the way their triangles go round: from each point the next, and the one before it."""
        e, many, back = self.edges()
        after, before = {}, {}
        for t, k in zip(*np.nonzero(many[back] == 1)):
            a, b = int(self.T[t, k]), int(self.T[t, (k + 1) % 3])
            after[a], before[b] = b, a
        return after, before

    def rounder(self, most, least=0.0004, short=0.009, dark=None):
        """Parts the edges that leave the curve through their two points by most, up to `most` triangles more. `dark`: how much
        of the sky points (with their normals) see; where that changes within an edge it is parted too, so that the shadow
        under a collar is as narrow as it should be."""
        corner, flat = self.smooth()
        e, many, back = self.edges()
        a, b = self.P[e[:, 0]], self.P[e[:, 1]]
        d = b - a
        ends, two = np.zeros((2, len(e), 3)), [[] for _ in e]
        for t in range(len(self.T)):
            for k in range(3):
                i, m = back[t, k], (k + 1) % 3
                first = self.T[t, k] == e[i, 0]
                ends[0, i] += corner[t, k if first else m]
                ends[1, i] += corner[t, m if first else k]
                two[i].append(t)
        na, nb = unit(ends[0]), unit(ends[1])
        fold = np.array([len(x) == 2 and flat[x[0]] @ flat[x[1]] < FOLD for x in two])
        far = np.linalg.norm(d, axis=1)
        off = -((d * na).sum(1)[:, None] * na - (d * nb).sum(1)[:, None] * nb) / 8
        # An open edge runs on as its neighbours do: a cuff's round, a collar's corner. Where it turns sharply it is a corner.
        after, before = self.rims()
        for i in np.nonzero(many == 1)[0]:
            p, q = int(e[i, 0]), int(e[i, 1])
            if after.get(p) != q:
                p, q = q, p
            P0, P1 = self.P[p], self.P[q]
            on_ = []
            for at, on, inn in ((before.get(p), P0, P1), (after.get(q), P1, P0)):
                O = self.P[at] if at is not None else 2 * on - inn
                if (unit(on - O) * unit(inn - on)).sum() < 0.55:
                    O = 2 * on - inn
                on_.append(O)
            off[i] = (P0 + P1 - on_[0] - on_[1]) / 16
        size = np.linalg.norm(off, axis=1)
        off *= np.minimum(1, MOST_BULGE * far / np.maximum(size, 1e-9))[:, None]
        score = np.minimum(size, MOST_BULGE * far)
        if dark is not None:
            ask = np.nonzero((many > 1) & (far > 0.016))[0]
            sky = dark(np.concatenate([a[ask], b[ask], (a[ask] + b[ask]) / 2 + off[ask]]), np.concatenate([na[ask], nb[ask], unit(na[ask] + nb[ask])])).reshape(3, -1)
            score[ask] += 0.004 * np.maximum(0, np.abs(sky[2] - (sky[0] + sky[1]) / 2) - 0.08)
            score[ask] *= np.minimum(1, 0.1 + 2 * sky[2])  # what lies hidden may stay as it is
        score[(far < short) | (many > 2) | fold] = 0
        order = np.argsort(-score)
        order = order[score[order] > least]
        cost = np.cumsum(np.where(many[order] == 1, 1, 2))
        pick = order[cost <= most]
        added = int(cost[len(pick) - 1]) if len(pick) else 0
        new = np.full(len(e), -1)
        new[pick] = len(self.P) + np.arange(len(pick))
        self.P = np.concatenate([self.P, (a[pick] + b[pick]) / 2 + off[pick]])
        for i in pick:
            x, y = self.w[e[i, 0]], self.w[e[i, 1]]
            self.w.append({k: (x.get(k, 0) + y.get(k, 0)) / 2 for k in {**x, **y}})
        T, U, of = [], [], []
        for t, u, o, m in zip(self.T, self.U, self.of, new[back]):
            c = [(int(t[k]), u[k]) for k in range(3)]
            h = [(int(m[k]), (u[k] + u[(k + 1) % 3]) / 2) for k in range(3)]
            cut = [k for k in range(3) if m[k] >= 0]
            if not cut:
                made = [c]
            elif len(cut) == 1:
                k = cut[0]
                made = [(c[k], h[k], c[(k + 2) % 3]), (h[k], c[(k + 1) % 3], c[(k + 2) % 3])]
            elif len(cut) == 2:
                k = next(k for k in range(3) if m[k] < 0)  # the edge that stays: from c[k] to c[k + 1]
                p, q, top, right, left = c[k], c[(k + 1) % 3], c[(k + 2) % 3], h[(k + 1) % 3], h[(k + 2) % 3]
                made = [(left, right, top)]
                if np.linalg.norm(self.P[p[0]] - self.P[right[0]]) < np.linalg.norm(self.P[q[0]] - self.P[left[0]]):
                    made += [(p, q, right), (p, right, left)]
                else:
                    made += [(p, q, left), (q, right, left)]
            else:
                made = [(c[0], h[0], h[2]), (h[0], c[1], h[1]), (h[2], h[1], c[2]), (h[0], h[1], h[2])]
            for x in made:
                T.append([y[0] for y in x])
                U.append([y[1] for y in x])
                of.append(o)
        self.T, self.U, self.of = np.array(T), np.array(U), of
        return added

    def back(self):
        """Into the figure: its other faces stay, these take their place at the end."""
        F = self.F
        keep = [i for i in range(len(F.faces)) if i not in self.gone]
        for name in ("faces", "uv", "slot", "layer"):
            setattr(F, name, [getattr(F, name)[i] for i in keep])
        Vector = type(F.co[0])
        F.co = [Vector(p) for p in self.P.tolist()]
        F.w = self.w
        F.faces += self.T.tolist()
        F.uv += [[tuple(c) for c in u] for u in self.U.tolist()]
        F.slot += [int(s) for s, _ in self.of]
        F.layer += [int(x) for _, x in self.of]


def rolled(S, thick, sees=None, ways=(70, 180)):
    """The sheet's open edges rolled over: a bead as thick as `thick(slot, layer)` says (0 for none), where the sky `sees` them.
    Gives the beads' points their own normals: the light runs round them as round a hem, and the sheet beside them keeps its own."""
    n = S.normals()
    e, many, back = S.edges()
    after, before = S.rims()
    face = {}
    for t, k in zip(*np.nonzero(many[back] == 1)):
        face[int(S.T[t, k])] = (t, k)
    wide = {}
    for a in after:
        wide[a] = thick(*S.of[face[a][0]])
    # Off the edge at each of its points: away from the cloth, along it.
    off, along = {}, {}
    for a in after:
        t = np.zeros(3)
        if after.get(a) is not None:
            t += unit(S.P[after[a]] - S.P[a])
        if before.get(a) is not None:
            t += unit(S.P[a] - S.P[before[a]])
        t = unit(t - n[a] * (t @ n[a]))
        off[a], along[a] = np.cross(t, n[a]), t
    mine = [a for a in after if wide[a] > 0]
    if sees is not None and mine:
        out = np.array([off[a] for a in mine])
        for a, open_ in zip(mine, sees(S.P[mine] + out * 0.002 + n[mine] * 0.001, unit(out + n[mine]))):
            if open_ < 0.3:
                wide[a] = 0.0
    P, w, T, U, of, own = [], [], [], [], [], {}
    at0 = len(S.P)

    def row(a):
        """The bead's points at one point of the edge, from the sheet's own edge round to its inside."""
        r = wide[a] / 2
        out = []
        for deg in (0, *ways):
            c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
            m = n[a] * c + off[a] * s
            out.append((S.P[a] - n[a] * r + m * r, m))
        out.append((S.P[a] - off[a] * wide[a] * 1.2 - n[a] * wide[a] * 0.5, -n[a]))  # and back to the cloth
        return out

    made = {}
    for a in after:
        if wide[a] > 0 and wide.get(after[a], 0) > 0 or (before.get(a) is not None and wide.get(before[a], 0) > 0 and wide[a] > 0):
            pts = row(a)
            made[a] = [at0 + len(P) + i for i in range(len(pts))]
            for q, m in pts:
                own[at0 + len(P)] = unit(m)
                P.append(q)
                w.append(S.w[a])
    for a, b in after.items():
        if a not in made or b not in made or not (wide[a] > 0 and wide[b] > 0):
            continue
        t, k = face[a]
        ua, ub, uc = S.U[t, k], S.U[t, (k + 1) % 3], S.U[t, (k + 2) % 3]
        # The picture runs on over the bead as it lies: how far it goes to a metre off the edge.
        pa, pb, pc = S.P[a], S.P[b], S.P[int(S.T[t, (k + 2) % 3])]
        x, y = pb - pa, pc - pa
        G = np.array([[x @ x, x @ y], [x @ y, y @ y]])
        o = (off[a] + off[b]) / 2
        g = np.linalg.solve(G + np.eye(2) * 1e-12, np.array([o @ x, o @ y]))
        step = g[0] * (ub - ua) + g[1] * (uc - ua)
        long = [0.0]
        for i in range(1, len(made[a])):
            long.append(long[-1] + float(np.linalg.norm(P[made[a][i] - at0] - P[made[a][i - 1] - at0])))
        for i in range(len(made[a]) - 1):
            A, B, C, D = made[a][i], made[b][i], made[b][i + 1], made[a][i + 1]
            uA, uB, uC, uD = ua + step * long[i], ub + step * long[i], ub + step * long[i + 1], ua + step * long[i + 1]
            T += [(B, A, D), (B, D, C)]
            U += [(uB, uA, uD), (uB, uD, uC)]
            of += [S.of[t]] * 2
    if not T:
        return {}
    S.P = np.concatenate([S.P, np.array(P)])
    S.w += w
    S.T, S.U, S.of = np.concatenate([S.T, np.array(T)]), np.concatenate([S.U, np.array(U)]), S.of + of
    return own


# ---- What is sewn on: buttons, a cuff's strap, a drawcord --------------------------------------------------------------
class Things:
    """Small solid things put on a sheet: found by a ray or by a spot in the garment's picture, moving with the cloth there."""

    def __init__(self, S, slots=None):
        self.S = S
        self.n = S.normals()
        mine = [i for i, (s, _) in enumerate(S.of) if slots is None or s in slots]
        self.t = np.array(mine)
        self.p = S.P[S.T[self.t]]
        self.P, self.w, self.T, self.U, self.of = [], [], [], [], []

    def ray(self, o, d, back=False, most=1e9):
        """What a ray meets first (`back`: last), at most so far: where, the cloth's way out there, its corners' points and shares, its triangle; or None."""
        o, d = np.asarray(o, float), unit(np.asarray(d, float))
        a, e1, e2 = self.p[:, 0], self.p[:, 1] - self.p[:, 0], self.p[:, 2] - self.p[:, 0]
        h = np.cross(d, e2)
        det = (e1 * h).sum(1)
        ok = np.abs(det) > 1e-14
        f = 1 / np.where(ok, det, 1)
        s = o - a
        u = f * (s * h).sum(1)
        q = np.cross(s, e1)
        v = f * (q @ d)
        t = f * (e2 * q).sum(1)
        ok &= (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 1e-6) & (t < most)
        if not ok.any():
            return None
        i = int(np.argmax(np.where(ok, t, -1)) if back else np.argmin(np.where(ok, t, 1e9)))
        return self._at(i, np.array([1 - u[i] - v[i], u[i], v[i]]))

    def spots(self, at, layer):
        """Everywhere where the garment shows this spot of its picture."""
        out = []
        for i, t in enumerate(self.t):
            if self.S.of[t][1] != layer:
                continue
            a, b, c = self.S.U[t]
            m = np.array([b - a, c - a]).T
            det = np.linalg.det(m)
            if abs(det) < 1e-14:
                continue
            u, v = np.linalg.solve(m, np.asarray(at) - a)
            if u >= 0 and v >= 0 and u + v <= 1:
                out.append(self._at(i, np.array([1 - u - v, u, v])))
        return out

    def _at(self, i, k):
        t = self.t[i]
        ids = self.S.T[t]
        p, n = k @ self.S.P[ids], unit(k @ self.n[ids])
        flat = unit(np.cross(self.p[i, 1] - self.p[i, 0], self.p[i, 2] - self.p[i, 0]))
        w = {}
        for j, x in zip(ids, k):
            for b, y in self.S.w[j].items():
                w[b] = w.get(b, 0) + x * y
        return dict(p=p, n=unit(n + flat), w=w, uv=k @ self.S.U[t], t=t)

    def add(self, co, w, faces, uv, slot, layer):
        at = len(self.P)
        self.P += [np.asarray(p, float) for p in co]
        self.w += w if isinstance(w, list) else [w] * len(co)
        for f, u in zip(faces, uv if uv is not None else [None] * len(faces)):
            for k in range(1, len(f) - 1):
                self.T.append([at + f[0], at + f[k], at + f[k + 1]])
                self.U.append([(0.5, 0.5)] * 3 if u is None else [u[0], u[k], u[k + 1]])
                self.of.append((slot, layer))

    def done(self):
        """All of it to the sheet's own points and triangles."""
        if self.P:
            S = self.S
            S.T, S.U, S.of = np.concatenate([S.T, len(S.P) + np.array(self.T)]), np.concatenate([S.U, np.array(self.U, float)]), S.of + self.of
            S.P, S.w = np.concatenate([S.P, np.array(self.P)]), S.w + self.w

    def button(self, at, r, high, slot, sides=10, holes=None, plain=False):
        """A button sewn on at a place (`ray`, `spots`): a rim, a dish within it, and four holes if it says in which colour; or, `plain`,
        a flat one of a few triangles."""
        n = at["n"]
        x = unit(np.cross(n, [0.0, 0.0, 1.0]))
        y = np.cross(n, x)
        rows, mid = (((1.0, -0.4), (0.94, 0.8)), 0.95) if plain else (((1.0, -0.4), (1.0, 0.7), (0.88, 1.0), (0.7, 0.72)), 0.66)
        sides = 6 if plain else sides
        co = [at["p"] + (x * math.cos(a) + y * math.sin(a)) * r * k + n * high * h for k, h in rows for a in (2 * math.pi * i / sides for i in range(sides))]
        co.append(at["p"] + n * high * mid)
        faces = [[i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j] for i in range(len(rows) - 1) for j in range(sides)]
        faces += [[(len(rows) - 1) * sides + j, (len(rows) - 1) * sides + (j + 1) % sides, len(rows) * sides] for j in range(sides)]
        self.add(co, at["w"], faces, None, slot, -1)
        if holes is not None and not plain:
            co, faces = [], []
            for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
                m = at["p"] + (x * a + y * b) * r * 0.21 + n * (high * 0.7 + 0.00025)
                faces.append([len(co) + i for i in range(4)])
                co += [m + (x * i + y * j) * r * 0.1 for i, j in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
            self.add(co, at["w"], faces, None, holes, -1)

    def strap(self, places, high, slot, layer, plain=False):
        """A flap of cloth lying on a sheet: `places`, rows of what `ray` gave, from one end to the other and across it."""
        rows, wide = len(places), len(places[0])
        top = [[q["p"] + q["n"] * high for q in r] for r in places]
        co = [p for r in top for p in r]
        w = [q["w"] for r in places for q in r]
        uv = [q["uv"] for r in places for q in r]
        faces = [[i * wide + j, (i + 1) * wide + j, (i + 1) * wide + j + 1, i * wide + j + 1] for i in range(rows - 1) for j in range(wide - 1)]
        rim = [(i, 0) for i in range(rows)] + [(rows - 1, j) for j in range(1, wide)] + [(i, wide - 1) for i in range(rows - 2, -1, -1)] + [(0, j) for j in range(wide - 2, 0, -1)]
        at = len(co)
        mid = np.mean([p for r in top for p in r], 0)
        for i, j in rim:
            q = places[i][j]
            out = q["p"] - mid
            out = unit(out - q["n"] * (out @ q["n"]))
            co += [q["p"] + q["n"] * high * 0.75 + out * high * 0.55][plain:] + [q["p"] - q["n"] * high * 0.3 + out * high * 0.7]
            w += [q["w"]] * (2 - plain)
            uv += [q["uv"]] * (2 - plain)
        for k, (i, j) in enumerate(rim):
            m = (k + 1) % len(rim)
            i2, j2 = rim[m]
            if plain:
                faces.append([i * wide + j, at + k, at + m, i2 * wide + j2])
            else:
                faces += [[i * wide + j, at + 2 * k, at + 2 * m, i2 * wide + j2], [at + 2 * k, at + 2 * k + 1, at + 2 * m + 1, at + 2 * m]]
        a, b, c = (np.array(co[k]) for k in faces[0][:3])
        if np.cross(b - a, c - a) @ places[0][0]["n"] < 0:
            faces = [f[::-1] for f in faces]
        self.add(co, w, faces, [[tuple(uv[k]) for k in f] for f in faces], slot, layer)

    def cord(self, points, r, w, slot, sides=5, ends=1.0):
        """A cord along some points, its last one closed."""
        P = np.array(points, float)
        way = unit(np.gradient(P, axis=0))
        x = unit(np.cross(way[0], [0.31, 0.9, 0.3]))
        co = []
        for p, d in zip(P, way):
            x = unit(x - d * (x @ d))
            y = np.cross(d, x)
            co += [p + (x * math.cos(a) + y * math.sin(a)) * r for a in (2 * math.pi * i / sides for i in range(sides))]
        co.append(P[-1] + way[-1] * r * ends)
        n = len(P)
        faces = [[i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j] for i in range(n - 1) for j in range(sides)]
        faces += [[(n - 1) * sides + j, (n - 1) * sides + (j + 1) % sides, n * sides] for j in range(sides)]
        self.add(co, w, faces, None, slot, -1)


# ---- What the players wear ---------------------------------------------------------------------------------------------
# How thick a garment's edge is, by its picture: a rib's, a collar's of two layers, a shirt's
THICK = {0: 0.002, 1: 0.0045, 2: 0.002, 3: 0.0036, 4: 0.003, 5: 0.002, 6: 0.0025}
BEADS = 600  # triangles, for all of them
METAL, DARK, WHITE = 11, 10, 9  # slots of the palette
# Where the buttons are in the jacket's picture (from the top left, in 1024ths): on its pockets' flaps, down the shirt
FLAPS, SHIRT = ((402, 565), (690, 998)), ((636, 325), (632, 366), (631, 403), (628, 444), (627, 484), (625, 526))


def cloth(F):
    """The numbers of a figure's faces that are cloth with a picture: tops, trousers, a shirt under a jacket."""
    return [i for i, (s, k) in enumerate(zip(F.slot, F.layer)) if s in (TOP, BOTTOM, FIXED) and (0 <= k < 7 or k == JEANS)]


def finish(F, T, sees, most):
    """A player's clothes made ready to be seen from near by, with at most `most` triangles more. `T`: the joints; `sees`: how much
    of what is round them points see, with their normals."""
    S = Sheet(F, cloth(F))
    was = len(S.T)
    sewn = jacket if any(of == (TOP, 3) for of in S.of) else lambda S, T: []
    most -= BEADS + sum(len(x.T) for x in sewn(S, T))
    for _ in range(2):
        most -= S.rounder(most, dark=sees)
    on = sewn(S, T)
    F.nor = rolled(S, lambda slot, layer: 0.0 if slot == BOTTOM else 0.0016 if slot == FIXED else THICK[layer], sees)
    for x in on:
        x.done()
    S.back()
    print(f"  cloth: {was} triangles, now {len(S.T)}, {sum(len(x.T) for x in on)} of them sewn on")


def edged(F, T, sees):
    """The same for a villager near by, who has fewer triangles for it: the edges half round, a jacket's buttons plain. Gives how
    many triangles that takes."""
    S = Sheet(F, cloth(F))
    was = len(S.T)
    on = jacket(S, T, plain=True) if any(of == (TOP, 3) for of in S.of) else []
    F.nor = rolled(S, lambda slot, layer: 0.0 if layer == JEANS else 0.0016 if slot == FIXED else THICK[layer], sees, ways=(95,))
    for x in on:
        x.done()
    S.back()
    return len(S.T) - was


def jacket(S, T, plain=False):
    """The field jacket's own: buttons on its pockets, down its front and on a strap at each cuff, a cord out of its hem; and
    the shirt's buttons. `plain`: for a villager, without the last two."""
    J, H = Things(S, (TOP,)), Things(S, (FIXED,))
    neck = T["Neck"][2]
    k = neck / 1.52  # of the player's size
    for x, y in FLAPS:
        for at in J.spots(((x + 0.5) / 1024, 1 - (y + 0.5) / 1024), 3):
            J.button(at, 0.0085 * k, 0.0032, DARK, holes=METAL, plain=plain)
    for x, y in () if plain else SHIRT:
        for at in H.spots(((x + 0.5) / 1024, 1 - (y + 0.5) / 1024), 3):
            H.button(at, 0.0052, 0.0019, WHITE, sides=8)
    hem = min(p[2] for p, (s, _) in zip(S.P[S.T].mean(1), S.of) if s == TOP)
    for side in (-1, 1):  # a man's jacket: its buttons on his right, x < 0
        def edge(z):
            for i in range(80):
                at = J.ray((side * i * 0.0015 * k, -1, z), (0, 1, 0))
                if at is not None and at["p"][1] < T["Chest"][1] - 0.03:
                    return side * i * 0.0015 * k
            return None

        if side < 0:
            for z in (hem + (neck - hem) * h for h in (0.56, 0.414, 0.268, 0.122)):
                x = edge(z)
                at = None if x is None else J.ray((x - 0.018 * k, -1, z), (0, 1, 0))
                if at is not None:
                    J.button(at, 0.0095 * k, 0.0036, DARK, holes=METAL, plain=plain)
        if plain:
            continue
        x = edge(hem + 0.02)
        at = None if x is None else J.ray((x + side * 0.03, -1, hem + 0.014), (0, 1, 0))
        if at is not None:
            p, n = at["p"], at["n"]
            J.button(at, 0.005, 0.0012, METAL, sides=8)
            sway = np.array([side * 1.0, 0, 0])
            J.cord([p + n * 0.0005, p + n * 0.005 - [0, 0, 0.004], p + n * 0.006 - [0, 0, 0.014], p + n * 0.004 - [0, 0, 0.034] + sway * 0.002, p + n * 0.004 - [0, 0, 0.058] + sway * 0.005], 0.0017, at["w"], DARK)
            J.cord([p + n * 0.004 - [0, 0, 0.056] + sway * 0.0048, p + n * 0.004 - [0, 0, 0.064] + sway * 0.0058, p + n * 0.004 - [0, 0, 0.074] + sway * 0.0066], 0.0027, at["w"], METAL)
    for s in "LR":  # the cuffs: which way they look when the arm hangs, outward and to the back
        elbow, hand = (np.array(T[b + s][:]) for b in ("LowerArm", "Hand"))
        a = unit(hand - elbow)
        arm = [i for i, w in enumerate(S.w) if w.get("LowerArm" + s, 0) + w.get("Wrist" + s, 0) + w.get("Hand" + s, 0) > 0.6]
        arm = np.array(sorted(set(arm) & set(S.T[J.t].ravel().tolist())))
        far = (S.P[arm] - elbow) @ a
        end = far.max()
        ring = S.P[arm[far > end - 0.05]]
        mid = ring.mean(0)
        mid = mid + a * (end - 0.046 - (mid - elbow) @ a)
        out, back = (unit(np.array(v) - a * (np.array(v) @ a)) for v in ((math.copysign(1.0, hand[0]), 0.0, 0.0), (0.0, 1.0, 0.0)))
        rows = []
        for deg, half in ((-22, 0.011), (18, 0.011), (62, 0.011), (82, 0.0035)) if plain else ((-22, 0.011), (0, 0.011), (22, 0.011), (44, 0.011), (62, 0.011), (74, 0.0085), (82, 0.0025)):
            d = out * math.cos(math.radians(deg)) + back * math.sin(math.radians(deg))
            rows.append([J.ray(mid + a * half * j, d, back=True, most=0.08) for j in (-1, 0, 1)])
        if all(q is not None for r in rows for q in r):
            J.strap(rows, 0.0024, TOP, 3, plain)
            q = dict(rows[2 if plain else 4][1])
            q["p"] = q["p"] + q["n"] * 0.0024
            J.button(q, 0.0085 * k, 0.0032, DARK, holes=METAL, plain=plain)
    return [J, H]
