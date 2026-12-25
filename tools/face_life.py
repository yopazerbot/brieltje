"""What a figure's face can do near by: blink, look about, speak and smile. The page moves it, in the vertex shader
(web/src/net/faceLife.ts): no draw call more, and no skeleton for a face.

Each point of the near mesh that takes part has two ways (m, as the figure stands in its file) and what they are for:
  LID    an upper lid with its lashes: the way it goes to shut, and where it is from the middle of the eye it slides over
  BALL   an eye: where it is from its own middle, about which it turns
  MOUTH  the way it goes as the jaw drops, and as it smiles
  BROW   the way it goes as the brows go up
They are MakeHuman's own expressions (MPFB's data/targets/expression, CC0), as large as the figure's head is made. Every
face has its eyes open by another measure: its lids go just so far that they meet.

What MakeHuman has behind the lips is left out (crowd_layout.INSIDE). `inside` puts back what shows between them of a mouth
that speaks: the dark, and the edge of the upper teeth. Those come out only as the jaw drops.
"""
import gzip
import os

import numpy as np

from crowd_layout import FACE_AT, FIXED, HAIR, PLAIN, SKIN_LAYER, skin_place

LID, BALL, MOUTH, BROW = 2, 3, 4, 5
STEP = 0.00015, 0.00025  # what one step of a byte is, of the first way and of the second (m); 128 is none
JAW = 0.3  # how much of MakeHuman's wide open mouth a speaking one opens at most
LEAST = 0.0002  # who goes less than this stays where it is (m)
POINTS = 19158  # of MakeHuman's body, with all that hangs on it
SHAPES = {"shut": ("eye-left-closure", "eye-right-closure"), "jaw": ("mouth-open",), "smile": ("mouth-corner-puller",), "brow": ("eyebrows-left-up", "eyebrows-right-up")}
DARK, MAW = 10, 14  # of the slots of tools/crowd.py: lashes, and the inside of a mouth


def shapes():
    """MakeHuman's expressions, the way of each of its body's points in each (m, the page's axes)."""
    from bl_ext.blender_org.mpfb.services.locationservice import LocationService
    out = {}
    for name, files in SHAPES.items():
        way = out[name] = np.zeros((POINTS, 3))
        for f in files:
            with gzip.open(os.path.join(LocationService.get_mpfb_data("targets"), "expression", "units", "caucasian", f + ".target.gz"), "rt") as lines:
                for line in lines:
                    if line.strip() and not line.startswith("#"):
                        i, *d = line.split()
                        way[int(i)] += [0.1 * float(x) for x in d]
    out["jaw"] *= JAW
    return out


def bound(path, ways):
    """The same for the points of something that is worn: each goes with the body's that it is bound to."""
    out, on = [], False
    with open(path, encoding="utf-8") as lines:
        for line in lines:
            p = line.split()
            if on and p and p[0].lstrip("-").isdigit():
                out.append({k: d[int(p[0])] if len(p) < 6 else sum(float(w) * d[int(i)] for i, w in zip(p[:3], p[3:6])) for k, d in ways.items()})
            elif on and p:
                break
            on = on or p[:1] == ["verts"]
    return {k: np.array([x[k] for x in out]) for k in ways}


def page(co):
    """Blender's axes to the page's."""
    return np.array([(p.x, p.z, -p.y) for p in co])


def rims(faces):
    """The edges of a surface, as sets of the points that hang together."""
    seen = {}
    for f in faces:
        for a, b in zip(f, [*f[1:], f[0]]):
            k = (min(a, b), max(a, b))
            seen[k] = seen.get(k, 0) + 1
    of = {}
    for (a, b), n in seen.items():
        if n == 1:
            mine = of.get(a, {a}) | of.get(b, {b})
            for v in mine:
                of[v] = mine
    return [sorted(s) for s in {id(s): s for s in of.values()}.values()]


