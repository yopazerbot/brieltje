"""Build the game's two Teslas in Blender: the Model Y (2025) and the Model 3 (2024).

Run (Blender 5, no window):
  blender -b -P tools/tesla_cars.py -- <out folder, or - for none> [preview_dir] [model-y,model-3]

Made the way the village's everyday cars are (tools/traffic_cars.py): the body is one smooth shape given by a formula
(tools/car_tesla_shapes.py, from the maker's published sizes), everything on it an outline pushed through it so it follows
the body (tools/car_tesla.py): real openings with panes into a real cabin, lamps that are recesses with reflectors, light
strips and a lens, panel gaps cut into the skin. Each corner is shaded by the formula's own direction, so reflections run
smoothly. No logos, badges or lettering; the plates are blank.

Output: model-y.glb and model-3.glb, each with "Body", four wheels (Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR, one shared
mesh) whose origin is their axle so the game can roll and steer them, "Far" (a simple copy of the whole car for far off),
"Door_L" (the driver's door on its hinge), and "GapLines" and "BarLine" (the gaps and the Model Y's light bar as lines,
which stay whole where they are thinner than a pixel). The nose points to -z in the game. The shade the car casts on
itself is baked into a colour per corner.

The materials carry the names the game knows (web/src/world/car.ts MATERIALS): see NAMES. With preview_dir: Cycles
pictures there (tools/car_studio.py; VIEWS, PAINT, SKY, SAMPLES and SIZE in the environment; LODS=0 or 2 for one level).
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car_build  # noqa: E402
import car_field as F  # noqa: E402
import car_parts as cp  # noqa: E402
import car_shapes as shapes  # noqa: E402
import car_tesla as tesla  # noqa: E402
import car_tesla_door  # noqa: E402
import car_tesla_shapes as ts  # noqa: E402
import car_tesla_wheel  # noqa: E402
from car_build import MAT, Car, material, soft, srgb  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 and argv[1] != "-" else ""
ONLY = argv[2].split(",") if len(argv) > 2 else [k["name"] for k in ts.KINDS]
LODS = [int(v) for v in os.environ.get("LODS", "0,2").split(",")]

# The materials the Teslas have besides the everyday cars', and what the game calls each.
MORE = {"Red": (srgb("7c0f13"), 0.3, 0.0), "Screen": (srgb("0a0c10"), 0.1, 0.0), "Caliper": (srgb("3a3b3e"), 0.45, 0.3)}
NAMES = {"Gloss": "LampGlass", "Seal": "Trim", "LampDark": "Trim", "Lamp": "LightBar", "Reflector": "Chrome", "Tail": "TailLight", "Red": "Reflector",
         "TailLens": "Lens", "Fabric": "Interior", "Liner": "Interior", "PlateBand": "Plate"}
TINT = {"PlateBand": (0.03, 0.07, 0.36), "Seal": (0.5, 0.5, 0.5)}  # in the corners' colours, over the game's own material
WHEELS = {"model-y": (0.356, 0.255, 0.254, "blades"), "model-3": (0.3353, 0.235, 0.2413, "cover")}


class Tesla(Car):
    """A car that remembers its gaps and its light bar as lines (`lines`, `bar`)."""

    def __init__(self, k, lod):
        super().__init__(k, lod)
        self.mat, self.lines, self.bar, self.door = MAT, [], [], None

    def gap(self, view, line, w=0.0065, depth=0.012, closed=False, t1=0.6):
        super().gap(view, line, w, depth, closed, t1)
        if self.lod:
            return
        p = np.vstack([line, line[:1]]) if closed else np.asarray(line, float)
        at = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        t = np.linspace(0, at[-1], max(2, int(at[-1] / 0.05) + 1))
        run = []
        for a, b in zip(np.interp(t, at, p[:, 0]), np.interp(t, at, p[:, 1])):
            try:
                run.append(self.hit(view.place([(a, b)], 0)[0], view.d, 3.2))
            except ValueError:
                pass
        self.lines.append(self.lift(run))

    def lift(self, points, by=0.0035):
        p = np.array(points)
        return p + self.field.normal(p) * by


def make(k, lod):
    c = Tesla(k, lod)
    if lod < 2:
        room = shapes.cabin(k, 0.02)
        o = room.mesh(0, MAT["Interior"])
        room.forget()
        F.boolean(c.body, o, "DIFFERENCE")
        F.remove(o)
    tesla.wheel_arches(c)
    (tesla.model_y if k is ts.MODEL_Y else tesla.model_3)(c)
    bar = c.lift(c.bar) if len(c.bar) else []
    o = c.finish()
    if lod == 2:
        o = far_wheels(o, k)
    return o, c.lines, bar, c


def far_wheels(body, k):
    parts = [body]
    for ua in k["axles"]:
        for s in (-1, 1):
            for r, d, mat, n in ((k["wheel"], 0.235, "Tyre", 14), (k["wheel"] * 0.66, 0.241, "RimDark", 10)):
                bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=r, depth=d, location=(s * k["track"] / 2, k["L"] / 2 - ua, k["wheel"]), rotation=(0, math.pi / 2, 0))
                parts.append(soft(F.set_material(bpy.context.active_object, MAT[mat])))
    return F.join(parts, body.name)


def no_loose(o):
    """Edges and points the cuts left without a face: they would come out as lines of their own."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    loose = [e for e in bm.edges if not e.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="EDGES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(o.data)
    bm.free()


