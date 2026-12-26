"""Build the riding horse as you see it from close by: one smooth body on a skeleton, with a coat, mane, tail and tack.

Run (Blender 5, no window):
  blender -b -P tools/horse_fine.py -- [preview_dir] [--quick]

Our own model, no breed's or character's. Its body is sculpted in clay (tools/horse_shape.py: bones and muscles as a
field of distances), on the measures of the first horse (tools/horse.py), so that the saddle, the stirrups and whoever
rides stay where they are. That one stays for Low, for phones and for far away; this one is for Medium and up
(web/src/world/horseFine.ts).

web/public/models/horse_fine.glb:
  the skeleton (nodes horse_<Bone>; every bone's axes are the world's, x its left, y up, z ahead) and the meshes
  horse_near and horse_mid: the body with its eyes, for close by and further off. Its points carry, besides place, bones
    and weights: _N (normal, and which part: 0 coat, 2 eye), _FLOW (which way the hair lies, or an eye looks, and the hair's
    length over FUR_MAX), _MASK (how dark a bay is there, bare skin, how near the roots of the mane, how open to the sky)
    and, near, TEXCOORD_0 (its place in the picture; left and right share it). What the saddle cloth hides is left out.
  horse_tack: saddle, cloth, girth, stirrups and bridle (tools/horse_tack.py): _LOOK (material, edge, shade, sky), metres
    along and across in TEXCOORD_0.
  horse_hair: mane, forelock, tail, tufts, lashes, whiskers (tools/horse_hair.py): _WAY (the way of its strands, how free
    it hangs), _LOOK (what it is, a number of its own, sky, how far down).
In tools/.bin/horse/ the pictures of the skin finer than its points (the normal in the frame of the hair's way; the coat's
strands and the folds), which tools/horse_maps.py packs. After this one, run:
  tools/.venv/Scripts/python.exe tools/horse_maps.py
"""
import json
import math
import os
import struct
import sys
import time

import bmesh
import bpy
import numpy as np
import openvdb as vdb

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import horse_hair  # noqa: E402
import horse_shape as S  # noqa: E402
import horse_tack as K  # noqa: E402
from clay import step, unit  # noqa: E402
from concurrent.futures import ThreadPoolExecutor  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in argv
argv = [a for a in argv if not a.startswith("--")]
PREVIEW = argv[0] if argv else ""
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, "tools", ".bin", "horse")
NEAR, MID, SIZE = 13500, 3300, 1024 if QUICK else 2048  # triangles of the half, before what the cloth hides is taken out; the picture
FUR_MAX = 0.03  # m: a hair's length for _FLOW.w = 1
VOX = 0.005 if QUICK else 0.003
LO, HI = np.array((0, -0.01, -0.95)), np.array((0.33, 2.16, 1.54))
START = time.time()


def say(*a):
    print(f"[{time.time() - START:5.0f} s]", *a, flush=True)


# ======== The skeleton: a joint a bone, in the standing pose. L is +x.
P3 = lambda u, h, x=0.0: np.array(S.at(u, h, x), dtype=float)
HD = lambda a, b, x=0.0: np.array(S.head_at(a, b, x), dtype=float)
SIDES = (("L", 1), ("R", -1))
JOINTS = {
    "Root": (None, np.zeros(3)), "Back": ("Root", P3(0.05, 1.36)), "Hips": ("Back", P3(-0.32, 1.47)), "Chest": ("Back", P3(0.30, 1.38)),
    "Neck1": ("Chest", P3(0.600, 1.330)), "Neck2": ("Neck1", P3(0.800, 1.545)), "Neck3": ("Neck2", P3(0.970, 1.735)), "Head": ("Neck3", HD(0.035, -0.085)),
    "Jaw": ("Head", HD(0.085, -0.110)),
    "Tail1": ("Hips", P3(-0.715, 1.500)), "Tail2": ("Tail1", P3(-0.835, 1.425)), "Tail3": ("Tail2", P3(-0.880, 1.200)), "Tail4": ("Tail3", P3(-0.888, 0.950)),
    "Tail5": ("Tail4", P3(-0.888, 0.700)),
}
EYE_AT, EYE_OUT, EYE_LONG, EYE_UP = S.eye_axes()
EYE_UP = -EYE_UP if EYE_UP[1] < 0 else EYE_UP
for s, g in SIDES:
    F, H = g * S.FORE_X, g * S.HIND_X
    JOINTS.update({
        f"Blade{s}": ("Chest", P3(0.400, 1.520, g * 0.075)), f"Arm{s}": (f"Blade{s}", P3(0.720, 1.135, g * 0.140)),
        f"Fore{s}": (f"Arm{s}", P3(0.515, 0.925, g * 0.146)), f"Knee{s}": (f"Fore{s}", P3(0.524, 0.495, F)), f"FCannon{s}": (f"Knee{s}", P3(0.524, 0.495, F)),
        f"FFet{s}": (f"FCannon{s}", P3(0.522, 0.200, F)), f"FPast{s}": (f"FFet{s}", P3(0.522, 0.200, F)), f"FHoof{s}": (f"FPast{s}", P3(0.608, 0.070, F)),
        f"Thigh{s}": ("Hips", P3(-0.640, 1.330, g * 0.115)), f"Gaskin{s}": (f"Thigh{s}", P3(-0.470, 0.985, g * 0.146)),
        f"Hock{s}": (f"Gaskin{s}", P3(-0.715, 0.585, H)), f"HCannon{s}": (f"Hock{s}", P3(-0.715, 0.585, H)),
        f"HFet{s}": (f"HCannon{s}", P3(-0.738, 0.200, H)), f"HPast{s}": (f"HFet{s}", P3(-0.738, 0.200, H)), f"HHoof{s}": (f"HPast{s}", P3(-0.658, 0.070, H)),
        f"Ear{s}": ("Head", HD(0.020, -0.046, g * 0.046)), f"Lid{s}": ("Head", EYE_AT * (g, 1, 1)),
        f"Iron{s}": ("Back", np.array((g * K.IRON[0], 1.10, K.IRON[2]))),
    })
BONES = list(JOINTS)
REST = {b: JOINTS[b][1] for b in BONES}
PARENT = {b: JOINTS[b][0] for b in BONES}
IX = {b: i for i, b in enumerate(BONES)}

