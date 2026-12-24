"""Build the dogs the villagers walk: two generic ones on one skeleton, sculpted, with a coat of fur up close.

Run (Blender 5, no window):
  blender -b -P tools/village_dogs.py -- [preview_dir]

Nobody's dog in particular. Each is one smooth body, worked out as a field of distances (round limbs and lumps melted
into each other, as a sculptor adds clay) and turned into a mesh: a smooth-haired one with hanging ears and a
long-haired one with pricked ears, a ruff and a bushy tail. 0.55 m at the shoulder; the game scales them.

web/public/models/dogs.glb, for every device: node vil_dog with the skeleton (bones dog_<Bone>), the mesh
vil_dog_body in the villagers' own colour slots (tools/villagers.py: u = slot + 16 * group + 0.5, v = the shade; the
ears are groups 6 and 7) and the clips dog_Walk, dog_Idle, dog_Idle2, dog_Sit and dog_Sit2. It stands in for the dog in
villagers.glb (world/villagers.ts).
web/public/models/dog_coats.glb, for Medium and up (world/dogCoat.ts): dog_smooth and dog_long, each near and _mid.
Its points carry, besides place, bones and weights: _N (normal, and which part: 0 fur, 1 nose, 2 eye, 3 collar, 4 claw),
_FLOW (which way the hair lies, and its length over FUR_MAX) and _MASK (the white of a collie, the saddle of a shepherd,
how dark, how open to the sky).

The walk is a dog's own: the paws land one by one, hind left, front left, hind right, front right, each on the ground for
60 % of a stride, moving back at exactly the walking speed; the legs are worked out from the paws (two bones and a
prescribed cannon). Axes as in the GLB: x its left, y up, z ahead.
"""
import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
import openvdb as vdb

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = argv[0] if argv else ""
MODELS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "public", "models")
FUR_MAX = 0.06  # m: a hair's length for _FLOW.w = 1
V3 = lambda *a: np.array(a, dtype=np.float64)

# ======== The skeleton: a joint a bone, in the standing pose. L is +x.
JOINTS = {
    "Root": (None, V3(0, 0, 0)), "Hips": ("Root", V3(0, 0.485, -0.19)), "Spine": ("Hips", V3(0, 0.49, 0.02)),
    "Neck": ("Spine", V3(0, 0.535, 0.24)), "Head": ("Neck", V3(0, 0.665, 0.362)),
    "Tail1": ("Hips", V3(0, 0.495, -0.285)), "Tail2": ("Tail1", V3(0, 0.425, -0.39)), "Tail3": ("Tail2", V3(0, 0.375, -0.49)),
}
SIDES = (("L", 1), ("R", -1))
for s, g in SIDES:
    JOINTS.update({
        f"Ear{s}": ("Head", V3(g * 0.052, 0.735, 0.395)),
        f"FUp{s}": ("Spine", V3(g * 0.066, 0.44, 0.215)), f"FLow{s}": (f"FUp{s}", V3(g * 0.078, 0.30, 0.165)),
        f"FMeta{s}": (f"FLow{s}", V3(g * 0.074, 0.115, 0.19)), f"FToe{s}": (f"FMeta{s}", V3(g * 0.073, 0.035, 0.203)),
        f"HUp{s}": ("Hips", V3(g * 0.06, 0.455, -0.205)), f"HLow{s}": (f"HUp{s}", V3(g * 0.082, 0.315, -0.135)),
        f"HMeta{s}": (f"HLow{s}", V3(g * 0.072, 0.165, -0.295)), f"HToe{s}": (f"HMeta{s}", V3(g * 0.07, 0.035, -0.272)),
    })
BONES = list(JOINTS)
REST = {b: JOINTS[b][1] for b in BONES}
PARENT = {b: JOINTS[b][0] for b in BONES}
# Where each bone ends, and how far it pulls on the skin (m).
ENDS = {"Root": (V3(0, 0.1, 0), 0.001), "Hips": (REST["Spine"], 0.13), "Spine": (REST["Neck"], 0.14), "Neck": (REST["Head"], 0.085),
        "Head": (V3(0, 0.68, 0.6), 0.085), "Tail1": (REST["Tail2"], 0.035), "Tail2": (REST["Tail3"], 0.03), "Tail3": (V3(0, 0.365, -0.6), 0.03)}
for s, g in SIDES:
    ENDS.update({f"Ear{s}": (V3(g * 0.085, 0.66, 0.41), 0.02), f"FUp{s}": (REST[f"FLow{s}"], 0.06), f"FLow{s}": (REST[f"FMeta{s}"], 0.04),
                 f"FMeta{s}": (REST[f"FToe{s}"], 0.03), f"FToe{s}": (V3(g * 0.073, 0.02, 0.255), 0.03), f"HUp{s}": (REST[f"HLow{s}"], 0.075),
                 f"HLow{s}": (REST[f"HMeta{s}"], 0.045), f"HMeta{s}": (REST[f"HToe{s}"], 0.03), f"HToe{s}": (V3(g * 0.07, 0.02, -0.22), 0.03)})

# ======== The clay. Everything is worked out for x >= 0 and mirrored.
VOX = 0.0035
LO = V3(0, -0.012, -0.74)
SHAPE = (56, 256, 404)
LEG_TOP, TAIL_FROM = 0.56, -0.27  # above this a leg doesn't pull on the back; behind this the tail does


def grid():
    ax = [LO[i] + VOX * np.arange(SHAPE[i]) for i in range(3)]
    return np.stack(np.meshgrid(*ax, indexing="ij"), axis=-1).astype(np.float32)


def cone(p, a, b, ra, rb, sx=1.0):
    """A limb from a to b, ra thick at a and rb at b, `sx` times as wide sideways."""
    k = np.array([1 / sx, 1, 1], dtype=np.float32)
    a, b, p = np.asarray(a) * k, np.asarray(b) * k, p * k
    ba = (b - a).astype(np.float32)
    pa = p - a.astype(np.float32)
    t = np.clip((pa @ ba) / float(ba @ ba), 0, 1)
    return (np.linalg.norm(pa - t[..., None] * ba, axis=-1) - (ra + (rb - ra) * t)) * min(1.0, sx)


