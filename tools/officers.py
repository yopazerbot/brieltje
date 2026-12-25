"""The village police's officers seen close by: people made as the near villagers are (tools/crowd.py), in uniform.

    blender -b -P tools/officers.py -- [--pack tools/.bin/mpfb_pack/data] [--only officer_a ...] [--out web/public/models/officers.glb]

Run tools/police.py first: its police.glb has the skeleton and the movements these are laid on, and the plain figure that
Low, phones and the distance keep. net/officerReal.ts draws them on Medium and up.

Three people (LOOKS) in the same uniform, invented as tools/police.py's is: no real force's look, no emblem, the only word
a plain POLICE. MPFB gives the body, the skin, the hair, a jumper and trousers, the boots are the villagers' (tools/shod.py);
made here, on the clothes of that very body:
  - the high-visibility vest: the jumper's own surface, cut to a vest's shape, evened out as stiff cloth hangs, a little
    further out, with a turned edge; two reflective bands; POLICE on the back and small on the chest;
  - the duty belt with its buckle, pouches, a torch and a holster; a radio with its aerial and a plain badge;
  - the peaked cap, sized by this head and hair, with a chequered band, a strap and a glossy peak.
Blender's built-in font for the letters' shapes (Inter, SIL Open Font License 1.1; docs/CREDITS.md).
"""
import argparse
import copy
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, HERE)
import crowd  # noqa: E402
from crowd import BONES, M, SIDES, W, smooth  # noqa: E402
from crowd_layout import CLOTH, PLAIN  # noqa: E402

# What each colour slot is on an officer (net/officerReal.ts paints them; tools/police.py has the same).
SKIN, HAIR, TOP, BOTTOM, BOOTS, HIVIS, REFLECT, STRIPE, LETTERS, CHECK, BLACK, METAL, GLOSS, LEATHER = range(14)
LOOKS = {
    "officer_a": ("police", dict(M, age=0.48, muscle=0.62, weight=0.5), "young_m", "jumper", "boot", "short01"),
    "officer_b": ("police", dict(M, age=0.64, muscle=0.55, weight=0.6), "mid_m", "jumper", "boot", "short02"),
    "officer_c": ("police", dict(W, age=0.5, muscle=0.55, weight=0.5), "young_f", "jumper", "boot", "ponytail01"),
}
crowd.EVERY.update(LOOKS)
MID_TRIS = 5000
BELT_W, BAND_W = 0.052, 0.05


def skeleton():
    """The joints of police.glb by our bones' names (Blender axes)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "web/public/models/police.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    rig = next(o for o in new if o.type == "ARMATURE")
    T = {b.name[len("police_"):]: rig.matrix_world @ b.head_local for b in rig.data.bones}
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    return T


# ---- Small helpers.
def normals(co, faces):
    out = [Vector() for _ in co]
    for f in faces:
        n = Vector()
        for k in range(1, len(f) - 1):
            n += (co[f[k]] - co[f[0]]).cross(co[f[k + 1]] - co[f[0]])
        for i in f:
            out[i] += n
    return [n.normalized() if n.length > 1e-12 else n for n in out]


def split(piece, field, at):
    """A piece (co, w, faces) cut in two where `field` (of a point) passes `at`: under it, and over it."""
    co, w, faces = piece
    uv = [[(0.0, 0.0)] * len(f) for f in faces]
    val = [field(p) for p in co]
    a = crowd.cut(co, w, faces, uv, val, at)
    b = crowd.cut(co, w, faces, uv, [-v for v in val], -at)
    return a[:3], b[:3]


def tidy(piece):
    """Only the points in use, those in one place made one."""
    co, w, faces = piece
    at, c2, w2, f2 = {}, [], [], []
    for f in faces:
        g = []
        for i in f:
            k = tuple(round(x, 5) for x in co[i])
            if k not in at:
                at[k] = len(c2)
                c2.append(co[i].copy())
                w2.append(w[i])
            if not g or g[-1] != at[k]:
                g.append(at[k])
        if len(g) > 2 and g[0] == g[-1]:
            g.pop()
        if len(set(g)) > 2:
            f2.append(g)
    return c2, w2, f2


def edges(faces):
    """The edges only one face has, as that face runs along them."""
    seen = {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            seen.setdefault((min(a, b), max(a, b)), []).append((a, b))
    return [v[0] for v in seen.values() if len(v) == 1]


def flat(faces, at=(0.5, 0.5)):
    return [[at] * len(f) for f in faces]


def hard(F, co, faces, w, slot):
    """Added with every face's own points, so that its flat sides stay flat."""
    c, f2 = [], []
    for f in faces:
        f2.append([len(c) + k for k in range(len(f))])
        c += [co[i] for i in f]
    F.add(c, [w] * len(c), f2, flat(f2), slot, PLAIN)


