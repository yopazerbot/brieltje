"""The everyday cars' wheel (tools/traffic_cars.py), radius 0.32 m, axle along x, its face towards +x."""
import math

import bmesh
import bpy
import numpy as np

import car_field as F
from car_build import MAT, soft
from car_field import View, polygon


def lathe(profile, seg, mat, closed=False):
    """A shape turned round the x axis: profile points (x, r)."""
    bm = bmesh.new()
    rows = [[bm.verts.new((x, r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg))) for i in range(seg)] for x, r in profile]
    for a, b in list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if closed else []):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if not closed:  # an open shape has no inside: its faces look away from the car, or away from the axle
        out = sum(f.normal.x * 0.2 + f.normal.y * f.calc_center_median().y + f.normal.z * f.calc_center_median().z for f in bm.faces)
        if out < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = bpy.data.meshes.new("lathe")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("lathe", me)
    bpy.context.scene.collection.objects.link(o)
    return F.set_material(o, MAT[mat])


def flip(o):
    o.data.flip_normals()
    return o


def wheel(lod):
    """A tyre with a rounded shoulder and grooves, an alloy rim of five pairs of spokes cut out of a dished disc, the
    brake disc and its caliper behind."""
    near = lod == 0
    seg = 64 if near else 24
    R, hw, rr = 0.32, 0.1025, 0.212
    if near:
        tread = [(-0.072, R - 0.001)]
        for g in (-0.042, 0.0, 0.042):
            tread += [(g - .006, R + .0005), (g - .004, R - .007), (g + .004, R - .007), (g + .006, R + .0005)]
        tread += [(0.072, R - 0.001)]
        shoulder = [(.092, R - .010), (.1005, R - .030), (hw + .002, R - .058), (hw - .003, R - .088), (hw - .014, rr + .004)]
    else:
        tread = [(-0.072, R), (0.072, R)]
        shoulder = [(.095, R - .014), (hw, R - .055), (hw - .012, rr + .004)]
    tyre = lathe([(-x, r) for x, r in shoulder[::-1]] + tread + shoulder, seg, "Tyre")
    # The rim's lip and barrel, seen from inside; its face, a dished disc with its windows cut out.
    barrel = flip(lathe([(hw - .010, rr + .006), (hw - .008, rr - .004), (hw - .022, rr - .010), (hw - .050, rr - .020), (-hw + .02, rr - .026)], seg, "Rim"))
    xf = hw - 0.016
    prof = [(xf - .002, rr - .006), (xf + .002, rr - .022), (xf - .006, .150), (xf - .016, .090), (xf - .018, .062), (xf - .012, .050), (xf - .012, .0005),
            (xf - .052, .0005), (xf - .052, .062), (xf - .044, .100), (xf - .030, .170), (xf - .026, rr - .006)]
    face = lathe(prof, seg, "Rim", True)
    v = View((0, 1, 0), (0, 0, 1), (-1, 0, 0), (0.3, 0, 0))
    for i in range(5):
        at = lambda turn: (lambda r, d: (r * math.cos(2 * math.pi * i / 5 + turn + d), r * math.sin(2 * math.pi * i / 5 + turn + d)))
        p, q = at(math.pi / 2), at(math.pi / 2 + math.pi / 5)
        rim = np.linspace(-0.40, 0.40, 7 if near else 3)
        big = [(*p(.192, t), 0.012 if j in (0, len(rim) - 1) else 0) for j, t in enumerate(rim)] + [(*p(.088, .30), .012), (*p(.076, 0), .02), (*p(.088, -.30), .012)]
        slot = [(*q(.192, -.095), .006), (*q(.192, .095), .006), (*q(.105, .02), .004), (*q(.105, -.02), .004)]
        for o in (big, slot):
            c = F.set_material(F.prism(v, polygon(o, n=4 if near else 1), 0.1, 0.5), MAT["RimDark"])
            F.boolean(face, c, "DIFFERENCE")
            F.remove(c)
    parts = [tyre, barrel, face,
             lathe([(xf - .011, .031), (xf - .006, .028), (xf - .004, .0005)], 24 if near else 8, "Gloss"),
             lathe([(.030, .145), (.030, .075), (.048, .070), (.048, .0005)], 40 if near else 14, "Disc"),
             lathe([(.012, rr - .027), (.012, .0005)], 24 if near else 12, "Gap")]
    if near:
        for i in range(5):
            a = 2 * math.pi * i / 5 + math.pi / 2
            bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.0085, depth=0.016, location=(xf - .014, .0435 * math.cos(a), .0435 * math.sin(a)), rotation=(0, math.pi / 2, 0))
            parts.append(F.set_material(bpy.context.active_object, MAT["RimDark"]))
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0.042, -0.122, 0.030))
        o = bpy.context.active_object
        o.scale = (0.05, 0.055, 0.12)
        bpy.ops.object.transform_apply(location=True, scale=True)
        parts.append(F.set_material(o, MAT["RimDark"]))
    return soft(F.join(parts, "wheel" + ("_close" if near else "")), 32)