def ell(p, c, r, R=None):
    q = p - np.asarray(c, dtype=np.float32)
    if R is not None:
        q = q @ R.astype(np.float32)
    r = np.asarray(r, dtype=np.float32)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def rot(axis, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    x, y, z = np.asarray(axis, dtype=np.float64) / np.linalg.norm(axis)
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
                     [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                     [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])


def join(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def carve(a, b, k):
    return -join(-a, b, k)


HEAD_K, HEAD_AT, HEAD_BACK = 1.09, V3(0, 0.69, 0.40), V3(0, -0.012, -0.018)


def unhead(p):
    """From the dog's space to the head's own, in which its parts are given."""
    return ((p - (HEAD_AT + HEAD_BACK)) / HEAD_K + HEAD_AT).astype(np.asarray(p).dtype)


def onhead(p):
    return (np.asarray(p, dtype=float) - HEAD_AT) * HEAD_K + HEAD_AT + HEAD_BACK


def body(p, long):
    """The dog without its eyes and nose; `long`: the long-haired one."""
    w = 1.08 if long else 1.0
    # The trunk: ribs, a deep chest, the loin tucked up, the croup and the withers.
    d = cone(p, (0, 0.462, 0.20), (0, 0.47, 0.0), 0.118 * w, 0.115 * w, 0.93)
    d = join(d, cone(p, (0, 0.395, 0.205), (0, 0.420, 0.02), 0.088, 0.080, 0.95), 0.06)
    d = join(d, cone(p, (0, 0.480, 0.0), (0, 0.492, -0.19), 0.103 * w, 0.096 * w, 0.93), 0.06)
    d = join(d, ell(p, (0, 0.485, -0.235), (0.088, 0.084, 0.085)), 0.06)
    d = join(d, ell(p, (0, 0.43, 0.285), (0.078, 0.085, 0.052)), 0.06)  # the breast ahead of the shoulders
    d = join(d, ell(p, (0, 0.555, 0.155), (0.04, 0.035, 0.09)), 0.06)
    # The neck, thicker at the shoulders; a ruff on the long-haired one.
    d = join(d, cone(p, (0, 0.50, 0.20), (0, 0.655, 0.352), 0.106 * w, 0.072, 0.92), 0.07)
    if long:
        d = join(d, cone(p, (0, 0.47, 0.29), (0, 0.585, 0.350), 0.082, 0.068, 0.98), 0.06)
    # The head: skull, brows, cheeks, the stop, the muzzle with its lips, the lower jaw.
    m = 0.92 if long else 1.0  # a finer muzzle
    body_p, p = p, unhead(p)
    h = ell(p, (0, 0.706, 0.405), (0.063, 0.055, 0.070))
    h = join(h, ell(p, (0.024, 0.731, 0.448), (0.027, 0.016, 0.026)), 0.03)
    h = join(h, ell(p, (0.037, 0.688, 0.430), (0.031, 0.036, 0.042)), 0.03)
    z1 = 0.588 if long else 0.576
    h = join(h, cone(p, (0, 0.694, 0.462), (0, 0.683, z1), 0.036 * m, 0.0265 * m, 0.98), 0.032)
    h = join(h, cone(p, (0.013, 0.678, 0.49), (0.011, 0.671, z1 - 0.004), 0.026 * m, 0.0195 * m), 0.018)  # the lips
    h = join(h, cone(p, (0, 0.664, 0.44), (0, 0.654, z1 - 0.026), 0.028 * m, 0.0165 * m, 1.05), 0.014)
    # The mouth: a line along the lips' lower edge, up a little at its corner.
    for a, b in (((0.0, 0.659, z1 + 0.024), (0.020 * m, 0.6585, z1 - 0.002)), ((0.020 * m, 0.6585, z1 - 0.002), (0.034 * m, 0.657, 0.53)), ((0.034 * m, 0.657, 0.53), (0.044 * m, 0.667, 0.482))):
        h = carve(h, cone(p, a, b, 0.0032, 0.0032), 0.005)
    h = carve(h, ell(p, (0.0355, 0.7170, 0.4760), (0.0125, 0.0108, 0.0115)), 0.007)  # the eye's socket
    p = body_p
    d = join(d, h * HEAD_K, 0.035)
    # The front leg: shoulder, upper arm, the elbow's point, forearm, wrist, pastern.
    d = join(d, ell(p, (0.074, 0.445, 0.205), (0.034, 0.098, 0.062), rot((1, 0, 0), 24)), 0.035)
    d = join(d, cone(p, (0.074, 0.40, 0.235), REST["FLowL"], 0.050, 0.037), 0.04)
    d = join(d, ell(p, (0.078, 0.308, 0.142), (0.016, 0.022, 0.018)), 0.02)
    leg = cone(p, REST["FLowL"], REST["FMetaL"], 0.036, 0.0225)
    leg = join(leg, ell(p, REST["FMetaL"], (0.024, 0.026, 0.024)), 0.02)
    leg = join(leg, cone(p, REST["FMetaL"], (0.073, 0.04, 0.208), 0.0215, 0.0235), 0.015)
    leg = join(leg, paw(p, 0.073, 0.226), 0.014)
    d = join(d, leg, 0.03)
    # The hind leg: a broad flat thigh, the knee, the second thigh, the hock's point, the pastern.
    d = join(d, ell(p, (0.062, 0.410, -0.185), (0.048, 0.125, 0.100), rot((1, 0, 0), -20)), 0.06)
    d = join(d, ell(p, (0.074, 0.330, -0.155), (0.034, 0.050, 0.050)), 0.05)
    leg = cone(p, (0.077, 0.320, -0.170), (0.072, 0.185, -0.285), 0.047, 0.0205, 0.88)
    leg = join(leg, ell(p, (0.072, 0.180, -0.309), (0.0145, 0.026, 0.016)), 0.018)
    leg = join(leg, cone(p, (0.072, 0.17, -0.293), (0.07, 0.04, -0.268), 0.0215, 0.022), 0.015)
    leg = join(leg, paw(p, 0.07, -0.247), 0.014)
    d = join(d, leg, 0.03)
    # The tail: tapering, or a plume.
    t = [REST["Tail1"] + V3(0, 0.005, 0.02), REST["Tail2"], REST["Tail3"], V3(0, 0.365, -0.595)]
    r = [0.036, 0.034, 0.034, 0.016] if long else [0.032, 0.024, 0.017, 0.008]
    for i in range(3):
        d = join(d, cone(p, t[i], t[i + 1], r[i], r[i + 1]), 0.012 if i else 0.04)
    return d


TOES = ((-0.0240, 0.012), (-0.0084, 0.025), (0.0084, 0.025), (0.0240, 0.012))


def paw(p, x, z):
    """A paw round (x, z): the pad's lump and four toes, the inner two ahead."""
    d = ell(p, (x, 0.023, z - 0.004), (0.029, 0.023, 0.033))
    for dx, dz in TOES:
        d = join(d, ell(p, (x + dx, 0.0170, z + dz), (0.0098, 0.0170, 0.021)), 0.005)
    return np.maximum(d, -(p[..., 1] - 0.001))  # flat underneath


def ear(p, long):
    p = unhead(p)
    if long:
        # Pricked: a leaning cone, hollow in front.
        a, b = V3(0.041, 0.738, 0.385), V3(0.062, 0.806, 0.390)
        d = cone(p, a, b, 0.030, 0.007)
        return HEAD_K * carve(d, cone(p, a + V3(0.006, 0.016, 0.021), b + V3(0.001, -0.010, 0.014), 0.021, 0.004), 0.006)
    # Hanging: a flap folded over at its root, its tip beside the cheek.
    d = ell(p, (0.071, 0.700, 0.402), (0.0085, 0.052, 0.034), rot((0, 0, 1), 13) @ rot((1, 0, 0), -10))
    return HEAD_K * join(d, cone(p, (0.045, 0.744, 0.386), (0.061, 0.738, 0.402), 0.011, 0.012), 0.022)


# ======== From clay to a mesh.
def surface(d, tris, iso=0.0):
    """The surface of a half field, mirrored, with at most `tris` triangles; its normals come from the field."""
    full = np.concatenate([d[:0:-1], d], axis=0).astype(np.float32)
    g = vdb.FloatGrid(1.0)
    g.copyFromArray(np.clip(full, -0.02, 0.02))
    pts, t3, t4 = g.convertToPolygons(isovalue=iso, adaptivity=0.0)
    pts = pts * VOX + V3(-(SHAPE[0] - 1) * VOX, LO[1], LO[2])
    me = bpy.data.meshes.new("clay")
    faces = [tuple(int(i) for i in f) for f in t4] + [tuple(int(i) for i in f) for f in t3]
    me.from_pydata([tuple(map(float, q)) for q in pts], [], faces)
    ob = bpy.data.objects.new("clay", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    if tris:
        m = ob.modifiers.new("less", "DECIMATE")
        m.ratio = min(1.0, tris / max(1, sum(len(f) - 2 for f in faces)))
        m.use_symmetry = True
        m.symmetry_axis = "X"
    dg = bpy.context.evaluated_depsgraph_get()
    done = ob.evaluated_get(dg).to_mesh()
    bm = bmesh.new()
    bm.from_mesh(done)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.verts.index_update()
    co = np.array([v.co[:] for v in bm.verts])
    tri = np.array([[v.index for v in f.verts] for f in bm.faces])
    bm.free()
    bpy.data.objects.remove(ob)
    n = slope(d, co)
    # Faces outward, by the field.
    fn = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]])
    flip = np.einsum("ij,ij->i", fn, n[tri].sum(axis=1)) < 0
    tri[flip] = tri[flip][:, ::-1]
    return co, tri, n


