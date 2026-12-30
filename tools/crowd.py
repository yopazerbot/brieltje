"""The villagers seen close by: people made with MPFB, dressed, on the villagers' own skeletons.

    blender -b -P tools/crowd.py -- [--horde | --kit] [--pack tools/.bin/mpfb_pack/data] [--only man_jacket ...] [--out web/public/models/crowd.glb]

world/villagers.ts draws the villagers of tools/villagers.py: seven kinds, each on its own skeleton with its own clips.
This makes the people that stand in for them near the eye on Medium and up (world/crowd.ts): a body, a photographed skin,
eyes, hair and clothes from MPFB (MakeHuman for Blender, GPL; what it makes is CC0) and the MakeHuman system assets (CC0;
the unpacked `makehuman_system_assets_cc0.zip`, not in the repository, see tools/people_mpfb.py). Their shoes are our own
(tools/shoe_form.py), laid where MakeHuman's pair was, the trousers' hems falling over them (tools/shod.py).

As a crowd is made in big games: a few people (LOOKS), all on the shared movements, sharing one stack of pictures
(tools/crowd_maps.py), each villager coloured by its own row of the palette. Every look:
1. MPFB makes the person and fits the clothes; what the clothes hide is left out.
2. It is laid on the kind's skeleton in web/public/models/villagers.glb: each bone's part is turned, stretched and moved
   from MPFB's joint to ours (`fit`), the fingers a little bent, and its weights gathered on our 22 bones.
3. What one villager has and another hasn't is made round it (a knitted hat over this very hair, a scarf, glasses) or
   taken from the villagers' own figure (the bag, the umbrella, the stick, the bike and the helmet).
4. Each point's own shade (what of the sky it sees) is worked out; the mesh is written twice: `<look>` and `<look>_mid`.

With --horde it makes the zombies' people in the same way (HORDE, web/src/world/horde.ts), on the skeletons in
web/public/models/zombies.glb, without the things of step 3. With --kit the young footballers (KIT, crowd_kit.glb,
world/footballLife.ts): a shirt, shorts cut from trousers and made wider, bare knees and knitted socks (`kit`).

Each corner carries: uv (its place in its picture), uv1 (colour slot + 16 * group as tools/villagers.py has them, 31 for a
colour of its own; the picture's number, -1 for none), and the shade in the vertex colour's alpha-less red.
"""
import argparse
import copy
import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, HERE)
import bike_helmet  # noqa: E402
import cloth_draped  # noqa: E402
import cloth_form  # noqa: E402
import cloth_net  # noqa: E402
import face_life  # noqa: E402
import hair_cuts  # noqa: E402
import hand_form  # noqa: E402
import shod  # noqa: E402
from crowd_layout import CLOTH, FIXED, HAIR_AT, HANDS, KIT_AT, KNIT, KNIT_TALL, NAIL_AT, PLAIN, SHIRT_OF, SHOE_AT, SKIN_LAYER, hand_place, skin_place  # noqa: E402

SKIN, HAIR, TOP, BOTTOM, SHOES, ACC, ACC2, LEGS, FRAME, WHITE, DARK, METAL, TYRE, LEATHER, LIPS, SOLE = range(16)
UMB, BAG, HAT, SCARF, SPECS = 1, 2, 3, 4, 5
UNDER_HAT = 9  # hair that a hat covers: gone while the hat is worn (world/crowd.ts)
SIDES = (("L", "l", 1), ("R", "r", -1))

M = dict(gender=1.0, age=0.5, muscle=0.55, weight=0.5, proportions=0.5, height=0.5, cupsize=0.5, firmness=0.5)
W = dict(M, gender=0.0, muscle=0.45, weight=0.45, proportions=0.65)
# look: (kind, MPFB's sliders, skin, clothes, shoes, hair: a cut of tools/hair_cuts.py, or one of MakeHuman's by its own name)
LOOKS = {
    "man_jacket": ("man", dict(M, age=0.62, weight=0.56), "mid_m", "jacket", "derby", "parted"),
    "man_shirt": ("man", dict(M, age=0.5, muscle=0.6), "young_m", "shirt", "boot", "cropped"),
    "man_jumper": ("man", dict(M, age=0.45, weight=0.45), "young_m", "jumper", "sneaker", "swept"),
    "woman_jacket": ("woman", dict(W, age=0.45), "young_f", "jacket", "boot", "pony"),
    "woman_jumper": ("woman", dict(W, age=0.58, weight=0.52), "mid_f", "jumper", "sneaker", "long"),
    "woman_skirt": ("woman", dict(W, age=0.6), "mid_f", "skirt", "derby", "bob"),
    "elder_suit": ("elder", dict(M, age=0.9, muscle=0.4, weight=0.62), "old_m", "suit", "derby", "thin"),
    "elder_jacket": ("elder", dict(W, age=0.88, weight=0.6), "old_f", "jacket", "derby", "set"),
    "teen_jumper": ("teen", dict(M, age=0.38, muscle=0.45, weight=0.38, height=0.6), "young_m", "jumper", "sneaker", "mop"),
    "teen_stripes": ("teen", dict(W, age=0.38, weight=0.38, height=0.7), "young_f", "stripes", "sneaker", "wavy"),
    "child_jumper": ("child", dict(M, age=0.14, gender=0.6, muscle=0.5), "young_m", "jumper", "sneaker", "mop"),
    "child_jacket": ("child", dict(W, age=0.14, gender=0.3, muscle=0.5), "young_f", "jacket", "sneaker", "pony"),
    "cyclist_jacket": ("cyclist", dict(M, age=0.55), "mid_m", "jacket", "sneaker", "crew"),
}
# The zombies of tools/zombies.py the same way, on their own skeletons (web/public/models/zombies.glb): shabby, no wounds.
HORDE = {
    "zombie_shirt": ("shirt", dict(M, age=0.6, weight=0.3, muscle=0.35), "dead", "suit", "derby", "thin"),
    "zombie_hoodie": ("hoodie", dict(M, age=0.42, weight=0.32, muscle=0.4), "dead", "jumper", "sneaker", "mop"),
    "zombie_overall": ("overall", dict(M, age=0.75, weight=0.68), "dead", "work", "boot", "thin"),
    "zombie_farmer": ("farmer", dict(M, age=0.8, weight=0.95, muscle=0.4), "dead", "stripes", "boot", "crew"),
    "zombie_big": ("big", dict(M, age=0.6, weight=0.72, muscle=0.95), "dead", "jacket", "boot", "crew"),
}
# The young footballers: the same people in a kit (`kit`), for a figure whose colours name its socks' (villagers.ts lookOf).
KIT = {
    "child_kit_a": ("child", dict(M, age=0.14, gender=0.6, muscle=0.5), "young_m", "kit", "sneaker", "mop"),
    "child_kit_b": ("child", dict(W, age=0.14, gender=0.3, muscle=0.5), "young_f", "kit", "sneaker", "pony"),
    "child_kit_c": ("child", dict(M, age=0.15, gender=0.6, muscle=0.5, weight=0.42), "young_m", "kit", "sneaker", "crew"),
    "teen_kit_a": ("teen", dict(M, age=0.38, muscle=0.5, weight=0.4, height=0.6), "young_m", "kit", "sneaker", "cropped"),
    "teen_kit_b": ("teen", dict(W, age=0.38, weight=0.4, height=0.7), "young_f", "kit", "sneaker", "pony"),
}
EVERY = {**LOOKS, **HORDE, **KIT}
FEET = "shoes05"  # MakeHuman's pair that says where the feet are
BROW = "eyebrow001"  # everyone's: the one whose picture is in the stack (another's shape lies beside it: half of the villagers had one brow or none)
BROAD = {"big": 1.3, "overall": 1.06, "farmer": 1.04}  # how much broader than its own height asks for a trunk is
HEAD = {"child": 1.13, "teen": 1.05, "big": 1.16}  # how much bigger a head is made: a child's is a larger part of it
NEAR_TRIS, MID_TRIS = 12300, 2950  # a zombie near by, anyone further off: without the hair of tools/hair_cuts.py
MOST, MOST_HORDE = (19500, 4200), (17000, 4200)  # with it: a game draws dozens of zombies near by
# How many triangles the parts of a villager near by get: its clothes; its head, neck and other bare skin; its hands, with its
# socks and what it may carry or wear on its head. Thinned as one, by how flat a place is while it stands with its arms down,
# the clothes got what the rest left: 45 triangles for an upper arm, and none where the elbow bends. In a run the shoulders
# were square and the sleeves folded like paper, while the head had half of all.
CLOTH_TRIS, SKIN_TRIS, SMALL_TRIS = 3500, 5400, 2300
ASSET_TRIS = 2600, 850  # what MakeHuman's own hair has of a figure's, where a cut begins with it: most of that goes
# The bone of ours each of MPFB's belongs to (its share, for one between two).
TO = {"Root": {"Hips": 1}, "pelvis": {"Hips": 1}, "spine_01": {"Hips": 0.35, "Spine": 0.65}, "spine_02": {"Spine": 0.6, "Chest": 0.4}, "spine_03": {"Chest": 1},
      "neck_01": {"Neck": 1}, "head": {"Head": 1}}
for S_, s_, _ in SIDES:
    TO.update({f"clavicle_{s_}": {"Clavicle" + S_: 1}, f"upperarm_{s_}": {"UpperArm" + S_: 1}, f"lowerarm_{s_}": {"LowerArm" + S_: 1}, f"hand_{s_}": {"Hand" + S_: 1},
               f"thigh_{s_}": {"UpperLeg" + S_: 1}, f"calf_{s_}": {"LowerLeg" + S_: 1}, f"foot_{s_}": {"Foot" + S_: 1}, f"ball_{s_}": {"Toe" + S_: 1}})
BONES = ["Root", "Hips", "Spine", "Chest", "Neck", "Head"] + [b + S for S in "LR" for b in ("Clavicle", "UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot", "Toe")]


def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


class Mesh:
    """Points with weights by our bones' names; faces with their corners' uv, slot + 16 * group and picture."""

    def __init__(self):
        self.co, self.w, self.faces, self.uv, self.slot, self.layer, self.nor = [], [], [], [], [], [], {}  # `nor`: of points that have a normal of their own

    def add(self, co, w, faces, uv, slot, layer, group=0):
        n = len(self.co)
        self.co += [Vector(p) for p in co]
        self.w += w
        for i, f in enumerate(faces):
            self.faces.append([n + v for v in f])
            self.uv.append(uv[i])
            self.slot.append((slot[i] if isinstance(slot, list) else slot) + 16 * group)
            self.layer.append(layer[i] if isinstance(layer, list) else layer)


