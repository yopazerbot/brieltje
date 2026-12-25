"""Shapes for the café Sparrenhof's inside: boxes with worn edges, bent rods, turned pieces, cushions, cloth.

Numbers only (numpy, no Blender): each shape adds triangles with their normals, metres along and across their grain and
what they are made of (a number in the `Palette`) to the group being built. tools/sparrenhof_things.py makes the furniture
of them, tools/sparrenhof_rooms.py sets it in the rooms, tools/sparrenhof_inside.py lights it.

Axes while building a piece: x to its right, y up, its front to -z. `Kit.at` moves and turns what is built inside it, turned
as the rooms' plan says (tools/sparrenhof_plan.py: 0 looks to -d, 90 to +u).

Triangles need no care for their winding: each is turned the way its corners' normals point. The light is kept a corner,
so long pieces are cut in stretches of `Kit.cut` metres.
"""
import math
import random
from contextlib import contextmanager

import numpy as np

# name: (colour, what it is made of for the game's shader (web/src/world/sparrenhofLook.ts), roughness, metalness)
MATS = {
    "black_wood": ("#1d1b1a", "wood", 0.38, 0), "oak": ("#a9845a", "wood", 0.5, 0), "oak_pale": ("#c6aa80", "wood", 0.55, 0),
    "oak_dark": ("#4a3322", "wood", 0.5, 0), "timber": ("#8a6a48", "wood", 0.72, 0), "white_wood": ("#dedbd3", "paint", 0.5, 0),
    "grey_wood": ("#b3b7b6", "paint", 0.5, 0), "dark_paint": ("#1f2624", "paint", 0.5, 0), "white_paint": ("#e4e2dc", "paint", 0.6, 0),
    "stage_black": ("#1b1b1d", "paint", 0.7, 0),
    "black_metal": ("#1a1b1d", "metal_paint", 0.42, 0), "brass": ("#b48a45", "metal", 0.26, 1), "steel": ("#b9bcbe", "metal", 0.32, 1),
    "steel_dark": ("#5b5e61", "metal", 0.4, 1), "chrome": ("#d3d6d8", "metal", 0.1, 1), "iron": ("#2b2c2e", "metal_paint", 0.62, 0),
    "metal_paint_door": ("#dedcd5", "metal_paint", 0.45, 0), "enamel_blue": ("#5d6f78", "gloss", 0.22, 0),
    "leather": ("#8a4f2a", "leather", 0.42, 0), "leather_black": ("#232120", "leather", 0.45, 0), "leather_dark": ("#3a2a22", "leather", 0.45, 0),
    "velvet": ("#54656f", "cloth", 0.9, 0), "linen_white": ("#e6e3db", "cloth", 0.92, 0), "linen_black": ("#1f1f21", "cloth", 0.92, 0),
    "runner": ("#33302e", "cloth", 0.95, 0), "curtain": ("#7a2026", "cloth", 0.95, 0), "wool_grey": ("#6d6a66", "cloth", 0.96, 0),
    "wool_red": ("#7a2420", "cloth", 0.96, 0), "coir": ("#6b553a", "cloth", 1.0, 0), "baize": ("#1f6b45", "cloth", 0.95, 0),
    "grille": ("#17181a", "cloth", 0.9, 0),
    "ceramic": ("#e9e7e1", "gloss", 0.12, 0), "ceramic_dark": ("#2f3a3c", "gloss", 0.2, 0), "wax": ("#ece2cb", "wax", 0.45, 0),
    "marble": ("#ddd6cb", "marble", 0.2, 0), "stone_black": ("#161617", "marble", 0.16, 0), "slate": ("#3d4144", "paint", 0.6, 0),
    "chalkboard": ("#20262a", "paint", 0.85, 0), "chalk": ("#cfcfc8", "paint", 0.95, 0),
    "plastic_black": ("#18191b", "gloss", 0.4, 0), "plastic_white": ("#dddcd8", "gloss", 0.35, 0), "plastic_red": ("#8e1f1d", "gloss", 0.3, 0),
    "plastic_blue": ("#23457f", "gloss", 0.3, 0), "lacquer_red": ("#6d1210", "gloss", 0.08, 0), "lacquer_sun": ("#8a3d12", "gloss", 0.08, 0),
    "drum_skin": ("#dcd9d0", "paint", 0.6, 0), "bronze": ("#b08d4a", "metal", 0.24, 1),
    "bottle": ("#22301c", "gloss", 0.06, 0), "screen": ("#0b0d10", "gloss", 0.09, 0), "mirror": ("#c9d2d4", "mirror", 0.03, 1),
    "wicker": ("#8f7350", "wicker", 0.8, 0), "cane": ("#b99c6c", "wicker", 0.7, 0), "twig": ("#5a4636", "wood", 0.8, 0),
    "leaf": ("#3f6436", "leaves", 0.42, 0), "leaf_pale": ("#6f8b52", "leaves", 0.45, 0), "needle": ("#24452b", "needles", 0.55, 0), "straw": ("#cdb894", "needles", 0.95, 0),
    "soil": ("#2c231b", "cloth", 1.0, 0), "terracotta": ("#a5613f", "paint", 0.85, 0), "bread": ("#a8713a", "cloth", 0.9, 0),
    "bauble_red": ("#8f1713", "gloss", 0.08, 0), "bauble_gold": ("#c39a45", "metal", 0.16, 1), "bauble_white": ("#e8e4da", "gloss", 0.18, 0),
    "canvas": ("#ffffff", "picture", 0.4, 0), "board": ("#2a2a2c", "cloth", 0.9, 0), "white": ("#e2e0da", "paint", 0.55, 0), "gold_in": ("#d9b469", "shade", 0.5, 0),
    "bulb": ("#ffd9a0", "glow", 0.4, 0), "strip": ("#ffe0b0", "glow", 0.4, 0), "panel_light": ("#f4f6ff", "glow", 0.4, 0),
    "fire": ("#ff8a2c", "fire", 0.4, 0), "flame": ("#ffc061", "flame", 0.4, 0), "exit": ("#2fae62", "glow_soft", 0.4, 0),
    "glass": ("#dfe9e8", "glass", 0.03, 0), "glass_amber": ("#c9802a", "glass", 0.04, 0), "wine_red": ("#4a0d14", "glass", 0.04, 0),
}