def sample(d, co):
    q = (np.stack([np.abs(co[:, 0]), co[:, 1], co[:, 2]], axis=1) - LO) / VOX
    q = np.clip(q, 0, np.array(SHAPE) - 1.001)
    i = q.astype(int)
    f = q - i
    out = np.zeros(len(co))
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                out += d[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c] * np.prod(np.where([a, b, c], f, 1 - f), axis=1)
    return out


def slope(d, co, e=0.004):
    n = np.stack([sample(d, co + np.eye(3)[k] * e) - sample(d, co - np.eye(3)[k] * e) for k in range(3)], axis=1)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def openness(d, co, n):
    """How much sky a point sees past its own body (1: all), from the room the field has along the normal; the ground dims what is low."""
    a = np.zeros(len(co))
    for h, w in ((0.015, 0.4), (0.04, 0.35), (0.09, 0.25)):
        a += w * np.clip(sample(d, co + n * h) / h, 0, 1)
    down = np.clip(-n[:, 1], 0, 1)
    return np.clip(a, 0, 1) * (1 - 0.45 * down)


def seg(p, a, b):
    ab = b - a
    t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * ab, axis=1)


def weights(co, only=None):
    """Each point's four bones: by its distance to each over that bone's reach, a leg's only on its own side and end."""
    pull = np.zeros((len(co), len(BONES)))
    for i, b in enumerate(BONES):
        if b == "Root" or (only and b not in only) or (not only and b.startswith("Ear")):
            continue
        end, r = ENDS[b]
        w = np.maximum(seg(co, REST[b], end) / r, 0.05) ** (-2.5 if b.startswith("Tail") else -5.0)
        if b[-1] in "LR" and not b.startswith("Ear"):
            g = 1 if b[-1] == "L" else -1
            w = w * np.clip((co[:, 0] * g + 0.004) / 0.03, 0, 1)
            w = w * np.clip(((co[:, 2] - 0.04) if b[0] == "F" else (-0.03 - co[:, 2])) / 0.05, 0, 1)
            if "Up" in b:
                w = w * np.clip((LEG_TOP - co[:, 1]) / 0.1, 0, 1)
        if b.startswith("Tail"):
            w = w * np.clip((TAIL_FROM - co[:, 2]) / 0.05, 0, 1)
        pull[:, i] = w
    order = np.argsort(-pull, axis=1)[:, :4]
    w = np.take_along_axis(pull, order, axis=1)
    w = w / np.maximum(w.sum(axis=1, keepdims=True), 1e-12)
    w[w < 0.02] = 0
    w /= w.sum(axis=1, keepdims=True)
    return order, w


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)  # a > b: falling
    return t * t * (3 - 2 * t)


