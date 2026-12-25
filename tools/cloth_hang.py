"""Clothes as they hang on a hanger or on a hook: `tools/clothes.npz`, which tools/home_things.py hangs under a rail (`garment`)
or on a wall (`on_a_hook`).

Each is cut from flat patterns of our own (a front and a back, sewn along the shoulders, the sleeves and the sides), pulled over
a hanger and let go in Blender's own cloth simulation until it is at rest: its shoulders slope as the hanger does, its sleeves
hang, its folds are where cloth has them. Then it is thinned out to a few faces, which keep the light of the folds they lost
(the fine cloth's normals), and gets what is sewn on it: a collar, a placket with its buttons, cuffs, a rib, a pocket, a hem.

    blender -b --python-exit-code 1 -P tools/cloth_hang.py -- [--only shirt jumper ...] [--raw <folder>] [--out <file>] [--join <file> ...]

--raw leaves the cloth's points there, and takes them from there if they are there already (only the sewing is done again). A
garment takes about a minute; several at once is fine, each with --only and an --out of its own; --join puts such files together.

Lengths are metres. In the file a garment hangs from the rail's middle at the origin, y up, its width along x, its front to -z;
one that hangs by the loop in its neck has the hook there, where it comes out of the wall (z 0).
Its arrays: P points, N normals, T the cloth's own two directions (its pattern's metres), F triangles, M what a triangle is
of (0 its cloth, 1 a button), for each of `SIZES` (how many faces).
"""
import argparse
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "clothes.npz")
SIZES = {"fine": 2600, "far": 900}   # faces of a shirt's cloth: hung apart, and packed on a full rail where only edges show
RAIL = 0.0125                        # the rail's radius: a hanger's hook lies on it
BAR = 0.0082                         # the cloth's distance from the middle of the hanger's arm: the arm is 0.0062 thick (half)
NECK = 0.082                         # the hanger's own neck under the rail's middle: here its two arms begin


# ---- The hanger -------------------------------------------------------------------------------------------------------
def arm(t, half):
    """The hanger's arm, `t` from its neck (0) to its tip (1), `half` its length across: (out, up from the neck, forward)."""
    x = half * t
    up = 0.012 - 0.2 * x - 0.55 * x * x - 0.016 * max(0.0, (t - 0.86) / 0.14) ** 2
    return x, up, 0.012 * t * t


def bar(half):
    """The hanger's whole back, from one tip to the other (x, y up from the rail's middle, z forward is -)."""
    ts = np.linspace(0, 1, 15)
    right = [arm(t, half) for t in ts]
    return np.array([(-x, -NECK + u, -f) for x, u, f in right[::-1]] + [(x, -NECK + u, -f) for x, u, f in right[1:]])