# ---- The villagers' own figures: their joints, and what is taken over from them.
def horde():
    """The zombies' joints by our bones' names; their feet have no toes, so those are put straight ahead."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "web/public/models/zombies.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    out = {}
    for rig in [o for o in new if o.type == "ARMATURE"]:
        T = {b.name.replace(".", "").replace("Shoulder", "Clavicle"): rig.matrix_world @ b.head_local for b in rig.data.bones}
        for s, _, sg in SIDES:
            T["Toe" + s] = T["Foot" + s] + Vector((sg * 0.015, -0.12, -0.05)) * (T["Head"].z / 1.594)
        out[rig.name.split("_")[1]] = dict(joints=T, faces=[], co=[], w=[])
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    return out


def villagers():
    """Per kind its joints (Blender axes) and its near mesh: points, bone weights, faces with their slot, group and shade."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "web/public/models/villagers.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    out = {}
    for rig in [o for o in new if o.type == "ARMATURE"]:
        body = next((o for o in new if o.type == "MESH" and "_body" in o.name and o.find_armature() == rig), None)
        if not body:
            continue
        k = body.name.split("_")[1]
        mw = rig.matrix_world
        joints = {b.name[len(k) + 1:]: mw @ b.head_local for b in rig.data.bones}
        me = body.data
        names = {g.index: g.name[len(k) + 1:] for g in body.vertex_groups}
        bw = body.matrix_world
        uv = me.uv_layers[0].data
        faces = []
        for p in me.polygons:
            u, v = uv[p.loop_indices[0]].uv
            faces.append((list(p.vertices), int(u) % 16, int(u) // 16, v))
        out[k] = dict(joints=joints, co=[bw @ v.co for v in me.vertices], w=[{names[g.group]: g.weight for g in v.groups if g.weight > 1e-3} for v in me.vertices], faces=faces)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    return out


# ---- The person.
# How far each finger's three joints are bent in a hand that hangs (tools/crowd_ward.py has a hand that holds something).
HANG = (("index", (14, 22, 14)), ("middle", (20, 26, 16)), ("ring", (24, 28, 18)), ("pinky", (26, 28, 18)), ("thumb", (4, 10, 12)))


def person(look, pack, bend=True, whole=False):
    """`bend`: the fingers a little bent, for who has no finger bones of its own in the game. `whole`: MakeHuman's own clothes, and
    the body also where they hide it (tools/cloth_drape.py)."""
    from bl_ext.blender_org.mpfb.services.humanservice import HumanService
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService

    kind, sliders, skin, suit, _, hair = EVERY[look]
    hair = hair_cuts.ASSETS.get(hair) if hair in hair_cuts.CUTS else hair
    before = set(bpy.data.objects)
    m = TargetService.get_default_macro_info_dict()
    m.update(sliders)
    m["race"] = dict(asian=0.0, caucasian=1.0, african=0.0)
    h = HumanService.create_human(scale=0.1, macro_detail_dict=m)
    HumanService.add_builtin_rig(h, "game_engine", import_weights=True)
    rig = next(o for o in bpy.data.objects if o not in before and o.type == "ARMATURE")
    parts = {"body": h}
    for name, sort, path in (("eyes", "Eyes", "eyes/low-poly/low-poly"), ("brows", "Eyebrows", f"eyebrows/{BROW}/{BROW}"), ("lashes", "Eyelashes", "eyelashes/eyelashes01/eyelashes01"),
                             ("hair", "Hair", f"hair/{hair}/{hair}"), ("cloth", "Clothes", "clothes/{0}/{0}".format(KIT_AT[4] if suit == "kit" else CLOTH[suit][1])), ("shoes", "Clothes", f"clothes/{FEET}/{FEET}")):
        if name == "hair" and not hair:
            continue
        had = set(bpy.data.objects)
        HumanService.add_mhclo_asset(os.path.join(pack, path + ".mhclo"), h, asset_type=sort, material_type="MAKESKIN", set_up_rigging=True, interpolate_weights=True, import_weights=True, subdiv_levels=0)
        parts[name] = next(o for o in bpy.data.objects if o not in had and o.type == "MESH")
    # The shoes' own mask would take away the ankles that go into ours; with a kit the trousers' too: the legs under the shorts.
    for m in h.modifiers:
        if m.type == "MASK" and any(x in (m.vertex_group + m.name).lower() for x in ("shoes",) + (("suit",) if whole or suit == "kit" else ())):
            m.show_viewport = False
    bpy.context.view_layer.update()
    # The fingers a little bent, as a hand hangs: each finger's bones turned about the hand's own width.
    mw = rig.matrix_world
    for S, s, sg in SIDES if bend else ():
        hand = rig.data.bones[f"hand_{s}"]
        across = (rig.data.bones[f"index_01_{s}"].head_local - rig.data.bones[f"pinky_01_{s}"].head_local).normalized()
        along = (rig.data.bones[f"middle_01_{s}"].head_local - hand.head_local).normalized()
        palm = across.cross(along) * (1 if s == "r" else -1)
        for f, deg in HANG:
            for n in (1, 2, 3):
                pb = rig.pose.bones.get(f"{f}_0{n}_{s}")
                if not pb:
                    continue
                rest = pb.bone.matrix_local.to_3x3()
                d = rest.col[1].normalized()
                axis = d.cross(palm).normalized()  # turning about it takes the finger toward the palm
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = Matrix.Rotation(math.radians(deg[n - 1]), 3, rest.inverted() @ axis).to_quaternion()
    bpy.context.view_layer.update()
    joints = {b.name: mw @ b.head_local for b in rig.data.bones}
    tips = {b.name: mw @ b.tail_local for b in rig.data.bones}
    got = {}
    for name, o in parts.items():
        weights = weights_of(o)
        dg = bpy.context.evaluated_depsgraph_get()
        shown = o.evaluated_get(dg).to_mesh()
        # The masks take points out: which are left is asked of a copy that carries their numbers.
        tag = o.data.attributes.new("was", "INT", "POINT")
        tag.data.foreach_set("value", range(len(o.data.vertices)))
        dg = bpy.context.evaluated_depsgraph_get()
        ev = o.evaluated_get(dg)
        shown = ev.to_mesh()
        was = [d.value for d in shown.attributes["was"].data]
        co = [o.matrix_world @ v.co for v in shown.vertices]
        uvl = shown.uv_layers.active.data
        faces = [list(p.vertices) for p in shown.polygons]
        uv = [[tuple(uvl[i].uv) for i in p.loop_indices] for p in shown.polygons]
        if name == "cloth" and suit != "kit" and not whole:
            co = cloth_draped.hang(suit, co, was, joints["neck_01"].z)
        got[name] = dict(co=co, w=[weights[i] for i in was], faces=faces, uv=uv, was=was)  # `was`: their numbers in MakeHuman's own
        ev.to_mesh_clear()
    for o in [o for o in bpy.data.objects if o not in before]:
        bpy.data.objects.remove(o, do_unlink=True)
    return got, joints, tips


def weights_of(o):
    names = {g.index: g.name for g in o.vertex_groups}
    out = []
    for v in o.data.vertices:
        w = {}
        for g in v.groups:
            n = names[g.group]
            to = TO.get(n)
            if to is None:
                s = n[-1]
                if n[:5] in ("index", "middl", "ring_", "pinky", "thumb"):
                    to = {"Hand" + s.upper(): 1}
                elif "twist" in n:
                    to = TO.get(n.split("_")[0] + "_" + s)
            if to and g.weight > 1e-4:
                for b, x in to.items():
                    w[b] = w.get(b, 0) + x * g.weight
        t = sum(w.values())
        out.append({b: x / t for b, x in w.items()} if t else {})
    return out


def sides(co, faces):
    """Which way every face looks (its length: twice its size), and every point: the mean of its faces."""
    face, at = [], [Vector() for _ in co]
    for f in faces:
        n = Vector()
        for a, b in zip(f, (*f[1:], f[0])):
            n += co[a].cross(co[b])
        face.append(n)
        for v in f:
            at[v] += n
    return face, [n.normalized() for n in at]


def round_about(faces, many):
    """Every point's neighbours."""
    near = [set() for _ in range(many)]
    for f in faces:
        for a, b in zip(f, (*f[1:], f[0])):
            near[a].add(b)
            near[b].add(a)
    return near


EASE = 48


def eased(part, arms):
    """In the hollow of an arm a garment goes from the arm to the trunk over more of its cloth than MakeHuman's own: with a
    sudden step there it pushes through itself as soon as the arm hangs. `arms`: from which joint to which. Gives how much
    every point is in there."""
    co, w = part["co"], part["w"]
    near, how = round_about(part["faces"], len(co)), [0.0] * len(co)
    for a, b in arms:
        hollow = a + ((b - a).normalized() + Vector((0, 0, -1))).normalized() * 0.13
        for v, p in enumerate(co):
            q = p - hollow
            how[v] = max(how[v], smooth((0.14 - Vector((q.x, q.y * 0.6, q.z)).length) / 0.07))
    mine = [v for v, k in enumerate(how) if k > 0 and near[v]]
    for _ in range(EASE):
        new = {}
        for v in mine:
            mean = {}
            for b in near[v]:
                for bone, x in w[b].items():
                    mean[bone] = mean.get(bone, 0) + x / len(near[v])
            k = 0.5 * how[v]
            new[v] = {bone: (1 - k) * w[v].get(bone, 0) + k * mean.get(bone, 0) for bone in sorted({*w[v], *mean})}
        for v, x in new.items():
            w[v] = x
    return how


def unfolded(co, faces, was, out, here, rounds=120):
    """Cloth that bones a little nearer to each other pushed through itself, under an arm (`here`, of `eased`), laid smooth
    again: where a face no longer looks the way its points do (`out`: as they looked before, turned with the bones; `was`: how
    well it did before)."""
    near, seen = round_about(faces, len(co)), {}
    for f in faces:
        for a, b in zip(f, (*f[1:], f[0])):
            k = (min(a, b), max(a, b))
            seen[k] = seen.get(k, 0) + 1
    rim = {v for k, n in seen.items() if n == 1 for v in k} | {v for v, k in enumerate(here) if k < 0.02}
    mine, first = [k for k, f in enumerate(faces) if all(here[v] > 0 for v in f)], None
    for turn in range(rounds):
        now = sides(co, faces)[0]
        bad = [k for k in mine if now[k].normalized().dot(sum((out[v] for v in faces[k]), Vector()).normalized()) < min(0.45, was[k] - 0.35)]
        first = len(bad) if first is None else first
        if not bad:
            break
        move = {v for k in bad for v in faces[k]}
        for _ in range(1 + turn // 30):  # ever wider round it
            move |= {b for v in move for b in near[v]}
        move -= rim
        new = {v: co[v].lerp(sum((co[b] for b in near[v]), Vector()) / len(near[v]), 0.5) for v in move}
        for v, p in new.items():
            co[v] = p
    if first:
        print(f"  unfolded: {first} faces looked the wrong way, {len(bad)} still do")


def fit(got, S, tips, T, kind, more=None):
    """From MPFB's joints (S) to the kind's (T): per bone a turn, a stretch along it and one across it, and a move. `more` adds
    bones of its own to those (tools/everyday.py: the fingers)."""
    body = got["body"]["co"]
    tall = max(p.z for p in body)
    # How big it is made: by its legs and trunk together, so the head keeps the size its height asks for.
    size = (T["Head"].z / S["head"].z) if kind != "child" else 1.18 / tall
    broad = BROAD.get(kind, 1.0)
    # Our shoulders' joints lie some 6 cm higher than a person's: its shoulders go where its own body has them, under the
    # neck. The arm then turns about a point just above its shoulder, which shows as a shrug when it is lifted.
    T = dict(T)
    for s, l, _ in SIDES:
        drop = max(0.0, T["UpperArm" + s].z - (T["Neck"].z - (S["neck_01"].z - S["upperarm_" + l].z) * size))
        wide = min(1.0, abs(S["upperarm_" + l].x * size * broad * (0.94 if kind == "child" else 1.0) / T["UpperArm" + s].x))
        for b, k in (("Clavicle", 1.0), ("UpperArm", 1.0), ("LowerArm", 0.25)):
            p = T[b + s].copy()
            p.z -= min(drop, 0.17 if kind == "big" else 0.06) * k
            p.x *= 1 + (wide - 1) * k
            T[b + s] = p
    # Our spine's and chest's joints on its spine: as far between the hips and the neck as ours are.
    hip_s, neck_s = (S["thigh_l"] + S["thigh_r"]) / 2, S["neck_01"]
    hip_t, neck_t = (T["UpperLegL"] + T["UpperLegR"]) / 2, T["Neck"]
    g = (neck_t.z - hip_t.z) / (neck_s.z - hip_s.z)

    def on_spine(z):
        line = [S["pelvis"], S["spine_01"], S["spine_02"], S["spine_03"], S["neck_01"]]
        for a, b in zip(line, line[1:]):
            if a.z <= z <= b.z:
                return a.lerp(b, (z - a.z) / (b.z - a.z))
        return line[0] if z < line[0].z else line[-1]

    src = {b: on_spine(hip_s.z + (T[b].z - hip_t.z) / g) for b in ("Hips", "Spine", "Chest")}
    src.update(Neck=S["neck_01"], Head=S["head"])
    nxt = {"Hips": "Spine", "Spine": "Chest", "Chest": "Neck", "Neck": "Head"}
    for s, l, _ in SIDES:
        src.update({"Clavicle" + s: S["clavicle_" + l], "UpperArm" + s: S["upperarm_" + l], "LowerArm" + s: S["lowerarm_" + l], "Hand" + s: S["hand_" + l], "UpperLeg" + s: S["thigh_" + l],
                    "LowerLeg" + s: S["calf_" + l], "Foot" + s: S["foot_" + l], "Toe" + s: S["ball_" + l]})
        nxt.update({"Clavicle" + s: "UpperArm" + s, "UpperArm" + s: "LowerArm" + s, "LowerArm" + s: "Hand" + s, "UpperLeg" + s: "LowerLeg" + s, "LowerLeg" + s: "Foot" + s, "Foot" + s: "Toe" + s})
    X = {}
    for b in BONES[1:]:
        s0, t0 = src[b], T[b]
        if b in nxt:
            ds, dt = src[nxt[b]] - s0, T[nxt[b]] - t0
            q = ds.rotation_difference(dt).to_matrix()
            if b.startswith("Clavicle") or b in ("Hips", "Spine", "Chest", "Neck"):
                q = Matrix.Identity(3) if b != "Neck" else q
            along = dt.length / ds.length
            if b.startswith("Clavicle"):
                along = size
            d = ds.normalized()
            stretch = Matrix.Identity(3) * size + Matrix([[d[i] * d[j] * (along - size) for j in range(3)] for i in range(3)])
            if broad != 1:  # broader in the trunk (wholly at the chest, half at the hips), thicker in the limbs
                k = {"Hips": 0.5, "Spine": 0.75, "Neck": 0.6}.get(b, 1.0) * (broad - 1)
                if b in ("Hips", "Spine", "Chest", "Neck") or b.startswith("Clavicle"):
                    stretch = Matrix.Diagonal((1 + k, 1 + k * 0.7, 1)) @ stretch
                else:
                    side = Matrix.Identity(3) - Matrix([[d[i] * d[j] for j in range(3)] for i in range(3)])
                    stretch = stretch + side * size * k * 0.6
            a = q @ stretch
        else:
            q = X["LowerArm" + b[-1]][2] if b.startswith("Hand") else Matrix.Identity(3)
            if b.startswith("Toe"):
                q = X["Foot" + b[-1]][2]
            a = q @ (Matrix.Identity(3) * size * (HEAD.get(kind, 1.03) if b == "Head" else 1))
        if b.startswith("Foot") or b.startswith("Toe"):  # flat on the ground, pointing as ours do
            fs, ft = src["Toe" + b[-1]] - src["Foot" + b[-1]], T["Toe" + b[-1]] - T["Foot" + b[-1]]
            turn = math.atan2(ft.y, ft.x) - math.atan2(fs.y, fs.x)
            q = Matrix.Rotation(turn, 3, "Z")
            a = q @ (Matrix.Identity(3) * size)
        X[b] = (a, t0 - a @ s0, q)
    X["Root"] = X["Hips"]
    if more:
        more(X, size)
    here = eased(got["cloth"], [(S["upperarm_" + l], S["lowerarm_" + l]) for _, l, _ in SIDES])
    for name, part in got.items():
        face, at = sides(part["co"], part["faces"])
        was = [n.normalized().dot(sum((at[v] for v in f), Vector()).normalized()) for f, n in zip(part["faces"], face)]
        co, out = [], []
        for p, n, w in zip(part["co"], at, part["w"]):
            r, m = Vector(), Vector()
            for b, x in w.items():
                a, o, q = X[b]
                r += x * (a @ p + o)
                m += x * (q @ n)
            co.append(r if w else X["Hips"][0] @ p + X["Hips"][1])
            out.append(m if w else n)
        part["co"] = co
        if name == "cloth":
            unfolded(co, part["faces"], was, out, here)
    # The soles on the ground.
    low = min(p.z for p in got["shoes"]["co"])
    ankle = min(T["FootL"].z, T["FootR"].z)
    for part in got.values():
        for p in part["co"]:
            if p.z < ankle:
                p.z = ankle * (p.z - low) / (ankle - low)
    return size


def face_of(look, got, pack, size, kind):
    """What the face of a person can do (tools/face_life.py), once it is laid on its joints by `fit`, which gave `size`."""
    return face_life.Face(got, EVERY[look][2], pack, BROW, size * HEAD.get(kind, 1.03), look)


# ---- Its things.
def tube(pts, radius, seg=8, closed=False, squash=1.0):
    co, faces, n = [], [], len(pts)
    for i, p in enumerate(pts):
        a = pts[(i - 1) % n] if closed or i else pts[i]
        b = pts[(i + 1) % n] if closed or i < n - 1 else pts[i]
        t = (b - a).normalized()
        u = t.cross(Vector((0, 0, 1)))
        u = u.normalized() if u.length > 1e-3 else Vector((1, 0, 0))
        v = u.cross(t)
        r = radius[i] if isinstance(radius, list) else radius
        co += [p + (u * math.cos(k * 2 * math.pi / seg) * squash + v * math.sin(k * 2 * math.pi / seg)) * r for k in range(seg)]
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        faces += [[i * seg + k, i * seg + (k + 1) % seg, j * seg + (k + 1) % seg, j * seg + k] for k in range(seg)]
    if not closed:
        faces += [list(range(seg))[::-1], [(n - 1) * seg + k for k in range(seg)]]
    return co, faces


def knit_uv(co, faces, centre, per=0.06):
    """A knitted thing's place in the stitches (which repeat, every `per` metres): round about its middle, and up."""
    out = []
    for f in faces:
        a = [math.atan2(co[i].y - centre.y, co[i].x - centre.x) for i in f]
        a = [x + (2 * math.pi if x - a[0] < -math.pi else -2 * math.pi if x - a[0] > math.pi else 0) for x in a]
        out.append([(x * 0.1 / per, co[i].z / (KNIT_TALL * per)) for x, i in zip(a, f)])
    return out


def refined(co, w, faces, slots, limit=0.03):
    """In triangles no longer than `limit`: a strap of a few long pieces can't follow a chest."""
    tri = [(f[0], f[i], f[i + 1], s) for f, s in zip(faces, slots) for i in range(1, len(f) - 1)]
    while True:
        half = {}

        def mid(a, b):
            if (co[a] - co[b]).length <= limit:
                return None
            k = (min(a, b), max(a, b))
            if k not in half:
                half[k] = len(co)
                co.append((co[a] + co[b]) / 2)
                w.append({n: (w[a].get(n, 0) + w[b].get(n, 0)) / 2 for n in sorted({*w[a], *w[b]})})
            return half[k]

        out = []
        for a, b, c, s in tri:
            x, y, z = mid(a, b), mid(b, c), mid(c, a)
            while (x is None, y is None, z is None) in ((True, False, True), (True, True, False), (True, False, False), (False, True, False)):
                a, b, c, x, y, z = b, c, a, y, z, x  # turned so that the first side is cut, and the second when two are
            if x is None:
                out.append((a, b, c, s))
            elif y is None:
                out += [(a, x, c, s), (x, b, c, s)]
            elif z is None:
                out += [(x, b, y, s), (a, x, y, s), (a, y, c, s)]
            else:
                out += [(a, x, z, s), (x, b, y, s), (z, y, c, s), (x, y, z, s)]
        tri = out
        if not half:
            return [list(t[:3]) for t in tri], [t[3] for t in tri]


def carried(co, faces, w, worn):
    """A bag of the plain figure on this one: its straps on the clothes, the bag itself just off the back."""
    up = list(range(len(co)))

    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    spots = {}
    for i, p in enumerate(co):  # points in the same place belong together
        j = spots.setdefault(tuple(round(x, 4) for x in p), i)
        up[root(i)] = root(j)
    for f in faces:
        for i in f[1:]:
            up[root(i)] = root(f[0])
    pieces = {}
    for i in range(len(co)):
        pieces.setdefault(root(i), []).append(i)
    trunk = ("Hips", "Spine", "Chest", "Neck", "ClavicleL", "ClavicleR")
    for ids in pieces.values():
        if sum(sum(w[i].get(b, 0) for b in trunk) for i in ids) < 0.6 * len(ids):
            continue  # carried in the hand
        size = [max(co[i][a] for i in ids) - min(co[i][a] for i in ids) for a in range(3)]

        def outside(p, d, far):
            hit = worn.ray_cast(p + d * far, -d, far)
            return far - hit[3] if hit[0] else None

        if min(size) > 0.05 and min(co[i].y for i in ids) > -0.02:  # the bag: as one, back until it is clear
            d = Vector((0, 1, 0))
            deep = [outside(co[i], d, 0.2) or 0 for i in ids]
            for i in ids:
                co[i].y += max(deep) * 0.9
            continue
        was = {i: co[i].copy() for i in ids}
        for i in ids:  # a strap: each point to just over what is worn there, its outer side a little further
            p = co[i]
            d = Vector((p.x * 0.5, p.y, 0))
            d = d.normalized() if d.length > 1e-3 else Vector((0, -1, 0))
            if p.z > 0 and abs(p.y) < 0.05:
                d = (d + Vector((0, 0, 1.2))).normalized()
            deep = outside(p, d, 0.12)
            if deep is not None and deep > -0.004:
                by = [was[j].dot(d) for j in ids if (was[j] - was[i]).length < 0.022]
                co[i] = p + d * (deep + (0.011 if was[i].dot(d) > sum(by) / len(by) else 0.003))


def under_hat(F, hat, c):
    """The hair's faces of which a point lies within or close under the hat go when it is on."""
    inside = {}

    def under(i):
        if i not in inside:
            d = F.co[i] - c
            n = d.length
            hit = hat.ray_cast(c, d.normalized(), 0.4) if n > 1e-4 else (None,) * 4
            low = min(v.z for v in (F.co[i], c + d))
            inside[i] = hit[0] is not None and n > hit[3] - 0.02 or (hit[0] is not None and low > c.z)
        return inside[i]

    for n, f in enumerate(F.faces):
        if F.slot[n] == HAIR and F.layer[n] >= 16 and all(under(i) for i in f):
            F.slot[n] = HAIR + 16 * UNDER_HAT


def things(F, got, T, base, kind):
    head = got["body"]
    face = [p for p, w in zip(head["co"], head["w"]) if w.get("Head", 0) > 0.9]
    eyes = got["eyes"]["co"]
    el = [p for p in eyes if p.x > 0]
    ex, ez, ey = sum(p.x for p in el) / len(el), sum(p.z for p in el) / len(el), min(p.y for p in el)
    top = max(p.z for p in face)
    cran = [p for p in face if p.z > ez + 0.25 * (top - ez)]
    c = Vector((0, (min(p.y for p in cran) + max(p.y for p in cran)) / 2, ez + 0.3 * (top - ez)))
    k = (top - ez) / 0.115  # this head against a grown-up's
    if kind != "cyclist":
        # A knitted hat, pulled over the head (and MakeHuman's hair, for who has it): as far out as that is in each direction.
        # A cut's locks lie pressed under it (world/crowd.ts).
        hair = got.get("hair", dict(co=[], faces=[]))
        tree = BVHTree.FromPolygons([p[:] for p in head["co"]] + [p[:] for p in hair["co"]], head["faces"] + [[len(head["co"]) + i for i in f] for f in hair["faces"]])
        rows, seg = 9, 28
        out = np.zeros((rows, seg))
        # Its edge: over the ears' tops and lower still behind; over a tail, if there is one, that comes out under it.
        tail = [p.z for p in hair["co"] if p.y > max(q.y for q in cran) + 0.035 * k]
        edge = ((max(tail) - c.z) / (0.105 * k) + 0.24, 0.0) if tail else (-0.24, -0.14)
        dirs = {}
        for r in range(rows):
            up = -0.12 + (math.pi / 2 + 0.12) * r / (rows - 1)
            for s in range(seg):
                a = 2 * math.pi * s / seg
                b = math.sin(a)  # 1 behind, -1 in front
                low = (edge[1] + (edge[0] - 0.095) / 2 * b + ((edge[0] + 0.095) / 2 - edge[1]) * b * b) * (1 - r / (rows - 1))
                d = Vector((math.cos(a) * math.cos(up), math.sin(a) * math.cos(up), math.sin(up) + low)).normalized()
                hit = tree.ray_cast(c + d * 0.4, -d, 0.4)
                out[r, s] = 0.4 - hit[3] if hit[0] else 0.09 * k
                dirs[r, s] = d
        cap = np.percentile(out, 92)
        out = np.minimum(out, cap * 1.03)
        for _ in range(4):
            wide = np.maximum(out, (np.roll(out, 1, 1) + np.roll(out, -1, 1) + np.vstack([out[:1], out[:-1]]) + np.vstack([out[1:], out[-1:]])) / 4)
            out = 0.4 * out + 0.6 * wide
        co, w, faces = [], [], []
        profile = [(0, 0.004), (0, 0.013), (1, 0.015), (2, 0.014), (2, 0.006)] + [(r, 0.007 + 0.006 * smooth((r - 3) / 5)) for r in range(3, rows)]
        for r, off in profile:
            for s in range(seg):
                co.append(c + dirs[r, s] * (out[r, s] + off * k))
        n = len(profile)
        faces = [[i * seg + s, i * seg + (s + 1) % seg, (i + 1) * seg + (s + 1) % seg, (i + 1) * seg + s] for i in range(n - 1) for s in range(seg)]
        F.add(co, [{"Head": 1.0}] * len(co), faces, knit_uv(co, faces, c), ACC, KNIT, HAT)
        under_hat(F, BVHTree.FromPolygons([p[:] for p in co], faces), c)
    # Glasses round these eyes, with arms to the ears.
    r = 0.019 * k
    for sg in (1, -1):
        ring = [Vector((sg * ex + math.cos(a) * r * 1.12, ey - 0.011 * k + 0.004 * abs(math.cos(a)) * (1 if math.cos(a) * sg > 0 else 0), ez - 0.002 * k + math.sin(a) * r * 0.82)) for a in [i * 2 * math.pi / 18 for i in range(18)]]
        co, faces = tube(ring, 0.0014 * k, 5, closed=True)
        F.add(co, [{"Head": 1.0}] * len(co), faces, [[(0.5, 0.5)] * len(f) for f in faces], DARK, PLAIN, SPECS)
        side = max(abs(p.x) for p in face if abs(p.z - ez) < 0.01 * k and p.y < c.y)
        co, faces = tube([Vector((sg * (ex + r * 1.12), ey - 0.008 * k, ez + 0.004 * k)), Vector((sg * (side + 0.002), ey + 0.02 * k, ez + 0.005 * k)), Vector((sg * (side + 0.003), c.y + 0.0 * k, ez + 0.002 * k))], 0.0013 * k, 5)
        F.add(co, [{"Head": 1.0}] * len(co), faces, [[(0.5, 0.5)] * len(f) for f in faces], DARK, PLAIN, SPECS)
    co, faces = tube([Vector((-(ex - r * 1.1), ey - 0.012 * k, ez + 0.003 * k)), Vector((0, ey - 0.016 * k, ez + 0.005 * k)), Vector((ex - r * 1.1, ey - 0.012 * k, ez + 0.003 * k))], 0.0014 * k, 5)
    F.add(co, [{"Head": 1.0}] * len(co), faces, [[(0.5, 0.5)] * len(f) for f in faces], DARK, PLAIN, SPECS)
    # A scarf: twice round the neck, lying on what is worn, one end down the front.
    worn = BVHTree.FromPolygons([p[:] for p in got["cloth"]["co"]] + [p[:] for p in head["co"]], got["cloth"]["faces"] + [[len(got["cloth"]["co"]) + i for i in f] for f in head["faces"]])
    nk = T["Neck"].lerp(T["Head"], 0.25)

    def out_at(a, z, far=0.17):
        d = Vector((math.cos(a), math.sin(a), 0))
        o = Vector((nk.x, nk.y, z))
        hit = worn.ray_cast(o + d * far, -d, far)
        return far - hit[3] if hit[0] else 0.06 * k

    for turn, (dz, rad, tilt) in enumerate(((0.006, 0.024, 0.02), (0.036, 0.021, -0.012))):
        n = 26
        ds = [out_at(i * 2 * math.pi / n, nk.z + dz * k - 0.022 * k * math.sin(-i * 2 * math.pi / n)) for i in range(n)]
        ds = [min(d, 0.115 * k) for d in ds]
        ds = [max(d, sum(ds[(i + j) % n] for j in (-2, -1, 1, 2)) / 4) for i, d in enumerate(ds)]
        ring = [Vector((nk.x + math.cos(a) * (ds[i] + rad * 0.55 * k), nk.y + math.sin(a) * (ds[i] + rad * 0.55 * k), nk.z + dz * k + (0.024 * math.sin(a) + tilt * math.cos(a) * 0.5 + 0.004 * math.sin(3 * a + turn)) * k)) for i, a in enumerate(i * 2 * math.pi / n for i in range(n))]
        co, faces = tube(ring, [rad * k * (1 + 0.12 * math.sin(5 * i * 2 * math.pi / n + turn)) for i in range(n)], 8, closed=True, squash=0.7)
        F.add(co, [{"Chest": 0.55, "Neck": 0.45}] * len(co), faces, knit_uv(co, faces, nk, 0.073), ACC2, KNIT, SCARF)
    end = []
    for i in range(7):
        z = nk.z + (0.0 - 0.045 * i) * k
        x = (0.035 + 0.004 * i) * k
        hit = worn.ray_cast(Vector((x, nk.y - 0.5, z)), Vector((0, 1, 0)), 0.6)
        y = hit[0].y if hit[0] else (end[-1].y if end else nk.y - 0.09 * k)
        end.append(Vector((x, min(y, end[-1].y + 0.004 if end else y) - 0.014 * k, z)))
    co, faces = [], []
    for i, p in enumerate(end):
        hw = (0.03 + 0.002 * i) * k
        co += [p + Vector((-hw, 0.004 * k, 0)), p + Vector((-hw * 0.4, -0.006 * k, 0)), p + Vector((hw * 0.4, -0.006 * k, 0)), p + Vector((hw, 0.004 * k, 0)), p + Vector((hw * 0.5, 0.008 * k, 0)), p + Vector((-hw * 0.5, 0.008 * k, 0))]
    faces = [[i * 6 + j, (i + 1) * 6 + j, (i + 1) * 6 + (j + 1) % 6, i * 6 + (j + 1) % 6] for i in range(6) for j in range(6)] + [[36 + j for j in range(6)][::-1]]
    F.add(co, [{"Chest": 1.0}] * len(co), faces, [[(co[i].x / 0.06, co[i].z / (KNIT_TALL * 0.06)) for i in f] for f in faces], ACC2, KNIT, SCARF)
    if kind == "cyclist":
        co, faces, slots = bike_helmet.helmet((head["co"], head["faces"]), c, ez, k, (ACC2, DARK, TYRE))
        F.add(co, [{"Head": 1.0}] * len(co), faces, [[(0.5, 0.5)] * len(f) for f in faces], slots, PLAIN, HAT)
        under_hat(F, BVHTree.FromPolygons([p[:] for p in co], faces), Vector((0, c.y, ez + 0.05 * k)))
    # From the villagers' own figure: the umbrella, the bag, the stick and the bike.
    ride = ("Bike", "Crank", "WheelF", "WheelR")
    take = []
    for vs, slot, group, shade in base["faces"]:
        machine = any(b in ride for i in vs for b in base["w"][i])
        if group in (UMB, BAG) or (group == 0 and (machine or slot == LEATHER)):
            take.append((vs, slot, group))
    for group in sorted({g for _, _, g in take}):
        mine = [t for t in take if t[2] == group]
        ids = sorted({i for vs, _, _ in mine for i in vs})
        at = {i: n for n, i in enumerate(ids)}
        co = [base["co"][i].copy() for i in ids]
        w, faces, slots = [dict(base["w"][i]) for i in ids], [[at[i] for i in vs] for vs, _, _ in mine], [s for _, s, _ in mine]
        if group == BAG:
            same = {}
            one = [same.setdefault(tuple(round(x, 4) for x in p), i) for i, p in enumerate(co)]
            faces = [[one[i] for i in f] for f in faces]
            faces, slots = refined(co, w, faces, slots)
            carried(co, faces, w, worn)
        F.add(co, w, faces, [[(0.5, 0.5)] * len(f) for f in faces], slots, PLAIN, group)
    return ez, k


def covered(co, faces, over, reach, tilt, rows=2):
    """Which of these faces lie wholly under the faces `over` (skin under a shirt, a shirt under a jacket): they can only poke
    through. `reach`: how far off that may be, by the height. `rows` of faces are left along each edge."""
    tree = BVHTree.FromPolygons([v[:] for v in over[0]], over[1])
    mid_y = sum(v.y for v in over[0]) / len(over[0])
    out = []
    for f in faces:
        pts = [co[i] for i in f]
        mid = sum(pts, Vector()) / len(pts)
        nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0])
        if nrm.length < 1e-12:
            out.append(False)
            continue
        nrm.normalize()
        if tilt < 0.8 and nrm.dot(Vector((mid.x, mid.y - mid_y, 0))) < 0:  # a garment's faces may look inward
            nrm = -nrm
        side = nrm.orthogonal().normalized()
        up = nrm.cross(side)
        rays = [nrm] + [(nrm + tilt * (math.cos(a) * side + math.sin(a) * up)).normalized() for a in (0.4, 1.66, 2.91, 4.17, 5.43)]
        far = reach(mid.z)
        out.append(all(tree.ray_cast(mid - nrm * 0.004, d, far)[0] for d in rays))
    for _ in range(rows):  # so that no gap shows there when the figure moves
        open_ = {i for f, u in zip(faces, out) if not u for i in f}
        out = [u and not any(i in open_ for i in f) for f, u in zip(faces, out)]
    return out


def ways_out(co, faces, middle=None):
    """Each point's way out, by its faces. A garment's may look inward: then away from the trunk, whose `middle` is so far back."""
    out = {}
    for f in faces:
        n = (co[f[1]] - co[f[0]]).cross(co[f[2]] - co[f[0]])
        if middle is not None:
            at = sum((co[i] for i in f), Vector()) / len(f)
            if n.dot(Vector((at.x, at.y - middle, 0))) < 0:
                n = -n
        for i in f:
            out[i] = out.get(i, Vector()) + n
    return {i: n.normalized() for i, n in out.items() if n.length > 1e-12}


def sunk(co, faces, tree, deep=0.009):
    """Where the skin along the edge of a garment is for a lighter copy: what lies under it a little further in, or its few
    faces would come through."""
    out = [p.copy() for p in co]
    for i, n in ways_out(co, faces).items():
        if tree.ray_cast(co[i] - n * 0.002, n, 0.03)[0]:
            out[i] -= n * deep
    return out


def kept_in(co, faces, ways, tree, far=0.03, by=0.002, clear=lambda z: 0.0):
    """The points of these faces moved in, against their `ways` out, until nothing of a face lies outside the garment `tree`, nor
    between a lapel and the front, nor less than `clear` (by the height) under it. `far`: how far outside it may be to count."""
    out = [p.copy() for p in co]
    faces = [f for f in faces if all(i in ways for i in f)]
    for _ in range(5):
        push = {}
        for f in faces:
            pts, n = [out[i] for i in f], sum((ways[i] for i in f), Vector()).normalized()
            mid = sum(pts, Vector()) / len(pts)
            for p in [mid, *pts, *((a + b) / 2 for a, b in zip(pts, pts[1:] + pts[:1])), *((a + mid) / 2 for a in pts)]:
                off = clear(p.z)
                at, m, _, dist = tree.ray_cast(p + n * off, -n, far + off)
                if at and abs(m.dot(n)) > 0.5:
                    for i in f:
                        push[i] = max(push.get(i, 0), dist + by)
        for i, d in push.items():
            out[i] -= ways[i] * d
        if not push:
            break
    return out


def below_cuff(p, T):
    """Whether a hand's point is past its sleeve: a thigh's cloth is close to it then, and not over it."""
    s = "L" if p.x * T["HandL"].x > 0 else "R"
    return (p - T["Hand" + s]).dot((T["LowerArm" + s] - T["Hand" + s]).normalized()) < -0.012


def tucked(co, faces, slots, neck, over=0.004, deep=0.012, near=0.008):
    """A jacket's or a jumper's layers kept apart: what is left of the shirt lies `deep` further in wherever the jacket covers it,
    the cloth under a lapel or a pocket's flap `over`, and trousers at least `near` under a hem. In the figure as it is they only
    just clear each other; thinned, or with an arm up, the shirt came through as white flecks and the front's edge as dark ones,
    and as it hangs (tools/cloth_drape.py) the cloth lies closer. `slots`: the faces' colours; `neck`: how high up that is, for a
    shirt's collar stands free of the jacket's."""
    outer = [f for f, s in zip(faces, slots) if s == TOP]
    tree = BVHTree.FromPolygons([v[:] for v in co], outer)
    middle = sum(v.y for v in co) / len(co)
    low = min(co[i].z for f in outer for i in f) - 0.01
    out = [p.copy() for p in co]
    held, ways = {i for f in outer for i in f}, {}
    for mine, by, far in ((TOP, over, 0.014), (FIXED, deep, 0.045), (BOTTOM, near, 0.045)):
        for i, n in ways_out(co, [f for f, s in zip(faces, slots) if s == mine and co[f[0]].z >= low], middle).items():
            if mine != TOP:
                if i in held:
                    continue
                ways[i] = n
            at, _, face, dist = tree.ray_cast(co[i] + n * 0.0006, n, far)
            if at and i not in outer[face]:
                out[i] = co[i] - n * (max(0, by - dist) if mine == BOTTOM else by)
    return kept_in(out, [f for f, s in zip(faces, slots) if s in (FIXED, BOTTOM) and all(low < co[i].z < neck - 0.06 for i in f)], ways, tree)


def stays_under(F, neck, hem=0.0, deep=0.0):
    """A finished figure's trousers and shirt once more, wherever its garment's new edges let them through, or leave them less
    room than `hem` m at its lower edge and `deep` from 8 cm over it."""
    outer = [f for f, s in zip(F.faces, F.slot) if s == TOP]
    if not outer:
        return
    at = [F.co[i] for f in outer for i in f]
    low, middle = min(p.z for p in at) - 0.01, sum(p.y for p in at) / len(at)
    inner = [f for f, s, k in zip(F.faces, F.slot, F.layer) if (s == BOTTOM or s == FIXED and k < 7) and all(low < F.co[i].z < neck - 0.06 for i in f)]
    F.co = kept_in(F.co, inner, ways_out(F.co, inner, middle), BVHTree.FromPolygons([p[:] for p in F.co], outer), 0.02, clear=lambda z: hem + (deep - hem) * smooth((z - low) / 0.08))


# m the trousers lie at least under a jumper or a jacket, at its hem and higher up: less, and they came through when somebody sat
# down. The copy for further off has a jacket's back of a few large faces, straight where the trousers go round.
SITS, SITS_FAR = (0.004, 0.008), (0.004, 0.03)


def goes_along(F, neck, far=0.045, past=0.07):
    """The trousers under a jumper or a jacket go with its bones, and from its hem on, over `past` m, back to their own. A
    jumper's back follows the trunk and the seat of the jeans the thighs: bent deep, turning round at a run, they came out
    through it by 6 mm (29 Dec 2026)."""
    def of_arm(i):  # (a sleeve hangs beside the hip)
        return any(x > 0.02 for b, x in F.w[i].items() if b.startswith(("UpperArm", "LowerArm", "Hand", "Clavicle")))

    outer = [f for f, s in zip(F.faces, F.slot) if s == TOP and not any(of_arm(i) for i in f)]
    if not outer:
        return
    at = [F.co[i] for f in outer for i in f]
    low, middle = min(p.z for p in at) - past - 0.01, sum(p.y for p in at) / len(at)
    inner = [f for f, s in zip(F.faces, F.slot) if s == BOTTOM and all(low < F.co[i].z < neck for i in f)]
    tree, ways, took = BVHTree.FromPolygons([p[:] for p in F.co], outer), ways_out(F.co, inner, middle), {}
    for i, n in ways.items():
        hit, _, face, _ = tree.ray_cast(F.co[i] + n * 0.0006, n, far)
        if hit is None:
            continue
        w = {}
        for k, share in zip(outer[face], poly_3d_calc([F.co[k] for k in outer[face]], hit)):  # as that very place of it goes
            for b, x in F.w[k].items():
                w[b] = w.get(b, 0) + x * share
        took[i] = w
    if not took:
        return
    order = sorted(took)
    under = KDTree(len(order))
    for k, i in enumerate(order):
        under.insert(F.co[i], k)
    under.balance()
    new = dict(took)
    for i in ways:
        if i not in took:
            some = under.find_n(F.co[i], 4)
            k = smooth(1 - some[0][2] / past)
            if k > 0:
                tot, w = sum(1 / max(1e-5, d) for _, _, d in some), {b: x * (1 - k) for b, x in F.w[i].items()}
                for _, j, d in some:
                    for b, x in took[order[j]].items():
                        w[b] = w.get(b, 0) + x * k / max(1e-5, d) / tot
                new[i] = w
    for i, w in new.items():
        F.w[i] = w


def picture(pack, asset, n=256):
    """A garment's own picture, small: rows up, red, green and blue."""
    d = os.path.join(pack, "clothes", asset)
    im = bpy.data.images.load(os.path.join(d, next(f for f in os.listdir(d) if "diffuse" in f and f.endswith(".png"))))
    im.alpha_mode = "CHANNEL_PACKED"
    im.scale(n, n)
    a = np.array(im.pixels[:], np.float32).reshape(n, n, 4)[..., :3]
    bpy.data.images.remove(im)
    return a


def cut(co, w, faces, uv, field, at):
    """The part of a surface where `field` (a number for each point) is under `at`, cut straight. Also its new edge."""
    co, w, val = list(co), list(w), list(field)
    new, out, out_uv, edge = {}, [], [], []
    for f, u in zip(faces, uv):
        g, gu, on = [], [], []
        for k, i in enumerate(f):
            j, m = f[(k + 1) % len(f)], (k + 1) % len(f)
            if val[i] <= at:
                g.append(i)
                gu.append(u[k])
            if (val[i] <= at) != (val[j] <= at):
                t = (at - val[i]) / (val[j] - val[i])
                key = (min(i, j), max(i, j))
                if key not in new:
                    new[key] = len(co)
                    co.append(co[i].lerp(co[j], t))
                    w.append({b: w[i].get(b, 0) * (1 - t) + w[j].get(b, 0) * t for b in sorted({*w[i], *w[j]})})
                    val.append(at)
                g.append(new[key])
                on.append(new[key])
                gu.append(tuple(a + (b - a) * t for a, b in zip(u[k], u[m])))
        if len(g) > 2:
            out.append(g)
            out_uv.append(gu)
            if len(on) == 2:
                edge.append(on)
    return co, w, out, out_uv, edge


def turned_in(co, w, edge, axis, deep, up):
    """A hem: the edge's points once more, moved toward the leg's middle and up, so that the cloth has a thickness."""
    ids = sorted({i for e in edge for i in e})
    at = {i: n for n, i in enumerate(ids)}
    c2, n = [], len(ids)
    for lift in (0, 1):
        for i in ids:
            mid = axis(co[i])
            d = Vector((co[i].x - mid.x, co[i].y - mid.y, 0))
            c2.append(co[i] - d.normalized() * deep * lift + Vector((0, 0, up * lift)))
    return c2, [w[i] for i in ids] * 2, [[at[a], at[b], n + at[b], n + at[a]] for a, b in edge]


def with_arm(c, b, faces, T):
    """How a T-shirt hangs on the bones: its sleeves as the arm inside them does, from the shoulder on. As MakeHuman's comes they
    follow the trunk by a tenth, and an arm swung back in a run came out through its sleeve by 2 cm."""
    arm = [{s: sum(x.get(q + s, 0) for q in ("UpperArm", "LowerArm")) for s in "LR"} for x in b["w"]]
    trees = {}
    for s in "LR":
        own = [f for f in faces if all(arm[i][s] > 0.05 for i in f)]
        trees[s] = own, BVHTree.FromPolygons([p[:] for p in b["co"]], own)
    out = []
    for p, w in zip(c["co"], c["w"]):
        s = "L" if p.x * T["UpperArmL"].x > 0 else "R"
        k = smooth((w.get("UpperArm" + s, 0) + w.get("LowerArm" + s, 0) - 0.15) / 0.35)
        own, tree = trees[s]
        at, _, n, _ = tree.find_nearest(p)
        if k > 0 and at:
            near = [(b["w"][i], 1 / ((b["co"][i] - at).length + 1e-4)) for i in own[n]]
            of = sum(x for _, x in near)
            skin = {q: sum(x.get(q, 0) * y for x, y in near) / of for q in sorted({q for x, _ in near for q in x})}
            w = {q: w.get(q, 0) * (1 - k) + skin.get(q, 0) * k for q in sorted({*w, *skin})}
        out.append(w)
    return out


def in_sleeve(b, co, faces, T):
    """How far inside a T-shirt's sleeve each point of the skin lies, from its hem all round (below 0: how far outside)."""
    times = {}
    for f in faces:
        for e in zip(f, f[1:] + f[:1]):
            times[min(e), max(e)] = times.get((min(e), max(e)), 0) + 1
    rim, out = {i for e, n in times.items() if n == 1 for i in e}, [-1.0] * len(b["co"])
    for s in "LR":
        top, way = T["UpperArm" + s], (T["LowerArm" + s] - T["UpperArm" + s]).normalized()
        u = way.orthogonal().normalized()
        v = way.cross(u)

        def at(p):  # which way round the arm, and how far down it
            d = p - top
            return math.atan2(d.dot(v), d.dot(u)), d.dot(way)

        round_ = [(at(co[i]), co[i] - top) for i in rim]
        hem = sorted((a, t) for (a, t), d in round_ if 0.02 < t < 0.3 and (d - way * t).length < 0.13)
        turn, down = [x for x, _ in hem], [y for _, y in hem]
        for i, (p, w) in enumerate(zip(b["co"], b["w"])):
            arm = sum(w.get(q + s, 0) for q in ("UpperArm", "LowerArm", "Hand"))
            if arm > 0.15 and p.z < T["Neck"].z:
                a, t = at(p)
                out[i] = np.interp(a, turn, down, period=2 * math.pi) - t
    return out


def kit(F, got, T, skin_faces, skin_uv, skin_layer):
    """The kit: the T-shirt, the trousers cut to shorts and hanging wider, the socks round the calves, and the skin left bare."""
    layer, x0, y0, size, _ = KIT_AT
    c, b = got["cloth"], got["body"]

    def side(p):
        return "L" if p.x * T["UpperLegL"].x > 0 else "R"

    def down(p, a, z):  # 0 at the upper joint, 1 at the lower
        return (T[a + side(p)].z - p.z) / (T[a + side(p)].z - T[z + side(p)].z)

    def thigh(p):
        s, t = side(p), down(p, "UpperLeg", "LowerLeg")
        return T["UpperLeg" + s].lerp(T["LowerLeg" + s], t)

    def calf(p):
        s, t = side(p), down(p, "LowerLeg", "Foot")
        return T["LowerLeg" + s].lerp(T["Foot" + s], t)

    def place(u):
        return [(x0 + size * min(1, max(0, a)), y0 + size * min(1, max(0, v))) for a, v in u]

    tall = T["Head"].z / 1.6
    shirt = [i for i, u in enumerate(c["uv"]) if sum(v for _, v in u) / len(u) > 0.58]
    legs = [i for i, u in enumerate(c["uv"]) if sum(v for _, v in u) / len(u) <= 0.58]
    F.add(c["co"], with_arm(c, b, skin_faces, T), [c["faces"][i] for i in shirt], [place(c["uv"][i]) for i in shirt], TOP, layer)
    HEM = 0.76
    wide = []
    for p in c["co"]:
        t = down(p, "UpperLeg", "LowerLeg")
        k = smooth((t + 0.15) / (HEM + 0.15))
        mid = thigh(p)
        d = p - mid
        if t < 0.12:  # the waist well under the shirt
            waist = (T["UpperLegL"] + T["UpperLegR"]) / 2
            tuck = 1 - 0.14 * smooth((0.12 - t) / 0.2)
            p = Vector((waist.x + (p.x - waist.x) * tuck, waist.y + (p.y - waist.y) * tuck, p.z))
            d = p - mid
        out = d.x * mid.x > 0
        wide.append(Vector((mid.x + d.x * (1 + k * (0.34 if out else 0.1)), mid.y + d.y * (1 + k * 0.32), p.z)))
    co, w, faces, uv, edge = cut(wide, c["w"], [c["faces"][i] for i in legs], [c["uv"][i] for i in legs], [down(p, "UpperLeg", "LowerLeg") for p in wide], HEM)
    F.add(co, w, faces, [place(u) for u in uv], BOTTOM, layer)
    shorts = (co, faces)
    hem = turned_in(co, w, edge, thigh, 0.012 * tall, 0.03 * tall)
    F.add(*hem, [[(0.02, 0.98)] * 4] * len(hem[2]), BOTTOM, PLAIN)

    # The socks: the calves' own skin a little further out, from under the knee into the shoes, with a turned-over top.
    TOP_AT = 0.14
    nrm = [Vector() for _ in b["co"]]
    for f in b["faces"]:
        p = [b["co"][i] for i in f]
        n = (p[1] - p[0]).cross(p[2] - p[0])
        for i in f:
            nrm[i] += n
    low = [down(p, "LowerLeg", "Foot") for p in b["co"]]
    leg = [sum(x.get(q + s, 0) for q in ("LowerLeg", "Foot", "Toe") for s in "LR") for x in b["w"]]
    around = [f for f in skin_faces if all(leg[i] > 0.02 and low[i] > -0.2 for i in f)]
    fat = []
    for p, n, l in zip(b["co"], nrm, low):
        thick = 0.0045 + 0.003 * (1 - smooth((l - TOP_AT - 0.07) / 0.02))
        thick = -0.002 + (thick + 0.002) * smooth((p.z / T["Foot" + side(p)].z - 1.25) / 0.35)  # thin inside the shoe
        fat.append(p + n.normalized() * thick * tall if n.length else p.copy())
    co, w, faces, _, edge = cut(fat, b["w"], around, [[(0.0, 0.0)] * len(f) for f in around], [-l for l in low], -TOP_AT)
    co, w, faces, _, _ = cut(co, w, faces, [[(0.0, 0.0)] * len(f) for f in faces], [down(p, "LowerLeg", "Foot") for p in co], 1.06)
    uv = []
    for f in faces:
        mid = calf(co[f[0]])
        uv += knit_uv(co, [f], mid, 0.033)
    F.add(co, w, faces, uv, LEGS, KNIT)
    top = turned_in(co, w, edge, calf, 0.008 * tall, -0.004 * tall)
    F.add(*top, [[(0.0, 0.0), (0.3, 0.0), (0.3, 0.13), (0.0, 0.13)]] * len(top[2]), LEGS, KNIT)

    # Bare: what neither the shirt nor the shorts hide, down to just inside the socks.
    calves = {id(f) for f in around}
    trunk = [sum(x.get(q, 0) for q in ("Hips", "Spine", "Chest")) > 0.75 and p.z < T["Neck"].z - 0.07 * tall for x, p in zip(b["w"], b["co"])]
    rest = [x for x in zip(skin_faces, skin_uv, skin_layer) if id(x[0]) not in calves and not all(trunk[i] for i in x[0])]
    knees = [x for x in zip(skin_faces, skin_uv, skin_layer) if id(x[0]) in calves]
    over = c["co"], [c["faces"][i] for i in shirt]
    for part in (rest, knees):
        co, w, (faces, uv, layer) = b["co"], b["w"], (list(x) for x in zip(*part))
        if part is knees:
            co, w, faces, uv, _ = cut(co, w, faces, uv, low, TOP_AT + 0.1)
            layer = layer[:1] * len(faces)
        under = covered(co, faces, over, lambda z: 0.05, 0.9)
        if part is rest:
            deep = in_sleeve(b, *over, T)  # an arm that swings takes the skin in there through the cloth: gone, but for an edge
            under = [u or all(deep[i] > 0.016 * tall for i in f) for f, u in zip(faces, under)]
        faces, uv, layer = ([x for x, u in zip(a, under) if not u] for a in (faces, uv, layer))
        if part is rest:
            co = sunk(co, faces, BVHTree.FromPolygons([p[:] for p in over[0]], over[1]), 0.004)
            for i, n in ways_out(co, faces).items():
                co[i] -= n * 0.006 * smooth((deep[i] + 0.012) / 0.024)
        under = covered(co, faces, shorts, lambda z: 0.09, 0.5)
        faces, uv, layer = ([x for x, u in zip(a, under) if not u] for a in (faces, uv, layer))
        F.add(co, w, faces, uv, SKIN, layer)


def slit(c, T):
    """The slit up the skirt's back gapes in MakeHuman's: its two edges laid over each other."""
    times, side = {}, {}
    for f in c["faces"]:
        mid = sum(c["co"][i].x for i in f) / len(f)
        for a, b in zip(f, f[1:] + f[:1]):
            times[min(a, b), max(a, b)] = times.get((min(a, b), max(a, b)), 0) + 1
            side.setdefault(a, []).append(mid)
    edge = {i for e, n in times.items() if n == 1 for i in e}
    back = T["Hips"].y
    for i in edge:
        p = c["co"][i]
        if abs(p.x) < 0.045 and p.y > back and T["LowerLegL"].z < p.z < T["Hips"].z:
            left = sum(side[i]) > 0
            p.x = -0.007 if left else 0.007
            p.y -= 0.0 if left else 0.003


def skirted(c, T):
    """The skirt goes with the thighs, its middle half with one and half with the other. MakeHuman's left the middle with the
    hips, down to the hem: on a bench that hung between the thighs in a point, with the tights bare on either side. A little of
    that stays (`sag`): just enough for a lap, or its front, which bulges as she stands, was a roof over it."""
    hip, half = T["UpperLegL"].z, 0.055
    for p, w in zip(c["co"], c["w"]):
        if p.z > hip + 0.1 or any(limb(b) in (0, 1) and x > 0.01 for b, x in w.items()):  # above it, or a cuff
            continue
        front = smooth((T["Hips"].y + 0.04 - p.y) / 0.08)  # behind, the seat stays with the hips a little further down
        sag = front * (1 - smooth(abs(p.x) / 0.08)) * min(0.3, 0.05 / max(0.01, hip - p.z))
        k = (front * smooth((hip + 0.1 - p.z) / 0.15) + (1 - front) * smooth((hip + 0.04 - p.z) / 0.2)) * (1 - sag)
        rest = {b: x for b, x in w.items() if limb(b) is None} or {"Hips": 1.0}
        left, whole = smooth((p.x + half) / (2 * half)), sum(rest.values())
        w.clear()
        w.update({b: x / whole * (1 - k) for b, x in rest.items()}, UpperLegL=k * left, UpperLegR=k * (1 - left))


def dress(look, got, pack, T, fine=1, socks=False):
    """The parts in one mesh, each face with its colour slot and its place in its picture. `fine`: how finely the shoes are
    made (tools/shoe_form.py), 2 with nails of their own; `socks`: keep them whole, also where the trousers hide them while it stands."""
    kind, _, skin, suit, style, hair = EVERY[look]
    F = Mesh()
    b = got["body"]
    shoes = shod.pair(got, T, style)
    turned = shod.hems(got, T, shoes) if suit != "kit" else None
    faces, uv, layer, slot = [], [], [], []
    lost = 0
    left, right, nails = hand_form.both()
    for f, u in zip(b["faces"], b["uv"]):
        at, own, ids = skin_place(u), SKIN_LAYER[skin], [b["was"][v] for v in f]
        if at is None:
            lost += 1
            continue
        for side in (left, right):
            if all(v in side for v in ids):
                at, own = hand_place(u, side is right), HANDS
        if fine == 2 and all(v in nails for v in ids):
            x0, y0, x1, y1 = NAIL_AT
            at = [(x0 + (x1 - x0) * x, y0 + (y1 - y0) * y) for x, y in (nails[v] for v in ids)]
        faces.append(f)
        uv.append(at)
        slot.append(SKIN)
        layer.append(own)
    if suit == "skirt":  # tights, and under the skirt the legs drawn in: they came through it
        of = [next((s for s in "LR" if sum(w.get(x + s, 0) for x in ("UpperLeg", "LowerLeg", "Foot", "Toe")) > 0.5), None) for w in b["w"]]
        for i, f in enumerate(faces):
            if all(of[v] for v in f):
                slot[i] = TYRE
        slit(got["cloth"], T)
        skirted(got["cloth"], T)
        low = min(p.z for p in got["cloth"]["co"]) - 0.035
        for p, s in zip(b["co"], of):
            if s and p.z > low:
                hip, knee = T["UpperLeg" + s], T["LowerLeg" + s]
                mid = knee.lerp(hip, (p.z - knee.z) / (hip.z - knee.z))
                k = 1 - 0.18 * smooth((p.z - low) / 0.05)
                p.x, p.y = mid.x + (p.x - mid.x) * k, mid.y + (p.y - mid.y) * k
    if suit == "kit":
        kit(F, got, T, faces, uv, layer)
    else:
        gone = shod.in_shoe(got, shoes, faces)
        faces, uv, slot, layer = ([x for x, u in zip(a, gone) if not u] for a in (faces, uv, slot, layer))
        if suit != "skirt":
            for i in shod.socks(got, shoes, faces):
                p = [b["co"][v] for v in faces[i]]
                s = "L" if p[0].x * T["FootL"].x > 0 else "R"
                slot[i], layer[i], uv[i] = TYRE, KNIT, knit_uv(b["co"], [faces[i]], T["Foot" + s], 0.033)[0]
        knee = T["LowerLegL"].z  # below it the trousers hang wide
        under = covered(b["co"], faces, (got["cloth"]["co"], got["cloth"]["faces"]), lambda z: 0.05 if z > knee else 0.1, 0.9)
        under = [u and not (socks and k == KNIT) for u, k in zip(under, layer)]
        faces, uv, slot, layer = ([x for x, u in zip(a, under) if not u] for a in (faces, uv, slot, layer))
        worn = BVHTree.FromPolygons([v[:] for v in got["cloth"]["co"]], got["cloth"]["faces"])
        # A neck came through its shirt's collar as dark corners, a bent wrist through a cuff.
        near = [f for f, k in zip(faces, layer) if not (k == HANDS and any(below_cuff(b["co"][v], T) for v in f))]
        co = sunk(b["co"], near, worn, 0.004 if fine else 0.009)
        F.add(kept_in(co, near, ways_out(b["co"], b["faces"]), worn, 0.015, 0.004) if fine else co, b["w"], faces, uv, slot, layer)
    for part, s, place in (("eyes", FIXED, "eye"), ("brows", HAIR, "brow"), ("lashes", DARK, "lash")):
        p = got[part]
        F.add(p["co"], p["w"], p["faces"], [skin_place(u, place) for u in p["uv"]], s, SKIN_LAYER[skin])
    if suit != "kit":
        _, asset, rule = CLOTH[suit]
        p = got["cloth"]
        pic = picture(pack, asset)
        n = pic.shape[0]
        at = np.array([np.mean(u, 0) for u in p["uv"]])
        col = np.array([np.mean([pic[min(n - 1, max(0, int(v * n))), min(n - 1, max(0, int(u * n)))] for u, v in list(f) + [m]], 0) for f, m in zip(p["uv"], at)])
        which = rule(at[:, 0], 1 - at[:, 1], col)
        if suit == "skirt":  # a few of the shoulders' faces lie in the skirt's part of the picture
            which = np.where([np.mean([p["co"][i].z for i in f]) > T["Chest"].z for f in p["faces"]], TOP, which)
        net = cloth_net.Net(pack, asset)
        if asset in SHIRT_OF:  # by its pieces: two faces of the collar lie outside the shirt's part of the picture
            shirt = np.isin(cloth_net.pieces(net, p["uv"]), SHIRT_OF[asset])
            which = np.where(shirt, FIXED, np.where(which == FIXED, TOP, which))
        keep = [(f, u, int(s)) for f, u, s in zip(p["faces"], p["uv"], which) if s >= 0]
        outer, neck = [x[0] for x in keep if x[2] != FIXED], T["Neck"].z
        collar = [any((p["co"][i].xy - T["Neck"].xy).length < 0.095 and p["co"][i].z > neck - 0.06 for i in x[0]) for x in keep]
        under, near = (covered(p["co"], [x[0] for x in keep], (p["co"], outer), lambda z: 0.06, 0.4, rows) for rows in (2, 1))
        keep = [x for x, u, v, c in zip(keep, under, near, collar) if not (x[2] == FIXED and (u if c else v))]
        over = suit in ("jacket", "jumper", "shirt", "stripes", "skirt")
        if over:  # and the waist of what is worn under it, which nobody sees
            under = covered(p["co"], [x[0] for x in keep], (p["co"], [x[0] for x in keep if x[2] == TOP]), lambda z: 0.06, 0.4, 3)
            keep = [x for x, u in zip(keep, under) if not (x[2] == BOTTOM and u)]
        at, own = cloth_net.placed(net, [x[1] for x in keep])
        co, mine, slots = p["co"], [x[0] for x in keep], [x[2] for x in keep]
        if over:
            co = tucked(co, mine, slots, neck, *(() if suit in ("jacket", "jumper") else (0, 0, 0.004)))
        F.add(co, p["w"], mine, at, slots, own)
        if turned:
            at, own = cloth_net.placed(net, turned[3])
            F.add(*turned[:3], at, BOTTOM, own)
    shod.add(F, shoes, fine, SHOE_AT[style], SHOES, FIXED, (got["cloth"]["co"], got["cloth"]["faces"]) if turned and not fine else None)
    if "hair" in got:
        p = got["hair"]
        layer, x0, y0, size = HAIR_AT[hair_cuts.ASSETS.get(hair, hair)]
        F.add(p["co"], p["w"], p["faces"], [[(x0 + size * min(1, max(0, u)), y0 + size * min(1, max(0, v))) for u, v in f] for f in p["uv"]], HAIR, layer)
    print(f"  {look}: skin faces outside the pictures {lost}")
    return F


# ---- To a mesh, its shade, its lighter copy, and the file.
def build(name, F):
    me = bpy.data.meshes.new(name)
    me.from_pydata([p[:] for p in F.co], [], F.faces)
    uv = me.uv_layers.new(name="uv")
    uv1 = me.uv_layers.new(name="uv1")
    for p in me.polygons:
        for li, at in zip(p.loop_indices, F.uv[p.index]):
            uv.data[li].uv = at
            uv1.data[li].uv = (F.slot[p.index] + 0.5, F.layer[p.index])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    groups = {}
    for i, w in enumerate(F.w):
        for b, x in w.items():
            if b not in groups:
                groups[b] = o.vertex_groups.new(name=b)
            groups[b].add([i], x, "REPLACE")
    me.validate()
    if F.nor:
        me.normals_split_custom_set_from_vertices([F.nor.get(i, (0, 0, 0)) for i in range(len(me.vertices))])
    return o


def sees(F, reach=0.12):
    """How open it is round a point of this figure: gives a function of points and the way they look, 0 for shut in to 1."""
    tree = BVHTree.FromPolygons([p[:] for p in F.co], F.faces)
    u, a = (np.arange(24) + 0.5) / 24, np.arange(24) * 2.399963
    ways = np.stack([np.sqrt(u) * np.cos(a), np.sqrt(u) * np.sin(a), np.sqrt(1 - u)], -1)  # evenly by how much light each brings

    def ask(P, N):
        out = np.ones(len(P))
        for i, (p, n) in enumerate(zip(P, N)):
            x = np.cross(n, (0.3, 0.5, 0.81))
            x /= np.linalg.norm(x)
            shut = 0.0
            for d in ways @ np.stack([x, np.cross(n, x), n]):
                hit = tree.ray_cast(Vector(p + n * 0.002), Vector(d), reach)
                if hit[0] is not None:
                    shut += 1 - hit[3] / reach
            out[i] = 1 - shut / len(ways)
        return out
    return ask


def taken(o):
    """A mesh as `build` made it, back as a figure's parts."""
    F, me = Mesh(), o.data
    names = {g.index: g.name for g in o.vertex_groups}
    uv, uv1 = me.uv_layers["uv"].data, me.uv_layers["uv1"].data
    F.co = [v.co.copy() for v in me.vertices]
    F.w = [{names[g.group]: g.weight for g in v.groups} for v in me.vertices]
    for p in me.polygons:
        F.faces.append(list(p.vertices))
        F.uv.append([tuple(uv[li].uv) for li in p.loop_indices])
        s, k = uv1[p.loop_indices[0]].uv
        F.slot.append(int(s))
        F.layer.append(int(round(k)))
    return F


def select(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def in_hand(w):
    return w.get("HandL", 0) + w.get("HandR", 0) > 0.5


def bends(T, p):
    """How much the cloth at a point has to give when arms and legs bend: 1 about an elbow, a shoulder and a knee, 0 from a
    hand's breadth on."""
    k, out = T["Head"].z / 1.594, 0.0
    for s in "LR":
        out = max(out, smooth((0.16 - (p - T["UpperArm" + s]).length / k) / 0.05))
        for a, b, c, far in (("UpperArm", "LowerArm", "Hand", 0.1), ("UpperLeg", "LowerLeg", "Foot", 0.12)):
            d = p - T[b + s]
            if d.length < 0.2 * k:
                out = max(out, smooth((far - abs(d.dot((T[c + s] - T[a + s]).normalized())) / k) / 0.04))
    return out


def some(F, which):
    """Some of a figure's faces, as a figure."""
    at, out = {}, Mesh()
    faces = [[at.setdefault(v, len(at)) for v in F.faces[i]] for i in which]
    out.add([F.co[v] for v in at], [F.w[v] for v in at], faces, *([a[i] for i in which] for a in (F.uv, F.slot, F.layer)))
    return out


def near_by(o, T, eyes):
    """A figure for near the eye, each of its parts thinned to a number of its own (CLOTH_TRIS). `eyes`: where they are."""
    F, out = taken(o), Mesh()
    cloth = sorted({*cloth_form.cloth(F)} | {i for i, s in enumerate(F.slot) if s in (TOP, BOTTOM)})
    rest = some(F, sorted({*range(len(F.faces))} - {*cloth}))

    def fewer(p, want, sort):
        """`p` with `want` triangles of a sort (by their weights and their slot), all else and what is round the eyes as it is."""
        mine = sum(len(f) - 2 for f, s in zip(p.faces, p.slot) if sort(p.w[f[0]], s))
        o = build("part", p)
        return p if mine <= want else taken(lighter(o, "thin", tris(o) - mine + want, keep=lambda q, w, s: float(sort(w, s) and all((q - e).length > 0.024 for e in eyes))))

    rest = fewer(rest, SMALL_TRIS, lambda w, s: s in (LEGS, TYRE) or s >= 16 and s != FIXED or in_hand(w))
    rest = fewer(rest, SKIN_TRIS, lambda w, s: s == SKIN and not in_hand(w))
    worn = build("part", some(F, cloth))
    if tris(worn) > CLOTH_TRIS:  # where an arm or a leg bends an edge is worth as much as half a millimetre of form elsewhere
        worn = lighter(worn, "thin", CLOTH_TRIS, keep=lambda q, w, s: 1 - 0.7 * bends(T, q), hold=0.0004)
    for p in (rest, taken(worn)):
        out.add(p.co, p.w, p.faces, p.uv, p.slot, p.layer)
    return out


def lighter(o, name, want, hands=1.0, keep=None, hold=0.8):
    """A copy with about `want` triangles; the pieces' slot and picture ride on a material each while it is thinned. `hands`: how
    much of that thinning a hand takes (a head 0.45); or `keep`: how much any place takes, by where it is, its weights and its
    slot. `hold`: how hard that holds: at 0.8 what takes less is thinned only when all else has been."""
    c = o.copy()
    c.data = o.data.copy()
    c.name = name
    bpy.context.scene.collection.objects.link(c)
    me = c.data
    me.materials.clear()
    keys = {}
    for p in me.polygons:
        u = me.uv_layers["uv1"].data[p.loop_indices[0]].uv
        key = (u[0], u[1])
        if key not in keys:
            keys[key] = len(keys)
            me.materials.append(bpy.data.materials.new("m"))
        p.material_index = keys[key]
    names = {g.index: g.name for g in c.vertex_groups}
    face = c.vertex_groups.new(name="keep")
    keep = keep or (lambda p, w, s: 0.45 if w.get("Head", 0) > 0.5 else hands if in_hand(w) else 1.0)
    of = {v: int(me.uv_layers["uv1"].data[p.loop_indices[0]].uv[0]) for p in me.polygons for v in p.vertices}
    shoe = {n for (slot, layer), n in keys.items() if int(slot) in (SHOES, FIXED) and layer in {at[0] for at in SHOE_AT.values()}}
    foot = {v for p in me.polygons if p.material_index in shoe for v in p.vertices}  # few triangles as they are
    top = max((me.vertices[v].co.z for v in foot), default=0.0) + 0.02
    legs = {n for (slot, _), n in keys.items() if int(slot) in (BOTTOM, SHOES) and n not in shoe}
    hem = {v for p in me.polygons if p.material_index in legs for v in p.vertices if me.vertices[v].co.z < top}  # or they would cut into the shoes
    for v in me.vertices:
        k = keep(v.co, {names[g.group]: g.weight for g in v.groups}, of.get(v.index, SKIN))
        face.add([v.index], min(k, 0.1 if v.index in foot else 0.3 if v.index in hem else 1.0), "REPLACE")
    select(c)
    m = c.modifiers.new("thin", "DECIMATE")
    m.ratio = min(1.0, want / tris(c))
    m.use_collapse_triangulate = True
    m.vertex_group, m.vertex_group_factor = "keep", hold
    bpy.ops.object.modifier_apply(modifier=m.name)
    c.vertex_groups.remove(c.vertex_groups["keep"])
    back = {i: k for k, i in keys.items()}
    for p in me.polygons:
        for li in p.loop_indices:
            me.uv_layers["uv1"].data[li].uv = back[p.material_index]
    return c


APART = 0.6
TRUNK = {"Root", "Hips", "Body", "Spine", "Abdomen", "Chest", "Neck", "Head", "Bike", "Crank", "WheelF", "WheelR"}


def limb(bone):
    """0, 1: the left and the right arm; 2, 3: the legs; None: the trunk. By our bones' names or the players'."""
    if bone in TRUNK or bone.startswith(("Clavicle", "Shoulder")):
        return None
    return (2 if bone.startswith(("UpperLeg", "LowerLeg", "Foot", "Toe")) else 0) + (bone[-1] == "R")


def shade(o, hidden):
    """How much of the sky each point sees past the figure itself (a hat or a scarf it may not wear casts none). The arms
    leave the trunk at every step, and one leg the other: they never hide more of each other's sky than APART lets through.
    With all of it a black smudge stayed on a jacket's back, beside where the arm hung when this was measured."""
    me = o.data
    me.update()
    solid = [list(p.vertices) for p in me.polygons if p.index not in hidden]
    tree = BVHTree.FromPolygons([v.co[:] for v in me.vertices], solid)
    names = {g.index: limb(g.name) for g in o.vertex_groups}
    held = np.zeros((len(me.vertices), 4))
    for v in me.vertices:
        for g in v.groups:
            if names[g.group] is not None:
                held[v.index, names[g.group]] += g.weight
    by = np.array([held[f].mean(0) for f in solid])
    n = 40
    dirs = []
    for i in range(n):  # evenly over the sky and a little below the horizon: the ground sends light back
        z = 1 - 1.25 * (i + 0.5) / n
        a = i * 2.399963
        r = math.sqrt(max(0, 1 - z * z))
        dirs.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    out = np.ones(len(me.vertices))
    for v in me.vertices:
        nrm = v.normal
        tot = got = 0.0
        for d in dirs:
            w = d.dot(nrm)
            if w <= 0.05:
                continue
            tot += w
            hit = tree.ray_cast(v.co + nrm * 0.003 + d * 0.002, d, 0.4)
            if hit[0] is None:
                got += w
                continue
            a, b = held[v.index], by[hit[2]]
            apart = min(1, 2 * max(abs(a[0] - b[0]), abs(a[1] - b[1]), min(a[2], b[3]) + min(a[3], b[2])))
            through = 0.75 * min(1, hit[3] / 0.4)
            got += w * (through + apart * max(0, APART - through))
        out[v.index] = got / tot if tot else 0.5
    # A point just under a collar or a flap sees nothing, and its dark ran on over the open cloth below it, to the next point.
    was, near = out.copy(), round_about(solid, len(out))
    for v, mine in enumerate(was):
        open_ = [was[b] for b in near[v] if was[b] > 0.6]
        if mine < 0.35 and open_:
            out[v] = max(mine, 0.5 * sum(open_) / len(open_))
    return out


def arrays(o, ao, bones):
    me = o.data
    me.calc_loop_triangles()
    uv, uv1 = me.uv_layers["uv"].data, me.uv_layers["uv1"].data
    names = {g.index: g.name for g in o.vertex_groups}
    nrm = [None] * len(me.loops)
    for i, l in enumerate(me.corner_normals):
        nrm[i] = l.vector
    seen, order, idx = {}, [], []
    for t in me.loop_triangles:
        for li in t.loops:
            v = me.loops[li].vertex_index
            a, b = uv[li].uv, uv1[li].uv
            key = (v, round(a[0], 4), round(a[1], 4), round(b[0], 1), round(b[1], 1), tuple(round(x, 2) for x in nrm[li]))
            if key not in seen:
                seen[key] = len(order)
                order.append((v, a[:], b[:], nrm[li]))
            idx.append(seen[key])
    n = len(order)
    pos = np.zeros((n, 3), np.float32)
    nor = np.zeros((n, 3), np.float32)
    tex = np.zeros((n, 2), np.float32)
    kind = np.zeros((n, 2), np.float32)
    jo, we = np.zeros((n, 4), np.uint8), np.zeros((n, 4), np.uint8)
    col = np.zeros((n, 4), np.uint8)
    per = []
    for v in me.vertices:
        w = sorted(((g.weight, bones.index(names[g.group])) for g in v.groups if g.weight > 1e-3 and names[g.group] in bones), reverse=True)[:4]
        t = sum(x for x, _ in w) or 1
        q = [int(round(255 * x / t)) for x, _ in w]
        if q:
            q[0] += 255 - sum(q)
        per.append(([b for _, b in w] + [0] * (4 - len(w)), q + [0] * (4 - len(w))))
    for i, (v, a, b, nn) in enumerate(order):
        p = me.vertices[v].co
        pos[i] = [round(x * 8192) / 8192 for x in (p.x, p.z, -p.y)]  # an eighth of a millimetre: packs far smaller
        nor[i] = (nn[0], nn[2], -nn[1])
        tex[i] = [round(x * 8192) / 8192 for x in (a[0], 1 - a[1])]  # the pictures lie the glTF way: down from the top
        kind[i] = (math.floor(b[0]), round(b[1]))
        jo[i], we[i] = per[v]
        col[i] = (int(255 * ao[v]), 255, 255, 255)
    return pos, nor, tex, kind, jo, we, col, np.array(idx, np.uint32)


def in_turn(mesh, keeps=32):
    """The same mesh (`arrays`), its triangles in an order in which most of them lie beside the ones just before, and the
    points as they come along. A graphics chip remembers the last few points it worked out: it had to work out 2.0 for
    every triangle, now 0.75, and the file is 3% smaller. (Tom Forsyth, "Linear-speed vertex cache optimisation", 2006.)"""
    *corners, idx = mesh
    faces = idx.reshape(-1, 3).tolist()
    of = [[] for _ in corners[0]]  # each point's triangles that are still to come
    for t, f in enumerate(faces):
        for v in f:
            of[v].append(t)
    # What a point is worth: more when it was used a moment ago, and more when few triangles need it any more.
    ago = [0.75] * 3 + [(1 - (n - 3) / (keeps - 3)) ** 1.5 for n in range(3, keeps)] + [0.0] * 3
    few = [0.0] + [2 / n ** 0.5 for n in range(1, max(map(len, of)) + 1)]
    worth = [few[len(x)] for x in of]
    total = [sum(worth[v] for v in f) for f in faces]
    start = sorted(range(len(faces)), key=lambda t: -total[t])
    order, done, recent, others = [], [False] * len(faces), [], iter(start)
    t = next(others)
    while t is not None:
        done[t] = True
        order.append(t)
        for v in faces[t]:
            of[v].remove(t)
        recent = faces[t] + [v for v in recent if v not in faces[t]]
        for n, v in enumerate(recent):
            now = ago[n] + few[len(of[v])] if of[v] else 0.0
            for q in of[v]:
                total[q] += now - worth[v]
            worth[v] = now
        recent = recent[:keeps]
        t = max((q for v in recent for q in of[v]), key=total.__getitem__, default=None)
        if t is None:
            t = next((q for q in others if not done[q]), None)
    order = idx.reshape(-1, 3)[order].ravel()
    points = order[np.sort(np.unique(order, return_index=True)[1])]
    new = np.zeros(len(of), idx.dtype)
    new[points] = np.arange(len(points))
    return *(x[points] for x in corners), new[order]


def write(path, meshes):
    """A GLB with a mesh a look: positions as floats, the rest packed small (KHR_mesh_quantization); its hair's locks beside
    it, if it has them (`Head.packed` of tools/hair_cards.py), and what its face can do (`face` in what the file says of it:
    tools/face_life.py)."""
    buf = bytearray()
    j = dict(asset=dict(version="2.0", generator="tools/crowd.py"), extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"], scene=0,
             scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], buffers=[{}])

    def put(a, ctype, kind, target, norm=False, bounds=False):
        while len(buf) % 4:
            buf.append(0)
        raw = a.tobytes()
        view = dict(buffer=0, byteOffset=len(buf), byteLength=len(raw), target=target)
        if target == 34962:
            view["byteStride"] = a.strides[0]
        j["bufferViews"].append(view)
        buf.extend(raw)
        acc = dict(bufferView=len(j["bufferViews"]) - 1, componentType=ctype, count=len(a), type=kind)
        if norm:
            acc["normalized"] = True
        if bounds:
            acc["min"], acc["max"] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
        j["accessors"].append(acc)
        return len(j["accessors"]) - 1

    def beside(raw):
        while len(buf) % 4:
            buf.append(0)
        j["bufferViews"].append(dict(buffer=0, byteOffset=len(buf), byteLength=len(raw)))
        buf.extend(raw)
        return len(j["bufferViews"]) - 1

    for name, extras, mesh, *locks in meshes:
        pos, nor, tex, kind, jo, we, col, idx = in_turn(mesh)
        extras = dict(extras)
        face = extras.pop("face", None)
        n8 = np.zeros((len(nor), 4), np.int8)
        n8[:, :3] = np.clip(np.round(nor * 127), -127, 127)
        k8 = np.zeros((len(kind), 4), np.int16)
        k8[:, :2] = kind
        at = dict(POSITION=put(pos, 5126, "VEC3", 34962, bounds=True), NORMAL=put(n8, 5120, "VEC3", 34962, True), TEXCOORD_0=put(tex.astype(np.float32), 5126, "VEC2", 34962),
                  TEXCOORD_1=put(k8, 5122, "VEC2", 34962), COLOR_0=put(col, 5121, "VEC4", 34962, True), JOINTS_0=put(jo, 5121, "VEC4", 34962), WEIGHTS_0=put(we, 5121, "VEC4", 34962, True))
        small = len(pos) < 65536
        ind = put(idx.astype(np.uint16 if small else np.uint32).reshape(-1, 1), 5123 if small else 5125, "SCALAR", 34963)
        j["meshes"].append(dict(name=name, primitives=[dict(attributes=at, indices=ind)]))
        for k in locks:
            extras["locks"] = dict(view=beside(k["raw"]), n=k["n"], r=k["r"], binds=k["binds"])
        if face:
            which, ways = face.of(pos, tex, kind)
            extras["life"] = dict(view=beside(which.tobytes() + ways.tobytes()), n=len(which))
        j["nodes"].append(dict(name=name, mesh=len(j["meshes"]) - 1, extras=extras))
        j["scenes"][0]["nodes"].append(len(j["nodes"]) - 1)
    while len(buf) % 4:
        buf.append(0)
    j["buffers"][0]["byteLength"] = len(buf)
    head = json.dumps(j, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(head) + len(buf)) + struct.pack("<II", len(head), 0x4E4F534A) + head + struct.pack("<II", len(buf), 0x004E4942) + bytes(buf))


