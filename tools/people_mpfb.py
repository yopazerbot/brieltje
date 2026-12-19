"""The players' bodies, from MPFB (MakeHuman for Blender): a person with a photographed skin, eyes, eyebrows and lashes.

    blender -b -P tools/people_mpfb.py -- --body woman --pack tools/.bin/mpfb_pack/data

MPFB (extensions.blender.org, GPL; what it makes is CC0) and the MakeHuman system assets (CC0; --pack, the unpacked
`makehuman_system_assets_cc0.zip`) are fetched once by hand and are not in the repository; what this writes is, in
tools/assets/people/: `mpfb_<body>.npz` (the body, the eyes, the brows and the lashes: points, faces and each corner's
place in its picture; the joints; the head's fit) and `mpfb_<body>_skin.jpg`, `_eye.jpg`, `_brow.png`, `_lash.png`.

The body is scaled so that its hip joints are as high as the first figure's (0.9275 m), so both bodies stride alike, and
stands with them over the same spot. The joints are MPFB's own (its game rig), named as tools/player_body.py names them.
The head's fit says how this head lies against the head the helmet and the goggles were made round (the sculpted man's,
tools/assets/people/body_male.glb): tools/player_limbs.py makes them there and moves them over.
"""
import argparse
import json
import os
import shutil
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "assets", "people")
HIP = 0.9275  # the hip joints' height (m): the sculpted man's 0.875 by his 1.06
HIP_Y = -0.0053
MACROS = dict(
    man=dict(gender=1.0, age=0.5, muscle=0.68, weight=0.5, proportions=0.3, height=0.35, cupsize=0.5, firmness=0.5),
    woman=dict(gender=0.0, age=0.5, muscle=0.62, weight=0.45, proportions=0.8, height=0.65, cupsize=0.4, firmness=0.6),
)
SKIN = dict(man="young_caucasian_male", woman="young_caucasian_female")
BROW = dict(man="eyebrow010", woman="eyebrow001")


def final(o):
    """An object as it is drawn (its modifiers applied): points, each face's points, each corner's place in its picture."""
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    m = o.matrix_world
    co = np.array([(m @ v.co)[:] for v in me.vertices])
    sizes = np.array([len(p.vertices) for p in me.polygons], np.int32)
    loops = np.array([l.vertex_index for l in me.loops], np.int32)
    uv = np.array([d.uv[:] for d in me.uv_layers.active.data], np.float32) if me.uv_layers.active else np.zeros((len(loops), 2), np.float32)
    mats = np.array([p.material_index for p in me.polygons], np.int32)
    names = [s.material.name if s.material else "" for s in o.material_slots]
    ev.to_mesh_clear()
    return co, sizes, loops, uv, mats, names


def skull(co, eye_z):
    """The head above the eyes: half its width, its front, its back, its top."""
    p = co[co[:, 2] > eye_z]
    return float(np.abs(p[:, 0]).max()), float(p[:, 1].min()), float(p[:, 1].max()), float(p[:, 2].max())