# ---- The patterns -----------------------------------------------------------------------------------------------------
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bend(a, b, c, n=8):
    """A curve from a to c that leaves towards b (a quadratic Bezier)."""
    a, b, c = (np.array(v, float) for v in (a, b, c))
    t = np.linspace(0, 1, n + 1)[:, None]
    return (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c


def top(chest, long_, neck, shoulder, drop, deep, sleeve, cuff, angle, front, back=0.018, flare=0.0, tail=0.0, waist=0.0, vee=False):
    """A garment for the trunk, its right half: `chest` half its width, `long_` its length, `neck` half its opening, `shoulder` out
    to the sleeve's seam and `drop` down to it, `deep` the armhole, `sleeve` its length (0: none), `cuff` its width at its end,
    `angle` down from level as it lies flat, `front` and `back` how far the neckline dips. `flare`: how much wider its hem is;
    `tail`: how far its sides are cut up; `waist`: how far it is drawn in there; `vee`: its neck runs straight down to a point. Its
    parts, in turn from the middle of the neck:
    (name, whether front and back are sewn together there, points of the front, points of the back)."""
    N, S = (neck, 0.0), (shoulder, -drop)
    U, H = (chest, -drop - deep), (chest + flare, -long_ + tail)
    nf = bend((0, -front), (neck * 0.62, -front * 0.5) if vee else (neck * 0.92, -front), N, 9)
    nb = bend((0, -back), (neck * 0.72, -back), N, 9)
    side = [U] + [(chest + flare * t - waist * math.sin(math.pi * min(1, t * 1.25)) ** 2, U[1] + (H[1] - U[1]) * t) for t in np.linspace(0.12, 1, 9)]
    hem = np.array([(H[0] * (1 - t), H[1] - tail * smooth(0, 0.75, t)) for t in np.linspace(0, 1, 13)])
    if not sleeve:
        hole = np.concatenate([bend(S, (S[0] - 0.02, (S[1] + U[1]) / 2 - 0.02), (S[0] + 0.012, U[1] + 0.05), 8), bend((S[0] + 0.012, U[1] + 0.05), (S[0] + 0.02, U[1]), U, 5)[1:]])
        return [("neck", False, nf, nb), ("shoulder", True, [N, S], None), ("arm", False, hole, hole), ("side", True, side, None), ("hem", False, hem, hem)]
    a = math.radians(angle)
    way, across = np.array([math.cos(a), -math.sin(a)]), np.array([-math.sin(a), -math.cos(a)])
    C1 = np.array(S) + way * sleeve
    C2 = C1 + across * cuff
    over = np.concatenate([[N], bend(np.array(S) - np.array([0.03, -0.03 * drop / (shoulder - neck)]), S, np.array(S) + way * 0.04, 5), [C1]])
    under = np.concatenate([[C2], bend(np.array(U) + (C2 - np.array(U)) * 0.22, U, (U[0], U[1] - 0.05), 6), side[1:]])
    return [("neck", False, nf, nb), ("shoulder", True, over, None), ("cuff", False, [C1, C2], [C1, C2]), ("side", True, under, None), ("hem", False, hem, hem)]


def legs(waist, hip, crotch, long_, foot, knee=0.115):
    """Trousers, their right half: from the middle of the waist round one leg to the crotch."""
    out = [(waist, 0), (waist + 0.016, -0.06), (hip, -crotch * 0.8), (hip * 0.98, -crotch - 0.12), (0.012 + knee * 1.75, -long_ * 0.6), (0.012 + foot, -long_)]
    inner = [(0.012, -long_), (0.012, -long_ * 0.6), (0.014, -crotch - 0.06), (0, -crotch)]
    return [("waist", False, [(0, 0), (waist, 0)], [(0, 0), (waist, 0)]), ("outer", True, out, None), ("foot", False, [out[-1], inner[0]], [out[-1], inner[0]]), ("inner", True, inner, None)]


# `cut`: the pattern; `half`: the hanger's reach; `h`: the cloth's mesh; `mass` kilos a square metre, `stiff` against bending
# (millionths of a newton metre), `thick` how thick it is; `sewn`: what comes on it; `clips`: hung by its waist from two clips so
# far from the middle; `hook`: hung by the loop in its neck, its back to a wall; `hems`: how much stiffer its hems are (turned over
# and stitched); `open`: how wide its sleeves are open when it is let go (short ones: they hang as tubes); `faces`: of `SIZES`.
CLOTHES = {
    "shirt": dict(cut=top(0.278, 0.77, 0.074, 0.232, 0.052, 0.245, 0.585, 0.112, 34, 0.078, tail=0.055), half=0.212, h=0.0115, mass=0.13, stiff=12, thick=0.0012, sewn="shirt"),
    "blouse": dict(cut=top(0.25, 0.68, 0.078, 0.2, 0.05, 0.215, 0.55, 0.1, 36, 0.1, flare=0.02, waist=0.012, tail=0.03), half=0.198, h=0.011, mass=0.1, stiff=5, thick=0.001, sewn="shirt", seed=5),
    "tee": dict(cut=top(0.265, 0.7, 0.085, 0.222, 0.05, 0.2, 0.205, 0.15, 36, 0.088), half=0.206, h=0.0115, mass=0.17, stiff=14, hems=40, open=0.045, thick=0.0012, sewn="tee", seed=8),
    "child": dict(cut=top(0.178, 0.45, 0.068, 0.146, 0.032, 0.138, 0.128, 0.1, 36, 0.062), half=0.14, h=0.0085, mass=0.17, stiff=14, hems=40, open=0.03, thick=0.0012, sewn="tee", seed=11, faces=1.15),
    "jumper": dict(cut=top(0.275, 0.665, 0.092, 0.245, 0.055, 0.23, 0.55, 0.09, 36, 0.075), half=0.212, h=0.0125, mass=0.36, stiff=45, thick=0.0035, sewn="knit", seed=3),
    "dress": dict(cut=top(0.228, 1.02, 0.095, 0.158, 0.035, 0.2, 0, 0, 0, 0.13, back=0.06, flare=0.14, waist=0.03), half=0.185, h=0.0125, mass=0.12, stiff=5, thick=0.001, sewn="dress", seed=14),
    "jacket": dict(cut=top(0.272, 0.74, 0.082, 0.236, 0.05, 0.245, 0.6, 0.135, 48, 0.09), half=0.222, h=0.013, mass=0.42, stiff=120, thick=0.004, sewn="jacket", seed=6),
    "coat": dict(cut=top(0.278, 1.04, 0.084, 0.238, 0.05, 0.25, 0.61, 0.145, 50, 0.09, flare=0.035), half=0.222, h=0.014, mass=0.5, stiff=160, thick=0.005, sewn="jacket", seed=9),
    "coat_hook": dict(cut=top(0.278, 1.0, 0.084, 0.228, 0.05, 0.25, 0.6, 0.145, 54, 0.09, flare=0.035), hook=True, h=0.014, mass=0.5, stiff=140, thick=0.005, sewn="jacket", seed=9),
    "work_hook": dict(cut=top(0.284, 0.74, 0.08, 0.236, 0.05, 0.25, 0.59, 0.12, 50, 0.08), hook=True, h=0.013, mass=0.36, stiff=60, thick=0.0025, sewn="work", seed=21),
    "child_hook": dict(cut=top(0.2, 0.56, 0.068, 0.168, 0.036, 0.18, 0.4, 0.1, 48, 0.062, flare=0.03), hook=True, h=0.0105, mass=0.3, stiff=50, thick=0.0018, sewn="work", seed=33),
    "robe_hook": dict(cut=top(0.3, 1.12, 0.086, 0.25, 0.045, 0.27, 0.5, 0.17, 50, 0.4, flare=0.02, vee=True), hook=True, h=0.0145, mass=0.4, stiff=60, thick=0.005, sewn="robe", seed=17),
    "trousers": dict(cut=legs(0.2, 0.246, 0.25, 1.0, 0.19), clips=0.165, h=0.0125, mass=0.28, stiff=28, thick=0.0016, sewn="waist", seed=4),
}


def outline(cut, back):
    """The whole outline of the front (or back), its right half and that one mirrored: points, the name of each stretch, sewn or not."""
    pts, names = [], []
    for side in (1, -1):
        for name, sewn, f, b in cut if side > 0 else cut[::-1]:
            line = np.array(f if sewn or not back else b, float)
            line = line if side > 0 else line[::-1] * [-1, 1]
            for p, q in zip(line, line[1:]):
                pts.append((p, q))
                names.append((name, sewn, side))
    return pts, names


def sampled(cut, back, h):
    """The outline at even steps: points, and for each the stretch it begins."""
    out, tags = [], []
    pts, names = outline(cut, back)
    i = 0
    while i < len(pts):
        j = i
        while j + 1 < len(pts) and names[j + 1] == names[i]:
            j += 1
        line = np.array([pts[i][0]] + [q for _, q in pts[i:j + 1]])
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        # A sewn stretch gets its points the same way round on both sides, or they would not meet.
        n = max(1, round(run[-1] / h))
        for s in np.linspace(0, run[-1], n + 1)[:-1]:
            out.append((np.interp(s, run, line[:, 0]), np.interp(s, run, line[:, 1])))
            tags.append(names[i])
        i = j + 1
    keep = [k for k in range(len(out)) if math.dist(out[k], out[k - 1]) > h * 0.2]
    return np.array([out[k] for k in keep]), [tags[k] for k in keep]


def within(p, ring):
    """Which points lie in a closed outline."""
    x, y = p[:, 0], p[:, 1]
    hit = np.zeros(len(p), bool)
    for a, b in zip(ring, np.roll(ring, -1, axis=0)):
        cross = (a[1] > y) != (b[1] > y)
        with np.errstate(divide="ignore", invalid="ignore"):
            hit ^= cross & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
    return hit


def off(p, a, b):
    """How far points lie from stretches a-b (the nearest)."""
    best = np.full(len(p), 1e9)
    for q, r in zip(a, b):
        d = r - q
        t = np.clip(((p - q) @ d) / max(d @ d, 1e-12), 0, 1)
        best = np.minimum(best, np.linalg.norm(p - q - t[:, None] * d, axis=1))
    return best


def sewn_up(g):
    """Front and back as one net: flat points, triangles, which side each point is on (1 front, -1 back, 0 a seam), and the open
    edges by name."""
    h, rnd = g["h"], np.random.default_rng(g.get("seed", 1))
    P, F, side, opens = [], [], [], {}
    seam = {}
    for back in (False, True):
        ring, tags = sampled(g["cut"], back, h)
        lo, hi = ring.min(0), ring.max(0)
        ys = np.arange(lo[1], hi[1], h * math.sqrt(3) / 2)
        grid = np.array([(x + (k % 2) * h / 2, y) for k, y in enumerate(ys) for x in np.arange(lo[0] - h, hi[0] + h, h)])
        grid += rnd.uniform(-0.12, 0.12, grid.shape) * h
        grid = grid[within(grid, ring)]
        grid = grid[off(grid, ring, np.roll(ring, -1, axis=0)) > 0.62 * h]
        pts = np.concatenate([ring, grid])
        n = len(ring)
        v, _, f, *_ = delaunay_2d_cdt([Vector(p) for p in pts], [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-7)
        assert len(v) == len(pts), "the outline crosses itself"
        num = []
        for i, p in enumerate(pts):
            key = (round(p[0], 5), round(p[1], 5))
            on_seam = i < n and (tags[i][1] or tags[i - 1][1])
            if on_seam and key in seam:
                num.append(seam[key])
                continue
            num.append(len(P))
            if on_seam:
                seam[key] = len(P)
            P.append(p)
            side.append(0 if on_seam else -1 if back else 1)
        for t in f:
            t = [num[i] for i in t]
            a, b, c = (np.array(P[i]) for i in t)
            turn = (b - a)[0] * (c - a)[1] - (b - a)[1] * (c - a)[0]
            F.append(t if (turn > 0) == back else t[::-1])                 # the front looks to -z
        for i in range(n):
            if not tags[i][1]:
                opens.setdefault((tags[i][0], tags[i][2] if tags[i][0] in ("cuff", "arm", "foot") else 0), []).append((num[i], num[(i + 1) % n]))
    return np.array(P), np.array(F), np.array(side), opens


# ---- Hung up ------------------------------------------------------------------------------------------------------------
def V(p):
    """x across, y up, front to -z: Blender's z is up and its front -y."""
    return np.stack([p[:, 0], p[:, 2], p[:, 1]], 1)


def solid(name, P, F):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in V(np.array(P))], [], [tuple(f) for f in F])
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    c = o.modifiers.new("hit", "COLLISION")
    o.collision.thickness_outer, o.collision.thickness_inner = 0.002, 0.004
    o.collision.cloth_friction, o.collision.damping = 12, 0.6
    return o, c