def marks(b):
    """Where the marks of tools/hair_cuts.py are on this body's skin, in the page's axes; None for one that is hidden."""
    at = {}
    for f, u in zip(b["faces"], b["uv"]):
        for i, (x, y) in zip(f, skin_place(u) or ()):
            at[x, 1 - y] = i
    keys, ids, out = np.array(list(at)), list(at.values()), []
    for mark in hair_cuts.MARKS:
        far = np.linalg.norm(keys - mark[0], axis=1)
        p = b["co"][ids[int(far.argmin())]]
        out.append((p.x, p.z, -p.y) if far.min() < 0.002 else None)
    return out


def limbs(T):
    """Where the joints of the arms and the legs are, and on the trunk the armpits' height, the waist and a jacket's hem; the page's
    way up. The folds in the clothes go by them (web/src/world/clothFolds.ts, tools/crowd_folds.py)."""
    at = [T[n + s] for part in (("UpperArm", "LowerArm", "Hand"), ("UpperLeg", "LowerLeg", "Foot")) for s in "LR" for n in part]
    top, low = ((T[n + "L"] + T[n + "R"]) / 2 for n in ("UpperArm", "UpperLeg"))
    at += [Vector((0, y, top.z + (low.z - top.z) * part)) for part, y in ((0.19, T["Chest"].y), (0.73, (T["Chest"].y + T["Hips"].y) / 2), (1.13, T["Hips"].y))]
    return [[round(c, 4) for c in (p.x, p.z, -p.y)] for p in at]


