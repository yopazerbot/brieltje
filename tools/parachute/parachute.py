"""Build the steerable parachute for arrivals by air: canopy, lines, risers, steering toggles and pilot chute,
rigged and animated, as one GLB for three.js, with review renders.

Run (Blender 5.2, no window), from the repository root:
  blender -b -P tools/parachute/parachute.py --                       # GLB + manifest
  blender -b -P tools/parachute/parachute.py -- --blend <file.blend>  # also an editable .blend
  blender -b -P tools/parachute/parachute.py -- --renders <dir>       # also the review renders
  blender -b -P tools/parachute/parachute.py -- --variants <dir>      # only the design variations
Options: --out <glb> (web/public/models/parachute.glb), --manifest <json> (docs/parachute/manifest.json),
--variant A|B|C (B), --samples <n> (Cycles, 64), --turntable (with --renders: a turntable video, needs
ffmpeg), --no-export.

Our own design, made for Brieltje: a soft rectangular ram-air canopy of nine inflated cells (cream with
alternate cells in the player's colour), cascaded suspension lines, two risers a side, brake lines that run
through a ring on the rear riser to a soft loop for each hand, and the little pilot chute that pulls the
canopy out. No brand marks. The harness and the pack are not here: the game cuts those to each body and its
clothes (web/src/world/harness.ts), and moves the figure by its own joints (web/src/world/skydive.ts).

Space and units. Metres. Blender +Y is forward, +Z up, so the GLB (exported Y up) faces -Z with +X on
the pilot's right, as the game's figures do (their Body contract). ParachuteRoot is the pilot's foot
origin: where the feet would stand.

The rig. Every bone rests with the armature's axes (it points +Y with no roll), so a bone's pose is a
plain turn in its parent's frame. Bones (glTF node names; three.js keeps underscores):
  Root                       the foot origin, never animated
  RiserFront_L/_R, RiserRear_L/_R   from the rings on the harness's shoulders up to the lines. The game puts
                             their feet on the rings of the harness it drew
  Toggle_L/_R                the hand loops: the middle of the bar a hand holds. The game puts them in the hands
  Drogue                     the pilot chute (the game puts it in the hand that throws it)
  Canopy                     the canopy's pivot (mid chord, mid thickness, at the centre)
    Cell_0 .. Cell_8         one per cell, left (0) to right (8): breathing, crumpling, flattening
    Brake_L/_R               turn the trailing edge down on each side
Every vertex follows at most four bones, with weights computed here from where it sits. A line is a
thin tube whose two ends follow exactly what they are tied to (the canopy at that point, a cascade
junction, a riser, a hand loop), so lines stay connected in every pose.

Clips (in place: Root never moves; travel and descent belong to the game), sampled at 15 keys a second:
  Deploy        1.8 s once   packed, the pilot chute up, bag out, line stretch, spread, inflation, settles into Glide_Idle
  Glide_Idle    3.0 s loop   breathing cells, a little surge and sway; last key = first key
  Glide_Left    3.0 s loop   Glide_Idle with the left tail pulled down, canopy banked and turning left
  Glide_Right   3.0 s loop   the mirror
  Flare         0.8 s once   the whole tail down, canopy pitched up
  Land_Collapse 2.4 s once   let go of: the canopy falls in front and lies there, its risers dropped
All are whole poses (not additive). The three glide clips move in step, so the game blends them by
weight at one shared time.

Output: the GLB, a manifest (node names and transforms as exported, clips, bounds, budgets) and, on
request, an editable .blend and the review renders.
"""
import argparse
import copy
import json
import math
import os
import random
import struct
import sys
import types

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", ".."))
FPS = 30
STEP = 2                       # a key every other frame (15 a second)
LOOP = 3.0                     # s, the glide loops
CLIPS = {"Deploy": 1.8, "Glide_Idle": LOOP, "Glide_Left": LOOP, "Glide_Right": LOOP, "Flare": 0.8, "Land_Collapse": 2.4}
LOOPING = {"Glide_Idle", "Glide_Left", "Glide_Right"}


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(prog="blender -b -P tools/parachute/parachute.py --")
    ap.add_argument("--out", default=os.path.join(REPO, "web", "public", "models", "parachute.glb"))
    ap.add_argument("--manifest", default=os.path.join(REPO, "docs", "parachute", "manifest.json"))
    ap.add_argument("--blend", default="")
    ap.add_argument("--renders", default="")
    ap.add_argument("--variants", default="")
    ap.add_argument("--variant", default="B", choices=["A", "B", "C"])
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--turntable", action="store_true")
    ap.add_argument("--no-export", action="store_true")
    return ap.parse_args(argv)


ARGS = args()


# ======== Small helpers.
def rgb(h):
    """sRGB hex to three 0..1 values (still sRGB)."""
    return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))


def tone(c, k):
    return tuple(min(1.0, v * k) for v in c)


def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def lerp(a, b, t):
    return a + (b - a) * t


def mix(a, b, w):
    """Blend two poses (numbers, Vectors, Quaternions, and lists, tuples and dicts of them)."""
    if isinstance(a, Quaternion):
        return a.slerp(b, min(1.0, max(0.0, w)))
    if isinstance(a, Vector):
        return a.lerp(b, w)
    if isinstance(a, dict):
        return {k: mix(a[k], b[k], w) for k in a}
    if isinstance(a, (list, tuple)):
        return type(a)(mix(x, y, w) for x, y in zip(a, b))
    return a + (b - a) * w


def keyed(keys, t):
    """A pose at time t from [(time, pose), ...], eased (smoothstep) between neighbouring keys."""
    if t <= keys[0][0]:
        return copy.deepcopy(keys[0][1])
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            return mix(a, b, smooth((t - t0) / (t1 - t0)))
    return copy.deepcopy(keys[-1][1])


def qx(a):
    return Quaternion((1, 0, 0), a)


def qy(a):
    return Quaternion((0, 1, 0), a)


def qz(a):
    return Quaternion((0, 0, 1), a)


def to_gltf(v):
    """Blender (x, y, z) to glTF Y up (x, z, -y)."""
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


# ======== Colours (sRGB). The accent faces are white in the vertex colours: the material's colour is the
# player's colour (the game sets it), multiplied by white.
VARIANTS = {
    # accent cells, slate cells
    "A": ({3, 4, 5}, {0, 8}),          # a centre band in the player's colour, slate tips
    "B": ({0, 2, 4, 6, 8}, set()),     # alternate cells: the player's colour, from below and above
    "C": ({0, 1, 7, 8}, {4}),          # coloured tips, a slate centre cell
}
CREAM, CREAM_UNDER = rgb("#efe6d3"), rgb("#e9dfcb")
SLATE, SLATE_UNDER = rgb("#5a6b7c"), rgb("#4d5d6d")
WHITE = (1.0, 1.0, 1.0)
MOUTH = rgb("#6a6057")
LINE_UP, LINE_LOW, LINE_BRAKE = rgb("#b9b3a8"), rgb("#8d8880"), rgb("#b59a5c")
WEB, WEB_LIGHT, METAL = rgb("#2b2f35"), rgb("#3c424a"), rgb("#a7abb0")
ACCENT_DEFAULT = "#e0733a"    # shown until the game sets the player's colour
FABRIC, ACCENT, GEAR = 0, 1, 2     # Parachute_Canopy, Parachute_Accent, Parachute_Gear
GLOW = 0.28                        # the canopy's faint emissive: light through the fabric, so the shaded
                                   # underside still reads (glTF emissiveFactor = colour x GLOW)