# Where each bone pulls on the skin: from a place to a place, and how far (m). Left legs here; right ones mirrored.
PULL = {
    "Back": (P3(0.24, 1.25), P3(-0.20, 1.28), 0.30), "Chest": (P3(0.68, 1.22), P3(0.34, 1.25), 0.26), "Hips": (P3(-0.30, 1.42), P3(-0.72, 1.40), 0.21),
    "ThighL": (P3(-0.61, 1.26, 0.14), P3(-0.45, 1.06, 0.15), 0.165), "GaskinL": (P3(-0.47, 0.955, 0.146), P3(-0.68, 0.645, 0.142), 0.085),
    "HockL": (P3(-0.722, 0.590, 0.142), P3(-0.726, 0.560, 0.142), 0.052), "HCannonL": (P3(-0.732, 0.500, 0.142), P3(-0.737, 0.250, 0.142), 0.040),
    "HFetL": (P3(-0.739, 0.205, 0.142), P3(-0.737, 0.195, 0.142), 0.036), "HPastL": (P3(-0.720, 0.160, 0.142), P3(-0.685, 0.105, 0.142), 0.034), "HHoofL": (P3(-0.665, 0.062, 0.142), P3(-0.645, 0.02, 0.142), 0.050),
    "BladeL": (P3(0.43, 1.48, 0.09), P3(0.67, 1.20, 0.14), 0.135), "ArmL": (P3(0.71, 1.115, 0.14), P3(0.55, 0.975, 0.146), 0.100),
    "ForeL": (P3(0.514, 0.900, 0.146), P3(0.524, 0.560, 0.135), 0.066), "KneeL": (P3(0.522, 0.510, 0.135), P3(0.522, 0.480, 0.135), 0.046), "FCannonL": (P3(0.521, 0.430, 0.135), P3(0.520, 0.250, 0.135), 0.038),
    "FFetL": (P3(0.521, 0.205, 0.135), P3(0.523, 0.195, 0.135), 0.036), "FPastL": (P3(0.545, 0.160, 0.135), P3(0.583, 0.105, 0.135), 0.034), "FHoofL": (P3(0.606, 0.062, 0.135), P3(0.625, 0.02, 0.135), 0.050),
    "Neck1": (P3(0.56, 1.36), P3(0.77, 1.52), 0.175), "Neck2": (P3(0.81, 1.56), P3(0.95, 1.71), 0.135), "Neck3": (P3(0.985, 1.75), P3(1.105, 1.835), 0.115), "Head": (HD(0.09, -0.10), HD(0.58, -0.07), 0.125),
}


def unhead(p):
    """Places as the head has them: down the face, out of it, across."""
    q = np.asarray(p) - HD(0, 0)
    a, b = unit(HD(1, 0) - HD(0, 0)), unit(HD(0, 1) - HD(0, 0))
    return q @ a / S.HEAD_K, q @ b / S.HEAD_K, np.abs(q[:, 0]) / S.HEAD_K


def seg(p, a, b):
    ab = b - a
    t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * ab, axis=1)


def spread(tri, n, v, times, much=0.5, keep=None):
    """Numbers of the points smoothed over their neighbours; `keep` (0..1) holds them back."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    e = np.unique(np.sort(e, axis=1), axis=0)
    v = v.astype(float)
    deg = np.bincount(e.reshape(-1), minlength=n).astype(float)[:, None]
    for _ in range(times):
        s = np.zeros_like(v)
        for k in range(v.shape[1]):
            s[:, k] = np.bincount(e[:, 0], v[e[:, 1], k], n) + np.bincount(e[:, 1], v[e[:, 0], k], n)
        w = v + much * (s / np.maximum(deg, 1) - v)
        v = w if keep is None else w * (1 - keep) + v * keep
    return v


# ======== From clay to a mesh.
def threads(fn, p, size=6000):
    with ThreadPoolExecutor(12) as pool:
        return np.concatenate(list(pool.map(lambda k: fn(p[k:k + size]), range(0, len(p), size))))


def half_surface(clay):
    """The left half of the skin, cut clean at the middle, at the grid's own fineness."""
    shape = tuple(np.ceil((HI - LO) / VOX).astype(int) + 1)
    d = clay.grid(LO, shape, VOX)
    say("grid", shape)
    more = 4
    full = np.concatenate([d[more:0:-1], d], axis=0)
    g = vdb.FloatGrid(1.0)
    g.copyFromArray(np.clip(full, -0.02, 0.02))
    pts, t3, t4 = g.convertToPolygons(isovalue=0.0, adaptivity=0.0)
    pts = pts * VOX + LO - np.array((more * VOX, 0, 0))
    me = bpy.data.meshes.new("clay")
    me.from_pydata(pts.tolist(), [], [tuple(int(i) for i in f) for f in t4] + [tuple(int(i) for i in f) for f in t3])
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
    # Only the horse: nothing loose.
    bm.to_mesh(me)
    bm.free()
    say("skin", len(me.vertices), "points")
    return me


def finer(co):
    """How closely a place wants its points: the head, ears and lower legs more than the barrel."""
    a, b, x = unhead(co)
    y, z = co[:, 1], co[:, 2]
    head = step(0.02, 0.12, a) * (z > 0.9)
    eye = np.exp(-(np.linalg.norm(co - EYE_AT, axis=1) / 0.045) ** 2)
    nose = step(0.47, 0.53, a) * (z > 1.1)
    ear = step(1.985, 2.01, y)
    leg = step(0.80, 0.55, y) * step(1.0, 0.8, z)
    joint = np.maximum(np.exp(-((y - 0.50) / 0.09) ** 2) * (z > 0.2), np.exp(-((y - 0.57) / 0.10) ** 2) * (z < -0.4)) * leg
    return np.clip(np.maximum.reduce([0.42 * head, eye, 0.92 * nose, 0.55 * ear, 0.40 * leg, 0.55 * joint, 0.24 * np.ones(len(co))]), 0, 1)


def fewer(me, tris, name):
    """The half mesh with about so many triangles, closest where `finer` says."""
    ob = bpy.data.objects.new(name, me.copy())
    bpy.context.scene.collection.objects.link(ob)
    vg = ob.vertex_groups.new(name="keep")
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    w = 1 - finer(co.reshape(-1, 3))
    for q in range(101):
        k = np.nonzero(np.round(w * 100).astype(int) == q)[0]
        if len(k):
            vg.add(k.tolist(), q / 100, "REPLACE")
    now = sum(len(p.vertices) - 2 for p in me.polygons)
    m = ob.modifiers.new("less", "DECIMATE")
    m.ratio = tris / now
    m.vertex_group, m.vertex_group_factor = "keep", 4.0
    out = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    bm = bmesh.new()
    bm.from_mesh(out)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for v in bm.verts:
        if v.is_boundary:
            v.co.x = 0.0
    done = bpy.data.meshes.new(name)
    bm.to_mesh(done)
    bm.free()
    bpy.data.objects.remove(ob)
    say(name, len(done.vertices), "points,", len(done.polygons), "triangles in the half")
    return done


def settle(clay, co, times=3):
    """Points back onto the skin, as the field has it."""
    edge = np.abs(co[:, 0]) < 1e-6
    for _ in range(times):
        n = threads(lambda p: clay.slope(p, 0.002), co)
        d = threads(clay.at, co)
        co = co - np.clip(d, -0.004, 0.004)[:, None] * n
        co[edge, 0] = 0
    return co