def ball(p):
    """The middle and the size of the ball that these points lie on; the bulge over the iris is left out of it."""
    use = np.ones(len(p), bool)
    for _ in range(4):
        x = np.linalg.lstsq(np.c_[2 * p[use], np.ones(use.sum())], (p[use] ** 2).sum(1), rcond=None)[0]
        mid, size = x[:3], np.sqrt(x[3] + x[:3] @ x[:3])
        off = np.linalg.norm(p - mid, axis=1) - size
        use = off < max(0.0003, 1.5 * np.abs(off[use]).mean())
    return mid, size


def at_x(line, x):
    """A line of points ordered by x, at these places: every column of it."""
    return np.stack([np.interp(x, line[:, 0], line[:, k]) for k in range(line.shape[1])], 1)


class Face:
    """The face of a figure made by crowd.person and laid on its skeleton by crowd.fit. `big`: how much larger its head is than MakeHuman's."""

    def __init__(self, got, skin, pack, brows, big, name=""):
        b = got["body"]
        ways = {k: d * big for k, d in shapes().items()}
        self.layer = SKIN_LAYER[skin]
        self.at = page(b["co"])
        self.ways = {k: d[b["was"]] for k, d in ways.items()}
        self.eyes = [ball(p[p[:, 0] * s > 0]) for p in [page(got["eyes"]["co"])] for s in (1, -1)]
        self.worn = {}
        for part, path in (("lashes", "eyelashes/eyelashes01/eyelashes01"), ("brows", f"eyebrows/{brows}/{brows}")):
            mine = bound(os.path.join(pack, path + ".mhclo"), ways)
            self.worn[part] = page(got[part]["co"]), {k: d[got[part]["was"]] for k, d in mine.items()}
        # The skin that shows, by where it lies in its picture (the page's way: v down).
        self.faces, tri, tex = [], [], []
        for f, u in zip(b["faces"], b["uv"]):
            at = skin_place(u)
            if at is None:
                continue
            self.faces.append(f)
            for k in range(1, len(f) - 1):
                tri.append((f[0], f[k], f[k + 1]))
                tex.append([(at[i][0], 1 - at[i][1]) for i in (0, k, k + 1)])
        tri, tex = np.array(tri), np.array(tex)
        moves = sum(np.linalg.norm(d, axis=1) for d in self.ways.values()) > 1e-6
        mine = moves[tri].any(1)
        self.tri, self.tex = tri[mine], tex[mine]
        self.rims = [r for r in rims(self.faces) if moves[r].mean() > 0.5]
        self.meet(name)
        self.mouth = None

    def cut(self, faces, x):
        """Where an upright plane at `x` cuts these faces: the points (page's axes) and the way each goes to shut."""
        out = []
        for f in faces:
            p, d = self.at[f], self.ways["shut"][f]
            t = p[:, 0] - x
            for i in range(len(f)):
                j = (i + 1) % len(f)
                if (t[i] <= 0) != (t[j] <= 0):
                    k = t[i] / (t[i] - t[j])
                    out.append([*(p[i] + (p[j] - p[i]) * k), *(d[i] + (d[j] - d[i]) * k)])
        return np.array(out)

    def meet(self, name):
        """Lets the lids down just as far as brings them on the lower ones, which stay where they are."""
        said = []
        for mid, size in self.eyes:
            near = np.linalg.norm(self.at - mid, axis=1) < 2.6 * size
            faces = [f for f in self.faces if near[f].all()]
            wide, open_, goes = [], [], []
            for x in mid[0] + size * np.linspace(-0.35, 0.55, 9):
                q = self.cut(faces, x)
                q = q[q[:, 2] > mid[2] + 0.55 * size]
                lid = q[q[:, 4] < 0.5 * q[:, 4].min()]
                edge = lid[(lid[:, 1] + lid[:, 4]).argmin()]
                low = q[(np.abs(q[:, 3:]).max(1) < 0.0003) & (q[:, 1] < edge[1] - 0.002)][:, 1].max()
                wide.append(edge[1] - low)
                open_.append(edge[1] + edge[4] - low)
                goes.append(-edge[4])
            more = 1 + (np.mean(open_) + 0.0004) / np.mean(goes)
            for at, way in ((self.at, self.ways["shut"]), (self.worn["lashes"][0], self.worn["lashes"][1]["shut"])):
                way[np.linalg.norm(at - mid, axis=1) < 2.6 * size] *= more
            said.append(f"{1000 * np.mean(wide):.1f} mm open, shut to {1000 * min(open_):.1f}..{1000 * max(open_):.1f}, x {more:.2f}")
        print(f"  face {name}: {'; '.join(said)}")

    def inside(self):
        """What shows between the lips: (points, Blender's axes; faces; each face's place, high for the dark and low for the teeth), none of it seen while they are shut."""
        eye = (self.eyes[0][0] + self.eyes[1][0]) / 2
        rim = min(self.rims, key=lambda r: abs(self.at[r].mean(0)[0]) + abs(self.at[r].mean(0)[1] - eye[1] + 0.07))
        p, jaw, smile = self.at[rim], self.ways["jaw"][rim], self.ways["smile"][rim]
        fall = np.linalg.norm(jaw, axis=1)
        low = fall > 0.5 * fall.max()
        ends = [int(np.argmin(p[:, 0])), int(np.argmax(p[:, 0]))]
        lines = []
        for part in (~low, low):
            part = part.copy()
            part[ends] = True
            line = np.c_[p, jaw, smile][part]
            lines.append(line[np.argsort(line[:, 0])])
        half = (p[:, 0].max() - p[:, 0].min()) / 2
        at, faces, places, ways = [], [], [], []

        def strip(x, rows, place, aside=0.0):
            first, n = len(at), len(x)
            for line, up, back, more in rows:  # `more`: how much further down it goes than that lip as the jaw drops
                got = at_x(lines[line], x)
                at.extend(got[:, :3] + np.c_[np.zeros(n) + aside, up, -back])
                ways.extend(np.c_[got[:, 3], got[:, 4] - more, got[:, 5:9]])
            for i in range(n - 1):
                faces.append([first + i, first + i + 1, first + n + i + 1, first + n + i])
                places.append(place)

        def deep(k):  # how far behind the lips: close to them by the corners, or whoever stands beside someone looks past it
            return 0.0004 + 0.0056 * (1 - k ** 2) ** 2

        # The dark goes on behind the cheeks: from aside you look past a corner.
        k = np.r_[-1, np.linspace(-1, 1, 9), 1]
        up, back, aside = 0.0003 + 0.0032 * (1 - k ** 6), deep(k), np.zeros(11)
        up[[0, -1]], back[[0, -1]], aside[[0, -1]] = 0.003, 0.0015, (-0.005, 0.005)
        strip(k * half, ((1, -up, back, 0), (0, up, back, 0)), 1.0, aside)
        # The edge of the teeth is a line of its own, lowest in the middle, whatever way the lip goes over it.
        k = np.linspace(-0.72, 0.72, 7)
        lip, mid = (at_x(lines[0], x) for x in (k * half, np.zeros(1)))
        edge = mid[0, 1] + mid[0, 4] - 0.0042 + 0.0042 * k ** 2
        strip(k * half, ((0, np.full(7, 0.0004), 0.55 * deep(k), lip[:, 1] + 0.0004 + lip[:, 4] - edge), (0, np.full(7, 0.005), 0.55 * deep(k), 0)), 0.0)
        self.mouth = np.array(at), np.array(ways)
        return [(x, -z, y) for x, y, z in at], faces, places

    def mouth_in(self, F):
        """That on a figure's parts (`crowd.Mesh`)."""
        co, faces, places = self.inside()
        F.add(co, [{"Head": 1} for _ in co], faces, [[(0.5, v)] * 4 for v in places], MAW, PLAIN)

    def of(self, pos, tex, kind):
        """Of a finished mesh (its points as `crowd.arrays` has them): the numbers of the points that take part, and seven bytes each."""
        n = len(pos)
        what, a, b = np.zeros(n, np.uint8), np.zeros((n, 3)), np.zeros((n, 3))
        slot, layer = kind[:, 0], kind[:, 1]

        def lids(i, shut, brow=None):
            goes = np.linalg.norm(shut, axis=1) > LEAST
            j = i[goes]
            what[j], a[j] = LID, shut[goes]
            b[j] = pos[j] - np.array([self.eyes[int(x < 0)][0] for x in pos[j][:, 0]]).reshape(-1, 3)
            if brow is not None:
                goes = ~goes & (np.linalg.norm(brow, axis=1) > LEAST)
                what[i[goes]], a[i[goes]] = BROW, brow[goes]

        # The skin, by its place in the picture: where a point was thinned away its neighbours have taken it over.
        low, high = self.tex.min((0, 1)) - 0.001, self.tex.max((0, 1)) + 0.001
        i = np.nonzero((slot == 0) & (layer == self.layer) & (tex >= low).all(1) & (tex <= high).all(1))[0]
        t0, e1, e2 = self.tex[:, 0], self.tex[:, 1] - self.tex[:, 0], self.tex[:, 2] - self.tex[:, 0]
        det = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
        ok = np.abs(det) > 1e-12
        found, share = np.full(len(i), -1), np.zeros((len(i), 3))
        for k, j in enumerate(i):
            d = tex[j] - t0
            u = np.where(ok, (d[:, 0] * e2[:, 1] - d[:, 1] * e2[:, 0]) / np.where(ok, det, 1), -9)
            v = np.where(ok, (e1[:, 0] * d[:, 1] - e1[:, 1] * d[:, 0]) / np.where(ok, det, 1), -9)
            out = np.minimum(np.minimum(u, v), 1 - u - v)
            best = int(out.argmax())
            if out[best] > -0.06:  # a hair's breadth outside: the picture's places are rounded
                w = np.clip([1 - u[best] - v[best], u[best], v[best]], 0, 1)
                found[k], share[k] = best, w / w.sum()
        i, found, share = i[found >= 0], found[found >= 0], share[found >= 0]
        way = {k: np.einsum("nc,ncd->nd", share, d[self.tri[found]]) for k, d in self.ways.items()}
        lids(i, way["shut"], way["brow"])
        goes = (what[i] == 0) & ((np.linalg.norm(way["jaw"], axis=1) > LEAST) | (np.linalg.norm(way["smile"], axis=1) > LEAST))
        what[i[goes]], a[i[goes]], b[i[goes]] = MOUTH, way["jaw"][goes], way["smile"][goes]

        def nearest(mine, of):
            far = np.linalg.norm(pos[mine][:, None] - of[None], axis=2)
            return far.argmin(1), far.min(1)

        x0, y0, size = FACE_AT["lash"]
        i = np.nonzero((slot == DARK) & (layer == self.layer))[0]
        if len(i):
            lids(i, self.worn["lashes"][1]["shut"][nearest(i, self.worn["lashes"][0])[0]])
        i = np.nonzero((slot == HAIR) & (layer == self.layer))[0]
        if len(i):
            way = self.worn["brows"][1]["brow"][nearest(i, self.worn["brows"][0])[0]]
            goes = np.linalg.norm(way, axis=1) > LEAST
            what[i[goes]], a[i[goes]] = BROW, way[goes]
        i = np.nonzero((slot == FIXED) & (layer == self.layer))[0]
        for side, (mid, _) in zip((1, -1), self.eyes):
            j = i[pos[i][:, 0] * side > 0]
            what[j], b[j] = BALL, pos[j] - mid
        if self.mouth:
            i = np.nonzero((slot == MAW) & (layer == PLAIN))[0]
            if len(i):
                which, far = nearest(i, self.mouth[0])
                i, which = i[far < 0.0004], which[far < 0.0004]
                what[i], a[i], b[i] = MOUTH, self.mouth[1][which, :3], self.mouth[1][which, 3:]
        i = np.nonzero(what)[0]
        put = np.c_[what[i], np.clip(np.round(a[i] / STEP[0]) + 128, 0, 255), np.clip(np.round(b[i] / STEP[1]) + 128, 0, 255)].astype(np.uint8)
        return i.astype(np.uint16 if n < 65536 else np.uint32), put
