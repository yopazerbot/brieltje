"""The bench the everyday cars are made on (tools/traffic_cars.py): the materials, and `Car`, which takes a body
(tools/car_shapes.py) at a level of detail and cuts, lays and adds parts by outlines (tools/car_field.py)."""
import math

import bmesh
import bpy
import numpy as np

import car_field as F
import car_parts as cp
import car_shapes as shapes
from car_field import View, grow, polygon, stroke


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def material(name, color, rough=0.5, metal=0.0, alpha=1.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    for key, v in (("Base Color", (*color, 1)), ("Roughness", rough), ("Metallic", metal), ("Alpha", alpha), ("Coat Weight", coat)):
        p.inputs[key].default_value = v
    p.inputs["Coat Roughness"].default_value = 0.03
    return m


# The game reads each part's colour, roughness, metalness and alpha from these (world/traffic.ts).
TABLE = {
    "Paint": ((0.8, 0.8, 0.8), 0.3, 0.3, 1.0, 1.0),
    "Glass": ((0.010, 0.013, 0.012), 0.03, 0.0, 0.62),
    "GlassDark": ((0.006, 0.007, 0.007), 0.03, 0.0, 0.90),  # the rear windows, tinted
    "Lens": ((0.10, 0.105, 0.11), 0.02, 0.0, 0.14),
    "TailLens": ((0.12, 0.002, 0.003), 0.04, 0.0, 0.55),
    "Gloss": (srgb("0b0c0d"), 0.12, 0.0),
    "Trim": (srgb("1d1e20"), 0.62, 0.0),
    "Seal": (srgb("0d0d0e"), 0.75, 0.0),
    "Gap": ((0.004, 0.004, 0.004), 0.95, 0.0),
    "Lamp": (srgb("dfe3e8"), 0.12, 0.6),
    "LampDark": (srgb("191a1d"), 0.28, 0.4),
    "Reflector": (srgb("a9adb3"), 0.18, 0.9),
    "Indicator": (srgb("b8661c"), 0.3, 0.0),
    "Tail": (srgb("b01519"), 0.25, 0.0),
    "Reverse": (srgb("c9cbcf"), 0.2, 0.2),
    "Plate": (srgb("dcdcd4"), 0.45, 0.0),
    "PlateBand": (srgb("1f3d8f"), 0.45, 0.0),
    "Tyre": (srgb("161617"), 0.9, 0.0),
    "Rim": (srgb("9fa3a9"), 0.32, 0.85),
    "RimDark": (srgb("1b1c1f"), 0.5, 0.4),
    "Disc": (srgb("77797d"), 0.4, 0.9),
    "Interior": (srgb("1b1c1f"), 0.8, 0.0),
    "Fabric": (srgb("2b2d31"), 0.95, 0.0),
    "Liner": (srgb("8c8a84"), 0.95, 0.0),
    "Chrome": (srgb("d0d2d6"), 0.06, 1.0),
}
MAT = {}


def start():
    """An empty scene with the materials in it."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MAT.update({n: material(n, *v) for n, v in TABLE.items()})


def thin(o, triangles):
    """Fewer triangles where the surface is flat."""
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > triangles:
        mod = o.modifiers.new("thin", "DECIMATE")
        mod.ratio = triangles / n
        mod.use_collapse_triangulate = True
        cp.apply_mod(o, mod)
    return o


def drop(o, keep):
    """Only the faces whose material is `keep`."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    names = [m.name for m in o.data.materials]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if names[f.material_index] != keep], context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    return o


def split(o, mats):
    """The faces in some materials taken off into a mesh of their own (or None)."""
    ids = {i for i, m in enumerate(o.data.materials) if m.name in mats}
    if not any(p.material_index in ids for p in o.data.polygons):
        return None
    other = F.copy(o)
    for x, inside in ((o, False), (other, True)):
        bm = bmesh.new()
        bm.from_mesh(x.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.material_index in ids) != inside], context="FACES")
        bm.to_mesh(x.data)
        bm.free()
    return other


def soft(o, angle=38):
    """Smooth shading, the edges sharper than `angle` left sharp."""
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(angle))
    cp.weighted_normals(o)
    return o


