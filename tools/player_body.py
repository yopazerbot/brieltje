"""The body and the skeleton of the players' figure (tools/player.py).

The body is the villagers' sculpted public domain man (tools/assets/people/body_male.glb, Blender Studio's Human Base
Meshes, CC0) or, with BRIEL_BODY=woman, their woman (body_female.glb, the same bundle), scaled to the game's height, in
the A pose it comes in. The skeleton has the bone names and the bone axes
of the figure the game animates (web/src/net/swat.ts: the rig of Quaternius' SWAT character, CC0), but a person's own
proportions: the joints are the sculpt's, fingers and toes included. Blender axes: x its left, -y ahead, z up, metres.
"""
import heapq
import json
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
# Which body: "man" or "woman" (the environment's BRIEL_BODY; tools/player.py --body sets it). Each is its own sculpt
# with its own joints; the woman's is scaled to the man's leg length, so both stand and stride alike.
BODY = os.environ.get("BRIEL_BODY", "man")
SCALE = 1.085 if BODY == "woman" else 1.06  # the man's sculpt is 1.685 m (his eyes 1.667 m up), the woman's 1.641 m
SIDES = (("L", 1), ("R", -1))
FINGERS = ("Thumb", "Index", "Middle", "Ring", "Pinky")

# The sculpt's joints, as measured for the villagers (tools/villagers.py JOINTS), his left side; m before SCALE.
JOINTS = dict(
    Body=(0, -0.005, 0.89), Hips=(0, 0.0, 0.92), Abdomen=(0, 0.0, 1.0), Torso=(0, 0.005, 1.12), Chest=(0, 0.01, 1.27), Neck=(0, 0.012, 1.43), Head=(0, 0.0, 1.50),
    Shoulder=(0.03, 0.0, 1.395), UpperArm=(0.17, 0.01, 1.378), LowerArm=(0.293, -0.002, 1.077), Wrist=(0.377, -0.067, 0.877),
    UpperLeg=(0.088, -0.005, 0.875), LowerLeg=(0.129, 0.0, 0.48), Ankle=(0.176, 0.045, 0.08), Ball=(0.217, -0.075, 0.025), ToeTip=(0.236, -0.134, 0.015))
if BODY == "woman":  # tools/villagers.py JOINTS "female", the spine's joints placed as the man's are along his
    JOINTS = dict(
        Body=(0, -0.005, 0.865), Hips=(0, 0.0, 0.895), Abdomen=(0, 0.0, 0.973), Torso=(0, 0.005, 1.09), Chest=(0, 0.01, 1.236), Neck=(0, 0.01, 1.39), Head=(0, 0.0, 1.46),
        Shoulder=(0.028, 0.0, 1.355), UpperArm=(0.163, 0.012, 1.335), LowerArm=(0.24, 0.02, 1.055), Wrist=(0.347, -0.04, 0.84),
        UpperLeg=(0.084, 0.0, 0.853), LowerLeg=(0.103, 0.0, 0.468), Ankle=(0.125, 0.035, 0.08), Ball=(0.152, -0.085, 0.025), ToeTip=(0.165, -0.146, 0.015))
# The body from MPFB (tools/people_mpfb.py), when it is there: at the game's size already, its own joints, and the fit of
# its head to the head the helmet was made round. BRIEL_SOURCE=sculpt: the sculpted body as before.
MPFB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "people", f"mpfb_{BODY}.npz")
FIT = None
EXTRA = {}
if os.environ.get("BRIEL_SOURCE") != "sculpt" and os.path.exists(MPFB):
    _d = np.load(MPFB)
    SCALE = 1.0
    JOINTS = {b: tuple(q) for b, q in json.loads(str(_d["joints"])).items()}
    FIT = json.loads(str(_d["fit"]))
PARENT = dict(Body="Root", Hips="Body", Abdomen="Hips", Torso="Abdomen", Chest="Torso", Neck="Chest", Head="Neck", Shoulder="Chest", UpperArm="Shoulder",
              LowerArm="UpperArm", Wrist="LowerArm", UpperLeg="Body", LowerLeg="UpperLeg", Ankle="LowerLeg", Foot="Root", Toe="Foot")


