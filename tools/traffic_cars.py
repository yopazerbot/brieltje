"""The village's everyday cars in Blender: a compact hatchback, an estate and a panel van, for the traffic on
the roads and the cars parked on drives (web/src/world/traffic.ts).

Run (Blender 5, no window):
  blender -b -P tools/traffic_cars.py -- <out.glb, or - for none> [preview_dir] [hatch,estate,van]

Generic shapes, no make or model: the sizes are the usual ones of their class (a compact hatchback
4.25 x 1.79 x 1.46 m on a 2.63 m wheelbase, a family estate 4.69 x 1.83 x 1.47 m on 2.69 m, a mid-roof
panel van 5.53 x 2.00 x 2.50 m on 3.30 m). No logos, badges or lettering; the number plates are blank.

How a car is made:
- the body is one smooth shape given by a formula (tools/car_shapes.py): sides with a crease and flared arches, a
  bonnet with two raised lines, a nose and a tail rounded from above, a glass house leaning in;
- everything on it is an outline drawn from the side, the front, the back or a corner and pushed through it, so it
  follows the body (tools/car_field.py, car_build.py; the outlines are in car_details.py and car_van.py): windows are
  openings with panes and black seals into a real cabin, lamps are recesses with a reflector, a light strip and a
  lens, the grille and the intakes have slats, the door gaps are cut 12 mm deep;
- then the mesh is thinned out, and each corner is shaded by the formula's own direction, not by its triangles: the
  reflections stay as smooth as a real car's.

Output: two GLBs, packed with meshopt. <out>.glb has per kind "hatch" (a fifth of the triangles, gaps as lines) and
"hatch_far" (its wheels in it, the lamps and plates as patches), and a "wheel"; <out>_close.glb has "hatch_close"
(everything, for within some metres) and "wheel_close", which only computers on Medium and up load. The game places,
scales and turns the wheels (tools/car_wheel.py). Each body's extras give
its axles (m from the middle; the nose is at +y in Blender, -z in the game), track, wheel radius, length, width and
height. The shade a car casts on itself and the ground under it is baked into a colour per corner (tools/car_parts.py:
bake_ao), which the game multiplies in. With preview_dir: Cycles pictures of them there (tools/car_studio.py).
LODS=0 (the environment) makes only that level.
"""
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car_build  # noqa: E402
import car_details as details  # noqa: E402
import car_field as F  # noqa: E402
import car_parts as cp  # noqa: E402
import car_shapes as shapes  # noqa: E402
import car_van  # noqa: E402
import car_wheel  # noqa: E402
from car_build import MAT, Car, soft  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 else ""
ONLY = argv[2].split(",") if len(argv) > 2 else [k["name"] for k in shapes.KINDS]
LODS = [int(v) for v in os.environ.get("LODS", "0,1,2").split(",")]


def make(k, lod):
    c = Car(k, lod)
    if lod < 2:  # the cabin first, then the windows into it
        room = shapes.cabin(k, 0.02 if lod == 0 else 0.03)
        o = room.mesh(0, MAT["Interior"])
        room.forget()
        F.boolean(c.body, o, "DIFFERENCE")
        F.remove(o)
    details.arches(c)
    (car_van.van if k["name"] == "van" else details.passenger_car)(c)
    o = c.finish()
    return far_wheels(o, k) if lod == 2 else o


def far_wheels(body, k):
    """Plain wheels in the far body: a black disc with a grey middle."""
    extras = {n: body[n] for n in ("axles", "track", "wheel", "length", "width", "height")}
    parts = [body]
    for ua in k["axles"]:
        for s in (-1, 1):
            for r, d, mat, n in ((k["wheel"], 0.20, "Tyre", 12), (k["wheel"] * 0.62, 0.206, "Rim", 10)):
                bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=r, depth=d, location=(s * k["track"] / 2, k["L"] / 2 - ua, k["wheel"]), rotation=(0, math.pi / 2, 0))
                parts.append(soft(F.set_material(bpy.context.active_object, MAT[mat])))
    o = F.join(parts, body.name)
    for n, v in extras.items():
        o[n] = v
    return o


def report(o):
    per = {}
    for p in o.data.polygons:
        m = o.data.materials[p.material_index].name.split(".")[0]
        per[m] = per.get(m, 0) + len(p.vertices) - 2
    print(f"traffic_cars: {o.name} {cp.triangles([o])} triangles ({', '.join(f'{m} {n}' for m, n in sorted(per.items(), key=lambda t: -t[1]))})")


car_build.start()
cars = [make(k, lod) for k in shapes.KINDS if k["name"] in ONLY for lod in LODS]
wheels = [car_wheel.wheel(lod) for lod in LODS if lod < 2]
for o in cars:
    cp.bake_ao([o], reach=0.6, rays=24 if o.name.endswith("far") else 40, skip=("Glass", "GlassDark", "Lens", "TailLens"), blur=2)
for o in wheels:
    cp.bake_ao([o], ground=False, rays=32, reach=0.12, blur=1)
for o in cars + wheels:
    report(o)
if OUT != "-":
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    for path, close in ((OUT, False), (OUT.replace(".glb", "_close.glb"), True)):
        objs = [o for o in cars + wheels if o.name.endswith("_close") == close]
        if not objs:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                                  export_texcoords=False, export_cameras=False, export_lights=False, export_extras=True,
                                  export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                                  export_meshopt_compression_enable=True)
        print(f"traffic_cars: {os.path.basename(path)} {os.path.getsize(path)} bytes")
if PREVIEW:
    import car_studio
    car_studio.previews(PREVIEW, cars + wheels, MAT, shapes.KINDS)