def box(F, at, half, turn, w, slot, round_=0.004, taper=1.0):
    """A box with rounded edges: half sizes across, out and up; `taper`: how wide its lower end is."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    for v in bm.verts:
        k = taper if v.co.z < 0 else 1
        v.co = Vector((v.co.x * half[0] * k, v.co.y * half[1], v.co.z * half[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(round_, min(half) * 0.7), segments=2, affect="EDGES", profile=0.6)
    bm.verts.index_update()
    hard(F, [at + turn @ v.co for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], w, slot)
    bm.free()


def frame_on(n):
    """A turn whose y is out along `n`, z up along it and x across."""
    y = n.normalized()
    z = (Vector((0, 0, 1)) - y * y.z).normalized()
    return Matrix((y.cross(z), y, z)).transposed()


# ---- The vest.
def vest(F, T, layer):
    """Cut out of the jumper, evened out, a little further out. Gives its tree and the heights of its bands."""
    belt = T["Spine"].z - 0.02
    neck = T["Neck"]
    sh = abs(T["UpperArmL"].x)
    top = [n for n in range(len(F.faces)) if F.slot[n] == TOP and F.layer[n] == layer]
    faces = [F.faces[n] for n in top]
    arm = [sum(w.get(b + s, 0) for b in ("UpperArm", "LowerArm", "Hand") for s in "LR") for w in F.w]
    touch = {}
    for f in faces:
        for i in f:
            touch.setdefault(i, set()).update(f)
    for _ in range(10):  # evened: the armhole is cut along it
        arm = [sum(arm[j] for j in touch[i]) / len(touch[i]) if i in touch else a for i, a in enumerate(arm)]
    pit = T["UpperArmL"].z - 0.13
    v_low = neck.z - 0.15

    def fields(i):
        p = F.co[i]
        side = abs(p.x) - (sh - 0.012 + 0.3 * smooth((pit - p.z) / 0.07))  # the armhole
        sleeve = (arm[i] - 0.42) * 0.14 - 0.1 * smooth((p.z - pit - 0.01) / 0.04)
        r = math.hypot(p.x, p.y - neck.y)
        ring = (0.088 - r) if p.z > neck.z - 0.12 else -1.0
        vee = 0.012 + (p.z - v_low) * 0.5 - abs(p.x) if p.y < neck.y else -1.0
        return max(side, sleeve), max(ring, vee, belt + BELT_W * 0.35 - p.z)

    both = [fields(i) for i in range(len(F.co))]
    val = [max(v) for v in both]
    hidden = {n for n in top if all(both[i][0] < -0.035 and both[i][1] < -0.006 for i in F.faces[n])}  # the jumper well under the vest
    faces = [[f[0], f[k], f[k + 1]] for f in faces for k in range(1, len(f) - 1)]  # a bent four-sided face can cross a cut twice
    co, w, faces, _, _ = crowd.cut(F.co, F.w, faces, [[(0.0, 0.0)] * len(f) for f in faces], val, 0.0)
    co, w, faces = tidy((co, w, faces))
    # Only the biggest piece: what is left of a collar or a cuff goes.
    up = list(range(len(co)))

    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    for f in faces:
        for i in f[1:]:
            up[root(i)] = root(f[0])
    size = {}
    for f in faces:
        size[root(f[0])] = size.get(root(f[0]), 0) + 1
    big = max(size, key=size.get)
    co, w, faces = tidy((co, w, [f for f in faces if root(f[0]) == big]))
    # It stays on the trunk when an arm goes up, as something without sleeves does; so does the jumper under it, drawn in a little.
    w = [trunk_bound(x, 1.0) for x in w]
    sure = normals(F.co, [F.faces[n] for n in top])
    turned = -1.0 if sum(sure[i].dot(Vector((F.co[i].x, F.co[i].y - neck.y, 0))) for i in touch if both[i][0] < -0.05) < 0 else 1.0
    for i in touch:
        k = smooth((-0.003 - val[i]) / 0.02)
        if k:
            F.w[i] = trunk_bound(F.w[i], k)
            F.co[i] = F.co[i] - sure[i] * turned * 0.009 * k
    # Evened out: the vest lies over the folds, it doesn't follow them.
    near = [set() for _ in co]
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            near[a].add(b)
            near[b].add(a)
    rim = {i for e in edges(faces) for i in e}
    along = {i: [] for i in rim}
    for a, b in edges(faces):
        along[a].append(b)
        along[b].append(a)
    nrm = normals(co, faces)
    if sum(n.dot(Vector((p.x, p.y - neck.y, 0))) for n, p in zip(nrm, co)) < 0:
        faces = [f[::-1] for f in faces]
        nrm = [-n for n in nrm]
    near_by = BVHTree.FromPolygons([p[:] for p in co], faces)  # the jumper there, without its sleeves
    sure = normals(co, faces)
    of_face = [sum((sure[i] for i in f), Vector()).normalized() for f in faces]
    lie = 0.009

    def settle(p, most):
        """No nearer to the jumper than `lie`, no further than `most`."""
        q, _, n, _ = near_by.find_nearest(p)
        way = p - q
        d = way.length if way.dot(of_face[n]) > 0 else -way.length
        if lie <= d <= most:
            return p
        out = way.normalized() if d > lie else of_face[n]
        return q + out * min(most, max(lie, d))

    co = [p + n * 0.011 for p, n in zip(co, nrm)]
    for step in range(30):
        new = []
        for i, p in enumerate(co):
            by = along[i] if i in rim else near[i]
            new.append(p.lerp(sum((co[j] for j in by), Vector()) / len(by), 0.5) if by else p)
        co = [settle(p, 0.016 if i in rim else 0.028) for i, p in enumerate(new)]
    for _ in range(3):  # evened once more after the last settling
        co = [p.lerp(sum((co[j] for j in (along[i] if i in rim else near[i])), Vector()) / max(1, len(along[i] if i in rim else near[i])), 0.35) for i, p in enumerate(co)]
    nrm = normals(co, faces)
    tree = BVHTree.FromPolygons([p[:] for p in co], faces)
    a, b = belt + 0.085, belt + 0.215
    # Its edge, turned in and bound.
    e = edges(faces)
    ids = sorted({i for x in e for i in x})
    at = {i: k for k, i in enumerate(ids)}
    n = len(ids)
    rows = [[co[i] + nrm[i] * 0.0012 for i in ids], [co[i] - nrm[i] * 0.011 for i in ids]]
    F.add(rows[0] + rows[1], [w[i] for i in ids] * 2, [[at[y], at[x], n + at[x], n + at[y]] for x, y in e], flat(e_ for e_ in [[0] * 4] * len(e)), HIVIS, PLAIN)
    # The bands: the same cloth's faces, cut along their edges, in silver.
    parts, left = [], (co, w, faces)
    for z in (a, b):
        low, rest = split(left, lambda p: p.z, z - BAND_W / 2)
        band, left = split(rest, lambda p: p.z, z + BAND_W / 2)
        parts += [low, band]
    parts.append(left)
    c2, w2, f2 = [], [], []
    for pc, pw, pf in parts:
        n = len(c2)
        c2 += pc
        w2 += pw
        f2 += [[n + i for i in f] for f in pf]
    c2, w2, f2 = tidy((c2, w2, f2))
    slot = [HIVIS if not a - BAND_W / 2 < z < a + BAND_W / 2 and not b - BAND_W / 2 < z < b + BAND_W / 2 else REFLECT for z in (sum(c2[i].z for i in f) / len(f) for f in f2)]
    F.add(c2, w2, f2, [[(math.atan2(c2[i].x, -c2[i].y) * 1.6, c2[i].z * 8) for i in f] for f in f2], slot, PLAIN)
    # The zip down the front.
    line = []
    for k in range(15):
        z = belt + BELT_W * 0.4 + (v_low + 0.02 - belt - BELT_W * 0.4) * k / 14
        hit = tree.ray_cast(Vector((0, -1, z)), Vector((0, 1, 0)), 2)
        if hit[0]:
            line.append(hit[0] + Vector((0, -0.001, 0)))
    c, f = crowd.tube(line, 0.0035, 6)
    F.add(c, [near_weight(p, co, w) for p in c], f, flat(f), BLACK, PLAIN)
    return tree, (co, w, faces), belt, a, b, hidden


def trunk_bound(w, k):
    """Weights with at most a tenth of an arm in them (`k`: how much of that change)."""
    a = {b: x for b, x in w.items() if b[:8] in ("UpperArm", "LowerArm") or b[:4] == "Hand"}
    t = sum(a.values())
    if t <= 0.1:
        return w
    cut = (t - 0.1) * k
    out = {b: x - (a[b] / t * cut if b in a else 0) for b, x in w.items()}
    out["Chest"] = out.get("Chest", 0) + cut
    return out


def near_weight(p, co, w):
    return w[min(range(len(co)), key=lambda i: (co[i] - p).length_squared)]


def letters(F, tree, on, middle, width, back, off):
    """POLICE laid on the vest, `off` over it."""
    out = 1.0 if back else -1.0
    cu = bpy.data.curves.new("text", "FONT")
    cu.body, cu.align_x, cu.align_y, cu.resolution_u, cu.offset = "POLICE", "CENTER", "CENTER", 3, 0.012
    cu.space_character = 1.06
    ob = bpy.data.objects.new("text", cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    if back:
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.3], cuts=1)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.verts.index_update()
    xs, ys = [v.co.x for v in bm.verts], [v.co.y for v in bm.verts]
    k = width / (max(xs) - min(xs))
    pts, w = [], []
    for v in bm.verts:
        x = -out * (v.co.x - (max(xs) + min(xs)) / 2) * k + middle[0]
        z = middle[1] + (v.co.y - (max(ys) + min(ys)) / 2) * k
        hit = tree.ray_cast(Vector((x, out, z)), Vector((0, -out, 0)), 2)
        if hit[0] is None:
            raise RuntimeError(f"officers: a letter off the vest at {x:.3f} {z:.3f}")
        pts.append(hit[0] + Vector((0, out * off, 0)))
        w.append(near_weight(hit[0], on[0], on[1]))
    faces = []
    for f in bm.faces:
        ids = [v.index for v in f.verts]
        n = (pts[ids[1]] - pts[ids[0]]).cross(pts[ids[2]] - pts[ids[0]])
        faces.append(ids if n.y * out > 0 else ids[::-1])
    F.add(pts, w, faces, flat(faces), LETTERS, PLAIN)
    bm.free()
    bpy.data.objects.remove(ob)


# ---- The belt and what hangs on it.
def belt_and_gear(F, T, tree, on, z):
    cloth = [f for f, s in zip(F.faces, F.slot) if s in (TOP, BOTTOM, HIVIS, REFLECT)]
    trunk = [all(sum(F.w[i].get(b, 0) for b in ("Hips", "Spine", "Chest", "UpperLegL", "UpperLegR")) > 0.5 for i in f) for f in cloth]
    worn = BVHTree.FromPolygons([p[:] for p in F.co], [f for f, t in zip(cloth, trunk) if t])
    mid = Vector((0, T["Spine"].y, z))
    n = 48

    def out_at(a, h=0.0):
        d = Vector((math.sin(a), -math.cos(a), 0))  # 0 ahead, + to their left
        hit = worn.ray_cast(mid + Vector((0, 0, h)) + d * 0.5, -d, 0.5)
        return 0.5 - hit[3] if hit[0] else 0.13

    r = np.array([max(out_at(2 * math.pi * i / n, h) for h in (-0.4 * BELT_W, 0.0, 0.4 * BELT_W)) for i in range(n)])
    for _ in range(6):
        r = np.maximum(r * 0.5 + (np.roll(r, 1) + np.roll(r, -1)) * 0.25, r - 0.002)

    def at(a, off=0.0, h=0.0):
        i = (a / (2 * math.pi) * n) % n
        k = int(i)
        rad = r[k % n] * (1 - i + k) + r[(k + 1) % n] * (i - k)
        d = Vector((math.sin(a), -math.cos(a), 0))
        return mid + d * (rad + off) + Vector((0, 0, h)), d

    w = {"Hips": 0.75, "Spine": 0.25}
    prof = [(-0.004, -0.5), (0.003, -0.5), (0.0055, -0.42), (0.0055, 0.42), (0.003, 0.5), (-0.004, 0.5)]
    co = [at(2 * math.pi * i / n, off, h * BELT_W)[0] for off, h in prof for i in range(n)]
    m = len(prof)
    faces = [[j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i] for j in range(m - 1) for i in range(n)]
    F.add(co, [w] * len(co), faces, flat(faces), BLACK, PLAIN)
    p, d = at(0.0, 0.009)
    box(F, p, (0.028, 0.004, 0.021), frame_on(d), w, BLACK, 0.003)
    for dx in (-0.012, 0.012):
        box(F, p + Vector((dx, -0.0045, 0)), (0.004, 0.0015, 0.013), frame_on(d), w, METAL, 0.001)
    for deg, half, low in ((30, (0.017, 0.013, 0.036), 0.0), (52, (0.017, 0.013, 0.036), 0.0), (84, (0.032, 0.017, 0.034), 0.004), (128, (0.026, 0.02, 0.045), 0.01),
                           (180, (0.036, 0.016, 0.03), 0.0), (-128, (0.028, 0.018, 0.038), 0.006), (-36, (0.022, 0.015, 0.03), 0.0)):
        a = math.radians(deg)
        p, d = at(a, 0.005 + half[1], -low)
        box(F, p, half, frame_on(d), w, BLACK, 0.005, 0.94)
        box(F, p + d * (half[1] + 0.001) + Vector((0, 0, half[2] * 0.45)), (half[0] * 1.02, 0.0025, half[2] * 0.56), frame_on(d), w, BLACK, 0.002)  # its flap
        box(F, p + d * (half[1] + 0.004) + Vector((0, 0, half[2] * 0.02)), (0.0045, 0.0015, 0.0045), frame_on(d), w, METAL, 0.001)
    # A torch in its ring on the left.
    p, d = at(math.radians(106), 0.022)
    side = d.cross(Vector((0, 0, 1)))
    c, f = crowd.tube([p + Vector((0, 0, h)) for h in (-0.09, -0.02, 0.03, 0.045, 0.07)], [0.0115, 0.0115, 0.012, 0.0165, 0.0165], 14)
    F.add(c, [w] * len(c), f, flat(f), BLACK, PLAIN)
    # The holster on the right hip, the pistol's grip out of it.
    p, d = at(math.radians(-88), 0.026)
    fr = frame_on(d)
    hw = {"Hips": 0.7, "UpperLegR": 0.3}
    box(F, p + Vector((0, 0, -0.005)), (0.028, 0.008, 0.04), fr, w, BLACK, 0.003)
    box(F, p + d * 0.012 + Vector((0, 0.004, -0.065)), (0.031, 0.018, 0.075), fr, hw, LEATHER, 0.008, 0.72)
    tilt = fr @ Matrix.Rotation(math.radians(-18 if fr.col[0].y > 0 else 18), 3, "Y")
    box(F, p + d * 0.013 + Vector((0, 0.022, 0.035)), (0.017, 0.012, 0.04), tilt, w, BLACK, 0.005)
    box(F, p + d * 0.032 + Vector((0, 0.0, 0.0)), (0.014, 0.003, 0.03), fr, w, LEATHER, 0.002)  # its strap
    return side


def radio_and_badge(F, T, tree, on):
    ch = T["Chest"].z
    hit = tree.ray_cast(Vector((0.092, -1, ch + 0.09)), Vector((0, 1, 0)), 2)
    p, n = hit[0], hit[1] if hit[1].y < 0 else -hit[1]
    w = near_weight(p, on[0], on[1])
    fr = frame_on(n)
    c = p + n * 0.014
    box(F, c, (0.024, 0.0125, 0.037), fr, w, BLACK, 0.005, 0.92)
    box(F, c + n * 0.0125 + fr @ Vector((0, 0, 0.006)), (0.017, 0.0015, 0.02), fr, w, GLOSS, 0.001)
    for k in range(4):
        box(F, c + n * 0.0145 + fr @ Vector((0, 0, -0.004 + 0.007 * k)), (0.013, 0.0008, 0.0012), fr, w, BLACK, 0.0005)
    a, f = crowd.tube([c + fr @ Vector((0.013, 0, h)) for h in (0.034, 0.045, 0.085)], [0.0045, 0.0035, 0.003], 8)
    F.add(a, [w] * len(a), f, flat(f), BLACK, PLAIN)
    # The badge: a plain shield.
    hit = tree.ray_cast(Vector((-0.085, -1, ch + 0.095)), Vector((0, 1, 0)), 2)
    p, n = hit[0], hit[1] if hit[1].y < 0 else -hit[1]
    w, fr = near_weight(p, on[0], on[1]), frame_on(n)
    shape = [(-0.018, 0.02), (-0.009, 0.023), (0, 0.0215), (0.009, 0.023), (0.018, 0.02), (0.0175, -0.004), (0.011, -0.017), (0, -0.025), (-0.011, -0.017), (-0.0175, -0.004)]
    rings = [[p + fr @ Vector((x * k, d, z * k)) for x, z in shape] for k, d in ((1, 0.0), (1, 0.003), (0.86, 0.0045), (0.8, 0.0035))]
    s = len(shape)
    c = [q for ring in rings for q in ring]
    f = [[j * s + i, j * s + (i + 1) % s, (j + 1) * s + (i + 1) % s, (j + 1) * s + i] for j in range(3) for i in range(s)] + [[3 * s + i for i in range(s)]]
    n0 = (c[f[-1][1]] - c[f[-1][0]]).cross(c[f[-1][2]] - c[f[-1][0]])
    if n0.dot(n) < 0:
        f = [x[::-1] for x in f]
    hard(F, c, f, w, METAL)


# ---- The cap.
def cap(F, got):
    head = got["body"]
    face = [p for p, w in zip(head["co"], head["w"]) if w.get("Head", 0) > 0.9]
    eyes = [p for p in got["eyes"]["co"] if p.x > 0]
    ez = sum(p.z for p in eyes) / len(eyes)
    top = max(p.z for p in face)
    base = ez + 0.044  # the band's lower edge, on the forehead
    ring = [p for p in face if abs(p.z - base - 0.01) < 0.012]
    c = Vector((0, (min(p.y for p in ring) + max(p.y for p in ring)) / 2, base))
    rx, ry = max(abs(p.x) for p in ring) + 0.0075, (max(p.y for p in ring) - min(p.y for p in ring)) / 2 + 0.0075
    lean = Matrix.Rotation(math.radians(3), 3, "X")  # its front lower
    seg = 56
    high = top - base

    def ringed(z, k, dy=0.0, lift=0.0, sink=0.0):
        """A ring round the head at `z` over the band's edge, `k` times the head's size; `lift` higher in front, `sink` lower behind."""
        out = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            x, y = math.cos(a), math.sin(a)
            fwd = max(0.0, -y)
            out.append(c + lean @ Vector((rx * k * x, ry * k * y + dy, z + lift * fwd ** 1.6 - sink * max(0.0, y))))
        return out

    hb = {"Head": 1.0}

    def loft(rings, slot, uv=None):
        co = [p for r in rings for p in r]
        faces = [[j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i] for j in range(len(rings) - 1) for i in range(seg)]
        F.add(co, [hb] * len(co), faces, flat(faces), slot(faces) if callable(slot) else slot, PLAIN)

    bh = 0.04
    # The band: chequered, two rows, its lower edge turned in.
    loft([ringed(0.004, 0.93), ringed(0.0, 0.985), ringed(0.001, 1.0)], TOP)
    rows = [ringed(0.001, 1.0), ringed(bh * 0.5, 1.004), ringed(bh, 1.008)]
    for j in range(2):
        two = rows[j] + rows[j + 1]
        for want, slot in ((0, CHECK), (1, TOP)):
            f = [[i, (i + 1) % seg, seg + (i + 1) % seg, seg + i] for i in range(seg) if (i // 2 + j) % 2 == want]
            F.add(two, [hb] * len(two), f, flat(f), slot, PLAIN)
    # The crown: out from a piping over the band, higher in front, a rounded edge, the top a little hollow with its seam.
    crown = [(bh, 1.008, 0, 0, 0), (bh + 0.002, 1.022, 0, 0, 0), (bh + 0.006, 1.026, 0, 0.001, 0), (bh + 0.016, 1.07, -0.001, 0.005, 0.001), (bh + 0.03, 1.15, -0.003, 0.012, 0.003), (bh + 0.041, 1.215, -0.005, 0.018, 0.005),
             (bh + 0.047, 1.245, -0.006, 0.021, 0.006), (bh + 0.052, 1.248, -0.006, 0.023, 0.006), (bh + 0.056, 1.235, -0.006, 0.024, 0.006), (bh + 0.058, 1.2, -0.006, 0.024, 0.006), (bh + 0.056, 1.02, -0.005, 0.02, 0.005),
             (bh + 0.054, 0.7, -0.004, 0.013, 0.003), (bh + 0.054, 0.35, -0.002, 0.006, 0.001), (bh + 0.054, 0.02, 0, 0, 0)]
    room = high + 0.012 - (bh + 0.054)  # the top clear of the skull
    grow = max(0.0, room)
    loft([ringed(z + grow * smooth((z - bh) / 0.05), k, dy, l, s) for z, k, dy, l, s in crown], TOP)
    # The peak: from the band's edge ahead, out and down, glossy, curved across.
    n, m = 28, 6
    span = math.radians(66)
    upper, lower = [], []
    for i in range(n + 1):
        u = 2 * i / n - 1
        a = -math.pi / 2 + u * span
        deep = 0.047 * (1 - abs(u) ** 2.4) + 0.001
        for j in range(m + 1):
            v = j / m
            p = Vector((rx * 1.004 * math.cos(a), ry * 1.004 * math.sin(a), 0.003))
            q = p + Vector((math.cos(a) * 0.55, math.sin(a), 0)).normalized() * deep * v
            q.z -= (0.3 * v + 0.22 * v * v) * deep + 0.004 * u * u * v
            upper.append(c + lean @ q)
            lower.append(c + lean @ (q + Vector((0, 0, -0.0028))))
    k = (n + 1) * (m + 1)
    ix = lambda i, j: i * (m + 1) + j
    faces = [[ix(i, j), ix(i, j + 1), ix(i + 1, j + 1), ix(i + 1, j)] for i in range(n) for j in range(m)]
    nn = (upper[faces[0][1]] - upper[faces[0][0]]).cross(upper[faces[0][2]] - upper[faces[0][0]])
    if nn.z < 0:
        faces = [f[::-1] for f in faces]
    F.add(upper, [hb] * k, faces, flat(faces), GLOSS, PLAIN)
    F.add(lower, [hb] * k, [f[::-1] for f in faces], flat(faces), BLACK, PLAIN)
    rim = [upper[ix(i, m)].lerp(lower[ix(i, m)], 0.5) for i in range(n + 1)]
    co, f = crowd.tube(rim, 0.0023, 6)
    F.add(co, [hb] * len(co), f, flat(f), GLOSS, PLAIN)
    # The strap over the peak, a button at each end.
    strap = [c + lean @ Vector((rx * 1.03 * math.cos(a), ry * 1.03 * math.sin(a), 0.0075)) for a in [-math.pi / 2 + math.radians(74) * (2 * i / 24 - 1) for i in range(25)]]
    co, f = crowd.tube(strap, 0.0042, 6)
    F.add(co, [hb] * len(co), f, flat(f), GLOSS, PLAIN)
    for q in (strap[0], strap[-1]):
        d = Vector((q.x, q.y - c.y, 0)).normalized()
        co, f = crowd.tube([q, q + d * 0.004, q + d * 0.006], [0.0065, 0.0065, 0.003], 12)
        F.add(co, [hb] * len(co), f, flat(f), METAL, PLAIN)
    # A plain badge in the middle of the front.
    q = c + lean @ Vector((0, -ry * 1.012, bh * 0.62))
    co, f = crowd.tube([q, q + Vector((0, -0.003, 0)), q + Vector((0, -0.0045, 0))], [0.0135, 0.0135, 0.008], 16)
    F.add(co, [hb] * len(co), f, flat(f), METAL, PLAIN)

    def inside(p):
        """How far a point is over the band's edge, and how far out against the band."""
        q = lean.transposed() @ (p - c)
        return q.z, math.hypot(q.x / rx, q.y / ry)

    return inside


