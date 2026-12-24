"""The home's cats (Blender, headless):

    blender -b -P tools/cats.py -- [preview folder]

Nobody's cat in particular: one smooth body, sculpted as the village's dogs are (tools/village_dogs.py: a field of
distances turned into a mesh), here at K times life size, in the same clay. A house cat: 0.25 m at the shoulder.

web/public/models/cats.glb, for every device: the skeleton (bones cat_<Bone>), the mesh cat_body and the clips Walk, Run,
Look, Sit, Wash and Stretch. The last four last PAUSE seconds, as long as a cat stands still at a corner of its loop
(web/shared/cats.json), and begin and end standing.
web/public/models/cat_coat.glb, for Medium and up: cat_near, the same body finer, with claws and whiskers.

Points carry, besides place, bones and weights: _N (normal, and which part: 0 fur, 1 nose, 2 eye, 4 claw, 5 whisker),
_FLOW (which way the hair lies, and its length over FUR_MAX; for an eye the way it looks), _MASK (the white of a cat
with white; stripes: 0 never, 0.5 where they fall, 1 always; how dark; how open to the sky) and _BAND (how many stripes
along: down the flanks, round the legs and the tail, lengthwise over the forehead). The game colours them (world/cats.ts).
"""
import json
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import village_dogs as D
from village_dogs import V3, Rx, ang, ball, carve, cone, ell, join, loop, rot, step

PREVIEW = D.PREVIEW
K = 1.9
FUR_MAX = 0.03  # m, life size
PAUSE = 4.0
SIDES = D.SIDES

# ======== The skeleton, in the clay's size.
JOINTS = {
    "Root": (None, V3(0, 0, 0)), "Hips": ("Root", V3(0, 0.44, -0.20)), "Spine": ("Hips", V3(0, 0.445, 0.02)),
    "Neck": ("Spine", V3(0, 0.475, 0.215)), "Head": ("Neck", V3(0, 0.550, 0.335)),
    "Tail1": ("Hips", V3(0, 0.455, -0.285)), "Tail2": ("Tail1", V3(0, 0.39, -0.375)), "Tail3": ("Tail2", V3(0, 0.30, -0.45)),
    "Tail4": ("Tail3", V3(0, 0.215, -0.53)), "Tail5": ("Tail4", V3(0, 0.17, -0.625)),
}
TIP = V3(0, 0.165, -0.71)
for s, g in SIDES:
    JOINTS.update({
        f"Ear{s}": ("Head", V3(g * 0.048, 0.612, 0.372)),
        f"FUp{s}": ("Spine", V3(g * 0.056, 0.40, 0.20)), f"FLow{s}": (f"FUp{s}", V3(g * 0.064, 0.275, 0.145)),
        f"FMeta{s}": (f"FLow{s}", V3(g * 0.060, 0.095, 0.175)), f"FToe{s}": (f"FMeta{s}", V3(g * 0.058, 0.030, 0.188)),
        f"HUp{s}": ("Hips", V3(g * 0.053, 0.405, -0.215)), f"HLow{s}": (f"HUp{s}", V3(g * 0.068, 0.270, -0.122)),
        f"HMeta{s}": (f"HLow{s}", V3(g * 0.065, 0.150, -0.285)), f"HToe{s}": (f"HMeta{s}", V3(g * 0.063, 0.030, -0.262)),
    })
BONES = list(JOINTS)
REST = {b: JOINTS[b][1] for b in BONES}
PARENT = {b: JOINTS[b][0] for b in BONES}
ENDS = {"Root": (V3(0, 0.1, 0), 0.001), "Hips": (REST["Spine"], 0.11), "Spine": (REST["Neck"], 0.12), "Neck": (REST["Head"], 0.075),
        "Head": (V3(0, 0.55, 0.48), 0.08), "Tail1": (REST["Tail2"], 0.03), "Tail2": (REST["Tail3"], 0.028), "Tail3": (REST["Tail4"], 0.028),
        "Tail4": (REST["Tail5"], 0.028), "Tail5": (TIP, 0.028)}
for s, g in SIDES:
    ENDS.update({f"Ear{s}": (V3(g * 0.064, 0.67, 0.372), 0.02), f"FUp{s}": (REST[f"FLow{s}"], 0.05), f"FLow{s}": (REST[f"FMeta{s}"], 0.036),
                 f"FMeta{s}": (REST[f"FToe{s}"], 0.027), f"FToe{s}": (V3(g * 0.058, 0.018, 0.232), 0.027), f"HUp{s}": (REST[f"HLow{s}"], 0.070),
                 f"HLow{s}": (REST[f"HMeta{s}"], 0.046), f"HMeta{s}": (REST[f"HToe{s}"], 0.027), f"HToe{s}": (V3(g * 0.063, 0.018, -0.218), 0.027)})
# The workings in village_dogs.py read these.
D.JOINTS, D.BONES, D.REST, D.PARENT, D.ENDS = JOINTS, BONES, REST, PARENT, ENDS
D.LEG_TOP, D.TAIL_FROM = 0.49, -0.27
D.TOES = ((-0.0205, 0.010), (-0.0072, 0.020), (0.0072, 0.020), (0.0205, 0.010))
D.LO = V3(0, -0.012, -0.745)