def load():
    """The sculpt's parts: {name: (points as an array, faces)}, scaled."""
    if FIT:
        d = np.load(MPFB)
        out = {}
        for name in ("Body", "Eyes", "Brows", "Lashes"):
            sizes, loops = d[name + "_sizes"], d[name + "_loops"]
            at = np.concatenate([[0], np.cumsum(sizes)])
            out[name] = (d[name + "_co"].astype(float), [tuple(int(i) for i in loops[at[k]:at[k + 1]]) for k in range(len(sizes))])
            EXTRA[name] = dict(uv=d[name + "_uv"], mats=d[name + "_mats"], names=[str(x) for x in d[name + "_names"]])
        return out
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "assets", "people", "body_female.glb" if BODY == "woman" else "body_male.glb"))
    out = {}
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type == "MESH":
            m = o.matrix_world
            out[o.name.split(".")[0]] = (np.array([(m @ v.co)[:] for v in o.data.vertices]) * SCALE, [tuple(p.vertices) for p in o.data.polygons])
    for o in [o for o in bpy.data.objects if o not in before]:
        bpy.data.objects.remove(o, do_unlink=True)
    return out


def finger_joints(co, faces, wrist):
    """The joints of his left hand, found on the mesh: each finger's tip, and the middles of the rings round the finger at
    a phalanx's distances from it. {finger: [knuckle, middle, last, tip]}"""
    near = {i for i in range(len(co)) if co[i][0] > 0.3 * SCALE and co[i][2] < wrist.z + 0.03}
    nb = {i: {} for i in near}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            if a in near and b in near:
                d = float(np.linalg.norm(co[a] - co[b]))
                nb[a][b] = nb[b][a] = d

    def walk(src, most=1e9):
        dist = {src: 0.0}
        q = [(0.0, src)]
        while q:
            d, i = heapq.heappop(q)
            if d > dist[i] or d > most:
                continue
            for j, e in nb[i].items():
                if d + e < dist.get(j, 1e9):
                    dist[j] = d + e
                    heapq.heappush(q, (d + e, j))
        return dist

    start = min(near, key=lambda i: np.linalg.norm(co[i] - np.array(wrist)))
    far = walk(start)
    tips = []
    for i in sorted(far, key=far.get, reverse=True):  # a tip: further than all round it, well away from the others
        if all(far[i] >= far.get(j, 0) for j in nb[i]) and all(np.linalg.norm(co[i] - co[t]) > 0.018 for t in tips):
            # On a finger the ring 2.8 cm from the tip lies well behind it; round a high spot in the palm it lies about it.
            ring = [co[j] for j, x in walk(i, 0.035).items() if abs(x - 0.028) < 0.0035]
            if FIT and (not ring or np.linalg.norm(np.mean(ring, axis=0) - co[i]) < 0.0165):
                continue
            tips.append(i)
        if len(tips) == 5:
            break
    # From front to back: index, middle, ring, little finger. The thumb: the sculpt's points furthest forward; the MPFB
    # bodies hold theirs beside the palm, its tip the highest of the five (taken for the most forward one until 23 Dec
    # 2026: each finger's bones then moved its neighbour, and her hands came out mangled).
    tips.sort(key=lambda i: co[i][1])
    if FIT:
        tips.sort(key=lambda i: -co[i][2])
        tips[1:] = sorted(tips[1:], key=lambda i: co[i][1])
    out = {}
    for name, t in zip(FINGERS, tips):
        d = walk(t, 0.13)

        def ring(r):
            pts = [co[i] for i, x in d.items() if abs(x - r) < 0.0035]
            return Vector(np.mean(pts, axis=0)) if pts else None

        tip = Vector(co[t])
        k = dict(Thumb=(0.031, 0.062), Pinky=(0.025, 0.045)).get(name, (0.028, 0.053))
        last, mid = ring(k[0]), ring(k[1])
        span = 0.045 if name == "Thumb" else 0.036 if name == "Pinky" else 0.044
        knuckle = mid + (mid - last).normalized() * span
        out[name] = [knuckle.lerp(Vector(wrist), 0.08), mid, last, tip]
    return out