def tube(line, r, sides=12):
    """A round bar along a line, its ends round."""
    line = np.asarray(line, float)
    way = np.gradient(line, axis=0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    ends = [(line[0] - way[0] * r * math.sin(a), r * math.cos(a), way[0]) for a in (1.35, 0.9, 0.45)]
    tail = [(line[-1] + way[-1] * r * math.sin(a), r * math.cos(a), way[-1]) for a in (0.45, 0.9, 1.35)]
    P, F = [], []
    rows = ends + [(p, r, w) for p, w in zip(line, way)] + tail
    for p, q, w in rows:
        a = np.cross(w, (0, 0, 1.0))
        a /= np.linalg.norm(a)
        b = np.cross(w, a)
        P += [p + q * (math.cos(t) * a + math.sin(t) * b) for t in np.linspace(0, 2 * math.pi, sides, endpoint=False)]
    for i in range(len(rows) - 1):
        for k in range(sides):
            F.append((i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k))
    F += [tuple(range(sides))[::-1], tuple(range((len(rows) - 1) * sides, len(rows) * sides))]
    return P, F


def hung(name, g):
    """The garment at rest, as fine as it was sewn: its points."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    flat, F, side, opens = sewn_up(g)
    ring = np.array([(flat[a], flat[b]) for a, b in {tuple(sorted(e)) for f in F for e in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0]))} if side[a] == 0 and side[b] == 0])
    room = off(flat, ring[:, 0], ring[:, 1]) if len(ring) else np.full(len(flat), 1.0)
    clips, hook = g.get("clips"), g.get("hook")
    y0, drop, lies = -0.112, np.zeros(len(flat)), np.zeros(len(flat), bool)
    by_hanger = not clips and not hook
    if by_hanger:                                                          # its shoulder seams lie on the hanger's arms, and there they stay
        y0 = 0.0
        seam_line = np.array(next(q for part, _, q, _ in g["cut"] if part == "shoulder"), float)
        x = np.abs(flat[:, 0])
        on_arm = np.array([arm(min(1.0, v / g["half"]), g["half"])[1] for v in np.clip(x, seam_line[0][0], None)])
        cut_at = np.interp(np.clip(x, seam_line[0][0], g["half"]), seam_line[:, 0], seam_line[:, 1])
        drop = -NECK + on_arm - cut_at
        under = np.where(x < g["half"] * 0.99, np.maximum(0, np.interp(x, seam_line[:, 0], seam_line[:, 1]) - flat[:, 1]), 9.0)
        lies = (under < BAR * math.pi / 2) & (x > seam_line[0][0] - 1e-6)
    rnd = np.random.default_rng(g.get("seed", 1) + 100)
    uneven = np.zeros(len(flat))
    for _ in range(9):
        uneven += np.sin(flat @ (rnd.normal(size=2) * [26, 16]) + rnd.uniform(0, 6.3) + 1.7 * side)
    full = np.minimum(0.95 * room, 0.0135 + 0.006 * smooth(0.1, 0.4, -flat[:, 1])) * (1 + 0.10 * uneven)
    if g.get("open"):                                                      # its sleeves let go as open tubes: their ends then stay round
        reach = max(q[0] for part, _, line, _ in g["cut"] if part == "shoulder" for q in line[:-1])
        full = np.maximum(full, np.minimum(0.75 * room, g["open"]) * smooth(reach * 0.96, reach * 1.2, np.abs(flat[:, 0])))
    P = np.stack([flat[:, 0], flat[:, 1] + y0 + drop, -side * full], 1)
    if hook:                                                               # its back to the wall, a small stretch of its neck held where the loop is
        nape = np.array(sorted({i for e in opens[("neck", 0)] for i in e if side[i] < 0}), int)
        y0 = -0.014 - flat[nape, 1].min()
        P[:, 1] += y0 + 0.112
        P[:, 2] -= full.max() + 0.005
        lies[nape[np.abs(flat[nape, 0]) < 0.018]] = True
        P[lies, 2] = -0.018
        a, b, c = 0.9, -1.8, 0.09
        solid("wall", [(x, y, z) for x in (-a, a) for y in (b, 0.5) for z in (0.0, c)], [(0, 4, 6, 2), (1, 3, 7, 5), (0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3)])
        bpy.data.objects["wall"].collision.cloth_friction = 4
    if by_hanger:                                                          # over the arm and down its two sides
        a = np.minimum(under / BAR, math.pi / 2)
        round_it = np.stack([flat[:, 0], drop + cut_at + BAR * np.cos(a) - np.maximum(0, under - BAR * math.pi / 2), -side * np.maximum(BAR * np.sin(a), np.where(lies, 0, full))], 1)
        P = np.where((under < 0.03)[:, None] & (x > seam_line[0][0] - 1e-6)[:, None], round_it, P)
        nape = np.array([i for i in {i for e in opens[("neck", 0)] for i in e} if side[i] < 0], int)
        P[nape, 2] = 0.009 + 0.011 * (1 - np.minimum(1, x[nape] / seam_line[0][0]) ** 2)    # and its neck stays behind the hanger's hook
        lies[nape] = True
    if by_hanger:                                                          # the hanger's arms come forward a little, and the shoulders with them
        P[:, 2] -= np.array([arm(min(1, abs(x) / g["half"]), g["half"])[2] for x in flat[:, 0]])
        solid("hanger", *tube(bar(g["half"]), 0.0062))
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in V(P)], [], [tuple(f) for f in F])
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.shape_key_add(name="Basis")
    rest = np.stack([flat[:, 0], flat[:, 1] + y0 + drop, -side * np.minimum(0.3 * room, 0.003)], 1)
    key = o.shape_key_add(name="cut")
    key.data.foreach_set("co", V(rest).ravel())
    key.value = 0
    c = o.modifiers.new("cloth", "CLOTH")
    s, k = c.settings, c.collision_settings
    area = sum(p.area for p in me.polygons)
    s.quality = 5                                                          # more, and it comes to rest no better but takes ten times as long
    # Blender counts in frames and pulls down with 0.00981 m a frame a frame. A point has to weigh some tenths of a kilo beside its
    # springs, or their stiffness is all that is left; the stiffness against bending then follows from the cloth's own.
    s.mass = 2.3 * g["mass"]
    pull = s.mass / (area / len(P)) * 0.00981 / (g["mass"] * 9.81)
    falls = 170 if hook else 100                                           # its shoulders have further to go
    for frame, air in ((1, 1.0), (falls, 1.0), (falls + 40, 10.0)):        # it falls as in air, and at the end comes to rest as in water
        s.air_damping = air
        s.keyframe_insert("air_damping", frame=frame)
    s.bending_model = "ANGULAR"
    s.tension_stiffness, s.compression_stiffness, s.shear_stiffness, s.bending_stiffness = 16, 10, 5, g["stiff"] * 1e-6 * pull / (0.087 * g["h"])
    s.tension_damping = s.compression_damping = 5
    s.shear_damping, s.bending_damping = 5, 0.5
    s.rest_shape_key = key
    k.collision_quality, k.distance_min = 2, 0.0022
    k.use_self_collision, k.self_distance_min, k.self_friction = True, 0.0016 + 0.5 * g["thick"], 4
    if clips:                                                              # two clips hold its waist, front and back together
        lies = (flat[:, 1] > -0.024) & (np.abs(np.abs(flat[:, 0]) - clips) < 0.017)
    hold = o.vertex_groups.new(name="hold")
    hold.add([int(i) for i in np.flatnonzero(lies)], 1.0, "REPLACE")
    s.vertex_group_mass, s.pin_stiffness = "hold", 1
    if g.get("hems"):                                                      # turned over and stitched, an edge bends far less than the cloth
        edge = np.array([(flat[a], flat[b]) for (part, _), es in opens.items() if part in ("cuff", "hem", "arm") for a, b in es])
        stiff = o.vertex_groups.new(name="hems")
        for i, d in enumerate(off(flat, edge[:, 0], edge[:, 1])):
            stiff.add([i], float(1 - smooth(0.016, 0.03, d)), "REPLACE")
        s.vertex_group_bending, s.bending_stiffness_max = "hems", min(9000, s.bending_stiffness * g["hems"])
    last = falls + 120
    c.point_cache.frame_start, c.point_cache.frame_end = 1, last
    shots = []
    for f in range(1, last + 1):
        scene.frame_set(f)
        if f > last - 6:
            ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
            p = np.zeros(len(ev.vertices) * 3, np.float32)
            ev.vertices.foreach_get("co", p)
            shots.append(p.reshape(-1, 3).astype(float))
    print(f"  {name}: {len(P)} points, still moves {1000 * np.linalg.norm(shots[-1] - shots[0], axis=1).mean():.2f} mm in the last {len(shots) - 1} frames", flush=True)
    end = V(np.mean(shots, 0))
    pairs = np.array(sorted({tuple(sorted(e)) for f in F for e in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0]))}))
    by_arm = (under < 0.07) & ~lies if by_hanger else np.zeros(len(flat), bool)
    for turn in range(9):                                                  # the net's own unrest, most of it where the hanger's arm holds it
        near, many = np.zeros_like(end), np.zeros(len(end))
        for x, y in (pairs.T, pairs.T[::-1]):
            np.add.at(near, x, end[y])
            np.add.at(many, x, 1)
        end += np.where(lies, 0, np.where(by_arm, 0.4, 0.3 if turn < 2 else 0))[:, None] * (near / many[:, None] - end)
    return dict(flat=flat, F=F, side=side, P=end, lies=lies)


# ---- Thinned out, and what is sewn on it ----------------------------------------------------------------------------------
def unit(v):
    return v / np.maximum(1e-12, np.linalg.norm(v, axis=-1, keepdims=True))


def normals(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    out = np.zeros_like(P)
    for k in range(3):
        np.add.at(out, F[:, k], n)
    return unit(out)


def smoothed(raw, cut, reach=0.07, rounds=24):
    """The ends of short sleeves without their small creases, which a handful of faces draws as crumpled paper: each point between
    its neighbours, by turns in and out again, so that the opening keeps its width."""
    P, flat = raw["P"].copy(), raw["flat"]
    C1, C2 = np.array(next(a for name, _, a, _ in cut if name == "cuff"), float)
    along = unit(C2 - C1)
    out = np.array([-along[1], along[0]]) * (1 if along[1] < 0 else -1)
    out = out if out[0] > 0 else -out
    at = np.stack([np.abs(flat[:, 0]), flat[:, 1]], 1)
    w = np.clip(1 + (at - C1) @ out / reach, 0, 1) * (at[:, 0] > C1[0] - 0.3 * reach)
    w = np.where((at - C1) @ out > -reach, w, 0)[:, None]
    e = np.unique(np.sort(np.concatenate([raw["F"][:, [0, 1]], raw["F"][:, [1, 2]], raw["F"][:, [2, 0]]]), axis=1), axis=0)
    many = np.bincount(e.ravel(), minlength=len(P))[:, None]
    for i in range(rounds):
        s = np.zeros_like(P)
        np.add.at(s, e[:, 0], P[e[:, 1]])
        np.add.at(s, e[:, 1], P[e[:, 0]])
        P += w * (0.6 if i % 2 == 0 else -0.62) * (s / np.maximum(many, 1) - P)
    return dict(raw, P=P)


def thinned(raw, n):
    """The cloth with about `n` faces: points, normals (of the fine cloth), pattern, side, triangles."""
    P, F, flat, side = raw["P"], raw["F"], raw["flat"], raw["side"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new("cloth")
    me.from_pydata([tuple(p) for p in P], [], [tuple(f) for f in F])
    a = me.attributes.new("flat", "FLOAT_VECTOR", "POINT")
    of = np.concatenate([flat, 0.3 * side[:, None]], 1)
    a.data.foreach_set("vector", of.ravel())
    o = bpy.data.objects.new("cloth", me)
    bpy.context.scene.collection.objects.link(o)
    d = o.modifiers.new("less", "DECIMATE")
    d.ratio, d.use_collapse_triangulate = min(1.0, n / len(F)), True
    whole = o.vertex_groups.new(name="less here")                          # over the hanger's arm it stays round
    whole.add([int(i) for i in np.flatnonzero(~raw["lies"])], 1.0, "REPLACE")
    whole.add([int(i) for i in np.flatnonzero(raw["lies"])], 0.02, "REPLACE")
    ends = np.unique(np.array(rims(F)))
    whole.add([int(i) for i in ends if not raw["lies"][i]], 0.3, "REPLACE")            # where it ends it stays round too: seven corners made paper of a sleeve
    d.vertex_group, d.vertex_group_factor = "less here", 1.0
    bm = bmesh.new()
    bm.from_mesh(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data)
    bmesh.ops.dissolve_degenerate(bm, dist=0.0015, edges=bm.edges[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for _ in range(3):                                                     # no slivers where it is flat
        level = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(9) < 0.3]
        bmesh.ops.beautify_fill(bm, faces=bm.faces[:], edges=level, method="ANGLE")
    bm.verts.index_update()
    p = np.array([v.co for v in bm.verts], float)
    was = np.array([v[bm.verts.layers.float_vector["flat"]] for v in bm.verts], float)
    f = np.array([[v.index for v in t.verts] for t in bm.faces])
    bm.free()
    # Its pattern, its side and its normals: from the nearest place on the fine cloth, of the layer it was in.
    N, own = normals(P, F), normals(p, f)
    tree = BVHTree.FromPolygons([tuple(q) for q in P], [tuple(t) for t in F])
    q_flat, q_side, q_n = np.zeros((len(p), 2)), np.zeros(len(p)), np.zeros((len(p), 3))
    for i, at in enumerate(p):
        best = None
        for hit, m, t, far in tree.find_nearest_range(tuple(at), 0.012):
            w = far + (0.01 if np.dot(m, own[i]) < 0.2 else 0) + 0.3 * np.linalg.norm(of[F[t]] - was[i], axis=1).min()
            if best is None or w < best[0]:
                best = (w, np.array(hit), t)
        if best is None:
            hit, m, t, far = tree.find_nearest(tuple(at))
            best = (far, np.array(hit), t)
        _, hit, t = best
        A, B, C = P[F[t]]
        e0, e1, e2 = B - A, C - A, hit - A
        d00, d01, d11, d20, d21 = e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1
        den = max(d00 * d11 - d01 * d01, 1e-18)
        v, w = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
        b = np.clip([1 - v - w, v, w], 0, 1)
        b /= b.sum()
        q_flat[i], q_n[i] = b @ flat[F[t]], b @ N[F[t]]
        s = side[F[t]]
        q_side[i] = s[np.argmax(np.abs(s))] if np.abs(s).max() else 0
    q_n = unit(q_n)
    q_n = np.where((q_n * own).sum(1, keepdims=True) < 0.1, own, unit(q_n * 0.8 + own * 0.2))
    return p, q_n, q_flat, q_side, f


def parted(p, n, flat, side, f, gap, rounds=16, reach=0.006):
    """Its front and its back nowhere nearer to one another than `gap` metres: thinned out, one came through the other here and
    there, a dark hole in what lay before it. `reach`: how far it may have come through, and how far a point may go."""
    was, p, n = p, p.copy(), unit(n)
    middle, of = flat[f].mean(1), np.sign(side[f].sum(1))
    for _ in range(rounds):
        tree = BVHTree.FromPolygons([tuple(q) for q in p], [tuple(t) for t in f])
        move, many = np.zeros_like(p), np.zeros(len(p))
        for i, (q, m) in enumerate(zip(p, n)):
            go = 0.0
            while go < reach + gap:
                hit, look, t, far = tree.ray_cast(Vector(q + m * (reach - go)), Vector(-m), reach + gap - go)
                if hit is None:
                    break
                go += far + 1e-5
                if i in f[t] or np.dot(look, m) > -0.3 or of[t] * side[i] >= 0 or np.linalg.norm(middle[t] - flat[i]) > 0.04:
                    continue                                               # not the same place on its other side
                lack = m * (gap + reach - go) / 2
                move[i] += lack
                many[i] += 1
                move[f[t]] -= lack
                many[f[t]] += 1
                break
        if not many.any():
            break
        p += move / np.maximum(many, 1)[:, None]
        far = np.linalg.norm(p - was, axis=1, keepdims=True)
        p = was + (p - was) * np.minimum(1, reach / np.maximum(far, 1e-9))
    return p


def rims(f):
    """The edges that one face has: the openings."""
    n = {}
    for t in f:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            n[(a, b)] = 1
    return [(a, b) for a, b in n if (b, a) not in n]


class Sewing:
    """The garment's own arrays, and what is laid on its cloth."""

    def __init__(self, p, n, flat, side, f, thick):
        self.p, self.n, self.flat, self.f, self.thick, self.side = p, n, flat, f, thick, side
        own = side[f]
        self.front = own.sum(1) > 0
        self.out = [[], [], [], [], []]
        self.count = 0

    def add(self, P, N, T, F, made=0, wound=False):
        """Faces over points; they look where the points' normals look, or as they are wound (`wound`: the cloth). There a face in a
        sharp fold, whose points look elsewhere, gets points of its own: turned round it would be a hole in the cloth."""
        P, N, T, F = np.asarray(P, float), unit(np.asarray(N, float)), np.asarray(T, float), np.asarray(F, int).reshape(-1, 3)
        if not len(F):
            return
        face = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        keep = np.linalg.norm(face, axis=1) > 1e-10
        F, face = F[keep], unit(face[keep])
        same = (face[:, None] * N[F]).sum(2)
        if wound:
            own = np.flatnonzero((same.sum(1) < 0.6) | (same.min(1) < -0.3))
            at = F[own].ravel()
            n = np.repeat(face[own], 3, 0)
            N = np.concatenate([N, unit(n + 0.6 * N[at] * ((N[at] * n).sum(1, keepdims=True) > 0))])
            F[own] = len(P) + np.arange(len(at)).reshape(-1, 3)
            P, T = np.concatenate([P, P[at]]), np.concatenate([T, T[at]])
        else:
            wrong = same.sum(1) < 0
            F[wrong] = F[wrong][:, ::-1]
        for q, v in zip(self.out, (P, N, T, F + self.count, np.full(len(F), made))):
            q.append(v)
        self.count += len(P)

    def cloth(self, reach):
        """The cloth itself; its inside as far as one looks into it (`reach` metres from an opening); its edges."""
        p, n, f = self.p, self.n, self.f
        self.add(p, n, self.flat, f, wound=True)
        edge = rims(f)
        ends = np.array(sorted({i for e in edge for i in e}))
        far = np.array([np.linalg.norm(p[ends] - q, axis=1).min() for q in p])
        way = unit(np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]))
        keep = (far[f] < reach).any(1) & ((n[f] * way[:, None]).sum(2) > 0.2).all(1)
        used, at = np.unique(f[keep], return_inverse=True)
        inner = p[used] - n[used] * self.thick
        self.add(inner, -n[used], self.flat[used], at.reshape(-1, 3)[:, ::-1])
        for a, b in edge:
            way = unit(np.cross(p[b] - p[a], n[a] + n[b]))
            q = [p[a], p[b], p[b] - n[b] * self.thick, p[a] - n[a] * self.thick]
            self.add(q, [way + n[a] * 0.4, way + n[b] * 0.4, way - n[b] * 0.4, way - n[a] * 0.4], [self.flat[a], self.flat[b], self.flat[b] + self.thick, self.flat[a] + self.thick], [(0, 1, 2), (0, 2, 3)])

    def patch(self, half_planes, front, up, made=0, edges=True):
        """A second layer on the cloth, `up` metres off it: what of its front (True), back (False) or both (None) lies within the
        `half_planes` of the pattern: (a, b, c), a x + b y <= c. The very faces of the cloth, cut: nothing comes through."""
        P, N, T, F, at, sides = [], [], [], [], {}, {}
        for t, is_front in zip(self.f, self.front):
            if front is not None and is_front != front:
                continue
            poly = [(self.flat[i], self.p[i], self.n[i]) for i in t]
            for a, b, c in half_planes:
                new = []
                for q, r in zip(poly, poly[1:] + poly[:1]):
                    dq, dr = a * q[0][0] + b * q[0][1] - c, a * r[0][0] + b * r[0][1] - c
                    if dq <= 0:
                        new.append(q)
                    if (dq < 0 < dr) or (dr < 0 < dq):
                        s = dq / (dq - dr)
                        new.append(tuple(x + (y - x) * s for x, y in zip(q, r)))
                poly = new
                if len(poly) < 3:
                    break
            if len(poly) < 3:
                continue
            ids = []
            for flat, p, n in poly:
                key = tuple(np.round(p, 6))
                if key not in at:
                    at[key] = len(P)
                    P.append(p + unit(n) * up)
                    N.append(n)
                    T.append(flat)
                ids.append(at[key])
            for i in range(1, len(ids) - 1):
                if len({ids[0], ids[i], ids[i + 1]}) == 3:
                    F.append((ids[0], ids[i], ids[i + 1]))
            for a, b in zip(ids, ids[1:] + ids[:1]):
                if a != b:
                    sides[(a, b)] = 1
        if not F:
            return
        P, N, T = np.array(P), unit(np.array(N)), np.array(T)
        self.add(P, N, T, F, made, wound=True)
        if edges:
            Q, M, S, G = [], [], [], []
            for a, b in sides:
                if (b, a) in sides:
                    continue
                way = unit(np.cross(P[b] - P[a], N[a] + N[b]))
                k = len(Q)
                Q += [P[a], P[b], P[b] - N[b] * up, P[a] - N[a] * up]
                M += [way + N[a] * 0.5, way + N[b] * 0.5, way, way]
                S += [T[a], T[b], T[b] + up, T[a] + up]
                G += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
            self.add(Q, M, S, G, made)

    def spot(self, x, y, front=True):
        """The place on the cloth at a point of its pattern, and the way it looks."""
        mine = self.f[self.front == front]
        a, b, c = (self.flat[mine[:, i]] for i in range(3))
        d = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
        d = np.where(np.abs(d) < 1e-12, 1e-12, d)
        s = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (y - a[:, 1])) / d
        t = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (x - a[:, 0]) * (b[:, 1] - a[:, 1])) / d
        k = int(np.argmax(np.minimum(np.minimum(s, t), 1 - s - t)))
        w = np.clip([1 - s[k] - t[k], s[k], t[k]], 0, 1)
        w /= w.sum()
        return w @ self.p[mine[k]], unit(w @ self.n[mine[k]])

    def button(self, x, y, up, r=0.0055):
        p, n = self.spot(x, y)
        p = p + n * up
        a = unit(np.cross(n, (0, 1, 0.01)))
        b = np.cross(n, a)
        k = 9
        ring = lambda q, h: [p + n * h + q * (math.cos(t) * a + math.sin(t) * b) for t in np.linspace(0, 2 * math.pi, k, endpoint=False)]
        P = ring(r, 0) + ring(r, 0.0012) + ring(r * 0.7, 0.0019) + [p + n * 0.0014]
        N = [unit(q - p) for q in ring(r, 0)] * 2 + [n] * (k + 1)
        F = [t for i in range(k) for j in [(i + 1) % k] for t in ((i, j, k + j), (i, k + j, k + i), (k + i, k + j, 2 * k + j), (k + i, 2 * k + j, 2 * k + i), (2 * k + i, 2 * k + j, 3 * k))]
        self.add(P, N, [(0.002 * i, 0.001) for i in range(len(P))], F, 1)

    def neckline(self):
        """The edge of its neck, once round from the middle of its front by its right side: points, evenly spaced."""
        edge = rims(self.f)
        high = self.flat[:, 1].max()
        mine = [(a, b) for a, b in edge if max(abs(self.flat[a][0]), abs(self.flat[b][0])) < 0.115 and min(self.flat[a][1], self.flat[b][1]) > high - 0.16]
        on = dict(mine)
        start = min(on, key=lambda i: abs(self.flat[i][0]) + (0 if self.side[i] > 0 else 9))
        loop, i = [start], on.get(start)
        while i is not None and i != start and len(loop) < 999:
            loop.append(i)
            i = on.get(i)
        q = self.p[loop]
        if q[min(3, len(q) - 1)][0] < q[0][0]:
            q = np.concatenate([q[:1], q[1:][::-1]])
        q = np.concatenate([q, q[:1]])
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        s = np.linspace(0, run[-1], 65)[:-1]
        even = np.stack([np.interp(s, run, q[:, c]) for c in range(3)], 1)
        for _ in range(8):
            even = 0.5 * even + 0.25 * (np.roll(even, 1, 0) + np.roll(even, -1, 0))
        return even, run[-1]

    def collar(self, path, points, gap=0.012, steps=30, lift=0.0, lean=0.0):
        """A band round the neck: `path` its section ((out, up) from the neck's edge) at the back, `points` at its two front ends;
        over the shoulders it leans in by `lean` metres, on along their slope: upright it stood there like two horns."""
        line, long_ = self.neckline()
        mid = line.mean(0)
        n = len(line)
        way = unit(np.roll(line, -1, 0) - np.roll(line, 1, 0))
        out = np.stack([way[:, 2], np.zeros(n), -way[:, 0]], 1)
        out = unit(np.where(((line - mid) * out).sum(1, keepdims=True) < 0, -out, out))
        ends = gap / long_
        s = ends + (1 - 2 * ends) * np.linspace(0, 1, steps + 1)
        at = lambda a: np.stack([np.interp(s * n, np.arange(n + 1), np.append(a[:, c], a[0, c])) for c in range(3)], 1)
        L, O = at(line), unit(at(out))
        path, points = np.array(path, float), np.array(points, float)
        front = np.maximum(1 - smooth(0, 0.16, s), smooth(0.84, 1, s))
        rows = []
        for j in range(len(path)):
            sec = path[j] + (points[j] - path[j]) * front[:, None] ** 1.5
            if lean:
                high = max(0.0, path[j][1]) / path[:, 1].max()
                over = smooth(0.35, 0.8, np.abs(O[:, 0]))
                sec = sec - np.stack([lean * high * over, 0.8 * sec[:, 1] * (high > 0) * over], 1)
            rows.append(L + O * sec[:, :1] + np.array([0, 1, 0]) * (sec[:, 1:] + lift * front[:, None]))
        g = np.array(rows).transpose(1, 0, 2)
        self.sheet(g, thick=max(0.0012, self.thick * 0.8))

    def shawl(self, neck, depth, wide, up, long_):
        """A robe's collar in one piece: its fronts folded out along both sides of its neck (`neck` half its width, `depth` how far it
        dips), and on the front that lies on top on down to `long_` under it. The cloth itself, lifted off in two steps: a round edge."""
        n = unit(np.array([depth, -neck]))                                 # off the neck's edge, on its right side
        for q, low, over in ((1, long_, 0.012), (-1, 0.0, 0.0)):
            for w, h in ((wide, 0.5 * up), (wide - 0.006, up)):
                self.patch([(q * n[0], n[1], w + neck * n[0]), (-q, 0, over), (0, -1, depth + low)], True, h)
                self.patch([(q, 0, (w + neck * n[0]) / n[0]), (-q, 0, 0), (0, -1, w)], False, h)      # and on round the back of its neck

    def belt(self, x0, y0, up, steps, wide=0.034):
        """A belt loose through its loops at `x0` to both sides, its two ends down from them."""
        tree = BVHTree.FromPolygons([tuple(q) for q in self.p], [tuple(t) for t in self.f])

        def on(x, y):
            hit = tree.ray_cast(Vector((x, y, -0.6)), Vector((0, 0, 1)))[0]
            return hit[2] if hit is not None else -0.05

        round_ = ((-1.0, 0.0005), (-0.62, 0.0045), (0.0, 0.006), (0.62, 0.0045), (1.0, 0.0005))
        for x, long_, sway in ((-x0, 0.43, 0.014), (x0, 0.33, -0.011)):
            p, _ = self.spot(x, y0)
            line = np.array([(p[0] + sway * math.sin(3.2 * t), p[1] + 0.02 - long_ * t) for t in np.linspace(0, 1, steps)])
            z = np.array([min(on(q[0] + e * wide / 2, q[1]) for e in (-1, 0, 1)) for q in line]) - up - 0.002
            z = np.minimum(z, np.convolve(np.pad(z, 2, "edge"), np.ones(5) / 5, "valid"))
            self.sheet(np.array([[(q[0] + e * wide / 2, q[1], h - r) for e, r in round_] for q, h in zip(line, z)]), 0.003)
            top = z[0] - 0.0065
            self.sheet(np.array([[(line[0][0] + e * 0.006, p[1] + 0.028 - 0.05 * t, top - 0.003 * math.sin(math.pi * t) ** 0.4 + (0.008 if t in (0, 1) else 0)) for e in (-1, 0, 1)] for t in np.linspace(0, 1, 7)]), 0.002)

    def sheet(self, g, thick, made=0):
        """A bent sheet with two faces and its edges: a table of points."""
        nu, nv = g.shape[:2]
        N = unit(np.cross(np.gradient(g, axis=0), np.gradient(g, axis=1)))
        u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=2).mean(1))])
        v = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g, axis=1), axis=2).mean(0))])
        T = np.stack(np.meshgrid(u, v, indexing="ij"), -1).reshape(-1, 2)
        F = [t for i in range(nu - 1) for j in range(nv - 1) for q in [i * nv + j] for t in ((q, q + nv, q + nv + 1), (q, q + nv + 1, q + 1))]
        a, b = g + N * thick / 2, g - N * thick / 2
        self.add(a.reshape(-1, 3), N.reshape(-1, 3), T, F, made)
        self.add(b.reshape(-1, 3), -N.reshape(-1, 3), T, F, made)
        loop = [(i, 0) for i in range(nu)] + [(nu - 1, j) for j in range(1, nv)] + [(i, nv - 1) for i in range(nu - 2, -1, -1)] + [(0, j) for j in range(nv - 2, 0, -1)]
        for (i, j), (k, m) in zip(loop, loop[1:] + loop[:1]):
            q = [a[i, j], a[k, m], b[k, m], b[i, j]]
            inside = g[min(max(i, 1), nu - 2), min(max(j, 1), nv - 2)]
            w = unit((g[i, j] + g[k, m]) / 2 - inside)
            self.add(q, [w] * 4, [(0, 0), (0.01, 0), (0.01, thick), (0, thick)], [(0, 1, 2), (0, 2, 3)], made)

    def done(self):
        P, N, T, F, M = (np.concatenate(q) for q in self.out)
        lost = np.linalg.norm(N, axis=1) < 0.5                             # between two faces that look away from each other
        N = np.where(lost[:, None], normals(P, F), N)
        N = np.where((np.linalg.norm(N, axis=1) < 0.5)[:, None], (0, 0, -1), N)
        return dict(P=P.astype(np.float32), N=np.round(N * 127).astype(np.int8), T=T.astype(np.float32), F=F.astype(np.uint16), M=M.astype(np.uint8))