EYE, EYE_R = V3(0.0385, 0.5640, 0.4445), 0.0192
GAZE = V3(0.30, 0.04, 1.0) / np.linalg.norm(V3(0.30, 0.04, 1.0))
NOSE = V3(0, 0.5440, 0.4830)


def paw(p, x, z):
    d = ell(p, (x, 0.022, z - 0.004), (0.026, 0.022, 0.029))
    for dx, dz in D.TOES:
        d = join(d, ell(p, (x + dx, 0.0165, z + dz), (0.0090, 0.0165, 0.018)), 0.006)
    return np.maximum(d, -(p[..., 1] - 0.001))


def body(p):
    d = cone(p, (0, 0.402, 0.18), (0, 0.400, 0.0), 0.094, 0.099, 0.90)
    d = join(d, cone(p, (0, 0.362, 0.185), (0, 0.380, 0.02), 0.070, 0.072, 0.88), 0.06)
    d = join(d, cone(p, (0, 0.398, 0.0), (0, 0.414, -0.20), 0.097, 0.091, 0.92), 0.06)
    d = join(d, ell(p, (0, 0.416, -0.232), (0.080, 0.083, 0.080)), 0.06)
    d = join(d, ell(p, (0, 0.330, -0.07), (0.058, 0.046, 0.12)), 0.05)  # the pouch under a cat's belly
    d = join(d, ell(p, (0, 0.392, 0.248), (0.062, 0.074, 0.050)), 0.06)
    d = join(d, cone(p, (0, 0.445, 0.19), (0, 0.535, 0.335), 0.088, 0.072, 0.96), 0.07)
    # The head: a round skull, full cheeks, a short muzzle.
    h = ell(p, (0, 0.558, 0.383), (0.085, 0.074, 0.085))
    h = join(h, ell(p, (0.044, 0.530, 0.398), (0.042, 0.042, 0.050)), 0.035)
    h = join(h, cone(p, (0, 0.572, 0.440), (0, 0.548, 0.474), 0.022, 0.012), 0.025)
    h = join(h, ell(p, (0.0165, 0.5250, 0.4560), (0.0230, 0.0185, 0.0235)), 0.012)
    h = join(h, ell(p, (0, 0.5065, 0.4460), (0.0190, 0.0140, 0.0185)), 0.010)
    h = join(h, ell(p, (0.034, 0.5935, 0.4320), (0.026, 0.011, 0.020)), 0.022)  # the brow over the eye
    h = carve(h, ell(p, EYE + GAZE * 0.004, (EYE_R * 1.03, EYE_R * 0.92, EYE_R)), 0.005)
    d = join(d, h, 0.035)
    # The legs.
    d = join(d, cone(p, (0.054, 0.385, 0.205), REST["FLowL"], 0.046, 0.032), 0.04)
    leg = cone(p, (0.064, 0.285, 0.148), REST["FMetaL"], 0.034, 0.0235)
    leg = join(leg, ell(p, REST["FMetaL"], (0.0245, 0.026, 0.0245)), 0.02)
    leg = join(leg, cone(p, REST["FMetaL"], (0.058, 0.036, 0.192), 0.0230, 0.0240), 0.015)
    d = join(d, leg, 0.03)
    d = join(d, ell(p, (0.052, 0.365, -0.190), (0.044, 0.110, 0.092), rot((1, 0, 0), -20)), 0.055)
    d = join(d, ell(p, (0.060, 0.296, -0.140), (0.035, 0.052, 0.058)), 0.055)  # the haunch, soft down to the knee
    leg = cone(p, (0.067, 0.282, -0.150), (0.065, 0.168, -0.277), 0.044, 0.0220, 0.90)
    leg = join(leg, ell(p, (0.065, 0.163, -0.298), (0.0135, 0.024, 0.015)), 0.018)
    leg = join(leg, cone(p, (0.065, 0.155, -0.284), (0.063, 0.036, -0.258), 0.0215, 0.0235), 0.015)
    d = join(d, leg, 0.03)
    d = join(d, paw(p, 0.058, 0.205), 0.018)
    d = join(d, paw(p, 0.063, -0.242), 0.018)
    # The tail: nearly as thick at its end.
    line = [REST[f"Tail{i}"] for i in range(1, 6)] + [TIP]
    r = (0.0235, 0.0205, 0.0195, 0.0190, 0.0180, 0.0140)
    tail = cone(p, line[0], line[1], r[0], r[1])
    for i in range(1, 5):
        tail = join(tail, cone(p, line[i], line[i + 1], r[i], r[i + 1]), 0.02)
    return join(d, tail, 0.035)


def ear(p):
    a, b = V3(0.048, 0.600, 0.372), V3(0.069, 0.668, 0.370)
    d = join(cone(p, a + V3(-0.017, 0.004, 0), b, 0.024, 0.0045), cone(p, a + V3(0.019, -0.008, 0), b, 0.024, 0.0045), 0.02)
    return carve(d, join(cone(p, a + V3(-0.008, 0.016, 0.026), b + V3(0, -0.012, 0.012), 0.0225, 0.004), cone(p, a + V3(0.014, 0.006, 0.026), b + V3(0, -0.012, 0.012), 0.0225, 0.004), 0.015), 0.006)