def coat(co, n, long):
    """Per point: which way the hair lies, how long it is, the collie's white, the shepherd's saddle, how dark."""
    x, y, z = np.abs(co[:, 0]), co[:, 1], co[:, 2]
    hx, hy, hz = unhead(np.stack([x, y, z], axis=1)).T
    head = step(0.40, 0.44, hz) * step(0.6, 0.64, hy)
    face = step(0.44, 0.49, hz) * step(0.6, 0.64, hy)
    leg = 1 - step(0.27, 0.37, y)
    low = 1 - step(0.10, 0.19, y)
    tail = step(-0.30, -0.36, z)
    neck = np.clip(1 - np.abs(z - 0.3) / 0.12, 0, 1) * step(0.42, 0.5, y) * (1 - head)
    under = np.clip(-n[:, 1], 0, 1) * step(0.28, 0.34, y) * (1 - head)
    # The hair lies back along the body, down the legs, and falls a little.
    f = np.stack([np.zeros_like(x), -0.35 - 0.9 * leg, -1.0 + 0.85 * leg], axis=1)
    f[:, 1] += 0.5 * neck - 0.8 * neck * step(0.33, 0.37, z)
    f[:, 1] -= 0.6 * tail
    f = f - n * np.einsum("ij,ij->i", f, n)[:, None]
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
    if long:
        breech = np.clip(1 - np.abs(z + 0.27) / 0.07, 0, 1) * step(0.2, 0.3, y) * (1 - step(0.46, 0.5, y))
        feather = np.clip(1 - np.abs(z - 0.13) / 0.05, 0, 1) * step(0.12, 0.2, y) * (1 - step(0.34, 0.4, y))
        L = 0.026 + 0.022 * neck + 0.012 * under + 0.016 * breech + 0.010 * feather + 0.026 * tail
        L = L * (1 - 0.75 * leg * (1 - 0.6 * np.maximum(breech, feather)))
        L = np.where(head > 0, L * (1 - head) + head * 0.008, L)
    else:
        L = 0.0095 + 0.004 * neck + 0.003 * tail + 0.002 * under
        L = L * (1 - 0.4 * leg)
        L = L * (1 - head) + head * 0.0045
    L = L * (1 - 0.65 * face) * (1 - 0.6 * low)
    # The collar presses the coat flat under it, and just above, where the hair would lie over it.
    ax = np.array(COLLAR["axis"]) / np.linalg.norm(COLLAR["axis"])
    off = (co - np.array(COLLAR["c"])) @ ax
    pressed = step(-0.024, -0.012, off) * (1 - step(0.016, 0.050, off)) * step(0.20, 0.23, z) * step(0.45, 0.49, y)
    L = L * (1 - 0.88 * pressed) + 0.0006
    # The white of a collie: blaze, muzzle, collar and breast, the feet, the tail's tip.
    white = np.maximum.reduce([
        face * (1 - step(0.010, 0.020, hx - 0.02 * step(0.50, 0.53, hz))), step(0.50, 0.53, hz) * step(0.6, 0.64, hy),
        step(0.24, 0.30, z) * (1 - step(0.60, 0.63, y)) * step(0.30, 0.36, y), 1 - step(0.17, 0.22, y), step(-0.52, -0.56, z), 0.9 * under,
        step(0.28, 0.30, z) * (1 - step(0.345, 0.365, z)) * (1 - head)])
    # A shepherd's: a dark back and sides, dark on the muzzle and the ears, tan legs and breast.
    saddle = np.maximum.reduce([step(0.43, 0.50, y + 0.25 * np.clip(-z - 0.1, 0, 0.2)) * (1 - step(0.20, 0.30, z)) * (1 - 0.7 * leg), step(0.50, 0.54, hz) * head,
                                step(0.545, 0.60, y) * (1 - step(0.30, 0.38, z)), 0.8 * tail * step(0.40, 0.44, y)])
    return f, L, np.clip(white, 0, 1), np.clip(saddle, 0, 1), np.zeros_like(x)


# ======== The small parts: balls and a ring, each with its own bone.
def ball(c, r, nu=10, nv=7):
    pts, tri = [], []
    for j in range(nv + 1):
        a = math.pi * j / nv
        for i in range(nu):
            b = 2 * math.pi * i / nu
            pts.append((math.sin(a) * math.cos(b), math.cos(a), math.sin(a) * math.sin(b)))
    for j in range(nv):
        for i in range(nu):
            a, b, c2, d2 = j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i
            if j:
                tri.append((a, b, c2))
            if j < nv - 1:
                tri.append((a, c2, d2))
    p = np.array(pts)
    n = p / np.asarray(r)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    return p * np.asarray(r) + np.asarray(c), np.array(tri), n


def ring(c, axis, reach, w, t, n=22):
    """A flat strap round `axis`: `reach` its radius in a direction at a height, w wide, t thick."""
    ax = np.asarray(axis, dtype=float) / np.linalg.norm(axis)
    X = V3(1, 0, 0)
    Z = np.cross(X, ax)
    pts, nor, tri = [], [], []
    prof = [(-w / 2, 0, (-1, 0.3)), (-w / 2, t, (-0.4, 1)), (w / 2, t, (0.4, 1)), (w / 2, 0, (1, 0.3))]
    for i in range(n):
        a = 2 * math.pi * i / n
        u = X * math.cos(a) + Z * math.sin(a)
        for h, r, m in prof:
            o = u * reach(u, h)
            pts.append(np.asarray(c) + o + ax * h + u * r)
            nor.append(ax * m[0] + u * m[1])
    k = len(prof)
    for i in range(n):
        for j in range(k - 1):
            a, b, c2, d2 = i * k + j, i * k + j + 1, ((i + 1) % n) * k + j + 1, ((i + 1) % n) * k + j
            tri += [(a, b, c2), (a, c2, d2)]
    pts, nor, tri = np.array(pts), np.array(nor), np.array(tri)
    nor /= np.linalg.norm(nor, axis=1, keepdims=True)
    fn = np.cross(pts[tri[:, 1]] - pts[tri[:, 0]], pts[tri[:, 2]] - pts[tri[:, 0]])
    flip = np.einsum("ij,ij->i", fn, nor[tri].sum(axis=1)) < 0
    tri[flip] = tri[flip][:, ::-1]
    return pts, tri, nor


def rigid(count, bone):
    j = np.zeros((count, 4), dtype=int)
    j[:, 0] = BONES.index(bone)
    w = np.zeros((count, 4))
    w[:, 0] = 1
    return j, w


COLLAR = dict(c=(0, 0.606, 0.300), axis=(0, 0.60, 0.72))


def small_parts(long, d, few=False):
    """[(points, triangles, normals, joints, weights, part)]: the nose, the eyes, the claws, the collar."""
    out = []
    z1 = 0.588 if long else 0.576
    m = 0.92 if long else 1.0

    def add(shape, bone, part):
        out.append((*shape, *rigid(len(shape[0]), bone), part))

    add(ball(onhead((0, 0.6955, z1 + 0.0205)), np.array((0.0165 * m, 0.0120 * m, 0.0125)) * HEAD_K, 8 if few else 14, 5 if few else 9), "Head", 1)
    for s, g in SIDES:
        add(ball(onhead((g * 0.0335, 0.7170, 0.4705)), np.array((0.0112, 0.0112, 0.0112)) * HEAD_K, 6 if few else 14, 4 if few else 9), "Head", 2)
        if few:
            continue
        for bone, x, z in ((f"FToe{s}", 0.073, 0.226), (f"HToe{s}", 0.07, -0.247)):
            for dx, dz in TOES:
                add(ball((g * (x + dx), 0.011, z + dz + 0.0205), (0.0028, 0.0038, 0.0075), 5, 4), bone, 4)
    # The collar fits the neck: the field says how thick it is there, all the way round.
    c, ax = np.array(COLLAR["c"]), np.array(COLLAR["axis"]) / np.linalg.norm(COLLAR["axis"])
    fur = 0.010 if long else 0.003
    shape = ring(c, ax, lambda u, h: next(r for r in np.arange(0.02, 0.2, 0.001) if sample(d, (c + ax * h + u * r)[None])[0] > 0) + fur, 0.022, 0.003, 14 if few else 28)
    j, w = weights(shape[0], ("Neck", "Spine"))
    out.append((*shape, j, w, 3))
    return out