def srgb(c):
    return tuple(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5))


class Palette:
    """What things are made of, numbered: a material with its own colour or another. At most 255."""

    def __init__(self, mats=MATS):
        self.mats, self.at, self.rows = mats, {}, []

    def __call__(self, mat, color=None):
        color = color or self.mats[mat][0]
        key = (mat, color)
        if key not in self.at:
            self.at[key] = len(self.rows)
            self.rows.append(dict(mat=mat, color=color, kind=self.mats[mat][1], rough=self.mats[mat][2], metal=self.mats[mat][3]))
            assert len(self.rows) < 256
        return self.at[key]


def unit(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.where(n > 1e-12, n, 1)


def needed(line, slack, closed=False):
    """Which points of a line keep it within `slack` metres of where it runs. A small ring keeps five."""
    line = np.asarray(line, float)
    n = len(line)
    ring = closed or np.allclose(line[0], line[-1])
    keep = np.zeros(n + 1, bool)
    if closed:                                                                  # round from its first point, by the one farthest off
        line = np.concatenate([line, line[:1]])
        far = int(np.linalg.norm(line - line[0], axis=1).argmax())
        keep[[0, far]], todo = True, [(0, far), (far, n)]
    else:
        keep[[0, n - 1]], todo = True, [(0, n - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        way, off = line[b] - line[a], line[a + 1:b] - line[a]
        t = np.clip(off @ way / max(way @ way, 1e-12), 0, 1)
        off = np.linalg.norm(off - t[:, None] * way, axis=1)
        i = a + 1 + int(off.argmax())
        if off.max() > slack:
            keep[i] = True
            todo += [(a, i), (i, b)]
    kept = np.flatnonzero(keep[:n])
    return kept if not ring or len(kept) > 4 or n < 6 else np.arange(5) * (n if closed else n - 1) // (5 if closed else 4)


class Kit:
    """What is being built: `groups[name]` holds the arrays of each group (a room's things, its glass)."""
    # How much less Low gets; tools/keet_rooms.py asks for less yet.
    LESS = 2                       # its round things have this part of the sides
    CUT = 0.9                      # its long faces are cut this often, for the light at their corners
    SLACK = 0                      # its turned and bent lines may lie this far off the full ones

    def __init__(self, low=False, seed=7, palette=None):
        self.low = low
        self.cut = self.CUT if low else 0.4
        self.rnd = random.Random(seed)
        self.palette = palette or Palette()
        self.groups = {}
        self.group = "things"
        self.lamps = []            # the lights in it: (kind, place, the way it shines)
        self.m = np.eye(4)

    # ------------------------------------------------------------ where and into what
    @contextmanager
    def at(self, x=0.0, y=0.0, z=0.0, turn=0.0, tilt=0.0, roll=0.0, s=1.0):
        """Build inside: moved to (x, y, z), turned about the upright axis, then tipped forward (`tilt`) or aside (`roll`)."""
        was = self.m
        a, b, c = (math.radians(v) for v in (turn, tilt, roll))
        ry = np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]])
        rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
        rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
        m = np.eye(4)
        m[:3, :3] = ry @ rx @ rz * s
        m[:3, 3] = (x, y, z)
        self.m = was @ m
        try:
            yield self
        finally:
            self.m = was

    @contextmanager
    def into(self, group):
        was, self.group = self.group, group
        try:
            yield self
        finally:
            self.group = was

    def lamp(self, kind, x=0.0, y=0.0, z=0.0, way=(0, -1, 0), **more):
        """A light in the piece being built (tools/sparrenhof_inside.py knows the kinds)."""
        way = unit(self.m[:3, :3] @ np.asarray(way, float))
        self.lamps.append(dict(kind=kind, at=(self.m @ np.array([x, y, z, 1.0]))[:3].tolist(), way=way.tolist(), **more))

    def add(self, P, N, T, F, mat, color=None, raw=False):
        """Triangles `F` over points `P` with normals `N` and grain metres `T` (kept as they are if `raw`), in the axes of the
        piece being built."""
        P, N, T, F = np.asarray(P, float), unit(N), np.asarray(T, float), np.asarray(F, int).reshape(-1, 3)
        if not len(F):
            return
        face = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        size = np.linalg.norm(face, axis=1)
        keep = size > 1e-10
        F, face = F[keep], face[keep]
        wrong = (face * N[F].sum(axis=1)).sum(axis=1) < 0
        F[wrong] = F[wrong][:, ::-1]
        R = self.m[:3, :3]
        if np.linalg.det(R) < 0:                             # built as in a mirror
            F = F[:, ::-1]
        if not raw:                                          # no two pieces from the same plank; a flame from its foot
            other = np.array([self.rnd.random() * 3, self.rnd.random() * 3])
            T = T - T.min(axis=0) + other * (self.palette.mats[mat][1] not in ("flame", "fire"))
        g = self.groups.setdefault(self.group, dict(P=[], N=[], T=[], M=[], F=[], n=0))
        g["P"].append(P @ R.T + self.m[:3, 3])
        g["N"].append(unit(N @ R.T))
        g["T"].append(T)
        g["M"].append(np.full(len(P), self.palette(mat, color), np.uint8))
        g["F"].append(F + g["n"])
        g["n"] += len(P)

    # ------------------------------------------------------------ the shapes
    def box(self, x0, x1, y0, y1, z0, z1, mat, r=0.003, grain=None, color=None, skip=""):
        """A box, its edges worn round over `r`; the grain runs along its longest side. `skip`: sides left out ("-y +z")."""
        lo, hi = np.array([min(x0, x1), min(y0, y1), min(z0, z1)], float), np.array([max(x0, x1), max(y0, y1), max(z0, z1)], float)
        size = hi - lo
        g = "xyz".index(grain) if grain else int(np.argmax(size))
        r = 0.0 if self.low or skip else min(r, float(size.min()) * 0.45)
        gone = set(skip.split())
        cuts = [np.linspace(lo[a] + r, hi[a] - r, max(1, math.ceil(size[a] / self.cut)) + 1) for a in range(3)]
        P, N, T, F, at = [], [], [], [], {}
        for a in range(3):
            b, c = (a + 1) % 3, (a + 2) % 3
            for s in (0, 1):
                if ("+" if s else "-") + "xyz"[a] in gone:
                    continue
                k, nb, nc = len(P), len(cuts[b]), len(cuts[c])
                at[(a, s)] = np.arange(k, k + nb * nc).reshape(nb, nc)
                for pb in cuts[b]:
                    for pc in cuts[c]:
                        p, n = np.empty(3), np.zeros(3)
                        p[a], p[b], p[c], n[a] = hi[a] if s else lo[a], pb, pc, 1 if s else -1
                        P.append(p)
                        N.append(n)
                        q = p - lo
                        T.append((q[b], q[c]) if g == a else (q[g], q[3 - a - g]))
                F += grid(at[(a, s)])
        if r > 0:
            def edge(a, s, along, side):
                """The points of face (a, s) in its row along an axis, at one side of the third axis."""
                q = at[(a, s)]
                return q[-side, :] if along == (a + 2) % 3 else q[:, -side]
            for c in range(3):
                a, b = (c + 1) % 3, (c + 2) % 3
                for sa in (0, 1):
                    for sb in (0, 1):
                        F += grid(np.stack([edge(a, sa, c, sb), edge(b, sb, c, sa)]))
            for sx in (0, 1):
                for sy in (0, 1):
                    for sz in (0, 1):
                        F.append((at[(0, sx)][-sy, -sz], at[(1, sy)][-sz, -sx], at[(2, sz)][-sx, -sy]))
        self.add(P, N, T, F, mat, color)

    def quad(self, p, a, b, n, mat, color=None):
        """A flat piece from corner p along a and b, looking to n."""
        p, a, b = (np.asarray(v, float) for v in (p, a, b))
        la, lb = float(np.linalg.norm(a)), float(np.linalg.norm(b))
        na, nb = max(1, math.ceil(la / self.cut)), max(1, math.ceil(lb / self.cut))
        P = [p + a * i / na + b * j / nb for i in range(na + 1) for j in range(nb + 1)]
        T = [(la * i / na, lb * j / nb) for i in range(na + 1) for j in range(nb + 1)]
        self.add(P, [n] * len(P), T, grid(np.arange(len(P)).reshape(na + 1, nb + 1)), mat, color)

    def spray(self, path, wide, mat, side, color=None, plume=False, taper=0.55):
        """A needled twig along `path`: a flat strip, `wide` to either side of it, that the shader cuts into needles (long
        hairs if `plume`). T is (metres along, 1 + 0.1 at the strip's edge; a plume's 2 + 0.1). Seen from both sides."""
        path, side = np.asarray(path, float), unit(side)
        n = len(path)
        w = wide * np.linspace(1, taper, n)
        at = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]) + self.rnd.random() * 3
        P = [path[i] + side * s * w[i] for i in range(n) for s in (-1, 1)]
        T = [(at[i], (2 if plume else 1) + 0.1 * s) for i in range(n) for s in (-1, 1)]
        up = unit(np.cross(side, path[-1] - path[0]))
        up = up * (1 if up[1] >= 0 else -1)
        N = [up + side * s * 0.5 + np.array([0, 0.35, 0]) for _ in range(n) for s in (-1, 1)]
        F = [t for i in range(n - 1) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))]
        with self.into(self.group + ":cut"):
            self.add(P, N, T, F, mat, color, raw=True)

    def leaf(self, p, way, size, mat, droop=0.5, wide=0.42, color=None):
        """A leaf at p along `way`, folded along its rib; the shader cuts its outline. T is (0.1 at its tip, 1 + 0.05 at its side)."""
        way = unit(way)
        side = unit(np.cross(way, (0, 1, 0)) + np.array([1e-6, 0, 0]))
        up = np.cross(side, way)
        rows = (0, 1) if self.low or size < 0.1 else (0, 0.5, 1)
        w, P, T, N = size * wide, [], [], []
        for s in rows:
            c = np.asarray(p, float) + way * size * s - np.array([0, droop * size * 0.5 * s * s, 0])
            for q in (-1, 0, 1):
                P.append(c + side * q * w + up * abs(q) * w * 0.3)
                T.append((0.1 * s, 1 + 0.05 * q))
                N.append(up - side * q * 0.35 + way * 0.35 * droop * s)
        F = [t for i in range(len(rows) - 1) for j in range(2) for t in ((3 * i + j, 3 * i + j + 1, 3 * i + j + 4), (3 * i + j, 3 * i + j + 4, 3 * i + j + 3))]
        with self.into(self.group + ":cut"):
            self.add(P, N, T, F, mat, color, raw=True)

    def cut_up(self, path, *more):
        """A line with its long stretches cut in pieces, and what goes with its points."""
        out, extra = [path[0]], [[m[0]] for m in more]
        for i in range(1, len(path)):
            n = max(1, math.ceil(float(np.linalg.norm(path[i] - path[i - 1])) / self.cut))
            for k in range(1, n + 1):
                out.append(path[i - 1] + (path[i] - path[i - 1]) * k / n)
                for e, m in zip(extra, more):
                    e.append(m[i - 1] + (m[i] - m[i - 1]) * k / n)
        return (np.array(out), *[np.array(e) for e in extra])

    def sweep(self, path, half, mat, shape="round", sides=8, scale=None, up=(0, 1, 0), caps=True, closed=False, color=None, worn=0.003):
        """A rod along `path`. "round": `half` its radius, `sides` round it. "rect": `half` = (along `up`, across), its corners
        worn. `scale`: a factor a ring, for legs that taper."""
        path = np.asarray(path, float)
        scale = np.ones(len(path)) if scale is None else np.asarray(scale, float)
        if self.low and self.SLACK:
            i = needed(np.column_stack([path, scale * np.max(half)]), self.SLACK, closed)
            path, scale = path[i], scale[i]
        if not closed:
            path, scale = self.cut_up(path, scale)
        n = len(path)
        if closed:
            tan = unit(np.roll(path, -1, axis=0) - np.roll(path, 1, axis=0))
        else:
            tan = unit(np.gradient(path, axis=0)) if n > 2 else np.tile(unit(path[1] - path[0]), (2, 1))
        nor = np.asarray(up, float) - tan[0] * np.dot(up, tan[0])
        if np.linalg.norm(nor) < 1e-3:
            nor = np.array([1.0, 0, 0]) - tan[0] * tan[0][0]
            if np.linalg.norm(nor) < 1e-3:
                nor = np.array([0, 0, 1.0])
        nor = unit(nor)
        if shape == "round":
            if self.low:
                sides = max(3, sides // self.LESS)
            t = np.arange(sides + 1) / sides * 2 * np.pi
            ring = np.stack([np.cos(t), np.sin(t)], 1) * half
            rn = np.stack([np.cos(t), np.sin(t)], 1)
        else:
            hu, hv = half
            w = 0.0 if self.low else min(worn, hu * 0.45, hv * 0.45)
            ring, rn = [], []
            for (a, b), (c, d), m in (((hu, -hv + w), (hu, hv - w), (1, 0)), ((hu - w, hv), (-hu + w, hv), (0, 1)),
                                      ((-hu, hv - w), (-hu, -hv + w), (-1, 0)), ((-hu + w, -hv), (hu - w, -hv), (0, -1))):
                ring += [(a, b), (c, d)]
                rn += [m, m]
            ring, rn = np.array(ring + ring[:1]), np.array(rn + rn[:1], float)
        around = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        k = len(ring)
        P, N, T = [], [], []
        for i in range(n):
            nor = unit(nor - tan[i] * np.dot(nor, tan[i]))
            bi = np.cross(tan[i], nor)
            P.append(path[i] + scale[i] * (ring[:, :1] * nor + ring[:, 1:] * bi))
            N.append(rn[:, :1] * nor + rn[:, 1:] * bi)
            T.append(np.stack([np.full(k, along[i]), around], 1))
        P, N, T = np.concatenate(P), np.concatenate(N), np.concatenate(T)
        F = []
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            for q in range(k - 1):
                F += [(i * k + q, i * k + q + 1, j * k + q + 1), (i * k + q, j * k + q + 1, j * k + q)]
        self.add(P, N, T, F, mat, color)
        if caps and not closed:
            for i, s in ((0, -1), (n - 1, 1)):
                cap = P[i * k:i * k + k - 1]
                self.add(cap, np.tile(tan[i] * s, (k - 1, 1)), cap[:, [0, 2]], [(0, q, q + 1) for q in range(1, k - 2)], mat, color)

    def lathe(self, profile, mat, sides=16, x=0.0, z=0.0, y=0.0, color=None, part=(0.0, 1.0), hard=0.62):
        """A turned piece: `profile` of (radius, height) from its foot's middle out, up and over to its top's middle (and down
        inside for a hollow one). Corners sharper than `hard` (radians) stay sharp. `part`: a slice of the turn only."""
        if self.low:
            sides = max(6 if self.LESS == 2 else 5, sides // self.LESS)
        pr = np.asarray(profile, float)
        if self.low and self.SLACK:
            pr = pr[needed(pr, self.SLACK)]
        seg = np.diff(pr, axis=0)
        sn = unit(np.stack([seg[:, 1], -seg[:, 0]], 1))
        rows = []                       # (radius, height, normal out, normal up, metres along the profile)
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(seg, axis=1))])
        quads = []
        for i in range(len(seg)):
            a = sn[i]
            for end in (0, 1):
                j = i - 1 if end == 0 else i + 1
                nn = a
                if 0 <= j < len(seg) and math.acos(float(np.clip(np.dot(a, sn[j]), -1, 1))) < hard:
                    nn = unit(a + sn[j])
                rows.append((*pr[i + end], *nn, run[i + end]))
            quads.append((len(rows) - 2, len(rows) - 1))
        t = part[0] * 2 * np.pi + np.arange(sides + 1) / sides * 2 * np.pi * (part[1] - part[0])
        c, s = np.cos(t), np.sin(t)
        rows = np.array(rows)
        k = sides + 1
        P = np.stack([x + rows[:, :1] * c, np.repeat(rows[:, 1:2] + y, k, 1), z + rows[:, :1] * s], -1).reshape(-1, 3)
        N = np.stack([rows[:, 2:3] * c, np.repeat(rows[:, 3:4], k, 1), rows[:, 2:3] * s], -1).reshape(-1, 3)
        T = np.stack([np.repeat(rows[:, 4:5], k, 1), np.maximum(rows[:, :1], 0.01) * t], -1).reshape(-1, 2)
        F = []
        for a, b in quads:
            for q in range(sides):
                F += [(a * k + q, a * k + q + 1, b * k + q + 1), (a * k + q, b * k + q + 1, b * k + q)]
        self.add(P, N, T, F, mat, color)

    def ball(self, r, mat, x=0.0, y=0.0, z=0.0, sides=10, rows=6, color=None, squash=1.0):
        a = np.linspace(-np.pi / 2, np.pi / 2, max(3, rows // 2 if self.low else rows) + 1)
        self.lathe([(max(0.0, r * math.cos(t)), r * squash * math.sin(t)) for t in a], mat, sides, x, z, y, color, hard=2)

    def cushion(self, x0, x1, y0, y1, z0, z1, mat, r=0.03, mid=1, puff=0.0, color=None, seg=2):
        """Upholstery: a box with full round edges, its top swelling by `puff`."""
        lo, hi = np.array([x0, y0, z0], float), np.array([x1, y1, z1], float)
        c, h = (lo + hi) / 2, (hi - lo) / 2
        rr = np.minimum(r, h * 0.999)
        seg = 1 if self.low else seg
        axes = []
        for a in range(3):
            e = h[a] - rr[a] * (1 - np.sin(np.arange(seg + 1) / seg * np.pi / 2))
            axes.append(np.concatenate([-e[::-1], np.linspace(-e[0], e[0], mid + 1)[1:-1], e]))
        P, F = [], []
        for a in range(3):
            b, d = [(1, 2), (2, 0), (0, 1)][a]
            nb, nd = len(axes[b]), len(axes[d])
            for s in (-1, 1):
                k = len(P)
                for i in range(nb):
                    for j in range(nd):
                        p = np.empty(3)
                        p[a], p[b], p[d] = s * h[a], axes[b][i], axes[d][j]
                        P.append(p)
                for i in range(nb - 1):
                    for j in range(nd - 1):
                        q = k + i * nd + j
                        F += [(q, q + nd, q + nd + 1), (q, q + nd + 1, q + 1)]
        P = np.array(P)
        core = np.clip(P, -(h - rr), h - rr)
        N = unit((P - core) / rr)
        P = core + N * rr
        if puff:
            f = np.clip(1 - (P[:, 0] / h[0]) ** 2, 0, 1) * np.clip(1 - (P[:, 2] / h[2]) ** 2, 0, 1)
            up = np.clip(P[:, 1] / h[1], 0, 1)
            N = unit(N + up[:, None] * puff * np.stack([2 * P[:, 0] / h[0] ** 2, np.zeros(len(P)), 2 * P[:, 2] / h[2] ** 2], 1))
            P = P + np.stack([np.zeros(len(P)), puff * f * up, np.zeros(len(P))], 1)
        across = np.where(np.abs(N[:, 1]) > 0.6, P[:, 2], P[:, 1])
        self.add(P + c, N, np.stack([np.where(np.abs(N[:, 0]) > 0.6, P[:, 2], P[:, 0]), across], 1), F, mat, color)

    def slab(self, outline, y0, y1, mat, r=0.003, color=None, under=True, side=None):
        """A flat piece cut to `outline` ((x, z), round it once), from y0 to y1, its upper edge worn. `side`: another material
        for its edge."""
        o = np.asarray(outline, float)
        o = self.cut_up(np.concatenate([o, o[:1]]))[0][:-1]
        n = len(o)
        if (o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1]).sum() < 0:
            o = o[::-1]
        edge = np.roll(o, -1, axis=0) - o
        en = unit(np.stack([edge[:, 1], -edge[:, 0]], 1))
        soft = (en * np.roll(en, 1, axis=0)).sum(1) > 0.8
        vn = unit(en + np.roll(en, 1, axis=0))
        r = 0.0 if self.low else r
        inner = o - vn * r / np.maximum((vn * en).sum(1), 0.5)[:, None]
        P, N, T, F = [], [], [], []
        run = 0.0
        for i in range(n):
            j = (i + 1) % n
            a, b = (vn[i] if soft[i] else en[i]), (vn[j] if soft[j] else en[i])
            ln = float(np.linalg.norm(edge[i]))
            k = len(P)
            for q, m, t in ((o[i], a, run), (o[j], b, run + ln)):
                for y in (y0, y1 - r):
                    P.append((q[0], y, q[1]))
                    N.append((m[0], 0, m[1]))
                    T.append((t, y))
            F += [(k, k + 1, k + 3), (k, k + 3, k + 2)]
            if r:
                P += [(inner[i][0], y1, inner[i][1]), (inner[j][0], y1, inner[j][1])]
                N += [(0, 1, 0)] * 2
                T += [(run, y1), (run + ln, y1)]
                F += [(k + 1, k + 4, k + 5), (k + 1, k + 5, k + 3)]
            run += ln
        self.add(P, N, T, F, side or mat, color if side is None else None)
        tri = ears(o)
        flat = [(p[0], y1, p[1]) for p in inner]
        long = 0 if np.ptp(o[:, 0]) >= np.ptp(o[:, 1]) else 1
        t = [(p[long], p[1 - long]) for p in inner]
        self.add(flat, [(0, 1, 0)] * n, t, tri, mat, color)
        if under:
            self.add([(p[0], y0, p[1]) for p in o], [(0, -1, 0)] * n, t, tri, mat, color)

    def sheet(self, fn, nu, nv, mat, out=None, both=False, color=None, grain=1.0):
        """A bent sheet: `fn(u, v)` its points for u, v from 0 to 1. `out`: a point it bulges away from (else its normals as
        they come). `both`: seen from both sides."""
        if self.low:
            nu, nv = max(1, nu // self.LESS), max(1, nv // self.LESS)
        g = np.array([[fn(i / nu, j / nv) for j in range(nv + 1)] for i in range(nu + 1)], float)
        N = np.cross(np.gradient(g, axis=0), np.gradient(g, axis=1))
        # Where a side runs into a point its corners have no direction of their own: the next row's.
        for row, beside in ((np.s_[0], np.s_[1]), (np.s_[-1], np.s_[-2]), (np.s_[:, 0], np.s_[:, 1]), (np.s_[:, -1], np.s_[:, -2])):
            none = np.linalg.norm(N[row], axis=1) < 1e-10
            N[row][none] = N[beside][none]
        N = unit(N).reshape(-1, 3)
        P = g.reshape(-1, 3)
        if out is not None and ((P - np.asarray(out, float)) * N).sum() < 0:
            N = -N
        u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=2).mean(1))]) * grain
        v = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g, axis=1), axis=2).mean(0))]) * grain
        T = np.stack(np.meshgrid(u, v, indexing="ij"), -1).reshape(-1, 2)
        w = nv + 1
        F = []
        for i in range(nu):
            for j in range(nv):
                q = i * w + j
                F += [(q, q + w, q + w + 1), (q, q + w + 1, q + 1)]
        self.add(P, N, T, F, mat, color)
        if both:
            self.add(P, -N, T, F, mat, color)


