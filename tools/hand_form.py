"""MakeHuman's base hands, as Blender's MPFB add-on has them (`base.obj`, CC0): which points of a body are a hand's, how its
fingers lie, where on its nail a nail's point is. For tools/hand_paint.py (their picture) and tools/crowd.py (the figures).

Metres, y up, z ahead; the left hand is at +x. MakeHuman numbers its points the same in every body it makes.
"""
import functools
import glob
import os

import numpy as np

BASE = "extensions/*/mpfb/data/3dobjs/base.obj"
# The nails' points: from, to; the right hand has the same, MIRROR further.
MIRROR = -6668
NAILS = tuple((a, a + n) for n, at in ((12, (8736, 8928, 9120, 9312, 9434)), (3, (9490, 9529, 9568, 9607, 9646, 9685, 9724, 9763))) for a in at)


def base_file():
    for root in (os.path.join(os.environ.get("APPDATA", ""), "Blender Foundation", "Blender"), os.path.expanduser("~/.config/blender"), os.path.expanduser("~/Library/Application Support/Blender")):
        got = sorted(glob.glob(os.path.join(root, "*", BASE)))
        if got:
            return got[-1]
    raise SystemExit("hand_form: Blender's MPFB add-on isn't there (its base.obj is needed)")


def unit(v):
    return v / np.maximum(1e-12, np.linalg.norm(v, axis=-1, keepdims=True))


class Hand:
    """The left one. `faces`: corners as (point, its place in MakeHuman's picture); `at`: the joints; `nail`: a nail's points,
    each with where it lies on it, 0 to 1 across (to the thumb's side) and from the cuticle to the free edge."""

    def __init__(self, path=None):
        pts, vts, groups, g = [], [], {}, None
        for line in open(path or base_file(), encoding="utf-8"):
            p = line.split()
            if not p:
                continue
            if p[0] == "v":
                pts.append([float(x) * 0.1 for x in p[1:4]])
            elif p[0] == "vt":
                vts.append([float(x) for x in p[1:3]])
            elif p[0] == "g":
                g = groups.setdefault(p[1], [])
            elif p[0] == "f":
                g.append([[int(c.split("/")[0]) - 1, int(c.split("/")[1]) - 1] for c in p[1:]])
        self.pts, vts = np.array(pts), np.array(vts)
        self.at = {k[8:]: self.pts[sorted({c[0] for f in v for c in f})].mean(0) for k, v in groups.items() if k.startswith("joint-l-")}
        mine = [f for f in groups["body"] if all(self.pts[c[0]][0] > 0.37 and self.pts[c[0]][1] < 0.28 and 0.57 < vts[c[1]][0] < 0.765 and vts[c[1]][1] < 0.2 for c in f)]
        self.faces = [[(c[0], vts[c[1]]) for c in f] for f in mine]
        self.points = {c[0] for f in mine for c in f}
        nor = np.zeros_like(self.pts)
        for f in mine:
            a, b, c = (self.pts[f[i][0]] for i in (0, 1, 2))
            nor[[c[0] for c in f]] += np.cross(b - a, c - a)
        self.nor = unit(nor)
        nails = {v for a, b in NAILS for v in range(a, b)}
        self.fingers, self.nail = {}, {}
        ends = {k: self.at[f"finger-{k}-4"] for k in range(1, 6)}
        plates = {k: [] for k in ends}
        for f in self.faces:
            f = [c[0] for c in f]
            if all(v in nails for v in f):
                plates[min(ends, key=lambda k: np.linalg.norm(self.pts[f].mean(0) - ends[k]))].append(f)
        toward = self.at["finger-1-4"] - self.at["finger-5-4"]
        for k, plate in plates.items():
            J = [self.at[f"finger-{k}-{i}"] for i in (1, 2, 3, 4)]
            up = unit(np.mean([self.nor[f].mean(0) for f in plate], 0))
            way = unit(J[3] - J[2])
            way = unit(way - up * (way @ up))
            side = np.cross(way, up)
            side = side if side @ toward > 0 else -side
            v = sorted({v for f in plate for v in f})
            x, y = self.pts[v] @ side, self.pts[v] @ way
            self.nail.update({i: (float(a), float(b)) for i, a, b in zip(v, (x - x.min()) / np.ptp(x), (y - y.min()) / np.ptp(y))})
            self.fingers[k] = (J, up, plate)


@functools.lru_cache
def both(path=None):
    """The points of the left and of the right hand, and all the nails' points with their places on them."""
    h = Hand(path)
    return h.points, {v + MIRROR for v in h.points}, {**h.nail, **{v + MIRROR: q for v, q in h.nail.items()}}