# ======== The canopy's shape (this file's axes, rest = steady glide).
SPAN, CELLS = 6.0, 9           # m along the arc (flat span), cells
HALF, CW = SPAN / 2, SPAN / CELLS
ARC_R = 5.4                    # m, the span's curve: tips 0.81 m lower, 5.69 m across
CHORD, CHORD_DROP = 2.45, 0.25
TRIM = math.radians(7)         # nose down
T_MAX, CAMBER, CAMBER_AT, MOUTH_C = 0.17, 0.04, 0.40, 0.05
CANOPY_HEAD = Vector((0.0, -0.15, 5.50))   # the pilot hangs under about 44 % of the chord
CELL_S = [-HALF + CW * (i + 0.5) for i in range(CELLS)]
TRIM_M = Matrix.Rotation(-TRIM, 3, "X")


def chord_at(s):
    k = (1 - min(1.0, abs(s) / HALF) ** 8) ** 0.125
    return (CHORD - CHORD_DROP * (s / HALF) ** 2) * (0.35 + 0.65 * k)


def foil(c):
    t = 5 * T_MAX * (0.2969 * math.sqrt(c) - 0.1260 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4)
    p = CAMBER_AT
    yc = CAMBER / p ** 2 * (2 * p * c - c * c) if c < p else CAMBER / (1 - p) ** 2 * ((1 - 2 * p) + 2 * p * c - c * c)
    return yc, t


FOIL_T = foil(0.3)[1]


def bulge(s):
    """0 on a rib, 1 mid-cell."""
    u = ((s + HALF) / CW) % 1.0
    return math.sin(math.pi * u) ** 0.8


def local(s, c, where):
    """A point of the canopy before the arc: (span, forward, up). where: 'upper', 'lower' or a mouth
    fraction (0..1 from the nose down to the lower lip)."""
    L = chord_at(s)
    b = bulge(s) if abs(s) < HALF - 1e-6 else 0.0
    zsh = -0.035 * L
    if where in ("upper", "lower"):
        yc, yt = foil(c)
        g = yt / FOIL_T
        cc = c * (1 - 0.03 * b)                      # the trailing edge scallops between ribs
        y = L * (0.5 - cc)
        if where == "upper":
            z = L * (yc + yt) + 0.022 * L * g * b + zsh
        else:
            z = L * (yc - yt) - 0.012 * L * g * b + zsh
        return Vector((s, y, z))
    f = where
    nose = local(s, 0.0, "upper")
    lip = local(s, MOUTH_C, "lower")
    p = nose.lerp(lip, f)
    p.y -= 0.09 * (L / CHORD) * b * math.sin(math.pi * f)   # the cell mouths: open between the ribs
    return p


def place(p):
    """Canopy-local point to the rest pose: round the span's arc, trimmed, at the canopy's place."""
    th = p.x / ARC_R
    r = ARC_R + p.z
    q = Vector((r * math.sin(th), p.y, r * math.cos(th) - ARC_R))
    return CANOPY_HEAD + TRIM_M @ q


def tangent(s):
    th = s / ARC_R
    return (TRIM_M @ Vector((math.cos(th), 0, -math.sin(th)))).normalized()