def tuck(F, inside):
    """The hair under the cap goes; what comes out from under it is pressed to the head there."""
    hair = [n for n in range(len(F.faces)) if F.slot[n] == HAIR and F.layer[n] >= 16]
    gone = {n for n in hair if all(inside(F.co[i])[0] > 0.004 for i in F.faces[n])}
    for i in {i for n in hair if n not in gone for i in F.faces[n]}:
        z, r = inside(F.co[i])
        k = smooth((z + 0.022) / 0.022)
        if k and r > 0.965:
            to = 0.965 / r
            p = F.co[i]
            mid = getattr(tuck, "mid")
            F.co[i] = Vector((p.x * (1 + (to - 1) * k), mid.y + (p.y - mid.y) * (1 + (to - 1) * k), p.z))
    return gone


def moustache(F, got):
    """Over the upper lip: hairs from the eyebrows' picture, laid on the face in three layers."""
    head = got["body"]
    skin = BVHTree.FromPolygons([p[:] for p in head["co"]], head["faces"])
    eyes = [p for p in got["eyes"]["co"] if p.x > 0]
    ez = sum(p.z for p in eyes) / len(eyes)
    face = [p for p, w in zip(head["co"], head["w"]) if w.get("Head", 0) > 0.9]
    tip = min((p for p in face if abs(p.x) < 0.01 and p.z < ez), key=lambda p: p.y)

    def ahead(x, z):
        hit = skin.ray_cast(Vector((x, tip.y - 0.1, z)), Vector((0, 1, 0)), 0.4)
        return hit[0], hit[1]

    k = (max(p.z for p in face) - ez) / 0.115  # this head against a middling one
    z0, z1 = tip.z - 0.0125 * k, tip.z - 0.0245 * k  # from under the nose to over the lip
    # Two halves, each half of a brow's picture turned upside down enough to droop: thick in the middle, thin at the corner of the mouth.
    from crowd_layout import skin_place, SKIN_LAYER
    nu, nv, half = 10, 4, 0.029 * k
    for sg in (1, -1):
        for lay in range(3):
            co, faces, uv = [], [], []
            for i in range(nu + 1):
                u = i / nu
                x = sg * (0.0005 + half * u)
                hi = z0 - 0.0005 - 0.004 * u - 0.011 * u ** 2.5 + 0.0012 * lay
                lo = z1 + 0.0015 - 0.012 * u ** 2.2 - 0.0008 * lay
                for m in range(nv + 1):
                    v = m / nv
                    p, n = ahead(x, lo + (hi - lo) * v)
                    n = n if n.y < 0 else -n
                    co.append(p + n * (0.0009 + 0.0011 * lay) * (1.2 - 0.7 * u))
                    # The picture's upper brow: its thick end at u 0.03, its thin one at 0.93; its middle follows the brow's arch.
                    bu = 0.05 + 0.5 * u + 0.04 * lay
                    mid = 0.6 + 0.055 * math.sin(math.pi * min(1.0, bu / 0.9))
                    uv.append((bu, mid + (v - 0.5) * 0.12 + 0.012))
            faces = [[i * (nv + 1) + k, (i + 1) * (nv + 1) + k, (i + 1) * (nv + 1) + k + 1, i * (nv + 1) + k + 1] for i in range(nu) for k in range(nv)]
            if sg < 0:
                faces = [f[::-1] for f in faces]
            F.add(co, [{"Head": 1.0}] * len(co), faces, [skin_place([uv[i] for i in f], "brow") for f in faces], HAIR, SKIN_LAYER["mid_m"])