def sewn_on(g, raw, n):
    """The garment with about `n` faces of cloth and all that is on it."""
    a, b, c = (raw["flat"][raw["F"][:, i]] for i in range(3))
    big = 0.5 * np.abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]).sum()
    if g.get("open"):
        raw = smoothed(raw, g["cut"])
    p, nor, flat, side, f = thinned(raw, n * min(1.0, big / 1.1))            # a child's has fewer
    if not g.get("hook"):                                                  # on a hook it lies in folds, many layers thick
        p = parted(p, nor, flat, side, f, 2 * g["thick"] + 0.0008)
    k = Sewing(p, nor, flat, side, f, g["thick"])
    fine = n > 1500
    k.cloth(0.14 if fine else 0.07)
    cut = {name: np.array(a, float) for name, _, a, _ in g["cut"]}
    up = 0.0013 + g["thick"] * 0.35
    if "cuff" in cut:                                                       # a cuff, a rib or a hem at the end of each sleeve
        C1, C2 = cut["cuff"]
        across = unit(C2 - C1)
        way = np.array([-across[1], across[0]])
        way = way if way[0] > 0 else -way                                    # along the sleeve, out
        wide = dict(shirt=0.062, tee=0.02, knit=0.062, jacket=0.0, work=0.05, robe=0.085).get(g["sewn"], 0)
        if wide:
            for s in (1, -1):
                k.patch([(-way[0] * s, -way[1], -(way @ C1) + wide), (-s, 0, -cut["side"][-1][0] - 0.005)], None, up)      # the sleeve's end, not the trunk beside it
    low = cut["hem"][:, 1].min() if "hem" in cut else 0
    if g["sewn"] == "tee":
        k.patch([(0, 1, low + 0.02)], None, up)
        k.collar([(0.0004, -0.001), (-0.0006, 0.007), (-0.0022, 0.0145), (-0.0046, 0.0195)], [(0.0004, -0.001), (0.0002, 0.007), (-0.0006, 0.0145), (-0.0016, 0.0195)], gap=0.0, steps=28 if fine else 16, lean=0.013)
    if g["sewn"] == "knit":
        k.patch([(0, 1, low + 0.062)], None, up)
        k.collar([(0.0012, -0.004), (0.0014, 0.007), (-0.0008, 0.019), (-0.0045, 0.0275), (-0.0085, 0.024), (-0.0085, 0.008)], [(0.0012, -0.004), (0.0026, 0.007), (0.002, 0.019), (-0.001, 0.0275), (-0.0055, 0.024), (-0.0062, 0.008)], gap=0.0, steps=30 if fine else 16, lean=0.013)
    if g["sewn"] == "dress":
        k.patch([(0, 1, low + 0.03)], None, up)
    if g["sewn"] == "waist":
        k.patch([(0, -1, 0.038)], None, up)
        k.patch([(1, 0, 0.02), (-1, 0, 0.004), (0, 1, -0.038), (0, -1, 0.19)], True, up)
        k.button(0.006, -0.019, up, 0.008)
    if g["sewn"] == "shirt":
        k.patch([(1, 0, 0.0165), (-1, 0, 0.0165)], True, up)
        rows = np.arange(-cut["neck"][0][1] + 0.055, -low - 0.09, 0.088)
        for y in rows:
            k.button(0.001, -y, up)
        w = cut["shoulder"][-2][0] * 0.42
        if fine:
            k.patch([(-1, 0, -w + 0.055), (1, 0, w + 0.055), (0, 1, -0.235), (0, -1, 0.36), (0.55, -1, 0.355 + 0.55 * w), (-0.55, -1, 0.355 - 0.55 * w)], True, up)
        stand = [(0.0008, -0.004), (-0.0010, 0.010), (-0.0030, 0.023), (-0.0022, 0.0335), (0.0046, 0.0385), (0.0110, 0.0330), (0.0140, 0.0180), (0.0165, -0.0060)]
        front = [(0.0008, -0.004), (0.0004, 0.008), (0.0000, 0.018), (0.0022, 0.0265), (0.0075, 0.0290), (0.0120, 0.0200), (0.0135, -0.0050), (0.0125, -0.0440)]
        k.collar(stand, front, gap=0.004, steps=34 if fine else 18)
        k.button(0.0, cut["neck"][0][1] - 0.012, up + 0.0005)
    if g["sewn"] == "work":
        # A work jacket: a flap over its front with press studs, a band at its hem, a pocket with a flap on each side.
        s = cut["shoulder"][-2][0] / 0.236                                  # a child's is smaller
        k.patch([(1, 0, 0.026 * s), (-1, 0, 0.014 * s), (0, 1, cut["neck"][0][1])], True, up)
        for y in np.linspace(-cut["neck"][0][1] + 0.03 * s, -low - 0.075 * s, 6 if s > 0.9 else 5):
            k.button(0.006 * s, -y, up, 0.0062)
        k.patch([(0, 1, low + 0.045 * s)], None, up * 0.8)
        for q in (1, -1):
            k.patch([(-q, 0, -0.075 * s), (q, 0, 0.215 * s), (0, 1, -0.47 * s), (0, -1, 0.65 * s)], True, up * 0.9)
            k.patch([(-q, 0, -0.07 * s), (q, 0, 0.22 * s), (0, 1, -0.455 * s), (0, -1, 0.515 * s)], True, 2.2 * up)
        stand = [(0.0008, -0.004), (-0.0010, 0.012), (-0.0030, 0.029), (-0.0010, 0.043), (0.0080, 0.0465), (0.0150, 0.0380), (0.0190, 0.0180), (0.0230, -0.0140)]
        front = [(0.0008, -0.004), (0.0004, 0.008), (0.0000, 0.018), (0.0030, 0.0290), (0.0095, 0.0320), (0.0150, 0.0200), (0.0170, -0.0080), (0.0170, -0.0560)]
        k.collar(np.array(stand) * s, np.array(front) * s, gap=0.012, steps=34 if fine else 18)
    if g["sewn"] == "robe":
        # A shawl collar from its neck down to its belt, one front over the other, two pockets, the belt loose out of its loops.
        k.patch([(1, 0, 0.05), (-1, 0, cut["side"][-1][0] - 0.004), (0, 1, cut["neck"][0][1] + 0.02)], True, up)
        for q in (1, -1):
            k.patch([(-q, 0, -0.085), (q, 0, 0.235), (0, 1, -0.7), (0, -1, 0.88)], True, 2 * up)
        k.shawl(cut["neck"][-1][0], -cut["neck"][0][1], 0.082, 2.6 * up, 0.2)
        k.belt(0.2, -0.655, up, 21 if fine else 11)
    if g["sewn"] == "jacket":
        # Its fronts: one over the other below the lapels, two buttons, a pocket's flap on each side.
        k.patch([(1, 0, 0.035), (-1, 0, cut["side"][-1][0] - 0.004), (0.30, 0.085, -0.0235)], True, up)
        for y in (0.42, 0.53) if low > -0.9 else (0.42, 0.55, 0.68):
            k.button(0.012, -y, 2 * up, 0.0105)
        for s in (1, -1):
            k.patch([(-s, 0, -0.085), (s, 0, 0.225), (0, 1, -0.56 if low > -0.9 else -0.62), (0, -1, 0.61 if low > -0.9 else 0.68)], True, 2 * up + 0.0006)
            # A lapel: from the collar to the first button, its point out on the chest.
            y0, y1 = cut["neck"][0][1] + 0.03, -0.40
            tab = []
            for a in np.linspace(0, 1, 13 if fine else 7):
                y = y0 + (y1 - y0) * a
                inner = 0.055 * (1 - a) + 0.004
                width = float(np.interp(a, (0, 0.18, 0.3, 0.34, 0.7, 1), (0.03, 0.062, 0.085, 0.078, 0.04, 0.004)))
                row = []
                for b in np.linspace(0, 1, 5):
                    q, m = k.spot(s * (inner + width * b), y)
                    row.append(q + m * (up * 1.5 + 0.007 * math.sin(math.pi * min(1, 0.2 + b * 0.72)) * (1 - 0.6 * a)))
                tab.append(row)
            k.sheet(np.array(tab), max(0.002, g["thick"] * 0.6))
        stand = [(0.001, -0.004), (-0.002, 0.012), (-0.002, 0.03), (0.005, 0.039), (0.014, 0.034), (0.02, 0.012), (0.0235, -0.022)]
        front = [(0.001, -0.004), (0.001, 0.004), (0.003, 0.012), (0.009, 0.0165), (0.015, 0.010), (0.0185, -0.012), (0.019, -0.045)]
        k.collar(stand, front, gap=0.06, steps=30 if fine else 16)
    return k.done()


