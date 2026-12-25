"""The inside of the village church put together: its floors, walls and vaults, the woodwork, the stairs in the tower, and every
thing in its place. Numbers only (numpy, no Blender).

The plan is tools/church_plan.py, the shapes tools/sparrenhof_kit.py, the furniture tools/church_things.py. What comes out is
lit by tools/church_inside.py (Blender) and written for the game by tools/church_pack.py, in the café's file format, so two
kinds of things come out here too:
- faces: floors, walls and vaults, large and smooth; their light goes on one picture (`charts` says where each lies on it);
- pieces: all else, with the light in their corners. A piece is built once and stands in one or more `places`.

Axes: (u, y, n) as (x, y, z): u along the church to the choir, y over the model's ground, n to the north. A thing's front looks
to -n at turn 0, to the choir at 90.
"""
import json
import math

import numpy as np

import church_plan as plan
import church_things as things
import sparrenhof_things as inn
from church_things import door_leaf, moulded, panelled, scroll, turned
from sparrenhof_kit import MATS, Kit, Palette, curve, ears, unit

ROOMS = ["nave", "transept", "choir", "sacn", "sacs", "porch", "tower"]          # each its own meshes in the game
# Where each room is seen from for what shines in it (u, y, n), and the box its walls make (u, n, foot, height).
SEEN = {
    "nave": ((-5.6, 2.2, 0.0), (-13.68, 1.04, -4.775, 4.775, 0.3, 9.0)), "transept": ((4.43, 2.4, 1.6), (1.04, 7.82, -7.8, 7.8, 0.3, 9.0)),
    "choir": ((9.9, 2.7, 0.9), (7.82, 13.83, -2.95, 2.95, 0.78, 9.2)), "sacn": ((11.0, 2.4, 5.4), (8.48, 13.8, 3.67, 7.65, 0.78, 3.95)),
    "sacs": ((11.0, 2.4, -5.4), (8.48, 13.8, -7.65, -3.67, 0.78, 3.95)), "porch": ((-15.6, 1.9, 0.0), (-17.96, -13.9, -1.07, 1.07, 0.3, 3.05)),
    "tower": ((-15.9, 6.2, -1.3), (-17.96, -13.9, -2.02, 2.02, 0.3, 15.4)),
}

# The rooms' own faces: colour (the light that bounces off takes it), pattern (web/src/world/churchLook.ts), roughness.
FACES = {
    "wall": ("#e8e1d0", "plaster", 0.88, 0), "vault": ("#ece6d8", "plaster", 0.9, 0), "wainscot": ("#54412f", "boards_wall", 0.42, 0),
    "floor_nave": ("#454b4f", "tile_church", 0.2, 0), "floor_carpet": ("#741715", "cloth", 0.98, 0), "floor_sacristy": ("#83503c", "tile_quarry", 0.42, 0),
    "brick_lime": ("#cfc7b6", "brick_limed", 0.85, 0), "porch_wall": ("#d3cab6", "plaster_used", 0.86, 0), "porch_ceiling": ("#d6cfbf", "plaster", 0.9, 0),
    "stair_boards": ("#695743", "boards_wall", 0.65, 0), "tower_ceiling": ("#5d4733", "boards_ceiling", 0.8, 0), "stained": ("#ffffff", "stained", 0.12, 0),
}
MATS.update(FACES)
WAINSCOT = 1.45                                 # how high the nave's and the transept's wooden band goes
GREY = "altar_grey"                             # the arches, the ribs and the cornices


# ---------------------------------------------------------------- the lines of the vaults, the same for all that meets them
def _rounds(v, half):
    """An arc (tools/church_plan.py) as points (across, height), `half` of them a side, evenly round."""
    h, foot, top = v
    r, c = plan.segment(h, foot, top)
    a = math.asin(h / r)
    t = np.linspace(-a, a, 2 * half + 1)
    return np.stack([r * np.sin(t), c + r * np.cos(t)], 1)


NAVE_L = _rounds(plan.NAVE_V, 12)
CHOIR_L = _rounds(plan.CHOIR_V, 9)
# The transept's profile at the same heights, so the ribs' corners are the same for the vaults on both their sides.
_r, _c = plan.segment(*plan.TR_V)
TR_L = np.array([(math.copysign(math.sqrt(max(_r * _r - (y - _c) ** 2, 0.0)), n) if abs(n) > 1e-9 else 0.0, y) for n, y in NAVE_L])
TR_L[0, 0], TR_L[-1, 0] = -plan.TR_V[0], plan.TR_V[0]


def arch(half, spring, top, n, mid=0.0):
    """The points over an arched opening, from its left springing to its right one."""
    rise = top - spring
    r = (half * half + rise * rise) / (2 * rise)
    a = math.asin(min(1.0, half / r)) if rise <= half + 1e-9 else math.pi - math.asin(half / r)
    t = np.linspace(-a, a, n + 1)
    out = np.stack([mid + r * np.sin(t), top - r + r * np.cos(t)], 1)
    out[0], out[-1] = (mid - half, spring), (mid + half, spring)
    return out


def hole(a0, a1, lo, hi, line=None):
    """An opening in a wall: from a0 to a1 along it, `lo` its foot, `hi` its flat head or `line` the points of its arch."""
    line = np.array([(a0, hi), (a1, hi)]) if line is None else np.asarray(line)
    return dict(a0=a0, a1=a1, lo=lo, line=line)