def uniform(look, F, got, T):
    """All of it on F; gives the letters apart, by how far they stand off (the lighter mesh of the vest needs more)."""
    layer = CLOTH["jumper"][0]
    tree, on, belt, a, b, hidden = vest(F, T, layer)
    top = T["Neck"].z
    belt_and_gear(F, T, tree, on, belt)
    radio_and_badge(F, T, tree, on)
    inside = cap(F, got)
    tuck.mid = Vector((0, sum(p.y for p in got["eyes"]["co"]) / len(got["eyes"]["co"]) + 0.09, 0))
    gone = tuck(F, inside)
    gone |= hidden
    keep = [n for n in range(len(F.faces)) if n not in gone]
    for part in ("faces", "uv", "slot", "layer"):
        setattr(F, part, [getattr(F, part)[n] for n in keep])
    if look == "officer_b":
        moustache(F, got)

    def text(off):
        t = crowd.Mesh()
        letters(t, tree, on, (0.0, (b + BAND_W / 2 + top - 0.075) / 2 + 0.004), 0.25, True, off)
        letters(t, tree, on, (-0.085, b + BAND_W / 2 + 0.021), 0.092, False, off)
        return t

    return text


def part(F, vest_):
    """Only the vest, or all but it."""
    out = crowd.Mesh()
    ns = [n for n in range(len(F.faces)) if (F.slot[n] in (HIVIS, REFLECT)) == vest_]
    ids = sorted({i for n in ns for i in F.faces[n]})
    at = {i: k for k, i in enumerate(ids)}
    out.co, out.w = [F.co[i].copy() for i in ids], [F.w[i] for i in ids]
    out.faces = [[at[i] for i in F.faces[n]] for n in ns]
    out.uv, out.slot, out.layer = ([x[n] for n in ns] for x in (F.uv, F.slot, F.layer))
    return out