def polyline(name, runs):
    bm = bmesh.new()
    for run in runs:
        vs = [bm.verts.new(tuple(p)) for p in run]
        for a, b in zip(vs, vs[1:]):
            bm.edges.new((a, b))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def game_names(o):
    """The parts under the names the game knows, those that share one together; small differences in colour in the corners."""
    me = o.data
    old = [m.name for m in me.materials]
    col = me.color_attributes.active_color
    if col:
        tint = {i: TINT[old[p.material_index]] for p in me.polygons if old[p.material_index] in TINT for i in p.vertices}
        for i, t in tint.items():
            col.data[i].color = (*(v * w for v, w in zip(col.data[i].color, t)), 1)
    new = [NAMES.get(n, n) for n in old]
    order = list(dict.fromkeys(new))
    ids = [order.index(new[p.material_index]) for p in me.polygons]
    me.materials.clear()
    for n in order:
        me.materials.append(bpy.data.materials.get("game " + n) or material("game " + n, (0.5, 0.5, 0.5)))
    me.polygons.foreach_set("material_index", ids)
    me.update()


def report(o):
    per = {}
    for p in o.data.polygons:
        m = o.data.materials[p.material_index].name
        per[m] = per.get(m, 0) + len(p.vertices) - 2
    print(f"tesla_cars: {o.name} {cp.triangles([o])} triangles ({', '.join(f'{m} {n}' for m, n in sorted(per.items(), key=lambda t: -t[1]))})")


car_build.start()
MAT.update({n: material(n, *v) for n, v in MORE.items()})
made = []
for k in ts.KINDS:
    if k["name"] not in ONLY:
        continue
    cars = {lod: make(k, lod) for lod in LODS}
    w = car_tesla_wheel.wheel("wheel " + k["name"], *WHEELS[k["name"]])
    for lod, (o, *_) in cars.items():
        no_loose(o)
        cp.bake_ao([o], reach=0.6, rays=24 if lod == 2 else 40, skip=("Glass", "GlassDark", "Lens"), blur=2)
        report(o)
    cp.bake_ao([w], ground=False, rays=32, reach=0.12, blur=1)
    report(w)
    made.append((k, cars, w))
if PREVIEW:
    import car_studio
    car_studio.PAINTS.update({"model-y": "101112", "model-3": "1f3c78"})
    for k, cars, w in made:
        objs = [o for o, *_ in cars.values()] + [w]
        name = w.name
        w.name = "wheel_close"
        car_studio.previews(PREVIEW, objs, MAT, [dict(k, wheel_made=k["wheel"])])
        w.name = name
if OUT != "-":
    for k, cars, w in made:
        body, lines, bar, car = cars[0]
        body.name = body.data.name = "Body"
        body, skin = car_tesla_door.take_out(car, body)
        # The door on its hinges: at its front edge, just inside the skin. Its mesh stays in the car's frame.
        ring = car.door["ring"]
        hinge = bpy.data.objects.new("Door_L", None)
        bpy.context.scene.collection.objects.link(hinge)
        hinge.location = (-(k["W"] / 2 - 0.06), k["L"] / 2 - ring[:, 0].min() - 0.02, 0)
        skin.name = "DoorSkin"
        on_door = [r for r in lines if (r[:, 0] < 0).all() and all(car_tesla_door.within((k["L"] / 2 - p[1], p[2]), tesla.grow(ring, -0.02)) for p in r)]
        lines = [r for r in lines if not any(r is d for d in on_door)]
        handles = polyline("DoorLines", on_door)
        for o in (skin, handles):
            o.parent = hinge
            o.location = -hinge.location
        objs = [body, skin]
        if 2 in cars:
            far = cars[2][0]
            far.name = far.data.name = "Far"
            objs.append(far)
        for n, s, u in (("Wheel_FL", -1, 0), ("Wheel_FR", 1, 0), ("Wheel_RL", -1, 1), ("Wheel_RR", 1, 1)):
            o = bpy.data.objects.new(n, w.data)
            bpy.context.scene.collection.objects.link(o)
            o.location = (s * k["track"] / 2, k["L"] / 2 - k["axles"][u], k["wheel"])
            o.rotation_euler = (0, 0, math.pi if s < 0 else 0)  # the left ones' faces look out too
            objs.append(o)
        for o in {id(o.data): o for o in objs}.values():
            game_names(o)
        extra = [polyline("GapLines", lines)] + ([polyline("BarLine", [bar])] if len(bar) else [])
        # The building materials stand in the way of the game's names: out of it first.
        for n, m in MAT.items():
            m.name = "made " + n
        for m in bpy.data.materials:
            if m.name.startswith("game "):
                m.name = m.name[5:]
        bpy.ops.object.select_all(action="DESELECT")
        extra += [hinge, handles]
        for o in objs + extra:
            o.select_set(True)
        path = os.path.join(OUT, k["name"] + ".glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                                  export_texcoords=False, export_cameras=False, export_lights=False, export_vertex_color="ACTIVE",
                                  export_all_vertex_colors=False, use_mesh_edges=True, export_meshopt_compression_enable=True)
        print(f"tesla_cars: {os.path.basename(path)} {os.path.getsize(path)} bytes")
        for m in bpy.data.materials:
            if not m.name.startswith("made "):
                m.name = "game " + m.name
        for n, m in MAT.items():
            m.name = n
        for o in objs + extra:
            bpy.data.objects.remove(o)