def openness(clay, co, n):
    """How much sky a point sees past its own body (1: all), felt along a fan of ways; the ground dims what looks down."""
    t = unit(np.cross(n, np.where(np.abs(n[:, 1:2]) < 0.9, (0, 1, 0), (1, 0, 0))))
    b = np.cross(n, t)
    see = np.zeros(len(co))
    ways = [(0, 0, 1.0)] + [(math.sin(e) * math.cos(a), math.sin(e) * math.sin(a), math.cos(e)) for e in (0.75, 1.15) for a in np.arange(6) * math.pi / 3 + e]
    for x, y, z in ways:
        w = t * x + b * y + n * z
        free = np.ones(len(co))
        for h in (0.012, 0.03, 0.07, 0.15, 0.30):
            free = np.minimum(free, np.clip(threads(clay.at, co + w * h) / (0.35 * h) + 0.15, 0, 1))
        see += free * (0.35 + 0.65 * np.clip(0.5 + 0.6 * w[:, 1], 0, 1))
    return np.clip(see / len(ways) * 1.18, 0, 1)


def weights(co, tri):
    """Each point's four bones: by its distance to each over that bone's reach, then smoothed over the skin; ears, lids and
    jaw by their own shape. For the left half: a middle point leans on no side's leg."""
    n = len(co)
    pull = np.zeros((n, len(BONES)))
    y, z = co[:, 1], co[:, 2]
    for b, (p, q, r) in PULL.items():
        if b.endswith("R"):
            continue
        w = np.maximum(seg(co, p, q) / r, 0.08) ** -4.0
        if b.endswith("L"):
            w = w * step(0.0, 0.05, co[:, 0])
            w = w * (step(0.05, 0.14, z) if b[0] in "BAFK" else step(-0.14, -0.24, z))
        if b == "Head":
            w = w * step(0.86, 0.98, z)
        pull[:, IX[b]] = w
    pull /= pull.sum(axis=1, keepdims=True)
    small = step(0.62, 0.50, y) * (z < 1.0)
    pull = spread(tri, n, pull, 26, 0.5, keep=(0.75 * small)[:, None])
    # The dock, which hangs free behind the buttocks: with the hair on it, all of it goes where the tail goes.
    path = np.array([P3(-0.715, 1.500), P3(-0.775, 1.488), P3(-0.830, 1.43), P3(-0.852, 1.32), P3(-0.858, 1.18)])
    near, along, gone = np.full(n, 9.0), np.zeros(n), 0.0
    for p, q in zip(path, path[1:]):
        far = seg(co, p, q)
        t = np.clip((co - p) @ (q - p) / ((q - p) @ (q - p)), 0, 1)
        along = np.where(far < near, gone + t * np.linalg.norm(q - p), along)
        near = np.minimum(near, far)
        gone += np.linalg.norm(q - p)
    pull = move(pull, None, "Tail1", step(0.062, 0.046, near) * step(0.015, 0.075, along))
    pull = move(pull, "Tail1", "Tail2", step(0.11, 0.18, along))
    a, b, x = unhead(co)
    # The lower jaw: what is under the line of the mouth, back to the cheek.
    line = np.interp(a, (0.05, 0.25, 0.42, 0.50, 0.565, 0.60, 0.625), (-0.235, -0.175, -0.118, -0.108, -0.1265, -0.1275, -0.1225))
    soft = np.interp(a, (0.1, 0.3, 0.46, 0.51), (0.08, 0.05, 0.020, 0.0012))
    jaw = np.clip((line - b) / soft + 0.5, 0, 1) * step(0.03, 0.16, a) * step(0.95, 1.0, z) * step(-0.36, -0.30, b)
    pull = move(pull, "Head", "Jaw", jaw)
    # An ear from its root up; the upper lid over the ball.
    root = REST["EarL"]
    up = unit(np.array((0.24, 1.0, 0.10)))
    pull = move(pull, None, "EarL", step(0.028, 0.062, (co - root) @ up) * step(0.075, 0.055, np.linalg.norm(np.cross(co - root, up), axis=1)))
    q = co - EYE_AT
    up_, out_, long_ = q @ EYE_UP, q @ EYE_OUT, q @ EYE_LONG
    r = np.linalg.norm(q, axis=1)
    lid = step(-0.0015, 0.0015, up_ + 0.0005) * step(0.024, 0.017, up_) * step(0.052, 0.040, r) * step(0.004, 0.012, out_) * step(0.036, 0.024, np.abs(long_))
    pull = move(pull, None, "LidL", lid)
    order = np.argsort(-pull, axis=1)[:, :4]
    w = np.take_along_axis(pull, order, axis=1)
    w[w < 0.015 * w[:, :1]] = 0
    return order, w / w.sum(axis=1, keepdims=True)


def move(pull, of, to, much):
    """`much` (0..1) of a bone's pull (of all of them: None) goes to another."""
    out = pull.copy()
    if of is None:
        out *= (1 - much)[:, None]
        out[:, IX[to]] += much
    else:
        out[:, IX[to]] += pull[:, IX[of]] * much
        out[:, IX[of]] *= 1 - much
    return out


def mirror(co, tri, n, j, w, *more):
    """The other half: points in the middle are shared; a left bone becomes the right one. `more`: arrays copied as they are, or
    with ("turn", array): a way, mirrored."""
    mid = np.abs(co[:, 0]) < 1e-6
    at = np.where(mid, np.arange(len(co)), 0)
    other = np.nonzero(~mid)[0]
    at[other] = len(co) + np.arange(len(other))
    flip = np.array([IX[b[:-1] + "R"] if b.endswith("L") and b[:-1] + "R" in IX else i for i, b in enumerate(BONES)])
    side = np.array((-1.0, 1, 1))
    out = [np.concatenate([co, co[other] * side]), np.concatenate([tri, at[tri][:, ::-1]]), np.concatenate([n, n[other] * side]),
           np.concatenate([j, flip[j[other]]]), np.concatenate([w, w[other]])]
    for m in more:
        out.append(np.concatenate([m[1], m[1][other] * side]) if isinstance(m, tuple) else np.concatenate([m, m[other]]))
    return out


def facing(clay, co, fine, wide):
    """Which way the skin faces as one sees it: felt over `fine` m on the head and the legs, over up to `wide` m on the trunk, where
    a winter coat rounds off what lies under it."""
    a, b, x = unhead(co)
    soft = step(0.85, 1.10, co[:, 1]) * (1 - step(0.93, 1.02, co[:, 2]) * step(-0.36, -0.28, b)) * step(2.0, 1.97, co[:, 1])
    n = threads(lambda p: clay.slope(p, fine), co, 20000)
    k = np.nonzero(soft > 0.01)[0]
    n[k] = unit(n[k] * (1 - soft[k])[:, None] + threads(lambda p: clay.slope(p, wide), co[k], 20000) * soft[k][:, None])
    return n