def canopy_w(s, c):
    """Which bones a canopy point follows: the two nearest cells, and on the rear half of each side its
    brake."""
    if s <= CELL_S[0]:
        cw = {0: 1.0}
    elif s >= CELL_S[-1]:
        cw = {CELLS - 1: 1.0}
    else:
        i = min(CELLS - 2, int((s - CELL_S[0]) // CW))
        f = (s - CELL_S[i]) / CW
        cw = {i: 1 - f, i + 1: f}
    wb = smooth((c - 0.55) / 0.45) * smooth((abs(s) - 0.25) / 1.3)
    w = {f"Cell_{i}": v * (1 - wb) for i, v in cw.items() if v > 1e-6}
    if wb > 1e-6:
        w["Brake_L" if s < 0 else "Brake_R"] = wb
    return w


def canopy_point(s, c, where="lower"):
    return place(local(s, c, where))


# ======== Where a body hangs under it: the rings on the harness's shoulders, as the game's figures wear them (its own
# harness has them within 4 cm of this; the game puts the risers' feet on them), and the head, to keep the lines off it.
SIDES = (("L", -1), ("R", 1))
RING = {s: Vector((sx * 0.112, 0.16, 1.36)) for s, sx in SIDES}
HEAD_AT, HEAD_R = Vector((0, 0.05, 1.66)), 0.14
PACKED = Vector((0.0, -0.22, 1.16))       # the pack on the back
RISER_LEN = 0.50
ROWS = {"A": (0.10, "Front"), "B": (0.36, "Front"), "C": (0.64, "Rear")}
RIBS = [-HALF + 4 * CW, -HALF + 2 * CW, -HALF]        # the left side's line ribs; mirrored on the right
TE_RIBS = [-HALF + 3 * CW, -HALF + 2 * CW, -HALF + CW, -HALF]


def side_s(s, sx):
    return s if sx < 0 else -s


def riser_tip(side, sx, kind):
    rows = [r for r, (c, k) in ROWS.items() if k == kind]
    tops = [canopy_point(side_s(rb, sx), ROWS[r][0]) for r in rows for rb in RIBS]
    ctr = sum(tops, Vector()) / len(tops)
    d = (ctr - RING[side]).normalized()
    return RING[side] + d * RISER_LEN + Vector((0, 0.03 if kind == "Front" else -0.03, 0))


TIP = {(s, k): riser_tip(s, sx, k) for s, sx in SIDES for k in ("Front", "Rear")}
GUIDE_AT = 0.76                           # the brake line's ring on the rear riser, this far up it
GUIDE = {s: RING[s].lerp(TIP[(s, "Rear")], GUIDE_AT) + Vector((0, -0.012, 0)) for s, _ in SIDES}
LOOP_UP = 0.085                           # a hand loop: from the bar the hand holds up to where the line is tied
TOGGLE = {s: GUIDE[s] + (RING[s] - TIP[(s, "Rear")]).normalized() * (LOOP_UP + 0.012) + Vector((0, -0.012, 0)) for s, _ in SIDES}   # stowed under the ring
H_CANOPY = Vector((0.0, (TIP[("L", "Front")].y + TIP[("L", "Rear")].y) / 2, (TIP[("L", "Front")].z + TIP[("L", "Rear")].z) / 2))

# Bones: (name, parent, head). Parents come first.
BONES = [("Root", None, Vector())]
for s, sx in SIDES:
    BONES += [(f"RiserFront_{s}", "Root", RING[s]), (f"RiserRear_{s}", "Root", RING[s])]
for s, sx in SIDES:
    BONES += [(f"Toggle_{s}", "Root", TOGGLE[s])]
DROGUE_R = 0.33
LIMP = (0.15, 0.17, 0.80)   # its shape once the canopy flies: a line inside pulls it shut, and it trails behind as a rag
DROGUE = canopy_point(0.0, 1.0, "upper") + Vector((0, -0.42, 0.10))    # trailing behind the canopy
BONES += [("Drogue", "Root", DROGUE.copy())]
BONES += [("Canopy", "Root", CANOPY_HEAD.copy())]
BONES += [(f"Cell_{i}", "Canopy", place(Vector((CELL_S[i], 0, 0)))) for i in range(CELLS)]
BRAKE_S = 1.85
BONES += [("Brake_L", "Canopy", place(local(-BRAKE_S, 0.58, "lower")).lerp(place(local(-BRAKE_S, 0.58, "upper")), 0.5)),
          ("Brake_R", "Canopy", place(local(BRAKE_S, 0.58, "lower")).lerp(place(local(BRAKE_S, 0.58, "upper")), 0.5))]
NAMES = [b[0] for b in BONES]
INDEX = {n: i for i, n in enumerate(NAMES)}
PARENT = {b[0]: b[1] for b in BONES}
HEAD = {b[0]: b[2].copy() for b in BONES}
BRAKE_AXIS = {"L": tangent(-BRAKE_S), "R": tangent(BRAKE_S)}
CELL_T = [tangent(s) for s in CELL_S]
FLAT = [Vector((CELL_S[i], 0, 0)) - (place(Vector((CELL_S[i], 0, 0))) - CANOPY_HEAD) for i in range(CELLS)]
RIBS_ALL = {s: [side_s(rb, sx) for rb in RIBS] for s, sx in SIDES}


# ======== Geometry: faces with a material and a colour; vertices with bone weights.
class Geo:
    def __init__(self):
        self.co, self.w, self.faces, self.fmat, self.fcol = [], [], [], [], []

    def v(self, p, w):
        self.co.append(Vector(p))
        self.w.append(dict(w))
        return len(self.co) - 1

    def face(self, idx, mat, col, inside=None, outward=None):
        """A face; turned so its normal points away from `inside` (or along `outward`)."""
        pts = [self.co[i] for i in idx]
        n = Vector()
        for a, b in zip(pts, pts[1:] + pts[:1]):
            n += a.cross(b)
        ctr = sum(pts, Vector()) / len(pts)
        ref = outward if outward is not None else (ctr - inside if inside is not None else None)
        if ref is not None and n.dot(ref) < 0:
            idx = list(reversed(idx))
        self.faces.append(tuple(idx))
        self.fmat.append(mat)
        self.fcol.append(col)

    def grid(self, rows, wrows, matcol, inside, closed_u=False, closed_v=False):
        """rows[j][i]: points along u (i) for each v (j). matcol(i, j) -> (material, colour) of the quad
        from (i, j); inside(i, j) -> a point inside the part there."""
        ids = [[self.v(p, w) for p, w in zip(r, wr)] for r, wr in zip(rows, wrows)]
        nv, nu = len(ids), len(ids[0])
        for j in range(nv if closed_v else nv - 1):
            for i in range(nu if closed_u else nu - 1):
                i2, j2 = (i + 1) % nu, (j + 1) % nv
                m, c = matcol(i, j)
                self.face([ids[j][i], ids[j][i2], ids[j2][i2], ids[j2][i]], m, c, inside=inside(i, j))
        return ids

    def tris(self):
        return sum(len(f) - 2 for f in self.faces)


def frame(t, up_hint):
    """Two unit vectors across the direction t."""
    t = t.normalized()
    n = (up_hint - t * up_hint.dot(t))
    if n.length < 1e-6:
        n = Vector((1, 0, 0)) - t * t.x
    n.normalize()
    return n, t.cross(n)


def tube(G, a, b, r, sides, wa, wb, col, mat=GEAR):
    """A line: an open tube from a to b, its ends following wa and wb."""
    t = b - a
    n, m = frame(t, Vector((0, 0, 1)) if abs(t.normalized().z) < 0.9 else Vector((1, 0, 0)))
    ring = [n * math.cos(2 * math.pi * k / sides) + m * math.sin(2 * math.pi * k / sides) for k in range(sides)]
    G.grid([[a + d * r for d in ring], [b + d * r for d in ring]], [[wa] * sides, [wb] * sides],
           lambda i, j: (mat, col), lambda i, j: (a + b) / 2, closed_u=True)


def strap(G, path, normals, width, thick, ws, col, mat=GEAR, closed=False, cap=True):
    """Webbing: a flat rectangle swept along a path (normals point away from what it lies on)."""
    rows, wrows, ctr = [], [], []
    n_pts = len(path)
    for k, p in enumerate(path):
        if closed:
            t = path[(k + 1) % n_pts] - path[k - 1]
        else:
            t = path[min(k + 1, n_pts - 1)] - path[max(k - 1, 0)]
        n, b = frame(t, normals[k])
        h, w = n * thick / 2, b * width / 2
        rows.append([p - h - w, p - h + w, p + h + w, p + h - w])
        wrows.append([ws[k]] * 4)
        ctr.append(p)
    ids = G.grid(rows, wrows, lambda i, j: (mat, col), lambda i, j: ctr[j], closed_u=True, closed_v=closed)
    if cap and not closed:
        for j, sgn in ((0, -1), (len(path) - 1, 1)):
            d = (path[min(j + 1, n_pts - 1)] - path[max(j - 1, 0)]).normalized() * sgn
            G.face(ids[j], mat, col, outward=d)


def spow(x, e):
    return math.copysign(abs(x) ** e, x)


def blob(G, c, r, e, nu, nv, w, col, mat=GEAR, rot=None):
    """A rounded box (superellipsoid) with flat fans at its poles."""
    rot = rot or Matrix.Identity(3)
    rows = []
    for j in range(1, nv):
        v = -math.pi / 2 + math.pi * j / nv
        rows.append([c + rot @ Vector((r.x * spow(math.cos(v), e) * spow(math.cos(2 * math.pi * i / nu), e),
                                       r.y * spow(math.cos(v), e) * spow(math.sin(2 * math.pi * i / nu), e),
                                       r.z * spow(math.sin(v), e))) for i in range(nu)])
    ids = G.grid(rows, [[w] * nu for _ in rows], lambda i, j: (mat, col), lambda i, j: c, closed_u=True)
    up = rot @ Vector((0, 0, 1))
    G.face(ids[0], mat, col, outward=-up)
    G.face(ids[-1], mat, col, outward=up)


def bundle(w_list, f_list):
    """Weights mixed: sum of f * w, the four strongest kept."""
    out = {}
    for w, f in zip(w_list, f_list):
        for k, v in w.items():
            out[k] = out.get(k, 0) + v * f
    top = sorted(out.items(), key=lambda kv: -kv[1])[:4]
    s = sum(v for _, v in top)
    return {k: v / s for k, v in top}


# ======== Building the parts.
def build_canopy(G, lod, variant):
    accent, slate = VARIANTS[variant]
    fr = [0, 0.05, 0.25, 0.5, 0.75, 0.95] if lod == 0 else [0, 0.5]
    ss = [-HALF + CW * (k + f) for k in range(CELLS) for f in fr] + [HALF]
    nu, nl = (14, 9) if lod == 0 else (6, 3)
    up_c = [(1 - math.cos(math.pi * k / nu)) / 2 for k in range(nu + 1)]
    lo_c = [MOUTH_C + (1 - MOUTH_C) * (1 - math.cos(math.pi * k / nl)) / 2 for k in range(nl + 1)]
    mouth = [1 / 3, 2 / 3] if lod == 0 else [0.5]
    # One closed section per span station: lower surface from the trailing edge forward, the mouth, then
    # the upper surface from the nose back.
    sec = [("lower", c) for c in reversed(lo_c)] + [("mouth", f) for f in reversed(mouth)] + [("upper", c) for c in up_c]
    rows, wrows = [], []
    for s in ss:
        r, wr = [], []
        for kind, c in sec:
            p = local(s, c, kind if kind != "mouth" else c)
            r.append(place(p))
            cw = c if kind != "mouth" else 0.0
            wr.append(canopy_w(s, cw))
        rows.append(r)
        wrows.append(wr)
    n_sec = len(sec)
    # The grid's u runs round the section, v along the span.
    def matcol(i, j):
        smid = (ss[j] + ss[j + 1]) / 2
        cell = min(CELLS - 1, int((smid + HALF) / CW))
        u = ((smid + HALF) / CW) % 1.0
        kind, c = sec[i]
        kind2, c2 = sec[(i + 1) % n_sec]
        if kind == "mouth" or kind2 == "mouth" or (kind == "lower" and kind2 == "upper" and c < 0.5):
            return GEAR, MOUTH
        top = kind == "upper" and kind2 == "upper"
        if cell in accent:
            mat, col = ACCENT, WHITE
        elif cell in slate:
            mat, col = FABRIC, SLATE if top else SLATE_UNDER
        else:
            mat, col = FABRIC, CREAM if top else CREAM_UNDER
        if mat == FABRIC:
            seam = lod == 0 and (u < 0.05 or u > 0.95)
            edge = top and (c < 0.035 or c2 > 0.97)
            col = tone(col, 0.86 if seam else (0.92 if edge else 1.0))
        return mat, col

    def inside(i, j):
        smid = (ss[j] + ss[j + 1]) / 2
        return place(Vector((smid, local(smid, 0.4, "upper").y, (local(smid, 0.3, "upper").z + local(smid, 0.3, "lower").z) / 2)))
    ids = G.grid(rows, wrows, matcol, inside, closed_u=True)
    for j, sx in ((0, -1), (len(ss) - 1, 1)):
        cell = 0 if sx < 0 else CELLS - 1
        col = WHITE if cell in accent else (SLATE_UNDER if cell in slate else CREAM_UNDER)
        G.face(ids[j], ACCENT if cell in accent else FABRIC, col, outward=tangent(ss[j]) * sx)


LOOP_DIR = {s: (TIP[(s, "Rear")] - RING[s]).normalized() for s, _ in SIDES}


def line_set(lod):
    """The lines as (a, b, weights at a, weights at b, radius, colour), in the rest pose."""
    out = []
    for s, sx in SIDES:
        tied, rear = TOGGLE[s] + LOOP_DIR[s] * LOOP_UP, {f"RiserRear_{s}": 1.0}
        if lod == 0:
            for r, (c, kind) in ROWS.items():
                tip = TIP[(s, kind)]
                tops = [(canopy_point(rs, c), canopy_w(rs, c)) for rs in RIBS_ALL[s]]
                ctr = sum((p for p, _ in tops), Vector()) / len(tops)
                jn = tip.lerp(ctr, 0.62)
                smid = sum(RIBS_ALL[s]) / len(RIBS_ALL[s])
                wj = bundle([{f"Riser{kind}_{s}": 1.0}, canopy_w(smid, c)], [0.38, 0.62])
                out.append((tip, jn, {f"Riser{kind}_{s}": 1.0}, wj, 0.0052, LINE_LOW))
                for p, w in tops:
                    out.append((jn, p, wj, w, 0.0055, LINE_UP))
            tes = [(canopy_point(side_s(rb, sx), 0.99), canopy_w(side_s(rb, sx), 0.99)) for rb in TE_RIBS]
            ctr = sum((p for p, _ in tes), Vector()) / len(tes)
            jn = GUIDE[s].lerp(ctr, 0.70)
            smid = side_s(sum(TE_RIBS) / len(TE_RIBS), sx)
            wj = bundle([rear, canopy_w(smid, 0.99)], [0.30, 0.70])
            # From the hand loop up through the ring on the riser, and on to the tail.
            out.append((tied, GUIDE[s], {f"Toggle_{s}": 1.0}, rear, 0.0055, LINE_BRAKE))
            out.append((GUIDE[s], jn, rear, wj, 0.0055, LINE_BRAKE))
            for p, w in tes:
                out.append((jn, p, wj, w, 0.005, LINE_BRAKE))
        else:
            for rs, c, kind in ((side_s(-HALF + 2 * CW, sx), 0.12, "Front"), (side_s(-HALF + 0.5 * CW, sx), 0.25, "Front"),
                                (side_s(-HALF + 2 * CW, sx), 0.64, "Rear")):
                out.append((TIP[(s, kind)], canopy_point(rs, c), {f"Riser{kind}_{s}": 1.0}, canopy_w(rs, c), 0.016, LINE_LOW))
            rs = side_s(-HALF + 1.5 * CW, sx)
            out.append((tied, GUIDE[s], {f"Toggle_{s}": 1.0}, rear, 0.014, LINE_BRAKE))
            out.append((GUIDE[s], canopy_point(rs, 0.99), rear, canopy_w(rs, 0.99), 0.014, LINE_BRAKE))
    # The pilot chute's, from the top of the canopy.
    out.append((canopy_point(0.0, 0.5, "upper"), DROGUE - Vector((0, 0, 0.06)), canopy_w(0.0, 0.5), {"Drogue": 1.0}, 0.007 if lod == 0 else 0.014, LINE_LOW))
    return out


def build_lines(G, lod):
    for a, b, wa, wb, r, col in line_set(lod):
        tube(G, a, b, r, 6 if lod == 0 else 3, wa, wb, col)


def build_risers(G, lod):
    for s, sx in SIDES:
        kinds = ("Front", "Rear") if lod == 0 else ("Rear",)
        for kind in kinds:
            tip = TIP[(s, kind)] if lod == 0 else TIP[(s, "Front")].lerp(TIP[(s, "Rear")], 0.5)
            bw = {f"Riser{kind}_{s}": 1.0}
            n = 5 if lod == 0 else 2
            path = [RING[s].lerp(tip, k / (n - 1)) for k in range(n)]
            nrm = Vector((0, 1, 0)) if kind == "Front" else Vector((0, -1, 0))
            strap(G, path, [nrm] * n, 0.034 if lod == 0 else 0.06, 0.006, [bw] * n, WEB)
            if lod == 0:
                # The link the lines are tied to, and on the rear one the brake line's ring on its patch.
                blob(G, tip, Vector((0.011, 0.007, 0.014)), 0.3, 8, 4, bw, METAL)
                if kind == "Rear":
                    blob(G, RING[s].lerp(tip, GUIDE_AT), Vector((0.019, 0.008, 0.026)), 0.4, 8, 4, bw, WEB_LIGHT)
                    ring = [GUIDE[s] + Vector((0.011 * math.cos(a), -0.002, 0.011 * math.sin(a))) for a in [2 * math.pi * k / 8 for k in range(8)]]
                    strap(G, ring, [Vector((0, -1, 0))] * 8, 0.004, 0.004, [bw] * 8, METAL, closed=True)
        # The hand loop, in the player's colour: a padded bar, and its two sides up to where the line is tied.
        tw = {f"Toggle_{s}": 1.0}
        up = LOOP_DIR[s]
        side = (Vector((1, 0, 0)) - up * up.x).normalized()
        back = side.cross(up)
        if lod == 0:
            path = [up * LOOP_UP, up * 0.062 + side * 0.020, up * 0.024 + side * 0.044, side * 0.046 + up * 0.004, up * -0.006 + side * 0.026,
                    up * -0.007, up * -0.006 - side * 0.026, side * -0.046 + up * 0.004, up * 0.024 - side * 0.044, up * 0.062 - side * 0.020]
            mid = up * 0.03
            strap(G, [TOGGLE[s] + p for p in path], [(p - mid) for p in path], 0.022, 0.005, [tw] * len(path), WHITE, ACCENT, closed=True)
        else:
            strap(G, [TOGGLE[s] - side * 0.045, TOGGLE[s] + side * 0.045], [back, back], 0.03, 0.02, [tw] * 2, WHITE, ACCENT)


def build_drogue(G, lod):
    """The pilot chute: a little round canopy, open downwards, striped as the big one, with its handle on top."""
    w = {"Drogue": 1.0}
    nu, nv = (12, 4) if lod == 0 else (6, 2)
    rows = []
    for j in range(nv + 1):
        a = math.radians(6 + 92 * j / nv)
        gore = [1 - 0.05 * (1 if i % 2 else 0) * math.sin(a) for i in range(nu)]
        rows.append([DROGUE + Vector((DROGUE_R * math.sin(a) * gore[i] * math.cos(2 * math.pi * i / nu), DROGUE_R * math.sin(a) * gore[i] * math.sin(2 * math.pi * i / nu),
                                      DROGUE_R * 0.72 * math.cos(a))) for i in range(nu)])
    # Both sides of the cloth, a little apart.
    for lift, sgn in ((0.004, 1), (0.0, -1)):
        shell = [[p + Vector((0, 0, lift)) for p in r] for r in rows]
        G.grid(shell, [[w] * nu for _ in shell], lambda i, j: (ACCENT, WHITE) if i * 6 // nu % 2 else (FABRIC, CREAM if sgn > 0 else CREAM_UNDER),
               lambda i, j, sgn=sgn: DROGUE if sgn > 0 else (rows[j][i] + (rows[j][i] - DROGUE)), closed_u=True)
    blob(G, DROGUE + Vector((0, 0, DROGUE_R * 0.72 + 0.012)), Vector((0.045, 0.045, 0.016)), 0.7, 8, 4 if lod == 0 else 3, w, WHITE, ACCENT)
    if lod == 0:
        for i in range(0, nu, 3):
            tube(G, rows[-1][i], DROGUE - Vector((0, 0, 0.06)), 0.004, 3, w, w, LINE_LOW)


def build(lod, variant):
    G = Geo()
    build_canopy(G, lod, variant)
    build_lines(G, lod)
    build_risers(G, lod)
    build_drogue(G, lod)
    return G


# ======== Posing: the rig's own forward kinematics and skinning, so clips can be checked and measured.
def trs(loc, q, sc):
    return Matrix.Translation(loc) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((sc.x, sc.y, sc.z, 1.0))


def fk(B):
    W = {}
    for n, par, h in BONES:
        loc, q, sc = B.get(n, (Vector(), Quaternion(), Vector((1, 1, 1))))
        base = Matrix.Translation(h) if par is None else W[par] @ Matrix.Translation(h - HEAD[par])
        W[n] = base @ trs(loc, q, sc)
    return W


def skin_mats(W):
    return np.array([np.array(W[n] @ Matrix.Translation(-HEAD[n])) for n in NAMES])


def wmat(ws):
    M = np.zeros((len(ws), len(NAMES)))
    for i, w in enumerate(ws):
        for k, v in w.items():
            M[i, INDEX[k]] = v
    return M


def skin(P, M, S):
    Ph = np.c_[P, np.ones(len(P))]
    out = np.zeros((len(P), 3))
    for b in np.nonzero(M.any(0))[0]:
        out += M[:, b:b + 1] * (Ph @ S[b].T)[:, :3]
    return out


def attach(rows):
    """Canopy points the risers aim at, per side and riser."""
    out = {}
    for s, sx in SIDES:
        for kind in ("Front", "Rear"):
            pts, ws = [], []
            for r, (c, k) in ROWS.items():
                if k == kind:
                    for rs in RIBS_ALL[s]:
                        pts.append(canopy_point(rs, c))
                        ws.append(canopy_w(rs, c))
            out[(s, kind)] = (np.array([list(p) for p in pts]), wmat(ws))
    return out


ATTACH = attach(ROWS)
CR_A = [random.Random(7 + i).uniform(-1, 1) for i in range(CELLS)]
CR_B = [random.Random(31 + i).uniform(-1, 1) for i in range(CELLS)]
CR_C = [random.Random(57 + i).uniform(0.4, 1.0) for i in range(CELLS)]


def base():
    """The steady glide, before any motion."""
    return {
        "c_pos": CANOPY_HEAD.copy(), "c_rot": Quaternion(), "c_scale": Vector((1, 1, 1)),
        "tw": [0.0] * CELLS, "thick": [1.0] * CELLS, "crumple": 0.0, "flat": 0.0,
        "brake": {"L": 0.05, "R": 0.05}, "riser": 1.0, "dropped": 0.0,
        "d_pos": DROGUE - CANOPY_HEAD, "d_rot": qx(1.22), "d_scale": Vector(LIMP), "d_free": 0.0,
    }


def swing(p, kp, kr, pivot, q):
    p[kr] = q @ p[kr]
    p[kp] = pivot + q @ (p[kp] - pivot)


def solve(p, ground=False):
    """Bone poses (loc, rot, scale in each bone's rest frame) and their world matrices for a pose p."""
    B = {}
    B["Canopy"] = (p["c_pos"] - HEAD["Canopy"], p["c_rot"].copy(), p["c_scale"].copy())
    k = p["crumple"]
    for i in range(CELLS):
        q = Quaternion(CELL_T[i], p["tw"][i] + k * 0.55 * CR_A[i]) @ qy(k * 0.35 * CR_B[i] - p["flat"] * (CELL_S[i] / ARC_R))
        loc = FLAT[i] * p["flat"] + Vector((0, 0, -k * 0.25 * CR_C[i]))
        th = p["thick"][i] * (1 - 0.55 * k)
        B[f"Cell_{i}"] = (loc, q, Vector((1, 1 - 0.15 * k * CR_C[i], th)))
    for s, sx in SIDES:
        B[f"Brake_{s}"] = (Vector(), Quaternion(BRAKE_AXIS[s], p["brake"][s]), Vector((1, 1, 1)))
    if ground:
        # Keep the fallen canopy on the ground (its lowest point 3 cm up).
        for _ in range(2):
            low = float(skin(CANOPY_CO, CANOPY_M, skin_mats(fk(B)))[:, 2].min())
            if low < 0.03:
                loc, q, sc = B["Canopy"]
                B["Canopy"] = (loc + Vector((0, 0, 0.03 - low)), q, sc)
    W = fk(B)
    S = skin_mats(W)
    # The risers stand on the harness's rings and point at the middle of their lines; let go of, they drop to the ground.
    fall = p["dropped"]
    for s, sx in SIDES:
        for kind in ("Front", "Rear"):
            P, M = ATTACH[(s, kind)]
            target = Vector(skin(P, M, S).mean(0))
            n = f"Riser{kind}_{s}"
            here = RING[s].lerp(Vector((sx * 0.22, 0.55 + (0.05 if kind == "Front" else 0), 0.05)), fall)
            here.z = lerp(RING[s].z, 0.05, fall * fall)
            rest_dir = (TIP[(s, kind)] - RING[s]).normalized()
            B[n] = (here - HEAD[n], rest_dir.rotation_difference((target - here).normalized()), Vector((p["riser"],) * 3))
    W = fk(B)
    # The hand loops, stowed under the rings on the rear risers.
    for s, sx in SIDES:
        Sr = W[f"RiserRear_{s}"] @ Matrix.Translation(-HEAD[f"RiserRear_{s}"])
        B[f"Toggle_{s}"] = (Sr @ TOGGLE[s] - HEAD[f"Toggle_{s}"], Sr.to_quaternion(), Vector((p["riser"],) * 3))
    # The pilot chute: behind the canopy, or (d_free) where it is by itself.
    on = p["c_pos"] + p["c_rot"] @ p["d_pos"]
    B["Drogue"] = (on.lerp(p["d_pos"], p["d_free"]) - HEAD["Drogue"], (p["c_rot"] @ p["d_rot"]).slerp(p["d_rot"], p["d_free"]), p["d_scale"].copy())
    return B, fk(B)


# ======== The clips, as poses over time.
def glide(t, steer=0.0):
    """The canopy itself banks a little more than what hangs under it: the game rolls the two together."""
    p = base()
    ph = 2 * math.pi * t / LOOP
    for s, sx in SIDES:
        inner = max(0.0, -steer) if s == "L" else max(0.0, steer)
        p["brake"][s] += 0.015 * math.sin(3 * ph + 0.9 * sx) + 0.62 * inner
    qc = qz(-0.08 * steer) @ qy(0.13 * steer + 0.015 * math.sin(ph + 1.3)) @ qx(0.02 * math.sin(ph))
    swing(p, "c_pos", "c_rot", H_CANOPY, qc)
    p["c_pos"] += Vector((0, 0.03 * math.sin(ph + 2.2), 0.03 * math.sin(ph + 0.5)))
    p["tw"] = [0.014 * math.sin(2 * ph + 0.7 * i) for i in range(CELLS)]
    p["thick"] = [1 + 0.03 * math.sin(ph + 0.6 * i) for i in range(CELLS)]
    p["d_pos"] = p["d_pos"] + Vector((0.04 * math.sin(ph + 0.9), 0, 0.03 * math.sin(2 * ph)))
    return p


def flare_pose():
    p = glide(0.0)
    swing(p, "c_pos", "c_rot", H_CANOPY, qx(0.24))
    for s, _ in SIDES:
        p["brake"][s] = 0.95
    p["thick"] = [1.04] * CELLS
    return p


def flare(t):
    a, b = glide(0.0), flare_pose()
    w = smooth(t / 0.62)
    w += 0.06 * math.sin(math.pi * min(1.0, max(0.0, (t - 0.4) / 0.4)))   # a little overshoot as it bites
    return mix(a, b, min(1.06, w))


def deploy(t):
    k0 = base()                                  # everything in the pack, the pilot chute in the hand
    k0.update(c_pos=PACKED.copy(), c_scale=Vector((0.02, 0.02, 0.02)), crumple=1.0, riser=0.0, brake={"L": 0.3, "R": 0.3})
    k0.update(d_pos=Vector((0.30, -0.25, 1.15)), d_rot=qx(0.5), d_scale=Vector((0.22, 0.22, 0.30)), d_free=1.0)
    k1 = copy.deepcopy(k0)                       # thrown: it opens on the wind
    k1.update(d_pos=Vector((0.34, -0.60, 2.35)), d_rot=qx(0.2), d_scale=Vector((0.85, 0.85, 0.9)), c_scale=Vector((0.03, 0.08, 0.10)))
    k2 = copy.deepcopy(k1)                       # and pulls the bag off the back, the lines paying out
    k2.update(c_pos=Vector((0.05, -0.55, 3.05)), c_rot=qx(-0.4), c_scale=Vector((0.055, 0.15, 0.62)), riser=1.0)
    k2.update(d_pos=Vector((0.14, -0.85, 4.95)), d_rot=qx(0.1), d_scale=Vector((1.06, 1.06, 0.95)))
    k3 = copy.deepcopy(k2)                       # the lines are out: the canopy slips from its bag
    k3.update(c_pos=Vector((0, -0.52, 5.05)), c_rot=qx(-0.1), c_scale=Vector((0.10, 0.34, 0.80)))
    k3.update(d_pos=Vector((0.05, -0.95, 6.95)), d_rot=qx(0.05), d_scale=Vector((1.0, 1.0, 1.0)))
    k4 = copy.deepcopy(k3)                       # and spreads
    k4.update(c_pos=Vector((0, -0.42, 5.20)), c_rot=qx(0.35), c_scale=Vector((0.48, 0.78, 0.45)), crumple=0.65)
    k4.update(d_pos=Vector((0, -1.35, 6.95)), d_rot=qx(0.45), d_scale=Vector((0.9, 0.9, 0.95)))
    g = glide(0.0)
    k5 = copy.deepcopy(g)                        # inflating: overshoot, the canopy surges ahead
    swing(k5, "c_pos", "c_rot", H_CANOPY, qx(-0.18))
    k5.update(c_scale=Vector((1.03, 1.0, 1.08)), crumple=0.12, brake={"L": 0.3, "R": 0.3})
    k5.update(d_pos=Vector((0, -1.75, 6.35)), d_rot=qx(0.9), d_scale=Vector((0.6, 0.6, 0.75)), d_free=1.0)
    k6 = copy.deepcopy(g)
    swing(k6, "c_pos", "c_rot", H_CANOPY, qx(0.06))
    keys = [(0.0, k0), (0.20, k0), (0.30, k1), (0.44, k2), (0.57, k3), (0.80, k4), (1.08, k5), (1.40, k6), (1.8, g)]
    return keyed(keys, t)


def land(t):
    """Let go of on the ground: it falls in front, flattens and lies there; the risers drop where they were let go."""
    f = flare_pose()
    c1 = copy.deepcopy(f)
    swing(c1, "c_pos", "c_rot", H_CANOPY, qx(-0.85))
    c1.update(crumple=0.35, c_scale=Vector((0.95, 1.0, 0.7)), brake={"L": 0.5, "R": 0.5})
    c2 = copy.deepcopy(f)
    c2.update(c_pos=Vector((0, 3.1, 0.30)), c_rot=qx(-0.18), c_scale=Vector((0.80, 0.92, 0.16)), crumple=0.95, flat=1.0,
              brake={"L": 0.2, "R": 0.2}, d_pos=Vector((0.3, -1.5, 0.0)), d_scale=Vector((0.3, 0.3, 0.15)))
    p = keyed([(0.0, f), (0.12, f), (0.72, c1), (1.25, c2), (2.4, c2)], t)
    p["dropped"] = min(1.0, max(0.0, (t - 0.22) / 0.5))
    return p


CLIP_FN = {
    "Deploy": deploy,
    "Glide_Idle": lambda t: glide(t, 0.0),
    "Glide_Left": lambda t: glide(t, -1.0),
    "Glide_Right": lambda t: glide(t, 1.0),
    "Flare": flare,
    "Land_Collapse": land,
}


def pose_at(clip, t):
    return solve(CLIP_FN[clip](t), ground=(clip == "Land_Collapse" and t > 0.5))


# ======== Blender objects.
def material(name, colour=None, glow=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value = 0.82
    p.inputs["Metallic"].default_value = 0.0
    if colour is None:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        nt.links.new(vc.outputs["Color"], p.inputs["Base Color"])
    else:
        c = rgb(colour)
        p.inputs["Base Color"].default_value = (*[x ** 2.2 for x in c], 1.0)
    if glow is not None:
        p.inputs["Emission Color"].default_value = (*[x ** 2.2 for x in rgb(glow)], 1.0)
        p.inputs["Emission Strength"].default_value = GLOW
    m.use_backface_culling = True
    return m


def make_mesh(name, G, mats, rig):
    me = bpy.data.meshes.new(name)
    me.from_pydata([c[:] for c in G.co], [], G.faces)
    me.update()
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    cols = np.ones((len(me.loops), 4))
    starts = np.zeros(len(me.polygons), dtype=int)
    counts = np.zeros(len(me.polygons), dtype=int)
    me.polygons.foreach_get("loop_start", starts)
    me.polygons.foreach_get("loop_total", counts)
    for k, (st, n) in enumerate(zip(starts, counts)):
        cols[st:st + n, :3] = G.fcol[k]
    ca.data.foreach_set("color_srgb", cols.ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = 0
    me.polygons.foreach_set("material_index", G.fmat)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(70))
    for m in mats:
        me.materials.append(m)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    groups = {n: obj.vertex_groups.new(name=n) for n in NAMES}
    for i, w in enumerate(G.w):
        top = sorted(w.items(), key=lambda kv: -kv[1])[:4]
        s = sum(v for _, v in top)
        for k, v in top:
            groups[k].add([i], v / s, "REPLACE")
    obj.parent = rig
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    return obj


def make_rig(parent):
    arm = bpy.data.armatures.new("Parachute_Rig")
    obj = bpy.data.objects.new("Parachute_Rig", arm)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    for n, par, h in BONES:
        eb = arm.edit_bones.new(n)
        eb.head, eb.tail, eb.roll = h, h + Vector((0, 0.08, 0)), 0.0
        eb.use_deform = True
        if par:
            eb.parent = arm.edit_bones[par]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return obj


def apply_pose(rig, B):
    for n in NAMES:
        loc, q, sc = B.get(n, (Vector(), Quaternion(), Vector((1, 1, 1))))
        pb = rig.pose.bones[n]
        pb.location, pb.rotation_quaternion, pb.scale = loc, q, sc
    bpy.context.view_layer.update()


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for coll in (bpy.data.meshes, bpy.data.armatures, bpy.data.actions, bpy.data.materials, bpy.data.cameras,
                 bpy.data.lights, bpy.data.worlds, bpy.data.images):
        for d in list(coll):
            coll.remove(d)


def build_scene(variant):
    clear_scene()
    scene = bpy.context.scene
    scene.render.fps = FPS
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
    root = bpy.data.objects.new("ParachuteRoot", None)
    scene.collection.objects.link(root)
    rig = make_rig(root)
    mats = [material("Parachute_Canopy", glow="#efe6d3"), material("Parachute_Accent", ACCENT_DEFAULT, glow=ACCENT_DEFAULT),
            material("Parachute_Gear")]
    G0, G1 = build(0, variant), build(1, variant)
    lod0 = make_mesh("Parachute_LOD0", G0, mats, rig)
    lod1 = make_mesh("Parachute_LOD1", G1, mats, rig)
    return root, rig, lod0, lod1, G0, G1


# The canopy's own vertices (LOD0), for keeping it on the ground.
_G = Geo()
build_canopy(_G, 0, ARGS.variant)
CANOPY_CO = np.array([list(c) for c in _G.co])
CANOPY_M = wmat(_G.w)
del _G


def bake(rig):
    """Key every clip into its own action (an NLA track each, as the exporter wants), checking each frame:
    returns per-clip facts (length, bounds, clearances)."""
    info = {}
    rig.animation_data_create()
    G = GEO[0]
    co = np.array([list(c) for c in G.co])
    M = wmat(G.w)
    line_idx = np.array(sorted(LINE_VERTS))
    for clip, secs in CLIPS.items():
        act = bpy.data.actions.new(clip)
        rig.animation_data.action = act
        n = round(secs * FPS)
        prev = {}
        lo, hi = np.full(3, 1e9), np.full(3, -1e9)
        clo, chi = np.full(3, 1e9), np.full(3, -1e9)
        head_clear = 1e9
        first = None
        for f in range(0, n + 1, STEP):
            B, W = pose_at(clip, f / FPS)
            S = skin_mats(W)
            pos = skin(co, M, S)
            lo, hi = np.minimum(lo, pos.min(0)), np.maximum(hi, pos.max(0))
            cp = pos[CANOPY_IDX]
            clo, chi = np.minimum(clo, cp.min(0)), np.maximum(chi, cp.max(0))
            # How close the lines come to the head of who hangs under it.
            if clip.startswith("Glide") or clip == "Flare":
                head_clear = min(head_clear, float(np.linalg.norm(pos[line_idx] - np.array(HEAD_AT), axis=1).min()) - HEAD_R)
            if first is None:
                first = pos
            for b in NAMES:
                pb = rig.pose.bones[b]
                loc, q, sc = B.get(b, (Vector(), Quaternion(), Vector((1, 1, 1))))
                if b in prev and prev[b].dot(q) < 0:
                    q = -q
                prev[b] = q.copy()
                pb.location, pb.rotation_quaternion, pb.scale = loc, q, sc
                for path in ("location", "rotation_quaternion", "scale"):
                    pb.keyframe_insert(path, frame=f, group=b)
        track = rig.animation_data.nla_tracks.new()
        track.name = clip
        track.strips.new(clip, 0, act)
        rig.animation_data.action = None
        info[clip] = {
            "seconds": secs, "frames": n, "loop": clip in LOOPING,
            "loop_seam_m": float(np.abs(pos - first).max()) if clip in LOOPING else None,
            "bounds_gltf": {"min": to_gltf_box(lo, hi)[0], "max": to_gltf_box(lo, hi)[1]},
            "canopy_bounds_gltf": {"min": to_gltf_box(clo, chi)[0], "max": to_gltf_box(clo, chi)[1]},
            "line_head_clearance_m": round(head_clear, 3) if head_clear < 1e8 else None,
        }
        print(f"clip {clip:14s} {secs:.2f} s  bounds {np.round(lo, 2)} .. {np.round(hi, 2)}  "
              f"lines to head {min(9.0, head_clear):.3f} m")
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    return info


def to_gltf_box(lo, hi):
    a = to_gltf(Vector(lo))
    b = to_gltf(Vector(hi))
    return [min(x, y) for x, y in zip(a, b)], [max(x, y) for x, y in zip(a, b)]


def export(path):
    bpy.ops.object.select_all(action="DESELECT")
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=False, export_yup=True, export_apply=False,
        export_texcoords=False, export_normals=True, export_tangents=False, export_materials="EXPORT",
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_attributes=False,
        export_cameras=False, export_lights=False, export_extras=False,
        export_skins=True, export_influence_nb=4, export_all_influences=False, export_def_bones=False,
        export_morph=False, export_animations=True, export_animation_mode="ACTIONS", export_nla_strips=True,
        export_force_sampling=True, export_frame_step=STEP, export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=True, export_anim_slide_to_zero=True,
        export_reset_pose_bones=True, export_rest_position_armature=True, export_anim_single_armature=False,
        export_merge_animation="ACTION", export_bake_animation=False, export_leaf_bone=False,
        export_armature_object_remove=False, export_hierarchy_flatten_bones=False)


def read_glb(path):
    data = open(path, "rb").read()
    jl = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20:20 + jl]), data[20 + jl + 8:]