# ---- All of it --------------------------------------------------------------------------------------------------------------
def main():
    a = argparse.ArgumentParser()
    a.add_argument("--only", nargs="*", default=list(CLOTHES))
    a.add_argument("--raw", default="")
    a.add_argument("--out", default=OUT)
    a.add_argument("--join", nargs="*", default=[])
    a = a.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    got = {}
    if a.join:
        for path in a.join:
            with np.load(path) as f:
                got.update({k: f[k] for k in f.files})
        a.only = []
    for name in a.only:
        g, t = CLOTHES[name], time.time()
        path = os.path.join(a.raw, f"{name}.npz") if a.raw else ""
        if path and os.path.exists(path):
            with np.load(path) as f:
                raw = {k: f[k] for k in f.files}
        else:
            raw = hung(name, g)
            if path:
                os.makedirs(a.raw, exist_ok=True)
                np.savez_compressed(path, **raw)
        for size, n in SIZES.items():
            made = sewn_on(g, raw, n * g.get("faces", 1))
            got.update({f"{name}.{size}.{k}": v for k, v in made.items()})
            print(f"  {name} {size}: {len(made['F'])} triangles, {len(made['P'])} points", flush=True)
        print(f"{name}: {time.time() - t:.0f} s, from {raw['P'].min(0).round(3)} to {raw['P'].max(0).round(3)}", flush=True)
    np.savez_compressed(a.out, **got)
    print(f"{a.out}: {os.path.getsize(a.out) / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
