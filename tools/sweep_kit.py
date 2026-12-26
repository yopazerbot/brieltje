"""Shapes the Blender scripts of the bikes and the quad share (tools/mtb.py, tools/quad.py), for Blender 5: tubes swept
along a curve, rounds turned on a lathe, grids and bevelled blocks, gathered in one mesh a part (`Builder`).
"""
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def mat(name, hexcol, rough=0.6, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*srgb(hexcol), 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    return m


class Builder:
    """One mesh put together from swept tubes, lathed rounds, grids and blocks, a material a face."""
    light = False  # fewer corners everywhere (Low and phones)

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def face(self, pts, m):
        f = self.bm.faces.new([self.bm.verts.new(tuple(p)) for p in pts])
        f.material_index = self.mi(m)
        return f

    def grid(self, rows, m, closed=False):
        n = len(rows[0])
        vs = [[self.bm.verts.new(tuple(p)) for p in r] for r in rows]
        for i in range(len(rows) - 1):
            for j in range(n if closed else n - 1):
                k = (j + 1) % n
                f = self.bm.faces.new([vs[i][j], vs[i][k], vs[i + 1][k], vs[i + 1][j]])
                f.material_index = self.mi(m(i, j) if callable(m) else m)
        return vs

    def cap(self, row, m, flip=False):
        f = self.bm.faces.new(list(reversed(row)) if flip else row)
        f.material_index = self.mi(m)

    def sweep(self, pts, sizes, m, n=12, p=2.0, cap=True, side=Vector((1, 0, 0)), steps=0):
        """A tube along a smooth curve through pts; sizes: (half width across `side`, half height) at each; p: 2 round, more: squarer."""
        pts = [Vector(q) for q in pts]
        if Builder.light:
            n, steps = max(3 if n < 6 else 5, n // 2), (steps + 1) // 3
        if steps:
            fine, sz = [], []
            for i in range(len(pts) - 1):
                a, b, c, d = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
                for k in range(steps):
                    t = k / steps
                    fine.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
                    s = t * t * (3 - 2 * t)
                    sz.append(tuple(u + (v - u) * s for u, v in zip(sizes[i], sizes[i + 1])))
            fine.append(pts[-1])
            sz.append(sizes[-1])
            pts, sizes = fine, sz
        rows = []
        for i, q in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            s = (side - d * side.dot(d)).normalized()
            up = s.cross(d).normalized()
            w, h = sizes[i]
            row = []
            for j in range(n):
                a = 2 * math.pi * j / n
                ca, sa = math.cos(a), math.sin(a)
                row.append(q + s * (w * math.copysign(abs(ca) ** (2 / p), ca)) - up * (h * math.copysign(abs(sa) ** (2 / p), sa)))
            rows.append(row)
        vs = self.grid(rows, m, closed=True)
        if cap:
            end = m(0, 0) if callable(m) else m
            self.cap(vs[0], end, True)
            self.cap(vs[-1], end)
        return vs

    def tube(self, pts, r, m, n=8, cap=True, steps=0):
        rs = r if isinstance(r, (list, tuple)) else [r] * len(pts)
        d = Vector(pts[-1]) - Vector(pts[0])
        side = Vector((1, 0, 0)) if abs(d.normalized().x) < 0.8 else Vector((0, 0, 1))
        return self.sweep(pts, [(q, q) for q in rs], m, n=n, cap=cap, side=side, steps=steps)

    def lathe(self, centre, prof, m, segs=24, axis=Vector((1, 0, 0)), closed=False):
        """prof: (along the axis, radius) turned round it; m per step when a list."""
        c = Vector(centre)
        if Builder.light:
            segs = max(5, segs // 2)
        u = Vector((0, 1, 0)) if abs(axis.y) < 0.8 else Vector((1, 0, 0))
        u = (u - axis * u.dot(axis)).normalized()
        v = axis.cross(u)
        rows = [[c + axis * x + (u * math.cos(2 * math.pi * j / segs) + v * math.sin(2 * math.pi * j / segs)) * max(r, 1e-5) for j in range(segs)] for x, r in prof]
        if closed:
            rows.append(rows[0])
        return self.grid(rows, (lambda i, j: m[i]) if isinstance(m, list) else m, closed=True)

    def block(self, at, half, m, turn=None, bevel=0.0):
        """A box with its middle at `at`, half sizes, turned by a matrix, its edges bevelled."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2)
        bmesh.ops.scale(bm, vec=half, verts=bm.verts)
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES")
        t = turn or Matrix.Identity(3)
        at = Vector(at)
        for f in bm.faces:
            self.face([at + t @ v.co for v in f.verts], m)
        bm.free()

    def done(self, origin=(0, 0, 0), rot=(0, 0, 0), smooth=38):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-6)
        bmesh.ops.dissolve_degenerate(self.bm, edges=list(self.bm.edges), dist=1e-6)
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        world = Matrix.Translation(Vector(origin)) @ Euler(rot).to_matrix().to_4x4()
        bmesh.ops.transform(self.bm, matrix=world.inverted(), verts=self.bm.verts)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        obj = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = origin
        obj.rotation_euler = rot
        me.set_sharp_from_angle(angle=math.radians(smooth))
        return obj


def empty(name, at):
    e = bpy.data.objects.new(name, None)
    e.location = at
    bpy.context.scene.collection.objects.link(e)
    return e


def turned(d, up=Vector((0, 0, 1))):
    """A turn whose local Y is d and whose Z is as near `up` as it can."""
    y = Vector(d).normalized()
    x = y.cross(up).normalized()
    return Matrix((x, y, x.cross(y))).transposed()