def manifest(path, info, variant):
    j, _ = read_glb(path)
    nodes = j["nodes"]
    names = {i: n.get("name") for i, n in enumerate(nodes)}
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i
    wanted = ["ParachuteRoot", "Parachute_Rig", "Root", "Toggle_L", "Toggle_R", "Drogue", "Canopy", "RiserFront_L", "RiserRear_L",
              "RiserFront_R", "RiserRear_R", "Brake_L", "Brake_R"]
    out_nodes = {}
    for i, n in enumerate(nodes):
        if n.get("name") in wanted:
            out_nodes[n["name"]] = {
                "index": i, "parent": names.get(parent.get(i)),
                "translation": [round(x, 4) for x in n.get("translation", [0, 0, 0])],
                "rotation": [round(x, 5) for x in n.get("rotation", [0, 0, 0, 1])],
                "scale": [round(x, 4) for x in n.get("scale", [1, 1, 1])],
                "rest_position_in_root": to_gltf(HEAD[n["name"]]) if n["name"] in HEAD else [0, 0, 0],
            }
    meshes = []
    for m in j["meshes"]:
        prims = []
        for pr in m["primitives"]:
            cnt = j["accessors"][pr["indices"]]["count"] // 3
            prims.append({"material": j["materials"][pr["material"]]["name"], "triangles": cnt,
                          "vertices": j["accessors"][pr["attributes"]["POSITION"]]["count"]})
        meshes.append({"name": m["name"], "triangles": sum(p["triangles"] for p in prims), "primitives": prims})
    anims = []
    for a in j["animations"]:
        t1 = max(j["accessors"][s["input"]]["max"][0] for s in a["samplers"])
        anims.append({"name": a["name"], "seconds": round(t1, 4), "channels": len(a["channels"])})
    mats = [{"name": m["name"], "baseColorFactor": [round(x, 4) for x in m.get("pbrMetallicRoughness", {}).get("baseColorFactor", [1, 1, 1, 1])],
             "emissiveFactor": [round(x, 4) for x in m.get("emissiveFactor", [0, 0, 0])],
             "roughness": m.get("pbrMetallicRoughness", {}).get("roughnessFactor", 1), "metallic": m.get("pbrMetallicRoughness", {}).get("metallicFactor", 1),
             "vertexColours": True, "doubleSided": m.get("doubleSided", False)} for m in j["materials"]]
    doc = {
        "asset": "web/public/models/parachute.glb",
        "generator": "blender -b -P tools/parachute/parachute.py -- (Blender %s)" % bpy.app.version_string,
        "licence": "Our own work for Brieltje, under the project's licence (CC BY-NC 4.0). No third-party parts.",
        "variant": variant,
        "units": "metres", "up": "+Y", "forward": "-Z", "right": "+X",
        "origin": "ParachuteRoot = the pilot's foot origin (where the feet stand); the game's Body.root goes on the same spot",
        "file_bytes": os.path.getsize(path),
        "meshes": meshes, "materials": mats,
        "accent_material": "Parachute_Accent: set color to the player's colour and emissive to that colour x %.2f (its vertex colours are white)" % GLOW,
        "nodes": out_nodes,
        "clips": {a["name"]: {**info.get(a["name"], {}), "exported_seconds": a["seconds"], "channels": a["channels"]} for a in anims},
        "dimensions": {
            "span_flat_m": SPAN, "span_projected_m": round(2 * ARC_R * math.sin(HALF / ARC_R), 3),
            "tip_drop_m": round(ARC_R * (1 - math.cos(HALF / ARC_R)), 3), "chord_centre_m": CHORD,
            "chord_tip_m": round(chord_at(HALF), 3), "cells": CELLS, "trim_deg": round(math.degrees(TRIM), 1),
            "canopy_pivot_height_m": round(CANOPY_HEAD.z, 3), "riser_length_m": RISER_LEN,
            "max_thickness_m": round(2 * FOIL_T * CHORD, 3),
        },
    }
    os.makedirs(os.path.dirname(os.path.abspath(ARGS.manifest)), exist_ok=True)
    with open(ARGS.manifest, "w", newline="\n") as fh:
        json.dump(doc, fh, indent=1)
        fh.write("\n")
    return doc