def joined(o, F, name):
    """`o` with the pieces of F added."""
    t = crowd.build(name + "_text", F)
    crowd.select(o)
    t.select_set(True)
    bpy.ops.object.join()
    return o


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=os.path.join(HERE, ".bin", "mpfb_pack", "data"))
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--out", default=os.path.join(ROOT, "web/public/models/officers.glb"))
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    pack = os.path.abspath(a.pack)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    T = skeleton()
    meshes = []
    for look in a.only or LOOKS:
        got, S, tips = crowd.person(look, pack)
        size = crowd.fit(got, S, tips, T, "police")
        alive = crowd.face_of(look, got, pack, size, "police")
        made = []
        for fine in (1, 0):  # near the eye; and for its lighter copy, whose boots are simple from the start
            mine = copy.deepcopy(got)
            F = crowd.dress(look, mine, pack, T, fine)
            if fine:
                alive.mouth_in(F)
            F.slot = [BLACK if s == crowd.TYRE else s for s in F.slot]  # the socks: here that slot is the peak's
            text = uniform(look, F, mine, T)
            made.append(F)
        near = crowd.build(look, made[0])
        full = crowd.tris(near)
        # The lighter mesh keeps the vest as it is: thinned, its bands melt into the rest.
        mid = joined(crowd.lighter(crowd.build(look + "_rest", part(F, False)), look + "_mid", MID_TRIS), part(F, True), look + "_mid")
        mid = joined(mid, text(0.002), look + "_mid")
        near = joined(near, text(0.002), look)
        for ob, name, face in ((near, look, dict(face=alive)), (mid, look + "_mid", {})):
            meshes.append((name, dict(kind="police", bones=BONES, joints=crowd.limbs(T), **face), crowd.arrays(ob, crowd.shade(ob, set()), BONES)))
        print(f"LOOK {look}: {full} triangles, near {crowd.tris(near)}, mid {crowd.tris(mid)}, points {len(meshes[-2][2][0])}, size {size:.3f}, tall {max(p.z for p in got['body']['co']):.3f}")
        for ob in list(bpy.data.objects):
            bpy.data.objects.remove(ob, do_unlink=True)
    crowd.write(a.out, meshes)
    print("WROTE %s %.0f KB" % (a.out, os.path.getsize(a.out) / 1024))


if __name__ == "__main__":
    main()