# ======== The coat.
def along_tail(co):
    """How far along the tail a point lies (clay m)."""
    line = [REST[f"Tail{i}"] for i in range(1, 6)] + [TIP]
    best, out, run = np.full(len(co), 9.0), np.zeros(len(co)), 0.0
    for a, b in zip(line, line[1:]):
        ab = b - a
        t = np.clip((co - a) @ ab / (ab @ ab), 0, 1)
        d = np.linalg.norm(co - a - t[:, None] * ab, axis=1)
        out = np.where(d < best, run + t * np.linalg.norm(ab), out)
        best = np.minimum(best, d)
        run += np.linalg.norm(ab)
    return out


def coat(co, n):
    x, y, z = np.abs(co[:, 0]), co[:, 1], co[:, 2]
    head = step(0.315, 0.355, z) * step(0.455, 0.50, y)
    face = step(0.415, 0.455, z) * step(0.455, 0.50, y)
    tail = step(-0.285, -0.325, z + 0.12 * step(0.24, 0.16, y) * (1 - step(-0.42, -0.40, z)))
    tail = np.where((z < -0.30) & (y > 0.13) & (x < 0.035), np.maximum(tail, step(-0.30, -0.34, z)), 0.0)
    leg = (1 - step(0.24, 0.33, y)) * (1 - tail)
    low = (1 - step(0.09, 0.17, y)) * (1 - tail)
    neck = np.clip(1 - np.abs(z - 0.27) / 0.10, 0, 1) * step(0.36, 0.44, y) * (1 - head)
    under = np.clip(-n[:, 1], 0, 1) * step(0.25, 0.30, y) * (1 - head) * (1 - tail)
    f = np.stack([np.zeros_like(x), -0.25 - 1.0 * leg, -1.0 + 0.9 * leg], axis=1)
    f[:, 1] -= 0.6 * tail + 0.5 * neck * step(0.27, 0.31, z)
    # Over the face the hair runs back from the nose, outward over the cheeks.
    back = co - (NOSE + V3(0, 0, 0.02))
    back = back / np.maximum(np.linalg.norm(back, axis=1, keepdims=True), 1e-6)
    f = f * (1 - face)[:, None] + back * face[:, None]
    f = f - n * np.einsum("ij,ij->i", f, n)[:, None]
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
    cheek = head * (1 - face) * step(0.03, 0.06, x) * (1 - step(0.55, 0.58, y))
    L = 0.0125 + 0.006 * neck + 0.005 * under + 0.004 * tail  # life size, m
    L = L * (1 - 0.45 * leg) * (1 - 0.35 * low)
    L = L * (1 - head) + head * (0.0060 + 0.006 * cheek)
    L = L * (1 - 0.62 * face)
    # White: the muzzle and a flame up the nose, the breast, the belly, the feet.
    white = np.maximum.reduce([
        face * (1 - step(0.020, 0.036, x + 0.55 * np.clip(y - 0.545, 0, 0.1))) * (1 - step(0.585, 0.60, y)), step(0.44, 0.455, z) * (1 - step(0.545, 0.552, y)) * head,
        head * (1 - step(0.515, 0.53, y)) * step(0.36, 0.40, z), step(0.215, 0.255, z) * (1 - step(0.46, 0.49, y)) * (1 - head), step(0.4, 0.8, under), (1 - step(0.085, 0.125, y)) * (1 - tail)])
    # Stripes: down the flanks, round the legs and the tail, lengthwise on the forehead; a dark line along the back.
    flank = (z + 0.30 * (y - 0.40)) / 0.047
    band = flank
    k = step(0.33, 0.26, y) * (1 - tail) * (1 - head)
    band = band * (1 - k) + k * (y / 0.052 + 3)
    band = np.where(tail > 0.5, along_tail(co) / 0.060, band)
    k = head
    band = band * (1 - k) + k * np.where(y > 0.575, x / 0.021 + 0.25, (y + 0.35 * (0.43 - z)) / 0.030)
    stripe = np.full(len(co), 0.5)
    stripe += 0.5 * (1 - step(0.010, 0.026, x)) * step(0.46, 0.48, y) * (1 - head) * step(0.3, 0.7, n[:, 1])
    stripe += 0.5 * step(0.440, 0.475, along_tail(co)) * tail
    pale = np.maximum.reduce([step(0.2, 0.7, under), step(0.435, 0.455, z) * head * (1 - step(0.555, 0.565, y)), head * (1 - step(0.505, 0.52, y)), leg * step(0.3, 0.8, -np.sign(co[:, 0]) * n[:, 0])])
    stripe = np.clip(stripe - 0.42 * pale, 0, 1)
    return f, L, np.clip(white, 0, 1), stripe, band