def sculpt_head():
    """The head the gear was made round, at the game's size: the middle between the eyes, and its skull."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, "body_male.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    pts = {o.name.split(".")[0]: np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices]) * 1.06 for o in new if o.type == "MESH"}
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    eye = (pts["EyeL"].mean(0) + pts["EyeR"].mean(0)) / 2
    return eye, skull(pts["Body"], eye[2])


def image(path, to, size, alpha=False):
    img = bpy.data.images.load(path)
    img.scale(size, size)
    img.filepath_raw = to
    img.file_format = "PNG" if alpha else "JPEG"
    sc = bpy.context.scene
    sc.render.image_settings.file_format = img.file_format
    sc.render.image_settings.quality = 92
    sc.render.image_settings.color_mode = "RGBA" if alpha else "RGB"
    img.save_render(to)
    bpy.data.images.remove(img)
    return os.path.getsize(to)


def texture_of(mhmat):
    for line in open(mhmat, encoding="utf-8"):
        if line.startswith("diffuseTexture"):
            return os.path.join(os.path.dirname(mhmat), line.split(None, 1)[1].strip())
    raise SystemExit("no picture in " + mhmat)


def main():
    from bl_ext.blender_org.mpfb.services.humanservice import HumanService
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService

    ap = argparse.ArgumentParser()
    ap.add_argument("--body", default="woman", choices=list(MACROS))
    ap.add_argument("--pack", required=True)
    ap.add_argument("--set", default="", help="macros to try, e.g. proportions=0.8,height=0.4")
    ap.add_argument("--dry", action="store_true", help="measure only")
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
    pack = os.path.abspath(a.pack)
    p = lambda *q: os.path.join(pack, *q)  # noqa: E731
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ref_eye, ref_skull = sculpt_head()
    m = TargetService.get_default_macro_info_dict()
    m.update(MACROS[a.body])
    for kv in filter(None, a.set.split(",")):
        k, v = kv.split("=")
        m[k] = float(v)
    m["race"] = dict(asian=0.0, caucasian=1.0, african=0.0)
    h = HumanService.create_human(scale=0.1, macro_detail_dict=m)
    HumanService.add_builtin_rig(h, "game_engine", import_weights=True)
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    parts = dict(Body=h)
    for name, kind, path in (("Eyes", "Eyes", p("eyes", "low-poly", "low-poly.mhclo")), ("Brows", "Eyebrows", p("eyebrows", BROW[a.body], BROW[a.body] + ".mhclo")),
                             ("Lashes", "Eyelashes", p("eyelashes", "eyelashes01", "eyelashes01.mhclo"))):
        before = set(bpy.data.objects)
        HumanService.add_mhclo_asset(path, h, asset_type=kind, material_type="MAKESKIN", set_up_rigging=False, subdiv_levels=0)
        parts[name] = next(o for o in bpy.data.objects if o not in before and o.type == "MESH")
    for o in parts.values():
        for md in list(o.modifiers):
            if md.type in ("SUBSURF", "ARMATURE"):
                o.modifiers.remove(md)

    head = lambda b: rig.matrix_world @ rig.data.bones[b].head_local  # noqa: E731
    tail = lambda b: rig.matrix_world @ rig.data.bones[b].tail_local  # noqa: E731
    k = HIP / head("thigh_l").z
    shift = Vector((0, HIP_Y - head("thigh_l").y * k, 0))
    to = lambda q: Vector(q) * k + shift  # noqa: E731
    J = dict(Body=to(head("pelvis")), Hips=to(head("pelvis").lerp(head("spine_01"), 0.4)), Abdomen=to(head("spine_02")), Torso=to(head("spine_03")),
             Chest=to(tail("spine_03")), Neck=to(head("neck_01")), Head=to(head("head")), Shoulder=to(head("clavicle_l")), UpperArm=to(head("upperarm_l")),
             LowerArm=to(head("lowerarm_l")), Wrist=to(head("hand_l")), UpperLeg=to(head("thigh_l")), LowerLeg=to(head("calf_l")), Ankle=to(head("foot_l")),
             Ball=to(head("ball_l")), ToeTip=to(tail("ball_l")))
    for b in ("Body", "Hips", "Abdomen", "Torso", "Chest", "Neck", "Head"):
        J[b].x = 0
    got = {}
    for name, o in parts.items():
        co, sizes, loops, uv, mats, names = final(o)
        co = co * k + np.array(shift)
        got[name] = (co, sizes, loops, uv, mats, names)
    body = got["Body"][0]
    low = float(body[:, 2].min())
    eyes = got["Eyes"][0]
    eye = eyes.mean(0)
    eye[0] = 0
    sk = skull(body, eye[2])
    ref_mid = np.array([0, (ref_skull[1] + ref_skull[2]) / 2, ref_eye[2]])
    mid = np.array([0, (sk[1] + sk[2]) / 2, eye[2]])
    ratios = (sk[0] / ref_skull[0], (sk[2] - sk[1]) / (ref_skull[2] - ref_skull[1]), (sk[3] - eye[2]) / (ref_skull[3] - ref_eye[2]))
    fit = dict(k=max(ratios), ref=ref_mid.tolist(), at=mid.tolist())
    print("SCALE %.4f  tall %.3f  lowest %.3f  eyes %.3f (first figure's %.3f)  hips/tall %.3f" % (k, body[:, 2].max(), low, eye[2], ref_eye[2], HIP / body[:, 2].max()))
    print("SKULL half width, front, back, top:", [round(x, 3) for x in sk], "first figure's:", [round(x, 3) for x in ref_skull], "ratios", [round(x, 3) for x in ratios])
    print("JOINTS", {b: [round(x, 3) for x in q] for b, q in J.items()})
    print("PARTS", {n: (len(g[0]), len(g[1]), g[5]) for n, g in got.items()})
    if a.dry:
        return
    data = dict(joints=json.dumps({b: list(q) for b, q in J.items()}), fit=json.dumps(fit), macros=json.dumps(m))
    for name, (co, sizes, loops, uv, mats, names) in got.items():
        data.update({name + "_co": co.astype(np.float32), name + "_sizes": sizes, name + "_loops": loops, name + "_uv": uv, name + "_mats": mats, name + "_names": np.array(names)})
    np.savez_compressed(os.path.join(OUT, f"mpfb_{a.body}.npz"), **data)
    skin = p("skins", SKIN[a.body], SKIN[a.body] + ".mhmat")
    n = image(texture_of(skin), os.path.join(OUT, f"mpfb_{a.body}_skin.jpg"), 2048)
    n += image(p("eyes", "materials", "brown_eye.png"), os.path.join(OUT, f"mpfb_{a.body}_eye.jpg"), 256)
    n += image(texture_of(p("eyebrows", BROW[a.body], BROW[a.body] + ".mhmat")), os.path.join(OUT, f"mpfb_{a.body}_brow.png"), 512, alpha=True)
    n += image(texture_of(p("eyelashes", "eyelashes01", "eyelashes01.mhmat")), os.path.join(OUT, f"mpfb_{a.body}_lash.png"), 512, alpha=True)
    print("written: mpfb_%s.npz %d KB, pictures %d KB" % (a.body, os.path.getsize(os.path.join(OUT, f"mpfb_{a.body}.npz")) / 1024, n / 1024))


if __name__ == "__main__":
    main()