# ======== The coat in numbers: which way the hair lies, how long it is, what it hides.
def lines():
    """Which way the hair lies at places all over its left half: (where, which way). Back and down over the body, down the
    legs, down the nose, back over the cheek."""
    out = []
    for u, h, x, du, dh in (
            (1.08, 1.90, .05, -.55, -.83), (.92, 1.83, .07, -.6, -.8), (.74, 1.72, .08, -.65, -.76), (.56, 1.62, .07, -.85, -.5), (1.06, 1.76, .09, -.5, -.86),
            (.93, 1.62, .11, -.55, -.83), (.80, 1.50, .12, -.6, -.8), (.66, 1.42, .14, -.65, -.76), (1.05, 1.64, .03, -.45, -.89), (.97, 1.45, .04, -.3, -.95), (.90, 1.30, .05, -.2, -.98),
            (.60, 1.28, .19, -.55, -.83), (.50, 1.45, .16, -.75, -.66), (.72, 1.16, .2, -.3, -.95), (.45, 1.15, .2, -.6, -.8), (.86, 1.15, .08, 0, -1), (.80, 1.03, .08, -.4, -.9),
            (.36, 1.62, .03, -.97, -.25), (.10, 1.54, .1, -.95, -.3), (-.15, 1.55, .1, -.97, -.22), (-.30, 1.60, .1, -.97, -.2),
            (.25, 1.35, .25, -.85, -.52), (.05, 1.35, .27, -.86, -.5), (-.15, 1.35, .25, -.9, -.42), (.20, 1.10, .25, -.8, -.6), (.0, 1.05, .24, -.85, -.5), (-.15, 1.08, .2, -.9, -.4),
            (.30, .90, .05, -.95, -.1), (.0, .90, .05, -1, 0), (-.20, .95, .05, -1, .05),
            (-.48, 1.60, .08, -.92, -.4), (-.66, 1.54, .08, -.8, -.6), (-.40, 1.45, .2, -.85, -.5), (-.60, 1.35, .2, -.65, -.76),
            (-.45, 1.20, .22, -.6, -.8), (-.60, 1.10, .2, -.5, -.86), (-.36, 1.10, .2, -.35, -.93), (-.74, 1.30, .1, -.15, -.98), (-.72, 1.05, .12, .1, -.99),
            (-.42, .92, .2, -.5, -.86), (-.55, .80, .18, -.5, -.86), (-.66, .90, .14, -.2, -.98), (-.64, .68, .16, -.5, -.86),
            (-.73, .58, .17, -.15, -.99), (-.74, .45, .15, 0, -1), (-.74, .30, .15, 0, -1), (-.74, .20, .15, .1, -.99), (-.70, .12, .15, .5, -.86), (-.65, .06, .15, .3, -.95),
            (.43, 1.00, .17, -.5, -.86), (.56, 1.00, .2, -.3, -.95), (.53, .85, .19, -.1, -1), (.52, .65, .16, 0, -1), (.52, .50, .15, 0, -1), (.52, .35, .15, 0, -1), (.52, .20, .15, .1, -.99), (.565, .12, .15, .5, -.86), (.61, .06, .15, .3, -.95),
            (-.80, 1.48, .02, -.7, -.7), (-.86, 1.30, .02, -.1, -1)):
        out.append((P3(u, h, x), unit(np.array((0.0, dh, du)))))
    for a, b, x, da, db, dx in (
            (.05, .02, .03, -1, 0, 0), (.20, .035, .03, 1, 0, 0), (.30, .03, .03, 1, 0, 0), (.42, .02, .02, 1, 0, 0), (.55, .0, .02, 1, 0, 0), (.30, -.03, .07, .85, -.5, 0), (.42, -.05, .06, .8, -.6, 0),
            (.12, -.02, .08, -.2, -.9, .3), (.20, -.02, .08, .2, -.5, .5), (.22, -.13, .09, -.1, -1, 0), (.14, -.18, .10, -.35, -.93, 0), (.08, -.25, .08, -.6, -.8, 0), (.06, -.12, .10, -.5, -.86, 0),
            (.30, -.16, .07, -.3, -.95, 0), (.40, -.13, .06, .1, -1, 0), (.25, -.24, .05, -.7, -.7, 0), (.40, -.17, .02, -1, -.1, 0), (.55, -.06, .06, .9, -.4, 0), (.60, -.10, .03, .8, -.6, 0), (.55, -.15, .02, -.2, -1, 0), (.0, -.15, .09, -.6, -.8, 0)):
        out.append((HD(a, b, x), unit(HD(da, db, dx) - HD(0, 0, 0))))
    return out


# Where it grows round a middle: (where, how far that reaches (m), how much it turns as it goes out (rad)).
WHORLS = ((HD(0.150, 0.034, 0.0), 0.060, 0.5), (P3(0.875, 1.190, 0.070), 0.085, 0.7), (P3(-0.275, 1.215, 0.215), 0.120, 0.8))


def ways(co, n, tri, W):
    q, w = (np.array(v) for v in zip(*lines()))
    out = np.zeros_like(co)
    for k in range(0, len(co), 4000):
        g = (((co[k:k + 4000, None] - q[None]) ** 2).sum(axis=2) + 0.0009) ** -1.7
        out[k:k + 4000] = g @ w / g.sum(axis=1, keepdims=True)
    out = unit(out)
    for at, reach, turn in WHORLS:
        r = co - at
        r = unit(r - n * np.einsum("ij,ij->i", r, n)[:, None])
        r = r * math.cos(turn) + np.cross(n, r) * math.sin(turn)
        out = out + (r - out) * step(reach, reach * 0.45, np.linalg.norm(co - at, axis=1))[:, None]
    ear = step(0.3, 0.8, W[:, IX["EarL"]])[:, None]
    out = out * (1 - ear) + unit(np.array((0.24, 1.0, 0.10))) * ear
    flat = lambda v: unit(np.where((np.abs(co[:, :1]) < 1e-6) & (np.arange(3)[None] == 0), 0, v - n * np.einsum("ij,ij->i", v, n)[:, None]) + 1e-9)
    out = flat(out)
    for _ in range(5):
        out = flat(spread(tri, len(co), out, 1, 0.5))
    return out


def coronet(y, z):
    """How far (m) a point of a foot lies under the hairline of its hoof."""
    return np.where(z > 0, 0.0455 + 0.448 * (z - 0.501), 0.0460 + 0.467 * (z + 0.761)) - y