def whiskers():
    """Six thin hairs a side, each a long triangle."""
    pts, tri, nor = [], [], []
    for g in (1, -1):
        for i in range(6):
            a = math.radians(-24 + 11 * i)
            root = V3(g * (0.026 + 0.002 * (i % 2)), 0.522 + 0.0042 * i, 0.466 - 0.003 * (i % 3))
            way = V3(g * math.cos(a), math.sin(a), 0.10 - 0.05 * (i % 3))
            way /= np.linalg.norm(way)
            mid, end = root + way * 0.055, root + way * 0.105 - V3(0, 0.010, 0)
            up = np.cross(way, V3(0, 0, 1))
            up = up / np.linalg.norm(up) * 0.0012
            k = len(pts)
            pts += [root - up, root + up, mid - up * 0.7, mid + up * 0.7, end]
            nor += [V3(0, 0.5, 0.86)] * 5
            for t in ((0, 1, 2), (1, 3, 2), (2, 3, 4)):
                tri.append(tuple(k + q for q in t))
                tri.append(tuple(k + q for q in t[::-1]))
    return np.array(pts), np.array(tri), np.array(nor)


def small_parts(few):
    out = []

    def add(shape, bone, part, flow=(0, 0, 1)):
        out.append((*shape, *D.rigid(len(shape[0]), bone), part, np.tile(np.asarray(flow, dtype=float), (len(shape[0]), 1))))

    add(ball(NOSE, (0.0108, 0.0072, 0.0068), 8 if few else 14, 5 if few else 8), "Head", 1)
    for s, g in SIDES:
        add(ball(EYE * V3(g, 1, 1), (EYE_R,) * 3, 10 if few else 20, 6 if few else 13), "Head", 2, GAZE * V3(g, 1, 1))
        if not few:
            for bone, x, z in ((f"FToe{s}", 0.058, 0.205), (f"HToe{s}", 0.063, -0.242)):
                for dx, dz in D.TOES:
                    add(ball((g * (x + dx), 0.012, z + dz + 0.0175), (0.0016, 0.0028, 0.0050), 5, 4), bone, 4)
    if not few:
        add(whiskers(), "Head", 5)
    return out