# ======== The poses.
def Rx(deg):
    return rot((1, 0, 0), deg)


def ang(v):
    """A direction in the y-z plane as degrees about x (0: up, 90: ahead)."""
    return math.degrees(math.atan2(v[2], v[1]))


class Pose:
    def __init__(self):
        self.R, self.P = {}, {}

    def fk(self, b, r=np.eye(3), off=V3(0, 0, 0)):
        p = PARENT[b]
        if p is None:
            self.R[b], self.P[b] = r, REST[b] + off
            return
        self.R[b] = self.R[p] @ r
        self.P[b] = self.P[p] + self.R[p] @ (REST[b] - REST[p]) + off

    def place(self, b, R):
        """A bone turned to R in the world, hanging from where its parent has it."""
        p = PARENT[b]
        self.R[b] = R
        self.P[b] = self.P[p] + self.R[p] @ (REST[b] - REST[p])

    def leg(self, e, s, paw_y, paw_z, meta, toe):
        """The leg `e` (F or H) of side `s`: its toe joint at (paw_y, paw_z), the cannon leaning `meta` degrees ahead of
        upright, the toes pitched down by `toe`."""
        up, low, met, toes = (f"{e}{b}{s}" for b in ("Up", "Low", "Meta", "Toe"))
        par = PARENT[up]
        hip = self.P[par] + self.R[par] @ (REST[up] - REST[par])
        L1, L2, L3 = (np.linalg.norm((REST[b] - REST[a])[1:]) for a, b in ((up, low), (low, met), (met, toes)))
        a = math.radians(meta)
        ank = np.array([paw_y + math.cos(a) * L3, paw_z + math.sin(a) * L3])
        v = ank - hip[1:]
        D = min(np.linalg.norm(v), (L1 + L2) * 0.997)
        base = math.atan2(v[1], v[0])
        bend = math.acos(np.clip((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1))
        # The elbow points back, the knee ahead (the angle runs from up over ahead; hanging down it is about 180).
        t1 = base + (bend if e == "F" else -bend)
        knee = hip[1:] + L1 * np.array([math.cos(t1), math.sin(t1)])
        t2 = math.atan2(ank[1] - knee[1], ank[0] - knee[0])
        rest = lambda a, b: math.radians(ang(REST[b] - REST[a]))
        self.place(up, Rx(math.degrees(t1 - rest(up, low))))
        self.place(low, Rx(math.degrees(t2 - rest(low, met))))
        end = knee + (ank - knee) / max(1e-9, np.linalg.norm(ank - knee)) * L2
        t3 = math.atan2(paw_z - end[1], paw_y - end[0])
        self.place(met, Rx(math.degrees(t3 - rest(met, toes))))
        self.place(toes, Rx(toe))


def loop(keys, ph):
    """A smooth loop through (phase, value) keys."""
    n = len(keys)
    ph %= 1
    for i in range(n):
        a, b = keys[i], keys[(i + 1) % n]
        pa, pb = a[0], b[0] + (1 if i == n - 1 else 0)
        q = ph if ph >= keys[0][0] else ph + 1
        if pa <= q <= pb:
            z, y = keys[i - 1], keys[(i + 2) % n]
            pz, py = z[0] - (1 if i == 0 else 0), y[0] + (1 if i + 2 >= n else 0)
            ma, mb = (b[1] - z[1]) / (pb - pz), (y[1] - a[1]) / (py - pa)
            h = pb - pa
            t = (q - pa) / h
            return (2 * t ** 3 - 3 * t ** 2 + 1) * a[1] + (t ** 3 - 2 * t ** 2 + t) * h * ma + (-2 * t ** 3 + 3 * t ** 2) * b[1] + (t ** 3 - t ** 2) * h * mb
    return keys[0][1]


STANCE = 0.6
WALK_T, WALK_V = 0.66, 1.3
META = {"F": [(0.0, -20), (0.3, 0), (0.55, 24), (0.66, 62), (0.78, 58), (0.92, -8)], "H": [(0.0, -30), (0.3, -6), (0.55, 28), (0.66, 48), (0.8, 18), (0.93, -26)]}
TOE = {"F": [(0.0, 0), (0.1, 0), (0.45, 0), (0.6, 38), (0.7, 70), (0.85, 25), (0.96, -6)], "H": [(0.0, 0), (0.1, 0), (0.45, 0), (0.6, 42), (0.7, 60), (0.85, 15), (0.96, -6)]}
s2 = lambda x: math.sin(2 * math.pi * x)
c2 = lambda x: math.cos(2 * math.pi * x)


def swing_leg(p, e, s, ph):
    D = WALK_T * WALK_V
    toe = REST[f"{e}Toe{s}"]
    mid = toe[2] + (0.015 if e == "F" else 0.0)
    half = D * STANCE / 2
    lift = 0.075 if e == "F" else 0.06
    if ph < STANCE:
        z, y = mid + half - D * ph, toe[1]
    else:
        u = (ph - STANCE) / (1 - STANCE)
        # Leaves and lands at the ground's own speed, seen from the dog.
        m = -D * (1 - STANCE)
        z = (2 * u ** 3 - 3 * u ** 2 + 1) * (mid - half) + (u ** 3 - 2 * u ** 2 + u) * m + (-2 * u ** 3 + 3 * u ** 2) * (mid + half) + (u ** 3 - u ** 2) * m
        y = toe[1] + lift * math.sin(math.pi * u) ** 1.3
    pitch = loop(TOE[e], ph)
    p.leg(e, s, y + 0.046 * math.sin(math.radians(max(0, pitch))) * (1 if ph < STANCE else 1 - 0.6 * float(step(0, 0.5, np.array(u)))), z, loop(META[e], ph), pitch)  # up on its toes as it leaves


def ears(p, bounce, turn=0.0):
    for s, g in SIDES:
        p.fk(f"Ear{s}", rot((0, 0, 1), g * bounce) @ Rx(turn))


def tail(p, up, wag, curl=6.0, late=0.0):
    p.fk("Tail1", Rx(up) @ rot((0, 1, 0), wag))
    p.fk("Tail2", Rx(curl) @ rot((0, 1, 0), wag * (0.9 - late)))
    p.fk("Tail3", Rx(curl * 1.5) @ rot((0, 1, 0), wag * (0.8 - 2 * late)))


def walk(t):
    ph = t / WALK_T
    p = Pose()
    p.fk("Root")
    # Down as a pair of legs takes the weight, twice a stride; the back swings from side to side with the hind legs.
    p.fk("Hips", rot((0, 1, 0), 4.5 * s2(ph + 0.05)) @ rot((0, 0, 1), 2.5 * s2(ph + 0.12)), V3(0.006 * s2(ph + 0.1), -0.012 + 0.007 * c2(2 * ph + 0.1), 0))
    p.fk("Spine", rot((0, 1, 0), -7.5 * s2(ph + 0.05)) @ Rx(1.2 * s2(2 * ph)) @ rot((0, 0, 1), -4 * s2(ph + 0.12)))
    p.fk("Neck", Rx(9 + 3.5 * s2(2 * ph + 0.35)) @ rot((0, 1, 0), 3 * s2(ph + 0.05)))
    p.fk("Head", Rx(-7 - 2.5 * s2(2 * ph + 0.3)) @ rot((0, 1, 0), 2 * s2(ph + 0.05)))
    ears(p, 7 * s2(2 * ph + 0.1), 4 * s2(2 * ph))
    tail(p, 16 + 3 * s2(2 * ph), 15 * s2(ph + 0.2), 9, 0.35)
    for e, s, at in (("H", "L", 0.0), ("F", "L", 0.22), ("H", "R", 0.5), ("F", "R", 0.72)):
        swing_leg(p, e, s, (ph - at) % 1)
    return p


def stand(p):
    for s, _ in SIDES:
        for e in ("F", "H"):
            toe, met = REST[f"{e}Toe{s}"], REST[f"{e}Meta{s}"]
            p.leg(e, s, toe[1], toe[2], ang(met - toe), 0)


def idle(t):
    u = t / 5
    p = Pose()
    p.fk("Root")
    breath = 0.0025 * s2(u * 8)
    p.fk("Hips", rot((0, 0, 1), 1.2 * s2(u)), V3(0.006 * s2(u), -0.004 + breath, 0))
    p.fk("Spine", rot((0, 0, 1), -1.0 * s2(u)) @ Rx(-0.5 * s2(u * 8)))
    look = 26 * s2(u) + 9 * s2(2 * u + 0.2)
    p.fk("Neck", rot((0, 1, 0), 0.45 * look) @ Rx(-4 + 3 * s2(2 * u)))
    p.fk("Head", rot((0, 1, 0), 0.55 * look) @ Rx(3 * s2(2 * u + 0.4)) @ rot((0, 0, 1), 7 * s2(u + 0.6)))
    ears(p, 2 * s2(3 * u), 3 * s2(2 * u + 0.1))
    tail(p, 14, 24 * s2(u * 12), 8, 0.3)
    stand(p)
    return p


def sniff(t):
    """Nose to the ground, a little to and fro, and up again."""
    u = t / 5
    k = float(step(0.06, 0.24, np.array(u)) * (1 - step(0.74, 0.93, np.array(u))))
    p = Pose()
    p.fk("Root")
    p.fk("Hips", Rx(3 * k), V3(0, -0.004 + 0.0025 * s2(u * 8), 0.004 * k))
    p.fk("Spine", Rx(9 * k))
    turn = k * (18 * s2(2 * u) + 6 * s2(5 * u))
    p.fk("Neck", rot((0, 1, 0), 0.5 * turn) @ Rx(74 * k + 1.2 * k * s2(u * 14)))
    p.fk("Head", rot((0, 1, 0), 0.4 * turn) @ Rx(-22 * k + 3 * k * s2(u * 14 + 0.2)))
    ears(p, -10 * k, -18 * k)
    tail(p, 8 + 12 * k, (10 + 12 * k) * s2(u * 9), 8, 0.3)
    stand(p)
    return p


def sit(t, second=False):
    u = t / 5
    p = Pose()
    p.fk("Root")
    breath = s2(u * (14 if second else 8))
    p.fk("Hips", Rx(-50), V3(0, -0.325, 0.035))
    p.fk("Spine", Rx(-6 - 0.7 * breath))
    look = 34 * s2(u) if second else 16 * s2(u) + 8 * s2(3 * u)
    p.fk("Neck", rot((0, 1, 0), 0.4 * look) @ Rx(30 + 0.6 * breath))
    p.fk("Head", rot((0, 1, 0), 0.6 * look) @ Rx(18 + (0.9 if second else 0.3) * breath + 5 * s2(u + 0.3)) @ rot((0, 0, 1), 10 * s2(2 * u + 0.1) if second else 4 * s2(u + 0.5)))
    ears(p, 3 * s2(2 * u), 2 * breath)
    tail(p, 74, 20 * s2(u * (10 if second else 4)), 5, 0.2)
    for s, _ in SIDES:
        toe = REST[f"FToe{s}"]
        top = p.P["Spine"] + p.R["Spine"] @ (REST[f"FUp{s}"] - REST["Spine"])
        p.leg("F", s, toe[1], top[2] + 0.012, -3, 0)
        p.leg("H", s, REST[f"HToe{s}"][1], p.P["Hips"][2] + 0.150, -80, 0)
    return p


CLIPS = {"Walk": (WALK_T, walk, WALK_T * WALK_V), "Idle": (5, idle, 0), "Idle2": (5, sniff, 0), "Sit": (5, sit, 0), "Sit2": (5, lambda t: sit(t, True), 0)}


def quat(R):
    m = R
    t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1) * 2
        q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax(np.diag(m)))
        j, k = (i + 1) % 3, (i + 2) % 3
        s = math.sqrt(max(1e-12, m[i, i] - m[j, j] - m[k, k] + 1)) * 2
        q = [0, 0, 0, (m[k, j] - m[j, k]) / s]
        q[i], q[j], q[k] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s
    q = np.array(q)
    return q / np.linalg.norm(q)