def grid(at):
    """The triangles between the points of a table of point numbers."""
    a, b, c, d = at[:-1, :-1].ravel(), at[1:, :-1].ravel(), at[1:, 1:].ravel(), at[:-1, 1:].ravel()
    return [*zip(a, b, c), *zip(a, c, d)]


def ears(o):
    """A simple polygon (turning left all the way round) as triangles, an ear at a time."""
    idx = list(range(len(o)))
    out = []

    def cross(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(idx) > 3:
        for q in range(len(idx)):
            i, j, k = idx[q - 1], idx[q], idx[(q + 1) % len(idx)]
            if cross(o[i], o[j], o[k]) <= 1e-12:
                continue
            if any(cross(o[i], o[j], o[p]) >= 0 and cross(o[j], o[k], o[p]) >= 0 and cross(o[k], o[i], o[p]) >= 0 for p in idx if p not in (i, j, k)):
                continue
            out.append((i, j, k))
            idx.pop(q)
            break
        else:
            idx.pop(0)
    out.append(tuple(idx))
    return out


def curve(points, n):
    """A smooth line through `points` (a Catmull-Rom spline), `n` steps between each two."""
    p = np.asarray(points, float)
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        for t in np.arange(n) / n:
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2])
    return np.array(out)


def circle(r, n, x=0.0, z=0.0, rz=None):
    t = np.arange(n) / n * 2 * np.pi
    return np.stack([x + r * np.cos(t), z + (rz or r) * np.sin(t)], 1)


def round_rect(w, d, r, n=4, x=0.0, z=0.0):
    """The outline of a rectangle w by d round (x, z), its corners round over r."""
    out = []
    for cx, cz, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            out.append((x + cx + r * math.cos(a), z + cz + r * math.sin(a)))
    return np.array(out)