# ======== Run: build, bake, export.
ROOT, RIG, LOD0, LOD1, G0, G1 = build_scene(ARGS.variant)
GEO = (G0, G1)
CANOPY_IDX = np.array([i for i, w in enumerate(G0.w) if any(k.startswith(("Cell_", "Brake_")) for k in w)
                       and all(k.startswith(("Cell_", "Brake_")) for k in w)])
_tmp = Geo()
build_canopy(_tmp, 0, ARGS.variant)
_start = len(_tmp.co)
build_lines(_tmp, 0)
LINE_VERTS = set(range(_start, len(_tmp.co)))
del _tmp
print(f"LOD0 {G0.tris()} triangles, LOD1 {G1.tris()} triangles, {len(NAMES)} bones")
print("canopy: projected span %.2f m, tip drop %.2f m, pivot %.2f m up" % (2 * ARC_R * math.sin(HALF / ARC_R), ARC_R * (1 - math.cos(HALF / ARC_R)), CANOPY_HEAD.z))


def variants_and_exit():
    import renders  # noqa: E402  (tools/parachute/renders.py)
    renders.variants(ARGS.variants, types.SimpleNamespace(**globals()))
    sys.exit(0)


sys.path.insert(0, HERE)
if ARGS.variants:
    variants_and_exit()

INFO = bake(RIG)
if not ARGS.no_export:
    export(ARGS.out)
    doc = manifest(ARGS.out, INFO, ARGS.variant)
    print("exported %s: %d bytes; meshes %s" % (ARGS.out, doc["file_bytes"], [(m["name"], m["triangles"]) for m in doc["meshes"]]))
if ARGS.blend:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(ARGS.blend), compress=True)
    print("saved", ARGS.blend)
if ARGS.renders:
    import renders  # noqa: E402
    renders.review(ARGS.renders, types.SimpleNamespace(**globals()))