def coat(co, n, W, under):
    """How long the hair is (m); how dark a bay is there; bare skin; how near the roots of mane and tail. `under`: covered by the tack."""
    y, z = co[:, 1], co[:, 2]
    a, b, x = unhead(co)
    of = lambda *names: sum(W[:, IX[k]] for k in names)
    head, ear, lid = of("Head", "Jaw", "LidL"), of("EarL"), np.linalg.norm(co - EYE_AT, axis=1)
    fore, low = z > 0, y < 0.95
    back = step(0.1, 0.8, -n[:, 2])
    L = 0.0135 + 0.007 * step(-0.35, -0.9, n[:, 1]) * step(0.8, 0.9, y)
    leg = np.where(fore, step(1.02, 0.86, y), step(1.00, 0.80, y))
    L = L + (0.0085 - L) * leg
    L = L + (np.where(fore, 0.0065, 0.0070) - L) * np.where(fore, step(0.60, 0.48, y), step(0.70, 0.52, y)) * low
    L = L + back * 0.010 * step(0.34, 0.22, y) * step(0.05, 0.12, y)
    L = np.where(y < 0.13, np.maximum(L, 0.009), L)
    face = 0.0055 + 0.012 * step(-0.19, -0.27, b) * step(0.45, 0.30, a) + 0.005 * step(0.2, 0.9, -(n @ unit(HD(0, 1) - HD(0, 0)))) * step(0.52, 0.42, a)
    face = face + (0.0012 - face) * np.maximum(step(0.46, 0.545, a), step(0.040, 0.026, lid))
    L = L + (face - L) * step(0.35, 0.75, head)
    L = L + (0.0065 - L) * step(0.2, 0.6, ear)
    groin = step(0.13, 0.07, co[:, 0]) * step(0.80, 0.90, y) * step(1.10, 1.02, y) * step(-0.36, -0.44, z)
    dock = step(0.060, 0.030, co[:, 0]) * step(1.42, 1.36, y) * step(1.02, 1.10, y) * step(-0.735, -0.765, z)
    L = L * (1 - 0.7 * groin) * (1 - dock)
    L = L + (0.0018 - L) * under
    foot = coronet(y, z)
    L = np.where((y < 0.13) & (foot > 0.004), 0, L)
    tip = np.linalg.norm(co - REST["EarL"], axis=1)
    dark = np.maximum.reduce([np.where(fore, step(0.72, 0.50, y), step(0.86, 0.58, y)) * low, step(0.40, 0.56, a) * step(0.4, 0.8, head), 0.9 * ear * step(0.12, 0.20, tip), 0.45 * step(0.050, 0.030, lid)])
    skin = np.maximum.reduce([step(0.500, 0.585, a) * step(0.4, 0.8, head), step(0.032, 0.0275, lid) * step(0.3, 0.6, head + of("LidL")), dock, 0.5 * groin])
    crest = np.array([P3(*p) for p in ((1.190, 1.975), (1.09, 1.990), (0.96, 1.955), (0.82, 1.885), (0.68, 1.790), (0.54, 1.690), (0.45, 1.650))])
    near = np.min([seg(co, p, q) for p, q in zip(crest, crest[1:])], axis=0)
    mane = np.maximum(step(0.060, 0.022, near), step(-0.735, -0.775, z) * step(1.12, 1.20, y) * step(0.05, 0.035, co[:, 0]))
    return L, dark, skin, mane


# ======== The picture: the skin finer than the points.
def beside(tri):
    """Every two triangles that share an edge."""
    e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), axis=1)
    of = np.tile(np.arange(len(tri)), 3)
    order = np.lexsort((e[:, 1], e[:, 0]))
    e, of = e[order], of[order]
    same = np.nonzero((e[1:] == e[:-1]).all(axis=1))[0]
    return np.stack([of[same], of[same + 1]], axis=1)


def parts(co, tri, W):
    """Which piece of the picture each triangle goes in: the trunk with the neck, the head, each leg's outside and inside,
    what faces the middle between them, the ear's back and its hollow, the soles, the dock."""
    c = co[tri].mean(axis=1)
    n = unit(np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]))
    of = lambda *names: sum(W[:, IX[k]] for k in names)[tri].mean(axis=1)
    ear = of("EarL") > 0.5
    look = np.array((0.55, 0.0, 1.0))
    out = np.zeros(len(tri), dtype=int)
    out[(n[:, 0] < -0.2) & (c[:, 1] < 1.35) & ((c[:, 2] < -0.35) | (c[:, 2] > 0.28)) & (c[:, 2] < 0.95)] = 9
    out[(c[:, 2] < -0.80) & (c[:, 0] < 0.05) & (c[:, 1] > 1.15)] = 10
    fore, hind = of("ForeL", "KneeL", "FCannonL", "FFetL", "FPastL", "FHoofL") > 0.5, of("GaskinL", "HockL", "HCannonL", "HFetL", "HPastL", "HHoofL") > 0.5
    for leg, k, x in ((fore, 1, np.interp(c[:, 1], (0.5, 0.95), (S.FORE_X, 0.150))), (hind, 3, np.interp(c[:, 1], (0.55, 0.95), (S.HIND_X, 0.148)))):
        out[leg] = np.where(c[leg, 0] > x[leg], k, k + 1)
    out[(n[:, 1] < -0.7) & (c[:, 1] < 0.012)] = 8
    out[of("Head", "Jaw", "LidL") > 0.5] = 5
    out[ear] = np.where((c[ear] - REST["EarL"]) @ look > 0.004, 7, 6)
    # Ragged borders go with most of their neighbours.
    pairs = beside(tri)
    for _ in range(4):
        votes = np.zeros((len(tri), 11))
        np.add.at(votes, (np.arange(len(tri)), out), 1.5)
        np.add.at(votes, (pairs[:, 0], out[pairs[:, 1]]), 1)
        np.add.at(votes, (pairs[:, 1], out[pairs[:, 0]]), 1)
        out = votes.argmax(axis=1)
    return out


