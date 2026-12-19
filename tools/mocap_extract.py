"""Read motion-capture clips (FBX files, one clip each) into one packed number file for tools/player_rig.py.

    blender -b -P tools/mocap_extract.py -- --dir tools/.bin/mixamo/rifle --out tools/.bin/mixamo/rifle.npz

The FBX files are not ours to hand on and stay out of the repository (tools/.bin is ignored); only the movements made
from them on our own skeleton go into the figure's model file. For each clip, every frame: each bone's turn from how
the source figure stands with its arms out (its rest pose), in the world, and where its joint is. glTF axes (x his
left, y up, z ahead; metres), as player_rig.py has them.
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT = argv[argv.index("--dir") + 1], argv[argv.index("--out") + 1]
C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)  # Blender's axes to glTF's


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.ops.wm.fbx_import(filepath=path)
    except (AttributeError, RuntimeError):
        bpy.ops.import_scene.fbx(filepath=path)
    return next(o for o in bpy.data.objects if o.type == "ARMATURE")


out, names = {}, None
for f in sorted(os.listdir(SRC)):
    if not f.lower().endswith(".fbx"):
        continue
    arm = load(os.path.join(SRC, f))
    key = f[:-4].replace(" ", "_").replace("/", "_")
    bones = [b.name for b in arm.data.bones]
    short = [b.split(":")[-1] for b in bones]
    if names is None:
        names = short
    assert short == names, f
    W = np.array(arm.matrix_world)
    rest = [W @ np.array(arm.data.bones[b].matrix_local) for b in bones]
    act = arm.animation_data.action if arm.animation_data else None
    if act is None:  # the figure itself, standing with its arms out
        out["rest_P"] = np.array([C @ m[:3, 3] for m in rest])
        continue
    a, b = (int(round(x)) for x in act.frame_range)
    R, P = [], []
    for k in range(a, b + 1):
        bpy.context.scene.frame_set(k)
        bpy.context.view_layer.update()
        r, p = [], []
        for i, n in enumerate(bones):
            m = W @ np.array(arm.pose.bones[n].matrix)
            d = m[:3, :3] @ np.linalg.inv(rest[i][:3, :3])
            d /= np.cbrt(np.linalg.det(d))
            r.append(C @ d @ C.T)
            p.append(C @ m[:3, 3])
        R.append(r)
        P.append(p)
    out["R_" + key], out["P_" + key] = np.array(R, np.float32), np.array(P, np.float32)
    out.setdefault("rest_P", np.array([C @ m[:3, 3] for m in rest]))
    print(key, b - a + 1, "frames at", bpy.context.scene.render.fps, "fps")
out["bones"] = np.array(names)
out["fps"] = np.array(bpy.context.scene.render.fps)
np.savez_compressed(OUT, **out)
print("wrote", OUT, len([k for k in out if k.startswith("R_")]), "clips")