def skin(co, j, w, p):
    out = np.zeros_like(co)
    for i, b in enumerate(BONES):
        for c in range(4):
            k = np.nonzero((j[:, c] == i) & (w[:, c] > 0))[0]
            if len(k):
                out[k] += w[k, c][:, None] * ((co[k] - REST[b]) @ p.R[b].T + p.P[b])
    return out


# ======== The files.
class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.j = {"asset": {"version": "2.0", "generator": "tools/village_dogs.py"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "accessors": [], "bufferViews": []}

    def acc(self, a, ctype, kind, norm=False, target=None, lim=False):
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
            o["min"], o["max"] = np.atleast_1d(a.min(axis=0)).tolist(), np.atleast_1d(a.max(axis=0)).tolist()
        self.j["accessors"].append(o)
        return len(self.j["accessors"]) - 1

    def save(self, name):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j["buffers"] = [{"byteLength": len(self.bin)}]
        js = json.dumps(self.j, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        path = os.path.join(MODELS, name)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin))
        print(f"{name}: {os.path.getsize(path) / 1024:.0f} KB")


def bytes4(v, w):
    return np.clip(np.round(np.concatenate([v, w[:, None]], axis=1) * 127), -127, 127)


def w8(w):
    q = np.round(w * 255).astype(int)
    q[np.arange(len(q)), np.argmax(q, axis=1)] += 255 - q.sum(axis=1)
    return q