def figures(look, looks, kinds, pack):
    """A look's two meshes, near and further off, their hair still to be cut: (name, what the file says of it, `arrays`), and
    where its head and its neck are."""
    kind = looks[look][0]
    base = kinds[kind]
    T = base["joints"]
    got, S, tips = person(look, pack)
    size = fit(got, S, tips, T, kind)
    alive = face_of(look, got, pack, size, kind) if looks is not HORDE else None
    made = []
    for fine in (1, 0):  # near the eye; and for its lighter copy, whose shoes are simple from the start
        mine = copy.deepcopy(got)
        F = dress(look, mine, pack, T, fine)
        if fine and alive:
            alive.mouth_in(F)
        if looks is HORDE:  # without toes; the names as in its own file
            for w in F.w:
                for s in "LR":
                    if "Toe" + s in w:
                        w["Foot" + s] = w.get("Foot" + s, 0) + w.pop("Toe" + s)
        elif looks is not KIT:
            things(F, mine, T, base, kind)
            goes_along(F, T["Neck"].z)
        made.append(build(look, F))
    o = made[0]
    full = tris(o)
    want, want_mid = (n + m * (looks[look][5] in hair_cuts.ASSETS) for n, m in zip((NEAR_TRIS, MID_TRIS), ASSET_TRIS))
    if looks is HORDE:
        near = lighter(o, look + "_near", want, 0.96) if full > want else o
    else:
        balls = [[p for p in got["eyes"]["co"] if p.x * g > 0] for g in (1, -1)]
        F = near_by(o, T, [sum(b, Vector()) / len(b) for b in balls])
        if looks is LOOKS:  # and the edges of their clothes as thick as cloth
            cloth_form.edged(F, T, sees(F))
            stays_under(F, T["Neck"].z, *SITS)
            goes_along(F, T["Neck"].z)
        near = build(look + "_near", F)
    mid = lighter(made[1], look + "_mid", want_mid)
    if looks is LOOKS:  # its few faces let the trousers through once more
        F = taken(mid)
        stays_under(F, T["Neck"].z, *SITS_FAR)
        goes_along(F, T["Neck"].z, far=0.06)
        mid = build(look + "_mid", F)
    bones = [b for b in BONES] + (["Bike", "Crank", "WheelF", "WheelR"] if kind == "cyclist" else [])
    out = []
    for ob, name in ((near, look), (mid, look + "_mid")):
        hidden = {p.index for p in ob.data.polygons if ob.data.uv_layers["uv1"].data[p.loop_indices[0]].uv[0] >= 16 and int(ob.data.uv_layers["uv1"].data[p.loop_indices[0]].uv[0]) not in (FIXED, HAIR + 16 * UNDER_HAT)}
        extras = dict(kind=kind, bones=bones, shoes=looks[look][4], joints=limbs(T), turns=[[round(T[b].z, 4), round(-T[b].y, 4)] for b in ("Neck", "Head")])
        out.append((name, dict(extras, face=alive) if alive and ob is near else extras, arrays(ob, shade(ob, hidden), bones)))
    top = max(p.z for p in got["body"]["co"])
    print(f"LOOK {look}: {full} triangles, near {tris(near)}, mid {len(out[1][2][7]) // 3}, points {len(out[0][2][0])}, size {size:.3f}, tall {top:.3f}")
    where = dict(marks=marks(got["body"]), woman=looks[look][1]["gender"] < 0.5, joints=[(T[b].x, T[b].z, -T[b].y) for b in ("Neck", "Head")])
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    return out, where


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=os.path.join(HERE, ".bin", "mpfb_pack", "data"))
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--horde", action="store_true", help="the zombies instead, into web/public/models/horde.glb")
    ap.add_argument("--out", default="")
    ap.add_argument("--kit", action="store_true", help="the young footballers, into web/public/models/crowd_kit.glb")
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    pack = os.path.abspath(a.pack)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kinds = horde() if a.horde else villagers()
    looks = HORDE if a.horde else KIT if a.kit else LOOKS
    a.out = a.out or os.path.join(ROOT, "web/public/models", "horde.glb" if a.horde else "crowd_kit.glb" if a.kit else "crowd.glb")
    meshes = []
    for look in a.only or looks:
        two, where = figures(look, looks, kinds, pack)
        meshes += hair_cuts.cut(looks[look][5], two, where, MOST_HORDE if a.horde else MOST, shabby=a.horde)
    write(a.out, meshes)
    print("WROTE %s %.0f KB" % (a.out, os.path.getsize(a.out) / 1024))


if __name__ == "__main__":
    main()