def unwrap(co, tri, piece):
    """The half laid out flat in those pieces: points (one for each place in the picture), triangles, places."""
    me = bpy.data.meshes.new("flat")
    me.from_pydata(co.tolist(), [], tri.tolist())
    me.uv_layers.new(name="flat")
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    for e in bm.edges:
        f = e.link_faces
        e.seam = len(f) != 2 or bool(piece[f[0].index] != piece[f[1].index])
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("flat", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)

    def edit(*steps):
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_all(action="SELECT")
        for f in steps:
            f()
        bpy.ops.object.mode_set(mode="OBJECT")

    edit(lambda: bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.0), lambda: bpy.ops.uv.minimize_stretch(iterations=60))
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.uv.foreach_get("vector", uv)
    uv = uv.reshape(-1, 3, 2)
    # Each island as large as it really is, by the length of its edges (a sliver's area says nothing). An island is what
    # hangs together by its points as they were laid out: one triangle by itself would else take a corner of the picture.
    _, spot = np.unique(np.column_stack([tri.reshape(-1), np.round(uv.reshape(-1, 2) * 1e6).astype(int)]), axis=0, return_inverse=True)
    spot = spot.reshape(-1, 3)
    isle = np.arange(len(tri))
    while True:
        least = np.full(spot.max() + 1, len(tri))
        np.minimum.at(least, spot.reshape(-1), np.repeat(isle, 3))
        now = least[spot].min(axis=1)
        if (now == isle).all():
            break
        isle = now
    round_ = lambda p: sum(np.linalg.norm(p[:, k] - p[:, (k + 1) % 3], axis=1) for k in range(3))
    flat, real = np.bincount(isle, round_(uv), len(tri)), np.bincount(isle, round_(co[tri]), len(tri))
    uv *= (real / np.maximum(flat, 1e-9))[isle][:, None, None]
    # The head and the feet are seen from nearer: they get more of the picture.
    for k, more in ((5, 1.7), (6, 1.35), (7, 1.35), (1, 1.15), (2, 1.0), (3, 1.15), (4, 1.0), (9, 0.75), (8, 0.7), (10, 0.7)):
        uv[piece == k] *= more
    me.uv_layers.active.uv.foreach_set("vector", uv.reshape(-1))
    edit(lambda: bpy.ops.uv.pack_islands(margin=0.004, rotate=True, shape_method="CONCAVE"))
    me.uv_layers.active.uv.foreach_get("vector", uv := np.empty(len(me.loops) * 2))
    uv = uv.reshape(-1, 2)
    seen, back = np.unique(np.column_stack([tri.reshape(-1), np.round(uv * 65535).astype(int)]), axis=0, return_inverse=True)
    bpy.data.objects.remove(ob)
    t = uv.reshape(-1, 3, 2)
    area = np.abs((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1])) / 2
    real = np.linalg.norm(np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]), axis=1) / 2
    mm = 1000 / (SIZE * np.sqrt(area / np.maximum(real, 1e-12)).clip(1e-6))
    say(f"laid out in {len(np.unique(piece))} parts: {100 * area.sum():.0f} % of the picture full, {len(seen)} points for {len(np.unique(tri))}; a dot of it is",
        {int(k): round(float(np.median(mm[piece == k])), 2) for k in np.unique(piece)}, "mm")
    return seen[:, 0], back.reshape(-1, 3), seen[:, 1:] / 65535