def figure(g, name, fields, tris, few):
    """The cat with its coat's numbers per point, life size."""
    d, e = fields
    parts = []
    both = np.minimum(d, e)
    for f, k, ears in ((d, tris, False), (e, tris // 9, True)):
        co, tri, n = D.surface(f, k)
        flow, L, white, stripe, band = coat(co, n)
        sky = D.openness(both, co, n)
        if ears:
            j, w = np.zeros((len(co), 4), dtype=int), np.zeros((len(co), 4))
            root = 1 - step(0.605, 0.635, co[:, 1])
            j[:, 0] = np.where(co[:, 0] > 0, BONES.index("EarL"), BONES.index("EarR"))
            j[:, 1] = BONES.index("Head")
            w[:, 0], w[:, 1] = 1 - root, root
            inner = step(0.15, 0.6, n[:, 2]) * step(0.60, 0.62, co[:, 1])
            flow = np.tile(V3(0, 1.0, -0.2), (len(co), 1))
            flow -= n * np.einsum("ij,ij->i", flow, n)[:, None]
            flow /= np.maximum(np.linalg.norm(flow, axis=1, keepdims=True), 1e-6)
            L = 0.0035 * (1 - 0.8 * inner)
            white, stripe, band, dark = np.zeros(len(co)), 0.42 * (1 - inner), np.zeros(len(co)), 0.0 * inner
        else:
            j, w = D.weights(co)
            q = np.stack([np.abs(co[:, 0]), co[:, 1], co[:, 2]], axis=1)
            eye = np.linalg.norm(q - EYE, axis=1)
            mouth = (1 - step(0.0010, 0.0042, np.abs(q[:, 1] - 0.5165 + 0.25 * q[:, 0]))) * step(0.445, 0.455, q[:, 2]) * step(0.45, 0.48, q[:, 1])
            dark = np.maximum(1 - step(EYE_R + 0.0012, EYE_R + 0.0062, eye), 0.8 * mouth)
            dark = np.maximum(dark, step(0.010, 0.0, co[:, 1]) * step(0.5, 0.9, -n[:, 1]))
            L = L * (1 - 0.85 * dark)
        parts.append((co, tri, n, j, w, np.zeros(len(co)), flow, L, white, stripe, dark, sky, band))
    for co, tri, n, j, w, part, flow in small_parts(few):
        z = np.zeros(len(co))
        parts.append((co, tri, n, j, w, z + part, flow, z, z, z, z, np.clip(D.openness(both, co, n) + 0.35, 0, 1), z))
    co, tri, n, j, w, part, flow, L, white, stripe, dark, sky, band = D.merge(parts)
    prim = {"attributes": {
        "POSITION": g.acc(co / K, 5126, "VEC3", target=34962, lim=True), "_N": g.acc(D.bytes4(n, part / 127), 5120, "VEC4", True, 34962),
        "_FLOW": g.acc(D.bytes4(flow, L / FUR_MAX), 5120, "VEC4", True, 34962),
        "_MASK": g.acc(np.round(np.stack([white, stripe, dark, sky], axis=1) * 255), 5121, "VEC4", True, 34962),
        "_BAND": g.acc(band, 5126, "SCALAR", target=34962),
        "JOINTS_0": g.acc(j, 5121, "VEC4", target=34962), "WEIGHTS_0": g.acc(D.w8(w), 5121, "VEC4", True, 34962)},
        "indices": g.acc(tri.reshape(-1), 5123, "SCALAR", target=34963)}
    g.j["meshes"].append({"name": name, "primitives": [prim]})
    print(f"{name}: {len(co)} points, {len(tri)} triangles, hair up to {L.max() * 1000:.0f} mm")
    return dict(co=co, tri=tri, n=n, j=j, w=w, part=part, white=white, stripe=stripe, dark=dark, sky=sky, band=band)


# ======== The poses, in the clay's size.
s2, c2 = D.s2, D.c2
WALK_T, WALK_V = 0.62, 0.70  # s a stride; m/s, as shared/cats.json's speed
RUN_T, RUN_V = 0.36, 4.0
smooth = lambda a, b, x: float(step(a, b, np.array(float(x))))


def tail(p, angles, wag=0.0, late=0.12, roll=0.0):
    """Each piece bent on from the one before by `angles` (up is positive), swinging a little later than it."""
    for i, a in enumerate(angles):
        p.fk(f"Tail{i + 1}", Rx(a) @ rot((0, 1, 0), wag if not callable(wag) else wag(i)))


def lay(p, up, side):
    """The tail by the way each piece points in the world: `up` degrees above level, `side` degrees round from straight back."""
    ends = [REST[f"Tail{i}"] for i in range(1, 6)] + [TIP]
    for i, (u, a) in enumerate(zip(up, side)):
        u, a = math.radians(u), math.radians(a)
        to = V3(math.sin(a) * math.cos(u), math.sin(u), -math.cos(a) * math.cos(u))
        was = (ends[i + 1] - ends[i]) / np.linalg.norm(ends[i + 1] - ends[i])
        axis = np.cross(was, to)
        n = np.linalg.norm(axis)
        p.place(f"Tail{i + 1}", rot(axis if n > 1e-6 else (1, 0, 0), math.degrees(math.atan2(n, was @ to))))


def ears(p, back=0.0, twitch=0.0):
    for s, g in SIDES:
        p.fk(f"Ear{s}", rot((0, 1, 0), g * (18 * back)) @ Rx(-30 * back) @ rot((0, 0, 1), -g * 14 * back + (twitch if s == "L" else 0)))


def foot(p, e, s, z, lift, meta, toe):
    y = REST[f"{e}Toe{s}"][1] + lift + 0.038 * math.sin(math.radians(max(0, toe)))
    p.leg(e, s, y, z, meta, toe)


def walk(t):
    ph = t / WALK_T
    stride = WALK_T * WALK_V * K
    stance = 0.64
    p = D.Pose()
    p.fk("Root")
    p.fk("Hips", rot((0, 1, 0), 6 * s2(ph + 0.05)) @ rot((0, 0, 1), 3.5 * s2(ph + 0.12)), V3(0.007 * s2(ph + 0.1), -0.022 + 0.005 * c2(2 * ph + 0.1), 0))
    p.fk("Spine", rot((0, 1, 0), -10 * s2(ph + 0.05)) @ Rx(3 + 1.2 * s2(2 * ph)) @ rot((0, 0, 1), -5 * s2(ph + 0.12)))
    p.fk("Neck", rot((0, 1, 0), 3 * s2(ph + 0.05)) @ Rx(4 + 1.5 * s2(2 * ph + 0.35)))
    p.fk("Head", rot((0, 1, 0), 2 * s2(ph + 0.05)) @ Rx(-6 - 1.5 * s2(2 * ph + 0.3)))
    ears(p)
    tail(p, (112, 14, -4, -14, -26), lambda i: 5 * s2(ph + 0.2 - 0.09 * i))  # up, its tip bent over: a cat at ease
    for e, s, at in (("H", "L", 0.0), ("F", "L", 0.23), ("H", "R", 0.5), ("F", "R", 0.73)):
        u = (ph - at) % 1
        mid = REST[f"{e}Toe{s}"][2] + (0.02 if e == "F" else 0.005)
        half = stride * stance / 2
        if u < stance:
            z, up = mid + half - stride * u, 0.0
        else:
            q = (u - stance) / (1 - stance)
            m = -stride * (1 - stance)
            z = (2 * q ** 3 - 3 * q ** 2 + 1) * (mid - half) + (q ** 3 - 2 * q ** 2 + q) * m + (-2 * q ** 3 + 3 * q ** 2) * (mid + half) + (q ** 3 - q ** 2) * m
            up = (0.055 if e == "F" else 0.045) * math.sin(math.pi * q) ** 1.3
        toe = loop(D.TOE[e], u)
        foot(p, e, s, z, up, loop(D.META[e], u), toe if u < stance else toe * (1 - 0.3 * smooth(0, 0.5, (u - stance) / (1 - stance))))
    return p


def run(t):
    """A bound: the hind paws together, a long leap, the front ones nearly together, and gathered up."""
    ph = t / RUN_T
    p = D.Pose()
    stance = 0.24
    reach = RUN_T * RUN_V * K * stance / 2
    p.fk("Root")
    p.fk("Hips", Rx(10 * s2(ph + 0.02)), V3(0, -0.030 + 0.030 * s2(ph + 0.80), 0))
    p.fk("Spine", Rx(-24 * s2(ph + 0.10) - 2))
    p.fk("Neck", Rx(22 + 12 * s2(ph + 0.12)))
    p.fk("Head", Rx(-20 - 6 * s2(ph + 0.10)))
    ears(p, 1.0)
    tail(p, (52, 10, 6, 4, 2), lambda i: 0)
    for e, s, at in (("H", "L", 0.0), ("H", "R", 0.06), ("F", "L", 0.46), ("F", "R", 0.55)):
        u = (ph - at) % 1
        mid = REST[f"{e}Toe{s}"][2] + (0.04 if e == "H" else 0.05)
        if u < stance:
            q = u / stance
            z, up, meta, toe = mid + reach * (1 - 2 * q), 0.0, (-34 + 68 * q if e == "H" else -20 + 50 * q), 45 * smooth(0.5, 1, q)
        else:
            q = (u - stance) / (1 - stance)
            z = mid - reach * math.cos(math.pi * q) * 1.0
            up = (0.11 if e == "F" else 0.055) * math.sin(math.pi * q) ** 0.8
            meta = loop([(0.0, 34), (0.3, 80 if e == "F" else 50), (0.65, 50 if e == "F" else 0), (0.99, -34)], q * 0.98)
            toe = 45 + 30 * math.sin(math.pi * q) if q < 0.5 else 75 * (1 - smooth(0.5, 0.95, q))
        foot(p, e, s, z, up, meta, toe)
    return p


def settled(p, k, breath=0.0, lean=0.0):
    """From standing (k 0) to sitting (k 1): the hind paws step up under it, the front ones a little back."""
    p.fk("Root")
    p.fk("Hips", Rx(-50 * k), V3(0, -0.300 * k - 0.004 + 0.002 * breath, 0.012 * k))
    p.fk("Spine", Rx(-7 * k - 0.7 * breath) @ rot((0, 0, 1), lean))


def paws(p, k, front=("L", "R")):
    for s, late in (("L", 0.0), ("R", 0.35)):
        q = smooth(late, late + 0.65, k)
        hop = 0.03 * math.sin(math.pi * q)
        toe, met = REST[f"HToe{s}"], REST[f"HMeta{s}"]
        foot(p, "H", s, toe[2] * (1 - q) + 0.005 * q, hop, ang(met - toe) * (1 - k) - 84 * k, 0)
        if s in front:
            q = smooth(0.3 - late * 0.8, 0.95 - late * 0.8, k)
            toe, met = REST[f"FToe{s}"], REST[f"FMeta{s}"]
            foot(p, "F", s, toe[2] * (1 - q) + 0.092 * q, 0.02 * math.sin(math.pi * q), ang(met - toe) * (1 - q) - 2 * q, 0)


def up_down(t, a=0.75, b=0.7):
    return smooth(0, a, t) * (1 - smooth(PAUSE - b, PAUSE, t))


def mix(a, b, k):
    return tuple(x * (1 - k) + y * k for x, y in zip(a, b))


# Standing, the tail hangs and curls up at its end; sitting, it lies on the ground, round to the front paws.
STAND_UP, SIT_UP, SIT_SIDE = (-26, -40, -32, 0, 34), (-22, -9, -1, 0, 0), (60, 108, 155, 190, 214)


def rest_tail(p, k, u, sway=1.0):
    lay(p, mix(STAND_UP, SIT_UP, k), tuple(a * k + (1 - 0.6 * k) * sway * (2 + 3.2 * i) * s2(2 * u - 0.10 * i) for i, a in enumerate(SIT_SIDE)))


def look(t):
    """It stands and looks about, the end of its tail moving."""
    u = t / PAUSE
    on = smooth(0, 0.4, t) * (1 - smooth(PAUSE - 0.4, PAUSE, t))
    p = D.Pose()
    breath = s2(u * 6)
    p.fk("Root")
    p.fk("Hips", rot((0, 0, 1), 1.0 * s2(u)), V3(0.005 * s2(u), -0.004 + 0.002 * breath, 0))
    p.fk("Spine", Rx(-0.5 * breath))
    turn = on * (34 * s2(u) + 10 * s2(2 * u + 0.1))
    p.fk("Neck", rot((0, 1, 0), 0.4 * turn) @ Rx(-10 * on))
    p.fk("Head", rot((0, 1, 0), 0.6 * turn) @ Rx(8 * on + 4 * on * s2(2 * u + 0.3)) @ rot((0, 0, 1), 6 * on * s2(u + 0.6)))
    ears(p, 0.0, 12 * max(0.0, s2(3 * u + 0.1)) ** 8)
    rest_tail(p, 0, u, 1.6)
    paws(p, 0)
    return p


def sit(t):
    k = up_down(t)
    u = t / PAUSE
    breath = s2(u * 6)
    p = D.Pose()
    settled(p, k, breath)
    turn = k * (26 * s2(u + 0.05) + 8 * s2(3 * u))
    p.fk("Neck", rot((0, 1, 0), 0.4 * turn) @ Rx(34 * k + 0.6 * breath))
    p.fk("Head", rot((0, 1, 0), 0.6 * turn) @ Rx(20 * k + 4 * k * s2(2 * u + 0.3)) @ rot((0, 0, 1), 7 * k * s2(u + 0.4)))
    ears(p, 0.0, 14 * max(0.0, s2(2 * u + 0.4)) ** 8)
    rest_tail(p, k, u)
    paws(p, k)
    return p


def wash(t):
    """Sitting, a front paw up to its tongue, and then over its ear."""
    k = up_down(t)
    u = t / PAUSE
    paw_up = smooth(0.7, 1.05, t) * (1 - smooth(3.0, 3.35, t))
    rub = smooth(1.95, 2.15, t) * (1 - smooth(2.85, 3.05, t))
    lick = paw_up * (1 - rub)
    nod = s2(3.2 * t)
    p = D.Pose()
    settled(p, k, s2(u * 6), 3 * paw_up)
    p.fk("Neck", rot((0, 1, 0), 10 * paw_up) @ Rx(34 * k + 12 * paw_up))
    p.fk("Head", rot((0, 1, 0), 12 * paw_up) @ Rx(20 * k + 6 * paw_up + lick * 6 * nod + 14 * rub) @ rot((0, 0, 1), -16 * paw_up - 8 * rub * s2(1.7 * t)))
    ears(p, 0.25 * rub)
    rest_tail(p, k, u)
    paws(p, k, ("R",))
    head = p.P["Head"] + p.R["Head"] @ (V3(0, 0.50, 0.475) - REST["Head"])
    ear = p.P["Head"] + p.R["Head"] @ (V3(0, 0.60, 0.44) - REST["Head"])
    ground_z = REST["FToeL"][2] * (1 - k) + 0.092 * k
    y, z = REST["FToeL"][1], ground_z
    to = head * (1 - rub) + (ear + V3(0, 0.02 * s2(1.7 * t), 0.012 * c2(1.7 * t))) * rub
    y, z = y * (1 - paw_up) + (to[1] - 0.012) * paw_up, z * (1 - paw_up) + (to[2] + 0.012) * paw_up
    toe, met = REST["FToeL"], REST["FMetaL"]
    p.leg("F", "L", y, z, ang(met - toe) * (1 - paw_up) + (-150 + 8 * lick * nod) * paw_up if paw_up > 0 else ang(met - toe) * (1 - k) - 2 * k, -150 * paw_up)
    return p


def stretch(t):
    """The front paws far ahead, its chest down and its rump up."""
    k = smooth(0.2, 1.1, t) * (1 - smooth(2.6, 3.6, t))
    u = t / PAUSE
    p = D.Pose()
    p.fk("Root")
    p.fk("Hips", Rx(27 * k), V3(0, 0.012 * k - 0.004, -0.045 * k))
    p.fk("Spine", Rx(3 * k + 1.5 * k * s2(5 * u)))
    p.fk("Neck", Rx(-34 * k))
    p.fk("Head", Rx(-6 * k) @ rot((0, 0, 1), 5 * k * s2(2 * u)))
    ears(p, 0.7 * k)
    lay(p, mix(STAND_UP, (62, 74, 80, 84, 96), k), tuple((2 + 3.2 * i) * s2(2 * u - 0.10 * i) for i in range(5)))
    paws(p, 0, ())
    for s, late in (("L", 0.0), ("R", 0.12)):
        q = smooth(0.2 + late, 0.75 + late, t) * (1 - smooth(2.9 + late, 3.45 + late, t))
        toe, met = REST[f"FToe{s}"], REST[f"FMeta{s}"]
        hop = 0.022 * (math.sin(math.pi * q) if 0 < q < 1 else 0)
        foot(p, "F", s, toe[2] + 0.17 * q, hop, ang(met - toe) * (1 - k) - 62 * k, 0)
    return p


CLIPS = {"Walk": (WALK_T, walk, 20), "Run": (RUN_T, run, 16), "Look": (PAUSE, look, 28), "Sit": (PAUSE, sit, 36), "Wash": (PAUSE, wash, 72), "Stretch": (PAUSE, stretch, 40)}


def skeleton(g, F):
    """The bones with their clips; the figure is hung on them."""
    first = len(g.j["nodes"])
    for b in BONES:
        q = PARENT[b]
        node = {"name": f"cat_{b}", "translation": ((REST[b] - (REST[q] if q else 0)) / K).tolist()}
        kids = [first + BONES.index(c) for c in BONES if PARENT[c] == b]
        if kids:
            node["children"] = kids
        g.j["nodes"].append(node)
    inv = np.tile(np.eye(4), (len(BONES), 1, 1))
    for i, b in enumerate(BONES):
        inv[i, 3, :3] = -REST[b] / K  # by columns
    g.j["skins"] = [{"joints": [first + i for i in range(len(BONES))], "skeleton": first, "inverseBindMatrices": g.acc(inv.reshape(-1, 16), 5126, "MAT4")}]
    g.j["nodes"].append({"name": "cat_body", "mesh": len(g.j["meshes"]) - 1, "skin": 0})
    g.j["nodes"].append({"name": "cat", "children": [first, len(g.j["nodes"]) - 1], "extras": {"walk": WALK_V, "run": RUN_V}})
    g.j["scenes"][0]["nodes"].append(len(g.j["nodes"]) - 1)
    g.j["animations"] = []
    for name, (T, fn, N) in CLIPS.items():
        times = np.linspace(0, T, N + 1)
        poses = [fn(t if i < N or T == PAUSE else 0.0) for i, t in enumerate(times)]
        ti = g.acc(times, 5126, "SCALAR", lim=True)
        an = {"name": name, "samplers": [], "channels": []}
        for i, b in enumerate(BONES):
            q = PARENT[b]
            turns = [D.quat(o.R[q].T @ o.R[b] if q else o.R[b]) for o in poses]
            for k in range(1, len(turns)):
                if turns[k] @ turns[k - 1] < 0:
                    turns[k] = -turns[k]
            an["samplers"].append({"input": ti, "output": g.acc(np.array(turns), 5126, "VEC4"), "interpolation": "LINEAR"})
            an["channels"].append({"sampler": len(an["samplers"]) - 1, "target": {"node": first + i, "path": "rotation"}})
            if b == "Hips":
                an["samplers"].append({"input": ti, "output": g.acc(np.array([o.P[b] / K for o in poses]), 5126, "VEC3"), "interpolation": "LINEAR"})
                an["channels"].append({"sampler": len(an["samplers"]) - 1, "target": {"node": first + i, "path": "translation"}})
        g.j["animations"].append(an)
        low = [D.skin(F["co"], F["j"], F["w"], o)[:, 1].min() / K for o in poses]
        print(f"{name}: {T:.2f} s, its lowest point {min(low) * 1000:.0f} to {max(low) * 1000:.0f} mm")


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    P = D.grid()
    FIELDS = (body(P), ear(P))
    low = D.Glb()
    low.j["asset"]["generator"] = "tools/cats.py"
    F = figure(low, "cat_body", FIELDS, 1350, True)
    skeleton(low, F)
    low.save("cats.glb")
    near = D.Glb()
    near.j["asset"]["generator"] = "tools/cats.py"
    F = figure(near, "cat_near", FIELDS, 5200, False)
    near.j["nodes"].append({"name": "cat_near", "mesh": 0})
    near.j["scenes"][0]["nodes"].append(0)
    near.save("cat_coat.glb")

    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        sc = bpy.context.scene
        sc.render.engine = "BLENDER_WORKBENCH"
        sc.display.shading.light = "STUDIO"
        sc.display.shading.show_cavity = True
        sc.display.shading.color_type = "VERTEX"
        sc.render.resolution_x, sc.render.resolution_y = 760, 560
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        sc.collection.objects.link(cam)
        sc.camera = cam
        cam.data.lens = 60
        from mathutils import Vector
        B = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], axis=1)  # ahead (z) is -y in Blender
        line = np.clip(0.5 + 1.1 * np.sin(2 * math.pi * F["band"]) + (F["stripe"] - 0.5) * 6, 0, 1)
        col = np.array([0.42, 0.30, 0.19])[None] * (1 - line[:, None]) + np.array([0.10, 0.07, 0.05])[None] * line[:, None]
        col = col * (1 - F["white"][:, None] * 0.0) * (1 - 0.85 * F["dark"][:, None])
        for part, c in ((1, (0.45, 0.2, 0.18)), (2, (0.35, 0.42, 0.08)), (4, (0.4, 0.38, 0.34)), (5, (0.9, 0.9, 0.9))):
            col[F["part"] == part] = c
        col *= (0.4 + 0.6 * F["sky"])[:, None]
        poses = [("rest", None), *[(f"walk{i}", walk(WALK_T * i / 8)) for i in range(8)], *[(f"run{i}", run(RUN_T * i / 8)) for i in range(8)], ("look", look(1.0)), ("down", sit(0.4)), ("sit", sit(1.9)),
                 ("wash", wash(1.4)), ("rub", wash(2.4)), ("stretch", stretch(1.8))]
        for name, p in poses:
            q = D.skin(F["co"], F["j"], F["w"], p) if p else F["co"]
            me = bpy.data.meshes.new(name)
            me.from_pydata(B(q).tolist(), [], F["tri"].tolist())
            me.polygons.foreach_set("use_smooth", [True] * len(F["tri"]))
            ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
            ca.data.foreach_set("color", np.concatenate([col, np.ones((len(col), 1))], axis=1).astype(np.float32).reshape(-1))
            ob = bpy.data.objects.new(name, me)
            sc.collection.objects.link(ob)
            views = {"side": (1.75, -0.1, 0.5)}
            if name in ("rest", "sit", "wash", "rub"):
                views["front"] = (0.75, -1.5, 0.72)
            if name == "rest":
                views["face"] = (0.22, -1.15, 0.62)
            for v, at in views.items():
                cam.location = at
                aim = Vector((0, -0.40, 0.56)) if v == "face" else Vector((0, 0.08, 0.33))
                cam.rotation_euler = (aim - Vector(at)).to_track_quat("-Z", "Y").to_euler()
                sc.render.filepath = os.path.join(PREVIEW, f"{name}_{v}.png")
                bpy.ops.render.render(write_still=True)
            bpy.data.objects.remove(ob)