class Rooms:
    def __init__(self, low=False):
        self.low = low
        self.palette = Palette()
        self.faces, self.charts = [], []
        self.pieces, self.places = {}, []
        self.panes, self.through = [], []
        self.shell()
        self.windows()
        self.tower_shell()
        self.trim()
        self.loft()
        self.doorways()
        self.stairs()
        self.furniture()
        self.openings()
        self.pieces = {n: k for n, k in self.pieces.items() if k.groups}
        self.places = [p for p in self.places if p["piece"] in self.pieces]

    # ------------------------------------------------------------ faces
    def chart(self, room, w, h, fine=1.0):
        self.charts.append(dict(room=room, w=float(w), h=float(h), fine=fine))
        return len(self.charts) - 1

    def face(self, room, mat, P, N, uv, chart, at, F):
        P, N, F = np.asarray(P, float), unit(np.asarray(N, float)), np.asarray(F, int).reshape(-1, 3)
        if N.ndim == 1:
            N = np.tile(N, (len(P), 1))
        c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        keep = np.linalg.norm(c, axis=1) > 1e-9
        F, c = F[keep], c[keep]
        wrong = (c * N[F].sum(axis=1)).sum(axis=1) < 0
        F[wrong] = F[wrong][:, ::-1]
        self.faces.append(dict(room=room, mat=self.palette(mat), P=P, N=N, uv=np.asarray(uv, float), chart=chart, at=np.asarray(at, float), F=F))

    def flat(self, room, mat, y, us, ns, keep=lambda u, n: True, down=False, fine=1.0):
        """A level floor (or a ceiling, `down`) over the lines us and ns, without the cells `keep` says no to."""
        us, ns = sorted(us), sorted(ns)
        c = self.chart(room, us[-1] - us[0], ns[-1] - ns[0], fine)
        at = np.array([(u, n) for u in us for n in ns])
        F = []
        for i in range(len(us) - 1):
            for j in range(len(ns) - 1):
                if keep((us[i] + us[i + 1]) / 2, (ns[j] + ns[j + 1]) / 2):
                    q = i * len(ns) + j
                    F += [(q, q + 1, q + len(ns) + 1), (q, q + len(ns) + 1, q + len(ns))]
        self.face(room, mat, [(u, y, n) for u, n in at], (0, -1 if down else 1, 0), at + 30, c, at - (us[0], ns[0]), F)

    def wall(self, room, axis, at, sign, a0, a1, foot, top, holes=(), bands=((99, "wall"),), cuts=(), fine=1.0):
        """An upright wall along `axis` ("u" or "n") from a0 to a1, at `at` across it, looking along `sign` across it. `foot`: a
        height or a function of the place along it. `top`: a height or the points (along, height) of a line. `bands`: (up to
        this height, of this)."""
        line = np.array([(a0, top), (a1, top)]) if np.isscalar(top) else np.asarray(top)
        low = foot if callable(foot) else lambda a: foot
        cut = sorted({round(float(a), 6) for a in [a0, a1, *cuts, *line[:, 0], *[p for h in holes for p in h["line"][:, 0]]] if a0 - 1e-6 <= a <= a1 + 1e-6})
        up = lambda l, a: float(np.interp(a, l[:, 0], l[:, 1]))
        strips = []                                                     # (from, to, foot at both ends, head at both ends, material)
        for p, q in zip(cut, cut[1:]):
            m = (p + q) / 2
            f = low(m)
            spans, lo = [], (f, f)
            for h in sorted((h for h in holes if h["a0"] < m < h["a1"]), key=lambda h: h["lo"]):
                if h["lo"] > lo[0] + 1e-4:
                    spans.append((lo, (h["lo"], h["lo"])))
                lo = (max(lo[0], up(h["line"], p)), max(lo[1], up(h["line"], q)))
            spans.append((lo, (up(line, p), up(line, q))))
            for lo, hi in spans:
                for upto, mat in bands:
                    if min(hi) <= upto + 1e-6 or upto > 90:
                        if max(hi[0] - lo[0], hi[1] - lo[1]) > 1e-4:
                            strips.append((p, q, lo, hi, mat))
                        break
                    if upto > max(lo) + 1e-4:
                        strips.append((p, q, lo, (upto, upto), mat))
                        lo = (upto, upto)
        # Every height at which a strip beside has a corner is a corner of this one too: no hairlines between them.
        marks = {}
        for p, q, lo, hi, _ in strips:
            marks.setdefault(p, set()).update((round(lo[0], 6), round(hi[0], 6)))
            marks.setdefault(q, set()).update((round(lo[1], 6), round(hi[1], 6)))
        y0 = min(min(s[2]) for s in strips)
        c = self.chart(room, a1 - a0, max(max(s[3]) for s in strips) - y0, fine)
        n = (0, 0, sign) if axis == "u" else (sign, 0, 0)
        by = {}
        for p, q, lo, hi, mat in strips:
            left = [lo[0], *[y for y in sorted(marks[p]) if lo[0] + 1e-5 < y < hi[0] - 1e-5], hi[0]]
            right = [lo[1], *[y for y in sorted(marks[q]) if lo[1] + 1e-5 < y < hi[1] - 1e-5], hi[1]]
            pts, F, i, j = [(p, y) for y in left] + [(q, y) for y in right], [], 0, 0
            r = len(left)
            while i < len(left) - 1 or j < len(right) - 1:
                if j == len(right) - 1 or (i < len(left) - 1 and left[i + 1] < right[j + 1]):
                    F.append((i, r + j, i + 1))
                    i += 1
                else:
                    F.append((i, r + j, r + j + 1))
                    j += 1
            g = by.setdefault(mat, [[], [], 0])
            g[1] += [tuple(v + g[2] for v in t) for t in F]
            g[0] += pts
            g[2] += len(pts)
        for mat, (pts, F, _) in by.items():
            pts = np.array(pts)
            P = [(a, y, at) if axis == "u" else (at, y, a) for a, y in pts]
            self.face(room, mat, P, n, pts + 30, c, pts - (a0, y0), F)

    def tunnel(self, room, mat, line, axis, q0, q1, inside, fine=1.0, cuts=()):
        """What a line (across, height) sweeps from q0 to q1 along `axis`: the sides of an opening, a vault. `inside`: a point
        (across, height) it looks to. Corners sharper than 35 degrees stay sharp."""
        line = np.asarray(line, float)
        seg = np.diff(line, axis=0)
        ln = np.linalg.norm(seg, axis=1)
        nor = np.stack([-seg[:, 1], seg[:, 0]], 1) / ln[:, None]
        mid = (line[:-1] + line[1:]) / 2
        nor *= np.where(((np.asarray(inside, float) - mid) * nor).sum(1) < 0, -1, 1)[:, None]
        run = np.concatenate([[0], np.cumsum(ln)])
        qs = sorted({q0, q1, *cuts})
        c = self.chart(room, run[-1], qs[-1] - qs[0], fine)
        P, N, A, F = [], [], [], []
        for i in range(len(seg)):
            for end in (0, 1):
                j = i + (1 if end else -1)
                n = nor[i]
                if 0 <= j < len(seg) and nor[i] @ nor[j] > 0.82:
                    n = nor[i] + nor[j]
                for q in qs:
                    a, y = line[i + end]
                    P.append((q, y, a) if axis == "u" else (a, y, q))
                    N.append((0, n[1], n[0]) if axis == "u" else (n[0], n[1], 0))
                    A.append((run[i + end], q - qs[0]))
            k = len(P) - 2 * len(qs)
            for j in range(len(qs) - 1):
                F += [(k + j, k + j + 1, k + len(qs) + j + 1), (k + j, k + len(qs) + j + 1, k + len(qs) + j)]
        A = np.array(A)
        self.face(room, mat, P, N, A[:, ::-1] + 30, c, A, F)

    def shell(self):
        p = plan
        w, e, s, n = p.NAVE
        fl = p.FL
        loft = p.LOFT_ARCH
        t0, t1, ts, tn = p.TRANSEPT
        bands = ((WAINSCOT, "wainscot"), (99, "wall"))
        niche = p.NICHE
        nh, nm = (niche["n1"] - niche["n0"]) / 2, (niche["n0"] + niche["n1"]) / 2
        # The nave: its floor runs on in the niches and under the doors.
        self.flat("nave", "floor_nave", fl, (niche["u0"], w, e), (s, -niche["n1"], -niche["n0"], niche["n0"], niche["n1"], n), lambda u, m: u > w or niche["n0"] < abs(m) < niche["n1"])
        for side in (1, -1):
            self.wall("nave", "u", side * n, -side, w, e, fl, p.NAVE_V[1], self.openings_of(side, "nave"), bands, fine=0.85)
        west = [hole(-p.PORTAL["n"], p.PORTAL["n"], fl, p.PORTAL["top"]), hole(p.TOWER_DOOR["n0"], p.TOWER_DOOR["n1"], fl, p.TOWER_DOOR["top"]),
                hole(-loft["half"], loft["half"], p.LOFT, 0, arch(loft["half"], loft["spring"], loft["top"], 14))]
        for side in (1, -1):
            west.append(hole(side * nm - nh, side * nm + nh, fl, 0, arch(nh, niche["spring"], niche["top"], 12, side * nm)))
        self.wall("nave", "n", w, 1, s, n, fl, NAVE_L, west, bands, fine=0.85)
        for side in (1, -1):
            line = arch(nh, niche["spring"], niche["top"], 12, side * nm)
            self.wall("nave", "n", niche["u0"], 1, side * nm - nh, side * nm + nh, fl, line, bands=bands)
            self.tunnel("nave", "wall", [(line[0][0], fl), *line, (line[-1][0], fl)], "u", niche["u0"], w, (side * nm, 2.0))
        self.tunnel("nave", "vault", NAVE_L, "u", w, e, (0, 5.0), 0.5)
        # The transept: its arms' barrel vault, and the four cells over the crossing, which end on the ribs.
        step = p.STEP_U[0]
        self.flat("transept", "floor_nave", fl, (t0, step), (ts, -p.PLATFORM_N, p.PLATFORM_N, tn))
        for side in (1, -1):
            a, b = sorted((side * p.PLATFORM_N, side * tn))
            self.flat("transept", "floor_nave", p.STEP1, (step, t1), (a, b))
            a, b = sorted((side * n, side * tn))
            self.wall("transept", "n", t0, 1, a, b, fl, p.TR_V[1], bands=bands, fine=0.85)
            line = TR_L + (p.CROSS, 0)
            self.wall("transept", "u", side * tn, -side, t0, t1, lambda u: fl if u < step else p.STEP1, line, self.openings_of(side, "transept"), bands, (step,), 0.85)
        a = p.ARCH
        arc = arch(a["half"], a["spring"], a["top"], 22)
        top = np.concatenate([[(ts, p.TR_V[1])], NAVE_L, [(tn, p.TR_V[1])]])
        self.wall("transept", "n", t1, -1, ts, tn, p.STEP1, top, [hole(-a["half"], a["half"], 0.0, 0, arc)], bands, fine=0.85)
        self.crossing()
        self.riser("transept", "floor_nave", "n", step, -1, (ts, -p.PLATFORM_N, p.PLATFORM_N, tn), fl, p.STEP1)
        # The choir: its platform reaches into the transept.
        q, c0, c1 = p.PLATFORM_N, p.CHOIR_R[0], p.CHOIR_R[1]
        self.flat("choir", "floor_nave", p.STEP1, (step, p.STEP_U[1]), (-q, q))
        self.flat("choir", "floor_carpet", p.STEP2, (p.STEP_U[1], p.STEP_U[2]), (-q, q))
        an = p.ALTAR_N
        self.flat("choir", "floor_carpet", p.CHOIR, (p.STEP_U[2], c0, p.ALTAR_U[0], c1), (-p.CHOIR_R[3], -q, -an, an, q, p.CHOIR_R[3]), lambda u, m: abs(m) < q if u < c0 else abs(m) > an or u < p.ALTAR_U[0])
        self.riser("choir", "floor_carpet", "n", p.STEP_U[1], -1, (-q, q), p.STEP1, p.STEP2)
        self.riser("choir", "floor_carpet", "n", p.STEP_U[2], -1, (-q, q), p.STEP2, p.CHOIR)
        self.flat("choir", "floor_carpet", p.ALTAR1, p.ALTAR_U, (-an, an))
        self.flat("choir", "floor_carpet", p.ALTAR, (p.ALTAR_U[1], c1), (-an, an))
        self.riser("choir", "floor_carpet", "n", p.ALTAR_U[0], -1, (-an, an), p.CHOIR, p.ALTAR1)
        self.riser("choir", "floor_carpet", "n", p.ALTAR_U[1], -1, (-an, an), p.ALTAR1, p.ALTAR)
        for side in (1, -1):
            self.riser("choir", "altar_grey", "u", side * q, side, (p.STEP_U[1], p.STEP_U[2]), p.STEP1, p.STEP2)
            self.riser("choir", "altar_grey", "u", side * q, side, (p.STEP_U[2], t1), p.STEP1, p.CHOIR)
            self.riser("choir", "floor_carpet", "u", side * an, side, p.ALTAR_U, p.CHOIR, p.ALTAR1)
            self.riser("choir", "floor_carpet", "u", side * an, side, (p.ALTAR_U[1], c1), p.CHOIR, p.ALTAR)
            door = hole(p.SAC_DOOR["u0"], p.SAC_DOOR["u1"], p.CHOIR, p.SAC_DOOR["top"])
            self.wall("choir", "u", side * p.CHOIR_R[3], -side, c0, c1, p.CHOIR, p.CHOIR_V[1], [door, *self.openings_of(side, "choir")])
            room = "sacn" if side > 0 else "sacs"
            d0, d1, h = p.SAC_DOOR["u0"], p.SAC_DOOR["u1"], p.SAC_DOOR["top"]
            a, b = sorted((side * p.CHOIR_R[3], side * p.SAC[2]))
            # The way through the wall is the choir's: its door hangs at the far end, and one sees up to it when it is shut.
            self.tunnel("choir", "wall", [(d0, p.CHOIR), (d0, h), (d1, h), (d1, p.CHOIR)], "n", a, b, ((d0 + d1) / 2, 1.8))
            self.flat("choir", "floor_sacristy", p.CHOIR, (d0, d1), (a, b))
            u0, u1, m0, m1 = p.SAC
            a, b = sorted((side * m0, side * m1))
            self.flat(room, "floor_sacristy", p.CHOIR, (u0, u1), (a, b), fine=0.7)
            self.flat(room, "vault", p.SAC_TOP, (u0, u1), (a, b), down=True, fine=0.4)
            self.wall(room, "u", side * m0, side, u0, u1, p.CHOIR, p.SAC_TOP, [door], fine=0.6)
            self.wall(room, "u", side * m1, -side, u0, u1, p.CHOIR, p.SAC_TOP, self.openings_of(side, "sacristy"), fine=0.6)
            self.wall(room, "n", u0, 1, a, b, p.CHOIR, p.SAC_TOP, fine=0.6)
            self.wall(room, "n", u1, -1, a, b, p.CHOIR, p.SAC_TOP, self.openings_of("e", "sacristy", side), fine=0.6)
        self.wall("choir", "n", c0, 1, p.CHOIR_R[2], p.CHOIR_R[3], p.CHOIR, CHOIR_L, [hole(-a_h, a_h, 0.0, 0, arc) for a_h in (p.ARCH["half"],)], fine=0.6)
        self.wall("choir", "n", c1, -1, p.CHOIR_R[2], p.CHOIR_R[3], p.CHOIR, CHOIR_L)
        self.tunnel("choir", "wall", [(-q, p.CHOIR), *arc, (q, p.CHOIR)], "u", t1, c0, (0, 5.0))
        self.tunnel("choir", "vault", CHOIR_L, "u", c0, c1, (0, 6.0), 0.5)

    def riser(self, room, mat, axis, at, sign, cuts, y0, y1):
        """A step's upright side."""
        self.wall(room, axis, at, sign, min(cuts), max(cuts), y0, y1, bands=((99, mat),), cuts=cuts)

    def crossing(self):
        """The vaults over the transept: seen from below two barrels that cut through each other."""
        p = plan
        t0, t1, ts, tn = p.TRANSEPT
        n = p.NAVE[3]
        for (line, r_c, mine, across) in ((NAVE_L, p.NAVE_V, TR_L, "u"), (TR_L, p.TR_V, NAVE_L, "n")):
            _, c = p.segment(*r_c)
            run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
            for side in (-1, 1):
                rib = side * np.abs(mine[:, 0])
                ends = [np.full(len(line), side * p.TR_V[0])] if across == "u" else [np.full(len(line), side * n), np.full(len(line), side * tn)]
                cols = [rib, *ends]
                off = p.CROSS if across == "u" else 0.0
                P, N, A, F = [], [], [], []
                for q in cols:
                    for (a, y), s, b in zip(line, run, q):
                        P.append((b + off, y, a) if across == "u" else (a + p.CROSS, y, b))
                        N.append((0, c - y, -a) if across == "u" else (-a, c - y, 0))
                        A.append((s, abs(b)))
                k = len(line)
                for j in range(len(cols) - 1):
                    for i in range(k - 1):
                        q = j * k + i
                        F += [(q, q + 1, q + k + 1), (q, q + k + 1, q + k)]
                A = np.array(A)
                self.face("transept", "vault", P, N, A[:, ::-1] + 30, self.chart("transept", run[-1], abs(cols[-1][0]), 0.5), A, F)

    # ------------------------------------------------------------ the windows
    @staticmethod
    def inner(w):
        """A window's opening in the wall's inner face: half its width, its sill, its springing, its crown."""
        half = w["w"] / 2 + w["splay"]
        rise = w["rise"] * half / (w["w"] / 2)
        crown = w["z0"] + w["h"] + 0.6 * w["splay"]
        return half, w["z0"] - {"nave": 0.24, "transept": 0.24, "choir": 0.15, "sacristy": 0.06, "tower": 0.0}[w["kind"]], crown - rise, crown

    def openings_of(self, side, kind, half=0):
        side = {1: "n", -1: "s"}.get(side, side)
        out = []
        for w in plan.WINDOWS:
            if w["kind"] == kind and w["side"] == side and (not half or w["at"] * half > 0):
                h, sill, spring, crown = self.inner(w)
                out.append(hole(w["at"] - h, w["at"] + h, sill, 0, arch(h, spring, crown, 12 if kind == "tower" else 8, w["at"])))
        return out

    def windows(self):
        """Their slanting sides, the glass (its picture tools/church_glass.py), the iron bars that hold it, and for the game
        where the sun and the sky come in."""
        p = plan
        bars = {}
        for i, w in enumerate(p.WINDOWS):
            side = w["side"]
            sg = {"n": 1, "s": -1}.get(side, 0)
            room = {"sacristy": "sacn" if (sg or w["at"]) > 0 else "sacs", "tower": "tower"}.get(w["kind"], w["kind"])
            along_u = side in "ns"
            out = sg if along_u else 1 if side == "e" else -1
            face, glass = (w["face"] * out, w["glass"] * out) if along_u else (w["face"], w["glass"])
            at = lambda a, y, q: (a, y, q) if along_u else (q, y, a)
            h, sill, spring, crown = self.inner(w)
            n = 12 if w["kind"] == "tower" else 8
            near, far = arch(h, spring, crown, n, w["at"]), arch(w["w"] / 2, w["z0"] + w["h"] - w["rise"], w["z0"] + w["h"], n, w["at"])
            line0 = np.concatenate([[(near[0][0], sill)], near, [(near[-1][0], sill)]])
            line1 = np.concatenate([[(far[0][0], w["z0"])], far, [(far[-1][0], w["z0"])]])
            if abs(glass - face) > 0.05:
                self.reveal(room, line0, line1, face, glass, at, w["at"])
            ring = line1 if _turns_left(line1) else line1[::-1]
            y0 = w["z0"]
            left = ring[:, 0] - w["at"] + w["w"] / 2                        # along the glass as one sees it from inside
            if along_u != (out > 0):
                left = w["w"] - left
            self.panes.append(dict(room=room, window=i, P=np.array([at(a, y, glass - out * 0.012) for a, y in ring]), N=np.array(at(0, 0, -out), float), at=np.stack([left, ring[:, 1] - y0], 1), F=ears(ring)))
            if w["kind"] != "tower":
                k = bars.setdefault(room, self.own("bars", room))
                rows = 3 if w["kind"] == "sacristy" else max(2, round(w["h"] / 0.483 / 2) * 2)
                step = w["h"] / rows
                for j in range(1, rows + 1):
                    y = y0 + step * j
                    if y < spring + 0.1 - w["splay"]:
                        a, b = at(w["at"] - w["w"] / 2, y - 0.009, glass - out * 0.098), at(w["at"] + w["w"] / 2, y + 0.009, glass - out * 0.08)
                        k.box(*(q for i in range(3) for q in sorted((a[i], b[i]))), "iron", r=0)

    def reveal(self, room, line0, line1, q0, q1, at, mid):
        """The slanting sides between the opening in the wall and the smaller one at the glass."""
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line0, axis=0), axis=1))])
        deep = abs(q1 - q0)
        inside = np.array(at(mid, float(line0[:, 1].mean()), q0))
        P0, P1 = np.array([at(a, y, q0) for a, y in line0]), np.array([at(a, y, q1) for a, y in line1])
        n = unit(np.cross(P0[1:] - P0[:-1], P1[:-1] - P0[:-1]))
        n *= np.where(((inside - P0[:-1]) * n).sum(1) < 0, -1, 1)[:, None]
        P, N, A, F = [], [], [], []
        for i in range(len(n)):
            for end in (0, 1):
                j = i + (1 if end else -1)
                m = n[i] + n[j] if 0 <= j < len(n) and n[i] @ n[j] > 0.82 else n[i]
                P += [P0[i + end], P1[i + end]]
                N += [m, m]
                A += [(run[i + end], 0), (run[i + end], deep)]
            k = 4 * i
            F += [(k, k + 1, k + 3), (k, k + 3, k + 2)]
        self.face(room, "wall", P, N, np.array(A) + 30, self.chart(room, run[-1], deep, 0.9), A, F)
        P = [P0[0], P0[-1], P1[-1], P1[0]]                                  # the sill, sloping in
        w = float(np.linalg.norm(P0[-1] - P0[0]))
        slope = float(np.linalg.norm(P1[0] - P0[0]))
        A = np.array([(0, 0), (w, 0), (w, slope), (0, slope)])
        m = np.cross(P[1] - P[0], P[3] - P[0])
        self.face(room, "wall", P, m * np.sign(m[1]), A + 30, self.chart(room, w, slope, 0.9), A, [(0, 1, 2), (0, 2, 3)])

    # ------------------------------------------------------------ the tower
    def tower_shell(self):
        p = plan
        x0, x1, n0, n1 = p.TW
        fl, under = p.FL, p.LOFT - 0.35
        ph, wall = p.PORCH_N, ((99, "brick_lime"),)
        # The porch: between its partitions, under a boarded ceiling.
        self.flat("porch", "floor_nave", fl, (-18.02, x0, x1, p.WEST), (-ph, -p.PORTAL["n"], p.PORTAL["n"], ph), lambda u, m: u < x1 or abs(m) < p.PORTAL["n"])
        self.flat("porch", "porch_ceiling", under, (x0, x1), (-ph, ph), down=True, fine=0.7)
        # Its boards from above, for who climbs past them; they lie over the partitions' heads too, and under the flight along the north wall.
        self.flat("tower", "tower_ceiling", under + 0.012, (x0, p.LOW_N, x1), (-ph - p.PART, ph + p.PART, n1), lambda u, m: m < ph or u < p.LOW_N, fine=0.5)
        panel = ((WAINSCOT, "wainscot"), (99, "porch_wall"))
        for side in (1, -1):
            self.wall("porch", "u", side * ph, -side, x0, x1, fl, under, bands=panel)
        self.wall("porch", "n", x0, 1, -ph, ph, p.FRONT["top"], under, bands=((99, "porch_wall"),))
        self.wall("porch", "n", x1, -1, -ph, ph, fl, under, [hole(-p.PORTAL["n"], p.PORTAL["n"], fl, p.PORTAL["top"])], panel)
        q = p.PORTAL
        self.tunnel("nave", "wall", [(-q["n"], fl), (-q["n"], q["top"]), (q["n"], q["top"]), (q["n"], fl)], "u", x1, p.WEST, (0, 1.8))      # its doors hang on the porch's side
        # The stairs' foot and the shaft over it, in limewashed brick.
        d = p.TOWER_DOOR
        mid = (d["n0"] + d["n1"]) / 2
        self.flat("tower", "floor_nave", fl, (x1 - 0.02, p.WEST), (d["n0"], d["n1"]))
        self.tunnel("tower", "wall", [(d["n0"], fl), (d["n0"], d["top"]), (d["n1"], d["top"]), (d["n1"], fl)], "u", x1, p.WEST, (mid, 1.5))
        south = -ph - p.PART
        self.wall("tower", "u", south, -1, x0, x1, fl, under + 0.012, bands=((99, "stair_boards"),), fine=0.6)
        cx = -15.93                                                          # the tower's middle (tools/church.py TW_CX)
        belfry = lambda m: hole(m - 0.41, m + 0.41, 13.3, 0, arch(0.41, 14.46, 14.87, 8, m))
        deep = 0.043                                                         # as far as the outside's brick comes (tools/church.py IN)
        bells = [belfry(m) for m in (-0.63, 0.63)]
        shaft = lambda m: fl if m < south else under
        self.wall("tower", "n", x0, 1, n0, n1, shaft, 15.4, [*self.openings_of("w", "tower"), *bells], wall, (south,), 0.38)
        loft = p.LOFT_ARCH
        exit_ = p.ROOF_EXIT
        east = [hole(d["n0"], d["n1"], fl, d["top"]), hole(-loft["half"], loft["half"], p.LOFT, 0, arch(loft["half"], loft["spring"], loft["top"], 14)), hole(-exit_["n"], exit_["n"], exit_["z0"], exit_["top"])]
        self.wall("tower", "n", x1, -1, n0, n1, shaft, 15.4, east, wall, (south,), 0.38)
        sides = [belfry(cx + m) for m in (-0.63, 0.63)]
        slits = {1: [], -1: []}                                              # open slits in the flanks, a view for who climbs past
        for w in p.SLITS:
            side, a, b = 1 if w["side"] == "n" else -1, w["at"] - w["w"] / 2, w["at"] + w["w"] / 2
            slits[side].append(hole(a, b, w["z0"], w["z1"]))
            ring = [(a, w["z0"]), (a, w["z1"]), (b, w["z1"]), (b, w["z0"]), (a, w["z0"])]
            self.tunnel("tower", "brick_lime", ring, "n", *sorted((side * n1, side * (n1 + deep))), (w["at"], (w["z0"] + w["z1"]) / 2), 0.6)
        self.wall("tower", "u", n0, 1, x0, x1, fl, 15.4, [*sides, *slits[-1]], wall, fine=0.38)
        self.wall("tower", "u", n1, -1, x0, x1, under, 15.4, [*sides, *slits[1]], wall, fine=0.38)
        self.flat("tower", "tower_ceiling", 15.4, (x0, x1), (n0, n1), down=True, fine=0.4)
        line = arch(loft["half"], loft["spring"], loft["top"], 14)
        self.tunnel("tower", "wall", [(-loft["half"], p.LOFT), *line, (loft["half"], p.LOFT)], "u", x1, p.WEST, (0, 4.8))
        e = exit_["n"]
        self.tunnel("tower", "brick_lime", [(-e, exit_["z0"]), (-e, exit_["top"]), (e, exit_["top"]), (e, exit_["z0"])], "u", x1, x1 + deep, (0, 13.8), 0.5)
        for m in (-0.63, 0.63):                                              # the edge of the belfry openings; the rest is the outside's, in the same arch
            a = arch(0.41, 14.46, 14.87, 8, m)
            ring = [(m - 0.41, 13.3), *a, (m + 0.41, 13.3), (m - 0.41, 13.3)]
            self.tunnel("tower", "brick_lime", ring, "u", x0 - deep, x0, (m, 14.0), 0.5)
            ring = np.array(ring) + (cx, 0)
            for side in (1, -1):
                self.tunnel("tower", "brick_lime", ring, "n", *sorted((side * n1, side * (n1 + deep))), (cx + m, 14.0), 0.5)

    # ------------------------------------------------------------ pieces and where they stand
    def kit(self, name, seed=7):
        k = Kit(self.low, seed, self.palette)
        self.pieces[name] = k
        return k

    def own(self, name, room, season=None):
        """A piece of a room alone, built where it stands, in the plan's axes."""
        k = self.kit(f"{name}:{room}", len(self.pieces) + 5)
        self.places.append(dict(piece=f"{name}:{room}", room=room, u=0.0, d=0.0, y=0.0, turn=0.0, season=season))
        return k

    def put(self, kind, u, n, turn=0.0, y=0.0, room=None, season=None, door=None, **more):
        """A thing in its place; the same thing is built once."""
        name = kind + (json.dumps(more, sort_keys=True) if more else "")
        if name not in self.pieces:
            things.DRAW[kind](self.kit(name, len(self.pieces) + 11), more)
        self.places.append(dict(piece=name, room=room or self.room_at(u, n, y), u=float(u), d=float(n), y=float(y), turn=float(turn), season=season, **({"door": door} if door else {})))

    @staticmethod
    def room_at(u, n, y=0.0):
        p = plan
        if u < p.TW[1] + 0.05 and abs(n) < p.TW[3] + 0.05:
            return "porch" if y < 3.0 and abs(n) <= p.PORCH_N else "tower"
        if u <= p.NAVE[1] - 0.01:
            return "nave"
        if abs(n) > p.SAC[2] - 0.05 and u > p.TRANSEPT[1] + 0.05:
            return "sacn" if n > 0 else "sacs"
        return "choir" if u > p.TRANSEPT[1] + 0.05 or (u > p.STEP_U[0] and abs(n) <= p.PLATFORM_N) else "transept"

    def run(self, k, prof, path, side, mat, color=None, hard=0.7):
        """A moulding along a line on the plan: `prof` its section (out from the line, height), `path` the points (u, n), out to
        the left of the way along it (`side` 1) or to its right (-1). Its corners are mitred."""
        path = np.asarray(path, float)
        prof = np.asarray(prof, float)
        d = unit(np.diff(path, axis=0))
        out = np.stack([-d[:, 1], d[:, 0]], 1) * side
        m = []
        for i in range(len(path)):
            a, b = out[max(i - 1, 0)], out[min(i, len(out) - 1)]
            v = unit(a + b)
            m.append(v / max(0.35, float(v @ a)))
        seg = np.diff(prof, axis=0)
        sn = unit(np.stack([seg[:, 1], -seg[:, 0]], 1))                       # out and up, for a section that runs up
        up = np.concatenate([[0], np.cumsum(np.linalg.norm(seg, axis=1))])
        at = 0.0
        P, N, T, F = [], [], [], []
        for i in range(len(path) - 1):
            ln = float(np.linalg.norm(path[i + 1] - path[i]))
            parts = max(1, math.ceil(ln / (k.cut * 1.5)))
            for j in range(len(seg)):
                rows = []
                for end in (0, 1):
                    q = j + (1 if end else -1)
                    v = sn[j]
                    if 0 <= q < len(seg) and math.acos(float(np.clip(sn[j] @ sn[q], -1, 1))) < hard:
                        v = unit(sn[j] + sn[q])
                    rows.append(v)
                b = len(P)
                for c in range(parts + 1):
                    f = c / parts
                    for end in (0, 1):
                        o, y = prof[j + end]
                        p = (path[i] + m[i] * o) * (1 - f) + (path[i + 1] + m[i + 1] * o) * f
                        P.append((p[0], y, p[1]))
                        N.append((out[i][0] * rows[end][0], rows[end][1], out[i][1] * rows[end][0]))
                        T.append((at + ln * f, up[j + end]))
                F += [t for c in range(parts) for t in ((b + 2 * c, b + 2 * c + 1, b + 2 * c + 3), (b + 2 * c, b + 2 * c + 3, b + 2 * c + 2))]
            at += ln
        k.add(P, N, T, F, mat, color)
        # Its two ends, where one looks past a corner or an arch.
        ring = [tuple(q) for q in prof]
        inner = min(0.0, float(prof[:, 0].min()))
        ring += [(inner, y) for o, y in (ring[-1], ring[0]) if o - inner > 1e-6]
        if abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))) > 1e-6:
            tri = ears(np.array(ring if _turns_left(ring) else ring[::-1]))
            ring = ring if _turns_left(ring) else ring[::-1]
            for i, way in ((0, -d[0]), (len(path) - 1, d[-1])):
                k.add([((path[i] + m[i] * o)[0], y, (path[i] + m[i] * o)[1]) for o, y in ring], [(way[0], 0, way[1])] * len(ring), ring, tri, mat, color)

    # ------------------------------------------------------------ what is fixed to the walls
    def trim(self):
        p = plan
        w, e, s, n = p.NAVE
        t0, t1, ts, tn = p.TRANSEPT
        fl, st = p.FL, p.STEP1
        skirt = [(0.024, 0.0), (0.024, 0.15), (0.012, 0.17), (0.0, 0.175)]
        cap = [(0.0, -0.17), (0.016, -0.165), (0.016, -0.06), (0.03, -0.045), (0.055, -0.03), (0.062, -0.012), (0.062, 0.006), (0.05, 0.016), (0.0, 0.018)]
        lift = lambda prof, y: [(o, h + y) for o, h in prof]
        nk, tk = self.own("woodwork", "nave"), self.own("woodwork", "transept")
        niche, d, q = p.NICHE, p.TOWER_DOOR, p.PORTAL
        for side in (1, -1):
            m0, m1 = niche["n0"], niche["n1"]
            path = [(e, side * n), (w, side * n), (w, side * m1), (niche["u0"], side * m1), (niche["u0"], side * m0), (w, side * m0), (w, side * (abs(d["n0"]) + 0.13))]
            for prof, y in ((skirt, fl), (cap, WAINSCOT)):
                self.run(nk, lift(prof, y), path, side, "oak_red")
                self.run(nk, lift(prof, y), [(w, side * (abs(d["n1"]) - 0.1)), (w, side * (q["n"] + 0.2))] if abs(d["n1"]) - 0.1 > q["n"] + 0.24 else [(w, side * 1.02), (w, side * 1.01)], side, "oak_red")
            path = [(t1, side * (p.ARCH["half"] + 0.3)), (t1, side * tn), (p.STEP_U[0], side * tn)]
            self.run(tk, lift(skirt, st), path, side, "oak_red")
            self.run(tk, lift(skirt, fl), [(p.STEP_U[0], side * tn), (t0, side * tn), (t0, side * n)], side, "oak_red")
            self.run(tk, lift(cap, WAINSCOT), [*path[:2], (t0, side * tn), (t0, side * n)], side, "oak_red")
        if not self.low:                                                     # the carved band under the wainscot's rail: small rounds and leaves
            for side in (1, -1):
                for u in np.arange(w + 0.2, e, 0.4):
                    with nk.at(u, WAINSCOT - 0.11, side * (n - 0.016), 0 if side > 0 else 180, -90):
                        nk.lathe([(0.03, 0), (0.026, 0.01), (0.012, 0.007), (0, 0.012)], "oak_red", 8, hard=0.9)
        # The cornice at the foot of the vaults; the arches and ribs that rise from it.
        crown = [(0.0, -0.3), (0.02, -0.29), (0.02, -0.21), (0.045, -0.18), (0.055, -0.13), (0.1, -0.075), (0.13, -0.06), (0.13, -0.02), (0.145, -0.01), (0.145, 0.015), (0.0, 0.05)]
        nv, tv, cv = self.own("cornice", "nave"), self.own("cornice", "transept"), self.own("cornice", "choir")
        for side in (1, -1):
            self.run(nv, lift(crown, p.NAVE_V[1]), [(e, side * n), (w, side * n)], side, GREY)
            self.run(tv, lift(crown, p.TR_V[1]), [(t1, side * n), (t1, side * tn)], side, GREY)
            self.run(tv, lift(crown, p.TR_V[1]), [(t0, side * tn), (t0, side * n)], side, GREY)
            self.run(cv, lift(crown, p.CHOIR_V[1]), [(p.CHOIR_R[1], side * p.CHOIR_R[3]), (p.CHOIR_R[0], side * p.CHOIR_R[3])], side, GREY)
        for u in p.BAYS:
            self.bow(nv, NAVE_L, u, "u", ((0.05, 0.21), (0.1, 0.115)))
            for side in (1, -1):
                with nv.at(u, p.NAVE_V[1] - 0.28, side * n, 0 if side > 0 else 180):
                    self.console(nv, 0.44)
        self.bow(tv, NAVE_L, e - 0.02, "u", ((0.07, 0.3), (0.13, 0.17)))
        self.bow(nv, NAVE_L, w + 0.07, "u", ((0.05, 0.07),))
        self.bow(tv, NAVE_L, t1 - 0.06, "u", ((0.05, 0.06),))
        for side in (1, -1):
            self.bow(tv, TR_L + (p.CROSS, 0), side * (n + 0.02), "n", ((0.07, 0.3), (0.13, 0.17)))
            self.bow(tv, TR_L + (p.CROSS, 0), side * (tn - 0.06), "n", ((0.05, 0.06),))
            for u in (t0 - 0.02, t1):                                        # where the crossing's arches come down: a cluster on a console
                for turn, x, y in (((0 if side > 0 else 180), u + (0.16 if u < p.CROSS else -0.2), side * n),):
                    with tv.at(x, p.NAVE_V[1] - 0.28, y, turn):
                        self.console(tv, 0.6)
        for side in (1, -1):                                                 # the ribs over the crossing, on the vaults' own ridges
            half = [(p.CROSS + side * a, y, b) for (a, y), (b, _) in zip(TR_L, NAVE_L)]
            tv.sweep(half, (0.075, 0.085), GREY, "rect", worn=0.03)
        with tv.at(p.CROSS, 9.6, 0.0):
            tv.lathe([(0, -0.16), (0.05, -0.15), (0.09, -0.1), (0.2, -0.07), (0.24, -0.02), (0.24, 0.05), (0, 0.08)], "gilt", 18, hard=0.8)
        # The choir's arch on its flat pilasters.
        a = p.ARCH
        for u, out in ((t1, -1), (p.CHOIR_R[0], 1)):
            r = a["half"] + 0.1
            arc = arch(r, a["spring"], a["spring"] + r, 26)
            tv.sweep([(u + out * 0.03, y, m) for m, y in arc], (0.1, 0.035), GREY, "rect", up=(0, 1, 0), worn=0.012)
            if out < 0:
                for side in (1, -1):
                    lo, hi = sorted((side * a["half"], side * (a["half"] + 0.26)))
                    tv.box(u - 0.05, u, p.CHOIR, a["spring"] - 0.16, lo, hi, GREY, r=0.006)
                    self.run(tv, [(0.0, a["spring"] - 0.2), (0.03, a["spring"] - 0.18), (0.03, a["spring"] - 0.12), (0.07, a["spring"] - 0.06), (0.09, a["spring"] - 0.04), (0.09, a["spring"]), (0, a["spring"] + 0.01)],
                             [(u, side * (a["half"] + 0.28)), (u - 0.05, side * (a["half"] + 0.28)), (u - 0.05, side * a["half"]), (p.CHOIR_R[0], side * a["half"])], side, GREY)
                    self.run(tv, [(0.05, p.CHOIR - 0.0), (0.05, p.CHOIR + 0.2), (0.02, p.CHOIR + 0.24), (0, p.CHOIR + 0.25)], [(u, side * (a["half"] + 0.28)), (u - 0.05, side * (a["half"] + 0.28)), (u - 0.05, side * a["half"]), (p.CHOIR_R[0], side * a["half"])], side, "bluestone")
        # Tie rods across the nave with small black spotlights, each hung from the vault by a thin rod. In the ribs' grey: painted
        # white they went into the white vault, and the lamps hung in the air.
        rods = self.own("rods", "nave")
        for u in p.BAYS:
            y = 6.86
            rods.sweep([(u, y, s), (u, y, n)], 0.022, GREY, sides=7, caps=False)
            rods.sweep([(u, y, 0), (u, p.NAVE_V[2] - 0.1, 0)], 0.012, GREY, sides=5, caps=False)
            for m, to in ((-3.4, (0.9, -1, 0.25)), (-1.5, (0.3, -1, 0.5)), (1.5, (0.3, -1, -0.5)), (3.4, (0.9, -1, -0.25))):
                self.spotlight(rods, (u, y, m), to, "spot_nave")
            for m in (-2.4, 2.4):
                self.spotlight(rods, (u, y, m), (0.0, 1.0, -0.45 * math.copysign(1, m)), "uplight_nave")
        rods = self.own("rods", "transept")
        for u, y in ((p.CROSS, 6.86),):
            for side in (1, -1):
                rods.sweep([(t0, y, side * 5.0), (t1, y, side * 5.0)], 0.022, GREY, sides=7, caps=False)
                rods.sweep([(u, y, side * 5.0), (u, p.TR_V[2] - 0.1, side * 5.0)], 0.012, GREY, sides=5, caps=False)
                for x, to in ((2.4, (0.2, -1, 0.7 * side)), (5.4, (0.75, -0.9, -0.75 * side)), (6.4, (0.75, -1, 0.1 * side))):
                    self.spotlight(rods, (x, y, side * 5.0), to)
                self.spotlight(rods, (4.0, y, side * 5.0), (0.1, 1.0, -0.3 * side), "uplight")
        # The altar has its own, on the inner side of the choir's arch: the nave doesn't see them.
        inner = self.own("rods", "choir")
        for side in (1, -1):
            inner.box(8.1, 8.2, 6.1, 6.2, *sorted((side * 2.87, side * 2.8)), "black_metal", r=0.004)
            self.spotlight(inner, (8.15, 6.15, side * 2.78), (1.0, -0.62, -0.42 * side), "spot_altar", rail=False)

    def console(self, k, w):
        """A small scrolled console under an arch: the wall at z 0, its top at y 0."""
        h = w * 0.75
        k.box(-w / 2, w / 2, -0.05, 0.0, -0.2, 0, GREY, r=0.01, skip="+z")
        k.lathe([(0, -h), (0.03, -h * 0.97), (0.05, -h * 0.84), (0.035, -h * 0.74), (0.07, -h * 0.55), (0.12, -h * 0.35), (0.17, -h * 0.2), (0.18, -0.05), (0, -0.05)], GREY, 12, part=(0.5, 1.0), hard=0.7)
        for s in (-1, 1):
            scroll(k, s * w * 0.32, -0.14, -0.08, 0.075, GREY, s, (0.05, 0.016), 1.1)

    def bow(self, k, line, at, axis, rings):
        """An arch under a vault, along its line, in steps: each (how far it stands out, half its width)."""
        for deep, half in rings:
            pts = np.array(line)
            seg = np.gradient(pts, axis=0)
            nor = unit(np.stack([seg[:, 1], -seg[:, 0]], 1))                  # to the room: down and inwards
            pts = pts + nor * (deep / 2 - 0.02)
            path = [(at, y, a) for a, y in pts] if axis == "u" else [(a, y, at) for a, y in pts]
            k.sweep(path, (deep / 2 + 0.02, half), GREY, "rect", worn=0.02)

    def spotlight(self, k, p, way, kind="spot", rail=True):
        """A small black spotlight clamped to a rod, its lamp shining along `way`."""
        way = unit(way)
        p = np.asarray(p, float)
        if rail:
            k.box(p[0] - 0.022, p[0] + 0.022, p[1] - 0.03, p[1] + 0.03, p[2] - 0.03, p[2] + 0.03, "black_metal", r=0.004)
        c = p + (0, -0.075 if way[1] < 0.2 else 0.075, 0)
        k.sweep([p, c], 0.008, "black_metal", sides=5)
        k.sweep([c - way * 0.06, c + way * 0.07], 0.033, "black_metal", sides=10)
        k.sweep([c + way * 0.0705, c + way * 0.072], 0.027, "bulb", sides=10)
        k.lamp(kind, *(c + way * 0.09), way)

    # ------------------------------------------------------------ the organ loft
    def loft(self):
        p, m = plan, "oak_church"
        k = self.own("loft", "nave")
        r, u1, n = p.LOFT_ROUND, p.LOFT_U, p.LOFT_N
        corner = [(u1 - r + r * math.sin(a), n - r + r * math.cos(a)) for a in np.linspace(0, math.pi / 2, 7)]
        half = [(p.WEST, n), *corner]
        path = half + [(u, -m_) for u, m_ in half[::-1]]
        ring = np.array(path)
        c = self.chart("nave", u1 - p.WEST, 2 * n, 0.9)
        F = ears(ring) if _turns_left(ring) else [tuple(len(ring) - 1 - i for i in t) for t in ears(ring[::-1])]
        # Its floor goes on under the rounded edge of the board in the arch: the lamps under the loft shone through that crack.
        west = ring[:, :1] <= p.WEST
        over = np.where(west, ring - (0.012, 0), ring)
        self.face("nave", "tower_ceiling", [(u, p.LOFT - 0.001 * w, q) for (u, q), w in zip(over, west[:, 0])], (0, 1, 0), over + 30, c, over - (p.WEST, -n), F)
        c = self.chart("nave", u1 - p.WEST, 2 * n, 0.9)
        self.face("nave", "wainscot", [(u, p.LOFT_UNDER, q) for u, q in ring], (0, -1, 0), ring[:, ::-1] + 30, c, ring - (p.WEST, -n), F)
        lo, hi = p.LOFT_UNDER, p.LOFT
        # Its heavy moulded edge, the bottom rail, the balusters, the broad rail on top; seen from the loft too.
        self.run(k, [(-0.3, lo - 0.05), (-0.05, lo - 0.05), (0.0, lo - 0.02), (0.02, lo + 0.03), (0.02, lo + 0.1), (0.05, lo + 0.13), (0.075, lo + 0.19), (0.085, lo + 0.26), (0.085, hi + 0.02), (0.06, hi + 0.04), (0.0, hi + 0.045), (0.0, hi + 0.12), (-0.07, hi + 0.12), (-0.07, hi)], path, 1, m)
        top = hi + 1.05
        self.run(k, [(-0.075, top - 0.1), (0.0, top - 0.1), (0.02, top - 0.075), (0.035, top - 0.05), (0.04, top - 0.02), (0.025, top), (-0.09, top), (-0.105, top - 0.02), (-0.1, top - 0.05), (-0.075, top - 0.075), (-0.075, top - 0.1)], path, 1, m)
        self.run(k, [(0.021, lo + 0.05), (0.026, lo + 0.06), (0.021, lo + 0.07)], path, 1, "gilt")
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
        count = round((d[-1] - 0.16) / (0.3 if self.low else 0.125))
        for i in range(count + 1):
            s = 0.08 + (d[-1] - 0.16) * i / count
            j = min(int(np.searchsorted(d, s)), len(d) - 1)
            a, b = ring[j - 1], ring[j]
            q = a + (b - a) * (s - d[j - 1]) / (d[j] - d[j - 1])
            e = unit(b - a)
            q = q + np.array([e[1], -e[0]]) * 0.035
            turned(k, q[0], q[1], hi + 0.115, top - 0.095, 0.034, m, 8)
        for side in (1, -1):                                                  # two opal globes under it light the way in, and the font
            k.lathe([(0, -0.05), (0.012, -0.05), (0.012, -0.02), (0.05, -0.012), (0.05, 0.0)], "brass", 12, -12.65, side * 1.35, lo)
            k.ball(0.085, "bulb", -12.65, lo - 0.13, side * 1.35, 12, 8)
            k.lamp("globe", -12.65, lo - 0.13, side * 1.35)
        for side in (1, -1):                                                  # two great scrolls carry it
            with k.at(p.WEST, lo - 0.04, side * 1.95, 90):
                k.sweep(curve([(0, -0.62, -0.05), (0, -0.4, -0.12), (0, -0.2, -0.42), (0, -0.05, -0.95)], 5), (0.055, 0.08), m, "rect", up=(0, 1, 0), worn=0.014)
                k.box(-0.1, 0.1, -0.06, 0.0, -1.25, 0, m, r=0.012)
                scroll(k, 0, -0.52, -0.09, 0.07, m, 1, (0.02, 0.09))

    # ------------------------------------------------------------ doors and their frames
    def doorways(self):
        p, m = plan, "oak_red"
        k = self.own("frames", "nave")
        q, fl = p.PORTAL, p.FL
        with k.at(p.WEST, 0, 0, 90):                                          # the portal under the loft: x is n here, the nave before it
            for s in (-1, 1):
                a, b = sorted((s * q["n"], s * (q["n"] + 0.2)))
                k.box(a, b, fl, q["top"] + 0.06, -0.1, 0, m, r=0.01)
                k.box(a + 0.035, b - 0.035, fl + 0.45, q["top"] - 0.14, -0.112, -0.1, m, r=0.008)
                k.box(a - 0.015, b + 0.015, fl, fl + 0.26, -0.125, 0, m, r=0.01)
            y = moulded(k, -q["n"] - 0.2, q["n"] + 0.2, q["top"] + 0.06, -0.1, m, [(0.1, 0.0), (0.035, 0.03), (0.05, 0.06)])
            del y
        for d, room in ((p.TOWER_DOOR, "tower"), (p.CLOSET_DOOR, None)):
            mid, half = (d["n0"] + d["n1"]) / 2, (d["n1"] - d["n0"]) / 2
            with k.at(p.WEST, 0, mid, 90):
                for s in (-1, 1):
                    a, b = sorted((s * half, s * (half + 0.105)))
                    k.box(a, b, fl, d["top"] + 0.105, -0.045, 0, "oak_church", r=0.01)
                k.box(-half, half, d["top"], d["top"] + 0.105, -0.045, 0, "oak_church", r=0.01)
                moulded(k, -half - 0.105, half + 0.105, d["top"] + 0.105, -0.045, "oak_church", [(0.03, 0.02), (0.025, 0.045)])
                if not room:                                                  # the closet's leaf never opens
                    with k.at(half, fl, -0.012, 180):
                        door_leaf(k, dict(w=2 * half, h=d["top"] - fl, thick=0.05, mat="oak_church", color=None, style="panels"))
        c = self.own("frames", "choir")
        d = p.SAC_DOOR
        mid, half = (d["u0"] + d["u1"]) / 2, (d["u1"] - d["u0"]) / 2
        for side in (1, -1):
            for kk, wall, turn in ((c, side * p.CHOIR_R[3], 0 if side > 0 else 180),):
                with kk.at(mid, 0, wall, turn):
                    for s in (-1, 1):
                        a, b = sorted((s * half, s * (half + 0.12)))
                        kk.box(a, b, p.CHOIR, d["top"] + 0.12, -0.05, 0, m, r=0.01)
                    kk.box(-half, half, d["top"], d["top"] + 0.12, -0.05, 0, m, r=0.01)
                    moulded(kk, -half - 0.12, half + 0.12, d["top"] + 0.12, -0.05, m, [(0.05, 0.0), (0.03, 0.025), (0.035, 0.055)])
        # The doors' leaves as they stand at the start of a game; the game swings them.
        for d in p.DOORS:
            for i, l in enumerate(d["leaves"]):
                (au, an), (bu, bn) = l["a"], l["b"]
                way = l["to"] if d.get("open") else (bu - au, bn - an)
                turn = math.degrees(math.atan2(way[1], way[0]))
                y0, y1 = d["y"]
                room = {"church-front": "porch", "church-porch": "porch", "church-tower": "tower", "church-sacn": "sacn", "church-sacs": "sacs"}[d["id"]]
                self.put("door_leaf", au, an, turn, y0, room, door=[d["id"], i], w=round(math.hypot(bu - au, bn - an), 3), h=round(y1 - y0, 3), thick=l["thick"], style=d["look"],
                         mat="white_paint" if l["color"] == p.WHITE else "oak_door" if l["color"] == p.OAK_DARK else "oak_door_red", color=None, handle=l["handle"])

    # ------------------------------------------------------------ the stairs in the tower
    def stairs(self):
        p, m = plan, "oak_stair"
        x0, x1, n0, n1 = p.TW
        wx0, wx1, wy0, wy1 = p.WELL
        parts = [self.own(f"stairs{i}", "tower") for i in range(3)]
        parts[0].box(x1 - 0.05, x1, p.FL, p.TOWER_DOOR["top"], -p.PORCH_N - p.PART - 0.012, p.TOWER_DOOR["n1"], m, r=0.004)      # a post where the boards end, at the small door's jamb
        of = lambda k: parts[0 if k <= 24 else 1 if k <= 48 else 2]
        rise = p.RISE
        for t in p.TREADS:
            k, top, ring = of(t["k"]), t["top"], np.array(t["ring"], float)
            if t["k"] <= 13:
                ring[:, 1] = np.minimum(ring[:, 1], -p.PORCH_N - p.PART - 0.004)
            if not _turns_left(ring):
                ring = ring[::-1]
            k.slab(ring, top - 0.045, top, "oak_tread", r=0.007, under=t["k"] > 13)
            # the riser under its front edge: the edge of its outline that lies most against the way up
            way = np.array(t["way"], float)
            e = np.roll(ring, -1, axis=0) - ring
            out = unit(np.stack([e[:, 1], -e[:, 0]], 1))
            i = int(np.argmax(-(out @ way) * (np.linalg.norm(e, axis=1) > 0.3)))
            a, b = ring[i] - out[i] * 0.02, ring[(i + 1) % len(ring)] - out[i] * 0.02
            # It goes down behind the step below (else one looks out through the slit) and up into its own; its light is worked out at
            # corners clear of both and of the strings.
            in_ = 0.05 / np.linalg.norm(b - a)
            on, up = (0, in_, 0.5, 1 - in_, 1), (top - rise - 0.044, top - rise + 0.012, top - 0.06, top - 0.04)
            def board(f, g, a=a, b=b, on=on, up=up):
                q = a + (b - a) * np.interp(f * 4, range(5), on)
                return q[0], np.interp(g * 3, range(4), up), q[1]
            k.sheet(board, 4, 6 if k.low else 3, "oak_tread", both=True)
            if t["k"] > 1:                                                    # the step below runs on to it, under this one's nose
                c, d, back = ring[i], ring[(i + 1) % len(ring)], out[i] * -0.022
                for y, up in ((top - rise - 0.0004, 1), (top - rise - 0.043, 1), (top - rise - 0.043, -1)):
                    ln = float(np.linalg.norm(d - c))
                    k.add([(q[0], y, q[1]) for q in (c, d, d + back, c + back)], [(0, up, 0)] * 4, [(0, 0), (ln, 0), (ln, 0.022), (0, 0.022)], [(0, 1, 2), (0, 2, 3)], "oak_tread")
        # The strings: boards along the walls and along the well that the treads are let into.
        def string(k, a, b, k0, k1, out):
            ya, yb = p.tread_top(k0) - rise * 0.5, p.tread_top(k1) + rise * 0.5
            k.sweep([(a[0] + out[0], ya - 0.06, a[1] + out[1]), (b[0] + out[0], yb - 0.06, b[1] + out[1])], (0.15, 0.02), m, "rect", worn=0.004)
        mid = ((wx0 + wx1) / 2, (wy0 + wy1) / 2)
        for a, b, k0, k1 in p.RAILS:
            k = of((k0 + k1) // 2)
            along_u = abs(a[1] - b[1]) < 1e-6
            s = 0.02 * (math.copysign(1, mid[1] - a[1]) if along_u else math.copysign(1, mid[0] - a[0]))
            string(k, a, b, k0, k1, (0, s) if along_u else (s, 0))
            # the two rails that climb with it, and a baluster a tread
            r = 0.035 * math.copysign(1, s)
            for lift, half in ((0.56, (0.045, 0.022)), (1.005, (0.05, 0.03))):
                q = [(a[0] + (0 if along_u else r), p.tread_top(k0) - rise * 0.5 + lift, a[1] + (r if along_u else 0)), (b[0] + (0 if along_u else r), p.tread_top(k1) + rise * 0.5 + lift, b[1] + (r if along_u else 0))]
                k.sweep(q, half, m, "rect", worn=0.014)
            count = k1 - k0 + 1
            for i in range(count):
                f = (i + 0.5) / count
                u, v = a[0] + (b[0] - a[0]) * f + (0 if along_u else r), a[1] + (b[1] - a[1]) * f + (r if along_u else 0)
                y = p.tread_top(k0 + i)
                k.box(u - 0.014, u + 0.014, y - 0.02, y + 0.965, v - 0.014, v + 0.014, m, r=0.004)
        wall = 0.02
        for a, b, k0, k1 in (((x1, n0 + wall), (wx0, n0 + wall), 1, 13), ((x0 + wall, wy0), (x0 + wall, -0.83), 17, 17), ((x0 + wall, 0.12), (x0 + wall, wy1), 19, 22), ((wx0, n1 - wall), (wx1, n1 - wall), 26, 34),
                             ((x1 - wall, wy1), (x1 - wall, wy0), 38, 46), ((wx1, n0 + wall), (wx0, n0 + wall), 50, 58), ((x0 + wall, wy0), (x0 + wall, wy1), 62, 70)):
            string(of((k0 + k1) // 2), a, b, k0, k1, (0, 0))
        # The well's four posts, from the ground up to the bells, and the frame the bells hang in on top of them.
        under = p.LOFT - 0.35
        fr = self.own("frame", "tower")
        for u, v in p.POSTS:
            k = fr
            for lo, hi in ((p.FL if v < 0 else under + 0.02, 5.6), (5.6, 10.2), (10.2, 14.2)):   # not in the plane of the porch's ceiling
                k.box(u - 0.06, u + 0.06, lo, hi, v - 0.06, v + 0.06, "beam", r=0.008)
        for v in (wy0, wy1):
            fr.box(wx0 - 0.1, wx1 + 0.1, 14.2, 14.34, v - 0.07, v + 0.07, "beam", r=0.012)
        for u in (wx0, -15.78, wx1):
            fr.box(u - 0.06, u + 0.06, 14.2, 14.34, wy0, wy1, "beam", r=0.012)
            for v in (wy0 + 0.07, wy1 - 0.07):
                sgn = -math.copysign(1, v)
                if u != -15.78:
                    fr.sweep([(u, 13.75, v), (u, 14.2, v + sgn * 0.4)], (0.045, 0.045), "beam", "rect")
        # The level rails round the open edges.
        for a, b, h in p.LEVEL_RAILS:
            k = parts[0] if h < 5 else parts[2]
            along_u = abs(a[1] - b[1]) < 1e-6
            r = 0.035 * (math.copysign(1, mid[1] - a[1]) if along_u else math.copysign(1, mid[0] - a[0]))
            da, db = ((0, r), (0, r)) if along_u else ((r, 0), (r, 0))
            for lift, half in ((0.56, (0.045, 0.022)), (1.04, (0.05, 0.03))):
                k.sweep([(a[0] + da[0], h + lift, a[1] + da[1]), (b[0] + db[0], h + lift, b[1] + db[1])], half, m, "rect", worn=0.014)
            ln = math.dist(a, b)
            count = max(2, round(ln / 0.2))
            for i in range(1, count):
                f = i / count
                u, v = a[0] + (b[0] - a[0]) * f + da[0], a[1] + (b[1] - a[1]) * f + da[1]
                k.box(u - 0.014, u + 0.014, h - 0.02, h + 1.0, v - 0.014, v + 0.014, m, r=0.004)
        # The floors of boards, level with the loft and at the bells, on their beams.
        def boards(k, r, top, thick, along="n", wide=0.17):
            u0, u1, v0, v1 = min(q[0] for q in r), max(q[0] for q in r), min(q[1] for q in r), max(q[1] for q in r)
            a, b = (u0, u1) if along == "n" else (v0, v1)
            n = max(1, round((b - a) / wide))
            for i in range(n):
                lo, hi = a + (b - a) * i / n + 0.0015, a + (b - a) * (i + 1) / n - 0.0015
                box = (lo, hi, top - thick, top, v0, v1) if along == "n" else (u0, u1, top - thick, top, lo, hi)
                k.box(*box, m, r=0.004)
        low, high = self.own("floor_loft", "tower"), self.own("floor_bells", "tower")
        for r in p.LOFT_FLOOR:
            boards(low, r, p.LOFT, 0.04)
        for r in p.CHAMBER_FLOOR:
            boards(high, r, p.CHAMBER, 0.04, "u" if abs(r[1][0] - r[0][0]) > 1.5 else "n")
        for v in (wy0 - 0.06, wy1 + 0.06):
            high.box(x0 if v > 0 else wx0, x1, p.CHAMBER - 0.17, p.CHAMBER - 0.04, v - 0.05, v + 0.05, "beam", r=0.008)
        for u in (wx0 + 0.06, wx1 + 0.06):
            high.box(u - 0.05, u + 0.05, p.CHAMBER - 0.17, p.CHAMBER - 0.04, n0, n1, "beam", r=0.008) if u > wx0 + 0.1 else high.box(u - 0.11, u - 0.02, p.CHAMBER - 0.17, p.CHAMBER - 0.04, n0, wy0, "beam", r=0.008)
        hu = p.HEAD_U
        low.box(wx0, hu, under + 0.02, p.LOFT - 0.04, wy0 - 0.0, wy0 + 0.05, "beam", r=0.006)
        low.box(hu - 0.0, hu + 0.05, under, p.LOFT - 0.04, n0, wy0, "beam", r=0.006)
        low.box(hu + 0.05, x1, under, under + 0.03, n0, wy0, "beam", r=0)
        low.box(hu - 0.055, hu + 0.02, p.LOFT - 0.3, p.LOFT + 1.12, wy0 - 0.02, wy0 + 0.055, m, r=0.008)   # the newel where its two rails meet
        # The low corner under the flight along the north wall is boarded up, with a small door in it.
        for i in range(8):
            a, b = wx0 + 0.06 + (p.LOW_N - wx0 - 0.06) * i / 8, wx0 + 0.06 + (p.LOW_N - wx0 - 0.06) * (i + 1) / 8
            f = (b - wx0) / (wx1 - wx0)
            low.box(a, b - 0.003, p.LOFT, min(5.5, p.tread_top(26) - 0.25 + f * rise * 9), wy1, wy1 + 0.03, "oak_stair", r=0.004)
        for i in range(5):
            a, b = wy1 + (n1 - wy1) * i / 5, wy1 + (n1 - wy1) * (i + 1) / 5
            low.box(p.LOW_N - 0.03, p.LOW_N, p.LOFT, 5.36, a, b - 0.003, "oak_stair", r=0.004)
        for v in (wy1 + 0.2, n1 - 0.25):
            low.box(p.LOW_N, p.LOW_N + 0.02, p.LOFT + 0.2 if v < 1.5 else p.LOFT + 1.4, p.LOFT + 0.3 if v < 1.5 else p.LOFT + 1.5, wy1 + 0.05, n1 - 0.05, "oak_stair", r=0.004)
        # Lamps with an enamelled shade on an arm: at every turn one on the wall behind who starts the next flight, over their head,
        # shining along it, so the risers one climbs towards are lit; one more for the clock's works, one for the bells.
        lamps = self.own("lamps", "tower")
        turn_u, turn_n = (x0 + wx0) / 2, (wy1 + n1) / 2
        for u, y, v, turn in ((x1, 2.6, -turn_n, -90), (turn_u, 5.3, n0, 180), (x0, 6.75, turn_n, 90), (x1 - (wx0 - x0) / 2, 8.95, n1, 0), (x1, 11.0, -turn_n, -90),
                              (turn_u, 12.3, n0, 180), (-15.3, 6.4, n0, 180), (x1, 14.35, 1.55, -90)):
            with lamps.at(u, y, v, turn):
                self.shade(lamps)
        # Then the bell rope up through the floors.
        porch = self.own("lamp", "porch")
        with porch.at(-16.4, under, 0.0):
            porch.sweep([(0, 0, 0), (0, -0.2, 0)], 0.006, "iron", sides=5)
            porch.lathe([(0, -0.21), (0.1, -0.26), (0.1, -0.25), (0.03, -0.185), (0, -0.18)], "iron", 14)
            porch.ball(0.055, "bulb", 0, -0.31, 0, 10, 7)
            porch.lamp("globe", 0, -0.31, 0)
        rope = self.own("rope", "tower")
        rope.sweep([(p.ROPE[0], under - 0.02, p.ROPE[1]), (p.ROPE[0], p.LOFT + 0.1, p.ROPE[1]), (-14.81, 14.35, 0.64)], 0.0125, "rope", sides=6, caps=False)
        rope.lathe([(0.02, 0), (0.05, 0.004), (0.05, 0.02), (0.02, 0.024)], "iron", 10, p.ROPE[0], p.ROPE[1], p.LOFT)

    def shade(self, k):
        """A bulb under an enamelled shade on an arm from the wall (the wall at z 0), tipped away from it: the wall behind stays dark."""
        k.box(-0.04, 0.04, -0.05, 0.05, -0.016, 0, "iron", r=0.005)
        k.sweep(curve([(0, 0, -0.01), (0, 0.10, -0.08), (0, 0.13, -0.19), (0, 0.07, -0.27)], 3), 0.0085, "iron", sides=6)
        with k.at(0, 0.06, -0.275, 0, 35):
            k.lathe([(0.149, -0.092), (0.145, -0.085), (0.055, -0.012), (0.03, 0), (0.022, 0.04), (0, 0.045)], "enamel_green", 22)
            k.lathe([(0, -0.012), (0.052, -0.017), (0.141, -0.083), (0.149, -0.092)], "enamel_white", 22)
            k.ball(0.03, "bulb", 0, -0.055, 0, 9, 7, squash=1.25)
            k.lamp("shade_wall", 0, -0.055, 0)

    # ------------------------------------------------------------ everything else
    def furniture(self):
        p = plan
        moving = {"clock_works", "bells", "bell_rope", "pulpit"}
        for t in p.THINGS:
            kind, u, n, y, turn = t["kind"], t["u"], t["n"], t["y"], t["turn"]
            more = {k: v for k, v in t.items() if k not in ("kind", "u", "n", "y", "turn", "solid", "season")}
            if kind in ("sanctuary_lamp", "wreath"):
                more["up"] = round(p.ceiling(u, n) - y, 3)
            if kind not in moving:
                room = "nave" if kind in ("organ", "organ_bench") or (kind == "chair" and y == p.LOFT) else None
                self.put(kind, u, n, turn, y, room, t.get("season"), **more)
        things.pulpit(self.own("pulpit", "transept"))
        step = self.own("steps", "transept")
        for side in (1, -1):                                                  # the side altars' step, in bluestone
            lo, hi = sorted((side * 4.28, side * 6.68))
            step.box(6.62, p.TRANSEPT[1], p.STEP1, p.STEP1 + 0.15, lo, hi, "bluestone", r=0.012)
        nose = self.own("noses", "choir")
        for u, y, w in ((p.STEP_U[0], p.STEP1, p.TRANSEPT[3]), (p.STEP_U[1], p.STEP2, p.PLATFORM_N), (p.STEP_U[2], p.CHOIR, p.PLATFORM_N)):
            nose.box(u - 0.025, u + 0.02, y - 0.035, y + 0.002, -w, w, "bluestone", r=0.01) if y == p.STEP1 else nose.sweep([(u, y, -w), (u, y, w)], (0.008, 0.008), "brass", "rect")
        # What moves in the tower and is moved by the game: a "door" that is none, in its own axes.
        c = p.CLOCK
        self.put("clock_frame", c["u"], c["n"], 90, c["z"], "tower")
        a = math.radians(90)
        for i, (x, y, r, teeth, mat, z) in enumerate(things.CLOCK_WHEELS):
            self.put("gear", c["u"] + x * math.cos(a) - z * math.sin(a), c["n"] + x * math.sin(a) + z * math.cos(a), 90, c["z"] + y, "tower", door=["@wheel", i], r=r, teeth=teeth, mat=mat)
        z = -0.24
        self.put("pendulum", c["u"] + 0.02 * math.cos(a) - z * math.sin(a), c["n"] + 0.02 * math.sin(a) + z * math.cos(a), 90, c["z"] + 0.42, "tower", door=["@pendulum", 0])
        for i, b in enumerate(p.BELLS):
            hang = 14.40
            for kind in ("bell", "clapper"):
                self.put(kind, b["u"], b["n"], -90 if i else 90, hang, "tower", door=[f"@{kind}", i], r=b["r"], drop=round(hang - b["mouth"], 3))
        self.put("bell_rope", p.ROPE[0], p.ROPE[1], 0, 3.05, "porch", door=["@rope", 0])

    # ------------------------------------------------------------ what one sees through, and what the sun itself comes in by
    def openings(self):
        """The openings between two rooms (-1: outside), as the café's: (room, room, u, n, u, n, foot, head, its door, whether one
        sees through it when it is shut). The coloured windows are none: the game throws their light itself."""
        p = plan
        nave, transept, choir, sacn, sacs, porch, tower = range(7)
        mid = (p.TW[1] + p.WEST) / 2
        t, d, q, a, l, x = self.through, p.TOWER_DOOR, p.PORTAL, p.ARCH, p.LOFT_ARCH, p.ROOF_EXIT
        t.append((porch, -1, p.DOORS[0]["leaves"][0]["a"][0], -p.FRONT["n"], p.DOORS[0]["leaves"][0]["a"][0], p.FRONT["n"], p.FL, p.FRONT["top"], "church-front", 0))
        t.append((nave, porch, mid, -q["n"], mid, q["n"], p.FL, q["top"], "church-porch", 0))
        t.append((nave, tower, mid, d["n0"], mid, d["n1"], p.FL, d["top"], "church-tower", 0))
        t.append((nave, tower, mid, -l["half"], mid, l["half"], p.LOFT, l["top"], "", 1))
        t.append((nave, transept, p.NAVE[1], p.NAVE[2], p.NAVE[1], p.NAVE[3], p.FL, p.NAVE_V[2], "", 1))
        t.append((transept, choir, p.TRANSEPT[1], -a["half"], p.TRANSEPT[1], a["half"], p.STEP1, a["top"], "", 1))
        for side, room in ((1, sacn), (-1, sacs)):
            m = side * (p.CHOIR_R[3] + p.SAC[2]) / 2
            t.append((choir, room, p.SAC_DOOR["u0"], m, p.SAC_DOOR["u1"], m, p.CHOIR, p.SAC_DOOR["top"], "church-sacn" if side > 0 else "church-sacs", 0))
        x0, x1, n0, n1 = p.TW
        t.append((tower, -1, mid, -x["n"], mid, x["n"], x["z0"], x["top"], "", 1))
        for w in (*p.BELFRY, *p.SLITS):
            a, b, z = w["at"] - w["w"] / 2, w["at"] + w["w"] / 2, (w["z0"], w["z1"])
            n = n1 if w["side"] == "n" else n0
            t.append((tower, -1, x0, a, x0, b, *z, "", 1) if w["side"] == "w" else (tower, -1, a, n, b, n, *z, "", 1))

    # ------------------------------------------------------------ the light's picture
    def pack(self, size=2048, pad=2):
        """Where each chart lies on the light's picture: (x, y) in texels, and the texels a metre (as the café's)."""
        from sparrenhof_rooms import Rooms as Inn
        return Inn.pack(self, size, pad)


def _turns_left(ring):
    r = np.asarray(ring, float)
    q = np.roll(r, -1, axis=0)
    return float((r[:, 0] * q[:, 1] - q[:, 0] * r[:, 1]).sum()) > 0


def world(P):
    """Points (u, y, n) in the model's own frame, as the outside's: x and z of the game less the origin, y over its ground. The
    plan is a mirror image of the game's x and z, so triangles turn round."""
    P = np.asarray(P, float)
    return np.stack([plan.UVEC[0] * P[..., 0] + plan.NVEC[0] * P[..., 2], P[..., 1], plan.UVEC[1] * P[..., 0] + plan.NVEC[1] * P[..., 2]], -1)


world_way = world


def corners(rooms, glass=False):
    """Every piece in its place, in order: (place, its group, whether its outline is cut, points, normals), in the model's own
    frame. The light tool writes a number a corner in this order."""
    for p in rooms.places:
        a = math.radians(p["turn"])
        ry = np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]])
        for name, g in rooms.pieces[p["piece"]].groups.items():
            if name.endswith(":glass") != glass:
                continue
            P = np.concatenate(g["P"]) @ ry.T + np.array([p["u"], p["y"], p["d"]])
            yield p, g, name.endswith(":cut"), world(P), world_way(np.concatenate(g["N"]) @ ry.T)