def fill(size, tri, uv, *given):
    """Each point of the picture that a triangle covers: which ones, and what is given at the corners, there."""
    at, bary, which = [], [], []
    T = uv[tri] * size - 0.5
    for i, (p, q, r) in enumerate(T):
        lo, hi = np.floor(np.minimum(np.minimum(p, q), r)).astype(int), np.ceil(np.maximum(np.maximum(p, q), r)).astype(int)
        lo, hi = np.maximum(lo, 0), np.minimum(hi, size - 1)
        xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        d = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])
        if abs(d) < 1e-9 or not xs.size:
            continue
        b = ((xs - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (ys - p[1])) / d
        c = ((q[0] - p[0]) * (ys - p[1]) - (xs - p[0]) * (q[1] - p[1])) / d
        m = (b >= -0.02) & (c >= -0.02) & (b + c <= 1.02)
        if m.any():
            at.append(ys[m] * size + xs[m])
            bary.append(np.stack([1 - b[m] - c[m], b[m], c[m]], axis=1))
            which.append(np.full(m.sum(), i))
    at, bary, which = np.concatenate(at), np.concatenate(bary), np.concatenate(which)
    inside = (bary > 0.02).all(axis=1)
    twice = inside.sum() - len(np.unique(at[inside]))
    if twice > 0.002 * inside.sum():
        say(f"careful: {100 * twice / inside.sum():.1f} % of the picture is used twice")
    at, first = np.unique(at, return_index=True)
    bary, which = bary[first], which[first]
    return at, [np.einsum("ij,ijk->ik", bary, g[tri[which]]) for g in given]


def grow(im, has, rounds=10):
    """The picture runs on past the edge of each piece, so its smaller copies don't mix in what is outside."""
    im, has = im.copy(), has.copy()
    for _ in range(rounds):
        s, c = np.zeros_like(im), np.zeros(has.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            h = np.roll(has, (dy, dx), (0, 1))
            s += np.roll(im, (dy, dx), (0, 1)) * h[..., None]
            c += h
        new = ~has & (c > 0)
        im[new] = s[new] / c[new][:, None]
        has |= new
    im[~has] = im[has].mean(axis=0)
    return im


def strands(p, way, cell, reach, count, seed):
    """Noise drawn out along the way the hair lies: light and dark strands."""
    rnd = np.random.default_rng(seed).random((96, 96, 96)).astype(np.float32)
    out, all_ = np.zeros(len(p), dtype=np.float32), 0.0
    for s in np.linspace(-1, 1, count):
        g = 0.5 + 0.5 * math.cos(math.pi * s)
        q = (p + way * (s * reach)) / cell
        i = np.floor(q).astype(int)
        f = (q - i).astype(np.float32)
        f = f * f * (3 - 2 * f)
        v = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
                    v = v + w * rnd[(i[:, 0] + a) % 96, (i[:, 1] + b) % 96, (i[:, 2] + c) % 96]
        out += g * v
        all_ += g
    out = out / all_
    return (out - out.mean()) / out.std()


def picture(clay, size, tri, uv, co, n, way):
    """The normal finer than the points, in the frame of the hair's way and the skin; the strands of the coat, and the folds."""
    at, (p, nn, f) = fill(size, tri, uv, co, n, way)
    nn = unit(nn)
    f = unit(f - nn * np.einsum("ij,ij->i", f, nn)[:, None])
    side = np.cross(nn, f)
    q = p.copy()
    for _ in range(3):
        q -= nn * np.clip(threads(clay.at, q, 20000), -0.004, 0.004)[:, None]
    fine = facing(clay, q, 0.0011, 0.020)
    fold = np.clip(threads(clay.at, q + fine * 0.007, 20000) / 0.007, 0, 1)
    fold = np.minimum(fold, np.clip(threads(clay.at, q + fine * 0.016, 20000) / 0.016 + 0.1, 0, 1))
    say("picture:", len(at), "of", size * size, "points on the skin")
    # (what is finer than its dots the page draws itself, world/fur.ts)
    hair = np.clip(0.5 + 0.105 * strands(q, f, 0.0024, 0.020, 15, 3) + 0.085 * strands(q, f, 0.0060, 0.040, 11, 5), 0, 1)
    t = np.stack([np.einsum("ij,ij->i", fine, f), np.einsum("ij,ij->i", fine, side), np.einsum("ij,ij->i", fine, nn)], axis=1)
    # Where it grows round a middle, and at an ear's tip, every way meets: there is no way to measure from.
    tips = [at_ for at_, _, _ in WHORLS] + [REST["EarL"] + unit(np.array((0.24, 1.0, 0.10))) * 0.150]
    for c in tips:
        near = step(0.018, 0.006, np.linalg.norm(q - c, axis=1))
        t[:, :2] *= (1 - near)[:, None]
        hair = hair + (0.5 - hair) * near
    normal = np.full((size * size, 3), (0.0, 0.0, 1.0))
    normal[at] = unit(np.maximum(t, (-1, -1, 0.12)))
    rest = np.zeros((size * size, 2))
    rest[at] = np.stack([hair, fold], axis=1)
    has = np.zeros(size * size, dtype=bool)
    has[at] = True
    has = has.reshape(size, size)
    normal = unit(grow(normal.reshape(size, size, 3), has))
    return normal, grow(rest.reshape(size, size, 2), has)


def png(path, im):
    """`im` (0..1; row 0 at the bottom, as the places count) as a PNG."""
    h, w, c = im.shape
    out = np.ones((h, w, 4), dtype=np.float32)
    out[..., :c] = im
    b = bpy.data.images.new("out", w, h, alpha=c == 4)
    b.colorspace_settings.name = "Non-Color"
    b.alpha_mode = "CHANNEL_PACKED"
    b.pixels.foreach_set(out.reshape(-1))
    b.filepath_raw, b.file_format = path, "PNG"
    b.save()
    bpy.data.images.remove(b)


def eyeball(nu=20, nv=8):
    """The left eye: what of the ball the lids can show, a little further out over its iris."""
    r = S.EYE["r"] * S.HEAD_K
    co, tri = [EYE_AT + EYE_OUT * (r + 0.0012)], []
    for i in range(1, nv + 1):
        t = i / nv * math.radians(78)
        rr = r + 0.0012 * math.exp(-((t / 0.55) ** 2))
        for j in range(nu):
            a = j / nu * math.tau
            co.append(EYE_AT + rr * (EYE_OUT * math.cos(t) + (EYE_LONG * math.cos(a) + np.cross(EYE_OUT, EYE_LONG) * math.sin(a)) * math.sin(t)))
    ring = lambda i, j: 1 + (i - 1) * nu + j % nu
    for j in range(nu):
        tri.append((0, ring(1, j), ring(1, j + 1)))
        for i in range(1, nv):
            tri += [(ring(i, j), ring(i + 1, j), ring(i + 1, j + 1)), (ring(i, j), ring(i + 1, j + 1), ring(i, j + 1))]
    co = np.array(co)
    return co, np.array(tri), unit(co - EYE_AT)


# ======== All of it in one file.
class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.j = {"asset": {"version": "2.0", "generator": "tools/horse_fine.py"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [], "meshes": [], "skins": [], "accessors": [], "bufferViews": []}

    def acc(self, a, ctype, kind, norm=False, target=34962, lim=False):
        a = np.ascontiguousarray(a, dtype={5120: np.int8, 5121: np.uint8, 5123: np.uint16, 5126: np.float32}[ctype])
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": a.nbytes}
        if target:
            v["target"] = target
        self.j["bufferViews"].append(v)
        self.bin += a.tobytes()
        o = {"bufferView": len(self.j["bufferViews"]) - 1, "componentType": ctype, "count": len(a), "type": kind}
        if norm:
            o["normalized"] = True
        if lim:
            o["min"], o["max"] = a.min(axis=0).tolist(), a.max(axis=0).tolist()
        self.j["accessors"].append(o)
        return len(self.j["accessors"]) - 1

    def mesh(self, name, co, tri, j, w, **more):
        """`more`: _NAME=(numbers -1..1 or 0..1, whether they go below 0), or TEXCOORD_0=(two numbers, "part" of a picture or "metres")."""
        q = np.round(w * 255).astype(int)
        q[:, 0] += 255 - q.sum(axis=1)
        at = {"POSITION": self.acc(np.round(co, 4), 5126, "VEC3", lim=True), "JOINTS_0": self.acc(j, 5121, "VEC4"), "WEIGHTS_0": self.acc(q, 5121, "VEC4", True)}
        for k, (v, how) in more.items():
            if k == "TEXCOORD_0":
                at[k] = self.acc(np.round(v * 65535), 5123, "VEC2", True) if how == "part" else self.acc(np.round(v, 4), 5126, "VEC2")
            else:
                at[k] = self.acc(np.round(np.clip(v, -1, 1) * 127), 5120, "VEC4", True) if how else self.acc(np.round(np.clip(v, 0, 1) * 255), 5121, "VEC4", True)
        # Triangles near each other in the file share more of what the chip has just worked out.
        f = self.acc(tri.reshape(-1), 5123, "SCALAR", target=34963)
        self.j["meshes"].append({"name": name, "primitives": [{"attributes": at, "indices": f}]})
        self.j["nodes"].append({"name": name, "mesh": len(self.j["meshes"]) - 1, "skin": 0})
        self.j["nodes"][0]["children"].append(len(self.j["nodes"]) - 1)
        say(f"{name}: {len(co)} points, {len(tri)} triangles")

    def bones(self):
        self.j["nodes"].append({"name": "horse", "children": []})
        for b in BONES:
            self.j["nodes"].append({"name": f"horse_{b}", "translation": [round(float(v), 5) for v in REST[b] - (REST[PARENT[b]] if PARENT[b] else 0)]})
        for i, b in enumerate(BONES):
            self.j["nodes"][1 + IX[PARENT[b]] if PARENT[b] else 0].setdefault("children", []).append(1 + i)
        inv = np.tile(np.eye(4), (len(BONES), 1, 1))
        inv[:, 3, :3] = -np.array([np.round(REST[b], 5) for b in BONES])  # (columns first)
        self.j["skins"].append({"joints": [1 + i for i in range(len(BONES))], "skeleton": 1, "inverseBindMatrices": self.acc(inv.reshape(-1, 16), 5126, "MAT4", target=None)})

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j["buffers"] = [{"byteLength": len(self.bin)}]
        js = json.dumps(self.j, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin))
        say(f"{os.path.basename(path)}: {os.path.getsize(path) / 1024:.0f} KB")


def nearest(p, co, count=4):
    """For each place the points nearest to it, and how much each counts."""
    k, w = np.empty((len(p), count), dtype=int), np.empty((len(p), count))
    for i in range(0, len(p), 1500):
        d = ((p[i:i + 1500, None] - co[None]) ** 2).sum(axis=2)
        n = np.argpartition(d, count, axis=1)[:, :count]
        k[i:i + 1500], w[i:i + 1500] = n, 1 / (np.take_along_axis(d, n, axis=1) + 1e-7)
    return k, w / w.sum(axis=1, keepdims=True)


def four(W):
    """The four bones that pull most, and how much."""
    j = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, j, axis=1)
    w[w < 0.015 * w[:, :1]] = 0
    return j, w / w.sum(axis=1, keepdims=True)


def held(bone, p, root, co, W):
    """The bones of a piece of tack or hair: as it says, or (None) as the skin at its root is held."""
    out = np.zeros((len(p), len(BONES)))
    own = np.array([b is None for b in bone])
    if own.any():
        k, w = nearest(root[own] * np.where(root[own][:, :1] < 0, (-1, 1, 1), (1, 1, 1)), co)
        v = np.einsum("ij,ijk->ik", w, W[k])
        left = np.nonzero(root[own][:, 0] < 0)[0]
        for i, b in enumerate(BONES):
            if b.endswith("L"):
                r = IX[b[:-1] + "R"]
                v[left, r], v[left, i] = v[left, i], 0
        out[own] = v
    for i in np.nonzero(~own)[0]:
        for b, w in bone[i] if isinstance(bone[i], tuple) else ((bone[i], 1.0),):
            out[i, IX[b]] += w
    return four(out)


def main():
    os.makedirs(WORK, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    clay = S.body()
    raw = half_surface(clay)
    meshes = []
    for name, tris in (("near", NEAR), ("mid", MID)):
        me = fewer(raw, tris, name)
        co, tri = np.empty(len(me.vertices) * 3), np.empty(len(me.polygons) * 3, dtype=int)
        me.vertices.foreach_get("co", co)
        me.polygons.foreach_get("vertices", tri)
        meshes.append((settle(clay, co.reshape(-1, 3)), tri.reshape(-1, 3)))
    co, tri = meshes[0]
    n = facing(clay, co, 0.003, 0.024)
    j, w = weights(co, tri)
    W = np.zeros((len(co), len(BONES)))
    np.add.at(W, (np.arange(len(co))[:, None], j), w)
    way = ways(co, n, tri, W)
    under = K.covered(co, clay)
    long, dark, skin, mane = coat(co, n, W, under)
    sky = openness(clay, co, n) * (1 - 0.6 * under)
    say("the coat's numbers")
    g = Glb()
    g.bones()
    marks = lambda *v: np.stack(v, axis=1)
    wide = lambda v, k: np.concatenate([v, np.broadcast_to(k, len(v))[:, None]], axis=1)

    def body(name, co, tri, n, j, w, way, mask, uv, few):
        e, et, en = eyeball(*few)
        k = len(co)
        ej, ew = np.tile((IX["Head"], 0, 0, 0), (len(e), 1)), np.tile((1.0, 0, 0, 0), (len(e), 1))
        both = [np.concatenate(v) for v in ((co, e), (tri, et + k), (n, en), (j, ej), (w, ew), (mask, np.tile((0, 0, 0, 1.0), (len(e), 1))))]
        turn = np.concatenate([way[:, :3], np.tile(EYE_OUT, (len(e), 1))])
        more = np.stack([np.concatenate([way[:, 3], np.zeros(len(e))]), np.concatenate([np.zeros(k), np.full(len(e), 2 / 127)])], axis=1)
        place = np.concatenate([uv, np.zeros((len(e), 2))]) if uv is not None else np.zeros((k + len(e), 2))
        c, t, nn, jj, ww, m, f, x, p = mirror(both[0], both[1], both[2], both[3], both[4], both[5], ("turn", turn), more, place)
        more = {"_N": (wide(nn, x[:, 1]), True), "_FLOW": (wide(f, x[:, 0]), True), "_MASK": (m, False)}
        if uv is not None:
            more["TEXCOORD_0"] = (p, "part")
        g.mesh(name, c, t, jj, ww, **more)

    show = lambda t, u: t[~(u[t] > 0.98).all(axis=1)]
    t = show(tri, under)
    seen, t2, uv = unwrap(co, t, parts(co, t, W))
    body("horse_near", co[seen], t2, n[seen], j[seen], w[seen], wide(way[seen], long[seen] / FUR_MAX), marks(dark, skin, mane, sky)[seen], uv, (20, 7))
    # Further off: what a point there is, its neighbours near by are.
    c2, t3 = meshes[1]
    k, kw = nearest(c2, co)
    mix = lambda v: np.einsum("ij,ijk->ik", kw, v[k])
    j2, w2 = four(mix(W))
    n2, m2 = facing(clay, c2, 0.005, 0.026), mix(marks(dark, skin, mane, sky, long / FUR_MAX, under))
    f2 = mix(way)
    f2 = unit(f2 - n2 * np.einsum("ij,ij->i", f2, n2)[:, None])
    body("horse_mid", c2, show(t3, m2[:, 5]), n2, j2, w2, wide(f2, m2[:, 4]), m2[:, :4], None, (10, 3))

    pc, pn, pt, puv, look, bone = K.tack(clay)
    pj, pw = held(bone, pc, pc, co, W)
    left = np.where(pc[:, :1] < 0, (-1.0, 1, 1), (1.0, 1, 1))
    psky = openness(clay, pc * left, pn * left)
    g.mesh("horse_tack", pc, pt, pj, pw, _N=(wide(pn, 0), True), _LOOK=(marks(look[:, 0] / 8, look[:, 1], look[:, 2], psky), False), TEXCOORD_0=(puv, "metres"))
    say("tack")
    one, two = horse_hair.hair(clay)
    m = np.array((-1.0, 1, 1))
    flip = lambda b: None if b is None else tuple((k[:-1] + "R" if k.endswith("L") else k, v) for k, v in b) if isinstance(b, tuple) else b[:-1] + "R" if b.endswith("L") else b
    c, nn, f, uv2, look, tr, root = one[:7]
    c3, n3, f3, uv3, l3, tr3, r3 = two[:7]
    k = len(c)
    c, nn = np.concatenate([c, c3, c3 * m]), np.concatenate([nn, n3, n3 * m])
    f, uv2, look = np.concatenate([f, f3, f3 * (-1, 1, 1, 1)]), np.concatenate([uv2, uv3, uv3]), np.concatenate([look, l3, l3])
    tr, root = np.concatenate([tr, tr3 + k, tr3[:, ::-1] + k + len(c3)]), np.concatenate([root, r3, r3 * m])
    hj, hw = held(one[7] + two[7] + [flip(b) for b in two[7]], c, root, co, W)
    g.mesh("horse_hair", c, tr, hj, hw, _N=(wide(nn, 0), True), _WAY=(f, True), _LOOK=(marks(look[:, 0] / 8, look[:, 1], look[:, 2], look[:, 3]), False), TEXCOORD_0=(uv2, "part"))
    g.save(os.path.join(ROOT, "web", "public", "models", "horse_fine.glb"))

    normal, rest = picture(clay, SIZE, t2, uv, co[seen], n[seen], way[seen])
    png(os.path.join(WORK, "normal.png"), normal * 0.5 + 0.5)
    png(os.path.join(WORK, "coat.png"), np.concatenate([np.repeat(rest[..., :1], 3, axis=2), rest[..., 1:]], axis=2))
    say("pictures in", WORK)


if __name__ == "__main__":
    main()
