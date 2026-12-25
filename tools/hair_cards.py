"""Strips of loose hair on people's heads, over the smooth cap that MakeHuman's hair is.

    blender -b -P tools/hair_cards.py -- <a figure without them.glb> <out.glb> <hair, such as short02>

tools/everyday.py calls `grow` for each figure it writes; run by itself it does the same to a finished file, to try a
haircut in seconds. As games make hair: hundreds of narrow strips, each a lock with a see-through edge (tools/hair_strands.py
draws them), lie in layers along the way the hair falls, from under its surface to a little over it, so that the light runs
along the strands and the outline ends in tips instead of a smooth line.

A cropped head (`Cropped`) is measured from its middle: the skull is what a line from there meets first. The haircut says for
each place on it how thick the hair lies, how long it is and which way it goes; the cap itself goes down onto the skull,
dark: what shows between the locks. A ponytail (`pony`) keeps its cap, a little fuller; the locks run over it to the tie.
"""
import heapq
import json
import math
import os
import struct
import sys

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from crowd_layout import HAIR, HAIR_AT, SKIN_LAYER, SOLID, STRANDS, lock_at  # noqa: E402

SKIN, DARK = 0, 10  # colour slots of tools/crowd.py
THICK, LOOSE, SHORT, COMBED = 0, 8, 16, 24  # the first cell of each row of the picture (tools/hair_strands.py)