def merge(parts):
    at, out = 0, []
    for p in parts:
        out.append(p[1] + at)
        at += len(p[0])
    return [np.concatenate([p[0] for p in parts]), np.concatenate(out)] + [np.concatenate([p[i] for p in parts]) for i in range(2, len(parts[0]))]


def coats(g, name, long, fields, tris):
    """One dog with its coat's numbers per point."""
    d, e = fields
    parts = []
    for f, k, only in ((d, tris, None), (e, tris // 9, "ears")):
        co, tri, n = surface(f, k)
        if only:
            j, w = weights(co, ("EarL", "EarR"))
            # An ear's root goes with the head.
            q = unhead(np.stack([np.abs(co[:, 0]), co[:, 1], co[:, 2]], axis=1))
            root = 1 - step(0.742, 0.765, q[:, 1]) if long else step(0.71, 0.742, q[:, 1]) * (1 - step(0.05, 0.075, q[:, 0]))
            left = co[:, 0] > 0
            j[:] = 0
            w[:] = 0
            j[:, 0] = np.where(left, BONES.index("EarL"), BONES.index("EarR"))
            j[:, 1] = BONES.index("Head")
            w[:, 0], w[:, 1] = 1 - root, root
        else:
            j, w = weights(co)
        flow, L, white, saddle, dark = coat(co, n, long)
        sky = openness(np.minimum(d, e), co, n)
        if only:
            flow = np.tile(V3(0, 1.0 if long else -1.0, -0.25), (len(co), 1))
            flow -= n * np.einsum("ij,ij->i", flow, n)[:, None]
            flow /= np.maximum(np.linalg.norm(flow, axis=1, keepdims=True), 1e-6)
            inner = step(0.2, 0.6, n[:, 2]) if long else step(0.3, 0.8, -np.sign(co[:, 0]) * n[:, 0])
            L = (0.009 if long else 0.004) * (1 - 0.7 * inner)
            white, saddle, dark = np.zeros(len(co)), np.full(len(co), 0.9), 0.35 * inner
        else:
            # Lips, the rims of the eyes and the pads are dark skin.
            q = unhead(np.stack([np.abs(co[:, 0]), co[:, 1], co[:, 2]], axis=1))
            x, y, z = q.T
            eye = np.linalg.norm(np.stack([x, y, z], axis=1) - V3(0.036, 0.7170, 0.4750), axis=1)
            dark = np.maximum(1 - step(0.0115, 0.0165, eye), (1 - step(0.0015, 0.0055, np.abs(y - 0.6585 - 0.2 * np.clip(0.53 - z, 0, 0.05)))) * step(0.475, 0.49, z) * step(0.6, 0.64, y))
            dark = np.maximum(dark, step(0.012, 0.0, co[:, 1]) * step(0.5, 0.9, -n[:, 1]))
            L = L * (1 - 0.85 * dark)
        parts.append((co, tri, n, j, w, np.zeros(len(co)), flow, L, white, saddle, dark, sky))
    for co, tri, n, j, w, part in small_parts(long, d, few=tris < 2500):
        z = np.zeros(len(co))
        parts.append((co, tri, n, j, w, z + part, np.tile(V3(0, 0, -1), (len(co), 1)), z, z, z, z, np.clip(openness(np.minimum(d, e), co, n) + 0.35, 0, 1)))
    co, tri, n, j, w, part, flow, L, white, saddle, dark, sky = merge(parts)
    prim = {"attributes": {
        "POSITION": g.acc(co, 5126, "VEC3", target=34962, lim=True), "_N": g.acc(bytes4(n, part / 127), 5120, "VEC4", True, 34962),
        "_FLOW": g.acc(bytes4(flow, L / FUR_MAX), 5120, "VEC4", True, 34962),
        "_MASK": g.acc(np.round(np.stack([white, saddle, dark, sky], axis=1) * 255), 5121, "VEC4", True, 34962),
        "JOINTS_0": g.acc(j, 5121, "VEC4", target=34962), "WEIGHTS_0": g.acc(w8(w), 5121, "VEC4", True, 34962)},
        "indices": g.acc(tri.reshape(-1), 5123, "SCALAR", target=34963)}
    g.j["meshes"].append({"name": name, "primitives": [prim]})
    g.j["nodes"].append({"name": name, "mesh": len(g.j["meshes"]) - 1, "extras": {"bones": BONES}})
    g.j["scenes"][0]["nodes"].append(len(g.j["nodes"]) - 1)
    print(f"{name}: {len(co)} points, {len(tri)} triangles, hair up to {L.max() * 1000:.0f} mm")
    return co, tri, n, j, w, part, L, white, saddle, dark, sky


def plain(g, fields):
    """The dog of the far distance, Low and phones, in the villagers' colour slots; and the skeleton with its clips."""
    TOP, BOTTOM, ACC, DARK = 2, 3, 5, 10
    d = fields["smooth"][0]
    parts = []

    def slotted(co, tri, n, j, w, slot, shade, group=0):
        # A slot belongs to a face: points between two slots are doubled.
        slot = np.broadcast_to(slot, (len(tri),))
        key = np.stack([tri.reshape(-1), np.repeat(slot, 3)], axis=1)
        uniq, inv = np.unique(key, axis=0, return_inverse=True)
        v = uniq[:, 0]
        parts.append((co[v], inv.reshape(-1, 3), n[v], j[v], w[v], np.stack([uniq[:, 1] + 16 * group + 0.5, shade[v]], axis=1)))  # glTF's v runs down: what is 1 - shade in Blender

    co, tri, n = surface(d, 900)
    j, w = weights(co)
    _, _, white, _, _ = coat(co, n, False)
    mid = co[tri].mean(axis=1)
    white = white[tri].mean(axis=1) > 0.6
    slotted(co, tri, n, j, w, np.where(white & ((mid[:, 2] > 0.2) | (mid[:, 1] < 0.42)), BOTTOM, TOP), 0.62 + 0.38 * openness(d, co, n))
    for long, group in ((False, 6), (True, 7)):
        f = fields["long" if long else "smooth"][1]
        co, tri, n = surface(f, 90)
        j = np.zeros((len(co), 4), dtype=int)
        j[:, 0] = np.where(co[:, 0] > 0, BONES.index("EarL"), BONES.index("EarR"))
        w = np.zeros((len(co), 4))
        w[:, 0] = 1
        slotted(co, tri, n, j, w, TOP, np.full(len(co), 0.8), group)
    for co, tri, n, j, w, part in small_parts(False, d, few=True):
        slotted(co, tri, n, j, w, ACC if part == 3 else DARK, np.ones(len(co)))
    co, tri, n, j, w, uv = merge(parts)

    first = len(g.j["nodes"])
    for b in BONES:
        p = PARENT[b]
        node = {"name": f"dog_{b}", "translation": (REST[b] - (REST[p] if p else 0)).tolist()}
        kids = [first + BONES.index(c) for c in BONES if PARENT[c] == b]
        if kids:
            node["children"] = kids
        g.j["nodes"].append(node)
    inv = np.tile(np.eye(4), (len(BONES), 1, 1))
    for i, b in enumerate(BONES):
        inv[i, 3, :3] = -REST[b]  # by columns
    g.j["skins"] = [{"joints": [first + i for i in range(len(BONES))], "skeleton": first, "inverseBindMatrices": g.acc(inv.reshape(-1, 16), 5126, "MAT4")}]
    prim = {"attributes": {"POSITION": g.acc(co, 5126, "VEC3", target=34962, lim=True), "NORMAL": g.acc(n, 5126, "VEC3", target=34962), "TEXCOORD_0": g.acc(uv, 5126, "VEC2", target=34962),
                           "JOINTS_0": g.acc(j, 5121, "VEC4", target=34962), "WEIGHTS_0": g.acc(w8(w), 5121, "VEC4", True, 34962)}, "indices": g.acc(tri.reshape(-1), 5123, "SCALAR", target=34963)}
    g.j["meshes"].append({"name": "vil_dog_body", "primitives": [prim]})
    g.j["nodes"].append({"name": "vil_dog_body", "mesh": len(g.j["meshes"]) - 1, "skin": 0})
    g.j["nodes"].append({"name": "vil_dog", "children": [first, len(g.j["nodes"]) - 1], "extras": {"clips": json.dumps({k: round(D, 4) for k, (_, _, D) in CLIPS.items()})}})
    g.j["scenes"][0]["nodes"].append(len(g.j["nodes"]) - 1)
    g.j["animations"] = []
    for name, (T, fn, D) in CLIPS.items():
        K = round(T * 8) if T > 1 else 20
        times = np.linspace(0, T, K + 1)
        poses = [fn(t if i < K else 0.0) for i, t in enumerate(times)]
        ti = g.acc(times, 5126, "SCALAR", lim=True)
        an = {"name": f"dog_{name}", "samplers": [], "channels": []}
        for i, b in enumerate(BONES):
            p = PARENT[b]
            q = [quat(o.R[p].T @ o.R[b] if p else o.R[b]) for o in poses]
            for k in range(1, len(q)):
                if q[k] @ q[k - 1] < 0:
                    q[k] = -q[k]
            if max(np.abs(x - V3(0, 0, 0, 1)).max() for x in q) > 1e-4:
                an["samplers"].append({"input": ti, "output": g.acc(np.array(q), 5126, "VEC4"), "interpolation": "LINEAR"})
                an["channels"].append({"sampler": len(an["samplers"]) - 1, "target": {"node": first + i, "path": "rotation"}})
            if b == "Hips":
                an["samplers"].append({"input": ti, "output": g.acc(np.array([o.P[b] for o in poses]), 5126, "VEC3"), "interpolation": "LINEAR"})
                an["channels"].append({"sampler": len(an["samplers"]) - 1, "target": {"node": first + i, "path": "translation"}})
        g.j["animations"].append(an)
        low = [skin(co, j, w, o)[:, 1].min() for o in poses]
        print(f"dog_{name}: {T:.2f} s, {D:.2f} m a loop, its lowest point {min(low) * 1000:.0f} to {max(low) * 1000:.0f} mm")
    print(f"vil_dog_body: {len(co)} points, {len(tri)} triangles")


if __name__ == "__main__":  # tools/cats.py takes the clay, the skeleton's workings and the writer from here
    bpy.ops.wm.read_factory_settings(use_empty=True)
    P = grid()
    FIELDS = {"smooth": (body(P, False), ear(P, False)), "long": (body(P, True), ear(P, True))}
    near = Glb()
    SHOW = {}
    for look, long in (("smooth", False), ("long", True)):
        SHOW[look] = coats(near, f"dog_{look}", long, FIELDS[look], 5200)
        coats(near, f"dog_{look}_mid", long, FIELDS[look], 1500)
    near.save("dog_coats.glb")
    low = Glb()
    plain(low, FIELDS)
    low.save("dogs.glb")

    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        sc = bpy.context.scene
        sc.render.engine = "BLENDER_WORKBENCH"
        sc.display.shading.light = "STUDIO"
        sc.display.shading.show_cavity = True
        sc.display.shading.color_type = "VERTEX"
        sc.render.resolution_x, sc.render.resolution_y = 900, 620
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        sc.collection.objects.link(cam)
        sc.camera = cam
        cam.data.lens = 60
        from mathutils import Vector
        # The GLB's axes into Blender's: ahead (z) is -y there.
        B = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], axis=1)
        for look, (co, tri, n, j, w, part, L, white, saddle, dark, sky) in SHOW.items():
            poses = [("rest", None), *[(f"walk{i}", walk(WALK_T * i / 8)) for i in range(8)], ("sit", sit(1.0)), ("sniff", sniff(2.2)), ("idle", idle(1.2))]
            for name, p in poses:
                q = skin(co, j, w, p) if p else co
                me = bpy.data.meshes.new(name)
                me.from_pydata(B(q).tolist(), [], tri.tolist())
                me.polygons.foreach_set("use_smooth", [True] * len(tri))
                ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
                for i in range(len(q)):
                    c = np.array([0.55, 0.36, 0.2]) * (1 - white[i] * 0.0) + white[i] * np.array([0.3, 0.4, 0.45])
                    c = c * (1 - 0.85 * dark[i]) if part[i] == 0 else np.array([(0, 0, 0), (0.03, 0.03, 0.03), (0.05, 0.02, 0.01), (0.6, 0.05, 0.05), (0.05, 0.05, 0.05)][int(part[i])])
                    ca.data[i].color = (*(c * (0.4 + 0.6 * sky[i])), 1)
                ob = bpy.data.objects.new(name, me)
                sc.collection.objects.link(ob)
                views = {"side": (1.9, -0.15, 0.55), "front": (0.85, -1.6, 0.75), "face": (0.35, -1.25, 0.8)} if name == "rest" else {"side": (1.9, -0.15, 0.55)}
                for v, at in views.items():
                    cam.location = at
                    aim = Vector((0, -0.45, 0.68)) if v == "face" else Vector((0, 0.02, 0.38))
                    cam.rotation_euler = (aim - Vector(at)).to_track_quat("-Z", "Y").to_euler()
                    sc.render.filepath = os.path.join(PREVIEW, f"{look}_{name}_{v}.png")
                    bpy.ops.render.render(write_still=True)
                bpy.data.objects.remove(ob)