class Car:
    """One car at one level of detail: 0 everything, 1 half way, 2 far off."""

    def __init__(self, k, lod):
        self.k, self.lod = k, lod
        self.L = L = k["L"]
        self.field = shapes.body(k, k.get("grid", (0.014, 0.020, 0.034))[lod])
        self.body = self.field.mesh(0, MAT["Paint"])
        self.parts = []
        self.side = {s: View((0, -1, 0), (0, 0, 1), (-s, 0, 0), (s * 1.35, L / 2, 0)) for s in (1, -1)}
        self.front = View((1, 0, 0), (0, 0, 1), (0, -1, 0), (0, L / 2 + 0.3, 0))
        self.rear = View((1, 0, 0), (0, 0, 1), (0, 1, 0), (0, -L / 2 - 0.3, 0))
        self.top = View((1, 0, 0), (0, -1, 0), (0, 0, -1), (0, L / 2, 3.2))
        a = math.radians(38)
        c, n = math.cos(a), math.sin(a)
        # Half way round each corner, for the lamps that run from the front or the back into the side.
        self.nose = {s: View((s * c, -n, 0), (0, 0, 1), (-s * n, -c, 0), (s * 0.5, L / 2 + 0.5, 0)) for s in (1, -1)}
        self.tail = {s: View((s * c, n, 0), (0, 0, 1), (-s * n, c, 0), (s * 0.5, -L / 2 - 0.5, 0)) for s in (1, -1)}

    # ---- Points on the body.
    def hit(self, p, d, reach=2.5):
        """Where a ray from p along d meets the body."""
        t = np.arange(0, reach, 0.004)
        q = np.array(p, float) + t[:, None] * np.array(d, float)
        v = self.field.f(q[:, 0], q[:, 1], q[:, 2])
        i = int(np.argmax(v < 0))
        if v[i] >= 0:
            raise ValueError(f"no body at {p} along {d}")
        return q[i - 1] + (q[i] - q[i - 1]) * v[i - 1] / (v[i - 1] - v[i]) if i else q[0]

    def at_front(self, X, z):
        return self.hit((X, self.L / 2 + 0.2, z), (0, -1, 0))

    def at_back(self, X, z):
        return self.hit((X, -self.L / 2 - 0.2, z), (0, 1, 0))

    def at_side(self, u, z, s=1):
        return self.hit((s * 1.4, self.L / 2 - u, z), (-s, 0, 0))

    def flat(self, view, points):
        """Points on the body, as places on a view's drawing."""
        d = np.array(points) - view.o
        return np.stack([d @ view.r, d @ view.u], 1)

    def on(self, view, points, **kw):
        """(point on the body, corner radius) pairs as an outline on a view's drawing."""
        ab = self.flat(view, [p for p, _ in points])
        return polygon([(a, b, r) for (a, b), (_, r) in zip(ab, points)], **kw)

    # ---- What outlines make.
    def cut(self, view, outline, depth, mat, t1=0.6, walls=None):
        """A recess: `depth` under the surface (None: right through to t1), its floor in `mat`, its walls in `walls`."""
        c = F.set_material(F.prism(view, outline, 0, t1), MAT[walls or mat])
        if depth is not None:
            h = self.field.mesh(depth, MAT[mat])
            F.boolean(c, h, "DIFFERENCE")
            F.remove(h)
        F.boolean(self.body, c, "DIFFERENCE")
        F.remove(c)

    def sheet(self, view, outline, under, mat, tris=200, t1=0.6, t0=0.0):
        """The surface itself within an outline, `under` the body's (minus: over it)."""
        h = self.field.mesh(under, MAT[mat])
        c = F.set_material(F.prism(view, outline, t0, t1), MAT["Gap" if mat != "Gap" else "Seal"])
        F.boolean(h, c, "INTERSECT")
        F.remove(c)
        return self.outwards(self.add(drop(h, mat), tris))

    def outwards(self, o):
        """Every face of a sheet looking away from the body (some cuts turn a pane round: the game doesn't draw its back)."""
        if o and o.data.polygons:
            me = o.data
            n = self.field.normal(np.array([p.center for p in me.polygons]))
            for p, want in zip(me.polygons, n):
                if np.dot(p.normal, want) < 0:
                    p.flip()
            me.update()
        return o

    def slab(self, view, outline, over, under, mat, tris=120, t1=0.6, t0=0.0):
        """A strip with a thickness that follows the body, from `over` it to `under` it (m); its back left open."""
        h = self.field.mesh(-over, MAT[mat])
        c = F.set_material(F.prism(view, outline, t0, t1), MAT[mat])
        F.boolean(h, c, "INTERSECT")
        F.remove(c)
        inner = self.field.mesh(under, MAT["Gap" if mat != "Gap" else "Seal"])
        F.boolean(h, inner, "DIFFERENCE")
        F.remove(inner)
        return self.add(drop(h, mat), tris)

    def gap(self, view, line, w=0.0065, depth=0.012, closed=False, t1=0.6):
        """A gap between two panels: cut close by, a dark line half way, nothing far off."""
        if self.lod == 0:
            self.cut(view, stroke(line, w, closed), depth, "Gap", t1)
        elif self.lod == 1:
            self.sheet(view, stroke(line, 0.014, closed), -0.0015, "Gap", 110, t1)

    def add(self, o, tris=None):
        if not o.data.polygons:
            F.remove(o)
            return None
        if tris:
            thin(o, max(8, int(tris * (1, 0.45, 0.2)[self.lod])))
        self.parts.append(o)
        return o

    def own(self, o, mat):
        """A part with a shape of its own (shaded by itself, not by the body)."""
        F.set_material(o, MAT[mat])
        o["own"] = 1
        self.parts.append(o)
        return o

    def box(self, mat, size, at, rot=(0, 0, 0), bevel=0.0):
        bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=rot)
        o = bpy.context.active_object
        o.scale = size
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        if bevel and self.lod == 0:
            mod = o.modifiers.new("b", "BEVEL")
            mod.width, mod.segments = bevel, 2
            cp.apply_mod(o, mod)
        return self.own(o, mat)

    def rod(self, mat, r, d, at, n=24, rot=(math.pi / 2, 0, 0)):
        """A round disc or rod, its axis along the car unless turned."""
        bpy.ops.mesh.primitive_cylinder_add(vertices=n if self.lod == 0 else max(8, n // 3), radius=r, depth=d, location=at, rotation=rot)
        return self.own(bpy.context.active_object, mat)

    def ball(self, mat, r, at):
        near = self.lod == 0
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16 if near else 8, ring_count=8 if near else 4, radius=r, location=at)
        return self.own(bpy.context.active_object, mat)

    def solid(self, f, box, mat, grid, tris):
        """A free shape (a seat, a mirror), from a formula of |x|: both sides at once."""
        fld = F.Field(f, box, grid)
        o = fld.mesh(0, MAT[mat])
        fld.forget()
        thin(o, max(16, int(tris * (1, 0.3, 0.1)[self.lod])))
        return self.own(o, mat)

    def lamp(self, view, outline, depth, lens, tris=260):
        """A lamp: a dark recess with a lens flush with the body, a seam round it."""
        self.cut(view, outline, depth, "LampDark", 1.5)
        self.sheet(view, grow(outline, -0.002), 0.0015, lens, tris, 1.5)

    def finish(self):
        k, lod = self.k, self.lod
        o = self.body
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=2e-4)
        bm.to_mesh(o.data)
        bm.free()
        room = split(o, ("Interior", "Liner"))
        if room:
            thin(room, (1500, 500, 100)[lod])
        thin(o, k.get("tris", (42000, 5200, 620))[lod])
        if room:
            F.join([o, room], "body")
        names = [m.name for m in o.data.materials]
        for n in ("Trim", "Liner"):
            if n not in names:
                o.data.materials.append(MAT[n])
                names.append(n)
        for p in o.data.polygons:
            n = names[p.material_index]
            if n == "Paint" and p.normal.z < -0.7 and p.center.z < 0.42:
                p.material_index = names.index("Trim")  # the underside
            elif n == "Interior" and p.normal.z < -0.5 and p.center.z > 1.1:
                p.material_index = names.index("Liner")  # the ceiling
        self.shade(o)
        for p in self.parts:
            (soft if p.get("own") else self.shade)(p)
        o = F.join([o] + self.parts, k["name"] + ("_close", "", "_far")[lod])
        self.field.forget()
        o["axles"] = [round(self.L / 2 - u, 3) for u in k["axles"]]
        o["track"], o["wheel"], o["length"], o["width"], o["height"] = k["track"], k["wheel"], self.L, k["W"], k["H"]
        return o

    def shade(self, o):
        """Each corner of a face that follows the body looks the way the body's formula says, and so do the
        narrow walls of gaps and lamp pockets (they would glint in the game); the rest as they lie."""
        me = o.data
        if not me.polygons:
            return
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        n = self.field.normal(np.array([p.co for p in me.vertices]))
        loops = []
        narrow = {i for i, m in enumerate(me.materials) if m.name in ("Gap", "LampDark", "Seal", *self.k.get("narrow", ()))}
        for p in me.polygons:
            vs = list(p.vertices)
            g = np.array(p.normal)
            dots = n[vs] @ g
            if dots.min() > 0.6 or (p.material_index in narrow and dots.max() > -0.6):
                loops += [tuple(n[i]) for i in vs]
            elif dots.max() < -0.6:  # the inside of the shell
                loops += [tuple(-n[i]) for i in vs]
            else:
                loops += [tuple(g)] * len(vs)
        me.normals_split_custom_set(loops)