things.DRAW["gear"] = lambda k, t: things.gear(k, t["r"], t["teeth"], t["mat"])
del inn, panelled


if __name__ == "__main__":
    for low in (False, True):
        r = Rooms(low)
        tri = {n: {g: sum(len(f) for f in v["F"]) for g, v in k.groups.items()} for n, k in r.pieces.items()}
        by, kinds = {}, {}
        for p in r.places:
            t = sum(tri[p["piece"]].values())
            by[p["room"]] = by.get(p["room"], 0) + t
            kind = p["piece"].split("{")[0]
            c = kinds.setdefault(kind, [0, 0])
            c[0] += 1
            c[1] += t
        at, dens, _ = r.pack()
        area = sum(c["w"] * c["h"] for c in r.charts)
        print(f"{'light' if low else 'full'}: {len(r.faces)} faces ({sum(len(f['F']) for f in r.faces)} triangles) on {len(r.charts)} charts ({area:.0f} m2, {dens:.1f} texels a metre), {len(r.pieces)} pieces in {len(r.places)} places, "
              f"{sum(sum(t.values()) for t in tri.values())} triangles built, {sum(by.values())} shown {by}, {len(r.palette.rows)} colours, {sum(len(r.pieces[p['piece']].lamps) for p in r.places)} lamps")
        print("   " + ", ".join(f"{k} {c[0]}x {c[1]}" for k, c in sorted(kinds.items(), key=lambda q: -q[1][1])[:36]))
