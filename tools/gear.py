"""Build the Zombies game's gear in Blender, for Medium and up: the turret and the things that lie in the street (the set
`gear`), and the rows of stakes (the set `wood`).

Run (Blender 5, no window; its bakes want the graphics card to themselves), once for each set:
  blender -b --factory-startup -P tools/gear.py -- <out folder> [--set gear|wood] [--preview <folder>] [--size 2048] [--only turret] [--draft] [--cpu]
It writes <out>/<set>.glb (every part's mesh in its own frame, with lighter copies `<part>_1` and `<part>_2`) and
<out>/<set>_color.png, _normal.png and _orm.png, one atlas for all of them; tools/gear_pack.mjs <out folder> makes the
web's files from those (web/public/models/gear/). `--draft`: small bakes and fewer previews, to look at the shapes.

The parts are in tools/gear/ (turret.py, field.py, wood.py), their finish and the bake in tools/gear/look.py. All shapes
are our own, drawn here; no maker's mark, number or word is on any of them. First aid is a white cross on green.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "gear"), os.path.join(HERE, "guns")]
argv = sys.argv[sys.argv.index("--") + 1:]


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


OUT = os.path.abspath(argv[0])
PREVIEW = arg("--preview")
DRAFT = "--draft" in argv
SIZE = int(arg("--size", "512" if DRAFT else "2048"))
ONLY = (arg("--only") or "").split(",") if arg("--only") else None

import heavykit as K  # noqa: E402

K.reset()
import blender_kit as kit  # noqa: E402
import field  # noqa: E402
import look  # noqa: E402
import turret  # noqa: E402
import wood  # noqa: E402

SET = arg("--set", "gear")
GROUPS = {"turret": turret, "field": field} if SET == "gear" else {"wood": wood}
GROUPS = {k: v for k, v in GROUPS.items() if not ONLY or k in ONLY}
for g in GROUPS.values():
    K.M.update({k: m for k, m in g.materials().items() if k not in K.M})

names, objs, weights, tris = [], [], [], {}
for g in GROUPS.values():
    for name, make in g.PARTS.items():
        o = K.join(name, make())
        o.data.calc_loop_triangles()
        tris[name] = len(o.data.loop_triangles)
        names.append(name)
        objs.append(o)
        weights.append(g.WEIGHT.get(name, 1.0))
print("triangles", sum(tris.values()), tris)

# Each stood where it is in use, so what it stands against shades it, the groups apart from each other.
put = {}
for i, g in enumerate(GROUPS.values()):
    for name, m in g.places():
        put.setdefault(name, Matrix.Translation((3.0 * i, 0, 0)) @ m)
for i, (name, o) in enumerate(zip(names, objs)):
    o.data.transform(put[name])
    a = o.data.attributes.new("item", "INT", "FACE")
    a.data.foreach_set("value", [i] * len(o.data.polygons))
whole = K.join("Gear", objs)
bpy.context.view_layer.objects.active = whole
whole.select_set(True)
look.layout(whole, weights, 0.0022 if not DRAFT else 0.004)
ground = kit.bake_setup("--cpu" in argv)
bpy.context.scene.render.bake.margin = 8
tmp = os.path.join(OUT, "bake")
imgs = look.bake_all(whole, SIZE, 8 if DRAFT else 24)
pics = look.maps(imgs, OUT, SET)
bpy.data.objects.remove(ground)
mat = look.baked_material("Gear", pics)

# Apart again, each in its own frame, with its lighter copies.
import bmesh  # noqa: E402
out = {}
for i, name in enumerate(names):
    o = whole.copy()
    o.data = whole.data.copy()
    bpy.context.scene.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    layer = bm.faces.layers.int.get("item")
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layer] != i], context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    o.data.attributes.remove(o.data.attributes["item"])
    o.data.transform(put[name].inverted())
    o.data.materials.clear()
    o.data.materials.append(mat)
    o.name = o.data.name = name
    out[name] = o
bpy.data.objects.remove(whole)
for g in GROUPS.values():
    keep = getattr(g, "KEEP", {})
    for name in g.PARTS:
        for lod, share in enumerate(keep.get(name, (0.3, 0.09)), 1):
            c = out[name].copy()
            c.data = out[name].data.copy()
            bpy.context.scene.collection.objects.link(c)
            c.name = c.data.name = f"{name}_{lod}"
            want = max(12, round(tris[name] * share))
            d = c.modifiers.new("less", "DECIMATE")
            d.ratio = min(1.0, want / tris[name])
            d.use_collapse_triangulate = True
            bpy.ops.object.select_all(action="DESELECT")
            bpy.context.view_layer.objects.active = c
            c.select_set(True)
            bpy.ops.object.modifier_apply(modifier="less")
            c.data.validate()
            c.data.set_sharp_from_angle(angle=math.radians(50))
            c.data.calc_loop_triangles()
            tris[c.name] = len(c.data.loop_triangles)
            out[c.name] = c
print("copies", {k: v for k, v in tris.items() if k[-2:] in ("_1", "_2")})

glb = os.path.join(OUT, f"{SET}.glb")
bpy.ops.object.select_all(action="DESELECT")
for o in out.values():
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_texcoords=True,
                          export_normals=True, export_tangents=False, export_materials="NONE", export_cameras=False, export_lights=False)
print("written", glb, os.path.getsize(glb))

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    look.studio((800, 600) if DRAFT else (1280, 860), 24 if DRAFT else 64)
    for o in out.values():
        o.hide_render = True
    for g in GROUPS.values():
        shown = []

        def stand(list_, lod=0, at=(0, 0, 0)):
            for name, m in list_:
                src = out[f"{name}_{lod}" if lod else name]
                c = src.copy()
                c.hide_render = False
                bpy.context.scene.collection.objects.link(c)
                c.matrix_world = Matrix.Translation(at) @ m
                shown.append(c)
        for label, setup in g.previews().items():
            for list_, lod, at in setup["stand"]:
                stand(list_, lod, at)
            for k, (at, to, lens) in enumerate(setup["shots"]):
                look.shoot(os.path.join(PREVIEW, f"{label}_{k}.png"), at, to, lens)
                if DRAFT and k >= setup.get("draft", 1):
                    break
            for c in shown:
                bpy.data.objects.remove(c)
            shown.clear()