def step(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def unit(v):
    return v / max(1e-9, np.linalg.norm(v))


def octa(v):
    """A way in two bytes (an octahedron folded open), as web/src/net/hairLook.ts reads it."""
    v = v / np.abs(v).sum()
    x, y = v[0], v[1]
    if v[2] < 0:
        x, y = (1 - abs(v[1])) * (1 if v[0] >= 0 else -1), (1 - abs(v[0])) * (1 if v[1] >= 0 else -1)
    return int(round((x * 0.5 + 0.5) * 255)), int(round((y * 0.5 + 0.5) * 255))


def coarse(bind):
    """How a place moves with the bones, its weights in steps of 1/32: a head has a few dozen ways then, not hundreds."""
    joints, w = bind[0], np.round(np.asarray(bind[1], float) / 8) * 8
    w[np.argmax(w)] += 255 - w.sum()
    order = np.argsort(-w, kind="stable")
    return (*(int(joints[i]) if w[i] else 0 for i in order), *(int(w[i]) for i in order))


class Noise:
    """Smooth, by place: which way a lock leans together with its neighbours."""

    def __init__(self, seed):
        self.g = np.random.default_rng(seed).uniform(-1, 1, (32, 32, 32))

    def __call__(self, p, per):
        q = np.asarray(p) / per + 100.0
        i = np.floor(q).astype(int)
        f = q - i
        f = f * f * (3 - 2 * f)
        s = 0.0
        for c in range(8):
            o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
            s += self.g[tuple((i + o) % 32)] * np.prod(np.where(o == 1, f, 1 - f))
        return s


class Line:
    """A hairline as it is seen from the side, (z, y) from the nape round the ear to the middle of the forehead."""

    def __init__(self, at):
        self.at = np.array(at, float)
        z1, y1 = at[-1]
        z0, y0 = at[0]
        self.round = np.array([*at, (z1 + 0.2, y1 + 0.03), (z1 + 0.2, 2.0), (z0 - 0.2, 2.0), (z0 - 0.2, y0)])

    def __call__(self, s):
        """How far inside the hair a place is, in metres; under 0 on bare skin."""
        p = np.array([s[2], s[1]])
        a, b = self.at[:-1], self.at[1:]
        t = np.clip(((p - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)[:, None]
        far = np.linalg.norm(a + (b - a) * t - p, axis=1).min()
        a, b = self.round, np.roll(self.round, -1, 0)
        up = (a[:, 1] > p[1]) != (b[:, 1] > p[1])
        cross = up & (p[0] < (b[:, 0] - a[:, 0]) * (p[1] - a[:, 1]) / np.where(b[:, 1] == a[:, 1], 1, b[:, 1] - a[:, 1]) + a[:, 0])
        return far if cross.sum() % 2 else -far


class Head:
    """A figure (tools/crowd.py `arrays`) while its hair is made: what it has, and the locks that come to it."""

    def __init__(self, mesh, share, seed):
        self.pos, self.nor, self.tex, self.kind, self.jo, self.we, self.col, idx = (np.array(a) for a in mesh)
        self.tri = idx.reshape(-1, 3)
        layer, slot = self.kind[self.tri[:, 0], 1], self.kind[self.tri[:, 0], 0] % 16
        self.hair = np.isin(layer, sorted({v[0] for v in HAIR_AT.values()})) & (slot == HAIR)
        self.skin = np.isin(layer, list(SKIN_LAYER.values())) & (slot == SKIN)
        self.drop = np.zeros(len(self.tri), bool)
        self.bald = np.zeros(len(self.tri), bool)  # skin where none grows
        self.sky = self.col[:, 0].astype(float) / 255  # as it was before any of this
        self.share, self.wider = share, share ** -0.5  # a lighter copy has so many of the locks, and wider ones
        self.rnd, self.noise = np.random.default_rng(seed), Noise(seed)
        self.more = dict(pos=[], nor=[], tex=[], kind=[], jo=[], we=[], col=[], idx=[])  # single points and faces that come to it
        self.locks = []
        self.frame = None  # what brought it to the head its cut was made on (tools/hair_cuts.py)

    made = property(lambda self: len(self.locks))

    def lock(self, rows, wide, cell, at, depth=1.0, full=1.0, end=0.85, sky=None, root=None, tones=(60, 195), down=None):
        """One strip. `rows`: (place, the head's outward side there, across the strip: longer where it is wider) from root to
        tip; `at`: the point (or one for each row) whose bones it follows, or the bones and their weights; `depth`: 0 under
        the others, 1 on top; `full`: 0 lies flat between its neighbours, 1 is a tuft of its own; `sky`: how much of it it
        sees (or for each row), if not as much as that point did; `root`: how much darker it is there; `tones`: between which
        its own tone lies (of 1 to 252); `down`: how far down its picture each row is, if not evenly."""
        flip, tone, mine = self.rnd.random() < 0.5, int(self.rnd.integers(*tones)), []
        for r, (p, n, w) in enumerate(rows):
            q = r / (len(rows) - 1)
            v = at[r] if isinstance(at, (list, tuple)) else at
            bind = v if isinstance(v, np.ndarray) else np.stack([self.jo[v], self.we[v]])
            dark = (1 - (0.3 + 0.35 * full if root is None else root) * (1 - min(1.0, q / 0.6))) * (1 - (0.16 + 0.22 * full) * (1 - depth))
            light = sky[r] if isinstance(sky, (list, np.ndarray)) else sky or max(0.5, self.sky[v])
            mine.append((p, n, w, bind, int(255 * min(1, light * dark)), q if down is None else down[r], 0))
        self.locks.append((cell, flip, tone, full, end, wide, mine))

    def strip(self, lock, m):
        """The points and faces of a lock, as web/src/net/hairLocks.ts makes them in the page for who has only its middle line."""
        first = len(self.pos) + len(m["pos"])
        cell, flip, tone, full, end, wide, rows = lock
        u0, v0, u1, v1 = lock_at(cell)
        if flip:
            u0, u1 = u1, u0
        last = len(rows) - 1
        for r, (p, n, w, bind, light, down, group) in enumerate(rows):
            f = unit(rows[min(r + 1, last)][0] - rows[max(r - 1, 0)][0])
            half = wide / 2 * (1.0 if r / last < 0.8 else end)
            face = unit(np.cross(f, w))
            face = face if face @ n > 0 else -face
            for sd in (-1, 1):
                m["pos"].append(p + w * half * sd)
                m["nor"].append(unit(n * (1 - 0.3 * full) + face * 0.3 * full + w * sd * min(0.32, 0.6 * full)))
                m["tex"].append((u0 if sd < 0 else u1, v0 + (v1 - v0) * down))
                m["kind"].append((HAIR + 16 * group, STRANDS))
                m["jo"].append(bind[0])
                m["we"].append(bind[1])
                m["col"].append((light, *octa(f), tone))
            if r:
                i = first + r * 2
                m["idx"] += [i - 2, i - 1, i, i - 1, i + 1, i]

    def spots(self, faces, many, tries=6):
        """Places spread evenly over those faces of the figure, `many` of them (a number for each face), until as many locks
        are made: the face, the place, one of its corners."""
        T, rnd = self.tri[faces], self.rnd
        count = int(many.sum() * self.share)
        if not count:
            return
        order, end = np.cumsum(many) / many.sum(), self.made + count
        for k in range(count * tries):
            t = min(int(np.searchsorted(order, (k + rnd.random()) / count if k < count else rnd.random())), len(T) - 1)
            u, v = rnd.random(2)
            if u + v > 1:
                u, v = 1 - u, 1 - v
            a, b, c = self.pos[T[t]]
            yield faces[t], a + (b - a) * u + (c - a) * v, int(T[t][int(rnd.integers(3))])
            if self.made >= end:
                return

    def under(self, points, light, ways):
        """The cap that lies under the locks, in one even tone, its hair running as theirs does."""
        self.kind[points] = HAIR, STRANDS
        self.tex[points] = SOLID[:2]
        for v, w in zip(points, ways):
            self.col[v] = int(255 * min(1, self.sky[v] * light)), *octa(w), 127

    def area(self, faces):
        a, b, c = (self.pos[self.tri[faces][:, i]] for i in range(3))
        return np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2

    def bare(self, tri, slot):
        """Which of those faces cast shade on the head: not what a villager may wear over it (a hat, a scarf)."""
        s = slot[tri[:, 0]]
        return (s < 16) | (s == 31) | (s >= 16 * 9) if self.frame else np.ones(len(tri), bool)

    def mesh(self, locks=True):
        """All of it as one mesh, the locks too (or without them: `packed`)."""
        all_ = {k: list(v) for k, v in self.more.items()}
        for lock in self.locks:
            self.strip(lock, all_)
        old = self.tri[~self.drop]
        faces = lambda m: np.concatenate([old, np.array(m["idx"], np.int64).reshape(-1, 3)])
        put = lambda a, k, m: np.concatenate([a, np.array(m[k], dtype=a.dtype).reshape(-1, a.shape[1])])
        pos, nor, tri, col = put(np.round(self.pos * 8192) / 8192, "pos", all_), put(self.nor, "nor", all_), faces(all_), self.col
        near = self.skin[~self.drop] & (pos[old[:, 0], 1] > 1.55)
        if self.frame:  # a villager's hair may hang over the shoulders
            solid = self.bare(tri, put(self.kind, "kind", all_)[:, 0])
            low = min([1.55] + [r[0][1] for k in self.locks for r in k[-1]]) - 0.04
            near = near | (solid[:len(old)] & ~self.hair[~self.drop] & (pos[old[:, 0], 1] > low))
            tri = tri[solid]
        head = np.unique(old[near])
        col[head, 0] = np.round(255 * sky(pos, nor, tri, head))  # the skin was measured under the old hair
        m = all_ if locks else self.more
        pos, nor, tri = put(np.round(self.pos * 8192) / 8192, "pos", m), put(self.nor, "nor", m), faces(m)
        if self.frame:
            pos, nor = np.round(self.frame.here(pos) * 8192) / 8192, nor @ self.frame.a.T
            nor /= np.maximum(1e-9, np.linalg.norm(nor, axis=1, keepdims=True))
        out = [pos.astype(np.float32), nor.astype(np.float32), put(self.tex, "tex", m), put(self.kind, "kind", m), put(self.jo, "jo", m), put(self.we, "we", m), put(col, "col", m)]
        used, back = np.unique(tri, return_inverse=True)  # the points no face has any more go
        return (*[x[used] for x in out], back.reshape(-1).astype(np.uint32))

    def slim(self, most):
        """Takes places out of the locks, the least missed first, until all of them together have `most` triangles or fewer."""
        heap, ready, left = [], [], sum(len(k[-1]) - 1 for k in self.locks)

        def missed(i, k):
            """How far off the lock is, at worst, without its place `k`: in metres, all that a place says counted in."""
            what, along, before, after = ready[i]
            a, b = before[k], after[k]
            t = ((along[a + 1:b] - along[a]) / max(1e-9, along[b] - along[a]))[:, None]
            return float(np.linalg.norm(what[a + 1:b] - what[a] * (1 - t) - what[b] * t, axis=1).max())

        for i, (*_, wide, rows) in enumerate(self.locks):
            p, n, w = (np.array([r[k] for r in rows], float) for k in range(3))
            along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
            joints = sorted({int(j) for r in rows for j in r[3][0]})
            moves = np.array([[sum(int(x) for j, x in zip(*r[3]) if j == b) for b in joints] for r in rows]) / 255
            light, down, press = (np.array([f(r) for r in rows], float)[:, None] for f in (lambda r: r[4] / 255, lambda r: r[5], lambda r: max(0, r[6] - 9) * 0.006))
            what = np.concatenate([p, w * wide / 2, n * 0.004, light * 0.004, down * along[-1] * 0.1, moves * 0.02, press], 1) * (0.4 + light.mean())
            ready.append((what, along, list(range(-1, len(rows) - 1)), list(range(1, len(rows) + 1))))
            heap += [(missed(i, k), i, k) for k in range(1, len(rows) - 1)]
        heapq.heapify(heap)
        gone = set()
        while left * 2 > most and heap:
            far, i, k = heapq.heappop(heap)
            if (i, k) in gone:
                continue
            now = missed(i, k)
            if now > far + 1e-9:  # its neighbours have gone since
                heapq.heappush(heap, (now, i, k))
                continue
            before, after = ready[i][2:]
            before[after[k]], after[before[k]] = before[k], after[k]
            gone.add((i, k))
            left -= 1
        self.locks = [(*lock, [r for k, r in enumerate(rows) if (i, k) not in gone]) for i, (*lock, rows) in enumerate(self.locks)]
        return left * 2

    def packed(self):
        """The mesh without its locks, and those as `crowd.write` puts them in the file: of each only its middle line, a
        quarter of what the finished strips take. The page makes them (web/src/net/hairLocks.ts, which says how it reads this)."""
        binds, first, line, place, small = {}, [], [], [], []
        size = self.frame.size if self.frame else 1.0
        for cell, flip, tone, full, end, wide, rows in self.locks:
            line.append((len(rows), cell + 32 * flip, tone, round(255 * full), round(255 * end)))
            first.append(round(wide * size * 40000))
            p, n, w = (np.array([r[k] for r in rows], float) for k in range(3))
            if self.frame:
                p, n, w = self.frame.here(p), n @ self.frame.a.T, w @ self.frame.b / size
            p = np.round(p * 8192).astype(int)
            place.append(np.diff(p, axis=0, prepend=np.zeros((1, 3), int)))
            here = []
            for r, a, b in zip(rows, n, w):
                bind = binds.setdefault(coarse(r[3]), len(binds))
                here.append((*octa(a), *octa(b), min(255, round(160 * float(np.linalg.norm(b)))), r[4], round(255 * r[5]), bind, r[6]))
            small.append(np.diff(np.array(here), axis=0, prepend=np.zeros((1, 9), int)) % 256)
        if len(binds) > 256:
            raise SystemExit(f"{len(binds)} ways to move with the bones: more than a byte")
        place, small = np.concatenate(place), np.concatenate(small)
        raw = np.array(first, "<u2").tobytes() + place.T.astype("<i2").tobytes() + np.array(line, np.uint8).T.tobytes() + small.T.astype(np.uint8).tobytes()
        return self.mesh(False), dict(n=len(first), r=len(place), binds=[list(b) for b in binds], raw=raw)


def sky(pos, nor, tri, which, n=40):
    """How much of the sky those points see past the figure (as tools/crowd.py `shade`)."""
    tree = BVHTree.FromPolygons([Vector(p) for p in pos], [list(map(int, t)) for t in tri])
    dirs = []
    for i in range(n):
        y, a = 1 - 1.25 * (i + 0.5) / n, i * 2.399963
        r = math.sqrt(max(0, 1 - y * y))
        dirs.append(np.array([r * math.cos(a), y, r * math.sin(a)]))
    out = np.ones(len(which))
    for k, v in enumerate(which):
        tot = got = 0.0
        for d in dirs:
            w = float(d @ nor[v])
            if w <= 0.05:
                continue
            tot += w
            hit = tree.ray_cast(Vector(pos[v] + nor[v] * 0.003 + d * 0.002), Vector(d), 0.4)
            got += w * (1 if hit[0] is None else 0.75 * min(1, hit[3] / 0.4))
        out[k] = got / tot if tot else 0.5
    return out


class Cropped:
    """Short at the back and the sides, shorter still toward the hairline; longer on top and brushed forward to the left."""

    middle = np.array([0.0, 1.69, 0.065])
    line = Line([(-0.03, 1.594), (0.02, 1.600), (0.040, 1.612), (0.046, 1.640), (0.051, 1.672), (0.064, 1.682), (0.078, 1.674), (0.083, 1.645), (0.088, 1.632),
                 (0.101, 1.634), (0.107, 1.660), (0.116, 1.690), (0.127, 1.713), (0.141, 1.729), (0.153, 1.736), (0.166, 1.739)])
    # Of its locks on top: how thick they stand, their points, how far they wave to and fro, how far their ends come down
    # again, how many of them are the outermost, a few strands each, and how thick wide flat ones lie under them all.
    many, rows, curl, settle, loose, lining = 1.0, 6, 0.0, 0.0, 0.16, 0.0
    down = 0.0  # how thick the short fine ones stand on a bald crown (where `downy` says so)

    def __init__(self, h):
        faces = h.tri[h.skin & (h.pos[h.tri].mean(1)[:, 1] > 1.5)]
        self.tree = BVHTree.FromPolygons([Vector(p) for p in h.pos], [list(map(int, f)) for f in faces])
        a = math.radians(38)
        self.whorl = self.skull(self.middle + np.array([-0.012, math.cos(a) * 0.1, -math.sin(a) * 0.1]))[0]
        self.noise = h.noise

    def skull(self, p):
        """The point of the skull under (or over) `p`, seen from the head's middle, and its outward side."""
        d = unit(np.asarray(p) - self.middle)
        hit = self.tree.ray_cast(Vector(self.middle + d * 0.03), Vector(d), 0.3)
        if hit[0] is None:
            return None
        n = np.array(hit[1])
        n = n if n @ d > 0 else -n
        return np.array(hit[0]), unit(unit(n) + d)  # half the skin's own, half a ball's: no bumps

    def inside(self, s):
        """How far in from the hairline, which itself wanders a little: nobody's is drawn with a ruler."""
        return self.line(s) + 0.0022 * self.noise(s + 1, 0.007) + 0.0015 * self.noise(s + 2, 0.017)

    def top(self, s):
        """1 where the hair is long, 0 at the short sides, with a blend between."""
        return step(1.712, 1.757, s[1])

    def thick(self, s):
        d = self.line(s)
        return 0.0009 + 0.0026 * step(0, 0.025, d) + 0.004 * step(0.012, 0.055, d) + (0.0085 + 0.005 * step(0.05, 0.13, s[2])) * self.top(s)

    def long(self, s):
        return 0.024 + 0.014 * self.top(s) + 0.008 * step(0.1, 0.14, s[2]) * self.top(s)

    def uneven(self, s):
        return 0.2 + 0.2 * self.top(s) * step(0.1, 0.14, s[2])

    def dense(self, s):
        """More of them where they all point away from."""
        return 1 + 2.4 * math.exp(-(np.linalg.norm(s - self.whorl) / 0.022) ** 2)

    def way(self, s, n, wild=1.0):
        r = s - self.whorl
        far = np.linalg.norm(r)
        r = unit(r - n * (r @ n) + 1e-6)
        f = r + np.cross(n, r) * 1.1 * math.exp(-far / 0.028)
        top, front = self.top(s), step(0.04, 0.11, s[2])
        f = f + np.array([0.6 + 0.5 * self.noise(s + 3, 0.03), 0.0, 0.0]) * top * front
        side = step(0.055, 0.08, abs(s[0])) * (1 - top)
        f = f + np.array([0.0, -0.8, -0.35]) * side + np.array([0.0, -0.5, 0.0]) * (1 - top)
        a = wild * (0.42 * self.noise(s, 0.021) + 0.2 * self.noise(s + 7, 0.009))
        f = f - n * (f @ n)
        return unit(f * math.cos(a) + np.cross(n, f) * math.sin(a))


def cropped(h, cut=None):
    cut, rnd = cut or Cropped(h), h.rnd
    # The cap, onto the skull under a third of the hair, and not as far as the hairline: there the skin shows between the hairs.
    caps, keep, ways = np.unique(h.tri[h.hair]), set(), []
    for v in caps:
        hit = cut.skull(h.pos[v])
        if hit is None:
            ways.append(np.array([0.0, -1.0, 0.0]))
            continue
        s, n = hit
        if cut.line(s) > 0.009 - 0.005 * cut.top(s):
            keep.add(v)
        h.pos[v], h.nor[v] = s + n * max(0.0006, 0.3 * cut.thick(s)), n
        ways.append(cut.way(s, n, 0))
    if len(caps):  # (tools/hair_cuts.py makes its own)
        h.drop = h.hair & ~np.array([all(v in keep for v in t) if on else True for t, on in zip(h.tri, h.hair)])
        h.under(caps, 0.62, ways)

    def strip(p, at, long, wide, cell, low, high, n_rows, roll, wild, **more):
        """A strip along the way the hair goes there, from `low` to `high` over the skull (parts of the hair's thickness)."""
        s, n = cut.skull(p)
        rows, turn = [], rnd.uniform(0, 1.6) + 3 * cut.noise(s + 9, 0.03) if cut.curl else 0.0
        for r in range(n_rows):
            q = r / (n_rows - 1)
            f = cut.way(s, n, wild)
            w = unit(np.cross(n, f))
            wave = (w * math.sin(turn + 5.2 * q) + n * (0.6 + 0.6 * math.cos(turn + 5.2 * q))) * (cut.curl * min(1, q * 2) * high) if cut.curl else 0
            up = math.sin(min(1.0, q / 0.6) * math.pi / 2) * (1 - cut.settle * step(0.6, 1.0, q))
            rows.append((s + wave + n * (0.0008 + cut.thick(s) * (low + (high - low) * up)), n, w * math.cos(roll) + n * math.sin(roll)))
            nxt = cut.skull(s + f * long / (n_rows - 1))
            if nxt is None:
                return
            s, n = nxt
        h.lock(rows, wide, cell, at, **more)

    faces = np.flatnonzero(h.skin & ~h.bald & (h.pos[h.tri].mean(1)[:, 1] > 1.58))
    size, mid = h.area(faces), [cut.skull(h.pos[h.tri[f]].mean(0)) for f in faces]
    # The short hair, back and sides: strips with short hairs all over them, in layers. Sparse at the hairline, then ever more.
    # (Who has fewer and wider ones keeps narrow ones at the hairline, or its edge would show their ends.)
    edge = lambda d: 1 - step(0.004, 0.022, d)
    many = np.array([0 if m is None else a * 8.5 * (1 - cut.top(m[0])) * step(-0.012, 0.0, cut.line(m[0])) / (0.022 * 0.012) * (1 + (min(3, 1 / h.share) - 1) * edge(cut.line(m[0]))) for a, m in zip(size, mid)])
    for _, p, at in h.spots(faces, many):
        hit = cut.skull(p)
        d = -1 if hit is None else cut.inside(hit[0])
        # Its middle is where it lies: half of it on either side.
        f = cut.way(*hit) if hit else None
        if d < 0:
            continue
        long, depth = rnd.uniform(0.018, 0.026) * (0.6 + 0.4 * step(0.0, 0.02, d)), rnd.random()
        cell = SHORT + int(np.clip(rnd.normal(6.6 - 6.2 * step(-0.002, 0.009, d) + 1.4 * depth, 0.6), 0, 7))
        strip(hit[0] - f * long / 2, at, long, rnd.uniform(0.009, 0.014) * (1 + (h.wider - 1) * (1 - 0.8 * edge(d))), cell, 0.1 + 0.55 * depth, 0.3 + 0.8 * depth, 3, rnd.normal(0, 0.06), 0.5, depth=depth, full=0.03, end=1.0, root=0.0, tones=(108, 148))
    if cut.down:  # on a bald crown a few short fine ones all by themselves
        many = np.array([0 if m is None else a * cut.down * cut.downy(m[0]) / (0.022 * 0.012) for a, m in zip(size, mid)])
        for _, p, at in h.spots(faces, many):
            hit = cut.skull(p)
            if hit is None:
                continue
            f, long = cut.way(*hit), rnd.uniform(0.016, 0.026)
            strip(hit[0] - f * long / 2, at, long, rnd.uniform(0.009, 0.014), SHORT + int(rnd.integers(6, 8)), 0.2, 1.4, 3, rnd.normal(0, 0.06), 1.6, depth=0.9, full=0.1, root=0.0, end=1.0, tones=(120, 200))
    if cut.lining:
        many = np.array([0 if m is None else a * cut.lining * step(0.05, 0.6, cut.top(m[0])) * step(0.0, 0.008, cut.line(m[0])) / (0.024 * 0.036 * h.share) for a, m in zip(size, mid)])
        for _, p, at in h.spots(faces, many):
            hit = cut.skull(p)
            if hit is None or cut.inside(hit[0]) < 0.004:
                continue
            f, back_ = cut.way(*hit), min(0.018, cut.inside(hit[0]) - 0.004)
            end = cut.skull(hit[0] + f * (0.036 - back_))
            if end is None or cut.inside(end[0]) < 0.004:  # a wide blunt end on the forehead
                continue
            strip(hit[0] - f * back_, at, 0.036, rnd.uniform(0.020, 0.027), COMBED + int(rnd.integers(0, 4)), 0.06, 0.16, 3, rnd.normal(0, 0.03), 0.6, depth=0.1, full=0.05, end=1.0, root=0.0, tones=(90, 165), down=[0.12, 0.55, 1.0])
    # The top: locks, each over the next.
    many = np.array([0 if m is None else a * 4.6 * cut.many * step(0.02, 0.5, cut.top(m[0])) * step(-0.004, 0.004, cut.line(m[0])) * (1 + 0.7 * step(0.11, 0.14, m[0][2])) * cut.dense(m[0]) / (cut.long(m[0]) * 0.0095 * 0.7) for a, m in zip(size, mid)])
    for _, p, at in h.spots(faces, many):
        hit = cut.skull(p)
        if hit is None or cut.inside(hit[0]) < 0.0:
            continue
        s, t = hit[0], cut.top(hit[0])
        loose = rnd.random() < cut.loose  # the outermost, a few strands
        depth = rnd.random() ** 0.7 if not loose else 1.0
        cell = LOOSE + int(rnd.integers(0, 6)) if loose else THICK + int(min(7, rnd.integers(0, 6) + (2 if depth > 0.7 else 0)))
        lift = (0.45 + 0.6 * depth) * (rnd.uniform(1.0, 1.15) if loose else 1.0)
        strip(s, at, cut.long(s) * rnd.uniform(1 - cut.uneven(s), 1 + cut.uneven(s)), rnd.uniform(0.0075, 0.0125) * (0.85 if loose else 1.0) * h.wider, cell, 0.1, lift * rnd.uniform(0.92, 1.08), cut.rows, rnd.normal(0, 0.2), 1,
              depth=depth, full=0.35 + 0.45 * t, root=0.04 + 0.38 * t, tones=(50, 205) if t > 0.3 else (90, 165))


class Surface:
    """Part of a figure's skin or hair to lie on: its nearest point to a place, and which way is out there."""

    def __init__(self, pos, nor, tri):
        self.pos, self.nor, self.tri = pos, nor, tri
        self.tree = BVHTree.FromPolygons([Vector(p) for p in pos], [list(map(int, t)) for t in tri])

    def __call__(self, p):
        at, _, i, far = self.tree.find_nearest(Vector(p))
        t, at = self.tri[i], np.array(at)
        a, b, c = self.pos[t]
        n = np.cross(b - a, c - a)
        whole = max(1e-12, n @ n)
        u, v = (np.cross(c - b, at - b) @ n) / whole, (np.cross(a - c, at - c) @ n) / whole
        k = np.clip([u, v, 1 - u - v], 0, 1)
        return at, unit((self.nor[t] * k[:, None]).sum(0)), far, int(t[int(np.argmax(k))])


def pieces(h):
    """The hair's faces by which connected part of the mesh they are in, the biggest first."""
    own = np.flatnonzero(h.hair)
    key, same = {}, {}
    for v in np.unique(h.tri[own]):
        same[v] = key.setdefault(tuple(np.round(h.pos[v] * 4096).astype(int)), v)
    up = {v: v for v in same.values()}

    def root(v):
        while up[v] != v:
            up[v] = up[up[v]]
            v = up[v]
        return v
    for f in own:
        a, b, c = (same[v] for v in h.tri[f])
        up[root(b)] = root(a)
        up[root(c)] = root(a)
    part = np.array([root(same[h.tri[f][0]]) for f in own])
    return sorted((own[part == p] for p in set(part)), key=lambda f: -h.area(f).sum()), same


def pony(h):
    """Pulled back and tied: locks over the cap to the tie, a tail of its own, loose hairs along the hairline."""
    rnd, pos = h.rnd, h.pos
    parts, same = pieces(h)
    cap = next(f for f in parts if pos[h.tri[f]][..., 2].max() > 0.1)  # round the head; the others are strips on it, and the tail
    tail = np.unique(h.tri[np.concatenate([f for f in parts if pos[h.tri[f]][..., 1].min() < 1.45])])
    h.drop[h.hair] = True
    h.drop[cap] = False
    mine = np.unique(h.tri[cap])
    back = pos[mine][:, 2].min()
    tie = pos[mine][pos[mine][:, 2] < back + 0.012].mean(0)
    left = h.tri[~h.drop]
    h.sky[mine] = sky(pos, h.nor, left[h.bare(left, h.kind[:, 0])], mine)  # it was measured under those strips, which are gone

    # Its hairline: the edge of the mesh, but not where it goes into the tie.
    seen = {}
    for t in h.tri[cap]:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            k = tuple(sorted((same[a], same[b])))
            seen[k] = seen.get(k, 0) + 1
    edge = [k for k, n in seen.items() if n == 1 and np.linalg.norm(pos[k[0]] - tie) > 0.035]
    # The long way round, not a crack that fewer faces left in it.
    up = {v: v for k in edge for v in k}

    def root(v):
        while up[v] != v:
            v = up[v]
        return v
    for a, b in edge:
        up[root(b)] = root(a)
    way_round = {}
    for a, b in edge:
        way_round[root(a)] = way_round.get(root(a), 0) + np.linalg.norm(pos[a] - pos[b])
    edge = [k for k in edge if way_round[root(k[0])] > 0.12]
    round_it = [pos[a] + (pos[b] - pos[a]) * t for a, b in edge for t in np.arange(0, 1, 0.002 / max(0.002, np.linalg.norm(pos[b] - pos[a])))]
    rim = KDTree(len(round_it))
    for i, p in enumerate(round_it):
        rim.insert(Vector(p), i)
    rim.balance()
    inside = lambda p: rim.find(Vector(p))[2]

    # A little fuller than MakeHuman's, which lies as tight as a bathing cap.
    grown = {v: 0.0055 * step(0.004, 0.04, inside(pos[v])) * step(0.015, 0.05, np.linalg.norm(pos[v] - tie)) for v in mine}
    for v, d in grown.items():
        pos[v] = pos[v] + h.nor[v] * d
    # To lie on: the cap and the skin round it, but not the ears.
    near = Surface(pos, h.nor, h.tri[cap])
    skin = [f for f in np.flatnonzero(h.skin & (pos[h.tri[:, 0], 1] > 1.55)) if abs(pos[h.tri[f][0], 0]) < abs(near(pos[h.tri[f][0]])[0][0]) + 0.002]
    on = Surface(pos, h.nor, h.tri[np.r_[cap, skin]])
    far = lambda p: np.linalg.norm(p - tie)
    out = sorted({int(v) for f in set(np.flatnonzero(h.skin & (pos[h.tri[:, 0], 1] > 1.55))) - set(skin) for v in h.tri[f]})
    ears = KDTree(len(out))
    for v in out:
        ears.insert(Vector(pos[v]), v)
    ears.balance()

    def way(p, n, wild):
        f = tie - p
        f = unit(f - n * (f @ n))
        a = wild * (0.7 * h.noise(p, 0.03) + 0.3 * h.noise(p + 5, 0.011))
        return unit(f * math.cos(a) + np.cross(n, f) * math.sin(a))

    # The cap is what lies under it all; not as far as the hairline: there the skin shows between the hairs, itself in a
    # shade of theirs that is gone a finger's breadth further: the finest ones, too small for a lock.
    for v in np.unique(h.tri[skin]):
        q, _, off, _ = near(pos[v])
        d = inside(q)
        h.col[v, 1] = int(255 * (1 - (0.5 + 0.35 * step(0.002, 0.010, d) if d > 0.002 else 0.5 * (1 - step(0.0, 0.014, off)))))
    h.drop[cap] = [min(inside(pos[v]) for v in f) < 0.009 and far(pos[f[0]]) > 0.03 for f in h.tri[cap]]
    h.under(mine, 0.92, [way(pos[v], h.nor[v], 0) for v in mine])

    def combed(p, wide, cell, lift, wild, depth, tones, n_rows=9):
        """A lock from `p` all the way to the tie, narrower as they come together there."""
        rows, at = [], []
        p, n, _, v = on(p)
        for r in range(n_rows):
            f = way(p, n, wild * (1 - r / n_rows))
            rows.append((p + n * lift * (0.15 if r == 0 else 0.5 if r == 1 else 1.0), n, unit(np.cross(n, f)) * max(0.2, math.sin(min(math.pi / 2, far(p) / 0.1)))))
            at.append(v)
            left = max(0.0, far(p) - 0.006)
            p, n, _, v = on(p + f * (min(0.01, left / 3) if r == 0 else left * (1 + 1.6 * left) / max(1, n_rows - 1 - r)))
        if min(ears.find(Vector(p + w * (wide * h.wider * 0.5 * sd)))[2] for p, _, w in rows for sd in (-1, 0, 1)) < 0.0035:  # through an ear: no
            return
        h.lock(rows, wide * h.wider, cell, at, depth, 0.2, end=1.0, root=0.0, tones=tones, down=[0, *np.linspace(0.16, 1, n_rows - 1)])

    def stray(p, long, wide, cell, lift, wild, away, n_rows=5, full=0.4):
        """One that doesn't lie along: off the way to the tie by `away` (radians), its end standing `lift` off the head."""
        rows, at = [], []
        p, n, _, v = on(p)
        for r in range(n_rows):
            f = way(p, n, wild)
            f = unit(f * math.cos(away) + np.cross(n, f) * math.sin(away))
            rows.append((p + n * (0.0012 + lift * (r / (n_rows - 1)) ** 1.3), n, unit(np.cross(n, f))))
            at.append(v)
            p, n, _, v = on(p + f * long / (n_rows - 1))
        if min(ears.find(Vector(p + w * (wide * h.wider * 0.5 * sd)))[2] for p, _, w in rows for sd in (-1, 0, 1)) > 0.0035:
            h.lock(rows, wide * h.wider, cell, at, 1.0, full, root=0.0)

    long = np.array([np.linalg.norm(pos[b] - pos[a]) for a, b in edge])
    order = np.cumsum(long) / long.sum()

    def hairline(n):
        """`n` places evenly along it."""
        for k in range(n):
            a, b = edge[min(len(edge) - 1, int(np.searchsorted(order, (k + rnd.random()) / n)))]
            yield pos[a] + (pos[b] - pos[a]) * rnd.random()

    def back(p, d):
        q, n, _, _ = on(p)
        return q + way(q, n, 0) * d

    # Under: what grows on the head itself. Over it what comes from the hairline, all of it to the tie.
    area = h.area(cap)
    for _, p, _ in h.spots(cap, area * np.array([inside(pos[f].mean(0)) > 0.012 and far(pos[f].mean(0)) > 0.03 for f in h.tri[cap]]) * 2700):
        combed(p, rnd.uniform(0.013, 0.018), COMBED + int(rnd.integers(0, 4)), rnd.uniform(0.0006, 0.0014), 0.12, 0.6, (92, 164), 7)
    round_ = long.sum() * h.share
    for p in hairline(int(round_ / 0.0055)):
        combed(back(p, rnd.uniform(0.003, 0.018)), rnd.uniform(0.012, 0.017), COMBED + int(rnd.integers(0, 4)), rnd.uniform(0.001, 0.0022), 0.12, 0.8, (80, 176))
    for p in hairline(int(round_ / 0.005)):
        combed(back(p, rnd.uniform(-0.003, 0.012)), rnd.uniform(0.008, 0.013), COMBED + int(rnd.integers(4, 8)), rnd.uniform(0.0014, 0.0044), 0.22, 1.0, (56, 200))
    # No bare spot of the cap between them.
    lower = 0.0022 if h.share < 1 else 0  # how much further in it goes at the end
    for _ in range(4):
        points, quads = [], []
        for *_, wide, rows in h.locks:
            quads += [(i, i + 1, i + 3, i + 2) for i in range(len(points), len(points) + 2 * len(rows) - 2, 2)]
            points += [Vector(p + w * (wide * 0.45 * sd)) for p, _, w, *_ in rows for sd in (-1, 1)]
        tree, bare = BVHTree.FromPolygons(points, quads), []
        for _, p, _ in h.spots(cap, h.area(cap) * 26000):
            q, n, _, _ = on(p)
            if inside(q) > 0.012 and far(q) > 0.03 and tree.ray_cast(Vector(q + n * 0.02), Vector(-n), 0.0198 + lower)[0] is None and all(np.linalg.norm(q - b) > 0.009 for b in bare):
                bare.append(q)
        for q in bare:
            combed(back(q, -min(0.012, inside(q) - 0.002)), 0.016, COMBED + int(rnd.integers(0, 4)), 0.0012, 0.05, 0.75, (92, 164), 7)
        if not bare:
            break
    # What got away: along the hairline, and over the head.
    for p in hairline(int(110 * h.share)):
        stray(back(p, rnd.uniform(-0.003, 0.004)), rnd.uniform(0.01, 0.026), rnd.uniform(0.004, 0.007), LOOSE + int(rnd.integers(2, 8)), rnd.uniform(0.001, 0.004), 0.3, rnd.choice((-1, 1)) * rnd.uniform(0.1, 1.0), 4)
    for _, p, _ in h.spots(cap, area * 750):
        stray(p, rnd.uniform(0.03, 0.075), rnd.uniform(0.007, 0.012), LOOSE + int(rnd.integers(4, 8)), rnd.uniform(0.002, 0.007), 0.5, rnd.normal(0, 0.16))

    # A thin lock or two fallen out of it, before the ears.
    for sd in (-1, 1) if h.share == 1 else ():
        for k in range(4 if sd > 0 else 3):
            p = np.array([sd * 0.068, 1.705 - 0.010 * k, 0.098 - 0.005 * k])
            p, n, _, v = on(p)
            long, rows = rnd.uniform(0.08, 0.15), []
            curl, turn = rnd.uniform(0.003, 0.007), rnd.uniform(0, 6.28)
            for r in range(11):
                q = r / 10
                out = 0.002 + 0.010 * math.sin(min(1, q * 1.6) * math.pi / 2) + curl * q * math.sin(turn + 5.5 * q)
                rows.append((p + n * out + np.array([0, 0, curl * q * math.cos(turn + 5.5 * q)]), n, unit(np.cross(n, [0, -1, 0])) * (1 - 0.35 * q)))
                to = p + np.array([sd * 0.05 * (0.5 - q), -1, -0.12 + 0.3 * q]) * long / 10
                on_skin, n2, _, _ = on(to)
                p, n = np.array([sd * max(sd * to[0], sd * on_skin[0]), to[1], to[2]]), unit(n + n2)
            h.lock(rows, rnd.uniform(0.005, 0.009), LOOSE + int(rnd.integers(0, 6)), v, 1.0, 0.6, 0.7, 1.0, 0.1)

    # The tail: locks round a middle line, together at the tie, fullest at a third, thin at the end.
    q = pos[tail]
    y1, y0 = tie[1] + 0.004, q[:, 1].min()
    marks = np.linspace(y1, y0, 9)
    line = [tie + np.array([0, 0.004, 0.006])]
    for a, b in zip(marks[1:], marks[2:]):
        m = q[(q[:, 1] <= (a + marks[0]) / 2) & (q[:, 1] > b)] if len(line) == 1 else q[(q[:, 1] <= a + 0.012) & (q[:, 1] > b)]
        if len(m):  # a lighter copy may have none there
            line.append(np.array([m[:, 0].mean() * 0.6, a, (m[:, 2].min() + m[:, 2].max()) / 2]))
    line.append(np.array([line[-1][0] * 0.8, y0 - 0.01, line[-1][2] + 0.004]))
    line = np.array(line)
    line[1] = [line[1][0], tie[1] - 0.012, tie[2] - 0.018]  # out of the tie before it falls
    for _ in range(3):  # no corners in it
        line = np.concatenate([line[:1], np.stack([line[:-1] * 0.75 + line[1:] * 0.25, line[:-1] * 0.25 + line[1:] * 0.75], 1).reshape(-1, 3), line[-1:]])
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    mid = lambda s: np.array([np.interp(s * along[-1], along, line[:, c]) for c in range(3)])
    fat = lambda s: np.interp(s, (0, 0.07, 0.2, 0.4, 0.65, 0.88, 1.05), (0.010, 0.016, 0.027, 0.031, 0.028, 0.017, 0.006))
    wave = lambda s: np.array([0.004 * math.sin(6.5 * s), 0, 0.005 * math.sin(7.5 * s + 0.6)]) * step(0.05, 0.4, s)
    near = KDTree(len(tail))
    for v in tail:
        near.insert(Vector(pos[v]), int(v))
    near.balance()
    side = np.array([1.0, 0.0, 0.0])
    many = int(150 * h.share)
    for k in range(many):
        depth = (k + 0.5) / many  # from the middle outward
        turn, twist = rnd.uniform(0, 2 * math.pi), rnd.normal(0, 0.35)
        out = 0.25 + 0.75 * depth ** 0.6
        a, b = (0.0, rnd.uniform(0.6, 1.0)) if rnd.random() < 0.75 else (rnd.uniform(0.05, 0.3), rnd.uniform(0.75, 1.03))
        loose = depth > 0.88
        rows, at, n_rows = [], [], 9
        sway = rnd.normal(0, 0.12, 2)
        for r in range(n_rows):
            s = a + (b - a) * r / (n_rows - 1)
            m, f = mid(s), unit(mid(min(1, s + 0.05)) - mid(max(0, s - 0.05)))
            x = unit(side - f * (side @ f))
            y = np.cross(f, x)
            t = turn + twist * s + sway[0] * math.sin(3 * s + sway[1] * 9)
            n = x * math.cos(t) + y * math.sin(t)
            far = fat(s) * out * (1 + (0.22 if loose else 0.05) * math.sin(5 * s + k))
            rows.append((m + wave(s) + n * far, n, np.cross(n, f)))
            at.append(near.find(Vector(rows[-1][0]))[1])
        h.lock(rows, rnd.uniform(0.012, 0.018) * (0.7 if loose else 1) * h.wider, LOOSE + int(rnd.integers(0, 5)) if loose else THICK + int(rnd.integers(0, 8)), at, depth, 1.0, 0.6, 0.95, 0.3 if a == 0 else 0.0, (50, 205))

    if lower:  # wide locks over few faces: what lies under them has to lie lower
        for v in mine:
            pos[v] = pos[v] - h.nor[v] * lower * step(0.004, 0.016, inside(pos[v]))

    # The tie itself, a dark elastic.
    f = unit(mid(0.05) - mid(0))
    x = unit(side - f * (side @ f))
    y = np.cross(f, x)
    at, m, first = near.find(Vector(tie))[1], h.more, len(pos) + len(h.more["pos"])
    A, B = (14, 6) if h.share == 1 else (8, 4) if h.share > 0.3 else (6, 3)
    for i in range(A):
        for j in range(B):
            t, u = 2 * math.pi * i / A, 2 * math.pi * j / B
            r = x * math.cos(t) + y * math.sin(t)
            n = r * math.cos(u) + f * math.sin(u)
            m["pos"].append(mid(0.022) + r * 0.0130 + n * 0.0048)
            m["nor"].append(n)
            m["tex"].append((0.0, 0.0))
            m["kind"].append((DARK, -1))
            m["jo"].append(h.jo[at])
            m["we"].append(h.we[at])
            m["col"].append((200, 255, 255, 255))
            a, b, c, d = (first + (i + p) % A * B + (j + o) % B for p, o in ((0, 0), (1, 0), (0, 1), (1, 1)))
            m["idx"] += [a, b, c, b, d, c]


CUTS = {"short02": cropped, "ponytail01": pony}
FAR_TRIS = 3900  # a lighter copy's locks


def grow(hair, mesh, share=1.0, seed=3):
    """`mesh` and the locks that are its hair (`Head.packed`), where there is a cut for it: what `crowd.write` takes."""
    if hair not in CUTS:
        return (mesh,)
    h = Head(mesh, share, seed)
    CUTS[hair](h)
    if share < 1:
        h.slim(FAR_TRIS)
    print(f"  {hair}: {h.made} locks, {sum(2 * len(k[-1]) - 2 for k in h.locks)} triangles; the cap {int(h.hair.sum())} -> {int((h.hair & ~h.drop).sum())}")
    return h.packed()


def read(path):
    """A figure's meshes back from its file, as `crowd.write` takes them."""
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    j, buf = json.loads(raw[20:20 + n]), raw[28 + n:]
    sorts, wide = {5126: np.float32, 5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32}, dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)

    def get(i):
        a = j["accessors"][i]
        v, t, c = j["bufferViews"][a["bufferView"]], np.dtype(sorts[a["componentType"]]), wide[a["type"]]
        row = v.get("byteStride", c * t.itemsize)
        b = np.frombuffer(buf, np.uint8, row * a["count"], v["byteOffset"]).reshape(a["count"], row)
        return b[:, :c * t.itemsize].copy().view(t).reshape(a["count"], c)

    for node in j["nodes"]:
        p = j["meshes"][node["mesh"]]["primitives"][0]
        at = {k: get(i) for k, i in p["attributes"].items()}
        yield node["name"], node["extras"], (at["POSITION"], at["NORMAL"][:, :3] / np.float32(127), at["TEXCOORD_0"], at["TEXCOORD_1"].astype(np.float32), at["JOINTS_0"], at["WEIGHTS_0"], at["COLOR_0"], get(p["indices"]).reshape(-1).astype(np.uint32))


def main():
    import crowd

    src, dst, hair = sys.argv[sys.argv.index("--") + 1:][:3]
    meshes = []
    for name, extras, m in read(src):
        meshes.append((name, extras, *grow(hair, m, 0.28 if name.endswith("_mid") else 1.0)))
    crowd.write(dst, meshes)
    print("WROTE", dst, os.path.getsize(dst) // 1024, "KB")


if __name__ == "__main__":
    main()