def skeleton(parts):
    """Where every joint is in the sculpt's pose: {bone: Vector} for the bones the game uses (names as its loader gives them)."""
    J = {}
    for b, p in JOINTS.items():
        p = Vector(p) * SCALE
        if b in ("Body", "Hips", "Abdomen", "Torso", "Chest", "Neck", "Head"):
            J[b] = p
        else:
            for s, g in SIDES:
                J[b + s] = Vector((p.x * g, p.y, p.z))
    J["Root"] = Vector((0, 0, 0))
    co, faces = parts["Body"]
    hand = finger_joints(co, faces, J["WristL"])
    for f, js in hand.items():
        for n, p in enumerate(js[:3] if f == "Thumb" else js[:3]):
            for s, g in SIDES:
                J[f"{f}{n + 1}{s}"] = Vector((p.x * g, p.y, p.z))
        for s, g in SIDES:
            J[f"{f}Tip{s}"] = Vector((js[3].x * g, js[3].y, js[3].z))
    for s, _ in SIDES:
        J["Foot" + s] = J["Ankle" + s].copy()
        J["Toe" + s] = J["Ball" + s].copy()
    return J


def parent_of(b):
    if b == "Root":
        return None
    if b[-1] in "LR" and b[:-1] in PARENT:
        p = PARENT[b[:-1]]
        return p if p in ("Root", "Body", "Chest") else p + b[-1]
    for f in FINGERS:
        if b.startswith(f):
            n = int(b[len(f)])
            return f"Wrist{b[-1]}" if n == 1 else f"{f}{n - 1}{b[-1]}"
    return PARENT[b]


def bones(J):
    """The bones in an order with parents first."""
    names = [b for b in J if not b.startswith(("Ball", "ToeTip")) and "Tip" not in b]
    out = []
    while names:
        for b in list(names):
            p = parent_of(b)
            if p is None or p in out:
                out.append(b)
                names.remove(b)
    return out


def ends(J):
    """Each bone's far end, for its direction and for the bone heat."""
    E = dict(Root=J["Body"], Body=J["Hips"], Hips=J["Abdomen"], Abdomen=J["Torso"], Torso=J["Chest"], Chest=J["Neck"], Neck=J["Head"], Head=J["Head"] + Vector((0, 0, 0.19)))
    for s, _ in SIDES:
        E.update({"Shoulder" + s: J["UpperArm" + s], "UpperArm" + s: J["LowerArm" + s], "LowerArm" + s: J["Wrist" + s], "Wrist" + s: J["Middle1" + s],
                  "UpperLeg" + s: J["LowerLeg" + s], "LowerLeg" + s: J["Ankle" + s], "Ankle" + s: J["Ankle" + s] + Vector((0, 0, -0.02)), "Foot" + s: J["Ball" + s], "Toe" + s: J["ToeTip" + s]})
        for f in FINGERS:
            E[f + "1" + s], E[f + "2" + s], E[f + "3" + s] = J[f + "2" + s], J[f + "3" + s], J[f + "Tip" + s]
    return E


def heat_weights(co, faces, J):
    """Each point's weights by the bones, by Blender's bone heat: a list of {bone: weight} (at most four)."""
    E = ends(J)
    me = bpy.data.meshes.new("heat")
    me.from_pydata([tuple(p) for p in co], [], faces)
    me.update()
    body = bpy.data.objects.new("heat", me)
    bpy.context.scene.collection.objects.link(body)
    arm = bpy.data.armatures.new("heat")
    rig = bpy.data.objects.new("heat_rig", arm)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    skip = ("Root", "Ankle")
    for b in bones(J):
        if b.startswith(skip):
            continue
        eb = arm.edit_bones.new(b)
        eb.head, eb.tail = J[b], E[b]
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    names = {g.index: g.name for g in body.vertex_groups}
    out = []
    for v in body.data.vertices:
        w = sorted(((g.weight, names[g.group]) for g in v.groups if g.weight > 1e-3), reverse=True)[:4]
        t = sum(x for x, _ in w) or 1.0
        out.append({b: x / t for x, b in w})
    bpy.data.objects.remove(body, do_unlink=True)
    bpy.data.objects.remove(rig, do_unlink=True)
    empty = sum(1 for w in out if not w)
    if empty:
        print("bone heat: points without a weight:", empty)
    return out


def old_axes(path):
    """The world rotation of every bone of the SWAT rig as it stands (arms out, palms down): {bone: Quaternion}, Blender axes."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == "ARMATURE")
    out = {b.name.replace(".", ""): ((arm.matrix_world @ b.matrix_local).to_quaternion(), (arm.matrix_world @ b.matrix_local).translation.copy()) for b in arm.data.bones}
    return out, arm, new


def mesh_object(name, co, faces, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in co], [], [tuple(int(i) for i in f) for f in faces])
    me.update()
    if smooth:
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o
